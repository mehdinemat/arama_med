# B03 — ردیابی نیازمندی، مدل و سناریوی پذیرش

**طرح منطقی v0.1** · این جدول از تمام شناسه‌های نیازمندی B02 به دامنه و قیدهای B03، actionهای مجوز و سناریوی تست B02 نگاشت می‌دهد. [نیازمندی](B02-REQUIREMENTS.md)، [پذیرش](B02-ACCEPTANCE.md)، [مدل دامنه (Ixx)](B03-DOMAIN.md)، [اختیارات](B03-AUTHORIZATION.md)، [چرخه‌ها](B03-LIFECYCLES.md)، [نماها](B03-CLIENT-PROJECTIONS.md). این پوشش مستندی است؛ هنوز تست اجرایی backend نداریم. actionهای اصلی هر نیازمندی آمده‌اند و سایر کنترل‌های مشترک I02/I15 حسب مورد همچنان اعمال می‌شوند. P1 بیان مرز توسعه آینده است، نه پیاده‌سازی فعلی.

| Requirement | اولویت | مالک مفهومی / مدل | قیدهای اصلی | Action منطقی (مرجع مجوز) | Acceptance |
|---|---|---|---|---|---|
| ID-01 | P0 | IAM Account/AuthChallenge/Session | I01 I02 I16 | account.self.read, account.session.revoke | AT-01 |
| ID-02 | P0 | ORG Membership/MembershipScope/PermissionGrant | I02 I03 I16 | membership.read, membership.grant_revoke | AT-02 |
| ID-03 | P0 | IAM Invitation; PAT PatientAccessGrant | I01 I02 | membership.invite, patient.access.invite, patient.access.verify_grant | AT-03 |
| ID-04 | P0 | PAT PatientAccessGrant/PatientSubject | I02 I03 I10 | patient.access.verify_grant, patient.access.revoke, occurrence.outcome.report | AT-03, AT-04, AT-31 |
| ID-05 | P0 | ORG PractitionerProfile; IAM Account | I02 | account.self.update, practitioner.profile.update | AT-10 |
| PT-01 | P0 | PAT PatientSubject/PatientRecord/AgeSnapshot/ContactPoint | I03 | patient.record.create, patient.record.update | AT-04 |
| PT-02 | P0 | PAT PatientRecord/SiteAccess/IdentityLinkReview | I02 I03 | patient.record.search, identity.link.review | AT-05 |
| PT-03 | P0 | PAT PatientRecord; CARE CareCase/ClinicalNote | I02 I03 | patient.identity.read, care.case.clinical.read, clinical.note.read | AT-06, AT-07 |
| PT-04 | P0 | PAT PatientRecord/CareCase | I03 I09 | patient.record.archive_restore | AT-08 |
| PT-05 | P0 | CARE ClinicalNote/NoteRevision/ClinicalGoal/GoalAssessment/ClinicalShareGrant | I02 I08 I11 I12 | clinical.goal.manage, clinical.note.write, clinical.share.manage | AT-06, AT-07, AT-34 |
| PT-06 | P1 | OPS ExportJob; CARE progress projection | I02 I12 I16 | clinical.export.create_download | AT-09, AT-55 |
| ORG-01 | P0 | ORG Workspace/Site/ServiceOffering/PriceRuleVersion | I02 I03 | workspace.configure, service.manage, finance.price.manage, finance.price.preview | AT-10, AT-11 |
| ORG-02 | P0 | ORG Membership/PermissionGrant/ServiceProviderAssignment | I02 I03 | membership.grant_revoke, appointment.create | AT-08, AT-10, AT-26 |
| SC-01 | P0 | SCH Appointment/AttendanceEvent; agenda projections | I02 I04 I08 I17 | schedule.agenda.read, appointment.arrival.record | AT-11 |
| SC-02 | P0 | SCH ShiftRule/AvailabilityException/PrivateBlock/TravelPolicy | I02 I04 | schedule.availability.preview, schedule.private_block.manage | AT-12, AT-13, AT-14, AT-15, AT-25 |
| SC-03 | P0 | SCH Appointment/OperationRecord | I04 I15 | appointment.create | AT-12, AT-13, AT-15, AT-16, AT-53 |
| SC-04 | P0 | SCH BookingSeries/AppointmentEvent | I04 I05 | appointment.reschedule_scope, appointment.cancel_scope | AT-16, AT-17 |
| SC-05 | P0 | SCH Appointment/Event; FIN Charge | I05 I07 I08 I13 I15 | appointment.cancel_scope, appointment.reschedule_scope | AT-17, AT-24, AT-26 |
| SC-06 | P0 | SCH ShiftRule/AvailabilityException | I04 I06 I15 | schedule.shift.change | AT-18 |
| SC-07 | P0 | SCH BookingRequest | I02 I07 | booking_request.create, booking_request.read | AT-19, AT-20 |
| SC-08 | P0 | SCH BookingDecision/Appointment | I04 I07 I15 | booking_request.decide, booking_request.withdraw | AT-19, AT-20, AT-21, AT-22 |
| SC-09 | P0 | SCH AttendanceEvent; CARE ClinicalEncounter | I08 | appointment.arrival.record, appointment.clinical.start, appointment.clinical.complete | AT-23, AT-24 |
| SC-10 | P0 | SCH Appointment/BookingSeries; Time | I04 I17 | schedule.agenda.read, schedule.availability.preview | AT-14, AT-26 |
| SC-11 | P1 | SCH ServiceOffering/BookingSeries | I04 I05 | service.manage, appointment.create (capacity P1 deferred) | AT-25 |
| CL-01 | P0 | CARE ExerciseDefinition/ExerciseVersion/Favorite | I02 I09 I12 | exercise.catalog.read, exercise.personal.write, exercise.favorite.manage | AT-27 |
| CL-02 | P0 | CARE TreatmentPlan/PlanRevision/PrescriptionItem | I02 I09 | plan.draft.write, plan.publish_renew_end | AT-27, AT-28 |
| CL-03 | P0 | CARE PlanRevision/ExerciseOccurrence | I09 I10 I11 | plan.publish_renew_end | AT-28, AT-29 |
| CL-04 | P0 | CARE ExerciseOccurrence/PlanRevision | I09 I10 | plan.published.read, occurrence.outcome.report | AT-28, AT-30 |
| CL-05 | P0 | CARE OutcomeRecord/OutcomeEvent | I02 I10 I15 | occurrence.outcome.report, occurrence.outcome.amend | AT-30, AT-31, AT-32 |
| CL-06 | P0 | CARE ProgressSummary/Occurrence/Outcome | I09 I10 I11 | clinical.progress.read | AT-29, AT-32, AT-33 |
| CL-07 | P0 | CARE ClinicalGoal/GoalAssessment/ClinicalNote; COM FollowUpTask | I08 I11 I12 | clinical.goal.manage, clinical.note.write, followup.task.manage | AT-33, AT-34, AT-37 |
| CL-08 | P1 | CARE PlanTemplate; local device garden | I09 I10 | plan.draft.write (P1 copy; local garden) | AT-35 |
| CM-01 | P0 | COM Conversation/Participant/Message/MessageReceipt | I02 I12 I15 | conversation.read, conversation.send, message.read_mark | AT-36 |
| CM-02 | P0 | COM FollowUpTask | I11 I12 I16 | followup.task.manage | AT-37 |
| CM-03 | P0 | COM Notification/Reminder/DeliveryAttempt | I02 I12 I16 I17 | notification.read_preference, reminder.manage | AT-22, AT-38 |
| CM-04 | P0 | COM Attachment/AttachmentLink; CARE ClinicalShareGrant | I02 I12 | attachment.upload_link, attachment.read, attachment.revoke_link | AT-39, AT-40, AT-55 |
| CM-05 | P1 | COM Reminder/NotificationPreference/DeliveryAttempt | I12 I16 | reminder.manage, notification.read_preference (additional channels P1) | AT-38 |
| FN-01 | P0 | ORG PriceRuleVersion; FIN VisitCharge/ChargeAdjustment | I13 I17 | finance.price.preview, finance.price.manage, finance.charge.adjust | AT-41 |
| FN-02 | P0 | FIN MoneyMovement/Receipt; SCH AttendanceEvent | I08 I13 I14 | finance.movement.receive, finance.receipt.read | AT-42 |
| FN-03 | P0 | FIN VisitCharge/ChargeAdjustment/MoneyMovement | I13 I14 | finance.charge.read, finance.charge.adjust | AT-41, AT-42 |
| FN-04 | P0 | FIN MoneyMovement/Receipt; OPS AuditEvent | I13 I14 I16 | finance.movement.receive, finance.movement.correct, finance.receipt.read | AT-42, AT-43, AT-44 |
| FN-05 | P0 | FIN RefundAllocation/MoneyMovement/VisitCharge | I13 I14 I15 | finance.movement.refund | AT-44, AT-48 |
| FN-06 | P0 | FIN CashDay/CashSummary/VisitCharge | I13 I14 | finance.cash.summary, finance.charge.read | AT-45 |
| FN-07 | P0 | FIN CashDay/CashClosure | I14 I15 | finance.cash.close, finance.cash.reopen (P0 denied) | AT-45, AT-46, AT-47 |
| FN-08 | P0 | FIN MoneyMovement/Receipt/CashDay; OPS OperationRecord | I14 I15 I17 | finance.movement.receive, finance.movement.refund, finance.cash.close | AT-43, AT-46, AT-53 |
| FN-09 | P1 | FIN VisitCharge/Receipt; P1 future domains | I02 I13 I14 | finance.charge.read, finance.receipt.read (P1 extensions deferred) | AT-48 |
| SYS-01 | P0 | IAM/ORG/PAT access policy; OPS ClientSyncCheckpoint | I01 I02 I03 I17 | sync.projection.read, patient.access.revoke, membership.grant_revoke | AT-02, AT-06, AT-27, AT-35, AT-40, AT-49 |
| SYS-02 | P0 | OPS OperationRecord/revision | I15 | cross-domain writes | AT-21, AT-31, AT-36, AT-43, AT-50 |
| SYS-03 | P0 | OPS ClientSyncCheckpoint/OperationRecord; local draft | I15 I17 | sync.projection.read, occurrence.outcome.report | AT-47, AT-49 |
| SYS-04 | P0 | OPS DomainEvent/state projection/errors | I02 I15 I16 | sync.projection.read | AT-50, AT-51 |
| SYS-05 | P0 | Shared ID/Time/Money and scope | I03 I04 I13 I17 | cross-domain validation | AT-05, AT-51 |
| SYS-06 | P0 | OPS AuditEvent/DomainEvent | I02 I16 | audit.read, operations.health.read | AT-01, AT-09, AT-52 |
| SYS-07 | P0 | IAM/OPS/COM; security and retention policy | I02 I12 I16 I17 | attachment.read, audit.read, sync.projection.read | AT-39, AT-52, AT-55 |
| SYS-08 | P0 | read projections / Capacity concurrency / performance target B04 | I04 I14 I15 | schedule.agenda.read, appointment.create, finance.movement.receive | AT-53 |
| SYS-09 | P0 | OPS AuditEvent/operations continuity; backup strategy B04 | I16 I17 | operations.health.read, audit.read | AT-54 |


