# Arama backend — B06-01

Local development scaffold for the common backend. Node.js 24, pnpm 10.32.1 (repository pin), TypeScript, NestJS/Fastify, Kysely and node-postgres. **Not a clinical system, not a production deployment.** At this stage no business endpoint, identity, migration, domain schema, scheduler, job/outbox consumer or real provider is implemented. All domain paths deliberately return an error until their authorization and business rules are implemented.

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
- `/health/ready` → 503 if no usable local DB, 200 after successful SELECT 1 using the probe-only role. This is infrastructure readiness only.
- `/v1/me`, appointment and other business endpoints → 404; no unauthorized dummy successful responses.
- `backend:worker` runs a separate, abortable, sequential probe loop. `backend:worker:once` probes once and exits. Neither runs jobs or contacts providers.
- No production/staging, public binds, remote database URLs, query string overrides or privileged database users accepted by the B06-01 config. No raw secrets/errors/request payloads logged. HTTP CORS intentionally disabled; future transport/auth policy before integration.

## Local PostgreSQL 17 with Docker Compose

Install Docker Compose locally if it is available. The project creates a disposable synthetic database only. Do not use any existing clinical database or credentials.

1. Copy `infra/.env.example` → `infra/.env`; fill two **different random local-only passwords** with e.g. `node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"` (run twice). Keep the values private. Default DB `arama_dev`, port 55432 bound to 127.0.0.1.
2. Run `corepack pnpm backend:infra:up`. Postgres major version 17 (local floating minor tag; exact tested server 17.9 below). Init script on a fresh volume creates `arama_probe` with CONNECT only, no owner, no BYPASSRLS, default read-only. The admin role belongs only to local initialization, not the API. No application tables are created. Changing passwords on an already-initialized volume requires a separate local rotation or an intentional reset **only** of synthetic data.
3. Copy `.env.example` in this backend directory to `.env` and set `ARAMA_DATABASE_URL` using the probe password, e.g. `postgresql://arama_probe:<URL-encoded-local-probe-password>@127.0.0.1:55432/arama_dev`. Do not insert the admin password. These files are ignored by Git.
4. Start API and worker in separate terminals using commands above. Stop via Ctrl-C; `corepack pnpm backend:infra:down` stops containers but retains the local synthetic volume. There is deliberately no destructive reset script.

Compose supports `ARAMA_POSTGRES_DB=arama_test` in a separate disposable project for CI. Infra configuration/script is intended for Docker PG17, but Docker was not available in the agent environment; a separate temporary real PostgreSQL 17.9 process was used to verify probe/role behavior. The exact Compose launch and GitHub workflow remain to be verified on a Docker host.

## Tests

```sh
corepack pnpm backend:typecheck
corepack pnpm backend:test
```

The optional real PG test uses `ARAMA_TEST_PROBE_URL` (strict local arama_test/arama_probe). Missing variable explicitly skips the integration test. [CI](../../.github/workflows/backend-checks.yml) provisions a disposable test DB with randomly generated passwords and deletes that project's volume; no secrets from the user. No real records or providers. [Evidence, limitations and next stage](../../docs/backend/B06-01-SCAFFOLD.md).

## Code organization

- `src/main-api.ts`, `src/main-worker.ts`: separate processes; graceful termination.
- `src/app.ts`, `src/platform/http`: Nest/Fastify bootstrap, safe errors and correlation IDs, no business routes yet.
- `src/platform/config`, `src/platform/db`: validated config and Kysely/pg connection probe; no unrestricted application DB interface.
- `src/platform/worker`: sequential abortable probe loop, no job consumer.
- `src/platform/providers`: test-only fake notification and bounded in-memory private asset port, no network/real SMS or authorization.
- `src/modules`: domain modules added at their approved implementation phases.
- `tests`: config, actual loopback HTTP, safe error/absence of business routes, DB probe, worker, synthetic provider and optional actual PG.
- [B05 contracts](../../docs/backend/contracts/README.md) remain canonical design; migrations/runtime RLS in B06-02 and DTO/client in B06-07.

Clinic's standalone npm dependencies and source stay intact. The monorepo's existing root `pnpm build` excludes this backend; `pnpm backend:build` separately compiles the service. No change to frontend integration until B07.
