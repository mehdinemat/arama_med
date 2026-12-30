import { performance } from 'node:perf_hooks'
import { HttpException, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { defer, finalize, of } from 'rxjs'

// Fixed categories only: no path, account, workspace, request ID, IP, headers, or payload.
const groups=['live','ready','auth','domain','other'] as const
type Group=typeof groups[number]
const limits=[5,10,25,50,100,250,500,1000,2500,5000,10000] as const
function group(route:string|undefined):Group{
  if(route==='/health/live')return 'live'
  if(route==='/health/ready')return 'ready'
  if(route?.startsWith('/v1/auth/'))return 'auth'
  if(route?.startsWith('/v1/'))return 'domain'
  return 'other'
}
function counters(){
  return {completed:0,aborted:0,success:0,clientError:0,serverError:0,authRejected:0,rateLimited:0,
    durationMsTotal:0,durationMsMax:0,latencyBuckets:Array.from({length:limits.length+1},()=>0)}
}
function newWindow(activeRequests:number,activeHandlers:number){
  return {started:0,admitted:0,shed:0,peakRequests:activeRequests,peakHandlers:activeHandlers,
    groups:Object.fromEntries(groups.map(key=>[key,counters()])) as Record<Group,ReturnType<typeof counters>>}
}
export class HttpTelemetry {
  private activeRequests=0
  private activeHandlers=0
  private window=newWindow(0,0)
  private epoch=performance.now()
  constructor(readonly maxHandlers:number){}
  begin(route:string|undefined){
    const category=group(route),started=performance.now()
    this.activeRequests++;this.window.started++
    this.window.peakRequests=Math.max(this.window.peakRequests,this.activeRequests)
    let finished=false
    return (status?:number)=>{
      if(finished)return
      finished=true;this.activeRequests--
      const c=this.window.groups[category]
      if(status===undefined){c.aborted++;return}
      const elapsed=Math.max(0,performance.now()-started)
      c.completed++
      if(status>=200&&status<400)c.success++
      else if(status>=400&&status<500)c.clientError++
      else if(status>=500)c.serverError++
      if(status===401||status===403)c.authRejected++
      if(status===429)c.rateLimited++
      c.durationMsTotal+=elapsed;c.durationMsMax=Math.max(c.durationMsMax,elapsed)
      const index=limits.findIndex(limit=>elapsed<=limit)
      c.latencyBuckets[index<0?limits.length:index]!++
    }
  }
  enter():undefined|(()=>void){
    if(this.activeHandlers>=this.maxHandlers){this.window.shed++;return undefined}
    this.activeHandlers++;this.window.admitted++
    this.window.peakHandlers=Math.max(this.window.peakHandlers,this.activeHandlers)
    let left=false
    return ()=>{if(!left){left=true;this.activeHandlers--}}
  }
  snapshot(){
    const w=structuredClone(this.window)
    const alerts:string[]=[]
    const values=Object.values(w.groups)
    const business=[w.groups.auth,w.groups.domain,w.groups.other]
    const completed=business.reduce((n,c)=>n+c.completed,0),errors=business.reduce((n,c)=>n+c.serverError,0)
    if(w.shed>0)alerts.push('handler_capacity_exceeded')
    if(w.groups.ready.serverError>0)alerts.push('readiness_unavailable')
    if(completed>=20&&errors/completed>=0.05)alerts.push('server_error_ratio')
    if(values.reduce((n,c)=>n+c.authRejected+c.rateLimited,0)>=10)alerts.push('access_rejections_burst')
    if(values.some(c=>c.durationMsMax>=2000))alerts.push('slow_response')
    return {component:'api' as const,windowMs:Math.round(performance.now()-this.epoch),activeRequests:this.activeRequests,
      activeHandlers:this.activeHandlers,maxHandlers:this.maxHandlers,bucketUpperMs:[...limits,'overflow'],...w,alerts}
  }
  drain(){const report=this.snapshot();this.window=newWindow(this.activeRequests,this.activeHandlers);this.epoch=performance.now();return report}
}

// Admission applies to Nest controller work, not just connected sockets. A disconnected
// client does not release its slot until the handler actually settles. Liveness bypasses
// the gate; readiness reports unavailable on overload without starting another DB probe.
export class LocalAdmission implements NestInterceptor {
  constructor(private telemetry:HttpTelemetry){}
  intercept(context:ExecutionContext,next:CallHandler){
    const req=context.switchToHttp().getRequest<FastifyRequest>()
    const reply=context.switchToHttp().getResponse<FastifyReply>()
    const route=req.routeOptions.url
    if(route==='/health/live')return next.handle()
    const release=this.telemetry.enter()
    if(!release){
      reply.header('retry-after','1')
      if(route==='/health/ready'){reply.code(503);return of({status:'unavailable'})}
      throw new HttpException('Local capacity exceeded',503)
    }
    return defer(()=>next.handle()).pipe(finalize(release))
  }
}
