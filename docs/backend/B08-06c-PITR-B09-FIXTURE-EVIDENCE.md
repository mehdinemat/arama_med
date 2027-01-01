# B08-06c / B09-01B — شواهد آماده‌سازی گیت‌های مرتبط

**۱ ژانویه ۲۰۲۷ · مالک ادامه B09-01B را تأیید کرد.** مبنا آراما `19a98b8` (۹ commit جلوتر از main remote)، بانک بازی `00e5b727c41281250b43df8a6c4f700d5e258b74`. ls-remote با TLS CA معتبر: آراما `a996e6c0a275ca1b9105d99eca66b7c773657400` و بانک `00e5b72`، تغییر upstream نبود. gh auth status: not logged in؛ Android SDK/adb/device و review مستقل قابل دسترس نیستند. طبق [گیت ورود](B09-GAME-BANK-INTEGRATION-ROADMAP.md)، تأیید مالک برای ادامه کار، waiver امنیت/دستگاه/دسترسی نیست. فقط fixture بی‌داده و شواهد گیت B08 اجرا شد. B09-01B واقعی هنوز باز است؛ child-only artifact/adapter، اپ بیمار، migration، grant، API یا بازی واقعی تغییر نکرده‌اند. ۱۷۷ operation و M033 ثابت، هیچ پرداخت واقعی/داده واقعی/انتشار.

## ۱. G06 — آزمون واقعی PostgreSQL 17، بازیابی نقطه زمانی و authenticated encryption

تغییرات: `services/backend/scripts/pitr-fixture.mjs` با گزینه صریح `ARAMA_B08_PITR=1` در `rehearse-recovery.mjs`؛ فقط روی cluster disposable ساخته‌شده توسط rehearsal. هیچ ورودی DB تولید، external tablespace یا کلید واقعی پذیرفته نمی‌شود. همه عملیات در مسیر موقت private و loopback با رمز تصادفی synthetic، cleanup پس از توقف تاییدشده. جریان واقعی:

1. رگرسیون PG17.12 / Chromium با ۱۲ دور mixed؛ ۸۲/۸۲ آزمون (صفر fail/skip)، ۱۷۷/۱۷۷ wire، ۳۴۸ درخواست هفت نقش، ۱٫۳s wall، p95=116.8ms و max=164.4ms، صفر خطای server/abort/shed. read pressure جدا ۲۴۰ خواندن (۱۲۰ مجاز/۱۲۰ deny)، 385.6 req/s، p95=89.5ms، max=104.4ms؛ not SLA.
2. cold restore ۳۳ migration، ۹۱ جدول و ۲۰۶۱ سطر synthetic fingerprint/assert، ACL/RLS/current role و migration no-op؛ ۴٫۴۰ ثانیه محلی. crash/WAL restart ۰٫۷۹ ثانیه، commit حفظ و rollback باز تایید. شواهد قبلی paced ۳۴۸۰ درخواست/۱۳۱٫۵s همچنان معتبر تاریخی است؛ این نوبت long soak نیست.
3. روی cluster restored و synthetic، فعال‌سازی local WAL archive با publish اتمیک فایل و مقایسه duplicate. `pg_basebackup -Fp -X stream --manifest-checksums=SHA256`، واقعی `pg_verifybackup` موفق؛ marker پیش از target، named restore point و marker بعد target و switch WAL، انتظار archive segment و تأیید هر دو marker در source.
4. base و WAL archive در tar private؛ رمز AES-256-GCM با کلید تصادفی ۲۵۶ بیت و IV ۹۶ بیت ephemeral. plaintext backup/staging حذف؛ تغییر یک بایت ciphertext عمداً آزموده و authentication failure، فایل plaintext ناقص حذف و هیچ extraction انجام نشد. نسخه صحیح authenticate/decrypt سپس extract و pg_verifybackup دوباره موفق. کلید فقط حافظه فرایند و zero fill در پایان؛ tag/IV هم موقت. transient plaintext هنگام ساخت/restore در temp وجود دارد؛ نه KMS یا فایل بکاپ پایدار.
5. شروع cluster جدا با recovery.signal و target name، promotion؛ فقط marker پیش از نقطه بازیابی باقی ماند، marker بعد هدف وجود نداشت. fingerprint تمام جدول‌های دامنهٔ ۲۰۶۱ سطر + ACL/RLS و migration no-op و منع query probe دوباره برابر baseline. **۰٫۸۳ ثانیه** از شروع decrypt تا promotion و بررسی marker؛ نه کل زمان backup/recovery عملیاتی یا RTO.

فرمان واقعی (از ریشه، ابزارها از قبل نصب، بدون نصب وابستگی یا ارسال metadata):

```sh
ARAMA_PG_BIN=/path/to/postgresql/17/bin \
ARAMA_TEST_BROWSER_BINARY=/path/to/chromium-headless-shell \
ARAMA_B08_PITR=1 ARAMA_B08_SOAK_ROUNDS=12 \
node services/backend/scripts/rehearse-recovery.mjs
```

manual CI synthetic staging rehearsal گزینه PITR را فعال کرده است؛ remote اجرای آن هنوز تایید نشده. **G06 local authenticated base+WAL PITR PASS، operational gate OPEN**: archive at-rest in production/KMS/rotation/key recovery، durable nonce/tag/envelope، retention/backup policy/offsite و object consistency، multi-hour representative load و اهداف RPO/RTO، failover/monitoring/runbook و test restore after process restart لازم‌اند. کلید و tag این fixture برای recovery پس از restart نگهداری نمی‌شوند. فقط فایل‌های آزمایشی در محل private هستند، نه encrypted live DB. هیچ گیت واقعی با این تست بسته نمی‌شود.

