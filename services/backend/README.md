# Arama backend — B07-03

Local development scaffold for the common backend. Node.js 24, pnpm 10.32.1 (repository pin), TypeScript, NestJS/Fastify, Kysely and node-postgres. **Not a clinical system, not a production deployment.** At this stage the schema plus local opt-in IAM/ORG/PAT core exists. Domain routes register only with all IAM configuration set; OTP and invite delivery are synthetic only. Local scheduling, encounter lifecycle CARE core and COM core are synthetic; no real onboarding, real clinical processing, job/outbox consumer or real provider. Other domain routes remain fail-closed.

## Start without a database

From the repository root, using Node.js 24:

```sh
corepack pnpm install --filter @arama/backend --frozen-lockfile
corepack pnpm backend:build
corepack pnpm backend:start
```

The package install metadata permits Node 22.12+ to keep the existing Android CI at Node 22; the backend runtime itself rejects all non-24 majors. If pnpm 10.32.1 is already installed, `pnpm` may replace `corepack pnpm`. Default HTTP address `http://127.0.0.1:3100`. Use `pnpm backend:dev` instead for compiler and Node watch; initial compile must pass. Ctrl-C cleanly closes the server/connection pool. In another terminal:

```sh
curl -i http://127.0.0.1:3100/health/live
curl -i http://127.0.0.1:3100/health/ready
corepack pnpm backend:worker:once
```

- `/health/live` → 200 if API running.
- `/health/ready` → 503 if no usable local DB, 200 only after M010 marker (health-only) or M021 marker (IAM configured) is readable by the probe-only role. This is infrastructure readiness only.
- `/v1/me`, appointment and other business endpoints → 404; no unauthorized dummy successful responses.
- `backend:worker` runs a separate, abortable, sequential probe loop. `backend:worker:once` probes once and exits. Neither runs jobs or contacts providers.
- No production/staging, public binds, remote database URLs, query string overrides or privileged database users accepted by the B06-01 config. No raw secrets/errors/request payloads logged. HTTP CORS intentionally disabled; future transport/auth policy before integration.

## Local PostgreSQL 17 with Docker Compose

Install Docker Compose locally if it is available. The project creates a disposable synthetic database only. Do not use any existing clinical database or credentials.

1. Copy `infra/.env.example` → `infra/.env`; fill three **different random local-only passwords** with e.g. `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"` (run three times). Keep the values private. Default DB `arama_dev`, port 55432 bound to 127.0.0.1.
2. Run `corepack pnpm backend:infra:up`. Postgres major version 17 (local floating minor tag; exact tested server 17.9 below). Init scripts on a fresh volume create probe/login and separate NOLOGIN roles, schemas and btree_gist. The admin role belongs only to local initialization, not the API. No domain tables exist until migrations run. Changing passwords on an already-initialized volume requires a separate local rotation or an intentional reset **only** of synthetic data.
3. Copy `.env.example` in this backend directory to `.env` and set `ARAMA_DATABASE_URL` using the probe password, e.g. `postgresql://arama_probe:<URL-encoded-local-probe-password>@127.0.0.1:55432/arama_dev`. Do not insert the admin password. These files are ignored by Git.
4. In a separate shell set `ARAMA_MIGRATION_URL=postgresql://arama_migrator:<URL-encoded-local-migrator-password>@127.0.0.1:55432/arama_dev` as a private environment variable (or local ignored .env). Run `corepack pnpm backend:migrate`. Remove migration credentials before starting the API/worker. Existing B06-01 volumes need an explicit local admin bootstrap using `infra/postgres/bootstrap-migrations.sql` and a separate migrator password; do not delete an existing volume automatically.
5. Start API and worker in separate terminals using commands above. Stop via Ctrl-C; `corepack pnpm backend:infra:down` stops containers but retains the local synthetic volume. There is deliberately no destructive reset script.

Compose supports `ARAMA_POSTGRES_DB=arama_test` in a separate disposable project for CI. Infra configuration/script is intended for Docker PG17, but Docker was not available in the agent environment; a separate temporary real PostgreSQL 17.9 process was used to verify probe/role behavior. The exact Compose launch and GitHub workflow remain to be verified on a Docker host.

