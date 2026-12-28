# B06-02 — Migration اجرایی و حصارهای دیتابیس

**وضعیت: ۲۸ دسامبر ۲۰۲۶ · زیرساخت schema محلی تکمیل و آزمون شده؛ API دامنه و احراز هویت هنوز ساخته نشده‌اند.** مالک ادامه از B06-01 را تایید کرد. مبنا: `55bdfda` (B06-01)، و طراحی B05 در `9d285bb`. فقط داده مصنوعی و محیط disposable.

## ۱. خروجی و مسیرها

| مرحله | SQL اجرایی | نتیجه |
|---|---|---|
| M001 | `001_bootstrap.sql` | بررسی PostgreSQL 17/role و extension؛ schema health و checksum |
| M002 | `002_identity_org.sql` | ۱۶ جدول IAM و سازمان، خدمات، تعرفه |
| M003 | `003_patient.sql` | ۱۰ جدول بیمار، پرونده، رابطه، context و case/team |
| M004 | `004_schedule.sql` | ۱۲ جدول تقویم، guard، GiST occupancy، تاریخچه و درخواست |
| M005 | `005_clinical.sql` | ۱۶ جدول session بالینی، note/goal، نسخه تمرین، نسخه برنامه و outcome |
| M006 | `006_communication.sql` | ۱۱ جدول پیام، فایل، یادآوری و اعلان |
| M007 | `007_finance.sql` | ۹ جدول quote/charge، صندوق، operation، ledger و رسید |
| M008 | `008_operations.sql` | ۵ جدول event/outbox/audit/sync/export؛ تکمیل FK اعلان |
| M009 | `009_policies_invariants.sql` | حداقل مجوز سازمانی و قفل‌های تاریخچه/نسخه/صندوق |
| M010 | `010_schema_ready.sql` | verify 79 FORCE RLS tables و marker؛ بدون seed در migration |

تمام SQLها در [services/backend/migrations](../../services/backend/migrations)، runner در [migrate.ts](../../services/backend/src/platform/db/migrate.ts)، bootstrap admin در [infra/postgres](../../infra/postgres) و تست‌های واقعی در [migrations.test.mjs](../../services/backend/tests/migrations.test.mjs) هستند.

Kysely Migrator از lock/table مجزا در `arama_meta` و migration name مرتب استفاده می‌کند. فایل SQL با checksum SHA-256 در همان transaction ثبت می‌شود؛ mismatch مانع اجرای ادامه است. اجرای مجدد بدون تغییر no-op است. CLI فقط forward/latest و فقط PostgreSQL 17 با URL لوپ‌بک local و کاربر جدا را می‌پذیرد. هیچ down/drop/reset خودکار ندارد. init کلستر با admin محدود به محیط synthetic؛ schema/extension از قبل ایجاد می‌شوند. گیت health فقط پس از marker نهایی 200 است.

**اصلاح فنی اثبات‌شده:** DDL مرجع B05 در `visit_charge.duration_minutes_snapshot` شرط CHECK را به نام ستون ناموجود `duration_minutes` ارجاع داده بود (SQLSTATE 42703). شرط در reference و M007 به `duration_minutes_snapshot > 0` اصلاح شد؛ هیچ تغییر در تصمیم محصول، نوع داده یا API ایجاد نشده است. اجرای آزمایشی ناموفق migration rollback شد و سپس روی کلستر تازه آزمون مجدد موفق بود.

## ۲. دسترسی و زمینه احراز هویت

- همه ۷۹ جدول `arama` از همان migration ایجاد، ENABLE + FORCE RLS دارند؛ ownership با `arama_migration_owner` NOLOGIN، بدون superuser/BYPASSRLS. policy کامل فقط برای migration owner جدا جهت عملیات توسعه و fixture است؛ اتصال backend/worker آن را نمی‌پذیرد.
- `arama_migrator` login محلی جدا، NOINHERIT؛ runtime groups نمی‌توانند owner/policy owner شوند؛ `arama_probe` فقط schema health marker را می‌خواند.
- `arama_policy_owner` NOLOGIN با column grants محدود، fixed search_path، function SECURITY DEFINER بدون dynamic SQL؛ PUBLIC EXECUTE بسته. فقط `arama_api_tenant` اجازه فراخوانی predicate/خواندن ستون‌های مشخص workspace/site را دارد. **هیچ runtime login در bootstrap ساخته نشده است** (test login موقت پس از آزمون حذف می‌شود).
- workspace.read برای T/R/M/F فقط با context و session متناظر، account/membership active، scope و permission واقعی معتبر، site فعال و workspace فعال؛ عدم وجود یا فرم نامعتبر شناسه‌ها، revoked/expired یا site اشتباه → deny. UUID در GUC تنها selector است؛ از کلاینت مستقیم پذیرفته نمی‌شود. B06-03 باید پس از تایید هویت و access token، این دو مقدار را روی transaction همان درخواست با SET LOCAL/set_config(...,true) ببندد؛ پاک شدن بین درخواست‌ها، spoofing و token binding را جدا تست کند. این predicate **به‌تنهایی احراز هویت نیست**.

