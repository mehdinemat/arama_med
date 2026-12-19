# Arama data models

The interactive prototype uses an in-memory `DB` with local persistence. Its authoritative definitions are in [packages/types/index.ts](../packages/types/index.ts), [patient services](../packages/services/src/patients.ts) and [scheduling services](../packages/services/src/calendar.ts). Components read through [useApp](../apps/therapist/src/hooks/useApp.ts) and replace changed top-level collections. Keep the service functions separate from platform-specific storage and controls when moving to Expo.

## Conventions

- IDs and references are strings. Reference equality is exact. IDs generated on the device serve the demo only. A production service should assign stable server IDs and reconcile offline client IDs.
- Date-only values use Gregorian `YYYY-MM-DD` strings internally. Time strings use local `HH:mm` on a 24-hour clock. UI conversion to Solar Hijri dates and Persian numerals lives in [utils](../packages/utils/index.ts). Weekday arrays use Saturday 0 through Friday 6. Durations, reminders and transfer intervals use minutes.
- Contact numbers use strings with the leading zero preserved. Ages carry units. Exercise bounds use months. Optional values can be absent, and a form may save an empty string. Avoid interpreting missing data as a zero, failed outcome or false clinical finding.
- The demo uses a device-local date and sample schedule time. Production should retain the clinic time zone and use server-authoritative instants for scheduling, notifications and audit events. Default proposed zone is `Asia/Tehran`.

## Account and practice records

| DB member | Type | Structure and responsibility |
| --- | --- | --- |
| `profile` | Profile | Therapist name, phone, optional professional code, specialties, optional categories, age limits and optional unit, working weekdays, start and end. |
| `settings` | Settings | Privacy display, offline simulation, biometric preference, default day/week/month view, notifications, messages, reminders and subscription flags. |
| `workspace` | string | Selected clinic ID, `private` or `all`. A view filter has no authorization effect. |
| `clinics` | Clinic[] | ID, name, display color, weekday shifts, default start/end, optional per-day hours, travel buffer, direct edit and optional request flags. Personal practice has ID `private`. |
| `inviteStatus` | string | One sample invitation with pending, accepted and declined states. |
| `loggedOut` | optional boolean | Prototype sign-in state. No credentials or real session tokens. |

## Care records

| DB member | Type | Relationships and constraints |
| --- | --- | --- |
| `patients` | Patient[] | Each record has an ID, name, numeric age and unit, clinic reference, category and phone string. Optional birth date, gender, caregiver and phone, assessment, line-separated goals, private note, portrait index and archive flag. |
| `appointments` | Appointment[] | Links one patient and one practice. Stores date, start time, duration, status, location, optional visit mode, reminder offset, series ID and request text. Each recurring occurrence has a distinct ID. |
| `bookingRequests` | Appointment[] | Proposed reception-managed bookings pending separate approval. Keep separate from occupied slots. |
| `blocks` | Block[] | Personal unavailable time with ID, date, time, duration and private reason. Occupies the therapist's calendar across workspaces. |
| `exercises` | Exercise[] | ID, title, category, default duration, difficulty, instructions and inclusive age bounds. Optional favorite, recent rank, personal flag and media reference. |
| `plans` | Plan[] | ID, patient reference, title, goal, inclusive start/end dates, ordered items, status and optional source ID for an edited draft. Templates use an empty patient reference. Drafts may be incomplete. |
| `reports` | Report[] | Links a patient, plan, exercise and local exercise date to one explicit outcome. Demo ID joins plan ID, exercise ID and date with a colon. Missing reports are synthesized from the schedule when viewed. |
| `notes` | Note[] | ID, patient, date, body and explicit sharing flag. A session link is optional. Goal assessment entries add the goal text and clinical stage and remain private. |
| `files` | PatientFile[] | ID, patient, display name, date, MIME type, byte count and `data` holding a local IndexedDB key. |
| `feedback` | Feedback[] | ID, patient, title, body, date, read state, sender, optional media, reply and time. Kinds are message, missed, renew, feedback and reminder. |

A PlanItem references its exercise and stores the ordered plan's patient-specific weekdays, duration, repetitions, difficulty, instructions and optional media key. An exercise appears once per plan. An active plan with a future start contributes no current tasks. Ended programs retain history. Multiple plans can coexist. See [PLANS.md](PLANS.md) for duplication, drafts and renewal.

Appointment status values are زمان‌بندی شده, تأیید شده, در حال برگزاری, انجام شده, لغو شده and عدم حضور. Visit modes are حضوری, آنلاین and منزل مراجع. [CALENDAR.md](CALENDAR.md) covers scope and busy-time rules. [PATIENTS.md](PATIENTS.md) defines the six outcome values and separates adherence from goal assessment.

## Fixtures and persistence

- [Fictional patient fixtures](../packages/services/data/patients.json) include infants, school-age children, a teenager, adults and older people. [Exercise fixtures](../packages/services/data/exercises.json) provide reusable examples.
- `calendarSeed()` generates example schedules relative to the device date. `planSeed()` creates programs and a reusable template. `patientSeed()` generates deterministic fictional reports for those seed programs. Newly created records do not receive sample outcomes.
- The structured DB can be serialized as JSON. Uploaded blobs are separate. [Attachment helpers](../packages/services/src/plans.ts) use IndexedDB database `arama-attachments`, object store `media`. Copying JSON alone cannot transport local files. Browser storage may vary by origin, file path and privacy settings.
- Route and Params describe UI navigation. Values such as tab, mode, patientId, date, exerciseId and planId are navigation context and should stay out of persisted clinical records.

## Production migration

Introduce explicit identities for the therapist, practice membership, patient-care relationship, caregiver authorization, goal, assessment, series, plan revision, plan item, prescribed occurrence, outcome event and attachment. Store stable language-independent enum codes, effective dates, author, timestamps and revision on clinical writes. Snapshot each assigned program and its content so later edits preserve historical denominators. Keep private therapist records and shared material in separate access-controlled projections. Audit sensitive reads, exports and permission changes. The [proposed API](API_SPEC.md) describes the service boundaries. The prototype has no server, secure clinical storage or synchronization.
