// Opt-in local structured stdout; no public metrics endpoint or raw exceptions.
export function startLocalEmitter(intervalMs:number|undefined,drain:()=>object,write:(line:string)=>void){
  if(intervalMs===undefined)return ()=>{}
  const emit=()=>write(JSON.stringify(drain())+'\n')
  const timer=setInterval(emit,intervalMs)
  timer.unref()
  let stopped=false
  return ()=>{if(stopped)return;stopped=true;clearInterval(timer);emit()}
}
