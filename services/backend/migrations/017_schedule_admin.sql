-- B06-04c administrative scheduling. Forward-only; no real policy/provider.
SET LOCAL search_path=arama,pg_catalog;
GRANT CREATE ON SCHEMA arama TO arama_iam_owner;
ALTER TABLE availability_exception ADD COLUMN revoked_at timestamptz;
ALTER TABLE service_provider_assignment ADD COLUMN revision bigint NOT NULL DEFAULT 1 CHECK(revision>0);
GRANT UPDATE(starts_at,ends_at,kind,revoked_at,revision) ON availability_exception TO arama_iam_owner;
GRANT UPDATE(starts_at,ends_at,revoked_at,revision) ON private_block TO arama_iam_owner;
GRANT UPDATE(revision) ON service_provider_assignment TO arama_iam_owner;
GRANT INSERT,UPDATE(valid_until,revision) ON travel_policy TO arama_iam_owner;
CREATE POLICY sch_update ON availability_exception FOR UPDATE TO arama_iam_owner USING(true) WITH CHECK(true);
CREATE POLICY sch_update ON private_block FOR UPDATE TO arama_iam_owner USING(true) WITH CHECK(true);
CREATE POLICY sch_insert ON travel_policy FOR INSERT TO arama_iam_owner WITH CHECK(true);
CREATE POLICY sch_update ON travel_policy FOR UPDATE TO arama_iam_owner USING(true) WITH CHECK(true);
CREATE INDEX sch_request_due ON booking_request(workspace_id,site_id,expires_at,id) WHERE state='pending';
SET LOCAL ROLE arama_iam_owner;
CREATE OR REPLACE FUNCTION arama.b604_shift_ok(si uuid,p uuid,st timestamptz,en timestamptz,zone text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT (st AT TIME ZONE zone)::date=(en AT TIME ZONE zone)::date AND (
 EXISTS(SELECT 1 FROM arama.shift_rule r WHERE r.site_id=si AND r.practitioner_id=p
 AND r.weekday=extract(isodow FROM st AT TIME ZONE zone) AND r.effective_from<=(st AT TIME ZONE zone)::date
 AND (r.effective_to IS NULL OR r.effective_to>=(st AT TIME ZONE zone)::date)
 AND r.local_start<=(st AT TIME ZONE zone)::time AND r.local_end>=(en AT TIME ZONE zone)::time)
 OR EXISTS(SELECT 1 FROM arama.availability_exception e WHERE e.site_id=si AND e.practitioner_id=p AND e.revoked_at IS NULL AND e.kind='override' AND e.starts_at<=st AND e.ends_at>=en))
 AND NOT EXISTS(SELECT 1 FROM arama.availability_exception e WHERE e.site_id=si AND e.practitioner_id=p AND e.revoked_at IS NULL AND e.kind IN ('leave','break') AND e.starts_at<en AND e.ends_at>st)
$$;
CREATE OR REPLACE FUNCTION arama.b603c_service_view(s arama.service_offering) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',s.id,'name',s.name,'modality',s.modality,'durationsMinutes',s.duration_minutes,'active',s.active,'revision',s.revision::text)
$$;
SET LOCAL ROLE arama_migration_owner;
-- Every booking/decision and other schedule operation uses the shared lock;
-- catalog/travel mutations use the exclusive lock before resource locks.
-- A preview never holds capacity. Single synthetic DB; no distributed locks.
CREATE FUNCTION b606_impact(ids uuid[], can_read boolean) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('advisory',true,'canApply',cardinality(ids)=0,'affectedCount',cardinality(ids),'appointmentIds',CASE WHEN can_read THEN to_jsonb(ids[1:100]) ELSE '[]'::jsonb END,'truncated',can_read AND cardinality(ids)>100)
$$;
CREATE FUNCTION b606_member(w uuid,si uuid,p uuid) RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
BEGIN
 PERFORM 1 FROM arama.membership m JOIN arama.account a ON a.id=m.account_id JOIN arama.practitioner_profile pp ON pp.person_id=a.person_id JOIN arama.membership_scope sc ON sc.membership_id=m.id
 WHERE m.workspace_id=w AND pp.id=p AND pp.professional_state='verified' AND a.state='active' AND m.state='active' AND m.valid_from<=statement_timestamp() AND (m.valid_until IS NULL OR m.valid_until>statement_timestamp()) AND sc.revoked_at IS NULL AND sc.valid_from<=statement_timestamp() AND (sc.valid_until IS NULL OR sc.valid_until>statement_timestamp()) AND (sc.site_id IS NULL OR sc.site_id=si)
 AND EXISTS(SELECT 1 FROM arama.actor_context c WHERE c.membership_id=m.id AND c.role='T' AND c.revoked_at IS NULL AND (c.site_id IS NULL OR c.site_id=si)) LIMIT 1 FOR SHARE OF m,a,pp,sc;
 RETURN FOUND;
END $$;
CREATE FUNCTION b606_shift_preview(access_hash bytea,context_key uuid,body jsonb) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session;ctx arama.actor_context;sr arama.shift_rule;si arama.site; p uuid;ids uuid[];d1 date;d2 date;t1 time;t2 time;wd int;show_ids boolean;
BEGIN
 sess=arama.b603_authenticated(access_hash);IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401);END IF;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=context_key AND account_id=sess.account_id AND revoked_at IS NULL FOR SHARE;
 SELECT * INTO sr FROM arama.shift_rule WHERE id=(body->>'id')::uuid AND workspace_id=ctx.workspace_id;
 SELECT * INTO si FROM arama.site WHERE id=sr.site_id AND state='active' FOR SHARE;
 p=(body->>'practitionerId')::uuid;
 IF ctx.id IS NULL OR sr.id IS NULL OR si.id IS NULL OR p IS DISTINCT FROM sr.practitioner_id OR (ctx.role='T' AND NOT EXISTS(SELECT 1 FROM arama.practitioner_profile pp JOIN arama.account ac ON ac.person_id=pp.person_id WHERE pp.id=p AND ac.id=sess.account_id AND pp.professional_state='verified')) OR NOT arama.b603_staff(sess.account_id,ctx.id,'schedule.shift.change',ctx.workspace_id,si.id,ARRAY['T','R','M']) OR NOT arama.b606_member(ctx.workspace_id,si.id,p) THEN RETURN jsonb_build_object('error',404);END IF;
 IF sr.revision::text IS DISTINCT FROM body->>'revision' THEN RETURN jsonb_build_object('error',412);END IF;
 d1=(body->>'effectiveFrom')::date;d2=(body->>'effectiveTo')::date;t1=(body->>'localStart')::time;t2=(body->>'localEnd')::time;wd=(body->>'weekday')::int;
 IF d1 IS NULL OR (d2 IS NOT NULL AND d2<d1) OR t1 IS NULL OR t2 IS NULL OR t2<=t1 OR wd NOT BETWEEN 1 AND 7 THEN RETURN jsonb_build_object('error',422);END IF;
 SELECT COALESCE(array_agg(a.id ORDER BY a.id),'{}') INTO ids FROM arama.appointment a
 WHERE a.site_id=si.id AND a.practitioner_id=p AND a.ends_at>statement_timestamp() AND a.state IN ('scheduled','confirmed','in_progress')
 AND NOT ((a.starts_at AT TIME ZONE si.timezone)::date=(a.ends_at AT TIME ZONE si.timezone)::date AND (
 (extract(isodow FROM a.starts_at AT TIME ZONE si.timezone)=wd AND (a.starts_at AT TIME ZONE si.timezone)::date>=d1 AND (d2 IS NULL OR (a.starts_at AT TIME ZONE si.timezone)::date<=d2) AND (a.starts_at AT TIME ZONE si.timezone)::time>=t1 AND (a.ends_at AT TIME ZONE si.timezone)::time<=t2)
 OR EXISTS(SELECT 1 FROM arama.shift_rule r WHERE r.id<>sr.id AND r.site_id=si.id AND r.practitioner_id=p AND r.weekday=extract(isodow FROM a.starts_at AT TIME ZONE si.timezone) AND r.effective_from<=(a.starts_at AT TIME ZONE si.timezone)::date AND (r.effective_to IS NULL OR r.effective_to>=(a.starts_at AT TIME ZONE si.timezone)::date) AND r.local_start<=(a.starts_at AT TIME ZONE si.timezone)::time AND r.local_end>=(a.ends_at AT TIME ZONE si.timezone)::time)
 OR EXISTS(SELECT 1 FROM arama.availability_exception e WHERE e.site_id=si.id AND e.practitioner_id=p AND e.revoked_at IS NULL AND e.kind='override' AND e.starts_at<=a.starts_at AND e.ends_at>=a.ends_at))
 AND NOT EXISTS(SELECT 1 FROM arama.availability_exception e WHERE e.site_id=si.id AND e.practitioner_id=p AND e.revoked_at IS NULL AND e.kind IN ('break','leave') AND e.starts_at<a.ends_at AND e.ends_at>a.starts_at));
 show_ids=arama.b603_staff(sess.account_id,ctx.id,'schedule.agenda.read',ctx.workspace_id,si.id,ARRAY['T','R','M']);
 RETURN arama.b606_impact(ids,show_ids)||jsonb_build_object('revision',sr.revision::text);
