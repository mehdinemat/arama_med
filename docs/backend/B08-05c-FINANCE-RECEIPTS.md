# B08-05c — تکمیل گردش رسید حضوری و هم‌راستایی ظاهر پنل متصل (local/synthetic)

مالک ادامه را بعد از B08-05b در `afa1025` تایید کرد. فقط امکانات synthetic که قبلاً در B06-06a و B07-03 تصویب و سمت سرور اجرا شده‌اند؛ تغییر سیاست پرداخت، درگاه بانکی، settlement، مالیات، داده واقعی و انتشار production در محدوده نیستند.

## تصمیم اجرایی و قرارداد

- مهاجرت forward-only `025_finance_receipt_projection.sql` (M025) بدون جدول جدید یا تغییر داده مالی؛ `b609_receipts` فقط در مسیر GET `/v1/charges/:id/receipts` projection جدید `ChargeReceiptPage` می‌دهد. سایر خواندن‌ها (receipt منفرد و رسیدهای صندوق) و DTO پاسخ mutation همان snapshot immutable `Receipt` هستند. هیچ مسیر API جدیدی وجود ندارد؛ ۱۶۵ operation. OpenAPI و کلاینت typed/generated به‌روز شده‌اند. validator نسخه قبل ممکن است فیلدهای جدید را نپذیرد؛ نسخه سرور و کلاینت باید هماهنگ به‌روزرسانی شوند. readiness به B08-05c وابسته است.
- برای هر رسید: `movementKind` صریح از ledger (payment/refund/receipt_correction)، `chargeRevision`، تاریخ کاری جاری server timezone، مانده قابل تخصیص payment بعد از refund allocation و اصلاح signed، و سه سقف مستقل `refundAvailableMinor`، `correctionDecreaseAvailableMinor`، `correctionIncreaseAvailableMinor` با integer string. cap از charge net/balance و source، محدودیت تراکنش، نوع، policy، مجوز جاری و وضعیت صندوق مشتق می‌شود؛ صفر سقف به معنی عدم امکان فعلی است و از روی علامت مبلغ حدس زده نمی‌شود. رسید refund یا correction حتی اگر مقدار مثبت داشته باشد منبع جدید نیست.
- actionهای قبلی `finance.charge.read`، `finance.movement.refund` و `finance.movement.correct` حفظ شده‌اند. read-only در همان محیط دریافت‌‌ها: نمایش نوع و مانده، سقف عملیات غیرمجاز صفر. T کلینیکی ممنوع، T مالک مطب مستقل مطابق M023 همان اختیار مالک؛ هیچ اعطای مجوز جدید یا انتقال ledger میان workspaceها. فقط fixture اجازه correction را روشن می‌کند.
- snapshot یک page با lock اشتراکی charge و revision؛ readهای چند صفحه ممکن است همزمان با تغییر charge انجام شوند، بنابراین همه revisionها باید با checkout تجدیدشده منطبق باشند. Client mismatch، receipt ID تکراری، currency، charge یا businessDate متفاوت را رد می‌کند؛ read cap هرگز تضمین موفقیت نیست. mutation دوباره نسخه، allocation/receipt origin، مبلغ، policy، method، روز و صندوق را در تراکنش قبلی بررسی می‌کند. بسته شدن صندوق یا تغییر سیاست پس از مرور باعث رد می‌شود.
- M025 همان recovery M024 را برای `finRefund` و `finCorrection` فعال می‌کند (allowlist؛ مجوز lookup قبلی M021 از قبل وجود دارد). marker فقط کلید opaque و operation/context است؛ payload مالی، مبلغ، تاریخ و دلیل persisted نیست. نتیجه نامعلوم، seal/committed و منع replay بعد از reload طبق قواعد B08-04.

## تجربه و مسیرها

| نقش | گردش |
|---|---|
| M/R/F با مجوز و T مالک مطب | صورتحساب → «رسیدهای حضوری» (تازه‌کردن charge + رسیدها) → کارت دریافت اصلی با مانده و سقف‌های مجاز → مبلغ مثبت به ریال و علت → مرور مستقل → ثبت بازپرداخت، اصلاح کاهشی یا افزایشی → رسید جدید server → تازه‌کردن همان charge |
| M/R/F/T مجاز | صندوق شعبه و تاریخ کاری → رسیدهای همین صندوق (فقط خواندنی، بسته یا باز). از کارت صندوق مسیر mutation یا inference نوع حرکت وجود ندارد. |
| بیمار/همراه | مسیر قبلی پرداخت آنلاین synthetic بیمار و رفتار role-gated بدون دسترسی به دفتر حضوری؛ همراه همچنان مجوز پرداخت مستقل ندارد. |

