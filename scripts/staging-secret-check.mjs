// Deliberately narrow leak guard, not a full secret scanner.
// History mode scans unique reachable blobs and historical paths locally.
// Reports rule + path (working tree) or abbreviated object (history), never matched values or lines.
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
// All refs actually present locally, never a promise about deleted remote refs or
// reflogs. A shallow repository cannot provide full reachable-history evidence.
function historyGuard(){
 const git=(args,options={})=>execFileSync('git',args,{cwd:root,maxBuffer:32*1024*1024,...options})
 if(git(['rev-parse','--is-shallow-repository'],{encoding:'utf8'}).trim()!=='false'){
  console.error('History guard requires a non-shallow clone');process.exitCode=1;return
 }
 const commits=git(['rev-list','--all'],{encoding:'utf8'}).trim().split('\n').filter(Boolean)
 assert(commits.length>0,'No commits available for history guard')
 const blobs=new Set(),paths=new Set()
 let failed=0,text=0,binary=0,incomplete=0
 for(const commit of commits){
  assert(/^[0-9a-f]{40,64}$/.test(commit),'Unexpected commit ID')
  for(const entry of git(['ls-tree','-r','-z','--full-tree',commit],{encoding:'utf8'}).split('\0').filter(Boolean)){
   const tab=entry.indexOf('\t'),[mode,type,oid]=entry.slice(0,tab).split(' '),path=entry.slice(tab+1)
   assert(tab>0&&/^[0-9a-f]{40,64}$/.test(oid),'Malformed tree entry')
   if(!paths.has(path)){
    paths.add(path)
    for(const rule of secretRules(path)){console.error('History guard: '+rule+' in a historical path ('+commit.slice(0,12)+')');failed++}
   }
   if(type!=='blob'||!['100644','100755','120000'].includes(mode)){incomplete++;continue}
   blobs.add(oid)
  }
 }
 for(const oid of blobs){
  let bytes
  try{
   const size=Number(git(['cat-file','-s',oid],{encoding:'utf8'}).trim())
   if(!Number.isSafeInteger(size)||size>32*1024*1024){incomplete++;continue}
   bytes=git(['cat-file','blob',oid])
   if(bytes.length!==size){incomplete++;continue}
  }catch{incomplete++;continue}
  if(bytes.includes(0))binary++;else text++
  for(const rule of secretRules('',bytes)){console.error('History guard: '+rule+' in object '+oid.slice(0,12));failed++}
 }
 console.log('Reachable history: '+commits.length+' commits, '+paths.size+' paths, '+blobs.size+' unique blobs ('+text+' text, '+binary+' binary content not scanned); findings: '+failed+'; incomplete entries: '+incomplete)
 if(failed||incomplete)process.exitCode=1
}
if(process.argv.includes('--history')){
 historyGuard()
}else if(process.argv.includes('--self-test')){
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
