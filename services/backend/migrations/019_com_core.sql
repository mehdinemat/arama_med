-- B06-05b synthetic COM. All delivery/storage production providers remain disabled.
SET LOCAL search_path=arama,pg_catalog;
GRANT CREATE ON SCHEMA arama TO arama_iam_owner;
ALTER TABLE conversation ADD COLUMN patient_grant_id uuid REFERENCES patient_access_grant(id), ADD COLUMN team_assignment_id uuid;
ALTER TABLE conversation ADD FOREIGN KEY(workspace_id,team_assignment_id) REFERENCES care_team_assignment(workspace_id,id), ADD CHECK(num_nonnulls(patient_grant_id,team_assignment_id) IN (0,2));
CREATE UNIQUE INDEX com_pair ON conversation(case_id,patient_grant_id,team_assignment_id);
ALTER TABLE conversation_participant ADD COLUMN context_id uuid REFERENCES actor_context(id);
CREATE UNIQUE INDEX com_participant_context ON conversation_participant(conversation_id,context_id);
ALTER TABLE attachment ADD COLUMN claimed_mime text, ADD COLUMN uploader_context_id uuid REFERENCES actor_context(id);
ALTER TABLE attachment_link ADD COLUMN revoked_reason text;
CREATE UNIQUE INDEX com_asset_one_link ON attachment_link(attachment_id);
ALTER TABLE reminder ADD COLUMN creator_context_id uuid REFERENCES actor_context(id), ADD COLUMN source_revision bigint, ADD COLUMN source_plan_revision_id uuid REFERENCES plan_revision(id);
CREATE UNIQUE INDEX com_task_source ON followup_task(assignment_id,source_kind,source_id);
ALTER TABLE notification ADD COLUMN recipient_context_id uuid REFERENCES actor_context(id);
CREATE UNIQUE INDEX com_event_version ON domain_event(event_type,resource_id,resource_revision);
CREATE INDEX com_participant_lookup ON conversation_participant(context_id,conversation_id);
CREATE INDEX com_message_lookup ON message(conversation_id,id);
CREATE INDEX com_notification_lookup ON notification(recipient_context_id,id);
CREATE INDEX com_reminder_context ON reminder(creator_context_id,id);
CREATE INDEX com_reminder_appointment ON reminder(appointment_id) WHERE state='scheduled';
CREATE INDEX com_reminder_plan ON reminder(plan_id) WHERE state='scheduled';
-- Only a fixed, tiny synthetic fixture can enter this store. No arbitrary user content or public URLs.
CREATE TABLE synthetic_asset_bytes (
 attachment_id uuid PRIMARY KEY REFERENCES attachment(id), content bytea NOT NULL CHECK(octet_length(content) BETWEEN 1 AND 8192)
);
ALTER TABLE synthetic_asset_bytes ENABLE ROW LEVEL SECURITY;
ALTER TABLE synthetic_asset_bytes FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON synthetic_asset_bytes TO arama_migration_owner USING(true) WITH CHECK(true);
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON message FOR EACH ROW EXECUTE FUNCTION reject_history_mutation();
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON synthetic_asset_bytes FOR EACH ROW EXECUTE FUNCTION reject_history_mutation();
DO $$ DECLARE t text;BEGIN
 FOREACH t IN ARRAY ARRAY['conversation','conversation_participant','message','message_receipt','followup_task','reminder','attachment','attachment_link','notification_preference','notification','domain_event','outbox_job','synthetic_asset_bytes'] LOOP
  EXECUTE format('GRANT SELECT,INSERT ON arama.%I TO arama_iam_owner',t);
  EXECUTE format('CREATE POLICY com_select ON arama.%I FOR SELECT TO arama_iam_owner USING(true)',t);
  EXECUTE format('CREATE POLICY com_insert ON arama.%I FOR INSERT TO arama_iam_owner WITH CHECK(true)',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['conversation','conversation_participant','message_receipt','followup_task','reminder','attachment','attachment_link','notification_preference','notification'] LOOP
  EXECUTE format('CREATE POLICY com_update ON arama.%I FOR UPDATE TO arama_iam_owner USING(true) WITH CHECK(true)',t);
 END LOOP;
END $$;
GRANT UPDATE(state,revision) ON conversation TO arama_iam_owner;
GRANT UPDATE(revoked_at) ON conversation_participant TO arama_iam_owner;
GRANT UPDATE(delivered_at,read_at) ON message_receipt TO arama_iam_owner;
GRANT UPDATE(state,due_at,revision) ON followup_task TO arama_iam_owner;
GRANT UPDATE(state,scheduled_at,revision,source_revision,source_plan_revision_id) ON reminder TO arama_iam_owner;
GRANT UPDATE(state,detected_mime,checksum,revision) ON attachment TO arama_iam_owner;
GRANT UPDATE(revoked_at,revoked_reason) ON attachment_link TO arama_iam_owner;
GRANT UPDATE(enabled,revision) ON notification_preference TO arama_iam_owner;
GRANT UPDATE(read_at) ON notification TO arama_iam_owner;

CREATE FUNCTION b608_t_actions() RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT ARRAY['conversation.read','conversation.send','message.read_mark','followup.task.manage','reminder.manage','attachment.upload_link','attachment.read','attachment.revoke_link']
$$;
INSERT INTO permission_grant(workspace_id,membership_id,action_id,grantor_account_id)
SELECT w.id,m.id,act,w.owner_account_id FROM workspace w JOIN membership m ON m.workspace_id=w.id AND m.account_id=w.owner_account_id
CROSS JOIN LATERAL unnest(CASE WHEN w.kind='private_practice' THEN b608_t_actions() ELSE ARRAY['reminder.manage'] END) a(act)
WHERE w.kind IN ('private_practice','clinic') AND w.state='active' AND m.state='active'
 AND EXISTS(SELECT 1 FROM actor_context c WHERE c.membership_id=m.id AND c.revoked_at IS NULL AND (w.kind='private_practice' AND c.role='T' OR w.kind='clinic' AND c.role='M'))
 AND NOT EXISTS(SELECT 1 FROM permission_grant g WHERE g.membership_id=m.id AND g.action_id=act);

-- Current participant authorization binds the exact context and grant/assignment.
CREATE FUNCTION b608_participant_allowed(p arama.conversation_participant,cv arama.conversation,act text) RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE ctx arama.actor_context;
BEGIN
 IF p.id IS NULL OR cv.id IS NULL OR cv.patient_grant_id IS NULL OR cv.team_assignment_id IS NULL OR p.context_id IS NULL OR p.conversation_id<>cv.id OR p.workspace_id<>cv.workspace_id OR p.revoked_at IS NOT NULL OR p.valid_from>statement_timestamp() OR (p.valid_until IS NOT NULL AND p.valid_until<=statement_timestamp()) THEN RETURN false;END IF;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=p.context_id AND account_id=p.account_id AND workspace_id=cv.workspace_id AND revoked_at IS NULL FOR SHARE;
 IF ctx.id IS NULL OR NOT arama.b607_case_allowed(p.account_id,ctx.id,cv.case_id,act) THEN RETURN false;END IF;
 IF ctx.role IN ('P','G') THEN RETURN COALESCE(p.patient_grant_id=cv.patient_grant_id AND p.patient_grant_id=ctx.patient_grant_id,false);END IF;
 IF ctx.role<>'T' OR p.team_assignment_id IS DISTINCT FROM cv.team_assignment_id THEN RETURN false;END IF;
 PERFORM 1 FROM arama.care_team_assignment t JOIN arama.practitioner_profile pp ON pp.id=t.practitioner_id JOIN arama.account ac ON ac.person_id=pp.person_id AND ac.id=ctx.account_id WHERE t.id=p.team_assignment_id AND t.case_id=cv.case_id AND t.membership_id=ctx.membership_id AND t.workspace_id=cv.workspace_id AND pp.professional_state='verified' AND 'care.case.clinical.read'=ANY(t.actions) AND t.revoked_at IS NULL AND t.valid_from<=statement_timestamp() AND (t.valid_until IS NULL OR t.valid_until>statement_timestamp()) FOR SHARE;
 RETURN FOUND;
END $$;
CREATE FUNCTION b608_conv_allowed(a uuid,c uuid,conversation_key uuid,act text) RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE cv arama.conversation;p arama.conversation_participant;
BEGIN
 SELECT * INTO cv FROM arama.conversation WHERE id=conversation_key FOR SHARE;
 SELECT * INTO p FROM arama.conversation_participant WHERE conversation_id=cv.id AND context_id=c AND account_id=a AND revoked_at IS NULL FOR SHARE;
 RETURN arama.b608_participant_allowed(p,cv,'conversation.read') AND (act='conversation.read' OR arama.b608_participant_allowed(p,cv,act));
END $$;
CREATE FUNCTION b608_conversation_view(cv arama.conversation,a uuid,c uuid) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',cv.id,'title',COALESCE((SELECT pe.display_name FROM arama.conversation_participant cp JOIN arama.account ac ON ac.id=cp.account_id JOIN arama.person pe ON pe.id=ac.person_id WHERE cp.conversation_id=cv.id AND cp.context_id<>c ORDER BY cp.id LIMIT 1),'Conversation'),'state',cv.state,'revision',cv.revision::text)
$$;
CREATE FUNCTION b608_message_view(m arama.message,a uuid) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_strip_nulls(jsonb_build_object('id',m.id,'senderLabel',pe.display_name,'sentAt',m.created_at,'kind',m.kind,'body',m.body,'mine',m.sender_id=a,
 'attachmentLinkIds',COALESCE((SELECT jsonb_agg(l.id ORDER BY l.id) FROM arama.attachment_link l JOIN arama.attachment s ON s.id=l.attachment_id AND s.state='accepted' WHERE l.message_id=m.id AND l.revoked_at IS NULL),'[]'),
 'readAt',(SELECT mr.read_at FROM arama.message_receipt mr WHERE mr.message_id=m.id AND (mr.recipient_id=a OR m.sender_id=a) ORDER BY mr.id LIMIT 1)))
 FROM arama.account ac JOIN arama.person pe ON pe.id=ac.person_id WHERE ac.id=m.sender_id
$$;
-- Events carry only references; no body, file, name or address enters outbox.
CREATE FUNCTION b608_event(w uuid,a uuid,c uuid,kind text,resource uuid,rev bigint,audience uuid,correlation uuid,available timestamptz DEFAULT statement_timestamp(),consumer_key text DEFAULT 'notification-v1') RETURNS uuid LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE event_key uuid;
BEGIN
 INSERT INTO arama.domain_event(workspace_id,actor_account_id,actor_context_id,system_actor,event_type,resource_id,resource_revision,audience_ref,correlation_id)
 VALUES(w,a,c,CASE WHEN a IS NULL THEN 'synthetic-domain' ELSE NULL END,kind,resource,rev,audience,correlation)
 ON CONFLICT(event_type,resource_id,resource_revision) DO NOTHING RETURNING id INTO event_key;
 IF event_key IS NULL THEN SELECT id INTO event_key FROM arama.domain_event WHERE event_type=kind AND resource_id=resource AND resource_revision=rev;END IF;
 INSERT INTO arama.outbox_job(event_id,consumer,dedupe_key,state,available_at)
 VALUES(event_key,consumer_key,event_key::text||':'||consumer_key,'ready',available) ON CONFLICT(dedupe_key) DO NOTHING;
 RETURN event_key;
END $$;
CREATE FUNCTION b608_in_app_enabled(a uuid,kind text) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT COALESCE((SELECT enabled FROM arama.notification_preference WHERE account_id=a AND event_type=kind AND channel='in_app'),true)
$$;
-- Two fixed endpoints per conversation; no implicit organizational participants.
CREATE FUNCTION b608_conversations(op text,a uuid,c uuid,input jsonb,correlation uuid) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE ctx arama.actor_context;cc arama.care_case;cv arama.conversation;peer arama.actor_context;t arama.care_team_assignment;p arama.conversation_participant;
 claim arama.operation_record;target uuid:=(input->>'id')::uuid;items jsonb:='[]';lim int:=COALESCE((input->>'limit')::int,30);cursor_key uuid:=(input->>'cursor')::uuid;row_view jsonb;grant_key uuid;assignment_key uuid;patient_ctx uuid;therapist_ctx uuid;
BEGIN
 SELECT * INTO ctx FROM arama.actor_context WHERE id=c AND account_id=a AND revoked_at IS NULL FOR SHARE;
 SELECT * INTO cc FROM arama.care_case WHERE id=target AND workspace_id=ctx.workspace_id;
 IF cc.id IS NULL OR NOT arama.b607_case_allowed(a,c,cc.id,'conversation.read') THEN RETURN jsonb_build_object('error',404);END IF;
 IF op='comConversationList' THEN
   FOR cv IN SELECT v.* FROM arama.conversation v JOIN arama.conversation_participant cp ON cp.conversation_id=v.id AND cp.context_id=c AND cp.account_id=a WHERE v.case_id=cc.id AND (cursor_key IS NULL OR v.id>cursor_key) ORDER BY v.id LOOP
     IF arama.b608_conv_allowed(a,c,cv.id,'conversation.read') THEN items=items||jsonb_build_array(arama.b608_conversation_view(cv,a,c));EXIT WHEN jsonb_array_length(items)>lim;END IF;
   END LOOP;
   RETURN arama.b603_page(items,lim);
 END IF;
 IF NOT arama.b607_case_allowed(a,c,cc.id,'conversation.send') THEN RETURN jsonb_build_object('error',404);END IF;
 -- Return eligible peers only for this exact case and role; labels and eligible context ref only.
 IF op='comConversationPeers' THEN
   FOR peer IN SELECT x.* FROM arama.actor_context x WHERE x.workspace_id=cc.workspace_id AND x.account_id<>a AND x.revoked_at IS NULL AND ((ctx.role='T' AND x.role IN ('P','G') AND x.record_id=cc.record_id) OR (ctx.role IN ('P','G') AND x.role='T')) AND (cursor_key IS NULL OR x.id>cursor_key) ORDER BY x.id LOOP
     IF arama.b607_case_allowed(peer.account_id,peer.id,cc.id,'conversation.read') THEN
       SELECT jsonb_build_object('id',peer.id,'label',pe.display_name,'role',peer.role) INTO row_view FROM arama.account ac JOIN arama.person pe ON pe.id=ac.person_id WHERE ac.id=peer.account_id;
       items=items||jsonb_build_array(row_view);EXIT WHEN jsonb_array_length(items)>lim;
     END IF;
   END LOOP;
   RETURN arama.b603_page(items,lim);
 END IF;
 SELECT * INTO peer FROM arama.actor_context WHERE id=(input->>'peerContextId')::uuid AND workspace_id=cc.workspace_id AND account_id<>a AND revoked_at IS NULL FOR SHARE;
 IF peer.id IS NULL OR NOT ((ctx.role='T' AND peer.role IN ('P','G') AND peer.record_id=cc.record_id) OR (ctx.role IN ('P','G') AND peer.role='T')) OR NOT arama.b607_case_allowed(peer.account_id,peer.id,cc.id,'conversation.read') THEN RETURN jsonb_build_object('error',404);END IF;
 IF ctx.role='T' THEN grant_key=peer.patient_grant_id;patient_ctx=peer.id;therapist_ctx=c;
 ELSE grant_key=ctx.patient_grant_id;patient_ctx=c;therapist_ctx=peer.id;END IF;
 SELECT ta.* INTO t FROM arama.care_team_assignment ta JOIN arama.actor_context tc ON tc.membership_id=ta.membership_id AND tc.id=therapist_ctx JOIN arama.practitioner_profile pp ON pp.id=ta.practitioner_id JOIN arama.account ac ON ac.person_id=pp.person_id AND ac.id=tc.account_id
 WHERE pp.professional_state='verified' AND 'care.case.clinical.read'=ANY(ta.actions) AND ta.case_id=cc.id AND ta.workspace_id=cc.workspace_id AND ta.revoked_at IS NULL AND ta.valid_from<=statement_timestamp() AND (ta.valid_until IS NULL OR ta.valid_until>statement_timestamp()) ORDER BY ta.id LIMIT 1 FOR SHARE OF ta;
 IF t.id IS NULL OR grant_key IS NULL THEN RETURN jsonb_build_object('error',404);END IF;
 assignment_key=t.id;
 claim=arama.b603_claim(a,c::text,op,input);
 INSERT INTO arama.conversation(workspace_id,case_id,purpose,state,patient_grant_id,team_assignment_id)
 VALUES(cc.workspace_id,cc.id,'care','active',grant_key,assignment_key) ON CONFLICT(case_id,patient_grant_id,team_assignment_id) DO NOTHING RETURNING * INTO cv;
 IF cv.id IS NOT NULL THEN
   INSERT INTO arama.conversation_participant(workspace_id,conversation_id,account_id,patient_grant_id,context_id)
   SELECT cc.workspace_id,cv.id,account_id,grant_key,id FROM arama.actor_context WHERE id=patient_ctx;
   INSERT INTO arama.conversation_participant(workspace_id,conversation_id,account_id,team_assignment_id,context_id)
   SELECT cc.workspace_id,cv.id,account_id,assignment_key,id FROM arama.actor_context WHERE id=therapist_ctx;
 ELSE
   SELECT * INTO cv FROM arama.conversation v WHERE v.case_id=cc.id AND v.patient_grant_id=grant_key AND v.team_assignment_id=assignment_key FOR SHARE;
 END IF;
 IF cv.id IS NULL OR NOT arama.b608_conv_allowed(a,c,cv.id,'conversation.read') OR NOT arama.b608_conv_allowed(peer.account_id,peer.id,cv.id,'conversation.read') THEN RAISE EXCEPTION USING ERRCODE='AR404',MESSAGE='Unavailable';END IF;
 IF claim.state='committed' AND claim.result_resource_id IS DISTINCT FROM cv.id THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
 IF claim.state<>'committed' THEN PERFORM arama.b603_commit(claim.id,cv.id,cv.revision);PERFORM arama.b603_audit(a,c,cc.workspace_id,'conversation.create',cv.id,correlation);END IF;
 RETURN arama.b608_conversation_view(cv,a,c);
END $$;

-- Extend only explicit grants; no automatic widening of existing clinics/P/G.
SET LOCAL ROLE arama_iam_owner;
CREATE OR REPLACE FUNCTION arama.b604_owner_actions(kind text) RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT ARRAY['schedule.agenda.read','schedule.availability.preview','schedule.shift.read','schedule.shift.change','appointment.create','appointment.cancel_scope','appointment.confirm','appointment.reschedule_scope','booking_request.read','booking_request.decide'] || CASE WHEN kind='private_practice' THEN ARRAY['schedule.private_block.manage','appointment.clinical.start','appointment.clinical.complete','booking_request.create','booking_request.withdraw','clinical.goal.manage','clinical.note.write','clinical.note.read','clinical.share.manage','exercise.catalog.read','exercise.personal.write','exercise.favorite.manage','plan.draft.write','plan.publish_renew_end','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read','conversation.read','conversation.send','message.read_mark','followup.task.manage','attachment.upload_link','attachment.read','attachment.revoke_link','reminder.manage'] ELSE ARRAY['appointment.arrival.record','reminder.manage'] END
$$;
CREATE OR REPLACE FUNCTION arama.b603b_invitable(issuer uuid,ctx uuid,w uuid,sites uuid[],actions text[],staff_role text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE si uuid; act text;
BEGIN
 IF staff_role NOT IN ('T','R') OR cardinality(sites)<1 OR cardinality(sites)>100
    OR NOT ('workspace.read'=ANY(actions)) OR NOT (actions <@ ARRAY['workspace.read','membership.read','patient.identity.read','patient.record.search','patient.record.create','patient.record.update','patient.access.invite','service.read','practitioner.profile.read','care.case.clinical.read','schedule.agenda.read','schedule.availability.preview','schedule.shift.read','schedule.shift.change','appointment.create','appointment.cancel_scope','appointment.confirm','appointment.reschedule_scope','appointment.arrival.record','appointment.clinical.start','appointment.clinical.complete','booking_request.read','booking_request.create','booking_request.decide','booking_request.withdraw','clinical.goal.manage','clinical.note.write','clinical.note.read','clinical.share.manage','exercise.catalog.read','exercise.personal.write','exercise.favorite.manage','plan.draft.write','plan.publish_renew_end','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read','conversation.read','conversation.send','message.read_mark','followup.task.manage','attachment.upload_link','attachment.read','attachment.revoke_link','reminder.manage'])
    OR (staff_role='R' AND actions&&ARRAY['care.case.clinical.read','appointment.clinical.start','appointment.clinical.complete','clinical.goal.manage','clinical.note.write','clinical.note.read','clinical.share.manage','exercise.catalog.read','exercise.personal.write','exercise.favorite.manage','plan.draft.write','plan.publish_renew_end','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read','conversation.read','conversation.send','message.read_mark','followup.task.manage','attachment.upload_link','attachment.read','attachment.revoke_link'])
    OR (staff_role='T' AND actions&&ARRAY['patient.record.search','patient.record.update','appointment.arrival.record'])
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

CREATE OR REPLACE FUNCTION arama.b605_patient_allowed(account_key uuid,context_key uuid,record_key uuid,action_key text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
BEGIN
 IF action_key NOT IN ('schedule.agenda.read','schedule.availability.preview','booking_request.create','booking_request.read','booking_request.withdraw','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read','clinical.note.read','conversation.read','conversation.send','message.read_mark','reminder.manage','attachment.upload_link','attachment.read','attachment.revoke_link') THEN RETURN false; END IF;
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
CREATE OR REPLACE FUNCTION arama.b605_patient_actions(actions text[]) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT COALESCE(cardinality(actions) BETWEEN 1 AND 19 AND 'patient.identity.read'=ANY(actions) AND actions <@ ARRAY['patient.identity.read','schedule.agenda.read','schedule.availability.preview','booking_request.create','booking_request.read','booking_request.withdraw','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read','clinical.note.read','conversation.read','conversation.send','message.read_mark','reminder.manage','attachment.upload_link','attachment.read','attachment.revoke_link'] AND cardinality(actions)=(SELECT count(DISTINCT x) FROM unnest(actions) AS a(x)),false)
$$;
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
      OR grant_actions&&revoke_actions OR NOT ((grant_actions||revoke_actions) <@ ARRAY['workspace.read','membership.read','patient.record.create','patient.record.search','patient.identity.read','patient.record.update','service.read','schedule.agenda.read','schedule.availability.preview','schedule.shift.read','schedule.shift.change','appointment.create','appointment.cancel_scope','appointment.confirm','appointment.reschedule_scope','appointment.arrival.record','appointment.clinical.start','appointment.clinical.complete','booking_request.read','booking_request.create','booking_request.decide','booking_request.withdraw','clinical.goal.manage','clinical.note.write','clinical.note.read','clinical.share.manage','exercise.catalog.read','exercise.personal.write','exercise.favorite.manage','plan.draft.write','plan.publish_renew_end','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read','conversation.read','conversation.send','message.read_mark','followup.task.manage','attachment.upload_link','attachment.read','attachment.revoke_link','reminder.manage'])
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
       IF action_key=ANY(grant_actions) AND ((action_key IN ('appointment.clinical.start','appointment.clinical.complete','clinical.goal.manage','clinical.note.write','clinical.note.read','clinical.share.manage','exercise.catalog.read','exercise.personal.write','exercise.favorite.manage','plan.draft.write','plan.publish_renew_end','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read','conversation.read','conversation.send','message.read_mark','followup.task.manage','attachment.upload_link','attachment.read','attachment.revoke_link') AND EXISTS(SELECT 1 FROM arama.actor_context c WHERE c.membership_id=member.id AND c.revoked_at IS NULL AND c.role='R')) OR (action_key IN ('appointment.arrival.record','patient.record.search','patient.record.update') AND EXISTS(SELECT 1 FROM arama.actor_context c WHERE c.membership_id=member.id AND c.revoked_at IS NULL AND c.role='T'))) THEN RETURN jsonb_build_object('error',422);END IF;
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

SET LOCAL ROLE arama_migration_owner;

SET LOCAL ROLE arama_iam_owner;
CREATE OR REPLACE FUNCTION arama.b607_draft_view(p arama.treatment_plan,r arama.plan_revision) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',p.id,'title',r.title_snapshot,'caseId',p.case_id,'effectiveFrom',r.effective_from,'effectiveTo',r.effective_to,'timezone',r.timezone,'revision',p.revision::text,
 'items',COALESCE((SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('itemId',i.id,'exerciseVersionId',i.exercise_version_id,'weekdays',i.weekdays,'dose',i.dose,'instructions',i.instructions)) ORDER BY i.ordinal) FROM arama.prescription_item i WHERE i.plan_revision_id=r.id),'[]'))
