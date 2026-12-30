# B04 — فناوری‌ها و دفتر تصمیم معماری (ADR)

**وضعیت:** پیشنهادی برای تایید مالک محصول؛ مبنای طراحی B05 پس از تایید. تصمیم‌های معماری Txx مستقل از Dهای محصول B02 هستند. انتخاب فنی نیازمند بازبینی نسخه دقیق در زمان پیاده‌سازی؛ بررسی مستندات رسمی در ۲۸ دسامبر ۲۰۲۶ (منابع انتهای سند). این گزینه‌ها نه تعهد ظرفیت‌اند نه مجوز عرضهٔ واقعی.

## معماری و stack اصلی

| بخش | انتخاب پیشنهادی | دلیل مناسب بودن برای آراما |
|---|---|---|
| Runtime | Node.js 24 LTS، نسخه patched pin هنگام B06 | هم‌خانواده ابزار فرانت React Native/TS؛ محیط فعلی Node 24 و repo Node >=22.12؛ LTS رسمی S01 |
| زبان | TypeScript strict | مدل‌های DTO و API client قابل اشتراک با monorepo؛ تفکیک domain/transport از JavaScript legacy |
| HTTP framework | NestJS + Fastify adapter | module/DI/guards/pipes و قرارداد منظم؛ Fastify adapter رسمی S02؛ performance واقعی سنجیده شود |
| Database | PostgreSQL 17 supported minor | تراکنش relational، range/exclusion/locks/RLS موردنیاز، version support رسمی S03–S06؛ PG18 گزینه معتبر، ۱۷ انتخاب محافظه‌کارانه پایلوت |
| SQL access | Kysely + node-postgres (pg)، migration با Kysely Migrator و SQL صریح versioned | typed SQL نزدیک به PostgreSQL، عدم پنهان شدن exclusion/lock/RLS؛ Kysely type-safe query builder S07؛ migrationهای واقعی reviewed/raw برای extension/policy |
| Contract | REST JSON /v1 + OpenAPI از Nest Swagger و generated typed client | interoperability بین React Native/React Web/Expo، documentation & contract tests؛ تولید OpenAPI رسمی S08؛ نسخه دقیق OAS-compatible toolchain B05 |
| Validation | Nest DTO ValidationPipe whitelist + reject unexpected input، class-validator/transformer + explicit domain validators | validation ساختاری S09، جدا از مجوز و invariant؛ schema/request/output strict |
| Auth | opaque server-side sessions + OTP bootstrap با SMS adapter، secure mobile storage و web cookies، step-up برای پرریسک | لغو فوری نشست/عضویت از سرور، عدم dispatch token claims قدیمی، threat controls مطابق S10–S13؛ جزئیات سیاست تولید pending |
| Files | private object storage سازگار S3 API + metadata PostgreSQL + scanning worker + authorized API streaming | فایل بزرگ خارج DB، revoke/محدوده منبع روشن؛ بدون URL عمومی، no sensitive bytes in logs؛ راهبرد فایل S14 |
| Background | PostgreSQL transactional outbox + database job/lease + worker process | atomic event creation و delivery retry without mandatory broker، official row lock/queue semantics S05/S15 |
| Client sync | bounded scoped polling و refresh، cache/operation draft policy | سه UI کوچک، اشتراک امن؛ بدون ترافیک پیچیده/زیرساخت WebSocket روز اول |
| Local infrastructure | Docker Compose برای PG، API/worker اختیاری، mock SMS، S3-compatible test adapter/scanner contract | reproducibility و تست واقعی تراکنش؛ package/runtime versions pin؛ بدون provider واقعی |
| Deployment | OCI image API/worker، ingress TLS، managed PostgreSQL & object storage در منطقه تاییدشده | overhead عملیات کم، backups/PITR official capabilities S16؛ provider/region/cost هنوز انتخاب نشده |
| CI/Tests | pnpm pinned workspace، lint/typecheck، unit+PostgreSQL integration+concurrency+contract، GitHub Actions | repo existing workflow و تست‌های مرحله‌ای؛ secret scanning، negative authorization و regression فرانت |

## ADR Ledger

