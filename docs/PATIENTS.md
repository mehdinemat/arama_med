# Patient records, reporting and clinical review

The directory, intake forms, profile tabs and reports share the same local records. The interface uses Persian labels, Jalali dates and Persian digits. Use synthetic data only. The sample people, outcomes and sessions are fictional.

## Routes and entry points

| Route | What the therapist can do |
| --- | --- |
| `patients` | Search by patient or caregiver name and phone. Combine practice, clinic, age, category, active plan and follow-up filters. Switch between active and archived lists. |
| `patientForm` | Open from Quick Add or the directory. Pass an existing patient ID in `id` to edit. Saving a new patient opens their profile immediately. |
| `patient` | Pass the patient ID in `id`. Open the overview or select `tab` from `plans`, `sessions`, `progress`, `exercises`, `notes` and `files`. Scroll the tab row horizontally. |
| `noteForm` | Optionally pass `patientId` to preselect a person. An appointment ID in `id` links a session. An existing note ID in `id` opens that note for editing. |
| `reports`, `progress` | Open the same progress panel as the profile, with a patient selector. Pass `patientId` to select the initial record. |

The initial directory scope follows the selected workspace. Clearing the directory filter shows all the therapist's patients within the current list. Search folds Persian and Arabic variants of kaf and yeh, strips diacritics and spacing, and accepts Persian or Latin digits. The amber text means an unread follow-up exists. The plan badge describes the current program if one exists, then an upcoming program or a stored historical record. The demo flags active plans expiring within three days for renewal.

The profile menu offers archiving with confirmation and a reversible restore action. Archiving moves the record between lists. It preserves plans, appointments and history. Review active obligations before archiving. The hide-information preference masks names in the directory and blocks the details and reporting surfaces.

## Intake validation

1. **مشخصات** requires a trimmed name of at least two characters containing a letter, with a 75-character limit. Gender is optional. Enter age in whole years or months, or select a birth date. Zero months represents a newborn. Use whole years from 1 to 120 or whole months through 1,451. Reject future birth dates. A birth date determines completed Jalali months. The profile displays months before the second birthday and completed years thereafter.
2. **ارتباط** defaults to the current center, or personal practice in the combined workspace. Contact numbers are optional. If supplied, use 11 digits starting with zero, including any landline area code. Spaces and hyphens are removed. A separate caregiver number requires the caregiver's name. The caregiver section opens automatically below age 18 and may be enabled for any age. The therapist can collapse it to omit caregiver data.
3. **درمان** requires a treatment category. Enter goals on separate lines, up to 1,200 characters overall. The initial assessment and private record note each accept 2,200 characters. These fields are optional. Earlier steps stay available while editing.

## Review a newly assigned program

1. From the saved record choose **ساخت برنامه درمانی**. Follow [the program builder](PLANS.md) and select a schedule including today to demonstrate a report immediately.
2. In **روند پیشرفت**, locate **نتیجهٔ تمرین‌ها**. Each scheduled exercise without a response starts as **گزارشی ثبت نشده**. A future assignment has no results until a scheduled date is reached.
3. Select a row, choose a reported outcome and tap **ذخیرهٔ نتیجه**. The chart and totals update. The therapist is manually transcribing a fictional result. Selecting **گزارشی ثبت نشده** removes the explicit entry.
4. Open **هدف‌های درمان** independently. Choose a goal, record a clinical stage and optionally add an observation. This creates a dated private note. The latest assessment appears beside the goal. Achievement is never inferred from activity.
5. Choose **دریافت گزارش این دوره** and confirm. The browser downloads a Persian UTF-8 CSV with a byte order mark. The export includes the chosen date range, current and prior percentages, missing and attendance counts, exercise outcomes and dated goal stages. It omits contact fields, direct patient names, narrative observation text, attachments and private record notes. Review free-text titles and goals for identifying information before any sharing.

## Measurement model

| Stored outcome | Display label | Contribution |
| --- | --- | --- |
| 0 | مستقل انجام داد | Complete |
| 1 | با کمک انجام داد | Complete |
| 2 | بخشی از تمرین را انجام داد | Reported, incomplete |
| 3 | قادر به انجام نبود | Reported, incomplete |
| 4 | انجام نشد | Reported, incomplete |
| 5 | گزارشی ثبت نشده | Missing, derived from schedule |

The rate is the rounded percentage of complete responses among reported exercises. The UI shows a dash if the denominator is zero. Missing items have a separate count and a hatched bar segment. Repetitions belong to one exercise-day result. A result cannot establish clinical improvement.

Daily, weekly and monthly views use rolling windows of 1, 7 and 30 local dates, ending today by default. Arrows advance by the full window. Comparisons use the preceding equal-length window and show the difference in percentage points when both periods have responses. Weekly bars can filter the exercise list to one date. Monthly bars filter results to one of six consecutive five-day intervals. Selecting a bar again restores all results. The Home overview retains the active workspace and counts missing tasks separately. Bar height represents count. Attendance counts completed visits and absences separately, excluding cancellations and scheduled sessions.

## Notes, files and boundaries

- A session note is private by default. Saving shared text requires confirmation. The shared badge only simulates the intended visibility. No message is sent. Ordinary note bodies are required and allow 4,000 characters. Goal observations accept 1,200 characters.
- Files accept nonempty JPEG, PNG, WebP, MP4 or PDF selections up to 12 MiB. Image and video previews use local object URLs. PDFs can be downloaded. A browser without usable IndexedDB cannot persist attachments. Removing a reference from the profile leaves the underlying local blob until browser data is cleared.
- Editing a plan can change its historic missing-task projection. A production service should version plan items and schedule occurrences, retain immutable clinical observations, give goals persistent IDs, and record authorship for every outcome change. Local storage and the privacy display toggle are for demonstration only.
- Sources are [Patients.tsx](../apps/therapist/src/screens/Patients.tsx), [patients.css](../apps/therapist/src/screens/patients.css), [patients.ts](../packages/services/src/patients.ts) and [patients.json](../packages/services/data/patients.json).
