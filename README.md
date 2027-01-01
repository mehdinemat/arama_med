# آراما | کاردرمانگر، بیمار و کلینیک

دو وب‌اپ فارسی و قابل‌نصب با React، TypeScript و Vite در یک مخزن با pnpm و Turborepo قرار دارند. هر وب‌اپ ورودی، خروجی و سرویس‌ورکر مستقل دارد. نسخهٔ پذیرش کلینیک با React Native و Expo در `apps/clinic` قرار دارد و مستقل از فضای کاری pnpm با npm اجرا می‌شود.

**فقط از داده‌های ساختگی استفاده کنید.** برنامه‌ها برای نمایش ارتباط بین بیمار و کاردرمانگر از حافظهٔ یک مرورگر استفاده می‌کنند. صفحه‌های demo پیش‌فرض هنوز با بک‌اند همگام نیستند؛ نمای جداگانه synthetic سه اپ با احراز هویت/مجوز ساختگی و API محلی فعال است. هیچ احراز هویت یا همگام‌سازی واقعی تولید مجاز نیست. اسکلت مستقل بک‌اند، migration دیتابیس و هسته IAM/ORG/PAT و هسته نوبت‌دهی و برنامه درمان و ارتباطات آزمایشی در B06-01/02/03/04a–c/05a–b/06a–b/07 ایجاد شده و فقط برای توسعه محلی با داده ساختگی است.

## شروع سریع

با Node.js نسخهٔ ۲۲٫۱۲ یا بالاتر و pnpm نسخهٔ ثبت‌شده در `package.json` از ریشهٔ مخزن اجرا کنید. اگر pnpm نصب نیست، می‌توانید از `npm install -g pnpm@10.32.1` استفاده کنید.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

