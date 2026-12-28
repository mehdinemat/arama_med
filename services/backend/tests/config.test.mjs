import test from 'node:test'
import assert from 'node:assert/strict'
import { loadConfig, ConfigurationError } from '../dist/platform/config/config.js'

test('default configuration local-only, bounded and DB disabled', () => {
  const config = loadConfig({})
  assert.equal(config.environment, 'development')
  assert.equal(config.httpHost, '127.0.0.1')
  assert.equal(config.httpPort, 3100)
  assert.equal(config.databaseUrl, undefined)
  assert.equal(config.dbPoolMax, 4)
  assert(Object.isFrozen(config))
})

test('test mode permits ephemeral loopback port and synthetic test database', () => {
  const db = 'postgresql://arama_probe:fake-test-password@127.0.0.1:55432/arama_test'
  const config = loadConfig({ ARAMA_ENV: 'test', ARAMA_HTTP_PORT: '0', ARAMA_DATABASE_URL: db })
  assert.equal(config.httpPort, 0)
  assert.equal(config.databaseUrl, db)
})

for (const [label, env] of [
  ['production', { ARAMA_ENV: 'production' }],
  ['staging', { ARAMA_ENV: 'staging' }],
  ['implicit production NODE_ENV', { NODE_ENV: 'production' }],
  ['public host', { ARAMA_HTTP_HOST: '0.0.0.0' }],
  ['privileged port', { ARAMA_HTTP_PORT: '80' }],
  ['noninteger port', { ARAMA_HTTP_PORT: '1e4' }],
  ['unbounded pool', { ARAMA_DB_POOL_MAX: '1000' }],
  ['empty timeout', { ARAMA_DB_TIMEOUT_MS: '' }],
  ['remote database', { ARAMA_DATABASE_URL: 'postgresql://arama_probe:fake-secret@example.invalid/arama_dev' }],
  ['owner database role', { ARAMA_DATABASE_URL: 'postgresql://postgres:fake-secret@127.0.0.1/arama_dev' }],
  ['non-disposable database', { ARAMA_DATABASE_URL: 'postgresql://arama_probe:fake-secret@127.0.0.1/real' }],
  ['connection overrides', { ARAMA_DATABASE_URL: 'postgresql://arama_probe:fake-secret@127.0.0.1/arama_dev?options=unsafe' }],
  ['malformed secret', { ARAMA_DATABASE_URL: 'fake-secret' }],
]) {
  test(`rejects ${label} without raw configuration in errors`, () => {
    assert.throws(() => loadConfig(env), (error) => {
      assert(error instanceof ConfigurationError)
      assert(!error.message.includes('fake-secret'))
      return true
    })
  })
}
