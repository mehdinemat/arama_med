import { performance } from 'node:perf_hooks'
import type { OpsCycleReport } from '../worker/ops.js'
const counts=()=>({cycles:0,idle:0,processed:0,degraded:0,expired:0,claimed:0,done:0,retry:0,dead:0,stale:0,unknown:0,unprocessed:0,expireErrors:0,claimErrors:0,durationMsTotal:0,durationMsMax:0})
const fields=['expired','claimed','done','retry','dead','stale','unknown','unprocessed','expireErrors','claimErrors'] as const
export class WorkerTelemetry {
  private window=counts()
  private epoch=performance.now()
  observe(report:OpsCycleReport){
    const w=this.window
    w.cycles++;w[report.status]++
    for(const field of fields)w[field]+=report[field]
    w.durationMsTotal+=report.durationMs;w.durationMsMax=Math.max(w.durationMsMax,report.durationMs)
  }
  drain(){
    const w=this.window,alerts:string[]=[]
    if(w.degraded)alerts.push('worker_degraded')
    if(w.retry)alerts.push('worker_retry')
    if(w.dead)alerts.push('worker_dead')
    if(w.unknown)alerts.push('worker_unknown_outcome')
    const report={component:'synthetic_worker' as const,windowMs:Math.round(performance.now()-this.epoch),...w,alerts}
    this.window=counts();this.epoch=performance.now()
    return report
  }
}
