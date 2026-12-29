-- B06-05a: synthetic CARE. No real clinical content or automated assessment.
SET LOCAL search_path=arama,pg_catalog;
GRANT CREATE ON SCHEMA arama TO arama_iam_owner;
-- Preserve the published revision and occurrence snapshot. Cutoffs are separate
-- append-only provenance; a new effective date never rewrites historical rows.
CREATE TABLE plan_cutoff (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), created_at timestamptz NOT NULL DEFAULT now(),
 workspace_id uuid NOT NULL, plan_revision_id uuid NOT NULL, effective_from date NOT NULL,
 actor_account_id uuid NOT NULL REFERENCES account(id), actor_context_id uuid NOT NULL REFERENCES actor_context(id),
 reason text NOT NULL, FOREIGN KEY(workspace_id,plan_revision_id) REFERENCES plan_revision(workspace_id,id)
);
ALTER TABLE plan_cutoff ENABLE ROW LEVEL SECURITY;
ALTER TABLE plan_cutoff FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON plan_cutoff TO arama_migration_owner USING(true) WITH CHECK(true);
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON plan_cutoff FOR EACH ROW EXECUTE FUNCTION reject_history_mutation();
CREATE FUNCTION b607_guard_occurrence() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Occurrence history immutable';END IF;
 IF (to_jsonb(OLD)-'state'-'revision') IS DISTINCT FROM (to_jsonb(NEW)-'state'-'revision')
    OR OLD.state<>'eligible' OR NEW.state<>'superseded' OR NEW.revision<>OLD.revision+1
 THEN RAISE EXCEPTION USING ERRCODE='23514',MESSAGE='Occurrence history immutable';END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER care_occurrence_immutable BEFORE UPDATE OR DELETE ON exercise_occurrence FOR EACH ROW EXECUTE FUNCTION b607_guard_occurrence();
