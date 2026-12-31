-- B08-06a4: finish existing obligations without activating an archived record.
SET LOCAL search_path=arama,pg_catalog;
GRANT CREATE ON SCHEMA arama TO arama_iam_owner;
SET LOCAL ROLE arama_iam_owner;


CREATE OR REPLACE FUNCTION arama.b618_archived_allowed(a uuid,c uuid,r uuid,act text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
BEGIN
 IF act NOT IN ('patient.identity.read','schedule.agenda.read','booking_request.read','booking_request.withdraw','plan.published.read') THEN RETURN false;END IF;
 PERFORM 1 FROM arama.actor_context ctx JOIN arama.patient_record pr ON pr.id=ctx.record_id AND pr.workspace_id=ctx.workspace_id
 JOIN arama.workspace w ON w.id=pr.workspace_id AND w.state='active'
 JOIN arama.account ac ON ac.id=ctx.account_id AND ac.state='active'
 JOIN arama.person pe ON pe.id=ac.person_id AND pe.identity_state='verified'
 JOIN arama.patient_subject ps ON ps.id=pr.subject_id
 JOIN arama.patient_access_grant g ON g.id=ctx.patient_grant_id AND g.subject_id=pr.subject_id AND g.account_id=a
 JOIN arama.patient_grant_scope sc ON sc.grant_id=g.id AND sc.workspace_id=pr.workspace_id AND sc.record_id=pr.id AND sc.subject_id=pr.subject_id
 WHERE ctx.id=c AND ctx.account_id=a AND ctx.revoked_at IS NULL AND ctx.role IN ('P','G')
 AND pr.id=r AND pr.state='archived' AND g.kind=CASE ctx.role WHEN 'P' THEN 'self' ELSE 'caregiver' END
 AND (ctx.role='G' OR (ps.identity_state='verified' AND ps.person_id=ac.person_id))
 AND g.revoked_at IS NULL AND g.valid_from<=statement_timestamp() AND (g.valid_until IS NULL OR g.valid_until>statement_timestamp())
 AND sc.action_id=act
 AND EXISTS(SELECT 1 FROM arama.patient_site_access sa JOIN arama.site si ON si.id=sa.site_id AND si.workspace_id=pr.workspace_id AND si.state='active'
  WHERE sa.record_id=pr.id AND sa.workspace_id=pr.workspace_id AND (ctx.site_id IS NULL OR ctx.site_id=sa.site_id)
  AND sa.revoked_at IS NULL AND sa.valid_from<=statement_timestamp() AND (sa.valid_until IS NULL OR sa.valid_until>statement_timestamp()))
 LIMIT 1 FOR SHARE OF ctx,pr,w,ac,pe,g,sc;
 RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION arama.b605_request_authority(a uuid,c uuid,r uuid,si uuid,act text,practitioner uuid DEFAULT NULL) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE ctx arama.actor_context; rec arama.patient_record;
BEGIN
 SELECT * INTO ctx FROM arama.actor_context WHERE id=c AND account_id=a AND revoked_at IS NULL FOR SHARE;
 SELECT * INTO rec FROM arama.patient_record WHERE id=r AND workspace_id=ctx.workspace_id AND state IN ('active','archived') FOR SHARE;
 IF ctx.id IS NULL OR rec.id IS NULL OR (ctx.site_id IS NOT NULL AND ctx.site_id<>si) OR NOT EXISTS(SELECT 1 FROM arama.site WHERE id=si AND workspace_id=rec.workspace_id AND state='active') OR NOT EXISTS(SELECT 1 FROM arama.patient_site_access WHERE record_id=r AND site_id=si AND revoked_at IS NULL AND valid_from<=statement_timestamp() AND (valid_until IS NULL OR valid_until>statement_timestamp())) THEN RETURN false; END IF;
 IF rec.state='archived' AND act NOT IN ('booking_request.read','booking_request.withdraw','booking_request.decide') THEN RETURN false;END IF;
 IF ctx.role IN ('P','G') THEN
   IF rec.state='archived' THEN RETURN act IN ('booking_request.read','booking_request.withdraw')
      AND arama.b618_archived_allowed(a,c,r,'patient.identity.read')
      AND arama.b618_archived_allowed(a,c,r,act);END IF;
   RETURN arama.b605_patient_allowed(a,c,r,act);
 END IF;
 IF ctx.role='T' AND practitioner IS NOT NULL AND NOT EXISTS(SELECT 1 FROM arama.practitioner_profile pp JOIN arama.account ac ON ac.person_id=pp.person_id WHERE pp.id=practitioner AND ac.id=a AND pp.professional_state='verified') THEN RETURN false; END IF;
 IF ctx.role='T' AND NOT arama.b603_record_allowed(a,c,r,'patient.identity.read') THEN RETURN false; END IF;
 RETURN arama.b603_staff(a,c,act,rec.workspace_id,si,CASE WHEN act IN ('booking_request.create','booking_request.withdraw') THEN ARRAY['T','R'] ELSE ARRAY['T','R','M'] END);
END $$;

CREATE OR REPLACE FUNCTION arama.b605_requests(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session; ctx arama.actor_context; req arama.booking_request; ap arama.appointment; svc arama.service_offering; rec arama.patient_record; si arama.site; claim arama.operation_record; w arama.workspace; item jsonb; items jsonb:='[]'; windows jsonb; answer jsonb; command_body jsonb; akey uuid; rkey uuid; skey uuid; p uuid; service_key uuid; target uuid; cursor_key uuid; action_key text; kind text; why text; next_state text; st timestamptz; en timestamptz; expiry timestamptz; lim integer; result_revision bigint;
BEGIN
 sess=arama.b603_authenticated(access_hash);IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401); END IF;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=context_key AND account_id=sess.account_id AND revoked_at IS NULL FOR SHARE;
 SELECT * INTO w FROM arama.workspace WHERE id=ctx.workspace_id AND state='active';
 IF ctx.id IS NULL OR w.id IS NULL OR ctx.role NOT IN ('P','G','T','R','M') THEN RETURN jsonb_build_object('error',404); END IF;
 target=(body->>'id')::uuid;cursor_key=(body->>'cursor')::uuid;lim=LEAST(100,GREATEST(1,COALESCE((body->>'limit')::int,30)));
 IF op IN ('schRequestList','schRequestGet') THEN
   IF ctx.role IN ('P','G') AND NOT (arama.b605_patient_allowed(sess.account_id,ctx.id,ctx.record_id,'booking_request.read') OR arama.b618_archived_allowed(sess.account_id,ctx.id,ctx.record_id,'booking_request.read')) THEN RETURN jsonb_build_object('error',404); END IF;
   IF ctx.role IN ('T','R','M') AND NOT arama.b603_staff(sess.account_id,ctx.id,'booking_request.read',w.id,(body->>'siteId')::uuid,ARRAY['T','R','M']) THEN RETURN jsonb_build_object('error',404); END IF;
   FOR req IN SELECT * FROM arama.booking_request br WHERE br.workspace_id=w.id AND (target IS NULL OR br.id=target) AND (cursor_key IS NULL OR br.id>cursor_key) AND (NOT body?'siteId' OR br.site_id=(body->>'siteId')::uuid) AND (NOT body?'state' OR br.state=body->>'state') AND (ctx.role NOT IN ('P','G') OR (br.record_id=ctx.record_id AND br.initiator_id=sess.account_id AND (br.initiator_context_id=ctx.id OR EXISTS(SELECT 1 FROM arama.patient_record rr WHERE rr.id=br.record_id AND rr.state='active')))) ORDER BY br.id LOOP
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
   -- Deterministic expiry of an obsolete unique pending request, within exact
   -- already-authorized record/site. No details of another initiator returned.
   FOR req IN SELECT * FROM arama.booking_request br WHERE br.workspace_id=w.id AND br.site_id=skey AND br.record_id=rkey AND br.state='pending' AND br.expires_at<=statement_timestamp() AND ((body->>'kind'='new' AND br.kind='new' AND br.service_id=service_key) OR (body->>'kind'<>'new' AND br.appointment_id=akey)) ORDER BY br.id FOR UPDATE LOOP
     PERFORM arama.b606_expire_due(req,sess.account_id,ctx.id,correlation);
   END LOOP;
   INSERT INTO arama.booking_request(workspace_id,site_id,record_id,service_id,appointment_id,initiator_id,initiator_context_id,kind,state,desired_windows,base_revision,reason,expires_at) VALUES(w.id,skey,rkey,service_key,akey,sess.account_id,ctx.id,kind,'pending',windows,ap.revision,why,expiry) RETURNING * INTO req;
   PERFORM arama.b603_commit(claim.id,req.id,req.revision);PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'booking_request.create',req.id,correlation);RETURN arama.b605_request_view(req);
 END IF;
 IF op NOT IN ('schRequestDecide','schRequestWithdraw') THEN RETURN jsonb_build_object('error',404); END IF;
 SELECT * INTO req FROM arama.booking_request WHERE id=target AND workspace_id=w.id;
 IF req.id IS NULL THEN RETURN jsonb_build_object('error',404); END IF;
 IF req.appointment_id IS NOT NULL THEN SELECT * INTO ap FROM arama.appointment WHERE id=req.appointment_id; p=ap.practitioner_id; END IF;
 action_key=CASE WHEN op='schRequestDecide' THEN 'booking_request.decide' ELSE 'booking_request.withdraw' END;
 IF (op='schRequestDecide' AND ctx.role NOT IN ('T','R','M')) OR (op='schRequestWithdraw' AND req.initiator_id<>sess.account_id) OR NOT arama.b605_request_authority(sess.account_id,ctx.id,req.record_id,req.site_id,action_key,p) THEN RETURN jsonb_build_object('error',404); END IF;
 -- The authority predicate has pinned record state in this transaction.
 SELECT * INTO rec FROM arama.patient_record WHERE id=req.record_id AND workspace_id=w.id FOR SHARE;
 IF rec.state='archived' THEN
   IF op='schRequestDecide' AND body->>'decision' IS DISTINCT FROM 'reject' THEN RETURN jsonb_build_object('error',409);END IF;
   IF op='schRequestWithdraw' AND (req.initiator_context_id<>ctx.id OR NOT arama.b605_request_authority(sess.account_id,ctx.id,req.record_id,req.site_id,'booking_request.read',p)) THEN RETURN jsonb_build_object('error',404);END IF;
 END IF;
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
 IF op='schRequestDecide' AND body->>'decision'='approve' AND req.kind<>'cancel' AND req.expires_at>statement_timestamp() THEN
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

