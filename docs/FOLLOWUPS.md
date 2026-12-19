# Follow-ups and communication

The therapist can open a specific action from Home, review the entire inbox in More or open a single patient's history from their profile. A separate bell view summarizes items eligible for alerts.

| Route | Behavior |
| --- | --- |
| `followups` | Optional `patientId` selects a history. Otherwise the active workspace and personal reminders determine visibility. The `tab` parameter accepts all, unread, feedback, message, reminder, missed, renew or read. The list groups pending events, future reminders and reviewed events. |
| `feedback` | An `id` opens a detail. The patient row opens their profile. Interactive attachments, replies, scheduling, progress, renewal and review controls vary by event type. |
| `reminder` | Optional `patientId` prefills an individual follow-up. An existing reminder `id` allows edits. The date and time pickers use the shared Jalali and 24-hour controls. |
| `notifications` | The bell opens the next eligible session reminder, pending clinic invitation and unresolved events. Settings control the master view, incoming messages and session reminder visibility. The full inbox remains accessible when alerts are off. |

## State transitions and validation

- Viewing an event keeps it pending. The therapist can mark it reviewed and later return it to the queue. Replying records the response locally and marks the event reviewed.
- A reply needs nonblank text, up to 1,000 characters. Additional replies append to the existing text. There is no transmission to a patient, caregiver or clinic.
- A reminder requires a title of 1–80 characters after trimming, a valid local date and a time after the demo clock of 09:41 today. A patient and a note of up to 500 characters are optional. A blank patient ID indicates a personal reminder. Creating or editing a reminder places it in the scheduled group. Deletion requires confirmation.
- The inbox links renewal alerts to the active treatment plan. A missed-exercise message is a communication record. Only explicit result entries affect exercise statistics. Unreported exercises are distinct from reported omissions.
- The privacy display hides patient names, portraits, message content, replies and attachments in this module. The display is for discreet viewing. The browser store contains synthetic plain-text data.

## Demonstration fixtures

Open the first item, `f2`, for a sample picture of a buttoning exercise. Open the caregiver message `f3` for a six-second, user-controlled card exercise with pause, play, replay and scrubbing. Both use illustrative artwork. The prototype simulates media feedback without storing real photos or video recordings. Exercise authoring separately supports user-selected local files.

The local fixtures seed a pending renewal and a caregiver's account of a missed exercise. No recurring alert generator, OS notification scheduler, external messaging, delivery acknowledgments or caregiver verification service runs in this prototype. Production needs individual message IDs, verified relationships, secure attachments, separate clinical-event and reminder records, channel consent and timezone-aware dispatch.

The grouped Home link passes mode `pending`. Its combined `inbox` filter includes messages and exercise feedback with the same workspace and due rules as Home. Changing the category or expanding to the whole group clears the pending shortcut. A single item opens its detail.