END $$;

CREATE FUNCTION b606_exception_view(e arama.availability_exception) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_strip_nulls(jsonb_build_object('id',e.id,'siteId',e.site_id,'practitionerId',e.practitioner_id,'kind',e.kind,'startsAt',e.starts_at,'endsAt',e.ends_at,'revision',e.revision::text,'revokedAt',e.revoked_at))
$$;
CREATE FUNCTION b606_exception(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session;ctx arama.actor_context;si arama.site;e arama.availability_exception;claim arama.operation_record;p uuid;self_p uuid;site_key uuid;target uuid;st timestamptz;en timestamptz;proposed_kind text;lim int;items jsonb;cursor_key uuid;
BEGIN
 sess=arama.b603_authenticated(access_hash);IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401);END IF;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=context_key AND account_id=sess.account_id AND revoked_at IS NULL FOR SHARE;
 SELECT pp.id INTO self_p FROM arama.practitioner_profile pp JOIN arama.account ac ON ac.person_id=pp.person_id WHERE ac.id=sess.account_id AND pp.professional_state='verified';
 target=(body->>'id')::uuid;site_key=(body->>'siteId')::uuid;p=(body->>'practitionerId')::uuid;
 IF op IN ('schExceptionUpdate','schExceptionRevoke') THEN
   SELECT * INTO e FROM arama.availability_exception WHERE id=target AND workspace_id=ctx.workspace_id;
   IF e.id IS NULL THEN RETURN jsonb_build_object('error',404);END IF;site_key=e.site_id;p=e.practitioner_id;
 END IF;
 SELECT * INTO si FROM arama.site WHERE id=site_key AND workspace_id=ctx.workspace_id AND state='active' FOR SHARE;
 IF ctx.id IS NULL OR si.id IS NULL OR NOT arama.b603_staff(sess.account_id,ctx.id,CASE WHEN op='schExceptionList' THEN 'schedule.shift.read' ELSE 'schedule.shift.change' END,ctx.workspace_id,si.id,ARRAY['T','R','M']) OR (ctx.role='T' AND (self_p IS NULL OR (p IS NOT NULL AND p<>self_p))) THEN RETURN jsonb_build_object('error',404);END IF;
 IF op='schExceptionList' THEN
   lim=LEAST(100,GREATEST(1,COALESCE((body->>'limit')::int,30)));cursor_key=(body->>'cursor')::uuid;
   SELECT COALESCE(jsonb_agg(item ORDER BY id),'[]') INTO items FROM (SELECT x.id,arama.b606_exception_view(x) item FROM arama.availability_exception x WHERE x.site_id=si.id AND (ctx.role<>'T' OR x.practitioner_id=self_p) AND (p IS NULL OR x.practitioner_id=p) AND (cursor_key IS NULL OR x.id>cursor_key) ORDER BY x.id LIMIT lim+1) q;
   RETURN arama.b603_page(items,lim);
 END IF;
 IF p IS NULL OR NOT arama.b606_member(ctx.workspace_id,si.id,p) THEN RETURN jsonb_build_object('error',404);END IF;
 claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);PERFORM arama.b604_guard(p);
 IF claim.state='committed' THEN
   SELECT * INTO e FROM arama.availability_exception WHERE id=claim.result_resource_id AND site_id=si.id AND practitioner_id=p;
   IF e.id IS NULL OR e.revision<>claim.result_revision THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
   RETURN arama.b606_exception_view(e);
 END IF;
 IF op<>'schExceptionCreate' THEN
   SELECT * INTO e FROM arama.availability_exception WHERE id=target FOR UPDATE;
   IF e.revision::text IS DISTINCT FROM body->>'revision' THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale';END IF;
   IF e.revoked_at IS NOT NULL OR e.starts_at<statement_timestamp() THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
 END IF;
 IF op='schExceptionRevoke' THEN
   UPDATE arama.availability_exception SET revoked_at=statement_timestamp(),revision=revision+1 WHERE id=e.id RETURNING * INTO e;
 ELSE
   st=(body->>'startsAt')::timestamptz;en=(body->>'endsAt')::timestamptz;proposed_kind=body->>'kind';
   IF st IS NULL OR en IS NULL OR st<statement_timestamp() OR en<=st OR en-st>interval '31 days' OR COALESCE(proposed_kind,'') NOT IN ('break','leave','override') THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid';END IF;
   IF op='schExceptionCreate' THEN INSERT INTO arama.availability_exception(workspace_id,site_id,practitioner_id,kind,starts_at,ends_at) VALUES(ctx.workspace_id,si.id,p,proposed_kind,st,en) RETURNING * INTO e;
   ELSE UPDATE arama.availability_exception SET kind=proposed_kind,starts_at=st,ends_at=en,revision=revision+1 WHERE id=e.id RETURNING * INTO e;END IF;
 END IF;
 -- Includes removing an override that was the only support for a booking.
 IF EXISTS(SELECT 1 FROM arama.appointment a WHERE a.site_id=si.id AND a.practitioner_id=p AND a.ends_at>statement_timestamp() AND a.state IN ('scheduled','confirmed','in_progress') AND NOT arama.b604_shift_ok(si.id,p,a.starts_at,a.ends_at,si.timezone)) THEN RAISE EXCEPTION USING ERRCODE='AR406',MESSAGE='Unavailable';END IF;
 PERFORM arama.b603_commit(claim.id,e.id,e.revision);PERFORM arama.b603_audit(sess.account_id,ctx.id,ctx.workspace_id,'schedule.shift.change',e.id,correlation);
 RETURN arama.b606_exception_view(e);
