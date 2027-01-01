// Optional G06 disposable PITR fixture. Called only with a caller-created, loopback test cluster.
// No production backup, key management, credentials or data are accepted as inputs/outputs.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import { access, appendFile, cp, mkdir, open, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { setTimeout as sleep } from 'node:timers/promises'

const available=async(path)=>{try{await access(path);return true}catch(error){if(error.code==='ENOENT')return false;throw error}}
const sha256Manifest='backup_manifest'
const safeDir=/^\/[a-zA-Z0-9_./-]+$/
async function waitUntil(check,label){
  const deadline=performance.now()+30000
  while(performance.now()<deadline){if(await check())return;await sleep(200)}
  throw Error(label)
}
function tar(args,env){execFileSync('tar',args,{env,stdio:['ignore','pipe','pipe']})}
async function decrypt(input,output,key,iv,tag){
  const d=createDecipheriv('aes-256-gcm',key,iv)
  d.setAuthTag(tag)
  try{await pipeline(createReadStream(input),d,createWriteStream(output,{flags:'wx',mode:0o600}))}
  catch(error){await rm(output,{force:true});throw error}
}
export async function rehearseEncryptedPitr({root,source,sourcePort,pgBin,env,adminName,adminPassword,port,start,stop,withClient,pgCommand}){
  // root and source are allocated by rehearse-recovery, not passed via CLI or user paths.
  assert(safeDir.test(root)&&source.startsWith(root+'/')&&safeDir.test(source),'Unsupported disposable directory path')
  for(const command of ['pg_basebackup','pg_verifybackup'])await access(join(pgBin,command))
  const staging=join(root,'pitr-staging'),base=join(staging,'base'),wal=join(staging,'wal')
  const plain=join(root,'pitr-input.tar'),ciphertext=join(root,'pitr-fixture.aead')
  const recovered=join(root,'pitr-recovered'),unsealed=join(root,'pitr-authenticated.tar')
  await mkdir(wal,{recursive:true,mode:0o700})
  // Atomic publish: archiver reports success only for an identical existing segment or finished copy.
  const archiveCommand=`if test -f "${wal}/%f"; then cmp -s "%p" "${wal}/%f"; else cp "%p" "${wal}/%f.tmp" && mv "${wal}/%f.tmp" "${wal}/%f"; fi`
  stop(source)
  await appendFile(join(source,'postgresql.conf'),`\narchive_mode = on\narchive_command = '${archiveCommand}'\n`)
  start(source,sourcePort)
  await withClient('admin',sourcePort,c=>c.query('CREATE SCHEMA rehearsal_pitr; REVOKE ALL ON SCHEMA rehearsal_pitr FROM PUBLIC; CREATE TABLE rehearsal_pitr.markers (marker text PRIMARY KEY)'))
  // Explicit password environment for the disposable replication connection only; never print it.
  execFileSync(join(pgBin,'pg_basebackup'),['-D',base,'-h','127.0.0.1','-p',String(sourcePort),'-U',adminName,'-w','-Fp','-X','stream','-c','fast','--manifest-checksums=SHA256'],{env:{...env,PGPASSWORD:adminPassword},stdio:['ignore','pipe','pipe']})
  await access(join(base,sha256Manifest))
  pgCommand('pg_verifybackup',[base])
  const segment=await withClient('admin',sourcePort,async c=>{
    await c.query("BEGIN; SET LOCAL synchronous_commit=on; INSERT INTO rehearsal_pitr.markers VALUES ('before-target'); COMMIT")
    await c.query("SELECT pg_create_restore_point('arama_fixture_target')")
    await c.query("BEGIN; SET LOCAL synchronous_commit=on; INSERT INTO rehearsal_pitr.markers VALUES ('after-target'); COMMIT")
    const {rows}=await c.query("SELECT pg_walfile_name(pg_current_wal_lsn()) AS segment")
    assert.match(rows[0].segment,/^[0-9A-F]{24}$/)
    await c.query('SELECT pg_switch_wal()')
    return rows[0].segment
  })
  await waitUntil(()=>available(join(wal,segment)),'Archived WAL segment missing')
  await withClient('admin',sourcePort,async c=>assert.equal((await c.query('SELECT count(*)::int AS n FROM rehearsal_pitr.markers')).rows[0].n,2))
  stop(source)
  // Transient plaintext files live only in the private disposable directory, with entirely synthetic data.
  // Seal the BASE AND archived WAL together; ephemeral random key/tag remain in process memory only.
  tar(['-C',staging,'-cf',plain,'base','wal'],env)
  const key=randomBytes(32),iv=randomBytes(12)
  try{
    const cipher=createCipheriv('aes-256-gcm',key,iv)
    await pipeline(createReadStream(plain),cipher,createWriteStream(ciphertext,{flags:'wx',mode:0o600}))
    const tag=cipher.getAuthTag()
    await rm(plain);await rm(staging,{recursive:true,force:true})
    assert.equal(await available(plain),false);assert.equal(await available(staging),false)
    // Corruption test: mutate exactly one ciphertext byte; no authenticated tar remains after rejection.
    const bad=join(root,'pitr-tampered.aead'),badOut=join(root,'pitr-tampered.tar')
    await cp(ciphertext,bad,{errorOnExist:true,force:false})
    const fd=await open(bad,'r+')
    try{const byte=Buffer.alloc(1);assert.equal((await fd.read(byte,0,1,0)).bytesRead,1);byte[0]^=1;await fd.write(byte,0,1,0)}
    finally{await fd.close()}
    await assert.rejects(()=>decrypt(bad,badOut,key,iv,tag),/authenticate|authentication/i)
    assert.equal(await available(badOut),false)
    await rm(bad)
    const begin=performance.now()
    // Verify GCM authentication before parsing or extracting the generated tar.
    await decrypt(ciphertext,unsealed,key,iv,tag)
    await mkdir(recovered,{mode:0o700})
    tar(['-C',recovered,'-xf',unsealed],env)
    await rm(unsealed)
    const data=join(recovered,'base'),archived=join(recovered,'wal')
    pgCommand('pg_verifybackup',[data])
    // Override the archived copy of source config. Recovery must stop/promote at the named target.
    await appendFile(join(data,'postgresql.auto.conf'),`\narchive_mode = off\nrestore_command = 'cp "${archived}/%f" "%p"'\nrecovery_target_name = 'arama_fixture_target'\nrecovery_target_action = 'promote'\n`)
    await writeFile(join(data,'recovery.signal'),'')
    let p=await port();while(p===sourcePort)p=await port()
    start(data,p)
    await waitUntil(async()=>{
      try{return await withClient('admin',p,async c=>(await c.query('SELECT NOT pg_is_in_recovery() AS promoted')).rows[0].promoted)}
      catch(error){if(['57P03','ECONNREFUSED','57P01'].includes(error.code))return false;throw error}
    },'PITR did not promote at target')
    await withClient('admin',p,async c=>{
      assert.deepEqual((await c.query('SELECT marker FROM rehearsal_pitr.markers ORDER BY marker')).rows,[{marker:'before-target'}])
      await c.query('DROP SCHEMA rehearsal_pitr CASCADE')
    })
    return {port:p,dir:data,elapsedMs:performance.now()-begin}
  }finally{key.fill(0)}
}
