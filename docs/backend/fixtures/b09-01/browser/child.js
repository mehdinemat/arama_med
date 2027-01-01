// Fake renderer for origin/MessageChannel/CSP checks, not game logic or a real adapter.
'use strict';
const parentOrigin=document.body.dataset.parentOrigin;
let port,bootstrap,seq=0;
const received=[];
window.addEventListener('message',event=>{
  if(port||event.origin!==parentOrigin||event.source!==parent||event.ports.length!==1||
    event.data?.kind!=='bootstrap'||event.data?.bridgeVersion!=='1.0-draft')return;
  bootstrap=event.data;port=event.ports[0];
  port.onmessage=e=>received.push(e.data);
  port.start();
});
function message(kind,payload,changes={}){
  if(!port)throw Error('No transferred channel');
  const n=seq+1;
  return {bridgeVersion:'1.0-draft',kind,messageId:'child-'+n,sessionId:bootstrap.sessionId,nonce:bootstrap.nonce,sequence:n,payload,...changes};
}
window.fixtureChild={
  ready:()=>!!port,
  received:()=>received.slice(),
  // Negative tests can send malformed/forged messages without advancing the legitimate sequence.
  attempt(kind,payload,changes={}){port.postMessage(message(kind,payload,changes))},
  send(kind,payload){const m=message(kind,payload);seq++;port.postMessage(m);return m},
  replay(m){port.postMessage(m)},
  ambient(m){parent.postMessage(m,parentOrigin)},
  probeParent(){let dom=false,storage=false;try{void parent.document.body;dom=true}catch{}try{void parent.localStorage.getItem('fixture-parent-only');storage=true}catch{}return {dom,storage,cookie:document.cookie.includes('fixture_parent_only=')}},
  async networkProbe(){try{await fetch('/probe');return 'allowed'}catch{return 'blocked'}},
  popup(){return window.open('/replacement')!==null},
};
