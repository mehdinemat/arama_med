import { Kysely, PostgresDialect, sql } from 'kysely'
import pg from 'pg'
import type { Config } from '../config/config.js'

export type ProbeStatus = 'available' | 'unavailable' | 'not_configured'
export interface DatabaseProbe {
  check(): Promise<ProbeStatus>
  close(): Promise<void>
}

// Probe can read the final schema marker only; no domain privileges.
export function createDatabaseProbe(config: Readonly<Config>): DatabaseProbe {
  if (!config.databaseUrl) return {
    async check() { return 'not_configured' },
    async close() {},
  }
  const pool = new pg.Pool({
    connectionString: config.databaseUrl,
    max: config.dbPoolMax,
    connectionTimeoutMillis: config.dbTimeoutMs,
    query_timeout: config.dbTimeoutMs,
    statement_timeout: config.dbTimeoutMs,
    idleTimeoutMillis: 10000,
    application_name: 'arama_b06_02_probe',
    allowExitOnIdle: true,
  })
  // pg emits errors for idle connections. Avoid unhandled events or raw logs.
  pool.on('error', () => {})
  const db = new Kysely<Record<never, never>>({ dialect: new PostgresDialect({ pool }) })
  let closing = false
  let closed: Promise<void> | undefined
  return {
    async check() {
      if (closing) return 'unavailable'
      try {
        const marker = await sql`SELECT stage FROM arama_meta.schema_health WHERE stage = ${config.iam ? 'B06-03b-catalog' : 'B06-02'}`.execute(db)
        return marker.rows.length === 1 ? 'available' : 'unavailable'
      } catch {
        return 'unavailable'
      }
    },
    close() {
      if (!closed) {
        closing = true
        closed = db.destroy()
      }
      return closed
    },
  }
}
