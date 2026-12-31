-- B08-06a2: reversible whole-record archive/restore, aggregate impact, exact review.
SET LOCAL search_path=arama,pg_catalog;
GRANT CREATE ON SCHEMA arama TO arama_iam_owner;
SET LOCAL ROLE arama_iam_owner;
CREATE OR REPLACE FUNCTION arama.b604_owner_actions(kind text) RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT ARRAY['patient.record.archive_restore','schedule.agenda.read','schedule.availability.preview','schedule.shift.read','schedule.shift.change','appointment.create','appointment.cancel_scope','appointment.confirm','appointment.reschedule_scope','booking_request.read','booking_request.decide'] || CASE WHEN kind='private_practice' THEN ARRAY['schedule.private_block.manage','appointment.clinical.start','appointment.clinical.complete','booking_request.create','booking_request.withdraw','clinical.goal.manage','clinical.note.write','clinical.note.read','clinical.share.manage','exercise.catalog.read','exercise.personal.write','exercise.favorite.manage','plan.draft.write','plan.publish_renew_end','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read','conversation.read','conversation.send','message.read_mark','followup.task.manage','attachment.upload_link','attachment.read','attachment.revoke_link','reminder.manage'] ELSE ARRAY['appointment.arrival.record','reminder.manage'] || arama.b609_fin_actions() END
$$;
CREATE OR REPLACE FUNCTION arama.b603b_invitable(issuer uuid,ctx uuid,w uuid,sites uuid[],actions text[],staff_role text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE si uuid; act text;
BEGIN
 IF staff_role NOT IN ('T','R') OR cardinality(sites)<1 OR cardinality(sites)>100
    OR NOT ('workspace.read'=ANY(actions)) OR NOT (actions <@ (ARRAY['workspace.read','membership.read','patient.identity.read','patient.record.search','patient.record.create','patient.record.update','patient.record.archive_restore','patient.access.invite','service.read','practitioner.profile.read','care.case.clinical.read','schedule.agenda.read','schedule.availability.preview','schedule.shift.read','schedule.shift.change','appointment.create','appointment.cancel_scope','appointment.confirm','appointment.reschedule_scope','appointment.arrival.record','appointment.clinical.start','appointment.clinical.complete','booking_request.read','booking_request.create','booking_request.decide','booking_request.withdraw','clinical.goal.manage','clinical.note.write','clinical.note.read','clinical.share.manage','exercise.catalog.read','exercise.personal.write','exercise.favorite.manage','plan.draft.write','plan.publish_renew_end','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read','conversation.read','conversation.send','message.read_mark','followup.task.manage','attachment.upload_link','attachment.read','attachment.revoke_link','reminder.manage'] || arama.b609_fin_actions()))
    OR (staff_role='R' AND actions&&ARRAY['care.case.clinical.read','appointment.clinical.start','appointment.clinical.complete','clinical.goal.manage','clinical.note.write','clinical.note.read','clinical.share.manage','exercise.catalog.read','exercise.personal.write','exercise.favorite.manage','plan.draft.write','plan.publish_renew_end','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read','conversation.read','conversation.send','message.read_mark','followup.task.manage','attachment.upload_link','attachment.read','attachment.revoke_link','finance.price.manage'])
    OR (staff_role='T' AND actions&&(ARRAY['patient.record.search','patient.record.update','appointment.arrival.record'] || arama.b609_fin_actions()))
 THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT 1 FROM arama.workspace WHERE id=w AND kind='clinic' AND state='active') THEN RETURN false; END IF;
 FOREACH si IN ARRAY sites LOOP
   IF NOT arama.b603_staff(issuer,ctx,'membership.invite',w,si,ARRAY['M']) THEN RETURN false; END IF;
   FOREACH act IN ARRAY actions LOOP
     IF act IN ('appointment.clinical.start','appointment.clinical.complete','booking_request.create','booking_request.withdraw','clinical.goal.manage','clinical.note.write','clinical.note.read','clinical.share.manage','exercise.catalog.read','exercise.personal.write','exercise.favorite.manage','plan.draft.write','plan.publish_renew_end','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read','conversation.read','conversation.send','message.read_mark','followup.task.manage','attachment.upload_link','attachment.read','attachment.revoke_link','reminder.manage') THEN
       IF NOT arama.b603_staff(issuer,ctx,'membership.grant_revoke',w,si,ARRAY['M']) THEN RETURN false; END IF;
     ELSIF act<>'care.case.clinical.read' AND NOT arama.b603_staff(issuer,ctx,act,w,si,ARRAY['M']) THEN RETURN false; END IF;
   END LOOP;
 END LOOP;
 RETURN true;
