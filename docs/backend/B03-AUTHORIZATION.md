# B03 — مدل مجوز و مالکیت اطلاعات

**طرح منطقی v0.1 · default deny · مبتنی بر پیش‌فرض‌های B02 تایید شده**

این سند قواعد سطح منبع و عمل را تعیین می‌کند؛ پیاده‌سازی سیاست، توکن/نشست، RLS یا middleware در B04/B05 تصمیم‌گیری می‌شود. مجوز یک نقش نامحدود مانند «ادمین» نیست. در تولید هیچ اپ به JSON کامل `DB` فعلی دسترسی نمی‌یابد. اصطلاحات منابع در [مدل دامنه](B03-DOMAIN.md) آمده‌اند.

## ۱. زمینه هر درخواست

1. احراز `Account` و `Session` معتبر. در challenge/invite pre-auth فقط پاسخ حداقلی و کنترل abuse؛ اطلاعات وجود حساب/پرونده افشا نشود. هویت و اعتبار صادرکننده دعوت هنگام قبول دوباره بررسی شوند.
2. انتخاب زمینهٔ عمل: `patient_self`, `caregiver`, `workspace_member` یا `system` با شناسه عضویت/Grant معتبر. نقش‌های یک حساب در زمینه‌های مختلف قابل جمع بی‌قید نیستند. در خواندن فهرست «همه» هر رکورد جداگانه طبق context مجاز ارزیابی، نه union مجوز برای عمل/ویرایش. کاردرمانگر خصوصی با Membership مطب خود کار می‌کند.
3. بارگذاری مرجع معتبر از سیستم و بررسی `workspaceId`، `siteId`، `patientRecordId` و `careCaseId` مشتق از خود منبع. برای create، scope از parent مجاز؛ ID ارسالی و `workspace` فیلتر کلاینت به خودی خود معتبر نیست. تطبیق تمام parent/child refs ضروری است.
4. کنترل وضعیت: account/member/grant فعال، بازه موثر، scope، permission action، relationship (care team / enrollment / patient grant)، وضعیت منبع و permission اشتراک. در نقش‌های بالینی هم عضویت و هم رابطهٔ CareCase لازم؛ عضویت مرکز کافی نیست. در نقش پذیرش هم site access و هم permission عمل لازم؛ مجوز نوشتن مالی خاص از `finance.*` مجزا. صاحبان خصوصی نیز فقط منابع خود در رابطه معتبر.
5. کنترل نسخه/ظرفیت/وضعیت و سیاست‌های عملیات حساس. source actor از نشست و مجوز؛ هیچ ارسال `patientId`, `isAdmin`, `actorId`, `canEdit`, `read` به تنهایی اختیار نمی‌آورد. اعطای تفویض جداگانه، بدون self-grant، grantor نمی‌تواند بیش از اختیار قابل تفویض خودش نقش ببخشد. مدیر سازمان حق مشاهده پرونده بالینی را از کنترل عضویت نمی‌گیرد و نمی‌تواند به خودش case assignment برای دورزدن سیاست بدهد. تخصیص بالینی صرفاً به درمانگر واجد شرایط با فرایند مجاز، مدارک/رضایت موردنیاز، و audit؛ در تضاد/تخصیص خود باید تایید مرجع دیگر داشته باشد. راه‌اندازی مالک اولیه مطب فرایند تایید مجزا دارد و دسترسی پشتیبانی عمومی به پرونده ایجاد نمی‌کند.
6. در خواندن/نوشتن فیلدهای مجاز projection تولید شوند؛ ممنوعیت existence disclosure برای refs خارجی، جستجو/aggregate/cursor/availability/notification/file/download/export. رویداد و لاگ actor/scope/result محدود. در لغو حساب/عضویت/Grant/ShareGrant، درخواست تازه و دریافت فایل/نتیجه retry/رویداد بعدی رد؛ cache محلی باید مجوز معتبر و مهلت داشته باشد، داده غیرقابل برگشت سابقاً دیده‌شده را نمی‌توان تضمین کرد از ذهن/دستگاه خارجی حذف می‌شود، لذا کنترل کش و حداقل افشا ضروری است.

