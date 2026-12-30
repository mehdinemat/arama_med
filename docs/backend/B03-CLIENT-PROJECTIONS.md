# B03 — نماهای هر اپ و مهاجرت مفاهیم فرانت

**طرح منطقی v0.1** · این نماها قرارداد JSON نهایی نیستند؛ نام فیلدها مفهومی‌اند تا ورودی طراحی API B05 باشند. هیچ local fixture تولیدی نیست. هدف اتصال React Native `apps/patient-mobile`، `apps/therapist-mobile` و `apps/clinic`؛ وب `apps/patient` و `apps/therapist` مرجع قابلیت گسترده و QA (D16) است. همه نماها مجوزهای [B03-AUTHORIZATION](B03-AUTHORIZATION.md) را اجرا می‌کنند و رفتارها در [B03-LIFECYCLES](B03-LIFECYCLES.md) تعریف شده‌اند.

## ۱. هویت و انتخاب زمینه

هر کلاینت بعد از ورود حداقل `myAccount`, `myAllowedContexts`, `effectiveActions` و اطلاعات ترجیح/locale لازم را می‌گیرد. `effectiveActions` برای UX (فعال/غیرفعال کردن اقدام) است، نه قابل اعتماد به عنوان مجوز؛ backend در هر درخواست دوباره بررسی می‌کند. زمینه P/G: فهرست پرونده‌های subject مجاز یا وابستگان دارای grant؛ زمینه T: عضویت‌های کاری/مطب و permissionهای همان عضویت؛ زمینه R/M/F: سازمان و شعب scope مجاز. `all` فقط نمای فهرست مجاز، انتخاب workspace/site در UI به معنی تغییر نقش نیست. کاربر دارای چند نقش با context روشن می‌تواند اپ متناسب را استفاده کند. حساب و subject داخلی دیگران، session secret، کل Contacts، عضویت دیگران و grantهای دیگر scope در bootstrap داده نمی‌شوند. لغو دسترسی بعد از login با refresh entitlement و event/cursor scoped، action تازه باید deny شود حتی اگر UI هنوز cached باشد.

## ۲. اپ بیمار و همراه

| صفحه / دامنه | نمای منطقی لازم | عملیات لازم | داده‌ای که نمی‌گیرد |
|---|---|---|---|
| انتخاب بیمار/همراه | `myPatientScopes`: نام نمایشی subject، رابطه/اختیارات، record contextهای مجاز، caregiver origin | verify/accept invitation، select context locally | سایر record یا global subject linkage؛ شماره/نام خانوادگی دیگران، proof evidence |
| امروز | `PatientToday`: published occurrences by local date، outcome state، upcoming appointment، counts intended reminders/messages | outcome report/amend مطابق eligibility، open published media یا appointment | draft plan، internal case goal/assessment، نام بیمار دیگر |
| تمرین/برنامه | `PublishedPlan`: title، effective dates، instructions/dose/exerciseVersion/media access، item & occurrence opaque ref | باز کردن راهنما/تایمر local، ثبت نتیجه معین; اصلاح نیاز current revision | نسخه پیش‌نویس، template، کاتالوگ خصوصی/فایل غیرتجویزشده |
| تقویم/جلسه | `PatientAppointments`: own appt ref، خدمت، نام لازم درمانگر و محل، local date/timezone، lifecycle/arrival مجاز، own request status | create/withdraw booking request، نمایش زمان قطعی/دلیل رد، reminder local | تقویم کامل درمانگر، شیفت خصوصی، ظرفیت/شناسه سایر بیمارها، ledger |
| پیشرفت/باغ | response aggregates (complete/reported/missing، history مجاز)، garden local D13 | outcome correction با history؛ تغییر local preference | goal assessment خصوصی، نتیجه فرد دیگر، ادعای بهبود بالینی خودکار |
| پیام و حساب | scoped conversation list/messages/read markers، shared note revisions/media، preference and account | send/read message، upload attached to authorized parent، access/revoke delegation per permission | feedback task داخلی درمانگر، قیمت/رسید شعبه تا D11، note خصوصی |

