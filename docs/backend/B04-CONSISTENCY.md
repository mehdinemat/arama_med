# B04 — طراحی سازگاری تراکنش‌ها و همگام‌سازی

**طرح فنی v0.1، بدون DDL یا پیاده‌سازی** · قیدهای I01–I17 از [B03-DOMAIN](B03-DOMAIN.md) و وضعیت‌ها از [B03-LIFECYCLES](B03-LIFECYCLES.md) مبنا هستند. T03/T04/T08/T09/T11 در [ADR](B04-TECH-DECISIONS.md). PostgreSQL 17 به‌عنوان primary تراکنشی. در B05 نام جدول‌ها، queryها، constraints و migration واقعی طراحی و در B06 با PG واقعی تست شوند.

## ۱. مرز اتمیک عمومی

1. Request auth، derive context از backend، parse/validate DTO، normalize payload canonical. عملیات write با transaction روی **همان connection** و context تراکنشی scoped. no transaction across HTTP networks; هیچ SMS، upload یا PSP call در transaction.
2. Current entitlement و revision را در transaction بررسی کن؛ permission grants/relationship/account-session rows لازم برای mutation با قفل/guard مناسب اعتبارسنجی شوند تا revocation و عمل حساس ترتیب قطعی داشته باشند. Revocation اگر پیش از اخذ/بررسی guard قطعی شده، عمل تازه رد؛ اگر عمل پیش از لغو با مجوز committed، تاریخچه مجاز حفظ. request بعدی همیشه entitlement current، نه stale cache.
3. ادعاهای client actor و workspace تغییر داده را کنترل نمی‌کنند. Claim operation ID در namespace متشکل از actor account + verified context + command kind + key. fingerprint canonical payload/semantics، شامل target/version/requested scope (حذف فقط metadata غیرمعنایی مثل correlationId). UNIQUE scope+key. OperationRecord و business changes همان transaction؛ retry پس از خطای rollback با همان key، conflict در payload متفاوت، duplicate concurrent انتظار/بازگرداندن result قبلی (با re-auth و scope). نسخه منبع را فقط در عمل جدید validate؛ replay یک عمل موفق به خاطر revision جدید failure جعلی ایجاد نکند.
4. lock ترتیب ثابت؛ rule checks و state mutation؛ write event/audit/operation result و outbox در همان transaction. Result به صورت reference/revision/status حداقلی، نه snapshot بالینی گسترده. commit موفق پیش از اعلام 2xx. هیچ event visible قبل commit.
5. برای deadlock/serialization retry کوتاه و محدود روی کل transaction و همان key؛ بدون retry خودکار rule conflict/stale. Lock/statement timeout به failure قابل بازیابی منجر شود. در HTTP timeout نتیجه unknown است، کاربر همان key را پیگیری/بازپخش می‌کند؛ کلاینت هویت outcome قطعی از پاسخ معتبر یا operation status authorized می‌گیرد. Idempotency expiry برای P0: مهلت نگهداری مجاز B05/D15، کلیدهای مالی/clinical تا مدت لازم برای ابطال duplicate (با ref/fingerprint minimal)؛ حذف cache TTL نباید امکان ثبت دوباره دریافت را ایجاد کند. برای receipt/financial commands durable uniqueness محفوظ.
6. همه تعاملات حساس با role DB runtime non-owner و policy context non-forgeable از auth application. در B05 transaction read/write RLS policy, grants و معادل guard ترتیب lock دقیق تعریف شود. ابزار ORM حق تغییر schema/runtime privilege ندارد. Isolation پیشنهادی READ COMMITTED با explicit locks و DB constraints برای use cases تعریف‌شده؛ موارد نیازمند snapshot consistent را query/read-only transaction مناسب، موارد پیچیده تست و در صورت نیاز SERIALIZABLE+retry. نه «همه چیز serializable» بدون ارزیابی، نه SELECT-then-INSERT بدون guard.

