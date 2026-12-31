import {useEffect,useState} from 'react'
import {delegatedActions,patientAccessScopes} from './domain'
import {cashReviewAmounts,dayAt,displayDay,displayTime,displayWindow,latinDigits,localWindow,movementCap,movementReviewAmount} from './flow-format'
const date=(n=0)=>new Date(Date.now()+n*86400000).toISOString().slice(0,10)
const localDay=timezone=>{try{const parts=new Intl.DateTimeFormat('en-GB',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const get=k=>parts.find(p=>p.type===k)?.value;return [get('year'),get('month'),get('day')].join('-')}catch{return ''}}
const initial=()=>({from:date(),to:date(7),ageAsOf:date(),duration:'45',repetitions:'5',weekdays:'1,3,5',effectiveFrom:date(1),effectiveTo:date(15),publishFrom:date(1),windowFrom:'',windowTo:'',businessDate:date(),reminderAt:''})
export function useDomainFields(scope){
 const [entry,setEntry]=useState(()=>({scope,values:initial()}))
 useEffect(()=>{setEntry(old=>old.scope===scope?old:{scope,values:initial()})},[scope])
 const values=entry.scope===scope?entry.values:initial()
 return {values,set:(key,value)=>setEntry(old=>({scope,values:{...(old.scope===scope?old.values:initial()),[key]:value}}))}
}
const outcomeLabels={independent:'مستقل',assisted:'با کمک',partial:'بخشی از تمرین',unable:'نتوانست',not_done:'انجام نشد'}
const apptLabels={scheduled:'رزرو شده',confirmed:'تأیید شده',in_progress:'در حال درمان',completed:'تکمیل شده',canceled:'لغو شده'}
const requestLabels={pending:'در انتظار تصمیم',approved:'تأیید شده',rejected:'رد شده',withdrawn:'پس گرفته شده',expired:'منقضی'}
const kindLabels={new:'نوبت جدید',reschedule:'تغییر زمان',cancel:'لغو نوبت'}
const goalLabels={active:'فعال',achieved:'به هدف رسیده',ended:'پایان یافته'}
const weekdaysLabel=w=>w.map(n=>({1:'دوشنبه',2:'سه‌شنبه',3:'چهارشنبه',4:'پنج‌شنبه',5:'جمعه',6:'شنبه',7:'یکشنبه'}[n]||n)).join('، ')
const short=id=>id?.slice(-8)||'—'
const windowText=w=>w.startsAt+' تا '+w.endsAt
const timeText=a=>displayWindow(a,a.timezone)+' ('+a.timezone+')'
const movementLabels={payment:'دریافت',refund:'بازپرداخت',receipt_correction:'اصلاح رسید'}
const movementModes={refund:'بازپرداخت',decrease:'اصلاح کاهشی',increase:'اصلاح افزایشی'}
const methodLabel=m=>m==='cash'?'نقد':'کارت‌خوان'
const permissionLabels={'patient.record.archive_restore':'بایگانی و بازگردانی پرونده','schedule.agenda.read':'مشاهده تقویم نوبت‌ها','schedule.availability.preview':'بررسی ظرفیت آزاد','schedule.shift.read':'مشاهده شیفت‌ها','schedule.shift.change':'مدیریت شیفت‌ها','appointment.confirm':'تأیید نوبت','booking_request.read':'مشاهده درخواست‌های نوبت'}
const exceptionLabels={break:'وقفه',leave:'مرخصی',override:'ظرفیت جایگزین'}
const revokeLabels={relationship_ended:'پایان همکاری',access_withdrawn:'پس گرفتن دسترسی',security_concern:'مسئله امنیتی',other:'سایر'}
const inviteActionLabels={'membership.read':'مشاهده عضویت',...permissionLabels}
const accessKindLabels={self:'خود بیمار',caregiver:'همراه مجاز'}
const accessStateLabels={pending:'در انتظار',accepted:'پذیرفته شده',approved:'تأیید شده',rejected:'رد شده',revoked:'لغو شده',expired:'منقضی',active:'فعال'}
const accessActions={'patient.identity.read':'مشاهده هویت پرونده','schedule.agenda.read':'مشاهده نوبت‌ها','schedule.availability.preview':'بررسی زمان آزاد','booking_request.create':'درخواست نوبت','booking_request.read':'مشاهده درخواست','booking_request.withdraw':'انصراف از درخواست','plan.published.read':'مشاهده برنامه درمان','occurrence.outcome.read':'مشاهده نتیجه تمرین','occurrence.outcome.report':'ثبت نتیجه تمرین','occurrence.outcome.amend':'اصلاح نتیجه تمرین','clinical.progress.read':'مشاهده پیشرفت','clinical.note.read':'مشاهده یادداشت مجاز','conversation.read':'مشاهده گفتگو','conversation.send':'ارسال پیام','message.read_mark':'ثبت خوانده شدن','reminder.manage':'یادآور','attachment.upload_link':'پیوست','attachment.read':'خواندن پیوست','attachment.revoke_link':'لغو پیوست'}
const describeAccess=xs=>xs.map(x=>accessActions[x]||x).join('، ')
const reviewCommands={archivedWithdrawal:'archivedWithdrawalReviewed',workspaceRename:'workspaceRenameReviewed',siteCreate:'siteCreateReviewed',siteRename:'siteRenameReviewed',goalAssess:'goalAssessReviewed',onboardingDecision:'onboardingDecisionReviewed',recordLifecycle:'recordLifecycleReviewed',patientAccessInvite:'patientAccessInviteReviewed',patientAccessRevokeInvite:'patientAccessRevokeInviteReviewed',identityDecision:'identityDecisionReviewed',identityGrant:'identityGrantReviewed',identityRevokeGrant:'identityRevokeGrantReviewed',profile:'profileReviewed',serviceCreate:'serviceCreateReviewed',serviceUpdate:'serviceUpdateReviewed',providerRevoke:'providerRevokeReviewed',providerAssign:'providerAssignReviewed',seriesReschedule:'seriesRescheduleReviewed',messageAsset:'messageAssetReviewed',seriesCancel:'seriesCancelReviewed',noteShare:'noteShareReviewed',shareRevoke:'shareRevokeReviewed',exceptionCreate:'exceptionCreateReviewed',exceptionUpdate:'exceptionUpdateReviewed',exceptionRevoke:'exceptionRevokeReviewed',blockCreate:'blockCreateReviewed',blockUpdate:'blockUpdateReviewed',blockRevoke:'blockRevokeReviewed',inviteMember:'inviteMemberReviewed',revokeMember:'revokeMemberReviewed',revokeInvite:'revokeInviteReviewed',assetCreate:'assetCreateReviewed',assetLink:'assetLinkReviewed',assetRevoke:'assetRevokeReviewed',shiftCreate:'shiftCreateReviewed',shiftUpdate:'shiftUpdateReviewed',permissions:'permissionReviewed',draftEdit:'draftEditReviewed',planRenew:'planRenewReviewed'}
const doseText=d=>[d.repetitions&&d.repetitions+' تکرار',d.sets&&d.sets+' ست',d.durationSeconds&&d.durationSeconds+' ثانیه'].filter(Boolean).join(' · ')
export function domainScreen(c,s,f){
 if(s.phase!=='connected'||!s.selected)return []
 const ctx=s.selected,d=s.domain||{},v=f.values,sections=[],patient=['P','G'].includes(ctx.role),therapist=ctx.role==='T',staff=['T','R','M'].includes(ctx.role)
 if(!patient&&!staff&&!['F','O'].includes(ctx.role))return [{title:'دسترسی عملیاتی',text:'نقش مالی به بخش بالینی و رزرو این مرحله دسترسی ندارد.'}]
 const financial=ctx.role==='F'||ctx.role==='R'||ctx.role==='M'||(therapist&&d.workspaceKind==='private_practice'),com=patient||therapist
 let page='schedule'
 const add=(...cards)=>sections.push(...cards.map(card=>({...card,page})))
 const readPage=kind=>({
  onboardingQueue:'home',onboardingDecisionReview:'home',archivedHistory:'home',archivedWithdrawReview:'home',workspaceSettings:'workspace',workspaceRenameReview:'workspace',siteCreateReview:'workspace',siteRenameReview:'workspace',goalAssessReview:'care',membershipAuthority:'workspace',recordLifecycleReview:'workspace',recordAccessInvitations:'workspace',patientAccessInviteReview:'workspace',patientAccessRevokeInviteReview:'workspace',accessReviewQueue:'account',identityDecisionReview:'account',identityGrantReview:'account',identityRevokeGrantReview:'account',
  ownProfile:'workspace',profileReview:'workspace',adminServices:'workspace',adminService:'workspace',adminProviders:'workspace',providerCandidates:'workspace',providerAssignReview:'workspace',seriesRescheduleReview:'schedule',assetMessageStart:'messages',assetMessageReview:'messages',serviceCreateReview:'workspace',serviceUpdateReview:'workspace',providerRevokeReview:'workspace',seriesCancelReview:'schedule',noteShareOptions:'care',noteShareReview:'care',shareRevokeReview:'care',sharedNoteCases:'care',sharedNotes:'care',
  home:'home',todayList:'home',todayPlan:'training',bookingStart:'booking',bookingCheckout:'finance',bookingSite:'booking',bookingSearch:'booking',bookingRecord:'booking',bookingService:'booking',bookingPreview:'booking',bookingReview:'booking',bookingBack:'booking',cashReview:'finance',cashReviewCancel:'finance',movementReview:'finance',movementReviewCancel:'finance',agenda:'schedule',requests:'requests',bookingOptions:'requests',preview:'schedule',shifts:'schedule',blocks:'schedule',
  memberships:'workspace',permissionReview:'workspace',inviteReview:'workspace',revokeMemberReview:'workspace',revokeInviteReview:'workspace',exceptions:'schedule',exceptionReview:'schedule',blockReview:'schedule',shiftCreateReview:'schedule',shiftUpdateReview:'schedule',draftEditReview:'care',planRenewReview:'care',
  sites:'workspace',site:'workspace',records:'workspace',record:'workspace',recordFromAgenda:'workspace',services:'workspace',service:'workspace',providers:'workspace',
  ownRecord:'account',cases:'care',case:'care',goals:'care',exercises:'care',drafts:'care',draft:'care',plans:'care',plan:'care',occurrences:'training',progress:'progress',notes:'care',
  checkout:'finance',checkoutTerms:'finance',checkoutReceipts:'finance',cashReceipts:'finance',cashDays:'finance',cashDayReceipts:'finance',checkoutList:'finance',checkoutSummary:'finance',
  talkCases:'messages',talkCase:'messages',peers:'messages',conversations:'messages',conversation:'messages',messages:'messages',notifications:'messages',preferences:'messages',reminders:'messages',followups:'messages',reminderPreview:'messages',reminderPreviewPlan:'messages'
 })[kind]
 const action=(label,press,target)=>({label,press,page:target})
 const read=(label,kind,extra={})=>action(label,()=>void c.domainRead({kind,...extra}),readPage(kind))
 const command=(label,kind,extra={})=>({...action(label,()=>void c.domainMutate({kind,...extra})),mutation:true,kind})
 const field=(key,label,numeric=false)=>({label,value:v[key]||'',change:value=>f.set(key,value),numeric})
 const choice=(item,label,kind,selected)=>({id:item.id,label,selected:item.id===selected,page:readPage(kind),press:()=>void c.domainRead({kind,id:item.id})})
 const at=(key,id)=>key+':'+id
 const val=(key,id)=>v[at(key,id)]??initial()[key]??''
 const formVal=(key,id,defaultValue='')=>v[at(key,id)]??String(defaultValue)
 const formField=(key,id,label,defaultValue='',numeric=false)=>({label,value:formVal(key,id,defaultValue),change:value=>f.set(at(key,id),value),numeric})
 const fieldAt=(key,id,label,numeric=false)=>({label,value:val(key,id),change:value=>f.set(at(key,id),value),numeric})
 const identityForm=(k,prefix)=>[formField(prefix+'Birth',k,'تاریخ تولد ساختگی YYYY-MM-DD (اختیاری)',''),formField(prefix+'Age',k,'سن گزارش‌شده به ماه (اختیاری)',''),formField(prefix+'AgeDate',k,'تاریخ گزارش سن YYYY-MM-DD',''),formField(prefix+'Contact',k,'شناسه تماس ساختگی fixture-* (اختیاری)','')]
 const identityValues=(k,prefix)=>{const birthDate=formVal(prefix+'Birth',k,'').trim(),age=formVal(prefix+'Age',k,'').trim(),ageAsOf=formVal(prefix+'AgeDate',k,'').trim(),contact=formVal(prefix+'Contact',k,'').trim();return {...(birthDate?{birthDate}:{}),...(age?{ageMonths:Number(latinDigits(age))}:{}),...(ageAsOf?{ageAsOf}:{}),...(contact?{contact}:{})}}
 const windowDefaults=(zone,x)=>({startDay:x?dayAt(zone,Date.parse(x.startsAt)):localDay(zone),startTime:x?displayTime(x.startsAt,zone):'09:00',endDay:x?dayAt(zone,Date.parse(x.endsAt)):localDay(zone),endTime:x?displayTime(x.endsAt,zone):'12:00'})
 const windowFields=(key,zone,x)=>{const a=windowDefaults(zone,x);return [formField('calendarStartDay',key,'تاریخ شروع میلادی',a.startDay),formField('calendarStartTime',key,'ساعت شروع HH:mm',a.startTime),formField('calendarEndDay',key,'تاریخ پایان میلادی',a.endDay),formField('calendarEndTime',key,'ساعت پایان HH:mm',a.endTime)]}
 const windowValues=(key,zone,x)=>{const a=windowDefaults(zone,x);return {startDay:formVal('calendarStartDay',key,a.startDay),startTime:formVal('calendarStartTime',key,a.startTime),endDay:formVal('calendarEndDay',key,a.endDay),endTime:formVal('calendarEndTime',key,a.endTime)}}
 const fullWindow=(w,zone)=>dayAt(zone,Date.parse(w.startsAt))+' '+displayTime(w.startsAt,zone)+' تا '+dayAt(zone,Date.parse(w.endsAt))+' '+displayTime(w.endsAt,zone)+' ('+zone+')'
 const range={from:v.from,to:v.to}
 const durations=x=>latinDigits(x).split(/[,،]/).map(x=>Number(x.trim()))
 const specials=x=>x.split(/[,،]/).map(x=>x.trim()).filter(Boolean)
 const recurrenceLabels={one:'تک نوبت',daily:'روزانه',weekly:'هفتگی',biweekly:'یک هفته در میان'}
 const recipientLabels={self:'بیمار',caregiver:'همراه',team:'عضو تیم درمان'}
 const cancelReasons={patient_request:'درخواست بیمار',provider_unavailable:'درمانگر در دسترس نیست',schedule_conflict:'تعارض تقویم',other:'سایر'}
 const attachmentAction=(label,parentKind,parentId,target='care')=>action(label,()=>void c.domainRead({kind:'attachmentList',parentKind,parentId}),target)
 const cancelReview=target=>action('انصراف',()=>void c.domainRead({kind:'adminReviewCancel'}),target)

 const dateField=(key,id,label,zone)=>({label,value:v[at(key,id)]??localDay(zone),change:value=>f.set(at(key,id),value),hint:'YYYY-MM-DD (میلادی)'})
 const requested=(id,zone)=>({day:v[at('requestDate',id)]??localDay(zone),from:val('requestFrom',id),to:val('requestTo',id)})
 const requestFields=(id,zone)=>[dateField('requestDate',id,'روز پیشنهادی (میلادی)',zone),fieldAt('requestFrom',id,'از ساعت HH:mm'),fieldAt('requestTo',id,'تا ساعت HH:mm')]
 const validRequest=(id,zone)=>{try{const x=requested(id,zone);localWindow(x.day,x.from,x.to,zone);return true}catch{return false}}
 const open=!!s.pendingCommand
 // While a command is unknown, review server projections but do not show mutation buttons.
 const writes=items=>open?items.filter(item=>!item.mutation):d.adminReview?items.filter(item=>!item.mutation||item.kind===reviewCommands[d.adminReview.kind]):d.movementReview?items.filter(item=>!item.mutation||['cashRefundReviewed','cashCorrectionReviewed'].includes(item.kind)):items
 if(ctx.role==='O'){
  page='home'
  add({title:'بررسی مستقل ثبت‌نام',text:'پنل داخلی فقط برای اپراتور آزمایشی. مدرک از fixture از پیش تأمین شده؛ متقاضی یا اپراتور نمی‌تواند مدرک جدید از این صفحه بسازد.',actions:[read('دریافت صف ثبت‌نام','onboardingQueue')]})
  if(d.onboardingReviews){add({title:'درخواست‌های در انتظار',empty:!d.onboardingReviews.length?'درخواستی در صف نیست.':undefined})
   for(const item of d.onboardingReviews){
    const k=item.id,proof=item.evidence,decision=proof?.decision==='approve'?'تأیید':'رد'
    add({id:'onboarding-'+k,title:item.name+' · '+(item.kind==='clinic'?'کلینیک':'کاردرمانگر'),status:'در انتظار بررسی',text:proof?'مدرک آزمایشی مستقل: '+decision+' · انقضا: '+proof.expiresAt:'مدرک معتبر مستقل برای این اپراتور موجود نیست؛ تصمیم مجاز نیست.',
      fields:proof?[formField('onboardingReason',k,'دلیل تصمیم آزمایشی','')]:undefined,
      actions:proof?[read('مرور '+decision+' ثبت‌نام','onboardingDecisionReview',{id:k,reason:formVal('onboardingReason',k,'').trim()})]:[]})
   }
  }
  const review=d.adminReview
  if(review?.kind==='onboardingDecision'){
   const proof=review.item.evidence
   add({title:'مرور نهایی تصمیم ثبت‌نام',hero:true,text:review.item.name+' · '+(proof?.decision==='approve'?'تأیید':'رد')+'\nدلیل: '+review.reason+'\nسرور اعتبار مدرک و استقلال اپراتور را مجدداً بررسی می‌کند.',actions:[...writes([command('تأیید و ثبت تصمیم','onboardingDecisionReviewed')]),read('انصراف','adminReviewCancel')]})
  }
  return sections
 }
 if(ctx.recordState==='archived'){
  page='home';const h=d.archiveHistory
  add({title:'پرونده بایگانی‌شده',text:'ایجاد نوبت یا گزارش درمان و پرداخت تازه در این محیط مجاز نیست. فقط سوابق مجاز و انصراف از درخواست قبلی متعلق به خودتان در صورت داشتن مجوز.',actions:[read('مشاهده سوابق مجاز از ابتدا','archivedHistory')]})
  if(h){
   add({title:h.record.displayName,status:'بایگانی‌شده',metrics:[...(h.appointments?[{label:'سوابق نوبت',value:h.appointments.total}]:[]),...(h.requests?[{label:'درخواست‌های خودم',value:h.requests.total}]:[]),...(h.plans?[{label:'برنامه‌های منتشرشده',value:h.plans.total}]:[]),...(h.unsettledCharges!==undefined?[{label:'تعهد مالی تسویه‌نشده یا نیازمند بررسی',value:h.unsettledCharges}]:[])]})
   if(h.appointments){add({title:'نوبت‌های قابل مشاهده',text:'حداکثر ۲۰ نوبت در هر صفحه',empty:!h.appointments.items.length?'نوبتی وجود ندارد.':undefined});for(const a of h.appointments.items)add({id:'archived-appt-'+a.id,title:a.serviceName,text:timeText(a)+' · '+(apptLabels[a.state]||a.state)});if(h.appointments.nextCursor)add({title:'ادامه سوابق نوبت',actions:[read('صفحه بعد نوبت‌ها','archivedHistory',{section:'appointments'})]})}
   if(h.requests){add({title:'درخواست‌های قبلی خودم',text:'فقط درخواست‌های این حساب و رابطه',empty:!h.requests.items.length?'درخواستی وجود ندارد.':undefined});for(const q of h.requests.items)add({id:'archived-req-'+q.id,title:kindLabels[q.kind]||q.kind,text:(requestLabels[q.state]||q.state)+' · '+q.createdAt,actions:q.canWithdraw&&!open?[read('مرور انصراف از درخواست قبلی','archivedWithdrawReview',{id:q.id})]:[]});if(h.requests.nextCursor)add({title:'ادامه درخواست‌ها',actions:[read('صفحه بعد درخواست‌ها','archivedHistory',{section:'requests'})]})}
   if(h.plans){add({title:'برنامه‌های درمانی منتشرشده',empty:!h.plans.items.length?'برنامه‌ای وجود ندارد.':undefined});for(const p of h.plans.items)add({id:'archived-plan-'+p.id,title:p.title,text:p.effectiveFrom+' تا '+p.effectiveTo+' · '+p.state});if(h.plans.nextCursor)add({title:'ادامه برنامه‌ها',actions:[read('صفحه بعد برنامه‌ها','archivedHistory',{section:'plans'})]})}
  }
  if(d.adminReview?.kind==='archivedWithdrawal')add({title:'مرور انصراف از درخواست قبلی',hero:true,text:(kindLabels[d.adminReview.requestKind]||d.adminReview.requestKind)+' · این اقدام نوبت اصلی را لغو نمی‌کند.',actions:[...writes([command('تأیید انصراف از درخواست','archivedWithdrawalReviewed')]),action('انصراف',()=>void c.domainRead({kind:'adminReviewCancel'}),'home')]})
  if(d.receipt)add({title:'نتیجه عملیات',text:d.receipt})
  return sections
 }
 const active=a=>['scheduled','confirmed'].includes(a.state)
 const duration=a=>(Date.parse(a.endsAt)-Date.parse(a.startsAt))/60000
 page='home'
 const h=d.home
 const metrics=[
  ...(ctx.role!=='F'?[{label:'نوبت‌های بازه',value:h?.appointments},{label:'درخواست‌های در انتظار',value:h?.pendingRequests},{label:'اعلان خوانده‌نشده',value:h?.unread}]:[]),
  ...(patient?[{label:'برنامه‌های قابل مشاهده',value:h?.plans}]:[]),
  ...(therapist?[{label:'پیگیری‌های باز',value:h?.followups}]:[]),
  ...(!patient?[{label:'شعبه‌های مجاز',value:h?.sites}]:[])
 ]
 add({title:'نمای امروز',hero:true,text:h?'خلاصه سرور · نوبت‌ها در بازه '+h.range.from+' تا '+h.range.to:'برای مشاهده وضعیت جاری، خلاصه را از سرور دریافت کنید.',metrics:metrics.map(m=>({...m,value:h?(m.value===undefined?'بدون دسترسی':String(m.value)):'—'})),fields:[field('from','از تاریخ YYYY-MM-DD'),field('to','تا تاریخ YYYY-MM-DD')],actions:[read('دریافت خلاصه امروز','home',{range})]})
 add({title:patient?'کارهای من':therapist?'کارهای درمانگر':'کارهای کلینیک',actions:[
  ...(ctx.role!=='F'?[read('دریافت تقویم','agenda',{range}),read('دریافت درخواست‌های نوبت','requests'),read('اعلان‌ها','notifications')]:[]),
  ...(patient?[read('تمرین‌های امروز','todayList'),read('برنامه‌های منتشرشده','plans'),read('خلاصه پیشرفت','progress',{range}),read('یادداشت‌های اشتراک‌گذاری‌شده با من','sharedNoteCases')]:[...(staff?[read('نوبت جدید','bookingStart')]:[]),read('شعبه‌های مجاز','sites')]),
  ...(therapist?[read('پیگیری‌ها','followups')]:[]),
  ...(ctx.role!=='G'?[action(patient?'پرداخت نوبت‌ها':'امور مالی',()=>{},'finance')]:[])
 ]})
 if(patient&&d.todayPlans)add({title:'تمرین‌های امروز من',text:'برنامه را انتخاب کنید تا تمرین‌های تاریخ محلی همان برنامه از سرور دریافت شود.',empty:!d.todayPlans.length?'برنامه منتشرشده‌ای وجود ندارد.':undefined,choices:d.todayPlans.map(p=>choice(p,p.title,'todayPlan',d.plan?.id))})
 page='schedule'
 if(ctx.role!=='F')add({title:'نوبت‌ها و تقویم',text:'بازه تاریخ میلادی را انتخاب کنید.',fields:[field('from','از تاریخ YYYY-MM-DD'),field('to','تا تاریخ YYYY-MM-DD')],actions:[
  read('دریافت تقویم','agenda',{range}),read('دریافت درخواست‌های نوبت','requests'),
  ...(patient?[read('خدمت‌های مجاز برای درخواست جدید','bookingOptions')]:[read('نوبت جدید','bookingStart'),read('شعبه‌های مجاز','sites')]),
  ...(therapist?[read('زمان‌های مسدود شخصی','blocks'),read('بررسی نوع محیط مالی','financeWorkspace')]:[])
 ]})
 if(d.agenda)add({title:'تقویم تأییدشده سرور',empty:!d.agenda.length?'در بازه انتخاب‌شده نوبتی وجود ندارد.':undefined,text:d.range?d.range.from+' تا '+d.range.to:undefined})
 const agendaDays=[...new Set((d.agenda||[]).map(a=>a.localDate))].sort()
 const dayFilter=agendaDays.includes(v.agendaDay)?v.agendaDay:'all'
 if(agendaDays.length)add({title:'روزهای دارای نوبت',choices:[{id:'all',label:'همه روزها',selected:dayFilter==='all',press:()=>f.set('agendaDay','all')},...agendaDays.map(day=>({id:day,label:displayDay(day),selected:dayFilter===day,press:()=>f.set('agendaDay',day)}))]})
 let lastDay=''
 for(const a of [...(d.agenda||[])].filter(a=>dayFilter==='all'||a.localDate===dayFilter).sort((a,b)=>a.localDate.localeCompare(b.localDate)||Date.parse(a.startsAt)-Date.parse(b.startsAt))){
  if(a.localDate!==lastDay){lastDay=a.localDate;add({title:displayDay(a.localDate),dayHeader:true})}

  const actions=[]
  if(patient&&active(a)){
    actions.push(command('درخواست لغو این نوبت','changeRequest',{id:a.id,change:'cancel'}),...(validRequest(a.id,a.site.timezone)?[command('درخواست زمان جایگزین','changeRequestLocal',{id:a.id,...requested(a.id,a.site.timezone)})]:[]))
  }
  if(staff&&active(a)){
    if(a.state==='scheduled')actions.push(command('تأیید نوبت','confirm',{id:a.id}))
    actions.push(command('لغو همین نوبت','cancel',{id:a.id}),read('بررسی زمان جایگزین','preview',{purpose:'reschedule',targetId:a.id,duration:duration(a),range}))
    if(!a.arrivalAt&&!therapist)actions.push(command('ثبت ورود بیمار','arrival',{id:a.id}))
    if(therapist&&d.careCase?.recordId===a.recordId)actions.push(command('شروع جلسه بالینی','clinicalStart',{id:a.id}))
  }
  if(therapist&&a.state==='in_progress')actions.push(command('پایان جلسه بالینی','clinicalComplete',{id:a.id}))
  if(staff)actions.push(read('پرونده مراجع','recordFromAgenda',{id:a.id}))
  if(ctx.role==='P'||financial)actions.push(read('هزینه و پرداخت این نوبت','checkout',{id:a.id}))
  if(active(a))actions.push(read('پیش‌نمایش یادآور نوبت','reminderPreview',{id:a.id,scheduledAt:v.reminderAt||''}))
  add({title:'نوبت '+a.service.name+' · '+short(a.id),text:[a.patientDisplayName,a.practitioner.displayName,a.site.name,timeText(a),apptLabels[a.state]||a.state,a.arrivalAt?'ورود ثبت شده: '+a.arrivalAt:''].filter(Boolean).join('\n'),status:apptLabels[a.state]||a.state,fields:patient&&active(a)?requestFields(a.id,a.site.timezone):undefined,actions:writes(actions)})
  if(staff&&active(a)&&a.seriesId&&a.seriesRevision){
   const reason=formVal('seriesReason',a.id,'other')
   add({title:'سری نوبت · '+short(a.seriesId),text:'لغو چند نوبت، محدود به نوبت‌های آینده قابل لغو است؛ ممکن است خارج از بازه این تقویم هم باشد.',choices:Object.entries(cancelReasons).map(([id,label])=>({id,label,selected:reason===id,press:()=>f.set(at('seriesReason',a.id),id)})),actions:[read('مرور لغو این و نوبت‌های بعدی سری','seriesCancelReview',{id:a.id,scope:'later',reason}),read('مرور لغو همه نوبت‌های آینده سری','seriesCancelReview',{id:a.id,scope:'all',reason})]})
  }
 }
 if(d.adminReview?.kind==='seriesCancel'){
  const r=d.adminReview,a=d.agenda?.find(x=>x.id===r.id)
  add({title:'مرور لغو سری (هنوز ثبت نشده)',hero:true,text:[a?.patientDisplayName,a?.service.name,a&&timeText(a),r.body.scope==='later'?'این نوبت و نوبت‌های بعدی سری':'همه نوبت‌های آینده قابل لغو سری','دلیل: '+cancelReasons[r.body.reason],'تعداد نهایی و صلاحیت هر نوبت را سرور در زمان ثبت بررسی می‌کند. نوبت‌های گذشته یا دارای حضور لغو نمی‌شوند.'].filter(Boolean).join('\n'),actions:[...writes([command('تأیید لغو سری','seriesCancelReviewed')]),cancelReview('schedule')]})
 }
 page='requests'
 if(ctx.role!=='F')add({title:'درخواست و تغییر نوبت',text:'درخواست نوبت به معنی رزرو نیست. وضعیت نهایی فقط از سرور مشخص می‌شود.',fields:[field('from','از تاریخ YYYY-MM-DD'),field('to','تا تاریخ YYYY-MM-DD')],actions:[read('دریافت درخواست‌های نوبت','requests'),read('دریافت تقویم','agenda',{range}),...(patient?[read('خدمت‌های مجاز برای درخواست جدید','bookingOptions')]:[read('شعبه‌های مجاز','sites')])]})
 if(d.requests)add({title:'درخواست‌های نوبت',empty:!d.requests.length?'درخواستی وجود ندارد.':undefined})
 for(const r of d.requests||[]){
  const actions=[]
  if(r.state==='pending'&&!r.isDue){
   if(patient)actions.push(command('پس‌گرفتن درخواست','withdraw',{id:r.id}))
   if(staff){
    actions.push(command('رد درخواست','reject',{id:r.id}))
    if(r.recordState==='archived'){}
    else if(r.kind==='cancel')actions.push(command('تأیید درخواست لغو','approveCancel',{id:r.id}))
    else if(r.kind==='reschedule'){const a=d.agenda?.find(a=>a.id===r.appointmentId);if(a)actions.push(read('بررسی ظرفیت درخواست تغییر','preview',{purpose:'approve',targetId:r.id,duration:duration(a),range}))}
    else for(const p of d.providers||[])if(p.siteId===r.siteId&&p.serviceId===r.serviceId&&!p.revokedAt)actions.push(read('بررسی ظرفیت درمانگر '+short(p.practitionerId),'preview',{purpose:'approve',targetId:r.id,practitionerId:p.practitionerId,duration:Number(v.duration),range}))
   }
  }
  add({title:kindLabels[r.kind]+' · '+short(r.id),text:[requestLabels[r.state],r.recordState==='archived'?'پرونده بایگانی‌شده؛ فقط رد درخواست قبلی مجاز است.':'',r.isDue?'مهلت گذشته؛ نیازمند تعیین وضعیت سرور':'',...r.desiredWindows.map(windowText),staff&&r.kind==='new'?'برای بررسی نوبت جدید، شعبه و خدمت '+short(r.serviceId)+' را انتخاب و درمانگران مجاز آن را دریافت کنید.':'',staff&&r.kind==='reschedule'?'نوبت مرتبط '+short(r.appointmentId)+' باید در تقویم دریافت شده باشد.':''].filter(Boolean).join('\n'),actions:writes(actions)})
 }
 if(patient&&d.bookingOptions){
  add({title:'خدمت‌های قابل درخواست',empty:!d.bookingOptions.length?'خدمتی برای درخواست جدید در مجوز فعلی وجود ندارد.':undefined})
  for(const o of d.bookingOptions)add({title:o.service.name+' · '+o.site.name+' · '+short(o.id),text:'منطقه زمانی '+o.site.timezone+'؛ مدت‌های مجاز '+o.service.durationsMinutes.join('، ')+' دقیقه. ثبت درخواست به معنی رزرو نیست.',fields:requestFields(o.id,o.site.timezone),actions:validRequest(o.id,o.site.timezone)?writes([command('ارسال درخواست نوبت','newRequestLocal',{optionId:o.id,...requested(o.id,o.site.timezone)})]):[]})
 }
 page='booking'
 if(staff){
  const b=d.booking
  const restart=read(b?'شروع دوباره رزرو':'شروع رزرو نوبت','bookingStart')
  const back=read('مرحله قبل','bookingBack')
  const labels=['شعبه','مراجع','خدمت','درمانگر و بازه','زمان آزاد','مرور و ثبت']
  const index=b?['site','record','service','provider','slots','review','success'].indexOf(b.step):0
  add({title:'رزرو نوبت جدید',hero:true,steps:labels.map((label,i)=>({label,active:i===index,done:i<index})),text:b?'رزرو فقط بعد از تأیید سرور قطعی است.':'برای آغاز، شعبه‌های مجاز همین محیط را دریافت کنید.',actions:!b?[restart]:[]})
  if(b){
   if(b.step!=='success'&&b.step!=='site')add({title:'انتخاب‌های فعلی',text:[b.site?.name,b.record?.displayName,b.service?.name,b.preview?b.providerLabels?.[b.preview.practitionerId]||'درمانگر '+short(b.preview.practitionerId):undefined].filter(Boolean).join(' · '),actions:[back,restart]})
   switch(b.step){
    case 'site':add({title:'انتخاب شعبه یا مطب',empty:!b.sites.length?'شعبه مجاز وجود ندارد.':undefined,choices:b.sites.map(x=>choice(x,x.name,'bookingSite',b.site?.id)),actions:[restart]});break
    case 'record':add({title:'انتخاب مراجع',empty:!b.records?.some(x=>x.state==='active')?'مراجع فعال یافت نشد؛ برای ایجاد پرونده از بخش مراجعان اقدام کنید.':undefined,fields:[fieldAt('bookingQ',b.site.id,'جستجوی نام مراجع برای رزرو')],actions:[read('جستجوی مراجع برای رزرو','bookingSearch',{q:val('bookingQ',b.site.id)})],choices:(b.records||[]).filter(x=>x.state==='active').map(x=>choice(x,x.displayName,'bookingRecord',b.record?.id))});break
    case 'service':add({title:'انتخاب خدمت',empty:!b.services?.length?'خدمت فعال وجود ندارد.':undefined,choices:(b.services||[]).map(x=>choice(x,x.name,'bookingService',b.service?.id))});break
    case 'provider':{
      const svc=b.service,allowed=svc.durationsMinutes,raw=Number(val('duration',svc.id)),duration=allowed.includes(raw)?raw:allowed[0]
      const range={from:latinDigits(val('from',svc.id)),to:latinDigits(val('to',svc.id))}
      add({title:'مدت و بازه جستجو',text:'حداکثر ۱۵ روز میلادی؛ منطقه زمانی '+b.site.timezone,fields:[fieldAt('from',svc.id,'از تاریخ جستجوی نوبت (میلادی)'),fieldAt('to',svc.id,'تا تاریخ جستجوی نوبت (میلادی)')],choices:allowed.map(n=>({id:String(n),label:n+' دقیقه',selected:n===duration,press:()=>f.set(at('duration',svc.id),String(n))}))})
      add({title:b.candidateSource==='shifts'?'درمانگران دارای شیفت مجاز':'درمانگران واجد شرایط خدمت',text:b.candidateSource==='shifts'?'صلاحیت خدمت و ظرفیت در بررسی زمان آزاد توسط سرور مشخص می‌شود.':undefined,empty:!b.candidateIds?.length?'درمانگر مجاز برای بررسی زمان یافت نشد.':undefined,actions:(b.candidateIds||[]).map(id=>read('بررسی زمان آزاد · '+(b.providerLabels?.[id]||'درمانگر '+short(id)),'bookingPreview',{practitionerId:id,duration,range}))});break
    }
    case 'slots':{
      const k=b.service.id,kind=formVal('recurrence',k,'one'),count=Number(latinDigits(formVal('recurrenceCount',k,'2')))
      add({title:'نوع رزرو',text:'برای سری، همه زمان‌ها باید در بازه ظرفیت دریافتی و در ساعت محلی یکسان موجود باشند؛ سرور سری را اتمیک بررسی می‌کند.',choices:Object.entries(recurrenceLabels).map(([id,label])=>({id,label,selected:id===kind,press:()=>f.set(at('recurrence',k),id)})),fields:kind!=='one'?[formField('recurrenceCount',k,'تعداد جلسات (۲ تا ۱۲)','2',true)]:[]})
      add({title:'زمان‌های آزاد پیشنهادی سرور',text:'پیشنهاد ظرفیت قطعی نیست و زمان برای شما نگه داشته نمی‌شود.',empty:!b.preview.windows.length?'زمان آزادی یافت نشد؛ بازه یا درمانگر را تغییر دهید.':undefined,choices:b.preview.windows.map(w=>({id:w.startsAt,label:displayWindow(w,b.site.timezone),press:()=>void c.domainRead({kind:'bookingReview',startsAt:w.startsAt,...(kind!=='one'?{recurrence:{kind,count}}:{})}),page:'booking'}))});break
    }
    case 'review':add({title:'مرور نهایی رزرو',hero:true,text:[b.record.displayName,b.site.name,b.service.name,b.providerLabels?.[b.preview.practitionerId]||'درمانگر '+short(b.preview.practitionerId),displayDay(b.review.localDate)+' · '+b.review.localTime,b.review.durationMinutes+' دقیقه · '+b.site.timezone,...(b.series?[recurrenceLabels[b.series.recurrence.kind]+' · '+b.series.slots.length+' نوبت',...b.series.slots.map(slot=>displayDay(slot.localDate)+' · '+slot.localTime)]:[]),'هزینه در این مرحله قطعی نیست؛ صورتحساب سرور جداگانه است.'].join('\n'),actions:writes([command(b.series?'ثبت نهایی همه نوبت‌ها':'ثبت نهایی نوبت','bookReviewed')])});break
    case 'success':add({title:b.results?.length>1?'سری نوبت ثبت شد':'نوبت ثبت شد',hero:true,text:[b.result.service.name,b.result.site.name,...(b.results||[b.result]).map(x=>timeText(x)+' · '+short(x.id)+' · '+(apptLabels[x.state]||x.state))].join('\n'),actions:[...(financial&&!(b.results?.length>1)?[read('هزینه و پرداخت نوبت جدید','bookingCheckout')]:[]),read('مشاهده تقویم','agenda',{range}),restart]});break
   }
  }
 }
 page='workspace'
 if(staff||financial)add({title:'محیط کاری و خدمت',text:'فقط شعبه‌ها و مراجعان مجاز همین محیط.',actions:[read('شعبه‌های مجاز','sites')]})
 if((staff||financial)&&d.sites)add({title:'شعبه و مطب',empty:!d.sites.length?'شعبه مجاز وجود ندارد.':undefined,choices:d.sites.map(site=>choice(site,site.name,'site',d.site?.id))})
 if(ctx.role==='M'||therapist){
  add({title:'تنظیمات محیط کاری',text:'مدیر دارای اختیار یا مالک مطب مستقل؛ سرور اختیار و نسخه فعلی را کنترل می‌کند.',actions:[read('دریافت تنظیمات محیط کاری','workspaceSettings')]})
  const w=d.workspaceSettings
  if(w&&(ctx.role==='M'||w.kind==='private_practice')){
   if(!ctx.siteId){
    add({title:'نام محیط کاری',text:w.name,fields:[formField('workspaceName',w.id,'نام جدید محیط کاری',w.name)],actions:[read('مرور تغییر نام محیط','workspaceRenameReview',{name:formVal('workspaceName',w.id,w.name)})]})
    add({title:'افزودن شعبه یا محل خدمت',fields:[formField('siteNewName',w.id,'نام شعبه',''),formField('siteNewZone',w.id,'منطقه زمانی IANA','Asia/Tehran')],choices:['physical','online'].map(x=>({id:'site-kind-'+x,label:x==='physical'?'حضوری':'آنلاین',selected:formVal('siteNewKind',w.id,'physical')===x,press:()=>f.set(at('siteNewKind',w.id),x)})),actions:[read('مرور ایجاد شعبه','siteCreateReview',{name:formVal('siteNewName',w.id,''),timezone:formVal('siteNewZone',w.id,'Asia/Tehran'),locationType:formVal('siteNewKind',w.id,'physical')})]})
   }
   for(const site of d.sites||[])add({id:'site-config-'+site.id,title:'تنظیمات '+site.name,text:(site.locationType==='physical'?'حضوری':'آنلاین')+' · '+site.timezone+' · تغییر منطقه زمانی و نوع محل فعلاً غیرفعال است.',fields:[formField('siteRename',site.id,'نام جدید شعبه',site.name)],actions:[read('مرور تغییر نام شعبه','siteRenameReview',{id:site.id,name:formVal('siteRename',site.id,site.name)})]})
  }
  const r=d.adminReview
  if(['workspaceRename','siteCreate','siteRename'].includes(r?.kind))add({title:'مرور تنظیمات (هنوز ثبت نشده)',hero:true,text:r.kind==='siteCreate'?r.body.name+' · '+r.body.timezone+' · '+(r.body.locationType==='physical'?'حضوری':'آنلاین'):r.name,actions:[...writes([command('تأیید و ثبت تنظیمات',reviewCommands[r.kind])]),cancelReview('workspace')]})
 }
 if(ctx.role==='M'){
  add({title:'اعضای کلینیک',text:'فقط اعضای قابل مشاهده در محدوده مجاز. برای تغییر دسترسی ابتدا شعبه‌های مجاز را دریافت کنید.',actions:[read('دریافت اعضای کلینیک','memberships'),read('شعبه‌های مجاز','sites')]})
  const key='invite:'+ctx.workspaceId,inviteSite=(d.sites||[]).find(x=>x.id===formVal('inviteSite',key)),inviteRole=formVal('inviteRole',key,'R'),inviteAction=formVal('inviteAction',key,'')
  add({title:'دعوت عضو آزمایشی',text:'دعوت فقط برای شناسه fixture-… و نقش پذیرش یا درمانگر است. پذیرش دعوت با حساب همان گیرنده انجام می‌شود؛ دعوت به معنی عضویت فعال نیست. مجوز پایه: مشاهده محیط کاری.',fields:[formField('inviteRecipient',key,'شناسه آزمایشی گیرنده','fixture-')],choices:[...(d.sites||[]).map(x=>({id:'invite:'+x.id,label:'شعبه دعوت: '+x.name,selected:inviteSite?.id===x.id,press:()=>f.set(at('inviteSite',key),x.id)})),...['R','T'].map(x=>({id:'role:'+x,label:x==='R'?'نقش پذیرش':'نقش درمانگر',selected:inviteRole===x,press:()=>f.set(at('inviteRole',key),x)})),...['',...Object.keys(inviteActionLabels)].map(x=>({id:'invite-action:'+x,label:x?'مجوز اضافی: '+inviteActionLabels[x]:'بدون مجوز اضافی',selected:inviteAction===x,press:()=>f.set(at('inviteAction',key),x)}))],actions:inviteSite?[read('مرور دعوت عضو','inviteReview',{siteId:inviteSite.id,role:inviteRole,recipient:formVal('inviteRecipient',key,'fixture-'),...(inviteAction?{actionId:inviteAction}:{})})]:[read('شعبه‌های مجاز','sites')]})
  if(d.lastInvite)add({title:'آخرین دعوت آزمایشی',text:'شناسه: '+d.lastInvite.id+'\nوضعیت: '+d.lastInvite.state+' · انقضا: '+d.lastInvite.expiresAt+'\nشناسه دعوت را به گیرنده آزمایشی بدهید؛ توکن فقط از صندوق تحویل آزمایشی معتبر دریافت می‌شود.',actions:d.lastInvite.state==='pending'?[read('مرور لغو دعوت','revokeInviteReview')]:[]})
  if(d.memberships){
   const selected=d.memberships.find(m=>m.id===v.adminMemberId)
   add({title:'فهرست اعضا',empty:!d.memberships.length?'عضوی یافت نشد.':undefined,choices:d.memberships.map(m=>({id:m.id,label:m.displayName+' · '+(m.status==='active'?'فعال':m.status),selected:m.id===selected?.id,press:()=>{if(d.adminReview)void c.domainRead({kind:'adminReviewCancel'});f.set('adminMemberId',m.id);f.set('adminSiteId','');f.set('adminPermission','')}}))})
   if(selected){
    const sites=(d.sites||[]).filter(site=>selected.siteIds.includes(site.id)),site=sites.find(x=>x.id===v.adminSiteId)
    add({title:selected.displayName+' · '+short(selected.id),status:selected.status==='active'?'فعال':selected.status,text:'شعبه‌های قابل مشاهده: '+(sites.map(x=>x.name).join('، ')||'—'),choices:sites.map(x=>({id:x.id,label:'شعبه عضو: '+x.name,selected:x.id===site?.id,press:()=>{if(d.adminReview)void c.domainRead({kind:'adminReviewCancel'});f.set('adminSiteId',x.id);f.set('adminPermission','')}}))})
    if(selected.status==='active'&&!ctx.siteId)add({title:'لغو کامل عضویت · '+selected.displayName,text:'لغو کل رابطه همکاری و دسترسی‌ها، نه فقط یک شعبه. سرور مالک، خودِ مدیر و نقش‌های محافظت‌شده را رد می‌کند.',actions:Object.entries(revokeLabels).map(([reason,label])=>read('مرور لغو: '+label,'revokeMemberReview',{id:selected.id,reason}))})
    if(selected.status==='active'&&!ctx.siteId&&site){
     const key=selected.id+':'+site.id,actionId=delegatedActions.find(x=>x===v.adminPermission)
     const auth=d.memberAuthority?.id===selected.id&&d.memberAuthority?.siteId===site.id?d.memberAuthority:undefined
     add({title:'دسترسی‌های فعلی · '+site.name,text:auth?'نقش: '+auth.roles.map(x=>x==='T'?'درمانگر':'پذیرش').join('، ')+'\nمجوزهای فعال: '+(auth.effectiveActionIds.map(x=>permissionLabels[x]||x).join('، ')||'—'):'ابتدا مجوزهای فعلی در همین شعبه را از سرور دریافت کنید.',actions:[read('مشاهده مجوزهای فعلی','membershipAuthority',{id:selected.id,siteId:site.id})]})
     if(auth){const a=auth.actions.find(x=>x.actionId===actionId)
      add({title:'درخواست تغییر دسترسی · '+site.name,text:'فقط تغییر مجاز در همین شعبه. مجوز سراسری از اینجا قابل تغییر نیست؛ سرور اختیار و revision را دوباره بررسی می‌کند.',choices:auth.actions.map(x=>({id:x.actionId,label:(permissionLabels[x.actionId]||x.actionId)+' · '+({none:'ندارد',site:'شعبه',workspace:'سراسری'}[x.scope]),selected:x.actionId===actionId,press:()=>{if(d.adminReview)void c.domainRead({kind:'adminReviewCancel'});f.set('adminPermission',x.actionId)}})),
        fields:[fieldAt('permissionReason',key,'دلیل تغییر دسترسی (آزمایشی)')],actions:[...(a?.canGrant?[read('مرور اعطای دسترسی','permissionReview',{id:selected.id,siteId:site.id,actionId,mode:'grant',reason:val('permissionReason',key)})]:[]),...(a?.canRevoke?[read('مرور لغو دسترسی','permissionReview',{id:selected.id,siteId:site.id,actionId,mode:'revoke',reason:val('permissionReason',key)})]:[])]})
     }
    }
   }
  }
  if(['inviteMember','revokeMember','revokeInvite'].includes(d.adminReview?.kind)){const r=d.adminReview
   add({title:r.kind==='inviteMember'?'مرور دعوت عضو (هنوز ثبت نشده)':r.kind==='revokeMember'?'مرور لغو کامل عضویت':'مرور لغو دعوت',hero:true,text:r.kind==='inviteMember'?r.body.recipient+' · '+(r.body.role==='R'?'پذیرش':'درمانگر')+' · '+r.siteName+'\nمجوز پایه مشاهده محیط کاری'+(r.body.actionIds[1]?' · '+inviteActionLabels[r.body.actionIds[1]]:''):r.kind==='revokeMember'?r.displayName+' · '+revokeLabels[r.body.reason]+'\nاین عمل دسترسی‌های عضویت در کل کلینیک را لغو می‌کند.':'دعوت '+r.id+' لغو می‌شود.',actions:[...writes([command(r.kind==='inviteMember'?'تأیید دعوت عضو':r.kind==='revokeMember'?'تأیید لغو کامل عضویت':'تأیید لغو دعوت',reviewCommands[r.kind])]),action('انصراف',()=>void c.domainRead({kind:'adminReviewCancel'}),'workspace')]})
  }
  if(d.adminReview?.kind==='permissions'){const r=d.adminReview,grants=r.body.grantActionIds||[],revokes=r.body.revokeActionIds||[]
   add({title:'مرور تغییر دسترسی (هنوز ثبت نشده)',hero:true,text:r.displayName+' · '+r.siteName+'\n'+[...grants.map(x=>'اعطا: '+permissionLabels[x]),...revokes.map(x=>'لغو: '+permissionLabels[x])].join('، ')+'\nدلیل: '+r.body.reason+'\nاین مرور به معنای مجاز بودن یا ثبت تغییر نیست.',actions:[...writes([command('تأیید درخواست تغییر دسترسی','permissionReviewed')]),action('انصراف',()=>void c.domainRead({kind:'adminReviewCancel'}),'workspace')]})
  }
 }
 if(staff&&d.site)add({title:'شعبه انتخاب‌شده: '+d.site.name,text:d.site.timezone,fields:[field('q','جستجوی نام مراجع آزمایشی')],actions:[read('مراجعان این شعبه','records',{q:v.q}),read('پرونده‌های بایگانی‌شده','records',{q:v.q,archived:true}),read('خدمت‌های این شعبه','services'),read('شیفت‌های مجاز','shifts')]})
 if(ctx.role==='F'&&d.site)add({title:d.site.name,actions:[read('خدمت‌های مجاز','services')]})
 if(staff&&d.site)add({title:'مراجع جدید آزمایشی',text:'ثبت در همین شعبه و محیط کاری؛ تاریخ تولد یا سن گزارش‌شده همراه تاریخ ثبت را انتخاب کنید، نه هر دو. اطلاعات واقعی وارد نکنید.',fields:[fieldAt('recordName',d.site.id,'نام مراجع آزمایشی'),...identityForm(d.site.id,'createRecord')],actions:writes([command('ایجاد پرونده','createRecord',{name:val('recordName',d.site.id),...identityValues(d.site.id,'createRecord')})])})
 if(d.records)add({title:d.recordsArchived?'فهرست پرونده‌های بایگانی‌شده':'فهرست مراجعان مجاز',empty:!d.records.length?'نتیجه‌ای یافت نشد.':undefined,choices:d.records.map(r=>choice(r,r.displayName,'record',d.record?.id))})
 if(patient){page='account';add({title:'پرونده من',text:'فقط اطلاعات اداری مجاز این پرونده.',actions:[read('پرونده خودم','ownRecord')]})}
 if(d.record){
  add({title:'پرونده: '+d.record.displayName,text:[d.record.state==='archived'?'بایگانی‌شده':'فعال',d.record.reportedAgeMonths!==undefined?d.record.reportedAgeMonths+' ماه':undefined,d.record.birthDate,d.record.contact].filter(Boolean).join(' · '),actions:therapist?[read('پرونده‌های درمانی مجاز','cases'),read('برنامه‌های منتشرشده','plans'),read('خلاصه پیشرفت','progress',{range})]:[]})
  if(staff){
   const rec=d.record,k=rec.id,restore=rec.state==='archived',reasonLabels={administrative:'اداری',patient_request:'درخواست بیمار',correction:'اصلاح',other:'سایر'},reason=formVal('lifecycleReason',k,'administrative')
   add({title:restore?'بازگردانی پرونده':'بایگانی پرونده',text:restore?'بازگردانی فقط وضعیت پرونده را تغییر می‌دهد؛ نوبت و برنامه قبلی دوباره ایجاد نمی‌شود.':'بایگانی سوابق، نوبت، برنامه و بدهی پیشین را حذف یا لغو نمی‌کند. رزرو و تجویز جدید متوقف می‌شوند. فقط با اختیار سرور برای تمام شعب مرتبط.',
    choices:Object.entries(reasonLabels).map(([id,label])=>({id,label,selected:reason===id,press:()=>{if(d.adminReview)void c.domainRead({kind:'adminReviewCancel'});f.set(at('lifecycleReason',k),id)}})),
    actions:[read(restore?'مرور بازگردانی':'مرور اثر بایگانی','recordLifecycleReview',{reason})]})
   const review=d.adminReview
   if(review?.kind==='recordLifecycle'&&review.impact.id===rec.id){
    const x=review.impact
    add({title:restore?'مرور نهایی بازگردانی':'مرور نهایی بایگانی',hero:true,text:'نوبت باز: '+x.openAppointments+' · درخواست در انتظار: '+x.pendingRequests+' · برنامه باز: '+x.openPlans+' · مالی تسویه‌نشده/نیازمند بررسی: '+x.unsettledCharges+'\nعلت: '+reasonLabels[review.reason]+'\nبا تأیید، فقط وضعیت پرونده تغییر می‌کند؛ تعهدهای باز بدون تغییر می‌مانند.',
      actions:[...writes([command(restore?'تأیید بازگردانی پرونده':'تأیید بایگانی پرونده','recordLifecycleReviewed')]),read('انصراف از مرور','adminReviewCancel')]})
   }
  }
  if(staff&&d.record.state==='active'){
   const rec=d.record,k=rec.id,list=d.recordInvitations
   add({title:'دعوت و دسترسی بیمار / همراه',text:'دعوت به معنی ایجاد حساب یا دسترسی نیست؛ گیرنده باید دعوت را بپذیرد و فرد مستقل مجاز آن را بررسی کند.',actions:[read('مشاهده دعوت‌های خودم','recordAccessInvitations')]})
   if(list?.recordId===k){
    const accessKind=formVal('patientAccessKind',k,'self'),scope=formVal('patientAccessScope',k,'identity')
    add({title:'دعوت جدید آزمایشی',text:'فقط شناسه fixture-* و حداقل دسترسی لازم؛ هیچ شماره یا اطلاعات واقعی وارد نکنید.',fields:[formField('patientAccessRecipient',k,'شناسه آزمایشی گیرنده','fixture-')],choices:[
      ...Object.entries(accessKindLabels).map(([id,label])=>({id:'kind-'+id,label,selected:id===accessKind,press:()=>{if(d.adminReview)void c.domainRead({kind:'adminReviewCancel'});f.set(at('patientAccessKind',k),id)}})),
      ...Object.entries(patientAccessScopes).map(([id,acts])=>({id:'scope-'+id,label:id==='identity'?'فقط هویت پرونده':'هویت و مدیریت درخواست نوبت',selected:id===scope,press:()=>{if(d.adminReview)void c.domainRead({kind:'adminReviewCancel'});f.set(at('patientAccessScope',k),id)}}))],
     actions:[read('مرور دعوت بیمار / همراه','patientAccessInviteReview',{recipient:formVal('patientAccessRecipient',k,'fixture-').trim(),accessKind,scope})]})
    add({title:'دعوت‌های صادرشده توسط شما',empty:!list.items.length?'دعوتی ثبت نشده است.':undefined})
    for(const inv of list.items)add({id:'patient-invitation-'+inv.id,title:accessKindLabels[inv.kind]+' · '+accessStateLabels[inv.state],text:'شناسه دعوت: '+inv.id+'\nانقضا: '+inv.expiresAt+'\nمجوزها: '+describeAccess(inv.actionIds),actions:inv.canRevoke?[read('مرور لغو دعوت','patientAccessRevokeInviteReview',{id:inv.id})]:[]})
    const r=d.adminReview
    if(r?.kind==='patientAccessInvite'||r?.kind==='patientAccessRevokeInvite')add({title:r.kind==='patientAccessInvite'?'مرور نهایی دعوت آزمایشی':'مرور لغو دعوت بیمار / همراه',hero:true,text:r.kind==='patientAccessInvite'?rec.displayName+' · '+r.body.recipient+' · '+accessKindLabels[r.body.kind]+'\nمجوزها: '+describeAccess(r.body.actionIds)+'\nتا بررسی مستقل، دسترسی فعال نیست.':'دعوت '+r.invitation.id+' لغو می‌شود؛ هیچ دسترسی فعال حذف نمی‌شود.',actions:[...writes([command(r.kind==='patientAccessInvite'?'ثبت دعوت بیمار / همراه':'تأیید لغو دعوت',reviewCommands[r.kind])]),action('انصراف',()=>void c.domainRead({kind:'adminReviewCancel'}),'workspace')]})
   }
  }
  if(staff&&d.record.state==='active')add({title:'ویرایش اداری پرونده',text:'فقط فیلدهایی را پر کنید که قصد اصلاحشان را دارید. تاریخ تولد یا سن و تاریخ گزارش؛ تماس تنها fixture-* و نه اطلاعات واقعی.',fields:[fieldAt('updateName',d.record.id,'نام جدید آزمایشی (اختیاری)'),...identityForm(d.record.id,'updateRecord')],actions:writes([command('ذخیره اطلاعات پرونده','updateRecord',{name:val('updateName',d.record.id),...identityValues(d.record.id,'updateRecord')})])})
  if(therapist&&d.record.state==='active')add({title:'ایجاد پرونده درمانی',text:'دسترسی درمانی مستقل بر اساس انتساب تأییدشده سرور.',fields:[fieldAt('caseCategory',d.record.id,'دسته درمان')],actions:writes([command('ایجاد پرونده درمانی','createCase',{category:val('caseCategory',d.record.id)})])})
 }
 if(staff){
  page='account'
  add({title:'بررسی مستقل دعوت بیمار و همراه',text:'فقط بررسی‌های مجاز این محیط کاری؛ صادرکننده و گیرنده دعوت نمی‌توانند آن را تأیید کنند. مدرک صرفاً از اپراتور fixture تأمین می‌شود.',actions:[read('مشاهده صف بررسی مستقل','accessReviewQueue')]})
  if(d.accessReviews){
   add({title:'صف بررسی مستقل',empty:!d.accessReviews.length?'بررسی مجازی برای شما وجود ندارد.':undefined})
   for(const item of d.accessReviews){
    const k=item.id,e=item.evidence,g=item.grant
    const actions=[]
    if(item.state==='pending'&&e)actions.push(read('مرور تصمیم مستقل','identityDecisionReview',{id:k,reason:formVal('identityReason',k)}))
    if(item.canGrant)actions.push(read('مرور اعطای دسترسی','identityGrantReview',{id:k,reason:''}))
    if(g?.canRevoke)actions.push(read('مرور لغو دسترسی','identityRevokeGrantReview',{id:k,reason:formVal('identityReason',k)}))
    add({id:'access-review-'+k,title:'پرونده '+short(item.recordId)+' · '+accessKindLabels[item.kind],status:accessStateLabels[item.state],
     text:['بررسی '+short(k),'دعوت '+short(item.invitationId),'مجوزهای دقیق: '+describeAccess(item.actionIds),item.state==='pending'?(e?'مدرک اپراتور آزمایشی: '+(e.decision==='approve'?'تأیید':'رد'):'مدرک معتبر آزمایشی هنوز آماده نیست.'):undefined,g?'دسترسی: '+accessStateLabels[g.state]:undefined].filter(Boolean).join('\n'),
     fields:(e||g?.canRevoke)?[formField('identityReason',k,'دلیل تصمیم یا لغو (آزمایشی)')]:undefined,actions})
   }
   const r=d.adminReview
   if(r&&['identityDecision','identityGrant','identityRevokeGrant'].includes(r.kind))add({title:r.kind==='identityDecision'?'مرور تصمیم مستقل':r.kind==='identityGrant'?'مرور اعطای محدود دسترسی':'مرور لغو دسترسی',hero:true,text:['پرونده '+short(r.item.recordId),accessKindLabels[r.item.kind],describeAccess(r.item.actionIds),r.kind==='identityDecision'?'تصمیم: '+(r.item.evidence.decision==='approve'?'تأیید':'رد')+'؛ دسترسی هنوز اعطا نمی‌شود.':r.kind==='identityGrant'?'تنها همین مجوزهای دعوت پس از بررسی سرور اعطا می‌شوند.':'دسترسی و نشست‌های وابسته لغو می‌شوند.',r.reason].filter(Boolean).join('\n'),actions:[...writes([command('تأیید و ثبت',reviewCommands[r.kind])]),action('انصراف',()=>void c.domainRead({kind:'adminReviewCancel'}),'account')]})
  }
 }
 page='workspace'
 if(d.services)add({title:'خدمات قابل انتخاب',empty:!d.services.length?'خدمت فعالی وجود ندارد.':undefined,choices:d.services.map(svc=>choice(svc,svc.name+' · '+short(svc.id),'service',d.service?.id))})
 if(staff&&d.service)add({title:'خدمت انتخاب‌شده: '+d.service.name,text:'مدت‌های مجاز: '+d.service.durationsMinutes.join('، ')+' دقیقه',fields:[field('duration','مدت جلسه (دقیقه)',true)],actions:[read('درمانگران واجد شرایط','providers')]})
 if(d.providers)add({title:'درمانگران مجاز خدمت',empty:!d.providers.length?'درمانگر فعالی برای این خدمت وجود ندارد.':undefined,text:'شناسه‌های برگردانده‌شده سرور: '+d.providers.filter(p=>!p.revokedAt).map(p=>short(p.practitionerId)).join('، '),actions:d.record?d.providers.filter(p=>!p.revokedAt).map(p=>read('بررسی ظرفیت رزرو · '+short(p.practitionerId),'preview',{purpose:'book',practitionerId:p.practitionerId,duration:Number(v.duration),range})):[]})

 if(therapist){
  add({title:'پروفایل حرفه‌ای من',text:'عنوان حرفه‌ای تأییدشده تغییرپذیر نیست؛ فقط تخصص‌ها را ویرایش کنید.',actions:[read('دریافت پروفایل خودم','ownProfile')]})
  if(d.profile){const p=d.profile,raw=formVal('specialties',p.id,p.specialties.join('، '))
   add({title:p.displayName,text:'عنوان حرفه‌ای: '+p.profession,fields:[formField('specialties',p.id,'تخصص‌ها، جداشده با کاما',p.specialties.join('، '))],actions:[read('مرور تغییر تخصص‌ها','profileReview',{specialties:specials(raw)})]})
  }
 }
 if((ctx.role==='M'||therapist)&&d.site){
  add({title:'مدیریت کاتالوگ خدمات',text:'فقط مدیر مجاز یا مالک مطب مستقل؛ شامل خدمات غیرفعال.',actions:[read('دریافت کاتالوگ مدیریتی','adminServices')]})
  if(d.adminServices){
   const k=d.site.id,modality=formVal('catalogModality',k,'in_person')
   add({title:'خدمت جدید آزمایشی',fields:[formField('catalogName',k,'نام خدمت'),formField('catalogCategory',k,'دسته خدمت'),formField('catalogDurations',k,'مدت‌های مجاز با کاما','30,45,60')],choices:[{id:'in_person',label:'حضوری',selected:modality==='in_person',press:()=>f.set(at('catalogModality',k),'in_person')},{id:'online',label:'آنلاین',selected:modality==='online',press:()=>f.set(at('catalogModality',k),'online')}],actions:[read('مرور ایجاد خدمت','serviceCreateReview',{name:formVal('catalogName',k),category:formVal('catalogCategory',k),modality,durationsMinutes:durations(formVal('catalogDurations',k,'30,45,60'))})]})
   add({title:'کاتالوگ مدیریتی',empty:!d.adminServices.length?'خدمتی ثبت نشده است.':undefined,choices:d.adminServices.map(x=>choice(x,x.name+' · '+(x.active?'فعال':'غیرفعال'),'adminService',d.adminService?.id))})
  }
  if(d.adminService){const x=d.adminService,k=x.id,active=formVal('catalogActive',k,x.active?'yes':'no')==='yes'
   add({title:'ویرایش خدمت: '+x.name,text:x.modality==='in_person'?'حضوری':'آنلاین',fields:[formField('catalogName',k,'نام خدمت',x.name),formField('catalogDurations',k,'مدت‌های مجاز با کاما',x.durationsMinutes.join(','))],choices:[{id:'yes',label:'فعال',selected:active,press:()=>f.set(at('catalogActive',k),'yes')},{id:'no',label:'غیرفعال',selected:!active,press:()=>f.set(at('catalogActive',k),'no')}],actions:[read('بررسی اثر تغییر خدمت','serviceUpdateReview',{id:k,name:formVal('catalogName',k,x.name),durationsMinutes:durations(formVal('catalogDurations',k,x.durationsMinutes.join(','))),active}),read('انتساب‌های درمانگر این خدمت','adminProviders'),...(x.active?[read('درمانگران واجد شرایط انتساب','providerCandidates')]:[])]})
  }
  if(d.providerCandidates&&d.adminService?.active)add({title:'درمانگران واجد شرایط انتساب',empty:!d.providerCandidates.length?'درمانگر واجد شرایط بدون انتساب یافت نشد.':undefined,actions:d.providerCandidates.map(x=>read('مرور انتساب '+x.label,'providerAssignReview',{id:x.id}))})
  for(const p of d.adminProviders||[])add({title:'انتساب درمانگر · '+short(p.practitionerId),text:p.revokedAt?'لغو شده':p.startsAt,actions:p.revokedAt?[]:[read('بررسی اثر لغو انتساب','providerRevokeReview',{id:p.id})]})
 }
 if(d.adminReview?.kind==='providerAssign'){const r=d.adminReview
  add({title:'مرور انتساب درمانگر (هنوز ثبت نشده)',hero:true,text:[d.adminService?.name,r.label,d.site?.name,'شروع انتساب: '+r.body.startsAt].filter(Boolean).join('\n'),actions:[...writes([command('تأیید انتساب درمانگر','providerAssignReviewed')]),cancelReview('workspace')]})
 }
 if(['profile','serviceCreate','serviceUpdate','providerRevoke'].includes(d.adminReview?.kind)){
   const r=d.adminReview,impact=r.impact,canApply=!impact||(impact.canApply&&impact.affectedCount===0&&!impact.hasPendingRequests)
   const text=r.kind==='profile'?'تخصص‌ها: '+(r.body.specialties.join('، ')||'هیچ تخصصی')+'\nعنوان حرفه‌ای بدون تغییر: '+r.body.profession:r.kind==='providerRevoke'?'لغو انتساب · '+short(r.id):[r.body.name,r.body.durationsMinutes.join('، ')+' دقیقه',r.kind==='serviceCreate'?r.body.category+' · '+(r.body.modality==='in_person'?'حضوری':'آنلاین'):r.body.active?'فعال':'غیرفعال'].join('\n')
   add({title:'مرور نهایی (هنوز ثبت نشده)',hero:true,text:text+(impact?'\nاثر تخمینی: '+impact.affectedCount+' نوبت'+(impact.hasPendingRequests?' · درخواست در انتظار':'')+'\n'+(canApply?'سرور اثر را هنگام ثبت مجدداً بررسی می‌کند.':'فعلاً قابل اعمال نیست؛ تعارض‌ها را ابتدا برطرف کنید.'):'') ,actions:[...(canApply?writes([command('تأیید و ثبت تغییر',reviewCommands[r.kind])]):[]),cancelReview('workspace')]})
 }
 page='schedule'
 if(d.adminReview?.kind==='seriesReschedule'){const r=d.adminReview
  add({title:'مرور تغییر سری (هنوز ثبت نشده)',hero:true,text:(r.impact.canApply?'بررسی اولیه موفق؛ سرور هنگام ثبت دوباره ظرفیت و فهرست را کنترل می‌کند.':'تعارض ظرفیت؛ هیچ تغییر قابل ثبت نیست.')+'\n'+r.impact.items.length+' نوبت آینده\n'+r.impact.items.map(x=>fullWindow(x,r.body.slot.timezone)+' → '+fullWindow({startsAt:x.proposedStartsAt,endsAt:x.proposedEndsAt},r.body.slot.timezone)).join('\n'),actions:[...(r.impact.canApply?writes([command('تأیید تغییر همه نوبت‌های بررسی‌شده','seriesRescheduleReviewed')]):[]),cancelReview('schedule')]})
 }
 if(d.preview){
  const series=d.preview.purpose==='reschedule'&&d.agenda?.find(x=>x.id===d.preview.targetId&&x.seriesId&&x.seriesRevision)
  if(series)add({title:'پیش‌نمایش تغییر سری نوبت',text:'زمان پیشنهادی هر عضو سری و تعارض ظرفیت پیش از تأیید نمایش داده می‌شود.',actions:d.preview.windows.flatMap(w=>[read('مرور تغییر این و بعدی‌ها · '+windowText(w),'seriesRescheduleReview',{startsAt:w.startsAt,scope:'later'}),read('مرور تغییر همه آینده سری · '+windowText(w),'seriesRescheduleReview',{startsAt:w.startsAt,scope:'all'})])})
  add({title:'زمان‌های آزاد پیشنهادی سرور',text:'نتیجه بررسی ظرفیت قطعی نیست؛ تنها پس از پاسخ موفق ثبت نوبت، رزرو انجام شده است.',empty:!d.preview.windows.length?'زمانی متناسب یافت نشد.':undefined,actions:writes(d.preview.windows.map(w=>command((d.preview.purpose==='book'?'رزرو':d.preview.purpose==='approve'?'تأیید درخواست':'ثبت تغییر')+' · '+windowText(w),d.preview.purpose==='book'?'book':d.preview.purpose==='approve'?'approveSlot':'reschedule',{startsAt:w.startsAt})))})
 }
 if(staff&&d.site)add({title:'مدیریت شیفت · '+d.site.name,text:'زمان‌ها به وقت شعبه '+d.site.timezone+' هستند.',actions:[read('دریافت شیفت‌های مجاز','shifts'),action('انتخاب خدمت و درمانگر',()=>{},'workspace')]})
 if(d.shifts){
  add({title:'شیفت‌های مجاز',empty:!d.shifts.length?'شیفتی یافت نشد.':undefined})
  const shiftFields=(key,x={})=>[formField('shiftDay',key,'روز هفته ISO (۱ دوشنبه تا ۷ یکشنبه)',x.weekday??1,true),formField('shiftStart',key,'شروع ساعت محلی HH:mm',x.localStart||'09:00'),formField('shiftEnd',key,'پایان ساعت محلی HH:mm',x.localEnd||'12:00'),formField('shiftFrom',key,'تاریخ شروع میلادی',x.effectiveFrom||localDay(d.site.timezone)),formField('shiftTo',key,'تاریخ پایان میلادی (اختیاری)',x.effectiveTo||'')]
  const shiftValue=(key,x={})=>({weekday:Number(latinDigits(formVal('shiftDay',key,x.weekday??1))),localStart:formVal('shiftStart',key,x.localStart||'09:00'),localEnd:formVal('shiftEnd',key,x.localEnd||'12:00'),effectiveFrom:formVal('shiftFrom',key,x.effectiveFrom||localDay(d.site.timezone)),effectiveTo:formVal('shiftTo',key,x.effectiveTo||'')})
  for(const x of d.shifts)add({title:weekdaysLabel([x.weekday])+' · '+short(x.practitionerId),text:x.localStart+' تا '+x.localEnd+' · '+x.effectiveFrom+' تا '+(x.effectiveTo||'بدون پایان'),fields:shiftFields(x.id,x),actions:[read('پیش‌نمایش اثر تغییر شیفت','shiftUpdateReview',{id:x.id,...shiftValue(x.id,x)})]})
  const candidateIds=[...new Set([...d.shifts.map(x=>x.practitionerId),...(d.providers||[]).filter(x=>x.siteId===d.site.id&&!x.revokedAt).map(x=>x.practitionerId)])]
  for(const id of candidateIds){const key='new:'+d.site.id+':'+id;add({title:'شیفت جدید · درمانگر '+short(id),fields:shiftFields(key),actions:[read('مرور شیفت جدید','shiftCreateReview',{practitionerId:id,...shiftValue(key)})]})}
  if(!candidateIds.length)add({title:'افزودن شیفت',text:'ابتدا در بخش محیط کاری، خدمت و درمانگر واجد شرایط همین شعبه را از سرور دریافت کنید.'})
 }
 if(['shiftCreate','shiftUpdate'].includes(d.adminReview?.kind)){const r=d.adminReview,b=r.body,blocked=r.kind==='shiftUpdate'&&(!r.impact.canApply||r.impact.affectedCount!==0)
  add({title:'مرور شیفت (هنوز ثبت نشده)',hero:true,text:weekdaysLabel([b.weekday])+' · '+b.localStart+' تا '+b.localEnd+'\n'+b.effectiveFrom+' تا '+(b.effectiveTo||'بدون پایان')+' · '+d.site.name+'\n'+(r.kind==='shiftUpdate'?'نوبت‌های متاثر: '+r.impact.affectedCount+(blocked?' · تغییر مسدود است.':' · پیش‌نمایش بدون اثر؛ هنگام ثبت دوباره بررسی می‌شود.'):'شیفت جدید؛ سرور در زمان ثبت تداخل و مجوز را بررسی می‌کند.'),actions:[...(!blocked?writes([command('تأیید و ذخیره شیفت',reviewCommands[r.kind])]):[]),action('انصراف',()=>void c.domainRead({kind:'adminReviewCancel'}),'schedule')]})
 }

 if(staff&&d.site)add({title:'استثناهای تقویم · '+d.site.name,text:'مرخصی، وقفه و ظرفیت جایگزین به وقت شعبه. سرور تداخل با نوبت‌های موجود را هنگام ثبت بررسی می‌کند؛ هیچ نوبتی خودکار لغو نمی‌شود.',actions:[read('دریافت استثناهای تقویم','exceptions')]})
 if(d.exceptions&&d.site){const site=d.site,zone=site.timezone,ids=[...new Set([...(d.shifts||[]).filter(x=>x.siteId===site.id).map(x=>x.practitionerId),...(d.providers||[]).filter(x=>x.siteId===site.id&&!x.revokedAt).map(x=>x.practitionerId),...d.exceptions.filter(x=>!x.revokedAt).map(x=>x.practitionerId)])],active=d.exceptions.filter(x=>!x.revokedAt)
  add({title:'استثناهای فعال',empty:!active.length?'مورد فعالی یافت نشد.':undefined})
  for(const x of active){const key='ex:'+x.id;add({title:exceptionLabels[x.kind]+' · '+short(x.practitionerId),text:fullWindow(x,zone),fields:windowFields(key,zone,x),actions:[...Object.entries(exceptionLabels).map(([exceptionKind,label])=>read('مرور تغییر به '+label,'exceptionReview',{mode:'update',id:x.id,exceptionKind,...windowValues(key,zone,x)})),read('مرور لغو استثنا','exceptionReview',{mode:'revoke',id:x.id})]})}
  if(!ids.length)add({title:'استثنای جدید',text:'ابتدا شیفت یا درمانگر خدمت مجاز این شعبه را از سرور دریافت کنید.'})
  for(const id of ids){const key='ex:new:'+id;add({title:'استثنای جدید · درمانگر '+short(id),fields:windowFields(key,zone),actions:Object.entries(exceptionLabels).map(([exceptionKind,label])=>read('مرور ایجاد '+label,'exceptionReview',{mode:'create',practitionerId:id,exceptionKind,...windowValues(key,zone)}))})}
 }
 if(therapist&&d.blocks){const zone=d.site?.timezone||'UTC',active=d.blocks.filter(x=>!x.revokedAt),key='block:new:'+zone
  add({title:'زمان‌های مسدود شخصی',text:'زمان‌ها براساس '+zone+' هستند؛ این قابلیت برای مطب مستقل مجاز است و در صورت تداخل سرور ثبت را رد می‌کند.',empty:!active.length?'مسدودی فعالی وجود ندارد.':undefined})
  for(const x of active){const key='block:'+x.id+':'+zone;add({title:'مسدودی '+short(x.id),text:fullWindow(x,zone),fields:windowFields(key,zone,x),actions:[read('مرور تغییر مسدودی','blockReview',{mode:'update',id:x.id,...windowValues(key,zone,x)}),read('مرور لغو مسدودی','blockReview',{mode:'revoke',id:x.id})]})}
  add({title:'مسدودی جدید',fields:windowFields(key,zone),actions:[read('مرور ایجاد مسدودی','blockReview',{mode:'create',...windowValues(key,zone)})]})
 }
 if(d.adminReview&&(d.adminReview.kind.startsWith('exception')||d.adminReview.kind.startsWith('block'))){const r=d.adminReview
  add({title:r.kind.endsWith('Revoke')?'مرور لغو زمان':'مرور تغییر تقویم (هنوز ثبت نشده)',hero:true,text:(r.body.kind?exceptionLabels[r.body.kind]+' · درمانگر '+short(r.practitionerId)+'\n':'مسدودی شخصی\n')+fullWindow(r.body,r.zone)+'\nسرور هنگام ثبت، مجوز و تداخل را بررسی می‌کند.',actions:[...writes([command('تأیید تغییر تقویم',reviewCommands[r.kind])]),action('انصراف',()=>void c.domainRead({kind:'adminReviewCancel'}),'schedule')]})
 }
 page='care'
 if(patient)add({title:'درمان و تمرین‌ها',fields:[field('from','از تاریخ YYYY-MM-DD'),field('to','تا تاریخ YYYY-MM-DD')],actions:[read('پرونده خودم','ownRecord'),read('برنامه‌های منتشرشده','plans'),read('خلاصه پیشرفت','progress',{range}),read('یادداشت‌های اشتراک‌گذاری‌شده با من','sharedNoteCases')]})
 if(therapist)add({title:'درمان و تمرین‌ها',text:d.record?'مراجع انتخاب‌شده: '+d.record.displayName:'ابتدا مراجع و پرونده مجاز را در بخش مراجعان انتخاب کنید.',actions:[read('بانک تمرین','exercises'),read('شعبه‌های مجاز','sites'),...(d.record?[read('پرونده‌های درمانی مجاز','cases'),read('برنامه‌های منتشرشده','plans'),read('خلاصه پیشرفت','progress',{range})]:[])]})
 if(d.cases)add({title:'پرونده‌های درمانی منتسب',empty:!d.cases.length?'پرونده درمانی فعال و منتسب وجود ندارد.':undefined,choices:d.cases.map(x=>choice(x,x.category+' · '+short(x.id),'case',d.careCase?.id))})
 if(d.careCase){
  add({title:'پرونده درمانی · '+d.careCase.category,text:d.careCase.state,actions:d.record?.state==='archived'?[read('یادداشت‌های مجاز','notes')]:[read('هدف‌های درمان','goals'),read('پیش‌نویس‌های خودم','drafts'),read('یادداشت‌های مجاز','notes')]})
  if(d.record?.state!=='archived')add({title:'هدف جدید',fields:[fieldAt('goalTitle',d.careCase.id,'عنوان هدف'),fieldAt('goalTarget',d.careCase.id,'معیار هدف')],actions:writes([command('ثبت هدف','goal',{title:val('goalTitle',d.careCase.id),target:val('goalTarget',d.careCase.id)})])})
  if(d.record?.state!=='archived')add({title:'یادداشت بالینی خصوصی',fields:[fieldAt('noteBody',d.careCase.id,'متن یادداشت آزمایشی')],actions:writes([command('ثبت یادداشت خصوصی','note',{body:val('noteBody',d.careCase.id)})])})
 }
 for(const g of d.goals||[]){
  const activeGoal=g.state==='active'&&d.record?.state!=='archived'
  add({title:'هدف: '+g.title+' · '+short(g.id),text:g.target+' · '+(goalLabels[g.state]||g.state)+(g.stage?' · آخرین مرحله: '+g.stage:''),fields:activeGoal?[formField('goalStage',g.id,'مرحله ارزیابی آزمایشی',''),formField('goalObservation',g.id,'مشاهده آزمایشی','')]:[],actions:activeGoal?[read('مرور ارزیابی هدف','goalAssessReview',{id:g.id,stage:formVal('goalStage',g.id,''),observation:formVal('goalObservation',g.id,'')}),...writes([command('ثبت دستی دستیابی به هدف','goalChange',{id:g.id,state:'achieved'}),command('پایان هدف','goalChange',{id:g.id,state:'ended'})])]:[]})
 }
 if(d.adminReview?.kind==='goalAssess'){const r=d.adminReview;add({title:'مرور ارزیابی هدف',hero:true,text:r.title+' · '+r.body.stage+'\n'+r.body.observation,actions:[...writes([command('تأیید ثبت ارزیابی','goalAssessReviewed')]),cancelReview('care')]})}
 if(d.exercises){
  add({title:'بانک تمرین مجاز',text:d.exercises.map(e=>e.title+' · '+doseText(e.defaultDose)).join('\n'),empty:!d.exercises.length?'تمرینی در بانک وجود ندارد.':undefined})
  add({title:'تمرین جدید آزمایشی',fields:[field('exerciseTitle','عنوان تمرین'),field('exerciseCategory','دسته تمرین'),field('exerciseInstructions','دستور تمرین آزمایشی'),field('repetitions','تعداد تکرار',true)],actions:writes([command('ثبت تمرین','exercise',{title:v.exerciseTitle||'',category:v.exerciseCategory||'',instructions:v.exerciseInstructions||'',repetitions:Number(v.repetitions)})])})
 }
 if(therapist)for(const e of d.exercises||[])if(e.revision)add({title:'فایل تمرین · '+e.title,actions:[attachmentAction('فایل‌های مجاز نسخه تمرین','exercise_version',e.versionId)]})
 if(d.drafts)add({title:'پیش‌نویس‌های موجود',empty:!d.drafts.length?'پیش‌نویسی وجود ندارد.':undefined,choices:d.drafts.map(p=>choice(p,p.title+' · '+short(p.id),'draft',d.draft?.id))})
 if(d.careCase&&d.site&&d.exercises&&d.record?.state!=='archived'){
  const formId=d.draft?.id||d.careCase.id
  add({title:d.draft?'افزودن تمرین به پیش‌نویس':'ساخت برنامه درمانی',text:d.draft?'تمرین جدید به موارد فعلی اضافه می‌شود؛ موارد قبلی حذف نمی‌شوند.':'تمرین اول برنامه را انتخاب کنید؛ سپس می‌توانید موارد بیشتری اضافه کنید.',fields:[...(d.draft?[]:[fieldAt('planTitle',formId,'عنوان برنامه'),fieldAt('effectiveFrom',formId,'شروع برنامه YYYY-MM-DD'),fieldAt('effectiveTo',formId,'پایان برنامه YYYY-MM-DD')]),fieldAt('weekdays',formId,'روزها ISO: 1 دوشنبه تا 7 یکشنبه، با کاما'),fieldAt('repetitions',formId,'تکرار',true)],actions:writes(d.exercises.map(e=>command((d.draft?'افزودن ':'ساخت برنامه با ')+e.title,d.draft?'draftPatch':'draftCreate',{title:val('planTitle',formId),effectiveFrom:val('effectiveFrom',formId),effectiveTo:val('effectiveTo',formId),exerciseVersionId:e.versionId,weekdays:val('weekdays',formId).split(',').map(n=>Number(n.trim())),repetitions:Number(val('repetitions',formId))})))})
 }
 if(d.draft)add({title:'پیش‌نویس: '+d.draft.title,text:d.draft.effectiveFrom+' تا '+d.draft.effectiveTo+' · '+d.draft.timezone+'\n'+d.draft.items.map(i=>(d.exercises?.find(e=>e.versionId===i.exerciseVersionId)?.title||short(i.exerciseVersionId))+' · '+doseText(i.dose)+' · '+weekdaysLabel(i.weekdays)).join('\n'),fields:[fieldAt('publishFrom',d.draft.id,'تاریخ موثر انتشار YYYY-MM-DD')],actions:writes([command('انتشار برنامه در سرور','publish',{effectiveFrom:val('publishFrom',d.draft.id)}),command('حذف پیش‌نویس','discard')])})
 if(therapist&&d.draft){
  const p=d.draft,key=p.id
  const metadata={title:formVal('editTitle',key,p.title),effectiveFrom:formVal('editStart',key,p.effectiveFrom),effectiveTo:formVal('editEnd',key,p.effectiveTo)}
  add({title:'ویرایش مشخصات پیش‌نویس',fields:[formField('editTitle',key,'عنوان برنامه',p.title),formField('editStart',key,'شروع میلادی',p.effectiveFrom),formField('editEnd',key,'پایان میلادی',p.effectiveTo)],actions:[read('مرور تغییر مشخصات','draftEditReview',metadata)]})
  for(const item of p.items){
   const k=item.itemId,label=d.exercises?.find(e=>e.versionId===item.exerciseVersionId)?.title||('تمرین '+short(item.exerciseVersionId))
   const reps=formVal('editReps',k,item.dose.repetitions??'')
   add({title:'ویرایش '+label,text:doseText(item.dose)+' · '+weekdaysLabel(item.weekdays),fields:[formField('editDays',k,'روزهای ISO با کاما',item.weekdays.join(',')),formField('editReps',k,'تکرار (خالی: بدون تغییر)',item.dose.repetitions??'',true),formField('editInstructions',k,'دستور اختصاصی (اختیاری)',item.instructions||'')],actions:[read('مرور ویرایش تمرین','draftEditReview',{title:p.title,effectiveFrom:p.effectiveFrom,effectiveTo:p.effectiveTo,itemId:k,weekdays:latinDigits(formVal('editDays',k,item.weekdays.join(','))).split(/[,،]/).map(Number),...(reps.trim()?{repetitions:Number(latinDigits(reps))}:{}),instructions:formVal('editInstructions',k,item.instructions||'')}),...(p.items.length>1?[read('مرور حذف این تمرین','draftEditReview',{title:p.title,effectiveFrom:p.effectiveFrom,effectiveTo:p.effectiveTo,itemId:k,remove:true})]:[])]})
  }
 }
 if(therapist&&d.plan&&d.record?.state!=='archived'){const p=d.plan,k=p.id
  add({title:'تمدید برنامه درمانی',text:'همان تمرین‌ها و دوز ثبت‌شده نسخه‌ی نمایش‌داده‌شده، با بازه جدید. پیش از انتشار آن‌ها را بازبینی کنید؛ سوابق قبلی پاک نمی‌شوند.',fields:[formField('renewTitle',k,'عنوان برنامه',p.title),formField('renewFrom',k,'شروع جدید میلادی',date(1)),formField('renewTo',k,'پایان جدید میلادی',date(15))],actions:[read('مرور تمدید برنامه','planRenewReview',{title:formVal('renewTitle',k,p.title),effectiveFrom:formVal('renewFrom',k,date(1)),effectiveTo:formVal('renewTo',k,date(15))})]})
 }
 if(['draftEdit','planRenew'].includes(d.adminReview?.kind)){const r=d.adminReview,b=r.body
  add({title:r.kind==='draftEdit'?'مرور پیش‌نویس پس از تغییر':'مرور نهایی و انتشار تمدید',hero:true,text:b.title+' · '+b.effectiveFrom+' تا '+b.effectiveTo+' · '+b.timezone+'\n'+b.items.map(x=>(d.exercises?.find(e=>e.versionId===x.exerciseVersionId)?.title||d.plan?.items.find(i=>i.exercise.versionId===x.exerciseVersionId)?.exercise.title||short(x.exerciseVersionId))+' · '+doseText(x.dose)+' · '+weekdaysLabel(x.weekdays)+(x.instructions?' · '+x.instructions:'')).join('\n')+'\n'+(r.kind==='draftEdit'?'تغییر فقط در پیش‌نویس ثبت می‌شود.':'تمدید نسخه جدید را منتشر می‌کند؛ تاریخ و مجوز توسط سرور بررسی می‌شوند.'),actions:[...writes([command(r.kind==='draftEdit'?'تأیید ذخیره پیش‌نویس':'تأیید و انتشار تمدید',reviewCommands[r.kind])]),action('انصراف',()=>void c.domainRead({kind:'adminReviewCancel'}),'care')]})
 }
 if(d.plans)add({title:'برنامه‌های منتشرشده',empty:!d.plans.length?'برنامه منتشرشده‌ای وجود ندارد.':undefined,choices:d.plans.map(p=>choice(p,p.title+' · '+p.effectiveFrom,'plan',d.plan?.id))})
 if(d.plan)add({title:'برنامه: '+d.plan.title,fields:therapist?[fieldAt('endFrom',d.plan.id,'تاریخ پایان از YYYY-MM-DD'),fieldAt('endReason',d.plan.id,'دلیل پایان برنامه')]:undefined,text:d.plan.effectiveFrom+' تا '+d.plan.effectiveTo+' · '+d.plan.timezone+'\n'+d.plan.items.map(i=>i.exercise.title+' · '+doseText(i.dose)+' · '+weekdaysLabel(i.weekdays)).join('\n'),actions:[read('دریافت تمرین‌های این بازه','occurrences',{range}),read('پیش‌نمایش یادآور برنامه','reminderPreviewPlan',{id:d.plan.id,scheduledAt:v.reminderAt||''}),...(therapist?writes([command('پایان برنامه درمانی','endPlan',{effectiveFrom:val('endFrom',d.plan.id),reason:val('endReason',d.plan.id)})]):[])]})
 if(therapist)for(const item of d.draft?.items||[])add({title:'فایل تمرین پیش‌نویس · '+short(item.itemId),actions:[attachmentAction('فایل‌های این مورد پیش‌نویس','prescription_item',item.itemId)]})
 if(patient||therapist)for(const item of d.plan?.items||[])add({title:'فایل تمرین منتشرشده · '+item.exercise.title,actions:[attachmentAction('فایل‌های این تمرین منتشرشده','prescription_item',item.itemId)]})
 page='training'
 if(patient||therapist)add({title:'تمرین‌های برنامه',text:d.plan?'برنامه انتخاب‌شده: '+d.plan.title:'ابتدا یک برنامه منتشرشده را انتخاب کنید.',fields:[field('from','از تاریخ YYYY-MM-DD'),field('to','تا تاریخ YYYY-MM-DD')],actions:[...(d.plan&&patient&&d.todayPlans?.some(x=>x.id===d.plan.id)?[read('تازه‌کردن تمرین‌های امروز','todayPlan',{id:d.plan.id})]:[]),...(d.plan?[read('دریافت تمرین‌های این بازه','occurrences',{range})]:[]),action('بازگشت به برنامه‌ها',()=>{},'care')]})
 if(d.occurrences)add({title:'نتایج دریافت‌شده',empty:!d.occurrences.length?'تمرینی در این بازه وجود ندارد.':undefined})
 for(const o of d.occurrences||[]){
  const canReport=o.eligible&&o.date===localDay(d.plan?.timezone)
  add({title:o.item.title+' · '+o.date+' · '+short(o.id),status:o.outcome?outcomeLabels[o.outcome.result]:'گزارش نشده',text:[o.instructions||o.item.instructions,doseText(o.dose),o.outcome?'نتیجه: '+outcomeLabels[o.outcome.result]:'گزارش نشده',!canReport?'خارج از دامنه ثبت امروز (سیاست آزمایشی)':undefined].filter(Boolean).join('\n'),fields:canReport?[fieldAt('outcomeFeedback',o.id,'بازخورد اختیاری'),...(o.outcome?[fieldAt('amendReason',o.id,'دلیل اصلاح نتیجه')]:[])]:undefined,actions:canReport?writes(Object.entries(outcomeLabels).map(([result,label])=>command((o.outcome?'اصلاح: ':'ثبت: ')+label,o.outcome?'amend':'report',{id:o.id,result,feedback:val('outcomeFeedback',o.id),reason:val('amendReason',o.id)}))):[]})
 }
 page='progress'
 if(patient||therapist)add({title:'روند پیشرفت',text:therapist&&!d.record?'ابتدا یکی از مراجعان مجاز را انتخاب کنید.':'گزارش از رخدادهای ثبت‌شده در سرور؛ بدون نتیجه ساختگی.',fields:[field('from','از تاریخ YYYY-MM-DD'),field('to','تا تاریخ YYYY-MM-DD')],actions:patient||d.record?[read('خلاصه پیشرفت','progress',{range})]:[read('شعبه‌های مجاز','sites')]})
 if(d.progress)add({title:'خلاصه پیشرفت ثبت‌شده',text:'تمرین‌های موعدرسیده: '+d.progress.due+'\nگزارش‌شده: '+d.progress.reported+'\nبدون گزارش: '+d.progress.missing+'\nتکمیل‌شده: '+d.progress.completed+'\nدرصد تکمیل: '+(d.progress.completionPercent===null?'نامشخص':d.progress.completionPercent+'٪')})
 page='care'
 for(const n of d.notes||[])add({title:(n.kind==='clinical'?'یادداشت خصوصی':'نسخه اشتراک‌گذاری‌شده')+' · '+short(n.kind==='clinical'?n.id:n.shareId),text:n.authorLabel+' · '+n.recordedAt+'\n'+(n.kind==='clinical'?n.body:n.sharedExcerpt),fields:n.kind==='clinical'?[fieldAt('reviseBody',n.id,'متن اصلاح‌شده'),fieldAt('reviseReason',n.id,'دلیل اصلاح')]:undefined,actions:n.kind==='clinical'?[...writes([command('ثبت نسخه اصلاح‌شده','reviseNote',{id:n.id,body:val('reviseBody',n.id),reason:val('reviseReason',n.id)})]),read('گیرندگان مجاز و اشتراک‌های این یادداشت','noteShareOptions',{id:n.id}),attachmentAction('فایل‌های نسخه خصوصی یادداشت','note_revision',n.revisionId)]:[]})
 if(patient&&d.sharedNoteCases)add({title:'یادداشت‌های رسیده به من',empty:!d.sharedNoteCases.length?'یادداشت اشتراک‌گذاری‌شده‌ای وجود ندارد.':undefined,choices:d.sharedNoteCases.map(x=>choice(x,'پرونده · '+short(x.id),'sharedNotes',d.sharedNoteCaseId))})
 if(therapist&&d.shareOptions){
   const opts=d.shareOptions,key=opts.noteId,recipient=formVal('shareRecipient',key),selected=opts.recipients.find(x=>x.id===recipient)
   add({title:'انتخاب گیرنده مجاز · نسخه '+opts.version,text:'متن خصوصی کامل منتقل نمی‌شود؛ گزیده مستقل را وارد کنید.',empty:!opts.recipients.length?'گیرنده مجاز برای این یادداشت وجود ندارد.':undefined,choices:opts.recipients.map(x=>({id:x.id,label:x.label+' · '+recipientLabels[x.kind]+' · '+short(x.id),selected:x.id===recipient,press:()=>f.set(at('shareRecipient',key),x.id)})),fields:[formField('shareExcerpt',key,'گزیده قابل اشتراک (بدون اطلاعات واقعی)'),formField('shareExpiry',key,'انقضا ISO همراه منطقه زمانی (اختیاری)')],actions:selected?[read('مرور گزیده و گیرنده','noteShareReview',{recipientId:selected.id,excerpt:formVal('shareExcerpt',key),expiresAt:formVal('shareExpiry',key)||undefined})]:[]})
   for(const x of opts.shares){const label=opts.recipients.find(r=>r.id===x.recipientId)?.label||'گیرنده دیگر در فهرست مجاز نیست'
    add({title:'اشتراک صادرشده · '+short(x.id),text:[label,'نسخه '+x.version,x.sharedExcerpt,x.expiresAt?'انقضا: '+x.expiresAt:'بدون انقضای تعیین‌شده'].join('\n'),fields:[formField('shareRevokeReason',x.id,'دلیل لغو دسترسی')],actions:[read('مرور لغو اشتراک','shareRevokeReview',{id:x.id,reason:formVal('shareRevokeReason',x.id)})]})
   }
 }
 if(['noteShare','shareRevoke'].includes(d.adminReview?.kind)){
   const r=d.adminReview
   add({title:r.kind==='noteShare'?'مرور گزیده قبل از اشتراک':'مرور لغو دسترسی',hero:true,text:r.kind==='noteShare'?[r.label,'نسخه '+r.body.version,r.body.sharedExcerpt,r.body.expiresAt?'انقضا: '+r.body.expiresAt:'بدون انقضای تعیین‌شده'].join('\n'):[r.label,'اشتراک '+short(r.id),r.body.reason].join('\n'),actions:[...writes([command(r.kind==='noteShare'?'تأیید اشتراک فقط این گزیده':'تأیید لغو اشتراک',reviewCommands[r.kind])]),cancelReview('care')]})
 }
 page='messages'
 // COM / FIN / OPS, all in the existing synthetic host; no actual provider or real payment.
 if(ctx.role!=='F')add({title:'پیام‌رسانی و اعلان‌های سرور',text:'ارسال درون‌اپ آزمایشی؛ بدون پیامک یا پوش واقعی.',fields:[field('reminderAt','زمان یادآور ISO همراه منطقه زمانی')],actions:[
  ...(com?[read('پرونده‌های دارای مجوز گفت‌وگو','talkCases')]:[]),read('اعلان‌ها','notifications'),read('تنظیم اعلان','preferences'),read('یادآورها','reminders'),...(therapist?[read('پیگیری‌ها','followups')]:[]),read('پاک‌سازی و دریافت مجدد تقویم','refreshProjection',{projectionKey:'agenda'})
 ]})
 if(d.talkCases)add({title:'پرونده‌های مجاز گفت‌وگو',empty:!d.talkCases.length?'پرونده‌ای با مجوز گفتگو وجود ندارد.':undefined,choices:d.talkCases.map(cc=>choice(cc,'پرونده '+short(cc.id),'talkCase',d.talkCaseId))})
 if(d.talkCaseId)add({title:'گفت‌وگوهای پرونده '+short(d.talkCaseId),actions:[read('گفت‌وگوها','conversations'),read('طرف‌های مجاز','peers')],choices:(d.conversations||[]).map(cv=>choice(cv,cv.title,'conversation',d.conversation?.id))})
 if(d.peers)add({title:'طرف‌های دارای مجوز',empty:!d.peers.length?'طرف مجاز وجود ندارد.':undefined,actions:writes(d.peers.map(peer=>command('ایجاد گفت‌وگو با '+peer.label,'conversationCreate',{peerId:peer.id})))})
 if(d.conversation)add({title:'گفت‌وگو: '+d.conversation.title,fields:[fieldAt('messageBody',d.conversation.id,'متن پیام آزمایشی؛ بدون اطلاعات واقعی')],actions:[read('خواندن تاریخچه','messages'),read('ساخت پیام جدید با پیوست نمونه','assetMessageStart'),...writes([command('ارسال پیام آزمایشی','messageSend',{body:val('messageBody',d.conversation.id)})])]})
 for(const m of d.messages||[])add({id:m.id,title:(m.mine?'پیام من':'پیام '+m.senderLabel),text:m.sentAt+'\n'+(m.body||'پیوست؛ از بخش پیوست پیام باز کنید.')+(m.readAt?'\nخوانده‌شده':''),fields:therapist?[fieldAt('followupAt',m.id,'موعد پیگیری ISO')]:undefined,actions:writes([...(m.mine||m.readAt?[]:[command('ثبت خواندن','messageRead',{id:m.id})]),...(therapist?[command('ایجاد پیگیری پیام','followupCreate',{id:m.id,dueAt:val('followupAt',m.id)})]:[])])})
 for(const n of d.notifications||[])add({id:n.id,title:'اعلان '+n.category,text:n.readAt?'خوانده‌شده':'خوانده‌نشده',actions:n.readAt?[]:writes([command('ثبت خواندن اعلان','notificationRead',{id:n.id})])})
 for(const p of d.preferences||[])add({title:p.eventType+' · '+p.channel,text:p.enabled?'فعال':'غیرفعال',actions:writes([command(p.enabled?'غیرفعال‌کردن':'فعال‌کردن','preference',{eventType:p.eventType,channel:p.channel,enabled:!p.enabled})])})
 if(d.reminderPreview)add({title:'پیش‌نمایش یادآور',text:d.reminderPreview.body.scheduledAt+' · '+d.reminderPreview.body.timezone,actions:d.reminderPreview.canSchedule?writes([command('ثبت یادآور آزمایشی','reminderCreate')]):[]})
 for(const r of d.reminders||[])add({title:'یادآور '+short(r.id),text:r.scheduledAt+' · '+r.state,actions:r.state==='scheduled'?writes([command('لغو یادآور','reminderCancel',{id:r.id})]):[]})
 for(const r of d.followups||[])add({title:'پیگیری '+r.sourceKind,text:r.dueAt+' · '+r.state,actions:writes((r.state==='pending'?['reviewed']:r.state==='reviewed'?['completed','dismissed']:[]).map(state=>command(state,'followupUpdate',{id:r.id,state})))})
 if(com&&d.messages?.length)for(const m of d.messages)add({title:'پیوست پیام · '+short(m.id),actions:[action('فایل‌های مجاز پیام',()=>void c.domainRead({kind:'attachmentList',parentKind:'message',parentId:m.id}),'messages')]})
 if(therapist&&d.record){page='workspace';add({title:'پیوست‌های پرونده آزمایشی',text:'فقط فایل‌های نمونه و پیوندهای مجاز سرور. فایل واقعی انتخاب یا ذخیره نمی‌شود.',actions:[action('فایل‌های مجاز پرونده',()=>void c.domainRead({kind:'attachmentList',parentKind:'record',parentId:d.record.id}),'workspace')]})}
 if(d.attachments){const a=d.attachments,parent=a.parent,kind=parent.parentKind
  const published=kind==='prescription_item'&&d.plan?.items.some(x=>x.itemId===parent.parentId)
  const mayWrite=kind==='conversation'?com&&d.conversation?.id===parent.parentId:kind==='message'?!!d.messages?.find(m=>m.id===parent.parentId&&m.mine):therapist&&!published
  const mayRevoke=mayWrite||therapist&&published
  page=kind==='record'?'workspace':['message','conversation'].includes(kind)?'messages':'care'
  add({title:(kind==='conversation'?'پیوست پیام جدید':'فایل‌های پیوندخورده')+' · '+short(a.parent.parentId),text:'فقط محتوای ثابت ساختگی؛ هیچ فایل پزشکی واقعی ارسال یا ذخیره نمی‌شود.',empty:kind!=='conversation'&&!a.links.length?'پیوست مجازی یافت نشد.':undefined,actions:mayWrite&&!a.asset?[read('مرور ایجاد فایل نمونه','assetCreateReview')]:[]})
  for(const l of a.links)add({title:'پیوست نمونه '+short(l.id),text:l.state,actions:[read('مشاهده محتوای نمونه','assetDownload',{id:l.id}),...(mayRevoke?[read('مرور لغو پیوند','assetRevokeReview',{id:l.id})]:[])]})
  if(a.view)add({title:'محتوای نمونه تأییدشده',text:a.view.format==='text'?'ARAMA SYNTHETIC FIXTURE · '+a.view.bytes+' بایت':'تصویر PNG نمونه تأییدشده · '+a.view.bytes+' بایت (نمایش باینری در این نما ذخیره نمی‌شود)'})
  if(a.asset)add({title:'مرحله فایل نمونه',text:'شناسه '+short(a.asset.id)+' · '+a.asset.state+'\nانقضا: '+a.asset.expiresAt,actions:a.asset.state==='pending'?writes([{...read('ارسال محتوای ثابت نمونه','assetUpload'),mutation:true,kind:'assetUpload'}]):a.asset.state==='accepted'?(kind==='conversation'?[read('مرور ارسال پیام و فایل نمونه','assetMessageReview',{body:val('messageBody',parent.parentId)})]:[read('مرور پیوند فایل','assetLinkReview')]):[]})
  if(d.adminReview?.kind==='messageAsset'){const r=d.adminReview;add({title:'مرور ارسال پیام و پیوست (هنوز ثبت نشده)',hero:true,text:(r.body||'بدون متن')+'\nفایل متنی ثابت نمونه · '+short(r.id),actions:[...writes([command('تأیید ارسال یکجای پیام و فایل','messageAssetReviewed')]),cancelReview('messages')]})}
  if(['assetCreate','assetLink','assetRevoke'].includes(d.adminReview?.kind)){const r=d.adminReview;add({title:'مرور تغییر پیوست (هنوز ثبت نشده)',hero:true,text:(r.kind==='assetCreate'?'ایجاد درخواست فایل متنی ثابت نمونه':r.kind==='assetLink'?'پیوند فایل نمونه بررسی‌شده':'لغو دسترسی به پیوند نمونه')+' · '+short(r.parent.parentId),actions:[...writes([command('تأیید تغییر پیوست',reviewCommands[r.kind])]),action('انصراف',()=>void c.domainRead({kind:'adminReviewCancel'}),page)]})}
 }
 page='finance'
 // A review is an isolated confirmation screen; no other financial write
 // competes with the receipt being reviewed.
 if(financial&&d.movementReview&&d.checkout){
  const r=d.movementReview,source=r.source,negative=r.mode!=='increase'
  add({title:'مرور نهایی '+movementModes[r.mode],hero:true,stepsLabel:'مراحل تغییر رسید',steps:[{label:'انتخاب رسید',done:true},{label:'مبلغ و دلیل',done:true},{label:'مرور و ثبت',active:true}],text:d.checkout.payeeName+' · '+methodLabel(source.method)+'\nرسید مبنا: '+source.receiptNumber+'\nتاریخ کاری سرور: '+source.businessDate+'\nدلیل: '+r.reason,metrics:[{label:'تغییر مبلغ (ریال)',value:(negative?'−':'+')+r.amountMinor},{label:'مانده قابل تخصیص رسید',value:source.sourceAvailableMinor}],actions:[{...read('بازگشت و اصلاح مبلغ','movementReviewCancel'),tone:'secondary'},...writes([{...command('ثبت نهایی '+movementModes[r.mode]+' آزمایشی',r.mode==='refund'?'cashRefundReviewed':'cashCorrectionReviewed'),tone:negative?'danger':'primary'}])]})
  return sections
 }
 if(ctx.role==='P'||financial||therapist)add({title:'پرداخت‌ها و صورتحساب‌ها',text:'برای جزئیات یک نوبت، از تقویم آن را انتخاب کنید. هیچ پول واقعی جابه‌جا نمی‌شود.',actions:[...(ctx.role!=='F'?[read('دریافت تقویم','agenda',{range})]:[]),...(financial?[read('شعبه‌های مجاز','sites')]:[]),...(therapist?[read('بررسی نوع محیط مالی','financeWorkspace')]:[])]})
 if(financial&&d.site&&d.service){
  const modes={in_person:'حضوری',optional:'آنلاین اختیاری',full:'کامل آنلاین',deposit:'بیعانه'}
  add({title:'تعرفه و شیوه پرداخت خدمت '+d.service.name,text:d.checkoutTerms?modes[d.checkoutTerms.mode]+'؛ بیعانه: '+d.checkoutTerms.depositMinor+' IRR':'فقط سیاست مالی نمونه؛ تغییر تعرفه/شرط روی نوبت‌های موجود اثر ندارد.',fields:[fieldAt('priceMinor',d.service.id,'تعرفه ریال (واحد نمونه)',true),fieldAt('duration',d.service.id,'مدت خدمت دقیقه',true),fieldAt('depositMinor',d.service.id,'بیعانه ریال (نمونه)',true)],actions:[read('دریافت شیوه پرداخت','checkoutTerms'),...writes([command('انتشار تعرفه آزمایشی','priceCreate',{amountMinor:val('priceMinor',d.service.id),duration:Number(val('duration',d.service.id))}),...Object.entries(modes).map(([mode,label])=>command('شیوه: '+label,'termsSet',{mode,...(mode==='deposit'?{depositMinor:val('depositMinor',d.service.id)}:{})}))])]})
 }
 if(d.checkout){
  const x=d.checkout,ch=x.charge,owns=ctx.role==='P'
  add({title:'صورتحساب '+x.payeeName,hero:true,status:ch.reviewRequired?'نیازمند بررسی':ch.state==='assessed'?'محاسبه‌شده':'در انتظار تعرفه',metrics:[{label:'تعهد (ریال)',value:ch.assessedMinor??'—'},{label:'پرداخت ثبت‌شده (ریال)',value:ch.netReceivedMinor??'—'},{label:'مانده (ریال)',value:ch.balanceMinor??'—'}],text:[x.ownerKind==='private_practice'?'مطب مستقل':'کلینیک','حالت آزمایشی، بدون جابه‌جایی پول','واحد: '+ch.currencyCode,ch.reviewRequired?'نیازمند بررسی؛ دریافت جدید منع شده':undefined,'روش پرداخت: '+({in_person:'حضوری',optional:'آنلاین اختیاری',full:'کامل آنلاین',deposit:'بیعانه'}[x.mode]||x.mode),'مبلغ قابل پرداخت آنلاین: '+x.onlineDueMinor].filter(Boolean).join('\n'),fields:[fieldAt('paymentMinor',ch.id,'مبلغ ریال (اختیاری برای آنلاین)',true),...(financial?[field('businessDate','تاریخ کاری شعبه YYYY-MM-DD')]:[])],actions:[
   read('رسیدهای آنلاین آزمایشی','checkoutReceipts'),
   ...(financial?[read('رسیدهای حضوری','cashReceipts'),...(!ch.reviewRequired&&ch.state==='assessed'?writes([command('ثبت نقدی نمونه','cashReceive',{amountMinor:val('paymentMinor',ch.id),method:'cash',businessDate:v.businessDate}),command('ثبت کارت‌خوان نمونه','cashReceive',{amountMinor:val('paymentMinor',ch.id),method:'card_terminal',businessDate:v.businessDate})]):[])]:[]),
   ...(owns&&x.onlineEnabled?writes([command('ایجاد درخواست پرداخت آزمایشی','onlineIntent',{amountMinor:val('paymentMinor',ch.id)||undefined})]):[])
  ]})
 }
 if(d.checkout&&financial&&d.checkout.charge.state==='assessed'&&!d.checkout.charge.reviewRequired)add({title:'تعدیل صورتحساب آزمایشی',text:'مبلغ تغییر مثبت یا منفی با علت، طبق سیاست سرور و نسخه فعلی صورتحساب. این عمل دریافت وجه نیست.',fields:[fieldAt('adjustMinor',d.checkout.charge.id,'تغییر مبلغ ریال (مثلاً -10000)'),fieldAt('adjustReason',d.checkout.charge.id,'دلیل تعدیل')],actions:writes([command('ثبت تعدیل آزمایشی','chargeAdjust',{deltaMinor:val('adjustMinor',d.checkout.charge.id),reason:val('adjustReason',d.checkout.charge.id)})])})
 if(d.checkoutIntent)add({title:'درخواست پرداخت نمونه',text:d.checkoutIntent.amountMinor+' '+d.checkoutIntent.currencyCode+' · '+d.checkoutIntent.state+'\nاعتبار تا '+d.checkoutIntent.expiresAt+'؛ درگاه واقعی نیست.',actions:d.checkoutIntent.state==='pending'?writes([command('شبیه‌سازی موفقیت پرداخت','onlineSimulate',{success:true}),command('شبیه‌سازی عدم موفقیت','onlineSimulate',{success:false})]):[]})
 for(const r of d.checkoutReceipts||[])add({title:'رسید آنلاین نمونه · '+short(r.id),text:r.payeeName+' · '+r.signedAmountMinor+' '+r.currencyCode+' · '+r.recordedAt,fields:financial&&r.kind==='payment'?[fieldAt('refundMinor',r.id,'مبلغ برگشت ریال',true),fieldAt('refundReason',r.id,'دلیل بازپرداخت')]:undefined,actions:financial&&r.kind==='payment'?writes([command('ثبت بازپرداخت آنلاین آزمایشی','onlineRefund',{id:r.id,amountMinor:val('refundMinor',r.id),reason:val('refundReason',r.id)})]):[]})
 if(d.lastCashReceipt)add({title:'رسید ثبت‌شده '+d.lastCashReceipt.receiptNumber,hero:true,text:d.lastCashReceipt.signedAmountMinor+' '+d.lastCashReceipt.currencyCode+' · '+methodLabel(d.lastCashReceipt.method)+' · '+d.lastCashReceipt.recordedAt,actions:financial&&d.checkoutAnchor?[read('به‌روزرسانی صورتحساب و رسیدها','cashReceipts')]:[]})
 if(financial&&d.cashReceipts){
  add({title:'دفتر دریافت و اصلاح حضوری',empty:!d.cashReceipts.length?'رسید حضوری برای این صورتحساب ثبت نشده است.':undefined,text:'سقف‌های مجاز از سرور دریافت شده‌اند؛ ثبت نهایی با نسخه فعلی صورتحساب انجام می‌شود.',actions:[{...read('تازه‌کردن رسیدهای حضوری','cashReceipts'),tone:'secondary'}]})
  for(const r of d.cashReceipts){
   const modes=['refund','decrease','increase'].filter(mode=>r.movementKind==='payment'&&movementCap(r,mode)!=='0')
   const key=r.id+':'+r.chargeRevision,amountMinor=val('movementMinor',key),reason=val('movementReason',key)
   const enabled=mode=>{try{movementReviewAmount(amountMinor,reason,movementCap(r,mode));return true}catch{return false}}
   add({id:'cash-receipt-'+r.id,title:'رسید حضوری '+r.receiptNumber,status:movementLabels[r.movementKind],text:methodLabel(r.method)+' · '+r.recordedAt,metrics:[{label:'مبلغ ثبت‌شده (ریال)',value:r.signedAmountMinor},...(r.movementKind==='payment'?[{label:'مانده قابل تخصیص رسید',value:r.sourceAvailableMinor},{label:'سقف بازپرداخت فعلی',value:r.refundAvailableMinor},{label:'سقف اصلاح کاهشی',value:r.correctionDecreaseAvailableMinor},{label:'سقف اصلاح افزایشی',value:r.correctionIncreaseAvailableMinor}]:[])],fields:modes.length?[fieldAt('movementMinor',key,'مبلغ تغییر رسید (ریال)',true),fieldAt('movementReason',key,'دلیل تغییر رسید')]:undefined,actions:modes.map(mode=>({...read('مرور '+movementModes[mode],'movementReview',{id:r.id,mode,amountMinor,reason}),disabled:open||!enabled(mode),tone:mode==='increase'?'secondary':'danger'}))})
  }
 }
 if(financial&&d.site)add({title:'صورتحساب‌ها و گزارش دریافتی '+d.site.name,text:'گزارش آزمایشی، نه گزارش تسویه بانکی یا سود.',fields:[field('from','از تاریخ YYYY-MM-DD'),field('to','تا تاریخ YYYY-MM-DD')],actions:[read('صورتحساب‌های شعبه','checkoutList',{range}),read('خلاصه دریافتی','checkoutSummary',{range})]})
 for(const x of d.checkoutList||[])add({title:x.serviceName+' · '+x.localDate,text:'مانده: '+(x.charge.balanceMinor??'نامشخص')+' '+x.charge.currencyCode,actions:[read('جزئیات مالی نوبت','checkout',{id:x.id})]})
 if(d.checkoutSummary)add({title:'جمع دریافتی و بازپرداخت نمونه',text:['آنلاین دریافت: '+d.checkoutSummary.onlineReceivedMinor,'آنلاین برگشت: '+d.checkoutSummary.onlineRefundedMinor,'خالص آنلاین: '+d.checkoutSummary.onlineNetMinor,'خالص نقد: '+d.checkoutSummary.cashNetMinor,'خالص کارت‌خوان: '+d.checkoutSummary.cardNetMinor,d.checkoutSummary.currencyCode].join('\n')})
 if(financial&&d.site)add({title:'صندوق نقد و کارت‌خوان شعبه / مطب',text:'پرداخت آنلاین در جمع صندوق فیزیکی وارد نمی‌شود.',fields:[field('businessDate','تاریخ کاری YYYY-MM-DD')],actions:[read('دریافت صندوق','cashDays',{businessDate:v.businessDate}),read('رفرش مالی','refreshProjection',{projectionKey:'finance.cash'})]})
 for(const day of d.cashDays||[]){
  const reviewing=d.cashReview?.day.id===day.id
  const canEdit=day.state==='open'&&!reviewing
  let values
  if(canEdit){try{values=cashReviewAmounts(val('actualCash',day.id),val('actualCard',day.id),day.expectedCashMinor,day.expectedCardMinor,val('closeReason',day.id))}catch{}}
  add({title:'صندوق '+day.businessDate,status:day.state==='closed'?'بسته‌شده':'باز',text:'فقط صندوق حضوری همین شعبه یا مطب · '+day.currencyCode+(canEdit?'؛ مبلغ شمارش‌شده را وارد کنید و برای اختلاف، دلیل بنویسید.':''),metrics:[{label:'نقد طبق سرور',value:day.expectedCashMinor},{label:'کارت‌خوان طبق سرور',value:day.expectedCardMinor},...(day.state==='closed'?[{label:'نقد شمارش‌شده',value:day.actualCashMinor??'—'},{label:'کارت‌خوان شمارش‌شده',value:day.actualCardMinor??'—'}]:[])],fields:canEdit?[fieldAt('actualCash',day.id,'نقد واقعی نمونه',true),fieldAt('actualCard',day.id,'کارت واقعی نمونه',true),fieldAt('closeReason',day.id,'دلیل اختلاف')]:undefined,
   actions:[{...read('رسیدهای همین صندوق','cashDayReceipts',{id:day.id}),tone:'secondary'},...(canEdit?[{...read('مرور بستن صندوق','cashReview',{id:day.id,actualCashMinor:val('actualCash',day.id),actualCardMinor:val('actualCard',day.id),reason:val('closeReason',day.id)}),disabled:!values||open}]:[])]})
 }
 if(financial&&d.dayReceiptView){
  const x=d.dayReceiptView
  add({title:'رسیدهای صندوق '+x.day.businessDate,text:'دفتر حضوری فقط خواندنی',empty:!x.items.length?'رسیدی ثبت نشده است.':undefined})
  for(const r of x.items)add({id:'day-receipt-'+r.id,title:'رسید صندوق '+r.receiptNumber,text:methodLabel(r.method)+' · '+r.recordedAt,metrics:[{label:'مبلغ علامت‌دار (ریال)',value:r.signedAmountMinor}]})
 }
 if(d.cashReview){
  const r=d.cashReview
  add({title:'مرور نهایی بستن صندوق',hero:true,text:'تاریخ کاری '+r.day.businessDate+' · '+r.day.currencyCode+(r.reason?'\nدلیل اختلاف: '+r.reason:''),metrics:[{label:'نقد شمارش‌شده',value:r.actualCashMinor},{label:'کارت‌خوان شمارش‌شده',value:r.actualCardMinor},{label:'اختلاف نقد',value:r.cashVarianceMinor},{label:'اختلاف کارت‌خوان',value:r.cardVarianceMinor}],actions:[read('اصلاح شمارش','cashReviewCancel'),...writes([command('بستن نهایی صندوق','cashCloseReviewed')])]})
 }

 return sections
}
