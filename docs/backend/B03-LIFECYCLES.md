# B03 — چرخه وضعیت و قواعد تغییرات دامنه

**طرح منطقی v0.1** · نام وضعیت‌ها مستقل از متن فارسی، برای طراحی API/Schema بعدی. این سند قرارداد رفتاری است؛ سازوکار transaction، قفل، صف و تحویل رویداد در B04/B05 انتخاب می‌شود. در صورت ابهام در سیاست عملیاتی/بالینی/مالی، عملیات واقعی نباید با حدس موفق اعلام شود. قیدهای Ixx در [مدل دامنه](B03-DOMAIN.md) و actionها در [ماتریس مجوز](B03-AUTHORIZATION.md) تعریف شده‌اند.

## ۱. هویت و روابط کاری / مراقبت (I01–I03)

| منبع | وضعیت و انتقال | پیش‌شرط / نتیجه |
|---|---|---|
| Account | `pending_verification` → `active` → `suspended` / `closed` | تنها پس از تایید معتبر؛ suspended/closed نشست عملیاتی جدید ندارد؛ recovery/reactivation فرآیند جداگره و audit |
| AuthChallenge | `issued` → `verified_consumed` / `expired` / `locked` / `superseded` | کد موقت، محدودیت تلاش و purpose؛ یک بار با موفقیت مصرف؛ درخواست جدید طبق کنترل resend؛ نتیجه قبلی replay بدون ایجاد grant جدید |
| Session | `active` → `expired` / `revoked` | خروج/لغو حساب مجوز درخواست بعدی را قطع می‌کند؛ بازیابی فقط احراز جدید/فرایند refresh مجاز |
| Invitation | `pending` → `accepted` / `declined` / `expired` / `revoked` | گیرنده تاییدشده، issuer همچنان مجاز و scope همان دعوت. `accepted` و membership/grant معتبر مربوط هم‌زمان ایجاد شوند (برای رابطه نیازمند evidence، دعوت ممکن است درخواست تایید بسازد، نه grant فعال تا تصویب). عدم پذیرش مجدد |
| Membership / Scope / PermissionGrant | `pending` → `active` → `suspended` / `revoked` / `expired` | نقش/مدت/site صریح، تغییر مجوز با actor؛ revocation دسترسی تازه را قطع می‌کند، تاریخچه را پاک نمی‌کند؛ بازگشایی دوره جدید/تصمیم مجاز |
| PatientSubject | `provisional` → `verified` | اثبات پیوند هویت/subject؛ بدون کشف پرونده سایر مراکز یا sole phone merge؛ ادغام acknowledged در P1؛ قابلیت self/caregiver منوط به Grant معتبر |
| PatientRecord | `active` → `archived` → `active` | آرشیو برگشت‌پذیر و تاریخچه ثابت؛ نمایش تعهد باز؛ بستن یا لغو بدهی/نوبت/برنامه خودکار نیست؛ در archived رزرو/تجویز جدید پیش‌فرض منع |
| PatientSiteAccess | `active` → `revoked` / `expired` | افزودن سایت همان workspace توسط عامل دارای scope، بدون افشای بین سازمانی؛ تاریخچه باقی |
| PatientAccessGrant | `pending_review` → `active` → `revoked` / `expired` | self/caregiver، actionها و record scope صریح؛ لغو باعث توقف outcome/message/read queue تازه. فرآیند تایید/رضایت D03 پیش از داده واقعی نهایی شود |
| CareCase / CareTeamAssignment | case `pending_assignment` → `active` → `closed`؛ assignment `pending` → `active` → `ended`/`revoked` | درمانگر با عضویت واجد شرایط و تخصیص معتبر؛ بستن case تاریخچه را حذف نمی‌کند؛ عملیات پزشکی جدید برای case/assignment پایان‌یافته منع، سیاست دسترسی تاریخی D07/D15. Reopen در صورت نیاز با تصمیم صریح؛ پرونده جدید از قبلی مستقل |

