-- B06-04b: synthetic appointment/request lifecycle. Previous migrations immutable.
SET LOCAL search_path=arama,pg_catalog;
GRANT CREATE ON SCHEMA arama TO arama_iam_owner;
ALTER TABLE booking_request ADD COLUMN initiator_context_id uuid REFERENCES actor_context(id);
ALTER TABLE booking_request ADD CONSTRAINT sch_request_context CHECK(state<>'pending' OR initiator_context_id IS NOT NULL);
CREATE UNIQUE INDEX sch_new_request_pending ON booking_request(workspace_id,site_id,record_id,service_id) WHERE kind='new' AND state='pending';
-- D05 new requests are opt-in per site; no real policy or public booking enabled.
CREATE TABLE site_booking_request_policy (
 site_id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspace(id), allow_new_requests boolean NOT NULL DEFAULT false,
 FOREIGN KEY(workspace_id,site_id) REFERENCES site(workspace_id,id)
);
ALTER TABLE site_booking_request_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE site_booking_request_policy FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON site_booking_request_policy TO arama_migration_owner USING(true) WITH CHECK(true);
GRANT SELECT ON site_booking_request_policy TO arama_iam_owner;
CREATE POLICY sch_read ON site_booking_request_policy FOR SELECT TO arama_iam_owner USING(true);
GRANT SELECT,INSERT ON booking_request,booking_decision,clinical_encounter TO arama_iam_owner;
GRANT INSERT ON attendance_event TO arama_iam_owner;
GRANT UPDATE(state,revision) ON booking_request TO arama_iam_owner;
GRANT UPDATE(state,completed_at,revision) ON clinical_encounter TO arama_iam_owner;
GRANT UPDATE(starts_at,ends_at,local_date,case_id) ON appointment TO arama_iam_owner;
GRANT UPDATE(revision) ON booking_series TO arama_iam_owner;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['booking_request','booking_decision','clinical_encounter'] LOOP
  EXECUTE format('CREATE POLICY sch_read ON arama.%I FOR SELECT TO arama_iam_owner USING(true)',t);
  EXECUTE format('CREATE POLICY sch_insert ON arama.%I FOR INSERT TO arama_iam_owner WITH CHECK(true)',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['booking_request','clinical_encounter','booking_series'] LOOP
  EXECUTE format('CREATE POLICY sch_update ON arama.%I FOR UPDATE TO arama_iam_owner USING(true) WITH CHECK(true)',t);
 END LOOP;
END $$;
CREATE POLICY sch_insert ON attendance_event FOR INSERT TO arama_iam_owner WITH CHECK(true);
CREATE INDEX sch_appointment_subject_active ON appointment(subject_id,starts_at) WHERE state IN ('scheduled','confirmed','in_progress');
CREATE INDEX sch_request_site ON booking_request(workspace_id,site_id,id);
CREATE INDEX sch_request_initiator ON booking_request(initiator_id,record_id,id);
CREATE INDEX sch_attendance_appointment ON attendance_event(appointment_id,created_at);

-- Owner baseline adds only approved role-specific actions, never grants to existing nonowners.
CREATE FUNCTION b605_owner_extra(kind text) RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT ARRAY['appointment.reschedule_scope','booking_request.read','booking_request.decide'] || CASE WHEN kind='clinic' THEN ARRAY['appointment.arrival.record'] ELSE ARRAY['appointment.clinical.start','appointment.clinical.complete','booking_request.create','booking_request.withdraw'] END
$$;
INSERT INTO permission_grant(workspace_id,membership_id,action_id,grantor_account_id)
SELECT w.id,m.id,act,w.owner_account_id FROM workspace w JOIN membership m ON m.workspace_id=w.id AND m.account_id=w.owner_account_id
CROSS JOIN LATERAL unnest(b605_owner_extra(w.kind)) a(act)
WHERE w.state='active' AND m.state='active' AND EXISTS(SELECT 1 FROM actor_context c WHERE c.membership_id=m.id AND c.revoked_at IS NULL AND (c.role='M' AND w.kind='clinic' OR c.role='T' AND w.kind='private_practice'))
AND NOT EXISTS(SELECT 1 FROM permission_grant g WHERE g.membership_id=m.id AND g.action_id=act);
SET LOCAL ROLE arama_iam_owner;
CREATE OR REPLACE FUNCTION arama.b604_owner_actions(kind text) RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT ARRAY['schedule.agenda.read','schedule.availability.preview','schedule.shift.read','schedule.shift.change','appointment.create','appointment.cancel_scope','appointment.confirm','appointment.reschedule_scope','booking_request.read','booking_request.decide'] || CASE WHEN kind='private_practice' THEN ARRAY['schedule.private_block.manage','appointment.clinical.start','appointment.clinical.complete','booking_request.create','booking_request.withdraw'] ELSE ARRAY['appointment.arrival.record'] END
$$;
SET LOCAL ROLE arama_migration_owner;
SET LOCAL ROLE arama_iam_owner;
CREATE OR REPLACE FUNCTION arama.b603b_invitable(issuer uuid,ctx uuid,w uuid,sites uuid[],actions text[],staff_role text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE si uuid; act text;
BEGIN
 IF staff_role NOT IN ('T','R') OR cardinality(sites)<1 OR cardinality(sites)>100
    OR NOT ('workspace.read'=ANY(actions)) OR NOT (actions <@ ARRAY['workspace.read','membership.read','patient.identity.read','patient.record.search','patient.record.create','patient.record.update','patient.access.invite','service.read','practitioner.profile.read','care.case.clinical.read','schedule.agenda.read','schedule.availability.preview','schedule.shift.read','schedule.shift.change','appointment.create','appointment.cancel_scope','appointment.confirm','appointment.reschedule_scope','appointment.arrival.record','appointment.clinical.start','appointment.clinical.complete','booking_request.read','booking_request.create','booking_request.decide','booking_request.withdraw'])
    OR (staff_role='R' AND actions&&ARRAY['care.case.clinical.read','appointment.clinical.start','appointment.clinical.complete'])
    OR (staff_role='T' AND actions&&ARRAY['patient.record.search','patient.record.update','appointment.arrival.record'])
 THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT 1 FROM arama.workspace WHERE id=w AND kind='clinic' AND state='active') THEN RETURN false; END IF;
 FOREACH si IN ARRAY sites LOOP
   IF NOT arama.b603_staff(issuer,ctx,'membership.invite',w,si,ARRAY['M']) THEN RETURN false; END IF;
   FOREACH act IN ARRAY actions LOOP
     IF act IN ('appointment.clinical.start','appointment.clinical.complete','booking_request.create','booking_request.withdraw') THEN
       IF NOT arama.b603_staff(issuer,ctx,'membership.grant_revoke',w,si,ARRAY['M']) THEN RETURN false; END IF;
     ELSIF act<>'care.case.clinical.read' AND NOT arama.b603_staff(issuer,ctx,act,w,si,ARRAY['M']) THEN RETURN false; END IF;
   END LOOP;
 END LOOP;
 RETURN true;
END $$;

SET LOCAL ROLE arama_migration_owner;
-- Exact P/G scope (no widening of identity-only grants). For self access also
-- preserve verified canonical subject identity; caregiver authority remains D03 fixture-only.
CREATE FUNCTION b605_patient_allowed(account_key uuid,context_key uuid,record_key uuid,action_key text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
BEGIN
 IF action_key NOT IN ('schedule.agenda.read','schedule.availability.preview','booking_request.create','booking_request.read','booking_request.withdraw') THEN RETURN false; END IF;
 PERFORM 1 FROM arama.actor_context c JOIN arama.patient_record r ON r.id=c.record_id AND r.workspace_id=c.workspace_id JOIN arama.workspace w ON w.id=r.workspace_id
 JOIN arama.patient_access_grant g ON g.id=c.patient_grant_id AND g.subject_id=r.subject_id AND g.account_id=c.account_id
 JOIN arama.patient_grant_scope sc ON sc.grant_id=g.id AND sc.workspace_id=r.workspace_id AND sc.record_id=r.id AND sc.subject_id=r.subject_id
 JOIN arama.account ac ON ac.id=c.account_id JOIN arama.person pe ON pe.id=ac.person_id JOIN arama.patient_subject ps ON ps.id=r.subject_id
 WHERE c.id=context_key AND c.account_id=account_key AND c.record_id=record_key AND c.revoked_at IS NULL AND c.role IN ('P','G')
 AND r.state='active' AND w.state='active' AND ac.state='active' AND pe.identity_state='verified'
 AND g.kind=CASE c.role WHEN 'P' THEN 'self' ELSE 'caregiver' END AND (c.role='G' OR (ps.identity_state='verified' AND ps.person_id=ac.person_id))
 AND g.revoked_at IS NULL AND g.valid_from<=statement_timestamp() AND (g.valid_until IS NULL OR g.valid_until>statement_timestamp()) AND sc.action_id=action_key
 LIMIT 1 FOR SHARE OF c,r,w,g,sc,ac,pe;
 RETURN FOUND;
END $$;
CREATE FUNCTION b605_patient_actions(actions text[]) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT COALESCE(cardinality(actions) BETWEEN 1 AND 6 AND 'patient.identity.read'=ANY(actions) AND actions <@ ARRAY['patient.identity.read','schedule.agenda.read','schedule.availability.preview','booking_request.create','booking_request.read','booking_request.withdraw'] AND cardinality(actions)=(SELECT count(DISTINCT x) FROM unnest(actions) AS a(x)),false)
$$;
-- Existing identity-only workflow is unchanged. For broader scheduling scope,
-- bind exactly the invitation's explicit allowlisted action set to D03 independent review.
CREATE FUNCTION b605_grant(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session; ctx arama.actor_context; w arama.workspace; rec arama.patient_record; iv arama.invitation; intent arama.invitation_intent; claim arama.operation_record; review arama.identity_link_review; e arama.synthetic_approval; g arama.patient_access_grant; target uuid:=(body->>'id')::uuid; recipient_hash bytea; actions text[]; si uuid; act text; allowed boolean:=false;
BEGIN
 IF op NOT IN ('invitePatient','verifyGrant') THEN RETURN jsonb_build_object('error',404); END IF;
 IF body->'actionIds'='["patient.identity.read"]'::jsonb THEN RETURN arama.b603d_tenant(op,access_hash,context_key,body,correlation); END IF;
 IF jsonb_typeof(body->'actionIds') IS DISTINCT FROM 'array' THEN RETURN jsonb_build_object('error',422); END IF;
 actions=ARRAY(SELECT jsonb_array_elements_text(body->'actionIds'));
 IF NOT arama.b605_patient_actions(actions) THEN RETURN jsonb_build_object('error',422); END IF;
 sess=arama.b603_authenticated(access_hash); IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401); END IF;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=context_key AND account_id=sess.account_id AND revoked_at IS NULL FOR SHARE;
 SELECT * INTO w FROM arama.workspace WHERE id=ctx.workspace_id AND state='active';
 IF ctx.id IS NULL OR w.id IS NULL OR ctx.role NOT IN ('T','R','M') THEN RETURN jsonb_build_object('error',404); END IF;
 SELECT * INTO rec FROM arama.patient_record WHERE id=target AND workspace_id=w.id AND state='active' FOR SHARE;
 IF rec.id IS NULL THEN RETURN jsonb_build_object('error',404); END IF;
 IF op='invitePatient' THEN
   IF NOT arama.b603_record_allowed(sess.account_id,ctx.id,rec.id,'patient.access.invite') THEN RETURN jsonb_build_object('error',404); END IF;
   IF COALESCE(body->>'kind','') NOT IN ('self','caregiver') OR COALESCE(body->>'recipientHash','')!~'^[a-f0-9]{64}$' OR COALESCE(body->>'tokenHash','')!~'^[a-f0-9]{64}$' THEN RETURN jsonb_build_object('error',422); END IF;
   recipient_hash=decode(body->>'recipientHash','hex');
   claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
   IF claim.state='committed' THEN
     SELECT * INTO iv FROM arama.invitation WHERE id=claim.result_resource_id AND record_id=rec.id AND workspace_id=w.id;
     IF iv.id IS NULL THEN RETURN jsonb_build_object('error',404); END IF;
     RETURN jsonb_build_object('id',iv.id,'state',iv.state,'expiresAt',iv.expires_at);
   END IF;
   PERFORM pg_advisory_xact_lock(hashtextextended(rec.id::text||encode(recipient_hash,'hex'),6032));
   IF EXISTS(SELECT 1 FROM arama.invitation WHERE record_id=rec.id AND recipient_digest=recipient_hash AND state='pending' AND expires_at>statement_timestamp()) THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
   INSERT INTO arama.invitation(workspace_id,record_id,issuer_id,kind,recipient_digest,token_digest,expires_at,state)
    VALUES(w.id,rec.id,sess.account_id,CASE body->>'kind' WHEN 'self' THEN 'self_access' ELSE 'caregiver_access' END,recipient_hash,decode(body->>'tokenHash','hex'),statement_timestamp()+interval '1 day','pending') RETURNING * INTO iv;
   INSERT INTO arama.invitation_intent(invitation_id,issuer_context_id,action_ids) VALUES(iv.id,ctx.id,actions);
   PERFORM arama.b603_commit(claim.id,iv.id,NULL);PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'patient.access.invite',iv.id,correlation);
   RETURN jsonb_build_object('id',iv.id,'state',iv.state,'expiresAt',iv.expires_at,'deliver',true);
 END IF;
 SELECT r.* INTO review FROM arama.identity_link_review r JOIN arama.invitation i ON i.id=r.invitation_id WHERE r.id=(body->>'reviewId')::uuid AND i.workspace_id=w.id FOR UPDATE OF r;
 SELECT * INTO iv FROM arama.invitation WHERE id=review.invitation_id AND workspace_id=w.id AND record_id=rec.id AND state='accepted';
 SELECT * INTO intent FROM arama.invitation_intent WHERE invitation_id=iv.id;
 IF iv.id IS NULL OR intent.accepted_account_id IS NULL OR iv.id IS DISTINCT FROM (body->>'invitationId')::uuid OR sess.account_id IN (iv.issuer_id,intent.accepted_account_id)
 OR NOT arama.b603_record_allowed(iv.issuer_id,intent.issuer_context_id,rec.id,'patient.access.invite') OR NOT arama.b603_record_allowed(sess.account_id,ctx.id,rec.id,'identity.link.review') OR NOT arama.b603_record_allowed(sess.account_id,ctx.id,rec.id,'patient.access.verify_grant') THEN RETURN jsonb_build_object('error',404); END IF;
 FOR si IN SELECT site_id FROM arama.patient_site_access WHERE workspace_id=w.id AND record_id=rec.id AND revoked_at IS NULL AND valid_from<=statement_timestamp() AND (valid_until IS NULL OR valid_until>statement_timestamp()) LOOP
   IF arama.b603_staff(sess.account_id,ctx.id,'identity.link.review',w.id,si,ARRAY['M','R','T']) AND arama.b603_staff(sess.account_id,ctx.id,'patient.access.verify_grant',w.id,si,ARRAY['M','R','T']) THEN allowed=true; EXIT; END IF;
 END LOOP;
 IF NOT allowed THEN RETURN jsonb_build_object('error',404); END IF;
 IF review.state<>'approved' OR review.reviewer_id IS DISTINCT FROM sess.account_id OR actions IS DISTINCT FROM intent.action_ids THEN RETURN jsonb_build_object('error',422); END IF;
 e=arama.b603b_evidence('identity_review',review.id,intent.accepted_account_id,sess.account_id,true,review.evidence_ref::uuid);
 IF e.id IS NULL OR NOT EXISTS(SELECT 1 FROM arama.account a JOIN arama.person p ON p.id=a.person_id WHERE a.id=intent.accepted_account_id AND a.state='active' AND p.identity_state='verified') OR (iv.kind='self_access' AND NOT EXISTS(SELECT 1 FROM arama.patient_subject ps JOIN arama.account a ON a.person_id=ps.person_id WHERE ps.id=rec.subject_id AND ps.identity_state='verified' AND a.id=intent.accepted_account_id)) THEN RETURN jsonb_build_object('error',422); END IF;
 claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
 IF claim.state='committed' THEN
   SELECT * INTO g FROM arama.patient_access_grant WHERE id=claim.result_resource_id AND revoked_at IS NULL AND valid_until>statement_timestamp();
   IF g.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='AR404',MESSAGE='Unavailable'; END IF;
   RETURN jsonb_build_object('id',g.id,'revision',g.revision::text);
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(rec.id::text||intent.accepted_account_id::text,6035));
 IF review.grant_id IS NOT NULL OR EXISTS(SELECT 1 FROM arama.patient_access_grant ga JOIN arama.patient_grant_scope gs ON gs.grant_id=ga.id WHERE ga.account_id=intent.accepted_account_id AND gs.record_id=rec.id AND ga.revoked_at IS NULL AND (ga.valid_until IS NULL OR ga.valid_until>statement_timestamp())) THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
 INSERT INTO arama.patient_access_grant(account_id,subject_id,kind,evidence_ref,valid_until) VALUES(intent.accepted_account_id,rec.subject_id,CASE iv.kind WHEN 'self_access' THEN 'self' ELSE 'caregiver' END,e.id::text,e.expires_at) RETURNING * INTO g;
 FOREACH act IN ARRAY actions LOOP INSERT INTO arama.patient_grant_scope(workspace_id,grant_id,subject_id,record_id,action_id) VALUES(w.id,g.id,rec.subject_id,rec.id,act); END LOOP;
 INSERT INTO arama.actor_context(account_id,role,workspace_id,patient_grant_id,record_id) VALUES(g.account_id,CASE g.kind WHEN 'self' THEN 'P' ELSE 'G' END,w.id,g.id,rec.id);
 UPDATE arama.identity_link_review SET grant_id=g.id WHERE id=review.id;
 PERFORM arama.b603_commit(claim.id,g.id,g.revision);PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'patient.access.verify_grant',g.id,correlation);
 RETURN jsonb_build_object('id',g.id,'revision',g.revision::text);