$$;
CREATE OR REPLACE FUNCTION arama.b607_private_note(n arama.clinical_note,r arama.note_revision) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('kind','clinical','id',n.id,'version',r.version,'revisionId',r.id,'body',r.body,'authorLabel',p.display_name,'recordedAt',r.created_at,'revision',n.revision::text)
 FROM arama.account ac JOIN arama.person p ON p.id=ac.person_id WHERE ac.id=r.actor_account_id
$$;
SET LOCAL ROLE arama_migration_owner;

-- Parent-specific checks prevent attachment ID from ever becoming a capability.
CREATE FUNCTION b608_parent_allowed(a uuid,c uuid,parent_kind text,parent_key uuid,act text) RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE ctx arama.actor_context;m arama.message;n arama.clinical_note;r arama.note_revision;p arama.treatment_plan;pr arama.plan_revision;it arama.prescription_item;cc arama.care_case;d arama.exercise_definition;
BEGIN
 SELECT * INTO ctx FROM arama.actor_context WHERE id=c AND account_id=a AND revoked_at IS NULL FOR SHARE;
 IF ctx.id IS NULL THEN RETURN false;END IF;
 IF parent_kind='conversation' THEN RETURN arama.b608_conv_allowed(a,c,parent_key,act) AND (act='attachment.read' OR arama.b608_conv_allowed(a,c,parent_key,'conversation.send'));END IF;
 IF parent_kind='message' THEN
   SELECT * INTO m FROM arama.message WHERE id=parent_key AND workspace_id=ctx.workspace_id;
   RETURN m.id IS NOT NULL AND arama.b608_conv_allowed(a,c,m.conversation_id,act) AND (act='attachment.read' OR (m.sender_id=a AND m.sender_context_id=c AND arama.b608_conv_allowed(a,c,m.conversation_id,'conversation.send')));
 END IF;
 IF parent_kind='prescription_item' THEN
   SELECT * INTO it FROM arama.prescription_item WHERE id=parent_key AND workspace_id=ctx.workspace_id;
   SELECT * INTO pr FROM arama.plan_revision WHERE id=it.plan_revision_id;
   SELECT * INTO p FROM arama.treatment_plan WHERE id=pr.plan_id FOR SHARE;
   SELECT * INTO pr FROM arama.plan_revision WHERE id=it.plan_revision_id;
   IF p.id IS NULL OR NOT arama.b607_case_allowed(a,c,p.case_id,act) THEN RETURN false;END IF;
   -- No late link changes to a published snapshot. Revocation is an explicit separate access operation.
   IF pr.published_at IS NOT NULL THEN RETURN (act='attachment.read' OR (act='attachment.revoke_link' AND ctx.role='T' AND p.owner_id=a)) AND arama.b607_case_allowed(a,c,p.case_id,'plan.published.read');END IF;
   RETURN pr.state='draft' AND ctx.role='T' AND p.owner_id=a AND arama.b607_case_allowed(a,c,p.case_id,'plan.draft.write');
 END IF;
 IF ctx.role<>'T' THEN RETURN false;END IF;
 IF parent_kind='note_revision' THEN
   SELECT * INTO r FROM arama.note_revision WHERE id=parent_key AND workspace_id=ctx.workspace_id;
   SELECT * INTO n FROM arama.clinical_note WHERE id=r.note_id AND author_id=a;
   RETURN n.id IS NOT NULL AND arama.b607_case_allowed(a,c,n.case_id,act) AND arama.b607_case_allowed(a,c,n.case_id,CASE WHEN act='attachment.read' THEN 'clinical.note.read' ELSE 'clinical.note.write' END);
 ELSIF parent_kind='record' THEN
   FOR cc IN SELECT * FROM arama.care_case WHERE record_id=parent_key AND workspace_id=ctx.workspace_id AND state='active' LOOP
     IF arama.b607_case_allowed(a,c,cc.id,act) THEN RETURN true;END IF;
   END LOOP;
 ELSIF parent_kind='exercise_version' THEN
   SELECT ex.* INTO d FROM arama.exercise_definition ex JOIN arama.exercise_version ev ON ev.exercise_id=ex.id WHERE ev.id=parent_key AND ex.namespace='clinician' AND ex.owner_id=a AND ex.state='active';
   RETURN d.id IS NOT NULL AND arama.b603_staff(a,c,act,ctx.workspace_id,ctx.site_id,ARRAY['T']) AND arama.b603_staff(a,c,CASE WHEN act='attachment.read' THEN 'exercise.catalog.read' ELSE 'exercise.personal.write' END,ctx.workspace_id,ctx.site_id,ARRAY['T']);
 END IF;
 RETURN false;
