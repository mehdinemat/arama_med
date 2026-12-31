import React, {useEffect,useState,useSyncExternalStore} from 'react'
import {SessionController} from './session'
import {domainScreen} from './domain-ui'
export {useDomainFields} from './domain-ui'
const logoutFenceKey='arama-synthetic-logout-pending'
export const modeRequested=()=>typeof window!=='undefined'&&new URLSearchParams(window.location.search).get('arama')==='synthetic'
export function webOptions(role){
  if(typeof window==='undefined'||location.protocol!=='https:'||!['localhost','127.0.0.1','[::1]'].includes(location.hostname)||!navigator.locks||!crypto.randomUUID) return null
  const fence=logoutFenceKey
  const journalKey=accountId=>'arama-synthetic-recovery-v1:'+role+':'+accountId
  try{localStorage.getItem(fence)}catch{return null}
  return {role,kind:'web',deviceLabel:'Synthetic '+role+' web',
    lock:fn=>navigator.locks.request('arama-synthetic-iam',fn),
    newKey:async()=>crypto.randomUUID(),
    journal:{get:async accountId=>localStorage.getItem(journalKey(accountId)),put:async(accountId,value)=>localStorage.setItem(journalKey(accountId),value),clear:async accountId=>localStorage.removeItem(journalKey(accountId))},
    logoutFence:{get:()=>localStorage.getItem(fence)==='1',set:value=>value?localStorage.setItem(fence,'1'):localStorage.removeItem(fence)}}
}
export const names={P:'بیمار',G:'همراه مجاز',T:'کاردرمانگر',R:'پذیرش',M:'مدیریت کلینیک',F:'مالی کلینیک',O:'اپراتور مستقل'}
export const roleNames={patient:'بیمار',therapist:'کاردرمانگر',clinic:'کلینیک',operator:'پنل داخلی اپراتور'}
export const blocked='حالت آزمایشی وب فقط روی HTTPS محلی و مرورگر دارای قفل نشست فعال است.'
export function useIam(options){
  const [controller]=useState(()=>new SessionController(options))
  const state=useSyncExternalStore(controller.subscribe,controller.snapshot,controller.snapshot)
  useEffect(()=>{
    if(options.kind!=='web'){void controller.restore();return}
    if(navigator.onLine===false)controller.networkChanged(false);else void controller.restore()
    const focus=()=>{controller.externalLogout();if(navigator.onLine===false)controller.networkChanged(false);else if(controller.snapshot().offline)controller.networkChanged(true);else if(controller.snapshot().connectionLost)void controller.reconnect();else void controller.revalidate()}
    const offline=()=>controller.networkChanged(false)
    const online=()=>controller.networkChanged(true)
    const visibility=()=>{if(document.visibilityState==='visible')focus()}
    const storage=event=>{
      // Read the event value, not just current storage: a fast set/remove can
      // complete before the observing tab's event handler runs.
      controller.externalLogout(event.key===logoutFenceKey&&event.newValue==='1')
      if(!controller.snapshot().offline)void controller.revalidate()
    }
    window.addEventListener('offline',offline);window.addEventListener('online',online);window.addEventListener('focus',focus);window.addEventListener('storage',storage);document.addEventListener('visibilitychange',visibility)
    return()=>{window.removeEventListener('offline',offline);window.removeEventListener('online',online);window.removeEventListener('focus',focus);window.removeEventListener('storage',storage);document.removeEventListener('visibilitychange',visibility)}
  },[controller,options.kind])
  return [controller,state]
}
export function useFields(){
  const [recipient,setRecipient]=useState('fixture-')
  const [otp,setOtp]=useState('')
  const [name,setName]=useState('')
  const [timezone,setTimezone]=useState('Asia/Tehran')
  const [onboardingId,setOnboardingId]=useState('')
  const [inviteId,setInviteId]=useState('')
  const [inviteToken,setInviteToken]=useState('')
  const [accountEdit,setAccountEdit]=useState(null)
  return {recipient,setRecipient,otp,setOtp,name,setName,timezone,setTimezone,onboardingId,setOnboardingId,inviteId,setInviteId,inviteToken,setInviteToken,accountEdit,setAccountEdit}
}
// Same tuple used by the controller; no persisted route or form state.
export const scopeKey=s=>s.phase==='connected'&&s.account&&s.selected?JSON.stringify([s.account.id,s.selected.id,s.selected.role,s.selected.workspaceId,s.selected.siteId,s.selected.recordId,s.selected.recordState]):''
export function workflowChoices(role,recordState){
 if(!role)return []
 if(role==='O')return [{id:'home',label:'صف بررسی ثبت‌نام'}]
 if(recordState==='archived')return [{id:'home',label:'سوابق پرونده بایگانی‌شده'}]
 const patient=['P','G'].includes(role),therapist=role==='T',clinic=['R','M','F'].includes(role),financial=role==='F'
 return [
  {id:'home',label:'امروز'},
  ...(!financial?[{id:'schedule',label:'نوبت‌ها'},{id:'requests',label:'درخواست‌های نوبت'}]:[]),
  ...(!patient&&!financial?[{id:'booking',label:'رزرو نوبت'}]:[]),
  ...(!patient?[{id:'workspace',label:financial?'شعبه و خدمات':'مراجعان و شعبه'}]:[]),
  ...(patient||therapist?[{id:'care',label:patient?'برنامه و تمرین':'درمان و تمرین'},{id:'training',label:'تمرین‌ها'},{id:'progress',label:'روند پیشرفت'}]:[]),
  ...(!financial?[{id:'messages',label:'پیام و اعلان'}]:[]),
  ...(role!=='G'?[{id:'finance',label:clinic?'صندوق و پرداخت':'پرداخت‌ها'}]:[]),
  {id:'account',label:patient?'حساب من':'حساب و دعوت'}
 ]
}
export function useWorkflow(s){
  const scope=scopeKey(s)
  const [entry,setEntry]=useState({scope:'',page:'home'})
  useEffect(()=>{if(scope)setEntry(old=>old.scope===scope?old:{scope,page:'home'});else if(!s.busy)setEntry({scope:'',page:'home'})},[scope,s.busy])
  const choices=workflowChoices(s.selected?.role,s.selected?.recordState)
  const page=entry.scope===scope&&choices.some(x=>x.id===entry.page)?entry.page:'home'
  const select=id=>{if(scope&&choices.some(x=>x.id===id))setEntry({scope,page:id})}
  return {choices,page,select,title:choices.find(x=>x.id===page)?.label}
}
// Shared, presentation-only action model. Never expose raw access/refresh tokens to the UI.
export function screen(c,s,f,options,domainFields){
  const sections=[]
  const field=(label,value,change,secret=false,numeric=false)=>({label,value,change,secret,numeric})
  const action=(label,press)=>({label,press})
  if(s.phase==='signedOut'||s.phase==='challenge'){
    sections.push({title:'ورود آزمایشی',text:'فقط شناسه مصنوعی fixture-*؛ شماره موبایل واقعی وارد نکنید.',fields:[field('شناسه آزمایشی',f.recipient,f.setRecipient)],actions:[action('دریافت کد آزمایشی',()=>{f.setOtp('');void c.requestCode(f.recipient.trim())})]})
    if(s.phase==='challenge')sections.push({title:'تایید کد',text:'کد ۶ رقمی را از صندوق آزمایشی توسعه دریافت کنید.',fields:[field('کد یک‌بارمصرف',f.otp,f.setOtp,true,true)],actions:[action('ورود',()=>{const otp=f.otp;f.setOtp('');void c.verify(otp)})]})
  }
  if(s.phase==='connected'){
    sections.push({title:s.account.displayName,text:'نشست تأییدشده سرور. انتخاب نقش و محیط کاری از مجوزهای سرور انجام می‌شود.',choices:s.contexts.map(context=>({id:context.id,label:context.label+' — '+names[context.role],selected:context.id===s.selected?.id,press:()=>void c.select(context.id)})),empty:s.contexts.length===0?'هنوز دسترسی فعال برای این اپ وجود ندارد.':undefined,actions:[action('بررسی دوباره دسترسی‌ها',()=>void c.revalidate()),action('تازه‌سازی نشست',()=>void c.restore()),action('خروج',()=>void c.logout())]})
    if(options.role!=='operator'&&s.selected?.recordState!=='archived'){
      const edit=f.accountEdit?.id===s.account.id&&f.accountEdit.revision===s.account.revision?f.accountEdit:null
      sections.push({page:'account',title:'نام حساب آزمایشی',text:'فقط نام نمایشی حساب فعلی. شماره تماس و هویت واقعی تغییر نمی‌کنند.',fields:[field('نام نمایشی',edit?.name??s.account.displayName,name=>f.setAccountEdit({id:s.account.id,revision:s.account.revision,name}))],actions:!s.pendingCommand&&edit?[action('ثبت نام نمایشی',()=>{f.setAccountEdit(null);void c.updateAccount(edit.name,edit.revision)})]:[]})
    }
    if(s.selected)sections.push({title:'محیط انتخاب‌شده',text:s.selected.label+' — '+names[s.selected.role]+'؛ داده‌های این بخش فقط از سرور آزمایشی دریافت می‌شوند.'})
    if(s.domain?.receipt)sections.push({title:'نتیجه آخرین عملیات',text:s.domain.receipt})
    if(s.pendingCommand)sections.push({title:'نتیجه نامشخص عملیات',text:s.recoveryAvailable?'برای جلوگیری از تکرار، ابتدا از سرور بررسی کنید. اگر عملیات هنوز ثبت نشده باشد، سرور کلید قبلی را می‌بندد. هیچ داده یا پرداختی خودکار دوباره ارسال نمی‌شود.':'محیط اولیه را انتخاب کنید. اگر دسترسی آن لغو شده است، نتیجه نامشخص باقی می‌ماند.',actions:s.recoveryAvailable?[action('بررسی نتیجه و بستن کلید قبلی',()=>void c.reconcileCommand()),...(s.canRetry?[action('پیگیری همان درخواست',()=>void c.retryCommand())]:[])]:[]})
    if(s.selected&&domainFields)sections.push(...domainScreen(c,s,domainFields))
    if(!s.pendingCommand){
      if(['therapist','clinic'].includes(options.role)){
        sections.push({page:'account',title:'درخواست ثبت‌نام '+roleNames[options.role],text:'درخواست به سرور ارسال می‌شود؛ نیازمند بررسی و تایید.',fields:[field('نام آزمایشی',f.name,f.setName),field('منطقه زمانی IANA',f.timezone,f.setTimezone)],actions:[action('ارسال درخواست بررسی',()=>void c.onboarding(f.name.trim(),f.timezone.trim())),...(options.role==='therapist'?[action('ایجاد مطب مستقل (درمانگر تاییدشده)',()=>void c.privatePractice(f.name.trim(),f.timezone.trim()))]:[])]})
        sections.push({page:'account',title:'پیگیری ثبت‌نام',text:s.onboarding?'شناسه: '+s.onboarding.id+' — وضعیت: '+s.onboarding.state:'شناسه درخواست ثبت‌شده را وارد کنید.',fields:[field('شناسه درخواست',f.onboardingId,f.setOnboardingId)],actions:[action('دریافت درخواست‌های خودم',()=>void c.listOnboarding()),action('مشاهده وضعیت',()=>void c.readOnboarding(f.onboardingId.trim()||s.onboarding?.id||''))]})
        if(s.myOnboarding)sections.push({page:'account',title:'درخواست‌های ثبت‌نام من',empty:!s.myOnboarding.length?'درخواستی ثبت نشده است.':undefined,choices:s.myOnboarding.map(r=>({id:r.id,label:r.name+' · '+({pending:'در انتظار بررسی',approved:'تأییدشده',rejected:'ردشده'}[r.state]||r.state),press:()=>void c.readOnboarding(r.id)}))})
      }
      if(options.role!=='operator'&&s.selected?.recordState!=='archived')sections.push({page:'account',title:'پذیرش دعوت',text:'فقط دعوت‌نامه معتبر صادرشده توسط سرور.',fields:[field('شناسه دعوت',f.inviteId,f.setInviteId),field('توکن دعوت آزمایشی',f.inviteToken,f.setInviteToken,true)],actions:[action('پذیرش دعوت',()=>{const token=f.inviteToken;f.setInviteToken('');void c.acceptInvitation(f.inviteId.trim(),token)})]})
    }
  }
  if(s.phase==='locked')sections.push({title:'دسترسی قفل است',text:s.logoutPending?'لغو نشست در سرور تایید نشده است.':s.offline?'ارتباط قطع است؛ داده‌ها پنهان شده‌اند. هیچ درخواست جدیدی ارسال نمی‌شود.':s.connectionLost?'ارتباط با سرور قطع شد؛ ابتدا دسترسی‌ها را دوباره بررسی کنید.': 'نشست یا دسترسی‌ها باید دوباره اعتبارسنجی شوند.',actions:[...(s.logoutPending||s.offline?[]:[...(s.connectionLost?[action('بررسی دوباره اتصال',()=>void c.reconnect())]:[]),action('بررسی نشست',()=>void c.restore())]),...(s.offline&&s.logoutPending?[]:[action(s.logoutPending?'پیگیری خروج':'خروج از نشست',()=>void c.logout())]),...(s.logoutPending&&options.kind==='native'?[action('بازگشت محلی (لغو سرور تایید نشده)',()=>void c.abandonLocal())]:[])]})
  return sections
}
