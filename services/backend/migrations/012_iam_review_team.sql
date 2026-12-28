-- B06-03b: synthetic-only approval workflows. No API can provision evidence.
SET LOCAL search_path=arama,pg_catalog;
GRANT CREATE ON SCHEMA arama TO arama_iam_owner;
CREATE TABLE onboarding_request (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 account_id uuid NOT NULL REFERENCES account(id),
 kind text NOT NULL CHECK(kind IN ('clinic','therapist')),
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 200),
 timezone text NOT NULL,
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','rejected')),
 reviewer_id uuid REFERENCES account(id),
 result_id uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 decided_at timestamptz,
 CHECK((state='pending')=(decided_at IS NULL)),
 CHECK((state='approved')=(result_id IS NOT NULL))
);
CREATE UNIQUE INDEX onboarding_pending_per_kind ON onboarding_request(account_id,kind) WHERE state='pending';
-- Evidence is pre-provisioned exclusively by the disposable DB migration/fixture operator.
-- target/subject are exact typed-by-purpose bindings: onboarding request/account;
-- identity review/recipient account; case/team membership. No uploaded documents or PII.
CREATE TABLE synthetic_approval (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 purpose text NOT NULL CHECK(purpose IN ('onboarding','identity_review','care_team')),
 target_id uuid NOT NULL,
 subject_id uuid NOT NULL,
 reviewer_id uuid NOT NULL REFERENCES account(id),
 allow boolean NOT NULL,
 expires_at timestamptz NOT NULL,
 UNIQUE(purpose,target_id,subject_id,reviewer_id)
);
ALTER TABLE onboarding_request ENABLE ROW LEVEL SECURITY;
ALTER TABLE onboarding_request FORCE ROW LEVEL SECURITY;
ALTER TABLE synthetic_approval ENABLE ROW LEVEL SECURITY;
ALTER TABLE synthetic_approval FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON onboarding_request TO arama_migration_owner USING(true) WITH CHECK(true);
CREATE POLICY migration_owner_access ON synthetic_approval TO arama_migration_owner USING(true) WITH CHECK(true);
GRANT SELECT,INSERT,UPDATE ON onboarding_request TO arama_iam_owner;
CREATE POLICY iam_access ON onboarding_request TO arama_iam_owner USING(true) WITH CHECK(true);
GRANT SELECT ON synthetic_approval TO arama_iam_owner;
CREATE POLICY iam_select ON synthetic_approval FOR SELECT TO arama_iam_owner USING(true);
-- Share lock pins the fixture approval during protected commands, without write ability.
GRANT UPDATE(id) ON synthetic_approval TO arama_iam_owner;
CREATE POLICY iam_lock ON synthetic_approval FOR UPDATE TO arama_iam_owner USING(true) WITH CHECK(false);

ALTER TABLE invitation_intent ADD COLUMN staff_role text CHECK(staff_role IN ('T','R'));
ALTER TABLE invitation_intent ADD COLUMN site_ids uuid[];
ALTER TABLE invitation_intent ADD CHECK((staff_role IS NULL AND site_ids IS NULL) OR
 (staff_role IS NOT NULL AND site_ids IS NOT NULL AND cardinality(site_ids) BETWEEN 1 AND 100));
ALTER TABLE onboarding_request ADD COLUMN approval_id uuid REFERENCES synthetic_approval(id);
ALTER TABLE care_team_assignment ADD COLUMN synthetic_approval_id uuid UNIQUE REFERENCES synthetic_approval(id);
ALTER TABLE identity_link_review ADD COLUMN grant_id uuid UNIQUE REFERENCES patient_access_grant(id);
GRANT SELECT,UPDATE ON identity_link_review TO arama_iam_owner;
CREATE POLICY iam_select ON identity_link_review FOR SELECT TO arama_iam_owner USING(true);
CREATE POLICY iam_update ON identity_link_review FOR UPDATE TO arama_iam_owner USING(true) WITH CHECK(true);
GRANT INSERT ON patient_access_grant,patient_grant_scope,practitioner_profile TO arama_iam_owner;
CREATE POLICY iam_insert ON patient_access_grant FOR INSERT TO arama_iam_owner WITH CHECK(true);
CREATE POLICY iam_insert ON patient_grant_scope FOR INSERT TO arama_iam_owner WITH CHECK(true);
CREATE POLICY iam_insert ON practitioner_profile FOR INSERT TO arama_iam_owner WITH CHECK(true);
GRANT UPDATE ON care_case,care_team_assignment TO arama_iam_owner;
CREATE POLICY iam_update ON care_case FOR UPDATE TO arama_iam_owner USING(true) WITH CHECK(true);
CREATE POLICY iam_update ON care_team_assignment FOR UPDATE TO arama_iam_owner USING(true) WITH CHECK(true);

