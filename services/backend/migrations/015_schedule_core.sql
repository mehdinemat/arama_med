-- B06-04a: scoped synthetic booking capacity. No direct runtime table access.
SET LOCAL search_path=arama,pg_catalog;
GRANT CREATE ON SCHEMA arama TO arama_iam_owner;
GRANT SELECT ON resource_guard,occupancy,shift_rule,availability_exception,private_block,travel_policy,booking_series,appointment,attendance_event TO arama_iam_owner;
GRANT UPDATE(id) ON resource_guard TO arama_iam_owner;
GRANT INSERT,DELETE ON occupancy TO arama_iam_owner;
GRANT INSERT ON shift_rule,availability_exception,private_block,booking_series,appointment,appointment_event,visit_charge TO arama_iam_owner;
GRANT UPDATE(state,revision) ON appointment TO arama_iam_owner;
GRANT UPDATE(weekday,local_start,local_end,effective_from,effective_to,revision) ON shift_rule TO arama_iam_owner;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['resource_guard','occupancy','shift_rule','availability_exception','private_block','travel_policy','booking_series','appointment','attendance_event'] LOOP
   EXECUTE format('CREATE POLICY sch_read ON arama.%I FOR SELECT TO arama_iam_owner USING(true)',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['occupancy','shift_rule','availability_exception','private_block','booking_series','appointment','appointment_event','visit_charge'] LOOP
   EXECUTE format('CREATE POLICY sch_insert ON arama.%I FOR INSERT TO arama_iam_owner WITH CHECK(true)',t);
 END LOOP;
END $$;
CREATE POLICY sch_lock ON resource_guard FOR UPDATE TO arama_iam_owner USING(true) WITH CHECK(false);
CREATE POLICY sch_delete ON occupancy FOR DELETE TO arama_iam_owner USING(true);
CREATE POLICY sch_update ON appointment FOR UPDATE TO arama_iam_owner USING(true) WITH CHECK(true);
CREATE POLICY sch_update ON shift_rule FOR UPDATE TO arama_iam_owner USING(true) WITH CHECK(true);
CREATE INDEX sch_exception_practitioner ON availability_exception(practitioner_id,site_id,starts_at);
CREATE INDEX sch_shift_practitioner ON shift_rule(practitioner_id,site_id,weekday);
CREATE INDEX sch_travel_site ON travel_policy(site_id,valid_from);

-- Only workspace owners receive explicit scheduling capabilities. No automatic
-- escalation of previously invited T/R memberships or P/G access grants.
CREATE FUNCTION b604_owner_actions(kind text) RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT ARRAY['schedule.agenda.read','schedule.availability.preview','schedule.shift.read','schedule.shift.change','appointment.create','appointment.cancel_scope','appointment.confirm'] || CASE WHEN kind='private_practice' THEN ARRAY['schedule.private_block.manage'] ELSE ARRAY[]::text[] END
$$;
INSERT INTO permission_grant(workspace_id,membership_id,action_id,grantor_account_id)
SELECT w.id,m.id,act,w.owner_account_id FROM workspace w JOIN membership m ON m.workspace_id=w.id AND m.account_id=w.owner_account_id
CROSS JOIN LATERAL unnest(b604_owner_actions(w.kind)) a(act)
WHERE w.state='active' AND m.state='active' AND EXISTS(SELECT 1 FROM actor_context c WHERE c.membership_id=m.id AND c.revoked_at IS NULL AND (c.role='M' AND w.kind='clinic' OR c.role='T' AND w.kind='private_practice'))
AND NOT EXISTS(SELECT 1 FROM permission_grant g WHERE g.membership_id=m.id AND g.action_id=act);
CREATE FUNCTION b604_owner_context() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE w arama.workspace; act text;
BEGIN
 SELECT * INTO w FROM arama.workspace WHERE id=NEW.workspace_id AND owner_account_id=NEW.account_id AND state='active';
 IF w.id IS NOT NULL AND NEW.membership_id IS NOT NULL AND (NEW.role='M' AND w.kind='clinic' OR NEW.role='T' AND w.kind='private_practice') THEN
   FOREACH act IN ARRAY arama.b604_owner_actions(w.kind) LOOP
     INSERT INTO arama.permission_grant(workspace_id,membership_id,action_id,grantor_account_id)
     SELECT w.id,NEW.membership_id,act,NEW.account_id WHERE NOT EXISTS(SELECT 1 FROM arama.permission_grant WHERE membership_id=NEW.membership_id AND action_id=act);
   END LOOP;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER sch_owner_context AFTER INSERT ON actor_context FOR EACH ROW EXECUTE FUNCTION b604_owner_context();

-- Eligibility must hold through the candidate end. Row locks coordinate with
-- membership/provider revocation and catalog updates before resource guard locks.
CREATE FUNCTION b604_provider(w uuid,si uuid,svc uuid,p uuid,st timestamptz,en timestamptz) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
BEGIN
 PERFORM 1 FROM arama.service_provider_assignment pa JOIN arama.membership m ON m.id=pa.membership_id AND m.workspace_id=pa.workspace_id
 JOIN arama.account ac ON ac.id=m.account_id JOIN arama.practitioner_profile pp ON pp.id=pa.practitioner_id AND pp.person_id=ac.person_id
 JOIN arama.membership_scope sc ON sc.membership_id=m.id AND sc.workspace_id=m.workspace_id
 WHERE pa.workspace_id=w AND pa.site_id=si AND pa.service_id=svc AND pa.practitioner_id=p
 AND pa.revoked_at IS NULL AND pa.valid_from<=st AND (pa.valid_until IS NULL OR pa.valid_until>=en)
 AND m.state='active' AND m.valid_from<=statement_timestamp() AND (m.valid_until IS NULL OR m.valid_until>=en)
 AND ac.state='active' AND pp.professional_state='verified' AND sc.revoked_at IS NULL AND sc.valid_from<=statement_timestamp()
 AND (sc.valid_until IS NULL OR sc.valid_until>=en) AND (sc.site_id IS NULL OR sc.site_id=si)
 AND EXISTS(SELECT 1 FROM arama.actor_context c WHERE c.membership_id=m.id AND c.account_id=ac.id AND c.role='T' AND c.revoked_at IS NULL AND (c.site_id IS NULL OR c.site_id=si))
 LIMIT 1 FOR SHARE OF pa,m,ac,pp,sc;
 RETURN FOUND;
END $$;
CREATE FUNCTION b604_guard(p uuid,s uuid DEFAULT NULL) RETURNS void LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE n integer;
BEGIN
 PERFORM 1 FROM arama.resource_guard WHERE practitioner_id=p OR (s IS NOT NULL AND subject_id=s) ORDER BY id FOR UPDATE;
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n<>(CASE WHEN s IS NULL THEN 1 ELSE 2 END) THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
END $$;
-- Reject DST gaps and folds even for recurrence: no implicit wall-clock choice.
CREATE FUNCTION b604_instant(local_at timestamp,zone text) RETURNS timestamptz LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
DECLARE t timestamptz; off interval; alternate timestamptz; sample timestamptz;
BEGIN
 t=local_at AT TIME ZONE zone;
 IF t AT TIME ZONE zone<>local_at THEN RETURN NULL; END IF;
 FOREACH sample IN ARRAY ARRAY[t-interval '2 days',t+interval '2 days'] LOOP
   off=(sample AT TIME ZONE zone)-(sample AT TIME ZONE 'UTC');
   alternate=(local_at-off) AT TIME ZONE 'UTC';
   IF alternate<>t AND alternate AT TIME ZONE zone=local_at THEN RETURN NULL; END IF;
 END LOOP;
 RETURN t;
END $$;
CREATE FUNCTION b604_shift_ok(si uuid,p uuid,st timestamptz,en timestamptz,zone text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT (st AT TIME ZONE zone)::date=(en AT TIME ZONE zone)::date AND (
 EXISTS(SELECT 1 FROM arama.shift_rule r WHERE r.site_id=si AND r.practitioner_id=p
 AND r.weekday=extract(isodow FROM st AT TIME ZONE zone) AND r.effective_from<=(st AT TIME ZONE zone)::date
 AND (r.effective_to IS NULL OR r.effective_to>=(st AT TIME ZONE zone)::date)
 AND r.local_start<=(st AT TIME ZONE zone)::time AND r.local_end>=(en AT TIME ZONE zone)::time)
 OR EXISTS(SELECT 1 FROM arama.availability_exception e WHERE e.site_id=si AND e.practitioner_id=p AND e.kind='override' AND e.starts_at<=st AND e.ends_at>=en))
 AND NOT EXISTS(SELECT 1 FROM arama.availability_exception e WHERE e.site_id=si AND e.practitioner_id=p AND e.kind IN ('leave','break') AND e.starts_at<en AND e.ends_at>st)
$$;
CREATE FUNCTION b604_available(si uuid,p uuid,s uuid,st timestamptz,en timestamptz,zone text,mode text) RETURNS boolean
LANGUAGE sql VOLATILE SET search_path=pg_catalog AS $$
 SELECT st>=statement_timestamp() AND en>st AND arama.b604_shift_ok(si,p,st,en,zone)
 AND NOT EXISTS(SELECT 1 FROM arama.occupancy o JOIN arama.resource_guard g ON g.id=o.guard_id
   WHERE (g.practitioner_id=p OR g.subject_id=s) AND o.occupied&&tstzrange(st,en,'[)'))
 -- Fail closed even if an old administrative fixture omitted/mismatched its ledger.
 AND NOT EXISTS(SELECT 1 FROM arama.appointment a WHERE (a.practitioner_id=p OR a.subject_id=s) AND a.state IN ('scheduled','confirmed','in_progress') AND a.starts_at<en AND a.ends_at>st)
 AND NOT EXISTS(SELECT 1 FROM arama.private_block b WHERE b.practitioner_id=p AND b.revoked_at IS NULL AND b.starts_at<en AND b.ends_at>st)
 AND NOT EXISTS(SELECT 1 FROM arama.appointment a WHERE a.practitioner_id=p AND a.site_id<>si AND a.modality='in_person' AND mode='in_person'
   AND a.state IN ('scheduled','confirmed','in_progress','completed') AND a.starts_at<en+interval '1 day' AND a.ends_at>st-interval '1 day'
   AND (CASE WHEN a.ends_at<=st THEN st-a.ends_at WHEN a.starts_at>=en THEN a.starts_at-en ELSE interval '-1 minute' END)
   < make_interval(mins=>GREATEST(COALESCE((SELECT max(buffer_minutes) FROM arama.travel_policy WHERE site_id=si AND valid_from<=st AND (valid_until IS NULL OR valid_until>st)),0),
     COALESCE((SELECT max(buffer_minutes) FROM arama.travel_policy WHERE site_id=a.site_id AND valid_from<=a.starts_at AND (valid_until IS NULL OR valid_until>a.starts_at)),0))))
$$;
CREATE FUNCTION b604_view(a arama.appointment) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_strip_nulls(jsonb_build_object('id',a.id,'site',arama.b603_site_view(si),'practitioner',jsonb_build_object('id',p.id,'displayName',pe.display_name,'profession',p.profession,'specialties',p.specialties,'revision',p.revision::text),
 'service',jsonb_build_object('id',a.service_id,'name',a.service_name_snapshot,'modality',a.modality,'durationsMinutes',jsonb_build_array((extract(epoch FROM a.ends_at-a.starts_at)/60)::int)),
 'recordId',a.record_id,'patientDisplayName',r.display_name,'startsAt',a.starts_at,'endsAt',a.ends_at,'timezone',a.timezone,'localDate',a.local_date,'state',a.state,'revision',a.revision::text,'seriesId',a.series_id,'seriesRevision',bs.revision::text))
 FROM arama.site si,arama.practitioner_profile p,arama.person pe,arama.patient_record r LEFT JOIN arama.booking_series bs ON bs.id=a.series_id
 WHERE si.id=a.site_id AND p.id=a.practitioner_id AND pe.id=p.person_id AND r.id=a.record_id
$$;
CREATE FUNCTION b604_shift_view(r arama.shift_rule) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_strip_nulls(jsonb_build_object('id',r.id,'siteId',r.site_id,'practitionerId',r.practitioner_id,'weekday',r.weekday,'localStart',to_char(r.local_start,'HH24:MI'),'localEnd',to_char(r.local_end,'HH24:MI'),'effectiveFrom',r.effective_from,'effectiveTo',r.effective_to,'revision',r.revision::text))
$$;
CREATE FUNCTION b604_schedule(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid) RETURNS jsonb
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
 IF rec.id IS NULL OR dur IS NULL OR NOT dur=ANY(svc.duration_minutes) OR body->'slot'->>'timezone' IS DISTINCT FROM zone OR wall IS NULL OR extract(minute FROM wall)::int%15<>0 OR extract(second FROM wall)<>0 OR body?'quoteId' THEN RETURN jsonb_build_object('error',422); END IF;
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
   IF cnt>1 THEN INSERT INTO arama.booking_series(workspace_id,site_id,record_id,service_id,practitioner_id,recurrence_kind,interval_count,occurrence_count,start_local,timezone) VALUES(w.id,si.id,rec.id,svc.id,p,kind,1,cnt,wall,zone) RETURNING * INTO bs; END IF;
   FOR i IN 0..cnt-1 LOOP
     st=arama.b604_instant(wall+make_interval(days=>i*step_days),zone);en=st+make_interval(mins=>dur);
     IF NOT arama.b604_available(si.id,p,rec.subject_id,st,en,zone,svc.modality) THEN RAISE EXCEPTION USING ERRCODE='AR406',MESSAGE='Unavailable'; END IF;
     INSERT INTO arama.appointment(workspace_id,site_id,record_id,subject_id,service_id,practitioner_id,case_id,series_id,series_index,service_name_snapshot,modality,starts_at,ends_at,timezone,local_date,state) VALUES(w.id,si.id,rec.id,rec.subject_id,svc.id,p,case_key,bs.id,CASE WHEN bs.id IS NOT NULL THEN i+1 END,svc.name,svc.modality,st,en,zone,(st AT TIME ZONE zone)::date,'scheduled') RETURNING * INTO ap;
     IF i=0 THEN first_id=ap.id; END IF;
     INSERT INTO arama.occupancy(guard_id,appointment_id,occupied) SELECT id,ap.id,tstzrange(st,en,'[)') FROM arama.resource_guard WHERE practitioner_id=p OR subject_id=rec.subject_id;
     INSERT INTO arama.appointment_event(workspace_id,appointment_id,actor_account_id,actor_context_id,next_state,after_snapshot,revision) VALUES(w.id,ap.id,sess.account_id,ctx.id,'scheduled',jsonb_build_object('startsAt',st,'endsAt',en),1);
     IF w.kind='clinic' THEN INSERT INTO arama.visit_charge(workspace_id,appointment_id,site_id,currency,service_name_snapshot,duration_minutes_snapshot,state) VALUES(w.id,ap.id,si.id,'IRR',svc.name,dur,'needs_policy'); END IF;
     PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'appointment.create',ap.id,correlation);
     result=result||jsonb_build_array(arama.b604_view(ap));
   END LOOP;
   PERFORM arama.b603_commit(claim.id,first_id,1);
 END IF;
 RETURN jsonb_build_object('items',result);
END $$;
GRANT EXECUTE ON FUNCTION b604_schedule(text,bytea,uuid,jsonb,uuid) TO arama_api_tenant;
-- No PUBLIC execution, including internal global-capacity queries and trigger helper.
DO $$ DECLARE f record; BEGIN
 FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='arama' AND p.proname LIKE 'b604_%' LOOP
   EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',f.sig);
   EXECUTE format('ALTER FUNCTION %s OWNER TO arama_iam_owner',f.sig);
 END LOOP;
END $$;
SET LOCAL ROLE arama_iam_owner;
CREATE OR REPLACE FUNCTION arama.b603b_invitable(issuer uuid,ctx uuid,w uuid,sites uuid[],actions text[],staff_role text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE si uuid; act text;
BEGIN
 IF staff_role NOT IN ('T','R') OR cardinality(sites)<1 OR cardinality(sites)>100
    OR NOT ('workspace.read'=ANY(actions)) OR NOT (actions <@ ARRAY['workspace.read','membership.read','patient.identity.read','patient.record.search','patient.record.create','patient.record.update','patient.access.invite','service.read','practitioner.profile.read','care.case.clinical.read','schedule.agenda.read','schedule.availability.preview','schedule.shift.read','schedule.shift.change','appointment.create','appointment.cancel_scope','appointment.confirm'])
    OR (staff_role='R' AND 'care.case.clinical.read'=ANY(actions))
    OR (staff_role='T' AND actions&&ARRAY['patient.record.search','patient.record.update'])
 THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT 1 FROM arama.workspace WHERE id=w AND kind='clinic' AND state='active') THEN RETURN false; END IF;
 FOREACH si IN ARRAY sites LOOP
   IF NOT arama.b603_staff(issuer,ctx,'membership.invite',w,si,ARRAY['M']) THEN RETURN false; END IF;
   FOREACH act IN ARRAY actions LOOP
     IF act<>'care.case.clinical.read' AND NOT arama.b603_staff(issuer,ctx,act,w,si,ARRAY['M']) THEN RETURN false; END IF;
   END LOOP;
 END LOOP;
 RETURN true;
END $$;

SET LOCAL ROLE arama_migration_owner;
REVOKE CREATE ON SCHEMA arama FROM arama_iam_owner;
INSERT INTO arama_meta.schema_health(stage) VALUES ('B06-04a');
