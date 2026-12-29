# B06-06a — هسته مالی عملیاتی کلینیک (فقط synthetic)

**تاریخ:** ۲۹ دسامبر ۲۰۲۶ · **Migration:** `020_fin_core.sql` · ادامه B06-05b پس از تایید مالک. B06-06 به FIN و OPS تفکیک شد تا هر بخش جداگانه تست و بازبینی شود.

## ۱. API اجرایی و دسترسی

تمام مسیرها زیر `/v1` با context فعال؛ P/G/T و مطب مستقل به دفتر مالی کلینیک دسترسی ندارند. مدیر صاحب کلینیک baseline اختیارهای زیر را دارد؛ پذیرش R فقط grant صریح همان شعبه (بدون انتشار تعرفه)، F موجود فقط grant صریح؛ ایجاد/دعوت نقش F یا سایر مدیران گسترش نیافته. تفویض R تنها با اختیار جاری مدیر و site scope، grant به T منع. هر عملیات دوباره scope/عضویت/مجوز فعال را بررسی می‌کند.

| روش و مسیر | action و رفتار |
|---|---|
| POST `/sites/:id/price-versions` | `finance.price.manage`؛ نسخه جدید تعرفه برای خدمت/مدت/شعبه؛ بدون بازنویسی مبلغ قبلی |
| POST `/price-quotes` | `finance.price.preview`؛ quote محدود به actor/context/branch/service/duration/currency، تخفیف محدود و TTL ۱۰ دقیقه یا پایان نسخه |
| POST `/appointments` | رزرو موجود، `quoteId` اختیاری فقط کلینیک و تک‌نوبت، با اختیار quote؛ مصرف فقط یک بار، نسخه معتبر و scope دقیق؛ بدون quote تعرفه جاری synthetic snapshot می‌شود |
| GET `/appointments/:id/charge` | `finance.charge.read`؛ charge مستقل از حضور/درمان، مبلغ پایه ناشناخته با needs_policy به‌جای صفر، assessed/net/balance به شکل string |
| POST `/charges/:id/adjustments` | `finance.charge.adjust`؛ adjustment جدید با دلیل/سیاست و revision، نه تغییر snapshot |
| POST `/charges/:id/payments` | `finance.movement.receive`؛ دریافت ثبت‌شده نقد/کارت‌خوان، بدون بانک یا انتقال؛ تا مانده قابل دریافت |
| POST `/charges/:id/refunds` | `finance.movement.refund`؛ حرکت منفی مستقل با allocation به یک یا چند payment همان charge/شعبه/ارز/روش؛ مجموع و سقف بررسی می‌شود |
| POST `/charges/:id/corrections` | `finance.movement.correct`؛ اصلاح signed به payment اولیه، همان روش، با دلیل؛ منع نقض خالص یا allocation قبلی |
| GET `/receipts/:id` | `finance.receipt.read`؛ snapshot غیرقابل تغییر |
| GET `/charges/:id/receipts` | `finance.charge.read`؛ صفحه‌بندی رسیدهای charge |
| GET `/cash-days/:id/receipts` | `finance.receipt.read`؛ صفحه‌بندی رسیدهای روز صندوق |
| GET `/sites/:id/cash-days?businessDate=YYYY-MM-DD&currencyCode=IRR` | `finance.cash.summary`؛ صفحه‌بندی و وضعیت/جمع خالص نقد و کارت به تفکیک |
| POST `/cash-days/:id/close` | `finance.cash.close`؛ مقدار واقعی، اختلاف و دلیل، revision و closure یک‌بار؛ بازگشایی وجود ندارد |

POST با Idempotency-Key UUID؛ adjustment/payment/refund/correction/close نیازمند If-Match revision. قطع پاسخ با همان کلید و payload قابل retry است؛ receipt replay ثابت حتی بعد روز بسته/تغییر revision؛ adjustment replay projection مجاز جاری را بازمی‌گرداند بدون اجرای مجدد. کلید یکسان با معنای متفاوت conflict. عملیات ناموجود یا خارج scope پاسخ generic. هیچ API فعالسازی سیاست واقعی یا بازگشایی صندوق ارائه نشده.

