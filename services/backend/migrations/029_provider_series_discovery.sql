-- B08-05g: bounded provider candidates and reviewed series rescheduling.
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
 IF k IN ('inviteMembership','revokeInvitation','revokeMembership') AND ctx.role<>'M' THEN RETURN jsonb_build_object('error',404);END IF;
 IF k='revokeMembership' AND (ctx.site_id IS NOT NULL OR NOT arama.b603_staff(sess.account_id,ctx.id,'membership.grant_revoke',ctx.workspace_id,NULL,ARRAY['M'])) THEN RETURN jsonb_build_object('error',404);END IF;
 IF k IN ('schBlockCreate','schBlockUpdate','schBlockRevoke') AND ctx.role<>'T' THEN RETURN jsonb_build_object('error',404);END IF;
 IF k IN ('comAssetCreate','comLinkCreate','comLinkRevoke') AND ctx.role NOT IN ('T','P','G') THEN RETURN jsonb_build_object('error',404);END IF;
 IF k IN ('updateProfile','careShareCreate','careShareRevoke') AND ctx.role<>'T' THEN RETURN jsonb_build_object('error',404);END IF;
 IF k IN ('createService','updateService','revokeProvider','assignProvider') AND ctx.role NOT IN ('M','T') THEN RETURN jsonb_build_object('error',404);END IF;
 IF k IS NULL OR k NOT IN (
   'createRecord','updateRecord','createCase','schBook','schReschedule','schRequestDecide','schConfirm','schCancel','schArrival','schClinicalStart','schClinicalComplete','schRequestCreate','schRequestWithdraw','schShiftCreate','schShiftUpdate','membershipPermissions','schExceptionCreate','schExceptionUpdate','schExceptionRevoke','schBlockCreate','schBlockUpdate','schBlockRevoke','inviteMembership','revokeMembership','revokeInvitation','comAssetCreate','comLinkCreate','comLinkRevoke',
   'careExerciseCreate','careGoalCreate','careGoalUpdate','carePlanCreate','carePlanPatch','carePlanPublish','carePlanDiscard','carePlanEnd','carePlanRenew','careOutcomeReport','careOutcomeAmend','careNoteCreate','careNoteRevise','careShareCreate','careShareRevoke','updateProfile','createService','updateService','revokeProvider','assignProvider',
   'comConversationCreate','comMessageSend','comMessageRead','comNotificationRead','comPreferenceUpdate','comReminderCreate','comReminderUpdate','comFollowupCreate','comFollowupUpdate',
   'checkoutTermsSet','finPriceCreate','checkoutIntent','checkoutSimulate','checkoutRefund','finPayment','finCashClose','finChargeAdjust','finRefund','finCorrection'
 ) THEN RETURN jsonb_build_object('error',400);END IF;
 RETURN arama.b613_recover_core(sess.account_id,ctx.id::text,k,(body->>'clientKey')::uuid,ctx);
END $$;

