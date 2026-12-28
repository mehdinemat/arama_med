import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const tsc = require.resolve('typescript/bin/tsc')
const run = (args) => spawn(process.execPath, args, { stdio: 'inherit' })
const compile = run([tsc, '-p', 'tsconfig.build.json'])
const initial = await new Promise((resolve) => {
  compile.once('exit', (code) => resolve(code ?? 1))
  compile.once('error', () => resolve(1))
})
if (initial !== 0) process.exit(initial)

const children = [
  run([tsc, '-p', 'tsconfig.build.json', '--watch', '--preserveWatchOutput']),
  run(['--env-file-if-exists=.env', '--watch', 'dist/main-api.js']),
]
let stopping = false
function stop(code) {
  if (stopping) return
  stopping = true
  process.exitCode = code
  for (const child of children) child.kill('SIGTERM')
}
for (const child of children) {
  child.once('error', () => stop(1))
  child.once('exit', (code) => stop(code ?? 1))
}
process.once('SIGINT', () => stop(0))
process.once('SIGTERM', () => stop(0))
