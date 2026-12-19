import { toGregorian, toJalaali, isValidJalaaliDate } from 'jalaali-js'
import type { Patient } from '@arama/types'
export const fa = (v: number | string) => String(v).replace(/[0-9]/g, (s) => '۰۱۲۳۴۵۶۷۸۹'[+s])
export const en = (v: string) => v.replace(/[۰-۹٠-٩]/g, (s) => String(s.charCodeAt(0) & 15))
export const days = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه']
export const months = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند',
]
export const pad = (n: number) => String(n).padStart(2, '0')
const ymd = (y: number, m: number, d: number) => [y, pad(m), pad(d)].join('-')
const now = new Date()
export const today = ymd(now.getFullYear(), now.getMonth() + 1, now.getDate())
export const addDays = (s: string, n: number) =>
  new Date(Date.parse(s + 'T12:00Z') + n * 86400000).toISOString().slice(0, 10)
export const dayIndex = (s: string) => (new Date(s + 'T12:00Z').getUTCDay() + 1) % 7
const parts = (s: string) => {
  const [y, m, d] = (s || today).split('-').map(Number)
  return toJalaali(y, m, d)
}
export function dateText(s: string, full = false) {
  if (!s) return ''
  const { jy, jm, jd } = parts(s)
  return fa((full ? days[dayIndex(s)] + ' ' : '') + jd + ' ' + months[jm - 1] + (full ? ' ' + jy : ''))
}
export const jalali = (s: string) => {
  if (!s) return ''
  const { jy, jm, jd } = parts(s)
  return fa(ymd(jy, jm, jd).replaceAll('-', '/'))
}
export const iso = (v: string) => {
  const [y, m, d] = en(v).split(/[-/]/).map(Number)
  if (!isValidJalaaliDate(y, m, d)) return ''
  const { gy, gm, gd } = toGregorian(y, m, d)
  return ymd(gy, gm, gd)
}
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10)
export const patientName = (patient?: Patient, hidden = false) =>
  hidden ? 'مراجع ' + fa(patient?.id.replace(/\D/g, '').slice(-3) || '') : patient?.name || 'مراجع'