```mermaid
sequenceDiagram
  participant A as API
  participant D as PostgreSQL
  participant W as Worker
  A->>D: transaction, auth و operation claim
  A->>D: lock + validate + mutation
  A->>D: audit + operation + outbox
  D-->>A: commit موفق
  A-->>A: پاسخ قطعی یا replay
  W->>D: claim outbox committed
  W->>W: delivery با retry
```

## ۲. تقویم مشترک و جلوگیری از double-booking (I04–I08)

- SCH Appointment متعلق workspace/site/record و practitioner مشخص است؛ به ledger occupancy داخلی برای **هر Appointment active** یک سطر resource practitioner و یک سطر subject (شناخته‌شده) با canonical internal ID و occupied range timestamptz نیم‌باز [start,end) ایمن. Time-block حقیقی practitioner هم همان occupancy lane یا constraint هم‌تراز را اشغال کند. pending booking requests occupancy ندارند. ظرفیت گروهی/اتاق خارج P0.
- پیشنهاد DB backstop: PostgreSQL GiST EXCLUDE بر برابری resource kind/key و overlap range، با btree_gist برای ستون‌های equality؛ partial/exclusion یا active-only occupancy rows (B05 تعیین کند)؛ UI filter scope جزو key ظرفیت **نیست**. UNIQUE appointment+resource جهت عدم ایجاد سطر تکراری. CHECK مثبت start/end/type و consistency lifecycle/occupancy در B05. این فقط overlap ساده را تضمین می‌کند؛ سفر، شیفت و eligibility همچنان business checks زیر قفل لازم‌اند. مراجعه به S04/S05 در ADR.
- جدول/قابلیت guard سراسری با کلید پایدار برای هر practitioner و PatientSubject شناخته‌شده (ایجاد قبل از رزرو/همراه provisioning، نه FOR UPDATE روی نتیجه خالی). تمام writers نوبت/سری/shift exceptions/blocks/travel/identity linking مرتبط باید قفل ردیف همان guardها را بگیرند. برای تغییر rule/price shared site که eligibility یا quote را عوض کند guard/نسخه مرتبط و همان ترتیب acquisition در B05 تعریف شود؛ عملیات طی review تعهدهای متاثر و recheck در publish/commit. قفل cluster-wide Redis لازم نیست.
- ترتیب global guard lock deterministic بر resource category+canonical key (sort prior to lock). عملیات مجوز و idempotency قبل، سپس site/rule guardهای لازم با ترتیب ثابت، resource guards، سپس رکوردهای appointment/series/request و بعد charge/day در صورت نیاز؛ نسخه دقیق lock order در B05 واحد و همه writers رعایت کنند. اگر بعد از lock مشخص شد مجموعه منابع/revision تغییر کرده، unlock با rollback و rediscover/retry محدود؛ گرفتن guard جدید out-of-order ممنوع. تغییر mapping هویت P1: lock old/new subject guards و بررسی برخورد قبل merge؛ P0 provisional identity ناشناخته پوشش تداخل قطعی ندارد، claim خلاف آن ممنوع.
- global scheduler view امنیت ویژه: schema/role/query محدود به resource ref و interval/availability flags. tenant runtime نمی‌تواند occupancy خام سایر tenant را select کند؛ narrow internal DB function یا repository with narrowly granted routines **در همان tx** نتیجه conflict:boolean یا candidate safe windows بازمی‌گرداند. PG function SECURITY DEFINER فقط اگر B05 نیاز اثبات کند، owner کم‌اختیار مختص جنس occupancy، fixed search_path/fully qualified names، no dynamic SQL، revoked PUBLIC EXECUTE، validate actor/scope/appointment eligibility داخل routine و tests secret leakage؛ بدون role superuser/BYPASSRLS عمومی. در error mapping exclusion violation SQLSTATE به generic slot_unavailable نگاشت شود، نام constraint/detail/foreign ID بیرون نرود.
- query پیش‌نمایش از primary read و snapshot محدود، no lock guarantee. در زمان نهایی زیر lock: reauthorize، وضعیت appointment و owner، provider assignment service/site، shift/override، recurrence occurrences، subject/site relation، busy windows (کل سامانه)، travel before+after، constraint backstop. ساعت/zone معتبر. برنامه تکراری با حفظ تمام occurrence candidates و دامنه eligible، اگر یک تداخل حتی میان اعضای همین series، rollback همه. مخفی بودن نام و علت block.
- full shift update/leave/private block under same practitioner guard، scan active appointment impacts masked to allowed scope؛ اگر تعهد متأثر unresolved حتی جدید بعد preview، reject. time buffer travel changes نیز با provider guards و impact review؛ در P0 تغییر policy broad به ازای practitioner/site مورد بررسی، نه silent invalidation.
- appointment status terminal transition، حذف/غیرفعال occupancy آینده و history محفوظ در همان tx؛ booking در گذشته عادی ممنوع، سابقه completed از جدول appointment/event قابل بازسازی. active clinical encounter uniqueness per practitioner (partial unique logical guard) حتی اگر status/time از برنامه متفاوت شود؛ start/end هماهنگ با encounter و role T. Arrival رویداد جدا با role R؛ no payment from attendance.

