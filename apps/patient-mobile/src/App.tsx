import React, {useEffect,useRef,useState} from 'react'
import {ActivityIndicator,Alert,Animated,BackHandler,ImageBackground,KeyboardAvoidingView,NativeModules,Pressable,ScrollView,StatusBar,TextInput,View} from 'react-native'
import type {Appointment,DB} from '@arama/types'
import {seed} from '@arama/services/store'
import {addDays,dateText,dayIndex,fa,today,uid} from '@arama/utils'
import {activities,appointmentsFor,gardenFor,gardenStage,initialPreferences,nextDate,outcomeTitles,report,requestAppointment,stageNames,upcoming,type Activity,type Preferences} from './model'
import {Avatar,Button,Card,c,Field,Item,Pill,s,Txt} from './ui'

type Page='خانه'|'برنامه'|'جلسه‌ها'|'پیام‌ها'|'حساب من'|'تمرین'|'باغ آراما'|'روند تمرین‌ها'|'جزئیات جلسه'|'انتخاب پرونده'|'خروج از حالت کودک'
type Saved={db:DB;prefs:Preferences}
const tabs=['خانه','برنامه','جلسه‌ها','پیام‌ها','حساب من'] as const
const glyphs=['⌂','▦','◷','✉','◉']
const records=NativeModules.AramaPatientRecords as {read():Promise<string|null>;write(value:string):Promise<void>}
export default function App(){
 const [saved,setSaved]=useState<Saved>(),[error,setError]=useState(false),[rev,retry]=useState(0),[page,setPage]=useState<Page>('خانه'),[selected,setSelected]=useState(''),[date,setDate]=useState(today),[note,setNote]=useState(''),[request,setRequest]=useState(''),[query,setQuery]=useState(''),[answer,setAnswer]=useState(''),[challenge,setChallenge]=useState([7,8])
 const scroller=useRef<ScrollView>(null),busy=useRef(false)
 useEffect(()=>{let live=true;(async()=>{try{setError(false);const raw=await records.read();const value:Saved=raw?JSON.parse(raw):{db:seed(),prefs:{...initialPreferences}};if(!raw)await records.write(JSON.stringify(value));if(live)setSaved(value)}catch{if(live)setError(true)}})();return()=>{live=false}},[rev])
 const back=()=>{if(page==='خانه')return false;setPage(page==='تمرین'?'برنامه':page==='باغ آراما'||page==='روند تمرین‌ها'||page==='انتخاب پرونده'?'حساب من':page==='جزئیات جلسه'?'جلسه‌ها':'خانه');return true}
 useEffect(()=>{const sub=BackHandler.addEventListener('hardwareBackPress',back);return()=>sub.remove()},[page])
 useEffect(()=>{scroller.current?.scrollTo({y:0,animated:false});setRequest('')},[page,selected])
 async function persist(next:Saved,after?:()=>void){if(busy.current)return;busy.current=true;try{await records.write(JSON.stringify(next));setSaved(next);after?.()}catch{Alert.alert('ذخیره نشد','حافظهٔ گوشی را بررسی کن و دوباره تلاش کن.')}finally{busy.current=false}}
 const db=saved?.db,prefs=saved?.prefs
 if(!db||!prefs)return <View style={{flex:1,alignItems:'center',justifyContent:'center',backgroundColor:c.bg}}>{error?<Button title="تلاش دوباره" onPress={()=>retry(rev+1)}/>:<ActivityIndicator color={c.accent}/>}</View>
 const people=db.patients.filter(p=>!p.archived),person=people.find(p=>p.id===prefs.patientId)||people[0],pid=person?.id||'p2',name=person?.name.split(' ')[0]||'دوست من',garden=gardenFor(prefs,pid),todayList=activities(db,pid,today),pending=todayList.filter(a=>a.outcome===5),first=pending[0],visits=upcoming(db,person),nextVisit=visits[0],entry=activities(db,pid,date).find(a=>a.id===selected),appt=db.appointments.find(a=>a.id===selected),large=prefs.large||prefs.mode==='simple'
 const storePrefs=(patch:Partial<Preferences>,after?:()=>void)=>persist({...saved,prefs:{...prefs,...patch}},after)
 const gardenUpdate=(patch:Partial<ReturnType<typeof gardenFor>>)=>storePrefs({gardens:{...prefs.gardens,[pid]:{...garden,...patch}}})
 const go=(p:Page,id?:string)=>{setSelected(id||'');setPage(p)}
 const sendOutcome=(a:Activity,result:number,feedback='')=>{const nextDb=report(db,a,result,pid,prefs.caregiver?'همراه مراجع':'مراجع',feedback);const nextPrefs=result<3&&!garden.credited.includes(a.id)?{...prefs,gardens:{...prefs.gardens,[pid]:{...garden,credited:[...garden.credited,a.id]}}}:prefs;persist({...saved,db:nextDb,prefs:nextPrefs},()=>setPage('خانه'))}
 const completed=todayList.filter(a=>a.outcome!==5).length
 const mainPage=page==='خانه'||tabs.includes(page as any)
 return <KeyboardAvoidingView style={{flex:1,backgroundColor:c.bg,direction:'ltr'}} behavior="height"><StatusBar backgroundColor={c.bg} barStyle="dark-content"/><View style={{flex:1}}>
  <View style={[s.row,{paddingHorizontal:17,paddingVertical:10}]}>
   {!mainPage&&<Pressable onPress={back} style={{padding:8}}><Txt size={24} tone={c.accent}>›</Txt></Pressable>}
   {mainPage&&<Avatar n={person?.avatar}/>}
   <View style={{flex:1}}><Txt bold size={page==='خانه'?21:19} large={prefs.large}>{page==='خانه'?`سلام ${name} جان`:page}</Txt><Txt tone={c.muted} size={12}>{dateText(today,true)}{prefs.caregiver?' · همراه بیمار':''}</Txt></View>
   {page==='خانه'&&prefs.mode!=='child'&&<Pressable onPress={()=>go('روند تمرین‌ها')} style={{padding:8}}><Txt size={22} tone={c.accent}>◷</Txt></Pressable>}
   {page==='خانه'&&prefs.mode==='child'&&<Pressable accessibilityLabel="خروج از حالت کودک" onPress={()=>{setChallenge([Math.floor(Math.random()*8)+4,Math.floor(Math.random()*8)+4]);setAnswer('');setPage('خروج از حالت کودک')}} style={{padding:8}}><Txt size={22} tone={c.accent}>🔒</Txt></Pressable>}
  </View>
  <ScrollView ref={scroller} keyboardShouldPersistTaps="handled" contentContainerStyle={{paddingHorizontal:16,paddingBottom:28,gap:12}}>
   {page==='خانه'&&<>
    <ImageBackground source={require('../assets/lake.png')} resizeMode="cover" imageStyle={{borderRadius:23}} style={{height:172,borderRadius:23,overflow:'hidden',justifyContent:'flex-end',backgroundColor:'#17624f'}}>
     <View style={{padding:16,backgroundColor:'#143f37b8',gap:3}}><Txt tone="#e5f3dd" size={13}>برنامهٔ امروز</Txt><Txt bold size={25} tone="white">{!todayList.length?'امروز وقت استراحته':!pending.length?'آفرین، همه را ثبت کردی!':`قدم بعدی: ${first?.exercise.title}`}</Txt><Txt tone="white">{todayList.length?`${fa(completed)} از ${fa(todayList.length)} تمرین ثبت شده`:'گیاهت منتظرته'}</Txt></View>
    </ImageBackground>
    {prefs.garden&&<Pressable onPress={()=>go('باغ آراما')} style={[s.row,{justifyContent:'space-between',padding:14,backgroundColor:'#edf5e9',borderRadius:18}]}><View><Txt bold>🌱 باغ آراما</Txt><Txt size={13} tone={c.muted}>{stageNames[gardenStage(garden.credited.length)]} · {garden.plant}</Txt></View><Txt tone={c.accent}>دیدن باغ ‹</Txt></Pressable>}
    {first?<Card style={{gap:11}}><Txt tone={c.muted} size={13}>{first.plan.title} · تمرین بعدی</Txt><View style={s.row}><View style={[s.icon,{width:62,height:62}]}><Txt size={30}>{exerciseGlyph(first.exercise.id)}</Txt></View><View style={{flex:1}}><Txt bold size={19} large={prefs.large}>{first.exercise.title}</Txt><Txt tone={c.muted} size={13}>{fa(first.item.duration)} دقیقه · {fa(first.item.reps)} نوبت</Txt></View></View><Button primary title={prefs.mode==='child'?'بزن بریم!':'شروع تمرین'} onPress={()=>go('تمرین',first.id)}/></Card>:<Card style={{alignItems:'center'}}><Txt size={30}>{todayList.length?'🌿':'🍃'}</Txt><Txt bold size={18}>{todayList.length?'تمرین‌های امروز ثبت شد':'امروز تمرینی نداری'}</Txt><Button title="دیدن برنامهٔ فردا" onPress={()=>{setDate(addDays(today,1));go('برنامه')}}/></Card>}
    {prefs.mode==='standard'&&todayList.filter(a=>a.id!==first?.id).map(a=><Item key={a.id} title={a.exercise.title} detail={a.outcome===5?'در انتظار انجام':outcomeTitles[a.outcome]} icon={exerciseGlyph(a.exercise.id)} onPress={()=>go('تمرین',a.id)}/>)}
    {nextVisit&&<><Txt bold size={18}>جلسهٔ بعدی</Txt><Item title={`${dateText(nextVisit.date)} · ساعت ${fa(nextVisit.time)}`} detail={`${nextVisit.location} · ${nextVisit.status}`} icon="🗓️" onPress={()=>go('جزئیات جلسه',nextVisit.id)}/></>}
   </>}
   {page==='برنامه'&&<>
    <Card><View style={[s.row,{justifyContent:'space-between'}]}><Button small title="روز قبل" onPress={()=>setDate(nextDate(date,-1))}/><Txt bold>{dateText(date,true)}</Txt><Button small title="روز بعد" onPress={()=>setDate(nextDate(date,1))}/></View><Button small title="برگشت به امروز" onPress={()=>setDate(today)}/></Card>
    {activities(db,pid,date).map(a=><Item key={a.id} title={a.exercise.title} detail={`${a.plan.title} · ${fa(a.item.duration)} دقیقه · ${a.outcome===5?'برای ثبت نتیجه':outcomeTitles[a.outcome]}`} icon={exerciseGlyph(a.exercise.id)} onPress={()=>go('تمرین',a.id)}/>)}
    {!activities(db,pid,date).length&&<Card><Txt>برای این روز تمرینی ثبت نشده.</Txt></Card>}
   </>}
   {page==='تمرین'&&entry&&<Exercise item={entry} prefs={prefs} onReport={(r,n)=>sendOutcome(entry,r,n)} onAsk={()=>{setNote(`دربارهٔ تمرین ${entry.exercise.title}: `);setPage('پیام‌ها')}}/>}
   {page==='جلسه‌ها'&&<>
    <Txt bold size={18}>جلسه‌های پیش رو</Txt>
    {visits.map(a=><Item key={a.id} title={`${dateText(a.date,true)} · ساعت ${fa(a.time)}`} detail={`${a.clinicId==='private'?'جلسهٔ خصوصی':a.location} · ${a.status}`} icon="🗓️" onPress={()=>go('جزئیات جلسه',a.id)}/>)}
    {appointmentsFor(db,pid).filter(a=>a.date<today||['لغو شده','عدم حضور'].includes(a.status)).length>0&&<Txt bold>سوابق</Txt>}
    {appointmentsFor(db,pid).filter(a=>a.date<today||['لغو شده','عدم حضور'].includes(a.status)).map(a=><Item key={a.id} title={`${dateText(a.date,true)} · ${fa(a.time)}`} detail={`${a.location} · ${a.status}`} icon="◷" onPress={()=>go('جزئیات جلسه',a.id)}/>)}
    {!visits.length&&<Card><Txt>جلسهٔ تازه‌ای ثبت نشده.</Txt></Card>}
   </>}
   {page==='جزئیات جلسه'&&appt&&<AppointmentCard appt={appt} onRequest={body=>{if(!body.trim())return;persist({...saved,db:requestAppointment(db,appt,body,pid,prefs.caregiver?'همراه مراجع':'مراجع')},()=>Alert.alert('درخواست ثبت شد','درخواستت در صندوق درمانگر ثبت شد.'));setRequest('')}} request={request} setRequest={setRequest}/>}
   {page==='پیام‌ها'&&<Messages db={db} pid={pid} therapist={db.profile.name} prefill={note} onSend={(body)=>{const f={id:uid(),patientId:pid,date:today,time:new Date().toTimeString().slice(0,5),kind:'message' as const,title:'پیام مراجع',body,sender:prefs.caregiver?'همراه مراجع':'مراجع',read:false};persist({...saved,db:{...db,feedback:[f,...db.feedback]}});setNote('')}}/>}
   {page==='خروج از حالت کودک'&&<Card style={{alignItems:'center'}}><Txt bold size={21}>ویژهٔ بزرگ‌ترها</Txt><Txt>برای خروج، حاصل جمع را بنویس.</Txt><Txt bold size={30}>{fa(challenge[0])} + {fa(challenge[1])} = ؟</Txt><Field title="پاسخ" value={answer} onChangeText={setAnswer} keyboardType="number-pad"/><Button primary title="خروج از حالت کودک" onPress={()=>{if(Number(answer)===challenge[0]+challenge[1])storePrefs({mode:'standard'},()=>setPage('حساب من'));else Alert.alert('پاسخ درست نیست','دوباره تلاش کن.')}}/></Card>}
   {page==='حساب من'&&<>
    <Item title={person?.name||'انتخاب پرونده'} detail="تغییر پروندهٔ نمایشی" icon="👤" onPress={()=>go('انتخاب پرونده')}/>
    <Card><Txt bold size={18}>نمایش برنامه</Txt><View style={s.row}>{(['standard','simple','child'] as const).map((m,i)=><Pill key={m} title={['معمولی','ساده','کودک'][i]} selected={prefs.mode===m} onPress={()=>storePrefs({mode:m},m==='child'?()=>setPage('خانه'):undefined)}/>)}</View><Txt size={13} tone={c.muted}>حالت ساده هر بار یک تمرین را نشان می‌دهد. در حالت کودک، پیام‌ها و حساب پنهان می‌شوند.</Txt>
     <View style={s.row}>{[['caregiver','همراه بیمار'],['garden','باغ آراما'],['large','نوشته‌های درشت']].map(([key,label])=><Pill key={key} title={`${(prefs as any)[key]?'✓ ':''}${label}`} selected={!!(prefs as any)[key]} onPress={()=>storePrefs({[key]:!(prefs as any)[key]} as Partial<Preferences>)}/>)}</View>
    </Card>
    <Card><Txt bold size={18}>روند تمرین‌ها</Txt><Txt>از تمرین‌های برنامه‌ریزی‌شده، {fa(db.reports.filter(r=>r.patientId===pid).length)} نتیجه ثبت شده.</Txt><Button title="مشاهدهٔ گزارش" onPress={()=>go('روند تمرین‌ها')}/></Card>
    <Card style={{backgroundColor:'#fff8ec'}}><Txt bold>نسخهٔ نمایشی</Txt><Txt size={13}>داده‌های نمونه روی همین گوشی ذخیره می‌شوند و با اپ درمانگر همگام‌سازی زنده ندارند.</Txt></Card>
   </>}
   {page==='انتخاب پرونده'&&<><Field title="جست‌وجوی پرونده" value={query} onChangeText={setQuery} placeholder="نام بیمار"/>{people.filter(p=>p.name.includes(query)||!query).map(p=><Item key={p.id} title={p.name} detail={`${fa(p.age)} ${p.unit}`} icon="👤" onPress={()=>storePrefs({patientId:p.id,caregiver:!!p.caregiver},()=>setPage('خانه'))}/>)}</>}
   {page==='باغ آراما'&&<Garden garden={garden} onChange={gardenUpdate}/>}
   {page==='روند تمرین‌ها'&&<Progress db={db} pid={pid} goDate={d=>{setDate(d);setPage('برنامه')}}/>}
  </ScrollView>
  {page!=='تمرین'&&prefs.mode!=='child'&&<View style={[s.row,{justifyContent:'space-around',backgroundColor:'white',borderTopWidth:1,borderColor:c.line,paddingTop:7,paddingBottom:5}]}>{tabs.map((t,i)=><Pressable key={t} onPress={()=>{setPage(t);if(t==='برنامه')setDate(today)}} style={{alignItems:'center',minWidth:54,paddingHorizontal:4}}><Txt size={21} tone={page===t?c.accent:c.muted}>{glyphs[i]}</Txt><Txt size={10} bold={page===t} tone={page===t?c.accent:c.muted}>{t}</Txt></Pressable>)}</View>}
 </View></KeyboardAvoidingView>
}

