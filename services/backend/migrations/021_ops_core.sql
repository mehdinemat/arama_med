-- B06-06b: local synthetic worker, narrow lease RPC, bounded expiry and authorized refresh/recovery.
SET LOCAL search_path=arama,pg_catalog;
GRANT CREATE ON SCHEMA arama TO arama_iam_owner;
GRANT USAGE ON SCHEMA arama TO arama_worker;
-- Actor provenance is explicit; unattended expiry never impersonates a human.
ALTER TABLE booking_decision ALTER COLUMN actor_account_id DROP NOT NULL, ALTER COLUMN actor_context_id DROP NOT NULL,
 ADD COLUMN system_actor text,
 ADD CONSTRAINT ops_decision_actor CHECK ((system_actor IS NULL AND actor_account_id IS NOT NULL AND actor_context_id IS NOT NULL)
 OR (system_actor IS NOT NULL AND system_actor='synthetic-expiry-worker' AND actor_account_id IS NULL AND actor_context_id IS NULL AND decision='expired'));
ALTER TABLE outbox_job ADD COLUMN lease_token uuid;
-- No lease executor existed before M021. Release obsolete fixture leases without erasing attempt history.
UPDATE outbox_job SET state='ready',lease_owner=NULL,lease_until=NULL WHERE state='leased';
ALTER TABLE outbox_job ADD CONSTRAINT ops_lease_token CHECK (
 (state='leased' AND lease_token IS NOT NULL AND lease_owner IS NOT NULL AND lease_until IS NOT NULL) OR
 (state<>'leased' AND lease_token IS NULL AND lease_owner IS NULL AND lease_until IS NULL));
