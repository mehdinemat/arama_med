# B03 — مدل دامنهٔ مشترک آراما

**نسخه 0.1 · طرح منطقی برای بازبینی · مبنا: B02 تایید شده (پیش‌فرض‌های پیشنهادی)، `main@0b24272`**

این سند مرز دامنه‌ها، موجودیت‌ها، روابط، قواعد مالکیت و سازگاری سه اپ را تعیین می‌کند. نام‌ها و فیلدهای کلیدی **مفاهیم منطقی** هستند؛ هنوز جدول، نوع SQL، ایندکس، مسیر HTTP، فریم‌ورک یا سرویس مستقل تعیین نشده است. رابطه‌ها و invariantها در هر معماری باید برقرار بمانند. [مجوزها](B03-AUTHORIZATION.md)، [چرخه‌ها](B03-LIFECYCLES.md)، [نماهای کلاینت و نگاشت](B03-CLIENT-PROJECTIONS.md) و [ردیابی](B03-TRACEABILITY.md) بخش‌های مکمل B03 هستند.

## ۱. مرزهای دامنه

| کد | دامنه | مسئولیت و مالک منبع حقیقت | ورودی/خروجی منطقی |
|---|---|---|---|
| IAM | هویت و دسترسی | شخص، حساب، نشست، احراز، دعوت | هویت تاییدشدهٔ عامل؛ نه خود پرونده بالینی |
| ORG | ساختار همکاری | workspace، شعبه، عضویت، خدمت و تعرفه | زمینهٔ معتبر سازمانی و حدود اختیار |
| PAT | پرونده و رابطه مراقبت | بیمار، پرونده اداری، وابسته، رابطه تیم درمان | رابطه معتبر شخص با پرونده، حداقل هویت لازم |
| SCH | تقویم و نوبت | شیفت، آزاد/اشغال، سری، نوبت، درخواست، رویداد حضور | ظرفیت مشترک، نتیجه قطعی تغییر نوبت |
| CARE | درمان و گزارش | پرونده درمانی، جلسه، یادداشت، هدف، تمرین، نسخه تجویز، رخداد/نتیجه | نسخه منتشرشده، نتیجه و پیشرفت بازتولیدپذیر |
| COM | ارتباط و محتوا | گفتگو، پیام، پیگیری، یادآور، اشتراک فایل و اعلان | پیام مجاز، رخداد قابل پیگیری و وضعیت تحویل |
| FIN | امور مالی عملیاتی | مبلغ قابل مطالبه، دریافت و بازپرداخت، رسید، صندوق | مانده قابل حسابرسی؛ نه پردازش بانکی |
| OPS | ضمانت صحت عملیات | idempotency، revision، audit، رخداد دامنه و تحویل | بازیابی نتیجه و کنترل لغو مجوز، تکرار و همگام‌سازی |

```mermaid
flowchart TD
  IAM[هویت و نشست] --> ORG[سازمان و عضویت]
  IAM --> PAT[هویت بیمار و رابطه]
  ORG --> SCH[تقویم و نوبت]
  PAT --> SCH
  PAT --> CARE[درمان و تجویز]
  SCH --> CARE
  SCH --> FIN[دفتر مالی شعبه]
  CARE --> COM[پیام و پیگیری]
  SCH --> COM
```

هر فلش وابستگی منطقی است، نه الزام به microservice یا کپی یک DB. OPS در همه تغییرات اثرگذار مشترک است. مرز انتشار: هر دامنه فقط اطلاعات مورد نیاز دامنه دیگر را می‌دهد؛ مثلاً مالی نام یادداشت یا نتیجه تمرین لازم ندارد و زمان آزاد تقویم دلیل خصوصی را منتشر نمی‌کند.

## ۲. قرارداد مفاهیم مشترک

- **شناسه**: پایدار، opaque و غیرقابل تفسیر به نام/شماره/شعبه؛ ID داخلی از رمز دسترسی متفاوت است. ID مرجع معتبر از سرور، ID موقت آفلاین فقط برای پیش‌نویس و تطبیق نتیجه استفاده شود. `revision` وضعیت فعلی رکورد تغییرپذیر را مشخص می‌کند؛ `version` نسخه تاریخی غیرقابل بازنویسی (مثلاً نسخه تجویز) است. تمامی روابط باید هم‌زمینه و سازگار باشند.
- **ActorRef**: حساب عامل، شخص عامل، عضویت یا نوع مجوز خود/همراه، workspace و site در عمل سازمانی؛ هنگام ثبت از نشست معتبر و مجوز منبع به‌دست می‌آید، نه فیلد ادعایی کلاینت. عامل سیستمی با هویت مشخص و اختیار محدود خود؛ هیچ عمل دائمی از طرف کاربر ناشناس. لغو عضویت گذشته را بی‌نام نمی‌کند.
- **ScopeRef**: `workspaceId` (کلینیک یا مطب)، `siteId` در موارد شعبه‌ای، `patientRecordId` برای پرونده محلی، `careCaseId` برای رابطه بالینی. scope مستقیماً از منبع authoritative به‌دست می‌آید. برچسب ``all``/``private`` پیش‌فرض فرانت scope واقعی نیست.
- **Time**: `occurredAt` لحظه معتبر رخداد، `recordedAt` لحظه ثبت سرور؛ برای گزارش دیرهنگام می‌توان تاریخ فعالیت تجویزی را جدا نگه داشت. `LocalDate` تاریخ مدنی میلادی، `LocalTime` ساعت محلی، `TimeZone` شناسه IANA (پیش‌فرض نمونه `Asia/Tehran`). نوبت start/end با timezone و تاریخ محلی شعبه ثبت شود. هفته در نمایش شنبه‌آغاز؛ محاسبه و تبادل مستقل از ارقام/تقویم UI. برای ساعت محلی مبهم/ناموجود (تغییر offset) عملیات تا انتخاب لحظه معتبر رد شود؛ رکورد قدیمی با تغییر timezone بازنویسی نشود.
- **Money**: `amountMinor` عدد صحیح (واحد توافق‌شده) با `currencyCode` و سیاست scale؛ نه float و نه نامشخص بودن ریال/تومان. پیشنهاد B02 نمایش تومان و واحد پایه ریال در بازار نمونه، بازار و تعرفه واقعی هنوز تصویب جزئی نشده‌اند. مختلط‌کردن ارز در یک مانده یا صندوق ممنوع؛ تبدیل نرخ ارز خارج P0.
- **Data classification**: عمومیِ تاییدشده (کاتالوگ محدود)، داخلی عملیاتی، هویتی و اداری، بالینی خصوصی/اشتراکی، مالی، امنیتی/حسابرسی. «اشتراک با بیمار» عمومی نیست. دادهٔ حساس نباید در URL عمومی، telemetry یا پوشش خطا ظاهر شود.