```mermaid
flowchart TD
  A[نشست یا جریان پیش از ورود] --> B{هویت و وضعیت معتبر؟}
  B -->|نه| X[رد حداقلی]
  B -->|بله| C{منبع و scope معتبر؟}
  C -->|نه| X
  C -->|بله| D{عمل و رابطه مجاز؟}
  D -->|نه| X
  D -->|بله| E{نسخه و قواعد دامنه معتبر؟}
  E -->|نه| Y[خطای قابل اقدام بدون نشت]
  E -->|بله| F[عمل و projection مجاز]
```

## ۲. بسته‌های نقش و خواندن ماتریس

| کد | نقش و شرط دامنه |
|---|---|
| P | بیمار صاحب `self` grant معتبر برای subject/record؛ نه صرفاً داشتن نام/تلفن یا انتخاب پروفایل |
| G | همراه صاحب `caregiver` grant معتبر برای همان subject/record و permission مستقل هر عمل |
| T | کاردرمانگر؛ membership مطب یا مرکز + site scope (برای موارد site-based) + assignment معتبر همان CareCase برای محتوای بالینی |
| R | پذیرش؛ membership و site scope + `PatientSiteAccess` برای پرونده مرتبط؛ اطلاعات اداری حداقلی |
| M | مدیر سازمان؛ workspace یا site scope مشخص؛ فقط اعمال مدیریتی/اداری؛ case assignment درمانگر جدا و به عنوان T بررسی می‌شود |
| F | نقش مالی؛ workspace/site scope با مجوز مالی صریح؛ حداقل اطلاعات برای پرداخت؛ نه داده درمانی |
| O | پشتیبان/اپراتور سامانه؛ فقط مجوز عملیات کنترل‌شده و metadata operational؛ نه داده بیمار، مالی یا متن خصوصی پیش‌فرض |

**✓** = عضو بستهٔ پایه پیشنهادی نقش؛ هنوز scope/relationship/state لازم. **D** = فقط تفویض صریح محدود و تایید عمل، **G** = اجازه مشخص روی PatientAccessGrant همراه، **S** = تنها محتوای منتشر/اشتراک صریح و مخاطب مجاز. **—** = ممنوع پیش‌فرض. ترکیب مثل `G/S` هر دو شرط. T در مطب برخی اختیارها مستقیم دارد و در کلینیک ممکن است D باشد؛ شرط ستون آخر تعیین‌کننده است. مجوزهای پیشنهادی B03 نهاییِ توکن یا نام endpoint نیستند؛ `actionId` نام ثابت منطقی برای trace/B05 است. در صورت ابهام منع. `P1` به معنی مجوز فعال در P0 نیست.

### ۳.۱ هویت، عضویت و پرونده

