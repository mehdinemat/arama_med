# Arama — نقطه شروع و تحویل کار به مدل بعدی

**آخرین پیگیری B09-01B (۱ ژانویه ۲۰۲۷):** [میزبان وب واقعی synthetic](B09-01B-ACTUAL-HOST.md) برای سه artifact pinned مستقل، binding/lifecycle/report validator، simulated pending→retry/ACK، quarantine و revoke؛ ۴۸/۴۸ Node unit/replay و launch schema محلی PASS؛ CI نهایی #53156686580: ۴۸/۴۸ Node و ۶/۶ actual browser PASS. CI جدا [B09 synthetic actual host](https://github.com/mehdinemat/arama_med/actions/workflows/b09-child-host-fixture.yml) برای browser واقعی و pin check؛ نتیجه PASS و evidence در سند جاری. بدون اتصال اپ تولید، API، DB، native یا داده بیمار. review مستقل مرتبط B08/B09 باز؛ B09-02 هنوز شروع نشده، دستگاه واقعی در B09-08.


**آخرین تصمیم و اجرا (B09-01B، ۱ ژانویه ۲۰۲۷):** مالک آزمون گوشی واقعی را به B09-08 پس از توسعه بازی‌ها موکول کرد؛ DEV-01…08 و پذیرش native بازی پیش از انتشار لازم، سایر گیت‌های امنیتی باز و بدون waiver. backend CI #53152968731 و merged Android سه اپ #53152974830 PASS. [B09-01B child fixture](B09-01B-CHILD-FIXTURE.md): سه موتور واقعی از repo مستقل game در خروجی‌های synthetic و جدا از نقش/دمو، push cffcd18؛ ۹/۹ طراحی، سه rebuild/hash/CSP/syntax و actual browser CI #53154613505 هر سه بازی PASS؛ ۳۸ پیام با schema/hash آراما بررسی شد. بدون API/DB/داده واقعی؛ B09-01B باز و B09-02 فقط بعد از بررسی/گیت‌های مستقل مرتبط. مسیر اجرایی و معیار خروج در [رودمپ](B09-GAME-BANK-INTEGRATION-ROADMAP.md).


**تاریخچه وضعیت تا ۳۰ دسامبر ۲۰۲۶ · B01–B05 تاییدشده؛ B06-01/02 و B06-03a/b/c تکمیل synthetic و push تاییدشده؛ B06-04a/b/c ظرفیت، درخواست/تغییر/حضور و encounter و مدیریت تقویم/کاتالوگ آزمون شده‌اند؛ SCH در حدود synthetic تحویل شد؛ B06-05a هسته CARE (M018) شامل هدف، بانک تمرین نسخه‌دار، برنامه/رخداد، outcome، پیشرفت و note/share اجرا شد. B06-05b هسته COM (M019) شامل گفت‌وگو، فایل آزمایشی، پیگیری، اعلان/یادآور و outbox آزمون شد. B06-06a FIN core (M020) تعرفه/quote/charge/ledger/refund/correction/cash close synthetic آزمون شد. B06-06b OPS core (M021) worker/lease/expiry/refresh و بازیابی محدود آزمون شد. B06-07 قرارداد اجرایی ۱۵۰ operation و typed client، ۷۰ تست backend/PG/browser و ۷ تست client پاس؛ browser E2E محلی تکمیل. مالک B07-01 را تایید کرد؛ IAM پنج کلاینت پیاده‌سازی شد؛ ۸ آزمون مستقل، ۷۱/۷۱ HTTP/PG/browser، ۳ smoke وب، Metro دو Android و Expo web build پاس؛ گیت device و launcher محلی/CI remote باز است. policy تولید باز. B07-02 با تایید مالک: پنل core SCH/CARE پنج کلاینت، M022 و ۱۵۳ operation؛ ۷۱/۷۱ PG/HTTP، ۱۱/۱۱ unit و ۳ smoke وب؛ شواهد و گیت‌های باقی‌مانده در سند B07-02. مالک D11 را تغییر داد و B07-03 را تایید کرد: checkout synthetic کلینیک/مطب مستقل + COM/FIN/OPS core، M023 و ۱۶۳ عملیات، ۷۲/۷۲ PG/HTTP/browser، ۱۳/۱۳ unit و ۳/۳ smoke؛ شواهد و محدودیت‌ها در سند B07-03.**

**آخرین پیگیری (B08-06c / G02/G03/G05، ۱ ژانویه ۲۰۲۷):** مالک ادامه را تایید کرد؛ [شواهد privacy و provenance](B08-06c-G02-G03-G05-REVIEW-EVIDENCE.md). کلینیک generated manifest قبلاً allowBackup=true و سه permission غیرضروری داشت؛ اصلاح و cleartext=false explicit برای سه app در `2ea8c8c` push شد؛ ۱۸/۱۸ clinic، ۴/۴ Python، Expo prebuild PASS؛ #53152081882 regression PASS، therapist merged PASS، بیمار guard پنج ABI اصلاح `3d8d01f` و retry Maven 429؛ کلینیک Codegen mismatch واقعی با scoped lock topology و تست جدید `6337687` اصلاح شد، نصب clean و ۱۹/۱۹ PASS، مجموعه ۱۰۷۰ name/version بدون تغییر. #53152974830 merged و #53152968731 regression جدید در جریان؛ نتیجه را از سند بخوانید. دو APK final و SHA256SUMS با published metadata نسخه بیمار 0.3.1 دقیقاً تطبیق؛ دو candidate قبلی static-reviewed و نه release فعلی؛ git bundle انتقالی `c211895` نیای main و verify/fsck اتصال PASS. مستقل review/signing/native SBOM/device و history guard هنوز باز؛ هیچ waiver/history rewrite یا release/platform runtime. هیچ D/API/DB یا B09 تغییر نکرد. قدم بعد: نتیجه CI و مرور مستقل و DEV-01…08، سپس گیت‌های مرتبط.

**پیگیری پیشین (B08-06c / G04 remote، ۱ ژانویه ۲۰۲۷):** مالک ادامه و اتصال GitHub را تأیید کرد؛ [شواهد واقعی CI](B08-06c-G04-REMOTE-CI.md). push قبلی `cf27044` تأیید شد؛ CI #53137886662 در navigation صفحه کمکی cross-tab روی 404 شکست خورد (PG Healthy، backend:test اجرا نشد). اصلاح محدود fixture و assert status/origin در `21b389c` fast-forward push؛ ۶۳/۶۳ IAM unit محلی PASS. CI #53149993744 روی اصلاح PASS: ۴/۴ Chromium، ۸۲/۸۲ PG، سه web؛ staging #53149819607 قدیمی همان 404 و history FAIL؛ #53150026787 جدید rehearsal PASS (۳ Android JS، ۳۴۸۰ burst، ۸۲/۸۲، encrypted PITR، ۵ HTTPS+PG و یک native loopback) و history FAIL؛ overall FAIL. history واقعی دو finding APK تاریخی (عدم اسکن محتوای binary، zero incomplete)؛ هیچ waiver/history rewrite. G02…07 باز، G04 دسترسی/push/dispatch انجام شد، G05 مستقل review، B09-01B runtime و B09-02 هنوز مجاز نیستند. هیچ D یا API تغییر نکرد. قدم بعد: review مستقل و تعیین تکلیف تاریخچه APK/provenance، گیت‌های device/policy و long soak با تأیید مالک.

**پیگیری پیشین (B09-01B / آماده‌سازی گیت‌ها، ۱ ژانویه ۲۰۲۷):** مالک ادامه را تأیید کرد؛ [شواهد جدید](B08-06c-PITR-B09-FIXTURE-EVIDENCE.md). گیت ورود مرتبط B08 همچنان باز و بدون waiver؛ فقط fixture بی‌داده و آزمون G06. PostgreSQL 17/Chromium ۸۲/۸۲، ۱۷۷/۱۷۷، ۳۴۸ درخواست ترکیبی، cold restore/crash/WAL و **AES-256-GCM base+WAL PITR واقعی محلی** (tamper reject، named target promotion، pre/post marker و fingerprint ۹۱ جدول/۲۰۶۱ سطر، ACL/no-op) پاس؛ operational KMS/offsite/RPO/RTO/long soak باز. Chromium loopback fixture ۲۰/۲۰ check (از جمله محدودیت same-origin صریح، ACK فقط mock در fixture؛ نه native/actual engine). remote همچنان `a996e6c` و بانک `00e5b72`، gh نه login، دستگاه/review مستقل unavailable. G02…07 باز، B09-01B child-only artifact/adapter و actual browser/native device/CI همچنان باز؛ **هیچ پیاده‌سازی ماژول یا B09-02 آغاز نشده**. قدم بعد با فراهم‌شدن گیت‌ها و تایید مالک؛ درگاه و export جدا. هیچ تصمیم D تغییر نکرد.