**نمونه once linked:** اگر همراه دو فرزند A و B با grantهای متفاوت دارد، هیچ query با تغییر param `patientId` دامنه را عوض نمی‌کند. وقتی A انتخاب شده، گزارش A باید `occurrenceId` متعلق به نسخه منتشر A و actor caregiver واقعی باشد؛ اگر grant B برای آن action معتبر نیست، ثبت رد شود. سرپرست یک کودک نمی‌تواند خود را همان کودک به عنوان reporter معرفی کند.

## ۳. اپ کاردرمانگر و مطب

| صفحه / دامنه | نمای منطقی لازم | عملیات لازم | مرز خصوصی/مرکز |
|---|---|---|---|
| حساب و همکاری | practitioner profile، specialties، professional verification state، memberships/capabilities، time zone/site names | update self، accept invitation، select scope، manage own private practice according to permission | فقط عضویت‌های خود؛ مدیر مرکز داده بالینی نمی‌گیرد |
| خانه | `TherapistToday`: appointments خود/تفویض مجاز، patient directory minimal، counts follow-ups due، next shift | start/finish clinical، open case، suggest/request booking | appointments external/private متعلق خود در view خود، اما برای پذیرش هر workspace جدا |
| تقویم | `TherapistAgenda`, own blocks/shift windows، scope-labeled appointments، free slots | preview/create/reschedule/cancel private or delegated، request to clinic، edit own block/allowed shift، series | private block details فقط خود، clinic scheduling permission independent |
| پرونده بیمار | `CaseloadDirectory`, `CareCaseView`: assessment/notes/goal/history by authorized assignment، administrative summary، encounters | patient create/archive، goal/assessment/note versions، clinical share، assignment subject to rights | case A و B جدا حتی subject یکسان؛ read scope به clinic admin نمی‌رسد؛ T assigned scope only |
| بانک تمرین و برنامه | catalog allowed + personal/favorites، template، draft and published plan versions | create exercise/version، draft/edit/publish/renew/end، copy sanitized، preview occurrences | patient فقط published effective plan؛ هیچ global exercise edit به plan سابق اثر ندارد |
| پیشرفت | `OutcomeTimeline`, `ProgressSummary`: reported/missing counts، explicit outcome/reporter/ref/history، clinical independent assessment | report/amend result controlled، evaluate goal، export P1 | denominator past fixed، patient share limited، notes not exported by default |
| پیگیری/پیام/فایل | `FollowUpQueue` + conversations + attachments from authorized cases، read/delivery/review states | review/complete tasks، send message، attach accepted files/share version | پیگیری داخلی مستقل از Message و BookingRequest؛ لینک فایل grant scoped |

**ورود به جلسه**: درمانگر به appointment assigned + case entitlement نیاز دارد. وجود نوبت جدید از پذیرش به معنی entitlement کل سوابق بیمار نیست. فرانت در صورت نبود case assignment باید به مسیری برای ایجاد/تایید پرونده مناسب برود. آرشیو یا پایان عضویت با data visibility/assignment جدید هماهنگ؛ فهرست patient/appointment counts از همان scope محاسبه شود.

## ۴. اپ پذیرش کلینیک

