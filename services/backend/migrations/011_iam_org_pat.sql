-- B06-03 additive migration: privileged, reviewed commands only.
SET LOCAL search_path=arama,pg_catalog;
GRANT USAGE, CREATE ON SCHEMA arama TO arama_iam_owner;
GRANT USAGE ON SCHEMA arama TO arama_api_identity,arama_api_tenant;
GRANT SELECT (id,person_id,verified_at,revoked_at) ON contact_point TO arama_iam_owner;
CREATE POLICY iam_select ON contact_point FOR SELECT TO arama_iam_owner USING (true);
-- Replace the B06-02 GUC-only read proof with token-bound routines.
REVOKE SELECT (id,kind,name,state,revision) ON workspace FROM arama_api_tenant;
REVOKE SELECT (id,workspace_id,name,timezone,location_type,state,revision) ON site FROM arama_api_tenant;
SET LOCAL ROLE arama_policy_owner;
REVOKE EXECUTE ON FUNCTION arama.staff_workspace_read(uuid,uuid) FROM arama_api_tenant;
SET LOCAL ROLE arama_migration_owner;
CREATE UNIQUE INDEX private_workspace_one_owner ON workspace(owner_account_id) WHERE kind='private_practice' AND state<>'archived';
CREATE INDEX challenge_recipient_recent ON auth_challenge(recipient_digest,created_at);
CREATE INDEX context_account ON actor_context(account_id) WHERE revoked_at IS NULL;
CREATE INDEX staff_scope_lookup ON membership_scope(membership_id,site_id) WHERE revoked_at IS NULL;
CREATE INDEX staff_permission_lookup ON permission_grant(membership_id,action_id,site_id) WHERE revoked_at IS NULL;
GRANT SELECT ON account TO arama_iam_owner;
CREATE POLICY iam_select ON account FOR SELECT TO arama_iam_owner USING (true);
GRANT UPDATE ON account TO arama_iam_owner;
CREATE POLICY iam_update ON account FOR UPDATE TO arama_iam_owner USING (true) WITH CHECK (true);
GRANT SELECT ON actor_context TO arama_iam_owner;
CREATE POLICY iam_select ON actor_context FOR SELECT TO arama_iam_owner USING (true);
GRANT INSERT ON actor_context TO arama_iam_owner;
CREATE POLICY iam_insert ON actor_context FOR INSERT TO arama_iam_owner WITH CHECK (true);
GRANT UPDATE ON actor_context TO arama_iam_owner;
CREATE POLICY iam_update ON actor_context FOR UPDATE TO arama_iam_owner USING (true) WITH CHECK (true);
GRANT INSERT ON audit_event TO arama_iam_owner;
CREATE POLICY iam_insert ON audit_event FOR INSERT TO arama_iam_owner WITH CHECK (true);
GRANT SELECT ON auth_challenge TO arama_iam_owner;
CREATE POLICY iam_select ON auth_challenge FOR SELECT TO arama_iam_owner USING (true);
GRANT INSERT ON auth_challenge TO arama_iam_owner;
CREATE POLICY iam_insert ON auth_challenge FOR INSERT TO arama_iam_owner WITH CHECK (true);
GRANT UPDATE ON auth_challenge TO arama_iam_owner;
CREATE POLICY iam_update ON auth_challenge FOR UPDATE TO arama_iam_owner USING (true) WITH CHECK (true);
GRANT SELECT ON care_case TO arama_iam_owner;
CREATE POLICY iam_select ON care_case FOR SELECT TO arama_iam_owner USING (true);
GRANT INSERT ON care_case TO arama_iam_owner;
CREATE POLICY iam_insert ON care_case FOR INSERT TO arama_iam_owner WITH CHECK (true);
GRANT SELECT ON care_team_assignment TO arama_iam_owner;
CREATE POLICY iam_select ON care_team_assignment FOR SELECT TO arama_iam_owner USING (true);
GRANT INSERT ON care_team_assignment TO arama_iam_owner;
CREATE POLICY iam_insert ON care_team_assignment FOR INSERT TO arama_iam_owner WITH CHECK (true);
GRANT SELECT ON credential TO arama_iam_owner;
CREATE POLICY iam_select ON credential FOR SELECT TO arama_iam_owner USING (true);
GRANT INSERT ON identity_link_review TO arama_iam_owner;
CREATE POLICY iam_insert ON identity_link_review FOR INSERT TO arama_iam_owner WITH CHECK (true);
GRANT SELECT ON invitation TO arama_iam_owner;
CREATE POLICY iam_select ON invitation FOR SELECT TO arama_iam_owner USING (true);
GRANT INSERT ON invitation TO arama_iam_owner;
CREATE POLICY iam_insert ON invitation FOR INSERT TO arama_iam_owner WITH CHECK (true);
GRANT UPDATE ON invitation TO arama_iam_owner;
CREATE POLICY iam_update ON invitation FOR UPDATE TO arama_iam_owner USING (true) WITH CHECK (true);
GRANT SELECT ON membership TO arama_iam_owner;
CREATE POLICY iam_select ON membership FOR SELECT TO arama_iam_owner USING (true);
GRANT INSERT ON membership TO arama_iam_owner;
CREATE POLICY iam_insert ON membership FOR INSERT TO arama_iam_owner WITH CHECK (true);
GRANT UPDATE ON membership TO arama_iam_owner;
CREATE POLICY iam_update ON membership FOR UPDATE TO arama_iam_owner USING (true) WITH CHECK (true);
GRANT SELECT ON membership_scope TO arama_iam_owner;
CREATE POLICY iam_select ON membership_scope FOR SELECT TO arama_iam_owner USING (true);
GRANT INSERT ON membership_scope TO arama_iam_owner;
CREATE POLICY iam_insert ON membership_scope FOR INSERT TO arama_iam_owner WITH CHECK (true);
GRANT SELECT ON operation_record TO arama_iam_owner;
CREATE POLICY iam_select ON operation_record FOR SELECT TO arama_iam_owner USING (true);
GRANT INSERT ON operation_record TO arama_iam_owner;
CREATE POLICY iam_insert ON operation_record FOR INSERT TO arama_iam_owner WITH CHECK (true);
GRANT UPDATE ON operation_record TO arama_iam_owner;
CREATE POLICY iam_update ON operation_record FOR UPDATE TO arama_iam_owner USING (true) WITH CHECK (true);
GRANT SELECT ON patient_access_grant TO arama_iam_owner;
CREATE POLICY iam_select ON patient_access_grant FOR SELECT TO arama_iam_owner USING (true);
GRANT UPDATE ON patient_access_grant TO arama_iam_owner;
CREATE POLICY iam_update ON patient_access_grant FOR UPDATE TO arama_iam_owner USING (true) WITH CHECK (true);
GRANT SELECT ON patient_grant_scope TO arama_iam_owner;
CREATE POLICY iam_select ON patient_grant_scope FOR SELECT TO arama_iam_owner USING (true);
GRANT SELECT ON patient_record TO arama_iam_owner;
CREATE POLICY iam_select ON patient_record FOR SELECT TO arama_iam_owner USING (true);
GRANT INSERT ON patient_record TO arama_iam_owner;
CREATE POLICY iam_insert ON patient_record FOR INSERT TO arama_iam_owner WITH CHECK (true);
GRANT UPDATE ON patient_record TO arama_iam_owner;
CREATE POLICY iam_update ON patient_record FOR UPDATE TO arama_iam_owner USING (true) WITH CHECK (true);
GRANT SELECT ON patient_site_access TO arama_iam_owner;
CREATE POLICY iam_select ON patient_site_access FOR SELECT TO arama_iam_owner USING (true);
GRANT INSERT ON patient_site_access TO arama_iam_owner;
CREATE POLICY iam_insert ON patient_site_access FOR INSERT TO arama_iam_owner WITH CHECK (true);
GRANT SELECT ON patient_subject TO arama_iam_owner;
CREATE POLICY iam_select ON patient_subject FOR SELECT TO arama_iam_owner USING (true);
GRANT INSERT ON patient_subject TO arama_iam_owner;
CREATE POLICY iam_insert ON patient_subject FOR INSERT TO arama_iam_owner WITH CHECK (true);
GRANT SELECT ON permission_grant TO arama_iam_owner;
CREATE POLICY iam_select ON permission_grant FOR SELECT TO arama_iam_owner USING (true);
GRANT INSERT ON permission_grant TO arama_iam_owner;
CREATE POLICY iam_insert ON permission_grant FOR INSERT TO arama_iam_owner WITH CHECK (true);
GRANT UPDATE ON permission_grant TO arama_iam_owner;
CREATE POLICY iam_update ON permission_grant FOR UPDATE TO arama_iam_owner USING (true) WITH CHECK (true);
GRANT SELECT ON person TO arama_iam_owner;
CREATE POLICY iam_select ON person FOR SELECT TO arama_iam_owner USING (true);
GRANT INSERT ON person TO arama_iam_owner;
CREATE POLICY iam_insert ON person FOR INSERT TO arama_iam_owner WITH CHECK (true);
GRANT UPDATE ON person TO arama_iam_owner;
CREATE POLICY iam_update ON person FOR UPDATE TO arama_iam_owner USING (true) WITH CHECK (true);
GRANT SELECT ON practitioner_profile TO arama_iam_owner;
CREATE POLICY iam_select ON practitioner_profile FOR SELECT TO arama_iam_owner USING (true);
GRANT UPDATE (id) ON practitioner_profile TO arama_iam_owner;
CREATE POLICY iam_update ON practitioner_profile FOR UPDATE TO arama_iam_owner USING (true) WITH CHECK (false);
GRANT INSERT ON resource_guard TO arama_iam_owner;
CREATE POLICY iam_insert ON resource_guard FOR INSERT TO arama_iam_owner WITH CHECK (true);
GRANT SELECT ON session TO arama_iam_owner;
CREATE POLICY iam_select ON session FOR SELECT TO arama_iam_owner USING (true);
GRANT INSERT ON session TO arama_iam_owner;
CREATE POLICY iam_insert ON session FOR INSERT TO arama_iam_owner WITH CHECK (true);
GRANT UPDATE ON session TO arama_iam_owner;
CREATE POLICY iam_update ON session FOR UPDATE TO arama_iam_owner USING (true) WITH CHECK (true);
GRANT SELECT ON session_rotation TO arama_iam_owner;
CREATE POLICY iam_select ON session_rotation FOR SELECT TO arama_iam_owner USING (true);
GRANT INSERT ON session_rotation TO arama_iam_owner;
CREATE POLICY iam_insert ON session_rotation FOR INSERT TO arama_iam_owner WITH CHECK (true);
GRANT SELECT ON site TO arama_iam_owner;
CREATE POLICY iam_select ON site FOR SELECT TO arama_iam_owner USING (true);
GRANT INSERT ON site TO arama_iam_owner;
CREATE POLICY iam_insert ON site FOR INSERT TO arama_iam_owner WITH CHECK (true);
GRANT UPDATE ON site TO arama_iam_owner;
CREATE POLICY iam_update ON site FOR UPDATE TO arama_iam_owner USING (true) WITH CHECK (true);
GRANT SELECT ON workspace TO arama_iam_owner;
CREATE POLICY iam_select ON workspace FOR SELECT TO arama_iam_owner USING (true);
GRANT INSERT ON workspace TO arama_iam_owner;
CREATE POLICY iam_insert ON workspace FOR INSERT TO arama_iam_owner WITH CHECK (true);
GRANT UPDATE ON workspace TO arama_iam_owner;
CREATE POLICY iam_update ON workspace FOR UPDATE TO arama_iam_owner USING (true) WITH CHECK (true);

