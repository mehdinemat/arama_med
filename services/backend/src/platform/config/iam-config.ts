import { ConfigurationError, type AppEnvironment } from './config.js'

export interface IamConfig { identityUrl: string; tenantUrl: string; pepper: string }
export function loadIamConfig(env: NodeJS.ProcessEnv, environment: AppEnvironment): Readonly<IamConfig> | undefined {
  const identityUrl=env.ARAMA_IDENTITY_URL, tenantUrl=env.ARAMA_TENANT_URL, pepper=env.ARAMA_AUTH_PEPPER
  if (!identityUrl && !tenantUrl && !pepper) return undefined
  for (const [value, role, key] of [[identityUrl,'arama_identity_runtime','ARAMA_IDENTITY_URL'],[tenantUrl,'arama_tenant_runtime','ARAMA_TENANT_URL']] as const) {
    let u: URL
    try { u=new URL(value ?? '') } catch { throw new ConfigurationError(key) }
    if (!['postgres:','postgresql:'].includes(u.protocol) || !['127.0.0.1','localhost','[::1]'].includes(u.hostname)
      || u.pathname!==(environment==='test'?'/arama_test':'/arama_dev') || u.username!==role || !u.password || u.search || u.hash) throw new ConfigurationError(key)
  }
  if (!pepper || !/^[a-f0-9]{64}$/i.test(pepper)) throw new ConfigurationError('ARAMA_AUTH_PEPPER')
  if (new URL(identityUrl!).password===new URL(tenantUrl!).password) throw new ConfigurationError('ARAMA_TENANT_URL')
  return Object.freeze({identityUrl:identityUrl!,tenantUrl:tenantUrl!,pepper})
}