## ۲. تقویم و نوبت (I04–I08)

### ۲.۱ محاسبه زمان و رزرو

1. `Appointment` یک بازه half-open `[start,end)` با duration مثبت و timezone سایت/محل دارد. `start/end` لحظه معتبر؛ شیفت و تکرار از زمان محلی و date استاندارد ساخته می‌شوند؛ مدت‌ها برحسب دقیقه. اگر یک بازه به مرز روز محلی می‌رسد، P0 الگوی شیفت روزانه بدون عبور نیمه‌شب است؛ اگر نیاز شبانه تایید شود در B05 پوشش داده شود. عدم عبور نیمه شب یک پیش‌فرض B03 برای نسخه نخست مطابق طرح روزانه است، نه الزام دائمی محصول.
2. مجاز بودن خدمت، provider assignment، membership، record/site relation، تقدم تاریخ، shift/exception/block بررسی شود. ظرفیت درمانگر در workspaceهای مختلف و مطب، همین‌طور subject بیمار شناخته‌شده در همه مراکز، باید بررسی شود. busy خارجی فقط busy. در یک محل buffer صفر، `[09:00,09:45)` و `[09:45,10:30)` متداخل نیستند؛ برای محل فیزیکی متفاوت اگر نیاز سفر است، buffer بیشینه دو سیاست قبل و بعد candidate اعمال شود. D06 جلسه تماما آنلاین مستثنی: در P0 اگر یکی از جلسه‌ها آنلاین است نیاز سفر در فرانت صفر؛ حالت online در محل فیزیکی مشخص نیست، تصمیم دقیق سفر mixed در B04/B05 با محصول مرور شود (برای پایلوت از فرض فرانت استفاده شود، نه وعده زمان واقعی).
3. Preview advisory است، نه hold. `BookingRequest.pending` نیز ظرفیت نمی‌گیرد. عملیات قطعی باید با مشاهده نهایی معتبر و کنترل رقابت **همه** بازه‌ها یکجا موفق یا رد شود. تاریخ‌ها/ساعت‌های فرانت معتبر به خودی خود نیستند. خطا فقط علت عمومی/alternative مجاز؛ نه `appointmentId` متداخل دیگر.
4. سری P0 `daily`/`weekly`/`biweekly`، count ۲–۱۲، local date + local start/timezone + duration. هر رخداد `appointmentId` مستقل؛ `seriesId` برای lineage. تغییر یک/آینده/همه فقط رخدادهای واجد شرایط آینده و هنوز شروع نشده، گذشته/canceled/completed/no_show/in_progress تغییر نکند. دامنه `all` یعنی همهٔ واجد شرایط، نه override تاریخچه. اگر یکی از candidateها متعارض است هیچ تغییر جزئی؛ سری از خود رخدادهای جدید هم تداخل نداشته باشد. تغییر نوع خدمت/شعبه/درمانگر خارج جابه‌جایی معمول P0 (فرایند جدید + قواعد مالی/ظرفیت به تصمیم محصول).
5. تغییر `ShiftRule`، استثنا و private block الگو/بازه را پیش‌نمایش و impact نوبت‌های معتبر محاسبه کند؛ کنترل نهایی revision و اثر (از زمان preview ممکن است نوبت جدید باشد). در صورت اثر حل‌نشده رد، ابتدا از مسیر تغییر/لغو نوبت اقدام شود؛ تاریخچه پیشین و نام‌های خارجی محفوظ.

### ۲.۲ وضعیت نوبت

```mermaid
stateDiagram-v2
  [*] --> scheduled: رزرو قطعی
  scheduled --> confirmed: تایید مجاز
  confirmed --> scheduled: جابه‌جایی زمان
  scheduled --> in_progress: شروع درمان
  confirmed --> in_progress: شروع درمان
  in_progress --> completed: پایان درمان
  scheduled --> canceled: لغو مجاز
  confirmed --> canceled: لغو مجاز
  scheduled --> no_show: ثبت غیبت مجاز
  confirmed --> no_show: ثبت غیبت مجاز
  completed --> [*]
  canceled --> [*]
  no_show --> [*]
```