END $$;
-- Replay preserves the exact affected occurrence set; never recompute a past
-- one/later/all choice from a now-changed series. No response/clinical payload stored.
CREATE TABLE schedule_operation_item (
 operation_id uuid NOT NULL REFERENCES operation_record(id), appointment_id uuid NOT NULL REFERENCES appointment(id),
 appointment_revision bigint NOT NULL CHECK(appointment_revision>0), PRIMARY KEY(operation_id,appointment_id)
);
ALTER TABLE schedule_operation_item ENABLE ROW LEVEL SECURITY;
ALTER TABLE schedule_operation_item FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON schedule_operation_item TO arama_migration_owner USING(true) WITH CHECK(true);
GRANT SELECT,INSERT ON schedule_operation_item TO arama_iam_owner;
CREATE POLICY sch_read ON schedule_operation_item FOR SELECT TO arama_iam_owner USING(true);
CREATE POLICY sch_insert ON schedule_operation_item FOR INSERT TO arama_iam_owner WITH CHECK(true);
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON schedule_operation_item FOR EACH ROW EXECUTE FUNCTION reject_history_mutation();
CREATE FUNCTION b605_request_view(r arama.booking_request) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_strip_nulls(jsonb_build_object('id',r.id,'recordId',r.record_id,'siteId',r.site_id,'appointmentId',r.appointment_id,'state',r.state,'kind',r.kind,'desiredWindows',r.desired_windows,'reason',r.reason,'revision',r.revision::text,'resultAppointmentId',(SELECT result_appointment_id FROM arama.booking_decision WHERE request_id=r.id)))
$$;
CREATE FUNCTION b605_expire_pending(ids uuid[],except_request uuid,a uuid,c uuid,correlation uuid) RETURNS void LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE r arama.booking_request;
BEGIN
 FOR r IN SELECT * FROM arama.booking_request WHERE appointment_id=ANY(ids) AND state='pending' AND id IS DISTINCT FROM except_request ORDER BY id FOR UPDATE LOOP
   UPDATE arama.booking_request SET state='expired',revision=revision+1 WHERE id=r.id;
   INSERT INTO arama.booking_decision(workspace_id,request_id,actor_account_id,actor_context_id,decision,reason) VALUES(r.workspace_id,r.id,a,c,'expired','appointment_changed');
   PERFORM arama.b603_audit(a,c,r.workspace_id,'booking_request.expire',r.id,correlation);
 END LOOP;
