import test from 'node:test'
import assert from 'node:assert/strict'
import {SessionController} from '../runtime.generated.mjs'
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
    const u=new URL(url,'https://127.0.0.1:3100'), p=u.pathname,body=init.body?JSON.parse(init.body):undefined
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
  const options={role,deviceLabel:'Synthetic test',...opts}
  const c=new SessionController(options,fetcher)
  async function login(){await c.requestCode('fixture-test');await c.verify('123456');assert.equal(c.snapshot().phase,'connected')}
  return {c,data,history,options,fetcher,login}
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