## ۳. هویت، سازمان و بیمار — IAM / ORG / PAT

### تفکیک ۳ مفهوم مهم

- `Person` یک انسان است حتی اگر هم‌زمان کاردرمانگر و بیمار باشد؛ بدون حساب هم می‌تواند سوژه پرونده باشد. `Account` هویت ورود یک انسان فعال با شناسه و روش تایید است؛ شماره تلفن خانواده شناسه بیمار نیست و شماره مشترک برای چند فرزند به معنی حساب مشترک نیست. `PatientSubject` هویت داخلی بیمار است و لزوماً حساب ندارد. برای بیمار ثبت پذیرش قبل از تایید ارتباط می‌تواند provisional باشد. پیوند یا ادغام فقط پس از اثبات رابطه و فرایند مجاز؛ هیچ مرکز دیگری قادر به کشف پرونده فرد از روی شماره یا ID جهانی نیست.
- `Workspace` مرز مالکیت کلینیک یا مطب مستقل است. `Site` یک شعبه یا محل کاری در همان Workspace است؛ مطب مستقل workspace مخصوص خودش با حداقل یک site منطقی دارد. یک سازمان چهار شعبه‌ای چهار سازمان نیست. درمانگر بین workspaceها با عضویت‌های مستقل همکاری می‌کند؛ هیچ عضویت کلینیکی به مطب او مجوز نمی‌دهد.
- `PatientRecord` پرونده اداری در یک workspace، `CareCase` پرونده/دوره درمانی در همان record. رکورد سازمانی به‌خودی‌خود مجوز بالینی نیست. پرونده بیمار در شعبه دیگر همان سازمان با `PatientSiteAccess` فعال و طبق مجوز عضو قابل مشاهده می‌شود. بدون این رابطه فقط هویت مجاز/حداقلی در فرایند مدیریتی مجاز؛ نه جستجوی فراگیر شعب. `CareTeamAssignment` درمانگر تعیین‌شده به CareCase با دامنه و مدت معتبر است. بیمار/همراه فقط نمای منتشر به‌علاوه اطلاعات عملیاتی مجاز را می‌بینند.

```mermaid
flowchart TD
  Person[Person] -->|۰ یا ۱ حساب فعال| Account[Account]
  Person -->|۰ یا ۱ هویت بیمار| Subject[PatientSubject]
  Account -->|چند عضویت| Membership[Membership]
  Subject -->|پرونده مستقل به ازای مرکز| Record[PatientRecord]
  Record -->|۱ یا چند دوره در طول زمان| Case[CareCase]
  Account -->|مجوز همراه برای بیمار مشخص| Grant[PatientAccessGrant]
  Grant --> Subject
```

```mermaid
flowchart TD
  Workspace[Workspace] -->|۱ تا چند| Site[Site]
  Workspace -->|چند| Member[Membership]
  Member -->|۱ تا چند محدوده مجاز| Scope[MembershipScope]
  Scope --> Site
  Workspace -->|پرونده‌های محلی| Record[PatientRecord]
  Record --> Access[PatientSiteAccess]
  Access --> Site
```

### فهرست موجودیت‌ها: هویت و عضویت

