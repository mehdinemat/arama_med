import { createApi, type ApiHandle } from './app.js'
import { startLocalEmitter } from './platform/observability/emitter.js'
import { ConfigurationError, loadConfig } from './platform/config/config.js'

let handle: ApiHandle | undefined
let stopping = false
let stopTelemetry=()=>{}
const shutdown = async () => {
  if (stopping) return
  stopping = true
  try {
    await handle?.close()
    stopTelemetry()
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
  stopTelemetry=startLocalEmitter(config.telemetryIntervalMs,()=>handle!.telemetry.drain(),line=>process.stdout.write(line))
  process.stdout.write('arama-api: local service started\n')
} catch (error) {
  process.stderr.write(error instanceof ConfigurationError ? error.message + '\n' : 'arama-api: startup failed\n')
  await shutdown()
  process.exitCode = 1
}