CREATE FUNCTION b603b_evidence(purpose_key text,target_key uuid,subject_key uuid,reviewer_key uuid,approval boolean,ref uuid DEFAULT NULL)
RETURNS arama.synthetic_approval LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE e arama.synthetic_approval;
BEGIN
 SELECT * INTO e FROM arama.synthetic_approval
 WHERE purpose=purpose_key AND target_id=target_key AND subject_id=subject_key AND reviewer_id=reviewer_key
   AND allow=approval AND expires_at>statement_timestamp() AND (ref IS NULL OR id=ref) FOR SHARE;
 RETURN e;
END $$;

-- Issuer must still have each delegated site and nonclinical permission at acceptance.
-- Verified therapists receive the explicitly requested clinical-read capability; it never
-- authorizes a particular case without an independently approved team assignment.
CREATE FUNCTION b603b_invitable(issuer uuid,ctx uuid,w uuid,sites uuid[],actions text[],staff_role text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE si uuid; act text;
BEGIN
 IF staff_role NOT IN ('T','R') OR cardinality(sites)<1 OR cardinality(sites)>100
    OR NOT ('workspace.read'=ANY(actions)) OR NOT (actions <@ ARRAY['workspace.read','membership.read','patient.identity.read','patient.record.search','patient.record.create','patient.record.update','service.read','practitioner.profile.read','care.case.clinical.read'])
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

CREATE FUNCTION b603b_identity(op text,access_hash bytea,body jsonb,correlation uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session; a arama.account; p arama.person; req arama.onboarding_request;
 claim arama.operation_record; iv arama.invitation; intent arama.invitation_intent; m uuid; si uuid; act text; ctx uuid;
BEGIN
 sess=arama.b603_authenticated(access_hash);
 IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401); END IF;
 SELECT * INTO a FROM arama.account WHERE id=sess.account_id;
 SELECT * INTO p FROM arama.person WHERE id=a.person_id;
 IF op='requestOnboarding' THEN
   IF p.identity_state<>'verified' THEN RETURN jsonb_build_object('error',403); END IF;
   IF body->>'kind' NOT IN ('clinic','therapist') OR NOT EXISTS(SELECT 1 FROM pg_timezone_names WHERE name=body->>'timezone') THEN RETURN jsonb_build_object('error',400); END IF;
   claim=arama.b603_claim(a.id,'self',op,body);
   IF claim.state='committed' THEN
     SELECT * INTO req FROM arama.onboarding_request WHERE id=claim.result_resource_id AND account_id=a.id;
   ELSE
     INSERT INTO arama.onboarding_request(account_id,kind,name,timezone) VALUES(a.id,body->>'kind',body->>'name',body->>'timezone') RETURNING * INTO req;
     PERFORM arama.b603_commit(claim.id,req.id,NULL);
     PERFORM arama.b603_audit(a.id,NULL,NULL,'onboarding.request',req.id,correlation);
   END IF;
   RETURN jsonb_strip_nulls(jsonb_build_object('id',req.id,'kind',req.kind,'state',req.state,'resultId',req.result_id));
 ELSIF op='readOnboarding' THEN
   SELECT * INTO req FROM arama.onboarding_request WHERE id=(body->>'id')::uuid AND account_id=a.id;
   IF req.id IS NULL THEN RETURN jsonb_build_object('error',404); END IF;
   RETURN jsonb_strip_nulls(jsonb_build_object('id',req.id,'kind',req.kind,'state',req.state,'resultId',req.result_id));
 ELSIF op='acceptInvitation' THEN
   SELECT * INTO iv FROM arama.invitation WHERE id=(body->>'id')::uuid AND kind='membership' AND token_digest=decode(body->>'tokenHash','hex') FOR UPDATE;
   IF iv.id IS NULL THEN RETURN arama.b603_identity(op,access_hash,body,correlation); END IF;
   IF iv.issuer_id=a.id OR iv.expires_at<=statement_timestamp() OR NOT EXISTS(
     SELECT 1 FROM arama.credential c JOIN arama.contact_point cp ON cp.id=c.contact_point_id
     WHERE c.account_id=a.id AND c.login_digest=iv.recipient_digest AND c.revoked_at IS NULL AND cp.verified_at IS NOT NULL AND cp.revoked_at IS NULL)
   THEN RETURN jsonb_build_object('error',404); END IF;
   SELECT * INTO intent FROM arama.invitation_intent WHERE invitation_id=iv.id FOR UPDATE;
   IF intent.staff_role IS NULL OR NOT arama.b603b_invitable(iv.issuer_id,intent.issuer_context_id,iv.workspace_id,intent.site_ids,intent.action_ids,intent.staff_role)
      OR (intent.staff_role='T' AND NOT EXISTS(SELECT 1 FROM arama.practitioner_profile WHERE person_id=a.person_id AND professional_state='verified' FOR SHARE))
   THEN RETURN jsonb_build_object('error',404); END IF;
   IF iv.state<>'pending' THEN RETURN jsonb_build_object('error',404); END IF;
   claim=arama.b603_claim(a.id,'self','acceptMembership',body);
   INSERT INTO arama.membership(workspace_id,account_id,state) VALUES(iv.workspace_id,a.id,'active') RETURNING id INTO m;
   FOREACH si IN ARRAY intent.site_ids LOOP
     INSERT INTO arama.membership_scope(workspace_id,membership_id,site_id) VALUES(iv.workspace_id,m,si);
     FOREACH act IN ARRAY intent.action_ids LOOP
       INSERT INTO arama.permission_grant(workspace_id,membership_id,site_id,action_id,grantor_account_id) VALUES(iv.workspace_id,m,si,act,iv.issuer_id);
     END LOOP;
     IF intent.staff_role='T' THEN
       INSERT INTO arama.permission_grant(workspace_id,membership_id,site_id,action_id,grantor_account_id) VALUES(iv.workspace_id,m,si,'practitioner.profile.update',iv.issuer_id);
       IF NOT ('practitioner.profile.read'=ANY(intent.action_ids)) THEN
         INSERT INTO arama.permission_grant(workspace_id,membership_id,site_id,action_id,grantor_account_id) VALUES(iv.workspace_id,m,si,'practitioner.profile.read',iv.issuer_id);
       END IF;
     END IF;
     INSERT INTO arama.actor_context(account_id,role,workspace_id,membership_id,site_id) VALUES(a.id,intent.staff_role,iv.workspace_id,m,si);
   END LOOP;
   UPDATE arama.invitation SET state='accepted',consumed_at=statement_timestamp() WHERE id=iv.id;
   UPDATE arama.invitation_intent SET accepted_account_id=a.id,accepted_at=statement_timestamp() WHERE invitation_id=iv.id;
   PERFORM arama.b603_commit(claim.id,iv.id,NULL);
   PERFORM arama.b603_audit(a.id,NULL,iv.workspace_id,'membership.invitation.accept',iv.id,correlation);
   RETURN jsonb_build_object('id',iv.id);
 END IF;
 RETURN jsonb_build_object('error',404);
END $$;

CREATE FUNCTION b603b_tenant(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session; ctx arama.actor_context; req arama.onboarding_request; e arama.synthetic_approval;
 claim arama.operation_record; w arama.workspace; rec arama.patient_record; iv arama.invitation; intent arama.invitation_intent;
 review arama.identity_link_review; g arama.patient_access_grant; cc arama.care_case; m arama.membership;
 pp arama.practitioner_profile; ta arama.care_team_assignment; target uuid:=(body->>'id')::uuid;
 wk uuid; member_key uuid; si uuid; act text; target_context uuid; acts text[]; sites uuid[];
 approving boolean; found_site boolean:=false; result_key uuid; recipient_hash bytea;
BEGIN
 sess=arama.b603_authenticated(access_hash);
 IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401); END IF;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=context_key AND account_id=sess.account_id AND revoked_at IS NULL FOR SHARE;
 IF ctx.id IS NULL THEN RETURN jsonb_build_object('error',404); END IF;
 IF op='decideOnboarding' THEN
   IF ctx.role<>'O' THEN RETURN jsonb_build_object('error',404); END IF;
   SELECT * INTO req FROM arama.onboarding_request WHERE id=target FOR UPDATE;
   IF req.id IS NULL OR req.account_id=sess.account_id THEN RETURN jsonb_build_object('error',404); END IF;
   approving=body->>'decision'='approve';
   e=arama.b603b_evidence('onboarding',req.id,req.account_id,sess.account_id,approving,(body->>'evidenceRef')::uuid);
   IF e.id IS NULL THEN RETURN jsonb_build_object('error',422); END IF;
   IF NOT EXISTS(SELECT 1 FROM arama.account a JOIN arama.person p ON p.id=a.person_id WHERE a.id=req.account_id AND a.state='active' AND p.identity_state='verified') THEN RETURN jsonb_build_object('error',422); END IF;
   claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
   IF claim.state='committed' THEN
     RETURN jsonb_strip_nulls(jsonb_build_object('id',req.id,'kind',req.kind,'state',req.state,'resultId',req.result_id));
   END IF;
   IF req.state<>'pending' THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Already decided'; END IF;
   IF approving THEN
     PERFORM pg_advisory_xact_lock(hashtextextended(req.account_id::text,6033));
     IF req.kind='clinic' THEN
       -- One initial clinic workspace per applicant through this synthetic activation path.
       IF EXISTS(SELECT 1 FROM arama.workspace WHERE owner_account_id=req.account_id AND kind='clinic' AND state<>'archived') THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Already activated'; END IF;
       INSERT INTO arama.workspace(kind,name,owner_account_id,state) VALUES('clinic',req.name,req.account_id,'active') RETURNING id INTO wk;
       INSERT INTO arama.site(workspace_id,name,timezone,location_type,state) VALUES(wk,req.name,req.timezone,'physical','active');
       INSERT INTO arama.membership(workspace_id,account_id,state) VALUES(wk,req.account_id,'active') RETURNING id INTO member_key;
       INSERT INTO arama.membership_scope(workspace_id,membership_id) VALUES(wk,member_key);
       FOREACH act IN ARRAY ARRAY['workspace.read','workspace.configure','membership.read','membership.invite','membership.grant_revoke','patient.record.create','patient.record.search','patient.identity.read','patient.record.update','patient.site.link','patient.access.invite','patient.access.verify_grant','patient.access.revoke','identity.link.review','care.case.create','care.team.assign_revoke','service.read','service.manage','practitioner.profile.read'] LOOP
         INSERT INTO arama.permission_grant(workspace_id,membership_id,action_id,grantor_account_id) VALUES(wk,member_key,act,sess.account_id);
       END LOOP;
       INSERT INTO arama.actor_context(account_id,role,workspace_id,membership_id) VALUES(req.account_id,'M',wk,member_key);
       result_key=wk;
     ELSE
       INSERT INTO arama.practitioner_profile(person_id,profession,professional_state)
       SELECT person_id,'occupational_therapy','verified' FROM arama.account WHERE id=req.account_id RETURNING id INTO result_key;
     END IF;
   END IF;
   UPDATE arama.onboarding_request SET state=CASE WHEN approving THEN 'approved' ELSE 'rejected' END, reviewer_id=sess.account_id,approval_id=e.id,result_id=result_key,decided_at=statement_timestamp() WHERE id=req.id RETURNING * INTO req;
   PERFORM arama.b603_commit(claim.id,req.id,NULL);
   PERFORM arama.b603_audit(sess.account_id,ctx.id,wk,CASE WHEN approving THEN 'onboarding.approve' ELSE 'onboarding.reject' END,req.id,correlation);
   RETURN jsonb_strip_nulls(jsonb_build_object('id',req.id,'kind',req.kind,'state',req.state,'resultId',req.result_id));
 END IF;

 SELECT * INTO w FROM arama.workspace WHERE id=ctx.workspace_id AND state='active';
 IF w.id IS NULL THEN RETURN jsonb_build_object('error',404); END IF;
 IF op='inviteMembership' THEN
   IF target IS DISTINCT FROM w.id THEN RETURN jsonb_build_object('error',404); END IF;
   sites=ARRAY(SELECT jsonb_array_elements_text(body->'siteIds')::uuid);
   acts=ARRAY(SELECT jsonb_array_elements_text(body->'actionIds'));
   IF NOT arama.b603b_invitable(sess.account_id,ctx.id,w.id,sites,acts,body->>'role') THEN RETURN jsonb_build_object('error',404); END IF;
   recipient_hash=decode(body->>'recipientHash','hex');
   IF octet_length(recipient_hash)<>32 OR octet_length(decode(body->>'tokenHash','hex'))<>32 THEN RETURN jsonb_build_object('error',400); END IF;
   -- Hash the stable intent, never the freshly generated delivery secret.
   claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body-'tokenHash');
   IF claim.state='committed' THEN
     SELECT * INTO iv FROM arama.invitation WHERE id=claim.result_resource_id AND workspace_id=w.id;
     RETURN jsonb_build_object('id',iv.id,'state',iv.state,'expiresAt',iv.expires_at);
   END IF;
   PERFORM pg_advisory_xact_lock(hashtextextended(w.id::text||encode(recipient_hash,'hex'),6034));
   IF EXISTS(SELECT 1 FROM arama.invitation WHERE workspace_id=w.id AND kind='membership' AND recipient_digest=recipient_hash AND state='pending' AND expires_at>statement_timestamp()) THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
   INSERT INTO arama.invitation(workspace_id,issuer_id,kind,recipient_digest,token_digest,expires_at,state)
     VALUES(w.id,sess.account_id,'membership',recipient_hash,decode(body->>'tokenHash','hex'),statement_timestamp()+interval '1 day','pending') RETURNING * INTO iv;
   INSERT INTO arama.invitation_intent(invitation_id,issuer_context_id,action_ids,staff_role,site_ids) VALUES(iv.id,ctx.id,acts,body->>'role',sites);
   PERFORM arama.b603_commit(claim.id,iv.id,NULL);
   PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'membership.invite',iv.id,correlation);
   RETURN jsonb_build_object('id',iv.id,'state',iv.state,'expiresAt',iv.expires_at,'deliver',true);
 ELSIF op IN ('decideReview','verifyGrant') THEN
   SELECT r.* INTO review FROM arama.identity_link_review r JOIN arama.invitation i ON i.id=r.invitation_id
   WHERE r.id=CASE WHEN op='decideReview' THEN target ELSE (body->>'reviewId')::uuid END AND i.workspace_id=w.id FOR UPDATE OF r;
   IF review.id IS NULL THEN RETURN jsonb_build_object('error',404); END IF;
   SELECT * INTO iv FROM arama.invitation WHERE id=review.invitation_id AND workspace_id=w.id AND state='accepted';
   SELECT * INTO rec FROM arama.patient_record WHERE id=iv.record_id AND workspace_id=w.id AND state='active';
   SELECT * INTO intent FROM arama.invitation_intent WHERE invitation_id=iv.id;
   IF rec.id IS NULL OR intent.accepted_account_id IS NULL OR sess.account_id IN (iv.issuer_id,intent.accepted_account_id)
      OR NOT arama.b603_record_allowed(sess.account_id,ctx.id,rec.id,'identity.link.review')
      OR NOT arama.b603_record_allowed(sess.account_id,ctx.id,rec.id,'patient.access.verify_grant')
   THEN RETURN jsonb_build_object('error',404); END IF;
   FOR si IN SELECT site_id FROM arama.patient_site_access WHERE workspace_id=w.id AND record_id=rec.id AND revoked_at IS NULL AND valid_from<=statement_timestamp() AND (valid_until IS NULL OR valid_until>statement_timestamp()) LOOP
     IF arama.b603_staff(sess.account_id,ctx.id,'identity.link.review',w.id,si,ARRAY['M','R','T'])
       AND arama.b603_staff(sess.account_id,ctx.id,'patient.access.verify_grant',w.id,si,ARRAY['M','R','T']) THEN found_site=true; EXIT; END IF;
   END LOOP;
   IF NOT found_site THEN RETURN jsonb_build_object('error',404); END IF;
   IF op='decideReview' THEN
     approving=body->>'decision'='approve';
     e=arama.b603b_evidence('identity_review',review.id,intent.accepted_account_id,sess.account_id,approving,(body->>'evidenceRef')::uuid);
     IF e.id IS NULL THEN RETURN jsonb_build_object('error',422); END IF;
     claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
     IF claim.state='committed' THEN RETURN jsonb_build_object('id',review.id); END IF;
     IF review.state<>'pending' THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Already decided'; END IF;
     UPDATE arama.identity_link_review SET state=CASE WHEN approving THEN 'approved' ELSE 'rejected' END,reviewer_id=sess.account_id,evidence_ref=e.id::text,decided_at=statement_timestamp() WHERE id=review.id RETURNING * INTO review;
     PERFORM arama.b603_commit(claim.id,review.id,NULL);
     PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,CASE WHEN approving THEN 'identity.link.approve' ELSE 'identity.link.reject' END,review.id,correlation);
     RETURN jsonb_build_object('id',review.id);
   END IF;
   IF target IS DISTINCT FROM rec.id OR (body->>'invitationId')::uuid IS DISTINCT FROM iv.id THEN RETURN jsonb_build_object('error',404); END IF;
   IF review.state<>'approved' OR review.reviewer_id IS DISTINCT FROM sess.account_id
      OR body->'actionIds' IS DISTINCT FROM '["patient.identity.read"]'::jsonb OR intent.action_ids IS DISTINCT FROM ARRAY['patient.identity.read']
   THEN RETURN jsonb_build_object('error',422); END IF;
   e=arama.b603b_evidence('identity_review',review.id,intent.accepted_account_id,sess.account_id,true,review.evidence_ref::uuid);
   IF e.id IS NULL THEN RETURN jsonb_build_object('error',422); END IF;
   -- Self linking never changes a patient subject's person or merges records.
   IF NOT EXISTS(SELECT 1 FROM arama.account a JOIN arama.person p ON p.id=a.person_id WHERE a.id=intent.accepted_account_id AND a.state='active' AND p.identity_state='verified')
      OR (iv.kind='self_access' AND NOT EXISTS(SELECT 1 FROM arama.patient_subject ps JOIN arama.account a ON a.person_id=ps.person_id WHERE ps.id=rec.subject_id AND ps.identity_state='verified' AND a.id=intent.accepted_account_id))
   THEN RETURN jsonb_build_object('error',422); END IF;
   claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
   IF claim.state='committed' THEN
     SELECT * INTO g FROM arama.patient_access_grant WHERE id=claim.result_resource_id AND revoked_at IS NULL AND valid_until>statement_timestamp();
     IF g.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='AR404',MESSAGE='Unavailable'; END IF;
     RETURN jsonb_build_object('id',g.id,'revision',g.revision::text);
   END IF;
   PERFORM pg_advisory_xact_lock(hashtextextended(rec.id::text||intent.accepted_account_id::text,6035));
   IF review.grant_id IS NOT NULL OR EXISTS(
     SELECT 1 FROM arama.patient_access_grant ga JOIN arama.patient_grant_scope gs ON gs.grant_id=ga.id
     WHERE ga.account_id=intent.accepted_account_id AND gs.record_id=rec.id AND ga.revoked_at IS NULL AND (ga.valid_until IS NULL OR ga.valid_until>statement_timestamp()))
   THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
   INSERT INTO arama.patient_access_grant(account_id,subject_id,kind,evidence_ref,valid_until)
     VALUES(intent.accepted_account_id,rec.subject_id,CASE iv.kind WHEN 'self_access' THEN 'self' ELSE 'caregiver' END,e.id::text,e.expires_at) RETURNING * INTO g;
   INSERT INTO arama.patient_grant_scope(workspace_id,grant_id,subject_id,record_id,action_id) VALUES(w.id,g.id,rec.subject_id,rec.id,'patient.identity.read');
   INSERT INTO arama.actor_context(account_id,role,workspace_id,patient_grant_id,record_id) VALUES(g.account_id,CASE g.kind WHEN 'self' THEN 'P' ELSE 'G' END,w.id,g.id,rec.id);
   UPDATE arama.identity_link_review SET grant_id=g.id WHERE id=review.id;
   PERFORM arama.b603_commit(claim.id,g.id,g.revision);
   PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'patient.access.verify_grant',g.id,correlation);
   RETURN jsonb_build_object('id',g.id,'revision',g.revision::text);
 ELSIF op='revokeGrant' THEN
   IF ctx.role='G' THEN RETURN arama.b603_tenant(op,access_hash,context_key,body,correlation); END IF;
   SELECT r.* INTO review FROM arama.identity_link_review r JOIN arama.invitation i ON i.id=r.invitation_id WHERE r.grant_id=target AND i.workspace_id=w.id;
   SELECT * INTO iv FROM arama.invitation WHERE id=review.invitation_id;
   IF review.id IS NULL OR review.reviewer_id IS DISTINCT FROM sess.account_id OR NOT arama.b603_record_allowed(sess.account_id,ctx.id,iv.record_id,'patient.access.revoke')
   THEN RETURN jsonb_build_object('error',404); END IF;
   SELECT * INTO g FROM arama.patient_access_grant WHERE id=target FOR UPDATE;
   IF g.id IS NULL OR EXISTS(SELECT 1 FROM arama.patient_grant_scope WHERE grant_id=g.id AND (workspace_id<>w.id OR record_id<>iv.record_id)) THEN RETURN jsonb_build_object('error',404); END IF;
   claim=arama.b603_claim(sess.account_id,ctx.id::text,'reviewerRevokeGrant',body);
   IF claim.state='committed' THEN RETURN jsonb_build_object('id',g.id,'revision',g.revision::text); END IF;
   IF g.revoked_at IS NOT NULL THEN RAISE EXCEPTION USING ERRCODE='AR404',MESSAGE='Unavailable'; END IF;
   IF g.revision::text IS DISTINCT FROM body->>'revision' THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale revision'; END IF;
   UPDATE arama.patient_access_grant SET revoked_at=statement_timestamp(),revision=revision+1 WHERE id=g.id RETURNING * INTO g;
   UPDATE arama.actor_context SET revoked_at=statement_timestamp() WHERE patient_grant_id=g.id;
   PERFORM arama.b603_commit(claim.id,g.id,g.revision);
   PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'patient.access.revoke',g.id,correlation);
   RETURN jsonb_build_object('id',g.id,'revision',g.revision::text);
 ELSIF op='team' THEN
   SELECT * INTO cc FROM arama.care_case WHERE id=target AND workspace_id=w.id AND state IN ('pending','active') FOR UPDATE;
   IF cc.id IS NULL OR ctx.role<>'M' OR NOT arama.b603_record_allowed(sess.account_id,ctx.id,cc.record_id,'care.team.assign_revoke') THEN RETURN jsonb_build_object('error',404); END IF;
   SELECT * INTO m FROM arama.membership WHERE id=(body->>'membershipId')::uuid AND workspace_id=w.id FOR SHARE;
   SELECT * INTO pp FROM arama.practitioner_profile WHERE id=(body->>'practitionerId')::uuid FOR SHARE;
   IF m.id IS NULL OR pp.id IS NULL OR m.account_id=sess.account_id OR NOT EXISTS(SELECT 1 FROM arama.account WHERE id=m.account_id AND person_id=pp.person_id) THEN RETURN jsonb_build_object('error',404); END IF;
   IF body->'actions' IS DISTINCT FROM '["care.case.clinical.read"]'::jsonb THEN RETURN jsonb_build_object('error',422); END IF;
   approving=(body->>'enabled')::boolean;
   IF approving THEN
     IF pp.professional_state<>'verified' THEN RETURN jsonb_build_object('error',422); END IF;
     -- Require common record site, manager scope, and active therapist capability.
     FOR si IN SELECT site_id FROM arama.patient_site_access WHERE workspace_id=w.id AND record_id=cc.record_id AND revoked_at IS NULL AND valid_from<=statement_timestamp() AND (valid_until IS NULL OR valid_until>statement_timestamp()) LOOP
       IF arama.b603_staff(sess.account_id,ctx.id,'care.team.assign_revoke',w.id,si,ARRAY['M']) THEN
         FOR target_context IN SELECT id FROM arama.actor_context WHERE membership_id=m.id AND account_id=m.account_id AND role='T' AND revoked_at IS NULL LOOP
           IF arama.b603_staff(m.account_id,target_context,'care.case.clinical.read',w.id,si,ARRAY['T']) THEN found_site=true; END IF;
         END LOOP;
       END IF;
     END LOOP;
     IF NOT found_site THEN RETURN jsonb_build_object('error',404); END IF;
     e=arama.b603b_evidence('care_team',cc.id,m.id,sess.account_id,true);
     IF e.id IS NULL THEN RETURN jsonb_build_object('error',422); END IF;
   END IF;
   claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
   IF claim.state='committed' THEN
     IF cc.revision<>claim.result_revision THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
     RETURN jsonb_build_object('id',cc.id,'revision',cc.revision::text);
   END IF;
   IF cc.revision::text IS DISTINCT FROM body->>'revision' THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale revision'; END IF;
   SELECT * INTO ta FROM arama.care_team_assignment WHERE case_id=cc.id AND workspace_id=w.id AND membership_id=m.id AND practitioner_id=pp.id AND revoked_at IS NULL AND (valid_until IS NULL OR valid_until>statement_timestamp()) FOR UPDATE;
   IF approving THEN
     IF ta.id IS NOT NULL THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Already assigned'; END IF;
     IF EXISTS(SELECT 1 FROM arama.care_team_assignment WHERE synthetic_approval_id=e.id) THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Approval consumed'; END IF;
     INSERT INTO arama.care_team_assignment(workspace_id,case_id,membership_id,practitioner_id,actions,grantor_id,valid_until,synthetic_approval_id)
       VALUES(w.id,cc.id,m.id,pp.id,ARRAY['care.case.clinical.read'],sess.account_id,e.expires_at,e.id);
   ELSE
     IF ta.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='AR404',MESSAGE='Unavailable'; END IF;
     UPDATE arama.care_team_assignment SET revoked_at=statement_timestamp() WHERE id=ta.id;
   END IF;
   UPDATE arama.care_case SET state=CASE WHEN approving THEN 'active' ELSE state END,revision=revision+1 WHERE id=cc.id RETURNING * INTO cc;
   PERFORM arama.b603_commit(claim.id,cc.id,cc.revision);
   PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,CASE WHEN approving THEN 'care.team.assign' ELSE 'care.team.revoke' END,cc.id,correlation);
   RETURN jsonb_build_object('id',cc.id,'revision',cc.revision::text);
 END IF;
 RETURN jsonb_build_object('error',404);