| موجودیت | فیلدهای کلیدی مفهومی | مالک و تغییرپذیری |
|---|---|---|
| `Person` | personId، نام، هویت/اطلاعات پایهٔ تاییدشده یا provisional؛ تاریخ تولد اختیاری | سامانه هویت؛ محدود، به‌روزرسانی با provenance؛ هیچ فهرست عمومی |
| `ContactPoint` | owner، نوع و مقدار نرمال، verification و purpose | شخص/حساب؛ شماره قابل تماس اداری الزاماً credential تاییدشده نیست |
| `Account` | accountId، personId، state، credential refs، security revision | هویت؛ یکتایی ورود معتبر، ممنوعیت اتصال یک credential تاییدشده به چند حساب فعال؛ چند فرزند بدون حساب خود ممکن‌اند |
| `AuthChallenge` | challengeId، purpose، recipient ref، expiry، attempts، consumedAt | هویت؛ کوتاه‌عمر، یک‌بارمصرف؛ کد خام در لاگ/مدل عمومی نه |
| `Session` | sessionId، accountId، device ref، issued/expiry/revoked، auth state | هویت؛ لغو مستقل از عضویت؛ secret در نما یا audit عمومی نه |
| `Invitation` | invitationId، intended receiver/verification constraints، نوع `membership`/`self_access`/`caregiver_access`، issuer، scope، expiry، state | صادرکننده مجاز در scope؛ کد به تنهایی اختیار نامحدود نمی‌دهد؛ مصرف اتمیک برای scope دقیق |
| `Workspace` | workspaceId، kind `clinic`/`private_practice`، name، state، settings ref | مالک سازمانی؛ در مطب مالک حرفه‌ای مشخص، بدون اشتراک خودکار با کلینیک |
| `Site` | siteId، workspaceId، name، timezone، location type، state | فضای کاری؛ تغییر timezone/محل آینده دارای نسخه، تاریخچه ثابت |
| `Membership` | membershipId، accountId، workspaceId، status، starts/ends، inviter | سازمان؛ نه سهمیه دسترسی به همه پرونده‌ها |
| `MembershipScope` | membershipId، siteId یا workspace-level محدوده، valid dates | سازمان؛ scope صریح؛ شعبه نفی مجوز بالینی نمی‌کند چون اساساً مجوز بالینی جداست |
| `PermissionGrant` | grantId، membershipId، role bundle، permissions محدود، scope، grantor، expiry، status | سازمان؛ فقط grantable actions، عدم خودارتقا و ثبت audit؛ نقش ثابت مجوزهای صریح را بسته‌بندی می‌کند |
| `PractitionerProfile` | practitionerId، personId، profession، specialties، age ranges، professional ref/status | درمانگر/تایید حرفه‌ای؛ شناسه حرفه‌ای پایدار در همه workspaceها؛ نه تأیید حرفه‌ای ادعایی خودکار |
| `ServiceOffering` | serviceId، workspaceId، site applicability، category، modality، allowed durations، active، capacity=1 P0 | سازمان؛ فعال بودن و capability درمانگر شرط رزرو، گروهی خارج ظرفیت P0 |
| `ServiceProviderAssignment` | serviceId، siteId، practitionerId، membershipId، valid range | مرکز/مطب؛ درمانگر مجاز به خدمت و محل، مستقل از رابطه پرونده |
| `PriceRuleVersion` | serviceId، site، duration، effectiveFrom/To، Money، discount/cancellation policy refs | نقش تعرفه مجاز؛ immutable پس از استفاده؛ D08/D09 قبل از عملیات واقعی |

### فهرست موجودیت‌ها: بیمار و دسترسی

| موجودیت | فیلدهای کلیدی مفهومی | مالک/حساسیت |
|---|---|---|
| `PatientSubject` | subjectId، personId، identity state `provisional`/`verified`، internal linking refs | هویت بیمار؛ cross-workspace داخلی فقط برای پیوند اثبات‌شده و کنترل تداخل؛ ID داخلی در نماهای اداری منتشر نشود |
| `PatientRecord` | patientRecordId، workspaceId، subjectId، display identity، contact refs، birthDate یا AgeSnapshot، archive state، createdBy | سازمان؛ یکتایی رکورد فعال برای همان subject شناخته‌شده در workspace پس از تأیید؛ پروفایل اداری محلی و provenance، تغییر نام/تماس در A خودکار B را تغییر ندهد |
| `AgeSnapshot` | reported age، year/month، asOfDate، source؛ یا derived age از birthDate | مقدار مفهومی؛ null/unknown نه صفر، ناسازگاری DOB و age با اصلاح صریح |
| `PatientSiteAccess` | patientRecordId، siteId، relation reason، starts/ends، state | سازمان؛ پذیرش به پرونده شعبه مجاز، نقل/پیوند شعبه با فرایند مجاز بدون افشای بین سازمانی |
| `PatientAccessGrant` | grantId، accountId، subjectId، kind `self`/`caregiver`، scope (record(s)/explicit actions)، consent/verification refs، valid range، status | سوژه/مرجع تایید مجاز؛ account مالک/همراه مشخص، اختیار قابل لغو، تفویض ضمنی ممنوع؛ کودک/رضایت نیاز به سیاست تصویب‌شده D03 |
| `CareCase` | careCaseId، patientRecordId، workspaceId، open/close dates، treatment category، status | درمانی در همان workspace؛ می‌تواند پیش از تخصیص متخصص منتظر باشد، clinical content تا تعیین مجاز نه |
| `CareTeamAssignment` | caseId، practitionerId، membershipId، permissions (care author/read/clinical review)، effective window، grantor، state | مرجع مجاز تخصیص تیم؛ عضویت و رابطه فعال هر دو لازم؛ نقش مدیر تخصیص از حق خواندن محتوا جداست |
| `IdentityLinkReview` | candidate refs within authorized process، evidence status، decision actor/date، linkage history | فرایند تایید هویت محدود؛ P1 ادغام کامل، P0 دعوت/پیوند اثبات‌شده؛ عدم افشای cross-tenant و عدم ادغام با نام/تلفن |

### روابط و قیود هویت/پرونده

