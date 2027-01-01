// DESIGN FIXTURE ONLY. No engine, auth, actual API, clinical data, storage or native bridge.
// Do not import into application bundles. This harness exercises a narrow synthetic transport.
'use strict';
const childOrigin = document.body.dataset.childOrigin;
const frame = document.querySelector('#child');
const nonce = crypto.randomUUID();
const sessionId = 'session-fixture';
const artifactSha256 = '0'.repeat(64);
const configSha256 = '1'.repeat(64);
const state = { phase: 'waiting', rejected: 0, windowRejected: 0, loads: 0, accepted: 0, lastSeq: 0, result: null };
let port, pending, outgoing = 0;
const ids = new Set();
localStorage.setItem('fixture-parent-only', 'synthetic-canary');
document.cookie = 'fixture_parent_only=synthetic-canary; SameSite=Strict';
const envelope = (kind,payload) => ({bridgeVersion:'1.0-draft',kind,messageId:'host-'+(++outgoing),sessionId,nonce,sequence:outgoing,payload});
const exact = (x,keys) => x!==null && typeof x==='object' && !Array.isArray(x) && Object.keys(x).length===keys.length && keys.every(k=>Object.hasOwn(x,k));
const id = x => typeof x==='string' && /^[A-Za-z0-9_-]{1,80}$/.test(x);
const hash = x => typeof x==='string' && /^[a-f0-9]{64}$/.test(x);
function reject(){state.rejected++}
function receive(event){
  if(state.phase==='closed')return reject();
  const m=event.data;
  // A fixture-level size check after structured clone, not a production pre-parse or memory bound.
  let encoded;try{encoded=JSON.stringify(m)}catch{return reject()}
  if(typeof encoded!=='string'||encoded.length>262144||!exact(m,['bridgeVersion','kind','messageId','sessionId','nonce','sequence','payload'])||
    m.bridgeVersion!=='1.0-draft'||m.sessionId!==sessionId||m.nonce!==nonce||!id(m.messageId)||ids.has(m.messageId)||
    !Number.isSafeInteger(m.sequence)||m.sequence!==state.lastSeq+1)return reject();
  let next;
  if(m.kind==='ready'&&state.phase==='bootstrapped'&&exact(m.payload,['gameId','gameVersion','artifactSha256'])&&
    m.payload.gameId==='garden'&&m.payload.gameVersion==='1.1.0'&&m.payload.artifactSha256===artifactSha256)next='ready';
  else if(m.kind==='initAccepted'&&state.phase==='initializing'&&exact(m.payload,['configSha256'])&&m.payload.configSha256===configSha256)next='initialized';
  else if(m.kind==='event'&&state.phase==='started'&&exact(m.payload,['name','activeMs'])&&m.payload.name==='trialCompleted'&&Number.isSafeInteger(m.payload.activeMs)&&m.payload.activeMs>=0&&m.payload.activeMs<=120000)next='started';
  else if(m.kind==='deliver'&&state.phase==='started'&&exact(m.payload,['reportSha256','report'])&&hash(m.payload.reportSha256)&&exact(m.payload.report,['synthetic','sessionId'])&&m.payload.report.synthetic===true&&m.payload.report.sessionId===sessionId){
    // Minimal transport-only canary, deliberately NOT a compatible normalized clinical report.
    pending=m.messageId;
    next='pending';
    port.postMessage(envelope('deliveryResult',{replyTo:pending,result:'pending',ack:null}));
  }else return reject();
  state.lastSeq=m.sequence;ids.add(m.messageId);state.accepted++;state.phase=next;
}
function invalidate(){port?.close();state.phase='closed';pending=undefined}
window.addEventListener('message',()=>{ state.windowRejected++; }); // no ambient-window data channel
frame.addEventListener('load',()=>{
  state.loads++;
  if(state.loads!==1){invalidate();return}
  const channel=new MessageChannel();
  port=channel.port1;port.onmessage=receive;port.start();
  state.phase='bootstrapped';
  frame.contentWindow.postMessage(envelope('bootstrap',{expectedGameId:'garden',expectedArtifactSha256:artifactSha256}),childOrigin,[channel.port2]);
});
frame.src=childOrigin+'/child';
// Explicit test-only controls, not a trust source.
window.fixtureHost={
  state:()=>({...state}),nonce,
  initialize(){if(state.phase!=='ready')throw Error('Invalid phase');state.phase='initializing';port.postMessage(envelope('init',{configSha256}))},
  start(){if(state.phase!=='initialized')throw Error('Invalid phase');state.phase='started';port.postMessage(envelope('command',{name:'start'}))},
  simulateAccepted(){if(state.phase!=='pending'||!pending)throw Error('No pending report');state.phase='finished';port.postMessage(envelope('deliveryResult',{replyTo:pending,result:'accepted',ack:sessionId}));pending=undefined},
  close:invalidate,
};