## Opt-in synthetic IAM (B06-03)

On a fresh developer volume, set two **additional distinct** synthetic passwords in `infra/.env` before Compose init: `ARAMA_POSTGRES_IDENTITY_PASSWORD` and `ARAMA_POSTGRES_TENANT_PASSWORD`. Both or neither. Without them the runtime roles stay NOLOGIN. For an existing B06-02 disposable volume, an authorized local admin must apply `infra/postgres/bootstrap-iam.sql` once and separately enable the two exact runtime logins with private passwords; never reuse admin/probe/migration passwords. Run migrations through M021 before API startup.

In the ignored backend .env, set `ARAMA_IDENTITY_URL` (user arama_identity_runtime), `ARAMA_TENANT_URL` (user arama_tenant_runtime), and `ARAMA_AUTH_PEPPER` (64 hexadecimal characters from randomBytes(32)), all local only. API/worker reject remote DB, production, and mixed credentials. Keep migration credentials out of runtime.

The local default OTP delivery intentionally discards codes. Use the integration harness for actual synthetic logins: it provisions verified fake accounts, captures random OTP and invitation token in-process, performs HTTP calls, and never prints or exposes raw codes. This is not a production registration or SMS mechanism. Only preverified fixture recipients `fixture-...` work. No real mobile number or contact detail accepted; real onboarding/clinical reviewer evidence is pending. Contact encryption accepts synthetic fixture identifiers only.

See [B06-03a implementation](../../docs/backend/B06-03-IAM-ORG-PAT.md) and [B06-03b current route matrix, evidence and remaining gates](../../docs/backend/B06-03b-ONBOARDING-REVIEW-CATALOG.md). Onboarding requires a preverified synthetic account and separately fixture-provisioned O/reviewer approval; no API creates approvals. Membership invitation specifies T/R and site scope. Profile, site-bound service and provider catalog are enabled; B06-03c adds opt-in fixture contact encryption, local HTTPS web cookie auth and scoped revoke/queues. Run M021 before IAM startup. See [B06-03c current security/lifecycle, route matrix, test evidence and gates](../../docs/backend/B06-03c-IAM-SECURITY-LIFECYCLE.md).

## Tests

```sh
corepack pnpm backend:typecheck
corepack pnpm backend:test
```

Full real PG integration uses three URLs on a **fresh disposable arama_test DB**: `ARAMA_TEST_ADMIN_URL` (arama_local_admin), `ARAMA_TEST_MIGRATION_URL` (arama_migrator), `ARAMA_TEST_PROBE_URL` (arama_probe). The migration test provisions synthetic fixtures and a temporary test login, runs through M010 upgrade, then removes that login. The B06-03 test runs M011 then M012–M013 and M014–M021, enables the two synthetic exact runtime logins with random passwords for the test and returns them to NOLOGIN at teardown. Missing URLs skip migration integration; probe URL alone assumes a fully migrated database. [CI](../../.github/workflows/backend-checks.yml) provisions a disposable test DB with randomly generated passwords and deletes that project's volume; no secrets from the user. No real records or providers. [Evidence, limitations and next stage](../../docs/backend/B06-03-IAM-ORG-PAT.md).

## Code organization

- `src/main-api.ts`, `src/main-worker.ts`: separate processes; graceful termination.
- `src/app.ts`, `src/platform/http`: Nest/Fastify bootstrap, safe errors and correlation IDs, conditional IAM/ORG/PAT and scheduling core routes.
- `src/platform/config`, `src/platform/db`: validated config, Kysely/pg probe and isolated forward migration runner; no unrestricted application DB interface.
- `src/platform/worker`: sequential abortable probe loop, no job consumer.
- `src/platform/providers`: test-only fake notification and bounded in-memory private asset port, no network/real SMS or authorization.
- `src/modules/iam`: validated synthetic identity, tenant command RPC and HTTP controller; schedule core, lifecycle and admin RPCs in M015–M017; CARE core in M018; COM in M019; FIN core in M020; M021 synthetic worker/recovery/refresh, external delivery remains gated.
- `tests`: config, actual loopback HTTP, safe error/absence of business routes, DB probe, worker, synthetic provider and optional actual PG.
- [B05 contracts](../../docs/backend/contracts/README.md) remain canonical design; migrations and initial RLS in B06-02; domain grants added with authorized use cases B06-03–06, DTO/client in B06-07.

