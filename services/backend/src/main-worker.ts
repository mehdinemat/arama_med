import { ConfigurationError, loadConfig } from './platform/config/config.js'
import { createDatabaseProbe } from './platform/db/probe.js'
import { runWorker } from './platform/worker/loop.js'
import { createOpsRepository, runOpsWorker } from './platform/worker/ops.js'

import { WorkerTelemetry } from './platform/observability/worker.js'
import { startLocalEmitter } from './platform/observability/emitter.js'

const controller = new AbortController()
process.once('SIGINT', () => controller.abort())
process.once('SIGTERM', () => controller.abort())
try {
  const config = loadConfig()
  const arguments_ = process.argv.slice(2)
  if (arguments_.some((arg) => arg !== '--once')) throw new ConfigurationError('worker_arguments')
  if(config.workerUrl){
    process.stdout.write('arama-worker: synthetic jobs only; no external providers\n')
    const telemetry=new WorkerTelemetry()
    const stop=startLocalEmitter(config.telemetryIntervalMs,()=>telemetry.drain(),line=>process.stdout.write(line))
    try{
      await runOpsWorker(createOpsRepository(config),config.workerIntervalMs,controller.signal,
        status=>process.stdout.write(`arama-worker: ${status}\n`),arguments_.includes('--once'),report=>telemetry.observe(report))
    }finally{stop()}
  }else{
    const probe = createDatabaseProbe(config)
    process.stdout.write('arama-worker: probe only; no jobs or provider calls\n')
    await runWorker(probe, config.workerIntervalMs, controller.signal,
      status=>process.stdout.write(`arama-worker: ${status}\n`), arguments_.includes('--once'))
  }
} catch (error) {
  process.stderr.write(error instanceof ConfigurationError ? error.message + '\n' : 'arama-worker: startup/run failed\n')
  process.exitCode = 1
}