| ID | انتخاب | گزینه‌های بررسی‌شده | tradeoff / trigger بازبینی |
|---|---|---|---|
| T01 | Modular Monolith؛ ۸ ماژول داخلی، API/worker یک codebase | microservices در ابتدا، backend یکپارچه بدون مرز | اتمیک cross-domain و هزینه عملیات کمتر؛ نیاز discipline boundaries؛ فقط با بار/تیم/نیاز امنیتی سنجیده extract service |
| T02 | TypeScript + Node 24 + Nest/Fastify | FastAPI/Python، Django، .NET، Nest Express | TS toolchain مشترک و قابلیت جذب کد بین appها بدون تکرار DTO؛ زبان‌های دیگر توانمند هستند ولی تغییر toolchain/effect migration بیشتر؛ اگر incompatibility Fastify plugin اثبات شد Nest adapter را بازبینی |
| T03 | PostgreSQL 17 single primary/schema logical | MongoDB document، SQLite device، Firebase direct client، database-per-tenant، PG18 | مسئله نوبت/مالی/رابطه مستلزم multi-row atomicity و constraint؛ PG17 برای maturity/support، PG18 اگر vendor or extension support ترجیح داشته باشد پس از بررسی؛ SQLite فقط local cache test (نه جایگزین integration DB) |
| T04 | Kysely SQL-first + reviewed migrations | Prisma، TypeORM، raw pg تماماً، Drizzle | ORMهای دیگر ممکن‌اند ولی سیاست‌های PG خاص معمولاً SQL دستی لازم دارند؛ Kysely typed queries و SQL کنترل‌شده؛ اگر tooling ناکافی، raw parameterized SQL با همان repository boundary |
| T05 | API REST/OpenAPI به جای GraphQL/direct DB | GraphQL، RPC داخلی، مستقیم provider DB | عملیات و error/revision واضح، سازگاری ۵ فرانت، generated DTO؛ منع overfetch و N+1 با projection/read model؛ GraphQL فقط اگر نیاز واقعی composition بلندمدت پیدا شود |
| T06 | context authorization + RLS دفاع دوم + scoped DB roles | تنها فیلتر frontend/client role، تنها DB RLS، global admin | پیچیدگی policy و tests بیشتر ولی کاهش خطر cross-tenant؛ RLS برای همه sensitive workspace/case tables در release gate، استثناء scheduler narrow و audit؛ no bypass blanket |
| T07 | session opaque revocable + OTP + step-up | JWT stateless طولانی، shared family login، auth managed service | لغو membership و caregiver در درخواست بعد، DB lookups و rate limits هزینه؛ می‌تواند provider هویت معتبر زیر adapter جایگزین شود پس از data/region review؛ account شخصی و subject جدا |
| T08 | locks و exclusion range در PG + unique operation IDs | check-only در app، distributed lock Redis، eventual reservation saga | constraint backstop plus travel/shift checks، single DB transaction؛ محدودیت load در resource مشترک؛ اگر contention بالا ابتدا اندازه‌گیری/tune، نه دستکاری correctness |
| T09 | outbox leased jobs در PG | ارسال SMS قبل commit، external broker Kafka/RabbitMQ/Redis/BullMQ از روز اول | DB queue کوچک برای pilot، at-least-once و retry کنترل‌شده؛ queue جدا اگر DB contention یا lag قابل توجه؛ no exactly-once بیرونی claim |
| T10 | private object storage و streaming authorized | blob در DB، فایل local public، long-lived signed read URLs | کنترل مجوز و کمینه‌سازی فایل، هزینه stream/scan؛ URL کوتاه‌عمر upload فقط در آینده با threat review، download of sensitive media P0 reauth via API |
| T11 | bounded polling + refresh + client operation queues | WebSocket/SSE full stream، offline-first full replication local DB | هزینه requery در صفحات فعال، ولی ساده‌تر و scope محدود؛ اگر freshness target در تست نامناسب شد SSE scoped. no direct posting money/booking offline |
| T12 | worker+API services/backend، pnpm، shared contract/client | backend repo جدا، اضافه کردن Expo به pnpm بی‌مقدمه | مستند و code/version کنار ۳ اپ؛ no frontend break، کلینیک npm مستقل؛ build/test paths تفکیک |
| T13 | Provider-neutral OCI/managed DB/storage co-region | یک VPS همه داده واقعی، K8s/many clouds | dev/staging ارزان با fixture؛ تولید managed backup/role/network و vendor due diligence؛ cluster هزینه/پیچیدگی بی‌دلیل pilot؛ سوییچ در صورت scale/availability target |
| T14 | سخت‌گیری تست/گیت انتشار | اتکا به mock/UI tests | real PG concurrency/security، MFA/retention/policy review gate، load/restore؛ هزینه تست قبل launch نسبت به خطای رزرو/بالینی/مالی قابل توجیه |

