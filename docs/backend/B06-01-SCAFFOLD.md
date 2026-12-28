# B06-01 — تحویل اسکلت اجرایی بک‌اند و زیرساخت توسعه

**وضعیت:** مرحله اول پیاده‌سازی، پس از تایید B05 برای ادامه توسط مالک. مبنا main@9d285bb. این تحویل به معنای API عملیاتی درمانی، دیتابیس ۷۹ جدولی یا انتشار واقعی نیست.

## ۱. خروجی کد

[راهنمای اجرا و تست](../../services/backend/README.md)

| بخش | خروجی |
|---|---|
| پکیج مستقل بک‌اند | services/backend، TypeScript strict/NodeNext و decorators، workspace pnpm؛ build جدا |
| API | main-api.ts + app.ts، NestJS/Fastify، فقط GET /health/live و /health/ready؛ prefix /v1 ولی هیچ business route |
| Worker | main-worker.ts، حلقه ترتیبی abortable و --once، وضعیت اتصال؛ no jobs/outbox/provider calls |
| config | env معتبر، Node 24 runtime، local-only development/test، loopback، URL فقط arama_dev/arama_test با arama_probe و credential محلی، bounded pool/timeout؛ reject production، remote URL/owner role و query override |
| DB probe | Kysely/PostgresDialect + pg pool، SELECT 1 و shutdown؛ بدون application schema، unavailable متمایز از live |
| HTTP | correlation ID تصادفی سرور، no-store و nosniff، no CORS، no raw exception/secret/body در logs/errors؛ no dummy 2xx business routes |
| mock ports | fake notification فقط شناسه fixture و bounded in-memory private asset، نه SMS/object-store واقعی یا download API |
| infra | infra/compose.dev.yml، PostgreSQL 17 محلی loopback، admin فقط bootstrap، probe بدون superuser/BYPASSRLS/CREATE و default read-only، .env.example بدون مقدار secret |
| CI | .github/workflows/backend-checks.yml، Node 24 / pnpm lock، typecheck و تست علیه DB تست یکبار مصرف با password تصادفی و cleanup؛ بدون deploy |
| حفاظت فرانت | apps/clinic و سورس/نسخه‌های مستقیم اپ‌ها دست‌نخورده، root build از پکیج backend مستثنا؛ workspace engine نصب >=22.12 برای CI Android Node 22، runtime بک‌اند Node 24 |

## ۲. نسخه‌های تثبیت‌شده

| مؤلفه | نسخه |
|---|---|
| Node.js اجرا شده | 24.24.0 |
| pnpm ایجاد lockfile | 10.32.1 (pin موجود مخزن) |
| NestJS common/core/platform-fastify | 11.2.15 |
| Fastify | 5.12.10 |
| Kysely | 0.29.10 |
| pg | 8.23.1 |
| TypeScript | 5.9.3 |
| reflect-metadata / rxjs | 0.2.2 / 7.8.2 |
| PostgreSQL هدف local / اجرا شده | 17 / 17.9 |

package.json و pnpm-lock.yaml نسخه‌ها را ثبت می‌کنند؛ Compose تگ 17 فقط برای development/CI (minor متغیر) است، نه artifact production. اجرای واقعی B06-01 با prebuilt PostgreSQL 17.9 از بسته آزمایشی ثالث @embedded-postgres/linux-x64@17.9.0-beta.16 در فضای موقت انجام شد، نه dependency پروژه یا تصویر production؛ Docker برای اجرای Compose در محیط فعلی در دسترس نبود. هیچ PostgreSQL خارجی یا cloud account استفاده نشده است. importers قدیمی lockfile تغییر نکردند؛ pnpm به دلیل اضافه شدن @types/node نسخه 24، تعدادی snapshot قدیمی dependencies نوعی Node را دوباره resolve کرد. سورس و lock مستقل کلینیک تغییر نکرده‌اند.

## ۳. شواهد اعتبارسنجی