CREATE OR REPLACE FUNCTION arama.b605_request_view(r arama.booking_request) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_strip_nulls(jsonb_build_object('id',r.id,'recordId',r.record_id,'siteId',r.site_id,'serviceId',COALESCE(r.service_id,(SELECT service_id FROM arama.appointment WHERE id=r.appointment_id AND workspace_id=r.workspace_id)),'appointmentId',r.appointment_id,'state',r.state,'kind',r.kind,'desiredWindows',r.desired_windows,'reason',r.reason,'revision',r.revision::text,'expiresAt',r.expires_at,'isDue',r.state='pending' AND r.expires_at<=statement_timestamp(),'recordState',(SELECT CASE WHEN p.state='archived' THEN 'archived' END FROM arama.patient_record p WHERE p.id=r.record_id AND p.workspace_id=r.workspace_id),'resultAppointmentId',(SELECT result_appointment_id FROM arama.booking_decision WHERE request_id=r.id)))
$$;

CREATE OR REPLACE FUNCTION arama.b605_change(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid,request_key uuid DEFAULT NULL) RETURNS jsonb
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
   IF NOT EXISTS(SELECT 1 FROM arama.patient_record r WHERE r.id=ap.record_id AND r.workspace_id=ap.workspace_id AND r.state='active' FOR SHARE) THEN RETURN jsonb_build_object('error',404);END IF;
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
 -- A reviewed series must match the complete still-eligible set. Old clients
 -- and request decisions retain their existing behavior when no review is supplied.
 IF body?'reviewedIds' AND (op<>'schReschedule' OR scope_key='one'
   OR NOT arama.b603_staff(sess.account_id,ctx.id,'schedule.agenda.read',ap.workspace_id,ap.site_id,ARRAY['T','R','M'])
   OR cardinality(ids)<>jsonb_array_length(body->'reviewedIds')
   OR NOT ids <@ ARRAY(SELECT jsonb_array_elements_text(body->'reviewedIds')::uuid))
 THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Reviewed set changed';END IF;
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

