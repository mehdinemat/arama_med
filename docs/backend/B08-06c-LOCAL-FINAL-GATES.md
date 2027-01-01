# B08-06c — جمع‌بندی شواهد محلی و گیت‌های بیرونی

**۱ ژانویه ۲۰۲۷ · مالک ادامه B08-06c را تأیید کرد؛ تکمیل بخش قابل اجرای محلی، نه تأیید خروج از گیت یا انتشار.** مبنای اجرا `a9516dd`، آخرین remote شناخته‌شده `a996e6c`؛ داده کاملاً synthetic. هیچ migration، API، dependency/lockfile، حکم بالینی، پرداخت واقعی یا کد B09 تغییر نکرده است. قرارداد M033 و ۱۷۷ operation ثابت است. این سند آخرین وضعیت اجرایی [گیت انتشار](B08-06c-RELEASE-READINESS.md) است و تاریخچه آن را جایگزین نمی‌کند.

## ۱. G01/G06 — اجرای واقعی محلی با فاصله زمانی

در PostgreSQL 17.12 محلی و Chromium headless واقعی:

```sh
ARAMA_PG_BIN=/path/to/postgresql/17/bin \
ARAMA_TEST_BROWSER_BINARY=/path/to/chromium-headless-shell \
ARAMA_B08_SOAK_ROUNDS=120 ARAMA_B08_SOAK_PACE_MS=1000 \
node services/backend/scripts/rehearse-recovery.mjs
```

- ۸۲/۸۲ آزمون backend و ۱۷۷/۱۷۷ wire؛ صفر fail/skip. ۲۶ سناریوی read صریح و عملیات متداخل هفت نقش P/G/T/R/M/F/O، ۱۲۰ دور، ۳۴۸۰ درخواست، ۱۳۱٫۵ ثانیه wall؛ ۲۶٫۵ درخواست/ثانیه wall در برابر ۲۸۶٫۷ active، p95=127.6ms و max=216.5ms؛ صفر خطای server/abort/shed.
- RSS فرایند تست/سرور در نمونه‌های شروع/پایان/اوج: 121.5/122.4/210.4 MiB؛ نه اندازه کل زیرساخت و نه نتیجه‌گیری درباره memory leak. فاصله بین دورها قابل تنظیم ۰…۵۰۰۰ms در rehearsal محدود است؛ سقف ۱۲۰ دور حفظ شده است.
- cold restore: ۳۳ migration، ۹۱ جدول، ۲۰۶۱ سطر synthetic، تطبیق fingerprint، RLS، ACL، دسترسی محدود و migration no-op؛ ۳٫۳۱ ثانیه محلی. immediate shutdown/WAL: commit پایدار حفظ و تراکنش باز rollback شد؛ همان fingerprint و ACL؛ ۰٫۶۳ ثانیه محلی.
- **G01 PASS محلی. G06 OPEN:** این run تقریباً دو دقیقه است، نه soak چندساعته/ترافیک نماینده/ظرفیت تولید؛ نه RPO/RTO عملیاتی. encrypted backup/PITR عملیاتی، تطابق storage و runbook/monitoring، بار طولانی با حدود مشخص و آزمون failover هنوز لازم‌اند.

## ۲. G05 — SBOM وابستگی منبع

اسکن واقعی رسمی npm با تأیید مالک در [G05-R](B08-06c-G05-R-DEPENDENCY-REMEDIATION.md): ۸۸۵ نام، ۱۰۷۰ جفت دقیق، صفر advisory همه شدت‌ها؛ همان lockfileها، این نوبت هیچ ارسال مجدد metadata یا upgrade ندارد.