| عمل | از → به | عامل/قیود | اثر |
|---|---|---|---|
| ایجاد | none → `scheduled` | صاحب رزرو یا delegated، I04/I05 | ظرفیت اشغال و event ثبت؛ شناسه و service/price context snapshot؛ نمایش مجاز سه اپ |
| تایید | `scheduled` → `confirmed` | اختیار `appointment.confirm`، نه صرف خواندن پیام/پرداخت | ظرفیت ثابت، تاریخچه تایید |
| جابه‌جایی | `scheduled` → `scheduled`؛ `confirmed` → `scheduled` (پیشنهاد B03 در تغییر زمان، تایید جدید لازم) | scope، پیش از شروع و شرایط attendance؛ D04، کنترل revision/ظرفیت کامل و درخواست مرتبط | زمان قبلی فقط پس از موفقیت آزاد؛ revision و event؛ در جابه‌جایی confirmed پیشنهاد B03 بازگشت به scheduled برای تایید جدید، لذا confirmation قبلی در تاریخچه محفوظ (در صورت تصویب سیاست خلاف، explicit). درخواست/اعلان قبلی تعیین تکلیف |
| ورود | `scheduled`/`confirmed` → بدون تغییر lifecycle | `appointment.arrival.record`، حضوری سایت مجاز، زمان متناسب روز نوبت، تکرار بی‌اثر، no active/canceled terminal | `AttendanceEvent` و نمای arrivedAt؛ پرداخت و شروع/پایان مستقل؛ ورود زودهنگام/ارفاق D04 |
| شروع درمان | `scheduled`/`confirmed` → `in_progress` | درمانگر نوبت و CareCase مجاز؛ arrival حضوری یا استثنای مجاز دلیل‌دار؛ حداکثر یک active encounter درمانگر در کل calendar | start event + ایجاد/شروع ClinicalEncounter همان case و appointment در یک تغییر معتبر؛ زمان actual شروع نه `scheduledStart` |
| پایان | `in_progress` → `completed` | تنها درمانگر مجاز، start معتبر، زمان پایان ≥ start | پایان encounter و نوبت هماهنگ؛ یادداشت/وجه جدا، بدون الزام تسویه؛ history ثابت |
| لغو | `scheduled`/`confirmed` → `canceled` | اختیار صاحب نوبت، دلیل، نه after clinical start؛ اگر arrival فعال ثبت شده ابتدا تعیین تکلیف/اصلاح مجاز، D04 | ظرفیت نهایی آزاد، request باز تعیین تکلیف؛ charge settlement طبق سیاست مصوب یا flag نیاز بررسی، نه refund خودکار |
| غیبت | `scheduled`/`confirmed` → `no_show` | عامل مجاز فقط پس از زمان+ارفاق مصوب، نه arrival/encounter معتبر؛ اگر arrival اشتباه ابتدا correction مستند | سابقه terminal، request باز تعیین تکلیف، موضوع مالی مستقل طبق سیاست، نه خودکار ساعت |
| تصحیح وضعیت نهایی (استثنا) | نه transition عادی | permission دسته بالینی یا عملیاتی، دلیل، actor و سند؛ سیاست صریح و تایید موردنیاز، اگر هنوز تعریف نشده reject | event correction، revalidate capacity/charge/notifications، نه پاک‌کردن history و نه ایجاد پرداخت خودکار |

