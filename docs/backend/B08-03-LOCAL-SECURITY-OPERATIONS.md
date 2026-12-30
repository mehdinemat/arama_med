# B08-03 — امنیت، ظرفیت محدود، پایش و عملیات محلی

**دامنه تایید:** ادامه B08 بدون اتصال درگاه واقعی به درخواست مالک؛ فقط local/test و داده مصنوعی. B07-03P معوق. این گزارش بازبینی داخلی و آزمون فنی محدود است، نه ممیزی مستقل، تست نفوذ یا مجوز انتشار.

## تغییرات و تصمیم فنی اجرایی

- سقف پذیرش هم‌زمان یک process API برای اجرای handlerهای Nest: پیش‌فرض 64، بازه 1–256 (`ARAMA_HTTP_MAX_ACTIVE`). صف نامحدود جدید اضافه نشده است؛ در ازدحام readiness با 503 و بدنه کنترل‌شده، سایر handlerها با خطای عمومی 503 و `Retry-After: 1` پاسخ می‌دهند. liveness بدون DB و خارج از gate است. ظرفیت تا پایان اجرای handler آزاد نمی‌شود (حتی اگر کاربر اتصال را قطع کند). این راهکار جایگزین throttling، محدودیت اتصال، reverse proxy، user/IP rate limit یا کنترل سراسری چند instance نیست.
- محدودیت دریافت درخواست Fastify 15 ثانیه (نه deadline اجرای handler)، body limit قبلی 16KiB و فایل fixture 8KiB پابرجا. session/role/context/authorization، RLS و APIهای قبلی دست‌نخورده؛ هیچ migration یا تغییر قرارداد API لازم نیست (503 از قبل در error mapping وجود دارد).
- شمارنده‌های درون‌حافظه‌ای HTTP در پنج گروه ثابت live/ready/auth/domain/other: تکمیل/قطع درخواست، دسته‌های 2xx/3xx، 4xx، 5xx، 401/403، 429؛ latency در bucketهای ثابت، مجموع و max؛ active/peak requests و active/peak handlers، admitted، shed. تکمیل یک درخواست ممکن است در window بعد از شروع آن ثبت شود. جمع latency برای پاسخ‌های تکمیل‌شده است نه abort. تعداد درخواست فعال شامل transport است و با تعداد handler فعال یکسان نیست.
- IAM: رمزهای متفاوت identity/tenant باید بعد از URL percent-decoding نیز متفاوت باشند؛ malformed percent-encoding برای IAM/probe/worker با خطای config بدون مقدار خام رد می‌شود. قبلاً مقایسه IAM فقط شکل encoded را مقایسه می‌کرد. مجوزهای DB، roleهای مجزا، TLS فقط local و no-store حفظ می‌شوند؛ این یک اصلاح موضعی است، نه ادعای مدیریت کلید تولید.
- job worker: گزارش شمارش cycle/state، expired/claimed، done/retry/dead/stale، unknown commit outcome، unprocessed، expire/claim error و latency. در abort، leaseهای استفاده‌نشده آزادسازی جعلی نمی‌شوند؛ recovery از lease موجود انجام می‌شود. job ناشناخته دوباره کورکورانه اجرا نمی‌شود. worker بدون credential فقط probe و status log قبلی دارد.
- `ARAMA_TELEMETRY_INTERVAL_MS` در صورت تنظیم (1000–60000 ms)، aggregate JSON را به stdout محلی API و job worker می‌فرستد؛ در خاموشی عادی flush نهایی و در حالت غیرفعال هیچ گزارش دوره‌ای وجود ندارد. هیچ endpoint عمومی metrics، exporter، remote telemetry یا سرویس خارجی اضافه نشده است. گزارش حاوی شناسه حساب/workspace/درخواست/job، URL، IP، header، body، token، SQL یا خطای خام نیست. aggregation حافظه محدود و process-local؛ restart شمارنده‌ها را از دست می‌دهد. log و telemetry عملیاتی جایگزین audit domain نیستند.
- اعداد default و آستانه‌های زیر صرفاً تصمیم فنی قابل تغییر برای fixture محلی این مرحله هستند؛ SLA، SLO و ظرفیت تولید نیستند.

