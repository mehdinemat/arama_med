// G05: deterministic, offline CycloneDX 1.5 inventory of the two reviewed npm lockfiles.
// This is a source dependency inventory, NOT a complete mobile/native/build artifact SBOM.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
const require = createRequire(import.meta.url)
const yaml = require('../node_modules/.pnpm/node_modules/yaml')
const workspaceLock = readFileSync(new URL('../pnpm-lock.yaml', import.meta.url))
const clinicLock = readFileSync(new URL('../apps/clinic/package-lock.json', import.meta.url))
const sha256 = value => createHash('sha256').update(value).digest('hex')
const validated = JSON.parse(execFileSync(process.execPath,[fileURLToPath(new URL('./staging-dependency-audit.mjs',import.meta.url)),'--inventory-json'],{encoding:'utf8'}))
const records = new Map()
const algorithms = { sha1: ['SHA-1',20], sha256: ['SHA-256',32], sha384: ['SHA-384',48], sha512: ['SHA-512',64] }
function add(name,version,integrity,source) {
  assert(Object.hasOwn(validated,name)&&validated[name].includes(version),'Dependency outside validated inventory')
  const match=/^(sha1|sha256|sha384|sha512)-([A-Za-z0-9+/=]+)$/.exec(integrity)
  assert(match,'Expected exact registry integrity')
  const [algorithm,length]=algorithms[match[1]],bytes=Buffer.from(match[2],'base64')
  assert.equal(bytes.length,length,'Invalid integrity digest length')
  assert.equal(bytes.toString('base64'),match[2],'Invalid base64 digest')
  const key=name+'@'+version,purl='pkg:npm/'+name.split('/').map(encodeURIComponent).join('/')+'@'+encodeURIComponent(version)
  let record=records.get(key)
  if(!record){record={name,version,purl,sources:new Set(),hashes:new Map()};records.set(key,record)}
  const digest=bytes.toString('hex')
  assert(!record.hashes.has(algorithm)||record.hashes.get(algorithm)===digest,'Conflicting digest for identical package/version')
  record.hashes.set(algorithm,digest)
  record.sources.add(source)
}
for(const [key,entry] of Object.entries(yaml.parse(workspaceLock.toString('utf8')).packages)){
  const i=key.lastIndexOf('@')
  add(key.slice(0,i),key.slice(i+1),entry.resolution.integrity,'pnpm-workspace')
}
for(const [path,entry] of Object.entries(JSON.parse(clinicLock).packages)){
  if(!path)continue
  add(entry.name??path.split('node_modules/').at(-1),entry.version,entry.integrity,'npm-clinic')
}
assert.equal(records.size,Object.values(validated).reduce((n,versions)=>n+versions.length,0),'Inventory coverage mismatch')
const rootRef='urn:arama:source-lockfiles'
const rootName='arama-source-lockfile-inventory'
const result={
  $schema:'http://cyclonedx.org/schema/bom-1.5.schema.json',
  bomFormat:'CycloneDX',
  specVersion:'1.5',
  version:1,
  metadata:{
    component:{type:'application','bom-ref':rootRef,name:rootName,description:'Public npm dependency inventory of two source lockfiles, including build/dev/platform entries. Not an installed or signed artifact inventory.'},
    properties:[
      {name:'arama:inventory:kind',value:'source-lockfile-only'},
      {name:'arama:inventory:names',value:String(Object.keys(validated).length)},
      {name:'arama:inventory:exact-pairs',value:String(records.size)},
      {name:'arama:inventory:sha256',value:sha256(JSON.stringify(validated))},
      {name:'arama:lockfile:pnpm:sha256',value:sha256(workspaceLock)},
      {name:'arama:lockfile:clinic-npm:sha256',value:sha256(clinicLock)},
      {name:'arama:inventory:limitations',value:'No native/Gradle/OS/embedded/artifact dependencies, license conclusions, resolved build graph, or exploitability inference; archive hashes from lockfile SRI, not installed file hashes.'}
    ]
  },
  components:[...records.values()].sort((a,b)=>a.purl<b.purl?-1:a.purl>b.purl?1:0).map(record=>({
    type:'library','bom-ref':record.purl,name:record.name,version:record.version,purl:record.purl,
    hashes:[...record.hashes].sort(([a],[b])=>a.localeCompare(b)).map(([alg,content])=>({alg,content})),
    properties:[{name:'arama:lockfile:sources',value:[...record.sources].sort().join(',')}]
  })),
  compositions:[{aggregate:'incomplete',assemblies:[rootRef]}]
}
const serialized=JSON.stringify(result,null,2)+'\n'
const args=process.argv.slice(2)
if(args.length===0)process.stdout.write(serialized)
else{
  assert(args.length===2&&args[0]==='--check','Use no arguments or --check FILE')
  assert.equal(readFileSync(args[1],'utf8'),serialized,'Source SBOM stale: regenerate and review after lockfile changes')
  console.log('Source lockfile SBOM exact match: '+records.size+' public name/version pairs; incomplete as native artifact')
}
