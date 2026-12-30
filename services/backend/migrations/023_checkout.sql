-- B07-03a: private-practice finance + self-patient synthetic checkout.
-- No gateway, bank account, credentials, actual payment, payout or fiscal receipt.
SET LOCAL search_path=arama,pg_catalog;
GRANT CREATE ON SCHEMA arama TO arama_iam_owner;

CREATE TABLE synthetic_checkout_terms (
 service_id uuid PRIMARY KEY, workspace_id uuid NOT NULL, site_id uuid NOT NULL,
 FOREIGN KEY(workspace_id,service_id) REFERENCES service_offering(workspace_id,id),
 FOREIGN KEY(workspace_id,site_id) REFERENCES site(workspace_id,id),
 mode text NOT NULL CHECK(mode IN ('in_person','optional','full','deposit')),
 deposit_minor bigint NOT NULL DEFAULT 0 CHECK(deposit_minor BETWEEN 0 AND 1000000000000),
 CHECK((mode='deposit' AND deposit_minor>0) OR (mode<>'deposit' AND deposit_minor=0))
);
ALTER TABLE visit_charge ADD COLUMN checkout_mode text NOT NULL DEFAULT 'in_person' CHECK(checkout_mode IN ('in_person','optional','full','deposit')),
 ADD COLUMN checkout_deposit_minor bigint NOT NULL DEFAULT 0 CHECK(checkout_deposit_minor BETWEEN 0 AND 1000000000000);
