# B08-06c — بازبینی گیت‌های انتشار، رفع اشکال نشست و آمادگی آزمون دستگاه

**وضعیت: رگرسیون محلی کامل PG/HTTP/Browser و بازیابی بحران پاس (۱ ژانویه ۲۰۲۷)؛ گیت خروج B08-06c باز است.** بخش‌های ۱–۴ شواهد اولیه ۳۱ دسامبر و بخش ۵ وضعیت جدیدتر و حاکم بر آن‌هاست. تایید مالک برای اجرای مرحله، ۳۱ دسامبر ۲۰۲۶. مبنا: B08-06b (`39e2929`) و الحاقیه رودمپ B09 (`b651158`). فقط synthetic؛ هیچ migration، API operation، policy، grant، PSP، استقرار، APK/IPA جدید یا داده واقعی اضافه نشده است. حفظ M033 و ۱۷۷ route. این بازبینی داخلی است، نه تایید بازبین مستقل. B09 هنوز فقط رودمپ است.

## ۱. رفع blockerهای قابل بازتولید در این محیط

- **CF-01 — خروج بین تب‌ها و عدم انتشار projection کهنه.** مرورگر ممکن است رویداد storage را پس از حذف flag خروج دریافت کند؛ قبل از اصلاح فقط مقدار جاری خوانده می‌شد، در نتیجه تب قبلی می‌توانست داده حساب/پرونده را نشان دهد. همچنین خواندن fence storage در focus در صورت خطا throw می‌کرد، بدون پاک کردن نمای قبلی. `packages/iam-session/src/{session.ts,ui.jsx}`: event صحیح با key/value، latch محلی تا logout صریح، افزایش generation و پاک کردن account/contexts/domain/challenge/csrf/resumeScope، توقف انتشار پاسخ دیرهنگام و fail-closed در صورت storage غیرقابل دسترس. command journal opaque پاک نمی‌شود و replay خودکار انجام نمی‌شود. پس از مشاهده fence حتی اگر حذف شده باشد، کاربر باید خروج را صریح پیگیری کند (محافظه‌کارانه؛ fence در rotation نیز ممکن است تب دیگر را قفل کند). ۳ آزمون ابتدا روی سورس قبلی fail شدند؛ چهار آزمون regression (event دیرهنگام، پاسخ identity معوق، storage failure و journal مبهم) پس از اصلاح پاس. سناریوی دو تب در browser smoke موجود نیز اضافه شده، ولی اجرای مرورگر **باز**.
- **CF-02 — آزمایش گوشی فیزیکی Android بدون bind عمومی.** پیش‌تر host ثابت `10.0.2.2` فقط Android emulator را هدف می‌گرفت. هر دو ماژول Java فقط debuggable + `aramaSyntheticIam` می‌توانند extra صریح `aramaSyntheticReverse` را بخوانند؛ shared host فقط دو endpoint ثابت دارد، بازگشت به emulator پیش‌فرض حفظ شده و debug network security config تنها 127.0.0.1 را در کنار 10.0.2.2 مجاز می‌کند. در کلینیک Expo فقط `__DEV__` + flag IAM + flag reverse. هیچ URL/host دلخواه و cleartext release مجاز نشده. تست mapping و رد platform/host نامجاز در session suite. Java/manifest در بسته واقعی و USB واقعی در این محیط تأیید نشده‌اند؛ صرف JS bundle یا typecheck جای نصب device نیست.
- **CF-03 — تاریخچه Git و محدوده scanner.** `scripts/staging-secret-check.mjs --history` همه commitهای reachable از refs موجود محلی، نام مسیرهای تاریخی و blobهای یکتا را بررسی می‌کند؛ shallow clone رد، باینری content فقط از محدوده text scan خارج است، blob بزرگ/خواندن ناموفق/submodule گزارش ناقص و failure. فقط نام rule و commit/object کوتاه، نه matched value، در history output. تست fixture با حذف credential ساختگی بعد از commit و مسیر ممنوع، و clone کم‌عمق، هر دو پاس. از clone قبلی unshallow واقعی از origin انجام شد؛ اسکن قبل از commit B08-06c: ۶۹ commit، ۸۶۸ path، ۱۴۰۳ blob (۱۱۷۱ متن، ۲۳۲ باینری)، ۲ finding مسیر و صفر incomplete؛ هیچ تطابق credential pattern متن گزارش نشد.
- **CF-04 — بررسی اولیه دو finding تاریخچه.** مسیرهای `Arama-Patient-0.3.1-arm64-v8a.apk` و `Arama-Patient-0.3.1-universal.apk` در commitهای قدیمی، از جمله `d2a4efe`؛ چهار blob متفاوت (049398b107de، 7679edeaddc2، 7b9c0616cbb7، ad9fe5f10493). APK را نصب/اجرا یا extract نکردیم؛ در حافظه ZIPها ۴۴ entry متن در هر فایل با همان الگوها، ۵۴۶/۵۴۶/۵۷۳/۵۷۳ entry باینری بررسی نام (صفر نام حساس، صفر تطابق text، صفر skip به علت اندازه/رمز). این **تایید عدم secret در باینری، signature/security review یا اجازه نشر APK نیست**. finding تاریخی release artifact است نه یافته قطعی credential؛ بازبینی مستقل و تصمیم مالک درباره نگهداشت/خطر هنوز لازم است. تاریخچه بازنویسی نشده، نه allowlist خودکار و نه حذف فایل قدیمی. workflow دستی job مستقل history-review (full checkout، read-only، no credentials persisted) دارد تا failure آن نتیجه نهایی workflow را باز نگه دارد ولی شواهد rehearsal جدا تولید شوند. scanner فقط high-confidence patterns معین است؛ نه entropy/SBOM/vulnerability scanning. ارسال metadata lockfile به سرویس بیرونی بدون اجازه جداگانه انجام نشد.

