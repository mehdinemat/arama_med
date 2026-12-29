import {AramaClient} from '../src/index.js'
async function compileOnly(client:AramaClient,id:string){
 const login=await client.call('verify',{id,body:{code:'123456',deviceLabel:'synthetic'}})
 const access:string=login.accessToken
 const account=await client.call('me',{})
 const name:string=account.displayName
 const page=await client.call('records',{id,contextId:id,query:{limit:10}})
 const rev:string|undefined=page.items[0]?.revision
 const bytes:ArrayBuffer=await client.call('attachmentDownload',{id,contextId:id})
 // @ts-expect-error context is mandatory
 await client.call('record',{id})
 // @ts-expect-error revision mandatory for mutable existing entity
 await client.call('scheduleConfirm',{id,contextId:id,idempotencyKey:id})
 // @ts-expect-error idempotency mandatory
 await client.call('privatePractice',{body:{name:'Synthetic',timezone:'Asia/Tehran'}})
 // @ts-expect-error server money is a minor-unit string, never a JS number
 await client.call('finPayment',{id,contextId:id,idempotencyKey:id,revision:'1',body:{amount:{amountMinor:100,currencyCode:'IRR'},method:'cash',businessDate:'2027-01-01'}})
 // @ts-expect-error query range is required
 await client.call('agenda',{contextId:id})
 // @ts-expect-error design-only operation is not in runtime client
 await client.call('audit',{})
 // @ts-expect-error patient record has no clinical note field
 page.items[0]?.privateNote
 return [access,name,rev,bytes]
}
void compileOnly