ترمینال‌ها در گردش عادی برگشت‌پذیر نیستند. بیمار نه مستقیم confirm/لغو، نه ثبت حضور؛ D04 مانع تبدیل acknowledgement به وضعیت بدون اختیار. UI کلینیک `set`→`scheduled`/`confirmed` بدون جداکردن نمایش، `in`→arrival (نه in_progress)، `done`→completed، `cancel`→canceled، `absent`→no_show. UI درمانگر فارسی به canonical lifecycle map شود. نوبت در زمان گذشته که هنوز فعال مانده، در داشبورد نیاز بررسی است؛ صرف گذر ساعت no_show ایجاد نمی‌کند. نوبت انجام‌شده بازه تاریخی را برای صحت تاریخچه نگه می‌دارد اما برای آینده ظرفیت اضافی نمی‌گیرد؛ هیچ بازنویسی گذشته یا رزرو گذشته عادی مجاز نیست.

### ۲.۳ درخواست نوبت

```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> approved: تغییر معتبر و قطعی
  pending --> rejected: رد با دلیل
  pending --> withdrawn: انصراف initiator
  pending --> expired: پایان اعتبار یا نوبت غیرقابل تغییر
  approved --> [*]
  rejected --> [*]
  withdrawn --> [*]
  expired --> [*]
```

| فرمان | پیش‌شرط | اثر قطعی |
|---|---|---|
| Submit | actor مجاز (P/G/T)، scope مقصد نوبت (`new` بدون نوبت با service/site صریح و allowed policy؛ change با appointmentId+revision)، reason، window، نبود pending دیگر همان نوبت | Request pending تنها؛ نه تغییر نوبت، نه capacity |
| Approve new | مالک scope و request pending، provider/service/slot معتبر | create appointment(s) موفق + decision approve و ref نتیجه هم‌زمان؛ failure → pending |
| Approve reschedule | request pending و appointment قابل تغییر، revision سازگار، slot/series معتبر | تغییر نوبت و request approved به صورت یک نتیجه؛ اگر نسخه stale یا تداخل، pending و اصل نوبت دست‌نخورده، refresh/alternative |
| Approve cancel | request pending و appointment eligible با revision مجاز | cancel معتبر و approved؛ سیاست مالی مستقل و تاریخچه |
| Reject / Withdraw | pending، owner با دلیل برای reject یا initiator مجاز برای withdraw | وضعیت و actor/reason/event؛ نوبت قطعی قبلی ثابت |
| Expire | پایان مهلت معتبر یا نوبت دیگر قابل تغییر نیست | expired با reason دقیق مجاز (نمای بیرونی حداقلی)، نه لغو خودکار نوبت؛ ارسال notification فقط طبق preference |

در P0 برای یک appointment یک pending؛ اگر درخواست دیگری باید جایگزین شود ابتدا withdraw/decision یا refresh مجاز. برای چند درخواست `new` از patient/site/service در یک بازه، idempotency و policy جلوگیری از abuse؛ نه hold. expiry مدت معین پس از تایید D05. تغییر مستقل نوبت pending مرتبط را رد/expire با دلیل یا نیاز بازبینی explicit کند؛ never pending stale به طور خام approved. استفاده دوباره operation ID همان payload نتیجه سابق را بازمی‌گرداند فقط اگر هنوز entitlement مشاهده دارد.

## ۳. درمان، تجویز و نتیجه (I09–I11)

### ۳.۱ نسخه و رخداد

```mermaid
stateDiagram-v2
  [*] --> draft
  draft --> published: انتشار نسخه معتبر
  draft --> discarded: انصراف
  published --> ended: پایان دوره
  published --> superseded: نسخه جایگزین از تاریخ موثر
  ended --> [*]
  superseded --> [*]
```