## ۲. اجرای واقعی و حدود محیط

| بررسی | نتیجه این مرحله |
|---|---|
| IAM/session unit | ۶۳/۶۳، ۵ تست افزوده شده پس از ۵۸ تست قبلی؛ ۰ fail/skip. سه regression اول pre-fix failure مشاهده شد. |
| API client | ۷/۷، ۰ skip، OpenAPI generator/check و Redocly lint و TypeScript پاس؛ همچنان ۱۷۷ operation. |
| backend unit بدون DB | ۳۵/۳۸ پاس، ۳ skip (migration/RLS، probe/worker و HTTP/PG سرتاسری) به علت عدم PG fixture، صفر fail؛ **نه ۸۲/۸۲** واقعی سابق و نه آزمون ماتریس PG این مرحله. |
| کلینیک unit | ۱۴/۱۴ محلی؛ صفر skip. |
| history guard | ۲/۲ self-contained tests + self-test پاس؛ اسکن working tree پس از stage کردن ۷۵۳ فایل (۵۰۳ متن، ۲۵۰ باینری path-only)، صفر finding. اسکن reachable history finding دو مسیر APK، بنابراین گیت G05 باز. |
| lint/consistency | TypeScript backend/api/session، generated IAM consistency، syntax browser-smoke، YAML workflow و XML شبکه debug، diff check. |
| ساخت وب و موبایل | هر دو وب Vite + بسته HTML، typecheck هر دو موبایل، Metro JS/asset bundle بیمار و درمانگر، Expo web و Android export کلینیک در build نهایی پس از تغییرات پاس. نه APK/IPA، نه Java/Gradle compile و نه دستگاه واقعی. |
| PostgreSQL/مرورگر/دستگاه/CI | در این محیط PostgreSQL 17 executable موجود نیست؛ Chromium wrapper بدون binary و Playwright executable نصب نیست. هیچ ADB/دستگاه / Xcode در اختیار نیست. اجرای PG/HTTP/restore/soak و مرورگر (شامل تست تازه دو تب)، Java native و APK واقعی متوقف و باز، نه پاس. از PG fake یا تغییر امنیت برای دور زدن استفاده نشده. |
| GitHub | با CA معتبر remote main برابر `a996e6c` دوباره خوانده شد و clone کامل شد. CLI حساب authenticated نیست؛ در تلاش قبلی پس از تایید مالک GitHub API توسط محیط شبکه مسدود شد. CI remote هنوز اجرا نشده. |

