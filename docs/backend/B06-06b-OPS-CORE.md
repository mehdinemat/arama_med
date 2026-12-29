# B06-06b — هسته عملیات پس‌زمینه، بازیابی و refresh (synthetic)

**تاریخ:** ۲۹ دسامبر ۲۰۲۶ · migration `021_ops_core.sql` · پس از تایید ادامه مرحله FIN توسط مالک. این مرحله local synthetic است؛ نه اتصال اپ‌ها، نه انتشار واقعی.

## ۱. Worker اجرایی

`services/backend/src/main-worker.ts` با `ARAMA_WORKER_URL` اختیاری به مسیر job-worker وارد می‌شود؛ بدون آن رفتار probe-only قبلی حفظ می‌شود. URL فقط loopback، دیتابیس disposable `arama_dev/test` و نقش `arama_worker_runtime` با رمز متمایز مجاز است. `bootstrap-worker.sql` نقش NOLOGIN اولیه را با عضویت محدود در `arama_worker` ایجاد می‌کند؛ opt-in login جدا در Compose یا توسط admin محلی. IAM secret و credential API برای worker لازم نیست. حجم موجود: admin مجاز یک بار bootstrap-worker را اجرا و رمز مصنوعی متمایز را جدا provision می‌کند؛ رمز یا داده واقعی هرگز در Git.

سه RPC با owner غیرقابل login و بدون BYPASSRLS و search_path ثابت؛ worker به جدول، dispatcher tenant، owner role، متن پرونده/پیام، تماس یا payload مالی دسترسی ندارد:

| RPC | رفتار |
|---|---|
| `b610_worker_claim(worker UUID,limit)` | ۱–۲۰ job مجاز، sorted `FOR UPDATE SKIP LOCKED`، lease ۳۰ ثانیه، token تصادفی تازه و attempts+1، فقط UUID job/token در پاسخ؛ commit مستقل |
| `b610_worker_execute(worker UUID,job UUID,token UUID)` | lease owner/token/expiry و consumer allowlist دوباره بررسی؛ lock job؛ اثر مشتق و settlement همان تراکنش؛ پاسخ done/retry/dead/stale |
| `b610_worker_expire(limit)` | ۱–۱۰۰ درخواست pending با deadline سپری‌شده، row lock و skip locked؛ expiry/decision/audit و notification trigger اتمیک، بدون رزرو/لغو نوبت |

Cycle پیش‌فرض هر ۵ ثانیه: expiry حداکثر ۲۰ و claim حداکثر ۵؛ اجرای sequential، stop graceful، leaseهای استفاده‌نشده منقضی می‌شوند. `--once` یک cycle و close. دو worker روی اتصال واقعی رقابت می‌کنند؛ lease منقضی reclaim با token تازه و رد worker/token قبلی. سقف ۵ attempts، backoff ۵، ۱۰، ۲۰، ۴۰ ثانیه (سقف کد ۳۰۰)، exhausted یا source نامعتبر/unsupported به dead. مصرف کننده ناشناخته خودکار claim نمی‌شود، health آن را در صورت کهنگی degraded نشان می‌دهد. Error فقط class ثابت و امن (`consumer_failed`, `unsupported_source`, `attempt_limit`)؛ SQLERRM، recipient، token، body یا مبلغ log نمی‌شود. خطای داخل consumer subtransaction اثرهای جزئی را rollback می‌کند؛ خطای اتصال/timeout یا abort قبل settlement از مسیر lease بازیابی می‌شود. هیچ تماس خارجی انجام نمی‌شود و ادعای exactly-once بیرونی وجود ندارد.

`booking_decision` اکنون system_actor دقیق `synthetic-expiry-worker` را برای expiry سیستم با دو actor انسانی NULL می‌پذیرد؛ تصمیم انسانی قبلی همچنان هر دو actor را لازم دارد. تاریخچه append-only و منحصر به یک decision حفظ شد. هیچ سیاست لغو، جریمه، تایید خودکار یا موعد جدید تعریف نشده؛ فقط deadline ذخیره‌شده.

