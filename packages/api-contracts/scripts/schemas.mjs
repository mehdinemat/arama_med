// Wire schemas for the executable synthetic server. Explicit property allowlists;
// not database rows. B05 remains the historical design contract.
export const string = {type:'string'}
export const uuid = {type:'string',format:'uuid',pattern:'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'}
export const integer = {type:'integer'}
export const bool = {type:'boolean'}
export const date = {type:'string',format:'date',pattern:'^\\d{4}-\\d{2}-\\d{2}$'}
export const timestamp = {type:'string',format:'date-time'}
export const revision = {type:'string',pattern:'^[1-9][0-9]{0,18}$'}
const pattern = pattern => ({type:'string',pattern})
const range = (minimum,maximum) => ({type:'integer',minimum,maximum})
const text = maxLength => ({type:'string',minLength:1,maxLength,pattern:'\\S'})
export const enumOf = (...values) => ({enum:values,type:typeof values[0]==='number'?'integer':'string'})
export const arr = (items, extra={}) => ({type:'array',items,...extra})
export const obj = (required={},optional={},extra={}) => ({type:'object',properties:{...required,...optional},required:Object.keys(required),additionalProperties:false,...extra})
export const ref = name => ({$ref:'#/components/schemas/'+name})
const nullable = schema => ({anyOf:[schema,{type:'null'}]})
const page = schema => obj({items:arr(schema)},{nextCursor:uuid})
const unique = (item,minItems=1,maxItems=100) => arr(item,{minItems,maxItems,uniqueItems:true})
const duration=enumOf(30,45,60,90), weekday=range(1,7), weekdays=unique(weekday,1,7)
const currencyCode=pattern('^[A-Z]{3}$')
const minor=pattern('^(0|[1-9][0-9]{0,11}|1000000000000)$')
const signedMinor=pattern('^(0|-?(?:[1-9][0-9]{0,11}|1000000000000))$')
const amountString=pattern('^-?(?:0|[1-9][0-9]*)$')
const nonNegativeString=pattern('^(?:0|[1-9][0-9]*)$')
const requestReason=enumOf('patient_request','provider_unavailable','schedule_conflict','other')
const requestState=enumOf('pending','approved','rejected','withdrawn','expired')
const role=enumOf('P','G','T','R','M','F','O')
const modality=enumOf('in_person','online')
const token=pattern('^[A-Za-z0-9_-]{43}$')
const csrf=pattern('^[a-f0-9]{64}$')
const time=pattern('^(?:[01][0-9]|2[0-3]):[0-5][0-9]$')
const dose=obj({}, {repetitions:range(1,1000),sets:range(1,100),durationSeconds:range(1,86400)})
const window=obj({startsAt:timestamp,endsAt:timestamp})
const money=obj({amountMinor:minor,currencyCode})
const parentKind=enumOf('conversation','message','note_revision','exercise_version','prescription_item','record')
const checkoutMode=enumOf('in_person','optional','full','deposit')
export const fields={
 recordState:enumOf('active','archived'),lifecycleReason:enumOf('patient_request','administrative','correction','other'),reviewToken:pattern('^[a-f0-9]{64}$'),
 checkoutMode,
 text:text(200),uuid,date:{...date,description:'Valid calendar date no later than 2100-01-01'},age:range(0,2400),location:enumOf('physical','online'),login:enumOf('login'),otp:pattern('^\\d{6}$'),locale:enumOf('fa','en'),zone:{type:'string',minLength:1,maxLength:100},
 actions:unique({type:'string',minLength:1,maxLength:100},0),kind:enumOf('self','caregiver'),uuids:unique(uuid),staffRole:enumOf('T','R'),onboardingKind:enumOf('clinic','therapist'),decision:enumOf('approve','reject'),boolean:bool,modality,durations:unique({type:'integer',minimum:1}),timestamp:{...timestamp,pattern:'^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d{1,3})?(Z|[+-]\\d{2}:\\d{2})$'},
 membershipRevokeReason:enumOf('relationship_ended','access_withdrawn','security_concern','other'),inviteRevokeReason:enumOf('issuer_cancelled','recipient_error','duplicate','other'),
 time,weekday,duration,recurrenceCount:range(2,12),slot:obj({localDate:date,localTime:time,timezone:{type:'string',minLength:1,maxLength:100},startsAt:timestamp,durationMinutes:duration}),recurrence:obj({kind:enumOf('daily','weekly','biweekly'),count:range(2,12)}),exceptionKind:enumOf('break','leave','override'),cancelScope:enumOf('one','later','all'),cancelReason:requestReason,requestKind:enumOf('new','reschedule','cancel'),requestReason,requestState,revision,windows:arr(window,{maxItems:12}),buffer:range(0,1440),batchLimit:range(1,100),careShort:text(500),careLong:text(10000),dose:{...dose,minProperties:1},weekdays,
 planItems:arr(obj({exerciseVersionId:uuid,weekdays,dose:{...dose,minProperties:1}},{instructions:text(10000)}),{maxItems:100}),
 goalState:enumOf('active','achieved','ended'),outcomeResult:enumOf('independent','assisted','partial','unable','not_done'),versionNumber:range(1,2147483647),attachmentSize:range(1,8192),parentKind,followupKind:enumOf('message','outcome','renewal','reminder'),followupState:enumOf('pending','reviewed','completed','dismissed'),notificationChannel:enumOf('in_app','push','sms'),minor,signedMinor,currencyCode,money,movementMethod:enumOf('cash','card_terminal'),allocations:arr(obj({originalMovementId:uuid,amountMinor:minor}),{minItems:1,maxItems:100})
}
const id=obj({id:uuid}), idRev=obj({id:uuid,revision}), ack=obj({ok:bool})
const idFields={id:uuid,revision}
const timed={startsAt:timestamp,endsAt:timestamp}
const siteFields={...idFields,name:string,timezone:string,locationType:fields.location}
const practitionerFields={...idFields,displayName:string,profession:string,specialties:arr(string)}
const serviceFields={id:uuid,name:string,modality,durationsMinutes:arr(integer)}
const recordFields={...idFields,displayName:string,state:string}
const caseFields={...idFields,recordId:uuid,category:string,state:string}
const exerciseFields={id:uuid,versionId:uuid,title:string,instructions:string,category:string,defaultDose:dose}
const planFields={id:uuid,title:string,effectiveFrom:date,effectiveTo:date,timezone:string}
const requestFields={...idFields,recordId:uuid,siteId:uuid,state:requestState,kind:fields.requestKind,desiredWindows:arr(window),reason:requestReason,expiresAt:timestamp,isDue:bool}
const priceMoney=obj({amountMinor:amountString,currencyCode})
const noteFields={version:integer,authorLabel:string,recordedAt:timestamp}
export const schemas={
 Error:obj({code:string,message:string,correlationId:uuid}),
 Challenge:obj({challengeId:uuid,expiresAt:timestamp}),
 TokenPair:obj({accessExpiresAt:timestamp,accessToken:token,refreshToken:token}),
 WebSession:obj({expiresAt:timestamp,csrfToken:csrf}),Csrf:obj({csrfToken:csrf}),
 Ack:ack,Id:id,IdRevision:idRev,
 Account:obj({...idFields,displayName:string}),
 Context:obj({id:uuid,role,label:string},{workspaceId:uuid,siteId:uuid,recordId:uuid,recordState:enumOf('archived')}),
 Session:obj({id:uuid,current:bool,expiresAt:timestamp,deviceLabel:string}),
 Workspace:obj({...idFields,name:string,kind:string}),
 Site:obj(siteFields),
 Membership:obj({...idFields,workspaceId:uuid,displayName:string,status:string,siteIds:arr(uuid)}),
 Onboarding:obj({id:uuid,kind:fields.onboardingKind,state:string},{resultId:uuid}),
 OnboardingQueueItem:obj({id:uuid,kind:fields.onboardingKind,name:string,state:string},{evidence:obj({id:uuid,decision:fields.decision,expiresAt:timestamp})}),
 MyOnboardingPage:page(obj({id:uuid,kind:fields.onboardingKind,name:string,state:enumOf('pending','approved','rejected')},{resultId:uuid})),
 MembershipAuthority:obj({id:uuid,siteId:uuid,revision,roles:arr(enumOf('T','R')),effectiveActionIds:arr(string,{maxItems:100}),actions:arr(obj({actionId:string,scope:enumOf('none','site','workspace'),canGrant:bool,canRevoke:bool}),{maxItems:7})}),
 ArchivedHistory:obj({record:ref('Record'),readOnly:{type:'boolean',enum:[true]}},{appointments:obj({total:{...integer,minimum:0},items:arr(obj({id:uuid,startsAt:timestamp,endsAt:timestamp,timezone:string,state:string,serviceName:string}),{maxItems:20})},{nextCursor:uuid}),requests:obj({total:{...integer,minimum:0},items:arr(obj({id:uuid,kind:fields.requestKind,state:fields.requestState,createdAt:timestamp,revision,canWithdraw:bool}),{maxItems:20})},{nextCursor:uuid}),plans:obj({total:{...integer,minimum:0},items:arr(obj({id:uuid,title:string,effectiveFrom:date,effectiveTo:date,state:string}),{maxItems:20})},{nextCursor:uuid}),unsettledCharges:{...integer,minimum:0}}),
 IdentityReview:obj({id:uuid,state:string,invitationId:uuid,createdAt:timestamp}),
 Invite:obj({id:uuid,state:string,expiresAt:timestamp}),
 RecordAccessInvitationPage:page(obj({id:uuid,kind:enumOf('self','caregiver'),state:string,expiresAt:timestamp,actionIds:fields.actions,canRevoke:bool})),
 AccessReviewQueuePage:page(obj({id:uuid,recordId:uuid,invitationId:uuid,kind:enumOf('self','caregiver'),state:enumOf('pending','approved','rejected'),createdAt:timestamp,actionIds:fields.actions,canGrant:bool},{evidence:obj({id:uuid,decision:enumOf('approve','reject'),expiresAt:timestamp}),grant:obj({id:uuid,revision,state:enumOf('active','expired','revoked'),canRevoke:bool})})),

 Practitioner:obj(practitionerFields),
 Service:obj({...serviceFields,active:bool,revision}),
 ServiceSnapshot:obj(serviceFields),
 ProviderCandidatePage:page(obj({id:uuid,practitionerId:uuid,label:string})),
 SeriesRescheduleImpact:obj({advisory:bool,canApply:bool,targetId:uuid,seriesId:uuid,revision,seriesRevision:revision,scope:enumOf('later','all'),items:arr(obj({...idFields,...timed,proposedStartsAt:timestamp,proposedEndsAt:timestamp}),{minItems:1,maxItems:12})}),
 Provider:obj({...idFields,siteId:uuid,serviceId:uuid,membershipId:uuid,practitionerId:uuid,startsAt:timestamp},{revokedAt:timestamp}),
 RecordLifecycleImpact:obj({id:uuid,revision,state:fields.recordState,targetState:fields.recordState,openAppointments:{...integer,minimum:0},pendingRequests:{...integer,minimum:0},openPlans:{...integer,minimum:0},unsettledCharges:{...integer,minimum:0},reviewToken:fields.reviewToken}),
 Record:obj(recordFields,{birthDate:date,reportedAgeMonths:integer,ageAsOf:date,contact:string}),
 CareCase:obj(caseFields),
 BookingOption:obj({id:uuid,site:ref('Site'),service:ref('Service')}),
 CaseProjection:obj({kind:enumOf('clinical'),case:ref('CareCase')}),
 Shift:obj({...idFields,siteId:uuid,practitionerId:uuid,weekday,localStart:time,localEnd:time,effectiveFrom:date},{effectiveTo:date}),
 Exception:obj({...idFields,siteId:uuid,practitionerId:uuid,kind:fields.exceptionKind,...timed},{revokedAt:timestamp}),
 Block:obj({...idFields,...timed},{revokedAt:timestamp}),
 TravelPolicy:obj({...idFields,siteId:uuid,validFrom:timestamp,bufferMinutes:integer},{validUntil:timestamp}),
 TravelProjection:obj({policy:nullable(ref('TravelPolicy')),effectiveBufferMinutes:integer}),
 Appointment:obj({...idFields,site:ref('Site'),practitioner:ref('Practitioner'),service:ref('ServiceSnapshot'),recordId:uuid,...timed,timezone:string,localDate:date,state:string},{patientDisplayName:string,seriesId:uuid,seriesRevision:revision,arrivalAt:timestamp}),
 AppointmentBatch:obj({items:arr(ref('Appointment'))}),
 Availability:obj({windows:arr(window),advisory:bool}),
 Impact:obj({advisory:bool,canApply:bool,affectedCount:integer,appointmentIds:arr(uuid),truncated:bool,revision}),
 ServiceImpact:obj({advisory:bool,canApply:bool,affectedCount:integer,appointmentIds:arr(uuid),truncated:bool,revision,hasPendingRequests:bool}),
 TravelImpact:obj({advisory:bool,canApply:bool,affectedCount:integer,appointmentIds:arr(uuid),truncated:bool,bufferMinutes:integer}),
 BookingRequest:obj(requestFields,{appointmentId:uuid,resultAppointmentId:uuid,serviceId:uuid,recordState:enumOf('archived')}),
 ExpiredCount:obj({expiredCount:integer}),
 Exercise:obj(exerciseFields,{difficulty:string,revision,favorite:bool}),
 Goal:obj({...idFields,state:fields.goalState,title:string,target:string},{stage:string}),
 PlanDraftItem:obj({itemId:uuid,exerciseVersionId:uuid,weekdays,dose},{instructions:string}),
 PlanPublishedItem:obj({itemId:uuid,exercise:ref('Exercise'),weekdays,dose},{instructions:string}),
 PlanDraft:obj({...planFields,caseId:uuid,revision,items:arr(ref('PlanDraftItem'))}),
 PlanPublished:obj({...planFields,revisionId:uuid,planRevision:revision,items:arr(ref('PlanPublishedItem'))}),
 Outcome:obj({...idFields,occurrenceId:uuid,result:fields.outcomeResult,reporterKind:string,activityDate:date,recordedAt:timestamp}),
 Occurrence:obj({...idFields,date,item:ref('Exercise'),dose,eligible:bool},{instructions:string,outcome:ref('Outcome')}),
 Progress:obj({due:integer,reported:integer,missing:integer,completed:integer,completionPercent:nullable({type:'number'})}),
 NoteClinical:obj({...idFields,...noteFields,kind:enumOf('clinical'),revisionId:uuid,body:string}),
 NoteShared:obj({...noteFields,kind:enumOf('shared'),shareId:uuid,sharedExcerpt:string}),
 NoteProjection:{oneOf:[ref('NoteClinical'),ref('NoteShared')]},
 NoteShareOptions:obj({noteId:uuid,version:integer,revision,recipients:arr(obj({id:uuid,kind:enumOf('self','caregiver','team'),label:string}),{maxItems:100}),shares:arr(obj({id:uuid,recipientId:uuid,version:integer,sharedExcerpt:string},{expiresAt:timestamp}),{maxItems:100})}),
 ShareAck:obj({ok:bool,shareId:uuid}),
 ConversationCase:obj({id:uuid}),
 Conversation:obj({...idFields,state:string,title:string}),
 Peer:obj({id:uuid,role,label:string}),
 Message:obj({id:uuid,senderLabel:string,sentAt:timestamp,kind:string,mine:bool},{body:string,readAt:timestamp,attachmentLinkIds:arr(uuid)}),
 Followup:obj({...idFields,dueAt:timestamp,state:fields.followupState,sourceKind:fields.followupKind,sourceId:uuid}),
 Reminder:obj({...idFields,state:string,scheduledAt:timestamp}),
 ReminderPreview:obj({canSchedule:bool,scheduledAt:timestamp}),
 AttachmentUpload:obj({assetId:uuid,state:string,uploadPath:string,expiresAt:timestamp}),
 AttachmentState:obj({...idFields,state:string}),
 AttachmentLink:obj({id:uuid,state:string,assetId:uuid}),
 Notification:obj({id:uuid,category:string},{resourceId:uuid,readAt:timestamp}),
 Preference:obj({eventType:string,channel:fields.notificationChannel,enabled:bool,revision}),
 PriceQuote:obj({id:uuid,priceVersionId:uuid,expiresAt:timestamp,base:priceMoney,total:priceMoney,discount:priceMoney}),
 PriceCreated:obj({ok:bool,priceVersionId:uuid}),
 CheckoutListItem:obj({id:uuid,serviceName:string,localDate:date,startsAt:timestamp,charge:ref('Charge')}),
 CheckoutSummary:obj({currencyCode,from:date,to:date,onlineReceivedMinor:amountString,onlineRefundedMinor:amountString,onlineNetMinor:amountString,cashNetMinor:amountString,cardNetMinor:amountString,synthetic:bool}),
 CheckoutTerms:obj({serviceId:uuid,mode:checkoutMode,depositMinor:amountString}),
 Checkout:obj({charge:ref('Charge'),ownerKind:enumOf('clinic','private_practice'),payeeName:string,mode:checkoutMode,depositMinor:amountString,onlineDueMinor:amountString,onlineEnabled:bool,synthetic:bool}),
 CheckoutIntent:obj({id:uuid,chargeId:uuid,amountMinor:amountString,currencyCode,expiresAt:timestamp,state:enumOf('pending','expired','succeeded','failed'),synthetic:bool}),
 CheckoutReceipt:obj({id:uuid,kind:enumOf('payment','refund'),chargeId:uuid,currencyCode,signedAmountMinor:amountString,recordedAt:timestamp,payeeName:string,synthetic:bool}),
 Charge:obj({...idFields,appointmentId:uuid,currencyCode,state:string,reviewRequired:bool},{reviewReason:nullable(string),assessedMinor:amountString,netReceivedMinor:amountString,balanceMinor:amountString}),
 Receipt:obj({id:uuid,method:fields.movementMethod,chargeId:uuid,cashDayId:uuid,movementId:uuid,recordedAt:timestamp,currencyCode,receiptNumber:string,signedAmountMinor:amountString}),
 ChargeReceipt:obj({id:uuid,method:fields.movementMethod,chargeId:uuid,cashDayId:uuid,movementId:uuid,recordedAt:timestamp,currencyCode,receiptNumber:string,signedAmountMinor:amountString,movementKind:enumOf('payment','refund','receipt_correction'),chargeRevision:revision,businessDate:date,sourceAvailableMinor:nonNegativeString,refundAvailableMinor:nonNegativeString,correctionDecreaseAvailableMinor:nonNegativeString,correctionIncreaseAvailableMinor:nonNegativeString}),
 CashDay:obj({...idFields,state:string,businessDate:date,currencyCode,expectedCashMinor:amountString,expectedCardMinor:amountString},{actualCashMinor:amountString,actualCardMinor:amountString,cardVarianceMinor:amountString,cashVarianceMinor:amountString}),
 Sync:obj({contextId:uuid,refreshRequired:bool}),
 Recovery:obj({state:enumOf('committed','sealed')}),
 Operation:obj({operationId:uuid,state:enumOf('committed')},{resourceId:uuid,revision}),
 OpsHealth:obj({state:enumOf('ok','degraded')})
}
for(const name of ['CheckoutListItem','ConversationCase','CheckoutReceipt','CareCase','PlanDraft','BookingOption','Context','Session','Site','Membership','OnboardingQueueItem','IdentityReview','Service','Provider','Record','Shift','Exception','Block','Appointment','BookingRequest','Exercise','Goal','PlanPublished','Occurrence','NoteProjection','Conversation','Peer','Message','Followup','Reminder','AttachmentLink','Notification','Preference','Receipt','ChargeReceipt','CashDay']) schemas[name+'Page']=page(ref(name))
export const responses={
 myOnboarding:'MyOnboardingPage',membershipAuthority:'MembershipAuthority',archivedHistory:'ArchivedHistory',
 recordLifecyclePreview:'RecordLifecycleImpact',recordLifecycleChange:'Record',
 challenge:'Challenge',verify:'TokenPair',refresh:'TokenPair',webVerify:'WebSession',webRefresh:'WebSession',webCsrf:'Csrf',webLogout:'Ack',
 recoverScoped:'Recovery',recoverSelf:'Recovery',opsSync:'Sync',opsHealth:'OpsHealth',opsByKey:'Operation',opsById:'Operation',
 checkoutList:'CheckoutListItemPage',checkoutSummary:'CheckoutSummary',checkoutTerms:'CheckoutTerms',checkoutTermsSet:'Ack',checkoutGet:'Checkout',checkoutReceipts:'CheckoutReceiptPage',checkoutIntent:'CheckoutIntent',checkoutSimulate:'CheckoutIntent',checkoutRefund:'CheckoutReceipt',
 finQuote:'PriceQuote',finPriceCreate:'PriceCreated',finChargeGet:'Charge',finAdjust:'Charge',finPayment:'Receipt',finRefund:'Receipt',finCorrection:'Receipt',finReceipt:'Receipt',finChargeReceipts:'ChargeReceiptPage',finDayReceipts:'ReceiptPage',finCashList:'CashDayPage',finCashClose:'CashDay',
 agenda:'AppointmentPage',schedulePreview:'Availability',scheduleBook:'AppointmentBatch',scheduleConfirm:'Appointment',scheduleCancel:'AppointmentBatch',scheduleReschedule:'AppointmentBatch',seriesRescheduleImpact:'SeriesRescheduleImpact',scheduleArrival:'Appointment',scheduleClinicalStart:'Appointment',scheduleClinicalComplete:'Appointment',
 requestBooking:'BookingRequest',bookingRequests:'BookingRequestPage',bookingRequest:'BookingRequest',decideBooking:'BookingRequest',withdrawBooking:'BookingRequest',
 scheduleShiftImpact:'Impact',scheduleExceptions:'ExceptionPage',scheduleExceptionUpdate:'Exception',scheduleExceptionRevoke:'Exception',scheduleBlocks:'BlockPage',scheduleBlockUpdate:'Block',scheduleBlockRevoke:'Block',travelPolicy:'TravelProjection',travelImpact:'TravelImpact',travelCreate:'TravelPolicy',travelUpdate:'TravelPolicy',expireRequest:'BookingRequest',expireDue:'ExpiredCount',scheduleShifts:'ShiftPage',scheduleShiftCreate:'Shift',scheduleShiftUpdate:'Shift',scheduleException:'Exception',scheduleBlock:'Block',
 me:'Account',updateMe:'Account',contexts:'ContextPage',sessions:'SessionPage',revoke:'Id',privatePractice:'Workspace',requestOnboarding:'Onboarding',readOnboarding:'Onboarding',decideOnboarding:'Onboarding',inviteMembership:'Invite',onboardingQueue:'OnboardingQueueItemPage',identityReviews:'IdentityReviewPage',recordAccessInvitations:'RecordAccessInvitationPage',accessReviewQueue:'AccessReviewQueuePage',revokeMembership:'IdRevision',revokeInvitation:'Id',decideReview:'Id',team:'IdRevision',ownProfile:'Practitioner',readProfile:'Practitioner',updateProfile:'Practitioner',services:'ServicePage',createService:'Service',updateService:'Service',adminServices:'ServicePage',serviceImpact:'ServiceImpact',providers:'ProviderPage',providerImpact:'Impact',providerRevoke:'Provider',assignProvider:'Provider',providerCandidates:'ProviderCandidatePage',workspace:'Workspace',updateWorkspace:'Workspace',sites:'SitePage',createSite:'Site',updateSite:'Site',memberships:'MembershipPage',permissions:'Membership',records:'RecordPage',createRecord:'Record',record:'Record',updateRecord:'Record',linkSite:'IdRevision',createCase:'CareCase',recordCases:'CareCasePage',caseDrafts:'PlanDraftPage',patientBookingOptions:'BookingOptionPage',
 exerciseList:'ExercisePage',exerciseCreate:'Exercise',exerciseVersion:'Exercise',exerciseFavorite:'Ack',goals:'GoalPage',goalCreate:'Goal',goalChange:'Goal',goalAssess:'Goal',planCreate:'PlanDraft',planDraft:'PlanDraft',planPatch:'PlanDraft',planDiscard:'Ack',planPublish:'PlanPublished',planRenew:'PlanPublished',planEnd:'Ack',plans:'PlanPublishedPage',planPublished:'PlanPublished',planOccurrences:'OccurrencePage',outcomeReport:'Outcome',outcomeAmend:'Outcome',progress:'Progress',notes:'NoteProjectionPage',noteCreate:'NoteClinical',noteRevise:'NoteClinical',noteShareOptions:'NoteShareOptions',sharedNoteCases:'ConversationCasePage',noteShare:'ShareAck',shareRevoke:'ShareAck',
 conversationCases:'ConversationCasePage',conversations:'ConversationPage',conversationPeers:'PeerPage',conversationCreate:'Conversation',messages:'MessagePage',messageSend:'Message',messageRead:'Ack',followups:'FollowupPage',followupCreate:'Followup',followupUpdate:'Followup',reminders:'ReminderPage',reminderPreview:'ReminderPreview',reminderCreate:'Reminder',reminderUpdate:'Reminder',attachmentCreate:'AttachmentUpload',attachmentContent:'AttachmentState',attachmentState:'AttachmentState',attachmentLinks:'AttachmentLinkPage',attachmentLink:'AttachmentLink',attachmentDownload:'binary',attachmentRevoke:'Ack',notifications:'NotificationPage',notificationRead:'Ack',notificationPreferences:'PreferencePage',notificationPreference:'Preference',readCase:'CaseProjection',invitePatient:'Invite',acceptInvitation:'Id',verifyGrant:'IdRevision',revokeGrant:'IdRevision'
}