END $$;
CREATE FUNCTION b608_link_view(l arama.attachment_link) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',l.id,'assetId',l.attachment_id,'state',CASE WHEN l.revoked_at IS NULL THEN 'accepted' ELSE 'revoked' END)
$$;
CREATE FUNCTION b608_asset_state(s arama.attachment) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',s.id,'state',s.state,'revision',s.revision::text)
$$;
CREATE FUNCTION b608_asset_intent(s arama.attachment) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('assetId',s.id,'state','pending','uploadPath','/v1/attachments/'||s.id::text||'/content','expiresAt',s.upload_expires_at)
$$;
CREATE FUNCTION b608_link_kind(l arama.attachment_link) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT CASE WHEN l.message_id IS NOT NULL THEN 'message' WHEN l.note_revision_id IS NOT NULL THEN 'note_revision' WHEN l.exercise_version_id IS NOT NULL THEN 'exercise_version' WHEN l.prescription_item_id IS NOT NULL THEN 'prescription_item' WHEN l.record_id IS NOT NULL THEN 'record' END
$$;
CREATE FUNCTION b608_link_parent(l arama.attachment_link) RETURNS uuid LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT COALESCE(l.message_id,l.note_revision_id,l.exercise_version_id,l.prescription_item_id,l.record_id)
$$;
CREATE FUNCTION b608_attach(s arama.attachment,kind text,parent_key uuid,a uuid,w uuid) RETURNS arama.attachment_link LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE l arama.attachment_link;
BEGIN
 IF s.state<>'accepted' OR s.intent_workspace_id<>w OR NOT ((s.intent_kind=kind AND s.intent_source_id=parent_key) OR (s.intent_kind='conversation' AND kind='message' AND EXISTS(SELECT 1 FROM arama.message m WHERE m.id=parent_key AND m.conversation_id=s.intent_source_id))) OR EXISTS(SELECT 1 FROM arama.attachment_link x WHERE x.attachment_id=s.id) THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
 INSERT INTO arama.attachment_link(attachment_id,workspace_id,linked_by,note_revision_id,message_id,exercise_version_id,prescription_item_id,record_id)
 VALUES(s.id,w,a,CASE WHEN kind='note_revision' THEN parent_key END,CASE WHEN kind='message' THEN parent_key END,CASE WHEN kind='exercise_version' THEN parent_key END,CASE WHEN kind='prescription_item' THEN parent_key END,CASE WHEN kind='record' THEN parent_key END) RETURNING * INTO l;
 RETURN l;