```mermaid
sequenceDiagram
  participant A as پذیرش شعبه A
  participant B as پذیرش شعبه B
  participant S as Scheduling use case
  participant D as PG
  A->>S: reserve 09:00
  B->>S: reserve same practitioner
  S->>D: lock canonical resource
  D-->>S: A reserve + commit
  S-->>A: confirmed
  S->>D: B recheck after lock
  D-->>S: overlap
  S-->>B: slot_unavailable بدون اطلاعات A
```

این دیاگرام دو درخواست همزمان را منطقی نشان می‌دهد؛ نوبت برنده می‌تواند هرکدام باشد. DB uniqueness/exclusion آخرین محافظ در مقابل خطای application code؛ **هیچ double-booking برای resource شناخته‌شده و قواعد تعریف‌شده در تست قابل پذیرش نیست**. قبول درخواست تغییر و تأیید نوبت جدید، revision و تصمیم، آزاد/اشغال قدیم/جدید همزمان؛ اگر تعارض، اصل نوبت/درخواست pending دست‌نخورده. رصد همزمان lock conflicts بدون log PII.

## ۳. درمان، outcome، نسخه‌های غیرقابل بازنویسی (I09–I11)

- DB مدل published plan + plan revision و item snapshot؛ immutable after publish؛ در P0 **materialize occurrenceهای موثر هر نسخه** زیر یک transaction publish/renew با unique logical revision+item+date، به‌صورت bounded؛ سقف برنامه/occurrence و window در B05 با کاربرد فرانت. past/previous reported occurrences immutable؛ آینده نسخه قبلی superseded و نسخه جدید فعال از تاریخ موثر. محافظ Plan guard + occurrence rows/revisions برای همزمانی publish و report: قفل parent plan before occurrence، recheck current eligibility بعد lock. اگر امروز outcome ثبت شده، rescheduling policy B03 باید آن را حفظ/تعارض را رد کند.
- outcome current per occurrence (unique constraint)، event append-only و current pointer/revision در همان tx، no explicit missing row. Result explicit پنج enum. actor/recorded time و activity date separated؛ old revision conflict و last writer wins ممنوع. اصلاح مجاز history+actor/reason. فرض‌ها درباره مهلت اصلاح و cross-author D07 هنوز به policy واقعی نیاز دارد.
- ProgressSummary read-model از **occurrence set due و اثر نسخه تاریخی** + latest allowed outcome; reported denominator همان تعریف B02، independent+assisted / reported، null when zero. missing/superseded/future جدا. start/done encounter calculation separate. stage هدف بالینی با event writer مجاز و نه trigger گزارش.

## ۴. مالی و صندوق (I13–I14)