-- B05 invitation lacks durable requested scope and acceptor. Add only intent metadata;
-- acceptance never creates patient grants or membership.
CREATE TABLE invitation_intent (
 invitation_id uuid PRIMARY KEY REFERENCES invitation(id),
 issuer_context_id uuid NOT NULL REFERENCES actor_context(id),
 action_ids text[] NOT NULL CHECK(cardinality(action_ids) BETWEEN 1 AND 100),
 accepted_account_id uuid REFERENCES account(id),
 accepted_at timestamptz,
 CHECK((accepted_account_id IS NULL)=(accepted_at IS NULL))
);
ALTER TABLE invitation_intent ENABLE ROW LEVEL SECURITY;
ALTER TABLE invitation_intent FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON invitation_intent TO arama_migration_owner USING (true) WITH CHECK(true);
GRANT SELECT,INSERT,UPDATE ON invitation_intent TO arama_iam_owner;
CREATE POLICY iam_select ON invitation_intent FOR SELECT TO arama_iam_owner USING(true);
CREATE POLICY iam_insert ON invitation_intent FOR INSERT TO arama_iam_owner WITH CHECK(true);
CREATE POLICY iam_update ON invitation_intent FOR UPDATE TO arama_iam_owner USING(true) WITH CHECK(true);

-- Private helpers never granted to runtime roles.
CREATE FUNCTION b603_authenticated(access_hash bytea) RETURNS arama.session
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE found arama.session;
BEGIN
 SELECT s.* INTO found FROM arama.session s JOIN arama.account a ON a.id=s.account_id
 WHERE s.access_digest=access_hash AND s.revoked_at IS NULL AND s.expires_at>statement_timestamp()
   AND a.state='active' FOR SHARE OF s,a;
 RETURN found;
END $$;

CREATE FUNCTION b603_staff(account_key uuid, context_key uuid, action_key text, workspace_key uuid, site_key uuid, roles text[])
RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
BEGIN
 PERFORM 1 FROM arama.actor_context c
 JOIN arama.membership m ON m.id=c.membership_id AND m.workspace_id=c.workspace_id AND m.account_id=c.account_id
 JOIN arama.workspace w ON w.id=m.workspace_id
 JOIN arama.account actor_account ON actor_account.id=c.account_id AND actor_account.state='active'
 JOIN arama.membership_scope sc ON sc.membership_id=m.id AND sc.workspace_id=m.workspace_id
 JOIN arama.permission_grant g ON g.membership_id=m.id AND g.workspace_id=m.workspace_id
 WHERE c.id=context_key AND c.account_id=account_key AND c.role=ANY(roles) AND c.revoked_at IS NULL
   AND c.workspace_id=workspace_key AND w.state='active'
   AND (c.role<>'T' OR EXISTS (SELECT 1 FROM arama.practitioner_profile pp WHERE pp.person_id=actor_account.person_id AND pp.professional_state='verified'))
   AND m.state='active' AND m.valid_from<=statement_timestamp() AND (m.valid_until IS NULL OR m.valid_until>statement_timestamp())
   AND sc.revoked_at IS NULL AND sc.valid_from<=statement_timestamp() AND (sc.valid_until IS NULL OR sc.valid_until>statement_timestamp())
   AND g.revoked_at IS NULL AND g.valid_from<=statement_timestamp() AND (g.valid_until IS NULL OR g.valid_until>statement_timestamp())
   AND g.action_id=action_key
   AND (site_key IS NULL OR c.site_id IS NULL OR c.site_id=site_key)
   AND (site_key IS NULL OR sc.site_id IS NULL OR sc.site_id=site_key)
   AND (site_key IS NULL OR g.site_id IS NULL OR g.site_id=site_key)
   AND (c.site_id IS NULL OR sc.site_id IS NULL OR c.site_id=sc.site_id)
   AND (c.site_id IS NULL OR g.site_id IS NULL OR c.site_id=g.site_id)
   AND (sc.site_id IS NULL OR g.site_id IS NULL OR sc.site_id=g.site_id)
   AND (COALESCE(site_key,c.site_id,sc.site_id,g.site_id) IS NULL OR EXISTS
     (SELECT 1 FROM arama.site si WHERE si.id=COALESCE(site_key,c.site_id,sc.site_id,g.site_id)
       AND si.workspace_id=workspace_key AND si.state='active'))
 LIMIT 1 FOR SHARE OF c,m,w,sc,g,actor_account;
 RETURN FOUND;
END $$;

