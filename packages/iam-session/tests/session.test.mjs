import test from 'node:test'
import assert from 'node:assert/strict'
import {SessionController,fixtureNativeOrigin} from '../runtime.generated.mjs'
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
const account={id:uuid(1),displayName:'Synthetic account',revision:'1'}
const contexts=['P','G','T','R','M','F','O'].map((role,i)=>({id:uuid(i+2),label:'Fixture '+role,role}))
const pair={accessToken:'A'.repeat(43),refreshToken:'B'.repeat(43),accessExpiresAt:'2027-01-03T00:00:00Z'}
const challenged={challengeId:uuid(20),expiresAt:'2027-01-03T00:00:00Z'}
const csrf='a'.repeat(64), webSession={csrfToken:csrf,expiresAt:pair.accessExpiresAt}
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}})
const unauth=()=>json({code:'unauthenticated',message:'fixture',correlationId:uuid(9)},401)
function mock(role='therapist',kind='native'){
  const history=[], data={stored:null,contexts,account,fail:null,fence:false}
  const slot={get:async()=>data.stored,put:async v=>{data.stored=v},clear:async()=>{data.stored=null},newKey:async()=>uuid(60)}
  const opts=kind==='native'?{kind,origin:'http://127.0.0.1:3100',slot}:{kind,lock:fn=>fn(),newKey:async()=>uuid(60),logoutFence:{get:()=>data.fence,set:v=>{data.fence=v}}}
  const fetcher=async(url,init)=>{
    const u=new URL(url,'https://127.0.0.1:3100'), p=u.pathname,body=typeof init.body==='string'?JSON.parse(init.body):init.body
    history.push({p,init,body})
    if(data.fail){const r=await data.fail(p,init,body);if(r)return r}
    if(p.endsWith('/challenges'))return json(challenged)
    if(p.endsWith('/verify'))return json(kind==='native'?pair:webSession)
    if(p.endsWith('/refresh')){if(kind==='native')assert.equal(data.stored,null);return json(kind==='native'?pair:webSession)}
    if(p.endsWith('/csrf'))return json({csrfToken:csrf})
    if(p.endsWith('/me'))return json(data.account)
    if(p.endsWith('/contexts'))return json(u.searchParams.has('cursor')?{items:data.contexts.slice(3)}:{items:data.contexts.slice(0,3),nextCursor:uuid(99)})
    if(p.endsWith('/sessions'))return json({items:[{id:uuid(44),current:true,expiresAt:pair.accessExpiresAt,deviceLabel:'Synthetic other'}]})
    if(p.endsWith('/revoke'))return json({id:uuid(44)})
    if(p.endsWith('/logout'))return json({ok:true})
    if(p.endsWith('/private-practice'))return json({id:uuid(50),name:'Fixture',revision:'1',kind:'private_practice'})
    if(p.endsWith('/onboarding/requests'))return json({id:uuid(51),kind:role==='clinic'?'clinic':'therapist',state:'pending'})
    if(p.includes('/invitations/'))return json({id:uuid(52)})
    throw Error('unexpected route '+p)
  }
  const records=new Map()
  const journal={get:async id=>records.get(id)??null,put:async(id,value)=>records.set(id,value),clear:async id=>records.delete(id)}
  const options={role,deviceLabel:'Synthetic test',journal,...opts}
  const c=new SessionController(options,fetcher)
  async function login(){await c.requestCode('fixture-test');await c.verify('123456');assert.equal(c.snapshot().phase,'connected')}
  return {c,data,history,options,fetcher,login,records}
}
test('native login, paginated role filtering, context selection, secure slot and explicit logout',async()=>{
  for(const [role,roles] of [['patient',['P','G']],['therapist',['T']],['clinic',['R','M','F']]]){
    const {c,data,history,login}=mock(role)
    await c.restore();assert.equal(c.snapshot().phase,'signedOut')
    await c.requestCode('+49123456');assert.equal(history.length,0)
    await login();assert.equal(data.stored,pair.refreshToken)
    assert.deepEqual(c.snapshot().contexts.map(x=>x.role),roles)
    assert(!JSON.stringify(c.snapshot()).includes(pair.accessToken));assert(!JSON.stringify(c.snapshot()).includes(pair.refreshToken))
    await c.select(contexts[6].id);assert.equal(c.snapshot().selected,undefined)
    await c.select(c.snapshot().contexts[0].id);assert(c.snapshot().selected)
    data.contexts=[];await c.revalidate();assert.equal(c.snapshot().selected,undefined)
    await c.logout();assert.equal(data.stored,null);assert.equal(c.snapshot().phase,'signedOut')
    assert(history.some(x=>x.p.endsWith('/revoke')))
  }
})
test('native refresh token removed before rotation; lost response cannot be replayed',async()=>{
  const {c,data,history,options,fetcher,login}=mock();await c.restore();await login()
  data.fail=p=>{if(p.endsWith('/refresh')){assert.equal(data.stored,null);throw Error('lost')}}
  const restored=new SessionController(options,fetcher)
  await restored.restore();assert.equal(restored.snapshot().phase,'locked');assert.equal(data.stored,null)
  await restored.restore();assert.equal(restored.snapshot().phase,'signedOut')
  assert.equal(history.filter(x=>x.p.endsWith('/refresh')).length,1)
})
test('unconfirmed revoke stays locally blocked and does not claim success',async()=>{
  const {c,data,login}=mock();await c.restore();await login()
  data.fail=p=>{if(p.endsWith('/revoke'))throw Error('lost')}
  await c.logout();assert(c.snapshot().logoutPending);assert.equal(data.stored,null);assert.equal(c.snapshot().selected,undefined)
  data.fail=null;await c.logout();assert.equal(c.snapshot().phase,'signedOut')
})
test('onboarding, private practice and unknown command outcome reuse only original key',async()=>{
  const {c,data,history,login}=mock();await c.restore();await login()
  let lost=true;data.fail=p=>{if(p.endsWith('/private-practice')&&lost){lost=false;throw Error('lost')}}
  await c.privatePractice('Synthetic practice','Asia/Tehran');assert(c.snapshot().pendingCommand)
  await c.onboarding('Synthetic request','Asia/Tehran')
  assert.equal(history.filter(x=>x.p.endsWith('/onboarding/requests')).length,0)
  await c.reconnect();await c.retryCommand();assert.equal(c.snapshot().pendingCommand,false)
  const commands=history.filter(x=>x.p.endsWith('/private-practice'))
  assert.equal(commands.length,2);assert.equal(commands[0].init.headers['Idempotency-Key'],commands[1].init.headers['Idempotency-Key']);assert.deepEqual(commands[0].body,commands[1].body)
  await c.onboarding('Synthetic request','Asia/Tehran');assert.equal(c.snapshot().onboarding.id,uuid(51))
})
test('web uses same-origin cookies/CSRF, revalidates account and persists logout fence without secret',async()=>{
  const {c,data,history,options,fetcher}=mock('clinic','web')
  await c.restore();assert.equal(c.snapshot().phase,'connected')
  await c.select(contexts[4].id);assert(c.snapshot().selected)
  data.account={...account,id:uuid(90)};await c.revalidate();assert.equal(c.snapshot().selected,undefined)
  await c.onboarding('Synthetic clinic','Asia/Tehran')
  const command=history.find(x=>x.p.endsWith('/onboarding/requests'));assert.equal(command.init.headers['X-CSRF-Token'],csrf)
  assert(history.every(x=>x.init.credentials==='same-origin'&&!x.init.headers.authorization))
  data.fail=p=>{if(p.endsWith('/logout'))throw Error('lost')}
  await c.logout();assert(data.fence);assert(c.snapshot().logoutPending)
  const next=new SessionController(options,fetcher);await next.restore();assert(next.snapshot().logoutPending)
  data.fail=null;await next.logout();assert.equal(data.fence,false);assert.equal(next.snapshot().phase,'signedOut')
})
test('web expired session rotates at most once and failed rotation locks reload',async()=>{
  const {c,data,history,options,fetcher}=mock('patient','web')
  data.fail=p=>{if(p.endsWith('/me'))return unauth();if(p.endsWith('/refresh'))throw Error('lost')}
  await c.restore();assert(c.snapshot().logoutPending)
  const next=new SessionController(options,fetcher);await next.restore()
  assert(next.snapshot().logoutPending);assert.equal(history.filter(x=>x.p.endsWith('/refresh')).length,1)
})
test('revoked context, account switch and unknown pending command cannot cross account',async()=>{
  const {c,data,history}=mock('therapist','web');await c.restore()
  data.fail=p=>{if(p.endsWith('/private-practice'))throw Error('lost')}
  await c.privatePractice('Synthetic practice','Asia/Tehran');assert(c.snapshot().pendingCommand)
  data.account={...account,id:uuid(90)};data.fail=null
  await c.reconnect();await c.retryCommand();assert.equal(c.snapshot().pendingCommand,false)
  assert.equal(history.filter(x=>x.p.endsWith('/private-practice')).length,1)
})
test('native mode refuses non-loopback origins',()=>{
  const {options,fetcher}=mock()
  assert.throws(()=>new SessionController({...options,origin:'https://remote.example'},fetcher))
})

const fixtureSite={id:uuid(80),revision:'1',name:'Fixture site',timezone:'Asia/Tehran',locationType:'physical'}
const fixtureService={id:uuid(81),name:'Fixture service',modality:'in_person',durationsMinutes:[45]}
const fixtureAppt={id:uuid(82),revision:'7',site:fixtureSite,service:fixtureService,practitioner:{id:uuid(83),displayName:'Fixture practitioner',profession:'occupational_therapy',specialties:[],revision:'1'},recordId:uuid(84),startsAt:'2027-01-03T09:00:00+03:30',endsAt:'2027-01-03T09:45:00+03:30',timezone:'Asia/Tehran',localDate:'2027-01-03',state:'scheduled'}
const range={from:'2027-01-03',to:'2027-01-05'}
test('B07-02 patient only requests changes, scoping and original revision are enforced',async()=>{
 const {c,data,history,login}=mock('patient')
 data.contexts=[{id:uuid(2),role:'P',label:'Fixture P',workspaceId:uuid(70),recordId:fixtureAppt.recordId}]
 await c.restore();await login();await c.select(uuid(2))
 data.fail=(p,init,body)=>{
  if(p.endsWith('/agenda')){assert.equal(init.headers['X-Context-Id'],uuid(2));return json({items:[fixtureAppt]})}
  if(p.endsWith('/booking-requests')){assert.equal(body.kind,'cancel');assert.equal(body.baseRevision,'7');assert.equal(body.appointmentId,fixtureAppt.id);return json({id:uuid(85),revision:'1',recordId:fixtureAppt.recordId,siteId:fixtureSite.id,state:'pending',kind:'cancel',desiredWindows:[],reason:'patient_request',expiresAt:'2027-01-03T12:00:00Z',isDue:false,appointmentId:fixtureAppt.id})}
 }
 await c.domainRead({kind:'agenda',range});assert.equal(c.snapshot().domain.agenda.length,1)
 const count=history.length;await c.domainMutate({kind:'confirm',id:fixtureAppt.id})
 assert.equal(history.length,count);assert(c.snapshot().error)
 await c.domainMutate({kind:'changeRequest',id:fixtureAppt.id,change:'cancel'});assert(c.snapshot().domain.receipt.includes('درخواست'))
 assert.equal(history.filter(x=>x.p.endsWith('/booking-requests')).length,1)
 await c.revalidate();assert.equal(c.snapshot().domain,undefined)
})
test('B07-02 unknown mutation cannot replay under another context; original key and revision retained',async()=>{
 const {c,data,history,login}=mock('therapist')
 data.contexts=[{id:uuid(4),role:'T',label:'Practice A',workspaceId:uuid(70)},{id:uuid(5),role:'T',label:'Practice B',workspaceId:uuid(71)}]
 await c.restore();await login();await c.select(uuid(4))
 let lost=true
 data.fail=(p,init)=>{
  if(p.endsWith('/agenda'))return json({items:[fixtureAppt]})
  if(p.endsWith('/confirm')){assert.equal(init.headers['X-Context-Id'],uuid(4));assert.equal(init.headers['If-Match'],'"7"');if(lost){lost=false;throw Error('unknown')}return json({...fixtureAppt,revision:'8',state:'confirmed'})}
 }
 await c.domainRead({kind:'agenda',range});await c.domainMutate({kind:'confirm',id:fixtureAppt.id});assert(c.snapshot().pendingCommand)
 await c.reconnect();await c.select(uuid(5));assert.equal(c.snapshot().domain,undefined)
 await c.retryCommand();assert(c.snapshot().pendingCommand)
 assert.equal(history.filter(x=>x.p.endsWith('/confirm')).length,1)
 await c.select(uuid(4));await c.retryCommand()
 assert.equal(c.snapshot().pendingCommand,false)
 const commands=history.filter(x=>x.p.endsWith('/confirm'));assert.equal(commands.length,2)
 assert.equal(commands[0].init.headers['Idempotency-Key'],commands[1].init.headers['Idempotency-Key'])
 assert.equal(commands[0].init.headers['If-Match'],commands[1].init.headers['If-Match'])
})
test('B07-02 clinic cannot fetch clinical projections or use clinical mutations; revoke purges scope',async()=>{
 const {c,data,history,login}=mock('clinic')
 data.contexts=[{id:uuid(5),role:'R',label:'Reception',workspaceId:uuid(70),siteId:fixtureSite.id}]
 await c.restore();await login();await c.select(uuid(5))
 data.fail=p=>p.endsWith('/agenda')?json({items:[{...fixtureAppt,patientDisplayName:'Fixture patient'}]}):undefined
 await c.domainRead({kind:'agenda',range});assert(c.snapshot().domain.agenda)
 await c.domainRead({kind:'notes'});assert.equal(c.snapshot().domain,undefined)
 assert(!history.some(x=>x.p.endsWith('/notes')))
 const count=history.length;await c.domainMutate({kind:'clinicalStart',id:fixtureAppt.id});assert.equal(history.length,count)
 await c.domainRead({kind:'agenda',range});data.contexts=[];await c.domainRead({kind:'agenda',range})
 assert.equal(c.snapshot().selected,undefined);assert.equal(c.snapshot().domain,undefined)
})

