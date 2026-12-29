-- B06-06a: synthetic clinic ledger. No real tariff, money, tax, banking or fiscal receipt.
SET LOCAL search_path=arama,pg_catalog;
GRANT CREATE ON SCHEMA arama TO arama_iam_owner;
-- Provisioned ONLY by the disposable fixture/migration operator; there is no policy activation API.
CREATE TABLE synthetic_finance_policy (
 site_id uuid PRIMARY KEY, workspace_id uuid NOT NULL, FOREIGN KEY(workspace_id,site_id) REFERENCES site(workspace_id,id),
 policy_ref text NOT NULL CHECK(policy_ref='synthetic-fin-v1'),
 currency char(3) NOT NULL CHECK(currency='IRR'), enabled boolean NOT NULL DEFAULT false,
 max_discount_bps integer NOT NULL CHECK(max_discount_bps BETWEEN 0 AND 10000),
 allow_adjustment_after_receipt boolean NOT NULL DEFAULT false,
 allow_refund boolean NOT NULL DEFAULT false, allow_correction boolean NOT NULL DEFAULT false, allow_close boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE synthetic_finance_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE synthetic_finance_policy FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON synthetic_finance_policy TO arama_migration_owner USING(true) WITH CHECK(true);
ALTER TABLE price_quote ADD COLUMN actor_context_id uuid REFERENCES actor_context(id);
ALTER TABLE visit_charge ADD COLUMN quote_id uuid, ADD FOREIGN KEY(workspace_id,quote_id) REFERENCES price_quote(workspace_id,id),
 ADD COLUMN assessed_at timestamptz, ADD COLUMN policy_ref text,
 ADD COLUMN review_required boolean NOT NULL DEFAULT false,
 ADD COLUMN review_reason text CHECK(review_reason IN ('terminal','duration_changed'));
CREATE UNIQUE INDEX fin_quote_once ON visit_charge(quote_id) WHERE quote_id IS NOT NULL;
CREATE INDEX fin_price_lookup ON price_rule_version(workspace_id,site_id,service_id,duration_minutes,currency,valid_from);
CREATE INDEX fin_charge_site ON visit_charge(workspace_id,site_id,id);
CREATE INDEX fin_receipt_site ON receipt(workspace_id,site_id,id);
CREATE INDEX fin_refund_original ON refund_allocation(original_receipt_id);
CREATE INDEX fin_correction_original ON money_movement(original_movement_id) WHERE kind='receipt_correction';
CREATE TRIGGER fin_quote_append_only BEFORE UPDATE OR DELETE ON price_quote FOR EACH ROW EXECUTE FUNCTION reject_history_mutation();
DO $$ DECLARE t text;BEGIN
 FOREACH t IN ARRAY ARRAY['price_rule_version','price_quote','visit_charge','charge_adjustment','cash_day','money_movement','refund_allocation','receipt','cash_closure','synthetic_finance_policy'] LOOP
  EXECUTE format('GRANT SELECT ON arama.%I TO arama_iam_owner',t);
  EXECUTE format('CREATE POLICY fin_select ON arama.%I FOR SELECT TO arama_iam_owner USING(true)',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['price_rule_version','price_quote','visit_charge','charge_adjustment','cash_day','money_movement','refund_allocation','receipt','cash_closure'] LOOP
  EXECUTE format('GRANT INSERT ON arama.%I TO arama_iam_owner',t);
  EXECUTE format('CREATE POLICY fin_insert ON arama.%I FOR INSERT TO arama_iam_owner WITH CHECK(true)',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['price_rule_version','visit_charge','cash_day','synthetic_finance_policy'] LOOP
  EXECUTE format('CREATE POLICY fin_update ON arama.%I FOR UPDATE TO arama_iam_owner USING(true) WITH CHECK(true)',t);
 END LOOP;
END $$;
GRANT UPDATE(valid_until) ON price_rule_version TO arama_iam_owner;
GRANT UPDATE(price_version_id,currency,base_minor,discount_minor,state,revision,quote_id,assessed_at,policy_ref,review_required,review_reason) ON visit_charge TO arama_iam_owner;
GRANT UPDATE(state,revision) ON cash_day TO arama_iam_owner;
-- Column privilege permits FOR SHARE on policy rows; no runtime RPC writes policy.
GRANT UPDATE(enabled) ON synthetic_finance_policy TO arama_iam_owner;

CREATE FUNCTION b609_fin_actions() RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT ARRAY['finance.price.preview','finance.price.manage','finance.charge.read','finance.charge.adjust','finance.movement.receive','finance.movement.refund','finance.movement.correct','finance.receipt.read','finance.cash.summary','finance.cash.close']
$$;
-- Only the existing owning clinic manager baseline, not other managers or any clinicians.
INSERT INTO permission_grant(workspace_id,membership_id,action_id,grantor_account_id)
SELECT w.id,m.id,act,w.owner_account_id FROM workspace w JOIN membership m ON m.workspace_id=w.id AND m.account_id=w.owner_account_id
CROSS JOIN LATERAL unnest(b609_fin_actions()) a(act)
WHERE w.kind='clinic' AND w.state='active' AND m.state='active'
 AND EXISTS(SELECT 1 FROM actor_context c WHERE c.membership_id=m.id AND c.revoked_at IS NULL AND c.role='M')
 AND NOT EXISTS(SELECT 1 FROM permission_grant g WHERE g.membership_id=m.id AND g.action_id=act);

-- Scoped branch authorization. P/G/T never see financial rows, even if a stray grant exists.
CREATE FUNCTION b609_allowed(a uuid,c uuid,w uuid,site_key uuid,act text) RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM arama.workspace WHERE id=w AND kind='clinic' AND state='active') THEN RETURN false;END IF;
 PERFORM 1 FROM arama.site WHERE id=site_key AND workspace_id=w AND state='active' FOR SHARE;
 IF NOT FOUND THEN RETURN false;END IF;
 RETURN arama.b603_staff(a,c,act,w,site_key,CASE WHEN act='finance.price.manage' THEN ARRAY['M','F'] ELSE ARRAY['R','M','F'] END);
END $$;
CREATE FUNCTION b609_policy(w uuid,site_key uuid) RETURNS arama.synthetic_finance_policy LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE pol arama.synthetic_finance_policy;
BEGIN
 SELECT * INTO pol FROM arama.synthetic_finance_policy WHERE site_id=site_key AND workspace_id=w AND enabled FOR SHARE;
 RETURN pol;
END $$;
-- One transaction lock key for price lookup, quote and publication; lock order service → price.
CREATE FUNCTION b609_price_lock(site_key uuid,service_key uuid,dur integer,cur text,write_lock boolean DEFAULT false) RETURNS void LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE k bigint:=hashtextextended(site_key::text||':'||service_key::text||':'||dur::text||':'||cur,610);
BEGIN
 IF write_lock THEN PERFORM pg_advisory_xact_lock(k);ELSE PERFORM pg_advisory_xact_lock_shared(k);END IF;
END $$;
CREATE FUNCTION b609_price(w uuid,site_key uuid,service_key uuid,dur integer,cur text) RETURNS arama.price_rule_version LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE v arama.price_rule_version;
BEGIN
 PERFORM arama.b609_price_lock(site_key,service_key,dur,cur,false);
 SELECT * INTO v FROM arama.price_rule_version WHERE workspace_id=w AND site_id=site_key AND service_id=service_key AND duration_minutes=dur AND currency=cur AND state='approved' AND policy_ref='synthetic-fin-v1'
 AND valid_from<=statement_timestamp() AND (valid_until IS NULL OR valid_until>statement_timestamp()) FOR SHARE;
 RETURN v;
END $$;
CREATE FUNCTION b609_price_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Price history immutable';END IF;
 IF (to_jsonb(OLD)-'valid_until') IS DISTINCT FROM (to_jsonb(NEW)-'valid_until')
    OR NEW.valid_until IS NULL OR NEW.valid_until<=OLD.valid_from OR NEW.valid_until<statement_timestamp()
    OR (OLD.valid_until IS NOT NULL AND NEW.valid_until>OLD.valid_until) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Price history immutable';END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER fin_price_immutable BEFORE UPDATE OR DELETE ON price_rule_version FOR EACH ROW EXECUTE FUNCTION b609_price_immutable();
CREATE FUNCTION b609_money(amount numeric,cur text) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('amountMinor',amount::text,'currencyCode',cur)
$$;
CREATE FUNCTION b609_quote_view(q arama.price_quote) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',q.id,'priceVersionId',q.price_version_id,'base',arama.b609_money(q.base_minor,q.currency::text),'discount',arama.b609_money(q.discount_minor,q.currency::text),'total',arama.b609_money(q.base_minor-q.discount_minor,q.currency::text),'expiresAt',q.expires_at)
$$;
CREATE FUNCTION b609_price_commands(op text,a uuid,c uuid,input jsonb,correlation uuid) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE ctx arama.actor_context;pol arama.synthetic_finance_policy;svc arama.service_offering;v arama.price_rule_version;prior arama.price_rule_version;q arama.price_quote;claim arama.operation_record;
 site_key uuid;service_key uuid:=(input->>'serviceId')::uuid;dur int:=(input->>'durationMinutes')::int;cur text;amount bigint;discount bigint;eff timestamptz;until_at timestamptz;act text;
BEGIN
 SELECT * INTO ctx FROM arama.actor_context WHERE id=c AND account_id=a AND revoked_at IS NULL FOR SHARE;
 site_key=CASE WHEN op='finPriceCreate' THEN (input->>'id')::uuid ELSE (input->>'siteId')::uuid END;
 act=CASE WHEN op='finPriceCreate' THEN 'finance.price.manage' ELSE 'finance.price.preview' END;
 IF ctx.id IS NULL OR NOT arama.b609_allowed(a,c,ctx.workspace_id,site_key,act) THEN RETURN jsonb_build_object('error',404);END IF;
 pol=arama.b609_policy(ctx.workspace_id,site_key);
 IF pol.site_id IS NULL THEN RETURN jsonb_build_object('error',422);END IF;
 SELECT s.* INTO svc FROM arama.service_offering s JOIN arama.site_service ss ON ss.service_id=s.id AND ss.workspace_id=s.workspace_id WHERE s.id=service_key AND s.workspace_id=ctx.workspace_id AND ss.site_id=site_key AND s.active FOR SHARE OF s;
 IF svc.id IS NULL OR dur IS NULL OR NOT dur=ANY(svc.duration_minutes) THEN RETURN jsonb_build_object('error',404);END IF;
 cur=CASE WHEN op='finPriceCreate' THEN input->'price'->>'currencyCode' ELSE input->>'currencyCode' END;
 IF cur IS DISTINCT FROM pol.currency::text THEN RETURN jsonb_build_object('error',422);END IF;
 claim=arama.b603_claim(a,c::text,op,input);
 IF claim.state='committed' THEN
   IF op='finPriceCreate' THEN
     SELECT * INTO v FROM arama.price_rule_version WHERE id=claim.result_resource_id AND site_id=site_key AND workspace_id=ctx.workspace_id;
     IF v.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
     RETURN jsonb_build_object('ok',true,'priceVersionId',v.id);
   END IF;
   SELECT * INTO q FROM arama.price_quote WHERE id=claim.result_resource_id AND actor_account_id=a AND actor_context_id=c AND site_id=site_key;
   IF q.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
   RETURN arama.b609_quote_view(q);
 END IF;
 IF op='finPriceCreate' THEN
   IF input->>'policyRef' IS DISTINCT FROM pol.policy_ref THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Policy unavailable';END IF;
   amount=(input->'price'->>'amountMinor')::bigint;eff=(input->>'effectiveFrom')::timestamptz;until_at=(input->>'effectiveTo')::timestamptz;
   IF amount IS NULL OR amount NOT BETWEEN 0 AND 1000000000000 OR eff IS NULL OR eff<statement_timestamp()-interval '60 seconds' OR eff>statement_timestamp()+interval '366 days' THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid';END IF;
   eff=GREATEST(eff,statement_timestamp());IF until_at IS NOT NULL AND until_at<=eff THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid';END IF;
   PERFORM arama.b609_price_lock(site_key,svc.id,dur,cur,true);
   -- Reject pre-existing future versions that would overlap; never rewrite a scheduled version.
   IF EXISTS(SELECT 1 FROM arama.price_rule_version x WHERE x.workspace_id=ctx.workspace_id AND x.site_id=site_key AND x.service_id=svc.id AND x.duration_minutes=dur AND x.currency=cur AND x.state='approved' AND x.valid_from>=eff AND (until_at IS NULL OR x.valid_from<until_at)) THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
   SELECT * INTO prior FROM arama.price_rule_version WHERE workspace_id=ctx.workspace_id AND site_id=site_key AND service_id=svc.id AND duration_minutes=dur AND currency=cur AND state='approved' AND valid_from<eff AND (valid_until IS NULL OR valid_until>eff) FOR UPDATE;
   IF prior.id IS NOT NULL THEN UPDATE arama.price_rule_version SET valid_until=eff WHERE id=prior.id;END IF;
   INSERT INTO arama.price_rule_version(workspace_id,site_id,service_id,duration_minutes,amount_minor,currency,policy_ref,valid_from,valid_until,state)
   VALUES(ctx.workspace_id,site_key,svc.id,dur,amount,cur,pol.policy_ref,eff,until_at,'approved') RETURNING * INTO v;
   PERFORM arama.b603_commit(claim.id,v.id,NULL);PERFORM arama.b603_audit(a,c,ctx.workspace_id,'finance.price.manage',v.id,correlation);
   RETURN jsonb_build_object('ok',true,'priceVersionId',v.id);
 END IF;
 v=arama.b609_price(ctx.workspace_id,site_key,svc.id,dur,cur);
 discount=COALESCE((input->>'discountMinor')::bigint,0);
 IF v.id IS NULL OR discount<0 OR discount>floor(v.amount_minor::numeric*pol.max_discount_bps/10000) THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Policy unavailable';END IF;
 INSERT INTO arama.price_quote(workspace_id,site_id,price_version_id,service_id,actor_account_id,actor_context_id,duration_minutes,currency,base_minor,discount_minor,expires_at)
 VALUES(ctx.workspace_id,site_key,v.id,svc.id,a,c,dur,cur,v.amount_minor,discount,LEAST(statement_timestamp()+interval '10 minutes',COALESCE(v.valid_until,'infinity'))) RETURNING * INTO q;
 PERFORM arama.b603_commit(claim.id,q.id,NULL);PERFORM arama.b603_audit(a,c,ctx.workspace_id,'finance.price.preview',q.id,correlation);
 RETURN arama.b609_quote_view(q);
END $$;

-- A quote is tied to one current context, one service/duration/site and one appointment.
CREATE FUNCTION b609_verify_quote(a uuid,c uuid,w uuid,site_key uuid,service_key uuid,dur integer,quote_key uuid) RETURNS arama.price_quote LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE q arama.price_quote;v arama.price_rule_version;pol arama.synthetic_finance_policy;
BEGIN
 IF NOT arama.b609_allowed(a,c,w,site_key,'finance.price.preview') THEN RAISE EXCEPTION USING ERRCODE='AR404',MESSAGE='Unavailable';END IF;
 pol=arama.b609_policy(w,site_key);IF pol.site_id IS NULL THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Policy unavailable';END IF;
 SELECT * INTO q FROM arama.price_quote WHERE id=quote_key AND workspace_id=w AND site_id=site_key AND service_id=service_key AND duration_minutes=dur AND actor_account_id=a AND actor_context_id=c AND currency=pol.currency;
 IF q.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='AR404',MESSAGE='Unavailable';END IF;
 -- Stable order: price then single quote. Quote use uniqueness is also enforced on charge.
 v=arama.b609_price(w,site_key,service_key,dur,pol.currency::text);
 PERFORM pg_advisory_xact_lock(hashtextextended(q.id::text,611));
 IF q.expires_at<=statement_timestamp() OR v.id IS DISTINCT FROM q.price_version_id OR q.base_minor IS DISTINCT FROM v.amount_minor OR q.discount_minor>floor(v.amount_minor::numeric*pol.max_discount_bps/10000)
 OR EXISTS(SELECT 1 FROM arama.visit_charge WHERE quote_id=q.id) THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Quote unavailable';END IF;
 RETURN q;
END $$;
-- At each new clinic booking, snapshot only a current synthetic price. No policy means NULL money.
CREATE FUNCTION b609_charge_insert() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog AS $$
DECLARE ap arama.appointment;pol arama.synthetic_finance_policy;v arama.price_rule_version;q arama.price_quote;
BEGIN
 IF NEW.state<>'needs_policy' THEN RETURN NEW;END IF;
 SELECT * INTO ap FROM arama.appointment WHERE id=NEW.appointment_id AND workspace_id=NEW.workspace_id AND site_id=NEW.site_id;
 pol=arama.b609_policy(NEW.workspace_id,NEW.site_id);
 IF pol.site_id IS NULL THEN IF NEW.quote_id IS NOT NULL THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Policy unavailable';END IF;RETURN NEW;END IF;
 IF ap.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='AR404',MESSAGE='Unavailable';END IF;
 v=arama.b609_price(NEW.workspace_id,NEW.site_id,ap.service_id,NEW.duration_minutes_snapshot,pol.currency::text);
 IF NEW.quote_id IS NOT NULL THEN
   SELECT * INTO q FROM arama.price_quote WHERE id=NEW.quote_id AND workspace_id=NEW.workspace_id AND site_id=NEW.site_id AND service_id=ap.service_id AND duration_minutes=NEW.duration_minutes_snapshot AND currency=pol.currency AND expires_at>statement_timestamp();
   IF q.id IS NULL OR v.id IS DISTINCT FROM q.price_version_id OR q.base_minor IS DISTINCT FROM v.amount_minor THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Quote unavailable';END IF;
 END IF;
 IF v.id IS NOT NULL THEN
   NEW.currency=pol.currency;NEW.price_version_id=v.id;NEW.base_minor=v.amount_minor;NEW.discount_minor=COALESCE(q.discount_minor,0);NEW.state='assessed';NEW.policy_ref=pol.policy_ref;NEW.assessed_at=statement_timestamp();
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER fin_charge_snapshot BEFORE INSERT ON visit_charge FOR EACH ROW EXECUTE FUNCTION b609_charge_insert();
CREATE FUNCTION b609_charge_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Charge history immutable';END IF;
 IF (OLD.id,OLD.workspace_id,OLD.site_id,OLD.appointment_id,OLD.service_name_snapshot,OLD.duration_minutes_snapshot) IS DISTINCT FROM (NEW.id,NEW.workspace_id,NEW.site_id,NEW.appointment_id,NEW.service_name_snapshot,NEW.duration_minutes_snapshot)
 OR (OLD.state IN ('assessed','void') AND (OLD.price_version_id,OLD.currency,OLD.base_minor,OLD.discount_minor,OLD.quote_id,OLD.assessed_at,OLD.policy_ref,OLD.state) IS DISTINCT FROM (NEW.price_version_id,NEW.currency,NEW.base_minor,NEW.discount_minor,NEW.quote_id,NEW.assessed_at,NEW.policy_ref,NEW.state))
 OR NEW.revision<>OLD.revision+1 THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Charge history immutable';END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER fin_charge_immutable BEFORE UPDATE OR DELETE ON visit_charge FOR EACH ROW EXECUTE FUNCTION b609_charge_immutable();
-- Schedule remains operational, but a terminal/duration change cannot silently reprice an assessed charge.
CREATE FUNCTION b609_appointment_finance() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.state IN ('canceled','no_show') AND OLD.state IS DISTINCT FROM NEW.state THEN
   UPDATE arama.visit_charge SET review_required=true,review_reason='terminal',revision=revision+1 WHERE appointment_id=NEW.id AND NOT (review_required AND review_reason='terminal');
 ELSIF (NEW.ends_at-NEW.starts_at) IS DISTINCT FROM (OLD.ends_at-OLD.starts_at) THEN
   UPDATE arama.visit_charge SET review_required=true,review_reason='duration_changed',revision=revision+1 WHERE appointment_id=NEW.id AND NOT (review_required AND review_reason='duration_changed');
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER fin_appointment_review AFTER UPDATE ON appointment FOR EACH ROW EXECUTE FUNCTION b609_appointment_finance();

DO $$ DECLARE f record; BEGIN
 FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='arama' AND p.proname LIKE 'b609_%' LOOP
   EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',f.sig);
   EXECUTE format('ALTER FUNCTION %s OWNER TO arama_iam_owner',f.sig);
 END LOOP;
END $$;
SET LOCAL ROLE arama_iam_owner;
CREATE OR REPLACE FUNCTION arama.b604_owner_actions(kind text) RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT ARRAY['schedule.agenda.read','schedule.availability.preview','schedule.shift.read','schedule.shift.change','appointment.create','appointment.cancel_scope','appointment.confirm','appointment.reschedule_scope','booking_request.read','booking_request.decide'] || CASE WHEN kind='private_practice' THEN ARRAY['schedule.private_block.manage','appointment.clinical.start','appointment.clinical.complete','booking_request.create','booking_request.withdraw','clinical.goal.manage','clinical.note.write','clinical.note.read','clinical.share.manage','exercise.catalog.read','exercise.personal.write','exercise.favorite.manage','plan.draft.write','plan.publish_renew_end','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read','conversation.read','conversation.send','message.read_mark','followup.task.manage','attachment.upload_link','attachment.read','attachment.revoke_link','reminder.manage'] ELSE ARRAY['appointment.arrival.record','reminder.manage'] || arama.b609_fin_actions() END
$$;
CREATE OR REPLACE FUNCTION arama.b603b_invitable(issuer uuid,ctx uuid,w uuid,sites uuid[],actions text[],staff_role text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE si uuid; act text;
BEGIN
 IF staff_role NOT IN ('T','R') OR cardinality(sites)<1 OR cardinality(sites)>100
    OR NOT ('workspace.read'=ANY(actions)) OR NOT (actions <@ (ARRAY['workspace.read','membership.read','patient.identity.read','patient.record.search','patient.record.create','patient.record.update','patient.access.invite','service.read','practitioner.profile.read','care.case.clinical.read','schedule.agenda.read','schedule.availability.preview','schedule.shift.read','schedule.shift.change','appointment.create','appointment.cancel_scope','appointment.confirm','appointment.reschedule_scope','appointment.arrival.record','appointment.clinical.start','appointment.clinical.complete','booking_request.read','booking_request.create','booking_request.decide','booking_request.withdraw','clinical.goal.manage','clinical.note.write','clinical.note.read','clinical.share.manage','exercise.catalog.read','exercise.personal.write','exercise.favorite.manage','plan.draft.write','plan.publish_renew_end','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read','conversation.read','conversation.send','message.read_mark','followup.task.manage','attachment.upload_link','attachment.read','attachment.revoke_link','reminder.manage'] || arama.b609_fin_actions()))
    OR (staff_role='R' AND actions&&ARRAY['care.case.clinical.read','appointment.clinical.start','appointment.clinical.complete','clinical.goal.manage','clinical.note.write','clinical.note.read','clinical.share.manage','exercise.catalog.read','exercise.personal.write','exercise.favorite.manage','plan.draft.write','plan.publish_renew_end','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read','conversation.read','conversation.send','message.read_mark','followup.task.manage','attachment.upload_link','attachment.read','attachment.revoke_link','finance.price.manage'])
    OR (staff_role='T' AND actions&&(ARRAY['patient.record.search','patient.record.update','appointment.arrival.record'] || arama.b609_fin_actions()))
 THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT 1 FROM arama.workspace WHERE id=w AND kind='clinic' AND state='active') THEN RETURN false; END IF;
 FOREACH si IN ARRAY sites LOOP
   IF NOT arama.b603_staff(issuer,ctx,'membership.invite',w,si,ARRAY['M']) THEN RETURN false; END IF;
   FOREACH act IN ARRAY actions LOOP
     IF act IN ('appointment.clinical.start','appointment.clinical.complete','booking_request.create','booking_request.withdraw','clinical.goal.manage','clinical.note.write','clinical.note.read','clinical.share.manage','exercise.catalog.read','exercise.personal.write','exercise.favorite.manage','plan.draft.write','plan.publish_renew_end','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read','conversation.read','conversation.send','message.read_mark','followup.task.manage','attachment.upload_link','attachment.read','attachment.revoke_link','reminder.manage') THEN
       IF NOT arama.b603_staff(issuer,ctx,'membership.grant_revoke',w,si,ARRAY['M']) THEN RETURN false; END IF;
     ELSIF act<>'care.case.clinical.read' AND NOT arama.b603_staff(issuer,ctx,act,w,si,ARRAY['M']) THEN RETURN false; END IF;
   END LOOP;
 END LOOP;
 RETURN true;
END $$;

CREATE OR REPLACE FUNCTION arama.b606_permissions(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session;ctx arama.actor_context;w arama.workspace;member arama.membership;target uuid:=(body->>'id')::uuid;claim arama.operation_record;grant_actions text[];revoke_actions text[];sites_to_change uuid[];site_key uuid;action_key text;result jsonb;
BEGIN
 sess=arama.b603_authenticated(access_hash);IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401);END IF;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=context_key AND account_id=sess.account_id AND revoked_at IS NULL FOR SHARE;
 SELECT * INTO w FROM arama.workspace WHERE id=ctx.workspace_id AND kind='clinic' AND state='active';
 IF ctx.id IS NULL OR w.id IS NULL THEN RETURN jsonb_build_object('error',404);END IF;

   -- Bounded administrative delegation only, existing non-manager staff, explicit sites.
   SELECT * INTO member FROM arama.membership WHERE id=target AND workspace_id=w.id AND state='active';
   IF member.id IS NULL OR ctx.role<>'M' OR member.id=ctx.membership_id OR member.account_id=sess.account_id
      OR NOT arama.b603_staff(sess.account_id,ctx.id,'membership.grant_revoke',w.id,NULL,ARRAY['M'])
   THEN RETURN jsonb_build_object('error',404); END IF;
   grant_actions=ARRAY(SELECT jsonb_array_elements_text(COALESCE(body->'grantActionIds','[]'::jsonb)));
   revoke_actions=ARRAY(SELECT jsonb_array_elements_text(COALESCE(body->'revokeActionIds','[]'::jsonb)));
   sites_to_change=ARRAY(SELECT jsonb_array_elements_text(body->'siteIds')::uuid);
   IF cardinality(sites_to_change)<1 OR cardinality(sites_to_change)>100 OR cardinality(grant_actions)+cardinality(revoke_actions)<1
      OR grant_actions&&revoke_actions OR NOT ((grant_actions||revoke_actions) <@ (ARRAY['workspace.read','membership.read','patient.record.create','patient.record.search','patient.identity.read','patient.record.update','service.read','schedule.agenda.read','schedule.availability.preview','schedule.shift.read','schedule.shift.change','appointment.create','appointment.cancel_scope','appointment.confirm','appointment.reschedule_scope','appointment.arrival.record','appointment.clinical.start','appointment.clinical.complete','booking_request.read','booking_request.create','booking_request.decide','booking_request.withdraw','clinical.goal.manage','clinical.note.write','clinical.note.read','clinical.share.manage','exercise.catalog.read','exercise.personal.write','exercise.favorite.manage','plan.draft.write','plan.publish_renew_end','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read','conversation.read','conversation.send','message.read_mark','followup.task.manage','attachment.upload_link','attachment.read','attachment.revoke_link','reminder.manage'] || arama.b609_fin_actions()))
   THEN RETURN jsonb_build_object('error',422); END IF;
   -- Lock target membership against other changes; manager cannot choose/create roles.
   SELECT * INTO member FROM arama.membership WHERE id=member.id AND state='active' FOR UPDATE;
   IF member.id IS NULL THEN RETURN jsonb_build_object('error',404); END IF;
   FOREACH site_key IN ARRAY sites_to_change LOOP
     IF NOT arama.b603_staff(sess.account_id,ctx.id,'membership.grant_revoke',w.id,site_key,ARRAY['M'])
      OR NOT EXISTS(SELECT 1 FROM arama.membership_scope sc WHERE sc.membership_id=member.id AND sc.workspace_id=w.id
          AND (sc.site_id IS NULL OR sc.site_id=site_key) AND sc.revoked_at IS NULL AND sc.valid_from<=statement_timestamp() AND (sc.valid_until IS NULL OR sc.valid_until>statement_timestamp()))
      OR NOT EXISTS(SELECT 1 FROM arama.actor_context c WHERE c.membership_id=member.id AND c.account_id=member.account_id
          AND c.role IN ('R','T') AND c.revoked_at IS NULL AND (c.site_id IS NULL OR c.site_id=site_key))
      OR EXISTS(SELECT 1 FROM arama.actor_context c WHERE c.membership_id=member.id AND c.role IN ('M','F') AND c.revoked_at IS NULL)
     THEN RETURN jsonb_build_object('error',404); END IF;
     FOREACH action_key IN ARRAY grant_actions||revoke_actions LOOP
       IF action_key IN ('appointment.clinical.start','appointment.clinical.complete','booking_request.create','booking_request.withdraw','clinical.goal.manage','clinical.note.write','clinical.note.read','clinical.share.manage','exercise.catalog.read','exercise.personal.write','exercise.favorite.manage','plan.draft.write','plan.publish_renew_end','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read','conversation.read','conversation.send','message.read_mark','followup.task.manage','attachment.upload_link','attachment.read','attachment.revoke_link','reminder.manage') THEN
         -- Same explicit delegation authority as the M016 invitation path.
         IF NOT arama.b603_staff(sess.account_id,ctx.id,'membership.grant_revoke',w.id,site_key,ARRAY['M']) THEN RETURN jsonb_build_object('error',403);END IF;
       ELSIF NOT arama.b603_staff(sess.account_id,ctx.id,action_key,w.id,site_key,ARRAY['M']) THEN RETURN jsonb_build_object('error',403);END IF;
       IF action_key=ANY(grant_actions) AND ((action_key IN ('appointment.clinical.start','appointment.clinical.complete','clinical.goal.manage','clinical.note.write','clinical.note.read','clinical.share.manage','exercise.catalog.read','exercise.personal.write','exercise.favorite.manage','plan.draft.write','plan.publish_renew_end','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read','conversation.read','conversation.send','message.read_mark','followup.task.manage','attachment.upload_link','attachment.read','attachment.revoke_link','finance.price.manage') AND EXISTS(SELECT 1 FROM arama.actor_context c WHERE c.membership_id=member.id AND c.revoked_at IS NULL AND c.role='R')) OR ((action_key IN ('appointment.arrival.record','patient.record.search','patient.record.update') OR action_key=ANY(arama.b609_fin_actions())) AND EXISTS(SELECT 1 FROM arama.actor_context c WHERE c.membership_id=member.id AND c.revoked_at IS NULL AND c.role='T'))) THEN RETURN jsonb_build_object('error',422);END IF;
       IF EXISTS(SELECT 1 FROM arama.permission_grant g WHERE g.membership_id=member.id AND g.site_id IS NULL AND g.action_id=action_key AND g.revoked_at IS NULL)
         THEN RETURN jsonb_build_object('error',422); END IF;
     END LOOP;
   END LOOP;
   claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
   IF claim.state='committed' THEN
     IF member.revision<>claim.result_revision THEN RETURN jsonb_build_object('error',409); END IF;
   ELSE
     IF member.revision::text IS DISTINCT FROM body->>'revision' THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale revision'; END IF;
     FOREACH site_key IN ARRAY sites_to_change LOOP
       FOREACH action_key IN ARRAY grant_actions LOOP
         IF NOT EXISTS(SELECT 1 FROM arama.permission_grant g WHERE g.membership_id=member.id AND g.site_id=site_key AND g.action_id=action_key AND g.revoked_at IS NULL AND g.valid_from<=statement_timestamp() AND (g.valid_until IS NULL OR g.valid_until>statement_timestamp())) THEN
           INSERT INTO arama.permission_grant(workspace_id,membership_id,site_id,action_id,grantor_account_id) VALUES(w.id,member.id,site_key,action_key,sess.account_id);
         END IF;
       END LOOP;
       UPDATE arama.permission_grant SET revoked_at=statement_timestamp() WHERE membership_id=member.id AND site_id=site_key AND action_id=ANY(revoke_actions) AND revoked_at IS NULL;
     END LOOP;
     UPDATE arama.membership SET revision=revision+1 WHERE id=member.id RETURNING * INTO member;
     PERFORM arama.b603_commit(claim.id,member.id,member.revision);
     PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'membership.grant_revoke',member.id,correlation);
   END IF;
   SELECT jsonb_build_object('id',member.id,'workspaceId',w.id,'displayName',p.display_name,'status',member.state,'siteIds',to_jsonb(sites_to_change),'revision',member.revision::text)
   INTO result FROM arama.account a JOIN arama.person p ON p.id=a.person_id WHERE a.id=member.account_id;
   RETURN result;
END $$;

CREATE OR REPLACE FUNCTION arama.b604_schedule(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session; ctx arama.actor_context; w arama.workspace; si arama.site; svc arama.service_offering; rec arama.patient_record; ap arama.appointment; sr arama.shift_rule; pb arama.private_block; bs arama.booking_series; claim arama.operation_record;
 p uuid; self_p uuid; rid uuid; sid uuid; svc_id uuid; site_key uuid; case_key uuid; aid uuid; first_id uuid; action_key text; result jsonb:='[]'; g uuid; active_member uuid;
 st timestamptz; en timestamptz; wall timestamp; dur int; cnt int:=1; step_days int:=1; i int; start_day date; end_day date; d date; zone text; kind text; old_state text; slots jsonb:='[]'; lim int; cursor_id uuid;
BEGIN
 IF op NOT IN ('schAgenda','schPreview','schBook','schCancel','schConfirm','schShiftCreate','schShiftUpdate','schShiftList','schBlockCreate','schExceptionCreate') THEN RETURN jsonb_build_object('error',404); END IF;
 sess=arama.b603_authenticated(access_hash);
 IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401); END IF;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=context_key AND account_id=sess.account_id AND revoked_at IS NULL FOR SHARE;
 IF ctx.id IS NULL OR ctx.role NOT IN ('T','R','M') THEN RETURN jsonb_build_object('error',404); END IF;
 SELECT * INTO w FROM arama.workspace WHERE id=ctx.workspace_id AND state='active';
 IF w.id IS NULL THEN RETURN jsonb_build_object('error',404); END IF;
 SELECT pp.id INTO self_p FROM arama.practitioner_profile pp JOIN arama.account ac ON ac.person_id=pp.person_id WHERE ac.id=sess.account_id AND pp.professional_state='verified';
 p=(body->>'practitionerId')::uuid; rid=(body->>'recordId')::uuid; svc_id=(body->>'serviceId')::uuid; site_key=(body->>'siteId')::uuid; case_key=(body->>'caseId')::uuid;
 IF op='schAgenda' THEN
   start_day=(body->>'from')::date; end_day=(body->>'to')::date; lim=LEAST(100,GREATEST(1,COALESCE((body->>'limit')::int,30))); cursor_id=(body->>'cursor')::uuid;
   IF start_day IS NULL OR end_day IS NULL OR end_day<start_day OR end_day-start_day>31 THEN RETURN jsonb_build_object('error',400); END IF;
   IF NOT arama.b603_staff(sess.account_id,ctx.id,'schedule.agenda.read',w.id,site_key,ARRAY['T','R','M']) THEN RETURN jsonb_build_object('error',404); END IF;
   FOR ap IN SELECT * FROM arama.appointment a WHERE a.workspace_id=w.id AND a.local_date BETWEEN start_day AND end_day AND (site_key IS NULL OR a.site_id=site_key) AND (p IS NULL OR a.practitioner_id=p) AND (rid IS NULL OR a.record_id=rid) AND (cursor_id IS NULL OR a.id>cursor_id) ORDER BY a.id LOOP
     IF (ctx.role<>'T' OR ap.practitioner_id=self_p) AND arama.b603_staff(sess.account_id,ctx.id,'schedule.agenda.read',w.id,ap.site_id,ARRAY['T','R','M']) THEN
       result=result||jsonb_build_array(arama.b604_view(ap)); EXIT WHEN jsonb_array_length(result)>lim;
     END IF;
   END LOOP;
   RETURN arama.b603_page(result,lim);
 END IF;
 IF op='schBlockCreate' THEN
   IF ctx.role<>'T' OR self_p IS NULL OR w.kind<>'private_practice' OR w.owner_account_id<>sess.account_id OR NOT arama.b603_staff(sess.account_id,ctx.id,'schedule.private_block.manage',w.id,NULL,ARRAY['T']) THEN RETURN jsonb_build_object('error',404); END IF;
   st=(body->>'startsAt')::timestamptz;en=(body->>'endsAt')::timestamptz;
   IF st IS NULL OR en IS NULL OR en<=st OR en-st>interval '31 days' OR body?'reason' THEN RETURN jsonb_build_object('error',422); END IF;
   claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
   IF claim.state='committed' THEN SELECT * INTO pb FROM arama.private_block WHERE id=claim.result_resource_id AND practitioner_id=self_p AND revoked_at IS NULL;
     IF pb.id IS NULL OR pb.revision<>claim.result_revision THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
   ELSE
     PERFORM arama.b604_guard(self_p);
     IF st<statement_timestamp() OR EXISTS(SELECT 1 FROM arama.occupancy o JOIN arama.resource_guard rg ON rg.id=o.guard_id WHERE rg.practitioner_id=self_p AND o.occupied&&tstzrange(st,en,'[)')) OR EXISTS(SELECT 1 FROM arama.appointment a WHERE a.practitioner_id=self_p AND a.state IN ('scheduled','confirmed','in_progress') AND a.starts_at<en AND a.ends_at>st) OR EXISTS(SELECT 1 FROM arama.private_block b WHERE b.practitioner_id=self_p AND b.revoked_at IS NULL AND b.starts_at<en AND b.ends_at>st) THEN RAISE EXCEPTION USING ERRCODE='AR406',MESSAGE='Unavailable'; END IF;
     INSERT INTO arama.private_block(practitioner_id,starts_at,ends_at) VALUES(self_p,st,en) RETURNING * INTO pb;
     INSERT INTO arama.occupancy(guard_id,private_block_id,occupied) SELECT id,pb.id,tstzrange(st,en,'[)') FROM arama.resource_guard WHERE practitioner_id=self_p;
     PERFORM arama.b603_commit(claim.id,pb.id,pb.revision); PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'schedule.private_block.manage',pb.id,correlation);
   END IF;
   RETURN jsonb_build_object('id',pb.id,'startsAt',pb.starts_at,'endsAt',pb.ends_at,'revision',pb.revision::text);
 END IF;
 IF op IN ('schCancel','schConfirm') THEN
   SELECT * INTO ap FROM arama.appointment WHERE id=(body->>'id')::uuid AND workspace_id=w.id;
   IF ap.id IS NULL OR (ctx.role='T' AND ap.practitioner_id IS DISTINCT FROM self_p) THEN RETURN jsonb_build_object('error',404); END IF;
   action_key=CASE WHEN op='schCancel' THEN 'appointment.cancel_scope' ELSE 'appointment.confirm' END;
   IF NOT arama.b603_staff(sess.account_id,ctx.id,action_key,w.id,ap.site_id,ARRAY['T','R','M']) THEN RETURN jsonb_build_object('error',404); END IF;
   IF op='schCancel' AND (body->>'scope' IS DISTINCT FROM 'one' OR COALESCE(body->>'reason','') NOT IN ('patient_request','provider_unavailable','other')) THEN RETURN jsonb_build_object('error',422); END IF;
   -- Revoked provider/catalog eligibility blocks confirmation of a future commitment;
   -- cancellation by still-authorized staff remains possible to release its capacity.
   IF op='schConfirm' THEN
     SELECT * INTO svc FROM arama.service_offering WHERE id=ap.service_id AND active FOR SHARE;
     IF svc.id IS NULL OR NOT arama.b604_provider(w.id,ap.site_id,ap.service_id,ap.practitioner_id,ap.starts_at,ap.ends_at) THEN RETURN jsonb_build_object('error',404); END IF;
   END IF;
   claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
   PERFORM arama.b604_guard(ap.practitioner_id,ap.subject_id);
   SELECT * INTO ap FROM arama.appointment WHERE id=ap.id FOR UPDATE;
   IF claim.state='committed' THEN
     IF ap.revision<>claim.result_revision THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
   ELSE
     IF ap.revision::text IS DISTINCT FROM body->>'revision' THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale'; END IF;
     IF ap.starts_at<statement_timestamp() OR ap.state NOT IN ('scheduled','confirmed') OR EXISTS(SELECT 1 FROM arama.attendance_event WHERE appointment_id=ap.id) OR (op='schConfirm' AND ap.state<>'scheduled') THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
     old_state=ap.state;
     UPDATE arama.appointment SET state=CASE WHEN op='schCancel' THEN 'canceled' ELSE 'confirmed' END,revision=revision+1 WHERE id=ap.id RETURNING * INTO ap;
     IF op='schCancel' THEN DELETE FROM arama.occupancy WHERE appointment_id=ap.id; END IF;
     INSERT INTO arama.appointment_event(workspace_id,appointment_id,actor_account_id,actor_context_id,previous_state,next_state,reason,revision) VALUES(w.id,ap.id,sess.account_id,ctx.id,old_state,ap.state,body->>'reason',ap.revision);
     PERFORM arama.b603_commit(claim.id,ap.id,ap.revision); PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,action_key,ap.id,correlation);
   END IF;
   IF op='schCancel' THEN RETURN jsonb_build_object('items',jsonb_build_array(arama.b604_view(ap))); END IF;
   RETURN arama.b604_view(ap);
 END IF;
 IF op='schShiftUpdate' THEN
   SELECT * INTO sr FROM arama.shift_rule WHERE id=(body->>'id')::uuid AND workspace_id=w.id;
   IF sr.id IS NULL OR p IS DISTINCT FROM sr.practitioner_id THEN RETURN jsonb_build_object('error',404); END IF; site_key=sr.site_id;
 END IF;
 SELECT * INTO si FROM arama.site WHERE id=site_key AND workspace_id=w.id AND state='active' FOR SHARE;
 IF si.id IS NULL THEN RETURN jsonb_build_object('error',404); END IF;
 zone=si.timezone;
 IF op='schShiftList' THEN
   IF NOT arama.b603_staff(sess.account_id,ctx.id,'schedule.shift.read',w.id,si.id,ARRAY['T','R','M']) THEN RETURN jsonb_build_object('error',404); END IF;
   lim=LEAST(100,GREATEST(1,COALESCE((body->>'limit')::int,30)));cursor_id=(body->>'cursor')::uuid;
   SELECT COALESCE(jsonb_agg(item ORDER BY id),'[]') INTO result FROM (SELECT r.id,arama.b604_shift_view(r) item FROM arama.shift_rule r WHERE r.site_id=si.id AND (ctx.role<>'T' OR r.practitioner_id=self_p) AND (p IS NULL OR r.practitioner_id=p) AND (cursor_id IS NULL OR r.id>cursor_id) ORDER BY r.id LIMIT lim+1) q;
   RETURN arama.b603_page(result,lim);
 END IF;
 IF (ctx.role='T' AND p IS DISTINCT FROM self_p) OR p IS NULL THEN RETURN jsonb_build_object('error',404); END IF;
 IF op IN ('schShiftCreate','schShiftUpdate','schExceptionCreate') THEN
   IF NOT arama.b603_staff(sess.account_id,ctx.id,'schedule.shift.change',w.id,si.id,ARRAY['T','R','M']) THEN RETURN jsonb_build_object('error',404); END IF;
   -- Shift rules only for a currently active local therapist relationship.
   SELECT m.id INTO active_member FROM arama.membership m JOIN arama.account a ON a.id=m.account_id JOIN arama.practitioner_profile pp ON pp.person_id=a.person_id JOIN arama.membership_scope sc ON sc.membership_id=m.id
   WHERE m.workspace_id=w.id AND pp.id=p AND pp.professional_state='verified' AND a.state='active' AND m.state='active' AND m.valid_from<=statement_timestamp() AND (m.valid_until IS NULL OR m.valid_until>statement_timestamp()) AND sc.revoked_at IS NULL AND sc.valid_from<=statement_timestamp() AND (sc.valid_until IS NULL OR sc.valid_until>statement_timestamp()) AND (sc.site_id IS NULL OR sc.site_id=si.id)
   AND EXISTS(SELECT 1 FROM arama.actor_context c WHERE c.membership_id=m.id AND c.role='T' AND c.revoked_at IS NULL AND (c.site_id IS NULL OR c.site_id=si.id)) LIMIT 1 FOR SHARE OF m,a,pp,sc;
   IF active_member IS NULL THEN RETURN jsonb_build_object('error',404); END IF;
   claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
   PERFORM arama.b604_guard(p);
   IF op='schExceptionCreate' THEN
     st=(body->>'startsAt')::timestamptz;en=(body->>'endsAt')::timestamptz;kind=body->>'kind';
     IF st IS NULL OR en IS NULL OR en<=st OR en-st>interval '31 days' OR kind NOT IN ('break','leave','override') THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid'; END IF;
     IF claim.state='committed' THEN aid=claim.result_resource_id;
     ELSE
       IF st<statement_timestamp() OR (kind IN ('break','leave') AND EXISTS(SELECT 1 FROM arama.appointment a WHERE a.site_id=si.id AND a.practitioner_id=p AND a.state IN ('scheduled','confirmed','in_progress') AND a.starts_at<en AND a.ends_at>st)) THEN RAISE EXCEPTION USING ERRCODE='AR406',MESSAGE='Unavailable'; END IF;
       INSERT INTO arama.availability_exception(workspace_id,site_id,practitioner_id,kind,starts_at,ends_at) VALUES(w.id,si.id,p,kind,st,en) RETURNING id INTO aid;
       PERFORM arama.b603_commit(claim.id,aid,1);PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'schedule.shift.change',aid,correlation);
     END IF;
     RETURN jsonb_build_object('id',aid,'siteId',si.id,'practitionerId',p,'kind',kind,'startsAt',st,'endsAt',en,'revision','1');
   END IF;
   IF claim.state='committed' THEN
     SELECT * INTO sr FROM arama.shift_rule WHERE id=claim.result_resource_id AND site_id=si.id;
     IF sr.id IS NULL OR sr.revision<>claim.result_revision THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
   ELSE
     IF (body->>'weekday')::int NOT BETWEEN 1 AND 7 OR (body->>'localEnd')::time <= (body->>'localStart')::time OR (body->>'effectiveTo')::date<(body->>'effectiveFrom')::date THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid'; END IF;
     IF op='schShiftCreate' THEN
       INSERT INTO arama.shift_rule(workspace_id,site_id,practitioner_id,weekday,local_start,local_end,effective_from,effective_to) VALUES(w.id,si.id,p,(body->>'weekday')::int,(body->>'localStart')::time,(body->>'localEnd')::time,(body->>'effectiveFrom')::date,(body->>'effectiveTo')::date) RETURNING * INTO sr;
     ELSE
       UPDATE arama.shift_rule SET weekday=(body->>'weekday')::int,local_start=(body->>'localStart')::time,local_end=(body->>'localEnd')::time,effective_from=(body->>'effectiveFrom')::date,effective_to=(body->>'effectiveTo')::date,revision=revision+1 WHERE id=sr.id AND revision::text=body->>'revision' RETURNING * INTO sr;
       IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale'; END IF;
     END IF;
     IF EXISTS(SELECT 1 FROM arama.appointment a WHERE a.site_id=si.id AND a.practitioner_id=p AND a.ends_at>statement_timestamp() AND a.state IN ('scheduled','confirmed','in_progress') AND NOT arama.b604_shift_ok(si.id,p,a.starts_at,a.ends_at,zone)) THEN RAISE EXCEPTION USING ERRCODE='AR406',MESSAGE='Unavailable'; END IF;
     PERFORM arama.b603_commit(claim.id,sr.id,sr.revision);PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'schedule.shift.change',sr.id,correlation);
   END IF;
   RETURN arama.b604_shift_view(sr);
 END IF;
 -- Booking/preview: same scope, service+record relation and current eligibility.
 action_key=CASE WHEN op='schBook' THEN 'appointment.create' ELSE 'schedule.availability.preview' END;
 IF NOT arama.b603_staff(sess.account_id,ctx.id,action_key,w.id,si.id,ARRAY['T','R','M']) THEN RETURN jsonb_build_object('error',404); END IF;
 SELECT s.* INTO svc FROM arama.service_offering s JOIN arama.site_service ss ON ss.service_id=s.id AND ss.workspace_id=s.workspace_id WHERE s.id=svc_id AND s.workspace_id=w.id AND ss.site_id=si.id AND s.active FOR SHARE OF s;
 IF svc.id IS NULL OR (svc.modality='in_person' AND si.location_type<>'physical') THEN RETURN jsonb_build_object('error',404); END IF;
 IF rid IS NOT NULL THEN
   SELECT * INTO rec FROM arama.patient_record WHERE id=rid AND workspace_id=w.id AND state='active' FOR SHARE;
   IF rec.id IS NULL OR NOT EXISTS(SELECT 1 FROM arama.patient_site_access WHERE record_id=rid AND site_id=si.id AND revoked_at IS NULL AND valid_from<=statement_timestamp() AND (valid_until IS NULL OR valid_until>statement_timestamp())) OR NOT arama.b603_record_allowed(sess.account_id,ctx.id,rid,'patient.identity.read') THEN RETURN jsonb_build_object('error',404); END IF;
 END IF;
 IF op='schPreview' THEN
   dur=(body->>'durationMinutes')::int; start_day=(body->>'from')::date;end_day=(body->>'to')::date;
   IF dur IS NULL OR NOT dur=ANY(svc.duration_minutes) OR start_day IS NULL OR end_day IS NULL OR end_day<start_day OR end_day-start_day>14 THEN RETURN jsonb_build_object('error',422); END IF;
   IF NOT arama.b604_provider(w.id,si.id,svc.id,p,statement_timestamp(),statement_timestamp()) THEN RETURN jsonb_build_object('error',404); END IF;
   FOR wall IN SELECT generate_series(start_day::timestamp,end_day::timestamp+interval '23 hours 45 minutes',interval '15 minutes') LOOP
     st=arama.b604_instant(wall,zone);en=st+make_interval(mins=>dur);
     IF st IS NOT NULL AND arama.b604_provider(w.id,si.id,svc.id,p,st,en) AND arama.b604_available(si.id,p,rec.subject_id,st,en,zone,svc.modality) THEN
       slots=slots||jsonb_build_array(jsonb_build_object('startsAt',st,'endsAt',en)); EXIT WHEN jsonb_array_length(slots)>=100;
     END IF;
   END LOOP;
   RETURN jsonb_build_object('windows',slots,'advisory',true);
 END IF;
 dur=(body->'slot'->>'durationMinutes')::int; wall=(body->'slot'->>'localDate')::date+(body->'slot'->>'localTime')::time;
 IF rec.id IS NULL OR dur IS NULL OR NOT dur=ANY(svc.duration_minutes) OR body->'slot'->>'timezone' IS DISTINCT FROM zone OR wall IS NULL OR extract(minute FROM wall)::int%15<>0 OR extract(second FROM wall)<>0 THEN RETURN jsonb_build_object('error',422); END IF;
 st=arama.b604_instant(wall,zone);
 IF st IS NULL OR st IS DISTINCT FROM (body->'slot'->>'startsAt')::timestamptz THEN RETURN jsonb_build_object('error',422); END IF;
 IF case_key IS NOT NULL AND NOT EXISTS(SELECT 1 FROM arama.care_case c WHERE c.id=case_key AND c.workspace_id=w.id AND c.record_id=rec.id AND c.state IN ('pending','active')) THEN RETURN jsonb_build_object('error',404); END IF;
 IF body?'recurrence' THEN cnt=(body->'recurrence'->>'count')::int;kind=body->'recurrence'->>'kind';step_days=CASE kind WHEN 'daily' THEN 1 WHEN 'weekly' THEN 7 WHEN 'biweekly' THEN 14 ELSE 0 END; IF cnt IS NULL OR cnt NOT BETWEEN 2 AND 12 OR step_days=0 THEN RETURN jsonb_build_object('error',422); END IF; END IF;
 -- Revalidate every provider interval while holding provider and membership locks before capacity guards.
 FOR i IN 0..cnt-1 LOOP
   st=arama.b604_instant(wall+make_interval(days=>i*step_days),zone);en=st+make_interval(mins=>dur);
   IF st IS NULL OR NOT arama.b604_provider(w.id,si.id,svc.id,p,st,en) THEN RETURN jsonb_build_object('error',404); END IF;
 END LOOP;
 claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
 PERFORM arama.b604_guard(p,rec.subject_id);
 IF claim.state='committed' THEN
   SELECT * INTO ap FROM arama.appointment WHERE id=claim.result_resource_id AND workspace_id=w.id AND site_id=si.id AND record_id=rec.id AND practitioner_id=p;
   IF ap.id IS NULL OR ap.revision<>claim.result_revision OR EXISTS(SELECT 1 FROM arama.appointment a WHERE a.series_id=ap.series_id AND a.revision<>1) THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
   SELECT jsonb_agg(arama.b604_view(a) ORDER BY a.starts_at) INTO result FROM arama.appointment a WHERE a.id=ap.id OR a.series_id=ap.series_id;
 ELSE
   IF body?'quoteId' THEN
     IF w.kind<>'clinic' OR cnt<>1 THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid quote scope';END IF;
     PERFORM arama.b609_verify_quote(sess.account_id,ctx.id,w.id,si.id,svc.id,dur,(body->>'quoteId')::uuid);
   END IF;
   IF cnt>1 THEN INSERT INTO arama.booking_series(workspace_id,site_id,record_id,service_id,practitioner_id,recurrence_kind,interval_count,occurrence_count,start_local,timezone) VALUES(w.id,si.id,rec.id,svc.id,p,kind,1,cnt,wall,zone) RETURNING * INTO bs; END IF;
   FOR i IN 0..cnt-1 LOOP
     st=arama.b604_instant(wall+make_interval(days=>i*step_days),zone);en=st+make_interval(mins=>dur);
     IF NOT arama.b604_available(si.id,p,rec.subject_id,st,en,zone,svc.modality) THEN RAISE EXCEPTION USING ERRCODE='AR406',MESSAGE='Unavailable'; END IF;
     INSERT INTO arama.appointment(workspace_id,site_id,record_id,subject_id,service_id,practitioner_id,case_id,series_id,series_index,service_name_snapshot,modality,starts_at,ends_at,timezone,local_date,state) VALUES(w.id,si.id,rec.id,rec.subject_id,svc.id,p,case_key,bs.id,CASE WHEN bs.id IS NOT NULL THEN i+1 END,svc.name,svc.modality,st,en,zone,(st AT TIME ZONE zone)::date,'scheduled') RETURNING * INTO ap;
     IF i=0 THEN first_id=ap.id; END IF;
     INSERT INTO arama.occupancy(guard_id,appointment_id,occupied) SELECT id,ap.id,tstzrange(st,en,'[)') FROM arama.resource_guard WHERE practitioner_id=p OR subject_id=rec.subject_id;
     INSERT INTO arama.appointment_event(workspace_id,appointment_id,actor_account_id,actor_context_id,next_state,after_snapshot,revision) VALUES(w.id,ap.id,sess.account_id,ctx.id,'scheduled',jsonb_build_object('startsAt',st,'endsAt',en),1);
     IF w.kind='clinic' THEN INSERT INTO arama.visit_charge(workspace_id,appointment_id,site_id,currency,service_name_snapshot,duration_minutes_snapshot,state,quote_id) VALUES(w.id,ap.id,si.id,'IRR',svc.name,dur,'needs_policy',(body->>'quoteId')::uuid); END IF;
     PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'appointment.create',ap.id,correlation);
     result=result||jsonb_build_array(arama.b604_view(ap));
   END LOOP;
   PERFORM arama.b603_commit(claim.id,first_id,1);
 END IF;
 RETURN jsonb_build_object('items',result);
