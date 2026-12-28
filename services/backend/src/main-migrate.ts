import { runMigrations } from './platform/db/migrate.js'

try {
  if (process.argv.length !== 2) throw new Error('No migration arguments accepted')
  const results = await runMigrations()
  for (const item of results) console.log(item.migrationName, item.status)
  console.log('Local schema migrations ready')
} catch (error) {
  // Never print raw database messages, SQL, connections or credentials.
  const code = typeof error === 'object' && error && 'code' in error && typeof error.code === 'string'
    && /^[0-9A-Z]{5}$/.test(error.code) ? error.code : 'unavailable'
  console.error('Local migration failed:', code)
  process.exitCode = 1
}