REVOKE ALL ON FUNCTION b607_guard_occurrence() FROM PUBLIC;
CREATE INDEX care_cutoff_revision ON plan_cutoff(plan_revision_id,effective_from);
ALTER TABLE clinical_share_grant ADD COLUMN revoked_reason text;
CREATE UNIQUE INDEX care_one_draft ON plan_revision(plan_id) WHERE state='draft';
CREATE INDEX care_plan_case ON treatment_plan(workspace_id,case_id,id);
CREATE INDEX care_occurrence_date ON exercise_occurrence(plan_revision_id,scheduled_date,id);
CREATE INDEX care_goal_case ON clinical_goal(workspace_id,case_id,id);
CREATE INDEX care_note_case ON clinical_note(workspace_id,case_id,id);
CREATE INDEX care_share_case ON clinical_share_grant(workspace_id,case_id,id);
DO $$ DECLARE t text;BEGIN
 FOREACH t IN ARRAY ARRAY['clinical_goal','goal_assessment','clinical_note','note_revision','exercise_definition','exercise_version','exercise_favorite','treatment_plan','plan_revision','prescription_item','exercise_occurrence','outcome_record','outcome_event','clinical_share_grant','plan_cutoff'] LOOP
  EXECUTE format('GRANT SELECT,INSERT ON arama.%I TO arama_iam_owner',t);
  EXECUTE format('CREATE POLICY care_select ON arama.%I FOR SELECT TO arama_iam_owner USING(true)',t);
  EXECUTE format('CREATE POLICY care_insert ON arama.%I FOR INSERT TO arama_iam_owner WITH CHECK(true)',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['clinical_goal','clinical_note','exercise_definition','treatment_plan','plan_revision','exercise_occurrence','outcome_record','clinical_share_grant'] LOOP
  EXECUTE format('CREATE POLICY care_update ON arama.%I FOR UPDATE TO arama_iam_owner USING(true) WITH CHECK(true)',t);
 END LOOP;
 FOREACH t IN ARRAY ARRAY['exercise_favorite','prescription_item'] LOOP
  EXECUTE format('GRANT DELETE ON arama.%I TO arama_iam_owner',t);
  EXECUTE format('CREATE POLICY care_delete ON arama.%I FOR DELETE TO arama_iam_owner USING(true)',t);
 END LOOP;
END $$;
GRANT UPDATE(state,revision) ON clinical_goal TO arama_iam_owner;
GRANT UPDATE(current_version,revision) ON clinical_note TO arama_iam_owner;
GRANT UPDATE(revision) ON exercise_definition TO arama_iam_owner;
GRANT UPDATE(title,state,revision) ON treatment_plan TO arama_iam_owner;
GRANT UPDATE(title_snapshot,effective_from,effective_to,timezone,state,published_at,revision) ON plan_revision TO arama_iam_owner;
GRANT UPDATE(state,revision) ON exercise_occurrence TO arama_iam_owner;
GRANT UPDATE(revision) ON outcome_record TO arama_iam_owner;
GRANT UPDATE(revoked_at,revoked_reason) ON clinical_share_grant TO arama_iam_owner;

-- No widening of clinic staff or existing P/G grants. Only independent
-- verified workspace owners get the baseline clinical actions for their own case.
CREATE FUNCTION b607_t_actions() RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT ARRAY['clinical.goal.manage','clinical.note.write','clinical.note.read','clinical.share.manage','exercise.catalog.read','exercise.personal.write','exercise.favorite.manage','plan.draft.write','plan.publish_renew_end','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read']
$$;
INSERT INTO permission_grant(workspace_id,membership_id,action_id,grantor_account_id)
SELECT w.id,m.id,act,w.owner_account_id FROM workspace w JOIN membership m ON m.workspace_id=w.id AND m.account_id=w.owner_account_id
CROSS JOIN LATERAL unnest(b607_t_actions()) a(act)
WHERE w.kind='private_practice' AND w.state='active' AND m.state='active'
 AND EXISTS(SELECT 1 FROM actor_context c WHERE c.membership_id=m.id AND c.revoked_at IS NULL AND c.role='T')
 AND NOT EXISTS(SELECT 1 FROM permission_grant g WHERE g.membership_id=m.id AND g.action_id=act);

-- Clinical data retains a case-specific relationship, never membership alone.
CREATE FUNCTION b607_case_allowed(a uuid,c uuid,case_key uuid,act text) RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE ctx arama.actor_context;cc arama.care_case;rec arama.patient_record;si uuid;
BEGIN
 SELECT * INTO ctx FROM arama.actor_context WHERE id=c AND account_id=a AND revoked_at IS NULL FOR SHARE;
 SELECT * INTO cc FROM arama.care_case WHERE id=case_key AND workspace_id=ctx.workspace_id AND state='active' FOR SHARE;
 SELECT * INTO rec FROM arama.patient_record WHERE id=cc.record_id AND workspace_id=ctx.workspace_id AND state='active' FOR SHARE;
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
CREATE FUNCTION b607_dose_ok(d jsonb) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
DECLARE k text;v jsonb;
BEGIN
 IF jsonb_typeof(d) IS DISTINCT FROM 'object' OR d='{}' THEN RETURN false;END IF;
 FOR k,v IN SELECT key,value FROM jsonb_each(d) LOOP
   IF k NOT IN ('repetitions','sets','durationSeconds') OR jsonb_typeof(v)<>'number' OR v::text!~'^[1-9][0-9]{0,5}$' THEN RETURN false;END IF;
   IF (v::text)::int>(CASE WHEN k='durationSeconds' THEN 86400 WHEN k='sets' THEN 100 ELSE 1000 END) THEN RETURN false;END IF;
 END LOOP;
 RETURN true;
END $$;
CREATE FUNCTION b607_exercise_allowed(a uuid,c uuid,v uuid) RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE ctx arama.actor_context;
BEGIN
 SELECT * INTO ctx FROM arama.actor_context WHERE id=c AND account_id=a AND role='T' AND revoked_at IS NULL;
 IF ctx.id IS NULL OR NOT arama.b603_staff(a,c,'exercise.catalog.read',ctx.workspace_id,ctx.site_id,ARRAY['T']) THEN RETURN false;END IF;
 PERFORM 1 FROM arama.exercise_definition d JOIN arama.exercise_version e ON e.exercise_id=d.id WHERE e.id=v AND d.state='active'
 AND (d.namespace='clinician' AND d.owner_id=a AND e.approval_state IN ('private','approved') OR d.namespace='system' AND e.approval_state='approved' OR d.namespace='workspace' AND d.workspace_id=ctx.workspace_id AND e.approval_state='approved')
 LIMIT 1 FOR SHARE OF d;
 RETURN FOUND;
END $$;
CREATE FUNCTION b607_exercise_view(v arama.exercise_version,d arama.exercise_definition,show_revision boolean DEFAULT false) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_strip_nulls(jsonb_build_object('id',d.id,'versionId',v.id,'title',v.title,'instructions',v.instructions,'category',d.category,'difficulty',v.difficulty,'defaultDose',v.default_dose,'revision',CASE WHEN show_revision THEN d.revision::text ELSE NULL END))
$$;
CREATE FUNCTION b607_exercises(op text,a uuid,c uuid,body jsonb,correlation uuid) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE ctx arama.actor_context;d arama.exercise_definition;v arama.exercise_version;claim arama.operation_record;target uuid;items jsonb;lim int;cursor_key uuid;age int;mn int;mx int;ver int;favorite boolean;
BEGIN
 SELECT * INTO ctx FROM arama.actor_context WHERE id=c AND account_id=a AND role='T' AND revoked_at IS NULL FOR SHARE;
 IF ctx.id IS NULL OR NOT arama.b603_staff(a,c,'exercise.catalog.read',ctx.workspace_id,ctx.site_id,ARRAY['T']) THEN RETURN jsonb_build_object('error',404);END IF;
 target=(body->>'id')::uuid;cursor_key=(body->>'cursor')::uuid;lim=LEAST(100,GREATEST(1,COALESCE((body->>'limit')::int,30)));age=(body->>'ageMonths')::int;
 IF op='careExerciseList' THEN
   SELECT COALESCE(jsonb_agg(item ORDER BY id),'[]') INTO items FROM (
     SELECT ex.id,arama.b607_exercise_view(ev,ex,true)||jsonb_build_object('favorite',EXISTS(SELECT 1 FROM arama.exercise_favorite fav WHERE fav.account_id=a AND fav.exercise_id=ex.id)) item FROM arama.exercise_definition ex
     JOIN LATERAL(SELECT e.* FROM arama.exercise_version e WHERE e.exercise_id=ex.id AND ((ex.namespace='clinician' AND ex.owner_id=a AND e.approval_state IN ('private','approved')) OR (ex.namespace='system' AND e.approval_state='approved') OR (ex.namespace='workspace' AND ex.workspace_id=ctx.workspace_id AND e.approval_state='approved')) ORDER BY e.version DESC LIMIT 1) ev ON true
     WHERE ex.state='active' AND (cursor_key IS NULL OR ex.id>cursor_key) AND (NOT body?'q' OR strpos(lower(ev.title),lower(body->>'q'))>0) AND (NOT body?'category' OR ex.category=body->>'category') AND (age IS NULL OR (ev.age_min_months IS NULL OR age>=ev.age_min_months) AND (ev.age_max_months IS NULL OR age<=ev.age_max_months))
     ORDER BY ex.id LIMIT lim+1) q;
   RETURN arama.b603_page(items,lim);
 END IF;
 IF op='careExerciseFavorite' THEN
   SELECT * INTO d FROM arama.exercise_definition WHERE id=target AND state='active';
   SELECT * INTO v FROM arama.exercise_version e WHERE e.exercise_id=d.id AND arama.b607_exercise_allowed(a,c,e.id) ORDER BY e.version DESC LIMIT 1;
   IF v.id IS NULL OR NOT arama.b603_staff(a,c,'exercise.favorite.manage',ctx.workspace_id,ctx.site_id,ARRAY['T']) THEN RETURN jsonb_build_object('error',404);END IF;
   favorite=(body->>'favorite')::boolean;
   claim=arama.b603_claim(a,c::text,op,body);
   PERFORM pg_advisory_xact_lock(hashtextextended(a::text||target::text,607));
   IF claim.state='committed' THEN
     IF favorite IS DISTINCT FROM EXISTS(SELECT 1 FROM arama.exercise_favorite f WHERE f.account_id=a AND f.exercise_id=target) THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
   ELSE
     IF favorite THEN INSERT INTO arama.exercise_favorite(account_id,exercise_id) VALUES(a,target) ON CONFLICT(account_id,exercise_id) DO NOTHING;
     ELSE DELETE FROM arama.exercise_favorite WHERE account_id=a AND exercise_id=target;END IF;
     PERFORM arama.b603_commit(claim.id,d.id,NULL);PERFORM arama.b603_audit(a,c,ctx.workspace_id,'exercise.favorite.manage',d.id,correlation);
   END IF;
   RETURN jsonb_build_object('ok',true);
 END IF;
 IF NOT arama.b603_staff(a,c,'exercise.personal.write',ctx.workspace_id,ctx.site_id,ARRAY['T']) THEN RETURN jsonb_build_object('error',404);END IF;
 IF NOT arama.b607_dose_ok(body->'dose') THEN RETURN jsonb_build_object('error',422);END IF;
 mn=(body->>'ageMinMonths')::int;mx=(body->>'ageMaxMonths')::int;
 IF mn<0 OR mx<0 OR (mx IS NOT NULL AND mn IS NOT NULL AND mx<mn) THEN RETURN jsonb_build_object('error',422);END IF;
 IF op='careExerciseVersion' THEN
   SELECT * INTO d FROM arama.exercise_definition WHERE id=target AND namespace='clinician' AND owner_id=a AND state='active' FOR UPDATE;
   IF d.id IS NULL THEN RETURN jsonb_build_object('error',404);END IF;
 END IF;
 claim=arama.b603_claim(a,c::text,op,body);
 IF claim.state='committed' THEN
   SELECT * INTO d FROM arama.exercise_definition WHERE id=claim.result_resource_id AND namespace='clinician' AND owner_id=a;
   IF d.id IS NULL OR d.revision<>claim.result_revision THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
   SELECT * INTO v FROM arama.exercise_version WHERE exercise_id=d.id ORDER BY version DESC LIMIT 1;
   RETURN arama.b607_exercise_view(v,d,true);
 END IF;
 IF op='careExerciseCreate' THEN
   INSERT INTO arama.exercise_definition(namespace,owner_id,category,state) VALUES('clinician',a,body->>'category','active') RETURNING * INTO d;ver=1;
 ELSE
   IF d.revision::text IS DISTINCT FROM body->>'revision' THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale';END IF;
   SELECT * INTO v FROM arama.exercise_version WHERE exercise_id=d.id ORDER BY version DESC LIMIT 1;
   ver=v.version+1;mn=v.age_min_months;mx=v.age_max_months;
   UPDATE arama.exercise_definition SET revision=revision+1 WHERE id=d.id RETURNING * INTO d;
 END IF;
 INSERT INTO arama.exercise_version(exercise_id,version,title,instructions,difficulty,age_min_months,age_max_months,default_dose,approval_state)
 VALUES(d.id,ver,body->>'title',body->>'instructions',body->>'difficulty',mn,mx,body->'dose','private') RETURNING * INTO v;
 PERFORM arama.b603_commit(claim.id,d.id,d.revision);PERFORM arama.b603_audit(a,c,ctx.workspace_id,'exercise.personal.write',d.id,correlation);
 RETURN arama.b607_exercise_view(v,d,true);
END $$;

CREATE FUNCTION b607_goal_view(g arama.clinical_goal) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_strip_nulls(jsonb_build_object('id',g.id,'title',g.title,'target',g.target,'state',g.state,'revision',g.revision::text,'stage',(SELECT stage FROM arama.goal_assessment ga WHERE ga.goal_id=g.id ORDER BY assessed_at DESC,created_at DESC,id DESC LIMIT 1)))
$$;
CREATE FUNCTION b607_goals(op text,a uuid,c uuid,body jsonb,correlation uuid) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE cc arama.care_case;g arama.clinical_goal;claim arama.operation_record;target_key uuid;lim int;cursor_key uuid;items jsonb;assessed timestamptz;next_state text;
BEGIN
 target_key=(body->>'id')::uuid;
 IF op IN ('careGoalList','careGoalCreate') THEN SELECT * INTO cc FROM arama.care_case WHERE id=target_key;
 ELSE SELECT * INTO g FROM arama.clinical_goal WHERE id=target_key;SELECT * INTO cc FROM arama.care_case WHERE id=g.case_id;END IF;
 IF cc.id IS NULL OR NOT arama.b607_case_allowed(a,c,cc.id,'clinical.goal.manage') THEN RETURN jsonb_build_object('error',404);END IF;
 IF op='careGoalList' THEN
   lim=LEAST(100,GREATEST(1,COALESCE((body->>'limit')::int,30)));cursor_key=(body->>'cursor')::uuid;
   SELECT COALESCE(jsonb_agg(item ORDER BY id),'[]') INTO items FROM (SELECT x.id,arama.b607_goal_view(x) item FROM arama.clinical_goal x WHERE x.case_id=cc.id AND (cursor_key IS NULL OR x.id>cursor_key) ORDER BY x.id LIMIT lim+1) q;
   RETURN arama.b603_page(items,lim);
 END IF;
 claim=arama.b603_claim(a,c::text,op,body);
 IF op<>'careGoalCreate' THEN SELECT * INTO g FROM arama.clinical_goal WHERE id=target_key FOR UPDATE;END IF;
 IF claim.state='committed' THEN
   SELECT * INTO g FROM arama.clinical_goal WHERE id=claim.result_resource_id AND case_id=cc.id;
   IF g.id IS NULL OR g.revision<>claim.result_revision THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;RETURN arama.b607_goal_view(g);
 END IF;
 IF op='careGoalCreate' THEN
   INSERT INTO arama.clinical_goal(workspace_id,case_id,actor_account_id,title,target,state) VALUES(cc.workspace_id,cc.id,a,body->>'title',body->>'target','active') RETURNING * INTO g;
 ELSE
   IF g.revision::text IS DISTINCT FROM body->>'revision' THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale';END IF;
   IF g.state<>'active' THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
   IF op='careGoalAssess' THEN
     assessed=(body->>'assessedAt')::timestamptz;
     IF assessed IS NULL OR assessed>statement_timestamp() OR assessed<g.created_at THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid';END IF;
     INSERT INTO arama.goal_assessment(workspace_id,goal_id,actor_account_id,actor_context_id,observation,stage,assessed_at) VALUES(cc.workspace_id,g.id,a,c,body->>'observation',body->>'stage',assessed);next_state=g.state;
   ELSE next_state=body->>'state';IF next_state NOT IN ('active','achieved','ended') THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid';END IF;END IF;
   UPDATE arama.clinical_goal SET state=next_state,revision=revision+1 WHERE id=g.id RETURNING * INTO g;
 END IF;
 PERFORM arama.b603_commit(claim.id,g.id,g.revision);PERFORM arama.b603_audit(a,c,cc.workspace_id,'clinical.goal.manage',g.id,correlation);
 RETURN arama.b607_goal_view(g);
END $$;

SET LOCAL ROLE arama_iam_owner;
CREATE OR REPLACE FUNCTION arama.b604_owner_actions(kind text) RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT ARRAY['schedule.agenda.read','schedule.availability.preview','schedule.shift.read','schedule.shift.change','appointment.create','appointment.cancel_scope','appointment.confirm','appointment.reschedule_scope','booking_request.read','booking_request.decide'] || CASE WHEN kind='private_practice' THEN ARRAY['schedule.private_block.manage','appointment.clinical.start','appointment.clinical.complete','booking_request.create','booking_request.withdraw','clinical.goal.manage','clinical.note.write','clinical.note.read','clinical.share.manage','exercise.catalog.read','exercise.personal.write','exercise.favorite.manage','plan.draft.write','plan.publish_renew_end','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read'] ELSE ARRAY['appointment.arrival.record'] END
$$;
CREATE OR REPLACE FUNCTION arama.b603b_invitable(issuer uuid,ctx uuid,w uuid,sites uuid[],actions text[],staff_role text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE si uuid; act text;
BEGIN
 IF staff_role NOT IN ('T','R') OR cardinality(sites)<1 OR cardinality(sites)>100
    OR NOT ('workspace.read'=ANY(actions)) OR NOT (actions <@ ARRAY['workspace.read','membership.read','patient.identity.read','patient.record.search','patient.record.create','patient.record.update','patient.access.invite','service.read','practitioner.profile.read','care.case.clinical.read','schedule.agenda.read','schedule.availability.preview','schedule.shift.read','schedule.shift.change','appointment.create','appointment.cancel_scope','appointment.confirm','appointment.reschedule_scope','appointment.arrival.record','appointment.clinical.start','appointment.clinical.complete','booking_request.read','booking_request.create','booking_request.decide','booking_request.withdraw','clinical.goal.manage','clinical.note.write','clinical.note.read','clinical.share.manage','exercise.catalog.read','exercise.personal.write','exercise.favorite.manage','plan.draft.write','plan.publish_renew_end','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read'])
    OR (staff_role='R' AND actions&&ARRAY['care.case.clinical.read','appointment.clinical.start','appointment.clinical.complete','clinical.goal.manage','clinical.note.write','clinical.note.read','clinical.share.manage','exercise.catalog.read','exercise.personal.write','exercise.favorite.manage','plan.draft.write','plan.publish_renew_end','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read'])
    OR (staff_role='T' AND actions&&ARRAY['patient.record.search','patient.record.update','appointment.arrival.record'])
 THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT 1 FROM arama.workspace WHERE id=w AND kind='clinic' AND state='active') THEN RETURN false; END IF;
 FOREACH si IN ARRAY sites LOOP
   IF NOT arama.b603_staff(issuer,ctx,'membership.invite',w,si,ARRAY['M']) THEN RETURN false; END IF;
   FOREACH act IN ARRAY actions LOOP
     IF act IN ('appointment.clinical.start','appointment.clinical.complete','booking_request.create','booking_request.withdraw','clinical.goal.manage','clinical.note.write','clinical.note.read','clinical.share.manage','exercise.catalog.read','exercise.personal.write','exercise.favorite.manage','plan.draft.write','plan.publish_renew_end','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read') THEN
       IF NOT arama.b603_staff(issuer,ctx,'membership.grant_revoke',w,si,ARRAY['M']) THEN RETURN false; END IF;
     ELSIF act<>'care.case.clinical.read' AND NOT arama.b603_staff(issuer,ctx,act,w,si,ARRAY['M']) THEN RETURN false; END IF;
   END LOOP;
 END LOOP;
 RETURN true;
END $$;

CREATE OR REPLACE FUNCTION arama.b605_patient_allowed(account_key uuid,context_key uuid,record_key uuid,action_key text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
BEGIN
 IF action_key NOT IN ('schedule.agenda.read','schedule.availability.preview','booking_request.create','booking_request.read','booking_request.withdraw','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read','clinical.note.read') THEN RETURN false; END IF;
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
 SELECT COALESCE(cardinality(actions) BETWEEN 1 AND 12 AND 'patient.identity.read'=ANY(actions) AND actions <@ ARRAY['patient.identity.read','schedule.agenda.read','schedule.availability.preview','booking_request.create','booking_request.read','booking_request.withdraw','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read','clinical.note.read'] AND cardinality(actions)=(SELECT count(DISTINCT x) FROM unnest(actions) AS a(x)),false)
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
      OR grant_actions&&revoke_actions OR NOT ((grant_actions||revoke_actions) <@ ARRAY['workspace.read','membership.read','patient.record.create','patient.record.search','patient.identity.read','patient.record.update','service.read','schedule.agenda.read','schedule.availability.preview','schedule.shift.read','schedule.shift.change','appointment.create','appointment.cancel_scope','appointment.confirm','appointment.reschedule_scope','appointment.arrival.record','appointment.clinical.start','appointment.clinical.complete','booking_request.read','booking_request.create','booking_request.decide','booking_request.withdraw','clinical.goal.manage','clinical.note.write','clinical.note.read','clinical.share.manage','exercise.catalog.read','exercise.personal.write','exercise.favorite.manage','plan.draft.write','plan.publish_renew_end','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read'])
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
       IF action_key IN ('appointment.clinical.start','appointment.clinical.complete','booking_request.create','booking_request.withdraw','clinical.goal.manage','clinical.note.write','clinical.note.read','clinical.share.manage','exercise.catalog.read','exercise.personal.write','exercise.favorite.manage','plan.draft.write','plan.publish_renew_end','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read') THEN
         -- Same explicit delegation authority as the M016 invitation path.
         IF NOT arama.b603_staff(sess.account_id,ctx.id,'membership.grant_revoke',w.id,site_key,ARRAY['M']) THEN RETURN jsonb_build_object('error',403);END IF;
       ELSIF NOT arama.b603_staff(sess.account_id,ctx.id,action_key,w.id,site_key,ARRAY['M']) THEN RETURN jsonb_build_object('error',403);END IF;
       IF action_key=ANY(grant_actions) AND ((action_key IN ('appointment.clinical.start','appointment.clinical.complete','clinical.goal.manage','clinical.note.write','clinical.note.read','clinical.share.manage','exercise.catalog.read','exercise.personal.write','exercise.favorite.manage','plan.draft.write','plan.publish_renew_end','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read') AND EXISTS(SELECT 1 FROM arama.actor_context c WHERE c.membership_id=member.id AND c.revoked_at IS NULL AND c.role='R')) OR (action_key IN ('appointment.arrival.record','patient.record.search','patient.record.update') AND EXISTS(SELECT 1 FROM arama.actor_context c WHERE c.membership_id=member.id AND c.revoked_at IS NULL AND c.role='T'))) THEN RETURN jsonb_build_object('error',422);END IF;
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

CREATE FUNCTION b607_effective_to(r arama.plan_revision) RETURNS date LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT LEAST(r.effective_to,COALESCE((SELECT min(effective_from)-1 FROM arama.plan_cutoff WHERE plan_revision_id=r.id),r.effective_to))
$$;
CREATE FUNCTION b607_draft_view(p arama.treatment_plan,r arama.plan_revision) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',p.id,'title',r.title_snapshot,'caseId',p.case_id,'effectiveFrom',r.effective_from,'effectiveTo',r.effective_to,'timezone',r.timezone,'revision',p.revision::text,
 'items',COALESCE((SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('exerciseVersionId',i.exercise_version_id,'weekdays',i.weekdays,'dose',i.dose,'instructions',i.instructions)) ORDER BY i.ordinal) FROM arama.prescription_item i WHERE i.plan_revision_id=r.id),'[]'))
