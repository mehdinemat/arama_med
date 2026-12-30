import {useEffect,useState} from 'react'
const date=(n=0)=>new Date(Date.now()+n*86400000).toISOString().slice(0,10)
const initial=()=>({from:date(),to:date(7),ageAsOf:date(),duration:'45',repetitions:'5',weekdays:'1,3,5',effectiveFrom:date(1),effectiveTo:date(15),publishFrom:date(1),windowFrom:'',windowTo:''})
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
 if(!patient&&!staff)return [{title:'دسترسی عملیاتی',text:'نقش مالی به بخش بالینی و رزرو این مرحله دسترسی ندارد.'}]
 const action=(label,press)=>({label,press})
 const read=(label,kind,extra={})=>action(label,()=>void c.domainRead({kind,...extra}))
 const command=(label,kind,extra={})=>action(label,()=>void c.domainMutate({kind,...extra}))
 const field=(key,label,numeric=false)=>({label,value:v[key]||'',change:value=>f.set(key,value),numeric})
 const choice=(item,label,kind,selected)=>({id:item.id,label,selected:item.id===selected,press:()=>void c.domainRead({kind,id:item.id})})
 const range={from:v.from,to:v.to}
 const window={startsAt:v.windowFrom,endsAt:v.windowTo}
 const open=!!s.pendingCommand
 // While a command is unknown, review server projections but do not show mutation buttons.
 const writes=items=>open?[]:items
 const active=a=>['scheduled','confirmed'].includes(a.state)
 const duration=a=>(Date.parse(a.endsAt)-Date.parse(a.startsAt))/60000
 sections.push({title:'نوبت‌ها و درمان از سرور',text:d.receipt||'بازه تاریخ میلادی را انتخاب کنید. داده‌ها فقط از محیط انتخاب‌شده سرور دریافت می‌شوند.',fields:[field('from','از تاریخ YYYY-MM-DD'),field('to','تا تاریخ YYYY-MM-DD')],actions:[
  read('دریافت تقویم','agenda',{range}),read('دریافت درخواست‌های نوبت','requests'),
  ...(patient?[read('پرونده خودم','ownRecord'),read('خدمت‌های مجاز برای درخواست جدید','bookingOptions'),read('برنامه‌های منتشرشده','plans'),read('خلاصه پیشرفت','progress',{range})]:[read('شعبه‌های مجاز','sites')]),
  ...(therapist?[read('بانک تمرین','exercises'),read('زمان‌های مسدود شخصی','blocks')]:[])
 ]})
 if(d.agenda)sections.push({title:'تقویم تأییدشده سرور',empty:!d.agenda.length?'در بازه انتخاب‌شده نوبتی وجود ندارد.':undefined,text:d.range?d.range.from+' تا '+d.range.to:undefined})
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
  sections.push({title:'نوبت '+a.service.name+' · '+short(a.id),text:[a.patientDisplayName,a.practitioner.displayName,a.site.name,timeText(a),apptLabels[a.state]||a.state,a.arrivalAt?'ورود ثبت شده: '+a.arrivalAt:''].filter(Boolean).join('\n'),fields:patient&&active(a)?[field('windowFrom','شروع زمان پیشنهادی ISO با منطقه زمانی'),field('windowTo','پایان زمان پیشنهادی ISO با منطقه زمانی')]:undefined,actions:writes(actions)})
 }
 if(d.requests)sections.push({title:'درخواست‌های نوبت',empty:!d.requests.length?'درخواستی وجود ندارد.':undefined})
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
  sections.push({title:kindLabels[r.kind]+' · '+short(r.id),text:[requestLabels[r.state],r.isDue?'مهلت گذشته؛ نیازمند تعیین وضعیت سرور':'',...r.desiredWindows.map(windowText),staff&&r.kind==='new'?'برای بررسی نوبت جدید، شعبه و خدمت '+short(r.serviceId)+' را انتخاب و درمانگران مجاز آن را دریافت کنید.':'',staff&&r.kind==='reschedule'?'نوبت مرتبط '+short(r.appointmentId)+' باید در تقویم دریافت شده باشد.':''].filter(Boolean).join('\n'),actions:writes(actions)})
 }
 if(patient&&d.bookingOptions){
  sections.push({title:'خدمت‌های قابل درخواست',empty:!d.bookingOptions.length?'خدمتی برای درخواست جدید در مجوز فعلی وجود ندارد.':undefined,fields:[field('windowFrom','شروع بازه پیشنهادی ISO با offset'),field('windowTo','پایان بازه پیشنهادی ISO با offset')]})
  for(const o of d.bookingOptions)sections.push({title:o.service.name+' · '+o.site.name+' · '+short(o.id),text:'منطقه زمانی '+o.site.timezone+'؛ مدت‌های مجاز '+o.service.durationsMinutes.join('، ')+' دقیقه. ثبت درخواست به معنی رزرو نیست.',actions:writes([command('ارسال درخواست نوبت','newRequest',{optionId:o.id,window})])})
 }
 if(staff&&d.sites)sections.push({title:'شعبه و مطب',empty:!d.sites.length?'شعبه مجاز وجود ندارد.':undefined,choices:d.sites.map(site=>choice(site,site.name,'site',d.site?.id))})
 if(staff&&d.site)sections.push({title:'شعبه انتخاب‌شده: '+d.site.name,text:d.site.timezone,fields:[field('q','جستجوی نام مراجع آزمایشی')],actions:[read('مراجعان این شعبه','records',{q:v.q}),read('خدمت‌های این شعبه','services'),read('شیفت‌های مجاز','shifts')]})
 if(staff&&d.site)sections.push({title:'مراجع جدید آزمایشی',text:'ثبت در همین شعبه و محیط کاری؛ اطلاعات واقعی وارد نکنید.',fields:[field('recordName','نام مراجع آزمایشی'),field('ageMonths','سن گزارش‌شده (ماه؛ اختیاری)',true),field('ageAsOf','تاریخ گزارش سن YYYY-MM-DD')],actions:writes([command('ایجاد پرونده','createRecord',{name:v.recordName||'',...(v.ageMonths?{ageMonths:Number(v.ageMonths),ageAsOf:v.ageAsOf}:{})})])})
 if(d.records)sections.push({title:'فهرست مراجعان مجاز',empty:!d.records.length?'نتیجه‌ای یافت نشد.':undefined,choices:d.records.map(r=>choice(r,r.displayName,'record',d.record?.id))})
 if(d.record){
  sections.push({title:'پرونده: '+d.record.displayName,text:[d.record.state,d.record.reportedAgeMonths!==undefined?d.record.reportedAgeMonths+' ماه':undefined,d.record.birthDate,d.record.contact].filter(Boolean).join(' · '),actions:therapist?[read('پرونده‌های درمانی مجاز','cases'),read('برنامه‌های منتشرشده','plans'),read('خلاصه پیشرفت','progress',{range})]:[]})
  if(staff)sections.push({title:'ویرایش اداری پرونده',fields:[field('updateName','نام جدید آزمایشی')],actions:writes([command('ذخیره نام','updateRecord',{name:v.updateName||''})])})
  if(therapist)sections.push({title:'ایجاد پرونده درمانی',text:'دسترسی درمانی مستقل بر اساس انتساب تأییدشده سرور.',fields:[field('caseCategory','دسته درمان')],actions:writes([command('ایجاد پرونده درمانی','createCase',{category:v.caseCategory||''})])})
 }
 if(d.services)sections.push({title:'خدمات قابل انتخاب',empty:!d.services.length?'خدمت فعالی وجود ندارد.':undefined,choices:d.services.map(svc=>choice(svc,svc.name+' · '+short(svc.id),'service',d.service?.id))})
 if(d.service)sections.push({title:'خدمت انتخاب‌شده: '+d.service.name,text:'مدت‌های مجاز: '+d.service.durationsMinutes.join('، ')+' دقیقه',fields:[field('duration','مدت جلسه (دقیقه)',true)],actions:[read('درمانگران واجد شرایط','providers')]})
 if(d.providers)sections.push({title:'درمانگران مجاز خدمت',empty:!d.providers.length?'درمانگر فعالی برای این خدمت وجود ندارد.':undefined,text:'شناسه‌های برگردانده‌شده سرور: '+d.providers.filter(p=>!p.revokedAt).map(p=>short(p.practitionerId)).join('، '),actions:d.record?d.providers.filter(p=>!p.revokedAt).map(p=>read('بررسی ظرفیت رزرو · '+short(p.practitionerId),'preview',{purpose:'book',practitionerId:p.practitionerId,duration:Number(v.duration),range})):[]})
 if(d.preview){
  sections.push({title:'زمان‌های آزاد پیشنهادی سرور',text:'نتیجه بررسی ظرفیت قطعی نیست؛ تنها پس از پاسخ موفق ثبت نوبت، رزرو انجام شده است.',empty:!d.preview.windows.length?'زمانی متناسب یافت نشد.':undefined,actions:writes(d.preview.windows.map(w=>command((d.preview.purpose==='book'?'رزرو':d.preview.purpose==='approve'?'تأیید درخواست':'ثبت تغییر')+' · '+windowText(w),d.preview.purpose==='book'?'book':d.preview.purpose==='approve'?'approveSlot':'reschedule',{startsAt:w.startsAt})))})
 }
 if(d.shifts)sections.push({title:'شیفت‌های مجاز',text:d.shifts.map(x=>weekdaysLabel([x.weekday])+' · '+x.localStart+' تا '+x.localEnd+' · '+short(x.practitionerId)).join('\n'),empty:!d.shifts.length?'شیفتی یافت نشد.':undefined})
 if(d.blocks)sections.push({title:'زمان‌های مسدود شخصی',text:d.blocks.filter(x=>!x.revokedAt).map(windowText).join('\n'),empty:!d.blocks.length?'زمان مسدودی وجود ندارد.':undefined})
 if(d.cases)sections.push({title:'پرونده‌های درمانی منتسب',empty:!d.cases.length?'پرونده درمانی فعال و منتسب وجود ندارد.':undefined,choices:d.cases.map(x=>choice(x,x.category+' · '+short(x.id),'case',d.careCase?.id))})
 if(d.careCase){
  sections.push({title:'پرونده درمانی · '+d.careCase.category,text:d.careCase.state,actions:[read('هدف‌های درمان','goals'),read('پیش‌نویس‌های خودم','drafts'),read('یادداشت‌های مجاز','notes')]})
  sections.push({title:'هدف جدید',fields:[field('goalTitle','عنوان هدف'),field('goalTarget','معیار هدف')],actions:writes([command('ثبت هدف','goal',{title:v.goalTitle||'',target:v.goalTarget||''})])})
  sections.push({title:'یادداشت بالینی خصوصی',fields:[field('noteBody','متن یادداشت آزمایشی')],actions:writes([command('ثبت یادداشت خصوصی','note',{body:v.noteBody||''})])})
 }
 for(const g of d.goals||[])sections.push({title:'هدف: '+g.title+' · '+short(g.id),text:g.target+' · '+(goalLabels[g.state]||g.state),actions:writes(g.state==='active'?[command('ثبت دستی دستیابی به هدف','goalChange',{id:g.id,state:'achieved'}),command('پایان هدف','goalChange',{id:g.id,state:'ended'})]:[])})
 if(d.exercises){
  sections.push({title:'بانک تمرین مجاز',text:d.exercises.map(e=>e.title+' · '+doseText(e.defaultDose)).join('\n'),empty:!d.exercises.length?'تمرینی در بانک وجود ندارد.':undefined})
  sections.push({title:'تمرین جدید آزمایشی',fields:[field('exerciseTitle','عنوان تمرین'),field('exerciseCategory','دسته تمرین'),field('exerciseInstructions','دستور تمرین آزمایشی'),field('repetitions','تعداد تکرار',true)],actions:writes([command('ثبت تمرین','exercise',{title:v.exerciseTitle||'',category:v.exerciseCategory||'',instructions:v.exerciseInstructions||'',repetitions:Number(v.repetitions)})])})
 }
 if(d.drafts)sections.push({title:'پیش‌نویس‌های موجود',empty:!d.drafts.length?'پیش‌نویسی وجود ندارد.':undefined,choices:d.drafts.map(p=>choice(p,p.title+' · '+short(p.id),'draft',d.draft?.id))})
 if(d.careCase&&d.site&&d.exercises){
  sections.push({title:d.draft?'افزودن تمرین به پیش‌نویس':'ساخت برنامه درمانی',text:d.draft?'تمرین جدید به موارد فعلی اضافه می‌شود؛ موارد قبلی حذف نمی‌شوند.':'تمرین اول برنامه را انتخاب کنید؛ سپس می‌توانید موارد بیشتری اضافه کنید.',fields:[...(d.draft?[]:[field('planTitle','عنوان برنامه'),field('effectiveFrom','شروع برنامه YYYY-MM-DD'),field('effectiveTo','پایان برنامه YYYY-MM-DD')]),field('weekdays','روزها ISO: 1 دوشنبه تا 7 یکشنبه، با کاما'),field('repetitions','تکرار',true)],actions:writes(d.exercises.map(e=>command((d.draft?'افزودن ':'ساخت برنامه با ')+e.title,d.draft?'draftPatch':'draftCreate',{title:v.planTitle||'',effectiveFrom:v.effectiveFrom,effectiveTo:v.effectiveTo,exerciseVersionId:e.versionId,weekdays:(v.weekdays||'').split(',').map(n=>Number(n.trim())),repetitions:Number(v.repetitions)})))})
 }
 if(d.draft)sections.push({title:'پیش‌نویس: '+d.draft.title,text:d.draft.effectiveFrom+' تا '+d.draft.effectiveTo+' · '+d.draft.timezone+'\n'+d.draft.items.map(i=>(d.exercises?.find(e=>e.versionId===i.exerciseVersionId)?.title||short(i.exerciseVersionId))+' · '+doseText(i.dose)+' · '+weekdaysLabel(i.weekdays)).join('\n'),fields:[field('publishFrom','تاریخ موثر انتشار YYYY-MM-DD')],actions:writes([command('انتشار برنامه در سرور','publish',{effectiveFrom:v.publishFrom}),command('حذف پیش‌نویس','discard')])})
 if(d.plans)sections.push({title:'برنامه‌های منتشرشده',empty:!d.plans.length?'برنامه منتشرشده‌ای وجود ندارد.':undefined,choices:d.plans.map(p=>choice(p,p.title+' · '+p.effectiveFrom,'plan',d.plan?.id))})
 if(d.plan)sections.push({title:'برنامه: '+d.plan.title,text:d.plan.effectiveFrom+' تا '+d.plan.effectiveTo+' · '+d.plan.timezone+'\n'+d.plan.items.map(i=>i.exercise.title+' · '+doseText(i.dose)+' · '+weekdaysLabel(i.weekdays)).join('\n'),actions:[read('دریافت تمرین‌های این بازه','occurrences',{range})]})
 if(d.occurrences)sections.push({title:'تمرین‌های برنامه',empty:!d.occurrences.length?'تمرینی در این بازه وجود ندارد.':undefined})
 for(const o of d.occurrences||[]){
  sections.push({title:o.item.title+' · '+o.date+' · '+short(o.id),text:[o.instructions||o.item.instructions,doseText(o.dose),o.outcome?'نتیجه: '+outcomeLabels[o.outcome.result]:'گزارش نشده',!o.eligible?'خارج از دامنه ثبت فعلی':undefined].filter(Boolean).join('\n'),fields:o.eligible?[field('outcomeFeedback','بازخورد اختیاری'),...(o.outcome?[field('amendReason','دلیل اصلاح نتیجه')]:[])]:undefined,actions:o.eligible?writes(Object.entries(outcomeLabels).map(([result,label])=>command((o.outcome?'اصلاح: ':'ثبت: ')+label,o.outcome?'amend':'report',{id:o.id,result,feedback:v.outcomeFeedback,reason:v.amendReason||''}))):[]})
 }
 if(d.progress)sections.push({title:'خلاصه پیشرفت ثبت‌شده',text:'تمرین‌های موعدرسیده: '+d.progress.due+'\nگزارش‌شده: '+d.progress.reported+'\nبدون گزارش: '+d.progress.missing+'\nتکمیل‌شده: '+d.progress.completed+'\nدرصد تکمیل: '+(d.progress.completionPercent===null?'نامشخص':d.progress.completionPercent+'٪')})
 for(const n of d.notes||[])sections.push({title:(n.kind==='clinical'?'یادداشت خصوصی':'نسخه اشتراک‌گذاری‌شده')+' · '+short(n.kind==='clinical'?n.id:n.shareId),text:n.authorLabel+' · '+n.recordedAt+'\n'+(n.kind==='clinical'?n.body:n.sharedExcerpt),fields:n.kind==='clinical'?[field('reviseBody','متن اصلاح‌شده'),field('reviseReason','دلیل اصلاح')]:undefined,actions:n.kind==='clinical'?writes([command('ثبت نسخه اصلاح‌شده','reviseNote',{id:n.id,body:v.reviseBody||'',reason:v.reviseReason||''})]):[]})
 return sections
}