## ۲. Consumerهای synthetic و کنترل دسترسی دوباره

| Consumer | اثر |
|---|---|
| notification-v1 | اعلان‌های فوری M019 را دوباره fanout نمی‌کند؛ فقط exact recipient/context اعلان موجود، source revision، grant، role و ترجیح جاری را دوباره بررسی و یک delivery_attempt درون‌اپ ثبت می‌کند. کار موعد reminder: بررسی source appointment/plan و cutoff، creator/context و in_app preference تحت lock؛ فقط scheduled revision جاری به delivered (rev+1) و یک اعلان می‌رسد. لغو/تغییر/لغو رضایت/opt-out → عدم تحویل؛ reminder جاری نامعتبر cancelled. اعلان تحویل‌شده پس از تغییر منبع/لغو entitlement از read پنهان است. |
| followup-v1 | message ورودی به participant دقیق T در case؛ outcome نسخه جاری و assignment جاری؛ publish فعال آخرین نسخه plan. task فقط برای assignment و context موجود در زمان event و هنوز مجاز. dedupe `assignment_id,source_kind,source_id`؛ task دستی/بررسی‌شده بازنویسی نمی‌شود. renewal فقط یادآوری بررسی برنامه در روز پایان نسخه (نیمه‌شب محلی، fixture)، بدون تمدید درمان خودکار؛ منبع planId طبق مدل فعلی یک task per assignment، نسخه‌های بعد task پایان‌یافته را دوباره باز نمی‌کنند. |
| finance-sync-v1 | بررسی مرجع مالی commit‌شده و نسخه/شعبه از منبع؛ settlement تنها به معنای آماده بودن re-fetch projection، بدون تغییر مبلغ، پرداخت، ارسال رسید یا stream مالی. مانده و صندوق همیشه از ledger جاری محاسبه می‌شود. |

Outbox حداقل reference/event/type/revision دارد. هیچ SMS/push/email، storage/scan واقعی، retention، بازپخش خودکار dead-letter یا delivery provider به آن افزوده نشده. اصلاح policyهای D12/D14/D15 و زمان‌بندی/دریافت واقعی همچنان گیت تصمیم محصول هستند.

## ۳. API بازیابی/refresh

همه زیر `/v1`، session و X-Context-Id معتبر، عدم access نتیجه 404 بدون افشای موجودیت:

| مسیر | نتیجه و محدوده |
|---|---|
| GET `/operations/by-key/:clientKey?commandKind=finPayment` | کلید UUID و commandKind ثبت‌شده در operation_record؛ فقط actor/context اصلی و entitlement فعلی مجاز به نتیجه؛ fingerprint، input، body، actor دیگر بازنمی‌گردد. |
| GET `/operations/:operationId` | همین کنترل‌ها؛ فقط `operationId,state:committed,resourceId,revision?`؛ عدم نتیجه یا commit نشده 404، نه مجوز retry با کلید جدید. |
| GET `/sync?projectionKey=agenda` | `contextId,refreshRequired:true` بعد scope و action check؛ full bounded re-fetch با endpoint دامنه؛ نه CDC، نه global cursor، نه تضمین cache پس از revoke. |
| GET `/operations/health` | O context فعال فقط، state ok/degraded بر پایه job dead یا overdue/expired؛ بدون count/ID/error payload. سلامت زیرساخت /health/ready جدا است. |

