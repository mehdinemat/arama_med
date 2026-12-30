-- B08-05f: narrow authorized discovery and recovery for catalog and note sharing.
-- No new tables, actions or entitlement rules. Recovery never returns command payload.
SET LOCAL search_path=arama,pg_catalog;
GRANT CREATE ON SCHEMA arama TO arama_iam_owner;
SET LOCAL ROLE arama_iam_owner;

CREATE OR REPLACE FUNCTION arama.b613_operation_allowed(a uuid,c arama.actor_context,o arama.operation_record) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE svc arama.service_offering; share arama.clinical_share_grant; ch arama.visit_charge; si uuid; ck uuid; asset arama.attachment; link arama.attachment_link; act text;
BEGIN
 -- The operation stores no branch/action payload. Require exact original actor/context,
 -- a current workspace-wide manager, and administrative authority at every current
 -- active site of the existing non-protected target before disclosing even its status.
 IF o.account_id IS DISTINCT FROM a OR o.context_key IS DISTINCT FROM c.id::text THEN RETURN false;END IF;
 IF o.command_kind='updateProfile' THEN
   RETURN c.role='T' AND EXISTS(SELECT 1 FROM arama.practitioner_profile pp JOIN arama.account ac ON ac.person_id=pp.person_id
     WHERE pp.id=o.result_resource_id AND ac.id=a AND pp.professional_state='verified')
     AND arama.b603_staff(a,c.id,'practitioner.profile.update',c.workspace_id,c.site_id,ARRAY['T']);
 ELSIF o.command_kind IN ('createService','updateService','revokeProvider') THEN
   SELECT so.* INTO svc FROM arama.service_offering so WHERE so.workspace_id=c.workspace_id
     AND so.id=CASE WHEN o.command_kind='revokeProvider' THEN (SELECT service_id FROM arama.service_provider_assignment WHERE id=o.result_resource_id AND workspace_id=c.workspace_id) ELSE o.result_resource_id END;
   SELECT site_id INTO si FROM arama.site_service WHERE service_id=svc.id AND workspace_id=c.workspace_id;
   RETURN svc.id IS NOT NULL AND si IS NOT NULL AND EXISTS(SELECT 1 FROM arama.site WHERE id=si AND workspace_id=c.workspace_id AND state='active')
     AND (c.role='M' OR (c.role='T' AND EXISTS(SELECT 1 FROM arama.workspace WHERE id=c.workspace_id AND kind='private_practice' AND state='active' AND owner_account_id=a)))
     AND arama.b603_staff(a,c.id,'service.manage',c.workspace_id,si,ARRAY['M','T']);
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
 IF k IN ('inviteMembership','revokeInvitation','revokeMembership') AND ctx.role<>'M' THEN RETURN jsonb_build_object('error',404);END IF;
 IF k='revokeMembership' AND (ctx.site_id IS NOT NULL OR NOT arama.b603_staff(sess.account_id,ctx.id,'membership.grant_revoke',ctx.workspace_id,NULL,ARRAY['M'])) THEN RETURN jsonb_build_object('error',404);END IF;
 IF k IN ('schBlockCreate','schBlockUpdate','schBlockRevoke') AND ctx.role<>'T' THEN RETURN jsonb_build_object('error',404);END IF;
 IF k IN ('comAssetCreate','comLinkCreate','comLinkRevoke') AND ctx.role NOT IN ('T','P','G') THEN RETURN jsonb_build_object('error',404);END IF;
 IF k IN ('updateProfile','careShareCreate','careShareRevoke') AND ctx.role<>'T' THEN RETURN jsonb_build_object('error',404);END IF;
 IF k IN ('createService','updateService','revokeProvider') AND ctx.role NOT IN ('M','T') THEN RETURN jsonb_build_object('error',404);END IF;
 IF k IS NULL OR k NOT IN (
   'createRecord','updateRecord','createCase','schBook','schReschedule','schRequestDecide','schConfirm','schCancel','schArrival','schClinicalStart','schClinicalComplete','schRequestCreate','schRequestWithdraw','schShiftCreate','schShiftUpdate','membershipPermissions','schExceptionCreate','schExceptionUpdate','schExceptionRevoke','schBlockCreate','schBlockUpdate','schBlockRevoke','inviteMembership','revokeMembership','revokeInvitation','comAssetCreate','comLinkCreate','comLinkRevoke',
   'careExerciseCreate','careGoalCreate','careGoalUpdate','carePlanCreate','carePlanPatch','carePlanPublish','carePlanDiscard','carePlanEnd','carePlanRenew','careOutcomeReport','careOutcomeAmend','careNoteCreate','careNoteRevise','careShareCreate','careShareRevoke','updateProfile','createService','updateService','revokeProvider',
   'comConversationCreate','comMessageSend','comMessageRead','comNotificationRead','comPreferenceUpdate','comReminderCreate','comReminderUpdate','comFollowupCreate','comFollowupUpdate',
   'checkoutTermsSet','finPriceCreate','checkoutIntent','checkoutSimulate','checkoutRefund','finPayment','finCashClose','finChargeAdjust','finRefund','finCorrection'
 ) THEN RETURN jsonb_build_object('error',400);END IF;
 RETURN arama.b613_recover_core(sess.account_id,ctx.id::text,k,(body->>'clientKey')::uuid,ctx);