- وضعیت `TreatmentPlan` از نسخه‌ها/حالت چرخه و تاریخ محلی plan zone مشتق می‌شود: هر plan می‌تواند draft مستقل و published جاری داشته باشد؛ discard draft برنامه جاری را پایان نمی‌دهد. `PlanTemplate` جدا است. شروع و پایان دوره inclusive، version time zone snapshot، days هفته canonical. انتشار تنها با case/permission معتبر، موارد بالینی تاییدشده، review هر item و بازه/روز موجود در آن، تاریخ پایان بعد یا برابر شروع.
- انتشار نسخه اول یا تمدید از تاریخ اثر مشخص: یکتایی `revisionId + prescriptionItemId + localDate` (logical key). رخدادهای actionable فقط در published version موثر هستند. محتوا/رسانه از exercise version و دستور اختصاصی snapshot؛ favorite/تغییر تعریف تمرین تاثیری به رخداد گذشته ندارد. `ExerciseOccurrence` هویت و صلاحیت تاریخی ثابت دارد؛ روش ذخیره/تولید در B05.
- پیشنهاد B03: ویرایش منتشرشده از **فردای محلی** (یا روز آینده انتخابی) به‌طور پیش‌فرض؛ publish اولیه امروز مجاز؛ تغییر از امروز اگر هیچ رخداد reportable قبلی آن روز مصرف یا گزارش نشده و review تعارض صریح باشد، در غیر این صورت رد تا effectiveFrom آینده. هیچ نسخه جدید برای دوره گذشته. `superseded` برای اثر آینده سابق (بدون دستکاری محتوای نسخه قبلی)، رخدادهای future قبلی `superseded` و non-reportable. رخدادهای آینده لغوشده در denominators دوره گذشته محاسبه نمی‌شوند. پایان زودتر از آینده نیز رخدادهای غیرموثر آینده را withdraw/supersede کند، نه حذف گذشته. تصویب سیاست دقیق اصلاح همان روز/مهلت D07 قبل از تولید.
- اگر برنامه امروز منتشر شد و رخداد امروز هنوز وقت دارد، زمان معتبر تاریخ نسخه؛ preview clinical draft نه تکلیف قطعی. از Plan X به Y کپی فقط موارد general/sanitized بدون patient notes یا رسانه خصوصی؛ شناسه نسخه/رخداد جدید و رابطه مجاز. الگو هرگز به بیمار خودکار منتشر نمی‌شود.

### ۳.۲ گزارش و ارزیابی

| حالت/فرمان | قاعده |
|---|---|
| `missing` | حالت مشتق در دید روزهای موعدرسیده و فاقد OutcomeRecord؛ `future` و `superseded` را missing نشمار. تایمر/تماشا/امتناع از گزارش = missing نه skipped. |
| First report | رخداد نسخه منتشر و reportable (date ≤ today in plan zone)، مجوز P/G/T صحیح، یکی از ۵ explicit outcome؛ `revision 1`، ActorRef/نقش ثبت‌کننده و event time ثبت. |
| Amendment | base revision جاری، permission اصلاح، علت و provenance تغییر؛ پیشنهاد B03 P/G فقط نتیجه self/caregiver ثبت‌شده در دامنه خودش را اصلاح کند؛ تصمیم درباره تغییر مستقیم نتیجه‌ای که clinician ثبت کرده یا همراه دیگری ارسال کرده هنوز D07؛ پیش‌فرض ارجاع اختلاف به درمانگر و عدم overwrite. T فقط case/permission مجاز. |
| Conflict | دو نتیجه با base revision برابر: یک فعال، دیگری conflict؛ تاریخچه event اول حفظ، کلاینت نتیجه معتبر/مجوز current را refresh و آگاهانه تصمیم اصلاح بگیرد. هیچ auto merge result بالینی. |
| Dedupe | same operation ID + same payload + scope همان ثبت را بازیابی، هرگز دو event/امتیاز؛ متفاوت reject؛ revoke entitlement deny replay. |
| End/archived/case revoke | future superseded یا غیرمجاز، historical data حفظ؛ policy مهلت گزارش گذشته و access D07/D14، پیش‌فرض هیچ ثبت خارج window/رابطه معتبر. |
| ClinicalGoal | stage assessment با author/time/revision جدا؛ تغییر درصد، missed result یا گیاه انگیزشی stage را عوض نمی‌کند. |

