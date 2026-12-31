import test from 'node:test'
import assert from 'node:assert/strict'
import {AramaClient,ApiError} from '../dist/index.js'
import {routes,validateResponse,validateBody,schemas,validate} from '@arama/api-contracts'
const id='10000000-0000-4000-8000-000000000001',key='10000000-0000-4000-8000-000000000002', token='A'.repeat(43),csrf='a'.repeat(64)
const json=(value,status=200,headers={})=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json','x-correlation-id':id,...headers}})
function native(fetcher){return new AramaClient({kind:'native',origin:'http://127.0.0.1:3100',allowInsecureLocal:true,getAccessToken:()=>token},fetcher)}
test('native transport explicitly binds context, revision, original key, never attaches cookies',async()=>{
  let count=0
  const client=native(async(url,init)=>{
    count++;assert.equal(url,'http://127.0.0.1:3100/v1/charges/'+id+'/payments')
    assert.equal(init.method,'POST');assert.equal(init.credentials,'omit');assert.equal(init.redirect,'error')
    assert.equal(init.headers.authorization,'Bearer '+token)
    assert.equal(init.headers['X-Context-Id'],id)
    assert.equal(init.headers['Idempotency-Key'],key)
    assert.equal(init.headers['If-Match'],'"2"')
    assert.deepEqual(JSON.parse(init.body),{amount:{amountMinor:'500',currencyCode:'IRR'},method:'cash',businessDate:'2027-01-03'})
    return json({id,method:'cash',chargeId:id,cashDayId:id,movementId:id,recordedAt:'2027-01-03T00:00:00Z',currencyCode:'IRR',receiptNumber:'fixture',signedAmountMinor:'500'})
  })
  const r=await client.call('finPayment',{id,contextId:id,idempotencyKey:key,revision:'2',body:{amount:{amountMinor:'500',currencyCode:'IRR'},method:'cash',businessDate:'2027-01-03'}})
  assert.equal(r.signedAmountMinor,'500');assert.equal(count,1)
})
test('browser cookie transport uses only relative URLs, CSRF gate, no token exposure or bearer',async()=>{
  const seen=[]
  const client=new AramaClient({kind:'web',getCsrfToken:()=>csrf},async(url,init)=>{
    seen.push([url,init]);assert.equal(init.credentials,'same-origin');assert.equal(init.headers.authorization,undefined)
    if(url.endsWith('/csrf'))return json({csrfToken:csrf})
    if(url.endsWith('/refresh'))return json({expiresAt:'2027-01-03T00:00:00Z',csrfToken:csrf})
    return json({id,displayName:'Synthetic',revision:'2'})
  })
  await client.call('webCsrf',{})
  assert.equal(seen[0][0],'/v1/auth/web/csrf');assert.equal(seen[0][1].headers['X-Arama-CSRF-Request'],'1')
  await client.call('webRefresh',{});assert.equal(seen[1][1].headers['X-CSRF-Token'],csrf)
  await client.call('updateMe',{idempotencyKey:key,revision:'1',body:{displayName:'Synthetic'}})
  assert.equal(seen[2][1].headers['X-CSRF-Token'],csrf)
  await assert.rejects(()=>client.call('refresh',{body:{refreshToken:token}}),e=>e.kind==='invalid_input')
  assert.equal(seen.length,3)
})
test('invalid path/query/body or missing credentials fail before dispatch',async()=>{
  let count=0; const c=native(async()=>{count++;throw Error('must not fetch')})
  const base={id,contextId:id,idempotencyKey:key}
  for(const [name,opts] of [
    ['record',{id:'../secret',contextId:id}],['agenda',{contextId:id,query:{from:'2027-01-03',to:'2027-02-31'}}],
    ['agenda',{contextId:id,query:{from:'2027-01-03',to:'2027-02-03',unknown:'x'}}],
    ['createRecord',{...base,body:{displayName:'Synthetic',reportedAgeMonths:10}}],
    ['createRecord',{...base,body:{displayName:'Synthetic',birthDate:'2020-01-01',reportedAgeMonths:10,ageAsOf:'2027-01-01'}}],
    ['createRecord',{...base,body:{displayName:'Synthetic',privateNote:'forbidden'}}],
    ['finPayment',{...base,body:{amount:{amountMinor:50,currencyCode:'IRR'},method:'cash',businessDate:'2027-01-01'},revision:'1'}],
    ['noteShare',{...base,body:{version:1,sharedExcerpt:'Synthetic'}}],
    ['reminderUpdate',{...base,revision:'1',body:{cancel:false}}],
    ['scheduleConfirm',{id,contextId:id,revision:'1'}],
    ['verify',{id,body:{code:'1234',deviceLabel:'Synthetic'}}],
    ['webCsrf',{}]
  ])await assert.rejects(()=>c.call(name,opts),e=>e.kind==='invalid_input',name)
  assert.equal(count,0)
  assert.throws(()=>new AramaClient({kind:'native',origin:'http://example.test',allowInsecureLocal:true,getAccessToken:()=>token}),ApiError)
  await assert.rejects(()=>new AramaClient({kind:'web',getCsrfToken:()=>undefined}).call('webRefresh',{}),e=>e.kind==='missing_session')
  assert(validateBody('reminderCreate',{scheduledAt:'2027-01-01T10:00:00Z',timezone:'Asia/Tehran'}))
})
test('HTTP conflicts and unknown command outcome are never replayed; safe errors only',async()=>{
  let calls=0
  const c=native(async()=>{calls++;return json({code:'revision_conflict',message:'do not expose this string',correlationId:id},412)})
  await assert.rejects(()=>c.call('scheduleConfirm',{id,contextId:id,idempotencyKey:key,revision:'2'}),e=>e.kind==='http'&&e.status===412&&e.code==='revision_conflict'&&!e.message.includes('expose'))
  assert.equal(calls,1)
  const lost=native(async()=>{calls++;throw Error('network secret')})
  await assert.rejects(()=>lost.call('scheduleConfirm',{id,contextId:id,idempotencyKey:key,revision:'2'}),e=>e.kind==='transport'&&e.outcomeUnknown)
  assert.equal(calls,2)
  await assert.rejects(()=>lost.call('record',{id,contextId:id}),e=>e.kind==='transport'&&!e.outcomeUnknown)
  assert.equal(calls,3)
})
test('strict response DTOs reject sensitive excess fields, wrong types and binary mismatch',async()=>{
  const account={id,displayName:'Synthetic',revision:'1'}
  assert(validateResponse('me',account))
  assert(!validateResponse('me',{...account,contactEnvelope:'unexpected'}))
  assert(!validateResponse('finReceipt',{id,amountMinor:123}))
  assert(!validateResponse('record',{id,revision:'1',state:'active',displayName:'Synthetic',privateNote:'unexpected'}))
  assert(validate(schemas.NoteShared,{kind:'shared',shareId:id,version:1,authorLabel:'Synthetic',sharedExcerpt:'share',recordedAt:'2027-01-01T00:00:00Z'}))
  assert(!validateResponse('me',{...account,revision:1}))
  await assert.rejects(()=>native(async()=>json({...account,secret:'synthetic'})).call('me',{}),e=>e.kind==='invalid_response')
  const b=native(async()=>new Response(new Uint8Array([1,2]),{headers:{'content-type':'application/octet-stream'}}))
  assert.deepEqual(new Uint8Array(await b.call('attachmentDownload',{id,contextId:id})),new Uint8Array([1,2]))
  await assert.rejects(()=>b.call('attachmentContent',{id,contextId:id,body:new ArrayBuffer(8193)}),e=>e.kind==='invalid_input')
})
test('query encoding, cursor and explicit scoped retrieval',async()=>{
  const c=native(async(url)=>{
    assert.equal(url,'http://127.0.0.1:3100/v1/sites/'+id+'/records?limit=10&q='+encodeURIComponent('نمونه & test')+'&archived=false')
    return json({items:[],nextCursor:key})
  })
  const result=await c.call('records',{id,contextId:id,query:{q:'نمونه & test',limit:10,archived:false}})
  assert.equal(result.nextCursor,key)
})
test('route metadata covers each B06 operation and excludes design-only operations',()=>{
  assert.equal(Object.keys(routes).length,174)
  for(const name of ['ownProfile','noteShareOptions','sharedNoteCases'])assert.equal(routes[name].auth,'scoped')
  assert(!('audit' in routes));assert(!('exportCase' in routes))
  assert.equal(routes.scheduleBook.auth,'scoped')
  assert.equal(routes.opsByKey.path,'/operations/by-key/{id}')
})