| خانواده | B06-02 وضعیت | گیت بعدی |
|---|---|---|
| workspace/site | read محدود کارکنان؛ P/G هنوز بسته، بدون owner_account_id | B06-03 projection/auth |
| IAM/ORG/PAT و profile | هیچ runtime DML یا خواندن حساس؛ identity گروه آماده | B06-03 challenge, token/session/context, delegated grants, patient subject/record/team |
| schedule/capacity/private | RLS fail-closed؛ guard/constraint محلی اجرا شده | B06-04 commands, locks, privacy |
| CARE/published/share | RLS fail-closed؛ قفل نسخه، تاریخچه | B06-05 case-bound actions, patient grant |
| COM/attachments | RLS fail-closed | B06-05 participant, share, quarantine |
| FIN/OPS/AUDIT | RLS fail-closed؛ ledger/day/append-only guard | B06-06 commands/roles/policies |
| worker/export/sync | RLS fail-closed؛ export P1 disabled | B06-06 lease/policy/sync |

مدل بیمار مطب شخصی B03 بدون تغییر پیاده شده در schema: `workspace.kind=private_practice`، patient_subject و patient_record مستقل در workspace، care_case، association مجاز و global resource_guard. API ساخت مطب/مراجع هنوز کار B06-03 است. هیچ raw identity/clinical/capacity/finance داده‌ای از role tenant در دسترس نیست. هیچ business route فعال نیست.

## ۳. قیدهای اجرایی

- composite FKهای B05 مرز tenant را enforce می‌کنند. GiST exclusion روی guard global بازه [start,end) از overlap جلوگیری می‌کند. M004 برای هویت‌های موجود backfill و برای practitioner/subject جدید trigger ایجاد guard دارد. ساخت occupancy درست و اتمیک در B06-04؛ صرف داشتن جدول کافی نیست.
- ۱۴ جدول تاریخچه (session rotation, appointment/attendance/booking events, goal/note/outcome, charge adjustment, movements/refunds/receipts/closure, domain/audit) append-only با trigger. FK نسخه جاری note/outcome deferred.
- plan_revision پس از انتشار تغییر محتوایی/حذف ندارد؛ status transition published→ended/superseded با revision افزایشی مجاز. prescription_item فقط در parent draft و با row lock مجاز است؛ انتقال item بین نسخه‌ها منع. exercise_version خصوصی/تاییدشده immutable content، retirement metadata مجاز؛ اعتبارسنجی کامل publish/dose/approved exercise و materialization در B06-05.
- cash_day closed immutable؛ movement insert با row lock cash_day فقط در open. تجمیع refund/ledger، completeness receipt، closure command، currency/policy و ترتیب قفل‌های همه commandها در B06-06؛ در این مرحله runtime write مجاز نیست.

## ۴. شواهد تست و حدود

- Node.js 24.24.0، pnpm 10.32.1، PostgreSQL **17.9 واقعی** در process موقت (باینری embedded-postgres/linux-x64@17.9.0-beta.16؛ dependency پروژه نیست). استفاده از رمزهای تصادفی local، داده کاملاً synthetic، توقف سرور پس از آزمون.
- `pnpm backend:typecheck` PASS؛ `pnpm backend:test` با هر سه URL موقت PASS **۳۴/۳۴ (۰ skip)**؛ شامل M001–003، ارتقا با داده existing و backfill M004 تا M010، repeat no-op، checksum mismatch، درخواست downgrade ممنوع، probe قبل و بعد، metadata owner/RLS 79، negative composite FK، overlap/adjacent occupancy، scope/revoke/inactive site، deny read/write/sensitive fields و assume-role، deferred note current FK، immutable plan/exercise/items, audit/closed day و منع ثبت movement.
- در کلستر تازه جداگانه، `pnpm migrate` M001–M010 را یکجا از صفر با CLI واقعی اجرا کرد؛ اجرای مجدد no-op و آزمون جداگانه probe/API/worker نیز ۱/۱ PASS.
- `python docs/backend/contracts/validate_b05.py` PASS static (79 table / 135 operations / 9 DTO examples). این اسکریپت صرفاً تست ایستا است؛ خروجی runtime جدا در بالا.
- CI config به هر سه credential synthetic و اجرای integration tests به‌صورت sequential به‌روزرسانی شد. خود Docker Compose/GitHub Actions در محیط کنونی اجرا نشده‌اند (Docker موجود نیست). test runner محلی از SQL bootstrap مشترک استفاده کرد؛ psql wrapper Docker هنوز نیازمند smoke واقعی host است.
- EXPLAIN/load/race test واقعی دو تراکنش، full schema upgrade از production snapshot، تمام ۵۵ AT/۵۸۱ role scenario و امنیت کامل، official OpenAPI lint/codegen، backup/restore و deployment اجرا نشده‌اند. mapهای B05 planned باقی می‌مانند؛ تست‌های این مرحله زیرمجموعه‌اند، نه پذیرش محصول.

## ۵. تصمیم‌های اجرایی و گام بعد

- Policyهای granular دامنه در مرحله همان use case فعال می‌شوند؛ به‌جای grant عمومی آزمایشی هیچ runtime access حساس نداریم. seedها صریح و جدا از migration؛ fixture B06-02 حداقلی است، seed کامل B06-07.
- Compose روی PG17 major tag باقی مانده است؛ patch 17.9 در آزمون ثبت و pin سرور production هنوز تصمیم بعدی است. Existing volume B06-01 نیاز به bootstrap مجاز اضافه دارد؛ هیچ پاک‌سازی/تغییر credential خودکار انجام نشود.
- B06-03: IAM/ORG/PAT با OTP mock، hashed sessions/rotation/revoke و context binding؛ workspace مستقل + membership/patient grant/care team، console/negative auth tests و patient-private separation. شروع پس از تایید مالک. راهنمای شروع [HANDOFF](HANDOFF.md) و [backend README](../../services/backend/README.md).
