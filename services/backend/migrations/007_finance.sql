-- Derived from B05 schema reference; forward-only.
SET LOCAL search_path = arama, arama_ext, pg_catalog;

CREATE TABLE price_quote (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  site_id uuid NOT NULL,
  price_version_id uuid NOT NULL,
  service_id uuid NOT NULL,
  actor_account_id uuid NOT NULL REFERENCES account(id),
  duration_minutes integer NOT NULL CHECK(duration_minutes > 0),
  currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
  base_minor bigint NOT NULL CHECK(base_minor>=0),
  discount_minor bigint NOT NULL CHECK(discount_minor>=0 AND discount_minor<=base_minor),
  expires_at timestamptz NOT NULL,
  FOREIGN KEY(workspace_id,site_id) REFERENCES site(workspace_id,id),
  FOREIGN KEY(workspace_id,price_version_id) REFERENCES price_rule_version(workspace_id,id),
  FOREIGN KEY(workspace_id,service_id) REFERENCES service_offering(workspace_id,id),
  UNIQUE(workspace_id,id)
);

-- VisitCharge; authorization family: finance
CREATE TABLE visit_charge (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  appointment_id uuid NOT NULL,
  site_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,appointment_id,site_id) REFERENCES appointment(workspace_id,id,site_id),
  price_version_id uuid,
  FOREIGN KEY(workspace_id,price_version_id) REFERENCES price_rule_version(workspace_id,id),
  currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
  service_name_snapshot text NOT NULL,
  duration_minutes_snapshot integer NOT NULL CHECK(duration_minutes_snapshot>0),
  base_minor bigint CHECK(base_minor>=0),
  discount_minor bigint CHECK(discount_minor>=0 AND discount_minor<=base_minor),
  state text NOT NULL CHECK (state IN ('needs_policy', 'assessed', 'void')),
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0),
  UNIQUE(appointment_id),
  UNIQUE(workspace_id,id,site_id,currency),
  CHECK(state='needs_policy' OR (base_minor IS NOT NULL AND discount_minor IS NOT NULL AND price_version_id IS NOT NULL))
);


-- ChargeAdjustment; authorization family: finance
CREATE TABLE charge_adjustment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  charge_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,charge_id) REFERENCES visit_charge(workspace_id,id),
  delta_minor bigint NOT NULL CHECK(delta_minor<>0),
  kind text NOT NULL,
  reason text NOT NULL,
  policy_ref text NOT NULL,
  actor_account_id uuid NOT NULL REFERENCES account(id)
);


-- CashDay; authorization family: finance
CREATE TABLE cash_day (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  site_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,site_id) REFERENCES site(workspace_id,id),
  business_date date NOT NULL,
  timezone text NOT NULL,
  currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
  state text NOT NULL CHECK (state IN ('open', 'closed')),
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0),
  UNIQUE(site_id,business_date,currency),
  UNIQUE(workspace_id,id,site_id,currency)
);


-- OperationRecord; authorization family: operations
CREATE TABLE operation_record (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  account_id uuid NOT NULL REFERENCES account(id),
  context_key text NOT NULL,
  command_kind text NOT NULL,
  client_key uuid NOT NULL,
  request_digest bytea NOT NULL,
  state text NOT NULL CHECK (state IN ('claimed', 'committed')),
  result_resource_id uuid,
  result_revision bigint,
  committed_at timestamptz,
  UNIQUE(account_id,context_key,command_kind,client_key)
);