اجرای ابزارها با Node 24 و dependencyهای از قبل نصب‌شده؛ pnpm موجود محیط 11.25 با packageManager پروژه 10.32.1 همخوان نبود و typecheck از آن مسیر پیش از تغییر modules متوقف شد. از binaryهای local pinned (`node_modules/.bin/tsc`، Redocly، Vite، Metro و Expo) استفاده شد، بدون نصب dependency یا تغییر lockfile. شواهد محلی ۸۲/۸۲ و ۳۴۸۰ request B08-06b فقط تاریخی‌اند. هیچ داده/لاگ حساس یا artifact ساخت در Git commit نشده.

## ۳. روش آزمون عملی روی گوشی واقعی (کار باقی‌مانده)

روی سیستم توسعه مورد اعتماد، فقط fixture جدید با PostgreSQL 17، Node 24 و وابستگی pinned اجرا شود، بدون حساب واقعی؛ دستورها مطابق [B08-02](B08-02-CLIENT-RESILIENCE-FIXTURE.md) و [B08-06b](B08-06b-SECURITY-STAGING-GATE.md). launcher را در loopback نگه دارید:
```sh
# در ریشه ریپو، با PG17 bin و web outputs آماده:
export ARAMA_PG_BIN=/path/to/pg17/bin
export ARAMA_TEST_CLINIC_WEB_DIR=/path/to/clinic-web-export
node services/backend/scripts/dev-fixture.mjs
```
OTP فقط از ترمینال fixture خوانده شود، نه لاگ اشتراکی. برای دو اپ RN، با Android SDK محلی از `node scripts/build.cjs` داخل app، **debug APK** بسازید؛ به‌جای placeholderهای زیر مسیر APK و شناسه device مجاز آزمایشی را محلی جایگزین کنید (شناسه device/OTP در شواهد ثبت نشوند).
```sh
adb -s DEVICE reverse tcp:3100 tcp:3100
adb -s DEVICE install -r /path/to/patient-debug.apk
adb -s DEVICE shell am force-stop org.arama.patient
adb -s DEVICE shell am start -n org.arama.patient/.MainActivity --ez aramaSyntheticIam true --ez aramaSyntheticReverse true
adb -s DEVICE install -r /path/to/therapist-debug.apk
adb -s DEVICE shell am force-stop org.arama.therapist
adb -s DEVICE shell am start -n org.arama.therapist/.MainActivity --ez aramaSyntheticIam true --ez aramaSyntheticReverse true
```
کلینیک در پوشه `apps/clinic` با Expo توسعه (نه release): `EXPO_PUBLIC_ARAMA_SYNTHETIC_IAM=1 EXPO_PUBLIC_ARAMA_SYNTHETIC_REVERSE=1 npm start`؛ همان adb reverse و روش اتصال dev به دستگاه. اگر transport dev دستگاه کار نکرد، blocker ثبت کنید نه host عمومی یا وسیع کردن مجوز شبکه. Android emulator با flag اصلی و بدون reverse به 10.0.2.2 می‌رود. iOS simulator Expo همچنان loopback؛ مسیر گوشی واقعی iOS جداگانه باید طراحی/تایید شود در صورت هدف انتشار؛ نه LAN public. پایان آزمون: logout، حذف debug fixture از دستگاه آزمایشی طبق سیاست/رضایت، `adb -s DEVICE reverse --remove tcp:3100`، Ctrl+C launcher و تایید cleanup. هیچ APK آماده release از این دستورها نتیجه گرفته نمی‌شود.

### ماتریس شواهد دستگاه و UX (همه موارد فعلاً OPEN)

برای هر سطر نسخه/commit build، سیستم‌عامل/نسخه و مدل دستگاه (نه serial)، اپ/role، تاریخ، expected/observed، نتیجه PASS/FAIL/BLOCKED، reference issue و نام reviewer مجاز را ثبت کنید. Android بیمار/درمانگر/کلینیک روی دستگاه واقعی؛ وب بیمار/درمانگر/کلینیک و O داخلی مطابق role؛ iOS حسب هدف انتشار. همه شناسه و داده fixture و هر تست جدا از حساب واقعی.

