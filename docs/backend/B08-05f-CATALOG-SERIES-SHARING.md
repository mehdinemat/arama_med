# B08-05f — کاتالوگ، سری رزرو، اشتراک یادداشت و پیوست درمان (local/synthetic)

## محدوده و نقاط تصمیم
مالک ادامه B08-05f را تایید کرد. نسخه قبل main@126e7ab (B08-05e). M028 forward-only؛ سه GET محدود برای discovery؛ ۱۶۸ operation اجرایی (قبل ۱۶۵)، بدون جدول، action جدید، توسعه entitlement یا تغییر B02/B03؛ قرارداد تولیدشده OpenAPI و کلاینت typed همگام. پنل متصل مشترک هر پنج کلاینت همچنان جدای demo؛ **B07-03P درگاه واقعی و انتشار واقعی معوق**. فقط fixture؛ نه داده فردی واقعی.

| نقش | قابلیت و مسیر |
| --- | --- |
| T | محیط کاری → پروفایل حرفه‌ای خود → دریافت authorized self، ویرایش تخصص‌ها، مرور نهایی، PATCH با If-Match. عنوان حرفه‌ای احراز‌شده، نام و مدارک تغییر نمی‌کنند. |
| M / T مالک مطب مستقل با مجوز | انتخاب شعبه → کاتالوگ مدیریتی (فعال و غیرفعال) → ساخت خدمت نام/دسته/شیوه/مدت ۳۰،۴۵،۶۰،۹۰ → مرور؛ تغییر نام، مدت، وضعیت با impact server و مرور؛ هیچ لغو خودکار نوبت یا درخواست. |
| M / T مالک مطب مستقل با مجوز | انتخاب خدمت مدیریتی → فهرست انتساب‌ها → اثر لغو انتساب → ثبت فقط اگر canApply و affectedCount=0. افزودن انتساب درمانگر جدید از فهرست کاندیدهای مجاز هنوز در پنل وصل نیست. |
| T/R/M با مجوز | گردش رزرو B08-05b → زمان‌های سرور → تک/روزانه/هفتگی/دو‌هفته‌یکبار، ۲–۱۲ → مرور تمام تاریخ‌های محلی → ثبت اتمیک با همان scheduleBook. تمام slotهای سری باید در پیش‌نمایش موجود باشند؛ محدود به پنجره ۱۵روزه سرور، نه رزرو بلندمدت خارج پوشش preview. |
| T/R/M با مجوز | تقویم → نوبت سری مشاهده‌شده با seriesRevision → مرور لغو این و بعدی‌های سری یا همه نوبت‌های آینده قابل لغو → ثبت با If-Match و seriesRevision. ممکن است نوبت خارج از بازه دیده‌شده نیز مشمول شود؛ تعداد را UI قطعی اعلام نمی‌کند. تغییر زمان یک نوبت از مسیر موجود؛ reschedule later/all سمت سرور هست ولی پنل مرور چندتایی هنوز وصل نیست. |
| T نویسنده مجاز | پرونده درمانی → یادداشت خصوصی → دریافت گیرندگان جاری واجد شرایط و اشتراک‌های صادرشده → ورود گزیده مستقل (نه ارسال خودکار متن خصوصی) و انتخاب دقیق گیرنده و انقضای اختیاری → مرور و ثبت share بر نسخه مشخص؛ لغو اشتراک موجود با دلیل و مرور مستقل. |
| P/G | درمان و تمرین یا کارهای من → یادداشت‌های اشتراک‌شده با من → فهرست case دارای اشتراک معتبر همین grant → دریافت فقط NoteShared. اگر پاسخ شامل NoteClinical باشد UI آن را رد می‌کند. |
| T | پیوست note_revision خصوصی مشاهده‌شده، exercise_version شخصی مشاهده‌شده، prescription_item پیش‌نویس از resource مجاز؛ همان intent/PUT/link/revoke جداگانه B08-05e، فقط fingerprint ثابت. |
| P/G/T مجاز | فایل مورد منتشرشده برنامه: فقط read، لغو دسترسی جداگانه برای T مجاز؛ منع ایجاد پیوند جدید روی snapshot منتشرشده و منع دسترسی شناسه دلخواه. پیوست هنگام ایجاد پیام جدید (conversation intent) هنوز وصل نیست. |