CREATE FUNCTION b603_record_allowed(account_key uuid, context_key uuid, record_key uuid, action_key text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE rec arama.patient_record; ctx arama.actor_context; access_site uuid;
BEGIN
 SELECT * INTO rec FROM arama.patient_record WHERE id=record_key;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=context_key AND account_id=account_key
   AND workspace_id=rec.workspace_id AND revoked_at IS NULL;
 IF rec.id IS NULL OR ctx.id IS NULL THEN RETURN false; END IF;
 IF ctx.role IN ('P','G') THEN
   IF action_key<>'patient.identity.read' OR rec.state<>'active' OR ctx.record_id IS DISTINCT FROM record_key THEN RETURN false; END IF;
   PERFORM 1 FROM arama.patient_access_grant g JOIN arama.patient_grant_scope sc ON sc.grant_id=g.id AND sc.subject_id=g.subject_id
   WHERE g.id=ctx.patient_grant_id AND g.account_id=account_key AND g.subject_id=rec.subject_id
     AND g.kind=CASE ctx.role WHEN 'P' THEN 'self' ELSE 'caregiver' END
     AND g.revoked_at IS NULL AND g.valid_from<=statement_timestamp() AND (g.valid_until IS NULL OR g.valid_until>statement_timestamp())
     AND sc.workspace_id=rec.workspace_id AND sc.record_id=record_key AND sc.action_id=action_key
   FOR SHARE OF g,sc;
   RETURN FOUND;
 END IF;
 IF ctx.role NOT IN ('T','R','M') THEN RETURN false; END IF;
 -- Therapists may access records they registered or are assigned to, not entire clinic directories.
 IF ctx.role='T' AND rec.created_by<>account_key AND NOT EXISTS (
  SELECT 1 FROM arama.care_case cc JOIN arama.care_team_assignment ta ON ta.case_id=cc.id AND ta.workspace_id=cc.workspace_id
  JOIN arama.practitioner_profile pp ON pp.id=ta.practitioner_id JOIN arama.account a ON a.person_id=pp.person_id
  WHERE cc.record_id=rec.id AND cc.workspace_id=rec.workspace_id AND cc.state IN ('pending','active')
   AND ta.membership_id=ctx.membership_id AND a.id=account_key AND pp.professional_state='verified'
   AND ta.revoked_at IS NULL AND ta.valid_from<=statement_timestamp() AND (ta.valid_until IS NULL OR ta.valid_until>statement_timestamp())
 ) THEN RETURN false; END IF;
 FOR access_site IN SELECT ps.site_id FROM arama.patient_site_access ps
   WHERE ps.workspace_id=rec.workspace_id AND ps.record_id=record_key AND ps.revoked_at IS NULL
   AND ps.valid_from<=statement_timestamp() AND (ps.valid_until IS NULL OR ps.valid_until>statement_timestamp())
 LOOP
   IF arama.b603_staff(account_key,context_key,action_key,rec.workspace_id,access_site,ARRAY['T','R','M']) THEN RETURN true; END IF;
 END LOOP;
 RETURN false;
END $$;

CREATE FUNCTION b603_record_view(r arama.patient_record) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_strip_nulls(jsonb_build_object('id',r.id,'displayName',r.display_name,'birthDate',r.birth_date,
  'reportedAgeMonths',r.reported_age_months,'ageAsOf',r.age_as_of,'state',r.state,'revision',r.revision::text))
$$;
CREATE FUNCTION b603_workspace_view(w arama.workspace) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',w.id,'kind',w.kind,'name',w.name,'revision',w.revision::text)
$$;
CREATE FUNCTION b603_site_view(s arama.site) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',s.id,'name',s.name,'timezone',s.timezone,'locationType',s.location_type,'revision',s.revision::text)
$$;
CREATE FUNCTION b603_case_view(c arama.care_case) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',c.id,'recordId',c.record_id,'category',c.category,'state',c.state,'revision',c.revision::text)
$$;
CREATE FUNCTION b603_audit(a uuid,c uuid,w uuid,verb_key text,target uuid,correlation uuid) RETURNS void
LANGUAGE sql VOLATILE SET search_path=pg_catalog AS $$
 INSERT INTO arama.audit_event(actor_account_id,actor_context_id,workspace_id,verb,resource_id,outcome,correlation_id)
 VALUES(a,c,w,verb_key,target,'ok',correlation)
$$;

-- Interface returns an envelope for failures that must commit (OTP attempt / replay revocation).
CREATE FUNCTION b603_auth(op text, body jsonb, correlation uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE ch arama.auth_challenge; sess arama.session; acct uuid; old_session uuid;
 r bytea; v bytea; access_hash bytea; refresh_hash bytea; now_at timestamptz:=statement_timestamp();
BEGIN
 IF op='challenge' THEN
   r=decode(body->>'recipientHash','hex'); v=decode(body->>'verifierHash','hex');
   IF octet_length(r)<>32 OR octet_length(v)<>32 THEN RETURN jsonb_build_object('error',400); END IF;
   -- Serialize per-recipient and global coarse caps. No existence check or plaintext recipient.
   PERFORM pg_advisory_xact_lock(603013);
   IF (SELECT count(*) FROM arama.auth_challenge WHERE created_at>now_at-interval '10 minutes')>=100
     OR (SELECT count(*) FROM arama.auth_challenge WHERE recipient_digest=r AND created_at>now_at-interval '10 minutes')>=5
     OR EXISTS (SELECT 1 FROM arama.auth_challenge WHERE recipient_digest=r AND created_at>now_at-interval '30 seconds')
   THEN RETURN jsonb_build_object('error',429); END IF;
   INSERT INTO arama.auth_challenge(id,recipient_digest,purpose,factor_kind,verifier_digest,expires_at)
    VALUES((body->>'id')::uuid,r,'login','sms_otp',v,now_at+interval '5 minutes') RETURNING * INTO ch;
   RETURN jsonb_build_object('challengeId',ch.id,'expiresAt',ch.expires_at);
 ELSIF op='verify' THEN
   SELECT * INTO ch FROM arama.auth_challenge WHERE id=(body->>'id')::uuid FOR UPDATE;
   IF ch.id IS NULL OR ch.purpose<>'login' OR ch.consumed_at IS NOT NULL OR ch.expires_at<=now_at OR ch.attempts>=5 THEN RETURN jsonb_build_object('error',401); END IF;
   UPDATE arama.auth_challenge SET attempts=attempts+1 WHERE id=ch.id;
   IF ch.verifier_digest IS DISTINCT FROM decode(body->>'verifierHash','hex') THEN RETURN jsonb_build_object('error',401); END IF;
   UPDATE arama.auth_challenge SET consumed_at=now_at WHERE id=ch.id;
   SELECT a.id INTO acct FROM arama.credential c JOIN arama.account a ON a.id=c.account_id
     JOIN arama.person p ON p.id=a.person_id JOIN arama.contact_point cp ON cp.id=c.contact_point_id AND cp.person_id=p.id
     WHERE cp.verified_at IS NOT NULL AND cp.revoked_at IS NULL AND c.login_digest=ch.recipient_digest AND c.revoked_at IS NULL
     AND a.state='active' AND p.identity_state='verified' FOR SHARE OF c,a,p;
   IF acct IS NULL THEN RETURN jsonb_build_object('error',401); END IF;
   access_hash=decode(body->>'accessHash','hex'); refresh_hash=decode(body->>'refreshHash','hex');
   IF octet_length(access_hash)<>32 OR octet_length(refresh_hash)<>32 THEN RETURN jsonb_build_object('error',400); END IF;
   INSERT INTO arama.session(account_id,device_ref,device_label,access_digest,refresh_digest,family_id,expires_at,refresh_expires_at)
     VALUES(acct,gen_random_uuid()::text,body->>'deviceLabel',access_hash,refresh_hash,gen_random_uuid(),now_at+interval '15 minutes',now_at+interval '30 days') RETURNING * INTO sess;
   PERFORM arama.b603_audit(acct,NULL,NULL,'auth.login',sess.id,correlation);
   RETURN jsonb_build_object('accessExpiresAt',sess.expires_at);
 ELSIF op='refresh' THEN
   r=decode(body->>'oldHash','hex');
   -- Lock token before lookup to serialize duplicate refresh; replays revoke the existing family.
   PERFORM pg_advisory_xact_lock(hashtextextended(encode(r,'hex'),603));
   SELECT * INTO sess FROM arama.session WHERE refresh_digest=r FOR UPDATE;
   IF sess.id IS NULL THEN
     SELECT session_id INTO old_session FROM arama.session_rotation WHERE old_refresh_digest=r;
     IF old_session IS NOT NULL THEN
       SELECT * INTO sess FROM arama.session WHERE id=old_session FOR UPDATE;
       UPDATE arama.session SET revoked_at=COALESCE(revoked_at,now_at) WHERE family_id=sess.family_id;
       PERFORM arama.b603_audit(sess.account_id,NULL,NULL,'auth.refresh_replay',sess.id,correlation);
     END IF;
     RETURN jsonb_build_object('error',401);
   END IF;
   IF sess.revoked_at IS NOT NULL OR sess.refresh_expires_at<=now_at
     OR NOT EXISTS (SELECT 1 FROM arama.account WHERE id=sess.account_id AND state='active') THEN RETURN jsonb_build_object('error',401); END IF;
   access_hash=decode(body->>'accessHash','hex'); refresh_hash=decode(body->>'refreshHash','hex');
   IF octet_length(access_hash)<>32 OR octet_length(refresh_hash)<>32 THEN RETURN jsonb_build_object('error',400); END IF;
   INSERT INTO arama.session_rotation(session_id,old_refresh_digest,used_at) VALUES(sess.id,r,now_at);
   UPDATE arama.session SET access_digest=access_hash,refresh_digest=refresh_hash,expires_at=LEAST(now_at+interval '15 minutes',refresh_expires_at)
    WHERE id=sess.id RETURNING * INTO sess;
   PERFORM arama.b603_audit(sess.account_id,NULL,NULL,'auth.refresh',sess.id,correlation);
   RETURN jsonb_build_object('accessExpiresAt',sess.expires_at);
 END IF;
 RETURN jsonb_build_object('error',404);
END $$;

CREATE FUNCTION b603_page(items jsonb, page_limit integer) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
DECLARE last_id text;
BEGIN
 IF jsonb_array_length(items)<=page_limit THEN RETURN jsonb_build_object('items',items); END IF;
 last_id=items->(page_limit-1)->>'id';
 RETURN jsonb_build_object('items',items-page_limit,'nextCursor',last_id);
END $$;

CREATE FUNCTION b603_claim(a uuid,c text,command_key text,body jsonb) RETURNS arama.operation_record
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE claimed arama.operation_record; d bytea:=sha256(convert_to((CASE WHEN command_key='invitePatient' THEN body-'key'-'tokenHash' ELSE body-'key' END)::text,'UTF8'));
BEGIN
 INSERT INTO arama.operation_record(account_id,context_key,command_kind,client_key,request_digest,state)
 VALUES(a,c,command_key,(body->>'key')::uuid,d,'claimed')
 ON CONFLICT(account_id,context_key,command_kind,client_key) DO NOTHING;
 SELECT * INTO claimed FROM arama.operation_record WHERE account_id=a AND context_key=c AND command_kind=command_key AND client_key=(body->>'key')::uuid FOR UPDATE;
 IF claimed.request_digest IS DISTINCT FROM d THEN RAISE EXCEPTION USING ERRCODE='AR409', MESSAGE='Conflict'; END IF;
 RETURN claimed;
END $$;
CREATE FUNCTION b603_commit(claim_key uuid,target uuid,rev bigint) RETURNS void
LANGUAGE sql VOLATILE SET search_path=pg_catalog AS $$
 UPDATE arama.operation_record SET state='committed',result_resource_id=target,result_revision=rev,committed_at=statement_timestamp() WHERE id=claim_key
$$;

CREATE FUNCTION b603_identity(op text, access_hash bytea, body jsonb, correlation uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE sess arama.session; a arama.account; p arama.person; w arama.workspace; pp arama.practitioner_profile;
 m uuid; site_key uuid; actor_key uuid; claim arama.operation_record; result jsonb; page_limit integer;
 cursor_key uuid; action_key text; iv arama.invitation; intent arama.invitation_intent;
BEGIN
 sess=arama.b603_authenticated(access_hash);
 IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401); END IF;
 SELECT * INTO a FROM arama.account WHERE id=sess.account_id;
 SELECT * INTO p FROM arama.person WHERE id=a.person_id;
 IF op='me' THEN RETURN jsonb_build_object('id',a.id,'displayName',p.display_name,'revision',a.revision::text);
 ELSIF op='contexts' THEN
   page_limit=LEAST(100,GREATEST(1,COALESCE((body->>'limit')::integer,30)));
   cursor_key=(body->>'cursor')::uuid;
   SELECT COALESCE(jsonb_agg(item ORDER BY id),'[]'::jsonb) INTO result FROM (
     SELECT c.id,jsonb_strip_nulls(jsonb_build_object('id',c.id,'role',c.role,'workspaceId',c.workspace_id,
       'siteId',c.site_id,'recordId',c.record_id,'label',CASE WHEN c.role IN ('P','G') THEN r.display_name ELSE ws.name END)) item
     FROM arama.actor_context c LEFT JOIN arama.workspace ws ON ws.id=c.workspace_id LEFT JOIN arama.patient_record r ON r.id=c.record_id
     WHERE c.account_id=a.id AND c.revoked_at IS NULL AND (cursor_key IS NULL OR c.id>cursor_key)
       AND (arama.b603_staff(a.id,c.id,'workspace.read',c.workspace_id,c.site_id,ARRAY['T','R','M','F'])
            OR (c.role IN ('P','G') AND arama.b603_record_allowed(a.id,c.id,c.record_id,'patient.identity.read')))
     ORDER BY c.id LIMIT page_limit+1
   ) q;
   RETURN arama.b603_page(result,page_limit);
 ELSIF op='sessions' THEN
   page_limit=LEAST(100,GREATEST(1,COALESCE((body->>'limit')::integer,30)));
   cursor_key=(body->>'cursor')::uuid;
   SELECT COALESCE(jsonb_agg(item ORDER BY id),'[]'::jsonb) INTO result FROM (
     SELECT s.id,jsonb_build_object('id',s.id,'deviceLabel',s.device_label,'expiresAt',s.expires_at,'current',s.id=sess.id) item
     FROM arama.session s WHERE s.account_id=a.id AND s.revoked_at IS NULL AND s.refresh_expires_at>statement_timestamp()
     AND (cursor_key IS NULL OR s.id>cursor_key) ORDER BY s.id LIMIT page_limit+1) q;
   RETURN arama.b603_page(result,page_limit);
 ELSIF op='revokeSession' THEN
   UPDATE arama.session SET revoked_at=COALESCE(revoked_at,statement_timestamp())
   WHERE id=(body->>'id')::uuid AND account_id=a.id RETURNING id INTO actor_key;
   IF actor_key IS NULL THEN RETURN jsonb_build_object('error',404); END IF;
   PERFORM arama.b603_audit(a.id,NULL,NULL,'account.session.revoke',actor_key,correlation);
   RETURN jsonb_build_object('id',actor_key);
 ELSIF op='updateMe' THEN
   -- Serialize edits for this account; session/account SHARE pins authentication for the request.
   claim=arama.b603_claim(a.id,'self',op,body);
   IF claim.state='committed' THEN
     IF a.revision<>claim.result_revision THEN RETURN jsonb_build_object('error',409); END IF;
   ELSE
     IF a.revision::text IS DISTINCT FROM body->>'revision' THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale revision'; END IF;
     UPDATE arama.account SET locale=COALESCE(body->>'locale',locale),revision=revision+1 WHERE id=a.id AND revision=a.revision RETURNING * INTO a;
     IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale revision'; END IF;
     UPDATE arama.person SET display_name=COALESCE(body->>'displayName',display_name),revision=revision+1 WHERE id=p.id RETURNING * INTO p;
     PERFORM arama.b603_commit(claim.id,a.id,a.revision);
     PERFORM arama.b603_audit(a.id,NULL,NULL,'account.self.update',a.id,correlation);
   END IF;
   RETURN jsonb_build_object('id',a.id,'displayName',p.display_name,'revision',a.revision::text);
 ELSIF op='acceptInvitation' THEN
   SELECT * INTO iv FROM arama.invitation WHERE id=(body->>'id')::uuid AND token_digest=decode(body->>'tokenHash','hex') FOR UPDATE;
   IF iv.id IS NULL OR iv.kind NOT IN ('self_access','caregiver_access') OR iv.state<>'pending' OR iv.expires_at<=statement_timestamp()
     OR NOT EXISTS (SELECT 1 FROM arama.credential c JOIN arama.contact_point cp ON cp.id=c.contact_point_id
       WHERE c.account_id=a.id AND c.login_digest=iv.recipient_digest AND c.revoked_at IS NULL AND cp.verified_at IS NOT NULL AND cp.revoked_at IS NULL)
   THEN RETURN jsonb_build_object('error',404); END IF;
   SELECT * INTO intent FROM arama.invitation_intent WHERE invitation_id=iv.id FOR UPDATE;
   IF intent.invitation_id IS NULL OR NOT arama.b603_record_allowed(iv.issuer_id,intent.issuer_context_id,iv.record_id,'patient.access.invite')
     OR NOT EXISTS (SELECT 1 FROM arama.patient_record WHERE id=iv.record_id AND state='active')
   THEN RETURN jsonb_build_object('error',404); END IF;
   claim=arama.b603_claim(a.id,'self',op,body);
   UPDATE arama.invitation SET state='accepted',consumed_at=statement_timestamp() WHERE id=iv.id;
   UPDATE arama.invitation_intent SET accepted_account_id=a.id,accepted_at=statement_timestamp() WHERE invitation_id=iv.id;
   INSERT INTO arama.identity_link_review(invitation_id,state) VALUES(iv.id,'pending');
   PERFORM arama.b603_commit(claim.id,iv.id,NULL);
   PERFORM arama.b603_audit(a.id,NULL,iv.workspace_id,'invitation.accept_pending_review',iv.id,correlation);
   RETURN jsonb_build_object('id',iv.id);
 ELSIF op='privatePractice' THEN
   SELECT * INTO pp FROM arama.practitioner_profile WHERE person_id=p.id AND professional_state='verified' FOR SHARE;
   IF pp.id IS NULL OR p.identity_state<>'verified' THEN RETURN jsonb_build_object('error',403); END IF;
   IF NOT EXISTS(SELECT 1 FROM pg_timezone_names WHERE name=body->>'timezone') THEN RETURN jsonb_build_object('error',400); END IF;
   PERFORM pg_advisory_xact_lock(hashtextextended(a.id::text,6031));
   claim=arama.b603_claim(a.id,'self',op,body);
   IF claim.state='committed' THEN
     SELECT * INTO w FROM arama.workspace WHERE id=claim.result_resource_id AND owner_account_id=a.id AND state='active';
     IF w.id IS NULL THEN RETURN jsonb_build_object('error',404); END IF;
     IF w.revision<>claim.result_revision THEN RETURN jsonb_build_object('error',409); END IF;
     RETURN arama.b603_workspace_view(w);
   END IF;
   IF EXISTS (SELECT 1 FROM arama.workspace WHERE owner_account_id=a.id AND kind='private_practice' AND state<>'archived')
   THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
   INSERT INTO arama.workspace(kind,name,owner_account_id,state) VALUES('private_practice',body->>'name',a.id,'active') RETURNING * INTO w;
   INSERT INTO arama.site(workspace_id,name,timezone,location_type,state) VALUES(w.id,body->>'name',body->>'timezone','physical','active') RETURNING id INTO site_key;
   INSERT INTO arama.membership(workspace_id,account_id,state) VALUES(w.id,a.id,'active') RETURNING id INTO m;
   INSERT INTO arama.membership_scope(workspace_id,membership_id) VALUES(w.id,m);
   FOREACH action_key IN ARRAY ARRAY['workspace.read','workspace.configure','membership.read','patient.record.create','patient.record.search','patient.identity.read','patient.record.update','care.case.create','care.case.clinical.read','patient.access.invite'] LOOP
     INSERT INTO arama.permission_grant(workspace_id,membership_id,action_id,grantor_account_id) VALUES(w.id,m,action_key,a.id);
   END LOOP;
   INSERT INTO arama.actor_context(account_id,role,workspace_id,membership_id) VALUES(a.id,'T',w.id,m) RETURNING id INTO actor_key;
   PERFORM arama.b603_commit(claim.id,w.id,w.revision);
   PERFORM arama.b603_audit(a.id,actor_key,w.id,'workspace.private.create',w.id,correlation);
   RETURN arama.b603_workspace_view(w);
 END IF;
 RETURN jsonb_build_object('error',404);
END $$;

CREATE FUNCTION b603_tenant(op text, access_hash bytea, context_key uuid, body jsonb, correlation uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE sess arama.session; ctx arama.actor_context; w arama.workspace; si arama.site; rec arama.patient_record;
 cc arama.care_case; pp arama.practitioner_profile; member arama.membership; claim arama.operation_record;
 result jsonb; target uuid; wk uuid; site_key uuid; person_key uuid; subject_key uuid; page_limit integer; cursor_key uuid;
 recipient_hash bytea; target_grant arama.patient_access_grant; action_key text; is_owner boolean; iv arama.invitation; grant_actions text[]; revoke_actions text[]; sites_to_change uuid[];
BEGIN
 sess=arama.b603_authenticated(access_hash);
 IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401); END IF;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=context_key AND account_id=sess.account_id AND revoked_at IS NULL FOR SHARE;
 IF ctx.id IS NULL THEN RETURN jsonb_build_object('error',404); END IF;
 SELECT * INTO w FROM arama.workspace WHERE id=ctx.workspace_id AND state='active';
 IF w.id IS NULL THEN RETURN jsonb_build_object('error',404); END IF;
 is_owner=ctx.role='T' AND w.kind='private_practice' AND w.owner_account_id=sess.account_id;
 page_limit=LEAST(100,GREATEST(1,COALESCE((body->>'limit')::integer,30)));
 cursor_key=(body->>'cursor')::uuid;
 target=(body->>'id')::uuid;

 IF op IN ('workspace','sites','memberships','updateWorkspace','createSite') THEN
   IF target IS DISTINCT FROM w.id THEN RETURN jsonb_build_object('error',404); END IF;
   IF op IN ('workspace','sites') THEN
     IF NOT arama.b603_staff(sess.account_id,ctx.id,'workspace.read',w.id,NULL,ARRAY['T','R','M','F']) THEN RETURN jsonb_build_object('error',404); END IF;
     IF op='workspace' THEN RETURN arama.b603_workspace_view(w); END IF;
     SELECT COALESCE(jsonb_agg(item ORDER BY id),'[]'::jsonb) INTO result FROM (
        SELECT s.id,arama.b603_site_view(s) item FROM arama.site s WHERE s.workspace_id=w.id
        AND (cursor_key IS NULL OR s.id>cursor_key)
        AND arama.b603_staff(sess.account_id,ctx.id,'workspace.read',w.id,s.id,ARRAY['T','R','M','F'])
        ORDER BY s.id LIMIT page_limit+1) q;
     RETURN arama.b603_page(result,page_limit);
   ELSIF op='memberships' THEN
     IF NOT arama.b603_staff(sess.account_id,ctx.id,'membership.read',w.id,NULL,ARRAY['T','R','M','F']) THEN RETURN jsonb_build_object('error',404); END IF;
     -- Manager listing is limited to intersecting active sites. Other roles see self only.
     SELECT COALESCE(jsonb_agg(item ORDER BY id),'[]'::jsonb) INTO result FROM (
       SELECT m.id,jsonb_build_object('id',m.id,'workspaceId',w.id,'displayName',p.display_name,'status',m.state,
          'siteIds',COALESCE((SELECT jsonb_agg(s.id ORDER BY s.id) FROM arama.site s WHERE s.workspace_id=w.id AND
             EXISTS(SELECT 1 FROM arama.membership_scope ms WHERE ms.membership_id=m.id AND (ms.site_id IS NULL OR ms.site_id=s.id)
                 AND ms.revoked_at IS NULL AND ms.valid_from<=statement_timestamp() AND (ms.valid_until IS NULL OR ms.valid_until>statement_timestamp()))
             AND arama.b603_staff(sess.account_id,ctx.id,'membership.read',w.id,s.id,ARRAY['T','R','M','F'])),'[]'::jsonb),
          'revision',m.revision::text) item
       FROM arama.membership m JOIN arama.account a ON a.id=m.account_id JOIN arama.person p ON p.id=a.person_id
       WHERE m.workspace_id=w.id AND (cursor_key IS NULL OR m.id>cursor_key)
        AND (m.id=ctx.membership_id OR (ctx.role='M' AND EXISTS (
         SELECT 1 FROM arama.membership_scope ms JOIN arama.site s ON s.workspace_id=ms.workspace_id AND (ms.site_id IS NULL OR s.id=ms.site_id)
         WHERE ms.membership_id=m.id AND ms.revoked_at IS NULL AND ms.valid_from<=statement_timestamp()
         AND (ms.valid_until IS NULL OR ms.valid_until>statement_timestamp())
         AND arama.b603_staff(sess.account_id,ctx.id,'membership.read',w.id,s.id,ARRAY['M']))))
       ORDER BY m.id LIMIT page_limit+1) q;
     RETURN arama.b603_page(result,page_limit);
   ELSE
     -- Workspace-wide config requires unscoped context and explicit global permission and scope.
     IF NOT (is_owner OR ctx.role='M') OR ctx.site_id IS NOT NULL OR
       NOT arama.b603_staff(sess.account_id,ctx.id,'workspace.configure',w.id,NULL,ARRAY['T','M'])
       OR NOT EXISTS (SELECT 1 FROM arama.membership_scope WHERE membership_id=ctx.membership_id AND site_id IS NULL AND revoked_at IS NULL AND valid_from<=statement_timestamp() AND (valid_until IS NULL OR valid_until>statement_timestamp()))
       OR NOT EXISTS (SELECT 1 FROM arama.permission_grant WHERE membership_id=ctx.membership_id AND site_id IS NULL AND action_id='workspace.configure' AND revoked_at IS NULL AND valid_from<=statement_timestamp() AND (valid_until IS NULL OR valid_until>statement_timestamp()))
       THEN RETURN jsonb_build_object('error',403); END IF;
     claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
     IF op='updateWorkspace' THEN
       IF claim.state='committed' THEN
         IF w.revision<>claim.result_revision THEN RETURN jsonb_build_object('error',409); END IF;
       ELSE
         UPDATE arama.workspace SET name=body->>'name',revision=revision+1 WHERE id=w.id AND revision::text=body->>'revision' RETURNING * INTO w;
         IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale revision'; END IF;
         PERFORM arama.b603_commit(claim.id,w.id,w.revision);
         PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'workspace.configure',w.id,correlation);
       END IF;
       RETURN arama.b603_workspace_view(w);
     ELSE
       IF NOT EXISTS(SELECT 1 FROM pg_timezone_names WHERE name=body->>'timezone') THEN RAISE EXCEPTION USING ERRCODE='AR400',MESSAGE='Invalid timezone'; END IF;
       IF claim.state='committed' THEN
         SELECT * INTO si FROM arama.site WHERE id=claim.result_resource_id AND workspace_id=w.id AND state='active';
         IF si.id IS NULL OR si.revision<>claim.result_revision THEN RETURN jsonb_build_object('error',409); END IF;
       ELSE
         INSERT INTO arama.site(workspace_id,name,timezone,location_type,state) VALUES(w.id,body->>'name',body->>'timezone',body->>'locationType','active') RETURNING * INTO si;
         PERFORM arama.b603_commit(claim.id,si.id,si.revision);
         PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'site.create',si.id,correlation);
       END IF;
       RETURN arama.b603_site_view(si);
     END IF;
   END IF;
 ELSIF op='membershipPermissions' THEN
   -- Bounded administrative delegation only, existing non-manager staff, explicit sites.
   SELECT * INTO member FROM arama.membership WHERE id=target AND workspace_id=w.id AND state='active';
   IF member.id IS NULL OR ctx.role<>'M' OR member.id=ctx.membership_id OR member.account_id=sess.account_id
      OR NOT arama.b603_staff(sess.account_id,ctx.id,'membership.grant_revoke',w.id,NULL,ARRAY['M'])
   THEN RETURN jsonb_build_object('error',404); END IF;
   grant_actions=ARRAY(SELECT jsonb_array_elements_text(COALESCE(body->'grantActionIds','[]'::jsonb)));
   revoke_actions=ARRAY(SELECT jsonb_array_elements_text(COALESCE(body->'revokeActionIds','[]'::jsonb)));
   sites_to_change=ARRAY(SELECT jsonb_array_elements_text(body->'siteIds')::uuid);
   IF cardinality(sites_to_change)<1 OR cardinality(sites_to_change)>100 OR cardinality(grant_actions)+cardinality(revoke_actions)<1
      OR grant_actions&&revoke_actions OR NOT ((grant_actions||revoke_actions) <@ ARRAY['workspace.read','membership.read','patient.record.create','patient.record.search','patient.identity.read','patient.record.update','service.read'])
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
       IF NOT arama.b603_staff(sess.account_id,ctx.id,action_key,w.id,site_key,ARRAY['M']) THEN RETURN jsonb_build_object('error',403); END IF;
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
 ELSIF op IN ('records','createRecord','updateSite') THEN
   SELECT * INTO si FROM arama.site WHERE id=target AND workspace_id=w.id AND state='active';
   IF si.id IS NULL THEN RETURN jsonb_build_object('error',404); END IF;
   action_key=CASE op WHEN 'records' THEN 'patient.record.search' WHEN 'createRecord' THEN 'patient.record.create' ELSE 'workspace.configure' END;
   IF NOT arama.b603_staff(sess.account_id,ctx.id,action_key,w.id,si.id,ARRAY['T','R','M']) THEN RETURN jsonb_build_object('error',404); END IF;
   IF op='records' THEN
     SELECT COALESCE(jsonb_agg(item ORDER BY id),'[]'::jsonb) INTO result FROM (
       SELECT r.id,arama.b603_record_view(r) item FROM arama.patient_record r
       WHERE r.workspace_id=w.id AND r.state=CASE WHEN COALESCE((body->>'archived')::boolean,false) THEN 'archived' ELSE 'active' END
       AND (cursor_key IS NULL OR r.id>cursor_key)
       AND (body->>'q' IS NULL OR strpos(r.search_key,lower(body->>'q'))>0)
       AND EXISTS (SELECT 1 FROM arama.patient_site_access sa WHERE sa.workspace_id=w.id AND sa.record_id=r.id AND sa.site_id=si.id
         AND sa.revoked_at IS NULL AND sa.valid_from<=statement_timestamp() AND (sa.valid_until IS NULL OR sa.valid_until>statement_timestamp()))
       AND arama.b603_record_allowed(sess.account_id,ctx.id,r.id,'patient.record.search')
       ORDER BY r.id LIMIT page_limit+1) q;
     RETURN arama.b603_page(result,page_limit);
   ELSIF op='createRecord' THEN
     claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
     IF claim.state='committed' THEN
       SELECT * INTO rec FROM arama.patient_record WHERE id=claim.result_resource_id AND workspace_id=w.id;
       IF NOT arama.b603_record_allowed(sess.account_id,ctx.id,rec.id,'patient.identity.read') THEN RETURN jsonb_build_object('error',404); END IF;
       IF rec.revision<>claim.result_revision THEN RETURN jsonb_build_object('error',409); END IF;
     ELSE
       INSERT INTO arama.person(display_name,identity_state) VALUES(body->>'displayName','provisional') RETURNING id INTO person_key;
       INSERT INTO arama.patient_subject(person_id,identity_state) VALUES(person_key,'provisional') RETURNING id INTO subject_key;
       INSERT INTO arama.patient_record(workspace_id,subject_id,display_name,search_key,birth_date,reported_age_months,age_as_of,created_by,state)
        VALUES(w.id,subject_key,body->>'displayName',lower(body->>'displayName'),(body->>'birthDate')::date,(body->>'reportedAgeMonths')::integer,(body->>'ageAsOf')::date,sess.account_id,'active') RETURNING * INTO rec;
       INSERT INTO arama.patient_site_access(workspace_id,record_id,site_id,reason) VALUES(w.id,rec.id,si.id,'registration');
       PERFORM arama.b603_commit(claim.id,rec.id,rec.revision);
       PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'patient.record.create',rec.id,correlation);
     END IF;
     RETURN arama.b603_record_view(rec);
   ELSE
     IF NOT (is_owner OR ctx.role='M') THEN RETURN jsonb_build_object('error',403); END IF;
     IF body?'timezone' AND NOT EXISTS(SELECT 1 FROM pg_timezone_names WHERE name=body->>'timezone') THEN RETURN jsonb_build_object('error',400); END IF;
     -- Timezone/location changes need schedule impact checks (B06-04); only name changes enabled.
     IF body?'timezone' OR body?'locationType' THEN RETURN jsonb_build_object('error',422); END IF;
     claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
     IF claim.state='committed' THEN
       IF si.revision<>claim.result_revision THEN RETURN jsonb_build_object('error',409); END IF;
     ELSE
       UPDATE arama.site SET name=body->>'name',revision=revision+1 WHERE id=si.id AND revision::text=body->>'revision' RETURNING * INTO si;
       IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale revision'; END IF;
       PERFORM arama.b603_commit(claim.id,si.id,si.revision);
       PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'site.configure',si.id,correlation);
     END IF;
     RETURN arama.b603_site_view(si);
   END IF;
 ELSIF op='linkSite' THEN
   SELECT * INTO rec FROM arama.patient_record WHERE id=target AND workspace_id=w.id AND state='active';
   site_key=(body->>'siteId')::uuid;
   IF rec.id IS NULL OR ctx.role NOT IN ('M','T','R')
    OR NOT arama.b603_record_allowed(sess.account_id,ctx.id,rec.id,'patient.site.link')
    OR NOT arama.b603_staff(sess.account_id,ctx.id,'patient.site.link',w.id,site_key,ARRAY['T','R','M'])
    THEN RETURN jsonb_build_object('error',404); END IF;
   SELECT * INTO rec FROM arama.patient_record WHERE id=rec.id AND state='active' FOR UPDATE;
   IF rec.id IS NULL THEN RETURN jsonb_build_object('error',404); END IF;
   claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
   IF claim.state='committed' THEN RETURN jsonb_build_object('id',rec.id,'revision',rec.revision::text); END IF;
   IF NOT EXISTS(SELECT 1 FROM arama.patient_site_access sa WHERE sa.workspace_id=w.id AND sa.record_id=rec.id AND sa.site_id=site_key
     AND sa.revoked_at IS NULL AND sa.valid_from<=statement_timestamp() AND (sa.valid_until IS NULL OR sa.valid_until>statement_timestamp())) THEN
     INSERT INTO arama.patient_site_access(workspace_id,record_id,site_id,reason) VALUES(w.id,rec.id,site_key,body->>'reason');
     UPDATE arama.patient_record SET revision=revision+1 WHERE id=rec.id RETURNING * INTO rec;
   END IF;
   PERFORM arama.b603_commit(claim.id,rec.id,rec.revision);
   PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'patient.site.link',rec.id,correlation);
   RETURN jsonb_build_object('id',rec.id,'revision',rec.revision::text);
 ELSIF op IN ('record','updateRecord','createCase') THEN
   SELECT * INTO rec FROM arama.patient_record WHERE id=target AND workspace_id=w.id;
   action_key=CASE op WHEN 'record' THEN 'patient.identity.read' WHEN 'updateRecord' THEN 'patient.record.update' ELSE 'care.case.create' END;
   IF rec.id IS NULL OR NOT arama.b603_record_allowed(sess.account_id,ctx.id,rec.id,action_key) THEN RETURN jsonb_build_object('error',404); END IF;
   IF op='record' THEN RETURN arama.b603_record_view(rec); END IF;
   IF rec.state<>'active' THEN RETURN jsonb_build_object('error',409); END IF;
   IF op='updateRecord' AND ctx.role NOT IN ('T','R','M') THEN RETURN jsonb_build_object('error',403); END IF;
   IF op='createCase' THEN
     -- Only pre-approved independent owner assignment can be automatic. Clinic gets a pending case.
     IF ctx.role NOT IN ('T','M') THEN RETURN jsonb_build_object('error',403); END IF;
     IF ctx.role='T' THEN
     SELECT pp0.* INTO pp FROM arama.practitioner_profile pp0 JOIN arama.account a ON a.person_id=pp0.person_id WHERE a.id=sess.account_id AND pp0.professional_state='verified' FOR SHARE OF pp0;
     IF pp.id IS NULL THEN RETURN jsonb_build_object('error',403); END IF;
     END IF;
   END IF;
   claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
   IF op='updateRecord' THEN
     IF claim.state='committed' THEN
       IF rec.revision<>claim.result_revision THEN RETURN jsonb_build_object('error',409); END IF;
     ELSE
       UPDATE arama.patient_record SET display_name=COALESCE(body->>'displayName',display_name),
         search_key=COALESCE(lower(body->>'displayName'),search_key),
         birth_date=CASE WHEN body?'reportedAgeMonths' THEN NULL WHEN body?'birthDate' THEN (body->>'birthDate')::date ELSE birth_date END,
         reported_age_months=CASE WHEN body?'birthDate' THEN NULL WHEN body?'reportedAgeMonths' THEN (body->>'reportedAgeMonths')::integer ELSE reported_age_months END,
         age_as_of=CASE WHEN body?'birthDate' THEN NULL WHEN body?'ageAsOf' THEN (body->>'ageAsOf')::date ELSE age_as_of END,
         revision=revision+1 WHERE id=rec.id AND revision::text=body->>'revision' AND state='active' RETURNING * INTO rec;
       IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale revision'; END IF;
       PERFORM arama.b603_commit(claim.id,rec.id,rec.revision);
       PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'patient.record.update',rec.id,correlation);
     END IF;
     RETURN arama.b603_record_view(rec);
   ELSE
     IF claim.state='committed' THEN
       SELECT * INTO cc FROM arama.care_case WHERE id=claim.result_resource_id AND workspace_id=w.id AND record_id=rec.id;
       IF cc.id IS NULL OR cc.revision<>claim.result_revision THEN RETURN jsonb_build_object('error',409); END IF;
     ELSE
       INSERT INTO arama.care_case(workspace_id,record_id,category,state,opened_on) VALUES(w.id,rec.id,body->>'category',CASE WHEN is_owner THEN 'active' ELSE 'pending' END,current_date) RETURNING * INTO cc;
       IF is_owner THEN
       INSERT INTO arama.care_team_assignment(workspace_id,case_id,membership_id,practitioner_id,actions,grantor_id)
         VALUES(w.id,cc.id,ctx.membership_id,pp.id,ARRAY['care.case.clinical.read'],sess.account_id);
       END IF;
       PERFORM arama.b603_commit(claim.id,cc.id,cc.revision);
       PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'care.case.create',cc.id,correlation);
     END IF;
     RETURN arama.b603_case_view(cc);
   END IF;
 ELSIF op='case' THEN
   SELECT * INTO cc FROM arama.care_case WHERE id=target AND workspace_id=w.id;
   IF cc.id IS NULL OR ctx.role<>'T' OR NOT arama.b603_record_allowed(sess.account_id,ctx.id,cc.record_id,'care.case.clinical.read')
    OR NOT EXISTS (SELECT 1 FROM arama.care_team_assignment ta JOIN arama.practitioner_profile pp0 ON pp0.id=ta.practitioner_id
      JOIN arama.account a ON a.person_id=pp0.person_id WHERE ta.workspace_id=w.id AND ta.case_id=cc.id AND ta.membership_id=ctx.membership_id
      AND a.id=sess.account_id AND pp0.professional_state='verified' AND 'care.case.clinical.read'=ANY(ta.actions)
      AND ta.revoked_at IS NULL AND ta.valid_from<=statement_timestamp() AND (ta.valid_until IS NULL OR ta.valid_until>statement_timestamp()))
    THEN RETURN jsonb_build_object('error',404); END IF;
   RETURN jsonb_build_object('kind','clinical','case',arama.b603_case_view(cc));
 ELSIF op='invitePatient' THEN
   SELECT * INTO rec FROM arama.patient_record WHERE id=target AND workspace_id=w.id AND state='active';
   IF rec.id IS NULL OR ctx.role NOT IN ('T','R','M') OR NOT arama.b603_record_allowed(sess.account_id,ctx.id,rec.id,'patient.access.invite') THEN RETURN jsonb_build_object('error',404); END IF;
   IF body->>'kind' NOT IN ('self','caregiver') OR jsonb_typeof(body->'actionIds')<>'array'
    OR jsonb_array_length(body->'actionIds')<>1 OR body->'actionIds'->>0<>'patient.identity.read'
    THEN RETURN jsonb_build_object('error',422); END IF;
   recipient_hash=decode(body->>'recipientHash','hex');
   IF octet_length(recipient_hash)<>32 OR octet_length(decode(body->>'tokenHash','hex'))<>32 THEN RETURN jsonb_build_object('error',400); END IF;
   claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
   IF claim.state='committed' THEN
     SELECT * INTO iv FROM arama.invitation WHERE id=claim.result_resource_id AND record_id=rec.id AND workspace_id=w.id;
     IF iv.id IS NULL THEN RETURN jsonb_build_object('error',404); END IF;
     RETURN jsonb_build_object('id',iv.id,'state',iv.state,'expiresAt',iv.expires_at);
   END IF;
   PERFORM pg_advisory_xact_lock(hashtextextended(rec.id::text||encode(recipient_hash,'hex'),6032));
   IF EXISTS(SELECT 1 FROM arama.invitation WHERE record_id=rec.id AND recipient_digest=recipient_hash AND state='pending' AND expires_at>statement_timestamp()) THEN
      RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';
   END IF;
   INSERT INTO arama.invitation(workspace_id,record_id,issuer_id,kind,recipient_digest,token_digest,expires_at,state)
     VALUES(w.id,rec.id,sess.account_id,CASE body->>'kind' WHEN 'self' THEN 'self_access' ELSE 'caregiver_access' END,
       recipient_hash,decode(body->>'tokenHash','hex'),statement_timestamp()+interval '1 day','pending') RETURNING * INTO iv;
   INSERT INTO arama.invitation_intent(invitation_id,issuer_context_id,action_ids) VALUES(iv.id,ctx.id,ARRAY['patient.identity.read']);
   PERFORM arama.b603_commit(claim.id,iv.id,NULL);
   PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'patient.access.invite',iv.id,correlation);
   RETURN jsonb_build_object('id',iv.id,'state',iv.state,'expiresAt',iv.expires_at,'deliver',true);
 ELSIF op='verifyGrant' THEN
   IF NOT arama.b603_record_allowed(sess.account_id,ctx.id,target,'patient.access.verify_grant') THEN RETURN jsonb_build_object('error',404); END IF;
   -- D03: reviewer evidence/consent policy is not approved, including in synthetic API.
   RETURN jsonb_build_object('error',422);
 ELSIF op='revokeGrant' THEN
   -- Caregiver may revoke their own active grant only; staff grant/reviewer policies unresolved.
   IF ctx.role<>'G' OR ctx.patient_grant_id IS DISTINCT FROM target THEN RETURN jsonb_build_object('error',403); END IF;
   SELECT * INTO target_grant FROM arama.patient_access_grant WHERE id=target AND account_id=sess.account_id AND kind='caregiver' FOR UPDATE;
   IF target_grant.id IS NULL THEN RETURN jsonb_build_object('error',404); END IF;
   claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
   IF target_grant.revoked_at IS NOT NULL THEN RETURN jsonb_build_object('error',404); END IF;
   IF target_grant.revision::text IS DISTINCT FROM body->>'revision' THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale revision'; END IF;
   UPDATE arama.patient_access_grant SET revoked_at=statement_timestamp(),revision=revision+1 WHERE id=target RETURNING * INTO target_grant;
   UPDATE arama.actor_context SET revoked_at=statement_timestamp() WHERE patient_grant_id=target AND account_id=sess.account_id;
   PERFORM arama.b603_commit(claim.id,target,target_grant.revision);
   PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'patient.access.revoke',target,correlation);
   RETURN jsonb_build_object('id',target,'revision',target_grant.revision::text);
 END IF;
 RETURN jsonb_build_object('error',404);