**پیگیری پیشین (B09-01A، ۱ ژانویه ۲۰۲۷):** مالک با «برو مرحله بعد» طراحی بی‌داده را به موازات گیت‌ها تأیید کرد. [معماری/قرارداد/انتشار B09-01](B09-01-DESIGN-CONTRACT-RELEASE.md)، source pin بانک `00e5b72` و آراما `15f8b66`؛ ls-remote actual بانک / آراما `00e5b72` / `a996e6c`. تصمیم پیشنهادی WebView asset بسته‌شده + iframe origin اختصاصی، backend authoritative، registry و CARE model/ACL/endpoint draft، launch/schedule/quota/secure bridge/offline/metrics/threat model/approval gates. ۵/۵ demo artifact دو build byte-identical با tracked؛ ۹/۹ offline design fixtures و upstream pure validate/summary PASS. نمونه‌های تاریخی بازی 1.0.0 و source 1.1.0؛ demo artifact قابل انتشار نیست. هیچ migration، API اجرایی، app code یا upstream تغییر نکرد. **B09-01A طراحی ثبت شد؛ B09-01B child-only artifact/PoC bridge و review/real device/CI قبل از خروج 01 باز؛ G02…07 B08 باز؛ شروع B09-02 مجاز نیست.** قدم بعد: تعیین تکلیف گیت‌های مرتبط B08 و تایید مالک/بازبین، سپس B09-01B. هفت مرحله B09-02…08 پس از خروج 01؛ PSP/export مستقل.

**پیگیری پیشین (B08-06c، ۱ ژانویه ۲۰۲۷):** مالک ادامه را تأیید کرد؛ [جمع‌بندی شواهد محلی و گیت‌های بیرونی](B08-06c-LOCAL-FINAL-GATES.md). اسکن قبلی رسمی npm صفر advisory؛ SBOM منبع CycloneDX ۱٫۵ شامل ۱۰۷۰ component، schema و exact check PASS (نه native/artifact SBOM). ۴/۴ APK تاریخی بررسی static/CRC/signature v2/v3 موفق؛ دو مسیر history guard باز، provenance/review مستقل لازم. ۵/۵ unit scanner، ۸۲/۸۲ backend، ۱۷۷/۱۷۷ wire، paced ۳۴۸۰ درخواست/۱۳۱٫۵s در هفت نقش، cold restore و immediate WAL PASS؛ نه soak چندساعته. G01 PASS محلی؛ G02…07 باز، G08 معوق مستقل، G09 ممنوع. مرحله B08-06c هنوز گیت خروج دارد، کار قابل اجرای این نوبت ثبت شد؛ B09-01 implementation شروع نشود. ۹ مرحله باقی‌مانده شامل B08-06c و هشت B09؛ درگاه/export جدا. کار بعد: شواهد بیرونی و تصمیم‌های مالک؛ طراحی بدون داده B09 فقط با تأیید صریح مالک به موازات گیت‌ها. هیچ سیاست یا دامنه امنیتی تغییر نکرد.

**پیگیری پیشین (G05-R / اسکن تازه، ۱ ژانویه ۲۰۲۷):** مالک صریحاً ارسال مجدد فقط نام/نسخه عمومی را تایید کرد. روی `630f9e8` و همان hash دو lockfile، [اسکن واقعی جدید npm bulk advisory، بخش ۲.۱](B08-06c-G05-R-DEPENDENCY-REMEDIATION.md) ۸۸۵ نام/۱۰۷۰ جفت، **۰ critical/high/moderate/low/info و exit=0** گزارش کرد؛ ۷۱ یافته سابق دیگر match ندارند. G05-R advisory PASS؛ G05 کلی برای SBOM/native و review مستقل patch/APK تاریخی/provenance باز. G01 محلی پاس؛ G02…07 هنوز گروه‌های باز، G08 مستقل/معوق، G09 انتشار ممنوع. هیچ وابستگی/کد/DB/API یا B09 در این پیگیری تغییر نکرد. کار بعد: تکمیل گیت‌های B08-06c، اول پیگیری G05 history/SBOM/provenance و شواهد مستقل/device/CI/soak/policy طبق تایید مالک. از B08-06c تا B09-08، ۹ مورد مرحله‌ای (یک مرحله جاری + هشت B09) باقی؛ PSP/export خارج شمارش، زمان‌بندی قطعی نیست.

**مرحله پیشین (G05-R در B08-06c، ۱ ژانویه ۲۰۲۷):** مالک اجرا را تایید کرد؛ [اصلاح کنترل‌شده وابستگی‌ها](B08-06c-G05-R-DEPENDENCY-REMEDIATION.md). ۱۰ بسته متأثر اصلاح شدند؛ Metro قدیمی درمانگر و tar/Expo CLI کلینیک patch دقیق و تست‌شده دارند؛ Metro کلینیک هماهنگ 0.83.8؛ RN/Expo core و M033/۱۷۷ route ثابت. همه ۷۱ advisory قبلی در lockfileهای جدید **صفر match** در recheck آفلاین (نه scan جدید). ۸۸۵ نام/۱۰۷۰ جفت؛ ۱۷/۱۷ کلینیک، ۵/۵ dependency، ۶۳/۶۳ IAM، ۷/۷ API client، ۸۲/۸۲ PG/Chromium و ۱۷۷/۱۷۷ wire، ۳ web/۳ Android JS و restore/WAL، ۴/۴ browser mock و پنج HTTPS+PG + یک native loopback fixture پاس. **G05 خروج باز:** اسکن تازه عمومی فقط با تایید صریح مالک برای این نوبت، به‌علاوه review مستقل patchها، APK history و SBOM/provenance. DEV/CI/long soak و سیاست‌ها همچنان باز. B09-01 شروع نشده، PSP مستقل معوق. کار بعد: تکمیل scan تازه در صورت تایید و گیت‌های بیرونی B08-06c؛ عدم ادعای release.

**پیگیری پیشین (B08-06c، ۱ ژانویه ۲۰۲۷):** مالک ادامه و ارسال محدود نام/نسخه عمومی npm را تأیید کرد؛ [شواهد جدید بخش ۵](B08-06c-RELEASE-READINESS.md). G01: دو اجرای ۸۲/۸۲ PG17.12 و Chromium واقعی بدون fail/skip، ۱۷۷/۱۷۷ wire، ۴/۴ browser mock، ۵ جریان HTTPS+PG و یک native HTTP fixture (نه device)، ۳۴۸۰ درخواست هر اجرا، cold restore M033/۹۱ جدول/۲۰۶۱ سطر و immediate shutdown/WAL recovery پاس. G05: audit عمومی ۸۸۳ بسته/۱۰۸۹ نسخه، ۷۱ advisory (۳۳ high، ۲۷ moderate، ۱۱ low، صفر critical)، گیت FAIL/باز؛ فهرست و مسیرهای parent در سند. مرور history APK/بازبین مستقل، DEV، CI و soak/policy باز. هیچ dependency upgrade یا B09، release یا داده واقعی انجام نشد. **کار محلی بعد G05-R در B08-06c: triage و رفع high با ارتقای سازگار RN/Expo/Metro و retest؛ شروع B09-01 هنوز مجاز نیست.** PSP معوق مستقل است.

**مرحله پیشین (B08-06c، ۳۱ دسامبر ۲۰۲۶؛ شواهد تاریخی):** مالک اجرا را تایید کرد؛ [آمادگی انتشار و گیت‌های باقی‌مانده](B08-06c-RELEASE-READINESS.md)؛ بخش محلی اجرا شد، خروج مرحله باز. hardening logout بین تب‌ها/پاسخ دیرهنگام و storage failure، مسیر debug USB گوشی Android و history guard؛ ۶۳/۶۳ IAM، ۷/۷ API client، ۱۴/۱۴ کلینیک، ۳۵/۳۸ unit backend (۳ skip PG)، ۲/۲ scanner tests؛ ۳ web و ۳ Android JS bundle موفق. history دو مسیر APK تاریخی (۴ blob، review مستقل باز)؛ PG17/Chromium/physical device/CI remote unavailable، هیچ گیت production بسته یا release نشده است. **تکمیل B08-06c کار بعدی است؛ B09-01 هنوز شروع نشود.**

**مرحله پیشین (B08-06b، ۳۱ دسامبر ۲۰۲۶):** مالک ادامه را تایید کرد؛ [گیت امنیت و staging](B08-06b-SECURITY-STAGING-GATE.md)، بدون migration یا API جدید؛ ۸۲/۸۲ backend، ۱۷۷/۱۷۷ wire، ممیزی ACL ۹۱ جدول/۲۰ RPC، ۳۴۸۰ درخواست ترکیبی، cold restore ۳۳ migration و launcher واقعی محلی پاس. CI دستی و چک‌لیست device/production، نه deployment. گیت‌های مستقل review/device/remote CI و P0، سیاست‌های واقعی و audit dependency باز؛ B07-03P و export P1 معوق. B08-06c پیشنهادی برای تایید دستگاه/CI و رفع blockerهای P0 پیش از release.

**مرحله پیشین (B08-06a4، ۳۱ دسامبر ۲۰۲۶):** تایید مالک؛ [تعهدهای قبلی بایگانی، تنظیمات و ارزیابی هدف](B08-06a4-ARCHIVED-OBLIGATIONS-SETTINGS.md)، M033، ۱۷۷/۱۷۷ wire، ۸۰/۸۰ backend و ۵۸/۵۸ IAM؛ cold restore ۳۳ migration پاس. انصراف دقیق P/G و رد staff، منع تایید/جابه‌جایی، صفحه‌بندی تاریخچه، account/workspace/site و ارزیابی هدف با journal/revision محدود. inventory P0/AT بازبینی شد؛ بسته‌شدن همه معیارها یا آمادگی تولید ادعا نمی‌شود. B08-06b پیشنهادی برای review مستقل امنیت، device/CI/staging/soak و بستن blockerهای P0؛ B07-03P و export P1 معوق.

