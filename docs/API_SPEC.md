# Proposed service contract

This is a handoff proposal for a future implementation. The prototype uses local services and makes no requests to these endpoints. The suggested prefix is `/v1`. Records below map to [DATA_MODELS.md](DATA_MODELS.md), with additional production identities, revisions and access checks.

## Request conventions

- Use JSON with UTF-8. Preserve Persian text. Use stable enum codes on the wire and map them to Persian strings in the client. Keep date-only values in ISO Gregorian form. Send a local date, time and IANA zone for scheduling, with `Asia/Tehran` as the initial zone. Return resolved instants with offsets for notifications.
- Derive the actor from the authenticated session. Evaluate access to the requested practice, patient, encounter and field visibility for each read and mutation. Scope any attachment access to the same relationship. Avoid sensitive data in URLs and telemetry. Use request bodies for name, phone and clinical searches.
- Send an `Idempotency-Key` on creates, assignment, reply, report submission, scheduling and change requests. Return the original successful result on a matching retry. Require `If-Match` on revision-sensitive changes. Return a new ETag after mutation.
- Collections return `items` and an opaque `nextCursor`. Use a consistent ordering with an ID tie breaker. Support bounded date windows and page sizes. The client should keep the selected tab, filters and unfinished input during a recoverable error.
- Suggested responses include 200 for reads and changes, 201 for creates, 202 for a pending request, 204 for a successful deletion or session end, and an actionable error body for failures. Use 401 for an expired session, 403 for denied actions, 404 for inaccessible resources whose existence should stay private, 409 for conflicting bookings, 412 for stale revisions, 422 for invalid fields and 429 for throttling.

## Identity and workspaces

| Method and path | Request and result |
| --- | --- |
| `POST /auth/challenges` | Send normalized phone and purpose. Return an opaque challenge ID, expiry and retry interval. Deliver the code separately. |
| `POST /auth/challenges/{id}/verify` | Verify a single-use code and establish a scoped therapist session. Enforce attempt limits and expiry. |
| `POST /auth/refresh`, `DELETE /auth/session` | Renew or revoke the current session. Biometric unlocking belongs to the device. Never upload biometric samples. |
| `GET /me`, `PATCH /me` | Retrieve or edit personal and professional details, age scope, specialties and preferred availability. |
| `GET /me/preferences`, `PATCH /me/preferences` | Calendar, notification and privacy settings. Keep local-only display settings device-scoped where appropriate. |
| `GET /me/subscription`, `POST /me/subscription/changes` | Return entitlements and accept a verified subscription change. Enforce entitlements on the server. |
| `GET /workspaces`, `GET /invitations` | Return personal practice, current memberships and pending invitations. Include effective permissions and approved center information. |
| `POST /invitations/{id}/decision` | Accept or decline a valid invitation. Grant only the approved membership on acceptance. |
| `PATCH /workspaces/{id}/schedule` | Update shifts, day-specific windows and travel buffer. Check existing sessions and return affected dates for review. |
| `POST /workspaces/{id}/availability` | Return bookable windows for a practitioner, date range, visit mode and duration. Suppress details of personal blocks and external commitments. |

## Scheduling

| Method and path | Request and result |
| --- | --- |
| `GET /appointments` | Range, source filter, optional patient and cursor. Return only permitted sessions and their current status, recurrence and reminder metadata. |
| `POST /appointments/preview` | Preview a proposed slot or series. Return applicable travel requirements, availability failures and alternative slots without cross-practice details. |
| `POST /appointments`, `PATCH /appointments/{id}` | Create or change a private or explicitly delegated booking. Validate the entire series in one transaction. |
| `POST /appointments/{id}/status` | Record an allowed transition such as confirmation, start, completion, cancellation or nonattendance. Record actor and event time. |
| `POST /workspaces/{id}/booking-requests` | Submit a proposed clinic booking or change with an optional existing appointment ID. Return a pending request. |
| `GET /booking-requests/{id}` | Return pending, approved, rejected or withdrawn status. Recheck availability upon approval. |
| `GET /blocks`, `POST /blocks`, `PATCH /blocks/{id}`, `DELETE /blocks/{id}` | Manage therapist-only unavailable intervals. A clinic availability response may expose the unavailable time only. |

Use half-open intervals. Check appointments and personal blocks across the entire therapist calendar, independent of the current UI filter. Include travel before and after the candidate. A series edit includes the selected occurrence ID and scope `one`, `later` or `all`. Preserve completed and canceled history. Revalidate under a calendar revision lock before committing. A preview is advisory. Return a 409 and conflict-free alternatives if another booking wins the slot.

Example private booking request with synthetic identifiers

```json
{
  "workspaceId": "private",
  "patientId": "demo-3",
  "date": "2027-01-03",
  "time": "13:30",
  "timeZone": "Asia/Tehran",
  "durationMinutes": 45,
  "visit": "home",
  "reminderMinutes": 15,
  "recurrence": {"frequency": "weekly", "interval": 1, "count": 4}
}
```