## ورود به B04 و موارد تکمیلی نیازمند تصمیم

| موضوع | پیش‌فرض به‌کاررفته در B03 | باید قبل از مرحله مرتبط تکمیل شود |
|---|---|---|
| هویت و روابط | سازمان چندشعبه + مطب مستقل؛ person/account/subject جدا، no global search، verified link، چند role/context و case-scoped assignment | روش تایید caregiver، اثبات شخص و eligibility حرفه‌ای، حریم و retention، disambiguation/merge بیمار P1؛ طراحی B04/B05 و قبل داده واقعی |
| وضعیت نوبت | arrival مستقل، مالک شعبه/مطب، active lifecycle و request جدا، reschedule confirmed → scheduled پیشنهادی، فردی P0، تغییر site/service/provider خارج scope ساده | grace period/no_show و arrival correction، شیفت شبانه و mixed online travel exception، زمان expiry request، سیاست انتقال شعبه؛ B05/پایلوت |
| درمان | immutable version+occurrence history، default effective change از فردای محلی، عدم overwrite نتیجه clinician توسط بیمار/همراه بدون policy | مهلت اصلاح گذشته/اصلاح همان روز، authorization اشتراک notes و اختیار بین چند درمانگر، تایید محتوا/سن/رضایت بازار عرضه |
| پول | ریال/تومان پیشنهادی B02، charge snapshot و append-only movements، پیش‌فرض no overpayment/بازگشایی روز بسته، paid/refund independent from visit | currency/market، تعرفه/لغو/غیبت، اختیار و سقف refund/correction، نقل شعبه/چندصندوقی/cutoff، visibility قیمت/دریافت برای بیمار/درمانگر و PSP؛ قبل اجرای مالی واقعی |
| ارتباط و عملیات | پیام/پیگیری جدا، event حداقلی و permission re-evaluation، cache scoped، receipt/replay protection | فایل accepted policy و storage، نشست/کلید، انتخاب روش event/cache/recovery، retention/export، بار پایلوت و RPO/RTO، کانال‌های مجاز؛ B04 |
| کلاینت‌ها | React Native سه اپ هدف اصلی؛ وب مرجع قابلیت‌ها و QA | UI نقش مدیر/مالی، اختلاف وب/موبایل، UI سرپرستی/دعوت، حضور/درخواست/تعامل خطا و اصلاح؛ B07 |