END $$;

SET LOCAL ROLE arama_migration_owner;

-- Balance is a projection of immutable adjustments and movements, not a mutable money field.
CREATE FUNCTION b609_charge_view(ch arama.visit_charge) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE total numeric;net numeric;out jsonb;
BEGIN
 out=jsonb_build_object('id',ch.id,'appointmentId',ch.appointment_id,'currencyCode',ch.currency,'state',ch.state,'revision',ch.revision::text,'reviewRequired',ch.review_required);
 IF ch.review_required THEN out=out||jsonb_build_object('reviewReason',ch.review_reason);END IF;
 IF ch.state='assessed' THEN
   SELECT ch.base_minor-ch.discount_minor+COALESCE(sum(delta_minor),0) INTO total FROM arama.charge_adjustment WHERE charge_id=ch.id;
   SELECT COALESCE(sum(amount_minor),0) INTO net FROM arama.money_movement WHERE charge_id=ch.id;
   out=out||jsonb_build_object('assessedMinor',total::text,'netReceivedMinor',net::text,'balanceMinor',(total-net)::text);
 END IF;
 RETURN out;
END $$;
CREATE FUNCTION b609_charge_commands(op text,a uuid,c uuid,input jsonb,correlation uuid) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE ch arama.visit_charge;pol arama.synthetic_finance_policy;claim arama.operation_record;delta bigint;v jsonb;total numeric;action_key text;
BEGIN
 IF op='finChargeGet' THEN SELECT * INTO ch FROM arama.visit_charge WHERE appointment_id=(input->>'id')::uuid;
 ELSE SELECT * INTO ch FROM arama.visit_charge WHERE id=(input->>'id')::uuid;END IF;
 action_key=CASE WHEN op='finChargeGet' THEN 'finance.charge.read' ELSE 'finance.charge.adjust' END;
 IF ch.id IS NULL OR NOT arama.b609_allowed(a,c,ch.workspace_id,ch.site_id,action_key) THEN RETURN jsonb_build_object('error',404);END IF;
 IF op='finChargeGet' THEN
   SELECT * INTO ch FROM arama.visit_charge WHERE id=ch.id FOR SHARE;
   RETURN arama.b609_charge_view(ch);
 END IF;
 claim=arama.b603_claim(a,c::text,op,input);
 SELECT * INTO ch FROM arama.visit_charge WHERE id=ch.id FOR UPDATE;
 IF claim.state='committed' THEN
   IF claim.result_resource_id IS DISTINCT FROM ch.id THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
   RETURN arama.b609_charge_view(ch);
 END IF;
 IF ch.revision::text IS DISTINCT FROM input->>'revision' THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale';END IF;
 pol=arama.b609_policy(ch.workspace_id,ch.site_id);
 IF pol.site_id IS NULL OR ch.state<>'assessed' OR ch.policy_ref IS DISTINCT FROM pol.policy_ref OR ch.currency<>pol.currency OR ch.review_required
 OR input->>'policyRef' IS DISTINCT FROM pol.policy_ref THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Policy unavailable';END IF;
 IF NOT pol.allow_adjustment_after_receipt AND EXISTS(SELECT 1 FROM arama.money_movement WHERE charge_id=ch.id) THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Policy unavailable';END IF;
 delta=(input->>'deltaMinor')::bigint;v=arama.b609_charge_view(ch);total=(v->>'assessedMinor')::numeric+delta;
 IF delta=0 OR abs(delta)>1000000000000 OR total<ch.base_minor-floor(ch.base_minor::numeric*pol.max_discount_bps/10000) OR total>ch.base_minor THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid adjustment';END IF;
 INSERT INTO arama.charge_adjustment(workspace_id,charge_id,delta_minor,kind,reason,policy_ref,actor_account_id) VALUES(ch.workspace_id,ch.id,delta,'synthetic_discount',input->>'reason',pol.policy_ref,a);
 UPDATE arama.visit_charge SET revision=revision+1 WHERE id=ch.id RETURNING * INTO ch;
 PERFORM arama.b603_commit(claim.id,ch.id,ch.revision);PERFORM arama.b603_audit(a,c,ch.workspace_id,action_key,ch.id,correlation);
 PERFORM arama.b608_event(ch.workspace_id,a,c,'finance.charge.adjusted',ch.id,ch.revision,NULL,correlation,statement_timestamp(),'finance-sync-v1');
 RETURN arama.b609_charge_view(ch);