**مرحله پیشین (B08-06a3، ۳۱ دسامبر ۲۰۲۶):** تایید مالک؛ [ثبت‌نام مستقل اپراتور، اختیار اعضا و سابقه بایگانی](B08-06a3-ONBOARDING-AUTHORITY-HISTORY.md)، M032، ۱۷۷/۱۷۷ wire، ۸۰/۸۰ backend، ۵۴/۵۴ IAM، browser چهار نقش + O واقعی محلی و cold restore پاس. اتصال PSP واقعی B07-03P معوق، بدون فعال‌سازی پرداخت واقعی. مرحله پیشنهادی بعد B08-06a4 برای باقی‌مانده P0/AT سپس B08-06b گیت production.

**مرحله پیشین (B08-06a2، ۳۱ دسامبر ۲۰۲۶):** مالک ادامه را تایید کرد؛ [چرخه بایگانی/بازگردانی و اطلاعات اداری پرونده](B08-06a2-RECORD-LIFECYCLE.md) تکمیل محلی synthetic، M031، ۱۷۴ operation، ۸۰/۸۰ backend و ۵۲/۵۲ IAM، browser چهار نقش و cold restore پاس. مبنا B08-06a1 روی main@709477a. B08-06a3 برای باقی‌مانده P0 و operator onboarding/authority/history پیشنهاد می‌شود؛ PSP/export و گیت production باز.

**مرحله پیشین (B08-06a1، push تاییدشده):** مالک ادامه را تایید کرد؛ [دعوت بیمار/همراه، بررسی مستقل، اعطا/لغو دسترسی](B08-06a1-PATIENT-ACCESS-WORKFLOW.md) تکمیل محلی synthetic؛ M030، ۱۷۲ operation، ۷۹/۷۹ backend، ۵۰/۵۰ IAM، browser چهار نقش و cold restore پاس. مبنا B08-05g روی main@9db0574 است. B08-06a هنوز کامل نیست؛ ادامه پیشنهادی B08-06a2 (archive/restore و triage چرخه پرونده/اختیار) پس از تایید مالک. PSP/export و گیت production باز.

**مرحله پیشین (B08-05g، push تاییدشده):** مالک ادامه را تایید کرد؛ [انتساب درمانگر، مرور تغییر سری، پیام+پیوست و inventory P0](B08-05g-PROVIDER-SERIES-COM.md)، M029، ۱۷۰ operation، ۷۹/۷۹ backend، ۱۷۰/۱۷۰ wire، ۶۹/۶۹ unit، ۴/۴ browser smoke، سه web build و دو Metro Android bundle، بازیابی سرد ۲۹ migration. PSP و export P1 فعال نشده‌اند. B08-06a پیشنهادی: رفع شکاف‌های اولویت‌دار P0 از inventory (identity/review/patient lifecycle/permissions)؛ سپس independent security/device/CI/staging/soak. هنوز آماده تولید نیست.

**مرحله پیشین (B08-05f local):** مالک ادامه را تایید کرد؛ [کاتالوگ، سری رزرو، اشتراک یادداشت و پیوست درمان](B08-05f-CATALOG-SERIES-SHARING.md)، M028 و سه GET محدود، ۱۶۸ operation، ۷۹/۷۹ backend، ۱۶۸/۱۶۸ wire، ۶۶/۶۶ unit، چهار نقش browser، سه web build و دو Metro Android bundle؛ سردبازیابی ۲۸ migration موفق. Export P1 طراحی گیت شد و فعال نشده؛ PSP واقعی معوق. B08-05g پیشنهادی: assignment، مرور reschedule سری، پیوست در ایجاد پیام و inventory P0؛ سپس B08-06. گیت device/CI/امنیت مستقل باز.

**مرحله پیشین (B08-05e local):** مالک ادامه را تأیید کرد؛ [استثنای تقویم، عضویت و فایل نمونه](B08-05e-CALENDAR-MEMBERSHIP-ASSETS.md)، M027 و review/recovery، ۱۶۵ operation بدون تغییر، ۷۹/۷۹ backend، ۱۶۵/۱۶۵ wire، ۶۱/۶۱ unit و ۴/۴ browser mock، سه web build و دو Metro Android bundle. Export P1 قرارداد اجرایی ندارد و معوق، PSP واقعی جدا. B08-05f پیشنهادی برای تصمیم export و باقی‌مانده مسیرهای UI؛ گیت device/CI/امنیت مستقل باز.

**مرحله پیشین (B08-05d local):** مالک ادامه را تایید کرد؛ [مدیریت شیفت، اعضا و برنامه درمانی](B08-05d-ADMIN-CARE.md). M026 recovery چهار command جدید پنل، مرور اثر شیفت و اعطا/لغو محدود، ویرایش و تمدید برنامه؛ ۱۶۵ operation بدون تغییر؛ ۷۹/۷۹ backend، ۱۶۵/۱۶۵ wire، ۵۷/۵۷ unit، چهار نقش browser smoke، سه web build و cold restore M026 پاس. synthetic، B07-03P معوق؛ نتایج و گیت‌های باز در سند مرحله. B08-05e پیشنهادی برای باقی‌مانده admin/exception/files/parity.

**مرحله پیشین (B08-05c local):** مالک ادامه را تایید کرد؛ [گردش رسید و اصلاح حضوری](B08-05c-FINANCE-RECEIPTS.md): M025 projection نوع و سقف‌های سرور، مرور refund/correction و recovery، رسیدهای صندوق خواندنی، هماهنگی token وب/RN. ۱۶۵ operation، ۷۹/۷۹ backend، ۱۶۵/۱۶۵ wire، ۳۳/۳۳ session، ۲۱/۲۱ API client/clinic، ۴/۴ launcher واقعی، ۳/۳ browser mock + ۳۲۰/۳۹۰px، هر سه web build و دو Metro bundle. synthetic؛ device و parity کامل، CI remote، PSP و انتشار واقعی باز. B08-05d پیشنهادی برای مسیرهای غیرمالی باقی‌مانده.

**مرحله پیشین (B08-05b local):** مالک ادامه را تایید کرد؛ [گردش‌های مرحله‌ای و تجربه محلی](B08-05b-GUIDED-WORKFLOWS.md): رزرو گام‌به‌گام از شعبه تا تایید سرور، درخواست زمان محلی بیمار، تمرین امروز بر اساس timezone برنامه، رسید ثبت‌شده و مرور بستن صندوق با revision. API/M024 بدون تغییر، ۲۹/۲۹ session، ۲۱/۲۱ API client/clinic، ۷۹/۷۹ backend، ۱۶۵/۱۶۵ wire، ۴/۴ launcher واقعی، دو Android bundle و Expo web export. صرفاً synthetic؛ device/parity کامل و درگاه واقعی باز. B08-05c پیشنهاد بعدی است.

**مرحله پیشین (B08-05 local/core):** مالک ادامه B08-05 را تایید کرد. [B08-05 مسیرهای اصلی و نگاشت صفحه‌ها](B08-05-CONNECTED-SCREENS.md): صفحه امروز با آمار واقعی مجاز، مسیرهای مستقل درخواست/تمرین/پیشرفت و حساب، پرونده از نوبت، فرم‌های وابسته به resource، جلوگیری از readهای بعدی snapshot پس از disconnect؛ ۱۶۵ operation بدون تغییر. ۷۹/۷۹ backend، ۱۶۵/۱۶۵ wire، ۲۵/۲۵ session، ۴/۴ browser launcher، ۳/۳ mock و Metro Android هر دو اپ پاس؛ گردش واقعی انتشار برنامه مطب مستقل → دریافت و گزارش بیمار خصوصی و جداسازی از کلینیک آزمون شد. UI اصلی demo هنوز جداست؛ parity ظاهری/فرم تکمیلی، device، CI remote، review مستقل و PSP باز. [B08-05b](B08-05b-GUIDED-WORKFLOWS.md) محلی؛ [B08-05c](B08-05c-FINANCE-RECEIPTS.md) محلی؛ B08-05d پیشنهادی پس از تایید مالک. هیچ release/pilot واقعی مجاز نیست.

**B08-04 local (مرحله پیشین):** مالک ادامه B08 را تایید کرد و درگاه واقعی B07-03P معوق است. [B08-04 بازیابی پایدار عملیات](B08-04-COMMAND-RECOVERY.md): M024 و ۱۶۵ operation، journal محدود روی پنج کلاینت، recovery صریح قبلی بدون ارسال مجدد payload، seal تراکنشی کلید ناموجود و مجوز scope/checkout، اتصال پایان برنامه و تعدیل هزینه در پنل synthetic؛ ۷۹/۷۹ backend، ۱۶۵/۱۶۵ wire، ۲۲/۲۲ session و ۴/۴ browser launcher، Metro Android bundle هر دو اپ native پاس. [B08-03](B08-03-LOCAL-SECURITY-OPERATIONS.md) پایش محلی. device، parity کامل صفحات اصلی demo، CI remote، review مستقل و سیاست تولید باز. مالک B08-05 را تایید کرد؛ هیچ release/pilot واقعی مجاز نیست.

