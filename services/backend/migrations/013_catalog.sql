-- B06-03b catalog: site-bound services and verified self-owned professional profile.
SET LOCAL search_path=arama,pg_catalog;
GRANT CREATE ON SCHEMA arama TO arama_iam_owner;
CREATE TABLE site_service (
 service_id uuid PRIMARY KEY,
 workspace_id uuid NOT NULL REFERENCES workspace(id),
 site_id uuid NOT NULL,
 FOREIGN KEY(workspace_id,service_id) REFERENCES service_offering(workspace_id,id),
 FOREIGN KEY(workspace_id,site_id) REFERENCES site(workspace_id,id)
);
ALTER TABLE site_service ENABLE ROW LEVEL SECURITY;
ALTER TABLE site_service FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON site_service TO arama_migration_owner USING(true) WITH CHECK(true);
GRANT SELECT,INSERT ON site_service TO arama_iam_owner;
CREATE POLICY iam_select ON site_service FOR SELECT TO arama_iam_owner USING(true);
CREATE POLICY iam_insert ON site_service FOR INSERT TO arama_iam_owner WITH CHECK(true);
GRANT SELECT,INSERT,UPDATE ON service_offering TO arama_iam_owner;
CREATE POLICY iam_select ON service_offering FOR SELECT TO arama_iam_owner USING(true);
CREATE POLICY iam_insert ON service_offering FOR INSERT TO arama_iam_owner WITH CHECK(true);
CREATE POLICY iam_update ON service_offering FOR UPDATE TO arama_iam_owner USING(true) WITH CHECK(true);
GRANT SELECT,INSERT ON service_provider_assignment TO arama_iam_owner;
CREATE POLICY iam_select ON service_provider_assignment FOR SELECT TO arama_iam_owner USING(true);
CREATE POLICY iam_insert ON service_provider_assignment FOR INSERT TO arama_iam_owner WITH CHECK(true);
-- M011 allowed row locks, not actual profile updates. Only specialties/revision are mutable here.
CREATE POLICY iam_edit_specialties ON practitioner_profile FOR UPDATE TO arama_iam_owner USING(true) WITH CHECK(true);
-- The old grant was solely for the profile row lock: narrow to editable columns.
REVOKE UPDATE ON practitioner_profile FROM arama_iam_owner;
GRANT UPDATE(specialties,revision) ON practitioner_profile TO arama_iam_owner;

-- Existing owner memberships from M011 receive the same explicit baseline as new ones.
INSERT INTO permission_grant(workspace_id,membership_id,action_id,grantor_account_id)
SELECT w.id,m.id,act,w.owner_account_id FROM workspace w JOIN membership m ON m.workspace_id=w.id AND m.account_id=w.owner_account_id
CROSS JOIN unnest(ARRAY['service.read','service.manage','practitioner.profile.read','practitioner.profile.update']) AS a(act)
WHERE w.kind='private_practice' AND w.state='active' AND m.state='active'
 AND NOT EXISTS(SELECT 1 FROM permission_grant g WHERE g.membership_id=m.id AND g.action_id=act);