function exerciseGlyph(id:string){return ({buttons:'👕',table:'🍽️',beads:'🧵',shapes:'🔷',star:'⭐',mobile:'📱',cards:'🃏',basket:'🧺',towel:'🧺',steps:'👣',talk:'💬',texture:'🖐️'} as Record<string,string>)[id]||'🌱'}
function Exercise({item:a,prefs,onReport,onAsk}:{item:Activity;prefs:Preferences;onReport:(n:number,s:string)=>void;onAsk:()=>void}){
 const [reps,setReps]=useState(0),[note,setNote]=useState(''),[step,setStep]=useState(0),[seconds,setSeconds]=useState(a.item.duration*60),[running,setRunning]=useState(false);const progress=useRef(new Animated.Value(0)).current
 useEffect(()=>{if(!running)return;const t=setInterval(()=>setSeconds(x=>Math.max(0,x-1)),1000);return()=>clearInterval(t)},[running])
 useEffect(()=>{if(seconds===0)setRunning(false)},[seconds])
 const scene=a.exercise.id==='table'||a.exercise.id==='buttons'
 useEffect(()=>{if(!scene)return;const loop=Animated.loop(Animated.sequence([Animated.timing(progress,{toValue:1,duration:2600,useNativeDriver:true}),Animated.timing(progress,{toValue:0,duration:2600,useNativeDriver:true})]));loop.start();return()=>loop.stop()},[scene,progress])
 const instructions=a.item.instructions.trim()||a.exercise.instructions
 const steps=instructions.split(/[.\n]/).map(x=>x.trim()).filter(Boolean)
 return <>
  <Card><View style={[s.row,{justifyContent:'space-between'}]}><View><Txt size={13} tone={c.muted}>{a.plan.title} · {dateText(a.date)}</Txt><Txt bold size={23} large={prefs.large}>{a.exercise.title}</Txt><Txt size={13} tone={c.muted}>{fa(a.item.duration)} دقیقه · {fa(a.item.reps)} نوبت</Txt></View><View style={[s.icon,{width:66,height:66}]}><Txt size={37}>{exerciseGlyph(a.exercise.id)}</Txt></View></View>
   {scene&&<View style={{height:166,borderRadius:19,backgroundColor:'#eef5ed',overflow:'hidden',alignItems:'center',justifyContent:'center',gap:10}}><Animated.View style={{transform:[{translateX:progress.interpolate({inputRange:[0,1],outputRange:[-65,65]})}]}}><Txt size={49}>{a.exercise.id==='table'?'🍽️':'👕'}</Txt></Animated.View><Txt bold>{a.exercise.id==='table'?'چیدن آرام میز':'بستن دکمه‌ها'}</Txt><Txt size={12} tone={c.muted}>نمایش حرکت تمرین</Txt></View>}
   <Txt bold>روش انجام</Txt>{steps.map((x,i)=><Pressable key={i} onPress={()=>setStep(i)} style={[s.row,{alignItems:'flex-start'}]}><View style={{width:28,height:28,borderRadius:14,backgroundColor:step===i?c.accent:c.soft,alignItems:'center',justifyContent:'center'}}><Txt size={12} tone={step===i?'white':c.accent} bold>{fa(i+1)}</Txt></View><View style={{flex:1}}><Txt large={prefs.large}>{x}</Txt></View></Pressable>)}
   <View style={[s.row,{justifyContent:'space-between'}]}><Button title="مرحلهٔ قبل" small onPress={()=>setStep(Math.max(0,step-1))}/><Txt size={13}>{fa(step+1)} از {fa(steps.length||1)}</Txt><Button title="مرحلهٔ بعد" small onPress={()=>setStep(Math.min(Math.max(0,steps.length-1),step+1))}/></View>
   <View style={[s.row,{justifyContent:'space-between',backgroundColor:'#f3f8f4',padding:12,borderRadius:15}]}><Txt bold>زمان تمرین</Txt><Txt bold size={18}>{fa(String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0'))}</Txt><Button small title={running?'مکث':'شروع زمان‌سنج'} primary={!running} onPress={()=>{if(!seconds)setSeconds(a.item.duration*60);setRunning(!running)}}/></View>
   <View style={[s.row,{justifyContent:'center'}]}><Button title="−" onPress={()=>setReps(Math.max(0,reps-1))}/><Txt bold>{fa(reps)} از {fa(a.item.reps)} نوبت</Txt><Button title="+" primary onPress={()=>setReps(Math.min(a.item.reps,reps+1))}/></View>
  </Card>
  {a.date>today?<Card><Txt>می‌توانی نتیجه را در روز برنامه‌ریزی‌شده ثبت کنی.</Txt></Card>:<Card><Txt bold size={18}>امروز چطور پیش رفت؟</Txt>{outcomeTitles.slice(0,5).map((label,i)=><Button key={label} title={label} primary={i===0} onPress={()=>onReport(i,note)}/>)}<Field title="اگر دوست داری برای درمانگرت بنویس" value={note} onChangeText={setNote} multiline placeholder="مثلاً کدام بخش سخت بود؟"/><Button title="سؤال از درمانگر" onPress={onAsk}/></Card>}
 </>
}
function AppointmentCard({appt:a,onRequest,request,setRequest}:{appt:Appointment;onRequest:(v:string)=>void;request:string;setRequest:(v:string)=>void}){return <><Card><Txt bold size={22}>جلسهٔ کاردرمانی</Txt><Txt>{dateText(a.date,true)} · ساعت {fa(a.time)}</Txt><Txt>{a.clinicId==='private'?'جلسهٔ خصوصی':a.location}</Txt><Txt>وضعیت: {a.status}</Txt><Txt>مدت: {fa(a.duration)} دقیقه</Txt></Card><Card><Txt bold>درخواست تغییر جلسه</Txt><Txt size={13} tone={c.muted}>درخواستت برای درمانگر فرستاده می‌شود.</Txt><Field title="توضیح درخواست" value={request} onChangeText={setRequest} multiline placeholder="زمان دیگری پیشنهاد بده…"/><Button primary title="فرستادن درخواست" onPress={()=>onRequest(request)}/></Card></>}
function Messages({db,pid,therapist,prefill,onSend}:{db:DB;pid:string;therapist:string;prefill:string;onSend:(s:string)=>void}){const [text,setText]=useState(prefill);const items=db.feedback.filter(f=>f.patientId===pid&&['message','feedback','missed','reminder'].includes(f.kind));return <><Card><Txt bold>{therapist}</Txt><Txt size={13} tone={c.muted}>گفت‌وگو با کاردرمانگر · ذخیره روی همین گوشی</Txt><Field title="پیام" value={text} onChangeText={setText} placeholder="برای درمانگرت بنویس…" multiline/><Button primary title="ثبت پیام" disabled={!text.trim()} onPress={()=>{onSend(text.trim());setText('')}}/></Card>{items.map(f=><Card key={f.id}><Txt size={12} tone={c.muted}>{f.sender} · {dateText(f.date)}</Txt><Txt bold>{f.title}</Txt><Txt>{f.body}</Txt>{!!f.reply&&<View style={{padding:10,backgroundColor:c.soft,borderRadius:12}}><Txt>پاسخ درمانگر: {f.reply}</Txt></View>}</Card>)}{!items.length&&<Txt>هنوز پیامی نداری.</Txt>}</>}
function Garden({garden:g,onChange}:{garden:ReturnType<typeof gardenFor>;onChange:(p:Partial<ReturnType<typeof gardenFor>>)=>void}){const stage=gardenStage(g.credited.length);return <><Card style={{alignItems:'center',padding:22}}><Txt size={68}>{['🌰','🌱','🌿','🪴'][stage]}</Txt><Txt bold size={24}>{g.plant} من</Txt><Txt>{stageNames[stage]} · {fa(g.credited.length)} تلاش ثبت‌شده</Txt><Txt tone={c.muted} size={13}>هر بار که تلاشت را ثبت کنی، گیاهت رشد می‌کند.</Txt></Card><Button primary title="💧  آب دادن به گیاه" disabled={g.watered===today} onPress={()=>onChange({watered:today})}/><Card><Txt bold>گیاهت را انتخاب کن</Txt><View style={s.row}>{['ریحان','نعناع','شبدر'].map(p=><Pill key={p} title={p} selected={g.plant===p} onPress={()=>onChange({plant:p})}/>)}</View></Card></>}
function Progress({db,pid,goDate}:{db:DB;pid:string;goDate:(d:string)=>void}){const rows=db.reports.filter(r=>r.patientId===pid).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,25);return <><Card><Txt bold size={20}>پیشرفت من</Txt><Txt>{fa(rows.length)} نتیجه ثبت شده</Txt><View style={[s.row,{flexWrap:'wrap'}]}>{outcomeTitles.slice(0,5).map((label,i)=><Pill key={label} title={`${label}: ${fa(rows.filter(r=>r.outcome===i).length)}`} selected={false} onPress={()=>{}}/>)}</View></Card>{rows.map(r=>{const ex=db.exercises.find(x=>x.id===r.exerciseId);return <Item key={r.id} title={ex?.title||'تمرین'} detail={`${dateText(r.date,true)} · ${outcomeTitles[r.outcome]}`} icon={exerciseGlyph(r.exerciseId)} onPress={()=>goDate(r.date)}/>})}{!rows.length&&<Card><Txt>هنوز نتیجه‌ای ثبت نکرده‌ای. بعد از تمرینت می‌توانی وضعیت را بگویی.</Txt></Card>}</>}