| قید | اثر |
|---|---|
| Person ↔ Account | در P0 حداکثر یک حساب فعال برای شخص اثبات‌شده؛ recovery/انتقال حساب در فرایند جدا، نه ایجاد حساب خودکار شیء بیمار |
| Workspace ↔ Membership / Site | هر Membership متعلق به یک workspace/account؛ هر Site دقیقاً یک workspace؛ scope site باید متعلق به همان workspace باشد |
| Practitioner ↔ ServiceProviderAssignment | خدمت، محل و عضویت هم‌workspace، پزشک/درمانگر فعال و تطابق هویت عامل/عضو |
| PatientSubject ↔ PatientRecord | ۰ تا چند workspace مستقل؛ یک پرونده شناخته‌شده در workspace، provisional duplicates ممکن؛ پوشش تداخل سراسری فقط تا حد هویت پیوند معتبر، نه وعده تشخیص duplicate ناشناخته |
| PatientRecord ↔ PatientSiteAccess | ۰ تا چند شعبه همان workspace؛ پرونده بدون دسترسی شعبه در جستجوی پذیرش نمایان نیست؛ اعطای دسترسی به شعبه دیگر نیازمند عمل مجاز |
| PatientRecord ↔ CareCase ↔ CareTeamAssignment | ۰ تا چند دوره درمان؛ هر دوره یک record؛ هر assignment عضو درمانگر مجاز همان workspace، بازه مشخص؛ دریافت نوبت به تنهایی به معنی مجوز خواندن سوابق قدیمی نیست |
| PatientAccessGrant ↔ person/account & subject | صادر به یک حساب برای یک subject، دامنه رکوردها یا self صریح؛ چند همراه/بیمار ممکن؛ revoke بلافاصله در درخواست جدید؛ مشاهده سوابق پس از خاتمه رابطه طبق سیاست D07/D15 و grant معتبر، پیش‌فرض عدم گسترش |

## ۴. تقویم، شیفت و نوبت — SCH

```mermaid
flowchart TD
  Site[Site] --> Rule[ShiftRule / Exception]
  Practitioner[PractitionerProfile] --> Rule
  Practitioner --> Block[PrivateBlock]
  Practitioner --> Appointment[Appointment]
  Record[PatientRecord] --> Appointment
  Appointment --> Attendance[AttendanceEvent]
  Appointment --> Request[BookingRequest]
  Series[BookingSeries] --> Appointment
```

| موجودیت | کلیدهای مفهومی | مالک/قید |
|---|---|---|
| `ShiftRule` | ruleId، practitionerId، siteId، effective dates، weekdays، intervals، default travel buffer ref، revision | مجاز سازمان/مطب؛ بدون تغییر گذشته؛ هم‌پوشانی incompatible shifts بررسی شود |
| `AvailabilityException` | exceptionId، siteId/practitionerId، local date/start/end، kind break/leave/override، expiry، revision | نقش شیفت؛ تاثیر نوبت‌های معتبر پیش از اعمال؛ بدون حذف آنها |
| `PrivateBlock` | blockId، practitionerId، start/end instant، private reason، state | درمانگر خود؛ در نماهای سازمان فقط busy مبهم/پیشنهاد زمان آزاد |
| `TravelPolicy` | location pair/type، buffer minutes، applicability/effective dates | سیاست تقویم؛ در P0 بیشینه buffer محل‌های فیزیکی متفاوت، آنلاین مستثنی طبق D06؛ exact itinerary خصوصی |
| `BookingSeries` | seriesId، workspaceId/siteId، practitioner/record/service refs، recurrence kind/interval/count/time zone، revision، start local | صاحب نوبت؛ rule اولیه و lineage؛ هر رخداد ID جدا؛ تغییر دامنه با تاریخچه |
| `Appointment` | appointmentId، workspaceId، siteId، patientRecordId/subject internal، practitionerId، service snapshot، optional careCaseId، seriesId، modality، start/end instant، timezone/local date، lifecycle، revision | شعبه/مطب صاحب؛ ظرفیت فردی سراسری، داده خارجی مخفی؛ تغییر site/practitioner/service پس از ایجاد در P0 خارج scope جابه‌جایی زمان و نیاز به عملیات جدا |
| `AppointmentEvent` | appointmentId، from/to، before/after subset، actor، occurredAt، reason، version | append-only؛ تغییر تاریخ/زمان/وضعیت و سابقه اصلاح، بدون یادداشت بالینی |
| `AttendanceEvent` | appointmentId، kind `arrived`/`arrival_corrected`، effective/recorded time، actor/reason | ثبت حضور عملیاتی؛ distinct from starting clinical encounter؛ `arrivedAt` نمای مشتق نه overwrite خام |
| `BookingRequest` | requestId، kind `new`/`reschedule`/`cancel`، owner scope، subject/record، appointment ref + base revision (برای change)، desired windows، reason، originator، expiry، state | مستقل؛ برای جدید بدون appointment، برای تغییر/لغو نوبت معتبر؛ یک pending برای هر appointment؛ authorize destination؛ ظرفیت نمی‌گیرد |
| `BookingDecision` | requestId، decision، actor، decidedAt، reason، chosen time، resulting appointment refs/revision | append-only؛ قبول فقط در تغییر قطعی موفق، رد/انصراف/انقضا دلیل؛ بدنه خارجی بدون داده سایر workspaces |

### نمای ظرفیت (مشتق، نه رکورد مالک)

