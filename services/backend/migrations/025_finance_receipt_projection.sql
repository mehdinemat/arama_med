-- B08-05c: charge-scoped read projection for immutable physical receipts.
-- No new payment policy, storage, grant or mutation. Original receipt DTO remains immutable.
SET LOCAL search_path=arama,pg_catalog;
GRANT CREATE ON SCHEMA arama TO arama_iam_owner;
SET LOCAL ROLE arama_iam_owner;

CREATE OR REPLACE FUNCTION arama.b609_receipts(op text,a uuid,c uuid,input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE r arama.receipt;ch arama.visit_charge;d arama.cash_day;m arama.money_movement;
 target uuid:=(input->>'id')::uuid;lim int:=COALESCE((input->>'limit')::int,30);cursor_key uuid:=(input->>'cursor')::uuid;
 items jsonb:='[]';w uuid;si uuid;pol arama.synthetic_finance_policy;business_day date;site_zone text;
 v jsonb;source_minor numeric;refund_minor numeric;decrease_minor numeric;increase_minor numeric;
 net numeric;bal numeric;can_refund boolean:=false;can_correct boolean:=false;eligible boolean:=false;
BEGIN
 IF op='finReceiptGet' THEN
   SELECT * INTO r FROM arama.receipt WHERE id=target;
   IF r.id IS NULL OR NOT arama.b609_allowed(a,c,r.workspace_id,r.site_id,'finance.receipt.read') THEN RETURN jsonb_build_object('error',404);END IF;
   RETURN arama.b609_receipt_view(r);
 ELSIF op='finChargeReceipts' THEN
   SELECT * INTO ch FROM arama.visit_charge WHERE id=target;w=ch.workspace_id;si=ch.site_id;
   IF ch.id IS NULL OR NOT arama.b609_allowed(a,c,w,si,'finance.charge.read') THEN RETURN jsonb_build_object('error',404);END IF;
   -- Charge mutations serialize on the same row. The amount caps and revision
   -- describe one coherent page; clients must compare revisions across pages.
   SELECT * INTO ch FROM arama.visit_charge WHERE id=target FOR SHARE;
   SELECT (statement_timestamp() AT TIME ZONE timezone)::date,timezone INTO business_day,site_zone FROM arama.site WHERE id=si AND workspace_id=w;
   pol=arama.b609_policy(w,si);
   eligible=COALESCE(pol.site_id IS NOT NULL AND ch.state='assessed' AND ch.policy_ref=pol.policy_ref AND ch.currency=pol.currency
     AND NOT EXISTS(SELECT 1 FROM arama.cash_day cd WHERE cd.site_id=si AND cd.business_date=business_day AND cd.currency=ch.currency AND (cd.state<>'open' OR cd.timezone<>site_zone)),false);
   can_refund=eligible AND COALESCE(pol.allow_refund,false) AND arama.b609_allowed(a,c,w,si,'finance.movement.refund');
   can_correct=eligible AND COALESCE(pol.allow_correction,false) AND arama.b609_allowed(a,c,w,si,'finance.movement.correct');
   v=arama.b609_charge_view(ch);net=COALESCE((v->>'netReceivedMinor')::numeric,0);bal=COALESCE((v->>'balanceMinor')::numeric,0);
 ELSE
   SELECT * INTO d FROM arama.cash_day WHERE id=target;w=d.workspace_id;si=d.site_id;
   IF d.id IS NULL OR NOT arama.b609_allowed(a,c,w,si,'finance.receipt.read') THEN RETURN jsonb_build_object('error',404);END IF;
 END IF;
 FOR r IN SELECT rr.* FROM arama.receipt rr JOIN arama.money_movement mm ON mm.id=rr.movement_id WHERE rr.workspace_id=w AND rr.site_id=si AND (CASE WHEN op='finChargeReceipts' THEN mm.charge_id=target ELSE mm.cash_day_id=target END) AND (cursor_key IS NULL OR rr.id>cursor_key) ORDER BY rr.id LIMIT lim+1 LOOP
   v=arama.b609_receipt_view(r);
   IF op='finChargeReceipts' THEN
     SELECT * INTO m FROM arama.money_movement WHERE id=r.movement_id AND charge_id=ch.id;
     source_minor=0;refund_minor=0;decrease_minor=0;increase_minor=0;
     IF m.kind='payment' THEN
       source_minor=GREATEST(0,arama.b609_original_available(m));
       IF can_refund THEN refund_minor=GREATEST(0,LEAST(source_minor,net,1000000000000));END IF;
       IF can_correct THEN
         decrease_minor=GREATEST(0,LEAST(source_minor,net,1000000000000));
         increase_minor=GREATEST(0,LEAST(bal,1000000000000));
       END IF;
     END IF;
     v=v||jsonb_build_object('movementKind',m.kind,'chargeRevision',ch.revision::text,'businessDate',business_day::text,
       'sourceAvailableMinor',source_minor::text,'refundAvailableMinor',refund_minor::text,
       'correctionDecreaseAvailableMinor',decrease_minor::text,'correctionIncreaseAvailableMinor',increase_minor::text);
   END IF;
   items=items||jsonb_build_array(v);
 END LOOP;
 RETURN arama.b603_page(items,lim);
END $$;

CREATE OR REPLACE FUNCTION arama.b613_recover_scoped(access_hash bytea,context_id uuid,body jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session;ctx arama.actor_context;k text:=body->>'commandKind';
BEGIN
 sess=arama.b603_authenticated(access_hash);IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401);END IF;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=context_id AND account_id=sess.account_id AND revoked_at IS NULL FOR SHARE;
 IF ctx.id IS NULL OR NOT COALESCE(
   arama.b603_staff(sess.account_id,ctx.id,'workspace.read',ctx.workspace_id,ctx.site_id,ARRAY['T','R','M','F'])
   OR (ctx.role IN ('P','G') AND arama.b603_record_allowed(sess.account_id,ctx.id,ctx.record_id,'patient.identity.read')),false)
 THEN RETURN jsonb_build_object('error',404);END IF;
 IF k IS NULL OR k NOT IN (
   'createRecord','updateRecord','createCase','schBook','schReschedule','schRequestDecide','schConfirm','schCancel','schArrival','schClinicalStart','schClinicalComplete','schRequestCreate','schRequestWithdraw',
   'careExerciseCreate','careGoalCreate','careGoalUpdate','carePlanCreate','carePlanPatch','carePlanPublish','carePlanDiscard','carePlanEnd','careOutcomeReport','careOutcomeAmend','careNoteCreate','careNoteRevise',
   'comConversationCreate','comMessageSend','comMessageRead','comNotificationRead','comPreferenceUpdate','comReminderCreate','comReminderUpdate','comFollowupCreate','comFollowupUpdate',
   'checkoutTermsSet','finPriceCreate','checkoutIntent','checkoutSimulate','checkoutRefund','finPayment','finCashClose','finChargeAdjust','finRefund','finCorrection'
 ) THEN RETURN jsonb_build_object('error',400);END IF;
 RETURN arama.b613_recover_core(sess.account_id,ctx.id::text,k,(body->>'clientKey')::uuid,ctx);
END $$;

SET LOCAL ROLE arama_migration_owner;
REVOKE CREATE ON SCHEMA arama FROM arama_iam_owner;
INSERT INTO arama_meta.schema_health(stage) VALUES('B08-05c');