CREATE OR REPLACE FUNCTION arama.b605_change(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid,request_key uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session; ctx arama.actor_context; ap arama.appointment; item arama.appointment; old arama.appointment; bs arama.booking_series; svc arama.service_offering; si arama.site; claim arama.operation_record; request_row arama.booking_request;
 action_key text; scope_key text:=body->>'scope'; p uuid; ids uuid[]:='{}'; changed uuid[]:='{}'; ranges tstzrange[]:='{}'; wall timestamp; delta interval; st timestamptz; en timestamptz; rr tstzrange; dur integer; result jsonb;
BEGIN
 IF op NOT IN ('schReschedule','schCancel') OR COALESCE(scope_key,'') NOT IN ('one','later','all') THEN RETURN jsonb_build_object('error',422); END IF;
 sess=arama.b603_authenticated(access_hash);IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401); END IF;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=context_key AND account_id=sess.account_id AND revoked_at IS NULL FOR SHARE;
 SELECT * INTO ap FROM arama.appointment WHERE id=(body->>'id')::uuid AND workspace_id=ctx.workspace_id;
 IF ctx.id IS NULL OR ap.id IS NULL OR ctx.role NOT IN ('T','R','M') THEN RETURN jsonb_build_object('error',404); END IF;
 IF ctx.role='T' AND NOT EXISTS(SELECT 1 FROM arama.practitioner_profile pp JOIN arama.account ac ON ac.person_id=pp.person_id WHERE pp.id=ap.practitioner_id AND ac.id=sess.account_id AND pp.professional_state='verified') THEN RETURN jsonb_build_object('error',404); END IF;
 action_key=CASE WHEN op='schCancel' THEN 'appointment.cancel_scope' ELSE 'appointment.reschedule_scope' END;
 IF NOT arama.b603_staff(sess.account_id,ctx.id,action_key,ap.workspace_id,ap.site_id,ARRAY['T','R','M']) THEN RETURN jsonb_build_object('error',404); END IF;
 IF op='schCancel' AND COALESCE(body->>'reason','') NOT IN ('patient_request','provider_unavailable','schedule_conflict','other') THEN RETURN jsonb_build_object('error',422); END IF;
 IF ap.series_id IS NULL AND scope_key<>'one' THEN RETURN jsonb_build_object('error',422); END IF;
 IF op='schReschedule' THEN
   SELECT * INTO si FROM arama.site WHERE id=ap.site_id AND workspace_id=ap.workspace_id AND state='active' FOR SHARE;
   SELECT * INTO svc FROM arama.service_offering WHERE id=ap.service_id AND workspace_id=ap.workspace_id AND active FOR SHARE;
   dur=(body->'slot'->>'durationMinutes')::int;wall=(body->'slot'->>'localDate')::date+(body->'slot'->>'localTime')::time;
   IF si.id IS NULL OR svc.id IS NULL OR dur IS NULL OR NOT dur=ANY(svc.duration_minutes) OR dur<>(extract(epoch FROM ap.ends_at-ap.starts_at)/60)::int OR body->'slot'->>'timezone' IS DISTINCT FROM ap.timezone OR si.timezone<>ap.timezone OR wall IS NULL OR extract(minute FROM wall)::int%15<>0 OR extract(second FROM wall)<>0 THEN RETURN jsonb_build_object('error',422); END IF;
   st=arama.b604_instant(wall,ap.timezone);en=st+make_interval(mins=>dur);
   IF st IS NULL OR st IS DISTINCT FROM (body->'slot'->>'startsAt')::timestamptz THEN RETURN jsonb_build_object('error',422); END IF;
   IF NOT arama.b604_provider(ap.workspace_id,ap.site_id,ap.service_id,ap.practitioner_id,st,en) THEN RETURN jsonb_build_object('error',404); END IF;
 END IF;
 claim=arama.b603_claim(sess.account_id,ctx.id::text,op,body);
 PERFORM arama.b604_guard(ap.practitioner_id,ap.subject_id);
 SELECT * INTO ap FROM arama.appointment WHERE id=ap.id FOR UPDATE;
 IF ap.series_id IS NOT NULL THEN SELECT * INTO bs FROM arama.booking_series WHERE id=ap.series_id FOR UPDATE; END IF;
 IF request_key IS NOT NULL THEN
   SELECT * INTO request_row FROM arama.booking_request WHERE id=request_key AND workspace_id=ap.workspace_id AND appointment_id=ap.id AND site_id=ap.site_id AND record_id=ap.record_id FOR UPDATE;
   IF request_row.id IS NULL OR request_row.state<>'pending' OR request_row.base_revision<>ap.revision OR request_row.revision::text IS DISTINCT FROM body->>'requestRevision' OR request_row.kind<>(CASE WHEN op='schCancel' THEN 'cancel' ELSE 'reschedule' END) THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
 END IF;
 IF claim.state='committed' THEN
   IF NOT EXISTS(SELECT 1 FROM arama.schedule_operation_item WHERE operation_id=claim.id) THEN
     -- Compatibility for M015 single-cancel retry, before replay-item ledger existed.
     IF op='schCancel' AND scope_key='one' AND claim.result_resource_id=ap.id AND claim.result_revision=ap.revision THEN RETURN jsonb_build_object('items',jsonb_build_array(arama.b604_view(ap))); END IF;
     RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';
   END IF;
   IF (bs.id IS NOT NULL AND bs.revision<>claim.result_revision) OR EXISTS(SELECT 1 FROM arama.schedule_operation_item oi JOIN arama.appointment a ON a.id=oi.appointment_id WHERE oi.operation_id=claim.id AND (a.revision<>oi.appointment_revision OR a.workspace_id<>ap.workspace_id OR a.site_id<>ap.site_id)) THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
   SELECT jsonb_agg(arama.b604_view(a) ORDER BY a.series_index NULLS FIRST,a.id) INTO result FROM arama.schedule_operation_item oi JOIN arama.appointment a ON a.id=oi.appointment_id WHERE oi.operation_id=claim.id;
   RETURN jsonb_build_object('items',result);
 END IF;
 IF ap.revision::text IS DISTINCT FROM body->>'revision' OR (bs.id IS NOT NULL AND (scope_key<>'one' OR body?'seriesRevision') AND bs.revision::text IS DISTINCT FROM body->>'seriesRevision') THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale'; END IF;
 IF ap.starts_at<statement_timestamp() OR ap.state NOT IN ('scheduled','confirmed') OR EXISTS(SELECT 1 FROM arama.attendance_event WHERE appointment_id=ap.id) THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
 SELECT array_agg(a.id ORDER BY a.series_index NULLS FIRST,a.id) INTO ids FROM arama.appointment a
 WHERE (a.id=ap.id OR (scope_key<>'one' AND a.series_id=ap.series_id AND (scope_key='all' OR a.series_index>=ap.series_index)))
 AND a.workspace_id=ap.workspace_id AND a.site_id=ap.site_id AND a.practitioner_id=ap.practitioner_id AND a.record_id=ap.record_id AND a.subject_id=ap.subject_id AND a.service_id=ap.service_id
 AND a.starts_at>=statement_timestamp() AND a.state IN ('scheduled','confirmed') AND NOT EXISTS(SELECT 1 FROM arama.attendance_event ev WHERE ev.appointment_id=a.id);
 IF ids IS NULL OR cardinality(ids)>12 THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict'; END IF;
 -- A reviewed series must match the complete still-eligible set. Old clients
 -- and request decisions retain their existing behavior when no review is supplied.
 IF body?'reviewedIds' AND (op<>'schReschedule' OR scope_key='one'
   OR NOT arama.b603_staff(sess.account_id,ctx.id,'schedule.agenda.read',ap.workspace_id,ap.site_id,ARRAY['T','R','M'])
   OR cardinality(ids)<>jsonb_array_length(body->'reviewedIds')
   OR NOT ids <@ ARRAY(SELECT jsonb_array_elements_text(body->'reviewedIds')::uuid))
 THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Reviewed set changed';END IF;
 PERFORM 1 FROM arama.appointment WHERE id=ANY(ids) ORDER BY id FOR UPDATE;
 IF op='schReschedule' THEN
   delta=wall-(ap.starts_at AT TIME ZONE ap.timezone);
   FOR item IN SELECT * FROM arama.appointment WHERE id=ANY(ids) ORDER BY id LOOP
     st=arama.b604_instant((item.starts_at AT TIME ZONE item.timezone)+delta,item.timezone);en=st+(item.ends_at-item.starts_at);
     IF st IS NULL OR NOT arama.b604_provider(item.workspace_id,item.site_id,item.service_id,item.practitioner_id,st,en) OR NOT arama.b605_available_except(item.site_id,item.practitioner_id,item.subject_id,st,en,item.timezone,item.modality,ids) THEN RAISE EXCEPTION USING ERRCODE='AR406',MESSAGE='Unavailable'; END IF;
     rr=tstzrange(st,en,'[)');IF EXISTS(SELECT 1 FROM unnest(ranges) r WHERE r&&rr) THEN RAISE EXCEPTION USING ERRCODE='AR406',MESSAGE='Unavailable'; END IF;ranges=array_append(ranges,rr);
   END LOOP;
 END IF;
 DELETE FROM arama.occupancy WHERE appointment_id=ANY(ids);
 IF bs.id IS NOT NULL THEN UPDATE arama.booking_series SET revision=revision+1 WHERE id=bs.id RETURNING * INTO bs; END IF;
 FOR old IN SELECT * FROM arama.appointment WHERE id=ANY(ids) ORDER BY id LOOP
   IF op='schReschedule' THEN
     st=arama.b604_instant((old.starts_at AT TIME ZONE old.timezone)+delta,old.timezone);en=st+(old.ends_at-old.starts_at);
     UPDATE arama.appointment SET starts_at=st,ends_at=en,local_date=(st AT TIME ZONE old.timezone)::date,state='scheduled',revision=revision+1 WHERE id=old.id RETURNING * INTO item;
     INSERT INTO arama.occupancy(guard_id,appointment_id,occupied) SELECT id,item.id,tstzrange(st,en,'[)') FROM arama.resource_guard WHERE practitioner_id=item.practitioner_id OR subject_id=item.subject_id;
   ELSE UPDATE arama.appointment SET state='canceled',revision=revision+1 WHERE id=old.id RETURNING * INTO item; END IF;
   INSERT INTO arama.appointment_event(workspace_id,appointment_id,actor_account_id,actor_context_id,previous_state,next_state,before_snapshot,after_snapshot,reason,revision) VALUES(item.workspace_id,item.id,sess.account_id,ctx.id,old.state,item.state,jsonb_build_object('startsAt',old.starts_at,'endsAt',old.ends_at),jsonb_build_object('startsAt',item.starts_at,'endsAt',item.ends_at),body->>'reason',item.revision);
   INSERT INTO arama.schedule_operation_item(operation_id,appointment_id,appointment_revision) VALUES(claim.id,item.id,item.revision);
   PERFORM arama.b603_audit(sess.account_id,ctx.id,item.workspace_id,action_key,item.id,correlation);
 END LOOP;
 PERFORM arama.b605_expire_pending(ids,request_key,sess.account_id,ctx.id,correlation);
 SELECT jsonb_agg(arama.b604_view(a) ORDER BY a.series_index NULLS FIRST,a.id) INTO result FROM arama.appointment a WHERE id=ANY(ids);
 SELECT revision INTO ap.revision FROM arama.appointment WHERE id=ap.id;
 PERFORM arama.b603_commit(claim.id,ap.id,COALESCE(bs.revision,ap.revision));
 RETURN jsonb_build_object('items',result);
