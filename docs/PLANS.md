# Treatment programs and exercise library

A therapist builds one ordered program for one patient. The schedule repeats each week from the first date through the last date, including both dates. Individual exercises can run on different weekdays, including daily. Week indices run from Saturday (0) to Friday (6). The review screen shows a typical full week in minutes, including repetitions. It describes a prescription only. Progress comes from separate patient reports.

## Screens and routes

| Route | Entry and behavior |
| --- | --- |
| `plans` | Browse active or upcoming programs, drafts, templates, and ended programs. Search by patient or title. Optional `tab` selects a group and `patientId` limits patient assignments. |
| `plan` | Open a plan by `id`. Expand exercises, read instructions, open progress, continue a draft, edit, renew, duplicate, save a template, or use an existing template. Drafts and templates can be deleted after confirmation. |
| `planForm` | Create a program. Optional `patientId` preselects a patient. Optional `exerciseId` starts with a library exercise. Supply an existing `id` to edit or continue, or add `mode` equal to `duplicate` or `renew`. |
| `library` | Search titles and groups. Combine favorites, recent use or personal exercises with category, difficulty, and age filters. A heart toggles favorite status. |
| `exercise` | Review illustration or attachment, age, instructions, difficulty and duration. Begin a plan from this exercise. Personal entries are editable. |
| `exerciseForm` | Add a personal exercise or edit an existing one by `id`. An embedded editor also works within step two of the builder. |

## Assignment walkthrough

1. Open **ساخت برنامه درمانی** from a patient or Quick Add. Select an active patient, title, treatment objective and dates. A new program defaults to four weeks. A preset changes the interval relative to the chosen start. An existing template can supply the title, goal, timing and exercises.
2. Choose **انتخاب تمرین‌ها**. Tap a tile for its preview or its plus to select directly. Selection survives searches and filters. **تمرین جدید** adds a new library entry and immediately selects it.
3. Choose **زمان‌بندی تمرین‌ها**. Exercise defaults are Saturday, Monday and Wednesday, one repetition, with the library duration and difficulty. Switch to daily or choose weekdays for all. Tap each exercise to override its schedule, minutes per repetition, repetitions per day, difficulty, personalized instructions and media. Reorder using **تغییر ترتیب** and the arrow controls.
4. Choose **پیش‌نمایش برنامه**. Check the patient, date interval, workload by weekday, order and individual details. Save a reusable template if desired. Choose **اختصاص برنامه** and confirm to update local state. Review outcomes through **روند پیشرفت**. No family notification is sent.
5. Save a draft at any stage, including an incomplete form. A draft of a live program gets its own ID and retains `sourceId`. Confirming it updates the original plan and removes the draft. Renewal suggests an end 28 days after the later of the previous end and today. Duplication creates a new ID, shifts the date interval to today, and leaves the source unchanged.

## Rules and validation

- Program titles allow 70 characters, goals 600. Assignment requires nonblank values, an active patient, an ordered date interval ending today or later, and at least one exercise. Each exercise must have at least one scheduled day within the interval. Scheduling values are 1–120 minutes per repetition and 1–30 repetitions per day. Personalized instructions allow 800 characters. These bounds are prototype input choices.
- Exercise titles allow 55 characters and instructions 1,200. Both must contain visible text. Select one of 11 categories, a difficulty, a whole-minute duration and two inclusive age limits. Ages must be ordered, within 0–120 years or 0–1,440 months. Store ages in months. Search ranges use interval overlap. An age mismatch raises a visible review warning. The therapist retains the assignment decision.
- Library items are unique by ID within a plan. Assigning updates the recent-use ordering. The general method comes from the referenced exercise. Duration, repetition count, difficulty, weekdays, additional instructions and media are stored per item.
- Templates are independent of patients. Copying and templating discard personalized item notes and reset media to the library defaults. The therapist must remove identifying text from free-form titles and goals. Restrict reuse of any identifying media in a real system.
- Assignment and renewal change local data. A current program can coexist with another. The patient profile derives scheduled tasks and actual reports separately. A new assignment never creates positive outcomes.

## Implementation and limitations

- `apps/therapist/src/screens/Plans.tsx` and `plans.css` contain the views, accessible selection controls, editor sheets and progress indicator. `packages/services/src/plans.ts` holds filtering, validation, scheduling defaults, plan lifecycle, initial records and attachment storage. `packages/services/data/exercises.json` links 12 fictional activities to editable SVG files by matching ID and basename under `packages/theme/assets/exercises/`.
- Attachment IDs resolve to files in IndexedDB database `arama-attachments`, store `media`. Supported selections include JPEG, PNG, WebP, MP4, WebM and QuickTime, up to 20 MiB. Playback depends on browser codecs. IndexedDB may be blocked by browser privacy settings or local file policies. Files remain in that browser profile. Removing an attachment reference does not garbage-collect the blob. Use synthetic media only.
- The exercise library, age ranges, doses and plan goals illustrate interface behavior. They have no clinical validation. Use an authorized clinical content review process before release.
- Before production, version exercise definitions and assigned plans, preserve historical schedule snapshots, add revision checks to drafts, and authorize all media access separately. A plan edit in the prototype can alter historical projections of unreported tasks. Existing explicit reports keep their IDs. Persist timezone-aware effective dates and reconcile revisions before enabling offline synchronization.

When the objective is blank the therapist can copy the first line of the record's goals, up to 600 characters, and edit it. Within the schedule step, switching from weekly to daily retains a temporary copy of each exercise's days. Switching back restores those selections by exercise ID. The temporary copy expires when leaving that step.