این سند منبع جاری وضعیت پروژه است. مدل جدید با خواندن آن و لینک‌های زیر، بدون تاریخچه چت می‌تواند ادامه بدهد. مبنای تغییرات شاخه main همین مخزن است؛ قبل از تغییر، وضعیت واقعی Git و مسیرهای سورس را بررسی کنید. B06-01/02/03a/03b/03c در GitHub شاخه main تا `f9a02dc` تایید و همگام شدند. B06-04a در main@104ca9a تایید شد؛ B06-04b در main@81d3e26 تایید شد؛ B06-04c در main@8c611b5 تایید شد؛ B06-05a در main@313e10b تایید شد؛ B06-05b در main@984f52b تایید شد؛ B06-06a در commit محلی 8f4b4e1 اجرا شد؛ Push آن در زمان شروع B06-06b به دلیل نشست منقضی GitHub هنوز تایید نشده بود. B06-06b در main@d3baf7d اجرا شد و Push هر دو مرحله FIN/OPS در شروع B06-07 تایید شد؛ B06-07 بر همین مبنا اجرا شد. وضعیت remote را قبل از ادامه با `git status` و `git ls-remote` تطبیق دهید.

**الحاقیه رودمپ (۳۱ دسامبر ۲۰۲۶):** به درخواست مالک، [B09 بانک بازی‌های کاردرمانی](B09-GAME-BANK-INTEGRATION-ROADMAP.md) با ۸ مرحله (B09-01…08) ثبت شد؛ فقط بررسی و برنامه‌ریزی، بدون اجرای فاز. آغاز بعد از گیت B08-06c و تایید مالک، مستقل از PSP معوق. **کار اجرایی بعدی همچنان B08-06c (تکمیل گیت‌های بیرونی و review/history/SBOM پس از پاس scan تازه) است.**

## ۱. ترتیب مطالعه

| ترتیب | فایل | کاربرد |
|---|---|---|
| ۱ | [AGENTS.md](../../AGENTS.md) و [README ریشه](../../README.md) | قواعد همکاری و وضعیت مخزن |
| ۲ | [نقشه مراحل](README.md) و همین HANDOFF | وضعیت، گیت تایید و کار بعدی |
| ۳ | [B01 شناخت فرانت](B01-FRONTEND-DISCOVERY.md) | تحلیل تاریخی UI و شکاف‌های بک‌اند |
| ۴ | [B02 نیازمندی](B02-REQUIREMENTS.md)، [تصمیم محصول](B02-DECISIONS.md)، [پذیرش](B02-ACCEPTANCE.md) | ۵۵ نیازمندی، ۵۵ معیار پذیرش و ۱۶ تصمیم/موضوع محصول |
| ۵ | [B03 دامنه](B03-DOMAIN.md)، [مجوزها](B03-AUTHORIZATION.md)، [چرخه‌ها](B03-LIFECYCLES.md)، [نماهای کلاینت](B03-CLIENT-PROJECTIONS.md)، [ردیابی](B03-TRACEABILITY.md) | مدل منطقی، قواعد سازگاری، دسترسی، رفتار و ردگیری |
| ۶ | [B04 معماری](B04-ARCHITECTURE.md)، [ADR فناوری](B04-TECH-DECISIONS.md)، [تراکنش](B04-CONSISTENCY.md)، [امنیت و عملیات](B04-SECURITY-OPERATIONS.md) | مبنای فنی تاییدشده برای ادامه طراحی |
| ۷ | [B05 دیتابیس](B05-DATABASE.md)، [API](B05-API.md)، [مهاجرت](B05-MIGRATIONS.md)، [آزمون](B05-TEST-PLAN.md)، [قرارداد ماشین‌خوان](contracts/README.md) | DDL مرجع ۷۹ جدول، OpenAPI ۱۳۵ عملیات، نگاشت مجوز و معیار پذیرش؛ طرح تاییدشده برای اجرای B06 |
| ۸ | [B06-01 اسکلت و شواهد تست](B06-01-SCAFFOLD.md)، [راهنمای اجرا](../../services/backend/README.md) | سورس executable محلی API/worker و probe؛ ۲۵ تست پاس؛ هنوز domain routes ندارد |
| ۹ | [B06-02 مهاجرت و شواهد تست](B06-02-MIGRATIONS.md) | ۱۰ migration، ۷۹ جدول RLS، ۳۴ تست واقعی؛ access محدود و گیت‌های باقیمانده |
| ۱۰ | [B06-03a IAM/ORG/PAT](B06-03-IAM-ORG-PAT.md) | M011، ۲۷ route محدود، ۴۴ تست موفق؛ گزارش تاریخی |
| ۱۱ | [B06-03b onboarding/review/catalog](B06-03b-ONBOARDING-REVIEW-CATALOG.md) | M012–M013، ۸۳ FORCE RLS، ۵۰ تست؛ تاریخی |
| ۱۲ | [B06-03c IAM security/lifecycle](B06-03c-IAM-SECURITY-LIFECYCLE.md) | M014، ۵۵ پاس/۱ skip؛ تماس رمزنگاری و HTTPS cookie/CSRF آزمایشی، revoke و queue؛ browser E2E و D03 واقعی گیت باز |
| ۱۳ | [B06-04a Schedule core](B06-04a-SCHEDULE-CORE.md) | M015، ۵۶ پاس/۱ skip؛ ظرفیت سراسری، شیفت، سری ایجاد، preview، تایید/لغو تک، اثر revoke |
| ۱۴ | [B06-04b Schedule lifecycle](B06-04b-SCHEDULE-LIFECYCLE.md) | M016؛ ۶۰ پاس/۱ skip؛ P/G grant و درخواست، تغییر سری، حضور و encounter |
| ۱۵ | [B06-04c Schedule admin](B06-04c-SCHEDULE-ADMIN.md) | M017؛ ۶۲ پاس/۱ skip؛ impact/شیفت/exception/block/travel/catalog/grant/expiry؛ گیت‌های policy/worker باز |
| ۱۶ | [B06-05a CARE core](B06-05a-CARE-CORE.md) | M018؛ ۶۳ پاس/۰ fail/۱ skip؛ هسته goal/exercise/plan/outcome/progress/note/share synthetic؛ D07، template/media و parity باز |
| ۱۷ | [B06-05b COM core](B06-05b-COM-CORE.md) | M019؛ ۶۴ پاس/۰ fail/۱ skip؛ ۲۴ عملیات conversation/message/attachment/followup/reminder/notification و outbox؛ delivery/scan واقعی باز |
| ۱۸ | [B06-06a FIN core](B06-06a-FIN-CORE.md) | M020؛ ۶۵ پاس/۰ fail/۱ skip؛ تعرفه/quote/charge، دریافت/اصلاح/برگشت immutable، رسید/صندوق؛ D08–D11 واقعی باز |
| ۱۹ | [B06-06b OPS core](B06-06b-OPS-CORE.md) | M021؛ ۶۸ پاس/۰ fail/۱ skip؛ worker lease و expiry، notification/followup/finance-sync، operation lookup و refresh محدود؛ parity و policy واقعی باز | (تاریخی)
| ۲۰ | [B06-07 قرارداد و کلاینت](B06-07-CONTRACT-CLIENT.md) | ۱۵۰ عملیات executable؛ ۷۰/۷۰ تست backend/browser و ۷/۷ client؛ ۱۱ مسیر B05 expose نشده، ۲ جایگزین |
| ۲۱ | [B07-01 IAM مشترک](B07-01-IAM-CLIENTS.md) | سورس پنج کلاینت، راه‌اندازی آزمایشی، تست‌های اجراشده و گیت خروج باز |
| ۲۲ | [B07-02 نوبت‌دهی و درمان](B07-02-SCHEDULE-CARE-CLIENTS.md) | پنل synthetic پنج کلاینت، M022، scope و جریان‌های core؛ حدود و شواهد |
| ۲۳ | [B07-03 COM/FIN/OPS و checkout](B07-03-COM-FIN-OPS-CLIENTS.md) | تغییر تاییدشده D11، payment simulation دو مالک، M023، اتصال و گیت‌های واقعی |
| ۲۴ | [B08-01 validation/recovery](B08-01-LOCAL-VALIDATION-RECOVERY.md) | race/HTTP burst/cold restore، شواهد و مراحل پیشنهادی بعد |
| ۲۵ | [B08-02 client resilience/launcher](B08-02-CLIENT-RESILIENCE-FIXTURE.md) | پنج کلاینت، offline/online، launcher و تست واقعی محلی، گیت‌های باقی‌مانده |
| ۲۶ | [B08-03 local security/operations](B08-03-LOCAL-SECURITY-OPERATIONS.md) | admission، پایش aggregate، load محدود، recovery و runbook؛ موانع release |
| ۲۷ | [B08-04 command recovery](B08-04-COMMAND-RECOVERY.md) | M024، journal و seal، شواهد مرورگر و محدودیت screen parity |
| ۲۸ | [B08-05 connected screens](B08-05-CONNECTED-SCREENS.md) | نگاشت خانواده صفحه‌های پنج کلاینت، آمار سرور، مسیر پرونده و آزمون مشترک |
| ۲۹ | [B08-05b guided workflows](B08-05b-GUIDED-WORKFLOWS.md) | رزرو مرحله‌ای، زمان محلی، تمرین امروز، مرور صندوق |
| ۳۰ | [B08-05c finance receipts](B08-05c-FINANCE-RECEIPTS.md) | M025 نوع و سقف رسید، مرور اصلاح و بازپرداخت، دفتر صندوق |
| ۳۱ | [B08-05d admin/care](B08-05d-ADMIN-CARE.md) | شیفت، تفویض محدود، ویرایش و تمدید درمان؛ M026 |
| ۳۲ | [B08-05e calendar/membership/assets](B08-05e-CALENDAR-MEMBERSHIP-ASSETS.md) | استثنا، block، دعوت/revoke و فایل fixture؛ M027 |
| ۳۳ | [B08-05f catalog/series/sharing](B08-05f-CATALOG-SERIES-SHARING.md) | کاتالوگ، پروفایل، سری، گزیده و پیوست درمان؛ M028؛ export P1 طراحی/معوق |
| ۳۴ | [B08-05g provider/series/COM](B08-05g-PROVIDER-SERIES-COM.md) | انتساب کاتالوگ، preview سری، پیام+فایل نمونه، inventory P0 و گیت بعدی؛ M029 |
| ۳۵ | [B08-06a1 patient access](B08-06a1-PATIENT-ACCESS-WORKFLOW.md) | دعوت، review مستقل، grant/revoke، recovery و triage P0؛ M030 |
| ۳۶ | [B08-06a2 record lifecycle](B08-06a2-RECORD-LIFECYCLE.md) | archive/restore، اثر تعهدها، اختیار تمام شعب، فرم اداری؛ M031 |
| ۳۷ | [B08-06a3 onboarding/authority/history](B08-06a3-ONBOARDING-AUTHORITY-HISTORY.md) | O مستقل، اختیار تفویض، P/G archived؛ M032 |
| ۳۸ | [B08-06a4 archived obligations/settings](B08-06a4-ARCHIVED-OBLIGATIONS-SETTINGS.md) | M033، انصراف/رد درخواست قبلی، تنظیمات، ارزیابی هدف، triage P0 |
| ۳۹ | [B08-06b security/staging gate](B08-06b-SECURITY-STAGING-GATE.md) | ACL, ماتریس نقش، load, restore و CI دستی؛ گیت‌های دستگاه و production باز |
| ۴۰ | [B08-06c آمادگی انتشار](B08-06c-RELEASE-READINESS.md) | رفع اشکال نشست، اتصال USB debug، history review و شواهد محلی؛ گیت خروج باز |
| ۴۱ | [B09 بانک بازی‌های کاردرمانی](B09-GAME-BANK-INTEGRATION-ROADMAP.md) | بررسی دو مخزن، ۸ مرحله آینده، قرارداد/گیت/پذیرش GAT؛ فقط برنامه‌ریزی |