| actionId | P | G | T | R | M | F | O | قیود منبع/فیلد |
|---|---|---|---|---|---|---|---|---|
| `account.self.read` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | فقط حساب/نشست خود، نه تمام Personها |
| `account.self.update` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ترجیح و تماس مجاز؛ تغییر credential با تایید جدا، بدون تغییر role |
| `account.session.revoke` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | نشست خود؛ عملیات امنیتی سامانه جدا و audit محدود |
| `workspace.read` | S | G/S | ✓ | ✓ | ✓ | ✓ | — | بیمار فقط نام/محل/خدمت لازم نوبت خود؛ عضو فقط workspace مجاز |
| `workspace.configure` | — | — | D | — | ✓ | — | — | T فقط مالک مطب/تفویض مجاز؛ site/سیاست و lifecycle معتبر |
| `membership.read` | — | — | ✓ | ✓ | ✓ | ✓ | — | اعضا فقط عضویت خود؛ M فهرست اعضای scope مدیریتی، بدون داده بالینی |
| `membership.invite` | — | — | D | — | ✓ | — | — | دعوت همکار با اختیار قابل تفویض محدود؛ T مطب خود، بدون ارتقای خود |
| `membership.grant_revoke` | — | — | D | — | ✓ | — | — | نقش/permission scope صریح، کنترل grantor، منع self escalation و legacy access |
| `practitioner.profile.read` | S | G/S | ✓ | ✓ | ✓ | — | — | بیمار فقط نام و تخصص منتشرشده درمانگر مجاز؛ اعضا اطلاعات حرفه‌ای اداره خدمت در scope |
| `practitioner.profile.update` | — | — | ✓ | — | — | — | — | پروفایل حرفه‌ای خود؛ تایید صلاحیت فرآیند جدا |
| `service.manage` | — | — | D | — | ✓ | — | — | خدمت و محل scope مجاز؛ T مالک مطب؛ تعرفه action مالی جدا |
| `service.read` | S | G/S | ✓ | ✓ | ✓ | ✓ | — | بیمار نام خدمت نوبت/پیشنهاد مجاز، نه تعرفه یا لیست رشته‌های خارجی |
| `patient.record.create` | — | — | ✓ | ✓ | D | — | — | T/R ثبت اداری workspace/site مجاز؛ ایجاد subject/record تنها رابطه مجاز، ادغام خودکار نه؛ M با اختیار عملیاتی |
| `patient.record.search` | — | — | ✓ | ✓ | ✓ | D | — | scope record/site؛ F lookup حداقلی مرجع نوبت/بدهی؛ T موارد کاری مجاز، نه کل دفتر بالینی |
| `patient.identity.read` | ✓ | G | ✓ | ✓ | ✓ | D | — | P/G subject/record مجاز؛ staff حداقل نام/سن/تماس لازم؛ بدون subjectId جهانی یا روابط خارجی |
| `patient.record.update` | D | G | ✓ | ✓ | D | — | — | P/G درخواست یا تغییر فیلد self-service مجاز، تأیید تماس هویتی جدا؛ T/R اصلاح اداری scope؛ نه کلید هویت یا یادداشت درمانی |
| `patient.site.link` | — | — | D | D | ✓ | — | — | فقط scopeهای مجاز همان workspace، دلیل/منشأ، نه دسترسی بین شعب خارج مجوز |
| `patient.record.archive_restore` | — | — | ✓ | D | ✓ | — | — | رکورد خود/مجاز و تعهدهای باز بررسی؛ آرشیو حذف نیست، اقدام جدید محدود |
| `patient.access.invite` | D | — | ✓ | ✓ | D | — | — | دعوت برای subject/record معتبر؛ Pِ دارای اختیار تفویض صریح برای همراه؛ R/T فقط آغاز فرآیند تایید، نه اثبات سرپرستی یا اعطای خودکار |
| `patient.access.verify_grant` | D | — | D | D | D | — | — | مرجع بررسی هویت/رضایت/سرپرستی جدا و دارای مجوز، عدم self-approval مشکوک؛ policy D03؛ دعوت به تنهایی کافی نیست |
| `patient.access.revoke` | D | ✓ | D | D | D | — | — | فرد دارای اختیار revoke یا G خروج از دسترسی خودش؛ بدون لغو اختیار دیگران؛ revoke بلافاصله موثر در بررسی تازه |
| `care.case.create` | — | — | ✓ | — | D | — | — | T مجاز برای درمان؛ M فقط پوسته اداری assignment با permission مستقل، نه محتوای درمانی |
| `care.team.assign_revoke` | — | — | D | — | D | — | — | case manager دارای مجوز و eligibility/رضایت، عدم self grant؛ T مطب owner طبق setup تاییدشده؛ M فقط مدیریت عضویت تیم نه clinical content |
| `identity.link.review` | D | D | D | D | D | — | — | P0 پیوند دعوت پس از اثبات رابطه؛ merge P1 با reviewer محدود و عدم کشف مرکز خارجی؛ هیچ شماره/نام مشترک auto-link نیست |

### ۳.۲ تقویم و نوبت

