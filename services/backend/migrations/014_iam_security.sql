-- B06-03c: encrypted record-contact transport and narrow IAM lifecycle commands.
SET LOCAL search_path=arama,pg_catalog;
GRANT CREATE ON SCHEMA arama TO arama_iam_owner;
-- Explicitly delegable patient invitation initiation (not reviewer/grant authority).
SET LOCAL ROLE arama_iam_owner;
CREATE OR REPLACE FUNCTION arama.b603b_invitable(issuer uuid,ctx uuid,w uuid,sites uuid[],actions text[],staff_role text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE si uuid; act text;
BEGIN
 IF staff_role NOT IN ('T','R') OR cardinality(sites)<1 OR cardinality(sites)>100
    OR NOT ('workspace.read'=ANY(actions)) OR NOT (actions <@ ARRAY['workspace.read','membership.read','patient.identity.read','patient.record.search','patient.record.create','patient.record.update','patient.access.invite','service.read','practitioner.profile.read','care.case.clinical.read'])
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
GRANT UPDATE(revoked_at) ON membership_scope,service_provider_assignment TO arama_iam_owner;
CREATE POLICY iam_revoke ON membership_scope FOR UPDATE TO arama_iam_owner USING(true) WITH CHECK(true);
CREATE POLICY iam_revoke ON service_provider_assignment FOR UPDATE TO arama_iam_owner USING(true) WITH CHECK(true);
-- All contact values created by this stage use a versioned authenticated envelope.
-- Validate existing rows; abort on unknown legacy plaintext/envelopes rather than silently deleting or converting them.
ALTER TABLE patient_record ADD CONSTRAINT contact_envelope_v1 CHECK(contact_ciphertext IS NULL OR
 (octet_length(contact_ciphertext) BETWEEN 36 AND 160 AND substring(contact_ciphertext FROM 1 FOR 5)=decode('4152435401','hex')));

CREATE FUNCTION b603d_web(op text,refresh_hash bytea,access_hash bytea,correlation uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE sess arama.session;
BEGIN
 IF octet_length(refresh_hash)<>32 THEN RETURN jsonb_build_object('error',401); END IF;
 IF op='logout' THEN
   PERFORM pg_advisory_xact_lock(hashtextextended(encode(refresh_hash,'hex'),603));
   SELECT * INTO sess FROM arama.session WHERE refresh_digest=refresh_hash FOR UPDATE;
   IF sess.id IS NOT NULL AND sess.revoked_at IS NULL THEN
     UPDATE arama.session SET revoked_at=statement_timestamp() WHERE id=sess.id;
     PERFORM arama.b603_audit(sess.account_id,NULL,NULL,'auth.web.logout',sess.id,correlation);
   END IF;
   RETURN jsonb_build_object('ok',true);
 ELSIF op IN ('csrf','pair') THEN
   SELECT s.* INTO sess FROM arama.session s JOIN arama.account a ON a.id=s.account_id
   WHERE s.refresh_digest=refresh_hash AND s.revoked_at IS NULL AND s.refresh_expires_at>statement_timestamp()
     AND a.state='active' AND (op='csrf' OR (s.access_digest=access_hash AND s.expires_at>statement_timestamp()))
   FOR SHARE OF s,a;
   IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401); END IF;
   RETURN jsonb_build_object('ok',true,'refreshExpiresAt',sess.refresh_expires_at);
 END IF;
 RETURN jsonb_build_object('error',404);
END $$;

-- The application seals/opens envelopes with a keyring never supplied to SQL.
-- The database authenticates and authorizes the record, and stores only the envelope.
CREATE FUNCTION b603d_tenant(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE sess arama.session; ctx arama.actor_context; w arama.workspace; rec arama.patient_record; member arama.membership;
 iv arama.invitation; intent arama.invitation_intent; claim arama.operation_record; result jsonb;
 target uuid:=(body->>'id')::uuid; record_key uuid; site_key uuid; person_key uuid; subject_key uuid;
 envelope bytea; allowed boolean:=false; page_limit integer; cursor_key uuid;
BEGIN
 -- Keep the old RPCs private behind this single reviewed tenant dispatcher.
 IF op IN ('readProfile','updateProfile','services','createService','updateService','assignProvider') THEN
   RETURN arama.b603c_catalog(op,access_hash,context_key,body,correlation);
 END IF;
 IF op IN ('decideOnboarding','inviteMembership','revokeGrant','team') THEN
   RETURN arama.b603b_tenant(op,access_hash,context_key,body,correlation);
 END IF;
 IF op NOT IN ('record','createRecord','updateRecord','revokeMembership','revokeInvitation','identityReviews','decideReview','verifyGrant','onboardingQueue') THEN
   RETURN arama.b603_tenant(op,access_hash,context_key,body,correlation);
 END IF;
 sess=arama.b603_authenticated(access_hash);
 IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401); END IF;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=context_key AND account_id=sess.account_id AND revoked_at IS NULL FOR SHARE;
 IF ctx.id IS NULL THEN RETURN jsonb_build_object('error',404); END IF;
 page_limit=LEAST(100,GREATEST(1,COALESCE((body->>'limit')::integer,30)));
 cursor_key=(body->>'cursor')::uuid;
 IF op='onboardingQueue' THEN
   IF ctx.role<>'O' THEN RETURN jsonb_build_object('error',404); END IF;
   SELECT COALESCE(jsonb_agg(item ORDER BY id),'[]'::jsonb) INTO result FROM (
     SELECT r.id,jsonb_build_object('id',r.id,'kind',r.kind,'name',r.name,'state',r.state) item
     FROM arama.onboarding_request r WHERE r.state='pending' AND (cursor_key IS NULL OR r.id>cursor_key) ORDER BY r.id LIMIT page_limit+1) q;
   RETURN arama.b603_page(result,page_limit);
 END IF;
 SELECT * INTO w FROM arama.workspace WHERE id=ctx.workspace_id AND state='active';
 IF w.id IS NULL THEN RETURN jsonb_build_object('error',404); END IF;

 IF op IN ('record','createRecord','updateRecord') THEN
   IF body?'contact' THEN RETURN jsonb_build_object('error',422); END IF;
   IF body?'contactEnvelope' THEN
     IF op='record' OR body->>'contactFingerprint' IS NULL OR body->>'contactFingerprint' !~ '^[a-f0-9]{64}$'
       OR body->>'contactEnvelope' IS NULL OR body->>'contactEnvelope' !~ '^(?:[a-f0-9]{2}){36,160}$'
     THEN RETURN jsonb_build_object('error',400); END IF;
     envelope=decode(body->>'contactEnvelope','hex');
     IF substring(envelope FROM 1 FOR 5)<>decode('4152435401','hex') THEN RETURN jsonb_build_object('error',400); END IF;
     IF ctx.role NOT IN ('T','R','M') THEN RETURN jsonb_build_object('error',404); END IF;
     IF op='createRecord' THEN
       record_key=(body->>'contactRecordId')::uuid;
       IF record_key IS NULL OR NOT arama.b603_staff(sess.account_id,ctx.id,'patient.record.create',w.id,target,ARRAY['T','R','M'])
          OR NOT EXISTS(SELECT 1 FROM arama.site WHERE id=target AND workspace_id=w.id AND state='active')
       THEN RETURN jsonb_build_object('error',404); END IF;
       claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body-'contactEnvelope');
       IF claim.state='committed' THEN
         SELECT * INTO rec FROM arama.patient_record WHERE id=claim.result_resource_id AND workspace_id=w.id;
         IF rec.id IS NULL OR NOT arama.b603_record_allowed(sess.account_id,ctx.id,rec.id,'patient.identity.read') THEN RETURN jsonb_build_object('error',404); END IF;
         IF rec.revision<>claim.result_revision THEN RETURN jsonb_build_object('error',409); END IF;
       ELSE
         INSERT INTO arama.person(display_name,identity_state) VALUES(body->>'displayName','provisional') RETURNING id INTO person_key;
         INSERT INTO arama.patient_subject(person_id,identity_state) VALUES(person_key,'provisional') RETURNING id INTO subject_key;
         INSERT INTO arama.patient_record(id,workspace_id,subject_id,display_name,search_key,birth_date,reported_age_months,age_as_of,created_by,state,contact_ciphertext)
          VALUES(record_key,w.id,subject_key,body->>'displayName',lower(body->>'displayName'),(body->>'birthDate')::date,(body->>'reportedAgeMonths')::integer,(body->>'ageAsOf')::date,sess.account_id,'active',envelope) RETURNING * INTO rec;
         INSERT INTO arama.patient_site_access(workspace_id,record_id,site_id,reason) VALUES(w.id,rec.id,target,'registration');
         PERFORM arama.b603_commit(claim.id,rec.id,rec.revision);
         PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'patient.record.create',rec.id,correlation);
       END IF;
     ELSE
       SELECT * INTO rec FROM arama.patient_record WHERE id=target AND workspace_id=w.id;
       IF rec.id IS NULL OR NOT arama.b603_record_allowed(sess.account_id,ctx.id,rec.id,'patient.record.update')
          OR NOT arama.b603_record_allowed(sess.account_id,ctx.id,rec.id,'patient.identity.read') THEN RETURN jsonb_build_object('error',404); END IF;
       IF rec.state<>'active' THEN RETURN jsonb_build_object('error',409); END IF;
       claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body-'contactEnvelope');
       IF claim.state='committed' THEN
         IF rec.revision<>claim.result_revision THEN RETURN jsonb_build_object('error',409); END IF;
       ELSE
         UPDATE arama.patient_record SET display_name=COALESCE(body->>'displayName',display_name),
           search_key=COALESCE(lower(body->>'displayName'),search_key),
           birth_date=CASE WHEN body?'reportedAgeMonths' THEN NULL WHEN body?'birthDate' THEN (body->>'birthDate')::date ELSE birth_date END,
           reported_age_months=CASE WHEN body?'birthDate' THEN NULL WHEN body?'reportedAgeMonths' THEN (body->>'reportedAgeMonths')::integer ELSE reported_age_months END,
           age_as_of=CASE WHEN body?'birthDate' THEN NULL WHEN body?'ageAsOf' THEN (body->>'ageAsOf')::date ELSE age_as_of END,
           contact_ciphertext=envelope,revision=revision+1 WHERE id=rec.id AND revision::text=body->>'revision' AND state='active' RETURNING * INTO rec;
         IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale revision'; END IF;
         PERFORM arama.b603_commit(claim.id,rec.id,rec.revision);
         PERFORM arama.b603_audit(sess.account_id,ctx.id,w.id,'patient.record.update',rec.id,correlation);
       END IF;
     END IF;
     result=arama.b603_record_view(rec);
   ELSE
     result=arama.b603_tenant(op,access_hash,context_key,body,correlation);
     IF result?'error' THEN RETURN result; END IF;
   END IF;
   -- Contact only in authorized staff detail/own mutation response, never in lists,
   -- P/G projections, global search, audit, or public API ciphertext fields.
   IF (op='record' OR body?'contactEnvelope') AND ctx.role IN ('T','R','M') AND arama.b603_record_allowed(sess.account_id,ctx.id,(result->>'id')::uuid,'patient.identity.read') THEN
     SELECT * INTO rec FROM arama.patient_record WHERE id=(result->>'id')::uuid AND workspace_id=w.id AND revision::text=result->>'revision' FOR SHARE;
     IF rec.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
     IF rec.contact_ciphertext IS NOT NULL THEN
       result=result||jsonb_build_object('contactEnvelope',encode(rec.contact_ciphertext,'hex'));
     END IF;
   END IF;
   RETURN result;
 ELSIF op='revokeMembership' THEN
   -- Whole membership revocation is clinic-wide M authority; a branch-scoped M
   -- cannot revoke another branch's relationship. Protect owner, M/F and self.
   IF ctx.role<>'M' OR ctx.site_id IS NOT NULL OR w.kind<>'clinic'
      OR NOT arama.b603_staff(sess.account_id,ctx.id,'membership.grant_revoke',w.id,NULL,ARRAY['M'])
      OR NOT EXISTS(SELECT 1 FROM arama.membership_scope WHERE membership_id=ctx.membership_id AND site_id IS NULL AND revoked_at IS NULL AND valid_from<=statement_timestamp() AND (valid_until IS NULL OR valid_until>statement_timestamp()))
      OR NOT EXISTS(SELECT 1 FROM arama.permission_grant WHERE membership_id=ctx.membership_id AND site_id IS NULL AND action_id='membership.grant_revoke' AND revoked_at IS NULL AND valid_from<=statement_timestamp() AND (valid_until IS NULL OR valid_until>statement_timestamp()))
   THEN RETURN jsonb_build_object('error',404); END IF;
   IF (body->>'reason') IS NULL OR body->>'reason' NOT IN ('relationship_ended','access_withdrawn','security_concern','other') THEN RETURN jsonb_build_object('error',422); END IF;
   SELECT * INTO member FROM arama.membership WHERE id=target AND workspace_id=w.id;
   IF member.id IS NULL OR member.account_id=sess.account_id OR member.account_id=w.owner_account_id
      OR EXISTS(SELECT 1 FROM arama.actor_context WHERE membership_id=member.id AND role NOT IN ('R','T'))
      OR NOT EXISTS(SELECT 1 FROM arama.actor_context WHERE membership_id=member.id AND role IN ('R','T'))
   THEN RETURN jsonb_build_object('error',404); END IF;
   -- Lock selectors before member; reauthorize after locks. In-flight transactions
   -- either finish before revoke commits or fail; no restoration of old roles.
   PERFORM 1 FROM arama.actor_context WHERE membership_id=member.id ORDER BY id FOR UPDATE;
   SELECT * INTO member FROM arama.membership WHERE id=member.id AND workspace_id=w.id FOR UPDATE;
   claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
   IF claim.state='committed' THEN
     IF member.state<>'revoked' OR member.revision<>claim.result_revision THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
     RETURN jsonb_build_object('id',member.id,'revision',member.revision::text);
   END IF;
   IF member.state<>'active' THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
   IF member.revision::text IS DISTINCT FROM body->>'revision' THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale revision'; END IF;
   UPDATE arama.membership SET state='revoked',revision=revision+1 WHERE id=member.id RETURNING * INTO member;
   UPDATE arama.actor_context SET revoked_at=statement_timestamp() WHERE membership_id=member.id AND revoked_at IS NULL;
   UPDATE arama.membership_scope SET revoked_at=statement_timestamp() WHERE membership_id=member.id AND revoked_at IS NULL;
   UPDATE arama.permission_grant SET revoked_at=statement_timestamp() WHERE membership_id=member.id AND revoked_at IS NULL;
   UPDATE arama.care_case c SET revision=c.revision+1 WHERE c.workspace_id=w.id AND EXISTS(
     SELECT 1 FROM arama.care_team_assignment t WHERE t.case_id=c.id AND t.membership_id=member.id AND t.revoked_at IS NULL);
   UPDATE arama.care_team_assignment SET revoked_at=statement_timestamp() WHERE membership_id=member.id AND revoked_at IS NULL;
   UPDATE arama.service_provider_assignment SET revoked_at=statement_timestamp() WHERE membership_id=member.id AND revoked_at IS NULL;
   UPDATE arama.invitation i SET state='revoked' FROM arama.invitation_intent ii JOIN arama.actor_context c ON c.id=ii.issuer_context_id
    WHERE i.id=ii.invitation_id AND i.state='pending' AND i.workspace_id=w.id AND c.membership_id=member.id;
   PERFORM arama.b603_commit(claim.id,member.id,member.revision);
   INSERT INTO arama.audit_event(actor_account_id,actor_context_id,workspace_id,verb,resource_id,outcome,safe_reason_code,correlation_id)
   VALUES(sess.account_id,ctx.id,w.id,'membership.revoke',member.id,'ok',body->>'reason',correlation);
   RETURN jsonb_build_object('id',member.id,'revision',member.revision::text);
 ELSIF op='revokeInvitation' THEN
   IF (body->>'reason') IS NULL OR body->>'reason' NOT IN ('issuer_cancelled','recipient_error','duplicate','other') THEN RETURN jsonb_build_object('error',422); END IF;
   SELECT * INTO iv FROM arama.invitation WHERE id=target AND workspace_id=w.id AND issuer_id=sess.account_id FOR UPDATE;
   SELECT * INTO intent FROM arama.invitation_intent WHERE invitation_id=iv.id;
   IF iv.id IS NULL OR intent.issuer_context_id IS DISTINCT FROM ctx.id THEN RETURN jsonb_build_object('error',404); END IF;
   IF iv.kind='membership' THEN
     FOREACH site_key IN ARRAY intent.site_ids LOOP
       IF NOT arama.b603_staff(sess.account_id,ctx.id,'membership.invite',w.id,site_key,ARRAY['M']) THEN RETURN jsonb_build_object('error',404); END IF;
     END LOOP;
   ELSIF NOT arama.b603_record_allowed(sess.account_id,ctx.id,iv.record_id,'patient.access.invite') THEN RETURN jsonb_build_object('error',404); END IF;
   claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
   IF claim.state='committed' THEN RETURN jsonb_build_object('id',iv.id); END IF;
   IF iv.state<>'pending' THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
   UPDATE arama.invitation SET state='revoked' WHERE id=iv.id;
   PERFORM arama.b603_commit(claim.id,iv.id,NULL);
   INSERT INTO arama.audit_event(actor_account_id,actor_context_id,workspace_id,verb,resource_id,outcome,safe_reason_code,correlation_id)
   VALUES(sess.account_id,ctx.id,w.id,'invitation.revoke',iv.id,'ok',body->>'reason',correlation);
   RETURN jsonb_build_object('id',iv.id);
 ELSIF op IN ('identityReviews','decideReview','verifyGrant') THEN
   IF op='identityReviews' THEN record_key=target;
   ELSE
     SELECT i.* INTO iv FROM arama.identity_link_review r JOIN arama.invitation i ON i.id=r.invitation_id
       WHERE r.id=CASE WHEN op='decideReview' THEN target ELSE (body->>'reviewId')::uuid END AND i.workspace_id=w.id AND i.state='accepted';
     SELECT * INTO intent FROM arama.invitation_intent WHERE invitation_id=iv.id;
     IF iv.id IS NULL OR NOT arama.b603_record_allowed(iv.issuer_id,intent.issuer_context_id,iv.record_id,'patient.access.invite') THEN RETURN jsonb_build_object('error',404); END IF;
     record_key=iv.record_id;
   END IF;
   IF record_key IS NULL OR NOT arama.b603_record_allowed(sess.account_id,ctx.id,record_key,'identity.link.review')
       OR NOT arama.b603_record_allowed(sess.account_id,ctx.id,record_key,'patient.access.verify_grant') THEN RETURN jsonb_build_object('error',404); END IF;
   FOR site_key IN SELECT site_id FROM arama.patient_site_access WHERE workspace_id=w.id AND record_id=record_key AND revoked_at IS NULL AND valid_from<=statement_timestamp() AND (valid_until IS NULL OR valid_until>statement_timestamp()) LOOP
     IF arama.b603_staff(sess.account_id,ctx.id,'identity.link.review',w.id,site_key,ARRAY['M','R','T'])
        AND arama.b603_staff(sess.account_id,ctx.id,'patient.access.verify_grant',w.id,site_key,ARRAY['M','R','T']) THEN allowed=true; EXIT; END IF;
   END LOOP;
   IF NOT allowed THEN RETURN jsonb_build_object('error',404); END IF;
   IF op='identityReviews' THEN
     SELECT COALESCE(jsonb_agg(item ORDER BY id),'[]'::jsonb) INTO result FROM (
       SELECT r.id,jsonb_build_object('id',r.id,'invitationId',i.id,'state',r.state,'createdAt',r.created_at) item
       FROM arama.identity_link_review r JOIN arama.invitation i ON i.id=r.invitation_id JOIN arama.invitation_intent ii ON ii.invitation_id=i.id
       WHERE i.workspace_id=w.id AND i.record_id=record_key AND i.state='accepted'
        AND sess.account_id NOT IN (i.issuer_id,ii.accepted_account_id)
        AND (cursor_key IS NULL OR r.id>cursor_key) ORDER BY r.id LIMIT page_limit+1) q;
     RETURN arama.b603_page(result,page_limit);
   END IF;
   RETURN arama.b603b_tenant(op,access_hash,context_key,body,correlation);
 END IF;
 RETURN jsonb_build_object('error',404);
END $$;

REVOKE ALL ON FUNCTION b603d_web(text,bytea,bytea,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION b603d_web(text,bytea,bytea,uuid) TO arama_api_identity;
ALTER FUNCTION b603d_web(text,bytea,bytea,uuid) OWNER TO arama_iam_owner;
REVOKE ALL ON FUNCTION b603d_tenant(text,bytea,uuid,jsonb,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION b603d_tenant(text,bytea,uuid,jsonb,uuid) TO arama_api_tenant;
ALTER FUNCTION b603d_tenant(text,bytea,uuid,jsonb,uuid) OWNER TO arama_iam_owner;
SET LOCAL ROLE arama_iam_owner;
REVOKE EXECUTE ON FUNCTION arama.b603_tenant(text,bytea,uuid,jsonb,uuid),arama.b603b_tenant(text,bytea,uuid,jsonb,uuid),arama.b603c_catalog(text,bytea,uuid,jsonb,uuid) FROM arama_api_tenant;
SET LOCAL ROLE arama_migration_owner;
REVOKE CREATE ON SCHEMA arama FROM arama_iam_owner;
INSERT INTO arama_meta.schema_health(stage) VALUES ('B06-03c');
