-- B08-06a3: independent operator onboarding, bounded authority read and archived patient history.
SET LOCAL search_path=arama,pg_catalog;
GRANT CREATE ON SCHEMA arama TO arama_iam_owner;
SET LOCAL ROLE arama_iam_owner;

-- Read-only archived record access is deliberately separate from active-context
-- authorization. Never use this predicate for booking, clinical or payment commands.
CREATE FUNCTION arama.b618_archived_allowed(a uuid,c uuid,r uuid,act text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
BEGIN
 IF act NOT IN ('patient.identity.read','schedule.agenda.read','booking_request.read','plan.published.read') THEN RETURN false;END IF;
 PERFORM 1 FROM arama.actor_context ctx JOIN arama.patient_record pr ON pr.id=ctx.record_id AND pr.workspace_id=ctx.workspace_id
 JOIN arama.workspace w ON w.id=pr.workspace_id AND w.state='active'
 JOIN arama.account ac ON ac.id=ctx.account_id AND ac.state='active'
 JOIN arama.person pe ON pe.id=ac.person_id AND pe.identity_state='verified'
 JOIN arama.patient_subject ps ON ps.id=pr.subject_id
 JOIN arama.patient_access_grant g ON g.id=ctx.patient_grant_id AND g.subject_id=pr.subject_id AND g.account_id=a
 JOIN arama.patient_grant_scope sc ON sc.grant_id=g.id AND sc.workspace_id=pr.workspace_id AND sc.record_id=pr.id AND sc.subject_id=pr.subject_id
 WHERE ctx.id=c AND ctx.account_id=a AND ctx.revoked_at IS NULL AND ctx.role IN ('P','G')
 AND pr.id=r AND pr.state='archived' AND g.kind=CASE ctx.role WHEN 'P' THEN 'self' ELSE 'caregiver' END
 AND (ctx.role='G' OR (ps.identity_state='verified' AND ps.person_id=ac.person_id))
 AND g.revoked_at IS NULL AND g.valid_from<=statement_timestamp() AND (g.valid_until IS NULL OR g.valid_until>statement_timestamp())
 AND sc.action_id=act
 AND EXISTS(SELECT 1 FROM arama.patient_site_access sa JOIN arama.site si ON si.id=sa.site_id AND si.workspace_id=pr.workspace_id AND si.state='active'
  WHERE sa.record_id=pr.id AND sa.workspace_id=pr.workspace_id AND (ctx.site_id IS NULL OR ctx.site_id=sa.site_id)
  AND sa.revoked_at IS NULL AND sa.valid_from<=statement_timestamp() AND (sa.valid_until IS NULL OR sa.valid_until>statement_timestamp()))
 LIMIT 1 FOR SHARE OF ctx,pr,w,ac,pe,g,sc;
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION arama.b618_archived_allowed(uuid,uuid,uuid,text) FROM PUBLIC;

CREATE FUNCTION arama.b618_identity(op text,access_hash bytea,body jsonb,correlation uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session;lim int:=LEAST(100,GREATEST(1,COALESCE((body->>'limit')::int,30)));cur uuid:=(body->>'cursor')::uuid;items jsonb;
BEGIN
 sess=arama.b603_authenticated(access_hash);IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401);END IF;
 IF op='contexts' THEN
   SELECT COALESCE(jsonb_agg(item ORDER BY id),'[]') INTO items FROM (
     SELECT c.id,jsonb_strip_nulls(jsonb_build_object('id',c.id,'role',c.role,'workspaceId',c.workspace_id,
       'siteId',c.site_id,'recordId',c.record_id,'recordState',CASE WHEN c.role IN ('P','G') AND r.state='archived' THEN 'archived' ELSE NULL END,
       'label',CASE WHEN c.role IN ('P','G') THEN r.display_name WHEN c.role='O' THEN 'Synthetic independent operator' ELSE ws.name END)) item
     FROM arama.actor_context c LEFT JOIN arama.workspace ws ON ws.id=c.workspace_id LEFT JOIN arama.patient_record r ON r.id=c.record_id
     WHERE c.account_id=sess.account_id AND c.revoked_at IS NULL AND (cur IS NULL OR c.id>cur)
       AND (c.role='O' OR arama.b603_staff(sess.account_id,c.id,'workspace.read',c.workspace_id,c.site_id,ARRAY['T','R','M','F'])
        OR (c.role IN ('P','G') AND (arama.b603_record_allowed(sess.account_id,c.id,c.record_id,'patient.identity.read')
            OR arama.b618_archived_allowed(sess.account_id,c.id,c.record_id,'patient.identity.read'))))
     ORDER BY c.id LIMIT lim+1) q;
 ELSIF op='myOnboarding' THEN
   SELECT COALESCE(jsonb_agg(item ORDER BY id),'[]') INTO items FROM (
     SELECT r.id,jsonb_strip_nulls(jsonb_build_object('id',r.id,'kind',r.kind,'name',r.name,'state',r.state,'resultId',r.result_id)) item
     FROM arama.onboarding_request r WHERE r.account_id=sess.account_id AND (cur IS NULL OR r.id>cur)
     ORDER BY r.id LIMIT lim+1) q;
 ELSE RETURN jsonb_build_object('error',400);END IF;
 RETURN arama.b603_page(items,lim);
END $$;
REVOKE ALL ON FUNCTION arama.b618_identity(text,bytea,jsonb,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION arama.b618_identity(text,bytea,jsonb,uuid) TO arama_api_identity;

-- Record/site relation is also checked for each archived appointment/request.
CREATE FUNCTION arama.b618_archive_site(c arama.actor_context,r uuid,s uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT (c.site_id IS NULL OR c.site_id=s) AND EXISTS(SELECT 1 FROM arama.patient_site_access sa JOIN arama.site si ON si.id=sa.site_id AND si.workspace_id=sa.workspace_id AND si.state='active'
 WHERE sa.record_id=r AND sa.workspace_id=c.workspace_id AND sa.site_id=s AND sa.revoked_at IS NULL
 AND sa.valid_from<=statement_timestamp() AND (sa.valid_until IS NULL OR sa.valid_until>statement_timestamp()))
$$;
REVOKE ALL ON FUNCTION arama.b618_archive_site(arama.actor_context,uuid,uuid) FROM PUBLIC;

CREATE FUNCTION arama.b618_scoped(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session;ctx arama.actor_context;r arama.patient_record;member arama.membership;entry record;out jsonb;items jsonb:='[]';
 lim int:=LEAST(100,GREATEST(1,COALESCE((body->>'limit')::int,30)));cur uuid:=(body->>'cursor')::uuid;
 target uuid:=(body->>'id')::uuid;si uuid:=(body->>'siteId')::uuid;
 act text;given text;editable text[]:=ARRAY['schedule.agenda.read','schedule.availability.preview','schedule.shift.read','schedule.shift.change','appointment.confirm','booking_request.read','patient.record.archive_restore'];
 effective text[];target_roles text[];has_global boolean;can_change boolean;
BEGIN
 sess=arama.b603_authenticated(access_hash);IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401);END IF;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=context_key AND account_id=sess.account_id AND revoked_at IS NULL FOR SHARE;
 IF ctx.id IS NULL THEN RETURN jsonb_build_object('error',404);END IF;
 IF op='onboardingQueue' THEN
   IF ctx.role<>'O' THEN RETURN jsonb_build_object('error',404);END IF;
   SELECT COALESCE(jsonb_agg(item ORDER BY id),'[]') INTO items FROM (
     SELECT q.id,jsonb_strip_nulls(jsonb_build_object('id',q.id,'kind',q.kind,'name',q.name,'state',q.state,
       'evidence',CASE WHEN e.id IS NOT NULL THEN jsonb_build_object('id',e.id,'decision',CASE WHEN e.allow THEN 'approve' ELSE 'reject' END,'expiresAt',e.expires_at) END)) item
     FROM arama.onboarding_request q
     LEFT JOIN LATERAL(SELECT sa.* FROM arama.synthetic_approval sa
       JOIN arama.account ac ON ac.id=q.account_id AND ac.state='active' JOIN arama.person pe ON pe.id=ac.person_id AND pe.identity_state='verified'
       WHERE sa.purpose='onboarding' AND sa.target_id=q.id AND sa.subject_id=q.account_id AND sa.reviewer_id=sess.account_id AND sa.expires_at>statement_timestamp()) e ON true
     WHERE q.state='pending' AND q.account_id<>sess.account_id AND (cur IS NULL OR q.id>cur)
     ORDER BY q.id LIMIT lim+1) q;
   RETURN arama.b603_page(items,lim);
 ELSIF op='membershipAuthority' THEN
   SELECT * INTO member FROM arama.membership WHERE id=target AND workspace_id=ctx.workspace_id AND state='active';
   IF si IS NULL OR ctx.role<>'M' OR ctx.site_id IS NOT NULL OR member.id IS NULL OR member.account_id=sess.account_id
     OR NOT arama.b603_staff(sess.account_id,ctx.id,'membership.grant_revoke',ctx.workspace_id,NULL,ARRAY['M'])
     OR NOT arama.b603_staff(sess.account_id,ctx.id,'membership.grant_revoke',ctx.workspace_id,si,ARRAY['M'])
     OR NOT EXISTS(SELECT 1 FROM arama.membership_scope sc WHERE sc.membership_id=member.id AND sc.workspace_id=ctx.workspace_id
       AND (sc.site_id IS NULL OR sc.site_id=si) AND sc.revoked_at IS NULL AND sc.valid_from<=statement_timestamp() AND (sc.valid_until IS NULL OR sc.valid_until>statement_timestamp()))
     OR EXISTS(SELECT 1 FROM arama.actor_context c WHERE c.membership_id=member.id AND c.role IN ('M','F') AND c.revoked_at IS NULL)
     THEN RETURN jsonb_build_object('error',404);END IF;
   SELECT ARRAY(SELECT DISTINCT c.role FROM arama.actor_context c WHERE c.membership_id=member.id AND c.account_id=member.account_id
       AND c.role IN ('T','R') AND c.revoked_at IS NULL AND (c.site_id IS NULL OR c.site_id=si) ORDER BY c.role) INTO target_roles;
   IF cardinality(target_roles)=0 THEN RETURN jsonb_build_object('error',404);END IF;
   SELECT ARRAY(SELECT DISTINCT g.action_id FROM arama.permission_grant g WHERE g.membership_id=member.id AND g.workspace_id=ctx.workspace_id
      AND (g.site_id IS NULL OR g.site_id=si) AND g.revoked_at IS NULL AND g.valid_from<=statement_timestamp() AND (g.valid_until IS NULL OR g.valid_until>statement_timestamp())
      AND EXISTS(SELECT 1 FROM arama.actor_context tc WHERE tc.membership_id=member.id AND tc.account_id=member.account_id
        AND arama.b603_staff(member.account_id,tc.id,g.action_id,ctx.workspace_id,si,ARRAY['T','R']))
      ORDER BY g.action_id LIMIT 100) INTO effective;
   FOREACH act IN ARRAY editable LOOP
     SELECT EXISTS(SELECT 1 FROM arama.permission_grant g WHERE g.membership_id=member.id AND g.site_id IS NULL AND g.action_id=act AND g.revoked_at IS NULL) INTO has_global;
     given=CASE WHEN NOT (act=ANY(effective)) THEN 'none' WHEN has_global THEN 'workspace' ELSE 'site' END;
     can_change=NOT has_global AND arama.b603_staff(sess.account_id,ctx.id,act,ctx.workspace_id,si,ARRAY['M']);
     items=items||jsonb_build_array(jsonb_build_object('actionId',act,'scope',given,'canGrant',can_change AND given='none','canRevoke',can_change AND given='site'));
   END LOOP;
   RETURN jsonb_build_object('id',member.id,'siteId',si,'revision',member.revision::text,'roles',target_roles,'effectiveActionIds',effective,'actions',items);
 ELSIF op='archivedHistory' THEN
   SELECT * INTO r FROM arama.patient_record WHERE id=target AND workspace_id=ctx.workspace_id AND state='archived';
   IF r.id IS NULL OR NOT arama.b618_archived_allowed(sess.account_id,ctx.id,r.id,'patient.identity.read') THEN RETURN jsonb_build_object('error',404);END IF;
   out=jsonb_build_object('record',arama.b603_record_view(r),'readOnly',true);
   IF arama.b618_archived_allowed(sess.account_id,ctx.id,r.id,'schedule.agenda.read') THEN
     SELECT jsonb_build_object('total',COALESCE(max(total),0),'items',COALESCE(jsonb_agg(item ORDER BY starts_at DESC,id),'[]')) INTO items FROM (
       SELECT ap.id,ap.starts_at,count(*) OVER() total,jsonb_build_object('id',ap.id,'startsAt',ap.starts_at,'endsAt',ap.ends_at,
         'timezone',ap.timezone,'state',ap.state,'serviceName',ap.service_name_snapshot) item
       FROM arama.appointment ap WHERE ap.workspace_id=r.workspace_id AND ap.record_id=r.id AND arama.b618_archive_site(ctx,r.id,ap.site_id)
       ORDER BY ap.starts_at DESC,ap.id LIMIT 20) q;
     out=out||jsonb_build_object('appointments',items);
     -- Count only own patient financial obligations under the same site/agenda
     -- predicate as checkout. No caregiver balance or ability to pay here.
     IF ctx.role='P' THEN
       SELECT jsonb_build_object('unsettledCharges',count(*)::int) INTO items FROM arama.visit_charge v JOIN arama.appointment ap ON ap.id=v.appointment_id AND ap.workspace_id=v.workspace_id
       WHERE ap.workspace_id=r.workspace_id AND ap.record_id=r.id AND arama.b618_archive_site(ctx,r.id,v.site_id)
        AND (v.state='needs_policy' OR v.review_required OR (v.state='assessed' AND (arama.b609_charge_view(v)->>'balanceMinor')::numeric<>0));
       out=out||items;
     END IF;
   END IF;
   IF arama.b618_archived_allowed(sess.account_id,ctx.id,r.id,'booking_request.read') THEN
     SELECT jsonb_build_object('total',COALESCE(max(total),0),'items',COALESCE(jsonb_agg(item ORDER BY created_at DESC,id),'[]')) INTO items FROM (
       SELECT q.id,q.created_at,count(*) OVER() total,jsonb_build_object('id',q.id,'kind',q.kind,'state',q.state,'createdAt',q.created_at) item
       FROM arama.booking_request q WHERE q.workspace_id=r.workspace_id AND q.record_id=r.id AND arama.b618_archive_site(ctx,r.id,q.site_id)
       ORDER BY q.created_at DESC,q.id LIMIT 20) q;
     out=out||jsonb_build_object('requests',items);
   END IF;
   IF arama.b618_archived_allowed(sess.account_id,ctx.id,r.id,'plan.published.read') THEN
     SELECT jsonb_build_object('total',COALESCE(max(total),0),'items',COALESCE(jsonb_agg(item ORDER BY effective_from DESC,id),'[]')) INTO items FROM (
       SELECT p.id,rev.effective_from,count(*) OVER() total,jsonb_build_object('id',p.id,'title',rev.title_snapshot,'effectiveFrom',rev.effective_from,'effectiveTo',arama.b607_effective_to(rev),'state',rev.state) item
       FROM arama.treatment_plan p JOIN arama.care_case cc ON cc.id=p.case_id AND cc.workspace_id=p.workspace_id AND cc.state='active'
       CROSS JOIN LATERAL arama.b607_visible_revision(p.id) rev
       WHERE p.workspace_id=r.workspace_id AND cc.record_id=r.id AND rev.id IS NOT NULL
       ORDER BY rev.effective_from DESC,p.id LIMIT 20) q;
     out=out||jsonb_build_object('plans',items);
   END IF;
   RETURN out;
 END IF;
 RETURN jsonb_build_object('error',400);
END $$;
REVOKE ALL ON FUNCTION arama.b618_scoped(text,bytea,uuid,jsonb,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION arama.b618_scoped(text,bytea,uuid,jsonb,uuid) TO arama_api_tenant;

CREATE OR REPLACE FUNCTION arama.b613_operation_allowed(a uuid,c arama.actor_context,o arama.operation_record) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE svc arama.service_offering; share arama.clinical_share_grant; ch arama.visit_charge; si uuid; ck uuid; asset arama.attachment; link arama.attachment_link; act text;
BEGIN
 -- The operation stores no branch/action payload. Require exact original actor/context,
 -- a current workspace-wide manager, and administrative authority at every current
 -- active site of the existing non-protected target before disclosing even its status.
 IF o.account_id IS DISTINCT FROM a OR o.context_key IS DISTINCT FROM c.id::text THEN RETURN false;END IF;
 IF o.command_kind='decideOnboarding' THEN
   RETURN c.role='O' AND EXISTS(SELECT 1 FROM arama.onboarding_request r WHERE r.id=o.result_resource_id AND r.account_id<>a AND r.reviewer_id=a AND r.state IN ('approved','rejected'));
 ELSIF o.command_kind='recordLifecycleChange' THEN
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
 IF ctx.id IS NOT NULL AND ctx.role='O' THEN
   IF k IS DISTINCT FROM 'decideOnboarding' THEN RETURN jsonb_build_object('error',404);END IF;
   RETURN arama.b613_recover_core(sess.account_id,ctx.id::text,k,(body->>'clientKey')::uuid,ctx);
 END IF;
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
REVOKE CREATE ON SCHEMA arama FROM arama_iam_owner;
INSERT INTO arama_meta.schema_health(stage) VALUES('B08-06a3');
