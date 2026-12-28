import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import pg from 'pg'
import { loadMigrationUrl, runMigrations, migrationNames } from '../dist/platform/db/migrate.js'
import { loadConfig } from '../dist/platform/config/config.js'
import { createDatabaseProbe } from '../dist/platform/db/probe.js'

const valid = 'postgresql://arama_migrator:synthetic@127.0.0.1:55432/arama_test'
test('migration URL is isolated from application and rejects remote/privileged/production URLs', () => {
  assert.equal(loadMigrationUrl({ ARAMA_ENV: 'test', ARAMA_MIGRATION_URL: valid }), valid)
  for (const u of [valid.replace('127.0.0.1','example.org'), valid.replace('arama_migrator','arama_probe'), valid.replace('arama_test','arama_dev'), valid+'?options=-crole=foo']) {
    assert.throws(() => loadMigrationUrl({ ARAMA_ENV:'test', ARAMA_MIGRATION_URL:u }), /ARAMA_MIGRATION_URL/)
  }
  assert.throws(() => loadMigrationUrl({ ARAMA_ENV:'production', ARAMA_MIGRATION_URL:valid }))
  assert.throws(() => loadConfig({ ARAMA_ENV:'test', ARAMA_DATABASE_URL:valid }))
})

test('every B05 table is present in ordered migrations', async () => {
  const schema = await readFile(new URL('../../../docs/backend/contracts/schema.sql', import.meta.url),'utf8')
  const tables = s => [...s.matchAll(/^CREATE TABLE (\w+) \(/gm)].map(m=>m[1]).sort()
  const scripts = await Promise.all(migrationNames.slice(1,8).map(n=>readFile(new URL('../migrations/'+n+'.sql',import.meta.url),'utf8')))
  assert.deepEqual(tables(scripts.join('\n')),tables(schema))
  assert.equal(tables(schema).length,79)
})

const adminUrl = process.env.ARAMA_TEST_ADMIN_URL
const migrationUrl = process.env.ARAMA_TEST_MIGRATION_URL
const probeUrl = process.env.ARAMA_TEST_PROBE_URL
const ready = adminUrl && migrationUrl && probeUrl
test('fresh PostgreSQL: transactional migrations, upgrade/backfill, RLS, constraints, immutability, readiness', {skip: !ready && 'Provide all three disposable arama_test URLs'}, async t => {
  const env = {ARAMA_ENV:'test', ARAMA_MIGRATION_URL:migrationUrl}
  loadMigrationUrl(env)
  const au = new URL(adminUrl)
  assert(['postgres:','postgresql:'].includes(au.protocol) && ['localhost','127.0.0.1','[::1]'].includes(au.hostname) && au.pathname==='/arama_test' && au.username==='arama_local_admin' && au.password && !au.search && !au.hash)
  const probe = createDatabaseProbe(loadConfig({ ARAMA_ENV:'test', ARAMA_DATABASE_URL:probeUrl }))
  const owner = new pg.Client({connectionString:migrationUrl, options:'-c role=arama_migration_owner -c search_path=arama,pg_catalog'})
  const admin = new pg.Client({connectionString:adminUrl})
  const login = 'arama_test_tenant_'+randomBytes(6).toString('hex')
  const password = randomBytes(24).toString('hex')
  const ru = new URL(adminUrl); ru.username=login; ru.password=password
  const runtime = new pg.Client({connectionString:ru.toString()})
  const q = (s,p=[])=>owner.query(s,p)
  const code = (c)=>e=>e.code===c
  const insert = async (s,p=[]) => (await q(s+' RETURNING id',p)).rows[0].id
  let runtimeCreated = false
  try {
    await owner.connect(); await admin.connect()
    await t.test('unmigrated DB is not ready; run M001–M003',async()=>{
      assert.equal(await probe.check(),'unavailable')
      const result=await runMigrations(env,'003_patient')
      assert.equal(result.filter(r=>r.status==='Success').length,3)
      assert.equal(await probe.check(),'unavailable')
    })
    const person = await insert("INSERT INTO person(display_name,identity_state) VALUES ('Synthetic therapist','verified')")
    const account = await insert("INSERT INTO account(person_id,state) VALUES ($1,'active')",[person])
    const therapist = await insert("INSERT INTO practitioner_profile(person_id,profession,professional_state) VALUES ($1,'occupational_therapy','verified')",[person])
    const child = await insert("INSERT INTO person(display_name,identity_state) VALUES ('Synthetic child','provisional')")
    const subject = await insert("INSERT INTO patient_subject(person_id,identity_state) VALUES ($1,'provisional')",[child])
    const a = await insert("INSERT INTO workspace(kind,name,state) VALUES ('clinic','Synthetic A','active')")
    const b = await insert("INSERT INTO workspace(kind,name,owner_account_id,state) VALUES ('private_practice','Synthetic private',$1,'active')",[account])
    const site = async (w,n)=>insert("INSERT INTO site(workspace_id,name,timezone,location_type,state) VALUES ($1,$2,'Asia/Tehran','physical','active')",[w,n])
    const a1=await site(a,'A1'), a2=await site(a,'A2'), b1=await site(b,'B1')
    const membership=await insert("INSERT INTO membership(workspace_id,account_id,state) VALUES ($1,$2,'active')",[a,account])
    const scope=await insert("INSERT INTO membership_scope(workspace_id,membership_id,site_id) VALUES ($1,$2,$3)",[a,membership,a1])
    const grant=await insert("INSERT INTO permission_grant(workspace_id,membership_id,site_id,action_id,grantor_account_id) VALUES ($1,$2,$3,'workspace.read',$4)",[a,membership,a1,account])
    const context=await insert("INSERT INTO actor_context(account_id,role,workspace_id,membership_id,site_id) VALUES ($1,'T',$2,$3,$4)",[account,a,membership,a1])
    const session=await insert("INSERT INTO session(account_id,device_ref,device_label,access_digest,refresh_digest,family_id,expires_at,refresh_expires_at) VALUES ($1,'fake','fake',$2,$3,$4,now()+interval '1 hour',now()+interval '1 day')",[account,randomBytes(32),randomBytes(32),randomUUID()])
    await t.test('upgrade with existing identities and verify checksum/idempotency',async()=>{
      const result=await runMigrations(env,'010_schema_ready')
      assert.equal(result.filter(r=>r.status==='Success').length,7)
      assert.equal((await runMigrations(env,'010_schema_ready')).length,0)
      const saved=(await q("SELECT sha256 FROM arama_meta.migration_digest WHERE name='001_bootstrap'")).rows[0].sha256
      await q("UPDATE arama_meta.migration_digest SET sha256=repeat('0',64) WHERE name='001_bootstrap'")
      try { await assert.rejects(()=>runMigrations(env),/digest mismatch/) }
      finally { await q("UPDATE arama_meta.migration_digest SET sha256=$1 WHERE name='001_bootstrap'",[saved]) }
      await assert.rejects(()=>runMigrations(env,'003_patient'),/forward/)
      assert.equal(await probe.check(),'available')
      assert.equal((await q('SELECT count(*)::int AS n FROM resource_guard WHERE practitioner_id=$1 OR subject_id=$2',[therapist,subject])).rows[0].n,2)
      const other=await insert("INSERT INTO person(display_name,identity_state) VALUES ('Synthetic second child','provisional')")
      const newSubject=await insert("INSERT INTO patient_subject(person_id,identity_state) VALUES ($1,'provisional')",[other])
      assert.equal((await q('SELECT count(*)::int AS n FROM resource_guard WHERE subject_id=$1',[newSubject])).rows[0].n,1)
    })
    await t.test('all 79 domain tables are FORCE RLS and owned by non-login migration role',async()=>{
      const {rows}=await q("SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity, r.rolname,r.rolcanlogin,r.rolsuper,r.rolbypassrls FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace JOIN pg_roles r ON r.oid=c.relowner WHERE n.nspname='arama' AND c.relkind='r'")
      assert.equal(rows.length,79)
      for(const row of rows) assert(row.relrowsecurity && row.relforcerowsecurity && row.rolname==='arama_migration_owner' && !row.rolcanlogin && !row.rolsuper && !row.rolbypassrls,row.relname)
      const roles=(await q("SELECT rolname,rolcanlogin,rolsuper,rolbypassrls,rolcreaterole FROM pg_roles WHERE rolname IN ('arama_api_identity','arama_api_tenant','arama_api_scheduler','arama_api_finance','arama_worker','arama_audit_reader','arama_policy_owner')")).rows
      assert.equal(roles.length,7)
      assert(roles.every(r=>!r.rolcanlogin&&!r.rolsuper&&!r.rolbypassrls&&!r.rolcreaterole))
    })
    await t.test('composite FK blocks cross-workspace memberships; occupancy excludes overlapping slots',async()=>{
      await assert.rejects(()=>q("INSERT INTO membership_scope(workspace_id,membership_id,site_id) VALUES ($1,$2,$3)",[a,membership,b1]),code('23503'))
      const block=async()=>insert("INSERT INTO private_block(practitioner_id,starts_at,ends_at) VALUES ($1,'2030-01-01 09:00Z','2030-01-01 10:00Z')",[therapist])
      const x=await block(), y=await block()
      const guard=(await q('SELECT id FROM resource_guard WHERE practitioner_id=$1',[therapist])).rows[0].id
      await q("INSERT INTO occupancy(guard_id,private_block_id,occupied) VALUES ($1,$2,'[2030-01-01 09:00Z,2030-01-01 10:00Z)')",[guard,x])
      await assert.rejects(()=>q("INSERT INTO occupancy(guard_id,private_block_id,occupied) VALUES ($1,$2,'[2030-01-01 09:30Z,2030-01-01 10:30Z)')",[guard,y]),code('23P01'))
      await q("INSERT INTO occupancy(guard_id,private_block_id,occupied) VALUES ($1,$2,'[2030-01-01 10:00Z,2030-01-01 11:00Z)')",[guard,y])
    })
    await t.test('standalone RLS permits only scoped organization read; no context, wrong site, revoked grants deny',async()=>{
      await admin.query(`CREATE ROLE ${login} LOGIN PASSWORD '${password}' NOSUPERUSER NOBYPASSRLS NOCREATEROLE`)
      runtimeCreated=true
      await admin.query(`GRANT arama_api_tenant TO ${login} WITH INHERIT TRUE, SET FALSE`)
      await runtime.connect()
      const r=(s,p=[])=>runtime.query(s,p)
      const ids=async table=>(await r('SELECT id FROM arama.'+table+' ORDER BY id')).rows.map(x=>x.id)
      assert.deepEqual(await ids('workspace'),[])
      await r("SELECT set_config('arama.session_id','invalid',false),set_config('arama.context_id','invalid',false)")
      assert.deepEqual(await ids('site'),[])
      await r("SELECT set_config('arama.session_id',$1,false),set_config('arama.context_id',$2,false)",[session,context])
      assert.deepEqual(await ids('workspace'),[a])
      assert.deepEqual(await ids('site'),[a1])
      assert.notEqual(a1,a2)
      await q("UPDATE site SET state='inactive' WHERE id=$1",[a1])
      assert.deepEqual(await ids('site'),[])
      assert.deepEqual(await ids('workspace'),[])
      await q("UPDATE site SET state='active' WHERE id=$1",[a1])
      await q("UPDATE actor_context SET revoked_at=now() WHERE id=$1",[context])
      assert.deepEqual(await ids('workspace'),[])
      await q("UPDATE actor_context SET revoked_at=NULL WHERE id=$1",[context])
      for(const forbidden of ['session','patient_record','clinical_note','money_movement','occupancy','audit_event']) await assert.rejects(()=>r('SELECT id FROM arama.'+forbidden),code('42501'))
      await assert.rejects(()=>r('SELECT owner_account_id FROM arama.workspace'),code('42501'))
      await assert.rejects(()=>r("UPDATE arama.workspace SET name='bad'"),code('42501'))
      await assert.rejects(()=>r('SET ROLE arama_policy_owner'),code('42501'))
      await q('UPDATE permission_grant SET revoked_at=now() WHERE id=$1',[grant])
      assert.deepEqual(await ids('workspace'),[])
      await q('UPDATE permission_grant SET revoked_at=NULL WHERE id=$1',[grant])
      await q('UPDATE membership_scope SET revoked_at=now() WHERE id=$1',[scope])
      assert.deepEqual(await ids('site'),[])
      await q('UPDATE membership_scope SET revoked_at=NULL WHERE id=$1',[scope])
      await q('UPDATE session SET revoked_at=now() WHERE id=$1',[session])
      assert.deepEqual(await ids('workspace'),[])
      await q('UPDATE session SET revoked_at=NULL WHERE id=$1',[session])
      await q("UPDATE membership SET state='revoked' WHERE id=$1",[membership])
      assert.deepEqual(await ids('site'),[])
      await q("UPDATE membership SET state='active' WHERE id=$1",[membership])
    })
    await t.test('published clinical content and closed cash day are protected',async()=>{
      const record=await insert("INSERT INTO patient_record(workspace_id,subject_id,display_name,search_key,created_by,state) VALUES ($1,$2,'Synthetic','synthetic',$3,'active')",[b,subject,account])
      const care=await insert("INSERT INTO care_case(workspace_id,record_id,category,state,opened_on) VALUES ($1,$2,'OT','active',current_date)",[b,record])
      const plan=await insert("INSERT INTO treatment_plan(workspace_id,case_id,owner_id,title,state) VALUES ($1,$2,$3,'Synthetic plan','draft')",[b,care,account])
      const rev=await insert("INSERT INTO plan_revision(workspace_id,plan_id,version,title_snapshot,effective_from,effective_to,timezone,author_id,state) VALUES ($1,$2,1,'Synthetic',current_date,current_date+1,'Asia/Tehran',$3,'draft')",[b,plan,account])
      const exercise=await insert("INSERT INTO exercise_definition(namespace,category,state) VALUES ('system','Synthetic','active')")
      const version=await insert("INSERT INTO exercise_version(exercise_id,version,title,instructions,default_dose,approval_state) VALUES ($1,1,'Synthetic','Synthetic','{}','approved')",[exercise])
      const item=await insert("INSERT INTO prescription_item(workspace_id,plan_revision_id,exercise_version_id,ordinal,weekdays,dose) VALUES ($1,$2,$3,0,ARRAY[1]::smallint[],'{}')",[b,rev,version])
      await q("UPDATE plan_revision SET state='published',published_at=now() WHERE id=$1",[rev])
      await assert.rejects(()=>q("UPDATE exercise_version SET instructions='changed' WHERE id=$1",[version]),code('23514'))
      await assert.rejects(()=>q("DELETE FROM exercise_version WHERE id=$1",[version]),code('23514'))
      // Deferred current-revision FK is checked at commit, not at statement time.
      await q('BEGIN')
      try {
        const note=await insert("INSERT INTO clinical_note(workspace_id,case_id,author_id,current_version) VALUES ($1,$2,$3,1)",[b,care,account])
        await assert.rejects(()=>q('COMMIT'),code('23503'))
        assert.equal((await q('SELECT id FROM clinical_note WHERE id=$1',[note])).rowCount,0)
      } finally { await q('ROLLBACK') }

      await assert.rejects(()=>q("UPDATE plan_revision SET title_snapshot='changed' WHERE id=$1",[rev]),code('23514'))
      await assert.rejects(()=>q("DELETE FROM prescription_item WHERE id=$1",[item]),code('23514'))
      await assert.rejects(()=>q("INSERT INTO prescription_item(workspace_id,plan_revision_id,exercise_version_id,ordinal,weekdays,dose) VALUES ($1,$2,$3,1,ARRAY[1]::smallint[],'{}')",[b,rev,version]),code('23514'))
      await q("UPDATE plan_revision SET state='ended',revision=revision+1 WHERE id=$1",[rev])
      const day=await insert("INSERT INTO cash_day(workspace_id,site_id,business_date,timezone,currency,state) VALUES ($1,$2,current_date,'Asia/Tehran','IRR','open')",[b,b1])
      await q("UPDATE cash_day SET state='closed' WHERE id=$1",[day])
      await assert.rejects(()=>q("UPDATE cash_day SET state='open' WHERE id=$1",[day]),code('23514'))
      await assert.rejects(()=>q('DELETE FROM cash_day WHERE id=$1',[day]),code('23514'))
      const audit=await insert("INSERT INTO audit_event(system_actor,verb,outcome,correlation_id) VALUES ('test','test','ok',$1)",[randomUUID()])
      await assert.rejects(()=>q('DELETE FROM audit_event WHERE id=$1',[audit]),code('23514'))
      // BEFORE INSERT rejects a closed day before any dependent FK is written.
      await assert.rejects(()=>q("INSERT INTO money_movement(workspace_id,site_id,currency,cash_day_id,charge_id,operation_record_id,amount_minor,kind,method,actor_account_id,actor_context_id,occurred_at) VALUES ($1,$2,'IRR',$3,$4,$5,1,'payment','cash',$6,$7,now())",[b,b1,day,randomUUID(),randomUUID(),account,context]),code('23514'))
    })
  } finally {
    await runtime.end().catch(()=>{})
    if(runtimeCreated) await admin.query(`DROP ROLE ${login}`)
    await Promise.all([owner.end(),admin.end(),probe.close()])
  }
})
