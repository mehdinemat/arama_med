// Temporary, version-pinned Expo SDK 54 build-tool compatibility patch for tar 8.
// No network, no project data, and no changes outside the installed Expo CLI.
const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const { readFileSync, writeFileSync, realpathSync } = require('node:fs')
const { dirname, join, sep } = require('node:path')
const { createRequire } = require('node:module')
const root = dirname(__dirname)
const fromClinic = createRequire(join(root, 'package.json'))
const cliManifest = realpathSync(fromClinic.resolve('@expo/cli/package.json'))
assert(cliManifest.startsWith(realpathSync(join(root, 'node_modules')) + sep), 'Expo CLI must be installed in clinic node_modules')
assert.equal(JSON.parse(readFileSync(cliManifest, 'utf8')).version, '54.0.28')
const fromCli = createRequire(cliManifest)
assert.equal(fromCli('tar/package.json').version, '8.2.4')
const path = realpathSync(join(dirname(cliManifest), 'build/src/utils/npm.js'))
assert(path.startsWith(dirname(cliManifest) + sep))
const digest = text => createHash('sha256').update(text).digest('hex')
const originalHash = '2d2e70e60b45b7a6f5e5ca8b950a7daa40ca2004632bedf77f1f78323d84ebc7'
const old = `    const transformStream = new (_stream()).PassThrough();
    transformStream.on('data', (chunk)=>{
        hash.update(chunk);
    });
    await pipeline(stream, transformStream, (0, _tar().extract)({
        cwd,
        filter,
        onentry: (0, _createFileTransform.createEntryResolver)(name),
        strip: strip ?? 1
    }, fileList));`
// tar 8 takes a byte iterable, not a Writable. Drain any unread trailing bytes
// only after successful extraction to preserve the checksum of the full archive.
const replacement = `    const chunks = stream[Symbol.asyncIterator]();
    async function* hashedInput() {
        for (;;) {
            const { done, value } = await chunks.next();
            if (done) return;
            hash.update(value);
            yield value;
        }
    }
    try {
        await (0, _tar().extract)({
            input: hashedInput(),
            cwd,
            filter,
            onEntry: (0, _createFileTransform.createEntryResolver)(name),
            strip: strip ?? 1
        }, fileList);
        // The parser may stop at the end-of-archive marker before the input ends.
        for await (const _ of hashedInput()) {}
    } finally {
        await chunks.return?.();
    }`
const input = readFileSync(path, 'utf8')
if (input.includes(replacement)) {
  // Restore the exact upstream bytes before accepting an already-applied patch.
  assert.equal(digest(input.replace(replacement, old)), originalHash, 'Unexpected modified Expo CLI source')
} else {
  assert.equal(digest(input), originalHash, 'Unexpected Expo CLI source; review before patching')
  assert.equal(input.split(old).length, 2)
  writeFileSync(path, input.replace(old, replacement))
}
console.log('Expo CLI 54.0.28 / tar 8.2.4 compatibility patch verified')