- مقدار، علت، method، receipt ID، اصل movement و revision از snapshot انتخابی freeze می‌شوند. اصلاح مثبت و منفی جدا از یکدیگر انتخاب می‌شوند؛ رقم فارسی/عربی پذیرفته، عدد اعشاری، بیشتر از cap، صفر و علت خالی منع. UI پیش از تایید نهایی هیچ POST mutation نمی‌فرستد؛ هیچ receipt/charge قدیمی ویرایش یا حذف نمی‌شود. پس از commit کنترل‌های قبلی و cache مالی پاک و رسید واقعی نشان داده می‌شود. `checkoutAnchor` صرفاً در حافظه context، بعد از دریافت مجدد همان appointment/charge اجازه reload می‌دهد؛ هیچ storage جدید.
- Web و RN shared: کارت صورتحساب با تعهد، دریافت و مانده، وضعیت و رنگ‌ها/schema مشترک token آراما؛ رسیدها با مبلغ و سقف‌ها، review مستقل، هشدار رنگی عملیات کاهشی، هدف لمسی و contrast کنترل؛ wrap شماره رسید در viewport باریک. این بهبود پنل متصل است نه ادغام پیکسل‌به‌پیکسل همه صفحات demo.
- در این slice بازپرداخت حضوری از **یک receipt payment** انجام می‌شود (API از allocation چند رسید پشتیبانی دارد؛ UI چندمنبعی معوق). اصلاح مثبت/منفی فقط با original payment؛ آنلاین synthetic همچنان گردش فعلی B07-03 را دارد. هیچ داده/حساب مالی واقعی.

## شواهد

- PostgreSQL 17/Chromium محلی: ۷۹/۷۹ backend، ۱۶۵/۱۶۵ HTTP success DTO، ۲۵ migration، ۹۱ جدول، ۱۹۴۶ سطر synthetic در cold restore با fingerprint، RLS/roles/migration no-op؛ ۱۰٫۵۴s محلی، نه RTO. شامل read-only reception caps صفر، revoke، منع cross-workspace/patient، ledger صحیح پس از بازپرداخت/اصلاح، closed/disabled cap صفر، recovery committed و sealed برای دو command، دریافت/برگشت و دو جهت اصلاح در مطب مستقل بدون تغییر خالص آنلاین.
- unit مشترک ۳۳/۳۳؛ refund از source واقعی با رقم فارسی، cancel review، cap، key و revision، ثبت نتیجه نامعلوم correction و reconciliation، mismatch revision و scope روز.
- launcher واقعی disposable PG/HTTPS: ۴/۴ (درمانگر، بیمار خصوصی، بیمار کلینیک، مدیر کلینیک) و native HTTP login دو context؛ بعد از رزرو کلینیک، دریافت ۱۰۰۰۰ ریال نمونه، مرور و لغو مرور بدون POST، برگشت ۲۰۰۰، اصلاح کاهشی ۱۰۰۰، شمارش ۶۰۰۰ با اختلاف ۱۰۰۰- و بستن صندوق، سه رسید immutable در صندوق. این اجرا پیش از آخرین تغییر صرفاً ظاهری/label مراحل بوده؛ کارکرد دامنه و سرور تغییر نکرده است.
- خروجی نهایی: هر سه web build (Vite بیمار/درمانگر و Expo clinic) پاس؛ browser mock ۳/۳ و بررسی bounding box عنوان صورتحساب و کنترل رسید در عرض‌های ۳۹۰ و ۳۲۰ پیکسل (همه سه نقش) پاس. Typecheck و Metro Android JS bundle دو اپ موبایل پاس. ۲۱/۲۱ API client و clinic unit؛ generated bundle check و shared typecheck پاس. OpenAPI generator check، openapi-typescript check و Redocly lint مستقیم با باینری‌های نصب‌شده پاس (wrapper `pnpm lint:openapi` به علت تلاش برای purge node_modules بدون TTY ناموفق بود، بدون نصب/تغییر dependency، دستور معادل مستقیم اجرا شد).

## خروجی و گیت بعدی

B08-05c در محدوده گردش مالی امن synthetic و بهبود UI متصل محلی است. دسترسی دستگاه Android/iOS و Android SDK/Xcode در این محیط وجود ندارد؛ اجرای دستگاه، APK/iOS native، Expo native، accessibility واقعی و CI remote همچنان بازند. parity کامل صفحات demo، زیرمسیرهای authoring/shift/admin و فایل و export نیازمند ادامه B08-05d پیشنهادی پس از تایید مالک‌اند؛ بعد از آن B08-06 گیت تست انتشار/امنیت مستقل/staging/soak و B07-03P واقعی فقط با تایید جداگانه. آزمون محلی مجوز پایلوت/انتشار واقعی نیست.