END $$;
CREATE FUNCTION b606_block_view(b arama.private_block) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_strip_nulls(jsonb_build_object('id',b.id,'startsAt',b.starts_at,'endsAt',b.ends_at,'revision',b.revision::text,'revokedAt',b.revoked_at))
$$;
CREATE FUNCTION b606_block(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session;ctx arama.actor_context;w arama.workspace;pb arama.private_block;claim arama.operation_record;p uuid;target uuid;st timestamptz;en timestamptz;lim int;cursor_key uuid;items jsonb;
BEGIN
 sess=arama.b603_authenticated(access_hash);IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401);END IF;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=context_key AND account_id=sess.account_id AND revoked_at IS NULL FOR SHARE;
 SELECT * INTO w FROM arama.workspace WHERE id=ctx.workspace_id AND kind='private_practice' AND owner_account_id=sess.account_id AND state='active';
 SELECT pp.id INTO p FROM arama.practitioner_profile pp JOIN arama.account ac ON ac.person_id=pp.person_id WHERE ac.id=sess.account_id AND pp.professional_state='verified';
 IF ctx.id IS NULL OR w.id IS NULL OR p IS NULL OR NOT arama.b603_staff(sess.account_id,ctx.id,'schedule.private_block.manage',w.id,NULL,ARRAY['T']) THEN RETURN jsonb_build_object('error',404);END IF;
 IF op='schBlockList' THEN
   lim=LEAST(100,GREATEST(1,COALESCE((body->>'limit')::int,30)));cursor_key=(body->>'cursor')::uuid;
   SELECT COALESCE(jsonb_agg(item ORDER BY id),'[]') INTO items FROM (SELECT b.id,arama.b606_block_view(b) item FROM arama.private_block b WHERE b.practitioner_id=p AND (cursor_key IS NULL OR b.id>cursor_key) ORDER BY b.id LIMIT lim+1) q;
   RETURN arama.b603_page(items,lim);
 END IF;
 target=(body->>'id')::uuid;
 SELECT * INTO pb FROM arama.private_block WHERE id=target AND practitioner_id=p;
 IF pb.id IS NULL THEN RETURN jsonb_build_object('error',404);END IF;
 claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);PERFORM arama.b604_guard(p);
 SELECT * INTO pb FROM arama.private_block WHERE id=target AND practitioner_id=p FOR UPDATE;
 IF claim.state='committed' THEN
   IF pb.revision<>claim.result_revision THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
   RETURN arama.b606_block_view(pb);
 END IF;
 IF pb.revision::text IS DISTINCT FROM body->>'revision' THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale';END IF;
 IF pb.revoked_at IS NOT NULL OR pb.starts_at<statement_timestamp() THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
 DELETE FROM arama.occupancy WHERE private_block_id=pb.id;
 IF op='schBlockRevoke' THEN UPDATE arama.private_block SET revoked_at=statement_timestamp(),revision=revision+1 WHERE id=pb.id RETURNING * INTO pb;
 ELSE
   st=(body->>'startsAt')::timestamptz;en=(body->>'endsAt')::timestamptz;
   IF st IS NULL OR en IS NULL OR st<statement_timestamp() OR en<=st OR en-st>interval '31 days' THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid';END IF;
   IF EXISTS(SELECT 1 FROM arama.occupancy o JOIN arama.resource_guard rg ON rg.id=o.guard_id WHERE rg.practitioner_id=p AND o.occupied&&tstzrange(st,en,'[)')) OR EXISTS(SELECT 1 FROM arama.appointment a WHERE a.practitioner_id=p AND a.state IN ('scheduled','confirmed','in_progress') AND a.starts_at<en AND a.ends_at>st) OR EXISTS(SELECT 1 FROM arama.private_block b WHERE b.practitioner_id=p AND b.id<>pb.id AND b.revoked_at IS NULL AND b.starts_at<en AND b.ends_at>st) THEN RAISE EXCEPTION USING ERRCODE='AR406',MESSAGE='Unavailable';END IF;
   UPDATE arama.private_block SET starts_at=st,ends_at=en,revision=revision+1 WHERE id=pb.id RETURNING * INTO pb;
   INSERT INTO arama.occupancy(guard_id,private_block_id,occupied) SELECT id,pb.id,tstzrange(st,en,'[)') FROM arama.resource_guard WHERE practitioner_id=p;
 END IF;
 PERFORM arama.b603_commit(claim.id,pb.id,pb.revision);PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'schedule.private_block.manage',pb.id,correlation);
 RETURN arama.b606_block_view(pb);