test('B07-03 checkout self patient uses server-selected charge and same-key simulation retry',async()=>{
 const {c,data,history,login}=mock('patient')
 data.contexts=[{id:uuid(2),role:'P',label:'Patient A',workspaceId:uuid(70),recordId:fixtureAppt.recordId},{id:uuid(3),role:'G',label:'Caregiver B',workspaceId:uuid(71),recordId:fixtureAppt.recordId}]
 await c.restore();await login();await c.select(uuid(2))
 const checkout={charge:{id:uuid(90),appointmentId:fixtureAppt.id,state:'assessed',revision:'5',currencyCode:'IRR',reviewRequired:false,assessedMinor:'100000',netReceivedMinor:'0',balanceMinor:'100000'},ownerKind:'private_practice',payeeName:'Synthetic practice',mode:'deposit',depositMinor:'30000',onlineDueMinor:'30000',onlineEnabled:true,synthetic:true}
 const intent={id:uuid(91),chargeId:checkout.charge.id,amountMinor:'30000',currencyCode:'IRR',state:'pending',expiresAt:'2027-01-03T10:00:00Z',synthetic:true}
 let lost=true
 data.fail=(p,init,body)=>{
  if(p.endsWith('/agenda'))return json({items:[fixtureAppt]})
  if(p.endsWith('/checkout'))return json(checkout)
  if(p.endsWith('/checkout-intents')){assert.equal(init.headers['If-Match'],'"5"');assert.deepEqual(body,{});return json(intent)}
  if(p.endsWith('/simulate')){assert.equal(init.headers['X-Context-Id'],uuid(2));assert.deepEqual(body,{success:true});if(lost){lost=false;throw Error('lost')}return json({...intent,state:'succeeded'})}
 }
 await c.domainRead({kind:'agenda',range})
 await c.domainRead({kind:'checkout',id:fixtureAppt.id});assert.equal(c.snapshot().domain.checkout.payeeName,'Synthetic practice')
 await c.domainMutate({kind:'onlineIntent'});assert.equal(c.snapshot().domain.checkoutIntent.state,'pending')
 await c.domainMutate({kind:'onlineSimulate',success:true});assert(c.snapshot().pendingCommand)
 await c.reconnect();await c.select(uuid(3));assert.equal(c.snapshot().domain,undefined)
 await c.retryCommand();assert(c.snapshot().pendingCommand)
 await c.select(uuid(2));await c.retryCommand();assert.equal(c.snapshot().pendingCommand,false)
 const commands=history.filter(x=>x.p.endsWith('/simulate'));assert.equal(commands.length,2);assert.equal(commands[0].init.headers['Idempotency-Key'],commands[1].init.headers['Idempotency-Key'])
 assert.equal(c.snapshot().domain.checkoutIntent.state,'succeeded');assert.equal(c.snapshot().domain.checkout,undefined)
 await c.select(uuid(3));await c.domainRead({kind:'agenda',range});const prior=history.filter(x=>x.p.endsWith('/checkout')).length
 await c.domainRead({kind:'checkout',id:fixtureAppt.id});assert.equal(history.filter(x=>x.p.endsWith('/checkout')).length,prior)
})
test('B07-03 conversation discovery selects server case and peer; no clinical access for finance role',async()=>{
 const {c,data,history,login}=mock('therapist')
 data.contexts=[{id:uuid(4),role:'T',label:'Practice',workspaceId:uuid(70)}]
 await c.restore();await login();await c.select(uuid(4))
 const ca=uuid(92),peer=uuid(93),conversation={id:uuid(94),revision:'1',state:'active',title:'Synthetic peer'}
 data.fail=(p,init,body)=>{
  if(p.endsWith('/conversation-cases'))return json({items:[{id:ca}]})
  if(p.endsWith('/conversations')&&init.method==='GET')return json({items:[]})
  if(p.endsWith('/conversation-peers'))return json({items:[{id:peer,role:'P',label:'Synthetic peer'}]})
  if(p.endsWith('/conversations')&&init.method==='POST'){assert.deepEqual(body,{peerContextId:peer});assert(p.includes(ca));return json(conversation)}
  if(p.endsWith('/messages')&&init.method==='POST'){assert.equal(body.body,'Synthetic message');return json({id:uuid(95),senderLabel:'Synthetic therapist',sentAt:'2027-01-03T08:00:00Z',kind:'text',mine:true,attachmentLinkIds:[],body:body.body})}
 }
 await c.domainRead({kind:'talkCases'});await c.domainRead({kind:'talkCase',id:ca});await c.domainRead({kind:'peers'})
 await c.domainMutate({kind:'conversationCreate',peerId:uuid(999)});assert(!history.some(x=>x.p.endsWith('/conversations')&&x.init.method==='POST'))
 await c.domainMutate({kind:'conversationCreate',peerId:peer});assert.equal(c.snapshot().domain.conversation.id,conversation.id)
 await c.domainMutate({kind:'messageSend',body:'Synthetic message'});assert(c.snapshot().domain.receipt)
 const f=mock('clinic');f.data.contexts=[{id:uuid(6),role:'F',label:'Finance',workspaceId:uuid(70),siteId:fixtureSite.id}]
 await f.c.restore();await f.login();await f.c.select(uuid(6));await f.c.domainRead({kind:'talkCases'});assert(!f.history.some(x=>x.p.endsWith('/conversation-cases')))
})

const waitIdle=async c=>{
  for(let i=0;i<100&&c.snapshot().busy;i++)await new Promise(r=>setTimeout(r,2))
  assert.equal(c.snapshot().busy,false)
}
test('B08-02 browser disconnect immediately purges projections; online only reads and revalidates original scope',async()=>{
  const {c,data,history}=mock('patient','web')
  data.contexts=[{id:uuid(2),role:'P',label:'Synthetic P',workspaceId:uuid(70),recordId:fixtureAppt.recordId}]
  await c.restore();await c.select(uuid(2))
  data.fail=p=>p.endsWith('/agenda')?json({items:[fixtureAppt]}):undefined
  await c.domainRead({kind:'agenda',range})
  c.networkChanged(false)
  assert.equal(c.snapshot().phase,'locked');assert(c.snapshot().offline)
  assert.equal(c.snapshot().account,undefined);assert.equal(c.snapshot().domain,undefined)
  assert.equal(c.snapshot().selected,undefined);assert.deepEqual(c.snapshot().contexts,[])
  const before=history.length
  await c.domainMutate({kind:'changeRequest',id:fixtureAppt.id,change:'cancel'})
  await c.restore()
  assert.equal(history.length,before)
  c.networkChanged(true);await waitIdle(c)
  assert.equal(c.snapshot().phase,'connected');assert.equal(c.snapshot().selected.id,uuid(2))
  assert.equal(c.snapshot().domain,undefined)
  assert(history.slice(before).every(x=>x.init.method==='GET'))
  c.networkChanged(false);data.contexts=[{...data.contexts[0],recordId:uuid(99)}]
  c.networkChanged(true);await waitIdle(c)
  assert.equal(c.snapshot().selected,undefined,'changed context tuple must be selected afresh')
})
test('B08-02 lost write while offline is retained; reconnect never replays and explicit same-key retry settles once',async()=>{
  const {c,data,history,login}=mock('patient')
  data.contexts=[{id:uuid(2),role:'P',label:'Synthetic P',workspaceId:uuid(70),recordId:fixtureAppt.recordId}]
  await c.restore();await login();await c.select(uuid(2))
  let dispatch,release,first=true
  const dispatched=new Promise(r=>dispatch=r),gate=new Promise(r=>release=r)
  data.fail=async(p,init,body)=>{
    if(p.endsWith('/agenda'))return json({items:[fixtureAppt]})
    if(p.endsWith('/booking-requests')){
      if(first){first=false;dispatch();await gate;throw Error('lost response')}
      return json({id:uuid(85),revision:'1',recordId:fixtureAppt.recordId,siteId:fixtureSite.id,state:'pending',kind:'cancel',desiredWindows:[],reason:'patient_request',expiresAt:'2027-01-03T12:00:00Z',isDue:false,appointmentId:fixtureAppt.id})
    }
  }
  await c.domainRead({kind:'agenda',range})
  const work=c.domainMutate({kind:'changeRequest',id:fixtureAppt.id,change:'cancel'})
  await dispatched;c.networkChanged(false);release();await work
  assert(c.snapshot().pendingCommand);assert.equal(c.snapshot().domain,undefined)
  c.networkChanged(true);await waitIdle(c)
  assert(c.snapshot().pendingCommand)
  const requests=()=>history.filter(x=>x.p.endsWith('/booking-requests'))
  assert.equal(requests().length,1)
  await c.retryCommand()
  assert.equal(requests().length,2)
  assert.equal(requests()[0].init.headers['Idempotency-Key'],requests()[1].init.headers['Idempotency-Key'])
  assert.deepEqual(requests()[0].body,requests()[1].body)
  assert.equal(c.snapshot().pendingCommand,false)
})
test('B08-02 late read after offline signal never republishes stale data and logout is local-first',async()=>{
  const {c,data,history}=mock('patient','web')
  data.contexts=[{id:uuid(2),role:'P',label:'Synthetic P',workspaceId:uuid(70),recordId:fixtureAppt.recordId}]
  await c.restore();await c.select(uuid(2))
  let dispatched,release
  const seen=new Promise(r=>dispatched=r),gate=new Promise(r=>release=r)
  data.fail=async p=>{if(p.endsWith('/agenda')){dispatched();await gate;return json({items:[fixtureAppt]})}}
  const work=c.domainRead({kind:'agenda',range});await seen
  c.networkChanged(false);c.networkChanged(true);release();await work;await waitIdle(c)
  assert.equal(c.snapshot().phase,'connected');assert.equal(c.snapshot().domain,undefined)
  c.networkChanged(false)
  const before=history.length
  await c.logout()
  assert(c.snapshot().logoutPending);assert(data.fence)
  assert.equal(history.length,before)
  c.networkChanged(true);await waitIdle(c)
  assert(c.snapshot().logoutPending);assert.equal(c.snapshot().phase,'locked')
  await c.logout();assert.equal(c.snapshot().phase,'signedOut');assert(!data.fence)
})

test('B08-04 reload checks committed result with original key and never resends payload',async()=>{
 for(const kind of ['web','native']){
  const {c,data,history,options,fetcher,login,records}=mock('therapist',kind)
  await c.restore();if(kind==='native')await login()
  data.fail=(p,init,body)=>{
   if(p.endsWith('/private-practice'))throw Error('response lost after server commit')
   if(p.endsWith('/me/operations/recovery')){assert.deepEqual(body,{commandKind:'privatePractice',clientKey:uuid(60)});return json({state:'committed'})}
  }
  await c.privatePractice('Synthetic private marker text','Asia/Tehran')
  assert.equal(records.size,1)
  const raw=records.get(account.id)
  assert.deepEqual(JSON.parse(raw),{version:1,key:uuid(60),kind:'privatePractice'})
  assert(!raw.includes('Synthetic private marker text')&&!raw.includes(pair.refreshToken))
  const next=new SessionController(options,fetcher);await next.restore()
  assert(next.snapshot().pendingCommand);assert(!next.snapshot().canRetry);assert(next.snapshot().recoveryAvailable)
  assert.equal(history.filter(x=>x.p.endsWith('/private-practice')).length,1)
  await next.onboarding('Synthetic blocked','Asia/Tehran')
  assert(!history.some(x=>x.p.endsWith('/onboarding/requests')))
  await next.reconcileCommand()
  assert.equal(next.snapshot().pendingCommand,false);assert.equal(records.size,0)
  assert.equal(history.filter(x=>x.p.endsWith('/private-practice')).length,1)
  assert(next.snapshot().notice.includes('تأیید'))
 }
})
test('B08-04 scoped journal reauthorizes context; wrong context and revoked access cannot resolve',async()=>{
 const {c,data,history,options,fetcher,records}=mock('therapist','web')
 data.contexts=[{id:uuid(4),role:'T',label:'Practice A',workspaceId:uuid(70)},{id:uuid(5),role:'T',label:'Practice B',workspaceId:uuid(71)}]
 await c.restore();await c.select(uuid(4))
 data.fail=(p,init,body)=>{
  if(p.endsWith('/agenda'))return json({items:[fixtureAppt]})
  if(p.endsWith('/confirm'))throw Error('lost')
  if(p.endsWith('/operations/recovery')){assert.equal(init.headers['X-Context-Id'],uuid(4));assert.deepEqual(body,{clientKey:uuid(60),commandKind:'schConfirm'});return json({state:'sealed'})}
 }
 await c.domainRead({kind:'agenda',range});await c.domainMutate({kind:'confirm',id:fixtureAppt.id})
 const next=new SessionController(options,fetcher);await next.restore();assert.equal(next.snapshot().selected.id,uuid(4))
 assert.deepEqual(JSON.parse(records.get(account.id)),{version:1,key:uuid(60),kind:'schConfirm',contextId:uuid(4)})
 await next.select(uuid(5));await next.reconcileCommand()
 assert(next.snapshot().pendingCommand);assert(!history.some(x=>x.p.endsWith('/operations/recovery')))
 data.contexts=[data.contexts[1]];await next.revalidate();assert(!next.snapshot().recoveryAvailable)
 data.contexts.unshift({id:uuid(4),role:'T',label:'Practice A',workspaceId:uuid(70)})
 await next.revalidate();await next.select(uuid(4));await next.reconcileCommand()
 assert(!next.snapshot().pendingCommand);assert.equal(records.size,0)
 assert.equal(history.filter(x=>x.p.endsWith('/confirm')).length,1)
})
test('B08-04 storage failures fail closed; a different account cannot see or clear another journal',async()=>{
 const {c,data,options,history,fetcher,records}=mock('therapist','web')
 await c.restore()
 const original=options.journal.put
 options.journal.put=async()=>{throw Error('disk full')}
 await c.privatePractice('Synthetic blocked','Asia/Tehran')
 assert(!history.some(x=>x.p.endsWith('/private-practice')))
 options.journal.put=original
 data.fail=p=>{if(p.endsWith('/private-practice'))throw Error('lost')}
 await c.privatePractice('Synthetic original','Asia/Tehran');assert(records.has(account.id))
 data.account={...account,id:uuid(99)}
 const next=new SessionController(options,fetcher);await next.restore();assert(!next.snapshot().pendingCommand)
 await next.reconcileCommand();assert(records.has(account.id))
 data.account=account;await next.revalidate();assert(next.snapshot().pendingCommand)
 await next.logout();assert(records.has(account.id),'Logout must not erase unresolved operation')
})
test('B08-04 a later definitive failure cannot erase an ambiguous original',async()=>{
 const {c,data,records}=mock('therapist','web')
 await c.restore()
 let first=true
 data.fail=p=>{if(p.endsWith('/private-practice')){if(first){first=false;throw Error('lost')}return json({code:'invalid_transition',message:'fixture',correlationId:uuid(9)},409)}}
 await c.privatePractice('Synthetic retry','Asia/Tehran');await c.reconnect();await c.retryCommand()
 assert(c.snapshot().pendingCommand);assert(records.has(account.id))
})
test('B08-04 clinic adjustment uses server charge revision and separately persisted command kind',async()=>{
 const {c,data,records,login}=mock('clinic')
 data.contexts=[{id:uuid(5),role:'R',label:'Synthetic clinic',workspaceId:uuid(70),siteId:fixtureSite.id}]
 await c.restore();await login();await c.select(uuid(5))
 const charge={id:uuid(90),appointmentId:fixtureAppt.id,state:'assessed',revision:'5',currencyCode:'IRR',reviewRequired:false,assessedMinor:'100000',netReceivedMinor:'0',balanceMinor:'100000'}
 const checkout={charge,ownerKind:'clinic',payeeName:'Synthetic clinic',mode:'full',depositMinor:'0',onlineDueMinor:'100000',onlineEnabled:false,synthetic:true}
 data.fail=(p,init,body)=>{
  if(p.endsWith('/agenda'))return json({items:[fixtureAppt]})
  if(p.endsWith('/checkout'))return json(checkout)
  if(p.endsWith('/adjustments')){
   assert.equal(init.headers['If-Match'],'"5"');assert.equal(init.headers['X-Context-Id'],uuid(5))
   assert.deepEqual(body,{deltaMinor:'-5000',reason:'Synthetic discount',policyRef:'synthetic-fin-v1'})
   assert.equal(JSON.parse(records.get(account.id)).kind,'finChargeAdjust')
   assert(!records.get(account.id).includes('Synthetic discount'))
   return json({...charge,revision:'6',assessedMinor:'95000',balanceMinor:'95000'})
  }
 }
 await c.domainRead({kind:'agenda',range});await c.domainRead({kind:'checkout',id:fixtureAppt.id})
 await c.domainMutate({kind:'chargeAdjust',deltaMinor:'-5000',reason:'Synthetic discount'})
 assert(c.snapshot().domain.receipt.includes('تعدیل'));assert.equal(records.size,0)
})
test('B08-04 stale web tab sees durable marker before sending and acknowledged write is never replayed after deletion failure',async()=>{
 const {c,data,options,fetcher,history,records}=mock('therapist','web')
 await c.restore()
 const other=new SessionController(options,fetcher);await other.restore()
 data.fail=p=>{if(p.endsWith('/private-practice'))throw Error('lost')}
 await c.privatePractice('Synthetic original','Asia/Tehran')
 await other.onboarding('Synthetic stale tab','Asia/Tehran')
 assert(other.snapshot().pendingCommand)
 assert(!history.some(x=>x.p.endsWith('/onboarding/requests')))
 data.fail=p=>p.endsWith('/me/operations/recovery')?json({state:'committed'}):undefined
 const clear=options.journal.clear;options.journal.clear=async()=>{throw Error('storage unavailable')}
 await c.reconnect();await c.retryCommand()
 assert(c.snapshot().pendingCommand);assert(!c.snapshot().canRetry,'A response was acknowledged; retry must not replay payload')
 assert(records.has(account.id))
 options.journal.clear=clear;await c.reconcileCommand()
 assert(!c.snapshot().pendingCommand);assert.equal(records.size,0)
})