CREATE FUNCTION b603c_service_view(s arama.service_offering) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',s.id,'name',s.name,'modality',s.modality,'durationsMinutes',s.duration_minutes,'revision',s.revision::text)
$$;
CREATE FUNCTION b603c_identity(op text,access_hash bytea,body jsonb,correlation uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog AS $$
DECLARE result jsonb; sess arama.session; m arama.membership; act text;
BEGIN
 IF op<>'privatePractice' THEN RETURN jsonb_build_object('error',404); END IF;
 result=arama.b603_identity(op,access_hash,body,correlation);
 IF result?'error' THEN RETURN result; END IF;
 sess=arama.b603_authenticated(access_hash);
 SELECT * INTO m FROM arama.membership WHERE workspace_id=(result->>'id')::uuid AND account_id=sess.account_id AND state='active' FOR UPDATE;
 IF m.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='AR404',MESSAGE='Unavailable'; END IF;
 FOREACH act IN ARRAY ARRAY['service.read','service.manage','practitioner.profile.read','practitioner.profile.update'] LOOP
   -- Do not silently restore a revoked capability on idempotent retry.
   IF NOT EXISTS(SELECT 1 FROM arama.permission_grant WHERE membership_id=m.id AND action_id=act) THEN
     INSERT INTO arama.permission_grant(workspace_id,membership_id,action_id,grantor_account_id) VALUES(m.workspace_id,m.id,act,sess.account_id);
   END IF;
 END LOOP;
 RETURN result;
END $$;

CREATE FUNCTION b603c_catalog(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session; ctx arama.actor_context; w arama.workspace; target uuid:=(body->>'id')::uuid;
 pp arama.practitioner_profile; person_name text; target_ctx arama.actor_context; svc arama.service_offering; site_key uuid; si uuid;
 claim arama.operation_record; acts text[]; durations integer[]; m arama.membership; provider uuid; starts_at timestamptz;
 page_limit integer; cursor_key uuid; result jsonb; allowed boolean:=false; is_owner boolean;
BEGIN
 sess=arama.b603_authenticated(access_hash);
 IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401); END IF;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=context_key AND account_id=sess.account_id AND revoked_at IS NULL FOR SHARE;
 IF ctx.id IS NULL THEN RETURN jsonb_build_object('error',404); END IF;
 SELECT * INTO w FROM arama.workspace WHERE id=ctx.workspace_id AND state='active';
 IF w.id IS NULL THEN RETURN jsonb_build_object('error',404); END IF;
 is_owner=ctx.role='T' AND w.kind='private_practice' AND w.owner_account_id=sess.account_id;
 IF op IN ('readProfile','updateProfile') THEN
   SELECT * INTO pp FROM arama.practitioner_profile WHERE id=target AND professional_state='verified' FOR SHARE;
   IF pp.id IS NULL OR ctx.role NOT IN ('T','R','M') THEN RETURN jsonb_build_object('error',404); END IF;
   IF op='updateProfile' THEN
     IF ctx.role<>'T' OR NOT EXISTS(SELECT 1 FROM arama.account WHERE id=sess.account_id AND person_id=pp.person_id)
       OR NOT arama.b603_staff(sess.account_id,ctx.id,'practitioner.profile.update',w.id,ctx.site_id,ARRAY['T'])
     THEN RETURN jsonb_build_object('error',404); END IF;
     -- Credential/profession changes require separate requalification, never profile edit.
     IF body->>'profession' IS DISTINCT FROM pp.profession THEN RETURN jsonb_build_object('error',422); END IF;
     claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
     IF claim.state='committed' THEN
       IF pp.revision<>claim.result_revision THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
     ELSE
       acts=ARRAY(SELECT jsonb_array_elements_text(body->'specialties'));
       UPDATE arama.practitioner_profile SET specialties=acts,revision=revision+1 WHERE id=pp.id AND revision::text=body->>'revision' RETURNING * INTO pp;
       IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale revision'; END IF;
       PERFORM arama.b603_commit(claim.id,pp.id,pp.revision);
       PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'practitioner.profile.update',pp.id,correlation);
     END IF;
   ELSE
     -- Only professional profiles with active therapist context in the caller's common site.
     FOR target_ctx IN SELECT c.* FROM arama.actor_context c JOIN arama.account a ON a.id=c.account_id
       WHERE c.workspace_id=w.id AND c.role='T' AND c.revoked_at IS NULL AND a.person_id=pp.person_id LOOP
       FOR si IN SELECT id FROM arama.site WHERE workspace_id=w.id AND state='active' LOOP
         IF arama.b603_staff(sess.account_id,ctx.id,'practitioner.profile.read',w.id,si,ARRAY['T','R','M'])
           AND arama.b603_staff(target_ctx.account_id,target_ctx.id,'workspace.read',w.id,si,ARRAY['T'])
         THEN allowed=true; EXIT; END IF;
       END LOOP;
       EXIT WHEN allowed;
     END LOOP;
     IF NOT allowed THEN RETURN jsonb_build_object('error',404); END IF;
   END IF;
   SELECT display_name INTO person_name FROM arama.person WHERE id=pp.person_id;
   RETURN jsonb_build_object('id',pp.id,'displayName',person_name,'profession',pp.profession,'specialties',pp.specialties,'revision',pp.revision::text);
 END IF;

 IF op IN ('services','createService') THEN site_key=target;
 ELSE
   SELECT s.site_id INTO site_key FROM arama.site_service s WHERE s.service_id=target AND s.workspace_id=w.id;
   SELECT * INTO svc FROM arama.service_offering WHERE id=target AND workspace_id=w.id;
   IF svc.id IS NULL THEN RETURN jsonb_build_object('error',404); END IF;
 END IF;
 IF site_key IS NULL OR NOT EXISTS(SELECT 1 FROM arama.site WHERE id=site_key AND workspace_id=w.id AND state='active') THEN RETURN jsonb_build_object('error',404); END IF;
 IF op='services' THEN
   IF NOT arama.b603_staff(sess.account_id,ctx.id,'service.read',w.id,site_key,ARRAY['M','R','T','F']) THEN RETURN jsonb_build_object('error',404); END IF;
   page_limit=LEAST(100,GREATEST(1,COALESCE((body->>'limit')::integer,30)));cursor_key=(body->>'cursor')::uuid;
   SELECT COALESCE(jsonb_agg(item ORDER BY id),'[]'::jsonb) INTO result FROM (
     SELECT s.id,arama.b603c_service_view(s) item FROM arama.service_offering s JOIN arama.site_service link ON link.workspace_id=s.workspace_id AND link.service_id=s.id
     WHERE link.site_id=site_key AND s.workspace_id=w.id AND s.active AND (cursor_key IS NULL OR s.id>cursor_key) ORDER BY s.id LIMIT page_limit+1
   ) q;
   RETURN arama.b603_page(result,page_limit);
 END IF;
 IF ctx.role<>'M' AND NOT is_owner THEN RETURN jsonb_build_object('error',404); END IF;
 IF NOT arama.b603_staff(sess.account_id,ctx.id,'service.manage',w.id,site_key,ARRAY['M','T']) THEN RETURN jsonb_build_object('error',404); END IF;
 IF op='createService' THEN
   durations=ARRAY(SELECT jsonb_array_elements_text(body->'durationsMinutes')::integer);
   IF cardinality(durations)<1 OR NOT durations <@ ARRAY[30,45,60,90] OR cardinality(durations)<>(SELECT count(DISTINCT value) FROM unnest(durations) x(value)) THEN RETURN jsonb_build_object('error',422); END IF;
   claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
   IF claim.state='committed' THEN
     SELECT * INTO svc FROM arama.service_offering WHERE id=claim.result_resource_id AND workspace_id=w.id;
     IF svc.revision IS DISTINCT FROM claim.result_revision THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
   ELSE
     INSERT INTO arama.service_offering(workspace_id,name,category,modality,duration_minutes) VALUES(w.id,body->>'name',body->>'category',body->>'modality',durations) RETURNING * INTO svc;
     INSERT INTO arama.site_service(workspace_id,service_id,site_id) VALUES(w.id,svc.id,site_key);
     PERFORM arama.b603_commit(claim.id,svc.id,svc.revision);
     PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'service.manage.create',svc.id,correlation);
   END IF;
   RETURN arama.b603c_service_view(svc);
 ELSIF op='updateService' THEN
   SELECT * INTO svc FROM arama.service_offering WHERE id=target AND workspace_id=w.id FOR UPDATE;
   -- Changing duration/availability may invalidate scheduling. B06-04 must implement
   -- coordinated impact checks before these two fields can actually change.
   IF (body?'active' AND (body->>'active')::boolean IS DISTINCT FROM svc.active)
     OR (body?'durationsMinutes' AND ARRAY(SELECT jsonb_array_elements_text(body->'durationsMinutes')::integer) IS DISTINCT FROM svc.duration_minutes)
   THEN RETURN jsonb_build_object('error',422); END IF;
   claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
   IF claim.state='committed' THEN
     IF svc.revision<>claim.result_revision THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
   ELSE
     IF svc.revision::text IS DISTINCT FROM body->>'revision' THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale revision'; END IF;
     UPDATE arama.service_offering SET name=COALESCE(body->>'name',name),revision=revision+1 WHERE id=svc.id RETURNING * INTO svc;
     PERFORM arama.b603_commit(claim.id,svc.id,svc.revision);
     PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'service.manage.update',svc.id,correlation);
   END IF;
   RETURN arama.b603c_service_view(svc);
 ELSIF op='assignProvider' THEN
   IF (body->>'siteId')::uuid IS DISTINCT FROM site_key OR NOT svc.active THEN RETURN jsonb_build_object('error',404); END IF;
   SELECT * INTO m FROM arama.membership WHERE id=(body->>'membershipId')::uuid AND workspace_id=w.id FOR SHARE;
   SELECT * INTO pp FROM arama.practitioner_profile WHERE id=(body->>'practitionerId')::uuid AND professional_state='verified' FOR SHARE;
   IF m.id IS NULL OR pp.id IS NULL OR NOT EXISTS(SELECT 1 FROM arama.account WHERE id=m.account_id AND person_id=pp.person_id) THEN RETURN jsonb_build_object('error',404); END IF;
   FOR target_ctx IN SELECT * FROM arama.actor_context WHERE membership_id=m.id AND account_id=m.account_id AND role='T' AND revoked_at IS NULL LOOP
     IF arama.b603_staff(m.account_id,target_ctx.id,'workspace.read',w.id,site_key,ARRAY['T']) THEN allowed=true; EXIT; END IF;
   END LOOP;
   IF NOT allowed THEN RETURN jsonb_build_object('error',404); END IF;
   starts_at=(body->>'startsAt')::timestamptz;
   IF starts_at IS NULL THEN RETURN jsonb_build_object('error',400); END IF;
   claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
   IF claim.state='committed' THEN RETURN jsonb_build_object('id',claim.result_resource_id); END IF;
   PERFORM pg_advisory_xact_lock(hashtextextended(svc.id::text||m.id::text,6036));
   IF EXISTS(SELECT 1 FROM arama.service_provider_assignment WHERE service_id=svc.id AND membership_id=m.id AND practitioner_id=pp.id AND site_id=site_key AND revoked_at IS NULL AND (valid_until IS NULL OR valid_until>statement_timestamp())) THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Already assigned'; END IF;
   INSERT INTO arama.service_provider_assignment(workspace_id,service_id,site_id,membership_id,practitioner_id,valid_from)
   VALUES(w.id,svc.id,site_key,m.id,pp.id,starts_at) RETURNING id INTO provider;
   PERFORM arama.b603_commit(claim.id,provider,NULL);
   PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'service.manage.provider',provider,correlation);
   RETURN jsonb_build_object('id',provider);
 END IF;
 RETURN jsonb_build_object('error',404);
END $$;

REVOKE ALL ON FUNCTION b603c_service_view(arama.service_offering) FROM PUBLIC;
ALTER FUNCTION b603c_service_view(arama.service_offering) OWNER TO arama_iam_owner;
REVOKE ALL ON FUNCTION b603c_identity(text,bytea,jsonb,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION b603c_identity(text,bytea,jsonb,uuid) TO arama_api_identity;
ALTER FUNCTION b603c_identity(text,bytea,jsonb,uuid) OWNER TO arama_iam_owner;
REVOKE ALL ON FUNCTION b603c_catalog(text,bytea,uuid,jsonb,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION b603c_catalog(text,bytea,uuid,jsonb,uuid) TO arama_api_tenant;
ALTER FUNCTION b603c_catalog(text,bytea,uuid,jsonb,uuid) OWNER TO arama_iam_owner;
REVOKE CREATE ON SCHEMA arama FROM arama_iam_owner;
INSERT INTO arama_meta.schema_health(stage) VALUES ('B06-03b-catalog');