-- MoneyMovement; authorization family: finance
CREATE TABLE money_movement (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  site_id uuid NOT NULL,
  currency char(3) NOT NULL,
  charge_id uuid NOT NULL,
  cash_day_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,charge_id,site_id,currency) REFERENCES visit_charge(workspace_id,id,site_id,currency),
  FOREIGN KEY(workspace_id,cash_day_id,site_id,currency) REFERENCES cash_day(workspace_id,id,site_id,currency),
  operation_record_id uuid NOT NULL REFERENCES operation_record(id),
  original_movement_id uuid,
  FOREIGN KEY(workspace_id,original_movement_id) REFERENCES money_movement(workspace_id,id),
  amount_minor bigint NOT NULL CHECK(amount_minor<>0),
  kind text NOT NULL CHECK (kind IN ('payment', 'refund', 'receipt_correction')),
  method text NOT NULL CHECK (method IN ('cash', 'card_terminal')),
  reason text,
  actor_account_id uuid NOT NULL REFERENCES account(id),
  actor_context_id uuid NOT NULL REFERENCES actor_context(id),
  occurred_at timestamptz NOT NULL,
  UNIQUE(operation_record_id),
  UNIQUE(workspace_id,id,charge_id,currency),
  CHECK((kind='payment' AND amount_minor>0 AND original_movement_id IS NULL) OR (kind='refund' AND amount_minor<0 AND reason IS NOT NULL) OR (kind='receipt_correction' AND reason IS NOT NULL AND original_movement_id IS NOT NULL))
);
CREATE INDEX movement_day ON money_movement(workspace_id,cash_day_id,method);
CREATE INDEX movement_charge ON money_movement(workspace_id,charge_id);

-- RefundAllocation; authorization family: finance
CREATE TABLE refund_allocation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  refund_id uuid NOT NULL,
  original_receipt_id uuid NOT NULL,
  charge_id uuid NOT NULL,
  currency char(3) NOT NULL,
  FOREIGN KEY(workspace_id,refund_id,charge_id,currency) REFERENCES money_movement(workspace_id,id,charge_id,currency),
  FOREIGN KEY(workspace_id,original_receipt_id,charge_id,currency) REFERENCES money_movement(workspace_id,id,charge_id,currency),
  amount_minor bigint NOT NULL CHECK(amount_minor>0),
  UNIQUE(refund_id,original_receipt_id),
  CHECK(refund_id<>original_receipt_id)
);


-- Receipt; authorization family: finance
CREATE TABLE receipt (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  movement_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,movement_id) REFERENCES money_movement(workspace_id,id),
  site_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,site_id) REFERENCES site(workspace_id,id),
  receipt_number text NOT NULL,
  snapshot jsonb NOT NULL,
  issued_by uuid NOT NULL REFERENCES account(id),
  UNIQUE(movement_id),
  UNIQUE(workspace_id,site_id,receipt_number)
);


-- CashClosure; authorization family: finance
CREATE TABLE cash_closure (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  cash_day_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,cash_day_id) REFERENCES cash_day(workspace_id,id),
  final_revision bigint NOT NULL,
  expected_cash_minor bigint NOT NULL,
  actual_cash_minor bigint NOT NULL CHECK(actual_cash_minor>=0),
  expected_card_minor bigint NOT NULL,
  actual_card_minor bigint NOT NULL CHECK(actual_card_minor>=0),
  reason text,
  actor_account_id uuid NOT NULL REFERENCES account(id),
  actor_context_id uuid NOT NULL REFERENCES actor_context(id),
  UNIQUE(cash_day_id),
  CHECK((expected_cash_minor=actual_cash_minor AND expected_card_minor=actual_card_minor) OR reason IS NOT NULL)
);


-- DomainEvent;

ALTER TABLE price_quote ENABLE ROW LEVEL SECURITY;
ALTER TABLE price_quote FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON price_quote TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE visit_charge ENABLE ROW LEVEL SECURITY;
ALTER TABLE visit_charge FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON visit_charge TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE charge_adjustment ENABLE ROW LEVEL SECURITY;
ALTER TABLE charge_adjustment FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON charge_adjustment TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE cash_day ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_day FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON cash_day TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE operation_record ENABLE ROW LEVEL SECURITY;
ALTER TABLE operation_record FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON operation_record TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE money_movement ENABLE ROW LEVEL SECURITY;
ALTER TABLE money_movement FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON money_movement TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE refund_allocation ENABLE ROW LEVEL SECURITY;
ALTER TABLE refund_allocation FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON refund_allocation TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE receipt ENABLE ROW LEVEL SECURITY;
ALTER TABLE receipt FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON receipt TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE cash_closure ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_closure FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON cash_closure TO arama_migration_owner USING (true) WITH CHECK (true);