**مثال ساختگی:** ۵ رخداد due در هفته، مستقل/کمکی/بخشی/انجام‌نشده/بدون گزارش؛ reported=4، complete=2، missing=1، نرخ=50%. اگر نسخه جدید از هفته بعد منتشر شود، همین ۵ رخداد و مخرج ثابت. اگر outcome بخشی به مستقل با اصلاح مجاز عوض شود، نرخ جاری 75% و سابقه گزارش قبلی قابل ردیابی؛ هیچ تغییر مرحله هدف. نما می‌تواند current amended results را گزارش کند و گزارش تاریخی as-of در صورت نیاز طراحی جدا؛ تغییر نسخه تجویز عامل تغییر مخرج گذشته نیست.

## ۴. اشتراک، پیگیری، فایل و اعلان (I12/I16)

| موجودیت | تغییرات و عوارض |
|---|---|
| ClinicalShareGrant | explicit share active → revoke/expire؛ audience/version مشخص، `ClinicalNote` خصوصی در شروع؛ ویرایش note به نسخه جدید بدون انتشار مجدد همان نسخه جدید را مرئی نمی‌کند. revoke دسترسی نسخه قبلاً shared و attachments linked را برای درخواست آینده قطع کند. |
| Conversation/Participant | active → closed، participant pending/active/revoked/expired؛ entitlement اصلی همیشه بررسی؛ عضویت در گفتگو بدون رابطه فعال کافی نیست؛ پیام قبلی تاریخچه محدود حفظ. |
| Message/Receipt | پیام پس از ثبت accepted؛ per-recipient delivery/read markers، جدا از delivery تلاش بیرونی. ارسال ناموفق پیش از ثبت خطا/پیش‌نویس؛ شکست اعلان پس از ثبت، پیام accepted را باطل نمی‌کند. |
| FollowUpTask | `pending` → `reviewed` → `completed` یا `dismissed` طبق source؛ read message به معنی completed نیست؛ dedupe tasks per case/reason/source، موعد آینده خارج صف امروز. |
| Attachment | `pending` → `accepted`/`rejected`؛ accepted → revoked/unlinked طبق policy. تشخیص نوع/حجم/محتوا؛ تا accepted قابل دریافت نیست؛ پس از پذیرش نیز parent link + current scope؛ storageHandle عمومی نه. |
| Reminder | `scheduled` → `triggered`/`canceled`/`superseded`؛ source revision، تغییر/لغو نوبت یادآور قبلی را invalidate؛ user preference و zone. |
| Notification/DeliveryAttempt | notification scoped، unread/read؛ attempt queued/succeeded/failed/retry با retry limit؛ dedupe به ازای event+recipient+channel purpose؛ قبل dispatch/نمایش مجوز جاری و تنظیمات channel مجدداً بررسی شود. |

## ۵. مالی و صندوق (I13/I14)

این بخش منطق محصول ثبت وجه را توصیف می‌کند؛ هیچ پول واقعی پردازش نشده و قواعد سیاست مالی نیاز تایید D08–D11 دارند. P0 ثبت گزارش نقد/کارت‌خوان انجام‌شده بیرون سامانه است. شماره کارت، PIN یا پرداخت آنلاین در این مدل ذخیره/انجام نمی‌شود.

### ۵.۱ محاسبه و ثبت

