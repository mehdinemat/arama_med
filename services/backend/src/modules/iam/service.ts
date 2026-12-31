import { createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto'
import pg from 'pg'
import { HttpException } from '@nestjs/common'
import { SlotUnavailableError } from '../../platform/http/errors.js'
import type { FastifyRequest, FastifyReply } from 'fastify'
import type { ContactKeyring, WebConfig } from '../../platform/config/iam-config.js'
import { fixtureContact, sealContact, openContact } from './contact.js'
import type { Config } from '../../platform/config/config.js'
export type Json = Record<string, unknown>
export interface OtpDelivery { send(recipient: string, code: string, challengeId: string): Promise<void>; invitation?(recipient:string, token:string, invitationId:string):Promise<void> }
export const syntheticRecipient = /^fixture-[a-z0-9-]{1,60}$/
const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const tokenPattern=/^[A-Za-z0-9_-]{43}$/
export const digest = (pepper: string, domain: string, value: string) => createHmac('sha256',Buffer.from(pepper,'hex')).update(domain).update('\0').update(value).digest('hex')
export function fail(status: number): never { throw new HttpException('Request rejected',status) }

// Tests inject an in-process fixture delivery receiver. Default discards OTP; never logs it
// or transports a code outside the synthetic environment.
const ACCESS_COOKIE='__Host-arama-access',REFRESH_COOKIE='__Host-arama-refresh'
const webCredential=Symbol('web-credential')
type WebCredential={ [webCredential]:true; access:string }
function cookies(req:FastifyRequest):{access?:string;refresh?:string} {
  const found:Record<string,string>=Object.create(null)
  const raw=req.headers.cookie
  if(!raw)return {}
  for(const pair of raw.split(';')){
    const at=pair.indexOf('='),name=(at<0?pair:pair.slice(0,at)).trim()
    if(name!==ACCESS_COOKIE&&name!==REFRESH_COOKIE)continue
    if(at<1||Object.hasOwn(found,name))fail(400)
    const value=pair.slice(at+1).trim()
    if(!tokenPattern.test(value))fail(401)
    found[name]=value
  }
  return {...(found[ACCESS_COOKIE]?{access:found[ACCESS_COOKIE]}:{}),...(found[REFRESH_COOKIE]?{refresh:found[REFRESH_COOKIE]}:{})}
}
function cookie(name:string,value:string,age:number):string {
  return name+'='+value+'; Path=/; Max-Age='+age+'; Secure; HttpOnly; SameSite=Strict'
}
const noDelivery: OtpDelivery={async send() {}}

export class IamService {
  private identity: pg.Pool
  private tenant: pg.Pool
  private pepper: string
  private contact: Readonly<ContactKeyring>|undefined
  private web: Readonly<WebConfig>|undefined
  constructor(config: Readonly<Config>, private delivery: OtpDelivery=noDelivery) {
    if (!config.iam) throw new Error('IAM disabled')
    const pool=(connectionString:string)=>new pg.Pool({connectionString,max:config.dbPoolMax,
      connectionTimeoutMillis:config.dbTimeoutMs,statement_timeout:config.dbTimeoutMs,query_timeout:config.dbTimeoutMs,
      options:'-c search_path=pg_catalog',application_name:'arama_synthetic_iam',allowExitOnIdle:true})
    this.identity=pool(config.iam.identityUrl); this.tenant=pool(config.iam.tenantUrl)
    this.identity.on('error',()=>{}); this.tenant.on('error',()=>{})
    this.pepper=config.iam.pepper
    this.contact=config.iam.contact;this.web=config.iam.web
  }
  async close() { await Promise.all([this.identity.end(),this.tenant.end()]) }
  private hash(domain:string,value:string) { return digest(this.pepper,domain,value) }
  private async invoke(pool:pg.Pool,query:string,params:unknown[]):Promise<Json> {
    let response: pg.QueryResult<{value:Json}>
    try { response=await pool.query(query,params) } catch(error) {
      const code=typeof error==='object'&&error&&'code' in error?String(error.code):''
      if(code==='AR406'||code==='23P01')throw new SlotUnavailableError()
      const expected:Record<string,number>={AR400:400,AR403:403,AR404:404,AR409:409,AR412:412,AR422:422,AR429:429,'23505':409,'23514':400,'22007':400,'22008':400,'22P02':400,'40P01':409,'40001':409}
      fail(expected[code]??503)
    }
    const value=response.rows[0]?.value
    if (!value || typeof value!=='object') fail(503)
    if (typeof value.error==='number') fail(value.error)
    return value
  }
  private auth(op:string,body:Json,correlation:string) {
    return this.invoke(this.identity,'SELECT arama.b603_auth($1,$2::jsonb,$3::uuid) AS value',[op,JSON.stringify(body),correlation])
  }
  async challenge(recipient:string,correlation:string) {
    if (!syntheticRecipient.test(recipient)) fail(400)
    const id=randomUUID(),code=randomInt(0,1000000).toString().padStart(6,'0')
    const value=await this.auth('challenge',{id,recipientHash:this.hash('recipient',recipient),verifierHash:this.hash('otp',id+':'+code)},correlation)
    await this.delivery.send(recipient,code,id)
    return value
  }
  async verify(id:string,code:string,deviceLabel:string,correlation:string,web=false) {
    const accessToken=randomBytes(32).toString('base64url'),refreshToken=randomBytes(32).toString('base64url')
    const result=await this.auth('verify',{id,verifierHash:this.hash('otp',id+':'+code),
      deviceLabel,accessHash:this.hash(web?'web-access':'access',accessToken),refreshHash:this.hash(web?'web-refresh':'refresh',refreshToken)},correlation)
    return {...result,accessToken,refreshToken}
  }
  async refresh(old:string,correlation:string,web=false) {
    if (!tokenPattern.test(old)) fail(401)
    const accessToken=randomBytes(32).toString('base64url'),refreshToken=randomBytes(32).toString('base64url')
    const result=await this.auth('refresh',{oldHash:this.hash(web?'web-refresh':'refresh',old),accessHash:this.hash(web?'web-access':'access',accessToken),
      refreshHash:this.hash(web?'web-refresh':'refresh',refreshToken)},correlation)
    return {...result,accessToken,refreshToken}
  }
  async invite(bearer:unknown,context:unknown,body:Json,correlation:string,op='invitePatient') {
    const recipient=body.recipient
    if(typeof recipient!=='string'||!syntheticRecipient.test(recipient))fail(400)
    const token=randomBytes(32).toString('base64url')
    const {recipient: _recipient,...intent}=body
    const result=await this.scoped(op,bearer,context,{...intent,recipientHash:this.hash('recipient',recipient),tokenHash:this.hash('invitation',token)},correlation)
    const {deliver,...view}=result
    if(deliver===true&&typeof view.id==='string')await this.delivery.invitation?.(recipient,token,view.id)
    return view
  }
  accept(bearer:unknown,body:Json,correlation:string) {
    const token=body.token
    if(typeof token!=='string'||!tokenPattern.test(token))fail(400)
    const {token:_token,...rest}=body
    return this.self('acceptInvitation',bearer,{...rest,tokenHash:this.hash('invitation',token)},correlation)
  }
  private webRpc(op:string,refresh:string,access:string|undefined,correlation:string) {
    return this.invoke(this.identity,'SELECT arama.b603d_web($1,$2::bytea,$3::bytea,$4::uuid) AS value',
      [op,Buffer.from(this.hash('web-refresh',refresh),'hex'),access?Buffer.from(this.hash('web-access',access),'hex'):null,correlation])
  }
  private webGate(req:FastifyRequest,origin:boolean) {
    if(!this.web)fail(404)
    if(req.protocol!=='https'||req.headers.host!==new URL(this.web.origin).host)fail(403)
    if(origin?req.headers.origin!==this.web.origin:(req.headers.origin!==undefined&&req.headers.origin!==this.web.origin))fail(403)
  }
  private csrf(refresh:string) {return this.hash('web-csrf',refresh)}
  private checkCsrf(req:FastifyRequest,refresh:string) {
    const value=req.headers['x-csrf-token']
    if(typeof value!=='string'||!/^[a-f0-9]{64}$/.test(value)||!timingSafeEqual(Buffer.from(value,'hex'),Buffer.from(this.csrf(refresh),'hex')))fail(403)
  }
  rejectNativeWeb(req:FastifyRequest) {
    const c=cookies(req)
    if(c.access||c.refresh||req.headers.origin!==undefined)fail(403)
  }
  async credential(req:FastifyRequest):Promise<unknown> {
    const c=cookies(req)
    if(!c.access&&!c.refresh)return req.headers.authorization
    if(req.headers.authorization!==undefined)fail(400)
    const mutation=!['GET','HEAD','OPTIONS'].includes(req.method)
    this.webGate(req,mutation)
    if(!c.access||!c.refresh)fail(401)
    if(mutation)this.checkCsrf(req,c.refresh)
    await this.webRpc('pair',c.refresh,c.access,req.id)
    return {[webCredential]:true,access:c.access} as WebCredential
  }
  private clearWeb(reply:FastifyReply) {
    reply.header('set-cookie',[cookie(ACCESS_COOKIE,'',0),cookie(REFRESH_COOKIE,'',0)])
  }
  private async webResponse(reply:FastifyReply,result:Json,correlation:string) {
    const access=result.accessToken,refresh=result.refreshToken
    if(typeof access!=='string'||typeof refresh!=='string'||typeof result.accessExpiresAt!=='string')fail(503)
    const state=await this.webRpc('csrf',refresh,undefined,correlation)
    const maxAge=Math.max(0,Math.floor((Date.parse(String(state.refreshExpiresAt))-Date.now())/1000))
    const accessAge=Math.max(0,Math.min(900,Math.floor((Date.parse(result.accessExpiresAt)-Date.now())/1000)))
    if(!Number.isFinite(maxAge)||!Number.isFinite(accessAge))fail(503)
    reply.header('set-cookie',[cookie(ACCESS_COOKIE,access,accessAge),cookie(REFRESH_COOKIE,refresh,Math.min(2592000,maxAge))])
    return {expiresAt:result.accessExpiresAt,csrfToken:this.csrf(refresh)}
  }
  async webVerify(req:FastifyRequest,reply:FastifyReply,id:string,code:string,label:string) {
    this.webGate(req,true)
    if(req.headers.authorization!==undefined)fail(400)
    const c=cookies(req);if(c.access||c.refresh)fail(409)
    return this.webResponse(reply,await this.verify(id,code,label,req.id,true),req.id)
  }
  async webRefresh(req:FastifyRequest,reply:FastifyReply) {
    this.webGate(req,true)
    if(req.headers.authorization!==undefined)fail(400)
    const c=cookies(req);if(!c.refresh)fail(401)
    this.checkCsrf(req,c.refresh)
    // Replay still reaches the rotation routine, which revokes the family.
    return this.webResponse(reply,await this.refresh(c.refresh,req.id,true),req.id)
  }
  async webCsrf(req:FastifyRequest,reply:FastifyReply) {
    this.webGate(req,false)
    // Safe bootstrapping after a reload/expired access cookie: no CORS, exact browser
    // same-origin fetch metadata and a custom header; refresh token remains HttpOnly.
    if(req.headers.authorization!==undefined||req.headers['sec-fetch-site']!=='same-origin'||req.headers['x-arama-csrf-request']!=='1')fail(403)
    const c=cookies(req);if(!c.refresh){this.clearWeb(reply);fail(401)}
    try{await this.webRpc('csrf',c.refresh,undefined,req.id)}catch(error){
      if(error instanceof HttpException&&error.getStatus()===401)this.clearWeb(reply)
      throw error
    }
    return {csrfToken:this.csrf(c.refresh)}
  }
  async webLogout(req:FastifyRequest,reply:FastifyReply) {
    this.webGate(req,true)
    if(req.headers.authorization!==undefined)fail(400)
    const c=cookies(req);if(!c.refresh)fail(401)
    this.checkCsrf(req,c.refresh)
    await this.webRpc('logout',c.refresh,undefined,req.id)
    this.clearWeb(reply)
    return {ok:true}
  }
  private access(header:unknown):Buffer {
    if(typeof header==='object'&&header!==null&&webCredential in header) {
      const c=header as WebCredential
      return Buffer.from(this.hash('web-access',c.access),'hex')
    }
    if(typeof header!=='string'||!header.startsWith('Bearer ')||!tokenPattern.test(header.slice(7))) fail(401)
    return Buffer.from(this.hash('access',header.slice(7)),'hex')
  }
  self(op:string,bearer:unknown,body:Json,correlation:string) {
    if(op==='recoverSelf')return this.invoke(this.identity,'SELECT arama.b613_recover_self($1::bytea,$2::jsonb) AS value',[this.access(bearer),JSON.stringify(body)])
    const extended=['requestOnboarding','readOnboarding','acceptInvitation'].includes(op)
    const query=['contexts','myOnboarding'].includes(op)?'SELECT arama.b618_identity($1,$2::bytea,$3::jsonb,$4::uuid) AS value':op==='privatePractice'?'SELECT arama.b603c_identity($1,$2::bytea,$3::jsonb,$4::uuid) AS value':extended?'SELECT arama.b603b_identity($1,$2::bytea,$3::jsonb,$4::uuid) AS value':'SELECT arama.b603_identity($1,$2::bytea,$3::jsonb,$4::uuid) AS value'
    return this.invoke(this.identity,query,
      [op,this.access(bearer),JSON.stringify(body),correlation])
  }
  async scoped(op:string,bearer:unknown,context:unknown,body:Json,correlation:string) {
    const access=this.access(bearer)
    if(typeof context!=='string'||!uuidPattern.test(context)) fail(400)
    if(op==='recoverScoped')return this.invoke(this.tenant,'SELECT arama.b613_recover_scoped($1::bytea,$2::uuid,$3::jsonb) AS value',[access,context,JSON.stringify(body)])
    let input=body
    if(Object.hasOwn(body,'contact')){
      const value=body.contact
      if(!this.contact||typeof value!=='string'||!fixtureContact.test(value)||!['createRecord','updateRecord'].includes(op))fail(422)
      const {contact:_contact,...rest}=body
      // Deterministic UUID for create retry only; digest is domain-separated from auth.
      let recordId=String(body.id)
      if(op==='createRecord'){
        const bytes=Buffer.from(this.hash('contact-record-id',context.toLowerCase()+':'+String(body.key).toLowerCase()).slice(0,32),'hex')
        bytes[6]=(bytes[6]!&15)|64;bytes[8]=(bytes[8]!&63)|128
        const h=bytes.toString('hex');recordId=h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20)
      }
      if(!uuidPattern.test(recordId))fail(400)
      input={...rest,...(op==='createRecord'?{contactRecordId:recordId}:{}),
        contactFingerprint:this.hash('contact-intent',recordId.toLowerCase()+':'+value),
        contactEnvelope:sealContact(this.contact,recordId,value)}
    }
    const result=await this.invoke(this.tenant,['onboardingQueue','membershipAuthority','archivedHistory'].includes(op)?'SELECT arama.b618_scoped($1,$2::bytea,$3::uuid,$4::jsonb,$5::uuid) AS value':['recordLifecyclePreview','recordLifecycleChange'].includes(op)?'SELECT arama.b617_lifecycle($1,$2::bytea,$3::uuid,$4::jsonb,$5::uuid) AS value':['recordAccessInvitations','accessReviewQueue'].includes(op)?'SELECT arama.b616_access($1,$2::bytea,$3::uuid,$4::jsonb,$5::uuid) AS value':['providerCandidates','seriesRescheduleImpact'].includes(op)?'SELECT arama.b615_discovery($1,$2::bytea,$3::uuid,$4::jsonb,$5::uuid) AS value':['ownProfile','noteShareOptions','sharedNoteCases'].includes(op)?'SELECT arama.b614_discovery($1,$2::bytea,$3::uuid,$4::jsonb,$5::uuid) AS value':(op.startsWith('checkout')||op==='conversationCases')?'SELECT arama.b612_checkout($1,$2::bytea,$3::uuid,$4::jsonb,$5::uuid) AS value':['invitePatient','verifyGrant'].includes(op)?'SELECT arama.b605_grant($1,$2::bytea,$3::uuid,$4::jsonb,$5::uuid) AS value':['recordCases','caseDrafts','patientBookingOptions'].includes(op)?'SELECT arama.b611_discovery($1,$2::bytea,$3::uuid,$4::jsonb,$5::uuid) AS value':'SELECT arama.b610_dispatch($1,$2::bytea,$3::uuid,$4::jsonb,$5::uuid) AS value',
      [op,access,context,JSON.stringify(input),correlation])
    const {contactEnvelope,...view}=result
    if(contactEnvelope!==undefined&&this.contact){
      if(typeof contactEnvelope!=='string'||typeof view.id!=='string')fail(503)
      try {return {...view,contact:openContact(this.contact,view.id,contactEnvelope)}} catch {fail(503)}
    }
    return view
  }
}
