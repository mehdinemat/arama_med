import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { createApi } from '../dist/app.js'
import { loadConfig } from '../dist/platform/config/config.js'
import { runOpsCycle } from '../dist/platform/worker/ops.js'
import { WorkerTelemetry } from '../dist/platform/observability/worker.js'
import { startLocalEmitter } from '../dist/platform/observability/emitter.js'

const iamEnv={ARAMA_IDENTITY_URL:'postgres://arama_identity_runtime:identity-local@127.0.0.1:1/arama_test',ARAMA_TENANT_URL:'postgres://arama_tenant_runtime:tenant-local@127.0.0.1:1/arama_test',ARAMA_AUTH_PEPPER:'a'.repeat(64)}
const config=loadConfig({ARAMA_ENV:'test',ARAMA_HTTP_PORT:'0',ARAMA_HTTP_MAX_ACTIVE:'2',...iamEnv})
const marker='SYNTHETIC_PRIVATE_MARKER'
async function until(predicate){
  for(let i=0;i<100;i++){if(predicate())return;await sleep(10)}
  assert.fail('condition not reached')
}
test('B08-03 overload refuses extra work, preserves liveness and recovers',async()=>{
  let release, checks=0
  const gate=new Promise(resolve=>{release=resolve})
  const handle=await createApi(config,{async check(){checks++;await gate;return 'available'},async close(){}})
  let pending=[]
  try{
    await handle.app.listen(0,'127.0.0.1')
    const origin='http://127.0.0.1:'+handle.app.getHttpServer().address().port
    pending=[fetch(origin+'/health/ready'),fetch(origin+'/health/ready')]
    await until(()=>checks===2)
    const rejected=await fetch(origin+'/health/ready')
    assert.equal(rejected.status,503);assert.deepEqual(await rejected.json(),{status:'unavailable'})
    assert.equal(rejected.headers.get('retry-after'),'1');assert.equal(checks,2)
    const domain=await fetch(origin+'/v1/me')
    assert.equal(domain.status,503);assert.equal(domain.headers.get('retry-after'),'1')
    assert.equal((await domain.json()).code,'temporarily_unavailable')
    assert.equal((await fetch(origin+'/health/live')).status,200)
    release()
    for(const result of await Promise.all(pending)){assert.equal(result.status,200);await result.json()}
    assert.equal((await fetch(origin+'/health/ready')).status,200)
    assert.equal((await fetch(origin+'/v1/me')).status,401)
    await until(()=>handle.telemetry.snapshot().activeRequests===0)
    const snapshot=handle.telemetry.drain()
    assert.equal(snapshot.peakHandlers,2);assert.equal(snapshot.activeHandlers,0);assert.equal(snapshot.shed,2);assert.equal(snapshot.groups.domain.serverError,1);assert.equal(snapshot.groups.domain.authRejected,1)
    assert.equal(snapshot.groups.ready.completed,4);assert.equal(snapshot.groups.ready.serverError,1)
    assert.deepEqual(snapshot.alerts,['handler_capacity_exceeded','readiness_unavailable'])
    assert.equal(handle.telemetry.snapshot().started,0)
  }finally{release();await Promise.allSettled(pending);await handle.close()}
})
test('B08-03 disconnected client does not release in-flight handler capacity',async()=>{
  let release, checks=0
  const gate=new Promise(resolve=>{release=resolve})
  const handle=await createApi(loadConfig({ARAMA_ENV:'test',ARAMA_HTTP_MAX_ACTIVE:'1'}),{async check(){checks++;await gate;return 'available'},async close(){}})
  const controller=new AbortController()
  let pending
  try{
    await handle.app.listen(0,'127.0.0.1')
    const origin='http://127.0.0.1:'+handle.app.getHttpServer().address().port
    pending=fetch(origin+'/health/ready',{signal:controller.signal}).catch(e=>e)
    await until(()=>checks===1)
    controller.abort();assert.equal((await pending).name,'AbortError')
    await until(()=>handle.telemetry.snapshot().groups.ready.aborted===1)
    assert.equal(handle.telemetry.snapshot().activeHandlers,1)
    assert.equal((await fetch(origin+'/health/ready')).status,503)
    release();await until(()=>handle.telemetry.snapshot().activeHandlers===0)
    assert.equal((await fetch(origin+'/health/ready')).status,200)
  }finally{release();controller.abort();await pending;await handle.close()}
})
test('B08-03 fixed-cardinality metrics, parser failures, no raw request/error data and no metrics endpoint',async()=>{
  const iam=loadConfig({ARAMA_ENV:'test',ARAMA_IDENTITY_URL:'postgres://arama_identity_runtime:identity-local@127.0.0.1:1/arama_test',ARAMA_TENANT_URL:'postgres://arama_tenant_runtime:tenant-local@127.0.0.1:1/arama_test',ARAMA_AUTH_PEPPER:'a'.repeat(64)})
  const handle=await createApi(iam,{async check(){throw new Error(marker)},async close(){}})
  try{
    const fastify=handle.app.getHttpAdapter().getInstance()
    const ready=await fastify.inject('/health/ready')
    assert.equal(ready.statusCode,500);assert(!ready.body.includes(marker))
    for(const path of ['/metrics','/v1/'+marker]){
      const response=await fastify.inject({url:path,headers:{'x-correlation-id':marker,'x-forwarded-host':marker}})
      assert.equal(response.statusCode,404);assert(!response.body.includes(marker));assert.notEqual(response.headers['x-correlation-id'],marker)
    }
    for(const [type,payload,expected] of [['application/json','{"'+marker+'":',400],['application/json',JSON.stringify({value:marker.repeat(2000)}),413],['application/x-unknown',marker,415]]){
      const response=await fastify.inject({method:'POST',url:'/v1/auth/challenges',headers:{'content-type':type},payload})
      assert.equal(response.statusCode,expected);assert(!response.body.includes(marker))
    }
    const report=handle.telemetry.snapshot()
    assert.equal(report.groups.ready.serverError,1)
    assert.equal(report.groups.auth.clientError,3)
    assert.equal(report.groups.other.clientError+report.groups.domain.clientError,2)
    assert.equal(report.activeHandlers,0);assert.equal(report.activeRequests,0)
    assert(!JSON.stringify(report).includes(marker))
    assert(report.alerts.includes('readiness_unavailable'))
  }finally{await handle.close()}
})
test('B08-03 worker counts safe outcomes including unknown commit without retrying blindly',async()=>{
  const telemetry=new WorkerTelemetry()
  const leases=Array.from({length:5},(_,i)=>({id:marker+i,leaseToken:marker}))
  let calls=0
  const statuses=['done','retry','dead','stale']
  const repo={async expire(){return 2},async claim(){return leases},async execute(){const index=calls++;if(index===4)throw new Error(marker);return statuses[index]},async close(){}}
  const signal=new AbortController().signal
  assert.equal(await runOpsCycle(repo,marker,signal,r=>telemetry.observe(r)),'degraded')
  assert.equal(calls,5)
  assert.equal(await runOpsCycle({...repo,async expire(){throw new Error(marker)},async claim(){throw new Error(marker)}},marker,signal,r=>telemetry.observe(r)),'degraded')
  const report=telemetry.drain()
  assert.equal(report.cycles,2);assert.equal(report.expired,2);assert.equal(report.claimed,5)
  for(const key of ['done','retry','dead','stale','unknown','expireErrors','claimErrors'])assert.equal(report[key],1,key)
  assert.equal(report.unprocessed,0);assert(!JSON.stringify(report).includes(marker))
  assert(report.alerts.includes('worker_unknown_outcome'));assert.equal(telemetry.drain().cycles,0)
  const lines=[]
  const stop=startLocalEmitter(1000,()=>telemetry.drain(),x=>lines.push(x))
  stop();stop();assert.equal(lines.length,1);assert.equal(JSON.parse(lines[0]).component,'synthetic_worker')
})
test('B08-03 config bounds and decoded credential separation',()=>{
  assert.equal(loadConfig({}).httpMaxActive,64)
  assert.equal(loadConfig({}).telemetryIntervalMs,undefined)
  assert.equal(loadConfig({ARAMA_TELEMETRY_INTERVAL_MS:'1000'}).telemetryIntervalMs,1000)
  for(const env of [{ARAMA_HTTP_MAX_ACTIVE:'0'},{ARAMA_HTTP_MAX_ACTIVE:'257'},{ARAMA_TELEMETRY_INTERVAL_MS:'999'},{ARAMA_TELEMETRY_INTERVAL_MS:'60001'},{ARAMA_DATABASE_URL:'postgres://arama_probe:bad%ZZ@localhost/arama_dev'},{ARAMA_WORKER_URL:'postgres://arama_worker_runtime:bad%ZZ@localhost/arama_dev'},{
    ARAMA_IDENTITY_URL:'postgres://arama_identity_runtime:fake-secret@localhost/arama_dev',
    ARAMA_TENANT_URL:'postgres://arama_tenant_runtime:fake-%73ecret@localhost/arama_dev',ARAMA_AUTH_PEPPER:'a'.repeat(64)
  }])assert.throws(()=>loadConfig(env),e=>e.name==='ConfigurationError'&&!e.message.includes('fake-secret')&&!e.message.includes('bad%ZZ'))
})