| actionId | P | G | T | R | M | F | O | قیود |
|---|---|---|---|---|---|---|---|---|
| `schedule.agenda.read` | ✓ | G | ✓ | ✓ | ✓ | — | — | P/G نوبت subject/record مجاز؛ T نوبت کاری خود/تفویض صریح؛ R/M شعب scope؛ aggregate در همان scope |
| `schedule.availability.preview` | S | G/S | ✓ | ✓ | ✓ | — | — | P/G فقط پیشنهاد درخواست مجاز؛ خروجی free/busy بدون شناسه/علت طرف خارجی، هیچ ظرفیت تضمینی |
| `schedule.shift.read` | — | — | ✓ | ✓ | ✓ | — | — | site / practitioner scope؛ T تقویم خودش؛ دلیل private block محرمانه |
| `schedule.shift.change` | — | — | D | D | ✓ | — | — | مطب T direct؛ کلینیک scope و permission D، impact و revalidate، عدم اخلال خودکار |
| `schedule.private_block.manage` | — | — | ✓ | — | — | — | — | تقویم خود درمانگر؛ سایت فقط busy؛ اثر بر نوبت اعتبارسنجی/رد |
| `appointment.create` | — | — | D | ✓ | D | — | — | T private direct، clinic delegated؛ R مالک scope؛ بیمار فقط request؛ service/provider eligibility |
| `appointment.reschedule_scope` | — | — | D | ✓ | D | — | — | همین/آینده/همه eligible؛ scope+revision+capacity؛ site/provider/service change خارج P0 معمول |
| `appointment.cancel_scope` | — | — | D | ✓ | D | — | — | قبل شروع و وضعیت مجاز؛ مالی مستقل طبق policy، دلیل ثبت؛ P فقط request |
| `appointment.confirm` | — | — | D | ✓ | D | — | — | صاحب اختیار قطعی، T private direct؛ acknowledgement بیمار اگر افزوده شود با درخواست/ack جدا طبق D04 |
| `appointment.arrival.record` | — | — | — | ✓ | D | — | — | حضور عملیاتی در site نوبت، تاریخ معتبر؛ T پیش‌فرض صرفاً مشاهده، نه شروع بالینی به جای ورود |
| `appointment.arrival.correct` | — | — | — | D | D | — | — | اصلاح رویداد با علت/actor؛ نه دریافت وجه/تصحیح clinical |
| `appointment.no_show` | — | — | D | D | D | — | — | نقش با اختیار خاص پس از موعد و وضعیت مناسب؛ T مطب مجاز؛ بدون خودکارسازی، D04 آستانه نیاز تصویب |
| `appointment.clinical.start` | — | — | ✓ | — | — | — | — | درمانگر assigned به همان نوبت و CareCase، arrival برای حضوری یا استثنا با permission/دلیل؛ یک درمان فعال |
| `appointment.clinical.complete` | — | — | ✓ | — | — | — | — | درمانگر نوبت/Encounter مجاز، شروع معتبر، اتمام اتمیک؛ مدیر/پذیرش خیر |
| `appointment.status.correct` | — | — | D | D | D | — | — | فقط دسته وضعیت مربوط به نقش: clinical تنها T مجاز؛ operational R/M با مجوز؛ عدم تغییر خام و ارزیابی اثر/دلیل، سیاست استثنا باز |
| `booking_request.create` | ✓ | G | ✓ | D | — | — | — | P/G نوبت خود یا درخواست جدید مجاز؛ T طبق رابطه و اختیار؛ R delegated؛ pending ظرفیت ندارد |
| `booking_request.read` | ✓ | G | ✓ | ✓ | ✓ | — | — | درخواست خود یا متعلق scope/مالک نوبت، بدون payload خارجی |
| `booking_request.decide` | — | — | D | ✓ | D | — | — | T private direct؛ clinic R/تفویض مشخص؛ قبول فقط همان تغییر معتبر؛ علت رد |
| `booking_request.withdraw` | ✓ | G | ✓ | D | — | — | — | فقط initiator به زمینه معتبر، pending؛ owner نمی‌تواند به جای reject انصراف ساختگی ثبت کند |

### ۳.۳ بالینی، پیام و محتوا

