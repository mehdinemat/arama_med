import type {Mutation} from './domain'
export interface CommandJournal {
  get(accountId:string):Promise<string|null>
  put(accountId:string,value:string):Promise<void>
  clear(accountId:string):Promise<void>
}
// Map only connected UI commands to their transaction's actual operation_record kind.
export const commandKinds={
  archivedWithdrawalReviewed:'schRequestWithdraw',workspaceRenameReviewed:'updateWorkspace',siteCreateReviewed:'createSite',siteRenameReviewed:'updateSite',goalAssessReviewed:'careGoalAssess',
  onboardingDecisionReviewed:'decideOnboarding',
  recordLifecycleReviewed:'recordLifecycleChange',
  patientAccessInviteReviewed:'invitePatient',patientAccessRevokeInviteReviewed:'revokeInvitation',identityDecisionReviewed:'decideReview',identityGrantReviewed:'verifyGrant',identityRevokeGrantReviewed:'reviewerRevokeGrant',
  profileReviewed:'updateProfile',serviceCreateReviewed:'createService',serviceUpdateReviewed:'updateService',providerRevokeReviewed:'revokeProvider',providerAssignReviewed:'assignProvider',seriesRescheduleReviewed:'schReschedule',messageAssetReviewed:'comMessageSend',seriesCancelReviewed:'schCancel',noteShareReviewed:'careShareCreate',shareRevokeReviewed:'careShareRevoke',
  exceptionCreateReviewed:'schExceptionCreate',exceptionUpdateReviewed:'schExceptionUpdate',exceptionRevokeReviewed:'schExceptionRevoke',blockCreateReviewed:'schBlockCreate',blockUpdateReviewed:'schBlockUpdate',blockRevokeReviewed:'schBlockRevoke',
  inviteMemberReviewed:'inviteMembership',revokeMemberReviewed:'revokeMembership',revokeInviteReviewed:'revokeInvitation',assetCreateReviewed:'comAssetCreate',assetLinkReviewed:'comLinkCreate',assetRevokeReviewed:'comLinkRevoke',

  shiftCreateReviewed:'schShiftCreate',shiftUpdateReviewed:'schShiftUpdate',permissionReviewed:'membershipPermissions',draftEditReviewed:'carePlanPatch',planRenewReviewed:'carePlanRenew',
  bookReviewed:'schBook',cashCloseReviewed:'finCashClose',newRequestLocal:'schRequestCreate',changeRequestLocal:'schRequestCreate',createRecord:'createRecord',updateRecord:'updateRecord',createCase:'createCase',book:'schBook',reschedule:'schReschedule',approveSlot:'schRequestDecide',
  confirm:'schConfirm',cancel:'schCancel',arrival:'schArrival',clinicalStart:'schClinicalStart',clinicalComplete:'schClinicalComplete',
  newRequest:'schRequestCreate',changeRequest:'schRequestCreate',withdraw:'schRequestWithdraw',reject:'schRequestDecide',approveCancel:'schRequestDecide',
  exercise:'careExerciseCreate',goal:'careGoalCreate',goalChange:'careGoalUpdate',draftCreate:'carePlanCreate',draftPatch:'carePlanPatch',
  publish:'carePlanPublish',discard:'carePlanDiscard',report:'careOutcomeReport',amend:'careOutcomeAmend',note:'careNoteCreate',reviseNote:'careNoteRevise',
  conversationCreate:'comConversationCreate',messageSend:'comMessageSend',messageRead:'comMessageRead',notificationRead:'comNotificationRead',preference:'comPreferenceUpdate',
  reminderCreate:'comReminderCreate',reminderCancel:'comReminderUpdate',followupCreate:'comFollowupCreate',followupUpdate:'comFollowupUpdate',
  termsSet:'checkoutTermsSet',priceCreate:'finPriceCreate',onlineIntent:'checkoutIntent',onlineSimulate:'checkoutSimulate',onlineRefund:'checkoutRefund',
  cashRefundReviewed:'finRefund',cashCorrectionReviewed:'finCorrection',cashReceive:'finPayment',cashClose:'finCashClose',endPlan:'carePlanEnd',chargeAdjust:'finChargeAdjust',
} as const satisfies Record<Mutation['kind'],string>
const selfKinds=['privatePractice','requestOnboarding','acceptInvitation','updateMe'] as const
const scopedKinds=new Set<string>(Object.values(commandKinds))
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export type RecoveryMarker={version:1;key:string;kind:string;contextId?:string}
// Only opaque key, type, context reference. Never persist payload, tokens, patient/record,
// resource IDs, dates, revision, financial amounts, note/message text, or response.
export function decodeMarker(raw:string|null):RecoveryMarker|undefined{
  if(raw===null)return undefined
  if(typeof raw!=='string'||raw.length>300)throw Error('Recovery journal invalid')
  const m=JSON.parse(raw) as RecoveryMarker
  if(!m||typeof m!=='object'||Array.isArray(m)||Object.keys(m).some(k=>!['version','key','kind','contextId'].includes(k))
    ||m.version!==1||typeof m.key!=='string'||!uuid.test(m.key)||typeof m.kind!=='string'
    ||(m.contextId===undefined?!selfKinds.includes(m.kind as typeof selfKinds[number]):typeof m.contextId!=='string'||!uuid.test(m.contextId)||!scopedKinds.has(m.kind)))throw Error('Recovery journal invalid')
  return m
}
export function sameMarker(a:RecoveryMarker|undefined,b:RecoveryMarker|undefined){
  return !!a&&!!b&&a.key===b.key&&a.kind===b.kind&&a.contextId===b.contextId
}
