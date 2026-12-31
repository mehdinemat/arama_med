# B08-06a4 — تعهدهای قبلی پرونده بایگانی، تنظیمات و ارزیابی هدف

**مبنا:** B08-06a3، `main@a996e6c`، ادامه با تایید مالک، ۳۱ دسامبر ۲۰۲۶. محیط synthetic و fixture فقط؛ هیچ داده/پرداخت واقعی، deployment یا release انجام نشده است. M033 (migration افزایشی؛ بدون تغییر checksum مراحل قبل)، ۱۷۷ operation موجود؛ مسیر جدیدی اضافه نشده.

## تغییر عملیاتی و مرزهای اختیار

- بایگانی پرونده همچنان غیرحذفی و قابل بازگردانی است؛ archive/restore هیچ نوبت، درخواست، برنامه یا ledger را خودکار لغو/تسویه نمی‌کند. ایجاد رزرو و جابه‌جایی نوبت روی پرونده archived ممنوع است. کارکنان دارای scope می‌توانند درخواست pending قبلی را رد کنند؛ تایید آن (که کار جدید ایجاد می‌کند) ممنوع است. مسیر قبلی لغو نوبت توسط کارکنان طبق مجوز و policy سابق باقی است.
- P/G فقط در context اصلی درخواست و با grant زنده، هویت معتبر، scope خواندن و withdraw، می‌توانند درخواست pending خودشان را با مرور آخرین revision پس بگیرند؛ انقضا، retry، idempotency، audit و recovery همان قواعد قبلی را دارند. نه دسترسی به درخواست همراه دیگر، نه امکان ایجاد درخواست جدید. G هیچ مبلغ/تعهد مالی دریافت نمی‌کند. P فقط شمارش تعهد باز را با grant agenda.read دریافت می‌کند. پرداخت آنلاین archived فعال نشده؛ پرداخت/برگشت/اصلاح ثبت‌شده staff طبق FIN قبلی و مجوز فعلی باقی است. پایان برنامه یا اقدام clinical جدید روی archived مستلزم بازگرداندن مجاز پرونده است؛ هیچ action جدید درمانی برای P/G اضافه نشده.
- `GET /records/:id/archived-history` علاوه بر نمای نخست سه بخش، از `section=appointments|requests|plans&cursor=<uuid>` برای پیمایش مستقل ۲۰ رکورد در هر بخش پشتیبانی می‌کند. شمارش و cursor از همان scope، ترتیب تازه‌ترین ابتدا، UUID خارج scope رد؛ صفحه انتخاب‌شده فقط همان بخش را برمی‌گرداند. DTO درخواست revision و `canWithdraw` و نمای درخواست `recordState` اختیاری دارد. UI تاریخچه دکمه صفحه بعد و مرور/تایید انصراف دارد؛ staff صف تصمیم درخواست archived فقط رد را نمایش می‌دهد.
- ویرایش نام نمایشی حساب در همه اپ‌ها؛ بدون تغییر هویت، شماره تماس، نقش یا سطح اختیار. `updateMe` با If-Match/کلید یکتا و recovery opaque. تنظیمات workspace برای مدیر مجاز یا صاحب مطب مستقل: نام workspace، ایجاد شعبه حضوری/آنلاین با timezone و تغییر نام شعبه از منابع خوانده‌شده. نه تغییر timezone شعبه موجود یا انتقال مالکیت، نه افزایش مجوز. برای recovery هم context، نقش، workspace.configure و scope فعلی سمت سرور بررسی می‌شود.
- درمانگر دارای پرونده/پرونده بالینی فعال می‌تواند مشاهدات/مرحله ارزیابی هدف موجود را مرور و ثبت کند، با revision و timestamp، بدون ذخیره داده بالینی در journal. تغییر هدف یا ارزیابی درمانی archived فعال نیست. نوع مرحله در fixture به شکل متن کوتاه ثبت می‌شود، نه مقیاس بالینی تاییدشده.
- صفحات متصل در `packages/iam-session` برای بیمار، درمانگر، کلینیک و Android native با همان session/role boundary؛ bundleهای تولیدشده و OpenAPI/typed client همگام. هیچ جایگزینی wholesale طرح‌های موجود انجام نشده؛ demo جدا و داده آن source of truth نیست.

## بازبینی inventory P0 و AT

این جدول **triage شواهد محلی** است، نه پذیرش نهایی ۵۰ مورد P0 یا تایید انتشار. مرجع کل ردیف‌ها [B08-05g](B08-05g-PROVIDER-SERIES-COM.md) و [AT](B02-ACCEPTANCE.md) است؛ معیارهایی که قبلاً باز بوده‌اند خودکار بسته نمی‌شوند.

