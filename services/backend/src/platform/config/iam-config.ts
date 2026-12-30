import { ConfigurationError, type AppEnvironment } from './config.js'

export interface ContactKeyring { active: string; keys: Readonly<Record<string,string>> }
export interface WebConfig { origin: string; keyFile: string; certFile: string }
export interface IamConfig { identityUrl: string; tenantUrl: string; pepper: string; contact?: Readonly<ContactKeyring>; web?: Readonly<WebConfig> }
function contactConfig(env:NodeJS.ProcessEnv,pepper:string):Readonly<ContactKeyring>|undefined {
  const raw=env.ARAMA_CONTACT_KEYS, active=env.ARAMA_CONTACT_ACTIVE_KEY
  if(!raw&&!active)return undefined
  let parsed:unknown
  try { parsed=JSON.parse(raw??'') } catch { throw new ConfigurationError('ARAMA_CONTACT_KEYS') }
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw new ConfigurationError('ARAMA_CONTACT_KEYS')
  const entries=Object.entries(parsed)
  if(entries.length<1||entries.length>8||entries.some(([k,v])=>!/^[a-z0-9_-]{1,24}$/.test(k)||typeof v!=='string'||!/^[0-9a-f]{64}$/i.test(v)||v.toLowerCase()===pepper.toLowerCase())
    ||new Set(entries.map(([,v])=>String(v).toLowerCase())).size!==entries.length)throw new ConfigurationError('ARAMA_CONTACT_KEYS')
  if(!active||!Object.hasOwn(parsed,active))throw new ConfigurationError('ARAMA_CONTACT_ACTIVE_KEY')
  return Object.freeze({active,keys:Object.freeze(Object.fromEntries(entries) as Record<string,string>)})
}
function webConfig(env:NodeJS.ProcessEnv):Readonly<WebConfig>|undefined {
  const origin=env.ARAMA_WEB_ORIGIN,keyFile=env.ARAMA_WEB_TLS_KEY_FILE,certFile=env.ARAMA_WEB_TLS_CERT_FILE
  if(!origin&&!keyFile&&!certFile)return undefined
  let u:URL
  try{u=new URL(origin??'')}catch{throw new ConfigurationError('ARAMA_WEB_ORIGIN')}
  if(u.protocol!=='https:'||!['127.0.0.1','localhost','[::1]'].includes(u.hostname)||u.origin!==origin||!keyFile||!certFile||keyFile===certFile)
    throw new ConfigurationError('ARAMA_WEB_ORIGIN')
  return Object.freeze({origin:origin!,keyFile,certFile})
}
export function loadIamConfig(env: NodeJS.ProcessEnv, environment: AppEnvironment): Readonly<IamConfig> | undefined {
  const identityUrl=env.ARAMA_IDENTITY_URL, tenantUrl=env.ARAMA_TENANT_URL, pepper=env.ARAMA_AUTH_PEPPER
  if (!identityUrl && !tenantUrl && !pepper) {
    if(env.ARAMA_CONTACT_KEYS||env.ARAMA_CONTACT_ACTIVE_KEY||env.ARAMA_WEB_ORIGIN||env.ARAMA_WEB_TLS_KEY_FILE||env.ARAMA_WEB_TLS_CERT_FILE)throw new ConfigurationError('ARAMA_IDENTITY_URL')
    return undefined
  }
  const passwords:string[]=[]
  for (const [value, role, key] of [[identityUrl,'arama_identity_runtime','ARAMA_IDENTITY_URL'],[tenantUrl,'arama_tenant_runtime','ARAMA_TENANT_URL']] as const) {
    let u: URL
    try { u=new URL(value ?? '') } catch { throw new ConfigurationError(key) }
    if (!['postgres:','postgresql:'].includes(u.protocol) || !['127.0.0.1','localhost','[::1]'].includes(u.hostname)
      || u.pathname!==(environment==='test'?'/arama_test':'/arama_dev') || u.username!==role || !u.password || u.search || u.hash) throw new ConfigurationError(key)
    try { passwords.push(decodeURIComponent(u.password)) } catch { throw new ConfigurationError(key) }
  }
  if (!pepper || !/^[a-f0-9]{64}$/i.test(pepper)) throw new ConfigurationError('ARAMA_AUTH_PEPPER')
  if (passwords[0]===passwords[1]) throw new ConfigurationError('ARAMA_TENANT_URL')
  const contact=contactConfig(env,pepper),web=webConfig(env)
  return Object.freeze({identityUrl:identityUrl!,tenantUrl:tenantUrl!,pepper,...(contact?{contact}:{}),...(web?{web}:{})})
}
