# B08-06b — گیت امنیت و آمادگی staging (synthetic)

مبنا: B08-06a4 / main@9002e14؛ ادامه تایید مالک ۳۱ دسامبر ۲۰۲۶. این تحویل بخش **محلی و قابل تکرار** B08-06b است؛ نه صدور تاییدیه امنیت مستقل و نه مجوز production. هیچ migration، قرارداد، lockfile، منطق تجاری یا PSP جدید فعال نشده؛ M033 و ۱۷۷ operation پابرجا.

## ۱. بازبینی threat model و مرز اعتماد

تمام شناسه/نشست/رکوردهای آزمون ساختگی هستند. مرجع قواعد B03 و [B04](B04-SECURITY-OPERATIONS.md). بازبینی زیر داخلی است (توسط عامل پیاده‌ساز)، نه پن‌تست شخص ثالث. هیچ نتیجه از تست کوچک به SLA یا تایید امنیت همه ۱۷۷ operation تعمیم داده نشود.

| مرز/تهدید P0 | کنترل و شواهد فنی محلی | blocker تولید |
|---|---|---|
| هویت، OTP، جعل context، نقش و حساب دیگر | OTP ساختگی محدود/rotation/revoke/replay؛ P همان حساب در دو context جدا، UUID جعلی/حساب دیگر ۴۰۴ و DTO خطای عمومی | D03، provider حقیقی، MFA/step-up، enumeration و abuse سراسری، سیاست دستگاه گم‌شده |
| بیمار/همراه، درمانگر، پذیرش، مدیر، مالی و اپراتور | ۷ نقش P/G/T/R/M/F/O، grant جاری، منع G checkout، M/R/F/O خارج حوزه، R شعبه دیگر همان مرکز، T مطب مستقل/کلینیک؛ revoke همراه با قطع فوری دسترسی | review شخص ثالث روی همه action/endpoint/projection و حالت‌های deny، cross-tenant و relationship؛ آزمون دستگاه |
| دورزدن لایه HTTP، GUC و SQL privilege drift | کاتالوگ همه جداول/ستون‌ها/تابع‌ها، RLS FORCE، role membership و privilege واقعی، DEFINER owner/path ثابت، RPC allowlist دقیق، PUBLIC execution ممنوع؛ canary تراکنشی و rollback | بازبینی کد routineها و threat model deployment؛ audit DB هر rollout، مدیریت secret واقعی |
| افشای خصوصی/بالینی/مالی (IDOR / enumeration) | مرزهای نقش و شناسه، 404 یک‌شکل حتی unknown، header no-store، کنترل row projection قبلی، عدم دسترسی R/F/O به پرونده غیرمجاز | audit کامل field projection و خطای همه مسیرها، export P1 معوق، audit/read/support policy |
| race، replay، timeout و ثبت دوباره | رزرو/ledger/outbox قبلی؛ بار ترکیبی read/write، تکرار concurrent account update با یک key، stale revision 412، foreign write 404، یک operation committed و recovery؛ پیش و پس state ثابت | outage/provider/failover و بار چندساعته، تست مجدد همه mutationهای پرریسک و policy واقعی |
| پیام/فایل/اعلان و consent | پیوست/scan و outbox fixture، recheck audience/revoke از مرحله پیش؛ عدم upload واقعی | D12/D15 storage/quarantine، malware scanning، تماس/SMS/push حقیقی، retention و consent |
| دستگاه/وب و cache | fixture حقیقی local HTTPS/PG، cookie/CSRF، قطع عمدی پاسخ و reload/reconcile؛ smoke مرورگر چهار نقش و O؛ JS bundle قبلی | SecureStore/Keystore، logout/revoke و lost device روی Android/iOS واقعی، RTL/شمسی/accessibility، policy D14 آفلاین و تطابق UX P0 |
| زنجیره تامین و استقرار | guard محدود fail-closed فایل tracked، lockfile مستقل clinic، CI بدون token write/امضای اپ/deploy، staging روی runner disposable | vulnerability/secret history/SBOM scan مستقل (ارسال metadata خارجی نیازمند اجازه)، hardening infra/region و CI remote پاس نشده |
| دسترسی/تداوم سرویس و از دست دادن داده | بار محلی bounded، محدودیت handler و metric کم‌کاردینال، cold restore نسخه ۳۳ با fingerprint و ACL، migration no-op | PITR/WAL/backup رمزنگاری و object storage، monitoring/alert عملیاتی، RPO/RTO مصوب و failover/soak واقعی |