END $$;
CREATE FUNCTION b608_assets(op text,a uuid,c uuid,input jsonb,correlation uuid) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE ctx arama.actor_context;s arama.attachment;l arama.attachment_link;claim arama.operation_record;target uuid:=(input->>'id')::uuid;kind text;parent_key uuid;act text;data bytea;digest bytea;actual text;items jsonb;lim int:=COALESCE((input->>'limit')::int,30);cursor_key uuid:=(input->>'cursor')::uuid;
BEGIN
 SELECT * INTO ctx FROM arama.actor_context WHERE id=c AND account_id=a AND revoked_at IS NULL FOR SHARE;
 IF ctx.id IS NULL THEN RETURN jsonb_build_object('error',404);END IF;
 IF op IN ('comAssetCreate','comLinkList') THEN
   kind=input->>'parentKind';parent_key=(input->>'parentId')::uuid;
   act=CASE WHEN op='comLinkList' THEN 'attachment.read' ELSE 'attachment.upload_link' END;
   IF NOT arama.b608_parent_allowed(a,c,kind,parent_key,act) THEN RETURN jsonb_build_object('error',404);END IF;
   IF op='comLinkList' THEN
     SELECT COALESCE(jsonb_agg(item ORDER BY id),'[]') INTO items FROM (
       SELECT x.id,arama.b608_link_view(x) item FROM arama.attachment_link x JOIN arama.attachment ass ON ass.id=x.attachment_id AND ass.state='accepted'
       WHERE x.workspace_id=ctx.workspace_id AND x.revoked_at IS NULL AND (kind<>'record' OR ass.uploader_context_id=c) AND arama.b608_link_kind(x)=kind AND arama.b608_link_parent(x)=parent_key AND (cursor_key IS NULL OR x.id>cursor_key) ORDER BY x.id LIMIT lim+1) q;
     RETURN arama.b603_page(items,lim);
   END IF;
   IF (input->>'expectedBytes')::int NOT BETWEEN 1 AND 8192 OR input->>'mime' NOT IN ('image/png','text/plain') THEN RETURN jsonb_build_object('error',422);END IF;
   claim=arama.b603_claim(a,c::text,op,input);
   IF claim.state='committed' THEN
     SELECT * INTO s FROM arama.attachment WHERE id=claim.result_resource_id AND uploader_id=a AND uploader_context_id=c AND state='pending' AND upload_expires_at>statement_timestamp();
     IF s.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
   ELSE
     PERFORM pg_advisory_xact_lock(hashtextextended(a::text,609));
     IF (SELECT count(*) FROM arama.attachment WHERE uploader_id=a AND created_at>=statement_timestamp()-interval '1 day')>=32 THEN RAISE EXCEPTION USING ERRCODE='AR429',MESSAGE='Limit';END IF;
     INSERT INTO arama.attachment(uploader_id,uploader_context_id,storage_key,intent_workspace_id,intent_kind,intent_source_id,upload_expires_at,expected_bytes,claimed_mime,state)
     VALUES(a,c,gen_random_uuid()::text,ctx.workspace_id,kind,parent_key,statement_timestamp()+interval '15 minutes',(input->>'expectedBytes')::int,input->>'mime','pending') RETURNING * INTO s;
     PERFORM arama.b603_commit(claim.id,s.id,s.revision);PERFORM arama.b603_audit(a,c,ctx.workspace_id,'attachment.intent',s.id,correlation);
   END IF;
   RETURN arama.b608_asset_intent(s);
 END IF;
 IF op IN ('comAssetDownload','comLinkRevoke') THEN
   SELECT * INTO l FROM arama.attachment_link WHERE id=target AND workspace_id=ctx.workspace_id;
   SELECT * INTO s FROM arama.attachment WHERE id=l.attachment_id;
   kind=arama.b608_link_kind(l);parent_key=arama.b608_link_parent(l);
   act=CASE WHEN op='comAssetDownload' THEN 'attachment.read' ELSE 'attachment.revoke_link' END;
   IF l.id IS NULL OR s.id IS NULL OR (kind='record' AND s.uploader_context_id IS DISTINCT FROM c) OR NOT arama.b608_parent_allowed(a,c,kind,parent_key,act) THEN RETURN jsonb_build_object('error',404);END IF;
   IF op='comAssetDownload' THEN
     SELECT * INTO l FROM arama.attachment_link WHERE id=l.id AND revoked_at IS NULL FOR SHARE;
     IF l.id IS NULL OR s.state<>'accepted' THEN RETURN jsonb_build_object('error',404);END IF;
     SELECT content INTO data FROM arama.synthetic_asset_bytes WHERE attachment_id=s.id;
     IF data IS NULL THEN RETURN jsonb_build_object('error',404);END IF;
     RETURN jsonb_build_object('content',encode(data,'base64'),'mime',s.detected_mime);
   END IF;
   IF l.linked_by<>a OR s.uploader_context_id<>c THEN RETURN jsonb_build_object('error',404);END IF;
   claim=arama.b603_claim(a,c::text,op,input);
   SELECT * INTO l FROM arama.attachment_link WHERE id=l.id FOR UPDATE;
   IF claim.state='committed' THEN RETURN jsonb_build_object('ok',true);END IF;
   IF l.revoked_at IS NOT NULL THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
   UPDATE arama.attachment_link SET revoked_at=statement_timestamp(),revoked_reason=input->>'reason' WHERE id=l.id;
   PERFORM arama.b603_commit(claim.id,l.id,NULL);PERFORM arama.b603_audit(a,c,ctx.workspace_id,'attachment.revoke_link',l.id,correlation);
   RETURN jsonb_build_object('ok',true);
 END IF;
 SELECT * INTO s FROM arama.attachment WHERE id=target AND uploader_id=a AND uploader_context_id=c AND intent_workspace_id=ctx.workspace_id;
 IF s.id IS NULL OR NOT arama.b608_parent_allowed(a,c,s.intent_kind,s.intent_source_id,'attachment.upload_link') THEN RETURN jsonb_build_object('error',404);END IF;
 IF op='comAssetState' THEN
   RETURN arama.b608_asset_state(s);
 END IF;
 IF op='comAssetContent' THEN
   SELECT * INTO s FROM arama.attachment WHERE id=s.id FOR UPDATE;
   IF length(input->>'content') NOT BETWEEN 1 AND 10924 THEN RETURN jsonb_build_object('error',422);END IF;
   data=decode(input->>'content','base64');digest=sha256(data);
   IF s.state<>'pending' THEN
     IF s.checksum=digest AND s.state IN ('accepted','rejected') THEN RETURN arama.b608_asset_state(s);END IF;
     RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';
   END IF;
   IF s.upload_expires_at<=statement_timestamp() THEN RETURN jsonb_build_object('error',422);END IF;
   -- Fail closed synthetic scanner: exact known byte fingerprints, not client declarations or extensions.
   IF data=convert_to('ARAMA SYNTHETIC FIXTURE','UTF8') THEN actual='text/plain';
   ELSIF data=decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgqK8HAAGBAP99Q9oYAAAAAElFTkSuQmCC','base64') THEN actual='image/png';
   END IF;
   IF octet_length(data)<>s.expected_bytes OR actual IS NULL OR actual<>s.claimed_mime THEN
     UPDATE arama.attachment SET state='rejected',checksum=digest,revision=revision+1 WHERE id=s.id RETURNING * INTO s;
   ELSE
     INSERT INTO arama.synthetic_asset_bytes(attachment_id,content) VALUES(s.id,data);
     UPDATE arama.attachment SET state='accepted',checksum=digest,detected_mime=actual,revision=revision+1 WHERE id=s.id RETURNING * INTO s;
   END IF;
   PERFORM arama.b603_audit(a,c,ctx.workspace_id,'attachment.synthetic_scan',s.id,correlation);
   RETURN arama.b608_asset_state(s);
 END IF;
 kind=input->>'parentKind';parent_key=(input->>'parentId')::uuid;
 IF kind='conversation' OR NOT arama.b608_parent_allowed(a,c,kind,parent_key,'attachment.upload_link') THEN RETURN jsonb_build_object('error',404);END IF;
 claim=arama.b603_claim(a,c::text,op,input);
 SELECT * INTO s FROM arama.attachment WHERE id=s.id FOR UPDATE;
 IF claim.state='committed' THEN
   SELECT * INTO l FROM arama.attachment_link WHERE id=claim.result_resource_id AND attachment_id=s.id AND linked_by=a AND revoked_at IS NULL;
   IF l.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
 ELSE
   l=arama.b608_attach(s,kind,parent_key,a,ctx.workspace_id);
   PERFORM arama.b603_commit(claim.id,l.id,NULL);PERFORM arama.b603_audit(a,c,ctx.workspace_id,'attachment.link',l.id,correlation);
 END IF;
 RETURN arama.b608_link_view(l);