| صفحه / دامنه | نمای منطقی لازم | عملیات لازم | داده‌ای که نمی‌گیرد |
|---|---|---|---|
| انتخاب شعبه | allowed sites + membership permissions | تغییر فیلتر فعال، refresh scope | سایت‌های غیرمجاز، کل org clinical DB |
| امروز | `ReceptionToday`: appointment per ID، local minute grouping، provider/service label، attendance operational state، late queue، open requests count مجاز، finance balance/receipt indicator فقط با permission | record arrival، confirm/cancel طبق اختیار، open appointment/pay | private reasons، assessment، dose، outcome، clinic B events؛ وقت گذر به معنی غیبت نیست |
| رزرو و تقویم | `SiteAgenda`, provider roster/service price snapshot (permission)، allowed slots/duration/timezone، generic unavailable reason، alternatives | create slot/series، preview conflict، reschedule scope، cancel scope، shift impact/update | اطلاعات تقویم خارجی یا بیمار دیگر در conflict، internal global IDs، کاتالوگ بالینی |
| مراجعان | `AdministrativeDirectory`, `PatientAdministrativeRecord`: نام، سن، تماس، سرپرست label مجاز، appointments site، financial summary permission | create/update record، duplicate hint within scope، site link delegated، invite subject | DOB تایید هویتی خارج دامنه، ارزیابی، یادداشت، goals، plan، پیام درمانی؛ عدم جستجوی سراسری تلفن |
| درخواست | `SiteRequestQueue`: request ref، appointment snapshot مجاز، requested time/reason، lifecycle، decision result | propose alternatives، approve/reject with permission/revision، withdraw only originator | اصل نوبت تا commit موفق ثابت؛ هیچ message clinical یا ظرفیت از pending |
| صندوق | `SiteCashSummary`: current CashDay state، received/refunds/corrections/expected totals by method، debts per charge reference، receipt snapshots، variance + closed state | receive/receipt read، refund/correct/close در صورت action permission، refresh stale preview | charge/ledger شعبه دیگر، clinical notes و فایل؛ کارت بانکی خام، direct PSP، patient finance exposure تا D11 |
| تنظیمات و اعلان | allowed-ops alerts (booking, requests, shift, arrival/closure) و preference، feature flag های demo removed for prod | read/ack own alert، configure allowed shift/service/user management if M | اعلان clinical و نقش مدیر بالینی ضمنی؛ UI مدیر/مالی هنوز باید اضافه/هم‌تراز شود |

صفحه امروز هر `appointmentId` جدا دارد؛ همزمانی سه درمانگر در دقیقه ۱۰:۰۰ به معنی یک ثبت حضور گروهی نیست. فرانت باید به ID همان نوبت action بزند؛ group صرفاً read projection. `in` در مدل فعلی کلینیک ورود است؛ `in_progress` بالینی را تنها درمانگر شروع می‌کند، پذیرش به‌عنوان وضعیت عملیاتی مجاز می‌بیند. مبلغ و receipt state جدا از start/arrival.

## ۵. نمونه شکل ارتباط (بدون انتخاب پروتکل)

```mermaid
sequenceDiagram
  participant P as بیمار/همراه
  participant B as دامنه مشترک
  participant R as پذیرش
  participant T as درمانگر
  P->>B: درخواست جابجایی مجاز
  B-->>R: نمای صف شعبه
  R->>B: بررسی و تایید زمان
  B-->>R: نتیجه قطعی یا تعارض
  B-->>P: نوبت و تصمیم مجاز
  B-->>T: تقویم به‌روزشده همان نوبت
```

```mermaid
sequenceDiagram
  participant T as درمانگر
  participant B as دامنه مشترک
  participant P as بیمار/همراه
  T->>B: انتشار PlanRevision
  B-->>P: فعالیت‌های نسخه منتشر
  P->>B: گزارش outcome با نسخه مبنا
  B-->>P: نتیجه قطعی / conflict
  B-->>T: نتیجه و پیگیری مجاز
```

```mermaid
sequenceDiagram
  participant R as پذیرش
  participant B as دامنه نوبت/مالی
  participant T as درمانگر
  R->>B: ثبت ورود
  B-->>T: وضعیت ورود عملیاتی
  T->>B: شروع و تکمیل درمان
  B-->>R: وضعیت جلسه
  R->>B: ثبت وجه دریافتی
  B-->>R: رسید ثابت و مانده
```

آخرین جریان سه عمل مستقل است: پایان جلسه بدون پرداخت ممکن؛ دریافت پیش/پس از ورود امکان‌پذیر با policy. هیچ رخداد financial به P/T در P0 مگر تغییر D11. روی قطع شبکه نتیجه «نامعلوم/پیش‌نویس» باقی بماند، نه ایجاد پول/رزرو قطعی دوم با operation ID تازه.

## ۶. نگاشت مدل‌های آزمایشی به مفاهیم جدید

