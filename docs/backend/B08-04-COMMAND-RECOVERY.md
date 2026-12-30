# B08-04 — بازیابی پایدار عملیات کلاینت و تکمیل محدود جریان‌های متصل

**تایید مالک:** ادامه B08 محلی، بدون PSP واقعی. مبنا B08-03 در `7b228ca`. فقط fixture و synthetic. این مرحله طراحی/کد production یا اتصال همه صفحات demo نیست.

## ۱. مسئله و تصمیم فنی

در B08-02 یک mutation با پاسخ نامعلوم فقط در حافظه JS و با همان idempotency key قابل تکرار بود. با reload/kill، کلید و closure از دست می‌رفتند و کاربر ممکن بود operation تازه بسازد؛ GET قدیمی by-key نیز فقط زیرمجموعه‌ای از عملیات committed را با مجوز منبع می‌دید و 404 اثبات عدم commit نبود. **نباید از نبود پاسخ نتیجه گرفت که پرداخت/رزرو/پیام انجام نشده است.**

| وضعیت | رفتار جدید |
|---|---|
| قبل از ارسال | Journal یک marker نسخه‌دار با key تصادفی، command kind ثابت و فقط context ID در حالت scoped می‌نویسد؛ journal قبل از wire تکمیل می‌شود. در خرابی ذخیره، ارسال mutation ممنوع است. |
| پاسخ موفق | marker پاک، projection بعد از مجوزسنجی دوباره دریافت/پاک می‌شود. پاسخ موفق در حافظه دیگر قابل replay نیست؛ خطای حذف marker فقط امکان reconciliation را نگه می‌دارد. |
| پاسخ خطای قطعی اولین attempt | marker پاک؛ خطای صریح بعد از attempt نامعلوم اثبات عدم commit نیست و marker حفظ می‌شود. |
| قطع ارتباط/kill/reload | login/restore مجدد فقط هویت و contextهای مجاز را می‌خواند؛ marker همان حساب و نقش بازمی‌گردد؛ عملیات و payload خودکار ارسال نمی‌شوند. |
| انتخاب محیط دیگر یا revoke | سرور و controller همان account/context مجاز اولیه را لازم دارند. readهای مجاز باقی می‌مانند، mutation تازه در حساب/اپ دارای marker حل‌نشده مسدود است. در revoke ممکن است marker به مداخله پشتیبانی نیاز داشته باشد؛ با 404 پاک نمی‌شود. |
| بررسی صریح کاربر | POST recovery نتیجه `committed` یا `sealed` را برمی‌گرداند. در committed فقط ثبت operation تایید شده (نه موفقیت بانکی، نه وضعیت فعلی منبع). در sealed، همان کلید به‌طور تراکنشی برای همیشه در namespace مربوط بسته شده؛ پس از دریافت جدید projection کاربر می‌تواند درخواست تازه بسازد. |
| پاسخ recovery نامعلوم | marker پاک نمی‌شود؛ recovery با همان key تکرارپذیر و idempotent است. |

Journal در وب فقط روی origin HTTPS fixture و زیر Web Locks قبلی، کلید localStorage با account/role UUID مرجع؛ marker فقط version/key/kind/contextId، بدون نام بیمار، شناسه record/resource، مبلغ، revision، OTP، credential، body، متن بالینی یا پاسخ. marker در وب **metadata شبه‌شناسنامه‌ای** است، نه رمز یا داده محتوایی؛ مناسب fixture، نه تایید ذخیره عملیاتی داده پزشکی. در Android از همان Keystore AES-GCM و فضای prefs مجزا (AAD وابسته به account)، در Expo از SecureStore کلید مجزا استفاده می‌شود. logout فقط credential و حافظه را پاک می‌کند و marker همان حساب باقی می‌ماند؛ حساب دیگر marker را نمی‌خواند. app data clear/uninstall یا پاک کردن storage و خرابی OS/دستگاه خارج از تضمین؛ recovery بین دستگاه‌ها، UI پشتیبانی و policy retention نیازمند تایید هستند. ذخیره offline payload یا optimistic write نداریم.

## ۲. تصمیم سرور و قرارداد (M024)

- `024_command_recovery.sql` فقط forward، ۹۱ جدول قبلی، state جدید `sealed` در operation_record و shape constraint؛ تابع claim موجود با همان digest/lock، sealed را قبل از mutation رد می‌کند. unique(account_id, context_key, command_kind, client_key) مرجع serialization بین claim واقعی و seal است؛ در رقابت یکی می‌برد، دیگری commit را می‌بیند یا 409 می‌گیرد. خطای DB/lock/timeout نتیجه نامعلوم می‌ماند. state claimed غیرمنتظره 409؛ هیچ پاک‌سازی ادعایی یا تغییر ledger انجام نمی‌شود.
- `POST /v1/me/operations/recovery` (self) و `POST /v1/operations/recovery` (scoped با X-Context-Id). بدنه فقط `commandKind` و `clientKey`؛ پاسخ فقط state (committed/sealed). cookie mutation با CSRF موجود، native bearer. allowlist typed کلاینت و SQL محدود به commandهای پنل متصل؛ acceptInvitation دو نوع record خود/عضویت را با یک کلید fence می‌کند. نقش Identity و Tenant فقط EXECUTE RPC مربوط، جدول خام و helper داخلی ممنوع.
- برای عملیات committed، قواعد بومی B06-06b به‌علاوه مجوز جاری charge/intent/receipt/terms در checkout بررسی می‌شود؛ scope فعلی و حساب معتبر لازم‌اند. پاسخ هیچ مقدار مالی، resourceId، payload یا projection ندارد. عملیات self فقط همان account و سه kind تعریف‌شده. کلید و context متفاوت namespace جدا دارند؛ هیچ replay cross-context.
- عملیات recovery فقط journal تراکنشی را می‌نویسد و خود mutation دامنه نیست؛ در مسیر sealed نمی‌توان نتیجه ثبت‌شده استخراج کرد، حتی بعد از ورود دوباره. readiness جدید B08-04؛ قرارداد executable ۱۶۵ operation. API by-key قبلی حفظ شد.
- تصمیم فنی برای fixture، نه تضمین exactly-once برای کلیدهای متفاوت یا ورود از دستگاه دیگر؛ ظرفیت/retention رکوردهای sealed، پاک‌سازی، abuse per-account، سقف ذخیره، ممیزی و حمایت از موارد revoke قبل از انتشار واقعی بازند. حذف tombstone بدون طراحی جلوگیری از درخواست دیررس مجاز نیست.

