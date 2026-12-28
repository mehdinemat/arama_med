import test from 'node:test'
import assert from 'node:assert/strict'
import { createApi } from '../dist/app.js'
import { loadConfig } from '../dist/platform/config/config.js'

const config = loadConfig({ ARAMA_ENV: 'test', ARAMA_HTTP_PORT: '0' })
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

test('real loopback HTTP liveness, unavailable readiness, and fail-closed domain routes', async () => {
  const handle = await createApi(config)
  try {
    await handle.app.listen(0, '127.0.0.1')
    const address = handle.app.getHttpServer().address()
    assert.equal(typeof address, 'object')
    const origin = `http://127.0.0.1:${address.port}`
    const live = await fetch(origin + '/health/live', { headers: { 'x-request-id': 'untrusted', 'x-correlation-id': 'invalid' } })
    assert.equal(live.status, 200)
    assert.deepEqual(await live.json(), { status: 'ok' })
    assert.match(live.headers.get('x-correlation-id'), uuid)
    assert.equal(live.headers.get('cache-control'), 'no-store')
    assert.equal(live.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(live.headers.get('access-control-allow-origin'), null)

    const ready = await fetch(origin + '/health/ready')
    assert.equal(ready.status, 503)
    assert.deepEqual(await ready.json(), { status: 'unavailable' })

    for (const [method, path] of [['GET', '/v1/me'], ['POST', '/v1/appointments'], ['GET', '/v1/operations/health'], ['GET', '/v1/fake-secret']]) {
      const response = await fetch(origin + path, { method })
      assert.equal(response.status, 404, path)
      const body = await response.json()
      assert.equal(body.code, 'not_found')
      assert.equal(body.correlationId, response.headers.get('x-correlation-id'))
      assert(!JSON.stringify(body).includes('fake-secret'))
    }
  } finally { await handle.close() }
})

test('readiness maps reachable probe to 200 and shutdown closes exactly once', async () => {
  let checks = 0
  let closes = 0
  const probe = { async check() { checks++; return 'available' }, async close() { closes++ } }
  const handle = await createApi(config, probe)
  try {
    const fastify = handle.app.getHttpAdapter().getInstance()
    const live = await fastify.inject({ method: 'GET', url: '/health/live' })
    assert.equal(live.statusCode, 200)
    assert.equal(checks, 0, 'liveness must not use database')
    const ready = await fastify.inject({ method: 'GET', url: '/health/ready' })
    assert.equal(ready.statusCode, 200)
    assert.deepEqual(ready.json(), { status: 'ok' })
    assert.equal(checks, 1)
  } finally { await Promise.all([handle.close(), handle.close()]) }
  assert.equal(closes, 1)
})

test('server exceptions return generic error without exception details', async () => {
  const handle = await createApi(config, {
    async check() { throw new Error('fake-secret internal SQL') },
    async close() {},
  })
  try {
    const response = await handle.app.getHttpAdapter().getInstance().inject('/health/ready')
    assert.equal(response.statusCode, 500)
    assert.equal(response.json().code, 'temporarily_unavailable')
    assert(!response.body.includes('fake-secret'))
    assert.match(response.json().correlationId, uuid)
  } finally { await handle.close() }
})
