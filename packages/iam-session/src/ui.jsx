import React, {useEffect,useState,useSyncExternalStore} from 'react'
import {SessionController} from './session'
import {domainScreen} from './domain-ui'
export {useDomainFields} from './domain-ui'
export const modeRequested=()=>typeof window!=='undefined'&&new URLSearchParams(window.location.search).get('arama')==='synthetic'
export function webOptions(role){
  if(typeof window==='undefined'||location.protocol!=='https:'||!['localhost','127.0.0.1','[::1]'].includes(location.hostname)||!navigator.locks||!crypto.randomUUID) return null
  const fence='arama-synthetic-logout-pending'
  const journalKey=accountId=>'arama-synthetic-recovery-v1:'+role+':'+accountId
  try{localStorage.getItem(fence)}catch{return null}
  return {role,kind:'web',deviceLabel:'Synthetic '+role+' web',
    lock:fn=>navigator.locks.request('arama-synthetic-iam',fn),
    newKey:async()=>crypto.randomUUID(),
    journal:{get:async accountId=>localStorage.getItem(journalKey(accountId)),put:async(accountId,value)=>localStorage.setItem(journalKey(accountId),value),clear:async accountId=>localStorage.removeItem(journalKey(accountId))},
    logoutFence:{get:()=>localStorage.getItem(fence)==='1',set:value=>value?localStorage.setItem(fence,'1'):localStorage.removeItem(fence)}}
}
export const names={P:'بیمار',G:'همراه مجاز',T:'کاردرمانگر',R:'پذیرش',M:'مدیریت کلینیک',F:'مالی کلینیک'}
export const roleNames={patient:'بیمار',therapist:'کاردرمانگر',clinic:'کلینیک'}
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
    const storage=()=>{controller.externalLogout();if(!controller.snapshot().offline)void controller.revalidate()}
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
  return {recipient,setRecipient,otp,setOtp,name,setName,timezone,setTimezone,onboardingId,setOnboardingId,inviteId,setInviteId,inviteToken,setInviteToken}
}
export function useWorkflow(s){
  const scope=s.account&&s.selected?[s.account.id,s.selected.id,s.selected.role,s.selected.workspaceId,s.selected.siteId,s.selected.recordId].join(':'):''
  const initial=s.selected?.role==='F'?'finance':'schedule'
  const [entry,setEntry]=useState({scope:'',page:'schedule'})
  useEffect(()=>{if(scope)setEntry(old=>old.scope===scope?old:{scope,page:initial});else if(!s.busy)setEntry({scope:'',page:'schedule'})},[scope,initial,s.busy])
  const role=s.selected?.role
  const choices=role?[
    ...(role!=='F'?[{id:'schedule',label:'نوبت‌ها'}]:[]),
    ...(!['P','G'].includes(role)?[{id:'workspace',label:role==='F'?'شعبه و خدمات':'مراجعان و شعبه'}]:[]),
    ...(['P','G','T'].includes(role)?[{id:'care',label:'درمان و تمرین'}]:[]),
    ...(role!=='F'?[{id:'messages',label:'پیام و اعلان'}]:[]),
    ...(role!=='G'?[{id:'finance',label:'پرداخت‌ها'}]:[]),
    {id:'account',label:'حساب و دعوت'}
  ]:[]
  const page=entry.scope===scope&&choices.some(x=>x.id===entry.page)?entry.page:initial
  const select=id=>{if(scope&&choices.some(x=>x.id===id))setEntry({scope,page:id})}
  return {choices,page,select}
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
    if(s.selected)sections.push({title:'محیط انتخاب‌شده',text:s.selected.label+' — '+names[s.selected.role]+'؛ داده‌های این بخش فقط از سرور آزمایشی دریافت می‌شوند.'})
    if(s.domain?.receipt)sections.push({title:'نتیجه آخرین عملیات',text:s.domain.receipt})
    if(s.pendingCommand)sections.push({title:'نتیجه نامشخص عملیات',text:s.recoveryAvailable?'برای جلوگیری از تکرار، ابتدا از سرور بررسی کنید. اگر عملیات هنوز ثبت نشده باشد، سرور کلید قبلی را می‌بندد. هیچ داده یا پرداختی خودکار دوباره ارسال نمی‌شود.':'محیط اولیه را انتخاب کنید. اگر دسترسی آن لغو شده است، نتیجه نامشخص باقی می‌ماند.',actions:s.recoveryAvailable?[action('بررسی نتیجه و بستن کلید قبلی',()=>void c.reconcileCommand()),...(s.canRetry?[action('پیگیری همان درخواست',()=>void c.retryCommand())]:[])]:[]})
    if(s.selected&&domainFields)sections.push(...domainScreen(c,s,domainFields))
    if(!s.pendingCommand){
      if(options.role!=='patient'){
        sections.push({page:'account',title:'درخواست ثبت‌نام '+roleNames[options.role],text:'درخواست به سرور ارسال می‌شود؛ نیازمند بررسی و تایید.',fields:[field('نام آزمایشی',f.name,f.setName),field('منطقه زمانی IANA',f.timezone,f.setTimezone)],actions:[action('ارسال درخواست بررسی',()=>void c.onboarding(f.name.trim(),f.timezone.trim())),...(options.role==='therapist'?[action('ایجاد مطب مستقل (درمانگر تاییدشده)',()=>void c.privatePractice(f.name.trim(),f.timezone.trim()))]:[])]})
        sections.push({page:'account',title:'پیگیری ثبت‌نام',text:s.onboarding?'شناسه: '+s.onboarding.id+' — وضعیت: '+s.onboarding.state:'شناسه درخواست ثبت‌شده را وارد کنید.',fields:[field('شناسه درخواست',f.onboardingId,f.setOnboardingId)],actions:[action('مشاهده وضعیت',()=>void c.readOnboarding(f.onboardingId.trim()||s.onboarding?.id||''))]})
      }
      sections.push({page:'account',title:'پذیرش دعوت',text:'فقط دعوت‌نامه معتبر صادرشده توسط سرور.',fields:[field('شناسه دعوت',f.inviteId,f.setInviteId),field('توکن دعوت آزمایشی',f.inviteToken,f.setInviteToken,true)],actions:[action('پذیرش دعوت',()=>{const token=f.inviteToken;f.setInviteToken('');void c.acceptInvitation(f.inviteId.trim(),token)})]})
    }
  }
  if(s.phase==='locked')sections.push({title:'دسترسی قفل است',text:s.logoutPending?'لغو نشست در سرور تایید نشده است.':s.offline?'ارتباط قطع است؛ داده‌ها پنهان شده‌اند. هیچ درخواست جدیدی ارسال نمی‌شود.':s.connectionLost?'ارتباط با سرور قطع شد؛ ابتدا دسترسی‌ها را دوباره بررسی کنید.': 'نشست یا دسترسی‌ها باید دوباره اعتبارسنجی شوند.',actions:[...(s.logoutPending||s.offline?[]:[...(s.connectionLost?[action('بررسی دوباره اتصال',()=>void c.reconnect())]:[]),action('بررسی نشست',()=>void c.restore())]),...(s.offline&&s.logoutPending?[]:[action(s.logoutPending?'پیگیری خروج':'خروج از نشست',()=>void c.logout())]),...(s.logoutPending&&options.kind==='native'?[action('بازگشت محلی (لغو سرور تایید نشده)',()=>void c.abandonLocal())]:[])]})
  return sections
}