## موارد عمداً حذف‌شده از P0

- Redis، RabbitMQ، Kafka، Kubernetes، Elasticsearch، GraphQL gateway، WebSocket/SSE: هیچ‌کدام نیاز ثابت P0 نیست. PostgreSQL indexed bounded search/norm Persian، typed projections، outbox و polling شروع کافی برای آزمایش پایلوت‌اند؛ مقیاس/کارایی باید اندازه‌گیری شود.
- سرویس پرداخت، PSP/بیمه، telemedicine، AI diagnosis، حسابداری مطب خصوصی و تفسیر خودکار درمانی: خارج نیاز نسخه اول؛ بدون اتصال فراخوانی پول واقعی یا ارسال داده بالینی به مدل خارجی.
- انتخاب cloud/vendor، country/data residency، SMS sender/provider، نسخه دقیق npm package/image digest، قرارداد legal/security: داده لازم در B02 باز است؛ پیش از تولید تصمیم و ارزیابی شود.

## مستندات رسمی بررسی‌شده

منابع زیر برای تصدیق قابلیت فناوری و اصول امنیتی‌اند، نه شواهد کارایی یا انطباق پیاده‌سازی آراما. در B06 نسخه دقیق و advisoryها دوباره بررسی شوند. لینک‌ها قابل انتقال به مدل/توسعه‌دهنده دیگرند.

