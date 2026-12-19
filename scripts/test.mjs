import { preview } from 'vite'
import { mkdir } from 'node:fs/promises'

const suites = ['workflow', 'mobile-install', 'motion', 'patient', 'demo']
const targets = process.argv.slice(2)
if (targets.some((name) => !suites.includes(name))) throw Error('Unknown test suite')
await mkdir('test-results', { recursive: true })
const server = await preview({
  configFile: false,
  preview: { host: '127.0.0.1', port: 0 },
  build: { outDir: 'dist' },
})
try {
  const url = 'http://127.0.0.1:' + server.httpServer.address().port + '/'
  process.env.ARAMA_TEST_URL ||= url + 'arama/'
  process.env.ARAMA_BASE_URL ||= url
  process.env.MOTION_URL ||= url + 'patient/'
  for (const suite of targets.length ? targets : suites) {
    console.log('Running', suite)
    await import('../tests/' + suite + '.mjs')
  }
} finally {
  await server.close()
}