END $$;

CREATE FUNCTION b609_receipt_view(r arama.receipt) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT r.snapshot||jsonb_build_object('id',r.id,'receiptNumber',r.receipt_number)
$$;
CREATE FUNCTION b609_original_available(m arama.money_movement) RETURNS numeric LANGUAGE sql VOLATILE SET search_path=pg_catalog AS $$
 SELECT m.amount_minor+COALESCE((SELECT sum(amount_minor) FROM arama.money_movement WHERE original_movement_id=m.id AND kind='receipt_correction'),0)
 -COALESCE((SELECT sum(amount_minor) FROM arama.refund_allocation WHERE original_receipt_id=m.id),0)
$$;
CREATE FUNCTION b609_movement(op text,a uuid,c uuid,input jsonb,correlation uuid) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE ch arama.visit_charge;pol arama.synthetic_finance_policy;claim arama.operation_record;site_row arama.site;day_row arama.cash_day;
 m arama.money_movement;original arama.money_movement;r arama.receipt;action_key text;kind_key text;method_key text:=input->>'method';cur text;amount bigint;local_day date;orig_key uuid;allocation jsonb;sum_alloc numeric:=0;alloc_amount bigint;v jsonb;net numeric;total numeric;
BEGIN
 SELECT * INTO ch FROM arama.visit_charge WHERE id=(input->>'id')::uuid;
 action_key=CASE op WHEN 'finPayment' THEN 'finance.movement.receive' WHEN 'finRefund' THEN 'finance.movement.refund' ELSE 'finance.movement.correct' END;
 IF ch.id IS NULL OR NOT arama.b609_allowed(a,c,ch.workspace_id,ch.site_id,action_key) THEN RETURN jsonb_build_object('error',404);END IF;
 claim=arama.b603_claim(a,c::text,op,input);
 IF claim.state='committed' THEN
   SELECT rr.* INTO r FROM arama.receipt rr JOIN arama.money_movement mm ON mm.id=rr.movement_id WHERE rr.id=claim.result_resource_id AND mm.charge_id=ch.id AND rr.site_id=ch.site_id;
   IF r.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
   RETURN arama.b609_receipt_view(r);
 END IF;
 -- All mutations on a charge serialize; cash-day lock is always acquired second.
 SELECT * INTO ch FROM arama.visit_charge WHERE id=ch.id FOR UPDATE;
 IF ch.revision::text IS DISTINCT FROM input->>'revision' THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale';END IF;
 pol=arama.b609_policy(ch.workspace_id,ch.site_id);
 IF pol.site_id IS NULL OR ch.state<>'assessed' OR ch.policy_ref IS DISTINCT FROM pol.policy_ref OR ch.currency<>pol.currency
 OR (op='finPayment' AND ch.review_required) OR (op='finRefund' AND NOT pol.allow_refund) OR (op='finCorrection' AND NOT pol.allow_correction)
 THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Policy unavailable';END IF;
 cur=CASE WHEN op='finCorrection' THEN input->>'currencyCode' ELSE input->'amount'->>'currencyCode' END;
 IF cur IS DISTINCT FROM ch.currency::text OR method_key NOT IN ('cash','card_terminal') THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid';END IF;
 amount=CASE WHEN op='finCorrection' THEN (input->>'deltaMinor')::bigint ELSE (input->'amount'->>'amountMinor')::bigint END;
 IF amount IS NULL OR amount=0 OR abs(amount)>1000000000000 OR (op<>'finCorrection' AND amount<0) THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid';END IF;
 v=arama.b609_charge_view(ch);net=(v->>'netReceivedMinor')::numeric;total=(v->>'assessedMinor')::numeric;
 IF op='finPayment' THEN
   kind_key='payment';IF net+amount>total THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Overpayment';END IF;
 ELSIF op='finRefund' THEN
   kind_key='refund';
   IF net<amount OR jsonb_array_length(input->'allocations') NOT BETWEEN 1 AND 100 OR
   (SELECT count(DISTINCT x->>'originalMovementId') FROM jsonb_array_elements(input->'allocations') x)<>jsonb_array_length(input->'allocations')
   THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid refund';END IF;
   FOR allocation IN SELECT value FROM jsonb_array_elements(input->'allocations') LOOP
     SELECT * INTO original FROM arama.money_movement WHERE id=(allocation->>'originalMovementId')::uuid AND charge_id=ch.id AND site_id=ch.site_id AND kind='payment' AND currency=cur AND method=method_key;
     alloc_amount=(allocation->>'amountMinor')::bigint;
     IF original.id IS NULL OR alloc_amount<=0 OR alloc_amount>arama.b609_original_available(original) THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid refund source';END IF;
     sum_alloc=sum_alloc+alloc_amount;orig_key=original.id;
   END LOOP;
   IF sum_alloc<>amount THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid allocations';END IF;
   IF jsonb_array_length(input->'allocations')<>1 THEN orig_key=NULL;END IF;
   amount=-amount;
 ELSE
   kind_key='receipt_correction';orig_key=(input->>'originalMovementId')::uuid;
   SELECT * INTO original FROM arama.money_movement WHERE id=orig_key AND charge_id=ch.id AND site_id=ch.site_id AND kind='payment' AND currency=cur AND method=method_key;
   IF original.id IS NULL OR net+amount<0 OR (amount>0 AND net+amount>total) OR arama.b609_original_available(original)+amount<0
   THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid correction';END IF;
 END IF;
 SELECT * INTO site_row FROM arama.site WHERE id=ch.site_id AND workspace_id=ch.workspace_id;
 local_day=(statement_timestamp() AT TIME ZONE site_row.timezone)::date;
 IF (input->>'businessDate')::date IS DISTINCT FROM local_day THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid business date';END IF;
 INSERT INTO arama.cash_day(workspace_id,site_id,business_date,timezone,currency,state) VALUES(ch.workspace_id,ch.site_id,local_day,site_row.timezone,cur,'open')
 ON CONFLICT(site_id,business_date,currency) DO NOTHING;
 SELECT * INTO day_row FROM arama.cash_day WHERE workspace_id=ch.workspace_id AND site_id=ch.site_id AND business_date=local_day AND currency=cur FOR UPDATE;
 IF day_row.state IS DISTINCT FROM 'open' OR day_row.timezone IS DISTINCT FROM site_row.timezone THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Day closed';END IF;
 INSERT INTO arama.money_movement(workspace_id,site_id,currency,charge_id,cash_day_id,operation_record_id,original_movement_id,amount_minor,kind,method,reason,actor_account_id,actor_context_id,occurred_at)
 VALUES(ch.workspace_id,ch.site_id,cur,ch.id,day_row.id,claim.id,orig_key,amount,kind_key,method_key,input->>'reason',a,c,statement_timestamp()) RETURNING * INTO m;
 IF op='finRefund' THEN
   FOR allocation IN SELECT value FROM jsonb_array_elements(input->'allocations') LOOP
     INSERT INTO arama.refund_allocation(workspace_id,refund_id,original_receipt_id,charge_id,currency,amount_minor) VALUES(ch.workspace_id,m.id,(allocation->>'originalMovementId')::uuid,ch.id,cur,(allocation->>'amountMinor')::bigint);
   END LOOP;
 END IF;
 INSERT INTO arama.receipt(workspace_id,movement_id,site_id,receipt_number,snapshot,issued_by)
 VALUES(ch.workspace_id,m.id,ch.site_id,'SYN-'||local_day::text||'-'||m.id::text,
 jsonb_build_object('signedAmountMinor',amount::text,'currencyCode',cur,'method',method_key,'recordedAt',m.occurred_at,'movementId',m.id,'chargeId',ch.id,'cashDayId',day_row.id),a) RETURNING * INTO r;
 UPDATE arama.visit_charge SET revision=revision+1 WHERE id=ch.id RETURNING * INTO ch;
 UPDATE arama.cash_day SET revision=revision+1 WHERE id=day_row.id;
 PERFORM arama.b603_commit(claim.id,r.id,NULL);PERFORM arama.b603_audit(a,c,ch.workspace_id,action_key,m.id,correlation);
 PERFORM arama.b608_event(ch.workspace_id,a,c,'finance.movement.recorded',m.id,1,NULL,correlation,statement_timestamp(),'finance-sync-v1');
 RETURN arama.b609_receipt_view(r);
