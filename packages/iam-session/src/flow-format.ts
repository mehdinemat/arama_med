// B08-05b: display and input helpers use the server-supplied IANA zone,
// never the device zone. No guessed time offset or floating-point money.
import {ApiError} from '../../api-client/src/index'
const parts=(at:number,zone:string)=>{
  try{
    const xs=new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date(at))
    const get=(k:string)=>xs.find(x=>x.type===k)?.value??''
    const day=get('year')+'-'+get('month')+'-'+get('day'),time=get('hour')+':'+get('minute')
    if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!/^\d{2}:\d{2}$/.test(time))throw Error('zone')
    return {day,time,asUTC:Date.parse(day+'T'+time+':'+get('second')+'Z')}
  }catch{throw new ApiError('invalid_input')}
}
export function latinDigits(s:string){return s.replace(/[۰-۹٠-٩]/g,x=>String(x.charCodeAt(0)-(x.charCodeAt(0)>=0x6f0?0x6f0:0x660)))}
export function dayAt(zone:string,at=Date.now()){return parts(at,zone).day}
// Sample offsets around the wall time, then round-trip candidates. Ambiguous
// and nonexistent local times are rejected rather than silently shifted.
export function localInstant(day:string,time:string,zone:string){
 day=latinDigits(day.trim());time=latinDigits(time.trim())
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw new ApiError('invalid_input')
 const wall=Date.parse(day+'T'+time+':00Z')
 if(!Number.isFinite(wall)||new Date(wall).toISOString().slice(0,10)!==day)throw new ApiError('invalid_input')
 const offsets=new Set<number>()
 for(let i=-36;i<=36;i+=6){const x=wall+i*3600000;offsets.add(parts(x,zone).asUTC-x)}
 const candidates=[...offsets].map(offset=>wall-offset).filter(x=>{const p=parts(x,zone);return p.day===day&&p.time===time&&p.asUTC===wall})
 if(candidates.length!==1)throw new ApiError('invalid_input')
 return new Date(candidates[0]).toISOString()
}
export function localWindow(day:string,from:string,to:string,zone:string){
 const startsAt=localInstant(day,from,zone),endsAt=localInstant(day,to,zone)
 if(Date.parse(endsAt)<=Date.parse(startsAt))throw new ApiError('invalid_input')
 return {startsAt,endsAt}
}
export function displayDay(day:string){
 try{return new Intl.DateTimeFormat('fa-IR-u-ca-persian',{timeZone:'UTC',weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(new Date(day+'T12:00:00Z'))}
 catch{return day}
}
export function displayTime(at:string,zone:string){
 try{return parts(Date.parse(at),zone).time}catch{return at}
}
export function displayWindow(window:{startsAt:string;endsAt:string},zone:string){
 try{return displayDay(dayAt(zone,Date.parse(window.startsAt)))+' · '+displayTime(window.startsAt,zone)+' تا '+displayTime(window.endsAt,zone)}
 catch{return window.startsAt+' تا '+window.endsAt}
}
export function cashReviewAmounts(actualCash:string,actualCard:string,expectedCash:string,expectedCard:string,reason?:string){
 const normalize=(s:string)=>{const value=latinDigits(s.trim());if(!/^(0|[1-9][0-9]{0,11}|1000000000000)$/.test(value))throw new ApiError('invalid_input');return value}
 const actualCashMinor=normalize(actualCash),actualCardMinor=normalize(actualCard)
 const cashVarianceMinor=(BigInt(actualCashMinor)-BigInt(expectedCash)).toString(),cardVarianceMinor=(BigInt(actualCardMinor)-BigInt(expectedCard)).toString()
 const why=reason?.trim()
 if((cashVarianceMinor!=='0'||cardVarianceMinor!=='0')&&!why||why&&why.length>500)throw new ApiError('invalid_input')
 return {actualCashMinor,actualCardMinor,cashVarianceMinor,cardVarianceMinor,...(why?{reason:why}:{})}
}

// Positive integer amount supplied by the cashier. The operation direction is
// separately selected and the cap is always from the server read projection.
export type CashMovementMode='refund'|'decrease'|'increase'
export function movementReviewAmount(amount:string,reason:string,cap:string){
 const amountMinor=latinDigits(amount.trim()),why=reason.trim()
 if(!/^[1-9][0-9]{0,12}$/.test(amountMinor)||! /^(0|[1-9][0-9]*)$/.test(cap)||
    BigInt(amountMinor)>BigInt("1000000000000")||BigInt(amountMinor)>BigInt(cap)||!why||why.length>500)throw new ApiError('invalid_input')
 return {amountMinor,reason:why}
}
export const movementCap=(r:{refundAvailableMinor:string;correctionDecreaseAvailableMinor:string;correctionIncreaseAvailableMinor:string},mode:CashMovementMode)=>mode==='refund'?r.refundAvailableMinor:mode==='decrease'?r.correctionDecreaseAvailableMinor:r.correctionIncreaseAvailableMinor