$$;
CREATE FUNCTION b607_published_view(p arama.treatment_plan,r arama.plan_revision,staff boolean) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',p.id,'revisionId',r.id,'title',r.title_snapshot,'effectiveFrom',r.effective_from,'effectiveTo',arama.b607_effective_to(r),'timezone',r.timezone,
 'planRevision',CASE WHEN staff THEN p.revision::text ELSE r.revision::text END,
 'items',COALESCE((SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('itemId',i.id,'exercise',arama.b607_exercise_view(ev,ed),'weekdays',i.weekdays,'dose',i.dose,'instructions',i.instructions)) ORDER BY i.ordinal)
 FROM arama.prescription_item i JOIN arama.exercise_version ev ON ev.id=i.exercise_version_id JOIN arama.exercise_definition ed ON ed.id=ev.exercise_id WHERE i.plan_revision_id=r.id),'[]'))
$$;
-- Pick operative version today, else next future, else latest historical.
CREATE FUNCTION b607_visible_revision(plan_key uuid) RETURNS arama.plan_revision LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT r FROM arama.plan_revision r WHERE r.plan_id=plan_key AND r.published_at IS NOT NULL AND arama.b607_effective_to(r)>=r.effective_from
 ORDER BY (CASE WHEN r.effective_from<=(statement_timestamp() AT TIME ZONE r.timezone)::date AND arama.b607_effective_to(r)>=(statement_timestamp() AT TIME ZONE r.timezone)::date THEN 0 WHEN r.effective_from>(statement_timestamp() AT TIME ZONE r.timezone)::date THEN 1 ELSE 2 END),
 CASE WHEN r.effective_from>(statement_timestamp() AT TIME ZONE r.timezone)::date THEN r.effective_from END ASC,
 r.effective_from DESC,r.version DESC LIMIT 1