Clinic's standalone npm dependencies and source stay intact. The monorepo's existing root `pnpm build` excludes this backend; `pnpm backend:build` separately compiles the service. No change to frontend integration until B07.


### Optional B06-03c security modes (local synthetic only)

- Contact: set `ARAMA_CONTACT_KEYS` to a JSON keyring of independently generated 32-byte hex keys and `ARAMA_CONTACT_ACTIVE_KEY` to the current key ID. Keep old read keys while records reference them; do not commit keyrings. A record contact is a `fixture-...` string only. Leaving both unset keeps contact write disabled. No global phone search or real credential change.
- Web: configure exact HTTPS loopback origin (`ARAMA_WEB_ORIGIN`), certificate and private key file paths (`ARAMA_WEB_TLS_CERT_FILE`, `ARAMA_WEB_TLS_KEY_FILE`) outside Git. Listener is real TLS in this mode. Do not use HTTP, proxy header trust, or cross-origin CORS. Web verify/refresh return only expiresAt/csrfToken; cookies are HttpOnly Secure SameSite=Strict. Browser obtains reload CSRF through same-origin GET /v1/auth/web/csrf with X-Arama-CSRF-Request:1; protected mutations/refresh/logout need Origin and X-CSRF-Token. Native bearer stays separate.
- Integration tests generate temporary TLS certs with OpenSSL and validate HTTPS against that CA. For browser E2E, optionally point `ARAMA_TEST_BROWSER_BINARY` at an installed real Chromium executable (root Playwright package needed); otherwise this test is explicitly skipped. Actual browser run before B07, no production deployment.

### B06-04a scheduling core (synthetic only)

M015 historical core: The scheduling routes support scoped staff agenda/preview, service+provider validated booking and series creation, shift creation/update/list, exception and independent private block creation, single confirmation/cancel. No direct booking by P/G; requests and encounter/attendance were added in B06-04b below. No pricing, payment, real contact or frontend integration enabled. See [B06-04a](../../docs/backend/B06-04a-SCHEDULE-CORE.md) for role scope, locking, known limitations, actual tests and next tasks.

### B06-04b scheduling lifecycle (synthetic only)

Run M016. Explicit independently reviewed patient/caregiver schedule grants, request/decision/withdrawal, scoped series reschedule/cancel and separate arrival/clinical start/complete are enabled. New patient requests require a fixture-only site opt-in; no public/direct patient booking. Calendar/catalog administration was added in B06-04c below; automatic background request expiry and policy-dependent corrections/no-show remain gated. See [B06-04b](../../docs/backend/B06-04b-SCHEDULE-LIFECYCLE.md) for tests, limitations and next tasks.

### B06-04c schedule administration (synthetic only)

Run M017. Shift impact, exception/block edit/revoke, site travel policy versioning, service duration/activation and provider eligibility impact, scoped staff delegation, and deadline-only single/batch expiry are enabled. All conflicting outstanding appointments stay unchanged; no public booking, automated clinical correction or real providers. Expiry is explicit scoped sweep or deterministic lazy replacement; M021 adds optional automatic deadline expiry. See [B06-04c](../../docs/backend/B06-04c-SCHEDULE-ADMIN.md) for all routes, locks, test evidence, gates and the B06-05 CARE/COM handoff.

### B06-05a care core (synthetic only)

Run M018. Scoped personal exercise versions, goals, plan draft/publish/renew/end, materialized historical occurrences, explicit outcomes/amendments, progress and private notes/explicit excerpts. Reviewed exact P/G grants and T case/team permission required; no implicit clinic-manager clinical access. D07 conservative today-only reporting and same-actor amendments; no real records. [Routes, constraints and evidence](../../docs/backend/B06-05a-CARE-CORE.md). COM core and limited synthetic attachments added in M019 below; delivery and automated workers remain gated.

### B06-05b communications (synthetic only)

