// Synthetic test entry, loaded only by the loopback test server.
import {FixtureSession} from './session.mjs';
const CHILD_ORIGIN='http://127.0.0.1:39102';
const game=location.pathname.split('/').at(-1);
const grant=await (await fetch('/launch/'+game,{cache:'no-store'})).json();
const session=await FixtureSession.create(grant);
let loaded=0,transportRejected=0,queued=0,queue=Promise.resolve(),disposed=false;
const frame=document.createElement('iframe');
frame.id='child';
frame.title='Synthetic game';
frame.setAttribute('sandbox','allow-scripts allow-same-origin');
frame.setAttribute('width','370');
frame.setAttribute('height','740');
function send(m){if(m&&!disposed)frame.contentWindow?.postMessage(m,CHILD_ORIGIN);}
function dispose(){disposed=true;session.close();}
window.addEventListener('pagehide',dispose,{once:true});
frame.addEventListener('load',()=>{
  loaded++;
  if(loaded!==1||disposed){dispose();return;}
  send(session.bootstrap());
});
window.addEventListener('message',e=>{
  if(disposed||e.source!==frame.contentWindow||e.origin!==CHILD_ORIGIN){transportRejected=Math.min(transportRejected+1,100000);return;}
  if(queued>=32){dispose();return;}
  queued++;
  queue=queue.then(async()=>{
    if(disposed)return;
    const r=await session.receive(e.data);
    if(disposed||!r.accepted)return;
    if(session.state().phase==='ready')send(session.initialize());
    send(r.response);
  }).catch(dispose).finally(()=>{queued--;});
});
frame.src=CHILD_ORIGIN+'/'+grant.entry.artifact;
document.body.append(frame);
// Only the harness can use these controls; these are not an application API.
window.fixtureTest={
  state:()=>({...session.state(),loaded,transportRejected,queued}),
  binding:()=>session.binding(),
  commit:()=>session.simulateFixtureCommit(),
  revoke:()=>{send(session.revoke());disposed=true;},
};