CREATE TABLE synthetic_checkout_intent (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL, site_id uuid NOT NULL, charge_id uuid NOT NULL, currency char(3) NOT NULL,
 FOREIGN KEY(workspace_id,charge_id,site_id,currency) REFERENCES visit_charge(workspace_id,id,site_id,currency),
 actor_account_id uuid NOT NULL REFERENCES account(id), actor_context_id uuid NOT NULL REFERENCES actor_context(id),
 charge_revision bigint NOT NULL, amount_minor bigint NOT NULL CHECK(amount_minor BETWEEN 1 AND 1000000000000),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','succeeded','failed')),
 expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(workspace_id,id,charge_id)
);
CREATE TABLE synthetic_checkout_receipt (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace_id uuid NOT NULL, site_id uuid NOT NULL, charge_id uuid NOT NULL, currency char(3) NOT NULL,
 FOREIGN KEY(workspace_id,charge_id,site_id,currency) REFERENCES visit_charge(workspace_id,id,site_id,currency),
 intent_id uuid NOT NULL, FOREIGN KEY(workspace_id,intent_id,charge_id) REFERENCES synthetic_checkout_intent(workspace_id,id,charge_id),
 kind text NOT NULL CHECK(kind IN ('payment','refund')),
 signed_minor bigint NOT NULL CHECK(abs(signed_minor) BETWEEN 1 AND 1000000000000),
 CHECK((kind='payment' AND signed_minor>0) OR (kind='refund' AND signed_minor<0)),
 original_id uuid REFERENCES synthetic_checkout_receipt(id), CHECK((kind='refund')=(original_id IS NOT NULL)),
 payee_name text NOT NULL, actor_account_id uuid NOT NULL REFERENCES account(id), actor_context_id uuid NOT NULL REFERENCES actor_context(id),
 operation_id uuid NOT NULL UNIQUE REFERENCES operation_record(id), reason text, recorded_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX checkout_one_success ON synthetic_checkout_receipt(intent_id) WHERE kind='payment';
CREATE INDEX checkout_receipt_charge ON synthetic_checkout_receipt(charge_id,id);
CREATE INDEX checkout_refund_source ON synthetic_checkout_receipt(original_id);
CREATE TRIGGER checkout_receipt_immutable BEFORE UPDATE OR DELETE ON synthetic_checkout_receipt FOR EACH ROW EXECUTE FUNCTION reject_history_mutation();
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['synthetic_checkout_terms','synthetic_checkout_intent','synthetic_checkout_receipt'] LOOP
 EXECUTE format('ALTER TABLE arama.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE arama.%I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('CREATE POLICY migration_owner_access ON arama.%I TO arama_migration_owner USING(true) WITH CHECK(true)',t);
 EXECUTE format('GRANT SELECT,INSERT ON arama.%I TO arama_iam_owner',t);
 EXECUTE format('CREATE POLICY checkout_select ON arama.%I FOR SELECT TO arama_iam_owner USING(true)',t);
 EXECUTE format('CREATE POLICY checkout_insert ON arama.%I FOR INSERT TO arama_iam_owner WITH CHECK(true)',t);
 END LOOP;
END $$;
GRANT UPDATE(mode,deposit_minor) ON synthetic_checkout_terms TO arama_iam_owner;
CREATE POLICY checkout_update ON synthetic_checkout_terms FOR UPDATE TO arama_iam_owner USING(true) WITH CHECK(true);
GRANT UPDATE(state) ON synthetic_checkout_intent TO arama_iam_owner;
CREATE POLICY checkout_update ON synthetic_checkout_intent FOR UPDATE TO arama_iam_owner USING(true) WITH CHECK(true);

-- Independent owner only, verified T in own active workspace with current configure grant.
-- This never grants a T financial access in a clinic.
SET LOCAL ROLE arama_iam_owner;
CREATE OR REPLACE FUNCTION arama.b609_allowed(a uuid,c uuid,w uuid,site_key uuid,act text) RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE ws arama.workspace;
BEGIN
 SELECT * INTO ws FROM arama.workspace WHERE id=w AND state='active' FOR SHARE;
 IF ws.id IS NULL THEN RETURN false;END IF;
 PERFORM 1 FROM arama.site WHERE id=site_key AND workspace_id=w AND state='active' FOR SHARE;
 IF NOT FOUND THEN RETURN false;END IF;
 IF ws.kind='private_practice' THEN
   RETURN ws.owner_account_id=a AND act=ANY(arama.b609_fin_actions()) AND arama.b603_staff(a,c,'workspace.configure',w,site_key,ARRAY['T']);
 END IF;
 RETURN ws.kind='clinic' AND arama.b603_staff(a,c,act,w,site_key,CASE WHEN act='finance.price.manage' THEN ARRAY['M','F'] ELSE ARRAY['R','M','F'] END);
END $$;
SET LOCAL ROLE arama_migration_owner;

-- Keep existing clinic INSERT path; private appointment receives its own charge automatically.
CREATE FUNCTION arama.b612_private_charge() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE svc arama.service_offering;
BEGIN
 IF EXISTS(SELECT 1 FROM arama.workspace WHERE id=NEW.workspace_id AND kind='private_practice') THEN
 SELECT * INTO svc FROM arama.service_offering WHERE id=NEW.service_id AND workspace_id=NEW.workspace_id;
 INSERT INTO arama.visit_charge(workspace_id,appointment_id,site_id,currency,service_name_snapshot,duration_minutes_snapshot,state)
 VALUES(NEW.workspace_id,NEW.id,NEW.site_id,'IRR',svc.name,extract(epoch from NEW.ends_at-NEW.starts_at)::int/60,'needs_policy');
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER private_fin_charge AFTER INSERT ON appointment FOR EACH ROW EXECUTE FUNCTION arama.b612_private_charge();
CREATE FUNCTION arama.b612_terms_snapshot() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE terms arama.synthetic_checkout_terms;
BEGIN
 SELECT t.* INTO terms FROM arama.synthetic_checkout_terms t JOIN arama.appointment ap ON ap.service_id=t.service_id AND ap.workspace_id=t.workspace_id AND ap.site_id=t.site_id WHERE ap.id=NEW.appointment_id;
 IF terms.service_id IS NOT NULL THEN NEW.checkout_mode=terms.mode;NEW.checkout_deposit_minor=terms.deposit_minor;END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER zz_checkout_snapshot BEFORE INSERT ON visit_charge FOR EACH ROW EXECUTE FUNCTION arama.b612_terms_snapshot();
CREATE FUNCTION arama.b612_terms_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF (OLD.checkout_mode,OLD.checkout_deposit_minor) IS DISTINCT FROM (NEW.checkout_mode,NEW.checkout_deposit_minor) THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Checkout terms immutable';END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER checkout_terms_immutable BEFORE UPDATE ON visit_charge FOR EACH ROW EXECUTE FUNCTION arama.b612_terms_immutable();

SET LOCAL ROLE arama_iam_owner;
CREATE OR REPLACE FUNCTION arama.b609_charge_view(ch arama.visit_charge) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE total numeric;net numeric;out jsonb;
BEGIN
 out=jsonb_build_object('id',ch.id,'appointmentId',ch.appointment_id,'currencyCode',ch.currency,'state',ch.state,'revision',ch.revision::text,'reviewRequired',ch.review_required);
 IF ch.review_required THEN out=out||jsonb_build_object('reviewReason',ch.review_reason);END IF;
 IF ch.state='assessed' THEN
 SELECT ch.base_minor-ch.discount_minor+COALESCE(sum(delta_minor),0) INTO total FROM arama.charge_adjustment WHERE charge_id=ch.id;
 SELECT COALESCE(sum(amount_minor),0) INTO net FROM arama.money_movement WHERE charge_id=ch.id;
 net=net+(SELECT COALESCE(sum(signed_minor),0) FROM arama.synthetic_checkout_receipt WHERE charge_id=ch.id);
 out=out||jsonb_build_object('assessedMinor',total::text,'netReceivedMinor',net::text,'balanceMinor',(total-net)::text);
 END IF;
 RETURN out;
END $$;
CREATE OR REPLACE FUNCTION arama.b609_charge_commands(op text,a uuid,c uuid,input jsonb,correlation uuid) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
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
 IF NOT pol.allow_adjustment_after_receipt AND (EXISTS(SELECT 1 FROM arama.money_movement WHERE charge_id=ch.id) OR EXISTS(SELECT 1 FROM arama.synthetic_checkout_receipt WHERE charge_id=ch.id)) THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Policy unavailable';END IF;
 delta=(input->>'deltaMinor')::bigint;v=arama.b609_charge_view(ch);total=(v->>'assessedMinor')::numeric+delta;
 IF delta=0 OR abs(delta)>1000000000000 OR total<ch.base_minor-floor(ch.base_minor::numeric*pol.max_discount_bps/10000) OR total>ch.base_minor THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid adjustment';END IF;
 INSERT INTO arama.charge_adjustment(workspace_id,charge_id,delta_minor,kind,reason,policy_ref,actor_account_id) VALUES(ch.workspace_id,ch.id,delta,'synthetic_discount',input->>'reason',pol.policy_ref,a);
 UPDATE arama.visit_charge SET revision=revision+1 WHERE id=ch.id RETURNING * INTO ch;
 PERFORM arama.b603_commit(claim.id,ch.id,ch.revision);PERFORM arama.b603_audit(a,c,ch.workspace_id,action_key,ch.id,correlation);
 PERFORM arama.b608_event(ch.workspace_id,a,c,'finance.charge.adjusted',ch.id,ch.revision,NULL,correlation,statement_timestamp(),'finance-sync-v1');
 RETURN arama.b609_charge_view(ch);
END $$;


SET LOCAL ROLE arama_migration_owner;

-- Self patient only. Caregiver financial authority is not assumed from clinical access.
CREATE FUNCTION arama.b612_self_patient(a uuid,c uuid,ch arama.visit_charge) RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE ctx arama.actor_context; ap arama.appointment;
BEGIN
 SELECT * INTO ctx FROM arama.actor_context WHERE id=c AND account_id=a AND role='P' AND workspace_id=ch.workspace_id AND revoked_at IS NULL FOR SHARE;
 SELECT * INTO ap FROM arama.appointment WHERE id=ch.appointment_id AND workspace_id=ch.workspace_id AND site_id=ch.site_id;
 IF ctx.id IS NULL OR ap.id IS NULL OR ctx.record_id IS DISTINCT FROM ap.record_id OR (ctx.site_id IS NOT NULL AND ctx.site_id<>ch.site_id) THEN RETURN false;END IF;
 IF NOT arama.b605_patient_allowed(a,c,ap.record_id,'schedule.agenda.read') THEN RETURN false;END IF;
 RETURN EXISTS(SELECT 1 FROM arama.patient_site_access sa JOIN arama.site s ON s.id=sa.site_id AND s.workspace_id=ch.workspace_id AND s.state='active' WHERE sa.record_id=ap.record_id AND sa.site_id=ch.site_id AND sa.revoked_at IS NULL AND sa.valid_from<=statement_timestamp() AND (sa.valid_until IS NULL OR sa.valid_until>statement_timestamp()));
END $$;
CREATE FUNCTION arama.b612_receipt_view(r arama.synthetic_checkout_receipt) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',r.id,'kind',r.kind,'chargeId',r.charge_id,'currencyCode',r.currency,'signedAmountMinor',r.signed_minor::text,'recordedAt',r.recorded_at,'payeeName',r.payee_name,'synthetic',true)
$$;
CREATE FUNCTION arama.b612_intent_view(i arama.synthetic_checkout_intent) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',i.id,'chargeId',i.charge_id,'amountMinor',i.amount_minor::text,'currencyCode',i.currency,'expiresAt',i.expires_at,'state',CASE WHEN i.state='pending' AND i.expires_at<=statement_timestamp() THEN 'expired' ELSE i.state END,'synthetic',true)
$$;
CREATE FUNCTION arama.b612_due(ch arama.visit_charge,v jsonb) RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT CASE WHEN ch.checkout_mode='in_person' THEN 0 WHEN ch.checkout_mode='deposit' AND (v->>'netReceivedMinor')::numeric<ch.checkout_deposit_minor THEN GREATEST(0,LEAST((v->>'balanceMinor')::numeric,ch.checkout_deposit_minor-(v->>'netReceivedMinor')::numeric)) ELSE GREATEST(0,(v->>'balanceMinor')::numeric) END
$$;
CREATE FUNCTION arama.b612_checkout(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session;ctx arama.actor_context;ch arama.visit_charge;ws arama.workspace;ap arama.appointment;pol arama.synthetic_finance_policy;
 terms arama.synthetic_checkout_terms;intent arama.synthetic_checkout_intent;rec arama.synthetic_checkout_receipt;claim arama.operation_record;
 target uuid:=(body->>'id')::uuid; cur uuid:=(body->>'cursor')::uuid; service_key uuid; site_key uuid;
 v jsonb;items jsonb;amount bigint;start_day date;end_day date;zone text;online_paid numeric;online_refunds numeric;cash_net numeric;card_net numeric;due numeric;allowed boolean;self_patient boolean;lim integer:=LEAST(100,GREATEST(1,COALESCE((body->>'limit')::int,30)));
BEGIN
 IF op NOT IN ('checkoutTerms','checkoutTermsSet','checkoutGet','checkoutReceipts','checkoutIntent','checkoutSimulate','checkoutRefund','conversationCases','checkoutList','checkoutSummary') THEN RETURN jsonb_build_object('error',404);END IF;
 sess=arama.b603_authenticated(access_hash);IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401);END IF;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=context_key AND account_id=sess.account_id AND revoked_at IS NULL FOR SHARE;
 IF ctx.id IS NULL THEN RETURN jsonb_build_object('error',404);END IF;
 IF op='conversationCases' THEN
   IF ctx.role NOT IN ('P','G','T') THEN RETURN jsonb_build_object('error',404);END IF;
   items='[]'::jsonb;
   FOR target IN SELECT cc.id FROM arama.care_case cc WHERE cc.workspace_id=ctx.workspace_id AND cc.state='active' AND (ctx.role='T' OR cc.record_id=ctx.record_id) AND (cur IS NULL OR cc.id>cur) ORDER BY cc.id LOOP
     IF arama.b607_case_allowed(sess.account_id,ctx.id,target,'conversation.read') THEN
       items=items||jsonb_build_array(jsonb_build_object('id',target)); EXIT WHEN jsonb_array_length(items)>lim;
     END IF;
   END LOOP;
   RETURN arama.b603_page(items,lim);
 END IF;
 IF op IN ('checkoutList','checkoutSummary') THEN
   SELECT si.timezone INTO zone FROM arama.site si WHERE si.id=target AND si.workspace_id=ctx.workspace_id AND si.state='active';
   IF zone IS NULL OR NOT arama.b609_allowed(sess.account_id,ctx.id,ctx.workspace_id,target,CASE WHEN op='checkoutList' THEN 'finance.charge.read' ELSE 'finance.cash.summary' END) THEN RETURN jsonb_build_object('error',404);END IF;
   start_day=(body->>'from')::date;end_day=(body->>'to')::date;
   IF start_day IS NULL OR end_day IS NULL OR end_day<start_day OR end_day-start_day>31 THEN RETURN jsonb_build_object('error',422);END IF;
   IF op='checkoutList' THEN
     SELECT COALESCE(jsonb_agg(x.view ORDER BY x.id),'[]'::jsonb) INTO items FROM (
       SELECT apt.id,jsonb_build_object('id',apt.id,'serviceName',vc.service_name_snapshot,'localDate',apt.local_date,'startsAt',apt.starts_at,'charge',arama.b609_charge_view(vc)) view
       FROM arama.visit_charge vc JOIN arama.appointment apt ON apt.id=vc.appointment_id AND apt.workspace_id=vc.workspace_id
       WHERE vc.workspace_id=ctx.workspace_id AND vc.site_id=target AND apt.local_date BETWEEN start_day AND end_day AND (cur IS NULL OR apt.id>cur)
       ORDER BY apt.id LIMIT lim+1)x;
     RETURN arama.b603_page(items,lim);
   END IF;
   SELECT COALESCE(sum(signed_minor) FILTER(WHERE kind='payment'),0),-COALESCE(sum(signed_minor) FILTER(WHERE kind='refund'),0) INTO online_paid,online_refunds
   FROM arama.synthetic_checkout_receipt WHERE workspace_id=ctx.workspace_id AND site_id=target AND currency='IRR' AND recorded_at>=(start_day::timestamp AT TIME ZONE zone) AND recorded_at<((end_day+1)::timestamp AT TIME ZONE zone);
   SELECT COALESCE(sum(m.amount_minor) FILTER(WHERE m.method='cash'),0),COALESCE(sum(m.amount_minor) FILTER(WHERE m.method='card_terminal'),0) INTO cash_net,card_net
   FROM arama.money_movement m JOIN arama.cash_day cd ON cd.id=m.cash_day_id AND cd.workspace_id=m.workspace_id WHERE m.workspace_id=ctx.workspace_id AND m.site_id=target AND m.currency='IRR' AND cd.business_date BETWEEN start_day AND end_day;
   RETURN jsonb_build_object('currencyCode','IRR','from',start_day,'to',end_day,'onlineReceivedMinor',online_paid::text,'onlineRefundedMinor',online_refunds::text,'onlineNetMinor',(online_paid-online_refunds)::text,'cashNetMinor',cash_net::text,'cardNetMinor',card_net::text,'synthetic',true);
 END IF;
 IF op IN ('checkoutTerms','checkoutTermsSet') THEN
   service_key=CASE WHEN op='checkoutTerms' THEN target ELSE (body->>'serviceId')::uuid END;
   SELECT ss.site_id INTO site_key FROM arama.site_service ss JOIN arama.service_offering s ON s.id=ss.service_id AND s.workspace_id=ss.workspace_id AND s.active WHERE ss.service_id=service_key AND ss.workspace_id=ctx.workspace_id;
   IF site_key IS NULL OR (op='checkoutTermsSet' AND site_key IS DISTINCT FROM target) OR NOT arama.b609_allowed(sess.account_id,ctx.id,ctx.workspace_id,site_key,'finance.price.manage') THEN RETURN jsonb_build_object('error',404);END IF;
   pol=arama.b609_policy(ctx.workspace_id,site_key);
   IF pol.site_id IS NULL THEN RETURN jsonb_build_object('error',422);END IF;
   IF op='checkoutTermsSet' THEN
     IF (body->>'mode'='deposit') IS DISTINCT FROM (COALESCE((body->>'depositMinor')::bigint,0)>0) THEN RETURN jsonb_build_object('error',422);END IF;
     claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
     IF claim.state='committed' THEN RETURN jsonb_build_object('ok',true);END IF;
     INSERT INTO arama.synthetic_checkout_terms(service_id,workspace_id,site_id,mode,deposit_minor) VALUES(service_key,ctx.workspace_id,site_key,body->>'mode',COALESCE((body->>'depositMinor')::bigint,0))
     ON CONFLICT(service_id) DO UPDATE SET mode=EXCLUDED.mode,deposit_minor=EXCLUDED.deposit_minor;
     PERFORM arama.b603_commit(claim.id,service_key,NULL);
     PERFORM arama.b603_audit(sess.account_id,ctx.id,ctx.workspace_id,'finance.checkout.terms',service_key,correlation);
     RETURN jsonb_build_object('ok',true);
   END IF;
   SELECT * INTO terms FROM arama.synthetic_checkout_terms WHERE service_id=service_key;
   RETURN jsonb_build_object('serviceId',service_key,'mode',COALESCE(terms.mode,'in_person'),'depositMinor',COALESCE(terms.deposit_minor,0)::text);
 END IF;
 IF op='checkoutSimulate' THEN
   SELECT * INTO intent FROM arama.synthetic_checkout_intent WHERE id=target AND actor_account_id=sess.account_id AND actor_context_id=ctx.id;
   SELECT * INTO ch FROM arama.visit_charge WHERE id=intent.charge_id;
 ELSIF op='checkoutRefund' THEN
   SELECT * INTO rec FROM arama.synthetic_checkout_receipt WHERE id=target AND kind='payment';
   SELECT * INTO ch FROM arama.visit_charge WHERE id=rec.charge_id;
 ELSE
   SELECT * INTO ch FROM arama.visit_charge WHERE appointment_id=target;
 END IF;
 IF ch.id IS NULL THEN RETURN jsonb_build_object('error',404);END IF;
 self_patient=arama.b612_self_patient(sess.account_id,ctx.id,ch);
 allowed=arama.b609_allowed(sess.account_id,ctx.id,ch.workspace_id,ch.site_id,CASE WHEN op='checkoutRefund' THEN 'finance.movement.refund' ELSE 'finance.charge.read' END);
 IF (op IN ('checkoutIntent','checkoutSimulate') AND NOT self_patient) OR (op='checkoutRefund' AND NOT allowed) OR (op IN ('checkoutGet','checkoutReceipts') AND NOT (self_patient OR allowed)) THEN RETURN jsonb_build_object('error',404);END IF;
 SELECT * INTO ws FROM arama.workspace WHERE id=ch.workspace_id AND state='active';
 IF ws.id IS NULL THEN RETURN jsonb_build_object('error',404);END IF;
 IF op IN ('checkoutGet','checkoutReceipts') THEN
   SELECT * INTO ch FROM arama.visit_charge WHERE id=ch.id FOR SHARE;
 ELSE
   claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
   SELECT * INTO ch FROM arama.visit_charge WHERE id=ch.id FOR UPDATE;
   IF claim.state='committed' THEN
     IF op='checkoutRefund' THEN SELECT * INTO rec FROM arama.synthetic_checkout_receipt WHERE id=claim.result_resource_id AND charge_id=ch.id;RETURN arama.b612_receipt_view(rec);END IF;
     SELECT * INTO intent FROM arama.synthetic_checkout_intent WHERE id=claim.result_resource_id AND charge_id=ch.id AND actor_account_id=sess.account_id AND actor_context_id=ctx.id;
     RETURN arama.b612_intent_view(intent);
   END IF;
 END IF;
 pol=arama.b609_policy(ch.workspace_id,ch.site_id);
 v=arama.b609_charge_view(ch);
 due=COALESCE(arama.b612_due(ch,v),0);
 IF op='checkoutGet' THEN
   RETURN jsonb_build_object('charge',v,'ownerKind',ws.kind,'payeeName',ws.name,'mode',ch.checkout_mode,'depositMinor',ch.checkout_deposit_minor::text,
   'onlineDueMinor',due::text,'onlineEnabled',self_patient AND pol.site_id IS NOT NULL AND ch.state='assessed' AND NOT ch.review_required AND due>0 AND ch.checkout_mode<>'in_person','synthetic',true);
 ELSIF op='checkoutReceipts' THEN
   SELECT COALESCE(jsonb_agg(x.view ORDER BY x.id),'[]'::jsonb) INTO items FROM (SELECT r.id,arama.b612_receipt_view(r) view FROM arama.synthetic_checkout_receipt r WHERE r.charge_id=ch.id AND (cur IS NULL OR r.id>cur) ORDER BY r.id LIMIT lim+1)x;
   RETURN arama.b603_page(items,lim);
 END IF;
 IF pol.site_id IS NULL OR ch.state<>'assessed' OR ch.currency<>pol.currency OR (op<>'checkoutRefund' AND (ch.review_required OR ch.checkout_mode='in_person')) THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Policy unavailable';END IF;
 IF op='checkoutIntent' THEN
   IF ch.revision::text IS DISTINCT FROM body->>'revision' THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale';END IF;
   amount=COALESCE((body->>'amountMinor')::bigint,due::bigint);
   IF amount<=0 OR amount>due OR (ch.checkout_mode IN ('full','deposit') AND amount<>due) THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid amount';END IF;
   INSERT INTO arama.synthetic_checkout_intent(workspace_id,site_id,charge_id,currency,actor_account_id,actor_context_id,charge_revision,amount_minor,expires_at)
   VALUES(ch.workspace_id,ch.site_id,ch.id,ch.currency,sess.account_id,ctx.id,ch.revision,amount,statement_timestamp()+interval '10 minutes') RETURNING * INTO intent;
   PERFORM arama.b603_commit(claim.id,intent.id,NULL);
   RETURN arama.b612_intent_view(intent);
 ELSIF op='checkoutSimulate' THEN
   SELECT * INTO intent FROM arama.synthetic_checkout_intent WHERE id=target AND actor_account_id=sess.account_id AND actor_context_id=ctx.id FOR UPDATE;
   IF intent.state<>'pending' OR intent.expires_at<=statement_timestamp() OR intent.charge_revision<>ch.revision OR intent.amount_minor>due THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Checkout unavailable';END IF;
   IF (body->>'success')::boolean THEN
     INSERT INTO arama.synthetic_checkout_receipt(workspace_id,site_id,charge_id,currency,intent_id,kind,signed_minor,payee_name,actor_account_id,actor_context_id,operation_id)
     VALUES(ch.workspace_id,ch.site_id,ch.id,ch.currency,intent.id,'payment',intent.amount_minor,ws.name,sess.account_id,ctx.id,claim.id);
     UPDATE arama.visit_charge SET revision=revision+1 WHERE id=ch.id;
     UPDATE arama.synthetic_checkout_intent SET state='succeeded' WHERE id=intent.id RETURNING * INTO intent;
   ELSE UPDATE arama.synthetic_checkout_intent SET state='failed' WHERE id=intent.id RETURNING * INTO intent;END IF;
   PERFORM arama.b603_commit(claim.id,intent.id,NULL);
   PERFORM arama.b603_audit(sess.account_id,ctx.id,ch.workspace_id,'finance.checkout.simulated',intent.id,correlation);
   RETURN arama.b612_intent_view(intent);
 ELSIF op='checkoutRefund' THEN
   IF ch.revision::text IS DISTINCT FROM body->>'revision' THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale';END IF;
   amount=(body->>'amountMinor')::bigint;
   IF NOT pol.allow_refund OR amount<=0 OR amount>(v->>'netReceivedMinor')::numeric OR amount>rec.signed_minor+(SELECT COALESCE(sum(signed_minor),0) FROM arama.synthetic_checkout_receipt WHERE original_id=rec.id) THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid refund';END IF;
   INSERT INTO arama.synthetic_checkout_receipt(workspace_id,site_id,charge_id,currency,intent_id,kind,signed_minor,original_id,payee_name,actor_account_id,actor_context_id,operation_id,reason)
   VALUES(ch.workspace_id,ch.site_id,ch.id,ch.currency,rec.intent_id,'refund',-amount,rec.id,rec.payee_name,sess.account_id,ctx.id,claim.id,body->>'reason') RETURNING * INTO rec;
   UPDATE arama.visit_charge SET revision=revision+1 WHERE id=ch.id;
   PERFORM arama.b603_commit(claim.id,rec.id,NULL);
   PERFORM arama.b603_audit(sess.account_id,ctx.id,ch.workspace_id,'finance.checkout.refund',rec.id,correlation);
   RETURN arama.b612_receipt_view(rec);
 END IF;
 RETURN jsonb_build_object('error',404);
END $$;
GRANT EXECUTE ON FUNCTION arama.b612_checkout(text,bytea,uuid,jsonb,uuid) TO arama_api_tenant;
DO $$ DECLARE f record;BEGIN
 FOR f IN SELECT p.oid::regprocedure sig FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='arama' AND p.proname LIKE 'b612_%' LOOP
 EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',f.sig);
 EXECUTE format('ALTER FUNCTION %s OWNER TO arama_iam_owner',f.sig);
 END LOOP;
END $$;
REVOKE CREATE ON SCHEMA arama FROM arama_iam_owner;
INSERT INTO arama_meta.schema_health(stage) VALUES('B07-03');
