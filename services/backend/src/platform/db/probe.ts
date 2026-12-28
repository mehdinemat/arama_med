import { Kysely, PostgresDialect, sql } from 'kysely'
import pg from 'pg'
import type { Config } from '../config/config.js'

export type ProbeStatus = 'available' | 'unavailable' | 'not_configured'
export interface DatabaseProbe {
  check(): Promise<ProbeStatus>
  close(): Promise<void>
}

// No application schema or write interface in B06-01. The probe role should only connect/SELECT 1.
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
    application_name: 'arama_b06_01_probe',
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
        await sql`select 1`.execute(db)
        return 'available'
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