END $$;

CREATE FUNCTION b608_messages(op text,a uuid,c uuid,input jsonb,correlation uuid) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE cv arama.conversation;m arama.message;recipient arama.conversation_participant;claim arama.operation_record;s arama.attachment;l arama.attachment_link;target uuid:=(input->>'id')::uuid;
 lim int:=COALESCE((input->>'limit')::int,30); cursor_key uuid:=(input->>'cursor')::uuid;items jsonb;act text;assets uuid[];asset_key uuid;event_key uuid;may_read_assets boolean;
BEGIN
 IF op='comMessageRead' THEN
   SELECT * INTO m FROM arama.message WHERE id=target;
   SELECT * INTO cv FROM arama.conversation WHERE id=m.conversation_id;
 ELSE SELECT * INTO cv FROM arama.conversation WHERE id=target;END IF;
 act=CASE WHEN op='comMessageList' THEN 'conversation.read' WHEN op='comMessageRead' THEN 'message.read_mark' ELSE 'conversation.send' END;
 IF cv.id IS NULL OR NOT arama.b608_conv_allowed(a,c,cv.id,act) THEN RETURN jsonb_build_object('error',404);END IF;
 may_read_assets=arama.b608_conv_allowed(a,c,cv.id,'attachment.read');
 IF op='comMessageList' THEN
   IF cursor_key IS NOT NULL AND NOT EXISTS(SELECT 1 FROM arama.message WHERE id=cursor_key AND conversation_id=cv.id) THEN RETURN jsonb_build_object('error',404);END IF;
   SELECT COALESCE(jsonb_agg(item ORDER BY created_at,id),'[]') INTO items FROM (
     SELECT x.id,x.created_at,CASE WHEN may_read_assets THEN arama.b608_message_view(x,a) ELSE arama.b608_message_view(x,a)-'attachmentLinkIds' END item
     FROM arama.message x WHERE x.conversation_id=cv.id AND (cursor_key IS NULL OR (x.created_at,x.id)>(SELECT created_at,id FROM arama.message WHERE id=cursor_key)) ORDER BY x.created_at,x.id LIMIT lim+1) q;
   RETURN arama.b603_page(items,lim);
 ELSIF op='comMessageRead' THEN
   IF NOT EXISTS(SELECT 1 FROM arama.message_receipt mr WHERE mr.message_id=m.id AND mr.recipient_id=a) THEN RETURN jsonb_build_object('error',404);END IF;
   claim=arama.b603_claim(a,c::text,op,input);
   IF claim.state<>'committed' THEN
     UPDATE arama.message_receipt SET read_at=COALESCE(read_at,statement_timestamp()),delivered_at=COALESCE(delivered_at,statement_timestamp()) WHERE message_id=m.id AND recipient_id=a;
     PERFORM arama.b603_commit(claim.id,m.id,NULL);PERFORM arama.b603_audit(a,c,cv.workspace_id,'message.read_mark',m.id,correlation);
   END IF;
   RETURN jsonb_build_object('ok',true);
 END IF;
 IF cv.state<>'active' THEN RETURN jsonb_build_object('error',409);END IF;
 SELECT * INTO recipient FROM arama.conversation_participant WHERE conversation_id=cv.id AND context_id<>c AND account_id<>a AND revoked_at IS NULL FOR SHARE;
 IF recipient.id IS NULL OR NOT arama.b608_participant_allowed(recipient,cv,'conversation.read') THEN RETURN jsonb_build_object('error',404);END IF;
 assets=ARRAY(SELECT jsonb_array_elements_text(COALESCE(input->'assetIds','[]'))::uuid);
 IF (input->>'body' IS NULL AND cardinality(assets)=0) OR cardinality(assets)>8 OR (cardinality(assets)>0 AND NOT arama.b608_conv_allowed(a,c,cv.id,'attachment.upload_link')) THEN RETURN jsonb_build_object('error',422);END IF;
 claim=arama.b603_claim(a,c::text,op,input);
 IF claim.state='committed' THEN
   SELECT * INTO m FROM arama.message WHERE id=claim.result_resource_id AND conversation_id=cv.id AND sender_context_id=c AND sender_id=a;
   IF m.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
 ELSE
   INSERT INTO arama.message(workspace_id,conversation_id,sender_id,sender_context_id,kind,body)
   VALUES(cv.workspace_id,cv.id,a,c,CASE WHEN cardinality(assets)>0 THEN 'media' ELSE 'text' END,input->>'body') RETURNING * INTO m;
   FOR asset_key IN SELECT DISTINCT k FROM unnest(assets) d(k) ORDER BY k LOOP
     SELECT * INTO s FROM arama.attachment WHERE id=asset_key AND uploader_id=a AND uploader_context_id=c AND intent_workspace_id=cv.workspace_id AND intent_kind='conversation' AND intent_source_id=cv.id FOR UPDATE;
     IF s.id IS NULL OR s.state<>'accepted' THEN RAISE EXCEPTION USING ERRCODE='AR404',MESSAGE='Unavailable';END IF;
     l=arama.b608_attach(s,'message',m.id,a,cv.workspace_id);
   END LOOP;
   INSERT INTO arama.message_receipt(workspace_id,message_id,recipient_id) VALUES(cv.workspace_id,m.id,recipient.account_id);
   event_key=arama.b608_event(cv.workspace_id,a,c,'message.created',m.id,1,recipient.id,correlation);
   IF recipient.team_assignment_id IS NOT NULL THEN PERFORM arama.b608_event(cv.workspace_id,a,c,'message.created',m.id,1,recipient.id,correlation,statement_timestamp(),'followup-v1');END IF;
   IF arama.b608_in_app_enabled(recipient.account_id,'message.created') THEN
     INSERT INTO arama.notification(recipient_id,recipient_context_id,event_id,category,resource_id) VALUES(recipient.account_id,recipient.context_id,event_key,'message.created',m.id) ON CONFLICT(event_id,recipient_id,category) DO NOTHING;
   END IF;
   PERFORM arama.b603_commit(claim.id,m.id,1);PERFORM arama.b603_audit(a,c,cv.workspace_id,'conversation.send',m.id,correlation);
 END IF;
 RETURN CASE WHEN may_read_assets THEN arama.b608_message_view(m,a) ELSE arama.b608_message_view(m,a)-'attachmentLinkIds' END;
END $$;

-- Appointment visibility for reminders and notifications, never cross-site or another practitioner's schedule.
CREATE FUNCTION b608_appointment_allowed(a uuid,c uuid,ap arama.appointment,act text) RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE ctx arama.actor_context;
BEGIN
 SELECT * INTO ctx FROM arama.actor_context WHERE id=c AND account_id=a AND workspace_id=ap.workspace_id AND revoked_at IS NULL FOR SHARE;
 IF ctx.id IS NULL OR ap.id IS NULL THEN RETURN false;END IF;
 IF ctx.role IN ('P','G') THEN
   IF NOT EXISTS(SELECT 1 FROM arama.patient_site_access sa JOIN arama.site si ON si.id=sa.site_id AND si.state='active' WHERE sa.record_id=ap.record_id AND sa.site_id=ap.site_id AND sa.revoked_at IS NULL AND sa.valid_from<=statement_timestamp() AND (sa.valid_until IS NULL OR sa.valid_until>statement_timestamp())) THEN RETURN false;END IF;
   RETURN arama.b605_patient_allowed(a,c,ap.record_id,'schedule.agenda.read') AND (act='schedule.agenda.read' OR arama.b605_patient_allowed(a,c,ap.record_id,act));
 END IF;
 IF ctx.role='T' AND NOT EXISTS(SELECT 1 FROM arama.practitioner_profile pp JOIN arama.account ac ON ac.person_id=pp.person_id WHERE pp.id=ap.practitioner_id AND ac.id=a AND pp.professional_state='verified') THEN RETURN false;END IF;
 RETURN arama.b603_staff(a,c,'schedule.agenda.read',ap.workspace_id,ap.site_id,ARRAY['T','R','M']) AND (act='schedule.agenda.read' OR arama.b603_staff(a,c,act,ap.workspace_id,ap.site_id,ARRAY['T','R','M']));
END $$;
CREATE FUNCTION b608_reminder_scope(a uuid,c uuid,r arama.reminder) RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE ctx arama.actor_context;ap arama.appointment;p arama.treatment_plan;
BEGIN
 SELECT * INTO ctx FROM arama.actor_context WHERE id=c AND account_id=a AND workspace_id=r.workspace_id AND revoked_at IS NULL FOR SHARE;
 IF ctx.id IS NULL OR r.creator_id<>a OR r.creator_context_id IS DISTINCT FROM c THEN RETURN false;END IF;
 IF r.appointment_id IS NOT NULL THEN
   SELECT * INTO ap FROM arama.appointment WHERE id=r.appointment_id AND workspace_id=ctx.workspace_id FOR SHARE;
   RETURN arama.b608_appointment_allowed(a,c,ap,'reminder.manage');
 ELSIF r.plan_id IS NOT NULL THEN
   SELECT * INTO p FROM arama.treatment_plan WHERE id=r.plan_id AND workspace_id=ctx.workspace_id FOR SHARE;
   RETURN p.id IS NOT NULL AND arama.b607_case_allowed(a,c,p.case_id,'plan.published.read') AND arama.b607_case_allowed(a,c,p.case_id,'reminder.manage');
 END IF;
 IF ctx.role IN ('P','G') THEN RETURN arama.b605_patient_allowed(a,c,ctx.record_id,'reminder.manage');END IF;
 RETURN ctx.role='T' AND arama.b603_staff(a,c,'reminder.manage',ctx.workspace_id,ctx.site_id,ARRAY['T']);
