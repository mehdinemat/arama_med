import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes,randomUUID } from 'node:crypto'
import pg from 'pg'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:net'
import { request as httpsRequest } from 'node:https'
import { execFileSync } from 'node:child_process'
import { runMigrations } from '../dist/platform/db/migrate.js'
import { loadConfig } from '../dist/platform/config/config.js'
import { createApi } from '../dist/app.js'
import { routes, validateResponse, validateBody, validate, schemas } from '../../../packages/api-contracts/dist/index.js'
import { AramaClient } from '../../../packages/api-client/dist/index.js'
import { SessionController } from '../../../packages/iam-session/runtime.generated.mjs'
import { digest } from '../dist/modules/iam/service.js'
import { createOpsRepository,runOpsCycle } from '../dist/platform/worker/ops.js'
import { auditRuntimeCatalog } from './support/security-gate.mjs'

const adminUrl=process.env.ARAMA_TEST_ADMIN_URL, migrationUrl=process.env.ARAMA_TEST_MIGRATION_URL, probeUrl=process.env.ARAMA_TEST_PROBE_URL
test('IAM config is opt-in and rejects wrong-role, remote and reused credentials',()=>{
  const env={ARAMA_ENV:'test',ARAMA_IDENTITY_URL:'postgresql://arama_identity_runtime:synthetic1@127.0.0.1:55432/arama_test',ARAMA_TENANT_URL:'postgresql://arama_tenant_runtime:synthetic2@127.0.0.1:55432/arama_test',ARAMA_AUTH_PEPPER:'a'.repeat(64)}
  assert(loadConfig(env).iam)
  for(const patch of [{ARAMA_IDENTITY_URL:'postgresql://arama_local_admin:foo@127.0.0.1:55432/arama_test'},{ARAMA_TENANT_URL:env.ARAMA_TENANT_URL.replace('127.0.0.1','example.org')},{ARAMA_AUTH_PEPPER:'short'},{ARAMA_TENANT_URL:env.ARAMA_TENANT_URL.replace('synthetic2','synthetic1')}])assert.throws(()=>loadConfig({...env,...patch}))
})
test('contact keyring and web transport are independent opt-in configurations',()=>{
  const env={ARAMA_ENV:'test',ARAMA_IDENTITY_URL:'postgresql://arama_identity_runtime:synthetic1@127.0.0.1:55432/arama_test',ARAMA_TENANT_URL:'postgresql://arama_tenant_runtime:synthetic2@127.0.0.1:55432/arama_test',ARAMA_AUTH_PEPPER:'a'.repeat(64)}
  const keys=JSON.stringify({v1:'b'.repeat(64),v2:'c'.repeat(64)})
  assert.equal(loadConfig({...env,ARAMA_CONTACT_KEYS:keys,ARAMA_CONTACT_ACTIVE_KEY:'v2'}).iam.contact.active,'v2')
  for(const patch of [{ARAMA_CONTACT_KEYS:keys},{ARAMA_CONTACT_KEYS:keys,ARAMA_CONTACT_ACTIVE_KEY:'missing'},
    {ARAMA_CONTACT_KEYS:JSON.stringify({v1:env.ARAMA_AUTH_PEPPER}),ARAMA_CONTACT_ACTIVE_KEY:'v1'},
    {ARAMA_CONTACT_KEYS:JSON.stringify({v1:'b'.repeat(64),v2:'b'.repeat(64)}),ARAMA_CONTACT_ACTIVE_KEY:'v1'},
    {ARAMA_WEB_ORIGIN:'http://127.0.0.1:3100',ARAMA_WEB_TLS_KEY_FILE:'key',ARAMA_WEB_TLS_CERT_FILE:'cert'},
    {ARAMA_WEB_ORIGIN:'https://example.org',ARAMA_WEB_TLS_KEY_FILE:'key',ARAMA_WEB_TLS_CERT_FILE:'cert'},
    {ARAMA_WEB_ORIGIN:'https://127.0.0.1:3100',ARAMA_WEB_TLS_KEY_FILE:'key'}])
    assert.throws(()=>loadConfig({...env,...patch}),e=>e.name==='ConfigurationError')
  assert.equal(loadConfig({...env,ARAMA_WEB_ORIGIN:'https://127.0.0.1:3100',ARAMA_WEB_TLS_KEY_FILE:'key',ARAMA_WEB_TLS_CERT_FILE:'cert'}).iam.web.origin,'https://127.0.0.1:3100')
  assert.throws(()=>loadConfig({ARAMA_ENV:'test',ARAMA_CONTACT_KEYS:keys,ARAMA_CONTACT_ACTIVE_KEY:'v1'}))
})
test('B06-03 real HTTP and PostgreSQL: OTP, session lifecycle, authorization and private records', {skip:!(adminUrl&&migrationUrl&&probeUrl)},async t=>{
  const admin=new pg.Client({connectionString:adminUrl})
  const owner=new pg.Client({connectionString:migrationUrl,options:'-c role=arama_migration_owner -c search_path=arama,pg_catalog'})
  const pepper=randomBytes(32).toString('hex'),contactKey=randomBytes(32).toString('hex')
  const pass1=randomBytes(24).toString('hex'),pass2=randomBytes(24).toString('hex'),pass3=randomBytes(24).toString('hex')
  const url=(username,password)=>{const u=new URL(adminUrl);u.username=username;u.password=password;return u.toString()}
  const identityUrl=url('arama_identity_runtime',pass1),tenantUrl=url('arama_tenant_runtime',pass2),workerUrl=url('arama_worker_runtime',pass3)
  const inbox=new Map(), invitations=new Map()
  let handle, identity, tenant, worker, ops
  const q=(s,p=[])=>owner.query(s,p)
  const ins=async(s,p=[])=>(await q(s+' RETURNING id',p)).rows[0].id
  async function seed(name,recipient,verified=false){
    const person=await ins("INSERT INTO person(display_name,identity_state) VALUES ($1,'verified')",[name])
    const account=await ins("INSERT INTO account(person_id,state) VALUES ($1,'active')",[person])
    const hashed=Buffer.from(digest(pepper,'recipient',recipient),'hex')
    const c=await ins("INSERT INTO contact_point(person_id,kind,value_ciphertext,lookup_digest,verified_at,purpose) VALUES ($1,'phone',$2,$3,now(),'synthetic')",[person,randomBytes(32),hashed])
    await ins("INSERT INTO credential(account_id,contact_point_id,login_digest,verified_at) VALUES ($1,$2,$3,now())",[account,c,hashed])
    if(verified) await ins("INSERT INTO practitioner_profile(person_id,profession,professional_state) VALUES ($1,'occupational_therapy','verified')",[person])
    return account
  }
  try {
    await admin.connect(); await owner.connect()
    await admin.query(await readFile(new URL('../../../infra/postgres/bootstrap-worker.sql',import.meta.url),'utf8'))
    const oldResult=await runMigrations({ARAMA_ENV:'test',ARAMA_MIGRATION_URL:migrationUrl},'011_iam_org_pat')
    assert(oldResult.some(r=>r.migrationName==='011_iam_org_pat'&&r.status==='Success'))
    // An actual committed M011 database with an existing private owner upgrades in place.
    const oldOwner=await seed('Synthetic existing owner','fixture-existing-owner',true)
    const oldPractice=await ins("INSERT INTO workspace(kind,name,state,owner_account_id) VALUES('private_practice','Existing synthetic practice','active',$1)",[oldOwner])
    const oldMember=await ins("INSERT INTO membership(workspace_id,account_id,state) VALUES($1,$2,'active')",[oldPractice,oldOwner])
    await ins("INSERT INTO membership_scope(workspace_id,membership_id) VALUES($1,$2)",[oldPractice,oldMember])
    await ins("INSERT INTO permission_grant(workspace_id,membership_id,action_id,grantor_account_id) VALUES($1,$2,'workspace.read',$3)",[oldPractice,oldMember,oldOwner])
    const catalogResult=await runMigrations({ARAMA_ENV:'test',ARAMA_MIGRATION_URL:migrationUrl},'013_catalog')
    const result=await runMigrations({ARAMA_ENV:'test',ARAMA_MIGRATION_URL:migrationUrl})
    assert.equal((await q("SELECT count(*)::int n FROM permission_grant WHERE membership_id=$1 AND action_id IN ('service.read','service.manage','practitioner.profile.read','practitioner.profile.update')",[oldMember])).rows[0].n,4)
    assert(catalogResult.some(r=>r.migrationName==='012_iam_review_team'&&r.status==='Success'))
    assert(catalogResult.some(r=>r.migrationName==='013_catalog'&&r.status==='Success'))
    assert.deepEqual(result.map(r=>[r.migrationName,r.status]),[['014_iam_security','Success'],['015_schedule_core','Success'],['016_schedule_lifecycle','Success'],['017_schedule_admin','Success'],['018_care_core','Success'],['019_com_core','Success'],['020_fin_core','Success'],['021_ops_core','Success'],['022_client_discovery','Success'],['023_checkout','Success'],['024_command_recovery','Success'],['025_finance_receipt_projection','Success'],['026_admin_command_recovery','Success'],['027_calendar_membership_attachment_recovery','Success'],['028_catalog_note_discovery','Success'],['029_provider_series_discovery','Success'],['030_patient_access_workflow','Success'],['031_patient_record_lifecycle','Success'],['032_onboarding_authority_archive_history','Success'],['033_archived_obligations_and_settings','Success']])
    assert.equal((await q("SELECT convalidated FROM pg_constraint WHERE conname='contact_envelope_v1'")).rows[0].convalidated,true)
    assert.equal((await runMigrations({ARAMA_ENV:'test',ARAMA_MIGRATION_URL:migrationUrl})).length,0)
    assert.equal((await q("SELECT count(*)::int n FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='arama' AND c.relkind='r' AND c.relrowsecurity AND c.relforcerowsecurity")).rows[0].n,91)
    assert.equal((await q("SELECT rolcanlogin OR rolsuper OR rolbypassrls AS privileged FROM pg_roles WHERE rolname='arama_iam_owner'")).rows[0].privileged,false)

    // URL is validated by previous real DB test; these are explicitly local, synthetic roles.
    await admin.query(`ALTER ROLE arama_identity_runtime LOGIN PASSWORD '${pass1}'; ALTER ROLE arama_tenant_runtime LOGIN PASSWORD '${pass2}'; ALTER ROLE arama_worker_runtime LOGIN PASSWORD '${pass3}'`)
    identity=new pg.Client({connectionString:identityUrl});tenant=new pg.Client({connectionString:tenantUrl})
    await identity.connect();await tenant.connect()
    worker=new pg.Client({connectionString:workerUrl});await worker.connect()
    ops=createOpsRepository(loadConfig({ARAMA_ENV:'test',ARAMA_WORKER_URL:workerUrl,ARAMA_DB_TIMEOUT_MS:'10000'}))
    const drain=async()=>{const w=randomUUID();let done=0;for(let i=0;i<50;i++){const leases=await ops.claim(w,20);if(!leases.length)return done;for(const lease of leases){const result=await ops.execute(w,lease);assert.equal(result,'done','Expected supported fixture job '+lease.id);done++}}assert.fail('Bounded drain exceeded')}
    await t.test('B08-06b complete effective database privilege audit',async t=>{
      const evidence=await auditRuntimeCatalog(admin,{runtimeLogins:true})
      assert.equal(evidence.tables,91)
      // Negative controls: prove this audit notices column-level and cross-role
      // function grants, then roll them back before any fixture API is exercised.
      for(const [sql,expected] of [
        ['GRANT SELECT (display_name) ON arama.patient_record TO arama_api_tenant',/Effective table\/column privileges/],
        ['GRANT EXECUTE ON FUNCTION arama.b603_auth(text,jsonb,uuid) TO arama_api_tenant',/Effective RPC allowlist/],
        ['GRANT pg_read_all_data TO arama_tenant_runtime',/Role memberships/],
      ]){
        await admin.query('BEGIN')
        try{await admin.query(sql);await assert.rejects(()=>auditRuntimeCatalog(admin,{runtimeLogins:true}),expected)}
        finally{await admin.query('ROLLBACK')}
      }
      assert.deepEqual(await auditRuntimeCatalog(admin,{runtimeLogins:true}),evidence)
      t.diagnostic(JSON.stringify(evidence)+'; three simulated privilege regressions detected and rolled back')
    })
    const therapistAccount=await seed('Synthetic independent therapist','fixture-therapist',true)
    const receptionAccount=await seed('Synthetic reception','fixture-reception')
    const caregiverAccount=await seed('Synthetic caregiver','fixture-caregiver')
    const outsiderAccount=await seed('Synthetic outsider','fixture-outsider')
    const managerAccount=await seed('Synthetic manager','fixture-manager')
    const clinic=await ins("INSERT INTO workspace(kind,name,state) VALUES ('clinic','Synthetic clinic','active')")
    const clinicSite=await ins("INSERT INTO site(workspace_id,name,timezone,location_type,state) VALUES ($1,'Clinic branch','Asia/Tehran','physical','active')",[clinic])
    async function membership(account,role,actions){
      const m=await ins("INSERT INTO membership(workspace_id,account_id,state) VALUES ($1,$2,'active')",[clinic,account])
      await ins("INSERT INTO membership_scope(workspace_id,membership_id,site_id) VALUES ($1,$2,$3)",[clinic,m,clinicSite])
      for(const action of actions)await ins("INSERT INTO permission_grant(workspace_id,membership_id,site_id,action_id,grantor_account_id) VALUES ($1,$2,$3,$4,$5)",[clinic,m,clinicSite,action,account])
      return {m,context:await ins("INSERT INTO actor_context(account_id,role,workspace_id,membership_id,site_id) VALUES ($1,$2,$3,$4,$5)",[account,role,clinic,m,clinicSite])}
    }
    const actions=['workspace.read','membership.read','patient.record.create','patient.record.search','patient.identity.read','patient.record.update']
    const reception=await membership(receptionAccount,'R',actions)
    const clinician=await membership(therapistAccount,'T',actions)
    const manager=await membership(managerAccount,'M',[...actions,'membership.grant_revoke','patient.site.link','care.case.create'])
    const env={ARAMA_ENV:'test',ARAMA_HTTP_PORT:'0',ARAMA_DB_TIMEOUT_MS:'10000',ARAMA_DATABASE_URL:probeUrl,ARAMA_IDENTITY_URL:identityUrl,ARAMA_TENANT_URL:tenantUrl,ARAMA_AUTH_PEPPER:pepper}
    const delivery={async send(recipient,code,id){inbox.set(id,{recipient,code})},async invitation(recipient,token,id){invitations.set(id,{recipient,token})}}
    handle=await createApi(loadConfig({...env,ARAMA_CONTACT_KEYS:JSON.stringify({v1:contactKey}),ARAMA_CONTACT_ACTIVE_KEY:'v1'}),undefined,delivery)
    const app=handle.app.getHttpAdapter().getInstance()
    const wireSeen=new Set()
    for(const route of Object.values(routes))assert(app.hasRoute({method:route.method,url:'/v1'+route.path.replace('{id}',':id')}),'Runtime route registration mismatch: '+route.method+' '+route.path)
    function verifyWire(method,path,status,value,payload){
      if(path.startsWith('/health'))return
      const pathname=path.split('?')[0]
      const entry=Object.entries(routes).find(([_,r])=>r.method===method&&new RegExp('^'+r.path.replace('{id}','[0-9a-fA-F-]{36}')+'$').test(pathname))
      if(!entry)return // Explicit negative probes of not-exposed/not-found routes.
      if(status===200){assert(validateResponse(entry[0],value),'Wire DTO mismatch: '+entry[0]);assert(validateBody(entry[0],payload),'Wire request DTO mismatch: '+entry[0]);wireSeen.add(entry[0])}
      else assert(validate(schemas.Error,value),'Wire error mismatch: '+entry[0]+' '+status)
    }
    t.after(()=>{const missing=Object.keys(routes).filter(k=>!wireSeen.has(k));t.diagnostic('B06-07 HTTP success DTOs checked: '+wireSeen.size+' of '+Object.keys(routes).length+'; not observed: '+missing.join(', '));assert.deepEqual(missing,[])})
    async function req(method,path,{token,context,payload,key,revision}={}){
      const headers={...(token?{authorization:'Bearer '+token}:{}),...(context?{'x-context-id':context}:{}),...(key?{'idempotency-key':key}:{}),...(revision?{'if-match':'"'+revision+'"'}:{})}
      const r=await app.inject({method,url:path.startsWith('/health')?path:'/v1'+path,headers,...(payload!==undefined?{payload}:{})})
      const result=r.json();verifyWire(method,path,r.statusCode,result,payload);return {status:r.statusCode,body:result}
    }
    await t.test('B06-07 native typed transport against actual HTTP and PG: fixture OTP, context and isolated practice',async()=>{
      await seed('Synthetic contract therapist','fixture-contract-therapist',true)
      // Loopback real network, no app code changed.
      await handle.app.listen(0,'127.0.0.1')
      const origin='http://127.0.0.1:'+handle.app.getHttpServer().address().port
      let access
      const client=new AramaClient({kind:'native',origin,allowInsecureLocal:true,getAccessToken:()=>access})
      const ch=await client.call('challenge',{body:{recipient:'fixture-contract-therapist',purpose:'login'}})
      const session=await client.call('verify',{id:ch.challengeId,body:{code:inbox.get(ch.challengeId).code,deviceLabel:'Synthetic contract test'}})
      access=session.accessToken
      const account=await client.call('me',{})
      assert.equal(account.displayName,'Synthetic contract therapist')
      const key=randomUUID(),body={name:'Synthetic contract practice',timezone:'Asia/Tehran'}
      const practice=await client.call('privatePractice',{idempotencyKey:key,body})
      assert.deepEqual(await client.call('privatePractice',{idempotencyKey:key,body}),practice)
      // Recovery releases acknowledged self commands without resubmitting the payload.
      const selfRecover=(clientKey,commandKind='privatePractice')=>req('POST','/me/operations/recovery',{token:access,payload:{clientKey,commandKind}})
      assert.deepEqual(await selfRecover(key),{status:200,body:{state:'committed'}})
      const never=randomUUID()
      assert.deepEqual(await selfRecover(never,'requestOnboarding'),{status:200,body:{state:'sealed'}})
      assert.deepEqual(await selfRecover(never,'requestOnboarding'),{status:200,body:{state:'sealed'}})
      await assert.rejects(()=>client.call('requestOnboarding',{idempotencyKey:never,body:{kind:'therapist',name:'Synthetic sealed request',timezone:'Asia/Tehran'}}),e=>e.status===409)
      assert.equal((await selfRecover(randomUUID(),'invalidKind')).status,400)
      const acceptedKey=randomUUID()
      assert.deepEqual(await selfRecover(acceptedKey,'acceptInvitation'),{status:200,body:{state:'sealed'}})
      assert.equal((await q("SELECT count(*)::int n FROM operation_record WHERE client_key=$1 AND state='sealed' AND context_key='self'",[acceptedKey])).rows[0].n,2)
      const contexts=await client.call('contexts',{})
      const contextId=contexts.items.find(x=>x.workspaceId===practice.id).id
      assert.equal((await client.call('workspace',{id:practice.id,contextId})).id,practice.id)
      await assert.rejects(()=>client.call('workspace',{id:practice.id,contextId:randomUUID()}),e=>e.kind==='http'&&e.status===404)
      await assert.rejects(()=>client.call('createRecord',{contextId,id:randomUUID(),idempotencyKey:randomUUID(),body:{displayName:'Synthetic',reportedAgeMonths:10}}),e=>e.kind==='invalid_input')
    })
    await t.test('B07-01 native IAM controller against actual HTTP and PG',async()=>{
      await seed('Synthetic IAM adapter therapist','fixture-iam-adapter',true)
      const origin='http://127.0.0.1:'+handle.app.getHttpServer().address().port
      let stored=null
      const slot={get:async()=>stored,put:async v=>{stored=v},clear:async()=>{stored=null},newKey:async()=>randomUUID()}
      const journalData=new Map()
      const journal={get:async id=>journalData.get(id)??null,put:async(id,value)=>journalData.set(id,value),clear:async id=>journalData.delete(id)}
      const options={kind:'native',role:'therapist',origin,slot,journal,deviceLabel:'Synthetic IAM adapter'}
      let loseEnd=false, endCalls=0
      const fetcher=async(url,init)=>{
        const response=await fetch(url,init)
        if(new URL(url).pathname.endsWith('/end')){
          endCalls++
          if(loseEnd){assert.equal(response.status,200);throw Error('Synthetic lost committed response')}
        }
        return response
      }
      const adapter=new SessionController(options,fetcher)
      await adapter.restore()
      await adapter.requestCode('fixture-iam-adapter')
      const otp=[...inbox.values()].find(x=>x.recipient==='fixture-iam-adapter').code
      await adapter.verify(otp)
      assert.equal(adapter.snapshot().phase,'connected')
      assert.equal(adapter.snapshot().contexts.length,0)
      await adapter.privatePractice('Synthetic adapter practice','Asia/Tehran')
      const context=adapter.snapshot().contexts.find(x=>x.role==='T')
      assert(context);await adapter.select(context.id)
      assert.equal(adapter.snapshot().selected.id,context.id)
      // B07-02 connected therapist workflow: the same controller used by the apps,
      // actual HTTP, migration 022 and isolated private practice.
      await adapter.domainRead({kind:'sites'})
      assert.equal(adapter.snapshot().domain.sites.length,1)
      await adapter.domainRead({kind:'site',id:adapter.snapshot().domain.sites[0].id})
      await adapter.domainMutate({kind:'createRecord',name:'Synthetic UI patient'})
      const uiRecord=adapter.snapshot().domain.record
      assert(uiRecord)
      await adapter.domainMutate({kind:'createCase',category:'Synthetic UI case'})
      const uiCase=adapter.snapshot().domain.careCase
      assert(uiCase)
      await adapter.domainRead({kind:'cases'})
      assert(adapter.snapshot().domain.cases.some(x=>x.id===uiCase.id))
      await adapter.domainRead({kind:'case',id:uiCase.id})
      await adapter.domainMutate({kind:'goal',title:'Synthetic goal',target:'Synthetic target'})
      await adapter.domainRead({kind:'goals'})
      assert.equal(adapter.snapshot().domain.goals.length,1)
      await adapter.domainMutate({kind:'exercise',title:'Synthetic exercise',category:'Synthetic',instructions:'Synthetic instruction',repetitions:5})
      await adapter.domainRead({kind:'exercises'})
      const exercise=adapter.snapshot().domain.exercises.find(x=>x.title==='Synthetic exercise')
      assert(exercise)
      const date=new Date(Date.now()+86400000).toISOString().slice(0,10)
      const end=new Date(Date.now()+3*86400000).toISOString().slice(0,10)
      await adapter.domainMutate({kind:'draftCreate',title:'Synthetic client plan',effectiveFrom:date,effectiveTo:end,exerciseVersionId:exercise.versionId,weekdays:[1,2,3,4,5,6,7],repetitions:3})
      const draft=adapter.snapshot().domain.draft
      assert(draft)
      await adapter.domainRead({kind:'drafts'})
      assert(adapter.snapshot().domain.drafts.some(x=>x.id===draft.id))
      await adapter.domainRead({kind:'draft',id:draft.id})
      await adapter.domainMutate({kind:'draftPatch',title:'ignored',effectiveFrom:date,effectiveTo:end,exerciseVersionId:exercise.versionId,weekdays:[1,2,3,4,5,6,7],repetitions:4})
      assert.equal(adapter.snapshot().domain.draft.items.length,2)
      await adapter.domainMutate({kind:'publish',effectiveFrom:date})
      await adapter.domainRead({kind:'plans'})
      assert(adapter.snapshot().domain.plans.some(x=>x.id===draft.id))
      await adapter.domainRead({kind:'plan',id:draft.id})
      await adapter.domainRead({kind:'occurrences',range:{from:date,to:end}})
      assert.equal(adapter.snapshot().domain.occurrences.length,6)
      // A real committed plan-end response is lost, followed by a fresh native controller.
      loseEnd=true
      const cut=new Date(Date.now()+2*86400000).toISOString().slice(0,10)
      await adapter.domainMutate({kind:'endPlan',effectiveFrom:cut,reason:'Synthetic end'})
      assert(adapter.snapshot().pendingCommand)
      assert.equal(endCalls,1)
      const marker=JSON.parse(journalData.values().next().value)
      assert.equal(marker.kind,'carePlanEnd');assert(!JSON.stringify(marker).includes('Synthetic end'))
      const restored=new SessionController(options,fetcher);await restored.restore()
      assert(restored.snapshot().pendingCommand&&!restored.snapshot().canRetry)
      assert.equal(restored.snapshot().selected.id,context.id)
      await restored.reconcileCommand()
      assert(!restored.snapshot().pendingCommand);assert.equal(journalData.size,0);assert.equal(endCalls,1)
      assert.equal((await q("SELECT state FROM treatment_plan WHERE id=$1",[draft.id])).rows[0].state,'ended')
      await restored.domainRead({kind:'agenda',range:{from:date,to:end}})
      assert.equal(restored.snapshot().domain.agenda.length,0)
      await restored.logout()
      assert.equal(stored,null);assert.equal(restored.snapshot().phase,'signedOut')

    })
    let therapist,receptionToken,caregiver,outsider,managerToken
    let practice,privateContext,privateSite,record,clinicalCase,clinicRecord,grant
    async function login(recipient){
      const ch=await req('POST','/auth/challenges',{payload:{recipient,purpose:'login'}})
      assert.equal(ch.status,200,JSON.stringify(ch.body)); assert(!('code' in ch.body))
      const code=inbox.get(ch.body.challengeId).code
      const v=await req('POST','/auth/challenges/'+ch.body.challengeId+'/verify',{payload:{code,deviceLabel:'Synthetic device'}})
      assert.equal(v.status,200,JSON.stringify(v.body));return v.body
    }
    await t.test('challenge only fixtures, no existence disclosure, expiration attempts and rotation',async()=>{
      assert.equal((await req('GET','/health/ready')).status,200)
      assert.equal((await req('GET','/me')).status,401)
      assert.equal((await req('POST','/auth/challenges',{payload:{recipient:'+989121234567',purpose:'login'}})).status,400)
      const expired=await req('POST','/auth/challenges',{payload:{recipient:'fixture-expired',purpose:'login'}})
      await q("UPDATE auth_challenge SET expires_at=now()-interval '1 second' WHERE id=$1",[expired.body.challengeId])
      assert.equal((await req('POST','/auth/challenges/'+expired.body.challengeId+'/verify',{payload:{code:inbox.get(expired.body.challengeId).code,deviceLabel:'Synthetic'}})).status,401)
      const maxAttempts=await req('POST','/auth/challenges',{payload:{recipient:'fixture-attempt-limit',purpose:'login'}})
      const correct=inbox.get(maxAttempts.body.challengeId).code, incorrect=correct==='000000'?'000001':'000000'
      for(let i=0;i<5;i++)assert.equal((await req('POST','/auth/challenges/'+maxAttempts.body.challengeId+'/verify',{payload:{code:incorrect,deviceLabel:'Synthetic'}})).status,401)
      assert.equal((await req('POST','/auth/challenges/'+maxAttempts.body.challengeId+'/verify',{payload:{code:correct,deviceLabel:'Synthetic'}})).status,401)
      assert.equal((await q('SELECT attempts FROM auth_challenge WHERE id=$1',[maxAttempts.body.challengeId])).rows[0].attempts,5)

      const missing=await req('POST','/auth/challenges',{payload:{recipient:'fixture-unknown',purpose:'login'}})
      assert.equal(missing.status,200);assert.equal((await req('POST','/auth/challenges/'+missing.body.challengeId+'/verify',{payload:{code:inbox.get(missing.body.challengeId).code,deviceLabel:'Test'}})).status,401)
      const ch=await req('POST','/auth/challenges',{payload:{recipient:'fixture-therapist',purpose:'login'}})
      assert.equal(ch.status,200);assert.equal((await req('POST','/auth/challenges',{payload:{recipient:'fixture-therapist',purpose:'login'}})).status,429)
      const code=inbox.get(ch.body.challengeId).code,wrong=code==='000000'?'000001':'000000'
      assert.equal((await req('POST','/auth/challenges/'+ch.body.challengeId+'/verify',{payload:{code:wrong,deviceLabel:'Test'}})).status,401)
      therapist=(await req('POST','/auth/challenges/'+ch.body.challengeId+'/verify',{payload:{code,deviceLabel:'Test'}}))
      assert.equal(therapist.status,200,JSON.stringify(therapist.body));therapist=therapist.body
      assert.equal((await req('POST','/auth/challenges/'+ch.body.challengeId+'/verify',{payload:{code,deviceLabel:'Test'}})).status,401)
      const old=therapist.accessToken
      const refresh=await req('POST','/auth/refresh',{payload:{refreshToken:therapist.refreshToken}})
      assert.equal(refresh.status,200,JSON.stringify(refresh.body))
      therapist=refresh.body;assert.equal((await req('GET','/me',{token:old})).status,401)
      assert.equal((await req('GET','/me',{token:therapist.accessToken})).body.id,therapistAccount)
      receptionToken=await login('fixture-reception');caregiver=await login('fixture-caregiver');outsider=await login('fixture-outsider');managerToken=await login('fixture-manager')
      const race=await Promise.all([req('POST','/auth/refresh',{payload:{refreshToken:outsider.refreshToken}}),req('POST','/auth/refresh',{payload:{refreshToken:outsider.refreshToken}})])
      assert.deepEqual(race.map(r=>r.status).sort(),[200,401])
      const winner=race.find(r=>r.status===200)
      assert.equal((await req('GET','/me',{token:winner.body.accessToken})).status,401)
      const sessions=await req('GET','/me/sessions',{token:therapist.accessToken})
      assert.equal(sessions.status,200); assert.equal(sessions.body.items.filter(s=>s.current).length,1)
      const receptionSessions=await req('GET','/me/sessions',{token:receptionToken.accessToken})
      assert.equal((await req('POST','/me/sessions/'+receptionSessions.body.items[0].id+'/revoke',{token:therapist.accessToken})).status,404)
    })
    await t.test('one verified therapist can own private practice and also join clinic; idempotent, no privilege self-escalation',async()=>{
      const token=therapist.accessToken, key=randomUUID(),payload={name:'Synthetic private practice',timezone:'Asia/Tehran'}
      assert.equal((await req('POST','/workspaces/private-practice',{token:receptionToken.accessToken,key:randomUUID(),payload})).status,403)
      assert.equal((await req('POST','/workspaces/private-practice',{token,key:randomUUID(),payload:{...payload,role:'M'}})).status,400)
      const p=await req('POST','/workspaces/private-practice',{token,key,payload})
      assert.equal(p.status,200,JSON.stringify(p.body));practice=p.body
      assert.equal(practice.kind,'private_practice')
      assert.deepEqual((await req('POST','/workspaces/private-practice',{token,key,payload})).body,practice)
      assert.equal((await req('POST','/workspaces/private-practice',{token,key,payload:{...payload,name:'different'}})).status,409)
      assert.equal((await req('POST','/workspaces/private-practice',{token,key:randomUUID(),payload})).status,409)
      const contexts=await req('GET','/me/contexts',{token})
      assert.equal(contexts.status,200,JSON.stringify(contexts.body))
      assert.equal(contexts.body.items.length,2);privateContext=contexts.body.items.find(c=>c.workspaceId===practice.id).id
      const sites=await req('GET','/workspaces/'+practice.id+'/sites',{token,context:privateContext})
      assert.equal(sites.status,200,JSON.stringify(sites.body));privateSite=sites.body.items[0].id
      assert.equal((await req('GET','/workspaces/'+practice.id,{token,context:clinician.context})).status,404)
      assert.equal((await req('GET','/workspaces/'+practice.id,{token:receptionToken.accessToken,context:privateContext})).status,404)
      assert.equal((await req('GET','/workspaces/'+clinic,{token,context:clinician.context})).status,200)
      const members=await req('GET','/workspaces/'+clinic+'/memberships',{token,context:clinician.context})
      assert.equal(members.status,200,JSON.stringify(members.body));assert.deepEqual(members.body.items.map(m=>m.id),[clinician.m])
      const membersAdmin=await req('GET','/workspaces/'+clinic+'/memberships?limit=1',{token:managerToken.accessToken,context:manager.context})
      assert.equal(membersAdmin.status,200,JSON.stringify(membersAdmin.body));assert.equal(membersAdmin.body.items.length,1);assert(membersAdmin.body.nextCursor)
      const after=await req('GET','/workspaces/'+clinic+'/memberships?limit=2&cursor='+membersAdmin.body.nextCursor,{token:managerToken.accessToken,context:manager.context})
      assert.equal(after.status,200);assert.equal(after.body.items.length,2)
      const siteKey=randomUUID(),newSite=await req('POST','/workspaces/'+practice.id+'/sites',{token,context:privateContext,key:siteKey,payload:{name:'Second synthetic site',timezone:'Asia/Tehran',locationType:'online'}})
      assert.equal(newSite.status,200,JSON.stringify(newSite.body))
      const renameSiteKey=randomUUID(),renameSite=await req('PATCH','/sites/'+newSite.body.id,{token,context:privateContext,key:renameSiteKey,revision:'1',payload:{name:'Renamed synthetic site'}})
      assert.equal(renameSite.status,200,JSON.stringify(renameSite.body))
      const workspaceKey=randomUUID(),renameWorkspace=await req('PATCH','/workspaces/'+practice.id,{token,context:privateContext,key:workspaceKey,revision:'1',payload:{name:'Renamed practice'}})
      assert.equal(renameWorkspace.status,200,JSON.stringify(renameWorkspace.body));assert.equal(renameWorkspace.body.revision,'2')

      for(const [commandKind,clientKey] of [['createSite',siteKey],['updateSite',renameSiteKey],['updateWorkspace',workspaceKey]]){
        const recovered=await req('POST','/operations/recovery',{token,context:privateContext,payload:{commandKind,clientKey}})
        assert.equal(recovered.status,200,JSON.stringify(recovered.body));assert.equal(recovered.body.state,'committed')
        assert.equal((await req('POST','/operations/recovery',{token,context:clinician.context,payload:{commandKind,clientKey}})).status,404)
      }
      const accountKey=randomUUID()
      assert.equal((await req('PATCH','/me',{token,key:accountKey,revision:'1',payload:{displayName:'Synthetic renamed'}})).status,200)
      assert.equal((await req('POST','/me/operations/recovery',{token,payload:{commandKind:'updateMe',clientKey:accountKey}})).body.state,'committed')
    })
    await t.test('record CRUD private/clinic isolation, no subject IDs, idempotency and revision',async()=>{
      const token=therapist.accessToken,context=privateContext,key=randomUUID(),payload={displayName:'Synthetic private child',reportedAgeMonths:72,ageAsOf:'2026-12-28'}
      const p=await req('POST','/sites/'+privateSite+'/records',{token,context,key,payload})
      assert.equal(p.status,200,JSON.stringify(p.body)); record=p.body
      assert(!('subjectId' in record));assert(!('workspaceId' in record))
      assert.deepEqual((await req('POST','/sites/'+privateSite+'/records',{token,context,key,payload})).body,record)
      assert.equal((await req('GET','/records/'+record.id,{token,context:clinician.context})).status,404)
      assert.equal((await req('GET','/records/'+record.id,{token:receptionToken.accessToken,context:reception.context})).status,404)
      assert.equal((await req('GET','/sites/'+clinicSite+'/records',{token:receptionToken.accessToken,context:reception.context})).body.items.length,0)
      const cr=await req('POST','/sites/'+clinicSite+'/records',{token:receptionToken.accessToken,context:reception.context,key:randomUUID(),payload:{displayName:'Synthetic clinic child'}})
      assert.equal(cr.status,200,JSON.stringify(cr.body));clinicRecord=cr.body
      assert.equal((await req('GET','/records/'+clinicRecord.id,{token,context})).status,404)
      assert.equal((await req('GET','/records/'+clinicRecord.id,{token,context:clinician.context})).status,404,'unassigned therapist cannot browse clinic patient')
      const updated=await req('PATCH','/records/'+record.id,{token,context,key:randomUUID(),revision:'1',payload:{displayName:'Synthetic updated child'}})
      assert.equal(updated.status,200,JSON.stringify(updated.body));record=updated.body
      assert.equal((await req('PATCH','/records/'+record.id,{token,context,key:randomUUID(),revision:'1',payload:{displayName:'stale'}})).status,412)
      const c=await req('POST','/records/'+record.id+'/cases',{token,context,key:randomUUID(),payload:{category:'OT'}})
      assert.equal(c.status,200,JSON.stringify(c.body));clinicalCase=c.body
      assert.equal((await req('GET','/cases/'+clinicalCase.id,{token,context})).status,200)
      assert.equal((await req('GET','/cases/'+clinicalCase.id,{token:receptionToken.accessToken,context:reception.context})).status,404)
    })
    await t.test('site link requires both scopes; clinic case starts pending without granting clinical access',async()=>{
      const token=managerToken.accessToken,context=manager.context
      assert.equal((await req('POST','/records/'+clinicRecord.id+'/sites',{token,context,key:randomUUID(),payload:{siteId:privateSite,reason:'Wrong workspace'}})).status,404)
      const branch2=await ins("INSERT INTO site(workspace_id,name,timezone,location_type,state) VALUES ($1,'Clinic branch 2','Asia/Tehran','physical','active')",[clinic])
      assert.equal((await req('POST','/records/'+clinicRecord.id+'/sites',{token,context,key:randomUUID(),payload:{siteId:branch2,reason:'Wrong scope'}})).status,404)
      // Explicit independently provisioned context and site-2 permission, not from user request.
      const globalContext=await ins("INSERT INTO actor_context(account_id,role,workspace_id,membership_id) VALUES ($1,'M',$2,$3)",[managerAccount,clinic,manager.m])
      await ins("INSERT INTO membership_scope(workspace_id,membership_id,site_id) VALUES ($1,$2,$3)",[clinic,manager.m,branch2])
      await ins("INSERT INTO permission_grant(workspace_id,membership_id,site_id,action_id,grantor_account_id) VALUES ($1,$2,$3,'patient.site.link',$4)",[clinic,manager.m,branch2,managerAccount])
      const linked=await req('POST','/records/'+clinicRecord.id+'/sites',{token,context:globalContext,key:randomUUID(),payload:{siteId:branch2,reason:'Authorized transfer'}})
      assert.equal(linked.status,200,JSON.stringify(linked.body))
      assert.equal((await q('SELECT count(*)::int n FROM patient_site_access WHERE record_id=$1 AND site_id=$2',[clinicRecord.id,branch2])).rows[0].n,1)
      const pending=await req('POST','/records/'+clinicRecord.id+'/cases',{token,context,key:randomUUID(),payload:{category:'Synthetic pending'}})
      assert.equal(pending.status,200,JSON.stringify(pending.body));assert.equal(pending.body.state,'pending')
      assert.equal((await q('SELECT count(*)::int n FROM care_team_assignment WHERE case_id=$1',[pending.body.id])).rows[0].n,0)
      assert.equal((await req('GET','/cases/'+pending.body.id,{token,context})).status,404)
    })
    await t.test('patient invitation is one-time, recipient-bound, review pending; no automatic grant',async()=>{
      const token=therapist.accessToken,context=privateContext,key=randomUUID(),payload={recipient:'fixture-caregiver',kind:'caregiver',actionIds:['patient.identity.read']}
      const created=await req('POST','/records/'+record.id+'/access-invitations',{token,context,key,payload})
      assert.equal(created.status,200,JSON.stringify(created.body))
      assert.equal(created.body.state,'pending'); assert(!('token' in created.body));assert(!('deliver' in created.body))
      const list=await req('GET','/records/'+record.id+'/access-invitations',{token,context})
      assert.equal(list.status,200);assert.equal(list.body.items.find(x=>x.id===created.body.id).canRevoke,true)
      assert.deepEqual(await req('POST','/operations/recovery',{token,context,payload:{clientKey:key,commandKind:'invitePatient'}}),{status:200,body:{state:'committed'}})
      assert.equal((await req('GET','/identity-reviews',{token,context})).status,404)

      const ticket=invitations.get(created.body.id).token
      assert.deepEqual((await req('POST','/records/'+record.id+'/access-invitations',{token,context,key,payload})).body,created.body)
      assert.equal(invitations.get(created.body.id).token,ticket)
      assert.equal((await req('POST','/invitations/'+created.body.id+'/accept',{token:receptionToken.accessToken,key:randomUUID(),payload:{token:ticket}})).status,404)
      const accepted=await req('POST','/invitations/'+created.body.id+'/accept',{token:caregiver.accessToken,key:randomUUID(),payload:{token:ticket}})
      assert.equal(accepted.status,200,JSON.stringify(accepted.body))
      assert.equal((await req('POST','/invitations/'+created.body.id+'/accept',{token:caregiver.accessToken,key:randomUUID(),payload:{token:ticket}})).status,404)
      const review=(await q('SELECT id,state FROM identity_link_review WHERE invitation_id=$1',[created.body.id])).rows[0]
      assert.equal(review.state,'pending')
      assert.equal((await req('GET','/me/contexts',{token:caregiver.accessToken})).body.items.length,0)
      assert.equal((await q('SELECT count(*)::int n FROM patient_access_grant WHERE account_id=$1',[caregiverAccount])).rows[0].n,0)
      assert.equal((await req('POST','/records/'+record.id+'/access-grants',{token,context,key:randomUUID(),payload:{invitationId:created.body.id,reviewId:review.id,actionIds:['patient.identity.read']}})).status,404)
    })
    await t.test('manager can delegate/revoke only existing scoped administrative permissions; no self-escalation',async()=>{
      const token=managerToken.accessToken,context=manager.context
      const payload={siteIds:[clinicSite],revokeActionIds:['patient.identity.read'],reason:'Synthetic revoke'}
      const revoked=await req('POST','/memberships/'+reception.m+'/permissions',{token,context,key:randomUUID(),revision:'1',payload})
      assert.equal(revoked.status,200,JSON.stringify(revoked.body))
      assert.equal((await req('GET','/records/'+clinicRecord.id,{token:receptionToken.accessToken,context:reception.context})).status,404)
      const granted=await req('POST','/memberships/'+reception.m+'/permissions',{token,context,key:randomUUID(),revision:'2',payload:{siteIds:[clinicSite],grantActionIds:['patient.identity.read'],reason:'Synthetic grant'}})
      assert.equal(granted.status,200,JSON.stringify(granted.body))
      assert.equal((await req('GET','/records/'+clinicRecord.id,{token:receptionToken.accessToken,context:reception.context})).status,200)
      assert.equal((await req('POST','/memberships/'+manager.m+'/permissions',{token,context,key:randomUUID(),revision:'1',payload:{siteIds:[clinicSite],grantActionIds:['patient.identity.read'],reason:'Self'}})).status,404)
      assert.equal((await req('POST','/memberships/'+reception.m+'/permissions',{token,context,key:randomUUID(),revision:'3',payload:{siteIds:[clinicSite],grantActionIds:['clinical.note.read'],reason:'Escalate'}})).status,422)
    })
    await t.test('caregiver grant scoped to one record; immediate revoke; no clinical access',async()=>{
      const subject=(await q('SELECT subject_id FROM patient_record WHERE id=$1',[record.id])).rows[0].subject_id
      grant=await ins("INSERT INTO patient_access_grant(account_id,subject_id,kind,evidence_ref) VALUES ($1,$2,'caregiver','synthetic preapproved fixture')",[caregiverAccount,subject])
      await ins("INSERT INTO patient_grant_scope(workspace_id,grant_id,subject_id,record_id,action_id) VALUES ($1,$2,$3,$4,'patient.identity.read')",[practice.id,grant,subject,record.id])
      const context=await ins("INSERT INTO actor_context(account_id,role,workspace_id,patient_grant_id,record_id) VALUES ($1,'G',$2,$3,$4)",[caregiverAccount,practice.id,grant,record.id])
      const token=caregiver.accessToken
      assert.equal((await req('GET','/records/'+record.id,{token,context})).status,200)
      assert.equal((await req('GET','/records/'+clinicRecord.id,{token,context})).status,404)
      assert.equal((await req('GET','/cases/'+clinicalCase.id,{token,context})).status,404)
      const revoke=await req('POST','/access-grants/'+grant+'/revoke',{token,context,key:randomUUID(),revision:'1',payload:{reason:'Synthetic opt-out'}})
      assert.equal(revoke.status,200,JSON.stringify(revoke.body))
      assert.equal((await req('GET','/records/'+record.id,{token,context})).status,404)
      await q("UPDATE membership SET state='revoked' WHERE id=$1",[reception.m])
      const sessions=await req('GET','/me/sessions',{token:receptionToken.accessToken})
      assert.equal(sessions.status,200)
      assert.equal((await req('POST','/me/sessions/'+sessions.body.items[0].id+'/revoke',{token:receptionToken.accessToken})).status,200)
      assert.equal((await req('GET','/me',{token:receptionToken.accessToken})).status,401)
      assert.equal((await req('GET','/records/'+clinicRecord.id,{token:receptionToken.accessToken,context:reception.context})).status,401)
    })
    await t.test('runtime roles cannot read raw tables, forge GUC context, assume owners or cross-call',async()=>{
      for(const client of [identity,tenant])for(const table of ['session','account','workspace','patient_record','clinical_note','money_movement','occupancy'])await assert.rejects(()=>client.query('SELECT id FROM arama.'+table),e=>e.code==='42501')
      await assert.rejects(()=>tenant.query('SET ROLE arama_iam_owner'),e=>e.code==='42501')
      await tenant.query("SELECT set_config('arama.session_id',$1,false),set_config('arama.context_id',$2,false)",[randomUUID(),privateContext])
      await assert.rejects(()=>tenant.query('SELECT id FROM arama.workspace'),e=>e.code==='42501')
      await assert.rejects(()=>tenant.query("SELECT arama.b603_auth('refresh','{}',$1)",[randomUUID()]),e=>e.code==='42501')
      await assert.rejects(()=>identity.query("SELECT arama.b603_tenant('record','\\x00'::bytea,$1,'{}',$2)",[privateContext,randomUUID()]),e=>e.code==='42501')
    })
    // B06-03b: all approval records below are provisioned by the disposable DB
    // fixture owner, never by HTTP callers or runtime database roles.
    let clinicOwner, clinicOwnerToken, operatorToken, operatorContext, applicantToken, applicantId
    let newClinic, newSite, ownerContext, newRecord, newCase, teamMember, teamContext, profileId, financeReception
    const approveFixture=(purpose,target,subject,reviewer,allow=true,expiry='1 day')=>ins(
      'INSERT INTO synthetic_approval(purpose,target_id,subject_id,reviewer_id,allow,expires_at) VALUES($1,$2,$3,$4,$5,now()+$6::interval)',
      [purpose,target,subject,reviewer,allow,expiry])
    await t.test('controlled clinic and therapist onboarding: pending, independent operator, forged evidence denied',async()=>{
      clinicOwner=await seed('Synthetic clinic applicant','fixture-clinic-onboarding')
      applicantId=await seed('Synthetic therapist applicant','fixture-therapist-onboarding')
      const operatorId=await seed('Synthetic operator','fixture-operator')
      operatorContext=await ins("INSERT INTO actor_context(account_id,role) VALUES($1,'O')",[operatorId])
      operatorToken=(await login('fixture-operator')).accessToken
      clinicOwnerToken=(await login('fixture-clinic-onboarding')).accessToken
      applicantToken=(await login('fixture-therapist-onboarding')).accessToken
      const submit=async(token,kind)=>req('POST','/onboarding/requests',{token,key:randomUUID(),payload:{kind,name:'Synthetic activation',timezone:'Asia/Tehran'}})
      const pending=await submit(clinicOwnerToken,'clinic')
      assert.equal(pending.status,200,JSON.stringify(pending.body));assert.equal(pending.body.state,'pending')
      assert.equal((await req('GET','/me/contexts',{token:clinicOwnerToken})).body.items.length,0)
      assert.deepEqual((await req('GET','/me/contexts',{token:operatorToken})).body.items.map(x=>[x.id,x.role]),[[operatorContext,'O']])
      assert.deepEqual((await req('GET','/me/onboarding/requests',{token:clinicOwnerToken})).body.items,[{...pending.body,name:'Synthetic activation'}])
      assert.deepEqual((await req('GET','/me/onboarding/requests',{token:applicantToken})).body.items,[])
      const queue=await req('GET','/onboarding/requests',{token:operatorToken,context:operatorContext})
      assert.equal(queue.status,200,JSON.stringify(queue.body));assert(queue.body.items.some(x=>x.id===pending.body.id))
      assert(!JSON.stringify(queue.body).includes(clinicOwner))
      assert.equal((await req('GET','/onboarding/requests',{token:clinicOwnerToken,context:operatorContext})).status,404)
      assert.equal((await req('GET','/onboarding/requests/'+pending.body.id,{token:applicantToken})).status,404)
      assert.deepEqual((await req('GET','/onboarding/requests/'+pending.body.id,{token:clinicOwnerToken})).body,pending.body)
      assert.equal((await submit(clinicOwnerToken,'clinic')).status,409)
      const decide=async(id,evidenceRef,token=operatorToken,context=operatorContext,key=randomUUID())=>req('POST','/onboarding/requests/'+id+'/decide',{token,context,key,payload:{decision:'approve',evidenceRef,reason:'Synthetic approved fixture'}})
      assert.equal((await decide(pending.body.id,randomUUID())).status,422)
      const ref=await approveFixture('onboarding',pending.body.id,clinicOwner,operatorId)
      const evidenced=(await req('GET','/onboarding/requests',{token:operatorToken,context:operatorContext})).body.items.find(x=>x.id===pending.body.id)
      assert.equal(evidenced.evidence.id,ref);assert.equal(evidenced.evidence.decision,'approve');assert(evidenced.evidence.expiresAt)
      const otherOp=await seed('Synthetic other operator','fixture-other-operator')
      const otherContext=await ins("INSERT INTO actor_context(account_id,role) VALUES($1,'O')",[otherOp])
      const otherToken=(await login('fixture-other-operator')).accessToken
      assert(!('evidence' in (await req('GET','/onboarding/requests',{token:otherToken,context:otherContext})).body.items.find(x=>x.id===pending.body.id)))
      assert.equal((await decide(pending.body.id,ref,clinicOwnerToken,operatorContext)).status,404)
      const key=randomUUID(), activated=await decide(pending.body.id,ref,operatorToken,operatorContext,key)
      assert.equal(activated.status,200,JSON.stringify(activated.body));assert.equal(activated.body.state,'approved')
      assert.deepEqual((await decide(pending.body.id,ref,operatorToken,operatorContext,key)).body,activated.body)
      assert.deepEqual((await req('POST','/operations/recovery',{token:operatorToken,context:operatorContext,payload:{clientKey:key,commandKind:'decideOnboarding'}})).body,{state:'committed'})
      assert.deepEqual((await req('GET','/me/onboarding/requests',{token:clinicOwnerToken})).body.items,[{...activated.body,name:'Synthetic activation'}])
      newClinic=activated.body.resultId
      const contexts=(await req('GET','/me/contexts',{token:clinicOwnerToken})).body.items
      assert.equal(contexts.length,1);assert.equal(contexts[0].role,'M');ownerContext=contexts[0].id
      const sites=await req('GET','/workspaces/'+newClinic+'/sites',{token:clinicOwnerToken,context:ownerContext})
      assert.equal(sites.status,200,JSON.stringify(sites.body));newSite=sites.body.items[0].id
      const therapistRequest=await submit(applicantToken,'therapist')
      assert.equal(therapistRequest.status,200,JSON.stringify(therapistRequest.body))
      const practicePayload={name:'Synthetic own practice',timezone:'Asia/Tehran'}
      assert.equal((await req('POST','/workspaces/private-practice',{token:applicantToken,key:randomUUID(),payload:practicePayload})).status,403)
      assert.equal((await decide(therapistRequest.body.id,ref)).status,422)
      const therapistRef=await approveFixture('onboarding',therapistRequest.body.id,applicantId,operatorId)
      const approved=await decide(therapistRequest.body.id,therapistRef)
      assert.equal(approved.status,200,JSON.stringify(approved.body));profileId=approved.body.resultId
      const privatePractice=await req('POST','/workspaces/private-practice',{token:applicantToken,key:randomUUID(),payload:practicePayload})
      assert.equal(privatePractice.status,200,JSON.stringify(privatePractice.body));assert.equal(privatePractice.body.kind,'private_practice')
      assert.equal((await req('GET','/workspaces/'+privatePractice.body.id,{token:clinicOwnerToken,context:ownerContext})).status,404)
    })
    await t.test('membership invitation: bound account, site and role; no unauthorized clinical access',async()=>{
      const path='/workspaces/'+newClinic+'/invitations', token=clinicOwnerToken,context=ownerContext
      const payload={recipient:'fixture-therapist-onboarding',role:'T',siteIds:[newSite],actionIds:['workspace.read','patient.identity.read','care.case.clinical.read','patient.access.invite']}
      const invite=async(body,key=randomUUID())=>req('POST',path,{token,context,key,payload:body})
      assert.equal((await invite({...payload,role:'M'})).status,400)
      assert.equal((await invite({...payload,role:'R'})).status,404)
      assert.equal((await invite({...payload,siteIds:[clinicSite]})).status,404)
      assert.equal((await invite({...payload,actionIds:[...payload.actionIds,'membership.invite']})).status,404)
      const key=randomUUID(),created=await invite(payload,key)
      assert.equal(created.status,200,JSON.stringify(created.body));assert(!('token' in created.body))
      assert.deepEqual(await req('POST','/operations/recovery',{token,context,payload:{clientKey:key,commandKind:'inviteMembership'}}),{status:200,body:{state:'committed'}})
      const cancelKey=randomUUID(),cancelInvite=await invite({...payload,recipient:'fixture-b0805e-cancel'})
      assert.equal(cancelInvite.status,200)
      assert.equal((await req('POST','/invitations/'+cancelInvite.body.id+'/revoke',{token,context,key:cancelKey,payload:{reason:'issuer_cancelled'}})).status,200)
      assert.deepEqual(await req('POST','/operations/recovery',{token,context,payload:{clientKey:cancelKey,commandKind:'revokeInvitation'}}),{status:200,body:{state:'committed'}})
      const sealedInviteKey=randomUUID()
      assert.deepEqual(await req('POST','/operations/recovery',{token,context,payload:{clientKey:sealedInviteKey,commandKind:'inviteMembership'}}),{status:200,body:{state:'sealed'}})
      assert.equal((await invite({...payload,recipient:'fixture-b0805e-sealed'},sealedInviteKey)).status,409)
      const ticket=invitations.get(created.body.id).token
      assert.deepEqual((await invite(payload,key)).body,created.body)
      assert.equal(invitations.get(created.body.id).token,ticket)
      const accept=async(token)=>req('POST','/invitations/'+created.body.id+'/accept',{token,key:randomUUID(),payload:{token:ticket}})
      assert.equal((await accept(caregiver.accessToken)).status,404)
      const accepted=await accept(applicantToken)
      assert.equal(accepted.status,200,JSON.stringify(accepted.body))
      assert.equal((await accept(applicantToken)).status,404)
      const contexts=(await req('GET','/me/contexts',{token:applicantToken})).body.items
      assert.equal(contexts.length,2)
      const selected=contexts.find(c=>c.workspaceId===newClinic)
      assert.equal(selected.role,'T');teamContext=selected.id
      teamMember=(await q('SELECT membership_id FROM actor_context WHERE id=$1',[teamContext])).rows[0].membership_id
      const authorityPath='/memberships/'+teamMember+'/authority?siteId='+newSite
      const authority=await req('GET',authorityPath,{token,context})
      assert.equal(authority.status,200,JSON.stringify(authority.body));assert.deepEqual(authority.body.roles,['T'])
      assert(authority.body.effectiveActionIds.includes('workspace.read'))
      assert.equal((await req('GET',authorityPath,{token:applicantToken,context:teamContext})).status,404)
      assert.equal((await req('GET','/memberships/'+teamMember+'/authority?siteId='+clinicSite,{token,context})).status,404)
      const recordResult=await req('POST','/sites/'+newSite+'/records',{token,context,key:randomUUID(),payload:{displayName:'Synthetic dependent'}})
      assert.equal(recordResult.status,200,JSON.stringify(recordResult.body));newRecord=recordResult.body
      const caseResult=await req('POST','/records/'+newRecord.id+'/cases',{token,context,key:randomUUID(),payload:{category:'Synthetic case'}})
      assert.equal(caseResult.status,200,JSON.stringify(caseResult.body));newCase=caseResult.body;assert.equal(newCase.state,'pending')
      assert.equal((await req('GET','/cases/'+newCase.id,{token:applicantToken,context:teamContext})).status,404)
      assert.equal((await req('GET','/records/'+newRecord.id,{token:applicantToken,context:teamContext})).status,404)
    })
    await t.test('team assignment requires approved exact case/member, optimistic revision, and revokes immediately',async()=>{
      const path='/cases/'+newCase.id+'/team',payload={membershipId:teamMember,practitionerId:profileId,actions:['care.case.clinical.read'],enabled:true,reason:'Synthetic team'}
      const team=(data,revision='1',token=clinicOwnerToken,context=ownerContext)=>req('POST',path,{token,context,key:randomUUID(),revision,payload:data})
      assert.equal((await team(payload)).status,422)
      assert.equal((await team(payload,'1',applicantToken,teamContext)).status,404)
      const ref=await approveFixture('care_team',newCase.id,teamMember,clinicOwner)
      assert(ref)
      assert.equal((await team(payload,'2')).status,412)
      assert.equal((await team({...payload,practitionerId:randomUUID()})).status,404)
      const assigned=await team(payload)
      assert.equal(assigned.status,200,JSON.stringify(assigned.body));assert.equal((await q('SELECT state FROM care_case WHERE id=$1',[newCase.id])).rows[0].state,'active')
      assert.equal((await req('GET','/cases/'+newCase.id,{token:clinicOwnerToken,context:ownerContext})).status,404)
      assert.equal((await req('GET','/cases/'+newCase.id,{token:applicantToken,context:teamContext})).status,200)
      const revoked=await team({...payload,enabled:false},assigned.body.revision)
      assert.equal(revoked.status,200,JSON.stringify(revoked.body))
      assert.equal((await team(payload,revoked.body.revision)).status,409)
      assert.equal((await req('GET','/cases/'+newCase.id,{token:applicantToken,context:teamContext})).status,404)
      assert.equal((await req('GET','/records/'+newRecord.id,{token:applicantToken,context:teamContext})).status,404)
    })
    let scheduleReviewerToken
    await t.test('independent evidence-bound patient review, grant, and authority revocation',async()=>{
      const reviewerId=await seed('Synthetic independent reviewer','fixture-independent-reviewer')
      const reviewerToken=scheduleReviewerToken=(await login('fixture-independent-reviewer')).accessToken
      const reviewerMember=await ins("INSERT INTO membership(workspace_id,account_id,state) VALUES($1,$2,'active')",[newClinic,reviewerId])
      await ins("INSERT INTO membership_scope(workspace_id,membership_id,site_id) VALUES($1,$2,$3)",[newClinic,reviewerMember,newSite])
      for(const action of ['workspace.read','identity.link.review','patient.access.verify_grant','patient.access.revoke'])
        await ins("INSERT INTO permission_grant(workspace_id,membership_id,site_id,action_id,grantor_account_id) VALUES($1,$2,$3,$4,$5)",[newClinic,reviewerMember,newSite,action,clinicOwner])
      const reviewerContext=await ins("INSERT INTO actor_context(account_id,role,workspace_id,membership_id,site_id) VALUES($1,'M',$2,$3,$4)",[reviewerId,newClinic,reviewerMember,newSite])
      const recipientId=await seed('Synthetic dependent caregiver','fixture-new-caregiver')
      const recipientToken=(await login('fixture-new-caregiver')).accessToken
      const inviteKey=randomUUID(),invitePath='/records/'+newRecord.id+'/access-invitations',issuer={token:clinicOwnerToken,context:ownerContext},reviewer={token:reviewerToken,context:reviewerContext}
      const recover=(commandKind,clientKey,who=reviewer)=>req('POST','/operations/recovery',{...who,payload:{commandKind,clientKey}})
      const invitation=await req('POST',invitePath,{...issuer,key:inviteKey,payload:{recipient:'fixture-new-caregiver',kind:'caregiver',actionIds:['patient.identity.read']}})
      assert.equal(invitation.status,200,JSON.stringify(invitation.body))
      assert.deepEqual(await recover('invitePatient',inviteKey,issuer),{status:200,body:{state:'committed'}})
      const sent=await req('GET',invitePath,issuer);assert.equal(sent.status,200);const item=sent.body.items.find(x=>x.id===invitation.body.id)
      assert.deepEqual(item,{...invitation.body,kind:'caregiver',actionIds:['patient.identity.read'],canRevoke:true})
      assert(!JSON.stringify(sent.body).includes('fixture-new-caregiver'));assert(!JSON.stringify(sent.body).includes(invitations.get(invitation.body.id).token))
      assert.equal((await req('GET',invitePath,reviewer)).status,404)
      assert.equal((await req('GET','/records/'+record.id+'/access-invitations',issuer)).status,404)
      const accepted=await req('POST','/invitations/'+invitation.body.id+'/accept',{token:recipientToken,key:randomUUID(),payload:{token:invitations.get(invitation.body.id).token}})
      assert.equal(accepted.status,200,JSON.stringify(accepted.body))
      const reviewId=(await q('SELECT id FROM identity_link_review WHERE invitation_id=$1',[invitation.body.id])).rows[0].id
      const queuePath='/records/'+newRecord.id+'/identity-reviews'
      const queue=await req('GET',queuePath,{token:reviewerToken,context:reviewerContext})
      assert.equal(queue.status,200,JSON.stringify(queue.body));assert.deepEqual(queue.body.items.map(x=>x.id),[reviewId])
      assert(!JSON.stringify(queue.body).includes(recipientId))
      assert.equal((await req('GET',queuePath,{token:applicantToken,context:teamContext})).status,404)
      assert.equal((await req('GET',queuePath,{token:clinicOwnerToken,context:ownerContext})).body.items.length,0)
      const reviewList=async(who=reviewer)=>{const x=await req('GET','/identity-reviews',who);assert.equal(x.status,200,JSON.stringify(x.body));return x.body.items}
      const pending= (await reviewList()).find(x=>x.id===reviewId)
      assert.deepEqual(pending,{id:reviewId,recordId:newRecord.id,invitationId:invitation.body.id,kind:'caregiver',state:'pending',createdAt:pending.createdAt,actionIds:['patient.identity.read'],canGrant:false})
      assert(!(await reviewList(issuer)).some(x=>x.id===reviewId))
      assert.equal((await req('GET','/identity-reviews',{token:recipientToken,context:reviewerContext})).status,404)
      const decisionKey=randomUUID()
      const decide=(ref,token=reviewerToken,context=reviewerContext,key=randomUUID())=>req('POST','/identity-reviews/'+reviewId+'/decide',{token,context,key,payload:{decision:'approve',evidenceRef:ref,reason:'Synthetic review'}})
      const grantPayload={invitationId:invitation.body.id,reviewId,actionIds:['patient.identity.read']}
      const grantReq=(payload=grantPayload,key=randomUUID())=>req('POST','/records/'+newRecord.id+'/access-grants',{token:reviewerToken,context:reviewerContext,key,payload})
      assert.equal((await grantReq()).status,422)
      assert.equal((await decide(randomUUID())).status,422)
      const ref=await approveFixture('identity_review',reviewId,recipientId,reviewerId)
      assert.equal((await decide(ref,clinicOwnerToken,ownerContext)).status,404)
      const proof=(await reviewList()).find(x=>x.id===reviewId).evidence
      assert.equal(proof.id,ref);assert.equal(proof.decision,'approve')
      assert(!(await reviewList(issuer)).some(x=>x.id===reviewId))
      const decided=await decide(ref,reviewerToken,reviewerContext,decisionKey)
      assert.equal(decided.status,200,JSON.stringify(decided.body));assert.equal((await q('SELECT state FROM identity_link_review WHERE id=$1',[reviewId])).rows[0].state,'approved')
      assert.deepEqual(await recover('decideReview',decisionKey),{status:200,body:{state:'committed'}})
      const approved=(await reviewList()).find(x=>x.id===reviewId);assert.equal(approved.canGrant,true);assert.equal(approved.evidence,undefined)
      assert.equal((await req('GET','/me/contexts',{token:recipientToken})).body.items.length,0)
      assert.equal((await grantReq({...grantPayload,actionIds:['care.case.clinical.read']})).status,422)
      const key=randomUUID(),grant=await grantReq(grantPayload,key)
      assert.equal(grant.status,200,JSON.stringify(grant.body))
      assert.deepEqual((await grantReq(grantPayload,key)).body,grant.body)
      assert.deepEqual(await recover('verifyGrant',key),{status:200,body:{state:'committed'}})
      const grantedReview=(await reviewList()).find(x=>x.id===reviewId);assert.equal(grantedReview.canGrant,false)
      assert.deepEqual(grantedReview.grant,{...grant.body,state:'active',canRevoke:true})
      const recipientContext=(await req('GET','/me/contexts',{token:recipientToken})).body.items[0].id
      assert.equal((await req('GET','/records/'+newRecord.id,{token:recipientToken,context:recipientContext})).status,200)
      assert.equal((await req('GET','/records/'+record.id,{token:recipientToken,context:recipientContext})).status,404)
      assert.equal((await req('GET','/cases/'+newCase.id,{token:recipientToken,context:recipientContext})).status,404)
      const revokeKey=randomUUID(),revoke=(token,context,revision='1',key=randomUUID())=>req('POST','/access-grants/'+grant.body.id+'/revoke',{token,context,revision,key,payload:{reason:'Synthetic consent withdrawal'}})
      assert.equal((await revoke(clinicOwnerToken,ownerContext)).status,404)
      assert.equal((await revoke(reviewerToken,reviewerContext,'2')).status,412)
      const revoked=await revoke(reviewerToken,reviewerContext,'1',revokeKey)
      assert.equal(revoked.status,200,JSON.stringify(revoked.body))
      assert.deepEqual(await recover('reviewerRevokeGrant',revokeKey),{status:200,body:{state:'committed'}})
      const revokedReview=(await reviewList()).find(x=>x.id===reviewId);assert.equal(revokedReview.grant.state,'revoked');assert.equal(revokedReview.grant.canRevoke,false)
      assert.equal((await recover('verifyGrant',key)).status,404)
      assert.equal((await req('GET','/records/'+newRecord.id,{token:recipientToken,context:recipientContext})).status,404)
      assert.equal((await grantReq()).status,409)
      const rejectedAccount=await seed('Synthetic rejected reviewer recipient','fixture-rejected-review')
      const rejectedToken=(await login('fixture-rejected-review')).accessToken
      const rejectedInvite=await req('POST','/records/'+newRecord.id+'/access-invitations',{token:clinicOwnerToken,context:ownerContext,key:randomUUID(),payload:{recipient:'fixture-rejected-review',kind:'caregiver',actionIds:['patient.identity.read']}})
      assert.equal(rejectedInvite.status,200,JSON.stringify(rejectedInvite.body))
      assert.equal((await req('POST','/invitations/'+rejectedInvite.body.id+'/accept',{token:rejectedToken,key:randomUUID(),payload:{token:invitations.get(rejectedInvite.body.id).token}})).status,200)
      const rejectedReview=(await q('SELECT id FROM identity_link_review WHERE invitation_id=$1',[rejectedInvite.body.id])).rows[0].id
      const deniedProof=await approveFixture('identity_review',rejectedReview,rejectedAccount,reviewerId,false)
      assert.equal((await reviewList()).find(x=>x.id===rejectedReview).evidence.decision,'reject')
      const rejectedDecision=await req('POST','/identity-reviews/'+rejectedReview+'/decide',{token:reviewerToken,context:reviewerContext,key:randomUUID(),payload:{decision:'reject',evidenceRef:deniedProof,reason:'Synthetic rejected'}})
      assert.equal(rejectedDecision.status,200,JSON.stringify(rejectedDecision.body))
      assert.equal((await q('SELECT state FROM identity_link_review WHERE id=$1',[rejectedReview])).rows[0].state,'rejected')
      assert.equal((await grantReq({invitationId:rejectedInvite.body.id,reviewId:rejectedReview,actionIds:['patient.identity.read']})).status,422)
      assert.equal((await req('GET','/me/contexts',{token:rejectedToken})).body.items.length,0)
      const pendingInv=await req('POST',invitePath,{...issuer,key:randomUUID(),payload:{recipient:'fixture-b0806-pending',kind:'self',actionIds:['patient.identity.read']}})
      assert.equal(pendingInv.status,200);const cancelKey=randomUUID(),cancelPath='/invitations/'+pendingInv.body.id+'/revoke'
      assert.equal((await req('POST',cancelPath,{...reviewer,key:randomUUID(),payload:{reason:'issuer_cancelled'}})).status,404)
      assert.equal((await req('POST',cancelPath,{...issuer,key:cancelKey,payload:{reason:'issuer_cancelled'}})).status,200)
      assert.deepEqual(await recover('revokeInvitation',cancelKey,issuer),{status:200,body:{state:'committed'}})
      const after=(await req('GET',invitePath,issuer)).body.items.find(x=>x.id===pendingInv.body.id)
      assert.equal(after.state,'revoked');assert.equal(after.canRevoke,false)
      const sealed=randomUUID();assert.deepEqual(await recover('invitePatient',sealed,issuer),{status:200,body:{state:'sealed'}})
      assert.equal((await req('POST',invitePath,{...issuer,key:sealed,payload:{recipient:'fixture-b0806-sealed',kind:'caregiver',actionIds:['patient.identity.read']}})).status,409)

    })
    await t.test('B06-03b approval table, raw mutations and cross-RPC calls inaccessible to runtime',async()=>{
      for (const client of [identity,tenant]){
        for (const query of ['SELECT * FROM arama.synthetic_approval','SELECT * FROM arama.onboarding_request',"INSERT INTO arama.synthetic_approval(purpose,target_id,subject_id,reviewer_id,allow,expires_at) VALUES('onboarding',gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),true,now())","SELECT arama.b603b_evidence('onboarding',gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),true,NULL)"])
          await assert.rejects(()=>client.query(query),e=>e.code==='42501')
      }
      await assert.rejects(()=>identity.query("SELECT arama.b603b_tenant('team','\\x00'::bytea,$1,'{}',$2)",[ownerContext,randomUUID()]),e=>e.code==='42501')
      await assert.rejects(()=>tenant.query("SELECT arama.b603b_identity('readOnboarding','\\x00'::bytea,'{}',$1)",[randomUUID()]),e=>e.code==='42501')
    })
    await t.test('profile self-update and site-bound catalog: eligibility, duration policy and scope',async()=>{
      const profilePath='/practitioners/'+profileId
      const clinician={token:applicantToken,context:teamContext}
      const clinicManager={token:clinicOwnerToken,context:ownerContext}
      assert.equal((await req('GET',profilePath,clinicManager)).status,200)
      assert.equal((await req('GET',profilePath,{token:managerToken.accessToken,context:manager.context})).status,404)
      const own=await req('GET','/me/practitioner-profile',clinician)
      assert.equal(own.status,200,JSON.stringify(own.body));assert.equal(own.body.id,profileId)
      assert.equal((await req('GET','/me/practitioner-profile',clinicManager)).status,404)
      const patchProfile={profession:'occupational_therapy',specialties:['Synthetic sensory support']}
      assert.equal((await req('PATCH',profilePath,{...clinicManager,key:randomUUID(),revision:'1',payload:patchProfile})).status,404)
      assert.equal((await req('PATCH',profilePath,{...clinician,key:randomUUID(),revision:'1',payload:{...patchProfile,profession:'unverified_other'}})).status,422)
      const profileKey=randomUUID(),profile=await req('PATCH',profilePath,{...clinician,key:profileKey,revision:'1',payload:patchProfile})
      assert.equal(profile.status,200,JSON.stringify(profile.body));assert.equal(profile.body.revision,'2')
      const recover=(commandKind,clientKey,who=clinician)=>req('POST','/operations/recovery',{...who,payload:{commandKind,clientKey}})
      assert.deepEqual((await recover('updateProfile',profileKey)).body,{state:'committed'})
      assert.equal((await recover('updateProfile',profileKey,clinicManager)).status,404)
      const profileSeal=randomUUID();assert.deepEqual((await recover('updateProfile',profileSeal)).body,{state:'sealed'})
      assert.equal((await req('PATCH',profilePath,{...clinician,key:profileSeal,revision:'2',payload:patchProfile})).status,409)
      assert.equal((await req('PATCH',profilePath,{...clinician,key:randomUUID(),revision:'1',payload:patchProfile})).status,412)
      assert.deepEqual((await req('GET',profilePath,clinicManager)).body.specialties,patchProfile.specialties)
      assert(!('personId' in profile.body))
      const catalogPath='/sites/'+newSite+'/services',payload={name:'Synthetic OT service',category:'OT',modality:'in_person',durationsMinutes:[30,45,60,90]}
      const create=(payload,key=randomUUID(),actor=clinicManager)=>req('POST',catalogPath,{...actor,key,payload})
      assert.equal((await create({...payload,durationsMinutes:[20]})).status,422)
      assert.equal((await create({...payload,durationsMinutes:[30,30]})).status,400)
      assert.equal((await create(payload,randomUUID(),clinician)).status,404)
      assert.equal((await create(payload,randomUUID(),{token:managerToken.accessToken,context:manager.context})).status,404)
      const key=randomUUID(),service=await create(payload,key)
      assert.equal(service.status,200,JSON.stringify(service.body))
      assert.deepEqual((await create(payload,key)).body,service.body)
      assert.deepEqual((await recover('createService',key,clinicManager)).body,{state:'committed'})
      const page=await req('GET',catalogPath,clinicManager)
      assert.equal(page.status,200,JSON.stringify(page.body));assert.deepEqual(page.body.items,[service.body])
      assert.equal((await req('GET',catalogPath,{token:managerToken.accessToken,context:manager.context})).status,404)
      const rename=(data,revision='1',key=randomUUID())=>req('PATCH','/services/'+service.body.id,{...clinicManager,key,revision,payload:data})
      assert.equal((await rename({durationsMinutes:[20]})).status,422)
      const deactivated=await rename({active:false});assert.equal(deactivated.status,200,JSON.stringify(deactivated.body));assert.equal(deactivated.body.active,false)
      assert.equal((await req('GET',catalogPath,clinicManager)).body.items.length,0)
      assert.equal((await req('GET',catalogPath+'/admin',clinicManager)).body.items[0].active,false)
      const renameKey=randomUUID(),renamed=await rename({name:'Renamed synthetic service',active:true,durationsMinutes:[30,45,60,90]},'2',renameKey)
      assert.equal(renamed.status,200,JSON.stringify(renamed.body));assert.equal(renamed.body.revision,'3')
      assert.deepEqual((await recover('updateService',renameKey,clinicManager)).body,{state:'committed'})
      assert.equal((await rename({name:'stale'})).status,412)
      const provider={siteId:newSite,membershipId:teamMember,practitionerId:profileId,startsAt:new Date().toISOString()}
      const bind=(payload,key=randomUUID())=>req('POST','/services/'+service.body.id+'/providers',{...clinicManager,key,payload})
      assert.equal((await bind({...provider,siteId:clinicSite})).status,404)
      assert.equal((await bind({...provider,membershipId:randomUUID()})).status,404)
      const candidatePath='/services/'+service.body.id+'/provider-candidates'
      const candidates=await req('GET',candidatePath,clinicManager)
      assert.equal(candidates.status,200,JSON.stringify(candidates.body))
      assert(candidates.body.items.some(x=>x.id===teamMember&&x.practitionerId===profileId))
      assert.equal((await req('GET',candidatePath,clinician)).status,404)
      assert.equal((await req('GET',candidatePath,{token:managerToken.accessToken,context:manager.context})).status,404)
      const bindKey=randomUUID(),assigned=await bind(provider,bindKey)
      assert.equal(assigned.status,200,JSON.stringify(assigned.body))
      assert.deepEqual((await bind(provider,bindKey)).body,assigned.body)
      assert.equal((await bind(provider)).status,409)
      assert.deepEqual((await recover('assignProvider',bindKey,clinicManager)).body,{state:'committed'})
      assert.notDeepEqual((await recover('assignProvider',bindKey,clinician)).body,{state:'committed'})
      assert(!(await req('GET',candidatePath,clinicManager)).body.items.some(x=>x.id===teamMember))
      const sealedBind=randomUUID()
      assert.deepEqual((await recover('assignProvider',sealedBind,clinicManager)).body,{state:'sealed'})
      assert.equal((await bind(provider,sealedBind)).status,409)
      // Provider assignment is scheduling eligibility, not permission to read the case.
      assert.equal((await req('GET','/cases/'+newCase.id,clinician)).status,404)
      const privateOwner={token:therapist.accessToken,context:privateContext}
      const privateService=await req('POST','/sites/'+privateSite+'/services',{...privateOwner,key:randomUUID(),payload:{...payload,name:'Private service'}})
      assert.equal(privateService.status,200,JSON.stringify(privateService.body))
      assert.equal((await req('GET','/sites/'+privateSite+'/services',clinicManager)).status,404)
      for (const client of [identity,tenant])for (const table of ['site_service','service_offering','service_provider_assignment','practitioner_profile'])
        await assert.rejects(()=>client.query('SELECT * FROM arama.'+table),e=>e.code==='42501')
    })
    await t.test('B06-04a booking: atomic cross-workspace capacity, shift impact, masked conflict and history',async()=>{
      const privateActor={token:therapist.accessToken,context:privateContext}, managerActor={token:clinicOwnerToken,context:ownerContext}
      const p=(await q('SELECT pp.id FROM practitioner_profile pp JOIN account a ON a.person_id=pp.person_id WHERE a.id=$1',[therapistAccount])).rows[0].id
      const privateMember=(await q('SELECT membership_id FROM actor_context WHERE id=$1',[privateContext])).rows[0].membership_id
      await seed('Synthetic scheduler reception','fixture-schedule-reception')
      const schedulingReception=(await login('fixture-schedule-reception')).accessToken
      const receptionInvite=await req('POST','/workspaces/'+newClinic+'/invitations',{...managerActor,key:randomUUID(),payload:{recipient:'fixture-schedule-reception',role:'R',siteIds:[newSite],actionIds:['workspace.read','patient.identity.read','schedule.agenda.read','schedule.availability.preview','appointment.create','appointment.confirm','appointment.cancel_scope']}})
      assert.equal(receptionInvite.status,200,JSON.stringify(receptionInvite.body))
      assert.equal((await req('POST','/invitations/'+receptionInvite.body.id+'/accept',{token:schedulingReception,key:randomUUID(),payload:{token:invitations.get(receptionInvite.body.id).token}})).status,200)
      const receptionContexts=await req('GET','/me/contexts',{token:schedulingReception})
      const receptionActor={token:schedulingReception,context:receptionContexts.body.items.find(c=>c.workspaceId===newClinic).id}
      financeReception=receptionActor

      const invite=await req('POST','/workspaces/'+newClinic+'/invitations',{...managerActor,key:randomUUID(),payload:{recipient:'fixture-therapist',role:'T',siteIds:[newSite],actionIds:['workspace.read','schedule.agenda.read','schedule.availability.preview']}})
      assert.equal(invite.status,200,JSON.stringify(invite.body))
      const accepted=await req('POST','/invitations/'+invite.body.id+'/accept',{token:therapist.accessToken,key:randomUUID(),payload:{token:invitations.get(invite.body.id).token}})
      assert.equal(accepted.status,200,JSON.stringify(accepted.body))
      const clinicMember=(await q("SELECT id FROM membership WHERE workspace_id=$1 AND account_id=$2 AND state='active'",[newClinic,therapistAccount])).rows[0].id
      const privateService=(await q('SELECT service_id FROM site_service WHERE site_id=$1',[privateSite])).rows[0].service_id
      const clinicService=(await q('SELECT service_id FROM site_service WHERE site_id=$1',[newSite])).rows[0].service_id
      for(const [actor,siteId,membershipId,serviceId] of [[privateActor,privateSite,privateMember,privateService],[managerActor,newSite,clinicMember,clinicService]]){
        const result=await req('POST','/services/'+serviceId+'/providers',{...actor,key:randomUUID(),payload:{siteId,membershipId,practitionerId:p,startsAt:new Date().toISOString()}})
        assert.equal(result.status,200,JSON.stringify(result.body))
      }
      const future=new Date(Date.now()+7*86400000),date=future.toISOString().slice(0,10),weekday=future.getUTCDay()||7
      const zone='Asia/Tehran',time=(day,hour)=>new Date(day+'T'+hour+':00+03:30').toISOString()
      const later=(n)=>new Date(future.getTime()+n*86400000).toISOString().slice(0,10)
      const shift={practitionerId:p,weekday,localStart:'08:00',localEnd:'16:00',effectiveFrom:date}
      let shiftId
      for(const [actor,siteId] of [[privateActor,privateSite],[managerActor,newSite]]){
        const r=await req('POST','/sites/'+siteId+'/shifts',{...actor,key:randomUUID(),payload:shift})
        assert.equal(r.status,200,JSON.stringify(r.body)); if(siteId===privateSite)shiftId=r.body.id
      }
      assert((await req('GET','/sites/'+privateSite+'/shifts',{...privateActor})).body.items.some(x=>x.id===shiftId))
      const payload=(siteId,recordId,serviceId,localTime,localDate=date)=>({siteId,recordId,serviceId,practitionerId:p,slot:{localDate,localTime,timezone:zone,startsAt:time(localDate,localTime),durationMinutes:45}})
      const privateBooking=payload(privateSite,record.id,privateService,'09:00'),clinicBooking=payload(newSite,newRecord.id,clinicService,'09:00')
      const book=(actor,payload,key=randomUUID())=>req('POST','/appointments',{...actor,key,payload})
      assert.equal((await book(managerActor,privateBooking)).status,404)
      assert.equal((await book({token:applicantToken,context:teamContext},clinicBooking)).status,404)
      assert.equal((await book(privateActor,{...privateBooking,slot:{...privateBooking.slot,startsAt:time(date,'10:00')}})).status,422)
      const preview=(actor,payload)=>req('POST','/availability/preview',{...actor,payload:{siteId:payload.siteId,recordId:payload.recordId,practitionerId:p,serviceId:payload.serviceId,from:date,to:date,durationMinutes:45}})
      const beforePreview=await preview(privateActor,privateBooking);assert.equal(beforePreview.body.advisory,true);assert(beforePreview.body.windows.some(x=>Date.parse(x.startsAt)===Date.parse(time(date,'09:00'))))
      const keys=[randomUUID(),randomUUID()], attempts=await Promise.all([book(privateActor,privateBooking,keys[0]),book(receptionActor,clinicBooking,keys[1])])
      assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409],JSON.stringify(attempts))
      const failed=attempts.find(r=>r.status===409);assert.equal(failed.body.code,'slot_unavailable');assert(!JSON.stringify(failed.body).includes(record.id))
      const win=attempts.findIndex(r=>r.status===200),winner=attempts[win].body.items[0],actor=[privateActor,receptionActor][win],original=[privateBooking,clinicBooking][win]
      assert.equal((await book(actor,original,keys[win])).body.items[0].id,winner.id)
      assert.equal((await q('SELECT count(*)::int n FROM occupancy WHERE appointment_id=$1',[winner.id])).rows[0].n,2)
      const loserPreview=await preview([managerActor,privateActor][win],[clinicBooking,privateBooking][win]);assert.equal(loserPreview.status,200,JSON.stringify(loserPreview.body));assert(!loserPreview.body.windows.some(x=>Date.parse(x.startsAt)===Date.parse(time(date,'09:00'))))
      const privateBlock=await req('POST','/me/private-blocks',{...privateActor,key:randomUUID(),payload:{startsAt:time(date,'11:00'),endsAt:time(date,'11:45')}})
      assert.equal(privateBlock.status,200,JSON.stringify(privateBlock.body));assert.equal((await book(managerActor,payload(newSite,newRecord.id,clinicService,'11:00'))).body.code,'slot_unavailable')
      // Third weekly occurrence conflicts; earlier generated occurrences and charges roll back.
      assert.equal((await req('POST','/me/private-blocks',{...privateActor,key:randomUUID(),payload:{startsAt:time(later(14),'12:00'),endsAt:time(later(14),'12:45')}})).status,200)
      const before=(await q('SELECT count(*)::int n FROM appointment')).rows[0].n
      const series=await book(managerActor,{...payload(newSite,newRecord.id,clinicService,'12:00'),recurrence:{kind:'weekly',count:3}})
      assert.equal(series.status,409,JSON.stringify(series.body));assert.equal((await q('SELECT count(*)::int n FROM appointment')).rows[0].n,before)
      const successful=await book(privateActor,{...payload(privateSite,record.id,privateService,'13:00'),recurrence:{kind:'weekly',count:2}})
      assert.equal(successful.status,200,JSON.stringify(successful.body));assert.equal(successful.body.items.length,2)
      const impact=await req('PATCH','/shifts/'+shiftId,{...privateActor,key:randomUUID(),revision:'1',payload:{...shift,localEnd:'12:00'}})
      assert.equal(impact.status,409,JSON.stringify(impact.body))
      const confirm=await req('POST','/appointments/'+winner.id+'/confirm',{...actor,key:randomUUID(),revision:'1',payload:{}})
      assert.equal(confirm.status,200,JSON.stringify(confirm.body));assert.equal(confirm.body.state,'confirmed')
      const cancel=await req('POST','/appointments/'+winner.id+'/cancel',{...actor,key:randomUUID(),revision:'2',payload:{scope:'one',reason:'patient_request'}})
      assert.equal(cancel.status,200,JSON.stringify(cancel.body));assert.equal(cancel.body.items[0].state,'canceled')
      assert.equal((await q('SELECT count(*)::int n FROM occupancy WHERE appointment_id=$1',[winner.id])).rows[0].n,0)
      assert.equal((await q('SELECT count(*)::int n FROM appointment_event WHERE appointment_id=$1',[winner.id])).rows[0].n,3)
      // Two providers may work concurrently, but a verified canonical subject
      // shared between workspaces cannot be double-booked. Identity linking itself remains gated.
      const sameSubject=(await q('SELECT subject_id FROM patient_record WHERE id=$1',[record.id])).rows[0].subject_id
      const linked=await ins("INSERT INTO patient_record(workspace_id,subject_id,display_name,search_key,created_by,state) VALUES($1,$2,'Synthetic linked subject','synthetic linked subject',$3,'active')",[newClinic,sameSubject,clinicOwner])
      await q("INSERT INTO patient_site_access(workspace_id,record_id,site_id,reason) VALUES($1,$2,$3,'registration')",[newClinic,linked,newSite])
      assert.equal((await req('POST','/sites/'+newSite+'/shifts',{...managerActor,key:randomUUID(),payload:{...shift,practitionerId:profileId}})).status,200)
      const subjectConflict=await book(managerActor,{...payload(newSite,linked,clinicService,'13:00'),practitionerId:profileId})
      assert.equal(subjectConflict.body.code,'slot_unavailable')
      const different=await book(managerActor,{...payload(newSite,newRecord.id,clinicService,'13:00'),practitionerId:profileId})
      assert.equal(different.status,200,JSON.stringify(different.body))
      // Travel policies are seeded by the disposable harness; mutation remains gated.
      await q('INSERT INTO travel_policy(workspace_id,site_id,buffer_minutes) VALUES($1,$2,15)',[practice.id,privateSite])
      assert.equal((await book(managerActor,payload(newSite,newRecord.id,clinicService,'13:45'))).body.code,'slot_unavailable')
      const travelOk=await book(managerActor,payload(newSite,newRecord.id,clinicService,'14:00'))
      assert.equal(travelOk.status,200,JSON.stringify(travelOk.body))
      const exceptionConflict=await req('POST','/sites/'+privateSite+'/availability-exceptions',{...privateActor,key:randomUUID(),payload:{practitionerId:p,kind:'leave',startsAt:time(date,'13:00'),endsAt:time(date,'14:00')}})
      assert.equal(exceptionConflict.body.code,'slot_unavailable')
      const exception=await req('POST','/sites/'+privateSite+'/availability-exceptions',{...privateActor,key:randomUUID(),payload:{practitionerId:p,kind:'break',startsAt:time(date,'15:00'),endsAt:time(date,'15:45')}})
      assert.equal(exception.status,200,JSON.stringify(exception.body));assert.equal((await book(privateActor,payload(privateSite,record.id,privateService,'15:00'))).body.code,'slot_unavailable')
      // B06-04c previews are scoped and writes revalidate the current commitments.
      const shiftPreview=await req('POST','/shifts/'+shiftId+'/impact',{...privateActor,payload:{...shift,localEnd:'12:00',revision:'1'}})
      assert.equal(shiftPreview.status,200,JSON.stringify(shiftPreview.body));assert.equal(shiftPreview.body.canApply,false)
      assert.deepEqual(shiftPreview.body.appointmentIds.sort(),successful.body.items.map(x=>x.id).sort())
      assert.equal((await req('POST','/shifts/'+shiftId+'/impact',{...managerActor,payload:{...shift,localEnd:'12:00',revision:'1'}})).status,404)
      const shiftExtension=await req('POST','/shifts/'+shiftId+'/impact',{...privateActor,payload:{...shift,localEnd:'16:30',revision:'1'}})
      assert.equal(shiftExtension.status,200,JSON.stringify(shiftExtension.body));assert.equal(shiftExtension.body.canApply,true)
      const shiftChangeKey=randomUUID()
      const extended=await req('PATCH','/shifts/'+shiftId,{...privateActor,key:shiftChangeKey,revision:'1',payload:{...shift,localEnd:'16:30'}})
      assert.equal(extended.status,200,JSON.stringify(extended.body));assert.equal(extended.body.revision,'2')
      const shiftRecovery=await req('POST','/operations/recovery',{...privateActor,payload:{clientKey:shiftChangeKey,commandKind:'schShiftUpdate'}})
      assert.deepEqual(shiftRecovery,{status:200,body:{state:'committed'}})
      const blockedKey=randomUUID()
      assert.deepEqual((await req('POST','/operations/recovery',{...privateActor,payload:{clientKey:blockedKey,commandKind:'schShiftUpdate'}})).body,{state:'sealed'})
      assert.equal((await req('PATCH','/shifts/'+shiftId,{...privateActor,key:blockedKey,revision:'2',payload:{...shift,localEnd:'17:00'}})).status,409)
      assert.equal((await req('POST','/shifts/'+shiftId+'/impact',{...privateActor,payload:{...shift,localEnd:'12:00',revision:'1'}})).status,412)
      // Exception editing and revocation are revisioned and cannot remove capacity supporting a commitment.
      const changeException=(data,revision='1',key=randomUUID())=>req('PATCH','/availability-exceptions/'+exception.body.id,{...privateActor,key,revision,payload:data})
      const invalidException={kind:'leave',startsAt:time(date,'13:00'),endsAt:time(date,'14:00')}
      assert.equal((await changeException(invalidException)).status,409)
      const validException={kind:'break',startsAt:time(date,'15:15'),endsAt:time(date,'15:45')},exKey=randomUUID()
      const edited=await changeException(validException,'1',exKey)
      assert.equal(edited.status,200,JSON.stringify(edited.body));assert.equal(edited.body.revision,'2')
      assert.deepEqual(await req('POST','/operations/recovery',{...privateActor,payload:{clientKey:exKey,commandKind:'schExceptionUpdate'}}),{status:200,body:{state:'committed'}})
      assert.deepEqual((await changeException(validException,'1',exKey)).body,edited.body)
      assert.equal((await changeException(validException,'1')).status,412)
      assert.equal((await req('GET','/sites/'+privateSite+'/availability-exceptions',privateActor)).body.items[0].revision,'2')
      assert.equal((await req('POST','/availability-exceptions/'+exception.body.id+'/revoke',{...privateActor,key:randomUUID(),revision:'2',payload:{}})).status,200)
      const overrideDay=later(1),override=await req('POST','/sites/'+privateSite+'/availability-exceptions',{...privateActor,key:randomUUID(),payload:{practitionerId:p,kind:'override',startsAt:time(overrideDay,'09:00'),endsAt:time(overrideDay,'11:00')}})
      assert.equal(override.status,200,JSON.stringify(override.body))
      const overrideBooking=await book(privateActor,payload(privateSite,record.id,privateService,'09:00',overrideDay))
      assert.equal(overrideBooking.status,200,JSON.stringify(overrideBooking.body))
      const revokeOverride=()=>req('POST','/availability-exceptions/'+override.body.id+'/revoke',{...privateActor,key:randomUUID(),revision:'1',payload:{}})
      assert.equal((await revokeOverride()).status,409)
      assert.equal((await req('POST','/appointments/'+overrideBooking.body.items[0].id+'/cancel',{...privateActor,key:randomUUID(),revision:'1',payload:{scope:'one',reason:'patient_request'}})).status,200)
      assert.equal((await revokeOverride()).status,200)
      // Private block edit conflict rolls back deletion of its old occupancy; no clinic access.
      const editBlock=(data,revision='1',key=randomUUID(),actor=privateActor)=>req('PATCH','/me/private-blocks/'+privateBlock.body.id,{...actor,key,revision,payload:data})
      assert.equal((await editBlock({startsAt:time(date,'13:00'),endsAt:time(date,'13:45')})).status,409)
      assert.equal((await q('SELECT count(*)::int n FROM occupancy WHERE private_block_id=$1',[privateBlock.body.id])).rows[0].n,1)
      const blockPayload={startsAt:time(date,'11:15'),endsAt:time(date,'12:00')},blockKey=randomUUID()
      assert.equal((await editBlock(blockPayload,'1',randomUUID(),managerActor)).status,404)
      const updatedBlock=await editBlock(blockPayload,'1',blockKey)
      assert.equal(updatedBlock.status,200,JSON.stringify(updatedBlock.body));assert.equal(updatedBlock.body.revision,'2')
      assert.deepEqual(await req('POST','/operations/recovery',{...privateActor,payload:{clientKey:blockKey,commandKind:'schBlockUpdate'}}),{status:200,body:{state:'committed'}})
      assert.equal((await req('POST','/operations/recovery',{...managerActor,payload:{clientKey:blockKey,commandKind:'schBlockUpdate'}})).status,404)
      assert.deepEqual((await editBlock(blockPayload,'1',blockKey)).body,updatedBlock.body)
      assert.equal((await req('GET','/me/private-blocks',managerActor)).status,404)
      assert.equal((await req('GET','/me/private-blocks',privateActor)).body.items.some(x=>x.id===privateBlock.body.id),true)
      const sealedBlockKey=randomUUID()
      assert.deepEqual(await req('POST','/operations/recovery',{...privateActor,payload:{clientKey:sealedBlockKey,commandKind:'schBlockUpdate'}}),{status:200,body:{state:'sealed'}})
      assert.equal((await editBlock(blockPayload,'2',sealedBlockKey)).status,409)
      const revokeBlock=await req('POST','/me/private-blocks/'+privateBlock.body.id+'/revoke',{...privateActor,key:randomUUID(),revision:'2',payload:{}})
      assert.equal(revokeBlock.status,200,JSON.stringify(revokeBlock.body));assert.equal((await q('SELECT count(*)::int n FROM occupancy WHERE private_block_id=$1',[privateBlock.body.id])).rows[0].n,0)
      // Travel version update can expose only the local affected appointment, never the foreign pair.
      const tp=await req('GET','/sites/'+privateSite+'/travel-policy',privateActor)
      assert.equal(tp.status,200,JSON.stringify(tp.body));assert.equal(tp.body.effectiveBufferMinutes,15)
      const travelImpact=await req('POST','/sites/'+privateSite+'/travel-policy/impact',{...privateActor,payload:{bufferMinutes:30}})
      assert.equal(travelImpact.status,200,JSON.stringify(travelImpact.body));assert.equal(travelImpact.body.canApply,false)
      assert(travelImpact.body.appointmentIds.includes(successful.body.items[0].id));assert(!JSON.stringify(travelImpact.body).includes(travelOk.body.items[0].id))
      const travelChange=(bufferMinutes,key=randomUUID())=>req('PATCH','/travel-policies/'+tp.body.policy.id,{...privateActor,key,revision:'1',payload:{bufferMinutes}})
      assert.equal((await travelChange(30)).status,409)
      const versionKey=randomUUID(),versioned=await travelChange(10,versionKey)
      assert.equal(versioned.status,200,JSON.stringify(versioned.body));assert.notEqual(versioned.body.id,tp.body.policy.id)
      assert.deepEqual((await travelChange(10,versionKey)).body,versioned.body)
      assert.equal((await req('GET','/sites/'+privateSite+'/travel-policy',managerActor)).status,404)
      // Service/provider impact blocks changing confirmed future commitments.
      const catalog=(await req('GET','/sites/'+newSite+'/services',managerActor)).body.items[0]
      const serviceImpact=await req('POST','/services/'+clinicService+'/impact',{...managerActor,payload:{revision:catalog.revision,durationsMinutes:[30]}})
      assert.equal(serviceImpact.status,200,JSON.stringify(serviceImpact.body));assert.equal(serviceImpact.body.canApply,false);assert(serviceImpact.body.appointmentIds.includes(different.body.items[0].id))
      const editService=(data,revision=catalog.revision)=>req('PATCH','/services/'+clinicService,{...managerActor,key:randomUUID(),revision,payload:data})
      assert.equal((await editService({active:false})).status,409)
      const compatible=await editService({durationsMinutes:[30,45]});assert.equal(compatible.status,200,JSON.stringify(compatible.body))
      const providers=await req('GET','/services/'+clinicService+'/providers',managerActor)
      assert.equal(providers.status,200,JSON.stringify(providers.body))
      const activeProvider=providers.body.items.find(x=>x.practitionerId===profileId)
      const providerImpact=await req('POST','/service-providers/'+activeProvider.id+'/revoke-impact',{...managerActor,payload:{revision:activeProvider.revision}})
      assert.equal(providerImpact.status,200,JSON.stringify(providerImpact.body));assert.equal(providerImpact.body.canApply,false)
      assert.equal((await req('POST','/service-providers/'+activeProvider.id+'/revoke',{...managerActor,key:randomUUID(),revision:activeProvider.revision,payload:{}})).status,409)
      // Existing reception gets explicit site-scoped grant, then immediate revocation.
      const receptionMember=(await q('SELECT membership_id FROM actor_context WHERE id=$1',[receptionActor.context])).rows[0].membership_id
      const permissions=(data,revision='1',key=randomUUID())=>req('POST','/memberships/'+receptionMember+'/permissions',{...managerActor,key,revision,payload:{siteIds:[newSite],reason:'Synthetic schedule administration',...data}})
      assert.equal((await permissions({grantActionIds:['appointment.clinical.start']})).status,422)
      assert.equal((await req('GET','/booking-requests?siteId='+newSite,receptionActor)).status,404)
      const permissionKey=randomUUID()
      const granted=await permissions({grantActionIds:['booking_request.read']},'1',permissionKey);assert.equal(granted.status,200,JSON.stringify(granted.body))
      assert.deepEqual(await req('POST','/operations/recovery',{...managerActor,payload:{clientKey:permissionKey,commandKind:'membershipPermissions'}}),{status:200,body:{state:'committed'}})
      assert.equal((await req('POST','/operations/recovery',{...receptionActor,payload:{clientKey:permissionKey,commandKind:'membershipPermissions'}})).status,404)
      const sealedPermission=randomUUID()
      assert.deepEqual((await req('POST','/operations/recovery',{...managerActor,payload:{clientKey:sealedPermission,commandKind:'membershipPermissions'}})).body,{state:'sealed'})
      assert.equal((await permissions({revokeActionIds:['booking_request.read']},'2',sealedPermission)).status,409)
      assert.equal((await req('GET','/booking-requests?siteId='+newSite,receptionActor)).status,200)
      assert.equal((await permissions({revokeActionIds:['booking_request.read']},'2')).status,200)
      assert.equal((await req('GET','/booking-requests?siteId='+newSite,receptionActor)).status,404)
      const membershipRevokeKey=randomUUID()
      const rv=await req('POST','/memberships/'+clinicMember+'/revoke',{...managerActor,key:membershipRevokeKey,revision:'1',payload:{reason:'relationship_ended'}})
      assert.equal(rv.status,200,JSON.stringify(rv.body))
      assert.deepEqual(await req('POST','/operations/recovery',{...managerActor,payload:{clientKey:membershipRevokeKey,commandKind:'revokeMembership'}}),{status:200,body:{state:'committed'}})
      assert.equal((await q("SELECT revision::text FROM service_provider_assignment WHERE membership_id=$1 AND site_id=$2 AND revoked_at IS NOT NULL",[clinicMember,newSite])).rows[0].revision,'2')
      assert.equal((await book(managerActor,payload(newSite,newRecord.id,clinicService,'15:00'))).status,404)
      const old=travelOk.body.items[0]
      assert.equal((await q('SELECT state FROM appointment WHERE id=$1',[old.id])).rows[0].state,'scheduled')
      assert.equal((await q('SELECT count(*)::int n FROM occupancy WHERE appointment_id=$1',[old.id])).rows[0].n,2)
      assert.equal((await req('POST','/appointments/'+old.id+'/confirm',{...managerActor,key:randomUUID(),revision:'1',payload:{}})).status,404)
      assert.equal((await req('POST','/appointments/'+old.id+'/cancel',{...managerActor,key:randomUUID(),revision:'1',payload:{scope:'one',reason:'provider_unavailable'}})).status,200)
      assert.equal((await q("SELECT count(*)::int n FROM visit_charge WHERE appointment_id=$1 AND state='needs_policy' AND base_minor IS NULL",[old.id])).rows[0].n,1)
      const agenda=await req('GET','/agenda?from='+date+'&to='+date,managerActor);assert.equal(agenda.status,200,JSON.stringify(agenda.body));assert(!JSON.stringify(agenda.body).includes(record.id))
      for(const client of [identity,tenant])for(const table of ['appointment','occupancy','private_block','resource_guard'])await assert.rejects(()=>client.query('SELECT * FROM arama.'+table),e=>e.code==='42501')
      await assert.rejects(()=>tenant.query("SELECT arama.b604_available(NULL,NULL,NULL,now(),now(),'UTC','online')"),e=>e.code==='42501')
    })
    await t.test('B06-04b series changes are atomic, revision checked and replay safe',async()=>{
      const actor={token:therapist.accessToken,context:privateContext}
      const rows=(await q("SELECT id,series_id,starts_at,local_date::text,revision::text FROM appointment WHERE workspace_id=$1 AND series_id IS NOT NULL ORDER BY starts_at",[practice.id])).rows
      assert.equal(rows.length,2)
      const [first,second]=rows
      const local=(date,hour)=>({localDate:date,localTime:hour,timezone:'Asia/Tehran',startsAt:new Date(date+'T'+hour+':00+03:30').toISOString(),durationMinutes:45})
      const block=await req('POST','/me/private-blocks',{...actor,key:randomUUID(),payload:{startsAt:local(second.local_date,'14:00').startsAt,endsAt:local(second.local_date,'14:45').startsAt}})
      assert.equal(block.status,200,JSON.stringify(block.body))
      const impact=(slot,seriesRevision='1',scope='all',who=actor)=>req('POST','/appointments/'+first.id+'/series-reschedule-impact',{...who,payload:{slot,scope,seriesRevision,revision:first.revision}})
      const blocked=await impact(local(first.local_date,'14:00'))
      assert.equal(blocked.status,200,JSON.stringify(blocked.body));assert.equal(blocked.body.canApply,false)
      assert.equal((await impact(local(first.local_date,'10:00'),'99')).status,412)
      assert.equal((await impact(local(first.local_date,'10:00'),'1','all',{token:clinicOwnerToken,context:ownerContext})).status,404)
      const reviewed=await impact(local(first.local_date,'10:00'))
      assert.equal(reviewed.status,200,JSON.stringify(reviewed.body));assert.equal(reviewed.body.canApply,true)
      assert.deepEqual(reviewed.body.items.map(x=>x.id),[first.id,second.id])
      assert.equal(Date.parse(reviewed.body.items[0].proposedStartsAt),Date.parse(local(first.local_date,'10:00').startsAt))
      const move=(slot,seriesRevision,key=randomUUID(),reviewedIds)=>req('POST','/appointments/'+first.id+'/reschedule',{...actor,key,revision:first.revision,payload:{scope:'all',slot,seriesRevision,...(reviewedIds?{reviewedIds}:{})}})
      assert.equal((await move(local(first.local_date,'10:00'),'1',randomUUID(),[first.id])).status,409)
      assert.equal((await move(local(first.local_date,'14:00'),'1')).status,409)
      assert.deepEqual((await q("SELECT revision::text FROM appointment WHERE series_id=$1 ORDER BY starts_at",[first.series_id])).rows.map(x=>x.revision),['1','1'])
      assert.equal((await move(local(first.local_date,'10:00'),'99')).status,412)
      const moveKey=randomUUID(),reviewedIds=reviewed.body.items.map(x=>x.id),moved=await move(local(first.local_date,'10:00'),'1',moveKey,reviewedIds)
      assert.equal(moved.status,200,JSON.stringify(moved.body))
      assert.equal(moved.body.items.length,2);assert.equal(moved.body.items[0].seriesRevision,'2')
      assert.deepEqual((await move(local(first.local_date,'10:00'),'1',moveKey,reviewedIds)).body,moved.body)
      const cancel=await req('POST','/appointments/'+second.id+'/cancel',{...actor,key:randomUUID(),revision:'2',payload:{scope:'later',seriesRevision:'2',reason:'patient_request'}})
      assert.equal(cancel.status,200,JSON.stringify(cancel.body));assert.deepEqual(cancel.body.items.map(x=>x.id),[second.id])
      assert.equal((await q("SELECT state FROM appointment WHERE id=$1",[first.id])).rows[0].state,'scheduled')
      assert.equal((await q("SELECT count(*)::int n FROM occupancy WHERE appointment_id=$1",[second.id])).rows[0].n,0)
    })
    await t.test('B06-04b reviewed caregiver schedule grant, request queue, approval and withdrawal',async()=>{
      const managerActor={token:clinicOwnerToken,context:ownerContext}
      const reviewer=(await q("SELECT c.id,c.account_id FROM actor_context c JOIN permission_grant g ON g.membership_id=c.membership_id WHERE c.workspace_id=$1 AND g.action_id='identity.link.review' AND c.account_id<>$2",[newClinic,clinicOwner])).rows[0]
      const reviewerToken=scheduleReviewerToken
      const reviewerActor={token:reviewerToken,context:reviewer.id}
      const recipientAccount=await seed('Synthetic scheduling caregiver','fixture-lifecycle-caregiver')
      const recipientToken=(await login('fixture-lifecycle-caregiver')).accessToken
      const actionIds=['patient.identity.read','schedule.agenda.read','schedule.availability.preview','booking_request.create','booking_request.read','booking_request.withdraw']
      const invite=await req('POST','/records/'+newRecord.id+'/access-invitations',{...managerActor,key:randomUUID(),payload:{recipient:'fixture-lifecycle-caregiver',kind:'caregiver',actionIds}})
      assert.equal(invite.status,200,JSON.stringify(invite.body))
      const accepted=await req('POST','/invitations/'+invite.body.id+'/accept',{token:recipientToken,key:randomUUID(),payload:{token:invitations.get(invite.body.id).token}})
      assert.equal(accepted.status,200,JSON.stringify(accepted.body))
      const reviewId=(await q('SELECT id FROM identity_link_review WHERE invitation_id=$1',[invite.body.id])).rows[0].id
      const evidenceRef=await approveFixture('identity_review',reviewId,recipientAccount,reviewer.account_id)
      const reviewed=await req('POST','/identity-reviews/'+reviewId+'/decide',{...reviewerActor,key:randomUUID(),payload:{decision:'approve',evidenceRef,reason:'Synthetic scheduling review'}})
      assert.equal(reviewed.status,200,JSON.stringify(reviewed.body))
      const grantPath='/records/'+newRecord.id+'/access-grants'
      assert.equal((await req('POST',grantPath,{...reviewerActor,key:randomUUID(),payload:{invitationId:invite.body.id,reviewId,actionIds:actionIds.slice(0,-1)}})).status,422)
      const granted=await req('POST',grantPath,{...reviewerActor,key:randomUUID(),payload:{invitationId:invite.body.id,reviewId,actionIds}})
      assert.equal(granted.status,200,JSON.stringify(granted.body))
      const context=(await req('GET','/me/contexts',{token:recipientToken})).body.items[0].id
      const patientActor={token:recipientToken,context}
      const serviceId=(await q('SELECT service_id FROM site_service WHERE site_id=$1',[newSite])).rows[0].service_id
      const date=new Date(Date.now()+7*86400000).toISOString().slice(0,10)
      const slot=(time)=>({localDate:date,localTime:time,timezone:'Asia/Tehran',startsAt:new Date(date+'T'+time+':00+03:30').toISOString(),durationMinutes:45})
      const window=(start,end)=>[{startsAt:slot(start).startsAt,endsAt:slot(end).startsAt}]
      const create=(payload,key=randomUUID())=>req('POST','/booking-requests',{...patientActor,key,payload:{siteId:newSite,recordId:newRecord.id,reason:'patient_request',...payload}})
      const wanted={kind:'new',serviceId,desiredWindows:window('10:00','10:45')}
      assert.equal((await create(wanted)).status,422)
      assert.equal((await req('GET','/me/booking-options',patientActor)).body.items.length,0)
      await q('INSERT INTO site_booking_request_policy(site_id,workspace_id,allow_new_requests) VALUES($1,$2,true)',[newSite,newClinic])
      const options=await req('GET','/me/booking-options?limit=1',patientActor)
      assert.equal(options.status,200);assert(options.body.items.some(x=>x.site.id===newSite&&x.service.id===serviceId))
      assert(!('patientDisplayName' in options.body.items[0])&&!('practitionerId' in options.body.items[0]))
      assert.equal((await req('GET','/me/booking-options',managerActor)).status,404)
      assert.equal((await req('POST','/appointments',{...patientActor,key:randomUUID(),payload:{siteId:newSite,recordId:newRecord.id,practitionerId:profileId,serviceId,slot:slot('10:00')}})).status,404)
      const preview=await req('POST','/availability/preview',{...patientActor,payload:{siteId:newSite,recordId:newRecord.id,practitionerId:profileId,serviceId,from:date,to:date,durationMinutes:45}})
      assert.equal(preview.status,200,JSON.stringify(preview.body));assert(preview.body.windows.some(x=>Date.parse(x.startsAt)===Date.parse(slot('10:00').startsAt)))
      // Explicit deterministic expiry, bounded site sweep, and lazy expiry
      // before a new request replaces an elapsed unique pending request.
      const elapsed=await create(wanted);assert.equal(elapsed.status,200,JSON.stringify(elapsed.body))
      const expire=(r,actor=patientActor,key=randomUUID())=>req('POST','/booking-requests/'+r.id+'/expire',{...actor,key,revision:r.revision,payload:{}})
      assert.equal((await expire(elapsed.body)).status,409)
      await q("UPDATE booking_request SET expires_at=now()-interval '1 second' WHERE id=$1",[elapsed.body.id])
      const due=await req('GET','/booking-requests/'+elapsed.body.id,patientActor);assert.equal(due.body.isDue,true)
      const expireKey=randomUUID(),expiredSingle=await expire(elapsed.body,patientActor,expireKey)
      assert.equal(expiredSingle.status,200,JSON.stringify(expiredSingle.body));assert.equal(expiredSingle.body.state,'expired')
      assert.deepEqual((await expire(elapsed.body,patientActor,expireKey)).body,expiredSingle.body)
      const dueBatch=await create(wanted);assert.equal(dueBatch.status,200,JSON.stringify(dueBatch.body))
      await q("UPDATE booking_request SET expires_at=now()-interval '1 second' WHERE id=$1",[dueBatch.body.id])
      const sweep=(actor,key=randomUUID())=>req('POST','/sites/'+newSite+'/booking-requests/expire',{...actor,key,payload:{limit:20}})
      assert.equal((await sweep(patientActor)).status,404)
      const sweepKeys=[randomUUID(),randomUUID()],sweeps=await Promise.all(sweepKeys.map(k=>sweep(managerActor,k)))
      assert(sweeps.every(x=>x.status===200),JSON.stringify(sweeps))
      assert.equal(sweeps.reduce((n,x)=>n+x.body.expiredCount,0),1)
      assert.deepEqual((await sweep(managerActor,sweepKeys[0])).body,sweeps[0].body)
      const stale=await create(wanted);assert.equal(stale.status,200,JSON.stringify(stale.body))
      await q("UPDATE booking_request SET expires_at=now()-interval '1 second' WHERE id=$1",[stale.body.id])
      const before=(await q('SELECT count(*)::int n FROM occupancy')).rows[0].n
      const newKey=randomUUID(),pending=await create(wanted,newKey)
      assert.equal(pending.status,200,JSON.stringify(pending.body));assert.equal(pending.body.state,'pending')
      assert.deepEqual((await create(wanted,newKey)).body,pending.body)
      assert.equal((await q('SELECT count(*)::int n FROM occupancy')).rows[0].n,before)
      assert.deepEqual((await req('GET','/booking-requests?state=pending',patientActor)).body.items.map(x=>x.id),[pending.body.id])
      assert.equal((await req('GET','/booking-requests/'+stale.body.id,patientActor)).body.state,'expired')
      assert.equal((await req('GET','/booking-requests?state=pending&siteId='+newSite,managerActor)).body.items[0].id,pending.body.id)
      const decide=(r,payload,key=randomUUID())=>req('POST','/booking-requests/'+r.id+'/decide',{...managerActor,key,revision:r.revision,payload})
      assert.equal((await decide(pending.body,{decision:'approve',practitionerId:profileId,slot:slot('09:00')})).status,422)
      const approveKeys=[randomUUID(),randomUUID()],approvePayload={decision:'approve',practitionerId:profileId,slot:slot('10:00')}
      const race=await Promise.all(approveKeys.map(k=>decide(pending.body,approvePayload,k)))
      assert.deepEqual(race.map(r=>r.status).sort(),[200,412],JSON.stringify(race))
      const winner=race.findIndex(r=>r.status===200),approved=race[winner],approveKey=approveKeys[winner]
      assert.equal(approved.body.state,'approved')
      assert.deepEqual((await decide(pending.body,{decision:'approve',practitionerId:profileId,slot:slot('10:00')},approveKey)).body,approved.body)
      const appointmentId=approved.body.resultAppointmentId
      const agenda=await req('GET','/agenda?from='+date+'&to='+date,patientActor)
      assert.equal(agenda.status,200,JSON.stringify(agenda.body));assert(agenda.body.items.some(x=>x.id===appointmentId));assert(!JSON.stringify(agenda.body).includes(record.id))
      const apiFor=who=>new AramaClient({kind:'native',origin:'http://127.0.0.1:'+handle.app.getHttpServer().address().port,allowInsecureLocal:true,getAccessToken:()=>who.token})
      const patientAgenda=await apiFor(patientActor).call('agenda',{contextId:patientActor.context,query:{from:date,to:date}})
      assert(patientAgenda.items.some(x=>x.id===appointmentId&&!('patientDisplayName' in x)))
      const clinicAgenda=await apiFor(managerActor).call('agenda',{contextId:managerActor.context,query:{from:date,to:date,siteId:newSite}})
      assert(clinicAgenda.items.some(x=>x.id===appointmentId&&typeof x.patientDisplayName==='string'))
      const reschedule=await create({kind:'reschedule',appointmentId,baseRevision:'1',desiredWindows:window('10:45','11:30')})
      assert.equal(reschedule.status,200,JSON.stringify(reschedule.body))
      assert.equal((await q('SELECT revision::text FROM appointment WHERE id=$1',[appointmentId])).rows[0].revision,'1')
      const rescheduled=await decide(reschedule.body,{decision:'approve',slot:slot('10:45')})
      assert.equal(rescheduled.status,200,JSON.stringify(rescheduled.body));assert.equal(rescheduled.body.resultAppointmentId,appointmentId)
      assert.equal((await q('SELECT starts_at FROM appointment WHERE id=$1',[appointmentId])).rows[0].starts_at.toISOString(),slot('10:45').startsAt)
      const obsolete=await create({kind:'cancel',appointmentId,baseRevision:'2'})
      assert.equal(obsolete.status,200,JSON.stringify(obsolete.body))
      assert.equal((await req('POST','/appointments/'+appointmentId+'/confirm',{...managerActor,key:randomUUID(),revision:'2',payload:{}})).status,200)
      const expired=await req('GET','/booking-requests/'+obsolete.body.id,patientActor);assert.equal(expired.status,200,JSON.stringify(expired.body));assert.equal(expired.body.state,'expired')
      const cancellation={kind:'cancel',appointmentId,baseRevision:'3'}
      const cancel=await create(cancellation)
      assert.equal(cancel.status,200,JSON.stringify(cancel.body))
      const rejected=await decide(cancel.body,{decision:'reject',reason:'other'})
      assert.equal(rejected.status,200,JSON.stringify(rejected.body));assert.equal(rejected.body.state,'rejected')
      const again=await create(cancellation);assert.equal(again.status,200,JSON.stringify(again.body))
      const withdrawn=await req('POST','/booking-requests/'+again.body.id+'/withdraw',{...patientActor,key:randomUUID(),revision:'1',payload:{}})
      assert.equal(withdrawn.status,200,JSON.stringify(withdrawn.body));assert.equal(withdrawn.body.state,'withdrawn')
      const final=await create(cancellation);assert.equal(final.status,200,JSON.stringify(final.body))
      const canceled=await decide(final.body,{decision:'approve'})
      assert.equal(canceled.status,200,JSON.stringify(canceled.body));assert.equal(canceled.body.state,'approved')
      assert.equal((await q("SELECT state FROM appointment WHERE id=$1",[appointmentId])).rows[0].state,'canceled')
      assert.equal((await q("SELECT count(*)::int n FROM occupancy WHERE appointment_id=$1",[appointmentId])).rows[0].n,0)
      assert.equal((await req('POST','/access-grants/'+granted.body.id+'/revoke',{...reviewerActor,key:randomUUID(),revision:'1',payload:{reason:'Synthetic consent withdrawal'}})).status,200)
      assert.equal((await req('GET','/booking-requests',patientActor)).status,404)
      for(const client of [identity,tenant]) for(const table of ['booking_request','booking_decision','clinical_encounter','attendance_event','schedule_operation_item','site_booking_request_policy']) await assert.rejects(()=>client.query('SELECT * FROM arama.'+table),e=>e.code==='42501')
      await assert.rejects(()=>tenant.query("SELECT arama.b604_schedule('schAgenda',NULL,NULL,'{}',NULL)"),e=>e.code==='42501')
    })
    await t.test('B06-04b clinical start and completion require assigned treating practitioner',async()=>{
      const actor={token:therapist.accessToken,context:privateContext},managerActor={token:clinicOwnerToken,context:ownerContext}
      const p=(await q('SELECT pp.id FROM practitioner_profile pp JOIN account a ON a.person_id=pp.person_id WHERE a.id=$1',[therapistAccount])).rows[0].id
      const serviceId=(await q('SELECT service_id FROM site_service WHERE site_id=$1',[privateSite])).rows[0].service_id
      const subject=(await q('SELECT subject_id FROM patient_record WHERE id=$1',[record.id])).rows[0].subject_id
      // Only the disposable fixture clock/appointment is seeded in the active appointment interval.
      await q("UPDATE service_provider_assignment SET valid_from=now()-interval '1 day' WHERE site_id=$1 AND practitioner_id=$2",[privateSite,p])
      const appointmentId=await ins("INSERT INTO appointment(workspace_id,site_id,record_id,subject_id,service_id,practitioner_id,service_name_snapshot,modality,starts_at,ends_at,timezone,local_date,state) VALUES($1,$2,$3,$4,$5,$6,'Synthetic clinical fixture','in_person',now()-interval '1 minute',now()+interval '44 minutes','Asia/Tehran',(now() AT TIME ZONE 'Asia/Tehran')::date,'scheduled')",[practice.id,privateSite,record.id,subject,serviceId,p])
      await q("INSERT INTO occupancy(guard_id,appointment_id,occupied) SELECT g.id,a.id,tstzrange(a.starts_at,a.ends_at,'[)') FROM resource_guard g, appointment a WHERE a.id=$1 AND (g.practitioner_id=a.practitioner_id OR g.subject_id=a.subject_id)",[appointmentId])
      const start=(a,caseId=clinicalCase.id)=>req('POST','/appointments/'+appointmentId+'/clinical-start',{...a,key:randomUUID(),revision:'1',payload:{caseId}})
      assert.equal((await start(managerActor)).status,404)
      assert.equal((await start(actor,newCase.id)).status,404)
      const started=await start(actor);assert.equal(started.status,200,JSON.stringify(started.body));assert.equal(started.body.state,'in_progress')
      assert.equal((await q('SELECT state FROM clinical_encounter WHERE appointment_id=$1',[appointmentId])).rows[0].state,'in_progress')
      assert.equal((await q('SELECT count(*)::int n FROM occupancy WHERE appointment_id=$1',[appointmentId])).rows[0].n,2)
      const complete=await req('POST','/appointments/'+appointmentId+'/clinical-complete',{...actor,key:randomUUID(),revision:'2',payload:{}})
      assert.equal(complete.status,200,JSON.stringify(complete.body));assert.equal(complete.body.state,'completed')
      assert.equal((await q('SELECT state FROM clinical_encounter WHERE appointment_id=$1',[appointmentId])).rows[0].state,'completed')
      assert.equal((await q('SELECT count(*)::int n FROM occupancy WHERE appointment_id=$1',[appointmentId])).rows[0].n,0)
    })
    await t.test('B06-04b clinic reception arrival is distinct from clinical start',async()=>{
      const managerActor={token:clinicOwnerToken,context:ownerContext}, treatingActor={token:applicantToken,context:teamContext}
      // Explicit synthetic provisioning only, not a grant from the appointment.
      for(const action of ['appointment.clinical.start','appointment.clinical.complete']) await q("INSERT INTO permission_grant(workspace_id,membership_id,site_id,action_id,grantor_account_id) VALUES($1,$2,$3,$4,$5)",[newClinic,teamMember,newSite,action,clinicOwner])
      await q("INSERT INTO care_team_assignment(workspace_id,case_id,membership_id,practitioner_id,actions,grantor_id) VALUES($1,$2,$3,$4,ARRAY['care.case.clinical.read'],$5)",[newClinic,newCase.id,teamMember,profileId,clinicOwner])
      const service=(await q('SELECT service_id FROM site_service WHERE site_id=$1',[newSite])).rows[0].service_id
      const subject=(await q('SELECT subject_id FROM patient_record WHERE id=$1',[newRecord.id])).rows[0].subject_id
      await q("UPDATE service_provider_assignment SET valid_from=now()-interval '1 day' WHERE site_id=$1 AND practitioner_id=$2",[newSite,profileId])
      const id=await ins("INSERT INTO appointment(workspace_id,site_id,record_id,subject_id,service_id,practitioner_id,service_name_snapshot,modality,starts_at,ends_at,timezone,local_date,state) VALUES($1,$2,$3,$4,$5,$6,'Synthetic clinic fixture','in_person',now()-interval '1 minute',now()+interval '44 minutes','Asia/Tehran',(now() AT TIME ZONE 'Asia/Tehran')::date,'scheduled')",[newClinic,newSite,newRecord.id,subject,service,profileId])
      await q("INSERT INTO occupancy(guard_id,appointment_id,occupied) SELECT g.id,a.id,tstzrange(a.starts_at,a.ends_at,'[)') FROM resource_guard g, appointment a WHERE a.id=$1 AND (g.practitioner_id=a.practitioner_id OR g.subject_id=a.subject_id)",[id])
      const mutate=(actor,op,revision,payload={},key=randomUUID())=>req('POST','/appointments/'+id+'/'+op,{...actor,key,revision,payload})
      assert.equal((await mutate(treatingActor,'clinical-start','1',{caseId:newCase.id})).status,409)
      assert.equal((await mutate(treatingActor,'arrival','1')).status,404)
      const key=randomUUID(),arrived=await mutate(managerActor,'arrival','1',{},key)
      assert.equal(arrived.status,200,JSON.stringify(arrived.body));assert.equal(arrived.body.state,'scheduled');assert(arrived.body.arrivalAt)
      assert.deepEqual((await mutate(managerActor,'arrival','1',{},key)).body,arrived.body)
      assert.equal((await q("SELECT count(*)::int n FROM clinical_encounter WHERE appointment_id=$1",[id])).rows[0].n,0)
      assert.equal((await mutate(managerActor,'clinical-start','2',{caseId:newCase.id})).status,404)
      const started=await mutate(treatingActor,'clinical-start','2',{caseId:newCase.id})
      assert.equal(started.status,200,JSON.stringify(started.body));assert.equal(started.body.state,'in_progress')
      const complete=await mutate(treatingActor,'clinical-complete','3')
      assert.equal(complete.status,200,JSON.stringify(complete.body));assert.equal(complete.body.state,'completed')
    })
    await t.test('B06-04c canonical self patient and expiry scope (synthetic identity proof)',async()=>{
      const managerActor={token:clinicOwnerToken,context:ownerContext}
      const reviewer=(await q("SELECT c.id,c.account_id FROM actor_context c JOIN permission_grant g ON g.membership_id=c.membership_id WHERE c.workspace_id=$1 AND g.action_id='identity.link.review' AND c.account_id<>$2",[newClinic,clinicOwner])).rows[0]
      const reviewerActor={token:scheduleReviewerToken,context:reviewer.id}
      const recipient=await seed('Synthetic self patient','fixture-schedule-self')
      const token=(await login('fixture-schedule-self')).accessToken
      const fresh=await req('POST','/sites/'+newSite+'/records',{...managerActor,key:randomUUID(),payload:{displayName:'Synthetic self patient'}})
      assert.equal(fresh.status,200,JSON.stringify(fresh.body))
      const actionIds=['patient.identity.read','schedule.agenda.read','schedule.availability.preview','booking_request.create','booking_request.read','booking_request.withdraw']
      const invite=await req('POST','/records/'+fresh.body.id+'/access-invitations',{...managerActor,key:randomUUID(),payload:{recipient:'fixture-schedule-self',kind:'self',actionIds}})
      assert.equal(invite.status,200,JSON.stringify(invite.body))
      assert.equal((await req('POST','/invitations/'+invite.body.id+'/accept',{token,key:randomUUID(),payload:{token:invitations.get(invite.body.id).token}})).status,200)
      const reviewId=(await q('SELECT id FROM identity_link_review WHERE invitation_id=$1',[invite.body.id])).rows[0].id
      const ref=await approveFixture('identity_review',reviewId,recipient,reviewer.account_id)
      const reviewed=await req('POST','/identity-reviews/'+reviewId+'/decide',{...reviewerActor,key:randomUUID(),payload:{decision:'approve',evidenceRef:ref,reason:'Synthetic identity review'}})
      assert.equal(reviewed.status,200,JSON.stringify(reviewed.body))
      const grant=()=>req('POST','/records/'+fresh.body.id+'/access-grants',{...reviewerActor,key:randomUUID(),payload:{invitationId:invite.body.id,reviewId,actionIds}})
      assert.equal((await grant()).status,422)
      // Explicit disposable DB identity-link fixture, never a public merge route.
      await q("UPDATE patient_subject SET person_id=(SELECT person_id FROM account WHERE id=$1),identity_state='verified' WHERE id=(SELECT subject_id FROM patient_record WHERE id=$2)",[recipient,fresh.body.id])
      const granted=await grant();assert.equal(granted.status,200,JSON.stringify(granted.body))
      const context=(await req('GET','/me/contexts',{token})).body.items[0].id
      const patient={token,context}
      const date=new Date(Date.now()+7*86400000).toISOString().slice(0,10),slot=(hour)=>({localDate:date,localTime:hour,timezone:'Asia/Tehran',startsAt:new Date(date+'T'+hour+':00+03:30').toISOString(),durationMinutes:45})
      const serviceId=(await q('SELECT service_id FROM site_service WHERE site_id=$1',[newSite])).rows[0].service_id
      const booking={siteId:newSite,recordId:fresh.body.id,practitionerId:profileId,serviceId,slot:slot('09:00')}
      assert.equal((await req('POST','/appointments',{...patient,key:randomUUID(),payload:booking})).status,404)
      assert.equal((await req('POST','/availability/preview',{...patient,payload:{siteId:newSite,recordId:newRecord.id,practitionerId:profileId,serviceId,from:date,to:date,durationMinutes:45}})).status,404)
      const agenda=await req('GET','/agenda?from='+date+'&to='+date,patient)
      assert.equal(agenda.status,200,JSON.stringify(agenda.body));assert.equal(agenda.body.items.length,0)
      const created=await req('POST','/booking-requests',{...patient,key:randomUUID(),payload:{kind:'new',siteId:newSite,recordId:fresh.body.id,serviceId,reason:'patient_request',desiredWindows:[{startsAt:slot('09:00').startsAt,endsAt:slot('09:45').startsAt}]}})
      assert.equal(created.status,200,JSON.stringify(created.body))
      await q("UPDATE booking_request SET expires_at=now()-interval '1 second' WHERE id=$1",[created.body.id])
      const expired=await req('POST','/booking-requests/'+created.body.id+'/decide',{...managerActor,key:randomUUID(),revision:'1',payload:{decision:'approve'}})
      assert.equal(expired.status,200,JSON.stringify(expired.body));assert.equal(expired.body.state,'expired')
      assert.equal((await q('SELECT result_appointment_id FROM booking_decision WHERE request_id=$1',[created.body.id])).rows[0].result_appointment_id,null)
      assert.equal((await req('POST','/access-grants/'+granted.body.id+'/revoke',{...reviewerActor,key:randomUUID(),revision:'1',payload:{reason:'Synthetic consent withdrawal'}})).status,200)
      assert.equal((await req('GET','/agenda?from='+date+'&to='+date,patient)).status,404)
    })
    await t.test('B06-04c eligibility release, policy creation and booking versus catalog race',async()=>{
      const actor={token:clinicOwnerToken,context:ownerContext}
      const created=await req('POST','/sites/'+newSite+'/services',{...actor,key:randomUUID(),payload:{name:'Synthetic policy race service',category:'OT',modality:'in_person',durationsMinutes:[30,45]}})
      assert.equal(created.status,200,JSON.stringify(created.body))
      const serviceId=created.body.id
      const payload={siteId:newSite,membershipId:teamMember,practitionerId:profileId,startsAt:new Date().toISOString()}
      const bind=(key=randomUUID())=>req('POST','/services/'+serviceId+'/providers',{...actor,key,payload})
      const key=randomUUID(),binding=await bind(key);assert.equal(binding.status,200,JSON.stringify(binding.body));assert.equal(binding.body.revision,'1')
      const revokeKey=randomUUID(),revoke=()=>req('POST','/service-providers/'+binding.body.id+'/revoke',{...actor,key:revokeKey,revision:'1',payload:{}})
      const impact=await req('POST','/service-providers/'+binding.body.id+'/revoke-impact',{...actor,payload:{revision:'1'}})
      assert.equal(impact.status,200,JSON.stringify(impact.body));assert.equal(impact.body.canApply,true)
      const revoked=await revoke();assert.equal(revoked.status,200,JSON.stringify(revoked.body));assert(revoked.body.revokedAt)
      assert.deepEqual((await req('POST','/operations/recovery',{...actor,payload:{commandKind:'revokeProvider',clientKey:revokeKey}})).body,{state:'committed'})
      assert.deepEqual((await revoke()).body,revoked.body)
      assert.equal((await bind(key)).status,409)
      const again=await bind();assert.equal(again.status,200,JSON.stringify(again.body));assert.notEqual(again.body.id,binding.body.id)
      const date=new Date(Date.now()+7*86400000).toISOString().slice(0,10)
      const booking={siteId:newSite,recordId:newRecord.id,practitionerId:profileId,serviceId,slot:{localDate:date,localTime:'09:00',timezone:'Asia/Tehran',startsAt:new Date(date+'T09:00:00+03:30').toISOString(),durationMinutes:45}}
      const [b,u]=await Promise.all([req('POST','/appointments',{...actor,key:randomUUID(),payload:booking}),req('PATCH','/services/'+serviceId,{...actor,key:randomUUID(),revision:'1',payload:{active:false}})])
      assert((b.status===200&&u.status===409)||(b.status===404&&u.status===200),JSON.stringify([b,u]))
      if(b.status===200){
        assert.equal((await req('POST','/appointments/'+b.body.items[0].id+'/cancel',{...actor,key:randomUUID(),revision:'1',payload:{scope:'one',reason:'patient_request'}})).status,200)
        assert.equal((await req('PATCH','/services/'+serviceId,{...actor,key:randomUUID(),revision:'1',payload:{active:false}})).status,200)
      }
      const changed=await req('PATCH','/services/'+serviceId,{...actor,key:randomUUID(),revision:'2',payload:{durationsMinutes:[30],active:true}})
      assert.equal(changed.status,200,JSON.stringify(changed.body));assert.deepEqual(changed.body.durationsMinutes,[30])
      assert.equal((await req('POST','/appointments',{...actor,key:randomUUID(),payload:booking})).status,422)
      const travelKey=randomUUID(),travelCreate=()=>req('POST','/sites/'+newSite+'/travel-policy',{...actor,key:travelKey,payload:{bufferMinutes:5}})
      const travel=await travelCreate();assert.equal(travel.status,200,JSON.stringify(travel.body));assert.deepEqual((await travelCreate()).body,travel.body)
      assert.equal((await req('POST','/sites/'+newSite+'/travel-policy',{...actor,key:randomUUID(),payload:{bufferMinutes:10}})).status,409)
      for(const client of [identity,tenant])for(const table of ['travel_policy','availability_exception','service_provider_assignment','permission_grant'])await assert.rejects(()=>client.query('SELECT * FROM arama.'+table),e=>e.code==='42501')
      for(const name of ['b605_schedule','b603d_tenant'])await assert.rejects(()=>tenant.query("SELECT arama."+name+"('schAgenda',NULL,NULL,'{}',NULL)"),e=>e.code==='42501')
      await assert.rejects(()=>tenant.query('SELECT arama.b606_travel_impact(NULL,0)'),e=>e.code==='42501')
    })
    let careGToken,careSelfToken,careGId,careSelfId
    await t.test('B06-05a CARE: scoped exercise and goal, immutable plan, concurrent outcome, progress, explicit note sharing',async()=>{
      const managerActor={token:clinicOwnerToken,context:ownerContext}
      const actor={token:applicantToken,context:teamContext}
      const privateActor={token:therapist.accessToken,context:privateContext}
      const reviewer=(await q("SELECT c.id,c.account_id FROM actor_context c JOIN permission_grant g ON g.membership_id=c.membership_id WHERE c.workspace_id=$1 AND g.action_id='identity.link.review' AND c.account_id<>$2",[newClinic,clinicOwner])).rows[0]
      const reviewerActor={token:scheduleReviewerToken,context:reviewer.id}
      const get=async(path,who=actor)=>req('GET',path,who)
      const write=(path,payload,revision,who=actor,method='POST',key=randomUUID())=>req(method,path,{...who,key,revision,payload})
      const ok=r=>{assert.equal(r.status,200,JSON.stringify(r.body));return r.body}
      const exercise={title:'Synthetic exercise one',instructions:'Synthetic placeholder instruction',category:'OT',dose:{repetitions:3}}
      const own=ok(await write('/exercises',{...exercise,title:'Synthetic independent catalog'},undefined,privateActor))
      const ownerGoal=ok(await write('/cases/'+clinicalCase.id+'/goals',{title:'Synthetic private goal',target:'Synthetic target'},undefined,privateActor))
      assert.equal(ok(await get('/cases/'+clinicalCase.id+'/goals',privateActor)).items[0].id,ownerGoal.id)
      const privateCases=ok(await get('/records/'+clinicalCase.recordId+'/cases',privateActor))
      assert(privateCases.items.some(x=>x.id===clinicalCase.id))
      assert.equal((await get('/records/'+clinicalCase.recordId+'/cases',managerActor)).status,404)
      assert.equal((await get('/records/'+clinicalCase.recordId+'/cases',actor)).status,404)
      assert.equal((await get('/cases/'+clinicalCase.id+'/goals',actor)).status,404)
      assert.equal((await get('/cases/'+newCase.id+'/goals')).status,404)
      const grants=['clinical.goal.manage','clinical.note.write','clinical.note.read','clinical.share.manage','exercise.catalog.read','exercise.personal.write','exercise.favorite.manage','plan.draft.write','plan.publish_renew_end','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read']
      const memberRev=(await q('SELECT revision::text FROM membership WHERE id=$1',[teamMember])).rows[0].revision
      ok(await write('/memberships/'+teamMember+'/permissions',{siteIds:[newSite],reason:'Synthetic care delegation',grantActionIds:grants},memberRev,managerActor))
      assert.equal(ok(await get('/cases/'+newCase.id+'/goals')).items.length,0)
      assert.equal((await get('/cases/'+newCase.id+'/goals',managerActor)).status,404)
      assert.equal((await get('/exercises',managerActor)).status,404)
      const ex=ok(await write('/exercises',exercise))
      assert.equal(ex.revision,'1')
      assert(!(ok(await get('/exercises')).items.some(x=>x.id===own.id)))
      assert.equal((await write('/exercises/'+own.id+'/favorite',{favorite:true},undefined,actor,'PUT')).status,404)
      ok(await write('/exercises/'+ex.id+'/favorite',{favorite:true},undefined,actor,'PUT'))
      assert.equal((await q('SELECT count(*)::int n FROM exercise_favorite WHERE exercise_id=$1',[ex.id])).rows[0].n,1)
      assert.equal(ok(await get('/exercises')).items.find(x=>x.id===ex.id).favorite,true)
      const goal=ok(await write('/cases/'+newCase.id+'/goals',{title:'Synthetic goal',target:'Synthetic target'}))
      const assessmentKey=randomUUID()
      const assessed=ok(await req('POST','/goals/'+goal.id+'/assessments',{...actor,key:assessmentKey,revision:goal.revision,payload:{stage:'baseline',observation:'Synthetic observation',assessedAt:new Date().toISOString()}}))
      assert.equal(ok(await req('POST','/operations/recovery',{...actor,payload:{commandKind:'careGoalAssess',clientKey:assessmentKey}})).state,'committed')
      assert.equal(assessed.stage,'baseline')
      assert.equal(ok(await write('/goals/'+goal.id,{state:'achieved'},assessed.revision,actor,'PATCH')).state,'achieved')
      const recipient=careGId=await seed('Synthetic care caregiver','fixture-care-g')
      const token=careGToken=(await login('fixture-care-g')).accessToken
      const actionIds=['patient.identity.read','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','occurrence.outcome.amend','clinical.progress.read','clinical.note.read']
      const invite=ok(await write('/records/'+newRecord.id+'/access-invitations',{recipient:'fixture-care-g',kind:'caregiver',actionIds},undefined,managerActor))
      ok(await write('/invitations/'+invite.id+'/accept',{token:invitations.get(invite.id).token},undefined,{token}))
      const reviewId=(await q('SELECT id FROM identity_link_review WHERE invitation_id=$1',[invite.id])).rows[0].id
      const evidenceRef=await approveFixture('identity_review',reviewId,recipient,reviewer.account_id)
      ok(await write('/identity-reviews/'+reviewId+'/decide',{decision:'approve',evidenceRef,reason:'Synthetic identity review'},undefined,reviewerActor))
      const granted=ok(await write('/records/'+newRecord.id+'/access-grants',{invitationId:invite.id,reviewId,actionIds},undefined,reviewerActor))
      const patient={token,context:ok(await get('/me/contexts',{token})).items[0].id}
      const today=new Date(Date.now()+3.5*3600000).toISOString().slice(0,10)
      const later=n=>new Date(Date.parse(today+'T00:00:00Z')+n*86400000).toISOString().slice(0,10)
      const tomorrow=later(1),end=later(2)
      const planData={title:'Synthetic plan',effectiveFrom:today,effectiveTo:end,timezone:'Asia/Tehran',items:[1,2,3].map(n=>({exerciseVersionId:ex.versionId,weekdays:[1,2,3,4,5,6,7],dose:{repetitions:n}}))}
      const personalPlan=ok(await write('/cases/'+clinicalCase.id+'/plans',{...planData,items:[{...planData.items[0],exerciseVersionId:own.versionId}]},undefined,privateActor))
      const personalPublished=ok(await write('/plans/'+personalPlan.id+'/publish',{effectiveFrom:today},personalPlan.revision,privateActor))
      assert.equal((await get('/plans/'+personalPlan.id+'/published',actor)).status,404)
      const personalDraft=ok(await write('/plans/'+personalPlan.id+'/draft',{...planData,effectiveFrom:tomorrow,items:[{...planData.items[0],exerciseVersionId:own.versionId}]},personalPublished.planRevision,privateActor,'PATCH'))
      ok(await write('/plans/'+personalPlan.id+'/discard-draft',{},personalDraft.revision,privateActor))
      assert.equal(ok(await get('/plans/'+personalPlan.id+'/published',privateActor)).revisionId,personalPublished.revisionId)
      assert.equal((await write('/cases/'+newCase.id+'/plans',{...planData,items:[{...planData.items[0],exerciseVersionId:own.versionId}]})).status,404)
      const draft=ok(await write('/cases/'+newCase.id+'/plans',planData))
      assert(ok(await get('/cases/'+newCase.id+'/drafts')).items.some(x=>x.id===draft.id))
      assert.equal((await get('/cases/'+newCase.id+'/drafts',managerActor)).status,404)
      assert.equal((await get('/cases/'+newCase.id+'/drafts',patient)).status,404)
      assert.equal((await get('/cases/'+newCase.id+'/drafts',privateActor)).status,404)
      const base='/plans/'+draft.id
      assert.equal(ok(await get(base+'/draft')).revision,'1')
      assert.equal((await get(base+'/draft',patient)).status,404)
      assert.equal(ok(await get('/records/'+newRecord.id+'/plans',patient)).items.length,0)
      const patched=ok(await write(base+'/draft',{...planData,title:'Synthetic draft changed'},draft.revision,actor,'PATCH'))
      const pub=ok(await write(base+'/publish',{effectiveFrom:today},patched.revision))
      assert.equal(pub.planRevision,'3')
      assert.equal(ok(await get(base+'/published',patient)).title,'Synthetic draft changed')
      assert.equal((await get(base+'/published',managerActor)).status,404)
      const path=base+'/occurrences?from='+today+'&to='+end
      const occurrences=ok(await get(path,patient)).items
      assert.equal(occurrences.length,9)
      const due=occurrences.filter(o=>o.date===today)
      assert.equal(due.length,3)
      assert.deepEqual(ok(await get('/records/'+newRecord.id+'/progress?from='+today+'&to='+end,patient)),{due:3,reported:0,completed:0,missing:3,completionPercent:null})
      const report=(o,result,who,key=randomUUID())=>write('/occurrences/'+o.id+'/outcomes',{result,feedback:'Synthetic report'},o.revision,who,'POST',key)
      assert.equal((await report(occurrences.find(o=>o.date===tomorrow),'independent',patient)).status,422)
      ok(await report(due[0],'independent',actor))
      const k1=randomUUID(),k2=randomUUID()
      const results=await Promise.all([report(due[1],'partial',patient,k1),report(due[1],'partial',patient,k2)])
      assert.deepEqual(results.map(x=>x.status).sort(),[200,409],JSON.stringify(results))
      const winner=results.findIndex(x=>x.status===200)
      assert.deepEqual(ok(await report(due[1],'partial',patient,winner===0?k1:k2)),results[winner].body)
      const progressPath='/records/'+newRecord.id+'/progress?from='+today+'&to='+end
      assert.deepEqual(ok(await get(progressPath,patient)),{due:3,reported:2,completed:1,missing:1,completionPercent:50})
      const amendment='/occurrences/'+due[1].id+'/outcome-amendments'
      assert.equal((await write(amendment,{result:'assisted',reason:'Synthetic correction'},'1',actor)).status,403)
      assert.equal(ok(await write(amendment,{result:'assisted',reason:'Synthetic correction'},'1',patient)).revision,'2')
      assert.equal((await write(amendment,{result:'partial',reason:'Synthetic correction'},'1',patient)).status,412)
      assert.deepEqual(ok(await get(progressPath,patient)),{due:3,reported:2,completed:2,missing:1,completionPercent:100})
      assert.equal(ok(await get('/cases/'+newCase.id+'/goals')).items[0].stage,'baseline')
      assert.equal((await get('/cases/'+newCase.id+'/goals',patient)).status,404)
      const v2=ok(await write('/exercises/'+ex.id+'/versions',{title:'Synthetic exercise two',instructions:'Synthetic new version',dose:{repetitions:2}},ex.revision))
      assert.notEqual(v2.versionId,ex.versionId)
      assert.equal(ok(await get(path,patient)).items.find(o=>o.id===due[0].id).item.title,exercise.title)
      const renewalKey=randomUUID()
      const renewed=ok(await write(base+'/renew',{...planData,effectiveFrom:tomorrow,title:'Synthetic renewal',items:planData.items.map(i=>({...i,exerciseVersionId:v2.versionId}))},pub.planRevision,actor,'POST',renewalKey))
      assert.deepEqual(await req('POST','/operations/recovery',{...actor,payload:{clientKey:renewalKey,commandKind:'carePlanRenew'}}),{status:200,body:{state:'committed'}})
      assert.equal(renewed.planRevision,'4')
      const after=ok(await get(path,patient)).items
      assert.equal(after.filter(o=>o.eligible&&o.date>=tomorrow).length,6)
      assert.equal(after.filter(o=>!o.eligible).length,6)
      assert.equal(ok(await get(base+'/published',patient)).revisionId,pub.revisionId)
      ok(await write(base+'/end',{effectiveFrom:tomorrow,reason:'Synthetic end'},renewed.planRevision))
      assert.equal(ok(await get(path,patient)).items.filter(o=>o.eligible).length,3)
      assert.deepEqual(ok(await get(progressPath,patient)),{due:3,reported:2,completed:2,missing:1,completionPercent:100})
      await assert.rejects(()=>q("UPDATE plan_revision SET title_snapshot='Synthetic tamper' WHERE id=$1",[pub.revisionId]),e=>e.code==='23514')
      await assert.rejects(()=>q("UPDATE exercise_occurrence SET snapshot='{}' WHERE id=$1",[due[0].id]),e=>e.code==='23514')
      await assert.rejects(()=>q("UPDATE outcome_event SET result='not_done' WHERE outcome_id=(SELECT id FROM outcome_record WHERE occurrence_id=$1)",[due[0].id]),e=>e.code==='23514')
      const notePath='/cases/'+newCase.id+'/notes'
      const note=ok(await write(notePath,{body:'Synthetic private note'}))
      assert.equal(ok(await get(notePath,patient)).items.length,0)
      assert.equal((await write(notePath,{body:'Synthetic forbidden'},undefined,patient)).status,404)
      assert.equal((await get(notePath,managerActor)).status,404)
      const sharePath='/notes/'+note.id+'/shares'
      const optionsPath='/notes/'+note.id+'/share-options'
      const options=ok(await get(optionsPath));assert.equal(options.noteId,note.id);assert.equal(options.version,1)
      assert(options.recipients.some(x=>x.id===granted.id&&x.kind==='caregiver'));assert.equal(options.shares.length,0)
      for(const who of [patient,managerActor,privateActor])assert.equal((await get(optionsPath,who)).status,404)
      assert.deepEqual(ok(await get('/me/shared-note-cases',patient)).items,[])
      assert.equal((await get('/me/shared-note-cases',actor)).status,404)
      const shareKey=randomUUID(),share=ok(await write(sharePath,{version:1,patientGrantId:granted.id,sharedExcerpt:'Synthetic selected excerpt'},undefined,actor,'POST',shareKey))
      assert.deepEqual(ok(await write('/operations/recovery',{commandKind:'careShareCreate',clientKey:shareKey})),{state:'committed'})
      const issued=ok(await get(optionsPath));assert.equal(issued.shares[0].id,share.shareId);assert.equal(issued.shares[0].sharedExcerpt,'Synthetic selected excerpt')
      assert.deepEqual(ok(await get('/me/shared-note-cases',patient)).items,[{id:newCase.id}])
      const shared=ok(await get(notePath,patient)).items[0]
      assert.equal(shared.shareId,share.shareId);assert.equal(shared.sharedExcerpt,'Synthetic selected excerpt');assert(!('body' in shared));assert(!('id' in shared))
      ok(await write('/notes/'+note.id+'/revisions',{body:'Synthetic revised private note',reason:'Synthetic update'},note.revision))
      assert.deepEqual(ok(await get(notePath,patient)).items,[shared])
      const shareRevokeKey=randomUUID()
      ok(await write('/shares/'+share.shareId+'/revoke',{reason:'Synthetic withdrawn'},undefined,actor,'POST',shareRevokeKey))
      assert.deepEqual(ok(await write('/operations/recovery',{commandKind:'careShareRevoke',clientKey:shareRevokeKey})),{state:'committed'})
      assert.equal((await write('/operations/recovery',{commandKind:'careShareCreate',clientKey:shareKey})).status,404)
      assert.equal(ok(await get(optionsPath)).shares.length,0)
      assert.deepEqual(ok(await get('/me/shared-note-cases',patient)).items,[])
      assert.equal(ok(await get(notePath,patient)).items.length,0)
      ok(await write(sharePath,{version:2,patientGrantId:granted.id,sharedExcerpt:'Synthetic second excerpt'}))
      // Canonical self patient on the same record: separate exact grant and share isolation.
      const selfId=careSelfId=await seed('Synthetic care self patient','fixture-care-self')
      const selfToken=careSelfToken=(await login('fixture-care-self')).accessToken
      const selfInvite=ok(await write('/records/'+newRecord.id+'/access-invitations',{recipient:'fixture-care-self',kind:'self',actionIds},undefined,managerActor))
      ok(await write('/invitations/'+selfInvite.id+'/accept',{token:invitations.get(selfInvite.id).token},undefined,{token:selfToken}))
      const selfReview=(await q('SELECT id FROM identity_link_review WHERE invitation_id=$1',[selfInvite.id])).rows[0].id
      const selfEvidence=await approveFixture('identity_review',selfReview,selfId,reviewer.account_id)
      ok(await write('/identity-reviews/'+selfReview+'/decide',{decision:'approve',evidenceRef:selfEvidence,reason:'Synthetic identity review'},undefined,reviewerActor))
      const selfGrant=()=>write('/records/'+newRecord.id+'/access-grants',{invitationId:selfInvite.id,reviewId:selfReview,actionIds},undefined,reviewerActor)
      assert.equal((await selfGrant()).status,422)
      await q("UPDATE patient_subject SET person_id=(SELECT person_id FROM account WHERE id=$1),identity_state='verified' WHERE id=(SELECT subject_id FROM patient_record WHERE id=$2)",[selfId,newRecord.id])
      const selfGranted=ok(await selfGrant())
      const self={token:selfToken,context:ok(await get('/me/contexts',{token:selfToken})).items[0].id}
      assert.equal(ok(await get(base+'/published',self)).revisionId,pub.revisionId)
      assert.equal(ok(await get(notePath,self)).items.length,0)
      assert.deepEqual(ok(await get('/me/shared-note-cases',self)).items,[])
      assert(ok(await get(optionsPath)).recipients.some(x=>x.id===selfGranted.id&&x.kind==='self'))
      assert.equal((await get(base+'/draft',self)).status,404)
      assert.equal(ok(await report(due[2],'not_done',self)).reporterKind,'patient')
      assert.equal((await write('/occurrences/'+due[2].id+'/outcome-amendments',{result:'assisted',reason:'Synthetic unauthorized correction'},'1',patient)).status,403)
      assert.deepEqual(ok(await get(progressPath,self)),{due:3,reported:3,completed:2,missing:0,completionPercent:66.67})
      ok(await write('/access-grants/'+selfGranted.id+'/revoke',{reason:'Synthetic consent withdrawal'},'1',reviewerActor))
      assert.equal((await get(base+'/published',self)).status,404)
      ok(await write('/access-grants/'+granted.id+'/revoke',{reason:'Synthetic consent withdrawal'},'1',reviewerActor))
      for(const path of [notePath,base+'/published',progressPath])assert.equal((await get(path,patient)).status,404)
      assert(!ok(await get(optionsPath)).recipients.some(x=>x.id===granted.id||x.id===selfGranted.id))
      assert.equal((await report(due[1],'partial',patient,winner===0?k1:k2)).status,404)
      for(const client of [identity,tenant])for(const table of ['plan_cutoff','exercise_occurrence','clinical_note','outcome_event'])await assert.rejects(()=>client.query('SELECT * FROM arama.'+table),e=>e.code==='42501')
      await assert.rejects(()=>tenant.query("SELECT arama.b606_dispatch('schAgenda',NULL,NULL,'{}',NULL)"),e=>e.code==='42501')
    })
    await t.test('B06-05b COM: exact participant, message receipts, quarantine, reminders, notifications and outbox',async()=>{
      const managerActor={token:clinicOwnerToken,context:ownerContext}
      const actor={token:applicantToken,context:teamContext}
      const privateActor={token:therapist.accessToken,context:privateContext}
      const reviewer=(await q("SELECT c.id,c.account_id FROM actor_context c JOIN permission_grant g ON g.membership_id=c.membership_id WHERE c.workspace_id=$1 AND g.action_id='identity.link.review' AND c.account_id<>$2",[newClinic,clinicOwner])).rows[0]
      const reviewerActor={token:scheduleReviewerToken,context:reviewer.id}
      const get=(path,who=actor)=>req('GET',path,who)
      const write=(path,payload,revision,who=actor,method='POST',key=randomUUID())=>req(method,path,{...who,key,revision,payload})
      const ok=r=>{assert.equal(r.status,200,JSON.stringify(r.body));return r.body}
      const casePath='/cases/'+newCase.id
      assert.equal((await get(casePath+'/conversations')).status,404)
      assert.equal((await get(casePath+'/conversations',managerActor)).status,404)
      const comActions=['conversation.read','conversation.send','message.read_mark','followup.task.manage','reminder.manage','attachment.upload_link','attachment.read','attachment.revoke_link']
      const memberRev=(await q('SELECT revision::text FROM membership WHERE id=$1',[teamMember])).rows[0].revision
      ok(await write('/memberships/'+teamMember+'/permissions',{siteIds:[newSite],reason:'Synthetic COM delegation',grantActionIds:comActions},memberRev,managerActor))
      const actionIds=['patient.identity.read','plan.published.read','schedule.agenda.read','booking_request.read','conversation.read','conversation.send','message.read_mark','reminder.manage','attachment.upload_link','attachment.read','attachment.revoke_link']
      async function invitePatient(loginName,recipient,kind,token){
        const invite=ok(await write('/records/'+newRecord.id+'/access-invitations',{recipient:loginName,kind,actionIds},undefined,managerActor))
        ok(await write('/invitations/'+invite.id+'/accept',{token:invitations.get(invite.id).token},undefined,{token}))
        const reviewId=(await q('SELECT id FROM identity_link_review WHERE invitation_id=$1',[invite.id])).rows[0].id
        const evidenceRef=await approveFixture('identity_review',reviewId,recipient,reviewer.account_id)
        ok(await write('/identity-reviews/'+reviewId+'/decide',{decision:'approve',evidenceRef,reason:'Synthetic identity review'},undefined,reviewerActor))
        const granted=ok(await write('/records/'+newRecord.id+'/access-grants',{invitationId:invite.id,reviewId,actionIds},undefined,reviewerActor))
        const ctx=ok(await get('/me/contexts',{token})).items.find(x=>x.workspaceId===newClinic)
        assert(ctx);return {who:{token,context:ctx.id},granted}
      }
      const g=await invitePatient('fixture-care-g',careGId,'caregiver',careGToken)
      // Reissue a reviewed grant to the already canonical self patient; the old grant remains revoked.
      const self=await invitePatient('fixture-care-self',careSelfId,'self',careSelfToken)
      const patient=g.who,selfActor=self.who
      assert.equal(ok(await get(casePath+'/conversations',patient)).items.length,0)
      const peers=ok(await get(casePath+'/conversation-peers')).items
      assert(peers.some(x=>x.id===patient.context));assert(peers.some(x=>x.id===selfActor.context))
      assert.equal(ok(await get(casePath+'/conversation-peers',patient)).items.length,1)
      assert.equal((await get(casePath+'/conversation-peers',managerActor)).status,404)
      assert.equal((await write(casePath+'/conversations',{peerContextId:selfActor.context},undefined,patient)).status,404)
      const [pair1,pair2]=await Promise.all([write(casePath+'/conversations',{peerContextId:patient.context}),write(casePath+'/conversations',{peerContextId:teamContext},undefined,patient)])
      const conversation=ok(pair1);assert.equal(ok(pair2).id,conversation.id)
      assert.equal((await q('SELECT count(*)::int n FROM conversation_participant WHERE conversation_id=$1',[conversation.id])).rows[0].n,2)
      assert(ok(await get('/me/conversation-cases',selfActor)).items.some(x=>x.id===newCase.id))
      assert.equal((await get('/me/conversation-cases',managerActor)).status,404)
      const selfConversation=ok(await write(casePath+'/conversations',{peerContextId:selfActor.context}))
      assert.notEqual(selfConversation.id,conversation.id)
      const msgPath='/conversations/'+conversation.id+'/messages'
      for(const who of [selfActor,managerActor,privateActor])assert.equal((await get(msgPath,who)).status,404)
      const messageKey=randomUUID(),send=(payload,who=actor,key=randomUUID())=>write(msgPath,payload,undefined,who,'POST',key)
      const first=ok(await send({body:'Synthetic first message'},actor,messageKey))
      assert.deepEqual(ok(await send({body:'Synthetic first message'},actor,messageKey)),first)
      assert.equal((await send({body:'Synthetic conflict'},actor,messageKey)).status,409)
      assert.equal((await write('/messages/'+first.id+'/read',{},undefined,actor)).status,404)
      assert.equal(ok(await get(msgPath,patient)).items[0].body,'Synthetic first message')
      const nPath='/notifications'
      const notice=ok(await get(nPath,patient)).items.find(x=>x.resourceId===first.id)
      assert(notice);assert.equal(notice.category,'message.created');assert(!('body' in notice));assert(!('senderLabel' in notice))
      assert(!ok(await get(nPath,selfActor)).items.some(x=>x.resourceId===first.id))
      ok(await write('/notifications/'+notice.id+'/read',{},undefined,patient))
      assert(ok(await get(nPath,patient)).items.find(x=>x.id===notice.id).readAt)
      assert(!ok(await get(msgPath,patient)).items.find(x=>x.id===first.id).readAt)
      const reply=ok(await send({body:'Synthetic response'},patient))
      ok(await write('/messages/'+first.id+'/read',{},undefined,patient))
      assert(ok(await get(msgPath,actor)).items.find(x=>x.id===first.id).readAt)
      const page1=ok(await get(msgPath+'?limit=1',patient))
      assert.equal(page1.items[0].id,first.id)
      assert.equal(ok(await get(msgPath+'?cursor='+page1.nextCursor,patient)).items[0].id,reply.id)
      const selfMsg=ok(await write('/conversations/'+selfConversation.id+'/messages',{body:'Synthetic self conversation'},undefined,selfActor))
      assert.equal((await get(msgPath+'?cursor='+selfMsg.id,patient)).status,404)
      const prefPath='/notification-preferences'
      assert.equal(ok(await get(prefPath,patient)).items.find(x=>x.eventType==='message.created').revision,'1')
      const pref=ok(await write(prefPath,{eventType:'message.created',channel:'in_app',enabled:false},'1',patient,'PUT'))
      assert.equal(pref.revision,'2')
      assert.equal((await write(prefPath,{eventType:'message.created',channel:'push',enabled:true},'1',patient,'PUT')).status,422)
      const quiet=ok(await send({body:'Synthetic quiet message'}))
      assert(!ok(await get(nPath,patient)).items.some(x=>x.resourceId===quiet.id))
      assert.equal((await q('SELECT count(*)::int n FROM notification WHERE resource_id=$1',[quiet.id])).rows[0].n,0)
      ok(await write(prefPath,{eventType:'message.created',channel:'in_app',enabled:true},pref.revision,patient,'PUT'))
      // Recipient read and separate clinician follow-up do not imply one another.
      const dueAt=new Date(Date.now()+3600000).toISOString()
      const task=ok(await write(casePath+'/followups',{sourceKind:'message',sourceId:reply.id,dueAt}))
      assert.equal(task.state,'pending')
      assert.equal((await write(casePath+'/followups',{sourceKind:'message',sourceId:reply.id,dueAt})).status,409)
      assert.equal((await get('/followups',patient)).status,404)
      ok(await write('/messages/'+reply.id+'/read',{}))
      assert.equal(ok(await get('/followups')).items.find(x=>x.id===task.id).state,'pending')
      const reviewed=ok(await write('/followups/'+task.id,{state:'reviewed'},task.revision,actor,'PATCH'))
      assert.equal(ok(await write('/followups/'+task.id,{state:'completed'},reviewed.revision,actor,'PATCH')).state,'completed')
      // Exact content scanner; fake bytes, pending state, cross-conversation and replay.
      const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgqK8HAAGBAP99Q9oYAAAAAElFTkSuQmCC','base64')
      const bytes=Buffer.from('ARAMA SYNTHETIC FIXTURE','utf8')
      const intent=(n,mime,who=patient,parentKind='conversation',parentId=conversation.id)=>write('/attachments',{expectedBytes:n,mime,parentKind,parentId},undefined,who)
      const binary=async(method,path,who,payload)=>{const r=await app.inject({method,url:'/v1'+path,headers:{authorization:'Bearer '+who.token,'x-context-id':who.context,...(payload?{'content-type':'application/octet-stream'}:{})},...(payload?{payload}:{})});const value=r.statusCode===200&&method==='GET'?Uint8Array.from(r.rawPayload).buffer:r.json();verifyWire(method,path,r.statusCode,value,payload?Uint8Array.from(payload).buffer:undefined);return r}
      const upload=async(id,payload,who=patient)=>{const r=await binary('PUT','/attachments/'+id+'/content',who,payload);return {status:r.statusCode,body:r.json()}}
      const pending=ok(await intent(png.length,'image/png'))
      assert.equal((await send({assetIds:[pending.assetId]},patient)).status,404)
      assert.equal((await get('/attachments/'+pending.assetId+'/state',selfActor)).status,404)
      const failed=ok(await intent(png.length,'image/png'))
      const rejected=ok(await upload(failed.assetId,Buffer.alloc(png.length,65)))
      assert.equal(rejected.state,'rejected')
      assert.equal((await q('SELECT count(*)::int n FROM synthetic_asset_bytes WHERE attachment_id=$1',[failed.assetId])).rows[0].n,0)
      assert.equal((await send({assetIds:[failed.assetId]},patient)).status,404)
      assert.equal((await upload(pending.assetId,png,selfActor)).status,404)
      const accepted=ok(await upload(pending.assetId,png))
      assert.deepEqual(ok(await get('/attachments/'+pending.assetId+'/state',patient)),accepted)
      assert.equal(accepted.state,'accepted');assert.deepEqual(ok(await upload(pending.assetId,png)),accepted)
      assert.equal((await upload(pending.assetId,Buffer.alloc(png.length,1))).status,409)
      const media=ok(await send({body:'Synthetic image',assetIds:[pending.assetId]},patient))
      const link=media.attachmentLinkIds[0],download='/attachment-links/'+link+'/content'
      assert.equal((await binary('GET',download,actor)).statusCode,200)
      assert.deepEqual((await binary('GET',download,actor)).rawPayload,png)
      for(const who of [selfActor,managerActor,privateActor])assert.equal((await binary('GET',download,who)).statusCode,404)
      assert.equal((await send({assetIds:[pending.assetId]},patient)).status,409)
      assert.equal((await write('/attachment-links/'+link+'/revoke',{reason:'Synthetic withdrawal'},undefined,actor)).status,404)
      const linkRevokeKey=randomUUID()
      ok(await write('/attachment-links/'+link+'/revoke',{reason:'Synthetic withdrawal'},undefined,patient,'POST',linkRevokeKey))
      assert.deepEqual(await req('POST','/operations/recovery',{...patient,payload:{clientKey:linkRevokeKey,commandKind:'comLinkRevoke'}}),{status:200,body:{state:'committed'}})
      assert.equal((await binary('GET',download,actor)).statusCode,404)
      assert.deepEqual(ok(await get(msgPath,actor)).items.find(x=>x.id===media.id).attachmentLinkIds,[])
      // Private record file: never visible to P/G or sibling context merely by ID.
      const recAssetKey=randomUUID()
      const recAsset=ok(await write('/attachments',{expectedBytes:bytes.length,mime:'text/plain',parentKind:'record',parentId:newRecord.id},undefined,actor,'POST',recAssetKey))
      assert.deepEqual(await req('POST','/operations/recovery',{...actor,payload:{clientKey:recAssetKey,commandKind:'comAssetCreate'}}),{status:200,body:{state:'committed'}})
      assert.equal(ok(await upload(recAsset.assetId,bytes,actor)).state,'accepted')
      const recLinkKey=randomUUID()
      const recLink=ok(await write('/attachments/'+recAsset.assetId+'/links',{parentKind:'record',parentId:newRecord.id},undefined,actor,'POST',recLinkKey))
      assert.deepEqual(await req('POST','/operations/recovery',{...actor,payload:{clientKey:recLinkKey,commandKind:'comLinkCreate'}}),{status:200,body:{state:'committed'}})
      assert.equal(ok(await get('/attachment-links?parentKind=record&parentId='+newRecord.id)).items[0].id,recLink.id)
      assert.equal((await get('/attachment-links?parentKind=record&parentId='+newRecord.id,patient)).status,404)
      assert.deepEqual((await binary('GET','/attachment-links/'+recLink.id+'/content',actor)).rawPayload,bytes)
      assert.equal((await binary('GET','/attachment-links/'+recLink.id+'/content',patient)).statusCode,404)
      // Source-bound plan reminders and safe notification on actual publication.
      const today=new Date(Date.now()+3.5*3600000).toISOString().slice(0,10)
      const tomorrow=new Date(Date.parse(today+'T00:00:00Z')+86400000).toISOString().slice(0,10)
      const end=new Date(Date.parse(today+'T00:00:00Z')+2*86400000).toISOString().slice(0,10)
      const ex=ok(await get('/exercises')).items[0]
      const planData={title:'Synthetic COM plan',effectiveFrom:tomorrow,effectiveTo:end,timezone:'Asia/Tehran',items:[{exerciseVersionId:ex.versionId,weekdays:[1,2,3,4,5,6,7],dose:{repetitions:1}}]}
      const draft=ok(await write(casePath+'/plans',planData))
      // Link exercise prescription media only before publication; retained item history blocks destructive draft rewrite.
      const itemId=draft.items[0].itemId
      assert(itemId)
      const itemAsset=ok(await intent(png.length,'image/png',actor,'prescription_item',itemId))
      assert.equal(ok(await upload(itemAsset.assetId,png,actor)).state,'accepted')
      const itemLink=ok(await write('/attachments/'+itemAsset.assetId+'/links',{parentKind:'prescription_item',parentId:itemId}))
      assert.equal((await binary('GET','/attachment-links/'+itemLink.id+'/content',patient)).statusCode,404)
      assert.equal((await write('/plans/'+draft.id+'/draft',planData,draft.revision,actor,'PATCH')).status,409)
      const pub=ok(await write('/plans/'+draft.id+'/publish',{effectiveFrom:tomorrow},draft.revision))
      assert.deepEqual((await binary('GET','/attachment-links/'+itemLink.id+'/content',patient)).rawPayload,png)
      assert.equal((await intent(png.length,'image/png',actor,'prescription_item',itemId)).status,404)
      ok(await write('/attachment-links/'+itemLink.id+'/revoke',{reason:'Synthetic media withdrawal'}))
      assert.equal((await binary('GET','/attachment-links/'+itemLink.id+'/content',patient)).statusCode,404)
      const planNotice=ok(await get(nPath,patient)).items.find(x=>x.resourceId===draft.id)
      assert(planNotice);assert.equal(planNotice.category,'plan.published')
      const reminderData={planId:draft.id,scheduledAt:new Date(tomorrow+'T12:00:00+03:30').toISOString(),timezone:'Asia/Tehran'}
      assert.equal(ok(await write('/reminders/preview',reminderData,undefined,patient)).canSchedule,true)
      assert.equal((await write('/reminders',reminderData,undefined,privateActor)).status,404)
      const reminderKey=randomUUID()
      const reminder=ok(await write('/reminders',reminderData,undefined,patient,'POST',reminderKey))
      assert.deepEqual(ok(await write('/reminders',reminderData,undefined,patient,'POST',reminderKey)),reminder)
      assert(!ok(await get('/reminders',selfActor)).items.some(x=>x.id===reminder.id))
      assert.equal((await write('/reminders/'+reminder.id,{cancel:true},reminder.revision,selfActor,'PATCH')).status,404)
      const reminderEvent=(await q("SELECT j.available_at,j.state FROM outbox_job j JOIN domain_event e ON e.id=j.event_id WHERE e.resource_id=$1 AND e.event_type='reminder.due'",[reminder.id])).rows[0]
      assert.equal(reminderEvent.state,'ready');assert.equal(reminderEvent.available_at.toISOString(),reminderData.scheduledAt)
      assert((await drain())>0)
      assert(ok(await get('/followups')).items.some(x=>x.sourceKind==='renewal'&&x.sourceId===draft.id))
      assert.equal((await q("SELECT count(*)::int n FROM followup_task WHERE source_kind='outcome' AND workspace_id=$1",[newClinic])).rows[0].n>0,true)
      ok(await write('/plans/'+draft.id+'/end',{effectiveFrom:tomorrow,reason:'Synthetic cutoff'},pub.planRevision))
      assert.equal(ok(await get('/reminders',patient)).items.find(x=>x.id===reminder.id).state,'cancelled')
      assert(!ok(await get(nPath,patient)).items.some(x=>x.id===planNotice.id))
      assert.equal((await write('/reminders',reminderData,undefined,patient,'POST',reminderKey)).status,409)
      // Real existing appointment from earlier scheduler fixtures, with a source-bound reminder.
      const ap=(await q("SELECT id,starts_at,revision::text FROM appointment WHERE workspace_id=$1 AND record_id=$2 AND state IN ('scheduled','confirmed') AND starts_at>now()+interval '2 hours' ORDER BY starts_at LIMIT 1",[newClinic,newRecord.id])).rows[0]
      assert(ap,'Expected pre-existing synthetic future appointment')
      const appointmentReminder=ok(await write('/reminders',{appointmentId:ap.id,scheduledAt:new Date(ap.starts_at.getTime()-3600000).toISOString(),timezone:'Asia/Tehran'},undefined,patient))
      const rescheduledReminder=ok(await write('/reminders/'+appointmentReminder.id,{scheduledAt:new Date(ap.starts_at.getTime()-1800000).toISOString()},appointmentReminder.revision,patient,'PATCH'))
      assert.equal(rescheduledReminder.revision,'2')
      // Transactional event/outbox dedupe; no raw table or superseded dispatcher access.
      assert.equal((await q("SELECT count(*)::int n FROM domain_event e JOIN outbox_job j ON j.event_id=e.id WHERE e.resource_id=$1 AND e.event_type='message.created'",[first.id])).rows[0].n,1)
      assert.equal((await q("SELECT count(*)::int n FROM domain_event e JOIN outbox_job j ON j.event_id=e.id WHERE e.resource_id=$1 AND j.consumer='followup-v1'",[reply.id])).rows[0].n,1)
      const count=(await q('SELECT count(*)::int n FROM message WHERE conversation_id=$1',[conversation.id])).rows[0].n
      assert.equal(count,4) // first, response, quiet, image; failed asset sends never committed.
      await assert.rejects(()=>q("UPDATE message SET body='Synthetic tamper' WHERE id=$1",[first.id]),e=>e.code==='23514')
      for(const client of [identity,tenant])for(const table of ['message','message_receipt','conversation_participant','attachment','synthetic_asset_bytes','notification','domain_event','outbox_job'])await assert.rejects(()=>client.query('SELECT * FROM arama.'+table),e=>e.code==='42501')
      await assert.rejects(()=>tenant.query("SELECT arama.b607_dispatch('carePlanList',NULL,NULL,'{}',NULL)"),e=>e.code==='42501')
      // OPS: exact context recovery, P/G refresh gate and due reminders with source/preference revalidation.
      const recovered=ok(await get('/operations/by-key/'+messageKey+'?commandKind=comMessageSend',actor))
      assert.equal(recovered.resourceId,first.id);assert.equal(recovered.state,'committed')
      assert.deepEqual(ok(await get('/operations/'+recovered.operationId,actor)),recovered)
      for(const who of [patient,selfActor,privateActor,managerActor])assert.equal((await get('/operations/'+recovered.operationId,who)).status,404)
      assert.deepEqual(ok(await get('/sync?projectionKey=conversations',patient)),{contextId:patient.context,refreshRequired:true})
      assert.equal((await get('/sync?projectionKey=finance.cash',patient)).status,404)
      assert.equal((await get('/sync?projectionKey=unrecognized',actor)).status,404)
      const upcoming=ap
      const dueTime=new Date(Date.now()+1600).toISOString()
      const due=ok(await write('/reminders',{appointmentId:upcoming.id,scheduledAt:dueTime,timezone:'Asia/Tehran'},undefined,patient))
      const suppressed=ok(await write('/reminders',{scheduledAt:dueTime,timezone:'Asia/Tehran'},undefined,selfActor))
      ok(await write(prefPath,{eventType:'reminder.due',channel:'in_app',enabled:false},'1',selfActor,'PUT'))
      await new Promise(resolve=>setTimeout(resolve,1750))
      const dueJob=(await q("SELECT j.id FROM outbox_job j JOIN domain_event e ON e.id=j.event_id WHERE e.resource_id=$1 AND e.event_type='reminder.due'",[due.id])).rows[0].id
      await q("UPDATE outbox_job SET available_at=now()-interval '30 days' WHERE id=$1",[dueJob])
      // Owner-only fault injection: after reminder and notification writes but before settlement,
      // make the delivery insert fail. Worker subtransaction must roll every derived write back.
      await q(`CREATE FUNCTION ops_fixture_fail_delivery() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF EXISTS(SELECT 1 FROM arama.notification WHERE id=NEW.notification_id AND resource_id='${due.id}'::uuid) THEN RAISE EXCEPTION 'fixture-private-failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER ops_fixture_fail_delivery BEFORE INSERT ON delivery_attempt FOR EACH ROW EXECUTE FUNCTION ops_fixture_fail_delivery()`)
      const faultWorker=randomUUID(),faultLease=(await ops.claim(faultWorker,1))[0]
      assert.equal(faultLease.id,dueJob)
      try{
        assert.equal(await ops.execute(faultWorker,faultLease),'retry')
        assert.equal((await q('SELECT state FROM reminder WHERE id=$1',[due.id])).rows[0].state,'scheduled')
        assert.equal((await q('SELECT count(*)::int n FROM notification WHERE resource_id=$1',[due.id])).rows[0].n,0)
        const job=(await q('SELECT state,safe_error_code,attempts,available_at>now() AS backing_off FROM outbox_job WHERE id=$1',[dueJob])).rows[0]
        assert.deepEqual(job,{state:'ready',safe_error_code:'consumer_failed',attempts:1,backing_off:true})
      }finally{await q('DROP TRIGGER ops_fixture_fail_delivery ON delivery_attempt; DROP FUNCTION ops_fixture_fail_delivery()')}
      await q("UPDATE outbox_job SET available_at=now()-interval '30 days' WHERE id=$1",[dueJob])
      assert((await drain())>0)
      assert.equal(ok(await get('/reminders',patient)).items.find(x=>x.id===due.id).state,'delivered')
      assert.equal(ok(await get('/reminders',selfActor)).items.find(x=>x.id===suppressed.id).state,'cancelled')
      assert(ok(await get(nPath,patient)).items.some(x=>x.resourceId===due.id&&x.category==='reminder.due'))
      assert(!ok(await get(nPath,selfActor)).items.some(x=>x.resourceId===suppressed.id))
      assert.equal(ok(await get('/followups')).items.find(x=>x.id===task.id).state,'completed')
      assert(ok(await get('/followups')).items.some(x=>x.sourceId===media.id&&x.sourceKind==='message'&&x.state==='pending'))
      assert.equal((await q("SELECT count(*)::int n FROM delivery_attempt da JOIN notification n ON n.id=da.notification_id WHERE n.resource_id=$1 AND da.channel='in_app'",[due.id])).rows[0].n,1)
      ok(await write('/appointments/'+ap.id+'/cancel',{scope:'one',reason:'patient_request'},ap.revision,managerActor))
      assert.equal(ok(await get('/reminders',patient)).items.find(x=>x.id===appointmentReminder.id).state,'cancelled')
      assert(ok(await get(nPath,patient)).items.some(x=>x.resourceId===ap.id&&x.category==='appointment.changed'))
      assert.equal((await get('/appointments/'+ap.id+'/charge',patient)).status,404)
      assert.equal((await get('/appointments/'+ap.id+'/charge',selfActor)).status,404)
      assert(!ok(await get(nPath,patient)).items.some(x=>x.resourceId===due.id))
      await drain()
      assert.equal(await drain(),0)
      const revokedDue=ok(await write('/reminders',{scheduledAt:new Date(Date.now()+1400).toISOString(),timezone:'Asia/Tehran'},undefined,patient))
      ok(await write('/access-grants/'+g.granted.id+'/revoke',{reason:'Synthetic consent withdrawal'},'1',reviewerActor))
      for(const path of [msgPath,nPath,'/reminders','/attachments/'+pending.assetId+'/state'])assert.equal((await get(path,patient)).status,404)
      assert.equal((await send({body:'Synthetic first message'},actor,messageKey)).status,404)
      assert.equal((await send({body:'Synthetic after revoke'})).status,404)
      assert.equal((await get('/sync?projectionKey=conversations',patient)).status,404)
      await new Promise(resolve=>setTimeout(resolve,1550))
      await drain()
      assert.equal((await q('SELECT state FROM reminder WHERE id=$1',[revokedDue.id])).rows[0].state,'cancelled')
      assert.equal((await q('SELECT count(*)::int n FROM notification WHERE resource_id=$1',[revokedDue.id])).rows[0].n,0)
      assert.equal(ok(await get('/conversations/'+selfConversation.id+'/messages',selfActor)).items[0].id,selfMsg.id)
      ok(await write('/access-grants/'+self.granted.id+'/revoke',{reason:'Synthetic consent withdrawal'},'1',reviewerActor))
    })
    await t.test('B06-06a FIN: policy gate, scoped quote, immutable ledger, idempotency, allocations and cash closure',async()=>{
      const actor={token:clinicOwnerToken,context:ownerContext}
      const clinician={token:applicantToken,context:teamContext}
      const privateActor={token:therapist.accessToken,context:privateContext}
      const get=(path,who=actor)=>req('GET',path,who)
      const write=(path,payload,revision,who=actor,key=randomUUID())=>req('POST',path,{...who,key,revision,payload})
      const ok=r=>{assert.equal(r.status,200,JSON.stringify(r.body));return r.body}
      const old=(await q("SELECT appointment_id FROM visit_charge WHERE workspace_id=$1 AND state='needs_policy' LIMIT 1",[newClinic])).rows[0]
      assert(old)
      const chargePath=id=>'/appointments/'+id+'/charge'
      const oldCharge=ok(await get(chargePath(old.appointment_id)))
      assert.equal(oldCharge.state,'needs_policy');assert(!('assessedMinor' in oldCharge))
      assert.equal((await get(chargePath(old.appointment_id),clinician)).status,404)
      assert.equal((await get(chargePath(old.appointment_id),privateActor)).status,404)
      assert.equal((await get(chargePath(old.appointment_id),{token:managerToken.accessToken,context:manager.context})).status,404)
      assert.equal((await get(chargePath(old.appointment_id),financeReception)).status,404)
      const receptionMember=(await q('SELECT membership_id FROM actor_context WHERE id=$1',[financeReception.context])).rows[0].membership_id
      const receptionRev=(await q('SELECT revision::text FROM membership WHERE id=$1',[receptionMember])).rows[0].revision
      const delegated=ok(await write('/memberships/'+receptionMember+'/permissions',{siteIds:[newSite],reason:'Synthetic finance delegation',grantActionIds:['finance.charge.read','finance.receipt.read']},receptionRev))
      assert.equal(ok(await get(chargePath(old.appointment_id),financeReception)).id,oldCharge.id)
      assert.equal((await write('/memberships/'+receptionMember+'/permissions',{siteIds:[newSite],reason:'Synthetic forbidden price grant',grantActionIds:['finance.price.manage']},delegated.revision)).status,422)
      // A therapist cannot receive a finance grant even from the owner.
      const memberRev=(await q('SELECT revision::text FROM membership WHERE id=$1',[teamMember])).rows[0].revision
      assert.equal((await write('/memberships/'+teamMember+'/permissions',{siteIds:[newSite],reason:'Synthetic forbidden finance grant',grantActionIds:['finance.charge.read']},memberRev)).status,422)
      const service=ok(await write('/sites/'+newSite+'/services',{name:'Synthetic ledger service',category:'OT',modality:'in_person',durationsMinutes:[45]}))
      ok(await write('/services/'+service.id+'/providers',{siteId:newSite,membershipId:teamMember,practitionerId:profileId,startsAt:new Date().toISOString()}))
      const quotePayload={siteId:newSite,serviceId:service.id,durationMinutes:45,currencyCode:'IRR',discountMinor:'10000'}
      const money=amountMinor=>({amountMinor,currencyCode:'IRR'})
      const publish=amount=>write('/sites/'+newSite+'/price-versions',{serviceId:service.id,durationMinutes:45,price:money(amount),effectiveFrom:new Date().toISOString(),policyRef:'synthetic-fin-v1'})
      assert.equal((await publish('100000')).status,422)
      assert.equal((await write('/price-quotes',quotePayload)).status,422)
      const businessDate=(await q("SELECT (now() AT TIME ZONE timezone)::date::text AS day FROM site WHERE id=$1",[newSite])).rows[0].day
      const payment=(amount,method='cash')=>({amount:money(amount),method,businessDate})
      assert.equal((await write('/charges/'+oldCharge.id+'/payments',payment('100'),oldCharge.revision)).status,422)
      await q("INSERT INTO synthetic_finance_policy(workspace_id,site_id,policy_ref,currency,enabled,max_discount_bps,allow_adjustment_after_receipt,allow_refund,allow_correction,allow_close) VALUES($1,$2,'synthetic-fin-v1','IRR',true,2000,true,true,true,true)",[newClinic,newSite])
      const version=ok(await publish('100000'))
      assert.equal((await write('/price-quotes',{...quotePayload,discountMinor:'20001'})).status,422)
      assert.equal((await write('/price-quotes',quotePayload,undefined,clinician)).status,404)
      const key=randomUUID(),quote=ok(await write('/price-quotes',quotePayload,undefined,actor,key))
      assert.equal(quote.total.amountMinor,'90000')
      assert.deepEqual(ok(await write('/price-quotes',quotePayload,undefined,actor,key)),quote)
      const from=new Date(Date.now()+14*86400000).toISOString().slice(0,10),to=new Date(Date.now()+28*86400000).toISOString().slice(0,10)
      const booking=async(quoteId)=>{
        const slots=ok(await write('/availability/preview',{siteId:newSite,recordId:newRecord.id,practitionerId:profileId,serviceId:service.id,from,to,durationMinutes:45})).windows
        assert(slots.length,'Synthetic finance appointment capacity')
        const startsAt=new Date(slots[0].startsAt).toISOString(),local=new Date(Date.parse(startsAt)+210*60000).toISOString()
        return {siteId:newSite,recordId:newRecord.id,practitionerId:profileId,serviceId:service.id,slot:{localDate:local.slice(0,10),localTime:local.slice(11,16),timezone:'Asia/Tehran',startsAt,durationMinutes:45},...(quoteId?{quoteId}:{})}
      }
      const bookPayload=await booking(quote.id),bookKey=randomUUID()
      const ap=ok(await write('/appointments',bookPayload,undefined,actor,bookKey)).items[0]
      assert.equal(ok(await write('/appointments',bookPayload,undefined,actor,bookKey)).items[0].id,ap.id)
      assert.equal((await write('/appointments',await booking(quote.id))).status,409)
      let ch=ok(await get(chargePath(ap.id)));const path='/charges/'+ch.id
      assert.equal(ch.assessedMinor,'90000');assert.equal(ch.balanceMinor,'90000')
      const nextQuote=ok(await write('/price-quotes',quotePayload))
      ok(await publish('120000'))
      assert.equal((await write('/appointments',await booking(nextQuote.id))).status,409)
      const ap2=ok(await write('/appointments',await booking())).items[0]
      const ch2=ok(await get(chargePath(ap2.id)))
      assert.equal(ch2.assessedMinor,'120000')
      assert.equal(ok(await get(chargePath(ap.id))).assessedMinor,'90000')
      await assert.rejects(()=>q("UPDATE price_rule_version SET amount_minor=1 WHERE id=$1",[version.priceVersionId]),e=>e.code==='23514')
      const payKey=randomUUID(),firstRequest=()=>write(path+'/payments',payment('40000'),ch.revision,actor,payKey)
      const both=await Promise.all([firstRequest(),firstRequest()])
      const first=ok(both[0]);assert.deepEqual(ok(both[1]),first)
      assert.equal((await write(path+'/payments',payment('40001'),ch.revision,actor,payKey)).status,409)
      assert.equal((await write(path+'/payments',payment('1000'),ch.revision,financeReception)).status,404)
      assert.deepEqual(ok(await get('/receipts/'+first.id,financeReception)),first)
      const readOnlySource=ok(await get(path+'/receipts',financeReception)).items[0]
      assert.equal(readOnlySource.movementKind,'payment')
      assert.equal(readOnlySource.sourceAvailableMinor,'40000')
      assert.equal(readOnlySource.refundAvailableMinor,'0')
      assert.equal(readOnlySource.correctionDecreaseAvailableMinor,'0')
      assert.equal(readOnlySource.correctionIncreaseAvailableMinor,'0')

      ok(await write('/memberships/'+receptionMember+'/permissions',{siteIds:[newSite],reason:'Synthetic finance revocation',revokeActionIds:['finance.charge.read','finance.receipt.read']},delegated.revision))
      assert.equal((await get('/receipts/'+first.id,financeReception)).status,404)
      assert.equal((await write(path+'/payments',payment('1000'),ch.revision)).status,412)
      ch=ok(await get(chargePath(ap.id)));assert.equal(ch.netReceivedMinor,'40000')
      assert.equal((await write(path+'/payments',payment('50001'),ch.revision)).status,422)
      assert.equal((await write(path+'/payments',{...payment('100'),businessDate:'2000-01-01'},ch.revision)).status,422)
      const card=ok(await write(path+'/payments',payment('20000','card_terminal'),ch.revision))
      ch=ok(await get(chargePath(ap.id)))
      ch=ok(await write(path+'/adjustments',{deltaMinor:'-5000',reason:'Synthetic discount',policyRef:'synthetic-fin-v1'},ch.revision))
      assert.equal(ch.assessedMinor,'85000');assert.equal(ch.balanceMinor,'25000')
      const refund={...payment('10000'),allocations:[{originalMovementId:first.movementId,amountMinor:'10000'}],reason:'Synthetic refund'}
      assert.equal((await write(path+'/refunds',{...refund,method:'card_terminal'},ch.revision)).status,422)
      assert.equal((await write('/charges/'+ch2.id+'/refunds',refund,ch2.revision)).status,422)
      const refundKey=randomUUID(),refunded=ok(await write(path+'/refunds',refund,ch.revision,actor,refundKey));assert.equal(refunded.signedAmountMinor,'-10000')
      assert.deepEqual(ok(await req('POST','/operations/recovery',{...actor,payload:{clientKey:refundKey,commandKind:'finRefund'}})),{state:'committed'})
      ch=ok(await get(chargePath(ap.id)))
      const correction={deltaMinor:'-5000',currencyCode:'IRR',method:'cash',originalMovementId:first.movementId,reason:'Synthetic correction',businessDate}
      assert.equal((await write(path+'/corrections',{...correction,deltaMinor:'-30001'},ch.revision)).status,422)
      const correctionKey=randomUUID(),corrected=ok(await write(path+'/corrections',correction,ch.revision,actor,correctionKey));assert.equal(corrected.signedAmountMinor,'-5000')
      assert.deepEqual(ok(await req('POST','/operations/recovery',{...actor,payload:{clientKey:correctionKey,commandKind:'finCorrection'}})),{state:'committed'})
      ch=ok(await get(chargePath(ap.id)));assert.equal(ch.netReceivedMinor,'45000');assert.equal(ch.balanceMinor,'40000')
      const sources=ok(await get(path+'/receipts')).items
      assert.equal(sources.length,4)
      assert(sources.every(r=>r.chargeRevision===ch.revision&&r.businessDate===businessDate))
      const source=sources.find(r=>r.id===first.id)
      assert.deepEqual([source.movementKind,source.sourceAvailableMinor,source.refundAvailableMinor,source.correctionDecreaseAvailableMinor,source.correctionIncreaseAvailableMinor],['payment','25000','25000','25000','40000'])
      const other=sources.find(r=>r.id===card.id)
      assert.equal(other.refundAvailableMinor,'20000')
      for(const [id,kind] of [[refunded.id,'refund'],[corrected.id,'receipt_correction']]){
        const r=sources.find(x=>x.id===id);assert.equal(r.movementKind,kind)
        assert.deepEqual([r.sourceAvailableMinor,r.refundAvailableMinor,r.correctionDecreaseAvailableMinor,r.correctionIncreaseAvailableMinor],['0','0','0','0'])
      }
      assert.equal((await get(path+'/receipts',financeReception)).status,404)
      assert.equal((await get(path+'/receipts',clinician)).status,404)
      for(const [kind,endpoint,payload] of [['finRefund','refunds',refund],['finCorrection','corrections',correction]]){
        const sealed=randomUUID()
        assert.deepEqual(ok(await req('POST','/operations/recovery',{...actor,payload:{clientKey:sealed,commandKind:kind}})),{state:'sealed'})
        assert.equal((await write(path+'/'+endpoint,payload,ch.revision,actor,sealed)).status,409)
      }

      assert.deepEqual(ok(await get('/receipts/'+card.id)),card)
      assert.equal((await get('/receipts/'+card.id,clinician)).status,404)
      const dayPath='/sites/'+newSite+'/cash-days?businessDate='+businessDate+'&currencyCode=IRR'
      // Refund race: two different keys on the same payment cannot both spend its remaining value.
      const secondPayment=ok(await write('/charges/'+ch2.id+'/payments',payment('3000'),ch2.revision))
      const secondCharge=ok(await get(chargePath(ap2.id)))
      const r2={...payment('2000'),allocations:[{originalMovementId:secondPayment.movementId,amountMinor:'2000'}],reason:'Synthetic allocation race'}
      const refundRace=await Promise.all([write('/charges/'+ch2.id+'/refunds',r2,secondCharge.revision),write('/charges/'+ch2.id+'/refunds',r2,secondCharge.revision)])
      assert.deepEqual(refundRace.map(r=>r.status).sort(),[200,412],JSON.stringify(refundRace))
      const afterRace=ok(await get(chargePath(ap2.id)))
      assert.equal((await write('/charges/'+ch2.id+'/refunds',r2,afterRace.revision)).status,422)
      assert.equal(afterRace.netReceivedMinor,'1000')
      let day=ok(await get(dayPath)).items[0]
      assert.equal(day.expectedCashMinor,'26000');assert.equal(day.expectedCardMinor,'20000')
      assert.equal(ok(await get('/cash-days/'+day.id+'/receipts')).items.length,6)
      // Two distinct changes using one revision: only one commits.
      const concurrent=await Promise.all([write(path+'/payments',payment('1000'),ch.revision),write(path+'/payments',payment('1000'),ch.revision)])
      assert.deepEqual(concurrent.map(r=>r.status).sort(),[200,412],JSON.stringify(concurrent))
      const closePath='/cash-days/'+day.id+'/close',closeData={actualCashMinor:'27000',actualCardMinor:'20000'}
      assert.equal((await write(closePath,closeData,day.revision)).status,412)
      day=ok(await get(dayPath)).items[0]
      assert.equal((await write(closePath,{...closeData,actualCashMinor:'26999'},day.revision)).status,422)
      // Race closing a day with a payment on a different charge: exactly one transaction wins.
      const closeKey=randomUUID(),closePayload={...closeData,actualCashMinor:'26999',reason:'Synthetic variance'}
      const [closing,paying]=await Promise.all([write(closePath,closePayload,day.revision,actor,closeKey),write('/charges/'+ch2.id+'/payments',payment('1000'),afterRace.revision)])
      let closed
      if(closing.status===200){
        assert.equal(paying.status,409,JSON.stringify(paying));closed=closing.body
        assert.equal(closed.cashVarianceMinor,'-1')
        assert.deepEqual(ok(await write(closePath,closePayload,day.revision,actor,closeKey)),closed)
      }else{
        assert.equal(closing.status,412,JSON.stringify(closing));ok(paying)
        day=ok(await get(dayPath)).items[0];assert.equal(day.expectedCashMinor,'28000')
        closed=ok(await write(closePath,{actualCashMinor:'27999',actualCardMinor:'20000',reason:'Synthetic variance'},day.revision))
        assert.equal(closed.cashVarianceMinor,'-1')
      }
      assert.equal(closed.state,'closed')
      ch=ok(await get(chargePath(ap.id)))
      assert.equal((await write(path+'/payments',payment('1000'),ch.revision)).status,409)
      assert.equal((await write(closePath,closeData,closed.revision)).status,409)
      // Historical receipt persists after day closure; original request must use original revision.
      assert.deepEqual(ok(await write(path+'/payments',payment('40000'),'1',actor,payKey)),first)
      ok(await write('/appointments/'+ap.id+'/cancel',{scope:'one',reason:'patient_request'},ap.revision))
      const reviewed=ok(await get(chargePath(ap.id)))
      assert.equal(reviewed.reviewRequired,true);assert.equal(reviewed.reviewReason,'terminal');assert.equal(reviewed.assessedMinor,'85000')
      assert.equal((await write(path+'/payments',payment('1000'),reviewed.revision)).status,422)
      assert.equal((await q("SELECT count(*)::int n FROM money_movement WHERE charge_id=$1",[ch.id])).rows[0].n,5)
      assert.equal((await q("SELECT count(*)::int n FROM cash_closure WHERE cash_day_id=$1",[day.id])).rows[0].n,1)
      assert.equal((await q("SELECT count(*)::int n FROM domain_event e JOIN outbox_job j ON j.event_id=e.id WHERE j.consumer='finance-sync-v1' AND e.resource_id=$1",[first.movementId])).rows[0].n,1)
      await assert.rejects(()=>q("UPDATE receipt SET receipt_number='tampered' WHERE id=$1",[first.id]),e=>e.code==='23514')
      for(const client of [identity,tenant])for(const table of ['synthetic_finance_policy','price_rule_version','price_quote','visit_charge','money_movement','refund_allocation','receipt','cash_closure'])await assert.rejects(()=>client.query('SELECT * FROM arama.'+table),e=>e.code==='42501')
      await assert.rejects(()=>tenant.query("SELECT arama.b608_dispatch('comNotificationList',NULL,NULL,'{}',NULL)"),e=>e.code==='42501')
      await q('UPDATE synthetic_finance_policy SET enabled=false WHERE site_id=$1',[newSite])
      assert.equal((await write('/price-quotes',quotePayload)).status,422)
      assert.deepEqual(ok(await get('/receipts/'+first.id)),first)
      const closedSources=ok(await get(path+'/receipts')).items
      assert(closedSources.every(r=>r.refundAvailableMinor==='0'&&r.correctionDecreaseAvailableMinor==='0'&&r.correctionIncreaseAvailableMinor==='0'))

      const recovered=ok(await get('/operations/by-key/'+payKey+'?commandKind=finPayment'))
      assert.equal(recovered.resourceId,first.id)
      assert.deepEqual(ok(await get('/operations/'+recovered.operationId)),recovered)
      assert.equal((await get('/operations/'+recovered.operationId,financeReception)).status,404)
      assert.deepEqual(ok(await get('/sync?projectionKey=finance.cash')),{contextId:ownerContext,refreshRequired:true})
      assert.equal((await get('/sync?projectionKey=finance.cash',clinician)).status,404)
    })
    await t.test('B07-03 checkout: separate clinic and private payees, self-patient, snapshot, idempotency and refund',async t=>{
      const managerActor={token:clinicOwnerToken,context:ownerContext},privateActor={token:therapist.accessToken,context:privateContext}
      const ok=r=>{assert.equal(r.status,200,JSON.stringify(r.body));return r.body}
      const get=(path,who)=>req('GET',path,who)
      const post=(path,who,payload={},revision,key=randomUUID())=>req('POST',path,{...who,payload,key,revision})
      const account=await seed('Synthetic checkout self','fixture-checkout-self')
      const token=(await login('fixture-checkout-self')).accessToken
      const person=(await q('SELECT person_id FROM account WHERE id=$1',[account])).rows[0].person_id
      const subject=await ins("INSERT INTO patient_subject(person_id,identity_state) VALUES($1,'verified')",[person])
      const privateMember=(await q('SELECT membership_id FROM actor_context WHERE id=$1',[privateContext])).rows[0].membership_id
      const privateProfile=(await q('SELECT pp.id FROM practitioner_profile pp JOIN account a ON a.person_id=pp.person_id WHERE a.id=$1',[therapistAccount])).rows[0].id
      const fixtures=[]
      for(const [owner,w,site,member,profile,kind,mode] of [[managerActor,newClinic,newSite,teamMember,profileId,'clinic','full'],[privateActor,practice.id,privateSite,privateMember,privateProfile,'private_practice','deposit']]){
        await q("INSERT INTO synthetic_finance_policy(workspace_id,site_id,policy_ref,currency,enabled,max_discount_bps,allow_refund) VALUES($1,$2,'synthetic-fin-v1','IRR',true,0,true) ON CONFLICT(site_id) DO UPDATE SET enabled=true",[w,site])
        const service=ok(await post('/sites/'+site+'/services',owner,{name:'Synthetic checkout '+kind,category:'OT',modality:'in_person',durationsMinutes:[45]}))
        ok(await post('/services/'+service.id+'/providers',owner,{siteId:site,membershipId:member,practitionerId:profile,startsAt:new Date().toISOString()}))
        const rec=await ins("INSERT INTO patient_record(workspace_id,subject_id,display_name,search_key,created_by,state) VALUES($1,$2,'Synthetic checkout','synthetic checkout',$3,'active')",[w,subject,kind==='clinic'?clinicOwner:therapistAccount])
        await q("INSERT INTO patient_site_access(workspace_id,record_id,site_id,reason) VALUES($1,$2,$3,'registration')",[w,rec,site])
        const grantId=await ins("INSERT INTO patient_access_grant(account_id,subject_id,kind,evidence_ref) VALUES($1,$2,'self','synthetic checkout fixture')",[account,subject])
        for(const act of ['patient.identity.read','schedule.agenda.read'])await q("INSERT INTO patient_grant_scope(workspace_id,grant_id,subject_id,record_id,action_id) VALUES($1,$2,$3,$4,$5)",[w,grantId,subject,rec,act])
        const context=await ins("INSERT INTO actor_context(account_id,role,workspace_id,record_id,patient_grant_id) VALUES($1,'P',$2,$3,$4)",[account,w,rec,grantId])
        const who={token,context}
        ok(await post('/sites/'+site+'/price-versions',owner,{serviceId:service.id,durationMinutes:45,price:{amountMinor:'100000',currencyCode:'IRR'},effectiveFrom:new Date().toISOString(),policyRef:'synthetic-fin-v1'}))
        const terms={serviceId:service.id,mode,...(mode==='deposit'?{depositMinor:'30000'}:{})},termsKey=randomUUID()
        ok(await post('/sites/'+site+'/checkout-terms',owner,terms,undefined,termsKey))
        ok(await post('/sites/'+site+'/checkout-terms',owner,terms,undefined,termsKey))
        const raceKey=randomUUID()
        const [write,recovery]=await Promise.all([
          post('/sites/'+site+'/checkout-terms',owner,terms,undefined,raceKey),
          req('POST','/operations/recovery',{...owner,payload:{clientKey:raceKey,commandKind:'checkoutTermsSet'}})
        ])
        assert.equal(recovery.status,200)
        assert([200,409].includes(write.status))
        assert.equal(recovery.body.state,write.status===200?'committed':'sealed')
        assert.equal(ok(await get('/services/'+service.id+'/checkout-terms',owner)).mode,mode)
        const from=new Date(Date.now()+35*86400000).toISOString().slice(0,10),to=new Date(Date.now()+49*86400000).toISOString().slice(0,10)
        const preview=ok(await req('POST','/availability/preview',{...owner,payload:{siteId:site,recordId:rec,practitionerId:profile,serviceId:service.id,from,to,durationMinutes:45}}))
        assert(preview.windows.length)
        const startsAt=new Date(preview.windows[0].startsAt).toISOString(),local=new Date(Date.parse(startsAt)+210*60000).toISOString()
        const ap=ok(await post('/appointments',owner,{siteId:site,recordId:rec,practitionerId:profile,serviceId:service.id,slot:{localDate:local.slice(0,10),localTime:local.slice(11,16),timezone:'Asia/Tehran',startsAt,durationMinutes:45}})).items[0]
        const base='/appointments/'+ap.id,view=ok(await get(base+'/checkout',who))
        assert.equal(view.ownerKind,kind);assert.equal(view.charge.assessedMinor,'100000');assert.equal(view.onlineDueMinor,mode==='deposit'?'30000':'100000');assert(view.onlineEnabled)
        assert.equal(ok(await get(base+'/checkout',owner)).onlineEnabled,false)
        assert.equal((await get(base+'/charge',who)).status,404)
        assert.equal((await get(base+'/checkout',kind==='clinic'?privateActor:managerActor)).status,404)
        ok(await post('/sites/'+site+'/checkout-terms',owner,{serviceId:service.id,mode:'in_person'}))
        assert.equal(ok(await get(base+'/checkout',who)).mode,mode,'Terms snapshot')
        assert.equal((await post(base+'/checkout-intents',who,{amountMinor:'1'},view.charge.revision)).status,422)
        const failIntent=ok(await post(base+'/checkout-intents',who,{},view.charge.revision))
        const fail=ok(await post('/checkout-intents/'+failIntent.id+'/simulate',who,{success:false}))
        assert.equal(fail.state,'failed');assert.equal(ok(await get(base+'/checkout',who)).charge.netReceivedMinor,'0')
        const key=randomUUID(),intent=ok(await post(base+'/checkout-intents',who,{},view.charge.revision,key))
        assert.deepEqual(ok(await post(base+'/checkout-intents',who,{},view.charge.revision,key)),intent)
        const overlap=ok(await post(base+'/checkout-intents',who,{},view.charge.revision))
        // Two independent in-flight authorizations of the same charge must settle only once.
        const contenders=[intent,overlap].map(item=>({item,key:randomUUID()}))
        const simulatePath=item=>'/checkout-intents/'+item.id+'/simulate'
        assert.equal((await post(simulatePath(intent),kind==='clinic'?privateActor:managerActor,{success:true})).status,404)
        const results=await Promise.all(contenders.map(({item,key})=>post(simulatePath(item),who,{success:true},undefined,key)))
        assert.deepEqual(results.map(r=>r.status).sort(),[200,409])
        const index=results.findIndex(r=>r.status===200),confirmed=ok(results[index])
        assert.equal(confirmed.state,'succeeded')
        const winner=contenders[index]
        assert.deepEqual(ok(await post(simulatePath(winner.item),who,{success:true},undefined,winner.key)),confirmed)
        // Recovery of a committed simulated payment reports only command state.
        const recover=(clientKey,commandKind,actor=who)=>req('POST','/operations/recovery',{...actor,payload:{clientKey,commandKind}})
        assert.deepEqual(await recover(winner.key,'checkoutSimulate'),{status:200,body:{state:'committed'}})
        assert.deepEqual(await recover(key,'checkoutIntent'),{status:200,body:{state:'committed'}})
        assert.equal((await recover(winner.key,'checkoutSimulate',{...who,context:kind==='clinic'?privateActor.context:managerActor.context})).status,404)
        const sealed=randomUUID()
        assert.deepEqual(await recover(sealed,'checkoutSimulate'),{status:200,body:{state:'sealed'}})
        assert.equal((await post(simulatePath(winner.item),who,{success:true},undefined,sealed)).status,409)
        assert.deepEqual(await recover(sealed,'checkoutSimulate'),{status:200,body:{state:'sealed'}})
        assert.equal(ok(await get(base+'/checkout-receipts',who)).items.length,1)
        const receipt=ok(await get(base+'/checkout-receipts',who)).items[0];assert.equal(receipt.kind,'payment');assert.equal(receipt.signedAmountMinor,intent.amountMinor)
        const current=ok(await get(base+'/checkout',who));assert.equal(current.charge.netReceivedMinor,intent.amountMinor)
        assert.equal(ok(await get(base+'/charge',owner)).balanceMinor,current.charge.balanceMinor)
        assert.equal((await q('SELECT count(*)::int n FROM money_movement WHERE charge_id=$1',[view.charge.id])).rows[0].n,0)
        assert.equal((await post('/checkout-receipts/'+receipt.id+'/refund',who,{amountMinor:'10000',reason:'synthetic'},current.charge.revision)).status,404)
        const refunded=ok(await post('/checkout-receipts/'+receipt.id+'/refund',owner,{amountMinor:'10000',reason:'synthetic refund'},current.charge.revision))
        assert.equal(refunded.signedAmountMinor,'-10000')
        assert.equal(ok(await get(base+'/checkout',who)).charge.netReceivedMinor,(BigInt(intent.amountMinor)-10000n).toString())
        const businessDate=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Tehran',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
        const listPath='/sites/'+site+'/checkout-list?from='+from+'&to='+to,summaryPath='/sites/'+site+'/checkout-summary?from='+businessDate+'&to='+businessDate
        assert(ok(await get(listPath,owner)).items.some(x=>x.id===ap.id))
        const summary=ok(await get(summaryPath,owner));assert.equal(summary.onlineNetMinor,(BigInt(intent.amountMinor)-10000n).toString())
        assert.equal((await get(listPath,who)).status,404)
        assert.equal((await get(summaryPath,kind==='clinic'?privateActor:managerActor)).status,404)
        if(kind==='private_practice'){
          // Independent practice owns its own physical ledger too. Keep online net
          // and overall net stable for the following cross-scope tests.
          await q('UPDATE synthetic_finance_policy SET allow_correction=true WHERE site_id=$1',[site])
          let own=ok(await get(base+'/checkout',owner)).charge
          const p='/charges/'+own.id,method='card_terminal'
          const received=ok(await post(p+'/payments',owner,{amount:{amountMinor:'5000',currencyCode:'IRR'},method,businessDate},own.revision))
          own=ok(await get(base+'/checkout',owner)).charge
          const projected=ok(await get(p+'/receipts',owner)).items.find(x=>x.id===received.id)
          assert.equal(projected.refundAvailableMinor,'5000');assert.equal(projected.chargeRevision,own.revision)
          assert.equal((await get(p+'/receipts',managerActor)).status,404)
          assert.equal((await get(p+'/receipts',who)).status,404)
          const refund={amount:{amountMinor:'5000',currencyCode:'IRR'},method,businessDate,allocations:[{originalMovementId:received.movementId,amountMinor:'5000'}],reason:'Synthetic private refund'}
          const privateRefund=ok(await post(p+'/refunds',owner,refund,own.revision))
          assert.equal(privateRefund.signedAmountMinor,'-5000')
          own=ok(await get(base+'/checkout',owner)).charge
          assert.equal(ok(await get(p+'/receipts',owner)).items.find(x=>x.id===received.id).refundAvailableMinor,'0')
          const correction={deltaMinor:'1000',currencyCode:'IRR',method,businessDate,originalMovementId:received.movementId,reason:'Synthetic private correction'}
          assert.equal(ok(await post(p+'/corrections',owner,correction,own.revision)).signedAmountMinor,'1000')
          own=ok(await get(base+'/checkout',owner)).charge
          assert.equal(ok(await post(p+'/corrections',owner,{...correction,deltaMinor:'-1000'},own.revision)).signedAmountMinor,'-1000')
          assert.equal(ok(await get(base+'/checkout',owner)).charge.netReceivedMinor,(BigInt(intent.amountMinor)-10000n).toString())
        }
        fixtures.push({base,who,grantId,owner,listPath,summaryPath,recordId:rec})
      }
      const financeAccount=await seed('Synthetic checkout finance','fixture-checkout-finance')
      const fm=await ins("INSERT INTO membership(workspace_id,account_id,state) VALUES($1,$2,'active')",[newClinic,financeAccount])
      await q("INSERT INTO membership_scope(workspace_id,membership_id,site_id) VALUES($1,$2,$3)",[newClinic,fm,newSite])
      for(const act of ['workspace.read','finance.charge.read','finance.cash.summary'])await q("INSERT INTO permission_grant(workspace_id,membership_id,site_id,action_id,grantor_account_id) VALUES($1,$2,$3,$4,$5)",[newClinic,fm,newSite,act,clinicOwner])
      const fc=await ins("INSERT INTO actor_context(account_id,role,workspace_id,membership_id,site_id) VALUES($1,'F',$2,$3,$4)",[financeAccount,newClinic,fm,newSite])
      const fActor={token:(await login('fixture-checkout-finance')).accessToken,context:fc}
      assert(ok(await get(fixtures[0].listPath,fActor)).items.length)
      assert.equal(ok(await get(fixtures[0].summaryPath,fActor)).onlineNetMinor,'90000')
      assert.equal((await get(fixtures[1].summaryPath,fActor)).status,404)
      assert.equal((await get(fixtures[0].base+'/checkout',fixtures[1].who)).status,404)
      assert.equal((await get(fixtures[1].base+'/checkout-receipts',fixtures[0].who)).status,404)
      await t.test('B08-01 bounded mixed-context HTTP burst: 24 requests, no cross-workspace reads',async t=>{
        const origin='http://127.0.0.1:'+handle.app.getHttpServer().address().port
        const requests=Array.from({length:24},(_,i)=>{
          const target=fixtures[i%2], allowed=i%4<2
          return {target,actor:allowed?target.who:fixtures[1-i%2].who,expected:allowed?200:404}
        })
        const results=await Promise.all(requests.map(async ({target,actor,expected})=>{
          const start=performance.now()
          const response=await fetch(origin+'/v1'+target.base+'/checkout',{headers:{authorization:'Bearer '+actor.token,'x-context-id':actor.context},signal:AbortSignal.timeout(10000)})
          const body=await response.json()
          assert.equal(response.status,expected)
          if(expected===200){
            assert(validateResponse('checkoutGet',body))
            assert.equal(body.ownerKind,target===fixtures[0]?'clinic':'private_practice')
          }else assert(validate(schemas.Error,body))
          return performance.now()-start
        }))
        const sorted=results.sort((a,b)=>a-b)
        t.diagnostic('24 loopback HTTP reads, 12 allowed/12 denied; p95 '+sorted[Math.ceil(sorted.length*.95)-1].toFixed(1)+' ms; max '+sorted.at(-1).toFixed(1)+' ms (not an SLA)')
      })
      await t.test('B08-03 repeated mixed-context loopback load: 240 reads with stable checkout state',async t=>{
        const origin='http://127.0.0.1:'+handle.app.getHttpServer().address().port
        const baseline=await Promise.all(fixtures.map(async f=>({checkout:ok(await get(f.base+'/checkout',f.who)),receipts:ok(await get(f.base+'/checkout-receipts',f.who))})))
        handle.telemetry.drain()
        const latencies=[],started=performance.now()
        for(let round=0;round<10;round++){
          await Promise.all(Array.from({length:24},async(_,i)=>{
            const index=i%2,target=fixtures[index],allowed=i%4<2,actor=allowed?target.who:fixtures[1-index].who
            const start=performance.now()
            const response=await fetch(origin+'/v1'+target.base+'/checkout',{headers:{authorization:'Bearer '+actor.token,'x-context-id':actor.context},signal:AbortSignal.timeout(10000)})
            const body=await response.json()
            assert.equal(response.status,allowed?200:404)
            if(allowed){assert(validateResponse('checkoutGet',body));assert.deepEqual(body,baseline[index].checkout)}
            else assert(validate(schemas.Error,body))
            latencies.push(performance.now()-start)
          }))
        }
        const elapsed=performance.now()-started
        const report=handle.telemetry.drain(),domain=report.groups.domain
        assert.equal(domain.completed,240);assert.equal(domain.success,120);assert.equal(domain.clientError,120);assert.equal(domain.serverError,0);assert.equal(domain.aborted,0)
        assert.equal(report.shed,0);assert.equal(report.activeHandlers,0);assert(report.peakHandlers<=report.maxHandlers)
        assert.deepEqual(await Promise.all(fixtures.map(async f=>({checkout:ok(await get(f.base+'/checkout',f.who)),receipts:ok(await get(f.base+'/checkout-receipts',f.who))}))),baseline)
        latencies.sort((a,b)=>a-b)
        t.diagnostic('240 reads; 120 allowed/120 denied; '+(240000/elapsed).toFixed(1)+' requests/s; p50 '+latencies[119].toFixed(1)+' ms; p95 '+latencies[227].toFixed(1)+' ms; max '+latencies.at(-1).toFixed(1)+' ms; peak handlers '+report.peakHandlers+'; zero server errors or shedding (local, not SLA)')
      })
      await t.test('B08-06b seven-role isolation, branch escape, replay and bounded mixed soak',async t=>{
        // This fixture is deliberately not shared with the other clinical grants.
        const gGrant=await ins("INSERT INTO patient_access_grant(account_id,subject_id,kind,evidence_ref) VALUES($1,$2,'caregiver','synthetic security gate')",[careGId,subject])
        for(const action of ['patient.identity.read','schedule.agenda.read'])await q("INSERT INTO patient_grant_scope(workspace_id,grant_id,subject_id,record_id,action_id) VALUES($1,$2,$3,$4,$5)",[newClinic,gGrant,subject,fixtures[0].recordId,action])
        const gContext=await ins("INSERT INTO actor_context(account_id,role,workspace_id,record_id,patient_grant_id) VALUES($1,'G',$2,$3,$4)",[careGId,newClinic,fixtures[0].recordId,gGrant])
        const gActor={token:careGToken,context:gContext}
        const operatorActor={token:operatorToken,context:operatorContext}
        const realClinic='/workspaces/'+newClinic,realPractice='/workspaces/'+practice.id
        const clinicRec='/records/'+fixtures[0].recordId,privateRec='/records/'+fixtures[1].recordId
        const patient=fixtures[0].who,privatePatient=fixtures[1].who
        const branch=await ins("INSERT INTO site(workspace_id,name,timezone,location_type,state) VALUES($1,'Synthetic security branch','Asia/Tehran','physical','active')",[newClinic])
        const person2=await ins("INSERT INTO person(display_name,identity_state) VALUES('Synthetic branch-only person','provisional')")
        const subject2=await ins("INSERT INTO patient_subject(person_id,identity_state) VALUES($1,'provisional')",[person2])
        const branchRecord=await ins("INSERT INTO patient_record(workspace_id,subject_id,display_name,search_key,created_by,state) VALUES($1,$2,'Synthetic branch-only record','synthetic branch-only record',$3,'active')",[newClinic,subject2,clinicOwner])
        await q("INSERT INTO patient_site_access(workspace_id,record_id,site_id,reason) VALUES($1,$2,$3,'registration')",[newClinic,branchRecord,branch])
        const missing='/records/'+randomUUID()
        // Exact chosen positive and negative fixtures. No expectation is derived from
        // the response being tested. Include a same-account cross-context P, and R
        // within the same clinic but outside the authorized branch.
        const checks=[
          ['P own clinic checkout',patient,fixtures[0].base+'/checkout',200],
          ['P other context private checkout',patient,fixtures[1].base+'/checkout',404],
          ['P own private checkout',privatePatient,fixtures[1].base+'/checkout',200],
          ['P other context clinic record',privatePatient,clinicRec,404],
          ['G own record',gActor,clinicRec,200],
          ['G other record',gActor,privateRec,404],
          ['G patient-only checkout',gActor,fixtures[0].base+'/checkout',404],
          ['T private own record',privateActor,privateRec,200],
          ['T private clinic record',privateActor,clinicRec,404],
          ['T clinic own workspace',{token:applicantToken,context:teamContext},realClinic,200],
          ['T clinic private clinic owner record',{token:applicantToken,context:teamContext},privateRec,404],
          ['R own workspace',financeReception,realClinic,200],
          ['R own record',financeReception,clinicRec,200],
          ['R other branch record',financeReception,'/records/'+branchRecord,404],
          ['R private record',financeReception,privateRec,404],
          ['M own branch record',managerActor,'/records/'+branchRecord,200],
          ['M clinic private record',managerActor,privateRec,404],
          ['M clinic private finance',managerActor,fixtures[1].summaryPath,404],
          ['F clinic finance',fActor,fixtures[0].summaryPath,200],
          ['F private finance',fActor,fixtures[1].summaryPath,404],
          ['F clinic clinical record',fActor,clinicRec,404],
          ['O onboarding queue',operatorActor,'/onboarding/requests',200],
          ['O clinic record',operatorActor,clinicRec,404],
          ['O private finance',operatorActor,fixtures[1].summaryPath,404],
          ['forged account context',{token:patient.token,context:managerActor.context},realClinic,404],
          ['unknown record',financeReception,missing,404],
        ]
        const origin='http://127.0.0.1:'+handle.app.getHttpServer().address().port
        const single=async(method,path,actor,{body,key,revision}={})=>{
          const headers={authorization:'Bearer '+actor.token,...(actor.context?{'x-context-id':actor.context}:{}),...(body?{'content-type':'application/json'}:{}),...(key?{'idempotency-key':key}:{}),...(revision?{'if-match':'"'+revision+'"'}:{})}
          const start=performance.now()
          const response=await fetch(origin+'/v1'+path,{method,headers,...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(10000)})
          const data=await response.json()
          assert.equal(response.headers.get('cache-control'),'no-store')
          verifyWire(method,path,response.status,data,body)
          if(response.status===404){assert.equal(data.code,'not_found');assert.equal(data.message,'Not found');assert.deepEqual(Object.keys(data).sort(),['code','correlationId','message'])}
          return {status:response.status,body:data,ms:performance.now()-start}
        }
        const baseline=await Promise.all(checks.map(async ([label,actor,path,expected])=>{
          const r=await single('GET',path,actor);assert.equal(r.status,expected,label);return expected===200?r.body:null
        }))
        const ownAccount={token:patient.token},accountBefore=ok(await get('/me',ownAccount))
        const key=randomUUID(),patch={displayName:'Synthetic security replay'}
        const save=()=>single('PATCH','/me',ownAccount,{body:patch,key,revision:accountBefore.revision})
        const [saved,replayed]=await Promise.all([save(),save()])
        assert.equal(saved.status,200);assert.equal(replayed.status,200);assert.deepEqual(saved.body,replayed.body)
        assert.equal(saved.body.displayName,patch.displayName)
        const stale=()=>single('PATCH','/me',ownAccount,{body:{displayName:'Synthetic stale denied'},key:randomUUID(),revision:accountBefore.revision})
        const foreign=()=>single('PATCH',realPractice,managerActor,{body:{name:'Synthetic forbidden cross-workspace rename'},key:randomUUID(),revision:okPrivate.revision})
        const okPrivate=ok(await get(realPractice,privateActor))
        const rounds=Number(process.env.ARAMA_B08_SOAK_ROUNDS??12)
        assert(Number.isInteger(rounds)&&rounds>=1&&rounds<=120,'Soak rounds must be 1–120')
        // Optional bounded pacing is only for the synthetic local fixture, not production load.
        const paceMs=Number(process.env.ARAMA_B08_SOAK_PACE_MS??0)
        assert(Number.isInteger(paceMs)&&paceMs>=0&&paceMs<=5000,'Soak pace must be 0–5000 ms')
        handle.telemetry.drain()
        const times=[],start=performance.now(),rssStart=process.memoryUsage().rss
        let rssPeak=rssStart,activeElapsed=0
        for(let round=0;round<rounds;round++){
          const roundStart=performance.now()
          // Rotate request order to avoid always associating a connection with the same role.
          await Promise.all(checks.map((_,j)=>async()=>{
            const i=(j+round)%checks.length,[label,actor,path,expected]=checks[i]
            const r=await single('GET',path,actor)
            assert.equal(r.status,expected,label)
            if(expected===200)assert.deepEqual(r.body,baseline[i],label)
            times.push(r.ms)
          }).map(run=>run()).concat([
            save().then(r=>{assert.equal(r.status,200);assert.deepEqual(r.body,saved.body);times.push(r.ms)}),
            stale().then(r=>{assert.equal(r.status,412);times.push(r.ms)}),
            foreign().then(r=>{assert.equal(r.status,404);times.push(r.ms)}),
          ]))
          activeElapsed+=performance.now()-roundStart
          rssPeak=Math.max(rssPeak,process.memoryUsage().rss)
          if(paceMs&&round+1<rounds)await new Promise(resolve=>setTimeout(resolve,paceMs))
        }
        const elapsed=performance.now()-start,report=handle.telemetry.drain(),rssEnd=process.memoryUsage().rss
        assert.equal(report.shed,0);assert.equal(report.activeHandlers,0)
        assert(Object.values(report.groups).every(g=>g.serverError===0&&g.aborted===0))
        assert.deepEqual(ok(await get('/me',ownAccount)),saved.body)
        assert.deepEqual(ok(await get(realPractice,privateActor)),okPrivate)
        assert.deepEqual((await req('POST','/me/operations/recovery',{...ownAccount,payload:{commandKind:'updateMe',clientKey:key}})).body,{state:'committed'})
        assert.equal((await q("SELECT count(*)::int n FROM operation_record WHERE account_id=$1 AND client_key=$2 AND state='committed'",[account,key])).rows[0].n,1)
        // Immediate revoke defeats cached context/previously successful GET, not P's own access.
        await q('UPDATE patient_access_grant SET revoked_at=now() WHERE id=$1',[gGrant])
        assert.equal((await single('GET',clinicRec,gActor)).status,404)
        assert.equal((await single('GET',fixtures[0].base+'/checkout',patient)).status,200)
        times.sort((a,b)=>a-b)
        t.diagnostic('26 explicit read scenarios across P/G/T/R/M/F/O; '+rounds+' rounds, '+times.length+' requests; '+(elapsed/1000).toFixed(1)+'s wall, '+paceMs+'ms inter-round pace; '+(times.length*1000/elapsed).toFixed(1)+' req/s wall, '+(times.length*1000/activeElapsed).toFixed(1)+' req/s active; p95 '+times[Math.ceil(times.length*.95)-1].toFixed(1)+' ms; max '+times.at(-1).toFixed(1)+' ms; zero server errors/aborts/shed; process RSS start/end/peak '+[rssStart,rssEnd,rssPeak].map(n=>(n/1048576).toFixed(1)).join('/')+' MiB (sampled, no leak conclusion); synthetic local, not SLA or long soak')
      })
      await assert.rejects(()=>identity.query("SELECT arama.b613_recover_scoped(NULL,NULL,'{}')"),e=>e.code==='42501')
      await assert.rejects(()=>tenant.query("SELECT arama.b613_recover_self(NULL,'{}')"),e=>e.code==='42501')
      await assert.rejects(()=>tenant.query("SELECT arama.b613_recover_core(NULL,NULL,NULL,NULL,NULL)"),e=>e.code==='42501')
      await q('UPDATE patient_access_grant SET revoked_at=now() WHERE id=$1',[fixtures[0].grantId])
      assert.equal((await get(fixtures[0].base+'/checkout',fixtures[0].who)).status,404)
      assert.equal((await req('POST','/operations/recovery',{...fixtures[0].who,payload:{clientKey:randomUUID(),commandKind:'checkoutSimulate'}})).status,404)
      for(const client of [identity,tenant])for(const table of ['synthetic_checkout_receipt','synthetic_checkout_intent','synthetic_checkout_terms'])await assert.rejects(()=>client.query('SELECT * FROM arama.'+table),e=>e.code==='42501')
      await q('UPDATE synthetic_finance_policy SET enabled=false WHERE site_id=$1',[newSite])
    })
    await t.test('B06-06b OPS: concurrent claim, fencing, retry/dead, automatic deadline expiry and narrow worker role',async()=>{
      const actor={token:clinicOwnerToken,context:ownerContext}
      const w1=randomUUID(),w2=randomUUID()
      assert.equal((await worker.query("SELECT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls AND NOT rolcreaterole AS safe FROM pg_roles WHERE rolname=current_user")).rows[0].safe,true)
      for(const table of ['outbox_job','domain_event','booking_request','notification','money_movement','operation_record','clinical_note'])await assert.rejects(()=>worker.query('SELECT * FROM arama.'+table),e=>e.code==='42501')
      await assert.rejects(()=>worker.query('SET ROLE arama_iam_owner'),e=>e.code==='42501')
      await assert.rejects(()=>worker.query("SELECT arama.b610_dispatch('opsSync',NULL,NULL,'{}',NULL)"),e=>e.code==='42501')
      await assert.rejects(()=>tenant.query("SELECT arama.b610_worker_claim($1,1)",[w1]),e=>e.code==='42501')
      await assert.rejects(()=>identity.query("SELECT arama.b610_worker_expire(1)"),e=>e.code==='42501')
      await assert.rejects(()=>tenant.query("SELECT arama.b609_dispatch('finCashList',NULL,NULL,'{}',NULL)"),e=>e.code==='42501')
      await assert.rejects(()=>ops.claim(w1,21),e=>e.code==='22023')
      const op2=createOpsRepository(loadConfig({ARAMA_ENV:'test',ARAMA_WORKER_URL:workerUrl,ARAMA_DB_TIMEOUT_MS:'10000'}))
      try{
        // Two actual simultaneous connections; only opaque lease references are returned.
        const [a,b]=await Promise.all([ops.claim(w1,3),op2.claim(w2,3)])
        assert(a.length&&b.length);assert.equal(new Set([...a,...b].map(x=>x.id)).size,a.length+b.length)
        assert.deepEqual(Object.keys(a[0]).sort(),['id','leaseToken'])
        const lost=a[0]
        assert.equal(await op2.execute(w2,lost),'stale')
        // Simulated crash: admin-only clock fixture expires one lease; another worker reclaims with fresh token.
        await q("UPDATE outbox_job SET lease_until=now()-interval '1 second',available_at=now()-interval '30 days' WHERE id=$1",[lost.id])
        const replacement=(await op2.claim(w2,1))[0]
        assert.equal(replacement.id,lost.id);assert.notEqual(replacement.leaseToken,lost.leaseToken)
        assert.equal(await ops.execute(w1,lost),'stale')
        assert.equal(await op2.execute(w2,replacement),'done')
        assert.equal(await op2.execute(w2,replacement),'stale')
        for(const lease of a.slice(1))assert.equal(await ops.execute(w1,lease),'done')
        for(const lease of b)assert.equal(await op2.execute(w2,lease),'done')
        await drain()
        assert.equal((await q("SELECT count(*)::int n FROM outbox_job WHERE consumer='finance-sync-v1' AND state<>'done'")).rows[0].n,0)
        // Exhaustion recovery after fifth lost lease and unknown event safely dead-lettered.
        const event=await ins("INSERT INTO domain_event(workspace_id,system_actor,event_type,resource_id,resource_revision,correlation_id) VALUES($1,'synthetic-fixture','test.unsupported',$2,1,$3)",[newClinic,randomUUID(),randomUUID()])
        const unknown=await ins("INSERT INTO outbox_job(event_id,consumer,dedupe_key,state,available_at) VALUES($1,'notification-v1',$2,'ready',now()-interval '1 day')",[event,event+':unknown'])
        const unknownLease=(await ops.claim(w1,1))[0];assert.equal(unknownLease.id,unknown)
        assert.equal(await ops.execute(w1,unknownLease),'dead')
        assert.equal((await q('SELECT safe_error_code FROM outbox_job WHERE id=$1',[unknown])).rows[0].safe_error_code,'unsupported_source')
        const exhausted=await ins("INSERT INTO outbox_job(event_id,consumer,dedupe_key,state,available_at,lease_owner,lease_until,lease_token,attempts) VALUES($1,'notification-v1',$2,'leased',now()-interval '1 day',$3,now()-interval '1 second',$4,5)",[event,event+':exhausted',w1,randomUUID()])
        await ops.claim(w1,1)
        assert.equal((await q('SELECT state FROM outbox_job WHERE id=$1',[exhausted])).rows[0].state,'dead')
        // Retry after an expired lease on a previously committed financial source.
        const movementEvent=(await q("SELECT id FROM domain_event WHERE event_type='finance.movement.recorded' LIMIT 1")).rows[0]
        const retryJob=await ins("INSERT INTO outbox_job(event_id,consumer,dedupe_key,state,available_at) VALUES($1,'finance-sync-v1',$2,'ready',now()-interval '1 day')",[movementEvent.id,movementEvent.id+':retry-fixture'])
        // Existing financial events are immutable; simulate loss before execution by expiring the lease.
        const lease=(await ops.claim(w1,1))[0];assert.equal(lease.id,retryJob)
        await q("UPDATE outbox_job SET lease_until=now()-interval '1 second' WHERE id=$1",[retryJob])
        assert.equal(await ops.execute(w1,lease),'stale')
        const again=(await op2.claim(w2,1))[0];assert.equal(again.id,retryJob)
        assert.equal(await op2.execute(w2,again),'done')
        assert.equal((await q('SELECT attempts FROM outbox_job WHERE id=$1',[retryJob])).rows[0].attempts,2)
        // Expiry is only deadline-based; explicitly system-attributed, atomic with decision, not human impersonation.
        const svc=(await q("SELECT service_id FROM site_service WHERE site_id=$1 LIMIT 1",[newSite])).rows[0].service_id
        const anyRequest=(await q("SELECT initiator_id,initiator_context_id FROM booking_request WHERE workspace_id=$1 AND initiator_context_id IS NOT NULL LIMIT 1",[newClinic])).rows[0]
        const createReq=async(when,serviceId)=>ins("INSERT INTO booking_request(workspace_id,site_id,record_id,service_id,initiator_id,initiator_context_id,kind,state,desired_windows,expires_at,reason) VALUES($1,$2,$3,$4,$5,$6,'new','pending','[]',now()+$7::interval,'patient_request')",[newClinic,newSite,newRecord.id,serviceId,anyRequest.initiator_id,anyRequest.initiator_context_id,when])
        const due=await createReq('-1 second',svc)
        const service2=(await q("SELECT service_id FROM site_service WHERE site_id=$1 AND service_id<>$2 LIMIT 1",[newSite,svc])).rows[0].service_id
        const future=await createReq('1 day',service2)
        await Promise.all([ops.expire(20),op2.expire(20)])
        assert.equal((await q('SELECT state FROM booking_request WHERE id=$1',[due])).rows[0].state,'expired')
        assert.equal((await q('SELECT state FROM booking_request WHERE id=$1',[future])).rows[0].state,'pending')
        const decision=(await q('SELECT system_actor,actor_account_id,actor_context_id,decision FROM booking_decision WHERE request_id=$1',[due])).rows
        assert.deepEqual(decision,[{system_actor:'synthetic-expiry-worker',actor_account_id:null,actor_context_id:null,decision:'expired'}])
        assert.equal((await q("SELECT count(*)::int n FROM audit_event WHERE resource_id=$1 AND system_actor='synthetic-expiry-worker'",[due])).rows[0].n,1)
        assert.equal((await q("SELECT count(*)::int n FROM domain_event WHERE resource_id=$1 AND event_type='booking_request.changed'",[due])).rows[0].n,1)
        assert.equal(await runOpsCycle(ops,w1,new AbortController().signal),'processed')
        assert.equal((await req('GET','/operations/health',actor)).status,404)
        const health=await req('GET','/operations/health',{token:operatorToken,context:operatorContext});assert.equal(health.status,200);assert.deepEqual(health.body,{state:'degraded'})
      }finally{await op2.close()}
    })
    await t.test('B08-06a2 reviewed reversible archive: scoped impact, stale review, preservation, new work blocked, recovery',async()=>{
      const privateActor={token:therapist.accessToken,context:privateContext},managerActor={token:clinicOwnerToken,context:ownerContext}
      const get=(id,actor)=>req('GET','/records/'+id+'/lifecycle',actor)
      const change=(id,actor,impact,key=randomUUID(),extra={})=>req('POST','/records/'+id+'/lifecycle',{...actor,key,revision:impact.revision,payload:{targetState:impact.targetState,reviewToken:impact.reviewToken,acknowledged:true,reason:'administrative',...extra}})
      const ok=x=>{assert.equal(x.status,200,JSON.stringify(x.body));return x.body}
      assert.equal((await get(record.id,managerActor)).status,404)
      assert.equal((await get(newRecord.id,privateActor)).status,404)
      let clinicImpact=ok(await get(newRecord.id,managerActor))
      assert.equal(clinicImpact.state,'active');assert(clinicImpact.openAppointments+clinicImpact.pendingRequests+clinicImpact.openPlans+clinicImpact.unsettledCharges>0)
      // The clinic owner can archive with existing obligations as well; neither rows nor their revisions change.
      const clinicCommitments=async()=>({appointments:(await q('SELECT id,state,revision FROM appointment WHERE record_id=$1 ORDER BY id',[newRecord.id])).rows,
        requests:(await q('SELECT id,state,revision FROM booking_request WHERE record_id=$1 ORDER BY id',[newRecord.id])).rows,
        charges:(await q('SELECT v.id,v.state,v.revision FROM visit_charge v JOIN appointment a ON a.id=v.appointment_id WHERE a.record_id=$1 ORDER BY v.id',[newRecord.id])).rows})
      const subject=(await q('SELECT subject_id FROM patient_record WHERE id=$1',[newRecord.id])).rows[0].subject_id
      const archivedActors=[]
      for(const [account,kind,role,token,actions] of [[careSelfId,'self','P',careSelfToken,['patient.identity.read','schedule.agenda.read','booking_request.read','booking_request.withdraw','plan.published.read']],[careGId,'caregiver','G',careGToken,['patient.identity.read']]]){
        const grant=await ins("INSERT INTO patient_access_grant(account_id,subject_id,kind,evidence_ref) VALUES($1,$2,$3,'synthetic archive read test')",[account,subject,kind])
        for(const action of actions)await q('INSERT INTO patient_grant_scope(workspace_id,grant_id,subject_id,record_id,action_id) VALUES($1,$2,$3,$4,$5)',[newClinic,grant,subject,newRecord.id,action])
        const context=await ins('INSERT INTO actor_context(account_id,role,workspace_id,record_id,patient_grant_id) VALUES($1,$2,$3,$4,$5)',[account,role,newClinic,newRecord.id,grant])
        archivedActors.push({actor:{token,context},role,grant})
      }
      const pActor=archivedActors[0].actor,gActor=archivedActors[1].actor
      // Only exact prior requests may be resolved after archive. Two unused service fixtures
      // avoid conflicting with earlier schedule tests; history is intentionally >20.
      const unused=[]
      for(const suffix of ['A','B'])unused.push(ok(await req('POST','/sites/'+newSite+'/services',{...managerActor,key:randomUUID(),payload:{name:'Synthetic archive service '+suffix,category:'OT',modality:'in_person',durationsMinutes:[45]}})).id)
      const makeReq=(actor,account,service,state='pending')=>ins("INSERT INTO booking_request(workspace_id,site_id,record_id,service_id,initiator_id,initiator_context_id,kind,state,desired_windows,expires_at,reason) VALUES($1,$2,$3,$4,$5,$6,'new',$7,'[]',now()+interval '1 day','patient_request')",[newClinic,newSite,newRecord.id,service,account,actor.context,state])
      const ownRequest=await makeReq(pActor,careSelfId,unused[0]),otherRequest=await makeReq(gActor,careGId,unused[1])
      for(let j=0;j<21;j++)await makeReq(pActor,careSelfId,unused[0],'withdrawn')
      clinicImpact=ok(await get(newRecord.id,managerActor))
      const clinicBefore=await clinicCommitments()
      assert.equal(ok(await change(newRecord.id,managerActor,clinicImpact)).state,'archived')
      const archivePath='/records/'+newRecord.id+'/archived-history'
      for(const {actor,role} of archivedActors){
        const context=ok(await req('GET','/me/contexts',{token:actor.token})).items.find(x=>x.id===actor.context)
        assert.equal(context?.recordState,'archived')
        const history=ok(await req('GET',archivePath,actor))
        assert.equal(history.readOnly,true);assert.equal(history.record.state,'archived')
        if(role==='P'){assert(history.appointments.total>0);assert(history.requests);assert(history.plans);assert(Number.isInteger(history.unsettledCharges))}
        else assert.deepEqual(Object.keys(history).sort(),['readOnly','record'])
        assert.equal((await req('GET','/records/'+record.id+'/archived-history',actor)).status,404)
      }
      assert.equal((await req('GET',archivePath,managerActor)).status,404)
      assert.deepEqual(await clinicCommitments(),clinicBefore)
      const priorAppointment=clinicBefore.appointments[0];assert(priorAppointment)
      assert.equal((await req('POST','/appointments/'+priorAppointment.id+'/reschedule',{...managerActor,key:randomUUID(),revision:String(priorAppointment.revision),payload:{scope:'one',slot:{localDate:'2027-01-03',localTime:'10:00',timezone:'Asia/Tehran',startsAt:'2027-01-03T06:30:00Z',durationMinutes:45}}})).status,404)
      const first=ok(await req('GET',archivePath,pActor)).requests
      assert.equal(first.total,22);assert.equal(first.items.length,20);assert(first.nextCursor)
      const secondPage=ok(await req('GET',archivePath+'?section=requests&cursor='+first.nextCursor,pActor)).requests
      assert.equal(secondPage.total,22);assert.equal(secondPage.items.length,2)
      const ids=[...first.items,...secondPage.items].map(x=>x.id);assert.equal(new Set(ids).size,22);assert(ids.includes(ownRequest));assert(!ids.includes(otherRequest))
      assert.equal((await req('GET',archivePath+'?section=requests&cursor='+otherRequest,pActor)).status,404)
      assert.equal((await req('GET',archivePath+'?section=requests&cursor='+first.nextCursor,gActor)).status,404)
      assert.equal((await req('GET','/booking-requests/'+otherRequest,pActor)).status,404)
      assert.equal((await req('POST','/booking-requests/'+otherRequest+'/withdraw',{...pActor,key:randomUUID(),revision:'1',payload:{}})).status,404)
      assert.equal((await req('POST','/booking-requests/'+otherRequest+'/withdraw',{...gActor,key:randomUUID(),revision:'1',payload:{}})).status,404)
      assert.equal(ok(await req('GET','/booking-requests/'+ownRequest,pActor)).recordState,'archived')
      assert.equal((await req('POST','/booking-requests/'+ownRequest+'/decide',{...managerActor,key:randomUUID(),revision:'1',payload:{decision:'approve'}})).status,409)
      assert.equal((await req('POST','/booking-requests/'+ownRequest+'/withdraw',{...pActor,key:randomUUID(),revision:'2',payload:{}})).status,412)
      const withdrawKey=randomUUID()
      const withdrawBody={...pActor,key:withdrawKey,revision:'1',payload:{}}
      assert.equal(ok(await req('POST','/booking-requests/'+ownRequest+'/withdraw',withdrawBody)).state,'withdrawn')
      assert.equal(ok(await req('POST','/booking-requests/'+ownRequest+'/withdraw',withdrawBody)).state,'withdrawn')
      assert.equal(ok(await req('POST','/operations/recovery',{...pActor,payload:{commandKind:'schRequestWithdraw',clientKey:withdrawKey}})).state,'committed')
      assert.equal(ok(await req('POST','/booking-requests/'+otherRequest+'/decide',{...managerActor,key:randomUUID(),revision:'1',payload:{decision:'reject',reason:'other'}})).state,'rejected')
      const afterResolve=await clinicCommitments()
      assert.deepEqual(afterResolve.appointments,clinicBefore.appointments);assert.deepEqual(afterResolve.charges,clinicBefore.charges)
      assert.equal(ok(await change(newRecord.id,managerActor,ok(await get(newRecord.id,managerActor)))).state,'active')
      for(const {actor,grant} of archivedActors){
        assert.equal((await req('GET',archivePath,actor)).status,404)
        assert.equal(ok(await req('GET','/me/contexts',{token:actor.token})).items.find(x=>x.id===actor.context)?.recordState,undefined)
        await q('UPDATE patient_access_grant SET revoked_at=now() WHERE id=$1',[grant])
        assert(!ok(await req('GET','/me/contexts',{token:actor.token})).items.some(x=>x.id===actor.context))
      }
      assert.deepEqual(await clinicCommitments(),afterResolve)
      // Earlier fixture linked clinicRecord to a second branch; a branch-only context cannot preview a whole-record mutation.
      const branchActor={token:managerToken.accessToken,context:manager.context}
      assert.equal((await get(clinicRecord.id,branchActor)).status,404)
      // No identifying information or clinical/financial detail in impact.
      assert.deepEqual(Object.keys(clinicImpact).sort(),['id','openAppointments','openPlans','pendingRequests','reviewToken','revision','state','targetState','unsettledCharges'].sort())
      const impact=ok(await get(record.id,privateActor))
      assert.equal(impact.targetState,'archived');assert(impact.openPlans>0)
      assert.equal((await change(record.id,privateActor,impact,randomUUID(),{acknowledged:false})).status,409)
      assert.equal((await change(record.id,privateActor,impact,randomUUID(),{reviewToken:'0'.repeat(64)})).status,409)
      const snapshot=async()=>({appointments:(await q('SELECT id,state,revision FROM appointment WHERE record_id=$1 ORDER BY id',[record.id])).rows,
        plans:(await q('SELECT p.id,p.state,p.revision FROM treatment_plan p JOIN care_case cc ON cc.id=p.case_id WHERE cc.record_id=$1 ORDER BY p.id',[record.id])).rows,
        cases:(await q('SELECT id,state,revision FROM care_case WHERE record_id=$1 ORDER BY id',[record.id])).rows})
      const before=await snapshot(),key=randomUUID()
      const archive=ok(await change(record.id,privateActor,impact,key));assert.equal(archive.state,'archived')
      assert.deepEqual(ok(await change(record.id,privateActor,impact,key)),archive)
      assert.deepEqual(await snapshot(),before)
      assert.equal(ok(await req('GET','/records/'+record.id,privateActor)).state,'archived')
      assert(ok(await req('GET','/sites/'+privateSite+'/records?archived=true',privateActor)).items.some(x=>x.id===record.id))
      assert(!ok(await req('GET','/sites/'+privateSite+'/records',privateActor)).items.some(x=>x.id===record.id))
      assert.equal((await req('POST','/records/'+record.id+'/cases',{...privateActor,key:randomUUID(),payload:{category:'Synthetic blocked'}})).status,404)
      assert(ok(await req('GET','/records/'+record.id+'/cases',privateActor)).items.some(x=>x.id===clinicalCase.id))
      const plan=before.plans.find(x=>x.state==='active');assert(plan)
      assert.equal((await req('GET','/plans/'+plan.id+'/published',privateActor)).status,200)
      const version=(await q("SELECT id FROM exercise_version WHERE approval_state IN ('private','approved') LIMIT 1")).rows[0].id
      const today=new Date().toISOString().slice(0,10),planData={title:'Synthetic blocked',effectiveFrom:today,effectiveTo:today,timezone:'Asia/Tehran',items:[{exerciseVersionId:version,weekdays:[1],dose:{repetitions:1}}]}
      assert.equal((await req('POST','/cases/'+clinicalCase.id+'/plans',{...privateActor,key:randomUUID(),payload:planData})).status,404)
      const svc=(await q("SELECT so.id,pa.practitioner_id FROM service_offering so JOIN service_provider_assignment pa ON pa.service_id=so.id WHERE so.workspace_id=$1 AND so.active AND pa.revoked_at IS NULL LIMIT 1",[(await q('SELECT workspace_id FROM actor_context WHERE id=$1',[privateContext])).rows[0].workspace_id])).rows[0]
      assert(svc,'expected active private service fixture');assert.equal((await req('POST','/appointments',{...privateActor,key:randomUUID(),payload:{siteId:privateSite,recordId:record.id,practitionerId:svc.practitioner_id,serviceId:svc.id,slot:{localDate:today,localTime:'09:00',timezone:'Asia/Tehran',startsAt:today+'T05:30:00Z',durationMinutes:45}}})).status,404)
      assert.deepEqual(ok(await req('POST','/operations/recovery',{...privateActor,payload:{clientKey:key,commandKind:'recordLifecycleChange'}})),{state:'committed'})
      assert.deepEqual(ok(await req('POST','/operations/recovery',{...managerActor,payload:{clientKey:key,commandKind:'recordLifecycleChange'}})),{state:'sealed'}) // only its own key
      const restore=ok(await get(record.id,privateActor));assert.equal(restore.targetState,'active')
      assert.equal((await change(record.id,privateActor,impact)).status,412)
      assert.equal(ok(await change(record.id,privateActor,restore)).state,'active')
      assert.deepEqual(await snapshot(),before)
      // A record-wide action cannot be delegated by a branch-only scope or leak private data.
      assert.equal((await get(record.id,{token:therapist.accessToken,context:clinician.context})).status,404)
      assert.equal((await q("SELECT count(*)::int n FROM audit_event WHERE resource_id=$1 AND verb IN ('patient.record.archive','patient.record.restore')",[record.id])).rows[0].n,2)
      const fresh=ok(await req('POST','/sites/'+privateSite+'/records',{...privateActor,key:randomUUID(),payload:{displayName:'Synthetic lifecycle stale'}}))
      const stale=ok(await get(fresh.id,privateActor))
      ok(await req('PATCH','/records/'+fresh.id,{...privateActor,key:randomUUID(),revision:fresh.revision,payload:{displayName:'Synthetic reviewed stale'}}))
      assert.equal((await change(fresh.id,privateActor,stale)).status,412)
    })
    await t.test('encrypted record contacts: retry, record binding, rotation, projections and fail-closed tamper',async()=>{
      const actor={token:therapist.accessToken,context:privateContext},path='/sites/'+privateSite+'/records'
      const payload={displayName:'Synthetic contact record',contact:'fixture-contact-one'},key=randomUUID()
      const created=await req('POST',path,{...actor,key,payload})
      assert.equal(created.status,200,JSON.stringify(created.body));assert.equal(created.body.contact,payload.contact)
      assert(!('contactEnvelope' in created.body))
      const id=created.body.id,detail='/records/'+id
      const getEnvelope=async()=>(await q('SELECT contact_ciphertext FROM patient_record WHERE id=$1',[id])).rows[0].contact_ciphertext
      const stored=await getEnvelope()
      assert.equal(stored.subarray(0,5).toString('hex'),'4152435401')
      assert(!stored.includes(Buffer.from(payload.contact)))
      assert.deepEqual((await req('POST',path,{...actor,key,payload})).body,created.body)
      assert.deepEqual(await getEnvelope(),stored)
      assert.equal((await req('POST',path,{...actor,key,payload:{...payload,contact:'fixture-other-value'}})).status,409)
      assert.equal((await req('POST',path,{...actor,key:randomUUID(),payload:{...payload,contact:'+0000000000'}})).status,422)
      assert.equal((await req('GET',detail,actor)).body.contact,payload.contact)
      assert.equal((await req('GET',detail,{token:therapist.accessToken,context:clinician.context})).status,404)
      const directory=(await req('GET',path,actor)).body.items.find(r=>r.id===id)
      assert(directory);assert(!('contact' in directory));assert(!('contactEnvelope' in directory))
      const subject=(await q('SELECT subject_id FROM patient_record WHERE id=$1',[id])).rows[0].subject_id
      const gr=await ins("INSERT INTO patient_access_grant(account_id,subject_id,kind,evidence_ref) VALUES($1,$2,'caregiver','synthetic contact projection')",[caregiverAccount,subject])
      await ins("INSERT INTO patient_grant_scope(workspace_id,grant_id,subject_id,record_id,action_id) VALUES($1,$2,$3,$4,'patient.identity.read')",[practice.id,gr,subject,id])
      const gctx=await ins("INSERT INTO actor_context(account_id,role,workspace_id,patient_grant_id,record_id) VALUES($1,'G',$2,$3,$4)",[caregiverAccount,practice.id,gr,id])
      const gview=await req('GET',detail,{token:caregiver.accessToken,context:gctx})
      assert.equal(gview.status,200);assert(!('contact' in gview.body));assert(!('contactEnvelope' in gview.body))
      const corrupt=Buffer.from(stored);corrupt[corrupt.length-1]^=1
      await q('UPDATE patient_record SET contact_ciphertext=$1 WHERE id=$2',[corrupt,id])
      const rejected=await req('GET',detail,actor)
      assert.equal(rejected.status,503);assert(!JSON.stringify(rejected.body).includes(payload.contact))
      await q('UPDATE patient_record SET contact_ciphertext=$1 WHERE id=$2',[stored,record.id])
      assert.equal((await req('GET','/records/'+record.id,actor)).status,503,'contact envelope is bound to exact record')
      await q('UPDATE patient_record SET contact_ciphertext=NULL WHERE id=$1',[record.id])
      await q('UPDATE patient_record SET contact_ciphertext=$1 WHERE id=$2',[stored,id])
      const otherKey=randomBytes(32).toString('hex')
      const rotated=await createApi(loadConfig({...env,ARAMA_CONTACT_KEYS:JSON.stringify({v1:contactKey,v2:otherKey}),ARAMA_CONTACT_ACTIVE_KEY:'v2'}),undefined,delivery)
      const noKey=await createApi(loadConfig(env),undefined,delivery)
      try{
        const call=async(h,method,body,mutationKey,revision)=>{
          const x=await h.app.getHttpAdapter().getInstance().inject({method,url:'/v1'+detail,headers:{authorization:'Bearer '+actor.token,'x-context-id':actor.context,...(mutationKey?{'idempotency-key':mutationKey,'if-match':'"'+revision+'"'}:{})},...(body?{payload:body}:{})})
          const result=x.json();verifyWire(method,detail,x.statusCode,result,body);return {status:x.statusCode,body:result}
        }
        assert.equal((await call(rotated,'GET')).body.contact,payload.contact)
        const updated=await call(rotated,'PATCH',{contact:'fixture-contact-rotated'},randomUUID(),'1')
        assert.equal(updated.status,200,JSON.stringify(updated.body));assert.equal(updated.body.revision,'2')
        assert.equal(updated.body.contact,'fixture-contact-rotated')
        assert.equal((await getEnvelope()).subarray(6,8).toString(),'v2')
        assert.equal((await req('GET',detail,actor)).status,503,'old keyring must not mis-decrypt a new version')
        assert.equal((await call(rotated,'GET')).body.contact,'fixture-contact-rotated')
        assert.equal((await call(noKey,'PATCH',{contact:'fixture-disabled'},randomUUID(),'2')).status,422)
        assert(!('contact' in (await call(noKey,'GET')).body))
        const patchKey=randomUUID()
        const patch=await call(rotated,'PATCH',{contact:'fixture-contact-final'},patchKey,'2')
        assert.equal(patch.status,200,JSON.stringify(patch.body))
        const finalEnvelope=await getEnvelope()
        assert.deepEqual((await call(rotated,'PATCH',{contact:'fixture-contact-final'},patchKey,'2')).body,patch.body)
        assert.deepEqual(await getEnvelope(),finalEnvelope)
        assert.equal((await call(rotated,'PATCH',{contact:'fixture-changed'},patchKey,'2')).status,409)
        assert.equal((await call(rotated,'PATCH',{contact:'fixture-stale'},randomUUID(),'1')).status,412)
      }finally{await rotated.close();await noKey.close()}
      await assert.rejects(()=>tenant.query('SELECT contact_ciphertext FROM arama.patient_record'),e=>e.code==='42501')
      for(const fn of ['b603_tenant','b603b_tenant','b603c_catalog'])
        await assert.rejects(()=>tenant.query('SELECT arama.'+fn+"('record','\\x00'::bytea,$1,'{}',$2)",[privateContext,randomUUID()]),e=>e.code==='42501')
    })
    await t.test('issuer cancels pending invitation; acceptance rejected and no membership created',async()=>{
      const recipient=await seed('Synthetic canceled invitation','fixture-cancelled-member')
      const recipientToken=(await login('fixture-cancelled-member')).accessToken
      const actor={token:clinicOwnerToken,context:ownerContext}
      const invite=await req('POST','/workspaces/'+newClinic+'/invitations',{...actor,key:randomUUID(),payload:{recipient:'fixture-cancelled-member',role:'R',siteIds:[newSite],actionIds:['workspace.read']}})
      assert.equal(invite.status,200,JSON.stringify(invite.body))
      const key=randomUUID(),path='/invitations/'+invite.body.id+'/revoke',payload={reason:'issuer_cancelled'}
      assert.equal((await req('POST',path,{token:applicantToken,context:teamContext,key:randomUUID(),payload})).status,404)
      const canceled=await req('POST',path,{...actor,key,payload});assert.equal(canceled.status,200,JSON.stringify(canceled.body))
      assert.deepEqual((await req('POST',path,{...actor,key,payload})).body,canceled.body)
      assert.equal((await q("SELECT safe_reason_code FROM audit_event WHERE resource_id=$1 AND verb='invitation.revoke'",[invite.body.id])).rows[0].safe_reason_code,'issuer_cancelled')
      assert.equal((await req('POST','/invitations/'+invite.body.id+'/accept',{token:recipientToken,key:randomUUID(),payload:{token:invitations.get(invite.body.id).token}})).status,404)
      assert.equal((await q('SELECT count(*)::int n FROM membership WHERE account_id=$1',[recipient])).rows[0].n,0)
    })
    await t.test('whole membership revoke is atomic, scoped, blocks issuer reviews and preserves independent practice',async()=>{
      const actor={token:clinicOwnerToken,context:ownerContext},staff={token:applicantToken,context:teamContext}
      const aCase=await req('POST','/records/'+newRecord.id+'/cases',{...actor,key:randomUUID(),payload:{category:'Synthetic revoke case'}})
      assert.equal(aCase.status,200,JSON.stringify(aCase.body))
      await approveFixture('care_team',aCase.body.id,teamMember,clinicOwner)
      const assign=await req('POST','/cases/'+aCase.body.id+'/team',{...actor,key:randomUUID(),revision:'1',payload:{membershipId:teamMember,practitionerId:profileId,actions:['care.case.clinical.read'],enabled:true,reason:'Synthetic revoke fixture'}})
      assert.equal(assign.status,200,JSON.stringify(assign.body))
      assert.equal((await req('GET','/cases/'+aCase.body.id,staff)).status,200)
      const patientId=await seed('Synthetic review recipient','fixture-review-after-revoke')
      const patientToken=(await login('fixture-review-after-revoke')).accessToken
      const issue=async(recipient)=>req('POST','/records/'+newRecord.id+'/access-invitations',{...staff,key:randomUUID(),payload:{recipient,kind:'caregiver',actionIds:['patient.identity.read']}})
      const pending=await issue('fixture-caregiver');assert.equal(pending.status,200,JSON.stringify(pending.body))
      const invitation=await issue('fixture-review-after-revoke');assert.equal(invitation.status,200,JSON.stringify(invitation.body))
      const accepted=await req('POST','/invitations/'+invitation.body.id+'/accept',{token:patientToken,key:randomUUID(),payload:{token:invitations.get(invitation.body.id).token}})
      assert.equal(accepted.status,200,JSON.stringify(accepted.body))
      const review=(await q('SELECT id FROM identity_link_review WHERE invitation_id=$1',[invitation.body.id])).rows[0].id
      const proof=await approveFixture('identity_review',review,patientId,clinicOwner)
      const membershipRev=(await q('SELECT revision FROM membership WHERE id=$1',[teamMember])).rows[0].revision
      const path='/memberships/'+teamMember+'/revoke',payload={reason:'relationship_ended'},key=randomUUID()
      assert.equal((await req('POST',path,{...staff,key:randomUUID(),revision:membershipRev,payload})).status,404)
      assert.equal((await req('POST',path,{token:managerToken.accessToken,context:manager.context,key:randomUUID(),revision:membershipRev,payload})).status,404)
      const branchManager=await seed('Synthetic branch manager','fixture-branch-revoke-manager')
      const branchToken=(await login('fixture-branch-revoke-manager')).accessToken
      const branchMembership=await ins("INSERT INTO membership(workspace_id,account_id,state) VALUES($1,$2,'active')",[newClinic,branchManager])
      await ins("INSERT INTO membership_scope(workspace_id,membership_id,site_id) VALUES($1,$2,$3)",[newClinic,branchMembership,newSite])
      await ins("INSERT INTO permission_grant(workspace_id,membership_id,site_id,action_id,grantor_account_id) VALUES($1,$2,$3,'membership.grant_revoke',$4)",[newClinic,branchMembership,newSite,clinicOwner])
      const branchContext=await ins("INSERT INTO actor_context(account_id,role,workspace_id,membership_id,site_id) VALUES($1,'M',$2,$3,$4)",[branchManager,newClinic,branchMembership,newSite])
      assert.equal((await req('POST',path,{token:branchToken,context:branchContext,key:randomUUID(),revision:membershipRev,payload})).status,404)
      const ownerMembership=(await q('SELECT membership_id FROM actor_context WHERE id=$1',[ownerContext])).rows[0].membership_id
      assert.equal((await req('POST','/memberships/'+ownerMembership+'/revoke',{...actor,key:randomUUID(),revision:'1',payload})).status,404)
      assert.equal((await req('POST',path,{...actor,key:randomUUID(),revision:membershipRev,payload:{reason:'unsafe free text'}})).status,400)
      const stale=await req('POST',path,{...actor,key:randomUUID(),revision:'999',payload});assert.equal(stale.status,412)
      assert.equal((await req('GET','/cases/'+aCase.body.id,staff)).status,200)
      const results=await Promise.all([1,2].map(()=>req('POST',path,{...actor,key,revision:membershipRev,payload})))
      assert.deepEqual(results.map(x=>x.status),[200,200],JSON.stringify(results));assert.deepEqual(results[0].body,results[1].body)
      assert.equal((await q('SELECT state FROM membership WHERE id=$1',[teamMember])).rows[0].state,'revoked')
      assert.deepEqual((await q("SELECT safe_reason_code FROM audit_event WHERE resource_id=$1 AND verb='membership.revoke'",[teamMember])).rows.map(x=>x.safe_reason_code),['relationship_ended'])
      for (const table of ['actor_context','membership_scope','permission_grant','care_team_assignment','service_provider_assignment'])
        assert.equal((await q('SELECT count(*)::int n FROM '+table+' WHERE membership_id=$1 AND revoked_at IS NULL',[teamMember])).rows[0].n,0,table)
      assert.equal((await q('SELECT revision FROM care_case WHERE id=$1',[aCase.body.id])).rows[0].revision,'3')
      assert.equal((await q('SELECT state FROM invitation WHERE id=$1',[pending.body.id])).rows[0].state,'revoked')
      assert.equal((await req('GET','/cases/'+aCase.body.id,staff)).status,404)
      assert.equal((await req('GET','/practitioners/'+profileId,staff)).status,404)
      const blocked=await req('POST','/identity-reviews/'+review+'/decide',{...actor,key:randomUUID(),payload:{decision:'approve',evidenceRef:proof,reason:'Synthetic proof'}})
      assert.equal(blocked.status,404,JSON.stringify(blocked.body))
      const contexts=await req('GET','/me/contexts',{token:applicantToken})
      assert.equal(contexts.status,200);assert(contexts.body.items.every(x=>x.workspaceId!==newClinic))
      const own=contexts.body.items.find(x=>x.role==='T')
      assert(own);assert.equal((await req('GET','/workspaces/'+own.workspaceId,{token:applicantToken,context:own.id})).status,200)
      const reInvite=await req('POST','/workspaces/'+newClinic+'/invitations',{...actor,key:randomUUID(),payload:{recipient:'fixture-therapist-onboarding',role:'T',siteIds:[newSite],actionIds:['workspace.read','patient.identity.read','care.case.clinical.read']}})
      assert.equal(reInvite.status,200,JSON.stringify(reInvite.body))
      const reAccept=await req('POST','/invitations/'+reInvite.body.id+'/accept',{token:applicantToken,key:randomUUID(),payload:{token:invitations.get(reInvite.body.id).token}})
      assert.equal(reAccept.status,200,JSON.stringify(reAccept.body))
      const newCtx=(await req('GET','/me/contexts',{token:applicantToken})).body.items.find(x=>x.workspaceId===newClinic)
      assert(newCtx);assert.notEqual(newCtx.id,teamContext)
      assert.equal((await req('GET','/cases/'+aCase.body.id,{token:applicantToken,context:newCtx.id})).status,404,'old assignment cannot revive')
      assert.equal((await req('GET','/workspaces/'+newClinic,staff)).status,404,'old selector cannot revive')
    })
    await t.test('real HTTPS web sessions: cookie-only, origin/CSRF, reload, rotation replay, logout',async t=>{
      const temp=await mkdtemp(join(tmpdir(),'arama-test-tls-'))
      let webHandle
      const port=await new Promise((resolve,reject)=>{const s=createServer();s.once('error',reject);s.listen(0,'127.0.0.1',()=>{const port=s.address().port;s.close(()=>resolve(port))})})
      const origin='https://127.0.0.1:'+port,keyFile=join(temp,'local.key'),certFile=join(temp,'local.crt')
      try{
        execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1','-keyout',keyFile,'-out',certFile],{stdio:'ignore'})
        const cert=await readFile(certFile)
        webHandle=await createApi(loadConfig({...env,ARAMA_HTTP_PORT:String(port),ARAMA_WEB_ORIGIN:origin,ARAMA_WEB_TLS_KEY_FILE:keyFile,ARAMA_WEB_TLS_CERT_FILE:certFile}),undefined,delivery)
        await webHandle.app.listen(port,'127.0.0.1')
        const webReq=(method,path,headers={},payload)=>new Promise((resolve,reject)=>{
          const data=payload===undefined?undefined:JSON.stringify(payload)
          const r=httpsRequest(origin+'/v1'+path,{method,ca:cert,headers:{...headers,...(data?{'content-type':'application/json','content-length':Buffer.byteLength(data)}:{})}},response=>{
            const parts=[];response.on('data',part=>parts.push(part));response.on('end',()=>{try{const body=JSON.parse(Buffer.concat(parts).toString());verifyWire(method,path,response.statusCode,body,payload);resolve({status:response.statusCode,body,headers:response.headers})}catch(e){reject(e)}})
          });r.on('error',reject);r.end(data)
        })
        const jar=r=>r.headers['set-cookie'].map(x=>x.split(';')[0]).join('; ')
        const raw=(j,name)=>j.split('; ').find(x=>x.startsWith('__Host-arama-'+name+'=')).split('=')[1]
        const webLogin=async recipient=>{
          const ch=await webReq('POST','/auth/challenges',{origin},{recipient,purpose:'login'})
          assert.equal(ch.status,200,JSON.stringify(ch.body))
          const path='/auth/web/challenges/'+ch.body.challengeId+'/verify',payload={code:inbox.get(ch.body.challengeId).code,deviceLabel:'Synthetic web'}
          assert.equal((await webReq('POST',path,{origin:'https://localhost:9443'},payload)).status,403)
          assert.equal((await webReq('POST','/auth/challenges/'+ch.body.challengeId+'/verify',{origin},payload)).status,403)
          const v=await webReq('POST',path,{origin},payload)
          assert.equal(v.status,200,JSON.stringify(v.body))
          assert.deepEqual(Object.keys(v.body).sort(),['csrfToken','expiresAt'])
          assert.equal(v.headers['set-cookie'].length,2)
          for(const c of v.headers['set-cookie']){assert(c.startsWith('__Host-arama-'));assert(c.includes('Secure'));assert(c.includes('HttpOnly'));assert(c.includes('SameSite=Strict'));assert(c.includes('Path=/'));assert(!c.includes('Domain='))}
          return v
        }
        const webAccount=await seed('Synthetic web user','fixture-web-session')
        const initial=await webLogin('fixture-web-session'),j=jar(initial),csrf=initial.body.csrfToken
        const read=await webReq('GET','/me',{cookie:j});assert.equal(read.status,200);assert.equal(read.body.id,webAccount)
        assert.equal((await webReq('GET','/me',{authorization:'Bearer '+raw(j,'access')})).status,401,'web secret is not native bearer')
        assert.equal((await webReq('POST','/auth/refresh',{}, {refreshToken:raw(j,'refresh')})).status,401,'web refresh not native')
        assert.equal((await webReq('GET','/me',{cookie:j,authorization:'Bearer '+therapist.accessToken})).status,400)
        assert.equal((await webReq('GET','/me',{cookie:j+'; '+j.split('; ')[0]})).status,400)
        const patch={'displayName':'Synthetic web updated'},pheaders={'idempotency-key':randomUUID(),'if-match':'"1"',cookie:j}
        assert.equal((await webReq('PATCH','/me',{...pheaders,'x-csrf-token':csrf},patch)).status,403)
        assert.equal((await webReq('PATCH','/me',{...pheaders,origin,'x-csrf-token':'0'.repeat(64)},patch)).status,403)
        assert.equal((await webReq('PATCH','/me',{...pheaders,origin:'https://localhost:9443','x-csrf-token':csrf},patch)).status,403)
        assert.equal((await webReq('PATCH','/me',{...pheaders,origin,'x-csrf-token':csrf},patch)).status,200)
        assert.equal((await webReq('GET','/auth/web/csrf',{cookie:j})).status,403)
        const csrfHeaders={cookie:j,'x-arama-csrf-request':'1','sec-fetch-site':'same-origin'}
        assert.equal((await webReq('GET','/auth/web/csrf',{...csrfHeaders,'sec-fetch-site':'cross-site'})).status,403)
        assert.equal((await webReq('GET','/auth/web/csrf',csrfHeaders)).body.csrfToken,csrf)
        // Access expiration must not prevent CSRF bootstrap or refresh.
        await q('UPDATE session SET expires_at=now()-interval \'1 second\' WHERE access_digest=$1',[Buffer.from(digest(pepper,'web-access',raw(j,'access')),'hex')])
        assert.equal((await webReq('GET','/me',{cookie:j})).status,401)
        const rCookie='__Host-arama-refresh='+raw(j,'refresh')
        assert.equal((await webReq('GET','/auth/web/csrf',{...csrfHeaders,cookie:rCookie})).body.csrfToken,csrf)
        assert.equal((await webReq('POST','/auth/web/refresh',{origin,cookie:rCookie})).status,403)
        const fresh=await webReq('POST','/auth/web/refresh',{origin,cookie:rCookie,'x-csrf-token':csrf})
        assert.equal(fresh.status,200,JSON.stringify(fresh.body));assert.notEqual(fresh.body.csrfToken,csrf)
        const next=jar(fresh);assert.equal((await webReq('GET','/me',{cookie:next})).status,200)
        assert.equal((await webReq('POST','/auth/web/refresh',{origin,cookie:rCookie,'x-csrf-token':csrf})).status,401)
        assert.equal((await webReq('GET','/me',{cookie:next})).status,401,'replay revokes family')
        await seed('Synthetic logout user','fixture-web-logout')
        const second=await webLogin('fixture-web-logout'),secondJar=jar(second)
        assert.equal((await webReq('POST','/auth/web/logout',{origin,cookie:secondJar})).status,403)
        const logout=await webReq('POST','/auth/web/logout',{origin,cookie:secondJar,'x-csrf-token':second.body.csrfToken})
        assert.equal(logout.status,200,JSON.stringify(logout.body))
        assert(logout.headers['set-cookie'].every(x=>x.includes('Max-Age=0')))
        assert.equal((await webReq('GET','/me',{cookie:secondJar})).status,401)
        assert.equal((await webReq('POST','/auth/web/refresh',{origin,cookie:secondJar,'x-csrf-token':second.body.csrfToken})).status,401)
        assert.equal((await req('GET','/me',{token:therapist.accessToken})).status,200,'other native session preserved')
        // Optional browser execution: CI/local environment supplies its installed binary.
        await t.test('browser cookie isolation and reload (optional installed Chromium)',{skip:!process.env.ARAMA_TEST_BROWSER_BINARY},async()=>{
          const {chromium}=await import('playwright')
          const browser=await chromium.launch({executablePath:process.env.ARAMA_TEST_BROWSER_BINARY,headless:true})
          try{
            await seed('Synthetic browser user','fixture-browser-cookie')
            const context=await browser.newContext({ignoreHTTPSErrors:true})
            const page=await context.newPage();await page.goto(origin+'/health/live')
            const ch=await page.evaluate(async()=>await (await fetch('/v1/auth/challenges',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({recipient:'fixture-browser-cookie',purpose:'login'})})).json())
            const code=inbox.get(ch.challengeId).code
            const verify=await page.evaluate(async({id,code})=>{const r=await fetch('/v1/auth/web/challenges/'+id+'/verify',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({code,deviceLabel:'Synthetic browser'})});return {status:r.status,body:await r.json()}},{id:ch.challengeId,code})
            assert.equal(verify.status,200)
            assert(!((await page.evaluate(()=>document.cookie)).includes('arama')))
            const browserCookies=await context.cookies(origin)
            assert.equal(browserCookies.filter(c=>c.name.startsWith('__Host-arama-')).length,2)
            assert(browserCookies.every(c=>c.httpOnly&&c.secure&&c.sameSite==='Strict'))
            await page.reload()
            const reloaded=await page.evaluate(async()=>{const a=await fetch('/v1/me');const c=await fetch('/v1/auth/web/csrf',{headers:{'x-arama-csrf-request':'1'}});return {status:a.status,csrf:(await c.json()).csrfToken}})
            assert.equal(reloaded.status,200);assert.equal(reloaded.csrf,verify.body.csrfToken)
            await context.close()
          }finally{await browser.close()}
        })
      }finally{await webHandle?.close();await rm(temp,{recursive:true,force:true})}
    })
  } finally {
    await handle?.close();await Promise.all([identity?.end(),tenant?.end(),worker?.end(),ops?.close()])
    await admin.query('ALTER ROLE arama_identity_runtime NOLOGIN PASSWORD NULL; ALTER ROLE arama_tenant_runtime NOLOGIN PASSWORD NULL; ALTER ROLE arama_worker_runtime NOLOGIN PASSWORD NULL')
    await Promise.all([admin.end(),owner.end()])
  }
})