## ۲. تصمیم اجرایی محافظه‌کارانه و مرزهای D08–D11

- `synthetic_finance_policy` برای هر شعبه پیش‌فرض **ناموجود/غیرفعال**؛ فقط operator محلی fixture می‌تواند آن را پیش از تست صریح provision کند. ref ثابت `synthetic-fin-v1`، ارز پایه نمونه IRR (نه تصمیم تومان/ریال محصول)، تخفیف سقف basis point روی مبلغ صحیح با floor، سقف هر مقدار ورودی ۱۰^۱۲ واحد نمونه، مبلغ هرگز float/Number نمی‌شود. فعالسازی refund/correction/adjust-after-receipt/close با flag جدا. صرف scope اداری مجوز فعالسازی policy نیست.
- نشر تعرفه current یا آینده تا ۳۶۶ روز؛ timestamp ورودی تا ۶۰ ثانیه گذشته فقط به now clamp می‌شود، نه backdate. overlap نسخه تاییدشده با GiST و قفل price جلوگیری می‌شود؛ تنها کوتاه کردن پایان اعتبار نسخه قبلی بدون اثر گذشته مجاز است. quote غیرقابل تغییر و حتی پس از expiration قابل مصرف نیست. تعویض تعرفه quote قدیمی را نامعتبر می‌کند و charge ذخیره‌شده را تغییر نمی‌دهد.
- بدون سیاست/تعرفه معتبر، رزرو کلینیک هنوز ممکن است اما charge با needs_policy باقی می‌ماند؛ دریافت/adjustment رد می‌شود. هیچ reprice خودکار تعهد قدیمی؛ رسیدگی دستی/assessment بعدی تعهدهای needs_policy در قرارداد آینده نیازمند سیاست صریح است. سری فقط بدون quote واحد؛ برای هر نوبت snapshot مستقل.
- تغییر مدت یا لغو/غیبت charge را review_required می‌کند؛ قیمت/تخفیف قبلی پابرجاست. دریافت و adjustment جدید تا تصمیم سیاست رد؛ برگشت/اصلاح ثبت قبلی فقط با policy و allocation مجاز. هیچ جریمه لغو، درصد جریمه غیبت، void خودکار، محاسبه بیمه یا تسویه درمانگر فعال نیست.
- cash day با اولین movement مجاز در **تاریخ جاری شعبه با timezone ذخیره‌شده** ایجاد می‌شود؛ query صندوق ایجادکننده نیست. هیچ ثبت قطعی گذشته/آینده یا آفلاین، انتقال واقعی، fiscal receipt، tax، payroll، درگاه پرداخت، بیمه یا نمایش بدهی/رسید به بیمار و درمانگر وجود ندارد. شماره `SYN-<date>-<movement UUID>` صرفاً synthetic و نه شماره قانونی. در روز بسته، receipt ثابت قابل خواندن است؛ عملیات جدید منع. بازگشایی ندارد. اصلاح/برگشت در روز جاری طبق policy و مرجع اولیه؛ دفتر روز اصلی بازنویسی نمی‌شود.

## ۳. سازگاری و امنیت دیتابیس

M020 فقط migration جدید: ۸۸ جدول FORCE RLS واقعی در upgrade harness؛ revoke dispatcher M019 از tenant؛ dispatcher جدید `b609_dispatch` مالک no-login/no-BYPASSRLS و search_path ثابت؛ raw table و توابع داخلی در دسترس runtime نیستند. هیچ frontend یا اتصال provider تغییر نکرده. نگاشت مالک کلینیک برای ایجاد جدید و backfill فقط مالک موجود M فعال؛ سایر grantها صریح.