END $$;
CREATE FUNCTION b605_available_except(si uuid,p uuid,s uuid,st timestamptz,en timestamptz,zone text,mode text,excluded uuid[]) RETURNS boolean
LANGUAGE sql VOLATILE SET search_path=pg_catalog AS $$
 SELECT st>=statement_timestamp() AND en>st AND arama.b604_shift_ok(si,p,st,en,zone)
 AND NOT EXISTS(SELECT 1 FROM arama.occupancy o JOIN arama.resource_guard g ON g.id=o.guard_id
   WHERE (g.practitioner_id=p OR g.subject_id=s) AND o.occupied&&tstzrange(st,en,'[)') AND (o.appointment_id IS NULL OR NOT o.appointment_id=ANY(excluded)))
 AND NOT EXISTS(SELECT 1 FROM arama.appointment a WHERE (a.practitioner_id=p OR a.subject_id=s) AND a.state IN ('scheduled','confirmed','in_progress') AND a.starts_at<en AND a.ends_at>st AND NOT a.id=ANY(excluded))
 AND NOT EXISTS(SELECT 1 FROM arama.private_block b WHERE b.practitioner_id=p AND b.revoked_at IS NULL AND b.starts_at<en AND b.ends_at>st)
 AND NOT EXISTS(SELECT 1 FROM arama.appointment a WHERE a.practitioner_id=p AND a.site_id<>si AND a.modality='in_person' AND mode='in_person' AND NOT a.id=ANY(excluded)
   AND a.state IN ('scheduled','confirmed','in_progress','completed') AND a.starts_at<en+interval '1 day' AND a.ends_at>st-interval '1 day'
   AND (CASE WHEN a.ends_at<=st THEN st-a.ends_at WHEN a.starts_at>=en THEN a.starts_at-en ELSE interval '-1 minute' END)
   < make_interval(mins=>GREATEST(COALESCE((SELECT max(buffer_minutes) FROM arama.travel_policy WHERE site_id=si AND valid_from<=st AND (valid_until IS NULL OR valid_until>st)),0),COALESCE((SELECT max(buffer_minutes) FROM arama.travel_policy WHERE site_id=a.site_id AND valid_from<=a.starts_at AND (valid_until IS NULL OR valid_until>a.starts_at)),0))))
