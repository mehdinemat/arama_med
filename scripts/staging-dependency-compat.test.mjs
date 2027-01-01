import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'

const appRequire = name => createRequire(new URL('../apps/'+name+'/package.json',import.meta.url))
const fromPkg = (req,pkg) => createRequire(req.resolve(pkg+'/package.json'))
const metroRequire = name => fromPkg(fromPkg(fromPkg(appRequire(name),'@react-native/metro-config'),'metro-config'),'metro')
const fixturePng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==','base64')

test('both workspace Metro versions read synthetic image dimensions by path and buffer',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'arama-image-compat-'))
  try{
    for(const name of ['patient-mobile','therapist-mobile']){
      const req=metroRequire(name)
      const manifest=req('./package.json')
      const assets=req('./src/Assets.js')
      if(name==='therapist-mobile'){
        assert.equal(manifest.version,'0.81.5')
        assert.equal(JSON.parse(readFileSync(join(dirname(req.resolve('image-size')),'../../package.json'),'utf8')).version,'2.4.0')
      }else assert.equal(manifest.version,'0.83.8')
      // The patched old Metro has separate path/buffer branches for files inside ZIP-like paths.
      for(const subdir of ['plain','fixture.zip']){
        const folder=join(dir,name,subdir)
        await mkdir(folder,{recursive:true})
        const path=join(folder,'fixture.png')
        await writeFile(path,fixturePng)
        const info=await assets.getAssetData(path,'fixture.png',[],null,'/assets')
        assert.equal(info.width,1)
        assert.equal(info.height,1)
        assert.deepEqual(info.scales,[1])
      }
      assert.deepEqual(assets.getAssetSize('png',fixturePng,'fixture.png'),{width:1,height:1})
      assert.throws(()=>assets.getAssetSize('png',Buffer.from('not an image'),'fixture.png'))
    }
  }finally{await rm(dir,{recursive:true,force:true})}
})

test('legacy therapist TLS generator still works with forge 1.7.0',()=>{
  const req=appRequire('therapist-mobile')
  const rn=fromPkg(req,'react-native')
  const plugin=fromPkg(rn,'@react-native/community-cli-plugin')
  const middleware=fromPkg(plugin,'@react-native/dev-middleware')
  const selfsigned=fromPkg(middleware,'selfsigned')
  const forge=selfsigned('node-forge')
  assert.equal(selfsigned('node-forge/package.json').version,'1.7.0')
  const result=middleware('selfsigned').generate([{name:'commonName',value:'localhost'}],{keySize:2048,days:1,algorithm:'sha256'})
  const cert=forge.pki.certificateFromPem(result.cert)
  assert(cert.verify(cert))
  assert.equal(cert.subject.getField('CN').value,'localhost')
})

test('RN CLI Android manifests and Apple XML parser API on both existing RN versions',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'arama-xml-compat-'))
  try{
    const path=join(dir,'AndroidManifest.xml')
    await writeFile(path,'<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="org.arama.fixture"><application><activity android:name=".MainActivity"><intent-filter><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LAUNCHER"/></intent-filter></activity></application></manifest>')
    for(const name of ['patient-mobile','therapist-mobile']){
      const app=appRequire(name)
      const cli=fromPkg(app,'@react-native-community/cli-platform-android')
      const android=fromPkg(cli,'@react-native-community/cli-config-android')
      const resolveApple=fromPkg(app,'@react-native-community/cli')
      const apple=fromPkg(fromPkg(resolveApple,'@react-native-community/cli-doctor'),'@react-native-community/cli-platform-apple')
      for(const req of [android,apple]){
        const xml=req('fast-xml-parser')
        assert.equal(JSON.parse(readFileSync(join(dirname(req.resolve('fast-xml-parser')),'../package.json'),'utf8')).version,'5.12.2')
        const fixture='<scheme><item name="fixture"/></scheme>'
        assert.equal(xml.XMLValidator.validate(fixture),true)
        assert.equal(new xml.XMLParser({ignoreAttributes:false}).parse(fixture).scheme.item['@_name'],'fixture')
      }
      assert.equal(android('./build/config/getMainActivity.js').default(path),'.MainActivity')
    }
  }finally{await rm(dir,{recursive:true,force:true})}
})
