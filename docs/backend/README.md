# آراما — طراحی بک‌اند مشترک

**شروع برای هر مدل یا توسعه‌دهنده:** [HANDOFF.md](HANDOFF.md) و [AGENTS.md](../../AGENTS.md).

این پوشه منبع طراحی آیندهٔ بک‌اند سه محصول بیمار/همراه، کاردرمانگر و پذیرش کلینیک است. مستندات فعلی فرانت پابرجا هستند و B05 قرارداد ماشین‌خوان و DDL مرجع طراحی دارد؛ B06-01 اسکلت اجرایی محلی API و Worker را ایجاد کرده است، و B06-02 schema و migration اجرایی محلی دارد؛ B06-03 هسته IAM/ORG/PAT محلی با OTP و دعوت synthetic، مطب و پرونده دارد؛ B06-03b گردش محدود onboarding/review/team و کاتالوگ خدمت را اضافه کرد؛ B06-03c امنیت تماس/وب و لغو رابطه را سمت سرور آزمود؛ B06-04a هسته ظرفیت مشترک/رزرو synthetic را پیاده کرد؛ B06-05a هسته برنامه درمان، نتیجه، هدف و اشتراک گزینشی یادداشت را به صورت synthetic اضافه کرد؛ B06-05b پیام، پیوست synthetic، پیگیری، اعلان/یادآور و outbox را اضافه کرد؛ B06-06a تعرفه/quote/charge، دفتر دریافت و اصلاح/برگشت، رسید و بستن صندوق را به شکل synthetic اضافه کرد؛ B06-06b worker opt-in جدا، expiry، عملیات پس‌زمینه و refresh/recovery محدود را آزمود؛ B06-07 قرارداد OpenAPI اجرایی و کلاینت TypeScript مشترک را برای ۱۵۰ عملیات با تست واقعی و browser E2E تکمیل کرد؛ هنوز پردازش واقعی وجود ندارد.

