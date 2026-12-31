# B08-06c — بازبینی گیت‌های انتشار، رفع اشکال نشست و آمادگی آزمون دستگاه

**وضعیت: بخش محلی اجرا و مستند شده؛ گیت خروج B08-06c باز است.** تایید مالک برای اجرای مرحله، ۳۱ دسامبر ۲۰۲۶. مبنا: B08-06b (`39e2929`) و الحاقیه رودمپ B09 (`b651158`). فقط synthetic؛ هیچ migration، API operation، policy، grant، PSP، استقرار، APK/IPA جدید یا داده واقعی اضافه نشده است. حفظ M033 و ۱۷۷ route. این بازبینی داخلی است، نه تایید بازبین مستقل. B09 هنوز فقط رودمپ است.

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