END $$;

CREATE FUNCTION b606_travel_view(t arama.travel_policy) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_strip_nulls(jsonb_build_object('id',t.id,'siteId',t.site_id,'bufferMinutes',t.buffer_minutes,'validFrom',t.valid_from,'validUntil',t.valid_until,'revision',t.revision::text))
$$;
CREATE FUNCTION b606_travel_impact(site_key uuid,minutes int) RETURNS uuid[] LANGUAGE sql VOLATILE SET search_path=pg_catalog AS $$
 SELECT COALESCE(array_agg(a.id ORDER BY a.id),'{}') FROM arama.appointment a
 WHERE a.site_id=site_key AND a.modality='in_person' AND a.state IN ('scheduled','confirmed','in_progress') AND a.ends_at>statement_timestamp()
 AND EXISTS(SELECT 1 FROM arama.appointment b WHERE b.practitioner_id=a.practitioner_id AND b.site_id<>a.site_id AND b.modality='in_person'
 AND b.state IN ('scheduled','confirmed','in_progress','completed') AND b.starts_at<a.ends_at+interval '1 day' AND b.ends_at>a.starts_at-interval '1 day'
 AND (CASE WHEN b.ends_at<=a.starts_at THEN a.starts_at-b.ends_at WHEN b.starts_at>=a.ends_at THEN b.starts_at-a.ends_at ELSE interval '-1 minute' END)
 < make_interval(mins=>GREATEST(minutes,COALESCE((SELECT max(t.buffer_minutes) FROM arama.travel_policy t WHERE t.site_id=b.site_id AND t.valid_from<=b.starts_at AND (t.valid_until IS NULL OR t.valid_until>b.starts_at)),0))))