| مرحله | خروجی | وضعیت |
|---|---|---|
| B01 | شناخت فرانت، قوانین و اختلاف‌ها | انجام شده؛ [گزارش تاریخی شناخت فرانت](B01-FRONTEND-DISCOVERY.md) |
| B02 | [نیازمندی‌های محصول](B02-REQUIREMENTS.md)، [تصمیم‌ها](B02-DECISIONS.md)، [معیارهای پذیرش](B02-ACCEPTANCE.md) | پیش‌فرض‌های پیشنهادی برای طراحی با تایید مالک مبنا قرار گرفتند (جزئیات باز باقی) |
| B03 | [مدل دامنه](B03-DOMAIN.md)، [ماتریس مجوز](B03-AUTHORIZATION.md)، [چرخه‌های وضعیت](B03-LIFECYCLES.md)، [نماهای کلاینت](B03-CLIENT-PROJECTIONS.md)، [ردیابی پذیرش](B03-TRACEABILITY.md) | طراحی منطقی کامل؛ مالک ادامه به B04 را تایید کرده است |
| B04 | [معماری](B04-ARCHITECTURE.md)، [تصمیم فناوری](B04-TECH-DECISIONS.md)، [تراکنش‌ها](B04-CONSISTENCY.md)، [امنیت و عملیات](B04-SECURITY-OPERATIONS.md) | طراحی تکمیل؛ مالک ادامه به B05 را تایید کرد |
| B05 | [دیتابیس](B05-DATABASE.md)، [API](B05-API.md)، [مهاجرت](B05-MIGRATIONS.md)، [تست](B05-TEST-PLAN.md)، [قرارداد ماشین‌خوان و اعتبارسنجی](contracts/README.md) | طراحی تکمیل؛ بررسی ایستا موفق؛ مالک شروع B06-01 را تایید کرد |
| B06 | [01: اسکلت اجرایی و شواهد تست](B06-01-SCAFFOLD.md)، [02: Migration و تست واقعی](B06-02-MIGRATIONS.md)، [راهنمای Backend](../../services/backend/README.md) | B06-01 و B06-02 تکمیل؛ [B06-03 هسته اجرایی](B06-03-IAM-ORG-PAT.md) آزمون شده؛ [B06-03b](B06-03b-ONBOARDING-REVIEW-CATALOG.md) آزمون شده؛ [B06-03c](B06-03c-IAM-SECURITY-LIFECYCLE.md) سمت سرور آزمون شده؛ [B06-04a](B06-04a-SCHEDULE-CORE.md) هسته نوبت‌دهی آزمون شده؛ [B06-04b](B06-04b-SCHEDULE-LIFECYCLE.md) چرخه نوبت/حضور/encounter آزمون شده؛ [B06-04c](B06-04c-SCHEDULE-ADMIN.md) مدیریت تقویم/کاتالوگ آزمون شده؛ [B06-05a](B06-05a-CARE-CORE.md) هسته CARE؛ [B06-05b](B06-05b-COM-CORE.md) هسته COM؛ [B06-06a](B06-06a-FIN-CORE.md) هسته FIN آزمون شده؛ [B06-06b](B06-06b-OPS-CORE.md) هسته OPS آزمون شده؛ [B06-07](B06-07-CONTRACT-CLIENT.md) ۱۵۰ مسیر executable، typed client و ۷۰/۷۰ backend/browser + ۷/۷ client؛ تولید گیت باز |
| B07 | اتصال فرانت‌ها | [B07-01 IAM/context/adapter](B07-01-IAM-CLIENTS.md) پیاده‌سازی و آزمون HTTP/PG/وب انجام شد؛ [B07-02 SCH/CARE](B07-02-SCHEDULE-CARE-CLIENTS.md) پنل core synthetic پنج کلاینت، M022، ۱۵۳ operation؛ [B07-03 checkout/COM/FIN/OPS](B07-03-COM-FIN-OPS-CLIENTS.md) M023 و ۱۶۳ operation؛ تغییر D11، گیت PSP/device/launcher و CI remote باز |
| B08 | آزمون یکپارچه و آمادگی انتشار | [B08-01 محلی](B08-01-LOCAL-VALIDATION-RECOVERY.md): ۷۳/۷۳ و cold restore synthetic پاس؛ [B08-02 تاب‌آوری و launcher](B08-02-CLIENT-RESILIENCE-FIXTURE.md) محلی تکمیل؛ [B08-03 امنیت و عملیات محلی](B08-03-LOCAL-SECURITY-OPERATIONS.md): ۷۹/۷۹، ۲۴۰ read و recovery پاس؛ B07-03P واقعی معوق، audit/soak/device/CI و گیت انتشار باز؛ [B08-04 recovery پایدار](B08-04-COMMAND-RECOVERY.md) محلی؛ [B08-05 مسیرهای متصل و inventory](B08-05-CONNECTED-SCREENS.md) core محلی؛ [B08-05b فرم‌های مرحله‌ای](B08-05b-GUIDED-WORKFLOWS.md) محلی؛ [B08-05c رسید و اصلاح حضوری](B08-05c-FINANCE-RECEIPTS.md) محلی؛ B08-05d پیشنهادی برای مسیرهای دیگر |
| B08-06c | [آمادگی انتشار و گیت‌های باقی‌مانده](B08-06c-RELEASE-READINESS.md) | G01 محلی PG/Browser/restore/WAL پاس؛ G05-R اسکن تازه ۰ advisory؛ G05 کلی، device/CI/review/long soak/policy باز |
| B08-06c / شواهد محلی نهایی | [جمع‌بندی و گیت‌های بیرونی](B08-06c-LOCAL-FINAL-GATES.md) | paced ۳۴۸۰ درخواست، ۸۲/۸۲، ۱۷۷/۱۷۷، SBOM منبع ۱۰۷۰ و ۴ APK تاریخی؛ G02…07 هنوز OPEN |
| B08-06c / G05-R | [اصلاح کنترل‌شده وابستگی‌ها](B08-06c-G05-R-DEPENDENCY-REMEDIATION.md) | اصلاح ۱۰ بسته، صفر match از ۷۱ advisory قبلی و اسکن تازه صفر advisory؛ review/SBOM/device/CI باز |
| B09 | [بانک بازی‌های کاردرمانی و توانبخشی دیجیتال](B09-GAME-BANK-INTEGRATION-ROADMAP.md) | ۸ مرحله؛ 01A ثبت، 01B synthetic آغاز؛ دستگاه واقعی در 08؛ گیت‌های امنیتی مرتبط باز؛ درگاه مستقل |
| B08-06c / B09-01B آماده‌سازی | [PITR و fixture مرورگر](B08-06c-PITR-B09-FIXTURE-EVIDENCE.md) | ۸۲/۸۲، ۱۷۷/۱۷۷، encrypted PITR واقعی محلی، ۲۰/۲۰ check canary؛ گیت‌ها و actual runtime باز |
| B08-06c / G02/G03/G05 | [privacy و منشأ artifactها](B08-06c-G02-G03-G05-REVIEW-EVIDENCE.md) | ۱۹/۱۹ clinic (Codegen واقعی)، ۴/۴ source guard، Expo prebuild PASS؛ therapist merged PASS قبلی؛ دو APK final با published metadata match؛ CI جدید/device/review باز |
| B08-06c / G04 remote | [CI و اصلاح fixture](B08-06c-G04-REMOTE-CI.md) | push و dispatch واقعی؛ regression remote PASS: ۸۲/۸۲ PG، ۴/۴ browser، ۶۳/۶۳ IAM؛ rehearsal PASS (۳۴۸۰ burst/PITR/۵ HTTPS)، history دو finding، overall FAIL؛ گیت باز |
| B09-01A | [معماری و قرارداد و شواهد طراحی](B09-01-DESIGN-CONTRACT-RELEASE.md) | ۵/۵ demo build reproducible، ۹/۹ fixture؛ child-only/bridge/device/review و B09-01B باز |