## ۳. جریان‌های متصل و باقی‌مانده

| نقش | این مرحله | هنوز باز |
|---|---|---|
| بیمار / همراه | recovery در نوبت/تمرین/پیام و synthetic payment مختص P؛ خواندن تقویم و رسید پس از reload؛ هیچ مبلغ یا کارت واقعی. | همه صفحات بصری demo، پرداخت واقعی، همراه مالی، رسانه/فایل و اعلان خارجی. |
| درمانگر | recovery در مطب مستقل و کلینیک، اتصال پایان برنامه درمانی با revision سرور و تاریخ/علت، بازخوانی بدون replay؛ کنترل عدم افشای بین محیط‌ها. | تکمیل UI اصلی تقویم/بیمار/برنامه‌ها و motion، catalog/admin، share و گردش پرونده کامل، device. |
| کلینیک / مالی | recovery در تایید رزرو و ثبت مالی؛ فرم تعدیل هزینه با نسخه charge و policy synthetic، رد در صورت منع سرور؛ readها حتی هنگام انتظار reconciliation در دسترس. | همه صفحات اصلی پذیرش، امکانات کامل refund/correction حضوری و allocation، گزارش چندشعبه، اسناد و native device. |

پنل جداگانه synthetic پنج کلاینت همچنان از demo جداست؛ **همه صفحات اصلی mock هنوز به سرور متصل نشده‌اند.** دو جریان جدید از قرارداد موجود استفاده می‌کنند و policy جدید مالی/درمانی تعریف نشده است. در fixture بدون تخفیف، تعدیل به‌درستی رد می‌شود. قابلیت‌های بدون API/سیاست تاییدشده باید غیرفعال بمانند، نه fallback به local mock در حالت متصل.

## ۴. شواهد آزمون

- Node 24.24.0، PostgreSQL 17.12 تازه، Chromium 138.0.7204.0: **79/79 backend، 0 fail، 0 skip؛ 165/165 wire success DTO**. هر دو endpoint recovery، seal قبل از arrival، committed self/checkout، هم‌زمانی برابر terms-set/recovery در هر دو workspace، 404 cross-context/revoke، عدم دسترسی raw/helper توسط runtime، و خطای نامعتبر بررسی شدند. Native controller با حمل واقعی HTTP: پایان برنامه در PG commit شد، پاسخ عمداً از دست رفت، controller تازه بعد از refresh از journal recovery گرفت و فقط یک بار mutation رخ داد. B08-03 regression 240 read نیز پاس.
- cold restore نهایی: **24 migration، 91 جدول، 1918 ردیف synthetic**، fingerprint/RLS/role/digest/no-op و دسترسی محدود؛ 5.94s محلی، نه RTO. کلاسترهای disposable در پایان عادی پاک شدند.
- **22/22 session/domain** شامل بازیابی web/native پس از restart بدون body، منع account/context دیگر، خطای storage، نگهداری journal در logout، 409 پس از ambiguity ، تعدیل clinic با revision/marker، tab قدیمی و خطای پاک‌سازی journal بعد از پاسخ موفق؛ **7/7 API-client، 14/14 clinic**. typecheck مشترک، generated bundle/contract drift و Redocly lint با telemetry غیرفعال پاس.
- Browser launcher actual PG/HTTPS: 4/4 (بیمار کلینیک، بیمار مطب مستقل، درمانگر، کلینیک). سرور عملیات اصلی simulate/confirm را commit کرد و مرورگر پاسخ را عمداً دریافت نکرد؛ reload و recover صریح بدون replay، یک رسید برای هر پرداخت synthetic، منع نمایش اطلاعات محیط دیگر. Native HTTP launcher login/دو context پاس؛ اجرای native device نیست.
- دو وب Vite و Expo web export ساخته شدند؛ **3/3 browser mock** و **4/4 launcher actual** روی خروجی نهایی پاس. Typecheck و Metro Android JS bundle برای هر دو اپ native بیمار و درمانگر پاس. تست دستگاه فیزیکی، APK/Java build و شبیه‌ساز در دسترس نبودند.

## ۵. ادامه پیشنهادی

B08-05 (نیازمند تایید مالک): نگاشت screen inventory صفحه‌به‌صفحه به API در هر سه اپ، تبدیل UI اصلی demo به حالت متصل مستقل بدون mock fallback، تکمیل مسیرهای کنترل مالی/گردش کاری با policy fixture و پرسش تصمیم‌های باز، آزمون device وقتی محیط آماده شود. B07-03P همچنان به درخواست مالک معوق؛ گیت‌های B08-03 شامل audit مستقل، بار/soak محیط staging، hosting/region/retention/backup PITR، provider حقیقی و D03–D15 باز و هیچ پایلوت/انتشار واقعی مجاز نیست.
