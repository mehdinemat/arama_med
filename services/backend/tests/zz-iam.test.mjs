import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes,randomUUID } from 'node:crypto'
import pg from 'pg'
import { runMigrations } from '../dist/platform/db/migrate.js'
import { loadConfig } from '../dist/platform/config/config.js'
import { createApi } from '../dist/app.js'
import { digest } from '../dist/modules/iam/service.js'

const adminUrl=process.env.ARAMA_TEST_ADMIN_URL, migrationUrl=process.env.ARAMA_TEST_MIGRATION_URL, probeUrl=process.env.ARAMA_TEST_PROBE_URL
test('IAM config is opt-in and rejects wrong-role, remote and reused credentials',()=>{
  const env={ARAMA_ENV:'test',ARAMA_IDENTITY_URL:'postgresql://arama_identity_runtime:synthetic1@127.0.0.1:55432/arama_test',ARAMA_TENANT_URL:'postgresql://arama_tenant_runtime:synthetic2@127.0.0.1:55432/arama_test',ARAMA_AUTH_PEPPER:'a'.repeat(64)}
  assert(loadConfig(env).iam)
  for(const patch of [{ARAMA_IDENTITY_URL:'postgresql://arama_local_admin:foo@127.0.0.1:55432/arama_test'},{ARAMA_TENANT_URL:env.ARAMA_TENANT_URL.replace('127.0.0.1','example.org')},{ARAMA_AUTH_PEPPER:'short'},{ARAMA_TENANT_URL:env.ARAMA_TENANT_URL.replace('synthetic2','synthetic1')}])assert.throws(()=>loadConfig({...env,...patch}))
})
test('B06-03 real HTTP and PostgreSQL: OTP, session lifecycle, authorization and private records', {skip:!(adminUrl&&migrationUrl&&probeUrl)},async t=>{
  const admin=new pg.Client({connectionString:adminUrl})
  const owner=new pg.Client({connectionString:migrationUrl,options:'-c role=arama_migration_owner -c search_path=arama,pg_catalog'})
  const pepper=randomBytes(32).toString('hex')
  const pass1=randomBytes(24).toString('hex'),pass2=randomBytes(24).toString('hex')
  const url=(username,password)=>{const u=new URL(adminUrl);u.username=username;u.password=password;return u.toString()}
  const identityUrl=url('arama_identity_runtime',pass1),tenantUrl=url('arama_tenant_runtime',pass2)
  const inbox=new Map(), invitations=new Map()
  let handle, identity, tenant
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
    const result=await runMigrations({ARAMA_ENV:'test',ARAMA_MIGRATION_URL:migrationUrl})
    assert(result.some(r=>r.migrationName==='011_iam_org_pat'&&r.status==='Success'))
    assert.equal((await runMigrations({ARAMA_ENV:'test',ARAMA_MIGRATION_URL:migrationUrl})).length,0)
    assert.equal((await q("SELECT count(*)::int n FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='arama' AND c.relkind='r' AND c.relrowsecurity AND c.relforcerowsecurity")).rows[0].n,80)
    assert.equal((await q("SELECT rolcanlogin OR rolsuper OR rolbypassrls AS privileged FROM pg_roles WHERE rolname='arama_iam_owner'")).rows[0].privileged,false)

    // URL is validated by previous real DB test; these are explicitly local, synthetic roles.
    await admin.query(`ALTER ROLE arama_identity_runtime LOGIN PASSWORD '${pass1}'; ALTER ROLE arama_tenant_runtime LOGIN PASSWORD '${pass2}'`)
    identity=new pg.Client({connectionString:identityUrl});tenant=new pg.Client({connectionString:tenantUrl})
    await identity.connect();await tenant.connect()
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
    handle=await createApi(loadConfig({ARAMA_ENV:'test',ARAMA_HTTP_PORT:'0',ARAMA_DATABASE_URL:probeUrl,ARAMA_IDENTITY_URL:identityUrl,ARAMA_TENANT_URL:tenantUrl,ARAMA_AUTH_PEPPER:pepper}),undefined,{async send(recipient,code,id){inbox.set(id,{recipient,code})},async invitation(recipient,token,id){invitations.set(id,{recipient,token})}})
    const app=handle.app.getHttpAdapter().getInstance()
    async function req(method,path,{token,context,payload,key,revision}={}){
      const headers={...(token?{authorization:'Bearer '+token}:{}),...(context?{'x-context-id':context}:{}),...(key?{'idempotency-key':key}:{}),...(revision?{'if-match':'"'+revision+'"'}:{})}
      const r=await app.inject({method,url:path.startsWith('/health')?path:'/v1'+path,headers,...(payload!==undefined?{payload}:{})})
      return {status:r.statusCode,body:r.json()}
    }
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
      const newSite=await req('POST','/workspaces/'+practice.id+'/sites',{token,context:privateContext,key:randomUUID(),payload:{name:'Second synthetic site',timezone:'Asia/Tehran',locationType:'online'}})
      assert.equal(newSite.status,200,JSON.stringify(newSite.body))
      const renameSite=await req('PATCH','/sites/'+newSite.body.id,{token,context:privateContext,key:randomUUID(),revision:'1',payload:{name:'Renamed synthetic site'}})
      assert.equal(renameSite.status,200,JSON.stringify(renameSite.body))
      const renameWorkspace=await req('PATCH','/workspaces/'+practice.id,{token,context:privateContext,key:randomUUID(),revision:'1',payload:{name:'Renamed practice'}})
      assert.equal(renameWorkspace.status,200,JSON.stringify(renameWorkspace.body));assert.equal(renameWorkspace.body.revision,'2')

      assert.equal((await req('PATCH','/me',{token,key:randomUUID(),revision:'1',payload:{displayName:'Synthetic renamed'}})).status,200)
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
  } finally {
    await handle?.close();await Promise.all([identity?.end(),tenant?.end()])
    await admin.query('ALTER ROLE arama_identity_runtime NOLOGIN PASSWORD NULL; ALTER ROLE arama_tenant_runtime NOLOGIN PASSWORD NULL')
    await Promise.all([admin.end(),owner.end()])
  }
})