| ID | سناریو و معیار پذیرش | اجرا |
|---|---|---|
| DEV-01 | login fixture، kill/restart، SecureStore/Keystore، rotation ناموفق، clear data/logout و revoke از دستگاه دیگر؛ هیچ برگشت به پرونده یا token پس از logout؛ debug-only release deny | OPEN |
| DEV-02 | P بین دو record/context و G grant جدا، archive/restore و تعهدهای قبلی، فیلتر و pagination، deny خارج scope؛ کودک/همراه بدون مبلغ نامجاز | OPEN |
| DEV-03 | T مطب مستقل و کلینیک، R/M/F شعبه، O فقط web؛ عدم دید پرونده شخصی درمانگر توسط کلینیک، deny clinical/مالی در نقش نامجاز | OPEN |
| DEV-04 | قطع شبکه قبل/بعد commit و crash، retry هم‌کلید، stale revision، double-tap، storage unavailable و recovery محفوظ؛ دو تب خروج و پاسخ دیرهنگام (browser) | OPEN |
| DEV-05 | تاریخ شمسی و timezone، فارسی/RTL، متن بزرگ/zoom، هدف لمسی و contrast، keyboard، صفحه error/empty، resume foreground، کاربر کودک/والد و تقویم/برنامه درمان؛ مرور با مالک به تفکیک ۵ کلاینت و inventory ۵۰ مورد P0 | OPEN |
| DEV-06 | پنل profile/site/goal، consent/invite/review، فایل fixture و اعلان؛ scope، عدم export داده و بدون provider واقعی | OPEN |
| DEV-07 | quote/checkout synthetic برای مطب و کلینیک، cash closure/refund/receipt/repair مجاز؛ G deny، PSP واقعی غیرفعال | OPEN |
| DEV-08 | reverse tunnel بر گوشی USB و بدون public bind؛ قطع USB و app foreground/reconnect، رفع artifact قدیمی و بررسی manifest debug vs release؛ بررسی iOS جدا | OPEN |

## ۴. گیت خروج و ترتیب ادامه

جدول G01…09 به‌روزرسانی اجرایی [گیت B08-06b](B08-06b-SECURITY-STAGING-GATE.md) است؛ از review داخلی یا unit pass برای بستن گیت بیرونی استفاده نکنید.

| Gate | وضعیت ۳۱ دسامبر ۲۰۲۶ | اقدام لازم / شرط پذیرش |
|---|---|---|
| G01 | PASS محلی محدود برای code/contract/unit، DB/HTTP رگرسیون مجدد باز | run B08-06b rehearsal در PG17 و Chromium واقعی از همین commit؛ wire، effective ACL، RLS و deny، restore و smoke واقعی؛ سه skip این مرحله رفع شوند. |
| G02 | OPEN | independent review scope/IDOR، field projection، account/record/role isolation و full P0 audit؛ CF-01/02 و هر finding مستقل retest. owner مورد مستقل تعیین کند؛ review داخلی جایگزین نیست. |
| G03 | OPEN | DEV-01…08 و UX inventory؛ ثبت نتیجه روی دستگاه‌های هدف، release debug gate و privacy checks. |
| G04 | OPEN | fast-forward push کل کامیت‌های محلی، GitHub Actions → Backend synthetic staging gate → run روی commit، review هر دو job؛ هیچ deployment. |
| G05 | OPEN | history artifacts (CF-04)، review binary و provenance/signing و تصمیم owner/reviewer؛ بدون force-push. dependency audit/SBOM و بررسی high/critical پس از اجازه صریح ارسال metadata به سرویس لازم، fix و retest؛ scanner محدود جایگزین نیست. |
| G06 | OPEN | اجرای rehearsal representative در محیط disposable، بار چندساعته با workload/حدود تاییدشده، fault/restart، recovery/persist/duplicate/ACL، monitoring و runbook؛ تعیین RPO/RTO و encrypted backup/PITR/object consistency پیش از واقعی. اندازه‌ها/threshold را از benchmark synthetic بدون تایید مالک SLA تلقی نکنید. |
| G07 | OPEN | policyها مطابق [B02](B02-DECISIONS.md) شامل D03/D07/D08–D15 حسب مورد، consent، retention، provider/storage؛ تصمیم‌های واقعی متخصص و مالک پیش از ورود داده واقعی. |
| G08 | مستقل/معوق | PSP واقعی B07-03P و export P1 طبق دستور مالک جدا هستند؛ blockers آن‌ها به توسعه synthetic B09 تحمیل نشود. |
| G09 | ممنوع | هیچ پایلوت/انتشار واقعی قبل از بسته‌شدن گیت‌های قابل اعمال و تایید صریح مالک. |