$$;
CREATE FUNCTION b606_travel(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session;ctx arama.actor_context;w arama.workspace;si arama.site;old arama.travel_policy;cur arama.travel_policy;claim arama.operation_record;site_key uuid;target uuid;minutes int;ids uuid[];show_ids boolean;
BEGIN
 sess=arama.b603_authenticated(access_hash);IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401);END IF;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=context_key AND account_id=sess.account_id AND revoked_at IS NULL FOR SHARE;
 SELECT * INTO w FROM arama.workspace WHERE id=ctx.workspace_id AND state='active';
 target=(body->>'id')::uuid;site_key=(body->>'siteId')::uuid;
 IF op='schTravelUpdate' THEN
   SELECT * INTO old FROM arama.travel_policy WHERE id=target AND workspace_id=w.id;
   IF old.id IS NULL THEN RETURN jsonb_build_object('error',404);END IF;site_key=old.site_id;
 END IF;
 SELECT * INTO si FROM arama.site WHERE id=site_key AND workspace_id=w.id AND state='active' AND location_type='physical' FOR SHARE;
 IF ctx.id IS NULL OR si.id IS NULL OR (ctx.role<>'M' AND NOT (ctx.role='T' AND w.kind='private_practice' AND w.owner_account_id=sess.account_id)) OR NOT arama.b603_staff(sess.account_id,ctx.id,'schedule.shift.change',w.id,si.id,ARRAY['T','M']) THEN RETURN jsonb_build_object('error',404);END IF;
 -- Exclusive lock has already been acquired by dispatcher for writes.
 SELECT * INTO cur FROM arama.travel_policy WHERE site_id=si.id AND valid_from<=statement_timestamp() AND (valid_until IS NULL OR valid_until>statement_timestamp()) ORDER BY valid_from DESC,id LIMIT 1;
 IF op='schTravelGet' THEN
   RETURN jsonb_build_object('policy',CASE WHEN cur.id IS NULL THEN NULL ELSE arama.b606_travel_view(cur) END,'effectiveBufferMinutes',COALESCE((SELECT max(buffer_minutes) FROM arama.travel_policy WHERE site_id=si.id AND valid_from<=statement_timestamp() AND (valid_until IS NULL OR valid_until>statement_timestamp())),0));
 END IF;
 minutes=(body->>'bufferMinutes')::int;
 IF minutes IS NULL OR minutes NOT BETWEEN 0 AND 1440 THEN RETURN jsonb_build_object('error',422);END IF;
 IF op='schTravelPreview' THEN
   ids=arama.b606_travel_impact(si.id,minutes);
   show_ids=arama.b603_staff(sess.account_id,ctx.id,'schedule.agenda.read',w.id,si.id,ARRAY['T','M']);
   RETURN arama.b606_impact(ids,show_ids)||jsonb_build_object('bufferMinutes',minutes);
 END IF;
 claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
 IF claim.state='committed' THEN
   SELECT * INTO cur FROM arama.travel_policy WHERE id=claim.result_resource_id AND site_id=si.id AND valid_until IS NULL;
   IF cur.id IS NULL OR cur.revision<>claim.result_revision THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
   RETURN arama.b606_travel_view(cur);
 END IF;
 -- Legacy overlapping/future versions need separate explicit migration; do not silently rewrite.
 IF (SELECT count(*) FROM arama.travel_policy WHERE site_id=si.id AND (valid_until IS NULL OR valid_until>statement_timestamp()))>(CASE WHEN cur.id IS NULL THEN 0 ELSE 1 END) THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
 IF op='schTravelCreate' AND cur.id IS NOT NULL THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
 IF op='schTravelUpdate' THEN
   IF old.id IS DISTINCT FROM cur.id THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
   IF old.revision::text IS DISTINCT FROM body->>'revision' THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale';END IF;
 END IF;
 ids=arama.b606_travel_impact(si.id,minutes);
 IF cardinality(ids)>0 THEN RAISE EXCEPTION USING ERRCODE='AR406',MESSAGE='Unavailable';END IF;
 IF cur.id IS NOT NULL THEN UPDATE arama.travel_policy SET valid_until=statement_timestamp(),revision=revision+1 WHERE id=cur.id;END IF;
 INSERT INTO arama.travel_policy(workspace_id,site_id,buffer_minutes,valid_from) VALUES(w.id,si.id,minutes,statement_timestamp()) RETURNING * INTO cur;
 PERFORM arama.b603_commit(claim.id,cur.id,cur.revision);PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'schedule.shift.change',cur.id,correlation);
 RETURN arama.b606_travel_view(cur);
END $$;