روی پورت پیش‌فرض Vite، [کاردرمانگر](http://localhost:5173/therapist/) و [بیمار](http://localhost:5173/patient/) را در دو تب یک مرورگر باز کنید. در پروندهٔ نمونهٔ نازنین یک نتیجه با یادداشت ثبت کنید. در بخش پیگیری‌های درمانگر به آن پاسخ دهید و در تب بیمار «پیام‌ها» را ببینید.

[راهنمای بیمار و همراه](docs/PATIENT.md) · [انیمیشن بستن دکمه‌ها](http://localhost:5173/patient/#motion/buttons) · [انیمیشن چیدن میز](http://localhost:5173/patient/#motion/table)

## ساخت و اجرای مستقل

| اپ | کد | توسعهٔ جداگانه | ساخت | خروجی |
| --- | --- | --- | --- | --- |
| کاردرمانگر | [therapist](apps/therapist/) | `pnpm dev:therapist` | `pnpm build:therapist` | `apps/therapist/dist/` |
| بیمار | [patient](apps/patient/) | `pnpm dev:patient` | `pnpm build:patient` | `apps/patient/dist/` |

در حالت اجرای جداگانه روی دو پورت، اطلاعات نمونه مشترک نیست. برای ساخت هم‌زمان و آزمایش نصب و اجرای آفلاین دستورهای زیر را اجرا کنید.

```sh
pnpm build
pnpm preview
```

خروجی ترکیبی در `dist/arama/` و `dist/patient/` قرار می‌گیرد. در پیش‌نمایش محلی [درمانگر](http://localhost:4173/arama/) و [بیمار](http://localhost:4173/patient/) را باز کنید. می‌توانید هر خروجی را جداگانه روی HTTPS میزبانی کنید. پس از اولین بارگیری و فعال شدن سرویس‌ورکر، برنامه از طریق مرورگر یا گزینهٔ Add to Home Screen قابل اجراست. برای باز کردن تک‌فایلی، از `Arama.html` و `Arama-Patient.html` در خروجی مربوطه استفاده کنید.

## اپ پذیرش کلینیک (React Native / Expo)

[سورس و راهنمای اجرا](apps/clinic/README.md) · [مستند طراحی](apps/clinic/DESIGN-HANDOFF.md) · [آزمون طرح](apps/clinic/DESIGN-QA.md)

```sh
cd apps/clinic
npm ci
npm start
# آزمون مستقل منطق پذیرش:
npm test
```

نسخهٔ کلینیک با Expo SDK 54 و قفل وابستگی مستقل npm تحویل شده است. این مسیر عمداً از فضای کاری pnpm مستثنا شده تا نسخه‌های React و وابستگی‌های Expo با سایر اپ‌ها تداخل نداشته باشند. تابع ساخت وب‌اپ‌های بیمار و درمانگر بدون تغییر باقی می‌ماند. برای پیش‌نمایش کلینیک از `npm run web` و برای خروجی تک‌فایلی از `npm run preview` در همان مسیر استفاده کنید. داده‌های demo پیش‌فرض آن فقط در حافظه‌اند؛ نمای synthetic کلینیک نیز با همان بک‌اند محلی مشترک قابل آزمون است.

## بک‌اند مشترک (توسعه محلی)

[راهنمای اجرا و تست بک‌اند](services/backend/README.md) · [تحویل مرحله B06-01](docs/backend/B06-01-SCAFFOLD.md) · [تحویل مرحله B06-02](docs/backend/B06-02-MIGRATIONS.md) · [تحویل مرحله B06-03a](docs/backend/B06-03-IAM-ORG-PAT.md) · [تحویل مرحله B06-03b](docs/backend/B06-03b-ONBOARDING-REVIEW-CATALOG.md) · [تحویل مرحله B06-03c](docs/backend/B06-03c-IAM-SECURITY-LIFECYCLE.md) · [تحویل مرحله B06-04a](docs/backend/B06-04a-SCHEDULE-CORE.md) · [تحویل مرحله B06-04b](docs/backend/B06-04b-SCHEDULE-LIFECYCLE.md) · [تحویل مرحله B06-04c](docs/backend/B06-04c-SCHEDULE-ADMIN.md) · [تحویل مرحله B06-05a](docs/backend/B06-05a-CARE-CORE.md) · [تحویل مرحله B06-05b](docs/backend/B06-05b-COM-CORE.md) · [تحویل مرحله B06-06a](docs/backend/B06-06a-FIN-CORE.md) · [تحویل مرحله B06-06b](docs/backend/B06-06b-OPS-CORE.md). [تحویل مرحله B06-07](docs/backend/B06-07-CONTRACT-CLIENT.md). [اتصال IAM پنج کلاینت B07-01 و گیت‌های باز](docs/backend/B07-01-IAM-CLIENTS.md). بک‌اند به Node.js 24 نیاز دارد؛ نصب workspace برای اپ‌های قبلی با Node.js 22.12+ حفظ شده. از ریشه:

```sh
pnpm api:check
pnpm api:test
pnpm backend:build
# اختیاری: پس از راه‌اندازی PostgreSQL محلی و تنظیم credential جدا
# pnpm backend:migrate
pnpm backend:start
# در ترمینال جدا، بعد از build:
pnpm backend:worker
pnpm backend:test
```

API محلی در 127.0.0.1:3100، مسیرهای health و در صورت تنظیم جداگانه IAM، مسیرهای synthetic /v1؛ راه‌اندازی دیتابیس محلی اختیاری و فقط داده ساختگی. ساخت موجود وب‌اپ‌ها (`pnpm build`) مستقل از ساخت بک‌اند است.

برای اجرای واقعی **فقط با داده ساختگی** روی دیتابیس تازه محلی، راهنمای [B08-02 و راه‌انداز سه اپ](docs/backend/B08-02-CLIENT-RESILIENCE-FIXTURE.md) را بخوانید. درگاه بانکی و انتشار واقعی هنوز معوق هستند.

## پکیج‌ها

| مسیر | کاربرد |
| --- | --- |
| [api-contracts](packages/api-contracts/) و [api-client](packages/api-client/) | قرارداد اجرایی /v1 و کلاینت TypeScript مشترک، synthetic تا B07 |
| [iam-session](packages/iam-session/) | اتصال آزمایشی ورود، نشست و انتخاب context پنج کلاینت، بدون داده واقعی |
| [types](packages/types/) | مدل‌های برنامه، بیمار، جلسه و گزارش |
| [services](packages/services/) | داده‌های نمونه، ذخیره‌سازی محلی، فایل‌ها و قواعد برنامه‌ریزی |
| [utils](packages/utils/) | تقویم شمسی، اعداد فارسی و ابزارهای عمومی |
| [theme](packages/theme/) | رنگ، تایپوگرافی، آیکون برنامه و تصویر تمرین‌ها |
| [ui](packages/ui/) | نمایش پیوست‌های عکس، ویدئو و صدا |
| [animations](packages/animations/) | پخش‌کننده، صحنه‌های SVG، صدا و زمان‌بندی تمرین‌ها |

## آزمون‌ها

```sh
pnpm exec playwright install chromium
pnpm test
```

با تنظیم `PW_EXECUTABLE_PATH` می‌توان از Chromium نصب‌شده استفاده کرد. آزمون‌ها روی یک سرور موقت محلی اجرا می‌شوند. برای اجرای جداگانه از `pnpm test:patient`، `pnpm test:therapist` یا `pnpm test:motion` استفاده کنید. خروجی آزمون‌ها در `test-results/` ذخیره می‌شود.


از کارت جلسه در خانه، پرونده یا یادداشت همان جلسه را باز کنید. دکمهٔ چشم برای پنهان‌کردن مشخصات است. با لمس «تمرین‌های خانه» در انتهای صفحه، آمار هفتگی و گزارش هر مراجع را می‌بینید. [شرح بازبینی تجربهٔ کاربری](docs/UX_AUDIT.md)

### یک مسیر پیشنهادی برای امتحان کردن آراما

۱. از «+» گزینهٔ «افزودن مراجع» را بزنید. نام و سن ساختگی وارد کنید، مرکز را روی «مراجعان شخصی» بگذارید و حوزهٔ درمان را انتخاب کنید.

۲. در پروندهٔ تازه «ساخت برنامه درمانی» را بزنید. هدف و عنوان را بنویسید، دو تمرین انتخاب کنید و امروز را هم در روزهای برنامه بگنجانید. پس از پیش‌نمایش، برنامه را تأیید کنید.

۳. در «روند پیشرفت» یک نتیجهٔ نمونه ثبت کنید. نتیجه‌های ثبت‌نشده جداگانه محاسبه می‌شوند. ارزیابی بالینی هدف درمان به نظر درمانگر نیاز دارد.

۴. برای دیدن راه‌اندازی اولیه، از «بیشتر» وارد «تجربهٔ ورود و راه‌اندازی آراما» شوید. شمارهٔ نمونه را انتخاب کنید و کد ۱۲۳۴ را بزنید. ساعت نمایشی برنامه ۰۹:۴۱ است. تقویم در اولین اجرا بر اساس تاریخ محلی دستگاه مقدار می‌گیرد.

**فقط دادهٔ ساختگی وارد کنید.** برنامه اطلاعات را در همین مرورگر نگه می‌دارد. پیام، پیامک، اعلان سیستمی، پرداخت، تأیید پذیرش یا احراز هویت واقعی انجام نمی‌شود. نسخهٔ نمایشی برای نگهداری اطلاعات سلامت مناسب نیست.

## مستندات پروژه

[راهنمای مدل/توسعه‌دهنده (AGENTS.md)](AGENTS.md) · [وضعیت و قدم بعدی بک‌اند (HANDOFF.md)](docs/backend/HANDOFF.md) · [نقشه طراحی بک‌اند مشترک B01–B05](docs/backend/README.md) — نیازمندی‌ها، تصمیم‌ها، دامنه، دسترسی، معماری، قرارداد OpenAPI، طرح فیزیکی دیتابیس و معیارهای پذیرش سه اپ.

| Handoff | Files |
| --- | --- |
| Product scope and research | [Product spec](docs/PRODUCT_SPEC.md) |
| Route inventory, navigation and tasks | [Screens](docs/SCREENS.md) · [Flows](docs/USER_FLOWS.md) |
| Visual and component specifications | [Design system](docs/DESIGN_SYSTEM.md) · [Tokens](packages/theme/design-tokens.json) · [Vector sheet](design/components.svg) |
| Source artwork | [Brand, landscape, portraits and exercises](packages/theme/assets/) · [Lucide exports](design/icons/) · [Licenses](design/licenses/) · [Provenance](docs/ASSETS.md) |
| Domain rules and form behavior | [Business rules](docs/BUSINESS_RULES.md) · [Account](docs/ACCOUNT.md) · [Calendar](docs/CALENDAR.md) · [Patients](docs/PATIENTS.md) · [Plans](docs/PLANS.md) · [Follow-ups](docs/FOLLOWUPS.md) |
| Data and services | [Models](docs/DATA_MODELS.md) · [Example DB](docs/sample-data.json) · [Proposed API](docs/API_SPEC.md) |
| Implementation and verification | [Developer handoff](docs/DEVELOPER_HANDOFF.md) · [Test notes](docs/QA.md) · [Screenshots](screenshots/index.html) |


**B07-02:** [اتصال آزمایشی نوبت‌دهی و درمان](docs/backend/B07-02-SCHEDULE-CARE-CLIENTS.md) برای پنج کلاینت؛ demo مستقل، انتشار واقعی ممنوع؛ ادامه و گیت‌ها در [HANDOFF](docs/backend/HANDOFF.md).

**B07-03:** [پرداخت آزمایشی بیمار برای کلینیک و مطب مستقل، پیام و امور مالی](docs/backend/B07-03-COM-FIN-OPS-CLIENTS.md). برای پرداخت واقعی انتخاب PSP و سیاست و تست مستقل لازم است.

راهنمای [امنیت و پایش محلی B08-03](docs/backend/B08-03-LOCAL-SECURITY-OPERATIONS.md) شامل کنترل ازدحام API، گزارش‌های عملیاتی و دستور آزمون/بازیابی است.

[B08-04 بازیابی عملیات ناتمام](docs/backend/B08-04-COMMAND-RECOVERY.md): پنل synthetic پس از reload/kill، کلید پیشین را از سرور بررسی و در صورت نبود commit آن را مسدود می‌کند؛ payload یا اطلاعات بالینی روی دستگاه ذخیره نمی‌شود.

[B08-05 مسیرهای اصلی متصل و نگاشت صفحه‌ها](docs/backend/B08-05-CONNECTED-SCREENS.md): داشبورد scoped، مسیرهای نقش‌محور، باز کردن پرونده مجاز از نوبت، اجرای مشترک درمانگر و بیمار در حالت synthetic. صفحات mock اصلی مستقل؛ وضعیت دقیق اتصال هر خانواده صفحه و محدودیت‌ها در همین سند.

[B08-05b گردش‌های مرحله‌ای](docs/backend/B08-05b-GUIDED-WORKFLOWS.md): رزرو نوبت، زمان محلی درخواست بیمار، تمرین‌های امروز و بررسی صندوق در حالت متصل synthetic؛ درگاه واقعی معوق.

[B08-05c رسید و اصلاح حضوری](docs/backend/B08-05c-FINANCE-RECEIPTS.md): سقف مجاز از سرور، مرور و ثبت آزمایشی، بازیابی عملیات و دفتر خواندنی صندوق؛ M025، بدون درگاه واقعی.

[B08-05g انتساب درمانگر، مرور تغییر سری، پیام+پیوست و inventory P0](docs/backend/B08-05g-PROVIDER-SERIES-COM.md): M029، API و client هماهنگ (۱۷۰ operation)، صرفاً synthetic؛ برای ادامه از inventory و HANDOFF استفاده کنید. B08-06a پس از تایید مالک؛ PSP و export واقعی معوق.

[B08-06a1 دعوت و دسترسی بیمار/همراه](docs/backend/B08-06a1-PATIENT-ACCESS-WORKFLOW.md): M030، ۱۷۲ operation، گردش دعوت، review مستقل و grant/revoke در پنل مشترک synthetic؛ ادامه B08-06a2 برای چرخه پرونده و P0 باقی‌مانده.

[B08-06a2 چرخه پرونده و اطلاعات اداری](docs/backend/B08-06a2-RECORD-LIFECYCLE.md): M031، ۱۷۴ operation، بایگانی/بازگردانی با مرور تعهدها و مجوز تمام شعب، فرم تاریخ تولد/سن/تماس fixture؛ B08-06a3 برای باقی P0.

[B08-06a3 ثبت‌نام مستقل، اختیار اعضا و سابقه بایگانی](docs/backend/B08-06a3-ONBOARDING-AUTHORITY-HISTORY.md): M032، ۱۷۷ operation، پنل O مستقل و سابقه P/G فقط‌خواندنی؛ PSP واقعی معوق.

[B08-06a4 تعهدهای بایگانی و تنظیمات](docs/backend/B08-06a4-ARCHIVED-OBLIGATIONS-SETTINGS.md): M033، ۱۷۷ operation، تاریخچه صفحه‌بندی‌شده و انصراف/رد محدود، account/organization settings و goal assessment؛ B08-06b پیشنهادی، PSP/export و گیت production باز.

[B08-06b گیت امنیت و staging](docs/backend/B08-06b-SECURITY-STAGING-GATE.md): ممیزی مجوز مؤثر PostgreSQL، ماتریس هفت نقش، بار ترکیبی و بازیابی سرد، CI دستی بدون deployment و چک‌لیست دستگاه/production. بررسی مستقل، دستگاه واقعی، CI remote و سیاست‌ها باز؛ PSP واقعی معوق.

[B08-06c آمادگی انتشار](docs/backend/B08-06c-RELEASE-READINESS.md): بخش محلی synthetic، hardening نشست وب، مسیر USB debug گوشی واقعی و history guard، ۶۳/۶۳ IAM، دو اجرای ۸۲/۸۲ backend با PG17/Chromium و ۱۷۷/۱۷۷ wire، چهار smoke مرورگر و restore/WAL پاس؛ سه web و سه Android JS bundle؛ audit وابستگی ۳۳ high، رفع یافته‌ها و تایید دستگاه/CI remote/review/تاریخچه APK و long soak باز. PSP واقعی مستقل و معوق.

[B08-06c / G05-R اصلاح وابستگی‌ها](docs/backend/B08-06c-G05-R-DEPENDENCY-REMEDIATION.md): patch و upgrade محدود؛ اسکن تازه رسمی npm: صفر advisory در ۸۸۵ نام/۱۰۷۰ جفت، در برابر ۷۱ مورد پیشین؛ رگرسیون سه اپ و PG پاس. review مستقل، SBOM/history، دستگاه و CI باز.

[B08-06c شواهد محلی نهایی و گیت‌های بیرونی](docs/backend/B08-06c-LOCAL-FINAL-GATES.md): ۸۲/۸۲ و ۱۷۷/۱۷۷، ۳۴۸۰ درخواست paced، restore/WAL، source SBOM با ۱۰۷۰ component و ۴ APK تاریخی static/signature. G02…07 هنوز باز؛ انتشار تأیید نشده و شروع implementation B09 منوط به گیت و تایید مالک است.

[B09 بانک بازی‌های کاردرمانی و توانبخشی دیجیتال](docs/backend/B09-GAME-BANK-INTEGRATION-ROADMAP.md): ادغام موتور مستقل arama_game با CARE/IAM آراما، ۸ مرحله اجرایی آینده، تجویز و گزارش بیمار و درمانگر، قرارداد نسخه‌دار، امنیت و پذیرش سرتاسری؛ فقط برنامه‌ریزی، اجرای بعد از B08-06c و تایید مالک. PSP واقعی مانع توسعه synthetic نیست.

[B09-01A طراحی معماری و قرارداد بانک بازی](docs/backend/B09-01-DESIGN-CONTRACT-RELEASE.md): با تأیید مالک طراحی بی‌داده موازی، مدل CARE/registry/ACL، bridge و release، ۵ demo build قابل بازسازی و ۹/۹ fixture آفلاین؛ B09-01B و گیت‌های مرتبط B08 باز. هیچ runtime، migration یا API جدید اجرا نشده است.

[B08-06c / B09-01B آماده‌سازی گیت](docs/backend/B08-06c-PITR-B09-FIXTURE-EVIDENCE.md): encrypted base+WAL PITR واقعی محلی و ۲۰/۲۰ browser canary؛ گیت عملیاتی/مستقل/device/CI همچنان باز، هیچ موتور واقعی یا API جدید اجرا نشد.

[B08-06c / G04 CI واقعی](docs/backend/B08-06c-G04-REMOTE-CI.md): اصلاح fixture تست cross-tab؛ regression و rehearsal remote PASS، history guard FAIL و گیت باز و هیچ انتشار واقعی مجاز نیست.

[B08-06c / G03-G05 Android privacy و provenance](docs/backend/B08-06c-G02-G03-G05-REVIEW-EVIDENCE.md): اصلاح backup/cleartext و مجوزهای کلینیک؛ شواهد منشأ APK تاریخی، هنوز نه release یا device acceptance.

[B09-01B — شروع خروجی مستقل سه بازی و انتقال آزمون دستگاه به B09-08](docs/backend/B09-01B-CHILD-FIXTURE.md): فقط synthetic، گیت‌های امنیت و انتشار باز.
