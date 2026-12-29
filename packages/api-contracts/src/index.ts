export type { paths, operations, components } from './openapi.generated.js'
import { routes, schemas } from './runtime.generated.js'
export { routes, schemas }
export type OperationName = keyof typeof routes
export type SchemaName = keyof typeof schemas

// Restricted JSON Schema subset used by the generated contract. No eval,
// network, coercion or dependency on browser/Node globals. Unknown schema
// keyword (other than annotations) fails closed.
export interface WireSchema {
  readonly $ref?: string
  readonly type?: string
  readonly enum?: readonly unknown[]
  readonly properties?: Readonly<Record<string, WireSchema>>
  readonly required?: readonly string[]
  readonly additionalProperties?: boolean
  readonly items?: WireSchema
  readonly minItems?: number
  readonly maxItems?: number
  readonly uniqueItems?: boolean
  readonly minProperties?: number
  readonly minLength?: number
  readonly maxLength?: number
  readonly minimum?: number
  readonly maximum?: number
  readonly pattern?: string
  readonly format?: string
  readonly anyOf?: readonly WireSchema[]
  readonly oneOf?: readonly WireSchema[]
  readonly description?: string
}
const allowed=new Set(['$ref','type','enum','properties','required','additionalProperties','items','minItems','maxItems','uniqueItems','minProperties','minLength','maxLength','minimum','maximum','pattern','format','anyOf','oneOf','description'])
const own=(o:object,k:string)=>Object.prototype.hasOwnProperty.call(o,k)
const plain=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v)&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null)
function validDate(v:string):boolean {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(v))return false
  const d=new Date(v+'T00:00:00Z')
  return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v
}
export function validate(schema:WireSchema,value:unknown,depth=0):boolean {
  if(depth>32||!schema||Object.keys(schema).some(k=>!allowed.has(k)))return false
  const next=(s:WireSchema,v:unknown)=>validate(s,v,depth+1)
  if(schema.$ref){
    const name=schema.$ref.replace(/^#\/components\/schemas\//,'') as SchemaName
    return own(schemas,name)&&next(schemas[name],value)
  }
  if(schema.anyOf&&!schema.anyOf.some(s=>next(s,value)))return false
  if(schema.oneOf&&schema.oneOf.filter(s=>next(s,value)).length!==1)return false
  if(schema.enum&&!schema.enum.includes(value))return false
  switch(schema.type){
    case undefined:return !!(schema.anyOf||schema.oneOf||schema.enum)
    case 'null':return value===null
    case 'object':{
      if(!plain(value))return false
      const keys=Object.keys(value), props=schema.properties??{}
      if(keys.length<(schema.minProperties??0)||schema.required?.some(k=>!own(value,k)))return false
      return keys.every(k=>own(props,k)?next(props[k]!,value[k]):schema.additionalProperties===true)
    }
    case 'array':{
      if(!Array.isArray(value)||!schema.items||value.length<(schema.minItems??0)||value.length>(schema.maxItems??Infinity))return false
      if(schema.uniqueItems&&new Set(value.map(v=>JSON.stringify(v))).size!==value.length)return false
      return value.every(v=>next(schema.items!,v))
    }
    case 'string':{
      if(typeof value!=='string'||value.length<(schema.minLength??0)||value.length>(schema.maxLength??Infinity))return false
      if(schema.pattern&&!new RegExp(schema.pattern).test(value))return false
      if(schema.format==='date')return validDate(value)
      if(schema.format==='date-time')return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(value)&&validDate(value.slice(0,10))&&Number.isFinite(Date.parse(value))
      return schema.format===undefined||schema.format==='uuid'
    }
    case 'integer':return typeof value==='number'&&Number.isSafeInteger(value)&&value>=(schema.minimum??-Infinity)&&value<=(schema.maximum??Infinity)
    case 'number':return typeof value==='number'&&Number.isFinite(value)&&value>=(schema.minimum??-Infinity)&&value<=(schema.maximum??Infinity)
    case 'boolean':return typeof value==='boolean'
    default:return false
  }
}
export function validateResponse(operation:OperationName,value:unknown):boolean{
  if(!own(routes,operation))return false
  const route=routes[operation]
  return route.binaryOut?value instanceof ArrayBuffer&&value.byteLength>=1&&value.byteLength<=8192:validate(schemas[route.response as SchemaName],value)
}
export function validateBody(operation:OperationName,value:unknown):boolean{
  if(!own(routes,operation))return false
  const r=routes[operation]
  if(r.binaryIn)return value instanceof ArrayBuffer&&value.byteLength>=1&&value.byteLength<=8192
  if(r.body===null)return value===undefined
  if(value===undefined)return !r.bodyRequired
  if(!validate(r.body,value)||!plain(value))return false
  if(operation==='createRecord'||operation==='updateRecord'){
    if(own(value,'reportedAgeMonths')!==own(value,'ageAsOf')||own(value,'birthDate')&&own(value,'reportedAgeMonths'))return false
  }
  if(operation==='noteShare'&&Number(own(value,'patientGrantId'))+Number(own(value,'teamAssignmentId'))!==1)return false
  if(operation==='reminderUpdate'&&((value.cancel===true)===(value.scheduledAt!==undefined)||value.cancel===false))return false
  if((operation==='reminderCreate'||operation==='reminderPreview')&&Number(own(value,'appointmentId'))+Number(own(value,'planId'))>1)return false
  return true
}