**مبنای B02:** شاخهٔ `main`، کامیت `54ee33997a3ccbfdf94860baee6c6c1b28c1708d` (شامل `apps/clinic`، `apps/patient`، `apps/patient-mobile`، `apps/therapist` و `apps/therapist-mobile`). قرارداد [پیشنهادی قبلی API](../API_SPEC.md) به عنوان منبع تاریخی بررسی شده؛ پیش‌نویس جدید هنگام B05 جایگزین/گسترش داده خواهد شد. مالک محصول پس از B02 پیش‌فرض‌های پیشنهادی را به عنوان مبنای B03 تایید کرد. جزئیات باز Dها به‌ویژه سیاست مالی، رضایت/هویت و انتشار واقعی همچنان نیازمند تایید اختصاصی‌اند؛ این تایید کلی مجوز عرضهٔ بالینی نیست. مبنای B03: `main@0b2427219640155c917312323821d4efae3469a0`.

مبنای B05: main@40e533d، معماری B04 پس از تایید مالک برای ورود به مرحله بعد مبنای طراحی است. قرارداد تاریخی API_SPEC جایگزین قرارداد طراحی B05 برای بک‌اند آینده شده، API دامنه هنوز ساخته نشده است.

[B08-05b فرم‌های مرحله‌ای](B08-05b-GUIDED-WORKFLOWS.md) — مرحله محلی synthetic؛ ادامه B08-05c در [سند مالی](B08-05c-FINANCE-RECEIPTS.md)، B07-03P باز.

[B08-05d مدیریت و برنامه درمانی](B08-05d-ADMIN-CARE.md) — local synthetic، M026؛ مرحله بعد پیشنهادی B08-05e، PSP واقعی معوق.

[B08-05e تقویم، عضویت و فایل نمونه](B08-05e-CALENDAR-MEMBERSHIP-ASSETS.md) — local synthetic، M027؛ export P1 و PSP واقعی معوق. B08-05f پیشنهادی.

[B08-05f کاتالوگ، سری، اشتراک یادداشت و فایل درمان](B08-05f-CATALOG-SERIES-SHARING.md) — local synthetic، M028 و ۱۶۸ operation؛ export P1 طراحی/معوق، PSP واقعی معوق، B08-05g پیشنهادی.

[B08-05g انتساب درمانگر، تغییر سری، پیوست اتمیک پیام و inventory P0](B08-05g-PROVIDER-SERIES-COM.md) — local synthetic، M029 و ۱۷۰ operation؛ راهنمای شکاف‌های P0 و B08-06a پیشنهادی. PSP و export P1 معوق.

[B08-06a1 دعوت بیمار/همراه و بررسی مستقل](B08-06a1-PATIENT-ACCESS-WORKFLOW.md) — local synthetic، M030، ۱۷۲ operation، آزمون backend و browser موفق؛ B08-06a2 (archive/restore و triage P0) پیشنهادی، PSP/export معوق.

[B08-06a2 چرخه پرونده](B08-06a2-RECORD-LIFECYCLE.md) — M031، ۱۷۴ operation، archive/restore، مرور اثر، فرم اداری synthetic؛ B08-06a3 پیشنهادی، PSP/export و گیت تولید معوق.

[B08-06a3 ثبت‌نام مستقل، اختیار اعضا و سابقه بایگانی](B08-06a3-ONBOARDING-AUTHORITY-HISTORY.md): M032، ۱۷۷ operation، پنل O مستقل و سابقه P/G فقط‌خواندنی؛ PSP واقعی معوق.

[B08-06a4 تعهدهای بایگانی و تنظیمات](B08-06a4-ARCHIVED-OBLIGATIONS-SETTINGS.md): M033، ۱۷۷ operation، تاریخچه صفحه‌بندی‌شده و انصراف/رد محدود، account/organization settings و goal assessment؛ B08-06b پیشنهادی، PSP/export و گیت production باز.

[B08-06b گیت امنیت و staging](B08-06b-SECURITY-STAGING-GATE.md): بخش محلی synthetic، ماتریس P/G/T/R/M/F/O، ممیزی effective ACL، بار ترکیبی و restore؛ workflow دستی و چک‌لیست گیت‌ها. B08-06c پیشنهادی برای بستن device/CI و blockerهای P0؛ PSP واقعی معوق.

[B09-01B — سه child fixture و تصمیم دستگاه](B09-01B-CHILD-FIXTURE.md): وضعیت جاری؛ خروج 01B باز.

[B09-01B — میزبان وب واقعی synthetic](B09-01B-ACTUAL-HOST.md): validation/pin/CI و گیت‌های باقی‌مانده.
