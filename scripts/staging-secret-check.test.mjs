import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync,spawnSync} from 'node:child_process'
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

const scanner=fileURLToPath(new URL('./staging-secret-check.mjs',import.meta.url))
test('B08-06c history guard detects a removed synthetic credential and a historical forbidden path without exposing either',()=>{
 const dir=mkdtempSync(join(tmpdir(),'arama-secret-fixture-'))
 try{
  const git=(...args)=>execFileSync('git',args,{cwd:dir,stdio:'pipe'})
  git('init','-q','-b','main');git('config','user.name','Synthetic fixture');git('config','user.email','fixture@example.invalid')
  const dummy='gh'+'p_'+'Z'.repeat(36)
  const forbidden='fixture'+'.key'
  writeFileSync(join(dir,'credential.txt'),dummy);writeFileSync(join(dir,forbidden),'synthetic')
  git('add','.');git('commit','-qm','synthetic history')
  git('rm','-q','credential.txt',forbidden);writeFileSync(join(dir,'safe.txt'),'fixture only')
  git('add','.');git('commit','-qm','removed fixture')
  const run=(...args)=>spawnSync(process.execPath,[scanner,...args],{cwd:dir,encoding:'utf8'})
  assert.equal(run().status,0)
  const history=run('--history'),output=history.stdout+history.stderr
  assert.equal(history.status,1);assert.match(output,/github-token/);assert.match(output,/private-key-backup-or-release-file/)
  assert.match(output,/2 commits/);assert(!output.includes(dummy));assert(!output.includes(forbidden))
 }finally{rmSync(dir,{recursive:true,force:true})}
})
test('B08-06c history guard rejects shallow history rather than calling it complete',()=>{
 const dir=mkdtempSync(join(tmpdir(),'arama-shallow-fixture-'))
 try{
  const source=join(dir,'source'),clone=join(dir,'clone')
  execFileSync('git',['init','-q','-b','main',source],{stdio:'pipe'})
  const git=(...args)=>execFileSync('git',args,{cwd:source,stdio:'pipe'})
  git('config','user.name','Synthetic fixture');git('config','user.email','fixture@example.invalid')
  writeFileSync(join(source,'safe.txt'),'one');git('add','.');git('commit','-qm','first')
  writeFileSync(join(source,'safe.txt'),'two');git('commit','-qam','second')
  execFileSync('git',['clone','-q','--depth=1','file://'+source,clone],{stdio:'pipe'})
  const result=spawnSync(process.execPath,[scanner,'--history'],{cwd:clone,encoding:'utf8'})
  assert.equal(result.status,1);assert.match(result.stderr,/non-shallow/)
 }finally{rmSync(dir,{recursive:true,force:true})}
})
