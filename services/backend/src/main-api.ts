import { createApi, type ApiHandle } from './app.js'
import { ConfigurationError, loadConfig } from './platform/config/config.js'

let handle: ApiHandle | undefined
let stopping = false
const shutdown = async () => {
  if (stopping) return
  stopping = true
  try {
    await handle?.close()
  } catch {
    process.stderr.write('arama-api: shutdown failed\n')
    process.exitCode = 1
  }
}

try {
  const config = loadConfig()
  handle = await createApi(config)
  process.once('SIGINT', () => { void shutdown() })
  process.once('SIGTERM', () => { void shutdown() })
  await handle.app.listen(config.httpPort, config.httpHost)
  process.stdout.write('arama-api: local scaffold started\n')
} catch (error) {
  process.stderr.write(error instanceof ConfigurationError ? error.message + '\n' : 'arama-api: startup failed\n')
  await shutdown()
  process.exitCode = 1
}
