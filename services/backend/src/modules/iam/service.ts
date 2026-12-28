import { createHmac, randomBytes, randomInt, randomUUID } from 'node:crypto'
import pg from 'pg'
import { HttpException } from '@nestjs/common'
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
const noDelivery: OtpDelivery={async send() {}}

export class IamService {
  private identity: pg.Pool
  private tenant: pg.Pool
  private pepper: string
  constructor(config: Readonly<Config>, private delivery: OtpDelivery=noDelivery) {
    if (!config.iam) throw new Error('IAM disabled')
    const pool=(connectionString:string)=>new pg.Pool({connectionString,max:config.dbPoolMax,
      connectionTimeoutMillis:config.dbTimeoutMs,statement_timeout:config.dbTimeoutMs,query_timeout:config.dbTimeoutMs,
      options:'-c search_path=pg_catalog',application_name:'arama_synthetic_iam',allowExitOnIdle:true})
    this.identity=pool(config.iam.identityUrl); this.tenant=pool(config.iam.tenantUrl)
    this.identity.on('error',()=>{}); this.tenant.on('error',()=>{})
    this.pepper=config.iam.pepper
  }
  async close() { await Promise.all([this.identity.end(),this.tenant.end()]) }
  private hash(domain:string,value:string) { return digest(this.pepper,domain,value) }
  private async invoke(pool:pg.Pool,query:string,params:unknown[]):Promise<Json> {
    let response: pg.QueryResult<{value:Json}>
    try { response=await pool.query(query,params) } catch(error) {
      const code=typeof error==='object'&&error&&'code' in error?String(error.code):''
      const expected:Record<string,number>={AR400:400,AR403:403,AR404:404,AR409:409,AR412:412,AR422:422,'23505':409,'23514':400,'22007':400,'22008':400,'22P02':400}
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
  async verify(id:string,code:string,deviceLabel:string,correlation:string) {
    const accessToken=randomBytes(32).toString('base64url'),refreshToken=randomBytes(32).toString('base64url')
    const result=await this.auth('verify',{id,verifierHash:this.hash('otp',id+':'+code),
      deviceLabel,accessHash:this.hash('access',accessToken),refreshHash:this.hash('refresh',refreshToken)},correlation)
    return {...result,accessToken,refreshToken}
  }
  async refresh(old:string,correlation:string) {
    if (!tokenPattern.test(old)) fail(401)
    const accessToken=randomBytes(32).toString('base64url'),refreshToken=randomBytes(32).toString('base64url')
    const result=await this.auth('refresh',{oldHash:this.hash('refresh',old),accessHash:this.hash('access',accessToken),
      refreshHash:this.hash('refresh',refreshToken)},correlation)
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
  private access(header:unknown):Buffer {
    if(typeof header!=='string'||!header.startsWith('Bearer ')||!tokenPattern.test(header.slice(7))) fail(401)
    return Buffer.from(this.hash('access',header.slice(7)),'hex')
  }
  self(op:string,bearer:unknown,body:Json,correlation:string) {
    const extended=['requestOnboarding','readOnboarding','acceptInvitation'].includes(op)
    const query=op==='privatePractice'?'SELECT arama.b603c_identity($1,$2::bytea,$3::jsonb,$4::uuid) AS value':extended?'SELECT arama.b603b_identity($1,$2::bytea,$3::jsonb,$4::uuid) AS value':'SELECT arama.b603_identity($1,$2::bytea,$3::jsonb,$4::uuid) AS value'
    return this.invoke(this.identity,query,
      [op,this.access(bearer),JSON.stringify(body),correlation])
  }
  scoped(op:string,bearer:unknown,context:unknown,body:Json,correlation:string) {
    const access=this.access(bearer)
    if(typeof context!=='string'||!uuidPattern.test(context)) fail(400)
    const extended=['decideOnboarding','inviteMembership','decideReview','verifyGrant','revokeGrant','team'].includes(op)
    const catalog=['readProfile','updateProfile','services','createService','updateService','assignProvider'].includes(op)
    const query=catalog?'SELECT arama.b603c_catalog($1,$2::bytea,$3::uuid,$4::jsonb,$5::uuid) AS value':extended?'SELECT arama.b603b_tenant($1,$2::bytea,$3::uuid,$4::jsonb,$5::uuid) AS value':'SELECT arama.b603_tenant($1,$2::bytea,$3::uuid,$4::jsonb,$5::uuid) AS value'
    return this.invoke(this.tenant,query,
      [op,access,context,JSON.stringify(body),correlation])
  }
}
