import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import type { ContactKeyring } from '../../platform/config/iam-config.js'

const magic=Buffer.from('ARCT')
const kidPattern=/^[a-z0-9_-]{1,24}$/
export const fixtureContact=/^fixture-[a-z0-9-]{1,60}$/
const aad=(recordId:string,kid:string)=>Buffer.from('arama:patient-record:contact:v1:'+recordId.toLowerCase()+':'+kid,'utf8')

// Binary envelope: ARCT | version | key-id length | key-id | nonce | tag | ciphertext.
// Only synthetic contact identifiers are accepted; keys and plaintext never leave the app.
export function sealContact(keyring:Readonly<ContactKeyring>,recordId:string,plaintext:string):string {
  if(!fixtureContact.test(plaintext))throw new Error('Contact rejected')
  const kid=keyring.active, key=keyring.keys[kid]
  if(!key||!kidPattern.test(kid))throw new Error('Contact key unavailable')
  const nonce=randomBytes(12)
  const cipher=createCipheriv('aes-256-gcm',Buffer.from(key,'hex'),nonce,{authTagLength:16})
  cipher.setAAD(aad(recordId,kid))
  const ciphertext=Buffer.concat([cipher.update(plaintext,'utf8'),cipher.final()])
  return Buffer.concat([magic,Buffer.from([1,kid.length]),Buffer.from(kid,'ascii'),nonce,cipher.getAuthTag(),ciphertext]).toString('hex')
}
export function openContact(keyring:Readonly<ContactKeyring>,recordId:string,envelope:string):string {
  if(!/^(?:[a-f0-9]{2}){36,160}$/.test(envelope))throw new Error('Contact envelope rejected')
  const raw=Buffer.from(envelope,'hex'), len=raw[5]!
  if(!raw.subarray(0,4).equals(magic)||raw[4]!==1||len<1||len>24||raw.length<=34+len)throw new Error('Contact envelope rejected')
  const kid=raw.subarray(6,6+len).toString('ascii')
  const key=Object.hasOwn(keyring.keys,kid)?keyring.keys[kid]:undefined
  if(!key||!kidPattern.test(kid))throw new Error('Contact key unavailable')
  const nonce=raw.subarray(6+len,18+len),tag=raw.subarray(18+len,34+len)
  const decipher=createDecipheriv('aes-256-gcm',Buffer.from(key,'hex'),nonce,{authTagLength:16})
  decipher.setAAD(aad(recordId,kid)); decipher.setAuthTag(tag)
  const value=Buffer.concat([decipher.update(raw.subarray(34+len)),decipher.final()]).toString('utf8')
  if(!fixtureContact.test(value))throw new Error('Contact envelope rejected')
  return value
}