در صورت نیاز به جزئیات تجربه کاربری، از مستندات لینک‌شده در README ریشه و [قرارداد قدیمی پیشنهادی API](../API_SPEC.md) و سورس واقعی استفاده کنید. در تعارض، نیازمندی/تصمیم تاییدشده و طراحی جدید مقدم بر mock یا پیشنهاد تاریخی است. هر تعارض حل‌نشده را ثبت کنید؛ حدس را به تصمیم تاییدشده تبدیل نکنید.

## ۲. محصولات و کد فعلی

| محصول | سورس |
|---|---|
| بیمار و همراه موبایل | apps/patient-mobile |
| کاردرمانگر موبایل | apps/therapist-mobile |
| کلینیک موبایل | apps/clinic |
| بیمار وب | apps/patient |
| درمانگر وب | apps/therapist |

مدل و خدمات فعلی در packages/types و packages/services هستند؛ نمونه داده و storage محلی منبع حقیقت سرور نیستند. کلینیک Expo با npm مستقل و خارج از pnpm workspace است. اسکلت بک‌اند در services/backend ایجاد شده، API/worker محلی و health قابل اجرا هستند. اتصال آزمایشی IAM و core SCH/CARE در B07-01/02 اضافه شد؛ demo مستقل است؛ schema محلی و migration اجرایی موجود است، و IAM/ORG/PAT محلی با OTP/دعوت آزمایشی، onboarding/review fixture، مطب/پرونده و کاتالوگ خدمت فعال است؛ پردازش بالینی واقعی وجود ندارد. امنیت تماس fixture/HTTPS و لغو عضویت در B06-03c محلی اضافه شده است؛ B06-04a هسته نوبت‌دهی مشترک و B06-04b گردش درخواست/تغییر و حضور و encounter را با داده مصنوعی فعال کردند؛ B06-04c مدیریت ظرفیت، کاتالوگ، grants و expiry محدود را اضافه کرد. B06-05a برنامه درمان، نسخه تمرین و گزارش و یادداشت/share را synthetic اضافه کرد. B06-05b ارتباطات دونفره، پیوست fixture خصوصی، پیگیری، اعلان درون‌اپ، یادآور وابسته به منبع و outbox را اضافه کرد؛ B06-06a تعرفه/quote، charge snapshot، ledger و روز صندوق آزمایشی را با scope و policy صریح اضافه کرد؛ B06-06b job-worker با credential opt-in جدا، lease/retry، expiry، delivery درون‌اپ و follow-up و refresh/recovery محدود را آزمود؛ بدون credential Worker فقط probe است.

## ۳. تاریخچه و تاییدها

