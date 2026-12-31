// B07-02: bounded, context-scoped synthetic projections. No demo storage or optimistic writes.
import {ApiError, type AramaClient, type Result, type CallOptions} from '../../api-client/src/index'
import {cashReviewAmounts,dayAt,latinDigits,localInstant,localWindow,movementCap,movementReviewAmount,type CashMovementMode} from './flow-format'
export type Context=Result<'contexts'>['items'][number]
type Item<K extends 'sites'|'records'|'agenda'|'bookingRequests'|'services'|'providers'|'recordCases'|'caseDrafts'|'plans'|'planOccurrences'|'exerciseList'|'goals'|'notes'|'patientBookingOptions'|'scheduleShifts'|'memberships'|'scheduleBlocks'|'scheduleExceptions'|'attachmentLinks'|'conversationCases'|'conversations'|'conversationPeers'|'messages'|'notifications'|'notificationPreferences'|'reminders'|'followups'|'checkoutReceipts'|'finChargeReceipts'|'finDayReceipts'|'finCashList'|'checkoutList'>=Result<K>['items'][number]
type CheckoutMode=CallOptions<'checkoutTermsSet'>['body']['mode']
type DateRange={from:string;to:string}
type HomeSnapshot={range:DateRange;appointments?:number;pendingRequests?:number;plans?:number;unread?:number;followups?:number;sites?:number}
type Duration=30|45|60|90
type Outcome=CallOptions<'outcomeReport'>['body']['result']
type Slot=CallOptions<'scheduleBook'>['body']['slot']
type Window={startsAt:string;endsAt:string}
type Preview={site:Item<'sites'>;recordId:string;serviceId:string;practitionerId:string;duration:Duration;windows:Window[];purpose:'book'|'reschedule'|'approve';targetId?:string;targetRevision?:string}
type BookingFlow={
 step:'site'|'record'|'service'|'provider'|'slots'|'review'|'success';sites:Item<'sites'>[];
 site?:Item<'sites'>;records?:Item<'records'>[];record?:Result<'record'>;services?:Item<'services'>[];service?:Item<'services'>;
 providers?:Item<'providers'>[];candidateIds?:string[];candidateSource?:'assignments'|'shifts';providerLabels?:Record<string,string>;preview?:Preview;review?:Slot;series?:{recurrence:Recurrence;slots:Slot[]};result?:Item<'agenda'>;results?:Item<'agenda'>[]
}
type MovementReview={source:Item<'finChargeReceipts'>;mode:CashMovementMode;amountMinor:string;reason:string}
type CashReview={day:Item<'finCashList'>}&ReturnType<typeof cashReviewAmounts>
type ShiftFields=Omit<CallOptions<'scheduleShiftCreate'>['body'],'practitionerId'>
type PlanBody=CallOptions<'planPatch'>['body']
export const delegatedActions=['schedule.agenda.read','schedule.availability.preview','schedule.shift.read','schedule.shift.change','appointment.confirm','booking_request.read','patient.record.archive_restore'] as const
type ExceptionKind=CallOptions<'scheduleException'>['body']['kind']
type RevokeReason=CallOptions<'revokeMembership'>['body']['reason']
type InviteRole=CallOptions<'inviteMembership'>['body']['role']
type AttachmentParent={parentKind:'record'|'message'|'exercise_version'|'prescription_item'|'note_revision'|'conversation';parentId:string}
type Recurrence=NonNullable<CallOptions<'scheduleBook'>['body']['recurrence']>
type ServiceFields=CallOptions<'createService'>['body']
type ServiceUpdate=Required<CallOptions<'updateService'>['body']>
type ShareOptions=Result<'noteShareOptions'>
type NoteClinical=Extract<Item<'notes'>,{kind:'clinical'}>
type AttachmentFlow={parent:AttachmentParent;links:Item<'attachmentLinks'>[];asset?:{id:string;state:string;expiresAt:string};view?:{id:string;bytes:number;format:'text'|'png'}}
type CalendarForm={startDay:string;startTime:string;endDay:string;endTime:string}
const fixtureText='ARAMA SYNTHETIC FIXTURE'
const fixtureBytes=()=>Uint8Array.from(Array.from(fixtureText,x=>x.charCodeAt(0)))
const pngBytes=[137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0, 144, 119, 83, 222, 0, 0, 0, 12, 73, 68, 65, 84, 120, 156, 99, 96, 168, 175, 7, 0, 1, 129, 0, 255, 125, 67, 218, 24, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]
const equalBytes=(b:Uint8Array,x:ArrayLike<number>)=>b.length===x.length&&b.every((v,i)=>v===x[i])
export const patientAccessScopes={
 identity:['patient.identity.read'],
 booking:['patient.identity.read','schedule.agenda.read','schedule.availability.preview','booking_request.create','booking_request.read','booking_request.withdraw']
} as const
type AccessInvitation=Result<'recordAccessInvitations'>['items'][number]
type AccessReview=Result<'accessReviewQueue'>['items'][number]
type RecordIdentityFields={birthDate?:string;ageMonths?:number;ageAsOf?:string;contact?:string}
type LifecycleReason=CallOptions<'recordLifecycleChange'>['body']['reason']
type OnboardingQueueItem=Result<'onboardingQueue'>['items'][number]
type AdminReview=
 |{kind:'archivedWithdrawal';id:string;revision:string;requestKind:string}
 |{kind:'workspaceRename';id:string;revision:string;name:string}
 |{kind:'siteCreate';workspaceId:string;body:CallOptions<'createSite'>['body']}
 |{kind:'siteRename';id:string;revision:string;name:string}
 |{kind:'goalAssess';id:string;revision:string;title:string;body:CallOptions<'goalAssess'>['body']}
 |{kind:'onboardingDecision';item:OnboardingQueueItem;reason:string}
 |{kind:'recordLifecycle';impact:Result<'recordLifecyclePreview'>;reason:LifecycleReason}
 |{kind:'patientAccessInvite';recordId:string;body:CallOptions<'invitePatient'>['body']}
 |{kind:'patientAccessRevokeInvite';recordId:string;invitation:AccessInvitation}
 |{kind:'identityDecision'|'identityGrant'|'identityRevokeGrant';item:AccessReview;reason:string}
 |{kind:'profile';id:string;revision:string;body:CallOptions<'updateProfile'>['body']}
 |{kind:'serviceCreate';siteId:string;body:ServiceFields}
 |{kind:'serviceUpdate';siteId:string;id:string;revision:string;body:ServiceUpdate;impact:Result<'serviceImpact'>}
 |{kind:'providerAssign';serviceId:string;siteId:string;label:string;body:CallOptions<'assignProvider'>['body']}
 |{kind:'seriesReschedule';id:string;revision:string;seriesId:string;impact:Result<'seriesRescheduleImpact'>;body:CallOptions<'scheduleReschedule'>['body']}
 |{kind:'messageAsset';parent:AttachmentParent;id:string;body?:string}
 |{kind:'providerRevoke';siteId:string;serviceId:string;id:string;revision:string;impact:Result<'providerImpact'>}
 |{kind:'seriesCancel';id:string;revision:string;seriesId:string;body:CallOptions<'scheduleCancel'>['body']}
 |{kind:'noteShare';noteId:string;revision:string;label:string;body:CallOptions<'noteShare'>['body']}
 |{kind:'shareRevoke';noteId:string;id:string;label:string;body:CallOptions<'shareRevoke'>['body']}
 |{kind:'exceptionCreate'|'exceptionUpdate'|'exceptionRevoke';siteId:string;practitionerId:string;id?:string;revision?:string;body:Window&{kind:ExceptionKind};zone:string}
 |{kind:'blockCreate'|'blockUpdate'|'blockRevoke';id?:string;revision?:string;body:Window;zone:string}
 |{kind:'inviteMember';workspaceId:string;siteName:string;body:CallOptions<'inviteMembership'>['body']}
 |{kind:'revokeMember';id:string;revision:string;displayName:string;body:CallOptions<'revokeMembership'>['body']}
 |{kind:'revokeInvite';id:string;body:CallOptions<'revokeInvitation'>['body']}
 |{kind:'assetCreate';parent:AttachmentParent}
 |{kind:'assetLink';parent:AttachmentParent;id:string}
 |{kind:'assetRevoke';parent:AttachmentParent;id:string;assetId:string;reason:string}

 |{kind:'shiftCreate';siteId:string;body:CallOptions<'scheduleShiftCreate'>['body']}
 |{kind:'shiftUpdate';siteId:string;id:string;revision:string;body:CallOptions<'scheduleShiftUpdate'>['body'];impact:Result<'scheduleShiftImpact'>}
 |{kind:'permissions';id:string;revision:string;displayName:string;siteName:string;body:CallOptions<'permissions'>['body']}
 |{kind:'draftEdit';id:string;revision:string;body:PlanBody}
 |{kind:'planRenew';id:string;revision:string;body:PlanBody}
export type DomainState={
  recordsArchived?:boolean;onboardingReviews?:OnboardingQueueItem[];memberAuthority?:Result<'membershipAuthority'>;archiveHistory?:Result<'archivedHistory'>;workspaceSettings?:Result<'workspace'>;
  recordInvitations?:{recordId:string;items:AccessInvitation[]};accessReviews?:AccessReview[];
  profile?:Result<'ownProfile'>;adminServices?:Item<'services'>[];adminService?:Item<'services'>;adminProviders?:Item<'providers'>[];providerCandidates?:Result<'providerCandidates'>['items'];shareOptions?:ShareOptions;sharedNoteCases?:Result<'sharedNoteCases'>['items'];sharedNoteCaseId?:string;adminReview?:AdminReview;exceptions?:Item<'scheduleExceptions'>[];attachments?:AttachmentFlow;lastInvite?:Result<'inviteMembership'>;memberships?:Item<'memberships'>[];booking?:BookingFlow;cashReview?:CashReview;movementReview?:MovementReview;dayReceiptView?:{day:Item<'finCashList'>;items:Item<'finDayReceipts'>[]};checkoutAnchor?:{appointmentId:string;chargeId:string};lastCashReceipt?:Result<'finPayment'>;todayPlans?:Item<'plans'>[];home?:HomeSnapshot;range?:DateRange;sites?:Item<'sites'>[];site?:Item<'sites'>;records?:Item<'records'>[];record?:Result<'record'>;
  agenda?:Item<'agenda'>[];requests?:Item<'bookingRequests'>[];services?:Item<'services'>[];service?:Item<'services'>;providers?:Item<'providers'>[];
  bookingOptions?:Item<'patientBookingOptions'>[];preview?:Preview;shifts?:Item<'scheduleShifts'>[];blocks?:Item<'scheduleBlocks'>[];
  cases?:Item<'recordCases'>[];careCase?:Item<'recordCases'>;exercises?:Item<'exerciseList'>[];goals?:Item<'goals'>[];
  drafts?:Item<'caseDrafts'>[];draft?:Result<'planDraft'>;plans?:Item<'plans'>[];plan?:Result<'planPublished'>;occurrences?:Item<'planOccurrences'>[];
  talkCases?:Item<'conversationCases'>[];talkCaseId?:string;conversations?:Item<'conversations'>[];peers?:Item<'conversationPeers'>[];conversation?:Item<'conversations'>;messages?:Item<'messages'>[];
  notifications?:Item<'notifications'>[];preferences?:Item<'notificationPreferences'>[];reminders?:Item<'reminders'>[];followups?:Item<'followups'>[];
  reminderPreview?:{body:CallOptions<'reminderCreate'>['body'];canSchedule:boolean};
  workspaceKind?:string;checkout?:Result<'checkoutGet'>;checkoutIntent?:Result<'checkoutIntent'>;checkoutReceipts?:Item<'checkoutReceipts'>[];cashReceipts?:Item<'finChargeReceipts'>[];
  checkoutTerms?:Result<'checkoutTerms'>;cashDays?:Item<'finCashList'>[];checkoutList?:Item<'checkoutList'>[];checkoutSummary?:Result<'checkoutSummary'>;
  progress?:Result<'progress'>;notes?:Item<'notes'>[];receipt?:string;
}
export type ReadIntent=
 |{kind:'onboardingQueue'|'workspaceSettings'}
 |{kind:'archivedHistory';section?:'appointments'|'requests'|'plans'}
 |{kind:'archivedWithdrawReview';id:string}
 |{kind:'workspaceRenameReview';name:string}
 |{kind:'siteCreateReview';name:string;timezone:string;locationType:'physical'|'online'}
 |{kind:'siteRenameReview';id:string;name:string}
 |{kind:'goalAssessReview';id:string;stage:string;observation:string}
 |{kind:'onboardingDecisionReview';id:string;reason:string}
 |{kind:'membershipAuthority';id:string;siteId:string}
 |{kind:'recordLifecycleReview';reason:LifecycleReason}
 |{kind:'recordAccessInvitations'|'accessReviewQueue'}
 |{kind:'patientAccessInviteReview';recipient:string;accessKind:'self'|'caregiver';scope:keyof typeof patientAccessScopes}
 |{kind:'patientAccessRevokeInviteReview';id:string}
 |{kind:'identityDecisionReview'|'identityGrantReview'|'identityRevokeGrantReview';id:string;reason:string}
 |{kind:'ownProfile'|'adminServices'|'adminProviders'|'providerCandidates'|'sharedNoteCases'}
 |{kind:'adminService'|'providerRevokeReview'|'noteShareOptions'|'sharedNotes';id:string}
 |{kind:'profileReview';specialties:string[]}
 |({kind:'serviceCreateReview'}&ServiceFields)
 |({kind:'serviceUpdateReview';id:string}&ServiceUpdate)
 |{kind:'providerAssignReview';id:string}
 |{kind:'seriesRescheduleReview';startsAt:string;scope:'later'|'all'}
 |{kind:'assetMessageStart'}
 |{kind:'assetMessageReview';body:string}
 |{kind:'seriesCancelReview';id:string;scope:'later'|'all';reason:CallOptions<'scheduleCancel'>['body']['reason']}
 |{kind:'noteShareReview';recipientId:string;excerpt:string;expiresAt?:string}
 |{kind:'shareRevokeReview';id:string;reason:string}
 |{kind:'exceptions'}
 |({kind:'exceptionReview';mode:'create'|'update'|'revoke';id?:string;practitionerId?:string;exceptionKind?:ExceptionKind}&Partial<CalendarForm>)
 |({kind:'blockReview';mode:'create'|'update'|'revoke';id?:string}&Partial<CalendarForm>)
 |{kind:'inviteReview';siteId:string;recipient:string;role:InviteRole;actionId?:string}
 |{kind:'revokeMemberReview';id:string;reason:RevokeReason}
 |{kind:'revokeInviteReview'}
 |({kind:'attachmentList'}&AttachmentParent)
 |{kind:'assetCreateReview'|'assetUpload'|'assetLinkReview'}
 |{kind:'assetDownload'|'assetRevokeReview';id:string}
 |{kind:'memberships'|'adminReviewCancel'}
 |({kind:'shiftCreateReview';practitionerId:string}&ShiftFields)
 |({kind:'shiftUpdateReview';id:string}&ShiftFields)
 |{kind:'permissionReview';id:string;siteId:string;actionId:string;mode:'grant'|'revoke';reason:string}
 |{kind:'draftEditReview';title:string;effectiveFrom:string;effectiveTo:string;itemId?:string;remove?:boolean;weekdays?:number[];repetitions?:number;instructions?:string}
 |{kind:'planRenewReview';title:string;effectiveFrom:string;effectiveTo:string}
 |{kind:'bookingStart'|'bookingCheckout'|'todayList'}
 |{kind:'bookingSite'|'bookingRecord'|'bookingService'|'todayPlan';id:string}
 |{kind:'bookingSearch';q?:string}
 |{kind:'bookingPreview';practitionerId:string;duration:Duration;range:DateRange}
 |{kind:'bookingReview';startsAt:string;recurrence?:Recurrence}
 |{kind:'bookingBack'}
 |{kind:'cashReview';id:string;actualCashMinor:string;actualCardMinor:string;reason?:string}
 |{kind:'cashReviewCancel'|'movementReviewCancel'}
 |{kind:'movementReview';id:string;mode:CashMovementMode;amountMinor:string;reason:string}
 |{kind:'home'|'agenda'|'occurrences'|'progress'|'checkoutList'|'checkoutSummary';range:DateRange}
 |{kind:'requests'|'sites'|'services'|'providers'|'bookingOptions'|'cases'|'goals'|'exercises'|'drafts'|'plans'|'notes'|'shifts'|'blocks'}
 |{kind:'records';q?:string;archived?:boolean}
 |{kind:'recordFromAgenda'|'site'|'record'|'service'|'case'|'draft'|'plan';id:string}
 |{kind:'ownRecord'}
 |{kind:'financeWorkspace'|'talkCases'|'notifications'|'preferences'|'reminders'|'followups'|'checkoutTerms'}
 |{kind:'talkCase'|'conversation'|'checkout';id:string}
 |{kind:'peers'|'conversations'|'messages'|'checkoutReceipts'|'cashReceipts'}
 |{kind:'reminderPreview'|'reminderPreviewPlan';id:string;scheduledAt:string}
 |{kind:'cashDays';businessDate:string}
 |{kind:'cashDayReceipts';id:string}
 |{kind:'refreshProjection';projectionKey:'agenda'|'notifications'|'conversations'|'finance.charges'|'finance.cash'}
 |{kind:'preview';purpose:'book'|'reschedule'|'approve';practitionerId?:string;targetId?:string;range:DateRange;duration:Duration}
