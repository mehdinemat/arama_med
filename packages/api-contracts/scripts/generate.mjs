import fs from 'node:fs/promises'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import ts from 'typescript'
import {fields,schemas,responses,uuid,revision,bool,integer,string,obj,ref,enumOf} from './schemas.mjs'

const root=fileURLToPath(new URL('../../../',import.meta.url))
const controller=await fs.readFile(path.join(root,'services/backend/src/modules/iam/controller.ts'),'utf8')
const source=ts.createSourceFile('controller.ts',controller,ts.ScriptTarget.Latest,true)
const klass=source.statements.find(s=>ts.isClassDeclaration(s)&&s.name?.text==='IamController')
if(!klass)throw Error('Missing IAM controller')
const old=JSON.parse(await fs.readFile(path.join(root,'docs/backend/contracts/openapi.json'),'utf8'))
const methods=['get','post','patch','put','delete']
const normalize=p=>p.replace(/\{[^}]+\}/g,'{id}')
const historical=new Map()
for(const [p,ops] of Object.entries(old.paths))for(const m of methods)if(ops[m])historical.set(m+' '+normalize(p),ops[m])
const constants=new Map()
for(const st of source.statements)if(ts.isVariableStatement(st))for(const d of st.declarationList.declarations)if(ts.isIdentifier(d.name)&&d.initializer)constants.set(d.name.text,d.initializer)
function fieldMap(node){
 if(!node)return {}
 if(ts.isIdentifier(node)){const v=constants.get(node.text);if(!v)throw Error('Unknown field map '+node.text);return fieldMap(v)}
 if(!ts.isObjectLiteralExpression(node))throw Error('Unknown body map '+node.getText(source))
 const out={}
 for(const p of node.properties){
   if(ts.isSpreadAssignment(p)){Object.assign(out,fieldMap(p.expression));continue}
   if(!ts.isPropertyAssignment(p)||!ts.isStringLiteral(p.initializer))throw Error('Unsupported field map')
   const key=p.name.getText(source).replace(/^['"]|['"]$/g,''), value=fields[p.initializer.text]
   if(!value)throw Error('Unknown field '+p.initializer.text)
   out[key]=value
 }
 return out
}
function walk(node,pred){const found=[];function go(n){if(pred(n))found.push(n);ts.forEachChild(n,go)}go(node);return found}
function schemaBody(member,name){
 const b=walk(member,n=>ts.isCallExpression(n)&&ts.isIdentifier(n.expression)&&['body','recordBody'].includes(n.expression.text))
 if(b.length!==1)throw Error(name+' expected one body validator')
 const n=b[0]
 if(n.expression.text==='recordBody'){
   const fields=fieldMap(constants.get('recordFields')),create=n.arguments[1].kind===ts.SyntaxKind.TrueKeyword
   return obj(create?{displayName:fields.displayName}:{},fields,{...(!create?{minProperties:1}:{}),description:'reportedAgeMonths and ageAsOf must be supplied together; birthDate is mutually exclusive with reportedAgeMonths.'})
 }
 const required=fieldMap(n.arguments[1]), optional=fieldMap(n.arguments[2])
 const extras=n.arguments[3]?.kind===ts.SyntaxKind.TrueKeyword?{minProperties:1}:{}
 const body=obj(required,optional,extras)
 // Additional checks explicitly present in controller or IamService.
 if(name==='challenge'||name==='invitePatient'||name==='inviteMembership')body.properties.recipient={type:'string',pattern:'^fixture-[a-z0-9-]{1,60}$'}
 if(name==='refresh')body.properties.refreshToken=schemas.TokenPair.properties.refreshToken
 if(name==='acceptInvitation')body.properties.token=schemas.TokenPair.properties.refreshToken
 if(name==='messageSend')body.properties.assetIds={...fields.uuids,maxItems:8}
 if(name==='noteShare')body.description='Exactly one of patientGrantId or teamAssignmentId must be supplied.'
 if(name==='reminderUpdate')body.description='Exactly one of scheduledAt or cancel: true must be supplied.'
 if(name==='reminderPreview'||name==='reminderCreate')body.description='At most one current source (appointmentId or planId); standalone reminders are allowed for authorized contexts. Server validates entitlement and scheduling.'
 if(name==='requestBooking')body.description='new requires serviceId and desiredWindows; reschedule/cancel require appointmentId and baseRevision; SQL enforces lifecycle.'
 if(name==='scheduleBook')body.description='Server validates slot, eligibility, capacity and optional quote under transaction.'
 return body
}
const queryPage={cursor:uuid,limit:{type:'integer',minimum:1,maximum:100}}
const queryOverrides={
 membershipAuthority:[{siteId:uuid},{}],
 archivedHistory:[{},{section:enumOf('appointments','requests','plans'),cursor:uuid}],
 opsSync:[{projectionKey:fields.careShort},{}],
 opsByKey:[{commandKind:{type:'string',pattern:'^[A-Za-z][A-Za-z0-9]{0,99}$'}},{}],
 checkoutList:[{from:fields.date,to:fields.date},queryPage],
 checkoutSummary:[{from:fields.date,to:fields.date},{}],
 finCashList:[{businessDate:fields.date,currencyCode:fields.currencyCode},queryPage],
 agenda:[{from:fields.date,to:fields.date},{...queryPage,practitionerId:uuid,siteId:uuid,recordId:uuid}],
 bookingRequests:[{},{...queryPage,siteId:uuid,state:fields.requestState}],
 scheduleShifts:[{},{...queryPage,practitionerId:uuid}],
 scheduleExceptions:[{},{...queryPage,practitionerId:uuid}],
 exerciseList:[{},{...queryPage,q:fields.careShort,category:fields.careShort,ageMonths:fields.age}],
 planOccurrences:[{from:fields.date,to:fields.date},queryPage],
 progress:[{from:fields.date,to:fields.date},{}],
 attachmentLinks:[{parentKind:fields.parentKind,parentId:uuid},queryPage],
 records:[{},{...queryPage,q:fields.text,archived:bool}],
}
function query(member,name){
 let v=queryOverrides[name]
 if(!v&&walk(member,n=>ts.isCallExpression(n)&&n.expression.getText(source)==='page').length)v=[{},queryPage]
 if(!v&&member.getText(source).includes('req.query'))throw Error('Unmapped query: '+name)
 return v??[{},{}]
}
const paths={}, routeIndex={}, seenOld=new Set(), drift=[]
const authPublic=new Set(['challenge','verify','refresh','webVerify'])
const webCookie=new Set(['webRefresh','webCsrf','webLogout'])
const selfExtras=new Set(['acceptInvitation'])
for(const member of klass.members){
 if(!ts.isMethodDeclaration(member))continue
 const name=member.name.getText(source)
 const decorators=ts.getDecorators(member)??[]
 const d=decorators.find(d=>ts.isCallExpression(d.expression)&&methods.includes(d.expression.expression.getText(source).toLowerCase()))
 if(!d)continue
 const method=d.expression.expression.getText(source).toLowerCase(), p='/'+d.expression.arguments[0].text.replace(':id','{id}')
 const bodyText=member.getText(source)
 const scoped=bodyText.includes('this.scoped(')||bodyText.includes('this.iam.invite(')
 const auth=authPublic.has(name)?'public':webCookie.has(name)?'web':scoped?'scoped':bodyText.includes('this.self(')||selfExtras.has(name)?'self':null
 if(!auth)throw Error(name+' auth mapping required')
 const mutation=walk(member,n=>ts.isCallExpression(n)&&n.expression.getText(source)==='mutation')[0]
 const hasRev=mutation?.arguments[1]?.kind===ts.SyntaxKind.TrueKeyword
 const headers=[]
 if(scoped)headers.push({name:'X-Context-Id',in:'header',required:true,schema:uuid})
 if(mutation)headers.push({name:'Idempotency-Key',in:'header',required:true,schema:uuid})
 if(hasRev)headers.push({name:'If-Match',in:'header',required:true,schema:{type:'string',pattern:'^"[1-9][0-9]{0,18}"$'}})
 if(name==='webCsrf')headers.push({name:'X-Arama-CSRF-Request',in:'header',required:true,schema:enumOf('1')})
 if(name==='webRefresh'||name==='webLogout')headers.push({name:'X-CSRF-Token',in:'header',required:true,schema:schemas.Csrf.properties.csrfToken})
 else if((auth==='self'||auth==='scoped')&&method!=='get')headers.push({name:'X-CSRF-Token',in:'header',required:false,schema:schemas.Csrf.properties.csrfToken,description:'Required for cookie-authenticated mutations; omitted for native bearer.'})
 const [reqQ,optQ]=query(member,name)
 const params=[...(p.includes('{id}')?[{name:'id',in:'path',required:true,schema:uuid}]:[]),...headers,...Object.entries(reqQ).map(([name,schema])=>({name,in:'query',required:true,schema})),...Object.entries(optQ).map(([name,schema])=>({name,in:'query',required:false,schema}))]
 const binaryIn=name==='attachmentContent',binaryOut=name==='attachmentDownload'
 let bodySchema
 if(method!=='get')bodySchema=binaryIn?{type:'string',format:'binary'}:schemaBody(member,name)
 const responseName=responses[name]
 if(!responseName||(!schemas[responseName]&&!binaryOut))throw Error('Response mapping missing: '+name)
 const previous=historical.get(method+' '+normalize(p))
 if(previous)seenOld.add(previous.operationId)
 const security=auth==='public'?[]:auth==='web'?[{webCookie:[]}]:[{nativeBearer:[]},{webCookie:[]}]
 const description='Synthetic local API only. Server enforces current entitlement and domain constraints. '+(previous?'B05 reference: '+previous.operationId+'.':'Added during executable B06.')
 const operation={operationId:name,summary:name.replace(/([A-Z])/g,' $1'),description,security,
   'x-transport-auth':auth,'x-command-kind':bodyText.match(/this\.(?:scoped|self)\(req,'([^']+)'/)?.[1]??(name==='invitePatient'||name==='inviteMembership'||name==='acceptInvitation'?name:undefined),
   ...(previous?{'x-b05-operation-id':previous.operationId,'x-b05-action-id':previous['x-action-id']}:{}),
   ...(params.length?{parameters:params}:{}),
   ...(bodySchema?{requestBody:{required:binaryIn||Boolean(bodySchema.required?.length||bodySchema.minProperties),content:{[binaryIn?'application/octet-stream':'application/json']:{schema:bodySchema}}}}:{}),
   responses:{'200':{description:'Successful synthetic response',content:{[binaryOut?'application/octet-stream':'application/json']:{schema:binaryOut?{type:'string',format:'binary'}:ref(responseName)}}},
    ...Object.fromEntries([400,401,403,404,409,412,413,415,422,429,500,503].map(s=>[String(s),{$ref:'#/components/responses/SafeError'}]))}}
 ;(paths[p]??={})[method]=operation
 routeIndex[name]={method:method.toUpperCase(),path:p,auth,params,body:bodySchema??null,bodyRequired:operation.requestBody?.required??false,binaryIn,binaryOut,response:responseName}
 drift.push({method:method.toUpperCase(),path:p,operationId:name,b05:previous?.operationId??null,status:previous?'implemented-reconciled':'implemented-added'})
}
if(Object.keys(routeIndex).length!==Object.keys(responses).length)throw Error('Stale response mapping')
const unimplemented=[]
for(const [p,ops] of Object.entries(old.paths))for(const m of methods)if(ops[m]&&!seenOld.has(ops[m].operationId)){
 const replacement=p.includes('/private-blocks/{')&&m==='patch'?'scheduleBlockUpdate':p.endsWith('/shift-preview')?'scheduleShiftImpact':undefined
 unimplemented.push({method:m.toUpperCase(),path:p,operationId:ops[m].operationId,status:replacement?'replaced-route':'not-exposed',...(replacement?{replacement}:{})})
}
const spec={openapi:'3.1.0',info:{title:'Arama synthetic runtime API',version:'0.7.0',description:'Executable B06 contract; historical B05 remains a design reference. No real patient or financial processing.'},servers:[{url:'/v1',description:'Local synthetic API'}],paths,components:{responses:{SafeError:{description:'Request rejected or temporarily unavailable',content:{'application/json':{schema:ref('Error')}}}},securitySchemes:{nativeBearer:{type:'http',scheme:'bearer'},webCookie:{type:'apiKey',in:'cookie',name:'__Host-arama-refresh'}},schemas}}
const out=path.join(root,'docs/backend/contracts')
const json=x=>JSON.stringify(x,null,2)+'\n'
const check=process.argv.includes('--check')
async function write(file,data){if(check){if(await fs.readFile(file,'utf8')!==data)throw Error('Generated artifact out of date: '+path.relative(root,file))}else await fs.writeFile(file,data)}
await write(path.join(out,'openapi.synthetic.json'),json(spec))
await write(path.join(out,'runtime-parity.json'),json({implemented:drift,unimplemented}))
// Runtime metadata intentionally derived from the exact same spec and schemas.
await write(path.join(root,'packages/api-contracts/src/runtime.generated.ts'),'// Generated by scripts/generate.mjs; do not edit.\nexport const routes = '+json(routeIndex).trim()+' as const\nexport const schemas = '+json(schemas).trim()+' as const\n')
console.log('Runtime contract:',Object.keys(routeIndex).length,'operations;',drift.filter(x=>x.b05).length,'B05 matches;',unimplemented.length,'B05 unmatched/replaced')