$$;
CREATE FUNCTION b607_fill_draft(p arama.treatment_plan,r arama.plan_revision,a uuid,c uuid,body jsonb,require_items boolean DEFAULT false) RETURNS arama.plan_revision
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE item jsonb;wd smallint[];ord integer:=0;d1 date;d2 date;zone text;prior_zone text;v uuid;
BEGIN
 d1=(body->>'effectiveFrom')::date;d2=(body->>'effectiveTo')::date;zone=body->>'timezone';
 IF d1 IS NULL OR d2 IS NULL OR d2<d1 OR d2-d1>365 OR d2>'2100-01-01'::date OR NOT EXISTS(SELECT 1 FROM pg_timezone_names WHERE name=zone) OR jsonb_typeof(body->'items') IS DISTINCT FROM 'array' OR jsonb_array_length(body->'items')>100 OR (require_items AND jsonb_array_length(body->'items')=0) THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid';END IF;
 SELECT timezone INTO prior_zone FROM arama.plan_revision WHERE plan_id=p.id AND published_at IS NOT NULL ORDER BY version DESC LIMIT 1;
 IF prior_zone IS NOT NULL AND prior_zone<>zone THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid timezone';END IF;
 IF r.id IS NULL THEN
   INSERT INTO arama.plan_revision(workspace_id,plan_id,version,title_snapshot,effective_from,effective_to,timezone,author_id,state)
   VALUES(p.workspace_id,p.id,COALESCE((SELECT max(version) FROM arama.plan_revision WHERE plan_id=p.id),0)+1,body->>'title',d1,d2,zone,a,'draft') RETURNING * INTO r;
 ELSE
   UPDATE arama.plan_revision SET title_snapshot=body->>'title',effective_from=d1,effective_to=d2,timezone=zone,revision=revision+1 WHERE id=r.id AND state='draft' RETURNING * INTO r;
   DELETE FROM arama.prescription_item WHERE plan_revision_id=r.id;
 END IF;
 FOR item IN SELECT jsonb_array_elements(body->'items') LOOP
   v=(item->>'exerciseVersionId')::uuid;wd=ARRAY(SELECT value::smallint FROM jsonb_array_elements_text(item->'weekdays'));
   IF v IS NULL OR NOT arama.b607_exercise_allowed(a,c,v) THEN RAISE EXCEPTION USING ERRCODE='AR404',MESSAGE='Unavailable';END IF;
   IF cardinality(wd)<1 OR cardinality(wd)>7 OR NOT wd<@ARRAY[1,2,3,4,5,6,7]::smallint[] OR cardinality(wd)<>(SELECT count(DISTINCT value) FROM unnest(wd) x(value)) OR NOT arama.b607_dose_ok(item->'dose') THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid item';END IF;
   INSERT INTO arama.prescription_item(workspace_id,plan_revision_id,exercise_version_id,ordinal,weekdays,dose,instructions) VALUES(p.workspace_id,r.id,v,ord,wd,item->'dose',item->>'instructions');ord=ord+1;
 END LOOP;
 RETURN r;
END $$;
CREATE FUNCTION b607_cutoff(p arama.treatment_plan,cut_date date,a uuid,c uuid,why text,next_status text) RETURNS void LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE r arama.plan_revision;
BEGIN
 FOR r IN SELECT * FROM arama.plan_revision pr WHERE pr.plan_id=p.id AND pr.published_at IS NOT NULL AND arama.b607_effective_to(pr)>=cut_date ORDER BY pr.version FOR UPDATE LOOP
   IF EXISTS(SELECT 1 FROM arama.exercise_occurrence o JOIN arama.outcome_record res ON res.occurrence_id=o.id WHERE o.plan_revision_id=r.id AND o.state='eligible' AND o.scheduled_date>=cut_date) THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
   INSERT INTO arama.plan_cutoff(workspace_id,plan_revision_id,effective_from,actor_account_id,actor_context_id,reason) VALUES(p.workspace_id,r.id,cut_date,a,c,why);
   UPDATE arama.exercise_occurrence SET state='superseded',revision=revision+1 WHERE plan_revision_id=r.id AND state='eligible' AND scheduled_date>=cut_date;
   IF r.state='published' THEN UPDATE arama.plan_revision SET state=next_status,revision=revision+1 WHERE id=r.id;END IF;
 END LOOP;
