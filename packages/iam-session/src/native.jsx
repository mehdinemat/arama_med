import React,{useEffect,useState} from 'react'
import tokens from '../../theme/design-tokens.json'
const colors=tokens.color
import {ActivityIndicator, AppState, NativeModules, Platform, ScrollView, Text, TextInput, TouchableOpacity, View, StyleSheet} from 'react-native'
import {modeRequested,webOptions,blocked,useIam,useFields,useDomainFields,useWorkflow,screen,roleNames,scopeKey} from './ui'
import {fixtureNativeOrigin} from './session'
const styles=StyleSheet.create({
  root:{flex:1,backgroundColor:colors.bg},wrap:{padding:18,paddingTop:38,paddingBottom:48,gap:12},
  brand:{color:'#196b60',fontSize:29,fontWeight:'700',textAlign:'right'},heading:{color:'#17362f',fontSize:19,fontWeight:'700',textAlign:'right'},
  text:{color:'#435b55',fontSize:14,lineHeight:24,textAlign:'right'},panel:{backgroundColor:colors.surface,borderRadius:tokens.radii.radius,borderWidth:1,borderColor:colors.line,padding:16,gap:10},
  input:{minHeight:tokens.targets.regular,borderColor:colors.controlLine,borderWidth:1,borderRadius:12,paddingHorizontal:12,color:'#17362f',backgroundColor:'#fafdfb',textAlign:'right'},
  button:{minHeight:tokens.targets.regular,justifyContent:'center',padding:13,borderRadius:tokens.radii.control,backgroundColor:colors.teal},metric:{padding:12,borderRadius:15,backgroundColor:'white',borderWidth:1,borderColor:'#d3e4dd',minWidth:125,flexGrow:1,gap:5},metricValue:{fontSize:23,fontWeight:'700',color:'#196b60',textAlign:'right'},buttonText:{color:'#fff',fontWeight:'600',textAlign:'center'},choice:{padding:12,borderWidth:1,borderColor:'#bad4ca',borderRadius:12},status:{color:'#8a4c24',textAlign:'right',lineHeight:24}
})
function Button({label,press,disabled,tone}){return <TouchableOpacity accessibilityRole="button" accessibilityState={{disabled:!!disabled}} disabled={disabled} onPress={press} style={[styles.button,tone==='danger'&&{backgroundColor:colors.red},tone==='secondary'&&{backgroundColor:colors.mint,borderColor:colors.controlLine,borderWidth:1},disabled&&{opacity:.5}]}><Text style={[styles.buttonText,tone==='secondary'&&{color:colors.teal}]}>{label}</Text></TouchableOpacity>}
function NativeScreen({options}){
  const [c,s]=useIam(options);const f=useFields();const domainFields=useDomainFields(scopeKey(s))
  const nav=useWorkflow(s);const press=a=>{a.press();if(a.page)nav.select(a.page)}
  useEffect(()=>{if(options.kind!=='native')return;const sub=AppState.addEventListener('change',next=>{if(next==='active'){if(c.snapshot().connectionLost)void c.reconnect();else void c.revalidate()}});return()=>sub.remove()},[c,options.kind])
  useEffect(()=>{if(s.phase!=='connected'){f.setInviteToken('');f.setInviteId('');f.setName('');f.setOnboardingId('');f.setAccountEdit(null)}},[s.phase])
  return <ScrollView style={styles.root} contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
    <Text style={styles.brand}>آراما · {roleNames[options.role]}</Text><Text style={styles.text}>اتصال محلی آزمایشی · بدون داده واقعی</Text>
    {s.busy||s.phase==='boot'?<ActivityIndicator color="#196b60" accessibilityLabel="در حال بررسی نشست"/>:null}
    {s.error?<Text accessibilityRole="alert" style={styles.status}>{s.error}</Text>:null}
    {s.notice?<Text style={styles.text}>{s.notice}</Text>:null}
    {nav.choices.length>0?<View accessibilityLabel="بخش‌های اپ" style={{flexDirection:'row-reverse',flexWrap:'wrap',gap:8,backgroundColor:'#fff',padding:12,borderRadius:20}}>{nav.choices.map(item=><TouchableOpacity key={item.id} accessibilityRole="button" accessibilityState={{selected:nav.page===item.id}} disabled={s.busy} onPress={()=>nav.select(item.id)} style={[styles.choice,{backgroundColor:nav.page===item.id?'#dceee7':'white'}]}><Text style={styles.text}>{item.label}</Text></TouchableOpacity>)}</View>:null}
    {nav.title&&s.selected?<Text accessibilityRole="header" style={[styles.heading,{fontSize:25}]}>{nav.title}</Text>:null}
    {screen(c,s,f,options,domainFields).filter(section=>!section.page||!s.selected||section.page===nav.page).map((section,index)=><View key={section.id||section.title+'-'+index} style={[styles.panel,section.dayHeader&&{backgroundColor:'transparent',padding:4},section.hero&&{backgroundColor:'#dceee7',borderWidth:1,borderColor:'#bad4ca'}]}>
      <Text style={styles.heading}>{section.title}</Text>{section.status?<Text style={{alignSelf:'flex-end',backgroundColor:'#e8f2ec',color:'#196b60',borderRadius:20,paddingHorizontal:10,paddingVertical:5,fontSize:12,fontWeight:'600'}}>{section.status}</Text>:null}
      {section.steps?<View accessibilityLabel={section.stepsLabel||"مراحل رزرو"} style={{flexDirection:'row-reverse',flexWrap:'wrap',gap:5}}>{section.steps.map(step=><View key={step.label} style={{flexGrow:1,minWidth:86,borderRadius:10,padding:9,backgroundColor:step.active?'#196b60':step.done?'#d3eadf':'#f4f7f5'}}><Text style={{fontSize:12,textAlign:'center',fontWeight:step.active?'700':'400',color:step.active?'#fff':'#196b60'}}>{step.done?'✓ ':''}{step.label}</Text></View>)}</View>:null}
      {section.text?<Text selectable style={styles.text}>{section.text}</Text>:null}
      {section.metrics?<View style={{flexDirection:'row-reverse',flexWrap:'wrap',gap:10}}>{section.metrics.map(metric=><View key={metric.label} style={styles.metric}><Text style={styles.text}>{metric.label}</Text><Text style={styles.metricValue}>{metric.value}</Text></View>)}</View>:null}
      {section.empty?<Text style={styles.text}>{section.empty}</Text>:null}
      {section.choices?.map(choice=><TouchableOpacity key={choice.id} accessibilityRole="button" accessibilityState={{selected:choice.selected}} disabled={s.busy} style={[styles.choice,choice.selected&&{backgroundColor:'#dceee7',borderColor:'#196b60'}]} onPress={()=>press(choice)}><Text style={styles.text}>{choice.label}</Text></TouchableOpacity>)}
      {section.fields?.map(field=><View key={field.label}><Text style={styles.text}>{field.label}</Text><TextInput accessibilityLabel={field.label} autoCapitalize="none" autoCorrect={false} placeholder={field.hint} editable={!s.busy} secureTextEntry={field.secret} keyboardType={field.numeric?'number-pad':'default'} value={field.value} onChangeText={field.change} style={styles.input}/></View>)}
      {section.actions?.map(a=><Button key={a.label} {...a} press={()=>press(a)} disabled={s.busy||a.disabled}/>)}
    </View>)}
  </ScrollView>
}
function BlockedScreen(){return <View style={[styles.root,styles.wrap]}><Text style={styles.brand}>آراما</Text><Text style={styles.text}>{blocked}</Text></View>}
export function ClinicGate({role='clinic',enabled=false,reverseTunnel=false,slot,children}){
  if(Platform.OS==='web'){if(!modeRequested())return children;const options=webOptions(role);return options?<NativeScreen options={options}/>:<BlockedScreen/>}
  if(!enabled)return children
  return <NativeScreen options={{kind:'native',role,deviceLabel:'Synthetic clinic Expo',origin:fixtureNativeOrigin(Platform.OS,reverseTunnel===true),slot,journal:slot.journal}}/>
}
export function AndroidGate({role,children}){
  const [enabled,setEnabled]=useState(null)
  const slot=NativeModules.AramaIamSession
  useEffect(()=>{
    let mounted=true
    if(!slot){setEnabled(false);return}
    slot.isEnabled().then(async v=>{
      // Older debug packages without the new method retain emulator-only behavior.
      const reverse=v&&typeof slot.isReverseTunnelEnabled==='function'?await slot.isReverseTunnelEnabled():false
      if(mounted)setEnabled(v?{reverse:reverse===true}:false)
    }).catch(()=>{if(mounted)setEnabled('blocked')})
    return()=>{mounted=false}
  },[slot])
  if(enabled===null)return <View style={styles.root}><ActivityIndicator color="#196b60"/></View>
  if(enabled==='blocked')return <View style={[styles.root,styles.wrap]}><Text style={styles.text}>حالت آزمایشی قابل بررسی نیست.</Text></View>
  if(!enabled)return children
  return <NativeScreen options={{kind:'native',role,deviceLabel:'Synthetic '+role+' Android',origin:fixtureNativeOrigin('android',enabled.reverse===true),slot:{get:()=>slot.get(),put:v=>slot.put(v),clear:()=>slot.clear(),newKey:()=>slot.newKey()},journal:{get:id=>slot.readCommand(id),put:(id,value)=>slot.writeCommand(id,value),clear:id=>slot.clearCommand(id)}}}/>
}