## Directory, care plans and exercise library

| Method and path | Request and result |
| --- | --- |
| `POST /patients/search` | Search name or contact, workspace, age range in months, category, follow-up, archive and plan state. Return a minimal directory projection. |
| `POST /patients`, `GET /patients/{id}`, `PATCH /patients/{id}` | Create, retrieve or edit an authorized record. Support date of birth or age and unit at a recorded date, optional caregiver details and assessment. |
| `POST /patients/{id}/archive`, `POST /patients/{id}/restore` | Change directory visibility while preserving appointments, history and assigned work. Return outstanding obligations. |
| `GET /patients/{id}/notes`, `POST /patients/{id}/notes`, `PATCH /notes/{id}` | Private by default. Validate any encounter belongs to the same patient. Preserve edit history. Require explicit permission and confirmation for sharing. |
| `GET /patients/{id}/goals`, `POST /patients/{id}/goals`, `POST /goals/{id}/assessments` | Manage dated objectives, clinical observations and explicit clinician-assigned progress stages. |
| `POST /exercises/search`, `POST /exercises`, `PATCH /exercises/{id}` | Search catalog, recent and favorite activity. Create or edit authorized personal definitions with age limits, difficulty and references to approved media. |
| `PUT /me/favorites/{exerciseId}`, `DELETE /me/favorites/{exerciseId}` | Toggle an exercise favorite independent of its public definition. |
| `GET /plans`, `GET /plans/{id}` | Filter by patient, status and effective dates. Include revision, ordered items, schedules and visible media references. |
| `POST /plans`, `PATCH /plans/{id}` | Save an incomplete draft, plan revision or reusable template. Strip patient links and personalized material from templates. |
| `POST /plans/{id}/preview`, `POST /plans/{id}/assign` | Resolve the expected daily tasks, validate patient and item references, then atomically create an assigned revision. Return next occurrence and any warnings. |
| `POST /plans/{id}/duplicate`, `POST /plans/{id}/renew` | Create a fresh draft or extend the intended plan from a reviewed effective date. Preserve prior reports and historical schedules. |

## Outcomes, messages and attachments

| Method and path | Request and result |
| --- | --- |
| `GET /patients/{id}/occurrences` | Return prescribed exercise dates and report state, including missing entries. Each task carries an immutable plan revision and item ID. |
| `PUT /occurrences/{id}/outcome` | Write one explicit independent, assisted, partial, unable or skipped outcome with reporter and source. Correct through a versioned amendment. A missing result is distinct from a skipped one. |
| `GET /patients/{id}/progress` | Supply inclusive date range and optional comparison. Return completion, response, missing and attendance counts, exercise detail, goal observations and groupings. Apply the definitions in [PATIENTS.md](PATIENTS.md). |
| `POST /patients/{id}/exports` | Enforce export permission, record format and field selection, create a time-limited download and audit the action. Exclude private notes and contact data by default. |
| `GET /follow-ups`, `GET /follow-ups/{id}`, `PATCH /follow-ups/{id}` | Filter by patient, unread state, type and due date. Mark reviewed without modifying outcomes. |
| `POST /conversations/{id}/messages` | Send an authorized reply to a patient or verified caregiver. Return stable message ID, timestamp and delivery state. |
| `POST /reminders`, `PATCH /reminders/{id}`, `DELETE /reminders/{id}` | Schedule, reschedule or cancel a reminder. Respect channel consent, privacy settings and timezone. |
| `POST /attachments`, `POST /attachments/{id}/complete` | Initiate a scoped upload, validate size and detected type, quarantine for inspection and return a media reference once accepted. |
| `GET /attachments/{id}/access`, `DELETE /attachments/{id}` | Reauthorize each download. Issue short-lived access and retain or remove according to ownership and retention policy. |

Example booking conflict visible to an authorized requester

```json
{
  "code": "slot_unavailable",
  "message": "این بازه در دسترس نیست. زمان دیگری را انتخاب کنید.",
  "fields": {"time": "unavailable"},
  "alternatives": [{"date": "2027-01-03", "time": "15:00"}],
  "retryable": false
}
```

## Access boundaries and recovery

A therapist can reach their permitted caseload and manage private work directly. Reception manages its own clinic bookings. A clinic administrator sees only its appointments and eligible availability. A foreign event must never reveal an identifier, patient, source, reason or location. A patient or verified caregiver can receive deliberately shared material and submit their own reports within an active care relationship. Therapist-private notes, goal observations and unrelated cases stay outside this projection.

For a real mobile client, keep any authorized offline cache isolated per account. Queue writes with a client operation ID, base revision, dependencies and retry state. On reconnect, refresh membership and reconcile changes before replay. Present conflicting clinical revisions to the author. Never silently overwrite a clinical record or promise a booking before server confirmation. Revoke local access when the session or membership ends. Validate authentication, authorization, retention, recovery and release policies separately before using real data.
