import {routes,schemas,validate,validateBody,validateResponse,type OperationName,type operations,type WireSchema} from '@arama/api-contracts'
export type { OperationName } from '@arama/api-contracts'

type Op<K extends OperationName> = operations[K]
type Params<K extends OperationName> = Op<K>['parameters']
type HeadersOf<K extends OperationName> = NonNullable<Params<K>['header']>
type Query<K extends OperationName> = NonNullable<Params<K>['query']>
type Body<K extends OperationName> = Op<K> extends {requestBody?:{content:{'application/json':infer B}}}?B:never
type RequiredHeader<K extends OperationName,N extends string,P extends string> =
  [HeadersOf<K>] extends [never]?{[X in P]?:never}:HeadersOf<K> extends Record<N,string>?{[X in P]:string}:{[X in P]?:never}
type QueryOption<K extends OperationName> = [Query<K>] extends [never]?{query?:never}:{} extends Query<K>?{query?:Query<K>}:{query:Query<K>}
type BodyOption<K extends OperationName> = K extends 'attachmentContent'?{body:ArrayBuffer}:
  [Body<K>] extends [never]?{body?:never}:Op<K> extends {requestBody:unknown}?{body:Body<K>}:{body?:Body<K>}
type PathOption<K extends OperationName> = Params<K> extends {path:{id:string}}?{id:string}:{id?:never}
export type CallOptions<K extends OperationName> = PathOption<K>&QueryOption<K>&BodyOption<K>&
  RequiredHeader<K,'X-Context-Id','contextId'>&RequiredHeader<K,'Idempotency-Key','idempotencyKey'>&
  RequiredHeader<K,'If-Match','revision'>&{signal?:AbortSignal}
export type Result<K extends OperationName> = K extends 'attachmentDownload'?ArrayBuffer:
  Op<K>['responses'][200] extends {content:{'application/json':infer R}}?R:never