| منبع فعلی | مشکل/محدودیت | مفاهیم مقصد (نه مهاجرت فیزیکی) |
|---|---|---|
| `packages/types/index.ts::DB`, `store.ts` (localStorage `arama-v1`) و SharedPreferences native | کل dataset یک درمانگر/بیمار، دسترسی صرفاً UI؛ همگام‌سازی محلی | context bootstrap + projectionهای scoped هر دامنه؛ cache/operation policies؛ هرگز upload کل DB به حساب واقعی |
| `Profile`, `Settings`, `loggedOut`, `inviteStatus` | یک کاربر نمونه و OTP ثابت | Person/Account/Session/AuthChallenge/Invitation/PractitionerProfile/Membership؛ device preferences جدا |
| `Clinic`, `workspace='private'/'all'`, `canEdit`, `canRequest`, `shifts`, `travel` | مطب dummy ID، clinic+membership+availability ادغام شده، چند provider ندارد | Workspace/Site/Membership/PermissionGrant/ShiftRule/TravelPolicy/ServiceProviderAssignment؛ scope واقعی سرور |
| `Patient`, `phone`, `caregiverPhone`, `age/unit`, `assessment/goals/privateNote` | هویت و اداری/بالینی یک شیء، `clinicId` منفرد، شماره تکرار | Subject/Record/Contact/AgeSnapshot/SiteAccess/PatientAccessGrant/CareCase/TeamAssignment/Goal/Note؛ provisional identity until verified |
| `PatientFile`, `Note`, IndexedDB key | فایل محلی، share bool کلی و note بدون نسخه | Attachment/Link with state، NoteRevision/ClinicalShareGrant، ClinicalEncounter ref؛ no reusing local blob IDs in prod |
| `Appointment` (فارسی status), `bookingRequests` و request string | نوبت بدون provider در تک تقویم، pending و ثبت قطعی مخلوط | Appointment/BookingSeries/Event/Attendance/BookingRequest/BookingDecision، practitionerId/siteId/recordId و zone؛ request جدا |
| `Block`, therapist calendar helpers | دلیل block خصوصی، تداخل تک کاربر | PrivateBlock/ShiftException/TravelPolicy/BookableWindows؛ کنترل سراسری provider+subject، عدم افشا |
| `Exercise`, `favorite`, `media` | محتوا و preference مشترک record | ExerciseDefinition/Version + ExerciseFavorite/AttachmentLink |
| `Plan`, `PlanItem`, `sourceId`, `savePlan()` | ویرایش plan همان ID، template در status، کلید report وابسته تعریف جاری | TreatmentPlan/PlanRevision/PrescriptionItem/PlanTemplate/ExerciseOccurrence؛ اثر زمانی ثابت |
| `Report` با کلید `planId:exerciseId:date` و outcome 0–5 | ID نسخه ندارد؛ ۵ missing به صورت تخمینی | occurrenceId/OutcomeRecord/OutcomeEvent، enum mapping پنج نتیجه؛ missing derived، آمار بر نسخه تاریخی |
| `Feedback` + `reply`, `read`, `kind=reminder/missed/renew/message` | پیام رشته‌‌ای و پیگیری/یادآور مخلوط | Conversation/Participant/Message/Receipt/FollowUpTask/Reminder/Notification؛ درخواست نوبت جدا؛ origin actor |
| `apps/clinic/src/clinic.js`: `c,b,p,s,d,t,m`, `appointments`, `shifts/overrides/holds`, `requests` | کلید عددی محلی، relative day و minute، status `set/in/done/...` | Workspace/Site/PatientRecord/Practitioner/ServiceOffering/ShiftRule/Exception/Appointment/Event/BookingRequest؛ UTC/zone + local, arrival مستقل |
| `apps/clinic` `services`, `ledger`, `closures`, discount و رسید شماره‌دار محلی | واحد مبلغ ضمنی تومان، receipt serial محلی و day relative؛ balance از نمونه | PriceRuleVersion/VisitCharge/ChargeAdjustment/MoneyMovement/RefundAllocation/Receipt/CashDay/CashClosure؛ کنترل actor/currency/revision |
| `apps/patient-mobile` prefs, garden credit, timer, audio/animations | هویت نمایشی/حالت همراه، اعتبار محلی و رسانه bundle | PatientAccessGrant برای هویت/همراه واقعی؛ local preferences/garden/timer در P0؛ نسخه رسانه تجویز در CARE/COM در صورت shared |