| بررسی | نتیجه واقعی |
|---|---|
| pnpm install --filter @arama/backend --frozen-lockfile | PASS با lock جدید |
| TypeScript build + typecheck | PASS |
| Node test suite (قبل از تست PG) | 24/24 PASS |
| تست کامل با PostgreSQL واقعی 17.9 | 25/25 PASS، 0 fail، 0 skipped؛ role check واقعی، readonly default و عدم privilege CREATE/superuser/BYPASSRLS، HTTP readiness و worker cycle |
| Smoke واقعی entrypoints | live 200، ready 200 با PG، worker idle_database_available؛ هر دو بسته شدند |
| اجرای مجدد بعد از ادامه گفتگو | 24 PASS، 0 fail، 1 skipped؛ PostgreSQL موقت از اجرای قبلی وجود نداشت |
| نبود DB / وضعیت خطا | health/live 200، health/ready 503؛ config fail-closed؛ مسیرهای /v1/me /v1/appointments /v1/operations/health برابر 404؛ no raw error data |
| Turbo dry run root build | backend task خارج، وظایف موجود فرانت حفظ |
| full root pnpm build | PASS، هر دو وب‌اپ patient/therapist typecheck و Vite build، خروجی stage؛ 2/2 task موفق؛ ابزار pnpm 10.32.1 از shim Corepack |
| Compose/workflow YAML & shell syntax | parse و sh -n موفق؛ Docker Compose و GitHub workflow هنوز در این محیط اجرا نشده‌اند |

تست PG با username arama_probe در DB محلی arama_test، port loopback موقت، رمزهای تصادفی synthetic و بدون جدول واقعی انجام شد. fixture و password خارج از Git باقی ماندند؛ سرویس موقت بعد از تست متوقف شد. در اجرای بعدی بدون PostgreSQL، یک تست integration صریحاً skipped می‌شود؛ ۲۴ تست دیگر قابل اجرا هستند. در تلاش اول Build وب، pnpm 11 نصب سراسری به جای pnpm 10.32.1 قفل‌شده استفاده شد و به خاطر عدم TTY توقف کرد؛ با PATH نسخه قفل‌شده، همان دستور کامل موفق شد. ساخت APK یا تست UI موبایل در B06-01 اجرا نشده است. هیچ stress/security/domain/RLS/migration test از B02/B03 هنوز passed شمرده نمی‌شود؛ پذیرش B05 همچنان planned مانده است.

## ۴. تصمیم‌های پیاده‌سازی موقت

- B06-01 عمداً به scaffold و probe محدود است تا B06-02 migration واقعی و least-privilege roles ساخته شود. احراز هویت/OTP/مجوز domain هنوز وجود ندارد. به جای dummy موفقیت، مسیرهای business غایب‌اند.
- default_transaction_read_only نقش probe یک default است نه تضمین امنیتی کامل؛ revoke privilege و نقش بدون owner/BYPASS و محدودیت DB نیز لازم است. در B06-02 بررسی roles/RLS و اتصال‌ها با runtime role جدا الزامی است.
- /health/live و /health/ready مسیرهای زیرساختی محلی خارج از B05 OpenAPI business هستند. readiness صرفاً probe DB و نه schema version است؛ readiness بعد از B06-02 باید migration/schema status نیز داشته باشد. /v1/operations/health همچنان به عنوان business operator route نیاز به مجوز دارد.
- storage/SMS/push mock در process محلی و بدون network. انتخاب provider و سیاست واقعی همچنان open.
- هیچ migrate/admin URL در API، هیچ داده واقعی، public listening یا production env در این مرحله وجود ندارد.

## ۵. مرحله بعد B06-02

بعد از تایید: اجرای reviewed migrations بر اساس B05-DATABASE و B05-MIGRATIONS و schema.sql روی disposable PG17. مهندسی migration باید با owner process جدا، Kysely migrator/SQL، check schema version، runtime roleهای bounded و RLS fail-closed آغاز شود. ۷۹ جدول را یکجا بدون review و تست constraint/role اجرا نکنید؛ ترتیب وابستگی و upgrade واقعی را دنبال کنید. نقش probe B06-01 را به application owner تبدیل نکنید. آزمون migration fresh و upgrade، اجرای منفی RLS مستقیم با runtime، constraint integrity و handoff قبل از B06-03. در نبود Docker می‌توان PG واقعی موقت و isolated را به صورت معادل توسعه استفاده کرد، نه ادعای اجرای Compose.

فایل‌های مرجع: [B05 DB](B05-DATABASE.md)، [مهاجرت](B05-MIGRATIONS.md)، [تست](B05-TEST-PLAN.md)، [schema](contracts/schema.sql)، [HANDOFF](HANDOFF.md).