END $$;
CREATE FUNCTION b607_publish(p arama.treatment_plan,r arama.plan_revision,a uuid,c uuid) RETURNS arama.plan_revision LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE today date;prior boolean;i arama.prescription_item;cnt int;days_count int;
BEGIN
 today=(statement_timestamp() AT TIME ZONE r.timezone)::date;
 SELECT EXISTS(SELECT 1 FROM arama.plan_revision WHERE plan_id=p.id AND published_at IS NOT NULL) INTO prior;
 IF r.state<>'draft' OR r.effective_from<today OR (prior AND r.effective_from<=today) OR r.effective_to<r.effective_from THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid period';END IF;
 cnt=0;days_count=0;
 FOR i IN SELECT * FROM arama.prescription_item WHERE plan_revision_id=r.id ORDER BY ordinal LOOP
   IF NOT arama.b607_exercise_allowed(a,c,i.exercise_version_id) THEN RAISE EXCEPTION USING ERRCODE='AR404',MESSAGE='Unavailable';END IF;
   IF NOT arama.b607_dose_ok(i.dose) THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid';END IF;
   SELECT count(*)::int INTO days_count FROM generate_series(r.effective_from::timestamp,r.effective_to::timestamp,interval '1 day') day WHERE extract(isodow FROM day)::smallint=ANY(i.weekdays);
   IF days_count=0 THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='No eligible day';END IF;
   cnt=cnt+days_count;
 END LOOP;
 IF cnt<1 OR cnt>10000 THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid occurrence count';END IF;
 IF prior THEN PERFORM arama.b607_cutoff(p,r.effective_from,a,c,'replacement','superseded');END IF;
 UPDATE arama.plan_revision SET state='published',published_at=statement_timestamp(),revision=revision+1 WHERE id=r.id RETURNING * INTO r;
 INSERT INTO arama.exercise_occurrence(workspace_id,plan_revision_id,item_id,scheduled_date,state,snapshot)
 SELECT p.workspace_id,r.id,pi.id,day::date,'eligible',jsonb_strip_nulls(jsonb_build_object('exercise',arama.b607_exercise_view(v,d),'dose',pi.dose,'instructions',pi.instructions,'timezone',r.timezone))
 FROM arama.prescription_item pi JOIN arama.exercise_version v ON v.id=pi.exercise_version_id JOIN arama.exercise_definition d ON d.id=v.exercise_id
 CROSS JOIN generate_series(r.effective_from::timestamp,r.effective_to::timestamp,interval '1 day') day
 WHERE pi.plan_revision_id=r.id AND extract(isodow FROM day)::smallint=ANY(pi.weekdays);
 RETURN r;
END $$;
CREATE FUNCTION b607_outcome_view(o arama.outcome_record,e arama.outcome_event) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',o.id,'occurrenceId',o.occurrence_id,'result',e.result,'reporterKind',e.reporter_kind,'activityDate',e.activity_date,'recordedAt',e.created_at,'revision',o.revision::text)
$$;
CREATE FUNCTION b607_occurrence_view(o arama.exercise_occurrence,show_outcome boolean) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_strip_nulls(jsonb_build_object('id',o.id,'date',o.scheduled_date,'item',o.snapshot->'exercise','dose',o.snapshot->'dose','instructions',o.snapshot->'instructions','eligible',o.state='eligible','revision',o.revision::text,
 'outcome',CASE WHEN show_outcome THEN (SELECT arama.b607_outcome_view(res,e) FROM arama.outcome_record res JOIN arama.outcome_event e ON e.outcome_id=res.id AND e.version=res.revision WHERE res.occurrence_id=o.id) ELSE NULL END))
$$;
CREATE FUNCTION b607_plans(op text,a uuid,c uuid,body jsonb,correlation uuid) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE ctx arama.actor_context;cc arama.care_case;p arama.treatment_plan;r arama.plan_revision;claim arama.operation_record;target uuid;act text;lim int;cursor_key uuid;items jsonb:='[]';d1 date;d2 date;cut_date date;zone text;show_outcome boolean;eligible_case boolean:=false;
BEGIN
 SELECT * INTO ctx FROM arama.actor_context WHERE id=c AND account_id=a AND revoked_at IS NULL FOR SHARE;
 IF ctx.id IS NULL THEN RETURN jsonb_build_object('error',404);END IF;
 target=(body->>'id')::uuid;lim=LEAST(100,GREATEST(1,COALESCE((body->>'limit')::int,30)));cursor_key=(body->>'cursor')::uuid;
 IF op='carePlanList' THEN
   FOR cc IN SELECT * FROM arama.care_case WHERE record_id=target AND workspace_id=ctx.workspace_id AND state='active' LOOP
     IF arama.b607_case_allowed(a,c,cc.id,'plan.published.read') THEN eligible_case=true;EXIT;END IF;
   END LOOP;
   IF NOT eligible_case THEN RETURN jsonb_build_object('error',404);END IF;
   FOR p IN SELECT tp.* FROM arama.treatment_plan tp JOIN arama.care_case k ON k.id=tp.case_id WHERE k.record_id=target AND tp.workspace_id=ctx.workspace_id AND (cursor_key IS NULL OR tp.id>cursor_key) ORDER BY tp.id LOOP
     IF arama.b607_case_allowed(a,c,p.case_id,'plan.published.read') THEN
       r=arama.b607_visible_revision(p.id);
       IF r.id IS NOT NULL THEN items=items||jsonb_build_array(arama.b607_published_view(p,r,ctx.role='T'));EXIT WHEN jsonb_array_length(items)>lim;END IF;
     END IF;
   END LOOP;
   RETURN arama.b603_page(items,lim);
 END IF;
 IF op='carePlanCreate' THEN SELECT * INTO cc FROM arama.care_case WHERE id=target AND workspace_id=ctx.workspace_id;
 ELSE SELECT * INTO p FROM arama.treatment_plan WHERE id=target AND workspace_id=ctx.workspace_id;SELECT * INTO cc FROM arama.care_case WHERE id=p.case_id;END IF;
 act=CASE WHEN op IN ('carePlanPublished','careOccurrences') THEN 'plan.published.read' WHEN op IN ('carePlanPublish','carePlanRenew','carePlanEnd') THEN 'plan.publish_renew_end' ELSE 'plan.draft.write' END;
 IF cc.id IS NULL OR NOT arama.b607_case_allowed(a,c,cc.id,act) THEN RETURN jsonb_build_object('error',404);END IF;
 IF op IN ('carePlanPublished','careOccurrences') THEN
   IF op='carePlanPublished' THEN
     r=arama.b607_visible_revision(p.id);IF r.id IS NULL THEN RETURN jsonb_build_object('error',404);END IF;RETURN arama.b607_published_view(p,r,ctx.role='T');
   END IF;
   d1=(body->>'from')::date;d2=(body->>'to')::date;
   IF d1 IS NULL OR d2 IS NULL OR d2<d1 OR d2-d1>365 THEN RETURN jsonb_build_object('error',422);END IF;
   show_outcome=arama.b607_case_allowed(a,c,cc.id,'occurrence.outcome.read');
   SELECT COALESCE(jsonb_agg(item ORDER BY id),'[]') INTO items FROM (
     SELECT o.id,arama.b607_occurrence_view(o,show_outcome) item FROM arama.exercise_occurrence o JOIN arama.plan_revision pr ON pr.id=o.plan_revision_id
     WHERE pr.plan_id=p.id AND pr.published_at IS NOT NULL AND o.scheduled_date BETWEEN d1 AND d2 AND (cursor_key IS NULL OR o.id>cursor_key) ORDER BY o.id LIMIT lim+1) q;
   RETURN arama.b603_page(items,lim);
 END IF;
 IF ctx.role<>'T' OR (p.id IS NOT NULL AND p.owner_id<>a) THEN RETURN jsonb_build_object('error',404);END IF;
 IF op='carePlanDraft' THEN
   SELECT * INTO r FROM arama.plan_revision WHERE plan_id=p.id AND state='draft';IF r.id IS NULL THEN RETURN jsonb_build_object('error',404);END IF;RETURN arama.b607_draft_view(p,r);
 END IF;
 IF op IN ('carePlanRenew','carePlanPublish') AND NOT arama.b607_case_allowed(a,c,cc.id,'plan.draft.write') THEN RETURN jsonb_build_object('error',404);END IF;
 claim=arama.b603_claim(a,c::text,op,body);
 -- All plan mutations and outcome reports lock the same parent before touching
 -- versions, occurrences or the outcome record, including first report.
 IF p.id IS NOT NULL THEN SELECT * INTO p FROM arama.treatment_plan WHERE id=p.id FOR UPDATE;END IF;
 IF claim.state='committed' THEN
   SELECT * INTO p FROM arama.treatment_plan WHERE id=claim.result_resource_id AND case_id=cc.id AND owner_id=a;
   IF p.id IS NULL OR p.revision<>claim.result_revision THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
   IF op IN ('carePlanEnd','carePlanDiscard') THEN RETURN jsonb_build_object('ok',true);END IF;
   IF op IN ('carePlanPublish','carePlanRenew') THEN SELECT * INTO r FROM arama.plan_revision WHERE plan_id=p.id AND published_at IS NOT NULL ORDER BY version DESC LIMIT 1;RETURN arama.b607_published_view(p,r,true);END IF;
   SELECT * INTO r FROM arama.plan_revision WHERE plan_id=p.id AND state='draft';RETURN arama.b607_draft_view(p,r);
 END IF;
 IF op='carePlanCreate' THEN
   INSERT INTO arama.treatment_plan(workspace_id,case_id,owner_id,title,state) VALUES(cc.workspace_id,cc.id,a,body->>'title','draft') RETURNING * INTO p;
   r=arama.b607_fill_draft(p,r,a,c,body);
 ELSE
   IF p.revision::text IS DISTINCT FROM body->>'revision' THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale';END IF;
   SELECT * INTO r FROM arama.plan_revision WHERE plan_id=p.id AND state='draft' FOR UPDATE;
   IF op='carePlanPatch' THEN
     -- Creating a new draft on an existing, formerly published plan leaves the prior plan effective.
     r=arama.b607_fill_draft(p,r,a,c,body);
     UPDATE arama.treatment_plan SET revision=revision+1 WHERE id=p.id RETURNING * INTO p;
   ELSIF op='carePlanDiscard' THEN
     IF r.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
     UPDATE arama.plan_revision SET state='discarded',revision=revision+1 WHERE id=r.id;
     UPDATE arama.treatment_plan SET revision=revision+1 WHERE id=p.id RETURNING * INTO p;
   ELSIF op IN ('carePlanPublish','carePlanRenew') THEN
     IF op='carePlanRenew' THEN
       IF r.id IS NOT NULL OR NOT EXISTS(SELECT 1 FROM arama.plan_revision WHERE plan_id=p.id AND published_at IS NOT NULL) THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
       r=arama.b607_fill_draft(p,r,a,c,body,true);
     ELSIF r.id IS NULL OR r.effective_from IS DISTINCT FROM (body->>'effectiveFrom')::date THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
     r=arama.b607_publish(p,r,a,c);
     UPDATE arama.treatment_plan SET title=r.title_snapshot,state='active',revision=revision+1 WHERE id=p.id RETURNING * INTO p;
   ELSIF op='carePlanEnd' THEN
     SELECT timezone INTO zone FROM arama.plan_revision WHERE plan_id=p.id AND published_at IS NOT NULL ORDER BY version DESC LIMIT 1;
     cut_date=(body->>'effectiveFrom')::date;
     IF zone IS NULL OR cut_date IS NULL OR cut_date<=(statement_timestamp() AT TIME ZONE zone)::date OR p.state<>'active' THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid';END IF;
     IF r.id IS NOT NULL THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Discard draft first';END IF;
     PERFORM arama.b607_cutoff(p,cut_date,a,c,body->>'reason','ended');
     UPDATE arama.treatment_plan SET state='ended',revision=revision+1 WHERE id=p.id RETURNING * INTO p;
   END IF;
 END IF;
 PERFORM arama.b603_commit(claim.id,p.id,p.revision);PERFORM arama.b603_audit(a,c,cc.workspace_id,act,p.id,correlation);
 IF op IN ('carePlanEnd','carePlanDiscard') THEN RETURN jsonb_build_object('ok',true);END IF;
 IF op IN ('carePlanPublish','carePlanRenew') THEN RETURN arama.b607_published_view(p,r,true);END IF;
 RETURN arama.b607_draft_view(p,r);