- [CycloneDX 1.5 source SBOM](evidence/G05-source-lockfile-sbom.cdx.json) با ۱۰۷۰ component، hash  دو lockfile و inventory، pURL npm، SRI digest و منبع هر component (workspace/clinic). ساخت offline و deterministic؛ یک package/version مشترک تجمیع می‌شود و digest ناسازگار fail می‌شود.
- sha256 فایل: `9a0fe8b26fa3bed15536c30bc66ecd9457f4b83b9e66550dee75a8fca5c4af40`. اعتبارسنجی واقعی با schema رسمی CycloneDX 1.5 و JSON Schema Draft7: صفر خطا؛ schema رسمی و refs در محیط موقت استفاده شدند، هیچ داده پروژه برای validator بیرونی ارسال نشد.
- `node scripts/staging-source-sbom.mjs --check docs/backend/evidence/G05-source-lockfile-sbom.cdx.json`: PASS؛ کنترل stale در CI عادی و synthetic اضافه شد (CI remote هنوز اجرا نشده).
- scope: registry lockfiles، شامل build/dev/optional؛ نه graph وابستگی‌ها یا inventory نهایی artifact، Gradle/Android native/OS/build image و provenance مستقل. composition صریحاً incomplete. در زمان ساخت نسخه نهایی، artifact-specific SBOM به‌همراه بررسی native و review patchها لازم است.

## ۳. G05 — بررسی محدود چهار APK تاریخی

[نتیجه ساخت‌یافته و بدون محتوای خام](evidence/G05-historical-apk-review.json). با `scripts/staging-history-apk-review.py` روی تمام refs قابل دسترس local (۷۳ commit، non-shallow، ۲ مسیر و ۴ blob یکتا؛ صفر incomplete). ابزارهای مورد استفاده apksigner 35.0.2 و aapt 14~beta1 از بسته‌های Debian با repository امضاشده. هیچ APK نصب، اجرا، بارگذاری یا بازانتشار نشد؛ ZIP in-memory محدود، CRC و مسیر/تکرار/symlink کنترل شدند، فقط فایل موقت اصلی برای ابزار APK با cleanup. پنج unit test synthetic PASS؛ بررسی واقعی پس از سخت‌گیری parser مجدداً PASS.

| blob Git (prefix) | ABI | نتیجه |
|---|---|---|
| 049398b107de | arm64-v8a | v2/v3 verified، ۵۹۰ member |
| 7679edeaddc2 | arm64-v8a | v2/v3 verified، ۵۹۰ member |
| 7b9c0616cbb7 | universal | v2/v3 verified، ۶۱۷ member |
| ad9fe5f10493 | universal | v2/v3 verified، ۶۱۷ member |

همه org.arama.patient، versionName=0.3.1/versionCode=4، minSDK=24/targetSDK=36، یک signer و یک digest مشترک بین چهار blob؛ subject pattern پیش‌فرض Android Debug دیده نشد (اثبات مالکیت کلید یا provenance نیست). v1/v3.1/v4 گزارش نشده‌اند؛ v2/v3 معتبر، zero warning/error. allowBackup صریح false؛ debuggable/cleartext و networkSecurityConfig صریح دیده نشدند (نه ارزیابی رفتار دستگاه). یک activity exported بدون permission در سطح component، یک provider غیرexported، یک receiver exported با permission declared؛ دو permission شامل RECORD_AUDIO. نیاز به بازبینی و تست واقعی رفتار/مجوزها. صفر match در قواعد ASCII high-confidence و نام فایل حساس؛ این بررسی محدود جایگزین binary audit، decompilation و review مستقل نیست.

**G05 کلی OPEN.** تفاوت چهار hash تحت یک versionCode نیازمند تعیین منشأ ساخت، مقایسه signer با fingerprint مورد اعتماد مالک و تصمیم مستند نگهداری artifact است. از این APKهای قدیمی برای انتشار فعلی استفاده نکنید. history secret guard عمداً دو مسیر تاریخی را fail می‌کند؛ هیچ allowlist، پاک‌کردن فایل تاریخی، force-push یا rewrite انجام نشد. بازبین مستقل باید patch، native SBOM، signing/provenance و یافته‌های history را تعیین تکلیف کند. fingerprint مورد اعتماد به طور مستقل و بدون ارسال کلید خصوصی تهیه شود.

## ۴. آخرین وضعیت و مسئولیت‌ها

