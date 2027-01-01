const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtempSync, readFileSync, rmSync } = require('node:fs');
const { createRequire } = require('node:module');
const { resolve, join, dirname } = require('node:path');
const { tmpdir } = require('node:os');
const { test } = require('node:test');

test('clinic native Codegen resolves compatible legacy glob and generates schemas for SVG and safe area', () => {
  const fromCodegen = createRequire(require.resolve('@react-native/codegen/package.json'));
  const fromGlob = createRequire(fromCodegen.resolve('glob/package.json'));
  const fromMinimatch = createRequire(fromGlob.resolve('minimatch/package.json'));
  assert.equal(fromCodegen('glob/package.json').version, '7.2.3');
  assert.equal(fromGlob('minimatch/package.json').version, '3.1.5');
  assert.equal(fromMinimatch('brace-expansion/package.json').version, '1.1.22');
  const root = mkdtempSync(join(tmpdir(), 'arama-native-codegen-'));
  try {
    const cli = fromCodegen.resolve('./lib/cli/combine/combine-js-to-schema-cli.js');
    for (const [pkg, expectedModule] of [['react-native-svg', 'RNSVGCircle'], ['react-native-safe-area-context', 'RNCSafeAreaView']]) {
      const manifestPath = require.resolve(pkg + '/package.json');
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
      const config = manifest.codegenConfig;
      const out = join(root, config.name + '.json');
      execFileSync(process.execPath, [cli, out, resolve(dirname(manifestPath), config.jsSrcsDir), '-p', 'android', '-l', config.name], { maxBuffer: 8 * 1024 * 1024 });
      const schema = JSON.parse(readFileSync(out, 'utf8'));
      assert.equal(schema.libraryName, config.name);
      assert(Object.values(schema.modules).some(m => Object.hasOwn(m.components || {}, expectedModule)), `${pkg} must generate ${expectedModule}`);
    }
  } finally { rmSync(root, { force: true, recursive: true }); }
});
