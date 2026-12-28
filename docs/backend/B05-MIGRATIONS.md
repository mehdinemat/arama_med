# B05 — مهاجرت، bootstrap و محیط‌ها

**طراحی برای B06؛ هیچ migration واقعی یا داده تولیدی اجرا نشده است.** [SQL schema reference](contracts/schema.sql) snapshot طراحی است نه یک migration production. Kysely Migrator + SQL reviewed، PostgreSQL 17 و btree_gist؛ version دقیق dependency و database patch در B06 pin و test شود.

## ترتیب migration و gate
| کد | خروجی و وابستگی |
|---|---|
| M001 | PostgreSQL extension btree_gist، schemas، migration_owner و محدودسازی PUBLIC، runtime roles جدا NOLOGIN groups + credentials/config خارجی، permissions revoked |
| M002 | IAM و سازمان: person/contact/account/credential/challenge/session/rotation، workspace/site/membership/scope/grants/practitioner/service/provider/price rules |
| M003 | PAT: subject/record/site_access/grant+scope، actor_context، invitation/review/case/team؛ composite FK و indexes |
| M004 | SCH، resource_guard و occupancy exclusion (backfill guards برای identities موجود)، appointment/series/request/decisions/attendance؛ actual encounter تا M005؛ command routines و guard ordering |
| M005 | CARE: encounter/goal/note/revision, exercise, plan revision/item/occurrence/outcome/share; deferred version FK؛ immutable published/history guards |
| M006 | COM: conversation/messages/receipt/followup/reminders, attachments intent/scan/link، prefs/notification/delivery؛ FK domain_event به M008 موکول |
| M007 | FIN: price_quote/charge/adjustments/cash_day, operation_record (یا M002 OPS پیش‌نیاز)، ledger/allocation/receipt/closure، no writes after close و unique op |
| M008 | domain_event/outbox/audit/checkpoint/export P1 disabled؛ deferred FK notification→event، dedupe/lease indexes |
| M009 | role-specific policies و least-privilege grants، immutable triggers/routines و explicit RLS using/with-check؛ negative tests با runtime roles قبل فعال‌سازی |
| M010 | seed ساختگی مستقل (migration schema نه داده واقعی)، fixtures، contract tests, EXPLAIN و metrics؛ schema version/health |

همه مراحل در B06 روی disposable PostgreSQL واقعی از صفر اجرا و CI ثبت شوند؛ raw SQL checks و migration dry-run، تست upgrade از snapshot قبلی. جدول‌ها طبق dependency map DDL؛ هر migration transaction در صورت پشتیبانی DDL (CREATE INDEX CONCURRENTLY جدا و runbook)، version immutable بعد rollout. واحدها و snapshot currency/date/timezone قبلی بازنویسی نشوند. Migration owner هرگز در API connection استفاده نشود.
- تغییرات آینده expand → backfill bounded + verify counts/FK/checksum → validate constraints → deploy compatible readers/writers → contract بعد از rollout و approval. اضافه nullable ستون قبل از backfill، گیت not-null و FK پس از validate. زمان lock/statement timeout در staging اندازه‌گیری؛ backup و restore قابل آزمون.
- rollback migration فقط برای reversible safe steps با test؛ داده درمانی/مالی با down مخرب حذف نشود. در failure توقف rollout و rollback نسخه app compatible؛ recovery با backup/PITR و runbook و تصمیم مالک، نه drop/reset DB.
- local/test با Docker Compose PostgreSQL 17، بعدها API/worker و storage mock؛ integration از DB موقت fresh. staging مستقل؛ production فقط پس از security/clinical/legal/ops review و تصمیم region/vendor/cost. secrets از environment secret manager و .env.example بدون مقدار، لاگ sanitized؛ SMS/mock scanner و fake push، object store private. هیچ اتصال به production در B05.
- initial platform bootstrap راه‌اندازی admin محدود با فرآیند خارج API public/self-grant و audit؛ verified practitioner eligible private workspace bootstrap: person/account/practitioner→workspace private+site+owner membership/scope/permissions→guard، atomic. Clinic setup مجزا و manager grants؛ هیچ admin دسترسی clinical/finance خودکار ندارد. ساخت مریض شخصی→provisional subject+record+site access+authorized care case/team، invitation patient/grant after proof.
- Seed فقط synthetic deterministic ids در fixture profile صریح، هر دو workspace A (دو شعبه) و B (مطب)، یک practitioner مشترک، practitioner دوم، بیمار self و دو کودک با contact اداری مشترک و grant محدود یکی، receptionist/manager/finance A و فاقد T clinical، revoked member، overlapping appointments/blocks، draft/published plan و old outcome، message/link accepted/revoked، priced synthetic charge و روز بسته. mock OTP فقط fake provider test، هیچ OTP fixed در runtime. Currency IRR نمونه و financial policy fake explicit؛ در محیط واقعی policy-gated.
- File storage keys random, quarantine pending, accepted after type/size/checksum/scanner؛ TTL upload intent، cleanup orphan فقط job تأییدشده (retention policy). URI public ندارد. Outbox minimal event refs، lease timeout و retry bounded، dead-letter review؛ provider ack uncertainty.
- Backup PostgreSQL PITR/WAL + storage version/metadata consistency و restore drill جدا. verify ledger sums، occupancy/history، outcome current/version، scope/grants، outbox dedupe/lease پس از restore؛ provider disabled until recovery audit. RPO/RTO، retention/region و حذف/صادرات واقعی هنوز open (D15).
