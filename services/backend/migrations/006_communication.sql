-- Derived from B05 schema reference; forward-only.
SET LOCAL search_path = arama, arama_ext, pg_catalog;

CREATE TABLE conversation (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  case_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,case_id) REFERENCES care_case(workspace_id,id),
  purpose text NOT NULL,
  state text NOT NULL CHECK (state IN ('active', 'closed')),
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0)
);


-- ConversationParticipant; authorization family: conversation
CREATE TABLE conversation_participant (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  conversation_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,conversation_id) REFERENCES conversation(workspace_id,id),
  account_id uuid NOT NULL REFERENCES account(id),
  patient_grant_id uuid REFERENCES patient_access_grant(id),
  team_assignment_id uuid,
  FOREIGN KEY(workspace_id,team_assignment_id) REFERENCES care_team_assignment(workspace_id,id),
  valid_from timestamptz NOT NULL DEFAULT now(),
  valid_until timestamptz,
  CHECK(valid_until IS NULL OR valid_until > valid_from),
  revoked_at timestamptz,
  CHECK(num_nonnulls(patient_grant_id,team_assignment_id)=1)
);


-- Message; authorization family: conversation
CREATE TABLE message (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  conversation_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,conversation_id) REFERENCES conversation(workspace_id,id),
  sender_id uuid NOT NULL REFERENCES account(id),
  sender_context_id uuid NOT NULL REFERENCES actor_context(id),
  kind text NOT NULL CHECK (kind IN ('text', 'media', 'system')),
  body text
);
CREATE INDEX message_page ON message(workspace_id,conversation_id,created_at,id);

-- MessageReceipt; authorization family: conversation
CREATE TABLE message_receipt (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  message_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,message_id) REFERENCES message(workspace_id,id),
  recipient_id uuid NOT NULL REFERENCES account(id),
  delivered_at timestamptz,
  read_at timestamptz,
  UNIQUE(message_id,recipient_id)
);


-- FollowUpTask; authorization family: clinical
CREATE TABLE followup_task (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  workspace_id uuid NOT NULL REFERENCES workspace(id),
  UNIQUE(workspace_id,id),
  case_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,case_id) REFERENCES care_case(workspace_id,id),
  assignment_id uuid NOT NULL,
  FOREIGN KEY(workspace_id,assignment_id) REFERENCES care_team_assignment(workspace_id,id),
  source_kind text NOT NULL,
  source_id uuid NOT NULL,
  due_at timestamptz NOT NULL,
  state text NOT NULL CHECK (state IN ('pending', 'reviewed', 'completed', 'dismissed')),
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0)
);


-- Reminder; authorization family: reminder
CREATE TABLE reminder (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  creator_id uuid NOT NULL REFERENCES account(id),
  workspace_id uuid REFERENCES workspace(id),
  appointment_id uuid REFERENCES appointment(id),
  plan_id uuid REFERENCES treatment_plan(id),
  scheduled_at timestamptz NOT NULL,
  timezone text NOT NULL,
  state text NOT NULL CHECK (state IN ('scheduled', 'cancelled', 'delivered', 'failed')),
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0),
  CHECK(num_nonnulls(appointment_id,plan_id)<=1)
);


-- Attachment; authorization family: asset
CREATE TABLE attachment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  uploader_id uuid NOT NULL REFERENCES account(id),
  storage_key text NOT NULL UNIQUE,
  intent_workspace_id uuid REFERENCES workspace(id),
  intent_kind text NOT NULL CHECK(intent_kind IN ('conversation','note_revision','message','exercise_version','prescription_item','record')),
  intent_source_id uuid NOT NULL,
  upload_expires_at timestamptz NOT NULL,
  expected_bytes bigint NOT NULL CHECK(expected_bytes>0),
  detected_mime text,
  checksum bytea,
  state text NOT NULL CHECK (state IN ('pending', 'accepted', 'rejected', 'revoked')),
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0)
);


-- AttachmentLink; authorization family: asset_link
CREATE TABLE attachment_link (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  attachment_id uuid NOT NULL REFERENCES attachment(id),
  workspace_id uuid REFERENCES workspace(id),
  linked_by uuid NOT NULL REFERENCES account(id),
  note_revision_id uuid REFERENCES note_revision(id),
  message_id uuid REFERENCES message(id),
  exercise_version_id uuid REFERENCES exercise_version(id),
  prescription_item_id uuid REFERENCES prescription_item(id),
  record_id uuid REFERENCES patient_record(id),
  FOREIGN KEY(workspace_id,note_revision_id) REFERENCES note_revision(workspace_id,id),
  FOREIGN KEY(workspace_id,message_id) REFERENCES message(workspace_id,id),
  FOREIGN KEY(workspace_id,prescription_item_id) REFERENCES prescription_item(workspace_id,id),
  FOREIGN KEY(workspace_id,record_id) REFERENCES patient_record(workspace_id,id),
  CHECK(num_nonnulls(note_revision_id,message_id,exercise_version_id,prescription_item_id,record_id)=1),
  CHECK(workspace_id IS NOT NULL OR exercise_version_id IS NOT NULL),
  revoked_at timestamptz
);


-- NotificationPreference; authorization family: self
CREATE TABLE notification_preference (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  account_id uuid NOT NULL REFERENCES account(id),
  event_type text NOT NULL,
  channel text NOT NULL CHECK (channel IN ('in_app', 'push', 'sms')),
  enabled boolean NOT NULL,
  revision bigint NOT NULL DEFAULT 1 CHECK(revision > 0),
  UNIQUE(account_id,event_type,channel)
);


-- Notification; authorization family: self
CREATE TABLE notification (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  recipient_id uuid NOT NULL REFERENCES account(id),
  event_id uuid NOT NULL,
  category text NOT NULL,
  resource_id uuid NOT NULL,
  read_at timestamptz,
  UNIQUE(event_id,recipient_id,category)
);


-- DeliveryAttempt; authorization family: worker
CREATE TABLE delivery_attempt (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  notification_id uuid REFERENCES notification(id),
  message_id uuid REFERENCES message(id),
  channel text NOT NULL CHECK (channel IN ('in_app', 'push', 'sms')),
  attempt_no integer NOT NULL CHECK(attempt_no>0),
  state text NOT NULL,
  provider_ref text,
  CHECK(num_nonnulls(notification_id,message_id)=1),
  UNIQUE(notification_id,channel,attempt_no),
  UNIQUE(message_id,channel,attempt_no)
);


-- PriceQuote;

ALTER TABLE conversation ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversation FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON conversation TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE conversation_participant ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversation_participant FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON conversation_participant TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE message ENABLE ROW LEVEL SECURITY;
ALTER TABLE message FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON message TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE message_receipt ENABLE ROW LEVEL SECURITY;
ALTER TABLE message_receipt FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON message_receipt TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE followup_task ENABLE ROW LEVEL SECURITY;
ALTER TABLE followup_task FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON followup_task TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE reminder ENABLE ROW LEVEL SECURITY;
ALTER TABLE reminder FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON reminder TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE attachment ENABLE ROW LEVEL SECURITY;
ALTER TABLE attachment FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON attachment TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE attachment_link ENABLE ROW LEVEL SECURITY;
ALTER TABLE attachment_link FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON attachment_link TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE notification_preference ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_preference FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON notification_preference TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE notification ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON notification TO arama_migration_owner USING (true) WITH CHECK (true);
ALTER TABLE delivery_attempt ENABLE ROW LEVEL SECURITY;
ALTER TABLE delivery_attempt FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner_access ON delivery_attempt TO arama_migration_owner USING (true) WITH CHECK (true);