Run M019. Explicit P/G–T direct conversations, messages/read receipts, follow-up tasks, reminder preview/manage with source invalidation, private attachment intents and exact-fixture binary scan/download/revoke, in-app notifications/preferences, transactional outbox events. **No arbitrary file uploads**, real storage/scanner, SMS/push, or external delivery worker. Fixtures: exact ASCII `ARAMA SYNTHETIC FIXTURE` or the fixed PNG in the integration test. [Routes, constraints and evidence](../../docs/backend/B06-05b-COM-CORE.md). B06-06a FIN and B06-06b OPS core are below.

### B06-06a synthetic clinic finance

Run M020. Branch-specific policy-gated quote and immutable charge snapshot, price versions, append-only discount adjustments, payments (recorded only), refund allocations, corrections, synthetic receipts and cash close with revision and variance reason. No real money, bank integration, tax, invoice, insurance, or private-practice finance. By default finance mutation policy is absent; the integration test explicitly provisions and disables a disposable `synthetic-fin-v1` policy. Do not populate real data. [Route matrix, evidence and gates](../../docs/backend/B06-06a-FIN-CORE.md). Worker and limited operation recovery/sync in M021; full contract/client parity next.

### B06-06b synthetic OPS

Run M021. On a fresh local volume optionally set a distinct `ARAMA_POSTGRES_WORKER_PASSWORD` in `infra/.env`; for an existing disposable volume authorized local admin applies `infra/postgres/bootstrap-worker.sql` and separately enables `arama_worker_runtime` with a private synthetic password. Never reuse IAM/probe/migration credentials. In the worker process only, set `ARAMA_WORKER_URL` to the exact local worker-role URL for arama_dev/test. No IAM credentials/real provider needed. With it configured, `pnpm backend:worker` performs bounded lease/expiry cycles; without it, probe-only. `node services/backend/dist/main-worker.js --once` runs one cycle after build.

Worker role can execute exactly three narrow RPCs, no raw tables or tenant dispatcher. Lease fencing, retries/backoff/dead, deadline expiry, in-app delivery, task derivation and finance re-fetch settlement; no SMS/push/real processing. GET /v1/sync and operation by-key/by-id are authorized bounded recovery/refresh hints (allowlist), not CDC. O-only /v1/operations/health is sanitized. [Routes, scope, evidence and limitations](../../docs/backend/B06-06b-OPS-CORE.md). B06-07 full contract/client parity next.

### B06-07 contract/client
مرجع جاری [OpenAPI synthetic](../../docs/backend/contracts/openapi.synthetic.json) (۱۶۳ operation از B07-03) و [parity](../../docs/backend/contracts/runtime-parity.json). از ریشه `pnpm api:check` و `pnpm api:test`؛ `pnpm backend:test` ابتدا دو پکیج client/contract را build می‌کند. هنگام تغییر route/validator، `pnpm api:generate` و رفع هر اختلاف DTO لازم است. تست PG disposable اکنون پاسخ‌های موفق همه عملیات قرارداد جاری را validate می‌کند. برای browser E2E مقدار `ARAMA_TEST_BROWSER_BINARY` مسیر Chrome/Chromium واقعی قابل اجرا باشد. [شواهد و گیت‌های B07](../../docs/backend/B06-07-CONTRACT-CLIENT.md). هیچ اپی در B06 متصل نشده و داده واقعی مجاز نیست.

### B07-02 client discovery
Migration M022 marks IAM readiness at B07-02; apply with the existing migration runner before using connected panels. Adds three scoped read-only discovery operations and booking request serviceId. No new domain grants. [Client scope, commands, tests and gates](../../docs/backend/B07-02-SCHEDULE-CARE-CLIENTS.md).

### B07-03 checkout / COM / FIN / OPS
M023 adds scoped synthetic checkout for P/self and independent practice owners, isolated online receipts/refunds and site reports, plus conversation case discovery. M023 is required for readiness. Provision only disposable synthetic finance policy; no real gateway, payout or callback. Mode is snapshotted at booking, no automatic hold/cancel. See [handoff](../../docs/backend/B07-03-COM-FIN-OPS-CLIENTS.md).

### B08-01: disposable cold recovery rehearsal

