-- Narrow read-only discovery for the synthetic client. No new authority or tables.
SET LOCAL search_path=arama,pg_catalog;
GRANT CREATE ON SCHEMA arama TO arama_iam_owner;
CREATE FUNCTION arama.b611_discovery(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session;ctx arama.actor_context;cc arama.care_case;p arama.treatment_plan;r arama.plan_revision;
  target uuid;cursor_key uuid;lim integer;items jsonb:='[]'::jsonb;opt record;
BEGIN
 sess=arama.b603_authenticated(access_hash);
 IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401);END IF;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=context_key AND account_id=sess.account_id AND revoked_at IS NULL FOR SHARE;
 IF ctx.id IS NULL OR NOT EXISTS(SELECT 1 FROM arama.workspace WHERE id=ctx.workspace_id AND state='active') THEN RETURN jsonb_build_object('error',404);END IF;
 target=(body->>'id')::uuid;cursor_key=(body->>'cursor')::uuid;
 lim=LEAST(100,GREATEST(1,COALESCE((body->>'limit')::int,30)));
 IF op='recordCases' THEN
   IF ctx.role<>'T' OR NOT COALESCE(arama.b603_record_allowed(sess.account_id,ctx.id,target,'patient.identity.read'),false) THEN RETURN jsonb_build_object('error',404);END IF;
   FOR cc IN SELECT * FROM arama.care_case WHERE workspace_id=ctx.workspace_id AND record_id=target AND state='active' AND (cursor_key IS NULL OR id>cursor_key) ORDER BY id LOOP
     IF arama.b607_case_allowed(sess.account_id,ctx.id,cc.id,'care.case.clinical.read') THEN
       items=items||jsonb_build_array(arama.b603_case_view(cc));EXIT WHEN jsonb_array_length(items)>lim;
     END IF;
   END LOOP;
 ELSIF op='caseDrafts' THEN
   IF ctx.role<>'T' OR NOT COALESCE(arama.b607_case_allowed(sess.account_id,ctx.id,target,'plan.draft.write'),false) THEN RETURN jsonb_build_object('error',404);END IF;
   FOR p IN SELECT * FROM arama.treatment_plan WHERE workspace_id=ctx.workspace_id AND case_id=target AND owner_id=sess.account_id AND (cursor_key IS NULL OR id>cursor_key) ORDER BY id LOOP
     SELECT * INTO r FROM arama.plan_revision WHERE plan_id=p.id AND state='draft';
     IF r.id IS NOT NULL THEN items=items||jsonb_build_array(arama.b607_draft_view(p,r));EXIT WHEN jsonb_array_length(items)>lim;END IF;
   END LOOP;
 ELSIF op='patientBookingOptions' THEN
   IF ctx.role NOT IN ('P','G') OR NOT COALESCE(arama.b605_patient_allowed(sess.account_id,ctx.id,ctx.record_id,'booking_request.create'),false) THEN RETURN jsonb_build_object('error',404);END IF;
   FOR opt IN
     SELECT s.id AS service_id,si.id AS site_id,arama.b603c_service_view(s) AS service,arama.b603_site_view(si) AS site
     FROM arama.service_offering s JOIN arama.site_service ss ON ss.service_id=s.id AND ss.workspace_id=s.workspace_id
     JOIN arama.site si ON si.id=ss.site_id AND si.workspace_id=s.workspace_id
     JOIN arama.site_booking_request_policy pol ON pol.site_id=si.id AND pol.workspace_id=si.workspace_id
     WHERE s.workspace_id=ctx.workspace_id AND s.active AND si.state='active' AND pol.allow_new_requests AND (cursor_key IS NULL OR s.id>cursor_key)
     ORDER BY s.id LOOP
     IF arama.b605_request_authority(sess.account_id,ctx.id,ctx.record_id,opt.site_id,'booking_request.create') THEN
       items=items||jsonb_build_array(jsonb_build_object('id',opt.service_id,'service',opt.service,'site',opt.site));EXIT WHEN jsonb_array_length(items)>lim;
     END IF;
   END LOOP;
 ELSE RETURN jsonb_build_object('error',404);END IF;
 RETURN arama.b603_page(items,lim);
END $$;
REVOKE ALL ON FUNCTION arama.b611_discovery(text,bytea,uuid,jsonb,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION arama.b611_discovery(text,bytea,uuid,jsonb,uuid) TO arama_api_tenant;
ALTER FUNCTION arama.b611_discovery(text,bytea,uuid,jsonb,uuid) OWNER TO arama_iam_owner;
-- Booking decision UI needs only the requested service reference, not hidden patient/clinical details.
SET LOCAL ROLE arama_iam_owner;
CREATE OR REPLACE FUNCTION arama.b605_request_view(r arama.booking_request) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_strip_nulls(jsonb_build_object('id',r.id,'recordId',r.record_id,'siteId',r.site_id,'serviceId',COALESCE(r.service_id,(SELECT service_id FROM arama.appointment WHERE id=r.appointment_id AND workspace_id=r.workspace_id)),'appointmentId',r.appointment_id,'state',r.state,'kind',r.kind,'desiredWindows',r.desired_windows,'reason',r.reason,'revision',r.revision::text,'expiresAt',r.expires_at,'isDue',r.state='pending' AND r.expires_at<=statement_timestamp(),'resultAppointmentId',(SELECT result_appointment_id FROM arama.booking_decision WHERE request_id=r.id)))
$$;
SET LOCAL ROLE arama_migration_owner;

REVOKE CREATE ON SCHEMA arama FROM arama_iam_owner;

INSERT INTO arama_meta.schema_health(stage) VALUES('B07-02');
