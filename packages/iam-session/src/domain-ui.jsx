import {useEffect,useState} from 'react'
const date=(n=0)=>new Date(Date.now()+n*86400000).toISOString().slice(0,10)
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
const timeText=a=>a.localDate+' · '+a.startsAt+' تا '+a.endsAt+' ('+a.timezone+')'
const doseText=d=>[d.repetitions&&d.repetitions+' تکرار',d.sets&&d.sets+' ست',d.durationSeconds&&d.durationSeconds+' ثانیه'].filter(Boolean).join(' · ')
export function domainScreen(c,s,f){
 if(s.phase!=='connected'||!s.selected)return []
 const ctx=s.selected,d=s.domain||{},v=f.values,sections=[],patient=['P','G'].includes(ctx.role),therapist=ctx.role==='T',staff=['T','R','M'].includes(ctx.role)
 if(!patient&&!staff&&ctx.role!=='F')return [{title:'دسترسی عملیاتی',text:'نقش مالی به بخش بالینی و رزرو این مرحله دسترسی ندارد.'}]
 const financial=ctx.role==='F'||ctx.role==='R'||ctx.role==='M'||(therapist&&d.workspaceKind==='private_practice'),com=patient||therapist
 let page='schedule'
 const add=(...cards)=>sections.push(...cards.map(card=>({...card,page})))
 const readPage=kind=>({
  agenda:'schedule',requests:'schedule',bookingOptions:'schedule',preview:'schedule',shifts:'schedule',blocks:'schedule',
  sites:'workspace',site:'workspace',records:'workspace',record:'workspace',services:'workspace',service:'workspace',providers:'workspace',
  ownRecord:'care',cases:'care',case:'care',goals:'care',exercises:'care',drafts:'care',draft:'care',plans:'care',plan:'care',occurrences:'care',progress:'care',notes:'care',
  checkout:'finance',checkoutTerms:'finance',checkoutReceipts:'finance',cashReceipts:'finance',cashDays:'finance',checkoutList:'finance',checkoutSummary:'finance',
  talkCases:'messages',talkCase:'messages',peers:'messages',conversations:'messages',conversation:'messages',messages:'messages',notifications:'messages',preferences:'messages',reminders:'messages',followups:'messages',reminderPreview:'messages',reminderPreviewPlan:'messages'
 })[kind]
 const action=(label,press,target)=>({label,press,page:target})
 const read=(label,kind,extra={})=>action(label,()=>void c.domainRead({kind,...extra}),readPage(kind))
 const command=(label,kind,extra={})=>({...action(label,()=>void c.domainMutate({kind,...extra})),mutation:true})
 const field=(key,label,numeric=false)=>({label,value:v[key]||'',change:value=>f.set(key,value),numeric})
 const choice=(item,label,kind,selected)=>({id:item.id,label,selected:item.id===selected,page:readPage(kind),press:()=>void c.domainRead({kind,id:item.id})})
 const range={from:v.from,to:v.to}
 const window={startsAt:v.windowFrom,endsAt:v.windowTo}
 const open=!!s.pendingCommand
 // While a command is unknown, review server projections but do not show mutation buttons.
 const writes=items=>open?items.filter(item=>!item.mutation):items
 const active=a=>['scheduled','confirmed'].includes(a.state)
 const duration=a=>(Date.parse(a.endsAt)-Date.parse(a.startsAt))/60000
 if(ctx.role!=='F')add({title:'نوبت‌ها و تقویم',text:'بازه تاریخ میلادی را انتخاب کنید.',fields:[field('from','از تاریخ YYYY-MM-DD'),field('to','تا تاریخ YYYY-MM-DD')],actions:[
  read('دریافت تقویم','agenda',{range}),read('دریافت درخواست‌های نوبت','requests'),
  ...(patient?[read('خدمت‌های مجاز برای درخواست جدید','bookingOptions')]:[read('شعبه‌های مجاز','sites')]),
  ...(therapist?[read('زمان‌های مسدود شخصی','blocks'),read('بررسی نوع محیط مالی','financeWorkspace')]:[])
 ]})
 if(d.agenda)add({title:'تقویم تأییدشده سرور',empty:!d.agenda.length?'در بازه انتخاب‌شده نوبتی وجود ندارد.':undefined,text:d.range?d.range.from+' تا '+d.range.to:undefined})
 for(const a of d.agenda||[]){
  const actions=[]
  if(patient&&active(a)){
    actions.push(command('درخواست لغو این نوبت','changeRequest',{id:a.id,change:'cancel'}),command('درخواست زمان جایگزین','changeRequest',{id:a.id,change:'reschedule',window}))
  }
  if(staff&&active(a)){
    if(a.state==='scheduled')actions.push(command('تأیید نوبت','confirm',{id:a.id}))
    actions.push(command('لغو همین نوبت','cancel',{id:a.id}),read('بررسی زمان جایگزین','preview',{purpose:'reschedule',targetId:a.id,duration:duration(a),range}))
    if(!a.arrivalAt&&!therapist)actions.push(command('ثبت ورود بیمار','arrival',{id:a.id}))
    if(therapist&&d.careCase?.recordId===a.recordId)actions.push(command('شروع جلسه بالینی','clinicalStart',{id:a.id}))
  }
  if(therapist&&a.state==='in_progress')actions.push(command('پایان جلسه بالینی','clinicalComplete',{id:a.id}))
  if(ctx.role==='P'||financial)actions.push(read('هزینه و پرداخت این نوبت','checkout',{id:a.id}))
  if(active(a))actions.push(read('پیش‌نمایش یادآور نوبت','reminderPreview',{id:a.id,scheduledAt:v.reminderAt||''}))
  add({title:'نوبت '+a.service.name+' · '+short(a.id),text:[a.patientDisplayName,a.practitioner.displayName,a.site.name,timeText(a),apptLabels[a.state]||a.state,a.arrivalAt?'ورود ثبت شده: '+a.arrivalAt:''].filter(Boolean).join('\n'),fields:patient&&active(a)?[field('windowFrom','شروع زمان پیشنهادی ISO با منطقه زمانی'),field('windowTo','پایان زمان پیشنهادی ISO با منطقه زمانی')]:undefined,actions:writes(actions)})
 }
 if(d.requests)add({title:'درخواست‌های نوبت',empty:!d.requests.length?'درخواستی وجود ندارد.':undefined})
 for(const r of d.requests||[]){
  const actions=[]
  if(r.state==='pending'&&!r.isDue){
   if(patient)actions.push(command('پس‌گرفتن درخواست','withdraw',{id:r.id}))
   if(staff){
    actions.push(command('رد درخواست','reject',{id:r.id}))
    if(r.kind==='cancel')actions.push(command('تأیید درخواست لغو','approveCancel',{id:r.id}))
    else if(r.kind==='reschedule'){const a=d.agenda?.find(a=>a.id===r.appointmentId);if(a)actions.push(read('بررسی ظرفیت درخواست تغییر','preview',{purpose:'approve',targetId:r.id,duration:duration(a),range}))}
    else for(const p of d.providers||[])if(p.siteId===r.siteId&&p.serviceId===r.serviceId&&!p.revokedAt)actions.push(read('بررسی ظرفیت درمانگر '+short(p.practitionerId),'preview',{purpose:'approve',targetId:r.id,practitionerId:p.practitionerId,duration:Number(v.duration),range}))
   }
  }
  add({title:kindLabels[r.kind]+' · '+short(r.id),text:[requestLabels[r.state],r.isDue?'مهلت گذشته؛ نیازمند تعیین وضعیت سرور':'',...r.desiredWindows.map(windowText),staff&&r.kind==='new'?'برای بررسی نوبت جدید، شعبه و خدمت '+short(r.serviceId)+' را انتخاب و درمانگران مجاز آن را دریافت کنید.':'',staff&&r.kind==='reschedule'?'نوبت مرتبط '+short(r.appointmentId)+' باید در تقویم دریافت شده باشد.':''].filter(Boolean).join('\n'),actions:writes(actions)})
 }
 if(patient&&d.bookingOptions){
  add({title:'خدمت‌های قابل درخواست',empty:!d.bookingOptions.length?'خدمتی برای درخواست جدید در مجوز فعلی وجود ندارد.':undefined,fields:[field('windowFrom','شروع بازه پیشنهادی ISO با offset'),field('windowTo','پایان بازه پیشنهادی ISO با offset')]})
  for(const o of d.bookingOptions)add({title:o.service.name+' · '+o.site.name+' · '+short(o.id),text:'منطقه زمانی '+o.site.timezone+'؛ مدت‌های مجاز '+o.service.durationsMinutes.join('، ')+' دقیقه. ثبت درخواست به معنی رزرو نیست.',actions:writes([command('ارسال درخواست نوبت','newRequest',{optionId:o.id,window})])})
 }
 page='workspace'
 if(staff||financial)add({title:'محیط کاری و خدمت',text:'فقط شعبه‌ها و مراجعان مجاز همین محیط.',actions:[read('شعبه‌های مجاز','sites')]})
 if((staff||financial)&&d.sites)add({title:'شعبه و مطب',empty:!d.sites.length?'شعبه مجاز وجود ندارد.':undefined,choices:d.sites.map(site=>choice(site,site.name,'site',d.site?.id))})
 if(staff&&d.site)add({title:'شعبه انتخاب‌شده: '+d.site.name,text:d.site.timezone,fields:[field('q','جستجوی نام مراجع آزمایشی')],actions:[read('مراجعان این شعبه','records',{q:v.q}),read('خدمت‌های این شعبه','services'),read('شیفت‌های مجاز','shifts')]})
 if(ctx.role==='F'&&d.site)add({title:d.site.name,actions:[read('خدمت‌های مجاز','services')]})
 if(staff&&d.site)add({title:'مراجع جدید آزمایشی',text:'ثبت در همین شعبه و محیط کاری؛ اطلاعات واقعی وارد نکنید.',fields:[field('recordName','نام مراجع آزمایشی'),field('ageMonths','سن گزارش‌شده (ماه؛ اختیاری)',true),field('ageAsOf','تاریخ گزارش سن YYYY-MM-DD')],actions:writes([command('ایجاد پرونده','createRecord',{name:v.recordName||'',...(v.ageMonths?{ageMonths:Number(v.ageMonths),ageAsOf:v.ageAsOf}:{})})])})
 if(d.records)add({title:'فهرست مراجعان مجاز',empty:!d.records.length?'نتیجه‌ای یافت نشد.':undefined,choices:d.records.map(r=>choice(r,r.displayName,'record',d.record?.id))})
 if(patient)page='care'
 if(d.record){
  add({title:'پرونده: '+d.record.displayName,text:[d.record.state,d.record.reportedAgeMonths!==undefined?d.record.reportedAgeMonths+' ماه':undefined,d.record.birthDate,d.record.contact].filter(Boolean).join(' · '),actions:therapist?[read('پرونده‌های درمانی مجاز','cases'),read('برنامه‌های منتشرشده','plans'),read('خلاصه پیشرفت','progress',{range})]:[]})
  if(staff)add({title:'ویرایش اداری پرونده',fields:[field('updateName','نام جدید آزمایشی')],actions:writes([command('ذخیره نام','updateRecord',{name:v.updateName||''})])})
  if(therapist)add({title:'ایجاد پرونده درمانی',text:'دسترسی درمانی مستقل بر اساس انتساب تأییدشده سرور.',fields:[field('caseCategory','دسته درمان')],actions:writes([command('ایجاد پرونده درمانی','createCase',{category:v.caseCategory||''})])})
 }
 page='workspace'
 if(d.services)add({title:'خدمات قابل انتخاب',empty:!d.services.length?'خدمت فعالی وجود ندارد.':undefined,choices:d.services.map(svc=>choice(svc,svc.name+' · '+short(svc.id),'service',d.service?.id))})
 if(staff&&d.service)add({title:'خدمت انتخاب‌شده: '+d.service.name,text:'مدت‌های مجاز: '+d.service.durationsMinutes.join('، ')+' دقیقه',fields:[field('duration','مدت جلسه (دقیقه)',true)],actions:[read('درمانگران واجد شرایط','providers')]})
 if(d.providers)add({title:'درمانگران مجاز خدمت',empty:!d.providers.length?'درمانگر فعالی برای این خدمت وجود ندارد.':undefined,text:'شناسه‌های برگردانده‌شده سرور: '+d.providers.filter(p=>!p.revokedAt).map(p=>short(p.practitionerId)).join('، '),actions:d.record?d.providers.filter(p=>!p.revokedAt).map(p=>read('بررسی ظرفیت رزرو · '+short(p.practitionerId),'preview',{purpose:'book',practitionerId:p.practitionerId,duration:Number(v.duration),range})):[]})
 page='schedule'
 if(d.preview){
  add({title:'زمان‌های آزاد پیشنهادی سرور',text:'نتیجه بررسی ظرفیت قطعی نیست؛ تنها پس از پاسخ موفق ثبت نوبت، رزرو انجام شده است.',empty:!d.preview.windows.length?'زمانی متناسب یافت نشد.':undefined,actions:writes(d.preview.windows.map(w=>command((d.preview.purpose==='book'?'رزرو':d.preview.purpose==='approve'?'تأیید درخواست':'ثبت تغییر')+' · '+windowText(w),d.preview.purpose==='book'?'book':d.preview.purpose==='approve'?'approveSlot':'reschedule',{startsAt:w.startsAt})))})
 }
 if(d.shifts)add({title:'شیفت‌های مجاز',text:d.shifts.map(x=>weekdaysLabel([x.weekday])+' · '+x.localStart+' تا '+x.localEnd+' · '+short(x.practitionerId)).join('\n'),empty:!d.shifts.length?'شیفتی یافت نشد.':undefined})
 if(d.blocks)add({title:'زمان‌های مسدود شخصی',text:d.blocks.filter(x=>!x.revokedAt).map(windowText).join('\n'),empty:!d.blocks.length?'زمان مسدودی وجود ندارد.':undefined})
 page='care'
 if(patient)add({title:'درمان و تمرین‌ها',fields:[field('from','از تاریخ YYYY-MM-DD'),field('to','تا تاریخ YYYY-MM-DD')],actions:[read('پرونده خودم','ownRecord'),read('برنامه‌های منتشرشده','plans'),read('خلاصه پیشرفت','progress',{range})]})
 if(therapist)add({title:'درمان و تمرین‌ها',text:'ابتدا مراجع و پرونده مجاز را در بخش محیط کاری انتخاب کنید.',actions:[read('بانک تمرین','exercises'),read('شعبه‌های مجاز','sites')]})
 if(d.cases)add({title:'پرونده‌های درمانی منتسب',empty:!d.cases.length?'پرونده درمانی فعال و منتسب وجود ندارد.':undefined,choices:d.cases.map(x=>choice(x,x.category+' · '+short(x.id),'case',d.careCase?.id))})
 if(d.careCase){
  add({title:'پرونده درمانی · '+d.careCase.category,text:d.careCase.state,actions:[read('هدف‌های درمان','goals'),read('پیش‌نویس‌های خودم','drafts'),read('یادداشت‌های مجاز','notes')]})
  add({title:'هدف جدید',fields:[field('goalTitle','عنوان هدف'),field('goalTarget','معیار هدف')],actions:writes([command('ثبت هدف','goal',{title:v.goalTitle||'',target:v.goalTarget||''})])})
  add({title:'یادداشت بالینی خصوصی',fields:[field('noteBody','متن یادداشت آزمایشی')],actions:writes([command('ثبت یادداشت خصوصی','note',{body:v.noteBody||''})])})
 }
 for(const g of d.goals||[])add({title:'هدف: '+g.title+' · '+short(g.id),text:g.target+' · '+(goalLabels[g.state]||g.state),actions:writes(g.state==='active'?[command('ثبت دستی دستیابی به هدف','goalChange',{id:g.id,state:'achieved'}),command('پایان هدف','goalChange',{id:g.id,state:'ended'})]:[])})
 if(d.exercises){
  add({title:'بانک تمرین مجاز',text:d.exercises.map(e=>e.title+' · '+doseText(e.defaultDose)).join('\n'),empty:!d.exercises.length?'تمرینی در بانک وجود ندارد.':undefined})
  add({title:'تمرین جدید آزمایشی',fields:[field('exerciseTitle','عنوان تمرین'),field('exerciseCategory','دسته تمرین'),field('exerciseInstructions','دستور تمرین آزمایشی'),field('repetitions','تعداد تکرار',true)],actions:writes([command('ثبت تمرین','exercise',{title:v.exerciseTitle||'',category:v.exerciseCategory||'',instructions:v.exerciseInstructions||'',repetitions:Number(v.repetitions)})])})
 }
 if(d.drafts)add({title:'پیش‌نویس‌های موجود',empty:!d.drafts.length?'پیش‌نویسی وجود ندارد.':undefined,choices:d.drafts.map(p=>choice(p,p.title+' · '+short(p.id),'draft',d.draft?.id))})
 if(d.careCase&&d.site&&d.exercises){
  add({title:d.draft?'افزودن تمرین به پیش‌نویس':'ساخت برنامه درمانی',text:d.draft?'تمرین جدید به موارد فعلی اضافه می‌شود؛ موارد قبلی حذف نمی‌شوند.':'تمرین اول برنامه را انتخاب کنید؛ سپس می‌توانید موارد بیشتری اضافه کنید.',fields:[...(d.draft?[]:[field('planTitle','عنوان برنامه'),field('effectiveFrom','شروع برنامه YYYY-MM-DD'),field('effectiveTo','پایان برنامه YYYY-MM-DD')]),field('weekdays','روزها ISO: 1 دوشنبه تا 7 یکشنبه، با کاما'),field('repetitions','تکرار',true)],actions:writes(d.exercises.map(e=>command((d.draft?'افزودن ':'ساخت برنامه با ')+e.title,d.draft?'draftPatch':'draftCreate',{title:v.planTitle||'',effectiveFrom:v.effectiveFrom,effectiveTo:v.effectiveTo,exerciseVersionId:e.versionId,weekdays:(v.weekdays||'').split(',').map(n=>Number(n.trim())),repetitions:Number(v.repetitions)})))})
 }
 if(d.draft)add({title:'پیش‌نویس: '+d.draft.title,text:d.draft.effectiveFrom+' تا '+d.draft.effectiveTo+' · '+d.draft.timezone+'\n'+d.draft.items.map(i=>(d.exercises?.find(e=>e.versionId===i.exerciseVersionId)?.title||short(i.exerciseVersionId))+' · '+doseText(i.dose)+' · '+weekdaysLabel(i.weekdays)).join('\n'),fields:[field('publishFrom','تاریخ موثر انتشار YYYY-MM-DD')],actions:writes([command('انتشار برنامه در سرور','publish',{effectiveFrom:v.publishFrom}),command('حذف پیش‌نویس','discard')])})
 if(d.plans)add({title:'برنامه‌های منتشرشده',empty:!d.plans.length?'برنامه منتشرشده‌ای وجود ندارد.':undefined,choices:d.plans.map(p=>choice(p,p.title+' · '+p.effectiveFrom,'plan',d.plan?.id))})
 if(d.plan)add({title:'برنامه: '+d.plan.title,fields:therapist?[field('endFrom','تاریخ پایان از YYYY-MM-DD'),field('endReason','دلیل پایان برنامه')]:undefined,text:d.plan.effectiveFrom+' تا '+d.plan.effectiveTo+' · '+d.plan.timezone+'\n'+d.plan.items.map(i=>i.exercise.title+' · '+doseText(i.dose)+' · '+weekdaysLabel(i.weekdays)).join('\n'),actions:[read('دریافت تمرین‌های این بازه','occurrences',{range}),read('پیش‌نمایش یادآور برنامه','reminderPreviewPlan',{id:d.plan.id,scheduledAt:v.reminderAt||''}),...(therapist?writes([command('پایان برنامه درمانی','endPlan',{effectiveFrom:v.endFrom||'',reason:v.endReason||''})]):[])]})
 if(d.occurrences)add({title:'تمرین‌های برنامه',empty:!d.occurrences.length?'تمرینی در این بازه وجود ندارد.':undefined})
 for(const o of d.occurrences||[]){
  add({title:o.item.title+' · '+o.date+' · '+short(o.id),text:[o.instructions||o.item.instructions,doseText(o.dose),o.outcome?'نتیجه: '+outcomeLabels[o.outcome.result]:'گزارش نشده',!o.eligible?'خارج از دامنه ثبت فعلی':undefined].filter(Boolean).join('\n'),fields:o.eligible?[field('outcomeFeedback','بازخورد اختیاری'),...(o.outcome?[field('amendReason','دلیل اصلاح نتیجه')]:[])]:undefined,actions:o.eligible?writes(Object.entries(outcomeLabels).map(([result,label])=>command((o.outcome?'اصلاح: ':'ثبت: ')+label,o.outcome?'amend':'report',{id:o.id,result,feedback:v.outcomeFeedback,reason:v.amendReason||''}))):[]})
 }
 if(d.progress)add({title:'خلاصه پیشرفت ثبت‌شده',text:'تمرین‌های موعدرسیده: '+d.progress.due+'\nگزارش‌شده: '+d.progress.reported+'\nبدون گزارش: '+d.progress.missing+'\nتکمیل‌شده: '+d.progress.completed+'\nدرصد تکمیل: '+(d.progress.completionPercent===null?'نامشخص':d.progress.completionPercent+'٪')})
 for(const n of d.notes||[])add({title:(n.kind==='clinical'?'یادداشت خصوصی':'نسخه اشتراک‌گذاری‌شده')+' · '+short(n.kind==='clinical'?n.id:n.shareId),text:n.authorLabel+' · '+n.recordedAt+'\n'+(n.kind==='clinical'?n.body:n.sharedExcerpt),fields:n.kind==='clinical'?[field('reviseBody','متن اصلاح‌شده'),field('reviseReason','دلیل اصلاح')]:undefined,actions:n.kind==='clinical'?writes([command('ثبت نسخه اصلاح‌شده','reviseNote',{id:n.id,body:v.reviseBody||'',reason:v.reviseReason||''})]):[]})
 page='messages'
 // COM / FIN / OPS, all in the existing synthetic host; no actual provider or real payment.
 if(ctx.role!=='F')add({title:'پیام‌رسانی و اعلان‌های سرور',text:'ارسال درون‌اپ آزمایشی؛ بدون پیامک یا پوش واقعی.',fields:[field('reminderAt','زمان یادآور ISO همراه منطقه زمانی')],actions:[
  ...(com?[read('پرونده‌های دارای مجوز گفت‌وگو','talkCases')]:[]),read('اعلان‌ها','notifications'),read('تنظیم اعلان','preferences'),read('یادآورها','reminders'),...(therapist?[read('پیگیری‌ها','followups')]:[]),read('پاک‌سازی و دریافت مجدد تقویم','refreshProjection',{projectionKey:'agenda'})
 ]})
 if(d.talkCases)add({title:'پرونده‌های مجاز گفت‌وگو',empty:!d.talkCases.length?'پرونده‌ای با مجوز گفتگو وجود ندارد.':undefined,choices:d.talkCases.map(cc=>choice(cc,'پرونده '+short(cc.id),'talkCase',d.talkCaseId))})
 if(d.talkCaseId)add({title:'گفت‌وگوهای پرونده '+short(d.talkCaseId),actions:[read('گفت‌وگوها','conversations'),read('طرف‌های مجاز','peers')],choices:(d.conversations||[]).map(cv=>choice(cv,cv.title,'conversation',d.conversation?.id))})
 if(d.peers)add({title:'طرف‌های دارای مجوز',empty:!d.peers.length?'طرف مجاز وجود ندارد.':undefined,actions:writes(d.peers.map(peer=>command('ایجاد گفت‌وگو با '+peer.label,'conversationCreate',{peerId:peer.id})))})
 if(d.conversation)add({title:'گفت‌وگو: '+d.conversation.title,fields:[field('messageBody','متن پیام آزمایشی؛ بدون اطلاعات واقعی')],actions:[read('خواندن تاریخچه','messages'),...writes([command('ارسال پیام آزمایشی','messageSend',{body:v.messageBody||''})])]})
 for(const m of d.messages||[])add({title:(m.mine?'پیام من':'پیام '+m.senderLabel),text:m.sentAt+'\n'+(m.body||'پیوست؛ مشاهده فایل در این پنل فعال نیست.')+(m.readAt?'\nخوانده‌شده':''),fields:therapist?[field('followupAt','موعد پیگیری ISO')]:undefined,actions:writes([...(m.mine||m.readAt?[]:[command('ثبت خواندن','messageRead',{id:m.id})]),...(therapist?[command('ایجاد پیگیری پیام','followupCreate',{id:m.id,dueAt:v.followupAt||''})]:[])])})
 for(const n of d.notifications||[])add({title:'اعلان '+n.category,text:n.readAt?'خوانده‌شده':'خوانده‌نشده',actions:n.readAt?[]:writes([command('ثبت خواندن اعلان','notificationRead',{id:n.id})])})
 for(const p of d.preferences||[])add({title:p.eventType+' · '+p.channel,text:p.enabled?'فعال':'غیرفعال',actions:writes([command(p.enabled?'غیرفعال‌کردن':'فعال‌کردن','preference',{eventType:p.eventType,channel:p.channel,enabled:!p.enabled})])})
 if(d.reminderPreview)add({title:'پیش‌نمایش یادآور',text:d.reminderPreview.body.scheduledAt+' · '+d.reminderPreview.body.timezone,actions:d.reminderPreview.canSchedule?writes([command('ثبت یادآور آزمایشی','reminderCreate')]):[]})
 for(const r of d.reminders||[])add({title:'یادآور '+short(r.id),text:r.scheduledAt+' · '+r.state,actions:r.state==='scheduled'?writes([command('لغو یادآور','reminderCancel',{id:r.id})]):[]})
 for(const r of d.followups||[])add({title:'پیگیری '+r.sourceKind,text:r.dueAt+' · '+r.state,actions:writes((r.state==='pending'?['reviewed']:r.state==='reviewed'?['completed','dismissed']:[]).map(state=>command(state,'followupUpdate',{id:r.id,state})))})
 page='finance'
 if(ctx.role==='P'||financial||therapist)add({title:'پرداخت‌ها و صورتحساب‌ها',text:'برای جزئیات یک نوبت، از تقویم آن را انتخاب کنید. هیچ پول واقعی جابه‌جا نمی‌شود.',actions:[...(ctx.role!=='F'?[read('دریافت تقویم','agenda',{range})]:[]),...(financial?[read('شعبه‌های مجاز','sites')]:[]),...(therapist?[read('بررسی نوع محیط مالی','financeWorkspace')]:[])]})
 if(financial&&d.site&&d.service){
  const modes={in_person:'حضوری',optional:'آنلاین اختیاری',full:'کامل آنلاین',deposit:'بیعانه'}
  add({title:'تعرفه و شیوه پرداخت خدمت '+d.service.name,text:d.checkoutTerms?modes[d.checkoutTerms.mode]+'؛ بیعانه: '+d.checkoutTerms.depositMinor+' IRR':'فقط سیاست مالی نمونه؛ تغییر تعرفه/شرط روی نوبت‌های موجود اثر ندارد.',fields:[field('priceMinor','تعرفه ریال (واحد نمونه)',true),field('duration','مدت خدمت دقیقه',true),field('depositMinor','بیعانه ریال (نمونه)',true)],actions:[read('دریافت شیوه پرداخت','checkoutTerms'),...writes([command('انتشار تعرفه آزمایشی','priceCreate',{amountMinor:v.priceMinor||'',duration:Number(v.duration)}),...Object.entries(modes).map(([mode,label])=>command('شیوه: '+label,'termsSet',{mode,...(mode==='deposit'?{depositMinor:v.depositMinor||''}:{})}))])]})
 }
 if(d.checkout){
  const x=d.checkout,ch=x.charge,owns=ctx.role==='P'
  add({title:'صورتحساب '+x.payeeName,text:[x.ownerKind==='private_practice'?'مطب مستقل':'کلینیک','حالت آزمایشی، بدون جابه‌جایی پول','وضعیت: '+ch.state,'تعهد: '+(ch.assessedMinor??'نامشخص')+' '+ch.currencyCode,'پرداخت ثبت‌شده: '+(ch.netReceivedMinor??'نامشخص'),'مانده: '+(ch.balanceMinor??'نامشخص'),ch.reviewRequired?'نیازمند بررسی؛ دریافت جدید منع شده':undefined,'روش پرداخت: '+({in_person:'حضوری',optional:'آنلاین اختیاری',full:'کامل آنلاین',deposit:'بیعانه'}[x.mode]||x.mode),'مبلغ قابل پرداخت آنلاین: '+x.onlineDueMinor].filter(Boolean).join('\n'),fields:[field('paymentMinor','مبلغ ریال (اختیاری برای آنلاین)',true),...(financial?[field('businessDate','تاریخ کاری شعبه YYYY-MM-DD')]:[])],actions:[
   read('رسیدهای آنلاین آزمایشی','checkoutReceipts'),
   ...(financial?[read('رسیدهای حضوری','cashReceipts'),...(!ch.reviewRequired&&ch.state==='assessed'?writes([command('ثبت نقدی نمونه','cashReceive',{amountMinor:v.paymentMinor||'',method:'cash',businessDate:v.businessDate}),command('ثبت کارت‌خوان نمونه','cashReceive',{amountMinor:v.paymentMinor||'',method:'card_terminal',businessDate:v.businessDate})]):[])]:[]),
   ...(owns&&x.onlineEnabled?writes([command('ایجاد درخواست پرداخت آزمایشی','onlineIntent',{amountMinor:v.paymentMinor||undefined})]):[])
  ]})
 }
 if(d.checkout&&financial&&d.checkout.charge.state==='assessed'&&!d.checkout.charge.reviewRequired)add({title:'تعدیل صورتحساب آزمایشی',text:'مبلغ تغییر مثبت یا منفی با علت، طبق سیاست سرور و نسخه فعلی صورتحساب. این عمل دریافت وجه نیست.',fields:[field('adjustMinor','تغییر مبلغ ریال (مثلاً -10000)'),field('adjustReason','دلیل تعدیل')],actions:writes([command('ثبت تعدیل آزمایشی','chargeAdjust',{deltaMinor:v.adjustMinor||'',reason:v.adjustReason||''})])})
 if(d.checkoutIntent)add({title:'درخواست پرداخت نمونه',text:d.checkoutIntent.amountMinor+' '+d.checkoutIntent.currencyCode+' · '+d.checkoutIntent.state+'\nاعتبار تا '+d.checkoutIntent.expiresAt+'؛ درگاه واقعی نیست.',actions:d.checkoutIntent.state==='pending'?writes([command('شبیه‌سازی موفقیت پرداخت','onlineSimulate',{success:true}),command('شبیه‌سازی عدم موفقیت','onlineSimulate',{success:false})]):[]})
 for(const r of d.checkoutReceipts||[])add({title:'رسید آنلاین نمونه · '+short(r.id),text:r.payeeName+' · '+r.signedAmountMinor+' '+r.currencyCode+' · '+r.recordedAt,fields:financial&&r.kind==='payment'?[field('refundMinor','مبلغ برگشت ریال',true),field('refundReason','دلیل بازپرداخت')]:undefined,actions:financial&&r.kind==='payment'?writes([command('ثبت بازپرداخت آنلاین آزمایشی','onlineRefund',{id:r.id,amountMinor:v.refundMinor||'',reason:v.refundReason||''})]):[]})
 for(const r of d.cashReceipts||[])add({title:'رسید حضوری '+r.receiptNumber,text:r.signedAmountMinor+' '+r.currencyCode+' · '+r.method+' · '+r.recordedAt})
 if(financial&&d.site)add({title:'صورتحساب‌ها و گزارش دریافتی '+d.site.name,text:'گزارش آزمایشی، نه گزارش تسویه بانکی یا سود.',fields:[field('from','از تاریخ YYYY-MM-DD'),field('to','تا تاریخ YYYY-MM-DD')],actions:[read('صورتحساب‌های شعبه','checkoutList',{range}),read('خلاصه دریافتی','checkoutSummary',{range})]})
 for(const x of d.checkoutList||[])add({title:x.serviceName+' · '+x.localDate,text:'مانده: '+(x.charge.balanceMinor??'نامشخص')+' '+x.charge.currencyCode,actions:[read('جزئیات مالی نوبت','checkout',{id:x.id})]})
 if(d.checkoutSummary)add({title:'جمع دریافتی و بازپرداخت نمونه',text:['آنلاین دریافت: '+d.checkoutSummary.onlineReceivedMinor,'آنلاین برگشت: '+d.checkoutSummary.onlineRefundedMinor,'خالص آنلاین: '+d.checkoutSummary.onlineNetMinor,'خالص نقد: '+d.checkoutSummary.cashNetMinor,'خالص کارت‌خوان: '+d.checkoutSummary.cardNetMinor,d.checkoutSummary.currencyCode].join('\n')})
 if(financial&&d.site)add({title:'صندوق نقد و کارت‌خوان شعبه / مطب',text:'پرداخت آنلاین در جمع صندوق فیزیکی وارد نمی‌شود.',fields:[field('businessDate','تاریخ کاری YYYY-MM-DD')],actions:[read('دریافت صندوق','cashDays',{businessDate:v.businessDate}),read('رفرش مالی','refreshProjection',{projectionKey:'finance.cash'})]})
 for(const day of d.cashDays||[])add({title:'صندوق '+day.businessDate,text:day.state+' · نقد '+day.expectedCashMinor+' · کارت '+day.expectedCardMinor+' '+day.currencyCode,fields:day.state==='open'?[field('actualCash','نقد واقعی نمونه',true),field('actualCard','کارت واقعی نمونه',true),field('closeReason','دلیل اختلاف')]:undefined,actions:day.state==='open'?writes([command('بستن صندوق آزمایشی','cashClose',{id:day.id,actualCashMinor:v.actualCash||'',actualCardMinor:v.actualCard||'',reason:v.closeReason||undefined})]):[]})
 return sections
}