test('B08-05 today projection reads only role-appropriate bounded lists; denied is not zero',async()=>{
 for(const [role,actor] of [['patient','P'],['patient','G'],['therapist','T'],['clinic','R'],['clinic','F']]){
  const {c,data,history,login}=mock(role)
  const ctx={id:uuid(90),role:actor,label:'Fixture today',workspaceId:uuid(70),...(['P','G'].includes(actor)?{recordId:fixtureAppt.recordId}:{})}
  data.contexts=[ctx];await c.restore();await login();await c.select(ctx.id)
  data.fail=(p,init)=>{
   if(p.endsWith('/agenda')){assert.notEqual(actor,'F');assert.equal(init.headers['X-Context-Id'],ctx.id);return json({items:[fixtureAppt]})}
   if(p.endsWith('/booking-requests'))return json({items:[]})
   if(p.endsWith('/notifications'))return json({code:'forbidden',message:'fixture',correlationId:uuid(9)},403)
   if(p.endsWith('/plans')){assert(['P','G'].includes(actor));return json({items:[]})}
   if(p.endsWith('/followups')){assert.equal(actor,'T');return json({items:[]})}
   if(p.endsWith('/sites'))return json({items:[fixtureSite]})
  }
  const before=history.length
  await c.domainRead({kind:'home',range})
  const d=c.snapshot().domain
  assert(d?.home,actor+': '+c.snapshot().error)
  assert.equal(d.agenda,undefined);assert.equal(d.home.unread,undefined)
  assert.equal(d.home.appointments,actor==='F'?undefined:1)
  assert.equal(d.home.pendingRequests,actor==='F'?undefined:0)
  assert.equal(d.home.plans,['P','G'].includes(actor)?0:undefined)
  assert.equal(d.home.followups,actor==='T'?0:undefined)
  assert.equal(d.home.sites,['T','R','F'].includes(actor)?1:undefined)
  assert(history.slice(before).every(x=>x.init.method==='GET'))
  if(actor==='F')assert(!history.slice(before).some(x=>/agenda|notifications|plans|followups|booking-requests/.test(x.p)))
  data.contexts=[];await c.domainRead({kind:'home',range});assert.equal(c.snapshot().domain,undefined)
 }
})

test('B08-05 agenda detail opens only authorized record and site; patient cannot pivot',async()=>{
 for(const [role,actor] of [['therapist','T'],['clinic','R'],['patient','P']]){
  const {c,data,history,login}=mock(role)
  const ctx={id:uuid(90),role:actor,label:'Fixture detail',workspaceId:uuid(70),...(actor==='P'?{recordId:fixtureAppt.recordId}:{})}
  data.contexts=[ctx];await c.restore();await login();await c.select(ctx.id)
  const record={id:fixtureAppt.recordId,revision:'1',displayName:'Synthetic linked record',state:'active'}
  data.fail=(p,init)=>{
   if(p.endsWith('/agenda'))return json({items:[fixtureAppt]})
   if(p.endsWith('/sites')){assert.notEqual(actor,'P');return json({items:[fixtureSite]})}
   if(p.endsWith('/records/'+record.id)){assert.notEqual(actor,'P');assert.equal(init.headers['X-Context-Id'],ctx.id);return json(record)}
  }
  await c.domainRead({kind:'agenda',range})
  const before=history.length
  await c.domainRead({kind:'recordFromAgenda',id:uuid(999)})
  assert.equal(c.snapshot().domain,undefined);assert(!history.slice(before).some(x=>x.p.includes('/records/')))
  await c.domainRead({kind:'agenda',range})
  await c.domainRead({kind:'recordFromAgenda',id:fixtureAppt.id})
  if(actor==='P')assert.equal(c.snapshot().domain,undefined)
  else {assert.deepEqual(c.snapshot().domain?.record,record);assert.equal(c.snapshot().domain?.site.id,fixtureSite.id);assert.equal(c.snapshot().domain?.notes,undefined)}
 }
})

test('B08-05 disconnect during a multi-read home snapshot stops further domain calls and publishes nothing',async()=>{
 const {c,data,history,login}=mock('patient','web')
 data.contexts=[{id:uuid(90),role:'P',label:'Fixture today',workspaceId:uuid(70),recordId:fixtureAppt.recordId}]
 await c.restore();await login();await c.select(uuid(90))
 let entered,release
 const started=new Promise(r=>{entered=r}),wait=new Promise(r=>{release=r})
 data.fail=async p=>{if(p.endsWith('/agenda')){entered();await wait;return json({items:[fixtureAppt]})}throw Error('unexpected followup '+p)}
 // Identity routes must still use the default fixtures.
 const paused=data.fail;data.fail=(p,...rest)=>p.endsWith('/agenda')?paused(p,...rest):undefined
 const reading=c.domainRead({kind:'home',range});await started
 c.networkChanged(false);const count=history.length
 release();await reading
 assert.equal(history.length,count)
 assert.equal(c.snapshot().domain,undefined)
 assert.equal(c.snapshot().phase,'locked')
 assert.equal(c.snapshot().offline,true)
})

test('B08-05b guided booking freezes an offered slot, scopes providers and writes only on final review',async()=>{
 const {c,data,history,login,records}=mock('clinic')
 const ctx={id:uuid(5),role:'R',label:'Reception',workspaceId:uuid(70)}
 data.contexts=[ctx];await c.restore();await login();await c.select(ctx.id)
 const record={id:fixtureAppt.recordId,revision:'1',displayName:'Synthetic patient',state:'active'}
 const service={...fixtureService,active:true,revision:'1'}
 const provider={id:uuid(86),revision:'1',siteId:fixtureSite.id,serviceId:service.id,membershipId:uuid(87),practitionerId:fixtureAppt.practitioner.id,startsAt:'2026-01-01T00:00:00Z'}
 const window={startsAt:fixtureAppt.startsAt,endsAt:fixtureAppt.endsAt}
 let writes=0
 data.fail=(p,init,body)=>{
  if(p.endsWith('/sites'))return json({items:[fixtureSite]})
  if(p.endsWith('/records'))return json({items:[record]})
  if(p.endsWith('/records/'+record.id))return json(record)
  if(p.endsWith('/services'))return json({items:[service,{...service,id:uuid(97),active:false}]})
  if(p.endsWith('/providers'))return json({items:[provider,{...provider,id:uuid(98),siteId:uuid(99)},{...provider,id:uuid(100),revokedAt:'2026-12-01T00:00:00Z'}]})
  if(p.endsWith('/practitioners/'+provider.practitionerId))return json(fixtureAppt.practitioner)
  if(p.endsWith('/availability/preview')){assert.deepEqual(body,{siteId:fixtureSite.id,recordId:record.id,serviceId:service.id,practitionerId:provider.practitionerId,durationMinutes:45,...range});return json({advisory:true,windows:[window]})}
  if(p.endsWith('/appointments')&&init.method==='POST'){
   writes++
   assert.equal(JSON.parse(records.get(account.id)).kind,'schBook')
   assert.equal(init.headers['X-Context-Id'],ctx.id)
   assert.deepEqual(body,{siteId:fixtureSite.id,recordId:record.id,serviceId:service.id,practitionerId:provider.practitionerId,slot:{localDate:'2027-01-03',localTime:'09:00',timezone:'Asia/Tehran',startsAt:window.startsAt,durationMinutes:45}})
   return json({items:[fixtureAppt]})
  }
 }
 const read=(kind,extra={})=>c.domainRead({kind,...extra})
 await read('bookingStart');assert.equal(c.snapshot().domain.booking.step,'site')
 await read('bookingSite',{id:fixtureSite.id});await read('bookingRecord',{id:record.id})
 assert.equal(c.snapshot().domain.booking.services.length,1)
 await read('bookingService',{id:service.id});assert.equal(c.snapshot().domain.booking.providers.length,1)
 assert.equal(c.snapshot().domain.booking.providerLabels[provider.practitionerId],fixtureAppt.practitioner.displayName)
 await read('bookingPreview',{practitionerId:provider.practitionerId,duration:45,range})
 await read('bookingReview',{startsAt:window.startsAt});assert.equal(c.snapshot().domain.booking.review.localTime,'09:00')
 await read('bookingBack');assert.equal(c.snapshot().domain.booking.review,undefined)
 assert.equal(writes,0);assert.equal(records.size,0)
 await read('bookingReview',{startsAt:window.startsAt})
 await c.domainMutate({kind:'bookReviewed'})
 assert.equal(writes,1);assert.equal(c.snapshot().domain.booking.step,'success');assert.equal(records.size,0)
 assert.equal(history.filter(x=>x.p.endsWith('/appointments')&&x.init.method==='POST').length,1)
})
test('B08-05b cash closure requires a reviewed discrepancy and posts original revision and exact integers',async()=>{
 const {c,data,login,records,history}=mock('clinic')
 const ctx={id:uuid(6),role:'F',label:'Finance',workspaceId:uuid(70),siteId:fixtureSite.id}
 data.contexts=[ctx];await c.restore();await login();await c.select(ctx.id)
 const day={id:uuid(90),revision:'3',state:'open',businessDate:'2027-01-03',currencyCode:'IRR',expectedCashMinor:'10000',expectedCardMinor:'1000'}
 data.fail=(p,init,body)=>{
  if(p.endsWith('/sites'))return json({items:[fixtureSite]})
  if(p.endsWith('/cash-days'))return json({items:[day]})
  if(p.endsWith('/close')){
   assert.equal(init.headers['If-Match'],'"3"')
   assert.equal(JSON.parse(records.get(account.id)).kind,'finCashClose')
   assert.deepEqual(body,{actualCashMinor:'9000',actualCardMinor:'1000',reason:'Synthetic variance'})
   return json({...day,state:'closed',revision:'4',actualCashMinor:'9000',actualCardMinor:'1000',cashVarianceMinor:'-1000',cardVarianceMinor:'0'})
  }
 }
 const refresh=async()=>{await c.domainRead({kind:'sites'});await c.domainRead({kind:'site',id:fixtureSite.id});await c.domainRead({kind:'cashDays',businessDate:day.businessDate})}
 await refresh();await c.domainRead({kind:'cashReview',id:day.id,actualCashMinor:'۹۰۰۰',actualCardMinor:'۱۰۰۰'})
 assert(!c.snapshot().domain?.cashReview);assert(!history.some(x=>x.p.endsWith('/close')))
 await refresh();await c.domainRead({kind:'cashReview',id:day.id,actualCashMinor:'۹۰۰۰',actualCardMinor:'۱۰۰۰',reason:'Synthetic variance'})
 assert.equal(c.snapshot().domain.cashReview.cashVarianceMinor,'-1000');assert(!history.some(x=>x.p.endsWith('/close')))
 await c.domainMutate({kind:'cashCloseReviewed'});assert.equal(c.snapshot().domain.cashDays[0].state,'closed');assert.equal(records.size,0)
})
test('B08-05b patient local requests normalize Persian digits and reject invalid/DST time before writing',async()=>{
 const {c,data,login,history}=mock('patient')
 const ctx={id:uuid(2),role:'P',label:'Patient',workspaceId:uuid(70),recordId:fixtureAppt.recordId}
 data.contexts=[ctx];await c.restore();await login();await c.select(ctx.id)
 const option={id:uuid(93),site:{...fixtureSite},service:{...fixtureService,active:true,revision:'1'}}
 data.fail=(p,init,body)=>{
  if(p.endsWith('/booking-options'))return json({items:[option]})
  if(p.endsWith('/booking-requests')){
   assert.deepEqual(body.desiredWindows,[{startsAt:'2027-01-03T05:30:00.000Z',endsAt:'2027-01-03T06:30:00.000Z'}])
   return json({id:uuid(85),revision:'1',recordId:ctx.recordId,siteId:fixtureSite.id,state:'pending',kind:'new',desiredWindows:body.desiredWindows,reason:'patient_request',expiresAt:'2027-01-03T12:00:00Z',isDue:false})
  }
 }
 const attempt=async(day,from,to)=>{await c.domainRead({kind:'bookingOptions'});await c.domainMutate({kind:'newRequestLocal',optionId:option.id,day,from,to})}
 await attempt('2027-02-30','09:00','10:00')
 option.site.timezone='Europe/Berlin'
 await attempt('2027-03-28','02:30','04:00')
 await attempt('2027-10-31','02:30','04:00')
 assert(!history.some(x=>x.p.endsWith('/booking-requests')))
 option.site.timezone='Asia/Tehran';await attempt('۲۰۲۷-۰۱-۰۳','۰۹:۰۰','۱۰:۰۰')
 assert.equal(history.filter(x=>x.p.endsWith('/booking-requests')).length,1)
 assert(c.snapshot().domain.receipt.includes('درخواست'))
})
test('B08-05b reception without catalog grant uses only separately authorized shift candidates',async()=>{
 const {c,data,history,login}=mock('clinic')
 const ctx={id:uuid(5),role:'R',label:'Reception',workspaceId:uuid(70)}
 data.contexts=[ctx];await c.restore();await login();await c.select(ctx.id)
 const record={id:fixtureAppt.recordId,revision:'1',displayName:'Synthetic patient',state:'active'}
 const service={...fixtureService,active:true,revision:'1'}
 const shift={id:uuid(86),revision:'1',siteId:fixtureSite.id,practitionerId:fixtureAppt.practitioner.id,weekday:1,localStart:'09:00',localEnd:'12:00',effectiveFrom:'2027-01-01'}
 const denied=()=>json({code:'not_found',message:'fixture',correlationId:uuid(9)},404)
 data.fail=(p)=>{
  if(p.endsWith('/sites'))return json({items:[fixtureSite]})
  if(p.endsWith('/records'))return json({items:[record]})
  if(p.endsWith('/records/'+record.id))return json(record)
  if(p.endsWith('/services'))return json({items:[service]})
  if(p.endsWith('/providers'))return denied()
  if(p.endsWith('/shifts'))return json({items:[shift,{...shift,id:uuid(99),siteId:uuid(100),practitionerId:uuid(101)}]})
  if(p.endsWith('/practitioners/'+shift.practitionerId))return denied()
 }
 await c.domainRead({kind:'bookingStart'});await c.domainRead({kind:'bookingSite',id:fixtureSite.id})
 await c.domainRead({kind:'bookingRecord',id:record.id});await c.domainRead({kind:'bookingService',id:service.id})
 assert.equal(c.snapshot().domain.booking.candidateSource,'shifts')
 assert.deepEqual(c.snapshot().domain.booking.candidateIds,[shift.practitionerId])
 assert.deepEqual(c.snapshot().domain.booking.providerLabels,{})
 await c.domainRead({kind:'bookingPreview',practitionerId:uuid(101),duration:45,range})
 assert(!history.some(x=>x.p.endsWith('/availability/preview')))
})