| مرحله | وضعیت و مرجع |
|---|---|
| B01 | تحلیل اولیه در main@6895e9d؛ گزارش تاریخی اکنون در همین مخزن |
| اضافه کردن کلینیک | 54ee339؛ apps/clinic؛ ۱۴/۱۴ آزمون محلی کلینیک در بررسی قبلی موفق، نه تست بک‌اند |
| B02 | 0b24272؛ مالک پیش‌فرض‌های پیشنهادی را برای ادامه طراحی تایید کرد؛ جزئیات باز همچنان باز |
| B03 | feca3b0؛ مالک پس از سوال مطب مستقل ادامه به B04 را تایید کرد |
| B04 | 40e533d؛ مالک پس از تحویل معماری گفت «بریم مرحله بعد»، تایید استفاده به عنوان مبنای طراحی B05 (نه تولید واقعی) |
| B05 | 9d285bb؛ طراحی و بررسی ایستا تکمیل؛ مالک ورود به B06-01 را تایید کرد |
| B06-01 | اسکلت اجرایی، lockfile، API/worker، mock و infra محلی؛ typecheck و ۲۵ تست با PG17.9 موفق؛ [شواهد](B06-01-SCAFFOLD.md)؛ هنوز migration اجرا نشده |
| B06-02 | مالک ادامه را تایید کرد؛ migration/79 RLS tables و guardهای اولیه، ۳۴/۳۴ تست PG17.9؛ [شواهد](B06-02-MIGRATIONS.md) |
| B06-03 | مالک ادامه را تایید کرد؛ هسته IAM/ORG/PAT اجرایی، ۴۴ تست PG17.9؛ [شواهد و باقی‌مانده](B06-03-IAM-ORG-PAT.md) |
| B06-03b | مالک ادامه را تایید کرد؛ onboarding/reviewer/team/catalog synthetic, M012–M013، ۵۰ تست؛ [شواهد](B06-03b-ONBOARDING-REVIEW-CATALOG.md) |
| B06-03c | مالک ادامه را تایید کرد؛ M014 و IAM local encryption/TLS/lifecycle؛ [شواهد](B06-03c-IAM-SECURITY-LIFECYCLE.md)؛ ۵۵ پاس/۱ skip browser |
| B06-04a | مالک ادامه را تایید کرد؛ هسته نوبت‌دهی، M015، ۵۶ پاس/۱ skip؛ [شواهد](B06-04a-SCHEDULE-CORE.md) |
| B06-04b | مالک ادامه را تایید کرد؛ M016، ۶۰ پاس/۱ skip؛ [شواهد و حدود](B06-04b-SCHEDULE-LIFECYCLE.md) |
| B06-04c | مالک ادامه را تایید کرد؛ M017، ۶۲ پاس/۱ skip؛ [شواهد و حدود](B06-04c-SCHEDULE-ADMIN.md) |
| B06-05a | تایید شروع مرحله توسط مالک؛ M018، ۶۳ پاس/۰ fail/۱ skip (Chromium)؛ [شواهد و حدود](B06-05a-CARE-CORE.md)؛ CARE core synthetic |
| B06-05b | مالک ادامه را تایید کرد؛ M019، ۶۴ پاس/۰ fail/۱ skip؛ [شواهد و حدود](B06-05b-COM-CORE.md) |
| B06-06a | مالک ادامه را تایید کرد؛ M020، ۶۵ پاس/۰ fail/۱ skip؛ [شواهد و حدود](B06-06a-FIN-CORE.md) |
| B06-06b | مالک ادامه را تایید کرد؛ M021، ۶۸ پاس/۰ fail/۱ skip؛ [شواهد و حدود](B06-06b-OPS-CORE.md) |
| B06-07 | مالک ادامه را تایید کرد؛ ۱۵۰ operation، generated typed client، Redocly lint، ۷۰ پاس/۰ fail/۰ skip و ۷ پاس client؛ [شواهد](B06-07-CONTRACT-CLIENT.md) |
| B07-01 | مالک شروع را تایید کرد؛ IAM پنج کلاینت؛ ۸/۸ unit، ۷۱/۷۱ PG/browser و ۳ smoke وب؛ tsc/Metro دو Android و Expo web build پاس؛ گیت device/launcher/CI remote هنوز باز؛ [شواهد](B07-01-IAM-CLIENTS.md) |
| B07-02 | مالک شروع را تایید کرد؛ core SCH/CARE متصل synthetic؛ [شواهد و حدود](B07-02-SCHEDULE-CARE-CLIENTS.md) |
| B07-03 | مالک تایید کرد؛ [checkout و اتصال COM/FIN/OPS](B07-03-COM-FIN-OPS-CLIENTS.md) core synthetic؛ provider/device/CI و policy واقعی باز |
| B08-01 | مالک اجرای local را تایید کرد؛ PSP واقعی تعویق؛ [۷۳/۷۳ regression و بازیابی واقعی synthetic](B08-01-LOCAL-VALIDATION-RECOVERY.md)؛ انتشار هنوز ممنوع |
| B08-02 | تایید مالک؛ [client resilience/launcher](B08-02-CLIENT-RESILIENCE-FIXTURE.md) local تکمیل؛ device، parity کامل صفحات و CI remote باز |
| B08-03 | مالک ادامه را تایید کرد؛ [امنیت/عملیات محلی](B08-03-LOCAL-SECURITY-OPERATIONS.md)، ۷۹/۷۹ و ۲۴۰ read و cold restore پاس؛ audit/soak/monitoring تولید باز |
| B08-04 | مالک ادامه را تایید کرد؛ [بازیابی پایدار](B08-04-COMMAND-RECOVERY.md) در حدود پنل synthetic، M024، ۱۶۵ عملیات؛ parity کامل صفحات و device باز |
| B08-05 | مالک ادامه را تایید کرد؛ [مسیرهای اصلی](B08-05-CONNECTED-SCREENS.md) core متصل و inventory؛ ۱۶۵ عملیات بدون تغییر، UI اصلی باز (ادامه در B08-05b/c) |
| B08-05b | مالک تایید کرد؛ [گردش‌های مرحله‌ای](B08-05b-GUIDED-WORKFLOWS.md)، مرور رزرو/صندوق و تمرین امروز در پنل synthetic |
| B08-05c | مالک تایید کرد؛ [گردش رسید حضوری](B08-05c-FINANCE-RECEIPTS.md)، M025 و مرور عملیات مالی local؛ بهبود ظاهر پنل، device باز |
| B08-05d | مالک تایید کرد؛ [شیفت، اعضا و ویرایش/تمدید برنامه](B08-05d-ADMIN-CARE.md)، M026، local synthetic |
| B08-05e | مالک تایید کرد؛ [تقویم، عضویت و فایل نمونه](B08-05e-CALENDAR-MEMBERSHIP-ASSETS.md)، M027 local؛ export P1 معوق |
| B08-05f | تایید مالک؛ [کاتالوگ، سری، اشتراک و فایل](B08-05f-CATALOG-SERIES-SHARING.md) M028؛ ۱۶۸ wire و ۷۹/۷۹ backend |
| B08-05g | تایید مالک؛ [انتساب، سری، پیام+پیوست و inventory P0](B08-05g-PROVIDER-SERIES-COM.md)، M029، ۱۷۰ wire و ۷۹/۷۹ backend |
| B08-06a1 | تایید مالک؛ [دعوت و بررسی مستقل دسترسی بیمار/همراه](B08-06a1-PATIENT-ACCESS-WORKFLOW.md)، M030، ۱۷۲ wire، ۷۹/۷۹ backend؛ synthetic |
| B08-06a2 | تایید مالک؛ [چرخه پرونده و فرم اداری](B08-06a2-RECORD-LIFECYCLE.md)، M031، ۱۷۴ wire، ۸۰/۸۰ backend؛ synthetic |
| B08-06a3 | تایید مالک؛ [operator onboarding، authority و تاریخچه archived](B08-06a3-ONBOARDING-AUTHORITY-HISTORY.md)، M032، ۱۷۷ operation؛ synthetic |
| B08-06a4 | تایید مالک؛ [تعهدهای archived و تنظیمات](B08-06a4-ARCHIVED-OBLIGATIONS-SETTINGS.md)، M033؛ بازبینی P0؛ export P1/PSP مستقل |
| B08-06b | تایید مالک؛ [گیت امنیت و staging](B08-06b-SECURITY-STAGING-GATE.md)، بخش local synthetic؛ device/CI/independent review و release باز |
| B08-06c | تایید مالک؛ [بخش محلی آمادگی انتشار](B08-06c-RELEASE-READINESS.md)؛ ۶۳/۶۳ IAM، ۳۵/۳۸ backend unit؛ گیت خروج device/CI/review/history/SBOM پس از پاس scan تازه G05-R هنوز باز |
| B09-01…08 | [فاز جدید بانک بازی‌ها](B09-GAME-BANK-INTEGRATION-ROADMAP.md)؛ رودمپ ثبت شد؛ پس از گیت B08-06c و تایید مالک؛ هیچ مرحله اجرا نشده |

## ۴. تصمیم‌های ضروری برای حفظ

- یک بک‌اند و منبع حقیقت مشترک برای سه نقش و نسخه‌های وب؛ دید هر کلاینت متفاوت است، نه سه دیتابیس جدا.
- کاردرمانگر مستقل workspace شخصی دارد: می‌تواند مراجع شخصی بدون کلینیک تعریف کند، پرونده درمانی ایجاد کند، وقت خصوصی و برنامه/پیگیری داشته باشد؛ کلینیک فقط الگوی آزاد/اشغال مجاز (بدون نام، تشخیص و جزییات) را می‌بیند. مالکیت پرونده و رابطه فعال تعیین‌کننده دسترسی‌اند. checkout مستقل P self طبق تصمیم متاخر D11/B07-03 در P0 synthetic است؛ تسویه گسترده و PSP واقعی همچنان معوق.
- پرونده اداری، پرونده بالینی، هویت و روابط مجاز جدا؛ همراه فقط رابطه معتبر و حداقل دسترسی لازم دارد. عضویت شعبه به تنهایی مجوز مطالعه بالینی نیست.
- تقویم ظرفیت یک درمانگر میان تمام workspaceها را امن و تراکنشی کنترل می‌کند؛ تغییر درخواست نوبت با تغییر قطعی نوبت یکسان نیست.
- نسخه تجویز منتشرشده، نتیجه ثبت‌شده، اصلاح قابل ردیابی و تاریخچه حسابرسی؛ نتیجه ناموجود معادل انجام‌نشده نیست.
- مالی کلینیک در P0 دفتر عملیاتی قابل حسابرسی، دریافت/بازپرداخت و صندوق است؛ نه پردازش بانکی واقعی. سیاست‌های قیمت/مالیات/درصد و اصلاح هنوز به تایید دقیق نیاز دارند.
- مبنای معماری B04: modular monolith TypeScript/NestJS/Fastify، PostgreSQL 17 و Kysely/pg، REST /v1 و OpenAPI، worker و outbox در DB، storage خصوصی و authorization server-side + RLS. Redis/Kafka/Kubernetes/microservices اولیه جزء طرح نیستند. این انتخاب با تایید ادامه مرحله مبنای طراحی B05 است؛ نسخه دقیق dependencies، policy gates و runtime tests در B06.

## ۵. کار بعدی: تکمیل گیت خروج B08-06c؛ B07-03P و export P1 معوق