$$;
CREATE FUNCTION b605_change(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid,request_key uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session; ctx arama.actor_context; ap arama.appointment; item arama.appointment; old arama.appointment; bs arama.booking_series; svc arama.service_offering; si arama.site; claim arama.operation_record; request_row arama.booking_request;
 action_key text; scope_key text:=body->>'scope'; p uuid; ids uuid[]:='{}'; changed uuid[]:='{}'; ranges tstzrange[]:='{}'; wall timestamp; delta interval; st timestamptz; en timestamptz; rr tstzrange; dur integer; result jsonb;
BEGIN
 IF op NOT IN ('schReschedule','schCancel') OR COALESCE(scope_key,'') NOT IN ('one','later','all') THEN RETURN jsonb_build_object('error',422); END IF;
 sess=arama.b603_authenticated(access_hash);IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401); END IF;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=context_key AND account_id=sess.account_id AND revoked_at IS NULL FOR SHARE;
 SELECT * INTO ap FROM arama.appointment WHERE id=(body->>'id')::uuid AND workspace_id=ctx.workspace_id;
 IF ctx.id IS NULL OR ap.id IS NULL OR ctx.role NOT IN ('T','R','M') THEN RETURN jsonb_build_object('error',404); END IF;
 IF ctx.role='T' AND NOT EXISTS(SELECT 1 FROM arama.practitioner_profile pp JOIN arama.account ac ON ac.person_id=pp.person_id WHERE pp.id=ap.practitioner_id AND ac.id=sess.account_id AND pp.professional_state='verified') THEN RETURN jsonb_build_object('error',404); END IF;
 action_key=CASE WHEN op='schCancel' THEN 'appointment.cancel_scope' ELSE 'appointment.reschedule_scope' END;
 IF NOT arama.b603_staff(sess.account_id,ctx.id,action_key,ap.workspace_id,ap.site_id,ARRAY['T','R','M']) THEN RETURN jsonb_build_object('error',404); END IF;
 IF op='schCancel' AND COALESCE(body->>'reason','') NOT IN ('patient_request','provider_unavailable','schedule_conflict','other') THEN RETURN jsonb_build_object('error',422); END IF;
 IF ap.series_id IS NULL AND scope_key<>'one' THEN RETURN jsonb_build_object('error',422); END IF;
 IF op='schReschedule' THEN
   SELECT * INTO si FROM arama.site WHERE id=ap.site_id AND workspace_id=ap.workspace_id AND state='active' FOR SHARE;
   SELECT * INTO svc FROM arama.service_offering WHERE id=ap.service_id AND workspace_id=ap.workspace_id AND active FOR SHARE;
   dur=(body->'slot'->>'durationMinutes')::int;wall=(body->'slot'->>'localDate')::date+(body->'slot'->>'localTime')::time;
   IF si.id IS NULL OR svc.id IS NULL OR dur IS NULL OR NOT dur=ANY(svc.duration_minutes) OR dur<>(extract(epoch FROM ap.ends_at-ap.starts_at)/60)::int OR body->'slot'->>'timezone' IS DISTINCT FROM ap.timezone OR si.timezone<>ap.timezone OR wall IS NULL OR extract(minute FROM wall)::int%15<>0 OR extract(second FROM wall)<>0 THEN RETURN jsonb_build_object('error',422); END IF;
   st=arama.b604_instant(wall,ap.timezone);en=st+make_interval(mins=>dur);
   IF st IS NULL OR st IS DISTINCT FROM (body->'slot'->>'startsAt')::timestamptz THEN RETURN jsonb_build_object('error',422); END IF;
   IF NOT arama.b604_provider(ap.workspace_id,ap.site_id,ap.service_id,ap.practitioner_id,st,en) THEN RETURN jsonb_build_object('error',404); END IF;
 END IF;
 claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
 PERFORM arama.b604_guard(ap.practitioner_id,ap.subject_id);
 SELECT * INTO ap FROM arama.appointment WHERE id=ap.id FOR UPDATE;
 IF ap.series_id IS NOT NULL THEN SELECT * INTO bs FROM arama.booking_series WHERE id=ap.series_id FOR UPDATE; END IF;
 IF request_key IS NOT NULL THEN
   SELECT * INTO request_row FROM arama.booking_request WHERE id=request_key AND workspace_id=ap.workspace_id AND appointment_id=ap.id AND site_id=ap.site_id AND record_id=ap.record_id FOR UPDATE;
   IF request_row.id IS NULL OR request_row.state<>'pending' OR request_row.base_revision<>ap.revision OR request_row.revision::text IS DISTINCT FROM body->>'requestRevision' OR request_row.kind<>(CASE WHEN op='schCancel' THEN 'cancel' ELSE 'reschedule' END) THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
 END IF;
 IF claim.state='committed' THEN
   IF NOT EXISTS(SELECT 1 FROM arama.schedule_operation_item WHERE operation_id=claim.id) THEN
     -- Compatibility for M015 single-cancel retry, before replay-item ledger existed.
     IF op='schCancel' AND scope_key='one' AND claim.result_resource_id=ap.id AND claim.result_revision=ap.revision THEN RETURN jsonb_build_object('items',jsonb_build_array(arama.b604_view(ap))); END IF;
     RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';
   END IF;
   IF (bs.id IS NOT NULL AND bs.revision<>claim.result_revision) OR EXISTS(SELECT 1 FROM arama.schedule_operation_item oi JOIN arama.appointment a ON a.id=oi.appointment_id WHERE oi.operation_id=claim.id AND (a.revision<>oi.appointment_revision OR a.workspace_id<>ap.workspace_id OR a.site_id<>ap.site_id)) THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
   SELECT jsonb_agg(arama.b604_view(a) ORDER BY a.series_index NULLS FIRST,a.id) INTO result FROM arama.schedule_operation_item oi JOIN arama.appointment a ON a.id=oi.appointment_id WHERE oi.operation_id=claim.id;
   RETURN jsonb_build_object('items',result);
 END IF;
 IF ap.revision::text IS DISTINCT FROM body->>'revision' OR (bs.id IS NOT NULL AND (scope_key<>'one' OR body?'seriesRevision') AND bs.revision::text IS DISTINCT FROM body->>'seriesRevision') THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale'; END IF;
 IF ap.starts_at<statement_timestamp() OR ap.state NOT IN ('scheduled','confirmed') OR EXISTS(SELECT 1 FROM arama.attendance_event WHERE appointment_id=ap.id) THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
 SELECT array_agg(a.id ORDER BY a.series_index NULLS FIRST,a.id) INTO ids FROM arama.appointment a
 WHERE (a.id=ap.id OR (scope_key<>'one' AND a.series_id=ap.series_id AND (scope_key='all' OR a.series_index>=ap.series_index)))
 AND a.workspace_id=ap.workspace_id AND a.site_id=ap.site_id AND a.practitioner_id=ap.practitioner_id AND a.record_id=ap.record_id AND a.subject_id=ap.subject_id AND a.service_id=ap.service_id
 AND a.starts_at>=statement_timestamp() AND a.state IN ('scheduled','confirmed') AND NOT EXISTS(SELECT 1 FROM arama.attendance_event ev WHERE ev.appointment_id=a.id);
 IF ids IS NULL OR cardinality(ids)>12 THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
 PERFORM 1 FROM arama.appointment WHERE id=ANY(ids) ORDER BY id FOR UPDATE;
 IF op='schReschedule' THEN
   delta=wall-(ap.starts_at AT TIME ZONE ap.timezone);
   FOR item IN SELECT * FROM arama.appointment WHERE id=ANY(ids) ORDER BY id LOOP
     st=arama.b604_instant((item.starts_at AT TIME ZONE item.timezone)+delta,item.timezone);en=st+(item.ends_at-item.starts_at);
     IF st IS NULL OR NOT arama.b604_provider(item.workspace_id,item.site_id,item.service_id,item.practitioner_id,st,en) OR NOT arama.b605_available_except(item.site_id,item.practitioner_id,item.subject_id,st,en,item.timezone,item.modality,ids) THEN RAISE EXCEPTION USING ERRCODE='AR406',MESSAGE='Unavailable'; END IF;
     rr=tstzrange(st,en,'[)');IF EXISTS(SELECT 1 FROM unnest(ranges) r WHERE r&&rr) THEN RAISE EXCEPTION USING ERRCODE='AR406',MESSAGE='Unavailable'; END IF;ranges=array_append(ranges,rr);
   END LOOP;
 END IF;
 DELETE FROM arama.occupancy WHERE appointment_id=ANY(ids);
 IF bs.id IS NOT NULL THEN UPDATE arama.booking_series SET revision=revision+1 WHERE id=bs.id RETURNING * INTO bs; END IF;
 FOR old IN SELECT * FROM arama.appointment WHERE id=ANY(ids) ORDER BY id LOOP
   IF op='schReschedule' THEN
     st=arama.b604_instant((old.starts_at AT TIME ZONE old.timezone)+delta,old.timezone);en=st+(old.ends_at-old.starts_at);
     UPDATE arama.appointment SET starts_at=st,ends_at=en,local_date=(st AT TIME ZONE old.timezone)::date,state='scheduled',revision=revision+1 WHERE id=old.id RETURNING * INTO item;
     INSERT INTO arama.occupancy(guard_id,appointment_id,occupied) SELECT id,item.id,tstzrange(st,en,'[)') FROM arama.resource_guard WHERE practitioner_id=item.practitioner_id OR subject_id=item.subject_id;
   ELSE UPDATE arama.appointment SET state='canceled',revision=revision+1 WHERE id=old.id RETURNING * INTO item; END IF;
   INSERT INTO arama.appointment_event(workspace_id,appointment_id,actor_account_id,actor_context_id,previous_state,next_state,before_snapshot,after_snapshot,reason,revision) VALUES(item.workspace_id,item.id,sess.account_id,ctx.id,old.state,item.state,jsonb_build_object('startsAt',old.starts_at,'endsAt',old.ends_at),jsonb_build_object('startsAt',item.starts_at,'endsAt',item.ends_at),body->>'reason',item.revision);
   INSERT INTO arama.schedule_operation_item(operation_id,appointment_id,appointment_revision) VALUES(claim.id,item.id,item.revision);
   PERFORM arama.b603_audit(sess.account_id,ctx.id,item.workspace_id,action_key,item.id,correlation);
 END LOOP;
 PERFORM arama.b605_expire_pending(ids,request_key,sess.account_id,ctx.id,correlation);
 SELECT jsonb_agg(arama.b604_view(a) ORDER BY a.series_index NULLS FIRST,a.id) INTO result FROM arama.appointment a WHERE id=ANY(ids);
 SELECT revision INTO ap.revision FROM arama.appointment WHERE id=ap.id;
 PERFORM arama.b603_commit(claim.id,ap.id,COALESCE(bs.revision,ap.revision));
 RETURN jsonb_build_object('items',result);
