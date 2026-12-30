# B08-01 — اعتبارسنجی یکپارچه و بازیابی محلی (synthetic)

**وضعیت:** انجام‌شده در محیط محلی، ۳۰ دسامبر ۲۰۲۶. مبنا: main@8409d91 (B07-03، M023). این سند و تست‌های همراه در commit همین مرحله‌اند؛ وضعیت همگام‌سازی GitHub باید جداگانه احراز شود.

## تصمیم مالک و حدود

مالک صریحاً اعلام کرد درگاه بانکی فعلاً آماده نیست. B07-03P (کشور/PSP، merchant، sandbox، webhook، idempotency بیرونی، reconciliation/settlement و refund واقعی) به بعد موکول شد. این تصمیم اجازه عبور به **آزمون محلی B08-01** است، نه حذف گیت مالی، تغییر D11، اجرای پایلوت واقعی یا انتشار. پرداخت ساختگی دو مالک (کلینیک و مطب مستقل) دست‌نخورده باقی می‌ماند؛ انتقال وجهی انجام نشده است. API همچنان فقط development/test و loopback؛ production/staging و credential واقعی پذیرفته نمی‌شوند. هیچ migration یا route جدیدی اضافه نشده است.

## تغییرات و شواهد قابل تکرار

| مورد | معیار و نتیجه |
|---|---|
| B08-01-A: race checkout | برای هر یک از دو مالک، دو intent مستقل برای یک charge هم‌زمان confirm شدند: دقیقاً یک موفق و یک 409، replay همان کلید همان نتیجه، تنها یک رسید پرداخت synthetic، بدون money_movement واقعی؛ کاربر context دیگر اجازه confirm ندارد. تست قبلی cash/day close، revision، refund، revoke و scope نیز دوباره اجرا شد. |
| B08-01-B: isolation / burst | ۲۴ درخواست HTTP واقعی loopback به checkout با حساب و context ترکیبی: دقیقاً ۱۲ مجاز و ۱۲ رد با 404، DTO مطابق قرارداد؛ p95 معادل 198.1ms و max برابر 201.7ms در این اجرای محلی. این فقط smoke کوچک با pool محدود است، نه تست ظرفیت/latency تولید، SLA یا تست شبکه واقعی. |
| B08-01-C: cold recovery | ساخت cluster تازه PostgreSQL 17.12، credentialهای تصادفی و داده مصنوعی مراحل قبلی، shutdown کامل، کپی cold snapshot و بازیابی در data directory و port مستقل. ۲۳ migration، ۹۱ جدول arama و ۱۹۰۶ ردیف fixture با fingerprint کامل مقایسه و مطابق؛ وضعیت RLS و نقش‌ها و checksum migration برابر، migration اجرا مجدد no-op، probe read-only و access مستقیم نقش‌های محدود منع شد. زمان بازیابی محلی 5.67s؛ نه RTO/RPO تولید. فایل پشتیبان آزمایشی پس از stop حذف شد، هیچ dump یا رمز در Git ثبت نشد. |
| B08-01-D: regression | ۷۳/۷۳ backend/PG/HTTP/Chromium، صفر fail / skip؛ ۱۶۳/۱۶۳ success DTO روی HTTP و ثبت تمام routeها؛ OpenAPI/generated check + Redocly lint پاس؛ ۷/۷ تست api-client و ۱۳/۱۳ تست session + typecheck/bundle parity پاس. |
| B08-01-E: frontend regression | build مجدد وب بیمار و درمانگر، typecheck موبایل بیمار و درمانگر، ۱۴/۱۴ تست کلینیک، Expo web export و ۳/۳ browser fixture smoke (بیمار/درمانگر/کلینیک) پاس. این تست web UI با API fixture است، به‌جای تست HTTP/PG واقعی یا دستگاه native نیست؛ device/launcher همچنان باز. |
| B08-01-F: CI | مسیر تغییرات سه اپ موبایل/کلینیک به triggers workflow افزوده شد؛ workflow جدید هنوز در GitHub اجرا/تأیید نشده است. |

## اجرای مجدد

Node.js 24، dependencyهای نصب‌شده مطابق lockfile (pnpm نسخه قفل‌شده مخزن) و یک نصب کامل PostgreSQL 17 محلی با extension موردنیاز، کتابخانه‌های اجرایی، کاربر OS غیر root و Chromium لازم‌اند. مسیرها را به نصب خود تغییر دهید. این فرمان هیچ DB URL بیرونی نمی‌پذیرد و فقط cluster خودش را ایجاد می‌کند؛ به production یا نسخه پشتیبان production متصل نکنید:

```sh
# از ریشهٔ repo؛ پس از نصب وابستگی‌ها
export ARAMA_PG_BIN=/path/to/postgresql/17/bin
export ARAMA_TEST_BROWSER_BINARY=/path/to/chromium
pnpm backend:rehearse
# اجرای مستقیم همان runner بدون فراخوانی package manager:
# node services/backend/scripts/rehearse-recovery.mjs
```

اسکریپت: [services/backend/scripts/rehearse-recovery.mjs](../../services/backend/scripts/rehearse-recovery.mjs). اجرای کامل واقعی test پیش از backup و verify روی restore انجام می‌شود. فقط فایل‌های موقت خصوصی و cluster ساختگی؛ cleanup بعد از shutdown. cold copy فقط در PostgreSQL هم‌نسخه و بدون tablespace بیرونی آزمون شده است؛ جای WAL/PITR، snapshot آنلاین یا pg_dump/pg_restore تولید را نمی‌گیرد. رمزهای تصادفی، fingerprint مقادیر و داده fixture به عنوان artifact منتشر نمی‌شوند.

## گیت‌های باقی‌مانده و نقشه ادامه

- **B08-02 (پیشنهاد مرحله بعد پس از تایید مالک):** تکمیل parity گردش اصلی سه اپ با پنل synthetic، بررسی dev launcher/transport، وضعیت شبکه قطع/بازگشت، نشست و عدم replay، انجام device smoke واقعی Android/iOS/Expo با حساب ساختگی؛ CI remote و وضعیت push را تأیید کنید. در صورت نبود device ثبت blocker، نه ادعای قبولی.
- **B08-03 (پیشنهاد):** مرور امنیت مستقل، load/soak واقعی در محیط staging مصنوعی مجاز، سنجه‌ها و هشدارها، runbook incident و process واقعی پشتیبان رمزدار خارج میزبان، retention/PITR، restore روی زیرساخت منتخب و هدف RPO/RTO تصویب‌شده؛ SMS/storage/scan/notification provider و policyهای باز طبق HANDOFF. محیط و داده واقعی هنوز مجاز نیست.
- **B07-03P (تعویق به درخواست مالک):** پس از آماده شدن PSP، موارد merchant جداگانه کلینیک و مطب، webhook معتبر، state machine، receipt/ledger/reservation، معکوس‌سازی و reconciliation با sandbox؛ سیاست همراه، پرداخت اجباری/بیعانه، refund و تسویه پس از تایید. هرگز simulator را به production منتقل نکنید.
- **B08 release/pilot:** منوط به closure تمام گیت‌ها و تایید صریح، سیاست‌های باز D03–D15 و بررسی قانونی/امنیتی و عملیاتی، دستگاه واقعی، CI remote و PSP یا تصمیم صریح مالک برای یک release بدون پرداخت آنلاین. این مرحله هیچ‌کدام را تصویب یا اجرا نکرده است.