## خروجی تاییدپذیر B03

- ۵۵ نیازمندی B02 با شناسه یکتا و ۵۵ سناریوی موجود به مرز دامنه/قیود/اختیارات نگاشت شدند. کنترل خودکار ساختاری: شناسه مرجع معتبر، قید Ixx وجود دارد، action نام‌دار در ماتریس وجود دارد، همه سناریوها در نگاشت پوشش دارند؛ این کنترل فقط صحت مستند است.
- ۷۲ موجودیت/مفهوم منطقی (نه جدول)، ۱۷ invariant و ۸۳ action مجوز در بسته‌های نقش P/G/T/R/M/F/O؛ مرز مالکیت Workspace/Site/PatientRecord/CareCase، شناسه Subject داخلی و قواعد عملیات multi-scope مشخص شدند.
- مدل منطقی و چرخه‌ها به بازبینی مالک محصول عرضه می‌شوند؛ معماری، جدول/کلید فیزیکی، API و پیاده‌سازی شروع نشده‌اند. تکمیل جزئیات باز قبل از data/policy production مانع حذف کنترل‌های امنیتی از طراحی نیست.

**FN-10 (D11 تاییدشده)** → M023 `b612_checkout` و trigger/ledger/snapshot → OpenAPI synthetic checkout routes → پنج کلاینت B07-03 → آزمایش checkout دو workspace و F، با deny/replay/refund در zz-iam و session/browser. [ماتریس و شواهد](B07-03-COM-FIN-OPS-CLIENTS.md).


