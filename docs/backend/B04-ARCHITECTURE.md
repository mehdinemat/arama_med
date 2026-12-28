# B04 — معماری فنی بک‌اند آراما

**نسخه 0.1 · طرح پیشنهادی برای پذیرش · مبنا: B02 و B03 تاییدشده برای ادامه طراحی، main@feca3b0 · ۲۸ دسامبر ۲۰۲۶**

این مرحله انتخاب فناوری و معماری است، نه پیاده‌سازی. [تصمیم‌های فناوری](B04-TECH-DECISIONS.md)، [سازگاری و تراکنش‌ها](B04-CONSISTENCY.md)، [امنیت، استقرار و آزمون](B04-SECURITY-OPERATIONS.md) و [راهنمای تحویل مدل دیگر](HANDOFF.md) مکمل آن هستند. B05 باید schema/مهاجرت‌ها، قرارداد OpenAPI و تست قرارداد را طراحی کند. B06 اولین سورس واقعی را خواهد ساخت. جزئیات باز B02/D و B03 همچنان برای محیط واقعی نیازمند تصویب‌اند.

## ۱. انتخاب اصلی

**Modular Monolith با NestJS + TypeScript روی Node.js 24 LTS، یک PostgreSQL 17 به‌عنوان منبع حقیقت، REST JSON و OpenAPI، و worker مستقل از process وب برای کارهای پس‌زمینه.** هر دو process از یک codebase/نسخه و دیتابیس تراکنشی مشترک استفاده می‌کنند. هشت مرز دامنه B03 درون یک backend باقی می‌مانند، نه هشت microservice مجزا. انتخاب برای تیم و پایلوت فعلی و صحت عملیات چندنفره است، نه ادعای بنچمارک یا حداکثر مقیاس. نسخه دقیق بسته‌ها و patch دیتابیس با lockfile/آزمون سازگاری و بازبینی امنیت در B06 تثبیت می‌شود.

```mermaid
flowchart TD
  P[اپ بیمار و همراه] --> API[HTTPS API آراما]
  T[اپ کاردرمانگر و مطب] --> API
  C[اپ پذیرش کلینیک] --> API
  API --> PG[(PostgreSQL)]
  API --> OBJ[(ذخیره خصوصی فایل)]
  PG --> W[Worker آراما]
  W --> OBJ
  W --> N[اعلان / SMS]
```

وب بیمار و درمانگر نیز به همین قرارداد API متصل خواهند شد. Worker یک پردازه از همان backend است؛ دسترسی مستقیم موبایل به PostgreSQL، object storage خصوصی یا provider پیامک ممنوع. frontendهای فعلی تا B07 همان fixture-based باقی می‌مانند. API پاسخ معتبر و worker فقط آثار پس‌زمینه را انجام می‌دهد؛ دریافت پیامک/اعلان به معنی ثبت رزرو یا تراکنش نیست.

## ۲. مرزهای ماژول و وابستگی

| ماژول داخلی | مالک داده و command | ارائه به سایر ماژول‌ها |
|---|---|---|
| `identity` (IAM) | account، person، contact، challenge، session، invitation | actor/context احرازشده، verified contact و account lifecycle محدود |
| `organization` (ORG) | workspace/site، memberships/scopes/role grants، خدمات، provider assignment | membership/capability و policy محل؛ نه داده درمانی |
| `patients` (PAT) | patient subject/record/site access، access grant، case assignment مرجع entitlement | record مرتبط، subject ref داخلی به scheduler، case relationship scoped |
| `scheduling` (SCH) | calendar، shift/block، occupancy، appointment، series، request، status events | وقت آزاد mask شده، نوبت/وضعیت مجاز، رخداد تغییر |
| `care` (CARE) | clinical encounter، note/assessment/goal، exercise/version، plan/occurrence/outcome/share | projection برنامه منتشر، پیشرفت و رویداد clinical مجاز |
| `communication` (COM) | conversation، message، receipt، followup، reminder، attachment/link/notification | delivery/attachment workflow و read model scoped به منبع |
| `finance` (FIN) | price version، charge، adjustment، movements، receipts، cashDay/closure | quote و status/summary مجاز مالی، عملیات append-only |
| `platform` (OPS) | transaction context، auth policy support، operation record، outbox، audit، telemetry، export، adapter ports | زیرساخت مشترک؛ بدون دانستن قوانین بالینی/مالی در جزئیات |

