import { Controller, Get, Post, Patch, Put, Req, Res, Inject, HttpCode } from '@nestjs/common'
import type { FastifyRequest, FastifyReply } from 'fastify'
import { IamService, fail, type Json } from './service.js'
export const IAM_SERVICE=Symbol('IAM_SERVICE')
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const date=/^\d{4}-\d{2}-\d{2}$/
type Field='recordState'|'lifecycleReason'|'reviewToken'|'text'|'uuid'|'date'|'age'|'location'|'login'|'otp'|'locale'|'zone'|'actions'|'kind'|'uuids'|'staffRole'|'onboardingKind'|'decision'|'boolean'|'modality'|'durations'|'timestamp'|'membershipRevokeReason'|'inviteRevokeReason'|'time'|'weekday'|'duration'|'recurrenceCount'|'slot'|'recurrence'|'exceptionKind'|'cancelScope'|'cancelReason'|'requestKind'|'requestReason'|'requestState'|'revision'|'windows'|'buffer'|'batchLimit'|'careShort'|'careLong'|'dose'|'weekdays'|'planItems'|'goalState'|'outcomeResult'|'versionNumber'|'attachmentSize'|'parentKind'|'followupKind'|'followupState'|'notificationChannel'|'minor'|'signedMinor'|'currencyCode'|'money'|'movementMethod'|'allocations'|'checkoutMode'
function check(value:unknown,type:Field):boolean {
  if(type==='money')return objectFields(value,{amountMinor:'minor',currencyCode:'currencyCode'})
  if(type==='allocations')return Array.isArray(value)&&value.length>=1&&value.length<=100&&value.every(v=>objectFields(v,{originalMovementId:'uuid',amountMinor:'minor'}))
  if(type==='dose'){
    if(!value||typeof value!=='object'||Array.isArray(value))return false
    const entries=Object.entries(value)
    return entries.length>=1&&entries.every(([k,v])=>['repetitions','sets','durationSeconds'].includes(k)&&Number.isSafeInteger(v)&&Number(v)>0&&Number(v)<=(k==='durationSeconds'?86400:k==='sets'?100:1000))
  }
  if(type==='weekdays')return Array.isArray(value)&&value.length>=1&&value.length<=7&&value.every(v=>Number.isInteger(v)&&v>=1&&v<=7)&&new Set(value).size===value.length
  if(type==='planItems')return Array.isArray(value)&&value.length<=100&&value.every(v=>{
    if(!v||typeof v!=='object'||Array.isArray(v))return false
    const x=v as Json
    return Object.keys(x).every(k=>['exerciseVersionId','weekdays','dose','instructions'].includes(k))&&check(x.exerciseVersionId,'uuid')&&check(x.weekdays,'weekdays')&&check(x.dose,'dose')&&(!Object.hasOwn(x,'instructions')||check(x.instructions,'careLong'))
  })
  if(type==='attachmentSize')return Number.isSafeInteger(value)&&Number(value)>=1&&Number(value)<=8192
  if(type==='versionNumber')return Number.isSafeInteger(value)&&Number(value)>=1&&Number(value)<=2147483647
  if(type==='uuids')return Array.isArray(value)&&value.length>=1&&value.length<=100&&value.every(v=>typeof v==='string'&&uuid.test(v))&&new Set(value).size===value.length
  if(type==='actions')return Array.isArray(value)&&value.length>=0&&value.length<=100&&value.every(v=>typeof v==='string'&&v.length>0&&v.length<=100)&&new Set(value).size===value.length
  if(type==='durations')return Array.isArray(value)&&value.length>=1&&value.length<=100&&value.every(v=>Number.isSafeInteger(v)&&v>0)&&new Set(value).size===value.length
  if(type==='windows')return Array.isArray(value)&&value.length<=12&&value.every(v=>objectFields(v,{startsAt:'timestamp',endsAt:'timestamp'}))
  if(type==='slot')return objectFields(value,{localDate:'date',localTime:'time',timezone:'zone',startsAt:'timestamp',durationMinutes:'duration'})
  if(type==='recurrence')return objectFields(value,{kind:'text',count:'recurrenceCount'})&&['daily','weekly','biweekly'].includes((value as Json).kind as string)
  if(type==='buffer')return Number.isInteger(value)&&Number(value)>=0&&Number(value)<=1440
  if(type==='batchLimit')return Number.isInteger(value)&&Number(value)>=1&&Number(value)<=100
  if(type==='weekday')return Number.isInteger(value)&&Number(value)>=1&&Number(value)<=7
  if(type==='duration')return [30,45,60,90].includes(value as number)
  if(type==='recurrenceCount')return Number.isInteger(value)&&Number(value)>=2&&Number(value)<=12
  if(type==='boolean')return typeof value==='boolean'
  if(type==='age')return typeof value==='number'&&Number.isInteger(value)&&value>=0&&value<=2400
  if(typeof value!=='string')return false
  switch(type) {
    case 'recordState':return ['active','archived'].includes(value)
    case 'lifecycleReason':return ['patient_request','administrative','correction','other'].includes(value)
    case 'reviewToken':return /^[a-f0-9]{64}$/.test(value)
    case 'minor':return /^(0|[1-9][0-9]{0,12})$/.test(value)&&BigInt(value)<=1000000000000n
    case 'signedMinor':return /^(0|-?[1-9][0-9]{0,12})$/.test(value)&&BigInt(value)>=-1000000000000n&&BigInt(value)<=1000000000000n
    case 'currencyCode':return /^[A-Z]{3}$/.test(value)
    case 'checkoutMode':return ['in_person','optional','full','deposit'].includes(value)
    case 'movementMethod':return ['cash','card_terminal'].includes(value)
    case 'parentKind':return ['conversation','message','note_revision','exercise_version','prescription_item','record'].includes(value)
    case 'followupKind':return ['message','outcome','renewal','reminder'].includes(value)
    case 'followupState':return ['pending','reviewed','completed','dismissed'].includes(value)
    case 'notificationChannel':return ['in_app','push','sms'].includes(value)
    case 'careShort':return value.trim().length>0&&value.length<=500
    case 'careLong':return value.trim().length>0&&value.length<=10000
    case 'goalState':return ['active','achieved','ended'].includes(value)
    case 'outcomeResult':return ['independent','assisted','partial','unable','not_done'].includes(value)
    case 'time':return /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(value)
    case 'exceptionKind':return ['break','leave','override'].includes(value)
    case 'cancelScope':return ['one','later','all'].includes(value)
    case 'revision':return /^[1-9][0-9]{0,18}$/.test(value)
    case 'requestKind':return ['new','reschedule','cancel'].includes(value)
    case 'requestState':return ['pending','approved','rejected','withdrawn','expired'].includes(value)
    case 'requestReason':return ['patient_request','provider_unavailable','schedule_conflict','other'].includes(value)
    case 'cancelReason':return ['patient_request','provider_unavailable','schedule_conflict','other'].includes(value)
    case 'uuid':return uuid.test(value)
    case 'date':return date.test(value)&&!Number.isNaN(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value&&value<='2100-01-01'
    case 'login':return value==='login'
    case 'timestamp':return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/.test(value)&&Number.isFinite(Date.parse(value))
    case 'modality':return ['in_person','online'].includes(value)
    case 'membershipRevokeReason':return ['relationship_ended','access_withdrawn','security_concern','other'].includes(value)
    case 'inviteRevokeReason':return ['issuer_cancelled','recipient_error','duplicate','other'].includes(value)
    case 'staffRole':return ['T','R'].includes(value)
    case 'onboardingKind':return ['clinic','therapist'].includes(value)
    case 'decision':return ['approve','reject'].includes(value)
    case 'kind':return ['self','caregiver'].includes(value)
    case 'otp':return /^\d{6}$/.test(value)
    case 'locale':return ['fa','en'].includes(value)
    case 'zone':return value.length>0&&value.length<=100
    case 'location':return ['physical','online'].includes(value)
    default:return value.trim().length>0&&value.length<=200
  }
}
function objectFields(value:unknown,fields:Record<string,Field>):boolean {
  if(!value||typeof value!=='object'||Array.isArray(value))return false
  const v=value as Json
  return Object.keys(v).length===Object.keys(fields).length&&Object.entries(fields).every(([k,t])=>Object.hasOwn(v,k)&&check(v[k],t))
}
function scheduleQuery(req:FastifyRequest,agenda:boolean):Json {
  const query=(req.query??{}) as Json,filtered:Json={},rest:Json={}
  for(const [k,v] of Object.entries(query)){
    const kind:Field|undefined=(agenda&&['from','to'].includes(k))?'date':(k==='practitionerId'||(agenda&&['siteId','recordId'].includes(k)))?'uuid':undefined
    if(kind){if(!check(v,kind))fail(400);filtered[k]=v}else rest[k]=v
  }
  if(agenda&&(!filtered.from||!filtered.to))fail(400)
  return {...filtered,...page({query:rest} as FastifyRequest)}
}
const shiftFields:Record<string,Field>={practitionerId:'uuid',weekday:'weekday',localStart:'time',localEnd:'time',effectiveFrom:'date'}
function body(req:FastifyRequest, required:Record<string,Field>={},optional:Record<string,Field>={},nonempty=false):Json {
  const b=req.body??{}
  if(typeof b!=='object'||Array.isArray(b)||b===null) fail(400)
  const o=b as Json
  if(Object.keys(o).some(k=>!Object.hasOwn(required,k)&&!Object.hasOwn(optional,k))||Object.keys(required).some(k=>!Object.hasOwn(o,k)))fail(400)
  if(nonempty&&!Object.keys(o).length)fail(400)
  for(const [k,v] of Object.entries(o)) if(!check(v,required[k]??optional[k]!))fail(400)
  return o
}
const planFields:Record<string,Field>={title:'careShort',effectiveFrom:'date',effectiveTo:'date',timezone:'zone',items:'planItems'}
function careRange(req:FastifyRequest,withPage:boolean):Json {
  const {from,to,...rest}=(req.query??{}) as Json
  if(!check(from,'date')||!check(to,'date')||(!withPage&&Object.keys(rest).length))fail(400)
  return {from,to,...(withPage?page({query:rest} as FastifyRequest):{})}
}
function exerciseQuery(req:FastifyRequest):Json{
  const {q,category,ageMonths,...rest}=(req.query??{}) as Json
  if(q!==undefined&&!check(q,'careShort')||category!==undefined&&!check(category,'careShort')||ageMonths!==undefined&&(typeof ageMonths!=='string'||!/^\d{1,4}$/.test(ageMonths)||!check(+ageMonths,'age')))fail(400)
  return {...page({query:rest} as FastifyRequest),...(q?{q}:{}),...(category?{category}:{}),...(ageMonths!==undefined?{ageMonths:Number(ageMonths)}:{})}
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
const recordFields:Record<string,Field>={displayName:'text',birthDate:'date',reportedAgeMonths:'age',ageAsOf:'date',contact:'text'}
function recordBody(req:FastifyRequest,create:boolean):Json {
  const b=body(req,create?{displayName:'text'}:{},recordFields,!create)
  if((b.reportedAgeMonths!==undefined)!==(b.ageAsOf!==undefined)||(b.birthDate!==undefined&&b.reportedAgeMonths!==undefined))fail(400)
  return b
}

@Controller()
export class IamController {
  constructor(@Inject(IAM_SERVICE) private readonly iam:IamService) {}
  private async self(req:FastifyRequest,op:string,payload:Json={}) {return this.iam.self(op,await this.iam.credential(req),payload,req.id)}
  private async scoped(req:FastifyRequest,op:string,payload:Json={}) {return this.iam.scoped(op,await this.iam.credential(req),req.headers['x-context-id'],payload,req.id)}
  @Post('auth/challenges') @HttpCode(200) challenge(@Req() req:FastifyRequest) {
    const b=body(req,{recipient:'text',purpose:'login'});return this.iam.challenge(b.recipient as string,req.id)
  }
  @Post('auth/challenges/:id/verify') @HttpCode(200) verify(@Req() req:FastifyRequest) {
    this.iam.rejectNativeWeb(req);const b=body(req,{code:'otp',deviceLabel:'text'});return this.iam.verify(target(req),b.code as string,b.deviceLabel as string,req.id)
  }
  @Post('auth/refresh') @HttpCode(200) refresh(@Req() req:FastifyRequest) {
    this.iam.rejectNativeWeb(req);const b=body(req,{refreshToken:'text'});return this.iam.refresh(b.refreshToken as string,req.id)
  }
  @Post('auth/web/challenges/:id/verify') @HttpCode(200) webVerify(@Req() req:FastifyRequest,@Res({passthrough:true}) reply:FastifyReply) {
    const b=body(req,{code:'otp',deviceLabel:'text'});return this.iam.webVerify(req,reply,target(req),b.code as string,b.deviceLabel as string)
  }
  @Post('auth/web/refresh') @HttpCode(200) webRefresh(@Req() req:FastifyRequest,@Res({passthrough:true}) reply:FastifyReply) {
    body(req);return this.iam.webRefresh(req,reply)
  }
  @Get('auth/web/csrf') webCsrf(@Req() req:FastifyRequest,@Res({passthrough:true}) reply:FastifyReply) {
    return this.iam.webCsrf(req,reply)
  }
  @Post('auth/web/logout') @HttpCode(200) webLogout(@Req() req:FastifyRequest,@Res({passthrough:true}) reply:FastifyReply) {
    body(req);return this.iam.webLogout(req,reply)
  }
  @Get('sync') opsSync(@Req() req:FastifyRequest){
    const q=(req.query??{}) as Json
    if(Object.keys(q).length!==1||!check(q.projectionKey,'careShort'))fail(400)
    return this.scoped(req,'opsSync',{projectionKey:q.projectionKey})
  }
  @Post('operations/recovery') @HttpCode(200) recoverScoped(@Req() req:FastifyRequest){return this.scoped(req,'recoverScoped',body(req,{commandKind:'careShort',clientKey:'uuid'}))}
  @Post('me/operations/recovery') @HttpCode(200) recoverSelf(@Req() req:FastifyRequest){return this.self(req,'recoverSelf',body(req,{commandKind:'careShort',clientKey:'uuid'}))}
  @Get('operations/health') opsHealth(@Req() req:FastifyRequest){return this.scoped(req,'opsHealth')}
  @Get('operations/by-key/:id') opsByKey(@Req() req:FastifyRequest){
    const q=(req.query??{}) as Json
    if(Object.keys(q).length!==1||typeof q.commandKind!=='string'||!/^[A-Za-z][A-Za-z0-9]{0,99}$/.test(q.commandKind))fail(400)
    return this.scoped(req,'opsByKey',{id:target(req),commandKind:q.commandKind})
  }
  @Get('operations/:id') opsById(@Req() req:FastifyRequest){return this.scoped(req,'opsById',{id:target(req)})}
  @Get('sites/:id/checkout-list') checkoutList(@Req() req:FastifyRequest){return this.scoped(req,'checkoutList',{id:target(req),...careRange(req,true)})}
  @Get('sites/:id/checkout-summary') checkoutSummary(@Req() req:FastifyRequest){return this.scoped(req,'checkoutSummary',{id:target(req),...careRange(req,false)})}
  @Get('services/:id/checkout-terms') checkoutTerms(@Req() req:FastifyRequest){return this.scoped(req,'checkoutTerms',{id:target(req)})}
  @Post('sites/:id/checkout-terms') @HttpCode(200) checkoutTermsSet(@Req() req:FastifyRequest){return this.scoped(req,'checkoutTermsSet',{id:target(req),...body(req,{serviceId:'uuid',mode:'checkoutMode'},{depositMinor:'minor'}),...mutation(req)})}
  @Get('appointments/:id/checkout') checkoutGet(@Req() req:FastifyRequest){return this.scoped(req,'checkoutGet',{id:target(req)})}
  @Get('appointments/:id/checkout-receipts') checkoutReceipts(@Req() req:FastifyRequest){return this.scoped(req,'checkoutReceipts',{id:target(req),...page(req)})}
  @Post('appointments/:id/checkout-intents') @HttpCode(200) checkoutIntent(@Req() req:FastifyRequest){return this.scoped(req,'checkoutIntent',{id:target(req),...body(req,{}, {amountMinor:'minor'}),...mutation(req,true)})}
  @Post('checkout-intents/:id/simulate') @HttpCode(200) checkoutSimulate(@Req() req:FastifyRequest){return this.scoped(req,'checkoutSimulate',{id:target(req),...body(req,{success:'boolean'}),...mutation(req)})}
  @Post('checkout-receipts/:id/refund') @HttpCode(200) checkoutRefund(@Req() req:FastifyRequest){return this.scoped(req,'checkoutRefund',{id:target(req),...body(req,{amountMinor:'minor',reason:'careShort'}),...mutation(req,true)})}
  @Post('price-quotes') @HttpCode(200) finQuote(@Req() req:FastifyRequest){return this.scoped(req,'finQuote',{...body(req,{siteId:'uuid',serviceId:'uuid',durationMinutes:'duration',currencyCode:'currencyCode'},{discountMinor:'minor'}),...mutation(req)})}
  @Post('sites/:id/price-versions') @HttpCode(200) finPriceCreate(@Req() req:FastifyRequest){return this.scoped(req,'finPriceCreate',{id:target(req),...body(req,{serviceId:'uuid',durationMinutes:'duration',price:'money',effectiveFrom:'timestamp',policyRef:'careShort'},{effectiveTo:'timestamp'}),...mutation(req)})}
  @Get('appointments/:id/charge') finChargeGet(@Req() req:FastifyRequest){return this.scoped(req,'finChargeGet',{id:target(req)})}
  @Post('charges/:id/adjustments') @HttpCode(200) finAdjust(@Req() req:FastifyRequest){return this.scoped(req,'finChargeAdjust',{id:target(req),...body(req,{deltaMinor:'signedMinor',reason:'careShort',policyRef:'careShort'}),...mutation(req,true)})}
  @Post('charges/:id/payments') @HttpCode(200) finPayment(@Req() req:FastifyRequest){return this.scoped(req,'finPayment',{id:target(req),...body(req,{amount:'money',method:'movementMethod',businessDate:'date'}),...mutation(req,true)})}
  @Post('charges/:id/refunds') @HttpCode(200) finRefund(@Req() req:FastifyRequest){return this.scoped(req,'finRefund',{id:target(req),...body(req,{amount:'money',method:'movementMethod',businessDate:'date',allocations:'allocations',reason:'careShort'}),...mutation(req,true)})}
  @Post('charges/:id/corrections') @HttpCode(200) finCorrection(@Req() req:FastifyRequest){return this.scoped(req,'finCorrection',{id:target(req),...body(req,{deltaMinor:'signedMinor',currencyCode:'currencyCode',method:'movementMethod',businessDate:'date',originalMovementId:'uuid',reason:'careShort'}),...mutation(req,true)})}
  @Get('receipts/:id') finReceipt(@Req() req:FastifyRequest){return this.scoped(req,'finReceiptGet',{id:target(req)})}
  @Get('charges/:id/receipts') finChargeReceipts(@Req() req:FastifyRequest){return this.scoped(req,'finChargeReceipts',{id:target(req),...page(req)})}
  @Get('cash-days/:id/receipts') finDayReceipts(@Req() req:FastifyRequest){return this.scoped(req,'finDayReceipts',{id:target(req),...page(req)})}
  @Get('sites/:id/cash-days') finCashList(@Req() req:FastifyRequest){
    const {businessDate,currencyCode,...rest}=(req.query??{}) as Json
    if(!check(businessDate,'date')||!check(currencyCode,'currencyCode'))fail(400)
    return this.scoped(req,'finCashList',{id:target(req),...(businessDate?{businessDate}:{}),...(currencyCode?{currencyCode}:{}),...page({query:rest} as FastifyRequest)})
  }
  @Post('cash-days/:id/close') @HttpCode(200) finCashClose(@Req() req:FastifyRequest){return this.scoped(req,'finCashClose',{id:target(req),...body(req,{actualCashMinor:'minor',actualCardMinor:'minor'},{reason:'careShort'}),...mutation(req,true)})}
  @Get('agenda') agenda(@Req() req:FastifyRequest){return this.scoped(req,'schAgenda',scheduleQuery(req,true))}
  @Post('availability/preview') @HttpCode(200) schedulePreview(@Req() req:FastifyRequest){return this.scoped(req,'schPreview',body(req,{siteId:'uuid',practitionerId:'uuid',serviceId:'uuid',from:'date',to:'date',durationMinutes:'duration'},{recordId:'uuid'}))}
  @Post('appointments') @HttpCode(200) scheduleBook(@Req() req:FastifyRequest){return this.scoped(req,'schBook',{...body(req,{siteId:'uuid',recordId:'uuid',practitionerId:'uuid',serviceId:'uuid',slot:'slot'},{caseId:'uuid',recurrence:'recurrence',quoteId:'uuid'}),...mutation(req)})}
  @Post('appointments/:id/confirm') @HttpCode(200) scheduleConfirm(@Req() req:FastifyRequest){body(req);return this.scoped(req,'schConfirm',{id:target(req),...mutation(req,true)})}
  @Post('appointments/:id/cancel') @HttpCode(200) scheduleCancel(@Req() req:FastifyRequest){return this.scoped(req,'schCancel',{id:target(req),...body(req,{scope:'cancelScope',reason:'cancelReason'},{seriesRevision:'revision'}),...mutation(req,true)})}
  @Post('appointments/:id/series-reschedule-impact') @HttpCode(200) seriesRescheduleImpact(@Req() req:FastifyRequest){return this.scoped(req,'seriesRescheduleImpact',{id:target(req),...body(req,{slot:'slot',scope:'cancelScope',revision:'revision',seriesRevision:'revision'})})}
  @Post('appointments/:id/reschedule') @HttpCode(200) scheduleReschedule(@Req() req:FastifyRequest){return this.scoped(req,'schReschedule',{id:target(req),...body(req,{slot:'slot',scope:'cancelScope'},{seriesRevision:'revision',reason:'requestReason',reviewedIds:'uuids'}),...mutation(req,true)})}
  @Post('appointments/:id/arrival') @HttpCode(200) scheduleArrival(@Req() req:FastifyRequest){return this.scoped(req,'schArrival',{id:target(req),...body(req,{},{occurredAt:'timestamp'}),...mutation(req,true)})}
  @Post('appointments/:id/clinical-start') @HttpCode(200) scheduleClinicalStart(@Req() req:FastifyRequest){return this.scoped(req,'schClinicalStart',{id:target(req),...body(req,{caseId:'uuid'}),...mutation(req,true)})}
  @Post('appointments/:id/clinical-complete') @HttpCode(200) scheduleClinicalComplete(@Req() req:FastifyRequest){body(req);return this.scoped(req,'schClinicalComplete',{id:target(req),...mutation(req,true)})}
  @Post('booking-requests') @HttpCode(200) requestBooking(@Req() req:FastifyRequest){return this.scoped(req,'schRequestCreate',{...body(req,{kind:'requestKind',siteId:'uuid',recordId:'uuid',reason:'requestReason'},{appointmentId:'uuid',baseRevision:'revision',serviceId:'uuid',desiredWindows:'windows'}),...mutation(req)})}
  @Get('booking-requests') bookingRequests(@Req() req:FastifyRequest){const q=(req.query??{}) as Json;const {siteId,state,...rest}=q;if(siteId!==undefined&&!check(siteId,'uuid')||state!==undefined&&!check(state,'requestState'))fail(400);return this.scoped(req,'schRequestList',{...page({query:rest} as FastifyRequest),...(siteId?{siteId}:{}),...(state?{state}:{})})}
  @Get('booking-requests/:id') bookingRequest(@Req() req:FastifyRequest){return this.scoped(req,'schRequestGet',{id:target(req)})}
  @Post('booking-requests/:id/decide') @HttpCode(200) decideBooking(@Req() req:FastifyRequest){return this.scoped(req,'schRequestDecide',{id:target(req),...body(req,{decision:'decision'},{slot:'slot',practitionerId:'uuid',reason:'requestReason'}),...mutation(req,true)})}
  @Post('booking-requests/:id/withdraw') @HttpCode(200) withdrawBooking(@Req() req:FastifyRequest){body(req);return this.scoped(req,'schRequestWithdraw',{id:target(req),...mutation(req,true)})}
  @Post('shifts/:id/impact') @HttpCode(200) scheduleShiftImpact(@Req() req:FastifyRequest){return this.scoped(req,'schShiftPreview',{id:target(req),...body(req,{...shiftFields,revision:'revision'},{effectiveTo:'date'})})}
  @Get('sites/:id/availability-exceptions') scheduleExceptions(@Req() req:FastifyRequest){return this.scoped(req,'schExceptionList',{siteId:target(req),...scheduleQuery(req,false)})}
  @Patch('availability-exceptions/:id') scheduleExceptionUpdate(@Req() req:FastifyRequest){return this.scoped(req,'schExceptionUpdate',{id:target(req),...body(req,{kind:'exceptionKind',startsAt:'timestamp',endsAt:'timestamp'}),...mutation(req,true)})}
  @Post('availability-exceptions/:id/revoke') @HttpCode(200) scheduleExceptionRevoke(@Req() req:FastifyRequest){body(req);return this.scoped(req,'schExceptionRevoke',{id:target(req),...mutation(req,true)})}
  @Get('me/private-blocks') scheduleBlocks(@Req() req:FastifyRequest){return this.scoped(req,'schBlockList',page(req))}
  @Patch('me/private-blocks/:id') scheduleBlockUpdate(@Req() req:FastifyRequest){return this.scoped(req,'schBlockUpdate',{id:target(req),...body(req,{startsAt:'timestamp',endsAt:'timestamp'}),...mutation(req,true)})}
  @Post('me/private-blocks/:id/revoke') @HttpCode(200) scheduleBlockRevoke(@Req() req:FastifyRequest){body(req);return this.scoped(req,'schBlockRevoke',{id:target(req),...mutation(req,true)})}
  @Get('sites/:id/travel-policy') travelPolicy(@Req() req:FastifyRequest){return this.scoped(req,'schTravelGet',{siteId:target(req)})}
  @Post('sites/:id/travel-policy/impact') @HttpCode(200) travelImpact(@Req() req:FastifyRequest){return this.scoped(req,'schTravelPreview',{siteId:target(req),...body(req,{bufferMinutes:'buffer'})})}
  @Post('sites/:id/travel-policy') @HttpCode(200) travelCreate(@Req() req:FastifyRequest){return this.scoped(req,'schTravelCreate',{siteId:target(req),...body(req,{bufferMinutes:'buffer'}),...mutation(req)})}
  @Patch('travel-policies/:id') travelUpdate(@Req() req:FastifyRequest){return this.scoped(req,'schTravelUpdate',{id:target(req),...body(req,{bufferMinutes:'buffer'}),...mutation(req,true)})}
  @Post('booking-requests/:id/expire') @HttpCode(200) expireRequest(@Req() req:FastifyRequest){body(req);return this.scoped(req,'schExpireRequest',{id:target(req),...mutation(req,true)})}
  @Post('sites/:id/booking-requests/expire') @HttpCode(200) expireDue(@Req() req:FastifyRequest){return this.scoped(req,'schExpireDue',{siteId:target(req),...body(req,{},{limit:'batchLimit'}),...mutation(req)})}
  @Get('sites/:id/shifts') scheduleShifts(@Req() req:FastifyRequest){return this.scoped(req,'schShiftList',{siteId:target(req),...scheduleQuery(req,false)})}
  @Post('sites/:id/shifts') @HttpCode(200) scheduleShiftCreate(@Req() req:FastifyRequest){return this.scoped(req,'schShiftCreate',{siteId:target(req),...body(req,shiftFields,{effectiveTo:'date'}),...mutation(req)})}
  @Patch('shifts/:id') scheduleShiftUpdate(@Req() req:FastifyRequest){return this.scoped(req,'schShiftUpdate',{id:target(req),...body(req,shiftFields,{effectiveTo:'date'}),...mutation(req,true)})}
  @Post('sites/:id/availability-exceptions') @HttpCode(200) scheduleException(@Req() req:FastifyRequest){return this.scoped(req,'schExceptionCreate',{siteId:target(req),...body(req,{practitionerId:'uuid',kind:'exceptionKind',startsAt:'timestamp',endsAt:'timestamp'}),...mutation(req)})}
  @Post('me/private-blocks') @HttpCode(200) scheduleBlock(@Req() req:FastifyRequest){return this.scoped(req,'schBlockCreate',{...body(req,{startsAt:'timestamp',endsAt:'timestamp'}),...mutation(req)})}
  @Get('me') me(@Req() req:FastifyRequest){return this.self(req,'me')}
  @Patch('me') updateMe(@Req() req:FastifyRequest){return this.self(req,'updateMe',{...body(req,{},{displayName:'text',locale:'locale'},true),...mutation(req,true)})}
  @Get('me/contexts') contexts(@Req() req:FastifyRequest){return this.self(req,'contexts',page(req))}
  @Get('me/sessions') sessions(@Req() req:FastifyRequest){return this.self(req,'sessions',page(req))}
  @Post('me/sessions/:id/revoke') @HttpCode(200) revoke(@Req() req:FastifyRequest){body(req);return this.self(req,'revokeSession',{id:target(req)})}
  @Post('workspaces/private-practice') @HttpCode(200) privatePractice(@Req() req:FastifyRequest){
    return this.self(req,'privatePractice',{...body(req,{name:'text',timezone:'zone'}),...mutation(req)})
  }
  @Post('onboarding/requests') @HttpCode(200) requestOnboarding(@Req() req:FastifyRequest) {
    return this.self(req,'requestOnboarding',{...body(req,{kind:'onboardingKind',name:'text',timezone:'zone'}),...mutation(req)})
  }
  @Get('me/onboarding/requests') myOnboarding(@Req() req:FastifyRequest){return this.self(req,'myOnboarding',page(req))}
  @Get('onboarding/requests/:id') readOnboarding(@Req() req:FastifyRequest) {
    return this.self(req,'readOnboarding',{id:target(req)})
  }
  @Post('onboarding/requests/:id/decide') @HttpCode(200) decideOnboarding(@Req() req:FastifyRequest) {
    return this.scoped(req,'decideOnboarding',{id:target(req),...body(req,{decision:'decision',evidenceRef:'uuid',reason:'text'}),...mutation(req)})
  }
  @Post('workspaces/:id/invitations') @HttpCode(200) async inviteMembership(@Req() req:FastifyRequest) {
    return this.iam.invite(await this.iam.credential(req),req.headers['x-context-id'],{id:target(req),...body(req,{recipient:'text',role:'staffRole',siteIds:'uuids',actionIds:'actions'}),...mutation(req)},req.id,'inviteMembership')
  }
  @Get('onboarding/requests') onboardingQueue(@Req() req:FastifyRequest) {
    return this.scoped(req,'onboardingQueue',page(req))
  }
  @Get('records/:id/identity-reviews') identityReviews(@Req() req:FastifyRequest) {
    return this.scoped(req,'identityReviews',{id:target(req),...page(req)})
  }
  @Post('memberships/:id/revoke') @HttpCode(200) revokeMembership(@Req() req:FastifyRequest) {
    return this.scoped(req,'revokeMembership',{id:target(req),...body(req,{reason:'membershipRevokeReason'}),...mutation(req,true)})
  }
  @Post('invitations/:id/revoke') @HttpCode(200) revokeInvitation(@Req() req:FastifyRequest) {
    return this.scoped(req,'revokeInvitation',{id:target(req),...body(req,{reason:'inviteRevokeReason'}),...mutation(req)})
  }
  @Post('identity-reviews/:id/decide') @HttpCode(200) decideReview(@Req() req:FastifyRequest) {
    return this.scoped(req,'decideReview',{id:target(req),...body(req,{decision:'decision',evidenceRef:'uuid',reason:'text'}),...mutation(req)})
  }
  @Post('cases/:id/team') @HttpCode(200) team(@Req() req:FastifyRequest) {
    return this.scoped(req,'team',{id:target(req),...body(req,{membershipId:'uuid',practitionerId:'uuid',actions:'actions',enabled:'boolean',reason:'text'}),...mutation(req,true)})
  }
  @Get('me/practitioner-profile') ownProfile(@Req() req:FastifyRequest){return this.scoped(req,'ownProfile',{})}
  @Get('practitioners/:id') readProfile(@Req() req:FastifyRequest) {
    return this.scoped(req,'readProfile',{id:target(req)})
  }
  @Patch('practitioners/:id') updateProfile(@Req() req:FastifyRequest) {
    return this.scoped(req,'updateProfile',{id:target(req),...body(req,{profession:'text',specialties:'actions'}),...mutation(req,true)})
  }
  @Get('sites/:id/services') services(@Req() req:FastifyRequest) {
    return this.scoped(req,'services',{id:target(req),...page(req)})
  }
  @Post('sites/:id/services') @HttpCode(200) createService(@Req() req:FastifyRequest) {
    return this.scoped(req,'createService',{id:target(req),...body(req,{name:'text',category:'text',modality:'modality',durationsMinutes:'durations'}),...mutation(req)})
  }
  @Patch('services/:id') updateService(@Req() req:FastifyRequest) {
    return this.scoped(req,'updateService',{id:target(req),...body(req,{},{name:'text',durationsMinutes:'durations',active:'boolean'},true),...mutation(req,true)})
  }
  @Get('sites/:id/services/admin') adminServices(@Req() req:FastifyRequest){return this.scoped(req,'adminServices',{id:target(req),...page(req)})}
  @Post('services/:id/impact') @HttpCode(200) serviceImpact(@Req() req:FastifyRequest){return this.scoped(req,'previewService',{id:target(req),...body(req,{revision:'revision'},{durationsMinutes:'durations',active:'boolean'})})}
  @Get('services/:id/providers') providers(@Req() req:FastifyRequest){return this.scoped(req,'listProviders',{id:target(req),...page(req)})}
  @Post('service-providers/:id/revoke-impact') @HttpCode(200) providerImpact(@Req() req:FastifyRequest){return this.scoped(req,'previewProviderRevoke',{id:target(req),...body(req,{revision:'revision'})})}
  @Post('service-providers/:id/revoke') @HttpCode(200) providerRevoke(@Req() req:FastifyRequest){body(req);return this.scoped(req,'revokeProvider',{id:target(req),...mutation(req,true)})}
  @Get('services/:id/provider-candidates') providerCandidates(@Req() req:FastifyRequest){return this.scoped(req,'providerCandidates',{id:target(req),...page(req)})}
  @Post('services/:id/providers') @HttpCode(200) assignProvider(@Req() req:FastifyRequest) {
    return this.scoped(req,'assignProvider',{id:target(req),...body(req,{siteId:'uuid',practitionerId:'uuid',membershipId:'uuid',startsAt:'timestamp'}),...mutation(req)})
  }
  @Get('workspaces/:id') workspace(@Req() req:FastifyRequest){return this.scoped(req,'workspace',{id:target(req)})}
  @Patch('workspaces/:id') updateWorkspace(@Req() req:FastifyRequest){return this.scoped(req,'updateWorkspace',{id:target(req),...body(req,{name:'text'}),...mutation(req,true)})}
  @Get('workspaces/:id/sites') sites(@Req() req:FastifyRequest){return this.scoped(req,'sites',{id:target(req),...page(req)})}
  @Post('workspaces/:id/sites') @HttpCode(200) createSite(@Req() req:FastifyRequest){
    return this.scoped(req,'createSite',{id:target(req),...body(req,{name:'text',timezone:'zone',locationType:'location'}),...mutation(req)})
  }
  @Patch('sites/:id') updateSite(@Req() req:FastifyRequest){return this.scoped(req,'updateSite',{id:target(req),...body(req,{},{name:'text',timezone:'zone',locationType:'location'},true),...mutation(req,true)})}
  @Get('workspaces/:id/memberships') memberships(@Req() req:FastifyRequest){return this.scoped(req,'memberships',{id:target(req),...page(req)})}
  @Get('memberships/:id/authority') membershipAuthority(@Req() req:FastifyRequest){const q=(req.query??{}) as Json;if(Object.keys(q).length!==1||!check(q.siteId,'uuid'))fail(400);return this.scoped(req,'membershipAuthority',{id:target(req),siteId:q.siteId})}
  @Post('memberships/:id/permissions') @HttpCode(200) permissions(@Req() req:FastifyRequest){
    return this.scoped(req,'membershipPermissions',{id:target(req),...body(req,{siteIds:'uuids',reason:'text'},{grantActionIds:'actions',revokeActionIds:'actions'}),...mutation(req,true)})
  }
  @Get('sites/:id/records') records(@Req() req:FastifyRequest){return this.scoped(req,'records',{id:target(req),...page(req,true)})}
  @Post('sites/:id/records') @HttpCode(200) createRecord(@Req() req:FastifyRequest){return this.scoped(req,'createRecord',{id:target(req),...recordBody(req,true),...mutation(req)})}
  @Get('records/:id') record(@Req() req:FastifyRequest){return this.scoped(req,'record',{id:target(req)})}
  @Patch('records/:id') updateRecord(@Req() req:FastifyRequest){return this.scoped(req,'updateRecord',{id:target(req),...recordBody(req,false),...mutation(req,true)})}
  @Post('records/:id/sites') @HttpCode(200) linkSite(@Req() req:FastifyRequest){return this.scoped(req,'linkSite',{id:target(req),...body(req,{siteId:'uuid',reason:'text'}),...mutation(req)})}
  @Get('records/:id/cases') recordCases(@Req() req:FastifyRequest){return this.scoped(req,'recordCases',{id:target(req),...page(req)})}
  @Get('cases/:id/drafts') caseDrafts(@Req() req:FastifyRequest){return this.scoped(req,'caseDrafts',{id:target(req),...page(req)})}
  @Get('me/booking-options') patientBookingOptions(@Req() req:FastifyRequest){return this.scoped(req,'patientBookingOptions',page(req))}
  @Post('records/:id/cases') @HttpCode(200) createCase(@Req() req:FastifyRequest){return this.scoped(req,'createCase',{id:target(req),...body(req,{category:'text'}),...mutation(req)})}
  @Get('exercises') exerciseList(@Req() req:FastifyRequest){return this.scoped(req,'careExerciseList',exerciseQuery(req))}
  @Post('exercises') @HttpCode(200) exerciseCreate(@Req() req:FastifyRequest){return this.scoped(req,'careExerciseCreate',{...body(req,{title:'careShort',instructions:'careLong',category:'careShort',dose:'dose'},{difficulty:'careShort',ageMinMonths:'age',ageMaxMonths:'age'}),...mutation(req)})}
  @Post('exercises/:id/versions') @HttpCode(200) exerciseVersion(@Req() req:FastifyRequest){return this.scoped(req,'careExerciseVersion',{id:target(req),...body(req,{title:'careShort',instructions:'careLong',dose:'dose'},{difficulty:'careShort'}),...mutation(req,true)})}
  @Put('exercises/:id/favorite') exerciseFavorite(@Req() req:FastifyRequest){return this.scoped(req,'careExerciseFavorite',{id:target(req),...body(req,{favorite:'boolean'}),...mutation(req)})}
  @Get('cases/:id/goals') goals(@Req() req:FastifyRequest){return this.scoped(req,'careGoalList',{id:target(req),...page(req)})}
  @Post('cases/:id/goals') @HttpCode(200) goalCreate(@Req() req:FastifyRequest){return this.scoped(req,'careGoalCreate',{id:target(req),...body(req,{title:'careShort',target:'careLong'}),...mutation(req)})}
  @Patch('goals/:id') goalChange(@Req() req:FastifyRequest){return this.scoped(req,'careGoalUpdate',{id:target(req),...body(req,{state:'goalState'}),...mutation(req,true)})}
  @Post('goals/:id/assessments') @HttpCode(200) goalAssess(@Req() req:FastifyRequest){return this.scoped(req,'careGoalAssess',{id:target(req),...body(req,{stage:'careShort',observation:'careLong',assessedAt:'timestamp'}),...mutation(req,true)})}
  @Post('cases/:id/plans') @HttpCode(200) planCreate(@Req() req:FastifyRequest){return this.scoped(req,'carePlanCreate',{id:target(req),...body(req,planFields),...mutation(req)})}
  @Get('plans/:id/draft') planDraft(@Req() req:FastifyRequest){return this.scoped(req,'carePlanDraft',{id:target(req)})}
  @Patch('plans/:id/draft') planPatch(@Req() req:FastifyRequest){return this.scoped(req,'carePlanPatch',{id:target(req),...body(req,planFields),...mutation(req,true)})}
  @Post('plans/:id/discard-draft') @HttpCode(200) planDiscard(@Req() req:FastifyRequest){body(req);return this.scoped(req,'carePlanDiscard',{id:target(req),...mutation(req,true)})}
  @Post('plans/:id/publish') @HttpCode(200) planPublish(@Req() req:FastifyRequest){return this.scoped(req,'carePlanPublish',{id:target(req),...body(req,{effectiveFrom:'date'}),...mutation(req,true)})}
  @Post('plans/:id/renew') @HttpCode(200) planRenew(@Req() req:FastifyRequest){return this.scoped(req,'carePlanRenew',{id:target(req),...body(req,planFields),...mutation(req,true)})}
  @Post('plans/:id/end') @HttpCode(200) planEnd(@Req() req:FastifyRequest){return this.scoped(req,'carePlanEnd',{id:target(req),...body(req,{effectiveFrom:'date',reason:'careShort'}),...mutation(req,true)})}
  @Get('records/:id/plans') plans(@Req() req:FastifyRequest){return this.scoped(req,'carePlanList',{id:target(req),...page(req)})}
  @Get('plans/:id/published') planPublished(@Req() req:FastifyRequest){return this.scoped(req,'carePlanPublished',{id:target(req)})}
  @Get('plans/:id/occurrences') planOccurrences(@Req() req:FastifyRequest){return this.scoped(req,'careOccurrences',{id:target(req),...careRange(req,true)})}
  @Post('occurrences/:id/outcomes') @HttpCode(200) outcomeReport(@Req() req:FastifyRequest){return this.scoped(req,'careOutcomeReport',{id:target(req),...body(req,{result:'outcomeResult'},{feedback:'careLong'}),...mutation(req,true)})}
  @Post('occurrences/:id/outcome-amendments') @HttpCode(200) outcomeAmend(@Req() req:FastifyRequest){return this.scoped(req,'careOutcomeAmend',{id:target(req),...body(req,{result:'outcomeResult',reason:'careShort'},{feedback:'careLong'}),...mutation(req,true)})}
  @Get('records/:id/progress') progress(@Req() req:FastifyRequest){return this.scoped(req,'careProgress',{id:target(req),...careRange(req,false)})}
  @Get('cases/:id/notes') notes(@Req() req:FastifyRequest){return this.scoped(req,'careNoteList',{id:target(req),...page(req)})}
  @Post('cases/:id/notes') @HttpCode(200) noteCreate(@Req() req:FastifyRequest){return this.scoped(req,'careNoteCreate',{id:target(req),...body(req,{body:'careLong'},{encounterId:'uuid'}),...mutation(req)})}
  @Post('notes/:id/revisions') @HttpCode(200) noteRevise(@Req() req:FastifyRequest){return this.scoped(req,'careNoteRevise',{id:target(req),...body(req,{body:'careLong',reason:'careShort'}),...mutation(req,true)})}
  @Get('notes/:id/share-options') noteShareOptions(@Req() req:FastifyRequest){return this.scoped(req,'noteShareOptions',{id:target(req)})}
  @Get('me/shared-note-cases') sharedNoteCases(@Req() req:FastifyRequest){return this.scoped(req,'sharedNoteCases',page(req))}
  @Post('notes/:id/shares') @HttpCode(200) noteShare(@Req() req:FastifyRequest){const b=body(req,{version:'versionNumber',sharedExcerpt:'careLong'},{patientGrantId:'uuid',teamAssignmentId:'uuid',expiresAt:'timestamp'});if(Number(!!b.patientGrantId)+Number(!!b.teamAssignmentId)!==1)fail(400);return this.scoped(req,'careShareCreate',{id:target(req),...b,...mutation(req)})}
  @Post('shares/:id/revoke') @HttpCode(200) shareRevoke(@Req() req:FastifyRequest){return this.scoped(req,'careShareRevoke',{id:target(req),...body(req,{reason:'careShort'}),...mutation(req)})}
  @Get('me/conversation-cases') conversationCases(@Req() req:FastifyRequest){return this.scoped(req,'conversationCases',page(req))}
  @Get('cases/:id/conversations') conversations(@Req() req:FastifyRequest){return this.scoped(req,'comConversationList',{id:target(req),...page(req)})}
  @Get('cases/:id/conversation-peers') conversationPeers(@Req() req:FastifyRequest){return this.scoped(req,'comConversationPeers',{id:target(req),...page(req)})}
  @Post('cases/:id/conversations') @HttpCode(200) conversationCreate(@Req() req:FastifyRequest){return this.scoped(req,'comConversationCreate',{id:target(req),...body(req,{peerContextId:'uuid'}),...mutation(req)})}
  @Get('conversations/:id/messages') messages(@Req() req:FastifyRequest){return this.scoped(req,'comMessageList',{id:target(req),...page(req)})}
  @Post('conversations/:id/messages') @HttpCode(200) messageSend(@Req() req:FastifyRequest){
    const b=body(req,{},{body:'careLong',assetIds:'uuids'},true);if(Array.isArray(b.assetIds)&&b.assetIds.length>8)fail(400)
    return this.scoped(req,'comMessageSend',{id:target(req),...b,...mutation(req)})
  }
  @Post('messages/:id/read') @HttpCode(200) messageRead(@Req() req:FastifyRequest){body(req);return this.scoped(req,'comMessageRead',{id:target(req),...mutation(req)})}
  @Get('followups') followups(@Req() req:FastifyRequest){return this.scoped(req,'comFollowupList',page(req))}
  @Post('cases/:id/followups') @HttpCode(200) followupCreate(@Req() req:FastifyRequest){return this.scoped(req,'comFollowupCreate',{id:target(req),...body(req,{sourceKind:'followupKind',sourceId:'uuid',dueAt:'timestamp'}),...mutation(req)})}
  @Patch('followups/:id') followupUpdate(@Req() req:FastifyRequest){return this.scoped(req,'comFollowupUpdate',{id:target(req),...body(req,{state:'followupState'},{dueAt:'timestamp'}),...mutation(req,true)})}
  @Get('reminders') reminders(@Req() req:FastifyRequest){return this.scoped(req,'comReminderList',page(req))}
  @Post('reminders/preview') @HttpCode(200) reminderPreview(@Req() req:FastifyRequest){
    return this.scoped(req,'comReminderPreview',body(req,{scheduledAt:'timestamp',timezone:'zone'},{appointmentId:'uuid',planId:'uuid'}))
  }
  @Post('reminders') @HttpCode(200) reminderCreate(@Req() req:FastifyRequest){
    return this.scoped(req,'comReminderCreate',{...body(req,{scheduledAt:'timestamp',timezone:'zone'},{appointmentId:'uuid',planId:'uuid'}),...mutation(req)})
  }
  @Patch('reminders/:id') reminderUpdate(@Req() req:FastifyRequest){
    const b=body(req,{},{scheduledAt:'timestamp',cancel:'boolean'},true)
    if((b.cancel===true)===(b.scheduledAt!==undefined)||b.cancel===false)fail(400)
    return this.scoped(req,'comReminderUpdate',{id:target(req),...b,...mutation(req,true)})
  }
  @Post('attachments') @HttpCode(200) attachmentCreate(@Req() req:FastifyRequest){
    return this.scoped(req,'comAssetCreate',{...body(req,{expectedBytes:'attachmentSize',mime:'careShort',parentKind:'parentKind',parentId:'uuid'}),...mutation(req)})
  }
  @Put('attachments/:id/content') attachmentContent(@Req() req:FastifyRequest){
    if(req.headers['content-type']!=='application/octet-stream'||!Buffer.isBuffer(req.body))fail(415)
    if(req.body.byteLength<1||req.body.byteLength>8192)fail(413)
    return this.scoped(req,'comAssetContent',{id:target(req),content:req.body.toString('base64')})
  }
  @Get('attachments/:id/state') attachmentState(@Req() req:FastifyRequest){return this.scoped(req,'comAssetState',{id:target(req)})}
  @Get('attachment-links') attachmentLinks(@Req() req:FastifyRequest){
    const {parentKind,parentId,...rest}=(req.query??{}) as Json
    if(!check(parentKind,'parentKind')||!check(parentId,'uuid'))fail(400)
    return this.scoped(req,'comLinkList',{parentKind,parentId,...page({query:rest} as FastifyRequest)})
  }
  @Post('attachments/:id/links') @HttpCode(200) attachmentLink(@Req() req:FastifyRequest){
    return this.scoped(req,'comLinkCreate',{id:target(req),...body(req,{parentKind:'parentKind',parentId:'uuid'}),...mutation(req)})
  }
  @Get('attachment-links/:id/content') async attachmentDownload(@Req() req:FastifyRequest,@Res() reply:FastifyReply){
    const v=await this.scoped(req,'comAssetDownload',{id:target(req)})
    if(typeof v.content!=='string'||!['text/plain','image/png'].includes(String(v.mime)))fail(503)
    const bytes=Buffer.from(v.content,'base64');if(bytes.length<1||bytes.length>8192)fail(503)
    return reply.type('application/octet-stream').header('content-disposition','attachment; filename="synthetic-fixture"').send(bytes)
  }
  @Post('attachment-links/:id/revoke') @HttpCode(200) attachmentRevoke(@Req() req:FastifyRequest){
    return this.scoped(req,'comLinkRevoke',{id:target(req),...body(req,{reason:'careShort'}),...mutation(req)})
  }
  @Get('notifications') notifications(@Req() req:FastifyRequest){return this.scoped(req,'comNotificationList',page(req))}
  @Post('notifications/:id/read') @HttpCode(200) notificationRead(@Req() req:FastifyRequest){body(req);return this.scoped(req,'comNotificationRead',{id:target(req),...mutation(req)})}
  @Get('notification-preferences') notificationPreferences(@Req() req:FastifyRequest){page(req);return this.scoped(req,'comPreferenceList')}
  @Put('notification-preferences') notificationPreference(@Req() req:FastifyRequest){return this.scoped(req,'comPreferenceUpdate',{...body(req,{eventType:'careShort',channel:'notificationChannel',enabled:'boolean'}),...mutation(req,true)})}
  @Get('cases/:id') readCase(@Req() req:FastifyRequest){return this.scoped(req,'case',{id:target(req)})}
  @Get('records/:id/archived-history') archivedHistory(@Req() req:FastifyRequest){const q=(req.query??{}) as Json;if(Object.keys(q).length===0)return this.scoped(req,'archivedHistory',{id:target(req)});if(Object.keys(q).length!==2||!['appointments','requests','plans'].includes(String(q.section))||typeof q.section!=='string'||!check(q.cursor,'uuid'))fail(400);return this.scoped(req,'archivedHistory',{id:target(req),section:q.section,cursor:q.cursor})}
  @Get('records/:id/lifecycle') recordLifecyclePreview(@Req() req:FastifyRequest){return this.scoped(req,'recordLifecyclePreview',{id:target(req)})}
  @Post('records/:id/lifecycle') @HttpCode(200) recordLifecycleChange(@Req() req:FastifyRequest){return this.scoped(req,'recordLifecycleChange',{id:target(req),...body(req,{targetState:'recordState',reviewToken:'reviewToken',acknowledged:'boolean',reason:'lifecycleReason'}),...mutation(req,true)})}
  @Get('records/:id/access-invitations') recordAccessInvitations(@Req() req:FastifyRequest){return this.scoped(req,'recordAccessInvitations',{id:target(req),...page(req)})}
  @Get('identity-reviews') accessReviewQueue(@Req() req:FastifyRequest){return this.scoped(req,'accessReviewQueue',page(req))}
  @Post('records/:id/access-invitations') @HttpCode(200) async invitePatient(@Req() req:FastifyRequest){
    return this.iam.invite(await this.iam.credential(req),req.headers['x-context-id'],{id:target(req),...body(req,{recipient:'text',kind:'kind',actionIds:'actions'}),...mutation(req)},req.id)
  }
  @Post('invitations/:id/accept') @HttpCode(200) async acceptInvitation(@Req() req:FastifyRequest){
    return this.iam.accept(await this.iam.credential(req),{id:target(req),...body(req,{token:'text'}),...mutation(req)},req.id)
  }
  @Post('records/:id/access-grants') @HttpCode(200) verifyGrant(@Req() req:FastifyRequest){
    return this.scoped(req,'verifyGrant',{id:target(req),...body(req,{invitationId:'uuid',reviewId:'uuid',actionIds:'actions'}),...mutation(req)})
  }
  @Post('access-grants/:id/revoke') @HttpCode(200) revokeGrant(@Req() req:FastifyRequest){
    return this.scoped(req,'revokeGrant',{id:target(req),...body(req,{reason:'text'}),...mutation(req,true)})
  }
}
