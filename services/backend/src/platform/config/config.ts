import { loadIamConfig, type IamConfig } from './iam-config.js'
export type AppEnvironment = 'development' | 'test'
export interface Config {
  environment: AppEnvironment
  httpHost: '127.0.0.1' | '::1'
  httpPort: number
  httpMaxActive: number
  telemetryIntervalMs?: number
  databaseUrl?: string
  iam?: Readonly<IamConfig>
  dbPoolMax: number
  dbTimeoutMs: number
  workerIntervalMs: number
  workerUrl?: string
}

export class ConfigurationError extends Error {
  constructor(public readonly field: string) {
    // No raw environment values, URLs, credentials or validation exceptions.
    super(`Invalid or unsupported configuration: ${field}`)
    this.name = 'ConfigurationError'
  }
}

function integer(env: NodeJS.ProcessEnv, key: string, defaultValue: number, min: number, max: number): number {
  const raw = env[key]
  if (raw === undefined) return defaultValue
  if (!/^\d+$/.test(raw)) throw new ConfigurationError(key)
  const value = Number(raw)
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new ConfigurationError(key)
  return value
}

function databaseUrl(raw: string | undefined, environment: AppEnvironment): string | undefined {
  if (!raw) return undefined
  const fail = (): never => { throw new ConfigurationError('ARAMA_DATABASE_URL') }
  let url: URL
  try { url = new URL(raw) } catch { return fail() }
  // Development probe only. No remote hosts, query options, privileged role or actual clinical databases.
  const allowedDb = environment === 'test' ? '/arama_test' : '/arama_dev'
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
    url.pathname !== allowedDb ||
    url.username !== 'arama_probe' ||
    !url.password ||
    url.search ||
    url.hash
  ) return fail()
  try { decodeURIComponent(url.password) } catch { return fail() }
  return raw
}

function workerUrl(env: NodeJS.ProcessEnv, environment: AppEnvironment, iam?: Readonly<IamConfig>): string | undefined {
  const raw=env.ARAMA_WORKER_URL
  if(!raw)return undefined
  const fail=():never=>{throw new ConfigurationError('ARAMA_WORKER_URL')}
  let u:URL
  try{u=new URL(raw)}catch{return fail()}
  if(!['postgres:','postgresql:'].includes(u.protocol)||!['127.0.0.1','localhost','[::1]'].includes(u.hostname)
    ||u.pathname!==(environment==='test'?'/arama_test':'/arama_dev')||u.username!=='arama_worker_runtime'||!u.password||u.search||u.hash)return fail()
  try{decodeURIComponent(u.password)}catch{return fail()}
  for(const other of [env.ARAMA_DATABASE_URL,env.ARAMA_MIGRATION_URL,iam?.identityUrl,iam?.tenantUrl]){
    if(other){try{if(decodeURIComponent(new URL(other).password)===decodeURIComponent(u.password))return fail()}catch{return fail()}}
  }
  return raw
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Readonly<Config> {
  // Workspace installation on Node 22 remains supported for Android CI; backend runtime is Node 24 only.
  if (process.versions.node.split('.')[0] !== '24') throw new ConfigurationError('NODE_VERSION')
  const environment = env.ARAMA_ENV ?? 'development'
  if (environment !== 'development' && environment !== 'test') throw new ConfigurationError('ARAMA_ENV')
  // Refuse ambiguous production invocation even if ARAMA_ENV is omitted.
  if (env.NODE_ENV && !['development', 'test'].includes(env.NODE_ENV)) throw new ConfigurationError('NODE_ENV')
  const httpHost = env.ARAMA_HTTP_HOST ?? '127.0.0.1'
  if (httpHost !== '127.0.0.1' && httpHost !== '::1') throw new ConfigurationError('ARAMA_HTTP_HOST')
  const iam = loadIamConfig(env, environment)
  const config: Config = {
    environment,
    httpHost,
    httpPort: integer(env, 'ARAMA_HTTP_PORT', 3100, environment === 'test' ? 0 : 1024, 65535),
    httpMaxActive: integer(env,'ARAMA_HTTP_MAX_ACTIVE',64,1,256),
    ...(env.ARAMA_TELEMETRY_INTERVAL_MS===undefined?{}:{telemetryIntervalMs:integer(env,'ARAMA_TELEMETRY_INTERVAL_MS',5000,1000,60000)}),
    databaseUrl: databaseUrl(env.ARAMA_DATABASE_URL, environment),
    ...(iam ? { iam } : {}),
    workerUrl: workerUrl(env,environment,iam),
    dbPoolMax: integer(env, 'ARAMA_DB_POOL_MAX', 4, 1, 10),
    dbTimeoutMs: integer(env, 'ARAMA_DB_TIMEOUT_MS', 2000, 100, 10000),
    workerIntervalMs: integer(env, 'ARAMA_WORKER_INTERVAL_MS', 5000, 100, 60000),
  }
  return Object.freeze(config)
}
