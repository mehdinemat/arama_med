import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import pg from 'pg'
import type { Config } from '../config/config.js'

export type Settlement = 'done' | 'retry' | 'dead' | 'stale'
export type JobLease = Readonly<{id:string;leaseToken:string}>
export interface OpsRepository {
  expire(limit:number):Promise<number>
  claim(worker:string,limit:number):Promise<JobLease[]>
  execute(worker:string,lease:JobLease):Promise<Settlement>
  close():Promise<void>
}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function createOpsRepository(config:Readonly<Config>):OpsRepository {
  if(!config.workerUrl)throw new Error('Worker URL required')
  const pool=new pg.Pool({connectionString:config.workerUrl,max:1,connectionTimeoutMillis:config.dbTimeoutMs,
    query_timeout:config.dbTimeoutMs,statement_timeout:config.dbTimeoutMs,idleTimeoutMillis:10000,
    application_name:'arama_synthetic_worker',allowExitOnIdle:true})
  pool.on('error',()=>{})
  let closing:Promise<void>|undefined
  const invoke=async(sql:string,args:unknown[])=>{
    const result=await pool.query<{value:unknown}>(sql,args)
    return result.rows[0]?.value
  }
  return {
    async expire(limit){
      const v=await invoke('SELECT arama.b610_worker_expire($1::integer) AS value',[limit])
      if(!Number.isInteger(v)||Number(v)<0||Number(v)>limit)throw new Error('Worker result invalid')
      return Number(v)
    },
    async claim(worker,limit){
      const v=await invoke('SELECT arama.b610_worker_claim($1::uuid,$2::integer) AS value',[worker,limit])
      if(!Array.isArray(v)||v.length>limit||v.some(x=>!x||typeof x!=='object'||typeof x.id!=='string'||typeof x.leaseToken!=='string'||!uuid.test(x.id)||!uuid.test(x.leaseToken)))throw new Error('Worker result invalid')
      return v as JobLease[]
    },
    async execute(worker,lease){
      const v=await invoke('SELECT arama.b610_worker_execute($1::uuid,$2::uuid,$3::uuid) AS value',[worker,lease.id,lease.leaseToken])
      if(!['done','retry','dead','stale'].includes(String(v)))throw new Error('Worker result invalid')
      return v as Settlement
    },
    close(){return closing??=pool.end()},
  }
}
export type OpsStatus='idle'|'processed'|'degraded'
export async function runOpsCycle(repo:OpsRepository,worker:string,signal:AbortSignal):Promise<OpsStatus>{
  if(signal.aborted)return 'idle'
  let worked=false,degraded=false
  try{worked=(await repo.expire(20))>0}catch{degraded=true}
  if(signal.aborted)return degraded?'degraded':worked?'processed':'idle'
  let leases:JobLease[]
  try{leases=await repo.claim(worker,5)}catch{return 'degraded'}
  for(const lease of leases){
    if(signal.aborted)break // Any unused leases expire; no unaudited "done".
    try {
      const result=await repo.execute(worker,lease)
      if(result==='done')worked=true
      else degraded=true
    }catch{degraded=true} // An unknown commit outcome is recovered via lease, never a blind second mutation.
  }
  return degraded?'degraded':worked?'processed':'idle'
}
export async function runOpsWorker(repo:OpsRepository,intervalMs:number,signal:AbortSignal,onStatus:(s:OpsStatus)=>void,once=false){
  const worker=randomUUID()
  let previous:OpsStatus|undefined
  try{
    while(!signal.aborted){
      const current=await runOpsCycle(repo,worker,signal)
      if(current!==previous)onStatus(current)
      previous=current
      if(once||signal.aborted)break
      try{await sleep(intervalMs,undefined,{signal})}catch(error){if(!signal.aborted)throw error}
    }
  }finally{await repo.close()}
}