-- Whole-membership revocation in M014 also changes the assignment version.
CREATE FUNCTION b606_provider_revision() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.revoked_at IS DISTINCT FROM OLD.revoked_at AND NEW.revision=OLD.revision THEN NEW.revision=OLD.revision+1;END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER sch_provider_revision BEFORE UPDATE OF revoked_at ON service_provider_assignment FOR EACH ROW EXECUTE FUNCTION b606_provider_revision();
CREATE FUNCTION b606_provider_view(p arama.service_provider_assignment) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_strip_nulls(jsonb_build_object('id',p.id,'serviceId',p.service_id,'siteId',p.site_id,'practitionerId',p.practitioner_id,'membershipId',p.membership_id,'startsAt',p.valid_from,'endsAt',p.valid_until,'revokedAt',p.revoked_at,'revision',p.revision::text))
$$;
CREATE FUNCTION b606_catalog(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session;ctx arama.actor_context;w arama.workspace;svc arama.service_offering;pa arama.service_provider_assignment;claim arama.operation_record;target uuid;site_key uuid;durations int[];active_now boolean;ids uuid[];show_ids boolean;lim int;cursor_key uuid;items jsonb;pending_count int;
BEGIN
 sess=arama.b603_authenticated(access_hash);IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401);END IF;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=context_key AND account_id=sess.account_id AND revoked_at IS NULL FOR SHARE;
 SELECT * INTO w FROM arama.workspace WHERE id=ctx.workspace_id AND state='active';
 target=(body->>'id')::uuid;
 IF op='adminServices' THEN site_key=target;
 ELSE
   IF op IN ('revokeProvider','previewProviderRevoke') THEN
     SELECT * INTO pa FROM arama.service_provider_assignment WHERE id=target AND workspace_id=w.id;
     IF pa.id IS NULL THEN RETURN jsonb_build_object('error',404);END IF;target=pa.service_id;
   END IF;
   SELECT * INTO svc FROM arama.service_offering WHERE id=target AND workspace_id=w.id FOR UPDATE;
   SELECT ss.site_id INTO site_key FROM arama.site_service ss WHERE ss.service_id=svc.id AND ss.workspace_id=w.id;
 END IF;
 IF site_key IS NULL OR NOT EXISTS(SELECT 1 FROM arama.site WHERE id=site_key AND workspace_id=w.id AND state='active') OR (ctx.role<>'M' AND NOT (ctx.role='T' AND w.kind='private_practice' AND w.owner_account_id=sess.account_id)) OR NOT arama.b603_staff(sess.account_id,ctx.id,'service.manage',w.id,site_key,ARRAY['M','T']) THEN RETURN jsonb_build_object('error',404);END IF;
 IF op IN ('adminServices','listProviders') THEN
   lim=LEAST(100,GREATEST(1,COALESCE((body->>'limit')::int,30)));cursor_key=(body->>'cursor')::uuid;
   IF op='adminServices' THEN
     SELECT COALESCE(jsonb_agg(item ORDER BY id),'[]') INTO items FROM (SELECT s.id,arama.b603c_service_view(s) item FROM arama.service_offering s JOIN arama.site_service ss ON ss.service_id=s.id AND ss.workspace_id=s.workspace_id WHERE ss.site_id=site_key AND (cursor_key IS NULL OR s.id>cursor_key) ORDER BY s.id LIMIT lim+1) q;
   ELSE
     SELECT COALESCE(jsonb_agg(item ORDER BY id),'[]') INTO items FROM (SELECT p.id,arama.b606_provider_view(p) item FROM arama.service_provider_assignment p WHERE p.service_id=svc.id AND p.site_id=site_key AND (cursor_key IS NULL OR p.id>cursor_key) ORDER BY p.id LIMIT lim+1) q;
   END IF;
   RETURN arama.b603_page(items,lim);
 END IF;
 IF op IN ('updateService','previewService') THEN
   IF op='updateService' THEN
     claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
     IF claim.state='committed' THEN
       IF svc.revision<>claim.result_revision THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
       RETURN arama.b603c_service_view(svc);
     END IF;
   END IF;
   IF svc.revision::text IS DISTINCT FROM body->>'revision' THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale';END IF;
   durations=CASE WHEN body?'durationsMinutes' THEN ARRAY(SELECT jsonb_array_elements_text(body->'durationsMinutes')::int) ELSE svc.duration_minutes END;
   active_now=COALESCE((body->>'active')::boolean,svc.active);
   IF cardinality(durations)<1 OR NOT durations<@ARRAY[30,45,60,90] OR cardinality(durations)<>(SELECT count(DISTINCT value) FROM unnest(durations) x(value)) THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid';END IF;
   SELECT COALESCE(array_agg(a.id ORDER BY a.id),'{}') INTO ids FROM arama.appointment a WHERE a.service_id=svc.id AND a.site_id=site_key AND a.ends_at>statement_timestamp() AND a.state IN ('scheduled','confirmed','in_progress') AND (NOT active_now OR NOT ((extract(epoch FROM a.ends_at-a.starts_at)/60)::int=ANY(durations)));
   -- Do not silently reject a patient's still-live new request. Manager must
   -- resolve it before disabling the service; time-due ones may be swept separately.
   SELECT count(*)::int INTO pending_count FROM arama.booking_request br WHERE br.service_id=svc.id AND br.site_id=site_key AND br.kind='new' AND br.state='pending' AND br.expires_at>statement_timestamp() AND NOT active_now;
   IF op='previewService' THEN
     show_ids=arama.b603_staff(sess.account_id,ctx.id,'schedule.agenda.read',w.id,site_key,ARRAY['M','T']);
     RETURN arama.b606_impact(ids,show_ids)||jsonb_build_object('canApply',cardinality(ids)=0 AND pending_count=0,'hasPendingRequests',pending_count>0,'revision',svc.revision::text);
   END IF;
   IF cardinality(ids)>0 OR pending_count>0 THEN RAISE EXCEPTION USING ERRCODE='AR406',MESSAGE='Unavailable';END IF;
   UPDATE arama.service_offering SET name=COALESCE(body->>'name',name),duration_minutes=durations,active=active_now,revision=revision+1 WHERE id=svc.id RETURNING * INTO svc;
   PERFORM arama.b603_commit(claim.id,svc.id,svc.revision);PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'service.manage.update',svc.id,correlation);
   RETURN arama.b603c_service_view(svc);
 END IF;
 IF op IN ('revokeProvider','previewProviderRevoke') THEN
   SELECT * INTO pa FROM arama.service_provider_assignment WHERE id=pa.id AND workspace_id=w.id AND site_id=site_key FOR UPDATE;
   IF pa.id IS NULL THEN RETURN jsonb_build_object('error',404);END IF;
   IF op='revokeProvider' THEN
     claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
     IF claim.state='committed' THEN
       IF pa.revision<>claim.result_revision THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
       RETURN arama.b606_provider_view(pa);
     END IF;
   END IF;
   IF pa.revision::text IS DISTINCT FROM body->>'revision' THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale';END IF;
   IF pa.revoked_at IS NOT NULL THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
   SELECT COALESCE(array_agg(a.id ORDER BY a.id),'{}') INTO ids FROM arama.appointment a WHERE a.service_id=pa.service_id AND a.site_id=pa.site_id AND a.practitioner_id=pa.practitioner_id AND a.state IN ('scheduled','confirmed','in_progress') AND a.ends_at>statement_timestamp();
   IF op='previewProviderRevoke' THEN
     show_ids=arama.b603_staff(sess.account_id,ctx.id,'schedule.agenda.read',w.id,site_key,ARRAY['M','T']);
     RETURN arama.b606_impact(ids,show_ids)||jsonb_build_object('revision',pa.revision::text);
   END IF;
   IF cardinality(ids)>0 THEN RAISE EXCEPTION USING ERRCODE='AR406',MESSAGE='Unavailable';END IF;
   UPDATE arama.service_provider_assignment SET revoked_at=statement_timestamp(),revision=revision+1 WHERE id=pa.id RETURNING * INTO pa;
   PERFORM arama.b603_commit(claim.id,pa.id,pa.revision);PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'service.manage.provider.revoke',pa.id,correlation);
   RETURN arama.b606_provider_view(pa);
 END IF;
 RETURN jsonb_build_object('error',404);
