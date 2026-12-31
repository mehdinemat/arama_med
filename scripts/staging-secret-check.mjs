// Deliberately narrow leak guard, not a full secret scanner or history review.
// Reports path + rule only, never matched values or lines. No network or writes.
import {execFileSync} from 'node:child_process'
import {lstatSync,readFileSync} from 'node:fs'
import {resolve,relative,isAbsolute} from 'node:path'
import assert from 'node:assert/strict'
const root=execFileSync('git',['rev-parse','--show-toplevel'],{encoding:'utf8'}).trim()
export function secretRules(path,body){
 const problems=[]
 if(/(^|\/)\.env(?:\.|$)/i.test(path)&&!/(^|\/)\.env\.example$/i.test(path))problems.push('environment-file')
 if(/\.(?:p12|pfx|jks|keystore|key|dump|backup|sqlite3?|db|apk|ipa)$/i.test(path))problems.push('private-key-backup-or-release-file')
 if(body?.includes(0))return problems // binary: only path checks; no claim of scanning binaries
 const content=body?.toString('utf8')??''
 const patterns=[
  ['private-key',/-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/],
  ['github-token',/\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{50,})\b/],
  ['aws-access-key',/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
  ['slack-token',/\bxox[baprs]-[A-Za-z0-9-]{20,}\b/],
 ]
 for(const [rule,regex] of patterns)if(regex.test(content))problems.push(rule)
 return problems
}
if(process.argv.includes('--self-test')){
 assert.deepEqual(secretRules('infra/.env.example',Buffer.from('fixture')),[])
 assert.deepEqual(secretRules('infra/.env',Buffer.from('fixture')),['environment-file'])
 assert.deepEqual(secretRules('x.txt',Buffer.from('-----BEGIN '+'PRIVATE KEY-----')),['private-key'])
 assert.deepEqual(secretRules('x.txt',Buffer.from('gh'+'p_'+'Z'.repeat(36))),['github-token'])
 assert.deepEqual(secretRules('a.p12',Buffer.from([0])),['private-key-backup-or-release-file'])
 console.log('Secret guard self-test PASS')
}else{
 const files=execFileSync('git',['ls-files','-z'],{cwd:root}).toString('utf8').split('\0').filter(Boolean)
 let text=0,binary=0,failed=0
 for(const file of files){
  const path=resolve(root,file),rel=relative(root,path)
  assert(!rel.startsWith('..')&&!isAbsolute(rel),'Unsafe tracked path')
  const st=lstatSync(path)
  // Do not follow symlinks outside of the working tree.
  if(!st.isFile()){console.error('Secret guard requires review of nonregular tracked file: '+file);failed++;continue}
  const bytes=readFileSync(path)
  if(bytes.includes(0))binary++;else text++
  for(const rule of secretRules(file,bytes)){console.error('Secret guard: '+rule+' in '+file);failed++}
 }
 console.log('Tracked files: '+files.length+' ('+text+' text, '+binary+' binary path-only); findings: '+failed)
 if(failed)process.exitCode=1
}
