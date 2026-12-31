import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { Kysely, PostgresDialect, sql } from 'kysely'
import { Migrator, type Migration } from 'kysely/migration'
import pg from 'pg'
import { ConfigurationError, loadConfig } from '../config/config.js'

export const migrationNames = [
  '001_bootstrap', '002_identity_org', '003_patient', '004_schedule', '005_clinical',
  '006_communication', '007_finance', '008_operations', '009_policies_invariants', '010_schema_ready', '011_iam_org_pat', '012_iam_review_team', '013_catalog', '014_iam_security', '015_schedule_core', '016_schedule_lifecycle', '017_schedule_admin', '018_care_core', '019_com_core', '020_fin_core', '021_ops_core', '022_client_discovery', '023_checkout', '024_command_recovery', '025_finance_receipt_projection', '026_admin_command_recovery', '027_calendar_membership_attachment_recovery', '028_catalog_note_discovery', '029_provider_series_discovery', '030_patient_access_workflow', '031_patient_record_lifecycle', '032_onboarding_authority_archive_history', '033_archived_obligations_and_settings',
] as const
export type MigrationName = typeof migrationNames[number]
export function loadMigrationUrl(env: NodeJS.ProcessEnv = process.env): string {
  const config = loadConfig(env)
  const fail = (): never => { throw new ConfigurationError('ARAMA_MIGRATION_URL') }
  const raw = env.ARAMA_MIGRATION_URL
  if (!raw) return fail()
  let url: URL
  try { url = new URL(raw) } catch { return fail() }
  if (!['postgres:', 'postgresql:'].includes(url.protocol)
    || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
    || url.pathname !== (config.environment === 'test' ? '/arama_test' : '/arama_dev')
    || url.username !== 'arama_migrator' || !url.password || url.search || url.hash) return fail()
  return raw
}

export async function runMigrations(env: NodeJS.ProcessEnv = process.env, target?: MigrationName) {
  const pool = new pg.Pool({
    connectionString: loadMigrationUrl(env),
    options: '-c role=arama_migration_owner -c search_path=pg_catalog',
    max: 1, connectionTimeoutMillis: 3000, statement_timeout: 30000,
    application_name: 'arama_local_migrations', allowExitOnIdle: true,
  })
  pool.on('error', () => {})
  const db = new Kysely<Record<never, never>>({ dialect: new PostgresDialect({ pool }) })
  try {
    const role = await sql<{ ok: boolean }>`SELECT session_user='arama_migrator'
      AND current_user='arama_migration_owner' AND NOT rolsuper AND NOT rolbypassrls
      AND current_setting('server_version_num')::integer BETWEEN 170000 AND 179999 AS ok
      FROM pg_roles WHERE rolname=current_user`.execute(db)
    if (!role.rows[0]?.ok) throw new Error('Unexpected migration role or PostgreSQL version')
    const migrations: Record<string, Migration> = {}
    const digests = new Map<string, string>()
    for (const name of migrationNames) {
      const script = await readFile(new URL(`../../../migrations/${name}.sql`, import.meta.url), 'utf8')
      const digest = createHash('sha256').update(script).digest('hex')
      digests.set(name, digest)
      migrations[name] = { async up(database) {
        await sql.raw(script).execute(database)
        await sql`INSERT INTO arama_meta.migration_digest(name,sha256) VALUES (${name},${digest})`.execute(database)
      } }
    }
    const migrator = new Migrator({
      db, provider: { async getMigrations() { return migrations } },
      migrationTableSchema: 'arama_meta', allowUnorderedMigrations: false,
    })
    async function verifyDigests() {
      const applied = (await migrator.getMigrations()).filter(item => item.executedAt)
      if (!applied.length) return applied
      const stored = await sql<{ name: string; sha256: string }>`SELECT name,sha256 FROM arama_meta.migration_digest`.execute(db)
      if (stored.rows.length !== applied.length || applied.some(item =>
        stored.rows.find(row => row.name === item.name)?.sha256 !== digests.get(item.name))) {
        throw new Error('Migration digest mismatch; restore original migration files')
      }
      return applied
    }
    const applied = await verifyDigests()
    if (target && (!migrationNames.includes(target) || migrationNames.indexOf(target) < applied.length - 1)) {
      throw new Error('Only forward migrations are supported')
    }
    const result = target ? await migrator.migrateTo(target) : await migrator.migrateToLatest()
    if (result.error) throw result.error
    await verifyDigests()
    return result.results ?? []
  } finally { await db.destroy() }
}