## الحاقیه ردیابی B09

[رودمپ بانک بازی‌های کاردرمانی](B09-GAME-BANK-INTEGRATION-ROADMAP.md) دارای معیارهای GAT-01…10 و نگاشت به B09-01…08 است. ACL و مدل دامنه جدید فقط در B09-01 طراحی و پس از گیت در مراحل بعد پیاده‌سازی می‌شود. این ارجاع، ماتریس تاریخی B03 یا قرارداد اجرایی موجود را عوض نمی‌کند.


**B08-06c:** [ماتریس DEV-01…08 و گیت خروج](B08-06c-RELEASE-READINESS.md)، regression محلی نشست و build ثبت شدند؛ پیگیری ۱ ژانویه: G01 با PG/HTTP/Chromium واقعی ۸۲/۸۲ و ۱۷۷/۱۷۷ و بازیابی WAL پاس؛ G05 audit ۳۳ high هنوز باز؛ شواهد دستگاه/CI و independent review و long soak باز، هیچ AT تاریخی با تست محلی به تنهایی بسته فرض نشود.

**G05-R:** [شواهد اصلاح وابستگی](B08-06c-G05-R-DEPENDENCY-REMEDIATION.md)؛ ۵/۵ workspace، ۱۷/۱۷ کلینیک، ۸۲/۸۲ backend و ۱۷۷/۱۷۷ wire. صفر match از advisoryهای قبلی در recheck آفلاین، سپس اسکن تازه واقعی npm (تایید مالک) صفر match و exit=0؛ نه بازبینی مستقل یا SBOM native. AT/device/CI/production مستقل طبق گیت‌ها.

**B08-06c شواهد محلی نهایی:** [ماتریس جاری](B08-06c-LOCAL-FINAL-GATES.md)؛ ۸۲/۸۲ و ۱۷۷/۱۷۷، ۳۴۸۰ درخواست paced هفت نقش، restore/WAL، source SBOM ۱۰۷۰ و چهار APK تاریخی؛ G02…07 باز. این شواهد پذیرش production، device یا B09 نیستند.


**B09-01A:** [معماری/ماتریس TH-01…08 و evidence](B09-01-DESIGN-CONTRACT-RELEASE.md)؛ ردیابی GAT-01…10 همچنان در رودمپ مصوب؛ ۹/۹ fixture design و ۵/۵ demo reproducible، نه GAT واقعی، ACL، bridge یا release acceptance. candidate permissions default deny و B09-01B باز.


**B09-01B آماده‌سازی گیت / B08-06c G06:** [شواهد](B08-06c-PITR-B09-FIXTURE-EVIDENCE.md)؛ real PG PITR/ACL و ۲۰/۲۰ browser canary، نه GAT-08/09 واقعی، native یا full authorization. خروج مرحله باز.

**B08-06c / G04:** [remote CI و اصلاح fixture](B08-06c-G04-REMOTE-CI.md)؛ cross-tab logout test حفظ شد؛ regression و rehearsal remote PASS، history guard همچنان FAIL، G02…07 باز. عدم تغییر مدل/ACL/contract.

**B08-06c G02/G03/G05:** [privacy و review evidence](B08-06c-G02-G03-G05-REVIEW-EVIDENCE.md)؛ deny backup/cleartext release صریح؛ بدون تغییر ACL/route/مدل، مستقل review/device باز.

**B09-01B شروع:** [سه خروجی synthetic](B09-01B-CHILD-FIXTURE.md)؛ هیچ GAT واقعی بسته نشده. DEV-01…08 و native acceptance در B09-08؛ contract/review پیش از B09-02.

**B09-01B ادامه:** [synthetic host](B09-01B-ACTUAL-HOST.md) میزبان وب با ۴۸ unit/replay و CI نهایی #53156686580: ۶/۶ browser؛ صرفاً شاهد fixture، نه GAT واقعی یا RLS.
