# B08-02 — اتصال و تاب‌آوری کلاینت‌ها + راه‌انداز محلی

**مبنا:** main@2588062؛ مالک ادامه B08-02 را تأیید کرد. **B07-03P / PSP واقعی همچنان معوق است.** این تحویل فقط synthetic/dev و بدون پردازش پول، شماره موبایل یا داده بالینی واقعی است. M023 و ۱۶۳ عملیات تغییر نکردند.

## ۱. تغییرات اجرایی

- پنج کلاینت (بیمار و درمانگر web/Android و Expo کلینیک) از همان session controller و transport نقش‌محور استفاده می‌کنند. نمای متصل آزمایشی به صفحات قابل ناوبری نوبت‌ها، مراجعان/شعبه، درمان و تمرین، پیام/اعلان، پرداخت و حساب تقسیم شد. تب‌ها متناسب با نقش‌اند؛ پذیرش و مالی تب بالینی ندارند، نقش مالی فقط شعبه/خدمات و پرداخت و حساب، همراه پرداخت آنلاین ندارد. اعمال cross-page وارد نمای نتیجه می‌شوند؛ context و DTO همچنان از سرور و هیچ کدام از demo storage خوانده نمی‌شوند.
- کلینیک و مطب مستقل context مجزا. هنگام تغییر account یا tuple محیط (id، نقش، workspace، site، record)، انتخاب/پروجکشن/فرم قبلی بازنشانی می‌شوند. این کنترل UX جای مجوز سمت سرور نیست.
- مرورگر به رویدادهای حقیقی offline/online پاسخ می‌دهد؛ قطع ارتباط بلافاصله account/contexts/selected/domain و فرم‌های scoped را پنهان می‌کند. هیچ mutation تازه در وضعیت offline ارسال نمی‌شود. برگشت اینترنت فقط GET هویت و contextها زیر همان قفل نشست است؛ حتی خواندن تقویم نیازمند اقدام کاربر است. هیچ replay خودکار درخواست یا refresh token انجام نمی‌شود. reconnect در خطای transport و foreground native از طریق کنترل مشترک/عمل صریح رخ می‌دهد؛ native از event شبکه OS به‌طور مستقیم استفاده نمی‌کند و رصد در background ندارد.
- generation guard پاسخ دیرهنگام read/command را پس از disconnect از انتشار داده قبلی منع می‌کند. در خطای حمل‌ونقل، نتیجه نامشخص mutation در حافظه با key/revision/context قبلی نگهداری می‌شود؛ بعد از reconnect، retry فقط به صورت صریح و با همان کلید و scope. logout آفلاین local-first؛ fence خروج وب یا پاک‌سازی slot native و عدم ادعای revoke سرور. قطع و وصل در طول فرایند تضمین دوام intent پس از kill/reload نمی‌دهد؛ reconciliation پایدار همه commandها و بررسی نتیجه نامشخص قبل از تکرار پس از restart گیت باز است. هیچ داده بالینی/offline queue پایدار اضافه نشده.
- `services/backend/scripts/dev-fixture.mjs` راه‌انداز جدا از API عادی. همیشه cluster PostgreSQL 17 تازه / arama_test و رمزهای تصادفی محلی ایجاد می‌کند؛ migrations موجود، چهار حساب ساختگی، دو workspace، دو patient record مستقل، نوبت، charge، policy و terms synthetic (clinic full و private deposit)، fixture care case و محدودیت ظرفیت. کاردرمانگر دو context دارد؛ کلینیک فقط context کلینیک. HTTP native روی 127.0.0.1:3100 و HTTPS محلی روی 127.0.0.1:3443؛ TLS به upstream pinned cert؛ host/origin ثابت محلی. OTP فقط در terminal اجرای دستی و فقط برای چهار شناسه تعریف‌شده، نه API عمومی و نه SMS. مرورگرها از cookie/CSRF اصلی استفاده می‌کنند. سرور و DB موقت در shutdown عادی حذف می‌شوند.
- CI: نصب npm مستقل کلینیک بدون ادغام lockfile، clinic test و Expo web export و smoke هر سه اپ با Chromium. این تغییر workflow **remote اجرا/تأیید نشده**. آزمون دستگاه واقعی Android/iOS/Expo و صفحه‌های کامل UI اصلی demo همچنان گیت باز؛ کار این مرحله تبدیل پنل متصل به مسیرهای مستقل بوده است، نه اتصال همه mock screenها یا UI production.

## ۲. اجرا برای توسعه‌دهنده

Node.js 24، pnpm مطابق lockfile، dependencyهای نصب‌شده، PostgreSQL 17 با btree_gist، openssl و کاربر OS غیر root. صفحات وب ساخته‌شده و Expo export لازم است. ابتدا از ریشه repo:

```sh
pnpm iam:build
pnpm backend:build
pnpm build:patient
pnpm build:therapist
(cd apps/clinic && npm ci && EXPO_NO_TELEMETRY=1 ./node_modules/.bin/expo export --platform web --output-dir dist/fixture-web)
export ARAMA_PG_BIN=/path/to/postgresql/17/bin
export ARAMA_TEST_CLINIC_WEB_DIR="$PWD/apps/clinic/dist/fixture-web"
pnpm backend:fixture
```