`BookableWindows` از ShiftRule + exceptions + `PrivateBlock` + تعهد occupancy همه مراکز برای همان Practitioner و PatientSubject شناخته‌شده + TravelPolicy + service eligibility محاسبه می‌شود. شیفت alone رزرو نیست؛ سری هر رخداد را جدا می‌سنجد؛ وضعیت pending درخواست ظرفیتی ندارد. موارد خارجی صرفاً «در دسترس نیست»؛ هیچ شناسه event، مرکز، مراجع یا دلیل در پاسخ. تعارض مراجع در کل سامانه برای subject پیوندشده قابل تشخیص است؛ برای دو subject provisional نامرتبط تشخیص جهانی هویت تضمین‌پذیر نیست. ریسک با پیوند تاییدشده کاهش می‌یابد، نه افشای داده بین سازمان.

## ۵. درمان و گزارش — CARE

```mermaid
flowchart TD
  Case[CareCase] --> Plan[TreatmentPlan]
  Plan -->|نسخه‌های ثابت| Rev[PlanRevision]
  Rev --> Item[PrescriptionItem]
  Item --> Occ[ExerciseOccurrence]
  Exercise[ExerciseDefinition] --> ExRev[ExerciseVersion]
  ExRev --> Item
  Occ --> Outcome[OutcomeRecord]
  Outcome --> Amendment[OutcomeEvent]
```

| موجودیت | مفاهیم کلیدی | مالک/قید |
|---|---|---|
| `ClinicalEncounter` | encounterId، caseId، appointmentId، practitionerId، startedAt/completedAt، status | درمانگر مجاز در CareCase؛ ۰ یا ۱ encounter مورد P0 هر نوبت، start/end اتمیک با lifecycle نوبت؛ پذیرش صرفاً وضعیت اجرایی نه clinical body |
| `ClinicalGoal` | goalId، caseId، title، target، createdBy، state، valid dates | CareCase، خصوصی مگر اشتراک صریح بخش مجاز؛ تغییر از طریق ثبت تاریخچه |
| `GoalAssessment` | goalId، observation، stage، author، assessedAt، recordedAt | بالینی خصوصی؛ append-only/اصلاح نسخه‌دار؛ stage از outcome مشتق نمی‌شود |
| `ClinicalNote` | noteId، caseId، optional encounterId، author، current revision، visibility policy | درمانگر صاحب رابطه؛ private default، اشتراک کنترل‌شده به نسخه انتخابی؛ note encounter حتماً case یکسان |
| `NoteRevision` | noteId/version، body، actor، recordedAt، amendment reason | تاریخی؛ تغییر و اشتراک explicit، انتشار نسخه بعدی خودکار نیست |
| `ExerciseDefinition` | exerciseId، namespace system/clinician/workspace approved، owner، category، state | کاتالوگ؛ تمرین شخصی فقط صاحب/اشتراک مجاز؛ قابلیت P0 خواندن نمونه و authoring محدود |
| `ExerciseVersion` | versionId، exerciseId، title، instructions، difficulty، age metadata، default dose، media refs، approval state | نسخه immutable مورد تجویز؛ تغییر تعریف در آینده تجویز گذشته را عوض نکند؛ تایید محتوا پیش از انتشار واقعی |
| `ExerciseFavorite` | accountId/practitionerId، exerciseId، markedAt | ترجیح درمانگر؛ نه حق خواندن محتوای exercise؛ از دست دادن دسترسی کاتالوگ غلبه می‌کند |
| `PlanTemplate` | templateId، owner، title، reusable items، sanitized content، source ref optional | الگوی قابل استفاده بدون patient data؛ P1 کپی/بازاستفاده پیشرفته؛ template رکورد فعال بیمار نیست |
| `TreatmentPlan` | planId، caseId، owner، lifecycle، current draft ref، lineage | متعلق به CareCase؛ بیمار می‌تواند چند plan داشته باشد (هرکدام مستقل)؛ draft/نسخه منتشر جدا |
| `PlanRevision` | revisionId/version، planId، effectiveFrom/To local date inclusive، authoredBy، publish state/recordedAt، plan timezone، supersedes | محتوا و بازه تجویز منتشرشده immutable؛ پایان اثر نسخه از طریق event/successor rule، نه دستکاری مخرج گذشته |
| `PrescriptionItem` | itemId، revisionId، exerciseVersionId، ordered index، weekdays، dose/reps/duration، customized instructions/media | نسخه تجویز؛ یک exercise per plan revision طبق فرانت؛ dose snapshot مستقل از کاتالوگ آینده |
| `ExerciseOccurrence` | occurrenceId، revisionId/itemId، caseId derived، scheduled local date، status eligibility، published snapshot | رکورد منطقی رخداد ثابت و یکتا برای item/date؛ گذشته ثابت؛ آینده superseded با event، نه حذف تاریخچه؛ تکرار تمرین در چند برنامه مستقل |
| `OutcomeRecord` | outcomeId، occurrenceId، current event ref، revision | صفر یا یک وضعیت جاری برای occurrence؛ نتیجه صریح نه missing؛ صاحب case، مجوز ثبت‌کننده |
| `OutcomeEvent` | eventId، outcomeId/occurrenceId، explicit result، reporter ActorRef، reporter kind، activity date، recordedAt، amendment reason/provenance، optional shared feedback | append-only؛ پنج حالت مشخص، اصلاح با actor و version، حذف خام نه؛ گزارش اشتراکی و ارزیابی خصوصی تفکیک |
| `ClinicalShareGrant` | grantId، caseId، resource ref + version، audience (self / specific caregiver account via grant / explicitly authorized case member)، purpose، expiry/revoked | اشتراک صریح مورد/نسخه؛ recipient entitlement معتبر نیز الزامی؛ خطر افشای فایل از مسیر دیگر ممنوع؛ plan publication و outcome view scope پیش‌فرض مجاز طبق سیاست، note/assessment خصوصی |