END $$;
CREATE FUNCTION b605_request_authority(a uuid,c uuid,r uuid,si uuid,act text,practitioner uuid DEFAULT NULL) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE ctx arama.actor_context; rec arama.patient_record;
BEGIN
 SELECT * INTO ctx FROM arama.actor_context WHERE id=c AND account_id=a AND revoked_at IS NULL FOR SHARE;
 SELECT * INTO rec FROM arama.patient_record WHERE id=r AND workspace_id=ctx.workspace_id AND state='active' FOR SHARE;
 IF ctx.id IS NULL OR rec.id IS NULL OR (ctx.site_id IS NOT NULL AND ctx.site_id<>si) OR NOT EXISTS(SELECT 1 FROM arama.site WHERE id=si AND workspace_id=rec.workspace_id AND state='active') OR NOT EXISTS(SELECT 1 FROM arama.patient_site_access WHERE record_id=r AND site_id=si AND revoked_at IS NULL AND valid_from<=statement_timestamp() AND (valid_until IS NULL OR valid_until>statement_timestamp())) THEN RETURN false; END IF;
 IF ctx.role IN ('P','G') THEN RETURN arama.b605_patient_allowed(a,c,r,act); END IF;
 IF ctx.role='T' AND practitioner IS NOT NULL AND NOT EXISTS(SELECT 1 FROM arama.practitioner_profile pp JOIN arama.account ac ON ac.person_id=pp.person_id WHERE pp.id=practitioner AND ac.id=a AND pp.professional_state='verified') THEN RETURN false; END IF;
 IF ctx.role='T' AND NOT arama.b603_record_allowed(a,c,r,'patient.identity.read') THEN RETURN false; END IF;
 RETURN arama.b603_staff(a,c,act,rec.workspace_id,si,CASE WHEN act IN ('booking_request.create','booking_request.withdraw') THEN ARRAY['T','R'] ELSE ARRAY['T','R','M'] END);
