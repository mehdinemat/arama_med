-- B08-06a1: issuer-only invitations, independent reviewer queue and scoped command recovery.
-- Fixture evidence remains operator-provisioned; no new roles, grants, or tables.
SET LOCAL search_path=arama,pg_catalog;
GRANT CREATE ON SCHEMA arama TO arama_iam_owner;
SET LOCAL ROLE arama_iam_owner;

CREATE FUNCTION arama.b616_review_allowed(a uuid,c arama.actor_context,record_key uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE si uuid;
BEGIN
 IF NOT COALESCE(arama.b603_record_allowed(a,c.id,record_key,'identity.link.review')
   AND arama.b603_record_allowed(a,c.id,record_key,'patient.access.verify_grant'),false) THEN RETURN false;END IF;
 FOR si IN SELECT site_id FROM arama.patient_site_access WHERE workspace_id=c.workspace_id AND record_id=record_key
   AND revoked_at IS NULL AND valid_from<=statement_timestamp() AND (valid_until IS NULL OR valid_until>statement_timestamp()) LOOP
   IF arama.b603_staff(a,c.id,'identity.link.review',c.workspace_id,si,ARRAY['T','R','M'])
     AND arama.b603_staff(a,c.id,'patient.access.verify_grant',c.workspace_id,si,ARRAY['T','R','M']) THEN RETURN true;END IF;
 END LOOP;
 RETURN false;
END $$;
REVOKE ALL ON FUNCTION arama.b616_review_allowed(uuid,arama.actor_context,uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION arama.b613_operation_allowed(a uuid,c arama.actor_context,o arama.operation_record) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE svc arama.service_offering; share arama.clinical_share_grant; ch arama.visit_charge; si uuid; ck uuid; asset arama.attachment; link arama.attachment_link; act text;
BEGIN
 -- The operation stores no branch/action payload. Require exact original actor/context,
 -- a current workspace-wide manager, and administrative authority at every current
 -- active site of the existing non-protected target before disclosing even its status.
 IF o.account_id IS DISTINCT FROM a OR o.context_key IS DISTINCT FROM c.id::text THEN RETURN false;END IF;
 IF o.command_kind IN ('invitePatient','revokeInvitation') AND EXISTS(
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
 IF k IN ('invitePatient','revokeInvitation','decideReview','verifyGrant','reviewerRevokeGrant') AND ctx.role NOT IN ('T','R','M') THEN RETURN jsonb_build_object('error',404);END IF;
 IF k='revokeMembership' AND (ctx.site_id IS NOT NULL OR NOT arama.b603_staff(sess.account_id,ctx.id,'membership.grant_revoke',ctx.workspace_id,NULL,ARRAY['M'])) THEN RETURN jsonb_build_object('error',404);END IF;
 IF k IN ('schBlockCreate','schBlockUpdate','schBlockRevoke') AND ctx.role<>'T' THEN RETURN jsonb_build_object('error',404);END IF;
 IF k IN ('comAssetCreate','comLinkCreate','comLinkRevoke') AND ctx.role NOT IN ('T','P','G') THEN RETURN jsonb_build_object('error',404);END IF;
 IF k IN ('updateProfile','careShareCreate','careShareRevoke') AND ctx.role<>'T' THEN RETURN jsonb_build_object('error',404);END IF;
 IF k IN ('createService','updateService','revokeProvider','assignProvider') AND ctx.role NOT IN ('M','T') THEN RETURN jsonb_build_object('error',404);END IF;
 IF k IS NULL OR k NOT IN (
   'createRecord','updateRecord','createCase','schBook','schReschedule','schRequestDecide','schConfirm','schCancel','schArrival','schClinicalStart','schClinicalComplete','schRequestCreate','schRequestWithdraw','schShiftCreate','schShiftUpdate','membershipPermissions','schExceptionCreate','schExceptionUpdate','schExceptionRevoke','schBlockCreate','schBlockUpdate','schBlockRevoke','inviteMembership','revokeMembership','revokeInvitation','invitePatient','decideReview','verifyGrant','reviewerRevokeGrant','comAssetCreate','comLinkCreate','comLinkRevoke',
   'careExerciseCreate','careGoalCreate','careGoalUpdate','carePlanCreate','carePlanPatch','carePlanPublish','carePlanDiscard','carePlanEnd','carePlanRenew','careOutcomeReport','careOutcomeAmend','careNoteCreate','careNoteRevise','careShareCreate','careShareRevoke','updateProfile','createService','updateService','revokeProvider','assignProvider',
   'comConversationCreate','comMessageSend','comMessageRead','comNotificationRead','comPreferenceUpdate','comReminderCreate','comReminderUpdate','comFollowupCreate','comFollowupUpdate',
   'checkoutTermsSet','finPriceCreate','checkoutIntent','checkoutSimulate','checkoutRefund','finPayment','finCashClose','finChargeAdjust','finRefund','finCorrection'
 ) THEN RETURN jsonb_build_object('error',400);END IF;
 RETURN arama.b613_recover_core(sess.account_id,ctx.id::text,k,(body->>'clientKey')::uuid,ctx);
END $$;

CREATE FUNCTION arama.b616_access(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session;ctx arama.actor_context;rec arama.patient_record;entry record;ev arama.synthetic_approval;g arama.patient_access_grant;
 lim int:=LEAST(100,GREATEST(1,COALESCE((body->>'limit')::int,30)));cur uuid:=(body->>'cursor')::uuid;items jsonb:='[]';item jsonb;can_grant boolean;
BEGIN
 sess=arama.b603_authenticated(access_hash);IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401);END IF;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=context_key AND account_id=sess.account_id AND revoked_at IS NULL FOR SHARE;
 IF ctx.id IS NULL OR ctx.role NOT IN ('T','R','M') OR NOT EXISTS(SELECT 1 FROM arama.workspace w WHERE w.id=ctx.workspace_id AND w.state='active') THEN RETURN jsonb_build_object('error',404);END IF;
 IF op='recordAccessInvitations' THEN
   SELECT * INTO rec FROM arama.patient_record WHERE id=(body->>'id')::uuid AND workspace_id=ctx.workspace_id AND state='active';
   IF rec.id IS NULL OR NOT COALESCE(arama.b603_record_allowed(sess.account_id,ctx.id,rec.id,'patient.access.invite'),false) THEN RETURN jsonb_build_object('error',404);END IF;
   FOR entry IN SELECT iv.id,iv.kind,iv.state,iv.expires_at,ii.action_ids FROM arama.invitation iv JOIN arama.invitation_intent ii ON ii.invitation_id=iv.id
     WHERE iv.workspace_id=ctx.workspace_id AND iv.record_id=rec.id AND iv.kind IN ('self_access','caregiver_access')
       AND iv.issuer_id=sess.account_id AND ii.issuer_context_id=ctx.id AND (cur IS NULL OR iv.id>cur)
     ORDER BY iv.id LIMIT lim+1 LOOP
     items=items||jsonb_build_array(jsonb_build_object('id',entry.id,'kind',CASE entry.kind WHEN 'self_access' THEN 'self' ELSE 'caregiver' END,
       'state',entry.state,'expiresAt',entry.expires_at,'actionIds',entry.action_ids,'canRevoke',entry.state='pending' AND entry.expires_at>statement_timestamp()));
   END LOOP;
 ELSIF op='accessReviewQueue' THEN
   -- Opaque resource ids only; no subject name, account id, recipient, contact or evidence payload.
   -- Filter BEFORE pagination and do not give issuer/recipient any review item.
   IF NOT EXISTS(SELECT 1 FROM arama.site si WHERE si.workspace_id=ctx.workspace_id AND si.state='active'
     AND ((arama.b603_staff(sess.account_id,ctx.id,'identity.link.review',ctx.workspace_id,si.id,ARRAY['T','R','M'])
     AND arama.b603_staff(sess.account_id,ctx.id,'patient.access.verify_grant',ctx.workspace_id,si.id,ARRAY['T','R','M']))
     OR arama.b603_staff(sess.account_id,ctx.id,'patient.access.revoke',ctx.workspace_id,si.id,ARRAY['T','R','M']))) THEN RETURN jsonb_build_object('error',404);END IF;
   FOR entry IN SELECT r.id,r.state,r.created_at,r.reviewer_id,r.evidence_ref,r.grant_id,iv.id AS invitation_id,iv.kind,iv.record_id,ii.accepted_account_id,ii.action_ids,pr.subject_id
     FROM arama.identity_link_review r JOIN arama.invitation iv ON iv.id=r.invitation_id JOIN arama.invitation_intent ii ON ii.invitation_id=iv.id
     JOIN arama.patient_record pr ON pr.id=iv.record_id AND pr.workspace_id=iv.workspace_id AND pr.state='active'
     WHERE iv.workspace_id=ctx.workspace_id AND iv.state='accepted' AND ii.accepted_account_id IS NOT NULL
       AND sess.account_id NOT IN (iv.issuer_id,ii.accepted_account_id) AND (cur IS NULL OR r.id>cur)
       AND ((arama.b616_review_allowed(sess.account_id,ctx,pr.id)
         AND arama.b603_record_allowed(iv.issuer_id,ii.issuer_context_id,pr.id,'patient.access.invite'))
       OR (r.grant_id IS NOT NULL AND r.reviewer_id=sess.account_id
         AND arama.b603_record_allowed(sess.account_id,ctx.id,pr.id,'patient.access.revoke')
         AND NOT EXISTS(SELECT 1 FROM arama.patient_grant_scope sc WHERE sc.grant_id=r.grant_id AND (sc.workspace_id<>ctx.workspace_id OR sc.record_id<>pr.id))))
     ORDER BY r.id LIMIT lim+1 LOOP
     item=jsonb_build_object('id',entry.id,'recordId',entry.record_id,'invitationId',entry.invitation_id,'state',entry.state,
       'kind',CASE entry.kind WHEN 'self_access' THEN 'self' ELSE 'caregiver' END,'createdAt',entry.created_at,'actionIds',entry.action_ids);
     can_grant=false;
     IF entry.state='pending' THEN
       SELECT * INTO ev FROM arama.synthetic_approval WHERE purpose='identity_review' AND target_id=entry.id AND subject_id=entry.accepted_account_id
         AND reviewer_id=sess.account_id AND expires_at>statement_timestamp() FOR SHARE;
       IF ev.id IS NOT NULL THEN item=item||jsonb_build_object('evidence',jsonb_build_object('id',ev.id,'decision',CASE WHEN ev.allow THEN 'approve' ELSE 'reject' END,'expiresAt',ev.expires_at));END IF;
     ELSIF entry.state='approved' AND entry.reviewer_id=sess.account_id THEN
       ev=arama.b603b_evidence('identity_review',entry.id,entry.accepted_account_id,sess.account_id,true,entry.evidence_ref::uuid);
       can_grant=entry.grant_id IS NULL AND ev.id IS NOT NULL AND arama.b605_patient_actions(entry.action_ids)
         AND EXISTS(SELECT 1 FROM arama.account ac JOIN arama.person pe ON pe.id=ac.person_id WHERE ac.id=entry.accepted_account_id AND ac.state='active' AND pe.identity_state='verified')
         AND (entry.kind<>'self_access' OR EXISTS(SELECT 1 FROM arama.patient_subject ps JOIN arama.account ac ON ac.person_id=ps.person_id WHERE ps.id=entry.subject_id AND ps.identity_state='verified' AND ac.id=entry.accepted_account_id))
         AND NOT EXISTS(SELECT 1 FROM arama.patient_access_grant ga JOIN arama.patient_grant_scope gs ON gs.grant_id=ga.id WHERE ga.account_id=entry.accepted_account_id AND gs.record_id=entry.record_id AND ga.revoked_at IS NULL AND (ga.valid_until IS NULL OR ga.valid_until>statement_timestamp()));
       IF entry.grant_id IS NOT NULL AND arama.b603_record_allowed(sess.account_id,ctx.id,entry.record_id,'patient.access.revoke') THEN
         SELECT * INTO g FROM arama.patient_access_grant WHERE id=entry.grant_id
           AND NOT EXISTS(SELECT 1 FROM arama.patient_grant_scope sc WHERE sc.grant_id=entry.grant_id AND (sc.workspace_id<>ctx.workspace_id OR sc.record_id<>entry.record_id));
         IF g.id IS NOT NULL THEN item=item||jsonb_build_object('grant',jsonb_build_object('id',g.id,'revision',g.revision::text,'state',
           CASE WHEN g.revoked_at IS NOT NULL THEN 'revoked' WHEN g.valid_until<=statement_timestamp() THEN 'expired' ELSE 'active' END,'canRevoke',g.revoked_at IS NULL));END IF;
       END IF;
     END IF;
     items=items||jsonb_build_array(item||jsonb_build_object('canGrant',COALESCE(can_grant,false)));
   END LOOP;
 ELSE RETURN jsonb_build_object('error',400);END IF;
 RETURN arama.b603_page(items,lim);
END $$;
REVOKE ALL ON FUNCTION arama.b616_access(text,bytea,uuid,jsonb,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION arama.b616_access(text,bytea,uuid,jsonb,uuid) TO arama_api_tenant;
SET LOCAL ROLE arama_migration_owner;
REVOKE CREATE ON SCHEMA arama FROM arama_iam_owner;
INSERT INTO arama_meta.schema_health(stage) VALUES('B08-06a1');