END $$;
CREATE FUNCTION b608_reminder_valid(r arama.reminder) RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE ap arama.appointment;pr arama.plan_revision;
BEGIN
 IF r.scheduled_at<=statement_timestamp() OR r.scheduled_at>statement_timestamp()+interval '366 days' OR NOT EXISTS(SELECT 1 FROM pg_timezone_names WHERE name=r.timezone) THEN RETURN false;END IF;
 IF r.appointment_id IS NOT NULL THEN
   SELECT * INTO ap FROM arama.appointment WHERE id=r.appointment_id AND workspace_id=r.workspace_id;
   RETURN ap.id IS NOT NULL AND ap.state IN ('scheduled','confirmed') AND r.scheduled_at<ap.starts_at AND ap.revision=r.source_revision;
 ELSIF r.plan_id IS NOT NULL THEN
   SELECT * INTO pr FROM arama.plan_revision WHERE id=r.source_plan_revision_id AND plan_id=r.plan_id AND workspace_id=r.workspace_id AND published_at IS NOT NULL;
   RETURN pr.id IS NOT NULL AND (r.scheduled_at AT TIME ZONE pr.timezone)::date BETWEEN pr.effective_from AND arama.b607_effective_to(pr);
 END IF;
 RETURN true;
END $$;
CREATE FUNCTION b608_bind_reminder(r arama.reminder) RETURNS arama.reminder LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE pr arama.plan_revision;
BEGIN
 IF r.appointment_id IS NOT NULL THEN SELECT revision INTO r.source_revision FROM arama.appointment WHERE id=r.appointment_id FOR SHARE;
 ELSIF r.plan_id IS NOT NULL THEN
   SELECT * INTO pr FROM arama.plan_revision WHERE plan_id=r.plan_id AND workspace_id=r.workspace_id AND published_at IS NOT NULL AND (r.scheduled_at AT TIME ZONE timezone)::date BETWEEN effective_from AND arama.b607_effective_to(plan_revision) ORDER BY version DESC LIMIT 1;
   r.source_plan_revision_id=pr.id;r.source_revision=pr.revision;
 END IF;
 RETURN r;
END $$;
CREATE FUNCTION b608_reminder_view(r arama.reminder) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',r.id,'scheduledAt',r.scheduled_at,'state',r.state,'revision',r.revision::text)
$$;
CREATE FUNCTION b608_reminders(op text,a uuid,c uuid,input jsonb,correlation uuid) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE ctx arama.actor_context;r arama.reminder;claim arama.operation_record;target uuid:=(input->>'id')::uuid;items jsonb:='[]';lim int:=COALESCE((input->>'limit')::int,30);cursor_key uuid:=(input->>'cursor')::uuid;
BEGIN
 SELECT * INTO ctx FROM arama.actor_context WHERE id=c AND account_id=a AND revoked_at IS NULL FOR SHARE;
 IF ctx.id IS NULL THEN RETURN jsonb_build_object('error',404);END IF;
 IF op='comReminderList' THEN
   FOR r IN SELECT * FROM arama.reminder WHERE creator_id=a AND creator_context_id=c AND (cursor_key IS NULL OR id>cursor_key) ORDER BY id LOOP
     IF arama.b608_reminder_scope(a,c,r) THEN items=items||jsonb_build_array(arama.b608_reminder_view(r));EXIT WHEN jsonb_array_length(items)>lim;END IF;
   END LOOP;
   RETURN arama.b603_page(items,lim);
 END IF;
 IF op IN ('comReminderCreate','comReminderPreview') THEN
   r.creator_id=a;r.creator_context_id=c;r.workspace_id=ctx.workspace_id;r.appointment_id=(input->>'appointmentId')::uuid;r.plan_id=(input->>'planId')::uuid;r.scheduled_at=(input->>'scheduledAt')::timestamptz;r.timezone=input->>'timezone';
   IF num_nonnulls(r.appointment_id,r.plan_id)>1 OR ctx.workspace_id IS NULL THEN RETURN jsonb_build_object('error',422);END IF;
 ELSE SELECT * INTO r FROM arama.reminder WHERE id=target AND creator_id=a AND creator_context_id=c;END IF;
 -- Source locked first; update triggers cancel old reminders in the same source transaction.
 IF r.creator_id IS NULL OR NOT arama.b608_reminder_scope(a,c,r) THEN RETURN jsonb_build_object('error',404);END IF;
 IF op='comReminderPreview' THEN r=arama.b608_bind_reminder(r);RETURN jsonb_build_object('canSchedule',arama.b608_reminder_valid(r),'scheduledAt',r.scheduled_at);END IF;
 claim=arama.b603_claim(a,c::text,op,input);
 IF claim.state='committed' THEN
   SELECT * INTO r FROM arama.reminder WHERE id=claim.result_resource_id AND creator_id=a AND creator_context_id=c;
   IF r.id IS NULL OR r.revision<>claim.result_revision OR NOT arama.b608_reminder_scope(a,c,r) THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
   RETURN arama.b608_reminder_view(r);
 END IF;
 IF op='comReminderCreate' THEN
   r=arama.b608_bind_reminder(r);
   IF NOT arama.b608_reminder_valid(r) THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid';END IF;
   INSERT INTO arama.reminder(creator_id,creator_context_id,workspace_id,appointment_id,plan_id,source_revision,source_plan_revision_id,scheduled_at,timezone,state)
   VALUES(a,c,r.workspace_id,r.appointment_id,r.plan_id,r.source_revision,r.source_plan_revision_id,r.scheduled_at,r.timezone,'scheduled') RETURNING * INTO r;
 ELSE
   SELECT * INTO r FROM arama.reminder WHERE id=r.id FOR UPDATE;
   IF r.revision::text IS DISTINCT FROM input->>'revision' THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale';END IF;
   IF r.state<>'scheduled' THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
   IF COALESCE((input->>'cancel')::boolean,false) THEN
     UPDATE arama.reminder SET state='cancelled',revision=revision+1 WHERE id=r.id RETURNING * INTO r;
   ELSE
     r.scheduled_at=(input->>'scheduledAt')::timestamptz;r=arama.b608_bind_reminder(r);
     IF NOT arama.b608_reminder_valid(r) THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid';END IF;
     UPDATE arama.reminder SET scheduled_at=r.scheduled_at,source_revision=r.source_revision,source_plan_revision_id=r.source_plan_revision_id,revision=revision+1 WHERE id=r.id RETURNING * INTO r;
   END IF;
 END IF;
 PERFORM arama.b603_commit(claim.id,r.id,r.revision);PERFORM arama.b603_audit(a,c,r.workspace_id,'reminder.manage',r.id,correlation);
 RETURN arama.b608_reminder_view(r);
END $$;

-- Minimal recipient inbox. Re-evaluate the exact source and current context on EVERY read/mark.
CREATE FUNCTION b608_notification_allowed(n arama.notification,a uuid,c uuid) RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE e arama.domain_event;m arama.message;ap arama.appointment;br arama.booking_request;pr arama.plan_revision;p arama.treatment_plan;r arama.reminder;ctx arama.actor_context;
BEGIN
 IF n.id IS NULL OR n.recipient_id<>a OR n.recipient_context_id IS DISTINCT FROM c OR NOT arama.b608_in_app_enabled(a,n.category) THEN RETURN false;END IF;
 SELECT * INTO e FROM arama.domain_event WHERE id=n.event_id;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=c AND account_id=a AND workspace_id=e.workspace_id AND revoked_at IS NULL FOR SHARE;
 IF e.id IS NULL OR ctx.id IS NULL THEN RETURN false;END IF;
 CASE e.event_type
 WHEN 'message.created' THEN
   SELECT * INTO m FROM arama.message WHERE id=e.resource_id;
   RETURN m.id IS NOT NULL AND arama.b608_conv_allowed(a,c,m.conversation_id,'conversation.read');
 WHEN 'appointment.changed' THEN
   SELECT * INTO ap FROM arama.appointment WHERE id=e.resource_id AND revision=e.resource_revision;
   RETURN ap.id IS NOT NULL AND arama.b608_appointment_allowed(a,c,ap,'schedule.agenda.read');
 WHEN 'booking_request.changed' THEN
   SELECT * INTO br FROM arama.booking_request WHERE id=e.resource_id AND revision=e.resource_revision AND initiator_id=a;
   IF br.id IS NULL THEN RETURN false;END IF;
   IF ctx.role IN ('P','G') THEN RETURN arama.b605_request_authority(a,c,br.record_id,br.site_id,'booking_request.read');END IF;
   RETURN arama.b605_request_authority(a,c,br.record_id,br.site_id,'booking_request.read');
 WHEN 'plan.published' THEN
   SELECT * INTO pr FROM arama.plan_revision WHERE id=e.resource_id AND published_at IS NOT NULL;
   SELECT * INTO p FROM arama.treatment_plan WHERE id=pr.plan_id;
   RETURN p.id IS NOT NULL AND arama.b607_effective_to(pr)>=GREATEST(pr.effective_from,(statement_timestamp() AT TIME ZONE pr.timezone)::date) AND arama.b607_case_allowed(a,c,p.case_id,'plan.published.read');
 WHEN 'reminder.due' THEN
   SELECT * INTO r FROM arama.reminder WHERE id=e.resource_id AND revision=e.resource_revision AND state='delivered';
   RETURN r.id IS NOT NULL AND arama.b608_reminder_scope(a,c,r);
 ELSE RETURN false;
 END CASE;