test('B08-05c reviewed physical refund binds exact source, revision, date and journal; refreshes anchor after commit',async()=>{
 const {c,data,history,login,records}=mock('clinic')
 const ctx={id:uuid(5),role:'M',label:'Synthetic clinic',workspaceId:uuid(70)}
 data.contexts=[ctx];await c.restore();await login();await c.select(ctx.id)
 const charge={id:uuid(90),appointmentId:fixtureAppt.id,state:'assessed',revision:'5',currencyCode:'IRR',reviewRequired:false,assessedMinor:'100000',netReceivedMinor:'10000',balanceMinor:'90000'}
 const checkout={charge,ownerKind:'clinic',payeeName:'Synthetic clinic',mode:'full',depositMinor:'0',onlineDueMinor:'90000',onlineEnabled:false,synthetic:true}
 const receipt={id:uuid(91),chargeId:charge.id,cashDayId:uuid(92),movementId:uuid(93),method:'card_terminal',recordedAt:'2027-01-03T08:00:00Z',currencyCode:'IRR',receiptNumber:'SYN-01',signedAmountMinor:'10000'}
 const source={...receipt,movementKind:'payment',chargeRevision:'5',businessDate:'2027-01-03',sourceAvailableMinor:'3000',refundAvailableMinor:'3000',correctionDecreaseAvailableMinor:'3000',correctionIncreaseAvailableMinor:'90000'}
 let refunded=false
 data.fail=(p,init,body)=>{
  if(p.endsWith('/agenda'))return json({items:[fixtureAppt]})
  if(p.endsWith('/checkout'))return json(checkout)
  if(p.endsWith('/receipts'))return json({items:[source]})
  if(p.endsWith('/refunds')){
   assert.equal(init.headers['If-Match'],'"5"');assert.equal(init.headers['X-Context-Id'],ctx.id)
   assert.deepEqual(body,{method:'card_terminal',businessDate:'2027-01-03',reason:'Synthetic refund',amount:{amountMinor:'2000',currencyCode:'IRR'},allocations:[{originalMovementId:source.movementId,amountMinor:'2000'}]})
   const marker=JSON.parse(records.get(account.id));assert.equal(marker.kind,'finRefund');assert(!records.get(account.id).includes('2000'));assert(!records.get(account.id).includes(body.reason))
   refunded=true;charge.revision='6';source.chargeRevision='6';source.sourceAvailableMinor='1000';source.refundAvailableMinor='1000';source.correctionDecreaseAvailableMinor='1000'
   return json({...receipt,id:uuid(94),movementId:uuid(95),receiptNumber:'SYN-02',signedAmountMinor:'-2000'})
  }
 }
 const refresh=async()=>{await c.domainRead({kind:'agenda',range});await c.domainRead({kind:'checkout',id:fixtureAppt.id});await c.domainRead({kind:'cashReceipts'})}
 await refresh()
 await c.domainRead({kind:'movementReview',id:source.id,mode:'refund',amountMinor:'۳۰۰۱',reason:'Synthetic refund'})
 assert(!c.snapshot().domain?.movementReview);assert(!refunded)
 await refresh();await c.domainRead({kind:'movementReview',id:source.id,mode:'refund',amountMinor:'۲۰۰۰',reason:'Synthetic refund'})
 assert.equal(c.snapshot().domain.movementReview.amountMinor,'2000')
 await c.domainRead({kind:'movementReviewCancel'});assert(!c.snapshot().domain.movementReview);assert(!refunded)
 await c.domainRead({kind:'movementReview',id:source.id,mode:'refund',amountMinor:'۲۰۰۰',reason:'Synthetic refund'})
 assert(!history.some(x=>x.p.endsWith('/refunds')))
 await c.domainMutate({kind:'cashRefundReviewed'})
 assert(refunded);assert.equal(c.snapshot().domain.lastCashReceipt.signedAmountMinor,'-2000');assert.equal(records.size,0)
 await c.domainRead({kind:'cashReceipts'});assert.equal(c.snapshot().domain.cashReceipts[0].refundAvailableMinor,'1000');assert.equal(c.snapshot().domain.checkout.charge.revision,'6')
})
test('B08-05c correction review excludes positive corrections as sources and journals an ambiguous correction',async()=>{
 const {c,data,history,login,records}=mock('therapist')
 const ctx={id:uuid(4),role:'T',label:'Synthetic practice',workspaceId:uuid(70)}
 data.contexts=[ctx];await c.restore();await login();await c.select(ctx.id)
 const charge={id:uuid(90),appointmentId:fixtureAppt.id,state:'assessed',revision:'5',currencyCode:'IRR',reviewRequired:false,assessedMinor:'100000',netReceivedMinor:'10000',balanceMinor:'90000'}
 const checkout={charge,ownerKind:'private_practice',payeeName:'Synthetic practice',mode:'deposit',depositMinor:'30000',onlineDueMinor:'20000',onlineEnabled:false,synthetic:true}
 const source={id:uuid(91),chargeId:charge.id,cashDayId:uuid(92),movementId:uuid(93),method:'cash',recordedAt:'2027-01-03T08:00:00Z',currencyCode:'IRR',receiptNumber:'SYN-01',signedAmountMinor:'10000',movementKind:'payment',chargeRevision:'5',businessDate:'2027-01-03',sourceAvailableMinor:'3000',refundAvailableMinor:'3000',correctionDecreaseAvailableMinor:'3000',correctionIncreaseAvailableMinor:'90000'}
 const notSource={...source,id:uuid(94),movementId:uuid(95),movementKind:'receipt_correction',signedAmountMinor:'2000',sourceAvailableMinor:'0',refundAvailableMinor:'0',correctionDecreaseAvailableMinor:'0',correctionIncreaseAvailableMinor:'0'}
 data.fail=(p,init,body)=>{
  if(p.endsWith('/agenda'))return json({items:[fixtureAppt]})
  if(p.endsWith('/checkout'))return json(checkout)
  if(p.endsWith('/receipts'))return json({items:[source,notSource]})
  if(p.endsWith('/corrections')){
   assert.equal(init.headers['If-Match'],'"5"')
   assert.deepEqual(body,{deltaMinor:'-1000',currencyCode:'IRR',method:'cash',businessDate:'2027-01-03',originalMovementId:source.movementId,reason:'Synthetic correction'})
   assert.equal(JSON.parse(records.get(account.id)).kind,'finCorrection')
   throw Error('synthetic response lost')
  }
  if(p.endsWith('/operations/recovery'))return json({state:'committed'})
 }
 const refresh=async()=>{await c.domainRead({kind:'agenda',range});await c.domainRead({kind:'checkout',id:fixtureAppt.id});await c.domainRead({kind:'cashReceipts'})}
 // Even a positive correction receipt is never an original payment.
 await refresh();await c.domainRead({kind:'movementReview',id:notSource.id,mode:'refund',amountMinor:'1000',reason:'Synthetic invalid'})
 assert(!c.snapshot().domain?.movementReview)
 await refresh();await c.domainRead({kind:'movementReview',id:source.id,mode:'decrease',amountMinor:'۱۰۰۰',reason:'Synthetic correction'})
 await c.domainMutate({kind:'cashCorrectionReviewed'})
 assert(c.snapshot().pendingCommand);assert(records.has(account.id));assert(!c.snapshot().domain?.receipt)
 await c.reconnect();await c.reconcileCommand()
 assert(!c.snapshot().pendingCommand);assert.equal(records.size,0);assert.equal(history.filter(x=>x.p.endsWith('/corrections')).length,1)
})
test('B08-05c mixed charge revisions fail closed before receipt actions',async()=>{
 const {c,data,history,login}=mock('clinic')
 const ctx={id:uuid(5),role:'M',label:'Synthetic clinic',workspaceId:uuid(70)}
 data.contexts=[ctx];await c.restore();await login();await c.select(ctx.id)
 const charge={id:uuid(90),appointmentId:fixtureAppt.id,state:'assessed',revision:'5',currencyCode:'IRR',reviewRequired:false,assessedMinor:'100000',netReceivedMinor:'10000',balanceMinor:'90000'}
 const checkout={charge,ownerKind:'clinic',payeeName:'Synthetic clinic',mode:'full',depositMinor:'0',onlineDueMinor:'90000',onlineEnabled:false,synthetic:true}
 const source={id:uuid(91),chargeId:charge.id,cashDayId:uuid(92),movementId:uuid(93),method:'cash',recordedAt:'2027-01-03T08:00:00Z',currencyCode:'IRR',receiptNumber:'SYN-01',signedAmountMinor:'10000',movementKind:'payment',chargeRevision:'6',businessDate:'2027-01-03',sourceAvailableMinor:'10000',refundAvailableMinor:'10000',correctionDecreaseAvailableMinor:'10000',correctionIncreaseAvailableMinor:'90000'}
 data.fail=p=>p.endsWith('/agenda')?json({items:[fixtureAppt]}):p.endsWith('/checkout')?json(checkout):p.endsWith('/receipts')?json({items:[source]}):undefined
 await c.domainRead({kind:'agenda',range});await c.domainRead({kind:'checkout',id:fixtureAppt.id});await c.domainRead({kind:'cashReceipts'})
 assert(!c.snapshot().domain?.cashReceipts)
 await c.domainRead({kind:'movementReview',id:source.id,mode:'refund',amountMinor:'1000',reason:'Synthetic invalid'})
 assert(!c.snapshot().domain?.movementReview)
 assert(!history.some(x=>x.p.endsWith('/refunds')||x.p.endsWith('/corrections')))
})
test('B08-05c cash-day ledger is read-only and refuses a receipt from another day',async()=>{
 const {c,data,history,login}=mock('clinic')
 const ctx={id:uuid(6),role:'F',label:'Finance',workspaceId:uuid(70),siteId:fixtureSite.id}
 data.contexts=[ctx];await c.restore();await login();await c.select(ctx.id)
 const day={id:uuid(90),revision:'4',state:'closed',businessDate:'2027-01-03',currencyCode:'IRR',expectedCashMinor:'10000',expectedCardMinor:'0',actualCashMinor:'10000',actualCardMinor:'0',cashVarianceMinor:'0',cardVarianceMinor:'0'}
 const receipt={id:uuid(91),chargeId:uuid(92),cashDayId:day.id,movementId:uuid(93),method:'cash',recordedAt:'2027-01-03T08:00:00Z',currencyCode:'IRR',receiptNumber:'SYN-01',signedAmountMinor:'10000'}
 data.fail=(p)=>p.endsWith('/sites')?json({items:[fixtureSite]}):p.endsWith('/cash-days')?json({items:[day]}):p.endsWith('/receipts')?json({items:[receipt]}):undefined
 const refresh=async()=>{await c.domainRead({kind:'sites'});await c.domainRead({kind:'site',id:fixtureSite.id});await c.domainRead({kind:'cashDays',businessDate:day.businessDate})}
 await refresh();await c.domainRead({kind:'cashDayReceipts',id:day.id});assert.deepEqual(c.snapshot().domain.dayReceiptView.items,[receipt]);assert.equal(c.snapshot().domain.movementReview,undefined)
 await c.domainRead({kind:'movementReview',id:receipt.id,mode:'refund',amountMinor:'1000',reason:'Synthetic forbidden'})
 assert(!c.snapshot().domain?.movementReview)
 await refresh();receipt.cashDayId=uuid(99);await c.domainRead({kind:'cashDayReceipts',id:day.id});assert(!c.snapshot().domain?.dayReceiptView)
 assert(!history.some(x=>x.p.endsWith('/refunds')||x.p.endsWith('/corrections')))
})
test('B08-05d shift review is advisory, requires exact revision, and journals only on confirmation',async()=>{
 const {c,data,history,login,records}=mock('clinic')
 const ctx={id:uuid(5),role:'M',label:'Synthetic clinic',workspaceId:uuid(70)}
 data.contexts=[ctx];await c.restore();await login();await c.select(ctx.id)
 const shift={id:uuid(90),revision:'5',siteId:fixtureSite.id,practitionerId:fixtureAppt.practitioner.id,weekday:7,localStart:'09:00',localEnd:'12:00',effectiveFrom:'2027-01-03'}
 let allowed=false
 const update={weekday:7,localStart:'۰۹:۰۰',localEnd:'۱۳:۰۰',effectiveFrom:'2027-01-03'}
 const submitted={practitionerId:shift.practitionerId,weekday:7,localStart:'09:00',localEnd:'13:00',effectiveFrom:'2027-01-03'}
 data.fail=(p,init,body)=>{
  if(p.endsWith('/sites'))return json({items:[fixtureSite]})
  if(p.endsWith('/shifts')&&init.method==='GET')return json({items:[shift]})
  if(p.endsWith('/impact')){assert.deepEqual(body,{...submitted,revision:'5'});assert(!records.size);return json({advisory:true,canApply:allowed,affectedCount:allowed?0:1,appointmentIds:[],truncated:false,revision:'5'})}
  if(p.endsWith('/shifts/'+shift.id)){assert.equal(init.method,'PATCH');assert.deepEqual(body,submitted);assert.equal(init.headers['If-Match'],'"5"');assert.equal(JSON.parse(records.get(account.id)).kind,'schShiftUpdate');return json({...shift,...body,revision:'6'})}
  if(p.endsWith('/shifts')&&init.method==='POST'){assert.deepEqual(body,submitted);assert.equal(JSON.parse(records.get(account.id)).kind,'schShiftCreate');return json({...shift,...body,id:uuid(91),revision:'1'})}
 }
 const load=async()=>{await c.domainRead({kind:'sites'});await c.domainRead({kind:'site',id:fixtureSite.id});await c.domainRead({kind:'shifts'})}
 await load();await c.domainRead({kind:'shiftUpdateReview',id:shift.id,...update})
 assert.equal(c.snapshot().domain.adminReview.impact.canApply,false)
 await c.domainMutate({kind:'shiftUpdateReviewed'});assert(!history.some(x=>x.init.method==='PATCH'))
 allowed=true;await c.domainRead({kind:'shiftUpdateReview',id:shift.id,...update})
 await c.domainRead({kind:'adminReviewCancel'});await c.domainMutate({kind:'shiftUpdateReviewed'});assert(!history.some(x=>x.init.method==='PATCH'))
 await c.domainRead({kind:'shiftUpdateReview',id:shift.id,...update});await c.domainMutate({kind:'shiftUpdateReviewed'})
 assert.equal(history.filter(x=>x.init.method==='PATCH').length,1);assert(!records.size)
 await load();await c.domainRead({kind:'shiftCreateReview',practitionerId:shift.practitionerId,...update})
 assert.equal(c.snapshot().domain.adminReview.kind,'shiftCreate');await c.domainMutate({kind:'shiftCreateReviewed'})
 assert.equal(history.filter(x=>x.p.endsWith('/shifts')&&x.init.method==='POST').length,1)
})
test('B08-05d scoped clinic permission requires selected member and site, never persists the reason',async()=>{
 const {c,data,history,login,records}=mock('clinic')
 const ctx={id:uuid(5),role:'M',label:'Synthetic clinic',workspaceId:uuid(70)}
 data.contexts=[ctx];await c.restore();await login();await c.select(ctx.id)
 const member={id:uuid(90),revision:'3',workspaceId:ctx.workspaceId,displayName:'Synthetic clinician',status:'active',siteIds:[fixtureSite.id]}
 const reason='Synthetic scope change'
 data.fail=(p,init,body)=>{
  if(p.endsWith('/sites'))return json({items:[fixtureSite]})
  if(p.endsWith('/memberships'))return json({items:[member]})
  if(p.endsWith('/authority'))return json({id:member.id,siteId:fixtureSite.id,revision:'3',roles:['T'],effectiveActionIds:['workspace.read'],actions:[{actionId:'schedule.shift.change',scope:'none',canGrant:true,canRevoke:false}]})
  if(p.endsWith('/permissions')){assert.equal(init.headers['If-Match'],'"3"');assert.deepEqual(body,{siteIds:[fixtureSite.id],reason,grantActionIds:['schedule.shift.change']});assert.equal(JSON.parse(records.get(account.id)).kind,'membershipPermissions');assert(!records.get(account.id).includes(reason));return json({...member,revision:'4'})}
 }
 const load=async()=>{await c.domainRead({kind:'sites'});await c.domainRead({kind:'memberships'})}
 const review={kind:'permissionReview',id:member.id,siteId:fixtureSite.id,actionId:'schedule.shift.change',mode:'grant',reason}
 await load();await c.domainRead({...review,siteId:uuid(99)});assert(!c.snapshot().domain?.adminReview)
 await load();await c.domainRead({...review,actionId:'membership.grant_revoke'});assert(!c.snapshot().domain?.adminReview)
 await load();await c.domainRead({kind:'membershipAuthority',id:member.id,siteId:fixtureSite.id});await c.domainRead(review);assert.equal(c.snapshot().domain.adminReview.kind,'permissions');assert(!history.some(x=>x.p.endsWith('/permissions')))
 await c.domainMutate({kind:'permissionReviewed'});assert.equal(history.filter(x=>x.p.endsWith('/permissions')).length,1);assert(!records.size);assert(!c.snapshot().domain.memberships)
})
test('B08-05d edit one draft item preserves other dose/metadata; renewal preserves versioned exercise items',async()=>{
 const {c,data,history,login,records}=mock('therapist')
 const ctx={id:uuid(4),role:'T',label:'Synthetic practice',workspaceId:uuid(70)}
 data.contexts=[ctx];await c.restore();await login();await c.select(ctx.id)
 const record={id:fixtureAppt.recordId,revision:'1',displayName:'Synthetic person',state:'active'},cc={id:uuid(91),revision:'1',recordId:record.id,category:'Synthetic',state:'active'}
 const exercise={id:uuid(92),versionId:uuid(93),title:'Synthetic exercise',instructions:'Synthetic instructions',category:'Synthetic',defaultDose:{repetitions:5}}
 const a={itemId:uuid(94),exerciseVersionId:exercise.versionId,weekdays:[1,3],dose:{repetitions:5,sets:2},instructions:'Synthetic original'},b={itemId:uuid(95),exerciseVersionId:exercise.versionId,weekdays:[2],dose:{durationSeconds:30}}
 const draft={id:uuid(96),revision:'3',caseId:cc.id,title:'Synthetic plan',timezone:fixtureSite.timezone,effectiveFrom:'2027-01-03',effectiveTo:'2027-01-10',items:[a,b]}
 const plan={id:uuid(97),planRevision:'8',revisionId:uuid(98),title:draft.title,timezone:draft.timezone,effectiveFrom:draft.effectiveFrom,effectiveTo:draft.effectiveTo,items:draft.items.map(({exerciseVersionId,...x})=>({...x,exercise}))}
 const strip=({itemId,...x})=>x
 data.fail=(p,init,body)=>{
  if(p.endsWith('/sites'))return json({items:[fixtureSite]})
  if(p.endsWith('/records'))return json({items:[record]})
  if(p.endsWith('/records/'+record.id))return json(record)
  if(p.endsWith('/cases'))return json({items:[cc]})
  if(p.endsWith('/cases/'+cc.id))return json({kind:'clinical',case:cc})
  if(p.endsWith('/drafts'))return json({items:[draft]})
  if(p.endsWith('/draft')&&init.method==='GET')return json(draft)
  if(p.endsWith('/draft')&&init.method==='PATCH'){
   assert.deepEqual(body.items,[{...strip(a),weekdays:[5],dose:{repetitions:7,sets:2},instructions:'Synthetic changed'},strip(b)])
   assert.equal(body.title,draft.title);assert.equal(init.headers['If-Match'],'"3"');assert.equal(JSON.parse(records.get(account.id)).kind,'carePlanPatch')
   return json({...draft,revision:'4',items:body.items.map((x,j)=>({...x,itemId:uuid(101+j)}))})
  }
  if(p.endsWith('/plans'))return json({items:[plan]})
  if(p.endsWith('/published'))return json(plan)
  if(p.endsWith('/renew')){assert.equal(init.headers['If-Match'],'"8"');assert.deepEqual(body.items,[strip(a),strip(b)]);assert.equal(JSON.parse(records.get(account.id)).kind,'carePlanRenew');return json({...plan,title:body.title,effectiveFrom:body.effectiveFrom,effectiveTo:body.effectiveTo,planRevision:'9',revisionId:uuid(100)})}
 }
 await c.domainRead({kind:'sites'});await c.domainRead({kind:'site',id:fixtureSite.id});await c.domainRead({kind:'records'});await c.domainRead({kind:'record',id:record.id});await c.domainRead({kind:'cases'});await c.domainRead({kind:'case',id:cc.id});await c.domainRead({kind:'drafts'});await c.domainRead({kind:'draft',id:draft.id})
 assert.equal(c.snapshot().domain?.draft?.id,draft.id)
 await c.domainRead({kind:'draftEditReview',title:draft.title,effectiveFrom:draft.effectiveFrom,effectiveTo:draft.effectiveTo,itemId:a.itemId,weekdays:[5],repetitions:7,instructions:'Synthetic changed'})
 assert.equal(c.snapshot().domain.adminReview.kind,'draftEdit')
 assert(!history.some(x=>x.init.method==='PATCH'))
 await c.domainMutate({kind:'draftEditReviewed'});assert.equal(c.snapshot().domain.draft.revision,'4')
 await c.domainRead({kind:'plans'});await c.domainRead({kind:'plan',id:plan.id})
 await c.domainRead({kind:'planRenewReview',title:'Synthetic renewed',effectiveFrom:'2027-01-11',effectiveTo:'2027-01-20'})
 assert.equal(c.snapshot().domain.adminReview.kind,'planRenew');assert(!history.some(x=>x.p.endsWith('/renew')))
 await c.domainMutate({kind:'planRenewReviewed'});assert(!records.size);assert.equal(history.filter(x=>x.p.endsWith('/renew')).length,1);assert(!c.snapshot().domain.plan);assert(c.snapshot().domain.receipt)
})
test('B08-05e exception review binds calendar window, selected branch, practitioner and revision',async()=>{
 const {c,data,history,login,records}=mock('clinic')
 const ctx={id:uuid(5),role:'M',workspaceId:uuid(70),label:'Synthetic clinic'}
 data.contexts=[ctx];await c.restore();await login();await c.select(ctx.id)
 const ex={id:uuid(90),revision:'3',siteId:fixtureSite.id,practitionerId:fixtureAppt.practitioner.id,kind:'break',startsAt:'2027-01-03T06:30:00Z',endsAt:'2027-01-03T07:30:00Z'}
 const fields={startDay:'۲۰۲۷-۰۱-۰۳',startTime:'۱۰:۰۰',endDay:'۲۰۲۷-۰۱-۰۴',endTime:'۱۱:۰۰'}
 const body={kind:'leave',startsAt:'2027-01-03T06:30:00.000Z',endsAt:'2027-01-04T07:30:00.000Z'}
 data.fail=(p,init,b)=>{
  if(p.endsWith('/sites'))return json({items:[fixtureSite]})
  if(p.endsWith('/availability-exceptions')&&init.method==='GET')return json({items:[ex]})
  if(p.endsWith('/availability-exceptions/'+ex.id)&&init.method==='PATCH'){assert.deepEqual(b,body);assert.equal(init.headers['If-Match'],'"3"');assert.equal(JSON.parse(records.get(account.id)).kind,'schExceptionUpdate');return json({...ex,...b,revision:'4'})}
  if(p.endsWith('/availability-exceptions')&&init.method==='POST'){assert.deepEqual(b,{...body,practitionerId:ex.practitionerId});return json({...ex,...body,id:uuid(91),revision:'1'})}
  if(p.endsWith('/availability-exceptions/'+ex.id+'/revoke')){assert.equal(init.headers['If-Match'],'"3"');return json({...ex,revision:'4',revokedAt:'2027-01-01T00:00:00Z'})}
 }
 const load=async()=>{await c.domainRead({kind:'sites'});await c.domainRead({kind:'site',id:fixtureSite.id});await c.domainRead({kind:'exceptions'})}
 await load();await c.domainRead({kind:'exceptionReview',mode:'update',id:ex.id,exceptionKind:'leave',...fields})
 assert.deepEqual(c.snapshot().domain.adminReview.body,body);assert(!history.some(x=>x.init.method==='PATCH'));await c.domainRead({kind:'adminReviewCancel'});await c.domainMutate({kind:'exceptionUpdateReviewed'});assert(!history.some(x=>x.init.method==='PATCH'))
 await c.domainRead({kind:'exceptionReview',mode:'update',id:ex.id,exceptionKind:'leave',...fields});await c.domainMutate({kind:'exceptionUpdateReviewed'});assert.equal(history.filter(x=>x.init.method==='PATCH').length,1)
 await load();await c.domainRead({kind:'exceptionReview',mode:'create',practitionerId:uuid(99),exceptionKind:'leave',...fields});assert(!c.snapshot().domain?.adminReview)
 await load();await c.domainRead({kind:'exceptionReview',mode:'create',practitionerId:ex.practitionerId,exceptionKind:'leave',...fields});await c.domainMutate({kind:'exceptionCreateReviewed'});assert.equal(history.filter(x=>x.init.method==='POST'&&x.p.endsWith('/availability-exceptions')).length,1)
 await load();await c.domainRead({kind:'exceptionReview',mode:'revoke',id:ex.id});await c.domainMutate({kind:'exceptionRevokeReviewed'});assert.equal(history.filter(x=>x.p.endsWith('/availability-exceptions/'+ex.id+'/revoke')).length,1);assert(!records.size)
})
test('B08-05e private block uses exact local time and rejects non-increasing interval',async()=>{
 const {c,data,history,login,records}=mock('therapist');const ctx={id:uuid(4),role:'T',workspaceId:uuid(70),label:'Synthetic practice'}
 data.contexts=[ctx];await c.restore();await login();await c.select(ctx.id)
 const block={id:uuid(90),revision:'1',startsAt:'2027-01-03T10:00:00Z',endsAt:'2027-01-03T11:00:00Z'}
 data.fail=(p,init,body)=>{
  if(p.endsWith('/private-blocks')&&init.method==='GET')return json({items:[block]})
  if(p.endsWith('/private-blocks')&&init.method==='POST'){assert.deepEqual(body,{startsAt:'2027-01-03T10:00:00.000Z',endsAt:'2027-01-03T11:00:00.000Z'});assert.equal(JSON.parse(records.get(account.id)).kind,'schBlockCreate');return json(block)}
  if(p.endsWith('/private-blocks/'+block.id)&&init.method==='PATCH'){assert.equal(init.headers['If-Match'],'"1"');return json({...block,...body,revision:'2'})}
  if(p.endsWith('/private-blocks/'+block.id+'/revoke'))return json({...block,revision:'2',revokedAt:'2027-01-02T00:00:00Z'})
 }
 const fields={startDay:'2027-01-03',startTime:'10:00',endDay:'2027-01-03',endTime:'11:00'}
 await c.domainRead({kind:'blocks'});await c.domainRead({kind:'blockReview',mode:'create',...fields,endTime:'09:00'});assert(!c.snapshot().domain?.adminReview)
 await c.domainRead({kind:'blocks'});await c.domainRead({kind:'blockReview',mode:'create',...fields});await c.domainMutate({kind:'blockCreateReviewed'})
 await c.domainRead({kind:'blocks'});await c.domainRead({kind:'blockReview',mode:'update',id:block.id,...fields,endTime:'12:00'});await c.domainMutate({kind:'blockUpdateReviewed'})
 await c.domainRead({kind:'blocks'});await c.domainRead({kind:'blockReview',mode:'revoke',id:block.id});await c.domainMutate({kind:'blockRevokeReviewed'})
 assert.equal(history.filter(x=>x.p.includes('/private-blocks')&&x.init.method!=='GET').length,3);assert(!records.size)
})
test('B08-05e manager invite only selected synthetic recipient; whole revoke uses selected member revision',async()=>{
 const {c,data,history,login,records}=mock('clinic');const ctx={id:uuid(5),role:'M',workspaceId:uuid(70),label:'Synthetic clinic'}
 data.contexts=[ctx];await c.restore();await login();await c.select(ctx.id)
 const member={id:uuid(90),revision:'3',workspaceId:ctx.workspaceId,displayName:'Synthetic clinician',status:'active',siteIds:[fixtureSite.id]}
 const inv={id:uuid(91),state:'pending',expiresAt:'2027-01-03T00:00:00Z'}
 data.fail=(p,init,b)=>{
  if(p.endsWith('/sites'))return json({items:[fixtureSite]})
  if(p.endsWith('/memberships'))return json({items:[member]})
  if(p.endsWith('/invitations')){assert.deepEqual(b,{recipient:'fixture-staff',role:'R',siteIds:[fixtureSite.id],actionIds:['workspace.read','schedule.agenda.read']});assert(!records.get(account.id).includes('fixture-staff'));assert.equal(JSON.parse(records.get(account.id)).kind,'inviteMembership');return json(inv)}
  if(p.endsWith('/invitations/'+inv.id+'/revoke')){assert.equal(JSON.parse(records.get(account.id)).kind,'revokeInvitation');return json({id:inv.id})}
  if(p.endsWith('/memberships/'+member.id+'/revoke')){assert.equal(init.headers['If-Match'],'"3"');assert.equal(JSON.parse(records.get(account.id)).kind,'revokeMembership');return json({id:member.id,revision:'4'})}
 }
 const review={kind:'inviteReview',siteId:fixtureSite.id,role:'R',recipient:'fixture-staff',actionId:'schedule.agenda.read'}
 await c.domainRead({kind:'sites'});await c.domainRead({...review,recipient:'real@example.com'});assert(!c.snapshot().domain?.adminReview)
 await c.domainRead({kind:'sites'});await c.domainRead(review);assert(!history.some(x=>x.p.endsWith('/invitations')));await c.domainMutate({kind:'inviteMemberReviewed'})
 assert.equal(c.snapshot().domain.lastInvite.id,inv.id);await c.domainRead({kind:'revokeInviteReview'});await c.domainMutate({kind:'revokeInviteReviewed'});assert(!c.snapshot().domain.lastInvite)
 await c.domainRead({kind:'memberships'});await c.domainRead({kind:'revokeMemberReview',id:member.id,reason:'relationship_ended'});await c.domainMutate({kind:'revokeMemberReviewed'});assert(!c.snapshot().domain.memberships);assert(!records.size)
})
test('B08-05e fixture file workflow uses reviewed intent, exact bytes, separate link and revoke; journal contains no bytes',async()=>{
 const {c,data,history,login,records}=mock('therapist');const ctx={id:uuid(4),role:'T',workspaceId:uuid(70),label:'Synthetic practice'}
 data.contexts=[ctx];await c.restore();await login();await c.select(ctx.id)
 const record={id:fixtureAppt.recordId,revision:'1',displayName:'Synthetic record',state:'active'},assetId=uuid(91),link={id:uuid(92),assetId,state:'accepted'},bytes=new TextEncoder().encode('ARAMA SYNTHETIC FIXTURE')
 const parent={parentKind:'record',parentId:record.id}
 data.fail=(p,init,b)=>{
  if(p.endsWith('/sites'))return json({items:[fixtureSite]})
  if(p.endsWith('/records'))return json({items:[record]})
  if(p.endsWith('/records/'+record.id))return json(record)
  if(p.endsWith('/attachment-links'))return json({items:[]})
  if(p.endsWith('/attachments')){assert.deepEqual(b,{...parent,expectedBytes:bytes.length,mime:'text/plain'});assert.equal(JSON.parse(records.get(account.id)).kind,'comAssetCreate');assert(!records.get(account.id).includes(record.id));return json({assetId,state:'pending',uploadPath:'/v1/attachments/'+assetId+'/content',expiresAt:'2027-01-03T00:00:00Z'})}
  if(p.endsWith('/attachments/'+assetId+'/content')){assert.equal(init.method,'PUT');assert.deepEqual(new Uint8Array(b),bytes);assert(!records.size);return json({id:assetId,revision:'2',state:'accepted'})}
  if(p.endsWith('/attachments/'+assetId+'/links')){assert.deepEqual(b,parent);assert.equal(JSON.parse(records.get(account.id)).kind,'comLinkCreate');return json(link)}
  if(p.endsWith('/attachment-links/'+link.id+'/content'))return new Response(bytes,{status:200,headers:{'content-type':'application/octet-stream'}})
  if(p.endsWith('/attachment-links/'+link.id+'/revoke')){assert.equal(JSON.parse(records.get(account.id)).kind,'comLinkRevoke');return json({ok:true})}
 }
 await c.domainRead({kind:'sites'});await c.domainRead({kind:'site',id:fixtureSite.id});await c.domainRead({kind:'records'});await c.domainRead({kind:'record',id:record.id});await c.domainRead({kind:'attachmentList',...parent})
 await c.domainRead({kind:'assetCreateReview'});assert(!history.some(x=>x.p.endsWith('/attachments')));await c.domainMutate({kind:'assetCreateReviewed'});assert.equal(c.snapshot().domain.attachments.asset.state,'pending')
 records.set(account.id,JSON.stringify({version:1,key:uuid(99),kind:'comAssetCreate',contextId:ctx.id}))
 await c.domainRead({kind:'assetUpload'});assert.equal(history.filter(x=>x.init.method==='PUT'&&x.p.endsWith('/content')).length,0)
 records.delete(account.id)
 await c.domainRead({kind:'assetUpload'});assert.equal(c.snapshot().domain.attachments.asset.state,'accepted')
 await c.domainRead({kind:'assetLinkReview'});await c.domainMutate({kind:'assetLinkReviewed'});assert(c.snapshot().domain.attachments.links.some(x=>x.id===link.id))
 await c.domainRead({kind:'assetDownload',id:link.id});assert.deepEqual(c.snapshot().domain.attachments.view,{id:link.id,format:'text',bytes:bytes.length})
 await c.domainRead({kind:'assetRevokeReview',id:link.id});await c.domainMutate({kind:'assetRevokeReviewed'});assert.deepEqual(c.snapshot().domain.attachments.links,[]);assert(!records.size)
})
test('B08-05f own profile changes specialties only with prior review and opaque recovery',async()=>{
 const {c,data,login,records,history}=mock('therapist');data.contexts=[{id:uuid(4),role:'T',label:'Synthetic practitioner',workspaceId:uuid(70)}]
 let profile=fixtureAppt.practitioner
 data.fail=(p,init,body)=>{
  if(p.endsWith('/me/practitioner-profile'))return json(profile)
  if(p.endsWith('/practitioners/'+profile.id)&&init.method==='PATCH'){
   assert.equal(init.headers['If-Match'],'"1"');assert.deepEqual(body,{profession:profile.profession,specialties:['Synthetic specialization']})
   assert.equal(JSON.parse(records.get(account.id)).kind,'updateProfile');assert(!records.get(account.id).includes(body.specialties[0]))
   profile={...profile,revision:'2',specialties:body.specialties};return json(profile)
  }
 }
 await c.restore();await login();await c.select(uuid(4))
 await c.domainRead({kind:'ownProfile'});await c.domainRead({kind:'profileReview',specialties:['Synthetic specialization']})
 assert.equal(c.snapshot().domain.adminReview.body.profession,profile.profession)
 assert(!history.some(x=>x.init.method==='PATCH'))
 await c.domainMutate({kind:'profileReviewed'});assert.equal(c.snapshot().domain.profile.revision,'2');assert(!records.size)
})
test('B08-05f catalog impact blocks writes, then exact reviewed revision and inactive offering can be updated',async()=>{
 const {c,data,login,records,history}=mock('clinic');data.contexts=[{id:uuid(6),role:'M',label:'Synthetic clinic',workspaceId:uuid(70)}]
 let svc={...fixtureService,revision:'2',active:true},blocked=true
 const newService={...svc,id:uuid(97),revision:'1',name:'Synthetic new'}
 data.fail=(p,init,body)=>{
  if(p.endsWith('/sites'))return json({items:[fixtureSite]})
  if(p.endsWith('/services/admin'))return json({items:[svc]})
  if(p.endsWith('/impact')){assert.equal(body.revision,svc.revision);return json({advisory:true,canApply:!blocked,affectedCount:blocked?1:0,appointmentIds:[],truncated:false,revision:svc.revision,hasPendingRequests:false})}
  if(p.endsWith('/services/'+svc.id)&&init.method==='PATCH'){
   assert.equal(init.headers['If-Match'],'"2"');assert.equal(JSON.parse(records.get(account.id)).kind,'updateService')
   svc={...svc,...body,revision:'3'};return json(svc)
  }
  if(p.endsWith('/services')&&init.method==='POST'){assert.equal(JSON.parse(records.get(account.id)).kind,'createService');assert.equal(body.category,'Synthetic category');return json({...newService,durationsMinutes:body.durationsMinutes})}
 }
 await c.restore();await login();await c.select(uuid(6))
 const read=async(kind,extra={})=>c.domainRead({kind,...extra})
 await read('sites');await read('site',{id:fixtureSite.id});await read('adminServices');await read('adminService',{id:svc.id})
 const update={id:svc.id,name:'Synthetic renamed',durationsMinutes:[45,30],active:false}
 await read('serviceUpdateReview',update);assert.equal(c.snapshot().domain.adminReview.impact.canApply,false)
 await c.domainMutate({kind:'serviceUpdateReviewed'});assert(!history.some(x=>x.init.method==='PATCH'))
 blocked=false
 await read('serviceUpdateReview',update);assert.equal(c.snapshot().domain.adminReview.impact.canApply,true)
 await c.domainMutate({kind:'serviceUpdateReviewed'});assert.equal(svc.active,false);assert(!records.size)
 await read('adminServices');assert.equal(c.snapshot().domain.adminServices[0].active,false)
 await read('serviceCreateReview',{name:newService.name,category:'Synthetic category',modality:'in_person',durationsMinutes:[30,45]})
 await c.domainMutate({kind:'serviceCreateReviewed'});assert(!records.size);assert(c.snapshot().domain.receipt)
})
test('B08-05f series booking validates all offered wall-clock slots and reviewed cancellation scope',async()=>{
 const {c,data,login,history,records}=mock('clinic');const ctx={id:uuid(5),role:'R',label:'Synthetic reception',workspaceId:uuid(70)};data.contexts=[ctx]
 const record={id:fixtureAppt.recordId,revision:'1',displayName:'Synthetic',state:'active'},service={...fixtureService,revision:'1',active:true}
 const provider={id:uuid(96),revision:'1',siteId:fixtureSite.id,serviceId:service.id,membershipId:uuid(95),practitionerId:fixtureAppt.practitioner.id,startsAt:'2026-01-01T00:00:00Z'}
 const appointments=[{...fixtureAppt,seriesId:uuid(97),seriesRevision:'1'},{...fixtureAppt,id:uuid(98),localDate:'2027-01-10',startsAt:'2027-01-10T09:00:00+03:30',endsAt:'2027-01-10T09:45:00+03:30',seriesId:uuid(97),seriesRevision:'1'}]
 let includeSecond=false
 data.fail=(p,init,body)=>{
  if(p.endsWith('/sites'))return json({items:[fixtureSite]})
  if(p.endsWith('/records'))return json({items:[record]})
  if(p.endsWith('/records/'+record.id))return json(record)
  if(p.endsWith('/services'))return json({items:[service]})
  if(p.endsWith('/providers'))return json({items:[provider]})
  if(p.endsWith('/practitioners/'+provider.practitionerId))return json(fixtureAppt.practitioner)
  if(p.endsWith('/availability/preview'))return json({advisory:true,windows:appointments.slice(0,includeSecond?2:1).map(({startsAt,endsAt})=>({startsAt,endsAt}))})
  if(p.endsWith('/appointments')&&init.method==='POST'){assert.deepEqual(body.recurrence,{kind:'weekly',count:2});assert.equal(JSON.parse(records.get(account.id)).kind,'schBook');return json({items:appointments})}
  if(p.endsWith('/agenda'))return json({items:appointments})
  if(p.endsWith('/appointments/'+appointments[0].id+'/cancel')){assert.deepEqual(body,{scope:'later',seriesRevision:'1',reason:'other'});assert.equal(JSON.parse(records.get(account.id)).kind,'schCancel');return json({items:appointments.map(a=>({...a,state:'canceled',revision:'8',seriesRevision:'2'}))})}
 }
 await c.restore();await login();await c.select(ctx.id)
 const range={from:'2027-01-03',to:'2027-01-10'}
 const read=(kind,extra={})=>c.domainRead({kind,...extra})
 const load=async()=>{await read('bookingStart');await read('bookingSite',{id:fixtureSite.id});await read('bookingRecord',{id:record.id});await read('bookingService',{id:service.id});await read('bookingPreview',{practitionerId:provider.practitionerId,duration:45,range})}
 const review={startsAt:appointments[0].startsAt,recurrence:{kind:'weekly',count:2}}
 await load();await read('bookingReview',review);assert(!c.snapshot().domain?.booking?.series)
 includeSecond=true;await load();await read('bookingReview',review)
 assert.equal(c.snapshot().domain.booking.series.slots.length,2);assert(!history.some(x=>x.p.endsWith('/appointments')&&x.init.method==='POST'))
 await c.domainMutate({kind:'bookReviewed'});assert.equal(c.snapshot().domain.booking.results.length,2)
 await read('agenda',{range});await read('seriesCancelReview',{id:appointments[0].id,scope:'later',reason:'other'})
 assert(!history.some(x=>x.p.endsWith('/cancel')));await c.domainMutate({kind:'seriesCancelReviewed'});assert(!records.size);assert(!c.snapshot().domain.agenda)
})
test('B08-05f note sharing selects exact live options, never sends private note body, patient only receives shared projection',async()=>{
 const {c,data,login,history,records}=mock('therapist');const ctx={id:uuid(4),role:'T',label:'Synthetic clinician',workspaceId:uuid(70)};data.contexts=[ctx]
 const record={id:fixtureAppt.recordId,displayName:'Synthetic',state:'active',revision:'1'},cc={id:uuid(91),revision:'1',recordId:record.id,category:'Synthetic',state:'active'}
 const note={kind:'clinical',id:uuid(92),revision:'2',revisionId:uuid(93),version:2,authorLabel:'Synthetic',recordedAt:'2027-01-03T00:00:00Z',body:'Synthetic full private note'}
 const recipient={id:uuid(94),kind:'caregiver',label:'Synthetic caregiver'},share={id:uuid(95),recipientId:recipient.id,version:2,sharedExcerpt:'Synthetic selected excerpt'}
 let issued=[]
 data.fail=(p,init,body)=>{
  if(p.endsWith('/sites'))return json({items:[fixtureSite]})
  if(p.endsWith('/records'))return json({items:[record]})
  if(p.endsWith('/records/'+record.id))return json(record)
  if(p.endsWith('/cases'))return json({items:[cc]})
  if(p.endsWith('/cases/'+cc.id))return json({kind:'clinical',case:cc})
  if(p.endsWith('/notes'))return json({items:[note]})
  if(p.endsWith('/share-options'))return json({noteId:note.id,version:note.version,revision:note.revision,recipients:[recipient],shares:issued})
  if(p.endsWith('/shares')&&init.method==='POST'){assert.deepEqual(body,{version:2,patientGrantId:recipient.id,sharedExcerpt:share.sharedExcerpt});assert.equal(JSON.parse(records.get(account.id)).kind,'careShareCreate');assert(!records.get(account.id).includes(share.sharedExcerpt));issued=[share];return json({ok:true,shareId:share.id})}
  if(p.endsWith('/shares/'+share.id+'/revoke')){assert.equal(JSON.parse(records.get(account.id)).kind,'careShareRevoke');issued=[];return json({ok:true,shareId:share.id})}
 }
 await c.restore();await login();await c.select(ctx.id)
 const read=(kind,extra={})=>c.domainRead({kind,...extra})
 const load=async()=>{await read('sites');await read('site',{id:fixtureSite.id});await read('records');await read('record',{id:record.id});await read('cases');await read('case',{id:cc.id});await read('notes');await read('noteShareOptions',{id:note.id})}
 await load();await read('noteShareReview',{recipientId:uuid(99),excerpt:share.sharedExcerpt});assert(!c.snapshot().domain?.adminReview)
 await load();await read('noteShareReview',{recipientId:recipient.id,excerpt:share.sharedExcerpt});assert(!history.some(x=>x.p.endsWith('/shares')&&x.init.method==='POST'))
 await c.domainMutate({kind:'noteShareReviewed'});assert.equal(issued.length,1)
 await read('notes');await read('noteShareOptions',{id:note.id});await read('shareRevokeReview',{id:share.id,reason:'Synthetic withdrawal'});await c.domainMutate({kind:'shareRevokeReviewed'});assert.equal(issued.length,0)
 const patient=mock('patient');patient.data.contexts=[{id:uuid(2),role:'P',label:'Synthetic patient',workspaceId:uuid(70),recordId:record.id}]
 await patient.c.restore();await patient.login();await patient.c.select(uuid(2))
 const shared={kind:'shared',shareId:share.id,version:2,authorLabel:'Synthetic clinician',recordedAt:note.recordedAt,sharedExcerpt:share.sharedExcerpt}
 patient.data.fail=(p)=>p.endsWith('/me/shared-note-cases')?json({items:[{id:cc.id}]}):p.endsWith('/notes')?json({items:[shared]}):undefined
 await patient.c.domainRead({kind:'sharedNoteCases'});await patient.c.domainRead({kind:'sharedNotes',id:cc.id});assert.deepEqual(patient.c.snapshot().domain.notes,[shared])
 patient.data.fail=(p)=>p.endsWith('/notes')?json({items:[note]}):undefined
 await patient.c.domainRead({kind:'sharedNotes',id:cc.id});assert(!patient.c.snapshot().domain?.notes)
})
test('B08-05f patient can read published prescription fixture links but cannot create or access arbitrary parent',async()=>{
 const {c,data,login,history}=mock('patient');const ctx={id:uuid(2),role:'P',label:'Synthetic patient',recordId:fixtureAppt.recordId,workspaceId:uuid(70)};data.contexts=[ctx]
 const exercise={id:uuid(91),versionId:uuid(92),title:'Synthetic',instructions:'Synthetic',category:'OT',defaultDose:{repetitions:3}}
 const item={itemId:uuid(93),exercise,weekdays:[1],dose:{repetitions:3}}
 const plan={id:uuid(94),title:'Synthetic plan',effectiveFrom:'2027-01-03',effectiveTo:'2027-01-10',timezone:'Asia/Tehran',planRevision:'1',revisionId:uuid(95),items:[item]}
 data.fail=(p)=>p.endsWith('/plans')?json({items:[plan]}):p.endsWith('/published')?json(plan):p.endsWith('/attachment-links')?json({items:[]}):undefined
 await c.restore();await login();await c.select(ctx.id);await c.domainRead({kind:'plans'});await c.domainRead({kind:'plan',id:plan.id})
 await c.domainRead({kind:'attachmentList',parentKind:'prescription_item',parentId:item.itemId});assert.equal(c.snapshot().domain.attachments.parent.parentId,item.itemId)
 await c.domainRead({kind:'assetCreateReview'});assert(!c.snapshot().domain?.adminReview);assert(!history.some(x=>x.p.endsWith('/attachments')&&x.init.method==='POST'))
 await c.domainRead({kind:'plans'});await c.domainRead({kind:'plan',id:plan.id})
 const n=history.filter(x=>x.p.endsWith('/attachment-links')).length
 await c.domainRead({kind:'attachmentList',parentKind:'prescription_item',parentId:uuid(99)});assert.equal(history.filter(x=>x.p.endsWith('/attachment-links')).length,n)
})
test('B08-05g provider assignment uses only candidates from current service, reviewed exact payload and opaque journal',async()=>{
 const {c,data,login,history,records}=mock('clinic');const ctx={id:uuid(6),role:'M',label:'Synthetic manager',workspaceId:uuid(70)};data.contexts=[ctx]
 const svc={...fixtureService,active:true,revision:'1'},candidate={id:uuid(92),practitionerId:fixtureAppt.practitioner.id,label:'Synthetic practitioner'}
 data.fail=(p,init,b)=>{
  if(p.endsWith('/sites'))return json({items:[fixtureSite]})
  if(p.endsWith('/services/admin'))return json({items:[svc]})
  if(p.endsWith('/provider-candidates'))return json({items:[candidate]})
  if(p.endsWith('/providers')&&init.method==='POST'){
   assert.equal(b.membershipId,candidate.id);assert.equal(b.practitionerId,candidate.practitionerId);assert.equal(b.siteId,fixtureSite.id)
   assert.equal(JSON.parse(records.get(account.id)).kind,'assignProvider');assert(!records.get(account.id).includes(b.membershipId))
   return json({id:uuid(93),revision:'1',serviceId:svc.id,...b})
  }
 }
 await c.restore();await login();await c.select(ctx.id)
 const read=(kind,extra={})=>c.domainRead({kind,...extra})
 const load=async()=>{await read('sites');await read('site',{id:fixtureSite.id});await read('adminServices');await read('adminService',{id:svc.id});await read('providerCandidates')}
 await load();await read('providerAssignReview',{id:uuid(99)});assert(!c.snapshot().domain?.adminReview)
 await load();await read('providerAssignReview',{id:candidate.id});assert.equal(c.snapshot().domain.adminReview.label,candidate.label)
 assert(!history.some(x=>x.p.endsWith('/providers')&&x.init.method==='POST'))
 await c.domainMutate({kind:'providerAssignReviewed'});assert(c.snapshot().domain.receipt.includes('انتساب'));assert(!records.size);assert(!c.snapshot().domain.providerCandidates)
})
test('B08-05g reviewed reschedule blocks conflicts, submits complete exact set and validates actual results',async()=>{
 const {c,data,login,history,records}=mock('clinic');const ctx={id:uuid(5),role:'R',label:'Synthetic reception',workspaceId:uuid(70)};data.contexts=[ctx]
 const a={...fixtureAppt,seriesId:uuid(91),seriesRevision:'2'},b={...a,id:uuid(92),startsAt:'2027-01-10T09:00:00+03:30',endsAt:'2027-01-10T09:45:00+03:30',localDate:'2027-01-10'}
 const appointmentList=[a,b],items=appointmentList.map(x=>({id:x.id,revision:x.revision,startsAt:x.startsAt,endsAt:x.endsAt,proposedStartsAt:new Date(Date.parse(x.startsAt)+3600000).toISOString(),proposedEndsAt:new Date(Date.parse(x.endsAt)+3600000).toISOString()}))
 const window={startsAt:items[0].proposedStartsAt,endsAt:items[0].proposedEndsAt};let eligible=false
 data.fail=(p,init,body)=>{
  if(p.endsWith('/agenda'))return json({items:appointmentList})
  if(p.endsWith('/availability/preview'))return json({advisory:true,windows:[window]})
  if(p.endsWith('/series-reschedule-impact')){assert.equal(body.seriesRevision,'2');assert.equal(body.revision,a.revision);return json({advisory:true,canApply:eligible,targetId:a.id,seriesId:a.seriesId,revision:a.revision,seriesRevision:'2',scope:body.scope,items})}
  if(p.endsWith('/reschedule')){assert.deepEqual(body.reviewedIds,[a.id,b.id]);assert.equal(JSON.parse(records.get(account.id)).kind,'schReschedule');return json({items:appointmentList.map((x,j)=>({...x,revision:'8',seriesRevision:'3',startsAt:items[j].proposedStartsAt,endsAt:items[j].proposedEndsAt}))})}
 }
 await c.restore();await login();await c.select(ctx.id);const range={from:'2027-01-03',to:'2027-01-10'}
 const load=async()=>{await c.domainRead({kind:'agenda',range});await c.domainRead({kind:'preview',purpose:'reschedule',targetId:a.id,duration:45,range});await c.domainRead({kind:'seriesRescheduleReview',startsAt:window.startsAt,scope:'all'})}
 await load();assert.equal(c.snapshot().domain.adminReview.impact.canApply,false);await c.domainMutate({kind:'seriesRescheduleReviewed'});assert(!history.some(x=>x.p.endsWith('/reschedule')))
 eligible=true;await load();assert.equal(c.snapshot().domain.adminReview.impact.items.length,2)
 await c.domainMutate({kind:'seriesRescheduleReviewed'});assert(c.snapshot().domain.receipt.includes('2'));assert(!records.size);assert(!c.snapshot().domain.agenda)
})
test('B08-05g new conversation message attaches accepted fixture atomically with no separate link, masked links permitted',async()=>{
 const {c,data,login,history,records}=mock('patient');const ctx={id:uuid(2),role:'P',label:'Synthetic patient',workspaceId:uuid(70),recordId:fixtureAppt.recordId};data.contexts=[ctx]
 const cc={id:uuid(91)},cv={id:uuid(92),revision:'1',state:'active',title:'Synthetic conversation'},assetId=uuid(93),bytes=new TextEncoder().encode('ARAMA SYNTHETIC FIXTURE')
 data.fail=(p,init,body)=>{
  if(p.endsWith('/conversation-cases'))return json({items:[cc]})
  if(p.endsWith('/conversations'))return json({items:[cv]})
  if(p.endsWith('/messages')&&init.method==='GET')return json({items:[]})
  if(p.endsWith('/attachments')){assert.deepEqual(body,{parentKind:'conversation',parentId:cv.id,expectedBytes:bytes.length,mime:'text/plain'});return json({assetId,state:'pending',uploadPath:'/v1/attachments/'+assetId+'/content',expiresAt:'2027-01-03T00:00:00Z'})}
  if(p.endsWith('/attachments/'+assetId+'/content')){assert.deepEqual(new Uint8Array(body),bytes);return json({id:assetId,revision:'2',state:'accepted'})}
  if(p.endsWith('/messages')&&init.method==='POST'){assert.deepEqual(body,{assetIds:[assetId],body:'Synthetic attached message'});assert.equal(JSON.parse(records.get(account.id)).kind,'comMessageSend');assert(!records.get(account.id).includes(assetId));assert(!records.get(account.id).includes(body.body));return json({id:uuid(94),kind:'media',mine:true,senderLabel:'Synthetic',sentAt:'2027-01-03T00:00:00Z',body:body.body})}
 }
 await c.restore();await login();await c.select(ctx.id)
 const read=(kind,extra={})=>c.domainRead({kind,...extra})
 await read('talkCases');await read('talkCase',{id:cc.id});await read('conversation',{id:cv.id});await read('assetMessageStart');await read('assetCreateReview');await c.domainMutate({kind:'assetCreateReviewed'})
 await read('assetUpload');assert.equal(c.snapshot().domain.attachments.asset.state,'accepted')
 await read('assetLinkReview');assert(!c.snapshot().domain?.adminReview);assert(!history.some(x=>x.p.endsWith('/links')))
 // A failed scope review clears transient data. Restart from server projection.
 await read('talkCases');await read('talkCase',{id:cc.id});await read('conversation',{id:cv.id});await read('assetMessageStart');await read('assetCreateReview');await c.domainMutate({kind:'assetCreateReviewed'});await read('assetUpload')
 await read('assetMessageReview',{body:'Synthetic attached message'});assert.equal(c.snapshot().domain.adminReview.kind,'messageAsset')
 assert(!history.some(x=>x.p.endsWith('/messages')&&x.init.method==='POST'))
 await c.domainMutate({kind:'messageAssetReviewed'});assert(c.snapshot().domain.receipt.includes('هم‌زمان'));assert(!records.size);assert(!c.snapshot().domain.attachments);assert(!history.some(x=>x.p.endsWith('/links')))
})