export type Mutation=
 |{kind:'onboardingDecisionReviewed'|'archivedWithdrawalReviewed'|'workspaceRenameReviewed'|'siteCreateReviewed'|'siteRenameReviewed'|'goalAssessReviewed'}
 |{kind:'recordLifecycleReviewed'}
 |{kind:'patientAccessInviteReviewed'|'patientAccessRevokeInviteReviewed'|'identityDecisionReviewed'|'identityGrantReviewed'|'identityRevokeGrantReviewed'}
 |{kind:'profileReviewed'|'serviceCreateReviewed'|'serviceUpdateReviewed'|'providerRevokeReviewed'|'providerAssignReviewed'|'seriesRescheduleReviewed'|'messageAssetReviewed'|'seriesCancelReviewed'|'noteShareReviewed'|'shareRevokeReviewed'}
 |{kind:'exceptionCreateReviewed'|'exceptionUpdateReviewed'|'exceptionRevokeReviewed'|'blockCreateReviewed'|'blockUpdateReviewed'|'blockRevokeReviewed'|'inviteMemberReviewed'|'revokeMemberReviewed'|'revokeInviteReviewed'|'assetCreateReviewed'|'assetLinkReviewed'|'assetRevokeReviewed'}
 |{kind:'shiftCreateReviewed'|'shiftUpdateReviewed'|'permissionReviewed'|'draftEditReviewed'|'planRenewReviewed'}
 |{kind:'bookReviewed'|'cashCloseReviewed'|'cashRefundReviewed'|'cashCorrectionReviewed'}
 |{kind:'newRequestLocal';optionId:string;day:string;from:string;to:string}
 |{kind:'changeRequestLocal';id:string;day:string;from:string;to:string}
 |({kind:'createRecord';name:string}&RecordIdentityFields)
 |({kind:'updateRecord';name?:string}&RecordIdentityFields)
 |{kind:'createCase';category:string}
 |{kind:'book'|'reschedule'|'approveSlot';startsAt:string}
 |{kind:'confirm'|'cancel'|'arrival'|'clinicalStart'|'clinicalComplete';id:string}
 |{kind:'newRequest';optionId:string;window:Window}
 |{kind:'changeRequest';id:string;change:'reschedule'|'cancel';window?:Window}
 |{kind:'withdraw'|'reject'|'approveCancel';id:string}
 |{kind:'exercise';title:string;instructions:string;category:string;repetitions:number}
 |{kind:'goal';title:string;target:string}
 |{kind:'goalChange';id:string;state:'active'|'achieved'|'ended'}
 |{kind:'draftCreate'|'draftPatch';title:string;effectiveFrom:string;effectiveTo:string;exerciseVersionId:string;weekdays:number[];repetitions:number}
 |{kind:'publish';effectiveFrom:string}
 |{kind:'discard'}
 |{kind:'endPlan';effectiveFrom:string;reason:string}
 |{kind:'chargeAdjust';deltaMinor:string;reason:string}
 |{kind:'report'|'amend';id:string;result:Outcome;feedback?:string;reason?:string}
 |{kind:'note';body:string}
 |{kind:'reviseNote';id:string;body:string;reason:string}
 |{kind:'conversationCreate';peerId:string}
 |{kind:'messageSend';body:string}
 |{kind:'messageRead'|'notificationRead'|'reminderCancel';id:string}
 |{kind:'preference';eventType:string;channel:CallOptions<'notificationPreference'>['body']['channel'];enabled:boolean}
 |{kind:'reminderCreate'}
 |{kind:'followupCreate';id:string;dueAt:string}
 |{kind:'followupUpdate';id:string;state:CallOptions<'followupUpdate'>['body']['state']}
 |{kind:'termsSet';mode:CheckoutMode;depositMinor?:string}
 |{kind:'priceCreate';amountMinor:string;duration:Duration}
 |{kind:'onlineIntent';amountMinor?:string}
 |{kind:'onlineSimulate';success:boolean}
 |{kind:'onlineRefund';id:string;amountMinor:string;reason:string}
 |{kind:'cashReceive';amountMinor:string;method:'cash'|'card_terminal';businessDate:string}
 |{kind:'cashClose';id:string;actualCashMinor:string;actualCardMinor:string;reason?:string}