| عمل | پیش‌شرط و تغییر |
|---|---|
| ایجاد charge | نوبت کلینیک قطعی؛ تعرفه/مدت/price version و واحد پول تاییدشده؛ ایجاد `VisitCharge` با snapshot از quote تاییدشده. در نبود سیاست فعال، رزرو می‌تواند به وضعیت مالی `needs_policy` برود اما **مقدار یا receipt ساختگی** ثبت نشود؛ در تولید clearance لازم؛ P0 پایلوت فقط fixture. در صورت قیمت معلوم، charge و نوبت موفق در همان تغییر منطقی متعهد شوند (اگر سفارش مالی باید ثبت گردد، failure نباید به تعهد ناقص منجر شود). |
| تخفیف | قبل نخستین دریافت، سیاست و اختیار، اعمال snapshot یا `ChargeAdjustment` مستند؛ بعد اولین دریافت تنها adjustment دارای علت/مجوز و audit طبق D08/09. تغییر قیمت catalog روی charge قبلی نه. |
| دریافت | charge و روز مالی همان site/currency معتبر و باز، مبلغ مثبت و ≤ مانده قابل دریافت (اضافه پرداخت ممنوع P0 مگر فرایند بعدی)، actor و روش نقدی/کارت‌خوان، مرجع عملیات. ثبت `MoneyMovement` + `Receipt` + operation result به صورت یک نتیجه؛ قطع پاسخ از همان operation result بازیابی، نه پرداخت دوم. |
| هزینه لغو/غیبت | status جدید نوبت نباید تاریخچه مالی را پاک کند؛ اگر policy مصوب موجود adjustment مبلغ قابل مطالبه با reason/version، در صورت نامشخص pending settlement برای بررسی، بدون مطالبه/بخشودگی خودکار. موجودی دریافت شده حتی در لغو به معنی refund خودکار نیست. |
| refund | charge active برای عملیات مالی یا terminal ولی قابل رسیدگی، روز باز، permission D، مبلغ مثبت درخواست ≤ ظرفیت باقی از net receipts/allocations معتبر، reason و مرجع دریافت اصلی. Movement منفی و receipt جدا؛ همزمانی سقف را نقض نکند. روش refund طبق سیاست. |
| correction | فقط اصلاح خطای ثبت وجه با نوع signed و مرجع دریافت، reason/approval؛ اگر پول واقعاً جابجا نشده adjustment هزینه نه movement نقدی ثبت گردد. جمع دریافت منفی غیرمجاز، اصلاح مرتبط cap/allocations را نقض نکند. اختلاف تعرفه ChargeAdjustment است، نه receipt correction. |

`netCollected = Σ amountSigned`؛ `balance = chargeTotal - netCollected`. مثال فرضی ۶۰۰٬۰۰۰ تومان تعرفه، ۱۰٪ تخفیف مجاز → ۵۴۰٬۰۰۰ مطالبه. ۲۰۰٬۰۰۰ نقد + ۳۴۰٬۰۰۰ کارت → net=540000، balance=0. اگر cancellation policy مصوب هزینه را ۰ کند، charge adjustment −540000 و balance=−540000 (اعتبار قابل رسیدگی). refund مجاز مستقل ۵۴۰٬۰۰۰ با allocation معتبر → net=0 و balance=0؛ صندوق روز refund جدا. مثال فقط برای تست عددی، سیاست واقعی لغو هنوز تایید جزئی نشده.

### ۵.۲ بستن صندوق

```mermaid
stateDiagram-v2
  [*] --> open
  open --> closed: تایید شمارش و اختلاف
  closed --> [*]
```

