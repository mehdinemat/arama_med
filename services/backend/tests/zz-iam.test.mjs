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
    const oldResult=await runMigrations({ARAMA_ENV:'test',ARAMA_MIGRATION_URL:migrationUrl},'011_iam_org_pat')
    assert(oldResult.some(r=>r.migrationName==='011_iam_org_pat'&&r.status==='Success'))
    // An actual committed M011 database with an existing private owner upgrades in place.
    const oldOwner=await seed('Synthetic existing owner','fixture-existing-owner',true)
    const oldPractice=await ins("INSERT INTO workspace(kind,name,state,owner_account_id) VALUES('private_practice','Existing synthetic practice','active',$1)",[oldOwner])
    const oldMember=await ins("INSERT INTO membership(workspace_id,account_id,state) VALUES($1,$2,'active')",[oldPractice,oldOwner])
    await ins("INSERT INTO membership_scope(workspace_id,membership_id) VALUES($1,$2)",[oldPractice,oldMember])
    await ins("INSERT INTO permission_grant(workspace_id,membership_id,action_id,grantor_account_id) VALUES($1,$2,'workspace.read',$3)",[oldPractice,oldMember,oldOwner])
    const result=await runMigrations({ARAMA_ENV:'test',ARAMA_MIGRATION_URL:migrationUrl})
    assert.equal((await q("SELECT count(*)::int n FROM permission_grant WHERE membership_id=$1 AND action_id IN ('service.read','service.manage','practitioner.profile.read','practitioner.profile.update')",[oldMember])).rows[0].n,4)
    assert(result.some(r=>r.migrationName==='012_iam_review_team'&&r.status==='Success'))
    assert(result.some(r=>r.migrationName==='013_catalog'&&r.status==='Success'))
    assert.equal((await runMigrations({ARAMA_ENV:'test',ARAMA_MIGRATION_URL:migrationUrl})).length,0)
    assert.equal((await q("SELECT count(*)::int n FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='arama' AND c.relkind='r' AND c.relrowsecurity AND c.relforcerowsecurity")).rows[0].n,83)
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
    // B06-03b: all approval records below are provisioned by the disposable DB
    // fixture owner, never by HTTP callers or runtime database roles.
    let clinicOwner, clinicOwnerToken, operatorToken, operatorContext, applicantToken, applicantId
    let newClinic, newSite, ownerContext, newRecord, newCase, teamMember, teamContext, profileId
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
      assert.equal((await req('GET','/onboarding/requests/'+pending.body.id,{token:applicantToken})).status,404)
      assert.equal((await submit(clinicOwnerToken,'clinic')).status,409)
      const decide=async(id,evidenceRef,token=operatorToken,context=operatorContext,key=randomUUID())=>req('POST','/onboarding/requests/'+id+'/decide',{token,context,key,payload:{decision:'approve',evidenceRef,reason:'Synthetic approved fixture'}})
      assert.equal((await decide(pending.body.id,randomUUID())).status,422)
      const ref=await approveFixture('onboarding',pending.body.id,clinicOwner,operatorId)
      assert.equal((await decide(pending.body.id,ref,clinicOwnerToken,operatorContext)).status,404)
      const key=randomUUID(), activated=await decide(pending.body.id,ref,operatorToken,operatorContext,key)
      assert.equal(activated.status,200,JSON.stringify(activated.body));assert.equal(activated.body.state,'approved')
      assert.deepEqual((await decide(pending.body.id,ref,operatorToken,operatorContext,key)).body,activated.body)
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
      const payload={recipient:'fixture-therapist-onboarding',role:'T',siteIds:[newSite],actionIds:['workspace.read','patient.identity.read','care.case.clinical.read']}
      const invite=async(body,key=randomUUID())=>req('POST',path,{token,context,key,payload:body})
      assert.equal((await invite({...payload,role:'M'})).status,400)
      assert.equal((await invite({...payload,role:'R'})).status,404)
      assert.equal((await invite({...payload,siteIds:[clinicSite]})).status,404)
      assert.equal((await invite({...payload,actionIds:[...payload.actionIds,'membership.invite']})).status,404)
      const key=randomUUID(),created=await invite(payload,key)
      assert.equal(created.status,200,JSON.stringify(created.body));assert(!('token' in created.body))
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
    await t.test('independent evidence-bound patient review, grant, and authority revocation',async()=>{
      const reviewerId=await seed('Synthetic independent reviewer','fixture-independent-reviewer')
      const reviewerToken=(await login('fixture-independent-reviewer')).accessToken
      const reviewerMember=await ins("INSERT INTO membership(workspace_id,account_id,state) VALUES($1,$2,'active')",[newClinic,reviewerId])
      await ins("INSERT INTO membership_scope(workspace_id,membership_id,site_id) VALUES($1,$2,$3)",[newClinic,reviewerMember,newSite])
      for(const action of ['workspace.read','identity.link.review','patient.access.verify_grant','patient.access.revoke'])
        await ins("INSERT INTO permission_grant(workspace_id,membership_id,site_id,action_id,grantor_account_id) VALUES($1,$2,$3,$4,$5)",[newClinic,reviewerMember,newSite,action,clinicOwner])
      const reviewerContext=await ins("INSERT INTO actor_context(account_id,role,workspace_id,membership_id,site_id) VALUES($1,'M',$2,$3,$4)",[reviewerId,newClinic,reviewerMember,newSite])
      const recipientId=await seed('Synthetic dependent caregiver','fixture-new-caregiver')
      const recipientToken=(await login('fixture-new-caregiver')).accessToken
      const invitation=await req('POST','/records/'+newRecord.id+'/access-invitations',{token:clinicOwnerToken,context:ownerContext,key:randomUUID(),payload:{recipient:'fixture-new-caregiver',kind:'caregiver',actionIds:['patient.identity.read']}})
      assert.equal(invitation.status,200,JSON.stringify(invitation.body))
      const accepted=await req('POST','/invitations/'+invitation.body.id+'/accept',{token:recipientToken,key:randomUUID(),payload:{token:invitations.get(invitation.body.id).token}})
      assert.equal(accepted.status,200,JSON.stringify(accepted.body))
      const reviewId=(await q('SELECT id FROM identity_link_review WHERE invitation_id=$1',[invitation.body.id])).rows[0].id
      const decide=(ref,token=reviewerToken,context=reviewerContext)=>req('POST','/identity-reviews/'+reviewId+'/decide',{token,context,key:randomUUID(),payload:{decision:'approve',evidenceRef:ref,reason:'Synthetic review'}})
      const grantPayload={invitationId:invitation.body.id,reviewId,actionIds:['patient.identity.read']}
      const grantReq=(payload=grantPayload,key=randomUUID())=>req('POST','/records/'+newRecord.id+'/access-grants',{token:reviewerToken,context:reviewerContext,key,payload})
      assert.equal((await grantReq()).status,422)
      assert.equal((await decide(randomUUID())).status,422)
      const ref=await approveFixture('identity_review',reviewId,recipientId,reviewerId)
      assert.equal((await decide(ref,clinicOwnerToken,ownerContext)).status,404)
      const decided=await decide(ref)
      assert.equal(decided.status,200,JSON.stringify(decided.body));assert.equal((await q('SELECT state FROM identity_link_review WHERE id=$1',[reviewId])).rows[0].state,'approved')
      assert.equal((await req('GET','/me/contexts',{token:recipientToken})).body.items.length,0)
      assert.equal((await grantReq({...grantPayload,actionIds:['care.case.clinical.read']})).status,422)
      const key=randomUUID(),grant=await grantReq(grantPayload,key)
      assert.equal(grant.status,200,JSON.stringify(grant.body))
      assert.deepEqual((await grantReq(grantPayload,key)).body,grant.body)
      const recipientContext=(await req('GET','/me/contexts',{token:recipientToken})).body.items[0].id
      assert.equal((await req('GET','/records/'+newRecord.id,{token:recipientToken,context:recipientContext})).status,200)
      assert.equal((await req('GET','/records/'+record.id,{token:recipientToken,context:recipientContext})).status,404)
      assert.equal((await req('GET','/cases/'+newCase.id,{token:recipientToken,context:recipientContext})).status,404)
      const revoke=(token,context,revision='1')=>req('POST','/access-grants/'+grant.body.id+'/revoke',{token,context,revision,key:randomUUID(),payload:{reason:'Synthetic consent withdrawal'}})
      assert.equal((await revoke(clinicOwnerToken,ownerContext)).status,404)
      assert.equal((await revoke(reviewerToken,reviewerContext,'2')).status,412)
      const revoked=await revoke(reviewerToken,reviewerContext)
      assert.equal(revoked.status,200,JSON.stringify(revoked.body))
      assert.equal((await req('GET','/records/'+newRecord.id,{token:recipientToken,context:recipientContext})).status,404)
      assert.equal((await grantReq()).status,409)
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
      const patchProfile={profession:'occupational_therapy',specialties:['Synthetic sensory support']}
      assert.equal((await req('PATCH',profilePath,{...clinicManager,key:randomUUID(),revision:'1',payload:patchProfile})).status,404)
      assert.equal((await req('PATCH',profilePath,{...clinician,key:randomUUID(),revision:'1',payload:{...patchProfile,profession:'unverified_other'}})).status,422)
      const profile=await req('PATCH',profilePath,{...clinician,key:randomUUID(),revision:'1',payload:patchProfile})
      assert.equal(profile.status,200,JSON.stringify(profile.body));assert.equal(profile.body.revision,'2')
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
      const page=await req('GET',catalogPath,clinicManager)
      assert.equal(page.status,200,JSON.stringify(page.body));assert.deepEqual(page.body.items,[service.body])
      assert.equal((await req('GET',catalogPath,{token:managerToken.accessToken,context:manager.context})).status,404)
      const rename=(data,revision='1')=>req('PATCH','/services/'+service.body.id,{...clinicManager,key:randomUUID(),revision,payload:data})
      assert.equal((await rename({durationsMinutes:[30]})).status,422)
      assert.equal((await rename({active:false})).status,422)
      const renamed=await rename({name:'Renamed synthetic service'})
      assert.equal(renamed.status,200,JSON.stringify(renamed.body));assert.equal(renamed.body.revision,'2')
      assert.equal((await rename({name:'stale'})).status,412)
      const provider={siteId:newSite,membershipId:teamMember,practitionerId:profileId,startsAt:new Date().toISOString()}
      const bind=(payload,key=randomUUID())=>req('POST','/services/'+service.body.id+'/providers',{...clinicManager,key,payload})
      assert.equal((await bind({...provider,siteId:clinicSite})).status,404)
      assert.equal((await bind({...provider,membershipId:randomUUID()})).status,404)
      const bindKey=randomUUID(),assigned=await bind(provider,bindKey)
      assert.equal(assigned.status,200,JSON.stringify(assigned.body))
      assert.deepEqual((await bind(provider,bindKey)).body,assigned.body)
      assert.equal((await bind(provider)).status,409)
      // Provider assignment is scheduling eligibility, not permission to read the case.
      assert.equal((await req('GET','/cases/'+newCase.id,clinician)).status,404)
      const privateOwner={token:therapist.accessToken,context:privateContext}
      const privateService=await req('POST','/sites/'+privateSite+'/services',{...privateOwner,key:randomUUID(),payload:{...payload,name:'Private service'}})
      assert.equal(privateService.status,200,JSON.stringify(privateService.body))
      assert.equal((await req('GET','/sites/'+privateSite+'/services',clinicManager)).status,404)
      for (const client of [identity,tenant])for (const table of ['site_service','service_offering','service_provider_assignment','practitioner_profile'])
        await assert.rejects(()=>client.query('SELECT * FROM arama.'+table),e=>e.code==='42501')
    })
  } finally {
    await handle?.close();await Promise.all([identity?.end(),tenant?.end()])
    await admin.query('ALTER ROLE arama_identity_runtime NOLOGIN PASSWORD NULL; ALTER ROLE arama_tenant_runtime NOLOGIN PASSWORD NULL')
    await Promise.all([admin.end(),owner.end()])
  }
})