CREATE INDEX ops_outbox_lease ON outbox_job(lease_until,id) WHERE state='leased';
CREATE INDEX ops_due_request ON booking_request(expires_at,id) WHERE state='pending' AND expires_at IS NOT NULL;
-- IAM owner is already a NOLOGIN restricted definer, not migration owner or a runtime role.
GRANT UPDATE(state,available_at,lease_owner,lease_until,lease_token,attempts,safe_error_code) ON outbox_job TO arama_iam_owner;
CREATE POLICY ops_outbox_update ON outbox_job FOR UPDATE TO arama_iam_owner USING(true) WITH CHECK(true);
GRANT SELECT,INSERT ON delivery_attempt TO arama_iam_owner;
CREATE POLICY ops_delivery_select ON delivery_attempt FOR SELECT TO arama_iam_owner USING(true);
CREATE POLICY ops_delivery_insert ON delivery_attempt FOR INSERT TO arama_iam_owner WITH CHECK(true);
-- Worker only gets three fixed SQL entry points, never table/owner privileges or a caller-supplied actor.
CREATE FUNCTION b610_worker_claim(worker_key uuid,batch_limit integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog AS $$
DECLARE claimed jsonb;
BEGIN
 IF worker_key IS NULL OR batch_limit IS NULL OR batch_limit NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Invalid worker request';END IF;
 WITH exhausted AS (
   SELECT id FROM arama.outbox_job WHERE consumer IN ('notification-v1','followup-v1','finance-sync-v1')
     AND attempts>=5 AND ((state='leased' AND lease_until<=statement_timestamp()) OR (state='ready' AND available_at<=statement_timestamp()))
   ORDER BY available_at,id LIMIT batch_limit FOR UPDATE SKIP LOCKED
 )
 UPDATE arama.outbox_job j SET state='dead',lease_owner=NULL,lease_until=NULL,lease_token=NULL,safe_error_code='attempt_limit' FROM exhausted x WHERE j.id=x.id;
 WITH eligible AS (
   SELECT id FROM arama.outbox_job WHERE consumer IN ('notification-v1','followup-v1','finance-sync-v1')
     AND attempts<5 AND ((state='ready' AND available_at<=statement_timestamp()) OR (state='leased' AND lease_until<=statement_timestamp()))
   ORDER BY available_at,id LIMIT batch_limit FOR UPDATE SKIP LOCKED
 ), leased AS (
   UPDATE arama.outbox_job j SET state='leased',lease_owner=worker_key::text,lease_token=gen_random_uuid(),
     lease_until=statement_timestamp()+interval '30 seconds',attempts=attempts+1
   FROM eligible x WHERE j.id=x.id RETURNING j.id,j.lease_token
 )
 SELECT COALESCE(jsonb_agg(jsonb_build_object('id',id,'leaseToken',lease_token) ORDER BY id),'[]') INTO claimed FROM leased;
 RETURN claimed;
END $$;
CREATE FUNCTION b610_worker_expire(batch_limit integer) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog AS $$
DECLARE r arama.booking_request;n integer:=0;corr uuid;
BEGIN
 IF batch_limit IS NULL OR batch_limit NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Invalid worker request';END IF;
 FOR r IN SELECT * FROM arama.booking_request WHERE state='pending' AND expires_at<=statement_timestamp()
   ORDER BY expires_at,id LIMIT batch_limit FOR UPDATE SKIP LOCKED LOOP
   corr=gen_random_uuid();
   UPDATE arama.booking_request SET state='expired',revision=revision+1 WHERE id=r.id AND state='pending' AND expires_at<=statement_timestamp();
   IF FOUND THEN
     INSERT INTO arama.booking_decision(workspace_id,request_id,system_actor,decision,reason) VALUES(r.workspace_id,r.id,'synthetic-expiry-worker','expired','deadline_elapsed');
     INSERT INTO arama.audit_event(system_actor,workspace_id,verb,resource_id,outcome,correlation_id) VALUES('synthetic-expiry-worker',r.workspace_id,'booking_request.expire',r.id,'success',corr);
     n=n+1;
   END IF;
 END LOOP;
 RETURN n;
END $$;

-- Revalidate an already-bound source, not b608_reminder_valid (which only accepts future scheduling).
CREATE FUNCTION b610_reminder_source(r arama.reminder,at_delivery boolean) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE ap arama.appointment;pr arama.plan_revision;p arama.treatment_plan;
BEGIN
 IF r.id IS NULL THEN RETURN false;END IF;
 IF r.appointment_id IS NOT NULL THEN
   SELECT * INTO ap FROM arama.appointment WHERE id=r.appointment_id AND workspace_id=r.workspace_id FOR SHARE;
   RETURN ap.id IS NOT NULL AND ap.revision=r.source_revision AND ap.state IN ('scheduled','confirmed') AND r.scheduled_at<ap.starts_at AND (NOT at_delivery OR statement_timestamp()<ap.starts_at);
 ELSIF r.plan_id IS NOT NULL THEN
   SELECT * INTO p FROM arama.treatment_plan WHERE id=r.plan_id AND workspace_id=r.workspace_id FOR SHARE;
   SELECT * INTO pr FROM arama.plan_revision WHERE id=r.source_plan_revision_id AND plan_id=p.id AND workspace_id=r.workspace_id AND published_at IS NOT NULL;
   RETURN pr.id IS NOT NULL AND (r.scheduled_at AT TIME ZONE pr.timezone)::date BETWEEN pr.effective_from AND arama.b607_effective_to(pr)
     AND (NOT at_delivery OR (statement_timestamp() AT TIME ZONE pr.timezone)::date<=arama.b607_effective_to(pr));
 END IF;
 RETURN true;
END $$;
CREATE FUNCTION b610_deliver_reminder(e arama.domain_event) RETURNS void LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE r arama.reminder;ctx arama.actor_context;allowed boolean;
BEGIN
 SELECT * INTO r FROM arama.reminder WHERE id=e.resource_id AND workspace_id=e.workspace_id AND revision=e.resource_revision AND state='scheduled';
 IF r.id IS NULL OR r.creator_context_id IS DISTINCT FROM e.audience_ref OR r.scheduled_at>statement_timestamp() THEN RETURN;END IF;
 -- Source/context locks before reminder row, same order as the scheduling API.
 allowed=COALESCE(arama.b608_reminder_scope(r.creator_id,r.creator_context_id,r),false) AND COALESCE(arama.b610_reminder_source(r,true),false);
 PERFORM pg_advisory_xact_lock(hashtextextended(r.creator_id::text||'reminder.due',608));
 allowed=allowed AND arama.b608_in_app_enabled(r.creator_id,'reminder.due');
 SELECT * INTO r FROM arama.reminder WHERE id=r.id AND revision=e.resource_revision AND state='scheduled' FOR UPDATE;
 IF r.id IS NULL THEN RETURN;END IF;
 IF NOT allowed THEN
   UPDATE arama.reminder SET state='cancelled',revision=revision+1 WHERE id=r.id;
   RETURN;
 END IF;
 SELECT * INTO ctx FROM arama.actor_context WHERE id=r.creator_context_id AND account_id=r.creator_id AND revoked_at IS NULL;
 IF ctx.id IS NULL THEN RETURN;END IF;
 UPDATE arama.reminder SET state='delivered',revision=revision+1 WHERE id=r.id;
 PERFORM arama.b608_insert_notice(e.id,ctx,'reminder.due',r.id);
 INSERT INTO arama.audit_event(system_actor,workspace_id,verb,resource_id,outcome,correlation_id)
 VALUES('synthetic-outbox-worker',r.workspace_id,'reminder.deliver',r.id,'success',e.correlation_id);
END $$;
-- Existing immediate notices (M019) stay visible immediately; worker never fans a historical event out to a new audience.
CREATE FUNCTION b610_notify(e arama.domain_event) RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE n arama.notification;
BEGIN
 IF e.event_type='reminder.due' THEN PERFORM arama.b610_deliver_reminder(e);
 ELSIF e.event_type NOT IN ('message.created','appointment.changed','booking_request.changed','plan.published','plan.cutoff','reminder.cancelled') THEN RETURN false;END IF;
 FOR n IN SELECT * FROM arama.notification WHERE event_id=e.id ORDER BY id LIMIT 100 LOOP
   IF NOT COALESCE(arama.b608_notification_allowed(n,n.recipient_id,n.recipient_context_id),false) THEN CONTINUE;END IF;
   PERFORM pg_advisory_xact_lock(hashtextextended(n.recipient_id::text||n.category,608));
   IF arama.b608_in_app_enabled(n.recipient_id,n.category) THEN
     INSERT INTO arama.delivery_attempt(notification_id,channel,attempt_no,state) VALUES(n.id,'in_app',1,'delivered') ON CONFLICT(notification_id,channel,attempt_no) DO NOTHING;
   END IF;
 END LOOP;
 RETURN true;
END $$;

-- Only exact currently authorized therapist assignments receive an independent follow-up task.
CREATE FUNCTION b610_task(e arama.domain_event,c arama.actor_context,t arama.care_team_assignment,kind text,source_key uuid,due_at timestamptz) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE f arama.followup_task;
BEGIN
 IF c.id IS NULL OR t.id IS NULL OR c.workspace_id<>e.workspace_id OR t.workspace_id<>e.workspace_id OR t.valid_from>e.created_at
 OR c.created_at>e.created_at OR NOT COALESCE(arama.b607_case_allowed(c.account_id,c.id,t.case_id,'followup.task.manage'),false)
 OR NOT COALESCE(arama.b608_followup_source(c.account_id,c.id,t.case_id,kind,source_key),false) THEN RETURN;END IF;
 -- Lock the exact assignment and its still-current relation; never overwrite a reviewed/manual task.
 PERFORM 1 FROM arama.care_team_assignment WHERE id=t.id AND membership_id=c.membership_id AND case_id=t.case_id AND revoked_at IS NULL
   AND valid_from<=statement_timestamp() AND (valid_until IS NULL OR valid_until>statement_timestamp()) AND 'care.case.clinical.read'=ANY(actions) FOR SHARE;
 IF NOT FOUND THEN RETURN;END IF;
 INSERT INTO arama.followup_task(workspace_id,case_id,assignment_id,source_kind,source_id,due_at,state)
 VALUES(e.workspace_id,t.case_id,t.id,kind,source_key,due_at,'pending')
 ON CONFLICT(assignment_id,source_kind,source_id) DO NOTHING RETURNING * INTO f;
 IF f.id IS NOT NULL THEN
   INSERT INTO arama.audit_event(system_actor,workspace_id,verb,resource_id,outcome,correlation_id)
   VALUES('synthetic-outbox-worker',e.workspace_id,'followup.create',f.id,'success',e.correlation_id);
 END IF;
END $$;
CREATE FUNCTION b610_followup(e arama.domain_event) RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE m arama.message;cv arama.conversation;cp arama.conversation_participant;sender arama.conversation_participant;c arama.actor_context;t arama.care_team_assignment;
 o arama.outcome_record;p arama.treatment_plan;pr arama.plan_revision;kind text;source_key uuid;due_at timestamptz;case_key uuid;
BEGIN
 IF e.event_type='message.created' THEN
   SELECT * INTO m FROM arama.message WHERE id=e.resource_id AND workspace_id=e.workspace_id;
   SELECT * INTO cv FROM arama.conversation WHERE id=m.conversation_id AND workspace_id=e.workspace_id FOR SHARE;
   SELECT * INTO cp FROM arama.conversation_participant WHERE id=e.audience_ref AND conversation_id=cv.id AND team_assignment_id IS NOT NULL AND context_id<>m.sender_context_id FOR SHARE;
   SELECT * INTO sender FROM arama.conversation_participant WHERE conversation_id=cv.id AND context_id=m.sender_context_id AND account_id=m.sender_id FOR SHARE;
   IF cp.id IS NULL OR NOT COALESCE(arama.b608_participant_allowed(cp,cv,'conversation.read'),false)
     OR NOT COALESCE(arama.b608_participant_allowed(sender,cv,'conversation.read'),false) THEN RETURN true;END IF;
   SELECT * INTO c FROM arama.actor_context WHERE id=cp.context_id AND account_id=cp.account_id AND role='T' AND revoked_at IS NULL;
   SELECT * INTO t FROM arama.care_team_assignment WHERE id=cp.team_assignment_id AND case_id=cv.case_id;
   PERFORM arama.b610_task(e,c,t,'message',m.id,e.created_at);RETURN true;
 ELSIF e.event_type='outcome.reported' THEN
   SELECT * INTO o FROM arama.outcome_record WHERE id=e.resource_id AND workspace_id=e.workspace_id AND revision=e.resource_revision;
   IF o.id IS NULL THEN RETURN true;END IF;
   SELECT tp.* INTO p FROM arama.exercise_occurrence eo JOIN arama.plan_revision x ON x.id=eo.plan_revision_id JOIN arama.treatment_plan tp ON tp.id=x.plan_id WHERE eo.id=o.occurrence_id AND tp.workspace_id=e.workspace_id FOR SHARE OF tp;
   PERFORM 1 FROM arama.outcome_record WHERE id=o.id AND revision=e.resource_revision FOR SHARE;IF NOT FOUND THEN RETURN true;END IF;
   kind='outcome';source_key=o.id;due_at=e.created_at;
 ELSIF e.event_type='plan.published' THEN
   SELECT * INTO pr FROM arama.plan_revision WHERE id=e.resource_id AND workspace_id=e.workspace_id AND published_at IS NOT NULL;
   SELECT * INTO p FROM arama.treatment_plan WHERE id=pr.plan_id AND workspace_id=e.workspace_id AND state='active' FOR SHARE;
   IF p.id IS NULL OR EXISTS(SELECT 1 FROM arama.plan_revision WHERE plan_id=p.id AND published_at IS NOT NULL AND version>pr.version)
     OR arama.b607_effective_to(pr)<GREATEST(pr.effective_from,(statement_timestamp() AT TIME ZONE pr.timezone)::date) THEN RETURN true;END IF;
   kind='renewal';source_key=p.id;due_at=(arama.b607_effective_to(pr)::timestamp AT TIME ZONE pr.timezone);
 ELSE RETURN false;END IF;
 IF p.id IS NULL THEN RETURN true;END IF;
 case_key=p.case_id;
 FOR t IN SELECT * FROM arama.care_team_assignment WHERE case_id=case_key AND workspace_id=e.workspace_id AND revoked_at IS NULL AND valid_from<=e.created_at ORDER BY id LIMIT 100 LOOP
   -- One deterministic authorized context per assignment. No newly created context retroactive fanout.
   FOR c IN SELECT x.* FROM arama.actor_context x WHERE x.membership_id=t.membership_id AND x.workspace_id=e.workspace_id AND x.role='T' AND x.revoked_at IS NULL AND x.created_at<=e.created_at ORDER BY x.id LIMIT 20 LOOP
     PERFORM arama.b610_task(e,c,t,kind,source_key,due_at);
   END LOOP;
 END LOOP;
 RETURN true;
END $$;
CREATE FUNCTION b610_finance_refresh(e arama.domain_event) RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
BEGIN
 -- Read-only source verification. Full projection refresh, never external transmission or ledger mutation.
 CASE e.event_type
 WHEN 'finance.charge.adjusted' THEN PERFORM 1 FROM arama.visit_charge WHERE id=e.resource_id AND workspace_id=e.workspace_id AND revision>=e.resource_revision;
 WHEN 'finance.movement.recorded' THEN PERFORM 1 FROM arama.money_movement WHERE id=e.resource_id AND workspace_id=e.workspace_id AND e.resource_revision=1;
 WHEN 'finance.cash.closed' THEN PERFORM 1 FROM arama.cash_day WHERE id=e.resource_id AND workspace_id=e.workspace_id AND state='closed' AND revision=e.resource_revision;
 ELSE RETURN false;
 END CASE;
 RETURN FOUND;
END $$;
CREATE FUNCTION b610_worker_execute(worker_key uuid,job_key uuid,token_key uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog AS $$
DECLARE j arama.outbox_job;e arama.domain_event;ok boolean;next_state text;failure text;
BEGIN
 IF worker_key IS NULL OR job_key IS NULL OR token_key IS NULL THEN RETURN 'stale';END IF;
 SELECT * INTO j FROM arama.outbox_job WHERE id=job_key AND state='leased' AND lease_owner=worker_key::text AND lease_token=token_key AND lease_until>statement_timestamp()
 AND consumer IN ('notification-v1','followup-v1','finance-sync-v1') FOR UPDATE;
 IF j.id IS NULL THEN RETURN 'stale';END IF;
 -- Recheck clock after any lock wait. Fencing token changes on every reclaim.
 IF j.lease_until<=clock_timestamp() THEN RETURN 'stale';END IF;
 SELECT * INTO e FROM arama.domain_event WHERE id=j.event_id;
 BEGIN
   ok=CASE j.consumer WHEN 'notification-v1' THEN arama.b610_notify(e)
      WHEN 'followup-v1' THEN arama.b610_followup(e) WHEN 'finance-sync-v1' THEN arama.b610_finance_refresh(e) ELSE false END;
   next_state=CASE WHEN ok THEN 'done' ELSE 'dead' END;
   IF NOT COALESCE(ok,false) THEN failure='unsupported_source';END IF;
 EXCEPTION WHEN OTHERS THEN
   -- Subtransaction rolls back any partially written derived effects. Never persist SQLERRM or payload.
   next_state=CASE WHEN j.attempts>=5 THEN 'dead' ELSE 'ready' END;
   failure='consumer_failed';
 END;
 UPDATE arama.outbox_job SET state=next_state,lease_owner=NULL,lease_until=NULL,lease_token=NULL,safe_error_code=failure,
   available_at=CASE WHEN next_state='ready' THEN clock_timestamp()+make_interval(secs=>LEAST(300,5*(1 << (j.attempts-1)))) ELSE available_at END
 WHERE id=j.id;
 RETURN CASE WHEN next_state='ready' THEN 'retry' ELSE next_state END;
END $$;

-- P0 sync is a safe refresh hint, never a tenant-global event cursor or a cache authorization.
CREATE FUNCTION b610_sync_allowed(a uuid,c arama.actor_context,projection text) RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE act text;si uuid;
BEGIN
 IF c.workspace_id IS NULL OR NOT EXISTS(SELECT 1 FROM arama.workspace WHERE id=c.workspace_id AND state='active') THEN RETURN false;END IF;
 act=CASE projection WHEN 'workspace' THEN 'workspace.read' WHEN 'records' THEN 'patient.record.search'
 WHEN 'agenda' THEN 'schedule.agenda.read' WHEN 'booking_requests' THEN 'booking_request.read'
 WHEN 'catalog' THEN 'service.read' WHEN 'plans' THEN 'plan.published.read'
 WHEN 'outcomes' THEN 'occurrence.outcome.read' WHEN 'notes' THEN 'clinical.note.read'
 WHEN 'conversations' THEN 'conversation.read' WHEN 'reminders' THEN 'reminder.manage'
 WHEN 'followups' THEN 'followup.task.manage' WHEN 'notifications' THEN 'workspace.read'
 WHEN 'finance.charges' THEN 'finance.charge.read' WHEN 'finance.cash' THEN 'finance.cash.summary' WHEN 'finance.receipts' THEN 'finance.receipt.read' ELSE NULL END;
 IF act IS NULL THEN RETURN false;END IF;
 IF c.role IN ('P','G') THEN
   IF projection IN ('workspace','records','notifications') THEN
     -- Identity scope is checked by the ordinary records RPC; no payload is returned here.
     RETURN arama.b603_record_allowed(a,c.id,c.record_id,'patient.identity.read')
       AND EXISTS(SELECT 1 FROM arama.patient_record r JOIN arama.patient_subject ps ON ps.id=r.subject_id
         JOIN arama.account ac ON ac.id=a JOIN arama.person pe ON pe.id=ac.person_id JOIN arama.patient_site_access sa ON sa.record_id=r.id
         JOIN arama.site s ON s.id=sa.site_id AND s.workspace_id=r.workspace_id AND s.state='active'
         WHERE r.id=c.record_id AND r.workspace_id=c.workspace_id AND r.state='active' AND pe.identity_state='verified' AND ac.state='active'
         AND (c.role='G' OR (ps.identity_state='verified' AND ps.person_id=ac.person_id))
         AND (c.site_id IS NULL OR c.site_id=s.id) AND sa.revoked_at IS NULL AND sa.valid_from<=statement_timestamp() AND (sa.valid_until IS NULL OR sa.valid_until>statement_timestamp()));
   END IF;
   IF projection NOT IN ('agenda','booking_requests','plans','outcomes','notes','conversations','reminders') THEN RETURN false;END IF;
   RETURN arama.b605_patient_allowed(a,c.id,c.record_id,act);
 END IF;
 IF projection LIKE 'finance.%' THEN
   FOR si IN SELECT id FROM arama.site WHERE workspace_id=c.workspace_id AND state='active' AND (c.site_id IS NULL OR id=c.site_id) LOOP
     IF arama.b609_allowed(a,c.id,c.workspace_id,si,act) THEN RETURN true;END IF;
   END LOOP;
   RETURN false;
 END IF;
 IF projection IN ('plans','outcomes','notes','conversations','followups') AND c.role<>'T' THEN RETURN false;END IF;
 RETURN arama.b603_staff(a,c.id,act,c.workspace_id,c.site_id,ARRAY['T','R','M','F']);
END $$;

-- Operation lookup is deliberately allowlisted by exact result type and current entitlement.
-- A stored idempotency record itself never confers access.
CREATE FUNCTION b610_operation_allowed(a uuid,c arama.actor_context,o arama.operation_record) RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE k text:=o.command_kind;target uuid:=o.result_resource_id;si uuid;w uuid;case_key uuid;act text;
 ap arama.appointment;br arama.booking_request;ch arama.visit_charge;cv arama.conversation;m arama.message;r arama.reminder;f arama.followup_task;n arama.notification;quote arama.price_quote;pp uuid;
BEGIN
 IF target IS NULL OR c.workspace_id IS NULL OR o.account_id<>a OR o.context_key<>c.id::text THEN RETURN false;END IF;
 IF k IN ('finPayment','finRefund','finCorrection') THEN
   SELECT rr.workspace_id,rr.site_id INTO w,si FROM arama.receipt rr JOIN arama.money_movement mm ON mm.id=rr.movement_id WHERE rr.id=target AND mm.operation_record_id=o.id;
   act=CASE k WHEN 'finPayment' THEN 'finance.movement.receive' WHEN 'finRefund' THEN 'finance.movement.refund' ELSE 'finance.movement.correct' END;
   RETURN w=c.workspace_id AND arama.b609_allowed(a,c.id,w,si,act);
 ELSIF k='finQuote' THEN
   SELECT * INTO quote FROM arama.price_quote WHERE id=target AND actor_account_id=a AND actor_context_id=c.id AND workspace_id=c.workspace_id;
   RETURN quote.id IS NOT NULL AND arama.b609_allowed(a,c.id,quote.workspace_id,quote.site_id,'finance.price.preview');
 ELSIF k IN ('finPriceCreate','finChargeAdjust','finCashClose') THEN
   IF k='finPriceCreate' THEN SELECT workspace_id,site_id INTO w,si FROM arama.price_rule_version WHERE id=target;act='finance.price.manage';
   ELSIF k='finChargeAdjust' THEN SELECT workspace_id,site_id INTO w,si FROM arama.visit_charge WHERE id=target;act='finance.charge.adjust';
   ELSE SELECT workspace_id,site_id INTO w,si FROM arama.cash_day WHERE id=target;act='finance.cash.close';END IF;
   RETURN w=c.workspace_id AND arama.b609_allowed(a,c.id,w,si,act);
 ELSIF k IN ('schBook','schConfirm','schCancel','schReschedule','schArrival','schClinicalStart','schClinicalComplete') THEN
   SELECT * INTO ap FROM arama.appointment WHERE id=target AND workspace_id=c.workspace_id;
   act=CASE k WHEN 'schBook' THEN 'appointment.create' WHEN 'schConfirm' THEN 'appointment.confirm' WHEN 'schCancel' THEN 'appointment.cancel_scope'
    WHEN 'schReschedule' THEN 'appointment.reschedule_scope' WHEN 'schArrival' THEN 'appointment.arrival.record'
    WHEN 'schClinicalStart' THEN 'appointment.clinical.start' ELSE 'appointment.clinical.complete' END;
   RETURN ap.id IS NOT NULL AND arama.b608_appointment_allowed(a,c.id,ap,act);
 ELSIF k IN ('schRequestCreate','schRequestDecide','schRequestWithdraw','schExpireRequest') THEN
   SELECT * INTO br FROM arama.booking_request WHERE id=target AND workspace_id=c.workspace_id;
   IF br.id IS NULL OR (c.role IN ('P','G') AND (br.initiator_id<>a OR br.initiator_context_id<>c.id)) THEN RETURN false;END IF;
   SELECT practitioner_id INTO pp FROM arama.appointment WHERE id=br.appointment_id;
   act=CASE k WHEN 'schRequestCreate' THEN 'booking_request.create' WHEN 'schRequestWithdraw' THEN 'booking_request.withdraw' ELSE 'booking_request.decide' END;
   RETURN arama.b605_request_authority(a,c.id,br.record_id,br.site_id,'booking_request.read',pp) AND arama.b605_request_authority(a,c.id,br.record_id,br.site_id,act,pp);
 ELSIF k='schExpireDue' THEN
   RETURN arama.b603_staff(a,c.id,'booking_request.decide',c.workspace_id,target,ARRAY['T','R','M']);
 ELSIF k IN ('schShiftCreate','schShiftUpdate') THEN
   SELECT workspace_id,site_id,practitioner_id INTO w,si,pp FROM arama.shift_rule WHERE id=target;
   RETURN w=c.workspace_id AND arama.b603_staff(a,c.id,'schedule.shift.change',w,si,ARRAY['T','R','M']) AND (c.role<>'T' OR EXISTS(SELECT 1 FROM arama.practitioner_profile p JOIN arama.account ac ON ac.person_id=p.person_id WHERE p.id=pp AND ac.id=a));
 ELSIF k IN ('schExceptionCreate','schExceptionUpdate','schExceptionRevoke') THEN
   SELECT workspace_id,site_id,practitioner_id INTO w,si,pp FROM arama.availability_exception WHERE id=target;
   RETURN w=c.workspace_id AND arama.b603_staff(a,c.id,'schedule.shift.change',w,si,ARRAY['T','R','M']) AND (c.role<>'T' OR EXISTS(SELECT 1 FROM arama.practitioner_profile p JOIN arama.account ac ON ac.person_id=p.person_id WHERE p.id=pp AND ac.id=a));
 ELSIF k IN ('schBlockCreate','schBlockUpdate','schBlockRevoke') THEN
   RETURN c.role='T' AND arama.b603_staff(a,c.id,'schedule.private_block.manage',c.workspace_id,NULL,ARRAY['T'])
   AND EXISTS(SELECT 1 FROM arama.private_block b JOIN arama.practitioner_profile p ON p.id=b.practitioner_id JOIN arama.account ac ON ac.person_id=p.person_id JOIN arama.workspace ws ON ws.id=c.workspace_id AND ws.kind='private_practice' AND ws.owner_account_id=a WHERE b.id=target AND ac.id=a);
 ELSIF k IN ('carePlanCreate','carePlanPatch','carePlanDiscard','carePlanPublish','carePlanRenew','carePlanEnd') THEN
   SELECT case_id INTO case_key FROM arama.treatment_plan WHERE id=target AND workspace_id=c.workspace_id AND owner_id=a;
   act=CASE WHEN k IN ('carePlanPublish','carePlanRenew','carePlanEnd') THEN 'plan.publish_renew_end' ELSE 'plan.draft.write' END;
   RETURN case_key IS NOT NULL AND arama.b607_case_allowed(a,c.id,case_key,act);
 ELSIF k IN ('careOutcomeReport','careOutcomeAmend') THEN
   SELECT tp.case_id INTO case_key FROM arama.outcome_record z JOIN arama.exercise_occurrence eo ON eo.id=z.occurrence_id JOIN arama.plan_revision pr ON pr.id=eo.plan_revision_id JOIN arama.treatment_plan tp ON tp.id=pr.plan_id
   WHERE z.id=target AND z.workspace_id=c.workspace_id AND EXISTS(SELECT 1 FROM arama.outcome_event ev WHERE ev.outcome_id=z.id AND ev.version=o.result_revision AND ev.actor_account_id=a AND ev.actor_context_id=c.id);
   RETURN case_key IS NOT NULL AND arama.b607_case_allowed(a,c.id,case_key,CASE WHEN k='careOutcomeReport' THEN 'occurrence.outcome.report' ELSE 'occurrence.outcome.amend' END);
 ELSIF k IN ('careNoteCreate','careNoteRevise') THEN
   SELECT case_id INTO case_key FROM arama.clinical_note WHERE id=target AND workspace_id=c.workspace_id AND author_id=a;
   RETURN case_key IS NOT NULL AND arama.b607_case_allowed(a,c.id,case_key,'clinical.note.write') AND arama.b607_case_allowed(a,c.id,case_key,'clinical.note.read');
 ELSIF k IN ('careGoalCreate','careGoalUpdate','careGoalAssess') THEN
   SELECT case_id INTO case_key FROM arama.clinical_goal WHERE id=target AND workspace_id=c.workspace_id;
   RETURN case_key IS NOT NULL AND arama.b607_case_allowed(a,c.id,case_key,'clinical.goal.manage');
 ELSIF k IN ('careExerciseCreate','careExerciseVersion','careExerciseFavorite') THEN
   RETURN c.role='T' AND arama.b603_staff(a,c.id,'exercise.catalog.read',c.workspace_id,c.site_id,ARRAY['T'])
     AND arama.b603_staff(a,c.id,CASE WHEN k='careExerciseFavorite' THEN 'exercise.favorite.manage' ELSE 'exercise.personal.write' END,c.workspace_id,c.site_id,ARRAY['T'])
     AND EXISTS(SELECT 1 FROM arama.exercise_definition d JOIN arama.exercise_version v ON v.exercise_id=d.id WHERE d.id=target AND d.state='active' AND arama.b607_exercise_allowed(a,c.id,v.id));
 ELSIF k='comConversationCreate' THEN
   RETURN arama.b608_conv_allowed(a,c.id,target,'conversation.send');
 ELSIF k IN ('comMessageSend','comMessageRead') THEN
   SELECT * INTO m FROM arama.message WHERE id=target AND workspace_id=c.workspace_id;
   RETURN m.id IS NOT NULL AND arama.b608_conv_allowed(a,c.id,m.conversation_id,CASE WHEN k='comMessageSend' THEN 'conversation.send' ELSE 'message.read_mark' END);
 ELSIF k IN ('comReminderCreate','comReminderUpdate') THEN
   SELECT * INTO r FROM arama.reminder WHERE id=target AND workspace_id=c.workspace_id;
   RETURN r.id IS NOT NULL AND arama.b608_reminder_scope(a,c.id,r);
 ELSIF k IN ('comFollowupCreate','comFollowupUpdate') THEN
   SELECT * INTO f FROM arama.followup_task WHERE id=target AND workspace_id=c.workspace_id;
   RETURN arama.b608_followup_allowed(a,c.id,f);
 ELSIF k='comNotificationRead' THEN
   SELECT * INTO n FROM arama.notification WHERE id=target;
   RETURN arama.b608_notification_allowed(n,a,c.id);
 ELSIF k='comPreferenceUpdate' THEN
   RETURN arama.b610_sync_allowed(a,c,'notifications') AND EXISTS(SELECT 1 FROM arama.notification_preference WHERE id=target AND account_id=a);
 ELSIF k IN ('createRecord','updateRecord','linkSite') THEN
   RETURN arama.b603_record_allowed(a,c.id,target,'patient.identity.read') AND (CASE WHEN k='createRecord' THEN arama.b603_record_allowed(a,c.id,target,'patient.record.create') WHEN k='updateRecord' THEN arama.b603_record_allowed(a,c.id,target,'patient.record.update') ELSE arama.b603_record_allowed(a,c.id,target,'patient.site.link') END);
 ELSIF k='createCase' THEN
   SELECT record_id INTO case_key FROM arama.care_case WHERE id=target AND workspace_id=c.workspace_id;
   RETURN case_key IS NOT NULL AND arama.b603_record_allowed(a,c.id,case_key,'care.case.create');
 END IF;
 RETURN false;
END $$;
CREATE FUNCTION b610_dispatch(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session;c arama.actor_context;o arama.operation_record;
BEGIN
 IF op NOT LIKE 'ops%' THEN RETURN arama.b609_dispatch(op,access_hash,context_key,body,correlation);END IF;
 sess=arama.b603_authenticated(access_hash);IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401);END IF;
 SELECT * INTO c FROM arama.actor_context WHERE id=context_key AND account_id=sess.account_id AND revoked_at IS NULL FOR SHARE;
 IF c.id IS NULL THEN RETURN jsonb_build_object('error',404);END IF;
 IF op='opsSync' THEN
   IF NOT COALESCE(arama.b610_sync_allowed(sess.account_id,c,body->>'projectionKey'),false) THEN RETURN jsonb_build_object('error',404);END IF;
   RETURN jsonb_build_object('contextId',c.id,'refreshRequired',true);
 ELSIF op='opsHealth' THEN
   IF c.role<>'O' THEN RETURN jsonb_build_object('error',404);END IF;
   RETURN jsonb_build_object('state',CASE WHEN EXISTS(SELECT 1 FROM arama.outbox_job WHERE state='dead' OR (state='leased' AND lease_until<=statement_timestamp()) OR (state='ready' AND available_at<statement_timestamp()-interval '5 minutes')) THEN 'degraded' ELSE 'ok' END);
 ELSIF op='opsById' THEN
   SELECT x.* INTO o FROM arama.operation_record x WHERE x.id=(body->>'id')::uuid AND x.account_id=sess.account_id AND x.context_key=c.id::text AND x.state='committed';
 ELSIF op='opsByKey' THEN
   SELECT x.* INTO o FROM arama.operation_record x WHERE x.client_key=(body->>'id')::uuid AND x.command_kind=body->>'commandKind' AND x.account_id=sess.account_id AND x.context_key=c.id::text AND x.state='committed';
 ELSE RETURN jsonb_build_object('error',404);END IF;
 IF o.id IS NULL OR NOT COALESCE(arama.b610_operation_allowed(sess.account_id,c,o),false) THEN RETURN jsonb_build_object('error',404);END IF;
 RETURN jsonb_strip_nulls(jsonb_build_object('operationId',o.id,'state','committed','resourceId',o.result_resource_id,'revision',CASE WHEN o.result_revision>0 AND o.command_kind<>'schExpireDue' THEN o.result_revision::text END));
END $$;
GRANT EXECUTE ON FUNCTION b610_dispatch(text,bytea,uuid,jsonb,uuid) TO arama_api_tenant;
GRANT EXECUTE ON FUNCTION b610_worker_claim(uuid,integer),b610_worker_execute(uuid,uuid,uuid),b610_worker_expire(integer) TO arama_worker;
DO $$ DECLARE f record;BEGIN
 FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='arama' AND p.proname LIKE 'b610_%' LOOP
   EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',f.sig);
   EXECUTE format('ALTER FUNCTION %s OWNER TO arama_iam_owner',f.sig);
 END LOOP;
END $$;
SET LOCAL ROLE arama_iam_owner;
CREATE OR REPLACE FUNCTION arama.b608_notification_allowed(n arama.notification,a uuid,c uuid) RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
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
   SELECT * INTO r FROM arama.reminder WHERE id=e.resource_id AND revision=e.resource_revision+1 AND state='delivered';
   RETURN r.id IS NOT NULL AND arama.b608_reminder_scope(a,c,r) AND arama.b610_reminder_source(r,false);
 ELSE RETURN false;
 END CASE;
END $$;
REVOKE EXECUTE ON FUNCTION arama.b609_dispatch(text,bytea,uuid,jsonb,uuid) FROM arama_api_tenant;
SET LOCAL ROLE arama_migration_owner;
REVOKE CREATE ON SCHEMA arama FROM arama_iam_owner;
INSERT INTO arama_meta.schema_health(stage) VALUES('B06-06b');
