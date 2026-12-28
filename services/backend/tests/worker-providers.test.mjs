import test from 'node:test'
import assert from 'node:assert/strict'
import { loadConfig } from '../dist/platform/config/config.js'
import { createDatabaseProbe } from '../dist/platform/db/probe.js'
import { runWorker, runWorkerCycle } from '../dist/platform/worker/loop.js'
import { SyntheticNotificationProvider, InMemoryPrivateAssetStore } from '../dist/platform/providers/synthetic.js'

test('unconfigured DB probe is explicit and safe; worker only idles', async () => {
  const probe = createDatabaseProbe(loadConfig({}))
  assert.equal(await probe.check(), 'not_configured')
  assert.equal(await runWorkerCycle(probe), 'idle_database_not_configured')
  await probe.close()
})

test('real pg driver returns unavailable for a closed local port without exposing credentials', async () => {
  // Reserve then release an ephemeral port to avoid relying on a conventional port.
  const { createServer } = await import('node:net')
  const server = createServer()
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  await new Promise((resolve) => server.close(resolve))
  const probe = createDatabaseProbe(loadConfig({
    ARAMA_ENV: 'test',
    ARAMA_DATABASE_URL: `postgresql://arama_probe:fake-secret@127.0.0.1:${port}/arama_test`,
    ARAMA_DB_TIMEOUT_MS: '200',
  }))
  try { assert.equal(await probe.check(), 'unavailable') } finally { await probe.close() }
})

test('one-shot worker only probes and closes', async () => {
  let calls = 0, closes = 0
  const status = []
  const probe = { async check() { calls++; return 'available' }, async close() { closes++ } }
  await runWorker(probe, 100, new AbortController().signal, s => status.push(s), true)
  assert.deepEqual(status, ['idle_database_available'])
  assert.equal(calls, 1)
  assert.equal(closes, 1)
})

test('worker aborts sleep and closes without starting further cycles', async () => {
  const controller = new AbortController()
  let calls = 0, closes = 0
  const probe = { async check() { calls++; return 'unavailable' }, async close() { closes++ } }
  await runWorker(probe, 10000, controller.signal, () => controller.abort())
  assert.equal(calls, 1)
  assert.equal(closes, 1)
})

test('synthetic notification provider accepts fake fixture identifiers only', async () => {
  const fake = new SyntheticNotificationProvider()
  const receipt = await fake.send('fixture-patient-a')
  assert.equal(typeof receipt.fakeReceiptId, 'string')
  await assert.rejects(() => fake.send('real@example.invalid'))
  assert.equal(fake.count(), 1)
})

test('private asset mock copies bytes, bounds capacity and deletes data', () => {
  const store = new InMemoryPrivateAssetStore(2, 1)
  const bytes = Uint8Array.from([1, 2])
  const key = store.put(bytes)
  bytes[0] = 9
  assert.deepEqual(store.get(key), Uint8Array.from([1, 2]))
  const read = store.get(key)
  read[0] = 3
  assert.equal(store.get(key)[0], 1)
  assert.throws(() => store.put(Uint8Array.from([1])))
  store.delete(key)
  assert.equal(store.get(key), undefined)
  assert.throws(() => store.put(Uint8Array.from([1, 2, 3])))
  store.clear()
})