### قواعد درمانی ثابت

- `ClinicalEncounter` فقط رکورد بالینی یک Appointment در همان record/case و درمانگر؛ در صورت عدم وجود CareCase مجاز، آغاز بالینی باید پرونده و تخصیص مناسب ایجاد/تایید کند، نه اعطای دسترسی خودکار از روی رزرو.
- `PlanRevision` با هر publish، بازه اثر و آیتم‌های snapshot تعیین کند. هر رخداد روزانه با نسخه/آیتم/تاریخ یکتا؛ publish/renew آینده حق تغییر `ExerciseOccurrence` گذشته را ندارد. اگر نسخه جدید از تاریخ موثر شروع می‌شود، رخدادهای آینده نسخه قبلی superseded و غیرقابل گزارش خواهند شد؛ موارد دارای گزارش قبلی تصادفی (مثلاً امروز) محفوظ و تعارض اثر نیازمند تصمیم صریح؛ هیچ overwrite خام. جزئیات زمان‌بندی در [چرخه‌ها](B03-LIFECYCLES.md).
- `OutcomeRecord` در صورت نبود رویداد وجود ندارد (missing در نما مشتق می‌شود)؛ پنج نتیجه `independent`، `assisted`، `partial`، `unable`، `skipped`. هر اصلاح یک `OutcomeEvent` جدید. تاریخ فعالیت مستقل از زمان ثبت واقعی؛ future report ممنوع. نتیجه مشتق از تایمر، نگاه به تمرین یا باغ نیست.
- آمار: کل رخدادهای قابل گزارش تا تاریخ فعلی در بازه نسخه صحیح، reported و missing مجزا؛ complete = independent + assisted؛ completion rate = complete/reported؛ reported=0 → null؛ حضور بالینی/goal stage جدا. معیارها با محاسبه نمونه B02 یکسان؛ درصد نمایش گرد شده در UI.

## ۶. ارتباط، فایل و پیگیری — COM

| موجودیت | مفاهیم کلیدی | مالک/قید |
|---|---|---|
| `Conversation` | conversationId، caseId/recordId، subject، purpose، state | محدوده پرونده مجاز، نه گفتگوی عمومی بین کلینیک‌ها |
| `ConversationParticipant` | conversationId، accountId، member/access grant ref، starts/ends، role | عضویت مکالمه کافی نیست؛ هر بار اعتبار رابطه اصلی کنترل شود |
| `Message` | messageId، conversationId، sender ActorRef، createdAt، kind text/media/system، body/ref | پیام immutable مگر اصلاح دارای تاریخچه/حذف تحت سیاست؛ گیرنده از participant و entitlement؛ درخواست نوبت مستقل |
| `MessageReceipt` | messageId، recipientAccountId، accepted/delivered/read timestamps applicable | برای هر گیرنده جدا؛ read به معنی reviewed درمانگر نیست؛ delivery خارجی جدا |
| `FollowUpTask` | taskId، caseId، assigned practitioner/member، reason/ref (message/outcome/missed/renewal/reminder)، dueAt، review/action state | وظیفه کاردرمانگر؛ ایجاد مجاز، dedupe بر اساس source/reason؛ علامت مرور نتیجه بالینی را عوض نکند |
| `Reminder` | reminderId، target ref (appointment/plan/private)، creator، scheduledAt، timezone، preference/consent scope، state | وابسته به منبع و نسخه؛ تغییر/لغو منبع invalidate یادآوری قدیمی؛ اعلان کانال جدا |
| `Attachment` | assetId، uploader، content type detected، bytes، checksum concept، storageHandle internal، state `pending`/`accepted`/`rejected`/`revoked`، provenance | فایل مستقل با دسترسی deny پیش‌فرض؛ bytes خارج نما، handle غیرعمومی؛ پیش از پذیرش نمایش نه |
| `AttachmentLink` | assetId، resource ref (note revision, message, exercise version, plan item, record)، workspace/case scope، visibility | دسترسی با منبع/نسخه خاص، نه ID خام؛ منبع دیگر نباید از فایل خصوصی A به C نشت دهد؛ detach مجوز را از لینک مربوط کم کند |
| `NotificationPreference` | accountId، event type، channel، consent state، privacy option | حساب/ترجیحات مجاز؛ قانون پیام امنیتی/ورود جدا از اعلان تبلیغاتی/غیرضروری |
| `Notification` | notificationId، source event ID، recipient، category، minimal payload ref، readAt، state | نما فقط گیرنده مجاز؛ قبل نمایش عمیق، مجوز مجدد؛ کلینیک از محتوای بالینی اعلان نگیرد |
| `DeliveryAttempt` | notification/message ref، channel، provider result ref، attemptNo/time/status | رخداد تحویل مستقل؛ عدم موفقیت ارسال ثبت دامنه را برنگرداند |

## ۷. امور مالی عملیاتی — FIN

```mermaid
flowchart TD
  Service[PriceRuleVersion] --> Charge[VisitCharge]
  Appointment[Appointment] --> Charge
  Charge --> Adjust[ChargeAdjustment]
  Charge --> Move[MoneyMovement]
  Move --> Receipt[Receipt]
  CashDay[CashDay] -->|تراکنش‌های روز باز| Move
  CashDay --> Closure[CashClosure]
```