**کار بعدی همچنان تکمیل B08-06c است، نه B09-01.** گیت B09 طبق [رودمپ بازی](B09-GAME-BANK-INTEGRATION-ROADMAP.md) نیازمند baseline و closure مربوط به B08-06c (خصوصاً IAM/CARE/واقعی دستگاه و CI)، مالک و گیت‌های صریح است. پس از دسترسی خارجی، شواهد missing را به همین سند اضافه کنید؛ اگر نتیجه fail یا blocked بود، issue و اصلاح/تست بعدی ثبت شود. اجرای صرفاً محلی و باز بودن gate صراحتاً در HANDOFF و تصمیمات باقی می‌ماند.


## ۵. پیگیری گیت‌ها — ۱ ژانویه ۲۰۲۷

مالک ادامه مرحله را تأیید کرد و به‌طور جداگانه اجازه ارسال **فقط نام و نسخه وابستگی‌های عمومی npm** را برای بررسی G05 در همین نوبت داد. مبنا: `c93a32a` (چهار commit محلی پس از `a996e6c`). بدون تغییر در policy، migration M033، ۱۷۷ route، داده واقعی، درگاه پرداخت یا پیاده‌سازی B09.

### ۵.۱. G01 — اجرای واقعی محلی: PASS

با index و بسته‌های امضاشده Debian trixie، در مسیر موقت disposable، PostgreSQL **17.12** و Chromium headless shell **156.0.8078.79** فراهم شدند؛ CDN مرورگر Playwright در دسترس نبود، بنابراین executable واقعی Chromium صریحاً تعیین شد. هیچ بسته‌ای در repo یا سیستم نصب سراسری نشد. Expo web کلینیک تازه export شد؛ خروجی وب دو اپ دیگر همان build مبناست (بدون تغییر UI).

| آزمون | نتیجه ۱ ژانویه |
|---|---|
| `rehearse-recovery.mjs` با PG17 و Chromium | دو اجرای کامل: هر بار ۸۲/۸۲ backend، صفر fail و skip؛ تمام ۱۷۷/۱۷۷ operation با پاسخ wire موفق. بررسی‌های effective ACL، RLS، isolation، cookie/CSRF و migration no-op نیز پاس. |
| بار ترکیبی | هر بار ۱۲۰ دور، ۳۴۸۰ درخواست در هفت نقش P/G/T/R/M/F/O؛ اجرای پس از افزودن crash test: ۵۲۰٫۸ req/s، p95=56.8ms، max=131.7ms، صفر خطای سرور/abort/shed. این اندازه‌گیری محلی synthetic است، نه بار چندساعته یا SLA. |
| مرورگر واقعی و transport آزمایشی | ۴/۴ P/T/R/M، از جمله logout بین تب‌ها، offline lock، role filtering و command؛ transport این چهار smoke از نوع mock است و جایگزین آزمون server-backed نیست. |
| `dev-fixture.mjs --smoke` | HTTPS واقعی + PG: پنج جریان O، T، P خصوصی، P کلینیک و کلینیک پاس؛ native loopback HTTP login و دو context درمانگر پاس (HTTP fixture، نه گوشی واقعی). شش check موفق. |
| بازیابی سرد | ۳۳ migration، ۹۱ جدول، ۲۰۶۱ سطر synthetic، fingerprints داده دقیقاً برابر؛ ACL/RLS/role و probe deny حفظ؛ ۲٫۵۹ ثانیه محلی، نه RTO. |
| خاموشی فوری و WAL recovery (تست افزوده) | فقط کلاستر restored موقت: marker با commit تأییدشده و synchronous_commit روشن حفظ شد؛ marker تراکنش باز rollback شد، fingerprint تمام جداول دامنه، ACL، migration no-op و probe deny پس از restart حفظ شدند؛ ۱٫۰۲ ثانیه (نه RTO). |
| دستگاه، CI و مستقل | آزمون محلی واقعی مرورگر و دیتابیس به معنی APK/IPA یا گوشی واقعی، remote Actions یا review مستقل نیست. این موارد باز باقی می‌مانند. |