در صورت استفاده از toolchain نصب‌شده، اجرای مستقیم همان script: `node services/backend/scripts/dev-fixture.mjs`. ورود وب **فقط** `https://127.0.0.1:3443/` و لینک‌های سه اپ. گواهی self-signed یک‌روزه و مسیر آن در terminal؛ فقط برای این اجرای آزمایشی محلی اعتبار آن را بررسی/اعتماد موقت کنید، نه خاموش‌کردن TLS سراسری. به علت cookie های هم‌میزبان، هر نقش در browser profile مستقل باشد. برای ورود یکی از شناسه‌ها را در فرم synthetic وارد کنید، کد ۶ رقمی در terminal همان launcher. این شناسه‌ها حساب واقعی نیستند:

| شناسه fixture | محیط |
|---|---|
| fixture-dev-clinic-patient | بیمار کلینیک |
| fixture-dev-private-patient | بیمار مطب مستقل |
| fixture-dev-therapist | درمانگر، دو context مجزا |
| fixture-dev-clinic | مدیریت کلینیک |

Native Android emulator در build debuggable با flag `aramaSyntheticIam` طبق B07-01، Expo با `EXPO_PUBLIC_ARAMA_SYNTHETIC_IAM=1` فقط __DEV__؛ HTTP از 10.0.2.2 روی پورت 3100. برای شبیه‌ساز iOS Expo از 127.0.0.1. هیچ public bind یا تغییر transport به host واقعی مجاز نیست. Ctrl+C/TERM عادی launcher را می‌بندد و cluster را حذف می‌کند؛ بعد از kill غیرعادی پاک‌سازی کامل تضمین نشده.

برای آزمون خودکار همین launcher (پورت‌های تصادفی و headless Chromium، API واقعی نه mock):

```sh
export ARAMA_TEST_BROWSER_BINARY=/path/to/chromium
node services/backend/scripts/dev-fixture.mjs --smoke
```

آزمون مرورگر فقط origin fixture، context مرورگر مستقل و certificate exception محدود به همین مرورگر آزمایشی؛ TLS upstream اعتبارسنجی می‌شود.

## ۳. شواهد مرحله

| معیار | نتیجه محلی |
|---|---|
| B08-02-A نشست و race شبکه | ۱۶/۱۶ unit: offline blocking، purge، reconnect read-only، context tuple change، lost mutation و retry هم‌کلید، late read و logout local-first؛ ۱۳ آزمون قبلی نیز پاس. |
| B08-02-B UI با API fixture | ۳/۳ smoke Chromium: بیمار، درمانگر و کلینیک؛ demo/insecure gate، role navigation، offline/online واقعی مرورگر، نوبت، mutation نقش‌محور، پرداخت/COM و اعلان/logout. |
| B08-02-C launcher با API و PostgreSQL واقعی | ۴/۴ browser smoke HTTPS با حساب‌های بیمار کلینیک، بیمار خصوصی، درمانگر و کلینیک؛ دریافت تقویم جداگانه، دو پرداخت synthetic واقعی از مسیر API، تأیید نوبت، تغییر context درمانگر و منع نمایش نوبت مطب در کلینیک؛ offline/online بیمار. Native HTTP fixture login و دو context درمانگر نیز PASS (نه اجرای app روی device). اجرای اول smoke به دلیل انتظار صندوق OTP و اجرای تقویت‌شده به دلیل محدودیت ۳۰ ثانیه challenge اصلاح شدند؛ محدودیت سرور تغییر نکرد. |
| B08-02-D regression واقعی | ۷۳/۷۳ PG/HTTP/Chromium، ۱۶۳/۱۶۳ DTO، صفر fail/skip؛ cold restore ۲۳ migration، ۹۱ جدول، ۱۹۰۶ ردیف fixture؛ ۷/۷ api-client، contract/Redocly و generated check. |
| B08-02-E ساخت کلاینت | web بیمار/درمانگر، Expo web کلینیک؛ typecheck native دو اپ، Metro Android هر دو و ۱۴/۱۴ test کلینیک پاس. **هیچ APK/device/emulator/iOS simulator اجرا نشد** (adb/emulator/xcrun در این محیط موجود نبودند). |
| B08-02-F GitHub | نتیجه remote CI باز؛ push باید جداگانه تأیید شود. |

## ۴. وضعیت و ادامه

B08-02 local اجرایی تکمیل؛ گیت‌های دستی B08-02 (دستگاه، device network/storage، تمام صفحات UI اصلی در حالت سرور، command reconciliation پایدار و CI remote) رفع نشده‌اند. پیشنهاد مرحله بعد با تأیید مالک **B08-03** فقط در حدود local/synthetic: بازبینی مستقل امنیت و access/abuse، بار و soak کنترل‌شده، سنجه/health monitoring و runbook بازیابی/حادثه؛ بدون staging واقعی و بدون PSP. در ادامه باید گیت‌های دستی و policyهای باز D03–D15 بسته شوند. هیچ نتیجه local مجوز پایلوت یا production نیست.
