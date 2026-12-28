import test from 'node:test'
import assert from 'node:assert/strict'
import pg from 'pg'
import { loadConfig } from '../dist/platform/config/config.js'
import { createDatabaseProbe } from '../dist/platform/db/probe.js'
import { createApi } from '../dist/app.js'
import { runWorkerCycle } from '../dist/platform/worker/loop.js'

const url = process.env.ARAMA_TEST_PROBE_URL
test('real PostgreSQL 17 probe-only role, API readiness and worker cycle', { skip: !url && 'Set ARAMA_TEST_PROBE_URL to a disposable local arama_test DB with arama_probe role' }, async () => {
  const config = loadConfig({ ARAMA_ENV: 'test', ARAMA_HTTP_PORT: '0', ARAMA_DATABASE_URL: url })
  const client = new pg.Client({ connectionString: config.databaseUrl, connectionTimeoutMillis: 2000 })
  try {
    await client.connect()
    const { rows: [role] } = await client.query(`
      SELECT current_user AS name, current_setting('server_version_num') AS version,
        current_setting('transaction_read_only') AS readonly,
        has_database_privilege(current_user, current_database(), 'CREATE') AS db_create,
        has_schema_privilege(current_user, 'public', 'CREATE') AS schema_create,
        rolsuper, rolbypassrls, rolcreatedb, rolcreaterole
      FROM pg_roles WHERE rolname = current_user
    `)
    assert.equal(role.name, 'arama_probe')
    assert(Number(role.version) >= 170000 && Number(role.version) < 180000)
    assert.equal(role.readonly, 'on')
    assert.equal(role.db_create, false)
    assert.equal(role.schema_create, false)
    assert.equal(role.rolsuper, false)
    assert.equal(role.rolbypassrls, false)
    assert.equal(role.rolcreatedb, false)
    assert.equal(role.rolcreaterole, false)
  } finally { await client.end() }

  const workerProbe = createDatabaseProbe(config)
  try {
    assert.equal(await runWorkerCycle(workerProbe), 'idle_database_available')
  } finally { await workerProbe.close() }

  const handle = await createApi(config)
  try {
    await handle.app.listen(0, '127.0.0.1')
    const address = handle.app.getHttpServer().address()
    const response = await fetch(`http://127.0.0.1:${address.port}/health/ready`)
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { status: 'ok' })
  } finally { await handle.close() }
})
