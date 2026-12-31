import {AramaClient, ApiError, type Result} from '../../api-client/src/index'
import {readDomain,prepareDomain,type DomainState,type ReadIntent,type Mutation} from './domain'
import {commandKinds,decodeMarker,sameMarker,type RecoveryMarker,type CommandJournal} from './recovery'
// No caller-supplied host. Physical Android uses an explicit debug-only
// adb reverse tunnel to the same loopback fixture; emulator behavior is unchanged.
export function fixtureNativeOrigin(platform:'android'|'ios',reverseTunnel=false){
  if(platform!=='android'&&platform!=='ios')throw Error('Unsupported fixture platform')
  return platform==='android'&&reverseTunnel===false?'http://10.0.2.2:3100':'http://127.0.0.1:3100'
}
export type Role = 'patient'|'therapist'|'clinic'|'operator'
type Context = Result<'contexts'>['items'][number]
type Account = Result<'me'>
type Onboarding = Result<'readOnboarding'>
export interface SecureSlot {
  get(): Promise<string|null>
  put(value:string): Promise<void>
  clear(): Promise<void>
  newKey(): Promise<string>
}
export type Options = {role:Role; deviceLabel:string; journal:CommandJournal} & (
  {kind:'native'; origin:string; slot:SecureSlot} |
  {kind:'web'; lock:<T>(fn:()=>Promise<T>)=>Promise<T>; newKey:()=>Promise<string>; logoutFence:{get:()=>boolean;set:(value:boolean)=>void}}
)
type Phase = 'boot'|'signedOut'|'challenge'|'connected'|'locked'
export type State = {phase:Phase;busy:boolean;account?:Account;contexts:Context[];selected?:Context;challengeExpiresAt?:string;onboarding?:Onboarding;myOnboarding?:Result<'myOnboarding'>['items'];error?:string;notice?:string;pendingCommand?:boolean;recoveryAvailable?:boolean;canRetry?:boolean;logoutPending?:boolean;domain?:DomainState;offline?:boolean;connectionLost?:boolean}
const allowed: Record<Role,readonly Context['role'][]> = {patient:['P','G'],therapist:['T'],clinic:['R','M','F'],operator:['O']}
const unauthorized = (e:unknown)=>e instanceof ApiError && e.status===401
const unknown = (e:unknown)=>e instanceof ApiError && e.outcomeUnknown
const message = (e:unknown) => {
  if(e instanceof ApiError){
    if(e.outcomeUnknown)return 'نتیجه درخواست نامشخص است؛ بدون بررسی، درخواست تازه ارسال نکنید.'
    if(e.status===401)return 'نشست یا کد معتبر نیست.'
    if(e.status===403)return 'دسترسی مجاز نیست.'
    if(e.status===429)return 'تعداد درخواست‌ها زیاد است. بعداً دوباره تلاش کنید.'
    if(e.status===409)return 'این عملیات با وضعیت فعلی سازگار نیست.'
    if(e.kind==='invalid_input')return 'مقدار ورودی معتبر نیست.'
    if(e.kind==='transport')return 'ارتباط با سرور برقرار نشد.'
    if(e.kind==='invalid_response')return 'پاسخ سرور با قرارداد سازگار نیست.'
  }
  return 'عملیات انجام نشد. اتصال آزمایشی یا ذخیره امن را بررسی کنید.'
}
type Scope = {accountId:string;context:Context}
type Command = {accountId:string; marker:RecoveryMarker; attempted:boolean; scope?:Scope;run:(key:string)=>Promise<void|DomainState>}
const sameScope=(a:Scope|undefined,b:Scope|undefined)=>!!a&&!!b&&a.accountId===b.accountId&&['id','role','workspaceId','siteId','recordId','recordState'].every(k=>a.context[k as keyof Context]===b.context[k as keyof Context])
const empty=(phase:Phase):State=>({phase,busy:false,contexts:[]})
export class SessionController {
  private access?:string
  private csrf?:string
  private challenge?:string
  private pending?:Command
  private recovery?:RecoveryMarker
  private state:State=empty('boot')
  private offline=false
  private generation=0
  private reconnectRequested=false
  // Latch an observed cross-tab fence even if the storage event arrives after its removal.
  private webFenceObserved=false
  private resumeScope?:Scope
  private lost=false
  private listeners=new Set<()=>void>()
  private client:AramaClient
  constructor(private options:Options,fetcher?:ConstructorParameters<typeof AramaClient>[1]){
    if(options.role==='operator'&&options.kind!=='web')throw Error('Internal web console required')
    if(options.kind==='native'&&!/^http:\/\/(10\.0\.2\.2|127\.0\.0\.1|localhost)(?::[1-9][0-9]{0,4})?$/.test(options.origin))throw Error('Fixture loopback required')
    this.client=new AramaClient(options.kind==='native'?
      {kind:'native',origin:options.origin,allowInsecureLocal:true,getAccessToken:()=>this.access}:
      {kind:'web',getCsrfToken:()=>this.csrf},fetcher)
  }
  snapshot=()=>this.state
  subscribe=(fn:()=>void)=>{this.listeners.add(fn);return ()=>{this.listeners.delete(fn)}}
  private set(patch:Partial<State>){
    this.state={...this.state,...patch,offline:this.offline,connectionLost:this.lost,
      pendingCommand:!!(this.recovery||this.pending),canRetry:!!this.pending}
    this.state.recoveryAvailable=!!this.recovery&&(!this.recovery.contextId||this.state.selected?.id===this.recovery.contextId)
    // An asynchronous response must never republish projections after a disconnect.
    if(this.offline||this.lost&&this.state.phase!=='connected')this.state={...this.state,phase:this.offline?'locked':this.state.phase,account:undefined,contexts:[],selected:undefined,domain:undefined,onboarding:undefined,myOnboarding:undefined,challengeExpiresAt:undefined,notice:undefined}
    if(this.webFenceObserved)this.state={...this.state,phase:'locked',logoutPending:true,account:undefined,contexts:[],selected:undefined,domain:undefined,onboarding:undefined,myOnboarding:undefined,challengeExpiresAt:undefined,notice:undefined,recoveryAvailable:false}
    for(const fn of this.listeners)fn()
  }
  private webFenced(){
    if(this.options.kind!=='web')return false
    try{return this.webFenceObserved||this.options.logoutFence.get()}
    catch{this.webFenceObserved=true;return true} // unavailable storage is not proof of authorization
  }
  private reset(phase:Phase,extra:Partial<State>={}){this.state={...empty(phase),busy:this.state.busy};this.set(extra)}
  private remember(){const scope=this.scope();if(scope)this.resumeScope=scope}
  private assertConnection(generation=this.generation){if(this.offline||generation!==this.generation)throw new ApiError('transport')}
  private suspend(){this.remember();this.lost=true;this.challenge=undefined;this.reset('locked',{pendingCommand:!!this.pending,logoutPending:this.state.logoutPending})}
  // Browser signals are hints, not proof of server reachability. Only a successful
  // identity/context read unlocks the UI; online never replays a write or refresh token.
  networkChanged=(available:boolean)=>{
    if(!available){
      if(this.offline)return
      this.remember();this.offline=true;this.generation++;this.reconnectRequested=false;this.suspend()
      return
    }
    if(!this.offline)return
    this.offline=false;this.set({})
    this.reconnectRequested=true
    if(!this.state.busy)void this.reconnect()
  }
  reconnect=()=>this.exclusive(async()=>{
    this.reconnectRequested=false
    if(this.state.logoutPending||this.webFenced())return
    if(!this.lost&&this.state.phase!=='connected')return
    const previous=this.state;this.reset('boot',{pendingCommand:!!this.pending})
    try{await this.identity(previous)}
    catch(e){this.suspend();throw e}
  })
  private async exclusive(fn:()=>Promise<void>,allowOffline=false){
    if(this.state.busy)return
    if(this.offline&&!allowOffline){this.set({error:'ارتباط قطع است؛ ابتدا اتصال را برقرار کنید.'});return}
    const generation=this.generation
    this.set({busy:true,error:undefined,notice:undefined})
    try{
      const run=async()=>{if(!allowOffline)this.assertConnection(generation);await fn()}
      if(this.options.kind==='web')await this.options.lock(run);else await run()
    }catch(e){
      if(e instanceof ApiError&&e.kind==='transport'&&!this.state.logoutPending&&this.state.phase!=='signedOut'&&this.state.phase!=='challenge')this.suspend()
      this.set({error:message(e)})
    }finally{
      this.set({busy:false})
      if(this.reconnectRequested&&!this.offline)void this.reconnect()
    }
  }
  private async clearNative(){if(this.options.kind==='native')await this.options.slot.clear()}
  private async drop(phase:Phase='signedOut'){this.access=undefined;this.csrf=undefined;this.challenge=undefined;this.pending=undefined;this.recovery=undefined;this.resumeScope=undefined;this.lost=false;this.reset(phase);try{await this.clearNative()}catch(e){this.reset('locked');throw e}}
  private async save(pair:Result<'verify'>){
    if(this.options.kind!=='native')throw Error('transport')
    // A replacement token is saved before exposing the session.
    await this.options.slot.put(pair.refreshToken)
    this.access=pair.accessToken
  }
  private async rotateNative(){
    if(this.options.kind!=='native')throw Error('transport')
    const generation=this.generation,old=await this.options.slot.get()
    this.assertConnection(generation)
    // Never replay a possibly consumed refresh token after lost response or crash.
    await this.options.slot.clear();this.access=undefined
    if(!old)return false
    this.assertConnection(generation)
    await this.save(await this.client.call('refresh',{body:{refreshToken:old}}))
    return true
  }
  private async webSession(refresh:boolean){
    const generation=this.generation
    this.assertConnection()
    this.csrf=(await this.client.call('webCsrf',{})).csrfToken
    this.assertConnection(generation)
    if(refresh){
      if(this.options.kind!=='web')throw Error('transport')
      // A lost rotation must not be replayed, including after reload. The
      // non-secret fence requests explicit logout/recovery instead.
      this.options.logoutFence.set(true)
      this.csrf=(await this.client.call('webRefresh',{body:{}})).csrfToken
      this.options.logoutFence.set(false)
    }
  }
  private async contexts(){
    const items:Context[]=[];let cursor:string|undefined
    const seen=new Set<string>()
    for(let i=0;i<100;i++){
      const data:Result<'contexts'>=await this.client.call('contexts',{query:{limit:50,...(cursor?{cursor}:{})}})
      for(const context of data.items)if(allowed[this.options.role].includes(context.role))items.push(context)
      if(!data.nextCursor)return items
      if(seen.has(data.nextCursor))throw Error('cursor')
      seen.add(data.nextCursor);cursor=data.nextCursor
    }
    throw Error('pagination')
  }
  private async identity(previous?:{account?:Account;selected?:Context;onboarding?:Onboarding}){
    if(this.webFenced()){this.reset('locked',{logoutPending:true});throw Error('logout pending')}
    const generation=this.generation
    this.assertConnection()
    const prior=previous?.account&&previous.selected?{accountId:previous.account.id,context:previous.selected}:this.resumeScope
    const account=await this.client.call('me',{})
    this.assertConnection(generation)
    const contexts=await this.contexts()
    this.assertConnection(generation)
    if(this.webFenced()){this.reset('locked',{logoutPending:true});throw Error('logout pending')}
    // Reconnect can restore only the same immutable scope after fresh authorization.
    const same=previous?.account?.id===account.id
    const recovery=decodeMarker(await this.options.journal.get(account.id))
    this.assertConnection(generation)
    if(this.pending&&(this.pending.accountId!==account.id||!sameMarker(this.pending.marker,recovery)))this.pending=undefined
    this.recovery=recovery
    const selected=contexts.find(context=>sameScope(prior,{accountId:account.id,context}))??(!prior&&recovery?.contextId?contexts.find(c=>c.id===recovery.contextId):undefined)
    this.resumeScope=selected?{accountId:account.id,context:selected}:undefined
    this.lost=false
    this.reset('connected',{account,contexts,selected,onboarding:same?previous?.onboarding:undefined,pendingCommand:!!this.pending})
  }
  restore=()=>this.exclusive(async()=>{
    if(this.state.logoutPending||this.webFenced()){this.reset('locked',{logoutPending:true});return}
    const previous=this.state
    this.remember()
    this.reset('boot')
    try{
      if(this.options.kind==='native'){if(!await this.rotateNative()){if(this.pending){this.suspend();throw Error('pending command requires explicit exit')}await this.drop();return}}
      else {
        await this.webSession(false)
        try{await this.identity(previous);return}catch(e){if(!unauthorized(e))throw e}
        await this.webSession(true)
      }
      await this.identity(previous)
    }catch(e){
      if(this.webFenced()){this.reset('locked',{logoutPending:true,pendingCommand:!!this.pending});throw e}
      if(this.pending||this.offline){this.suspend();throw e}
      await this.drop(unauthorized(e)?'signedOut':'locked');if(!unauthorized(e))throw e
    }
  })
  requestCode=(recipient:string)=>this.exclusive(async()=>{
    if(!['signedOut','challenge'].includes(this.state.phase))return
    if(this.webFenced()){this.reset('locked',{logoutPending:true});return}
    if(!/^fixture-[a-z0-9-]{1,60}$/.test(recipient))throw new ApiError('invalid_input')
    this.challenge=undefined;this.reset('signedOut')
    const generation=this.generation,r=await this.client.call('challenge',{body:{recipient,purpose:'login'}})
    this.assertConnection(generation)
    this.challenge=r.challengeId;this.reset('challenge',{challengeExpiresAt:r.expiresAt})
  })
  verify=(code:string)=>this.exclusive(async()=>{
    if(this.webFenced()){this.reset('locked',{logoutPending:true});return}
    if(this.state.phase!=='challenge'||!this.challenge||!/^\d{6}$/.test(code))throw new ApiError('invalid_input')
    try{
      const generation=this.generation,opt={id:this.challenge,body:{code,deviceLabel:this.options.deviceLabel}}
      if(this.options.kind==='native')await this.save(await this.client.call('verify',opt))
      else this.csrf=(await this.client.call('webVerify',opt)).csrfToken
      this.assertConnection(generation);this.challenge=undefined;await this.identity()
    }catch(e){
      // A transport failure after verify may have created a server session. Do not retry the OTP.
      if(unknown(e)||!this.challenge||!(e instanceof ApiError)||e.status===409)await this.drop('locked')
      throw e
    }
  })
  externalLogout=(observed=false)=>{
    if(this.options.kind!=='web')return
    const previouslyObserved=this.webFenceObserved
    if(!observed&&!this.webFenced())return
    if(previouslyObserved&&this.state.logoutPending)return
    this.webFenceObserved=true
    // Fence every in-flight response, including ones from an earlier account.
    // The durable opaque journal is deliberately not deleted here.
    this.generation++;this.reconnectRequested=false;this.resumeScope=undefined
    this.pending=undefined;this.recovery=undefined;this.csrf=undefined;this.challenge=undefined
    this.reset('locked',{logoutPending:true})
  }
  revalidate=()=>this.exclusive(async()=>{
    if(this.state.phase!=='connected')return
    const previous=this.state;this.remember();this.reset('boot')
    try{await this.identity(previous)}
    catch(e){this.reset('locked',{pendingCommand:!!this.pending,logoutPending:this.webFenced()});throw e}
  })
  select=(id:string)=>this.exclusive(async()=>{
    if(this.state.phase!=='connected'||!this.state.contexts.some(c=>c.id===id))return
    const previous=this.state;this.remember();this.reset('boot')
    try{
      await this.identity(previous)
      if(this.state.account?.id!==previous.account?.id)return
      const selected=this.state.contexts.find(c=>c.id===id)
      if(!selected)throw new ApiError('http',403)
      this.resumeScope={accountId:this.state.account!.id,context:selected};this.set({selected})
    }catch(e){this.reset('locked',{pendingCommand:!!this.pending,logoutPending:this.webFenced()});throw e}
  })
  private async currentSession(){
    let cursor:string|undefined;const seen=new Set<string>()
    for(let i=0;i<100;i++){
      const page:Result<'sessions'>=await this.client.call('sessions',{query:{limit:50,...(cursor?{cursor}:{})}})
      const active=page.items.find(s=>s.current)
      if(active)return active.id
      if(!page.nextCursor||seen.has(page.nextCursor))break
      seen.add(page.nextCursor);cursor=page.nextCursor
    }
    throw Error('current session unavailable')
  }
  logout=()=>this.exclusive(async()=>{
    this.pending=undefined;this.recovery=undefined;this.challenge=undefined;this.resumeScope=undefined;this.lost=false;this.reset('locked',{logoutPending:true})
    try{
      if(this.options.kind==='web'){
        this.options.logoutFence.set(true)
        this.assertConnection()
        await this.webSession(false);await this.client.call('webLogout',{body:{}})
        this.options.logoutFence.set(false)
        this.webFenceObserved=false
      }else {
        // Remove the stored token before revocation; no local re-entry if the network fails.
        this.assertConnection()
        if(await this.options.slot.get())await this.rotateNative()
        await this.clearNative()
        if(!this.access)throw Error('no access')
        await this.client.call('revoke',{id:await this.currentSession(),body:{}})
      }
      await this.drop();this.set({notice:'خروج از نشست تایید شد.'})
    }catch(e){
      try{await this.clearNative()}catch{/* remain locked */}
      if(this.options.kind==='web'&&unauthorized(e)){this.options.logoutFence.set(false);this.webFenceObserved=false;await this.drop();return}
      this.set({logoutPending:true,error:'خروج محلی انجام شد؛ لغو نشست در سرور تایید نشده است.'})
    }
  },true)
  // Native operator can abandon an unconfirmed revocation only after explicitly acknowledging it.
  abandonLocal=()=>this.exclusive(async()=>{if(this.options.kind==='native'&&this.state.logoutPending){await this.drop();this.set({notice:'نشست پیشین در سرور تایید نشده است.'})}})
  private scope():Scope|undefined{const {phase,account,selected}=this.state;return phase==='connected'&&account&&selected?{accountId:account.id,context:selected}:undefined}
  private stillScope(scope:Scope){return !this.offline&&sameScope(scope,this.scope())&&!this.webFenced()}
  domainRead=(intent:ReadIntent)=>this.exclusive(async()=>{
    const scope=this.scope();if(!scope)return
    // PUT of exact fixture bytes is same-content idempotent, not an operation-record command.
    if(intent.kind==='assetUpload'&&(this.pending||this.recovery||this.state.account&&decodeMarker(await this.options.journal.get(this.state.account.id))))return
    const before=this.state,domain=before.domain??{},generation=this.generation
    this.set({domain:undefined})
    let validated=false
    try{
      await this.identity(before);if(!this.stillScope(scope))return
      validated=true
      const result=await readDomain(this.client,scope.context,domain,intent,()=>{this.assertConnection(generation);if(!this.stillScope(scope))throw new ApiError('transport')})
      if(this.stillScope(scope))this.set({domain:result})
    }catch(e){if(!validated||unauthorized(e))this.reset('locked',{pendingCommand:!!this.pending,logoutPending:this.webFenced()});else this.set({domain:undefined});throw e}
  })
  domainMutate=(intent:Mutation)=>this.exclusive(async()=>{
    const scope=this.scope();if(!scope||this.pending||this.recovery)return
    const run=prepareDomain({...scope.context},this.state.domain??{},JSON.parse(JSON.stringify(intent)) as Mutation)
    await this.command(commandKinds[intent.kind],key=>run(this.client,key),scope)
  })
  private command=async(kind:string,run:(key:string)=>Promise<void|DomainState>,scope?:Scope)=>{
    const account=this.state.account
    if(this.state.phase!=='connected'||!account||this.pending||this.recovery)return
    const generation=this.generation
    // Each web tab reads the same account/role journal under the existing cross-tab lock.
    // The marker is durably written before ANY request is sent, even if the app dies.
    const existing=decodeMarker(await this.options.journal.get(account.id))
    if(existing){this.recovery=existing;this.set({});return}
    const key=await (this.options.kind==='native'?this.options.slot.newKey():this.options.newKey())
    this.assertConnection(generation)
    const marker:RecoveryMarker={version:1,key,kind,...(scope?{contextId:scope.context.id}:{})}
    decodeMarker(JSON.stringify(marker))
    await this.options.journal.put(account.id,JSON.stringify(marker))
    this.recovery=marker
    this.pending={accountId:account.id,marker,run,scope,attempted:false}
    await this.executePending()
  }
  private async forget(accountId:string,marker:RecoveryMarker){
    // If deletion fails, retain the marker and block further writes; next restore can
    // safely reconcile the already acknowledged command.
    this.pending=undefined;this.set({})
    const current=decodeMarker(await this.options.journal.get(accountId))
    if(!sameMarker(current,marker))throw Error('Recovery journal changed')
    await this.options.journal.clear(accountId)
    this.pending=undefined;this.recovery=undefined;this.set({})
  }
  private async executePending(){
    const cmd=this.pending
    if(!cmd||this.state.account?.id!==cmd.accountId||this.state.phase!=='connected')return
    const previous=this.state,generation=this.generation
    // Re-check account under the web lock before a command that might otherwise
    // be executed with a different browser tab's cookies.
    try{
      await this.identity(previous)
      if(this.state.account?.id!==cmd.accountId||this.pending!==cmd||!sameMarker(this.recovery,cmd.marker))return
      if(this.options.kind==='web')await this.webSession(false)
      this.assertConnection(generation)
      if(this.webFenced())throw Error('logout pending')
    }catch(e){this.reset('locked',{pendingCommand:!!this.pending,logoutPending:this.webFenced()});throw e}
    if(cmd.scope&&!this.stillScope(cmd.scope)){this.set({pendingCommand:true});throw new ApiError('http',403)}
    let result:void|DomainState
    const wasAttempted=cmd.attempted
    cmd.attempted=true
    try{
      result=await cmd.run(cmd.marker.key)
    }catch(e){
      // A definitive failure of the first attempt can clear the marker. A subsequent
      // 401/404/409 cannot prove a previous ambiguous request didn't commit.
      if(!wasAttempted&&e instanceof ApiError&&!unknown(e))await this.forget(cmd.accountId,cmd.marker)
      if(unauthorized(e))this.reset('locked',{logoutPending:this.webFenced()})
      throw e
    }
    await this.forget(cmd.accountId,cmd.marker)
    // An acknowledged command must not be repeated even if context reload fails.
    this.set({pendingCommand:false})
    this.assertConnection(generation)
    try{await this.identity(this.state)}catch(e){this.reset('locked');throw e}
    if(result&&cmd.scope&&this.stillScope(cmd.scope))this.set({domain:result})
    this.set({notice:'پاسخ عملیات از سرور دریافت شد.'})
  }
  retryCommand=()=>this.exclusive(()=>this.executePending())
  reconcileCommand=()=>this.exclusive(async()=>{
    const account=this.state.account,marker=this.recovery,previous=this.state,generation=this.generation
    if(!account||!marker||this.state.phase!=='connected')return
    await this.identity(previous)
    if(this.state.account?.id!==account.id||!sameMarker(this.recovery,marker))return
    if(marker.contextId!==undefined&&this.state.selected?.id!==marker.contextId)throw new ApiError('http',403)
    if(this.options.kind==='web')await this.webSession(false)
    this.assertConnection(generation)
    const body={commandKind:marker.kind,clientKey:marker.key}
    const result=marker.contextId?await this.client.call('recoverScoped',{contextId:marker.contextId,body}):await this.client.call('recoverSelf',{body})
    await this.forget(account.id,marker)
    this.assertConnection(generation)
    this.set({domain:undefined,notice:result.state==='committed'?'سرور ثبت عملیات قبلی را تأیید کرد؛ اطلاعات را دوباره دریافت کنید.':'سرور کلید قبلی را بست؛ عملیات قبلی ثبت نشده و دیگر قابل اجرا نیست. پس از بررسی اطلاعات می‌توانید درخواست تازه بسازید.'})
  })
  updateAccount=(displayName:string,revision:string)=>this.exclusive(async()=>{
    const account=this.state.account,name=displayName.trim()
    if(this.state.phase!=='connected'||!account||account.revision!==revision||!name||name.length>200||name===account.displayName)throw new ApiError('invalid_input')
    await this.command('updateMe',async key=>{const result=await this.client.call('updateMe',{revision,idempotencyKey:key,body:{displayName:name}});if(result.id!==account.id||result.displayName!==name)throw new ApiError('invalid_response',undefined,undefined,undefined,undefined,true)})
  })
  privatePractice=(name:string,timezone:string)=>this.exclusive(async()=>{
    if(this.options.role!=='therapist')return
    await this.command('privatePractice',async key=>{await this.client.call('privatePractice',{idempotencyKey:key,body:{name,timezone}})})
  })
  onboarding=(name:string,timezone:string)=>this.exclusive(async()=>{
    const kind=this.options.role
    if(kind!=='clinic'&&kind!=='therapist')return
    await this.command('requestOnboarding',async key=>{const onboarding=await this.client.call('requestOnboarding',{idempotencyKey:key,body:{kind,name,timezone}});this.set({onboarding})})
  })
  readOnboarding=(id:string)=>this.exclusive(async()=>{
    if(this.state.phase!=='connected'||!['therapist','clinic'].includes(this.options.role))return
    const previous=this.state;await this.identity(previous)
    if(this.state.account?.id!==previous.account?.id)return
    const generation=this.generation,onboarding=await this.client.call('readOnboarding',{id})
    this.assertConnection(generation);this.set({onboarding})
  })
  listOnboarding=()=>this.exclusive(async()=>{
    if(this.state.phase!=='connected'||!['therapist','clinic'].includes(this.options.role))return
    const previous=this.state;await this.identity(previous)
    if(this.state.account?.id!==previous.account?.id)return
    const generation=this.generation,items:Result<'myOnboarding'>['items']=[],seen=new Set<string>()
    let cursor:string|undefined
    for(let i=0;i<100;i++){
      const data:Result<'myOnboarding'>=await this.client.call('myOnboarding',{query:{limit:50,...(cursor?{cursor}:{})}})
      this.assertConnection(generation)
      items.push(...data.items.filter(r=>r.kind===this.options.role))
      if(!data.nextCursor){this.set({myOnboarding:items});return}
      if(seen.has(data.nextCursor))throw Error('cursor');seen.add(data.nextCursor);cursor=data.nextCursor
    }
    throw Error('pagination')
  })
  acceptInvitation=(id:string,token:string)=>this.exclusive(async()=>{if(this.options.role==='operator')return;await this.command('acceptInvitation',async key=>{await this.client.call('acceptInvitation',{id,idempotencyKey:key,body:{token}})})})
}