CREATE OR REPLACE FUNCTION arama.b618_scoped(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session;ctx arama.actor_context;r arama.patient_record;member arama.membership;entry record;out jsonb;items jsonb:='[]';
 lim int:=LEAST(100,GREATEST(1,COALESCE((body->>'limit')::int,30)));cur uuid:=(body->>'cursor')::uuid;
 target uuid:=(body->>'id')::uuid;si uuid:=(body->>'siteId')::uuid;
 act text;given text;editable text[]:=ARRAY['schedule.agenda.read','schedule.availability.preview','schedule.shift.read','schedule.shift.change','appointment.confirm','booking_request.read','patient.record.archive_restore'];
 effective text[];target_roles text[];has_global boolean;can_change boolean; section text:=body->>'section'; history_cursor uuid:=(body->>'cursor')::uuid;
BEGIN
 sess=arama.b603_authenticated(access_hash);IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401);END IF;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=context_key AND account_id=sess.account_id AND revoked_at IS NULL FOR SHARE;
 IF ctx.id IS NULL THEN RETURN jsonb_build_object('error',404);END IF;
 IF op='onboardingQueue' THEN
   IF ctx.role<>'O' THEN RETURN jsonb_build_object('error',404);END IF;
   SELECT COALESCE(jsonb_agg(item ORDER BY id),'[]') INTO items FROM (
     SELECT q.id,jsonb_strip_nulls(jsonb_build_object('id',q.id,'kind',q.kind,'name',q.name,'state',q.state,
       'evidence',CASE WHEN e.id IS NOT NULL THEN jsonb_build_object('id',e.id,'decision',CASE WHEN e.allow THEN 'approve' ELSE 'reject' END,'expiresAt',e.expires_at) END)) item
     FROM arama.onboarding_request q
     LEFT JOIN LATERAL(SELECT sa.* FROM arama.synthetic_approval sa
       JOIN arama.account ac ON ac.id=q.account_id AND ac.state='active' JOIN arama.person pe ON pe.id=ac.person_id AND pe.identity_state='verified'
       WHERE sa.purpose='onboarding' AND sa.target_id=q.id AND sa.subject_id=q.account_id AND sa.reviewer_id=sess.account_id AND sa.expires_at>statement_timestamp()) e ON true
     WHERE q.state='pending' AND q.account_id<>sess.account_id AND (cur IS NULL OR q.id>cur)
     ORDER BY q.id LIMIT lim+1) q;
   RETURN arama.b603_page(items,lim);
 ELSIF op='membershipAuthority' THEN
   SELECT * INTO member FROM arama.membership WHERE id=target AND workspace_id=ctx.workspace_id AND state='active';
   IF si IS NULL OR ctx.role<>'M' OR ctx.site_id IS NOT NULL OR member.id IS NULL OR member.account_id=sess.account_id
     OR NOT arama.b603_staff(sess.account_id,ctx.id,'membership.grant_revoke',ctx.workspace_id,NULL,ARRAY['M'])
     OR NOT arama.b603_staff(sess.account_id,ctx.id,'membership.grant_revoke',ctx.workspace_id,si,ARRAY['M'])
     OR NOT EXISTS(SELECT 1 FROM arama.membership_scope sc WHERE sc.membership_id=member.id AND sc.workspace_id=ctx.workspace_id
       AND (sc.site_id IS NULL OR sc.site_id=si) AND sc.revoked_at IS NULL AND sc.valid_from<=statement_timestamp() AND (sc.valid_until IS NULL OR sc.valid_until>statement_timestamp()))
     OR EXISTS(SELECT 1 FROM arama.actor_context c WHERE c.membership_id=member.id AND c.role IN ('M','F') AND c.revoked_at IS NULL)
     THEN RETURN jsonb_build_object('error',404);END IF;
   SELECT ARRAY(SELECT DISTINCT c.role FROM arama.actor_context c WHERE c.membership_id=member.id AND c.account_id=member.account_id
       AND c.role IN ('T','R') AND c.revoked_at IS NULL AND (c.site_id IS NULL OR c.site_id=si) ORDER BY c.role) INTO target_roles;
   IF cardinality(target_roles)=0 THEN RETURN jsonb_build_object('error',404);END IF;
   SELECT ARRAY(SELECT DISTINCT g.action_id FROM arama.permission_grant g WHERE g.membership_id=member.id AND g.workspace_id=ctx.workspace_id
      AND (g.site_id IS NULL OR g.site_id=si) AND g.revoked_at IS NULL AND g.valid_from<=statement_timestamp() AND (g.valid_until IS NULL OR g.valid_until>statement_timestamp())
      AND EXISTS(SELECT 1 FROM arama.actor_context tc WHERE tc.membership_id=member.id AND tc.account_id=member.account_id
        AND arama.b603_staff(member.account_id,tc.id,g.action_id,ctx.workspace_id,si,ARRAY['T','R']))
      ORDER BY g.action_id LIMIT 100) INTO effective;
   FOREACH act IN ARRAY editable LOOP
     SELECT EXISTS(SELECT 1 FROM arama.permission_grant g WHERE g.membership_id=member.id AND g.site_id IS NULL AND g.action_id=act AND g.revoked_at IS NULL) INTO has_global;
     given=CASE WHEN NOT (act=ANY(effective)) THEN 'none' WHEN has_global THEN 'workspace' ELSE 'site' END;
     can_change=NOT has_global AND arama.b603_staff(sess.account_id,ctx.id,act,ctx.workspace_id,si,ARRAY['M']);
     items=items||jsonb_build_array(jsonb_build_object('actionId',act,'scope',given,'canGrant',can_change AND given='none','canRevoke',can_change AND given='site'));
   END LOOP;
   RETURN jsonb_build_object('id',member.id,'siteId',si,'revision',member.revision::text,'roles',target_roles,'effectiveActionIds',effective,'actions',items);
 ELSIF op='archivedHistory' THEN
   SELECT * INTO r FROM arama.patient_record WHERE id=target AND workspace_id=ctx.workspace_id AND state='archived';
   IF r.id IS NULL OR NOT arama.b618_archived_allowed(sess.account_id,ctx.id,r.id,'patient.identity.read') THEN RETURN jsonb_build_object('error',404);END IF;
   IF (section IS NULL)<>(history_cursor IS NULL) OR (section IS NOT NULL AND section NOT IN ('appointments','requests','plans')) THEN RETURN jsonb_build_object('error',400);END IF;
   out=jsonb_build_object('record',arama.b603_record_view(r),'readOnly',true);
   IF (section IS NULL OR section='appointments') AND arama.b618_archived_allowed(sess.account_id,ctx.id,r.id,'schedule.agenda.read') THEN
     WITH visible AS (
       SELECT ap.id,ap.starts_at,jsonb_build_object('id',ap.id,'startsAt',ap.starts_at,'endsAt',ap.ends_at,
         'timezone',ap.timezone,'state',ap.state,'serviceName',ap.service_name_snapshot) item
       FROM arama.appointment ap WHERE ap.workspace_id=r.workspace_id AND ap.record_id=r.id AND arama.b618_archive_site(ctx,r.id,ap.site_id)
     ), ranked AS (
       SELECT *,row_number() OVER(ORDER BY starts_at DESC,id) pos FROM visible
     ), selected AS (
       SELECT * FROM ranked WHERE pos>COALESCE((SELECT pos FROM ranked WHERE id=history_cursor),0) ORDER BY pos LIMIT 20
     )
     SELECT CASE WHEN history_cursor IS NOT NULL AND NOT EXISTS(SELECT 1 FROM ranked WHERE id=history_cursor) THEN NULL
       ELSE jsonb_strip_nulls(jsonb_build_object('total',(SELECT count(*) FROM ranked),'items',COALESCE(jsonb_agg(item ORDER BY pos),'[]'),
       'nextCursor',CASE WHEN max(pos)<(SELECT count(*) FROM ranked) THEN (array_agg(id ORDER BY pos DESC))[1] END)) END
       INTO items FROM selected;
     IF items IS NULL THEN RETURN jsonb_build_object('error',404);END IF;
     out=out||jsonb_build_object('appointments',items);
   ELSIF section='appointments' THEN RETURN jsonb_build_object('error',404);END IF;
   -- Count only the patient's own existing obligations. No new checkout or caregiver finance.
   IF ctx.role='P' AND arama.b618_archived_allowed(sess.account_id,ctx.id,r.id,'schedule.agenda.read') THEN
     SELECT jsonb_build_object('unsettledCharges',count(*)::int) INTO items FROM arama.visit_charge v JOIN arama.appointment ap ON ap.id=v.appointment_id AND ap.workspace_id=v.workspace_id
       WHERE ap.workspace_id=r.workspace_id AND ap.record_id=r.id AND arama.b618_archive_site(ctx,r.id,v.site_id)
        AND (v.state='needs_policy' OR v.review_required OR (v.state='assessed' AND (arama.b609_charge_view(v)->>'balanceMinor')::numeric<>0));
     out=out||items;
   END IF;
   IF (section IS NULL OR section='requests') AND arama.b618_archived_allowed(sess.account_id,ctx.id,r.id,'booking_request.read') THEN
     WITH visible AS (
       SELECT q.id,q.created_at,jsonb_build_object('id',q.id,'kind',q.kind,'state',q.state,'createdAt',q.created_at,'revision',q.revision::text,
         'canWithdraw',q.state='pending' AND q.expires_at>statement_timestamp() AND arama.b618_archived_allowed(sess.account_id,ctx.id,r.id,'booking_request.withdraw')) item
       FROM arama.booking_request q WHERE q.workspace_id=r.workspace_id AND q.record_id=r.id AND q.initiator_id=sess.account_id
         AND q.initiator_context_id=ctx.id AND arama.b618_archive_site(ctx,r.id,q.site_id)
     ), ranked AS (
       SELECT *,row_number() OVER(ORDER BY created_at DESC,id) pos FROM visible
     ), selected AS (
       SELECT * FROM ranked WHERE pos>COALESCE((SELECT pos FROM ranked WHERE id=history_cursor),0) ORDER BY pos LIMIT 20
     )
     SELECT CASE WHEN history_cursor IS NOT NULL AND NOT EXISTS(SELECT 1 FROM ranked WHERE id=history_cursor) THEN NULL
       ELSE jsonb_strip_nulls(jsonb_build_object('total',(SELECT count(*) FROM ranked),'items',COALESCE(jsonb_agg(item ORDER BY pos),'[]'),
       'nextCursor',CASE WHEN max(pos)<(SELECT count(*) FROM ranked) THEN (array_agg(id ORDER BY pos DESC))[1] END)) END
       INTO items FROM selected;
     IF items IS NULL THEN RETURN jsonb_build_object('error',404);END IF;
     out=out||jsonb_build_object('requests',items);
   ELSIF section='requests' THEN RETURN jsonb_build_object('error',404);END IF;
   IF (section IS NULL OR section='plans') AND arama.b618_archived_allowed(sess.account_id,ctx.id,r.id,'plan.published.read') THEN
     WITH visible AS (
       SELECT p.id,rev.effective_from,jsonb_build_object('id',p.id,'title',rev.title_snapshot,'effectiveFrom',rev.effective_from,'effectiveTo',arama.b607_effective_to(rev),'state',rev.state) item
       FROM arama.treatment_plan p JOIN arama.care_case cc ON cc.id=p.case_id AND cc.workspace_id=p.workspace_id AND cc.state='active'
       CROSS JOIN LATERAL arama.b607_visible_revision(p.id) rev
       WHERE p.workspace_id=r.workspace_id AND cc.record_id=r.id AND rev.id IS NOT NULL
     ), ranked AS (
       SELECT *,row_number() OVER(ORDER BY effective_from DESC,id) pos FROM visible
     ), selected AS (
       SELECT * FROM ranked WHERE pos>COALESCE((SELECT pos FROM ranked WHERE id=history_cursor),0) ORDER BY pos LIMIT 20
     )
     SELECT CASE WHEN history_cursor IS NOT NULL AND NOT EXISTS(SELECT 1 FROM ranked WHERE id=history_cursor) THEN NULL
       ELSE jsonb_strip_nulls(jsonb_build_object('total',(SELECT count(*) FROM ranked),'items',COALESCE(jsonb_agg(item ORDER BY pos),'[]'),
       'nextCursor',CASE WHEN max(pos)<(SELECT count(*) FROM ranked) THEN (array_agg(id ORDER BY pos DESC))[1] END)) END
       INTO items FROM selected;
     IF items IS NULL THEN RETURN jsonb_build_object('error',404);END IF;
     out=out||jsonb_build_object('plans',items);
   ELSIF section='plans' THEN RETURN jsonb_build_object('error',404);END IF;
   RETURN out;
 END IF;
 RETURN jsonb_build_object('error',400);