END $$;

CREATE FUNCTION b606_expire_due(r arama.booking_request,a uuid,c uuid,correlation uuid) RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE changed uuid;
BEGIN
 UPDATE arama.booking_request SET state='expired',revision=revision+1 WHERE id=r.id AND state='pending' AND expires_at<=statement_timestamp() RETURNING id INTO changed;
 IF changed IS NULL THEN RETURN false;END IF;
 INSERT INTO arama.booking_decision(workspace_id,request_id,actor_account_id,actor_context_id,decision,reason) VALUES(r.workspace_id,r.id,a,c,'expired','deadline_elapsed');
 PERFORM arama.b603_audit(a,c,r.workspace_id,'booking_request.expire',r.id,correlation);RETURN true;
END $$;
CREATE FUNCTION b606_expiry(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session;ctx arama.actor_context;si arama.site;r arama.booking_request;claim arama.operation_record;p uuid;n int:=0;lim int;target uuid;site_key uuid;
BEGIN
 sess=arama.b603_authenticated(access_hash);IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401);END IF;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=context_key AND account_id=sess.account_id AND revoked_at IS NULL FOR SHARE;
 target=(body->>'id')::uuid;site_key=(body->>'siteId')::uuid;
 IF op='schExpireRequest' THEN
   SELECT * INTO r FROM arama.booking_request WHERE id=target AND workspace_id=ctx.workspace_id;
   IF r.id IS NULL THEN RETURN jsonb_build_object('error',404);END IF;site_key=r.site_id;
   SELECT practitioner_id INTO p FROM arama.appointment WHERE id=r.appointment_id;
   IF ctx.role IN ('P','G') THEN
     IF r.initiator_id<>sess.account_id OR NOT arama.b605_request_authority(sess.account_id,ctx.id,r.record_id,r.site_id,'booking_request.read',p) THEN RETURN jsonb_build_object('error',404);END IF;
   ELSIF NOT arama.b605_request_authority(sess.account_id,ctx.id,r.record_id,r.site_id,'booking_request.decide',p) THEN RETURN jsonb_build_object('error',404);END IF;
 ELSE
   IF (ctx.role='T' AND NOT EXISTS(SELECT 1 FROM arama.workspace w WHERE w.id=ctx.workspace_id AND w.kind='private_practice' AND w.owner_account_id=sess.account_id)) OR NOT arama.b603_staff(sess.account_id,ctx.id,'booking_request.decide',ctx.workspace_id,site_key,ARRAY['R','M','T']) THEN RETURN jsonb_build_object('error',404);END IF;
 END IF;
 SELECT * INTO si FROM arama.site WHERE id=site_key AND workspace_id=ctx.workspace_id AND state='active';
 IF ctx.id IS NULL OR si.id IS NULL THEN RETURN jsonb_build_object('error',404);END IF;
 claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
 IF op='schExpireRequest' THEN
   SELECT * INTO r FROM arama.booking_request WHERE id=target FOR UPDATE;
   IF claim.state='committed' THEN
     IF r.revision<>claim.result_revision THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
     RETURN arama.b605_request_view(r);
   END IF;
   IF r.revision::text IS DISTINCT FROM body->>'revision' THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale';END IF;
   IF r.state<>'pending' OR r.expires_at IS NULL OR r.expires_at>statement_timestamp() THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
   IF NOT arama.b606_expire_due(r,sess.account_id,ctx.id,correlation) THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
   SELECT * INTO r FROM arama.booking_request WHERE id=target;
   PERFORM arama.b603_commit(claim.id,r.id,r.revision);RETURN arama.b605_request_view(r);
 END IF;
 IF claim.state='committed' THEN RETURN jsonb_build_object('expiredCount',claim.result_revision);END IF;
 lim=LEAST(100,GREATEST(1,COALESCE((body->>'limit')::int,30)));
 -- Only R/M site authority (no case data). Do not acquire provider locks
 -- after request locks; this transition only competes on the request row.
 FOR r IN SELECT * FROM arama.booking_request br WHERE br.site_id=si.id AND br.state='pending' AND br.expires_at<=statement_timestamp() ORDER BY br.expires_at,br.id LIMIT lim FOR UPDATE SKIP LOCKED LOOP
   IF arama.b606_expire_due(r,sess.account_id,ctx.id,correlation) THEN n=n+1;END IF;
 END LOOP;
 PERFORM arama.b603_commit(claim.id,si.id,n);RETURN jsonb_build_object('expiredCount',n);
END $$;