### گیت اجرایی کاتالوگ PostgreSQL

`services/backend/tests/support/security-gate.mjs`: بررسی effective privileges، نه grep متن migration. ۹۱ جدول domain متعلق به owner بدون LOGIN با RLS FORCE؛ ۳۷ تابع SECURITY DEFINER با owner محدود و search_path پین‌شده؛ چهار principal runtime/probe و allowlist دقیق ۲۰ RPC (identity ۷، tenant ۱۰، worker ۳، probe صفر). probe فقط schema_health را می‌خواند. عضویت مستقیم/غیرمستقیم در همه roleها (از جمله predefined roles)، SET ROLE، database CREATE/TEMP، schema CREATE، دسترسی سطح ستون/جدول/sequence، grant option تابع و PUBLIC execute کنترل می‌شوند. سه regression عمدی فقط در تراکنش fixture (column grant، RPC cross-call، pg_read_all_data) باید گیت را fail کنند و قبل از شروع HTTP rollback می‌شوند. بعد از restore نیز همین گیت روی کلاستر مقصد تکرار می‌شود.

### ماتریس و بار ترکیبی

در `zz-iam.test.mjs` سناریوهای ۲۶ read با انتظار صریح مستقل از پاسخ، به‌علاوه سه write در هر batch: replay کلید یکسان، stale revision و foreign-workspace rename. برای هر درخواست schema wire، no-store، status و داده مجاز نسبت به baseline، و خطای عمومی بدون شناسه/نام منابع کنترل می‌شود. همان حساب P دو پرونده در دو context دارد؛ G فقط record مجاز، نه checkout. R در کلینیک همان حساب، به شعبه دیگر نمی‌رسد؛ F فقط گزارش مجاز، O فقط onboarding. پس از لغو G، خود P هنوز checkout مجاز دارد. هر mutation آزمایشی باید روی داده synthetic اثر صحیح بگذارد؛ پس از بار یک operation committed، نام حساب و workspace ثابت و recovery committed بررسی می‌شود. `ARAMA_B08_SOAK_ROUNDS` پیش‌فرض ۱۲ و سقف ۱۲۰؛ ترافیک فقط loopback به API همان fixture. این یک mixed regression کوتاه و bounded است، نه soak طولانی یا capacity planning.

## ۲. اجرای دوباره / staging فقط synthetic