test('B08-06a1 patient invitation uses selected active record, explicit scope, review and opaque recovery',async()=>{
 const {c,data,login,history,records}=mock('clinic');const ctx={id:uuid(6),role:'M',label:'Synthetic manager',workspaceId:uuid(70)};data.contexts=[ctx]
 const record={id:fixtureAppt.recordId,revision:'1',displayName:'Synthetic',state:'active'},inv={id:uuid(201),state:'pending',expiresAt:'2027-01-03T00:00:00Z'}
 const actions=['patient.identity.read','schedule.agenda.read','schedule.availability.preview','booking_request.create','booking_request.read','booking_request.withdraw']
 let sent=false
 const invitePath='/records/'+record.id+'/access-invitations'
 data.fail=(p,init,body)=>{
  if(p.endsWith('/sites'))return json({items:[fixtureSite]})
  if(p.endsWith('/records'))return json({items:[record]})
  if(p.endsWith('/records/'+record.id))return json(record)
  if(p.endsWith(invitePath)&&init.method==='GET')return json({items:sent?[{...inv,kind:'caregiver',actionIds:actions,canRevoke:true}]:[]})
  if(p.endsWith(invitePath)&&init.method==='POST'){
   assert.deepEqual(body,{recipient:'fixture-invited',kind:'caregiver',actionIds:actions})
   const marker=JSON.parse(records.get(account.id));assert.equal(marker.kind,'invitePatient');assert(!records.get(account.id).includes(record.id));assert(!records.get(account.id).includes(body.recipient))
   sent=true;return json(inv)
  }
  if(p.endsWith('/invitations/'+inv.id+'/revoke')){assert.equal(JSON.parse(records.get(account.id)).kind,'revokeInvitation');assert.deepEqual(body,{reason:'issuer_cancelled'});sent=false;return json({id:inv.id})}
 }
 await c.restore();await login();await c.select(ctx.id)
 const read=(kind,extra={})=>c.domainRead({kind,...extra})
 await read('sites');await read('site',{id:fixtureSite.id});await read('records');await read('record',{id:record.id})
 await read('recordAccessInvitations')
 await read('patientAccessInviteReview',{recipient:'+49123456',accessKind:'caregiver',scope:'booking'});assert(!c.snapshot().domain?.adminReview)
 await read('sites');await read('site',{id:fixtureSite.id});await read('records');await read('record',{id:record.id});await read('recordAccessInvitations')
 await read('patientAccessInviteReview',{recipient:'fixture-invited',accessKind:'caregiver',scope:'booking'})
 assert.deepEqual(c.snapshot().domain.adminReview.body.actionIds,actions)
 assert(!history.some(x=>x.p.endsWith(invitePath)&&x.init.method==='POST'))
 await c.domainMutate({kind:'patientAccessInviteReviewed'});assert(sent);assert(!records.size);assert(!c.snapshot().domain.recordInvitations)
 await read('recordAccessInvitations');await read('patientAccessRevokeInviteReview',{id:inv.id});await c.domainMutate({kind:'patientAccessRevokeInviteReviewed'});assert(!sent);assert(!records.size)
})

