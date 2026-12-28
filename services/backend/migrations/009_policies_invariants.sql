SET LOCAL search_path = arama, pg_catalog;

-- The policy owner has only the columns required for the entitlement predicate.
-- No API login may assume this role. No caller can read raw session/grant data.
GRANT USAGE, CREATE ON SCHEMA arama TO arama_policy_owner;
GRANT SELECT (id,state) ON account TO arama_policy_owner;
GRANT SELECT (id,workspace_id,state) ON site TO arama_policy_owner;
GRANT SELECT (id,account_id,expires_at,revoked_at) ON session TO arama_policy_owner;
GRANT SELECT (id,account_id,role,workspace_id,membership_id,site_id,revoked_at) ON actor_context TO arama_policy_owner;
GRANT SELECT (id,workspace_id,account_id,state,valid_from,valid_until) ON membership TO arama_policy_owner;
GRANT SELECT (membership_id,workspace_id,site_id,valid_from,valid_until,revoked_at) ON membership_scope TO arama_policy_owner;
GRANT SELECT (membership_id,workspace_id,site_id,action_id,valid_from,valid_until,revoked_at) ON permission_grant TO arama_policy_owner;
CREATE POLICY context_lookup ON account FOR SELECT TO arama_policy_owner USING (true);
CREATE POLICY context_lookup ON site FOR SELECT TO arama_policy_owner USING (true);
CREATE POLICY context_lookup ON session FOR SELECT TO arama_policy_owner USING (true);
CREATE POLICY context_lookup ON actor_context FOR SELECT TO arama_policy_owner USING (true);
CREATE POLICY context_lookup ON membership FOR SELECT TO arama_policy_owner USING (true);
CREATE POLICY context_lookup ON membership_scope FOR SELECT TO arama_policy_owner USING (true);
CREATE POLICY context_lookup ON permission_grant FOR SELECT TO arama_policy_owner USING (true);

