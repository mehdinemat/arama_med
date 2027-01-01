// Synthetic staging gate: only public npm name/version pairs may leave the workspace.
// Run inventory first and obtain explicit approval before using --audit-public-npm.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'
const require = createRequire(import.meta.url)
// Reuse already locked workspace tooling. Do not fetch/install tools automatically.
const yaml = require('../node_modules/.pnpm/node_modules/yaml')
const semver = require('../node_modules/.pnpm/node_modules/semver')
const pnpm = yaml.parse(readFileSync(new URL('../pnpm-lock.yaml', import.meta.url), 'utf8'))
const npm = JSON.parse(readFileSync(new URL('../apps/clinic/package-lock.json', import.meta.url), 'utf8'))
assert.equal(String(pnpm.lockfileVersion), '9.0')
assert.equal(npm.lockfileVersion, 3)
const names = new Map()
const integrity = /^sha(?:1|256|384|512)-[A-Za-z0-9+/=]+$/
function add(name, version, source) {
  assert(/^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/.test(name) && !name.startsWith('@arama/'), 'Non-public or unsupported dependency name')
  assert.equal(semver.valid(version), version, 'Dependency version must be exact')
  if (!names.has(name)) names.set(name, new Map())
  const versions = names.get(name)
  if (!versions.has(version)) versions.set(version, new Set())
  versions.get(version).add(source)
}
for (const [key, entry] of Object.entries(pnpm.packages)) {
  const split = key.lastIndexOf('@')
  assert(split > 0 && integrity.test(entry.resolution?.integrity) && !entry.resolution.tarball && !entry.resolution.repo && !entry.resolution.directory, 'Unsupported pnpm resolution')
  add(key.slice(0, split), key.slice(split + 1), 'workspace')
}
for (const [path, entry] of Object.entries(npm.packages)) {
  if (!path) continue // never send the clinic root/private project
  const name = entry.name ?? path.split('node_modules/').at(-1)
  const url = new URL(entry.resolved)
  assert(path.startsWith('node_modules/') && integrity.test(entry.integrity) && !entry.link && url.origin === 'https://registry.npmjs.org' && !url.username && !url.password && !url.search && !url.hash, 'Unsupported npm resolution')
  add(name, entry.version, 'clinic')
}
const payload = Object.fromEntries([...names].sort(([a],[b]) => a.localeCompare(b)).map(([name, versions]) => [name, [...versions.keys()].sort()]))
const args = process.argv.slice(2)
const inventory = { names: names.size, versions: Object.values(payload).reduce((n, versions) => n + versions.length, 0), inventorySha256: createHash('sha256').update(JSON.stringify(payload)).digest('hex') }
if (!args.length || (args.length === 1 && args[0] === '--inventory')) {
  console.log(JSON.stringify(inventory))
} else if (args.length === 1 && args[0] === '--inventory-json') {
  console.log(JSON.stringify(payload))
} else {
  assert((args.length === 1 && args[0] === '--audit-public-npm') || (args.length === 2 && args[0] === '--read-response'), 'Specify --inventory, --inventory-json, --audit-public-npm or --read-response FILE')
  // No npm quick-audit fallback, lockfile, project name, file path, token, or credentials.
  const raw = args[0] === '--read-response'
    ? readFileSync(args[1], 'utf8')
    : execFileSync('curl', ['-q', '--proto', '=https', '--fail', '--silent', '--show-error', '--max-time', '60', '--header', 'Content-Type: application/json', '--request', 'POST', '--data-binary', '@-', 'https://registry.npmjs.org/-/npm/v1/security/advisories/bulk'], { input: JSON.stringify(payload), encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 })
  const response = JSON.parse(raw)
  assert(response && typeof response === 'object' && !Array.isArray(response), 'Invalid bulk advisory response')
  const severity = { critical: 0, high: 0, moderate: 0, low: 0, info: 0 }
  const findings = []
  const ids = new Set()
  for (const [name, advisories] of Object.entries(response)) {
    assert(names.has(name) && Array.isArray(advisories), 'Unexpected advisory package')
    for (const advisory of advisories) {
      assert(Number.isSafeInteger(advisory.id) && !ids.has(advisory.id) && Object.hasOwn(severity, advisory.severity) && typeof advisory.vulnerable_versions === 'string' && semver.validRange(advisory.vulnerable_versions) !== null, 'Invalid or duplicate advisory')
      ids.add(advisory.id)
      const affected = [...names.get(name)].filter(([version]) => semver.satisfies(version, advisory.vulnerable_versions))
      if (!affected.length) continue
      severity[advisory.severity]++
      findings.push({ id: advisory.id, name, severity: advisory.severity, versions: affected.map(([version,sources]) => ({ version, sources: [...sources].sort() })) })
    }
  }
  console.log(JSON.stringify({ ...inventory, source: args[0] === '--read-response' ? 'offline-response' : 'live-npm-bulk', severity, findings }, null, 2))
  // Matches are findings to triage, not proof of exploitability. High/critical fail this gate.
  if (severity.high || severity.critical) process.exitCode = 1
}
