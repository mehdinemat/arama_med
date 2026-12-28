import { setTimeout as sleep } from 'node:timers/promises'
import type { DatabaseProbe, ProbeStatus } from '../db/probe.js'

export type WorkerStatus = 'idle_database_available' | 'idle_database_unavailable' | 'idle_database_not_configured'
export function workerStatus(status: ProbeStatus): WorkerStatus {
  if (status === 'available') return 'idle_database_available'
  if (status === 'not_configured') return 'idle_database_not_configured'
  return 'idle_database_unavailable'
}

// Only sequential infrastructure probing; real leased outbox jobs land in B06-06.
export async function runWorkerCycle(probe: DatabaseProbe): Promise<WorkerStatus> {
  return workerStatus(await probe.check())
}

export async function runWorker(
  probe: DatabaseProbe, intervalMs: number, signal: AbortSignal,
  onStatus: (status: WorkerStatus) => void, once = false,
): Promise<void> {
  let previous: WorkerStatus | undefined
  try {
    while (!signal.aborted) {
      const current = await runWorkerCycle(probe)
      if (current !== previous) onStatus(current)
      previous = current
      if (once || signal.aborted) break
      try { await sleep(intervalMs, undefined, { signal }) } catch (error) {
        if (!signal.aborted) throw error
      }
    }
  } finally {
    await probe.close()
  }
}
