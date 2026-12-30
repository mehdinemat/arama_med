-- B08-04 local-only: reserve the original command key, never replay a payload from disk.
SET LOCAL search_path=arama,pg_catalog;
GRANT CREATE ON SCHEMA arama TO arama_iam_owner;
ALTER TABLE operation_record DROP CONSTRAINT operation_record_state_check;
ALTER TABLE operation_record ADD CONSTRAINT operation_record_state_check CHECK(state IN ('claimed','committed','sealed'));
ALTER TABLE operation_record ADD CONSTRAINT sealed_operation_shape CHECK(state<>'sealed' OR (result_resource_id IS NULL AND result_revision IS NULL AND committed_at IS NULL));

SET LOCAL ROLE arama_iam_owner;
CREATE OR REPLACE FUNCTION arama.b603_claim(a uuid,c text,command_key text,body jsonb) RETURNS arama.operation_record
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE claimed arama.operation_record; d bytea:=sha256(convert_to((CASE WHEN command_key='invitePatient' THEN body-'key'-'tokenHash' ELSE body-'key' END)::text,'UTF8'));
BEGIN
 INSERT INTO arama.operation_record(account_id,context_key,command_kind,client_key,request_digest,state)
 VALUES(a,c,command_key,(body->>'key')::uuid,d,'claimed')
 ON CONFLICT(account_id,context_key,command_kind,client_key) DO NOTHING;
 SELECT * INTO claimed FROM arama.operation_record WHERE account_id=a AND context_key=c AND command_kind=command_key AND client_key=(body->>'key')::uuid FOR UPDATE;
 IF claimed.state='sealed' OR claimed.request_digest IS DISTINCT FROM d THEN RAISE EXCEPTION USING ERRCODE='AR409', MESSAGE='Conflict'; END IF;
 RETURN claimed;
END $$;

SET LOCAL ROLE arama_migration_owner;

-- Existing ops lookup retains resource-level permissions. Checkout status uses the same
-- current resource entitlement as checkout itself; no result/resource IDs are returned.
CREATE FUNCTION arama.b613_operation_allowed(a uuid,c arama.actor_context,o arama.operation_record) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE ch arama.visit_charge; si uuid;
BEGIN
 IF o.command_kind='checkoutTermsSet' THEN
   SELECT site_id INTO si FROM arama.site_service WHERE service_id=o.result_resource_id AND workspace_id=c.workspace_id;
   RETURN si IS NOT NULL AND arama.b609_allowed(a,c.id,c.workspace_id,si,'finance.price.manage');
 ELSIF o.command_kind IN ('checkoutIntent','checkoutSimulate') THEN
   SELECT v.* INTO ch FROM arama.visit_charge v JOIN arama.synthetic_checkout_intent i ON i.charge_id=v.id
   WHERE i.id=o.result_resource_id AND i.actor_account_id=a AND i.actor_context_id=c.id AND v.workspace_id=c.workspace_id;
   RETURN ch.id IS NOT NULL AND arama.b612_self_patient(a,c.id,ch);
 ELSIF o.command_kind='checkoutRefund' THEN
   SELECT v.* INTO ch FROM arama.visit_charge v JOIN arama.synthetic_checkout_receipt r ON r.charge_id=v.id
   WHERE r.id=o.result_resource_id AND r.operation_id=o.id AND r.kind='refund' AND v.workspace_id=c.workspace_id;
   RETURN ch.id IS NOT NULL AND arama.b609_allowed(a,c.id,ch.workspace_id,ch.site_id,'finance.movement.refund');
 END IF;
 RETURN arama.b610_operation_allowed(a,c,o);
END $$;

-- Unique operation key serialization: if a transaction is in flight, INSERT waits for
-- its commit/rollback. If absent, seal the key so even a delayed original cannot apply.
-- A claimed (unexpected persisted) row is never declared safe. No raw request/result data.
CREATE FUNCTION arama.b613_recover_core(a uuid,c text,k text,key_id uuid,ctx arama.actor_context) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE o arama.operation_record; actual text; kinds text[]; committed boolean:=false;
BEGIN
 kinds=CASE WHEN c='self' AND k='acceptInvitation' THEN ARRAY['acceptInvitation','acceptMembership'] ELSE ARRAY[k] END;
 FOREACH actual IN ARRAY kinds LOOP
   INSERT INTO arama.operation_record(account_id,context_key,command_kind,client_key,request_digest,state)
   VALUES(a,c,actual,key_id,sha256(convert_to('sealed-recovery-v1','UTF8')),'sealed')
   ON CONFLICT(account_id,context_key,command_kind,client_key) DO NOTHING;
   SELECT * INTO o FROM arama.operation_record WHERE account_id=a AND context_key=c AND command_kind=actual AND client_key=key_id FOR UPDATE;
   IF o.state='committed' THEN
     IF c<>'self' AND NOT COALESCE(arama.b613_operation_allowed(a,ctx,o),false) THEN RETURN jsonb_build_object('error',404);END IF;
     committed=true;
   ELSIF o.state IS DISTINCT FROM 'sealed' THEN RETURN jsonb_build_object('error',409);END IF;
 END LOOP;
 RETURN jsonb_build_object('state',CASE WHEN committed THEN 'committed' ELSE 'sealed' END);
END $$;

CREATE FUNCTION arama.b613_recover_self(access_hash bytea,body jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session;k text:=body->>'commandKind'; ctx arama.actor_context;
BEGIN
 sess=arama.b603_authenticated(access_hash);IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401);END IF;
 IF k IS NULL OR k NOT IN ('privatePractice','requestOnboarding','acceptInvitation') THEN RETURN jsonb_build_object('error',400);END IF;
 RETURN arama.b613_recover_core(sess.account_id,'self',k,(body->>'clientKey')::uuid,ctx);
END $$;
CREATE FUNCTION arama.b613_recover_scoped(access_hash bytea,context_id uuid,body jsonb) RETURNS jsonb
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
   'checkoutTermsSet','finPriceCreate','checkoutIntent','checkoutSimulate','checkoutRefund','finPayment','finCashClose','finChargeAdjust'
 ) THEN RETURN jsonb_build_object('error',400);END IF;
 RETURN arama.b613_recover_core(sess.account_id,ctx.id::text,k,(body->>'clientKey')::uuid,ctx);
END $$;
GRANT EXECUTE ON FUNCTION arama.b613_recover_self(bytea,jsonb) TO arama_api_identity;
GRANT EXECUTE ON FUNCTION arama.b613_recover_scoped(bytea,uuid,jsonb) TO arama_api_tenant;
DO $$ DECLARE f record; BEGIN
 FOR f IN SELECT p.oid::regprocedure sig FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='arama' AND p.proname LIKE 'b613_%' LOOP
   EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',f.sig);
   EXECUTE format('ALTER FUNCTION %s OWNER TO arama_iam_owner',f.sig);
 END LOOP;
END $$;
REVOKE CREATE ON SCHEMA arama FROM arama_iam_owner;
INSERT INTO arama_meta.schema_health(stage) VALUES('B08-04');
