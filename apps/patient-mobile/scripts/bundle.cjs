const { mkdirSync } = require('node:fs')
const { spawnSync } = require('node:child_process')
const output = 'android/app/build/generated/arama'
mkdirSync(output + '/assets', { recursive: true })
const motion = spawnSync(process.execPath, ['../../scripts/patient-motion.mjs'], { stdio: 'inherit' })
if (motion.status !== 0) process.exit(motion.status ?? 1)
const result = spawnSync(
  process.execPath,
  [
    require.resolve('react-native/cli.js'),
    'bundle',
    '--platform',
    'android',
    '--dev',
    'false',
    '--entry-file',
    'index.js',
    '--bundle-output',
    output + '/assets/index.android.bundle',
    '--assets-dest',
    output + '/res',
    '--max-workers',
    '2',
  ],
  { stdio: 'inherit' },
)
process.exitCode = result.status ?? 1