test('B08-06a1 independent review has no writes without evidence, exact grant scope and revision-bound revocation',async()=>{
 const {c,data,login,history,records}=mock('clinic');const ctx={id:uuid(6),role:'M',label:'Synthetic reviewer',workspaceId:uuid(70)};data.contexts=[ctx]
 const actions=['patient.identity.read','schedule.agenda.read'],evidence={id:uuid(302),decision:'approve',expiresAt:'2027-01-03T00:00:00Z'},grant={id:uuid(303),revision:'1',state:'active',canRevoke:true}
 let item={id:uuid(301),recordId:fixtureAppt.recordId,invitationId:uuid(304),kind:'caregiver',state:'pending',createdAt:'2026-12-30T00:00:00Z',actionIds:actions,canGrant:false}
 data.fail=(p,init,body)=>{
  if(p.endsWith('/identity-reviews')&&init.method==='GET')return json({items:[item]})
  if(p.endsWith('/identity-reviews/'+item.id+'/decide')){
   assert.deepEqual(body,{decision:'approve',evidenceRef:evidence.id,reason:'fixture decision'});assert.equal(JSON.parse(records.get(account.id)).kind,'decideReview');assert(!records.get(account.id).includes(evidence.id))
   item={...item,state:'approved',evidence:undefined,canGrant:true};return json({id:item.id})
  }
  if(p.endsWith('/records/'+item.recordId+'/access-grants')){
   assert.deepEqual(body,{invitationId:item.invitationId,reviewId:item.id,actionIds:actions});assert.equal(JSON.parse(records.get(account.id)).kind,'verifyGrant')
   item={...item,grant,canGrant:false};return json({id:grant.id,revision:grant.revision})
  }
  if(p.endsWith('/access-grants/'+grant.id+'/revoke')){
   assert.equal(init.headers['If-Match'],'"1"');assert.equal(JSON.parse(records.get(account.id)).kind,'reviewerRevokeGrant')
   item={...item,grant:{...grant,state:'revoked',canRevoke:false,revision:'2'}};return json({id:grant.id,revision:'2'})
  }
 }
 await c.restore();await login();await c.select(ctx.id)
 const read=(kind,extra={})=>c.domainRead({kind,...extra})
 await read('accessReviewQueue');await read('identityDecisionReview',{id:item.id,reason:'fixture decision'})
 assert(!c.snapshot().domain?.adminReview)
 await c.domainMutate({kind:'identityDecisionReviewed'});assert(!history.some(x=>x.p.endsWith('/decide')))
 item={...item,evidence};await read('accessReviewQueue');await read('identityDecisionReview',{id:item.id,reason:'fixture decision'});await c.domainMutate({kind:'identityDecisionReviewed'})
 assert.equal(item.state,'approved');assert(!records.size)
 await read('accessReviewQueue');await read('identityGrantReview',{id:item.id,reason:''});await c.domainMutate({kind:'identityGrantReviewed'});assert.equal(item.grant.id,grant.id)
 await read('accessReviewQueue');await read('identityRevokeGrantReview',{id:item.id,reason:'fixture withdrawal'});await c.domainMutate({kind:'identityRevokeGrantReviewed'});assert.equal(item.grant.state,'revoked');assert(!records.size)
 await read('accessReviewQueue');await read('identityRevokeGrantReview',{id:item.id,reason:'fixture repeat'});assert(!c.snapshot().domain?.adminReview)
})