محدوده lookup عمداً allowlist است: FIN quote/price/adjust/payment/refund/correction/close، SCH appointment/request/shift/exception/private block/expiry، CARE plan/goal/outcome/note/exercise، COM conversation/message/followup/reminder/notification/preference و record/case mutation منتخب. commandKind همان نام داخلی ذخیره‌شده (مانند `schBook`, `careOutcomeReport`, `comMessageSend`, `finPayment`)، نه URL یا حدس client. مقدار revision اصلی commit است؛ اگر resource تغییر کرده client re-fetch می‌کند. receipt بازیابی ثابت است. action اصلی + رابطه منبع و grant جاری rechecked؛ unknown/unimplemented deny. عملیات self (IAM بدون context)، onboarding/review/invitations/catalog/attachment/share و سایر انواع پیچیده هنوز lookup عمومی ندارند؛ retry همان endpoint با کلید فعلی و permission قبلی محفوظ است. B06-07 باید نگاشت نام همه commandها/DTO parity و تست ماتریس را تکمیل کند؛ هر مورد بدون revalidation معتبر همچنان deny بماند.

کلیدهای refresh: workspace, records (P/G فقط پرونده خود، نه directory), agenda, booking_requests, catalog, plans, outcomes, notes, conversations, reminders, followups, notifications, finance.charges, finance.cash, finance.receipts. هر کلید با action مجاز دامنه، role و context جاری کنترل می‌شود؛ hint فقط کاربر مجاز را به endpoint موجود هدایت می‌کند. B04 مدل P0 full bounded requery، cursor commit-safe دوره آینده و checkpoint محلی client؛ server نه raw stream منتشر می‌کند و نه policy epoch اختراع می‌کند. Client integration هنوز B07.

`/audit` scoped read نیازمند mapping resource/site و reviewer policy (audit_event فعلی site صریح برای همه انواع ندارد)، `/operations/support-cases` نیازمند workflow هدف/زمان/authority مصوب؛ هر دو فعلاً fail-closed. audit append-only و worker attribution اجرایی است؛ نه read عام مدیر/اپراتور و نه break-glass.

## ۴. شواهد آزمون

- Node.js 24.24.0، PostgreSQL 17.12 disposable، اجرای fresh M001–M010 + upgrade M011–M021، checksum/idempotency، ۸۸ جدول FORCE RLS. **۶۹ تست: ۶۸ پاس، ۰ fail، ۱ skip (Chromium اختیاری)**. TypeScript build و B05 static validator پاس.
- تست‌های واقعی در `services/backend/tests/zz-iam.test.mjs` (B06-05b تکمیل OPS، B06-06a recovery و B06-06b اختصاصی)، و unit config/worker در `worker-providers.test.mjs`. دو اتصال مستقل PG، retry واقعی با fault injection owner-only و rollback reminder/notice قبل settlement، backoff، تحویل یکتا، stale token، crash/reclaim، dead/attempt limit، نقش worker deny raw/owner/cross-RPC، expiry همزمان و یک decision سیستم، درخواست آینده untouched، FIN events done بدون تغییر ledger، by-key/by-id actor/context، deny پس از revoke، health O/degraded.
- نگاشت پذیرش محدود: AT-36/37/38 (delivery، reminder، task مستقل؛ fault rollback و suppress/revoke)، AT-43 (financial recovery)، AT-49/50/51 (scope/re-fetch hint و operation recovery سمت سرور، نه E2E اپ)، AT-52/54 (actor/audit write و health حداقلی؛ audit read، security review/restore باز). AT-39 scan/provider واقعی، AT-53 load و full matrix B05 هنوز گیت‌های جدا. D05 expiry worker synthetic تکمیل؛ D12/D14/D15 واقعی تایید نشده.

## ۵. مرحله بعد (نیازمند تایید مالک)

**B06-07 — هم‌ترازی قرارداد و کلاینت**: OpenAPI official lint، route/schema/DTO runtime parity و allowlist command/projection mapping، typed packages/api-contracts و packages/api-client، پوشش گسترده authorization/negative/recovery tests، seed مصنوعی و دستور اجرا. پیش از B07 نتیجه browser E2E و محدودیت‌های P0/تصمیم‌های باز بازبینی شود. سپس اتصال سه اپ موبایل و دو وب. هیچ تغییر فرانت در B06-06b.