**گیت ورود:** B05 برای ورود به B06 تایید شد؛ B06-01 و B06-02 تحویل داده شده و مالک شروع B06-03 را تایید کرد؛ هسته و گردش‌های محدود B06-03a/b/c آزمون شده‌اند؛ رمز تماس synthetic و web HTTPS/CSRF سمت سرور و revoke آزمون شده؛ D03 واقعی و امنیت تولید گیت بازند؛ browser E2E پایه در B06-07 پاس شد. مالک شروع B06-04 را تایید کرد؛ B06-04a هسته نوبت‌دهی synthetic تحویل شد. مالک ادامه B06-04b را تایید کرد؛ بخش چرخه نوبت و encounter تحویل شد. مالک B06-04c را هم تایید کرد؛ مدیریت تقویم/کاتالوگ، تفویض SCH و expiry در M017 آزمون شده‌اند. D04 واقعی بسته است؛ expiry خودکار synthetic در M021 تکمیل شد. مالک شروع B06-05 را تایید کرد و بخش CARE core در [B06-05a](B06-05a-CARE-CORE.md) اجرا شد؛ مالک ادامه COM را تایید کرد و [B06-05b](B06-05b-COM-CORE.md) هسته COM را در M019 آزمود؛ مالک ادامه FIN را تایید کرد و [B06-06a](B06-06a-FIN-CORE.md) در M020 اجرا و آزمون شد؛ مالک ادامه OPS را تایید کرد و [B06-06b](B06-06b-OPS-CORE.md) در M021 اجرا و آزمون شد؛ مالک ادامه B06-07 را تایید کرد؛ قرارداد executable و typed client تکمیل شد. browser E2E synthetic در B06-07 پاس شد. بازیابی همه commandها، audit/read/support policy و routeهای غیرفعال B05 باز. D08–D11 فقط fixture policy، نه تولید. D07 conservative synthetic، window واقعی باز است؛ D12/D14/D15 و delivery/storage/scan تولید بازند. B05 شامل چهار سند، DDL مرجع، OpenAPI JSON، نگاشت ۷۲ مفهوم دامنه به ۷۹ جدول، ۸۳ action، ۵۵ معیار پذیرش و ۵۸۱ حالت پایه نقش است. تست ایستا ۹ مثال DTO پاس شد؛ این نتیجه جای اجرای SQL، full OpenAPI lint، unit/integration/security یا race tests نیست. فایل [contracts/README](contracts/README.md) دستور اعتبارسنجی را دارد. تمام test matrixها planned هستند.

خروجی‌های B06 و B07-01 به ترتیب وابستگی و commitهای کوچک:

- [x] B06-01 اسکلت services/backend با Node.js 24 LTS + NestJS/Fastify/TypeScript، Kysely/pg، پن workspace (clinic مستقل)، API/worker و config امن؛ نسخه‌های dependency سازگار و pin، .env.sample بدون secret، اجرای dev و Docker Compose PostgreSQL 17/storage/provider mocks.
- [x] B06-02 migrationهای اجرایی از schema.sql؛ اجرای واقعی روی disposable PG17.9، نقش‌های جدا، ۷۹ جدول FORCE RLS، policy خواندن محدود سازمان، guard/immutable triggers و CI migration test. مجوزهای دامنه به use caseهای B06-03–06 موکول؛ بدون runtime access حساس. [شواهد و حدود](B06-02-MIGRATIONS.md).
- [x] B06-03a هسته IAM/ORG/PAT: OTP fixture، rotation/revoke/context، workspace مطب مستقل، membership/site/record، invite pending، access grant fixture خواندن/لغو، private case و clinic pending case؛ ۴۴ آزمون واقعی، [شواهد](B06-03-IAM-ORG-PAT.md).
- [x] B06-03b گردش synthetic onboarding مرکز/درمانگر، دعوت عضویت R/T، reviewer/evidence fixture، grant و authority revoke، profile/service و care team assign/revoke محدود؛ [شواهد و حدود](B06-03b-ONBOARDING-REVIEW-CATALOG.md).
- [x] B06-03c contact encryption synthetic، web TLS cookie/CSRF، revoke کل عضویت R/T و دعوت pending، queue reviewer؛ ۵۵ پاس/۱ skip مرورگر؛ [شواهد و حدود](B06-03c-IAM-SECURITY-LIFECYCLE.md). Browser E2E قبل از B07 در B06-07 پاس شد؛ D03 و سیاست تولید جداگانه بسته شوند.
- [x] B06-04a SCH core: guard+occupancy GiST، travel fixture، shift/exception/block، preview، سری ایجاد اتمیک، تایید/لغو تک، اثر revoke و race؛ [شواهد/حدود](B06-04a-SCHEDULE-CORE.md).
- [x] B06-04b SCH lifecycle: request P/G و queue/decide، reschedule/cancel one/later/all، attendance/encounter atomic؛ M016 و ۶۰ پاس/۱ skip؛ [شواهد/حدود](B06-04b-SCHEDULE-LIFECYCLE.md).
- [x] B06-04c SCH administration: shift preview و travel policy impact، exception/block edit، تغییر duration/activation و provider revoke/reassign و grants، expiry با sweep مجاز و lazy replacement، آزمون رقابت/مجوز؛ [شواهد/حدود](B06-04c-SCHEDULE-ADMIN.md). گیت D04 و worker دوره‌ای باز.
- [x] B06-05a CARE core: exercise/goal، plan version + materialized occurrences + outcome event، progress و clinical notes/share؛ [مسیرها/حدود/شواهد](B06-05a-CARE-CORE.md). ۶۳ پاس/۰ fail/۱ browser skip روی PG17.12؛ D07 و template/copy، approval catalog عمومی، رسانه و full contract parity باز.
- [x] B06-05b COM core: پیام/receipt/پیگیری، پیوست exact fixture/quarantine، یادآور و اعلان درون‌اپ، outbox transactional؛ [شواهد](B06-05b-COM-CORE.md)؛ ۶۴ پاس/۰ fail/۱ browser skip روی PG17.12. worker lease/dispatch، task خودکار، scan/storage واقعی و full parity باز.
- [x] B06-06a FIN core: quote/charge/receipt/refund/correction/closure، idempotency/ledger/day locks، audit/outbox؛ [شواهد](B06-06a-FIN-CORE.md)، ۶۵ پاس/۰ fail/۱ skip؛ synthetic fixture policy صریح، D08–D11 واقعی و assessment قدیمی باز.
- [x] B06-06b OPS core: worker lease و bounded automatic booking-request expiry، operation status/sync محدود؛ consumerهای notification-v1، followup-v1 و finance-sync-v1، revalidation reminder/source/preference/grant + dedupe؛ delivery synthetic فقط. [شواهد](B06-06b-OPS-CORE.md)؛ ۶۸ پاس/۰ fail/۱ skip؛ audit/read/support و پوشش کامل recovery باز.
- [x] B06-07 OpenAPI lint، generated typed client packages/api-contracts/api-client، DTO runtime validation و parity executable ۱۵۰/۱۵۰؛ ۷۰/۷۰ backend/browser و ۷/۷ client؛ [شواهد و حدود](B06-07-CONTRACT-CLIENT.md).
- [x] به‌روزرسانی مستندات، ADR T20، traceable test evidence و handoff.
- [x] تایید مالک و پیاده‌سازی B07-01؛ shared IAM/context/session برای پنج کلاینت، حفظ demo و Expo npm مستقل؛ [شواهد](B07-01-IAM-CLIENTS.md).
- [ ] تکمیل گیت دستی B07-01: دستگاه/Expo native و launcher dev، بررسی CI remote؛ این گیت همچنان باز است؛ مالک اجرای محلی B07-02 را تایید کرد.
- [x] B07-02: اتصال core SCH/CARE در پنل synthetic، M022 و ۱۵۳ عملیات؛ [شواهد و حدود](B07-02-SCHEDULE-CARE-CLIENTS.md).
- [x] مالک B07-03 و تغییر D11 (پرداخت بیمار به کلینیک/مطب مستقل) را تایید کرد؛ [checkout و COM/FIN/OPS](B07-03-COM-FIN-OPS-CLIENTS.md) synthetic، M023 و ۱۶۳ route.
- [ ] B07-03P: PSP/بازار/merchant settlement و سیاست unpaid/guardian (تعویق صریح به درخواست مالک تا آمادگی درگاه)؛ شبیه‌ساز را به تولید نبرید.
- [x] مالک B08-01 محلی بدون درگاه واقعی را تایید کرد؛ regression/race/burst و cold restore synthetic انجام شد ([شواهد](B08-01-LOCAL-VALIDATION-RECOVERY.md)).
- [x] مالک B08-02 را تایید کرد: navigation نمای متصل، offline/online و launcher جدا، smoke واقعی (شواهد [B08-02](B08-02-CLIENT-RESILIENCE-FIXTURE.md)).
- [ ] گیت دستی B08-02: اتصال کامل صفحات demo به server، native/Expo روی device و CI remote/sync Git؛ باقی است. recovery commandهای پنل در B08-04 محلی تکمیل شده؛ موارد revoke، storage wipe و cross-device باز.
- [x] B08-03 local: بازبینی داخلی، admission و telemetry API/worker، ۲۴۰ read و regression ۷۹/۷۹ و cold recovery synthetic؛ [شواهد و runbook](B08-03-LOCAL-SECURITY-OPERATIONS.md).
- [ ] گیت B08-03: امنیت مستقل، long soak و load staging، backup تولید/PITR و monitoring deployed و سیاست عملیات در محیط مجاز؛ پایلوت واقعی فقط پس از closure گیت‌ها و تایید صریح.
- [x] B08-04 local: journal پایدار commandهای متصل، recovery/seal M024، پایان برنامه و فرم تعدیل هزینه synthetic؛ شواهد در [سند B08-04](B08-04-COMMAND-RECOVERY.md).
- [x] B08-05 local/core: مالک تایید کرد، inventory و مسیرهای متصل نقش‌محور + شواهد گردش مشترک در [سند B08-05](B08-05-CONNECTED-SCREENS.md).
- [x] B08-05b local: [فرم‌های مرحله‌ای اصلی](B08-05b-GUIDED-WORKFLOWS.md) پس از تایید مالک.
- [x] B08-05c local: [رسید و اصلاح حضوری](B08-05c-FINANCE-RECEIPTS.md)، M025 و بهبود ظاهر پنل متصل.
- [x] B08-05d local: [شیفت، اعضا و برنامه درمانی](B08-05d-ADMIN-CARE.md)، M026 و review/recovery.
- [x] B08-05e local: [تقویم، عضویت، فایل نمونه](B08-05e-CALENDAR-MEMBERSHIP-ASSETS.md)، M027، export P1 معوق.
- [x] B08-05f local: [کاتالوگ، سری، اشتراک یادداشت و پیوست](B08-05f-CATALOG-SERIES-SHARING.md)، M028؛ export P1 طراحی و معوق.
- [x] B08-05g local: [انتساب، تغییر سری، پیوست در ایجاد پیام و inventory P0](B08-05g-PROVIDER-SERIES-COM.md)، M029.
- [x] B08-06a1 local: [دعوت/بررسی مستقل و مدیریت scope رابطه بیمار/همراه](B08-06a1-PATIENT-ACCESS-WORKFLOW.md)؛ M030، بدون تغییر policy مصوب.
- [x] B08-06a2 local: [بایگانی/بازگردانی، preview تعهدها، gate فعال، فرم تاریخ تولد/سن/تماس fixture و اختیار مجزا](B08-06a2-RECORD-LIFECYCLE.md)، M031 و ۱۷۴ operation؛ آزمون AT-08 جزئی synthetic.
- [x] B08-06a3: [operator مستقل، وضعیت درخواست متقاضی، authority عضو، history فقط‌خواندنی archived](B08-06a3-ONBOARDING-AUTHORITY-HISTORY.md).
- [x] B08-06a4: [تعهدهای قبلی archived، تنظیمات و ارزیابی هدف](B08-06a4-ARCHIVED-OBLIGATIONS-SETTINGS.md)، triage P0/AT؛ شواهد synthetic و شکاف‌های باقی‌مانده مشخص‌اند.
- [x] B08-06b بخش محلی: [ممیزی ACL، ماتریس هفت نقش، mixed-load، restore و CI دستی](B08-06b-SECURITY-STAGING-GATE.md)؛ نه تایید مستقل یا release.
- [x] B08-06c بخش محلی: [گزارش](B08-06c-RELEASE-READINESS.md)؛ اصلاح race/logout، fixture گوشی USB debug، تاریخچه Git و regression/unit/build، بدون migration.
- [ ] B08-06c گیت خروج: [پوش و dispatch CI remote انجام شد](B08-06c-G04-REMOTE-CI.md)؛ regression و rehearsal PASS؛ history FAIL، device واقعی DEV-01…08، UX P0 و review مستقل، بررسی/تعیین تکلیف دو APK تاریخی، audit dependency انجام و پاس (بخش G05-R)؛ review history/SBOM/provenance، سیاست/soak/restore هنوز باز. PSP/export P1 گیت مستقل؛ نه ورود به B09 تا closure مرتبط.