END $$;
CREATE FUNCTION b605_requests(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session; ctx arama.actor_context; req arama.booking_request; ap arama.appointment; svc arama.service_offering; rec arama.patient_record; si arama.site; claim arama.operation_record; w arama.workspace; item jsonb; items jsonb:='[]'; windows jsonb; answer jsonb; command_body jsonb; akey uuid; rkey uuid; skey uuid; p uuid; service_key uuid; target uuid; cursor_key uuid; action_key text; kind text; why text; next_state text; st timestamptz; en timestamptz; expiry timestamptz; lim integer; result_revision bigint;
BEGIN
 sess=arama.b603_authenticated(access_hash);IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401); END IF;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=context_key AND account_id=sess.account_id AND revoked_at IS NULL FOR SHARE;
 SELECT * INTO w FROM arama.workspace WHERE id=ctx.workspace_id AND state='active';
 IF ctx.id IS NULL OR w.id IS NULL OR ctx.role NOT IN ('P','G','T','R','M') THEN RETURN jsonb_build_object('error',404); END IF;
 target=(body->>'id')::uuid;cursor_key=(body->>'cursor')::uuid;lim=LEAST(100,GREATEST(1,COALESCE((body->>'limit')::int,30)));
 IF op IN ('schRequestList','schRequestGet') THEN
   IF ctx.role IN ('P','G') AND NOT arama.b605_patient_allowed(sess.account_id,ctx.id,ctx.record_id,'booking_request.read') THEN RETURN jsonb_build_object('error',404); END IF;
   IF ctx.role IN ('T','R','M') AND NOT arama.b603_staff(sess.account_id,ctx.id,'booking_request.read',w.id,(body->>'siteId')::uuid,ARRAY['T','R','M']) THEN RETURN jsonb_build_object('error',404); END IF;
   FOR req IN SELECT * FROM arama.booking_request br WHERE br.workspace_id=w.id AND (target IS NULL OR br.id=target) AND (cursor_key IS NULL OR br.id>cursor_key) AND (NOT body?'siteId' OR br.site_id=(body->>'siteId')::uuid) AND (NOT body?'state' OR br.state=body->>'state') AND (ctx.role NOT IN ('P','G') OR (br.record_id=ctx.record_id AND br.initiator_id=sess.account_id)) ORDER BY br.id LOOP
     p=NULL;IF req.appointment_id IS NOT NULL THEN SELECT practitioner_id INTO p FROM arama.appointment WHERE id=req.appointment_id; END IF;
     IF arama.b605_request_authority(sess.account_id,ctx.id,req.record_id,req.site_id,'booking_request.read',p) THEN
       IF op='schRequestGet' THEN RETURN arama.b605_request_view(req); END IF;
       items=items||jsonb_build_array(arama.b605_request_view(req)); EXIT WHEN jsonb_array_length(items)>lim;
     END IF;
   END LOOP;
   IF op='schRequestGet' THEN RETURN jsonb_build_object('error',404); END IF;
   RETURN arama.b603_page(items,lim);
 END IF;
 IF op='schRequestCreate' THEN
   rkey=(body->>'recordId')::uuid;skey=(body->>'siteId')::uuid;akey=(body->>'appointmentId')::uuid;service_key=(body->>'serviceId')::uuid;kind=body->>'kind';why=body->>'reason';windows=COALESCE(body->'desiredWindows','[]');
   IF COALESCE(kind,'') NOT IN ('new','cancel','reschedule') OR COALESCE(why,'') NOT IN ('patient_request','schedule_conflict','provider_unavailable','other') OR jsonb_typeof(windows) IS DISTINCT FROM 'array' OR jsonb_array_length(windows)>12 OR (kind='cancel' AND jsonb_array_length(windows)<>0) OR (kind<>'cancel' AND jsonb_array_length(windows)=0) THEN RETURN jsonb_build_object('error',422); END IF;
   FOR item IN SELECT jsonb_array_elements(windows) LOOP
     st=(item->>'startsAt')::timestamptz;en=(item->>'endsAt')::timestamptz;
     IF st IS NULL OR en IS NULL OR en<=st OR en-st>interval '31 days' THEN RETURN jsonb_build_object('error',422); END IF;
     expiry=GREATEST(expiry,en);
   END LOOP;
   IF kind='new' THEN
     IF akey IS NOT NULL OR body?'baseRevision' OR service_key IS NULL OR NOT EXISTS(SELECT 1 FROM arama.site_booking_request_policy WHERE site_id=skey AND workspace_id=w.id AND allow_new_requests) THEN RETURN jsonb_build_object('error',422); END IF;
     IF NOT EXISTS(SELECT 1 FROM arama.service_offering s JOIN arama.site_service ss ON ss.service_id=s.id AND ss.workspace_id=s.workspace_id WHERE s.id=service_key AND s.workspace_id=w.id AND s.active AND ss.site_id=skey) THEN RETURN jsonb_build_object('error',404); END IF;
   ELSE
     SELECT * INTO ap FROM arama.appointment WHERE id=akey AND workspace_id=w.id AND site_id=skey AND record_id=rkey;
     IF ap.id IS NULL OR (service_key IS NOT NULL AND service_key<>ap.service_id) THEN RETURN jsonb_build_object('error',404); END IF;
     p=ap.practitioner_id;service_key=ap.service_id;expiry=ap.starts_at;
   END IF;
   IF NOT arama.b605_request_authority(sess.account_id,ctx.id,rkey,skey,'booking_request.create',p) THEN RETURN jsonb_build_object('error',404); END IF;
   claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
   IF claim.state='committed' THEN
     SELECT * INTO req FROM arama.booking_request WHERE id=claim.result_resource_id AND workspace_id=w.id AND record_id=rkey AND initiator_id=sess.account_id;
     IF req.id IS NULL OR req.revision<>claim.result_revision THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
     RETURN arama.b605_request_view(req);
   END IF;
   IF kind<>'new' THEN
     PERFORM arama.b604_guard(ap.practitioner_id,ap.subject_id);
     SELECT * INTO ap FROM arama.appointment WHERE id=akey FOR UPDATE;
     IF ap.revision::text IS DISTINCT FROM body->>'baseRevision' THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale'; END IF;
     IF ap.state NOT IN ('scheduled','confirmed') OR ap.starts_at<=statement_timestamp() OR EXISTS(SELECT 1 FROM arama.attendance_event WHERE appointment_id=ap.id) THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
     expiry=ap.starts_at;
   END IF;
   IF expiry<=statement_timestamp() OR (kind<>'cancel' AND EXISTS(SELECT 1 FROM jsonb_array_elements(windows) x WHERE (x->>'startsAt')::timestamptz<statement_timestamp())) THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid window'; END IF;
   INSERT INTO arama.booking_request(workspace_id,site_id,record_id,service_id,appointment_id,initiator_id,initiator_context_id,kind,state,desired_windows,base_revision,reason,expires_at) VALUES(w.id,skey,rkey,service_key,akey,sess.account_id,ctx.id,kind,'pending',windows,ap.revision,why,expiry) RETURNING * INTO req;
   PERFORM arama.b603_commit(claim.id,req.id,req.revision);PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'booking_request.create',req.id,correlation);RETURN arama.b605_request_view(req);
 END IF;
 IF op NOT IN ('schRequestDecide','schRequestWithdraw') THEN RETURN jsonb_build_object('error',404); END IF;
 SELECT * INTO req FROM arama.booking_request WHERE id=target AND workspace_id=w.id;
 IF req.id IS NULL THEN RETURN jsonb_build_object('error',404); END IF;
 IF req.appointment_id IS NOT NULL THEN SELECT * INTO ap FROM arama.appointment WHERE id=req.appointment_id; p=ap.practitioner_id; END IF;
 action_key=CASE WHEN op='schRequestDecide' THEN 'booking_request.decide' ELSE 'booking_request.withdraw' END;
 IF (op='schRequestDecide' AND ctx.role NOT IN ('T','R','M')) OR (op='schRequestWithdraw' AND req.initiator_id<>sess.account_id) OR NOT arama.b605_request_authority(sess.account_id,ctx.id,req.record_id,req.site_id,action_key,p) THEN RETURN jsonb_build_object('error',404); END IF;
 IF op='schRequestDecide' AND COALESCE(body->>'decision','') NOT IN ('approve','reject') THEN RETURN jsonb_build_object('error',422); END IF;
 IF op='schRequestDecide' AND body->>'decision'='reject' AND COALESCE(body->>'reason','') NOT IN ('patient_request','provider_unavailable','schedule_conflict','other') THEN RETURN jsonb_build_object('error',422); END IF;
 claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
 IF claim.state='committed' THEN
   SELECT * INTO req FROM arama.booking_request WHERE id=target AND workspace_id=w.id;
   IF req.revision<>claim.result_revision THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
   RETURN arama.b605_request_view(req);
 END IF;
 -- Discover and lock eligibility before capacity guard, then request row. The
 -- existing appointment and new request both preserve the same guard ordering.
 IF op='schRequestDecide' AND body->>'decision'='approve' AND req.kind<>'cancel' THEN
   st=(body->'slot'->>'startsAt')::timestamptz;en=st+make_interval(mins=>(body->'slot'->>'durationMinutes')::int);
   IF st IS NULL OR en IS NULL OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(req.desired_windows) x WHERE (x->>'startsAt')::timestamptz<=st AND (x->>'endsAt')::timestamptz>=en) THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Outside requested window'; END IF;
   IF req.kind='new' THEN p=(body->>'practitionerId')::uuid;END IF;
   IF p IS NULL OR (req.kind<>'new' AND body?'practitionerId' AND (body->>'practitionerId')::uuid<>p) THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid provider'; END IF;
   SELECT * INTO si FROM arama.site WHERE id=req.site_id AND workspace_id=w.id AND state='active' FOR SHARE;
   SELECT * INTO svc FROM arama.service_offering WHERE id=req.service_id AND workspace_id=w.id AND active FOR SHARE;
   IF si.id IS NULL OR svc.id IS NULL OR NOT arama.b604_provider(w.id,si.id,svc.id,p,st,en) THEN RAISE EXCEPTION USING ERRCODE='AR404',MESSAGE='Unavailable'; END IF;
 END IF;
 IF ap.id IS NOT NULL THEN PERFORM arama.b604_guard(ap.practitioner_id,ap.subject_id);SELECT * INTO ap FROM arama.appointment WHERE id=ap.id FOR UPDATE;
 ELSIF p IS NOT NULL THEN SELECT * INTO rec FROM arama.patient_record WHERE id=req.record_id AND workspace_id=w.id AND state='active' FOR SHARE;IF rec.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='AR404',MESSAGE='Unavailable'; END IF;PERFORM arama.b604_guard(p,rec.subject_id);END IF;
 SELECT * INTO req FROM arama.booking_request WHERE id=target AND workspace_id=w.id FOR UPDATE;
 IF req.revision::text IS DISTINCT FROM body->>'revision' THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale'; END IF;
 IF req.state<>'pending' THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
 IF req.expires_at<=statement_timestamp() OR (ap.id IS NOT NULL AND (ap.revision<>req.base_revision OR ap.state NOT IN ('scheduled','confirmed') OR ap.starts_at<=statement_timestamp() OR EXISTS(SELECT 1 FROM arama.attendance_event WHERE appointment_id=ap.id))) THEN next_state='expired';why='appointment_changed_or_elapsed';
 ELSIF op='schRequestWithdraw' THEN next_state='withdrawn';why='initiator_withdrawn';
 ELSIF body->>'decision'='reject' THEN next_state='rejected';why=body->>'reason';
 ELSIF NOT arama.b605_request_authority(req.initiator_id,req.initiator_context_id,req.record_id,req.site_id,'booking_request.create',CASE WHEN req.kind='new' THEN NULL ELSE p END) THEN next_state='expired';why='authority_revoked';
 ELSE
   IF req.kind='new' THEN
     IF NOT EXISTS(SELECT 1 FROM arama.site_booking_request_policy WHERE site_id=req.site_id AND workspace_id=w.id AND allow_new_requests) THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Policy unavailable'; END IF;
     command_body=jsonb_build_object('key',body->>'key','siteId',req.site_id,'recordId',req.record_id,'serviceId',req.service_id,'practitionerId',p,'slot',body->'slot');
     answer=arama.b604_schedule('schBook',access_hash,ctx.id,command_body,correlation);
   ELSE
     command_body=jsonb_build_object('id',ap.id,'key',body->>'key','revision',ap.revision::text,'scope','one','requestRevision',req.revision::text);
     IF req.kind='reschedule' THEN command_body=command_body||jsonb_build_object('slot',body->'slot'); ELSE command_body=command_body||jsonb_build_object('reason','patient_request'); END IF;
     answer=arama.b605_change(CASE WHEN req.kind='cancel' THEN 'schCancel' ELSE 'schReschedule' END,access_hash,ctx.id,command_body,correlation,req.id);
   END IF;
   IF answer?'error' THEN RAISE EXCEPTION USING ERRCODE=CASE (answer->>'error')::int WHEN 404 THEN 'AR404' WHEN 422 THEN 'AR422' ELSE 'AR409' END,MESSAGE='Request unavailable'; END IF;
   akey=(answer->'items'->0->>'id')::uuid;result_revision=(answer->'items'->0->>'revision')::bigint;
   IF akey IS NULL THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
   next_state='approved';why='accepted';
 END IF;
 UPDATE arama.booking_request SET state=next_state,revision=revision+1 WHERE id=req.id RETURNING * INTO req;
 INSERT INTO arama.booking_decision(workspace_id,request_id,result_appointment_id,actor_account_id,actor_context_id,decision,reason,result_revision) VALUES(w.id,req.id,akey,sess.account_id,ctx.id,next_state,why,result_revision);
 PERFORM arama.b603_commit(claim.id,req.id,req.revision);PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'booking_request.'||next_state,req.id,correlation);
 RETURN arama.b605_request_view(req);