## ۲. B09 — fixture امنیتی مرورگر، نه اجرای موتور واقعی

دو سرویس HTTP loopback از host متفاوت (127.0.0.1 و localhost) با port مستقل، parent iframe sandbox و CSP header واقعی، MessageChannel منتقل‌شده به origin تعیین‌شده، هیچ خروج شبکه بیرون loopback حتی در صورت نقص fixture؛ Chromium headless واقعی محیط. [check_browser_isolation.py](fixtures/b09-01/check_browser_isolation.py) و دو فایل JS فقط tests در `fixtures/b09-01/browser/` هستند. هیچ import توسط apps/services، هیچ SDK artifact child-only، هیچ پرونده/مجوز/موتور یا backend report. دامنه صریحاً synthetic canary، الگوریتم test-specific، window fixture helpers فقط برای تست. HTTP localhost secure-context exception برای آزمایش؛ HTTPS deployment/Android/iOS خارج شواهد.

| آزمون | نتیجه مشاهده‌شده |
|---|---|
| iframe cross-origin | دسترسی به DOM/storage و cookie host-only والد deny؛ sandbox popup deny. |
| CSP connect-src none | fetch کودک به /probe بلوکه؛ شمار HTTP hit=0. |
| ارسال ambient از sibling same-origin با nonce معلوم | ignore؛ هیچ state/acceptance عوض نشد. |
| **حد مهم same-origin** | sibling same-origin توانست test object فریم کودک را resolve کند؛ same-origin code trust boundary نیست! طراحی: origin اختصاصی فقط artifact trusted، بدون script/content شخص ثالث یا sibling غیرمجاز. |
| ready validation | wrong nonce/session/version/kind، sequence gap، oversize، extra field، digest غلط رد؛ ready صحیح از port امن fixture پذیرفته شد. |
| lifecycle/replay | event پیش از init/start رد؛ init digest غلط رد؛ valid lifecycle و replay duplicate رد؛ پس از تغییر صفحه همان origin channel بسته و خودکار دوباره باز نشد. |
| delivery | pending ACK=null؛ فقط با test oracle acceptance شبیه‌سازی‌شده ACK هم‌session و replyTo دریافت شد؛ نه persistence یا API/authorization واقعی. |

**۲۰/۲۰ check PASS** (یک check عمداً مشاهده محدودیت same-origin را تایید می‌کند، نه پاس امنیتی آن). پیام oversized بعد structured clone بررسی می‌گردد، نه pre-parse memory bound واقعی. fixture فقط ready/initAccepted/event/deliver محدود را شبیه‌سازی می‌کند، digest نمونه echo است و هیچ اعتبارسنجی artifact byte/signed manifest ندارد؛ پیام deliver یک canary کوچک است، نه normalized report آزمایش قبلی. همه replay رد می‌شوند (رفتار سخت‌گیر fixture، نه idempotent durable backend). Load invalidation بعد مشاهده load است، نه تضمین race-free navigation روی دستگاه. timeout/lease، browser HTTPS origin deployment، full payload schema & canonicalization، actual encrypted queue، native channel و دستگاه واقعی هنوز لازم‌اند. **این آزمون به معنای تکمیل B09-01B، GAT-08/09 یا G03 نیست.**

فرمان از ریشه (Python Playwright از پیش نصب):
```sh
ARAMA_TEST_BROWSER_BINARY=/path/to/chromium-headless-shell \
python3 docs/backend/fixtures/b09-01/check_browser_isolation.py
```

## ۳. وضعیت گیت‌ها و برنامه ادامه (بدون تغییر معیار پذیرش)

| گیت | شاهد فعلی و blocker |
|---|---|
| G01 | PASS محلی رگرسیون ۸۲/۸۲ و ۱۷۷/۱۷۷ |
| G02 | OPEN: reviewer مستقل IAM/CARE/IDOR و P0 findings/retest؛ test داخلی جایگزین نیست |
| G03 | OPEN: Android real device/build/signature و native/privacy/UX DEV-01…08؛ browser canary فقط design |
| G04 | OPEN: push & دو job CI روی commit جدید؛ تاریخچه guard دو APK path همچنان failure تا تعیین تکلیف، نه waiver |
| G05 | OPEN: audit/SBOM source و بررسی محدود APK قبلی PASS، native/artifact/provenance/review history باز |
| G06 | local recovery/PITR PASS، operational و multi-hour OPEN طبق §۱ |
| G07 | OPEN: سیاست رضایت/guardian/retention/deletion/provider/clinical و BG-P01…06 بدون تصمیم مصوب؛ no real data |
| G08 | مستقل/معوق PSP واقعی و export |
| G09 | ممنوع: هیچ پایلوت یا انتشار واقعی |

برای خروج B09-01B فراهم‌کردن review مستقل، دستگاه هدف (و SDK/toolchain/CI) و read/write GitHub + ثبت شواهد مربوط لازم است. owner approval این نوبت ثبت شد ولی بلوکرها هنوز جایگزین یا حذف نشده‌اند. پس از گیت‌ها: بسته child-only واقعی سه بازی از repo مستقل، حذف planner/mock/samples/storage و generic adapter pinned، CI/release provenance و test کامل web/native واقعی، review contract و acceptance؛ سپس B09-02 با تأیید مالک. تا آن زمان فقط fixture/design synthetic؛ درگاه واقعی مستقل، هیچ ورود به پیاده‌سازی بازی‌ها.

**پیگیری بعدی G04 remote:** [شواهد واقعی GitHub Actions و اصلاح fixture](B08-06c-G04-REMOTE-CI.md)؛ دسترسی و push برقرار شد، regression و rehearsal remote با PITR PASS، history دو finding و خروج گیت باز؛ هیچ ادعای تکمیل B09 runtime.
