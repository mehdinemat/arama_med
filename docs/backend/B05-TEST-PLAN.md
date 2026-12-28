# B05 — طرح آزمون و ردیابی پذیرش

**وضعیت: برنامه تست، نه نتیجه اجرای بک‌اند.** [acceptance-map.tsv](contracts/acceptance-map.tsv) برای هر ۵۵ معیار B02، شماره نیازمندی، actionId، جدول‌ها، نوع تست، سناریو و expected اصلی و وضعیت planned را نگه می‌دارد. [authorization-tests.tsv](contracts/authorization-tests.tsv) ۸۳ action × ۷ نقش (۵۸۱ حالت پایه)، gate اصلی و سناریو deny را دارد. [api-action-map.tsv](contracts/api-action-map.tsv) نگاشت قابل بررسی مسیرهای OpenAPI است. ممنوعیت finance.cash.reopen و P1 export/plan template در P0 تست deny هستند، نه قابلیت پیاده‌شده.

## ۱. لایه‌ها و محیط

- Static (B05): validate mapping integrity، JSON parse/refs/schema، OpenAPI path/id/metadata، reference DDL table/FK metadata، local Markdown links. اجرای واقعی SQL، OAS official lint/codegen و real schema migrations بخشی از B06 است.
- Unit (B06): domain policy/state guards؛ exact bigint sum/discount/currency، recurrence/timezone DST ambiguity, normalize search, revision/idempotency fingerprint، progress missing denominator، role gates و mapper allowlist.
- Integration (B06): disposable PostgreSQL 17 با btree_gist، runtime roles واقعی (نه owner)، migrate from zero and upgrade، independent real DB connections؛ transaction rollback و constraints، app guards+RLS، file/provider mocks و worker.
- Contract (B06): generated TS types / OpenAPI request and response validation، required/unknown fields، errors and headers/If-Match/idem، per-context fields (DTO schemas optional fields هنوز مجوز نیستند)، web bearer/cookie/CSRF و auth rotation، pagination bounded.
- E2E (B07/B08): سه اپ موبایل و دو وب mock mode regression، اتصال مرحله‌ای به test API، refresh/unknown/queued draft conflict، offline deny، logout purge و caretaker switching؛ no real secrets or patient data.
- Ops/Security (B06–B08): threat-model review، enumerations/log scan، upload malicious type/size with benign test fixtures، revoke races، backup/restore with workers paused، load and alert metrics؛ independent review پیش از انتشار.

## ۲. پروتکل race tests

دو connection A/B، barrier پس از preview/before guarded mutation، عملیات هم‌زمان، commit/rollback مستقل؛ timeout finite و نتیجه deterministic invariant نه winner مشخص. برای هر case database rows، history، occupancy/ledger totals، operation result، audit و outbox و HTTP sanitized بررسی شوند.

| Case | Expected |
|---|---|
| AT-12/13/25 | دو booking با resource مشترک و زمان overlapping، فقط یک commit؛ adjacent half-open بدون سفر مجاز؛ دو active encounter ممنوع؛ error no foreign details |
| AT-14/16/18 | travel both before/after، series with one overlap rollback all، shift impact race revalidate؛ pending unchanged |
| AT-21/22/50/51 | approval race، same key replay exactly one DB effect و same authorized result؛ key payload conflict، stale 412؛ timeout unknown سپس by-key؛ no false toast |
| AT-28/29/31 | publish/report interleaving under plan lock؛ old outcomes preserved؛ first report If-Match 0 race یک event؛ amendment history؛ progress correct |
| AT-43/44/46 | repeated receive same key exactly one movement/receipt؛ simultaneous refund cap، close vs receive row lock، never movement after closure |
| AT-02/40/49/55 | revocation before lock denies; mutation committed before revoke historical preserved؛ replay and download after revoke denied, no foreign metadata |
| AT-36/38 | outbox retry after commit, worker crash after lease and after provider ack before commit، in-app unique delivery; external duplicate/uncertain permitted managed, original appointment/payment unaffected |

## ۳. Security/authorization matrix

برای هر row فایل authorization-tests، نقش/context مجاز واقعی با fixture مشخص و role gate را اعمال کنید. ✓ به معنی bypass شرط B03 نیست؛ D با delegation و بدون delegation، G with/without exact grant، S با نسخه shared/published و private deny، — همیشه deny (در phase P0). برای هر route علاوه بر rowها: ID مستقیم ناشناخته و foreign، GET/list/count/preview/download/projected field، URL/link بعد revoke، actor moved branches، account multi-role context leakage، developer/support account بدون clinical content، replay با permission revoked، GUC reset pool between consecutive tenants، runtime role no bypass و no UPDATE/DELETE audit/movement/note/version. P1 و policy-gated endpoints تا تصویب reject، نه test pass مصنوعی. O سلامت metadata only.

Auth tests: expiry, OTP consumed, attempts/rate limits no enumeration، refresh rotation/reuse/revoke، token logging منع، cookies HttpOnly/Secure/SameSite, CSRF/origin, step-up policy disabled until approved. File upload: intent source same grant/parent, wrong length/type/scan pending/rejected, link different tenant, revoke. DB tests direct wrong scope composite FK and row policy; SQLSTATE mapped generic.
Progress sample AT-32 due=5 reported=4 completed=2 missing=1 rate=50 ؛ AT-33 due=3 reported=0 rate=null, after unable reported=1 rate=0, stage unchanged.
Finance sample AT-41 600000 − 10% = 540000، later price immutable; AT-42 cash 200000 + terminal 340000 = balance 0؛ AT-45 refund cash 50000 => expected cash 150000, card 340000, net 490000. Test exact signed bigint and cross-currency reject, closure variance reason, no relation to arrival/start. These are synthetic acceptance values, not live financial policy.

## ۴. Load/restore/release

D15 هدف پایلوت ۵ شعبه، ۵۰ درمانگر، ۲۰۰۰ پرونده مصنوعی، ۳۰ درخواست همزمان؛ workload mix reads/preview/booking/retry/finance bounded page؛ p50/p95/p99, error rates, lock wait, queue age, response sizes and PG EXPLAIN؛ هیچ SLA claim. Backup restore in isolated env، compare rows/FK, occupancy and ledger/refund allocation/closure, current outcome link, event/dedup, no live provider replay; measured RPO/RTO to owner.
B06 gate: executable migrations and RLS roles, all P0 actions incl policy-gated deny/allowed synthetic fixtures, contract generation, test result including skipped/failures. B07/B08 real integration UX/security/ops. No clinical/legal/production approval yet.