- CI عادی `.github/workflows/backend-checks.yml`: typecheck/contract/unit/web و PG17 اجرای جدید ماتریس و ACL، guard محدود فایل‌های tracked در pathهای مربوط. `scripts/staging-secret-check.mjs --self-test` و سپس اسکن محدود high-confidence credential patterns و نام فایل حساس؛ هیچ secret/خط مطابق یا باینری چاپ نمی‌شود. فایل باینری فقط کنترل نام؛ history، entropy، انواع secret دیگر و provider-specific scan پوشش کامل ندارند. repo lockfile تغییر نکرد.
- Workflow دستی `.github/workflows/backend-staging-synthetic.yml`: runner مجزا Ubuntu 24.04، PostgreSQL 17 از بسته رسمی PGDG ([مرجع مخزن بسته](https://www.postgresql.org/download/linux/ubuntu/)) و Chromium، سه web و سه Android JS bundle، contract/units، smoke، ۱۲/۶۰/۱۲۰ batch، DB سرد و launcher واقعی HTTPS/PG. سطح GitHub contents:read، بدون deploy/upload/signing/production database/provider secrets، بدون انتشار. YAML بررسی محلی شد؛ **خود workflow در GitHub هنوز اجرا/تایید نشده**.
- اجرای محلی با ابزار نصب‌شده و کلاستر موقت: `ARAMA_PG_BIN=/path/to/pg17/bin ARAMA_TEST_BROWSER_BINARY=/path/to/chromium ARAMA_B08_SOAK_ROUNDS=120 node services/backend/scripts/rehearse-recovery.mjs`. launcher مجزا پس از build وب و Expo web: `ARAMA_TEST_CLINIC_WEB_DIR=/path/to/export ARAMA_PG_BIN=/path/to/pg17/bin ARAMA_TEST_BROWSER_BINARY=/path/to/chromium node services/backend/scripts/dev-fixture.mjs --smoke`. موفقیت launcher به معنی نصب اپ روی گوشی نیست. هیچ محیط network/public دائمی یا production/staging واقعی ایجاد نمی‌شود.
- ممیزی آسیب‌پذیری وابستگی خارجی انجام‌شده محسوب نمی‌شود: نیازمند ارسال metadata قفل وابستگی به سرویس اسکن خارجی است و اجازه جداگانه مالک لازم است. هیچ workflow خودکار جدیدی آن را ارسال نمی‌کند. پس از اجازه، اسکن high/critical، triage و fix/بازآزمون مستقل، همراه بررسی تاریخچه و SBOM.

## ۳. چک‌لیست تایید دستگاه و توقف انتشار

هر ردیف باید با Android واقعی هر سه اپ، iOS واقعی در صورت هدف انتشار، نسخه build/commit، مدل دستگاه و OS (بدون شناسه دستگاه یا اطلاعات بیمار)، نقش، سناریو و نتیجه ثبت شود. در این محیط device/ADB/Xcode در دسترس نبود؛ ردیف‌ها **باز** هستند. APK/IPA تازه ساخته یا منتشر نشده است.

| آزمون | نتیجه مورد انتظار |
|---|---|
| ورود OTP آزمایشی، بازیابی نشست بعد kill/restart، logout و revoke از دستگاه دیگر | فقط contextهای مجاز، قفل پس از revoke، نه cache/PII، پاک شدن token ذخیره امن |
| جابه‌جایی P بین پرونده‌ها و G با grant معین، سابقه archived و لغو درخواست | عدم افشای پرونده/مبلغ دیگر، جلوگیری از عملیات جدید archived |
| T مطب شخصی و کلینیک، R/M/F شعبه و O صرفا web داخلی | عملیات مطابق نقش، مالی/بالینی و شعبه دیگر deny، عدم escalation |
| قطع اتصال قبل/بعد commit، refresh، stale revision، double tap و reconnect | مهر موفقیت بی‌دلیل نشان داده نشود؛ replay/recovery بدون ثبت دوباره؛ بدون payload حساس در journal |
| تقویم، زبان فارسی/RTL و شمسی، متن بزرگ/دسترسی‌پذیری، حالت‌های خالی/خطا و لمس روی گوشی | تفاوت demo و server روشن؛ no-overflow، خوانایی و تطابق جریان‌های P0 |
| پیوست، permission دستگاه و notification ساختگی | داده فقط در scope و revoke مؤثر؛ بدون ارسال به provider واقعی؛ storage policy حقیقی هنوز باز |
| وضعیت پرداخت synthetic و توقف درگاه real، refund/recovery مجاز | clinic/private جدا، P self، G deny؛ عدم پرداخت بانکی واقعی |

### چک‌لیست باقی‌مانده قبل از برنامه آزمایشی بیرونی و release

| شناسه | وضعیت | شرط بسته‌شدن |
|---|---|---|
| G01 local schema/contract و regression امنیت | local pass (محدود) | شواهد همین سند؛ هر تغییر مجدد گیت |
| G02 مستقل security + P0 deny/field/audit | باز | بازبین مستقل و رفع/بازآزمون findings؛ inventory B08-06a4 باقی |
| G03 real device و parity UX | باز | چک‌لیست فوق و تایید مالک روی دستگاه‌ها؛ بازبینی فیلتر/شمسی/clinical/مالی بقیه P0 |
| G04 CI remote synthetic staging | باز | پوش و اجرای workflow موفق در GitHub از همان commit؛ بررسی خروجی؛ هیچ deploy بیرونی |
| G05 dependency/secret review | باز | اجازه ارسال metadata، vulnerability scan، review history و dependency fix/retest |
| G06 long soak/deployment operations | باز | workload نماینده، چندساعته، fault/restart، monitoring، backup encrypt/PITR و object consistency، RPO/RTO مصوب |
| G07 policies/providers/consent | باز | D03/D07/D08–D15 حسب مورد، تصمیم‌های حرفه‌ای و قانونی تایید مالک، هیچ داده واقعی قبل گیت |
| G08 PSP واقعی B07-03P و export P1 | مستقل/معوق | تصمیم مجزا، credentials و تست sandbox PSP؛ workflow synthetic مستقل می‌ماند |
| G09 production release | ممنوع تا تایید | G02–07 و الزامات مرتبط G08 + تایید صریح مالک؛ هیچ release/استقرار واقعی در این مرحله |

**گام پیشنهادی بعد (نیازمند تایید مالک):** B08-06c برای تکمیل گیت بیرونی و پذیرش دستگاه/UX P0: اول پوش مرحله‌های a4 و 06b + اجرای CI دستی، انتخاب دستگاه و تست fixture؛ سپس review مستقل و سیاست‌های واقعی، رفع شکست‌ها و تمرین recovery/soak نماینده. B07-03P جدا و تا آماده شدن درگاه معوق. عدم دسترسی دستگاه، CI یا تصمیم owner به معنی پاس نیست.

## ۴. شواهد واقعی اجرای این مرحله

- اجرای نهایی `rehearse-recovery.mjs` با PostgreSQL 17 و Chromium، rounds=120: **۸۲/۸۲ تست پاس، صفر skip و ۱۷۷/۱۷۷ پاسخ موفق HTTP با schema wire**؛ ۳۱ دسامبر ۲۰۲۶. ممیزی ACL: ۹۱ جدول، ۳۷ definer، ۴ runtime/probe، ۲۰ RPC؛ سه privilege regression عمدی تشخیص داده و rollback شدند. آزمایش اول audit مشکل syntax alias و آزمایش دوم evaluation تابع sequence روی relation دیگر را آشکار کرد؛ query اصلاح و اجرای نهایی کامل پاس شد؛ هیچ ACL واقعی یا migration تغییر نکرد.
- ۱۲۰ batch × ۲۹ request = **۳۴۸۰ درخواست ترکیبی** (۳۱۲۰ read و ۳۶۰ write/replay/stale/deny)، ۲۵۱٫۲ req/s، p95 ۱۲۸٫۹ ms، max ۲۸۴٫۴ ms، صفر server error/abort/shed؛ فقط محیط محلی و نه SLA. تست‌های قبلی ۲۴ و ۲۴۰ read نیز پاس. Cold restore به DB جدا: **۳۳ migration، ۹۱ جدول، ۲۰۶۱ ردیف synthetic**، تطابق fingerprint تمام جدول‌ها، role/RLS/effective ACL و migration no-op؛ ۶٫۳۷s محلی، نه RTO. داده کلاستر موقت پاک شد.
- اجرای واقعی launcher `dev-fixture.mjs --smoke`: ورود native HTTP loopback (نه دستگاه)، اپراتور O مستقل، درمانگر، بیمار مطب مستقل، بیمار کلینیک، کلینیک و recovery قطع پاسخ روی مرورگر واقعی HTTPS+PG پاس. سه وب/JS bundle از B08-06a4 بدون تغییر سورس/فرانت این مرحله؛ نتایج device واقعی و CI اجرا نشده‌اند.
- آخرین remote مشاهده شده `main@a996e6c`؛ B08-06a4 کامیت محلی `9002e14` هنوز پوش نشده بود و GitHub CLI در این محیط login ندارد. تغییرات B08-06b مستقل و بر روی آن کامیت ثبت می‌شوند؛ برای انتشار تاریخچه هر دو مرحله از push fast-forward پس از تایید GitHub استفاده شود، نه force push.
- TypeScript قرارداد/client/session، OpenAPI generator/check، Redocly lint و iam bundle consistency پاس؛ آزمون API client **۷/۷**، IAM session **۵۸/۵۸**، کلینیک **۱۴/۱۴**. smoke مرورگر چهار نقش P/T/R/M **۴/۴** با build موجود بدون تغییر. Secret guard self-test و **۷۵۰ فایل tracked** (۵۰۰ متن و ۲۵۰ باینری فقط بررسی نام) بدون finding مطابق الگوهای محدود؛ این نتیجه جای ممیزی واقعی وابستگی/secret history نیست. YAML هر دو workflow parse و `git diff --cached --check` پاس.