END $$;
REVOKE ALL ON FUNCTION b603_authenticated(bytea) FROM PUBLIC;
ALTER FUNCTION b603_authenticated(bytea) OWNER TO arama_iam_owner;
REVOKE ALL ON FUNCTION b603_record_view(arama.patient_record) FROM PUBLIC;
ALTER FUNCTION b603_record_view(arama.patient_record) OWNER TO arama_iam_owner;
REVOKE ALL ON FUNCTION b603_workspace_view(arama.workspace) FROM PUBLIC;
ALTER FUNCTION b603_workspace_view(arama.workspace) OWNER TO arama_iam_owner;
REVOKE ALL ON FUNCTION b603_site_view(arama.site) FROM PUBLIC;
ALTER FUNCTION b603_site_view(arama.site) OWNER TO arama_iam_owner;
REVOKE ALL ON FUNCTION b603_case_view(arama.care_case) FROM PUBLIC;
ALTER FUNCTION b603_case_view(arama.care_case) OWNER TO arama_iam_owner;
REVOKE ALL ON FUNCTION b603_audit(uuid,uuid,uuid,text,uuid,uuid) FROM PUBLIC;
ALTER FUNCTION b603_audit(uuid,uuid,uuid,text,uuid,uuid) OWNER TO arama_iam_owner;
REVOKE ALL ON FUNCTION b603_auth(text,jsonb,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION b603_auth(text,jsonb,uuid) TO arama_api_identity;
ALTER FUNCTION b603_auth(text,jsonb,uuid) OWNER TO arama_iam_owner;
REVOKE ALL ON FUNCTION b603_page(jsonb,integer) FROM PUBLIC;
ALTER FUNCTION b603_page(jsonb,integer) OWNER TO arama_iam_owner;
REVOKE ALL ON FUNCTION b603_claim(uuid,text,text,jsonb) FROM PUBLIC;
ALTER FUNCTION b603_claim(uuid,text,text,jsonb) OWNER TO arama_iam_owner;
REVOKE ALL ON FUNCTION b603_commit(uuid,uuid,bigint) FROM PUBLIC;
ALTER FUNCTION b603_commit(uuid,uuid,bigint) OWNER TO arama_iam_owner;
REVOKE ALL ON FUNCTION b603_identity(text,bytea,jsonb,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION b603_identity(text,bytea,jsonb,uuid) TO arama_api_identity;
ALTER FUNCTION b603_identity(text,bytea,jsonb,uuid) OWNER TO arama_iam_owner;
REVOKE ALL ON FUNCTION b603_tenant(text,bytea,uuid,jsonb,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION b603_tenant(text,bytea,uuid,jsonb,uuid) TO arama_api_tenant;
ALTER FUNCTION b603_tenant(text,bytea,uuid,jsonb,uuid) OWNER TO arama_iam_owner;
REVOKE ALL ON FUNCTION b603_staff(uuid,uuid,text,uuid,uuid,text[]) FROM PUBLIC;
ALTER FUNCTION b603_staff(uuid,uuid,text,uuid,uuid,text[]) OWNER TO arama_iam_owner;
REVOKE ALL ON FUNCTION b603_record_allowed(uuid,uuid,uuid,text) FROM PUBLIC;
ALTER FUNCTION b603_record_allowed(uuid,uuid,uuid,text) OWNER TO arama_iam_owner;
-- Column UPDATE privilege is required for SELECT FOR SHARE; RLS blocks actual modifications.
GRANT UPDATE (id) ON credential,membership_scope,patient_grant_scope TO arama_iam_owner;
CREATE POLICY iam_lock ON credential FOR UPDATE TO arama_iam_owner USING (true) WITH CHECK (false);
CREATE POLICY iam_lock ON membership_scope FOR UPDATE TO arama_iam_owner USING (true) WITH CHECK (false);
CREATE POLICY iam_lock ON patient_grant_scope FOR UPDATE TO arama_iam_owner USING (true) WITH CHECK (false);
REVOKE CREATE ON SCHEMA arama FROM arama_iam_owner;
INSERT INTO arama_meta.schema_health(stage) VALUES ('B06-03');