CREATE FUNCTION b606_permissions(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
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
      OR grant_actions&&revoke_actions OR NOT ((grant_actions||revoke_actions) <@ ARRAY['workspace.read','membership.read','patient.record.create','patient.record.search','patient.identity.read','patient.record.update','service.read','schedule.agenda.read','schedule.availability.preview','schedule.shift.read','schedule.shift.change','appointment.create','appointment.cancel_scope','appointment.confirm','appointment.reschedule_scope','appointment.arrival.record','appointment.clinical.start','appointment.clinical.complete','booking_request.read','booking_request.create','booking_request.decide','booking_request.withdraw'])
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
       IF action_key IN ('appointment.clinical.start','appointment.clinical.complete','booking_request.create','booking_request.withdraw') THEN
         -- Same explicit delegation authority as the M016 invitation path.
         IF NOT arama.b603_staff(sess.account_id,ctx.id,'membership.grant_revoke',w.id,site_key,ARRAY['M']) THEN RETURN jsonb_build_object('error',403);END IF;
       ELSIF NOT arama.b603_staff(sess.account_id,ctx.id,action_key,w.id,site_key,ARRAY['M']) THEN RETURN jsonb_build_object('error',403);END IF;
       IF action_key=ANY(grant_actions) AND ((action_key IN ('appointment.clinical.start','appointment.clinical.complete') AND EXISTS(SELECT 1 FROM arama.actor_context c WHERE c.membership_id=member.id AND c.revoked_at IS NULL AND c.role='R')) OR (action_key IN ('appointment.arrival.record','patient.record.search','patient.record.update') AND EXISTS(SELECT 1 FROM arama.actor_context c WHERE c.membership_id=member.id AND c.revoked_at IS NULL AND c.role='T'))) THEN RETURN jsonb_build_object('error',422);END IF;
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

SET LOCAL ROLE arama_iam_owner;
CREATE OR REPLACE FUNCTION arama.b605_request_view(r arama.booking_request) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_strip_nulls(jsonb_build_object('id',r.id,'recordId',r.record_id,'siteId',r.site_id,'appointmentId',r.appointment_id,'state',r.state,'kind',r.kind,'desiredWindows',r.desired_windows,'reason',r.reason,'revision',r.revision::text,'expiresAt',r.expires_at,'isDue',r.state='pending' AND r.expires_at<=statement_timestamp(),'resultAppointmentId',(SELECT result_appointment_id FROM arama.booking_decision WHERE request_id=r.id)))
$$;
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
SET LOCAL ROLE arama_migration_owner;

CREATE FUNCTION b606_dispatch(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session;result jsonb;pa arama.service_provider_assignment;
BEGIN
 -- Scope does not come from lock acquisition; each command still checks
 -- its exact session/context/record/action. Lock before all resource rows.
 IF op LIKE 'sch%' OR op IN ('updateService','previewService','assignProvider','revokeProvider','previewProviderRevoke','membershipPermissions','revokeMembership') THEN
   sess=arama.b603_authenticated(access_hash);IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401);END IF;
   IF op IN ('schTravelCreate','schTravelUpdate','updateService','revokeProvider','membershipPermissions','revokeMembership') THEN
     PERFORM pg_advisory_xact_lock(60604,1);
   ELSE PERFORM pg_advisory_xact_lock_shared(60604,1);END IF;
 END IF;
 IF op='schShiftPreview' THEN RETURN arama.b606_shift_preview(access_hash,context_key,body);END IF;
 IF op IN ('schExceptionList','schExceptionCreate','schExceptionUpdate','schExceptionRevoke') THEN RETURN arama.b606_exception(op,access_hash,context_key,body,correlation);END IF;
 IF op IN ('schBlockList','schBlockUpdate','schBlockRevoke') THEN RETURN arama.b606_block(op,access_hash,context_key,body,correlation);END IF;
 IF op IN ('schTravelGet','schTravelPreview','schTravelCreate','schTravelUpdate') THEN RETURN arama.b606_travel(op,access_hash,context_key,body,correlation);END IF;
 IF op IN ('schExpireRequest','schExpireDue') THEN RETURN arama.b606_expiry(op,access_hash,context_key,body,correlation);END IF;
 IF op LIKE 'sch%' THEN RETURN arama.b605_schedule(op,access_hash,context_key,body,correlation);END IF;
 IF op IN ('adminServices','updateService','previewService','listProviders','previewProviderRevoke','revokeProvider') THEN RETURN arama.b606_catalog(op,access_hash,context_key,body,correlation);END IF;
 IF op='membershipPermissions' THEN RETURN arama.b606_permissions(op,access_hash,context_key,body,correlation);END IF;
 IF op='assignProvider' THEN
   result=arama.b603d_tenant(op,access_hash,context_key,body,correlation);
   IF result?'error' THEN RETURN result;END IF;
   SELECT * INTO pa FROM arama.service_provider_assignment WHERE id=(result->>'id')::uuid AND revoked_at IS NULL;
   IF pa.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
   RETURN arama.b606_provider_view(pa);
 END IF;
 RETURN arama.b603d_tenant(op,access_hash,context_key,body,correlation);
END $$;
GRANT EXECUTE ON FUNCTION b606_dispatch(text,bytea,uuid,jsonb,uuid) TO arama_api_tenant;
DO $$ DECLARE f record; BEGIN
 FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='arama' AND p.proname LIKE 'b606_%' LOOP
   EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',f.sig);
   EXECUTE format('ALTER FUNCTION %s OWNER TO arama_iam_owner',f.sig);
 END LOOP;
END $$;
SET LOCAL ROLE arama_iam_owner;
REVOKE EXECUTE ON FUNCTION arama.b605_schedule(text,bytea,uuid,jsonb,uuid),arama.b603d_tenant(text,bytea,uuid,jsonb,uuid) FROM arama_api_tenant;
SET LOCAL ROLE arama_migration_owner;
REVOKE CREATE ON SCHEMA arama FROM arama_iam_owner;
INSERT INTO arama_meta.schema_health(stage) VALUES('B06-04c');