تکرار آزمون (مقادیر مسیر، مسیر ابزارهای محلی مورد اعتماد باشند):
```sh
ARAMA_PG_BIN=/path/to/pg17/bin ARAMA_TEST_BROWSER_BINARY=/path/to/chromium \
  ARAMA_B08_SOAK_ROUNDS=120 node services/backend/scripts/rehearse-recovery.mjs
ARAMA_TEST_BROWSER_BINARY=/path/to/chromium node packages/iam-session/tests/browser-smoke.mjs
ARAMA_PG_BIN=/path/to/pg17/bin ARAMA_TEST_BROWSER_BINARY=/path/to/chromium \
  ARAMA_TEST_CLINIC_WEB_DIR=/path/to/clinic-web-export node services/backend/scripts/dev-fixture.mjs --smoke
```

### ۵.۲. G05 — بررسی وابستگی عمومی انجام شد؛ **FAIL / باز برای رفع یافته‌ها**

Lockfileهای بررسی‌شده: ۸۶۳ package entry در pnpm workspace و ۶۶۸ node در npm مستقل کلینیک (بدون root)، پس از حذف تکرار **۸۸۳ نام عمومی، ۱۰۸۹ جفت نام/نسخه**. Hash SHA-256:
- `pnpm-lock.yaml`: `6a4dacefa8c768c7031b5629e5047133ffa8e942ba74a8d8d149fbfa91fb1c4c`
- `apps/clinic/package-lock.json`: `75cd6aeaf15de7f61a268dca9c821b52a390f5889582f866055881f07ea4058b`