**شرط خروج B06:** API و worker local عملیاتی با داده مصنوعی، migrations executable از صفر و upgrade، authorization default deny + race/rollback/ledger constraints و coverage مستند P0، OpenAPI/client تولیدشده، no real data/provider/deployment؛ موارد P1 و policyهای باز منع، ثبت نتیجه واقعی تست‌ها. اگر محیط PG واقعی یا dependency access موجود نیست، blocker مشخص و از ادعای اجرای موفق پرهیز شود.

## ۶. مراحل پس از آن

B06: تمام مراحل core تا 07 در حدود synthetic اجرایی و آزمون شدند. ابتدا [B06-07 قرارداد و کلاینت](B06-07-CONTRACT-CLIENT.md) و [runtime-parity](contracts/runtime-parity.json)، سپس اسناد دامنه و policy مرتبط با هر slice.
B07: پیاده‌سازی B07-01 در [IAM مشترک](B07-01-IAM-CLIENTS.md)؛ ۸ آزمون مستقل، ۷۱ PG/backend/browser و ۳ web smoke پاس، Metro دو Android و Expo web export موفق. device native و launcher dev/CI remote هنوز گیت باز. B07-02 با تایید مالک core schedule/CARE را در پنل مجزا اجرا کرد؛ [سند جاری](B07-02-SCHEDULE-CARE-CLIENTS.md). B07-03 با تایید مالک checkout دو مالک و COM/FIN/OPS core را اضافه کرد؛ [سند جاری](B07-03-COM-FIN-OPS-CLIENTS.md). انتخاب PSP، گیت‌ها، تکمیل parity صفحات و regression پیش از انتشار. هیچ اتصال production یا عملیات واقعی.
B08: [B08-01 آزمون یکپارچه و cold recovery محلی](B08-01-LOCAL-VALIDATION-RECOVERY.md) تکمیل synthetic؛ [B08-02 تاب‌آوری/launcher](B08-02-CLIENT-RESILIENCE-FIXTURE.md) local تکمیل با گیت دستی باز؛ [B08-03 امنیت و عملیات محلی](B08-03-LOCAL-SECURITY-OPERATIONS.md) تکمیل synthetic؛ [B08-04](B08-04-COMMAND-RECOVERY.md) recovery پایدار پنل local تکمیل؛ [B08-05 core](B08-05-CONNECTED-SCREENS.md) محلی اجرا شد؛ [B08-05b](B08-05b-GUIDED-WORKFLOWS.md) محلی؛ [B08-05c](B08-05c-FINANCE-RECEIPTS.md) محلی؛ [B08-05d](B08-05d-ADMIN-CARE.md) محلی؛ [B08-05e](B08-05e-CALENDAR-MEMBERSHIP-ASSETS.md) محلی؛ [B08-05f](B08-05f-CATALOG-SERIES-SHARING.md) محلی؛ [B08-05g](B08-05g-PROVIDER-SERIES-COM.md) محلی؛ B08-06a پیشنهادی پس از تایید مالک. پایلوت کنترل‌شده فقط پس از رفع گیت‌های انتشار. PSP در B07-03P معوق است.

B08-06c: [بخش محلی و ادامه گیت](B08-06c-RELEASE-READINESS.md) ثبت شد؛ هیچ گیت بیرونی را پاس فرض نکنید.

B09: [بانک بازی‌های کاردرمانی و توانبخشی دیجیتال](B09-GAME-BANK-INTEGRATION-ROADMAP.md)؛ 01 طراحی/قرارداد/release، 02 registry/CARE/مجوز، 03 تقویم/launch/session، 04 دریافت گزارش، 05 اپ درمانگر، 06 اپ بیمار/صف آفلاین، 07 تحلیل/بازخورد، 08 آزمون سرتاسری/امنیت/اعتبار بالینی/انتشار. شروع بعد از گیت B08-06c؛ نه جایگزین B08 یا PSP. فقط طراحی رودمپ انجام شده؛ schema/API/فرانت و permission بدون تغییر.

## ۷. موارد باز و توقف‌گاه

- D03: شواهد و قواعد تایید سرپرستی/رضایت؛ D04: grace/no-show/terminal correction و استثنای arrival؛ D05/D06: expiry worker synthetic تکمیل؛ سیاست واقعی deadline و travel؛ D07: پنجره و اختیار اصلاح واقعی؛ M018 فقط امروز محلی، اصلاح همان actor و تغییر نسخه از فردا در synthetic؛ D08–D11: جزئیات تخفیف، قیمت، مالیات، سهم، اصلاح/refund طبق سند B02.
- D12/D14/D15: اعلان in-app و فایل fixed fixture در M019 فقط synthetic؛ delivery/scan/storage واقعی، hosting، region، هزینه، providerهای پیامک/اعلان و ذخیره‌سازی، retention، اهداف بازیابی و سیاست‌های قانونی/بالینی هنوز انتخاب نهایی ندارند.
- فقط داده مصنوعی. انتشار بالینی واقعی منوط به تایید سیاست‌ها، آزمون و بازبینی مستقل است. از طراحی مستند نتیجه نگیرید که سرور یا تست/backups واقعی آماده است.
- اگر تصمیمی برای مرحله بعد لازم است و در اسناد تایید نشده، آن را به عنوان پیشنهاد یا سوال ثبت کنید؛ سیاست مصوب را بدون تایید تغییر ندهید.

## ۸. روش ادامه با مدل دیگر

مخزن را در دسترس مدل قرار دهید و این دستور را بدهید:

> ابتدا AGENTS.md و docs/backend/HANDOFF.md را بخوان. سپس اسناد مرحله‌های قبلی را به ترتیب مطالعه کن، وضعیت Git و سورس را بررسی کن و فقط مرحله بعدی تاییدشده را انجام بده. با پایان مرحله، وضعیت، تصمیم‌ها، آزمون‌های واقعی و وظایف مرحله بعد را در مخزن به‌روز کن. اگر تایید مرحله یا تصمیم ضروری کم است، آن را صریح بپرس.

هنگام تحویل بعدی این سند و نقشه مراحل را همراه تغییرات commit کنید؛ شماره commitهای مراحل قبلی را نگه دارید. تاریخچه Git برای بازیابی تصمیم‌ها و ADRهای superseded مرجع است.