> ID مصنوعی fixture ممکن است برای گزارش migration در محیط تست به mapping آزمایشی تبدیل شود، اما رابطه واقعی، شماره، پرداخت، موقعیت هویتی یا note پزشکی از نمونه‌ها ساخته نشود.

## ۷. حداقل تغییرات فرانت پیش از اتصال واقعی (کار مرحله B07)

- حذف ورود نمونه و انتخاب دلخواه patientId به عنوان شناخت هویت؛ endpoint/projection مجاز و workspace contexts واقعی؛ roles/case actions از سرور با revalidation.
- جدا کردن صفحات به query/mutation scoped؛ حذف وابستگی به seed و DB کامل در production و جداسازی محیط demo. local DTO adapter به جای تغییر مستقیم domain server و typeهای UI. ساختار اپ کلینیک همچنان مستقل Expo/npm است و ادغام pnpm این مرحله نیست.
- status mapping، arrival مستقل، درخواست ساختاریافته، انتخاب slot بر مبنای preview و commit؛ فرم و state stale هنگام تعارض حفظ شود. جابجایی سری با scope و نمایش نتیجه قطعی. سن/DOB/سرپرست و record contact validation مشترک؛ private notes اصلاً در response پذیرش وجود نداشته باشند.
- برنامه/تمرین/نتیجه بر اساس version/occurrence ID مستقل، گزارش و outcome amend با actor واقعی، separation goal vs adherence، علامت reviewed جدا از read.
- مبالغ و دفتر مالی بر حسب Money/currency و ID receipt/operation واقعی؛ نمایش اختلاف و بستن روز با داده current revision؛ هیچ تایید محلی، local mock race فقط fixture.
- پیوست با lifecycle validate/accepted، لینک خاص منبع و revoke؛ notification صرفاً hint برای refresh scoped. عدم انتشار sensitive payload در لاگ؛ cache/account partition و queue تحت اجازه و انقضا. پاسخ به قطع شبکه باید حالت pending/unknown/conflict/denied/confirmed را به‌طور صادقانه نمایش دهد.
- شکاف وب و بومی: قابلیت‌های کامل حساب/شیفت/الگو/فایل/تقویم در وب از موبایل درمانگر گسترده‌تر است. صفحات واقعی مدیر کلینیک/مالی، سرپرستی/دعوت، وضعیت تعارض و بازبینی اصلاح هنوز نیاز طراحی UI دارند. P0/P1 طبق B02، نباید از وجود مفاهیم backend نتیجه گرفت که این صفحات ساخته شده‌اند.

### فهرست موارد ورودی B04/B05

از نماها می‌توان resource boundary و read model را استخراج کرد، اما endpoint یا نوع ذخیره‌سازی در B03 قطعی نیست. B04 باید طراحی کند: یکپارچه/ماژولار یا گزینه دیگر، مرز اتمیک تقویم/مالی، سیاست authorization، فایل/رسانه، audit و events/delivery، cache/آفلاین و observability. B05 باید قراردادهای JSON و enum/money/time/error, pagination/cursor, idempotency/revision و migration/fixture strategy را تعیین کند. هر نما در این سند باید در B05 به قرارداد و در B08 به آزمون مثبت و منفی نگاشت شود.

**الحاقیه D11/B07-03:** P self می‌تواند checkout/مانده/رسید آنلاین همان نوبت را ببیند، نه دفتر صندوق یا دیگر مراجعان؛ T مطب مستقل و F/R/M مجاز صورتحساب و گزارش سایت scoped دارند. G در مالی هنوز منع. نمایش صرفاً آزمایشی، نه تأیید بانکی. [سند](B07-03-COM-FIN-OPS-CLIENTS.md).