- نوع Money داخلی عدد صحیح واحد پایه با currency و precision-safe؛ B05 PostgreSQL bigint یا numeric integer bounded + قرارداد JSON decimal integer string؛ سرور TypeScript bigint/decimal exact arithmetic، بدون Number برای مبلغ و درصد مبلغ (round rule صریح بعد از D08/D09). Amount همان snapshot تعرفه/discount plus ChargeAdjustment؛ ledger movement separate. FKهای charge/site/cashDay/currency مقید، unique receipt number در scope مناسب، immutable ledger/event با محدودیت update/delete runtime؛ source ref برای refund/correction و allocation سازگار.
- هنگام Booking اگر قیمت و policy تایید شده، Quote+VisitCharge snapshot در transaction همان رزرو؛ در عدم تایید سیاست mark needs_policy و منع دریافت واقعی، بدون مبلغ جعلی. cancellation/no_show policy جدا و ممکن است نیاز review مالی داشته باشد؛ cancel clinical مستقل، اگر هزینه تغییر کرد فقط adjustment مبلغ قابل مطالبه. هیچ provider payment واقعی P0.
- receive/refund/correction زیر guard charge (lock charge row؛ مانده، allocations و total پس از lock محاسبه/اعتبارسنجی) و cash day row (state/revision/currency/site)، ترتیب ثابت charge سپس day. یک transaction: signed movement + allocation برای refund + receipt ثابت + current version + audit + operation result. سقف refund net و refs را under same charge lock بررسی؛ two concurrent refund نمی‌توانند overdraw. برای بیش از یک charge/day sorted lock order؛ P0 هر movement یک charge و day. ChargeAdjustment بدون گردش پول نباید خالص صندوق را تغییر دهد. Negative overpayment credit فقط از تغییر هزینه مشروع، نه دریافت اضافی P0.
- Day guard رکورد باز canonical به ازای site/businessDate/currency، closure lock همین row، latest committed movement sums by method و compare expected/actual. هر writer movement ملزم به guard day است. close اگر forecast revision outdated، review مجدد؛ پس از closure، دریافت/اصلاح روز بسته رد. Closure خودش charge lock نمی‌گیرد و صرفاً committed ledger snapshot را می‌خواند، مانع deadlock با receipt writer. تصحیح روز گذشته در روز باز و ref اصلی، بدون تغییر closure. CashDay.revision در هر movement/close increment. site day cutoff و تایید عملی D10. no auto reopen.
- بازگرداندن operation result/receipt به همان actor scope حتی اگر پاسخ HTTP گم شود و کلاینت چند تلاش کند؛ منقضی شدن cache نباید receipt/charge movement دوباره بسازد. audit/error safe (مرجع correlation، نه رقم/نام خارج مجوز).

## ۵. outbox، jobs و delivery (I12/I16)

```mermaid
flowchart TD
  A[domain transaction] --> O[(Outbox: committed event)]
  O --> W[Worker lease claim]
  W --> J[Policy recheck + job]
  J -->|موفق| D[Delivered / ACK]
  J -->|خطای موقت| R[Retry scheduled]
  R --> W
  J -->|پایان تلاش یا خطای قطعی| F[Dead-letter / review]
```

- جدول outbox event with ID, event type, resource ref/revision, workspace/site scope, occurredAt, minimal event payload and auth audience ref; **نه** متن note/OTP/media/raw phone. Event داخل mutation transaction. job schedule with availableAt, attempts, lease owner/expiry, state, last sanitized failure. Claim batch با SELECT FOR UPDATE SKIP LOCKED و update lease و commit؛ lock قبل تماس خارجی آزاد. worker role محدود به نوع job؛ پس از lease expiry retry مجاز. dedup eventId + consumer/recipient/channel/purpose و job key unique.
- at-least-once delivery؛ اگر provider پس از ارسال موفق ولی قبل receipt ack سقوط کرد، بیرونی duplicate ممکن است، از provider idempotency key اگر supported استفاده، otherwise reconcile/limit retry/label uncertain؛ وعده exactly-once بیرونی SMS/push نده. In-app Notification unique key از duplicate منطقی جلوگیری. No sensitive body in push/SMS except code challenge through dedicated short-lived secure adapter، نه log/outbox plaintext OTP؛ رجوع به سند امنیت.
- قبل ساخت/dispatch Notification، membership/relationship/PatientAccessGrant/ShareGrant و consent/preferences current و resource revision, source not canceled/superseded دوباره query شود. deep link بعد auth recheck. worker cannot read global domain content to send; fetch only business-approved minimal resource fields. delivery failure never rollback already committed booking/outcome/payment. Dead-letter alert بدون اطلاعات حساس، retry manual scoped با audit.
- جداسازی DomainEvent (داخلی و اثر قطعی), AuditEvent (حساس و محدود), Notification (recipient-scoped) و Message/Receipt (رفتار گفت‌وگو). هیچ raw event stream به اپ. worker jobs file scanning, appointment reminders, in-app notifications, followup task, export (P1) و maintenance محدود. Outbox processing ترتیب commit globally را فرض نمی‌کند؛ consumer state version-aware، ignore stale event، re-query authoritative current resource.