END $$;
CREATE OR REPLACE FUNCTION arama.b606_permissions(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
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
      OR grant_actions&&revoke_actions OR NOT ((grant_actions||revoke_actions) <@ (ARRAY['workspace.read','membership.read','patient.record.create','patient.record.search','patient.identity.read','patient.record.update','patient.record.archive_restore','service.read','schedule.agenda.read','schedule.availability.preview','schedule.shift.read','schedule.shift.change','appointment.create','appointment.cancel_scope','appointment.confirm','appointment.reschedule_scope','appointment.arrival.record','appointment.clinical.start','appointment.clinical.complete','booking_request.read','booking_request.create','booking_request.decide','booking_request.withdraw','clinical.goal.manage','clinical.note.write','clinical.note.read','clinical.share.manage','exercise.catalog.read','exercise.personal.write','exercise.favorite.manage','plan.draft.write','plan.publish_renew_end','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read','conversation.read','conversation.send','message.read_mark','followup.task.manage','attachment.upload_link','attachment.read','attachment.revoke_link','reminder.manage'] || arama.b609_fin_actions()))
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
       IF action_key IN ('appointment.clinical.start','appointment.clinical.complete','booking_request.create','booking_request.withdraw','clinical.goal.manage','clinical.note.write','clinical.note.read','clinical.share.manage','exercise.catalog.read','exercise.personal.write','exercise.favorite.manage','plan.draft.write','plan.publish_renew_end','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read','conversation.read','conversation.send','message.read_mark','followup.task.manage','attachment.upload_link','attachment.read','attachment.revoke_link','reminder.manage') THEN
         -- Same explicit delegation authority as the M016 invitation path.
         IF NOT arama.b603_staff(sess.account_id,ctx.id,'membership.grant_revoke',w.id,site_key,ARRAY['M']) THEN RETURN jsonb_build_object('error',403);END IF;
       ELSIF NOT arama.b603_staff(sess.account_id,ctx.id,action_key,w.id,site_key,ARRAY['M']) THEN RETURN jsonb_build_object('error',403);END IF;
       IF action_key=ANY(grant_actions) AND ((action_key IN ('appointment.clinical.start','appointment.clinical.complete','clinical.goal.manage','clinical.note.write','clinical.note.read','clinical.share.manage','exercise.catalog.read','exercise.personal.write','exercise.favorite.manage','plan.draft.write','plan.publish_renew_end','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read','conversation.read','conversation.send','message.read_mark','followup.task.manage','attachment.upload_link','attachment.read','attachment.revoke_link','finance.price.manage') AND EXISTS(SELECT 1 FROM arama.actor_context c WHERE c.membership_id=member.id AND c.revoked_at IS NULL AND c.role='R')) OR ((action_key IN ('appointment.arrival.record','patient.record.search','patient.record.update') OR action_key=ANY(arama.b609_fin_actions())) AND EXISTS(SELECT 1 FROM arama.actor_context c WHERE c.membership_id=member.id AND c.revoked_at IS NULL AND c.role='T'))) THEN RETURN jsonb_build_object('error',422);END IF;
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
CREATE OR REPLACE FUNCTION arama.b603_record_allowed(account_key uuid, context_key uuid, record_key uuid, action_key text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE rec arama.patient_record; ctx arama.actor_context; access_site uuid;
BEGIN
 IF action_key IN ('care.case.create','patient.record.update','patient.access.invite','patient.access.verify_grant','identity.link.review') THEN
   SELECT * INTO rec FROM arama.patient_record WHERE id=record_key AND state='active' FOR SHARE;
 ELSE SELECT * INTO rec FROM arama.patient_record WHERE id=record_key;END IF;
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
CREATE OR REPLACE FUNCTION arama.b607_case_allowed(a uuid,c uuid,case_key uuid,act text) RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE ctx arama.actor_context;cc arama.care_case;rec arama.patient_record;si uuid;
BEGIN
 SELECT * INTO ctx FROM arama.actor_context WHERE id=c AND account_id=a AND revoked_at IS NULL FOR SHARE;
 SELECT * INTO cc FROM arama.care_case WHERE id=case_key AND workspace_id=ctx.workspace_id AND state='active' FOR SHARE;
 SELECT * INTO rec FROM arama.patient_record WHERE id=cc.record_id AND workspace_id=ctx.workspace_id AND (state='active' OR (state='archived' AND ctx.role='T' AND act IN ('care.case.clinical.read','clinical.note.read','plan.published.read','occurrence.outcome.read','clinical.progress.read'))) FOR SHARE;
 IF ctx.id IS NULL OR cc.id IS NULL OR rec.id IS NULL THEN RETURN false;END IF;
 IF ctx.role IN ('P','G') THEN
   PERFORM 1 FROM arama.patient_site_access sa JOIN arama.site s ON s.id=sa.site_id AND s.workspace_id=sa.workspace_id WHERE sa.record_id=rec.id AND s.state='active' AND sa.revoked_at IS NULL AND sa.valid_from<=statement_timestamp() AND (sa.valid_until IS NULL OR sa.valid_until>statement_timestamp()) AND (ctx.site_id IS NULL OR ctx.site_id=s.id) LIMIT 1 FOR SHARE OF s;
   RETURN FOUND AND arama.b605_patient_allowed(a,c,rec.id,act);
 END IF;
 IF ctx.role<>'T' THEN RETURN false;END IF;
 PERFORM 1 FROM arama.care_team_assignment ta JOIN arama.practitioner_profile pp ON pp.id=ta.practitioner_id JOIN arama.account ac ON ac.person_id=pp.person_id
 WHERE ta.case_id=cc.id AND ta.workspace_id=cc.workspace_id AND ta.membership_id=ctx.membership_id AND ac.id=a AND pp.professional_state='verified' AND 'care.case.clinical.read'=ANY(ta.actions)
 AND ta.revoked_at IS NULL AND ta.valid_from<=statement_timestamp() AND (ta.valid_until IS NULL OR ta.valid_until>statement_timestamp()) LIMIT 1 FOR SHARE OF ta,pp;
 IF NOT FOUND THEN RETURN false;END IF;
 FOR si IN SELECT sa.site_id FROM arama.patient_site_access sa WHERE sa.record_id=rec.id AND sa.workspace_id=cc.workspace_id AND sa.revoked_at IS NULL AND sa.valid_from<=statement_timestamp() AND (sa.valid_until IS NULL OR sa.valid_until>statement_timestamp()) LOOP
   IF arama.b603_staff(a,c,'care.case.clinical.read',cc.workspace_id,si,ARRAY['T']) AND arama.b603_staff(a,c,act,cc.workspace_id,si,ARRAY['T']) THEN RETURN true;END IF;
 END LOOP;
 RETURN false;
END $$;

-- Whole-record state affects every currently linked site. Check *every* live
-- link before revealing aggregate commitments or changing global record state.
CREATE FUNCTION arama.b617_lifecycle_allowed(a uuid,c arama.actor_context,r uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE si uuid; seen boolean:=false;
BEGIN
 IF c.role NOT IN ('T','R','M') OR NOT COALESCE(arama.b603_record_allowed(a,c.id,r,'patient.identity.read')
    AND arama.b603_record_allowed(a,c.id,r,'patient.record.archive_restore'),false)
    OR NOT EXISTS(SELECT 1 FROM arama.patient_record WHERE id=r AND workspace_id=c.workspace_id)
 THEN RETURN false;END IF;
 FOR si IN SELECT site_id FROM arama.patient_site_access WHERE workspace_id=c.workspace_id AND record_id=r
   AND revoked_at IS NULL AND valid_from<=statement_timestamp() AND (valid_until IS NULL OR valid_until>statement_timestamp())
 LOOP
   seen=true;
   IF NOT arama.b603_staff(a,c.id,'patient.record.archive_restore',c.workspace_id,si,ARRAY['T','R','M'])
      OR NOT arama.b603_staff(a,c.id,'patient.identity.read',c.workspace_id,si,ARRAY['T','R','M']) THEN RETURN false;END IF;
 END LOOP;
 RETURN seen;
END $$;
REVOKE ALL ON FUNCTION arama.b617_lifecycle_allowed(uuid,arama.actor_context,uuid) FROM PUBLIC;

-- No clinical content or balance details are returned: only commitment counts
-- under an explicit record-wide authority. Hash exact row/revision snapshots to
-- reject stale review even if the aggregate counts happen not to change.
CREATE FUNCTION arama.b617_lifecycle_impact(r arama.patient_record) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE ap jsonb;req jsonb;pl jsonb;ch jsonb;dest text;
BEGIN
 SELECT COALESCE(jsonb_agg(jsonb_build_array(id,revision) ORDER BY id),'[]') INTO ap FROM arama.appointment
  WHERE workspace_id=r.workspace_id AND record_id=r.id AND state IN ('scheduled','confirmed','in_progress');
 SELECT COALESCE(jsonb_agg(jsonb_build_array(id,revision) ORDER BY id),'[]') INTO req FROM arama.booking_request
  WHERE workspace_id=r.workspace_id AND record_id=r.id AND state='pending';
 SELECT COALESCE(jsonb_agg(jsonb_build_array(p.id,p.revision) ORDER BY p.id),'[]') INTO pl FROM arama.treatment_plan p
  JOIN arama.care_case cc ON cc.id=p.case_id AND cc.workspace_id=p.workspace_id
  WHERE p.workspace_id=r.workspace_id AND cc.record_id=r.id AND p.state IN ('active','draft');
 SELECT COALESCE(jsonb_agg(jsonb_build_array(v.id,v.revision,view->>'balanceMinor') ORDER BY v.id),'[]') INTO ch
 FROM arama.visit_charge v JOIN arama.appointment a ON a.id=v.appointment_id AND a.workspace_id=v.workspace_id
 CROSS JOIN LATERAL (SELECT arama.b609_charge_view(v) AS view) q
 WHERE v.workspace_id=r.workspace_id AND a.record_id=r.id
   AND (v.state='needs_policy' OR v.review_required OR (v.state='assessed' AND (view->>'balanceMinor')::numeric<>0));
 dest=CASE r.state WHEN 'active' THEN 'archived' ELSE 'active' END;
 RETURN jsonb_build_object('id',r.id,'revision',r.revision::text,'state',r.state,'targetState',dest,
   'openAppointments',jsonb_array_length(ap),'pendingRequests',jsonb_array_length(req),
   'openPlans',jsonb_array_length(pl),'unsettledCharges',jsonb_array_length(ch),
   'reviewToken',encode(sha256(convert_to(jsonb_build_array(r.id,r.revision,r.state,dest,ap,req,pl,ch)::text,'UTF8')),'hex'));
END $$;
REVOKE ALL ON FUNCTION arama.b617_lifecycle_impact(arama.patient_record) FROM PUBLIC;

CREATE FUNCTION arama.b617_lifecycle(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session;ctx arama.actor_context;r arama.patient_record;impact jsonb;claim arama.operation_record;dest text;
BEGIN
 sess=arama.b603_authenticated(access_hash);IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401);END IF;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=context_key AND account_id=sess.account_id AND revoked_at IS NULL FOR SHARE;
 SELECT * INTO r FROM arama.patient_record WHERE id=(body->>'id')::uuid AND workspace_id=ctx.workspace_id;
 IF ctx.id IS NULL OR r.id IS NULL OR NOT arama.b617_lifecycle_allowed(sess.account_id,ctx,r.id) THEN RETURN jsonb_build_object('error',404);END IF;
 IF op='recordLifecyclePreview' THEN RETURN arama.b617_lifecycle_impact(r);END IF;
 IF op<>'recordLifecycleChange' THEN RETURN jsonb_build_object('error',400);END IF;
 -- Serialize with new book/request/case/plan writes holding this row FOR SHARE.
 SELECT * INTO r FROM arama.patient_record WHERE id=r.id FOR UPDATE;
 IF NOT arama.b617_lifecycle_allowed(sess.account_id,ctx,r.id) THEN RETURN jsonb_build_object('error',404);END IF;
 claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
 IF claim.state='committed' THEN
   IF r.id<>claim.result_resource_id OR r.revision<>claim.result_revision THEN RETURN jsonb_build_object('error',409);END IF;
   RETURN arama.b603_record_view(r);
 END IF;
 IF r.revision::text IS DISTINCT FROM body->>'revision' THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale revision';END IF;
 impact=arama.b617_lifecycle_impact(r);dest=body->>'targetState';
 IF dest IS DISTINCT FROM impact->>'targetState' OR body->>'reviewToken' IS DISTINCT FROM impact->>'reviewToken'
    OR NOT COALESCE((body->>'acknowledged')::boolean,false)
    OR NOT COALESCE(body->>'reason' IN ('patient_request','administrative','correction','other'),false)
 THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Review changed';END IF;
 -- Restore cannot create a second active record for one known subject.
 IF dest='active' AND EXISTS(SELECT 1 FROM arama.patient_record x WHERE x.workspace_id=r.workspace_id AND x.subject_id=r.subject_id AND x.id<>r.id AND x.state='active')
 THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Active record conflict';END IF;
 UPDATE arama.patient_record SET state=dest,revision=revision+1 WHERE id=r.id RETURNING * INTO r;
 PERFORM arama.b603_commit(claim.id,r.id,r.revision);
 INSERT INTO arama.audit_event(actor_account_id,actor_context_id,workspace_id,verb,resource_id,outcome,safe_reason_code,correlation_id)
 VALUES(sess.account_id,ctx.id,r.workspace_id,CASE dest WHEN 'archived' THEN 'patient.record.archive' ELSE 'patient.record.restore' END,r.id,'ok',body->>'reason',correlation);
 RETURN arama.b603_record_view(r);
END $$;
REVOKE ALL ON FUNCTION arama.b617_lifecycle(text,bytea,uuid,jsonb,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION arama.b617_lifecycle(text,bytea,uuid,jsonb,uuid) TO arama_api_tenant;
CREATE OR REPLACE FUNCTION arama.b613_operation_allowed(a uuid,c arama.actor_context,o arama.operation_record) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE svc arama.service_offering; share arama.clinical_share_grant; ch arama.visit_charge; si uuid; ck uuid; asset arama.attachment; link arama.attachment_link; act text;
BEGIN
 -- The operation stores no branch/action payload. Require exact original actor/context,
 -- a current workspace-wide manager, and administrative authority at every current
 -- active site of the existing non-protected target before disclosing even its status.
 IF o.account_id IS DISTINCT FROM a OR o.context_key IS DISTINCT FROM c.id::text THEN RETURN false;END IF;
 IF o.command_kind='recordLifecycleChange' THEN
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
CREATE OR REPLACE FUNCTION arama.b613_recover_scoped(access_hash bytea,context_id uuid,body jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session;ctx arama.actor_context;k text:=body->>'commandKind';
BEGIN
 sess=arama.b603_authenticated(access_hash);IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401);END IF;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=context_id AND account_id=sess.account_id AND revoked_at IS NULL FOR SHARE;
 IF ctx.id IS NULL OR NOT COALESCE(
   arama.b603_staff(sess.account_id,ctx.id,'workspace.read',ctx.workspace_id,ctx.site_id,ARRAY['T','R','M','F'])
   OR (ctx.role IN ('P','G') AND arama.b603_record_allowed(sess.account_id,ctx.id,ctx.record_id,'patient.identity.read')),false)
 THEN RETURN jsonb_build_object('error',404);END IF;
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
   'createRecord','updateRecord','recordLifecycleChange','createCase','schBook','schReschedule','schRequestDecide','schConfirm','schCancel','schArrival','schClinicalStart','schClinicalComplete','schRequestCreate','schRequestWithdraw','schShiftCreate','schShiftUpdate','membershipPermissions','schExceptionCreate','schExceptionUpdate','schExceptionRevoke','schBlockCreate','schBlockUpdate','schBlockRevoke','inviteMembership','revokeMembership','revokeInvitation','invitePatient','decideReview','verifyGrant','reviewerRevokeGrant','comAssetCreate','comLinkCreate','comLinkRevoke',
   'careExerciseCreate','careGoalCreate','careGoalUpdate','carePlanCreate','carePlanPatch','carePlanPublish','carePlanDiscard','carePlanEnd','carePlanRenew','careOutcomeReport','careOutcomeAmend','careNoteCreate','careNoteRevise','careShareCreate','careShareRevoke','updateProfile','createService','updateService','revokeProvider','assignProvider',
   'comConversationCreate','comMessageSend','comMessageRead','comNotificationRead','comPreferenceUpdate','comReminderCreate','comReminderUpdate','comFollowupCreate','comFollowupUpdate',
   'checkoutTermsSet','finPriceCreate','checkoutIntent','checkoutSimulate','checkoutRefund','finPayment','finCashClose','finChargeAdjust','finRefund','finCorrection'
 ) THEN RETURN jsonb_build_object('error',400);END IF;
 RETURN arama.b613_recover_core(sess.account_id,ctx.id::text,k,(body->>'clientKey')::uuid,ctx);
END $$;
SET LOCAL ROLE arama_migration_owner;
INSERT INTO permission_grant(workspace_id,membership_id,action_id,grantor_account_id)
SELECT w.id,m.id,'patient.record.archive_restore',w.owner_account_id FROM workspace w
 JOIN membership m ON m.workspace_id=w.id AND m.account_id=w.owner_account_id
WHERE w.state='active' AND m.state='active'
 AND EXISTS(SELECT 1 FROM actor_context c WHERE c.membership_id=m.id AND c.revoked_at IS NULL
 AND (c.role='M' AND w.kind='clinic' OR c.role='T' AND w.kind='private_practice'))
 AND NOT EXISTS(SELECT 1 FROM permission_grant g WHERE g.membership_id=m.id AND g.action_id='patient.record.archive_restore');
REVOKE CREATE ON SCHEMA arama FROM arama_iam_owner;
INSERT INTO arama_meta.schema_health(stage) VALUES('B08-06a2');
