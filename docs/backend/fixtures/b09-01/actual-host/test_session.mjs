// Node unit/replay checks; synthetic only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {FixtureSession, digest, boundedJson} from './session.mjs';
const here=import.meta.dirname, gameRoot=process.argv[2];
if(!gameRoot)throw Error('Usage: node test_session.mjs /path/to/arama_game');
const pin=JSON.parse(fs.readFileSync(path.join(here,'pin.json')));
const catalog=JSON.parse(fs.readFileSync(path.join(here,'../catalog.design.json')));
const init=JSON.parse(fs.readFileSync(path.join(here,'../host-to-child-envelope.example.json'))).payload;
const evidence=JSON.parse(fs.readFileSync(path.join(here,'../../../evidence/B09-01B-synthetic-browser-envelopes.json')));
let pass=0;
function check(name,condition){assert.ok(condition,name);console.log('PASS',name);pass++;}
function grant(game){
  const entry=pin.entries.find(x=>x.gameId===game),config=JSON.parse(fs.readFileSync(path.join(gameRoot,'config',game+'.json')));
  Object.assign(config,{patientId:'fixture-p',therapistId:'fixture-t',assignmentId:'fixture-a',sessionId:'fixture-session-'+game,allowedLevels:[1],maxAttempts:2,sessionDuration:30,language:'en'});
  Object.assign(config.difficultyConfig,{level:1,adaptive:false,autoAdvance:false,sound:false});
  const runnerRules=structuredClone(init.runnerRules);runnerRules.appearance.canPause=game!=='lights';
  return structuredClone({entry,config,runnerRules,assignmentRevision:1,metrics:catalog.entries.find(x=>x.gameId===game).metrics,nonce:'fixture-nonce-'+game});
}
for(const g of ['garden','trail','lights']){
  const session=await FixtureSession.create(grant(g));session.bootstrap();
  const events=evidence.filter(x=>x.sessionId==='fixture-session-'+g);
  for(const m of events){
    const r=await session.receive(m);assert.ok(r.accepted,g+' '+m.kind+' '+m.sequence);
    if(m.kind==='ready')session.initialize();
    if(m.kind==='deliver'&&r.response.payload.result==='pending'){assert.equal(r.response.payload.ack,null);session.simulateFixtureCommit();}
    else if(m.kind==='deliver'){assert.equal(r.response.payload.result,'accepted');assert.equal(r.response.payload.ack,m.sessionId);}
  }
  check(g+' historical browser envelopes all accepted with exact pending/retry',session.state().phase==='finished'&&session.state().accepted===events.length);
  const retry=events.at(-1),duplicate=await session.receive(retry);
  check(g+' replay rejected',!duplicate.accepted&&session.state().phase==='finished');
  session.close();check(g+' close purges fixture state',session.state().phase==='closed'&&!session.state().stored&&!session.state().checkpoint);
}
const g=grant('garden'),events=evidence.filter(x=>x.sessionId===g.config.sessionId);
async function prep(through){
  const s=await FixtureSession.create(g);s.bootstrap();
  for(const m of events.slice(0,through)){assert.equal((await s.receive(m)).accepted,true);if(m.kind==='ready')s.initialize();}
  return s;
}
async function deny(label,through,index,mutate,{rehash=false}={}){
  const s=await prep(through),m=structuredClone(events[index]);mutate(m);
  if(rehash)m.payload.reportSha256=await digest(m.payload.report);
  const before=s.state(),r=await s.receive(m),after=s.state();
  check(label,!r.accepted&&before.lastSeq===after.lastSeq&&before.phase===after.phase&&after.rejected===1);
}
await deny('wrong session',0,0,m=>m.sessionId='fixture-other');
await deny('wrong nonce',0,0,m=>m.nonce='wrong');
await deny('wrong bridge version',0,0,m=>m.bridgeVersion='99');
await deny('sequence gap',0,0,m=>m.sequence=2);
await deny('unknown kind',0,0,m=>m.kind='exec');
await deny('extra envelope field',0,0,m=>m.token='fixture-forbidden');
await deny('wrong pinned artifact',0,0,m=>m.payload.artifactSha256='0'.repeat(64));
await deny('wrong init hash',1,1,m=>m.payload.configSha256='0'.repeat(64));
await deny('duplicate message ID',1,1,m=>m.messageId=events[0].messageId);
await deny('wrong event phase',1,2,m=>m.sequence=2);
await deny('wrong checkpoint digest',3,3,m=>m.payload.checkpointSha256='0'.repeat(64));
const deliveryIndex=events.findIndex(x=>x.kind==='deliver');
const D=deliveryIndex;
await deny('invalid report digest',D,D,m=>m.payload.reportSha256='0'.repeat(64));
await deny('revision tamper with recomputed digest',D,D,m=>m.payload.report.assignmentRevision=2,{rehash:true});
await deny('config tamper with recomputed digest',D,D,m=>m.payload.report.effectiveSettingsSha256='0'.repeat(64),{rehash:true});
await deny('wrong game with recomputed digest',D,D,m=>m.payload.report.gameId='trail',{rehash:true});
await deny('over-duration with recomputed digest',D,D,m=>m.payload.report.activeMs=30001,{rehash:true});
await deny('level escalation with recomputed digest',D,D,m=>m.payload.report.trials[0].level=3,{rehash:true});
await deny('unknown metric with recomputed digest',D,D,m=>m.payload.report.trials[0].metrics.unapproved=1,{rehash:true});
await deny('wrong metric type with recomputed digest',D,D,m=>m.payload.report.trials[0].metrics.selected=1,{rehash:true});
await deny('invalid percent with recomputed digest',D,D,m=>m.payload.report.trials[0].metrics.placementPct=101,{rehash:true});
await deny('raw touch data rejected',D,D,m=>m.payload.report.trials[0].raw=[1,2],{rehash:true});
await deny('impossible RT',D,D,m=>m.payload.report.trials[0].rtMs=900000,{rehash:true});
await deny('completed checkpoint trial modified despite valid digest',D,D,m=>m.payload.report.trials[0].metrics.selectionMs+=1,{rehash:true});
await deny('checkpoint attempt count regresses',D,D,m=>m.payload.report.trials=[],{rehash:true});
await deny('unexpected terminal reason',D,D,m=>m.payload.report.reason='limit',{rehash:true});
await deny('time moves backward',D,D,m=>m.payload.report.activeMs=0,{rehash:true});
{
  const s=await prep(D+1);s.simulateFixtureCommit();let m=structuredClone(events[D+1]);m.payload.report.comparisonContext.inputKind='pen';m.payload.reportSha256=await digest(m.payload.report);
  const r=await s.receive(m);check('conflicting retry quarantined without ACK',r.accepted&&r.response.payload.result==='quarantined'&&r.response.payload.ack===null&&s.state().phase==='closed'&&!s.state().stored);
}
{
  const s=await prep(D);const p=s.receive(events[D]);s.close();const r=await p;
  check('close during async verification cannot resurrect session',!r.accepted&&s.state().phase==='closed'&&!s.state().candidate);
}
for(const [label,edit] of [
  ['non-fixture alias',x=>x.config.patientId='patient-real'],
  ['unapproved adaptive config',x=>x.config.difficultyConfig.adaptive=true],
  ['unsupported runner rules',x=>x.runnerRules.stages=2],
  ['bad version',x=>x.entry.gameVersion='wrong'],
  ['bad revision',x=>x.assignmentRevision=0]
]){const x=grant('garden');edit(x);await assert.rejects(()=>FixtureSession.create(x));check(label,true);}
for(const [label,value] of [['cyclic object',(()=>{const o={};o.self=o;return o;})()],['Map',new Map()],['Infinity',{v:Infinity}],['oversized string',{v:'x'.repeat(257)}],['deep nesting',Array.from({length:15}).reduce(x=>({x}),{})]]){
  assert.throws(()=>boundedJson(value));check('reject '+label,true);
}
{
  const s=await prep(0);for(let n=0;n<16;n++)await s.receive(null);
  check('invalid message budget closes session',s.state().phase==='closed');
}
console.log(pass+' synthetic host unit/replay checks PASS; no real authentication, persistence or clinical claims.');