| موجودیت | فیلدهای مفهومی | مالک/قید |
|---|---|---|
| `VisitCharge` | chargeId، appointmentId، workspace/site، subject record ref، price rule version + snapshot service/duration/base amount/discount/amount/currency، revision/settlement state | یک charge پایه برای هر نوبت کلینیکی در P0؛ مبلغ/واحد پول ثبت‌شده، بدون وابستگی به تعرفه جاری؛ نسخه خصوصی بدون مالی کلینیک |
| `ChargeAdjustment` | chargeId، signed delta assessed amount، kind (discount correction/cancellation fee/other approved)، reason، actor/time، policy ref | append-only؛ **تغییر مبلغ قابل مطالبه** نه دریافت نقد؛ قیمت نهایی/لغو/غیبت فقط طبق سیاست مصوب؛ تغییر تعرفه گذشته نه |
| `CashDay` | cashDayId، siteId، businessDate local + zone snapshot، currency، state، revision | شعبه/روز/واحد پول؛ P0 یک صندوق روزانه به ازای شعبه؛ حق ثبت در روز باز و توسط عامل مجاز؛ cutoff/چندصندوقی نیاز تصمیم |
| `MoneyMovement` | movementId، chargeId، cashDayId، amount signed (positive received/negative returned/correction)، kind `payment`/`refund`/`receipt_correction`، method، reason، actor، occurredAt، recordedAt، original refs، operation ref | دفتر ثبت افزایشی؛ تغییر قبلی ممنوع، دارایی مالی متصل به branch charge، عملیات مستندسازی وجه واقعی دریافت/برگشت‌شده، نه انجام PSP |
| `RefundAllocation` | refundMovementId، original receipt movementId (یک یا چند allocation با مقدار مثبت)، amount | مجموع بازپرداخت از دریافت قابل بازپرداخت تعیین‌شده بیشتر نشود؛ اصلاح مرتبط در eligibility لحاظ؛ رقابت refund اتمیک؛ روش/تایید دوم طبق سیاست |
| `Receipt` | receiptId، number within agreed series scope، source movementId، snapshot amount/method/time/site/ref، issuedBy | هر movement تاییدشده یک رسید/سند ثابت، correction/refund رسید جدا؛ چاپ/پیش‌نمایش شماره جدید ایجاد نمی‌کند |
| `CashClosure` | closureId، cashDayId + final revision، expected/actual totals by method، variance، reason، actor/closedAt، closing receipt refs | snapshot غیرقابل بازنویسی؛ فقط یک closure معتبر پیش‌فرض؛ اختلاف بدون دلیل رد؛ اصلاح روز بسته در روز باز و مرجع به سند قبلی |

**محاسبات منطقی:** `chargeTotal = baseSnapshotAfterDiscount + Σ chargeAdjustments` (≥۰ و currency واحد). `netCollected = Σ signed MoneyMovements`؛ `balance = chargeTotal - netCollected`؛ مثبت = بدهی، صفر = تسویه، منفی = اعتبار/فزونی وصول قابل بررسی، نه حذف خودکار. بازپرداخت/اصلاح موجه باید از محدودیت net دریافتی و تخصیص معتبر عبور نکند. اگر لغو هزینه را کم کند، اعتبار ممکن است؛ بازپرداخت اقدام مجاز جدا و نه خودکار بعد لغو. جمع صندوق برای **روز ثبت معتبر مالی** همان MoneyMovements است؛ ChargeAdjustment چون پول جابجا نمی‌کند در وجه خالص صندوق وارد نشود. گزارش بدهی بر مبنای charge، نه مخلوط با دریافت روز. `CashClosure` immutable؛ اصلاح روز گذشته در روز باز با مرجع original، گزارش بازه بتواند اثر هر دو را نشان دهد. D08–D11 جزئیات مالی تولید هنوز باز، تا تصویب نرخ/سیاست و مجوز هیچ ثبت مالی واقعی مجاز نیست.

## ۸. ضمانت عملیات، audit و نماهای مشتق — OPS

| مفهوم | مسئولیت منطقی |
|---|---|
| `OperationRecord` | شناسه clientOperationId + actor/context/operation scope، request fingerprint، status/result ref و مهلت نگهداری. retry یک actor/scope با payload یکسان اثر دوم ندارد، payload متفاوت conflict. قبل بازگرداندن نتیجه، entitlement جاری کنترل شود. |
| `DomainEvent` | eventId، resource/type/revision، actor، server time، audience/source refs حداقلی؛ فقط نتیجه معتبر، نه نمایش نمونه؛ event publish/delivery ممکن است دوباره برسد و dedupe با eventId لازم. |
| `AuditEvent` | actor و context، verb، resource internal ref، scope، timestamp، outcome، reason و correlation ID؛ append-only دسترسی محدود، بدون متن خصوصی/OTP/session token/attachment bytes در لاگ؛ audit از DomainEvent قابل مشاهده بیمار جدا. |
| `ClientSyncCheckpoint` | actor/scope/device projection و cursor opaque، last fetched + policy validity؛ انتخاب scope مجاز، checkpoint مالکیت تازه ایجاد نمی‌کند؛ رکورد revoked از نما/cache خارج شود. فرمت و روش ذخیره B04/B05. |
| `ExportJob` | requestor/scope، fields allowed، status، time-limited artifact ref؛ مجوز در تولید و دریافت، ثبت audit، عدم تضمین ناشناس‌بودن متن آزاد. |