END $$;

CREATE FUNCTION b609_cash_view(d arama.cash_day) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE cash_total numeric;card_total numeric;cl arama.cash_closure;out jsonb;
BEGIN
 SELECT COALESCE(sum(amount_minor) FILTER(WHERE method='cash'),0),COALESCE(sum(amount_minor) FILTER(WHERE method='card_terminal'),0) INTO cash_total,card_total FROM arama.money_movement WHERE cash_day_id=d.id;
 out=jsonb_build_object('id',d.id,'businessDate',d.business_date,'currencyCode',d.currency,'state',d.state,'expectedCashMinor',cash_total::text,'expectedCardMinor',card_total::text,'revision',d.revision::text);
 IF d.state='closed' THEN
   SELECT * INTO cl FROM arama.cash_closure WHERE cash_day_id=d.id;
   out=out||jsonb_build_object('actualCashMinor',cl.actual_cash_minor::text,'actualCardMinor',cl.actual_card_minor::text,'cashVarianceMinor',(cl.actual_cash_minor::numeric-cl.expected_cash_minor)::text,'cardVarianceMinor',(cl.actual_card_minor::numeric-cl.expected_card_minor)::text);
 END IF;
 RETURN out;
END $$;
CREATE FUNCTION b609_cash_commands(op text,a uuid,c uuid,input jsonb,correlation uuid) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE ctx arama.actor_context;d arama.cash_day;si arama.site;pol arama.synthetic_finance_policy;claim arama.operation_record;v jsonb;items jsonb:='[]';expected_cash bigint;expected_card bigint;actual_cash bigint;actual_card bigint;lim int:=COALESCE((input->>'limit')::int,30);cursor_key uuid:=(input->>'cursor')::uuid;target uuid:=(input->>'id')::uuid;
BEGIN
 IF op='finCashList' THEN
   SELECT * INTO ctx FROM arama.actor_context WHERE id=c AND account_id=a AND revoked_at IS NULL;
   IF ctx.id IS NULL OR NOT arama.b609_allowed(a,c,ctx.workspace_id,target,'finance.cash.summary') THEN RETURN jsonb_build_object('error',404);END IF;
   FOR d IN SELECT * FROM arama.cash_day WHERE workspace_id=ctx.workspace_id AND site_id=target AND (NOT (input?'businessDate') OR business_date=(input->>'businessDate')::date) AND (NOT (input?'currencyCode') OR currency=input->>'currencyCode') AND (cursor_key IS NULL OR id>cursor_key) ORDER BY id LIMIT lim+1 FOR SHARE LOOP
     items=items||jsonb_build_array(arama.b609_cash_view(d));
   END LOOP;
   RETURN arama.b603_page(items,lim);
 END IF;
 SELECT * INTO d FROM arama.cash_day WHERE id=target;
 IF d.id IS NULL OR NOT arama.b609_allowed(a,c,d.workspace_id,d.site_id,'finance.cash.close') THEN RETURN jsonb_build_object('error',404);END IF;
 claim=arama.b603_claim(a,c::text,op,input);
 SELECT * INTO d FROM arama.cash_day WHERE id=d.id FOR UPDATE;
 IF claim.state='committed' THEN RETURN arama.b609_cash_view(d);END IF;
 IF d.revision::text IS DISTINCT FROM input->>'revision' THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale';END IF;
 IF d.state<>'open' THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Day closed';END IF;
 pol=arama.b609_policy(d.workspace_id,d.site_id);
 IF pol.site_id IS NULL OR pol.currency<>d.currency OR NOT pol.allow_close THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Policy unavailable';END IF;
 SELECT * INTO si FROM arama.site WHERE id=d.site_id;
 IF d.business_date>(statement_timestamp() AT TIME ZONE si.timezone)::date OR d.timezone<>si.timezone THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid day';END IF;
 v=arama.b609_cash_view(d);expected_cash=(v->>'expectedCashMinor')::bigint;expected_card=(v->>'expectedCardMinor')::bigint;
 actual_cash=(input->>'actualCashMinor')::bigint;actual_card=(input->>'actualCardMinor')::bigint;
 IF actual_cash<0 OR actual_card<0 OR ((actual_cash<>expected_cash OR actual_card<>expected_card) AND NOT (input?'reason')) THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Variance reason required';END IF;
 INSERT INTO arama.cash_closure(workspace_id,cash_day_id,final_revision,expected_cash_minor,actual_cash_minor,expected_card_minor,actual_card_minor,reason,actor_account_id,actor_context_id)
 VALUES(d.workspace_id,d.id,d.revision+1,expected_cash,actual_cash,expected_card,actual_card,input->>'reason',a,c);
 UPDATE arama.cash_day SET state='closed',revision=revision+1 WHERE id=d.id RETURNING * INTO d;
 PERFORM arama.b603_commit(claim.id,d.id,d.revision);PERFORM arama.b603_audit(a,c,d.workspace_id,'finance.cash.close',d.id,correlation);
 PERFORM arama.b608_event(d.workspace_id,a,c,'finance.cash.closed',d.id,d.revision,NULL,correlation,statement_timestamp(),'finance-sync-v1');
 RETURN arama.b609_cash_view(d);
