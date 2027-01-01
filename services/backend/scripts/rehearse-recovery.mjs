// B08-01: isolated, destructive-to-its-own-fixture-only cold recovery rehearsal.
// Requires a complete local PostgreSQL 17 distribution and Chromium. Never reuses an existing DB.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { access, cp, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { auditRuntimeCatalog } from '../tests/support/security-gate.mjs'
import { rehearseEncryptedPitr } from './pitr-fixture.mjs'

const backend=fileURLToPath(new URL('../',import.meta.url))
const bin=process.env.ARAMA_PG_BIN
const browser=process.env.ARAMA_TEST_BROWSER_BINARY
assert(bin&&browser,'Set ARAMA_PG_BIN to PostgreSQL 17 bin and ARAMA_TEST_BROWSER_BINARY to Chromium')
await Promise.all(['initdb','pg_ctl','postgres'].map(name=>access(join(bin,name))))
await access(browser)
const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!key.startsWith('PG')&&!key.startsWith('ARAMA_')&&key!=='NODE_ENV'))
const pgCommand=(name,args)=>execFileSync(join(resolve(bin),name),args,{env,encoding:'utf8',stdio:['ignore','pipe','pipe']})
assert.match(pgCommand('postgres',['--version']),/PostgreSQL\) 17\./)
const root=await mkdtemp(join(tmpdir(),'arama-recovery-'))
const source=join(root,'source'),backup=join(root,'backup'),restored=join(root,'restored')
const active=new Set()
const secrets=Object.fromEntries(['admin','migrator','probe'].map(k=>[k,randomBytes(24).toString('hex')]))
const users={admin:'arama_local_admin',migrator:'arama_migrator',probe:'arama_probe'}
const uri=(role,port,db='arama_test')=>'postgresql://'+users[role]+':'+secrets[role]+'@127.0.0.1:'+port+'/'+db
async function port(){
  const server=createServer()
  await new Promise((res,rej)=>{server.once('error',rej);server.listen(0,'127.0.0.1',res)})
  const number=server.address().port
  await new Promise((res,rej)=>server.close(err=>err?rej(err):res()))
  return number
}
function start(dir,p){
  // Register before launching: cleanup also covers a partially successful start.
  active.add(dir)
  pgCommand('pg_ctl',['-D',dir,'-l',join(root,'postgres.log'),'-o','-h 127.0.0.1 -p '+p+' -c unix_socket_directories=','-w','start'])
}
function stop(dir,mode='fast'){
  assert(['fast','immediate'].includes(mode))
  pgCommand('pg_ctl',['-D',dir,'-m',mode,'-w','stop'])
  active.delete(dir)
}
async function withClient(role,p,fn,db){
  const client=new pg.Client({connectionString:uri(role,p,db),connectionTimeoutMillis:3000,statement_timeout:30000})
  try{await client.connect();return await fn(client)}finally{await client.end()}
}
async function snapshot(p){
  return withClient('admin',p,async c=>{
    const tables=(await c.query("SELECT tablename FROM pg_tables WHERE schemaname='arama' ORDER BY tablename")).rows
    const result={}
    for(const {tablename} of tables){
      assert.match(tablename,/^[a-z_][a-z0-9_]*$/)
      // Synthetic-only full-row fingerprints; never emit record contents or fingerprints.
      const {rows}=await c.query('SELECT to_jsonb(t)::text AS row FROM arama."'+tablename+'" t ORDER BY to_jsonb(t)::text COLLATE "C"')
      const hash=createHash('sha256')
      for(const row of rows)hash.update(row.row+'\n')
      result[tablename]={count:rows.length,digest:hash.digest('hex')}
    }
    return {tables:result,migrations:(await c.query('SELECT name,sha256 FROM arama_meta.migration_digest ORDER BY name')).rows,
      security:(await c.query("SELECT relname,relrowsecurity,relforcerowsecurity FROM pg_class JOIN pg_namespace n ON n.oid=relnamespace WHERE n.nspname='arama' AND relkind='r' ORDER BY relname")).rows,
      roles:(await c.query("SELECT rolname,rolcanlogin,rolsuper,rolbypassrls,rolcreaterole,rolcreatedb FROM pg_roles WHERE rolname LIKE 'arama_%' ORDER BY rolname")).rows}
  })
}
try{
  const pw=join(root,'pw')
  await writeFile(pw,secrets.admin+'\n',{mode:0o600})
  pgCommand('initdb',['-D',source,'-U',users.admin,'--pwfile='+pw,'--auth=scram-sha-256','--no-locale','--encoding=UTF8'])
  await rm(pw)
  const p=await port()
  start(source,p)
  await withClient('admin',p,c=>c.query('CREATE DATABASE arama_test'),'postgres')
  await withClient('admin',p,async c=>{
    await c.query("CREATE ROLE arama_probe LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '"+secrets.probe+"'; REVOKE ALL ON DATABASE arama_test FROM PUBLIC; GRANT CONNECT ON DATABASE arama_test TO arama_probe; REVOKE ALL ON SCHEMA public FROM PUBLIC; ALTER ROLE arama_probe SET default_transaction_read_only=on;")
    for(const file of ['bootstrap-migrations.sql','bootstrap-iam.sql'])await c.query(await readFile(new URL('../../../infra/postgres/'+file,import.meta.url),'utf8'))
    await c.query("ALTER ROLE arama_migrator LOGIN PASSWORD '"+secrets.migrator+"'")
  })
  // Build with the already-installed workspace toolchain, never auto-install or alter lockfiles.
  for(const [dir,config] of [[resolve(backend,'../../packages/api-contracts'),'tsconfig.json'],[resolve(backend,'../../packages/api-client'),'tsconfig.json'],[backend,'tsconfig.build.json']]){
    execFileSync(join(dir,'node_modules/.bin/tsc'),['-p',config],{cwd:dir,env,stdio:'inherit'})
  }
  const tests=(await readdir(join(backend,'tests'))).filter(f=>f.endsWith('.test.mjs')).sort().map(f=>join(backend,'tests',f))
  execFileSync(process.execPath,['--test','--test-concurrency=1',...tests],{cwd:backend,env:{...env,ARAMA_TEST_BROWSER_BINARY:resolve(browser),ARAMA_B08_SOAK_ROUNDS:process.env.ARAMA_B08_SOAK_ROUNDS??'12',ARAMA_B08_SOAK_PACE_MS:process.env.ARAMA_B08_SOAK_PACE_MS??'0',ARAMA_TEST_ADMIN_URL:uri('admin',p),ARAMA_TEST_MIGRATION_URL:uri('migrator',p),ARAMA_TEST_PROBE_URL:uri('probe',p)},stdio:'inherit'})
  const expected=await snapshot(p)
  const audit=await withClient('admin',p,c=>auditRuntimeCatalog(c))
  assert(expected.migrations.some(m=>m.name==='033_archived_obligations_and_settings'))
  for(const table of ['patient_record','appointment','care_case','money_movement','synthetic_checkout_receipt','outbox_job'])
    assert(expected.tables[table]?.count>0,'Missing representative fixture: '+table)
  for(const table of ['synthetic_checkout_receipt','synthetic_checkout_intent','synthetic_checkout_terms']){
    const row=expected.security.find(r=>r.relname===table); assert(row?.relrowsecurity&&row?.relforcerowsecurity)
  }
  assert.deepEqual(await readdir(join(source,'pg_tblspc')),[],'External tablespaces are beyond this rehearsal')
  const recoveryStart=performance.now()
  stop(source)
  await cp(source,backup,{recursive:true,errorOnExist:true,force:false})
  // Restore from the copy into a separate data directory; do not restart the source.
  await cp(backup,restored,{recursive:true,errorOnExist:true,force:false})
  let p2=await port()
  while(p2===p)p2=await port()
  start(restored,p2)
  const actual=await snapshot(p2)
  assert.deepEqual(actual,expected,'Restored data, migration digests, role and RLS settings differ')
  assert.deepEqual(await withClient('admin',p2,c=>auditRuntimeCatalog(c)),audit,'Restored effective ACL differs')
  const {runMigrations}=await import('../dist/platform/db/migrate.js')
  assert.deepEqual(await runMigrations({ARAMA_ENV:'test',ARAMA_MIGRATION_URL:uri('migrator',p2)}),[])
  await withClient('probe',p2,async c=>{
    assert.equal((await c.query("SELECT current_setting('transaction_read_only') readonly")).rows[0].readonly,'on')
    await assert.rejects(()=>c.query('SELECT * FROM arama.patient_record'),e=>e.code==='42501')
  })
  await withClient('admin',p2,async c=>{
    for(const role of ['arama_identity_runtime','arama_tenant_runtime','arama_worker_runtime']){
      assert.equal((await c.query('SELECT rolcanlogin FROM pg_roles WHERE rolname=$1',[role])).rows[0].rolcanlogin,false)
      await c.query('SET ROLE '+role)
      try{await assert.rejects(()=>c.query('SELECT * FROM arama.synthetic_checkout_receipt'),e=>e.code==='42501')}
      finally{await c.query('RESET ROLE')}
    }
  })
  console.log('B08-01 cold restore PASS: '+actual.migrations.length+' migrations, '+Object.keys(actual.tables).length+' tables, '+Object.values(actual.tables).reduce((n,r)=>n+r.count,0)+' synthetic rows fingerprinted; RLS, roles, migration no-op and restricted access verified; '+((performance.now()-recoveryStart)/1000).toFixed(2)+'s local recovery (not an RTO).')
  // Only the generated restored cluster is eligible for this deliberate crash.
  // An acknowledged commit must survive WAL replay; an open transaction must not.
  await withClient('admin',p2,async c=>{
    await c.query('CREATE SCHEMA rehearsal_probe; REVOKE ALL ON SCHEMA rehearsal_probe FROM PUBLIC; CREATE TABLE rehearsal_probe.markers (marker text PRIMARY KEY)')
    await c.query("BEGIN; SET LOCAL synchronous_commit=on; INSERT INTO rehearsal_probe.markers VALUES ('durable'); COMMIT")
  })
  const pending=new pg.Client({connectionString:uri('admin',p2),connectionTimeoutMillis:3000,statement_timeout:30000})
  let crashStart
  pending.on('error',()=>{}) // The deliberate shutdown can emit an asynchronous connection error.
  try{
    await pending.connect()
    await pending.query("BEGIN; INSERT INTO rehearsal_probe.markers VALUES ('uncommitted')")
    crashStart=performance.now()
    stop(restored,'immediate')
  }finally{await pending.end()}
  start(restored,p2)
  await withClient('admin',p2,async c=>{
    assert.deepEqual((await c.query('SELECT marker FROM rehearsal_probe.markers ORDER BY marker')).rows,[{marker:'durable'}])
    await c.query('DROP SCHEMA rehearsal_probe CASCADE')
  })
  assert.deepEqual(await snapshot(p2),expected,'Domain data changed after crash recovery')
  assert.deepEqual(await withClient('admin',p2,c=>auditRuntimeCatalog(c)),audit,'ACL drift after crash recovery')
  assert.deepEqual(await runMigrations({ARAMA_ENV:'test',ARAMA_MIGRATION_URL:uri('migrator',p2)}),[])
  await withClient('probe',p2,c=>assert.rejects(()=>c.query('SELECT * FROM arama.patient_record'),e=>e.code==='42501'))
  console.log('B08-06c immediate shutdown/WAL recovery PASS: durable commit retained, uncommitted transaction rolled back, domain fingerprints, ACL and migration no-op verified; '+((performance.now()-crashStart)/1000).toFixed(2)+'s local recovery (not an RTO).')
  if(process.env.ARAMA_B08_PITR==='1'){
    const result=await rehearseEncryptedPitr({root,source:restored,sourcePort:p2,pgBin:resolve(bin),env,adminName:users.admin,adminPassword:secrets.admin,port,start,stop,withClient,pgCommand})
    assert.deepEqual(await snapshot(result.port),expected,'PITR domain snapshot differs')
    assert.deepEqual(await withClient('admin',result.port,c=>auditRuntimeCatalog(c)),audit,'PITR effective ACL differs')
    assert.deepEqual(await runMigrations({ARAMA_ENV:'test',ARAMA_MIGRATION_URL:uri('migrator',result.port)}),[])
    await withClient('probe',result.port,c=>assert.rejects(()=>c.query('SELECT * FROM arama.patient_record'),e=>e.code==='42501'))
    console.log('B08-06c encrypted base+WAL PITR PASS: pg_verifybackup before/after; tampered AEAD rejected; named restore point promoted, pre-target retained, post-target absent; domain fingerprints, ACL and migration no-op verified; '+(result.elapsedMs/1000).toFixed(2)+'s local decrypt/restore/promotion (not an RTO).')
    stop(result.dir)
  }else stop(restored)
} catch(error){
  // pg errors and command arguments may include ephemeral credentials. Do not print them.
  console.error('B08-01 rehearsal failed ('+(error?.code??error?.name??'unknown')+'). Check the test output above; no recovery success recorded.')
  if(error?.code==='ERR_ASSERTION'&&typeof error.message==='string')console.error(error.message.split('\n')[0])
  process.exitCode=1
} finally{
  for(const dir of active){
    try{stop(dir)}catch{console.error('Could not confirm shutdown of a generated cluster; directory retained at '+root);process.exitCode=1}
  }
  if(active.size===0)await rm(root,{recursive:true,force:true})
}