const patient=(c:Context)=>c.role==='P'||c.role==='G'
const staff=(c:Context)=>c.role==='T'||c.role==='R'||c.role==='M'
const therapist=(c:Context)=>c.role==='T'
const finance=(c:Context)=>staff(c)||c.role==='F'
const communications=(c:Context)=>patient(c)||therapist(c)
function need<T>(value:T|undefined|null):T{if(value===undefined||value===null)throw new ApiError('invalid_input');return value}
function permit(ok:boolean){if(!ok)throw new ApiError('http',403)}
function checked<T extends {id:string}>(items:T[]|undefined,id:string):T{return need(items?.find(x=>x.id===id))}
function days(range:DateRange){
 const a=Date.parse(range.from),b=Date.parse(range.to)
 if(!/^\d{4}-\d\d-\d\d$/.test(range.from)||!/^\d{4}-\d\d-\d\d$/.test(range.to)||!Number.isFinite(a)||!Number.isFinite(b)||new Date(a).toISOString().slice(0,10)!==range.from||new Date(b).toISOString().slice(0,10)!==range.to||b<a||b-a>30*86400000)throw new ApiError('invalid_input')
 return {...range}
}
async function pages<T>(next:(q:{limit:number;cursor?:string})=>Promise<{items:T[];nextCursor?:string}>):Promise<T[]>{
 const items:T[]=[];let cursor:string|undefined;const seen=new Set<string>()
 for(let i=0;i<10;i++){
  const data=await next({limit:50,...(cursor?{cursor}:{})});items.push(...data.items)
  if(!data.nextCursor)return items
  if(seen.has(data.nextCursor))throw new ApiError('invalid_response')
  seen.add(data.nextCursor);cursor=data.nextCursor
 }
 throw new ApiError('http',422,'limit_exceeded')
}
function validDate(value:string){
 const v=latinDigits(value.trim()),n=Date.parse(v)
 if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(n)||new Date(n).toISOString().slice(0,10)!==v||v>'2100-01-01')throw new ApiError('invalid_input')
 return v
}
function checkedShift(i:ShiftFields,practitionerId:string){
 const localStart=latinDigits(i.localStart.trim()),localEnd=latinDigits(i.localEnd.trim()),effectiveFrom=validDate(i.effectiveFrom),effectiveTo=i.effectiveTo?.trim()?validDate(i.effectiveTo):undefined
 if(!Number.isInteger(i.weekday)||i.weekday<1||i.weekday>7||!/^([01]\d|2[0-3]):[0-5]\d$/.test(localStart)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(localEnd)||localEnd<=localStart||(effectiveTo&&effectiveTo<effectiveFrom))throw new ApiError('invalid_input')
 return {practitionerId,weekday:i.weekday,localStart,localEnd,effectiveFrom,...(effectiveTo?{effectiveTo}:{})}
}
function checkedPlanDates(i:{title:string;effectiveFrom:string;effectiveTo:string}){
 const title=i.title.trim(),effectiveFrom=validDate(i.effectiveFrom),effectiveTo=validDate(i.effectiveTo)
 if(!title||effectiveTo<effectiveFrom)throw new ApiError('invalid_input')
 return {title,effectiveFrom,effectiveTo}
}
function matchesPlan(body:PlanBody,result:Result<'planDraft'>|Result<'planPublished'>){
 return result.title===body.title&&result.effectiveFrom===body.effectiveFrom&&result.effectiveTo===body.effectiveTo&&result.timezone===body.timezone&&result.items.length===body.items.length&&result.items.every((x,j)=>{
   const y=body.items[j]
   return ('exerciseVersionId' in x?x.exerciseVersionId:x.exercise.versionId)===y.exerciseVersionId&&
     [...x.weekdays].sort().join(',')===[...y.weekdays].sort().join(',')&&
     x.instructions===y.instructions&&(['repetitions','sets','durationSeconds'] as const).every(k=>x.dose[k]===y.dose[k])
 })
}
function calendarWindow(i:Partial<CalendarForm>,zone:string):Window{
 const startsAt=localInstant(need(i.startDay),need(i.startTime),zone),endsAt=localInstant(need(i.endDay),need(i.endTime),zone)
 if(Date.parse(endsAt)<=Date.parse(startsAt))throw new ApiError('invalid_input')
 return {startsAt,endsAt}
}
function attachmentParent(c:Context,d:DomainState,p:AttachmentParent,write=false,revoke=false){
 if(p.parentKind==='record'){permit(therapist(c));permit(d.record?.id===p.parentId)}
 else if(p.parentKind==='conversation'){permit(communications(c)&&write&&!revoke&&d.conversation?.id===p.parentId)}
 else if(p.parentKind==='message'){permit(patient(c)||therapist(c));need(d.conversation);const m=checked(d.messages,p.parentId);if(write)permit(m.mine)}
 else if(p.parentKind==='note_revision'){permit(therapist(c));permit(d.notes?.some(n=>n.kind==='clinical'&&n.revisionId===p.parentId)===true);need(d.careCase)}
 else if(p.parentKind==='exercise_version'){permit(therapist(c));const e=need(d.exercises?.find(x=>x.versionId===p.parentId));if(write)permit(!!e.revision)}
 else if(p.parentKind==='prescription_item'){
   const draft=!!d.draft?.items.some(x=>x.itemId===p.parentId),published=!!d.plan?.items.some(x=>x.itemId===p.parentId)
   permit((draft&&therapist(c))||(published&&(patient(c)||therapist(c))))
   if(write)permit(therapist(c)&&(draft||(published&&revoke)))
 }
 else throw new ApiError('invalid_input')
 return p
}
function validDurations(durations:number[]):Duration[]{
 if(!durations.length||durations.length>4||new Set(durations).size!==durations.length||durations.some(x=>![30,45,60,90].includes(x)))throw new ApiError('invalid_input')
 return [...durations].sort((a,b)=>a-b) as Duration[]
}
function textBound(x:string,n:number){const v=x.trim();if(!v||v.length>n)throw new ApiError('invalid_input');return v}
function checkedSeries(p:Preview,first:Slot,r:Recurrence):Slot[]{
 if(!['daily','weekly','biweekly'].includes(r.kind)||!Number.isInteger(r.count)||r.count<2||r.count>12)throw new ApiError('invalid_input')
 const step=r.kind==='daily'?1:r.kind==='weekly'?7:14
 return Array.from({length:r.count},(_,i)=>{
   const day=new Date(Date.parse(first.localDate)+i*step*86400000).toISOString().slice(0,10)
   const instant=localInstant(day,first.localTime,p.site.timezone)
   const w=need(p.windows.find(x=>Date.parse(x.startsAt)===Date.parse(instant)))
   return slotFrom(w,p)
 })
}
function sameDurations(a:number[],b:number[]){return [...a].sort((x,y)=>x-y).join(',')===[...b].sort((x,y)=>x-y).join(',')}
function clinicalNote(d:DomainState,id:string):NoteClinical{const n=d.notes?.find(x=>x.kind==='clinical'&&x.id===id);if(!n||n.kind!=='clinical')throw new ApiError('invalid_input');return n}
function sameWindow(a:Window,b:Window){return Date.parse(a.startsAt)===Date.parse(b.startsAt)&&Date.parse(a.endsAt)===Date.parse(b.endsAt)}
function unknownResponse():never{throw new ApiError('invalid_response',undefined,undefined,undefined,undefined,true)}
function recordId(c:Context,d:DomainState){return patient(c)?need(c.recordId):need(d.record).id}
function siteId(d:DomainState){return need(d.site).id}
function caseId(d:DomainState){return need(d.careCase).id}
function identityFields(i:RecordIdentityFields){
 const validDate=(v:string)=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v
 permit(!(i.birthDate!==undefined&&i.ageMonths!==undefined)&&(i.ageMonths!==undefined)===(i.ageAsOf!==undefined))
 if(i.birthDate!==undefined)permit(validDate(i.birthDate))
 if(i.ageMonths!==undefined)permit(Number.isInteger(i.ageMonths)&&i.ageMonths>=0&&i.ageMonths<=2400&&validDate(need(i.ageAsOf)))
 if(i.contact!==undefined)permit(/^fixture-[a-z0-9-]{1,60}$/.test(i.contact))
 return {...(i.birthDate!==undefined?{birthDate:i.birthDate}:{}),...(i.ageMonths!==undefined?{reportedAgeMonths:i.ageMonths,ageAsOf:i.ageAsOf}:{}),...(i.contact!==undefined?{contact:i.contact}:{})}
}
function cleanRecord(d:DomainState,record:Result<'record'>):DomainState{
 return {...d,recordInvitations:undefined,home:undefined,booking:undefined,cashReview:undefined,movementReview:undefined,dayReceiptView:undefined,checkoutAnchor:undefined,lastCashReceipt:undefined,record,cases:undefined,careCase:undefined,goals:undefined,drafts:undefined,draft:undefined,plans:undefined,plan:undefined,occurrences:undefined,progress:undefined,notes:undefined,shareOptions:undefined,preview:undefined,receipt:undefined,talkCaseId:undefined,conversation:undefined,conversations:undefined,peers:undefined,messages:undefined,checkout:undefined,checkoutIntent:undefined,checkoutReceipts:undefined,cashReceipts:undefined}
}
function cleanCase(d:DomainState,careCase:Item<'recordCases'>):DomainState{
 return {...d,careCase,goals:undefined,drafts:undefined,draft:undefined,notes:undefined,shareOptions:undefined,receipt:undefined,talkCaseId:undefined,conversation:undefined,conversations:undefined,peers:undefined,messages:undefined}
}
function slotFrom(window:Window,preview:Preview):Slot{
 // Never assume the browser/device timezone; use the server site timezone and exact offered instant.
 const start=new Date(window.startsAt)
 if(!Number.isFinite(start.valueOf())||Date.parse(window.endsAt)-start.valueOf()!==preview.duration*60000)throw new ApiError('invalid_response')
 let parts:Intl.DateTimeFormatPart[]
 try{parts=new Intl.DateTimeFormat('en-GB',{timeZone:preview.site.timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(start)}catch{throw new ApiError('invalid_input')}
 const get=(type:string)=>need(parts.find(p=>p.type===type)).value
 return {localDate:get('year')+'-'+get('month')+'-'+get('day'),localTime:get('hour')+':'+get('minute'),timezone:preview.site.timezone,startsAt:window.startsAt,durationMinutes:preview.duration}
}
export async function readDomain(api:AramaClient,c:Context,d:DomainState,i:ReadIntent,guard:()=>void=()=>{}):Promise<DomainState>{
 const contextId=c.id
 permit(c.role==='O'?['onboardingQueue','onboardingDecisionReview','adminReviewCancel'].includes(i.kind):c.recordState==='archived'?['archivedHistory','archivedWithdrawReview','adminReviewCancel'].includes(i.kind):patient(c)||finance(c))
 d={...d,adminReview:undefined,...(!['noteShareOptions','noteShareReview','shareRevokeReview','adminReviewCancel'].includes(i.kind)?{shareOptions:undefined}:{}),...(i.kind!=='adminReviewCancel'&&!i.kind.startsWith('asset')&&i.kind!=='attachmentList'?{attachments:undefined}:{})}
 if(!i.kind.startsWith('booking')||i.kind==='bookingOptions')d={...d,booking:undefined}
 if(i.kind!=='cashReview'&&i.kind!=='cashReviewCancel')d={...d,cashReview:undefined}
 if(i.kind!=='movementReview'&&i.kind!=='movementReviewCancel')d={...d,movementReview:undefined}
 if(i.kind!=='cashDayReceipts')d={...d,dayReceiptView:undefined}
 switch(i.kind){
  case 'onboardingQueue':{
   permit(c.role==='O');const review=await pages(q=>{guard();return api.call('onboardingQueue',{contextId,query:q})});guard()
   return {...d,onboardingReviews:review}
  }
  case 'onboardingDecisionReview':{
   permit(c.role==='O');const item=checked(d.onboardingReviews,i.id);permit(item.state==='pending'&&!!item.evidence&&!!i.reason.trim())
   return {...d,adminReview:{kind:'onboardingDecision',item,reason:i.reason.trim()}}
  }
  case 'archivedHistory':{
   permit(patient(c)&&c.recordState==='archived');const id=need(c.recordId),previous=d.archiveHistory
   const section=i.section,query=section?{section,cursor:need(previous?.[section]?.nextCursor)}:undefined
   const archiveHistory=await api.call('archivedHistory',{contextId,id,...(query?{query}:{})});guard()
   if(archiveHistory.record.id!==id||archiveHistory.record.state!=='archived'||!archiveHistory.readOnly||(c.role==='G'&&archiveHistory.unsettledCharges!==undefined)||section&&!archiveHistory[section])throw new ApiError('invalid_response')
   // Replace the complete projection on every request: do not retain other sections after a grant changes.
   return {archiveHistory}
  }
  case 'archivedWithdrawReview':{
   permit(patient(c)&&c.recordState==='archived');const item=checked(d.archiveHistory?.requests?.items,i.id);permit(item.state==='pending'&&item.canWithdraw)
   const fresh=await api.call('bookingRequest',{contextId,id:item.id});guard()
   permit(fresh.id===item.id&&fresh.recordId===c.recordId&&fresh.recordState==='archived'&&fresh.revision===item.revision&&fresh.state==='pending'&&!fresh.isDue)
   return {...d,adminReview:{kind:'archivedWithdrawal',id:item.id,revision:item.revision,requestKind:item.kind}}
  }
  case 'workspaceSettings':{
   permit(c.role==='M'||c.role==='T');const workspaceSettings=await api.call('workspace',{contextId,id:need(c.workspaceId)});guard()
   permit(workspaceSettings.id===c.workspaceId&&(c.role==='M'||workspaceSettings.kind==='private_practice'))
   const sites=await pages(q=>{guard();return api.call('sites',{contextId,id:workspaceSettings.id,query:q})});guard()
   return {...d,workspaceSettings,sites,workspaceKind:workspaceSettings.kind}
  }
  case 'workspaceRenameReview':case 'siteCreateReview':case 'siteRenameReview':{
   const workspace=need(d.workspaceSettings);permit(workspace.id===c.workspaceId&&(c.role==='M'||c.role==='T'&&workspace.kind==='private_practice'))
   const name=i.name.trim();permit(name.length>0&&name.length<=200)
   if(i.kind==='workspaceRenameReview'){permit(!c.siteId&&name!==workspace.name);const current=await api.call('workspace',{contextId,id:workspace.id});guard();permit(current.id===workspace.id&&current.revision===workspace.revision);return {...d,adminReview:{kind:'workspaceRename',id:workspace.id,revision:workspace.revision,name}}}
   if(i.kind==='siteCreateReview'){permit(!c.siteId&&['physical','online'].includes(i.locationType));const timezone=i.timezone.trim();try{new Intl.DateTimeFormat('en',{timeZone:timezone})}catch{throw new ApiError('invalid_input')};permit(timezone.length>0&&timezone.length<=100);return {...d,adminReview:{kind:'siteCreate',workspaceId:workspace.id,body:{name,timezone,locationType:i.locationType}}}}
   const site=checked(d.sites,i.id);permit(name!==site.name&&(!c.siteId||site.id===c.siteId))
   const fresh=await pages(q=>{guard();return api.call('sites',{contextId,id:workspace.id,query:q})});guard()
   permit(checked(fresh,site.id).revision===site.revision)
   return {...d,sites:fresh,adminReview:{kind:'siteRename',id:site.id,revision:site.revision,name}}
  }
  case 'goalAssessReview':{
   permit(therapist(c)&&d.record?.state!=='archived');const goal=checked(d.goals,i.id);permit(goal.state==='active')
   const stage=i.stage.trim(),observation=i.observation.trim();permit(stage.length>0&&stage.length<=200&&observation.length>0&&observation.length<=4000)
   return {...d,adminReview:{kind:'goalAssess',id:goal.id,revision:goal.revision,title:goal.title,body:{stage,observation,assessedAt:new Date().toISOString()}}}
  }
  case 'recordLifecycleReview':{
   permit(staff(c));const r=need(d.record);permit(['patient_request','administrative','correction','other'].includes(i.reason))
   const impact=await api.call('recordLifecyclePreview',{contextId,id:r.id});guard()
   if(impact.id!==r.id||impact.revision!==r.revision||impact.state!==r.state||impact.targetState===(r.state))throw new ApiError('http',409)
   return {...d,adminReview:{kind:'recordLifecycle',impact,reason:i.reason}}
  }
  case 'recordAccessInvitations':{
   permit(staff(c));const record=need(d.record);permit(record.state==='active')
   const items=await pages(q=>{guard();return api.call('recordAccessInvitations',{contextId,id:record.id,query:q})});guard()
   return {...d,recordInvitations:{recordId:record.id,items}}
  }
  case 'accessReviewQueue':{
   permit(staff(c));const accessReviews=await pages(q=>{guard();return api.call('accessReviewQueue',{contextId,query:q})});guard()
   return {...d,accessReviews}
  }
  case 'patientAccessInviteReview':{
   permit(staff(c));const r=need(d.record),list=need(d.recordInvitations);permit(r.state==='active'&&r.id===list.recordId)
   const actions=patientAccessScopes[i.scope];if(!Object.hasOwn(patientAccessScopes,i.scope)||!actions||!/^fixture-[a-z0-9-]{1,60}$/.test(i.recipient)||!['self','caregiver'].includes(i.accessKind))throw new ApiError('invalid_input')
   return {...d,adminReview:{kind:'patientAccessInvite',recordId:r.id,body:{recipient:i.recipient,kind:i.accessKind,actionIds:[...actions]}}}
  }
  case 'patientAccessRevokeInviteReview':{
   permit(staff(c));const r=need(d.record),list=need(d.recordInvitations);permit(r.id===list.recordId&&r.state==='active')
   const invitation=checked(list.items,i.id);permit(invitation.state==='pending'&&invitation.canRevoke)
   return {...d,adminReview:{kind:'patientAccessRevokeInvite',recordId:r.id,invitation}}
  }
  case 'identityDecisionReview':case 'identityGrantReview':case 'identityRevokeGrantReview':{
   permit(staff(c));const item=checked(d.accessReviews,i.id),reason=i.reason.trim()
   if(i.kind!=='identityGrantReview'&&(!reason||reason.length>200))throw new ApiError('invalid_input')
   if(i.kind==='identityDecisionReview')permit(item.state==='pending'&&!!item.evidence)
   if(i.kind==='identityGrantReview')permit(item.state==='approved'&&item.canGrant&&!item.grant)
   if(i.kind==='identityRevokeGrantReview')permit(item.state==='approved'&&!!item.grant?.canRevoke&&item.grant.state!=='revoked')
   return {...d,adminReview:{kind:i.kind==='identityDecisionReview'?'identityDecision':i.kind==='identityGrantReview'?'identityGrant':'identityRevokeGrant',item,reason}}
  }
  case 'bookingStart':{
   permit(staff(c));const sites=await pages(q=>{guard();return api.call('sites',{contextId,id:need(c.workspaceId),query:q})});guard()
   return {booking:{step:'site',sites},workspaceKind:d.workspaceKind}
  }
  case 'bookingSite':case 'bookingSearch':{
   permit(staff(c));const b=need(d.booking),site=i.kind==='bookingSite'?checked(b.sites,i.id):need(b.site)
   permit(i.kind==='bookingSite'?b.step==='site':b.step==='record')
   const records=await pages(q=>{guard();return api.call('records',{contextId,id:site.id,query:{...q,...(i.kind==='bookingSearch'&&i.q?{q:i.q}:{})}})});guard()
   return {...d,booking:{step:'record',sites:b.sites,site,records}}
  }
  case 'bookingRecord':{
   permit(staff(c));const b=need(d.booking),site=need(b.site);permit(b.step==='record');checked(b.records,i.id)
   guard();const record=await api.call('record',{contextId,id:i.id});guard()
   if(record.id!==i.id)throw new ApiError('invalid_response')
   permit(record.state==='active')
   const services=(await pages(q=>{guard();return api.call('services',{contextId,id:site.id,query:q})})).filter(x=>x.active);guard()
   return {...d,booking:{...b,step:'service',record,services,service:undefined,providers:undefined,candidateIds:undefined,candidateSource:undefined,providerLabels:undefined,preview:undefined,review:undefined}}
  }
  case 'bookingService':{
   permit(staff(c));const b=need(d.booking),site=need(b.site),service=checked(b.services,i.id);permit(b.step==='service'&&service.active)
   let providers:Item<'providers'>[]|undefined,candidateIds:string[],candidateSource:'assignments'|'shifts'='assignments'
   try{
    providers=(await pages(q=>{guard();return api.call('providers',{contextId,id:service.id,query:q})})).filter(x=>x.siteId===site.id&&x.serviceId===service.id&&!x.revokedAt);guard()
    candidateIds=[...new Set(providers.map(x=>x.practitionerId))]
   }catch(e){
    // R and clinic T can lack catalog-management access. Use only independently
    // authorized shift projections, never widen server grants or invent an assignment.
    if(!(e instanceof ApiError)||![403,404].includes(e.status??0))throw e
    guard()
    const shifts=await pages(q=>{guard();return api.call('scheduleShifts',{contextId,id:site.id,query:q})});guard()
    candidateIds=[...new Set(shifts.filter(x=>x.siteId===site.id).map(x=>x.practitionerId))]
    candidateSource='shifts'
   }
   const providerLabels:Record<string,string>={}
   // Profiles are separately authorized. A denied profile is not fabricated.
   for(const id of candidateIds.slice(0,50)){
    try{guard();const profile=await api.call('readProfile',{contextId,id});guard();if(profile.id!==id)throw new ApiError('invalid_response');providerLabels[id]=profile.displayName}
    catch(e){if(!(e instanceof ApiError)||![403,404].includes(e.status??0))throw e}
   }
   return {...d,booking:{...b,step:'provider',service,providers,candidateIds,candidateSource,providerLabels,preview:undefined,review:undefined}}
  }
  case 'bookingPreview':{
   permit(staff(c));const b=need(d.booking),site=need(b.site),record=need(b.record),service=need(b.service),range=days(i.range)
   permit(b.step==='provider'&&service.durationsMinutes.includes(i.duration))
   if(Date.parse(range.to)-Date.parse(range.from)>14*86400000)throw new ApiError('invalid_input')
   permit(!!b.candidateIds?.includes(i.practitionerId))
   guard();const v=await api.call('schedulePreview',{contextId,body:{siteId:site.id,recordId:record.id,serviceId:service.id,practitionerId:i.practitionerId,durationMinutes:i.duration,...range}});guard()
   const preview:Preview={site,recordId:record.id,serviceId:service.id,practitionerId:i.practitionerId,duration:i.duration,windows:v.windows,purpose:'book'}
   // Validate the exact server instants and duration before exposing candidates.
   for(const w of v.windows)slotFrom(w,preview)
   return {...d,booking:{...b,step:'slots',preview,review:undefined,series:undefined}}
  }
  case 'ownProfile':{permit(therapist(c));const profile=await api.call('ownProfile',{contextId});guard();return {...d,profile}}
  case 'profileReview':{
   permit(therapist(c));const p=need(d.profile),specialties=i.specialties.map(x=>textBound(x,100));if(specialties.length>100||new Set(specialties).size!==specialties.length)throw new ApiError('invalid_input')
   return {...d,adminReview:{kind:'profile',id:p.id,revision:p.revision,body:{profession:p.profession,specialties}}}
  }
  case 'adminServices':{
   permit(c.role==='M'||therapist(c));const id=siteId(d);const list=await pages(q=>{guard();return api.call('adminServices',{contextId,id,query:q})});guard()
   return {...d,adminServices:list,adminService:undefined,adminProviders:undefined,providerCandidates:undefined}
  }
  case 'adminService':{permit(c.role==='M'||therapist(c));return {...d,adminService:checked(d.adminServices,i.id),adminProviders:undefined,providerCandidates:undefined}}
  case 'adminProviders':{
   permit(c.role==='M'||therapist(c));const id=need(d.adminService).id,site=siteId(d),ps=await pages(q=>{guard();return api.call('providers',{contextId,id,query:q})});guard()
   if(ps.some(x=>x.siteId!==site||x.serviceId!==id))throw new ApiError('invalid_response');return {...d,adminProviders:ps}
  }
  case 'serviceCreateReview':{
   permit(c.role==='M'||therapist(c));need(d.adminServices);const site=siteId(d)
   if(!['in_person','online'].includes(i.modality))throw new ApiError('invalid_input')
   return {...d,adminReview:{kind:'serviceCreate',siteId:site,body:{name:textBound(i.name,200),category:textBound(i.category,200),modality:i.modality,durationsMinutes:validDurations(i.durationsMinutes)}}}
  }
  case 'serviceUpdateReview':{
   permit(c.role==='M'||therapist(c));const svc=checked(d.adminServices,i.id),site=siteId(d);permit(svc.id===d.adminService?.id)
   if(typeof i.active!=='boolean')throw new ApiError('invalid_input');const body={name:textBound(i.name,200),durationsMinutes:validDurations(i.durationsMinutes),active:i.active}
   guard();const impact=await api.call('serviceImpact',{contextId,id:svc.id,body:{revision:svc.revision,durationsMinutes:body.durationsMinutes,active:body.active}});guard()
   if(impact.revision!==svc.revision||!impact.advisory)throw new ApiError('invalid_response')
   return {...d,adminReview:{kind:'serviceUpdate',siteId:site,id:svc.id,revision:svc.revision,body,impact}}
  }
  case 'providerCandidates':{
   permit(c.role==='M'||therapist(c));const svc=need(d.adminService);permit(svc.active);siteId(d)
   const list=await pages(q=>{guard();return api.call('providerCandidates',{contextId,id:svc.id,query:q})});guard()
   if(new Set(list.map(x=>x.id)).size!==list.length)throw new ApiError('invalid_response')
   return {...d,providerCandidates:list}
  }
  case 'providerAssignReview':{
   permit(c.role==='M'||therapist(c));const svc=need(d.adminService),candidate=checked(d.providerCandidates,i.id),site=siteId(d);permit(svc.active)
   return {...d,adminReview:{kind:'providerAssign',serviceId:svc.id,siteId:site,label:candidate.label,body:{siteId:site,practitionerId:candidate.practitionerId,membershipId:candidate.id,startsAt:new Date().toISOString()}}}
  }
  case 'seriesRescheduleReview':{
   permit(staff(c));const p=need(d.preview);permit(p.purpose==='reschedule')
   const a=checked(d.agenda,need(p.targetId));permit(a.revision===p.targetRevision&&!!a.seriesId&&!!a.seriesRevision&&['scheduled','confirmed'].includes(a.state)&&['later','all'].includes(i.scope))
   const slot=slotFrom(need(p.windows.find(w=>w.startsAt===i.startsAt)),p),body={slot,scope:i.scope,seriesRevision:need(a.seriesRevision)}
   guard();const impact=await api.call('seriesRescheduleImpact',{contextId,id:a.id,body:{...body,revision:a.revision}});guard()
   const anchor=impact.items.find(x=>x.id===a.id)
   if(!impact.advisory||impact.targetId!==a.id||impact.seriesId!==a.seriesId||impact.revision!==a.revision||impact.seriesRevision!==a.seriesRevision||impact.scope!==i.scope||!anchor||anchor.revision!==a.revision||Date.parse(anchor.startsAt)!==Date.parse(a.startsAt)||Date.parse(anchor.proposedStartsAt)!==Date.parse(slot.startsAt)||new Set(impact.items.map(x=>x.id)).size!==impact.items.length||impact.items.some(x=>Date.parse(x.endsAt)-Date.parse(x.startsAt)<=0||Date.parse(x.proposedEndsAt)-Date.parse(x.proposedStartsAt)!==Date.parse(x.endsAt)-Date.parse(x.startsAt)))throw new ApiError('invalid_response')
   return {...d,adminReview:{kind:'seriesReschedule',id:a.id,revision:a.revision,seriesId:need(a.seriesId),impact,body:{...body,reviewedIds:impact.items.map(x=>x.id)}}}
  }
  case 'providerRevokeReview':{
   permit(c.role==='M'||therapist(c));const p=checked(d.adminProviders,i.id);permit(p.siteId===siteId(d)&&p.serviceId===d.adminService?.id&&!p.revokedAt)
   guard();const impact=await api.call('providerImpact',{contextId,id:p.id,body:{revision:p.revision}});guard()
   if(impact.revision!==p.revision||!impact.advisory)throw new ApiError('invalid_response')
   return {...d,adminReview:{kind:'providerRevoke',id:p.id,siteId:p.siteId,serviceId:p.serviceId,revision:p.revision,impact}}
  }
  case 'seriesCancelReview':{
   permit(staff(c));const a=checked(d.agenda,i.id);permit(['scheduled','confirmed'].includes(a.state)&&!!a.seriesId&&!!a.seriesRevision)
   if(!['later','all'].includes(i.scope)||!['patient_request','provider_unavailable','schedule_conflict','other'].includes(i.reason))throw new ApiError('invalid_input')
   return {...d,adminReview:{kind:'seriesCancel',id:a.id,revision:a.revision,seriesId:need(a.seriesId),body:{scope:i.scope,reason:i.reason,seriesRevision:need(a.seriesRevision)}}}
  }
  case 'noteShareOptions':{
   permit(therapist(c));need(d.careCase);const n=clinicalNote(d,i.id);guard();const options=await api.call('noteShareOptions',{contextId,id:n.id});guard()
   if(options.noteId!==n.id||options.version!==n.version||options.revision!==n.revision||new Set(options.recipients.map(x=>x.id)).size!==options.recipients.length||new Set(options.shares.map(x=>x.id)).size!==options.shares.length)throw new ApiError('invalid_response')
   return {...d,shareOptions:options}
  }
  case 'noteShareReview':{
   permit(therapist(c));const options=need(d.shareOptions),n=clinicalNote(d,options.noteId),recipient=checked(options.recipients,i.recipientId);permit(n.version===options.version&&n.revision===options.revision)
   const excerpt=textBound(i.excerpt,10000);if(i.expiresAt&&(!Number.isFinite(Date.parse(i.expiresAt))||Date.parse(i.expiresAt)<=Date.now()))throw new ApiError('invalid_input')
   const body={version:n.version,sharedExcerpt:excerpt,...(recipient.kind==='team'?{teamAssignmentId:recipient.id}:{patientGrantId:recipient.id}),...(i.expiresAt?{expiresAt:i.expiresAt}:{})}
   return {...d,adminReview:{kind:'noteShare',noteId:n.id,revision:n.revision,label:recipient.label,body}}
  }
  case 'shareRevokeReview':{
   permit(therapist(c));const options=need(d.shareOptions),share=checked(options.shares,i.id);clinicalNote(d,options.noteId)
   return {...d,adminReview:{kind:'shareRevoke',noteId:options.noteId,id:share.id,label:options.recipients.find(r=>r.id===share.recipientId)?.label??'گیرنده دیگر در فهرست مجاز نیست',body:{reason:textBound(i.reason,500)}}}
  }
  case 'sharedNoteCases':{
   permit(patient(c));const items=await pages(q=>{guard();return api.call('sharedNoteCases',{contextId,query:q})});guard()
   return {...d,sharedNoteCases:items,sharedNoteCaseId:undefined,notes:undefined}
  }
  case 'sharedNotes':{
   permit(patient(c));checked(d.sharedNoteCases,i.id);const notes=await pages(q=>{guard();return api.call('notes',{contextId,id:i.id,query:q})});guard()
   if(notes.some(n=>n.kind!=='shared'))throw new ApiError('invalid_response')
   return {...d,sharedNoteCaseId:i.id,notes}
  }
  case 'bookingReview':{
   permit(staff(c));const b=need(d.booking),p=need(b.preview);permit(b.step==='slots')
   const review=slotFrom(need(p.windows.find(w=>w.startsAt===i.startsAt)),p);guard()
   return {...d,booking:{...b,step:'review',review,series:i.recurrence?{recurrence:{...i.recurrence},slots:checkedSeries(p,review,i.recurrence)}:undefined}}
  }
  case 'bookingCheckout':{
   permit(staff(c));const b=need(d.booking),a=need(b.result);permit(b.step==='success')
   guard();const checkout=await api.call('checkoutGet',{contextId,id:a.id});guard()
   if(checkout.charge.appointmentId!==a.id)throw new ApiError('invalid_response')
   return {site:a.site,sites:b.sites,workspaceKind:d.workspaceKind,checkout,checkoutAnchor:{appointmentId:a.id,chargeId:checkout.charge.id}}
  }
  case 'bookingBack':{
   permit(staff(c));const b=need(d.booking);guard()
   if(b.step==='record')return {...d,booking:{step:'site',sites:b.sites}}
   if(b.step==='service')return {...d,booking:{step:'record',sites:b.sites,site:b.site,records:b.records}}
   if(b.step==='provider')return {...d,booking:{...b,step:'service',service:undefined,providers:undefined,candidateIds:undefined,candidateSource:undefined,providerLabels:undefined,preview:undefined,review:undefined}}
   if(b.step==='slots')return {...d,booking:{...b,step:'provider',preview:undefined,review:undefined}}
   if(b.step==='review')return {...d,booking:{...b,step:'slots',review:undefined,series:undefined}}
   return {...d,booking:{step:'site',sites:b.sites}}
  }
  case 'todayList':{
   permit(patient(c));const todayPlans=await pages(q=>{guard();return api.call('plans',{contextId,id:need(c.recordId),query:q})});guard()
   return {...d,todayPlans,plan:undefined,occurrences:undefined}
  }
  case 'todayPlan':{
   permit(patient(c));checked(d.todayPlans,i.id);guard();const plan=await api.call('planPublished',{contextId,id:i.id});guard()
   if(plan.id!==i.id)throw new ApiError('invalid_response')
   const today=dayAt(plan.timezone),range={from:today,to:today}
   const occurrences=await pages(q=>{guard();return api.call('planOccurrences',{contextId,id:plan.id,query:{...q,...range}})});guard()
   return {...d,plan,range,occurrences}
  }
  case 'cashReview':{
   permit(finance(c));const day=checked(d.cashDays,i.id);permit(day.state==='open')
   const values=cashReviewAmounts(i.actualCashMinor,i.actualCardMinor,day.expectedCashMinor,day.expectedCardMinor,i.reason)
   guard();return {...d,cashReview:{day,...values}}
  }
  case 'cashReviewCancel':permit(finance(c));return {...d,cashReview:undefined}
  case 'movementReview':{
   permit(finance(c));const source=checked(d.cashReceipts,i.id),v=need(d.checkout)
   permit(['refund','decrease','increase'].includes(i.mode)&&source.movementKind==='payment'&&source.chargeId===v.charge.id&&source.chargeRevision===v.charge.revision&&source.currencyCode===v.charge.currencyCode)
   const values=movementReviewAmount(i.amountMinor,i.reason,movementCap(source,i.mode))
   guard();return {...d,movementReview:{source,mode:i.mode,...values}}
  }
  case 'movementReviewCancel':permit(finance(c));return {...d,movementReview:undefined}

  case 'home':{
    const range=days(i.range),home:HomeSnapshot={range}
    // Counts are derived only from complete, authorized bounded server lists.
    // A missing grant is unavailable, not zero. Transport/contract errors abort the whole read.
    const optional=async<T>(get:()=>Promise<T>,assign:(x:T)=>void)=>{
      try{guard();assign(await get());guard()}catch(e){if(!(e instanceof ApiError)||![403,404].includes(e.status??0))throw e}
    }
    if(c.role==='F'){
      await optional(()=>pages(q=>{guard();return api.call('sites',{contextId,id:need(c.workspaceId),query:q})}),xs=>{home.sites=xs.length})
    }else{
      await optional(()=>pages(q=>{guard();return api.call('agenda',{contextId,query:{...range,...q}})}),xs=>{home.appointments=xs.length})
      await optional(()=>pages(q=>{guard();return api.call('bookingRequests',{contextId,query:q})}),xs=>{home.pendingRequests=xs.filter(x=>x.state==='pending'&&!x.isDue).length})
      await optional(()=>pages(q=>{guard();return api.call('notifications',{contextId,query:q})}),xs=>{home.unread=xs.filter(x=>!x.readAt).length})
      if(patient(c))await optional(()=>pages(q=>{guard();return api.call('plans',{contextId,id:need(c.recordId),query:q})}),xs=>{home.plans=xs.length})
      if(therapist(c))await optional(()=>pages(q=>{guard();return api.call('followups',{contextId,query:q})}),xs=>{home.followups=xs.filter(x=>x.state==='pending'||x.state==='reviewed').length})
      if(staff(c))await optional(()=>pages(q=>{guard();return api.call('sites',{contextId,id:need(c.workspaceId),query:q})}),xs=>{home.sites=xs.length})
    }
    return {home}
  }
  case 'recordFromAgenda':{
    permit(staff(c));const a=checked(d.agenda,i.id)
    // The appointment supplies only a candidate; the current server grant still
    // authorizes site and record separately. Never reuse the previous record's data.
    const sites=await pages(q=>{guard();return api.call('sites',{contextId,id:need(c.workspaceId),query:q})})
    guard()
    const site=checked(sites,a.site.id)
    const record=await api.call('record',{contextId,id:a.recordId});guard()
    if(record.id!==a.recordId)throw new ApiError('invalid_response')
    return {site,sites,agenda:d.agenda,requests:d.requests,range:d.range,workspaceKind:d.workspaceKind,record}
  }
  case 'agenda':{permit(patient(c)||staff(c));const range=days(i.range);return {...d,range,agenda:await pages(q=>api.call('agenda',{contextId,query:{...range,...q}})),preview:undefined}}
  case 'requests':permit(patient(c)||staff(c));return {...d,requests:await pages(q=>api.call('bookingRequests',{contextId,query:q})),preview:undefined}
  case 'sites':permit(finance(c));return {...d,sites:await pages(q=>api.call('sites',{contextId,id:need(c.workspaceId),query:q}))}
  case 'site':{permit(finance(c));const site=checked(d.sites,i.id);return {range:d.range,sites:d.sites,site,agenda:d.agenda,requests:d.requests,workspaceKind:d.workspaceKind}}
  case 'records':{permit(staff(c));const archived=i.archived===true,rows=await pages(q=>api.call('records',{contextId,id:siteId(d),query:{...q,...(i.q?{q:i.q}:{}),...(archived?{archived:true}:{})}}))
   if(d.record&&((d.record.state==='archived')!==archived))return {...cleanRecord(d,d.record),record:undefined,records:rows,recordsArchived:archived}
   return {...d,records:rows,recordsArchived:archived}
  }
  case 'record':permit(staff(c));checked(d.records,i.id);return cleanRecord(d,await api.call('record',{contextId,id:i.id}))
  case 'ownRecord':permit(patient(c));return cleanRecord(d,await api.call('record',{contextId,id:need(c.recordId)}))
  case 'services':permit(finance(c));return {...d,services:await pages(q=>api.call('services',{contextId,id:siteId(d),query:q})),service:undefined,providers:undefined,preview:undefined}
  case 'service':permit(finance(c));return {...d,service:checked(d.services,i.id),providers:undefined,preview:undefined,checkoutTerms:undefined}
  case 'providers':permit(staff(c));return {...d,providers:await pages(q=>api.call('providers',{contextId,id:need(d.service).id,query:q})),preview:undefined}
  case 'bookingOptions':permit(patient(c));return {...d,bookingOptions:await pages(q=>api.call('patientBookingOptions',{contextId,query:q}))}
  case 'shifts':{permit(staff(c));const id=siteId(d),shifts=await pages(q=>{guard();return api.call('scheduleShifts',{contextId,id,query:q})});guard();if(shifts.some(x=>x.siteId!==id))throw new ApiError('invalid_response');return {...d,shifts}}
  case 'exceptions':{
   permit(staff(c));const id=siteId(d),exceptions=await pages(q=>{guard();return api.call('scheduleExceptions',{contextId,id,query:q})});guard()
   if(exceptions.some(x=>x.siteId!==id))throw new ApiError('invalid_response');return {...d,exceptions}
  }
  case 'exceptionReview':{
   permit(staff(c));const site=need(d.site),old=i.mode!=='create'?checked(d.exceptions,need(i.id)):undefined
   if(old)permit(old.siteId===site.id&&!old.revokedAt)
   const practitionerId=old?.practitionerId??need(i.practitionerId)
   if(!old)permit(!!d.shifts?.some(x=>x.siteId===site.id&&x.practitionerId===practitionerId)||!!d.providers?.some(x=>x.siteId===site.id&&x.practitionerId===practitionerId&&!x.revokedAt)||!!d.exceptions?.some(x=>x.siteId===site.id&&x.practitionerId===practitionerId&&!x.revokedAt))
   const kind=i.mode==='revoke'?need(old).kind:need(i.exceptionKind);if(!['break','leave','override'].includes(kind))throw new ApiError('invalid_input')
   const body={kind,...(i.mode==='revoke'?{startsAt:need(old).startsAt,endsAt:need(old).endsAt}:calendarWindow(i,site.timezone))}
   return {...d,adminReview:{kind:i.mode==='create'?'exceptionCreate':i.mode==='update'?'exceptionUpdate':'exceptionRevoke',siteId:site.id,practitionerId,id:old?.id,revision:old?.revision,body,zone:site.timezone}}
  }
  case 'blockReview':{
   permit(therapist(c));const old=i.mode!=='create'?checked(d.blocks,need(i.id)):undefined;if(old)permit(!old.revokedAt)
   const zone=d.site?.timezone??'UTC',body=i.mode==='revoke'?{startsAt:need(old).startsAt,endsAt:need(old).endsAt}:calendarWindow(i,zone)
   return {...d,adminReview:{kind:i.mode==='create'?'blockCreate':i.mode==='update'?'blockUpdate':'blockRevoke',id:old?.id,revision:old?.revision,body,zone}}
  }
  case 'inviteReview':{
   permit(c.role==='M');const workspaceId=need(c.workspaceId),site=checked(d.sites,i.siteId)
   permit(!c.siteId||c.siteId===site.id)
   if(!/^fixture-[a-z0-9-]{1,60}$/.test(i.recipient)||!['R','T'].includes(i.role)||i.actionId&&!['membership.read',...delegatedActions].includes(i.actionId))throw new ApiError('invalid_input')
   return {...d,adminReview:{kind:'inviteMember',workspaceId,siteName:site.name,body:{recipient:i.recipient,role:i.role,siteIds:[site.id],actionIds:['workspace.read',...(i.actionId?[i.actionId]:[])]}}}
  }
  case 'revokeMemberReview':{
   permit(c.role==='M'&&!c.siteId);const m=checked(d.memberships,i.id);permit(m.workspaceId===c.workspaceId&&m.status==='active')
   if(!['relationship_ended','access_withdrawn','security_concern','other'].includes(i.reason))throw new ApiError('invalid_input')
   return {...d,adminReview:{kind:'revokeMember',id:m.id,revision:m.revision,displayName:m.displayName,body:{reason:i.reason}}}
  }
  case 'revokeInviteReview':{
   permit(c.role==='M');const inv=need(d.lastInvite);permit(inv.state==='pending');return {...d,adminReview:{kind:'revokeInvite',id:inv.id,body:{reason:'issuer_cancelled'}}}
  }
  case 'assetMessageStart':{
   permit(communications(c));const parent:AttachmentParent={parentKind:'conversation',parentId:need(d.conversation).id};attachmentParent(c,d,parent,true)
   return {...d,attachments:{parent,links:[]}}
  }
  case 'assetMessageReview':{
   const flow=need(d.attachments),asset=need(flow.asset);attachmentParent(c,d,flow.parent,true);permit(flow.parent.parentKind==='conversation'&&asset.state==='accepted')
   const body=i.body.trim();if(body.length>10000)throw new ApiError('invalid_input')
   return {...d,adminReview:{kind:'messageAsset',parent:flow.parent,id:asset.id,...(body?{body}:{})}}
  }
  case 'attachmentList':{
   const parent=attachmentParent(c,d,{parentKind:i.parentKind,parentId:i.parentId});const links=await pages(q=>{guard();return api.call('attachmentLinks',{contextId,query:{...q,...parent}})});guard()
   if(links.some(x=>x.state!=='accepted')||new Set(links.map(x=>x.id)).size!==links.length)throw new ApiError('invalid_response')
   return {...d,attachments:{parent,links}}
  }
  case 'assetCreateReview':{
   const flow=need(d.attachments);attachmentParent(c,d,flow.parent,true);permit(!flow.asset)
   return {...d,adminReview:{kind:'assetCreate',parent:flow.parent}}
  }
  case 'assetUpload':{
   const flow=need(d.attachments),asset=need(flow.asset);attachmentParent(c,d,flow.parent,true);permit(asset.state==='pending')
   guard();const state=await api.call('attachmentContent',{contextId,id:asset.id,body:fixtureBytes().buffer});guard()
   if(state.id!==asset.id||!['accepted','rejected'].includes(state.state))throw new ApiError('invalid_response')
   return {...d,attachments:{...flow,asset:{...asset,state:state.state}},receipt:state.state==='accepted'?'فایل نمونه از بررسی آزمایشی عبور کرد؛ هنوز پیوند نخورده است.':'فایل نمونه رد شد.'}
  }
  case 'assetLinkReview':{
   const flow=need(d.attachments),asset=need(flow.asset);attachmentParent(c,d,flow.parent,true);permit(asset.state==='accepted'&&flow.parent.parentKind!=='conversation')
   return {...d,adminReview:{kind:'assetLink',parent:flow.parent,id:asset.id}}
  }
  case 'assetDownload':case 'assetRevokeReview':{
   const flow=need(d.attachments),link=checked(flow.links,i.id);attachmentParent(c,d,flow.parent,i.kind==='assetRevokeReview',i.kind==='assetRevokeReview');permit(link.state==='accepted')
   if(i.kind==='assetRevokeReview')return {...d,adminReview:{kind:'assetRevoke',parent:flow.parent,id:link.id,assetId:link.assetId,reason:'Synthetic link withdrawal'}}
   guard();const bytes=new Uint8Array(await api.call('attachmentDownload',{contextId,id:link.id}));guard()
   const format=equalBytes(bytes,fixtureBytes())?'text':equalBytes(bytes,pngBytes)?'png':undefined
   if(!format)throw new ApiError('invalid_response')
   return {...d,attachments:{...flow,view:{id:link.id,bytes:bytes.length,format}}}
  }
  case 'adminReviewCancel':return d
  case 'shiftCreateReview':{
   permit(staff(c));const id=siteId(d)
   permit(!!d.shifts?.some(x=>x.siteId===id&&x.practitionerId===i.practitionerId)||!!d.providers?.some(x=>x.siteId===id&&x.practitionerId===i.practitionerId&&!x.revokedAt))
   return {...d,adminReview:{kind:'shiftCreate',siteId:id,body:checkedShift(i,i.practitionerId)}}
  }
  case 'shiftUpdateReview':{
   permit(staff(c));const id=siteId(d),shift=checked(d.shifts,i.id);permit(shift.siteId===id)
   const body=checkedShift(i,shift.practitionerId)
   guard();const impact=await api.call('scheduleShiftImpact',{contextId,id:shift.id,body:{...body,revision:shift.revision}});guard()
   if(impact.revision!==shift.revision||!impact.advisory)throw new ApiError('invalid_response')
   return {...d,adminReview:{kind:'shiftUpdate',siteId:id,id:shift.id,revision:shift.revision,body,impact}}
  }
  case 'memberships':{
   permit(c.role==='M');const id=need(c.workspaceId),memberships=await pages(q=>{guard();return api.call('memberships',{contextId,id,query:q})});guard()
   if(memberships.some(m=>m.workspaceId!==id))throw new ApiError('invalid_response')
   return {...d,memberships,memberAuthority:undefined}
  }
  case 'membershipAuthority':{
   permit(c.role==='M'&&!c.siteId);const member=checked(d.memberships,i.id),site=checked(d.sites,i.siteId);permit(member.status==='active'&&member.workspaceId===c.workspaceId&&member.siteIds.includes(site.id))
   const memberAuthority=await api.call('membershipAuthority',{contextId,id:member.id,query:{siteId:site.id}});guard()
   if(memberAuthority.id!==member.id||memberAuthority.siteId!==site.id||memberAuthority.revision!==member.revision)throw new ApiError('http',409)
   return {...d,memberAuthority}
  }
  case 'permissionReview':{
   permit(c.role==='M'&&!c.siteId);const member=checked(d.memberships,i.id),site=checked(d.sites,i.siteId)
   permit(member.workspaceId===c.workspaceId&&member.status==='active'&&member.siteIds.includes(site.id))
   if(!delegatedActions.some(x=>x===i.actionId)||!['grant','revoke'].includes(i.mode)||!i.reason.trim())throw new ApiError('invalid_input')
   const current=need(d.memberAuthority);permit(current.id===member.id&&current.siteId===site.id&&current.revision===member.revision)
   const fresh=await api.call('membershipAuthority',{contextId,id:member.id,query:{siteId:site.id}});guard()
   if(fresh.id!==current.id||fresh.siteId!==current.siteId||fresh.revision!==current.revision)throw new ApiError('http',409)
   const action=fresh.actions.find(x=>x.actionId===i.actionId);permit(!!action&&(i.mode==='grant'?action.canGrant:action.canRevoke))
   const body={siteIds:[site.id],reason:i.reason.trim(),...(i.mode==='grant'?{grantActionIds:[i.actionId]}:{revokeActionIds:[i.actionId]})}
   return {...d,memberAuthority:fresh,adminReview:{kind:'permissions',id:member.id,revision:member.revision,displayName:member.displayName,siteName:site.name,body}}
  }
  case 'draftEditReview':{
   permit(therapist(c));const draft=need(d.draft);permit(draft.caseId===caseId(d))
   const selected=i.itemId?need(draft.items.find(x=>x.itemId===i.itemId)):undefined
   if(i.remove&&!selected)throw new ApiError('invalid_input')
   if(i.weekdays&&(i.weekdays.length===0||new Set(i.weekdays).size!==i.weekdays.length||i.weekdays.some(x=>!Number.isInteger(x)||x<1||x>7)))throw new ApiError('invalid_input')
   if(i.repetitions!==undefined&&(!Number.isInteger(i.repetitions)||i.repetitions<1||i.repetitions>1000))throw new ApiError('invalid_input')
   const items=draft.items.filter(x=>!(i.remove&&selected?.itemId===x.itemId)).map(x=>{
    const editing=selected?.itemId===x.itemId, instructions=editing&&i.instructions!==undefined?i.instructions.trim():x.instructions
    return {exerciseVersionId:x.exerciseVersionId,weekdays:editing&&i.weekdays?[...i.weekdays]:[...x.weekdays],dose:{...x.dose,...(editing&&i.repetitions!==undefined?{repetitions:i.repetitions}:{})},...(instructions?{instructions}:{})}
   })
   if(!items.length)throw new ApiError('invalid_input')
   return {...d,adminReview:{kind:'draftEdit',id:draft.id,revision:draft.revision,body:{...checkedPlanDates(i),timezone:draft.timezone,items}}}
  }
  case 'planRenewReview':{
   permit(therapist(c));const plan=need(d.plan);checked(d.plans,plan.id)
   const body={...checkedPlanDates(i),timezone:plan.timezone,items:plan.items.map(x=>({exerciseVersionId:x.exercise.versionId,weekdays:[...x.weekdays],dose:{...x.dose},...(x.instructions?{instructions:x.instructions}:{})}))}
   if(!body.items.length)throw new ApiError('invalid_input')
   return {...d,adminReview:{kind:'planRenew',id:plan.id,revision:plan.planRevision,body}}
  }
  case 'blocks':permit(therapist(c));return {...d,blocks:await pages(q=>api.call('scheduleBlocks',{contextId,query:q}))}
  case 'preview':{
    permit(staff(c));const range=days(i.range),duration=i.duration
    let site:Item<'sites'>,recordId:string,serviceId:string,practitionerId:string,targetId:string|undefined,targetRevision:string|undefined
    if(i.purpose==='book'){
      site=need(d.site);recordId=need(d.record).id;const svc=need(d.service);serviceId=svc.id
      const provider=need(d.providers?.find(p=>p.practitionerId===i.practitionerId&&p.serviceId===serviceId&&p.siteId===site.id&&!p.revokedAt));practitionerId=provider.practitionerId
      permit(svc.durationsMinutes.includes(duration))
    }else if(i.purpose==='reschedule'){
      const a=checked(d.agenda,need(i.targetId));site=a.site;recordId=a.recordId;serviceId=a.service.id;practitionerId=a.practitioner.id;targetId=a.id;targetRevision=a.revision
      permit((Date.parse(a.endsAt)-Date.parse(a.startsAt))/60000===duration)
    }else{
      const r=checked(d.requests,need(i.targetId));permit(r.state==='pending'&&!r.isDue&&r.kind!=='cancel'&&r.recordState!=='archived')
      site=checked(d.sites,r.siteId);recordId=r.recordId;serviceId=need(r.serviceId);targetId=r.id;targetRevision=r.revision
      if(r.kind==='reschedule'){const a=checked(d.agenda,need(r.appointmentId));practitionerId=a.practitioner.id;permit((Date.parse(a.endsAt)-Date.parse(a.startsAt))/60000===duration)}
      else {const provider=need(d.providers?.find(p=>p.practitionerId===i.practitionerId&&p.serviceId===serviceId&&p.siteId===site.id&&!p.revokedAt));practitionerId=provider.practitionerId;permit(need(d.service).id===serviceId&&need(d.service).durationsMinutes.includes(duration))}
    }
    const v=await api.call('schedulePreview',{contextId,body:{siteId:site.id,recordId,serviceId,practitionerId,durationMinutes:duration,...range}})
    const windows=i.purpose==='approve'?v.windows.filter(w=>checked(d.requests,need(targetId)).desiredWindows.some(r=>Date.parse(w.startsAt)>=Date.parse(r.startsAt)&&Date.parse(w.endsAt)<=Date.parse(r.endsAt))):v.windows
    return {...d,preview:{site,recordId,serviceId,practitionerId,duration,windows,purpose:i.purpose,targetId,targetRevision}}
  }
  case 'cases':permit(therapist(c));return {...d,cases:await pages(q=>api.call('recordCases',{contextId,id:recordId(c,d),query:q})),careCase:undefined,goals:undefined,drafts:undefined,draft:undefined,notes:undefined}
  case 'case':permit(therapist(c));checked(d.cases,i.id);return cleanCase(d,(await api.call('readCase',{contextId,id:i.id})).case)
  case 'goals':permit(therapist(c));return {...d,goals:await pages(q=>api.call('goals',{contextId,id:caseId(d),query:q}))}
  case 'exercises':permit(therapist(c));return {...d,exercises:await pages(q=>api.call('exerciseList',{contextId,query:q}))}
  case 'drafts':permit(therapist(c));return {...d,drafts:await pages(q=>api.call('caseDrafts',{contextId,id:caseId(d),query:q})),draft:undefined}
  case 'draft':permit(therapist(c));checked(d.drafts,i.id);return {...d,draft:await api.call('planDraft',{contextId,id:i.id})}
  case 'plans':permit(patient(c)||therapist(c));return {...d,plans:await pages(q=>api.call('plans',{contextId,id:recordId(c,d),query:q})),plan:undefined,occurrences:undefined}
  case 'plan':permit(patient(c)||therapist(c));checked(d.plans,i.id);return {...d,plan:await api.call('planPublished',{contextId,id:i.id}),occurrences:undefined}
  case 'occurrences':{permit(patient(c)||therapist(c));const range=days(i.range);return {...d,range,occurrences:await pages(q=>api.call('planOccurrences',{contextId,id:need(d.plan).id,query:{...range,...q}}))}}
  case 'progress':{permit(patient(c)||therapist(c));const range=days(i.range);return {...d,range,progress:await api.call('progress',{contextId,id:recordId(c,d),query:range})}}
  case 'notes':permit(therapist(c));return {...d,notes:await pages(q=>api.call('notes',{contextId,id:caseId(d),query:q}))}
  case 'talkCases':permit(communications(c));return {...d,talkCases:await pages(q=>api.call('conversationCases',{contextId,query:q})),talkCaseId:undefined,conversations:undefined,peers:undefined,conversation:undefined,messages:undefined}
  case 'talkCase':permit(communications(c));checked(d.talkCases,i.id);return {...d,talkCaseId:i.id,conversations:await pages(q=>api.call('conversations',{contextId,id:i.id,query:q})),peers:undefined,conversation:undefined,messages:undefined}
  case 'conversations':permit(communications(c));return {...d,conversations:await pages(q=>api.call('conversations',{contextId,id:need(d.talkCaseId),query:q})),conversation:undefined,messages:undefined}
  case 'peers':permit(communications(c));return {...d,peers:await pages(q=>api.call('conversationPeers',{contextId,id:need(d.talkCaseId),query:q}))}
  case 'conversation':{permit(communications(c));const conversation=checked(d.conversations,i.id);return {...d,conversation,messages:await pages(q=>api.call('messages',{contextId,id:conversation.id,query:q}))}}
  case 'messages':permit(communications(c));return {...d,messages:await pages(q=>api.call('messages',{contextId,id:need(d.conversation).id,query:q}))}
  case 'notifications':permit(patient(c)||staff(c));return {...d,notifications:await pages(q=>api.call('notifications',{contextId,query:q}))}
  case 'preferences':permit(patient(c)||staff(c));return {...d,preferences:await pages(q=>api.call('notificationPreferences',{contextId,query:q}))}
  case 'reminders':permit(patient(c)||staff(c));return {...d,reminders:await pages(q=>api.call('reminders',{contextId,query:q})),reminderPreview:undefined}
  case 'reminderPreview':{const a=checked(d.agenda,i.id),body={appointmentId:a.id,scheduledAt:i.scheduledAt,timezone:a.site.timezone};const preview=await api.call('reminderPreview',{contextId,body});return {...d,reminderPreview:{body,canSchedule:preview.canSchedule}}}
  case 'reminderPreviewPlan':{permit(communications(c));const plan=need(d.plan);permit(plan.id===i.id);const body={planId:plan.id,scheduledAt:i.scheduledAt,timezone:plan.timezone};const preview=await api.call('reminderPreview',{contextId,body});return {...d,reminderPreview:{body,canSchedule:preview.canSchedule}}}
  case 'followups':permit(therapist(c));return {...d,followups:await pages(q=>api.call('followups',{contextId,query:q}))}
  case 'financeWorkspace':permit(staff(c));return {...d,workspaceKind:(await api.call('workspace',{contextId,id:need(c.workspaceId)})).kind}
  case 'checkoutTerms':permit(finance(c));return {...d,checkoutTerms:await api.call('checkoutTerms',{contextId,id:need(d.service).id})}
  case 'checkoutList':{permit(finance(c));const range=days(i.range);return {...d,checkoutList:await pages(q=>api.call('checkoutList',{contextId,id:siteId(d),query:{...q,...range}})),checkout:undefined,checkoutAnchor:undefined,lastCashReceipt:undefined,checkoutIntent:undefined,checkoutReceipts:undefined,cashReceipts:undefined}}
  case 'checkoutSummary':{permit(finance(c));const range=days(i.range);return {...d,checkoutSummary:await api.call('checkoutSummary',{contextId,id:siteId(d),query:range})}}
  case 'checkout':{
   permit(c.role==='P'||finance(c));const a=need(d.agenda?.find(a=>a.id===i.id)??d.checkoutList?.find(a=>a.id===i.id))
   guard();const checkout=await api.call('checkoutGet',{contextId,id:a.id});guard()
   if(checkout.charge.appointmentId!==a.id)throw new ApiError('invalid_response')
   return {...d,lastCashReceipt:undefined,checkout,checkoutAnchor:{appointmentId:a.id,chargeId:checkout.charge.id},checkoutIntent:undefined,checkoutReceipts:undefined,cashReceipts:undefined}
  }
  case 'checkoutReceipts':permit(c.role==='P'||finance(c));return {...d,checkoutReceipts:await pages(q=>api.call('checkoutReceipts',{contextId,id:need(d.checkout).charge.appointmentId,query:q}))}
  case 'cashReceipts':{
   permit(finance(c));const anchor=need(d.checkoutAnchor)
   guard();const checkout=await api.call('checkoutGet',{contextId,id:anchor.appointmentId});guard()
   if(checkout.charge.id!==anchor.chargeId||checkout.charge.appointmentId!==anchor.appointmentId)throw new ApiError('invalid_response')
   const cashReceipts=await pages(q=>{guard();return api.call('finChargeReceipts',{contextId,id:anchor.chargeId,query:q})});guard()
   if(new Set(cashReceipts.map(x=>x.id)).size!==cashReceipts.length||cashReceipts.some(x=>x.chargeId!==anchor.chargeId||x.currencyCode!==checkout.charge.currencyCode||x.chargeRevision!==checkout.charge.revision||x.businessDate!==cashReceipts[0].businessDate))throw new ApiError('http',412)
   return {...d,checkout,cashReceipts,lastCashReceipt:undefined,checkoutReceipts:undefined}
  }
  case 'cashDays':permit(finance(c));return {...d,cashDays:await pages(q=>api.call('finCashList',{contextId,id:siteId(d),query:{...q,businessDate:i.businessDate,currencyCode:'IRR'}}))}
  case 'cashDayReceipts':{
   permit(finance(c));const day=checked(d.cashDays,i.id)
   const items=await pages(q=>{guard();return api.call('finDayReceipts',{contextId,id:day.id,query:q})});guard()
   if(new Set(items.map(x=>x.id)).size!==items.length||items.some(x=>x.cashDayId!==day.id||x.currencyCode!==day.currencyCode))throw new ApiError('invalid_response')
   return {...d,dayReceiptView:{day,items}}
  }
  case 'refreshProjection':{const result=await api.call('opsSync',{contextId,query:{projectionKey:i.projectionKey}});permit(result.contextId===contextId&&result.refreshRequired);return {receipt:'سرور دریافت مجدد اطلاعات را تأیید کرد؛ داده‌های قبلی پاک شدند.'}}
  default:throw new ApiError('invalid_input')
 }
}
// Prepare synchronously from server-returned selections/revisions; freeze exact intent in the
// session's pending command closure. No new key on retry, no optimistic projection changes.
export function prepareDomain(c:Context,d:DomainState,i:Mutation):(api:AramaClient,key:string)=>Promise<DomainState>{
 const contextId=c.id
 const done=(patch:Partial<DomainState>,receipt:string):DomainState=>({...d,adminReview:undefined,memberAuthority:undefined,onboardingReviews:undefined,recordInvitations:undefined,accessReviews:undefined,shareOptions:undefined,attachments:undefined,home:undefined,booking:undefined,cashReview:undefined,movementReview:undefined,dayReceiptView:undefined,lastCashReceipt:undefined,preview:undefined,...patch,receipt})
 permit(c.role==='O'?i.kind==='onboardingDecisionReviewed':c.recordState==='archived'?i.kind==='archivedWithdrawalReviewed':(patient(c)||finance(c)))
 switch(i.kind){
  case 'archivedWithdrawalReviewed':{
   permit(patient(c)&&c.recordState==='archived');const review=need(d.adminReview);permit(review.kind==='archivedWithdrawal')
   if(review.kind!=='archivedWithdrawal')throw new ApiError('invalid_input')
   const item=checked(d.archiveHistory?.requests?.items,review.id);permit(item.canWithdraw&&item.state==='pending'&&item.revision===review.revision)
   return async(api,key)=>{const res=await api.call('withdrawBooking',{contextId,id:item.id,revision:item.revision,idempotencyKey:key,body:{}});if(res.id!==item.id||res.recordId!==c.recordId||!['withdrawn','expired'].includes(res.state))unknownResponse();return {receipt:'وضعیت درخواست قبلی در سرور ثبت شد؛ سوابق را دوباره دریافت کنید.'}}
  }
  case 'workspaceRenameReviewed':case 'siteCreateReviewed':case 'siteRenameReviewed':{
   const workspace=need(d.workspaceSettings),review=need(d.adminReview)
   permit(workspace.id===c.workspaceId&&(c.role==='M'||c.role==='T'&&workspace.kind==='private_practice'))
   if(i.kind==='workspaceRenameReviewed'&&review.kind==='workspaceRename'){permit(!c.siteId&&review.id===workspace.id&&review.revision===workspace.revision)
    return async(api,key)=>{const result=await api.call('updateWorkspace',{contextId,id:review.id,revision:review.revision,idempotencyKey:key,body:{name:review.name}});if(result.id!==review.id||result.name!==review.name)unknownResponse();return done({workspaceSettings:undefined,sites:undefined,site:undefined},'نام محیط کاری ثبت شد؛ تنظیمات را دوباره دریافت کنید.')}}
   if(i.kind==='siteCreateReviewed'&&review.kind==='siteCreate'){permit(!c.siteId&&review.workspaceId===workspace.id);return async(api,key)=>{const result=await api.call('createSite',{contextId,id:workspace.id,idempotencyKey:key,body:review.body});if(result.name!==review.body.name||result.timezone!==review.body.timezone||result.locationType!==review.body.locationType)unknownResponse();return done({workspaceSettings:undefined,sites:undefined,site:undefined},'شعبه ثبت شد؛ تنظیمات را دوباره دریافت کنید.')}}
   if(i.kind==='siteRenameReviewed'&&review.kind==='siteRename'){const site=checked(d.sites,review.id);permit(site.revision===review.revision&&(!c.siteId||site.id===c.siteId));return async(api,key)=>{const result=await api.call('updateSite',{contextId,id:site.id,revision:site.revision,idempotencyKey:key,body:{name:review.name}});if(result.id!==site.id||result.name!==review.name||result.timezone!==site.timezone||result.locationType!==site.locationType)unknownResponse();return done({workspaceSettings:undefined,sites:undefined,site:undefined},'نام شعبه ثبت شد؛ تنظیمات را دوباره دریافت کنید.')}}
   throw new ApiError('invalid_input')
  }
  case 'goalAssessReviewed':{
   permit(therapist(c)&&d.record?.state!=='archived');const review=need(d.adminReview);if(review.kind!=='goalAssess')throw new ApiError('invalid_input');const goal=checked(d.goals,review.id);permit(goal.state==='active'&&goal.revision===review.revision)
   return async(api,key)=>{const result=await api.call('goalAssess',{contextId,id:goal.id,revision:goal.revision,idempotencyKey:key,body:review.body});if(result.id!==goal.id||result.stage!==review.body.stage)unknownResponse();return done({goals:undefined},'ارزیابی هدف ثبت شد؛ فهرست را تازه کنید.')}
  }
  case 'onboardingDecisionReviewed':{
   permit(c.role==='O');const review=need(d.adminReview)
   if(review.kind!=='onboardingDecision')throw new ApiError('invalid_input')
   const item=checked(d.onboardingReviews,review.item.id),proof=need(item.evidence)
   permit(item.state==='pending'&&JSON.stringify(item)===JSON.stringify(review.item))
   return async(api,key)=>{const result=await api.call('decideOnboarding',{contextId,id:item.id,idempotencyKey:key,body:{decision:proof.decision,evidenceRef:proof.id,reason:review.reason}})
    if(result.id!==item.id||result.kind!==item.kind||result.state!==(proof.decision==='approve'?'approved':'rejected'))unknownResponse()
    return done({},result.state==='approved'?'درخواست ثبت‌نام آزمایشی تأیید شد؛ فهرست را تازه کنید.':'درخواست ثبت‌نام آزمایشی رد شد؛ فهرست را تازه کنید.')
   }
  }
  case 'recordLifecycleReviewed':{
   permit(staff(c));const r=need(d.record),review=need(d.adminReview)
   if(review.kind!=='recordLifecycle')throw new ApiError('invalid_input')
   const x=review.impact;permit(x.id===r.id&&x.revision===r.revision&&x.state===r.state&&x.targetState!==r.state)
   const body={targetState:x.targetState,reviewToken:x.reviewToken,acknowledged:true,reason:review.reason}
   return async(api,key)=>{const result=await api.call('recordLifecycleChange',{contextId,id:r.id,revision:r.revision,idempotencyKey:key,body})
    if(result.id!==r.id||result.state!==x.targetState||result.revision===r.revision)unknownResponse()
    return {...cleanRecord(done({},''),result),records:undefined,recordsArchived:result.state==='archived',receipt:result.state==='archived'?'پرونده بایگانی شد؛ سوابق و تعهدهای قبلی حفظ شدند.':'پرونده به حالت فعال بازگشت.'}
   }
  }
  case 'patientAccessInviteReviewed':case 'patientAccessRevokeInviteReviewed':{
   permit(staff(c));const review=need(d.adminReview),record=need(d.record),list=need(d.recordInvitations)
   if(review.kind!=='patientAccessInvite'&&review.kind!=='patientAccessRevokeInvite')throw new ApiError('invalid_input')
   permit(i.kind===review.kind+'Reviewed'&&review.recordId===record.id&&list.recordId===record.id&&record.state==='active')
   if(review.kind==='patientAccessInvite'){
    const body={...review.body,actionIds:[...review.body.actionIds]}
    return async(api,key)=>{const x=await api.call('invitePatient',{contextId,id:record.id,idempotencyKey:key,body});if(x.state!=='pending')unknownResponse();return done({},'دعوت آزمایشی ثبت شد: '+x.id+'؛ دسترسی هنوز فعال نیست. فهرست دعوت‌ها را تازه کنید.')}
   }
   const inv=checked(list.items,review.invitation.id);permit(inv.canRevoke&&inv.state==='pending'&&JSON.stringify(inv)===JSON.stringify(review.invitation))
   return async(api,key)=>{const x=await api.call('revokeInvitation',{contextId,id:inv.id,idempotencyKey:key,body:{reason:'issuer_cancelled'}});if(x.id!==inv.id)unknownResponse();return done({},'دعوت آزمایشی لغو شد؛ فهرست را تازه کنید.')}
  }
  case 'identityDecisionReviewed':case 'identityGrantReviewed':case 'identityRevokeGrantReviewed':{
   permit(staff(c));const r=need(d.adminReview)
   if(r.kind!=='identityDecision'&&r.kind!=='identityGrant'&&r.kind!=='identityRevokeGrant')throw new ApiError('invalid_input')
   permit(i.kind===r.kind+'Reviewed');const item=checked(d.accessReviews,r.item.id);permit(JSON.stringify(item)===JSON.stringify(r.item))
   if(r.kind==='identityDecision'){
    permit(item.state==='pending');const e=need(item.evidence),body={decision:e.decision,evidenceRef:e.id,reason:r.reason}
    return async(api,key)=>{const x=await api.call('decideReview',{contextId,id:item.id,idempotencyKey:key,body});if(x.id!==item.id)unknownResponse();return done({},'تصمیم آزمایشی ثبت شد؛ تأیید، به‌تنهایی دسترسی ایجاد نمی‌کند. صف را تازه کنید.')}
   }
   if(r.kind==='identityGrant'){
    permit(item.state==='approved'&&item.canGrant&&!item.grant);const body={invitationId:item.invitationId,reviewId:item.id,actionIds:[...item.actionIds]}
    return async(api,key)=>{await api.call('verifyGrant',{contextId,id:item.recordId,idempotencyKey:key,body});return done({},'دسترسی محدود آزمایشی توسط سرور ثبت شد؛ صف را تازه کنید.')}
   }
   const g=need(item.grant);permit(item.state==='approved'&&g.canRevoke&&g.state!=='revoked')
   return async(api,key)=>{const x=await api.call('revokeGrant',{contextId,id:g.id,revision:g.revision,idempotencyKey:key,body:{reason:r.reason}});if(x.id!==g.id||x.revision===g.revision)unknownResponse();return done({},'دسترسی آزمایشی لغو شد؛ صف را تازه کنید.')}
  }
  case 'profileReviewed':{
   permit(therapist(c));const r=need(d.adminReview);if(r.kind!=='profile')throw new ApiError('invalid_input');const p=need(d.profile);permit(p.id===r.id&&p.revision===r.revision)
   return async(api,key)=>{const x=await api.call('updateProfile',{contextId,id:r.id,revision:r.revision,idempotencyKey:key,body:r.body})
    if(x.id!==p.id||x.revision===p.revision||x.profession!==p.profession||x.displayName!==p.displayName||JSON.stringify(x.specialties)!==JSON.stringify(r.body.specialties))unknownResponse()
    return done({profile:x},'تخصص‌های پروفایل ثبت شد؛ عنوان حرفه‌ای تأییدشده تغییر نکرد.')}
  }
  case 'serviceCreateReviewed':case 'serviceUpdateReviewed':{
   permit(c.role==='M'||therapist(c));const r=need(d.adminReview);if(r.kind!=='serviceCreate'&&r.kind!=='serviceUpdate')throw new ApiError('invalid_input')
   permit(i.kind===r.kind+'Reviewed'&&r.siteId===siteId(d));need(d.adminServices)
   const old=r.kind==='serviceUpdate'?checked(d.adminServices,r.id):undefined
   if(r.kind==='serviceUpdate')permit(!!old&&old.revision===r.revision&&r.impact.canApply&&r.impact.affectedCount===0&&!r.impact.hasPendingRequests)
   return async(api,key)=>{const x=r.kind==='serviceCreate'?await api.call('createService',{contextId,id:r.siteId,idempotencyKey:key,body:r.body}):await api.call('updateService',{contextId,id:r.id,revision:r.revision,idempotencyKey:key,body:r.body})
    if(x.name!==r.body.name||!sameDurations(x.durationsMinutes,r.body.durationsMinutes)|| (r.kind==='serviceCreate'?(!x.active||x.modality!==r.body.modality):(x.id!==r.id||x.revision===r.revision||x.modality!==old?.modality||x.active!==r.body.active)))unknownResponse()
    return done({adminServices:undefined,adminService:undefined,adminProviders:undefined,providerCandidates:undefined,services:undefined,service:undefined,providers:undefined,checkoutTerms:undefined},'خدمت ثبت شد؛ کاتالوگ را تازه دریافت کنید.')}
  }
  case 'providerAssignReviewed':{
   permit(c.role==='M'||therapist(c));const r=need(d.adminReview);if(r.kind!=='providerAssign')throw new ApiError('invalid_input')
   const svc=need(d.adminService),candidate=checked(d.providerCandidates,r.body.membershipId);permit(svc.active&&svc.id===r.serviceId&&siteId(d)===r.siteId&&candidate.practitionerId===r.body.practitionerId)
   return async(api,key)=>{const x=await api.call('assignProvider',{contextId,id:r.serviceId,idempotencyKey:key,body:r.body})
    if(x.siteId!==r.siteId||x.serviceId!==r.serviceId||x.practitionerId!==candidate.practitionerId||x.membershipId!==candidate.id||x.revokedAt||Date.parse(x.startsAt)!==Date.parse(r.body.startsAt))unknownResponse()
    return done({providerCandidates:undefined,adminProviders:undefined,providers:undefined},'انتساب درمانگر ثبت شد؛ فهرست را دوباره دریافت کنید.')}
  }
  case 'seriesRescheduleReviewed':{
   permit(staff(c));const r=need(d.adminReview);if(r.kind!=='seriesReschedule')throw new ApiError('invalid_input')
   const a=checked(d.agenda,r.id);permit(r.impact.canApply&&a.revision===r.revision&&a.seriesId===r.seriesId&&a.seriesRevision===r.body.seriesRevision)
   return async(api,key)=>{const x=await api.call('scheduleReschedule',{contextId,id:r.id,revision:r.revision,idempotencyKey:key,body:r.body})
    if(x.items.length!==r.impact.items.length||new Set(x.items.map(y=>y.id)).size!==x.items.length||x.items.some(y=>{const old=r.impact.items.find(z=>z.id===y.id);return !old||y.revision===old.revision||y.seriesId!==r.seriesId||!y.seriesRevision||y.seriesRevision===a.seriesRevision||y.seriesRevision!==x.items[0].seriesRevision||y.recordId!==a.recordId||y.site.id!==a.site.id||y.practitioner.id!==a.practitioner.id||y.service.id!==a.service.id||y.state!=='scheduled'||Date.parse(y.startsAt)!==Date.parse(old.proposedStartsAt)||Date.parse(y.endsAt)!==Date.parse(old.proposedEndsAt)}))unknownResponse()
    return done({agenda:undefined,requests:undefined},'تغییر '+x.items.length+' نوبت سری در سرور ثبت شد؛ تقویم را دوباره دریافت کنید.')}
  }
  case 'messageAssetReviewed':{
   permit(communications(c));const r=need(d.adminReview);if(r.kind!=='messageAsset')throw new ApiError('invalid_input')
   const flow=need(d.attachments);attachmentParent(c,d,r.parent,true);permit(r.parent.parentKind==='conversation'&&flow.parent.parentKind==='conversation'&&flow.parent.parentId===r.parent.parentId&&flow.asset?.id===r.id&&flow.asset.state==='accepted')
   return async(api,key)=>{const x=await api.call('messageSend',{contextId,id:r.parent.parentId,idempotencyKey:key,body:{assetIds:[r.id],...(r.body?{body:r.body}:{})}})
    if(!x.mine||x.kind!=='media'||x.body!==r.body||(x.attachmentLinkIds!==undefined&&x.attachmentLinkIds.length!==1))unknownResponse()
    return done({messages:undefined},'پیام و پیوست نمونه هم‌زمان در سرور ثبت شد. تاریخچه را تازه کنید.')}
  }
  case 'providerRevokeReviewed':{
   permit(c.role==='M'||therapist(c));const r=need(d.adminReview);if(r.kind!=='providerRevoke')throw new ApiError('invalid_input')
   const p=checked(d.adminProviders,r.id);permit(p.revision===r.revision&&!p.revokedAt&&r.impact.canApply&&r.impact.affectedCount===0&&r.siteId===siteId(d)&&r.serviceId===d.adminService?.id)
   return async(api,key)=>{const x=await api.call('providerRevoke',{contextId,id:r.id,revision:r.revision,idempotencyKey:key,body:{}})
    if(x.id!==p.id||x.revision===p.revision||!x.revokedAt||x.siteId!==p.siteId||x.serviceId!==p.serviceId||x.practitionerId!==p.practitionerId||x.membershipId!==p.membershipId)unknownResponse()
    return done({adminProviders:undefined,providerCandidates:undefined,providers:undefined,agenda:undefined},'انتساب درمانگر لغو شد؛ انتساب‌ها را تازه دریافت کنید.')}
  }
  case 'seriesCancelReviewed':{
   permit(staff(c));const r=need(d.adminReview);if(r.kind!=='seriesCancel')throw new ApiError('invalid_input')
   const a=checked(d.agenda,r.id);permit(a.revision===r.revision&&a.seriesId===r.seriesId&&a.seriesRevision===r.body.seriesRevision&&['scheduled','confirmed'].includes(a.state))
   return async(api,key)=>{const x=await api.call('scheduleCancel',{contextId,id:r.id,revision:r.revision,idempotencyKey:key,body:r.body})
    if(!x.items.length||x.items.some(y=>y.seriesId!==r.seriesId||y.recordId!==a.recordId||y.site.id!==a.site.id||y.state!=='canceled'||!y.seriesRevision||y.seriesRevision===a.seriesRevision)||new Set(x.items.map(y=>y.id)).size!==x.items.length)unknownResponse()
    return done({agenda:undefined,requests:undefined},'لغو نوبت‌های سری در سرور ثبت شد؛ تقویم را دوباره دریافت کنید.')}
  }
  case 'noteShareReviewed':case 'shareRevokeReviewed':{
   permit(therapist(c));const r=need(d.adminReview);if(r.kind!=='noteShare'&&r.kind!=='shareRevoke')throw new ApiError('invalid_input');permit(i.kind===r.kind+'Reviewed')
   const options=need(d.shareOptions),n=clinicalNote(d,r.noteId);permit(options.noteId===n.id)
   if(r.kind==='noteShare'){permit(n.revision===r.revision&&n.version===r.body.version&&options.recipients.some(x=>(x.kind==='team'?r.body.teamAssignmentId:r.body.patientGrantId)===x.id))}
   else checked(options.shares,r.id)
   return async(api,key)=>{const x=r.kind==='noteShare'?await api.call('noteShare',{contextId,id:r.noteId,idempotencyKey:key,body:r.body}):await api.call('shareRevoke',{contextId,id:r.id,idempotencyKey:key,body:r.body})
    if(!x.ok||(r.kind==='shareRevoke'&&x.shareId!==r.id))unknownResponse()
    return done({notes:undefined},r.kind==='noteShare'?'فقط گزیده مرورشده با گیرنده انتخاب‌شده اشتراک‌گذاری شد.':'دسترسی به گزیده لغو شد.')}
  }
  case 'exceptionCreateReviewed':case 'exceptionUpdateReviewed':case 'exceptionRevokeReviewed':{
   permit(staff(c));const r=need(d.adminReview);if(r.kind!=='exceptionCreate'&&r.kind!=='exceptionUpdate'&&r.kind!=='exceptionRevoke')throw new ApiError('invalid_input')
   permit(i.kind===r.kind+'Reviewed'&&siteId(d)===r.siteId)
   if(r.kind!=='exceptionCreate'){const x=checked(d.exceptions,need(r.id));permit(x.revision===r.revision&&!x.revokedAt&&x.siteId===r.siteId&&x.practitionerId===r.practitionerId)}
   return async(api,key)=>{
    const x=r.kind==='exceptionCreate'?await api.call('scheduleException',{contextId,id:r.siteId,idempotencyKey:key,body:{...r.body,practitionerId:r.practitionerId}}):r.kind==='exceptionUpdate'?await api.call('scheduleExceptionUpdate',{contextId,id:need(r.id),revision:need(r.revision),idempotencyKey:key,body:r.body}):await api.call('scheduleExceptionRevoke',{contextId,id:need(r.id),revision:need(r.revision),idempotencyKey:key,body:{}})
    if(x.siteId!==r.siteId||x.practitionerId!==r.practitionerId||x.kind!==r.body.kind||!sameWindow(x,r.body)||(r.id&&x.id!==r.id)||(r.revision&&x.revision===r.revision)||!!x.revokedAt!==(r.kind==='exceptionRevoke'))unknownResponse()
    return done({exceptions:undefined,agenda:undefined,requests:undefined,shifts:undefined},'تغییر استثنای تقویم ثبت شد؛ فهرست را تازه کنید.')
   }
  }
  case 'blockCreateReviewed':case 'blockUpdateReviewed':case 'blockRevokeReviewed':{
   permit(therapist(c));const r=need(d.adminReview);if(r.kind!=='blockCreate'&&r.kind!=='blockUpdate'&&r.kind!=='blockRevoke')throw new ApiError('invalid_input')
   permit(i.kind===r.kind+'Reviewed');if(r.kind!=='blockCreate'){const x=checked(d.blocks,need(r.id));permit(!x.revokedAt&&x.revision===r.revision)}
   return async(api,key)=>{
    const x=r.kind==='blockCreate'?await api.call('scheduleBlock',{contextId,idempotencyKey:key,body:r.body}):r.kind==='blockUpdate'?await api.call('scheduleBlockUpdate',{contextId,id:need(r.id),revision:need(r.revision),idempotencyKey:key,body:r.body}):await api.call('scheduleBlockRevoke',{contextId,id:need(r.id),revision:need(r.revision),idempotencyKey:key,body:{}})
    if(!sameWindow(x,r.body)||(r.id&&x.id!==r.id)||(r.revision&&x.revision===r.revision)||!!x.revokedAt!==(r.kind==='blockRevoke'))unknownResponse()
    return done({blocks:undefined,agenda:undefined,requests:undefined},'تغییر مسدودی شخصی ثبت شد؛ فهرست را تازه کنید.')
   }
  }
  case 'inviteMemberReviewed':{
   permit(c.role==='M');const r=need(d.adminReview);if(r.kind!=='inviteMember')throw new ApiError('invalid_input')
   permit(c.workspaceId===r.workspaceId&&r.body.siteIds.every(id=>d.sites?.some(s=>s.id===id)&&(!c.siteId||c.siteId===id)))
   return async(api,key)=>{const inv=await api.call('inviteMembership',{contextId,id:r.workspaceId,idempotencyKey:key,body:r.body});if(inv.state!=='pending')unknownResponse();return done({lastInvite:inv},'دعوت آزمایشی ثبت شد؛ عضویت هنوز فعال نیست.')}
  }
  case 'revokeMemberReviewed':{
   permit(c.role==='M'&&!c.siteId);const r=need(d.adminReview);if(r.kind!=='revokeMember')throw new ApiError('invalid_input')
   const m=checked(d.memberships,r.id);permit(m.workspaceId===c.workspaceId&&m.revision===r.revision&&m.status==='active')
   return async(api,key)=>{const x=await api.call('revokeMembership',{contextId,id:r.id,revision:r.revision,idempotencyKey:key,body:r.body});if(x.id!==r.id||x.revision===r.revision)unknownResponse();return done({memberships:undefined,providers:undefined,shifts:undefined,exceptions:undefined,agenda:undefined,requests:undefined},'عضویت و دسترسی‌های آن لغو شد؛ فهرست را تازه کنید.')}
  }
  case 'revokeInviteReviewed':{
   permit(c.role==='M');const r=need(d.adminReview);if(r.kind!=='revokeInvite')throw new ApiError('invalid_input')
   permit(d.lastInvite?.id===r.id&&d.lastInvite.state==='pending')
   return async(api,key)=>{const x=await api.call('revokeInvitation',{contextId,id:r.id,idempotencyKey:key,body:r.body});if(x.id!==r.id)unknownResponse();return done({lastInvite:undefined},'دعوت آزمایشی لغو شد.')}
  }
  case 'assetCreateReviewed':case 'assetLinkReviewed':case 'assetRevokeReviewed':{
   const r=need(d.adminReview);if(r.kind!=='assetCreate'&&r.kind!=='assetLink'&&r.kind!=='assetRevoke')throw new ApiError('invalid_input')
   permit(i.kind===r.kind+'Reviewed');const flow=need(d.attachments);permit(flow.parent.parentId===r.parent.parentId&&flow.parent.parentKind===r.parent.parentKind);attachmentParent(c,d,r.parent,true,r.kind==='assetRevoke')
   if(r.kind==='assetCreate')permit(!flow.asset)
   if(r.kind==='assetLink')permit(flow.parent.parentKind!=='conversation'&&flow.asset?.id===r.id&&flow.asset.state==='accepted')
   if(r.kind==='assetRevoke')permit(checked(flow.links,r.id).assetId===r.assetId)
   return async(api,key)=>{
    if(r.kind==='assetCreate'){
     const x=await api.call('attachmentCreate',{contextId,idempotencyKey:key,body:{...r.parent,expectedBytes:fixtureBytes().length,mime:'text/plain'}})
     if(x.state!=='pending'||x.uploadPath!=='/v1/attachments/'+x.assetId+'/content')unknownResponse()
     return done({attachments:{...flow,asset:{id:x.assetId,state:x.state,expiresAt:x.expiresAt}}},'درخواست فایل نمونه ثبت شد؛ هنوز محتوایی ارسال نشده است.')
    }
    if(r.kind==='assetLink'){
     const x=await api.call('attachmentLink',{contextId,id:r.id,idempotencyKey:key,body:r.parent});if(x.assetId!==r.id||x.state!=='accepted')unknownResponse()
     return done({attachments:{parent:r.parent,links:[...flow.links,x]}},'پیوند فایل نمونه ثبت شد.')
    }
    const x=await api.call('attachmentRevoke',{contextId,id:r.id,idempotencyKey:key,body:{reason:r.reason}});if(!x.ok)unknownResponse()
    return done({attachments:{parent:r.parent,links:flow.links.filter(x=>x.id!==r.id)}},'دسترسی به پیوند نمونه لغو شد.')
   }
  }
  case 'shiftCreateReviewed':case 'shiftUpdateReviewed':{
   permit(staff(c));const r=need(d.adminReview)
   if(r.kind!=='shiftCreate'&&r.kind!=='shiftUpdate')throw new ApiError('invalid_input')
   permit(r.siteId===siteId(d)&&(i.kind==='shiftCreateReviewed')===(r.kind==='shiftCreate'))
   if(r.kind==='shiftUpdate')permit(r.impact.canApply&&r.impact.affectedCount===0&&checked(d.shifts,r.id).revision===r.revision)
   return async(api,key)=>{
    const x=r.kind==='shiftCreate'?await api.call('scheduleShiftCreate',{contextId,id:r.siteId,idempotencyKey:key,body:r.body}):await api.call('scheduleShiftUpdate',{contextId,id:r.id,revision:r.revision,idempotencyKey:key,body:r.body})
    if(x.siteId!==r.siteId||x.practitionerId!==r.body.practitionerId||(r.kind==='shiftUpdate'&&x.id!==r.id)||x.weekday!==r.body.weekday||x.localStart!==r.body.localStart||x.localEnd!==r.body.localEnd||x.effectiveFrom!==r.body.effectiveFrom||x.effectiveTo!==r.body.effectiveTo)throw new ApiError('invalid_response',undefined,undefined,undefined,undefined,true)
    return done({shifts:undefined,agenda:undefined,requests:undefined},'شیفت در سرور ذخیره شد؛ شیفت‌ها را دوباره دریافت کنید.')
   }
  }
  case 'permissionReviewed':{
   permit(c.role==='M'&&!c.siteId);const r=need(d.adminReview);if(r.kind!=='permissions')throw new ApiError('invalid_input')
   const member=checked(d.memberships,r.id);const current=need(d.memberAuthority);permit(current.id===member.id&&current.revision===r.revision&&r.body.siteIds.length===1&&current.siteId===r.body.siteIds[0]);permit(member.revision===r.revision&&member.status==='active'&&member.workspaceId===c.workspaceId&&r.body.siteIds.every(id=>member.siteIds.includes(id)&&d.sites?.some(s=>s.id===id)))
   return async(api,key)=>{
    const result=await api.call('permissions',{contextId,id:r.id,revision:r.revision,idempotencyKey:key,body:r.body})
    if(result.id!==r.id||result.workspaceId!==c.workspaceId||result.status!=='active'||result.revision===r.revision||result.siteIds.length!==r.body.siteIds.length||!r.body.siteIds.every(id=>result.siteIds.includes(id)))throw new ApiError('invalid_response',undefined,undefined,undefined,undefined,true)
    return done({memberships:undefined},'درخواست تغییر دسترسی در سرور ثبت شد؛ فهرست را تازه کنید.')
   }
  }
  case 'draftEditReviewed':case 'planRenewReviewed':{
   permit(therapist(c));const r=need(d.adminReview)
   if(r.kind!=='draftEdit'&&r.kind!=='planRenew')throw new ApiError('invalid_input')
   permit((i.kind==='draftEditReviewed')===(r.kind==='draftEdit'))
   if(r.kind==='draftEdit'){const draft=need(d.draft);permit(draft.id===r.id&&draft.revision===r.revision&&draft.caseId===caseId(d))}
   else {const plan=need(d.plan);permit(plan.id===r.id&&plan.planRevision===r.revision);checked(d.plans,r.id)}
   return async(api,key)=>{
    const opt={contextId,id:r.id,revision:r.revision,idempotencyKey:key,body:r.body}
    if(r.kind==='draftEdit'){
      const draft=await api.call('planPatch',opt)
      if(draft.id!==r.id||draft.caseId!==caseId(d)||draft.revision===r.revision||!matchesPlan(r.body,draft))throw new ApiError('invalid_response',undefined,undefined,undefined,undefined,true)
      return done({draft,drafts:undefined},'تغییر پیش‌نویس ذخیره شد؛ هنوز منتشر نشده است.')
    }
    const plan=await api.call('planRenew',opt)
    if(plan.id!==r.id||plan.planRevision===r.revision||!matchesPlan(r.body,plan))throw new ApiError('invalid_response',undefined,undefined,undefined,undefined,true)
    return done({plan:undefined,plans:undefined,drafts:undefined,draft:undefined,occurrences:undefined,progress:undefined},'تمدید در سرور منتشر شد؛ فهرست برنامه‌ها را تازه کنید.')
   }
  }
  case 'bookReviewed':{
   permit(staff(c));const b=need(d.booking),p=need(b.preview),slot=need(b.review);permit(b.step==='review')
   const checkedSlot=slotFrom(need(p.windows.find(w=>w.startsAt===slot.startsAt)),p)
   permit(JSON.stringify(slot)===JSON.stringify(checkedSlot))
   const series=b.series?checkedSeries(p,checkedSlot,b.series.recurrence):[checkedSlot]
   if(b.series)permit(JSON.stringify(series)===JSON.stringify(b.series.slots))
   const body={siteId:p.site.id,recordId:p.recordId,serviceId:p.serviceId,practitionerId:p.practitionerId,slot:checkedSlot,...(b.series?{recurrence:b.series.recurrence}:{})}
   return async(api,key)=>{
    const result=await api.call('scheduleBook',{contextId,idempotencyKey:key,body})
    const a=result.items[0]
    if(result.items.length!==series.length||!a||new Set(result.items.map(y=>y.id)).size!==series.length||result.items.some((y,j)=>Date.parse(y.endsAt)-Date.parse(y.startsAt)!==p.duration*60000||y.recordId!==p.recordId||y.site.id!==p.site.id||y.service.id!==p.serviceId||y.practitioner.id!==p.practitionerId||Date.parse(y.startsAt)!==Date.parse(series[j].startsAt)||y.state!=='scheduled'||(series.length>1&&(!a.seriesId||y.seriesId!==a.seriesId||!a.seriesRevision||y.seriesRevision!==a.seriesRevision))))unknownResponse()
    return done({booking:{step:'success',sites:b.sites,result:a,results:result.items},agenda:undefined,requests:undefined},series.length===1?'نوبت جدید در سرور ثبت شد.':'همه نوبت‌های سری در سرور ثبت شدند.')
   }
  }
  case 'cashRefundReviewed':case 'cashCorrectionReviewed':{
   permit(finance(c));const review=need(d.movementReview),v=need(d.checkout),source=checked(d.cashReceipts,review.source.id)
   permit(source.movementKind==='payment'&&source.chargeId===v.charge.id&&source.chargeRevision===v.charge.revision&&source.currencyCode===v.charge.currencyCode&&JSON.stringify(source)===JSON.stringify(review.source))
   permit((i.kind==='cashRefundReviewed')===(review.mode==='refund'))
   const {amountMinor,reason}=movementReviewAmount(review.amountMinor,review.reason,movementCap(source,review.mode))
   const deltaMinor=review.mode==='increase'?amountMinor:'-'+amountMinor
   const base={contextId,id:source.chargeId,revision:source.chargeRevision}
   return async(api,key)=>{
    const common={...base,idempotencyKey:key},opts={method:source.method,businessDate:source.businessDate,reason}
    const receipt=review.mode==='refund'
     ?await api.call('finRefund',{...common,body:{...opts,amount:{amountMinor,currencyCode:source.currencyCode},allocations:[{originalMovementId:source.movementId,amountMinor}]}})
     :await api.call('finCorrection',{...common,body:{...opts,deltaMinor,currencyCode:source.currencyCode,originalMovementId:source.movementId}})
    if(receipt.id===source.id||receipt.movementId===source.movementId||receipt.chargeId!==source.chargeId||receipt.currencyCode!==source.currencyCode||receipt.method!==source.method||receipt.signedAmountMinor!==deltaMinor)throw new ApiError('invalid_response',undefined,undefined,undefined,undefined,true)
    return done({checkout:undefined,lastCashReceipt:receipt,cashReceipts:undefined,checkoutReceipts:undefined,cashDays:undefined,checkoutList:undefined,checkoutSummary:undefined},review.mode==='refund'?'بازپرداخت حضوری آزمایشی ثبت شد.':'اصلاح رسید حضوری آزمایشی ثبت شد.')
   }
  }
  case 'cashCloseReviewed':{
   permit(finance(c));const r=need(d.cashReview),day=checked(d.cashDays,r.day.id)
   permit(day.state==='open'&&day.revision===r.day.revision)
   const body={actualCashMinor:r.actualCashMinor,actualCardMinor:r.actualCardMinor,...(r.reason?{reason:r.reason}:{})}
   return async(api,key)=>{
    const closed=await api.call('finCashClose',{contextId,id:day.id,revision:day.revision,idempotencyKey:key,body})
    if(closed.id!==day.id||closed.state!=='closed'||closed.actualCashMinor!==r.actualCashMinor||closed.actualCardMinor!==r.actualCardMinor)throw new ApiError('invalid_response',undefined,undefined,undefined,undefined,true)
    return done({cashDays:d.cashDays?.map(x=>x.id===closed.id?closed:x)},'صندوق آزمایشی بسته شد.')
   }
  }
  case 'newRequestLocal':{
   permit(patient(c));const option=checked(d.bookingOptions,i.optionId)
   return prepareDomain(c,d,{kind:'newRequest',optionId:i.optionId,window:localWindow(i.day,i.from,i.to,option.site.timezone)})
  }
  case 'changeRequestLocal':{
   permit(patient(c));const ap=checked(d.agenda,i.id)
   return prepareDomain(c,d,{kind:'changeRequest',id:i.id,change:'reschedule',window:localWindow(i.day,i.from,i.to,ap.site.timezone)})
  }
  case 'createRecord':{permit(staff(c));const id=siteId(d),body={displayName:i.name,...identityFields(i)};return async(api,key)=>({...cleanRecord(d,await api.call('createRecord',{contextId,id,idempotencyKey:key,body})),records:undefined,receipt:'پرونده از سرور ایجاد شد.'})}
  case 'updateRecord':{permit(staff(c));const r=need(d.record);permit(r.state==='active');const body={...(i.name?.trim()?{displayName:i.name}:{}),...identityFields(i)};permit(Object.keys(body).length>0);return async(api,key)=>({...cleanRecord(d,await api.call('updateRecord',{contextId,id:r.id,revision:r.revision,idempotencyKey:key,body})),records:undefined,receipt:'پرونده به‌روزرسانی شد.'})}
  case 'createCase':{permit(therapist(c));permit(need(d.record).state==='active');const id=recordId(c,d),body={category:i.category};return async(api,key)=>{const result=await api.call('createCase',{contextId,id,idempotencyKey:key,body});return done({cases:undefined,careCase:result.state==='active'?result:undefined,goals:undefined,drafts:undefined,draft:undefined,notes:undefined},'پرونده درمانی: '+result.state+' — '+result.id)}}
  case 'book':case 'reschedule':case 'approveSlot':{
    permit(staff(c));const p=need(d.preview),purpose=i.kind==='approveSlot'?'approve':i.kind;permit(p.purpose===purpose)
    const slot=slotFrom(need(p.windows.find(w=>w.startsAt===i.startsAt)),p)
    return async(api,key)=>{
      if(i.kind==='book')await api.call('scheduleBook',{contextId,idempotencyKey:key,body:{siteId:p.site.id,recordId:p.recordId,serviceId:p.serviceId,practitionerId:p.practitionerId,slot}})
      else if(i.kind==='reschedule')await api.call('scheduleReschedule',{contextId,id:need(p.targetId),revision:need(p.targetRevision),idempotencyKey:key,body:{slot,scope:'one'}})
      else {const r=checked(d.requests,need(p.targetId));permit(r.recordState!=='archived');await api.call('decideBooking',{contextId,id:r.id,revision:r.revision,idempotencyKey:key,body:{decision:'approve',slot,...(r.kind==='new'?{practitionerId:p.practitionerId}:{})}})}
      return done({agenda:undefined,requests:undefined},'تغییر نوبت توسط سرور تأیید شد؛ تقویم را دوباره دریافت کنید.')
    }
  }
  case 'confirm':case 'cancel':case 'arrival':case 'clinicalStart':case 'clinicalComplete':{
    permit(i.kind==='clinicalStart'||i.kind==='clinicalComplete'?therapist(c):staff(c))
    const a=checked(d.agenda,i.id),base={contextId,id:a.id,revision:a.revision}
    const cid=i.kind==='clinicalStart'?need(d.careCase):undefined
    if(cid)permit(cid.recordId===a.recordId&&cid.state==='active')
    return async(api,key)=>{
      const opt={...base,idempotencyKey:key}
      if(i.kind==='confirm')await api.call('scheduleConfirm',{...opt,body:{}})
      else if(i.kind==='cancel')await api.call('scheduleCancel',{...opt,body:{scope:'one',reason:'other'}})
      else if(i.kind==='arrival')await api.call('scheduleArrival',{...opt,body:{}})
      else if(i.kind==='clinicalComplete')await api.call('scheduleClinicalComplete',{...opt,body:{}})
      else await api.call('scheduleClinicalStart',{...opt,body:{caseId:need(cid).id}})
      return done({agenda:undefined,requests:undefined},'وضعیت نوبت در سرور تغییر کرد؛ تقویم را دوباره دریافت کنید.')
    }
  }
  case 'newRequest':{permit(patient(c));const option=checked(d.bookingOptions,i.optionId),body={kind:'new' as const,siteId:option.site.id,recordId:need(c.recordId),serviceId:option.service.id,reason:'patient_request' as const,desiredWindows:[{...i.window}]};return async(api,key)=>{await api.call('requestBooking',{contextId,idempotencyKey:key,body});return done({requests:undefined},'درخواست ارسال شد؛ نوبت قطعی نیست.')}}
  case 'changeRequest':{permit(patient(c));const a=checked(d.agenda,i.id);permit(a.recordId===c.recordId);const body={kind:i.change,siteId:a.site.id,recordId:a.recordId,appointmentId:a.id,baseRevision:a.revision,reason:'patient_request' as const,...(i.change==='reschedule'?{desiredWindows:[{...need(i.window)}]}:{})};return async(api,key)=>{await api.call('requestBooking',{contextId,idempotencyKey:key,body});return done({requests:undefined},'درخواست ارسال شد؛ اصل نوبت تا تصمیم سرور ثابت است.')}}
  case 'withdraw':case 'reject':case 'approveCancel':{
    permit(i.kind==='withdraw'?patient(c):staff(c));const r=checked(d.requests,i.id);permit(r.state==='pending'&&!r.isDue)
    if(i.kind==='approveCancel')permit(r.kind==='cancel'&&r.recordState!=='archived')
    return async(api,key)=>{const opt={contextId,id:r.id,revision:r.revision,idempotencyKey:key};if(i.kind==='withdraw')await api.call('withdrawBooking',{...opt,body:{}});else await api.call('decideBooking',{...opt,body:i.kind==='reject'?{decision:'reject',reason:'other'}:{decision:'approve'}});return done({requests:undefined,agenda:undefined},'تصمیم درخواست در سرور ثبت شد.')}
  }
  case 'exercise':{permit(therapist(c));const body={title:i.title,instructions:i.instructions,category:i.category,dose:{repetitions:i.repetitions}};return async(api,key)=>{await api.call('exerciseCreate',{contextId,idempotencyKey:key,body});return done({exercises:undefined},'تمرین ایجاد شد؛ بانک تمرین را تازه کنید.')}}
  case 'goal':{permit(therapist(c));const id=caseId(d),body={title:i.title,target:i.target};return async(api,key)=>{await api.call('goalCreate',{contextId,id,idempotencyKey:key,body});return done({goals:undefined},'هدف ثبت شد.')}}
  case 'goalChange':{permit(therapist(c));const goal=checked(d.goals,i.id),body={state:i.state};return async(api,key)=>{await api.call('goalChange',{contextId,id:goal.id,revision:goal.revision,idempotencyKey:key,body});return done({goals:undefined},'وضعیت هدف ثبت شد.')}}
  case 'draftCreate':case 'draftPatch':{
    permit(therapist(c));const cc=need(d.careCase),exercise=need(d.exercises?.find(e=>e.versionId===i.exerciseVersionId))
    const prior=i.kind==='draftPatch'?need(d.draft):undefined;if(prior)permit(prior.caseId===cc.id)
    const body={title:prior?.title??i.title,effectiveFrom:prior?.effectiveFrom??i.effectiveFrom,effectiveTo:prior?.effectiveTo??i.effectiveTo,timezone:prior?.timezone??need(d.site).timezone,items:[...(prior?.items??[]).map(old=>({exerciseVersionId:old.exerciseVersionId,weekdays:old.weekdays,dose:old.dose,...(old.instructions?{instructions:old.instructions}:{})})),{exerciseVersionId:exercise.versionId,weekdays:[...i.weekdays],dose:{repetitions:i.repetitions}}]}
    return async(api,key)=>{const draft=prior?await api.call('planPatch',{contextId,id:prior.id,revision:prior.revision,idempotencyKey:key,body}):await api.call('planCreate',{contextId,id:cc.id,idempotencyKey:key,body});return done({draft,drafts:undefined},'پیش‌نویس ذخیره شد؛ منتشر نشده است.')}
  }
  case 'publish':case 'discard':{permit(therapist(c));const draft=need(d.draft);return async(api,key)=>{const opt={contextId,id:draft.id,revision:draft.revision,idempotencyKey:key};if(i.kind==='publish')await api.call('planPublish',{...opt,body:{effectiveFrom:i.effectiveFrom}});else await api.call('planDiscard',{...opt,body:{}});return done({draft:undefined,drafts:undefined,plans:undefined,plan:undefined,occurrences:undefined,progress:undefined},i.kind==='publish'?'برنامه از سرور منتشر شد.':'پیش‌نویس حذف شد.')}}
  case 'endPlan':{permit(therapist(c));const plan=need(d.plan);const body={effectiveFrom:i.effectiveFrom,reason:i.reason};return async(api,key)=>{await api.call('planEnd',{contextId,id:plan.id,revision:plan.planRevision,idempotencyKey:key,body});return done({plan:undefined,plans:undefined,occurrences:undefined,progress:undefined},'پایان برنامه در سرور ثبت شد؛ برنامه‌ها را دوباره دریافت کنید.')}}
  case 'chargeAdjust':{permit(finance(c));const charge=need(d.checkout).charge;const body={deltaMinor:i.deltaMinor,reason:i.reason,policyRef:'synthetic-fin-v1'};return async(api,key)=>{await api.call('finAdjust',{contextId,id:charge.id,revision:charge.revision,idempotencyKey:key,body});return done({checkout:undefined,checkoutList:undefined,checkoutSummary:undefined},'تعدیل آزمایشی هزینه ثبت شد؛ مانده را دوباره دریافت کنید.')}}
  case 'report':case 'amend':{permit(patient(c)||therapist(c));const o=checked(d.occurrences,i.id);permit(o.eligible&&(i.kind==='report'?!o.outcome:!!o.outcome));const body={result:i.result,...(i.feedback?{feedback:i.feedback}:{})};return async(api,key)=>{const opt={contextId,id:o.id,revision:o.revision,idempotencyKey:key};if(i.kind==='report')await api.call('outcomeReport',{...opt,body});else await api.call('outcomeAmend',{...opt,body:{...body,reason:need(i.reason)}});return done({occurrences:undefined,progress:undefined},'نتیجه تمرین از سرور ثبت شد.')}}
  case 'note':{permit(therapist(c));const id=caseId(d),body={body:i.body};return async(api,key)=>{await api.call('noteCreate',{contextId,id,idempotencyKey:key,body});return done({notes:undefined},'یادداشت خصوصی ثبت شد.')}}
  case 'conversationCreate':{permit(communications(c));const id=need(d.talkCaseId),peer=checked(d.peers,i.peerId);return async(api,key)=>{const conversation=await api.call('conversationCreate',{contextId,id,idempotencyKey:key,body:{peerContextId:peer.id}});return done({conversation,conversations:undefined,messages:undefined},'گفت‌وگوی مجاز ایجاد شد.')}}
  case 'messageSend':{permit(communications(c));const id=need(d.conversation).id,body={body:i.body};return async(api,key)=>{await api.call('messageSend',{contextId,id,idempotencyKey:key,body});return done({messages:undefined},'پیام آزمایشی در سرور ثبت شد.')}}
  case 'messageRead':{permit(communications(c));const m=checked(d.messages,i.id);permit(!m.mine);return async(api,key)=>{await api.call('messageRead',{contextId,id:m.id,idempotencyKey:key,body:{}});return done({messages:undefined},'خواندن پیام ثبت شد.')}}
  case 'notificationRead':{permit(patient(c)||staff(c));const n=checked(d.notifications,i.id);return async(api,key)=>{await api.call('notificationRead',{contextId,id:n.id,idempotencyKey:key,body:{}});return done({notifications:undefined},'اعلان خوانده شد.')}}
  case 'preference':{permit(patient(c)||staff(c));const p=need(d.preferences?.find(p=>p.eventType===i.eventType&&p.channel===i.channel));const body={eventType:p.eventType,channel:p.channel,enabled:i.enabled};return async(api,key)=>{await api.call('notificationPreference',{contextId,revision:p.revision,idempotencyKey:key,body});return done({preferences:undefined},'تنظیم اعلان ثبت شد؛ ارسال واقعی فعال نیست.')}}
  case 'reminderCreate':{permit(patient(c)||staff(c));const p=need(d.reminderPreview);permit(p.canSchedule);const body={...p.body};return async(api,key)=>{await api.call('reminderCreate',{contextId,idempotencyKey:key,body});return done({reminders:undefined,reminderPreview:undefined},'یادآور آزمایشی ثبت شد.')}}
  case 'reminderCancel':{permit(patient(c)||staff(c));const r=checked(d.reminders,i.id);return async(api,key)=>{await api.call('reminderUpdate',{contextId,id:r.id,revision:r.revision,idempotencyKey:key,body:{cancel:true}});return done({reminders:undefined,reminderPreview:undefined},'لغو یادآور ثبت شد.')}}
  case 'followupCreate':{permit(therapist(c));const id=need(d.talkCaseId),m=checked(d.messages,i.id),body={sourceKind:'message' as const,sourceId:m.id,dueAt:i.dueAt};return async(api,key)=>{await api.call('followupCreate',{contextId,id,idempotencyKey:key,body});return done({followups:undefined},'پیگیری پیام آزمایشی ثبت شد.')}}
  case 'followupUpdate':{permit(therapist(c));const r=checked(d.followups,i.id);return async(api,key)=>{await api.call('followupUpdate',{contextId,id:r.id,revision:r.revision,idempotencyKey:key,body:{state:i.state}});return done({followups:undefined},'وضعیت پیگیری تغییر کرد.')}}
  case 'termsSet':{permit(finance(c));const service=need(d.service),id=siteId(d),body={serviceId:service.id,mode:i.mode,...(i.depositMinor?{depositMinor:i.depositMinor}:{})};return async(api,key)=>{await api.call('checkoutTermsSet',{contextId,id,idempotencyKey:key,body});return done({checkoutTerms:undefined},'شرط پرداخت فقط برای نوبت‌های جدید ثبت شد.')}}
  case 'priceCreate':{permit(finance(c));const service=need(d.service),id=siteId(d);permit(service.durationsMinutes.includes(i.duration));const body={serviceId:service.id,durationMinutes:i.duration,price:{amountMinor:i.amountMinor,currencyCode:'IRR'},effectiveFrom:new Date().toISOString(),policyRef:'synthetic-fin-v1'};return async(api,key)=>{await api.call('finPriceCreate',{contextId,id,idempotencyKey:key,body});return done({},'تعرفه آزمایشی جدید منتشر شد.')}}
  case 'onlineIntent':{permit(c.role==='P');const v=need(d.checkout);permit(v.onlineEnabled);const id=v.charge.appointmentId,revision=v.charge.revision,body={...(i.amountMinor?{amountMinor:i.amountMinor}:{})};return async(api,key)=>{const checkoutIntent=await api.call('checkoutIntent',{contextId,id,revision,idempotencyKey:key,body});return done({checkoutIntent},'درخواست پرداخت آزمایشی ایجاد شد؛ هنوز پرداخت نشده است.')}}
  case 'onlineSimulate':{permit(c.role==='P');const intent=need(d.checkoutIntent);permit(intent.state==='pending');return async(api,key)=>{const checkoutIntent=await api.call('checkoutSimulate',{contextId,id:intent.id,idempotencyKey:key,body:{success:i.success}});return done({checkout:undefined,checkoutIntent,checkoutReceipts:undefined},checkoutIntent.state==='succeeded'?'پرداخت صرفاً آزمایشی ثبت شد؛ مانده را دوباره از سرور دریافت کنید.':'پرداخت آزمایشی ناموفق بود.')}}
  case 'onlineRefund':{permit(finance(c));const receipt=checked(d.checkoutReceipts,i.id),v=need(d.checkout);permit(receipt.kind==='payment'&&receipt.chargeId===v.charge.id);const body={amountMinor:i.amountMinor,reason:i.reason};return async(api,key)=>{await api.call('checkoutRefund',{contextId,id:receipt.id,revision:v.charge.revision,idempotencyKey:key,body});return done({checkout:undefined,checkoutReceipts:undefined,checkoutList:undefined,checkoutSummary:undefined},'بازپرداخت صرفاً آزمایشی ثبت شد.')}}
  case 'cashReceive':{permit(finance(c));const v=need(d.checkout),body={amount:{amountMinor:i.amountMinor,currencyCode:v.charge.currencyCode},method:i.method,businessDate:i.businessDate};return async(api,key)=>{const receipt=await api.call('finPayment',{contextId,id:v.charge.id,revision:v.charge.revision,idempotencyKey:key,body});if(receipt.chargeId!==v.charge.id)throw new ApiError('invalid_response',undefined,undefined,undefined,undefined,true);return done({checkout:undefined,lastCashReceipt:receipt,cashReceipts:undefined,cashDays:undefined,checkoutList:undefined,checkoutSummary:undefined},'دریافت حضوری آزمایشی ثبت شد.')}}
  case 'cashClose':{permit(finance(c));const day=checked(d.cashDays,i.id),body={actualCashMinor:i.actualCashMinor,actualCardMinor:i.actualCardMinor,...(i.reason?{reason:i.reason}:{})};return async(api,key)=>{await api.call('finCashClose',{contextId,id:day.id,revision:day.revision,idempotencyKey:key,body});return done({cashDays:undefined},'صندوق آزمایشی بسته شد.')}}
  case 'reviseNote':{permit(therapist(c));const note=d.notes?.find(n=>n.kind==='clinical'&&n.id===i.id);if(!note||note.kind!=='clinical')throw new ApiError('invalid_input');const body={body:i.body,reason:i.reason};return async(api,key)=>{await api.call('noteRevise',{contextId,id:note.id,revision:note.revision,idempotencyKey:key,body});return done({notes:undefined},'نسخه جدید یادداشت ثبت شد.')}}
 }
}
