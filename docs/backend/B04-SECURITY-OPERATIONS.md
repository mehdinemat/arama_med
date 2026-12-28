# B04 — امنیت، عملیات و آزمون

**طرح پیشنهادی برای پذیرش؛ نه تایید امنیت یا آمادگی انتشار واقعی.** مکمل [معماری](B04-ARCHITECTURE.md)، [تصمیم فناوری](B04-TECH-DECISIONS.md)، [تراکنش‌ها](B04-CONSISTENCY.md) و [ماتریس دسترسی](B03-AUTHORIZATION.md).

## ۱. مرزهای امنیتی

| مرز | الزام طراحی |
|---|---|
| دستگاه و API | TLS، اعتبارسنجی ورودی، سقف اندازه و نرخ، نشست معتبر و مجوز منبع در هر درخواست؛ هیچ اعتماد به role/workspace ارسال‌شده توسط کلاینت |
| هویت | OTP کوتاه‌عمر، یک‌بارمصرف و محدودشده؛ پاسخ ضد enumeration، ذخیره verifier امن، بدون ثبت کد در log؛ MFA/step-up برای عملیات حساس طبق سیاست B05 |
| نشست | توکن opaque تصادفی با digest سمت سرور، access کوتاه‌عمر، rotation refresh و تشخیص reuse، revoke بر اساس دستگاه/حساب، کنترل وضعیت عضویت و رابطه در درخواست جدید؛ ذخیره امن بومی و cookie امن HttpOnly برای وب در صورت انتخاب B05 |
| دسترسی | deny-by-default، کنترل مبتنی بر نقش + رابطه به منبع + workspace + purpose، محدودسازی ستون/DTO و RLS دفاع دوم؛ تست منفی برای تمام جابه‌جایی‌های بین بیمار، شعبه، مطب خصوصی و همراه |
| PostgreSQL | runtime role جدا از migration owner، بدون BYPASSRLS، context محدود به تراکنش و reset روی connection pool؛ همه policyها با نقش واقعی runtime تست شوند |
| سرویس پس‌زمینه | مجوز کاری محدود، عدم استفاده از superuser؛ کنترل دوباره صلاحیت ارسال و مخاطب، حذف payload بالینی از job و رجوع امن به منبع |
| فایل | bucket خصوصی، object key تصادفی، upload موقت quarantine، بررسی نوع واقعی/حجم و malware، انتشار فقط بعد از scan؛ دانلود مجاز در لحظه، بدون URL دائمی عمومی و بدون داده حساس در نام فایل |
| داده حساس | encryption in transit/at rest، مدیریت کلید و secret خارج از Git، جداسازی محیط‌ها و عدم ورود اطلاعات واقعی به development/test |
| Audit | actor، action، resource ID، زمان، scope و outcome؛ فاقد محتوای پیام، OTP، توکن و یادداشت درمانی؛ append-only و دسترسی خواندن محدود، audit دسترسی حساس و تغییر مجوز/مالی |
| خروجی | view مخصوص نقش و روابط مجاز، no-store برای پاسخ حساس، پاکسازی local cache هنگام logout/revoke؛ هیچ export بالینی عمومی یا داده حساس در push notification |

ریسک‌های کلیدی شامل IDOR، دسترسی یکی از مراکز به مطب مستقل، اتصال اشتباه حساب/پرونده، reuse نشست، ارسال ناخواسته پیام به همراه فاقد مجوز، upload مخرب، log leakage و race نوبت/مالی‌اند. مجوزهای B03 قرارداد اصلی‌اند؛ RLS به تنهایی جایگزین کنترل domain action و فیلدهای قابل مشاهده نیست. مجوز قبلی یا رویداد outbox مجوز دائمی ارسال اطلاعات نیست.

## ۲. عملیات و استقرار

