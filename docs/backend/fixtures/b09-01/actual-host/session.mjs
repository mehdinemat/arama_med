// SYNTHETIC B09-01B ONLY. Do not import into patient or production bundles.
// No auth, durable commit, network, clinical interpretation or WebView interface.
const VERSION='1.0-draft';
const MAX_BYTES=262144, MAX_MESSAGES=8192;
const exact=(x,keys)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const int=(x,min,max)=>Number.isSafeInteger(x)&&x>=min&&x<=max;
const number=(x,min,max)=>typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max;
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
function requireThat(ok, code){if(!ok)throw new Error(code);}
export function boundedJson(x){
  // postMessage structured-clones before delivery, so this is not a pre-clone memory limit.
  // Reject non-JSON values, cycles, exotic containers and pathological depth/size before sorting/hashing.
  let nodes=0,chars=0; const seen=new WeakSet();
  function visit(v,depth){
    requireThat(++nodes<=16000&&depth<=10,'json-budget');
    if(v===null||typeof v==='boolean')return;
    if(typeof v==='number'){requireThat(Number.isFinite(v),'json-number');return;}
    if(typeof v==='string'){chars+=v.length;requireThat(v.length<=256&&chars<=MAX_BYTES,'json-string');return;}
    requireThat(typeof v==='object'&&!seen.has(v),'json-type'); seen.add(v);
    if(Array.isArray(v)){
      requireThat(v.length<=128&&Object.keys(v).length===v.length,'json-array');
      for(const i of v)visit(i,depth+1);
    }else{
      requireThat(Object.getPrototypeOf(v)===Object.prototype,'json-object');
      const keys=Object.keys(v);requireThat(keys.length<=64,'json-keys');
      for(const k of keys){chars+=k.length;requireThat(k.length<=80&&!['__proto__','constructor','prototype'].includes(k),'json-key');visit(v[k],depth+1);}
    }
  }
  visit(x,0);
  requireThat(new TextEncoder().encode(JSON.stringify(x)).length<=MAX_BYTES,'json-bytes');
  return x;
}
export function canonical(v){
  return v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?'['+v.map(canonical).join(',')+']':'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
}
export async function digest(v){
  boundedJson(v);const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(v)));
  return [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
const neutral={stages:0,minSeconds:0,minimum:1,pass:70,response:0,breaks:0,breakSec:10,down:50,overrides:{},appearance:{volume:40,music:false,voice:false,visual:true,feedback:'full',hand:'right',sensitivity:1,tolerance:1,showMs:0,theme:'default',size:1,distractions:1,rewards:true,choice:true,canPause:true}};
// Declarative subset ONLY; fail closed on unknown schema keyword. It is not a general JSON Schema processor.
function matches(v,s){
  if(exact(s,['anyOf']))return Array.isArray(s.anyOf)&&s.anyOf.some(x=>matches(v,x));
  if(exact(s,['type']))return s.type==='null'?v===null:s.type==='boolean'?typeof v==='boolean':false;
  if(exact(s,['type','minimum','maximum']))return s.type==='integer'?int(v,s.minimum,s.maximum):s.type==='number'&&number(v,s.minimum,s.maximum);
  if(exact(s,['type','maxItems','items']))return s.type==='array'&&Array.isArray(v)&&v.length<=s.maxItems&&v.every(x=>matches(x,s.items));
  return false;
}
function validateLaunch(config,rules,revision,entry,metrics){
  boundedJson(config);boundedJson(rules);boundedJson(metrics);
  requireThat(exact(config,['patientId','therapistId','assignmentId','sessionId','gameId','difficultyConfig','sessionDuration','allowedLevels','maxAttempts','language','accessibilitySettings']),'config-shape');
  requireThat(['patientId','therapistId','assignmentId','sessionId'].every(k=>id(config[k])&&config[k].startsWith('fixture-')),'synthetic-alias');
  requireThat(exact(entry,['gameId','gameVersion','artifact','artifactSha256','bytes'])&&entry.gameId===config.gameId&&/^[a-z][a-z0-9-]{0,39}$/.test(entry.gameId)&&/^\d+\.\d+\.\d+$/.test(entry.gameVersion)&&entry.artifact==='child-fixture-'+entry.gameId+'.html'&&hash(entry.artifactSha256)&&int(entry.bytes,1,1000000),'entry');
  const d=config.difficultyConfig;
  requireThat(exact(d,['level','stimuli','target','speed','complexity','hints','sound','repetitions','success','adaptive','autoAdvance'])&&int(d.level,1,3)&&int(d.stimuli,2,5)&&number(d.target,.8,1.15)&&number(d.speed,.6,1.5)&&int(d.complexity,1,3)&&typeof d.hints==='boolean'&&d.sound===false&&int(d.repetitions,1,20)&&int(d.success,1,100)&&d.adaptive===false&&d.autoAdvance===false,'fixed-config');
  requireThat(Array.isArray(config.allowedLevels)&&config.allowedLevels.length===1&&config.allowedLevels[0]===d.level&&int(config.maxAttempts,1,100)&&int(config.sessionDuration,10,900)&&['fa','en'].includes(config.language)&&exact(config.accessibilitySettings,['reducedMotion'])&&typeof config.accessibilitySettings.reducedMotion==='boolean','limits');
  requireThat(typeof rules?.appearance?.canPause==='boolean'&&canonical({...rules,appearance:{...rules.appearance,canPause:true}})===canonical(neutral),'neutral-rules');
  requireThat(int(revision,1,2147483647)&&Object.keys(metrics).length>0,'revision/metrics');
}
export class FixtureSession{
  #grant;#phase='new';#sequence=0;#out=0;#ids=new Set();#rejections=0;#accepted=0;
  #ms=0;#checkpoint=null;#candidate=null;#stored=null;#terminal=null;#terminalMs=null;#busy=false;
  constructor(grant){this.#grant=grant;}
  static async create({config,runnerRules,assignmentRevision,entry,metrics,nonce=crypto.randomUUID()}){
    validateLaunch(config,runnerRules,assignmentRevision,entry,metrics);requireThat(id(nonce),'nonce');
    const grant=structuredClone({config,runnerRules,assignmentRevision,entry,metrics,nonce});
    grant.configSha256=await digest({config:grant.config,runnerRules:grant.runnerRules,assignmentRevision:grant.assignmentRevision});
    return new FixtureSession(grant);
  }
  state(){return {phase:this.#phase,accepted:this.#accepted,rejected:this.#rejections,lastSeq:this.#sequence,checkpoint:!!this.#checkpoint,candidate:!!this.#candidate,stored:!!this.#stored,reportSha256:this.#stored?.reportSha256??null};}
  binding(){const g=this.#grant;return {sessionId:g.config.sessionId,nonce:g.nonce,configSha256:g.configSha256};}
  #send(kind,payload){
    const sequence=++this.#out;
    return {bridgeVersion:VERSION,kind,messageId:'host-'+sequence,sessionId:this.#grant.config.sessionId,nonce:this.#grant.nonce,sequence,payload:structuredClone(payload)};
  }
  bootstrap(){
    requireThat(this.#phase==='new','phase');this.#phase='bootstrapped';
    return this.#send('bootstrap',{expectedGameId:this.#grant.entry.gameId,expectedArtifactSha256:this.#grant.entry.artifactSha256});
  }
  initialize(){
    requireThat(this.#phase==='ready','phase');this.#phase='initializing';
    const {config,runnerRules,assignmentRevision,configSha256}=this.#grant;
    return this.#send('init',{config,runnerRules,assignmentRevision,configSha256});
  }
  close(){
    // No reopen or re-use of a session after a navigation, logout or revocation.
    this.#phase='closed';this.#checkpoint=null;this.#candidate=null;this.#stored=null;this.#ids.clear();
  }
  revoke(){
    requireThat(!['new','closed'].includes(this.#phase),'phase');
    const m=this.#send('command',{name:'revoke'});this.close();return m;
  }
  // Manual local checkpoint only: there is deliberately NO durable ACK/commit.
  simulateFixtureCommit(){
    requireThat(this.#phase==='pending'&&this.#candidate&&!this.#stored,'phase');
    this.#stored=structuredClone(this.#candidate);
  }
  #reply(m,result){return this.#send('deliveryResult',{replyTo:m.messageId,result,ack:result==='accepted'?this.#grant.config.sessionId:null});}
  #validateReport(r,checkpoint){
    const g=this.#grant,{config,entry,metrics}=g;
    requireThat(exact(r,['schemaVersion','sessionId','gameId','gameVersion','artifactSha256','assignmentRevision','effectiveSettingsSha256','activeMs','pausedMs','reason','trials','comparisonContext']),'report-shape');
    requireThat(r.schemaVersion===VERSION&&r.sessionId===config.sessionId&&r.gameId===entry.gameId&&r.gameVersion===entry.gameVersion&&r.artifactSha256===entry.artifactSha256&&r.assignmentRevision===g.assignmentRevision&&r.effectiveSettingsSha256===g.configSha256,'report-binding');
    requireThat(int(r.activeMs,this.#ms,config.sessionDuration*1000)&&int(r.pausedMs,0,86400000)&&Array.isArray(r.trials)&&r.trials.length<=config.maxAttempts,'report-limits');
    requireThat(checkpoint?r.reason==='interrupted':this.#terminal==='sessionAbandoned'?['exit','interrupted'].includes(r.reason):this.#terminal==='sessionCompleted'&&['limit','timeout'].includes(r.reason),'report-reason');
    if(!checkpoint){
      requireThat(r.activeMs===this.#terminalMs,'terminal-clock');
      if(r.reason==='limit')requireThat(r.trials.length===config.maxAttempts&&r.trials.every(t=>t.status!=='none'),'attempt-limit');
      if(r.reason==='timeout')requireThat(r.activeMs===config.sessionDuration*1000,'time-limit');
    }
    requireThat(g.runnerRules.appearance.canPause||r.pausedMs===0,'pause-limit');
    const prior=this.#checkpoint?.checkpoint;
    if(prior){
      requireThat(r.pausedMs>=prior.pausedMs&&r.trials.length>=prior.trials.length,'checkpoint-regression');
      // Previously completed trials cannot change. A single trailing partial trial may evolve.
      for(const [i,t] of prior.trials.entries())if(t.status!=='none')
        requireThat(canonical(t)===canonical(r.trials[i]),'completed-trial-conflict');
    }
    const cc=r.comparisonContext;
    requireThat(exact(cc,['viewportCssPx','inputKind'])&&Array.isArray(cc.viewportCssPx)&&cc.viewportCssPx.length===2&&cc.viewportCssPx.every(x=>int(x,1,16384))&&['touch','mouse','pen','mixed','unknown'].includes(cc.inputKind),'comparison');
    let end=0;
    for(const [i,t] of r.trials.entries()){
      requireThat(exact(t,['index','startMs','endMs','status','level','configSha256','rtMs','hints','retry','metrics'])&&t.index===i+1&&int(t.startMs,end,r.activeMs)&&int(t.endMs,t.startMs,r.activeMs)&&['ok','error','none'].includes(t.status)&&(t.status!=='none'||i===r.trials.length-1)&&t.level===config.difficultyConfig.level&&t.configSha256===g.configSha256&&(t.rtMs===null||int(t.rtMs,0,t.endMs-t.startMs))&&int(t.hints,0,10000)&&typeof t.retry==='boolean','trial');
      requireThat(t.metrics&&Object.getPrototypeOf(t.metrics)===Object.prototype&&Object.keys(t.metrics).length<=32&&Object.entries(t.metrics).every(([k,v])=>Object.hasOwn(metrics,k)&&matches(v,metrics[k].schema)),'metric');
      end=t.endMs;
    }
  }
  reject(){
    this.#rejections++;
    if(this.#rejections>=16)this.close();
    return {accepted:false};
  }
  async receive(m){
    // Caller serializes receives; a direct concurrent call is rejected.
    if(this.#busy||this.#phase==='closed')return this.reject();
    this.#busy=true;
    try{
      boundedJson(m);
      const g=this.#grant,p=m.payload;
      requireThat(exact(m,['bridgeVersion','kind','messageId','sessionId','nonce','sequence','payload'])&&m.bridgeVersion===VERSION&&id(m.messageId)&&!this.#ids.has(m.messageId)&&m.sessionId===g.config.sessionId&&m.nonce===g.nonce&&int(m.sequence,1,MAX_MESSAGES)&&m.sequence===this.#sequence+1,'envelope');
      let next=this.#phase,reply=null,clock=this.#ms,checkpoint=this.#checkpoint,candidate=this.#candidate,terminal=this.#terminal,terminalMs=this.#terminalMs;
      if(m.kind==='ready'){
        requireThat(next==='bootstrapped'&&exact(p,['gameId','gameVersion','artifactSha256'])&&p.gameId===g.entry.gameId&&p.gameVersion===g.entry.gameVersion&&p.artifactSha256===g.entry.artifactSha256,'ready');next='ready';
      }else if(m.kind==='initAccepted'){
        requireThat(next==='initializing'&&exact(p,['configSha256'])&&p.configSha256===g.configSha256,'init');next='initialized';
      }else if(m.kind==='event'){
        requireThat(exact(p,['name','activeMs'])&&int(p.activeMs,clock,g.config.sessionDuration*1000),'event');
        if(p.name==='sessionStarted'&&next==='initialized')next='running';
        else if(p.name==='sessionPaused'&&next==='running'&&g.runnerRules.appearance.canPause)next='paused';
        else if(p.name==='sessionResumed'&&next==='paused'&&g.runnerRules.appearance.canPause)next='running';
        else if(['trialCompleted','levelCompleted','exitRequested','gameError'].includes(p.name)&&['running','paused'].includes(next)){}
        else if(['sessionCompleted','sessionAbandoned'].includes(p.name)&&['running','paused'].includes(next)){next='terminal';terminal=p.name;terminalMs=p.activeMs;}
        else throw Error('event-state');
        clock=p.activeMs;
      }else if(m.kind==='checkpoint'){
        requireThat(['running','paused'].includes(next)&&exact(p,['checkpointSha256','checkpoint'])&&hash(p.checkpointSha256),'checkpoint');
        this.#validateReport(p.checkpoint,true);requireThat(await digest(p.checkpoint)===p.checkpointSha256,'checkpoint-hash');
        checkpoint=structuredClone(p);clock=p.checkpoint.activeMs;
      }else if(m.kind==='deliver'){
        requireThat(['terminal','pending','finished'].includes(next)&&exact(p,['reportSha256','report'])&&hash(p.reportSha256),'deliver');
        this.#validateReport(p.report,false);requireThat(await digest(p.report)===p.reportSha256,'report-hash');
        if(candidate&&canonical(candidate)!==canonical(p)){
          reply='quarantined';next='closed';
        }else{
          candidate=structuredClone(p);clock=p.report.activeMs;
          if(this.#stored){requireThat(canonical(this.#stored)===canonical(p),'stored-conflict');reply='accepted';next='finished';}
          else{reply='pending';next='pending';}
        }
      }else throw Error('kind');
      // Close/revoke can happen while crypto.subtle awaits; never resurrect a closed session.
      requireThat(this.#phase!=='closed','closed');
      this.#sequence=m.sequence;this.#ids.add(m.messageId);this.#accepted++;this.#phase=next;this.#ms=clock;
      this.#checkpoint=checkpoint;this.#candidate=candidate;this.#terminal=terminal;this.#terminalMs=terminalMs;
      const response=reply?this.#reply(m,reply):null;
      if(next==='closed')this.close();
      return {accepted:true,response};
    }catch{return this.reject();}
    finally{this.#busy=false;}
  }
}