## آستانه‌های محلی و runbook

| alert | شرط هر window | بررسی و اقدام آزمایشی |
|---|---|---|
| handler_capacity_exceeded | shed > 0 | بررسی active/peak، latency و pool؛ کاهش بار آزمایشی؛ افزایش کورکورانه pool یا سقف ممنوع. |
| readiness_unavailable | هر 5xx readiness | ابتدا liveness؛ سپس دسترسی probe، نقش DB، marker migration و overload؛ probe موفق صرفاً marker است نه سلامت کامل دامنه. |
| server_error_ratio | ≥20 تکمیل در auth/domain/other و ≥5% خطای 5xx | توقف workload، بررسی تغییر نسخه و وضعیت DB/handler؛ نگهداشت شواهد بدون محتوا. |
| access_rejections_burst | حداقل 10 مورد 401/403/429 | بررسی افزایش تلاش در fixture؛ اعتبارسنجی revoke و محدودیت auth؛ alert اثبات حمله نیست. |
| slow_response | max پاسخ ≥2000 ms | بررسی latency bucket و pool؛ مقایسه با fixture baseline، نه SLA. |
| worker_degraded / worker_retry / worker_dead / worker_unknown_outcome | شمارنده مربوط >0 | توقف تولید job جدید آزمایشی؛ بررسی وضعیت outbox در محیط مجاز با دسترسی محدود، lease expiry و fencing؛ هرگز mark done دستی یا اجرای دوباره mutation بدون reconciliation. |

سیگنال‌ها local stdout هستند، نه هشدار ارسالی یا dashboard دائمی. اپ در 503/timeout برای GET می‌تواند بعد از فاصله و backoff محدود read را دوباره بزند؛ برای mutation با نتیجه مبهم فقط operation lookup/همان idempotency key طبق قرارداد و اقدام صریح؛ اگر امکان reconciliation وجود ندارد، وضعیت را نامعلوم نگه دارد. این مرحله persistence جدید برای commandهای کلاینت اضافه نکرده است.

### اجرای مجدد

از ریشه مخزن با Node 24 و وابستگی‌های lockfile نصب‌شده:

```sh
pnpm --filter @arama/backend build
node --test services/backend/tests/observability.test.mjs
# برای suite کامل و بازیابی سرد روی کلاستر تازه مصنوعی:
ARAMA_PG_BIN=/path/to/postgresql17/bin \
ARAMA_TEST_BROWSER_BINARY=/path/to/chromium \
node services/backend/scripts/rehearse-recovery.mjs
```

برای مشاهده گزارش محلی، فقط در process توسعه با envهای مصنوعی مجاز، `ARAMA_TELEMETRY_INTERVAL_MS=5000` تنظیم کنید. گزارش دوره‌ای را فقط در فضای مجاز نگه دارید؛ stdout نباید حاوی dump/ساختار پرونده یا کلید باشد. برای بازتولید قطع ارتباط و ازدحام، از تست gate استفاده کنید، نه سرور یا داده کاربران.

### حادثه و recovery

1. اگر رفتار غیرمنتظره مشاهده شد، بار fixture را متوقف کنید، محدوده نقش/منبع را مشخص و گزارش aggregate و نسخه commit را حفظ کنید؛ نه داده خام یا شناسه حساس در issue.
2. برای access anomaly در محیط مصنوعی، revoke مجوز/نشست را از مسیر موجود انجام دهید، سپس مجاز/غیرمجاز بودن را دوباره تست کنید. rotation credential واقعی، اطلاع‌رسانی به افراد یا دستکاری داده واقعی خارج از این مرحله و نیازمند سیاست و اختیار تاییدشده است.
3. برای failure دیتابیس، readiness را مبنا قرار دهید اما probe موفق را اثبات سلامت همه queryها ندانید. در وضعیت مبهم مالی، رسید/operation را با مجوز و همان key بررسی کنید؛ دو بار payment یا refund نزنید.
4. آزمون بازیابی سرد B08-01 کلاستر تازه SCRAM، داده synthetic، role/RLS و migration digests را در کپی جدا می‌سنجد. آن را با دیتابیس کاربر اجرا نکنید. backup تولید، رمزنگاری backup، WAL/PITR و consistency فایل واقعی هنوز طراحی عملیات نهایی و تایید نیاز دارند.