## ۶. همگام‌سازی و آفلاین (I15/I17)

- Primary پاسخ read-after-write canonical؛ هر view paging و ETag/refresh token scoped به account+context+query+authorization revision. cache فقط account/site/case scope مجاز؛ refresh entitlement در foreground/reconnect و before replay. اگر دسترسی لغو شده، invalidate local projection، جلوگیری replay و logout purge. هیچ global cursor ساده مبتنی بر serial از DB (sequence order لزوماً commit order نیست) یا cache اشتراکی بین tenants.
- P0 notification in-app و bounded re-fetch برای صفحات active (۱۰–۳۰ ثانیه پیشنهادی، jitter/backoff visibility، foreground refresh پس از mutation)؛ عدم polling وقتی background؛ read filters/window/page limit. اگر نیاز آینده delta sync شود، B05 cursor immutable + commit-safe ordering یا snapshot+catch-up با tests no missed events؛ در P0 full bounded projection requery و checkpoint local کافی است.
- UI mutation states draft/pending/confirmed/failed/conflict/unknown-after-timeout. Op key ذخیره scoped قبل send؛ فقط تکرار همان key و payload برای نتیجه نامعلوم، اصلاح آگاهانه conflict با base revision تازه و key جدید.
- policy offline: timer/media approved and preferences local؛ هیچ full DB download، هیچ patient-facing private note cached unreviewed، no write confirmation booking/shift/money/cash offline. نتیجه تمرین (در صورت مجوز و سیاست cache تاییدشده) queue draft با occurrence ref/base revision/local activity date و actor context، token در queue نه؛ هنگام reconnect authenticate، resolve entitlement، validate date/version، user confirmation conflict. در account switch، صف از حساب دیگر قابل استفاده نیست. برای داده واقعی until D14 verified encrypted cache and expiration, P0 production offline sensitive cache ممکن است غیرفعال بماند.
- user-visible semantics «تایید شد» پس از commit و دریافت پاسخ معتبر، نه preflight/notifications/local toast. خطا status code و correlationId برای رفع مشکل، بدنه error sanitized.

## ۷. معیار آزمون طراحی

| سناریو | معیار |
|---|---|
| AT-12/13/14/16/18/21/22/25 | دو اتصال واقعی PG با barriers و دو workspace verified؛ یک موفق/دیگری conflict؛ series fail atomic؛ locking travel/shift/occupancy و generic error؛ rollback بدون outbox/receipt نیمه |
| AT-28/29/31/32/33 | publish و report race، one active outcome, history fixed، same idempotency replay؛ denominator نمونه درست |
| AT-41–48 | signed sums, currency validation، double receipt/retry, caps refund، close vs receive latency، no write-after-close و RLS |
| AT-01/02/03/06/40/49/50/51/55 | revocation و request race؛ replay auth، attachment recheck, stale version, ID enumeration & filtered counters, no foreign lock error leak |
| AT-36/38 | crash worker after claim/after provider success before ack، retry/dedup/uncertain، canceled source invalidate؛ failure delivery no transaction undo |
| AT-53/54 | تست بار مصنوعی / restore consistent appointment/outcome/ledger/audit/outbox، اندازه‌گیری به جای وعده ظرفیت |

این جدول پروتکل آزمون B06–B08 است؛ هیچ query، DDL یا race test واقعی در B04 اجرا نشده است.