## Discovery و بازیابی M028
- GET /me/practitioner-profile (ownProfile): از حساب احراز‌شده به profile verified خود؛ منطق readProfile و workspace/site grant فعلی بازاستفاده می‌شود، نه حدس شناسه یا انتخاب فرد دیگر. هیچ credential یا personId بازگردانده نمی‌شود.
- GET /notes/{id}/share-options (noteShareOptions): فقط نویسنده T با clinical.share.manage و clinical.note.read فعلی در case؛ eligible grantهای self/caregiver و care team همان case، بررسی b607_share_audience فعلی، projection id/kind/label بدون تماس یا اطلاعات هویتی اضافی؛ نسخه/revision note و اشتراک‌های غیرلغوشده صادرکننده (فقط گزیده خودش). برای گیرنده غیرمجاز فعلی label جدید resolve نمی‌شود، اما لغو اشتراک قدیمی در حدود مجوز نویسنده ممکن است. سقف ۱۰۰ گیرنده و ۱۰۰ اشتراک، بیش از آن fail closed، نه فهرست ناقص. فهرست اشتراک تاریخچه همه actorها نیست. انقضا، لغو grant و revoke در mutation/read مجدداً بررسی می‌شوند؛ بازنشر نسخه قدیمی به صورت خودکار انجام نمی‌شود.
- GET /me/shared-note-cases (sharedNoteCases): فقط P/G، context و record همان workspace و patientGrantId فعلی، وجود share معتبر و case note read، صفحه‌بندی opaque id. GET /cases/{id}/notes مجوز و recipient دقیق را مجدداً بررسی می‌کند.
- M028 b614_discovery security definer با search_path=pg_catalog، اجرایی تنها برای tenant API؛ همان owner غیر-login و RLS قبلی. بدون دسترسی خام به جدول. بسط b613 recovery allowlist برای updateProfile، createService، updateService، revokeProvider، careShareCreate/Revoke با account/context اولیه و مجوز جاری، بدون payload. در لغو یا انقضای entitlement ممکن است recovery commit status هم عمداً deny باشد.
- سری book و cancel همان operation kind schBook/schCancel؛ client journal فقط opaque key/kind/context. دقیقاً مرور slotهای پیشنهادی؛ زمان محلی و DST با server timezone و localInstant. ثبت رزرو هر عضو سری با یک درخواست و اعتبارسنجی batch؛ checkout خالص هر نوبت از تقویم مجزا، هیچ مبلغ کلی یا پرداخت گروهی ساخته نمی‌شود.
- سازگاری impact: هیچ شمارش نوبت از روی list محلی به جای اثر server؛ canApply=false، pending request، revision stale، و تغییر همزمان سرور عملیات را مسدود می‌کنند. preview ظرفیت رزرو را نگه نمی‌دارد.
- State در حافظه؛ شکست read، تغییر context/قطع ارتباط و read غیرمرتبط anchorهای مرور/فایل را پاک می‌کنند. قابلیت‌های فایل مانند B08-05e، PNG صرفاً fingerprint/تعداد بایت، بدون device storage یا picker. 

## طراحی گیت export P1 (پیشنهاد، فعال نشده)
مرجع PT-06 / AT-09 / AT-55 و B03-AUTHORIZATION / B03-DOMAIN ExportJob، M008 صریحاً P1 disabled. در طراحی P/G فقط S/G/S با entitlement صریح و export permission جدا، T فقط delegated action و case assignment؛ R/M/F/O بدون مجوز. AT-09 آزمون درمانگر مجاز مقابل پذیرش است، نه مجوز پیش‌فرض برای همه roleها.