END $$;

CREATE FUNCTION b607_report(op text,a uuid,c uuid,body jsonb,correlation uuid) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE ctx arama.actor_context;o arama.exercise_occurrence;pr arama.plan_revision;p arama.treatment_plan;res arama.outcome_record;e arama.outcome_event;claim arama.operation_record;act text;kind text;v bigint;today date;
BEGIN
 SELECT * INTO ctx FROM arama.actor_context WHERE id=c AND account_id=a AND revoked_at IS NULL FOR SHARE;
 SELECT * INTO o FROM arama.exercise_occurrence WHERE id=(body->>'id')::uuid AND workspace_id=ctx.workspace_id;
 SELECT * INTO pr FROM arama.plan_revision WHERE id=o.plan_revision_id;
 SELECT * INTO p FROM arama.treatment_plan WHERE id=pr.plan_id;
 act=CASE WHEN op='careOutcomeReport' THEN 'occurrence.outcome.report' ELSE 'occurrence.outcome.amend' END;
 IF p.id IS NULL OR NOT arama.b607_case_allowed(a,c,p.case_id,act) OR NOT arama.b607_case_allowed(a,c,p.case_id,'plan.published.read') THEN RETURN jsonb_build_object('error',404);END IF;
 kind=CASE ctx.role WHEN 'T' THEN 'practitioner' WHEN 'P' THEN 'patient' WHEN 'G' THEN 'caregiver' END;
 IF kind IS NULL OR COALESCE(body->>'result','') NOT IN ('independent','assisted','partial','not_done','unable') THEN RETURN jsonb_build_object('error',422);END IF;
 claim=arama.b603_claim(a,c::text,op,body);PERFORM 1 FROM arama.treatment_plan WHERE id=p.id FOR UPDATE;
 SELECT * INTO o FROM arama.exercise_occurrence WHERE id=o.id FOR UPDATE;
 SELECT * INTO res FROM arama.outcome_record WHERE occurrence_id=o.id FOR UPDATE;
 IF claim.state='committed' THEN
   IF res.id IS NULL OR res.id<>claim.result_resource_id OR res.revision<>claim.result_revision THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
   SELECT * INTO e FROM arama.outcome_event WHERE outcome_id=res.id AND version=res.revision;RETURN arama.b607_outcome_view(res,e);
 END IF;
 today=(statement_timestamp() AT TIME ZONE pr.timezone)::date;
 -- D07 past window and cross-reporter correction policy are not approved.
 -- Synthetic conservative default: first report and same-actor amendments today only.
 IF pr.published_at IS NULL OR o.state<>'eligible' OR o.scheduled_date<>today THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Not reportable';END IF;
 IF op='careOutcomeReport' THEN
   IF o.revision::text IS DISTINCT FROM body->>'revision' THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale';END IF;
   IF res.id IS NOT NULL THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
   INSERT INTO arama.outcome_record(workspace_id,occurrence_id) VALUES(o.workspace_id,o.id) RETURNING * INTO res;v=1;
 ELSE
   IF res.id IS NULL THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
   IF res.revision::text IS DISTINCT FROM body->>'revision' THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale';END IF;
   SELECT * INTO e FROM arama.outcome_event WHERE outcome_id=res.id AND version=res.revision;
   IF e.actor_account_id<>a OR e.reporter_kind<>kind OR COALESCE(body->>'reason','')='' THEN RAISE EXCEPTION USING ERRCODE='AR403',MESSAGE='Unavailable';END IF;
   UPDATE arama.outcome_record SET revision=revision+1 WHERE id=res.id RETURNING * INTO res;v=res.revision;
 END IF;
 INSERT INTO arama.outcome_event(workspace_id,outcome_id,version,result,actor_account_id,actor_context_id,reporter_kind,activity_date,feedback,amendment_reason)
 VALUES(o.workspace_id,res.id,v,body->>'result',a,c,kind,o.scheduled_date,body->>'feedback',CASE WHEN v>1 THEN body->>'reason' ELSE NULL END) RETURNING * INTO e;
 PERFORM arama.b603_commit(claim.id,res.id,res.revision);PERFORM arama.b603_audit(a,c,o.workspace_id,act,res.id,correlation);RETURN arama.b607_outcome_view(res,e);
