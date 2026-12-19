# Interaction, permissions and validation

## Authority model

Only the therapist is interactive in this prototype. The remaining roles describe requirements for the future service.

| Role | Scope | Permitted action | Excluded |
| --- | --- | --- | --- |
| Therapist, personal practice | Own authorized caseload | Create and manage visits, care plans, outcomes, files, personal blocks and notes | Other therapists' records |
| Therapist, clinic | Assigned patients and center schedule | Record attendance, manage care, request timing changes where permitted | Unilateral reception-managed booking changes or membership privilege changes |
| Reception / clinic admin | Their own center and eligible availability | Manage that center's bookings and review requests | Other centers' visits, private patients, private notes, personal block reasons, cross-center travel details |
| Patient | Their published program and explicitly shared material | Submit outcomes and comments following identity verification | Drafts, templates, private assessments and other patients |
| Caregiver | Authorized dependent and limited consent scope | Submit feedback on behalf of that dependent | Unrelated profiles and practitioner-only content |

A filter changes presentation only. The future service must enforce authorization on every read, download, write and export. The preview of reception visibility is illustrative. Local browser state is inspectable by the device owner.

## Rules by domain

| Event | Decision | Where to verify |
| --- | --- | --- |
| Sign-in and subscription | Demo number, OTP, preference toggles and biometric confirmation operate locally | [Account](ACCOUNT.md) |
| Patient creation | Name, age or birth date, center and category. Guardian, contact and clinical detail sections are progressive | [Patients](PATIENTS.md) |
| Booking | Check all occupied intervals, availability, travel and series scope independently of display filters. Pending requests have no capacity effect | [Scheduling](CALENDAR.md) |
| Plan assignment | Validate patient, goal, dates, selection and a feasible weekday. Copying strips personal item instructions. Keep draft separate from live data | [Plans](PLANS.md) |
| Adherence | Full independent or assisted outcomes divided by reports received. Show no value if no reports. Count missing tasks separately. Never advance clinical goals automatically | [Outcome model](PATIENTS.md) |
| Communication | Separate review state from measured outcomes. Simulated replies stay on the device. Future reminders have their own group | [Follow-ups](FOLLOWUPS.md) |
| Notes and files | Clinical notes start private. Shared notes require confirmation. Media has a local reference independent of JSON | [Files](PATIENTS.md) |
| Empty or offline | Use an empty explanation and next action where applicable. A local save failure shows a persistent warning. The offline switch demonstrates the state without contacting a server | [Storage](DEVELOPER_HANDOFF.md) |

## Failure and confirmation

Show a field message near the error, or a contextual explanation beside the action. Keep the entered values available for correction. The user can retry without retyping the whole form. Confirmation sheets retain the underlying context and show a distinct destructive action. A toast acknowledges local changes and clears on the next tap or after 2.6 seconds. A status message is never proof of a server-side operation.