export type Transport = {
  kind:'native'
  // Only local HTTP targets may be explicitly enabled for synthetic development.
  origin:string
  allowInsecureLocal?:boolean
  getAccessToken:()=>string|undefined|Promise<string|undefined>
}|{
  kind:'web'
  // Relative same-origin /v1 only; browser owns HttpOnly cookies.
  getCsrfToken:()=>string|undefined|Promise<string|undefined>
}
type Fetch = (url:string,init:RequestInit)=>Promise<Response>
type ErrorKind='invalid_input'|'missing_session'|'http'|'transport'|'invalid_response'
export class ApiError extends Error {
  constructor(public readonly kind:ErrorKind,public readonly status?:number,public readonly code?:string,public readonly correlationId?:string,public readonly retryAfterSeconds?:number,public readonly outcomeUnknown=false){
    super(kind);this.name='ApiError'
  }
}
const tokenPattern=/^[A-Za-z0-9_-]{43}$/
const csrfPattern=/^[a-f0-9]{64}$/
const uuidSchema:WireSchema=schemas.Id.properties.id
const own=(o:object,k:string)=>Object.prototype.hasOwnProperty.call(o,k)
function input():never{throw new ApiError('invalid_input')}
function nativePrefix(transport:Extract<Transport,{kind:'native'}>):string{
  // React Native has a partial URL implementation; parse only exact fixture loopback origins here.
  const local=/^http:\/\/(localhost|127\.0\.0\.1|\[::1\]|10\.0\.2\.2)(?::([1-9][0-9]{0,4}))?\/?$/.exec(transport.origin)
  if(transport.allowInsecureLocal&&local&&(!local[2]||Number(local[2])<=65535))return transport.origin.replace(/\/$/,'')+'/v1'
  let u:URL
  try{u=new URL(transport.origin)}catch{return input()}
  if(u.username||u.password||u.pathname!=='/'||u.search||u.hash)return input()
  if(u.protocol!=='https:')return input()
  return u.origin+'/v1'
}
const acceptedErrorCodes=new Set(['invalid_request','unauthenticated','forbidden','not_found','invalid_transition','revision_conflict','limit_exceeded','rate_limited','temporarily_unavailable','slot_unavailable'])
export class AramaClient {
  private readonly prefix:string
  constructor(private readonly transport:Transport,private readonly fetcher:Fetch=(url,init)=>fetch(url,init)){
    this.prefix=transport.kind==='native'?nativePrefix(transport):'/v1'
  }
  async call<K extends OperationName>(name:K,options:CallOptions<K>):Promise<Result<K>>{
    if(!own(routes,name)||!options||typeof options!=='object')return input()
    const o=options as {id?:string;query?:Record<string,unknown>;body?:unknown;contextId?:string;idempotencyKey?:string;revision?:string;signal?:AbortSignal}
    if(Object.keys(o).some(k=>!['id','query','body','contextId','idempotencyKey','revision','signal'].includes(k)))return input()
    const route=routes[name],native=this.transport.kind==='native'
    if((name==='verify'||name==='refresh')&&!native||name.startsWith('web')&&native)return input()
    let path:string=route.path
    if(path.includes('{id}')){
      if(!validate(uuidSchema,o.id))return input()
      path=path.replace('{id}',encodeURIComponent(o.id!))
    }else if(o.id!==undefined)return input()
    const query=o.query??{}
    if(!query||typeof query!=='object'||Array.isArray(query))return input()
    const queryParams=route.params.filter(p=>p.in==='query')
    if(Object.keys(query).some(k=>!queryParams.some(p=>p.name===k)))return input()
    const pieces:string[]=[]
    for(const p of queryParams){
      const v=query[p.name]
      if(v===undefined){if(p.required)return input();continue}
      if(!validate(p.schema,v))return input()
      pieces.push(encodeURIComponent(p.name)+'='+encodeURIComponent(String(v)))
    }
    const headers:Record<string,string>={accept:route.binaryOut?'application/octet-stream':'application/json'}
    for(const [param,prop] of [['X-Context-Id','contextId'],['Idempotency-Key','idempotencyKey'],['If-Match','revision']] as const){
      const h=route.params.find(p=>p.in==='header'&&p.name===param),v=o[prop]
      if(!h){if(v!==undefined)return input();continue}
      const formatted=prop==='revision'&&typeof v==='string'?'"'+v+'"':v
      if(!validate(h.schema,formatted))return input()
      headers[param]=String(formatted)
    }
    if(!validateBody(name,o.body))return input()
    let body:BodyInit|undefined
    if(route.binaryIn){headers['content-type']='application/octet-stream';body=o.body as ArrayBuffer}
    else if(o.body!==undefined){
      headers['content-type']='application/json'
      // The server cap is UTF-8 bytes; do not send a body that exceeds it.
      try{body=JSON.stringify(o.body)}catch{return input()}
      if(typeof body!=='string')return input()
      // Portable UTF-8 byte count: does not assume TextEncoder in React Native.
      let bytes=0
      for(const char of body){const code=char.codePointAt(0)!;bytes+=code<=0x7f?1:code<=0x7ff?2:code<=0xffff?3:4}
      if(bytes>16384)return input()
    }
    if(this.transport.kind==='native'&&(route.auth==='self'||route.auth==='scoped')){
      const access=await this.transport.getAccessToken()
      if(typeof access!=='string'||!tokenPattern.test(access))throw new ApiError('missing_session')
      headers.authorization='Bearer '+access
    }
    if(this.transport.kind==='web'){
      if(name==='webCsrf')headers['X-Arama-CSRF-Request']='1'
      const csrfRequired=name==='webRefresh'||name==='webLogout'||((route.auth==='self'||route.auth==='scoped')&&route.method!=='GET')
      if(csrfRequired){
        const csrf=await this.transport.getCsrfToken()
        if(typeof csrf!=='string'||!csrfPattern.test(csrf))throw new ApiError('missing_session')
        headers['X-CSRF-Token']=csrf
      }
    }
    const mutating=route.method!=='GET'
    let res:Response
    try{
      // No automatic refresh, command retry, new idempotency key, or redirects.
      // Callers must reconcile an unknown command outcome with the original key.
      res=await this.fetcher(this.prefix+path+(pieces.length?'?'+pieces.join('&'):''),{
        method:route.method,headers,body,credentials:native?'omit':'same-origin',redirect:'error',cache:'no-store',signal:o.signal
      })
    }catch{throw new ApiError('transport',undefined,undefined,undefined,undefined,mutating)}
    const rawCorrelation=res.headers.get('x-correlation-id')
    const correlation=validate(uuidSchema,rawCorrelation)?rawCorrelation!:undefined
    const media=res.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()
    const retry=res.headers.get('retry-after')
    if(res.status!==200){
      let code:string|undefined
      if(media==='application/json'){
        try{
          const data:unknown=await res.json()
          if(validate(schemas.Error,data)){
            const e=data as {code:string}
            if(acceptedErrorCodes.has(e.code))code=e.code
          }
        }catch{/* never propagate untrusted payload */}
      }
      throw new ApiError('http',res.status,code,correlation,retry&&/^\d{1,5}$/.test(retry)?Number(retry):undefined,mutating&&res.status>=500)
    }
    let value:unknown
    try{
      if(route.binaryOut&&media==='application/octet-stream')value=await res.arrayBuffer()
      else if(!route.binaryOut&&media==='application/json')value=await res.json()
      else throw Error('media')
      if(!validateResponse(name,value))throw Error('schema')
    }catch{throw new ApiError('invalid_response',res.status,undefined,correlation,undefined,mutating)}
    return value as Result<K>
  }
}