- ترتیب تراکنش: permission/operation claim، ظرفیت/appointment (برای رزرو و تغییر وضعیت)، price lock برای نسخه/quote، lock charge برای هر adjustment/movement سپس lock cash day. closure فقط cash day را lock می‌کند؛ check revision پس از lock. خواندن charge/day با share lock و ledger projection برای سازگاری revision و مجموع.
- قیمت پایه/discount/currency/quote/snapshot و receipt/movement/refund allocation/adjustment/closure append-only؛ FKهای موجود charge/day/site/currency، unique quote consumption, receipt, operation record و day closure پابرجا هستند. Refund/correction تحت قفل charge با سقف مبلغ original-adjusted-minus-allocated؛ charge مستقل از attendance state. پول‌ها integer decimal string، total و ledger در SQL exact arithmetic.
- Receipt و movement و allocations، increment charge/day revision، operation commit، audit و event/outbox در همان تراکنش. `finance.charge.adjusted`، `finance.movement.recorded` و `finance.cash.closed` enqueue به `finance-sync-v1` با شناسه/نسخه حداقلی، بدون مبلغ/داده درمانی در payload. Consumer هنوز اجرا نمی‌شود.

## ۴. شواهد پذیرش

آزمون integration با HTTP handler و PostgreSQL واقعی disposable در `services/backend/tests/zz-iam.test.mjs` (بخش B06-06a). هر مورد فقط synthetic؛ ATهای B05 همچنان برنامه جامع طراحی هستند، پوشش حاضر زیرمجموعه است.

| معیار | پوشش مشاهده‌شده در تست |
|---|---|
| AT-41 | منع بدون policy، سقف تخفیف، quote یک‌بار/نسخه عوض‌شده، snapshot مبلغ قبلی و تعرفه جدید، adjustment مستقل |
| AT-42 | دریافت جزئی نقد و کارت، مانده دقیق، receiptهای مستقل؛ وضعیت نوبت با پول تغییر نمی‌کند |
| AT-43 | concurrent replay یک کلید و رسید ثابت، payload متفاوت conflict، replay پس از بسته‌شدن |
| AT-44 | منبع/روش/charge نامعتبر و سقف correction/refund، race refund و سقف باقیمانده |
| AT-45/46 | جمع هر روش، روز اشتباه رد، stale revision، اختلاف نیازمند دلیل، race payment/close، یک closure و منع بعد بستن |
| AT-47 | منع تاریخی/روز بسته سمت سرور؛ سناریوی آفلاین UI هنوز B07 |
| AT-48 | therapist/private/manager خارج tenant و patient/caregiver deny؛ تفویض/revoke پذیرش؛ cancel mark review و حفظ مبلغ؛ D09/D11 واقعی باز |

نتیجه نهایی: **۶۶ test، ۶۵ پاس، ۰ fail، ۱ skip (Chromium اختیاری)** روی Node.js 24.24.0 و PostgreSQL 17.12. TypeScript build و B05 static validator موفق. تست‌های full lint/OpenAPI، browser E2E، load/security/restore، تولید و تصمیم‌های D08–D11 همچنان باز هستند. DTOهای اجرایی افزوده بر snapshot ثابت B05: price version Ack شناسه priceVersionId، ChargeView reviewRequired و reviewReason، CashDayView closure actual/variance. B06-07 باید parity کامل، client generator و verification را انجام دهد. مسیر recovery عمومی operation status و sync در OPS بعدی است؛ retry receipt همین مرحله اجرایی است.

## ۵. مرحله بعد (نیازمند تایید مالک)

**B06-06b OPS**: role محدود worker، claim/lease/retry و dead-letter بدون secrets، expiry دسته‌ای booking requests، مصرف transactional outbox `notification-v1`، `followup-v1` و `finance-sync-v1` با revalidation/dedupe، operation status/sync مجاز؛ فقط local synthetic. سپس B06-07 contract/client و B07 اتصال اپ‌ها.