فقط map نام عمومی/نسخه دقیق به [npm bulk advisory](https://registry.npmjs.org/-/npm/v1/security/advisories/bulk) از طریق HTTPS POST ارسال شد؛ هیچ lockfile کامل، dependency tree، نام یا نسخه پروژه خصوصی، credential، فایل یا داده بیمار ارسال نشد. Quick audit fallback انجام نشد. پاسخ موفق با semver و inventory تطبیق داده شد. نتیجه **۷۱ شناسه advisory متمایز در ۱۰ بسته: ۰ critical، ۳۳ high، ۲۷ moderate و ۱۱ low**. advisory match به معنای exploit قطعی یا حضور در artifact تولیدی نیست؛ پوشش دیتابیس سرویس هم اثبات نبود آسیب‌پذیری نیست. دامنه شامل dev/build و هر دو lockfile است، نه SBOM امضاشده APK یا OS/Gradle.

| بسته و نسخه متأثر | دامنه | High | Moderate | Low | مسیر نزدیک / اقدام |
|---|---|---:|---:|---:|---|
| domutils 3.2.2 | clinic | 2 | 4 | 0 | css-select؛ ارتقای سازگار parent، بررسی پردازش محتوای خارجی |
| image-size 1.2.1 | workspace + clinic | 2 | 0 | 0 | Metro هر دو؛ بررسی نسخه Metro/RN/Expo هماهنگ؛ ورودی تصویر در build و runtime جدا بررسی شود |
| node-forge 1.4.5 / 1.4.6 | workspace / clinic | 6 | 4 | 4 | selfsigned در workspace، expo/cli و expo/code-signing-certificates در clinic؛ بررسی chain و تست TLS/signing |
| postcss 8.4.49 | clinic | 2 | 2 | 0 | expo/metro-config؛ workspace 8.5.35 در پاسخ فعلی match ندارد؛ ارتقای هماهنگ Expo |
| tar 7.5.24 | clinic | 21 | 8 | 4 | expo/cli؛ ارتقای parent و بررسی استخراج archive و build supply chain |
| css-what 6.2.2 | clinic | 0 | 3 | 0 | triage و retest |
| fast-xml-parser 4.5.7 | workspace | 0 | 1 | 1 | triage و retest |
| glob 13.0.7 | clinic | 0 | 2 | 1 | triage و retest |
| minimatch 9.0.9 / 10.2.6 | clinic | 0 | 2 | 0 | triage و retest |
| turbo 2.8.20 | workspace | 0 | 1 | 1 | triage و retest |

شناسه‌های npm advisory به تفکیک ۵ بسته high:
- domutils: 1254456, 1254538
- image-size: 1239765, 1239766
- node-forge: 1254937, 1254938, 1255152, 1255155, 1255156, 1255157
- postcss: 1124252, 1139510
- tar: 1251052, 1251110, 1251111, 1251112, 1251114, 1251100, 1251101, 1251102, 1251103, 1251104, 1251105, 1251106, 1251107, 1251115, 1251116, 1251117, 1251319, 1251320, 1251785, 1251786, 1253684

اسکریپت تکرارپذیر `scripts/staging-dependency-audit.mjs`: رفتار پیش‌فرض کاملاً آفلاین، اعتبارسنجی دو lockfile و exact version، alias واقعی رجیستری، عدم ارسال root؛ `--inventory-json` برای مرور دستی عمومی بودن بسته‌ها پیش از **هر** ارسال. فقط با رضایت صریح آن نوبت و تأیید inventory، `--audit-public-npm`؛ بدون fallback یا نصب جدید. `--read-response FILE` برای بازتحلیل آفلاین پاسخ در همان inventory؛ exit 1 برای high/critical یا خرابی، نه pass. خروجی raw پاسخ و payload commit نشدند. payload بازتولیدشده دقیقاً با جفت‌های ارسالی برابر بود و شمارش مستقل تکرار شد. دو آزمون جدید audit آفلاین (inventory، match/exit severity و پاسخ نامعتبر) و دو آزمون history guard باهم ۴/۴ پاس شدند؛ هیچ تماس شبکه‌ای در این unit tests نبود.

**گام امنیتی بعد:** dependency remediation جداگانه در B08-06c (G05-R): تعیین reachability برای server/clients/native/build، بررسی نسخه امن موجود و سازگاری parent، تغییر کنترل‌شده دو lockfile مستقل بدون merge یا `audit fix --force`؛ بسیاری از rangeهای high از major فعلی parent عبور می‌کنند (مثلاً tar <8.0.2 و image-size <=2.0.2 و domutils <=4.0.2)، پس override کور خطر شکستن Expo/Metro/RN دارد. build و آزمون سه اپ، PG، HTTP، browser و device دوباره؛ scan پس از اجازه همان نوبت، SBOM/provenance/signing native + review history APK با reviewer مستقل. اگر fix ممکن نبود، ثبت محدودیت، ممانعت انتشار و تصمیم امنیتی مستند مالک/بازبین لازم است؛ «صرفاً build dependency» دلیل پذیرش خودکار نیست. در این پیگیری هیچ dependency upgrade و رفع advisory ادعا نشده است.

### ۵.۳. وضعیت جاری گیت‌ها

| گیت | وضعیت |
|---|---|
| G01 | PASS محلی کامل از مبنای فعلی؛ اجرای مجدد پس از هر تغییر lockfile یا کد. |
| G02 | OPEN — تکمیل بازبینی مستقل P0 و یافته‌ها؛ داخلی جایگزین نیست. |
| G03 | OPEN — DEV-01…08 روی دستگاه واقعی / UX / native debug-release، بدون APK واقعی در این نوبت. |
| G04 | OPEN — GitHub push و workflow هر دو job باید تأیید شوند. |
| G05 | OPEN / dependency audit FAIL — G05-R، review APK، SBOM و provenance. |
| G06 | OPEN — cold restore و WAL restart محلی پاس؛ long soak نماینده چندساعته و operational monitoring/PITR/RPO/RTO هنوز باز. |
| G07 | OPEN — consent/retention/provider و سیاست‌های واقعی طبق Dها. |
| G08 | مستقل/معوق — PSP و export. |
| G09 | ممنوع — استقرار یا داده واقعی. |

B09-01 هنوز شروع نشود؛ گام محلی بعد G05-R با اولویت رفع high و ثبت شواهد است، همزمان کارهای وابسته به دسترسی خارجی G02/G03/G04 و G06 حفظ شوند. درگاه واقعی مانع مستقلی برای توسعه synthetic بانک بازی‌ها نیست، اما گیت IAM/CARE/امنیت و B08 طبق رودمپ پابرجاست.

## ۶. G05-R — اصلاح و اسکن تازه وابستگی‌ها (۱ ژانویه ۲۰۲۷)

[سند اجرایی اصلاح و شواهد G05-R](B08-06c-G05-R-DEPENDENCY-REMEDIATION.md): اصلاح نسخه‌های متأثر در lockfileهای مستقل، patchهای محدود سازگاری و recheck آفلاین صفر match از ۷۱ advisory قبلی. با تایید مجدد مالک، اسکن واقعی npm در مبنای `630f9e8` نیز ۰ advisory در ۸۸۵ نام/۱۰۷۰ جفت و exit=0 گزارش کرد؛ [بخش ۲.۱ سند G05-R](B08-06c-G05-R-DEPENDENCY-REMEDIATION.md) جدیدترین شاهد است. G05 dependency advisory PASS، اما G05 کلی برای review APK/SBOM/provenance و بازبینی مستقل باز است؛ G02/G03/G04/G06/G07 نیز باز. جدول بخش ۵ تاریخی است و برای وضعیت جاری audit از بخش ۶ استفاده شود. G08 PSP/export مستقل و معوق، G09 انتشار واقعی ممنوع تا closure.

### شمارش مراحل باقی‌مانده

رودمپ رسمی: مرحله فعلی B08-06c (تکمیل گیت‌های باقی‌مانده) + ۸ مرحله B09-01…08 = ۹ مورد مرحله‌ای تا پایان دامنه فعلی هسته و ماژول بازی. داخل B08-06c، شش گروه گیت G02–G07 هنوز کامل بسته نشده‌اند؛ گیت G05 فقط بخش advisory پاس شده و G01 محلی پاس است. این تعداد تعداد مراحل شماره‌دار/گروه‌های گیت است، نه تخمین زمان و نه وعده انتشار. B07-03P درگاه واقعی و export P1 مستقل و معوق و خارج شمارش هستند.


## ۷. آخرین جمع‌بندی شواهد محلی — ۱ ژانویه ۲۰۲۷

[گزارش دقیق و ماتریس جاری G01…09](B08-06c-LOCAL-FINAL-GATES.md): G01 محلی PASS، G05-R advisory صفر، CycloneDX source SBOM schema و چهار APK تاریخی static PASS بدون تأیید provenance؛ history guard، independent review و native SBOM باز. paced ۳۴۸۰ درخواست ۱۳۱٫۵s، backend ۸۲/۸۲ و wire ۱۷۷/۱۷۷، cold restore/WAL PASS؛ G06 عملیاتی و multi-hour باز. G02…07 همچنان OPEN؛ هیچ release/پایلوت یا اجرای B09 تأیید نشده است. G08 مستقل معوق. این آخرین ماتریس جای وضعیت جاری جدول‌های تاریخی بالاتر را می‌گیرد.


## ۸. پیگیری G06 و fixture طراحی (۱ ژانویه ۲۰۲۷)
[شواهد جدید](B08-06c-PITR-B09-FIXTURE-EVIDENCE.md)؛ ۸۲/۸۲ backend، ۱۷۷/۱۷۷ wire، encrypted base+WAL PITR محلی PASS همراه tamper test و named target. G06 operational/multi-hour باز؛ G02…07 باز. B09-01B فقط آماده‌سازی fixture cross-origin؛ نه native یا actual game integration.

**آخرین پیگیری G04:** [اجرای واقعی remote و اصلاح fixture آزمون نشست](B08-06c-G04-REMOTE-CI.md)؛ push/dispatch و regression/rehearsal remote PASS، history دو finding و overall FAIL، G04/G05 خروج باز. هیچ waiver و release.

**پیگیری G03/G05:** [اصلاح حریم خصوصی Android و شواهد provenance](B08-06c-G02-G03-G05-REVIEW-EVIDENCE.md)؛ source/Expo prebuild PASS، merged و device مستقل باز؛ history بدون waiver.

**به‌روزرسانی مالک:** DEV-01…08 و UX physical-device در B09-08 پس از توسعه بازی‌ها انجام می‌شوند، پیش از همه release/pilot gates؛ G03 باز و سایر گیت‌ها بدون تغییر. [B09-01B](B09-01B-CHILD-FIXTURE.md).