CREATE FUNCTION staff_workspace_read(target_workspace uuid, target_site uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
  SELECT EXISTS (
    SELECT 1 FROM arama.session s
    JOIN arama.account a ON a.id=s.account_id
    JOIN arama.actor_context c ON c.account_id=a.id
    JOIN arama.membership m ON m.id=c.membership_id AND m.account_id=a.id AND m.workspace_id=c.workspace_id
    JOIN arama.membership_scope ms ON ms.membership_id=m.id AND ms.workspace_id=m.workspace_id
    JOIN arama.permission_grant pg ON pg.membership_id=m.id AND pg.workspace_id=m.workspace_id
    WHERE s.id::text=current_setting('arama.session_id',true)
      AND c.id::text=current_setting('arama.context_id',true)
      AND s.revoked_at IS NULL AND s.expires_at > statement_timestamp()
      AND a.state='active' AND c.revoked_at IS NULL AND c.role IN ('T','R','M','F')
      AND c.workspace_id=target_workspace AND m.state='active'
      AND m.valid_from<=statement_timestamp() AND (m.valid_until IS NULL OR m.valid_until>statement_timestamp())
      AND ms.revoked_at IS NULL AND ms.valid_from<=statement_timestamp() AND (ms.valid_until IS NULL OR ms.valid_until>statement_timestamp())
      AND pg.revoked_at IS NULL AND pg.valid_from<=statement_timestamp() AND (pg.valid_until IS NULL OR pg.valid_until>statement_timestamp())
      AND pg.action_id='workspace.read'
      AND (COALESCE(target_site,c.site_id,ms.site_id,pg.site_id) IS NULL OR EXISTS (
        SELECT 1 FROM arama.site active_site WHERE active_site.workspace_id=target_workspace
          AND active_site.id=COALESCE(target_site,c.site_id,ms.site_id,pg.site_id) AND active_site.state='active'
      ))
      AND (target_site IS NULL OR c.site_id IS NULL OR c.site_id=target_site)
      AND (
        -- A workspace row needs a compatible effective site scope, not global permission.
        (target_site IS NULL AND (c.site_id IS NULL OR ms.site_id IS NULL OR ms.site_id=c.site_id)
         AND (c.site_id IS NULL OR pg.site_id IS NULL OR pg.site_id=c.site_id)
         AND (ms.site_id IS NULL OR pg.site_id IS NULL OR ms.site_id=pg.site_id))
        OR (target_site IS NOT NULL AND (ms.site_id IS NULL OR ms.site_id=target_site)
          AND (pg.site_id IS NULL OR pg.site_id=target_site))
      )
  )
$$;
REVOKE ALL ON FUNCTION staff_workspace_read(uuid,uuid) FROM PUBLIC;
GRANT USAGE ON SCHEMA arama TO arama_api_tenant;
GRANT EXECUTE ON FUNCTION staff_workspace_read(uuid,uuid) TO arama_api_tenant;
ALTER FUNCTION staff_workspace_read(uuid,uuid) OWNER TO arama_policy_owner;
REVOKE CREATE ON SCHEMA arama FROM arama_policy_owner;
GRANT SELECT (id,kind,name,state,revision) ON workspace TO arama_api_tenant;
GRANT SELECT (id,workspace_id,name,timezone,location_type,state,revision) ON site TO arama_api_tenant;
CREATE POLICY staff_workspace_read ON workspace FOR SELECT TO arama_api_tenant
USING (state='active' AND arama.staff_workspace_read(id,NULL));
CREATE POLICY staff_site_read ON site FOR SELECT TO arama_api_tenant
USING (state='active' AND arama.staff_workspace_read(workspace_id,id)
  AND EXISTS (SELECT 1 FROM arama.workspace w WHERE w.id=site.workspace_id));

-- Append-only histories; legitimate corrections append a new row.
CREATE FUNCTION reject_history_mutation() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'Append-only history' USING ERRCODE='23514';
END $$;
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON session_rotation FOR EACH ROW EXECUTE FUNCTION reject_history_mutation();
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON appointment_event FOR EACH ROW EXECUTE FUNCTION reject_history_mutation();
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON attendance_event FOR EACH ROW EXECUTE FUNCTION reject_history_mutation();
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON booking_decision FOR EACH ROW EXECUTE FUNCTION reject_history_mutation();
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON goal_assessment FOR EACH ROW EXECUTE FUNCTION reject_history_mutation();
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON note_revision FOR EACH ROW EXECUTE FUNCTION reject_history_mutation();
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON outcome_event FOR EACH ROW EXECUTE FUNCTION reject_history_mutation();
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON charge_adjustment FOR EACH ROW EXECUTE FUNCTION reject_history_mutation();
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON money_movement FOR EACH ROW EXECUTE FUNCTION reject_history_mutation();
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON refund_allocation FOR EACH ROW EXECUTE FUNCTION reject_history_mutation();
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON receipt FOR EACH ROW EXECUTE FUNCTION reject_history_mutation();
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON cash_closure FOR EACH ROW EXECUTE FUNCTION reject_history_mutation();
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON domain_event FOR EACH ROW EXECUTE FUNCTION reject_history_mutation();
CREATE TRIGGER append_only BEFORE UPDATE OR DELETE ON audit_event FOR EACH ROW EXECUTE FUNCTION reject_history_mutation();

CREATE FUNCTION guard_exercise_version() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF TG_OP='DELETE' THEN
    IF OLD.approval_state <> 'draft' THEN RAISE EXCEPTION 'Immutable exercise version' USING ERRCODE='23514'; END IF;
    RETURN OLD;
  END IF;
  IF OLD.approval_state <> 'draft' AND (
    (to_jsonb(OLD)-'approval_state') IS DISTINCT FROM (to_jsonb(NEW)-'approval_state')
    OR NOT ((OLD.approval_state='private' AND NEW.approval_state IN ('approved','retired'))
         OR (OLD.approval_state='approved' AND NEW.approval_state='retired'))
  ) THEN RAISE EXCEPTION 'Immutable exercise version' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER exercise_version_immutable BEFORE UPDATE OR DELETE ON exercise_version
FOR EACH ROW EXECUTE FUNCTION guard_exercise_version();

CREATE FUNCTION guard_plan_revision() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF TG_OP='DELETE' THEN
    IF OLD.state <> 'draft' THEN RAISE EXCEPTION 'Non-draft plan revision' USING ERRCODE='23514'; END IF;
    RETURN OLD;
  END IF;
  IF OLD.state IN ('published','ended','superseded','discarded') THEN
    IF OLD.state <> 'published' OR NEW.state NOT IN ('ended','superseded')
      OR (to_jsonb(OLD)-'state'-'revision') IS DISTINCT FROM (to_jsonb(NEW)-'state'-'revision')
      OR NEW.revision <> OLD.revision+1 THEN
      RAISE EXCEPTION 'Immutable plan revision' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER plan_immutable BEFORE UPDATE OR DELETE ON plan_revision
FOR EACH ROW EXECUTE FUNCTION guard_plan_revision();

CREATE FUNCTION guard_prescription_item() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE parent_state text;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    SELECT state INTO parent_state FROM arama.plan_revision
      WHERE id=OLD.plan_revision_id AND workspace_id=OLD.workspace_id FOR UPDATE;
    IF parent_state IS DISTINCT FROM 'draft' THEN RAISE EXCEPTION 'Immutable plan items' USING ERRCODE='23514'; END IF;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    IF TG_OP='UPDATE' AND (OLD.plan_revision_id,OLD.workspace_id) IS DISTINCT FROM (NEW.plan_revision_id,NEW.workspace_id)
      THEN RAISE EXCEPTION 'Cannot move plan items' USING ERRCODE='23514'; END IF;
    SELECT state INTO parent_state FROM arama.plan_revision
      WHERE id=NEW.plan_revision_id AND workspace_id=NEW.workspace_id FOR UPDATE;
    IF parent_state IS DISTINCT FROM 'draft' THEN RAISE EXCEPTION 'Immutable plan items' USING ERRCODE='23514'; END IF;
    RETURN NEW;
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER item_immutable BEFORE INSERT OR UPDATE OR DELETE ON prescription_item
FOR EACH ROW EXECUTE FUNCTION guard_prescription_item();

CREATE FUNCTION guard_cash_day() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF OLD.state='closed' THEN RAISE EXCEPTION 'Cash day closed' USING ERRCODE='23514'; END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER closed_day_immutable BEFORE UPDATE OR DELETE ON cash_day
FOR EACH ROW EXECUTE FUNCTION guard_cash_day();

CREATE FUNCTION guard_movement_day() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE day_state text;
BEGIN
  SELECT state INTO day_state FROM arama.cash_day WHERE (workspace_id,id,site_id,currency)=
    (NEW.workspace_id,NEW.cash_day_id,NEW.site_id,NEW.currency) FOR UPDATE;
  IF day_state IS DISTINCT FROM 'open' THEN RAISE EXCEPTION 'Cash day not open' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER movement_open_day BEFORE INSERT ON money_movement
FOR EACH ROW EXECUTE FUNCTION guard_movement_day();
REVOKE ALL ON ALL TABLES IN SCHEMA arama FROM PUBLIC;
-- All functions have PUBLIC EXECUTE revoked by M001 default privileges.
