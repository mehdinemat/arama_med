const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const { mkdtemp, mkdir, writeFile, readFile, rm, access } = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { join, dirname } = require('node:path')
const { Readable } = require('node:stream')
const { createRequire } = require('node:module')
const { execFileSync } = require('node:child_process')
const { test } = require('node:test')

const fromCli = createRequire(require.resolve('@expo/cli/package.json'))
const manifest = name => fromCli(name + '/package.json')
const fromSvg = createRequire(require.resolve('react-native-svg/package.json'))

test('Expo CLI tar 8 patch: full checksum, strip, selection, filter, renaming and bad input', async () => {
  // Also validates idempotency and the exact package version/source guard.
  execFileSync(process.execPath, [join(__dirname, '../scripts/patch-expo-cli-tar.cjs')])
  assert.equal(manifest('tar').version, '8.2.4')
  const tar = fromCli('tar')
  const patch = fromCli('./build/src/utils/npm.js')
  const root = await mkdtemp(join(tmpdir(), 'arama-tar-compat-'))
  try {
    const source = join(root, 'source')
    const out = join(root, 'out')
    await mkdir(join(source, 'package'), { recursive: true })
    for (const [name, value] of Object.entries({ 'gitignore': 'synthetic', 'HelloWorld.txt': 'fixture', 'skip.txt': 'skip', 'not-selected.txt': 'exclude' }))
      await writeFile(join(source, 'package', name), value)
    const archive = join(root, 'fixture.tgz')
    await tar.create({ file: archive, cwd: source, gzip: true }, ['package'])
    const bytes = await readFile(archive)
    const expected = createHash('sha256').update(bytes).digest('hex')
    const result = await patch.extractLocalNpmTarballAsync(archive, {
      cwd: out, strip: 1, name: 'AramaFixture', checksumAlgorithm: 'sha256',
      fileList: ['package/gitignore', 'package/HelloWorld.txt', 'package/skip.txt'],
      filter: path => !path.endsWith('skip.txt')
    })
    assert.equal(result, expected)
    assert.equal(await readFile(join(out, '.gitignore'), 'utf8'), 'synthetic')
    assert.equal(await readFile(join(out, 'AramaFixture.txt'), 'utf8'), 'fixture')
    await assert.rejects(access(join(out, 'skip.txt')))
    await assert.rejects(access(join(out, 'not-selected.txt')))
    // A split input exercises the async byte-iterator rather than the file API.
    const out2 = join(root, 'out2')
    const chunks = Array.from({length: Math.ceil(bytes.length / 17)}, (_, i) => bytes.subarray(i*17, (i+1)*17))
    assert.equal(await patch.extractNpmTarballAsync(Readable.from(chunks), {cwd: out2, checksumAlgorithm:'sha256'}), expected)
    assert.equal(await readFile(join(out2, '.gitignore'), 'utf8'), 'synthetic')
    // A valid uncompressed archive can have zero padding beyond its logical end.
    // Preserve the full input digest, not just the bytes consumed by the parser.
    const plain = join(root, 'plain.tar')
    await tar.create({file:plain,cwd:source},['package'])
    const plainBytes=await readFile(plain)
    const padding=Buffer.alloc(1024)
    const paddedExpected=createHash('sha256').update(plainBytes).update(padding).digest('hex')
    assert.equal(await patch.extractNpmTarballAsync(Readable.from([plainBytes,padding]),{cwd:join(root,'padded'),checksumAlgorithm:'sha256'}),paddedExpected)
    await assert.rejects(patch.extractNpmTarballAsync(Readable.from([Buffer.from('not an archive')]), {cwd: join(root,'bad')}))
  } finally { await rm(root, {recursive:true,force:true}) }
})

test('updated CSS selector, postcss, glob and minimatch contracts', async () => {
  const { default: selectAll } = fromSvg('css-select')
  // SVG uses a custom DOM adapter; similarly exercise a small synthetic tree.
  const root={tag:'svg',props:{},children:[]}
  const child={tag:'rect',props:{class:'target'},children:[],parent:root}
  const other={tag:'circle',props:{},children:[],parent:root}
  root.children.push(child,other)
  const adapter={
    isTag: n=>typeof n==='object',getChildren:n=>n.children??[],getParent:n=>n.parent??null,
    getSiblings:n=>n.parent?.children??[n],getName:n=>n.tag,getText:()=>'',getAttributeValue:(n,k)=>n.props[k],
    hasAttrib:(n,k)=>Object.hasOwn(n.props,k),removeSubsets:n=>n,
    existsOne:(predicate,nodes)=>nodes.some(n=>predicate(n)||adapter.existsOne(predicate,n.children??[])),
    findAll:(predicate,nodes)=>nodes.flatMap(n=>[...(predicate(n)?[n]:[]),...adapter.findAll(predicate,n.children??[])]),
    findOne:(predicate,nodes)=>adapter.findAll(predicate,nodes)[0]??null,
    equals:(a,b)=>a===b
  }
  assert.deepEqual(selectAll('svg > rect.target',[root],{adapter,xmlMode:true}),[child])
  const metroRequire=createRequire(require.resolve('@expo/metro-config/package.json'))
  const postcss=metroRequire('postcss')
  assert.equal((await postcss([{postcssPlugin:'fixture',Declaration:d=>{if(d.prop==='color')d.value='blue'}}]).process('a{color:red}',{from:undefined})).css,'a{color:blue}')
  const dir=await mkdtemp(join(tmpdir(),'arama-glob-compat-'))
  try{
    await writeFile(join(dir,'item.js'),'')
    await writeFile(join(dir,'item.txt'),'')
    assert.deepEqual(await fromCli('glob').glob('*.js',{cwd:dir}),['item.js'])
    assert(fromCli('minimatch').minimatch('foo/item.js','**/*.js'))
    assert(!fromCli('minimatch').minimatch('foo/item.txt','**/*.js'))
  }finally{await rm(dir,{recursive:true,force:true})}
})

test('Expo CLI and signing use the updated forge, with a synthetic signature round-trip',()=>{
  const forge=fromCli('node-forge')
  const signingRequire=createRequire(fromCli.resolve('@expo/code-signing-certificates/package.json'))
  assert.equal(manifest('node-forge').version,'1.7.0')
  assert.equal(signingRequire('node-forge/package.json').version,'1.7.0')
  const pair=forge.pki.rsa.generateKeyPair({bits:2048,e:65537})
  const hash=()=>forge.md.sha256.create().update('synthetic fixture')
  const signature=pair.privateKey.sign(hash())
  assert(pair.publicKey.verify(hash().digest().bytes(),signature))
})