| حوزه | پیشرفت B08-06a1–a4 | هنوز لازم برای پذیرش |
|---|---|---|
| ID-01–05، PT-01–05، ORG-01/02؛ AT-01–08، AT-10 | دعوت/بررسی مستقل و رابطه، چرخه پرونده، تاریخچه مجاز و حل محدود درخواست، اختیار اعضا، account/organization settings و goal assessment synthetic | OTP/احراز هویت واقعی و proof؛ تشخیص تکراری بدون merge و فیلتر UX، نرمال‌سازی/نمای کامل تماس؛ parity صفحه‌های اصلی، ارزیابی/ارتباط نوبت و پرونده بالینی، device و deny مستقل |
| SC-01–10؛ AT-11–26 | ظرفیت/شیفت/سری/تداخل و صف قبلی؛ archived درخواست محدود و منع جابه‌جایی/تایید | grid روز/هفته/ماه، شمسی/شنبه‌محور، travel policy و حل تعارض پیشرفته، دلیل تک‌نوبت/عدم حضور و قواعد واقعی؛ آزمون چندنقشی/device و soak |
| CL-01–07؛ AT-27–34 | CARE پیشین + فرم ارزیابی هدف با مرور | version/favorite/filter و رسانه واقعی، review محتوا، تقویم/نمودار/تمرین روی دستگاه، parity پیشرفته؛ سیاست آفلاین معوق |
| CM-01–04؛ AT-36–40 | گفتگو/پیام/پیوست fixture، followup/reminder/notification و revoke قبلی | دستگاه و queue/error UX، delivery واقعی، storage/quarantine/scan/retention با D12/D15 |
| FN-01–08, FN-10؛ AT-41–48 | دفتر مالی، receipt و checkout synthetic تفکیک clinic/private practice بدون تغییر | D08–D11 واقعی، policy غیبت/لغو و تسویه، درگاه PSP واقعی B07-03P؛ آزمون مالی مستقل، RPO |
| SYS-01–09؛ AT-49–55 و ATهای scope/race | revision/idempotency/recovery محدود و حفاظت داده، archive pagination، بازیابی سرد محلی | بررسی مستقل threat model، audit/read/support، پوشش همه commandها، field error و فارسی/شمسی، queue آفلاین D14، lost device، CI/staging/soak، رضایت/retention، RPO/RTO و monitoring |

## مرحله بعد و گیت‌ها

B08-06b پس از تایید مالک: مستقل از PSP، اجرای threat-model و ماتریس deny/race/recovery برای P/G/T/R/M/F/O و همه شعب/مطب‌ها، دستگاه واقعی Android/iOS و مرور UX P0، راه‌اندازی CI/staging فقط synthetic، soak و backup/restore عملیاتی. شکست P0 مانع release و نیازمند اصلاح و بازآزمون است. ردیف‌های P0 با UX/سیاست باز به backlog صریح منتقل می‌شوند، نه «انجام‌شده». D03/D07/D08–D15 حسب نوع تصمیم واقعی باز؛ export P1 و B07-03P مستقل. هیچ migration به production اعمال نشده است.

## شواهد آزمون محلی

- اجرای `services/backend/scripts/rehearse-recovery.mjs` با PostgreSQL 17 و Chromium: **۸۰/۸۰** تست بدون skip؛ **۱۷۷/۱۷۷** پاسخ موفق HTTP با schema wire بررسی شد؛ آزمون‌ P/G scope، exact cursor، stale revision، replay/recovery، منع approve/reschedule و حفظ appointment/charge در archive؛ آزمون org/account recovery و goal assessment. در اجرای اولیه ابهام SQL `target` در بازیابی goal آشکار شد؛ M033 آن را با نام‌های qualified اصلاح کرد و اجرای نهایی پاس شد. بازیابی سرد **۳۳ migration، ۹۱ جدول، ۲۰۴۹ ردیف synthetic** با بررسی fingerprint، RLS/roles و migration no-op؛ ۹٫۸۲ ثانیه محلی، نه RTO. ۲۴ درخواست mixed-context، ۱۲ مجاز/۱۲ رد، p95 357.4ms در محیط محلی؛ نه SLA.
- قرارداد OpenAPI generate/check، TypeScript contracts/client/session، Redocly lint و bundle consistency پاس؛ API client **۷/۷**، IAM session **۵۸/۵۸** (از جمله journal opaque، عدم ثبت preview، account/settings، archive withdrawal و goal assessment)، تست کلینیک **۱۴/۱۴**. `git diff --check` پاس.
- سه web build و smoke چهار نقش P/T/R/M با fixture interception پاس (در اجرای نهایی M: مرور و ثبت تغییر نام شعبه با If-Match نیز پاس)؛ browser واقعی HTTPS و O در تست backend نیز پاس. Expo web و Android export کلینیک، TypeScript و Metro Android bundle بیمار و درمانگر پاس؛ هیچ APK/IPA جدید یا device واقعی تایید نشده است.