END $$;
CREATE FUNCTION b609_receipts(op text,a uuid,c uuid,input jsonb) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE r arama.receipt;ch arama.visit_charge;d arama.cash_day;target uuid:=(input->>'id')::uuid;lim int:=COALESCE((input->>'limit')::int,30);cursor_key uuid:=(input->>'cursor')::uuid;items jsonb:='[]';w uuid;si uuid;
BEGIN
 IF op='finReceiptGet' THEN
   SELECT * INTO r FROM arama.receipt WHERE id=target;
   IF r.id IS NULL OR NOT arama.b609_allowed(a,c,r.workspace_id,r.site_id,'finance.receipt.read') THEN RETURN jsonb_build_object('error',404);END IF;
   RETURN arama.b609_receipt_view(r);
 ELSIF op='finChargeReceipts' THEN
   SELECT * INTO ch FROM arama.visit_charge WHERE id=target;w=ch.workspace_id;si=ch.site_id;
   IF ch.id IS NULL OR NOT arama.b609_allowed(a,c,w,si,'finance.charge.read') THEN RETURN jsonb_build_object('error',404);END IF;
 ELSE
   SELECT * INTO d FROM arama.cash_day WHERE id=target;w=d.workspace_id;si=d.site_id;
   IF d.id IS NULL OR NOT arama.b609_allowed(a,c,w,si,'finance.receipt.read') THEN RETURN jsonb_build_object('error',404);END IF;
 END IF;
 FOR r IN SELECT rr.* FROM arama.receipt rr JOIN arama.money_movement mm ON mm.id=rr.movement_id WHERE rr.workspace_id=w AND rr.site_id=si AND (CASE WHEN op='finChargeReceipts' THEN mm.charge_id=target ELSE mm.cash_day_id=target END) AND (cursor_key IS NULL OR rr.id>cursor_key) ORDER BY rr.id LIMIT lim+1 LOOP
   items=items||jsonb_build_array(arama.b609_receipt_view(r));
 END LOOP;
 RETURN arama.b603_page(items,lim);