END $$;

-- Only current eligible recipients of this author-owned note, using the exact
-- existing share authorization predicate. No contact, subject, membership or context IDs.
CREATE FUNCTION arama.b614_discovery(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session;ctx arama.actor_context;pp uuid;n arama.clinical_note;cc arama.care_case;g arama.clinical_share_grant;entry record;
  recipients jsonb:='[]';shares jsonb:='[]';items jsonb:='[]';lim int;cur uuid;
BEGIN
 sess=arama.b603_authenticated(access_hash);IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401);END IF;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=context_key AND account_id=sess.account_id AND revoked_at IS NULL FOR SHARE;
 IF ctx.id IS NULL THEN RETURN jsonb_build_object('error',404);END IF;
 IF op='ownProfile' THEN
   IF ctx.role<>'T' THEN RETURN jsonb_build_object('error',404);END IF;
   SELECT p.id INTO pp FROM arama.practitioner_profile p JOIN arama.account a ON a.person_id=p.person_id WHERE a.id=sess.account_id AND p.professional_state='verified';
   IF pp IS NULL THEN RETURN jsonb_build_object('error',404);END IF;
   RETURN arama.b603c_catalog('readProfile',access_hash,context_key,jsonb_build_object('id',pp),correlation);
 ELSIF op='noteShareOptions' THEN
   IF ctx.role<>'T' THEN RETURN jsonb_build_object('error',404);END IF;
   SELECT * INTO n FROM arama.clinical_note WHERE id=(body->>'id')::uuid AND author_id=sess.account_id AND workspace_id=ctx.workspace_id FOR SHARE;
   IF n.id IS NULL OR NOT COALESCE(arama.b607_case_allowed(sess.account_id,ctx.id,n.case_id,'clinical.share.manage'),false)
     OR NOT COALESCE(arama.b607_case_allowed(sess.account_id,ctx.id,n.case_id,'clinical.note.read'),false) THEN RETURN jsonb_build_object('error',404);END IF;
   SELECT * INTO cc FROM arama.care_case WHERE id=n.case_id;
   g.case_id=cc.id;g.workspace_id=cc.workspace_id;
   FOR entry IN
     SELECT pg.id,pg.kind,pe.display_name AS label FROM arama.patient_access_grant pg JOIN arama.account ac ON ac.id=pg.account_id JOIN arama.person pe ON pe.id=ac.person_id
       JOIN arama.patient_record pr ON pr.subject_id=pg.subject_id WHERE pr.id=cc.record_id AND pr.workspace_id=cc.workspace_id
       AND pg.revoked_at IS NULL AND pg.valid_from<=statement_timestamp() AND (pg.valid_until IS NULL OR pg.valid_until>statement_timestamp())
     UNION ALL SELECT ta.id,'team' AS kind,pe.display_name FROM arama.care_team_assignment ta JOIN arama.membership m ON m.id=ta.membership_id
       JOIN arama.account ac ON ac.id=m.account_id JOIN arama.person pe ON pe.id=ac.person_id WHERE ta.case_id=cc.id AND ta.workspace_id=cc.workspace_id AND ta.revoked_at IS NULL
       AND ta.valid_from<=statement_timestamp() AND (ta.valid_until IS NULL OR ta.valid_until>statement_timestamp())
     ORDER BY id
   LOOP
     g.patient_grant_id=CASE WHEN entry.kind='team' THEN NULL ELSE entry.id END;g.team_assignment_id=CASE WHEN entry.kind='team' THEN entry.id ELSE NULL END;
     IF COALESCE(arama.b607_share_audience(g),false) THEN recipients=recipients||jsonb_build_array(jsonb_build_object('id',entry.id,'kind',entry.kind,'label',entry.label));END IF;
     IF jsonb_array_length(recipients)>100 THEN RETURN jsonb_build_object('error',422);END IF;
   END LOOP;
   -- Own issued, non-revoked grants; even if the recipient has lost eligibility,
   -- the author may revoke the old grant. Do not resolve that recipient's label.
   FOR entry IN SELECT g1.id,COALESCE(g1.patient_grant_id,g1.team_assignment_id) AS recipient_id,r.version,g1.shared_excerpt,g1.valid_until
     FROM arama.clinical_share_grant g1 JOIN arama.note_revision r ON r.id=g1.note_revision_id
     WHERE r.note_id=n.id AND g1.case_id=cc.id AND g1.workspace_id=cc.workspace_id AND g1.actor_account_id=sess.account_id AND g1.revoked_at IS NULL
     ORDER BY g1.id LOOP
     shares=shares||jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('id',entry.id,'recipientId',entry.recipient_id,'version',entry.version,'sharedExcerpt',entry.shared_excerpt,'expiresAt',entry.valid_until)));
     IF jsonb_array_length(shares)>100 THEN RETURN jsonb_build_object('error',422);END IF;
   END LOOP;
   RETURN jsonb_build_object('noteId',n.id,'version',n.current_version,'revision',n.revision::text,'recipients',recipients,'shares',shares);
 ELSIF op='sharedNoteCases' THEN
   IF ctx.role NOT IN ('P','G') THEN RETURN jsonb_build_object('error',404);END IF;
   lim=LEAST(100,GREATEST(1,COALESCE((body->>'limit')::int,30)));cur=(body->>'cursor')::uuid;
   FOR cc IN SELECT DISTINCT c.* FROM arama.care_case c JOIN arama.clinical_share_grant sg ON sg.case_id=c.id AND sg.workspace_id=c.workspace_id
     WHERE c.record_id=ctx.record_id AND c.workspace_id=ctx.workspace_id AND c.state='active' AND sg.patient_grant_id=ctx.patient_grant_id
     AND sg.revoked_at IS NULL AND sg.valid_from<=statement_timestamp() AND (sg.valid_until IS NULL OR sg.valid_until>statement_timestamp())
     AND (cur IS NULL OR c.id>cur) ORDER BY c.id LOOP
     IF COALESCE(arama.b607_case_allowed(sess.account_id,ctx.id,cc.id,'clinical.note.read'),false) THEN
       items=items||jsonb_build_array(jsonb_build_object('id',cc.id));IF jsonb_array_length(items)>lim THEN EXIT;END IF;
     END IF;
   END LOOP;
   RETURN arama.b603_page(items,lim);
 END IF;
 RETURN jsonb_build_object('error',400);
END $$;
REVOKE ALL ON FUNCTION arama.b614_discovery(text,bytea,uuid,jsonb,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION arama.b614_discovery(text,bytea,uuid,jsonb,uuid) TO arama_api_tenant;
SET LOCAL ROLE arama_migration_owner;
REVOKE CREATE ON SCHEMA arama FROM arama_iam_owner;
INSERT INTO arama_meta.schema_health(stage) VALUES('B08-05f');
