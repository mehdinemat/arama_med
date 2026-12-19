# Screen inventory and navigation

The route registry is [routes.tsx](../apps/therapist/src/navigation/routes.tsx). All labels are Persian in the prototype. The navigation shell renders a single mobile column. The route stack is internal to the app. A screen behind a detail stays mounted and hidden to preserve filters, input and scroll position. Switching primary tabs retains mounted roots and their local state. Explicitly opening today from Home resets the agenda. A repeated tab tap scrolls to the top. A drill-down pushes a route. A completed create action replaces the form or returns to its caller. The central plus is an action, with no tab history of its own.

| Family and route keys | Entry and variants | Reference |
| --- | --- | --- |
| home | Greeting, current date, next appointment, day preview, pending tasks, weekly completion | [Home](../screenshots/home.png) |
| Navigation overlay | New patient, appointment, plan, exercise, note or reminder | [Quick add](../screenshots/quick-actions.png) |
| splash, welcome, phone, otp | More → walkthrough, or sign out → welcome | [Welcome](../screenshots/welcome.png) |
| setup, specialties, hours, practice | Identity, clinical focus, preferred ages, workweek and center | [Professional setup](../screenshots/specialties.png) |
| calendar | Day, week, month, source filters, free slots and pending requests | [Month](../screenshots/calendar-month.png) |
| appointment, appointmentForm | Detail, status, reminder, change request, series choice, visit editor | [Scope](../screenshots/series-options.png) |
| patients, patientForm | Directory, filters, archived list, identity, contact and clinical intake | [Directory](../screenshots/patients.png) |
| patient | Overview, programs, sessions, progress, exercises, notes, files, archive, contact and communications | [Overview](../screenshots/profile.png) |
| noteForm | Clinical, general or appointment-linked note. Private by default | [Note](../screenshots/new-note.png) |
| reports with mode summary | Workspace totals and individual links ordered by missing reports | [Weekly overview](../screenshots/summary.png) |
| reports, progress | Patient selection, adherence chart, period comparison, outcomes, goals, attendance, CSV | [Progress](../screenshots/reports.png) |
| plans, plan | Active, draft, template, ended. Review, edit, renew, copy or save | [Detail](../screenshots/plan.png) |
| planForm | General, exercise choice, week and dosage, final preview | [Week](../screenshots/plan-3-schedule.png) |
| library, exercise, exerciseForm | Categories, filters, recent, favorites, personal, preview, media, authoring | [Library](../screenshots/library.png) |
| notifications, followups, feedback, reminder | Bell or More → triage, patient history, simulated attachments, replies, review and scheduling | [Inbox](../screenshots/followups.png) |
| clinics, clinic, invite, blockForm | Switch workspace, edit availability and color, preview receptionist access, invitations and time blocks | [Centers](../screenshots/clinics.png) |
| more, profile, settings | Tools, personal details, privacy, notifications, preferences, support and sign-out | [More](../screenshots/more.png) |

### Shared behaviors

The upper-right arrow pops a detail. Multi-stage editors first move to the prior step. Escape closes the active sheet or follows the visible back action. Swipe down on a sheet header to dismiss it. The calendar also accepts horizontal swipes. Date and time fields open dedicated sheets. Confirmations use a separate sheet above the active context. On the web, browser Back navigates outside this document. The application uses its own arrows and has no URL-based deep links.