END $$;
CREATE FUNCTION b609_dispatch(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session;
BEGIN
 IF op NOT LIKE 'fin%' THEN RETURN arama.b608_dispatch(op,access_hash,context_key,body,correlation);END IF;
 sess=arama.b603_authenticated(access_hash);IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401);END IF;
 IF op IN ('finPriceCreate','finQuote') THEN RETURN arama.b609_price_commands(op,sess.account_id,context_key,body,correlation);END IF;
 IF op IN ('finChargeGet','finChargeAdjust') THEN RETURN arama.b609_charge_commands(op,sess.account_id,context_key,body,correlation);END IF;
 IF op IN ('finPayment','finRefund','finCorrection') THEN RETURN arama.b609_movement(op,sess.account_id,context_key,body,correlation);END IF;
 IF op IN ('finCashList','finCashClose') THEN RETURN arama.b609_cash_commands(op,sess.account_id,context_key,body,correlation);END IF;
 IF op IN ('finReceiptGet','finChargeReceipts','finDayReceipts') THEN RETURN arama.b609_receipts(op,sess.account_id,context_key,body);END IF;
 RETURN jsonb_build_object('error',404);
END $$;
GRANT EXECUTE ON FUNCTION b609_dispatch(text,bytea,uuid,jsonb,uuid) TO arama_api_tenant;
DO $$ DECLARE f record; BEGIN
 FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='arama' AND p.proname LIKE 'b609_%' AND p.proowner=(SELECT oid FROM pg_roles WHERE rolname='arama_migration_owner') LOOP
   EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',f.sig);
   EXECUTE format('ALTER FUNCTION %s OWNER TO arama_iam_owner',f.sig);
 END LOOP;
END $$;
SET LOCAL ROLE arama_iam_owner;
REVOKE EXECUTE ON FUNCTION arama.b608_dispatch(text,bytea,uuid,jsonb,uuid) FROM arama_api_tenant;
SET LOCAL ROLE arama_migration_owner;
REVOKE CREATE ON SCHEMA arama FROM arama_iam_owner;
INSERT INTO arama_meta.schema_health(stage) VALUES('B06-06a');