END $$;
CREATE FUNCTION b608_preferences() RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT ARRAY['message.created','appointment.changed','booking_request.changed','plan.published','reminder.due']
$$;
CREATE FUNCTION b608_notifications(op text,a uuid,c uuid,input jsonb,correlation uuid) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE ctx arama.actor_context;n arama.notification;pref arama.notification_preference;claim arama.operation_record;target uuid:=(input->>'id')::uuid;items jsonb:='[]';lim int:=COALESCE((input->>'limit')::int,30);cursor_key uuid:=(input->>'cursor')::uuid;kind text;
BEGIN
 SELECT * INTO ctx FROM arama.actor_context WHERE id=c AND account_id=a AND revoked_at IS NULL FOR SHARE;
 IF ctx.id IS NULL THEN RETURN jsonb_build_object('error',404);END IF;
 IF op='comPreferenceList' THEN
   SELECT jsonb_agg(jsonb_build_object('eventType',k,'channel','in_app','enabled',COALESCE(p.enabled,true),'revision',COALESCE(p.revision,1)::text) ORDER BY k) INTO items
   FROM unnest(arama.b608_preferences()) d(k) LEFT JOIN arama.notification_preference p ON p.account_id=a AND p.event_type=k AND p.channel='in_app';
   RETURN jsonb_build_object('items',items);
 ELSIF op='comPreferenceUpdate' THEN
   kind=input->>'eventType';
   IF NOT kind=ANY(arama.b608_preferences()) OR input->>'channel'<>'in_app' THEN RETURN jsonb_build_object('error',422);END IF;
   claim=arama.b603_claim(a,c::text,op,input);
   PERFORM pg_advisory_xact_lock(hashtextextended(a::text||kind,608));
   SELECT * INTO pref FROM arama.notification_preference WHERE account_id=a AND event_type=kind AND channel='in_app' FOR UPDATE;
   IF claim.state='committed' THEN
     IF pref.id IS NULL OR pref.revision<>claim.result_revision THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
   ELSE
     IF COALESCE(pref.revision,1)::text IS DISTINCT FROM input->>'revision' THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale';END IF;
     IF pref.id IS NULL THEN INSERT INTO arama.notification_preference(account_id,event_type,channel,enabled,revision) VALUES(a,kind,'in_app',(input->>'enabled')::boolean,2) RETURNING * INTO pref;
     ELSE UPDATE arama.notification_preference SET enabled=(input->>'enabled')::boolean,revision=revision+1 WHERE id=pref.id RETURNING * INTO pref;END IF;
     PERFORM arama.b603_commit(claim.id,pref.id,pref.revision);PERFORM arama.b603_audit(a,c,ctx.workspace_id,'notification.preference',pref.id,correlation);
   END IF;
   RETURN jsonb_build_object('eventType',pref.event_type,'channel',pref.channel,'enabled',pref.enabled,'revision',pref.revision::text);
 END IF;
 IF op='comNotificationList' THEN
   FOR n IN SELECT * FROM arama.notification WHERE recipient_id=a AND recipient_context_id=c AND (cursor_key IS NULL OR id>cursor_key) ORDER BY id LOOP
     IF arama.b608_notification_allowed(n,a,c) THEN
       items=items||jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('id',n.id,'category',n.category,'resourceId',n.resource_id,'readAt',n.read_at)));EXIT WHEN jsonb_array_length(items)>lim;
     END IF;
   END LOOP;
   RETURN arama.b603_page(items,lim);
 END IF;
 SELECT * INTO n FROM arama.notification WHERE id=target AND recipient_id=a AND recipient_context_id=c;
 IF n.id IS NULL OR NOT arama.b608_notification_allowed(n,a,c) THEN RETURN jsonb_build_object('error',404);END IF;
 claim=arama.b603_claim(a,c::text,op,input);
 IF claim.state<>'committed' THEN
   UPDATE arama.notification SET read_at=COALESCE(read_at,statement_timestamp()) WHERE id=n.id;
   PERFORM arama.b603_commit(claim.id,n.id,NULL);PERFORM arama.b603_audit(a,c,ctx.workspace_id,'notification.read',n.id,correlation);
 END IF;
 RETURN jsonb_build_object('ok',true);
END $$;

CREATE FUNCTION b608_followup_source(a uuid,c uuid,case_key uuid,kind text,source_key uuid) RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE m arama.message;p arama.treatment_plan;r arama.reminder;ap arama.appointment;
BEGIN
 IF kind='message' THEN
   SELECT m1.* INTO m FROM arama.message m1 JOIN arama.conversation cv ON cv.id=m1.conversation_id WHERE m1.id=source_key AND cv.case_id=case_key;
   RETURN m.id IS NOT NULL AND arama.b608_conv_allowed(a,c,m.conversation_id,'conversation.read');
 ELSIF kind='outcome' THEN
   SELECT tp.* INTO p FROM arama.outcome_record o JOIN arama.exercise_occurrence eo ON eo.id=o.occurrence_id JOIN arama.plan_revision pr ON pr.id=eo.plan_revision_id JOIN arama.treatment_plan tp ON tp.id=pr.plan_id WHERE o.id=source_key AND tp.case_id=case_key;
   RETURN p.id IS NOT NULL AND arama.b607_case_allowed(a,c,case_key,'occurrence.outcome.read');
 ELSIF kind='renewal' THEN
   SELECT * INTO p FROM arama.treatment_plan WHERE id=source_key AND case_id=case_key;
   RETURN p.id IS NOT NULL AND EXISTS(SELECT 1 FROM arama.plan_revision WHERE plan_id=p.id AND published_at IS NOT NULL) AND arama.b607_case_allowed(a,c,case_key,'plan.published.read');
 ELSIF kind='reminder' THEN
   SELECT * INTO r FROM arama.reminder WHERE id=source_key AND creator_id=a AND creator_context_id=c;
   IF r.id IS NULL OR NOT arama.b608_reminder_scope(a,c,r) THEN RETURN false;END IF;
   IF r.plan_id IS NOT NULL THEN SELECT * INTO p FROM arama.treatment_plan WHERE id=r.plan_id;RETURN p.case_id=case_key;END IF;
   IF r.appointment_id IS NOT NULL THEN SELECT * INTO ap FROM arama.appointment WHERE id=r.appointment_id;RETURN COALESCE(ap.case_id=case_key,false);END IF;
 END IF;
 RETURN false;
END $$;
CREATE FUNCTION b608_followup_view(f arama.followup_task) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',f.id,'dueAt',f.due_at,'state',f.state,'revision',f.revision::text,'sourceKind',f.source_kind,'sourceId',f.source_id)
$$;
CREATE FUNCTION b608_followup_allowed(a uuid,c uuid,f arama.followup_task) RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
BEGIN
 IF f.id IS NULL OR NOT arama.b607_case_allowed(a,c,f.case_id,'followup.task.manage') THEN RETURN false;END IF;
 PERFORM 1 FROM arama.care_team_assignment t JOIN arama.actor_context ctx ON ctx.membership_id=t.membership_id AND ctx.id=c AND ctx.account_id=a AND ctx.role='T'
 WHERE t.id=f.assignment_id AND t.case_id=f.case_id AND 'care.case.clinical.read'=ANY(t.actions) AND t.revoked_at IS NULL AND t.valid_from<=statement_timestamp() AND (t.valid_until IS NULL OR t.valid_until>statement_timestamp()) FOR SHARE OF t;
 RETURN FOUND AND COALESCE(arama.b608_followup_source(a,c,f.case_id,f.source_kind,f.source_id),false);
END $$;
CREATE FUNCTION b608_followups(op text,a uuid,c uuid,input jsonb,correlation uuid) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE ctx arama.actor_context;cc arama.care_case;t arama.care_team_assignment;f arama.followup_task;claim arama.operation_record;target uuid:=(input->>'id')::uuid;items jsonb:='[]';lim int:=COALESCE((input->>'limit')::int,30);cursor_key uuid:=(input->>'cursor')::uuid;next_state text;due timestamptz;
BEGIN
 SELECT * INTO ctx FROM arama.actor_context WHERE id=c AND account_id=a AND role='T' AND revoked_at IS NULL FOR SHARE;
 IF ctx.id IS NULL THEN RETURN jsonb_build_object('error',404);END IF;
 IF op='comFollowupList' THEN
   FOR f IN SELECT * FROM arama.followup_task WHERE workspace_id=ctx.workspace_id AND (cursor_key IS NULL OR id>cursor_key) ORDER BY id LOOP
     IF arama.b608_followup_allowed(a,c,f) THEN items=items||jsonb_build_array(arama.b608_followup_view(f));EXIT WHEN jsonb_array_length(items)>lim;END IF;
   END LOOP;
   RETURN arama.b603_page(items,lim);
 ELSIF op='comFollowupCreate' THEN
   SELECT * INTO cc FROM arama.care_case WHERE id=target AND workspace_id=ctx.workspace_id;
   IF cc.id IS NULL OR NOT arama.b607_case_allowed(a,c,cc.id,'followup.task.manage') OR NOT COALESCE(arama.b608_followup_source(a,c,cc.id,input->>'sourceKind',(input->>'sourceId')::uuid),false) THEN RETURN jsonb_build_object('error',404);END IF;
   SELECT * INTO t FROM arama.care_team_assignment WHERE case_id=cc.id AND membership_id=ctx.membership_id AND 'care.case.clinical.read'=ANY(actions) AND revoked_at IS NULL AND valid_from<=statement_timestamp() AND (valid_until IS NULL OR valid_until>statement_timestamp()) ORDER BY id LIMIT 1 FOR SHARE;
   IF t.id IS NULL THEN RETURN jsonb_build_object('error',404);END IF;
 ELSE
   SELECT * INTO f FROM arama.followup_task WHERE id=target AND workspace_id=ctx.workspace_id;
   IF NOT arama.b608_followup_allowed(a,c,f) THEN RETURN jsonb_build_object('error',404);END IF;
 END IF;
 claim=arama.b603_claim(a,c::text,op,input);
 IF claim.state='committed' THEN
   SELECT * INTO f FROM arama.followup_task WHERE id=claim.result_resource_id;
   IF f.id IS NULL OR f.revision<>claim.result_revision OR NOT arama.b608_followup_allowed(a,c,f) THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
   RETURN arama.b608_followup_view(f);
 END IF;
 IF op='comFollowupCreate' THEN
   due=(input->>'dueAt')::timestamptz;
   IF due IS NULL OR due>statement_timestamp()+interval '366 days' THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid';END IF;
   INSERT INTO arama.followup_task(workspace_id,case_id,assignment_id,source_kind,source_id,due_at,state)
   VALUES(cc.workspace_id,cc.id,t.id,input->>'sourceKind',(input->>'sourceId')::uuid,due,'pending')
   ON CONFLICT(assignment_id,source_kind,source_id) DO NOTHING RETURNING * INTO f;
   IF f.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
 ELSE
   SELECT * INTO f FROM arama.followup_task WHERE id=f.id FOR UPDATE;
   IF f.revision::text IS DISTINCT FROM input->>'revision' THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale';END IF;
   next_state=input->>'state';due=COALESCE((input->>'dueAt')::timestamptz,f.due_at);
   IF due>statement_timestamp()+interval '366 days' OR NOT ((f.state='pending' AND next_state IN ('pending','reviewed')) OR (f.state='reviewed' AND next_state IN ('reviewed','completed','dismissed'))) THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid';END IF;
   UPDATE arama.followup_task SET state=next_state,due_at=due,revision=revision+1 WHERE id=f.id RETURNING * INTO f;
 END IF;
 PERFORM arama.b603_commit(claim.id,f.id,f.revision);PERFORM arama.b603_audit(a,c,f.workspace_id,'followup.task.manage',f.id,correlation);
 RETURN arama.b608_followup_view(f);
