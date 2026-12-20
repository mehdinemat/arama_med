const { spawnSync } = require('node:child_process')
for (const [cmd, args, cwd] of [
  [process.execPath, ['scripts/bundle.cjs'], '.'],
  [
    process.platform === 'win32' ? 'gradlew.bat' : './gradlew',
    [process.argv[2] === 'release' ? 'assembleRelease' : 'assembleDebug'],
    'android',
  ],
]) {
  const result = spawnSync(cmd, args, { cwd, stdio: 'inherit' })
  if (result.status !== 0) {
    console.error(result.error || 'Build failed')
    process.exit(result.status ?? 1)
  }
}
