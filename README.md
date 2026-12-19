# آراما | نسخهٔ بیمار و همراه

[راهنمای اجرای اپ بیمار، اتصال آزمایشی و تست‌ها](docs/PATIENT.md)

# آراما | دستیار کاردرمانگر · نسخهٔ ۲

[تصاویر صفحه‌ها](screenshots/index.html) · [اجزای رابط کاربری](design/components.svg)

برای ساخت نسخهٔ مستقل، دستورهای بخش «اجرای نسخهٔ موبایل» را اجرا کنید و فایل `dist/Arama.html` را در مرورگر باز کنید. این فایل بدون اینترنت و نصب ابزار توسعه اجرا می‌شود. در رایانه، اپ در یک قاب موبایل نمایش داده می‌شود. برای برگشت در اپ از پیکان بالای صفحه استفاده کنید.

از کارت جلسه در خانه، پرونده یا یادداشت همان جلسه را باز کنید. دکمهٔ چشم برای پنهان‌کردن مشخصات است. با لمس «تمرین‌های خانه» در انتهای صفحه، آمار هفتگی و گزارش هر مراجع را می‌بینید. [شرح بازبینی تجربهٔ کاربری](docs/UX_AUDIT.md)

### یک مسیر پیشنهادی برای امتحان کردن آراما

۱. از «+» گزینهٔ «افزودن مراجع» را بزنید. نام و سن ساختگی وارد کنید، مرکز را روی «مراجعان شخصی» بگذارید و حوزهٔ درمان را انتخاب کنید.

۲. در پروندهٔ تازه «ساخت برنامه درمانی» را بزنید. هدف و عنوان را بنویسید، دو تمرین انتخاب کنید و امروز را هم در روزهای برنامه بگنجانید. پس از پیش‌نمایش، برنامه را تأیید کنید.

۳. در «روند پیشرفت» یک نتیجهٔ نمونه ثبت کنید. نتیجه‌های ثبت‌نشده جداگانه محاسبه می‌شوند. ارزیابی بالینی هدف درمان به نظر درمانگر نیاز دارد.

۴. برای دیدن راه‌اندازی اولیه، از «بیشتر» وارد «تجربهٔ ورود و راه‌اندازی آراما» شوید. شمارهٔ نمونه را انتخاب کنید و کد ۱۲۳۴ را بزنید. ساعت نمایشی برنامه ۰۹:۴۱ است. تقویم در اولین اجرا بر اساس تاریخ محلی دستگاه مقدار می‌گیرد.

**فقط دادهٔ ساختگی وارد کنید.** برنامه اطلاعات را در همین مرورگر نگه می‌دارد. پیام، پیامک، اعلان سیستمی، پرداخت، تأیید پذیرش یا احراز هویت واقعی انجام نمی‌شود. نسخهٔ نمایشی برای نگهداری اطلاعات سلامت مناسب نیست.

## Developer quick start

The standalone build embeds the font, artwork, application and mock data. Open it in a full browser. Some phone file previews disable JavaScript. For development, run these commands from the extracted `arama` folder with Node 22.12+ and npm.

```sh
npm ci
npm run dev
npm run build
npm test
npm run export:assets
node scripts/gallery.mjs
```

The build produces a portable single HTML file in `dist/`. The two Playwright scripts use a separate headless Google Chrome profile and run against that file. Tests regenerate screenshots and a synthetic DB snapshot. No backend, environment variables, API keys, production identities or external services are required. The initial localStorage key is `arama-v1`. A fresh browser profile starts with new sample data. Local edits stay in their original browser and file location. Copying this bundle does not copy an edited browser database.

| Handoff | Files |
| --- | --- |
| Product scope and research | [Product spec](docs/PRODUCT_SPEC.md) |
| Route inventory, navigation and tasks | [Screens](docs/SCREENS.md) · [Flows](docs/USER_FLOWS.md) |
| Visual and component specifications | [Design system](docs/DESIGN_SYSTEM.md) · [Tokens](design-tokens.json) · [Vector sheet](design/components.svg) |
| Source artwork | [Brand, landscape, portraits and exercises](src/assets/) · [Lucide exports](design/icons/) · [Licenses](design/licenses/) · [Provenance](docs/ASSETS.md) |
| Domain rules and form behavior | [Business rules](docs/BUSINESS_RULES.md) · [Account](docs/ACCOUNT.md) · [Calendar](docs/CALENDAR.md) · [Patients](docs/PATIENTS.md) · [Plans](docs/PLANS.md) · [Follow-ups](docs/FOLLOWUPS.md) |
| Data and services | [Models](docs/DATA_MODELS.md) · [Example DB](docs/sample-data.json) · [Proposed API](docs/API_SPEC.md) |
| Implementation and verification | [Developer handoff](docs/DEVELOPER_HANDOFF.md) · [Test notes](docs/QA.md) · [Screenshots](screenshots/index.html) |

## اجرای نسخهٔ موبایل

نسخهٔ تحت وب رابط «آراما v2» را با همان تقویم، فیلتر مراکز، پرونده مراجع، برنامه‌ساز و گزارش‌ها اجرا می‌کند. بعد از بازشدن روی HTTPS، در اندروید از منوی Chrome گزینه «نصب برنامه» یا «افزودن به صفحه اصلی» را بزنید. در آیفون از منوی اشتراک‌گذاری Safari گزینه Add to Home Screen را انتخاب کنید. در برخی مرورگرهای درون‌برنامه‌ای ابتدا لینک را در مرورگر اصلی باز کنید.

یک بار آنلاین بازش کنید تا فایل‌های برنامه برای اجرای آفلاین ذخیره شوند. داده آزمایشی در مرورگر همان دستگاه می‌ماند. برای نسخه مستقل، فایل Arama.html را از dist در یک مرورگر دارای جاوااسکریپت باز کنید.

```sh
npm ci
npm run build:mobile
```

پوشه dist آماده سرو کردن در یک میزبان HTTPS است. خروجی شامل نسخهٔ قابل‌نصب وب، فایل آفلاین مستقل، آیکون‌ها و service worker است. رابط کاردرمانگر در این بسته اجرا می‌شود. اطلاعات نمونه همچنان محلی است و قابلیت‌های پیامک، ورود و ارسال پیام مطابق توضیحات بالا شبیه‌سازی می‌شوند.