B03 مفهوم PriceRuleVersion را در مرز ORG service تعریف کرده است؛ **در معماری B04 مالک write اصلی نسخه تعرفه Finance است** و ORG فقط service/provider eligibility را مالک است. CareCase و care team policy در PAT/خصوصیات رابطه، CARE محتوا/clinical encounter را مالک می‌ماند؛ عملیات provisioning بین این دو به‌صورت هماهنگ. هیچ PatientRecord کامل یا ServiceOffering price raw از برنامه دیگر بازگردانده نمی‌شود.

### شیوه ارتباط داخلی

```mermaid
flowchart TD
  H[Controller / HTTP] --> U[Application use case]
  U --> P[Policy + domain rules]
  P --> R[Scoped repository ports]
  R --> DB[(PostgreSQL transaction)]
  DB --> E[Outbox committed event]
  E --> W[Worker handler]
```

در هر ماژول: transport (DTO/controller) → application (command/query, use case, port) → domain (قواعد مستقل از HTTP و ORM) و infrastructure (repository/adapter) که port را پیاده می‌کند. اجبار به ایجاد لایهٔ بدون رفتار برای هر entity نیست. فقط app service orchestration مجاز به transaction cross-module است؛ ماژول دیگر حق SQL دلخواه برای تغییر جدول مالک را ندارد. استفاده از transaction واحد با UnitOfWork explicit، نه transaction تو در تو در هر service. Query read-model می‌تواند از view/Repository scoped چند جدول استفاده کند؛ هیچ cross-scope join بدون policy. dependency cycle با port/read model یا هماهنگ‌کننده use case حل شود، نه event asynchronous برای invariant حیاتی.

| جریان | orchestration | مرز قطعی |
|---|---|---|
| دعوت و عضویت/سرپرستی | IAM + ORG/PAT | challenge/invite consumption + grant/assignment مجاز + audit/outbox |
| نوبت جدید، تغییر، تأیید درخواست | SCH + ORG/PAT eligibility + FIN quote/charge در صورت سیاست فعال | تمام occupancy/appointment/request refs + history و اثر مالی لازم در یک PostgreSQL transaction |
| شروع/پایان درمان | SCH + CARE + PAT permission | AppointmentEvent/Encounter و latest revision هماهنگ |
| انتشار برنامه / گزارش تمرین | CARE + PAT entitlement | immutable revision/occurrences یا outcome/change history + operation result |
| ثبت وجه/اصلاح/بازپرداخت/بستن | FIN + SCH reference verified | ledger/charge/cash/revision/receipt + operation؛ بدون تماس خارجی در transaction |
| پیام و اعلان | COM + PAT/CARE/SCH visibility | message/permission/history committed؛ تحویل بیرونی async پس از commit |

## ۳. روش چندکلینیکی و مطب مستقل

- یک پایگاه داده منطقی، workspace_id/site_id/patient_record_id/care_case_id روی قلمروهای مربوط، constraintهای هم‌مالک در B05. DB جدا برای هر کلینیک در P0 انتخاب نمی‌شود چون ارتباط subject و practitioner سراسری برای کنترل تداخل لازم است و هزینه و هماهنگی چندDB زیاد می‌شود. در عوض access scopes و Row-Level Security (RLS) بر جدول‌های حساس/tenant-scoped با سیاست واقعی، همراه با کنترل application-level. RLS تنها خط دفاع نیست. جداول identity/control-plane و occupancy سراسری با database privilege خاص و query کوتاه و محدود، نه accessible برای همه tenantها.
- مطب مستقل یک private_practice Workspace با Site و Membership مالک حرفه‌ای است. کاردرمانگر برای ساخت بیمار/پرونده و برنامه/note/message و نوبت مطب نیاز به clinic membership ندارد. tenant مطب با کلینیک مستقل است حتی اگر person مشترک باشد. PatientSubject و PractitionerProfile داخلی به کنترل تداخل کمک می‌کنند؛ cross-workspace identity از کلاینت درخواست/منتشر نمی‌شود. امور مالی مطب خصوصی خارج P0 B02 و در backlog (در صورت نیاز) طراحی جدا می‌شود؛ این محدودیت مربوط به ماژول مالی است نه عملکرد مستقل بالینی/تقویم.
- یک درمانگر ممکن است در سه workspace متفاوت appointment داشته باشد؛ scheduler باید برای همان resource واقعی conflict across all را بفهمد ولی هر نما فقط زمان مجاز/عدم دسترسی خارجی را ببیند. نه کپی داده تقویم بین tenant، نه قفل فقط روی siteId. در [CONSISTENCY](B04-CONSISTENCY.md) طراحی زمان و رقابت آمده است.