Only synthetic data, PostgreSQL 17 local binaries and Chromium; the runner creates its own loopback cluster with random credentials, executes the full backend suite, cold-copies a stopped cluster, restores to a separate directory/port, verifies row fingerprints, migration digests, role/RLS settings and restricted access, then deletes the temporary cluster and backup. Never supply real data or use this as a production recovery runbook.

```sh
# from repo root, after locked dependency installation
ARAMA_PG_BIN=/path/to/postgresql/17/bin ARAMA_TEST_BROWSER_BINARY=/path/to/chromium pnpm backend:rehearse
```

See [B08-01 evidence and open release gates](../../docs/backend/B08-01-LOCAL-VALIDATION-RECOVERY.md). Payment gateway integration is deferred, not approved for live usage.

### B08-02: manual synthetic three-client launcher

See [B08-02 setup and evidence](../../docs/backend/B08-02-CLIENT-RESILIENCE-FIXTURE.md). After building backend and all three web bundles, set ARAMA_PG_BIN and ARAMA_TEST_CLINIC_WEB_DIR; run `pnpm backend:fixture`. Creates a fresh synthetic cluster with four fixture identities and local TLS + native HTTP; never uses an existing database, external gateway or actual SMS. The `--smoke` argument to the direct Node script runs on ephemeral ports and executes real PostgreSQL/HTTPS browser tests. The terminal-only synthetic OTP is not enabled in the ordinary backend. Physical native devices and remote CI remain unverified.

### B08-03: synthetic local monitoring and bounded admission

- `ARAMA_HTTP_MAX_ACTIVE=64` (1–256): per API process; simultaneous controller handlers, not a network connection limiter. When full, readiness and domain calls receive 503 and `Retry-After: 1`; liveness bypasses admission. A disconnected requester does not release ongoing work until the handler settles. Existing auth rate limits still apply.
- `ARAMA_TELEMETRY_INTERVAL_MS=5000` (1,000–60,000): optional; omit the variable to disable reports. API and configured synthetic job worker emit periodic aggregate JSON to local stdout and a final report on normal shutdown. Probe-only worker retains its existing status logs. No public metrics endpoint or external exporter. Metrics contain no raw request or job identifiers, body, header, URL, or exception text.
- Fastify request receive timeout 15s is not a controller deadline; keep bounded database connection/query settings. POST after an ambiguous response requires approved same-key/reconciliation flow, not blind retry.
- Run `node --test services/backend/tests/observability.test.mjs` from the root after building the backend; the complete PostgreSQL/Chromium suite and isolated recovery rehearsal are in B08-01 above. See [B08-03 evidence and runbook](../../docs/backend/B08-03-LOCAL-SECURITY-OPERATIONS.md). No staging, live provider, production load capacity, or release approval.

### B08-04: durable command recovery (synthetic only)

Apply forward migration 024 before using the latest clients. IAM readiness requires the B08-04 marker. The two recovery POST routes return only `committed` or `sealed` to the authenticated account and authorized context; sealing a missing original key is serialized with the actual domain claim. A 404/409/transport failure must not be interpreted as non-commit. No raw request payload or auto-replay after restart. See [B08-04](../../docs/backend/B08-04-COMMAND-RECOVERY.md) for precise limitations and the full local fixture restart smoke.

### B08-05: connected screen core and inventory (synthetic only)

No schema or contract changes. The fixture launcher smoke now publishes a private practice plan from the therapist web client, reads and reports it from the private patient client, checks that the clinic patient sees no plan, and exercises the clinic record and scoped finance summary. The main connected route model and per-screen gaps are documented in [B08-05](../../docs/backend/B08-05-CONNECTED-SCREENS.md). The original mock screens remain separate; device/production gates are still open.

### B08-05b: guided workflows (synthetic only)

[Workflow handoff and checks](../../docs/backend/B08-05b-GUIDED-WORKFLOWS.md). No schema or API changes. Booking confirmation uses an exact offered slot; cash closure uses the reviewed original revision and exact integer amounts. The fixture seeds a synthetic clinic shift and launches the guided workflow; never use real accounts, data or payment providers.

### B08-05c: charge receipt projection (synthetic only)