پیشنهاد مرحله بعد پس از تایید اختصاصی:
1. درخواست report برای یک record/case مجاز و بازه محدود، انتخاب whitelist فیلدهای Summary و آمار outcome منتشرشده، نام و تماس و یادداشت خصوصی خارج پیش‌فرض؛ free text/raw attachment و projection مالی خارج این slice. تصمیم لازم: آیا P/G می‌توانند گزارش خود را صادر کنند یا ابتدا فقط T مجاز در fixture آزمون شود؟ تصمیم درباره نام بیمار، خروجی PDF/CSV، محدودیت بازه و TTL با مالک.
2. گیت جدا برای ایجاد، worker/generate و دانلود: auth جاری + action clinical.export.create_download + مجوز خواندن تمام فیلدها و subject/context همان job؛ idempotency/recovery، وضعیت pending/ready/denied/expired/revoked، کنترل revoke/expiry قبل از تولید و دانلود. artifact خصوصی time-limited، نه URL عمومی و نه storage کلاینت دائم؛ سیاست retention و cleanup نیاز تایید.
3. audit actor/context/resource + زمان/نوع فیلد و نتیجه، نه متن بالینی یا داده تماس؛ نه CSV/PDF/clipboard workaround از view فعلی. محدودیت خروجی و quota، test deny نقش، case/branch/recipient اشتباه، expired/revoked entitlement در زمان generate/download، تغییر context، retry/race/duplicate، شمارش بدون disclosure، sanitize spreadsheet formula if CSV، کنترل failure و پاک‌سازی. D03 رضایت و سیاست واقعی export/storage/download جدا از این طراحی.
4. تا تایید P1 و آزمون امنیتی، هیچ endpoint export، job واقعی، دکمه دانلود داده بالینی یا مجوز تولید فعال نشد. گزارش داخل اپ read-only قبلی باقی است.

## شواهد آزمون
- ۴۵/۴۵ unit نشست (۵ سناریو تازه: پروفایل، اثر کاتالوگ، سری با ظرفیت ناکافی/موفق و لغو، انتخاب گیرنده و projection بیمار، منع پیوند دلخواه/نوشتن P روی published)، ۶۶/۶۶ unit شامل API client/clinic؛ tsc و artifact generated check. OpenAPI lint و regeneration check پاس.
- PostgreSQL 17.12 + HTTP/browser واقعی: ۷۹/۷۹ backend (۰ skip)، ۱۶۸/۱۶۸ success request/response DTO، شامل discovery/recovery allow/deny، revocation و scope؛ cold restore ۲۸ migration/۹۱ جدول/۱۹۵۷ ردیف synthetic fingerprint، نقش‌های محدود و RLS و migration no-op، ۱۱٫۲۷s محلی (نه RTO). اجرای اول بعد از افزودن M028 به دلیل assert فهرست migration قبلی متوقف شد؛ اصلاح فهرست و اجرای کامل مجدد پاس.
- سه web build (Vite بیمار/درمانگر و Expo web کلینیک)، ۴/۴ browser smoke (P/T/R/M) شامل دریافت گزیده در P، ویرایش تخصص و اشتراک با recipient در T، impact/rename در M؛ دو Metro Android bundle بیمار و درمانگر موفق. تست روی device واقعی یا CI remote انجام نشده. 
- هنوز B08-05 متصل core/slices است نه parity ظاهری کامل. پیشنهاد B08-05g محدود: assignment از discovery مجاز بدون شناسه دستی، مرور reschedule سری، پیام با پیوست هنگام ساخت و بررسی inventory P0 + بستن موارد مجاز؛ تصمیم export P1 مستقل، هرگز گیت را با CSV فرانت دور نزنید. پس از آن B08-06 آزمون امنیت مستقل/device/CI/staging/soak. PSP واقعی همچنان معوق.