نماهای `TodayAgenda`، `BookableWindows`، `PatientDirectory`، `PublishedDailyPlan`، `ProgressSummary`، `CashSummary` و `FollowUpQueue` read model منطقی هستند نه مالک رکورد. شمارنده‌ها نیز scoped هستند. B04 تصمیم می‌گیرد آیا این نماها محاسبه مستقیم، materialized یا cache باشند. `OperationRecord` و `AuditEvent` مجوز عبور از مرز scope یا مشاهده همه رخدادها ایجاد نمی‌کنند.

## ۹. مرز تغییر یکپارچه و قیدهای دامنه

شناسه‌های Ixx برای ارجاع در اسناد دیگر پایدارند؛ نحوه کنترل فنیِ رقابت و اتمیک بودن در B04/B05 تعیین می‌شود.

| ID | قید/تغییر منطقی | مرز موفق/ناموفق |
|---|---|---|
| I01 | هویت/OTP/دعوت یکبار مصرف | تایید و مصرف فقط یک بار، grant دقیق و مجوز جاری صادرکننده، رد/انقضا بی‌اثر |
| I02 | scope و entitlement فعلی | membership/site + explicit permission + relationship/access grant + منبع هم‌زمینه، default deny؛ منع self-grant؛ هر read/error/export/attachment نیز بررسی |
| I03 | پرونده محلی مستقل از subject | پیوند تاییدشده بدون افشا، شماره مشترک ادغام نیست، site access و care assignment معتبر؛ آرشیو بدون حذف تاریخچه |
| I04 | نوبت و ظرفیت | کنترل provider+subject (شناخته‌شده) across workspace، shift/block/travel، half-open interval؛ رقابت دقیقاً یک ثبت؛ عدم افشای تعهد خارجی |
| I05 | سری و جابجایی | مجموعه رخدادهای قابل تغییر، کنترل با هم، یا تمام تغییر موفق یا هیچ، گذشته/ترمینال ثابت |
| I06 | تغییر شیفت | قبل commit همه نوبت‌های affected و revision دوباره اعتبارسنجی؛ تداخل جدید → رد، هیچ لغو خودکار |
| I07 | درخواست | pending بدون اشغال؛ قبول و ثبت/لغو/تغییر appointment + status درخواست در یک تغییر معتبر؛ ناکامی → pending/نوبت قبلی ثابت؛ decision history |
| I08 | حضور/درمان | arrival مستقل؛ start/end lifecycle و ClinicalEncounter هماهنگ؛ دو فعال همزمان practitioner ممنوع؛ سابقه اصلاح append-only |
| I09 | نسخه تجویز | انتشار نسخه و تولید/تعیین رخدادهای یکتا برای دوره معتبر یک تغییر منطقی؛ draft/template بیرون vista بیمار؛ تاریخچه گذشته غیرقابل بازنویسی |
| I10 | نتیجه | یک outcome current per occurrence، actor و revision، append-only outcome event، retry بدون تکثیر و stale conflict؛ missing مشتق |
| I11 | پیشرفت | denominators از رخدادهای نسخه تاریخی، independent + assisted / reported، missing separately و صفر گزارش null، goal state مستقل |
| I12 | پیام/فایل | مجوز مکالمه و منبع/نسخه فایل، گیرنده جاری؛ event read ≠ reviewed؛ media قبل accepted نامرئی؛ revocation موثر در دسترسی بعدی |
| I13 | مبالغ | snapshot تعهد+ChargeAdjustment جدا از MoneyMovement، واحد پول روشن، refund allocation cap و no negative collected از برگشت بی‌اعتبار، receipt ثابت |
| I14 | روز مالی | ثبت وجه و receipt/operation result (و refund allocation) باید همراه باشند؛ بستن روز با جریان ثبت رقابتی ترتیب واحد داشته باشد؛ بدون ورود بعد بسته و بدون duplicate |
| I15 | idempotency/revision | تکرار payload همان actor+scope→همان اثر/نتیجه مجاز، payload متفاوت/stale → conflict، عدم بازگرداندن داده خارج مجوز پس از لغو |
| I16 | publication و audit | رخداد اعلان/تغییر تنها پس از commit معتبر، dedupe مصرف‌کننده، شکست ارسال اصل ثبت را برنگرداند؛ audit مجاز بدون secret |
| I17 | آفلاین/زمان | ثبت قطعی رزرو و پول فقط آنلاین با سرور؛ گزارش queued پس از تایید مجوز/نسخه/مهلت؛ تاریخ معتبر از منبع و timezone، کش scoped |

**مرز انطباق:** این مدل اصول طراحی حفاظت از داده و ثبت صحت را اعمال می‌کند؛ تاییدیه حقوقی/بالینی/حسابداری نیست. قبل داده واقعی، بازار عرضه و سیاست رضایت/سرپرستی، نگهداری/حذف، امنیت، نرخ و قواعد مالی و clinical content باید تایید تخصصی شوند.

**الحاقیه D11/B07-03:** charge هر نوبت جدید خصوصی نیز مانند کلینیک در workspace صاحب نوبت ایجاد می‌شود. CheckoutTerms در charge snapshot؛ SyntheticCheckoutIntent با amount/revision/account/context و expiry؛ SyntheticCheckoutReceipt append-only مستقل از cash/card ledger با مرجع original و payee snapshot. مانده مشترک و currency exact، بدون تسویه واقعی. [سند](B07-03-COM-FIN-OPS-CLIENTS.md).