END $$;
-- Read model: arrival is an event, separate from clinical status. No encounter or case IDs in agenda.
SET LOCAL ROLE arama_iam_owner;
CREATE OR REPLACE FUNCTION arama.b604_view(a arama.appointment) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_strip_nulls(jsonb_build_object('id',a.id,'site',arama.b603_site_view(si),'practitioner',jsonb_build_object('id',p.id,'displayName',pe.display_name,'profession',p.profession,'specialties',p.specialties,'revision',p.revision::text),
 'service',jsonb_build_object('id',a.service_id,'name',a.service_name_snapshot,'modality',a.modality,'durationsMinutes',jsonb_build_array((extract(epoch FROM a.ends_at-a.starts_at)/60)::int)),
 'recordId',a.record_id,'patientDisplayName',r.display_name,'startsAt',a.starts_at,'endsAt',a.ends_at,'timezone',a.timezone,'localDate',a.local_date,'state',a.state,'revision',a.revision::text,'seriesId',a.series_id,'seriesRevision',bs.revision::text,
 'arrivalAt',(SELECT effective_at FROM arama.attendance_event ev WHERE ev.appointment_id=a.id ORDER BY ev.created_at DESC,ev.id DESC LIMIT 1)))
 FROM arama.site si,arama.practitioner_profile p,arama.person pe,arama.patient_record r LEFT JOIN arama.booking_series bs ON bs.id=a.series_id
 WHERE si.id=a.site_id AND p.id=a.practitioner_id AND pe.id=p.person_id AND pe.id IS NOT NULL AND r.id=a.record_id
$$;
SET LOCAL ROLE arama_migration_owner;
CREATE FUNCTION b605_clinical(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session; ctx arama.actor_context; w arama.workspace; ap arama.appointment; cc arama.care_case; enc arama.clinical_encounter; claim arama.operation_record; case_key uuid; old_state text; action_key text; moment timestamptz; arrival timestamptz;
BEGIN
 sess=arama.b603_authenticated(access_hash);IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401); END IF;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=context_key AND account_id=sess.account_id AND revoked_at IS NULL FOR SHARE;
 SELECT * INTO w FROM arama.workspace WHERE id=ctx.workspace_id AND state='active';
 SELECT * INTO ap FROM arama.appointment WHERE id=(body->>'id')::uuid AND workspace_id=w.id;
 IF ctx.id IS NULL OR ap.id IS NULL THEN RETURN jsonb_build_object('error',404); END IF;
 action_key=CASE op WHEN 'schArrival' THEN 'appointment.arrival.record' WHEN 'schClinicalStart' THEN 'appointment.clinical.start' WHEN 'schClinicalComplete' THEN 'appointment.clinical.complete' END;
 IF action_key IS NULL THEN RETURN jsonb_build_object('error',404); END IF;
 IF op='schArrival' THEN
   IF w.kind<>'clinic' OR ap.modality<>'in_person' OR NOT arama.b603_staff(sess.account_id,ctx.id,action_key,w.id,ap.site_id,ARRAY['R','M']) THEN RETURN jsonb_build_object('error',404); END IF;
 ELSE
   IF NOT arama.b603_staff(sess.account_id,ctx.id,action_key,w.id,ap.site_id,ARRAY['T']) OR NOT EXISTS(SELECT 1 FROM arama.practitioner_profile pp JOIN arama.account a ON a.person_id=pp.person_id WHERE pp.id=ap.practitioner_id AND a.id=sess.account_id AND pp.professional_state='verified') THEN RETURN jsonb_build_object('error',404); END IF;
   case_key=CASE WHEN op='schClinicalStart' THEN (body->>'caseId')::uuid ELSE ap.case_id END;
   SELECT * INTO cc FROM arama.care_case WHERE id=case_key AND workspace_id=w.id AND record_id=ap.record_id AND state='active' FOR SHARE;
   IF cc.id IS NULL OR (ap.case_id IS NOT NULL AND ap.case_id<>cc.id) OR NOT arama.b603_staff(sess.account_id,ctx.id,'care.case.clinical.read',w.id,ap.site_id,ARRAY['T']) THEN RETURN jsonb_build_object('error',404); END IF;
   PERFORM 1 FROM arama.care_team_assignment t WHERE t.case_id=cc.id AND t.workspace_id=w.id AND t.membership_id=ctx.membership_id AND t.practitioner_id=ap.practitioner_id AND 'care.case.clinical.read'=ANY(t.actions) AND t.revoked_at IS NULL AND t.valid_from<=statement_timestamp() AND (t.valid_until IS NULL OR t.valid_until>statement_timestamp()) FOR SHARE;
   IF NOT FOUND THEN RETURN jsonb_build_object('error',404); END IF;
   IF op='schClinicalStart' AND NOT arama.b604_provider(w.id,ap.site_id,ap.service_id,ap.practitioner_id,ap.starts_at,ap.ends_at) THEN RETURN jsonb_build_object('error',404); END IF;
 END IF;
 claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
 PERFORM arama.b604_guard(ap.practitioner_id,ap.subject_id);
 SELECT * INTO ap FROM arama.appointment WHERE id=ap.id FOR UPDATE;
 IF claim.state='committed' THEN IF ap.revision<>claim.result_revision THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;RETURN arama.b604_view(ap); END IF;
 IF ap.revision::text IS DISTINCT FROM body->>'revision' THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale'; END IF;
 moment=statement_timestamp();old_state=ap.state;
 IF op='schArrival' THEN
   arrival=COALESCE((body->>'occurredAt')::timestamptz,moment);
   -- Conservative local policy: arrival within the booked interval, no future timestamp or early grace.
   IF ap.state NOT IN ('scheduled','confirmed') OR arrival<ap.starts_at OR arrival>=ap.ends_at OR arrival>moment OR moment>=ap.ends_at OR EXISTS(SELECT 1 FROM arama.attendance_event WHERE appointment_id=ap.id) THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
   INSERT INTO arama.attendance_event(workspace_id,appointment_id,actor_account_id,actor_context_id,kind,effective_at) VALUES(w.id,ap.id,sess.account_id,ctx.id,'arrived',arrival);
   UPDATE arama.appointment SET revision=revision+1 WHERE id=ap.id RETURNING * INTO ap;
 ELSIF op='schClinicalStart' THEN
   IF ap.state NOT IN ('scheduled','confirmed') OR moment<ap.starts_at OR moment>=ap.ends_at OR body?'exceptionReason' OR (ap.case_id IS NOT NULL AND ap.case_id<>cc.id) OR (w.kind='clinic' AND ap.modality='in_person' AND NOT EXISTS(SELECT 1 FROM arama.attendance_event WHERE appointment_id=ap.id AND kind='arrived')) THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
   IF EXISTS(SELECT 1 FROM arama.clinical_encounter e JOIN arama.appointment a ON a.id=e.appointment_id WHERE e.state='in_progress' AND (e.practitioner_id=ap.practitioner_id OR a.subject_id=ap.subject_id)) THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
   UPDATE arama.appointment SET case_id=cc.id,state='in_progress',revision=revision+1 WHERE id=ap.id RETURNING * INTO ap;
   INSERT INTO arama.clinical_encounter(workspace_id,appointment_id,case_id,practitioner_id,state,started_at) VALUES(w.id,ap.id,cc.id,ap.practitioner_id,'in_progress',moment);
 ELSE
   SELECT * INTO enc FROM arama.clinical_encounter WHERE appointment_id=ap.id AND workspace_id=w.id AND practitioner_id=ap.practitioner_id AND case_id=cc.id FOR UPDATE;
   IF ap.state<>'in_progress' OR enc.id IS NULL OR enc.state<>'in_progress' OR moment<enc.started_at THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
   UPDATE arama.clinical_encounter SET state='completed',completed_at=moment,revision=revision+1 WHERE id=enc.id;
   UPDATE arama.appointment SET state='completed',revision=revision+1 WHERE id=ap.id RETURNING * INTO ap;
   DELETE FROM arama.occupancy WHERE appointment_id=ap.id;
 END IF;
 IF op<>'schArrival' THEN INSERT INTO arama.appointment_event(workspace_id,appointment_id,actor_account_id,actor_context_id,previous_state,next_state,revision) VALUES(w.id,ap.id,sess.account_id,ctx.id,old_state,ap.state,ap.revision); END IF;
 PERFORM arama.b605_expire_pending(ARRAY[ap.id],NULL,sess.account_id,ctx.id,correlation);
 PERFORM arama.b603_commit(claim.id,ap.id,ap.revision);PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,action_key,ap.id,correlation);
 RETURN arama.b604_view(ap);