END $$;
CREATE FUNCTION b607_progress(a uuid,c uuid,body jsonb) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE ctx arama.actor_context;cc arama.care_case;target uuid;ids uuid[]:='{}';d1 date;d2 date;due int;reported int;completed int;
BEGIN
 SELECT * INTO ctx FROM arama.actor_context WHERE id=c AND account_id=a AND revoked_at IS NULL FOR SHARE;
 target=(body->>'id')::uuid;d1=(body->>'from')::date;d2=(body->>'to')::date;
 IF d1 IS NULL OR d2 IS NULL OR d2<d1 OR d2-d1>365 THEN RETURN jsonb_build_object('error',422);END IF;
 FOR cc IN SELECT * FROM arama.care_case WHERE record_id=target AND workspace_id=ctx.workspace_id AND state='active' LOOP
   IF arama.b607_case_allowed(a,c,cc.id,'clinical.progress.read') AND arama.b607_case_allowed(a,c,cc.id,'plan.published.read') AND arama.b607_case_allowed(a,c,cc.id,'occurrence.outcome.read') THEN ids=array_append(ids,cc.id);END IF;
 END LOOP;
 IF cardinality(ids)=0 THEN RETURN jsonb_build_object('error',404);END IF;
 SELECT count(*)::int,count(res.id)::int,count(*) FILTER(WHERE e.result IN ('independent','assisted'))::int INTO due,reported,completed
 FROM arama.exercise_occurrence o JOIN arama.plan_revision pr ON pr.id=o.plan_revision_id JOIN arama.treatment_plan p ON p.id=pr.plan_id
 LEFT JOIN arama.outcome_record res ON res.occurrence_id=o.id LEFT JOIN arama.outcome_event e ON e.outcome_id=res.id AND e.version=res.revision
 WHERE p.case_id=ANY(ids) AND pr.published_at IS NOT NULL AND o.state='eligible' AND o.scheduled_date BETWEEN d1 AND d2 AND o.scheduled_date<=(statement_timestamp() AT TIME ZONE pr.timezone)::date;
 RETURN jsonb_build_object('due',due,'reported',reported,'completed',completed,'missing',due-reported,'completionPercent',CASE WHEN reported=0 THEN NULL ELSE round(100.0*completed/reported,2) END);
END $$;

CREATE FUNCTION b607_private_note(n arama.clinical_note,r arama.note_revision) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('kind','clinical','id',n.id,'version',r.version,'body',r.body,'authorLabel',p.display_name,'recordedAt',r.created_at,'revision',n.revision::text)
 FROM arama.account ac JOIN arama.person p ON p.id=ac.person_id WHERE ac.id=r.actor_account_id
$$;
CREATE FUNCTION b607_shared_note(g arama.clinical_share_grant,r arama.note_revision) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('kind','shared','shareId',g.id,'sharedExcerpt',g.shared_excerpt,'version',r.version,'authorLabel',p.display_name,'recordedAt',g.created_at)
 FROM arama.account ac JOIN arama.person p ON p.id=ac.person_id WHERE ac.id=g.actor_account_id
$$;
-- Validate exact current audience before sharing AND reading. Subject scope
-- and team assignment are checked again after revocation/expiry.
CREATE FUNCTION b607_share_audience(g arama.clinical_share_grant) RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE cc arama.care_case;pg arama.patient_access_grant;ta arama.care_team_assignment;ctx arama.actor_context;
BEGIN
 SELECT * INTO cc FROM arama.care_case WHERE id=g.case_id AND workspace_id=g.workspace_id AND state='active';
 IF cc.id IS NULL THEN RETURN false;END IF;
 IF g.patient_grant_id IS NOT NULL THEN
   SELECT * INTO pg FROM arama.patient_access_grant WHERE id=g.patient_grant_id AND revoked_at IS NULL AND valid_from<=statement_timestamp() AND (valid_until IS NULL OR valid_until>statement_timestamp()) FOR SHARE;
   IF pg.id IS NULL THEN RETURN false;END IF;
   FOR ctx IN SELECT * FROM arama.actor_context WHERE patient_grant_id=pg.id AND account_id=pg.account_id AND workspace_id=g.workspace_id AND record_id=cc.record_id AND revoked_at IS NULL LOOP
     IF arama.b607_case_allowed(pg.account_id,ctx.id,cc.id,'clinical.note.read') THEN RETURN true;END IF;
   END LOOP;
 ELSE
   SELECT * INTO ta FROM arama.care_team_assignment WHERE id=g.team_assignment_id AND case_id=cc.id AND workspace_id=g.workspace_id AND revoked_at IS NULL AND valid_from<=statement_timestamp() AND (valid_until IS NULL OR valid_until>statement_timestamp()) FOR SHARE;
   IF ta.id IS NULL THEN RETURN false;END IF;
   FOR ctx IN SELECT * FROM arama.actor_context WHERE membership_id=ta.membership_id AND workspace_id=g.workspace_id AND role='T' AND revoked_at IS NULL LOOP
     IF arama.b607_case_allowed(ctx.account_id,ctx.id,cc.id,'clinical.note.read') THEN RETURN true;END IF;
   END LOOP;
 END IF;
 RETURN false;
