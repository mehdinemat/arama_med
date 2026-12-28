import { Controller, Get, Post, Patch, Req, Inject, HttpCode } from '@nestjs/common'
import type { FastifyRequest } from 'fastify'
import { IamService, fail, type Json } from './service.js'
export const IAM_SERVICE=Symbol('IAM_SERVICE')
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const date=/^\d{4}-\d{2}-\d{2}$/
type Field='text'|'uuid'|'date'|'age'|'location'|'login'|'otp'|'locale'|'zone'|'actions'|'kind'|'uuids'
function check(value:unknown,type:Field):boolean {
  if(type==='uuids')return Array.isArray(value)&&value.length>=1&&value.length<=100&&value.every(v=>typeof v==='string'&&uuid.test(v))&&new Set(value).size===value.length
  if(type==='actions')return Array.isArray(value)&&value.length>=0&&value.length<=100&&value.every(v=>typeof v==='string'&&v.length>0&&v.length<=100)&&new Set(value).size===value.length
  if(type==='age')return typeof value==='number'&&Number.isInteger(value)&&value>=0&&value<=2400
  if(typeof value!=='string')return false
  switch(type) {
    case 'uuid':return uuid.test(value)
    case 'date':return date.test(value)&&!Number.isNaN(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value&&value<='2100-01-01'
    case 'login':return value==='login'
    case 'kind':return ['self','caregiver'].includes(value)
    case 'otp':return /^\d{6}$/.test(value)
    case 'locale':return ['fa','en'].includes(value)
    case 'zone':return value.length>0&&value.length<=100
    case 'location':return ['physical','online'].includes(value)
    default:return value.trim().length>0&&value.length<=200
  }
}
function body(req:FastifyRequest, required:Record<string,Field>={},optional:Record<string,Field>={},nonempty=false):Json {
  const b=req.body??{}
  if(typeof b!=='object'||Array.isArray(b)||b===null) fail(400)
  const o=b as Json
  if(Object.keys(o).some(k=>!Object.hasOwn(required,k)&&!Object.hasOwn(optional,k))||Object.keys(required).some(k=>!Object.hasOwn(o,k)))fail(400)
  if(nonempty&&!Object.keys(o).length)fail(400)
  for(const [k,v] of Object.entries(o)) if(!check(v,required[k]??optional[k]!))fail(400)
  return o
}
function target(req:FastifyRequest):string {
  const id=(req.params as Record<string,unknown>)?.id
  if(typeof id!=='string'||!uuid.test(id))fail(400)
  return id
}
function mutation(req:FastifyRequest,revision=false):Json {
  const key=req.headers['idempotency-key']
  if(typeof key!=='string'||!uuid.test(key))fail(400)
  const v=req.headers['if-match']
  if(revision&&(typeof v!=='string'||!/^"[1-9][0-9]{0,18}"$/.test(v)))fail(400)
  return {key,...(revision?{revision:(v as string).slice(1,-1)}:{})}
}
function page(req:FastifyRequest,search=false):Json {
  const q=(req.query??{}) as Record<string,unknown>
  if(Object.keys(q).some(k=>!['cursor','limit',...(search?['q','archived']:[])].includes(k)))fail(400)
  const result:Json={}
  if(q.limit!==undefined){if(typeof q.limit!=='string'||!/^\d{1,3}$/.test(q.limit)||+q.limit<1||+q.limit>100)fail(400);result.limit=+q.limit}
  if(q.cursor!==undefined){if(!check(q.cursor,'uuid'))fail(400);result.cursor=q.cursor}
  if(q.q!==undefined){if(!check(q.q,'text'))fail(400);result.q=q.q}
  if(q.archived!==undefined){if(q.archived!=='true'&&q.archived!=='false')fail(400);result.archived=q.archived==='true'}
  return result
}
const recordFields:Record<string,Field>={displayName:'text',birthDate:'date',reportedAgeMonths:'age',ageAsOf:'date'}
function recordBody(req:FastifyRequest,create:boolean):Json {
  // Contact fields require an approved encryption/key-management design; never store plaintext.
  if(req.body&&typeof req.body==='object'&&Object.hasOwn(req.body,'contact'))fail(422)
  const b=body(req,create?{displayName:'text'}:{},recordFields,!create)
  if((b.reportedAgeMonths!==undefined)!==(b.ageAsOf!==undefined)||(b.birthDate!==undefined&&b.reportedAgeMonths!==undefined))fail(400)
  return b
}

@Controller()
export class IamController {
  constructor(@Inject(IAM_SERVICE) private readonly iam:IamService) {}
  private self(req:FastifyRequest,op:string,payload:Json={}) {return this.iam.self(op,req.headers.authorization,payload,req.id)}
  private scoped(req:FastifyRequest,op:string,payload:Json={}) {return this.iam.scoped(op,req.headers.authorization,req.headers['x-context-id'],payload,req.id)}
  @Post('auth/challenges') @HttpCode(200) challenge(@Req() req:FastifyRequest) {
    const b=body(req,{recipient:'text',purpose:'login'});return this.iam.challenge(b.recipient as string,req.id)
  }
  @Post('auth/challenges/:id/verify') @HttpCode(200) verify(@Req() req:FastifyRequest) {
    const b=body(req,{code:'otp',deviceLabel:'text'});return this.iam.verify(target(req),b.code as string,b.deviceLabel as string,req.id)
  }
  @Post('auth/refresh') @HttpCode(200) refresh(@Req() req:FastifyRequest) {
    const b=body(req,{refreshToken:'text'});return this.iam.refresh(b.refreshToken as string,req.id)
  }
  @Get('me') me(@Req() req:FastifyRequest){return this.self(req,'me')}
  @Patch('me') updateMe(@Req() req:FastifyRequest){return this.self(req,'updateMe',{...body(req,{},{displayName:'text',locale:'locale'},true),...mutation(req,true)})}
  @Get('me/contexts') contexts(@Req() req:FastifyRequest){return this.self(req,'contexts',page(req))}
  @Get('me/sessions') sessions(@Req() req:FastifyRequest){return this.self(req,'sessions',page(req))}
  @Post('me/sessions/:id/revoke') @HttpCode(200) revoke(@Req() req:FastifyRequest){body(req);return this.self(req,'revokeSession',{id:target(req)})}
  @Post('workspaces/private-practice') @HttpCode(200) privatePractice(@Req() req:FastifyRequest){
    return this.self(req,'privatePractice',{...body(req,{name:'text',timezone:'zone'}),...mutation(req)})
  }
  @Get('workspaces/:id') workspace(@Req() req:FastifyRequest){return this.scoped(req,'workspace',{id:target(req)})}
  @Patch('workspaces/:id') updateWorkspace(@Req() req:FastifyRequest){return this.scoped(req,'updateWorkspace',{id:target(req),...body(req,{name:'text'}),...mutation(req,true)})}
  @Get('workspaces/:id/sites') sites(@Req() req:FastifyRequest){return this.scoped(req,'sites',{id:target(req),...page(req)})}
  @Post('workspaces/:id/sites') @HttpCode(200) createSite(@Req() req:FastifyRequest){
    return this.scoped(req,'createSite',{id:target(req),...body(req,{name:'text',timezone:'zone',locationType:'location'}),...mutation(req)})
  }
  @Patch('sites/:id') updateSite(@Req() req:FastifyRequest){return this.scoped(req,'updateSite',{id:target(req),...body(req,{},{name:'text',timezone:'zone',locationType:'location'},true),...mutation(req,true)})}
  @Get('workspaces/:id/memberships') memberships(@Req() req:FastifyRequest){return this.scoped(req,'memberships',{id:target(req),...page(req)})}
  @Post('memberships/:id/permissions') @HttpCode(200) permissions(@Req() req:FastifyRequest){
    return this.scoped(req,'membershipPermissions',{id:target(req),...body(req,{siteIds:'uuids',reason:'text'},{grantActionIds:'actions',revokeActionIds:'actions'}),...mutation(req,true)})
  }
  @Get('sites/:id/records') records(@Req() req:FastifyRequest){return this.scoped(req,'records',{id:target(req),...page(req,true)})}
  @Post('sites/:id/records') @HttpCode(200) createRecord(@Req() req:FastifyRequest){return this.scoped(req,'createRecord',{id:target(req),...recordBody(req,true),...mutation(req)})}
  @Get('records/:id') record(@Req() req:FastifyRequest){return this.scoped(req,'record',{id:target(req)})}
  @Patch('records/:id') updateRecord(@Req() req:FastifyRequest){return this.scoped(req,'updateRecord',{id:target(req),...recordBody(req,false),...mutation(req,true)})}
  @Post('records/:id/sites') @HttpCode(200) linkSite(@Req() req:FastifyRequest){return this.scoped(req,'linkSite',{id:target(req),...body(req,{siteId:'uuid',reason:'text'}),...mutation(req)})}
  @Post('records/:id/cases') @HttpCode(200) createCase(@Req() req:FastifyRequest){return this.scoped(req,'createCase',{id:target(req),...body(req,{category:'text'}),...mutation(req)})}
  @Get('cases/:id') readCase(@Req() req:FastifyRequest){return this.scoped(req,'case',{id:target(req)})}
  @Post('records/:id/access-invitations') @HttpCode(200) invitePatient(@Req() req:FastifyRequest){
    return this.iam.invite(req.headers.authorization,req.headers['x-context-id'],{id:target(req),...body(req,{recipient:'text',kind:'kind',actionIds:'actions'}),...mutation(req)},req.id)
  }
  @Post('invitations/:id/accept') @HttpCode(200) acceptInvitation(@Req() req:FastifyRequest){
    return this.iam.accept(req.headers.authorization,{id:target(req),...body(req,{token:'text'}),...mutation(req)},req.id)
  }
  @Post('records/:id/access-grants') @HttpCode(200) verifyGrant(@Req() req:FastifyRequest){
    return this.scoped(req,'verifyGrant',{id:target(req),...body(req,{invitationId:'uuid',reviewId:'uuid',actionIds:'actions'}),...mutation(req)})
  }
  @Post('access-grants/:id/revoke') @HttpCode(200) revokeGrant(@Req() req:FastifyRequest){
    return this.scoped(req,'revokeGrant',{id:target(req),...body(req,{reason:'text'}),...mutation(req,true)})
  }
}
