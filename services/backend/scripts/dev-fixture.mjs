// B08-02 manual local fixture launcher. Fresh DB, no externally supplied DB URLs or real data.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { access, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { createServer as tcpServer } from 'node:net'
import { createServer, request } from 'node:https'
import { tmpdir } from 'node:os'
import { join, resolve, sep, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { createApi } from '../dist/app.js'
import { loadConfig } from '../dist/platform/config/config.js'
import { runMigrations } from '../dist/platform/db/migrate.js'
import { digest } from '../dist/modules/iam/service.js'

const backend=fileURLToPath(new URL('../',import.meta.url)),repo=resolve(backend,'../..')
const bin=process.env.ARAMA_PG_BIN,clinic=process.env.ARAMA_TEST_CLINIC_WEB_DIR
assert(bin&&clinic,'Set ARAMA_PG_BIN (PostgreSQL 17 bin) and ARAMA_TEST_CLINIC_WEB_DIR (Expo web export)')
assert(process.argv.length===2||process.argv.length===3&&['--smoke','--operator-smoke'].includes(process.argv[2]),'Only --smoke or --operator-smoke is supported')
const operatorOnly=process.argv.includes('--operator-smoke'),smoke=operatorOnly||process.argv.includes('--smoke')
execFileSync(process.execPath,[join(repo,'scripts/build-operator-console.mjs')],{cwd:repo,stdio:'inherit'})
const files={
 '/operator/':join(repo,'tools/operator-console/dist/index.html'),
 '/patient/':join(repo,'apps/patient/dist/Arama-Patient.html'),
 '/therapist/':join(repo,'apps/therapist/dist/Arama.html'),
 '/clinic/':join(resolve(clinic),'index.html')
}
await Promise.all([...Object.values(files),...['postgres','initdb','pg_ctl'].map(x=>join(bin,x))].map(x=>access(x)))
const clinicRoot=await realpath(clinic)
const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.startsWith('PG')&&!k.startsWith('ARAMA_')&&k!=='NODE_ENV'))
const pgCmd=(name,args)=>execFileSync(join(resolve(bin),name),args,{env,encoding:'utf8',stdio:['ignore','pipe','pipe']})
assert.match(pgCmd('postgres',['--version']),/PostgreSQL\) 17\./)
const dir=await mkdtemp(join(tmpdir(),'arama-dev-fixture-')),data=join(dir,'pgdata')
const pwd=Object.fromEntries(['admin','migrator','identity','tenant','probe'].map(x=>[x,randomBytes(24).toString('hex')]))
const roles={admin:'arama_local_admin',migrator:'arama_migrator',identity:'arama_identity_runtime',tenant:'arama_tenant_runtime',probe:'arama_probe'}
const pepper=randomBytes(32).toString('hex')
const url=(r,p,db='arama_test')=>'postgresql://'+roles[r]+':'+pwd[r]+'@127.0.0.1:'+p+'/'+db
let started=false,native,web,front
async function freePort(){
 const s=tcpServer();await new Promise((res,rej)=>{s.once('error',rej);s.listen(0,'127.0.0.1',res)})
 const p=s.address().port;await new Promise(res=>s.close(res));return p
}
async function db(r,p,fn,dbname){
 const c=new pg.Client({connectionString:url(r,p,dbname),connectionTimeoutMillis:3000,statement_timeout:30000,...(r==='migrator'?{options:'-c role=arama_migration_owner -c search_path=arama,pg_catalog'}:{})})
 try{await c.connect();return await fn(c)}finally{await c.end()}
}
async function seed(p){
 return db('migrator',p,async c=>{
  const q=(s,args=[])=>c.query(s,args),ins=async(s,args=[]) => (await q(s+' RETURNING id',args)).rows[0].id
  async function account(name,recipient,practitioner=false){
   const person=await ins("INSERT INTO person(display_name,identity_state) VALUES($1,'verified')",[name])
   const account=await ins("INSERT INTO account(person_id,state) VALUES($1,'active')",[person])
   const hash=Buffer.from(digest(pepper,'recipient',recipient),'hex')
   const contact=await ins("INSERT INTO contact_point(person_id,kind,value_ciphertext,lookup_digest,verified_at,purpose) VALUES($1,'phone',$2,$3,now(),'synthetic')",[person,randomBytes(32),hash])
   await ins("INSERT INTO credential(account_id,contact_point_id,login_digest,verified_at) VALUES($1,$2,$3,now())",[account,contact,hash])
   const profile=practitioner?await ins("INSERT INTO practitioner_profile(person_id,profession,professional_state) VALUES($1,'occupational_therapy','verified')",[person]):undefined
   return {person,account,profile}
  }
  const t=await account('Synthetic therapist','fixture-dev-therapist',true),m=await account('Synthetic clinic manager','fixture-dev-clinic')
  const operator=await account('Synthetic independent operator','fixture-dev-operator')
  await ins("INSERT INTO actor_context(account_id,role) VALUES($1,'O')",[operator.account])
  for(const [kind,allow] of [['clinic',true],['therapist',false]]){
   const applicant=await account('Synthetic '+kind+' applicant','fixture-dev-'+kind+'-applicant')
   const pending=await ins("INSERT INTO onboarding_request(account_id,kind,name,timezone) VALUES($1,$2,$3,'Asia/Tehran')",[applicant.account,kind,'Synthetic '+kind+' onboarding'])
   await ins("INSERT INTO synthetic_approval(purpose,target_id,subject_id,reviewer_id,allow,expires_at) VALUES('onboarding',$1,$2,$3,$4,now()+interval '1 day')",[pending,applicant.account,operator.account,allow])
  }
  if(smoke){
   // Separate synthetic contact on the same account so the web and native
   // challenges never circumvent the server's per-recipient 30-second limit.
   const hash=Buffer.from(digest(pepper,'recipient','fixture-dev-native-smoke'),'hex')
   const contact=await ins("INSERT INTO contact_point(person_id,kind,value_ciphertext,lookup_digest,verified_at,purpose) VALUES($1,'phone',$2,$3,now(),'synthetic')",[t.person,randomBytes(32),hash])
   await ins("INSERT INTO credential(account_id,contact_point_id,login_digest,verified_at) VALUES($1,$2,$3,now())",[t.account,contact,hash])
  }
  const actions=['workspace.read','membership.read','patient.identity.read','patient.record.search','patient.record.create','patient.record.update','service.read','practitioner.profile.read','schedule.agenda.read','schedule.availability.preview','schedule.shift.read','appointment.create','appointment.confirm','appointment.cancel_scope','appointment.reschedule_scope','booking_request.read','booking_request.decide']
  const finance=['finance.price.manage','finance.price.preview','finance.charge.read','finance.movement.receive','finance.movement.refund','finance.movement.correct','finance.receipt.read','finance.cash.summary','finance.cash.close']
  const therapy=['care.case.create','care.case.clinical.read','clinical.goal.manage','plan.draft.write','plan.publish_renew_end','plan.published.read','occurrence.outcome.read','clinical.progress.read','clinical.note.read','clinical.note.write','exercise.catalog.read','exercise.personal.write','appointment.clinical.start','appointment.clinical.complete','conversation.read','conversation.send','message.read_mark','reminder.manage']
  const fixtures=[]
  for(const [kind,owner,patientName,recipient,serviceName,hour] of [
    ['clinic',m,'Synthetic clinic patient','fixture-dev-clinic-patient','Synthetic clinic session',9],
    ['private_practice',t,'Synthetic private patient','fixture-dev-private-patient','Synthetic private session',11]
  ]){
   const patient=await account(patientName,recipient),subject=await ins("INSERT INTO patient_subject(person_id,identity_state) VALUES($1,'verified')",[patient.person])
   const w=await ins("INSERT INTO workspace(kind,name,owner_account_id,state) VALUES($1,$2,$3,'active')",[kind,kind==='clinic'?'Synthetic clinic':'Synthetic private practice',owner.account])
   const site=await ins("INSERT INTO site(workspace_id,name,timezone,location_type,state) VALUES($1,$2,'Asia/Tehran','physical','active')",[w,kind==='clinic'?'Synthetic clinic branch':'Synthetic private office'])
   async function member(who,role,grants){
    const member=await ins("INSERT INTO membership(workspace_id,account_id,state) VALUES($1,$2,'active')",[w,who.account])
    await q('INSERT INTO membership_scope(workspace_id,membership_id) VALUES($1,$2)',[w,member])
    for(const action of new Set(grants))await q('INSERT INTO permission_grant(workspace_id,membership_id,action_id,grantor_account_id) VALUES($1,$2,$3,$4)',[w,member,action,owner.account])
    const context=await ins("INSERT INTO actor_context(account_id,role,workspace_id,membership_id) VALUES($1,$2,$3,$4)",[who.account,role,w,member])
    return {member,context}
   }
   const tm=await member(t,'T',[...actions,...therapy,...(kind==='private_practice'?['workspace.configure','service.manage','schedule.private_block.manage',...finance]:[])])
   if(kind==='clinic')await member(m,'M',[...actions,...finance,'workspace.configure','service.manage','appointment.arrival.record'])
   const record=await ins("INSERT INTO patient_record(workspace_id,subject_id,display_name,search_key,created_by,state) VALUES($1,$2,$3,$4,$5,'active')",[w,subject,patientName,patientName.toLowerCase(),owner.account])
   await q("INSERT INTO patient_site_access(workspace_id,record_id,site_id,reason) VALUES($1,$2,$3,'registration')",[w,record,site])
   const care=await ins("INSERT INTO care_case(workspace_id,record_id,category,state,opened_on) VALUES($1,$2,'Synthetic OT','active',current_date)",[w,record])
   await q("INSERT INTO care_team_assignment(workspace_id,case_id,membership_id,practitioner_id,actions,grantor_id) VALUES($1,$2,$3,$4,$5,$6)",[w,care,tm.member,t.profile,therapy,owner.account])
   const grant=await ins("INSERT INTO patient_access_grant(account_id,subject_id,kind,evidence_ref) VALUES($1,$2,'self','synthetic fixture only')",[patient.account,subject])
   for(const action of ['patient.identity.read','schedule.agenda.read','booking_request.create','booking_request.read','booking_request.withdraw','plan.published.read','occurrence.outcome.read','occurrence.outcome.report','clinical.progress.read','conversation.read','conversation.send','message.read_mark','reminder.manage'])
    await q('INSERT INTO patient_grant_scope(workspace_id,grant_id,subject_id,record_id,action_id) VALUES($1,$2,$3,$4,$5)',[w,grant,subject,record,action])
   await ins("INSERT INTO actor_context(account_id,role,workspace_id,record_id,patient_grant_id) VALUES($1,'P',$2,$3,$4)",[patient.account,w,record,grant])
   const service=await ins("INSERT INTO service_offering(workspace_id,name,category,duration_minutes,modality) VALUES($1,$2,'OT',ARRAY[45],'in_person')",[w,serviceName])
   await q('INSERT INTO site_service(workspace_id,service_id,site_id) VALUES($1,$2,$3)',[w,service,site])
   await q('INSERT INTO service_provider_assignment(workspace_id,service_id,site_id,membership_id,practitioner_id) VALUES($1,$2,$3,$4,$5)',[w,service,site,tm.member,t.profile])
   await q("INSERT INTO synthetic_finance_policy(workspace_id,site_id,policy_ref,currency,enabled,max_discount_bps,allow_refund,allow_correction,allow_close) VALUES($1,$2,'synthetic-fin-v1','IRR',true,0,true,true,true)",[w,site])
   await q("INSERT INTO price_rule_version(workspace_id,site_id,service_id,duration_minutes,amount_minor,currency,policy_ref,state) VALUES($1,$2,$3,45,100000,'IRR','synthetic-fin-v1','approved')",[w,site,service])
   await q("INSERT INTO synthetic_checkout_terms(workspace_id,site_id,service_id,mode,deposit_minor) VALUES($1,$2,$3,$4,$5)",[w,site,service,kind==='clinic'?'full':'deposit',kind==='clinic'?0:30000])
   if(kind==='clinic'){
    const shiftDay=new Date(Date.now()+3*86400000).toISOString().slice(0,10)
    await q("INSERT INTO shift_rule(workspace_id,site_id,practitioner_id,weekday,local_start,local_end,effective_from,effective_to) VALUES($1,$2,$3,extract(isodow from $4::date)::smallint,'13:00','16:00',$4,$4)",[w,site,t.profile,shiftDay])
   }
   const day=new Date(Date.now()+2*86400000).toISOString().slice(0,10)
   const starts=day+'T'+String(hour).padStart(2,'0')+':00:00+03:30'
   const ap=await ins("INSERT INTO appointment(workspace_id,site_id,record_id,subject_id,service_id,practitioner_id,service_name_snapshot,modality,starts_at,ends_at,timezone,local_date,state) VALUES($1,$2,$3,$4,$5,$6,$7,'in_person',$8::timestamptz,$8::timestamptz+interval '45 minutes','Asia/Tehran',$9,'scheduled')",[w,site,record,subject,service,t.profile,serviceName,starts,day])
   // Seed the capacity ledger for the known fixture slot (no real bookings).
   for(const [column,id] of [['practitioner_id',t.profile],['subject_id',subject]]){
    await q('INSERT INTO resource_guard('+column+') VALUES($1) ON CONFLICT DO NOTHING',[id])
    await q("INSERT INTO occupancy(guard_id,appointment_id,occupied) SELECT id,$2,tstzrange($3::timestamptz,$3::timestamptz+interval '45 minutes','[)') FROM resource_guard WHERE "+column+'=$1',[id,ap,starts])
   }
   if(kind==='clinic')await q("INSERT INTO visit_charge(workspace_id,appointment_id,site_id,currency,service_name_snapshot,duration_minutes_snapshot,state) VALUES($1,$2,$3,'IRR',$4,45,'needs_policy')",[w,ap,site,serviceName])
   fixtures.push({kind,recipient,serviceName,ap})
  }
  return fixtures
 })
}
const inbox=new Map()
let stage='init'
try{
 const p=await freePort(),pw=join(dir,'pw');await writeFile(pw,pwd.admin+'\n',{mode:0o600})
 pgCmd('initdb',['-D',data,'-U',roles.admin,'--pwfile='+pw,'--auth=scram-sha-256','--no-locale','--encoding=UTF8']);await rm(pw)
 started=true;pgCmd('pg_ctl',['-D',data,'-l',join(dir,'pg.log'),'-o','-h 127.0.0.1 -p '+p+' -c unix_socket_directories=','-w','start'])
 stage='bootstrap'
 await db('admin',p,c=>c.query('CREATE DATABASE arama_test'),'postgres')
 await db('admin',p,async c=>{
  await c.query("CREATE ROLE arama_probe LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '"+pwd.probe+"'; REVOKE ALL ON DATABASE arama_test FROM PUBLIC; GRANT CONNECT ON DATABASE arama_test TO arama_probe; REVOKE ALL ON SCHEMA public FROM PUBLIC; ALTER ROLE arama_probe SET default_transaction_read_only=on;")
  for(const f of ['bootstrap-migrations.sql','bootstrap-iam.sql','bootstrap-worker.sql'])await c.query(await readFile(join(repo,'infra/postgres',f),'utf8'))
  for(const r of ['migrator','identity','tenant'])await c.query("ALTER ROLE "+roles[r]+" LOGIN PASSWORD '"+pwd[r]+"'")
 })
 stage='migrate';await runMigrations({ARAMA_ENV:'test',ARAMA_MIGRATION_URL:url('migrator',p)})
 stage='seed';const fixtures=await seed(p)
 const base={ARAMA_ENV:'test',ARAMA_HTTP_PORT:'0',ARAMA_DB_TIMEOUT_MS:'10000',ARAMA_DATABASE_URL:url('probe',p),ARAMA_IDENTITY_URL:url('identity',p),ARAMA_TENANT_URL:url('tenant',p),ARAMA_AUTH_PEPPER:pepper}
 const delivery={async send(recipient,code){
  if(!['fixture-dev-clinic','fixture-dev-therapist','fixture-dev-operator','fixture-dev-clinic-applicant','fixture-dev-therapist-applicant',...(smoke?['fixture-dev-native-smoke']:[]),...fixtures.map(f=>f.recipient)].includes(recipient))return
  inbox.set(recipient,code);if(!smoke)console.log('LOCAL fixture OTP:',recipient,code)
 }}
 stage='api';native=await createApi(loadConfig(base),undefined,delivery)
 await native.app.listen(smoke?0:3100,'127.0.0.1')
 const keyFile=join(dir,'local.key'),certFile=join(dir,'local.crt')
 execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=127.0.0.1','-addext','subjectAltName=IP:127.0.0.1','-keyout',keyFile,'-out',certFile],{stdio:'ignore'})
 const key=await readFile(keyFile),cert=await readFile(certFile),frontPort=smoke?await freePort():3443,origin='https://127.0.0.1:'+frontPort
 web=await createApi(loadConfig({...base,ARAMA_WEB_ORIGIN:origin,ARAMA_WEB_TLS_KEY_FILE:keyFile,ARAMA_WEB_TLS_CERT_FILE:certFile}),undefined,delivery)
 await web.app.listen(0,'127.0.0.1')
 const upstream=web.app.getHttpServer().address().port
 // TLS on both hops; preserve exact origin/host. No proxy to arbitrary destinations.
 front=createServer({key,cert,minVersion:'TLSv1.2'},async(req,res)=>{
  res.setHeader('cache-control','no-store');res.setHeader('x-content-type-options','nosniff');res.setHeader('referrer-policy','no-referrer')
  try{
   const u=new URL(req.url,origin)
   if(req.headers.host!==new URL(origin).host||u.origin!==origin){res.writeHead(403).end();return}
   if(u.pathname.startsWith('/v1/')||u.pathname.startsWith('/health/')){
    const headers={...req.headers};delete headers.connection;delete headers['transfer-encoding']
    const proxy=request({hostname:'127.0.0.1',port:upstream,path:u.pathname+u.search,method:req.method,ca:cert,headers,timeout:20000},r=>{
     res.writeHead(r.statusCode,r.headers);r.pipe(res)
    })
    proxy.on('timeout',()=>proxy.destroy());proxy.on('error',()=>{if(!res.headersSent)res.writeHead(503);res.end()});req.on('aborted',()=>proxy.destroy());req.pipe(proxy);return
   }
   if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405).end();return}
   if(u.pathname==='/'){res.writeHead(200,{'content-type':'text/html; charset=utf-8'}).end('<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><title>آراما آزمایشی</title><h1>آراما – محیط محلی آزمایشی</h1><p>فقط حساب ساختگی. برای هر نقش مرورگر یا پروفایل جدا باز کنید.</p><ul><li><a href="/patient/?arama=synthetic">بیمار</a></li><li><a href="/therapist/?arama=synthetic">کاردرمانگر</a></li><li><a href="/clinic/?arama=synthetic">کلینیک</a></li><li><a href="/operator/?arama=synthetic">پنل داخلی اپراتور (فقط آزمایشی)</a></li></ul></html>');return}
   let file=files[u.pathname]
   if(!file&&(/^(\/_expo\/static\/|\/assets\/)/.test(u.pathname))){
    const candidate=await realpath(resolve(clinicRoot,'.'+decodeURIComponent(u.pathname)))
    if(candidate.startsWith(clinicRoot+sep))file=candidate
   }
   const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.ttf':'font/ttf','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.svg':'image/svg+xml','.woff2':'font/woff2'}[extname(file||'')]
   if(!file||!mime){res.writeHead(404).end();return}
   res.writeHead(200,{'content-type':mime}).end(req.method==='HEAD'?undefined:await readFile(file))
  }catch{if(!res.headersSent)res.writeHead(404);res.end()}
 })
 await new Promise((res,rej)=>{front.once('error',rej);front.listen(frontPort,'127.0.0.1',res)})
 console.log('Synthetic local UI: '+origin+' / Native API: http://127.0.0.1:'+native.app.getHttpServer().address().port)
 if(smoke){
  stage='native HTTP smoke'
  const nativeOrigin='http://127.0.0.1:'+native.app.getHttpServer().address().port
  const nativeCall=async(path,payload,token)=>{
   const r=await fetch(nativeOrigin+'/v1'+path,{method:payload===undefined?'GET':'POST',headers:{...(payload===undefined?{}:{'content-type':'application/json'}),...(token?{authorization:'Bearer '+token}:{})},...(payload===undefined?{}:{body:JSON.stringify(payload)}),signal:AbortSignal.timeout(10000)})
   assert.equal(r.status,200);return r.json()
  }
  const ch=await nativeCall('/auth/challenges',{recipient:'fixture-dev-native-smoke',purpose:'login'})
  const pair=await nativeCall('/auth/challenges/'+ch.challengeId+'/verify',{code:inbox.get('fixture-dev-native-smoke'),deviceLabel:'Synthetic launcher native transport'})
  const contexts=await nativeCall('/me/contexts',undefined,pair.accessToken)
  assert.equal(contexts.items.filter(x=>x.role==='T').length,2)
  console.log('Native loopback HTTP fixture login + two therapist contexts PASS (not device)')
  stage='browser smoke'
  const {chromium}=await import('playwright')
  const browser=await chromium.launch({executablePath:process.env.ARAMA_TEST_BROWSER_BINARY||undefined,headless:true,args:['--disable-background-networking']})
  try{
   const opBrowser=await browser.newContext({ignoreHTTPSErrors:true,serviceWorkers:'block'})
   try{
    await opBrowser.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
    const page=await opBrowser.newPage(),recipient='fixture-dev-operator'
    await page.goto(origin+'/operator/?arama=synthetic')
    await page.getByLabel('شناسه آزمایشی').fill(recipient)
    await page.getByRole('button',{name:'دریافت کد آزمایشی'}).click()
    await page.getByLabel('کد یک‌بارمصرف').waitFor();await page.getByLabel('کد یک‌بارمصرف').fill(inbox.get(recipient))
    await page.getByRole('button',{name:'ورود',exact:true}).click()
    await page.getByRole('button',{name:/Synthetic independent operator/}).click()
    await page.getByRole('button',{name:'دریافت صف ثبت‌نام'}).click()
    await page.getByText('Synthetic clinic onboarding · کلینیک',{exact:true}).waitFor()
    await page.getByText('Synthetic therapist onboarding · کاردرمانگر',{exact:true}).waitFor()
    await page.getByRole('heading',{name:'Synthetic clinic onboarding · کلینیک'}).locator('..').getByLabel('دلیل تصمیم آزمایشی').fill('Synthetic review')
    await page.getByRole('button',{name:'مرور تأیید ثبت‌نام',exact:true}).click()
    await page.getByRole('button',{name:'تأیید و ثبت تصمیم',exact:true}).click()
    await page.getByText('درخواست ثبت‌نام آزمایشی تأیید شد؛ فهرست را تازه کنید.',{exact:true}).waitFor()
    await page.getByRole('button',{name:'دریافت صف ثبت‌نام'}).click()
    await page.getByText('Synthetic therapist onboarding · کاردرمانگر',{exact:true}).waitFor()
    assert.equal(await page.getByText('Synthetic clinic onboarding · کلینیک',{exact:true}).count(),0)
    console.log('Independent operator real HTTPS + PG approval fixture PASS')
   }finally{await opBrowser.close()}
   if(!operatorOnly)for(const [app,recipient,label,expected,forbidden] of [
    ['therapist','fixture-dev-therapist','Synthetic therapist','Synthetic private session','Synthetic clinic session'],
    ['patient','fixture-dev-private-patient','Synthetic private patient','Synthetic private session','Synthetic clinic session'],
    ['patient','fixture-dev-clinic-patient','Synthetic clinic patient','Synthetic clinic session','Synthetic private session'],
    ['clinic','fixture-dev-clinic','Synthetic clinic manager','Synthetic clinic session','Synthetic private session']
   ]){
    const ctx=await browser.newContext({ignoreHTTPSErrors:true,serviceWorkers:'block'})
    // Only the exact fixture loopback origin is accessible in this browser run.
    await ctx.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
    const page=await ctx.newPage();await page.goto(origin+'/'+app+'/?arama=synthetic')
    await page.getByLabel('شناسه آزمایشی').fill(recipient)
    await page.getByRole('button',{name:'دریافت کد آزمایشی'}).click()
    await page.getByLabel('کد یک‌بارمصرف').waitFor();await page.getByLabel('کد یک‌بارمصرف').fill(inbox.get(recipient))
    await page.getByRole('button',{name:'ورود',exact:true}).click()
    await page.getByText(label,{exact:true}).first().waitFor()
    const selector=app==='therapist'?/Synthetic private practice/:app==='clinic'?/Synthetic clinic/:label
    // Patient contexts are labeled by their record; staff contexts by workspace.
    const select=page.getByRole('button',{name:selector}).first()
    await select.click()
    await page.getByRole('button',{name:'دریافت خلاصه امروز'}).click()
    await page.getByText(/خلاصه سرور · نوبت‌ها در بازه/).waitFor()
    const metric=page.getByText('نوبت‌های بازه',{exact:true}).locator('..')
    await metric.getByText('1',{exact:true}).waitFor()
    await page.getByRole('button',{name:'دریافت تقویم'}).click()
    await page.getByText(new RegExp('نوبت '+expected)).waitFor()
    assert.equal(await page.getByText(new RegExp('نوبت '+forbidden)).count(),0)
    // Deliver exactly one original request to the actual fixture API, then lose the
    // response before the browser can see it. Reload and explicitly reconcile the key.
    let originalCalls=0
    const pattern=app==='patient'?/\/v1\/checkout-intents\/[^/]+\/simulate$/:/\/v1\/appointments\/[^/]+\/confirm$/
    let delivered
    const deliveryDone=new Promise(resolve=>{delivered=resolve})
    await page.route(pattern,async route=>{
      originalCalls++
      try {
        const response=await route.fetch({maxRetries:0})
        await route.abort('failed')
        delivered(response.status())
      }catch{await route.abort('failed').catch(()=>{});delivered(0)}
    })
    const recoverAfterReload=async()=>{
      let timer
      try{
        const status=await Promise.race([deliveryDone,new Promise(resolve=>{timer=setTimeout(()=>resolve(0),20000)})])
        assert.equal(status,200,'Original request did not commit')
      }finally{clearTimeout(timer)}
      await page.reload()
      await page.getByRole('button',{name:'بررسی نتیجه و بستن کلید قبلی'}).waitFor()
      assert.equal(await page.getByRole('button',{name:'پیگیری همان درخواست'}).count(),0,'Payload must not survive reload')
      assert.equal(await page.getByRole('button',{name:'تأیید نوبت',exact:true}).count(),0)
      await page.getByRole('button',{name:'بررسی نتیجه و بستن کلید قبلی'}).click()
      await page.getByText('سرور ثبت عملیات قبلی را تأیید کرد؛ اطلاعات را دوباره دریافت کنید.',{exact:true}).waitFor()
      assert.equal(originalCalls,1)
      await page.getByRole('button',{name:'دریافت تقویم'}).click()
      await page.getByText(new RegExp('نوبت '+expected)).waitFor()
    }
    if(app==='patient'){
     await ctx.setOffline(true)
     await page.getByText('ارتباط قطع است؛ داده‌ها پنهان شده‌اند. هیچ درخواست جدیدی ارسال نمی‌شود.',{exact:true}).waitFor()
     assert.equal(await page.getByText(new RegExp('نوبت '+expected)).count(),0)
     await ctx.setOffline(false)
     await page.getByRole('button',{name:'دریافت تقویم'}).click()
     await page.getByText(new RegExp('نوبت '+expected)).waitFor()
     await page.getByRole('button',{name:'هزینه و پرداخت این نوبت'}).click()
     await page.getByRole('button',{name:'ایجاد درخواست پرداخت آزمایشی'}).click()
     await page.getByRole('button',{name:'شبیه‌سازی موفقیت پرداخت'}).click()
     await recoverAfterReload()
     await page.getByRole('button',{name:'هزینه و پرداخت این نوبت'}).click()
     await page.getByRole('button',{name:'رسیدهای آنلاین آزمایشی'}).click()
     await page.getByText(/رسید آنلاین نمونه/).waitFor()
     assert.equal(await page.getByText(/رسید آنلاین نمونه/).count(),1)
     await page.getByRole('button',{name:'امروز',exact:true}).click()
     await page.getByRole('button',{name:'تمرین‌های امروز',exact:true}).click()
     if(recipient==='fixture-dev-private-patient'){
      await page.getByRole('button',{name:/Synthetic connected plan/}).click()
      await page.getByText(/Synthetic connected exercise ·/).first().waitFor()
      await page.getByText(/Synthetic connected exercise ·/).first().waitFor()
      // Only the local current-day occurrence has write controls.
      await page.getByRole('button',{name:'ثبت: مستقل',exact:true}).click()
      await page.getByText('نتیجه تمرین از سرور ثبت شد.',{exact:true}).waitFor()
      await page.getByRole('button',{name:'تازه‌کردن تمرین‌های امروز'}).click()
      await page.getByText(/نتیجه: مستقل/).waitFor()
      await page.getByRole('button',{name:'روند پیشرفت',exact:true}).click()
      await page.getByRole('button',{name:'خلاصه پیشرفت'}).click()
      await page.getByText(/گزارش‌شده: 1/).waitFor()
     }else await page.getByText('برنامه منتشرشده‌ای وجود ندارد.',{exact:true}).waitFor()

    }else if(app==='therapist'){
     await page.getByRole('button',{name:'تأیید نوبت',exact:true}).click()
     await recoverAfterReload()
     await page.getByText(/تأیید شده/).first().waitFor()
     await page.getByRole('button',{name:'پرونده مراجع',exact:true}).click()
     await page.getByText('پرونده: Synthetic private patient',{exact:true}).waitFor()
     await page.getByRole('button',{name:'پرونده‌های درمانی مجاز',exact:true}).click()
     await page.getByRole('button',{name:/Synthetic OT ·/}).click()
     await page.getByRole('button',{name:'بانک تمرین',exact:true}).click()
     await page.getByLabel('عنوان تمرین').fill('Synthetic connected exercise')
     await page.getByLabel('دسته تمرین').fill('OT')
     await page.getByLabel('دستور تمرین آزمایشی').fill('Synthetic placeholder instruction')
     await page.getByRole('button',{name:'ثبت تمرین',exact:true}).click()
     await page.getByText('تمرین ایجاد شد؛ بانک تمرین را تازه کنید.',{exact:true}).waitFor()
     await page.getByRole('button',{name:'بانک تمرین',exact:true}).click()
     const localToday=new Date(Date.now()+3.5*3600000).toISOString().slice(0,10)
     const end=new Date(Date.parse(localToday+'T00:00:00Z')+2*86400000).toISOString().slice(0,10)
     await page.getByLabel('عنوان برنامه').fill('Synthetic connected plan')
     await page.getByLabel('شروع برنامه YYYY-MM-DD').fill(localToday)
     await page.getByLabel('پایان برنامه YYYY-MM-DD').fill(end)
     await page.getByLabel('روزها ISO: 1 دوشنبه تا 7 یکشنبه، با کاما').fill('1,2,3,4,5,6,7')
     await page.getByRole('button',{name:'ساخت برنامه با Synthetic connected exercise',exact:true}).click()
     await page.getByText('پیش‌نویس ذخیره شد؛ منتشر نشده است.',{exact:true}).waitFor()
     await page.getByLabel('تاریخ موثر انتشار YYYY-MM-DD').fill(localToday)
     await page.getByRole('button',{name:'انتشار برنامه در سرور',exact:true}).click()
     await page.getByText('برنامه از سرور منتشر شد.',{exact:true}).waitFor()
     await page.getByRole('button',{name:/Synthetic clinic —/}).click()
     await page.getByRole('button',{name:'دریافت تقویم'}).click()
     await page.getByText(/نوبت Synthetic clinic session/).waitFor()
     assert.equal(await page.getByText(/نوبت Synthetic private session/).count(),0)
    }else{
     await page.getByRole('button',{name:'تأیید نوبت',exact:true}).click()
     await recoverAfterReload()
     await page.getByText(/تأیید شده/).first().waitFor()
     await page.getByRole('button',{name:'پرونده مراجع',exact:true}).click()
     await page.getByText('پرونده: Synthetic clinic patient',{exact:true}).waitFor()
     assert.equal(await page.getByRole('button',{name:'پرونده‌های درمانی مجاز'}).count(),0)
     await page.getByRole('button',{name:'مراجعان این شعبه',exact:true}).click()
     await page.getByRole('button',{name:'Synthetic clinic patient',exact:true}).waitFor()
     assert.equal(await page.getByRole('button',{name:'Synthetic private patient',exact:true}).count(),0)
     await page.getByRole('button',{name:'صندوق و پرداخت',exact:true}).click()
     await page.getByRole('button',{name:'خلاصه دریافتی',exact:true}).click()
     await page.getByText('جمع دریافتی و بازپرداخت نمونه',{exact:true}).waitFor()
     let bookingWrites=0
     page.on('request',req=>{if(req.method()==='POST'&&new URL(req.url()).pathname==='/v1/appointments')bookingWrites++})
     await page.getByRole('button',{name:'رزرو نوبت',exact:true}).click()
     await page.getByRole('button',{name:'شروع رزرو نوبت',exact:true}).click()
     await page.getByRole('button',{name:'Synthetic clinic branch',exact:true}).click()
     await page.getByRole('button',{name:'Synthetic clinic patient',exact:true}).click()
     await page.getByRole('button',{name:'Synthetic clinic session',exact:true}).click()
     await page.getByRole('button',{name:/بررسی زمان آزاد/}).first().click()
     await page.getByRole('button',{name:/13:00 تا 13:45/}).first().click()
     await page.getByText('مرور نهایی رزرو',{exact:true}).waitFor()
     assert.equal(bookingWrites,0)
     await page.getByRole('button',{name:'ثبت نهایی نوبت',exact:true}).click()
     await page.getByText('نوبت ثبت شد',{exact:true}).waitFor()
     assert.equal(bookingWrites,1)
     await page.getByRole('button',{name:'هزینه و پرداخت نوبت جدید',exact:true}).click()
     await page.getByText('صورتحساب Synthetic clinic',{exact:true}).waitFor()
     const localToday=new Date(Date.now()+3.5*3600000).toISOString().slice(0,10)
     await page.getByLabel('مبلغ ریال (اختیاری برای آنلاین)').fill('10000')
     await page.getByLabel('تاریخ کاری شعبه YYYY-MM-DD').fill(localToday)
     await page.getByRole('button',{name:'ثبت نقدی نمونه',exact:true}).click()
     await page.getByText(/رسید ثبت‌شده/).waitFor()
     let movementWrites=0
     page.on('request',req=>{if(req.method()==='POST'&&/\/charges\/[^/]+\/(refunds|corrections)$/.test(new URL(req.url()).pathname))movementWrites++})
     await page.getByRole('button',{name:'به‌روزرسانی صورتحساب و رسیدها',exact:true}).click()
     await page.getByLabel('مبلغ تغییر رسید (ریال)').fill('۲۰۰۰')
     await page.getByLabel('دلیل تغییر رسید').fill('Synthetic refund')
     await page.getByRole('button',{name:'مرور بازپرداخت',exact:true}).click()
     await page.getByText('مرور نهایی بازپرداخت',{exact:true}).waitFor()
     assert.equal(movementWrites,0)
     await page.getByRole('button',{name:'بازگشت و اصلاح مبلغ',exact:true}).click()
     await page.getByRole('button',{name:'مرور بازپرداخت',exact:true}).click()
     await page.getByRole('button',{name:'ثبت نهایی بازپرداخت آزمایشی',exact:true}).click()
     await page.getByText('بازپرداخت حضوری آزمایشی ثبت شد.',{exact:true}).waitFor()
     assert.equal(movementWrites,1)
     await page.getByRole('button',{name:'به‌روزرسانی صورتحساب و رسیدها',exact:true}).click()
     await page.getByLabel('مبلغ تغییر رسید (ریال)').fill('1000')
     await page.getByLabel('دلیل تغییر رسید').fill('Synthetic receipt decrease')
     await page.getByRole('button',{name:'مرور اصلاح کاهشی',exact:true}).click()
     await page.getByText('مرور نهایی اصلاح کاهشی',{exact:true}).waitFor()
     assert.equal(movementWrites,1)
     await page.getByRole('button',{name:'ثبت نهایی اصلاح کاهشی آزمایشی',exact:true}).click()
     await page.getByText('اصلاح رسید حضوری آزمایشی ثبت شد.',{exact:true}).waitFor()
     assert.equal(movementWrites,2)
     await page.getByLabel('تاریخ کاری YYYY-MM-DD').fill(localToday)
     await page.getByRole('button',{name:'دریافت صندوق',exact:true}).click()
     await page.getByLabel('نقد واقعی نمونه').fill('6000')
     await page.getByLabel('کارت واقعی نمونه').fill('0')
     await page.getByLabel('دلیل اختلاف').fill('Synthetic count discrepancy')
     await page.getByRole('button',{name:'مرور بستن صندوق',exact:true}).click()
     await page.getByText('مرور نهایی بستن صندوق',{exact:true}).waitFor()
     await page.getByText('-1000',{exact:true}).waitFor()
     await page.getByRole('button',{name:'بستن نهایی صندوق',exact:true}).click()
     await page.getByText('صندوق آزمایشی بسته شد.',{exact:true}).waitFor()
     await page.getByText('بسته‌شده',{exact:true}).waitFor()
     await page.getByRole('button',{name:'رسیدهای همین صندوق',exact:true}).click()
     await page.getByText('دفتر حضوری فقط خواندنی',{exact:true}).waitFor()
     assert.equal(await page.getByText(/^رسید صندوق SYN-/).count(),3)
    }
    await page.getByRole('button',{name:'خروج',exact:true}).click()
    await page.getByLabel('شناسه آزمایشی').waitFor()
    await ctx.close()
    console.log(app+' / '+recipient+' real HTTPS + PG fixture PASS')
   }
  }finally{await browser.close()}
 }else{
  console.log('Use only fixture-dev-{therapist,clinic,clinic-patient,private-patient,operator,clinic-applicant,therapist-applicant}; OTPs appear in this terminal. Local TLS cert: '+certFile+'; inspect/trust only for this fixture. Ctrl+C cleans up.')
  await new Promise(res=>{process.once('SIGINT',res);process.once('SIGTERM',res)})
 }
}catch(e){
 // Never echo connection strings, credentials, commands or arbitrary database error text.
 console.error('Synthetic launcher failed at '+stage+' ('+(e?.code??e?.name??'unknown')+').')
 if(stage==='browser smoke')console.error(String(e?.message||'').slice(0,550))
 process.exitCode=1
}finally{
 if(front)await new Promise(res=>{front.close(res);front.closeAllConnections()})
 await Promise.all([web?.close(),native?.close()])
 if(started){try{pgCmd('pg_ctl',['-D',data,'-m','fast','-w','stop']);started=false}catch{console.error('Could not confirm generated cluster stopped: '+dir);process.exitCode=1}}
 if(!started)await rm(dir,{recursive:true,force:true})
}