test('record lifecycle reviews are exact, separate from commit, journal opaque, archived list and restore',async()=>{
 const {c,data,records,history,login}=mock('therapist');const ctx={...contexts.find(x=>x.role==='T'),workspaceId:uuid(70)};data.contexts=[ctx]
 let record={id:fixtureAppt.recordId,revision:'1',displayName:'Synthetic lifecycle',state:'active'}
 let stale=false,mutations=0
 data.fail=(p,init,body)=>{
  if(p.endsWith('/sites'))return json({items:[fixtureSite]})
  if(p.endsWith('/records'))return json({items:[record]})
  if(p.endsWith('/records/'+record.id))return json(record)
  if(p.endsWith('/records/'+record.id+'/lifecycle')){
   const target=record.state==='active'?'archived':'active'
   if(init.method==='GET')return json({id:record.id,revision:stale?'99':record.revision,state:record.state,targetState:target,openAppointments:2,pendingRequests:1,openPlans:1,unsettledCharges:1,reviewToken:'a'.repeat(64)})
   assert.deepEqual(body,{targetState:target,reviewToken:'a'.repeat(64),acknowledged:true,reason:'administrative'})
   assert.equal(init.headers['If-Match'],'"'+record.revision+'"')
   const marker=records.get(account.id);assert.equal(JSON.parse(marker).kind,'recordLifecycleChange');assert(!marker.includes(record.id));assert(!marker.includes(body.reviewToken))
   mutations++;record={...record,state:target,revision:String(+record.revision+1)};return json(record)
  }
 }
 await c.restore();await login();await c.select(ctx.id)
 const read=(kind,extra={})=>c.domainRead({kind,...extra})
 const load=async(archived=false)=>{await read('sites');await read('site',{id:fixtureSite.id});await read('records',{archived});await read('record',{id:record.id})}
 await load();await c.domainMutate({kind:'recordLifecycleReviewed'});assert.equal(mutations,0)
 await load();stale=true;await read('recordLifecycleReview',{reason:'administrative'});assert(!c.snapshot().domain?.adminReview)
 stale=false;await load();await read('recordLifecycleReview',{reason:'administrative'})
 assert.equal(c.snapshot().domain.adminReview.impact.openAppointments,2);assert.equal(mutations,0)
 await c.domainMutate({kind:'recordLifecycleReviewed'});assert.equal(mutations,1);assert.equal(c.snapshot().domain.record.state,'archived');assert(!c.snapshot().domain.adminReview);assert(!records.size)
 await read('records',{archived:true});await read('record',{id:record.id});await read('recordLifecycleReview',{reason:'administrative'})
 await c.domainMutate({kind:'recordLifecycleReviewed'});assert.equal(mutations,2);assert.equal(c.snapshot().domain.record.state,'active');assert(!records.size)
})