## شواهد اجرای این مرحله

- Node 24.24.0، PostgreSQL 17.12 و Chromium 138.0.7204.0 محلی؛ build قرارداد/API client/backend و suite کامل: **79 پاس، 0 fail، 0 skip**، شامل browser HTTPS واقعی و بررسی DTO موفق برای 163/163 عملیات. آزمون 5 مورد observability نیز پس از تقویت سناریوی overload دامنه به‌صورت جداگانه دوباره 5/5 پاس شد.
- ازدحام: ظرفیت 2، readiness سوم و domain /v1/me به 503 و Retry-After=1، liveness 200، بعد از آزادسازی readiness 200 و domain بدون مجوز 401. قطع client در ظرفیت 1 handler را پیش از پایان آزاد نکرد. malformed JSON، body oversized، content-type نامعتبر، 404 و exception مصنوعی بدون بازتاب marker؛ گزارش‌ها بدون marker و /metrics غیرقابل دسترس.
- 10 round × 24 درخواست HTTP loopback واقعی روی checkout کلینیک/مطب مستقل: 240 خواندن، 120 مجاز و 120 رد (404)، DTO و وضعیت charge/receipt قبل و بعد یکسان؛ 0 خطای 5xx، 0 abort و 0 shed. **366.6 req/s، p50=36.7ms، p95=68.2ms، max=99.7ms، peak handlers=24**. اعداد یک اجرا فقط در همین fixture هستند و معیار عملکرد تولید نیستند.
- worker: 5 lease با outcomeهای متفاوت done/retry/dead/stale/unknown، هر کدام یک بار؛ خطای expire و claim شمارش شد؛ flush اختیاری و zero reset آزمون شد.
- cold restore مجدد: 23 migration، 91 جدول، 1906 سطر synthetic با fingerprint داخلی؛ role/RLS، migration no-op و probe/runtime access مجدد بررسی شد؛ 2.99s مدت recovery محلی، **نه RTO**. داده و فایل کلاستر موقت پس از آزمون پاک شدند.
- هیچ API یا بانک واقعی، SMS، ذخیره‌سازی واقعی، حساب یا اطلاعات بیمار استفاده نشد. هیچ migration جدید، تغییر lockfile یا تغییر policy پرداخت ایجاد نشد.

## گیت‌های باز و پیشنهاد قدم بعد

- بررسی داخلی انجام‌شده جای بازبینی مستقل access matrix، تست نفوذ، dependency/secret scan CI remote، کنترل abuse سراسری و تست امنیت کلاینت native نیست؛ تمام APIها و threatها جداگانه audit نشده‌اند.
- بار 240 read محلی با concurrency 24 یک regression تکرارشونده کوتاه است، نه soak چندساعته، ظرفیت تولید، آزمون failover، یا بار واقعی write/mixed domains در مقیاس. monitoring deployed شامل pool/locks، oldest job، backlog، backup age، scan/delivery failure، uptime/process memory و alert routing/retention هنوز باز است؛ آستانه‌های تولید، RPO/RTO، hosting/region و هزینه تایید نشده‌اند.
- D03/D04/D05/D06/D07، D08–D12/D14/D15 و سیاست‌های واقعی، storage/scan، SMS/push و درگاه بانکی B07-03P مطابق HANDOFF باز؛ ممنوعیت پردازش واقعی برقرار.
- **پیشنهاد B08-04 (نیازمند تایید مالک):** تکمیل reconciliation پایدار commandهای حساس پس از restart، پوشش مسیرهای باقی‌مانده UI سه نقش، و افزایش شواهد اجرای local دستگاه/مرورگر؛ بدون اتصال بانک واقعی. اجرای محیط staging/pilot واقعی یا اعلام release مستلزم رفع گیت‌ها و تایید صریح است.