- `CashDay` شعبه/روز مالی/واحد پول؛ هنگام دریافت یا ثبت اصلاح، `businessDate` از سیاست شعبه و لحظه معتبر نه تاریخ نوبت یا ساعت دستگاه؛ P0 روز مدنی شعبه، تغییر cutoff D10. دریافت دیرهنگام offline به روز بسته نوشته نشود. زمان وقوع ادعایی با ثبت معتبر و provenance فرق دارد.
- Preview closure جمع ثبت قطعی signed به تفکیک روش، دریافت/بازپرداخت/اصلاح جدا. actual count هر روش دریافت و variance = actual - expected؛ اختلاف با reason و عامل مجاز. closure با revision یا معادل کنترل رقابت؛ اگر تراکنش نهایی پیش از بستن ثبت شد، expected دوباره شمرده و preview stale به review بازگردد. اگر closure اول انجام شد، تراکنش بعدی در روز بسته رد. `CashClosure` + CashDay state یک تغییر معتبر.
- بستن تکراری همان عمل نتیجه قبلی با مجوز برمی‌گرداند؛ بستن دیگر/بازگشایی/تغییر خام در P0 منع. اصلاح بعد از بستن، روز باز مرجع سند قبلی و گزارش cross-date؛ هیچ تغییر snapshot closure. پرداخت یک شعبه در صندوق شعبه دیگر در P0 ممنوع (حوزه D10/D11).

## ۶. هماهنگی چند دامنه و تحویل نتیجه (I15–I17)

| عملیات | اجزای لازم برای یک اثر معتبر | آثار ثانویه بعد از موفقیت (نه قبل) |
|---|---|---|
| ایجاد/تغییر سری | همه Appointmentهای معتبر + revision/history و charge snapshot اگر سیاست مالی فعال و مربوط؛ OperationRecord | تازه‌سازی agenda مجاز، request resolution مرتبط، reminder update و notification |
| قبول درخواست | transition BookingRequest و Appointment(s)/decision با هم؛ failure → pending و بدون تغییر | پیام نتیجه و sync نقش‌های مجاز؛ اعلام alternative بدون افشای خارجی |
| شروع/پایان | AppointmentEvent و ClinicalEncounter هماهنگ | update پذیرش status operational و بیمار در حد مجاز، پیگیری درمانگر |
| انتشار برنامه | validation کامل PlanRevision + ایجاد/تعیین occurrence set + effective supersession؛ ثبت نتیجه عملیات و تاریخچه | امروز/برنامه بیمار، notification حداقلی، task renewal فقط یک بار |
| ثبت نتیجه | OutcomeEvent + current revision و operation result | progress recalculation/refresh و ایجاد FollowUpTask dedupe؛ goal مرحله خودکار نه |
| دریافت/بازپرداخت | MoneyMovement، RefundAllocation اگر مرتبط، Receipt، OperationRecord و day validation | cash/charge view refresh، رسید مجاز، رویداد حسابرسی |
| لغو مجوز | revoke و revision/rule موثر؛ next auth reject | invalidate scoped projection/cursor cache queue، اطلاع مناسب بدون محتوای حساس |

سیاست retry منطقی: قبل هر عمل بررسی actor و context از سرور، سپس resource scope/permission. `clientOperationId` برای write و fingerprint. اگر سابقه موفق هم‌scope/actor و payload یکسان، نتیجه مجاز همان اثر؛ اگر جدید، commit معتبر؛ اگر revision ناسازگار، conflict با state قابل افشا و حفظ فرم؛ در قطع پاسخ «نامعلوم/در انتظار بررسی» نه «قطعی» یا «پرداخت دوباره». ترتیب اتمیک و ماندگاری domain event نسبت به state write در B04 تعیین می‌شود. مصرف event ممکن است دوباره یا به ترتیب متفاوت باشد؛ dedupe eventId و resource revision، پس از reconnect مجوز نخست و projection تازه؛ no global event stream برای هر کلاینت.

آفلاین: فقط محتوای مناسب cache با مهلت/حساب scope، پیش‌نویس clinical نتیجه (بدون تایید قطعی) و کارهای local timers/preferences؛ پس از اتصال eligibility/version/revocation دوباره بررسی. ثبت رزرو/تغییر/شیفت/پول/صندوق قطعی آفلاین ممنوع. تاریخ زمان واقعی سرور و local date/timezone منبع؛ نمایش شمسی فقط UI. همه سازگاری و جریان‌های فوق در محیط چندنشستی و با داده ساختگی باید آزموده شوند؛ B03 فقط طراحی است.