[M025 and guided receipt workflows](../../docs/backend/B08-05c-FINANCE-RECEIPTS.md). Upgrade the API and typed clients together; charge receipt list now supplies movement kind, server business date, current charge revision and source/cap projections. Immutable receipt endpoints and write policy remain unchanged. No real payment provider.

### B08-05g: provider assignment, series reschedule and atomic fixture message attachment

[Migration M029, discovery and P0 inventory](../../docs/backend/B08-05g-PROVIDER-SERIES-COM.md). Upgrade API and generated clients together. Candidate discovery uses current assignment authorization, reviewed series impact is advisory, and reviewedIds guards the exact set in the mutation; no new grants. Conversation fixture attachment uses the existing atomic message transaction. 170 operations; no PSP, real upload, export or deployment.

### B08-06a1: patient/caregiver invitation and independent review

[M030 patient access workflow](../../docs/backend/B08-06a1-PATIENT-ACCESS-WORKFLOW.md). Upgrade API and generated clients together (172 operations). Current authorization and exact issuer/reviewer context gate bounded projections and recovery; synthetic pre-provisioned evidence remains mandatory; no production identity proof or PSP. B08-06a2 is still open.

### B08-06a2: reviewed record archive and restore

[M031 record lifecycle](../../docs/backend/B08-06a2-RECORD-LIFECYCLE.md). Two new scoped operations (174 total); the server checks all currently linked sites, exact review token, revision and acknowledgment. No deletion or automatic cancellation/settlement. Upgrade generated clients together. Synthetic only.


### B08-06c release readiness (local / synthetic)

[Evidence and physical-device debug fixture, DEV-01…08](../../docs/backend/B08-06c-RELEASE-READINESS.md). Android physical fixture uses explicit USB reverse and loopback only. No schema/API change. Local PostgreSQL/Chromium regression, cold restore and immediate-shutdown WAL recovery passed January 1, 2027; physical-device and independent CI/review gates remain open; historical APK path findings require review. No production deployment.

For the explicit public-npm-only dependency advisory workflow, see B08-06c section 5.2. `node scripts/staging-dependency-audit.mjs --inventory` is offline when run from the repository root. High/critical matches fail the audit; no network or dependency updates occur by default.

[G05-R dependency remediation and regression evidence](../../docs/backend/B08-06c-G05-R-DEPENDENCY-REMEDIATION.md): separate workspace and clinic lockfiles, compatibility patches, older-advisory offline recheck and subsequent owner-approved live npm bulk scan both with no matches (885 names, 1070 exact name/version pairs). This is not independent security review or mobile artifact SBOM; all applicable external/production gates still apply.


B08-06c local final evidence: [current gates and evidence](../../docs/backend/B08-06c-LOCAL-FINAL-GATES.md). Optional `ARAMA_B08_SOAK_PACE_MS=1000` pauses between bounded rounds (0–5000ms; rounds cap remains 120); the logged wall/active rates and sampled RSS are local synthetic observations, not production SLA or leak proof. Source-only CycloneDX inventory generation/check is offline: `node scripts/staging-source-sbom.mjs --check docs/backend/evidence/G05-source-lockfile-sbom.cdx.json` from the root after locked installation. On dependency changes, review advisories (separate explicit authorization for external metadata) and refresh with `node scripts/staging-source-sbom.mjs > docs/backend/evidence/G05-source-lockfile-sbom.cdx.json`; this does not cover native/artifact provenance.


For the disposable authenticated-encryption + named PostgreSQL PITR probe, set `ARAMA_B08_PITR=1` in the existing `backend:rehearse` command. Requires the installed PostgreSQL 17 `pg_basebackup`, `pg_verifybackup` and local `tar`, creates only private temporary synthetic data directories. It validates the base backup and WAL restore point, encrypts both together with a process-local AES-256-GCM key, rejects tampered ciphertext, verifies authentication before extraction and confirms domain fingerprints and restricted ACL after promotion. The key/tag are ephemeral; this is **not** an operational production backup, key store, encrypted WAL archiver, off-site recovery or RTO/RPO promise. The manual synthetic CI rehearsal enables the option; remote execution still required. See [current evidence](../../docs/backend/B08-06c-PITR-B09-FIXTURE-EVIDENCE.md).