test('administrative record demographics allow date or age snapshot and only fixture contact, with partial revision update',async()=>{
 const {c,data,login,records}=mock('therapist');const ctx={...contexts.find(x=>x.role==='T'),workspaceId:uuid(70)};data.contexts=[ctx]
 let record, writes=0
 data.fail=(p,init,body)=>{
   if(p.endsWith('/sites'))return json({items:[fixtureSite]})
   if(p.endsWith('/records')&&init.method==='POST'){
     assert.deepEqual(body,{displayName:'Synthetic age',reportedAgeMonths:42,ageAsOf:'2026-12-31',contact:'fixture-contact-demo'})
     assert(!records.get(account.id).includes(body.contact));writes++
     record={id:fixtureAppt.recordId,revision:'1',state:'active',...body};return json(record)
   }
   if(p.endsWith('/records')&&init.method==='GET')return json({items:record?[record]:[]})
   if(record&&p.endsWith('/records/'+record.id)&&init.method==='PATCH'){
     assert.deepEqual(body,{birthDate:'2023-01-01'});assert.equal(init.headers['If-Match'],'"1"');writes++
     record={id:record.id,revision:'2',state:'active',displayName:record.displayName,birthDate:body.birthDate};return json(record)
   }
 }
 await c.restore();await login();await c.select(ctx.id)
 const readSite=async()=>{await c.domainRead({kind:'sites'});await c.domainRead({kind:'site',id:fixtureSite.id})}
 await readSite();await c.domainMutate({kind:'createRecord',name:'Synthetic',birthDate:'2023-01-01',ageMonths:42,ageAsOf:'2026-12-31'});assert.equal(writes,0)
 await readSite();await c.domainMutate({kind:'createRecord',name:'Synthetic',ageMonths:42,ageAsOf:'2026-12-31',contact:'invalid-contact'});assert.equal(writes,0)
 await readSite();await c.domainMutate({kind:'createRecord',name:'Synthetic age',ageMonths:42,ageAsOf:'2026-12-31',contact:'fixture-contact-demo'});assert.equal(writes,1)
 await c.domainMutate({kind:'updateRecord',birthDate:'2023-01-01'});assert.equal(writes,2);assert.equal(c.snapshot().domain.record.birthDate,'2023-01-01');assert(!records.size)
})
test('B08-06a3 operator alone selects O, reviews exact evidence and persists only an opaque recovery key',async()=>{
 const {c,data,history,records}=mock('operator','web')
 await c.restore();assert.deepEqual(c.snapshot().contexts.map(x=>x.role),['O'])
 await c.select(contexts[6].id)
 const pending={id:uuid(173),kind:'clinic',name:'Synthetic clinic applicant',state:'pending'}
 const evidence={id:uuid(174),decision:'approve',expiresAt:'2027-01-03T00:00:00Z'}
 let proof=false
 data.fail=(p,init,body)=>{
  if(p.endsWith('/onboarding/requests')&&init.method==='GET')return json({items:[proof?{...pending,evidence}:pending]})
  if(p.endsWith('/decide')){assert.deepEqual(body,{decision:'approve',evidenceRef:evidence.id,reason:'Synthetic approval'});assert(!records.get(account.id).includes(evidence.id));return json({id:pending.id,kind:pending.kind,state:'approved',resultId:uuid(175)})}
 }
 await c.domainRead({kind:'onboardingQueue'})
 await c.domainRead({kind:'onboardingDecisionReview',id:pending.id,reason:'Synthetic approval'})
 await c.domainMutate({kind:'onboardingDecisionReviewed'})
 assert(!history.some(x=>x.p.endsWith('/decide')))
 proof=true;await c.domainRead({kind:'onboardingQueue'})
 await c.domainRead({kind:'onboardingDecisionReview',id:pending.id,reason:'Synthetic approval'})
 assert.equal(c.snapshot().domain.adminReview.kind,'onboardingDecision')
 await c.domainMutate({kind:'onboardingDecisionReviewed'})
 assert.equal(history.filter(x=>x.p.endsWith('/decide')).length,1);assert(!records.size)
})
test('B08-06a3 applicant reads only matching own requests; archived patient cannot issue new commands',async()=>{
 const applicant=mock('therapist')
 applicant.data.contexts=[];await applicant.c.restore();await applicant.login()
 applicant.data.fail=p=>p.endsWith('/me/onboarding/requests')?json({items:[{id:uuid(175),kind:'clinic',name:'Synthetic clinic',state:'pending'},{id:uuid(176),kind:'therapist',name:'Synthetic OT',state:'pending'}]}):undefined
 await applicant.c.listOnboarding();assert.deepEqual(applicant.c.snapshot().myOnboarding.map(x=>x.id),[uuid(176)])
 await applicant.c.logout();assert(!applicant.c.snapshot().myOnboarding)
 const {c,data,history,login}=mock('patient')
 const ctx={id:uuid(2),role:'P',label:'Synthetic patient',workspaceId:uuid(177),recordId:uuid(178),recordState:'archived'}
 data.contexts=[ctx];await c.restore();await login();await c.select(ctx.id)
 data.fail=p=>p.endsWith('/archived-history')?json({record:{id:ctx.recordId,revision:'1',displayName:'Synthetic patient',state:'archived'},readOnly:true,unsettledCharges:1}):undefined
 await c.domainRead({kind:'archivedHistory'});assert.equal(c.snapshot().domain?.archiveHistory?.unsettledCharges,1,JSON.stringify(c.snapshot()))
 const n=history.length;await c.domainMutate({kind:'onboardingDecisionReviewed'});assert(!history.slice(n).some(x=>x.p.endsWith('/decide')))
 data.contexts=[{...ctx,recordState:undefined}];await c.revalidate();assert(!c.snapshot().selected);assert(!c.snapshot().domain)
})

test('B08-06a4 archived prior request requires exact reviewed revision and opaque journal; no new work',async()=>{
 const {c,data,history,login,records}=mock('patient')
 const ctx={id:uuid(2),role:'P',label:'Synthetic patient',workspaceId:uuid(180),recordId:uuid(181),recordState:'archived'}
 const item={id:uuid(182),kind:'new',state:'pending',createdAt:'2026-12-30T00:00:00Z',revision:'2',canWithdraw:true}
 const request={id:item.id,kind:item.kind,state:'pending',recordState:'archived',recordId:ctx.recordId,siteId:uuid(183),desiredWindows:[],reason:'patient_request',expiresAt:'2027-01-03T00:00:00Z',isDue:false,revision:item.revision}
 data.contexts=[ctx];await c.restore();await login();await c.select(ctx.id)
 data.fail=(p,init,body)=>{
  if(p.endsWith('/archived-history'))return json({record:{id:ctx.recordId,revision:'1',displayName:'Synthetic patient',state:'archived'},readOnly:true,requests:{total:22,items:[item],nextCursor:item.id}})
  if(p.endsWith('/booking-requests/'+item.id))return json(request)
  if(p.endsWith('/withdraw')){assert.deepEqual(body,{});assert.equal(init.headers['If-Match'],'"2"');assert.equal(JSON.parse(records.get(account.id)).kind,'schRequestWithdraw');assert(!records.get(account.id).includes(item.id));return json({...request,state:'withdrawn',revision:'3'})}
 }
 await c.domainRead({kind:'archivedHistory'})
 await c.domainMutate({kind:'newRequest',optionId:uuid(184),window:{startsAt:'2027-01-02T00:00:00Z',endsAt:'2027-01-02T01:00:00Z'}});assert(!history.some(x=>x.init.method==='POST'&&x.p.endsWith('/booking-requests')))
 await c.domainRead({kind:'archivedHistory'})
 await c.domainRead({kind:'archivedWithdrawReview',id:item.id});assert.equal(c.snapshot().domain.adminReview.kind,'archivedWithdrawal')
 await c.domainMutate({kind:'archivedWithdrawalReviewed'});assert.equal(history.filter(x=>x.p.endsWith('/withdraw')).length,1);assert(!records.size)
 assert(!c.snapshot().domain.archiveHistory)
})
test('B08-06a4 self display name, exact revision and recovery without payload in journal',async()=>{
 const {c,data,history,login,records}=mock('therapist')
 await c.restore();await login()
 data.fail=(p,init,body)=>{
  if(p.endsWith('/me')&&init.method==='PATCH'){assert.equal(init.headers['If-Match'],'"1"');assert.deepEqual(body,{displayName:'Synthetic renamed account'});assert.equal(JSON.parse(records.get(account.id)).kind,'updateMe');assert(!records.get(account.id).includes('Synthetic renamed account'));data.account={...account,displayName:body.displayName,revision:'2'};return json(data.account)}
 }
 await c.updateAccount('Synthetic renamed account','1')
 assert.equal(c.snapshot().account.displayName,'Synthetic renamed account');assert(!records.size)
 await c.updateAccount('Wrong revision','1')
 assert.equal(history.filter(x=>x.init.method==='PATCH').length,1)
})
test('B08-06a4 workspace and site changes use reviewed server-selected target, name only, journal',async()=>{
 const {c,data,history,login,records}=mock('clinic')
 const ctx={id:uuid(186),role:'M',label:'Synthetic clinic',workspaceId:uuid(187)}
 const w={id:ctx.workspaceId,name:'Synthetic clinic',kind:'clinic',revision:'1'},site={id:uuid(188),name:'Synthetic branch',timezone:'Asia/Tehran',locationType:'physical',revision:'1'}
 data.contexts=[ctx];await c.restore();await login();await c.select(ctx.id)
 data.fail=(p,init,body)=>{
  if(p.endsWith('/workspaces/'+w.id))return json(w)
  if(p.endsWith('/sites')&&init.method==='GET')return json({items:[site]})
  if(p.endsWith('/sites/'+site.id)&&init.method==='PATCH'){assert.equal(init.headers['If-Match'],'"1"');assert.deepEqual(body,{name:'Synthetic renamed branch'});assert.equal(JSON.parse(records.get(account.id)).kind,'updateSite');assert(!records.get(account.id).includes(site.id));return json({...site,name:body.name,revision:'2'})}
 }
 await c.domainRead({kind:'workspaceSettings'})
 await c.domainRead({kind:'siteRenameReview',id:uuid(189),name:'Other'});assert(!c.snapshot().domain?.adminReview)
 await c.domainRead({kind:'workspaceSettings'});await c.domainRead({kind:'siteRenameReview',id:site.id,name:'Synthetic renamed branch'})
 assert.equal(c.snapshot().domain.adminReview.kind,'siteRename')
 await c.domainMutate({kind:'siteRenameReviewed'});assert.equal(history.filter(x=>x.init.method==='PATCH').length,1);assert(!records.size)
})
test('B08-06a4 goal assessment review locks target/revision and keeps clinical observations out of journal',async()=>{
 const {c,data,history,login,records}=mock('therapist')
 const ctx={id:uuid(4),role:'T',label:'Synthetic practice',workspaceId:uuid(70)}
 data.contexts=[ctx];await c.restore();await login();await c.select(ctx.id)
 const record={id:fixtureAppt.recordId,revision:'1',displayName:'Synthetic person',state:'active'},cc={id:uuid(91),revision:'1',recordId:record.id,category:'Synthetic',state:'active'}
 const goal={id:uuid(192),title:'Synthetic goal',target:'Synthetic target',state:'active',revision:'2'}
 data.fail=(p,init,body)=>{
  if(p.endsWith('/sites'))return json({items:[fixtureSite]})
  if(p.endsWith('/records'))return json({items:[record]})
  if(p.endsWith('/records/'+record.id))return json(record)
  if(p.endsWith('/cases'))return json({items:[cc]})
  if(p.endsWith('/cases/'+cc.id))return json({kind:'clinical',case:cc})
  if(p.endsWith('/goals'))return json({items:[goal]})
  if(p.endsWith('/assessments')){assert.equal(init.headers['If-Match'],'"2"');assert.equal(body.stage,'baseline');assert.equal(body.observation,'Synthetic observation');assert(Number.isFinite(Date.parse(body.assessedAt)));assert.equal(JSON.parse(records.get(account.id)).kind,'careGoalAssess');assert(!records.get(account.id).includes(body.observation));return json({...goal,stage:body.stage,revision:'3'})}
 }
 await c.domainRead({kind:'sites'});await c.domainRead({kind:'site',id:fixtureSite.id});await c.domainRead({kind:'records'});await c.domainRead({kind:'record',id:record.id});await c.domainRead({kind:'cases'});await c.domainRead({kind:'case',id:cc.id});await c.domainRead({kind:'goals'})
 await c.domainRead({kind:'goalAssessReview',id:goal.id,stage:'baseline',observation:'Synthetic observation'});assert.equal(c.snapshot().domain.adminReview.kind,'goalAssess');assert(!history.some(x=>x.p.endsWith('/assessments')))
 await c.domainMutate({kind:'goalAssessReviewed'});assert.equal(history.filter(x=>x.p.endsWith('/assessments')).length,1);assert(!records.size)
})

test('B08-06c delayed cross-tab logout fence locks previously authorized projections even after shared flag is cleared',async()=>{
 const {c,data,history}=mock('patient','web')
 data.contexts=[{id:uuid(2),role:'P',label:'Fixture P',workspaceId:uuid(70),recordId:fixtureAppt.recordId}]
 await c.restore();await c.select(uuid(2))
 data.fail=p=>p.endsWith('/agenda')?json({items:[fixtureAppt]}):undefined
 await c.domainRead({kind:'agenda',range});assert.equal(c.snapshot().domain.agenda.length,1)
 // The other tab set and cleared the storage value before this event was delivered.
 assert.equal(data.fence,false)
 c.externalLogout(true)
 assert.equal(c.snapshot().phase,'locked');assert(c.snapshot().logoutPending)
 assert.equal(c.snapshot().account,undefined);assert.equal(c.snapshot().selected,undefined);assert.equal(c.snapshot().domain,undefined)
 const before=history.length;await c.restore();await c.reconnect();assert.equal(history.length,before)
 // Explicit logout resolves the local fence, not a reconnect or retry.
 await c.logout();assert.equal(c.snapshot().phase,'signedOut');assert(!c.snapshot().logoutPending)
})
test('B08-06c cross-tab logout during a pending identity response cannot republish the old account',async()=>{
 const {c,data,history}=mock('patient','web')
 await c.restore()
 let arrive,release
 const entered=new Promise(r=>{arrive=r}),blocked=new Promise(r=>{release=r})
 data.fail=async p=>{if(p.endsWith('/me')){arrive();await blocked;return json(account)}}
 const pending=c.revalidate();await entered
 try{c.externalLogout(true);assert.equal(c.snapshot().phase,'locked')}finally{release();await pending}
 assert(c.snapshot().logoutPending);assert.equal(c.snapshot().account,undefined);assert.deepEqual(c.snapshot().contexts,[])
 assert.equal(history.filter(x=>x.p.endsWith('/refresh')).length,0)
})
test('B08-06c inaccessible browser fence storage fails closed until an explicit logout',async()=>{
 const {c,data,options,history}=mock('clinic','web')
 await c.restore();await c.select(contexts[4].id)
 options.logoutFence.get=()=>{throw Error('storage unavailable')}
 assert.doesNotThrow(()=>c.externalLogout())
 assert(c.snapshot().logoutPending);assert.equal(c.snapshot().account,undefined);assert.equal(c.snapshot().selected,undefined)
 options.logoutFence.get=()=>data.fence
 const before=history.length;await c.restore();assert.equal(history.length,before)
 await c.logout();assert.equal(c.snapshot().phase,'signedOut')
})
test('B08-06c cross-tab fence never deletes a durable ambiguous command or replays it on reconnect',async()=>{
 const {c,data,records,history}=mock('therapist','web')
 await c.restore()
 data.fail=p=>{if(p.endsWith('/private-practice'))throw Error('response lost')}
 await c.privatePractice('Synthetic practice','Asia/Tehran')
 const marker=records.get(account.id);assert(marker);assert(c.snapshot().pendingCommand)
 c.externalLogout(true);assert(c.snapshot().logoutPending);assert(!c.snapshot().canRetry)
 const calls=history.length;await c.restore();await c.retryCommand();await c.reconnect()
 assert.equal(history.length,calls);assert.equal(records.get(account.id),marker)
 data.fail=null;await c.logout();assert.equal(records.get(account.id),marker)
 assert.equal(c.snapshot().phase,'signedOut')
})

test('B08-06c physical Android reverse fixture chooses only local endpoints without arbitrary host input',()=>{
 assert.equal(fixtureNativeOrigin('android'),'http://10.0.2.2:3100')
 assert.equal(fixtureNativeOrigin('android',true),'http://127.0.0.1:3100')
 assert.equal(fixtureNativeOrigin('ios'),'http://127.0.0.1:3100')
 assert.throws(()=>fixtureNativeOrigin('https://remote.example'))
 const {options,fetcher}=mock()
 assert.doesNotThrow(()=>new SessionController({...options,origin:fixtureNativeOrigin('android',true)},fetcher))
})
