import React,{useEffect} from 'react'
import tokens from '../../theme/design-tokens.json'
import {modeRequested,webOptions,blocked,useIam,useFields,useDomainFields,useWorkflow,screen,roleNames,scopeKey} from './ui'
const colors=tokens.color
const palette={color:colors.ink,background:colors.bg,position:'fixed',inset:0,overflowY:'auto',overflowX:'hidden',width:'100%',height:'100%',padding:'32px 16px',fontFamily:'Vazirmatn, sans-serif',boxSizing:'border-box'}
const card={padding:18,borderRadius:tokens.radii.radius,background:colors.surface,border:'1px solid '+colors.line,boxShadow:tokens.shadow.low,display:'grid',gap:12,minWidth:0}
const button={minHeight:tokens.targets.regular,padding:12,borderRadius:tokens.radii.control,border:0,color:'white',background:colors.teal,font:'inherit',fontWeight:600,cursor:'pointer',overflowWrap:'anywhere'}
const toneStyle=t=>t==='danger'?{color:'#fff',background:colors.red}:t==='secondary'?{color:colors.teal,background:colors.mint,border:'1px solid '+colors.controlLine}:{}
function WebScreen({options}){
  const [c,s]=useIam(options);const f=useFields();const domainFields=useDomainFields(scopeKey(s))
  const nav=useWorkflow(s);const press=a=>{a.press();if(a.page)nav.select(a.page)}
  useEffect(()=>{if(s.phase!=='connected'){f.setInviteToken('');f.setInviteId('');f.setName('');f.setOnboardingId('');f.setAccountEdit(null)}},[s.phase])
  return <main dir="rtl" style={palette}><div style={{maxWidth:740,margin:'auto',display:'grid',gap:12}}>
    <h1 style={{margin:0,color:'#196b60'}}>آراما · {roleNames[options.role]}</h1><p style={{margin:0}}>اتصال محلی آزمایشی · بدون داده واقعی</p>
    {s.busy||s.phase==='boot'?<p role="status">در حال بررسی نشست…</p>:null}
    {s.error?<p role="alert" style={{color:'#8a4c24'}}>{s.error}</p>:null}
    {s.notice?<p role="status">{s.notice}</p>:null}
    {nav.choices.length>0?<nav aria-label="بخش‌های اپ" style={{display:'flex',flexWrap:'wrap',gap:8,background:'#fff',padding:12,borderRadius:20}}>{nav.choices.map(item=><button key={item.id} aria-pressed={nav.page===item.id} disabled={s.busy} onClick={()=>nav.select(item.id)} style={{...button,background:nav.page===item.id?'#196b60':'white',color:nav.page===item.id?'white':'#196b60',border:'1px solid #bad4ca'}}>{item.label}</button>)}</nav>:null}
    {nav.title&&s.selected?<h2 style={{margin:'4px 0 0',fontSize:25,color:'#17362f'}}>{nav.title}</h2>:null}
    {screen(c,s,f,options,domainFields).filter(section=>!section.page||!s.selected||section.page===nav.page).map((section,index)=><section key={section.id||section.title+'-'+index} style={{...card,...(section.dayHeader?{padding:'6px 4px',background:'transparent'}:{}),...(section.hero?{background:'#dceee7',border:'1px solid #bad4ca'}:{})}}>
       <h2 style={{fontSize:19,margin:0,overflowWrap:'anywhere',minWidth:0}}>{section.title}</h2>{section.status?<span style={{background:'#e8f2ec',color:'#196b60',borderRadius:20,padding:'5px 10px',fontSize:12,fontWeight:650,justifySelf:'start'}}>{section.status}</span>:null}
       {section.steps?<div aria-label={section.stepsLabel||"مراحل رزرو"} style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(86px,1fr))',gap:5}}>{section.steps.map(step=><span key={step.label} aria-current={step.active?'step':undefined} style={{padding:'9px 5px',borderRadius:10,textAlign:'center',fontSize:12,color:step.active?'white':'#196b60',background:step.active?'#196b60':step.done?'#d3eadf':'#f4f7f5',fontWeight:step.active?700:500}}>{step.done?'✓ ':''}{step.label}</span>)}</div>:null}{section.text?<p style={{margin:0,overflowWrap:'anywhere',whiteSpace:'pre-wrap'}}>{section.text}</p>:null}
       {section.metrics?<div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(128px,1fr))',gap:10}}>{section.metrics.map(metric=><div key={metric.label} style={{padding:14,borderRadius:15,background:'white',border:'1px solid #d3e4dd',display:'grid',gap:5}}><span style={{fontSize:13,color:'#435b55'}}>{metric.label}</span><strong style={{fontSize:23,overflowWrap:'anywhere',fontVariantNumeric:'tabular-nums',color:'#196b60'}}>{metric.value}</strong></div>)}</div>:null}
       {section.empty?<p>{section.empty}</p>:null}
       {section.choices?.map(choice=><button type="button" aria-pressed={choice.selected} key={choice.id} disabled={s.busy} onClick={()=>press(choice)} style={{...button,color:'#196b60',border:'1px solid #bad4ca',background:choice.selected?'#dceee7':'white'}}>{choice.label}</button>)}
       {section.fields?.map(field=><label key={field.label} style={{display:'grid',gap:5}}>{field.label}<input style={{font:'inherit',padding:12,borderRadius:12,border:'1px solid '+colors.controlLine,minHeight:tokens.targets.minimum,boxSizing:'border-box',minWidth:0}} type={field.secret?'password':'text'} placeholder={field.hint} inputMode={field.numeric?'numeric':undefined} autoComplete="off" disabled={s.busy} value={field.value} onChange={e=>field.change(e.target.value)}/></label>)}
       {section.actions?.map(a=><button key={a.label} type="button" disabled={s.busy||a.disabled} style={{...button,...toneStyle(a.tone),opacity:(s.busy||a.disabled)?.5:1}} onClick={()=>press(a)}>{a.label}</button>)}
    </section>)}
  </div></main>
}
export function WebGate({role,children}){if(!modeRequested())return children;const options=webOptions(role);return options?<WebScreen options={options}/>:<main dir="rtl" style={palette}><h1>آراما</h1><p role="alert">{blocked}</p></main>}
