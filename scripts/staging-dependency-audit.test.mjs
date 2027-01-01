import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
const script = fileURLToPath(new URL('./staging-dependency-audit.mjs',import.meta.url))
// Unit tests never contact a registry. Simulated responses contain no project/private data.
const run = (...args) => spawnSync(process.execPath,[script,...args],{encoding:'utf8'})
test('default is offline; reviewed inventory contains only public names and exact versions',()=>{
  const result=run()
  assert.equal(result.status,0)
  const inventory=JSON.parse(result.stdout)
  const data=run('--inventory-json')
  assert.equal(data.status,0)
  const payload=JSON.parse(data.stdout)
  assert.equal(Object.keys(payload).length,inventory.names)
  assert.equal(Object.values(payload).reduce((n,v)=>n+v.length,0),inventory.versions)
  assert(!Object.keys(payload).some(n=>n.startsWith('@arama/')||n==='arama-clinic'||n==='arama'))
})
test('offline advisory match, severity gate and unexpected package rejection',()=>{
  const dir=mkdtempSync(join(tmpdir(),'arama-advisory-test-'))
  try{
    const fixture=join(dir,'response.json')
    const payload=JSON.parse(run('--inventory-json').stdout)
    const name=Object.keys(payload)[0],version=payload[name][0]
    const advisory={id:1,severity:'high',vulnerable_versions:'='+version}
    writeFileSync(fixture,JSON.stringify({[name]:[advisory]}))
    const result=run('--read-response',fixture)
    assert.equal(result.status,1)
    const report=JSON.parse(result.stdout)
    assert.equal(report.source,'offline-response')
    assert.equal(report.severity.high,1)
    assert.equal(report.findings[0].versions[0].version,version)
    writeFileSync(fixture,JSON.stringify({[name]:[{...advisory,severity:'moderate'}]}))
    assert.equal(run('--read-response',fixture).status,0)
    writeFileSync(fixture,JSON.stringify({'never-sent-private-example':[advisory]}))
    const invalid=run('--read-response',fixture)
    assert.notEqual(invalid.status,0)
    assert.equal(invalid.stdout,'')
  }finally{rmSync(dir,{recursive:true,force:true})}
})