END $$;

CREATE OR REPLACE FUNCTION arama.b613_recover_scoped(access_hash bytea,context_id uuid,body jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session;ctx arama.actor_context;k text:=body->>'commandKind';
BEGIN
 sess=arama.b603_authenticated(access_hash);IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401);END IF;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=context_id AND account_id=sess.account_id AND revoked_at IS NULL FOR SHARE;
 IF ctx.id IS NOT NULL AND ctx.role='O' THEN
   IF k IS DISTINCT FROM 'decideOnboarding' THEN RETURN jsonb_build_object('error',404);END IF;
   RETURN arama.b613_recover_core(sess.account_id,ctx.id::text,k,(body->>'clientKey')::uuid,ctx);
 END IF;
 IF ctx.id IS NOT NULL AND ctx.role IN ('P','G') AND k='schRequestWithdraw'
    AND arama.b618_archived_allowed(sess.account_id,ctx.id,ctx.record_id,'patient.identity.read')
    AND arama.b618_archived_allowed(sess.account_id,ctx.id,ctx.record_id,'booking_request.read')
    AND arama.b618_archived_allowed(sess.account_id,ctx.id,ctx.record_id,'booking_request.withdraw') THEN
   RETURN arama.b613_recover_core(sess.account_id,ctx.id::text,k,(body->>'clientKey')::uuid,ctx);
 END IF;
 IF ctx.id IS NULL OR NOT COALESCE(
   arama.b603_staff(sess.account_id,ctx.id,'workspace.read',ctx.workspace_id,ctx.site_id,ARRAY['T','R','M','F'])
   OR (ctx.role IN ('P','G') AND arama.b603_record_allowed(sess.account_id,ctx.id,ctx.record_id,'patient.identity.read')),false)
 THEN RETURN jsonb_build_object('error',404);END IF;
 -- Organization recovery cannot reserve another scope's key without current configuration authority.
 IF k IN ('updateWorkspace','createSite','updateSite') THEN
   IF NOT (ctx.role='M' OR (ctx.role='T' AND EXISTS(SELECT 1 FROM arama.workspace w WHERE w.id=ctx.workspace_id AND w.kind='private_practice' AND w.owner_account_id=sess.account_id AND w.state='active'))) THEN RETURN jsonb_build_object('error',404);END IF;
   IF k='updateSite' THEN
     IF NOT EXISTS(SELECT 1 FROM arama.site si WHERE si.workspace_id=ctx.workspace_id AND si.state='active' AND arama.b603_staff(sess.account_id,ctx.id,'workspace.configure',ctx.workspace_id,si.id,ARRAY['T','M'])) THEN RETURN jsonb_build_object('error',404);END IF;
   ELSE
     IF ctx.site_id IS NOT NULL OR NOT arama.b603_staff(sess.account_id,ctx.id,'workspace.configure',ctx.workspace_id,NULL,ARRAY['T','M'])
       OR NOT EXISTS(SELECT 1 FROM arama.membership_scope WHERE membership_id=ctx.membership_id AND site_id IS NULL AND revoked_at IS NULL AND valid_from<=statement_timestamp() AND (valid_until IS NULL OR valid_until>statement_timestamp()))
       OR NOT EXISTS(SELECT 1 FROM arama.permission_grant WHERE membership_id=ctx.membership_id AND site_id IS NULL AND action_id='workspace.configure' AND revoked_at IS NULL AND valid_from<=statement_timestamp() AND (valid_until IS NULL OR valid_until>statement_timestamp())) THEN RETURN jsonb_build_object('error',404);END IF;
   END IF;
 END IF;
 IF k='careGoalAssess' AND ctx.role<>'T' THEN RETURN jsonb_build_object('error',404);END IF;
 -- Only an existing workspace-wide manager context may recover permission changes.
 IF k='membershipPermissions' AND (ctx.role<>'M' OR ctx.site_id IS NOT NULL OR NOT arama.b603_staff(sess.account_id,ctx.id,'membership.grant_revoke',ctx.workspace_id,NULL,ARRAY['M'])) THEN RETURN jsonb_build_object('error',404);END IF;
 IF k IN ('inviteMembership','revokeMembership') AND ctx.role<>'M' THEN RETURN jsonb_build_object('error',404);END IF;
 IF k='recordLifecycleChange' AND ctx.role NOT IN ('T','R','M') THEN RETURN jsonb_build_object('error',404);END IF;
 IF k IN ('invitePatient','revokeInvitation','decideReview','verifyGrant','reviewerRevokeGrant') AND ctx.role NOT IN ('T','R','M') THEN RETURN jsonb_build_object('error',404);END IF;
 IF k='revokeMembership' AND (ctx.site_id IS NOT NULL OR NOT arama.b603_staff(sess.account_id,ctx.id,'membership.grant_revoke',ctx.workspace_id,NULL,ARRAY['M'])) THEN RETURN jsonb_build_object('error',404);END IF;
 IF k IN ('schBlockCreate','schBlockUpdate','schBlockRevoke') AND ctx.role<>'T' THEN RETURN jsonb_build_object('error',404);END IF;
 IF k IN ('comAssetCreate','comLinkCreate','comLinkRevoke') AND ctx.role NOT IN ('T','P','G') THEN RETURN jsonb_build_object('error',404);END IF;
 IF k IN ('updateProfile','careShareCreate','careShareRevoke') AND ctx.role<>'T' THEN RETURN jsonb_build_object('error',404);END IF;
 IF k IN ('createService','updateService','revokeProvider','assignProvider') AND ctx.role NOT IN ('M','T') THEN RETURN jsonb_build_object('error',404);END IF;
 IF k IS NULL OR k NOT IN (
   'updateWorkspace','createSite','updateSite','createRecord','updateRecord','recordLifecycleChange','createCase','schBook','schReschedule','schRequestDecide','schConfirm','schCancel','schArrival','schClinicalStart','schClinicalComplete','schRequestCreate','schRequestWithdraw','schShiftCreate','schShiftUpdate','membershipPermissions','schExceptionCreate','schExceptionUpdate','schExceptionRevoke','schBlockCreate','schBlockUpdate','schBlockRevoke','inviteMembership','revokeMembership','revokeInvitation','invitePatient','decideReview','verifyGrant','reviewerRevokeGrant','comAssetCreate','comLinkCreate','comLinkRevoke',
   'careExerciseCreate','careGoalCreate','careGoalUpdate','careGoalAssess','carePlanCreate','carePlanPatch','carePlanPublish','carePlanDiscard','carePlanEnd','carePlanRenew','careOutcomeReport','careOutcomeAmend','careNoteCreate','careNoteRevise','careShareCreate','careShareRevoke','updateProfile','createService','updateService','revokeProvider','assignProvider',
   'comConversationCreate','comMessageSend','comMessageRead','comNotificationRead','comPreferenceUpdate','comReminderCreate','comReminderUpdate','comFollowupCreate','comFollowupUpdate',
   'checkoutTermsSet','finPriceCreate','checkoutIntent','checkoutSimulate','checkoutRefund','finPayment','finCashClose','finChargeAdjust','finRefund','finCorrection'
 ) THEN RETURN jsonb_build_object('error',400);END IF;
 RETURN arama.b613_recover_core(sess.account_id,ctx.id::text,k,(body->>'clientKey')::uuid,ctx);