| actionId | P | G | T | R | M | F | O | قیود |
|---|---|---|---|---|---|---|---|---|
| `care.case.clinical.read` | S | G/S | ✓ | — | — | — | — | T فقط case assignment مجاز و permission؛ P/G صرفاً published projection، نه payload بالینی کامل |
| `clinical.goal.manage` | — | — | ✓ | — | — | — | — | هدف/ارزیابی بالینی، author و case؛ note/goal stage private |
| `clinical.note.write` | — | — | ✓ | — | — | — | — | یادداشت و نسخه جدید در case/encounter مجاز؛ شریک دیگر فقط اختیار صریح؛ بدون overwrite |
| `clinical.note.read` | S | G/S | ✓ | — | — | — | — | private برای نویسنده/عضو با medical read صریح، نه همه درمانگران workspace یا تمام care team بدون permission |
| `clinical.share.manage` | — | — | ✓ | — | — | — | — | منبع/نسخه انتخابی با اجازه نویسنده یا اختیار صریح، گیرنده مجاز از قبل، لغو/تاریخچه |
| `exercise.catalog.read` | S | G/S | ✓ | — | — | — | — | T کاتالوگ مورد تایید/شخصی مجاز؛ P/G فقط exercise version تجویزشده یا محتوای عمومی مصوب |
| `exercise.personal.write` | — | — | ✓ | — | — | — | — | namespace شخصی؛ انتشار عمومی P1 نیاز reviewer و permission جدا نه به صورت خودکار |
| `exercise.favorite.manage` | — | — | ✓ | — | — | — | — | علاقه‌مندی خود و دسترسی به exercise، عضویت جدید محتوا ایجاد نکند |
| `plan.draft.write` | — | — | ✓ | — | — | — | — | case assignment + author permission، draft و template private |
| `plan.publish_renew_end` | — | — | ✓ | — | — | — | — | مجوز تجویز + اعتبار دوره/آیتم/محتوا؛ نسخه آینده/گذشته محفوظ؛ P/G فقط نتیجه منتشر |
| `plan.published.read` | ✓ | G | ✓ | — | — | — | — | subject/record grant معتبر + visible plan; T assigned؛ فیلدهای منتشرشده نه internal template |
| `occurrence.outcome.read` | ✓ | G | ✓ | — | — | — | — | نسخه و رخداد مجاز در case، بدون private assessment، نتیجه تاریخچه مجاز به سیاست |
| `occurrence.outcome.report` | ✓ | G | ✓ | — | — | — | — | رخداد منتشر/واجد شرایط تا امروز، ActorRef واقعی، ثبت‌کننده و provenance مستقل؛ retry و version |
| `occurrence.outcome.amend` | ✓ | G | ✓ | — | — | — | — | صاحب subject و scope/مهلت معتبر (برای نتیجه بیمار/همراه)، clinician مجاز برای تصحیح بالینی، سبب/منشأ/history؛ تغییر گزارش دیگر با حق پزشکی صرفاً طبق سیاست D07 نه overwrite |
| `clinical.progress.read` | S | G/S | ✓ | — | — | — | — | P/G فقط داده/آمار گزارش‌های خود و نسخه منتشر؛ goal/observations خصوصی؛ T case assignment |
| `clinical.export.create_download` | D/S | G/S | D | — | — | — | — | در P1؛ projection مجاز همان subject/content، permission export جدا؛ نام/تماس/notes excluded پیش‌فرض، کنترل دانلود مجدد |
| `conversation.read` | ✓ | G | ✓ | — | — | — | — | participant معتبر و entitlement پرونده جاری؛ revoked member denied |
| `conversation.send` | ✓ | G | ✓ | — | — | — | — | participant در case، فرستنده واقعی؛ پیام خصوصی به همه سازمان نه |
| `message.read_mark` | ✓ | G | ✓ | — | — | — | — | receipt شخص خودش؛ mark read با task reviewed متفاوت |
| `followup.task.manage` | — | — | ✓ | — | — | — | — | assigned/case source، review/complete فقط کار وظیفه نه نتیجه |
| `reminder.manage` | ✓ | G | ✓ | D | D | — | — | بیمار/همراه یادآور شخصی مجاز؛ T خود/مراجع؛ R/M فقط یادآور اداری نوبت و channel consent |
| `attachment.upload_link` | D/S | G/S | ✓ | D | — | — | — | متناسب با action منبع: P/G پیام/بازخورد مجاز، T clinical، R فقط فایل اداری در صورت تعریف؛ link منبع/نسخه و قبول فایل؛ هیچ فایل بالینی برای R |
| `attachment.read` | S | G/S | ✓ | D | D | — | — | بررسی permission همان AttachmentLink و parent؛ فایل ناشناخته/رد شده/لغو/خصوصی ممنوع؛ R/M تنها فایل اداری مجاز |
| `attachment.revoke_link` | D | G | ✓ | D | — | — | — | لغو لینک منبع متعلق/مجاز و policy retention؛ حذف blob خام توسط کاربر مجاز نیست |
| `notification.read_preference` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | فقط صندوق/ترجیحات خود؛ لینک منبع با مجوز دوباره؛ اعلان عمومی داده حساس ندارد |

### ۳.۴ مالی و عملیات