## ۴. قرارداد ارتباط کلاینت

- REST /v1 با JSON و OpenAPI (نسخه دقیق OAS/DTO در B05)؛ endpoint کاربردی scoped به view/command، بدون SQL عمومی، بدون endpoint GET /db یا mass assignment. مثلاً read /me و /workspaces، agenda و patient published plan با pagination و projection، command reserve/accept request/publish/outcome/receive/reconcile closure. این نام‌ها مثال خانواده قراردادند؛ endpoint کامل B05.
- Authorization برای native token یا cookie برای web با session transport policy. سرور ActorContext و scope مفهومی B03 را resolve کند؛ workspaceId مسیر/بدنه فقط selector است. actionId ۸۳ مورد از B03 map به endpoint/use case، deny-by-default، whitelist DTO و خروجی explicit. Idempotency-Key برای write اثرگذار، If-Match/current resource revision برای تغییر حساس؛ نتیجه قبلی مجاز بعد retry، اگر access revoked داده برنگردد.
- خطا canonical زبان-independent code، safe message، optional fieldErrors، correlationId، retryable، alternatives فقط scoped؛ کلاینت فارسی‌سازی کند. 401 نشست نامعتبر، 403 برای اقدام شناخته‌شده denied بدون leakage، 404 در inaccessible/unknown منابع حساس، 409 conflict/idempotency mismatch، 412 stale revision، 422 business validation، 429 rate limit، 503 unavailable/retry-after. Status و mapping تست B05، بدون raw SQL/exception یا نام patient/site دیگر.
- DTO نوع‌های B03 stable enums، timestamp ISO با offset/UTC و zone جدا، date-only YYYY-MM-DD، Money preferably decimal-string عدد صحیح/یا محدودیت امن JSON حسب B05 (no JavaScript float)، duration minute، IDs opaque. Pagination bounded, deterministic sort/id, cursor scope + filters signed/opaque و expire; cursor global events نیست. PWA و موبایل حتی اگر نسخه متفاوت دارند از contract stable و feature compatibility پیروی کنند؛ نسخه breaking با version جدید و مهاجرت فرانت.
- projection برای امروز/تقویم/برنامه/پیگیری و صندوق بر اساس owner module، minimal fields from B03. Read-after-write روی primary، refresh data پس از mutation و foreground. در P0 polling محدود برای صفحات فعال (هدف پیشنهادی ۱۰–۳۰ ثانیه، با backoff/jitter و pause در background) و refresh دستی؛ no websocket requirement. Notification صرفاً hint برای reload scoped. B05 مشخص کند کدام view freshness token/ETag دارد؛ از global monotonic sequence بدون تضمین ترتیب commit برای sync استفاده نشود.
- App در صورت network failure نتیجه «در انتظار/نامعلوم» و operation ID حفظ کند، رزرو/شیفت/مالی confirmed محلی ندارد. تمرین/محتوای مجاز device-local cache و queued drafts بعد از refresh permission/version معتبر؛ device timer/garden local P0. worker نمی‌تواند write غیرمجاز کاربر را بدون auth جدید انجام دهد.

## ۵. جای‌گذاری داخل Git monorepo (طرح B06، در B04 ایجاد نشده)

| مسیر | مسئولیت پیشنهادی |
|---|---|
| `services/backend/` | پکیج pnpm مستقل @arama/backend، Node 24، TypeScript strict؛ API و worker entrypoints |
| `services/backend/src/main-api.ts` / `main-worker.ts` | bootstrap جدا، config مشترک، process و role DB مجزا |
| `services/backend/src/modules/{identity,organization,patients,scheduling,care,communication,finance}/` | کد دامنه/transport/application/repository مالک هر حوزه |
| `services/backend/src/platform/` | auth context, policy adapters, db UnitOfWork, idem/outbox/audit/metrics/config, shared primitives (نه کل قوانین domain) |
| `services/backend/migrations/` | SQL-first reviewed versioned migrations، roles/RLS، extensions؛ DB type mappings و seeds synthetic جدا |
| `services/backend/tests/{unit,integration,contract,concurrency,security}/` | tests against actual PG، mocks فقط برای providers/ports; no live patient data |
| `packages/api-contracts/` | OpenAPI versioned/DTO generated artifact، types stable wire؛ هیچ DB type/private content |
| `packages/api-client/` | generated typed client + minimal fetch transport بدون وابستگی backend runtime؛ نسخه npm/local generation مشترک |
| `infra/` | OCI/Dockerfiles، local compose، template staging/prod provider-neutral، runbooks؛ secrets خارج git |
| `docs/backend/` | canonical plan، ADRs، handoff و decision log، B05 migration/API/test matrix |

