# Scheduling and workspaces

The schedule belongs to one therapist. Every view reads the same appointments. A filter narrows the visible agenda. Conflict checks always include the entire schedule, including other centers and personal blocks. A blocked slot must never reveal a different workspace's patient identity to clinic staff.

## Calendar

- Start in جلسات. Switch between روزانه, هفتگی and ماهانه. The week runs Saturday through Friday. Horizontal gestures and the visible arrows both allow changing periods. Today returns to the current Persian date. Selecting a day in the month opens its agenda.
- A colored mark and a text label identify a workspace. Status is a separate label. A canceled session remains visible in the history and no longer occupies a time slot.
- Open a session to inspect time, duration, patient, site, recurrence, reminder and status. Use the patient link for the full record.
- A private session can be created and changed by the therapist. Choose a patient and date, choose a time and duration, review the visit type and reminder, then save. For a repeating series select the intended scope before editing. Check the complete set of proposed occurrences before committing any change.
- A reception-managed appointment uses a request. A pending request must not silently change the confirmed schedule. The prototype stores requests on the device. There is no receptionist service.

## Availability

Use local wall-clock minutes for scheduling. Intervals are half open. A session ending at ۱۰:۰۰ permits another to start there when no travel time applies. A different physical workspace requires a transfer interval. A transfer check applies on both sides of an insertion. The user-facing reason for a conflict describes time and availability, without copying another patient's record into the request.

Workspace colors and filters have no security meaning. In production, derive ownership from the authenticated session and server-side membership. An administrator can see their clinic's own sessions and eligible free/busy windows. Exclude other workspaces' names, details, event identifiers, notes, source, patient IDs and exact travel paths. Serialize booking and recurrence changes against the therapist's calendar, reject stale revisions and return actionable alternatives. Use timezone Asia/Tehran and a versioned recurrence contract. Deliver reminders through a consent-aware service. The local prototype does not deliver push notifications.

## Screen implementation

| Route | Behavior |
| --- | --- |
| calendar | Local filter, day/week/month, period navigation, slots, patient timeline, pending requests |
| appointment | Patient link, status, reminder, private edits, requests, recurrence scope and session notes |
| appointmentForm | New booking or scoped edit. Patient selection sets the source. |
| clinics | Workspace switch, invitations, closed intervals and privacy policy |
| clinic | Center color, access summary, privacy preview, per-day availability and transfer time |
| blockForm | Create, update and remove a personal block across centers |
| invite | Review or reject the invitation. After rejection the sample re-entry code is 1405. |

## Validation and permissions

- Days use ISO dates internally, Jalali display, 24-hour HH:mm values and Saturday index zero. Slot suggestions advance by 15 minutes. A free-slot preview assumes a 45-minute session unless a different duration is chosen in the editor.
- Booking requires an active patient, current or later date and an interval inside the selected shift. Home visits require a nonempty address. Online sessions do not add a travel interval. Adjacent in-person sessions in different workspaces require the greater of their configured buffers.
- Each proposal is checked against all remaining appointments and blocks as well as earlier proposals in the same submission. On conflict the entire update is rejected. Canceled sessions and no-shows do not occupy a slot. Personal blocks must not intersect occupied intervals or each other.
- New recurrence options are every day, every week and every two weeks, with two through twelve occurrences. A series is stored as individual appointments sharing a series ID. A date edit shifts affected occurrences by the same day delta. Completed, canceled and missed sessions are excluded from bulk edits. The prototype edits these rows directly without modeling RFC 5545 exceptions.
- مهر delegates change requests to therapists. امید permits attendance recording but reserves scheduling for reception. Private appointments are therapist-managed. Joining نوین adds a receptionist-managed center. Membership permissions are read-only to the therapist. A new clinic request stays in bookingRequests, outside the agenda and capacity calculation. An existing appointment may hold a pending request string. No server advances or approves these states.
- Workspace settings allow selecting working days, one continuous shift per day, a source color and a transfer buffer. Existing sessions remain unchanged after a shift edit. Preview the clinic-visible appointments and available windows from the clinic settings. This is a therapist-side disclosure preview. No clinic panel is provided.
- The demo clock used for same-day free-slot suggestions is 09:41. The sample appointments are generated relative to the device date. The demo status picker permits trying attendance states without waiting for the session to begin.

### Visit shortcuts

The first four available starts are shown for an eligible new booking after patient selection. The full list remains available. Changing the date retains a valid start or selects the first available alternative for a new appointment. Edit mode preserves the time. Revalidate on commit. Today's outstanding visits expose start and finish directly. Starting a second in-progress visit on the same local date is blocked across workspaces. Changing attendance grants no additional scheduling permissions.