| actionId | P | G | T | R | M | F | O | قیود |
|---|---|---|---|---|---|---|---|---|
| `finance.price.preview` | — | — | — | ✓ | D | ✓ | — | تعرفه/quote خدمت و مدت در site scope قبل از ثبت؛ بدون افشای گردش مالی و تعرفه شعبه دیگر؛ D08/D09 |
| `finance.price.manage` | — | — | — | — | D | D | — | workspace/site، price version، تصویب سیاست واقعی پیش از فعال شدن |
| `finance.charge.read` | — | — | — | ✓ | D | ✓ | — | P/G/T در P0 default منع (D11)، R/F/M مجاز scope و حداقل هویت/خدمت؛ clinical data خیر |
| `finance.charge.adjust` | — | — | — | D | D | D | — | reason، policy و approval؛ پیش/پس از اولین receipt؛ نه ویرایش گذشته |
| `finance.movement.receive` | — | — | — | ✓ | D | ✓ | — | مجوز صندوق و روز باز، branch charge، ثبت دریافت تاییدشده؛ idempotency |
| `finance.movement.refund` | — | — | — | D | D | D | — | سقف باقی، مرجع، علت، سیاست/تایید دوم احتمالی D08/D09، روز باز و همزمانی |
| `finance.movement.correct` | — | — | — | D | D | D | — | اصلاح جدید + reason/approvals، هیچ overwrite، اگر روز اصلی بسته روز مجاز جدید |
| `finance.receipt.read` | — | — | — | ✓ | D | ✓ | — | receipt scope branch و ref مجاز؛ چاپ مجدد سند ثابت؛ اشتراک بیمار بعد از D11 |
| `finance.cash.summary` | — | — | — | ✓ | D | ✓ | — | site/day/currency؛ عدم افشای گردش سایر شعب مگر scope مدیریتی صریح |
| `finance.cash.close` | — | — | — | D | D | D | — | اختیار خاص، شمارش و اختلاف/دلیل، تایید جدید، یکبار closure روز؛ بازگشایی در P0 ممنوع |
| `finance.cash.reopen` | — | — | — | — | — | — | — | unavailable P0، نیاز سیاست استثنا D10 و طراحی جدا |
| `audit.read` | — | — | — | — | D | D | D | محدود به نوع audit/scope/هدف مجاز و reviewer؛ M/F ممیزی عملیاتی/مالی خود نه متن بالینی؛ O metadata بدون sensitive payload؛ مسیر ویژه بررسی امنیت/بالینی باید تصمیم و کنترل شود |
| `operations.health.read` | — | — | — | — | — | — | ✓ | سلامت محیط/خطاهای sanitized و correlation؛ نه شناسه/محتوای قابل شناسایی بیمار یا پول |
| `operations.support.case` | — | — | — | — | — | — | D | حمایت محدود به درخواست مشخص/زمان، audit، عدم دسترسی محتوایی پیش‌فرض؛ break-glass پیش‌فرض وجود ندارد |
| `sync.projection.read` | ✓ | G | ✓ | ✓ | ✓ | ✓ | — | فقط همان projection و entitlement فعلی؛ cursor/cache scope checked؛ نه raw event stream سراسری |

## ۴. مالکیت منابع و سطح داده

| منبع | به چه کسی تعلق دارد | P/G (مجاز) | درمانگر (مجاز) | پذیرش/مدیر/مالی (مجاز) |
|---|---|---|---|---|
| Person/Account/Credential | شخص و سامانه هویت | خود؛ برای وابسته field لازم، secret نه | حداقل اطلاعات ارتباطی موردنیاز پرونده | حداقل اداری در scope؛ هیچ credential |
| PatientRecord/PatientSiteAccess | workspace | اطلاعات خود در record scope | record لازم رابطه/عمل کاری | نام، سن، تماس، نوبت و وضعیت اداری؛ F حداقل مالی |
| CareCase/Assignment | workspace + تیم درمان مجاز | نام درمانگر/رابطه منتشر، نه metadata assignment | case و clinical permission | توصیف عملیاتی تخصیص (M/R مجاز)، نه دسته حساس، goal/assessment/note |
| Appointment/Series/Request | site/workspace | زمان، خدمت، درمانگر/محل، وضعیت/تصمیم خود | نوبت خودش یا تفویض خاص، private scope | اطلاعات عملیاتی شعبه؛ F حداقل مرجع هزینه؛ foreign busy فقط بدون ID |
| PrivateBlock | درمانگر شخصی | فقط عدم availability | تمام block خود | فقط busy مبهم در زمان آزاد؛ علت/نام مرکز خارجی نه |
| PlanRevision/Item/Occurrence/Outcome | Case و نسخه منتشر | محتوای منتشر، نتیجه/تاریخ مجاز و actor label مناسب | clinical authorized fields | هیچ |
| GoalAssessment/ClinicalNote/Attachment | case، نویسنده و visibility | فقط نسخه/لینک explicitly shared | case + permission و note/asset access | هیچ داده بالینی، فایل اداری تنها action جداگانه |
| MoneyMovement/Receipt/Closure | workspace/site charge و روز مالی | ممنوع P0 تا D11 | ممنوع P0 تا D11 | R/M/F با permission مالی، مبلغ/روش/مانده/receipt scope؛ نه treatment notes |
| DomainEvent/Notification/Audit | owner event + مخاطب مجاز | فقط نمای اعلان مجاز | مجاز همان منبع | اعلان اداری/مالی scope، audit فقط permission جدا |