| مرجع | موضوع و استفاده |
|---|---|
| S01 [Node.js releases](https://nodejs.org/en/about/previous-releases) | Node 24 در فهرست LTS؛ نسخه patch نهایی بعد verify |
| S02 [Nest HTTP adapters](https://docs.nestjs.com/http/performance) | adapter Fastify رسمی؛ ادعای performance پروژه از آن استنتاج نمی‌شود |
| S03 [PostgreSQL versioning](https://www.postgresql.org/support/versioning/) | 17 پشتیبانی‌شده در تاریخ بررسی، استفاده از patch نگهداری‌شده |
| S04 [PostgreSQL 17 range types](https://www.postgresql.org/docs/17/rangetypes.html) | exclusion constraint و btree_gist برای overlap baseline |
| S05 [PostgreSQL 17 explicit locking](https://www.postgresql.org/docs/17/explicit-locking.html) | row locks و ترتیب acquisition؛ design scheduler/finance |
| S06 [PostgreSQL 17 row security](https://www.postgresql.org/docs/17/ddl-rowsecurity.html) | RLS و استثنای table owner/BYPASSRLS؛ نیاز roles و tests مستقل |
| S07 [Kysely introduction](https://www.kysely.dev/docs/intro) | query builder TypeScript SQL؛ migration/raw SQL طرح پروژه |
| S08 [Nest OpenAPI documentation](https://docs.nestjs.com/openapi/introduction) | تولید OpenAPI و ضرورت نگهداری schema؛ Swagger UI عمومی پیش‌فرض نباشد |
| S09 [Nest validation](https://docs.nestjs.com/techniques/validation) | whitelist/reject fields؛ domain auth جدا |
| S10 [OWASP Authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) | deny default، validation every request، authorization close to resource |
| S11 [OWASP Authorization Patterns](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Patterns_Cheat_Sheet.html) | policy evaluation/enforcement با context معتبر |
| S12 [OWASP Session Management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) | session expiry، token/cookie boundaries، renewal/revocation |
| S13 [OWASP MFA / OTP](https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html) | TTL/use once/attempts/no plaintext، step-up و recovery |
| S14 [OWASP File Upload](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html) | نوع واقعی، allowlist، quota/size، scan/isolated storage |
| S15 [PostgreSQL 17 SELECT](https://www.postgresql.org/docs/17/sql-select.html) | SKIP LOCKED صرفاً queue-like claims نه general consistent query |
| S16 [PostgreSQL 17 PITR](https://www.postgresql.org/docs/17/continuous-archiving.html) | WAL/base backup و بازگردانی point-in-time؛ آزمون restore الزامی |

## تایید و تغییر

در صورت تایید B04، T01–T14 جهت B05 خواهند بود. اگر provider/market/scale/requirement جدید تغییر دهد، ADR قبلی حذف نشود: status superseded + دلیل + مرجع تصمیم جدید، اثر بر migration/contract/security و تست ثبت شود. این سند هیچ package جدید، DB server، cluster یا حساب خارجی ایجاد نکرده است.

## T15 — قفل هماهنگی تغییر سیاست ظرفیت (اجرای synthetic B06-04c)

در M017، برای جلوگیری از race بین اعمال سیاست سفر/کاتالوگ/لغو eligibility و commit رزرو، advisory lock تراکنشی shared/exclusive در لایه تخصیص فرمان tenant اضافه شد؛ رزروهای عادی shared و همزمان باقی می‌مانند، تغییرات مدیریتی اثرگذار exclusive و پیش از guardهای موجود هستند. جایگزین قید GiST، scope، row lock و revision نیست. گزینه قفل per-site به دلیل درمانگر و travel میان مراکز به تنهایی کافی نیست؛ بهینه‌سازی ظریف‌تر تا اندازه‌گیری contention، lock-order و load به تعویق افتاد. این تصمیم فقط implementation local synthetic است، نه تایید مقیاس تولید. Expiry دسته‌ای scope و deadline مشخص دارد؛ worker دوره‌ای در B06-06 با نقش محدود. شواهد و حدود در [B06-04c](B06-04c-SCHEDULE-ADMIN.md).

## T16 — رخدادهای materialized و cutoff append-only (اجرای synthetic B06-05a)

M018 از snapshot نسخه تمرین و نسخه تجویز برای materialize رخدادهای مستقل در تراکنش publish استفاده می‌کند. cutoff تاریخ اثر و provenance را جدا و append-only ثبت می‌کند؛ snapshot و نتیجه گذشته تغییر نمی‌کنند، فقط رخداد آینده eligible→superseded می‌شود. قفل parent plan گزارش، amend و تغییر نسخه را سریال می‌کند؛ tradeoff: contention در پرونده‌های پرتعداد و سقف materialization فنی ۱۰٬۰۰۰ در هر نسخه، به‌جای تولید تنبل در این مرحله. D07 unresolved: فقط گزارش/اصلاح امروز، اصلاح همان actor/role و جایگزینی/پایان از فردا؛ این guard فنی synthetic است و سیاست واقعی تصویب نشده است. [شواهد و حدود](B06-05a-CARE-CORE.md).

## T17 — رابطه دقیق گفت‌وگو و outbox مرجع‌محور (اجرای synthetic B06-05b)

M019 pair یکتا (case, grant, team assignment) و دو context صریح؛ read/send/replay هر بار رابطه جاری، نه عضویت مرکز. بایت fixture ثابت private در PG فقط برای آزمون تراکنش scan/link/revoke؛ هیچ storage عمومی یا scanner واقعی جایگزین نشده است. Event version و outbox consumer dedupe در تراکنش دامنه، اعلان in-app حداقلی در scope؛ job موعد و follow-up هنوز آماده و بدون lease/dispatch. منبع reminder revision/cutoff و revalidation worker ضروری است. [شواهد و محدودیت‌ها](B06-05b-COM-CORE.md).

## T18 — دفتر مالی append-only و serialization charge/cash day (اجرای synthetic B06-06a)

M020 policy ناموجود به معنی منع عمل مالی؛ تعرفه با قفل shared/exclusive site/service/duration/currency و validity exclusion، quote context-bound و unique consumption. Charge lock کلید serialization دریافت/adjustment/allocations/correction، سپس cash day؛ closure فقط day را lock می‌کند. رسید و ledger و revision و operation commit و audit/outbox در تراکنش واحد، DTO عدد صحیح decimal string؛ replay receipt immutable حتی پس از closure. تغییر مدت یا terminal بدون بازنویسی مبلغ به review_required می‌رود. این ADR فقط implementation synthetic است؛ هیچ سیاست D08–D11 تولید را تایید نمی‌کند. [شواهد و حدود](B06-06a-FIN-CORE.md).

## T19 — lease فنس‌دار، settlement اتمیک و refresh P0 (اجرای synthetic B06-06b)

M021 role runtime worker جدا و فقط سه RPC محدود؛ claim sorted SKIP LOCKED و token تازه ۳۰ ثانیه، attempts<=5 و bounded backoff، stale token deny. Consumer effect و settlement PG در یک transaction، subtransaction rollback failure و sanitized error codes؛ expiry با system_actor و decision/audit همان transaction. Notification/followup دوباره entitlement/source/preference را بررسی می‌کنند؛ financial consumer بدون تغییر ledger. P0 sync همیشه hint مجاز full bounded refetch، نه CDC؛ recovery فقط actor/context و allowlist command plus current resource authority. Audit reader/support و policy تولید به تصمیم جدا نیاز دارند. [شواهد و حدود](B06-06b-OPS-CORE.md).

## T20 — قرارداد اجرایی جدا از طرح B05 (اجرای synthetic B06-07)

T05/T12 REST/typed DTO حفظ شد؛ روش پیشنهادی Nest Swagger از decorator DTO در B04 برای این implementation با تولید OpenAPI 3.1 از AST مسیر/validator controller + allowlist صریح DTO و query mapping **جایگزین** شد. علت: migration/RPCهای synthetic و projectionهای variant واقعاً با B05 اختلاف دارند، نباید API غیرفعال در client تولید شود. هزینه نگهداری response schema/query صریح با CI drift و بررسی request/response actual همه ۱۵۰ route کنترل می‌شود؛ client از openapi-typescript 7.10.1 و Redocly CLI 2.99.0 pin شده استفاده می‌کند. B05 design حفظ، OpenAPI synthetic مرجع اجرا؛ server authority و deny در SQL/controller باقی؛ validation client و error/unknown-outcome بدون retry خودکار. حفظ Expo npm مستقل. [شواهد/گیت‌ها](B06-07-CONTRACT-CLIENT.md).

## T21 — جداسازی حالت آزمایشی IAM از دموی آفلاین (B07-01)

Controller مشترک typed با adapter native bearer/secure refresh و web cookie/CSRF + Web Locks؛ فقط role/context برگشتی سرور، هیچ fallback به داده demo در mode آزمایشی. Expo standalone با bundle deterministic و lock مستقل حفظ شد. Refresh rotation صریح fail-closed، marker غیرحساس وب برای خروج/rotation نامشخص، key در حافظه برای پیگیری همان intent. انتخاب فنی مرحله است، نه سیاست تولید؛ PG/browser و Metro/Expo web آزمون شد؛ device native و runner دستی/CI remote هنوز گیت باز. [شواهد](B07-01-IAM-CLIENTS.md).

## T22 — اتصال scoped core SCH/CARE (B07-02)

پنل آزمایشی مشترک و domain adapter typed؛ intent با scope دقیق و retry صریح همان key؛ حذف projection هنگام تغییر scope/focus؛ preview slot سرور و timezone سایت؛ هیچ دسترسی تازه به پرونده یا clinical note. M022 سه discovery خواندنی محدود و serviceId درخواست نوبت؛ no change در سیاست مصوب. [سند](B07-02-SCHEDULE-CARE-CLIENTS.md).

## T23 — دفتر مستقل checkout و payment destination مبتنی بر مالک نوبت (B07-03)

تصمیم تاییدشده D11: پرداخت آنلاین P self برای کلینیک/مطب مستقل نسخه اول. M023 ledger جدا از صندوق، مالک نوبت از workspace charge، mode snapshot، idempotent intent/receipt و refund under charge lock، net مشترک. T مالک مستقل با workspace.configure و verified؛ T کلینیکی منع؛ F grant-bound. هیچ درگاه/تسویه واقعی، rule hold/expiry و caregiver مالی تایید نشده. [سند و شواهد](B07-03-COM-FIN-OPS-CLIENTS.md).
