# B08-06a3 — بررسی مستقل ثبت‌نام، اختیار اعضا و سابقه پرونده بایگانی

**مبنا:** B08-06a2، main@e1539d3 · تایید ادامه توسط مالک · ۳۱ دسامبر ۲۰۲۶. فقط محیط synthetic، بدون داده/هویت/تراکنش واقعی. تصمیم‌های B02 پابرجا هستند.

## محدوده و مسیرها

- اپراتور O از سه اپ عمومی جدا است: `tools/operator-console/main.jsx` و `npm run operator:build`، خروجی محلی `tools/operator-console/dist/index.html`. تنها روی HTTPS loopback با `?arama=synthetic`، نقش از سرور، کوکی/CSRF، قفل نشست و بازیابی opaque مشترک. لانچر fixture آدرس `/operator/?arama=synthetic` و حساب `fixture-dev-operator` دارد. O فقط از fixture migration-owner ایجاد می‌شود، نه با API عمومی. تأیید/رد فقط با evidence منطبق بر درخواست، حساب و اپراتور مستقل؛ بدون evidence هیچ تصمیمی مجاز نیست. مدارک واقعی، احراز صلاحیت حرفه‌ای و پنل production در این مرحله ساخته/فعال نشده‌اند.
- `GET /me/onboarding/requests`: فهرست صفحه‌بندی‌شده درخواست‌های حساب فعلی، با وضعیت و نتیجه مجاز. پنل متقاضی، فهرست نوع مربوط به همان اپ. `GET /onboarding/requests`: فقط O، درخواست pending غیرخودی، مدرک معتبر همان اپراتور (شناسه، تصمیم، انقضا؛ بدون PII و proof خام). تصمیم existing POST با idempotency، audit و recovery `decideOnboarding`.
- `GET /memberships/:id/authority?siteId=...`: M سراسری دارای اختیار تفویض در workspace و شعبه؛ فقط عضو R/T فعال غیرخودی، نه M/F. فهرست actionهای مؤثر (حداکثر ۱۰۰) و هفت action قابل مرور، scope فعلی و canGrant/canRevoke. تغییر همچنان با endpoint قبلی و revision و کنترل سرور؛ قبل از مرور دوباره authority خوانده می‌شود. این صفحه ماتریس کامل همه نقش‌ها یا تغییر مجوز سراسری نیست.
- `GET /records/:id/archived-history`: فقط P/G مرتبط با grant فعلی، verified identity و رابطه معتبر site؛ context archived جداگانه به صورت read-only شناخته می‌شود. فهرست حداکثر ۲۰ نوبت، ۲۰ درخواست و ۲۰ برنامه منتشرشده و شمارش هر دسته فقط در صورت داشتن action read مربوط. فقط P خود بیمار با agenda.read شمارش تعهد مالی باز را می‌بیند؛ G بدون مبلغ، تعهد، پرداخت یا اطلاعات مالی. نه بازکردن دسترسی به یادداشت بالینی یا پرونده دیگری، نه امکان ارسال دستور جدید با context بایگانی. پس از restore/scope change نمای قبلی پاک می‌شود. باطل شدن grant، دسترسی را قطع می‌کند.
- M032 و سه GET جدید؛ ۱۷۷ operation اجرایی. از جدول، role یا سیاست production جدید استفاده نشده. تمام commandهای موجود همچنان gate و revision خود را دارند.

## وضعیت درگاه
B07-03P عمداً مستقل و معوق است؛ رابط checkout، دفتر مالی، payee کلینیک یا مطب مستقل و receipt synthetic موجود حفظ می‌شوند. تکمیل سایر گردش‌ها مانع اتصال آینده نیست؛ پذیرش production نیازمند انتخاب PSP، قرارداد و شناسه پذیرنده/تسویه، sandbox، callback/webhook امضاشده و تطبیق مبلغ/شناسه، idempotency و reconciliation، expiry/timeout/duplicate/refund، حفاظت از secret و تست end-to-end دو payee است. تا آن زمان هیچ پرداخت واقعی فعال نیست و تخمین «بدون بازکاری» ضمانت محسوب نمی‌شود.

## ردیابی و گیت‌های باز
| B02 | این مرحله | مانده |
|---|---|---|
| ID-03/04 | صف O، تصمیم و وضعیت متقاضی، evidence synthetic مستقل | D03 واقعی، سند/هویت، provisioning/operator production، چرخه review همه موارد |
| ORG-02 / SYS-01/02 | authority خواندنی هر شعبه، مرور تغییر محدود، deny بین نقش‌ها و workspace | کامل کردن UX ماتریس دسترسی، lifecycle شعبه/عضو و حساب |
| PT-04 / AT-08 | history فقط‌خواندنی P/G در archive، حفظ تعهد قبلی | تسویه، انصراف/لغو/تکمیل تعهدهای قبلی و مدیریت دعوت/لغو در archived، دسترسی صفحه‌بندی تاریخچه کامل تحت D07/D11/D15 |
| سایر P0/AT | [inventory B08-05g](B08-05g-PROVIDER-SERIES-COM.md) مبنا | مقایسه بندبه‌بند با طرح اصلی سه اپ؛ SC/CARE/COM/FIN/OPS و پذیرش عملیاتی هنوز کامل نیستند |

**بعد (B08-06a4، نیازمند تایید مالک):** مرور باقی‌مانده پذیرش P0، به‌ویژه چرخه تعهد قبلی/اختیار حساب و شکاف‌های صفحه اصلی؛ رفع شکاف بدون دور زدن سیاست‌های تاییدشده، سپس B08-06b (security/device/CI/staging/soak). PSP واقعی B07-03P و export P1 مستقل و معوق.

## شواهد اجرا
- PostgreSQL 17 + HTTP/TLS محلی: ۸۰/۸۰ backend، پاسخ موفق ۱۷۷/۱۷۷ DTO wire. آزمون evidence مستقل و recovery اپراتور، جداسازی درخواست متقاضی، مجوز مدیر همان شعبه، سابقه P/G و revoke/restore، deny غیرمجاز و حفظ سوابق.
- cold restore PASS: ۳۲ migration، ۹۱ جدول و ۲۰۰۶ ردیف synthetic fingerprint؛ RLS، roles، migration no-op و restricted access؛ ۷٫۳۷ ثانیه بازیابی محلی (نه RTO).
- ۵۴/۵۴ IAM session/domain، ۷/۷ typed client، ۱۴/۱۴ clinic. generate/check و OpenAPI lint، TypeScript و bundle generated پاس. وب هر سه اپ و Chromium mock چهار نقش P/T/R/M پاس؛ پنل مستقل O از لانچر `--operator-smoke` با HTTPS/PG واقعی محلی، ورود و تایید کلینیک موفق. Android Metro بیمار/درمانگر و Expo کلینیک bundle پاس؛ نه APK/release و نه دستگاه فیزیکی.
- هیچ gateway واقعی، credential واقعی، CI remote، staging، آزمون امنیت مستقل یا انتشار تولیدی انجام نشده است.