END $$;
CREATE FUNCTION b605_schedule(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session;ctx arama.actor_context;ap arama.appointment;rec arama.patient_record;si arama.site;svc arama.service_offering; result jsonb:='[]'; old_rev bigint; start_day date;end_day date;lim int;cursor_key uuid;p uuid;rid uuid;wall timestamp;st timestamptz;en timestamptz;dur int;
BEGIN
 IF op IN ('schRequestCreate','schRequestList','schRequestGet','schRequestDecide','schRequestWithdraw') THEN RETURN arama.b605_requests(op,access_hash,context_key,body,correlation); END IF;
 IF op IN ('schCancel','schReschedule') THEN RETURN arama.b605_change(op,access_hash,context_key,body,correlation); END IF;
 IF op IN ('schArrival','schClinicalStart','schClinicalComplete') THEN RETURN arama.b605_clinical(op,access_hash,context_key,body,correlation); END IF;
 sess=arama.b603_authenticated(access_hash);IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401); END IF;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=context_key AND account_id=sess.account_id AND revoked_at IS NULL FOR SHARE;
 IF ctx.id IS NULL THEN RETURN jsonb_build_object('error',404); END IF;
 IF op IN ('schAgenda','schPreview') AND ctx.role IN ('P','G') THEN
   rid=ctx.record_id;p=(body->>'practitionerId')::uuid;
   IF body?'recordId' AND (body->>'recordId')::uuid IS DISTINCT FROM rid THEN RETURN jsonb_build_object('error',404); END IF;
   IF NOT arama.b605_patient_allowed(sess.account_id,ctx.id,rid,CASE WHEN op='schAgenda' THEN 'schedule.agenda.read' ELSE 'schedule.availability.preview' END) THEN RETURN jsonb_build_object('error',404); END IF;
   start_day=(body->>'from')::date;end_day=(body->>'to')::date;
   IF start_day IS NULL OR end_day IS NULL OR end_day<start_day OR end_day-start_day>(CASE WHEN op='schAgenda' THEN 31 ELSE 14 END) THEN RETURN jsonb_build_object('error',422); END IF;
   IF op='schAgenda' THEN
     lim=LEAST(100,GREATEST(1,COALESCE((body->>'limit')::int,30)));cursor_key=(body->>'cursor')::uuid;
     SELECT COALESCE(jsonb_agg(item ORDER BY id),'[]') INTO result FROM (SELECT a.id,arama.b604_view(a)-'patientDisplayName' item FROM arama.appointment a WHERE a.workspace_id=ctx.workspace_id AND a.record_id=rid AND EXISTS(SELECT 1 FROM arama.patient_site_access ps JOIN arama.site visible_site ON visible_site.id=ps.site_id AND visible_site.workspace_id=ps.workspace_id WHERE ps.record_id=rid AND ps.site_id=a.site_id AND visible_site.state='active' AND ps.revoked_at IS NULL AND ps.valid_from<=statement_timestamp() AND (ps.valid_until IS NULL OR ps.valid_until>statement_timestamp())) AND a.local_date BETWEEN start_day AND end_day AND (ctx.site_id IS NULL OR a.site_id=ctx.site_id) AND (NOT body?'siteId' OR a.site_id=(body->>'siteId')::uuid) AND (p IS NULL OR a.practitioner_id=p) AND (cursor_key IS NULL OR a.id>cursor_key) ORDER BY a.id LIMIT lim+1) q;
     RETURN arama.b603_page(result,lim);
   END IF;
   SELECT * INTO si FROM arama.site WHERE id=(body->>'siteId')::uuid AND workspace_id=ctx.workspace_id AND state='active' FOR SHARE;
   IF si.id IS NULL OR (ctx.site_id IS NOT NULL AND ctx.site_id<>si.id) OR NOT EXISTS(SELECT 1 FROM arama.patient_site_access WHERE record_id=rid AND site_id=si.id AND revoked_at IS NULL AND valid_from<=statement_timestamp() AND (valid_until IS NULL OR valid_until>statement_timestamp())) THEN RETURN jsonb_build_object('error',404); END IF;
   SELECT * INTO rec FROM arama.patient_record WHERE id=rid;
   SELECT s.* INTO svc FROM arama.service_offering s JOIN arama.site_service ss ON ss.service_id=s.id AND ss.workspace_id=s.workspace_id WHERE s.id=(body->>'serviceId')::uuid AND s.workspace_id=ctx.workspace_id AND ss.site_id=si.id AND s.active FOR SHARE OF s;
   dur=(body->>'durationMinutes')::int;
   IF svc.id IS NULL OR dur IS NULL OR NOT dur=ANY(svc.duration_minutes) OR (svc.modality='in_person' AND si.location_type<>'physical') OR p IS NULL THEN RETURN jsonb_build_object('error',404); END IF;
   -- Only a permitted new-request site or an existing appointment in this service/provider allows preview.
   IF NOT EXISTS(SELECT 1 FROM arama.site_booking_request_policy WHERE site_id=si.id AND allow_new_requests) AND NOT EXISTS(SELECT 1 FROM arama.appointment a WHERE a.record_id=rid AND a.site_id=si.id AND a.service_id=svc.id AND a.practitioner_id=p AND a.state IN ('scheduled','confirmed') AND a.starts_at>=statement_timestamp()) THEN RETURN jsonb_build_object('error',404); END IF;
   IF NOT arama.b604_provider(ctx.workspace_id,si.id,svc.id,p,statement_timestamp(),statement_timestamp()) THEN RETURN jsonb_build_object('error',404); END IF;
   FOR wall IN SELECT generate_series(start_day::timestamp,end_day::timestamp+interval '23 hours 45 minutes',interval '15 minutes') LOOP
     st=arama.b604_instant(wall,si.timezone);en=st+make_interval(mins=>dur);
     IF st IS NOT NULL AND arama.b604_provider(ctx.workspace_id,si.id,svc.id,p,st,en) AND arama.b604_available(si.id,p,rec.subject_id,st,en,si.timezone,svc.modality) THEN result=result||jsonb_build_array(jsonb_build_object('startsAt',st,'endsAt',en));EXIT WHEN jsonb_array_length(result)>=100;END IF;
   END LOOP;
   RETURN jsonb_build_object('windows',result,'advisory',true);
 END IF;
 IF op='schConfirm' THEN
   SELECT revision INTO old_rev FROM arama.appointment WHERE id=(body->>'id')::uuid AND workspace_id=ctx.workspace_id;
   result=arama.b604_schedule(op,access_hash,context_key,body,correlation);
   IF NOT result?'error' AND (result->>'revision')::bigint>old_rev THEN PERFORM arama.b605_expire_pending(ARRAY[(result->>'id')::uuid],NULL,sess.account_id,ctx.id,correlation); END IF;
   RETURN result;
 END IF;
 RETURN arama.b604_schedule(op,access_hash,context_key,body,correlation);
END $$;
-- All helper routines are internal; the two reviewed entrypoints are the sole new grants.
GRANT EXECUTE ON FUNCTION b605_schedule(text,bytea,uuid,jsonb,uuid),b605_grant(text,bytea,uuid,jsonb,uuid) TO arama_api_tenant;
DO $$ DECLARE f record; BEGIN
 FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='arama' AND p.proname LIKE 'b605_%' LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',f.sig);
  EXECUTE format('ALTER FUNCTION %s OWNER TO arama_iam_owner',f.sig);
 END LOOP;
END $$;
SET LOCAL ROLE arama_iam_owner;
REVOKE EXECUTE ON FUNCTION arama.b604_schedule(text,bytea,uuid,jsonb,uuid) FROM arama_api_tenant;
SET LOCAL ROLE arama_migration_owner;
REVOKE CREATE ON SCHEMA arama FROM arama_iam_owner;
INSERT INTO arama_meta.schema_health(stage) VALUES ('B06-04b');