END $$;

REVOKE ALL ON FUNCTION b603b_evidence(text,uuid,uuid,uuid,boolean,uuid) FROM PUBLIC;
ALTER FUNCTION b603b_evidence(text,uuid,uuid,uuid,boolean,uuid) OWNER TO arama_iam_owner;
REVOKE ALL ON FUNCTION b603b_invitable(uuid,uuid,uuid,uuid[],text[],text) FROM PUBLIC;
ALTER FUNCTION b603b_invitable(uuid,uuid,uuid,uuid[],text[],text) OWNER TO arama_iam_owner;
REVOKE ALL ON FUNCTION b603b_identity(text,bytea,jsonb,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION b603b_identity(text,bytea,jsonb,uuid) TO arama_api_identity;
ALTER FUNCTION b603b_identity(text,bytea,jsonb,uuid) OWNER TO arama_iam_owner;
REVOKE ALL ON FUNCTION b603b_tenant(text,bytea,uuid,jsonb,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION b603b_tenant(text,bytea,uuid,jsonb,uuid) TO arama_api_tenant;
ALTER FUNCTION b603b_tenant(text,bytea,uuid,jsonb,uuid) OWNER TO arama_iam_owner;
REVOKE CREATE ON SCHEMA arama FROM arama_iam_owner;
INSERT INTO arama_meta.schema_health(stage) VALUES ('B06-03b');