END $$;

CREATE OR REPLACE FUNCTION arama.b613_recover_self(access_hash bytea,body jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session;k text:=body->>'commandKind'; ctx arama.actor_context;
BEGIN
 sess=arama.b603_authenticated(access_hash);IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401);END IF;
 IF k IS NULL OR k NOT IN ('privatePractice','requestOnboarding','acceptInvitation','updateMe') THEN RETURN jsonb_build_object('error',400);END IF;
 RETURN arama.b613_recover_core(sess.account_id,'self',k,(body->>'clientKey')::uuid,ctx);
END $$;

CREATE OR REPLACE FUNCTION arama.b613_operation_allowed(a uuid,c arama.actor_context,o arama.operation_record) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE svc arama.service_offering; share arama.clinical_share_grant; ch arama.visit_charge; si uuid; ck uuid; asset arama.attachment; link arama.attachment_link; act text;
BEGIN
 -- The operation stores no branch/action payload. Require exact original actor/context,
 -- a current workspace-wide manager, and administrative authority at every current
 -- active site of the existing non-protected target before disclosing even its status.
 IF o.account_id IS DISTINCT FROM a OR o.context_key IS DISTINCT FROM c.id::text THEN RETURN false;END IF;
 IF o.command_kind IN ('updateWorkspace','createSite','updateSite') THEN
   IF o.command_kind='updateWorkspace' THEN
     IF o.result_resource_id IS DISTINCT FROM c.workspace_id THEN RETURN false;END IF;
   ELSE
     SELECT id INTO si FROM arama.site WHERE id=o.result_resource_id AND workspace_id=c.workspace_id AND state='active';
     IF si IS NULL THEN RETURN false;END IF;
   END IF;
   IF NOT (c.role='M' OR (c.role='T' AND EXISTS(SELECT 1 FROM arama.workspace w WHERE w.id=c.workspace_id AND w.kind='private_practice' AND w.owner_account_id=a AND w.state='active'))) THEN RETURN false;END IF;
   IF o.command_kind='updateSite' THEN RETURN arama.b603_staff(a,c.id,'workspace.configure',c.workspace_id,si,ARRAY['T','M']);END IF;
   RETURN c.site_id IS NULL AND arama.b603_staff(a,c.id,'workspace.configure',c.workspace_id,NULL,ARRAY['T','M'])
       AND EXISTS(SELECT 1 FROM arama.membership_scope WHERE membership_id=c.membership_id AND site_id IS NULL AND revoked_at IS NULL AND valid_from<=statement_timestamp() AND (valid_until IS NULL OR valid_until>statement_timestamp()))
       AND EXISTS(SELECT 1 FROM arama.permission_grant WHERE membership_id=c.membership_id AND site_id IS NULL AND action_id='workspace.configure' AND revoked_at IS NULL AND valid_from<=statement_timestamp() AND (valid_until IS NULL OR valid_until>statement_timestamp()));
 ELSIF o.command_kind IN ('careGoalCreate','careGoalUpdate','careGoalAssess') THEN
   -- Use qualified identifiers: clinical_goal.target collides with the legacy recovery variable.
   SELECT g.case_id INTO ck FROM arama.clinical_goal g WHERE g.id=o.result_resource_id AND g.workspace_id=c.workspace_id;
   RETURN ck IS NOT NULL AND arama.b607_case_allowed(a,c.id,ck,'clinical.goal.manage');
 ELSIF o.command_kind='decideOnboarding' THEN
   RETURN c.role='O' AND EXISTS(SELECT 1 FROM arama.onboarding_request r WHERE r.id=o.result_resource_id AND r.account_id<>a AND r.reviewer_id=a AND r.state IN ('approved','rejected'));
 ELSIF o.command_kind='recordLifecycleChange' THEN
   RETURN arama.b617_lifecycle_allowed(a,c,o.result_resource_id);
 ELSIF o.command_kind IN ('invitePatient','revokeInvitation') AND EXISTS(
   SELECT 1 FROM arama.invitation iv WHERE iv.id=o.result_resource_id AND iv.kind IN ('self_access','caregiver_access')) THEN
   RETURN EXISTS(SELECT 1 FROM arama.invitation iv JOIN arama.invitation_intent ii ON ii.invitation_id=iv.id
     WHERE iv.id=o.result_resource_id AND iv.workspace_id=c.workspace_id AND iv.issuer_id=a AND ii.issuer_context_id=c.id
       AND arama.b603_record_allowed(a,c.id,iv.record_id,'patient.access.invite'));
 ELSIF o.command_kind IN ('decideReview','verifyGrant','reviewerRevokeGrant') THEN
   RETURN EXISTS(SELECT 1 FROM arama.identity_link_review r JOIN arama.invitation iv ON iv.id=r.invitation_id
     JOIN arama.invitation_intent ii ON ii.invitation_id=iv.id
     WHERE (CASE WHEN o.command_kind='decideReview' THEN r.id ELSE r.grant_id END)=o.result_resource_id
       AND iv.workspace_id=c.workspace_id AND r.reviewer_id=a AND a NOT IN (iv.issuer_id,ii.accepted_account_id)
       AND (CASE WHEN o.command_kind='reviewerRevokeGrant' THEN arama.b603_record_allowed(a,c.id,iv.record_id,'patient.access.revoke')
         ELSE arama.b616_review_allowed(a,c,iv.record_id)
           AND arama.b603_record_allowed(iv.issuer_id,ii.issuer_context_id,iv.record_id,'patient.access.invite') END)
       AND (o.command_kind<>'verifyGrant' OR EXISTS(SELECT 1 FROM arama.patient_access_grant g WHERE g.id=r.grant_id AND g.revoked_at IS NULL AND g.valid_from<=statement_timestamp() AND g.valid_until>statement_timestamp())));
 ELSIF o.command_kind='updateProfile' THEN
   RETURN c.role='T' AND EXISTS(SELECT 1 FROM arama.practitioner_profile pp JOIN arama.account ac ON ac.person_id=pp.person_id
     WHERE pp.id=o.result_resource_id AND ac.id=a AND pp.professional_state='verified')
     AND arama.b603_staff(a,c.id,'practitioner.profile.update',c.workspace_id,c.site_id,ARRAY['T']);
 ELSIF o.command_kind IN ('createService','updateService','revokeProvider','assignProvider') THEN
   SELECT so.* INTO svc FROM arama.service_offering so WHERE so.workspace_id=c.workspace_id
     AND so.id=CASE WHEN o.command_kind IN ('revokeProvider','assignProvider') THEN (SELECT service_id FROM arama.service_provider_assignment WHERE id=o.result_resource_id AND workspace_id=c.workspace_id) ELSE o.result_resource_id END;
   SELECT site_id INTO si FROM arama.site_service WHERE service_id=svc.id AND workspace_id=c.workspace_id;
   RETURN svc.id IS NOT NULL AND si IS NOT NULL AND EXISTS(SELECT 1 FROM arama.site WHERE id=si AND workspace_id=c.workspace_id AND state='active')
     AND (c.role='M' OR (c.role='T' AND EXISTS(SELECT 1 FROM arama.workspace WHERE id=c.workspace_id AND kind='private_practice' AND state='active' AND owner_account_id=a)))
     AND arama.b603_staff(a,c.id,'service.manage',c.workspace_id,si,ARRAY['M','T'])
     AND (o.command_kind<>'assignProvider' OR EXISTS(SELECT 1 FROM arama.service_provider_assignment pa
       JOIN arama.membership m ON m.id=pa.membership_id AND m.workspace_id=pa.workspace_id
       JOIN arama.account ac ON ac.id=m.account_id JOIN arama.practitioner_profile pp ON pp.id=pa.practitioner_id AND pp.person_id=ac.person_id
       JOIN arama.actor_context tc ON tc.membership_id=m.id AND tc.account_id=m.account_id AND tc.role='T' AND tc.revoked_at IS NULL
       WHERE pa.id=o.result_resource_id AND pa.workspace_id=c.workspace_id AND pa.site_id=si AND pa.service_id=svc.id
         AND pa.revoked_at IS NULL AND (pa.valid_until IS NULL OR pa.valid_until>statement_timestamp()) AND pp.professional_state='verified'
         AND arama.b603_staff(m.account_id,tc.id,'workspace.read',c.workspace_id,si,ARRAY['T'])));
 ELSIF o.command_kind IN ('careShareCreate','careShareRevoke') THEN
   SELECT g.* INTO share FROM arama.clinical_share_grant g JOIN arama.note_revision nr ON nr.id=g.note_revision_id JOIN arama.clinical_note n ON n.id=nr.note_id
     WHERE g.id=o.result_resource_id AND g.workspace_id=c.workspace_id AND g.actor_account_id=a AND n.author_id=a AND n.case_id=g.case_id;
   RETURN share.id IS NOT NULL AND c.role='T'
     AND arama.b607_case_allowed(a,c.id,share.case_id,'clinical.share.manage') AND arama.b607_case_allowed(a,c.id,share.case_id,'clinical.note.read')
     AND (o.command_kind='careShareRevoke' OR (share.revoked_at IS NULL AND (share.valid_until IS NULL OR share.valid_until>statement_timestamp()) AND arama.b607_share_audience(share)));
 ELSIF o.command_kind IN ('inviteMembership','revokeInvitation') THEN
   RETURN c.role='M' AND EXISTS(SELECT 1 FROM arama.invitation iv JOIN arama.invitation_intent ii ON ii.invitation_id=iv.id
     WHERE iv.id=o.result_resource_id AND iv.workspace_id=c.workspace_id AND iv.kind='membership' AND iv.issuer_id=a AND ii.issuer_context_id=c.id
       AND arama.b603b_invitable(a,c.id,c.workspace_id,ii.site_ids,ii.action_ids,ii.staff_role));
 ELSIF o.command_kind='revokeMembership' THEN
   -- Whole revocation requires the same durable global scope and global grant as mutation.
   RETURN c.role='M' AND c.site_id IS NULL
     AND arama.b603_staff(a,c.id,'membership.grant_revoke',c.workspace_id,NULL,ARRAY['M'])
     AND EXISTS(SELECT 1 FROM arama.membership_scope sc WHERE sc.membership_id=c.membership_id AND sc.site_id IS NULL AND sc.revoked_at IS NULL AND sc.valid_from<=statement_timestamp() AND (sc.valid_until IS NULL OR sc.valid_until>statement_timestamp()))
     AND EXISTS(SELECT 1 FROM arama.permission_grant g WHERE g.membership_id=c.membership_id AND g.site_id IS NULL AND g.action_id='membership.grant_revoke' AND g.revoked_at IS NULL AND g.valid_from<=statement_timestamp() AND (g.valid_until IS NULL OR g.valid_until>statement_timestamp()))
     AND EXISTS(SELECT 1 FROM arama.membership m JOIN arama.workspace w ON w.id=m.workspace_id
       WHERE m.id=o.result_resource_id AND m.workspace_id=c.workspace_id AND w.kind='clinic' AND w.state='active' AND m.state='revoked'
         AND m.account_id<>a AND m.account_id<>w.owner_account_id
         AND EXISTS(SELECT 1 FROM arama.actor_context t WHERE t.membership_id=m.id AND t.role IN ('R','T'))
         AND NOT EXISTS(SELECT 1 FROM arama.actor_context t WHERE t.membership_id=m.id AND t.role NOT IN ('R','T')));
 ELSIF o.command_kind='comAssetCreate' THEN
   SELECT * INTO asset FROM arama.attachment WHERE id=o.result_resource_id AND uploader_id=a AND uploader_context_id=c.id AND intent_workspace_id=c.workspace_id;
   RETURN asset.id IS NOT NULL AND arama.b608_parent_allowed(a,c.id,asset.intent_kind,asset.intent_source_id,'attachment.upload_link');
 ELSIF o.command_kind IN ('comLinkCreate','comLinkRevoke') THEN
   SELECT * INTO link FROM arama.attachment_link WHERE id=o.result_resource_id AND workspace_id=c.workspace_id AND linked_by=a;
   SELECT * INTO asset FROM arama.attachment WHERE id=link.attachment_id AND uploader_id=a AND uploader_context_id=c.id AND intent_workspace_id=c.workspace_id;
   act=CASE WHEN o.command_kind='comLinkCreate' THEN 'attachment.upload_link' ELSE 'attachment.revoke_link' END;
   RETURN link.id IS NOT NULL AND asset.id IS NOT NULL AND arama.b608_parent_allowed(a,c.id,arama.b608_link_kind(link),arama.b608_link_parent(link),act);
 ELSIF o.command_kind='membershipPermissions' THEN
   RETURN c.role='M' AND c.site_id IS NULL AND
     arama.b603_staff(a,c.id,'membership.grant_revoke',c.workspace_id,NULL,ARRAY['M']) AND
     EXISTS (SELECT 1 FROM arama.membership m JOIN arama.workspace w ON w.id=m.workspace_id
       WHERE m.id=o.result_resource_id AND m.workspace_id=c.workspace_id AND w.kind='clinic' AND w.state='active'
         AND m.state='active' AND m.account_id<>a AND m.valid_from<=statement_timestamp() AND (m.valid_until IS NULL OR m.valid_until>statement_timestamp())
         AND EXISTS (SELECT 1 FROM arama.actor_context t WHERE t.membership_id=m.id AND t.role IN ('R','T') AND t.revoked_at IS NULL)
         AND NOT EXISTS (SELECT 1 FROM arama.actor_context t WHERE t.membership_id=m.id AND t.role IN ('M','F') AND t.revoked_at IS NULL)
         AND EXISTS (SELECT 1 FROM arama.membership_scope sc JOIN arama.site s ON s.workspace_id=sc.workspace_id AND (sc.site_id IS NULL OR sc.site_id=s.id)
           WHERE sc.membership_id=m.id AND sc.revoked_at IS NULL AND sc.valid_from<=statement_timestamp() AND (sc.valid_until IS NULL OR sc.valid_until>statement_timestamp()) AND s.state='active')
         AND NOT EXISTS (SELECT 1 FROM arama.membership_scope sc JOIN arama.site s ON s.workspace_id=sc.workspace_id AND (sc.site_id IS NULL OR sc.site_id=s.id)
           WHERE sc.membership_id=m.id AND sc.revoked_at IS NULL AND sc.valid_from<=statement_timestamp() AND (sc.valid_until IS NULL OR sc.valid_until>statement_timestamp()) AND s.state='active'
             AND NOT arama.b603_staff(a,c.id,'membership.grant_revoke',c.workspace_id,s.id,ARRAY['M'])));
 ELSIF o.command_kind='carePlanRenew' THEN
   SELECT case_id INTO ck FROM arama.treatment_plan WHERE id=o.result_resource_id AND workspace_id=c.workspace_id AND owner_id=a;
   RETURN ck IS NOT NULL AND arama.b610_operation_allowed(a,c,o) AND arama.b607_case_allowed(a,c.id,ck,'plan.draft.write');
 ELSIF o.command_kind='checkoutTermsSet' THEN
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

SET LOCAL ROLE arama_migration_owner;
REVOKE CREATE ON SCHEMA arama FROM arama_iam_owner;
INSERT INTO arama_meta.schema_health(stage) VALUES('B08-06a4');