پکیج‌های services/* در B06 به workspace yaml اضافه شوند؛ CLI commands پیشنهادی pnpm backend:dev، backend:worker، backend:test، backend:migrate scoped. root PWA pnpm build فعلی برای دو وب‌اپ و scripts/stage.mjs حفظ شود؛ چون Turbo با گسترش workspace ممکن است backend را در build عمومی وارد کند، در B06 root script/filters یا task names جدا را بررسی و بدون شکست CI/APK موجود تغییر بدهیم. App کلینیک apps/clinic همچنان npm standalone با package-lock.json و exclusion workspace؛ در B07 API generated client pure JS/TS (dependency-free runtime و انطباق Metro) با نسخه/هش مشترک در generated folder یا پکیج tarball قابل بازتولید، **بدون** تغییر React/Expo یا نصب workspace dependency غیراستاندارد. انتخاب مشخص packaging با smoke test در B06/B07. packages/types و packages/services legacy fixture contract باقی demo؛ عدم استفاده DB به عنوان API DTO.

## ۶. انتخاب الگوی توسعه و مقیاس‌دهی

| وضعیت | تصمیم P0 | نقطه تصمیم توسعه |
|---|---|---|
| API | یک deployable API stateless به اندازه پایلوت (نشست در DB؛ config secret-manager) | افزودن replicaهای API پس از load test، محدودیت connection pool مجموع؛ HA نیاز پشتیبانی زیرساخت |
| Job | process worker جدا، DB-backed transactional outbox/leased job | چند worker رقابت کنترل‌شده؛ Redis/queue broker صرفاً اگر measured backlog/throughput ضرورت نشان دهد |
| DB | یک primary و مدیریت backup/PITR، همه writeهای حساس روی primary | افزایش compute/IO/connection و index tuning اول؛ read replica فقط projection eventual با isolation/scope/revocation بررسی‌شده، نه احراز/رزرو/مالی |
| فایل | object storage خصوصی مستقل و قفل لینک/authorization API، scanning async | stream/download throughput و quota پایلوت اندازه‌گیری؛ CDN تنها برای رسانه عمومی تاییدشده، نه فایل بالینی |
| Realtime | scoped polling و foreground refresh | اگر تجربه کاربری/هزینه polling نیاز واقعی ایجاد کرد SSE/WebSocket scoped with auth/revoke؛ backend transaction unchanged |
| جدا کردن سرویس | ۸ module داخلی با port boundary | بعد از نیاز واقعی عملکردی/امنیتی/تیمی؛ فقط جدا کردن ماژول non-critical async ابتدا، مثل delivery، نه شکستن invariants قرار/پول به saga بدون طراحی جدید |

**شاخص طراحی:** پایلوت پیشنهادی B02: ۵ شعبه، ۵۰ کاردرمانگر، ۲۰۰۰ پرونده مصنوعی، ۳۰ درخواست همزمان؛ p95 پردازش سرور list/agenda و reserve ≤ ۱ ثانیه، هدف نه تضمین. نتیجه شبکه/upload خارج این هدف؛ تست concurrent و isolation مهم‌تر از عدد خام. حجم فایل/منطقه عرضه، SLA/RPO/RTO، provider و بودجه هنوز تعیین واقعی نشده‌اند. [SECURITY-OPERATIONS](B04-SECURITY-OPERATIONS.md) معیار gate و پروفایل sizing پیشنهادی.

## ۷. مرز این مرحله و B05

B04 انتخاب جهت معماری است. B05 باید از B03 و تراکنش‌های B04 اسکیمای فیزیکی (constraints, indexes, roles, RLS policy, migration ordering)، OpenAPI /v1، error/revision/idempotency contract و نمونه payload، mapping permission/endpoint، تست رقابت و security contract، مدل asset states و outbox و مسیر adapter فرانت را تولید کند. B06 قبل از داده واقعی با package pin، migration dry run، tests on real PostgreSQL و provider mocks، طراحی را به سورس تبدیل می‌کند. هیچ deployment یا پردازش داده پزشکی/پولی واقعی در این مرحله انجام نشده است.