END $$;

-- Transactional domain events and immediate safe in-app projections.
-- Every event has an outbox cursor; no provider delivery/claim/lease runs here.
CREATE FUNCTION b608_insert_notice(event_key uuid,ctx arama.actor_context,kind text,source_key uuid) RETURNS void LANGUAGE sql VOLATILE SET search_path=pg_catalog AS $$
 INSERT INTO arama.notification(recipient_id,recipient_context_id,event_id,category,resource_id)
 SELECT ctx.account_id,ctx.id,event_key,kind,source_key WHERE arama.b608_in_app_enabled(ctx.account_id,kind)
 ON CONFLICT(event_id,recipient_id,category) DO NOTHING
$$;
CREATE FUNCTION b608_source_event() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog AS $$
DECLARE ctx arama.actor_context;event_key uuid;cc arama.care_case;pr arama.plan_revision;p arama.treatment_plan;corr uuid:=gen_random_uuid();kind text;
BEGIN
 IF TG_TABLE_NAME='appointment' THEN
   IF TG_OP='UPDATE' AND NEW.revision=OLD.revision THEN RETURN NEW;END IF;
   IF TG_OP='UPDATE' THEN
     UPDATE arama.reminder SET state='cancelled',revision=revision+1 WHERE appointment_id=NEW.id AND state='scheduled' AND source_revision IS DISTINCT FROM NEW.revision;
   END IF;
   event_key=arama.b608_event(NEW.workspace_id,NULL,NULL,'appointment.changed',NEW.id,NEW.revision,NULL,corr);
   FOR ctx IN SELECT x.* FROM arama.actor_context x WHERE x.workspace_id=NEW.workspace_id AND x.revoked_at IS NULL AND ((x.role IN ('P','G') AND x.record_id=NEW.record_id) OR (x.role='T' AND EXISTS(SELECT 1 FROM arama.practitioner_profile pp JOIN arama.account ac ON ac.person_id=pp.person_id WHERE pp.id=NEW.practitioner_id AND ac.id=x.account_id))) ORDER BY x.id LIMIT 100 LOOP
     IF arama.b608_appointment_allowed(ctx.account_id,ctx.id,NEW,'schedule.agenda.read') THEN PERFORM arama.b608_insert_notice(event_key,ctx,'appointment.changed',NEW.id);END IF;
   END LOOP;
 ELSIF TG_TABLE_NAME='booking_request' THEN
   IF TG_OP='INSERT' OR NEW.state='pending' OR NEW.revision=OLD.revision THEN RETURN NEW;END IF;
   event_key=arama.b608_event(NEW.workspace_id,NULL,NULL,'booking_request.changed',NEW.id,NEW.revision,NULL,corr);
   FOR ctx IN SELECT x.* FROM arama.actor_context x WHERE x.account_id=NEW.initiator_id AND x.workspace_id=NEW.workspace_id AND x.revoked_at IS NULL ORDER BY x.id LIMIT 100 LOOP
     IF (ctx.role IN ('P','G') AND arama.b605_request_authority(ctx.account_id,ctx.id,NEW.record_id,NEW.site_id,'booking_request.read')) OR (ctx.role='T' AND arama.b605_request_authority(ctx.account_id,ctx.id,NEW.record_id,NEW.site_id,'booking_request.read')) THEN
       PERFORM arama.b608_insert_notice(event_key,ctx,'booking_request.changed',NEW.id);
     END IF;
   END LOOP;
 ELSIF TG_TABLE_NAME='plan_revision' THEN
   IF NEW.published_at IS NULL OR (TG_OP='UPDATE' AND OLD.published_at IS NOT NULL) THEN RETURN NEW;END IF;
   SELECT * INTO p FROM arama.treatment_plan WHERE id=NEW.plan_id;
   SELECT * INTO cc FROM arama.care_case WHERE id=p.case_id;
   event_key=arama.b608_event(NEW.workspace_id,NULL,NULL,'plan.published',NEW.id,NEW.revision,NULL,corr);
   PERFORM arama.b608_event(NEW.workspace_id,NULL,NULL,'plan.published',NEW.id,NEW.revision,NULL,corr,statement_timestamp(),'followup-v1');
   FOR ctx IN SELECT x.* FROM arama.actor_context x WHERE x.workspace_id=NEW.workspace_id AND x.role IN ('P','G') AND x.record_id=cc.record_id AND x.revoked_at IS NULL ORDER BY x.id LIMIT 100 LOOP
     IF arama.b607_case_allowed(ctx.account_id,ctx.id,p.case_id,'plan.published.read') THEN PERFORM arama.b608_insert_notice(event_key,ctx,'plan.published',p.id);END IF;
   END LOOP;
 ELSIF TG_TABLE_NAME='plan_cutoff' THEN
   SELECT * INTO pr FROM arama.plan_revision WHERE id=NEW.plan_revision_id;
   UPDATE arama.reminder SET state='cancelled',revision=revision+1 WHERE source_plan_revision_id=NEW.plan_revision_id AND state='scheduled' AND (scheduled_at AT TIME ZONE pr.timezone)::date>=NEW.effective_from;
   PERFORM arama.b608_event(NEW.workspace_id,NULL,NULL,'plan.cutoff',NEW.id,1,pr.plan_id,corr);
 ELSIF TG_TABLE_NAME='outcome_event' THEN
   PERFORM arama.b608_event(NEW.workspace_id,NEW.actor_account_id,NEW.actor_context_id,'outcome.reported',NEW.outcome_id,NEW.version,NULL,corr,statement_timestamp(),'followup-v1');
 ELSIF TG_TABLE_NAME='reminder' THEN
   IF TG_OP='UPDATE' AND NEW.revision=OLD.revision THEN RETURN NEW;END IF;
   IF NEW.state='scheduled' THEN PERFORM arama.b608_event(NEW.workspace_id,NEW.creator_id,NEW.creator_context_id,'reminder.due',NEW.id,NEW.revision,NEW.creator_context_id,corr,NEW.scheduled_at);
   ELSIF NEW.state='cancelled' THEN PERFORM arama.b608_event(NEW.workspace_id,NULL,NULL,'reminder.cancelled',NEW.id,NEW.revision,NEW.creator_context_id,corr);END IF;
 END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION b608_guard_item_link() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM arama.attachment_link l WHERE l.prescription_item_id=OLD.id) THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Draft item has attachment history';END IF;
 RETURN OLD;
END $$;
CREATE TRIGGER com_item_link_guard BEFORE DELETE ON prescription_item FOR EACH ROW EXECUTE FUNCTION b608_guard_item_link();

CREATE FUNCTION b608_dispatch(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session;
BEGIN
 IF op NOT LIKE 'com%' THEN RETURN arama.b607_dispatch(op,access_hash,context_key,body,correlation);END IF;
 sess=arama.b603_authenticated(access_hash);IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401);END IF;
 IF op IN ('comConversationList','comConversationPeers','comConversationCreate') THEN RETURN arama.b608_conversations(op,sess.account_id,context_key,body,correlation);END IF;
 IF op IN ('comMessageList','comMessageSend','comMessageRead') THEN RETURN arama.b608_messages(op,sess.account_id,context_key,body,correlation);END IF;
 IF op IN ('comAssetCreate','comAssetContent','comAssetState','comLinkList','comLinkCreate','comAssetDownload','comLinkRevoke') THEN RETURN arama.b608_assets(op,sess.account_id,context_key,body,correlation);END IF;
 IF op IN ('comReminderList','comReminderCreate','comReminderPreview','comReminderUpdate') THEN RETURN arama.b608_reminders(op,sess.account_id,context_key,body,correlation);END IF;
 IF op IN ('comNotificationList','comNotificationRead','comPreferenceList','comPreferenceUpdate') THEN RETURN arama.b608_notifications(op,sess.account_id,context_key,body,correlation);END IF;
 IF op IN ('comFollowupList','comFollowupCreate','comFollowupUpdate') THEN RETURN arama.b608_followups(op,sess.account_id,context_key,body,correlation);END IF;
 RETURN jsonb_build_object('error',404);
END $$;
CREATE TRIGGER com_event AFTER INSERT OR UPDATE ON appointment FOR EACH ROW EXECUTE FUNCTION b608_source_event();
CREATE TRIGGER com_event AFTER UPDATE ON booking_request FOR EACH ROW EXECUTE FUNCTION b608_source_event();
CREATE TRIGGER com_event AFTER INSERT OR UPDATE ON plan_revision FOR EACH ROW EXECUTE FUNCTION b608_source_event();
CREATE TRIGGER com_event AFTER INSERT ON plan_cutoff FOR EACH ROW EXECUTE FUNCTION b608_source_event();
CREATE TRIGGER com_event AFTER INSERT ON outcome_event FOR EACH ROW EXECUTE FUNCTION b608_source_event();
CREATE TRIGGER com_event AFTER INSERT OR UPDATE ON reminder FOR EACH ROW EXECUTE FUNCTION b608_source_event();
GRANT EXECUTE ON FUNCTION b608_dispatch(text,bytea,uuid,jsonb,uuid) TO arama_api_tenant;
DO $$ DECLARE f record; BEGIN
 FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='arama' AND p.proname LIKE 'b608_%' LOOP
   EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',f.sig);
   EXECUTE format('ALTER FUNCTION %s OWNER TO arama_iam_owner',f.sig);
 END LOOP;
END $$;
SET LOCAL ROLE arama_iam_owner;
REVOKE EXECUTE ON FUNCTION arama.b607_dispatch(text,bytea,uuid,jsonb,uuid) FROM arama_api_tenant;
SET LOCAL ROLE arama_migration_owner;
REVOKE CREATE ON SCHEMA arama FROM arama_iam_owner;
INSERT INTO arama_meta.schema_health(stage) VALUES('B06-05b');