- محیط‌های local، test، staging و production مستقل با DB/کلید/object storage و حساب provider جدا. فقط داده ساختگی تا بازبینی مستقل و مجوز عرضه.
- local/staging: Docker Compose برای API، worker، PostgreSQL و object-storage سازگار S3؛ پیامک/اعلان به adapter ساختگی. production: containerهای API و worker، DB مدیریت‌شده، شبکه خصوصی و TLS، storage خصوصی و secret manager. انتخاب vendor/region هنوز باز است.
- CI: lockfile، lint/typecheck، unit و integration با PostgreSQL واقعی، migration از snapshot ساختگی، contract diff، secret/dependency scan، build image و smoke test. هیچ migration به production خودکار و بدون بازبینی اجرا نشود.
- migration با الگوی expand → backfill → validate → contract؛ rollout سازگار با نسخه قدیم، توقف/بازگشت application در صورت failure و طرح recovery داده مستقل از rollback کد.
- health/readiness برای API و worker، متریک latency/error، pool و locks، صف قدیمی‌ترین job، scan failure، outbox retry/dead-letter، backup age و خطاهای authorization بدون شناسه حساس در label. گزارش سرویس بدون متن پرونده.
- backup رمزنگاری‌شده PostgreSQL، PITR با WAL، نسخه‌گذاری/backup فایل و restore drill با سازگاری metadata و object. RPO/RTO عددی، retention، محل پردازش، سیاست حذف و export معتبر باید جداگانه تایید شوند. backup جایگزین تست بازیابی نیست.
- provider SMS/push/file scan با adapter و timeout/retry محدود؛ شکست delivery مجوز تغییر نتیجه تراکنش اصلی نیست. مرکز پشتیبانی با رویه کنترل‌شده، audit و حداقل دسترسی؛ نه impersonation نامحدود.
- حادثه امنیتی: محدودسازی دسترسی/credential rotation، حفظ شواهد، بررسی scope و بازیابی، و اطلاع‌رسانی با سیاست قانونی تاییدشده. هیچ داده درمانی در bug tracker یا مخزن عمومی.

## ۳. راهبرد آزمون B05–B08

| نوع | نمونه معیار |
|---|---|
| Unit | قواعد B02، transitionهای B03، محاسبه پول صحیح و تقویم، deny-by-default |
| Integration | RLS با runtime role، connection pool leak، race رزرو و بستن صندوق، rollback، outbox اتمیک، idempotency |
| Contract | OpenAPI و DTO هر نقش، pagination/error، conflict/retry، مجوز هر operation و منع افشای فیلد |
| Security | access matrix مثبت و منفی، replay/revoke، mutation scope، upload/scan، enumeration/rate-limit، عدم افشا در log |
| E2E | بیمار/همراه ↔ درمانگر ↔ پذیرش؛ مطب مستقل و کلینیک همزمان؛ قطع اتصال و خطای provider؛ حفظ داده در update |
| Operations | migration dry-run، restore drill، restart worker، delivery duplicate، readiness و alert بدون داده حساس |

B05 باید ۵۵ معیار B02 را به قرارداد/constraint/تست قابل اجرا نگاشت کند و برای اقدامات ماتریس B03 تست allow/deny داشته باشد؛ B06 این تست‌ها را اجرا خواهد کرد. B07 اتصال کلاینت‌ها، B08 آزمون چندنقشی و آمادگی انتشار است. هیچ‌یک از این تست‌های سرور هنوز اجرا نشده‌اند.

## ۴. گیت انتشار

تصویب محیط hosting/region و هزینه، سیاست رضایت و سرپرستی، retention و export/حذف، جزئیات مالی و قواعد اصلاح، threat-model و review مستقل، تست نفوذ متناسب، backup restore، بازبینی بالینی و حقوقی و کنترل‌های پشتیبانی باید پیش از داده واقعی انجام شوند. این سند طراحی امنیتی است، نه ادعای تطابق با مقررات خاص یا تضمین امنیت.