## ۵. لغو دسترسی و عملیات لبه‌ای

| سناریو | سیاست پیشنهادی |
|---|---|
| عضو کلینیک از مرکز A جدا می‌شود ولی در B عضو است | قطع همه دسترسی A از همان لحظه اعتبار جدید، نه لغو B؛ actor تاریخی حفظ؛ نوبت‌های آینده A نیاز تجدید تخصیص، بدون لغو/تغییر خودکار؛ session هنوز امکان B دارد. |
| سرپرستی یا اشتراک یادداشت لغو می‌شود | خود Grant/Share revocation scope؛ قابلیت دیگر در همان حساب باقی، دسترسی جدید و link download کنترل؛ queued writes مربوطه بازپخش نشوند؛ دریافت‌کننده push قبلی ممکن است log محلی داشته باشد، لذا payload حساس نه. |
| پرونده بایگانی یا CareCase بسته می‌شود | حذف یا انتقال به دیگران صورت نمی‌گیرد. منع ایجاد عمل جدید طبق وضعیت؛ دسترسی تاریخی فقط با relation معتبر و permission/policy تصویب‌شده؛ default عدم گسترش. حالات outstanding review در UI. |
| بیمار یا عضو دارای چند نقش است | P/G برای گزارش خود/وابسته؛ T/R/M/F فقط در زمینه عضویت مجاز. در یک عمل نفوذ از نقش مدیریتی به clinical یا از نقش بیمار به مالی ممنوع. |
| link فایل از جای دیگر دریافت شده | auth بر منبع و لینک، نه blob ID؛ کنترل دوباره هر دریافت/اعطا، انقضای دسترسی موقت و حذف لینک لغوشده. |
| retry عملیات پس از revocation | عدم اجرای جدید؛ حتی بازگرداندن result قبلی فقط اگر actor هنوز حق مشاهده دارد، در غیر این صورت پاسخ حداقلی. |
| درخواست برای ID ناموجود یا بیرون حوزه | پاسخ هم‌ارز عدم دسترسی/یافت نشدن برحسب قرارداد B05؛ بدون زمان/مبلغ/نام/وجود منابع خارجی. شمارنده‌ها و پیشنهاد جایگزین هم همین کنترل. |
| حساب پشتیبان یا شکایت کاربر | no break-glass پیش‌فرض؛ فرایند حساسِ جدا با تایید، audit و مدت/هدف محدود بعد از تصمیم سیاست، نه global impersonation. |

## ۶. ملاک تست

AT-01 تا AT-10 هویت/پرونده، AT-11 تا AT-26 تقویم، AT-27 تا AT-35 درمان، AT-36 تا AT-40 ارتباط، AT-41 تا AT-48 مالی، AT-49 تا AT-55 سازگاری. برای هر action حساس تست مثبتِ نقش و scope صحیح، منفی نقش اشتباه، منفی منبع foreign (شامل ID مستقیم)، منفی لغو grant/membership، فیلد ممنوع، و replay/stale در صورت تغییر طراحی شود. آزمون UI که فقط دکمه را پنهان کند به معنی موفقیت کنترل مجوز نیست. هیچ تست امنیتی backend در B03 اجرا نشده است؛ [traceability](B03-TRACEABILITY.md) ورودی اجرای بعدی است.

**الحاقیهٔ تاییدشده D11/B07-03:** منع مالی قبلی P/T فقط برای دفتر مالی کلینیک و دسترسی فاقد مجوز معتبر است. P self verified فقط checkout/رسید آنلاین charge نوبت همان record scope و site جاری؛ G منع تا سیاست مالی رضایت؛ T verified مالک مطب مستقل با workspace.configure جاری فقط دفتر مطب خود؛ R/M/F بر اساس grant مالی همان شعبه. منع کلینیک بر پرونده و مالی خصوصی ثابت است. [قرارداد و شواهد](B07-03-COM-FIN-OPS-CLIENTS.md).