| گیت | وضعیت | قدم و شاهد باقی‌مانده |
|---|---|---|
| G01 | PASS محلی | پس از تغییر مؤثر مجدداً regression اجرا شود. |
| G02 | OPEN | بازبین مستقل IAM/CARE/IDOR، field projection، جداسازی و full P0؛ رفع یافته‌ها و retest. |
| G03 | OPEN، source/prebuild و merged CI PASS | [privacy Android](B08-06c-G02-G03-G05-REVIEW-EVIDENCE.md)، merged CI PASS، دستگاه‌های هدف و UX/DEV-01…08 به B09-08 منتقل شدند، build/signature جدید و native/privacy isolation؛ دستگاه/SDK این محیط در دسترس نیست. |
| G04 | OPEN، push/dispatch انجام شد | [شواهد remote و اصلاح تست](B08-06c-G04-REMOTE-CI.md)؛ history FAIL دو finding؛ regression و rehearsal remote PASS (۴/۴ browser، ۸۲/۸۲ PG، ۳۴۸۰ burst، restore/PITR، ۵ HTTPS)؛ overall FAIL و review لازم است. |
| G05 | OPEN، advisory و source SBOM محلی PASS | artifact/native/OS SBOM، بازبینی مستقل patch/bin، hash/version/signing provenance و تعیین تکلیف guard history؛ [تطبیق دو APK final با release metadata](B08-06c-G02-G03-G05-REVIEW-EVIDENCE.md) نه تأیید signer. |
| G06 | OPEN، paced محلی و burst/restore/WAL/PITR remote PASS | بار چندساعته نماینده؛ تعریف RPO/RTO و آزمون operational encrypted backup/PITR/storage/monitoring. |
| G07 | OPEN | مالک + متخصصان مرتبط: رضایت/دسترسی والدین، retention/deletion، policy و provider/storage، سیاست‌های B02؛ این نوبت تصمیمی از طرف مالک ثبت نشد. |
| G08 | مستقل/معوق | B07-03P (درگاه) و export P1 مطابق تصمیم مالک؛ مانع مستقلی برای کار synthetic B09 نیستند. |
| G09 | ممنوع | پایلوت/داده واقعی/انتشار تولیدی بدون گیت و مجوز صریح. |

**شمارش رودمپ:** یک مرحله باز B08-06c + هشت B09-01…08 = ۹ مرحله در دامنه اصلی و بازی؛ شش گروه گیت G02…07 هنوز کامل بسته نشده‌اند. درگاه و export جدا. برای ادامه، مالک باید دسترسی GitHub و امکان دستگاه هدف و بازبینی مستقل را فراهم کند و تصمیم‌های سیاستی/عملیاتی را تعیین کند. در چارچوب [B09](B09-GAME-BANK-INTEGRATION-ROADMAP.md)، صرف بررسی طراحی/fixture بدون داده می‌تواند با تأیید صریح مالک به موازات گیت‌ها انجام شود؛ implementation/تغییر API و runtime بازی قبل از گیت قابل اعمال و تأیید مالک شروع نشود. هیچ گیت امنیت/جداسازی/دسترسی دستگاه waive نشده است.


**آخرین تکمیل شواهد محلی G06 (۱ ژانویه ۲۰۲۷):** [گزارش PITR و fixture](B08-06c-PITR-B09-FIXTURE-EVIDENCE.md)؛ encrypted base+archive WAL AES-256-GCM، tamper reject، named restore point با promotion و حفظ pre-target/عدم post-target، pg_verifybackup و fingerprint/ACL/no-op واقعی پاس. Operational backup/KMS/offsite/RPO/RTO و long soak همچنان OPEN. B09-01B فقط آماده‌سازی fixture بدون داده، نه runtime. جدول سایر گیت‌ها بدون تغییر.

**تصمیم مالک ۱ ژانویه ۲۰۲۷:** G03 physical device / DEV-01…08 به B09-08 منتقل شد؛ لازم پیش از release، نه waiver. [مسیر و شواهد B09-01B](B09-01B-CHILD-FIXTURE.md).