END $$;
CREATE FUNCTION b607_notes(op text,a uuid,c uuid,input jsonb,correlation uuid) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog AS $$
DECLARE ctx arama.actor_context;cc arama.care_case;n arama.clinical_note;r arama.note_revision;g arama.clinical_share_grant;claim arama.operation_record;target uuid;act text;lim int;cursor_key uuid;items jsonb:='[]';entry record;enc uuid;until_at timestamptz;
BEGIN
 SELECT * INTO ctx FROM arama.actor_context WHERE id=c AND account_id=a AND revoked_at IS NULL FOR SHARE;
 IF ctx.id IS NULL THEN RETURN jsonb_build_object('error',404);END IF;
 target=(input->>'id')::uuid;
 IF op IN ('careNoteList','careNoteCreate') THEN SELECT * INTO cc FROM arama.care_case WHERE id=target AND workspace_id=ctx.workspace_id;
 ELSIF op='careShareRevoke' THEN
   SELECT * INTO g FROM arama.clinical_share_grant WHERE id=target AND workspace_id=ctx.workspace_id;
   SELECT * INTO r FROM arama.note_revision WHERE id=g.note_revision_id;
   SELECT * INTO n FROM arama.clinical_note WHERE id=r.note_id;
   SELECT * INTO cc FROM arama.care_case WHERE id=n.case_id;
 ELSE SELECT * INTO n FROM arama.clinical_note WHERE id=target AND workspace_id=ctx.workspace_id;SELECT * INTO cc FROM arama.care_case WHERE id=n.case_id;END IF;
 act=CASE WHEN op='careNoteList' THEN 'clinical.note.read' WHEN op IN ('careShareCreate','careShareRevoke') THEN 'clinical.share.manage' ELSE 'clinical.note.write' END;
 IF cc.id IS NULL OR NOT arama.b607_case_allowed(a,c,cc.id,act) THEN RETURN jsonb_build_object('error',404);END IF;
 IF op='careNoteList' THEN
   lim=LEAST(100,GREATEST(1,COALESCE((input->>'limit')::int,30)));cursor_key=(input->>'cursor')::uuid;
   -- Cursor is the visible noteId or shareId; never a hidden note id.
   FOR entry IN
     SELECT x.id,false AS is_share FROM arama.clinical_note x WHERE ctx.role='T' AND x.case_id=cc.id AND x.author_id=a AND (cursor_key IS NULL OR x.id>cursor_key)
     UNION ALL SELECT x.id,true FROM arama.clinical_share_grant x WHERE x.case_id=cc.id AND x.revoked_at IS NULL AND x.valid_from<=statement_timestamp() AND (x.valid_until IS NULL OR x.valid_until>statement_timestamp())
     AND (cursor_key IS NULL OR x.id>cursor_key)
     AND ((ctx.role IN ('P','G') AND x.patient_grant_id=ctx.patient_grant_id) OR (ctx.role='T' AND EXISTS(SELECT 1 FROM arama.care_team_assignment t WHERE t.id=x.team_assignment_id AND t.membership_id=ctx.membership_id AND t.case_id=cc.id AND t.revoked_at IS NULL AND t.valid_from<=statement_timestamp() AND (t.valid_until IS NULL OR t.valid_until>statement_timestamp()))))
     ORDER BY id
   LOOP
     IF entry.is_share THEN
       SELECT * INTO g FROM arama.clinical_share_grant WHERE id=entry.id AND revoked_at IS NULL AND (valid_until IS NULL OR valid_until>statement_timestamp()) FOR SHARE;
       IF g.id IS NULL OR NOT arama.b607_share_audience(g) THEN CONTINUE;END IF;
       SELECT * INTO r FROM arama.note_revision WHERE id=g.note_revision_id;
       items=items||jsonb_build_array(arama.b607_shared_note(g,r));
     ELSE
       SELECT * INTO n FROM arama.clinical_note WHERE id=entry.id;
       SELECT * INTO r FROM arama.note_revision WHERE note_id=n.id AND version=n.current_version;
       items=items||jsonb_build_array(arama.b607_private_note(n,r));
     END IF;
     IF jsonb_array_length(items)>lim THEN RETURN jsonb_build_object('items',items-lim,'nextCursor',COALESCE(items->(lim-1)->>'id',items->(lim-1)->>'shareId'));END IF;
   END LOOP;
   RETURN jsonb_build_object('items',items);
 END IF;
 IF ctx.role<>'T' OR (n.id IS NOT NULL AND n.author_id<>a) THEN RETURN jsonb_build_object('error',404);END IF;
 IF op IN ('careShareCreate','careShareRevoke') AND NOT arama.b607_case_allowed(a,c,cc.id,'clinical.note.read') THEN RETURN jsonb_build_object('error',404);END IF;
 claim=arama.b603_claim(a,c::text,op,input);
 IF n.id IS NOT NULL THEN SELECT * INTO n FROM arama.clinical_note WHERE id=n.id FOR UPDATE;END IF;
 IF claim.state='committed' THEN
   IF op IN ('careShareCreate','careShareRevoke') THEN
     SELECT * INTO g FROM arama.clinical_share_grant WHERE id=claim.result_resource_id AND case_id=cc.id AND actor_account_id=a;
     IF g.id IS NULL OR (op='careShareCreate' AND (g.revoked_at IS NOT NULL OR (g.valid_until IS NOT NULL AND g.valid_until<=statement_timestamp()) OR NOT arama.b607_share_audience(g))) THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
     RETURN jsonb_build_object('ok',true,'shareId',g.id);
   END IF;
   SELECT * INTO n FROM arama.clinical_note WHERE id=claim.result_resource_id AND case_id=cc.id AND author_id=a;
   IF n.id IS NULL OR n.revision<>claim.result_revision THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
   SELECT * INTO r FROM arama.note_revision WHERE note_id=n.id AND version=n.current_version;RETURN arama.b607_private_note(n,r);
 END IF;
 IF op='careNoteCreate' THEN
   enc=(input->>'encounterId')::uuid;
   IF enc IS NOT NULL AND NOT EXISTS(SELECT 1 FROM arama.clinical_encounter e JOIN arama.practitioner_profile pp ON pp.id=e.practitioner_id JOIN arama.account ac ON ac.person_id=pp.person_id WHERE e.id=enc AND e.case_id=cc.id AND e.workspace_id=cc.workspace_id AND ac.id=a) THEN RAISE EXCEPTION USING ERRCODE='AR404',MESSAGE='Unavailable';END IF;
   INSERT INTO arama.clinical_note(workspace_id,case_id,encounter_id,author_id,current_version) VALUES(cc.workspace_id,cc.id,enc,a,1) RETURNING * INTO n;
   INSERT INTO arama.note_revision(workspace_id,note_id,version,body,actor_account_id,actor_context_id) VALUES(cc.workspace_id,n.id,1,input->>'body',a,c) RETURNING * INTO r;
 ELSIF op='careNoteRevise' THEN
   IF n.revision::text IS DISTINCT FROM input->>'revision' THEN RAISE EXCEPTION USING ERRCODE='AR412',MESSAGE='Stale';END IF;
   UPDATE arama.clinical_note SET current_version=current_version+1,revision=revision+1 WHERE id=n.id RETURNING * INTO n;
   INSERT INTO arama.note_revision(workspace_id,note_id,version,body,actor_account_id,actor_context_id,reason) VALUES(cc.workspace_id,n.id,n.current_version,input->>'body',a,c,input->>'reason') RETURNING * INTO r;
 ELSIF op='careShareCreate' THEN
   SELECT * INTO r FROM arama.note_revision WHERE note_id=n.id AND version=(input->>'version')::int;
   IF r.id IS NULL OR num_nonnulls(input->>'patientGrantId',input->>'teamAssignmentId')<>1 THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid';END IF;
   until_at=(input->>'expiresAt')::timestamptz;
   IF until_at IS NOT NULL AND until_at<=statement_timestamp() THEN RAISE EXCEPTION USING ERRCODE='AR422',MESSAGE='Invalid';END IF;
   g.workspace_id=cc.workspace_id;g.case_id=cc.id;g.patient_grant_id=(input->>'patientGrantId')::uuid;g.team_assignment_id=(input->>'teamAssignmentId')::uuid;
   IF NOT arama.b607_share_audience(g) THEN RAISE EXCEPTION USING ERRCODE='AR404',MESSAGE='Unavailable';END IF;
   INSERT INTO arama.clinical_share_grant(workspace_id,case_id,note_revision_id,patient_grant_id,team_assignment_id,shared_excerpt,actor_account_id,actor_context_id,valid_until)
   VALUES(cc.workspace_id,cc.id,r.id,g.patient_grant_id,g.team_assignment_id,input->>'sharedExcerpt',a,c,until_at) RETURNING * INTO g;
   PERFORM arama.b603_commit(claim.id,g.id,NULL);PERFORM arama.b603_audit(a,c,cc.workspace_id,'clinical.share.manage',g.id,correlation);RETURN jsonb_build_object('ok',true,'shareId',g.id);
 ELSIF op='careShareRevoke' THEN
   SELECT * INTO g FROM arama.clinical_share_grant WHERE id=target AND actor_account_id=a FOR UPDATE;
   IF g.id IS NULL OR g.revoked_at IS NOT NULL THEN RAISE EXCEPTION USING ERRCODE='AR409',MESSAGE='Conflict';END IF;
   UPDATE arama.clinical_share_grant SET revoked_at=statement_timestamp(),revoked_reason=input->>'reason' WHERE id=g.id RETURNING * INTO g;
   PERFORM arama.b603_commit(claim.id,g.id,NULL);PERFORM arama.b603_audit(a,c,cc.workspace_id,'clinical.share.manage',g.id,correlation);RETURN jsonb_build_object('ok',true,'shareId',g.id);
 END IF;
 PERFORM arama.b603_commit(claim.id,n.id,n.revision);PERFORM arama.b603_audit(a,c,cc.workspace_id,act,n.id,correlation);
 RETURN arama.b607_private_note(n,r);
END $$;

CREATE FUNCTION b607_dispatch(op text,access_hash bytea,context_key uuid,body jsonb,correlation uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER VOLATILE SET search_path=pg_catalog AS $$
DECLARE sess arama.session;
BEGIN
 IF op NOT LIKE 'care%' THEN RETURN arama.b606_dispatch(op,access_hash,context_key,body,correlation);END IF;
 sess=arama.b603_authenticated(access_hash);IF sess.id IS NULL THEN RETURN jsonb_build_object('error',401);END IF;
 IF op IN ('careExerciseList','careExerciseCreate','careExerciseVersion','careExerciseFavorite') THEN RETURN arama.b607_exercises(op,sess.account_id,context_key,body,correlation);END IF;
 IF op IN ('careGoalList','careGoalCreate','careGoalUpdate','careGoalAssess') THEN RETURN arama.b607_goals(op,sess.account_id,context_key,body,correlation);END IF;
 IF op IN ('carePlanList','carePlanCreate','carePlanDraft','carePlanPatch','carePlanDiscard','carePlanPublish','carePlanRenew','carePlanEnd','carePlanPublished','careOccurrences') THEN RETURN arama.b607_plans(op,sess.account_id,context_key,body,correlation);END IF;
 IF op IN ('careOutcomeReport','careOutcomeAmend') THEN RETURN arama.b607_report(op,sess.account_id,context_key,body,correlation);END IF;
 IF op='careProgress' THEN RETURN arama.b607_progress(sess.account_id,context_key,body);END IF;
 IF op IN ('careNoteList','careNoteCreate','careNoteRevise','careShareCreate','careShareRevoke') THEN RETURN arama.b607_notes(op,sess.account_id,context_key,body,correlation);END IF;
 RETURN jsonb_build_object('error',404);
END $$;
GRANT EXECUTE ON FUNCTION b607_dispatch(text,bytea,uuid,jsonb,uuid) TO arama_api_tenant;
DO $$ DECLARE f record; BEGIN
 FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='arama' AND p.proname LIKE 'b607_%' LOOP
   EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',f.sig);
   EXECUTE format('ALTER FUNCTION %s OWNER TO arama_iam_owner',f.sig);
 END LOOP;
END $$;
SET LOCAL ROLE arama_iam_owner;
REVOKE EXECUTE ON FUNCTION arama.b606_dispatch(text,bytea,uuid,jsonb,uuid) FROM arama_api_tenant;
SET LOCAL ROLE arama_migration_owner;
REVOKE CREATE ON SCHEMA arama FROM arama_iam_owner;
INSERT INTO arama_meta.schema_health(stage) VALUES('B06-05a');