END $$;

CREATE FUNCTION arama.b615_discovery(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session;ctx arama.actor_context;svc arama.service_offering;si arama.site;ap arama.appointment;bs arama.booking_series;item arama.appointment;entry record;
 items jsonb:='[]';lim int;cur uuid;ids uuid[];scope_key text:=body->>'scope';dur int;wall timestamp;delta interval;st timestamptz;en timestamptz;rr tstzrange;ranges tstzrange[]:='{}';can_apply boolean:=true;
BEGIN
 sess=arama.b603_authenticated(access_hash);IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401);END IF;
 PERFORM pg_advisory_xact_lock_shared(60604,1);
 SELECT * INTO ctx FROM arama.actor_context WHERE id=context_key AND account_id=sess.account_id AND revoked_at IS NULL FOR SHARE;
 IF ctx.id IS NULL THEN RETURN jsonb_build_object('error',404);END IF;
 IF op='providerCandidates' THEN
   SELECT * INTO svc FROM arama.service_offering WHERE id=(body->>'id')::uuid AND workspace_id=ctx.workspace_id AND active;
   SELECT s.* INTO si FROM arama.site s JOIN arama.site_service ss ON ss.site_id=s.id AND ss.workspace_id=s.workspace_id WHERE ss.service_id=svc.id AND s.workspace_id=ctx.workspace_id AND s.state='active';
   IF svc.id IS NULL OR si.id IS NULL OR NOT (ctx.role='M' OR (ctx.role='T' AND EXISTS(SELECT 1 FROM arama.workspace w WHERE w.id=ctx.workspace_id AND w.owner_account_id=sess.account_id AND w.kind='private_practice' AND w.state='active')))
     OR NOT COALESCE(arama.b603_staff(sess.account_id,ctx.id,'service.manage',ctx.workspace_id,si.id,ARRAY['M','T']),false) THEN RETURN jsonb_build_object('error',404);END IF;
   lim=LEAST(100,GREATEST(1,COALESCE((body->>'limit')::int,30)));cur=(body->>'cursor')::uuid;
   FOR entry IN SELECT m.id,pp.id AS practitioner_id,pe.display_name AS label FROM arama.membership m JOIN arama.account ac ON ac.id=m.account_id
     JOIN arama.practitioner_profile pp ON pp.person_id=ac.person_id AND pp.professional_state='verified' JOIN arama.person pe ON pe.id=ac.person_id
     WHERE m.workspace_id=ctx.workspace_id AND (cur IS NULL OR m.id>cur)
       AND EXISTS(SELECT 1 FROM arama.actor_context tc WHERE tc.membership_id=m.id AND tc.account_id=m.account_id AND tc.role='T' AND tc.revoked_at IS NULL
         AND arama.b603_staff(m.account_id,tc.id,'workspace.read',ctx.workspace_id,si.id,ARRAY['T']))
       AND NOT EXISTS(SELECT 1 FROM arama.service_provider_assignment pa WHERE pa.service_id=svc.id AND pa.membership_id=m.id AND pa.practitioner_id=pp.id AND pa.site_id=si.id AND pa.revoked_at IS NULL AND (pa.valid_until IS NULL OR pa.valid_until>statement_timestamp()))
     ORDER BY m.id LIMIT lim+1 LOOP
     items=items||jsonb_build_array(jsonb_build_object('id',entry.id,'practitionerId',entry.practitioner_id,'label',entry.label));
   END LOOP;
   RETURN arama.b603_page(items,lim);
 ELSIF op='seriesRescheduleImpact' THEN
   SELECT * INTO ap FROM arama.appointment WHERE id=(body->>'id')::uuid AND workspace_id=ctx.workspace_id;
   IF ap.id IS NULL OR ctx.role NOT IN ('M','T','R') OR (ctx.role='T' AND NOT EXISTS(SELECT 1 FROM arama.practitioner_profile pp JOIN arama.account ac ON ac.person_id=pp.person_id WHERE pp.id=ap.practitioner_id AND ac.id=sess.account_id AND pp.professional_state='verified'))
     OR NOT COALESCE(arama.b603_staff(sess.account_id,ctx.id,'appointment.reschedule_scope',ap.workspace_id,ap.site_id,ARRAY['T','R','M']),false)
     OR NOT COALESCE(arama.b603_staff(sess.account_id,ctx.id,'schedule.agenda.read',ap.workspace_id,ap.site_id,ARRAY['T','R','M']),false) THEN RETURN jsonb_build_object('error',404);END IF;
   IF ap.series_id IS NULL OR COALESCE(scope_key,'') NOT IN ('later','all') THEN RETURN jsonb_build_object('error',422);END IF;
   PERFORM arama.b604_guard(ap.practitioner_id,ap.subject_id);
   SELECT * INTO ap FROM arama.appointment WHERE id=ap.id FOR SHARE;
   SELECT * INTO bs FROM arama.booking_series WHERE id=ap.series_id FOR SHARE;
   IF ap.revision::text IS DISTINCT FROM body->>'revision' OR bs.revision::text IS DISTINCT FROM body->>'seriesRevision' THEN RETURN jsonb_build_object('error',412);END IF;
   IF ap.starts_at<statement_timestamp() OR ap.state NOT IN ('scheduled','confirmed') OR EXISTS(SELECT 1 FROM arama.attendance_event WHERE appointment_id=ap.id) THEN RETURN jsonb_build_object('error',409);END IF;
   SELECT * INTO si FROM arama.site WHERE id=ap.site_id AND workspace_id=ap.workspace_id AND state='active' FOR SHARE;
   SELECT * INTO svc FROM arama.service_offering WHERE id=ap.service_id AND workspace_id=ap.workspace_id AND active FOR SHARE;
   dur=(body->'slot'->>'durationMinutes')::int;wall=(body->'slot'->>'localDate')::date+(body->'slot'->>'localTime')::time;
   IF si.id IS NULL OR svc.id IS NULL OR dur IS NULL OR NOT dur=ANY(svc.duration_minutes) OR dur<>(extract(epoch FROM ap.ends_at-ap.starts_at)/60)::int OR body->'slot'->>'timezone' IS DISTINCT FROM ap.timezone OR si.timezone<>ap.timezone OR wall IS NULL OR extract(minute FROM wall)::int%15<>0 OR extract(second FROM wall)<>0 THEN RETURN jsonb_build_object('error',422);END IF;
   st=arama.b604_instant(wall,ap.timezone);en=st+make_interval(mins=>dur);
   IF st IS NULL OR st IS DISTINCT FROM (body->'slot'->>'startsAt')::timestamptz THEN RETURN jsonb_build_object('error',422);END IF;
   SELECT array_agg(a.id ORDER BY a.series_index NULLS FIRST,a.id) INTO ids FROM arama.appointment a
     WHERE (a.id=ap.id OR (a.series_id=ap.series_id AND (scope_key='all' OR a.series_index>=ap.series_index)))
       AND a.workspace_id=ap.workspace_id AND a.site_id=ap.site_id AND a.practitioner_id=ap.practitioner_id AND a.record_id=ap.record_id AND a.subject_id=ap.subject_id AND a.service_id=ap.service_id
       AND a.starts_at>=statement_timestamp() AND a.state IN ('scheduled','confirmed') AND NOT EXISTS(SELECT 1 FROM arama.attendance_event ev WHERE ev.appointment_id=a.id);
   IF ids IS NULL OR cardinality(ids)>12 THEN RETURN jsonb_build_object('error',409);END IF;
   delta=wall-(ap.starts_at AT TIME ZONE ap.timezone);
   FOR item IN SELECT * FROM arama.appointment WHERE id=ANY(ids) ORDER BY series_index NULLS FIRST,id LOOP
     st=arama.b604_instant((item.starts_at AT TIME ZONE item.timezone)+delta,item.timezone);en=st+(item.ends_at-item.starts_at);
     IF st IS NULL THEN RETURN jsonb_build_object('error',422);END IF;
     IF NOT COALESCE(arama.b604_provider(item.workspace_id,item.site_id,item.service_id,item.practitioner_id,st,en),false)
       OR NOT COALESCE(arama.b605_available_except(item.site_id,item.practitioner_id,item.subject_id,st,en,item.timezone,item.modality,ids),false) THEN can_apply=false;END IF;
     rr=tstzrange(st,en,'[)');IF EXISTS(SELECT 1 FROM unnest(ranges) r WHERE r&&rr) THEN can_apply=false;END IF;ranges=array_append(ranges,rr);
     items=items||jsonb_build_array(jsonb_build_object('id',item.id,'revision',item.revision::text,'startsAt',item.starts_at,'endsAt',item.ends_at,'proposedStartsAt',st,'proposedEndsAt',en));
   END LOOP;
   RETURN jsonb_build_object('advisory',true,'canApply',can_apply,'targetId',ap.id,'seriesId',ap.series_id,'revision',ap.revision::text,'seriesRevision',bs.revision::text,'scope',scope_key,'items',items);
 END IF;
 RETURN jsonb_build_object('error',400);
END $$;
REVOKE ALL ON FUNCTION arama.b615_discovery(text,bytea,uuid,jsonb,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION arama.b615_discovery(text,bytea,uuid,jsonb,uuid) TO arama_api_tenant;
SET LOCAL ROLE arama_migration_owner;
REVOKE CREATE ON SCHEMA arama FROM arama_iam_owner;
INSERT INTO arama_meta.schema_health(stage) VALUES('B08-05g');
