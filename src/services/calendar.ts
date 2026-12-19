import type { Appointment, Clinic } from '../types'
import { today, addDays, dayIndex, en, jalali, iso, dateText, fa } from '../utils'

export type Block = { id: string; date: string; time: string; duration: number; reason: string }
export type Scope = 'one' | 'later' | 'all'
export type Agenda = { clinics: Clinic[]; appointments: Appointment[]; blocks: Block[] }
type Slot = Pick<Appointment, 'date' | 'time' | 'duration'>
export const statusLabels = [
  'زمان‌بندی شده',
  'تأیید شده',
  'در حال برگزاری',
  'انجام شده',
  'لغو شده',
  'عدم حضور',
] as const
export const tones = ['blue', 'teal', 'purple', 'gray', 'red', 'amber'] as const
export const demoTime = '09:41'
export const closed = (a: Appointment) => ['لغو شده', 'عدم حضور'].includes(a.status)
export const invited: Clinic = {
  id: 'novin',
  name: 'کلینیک نوین',
  color: '#A25F3C',
  shifts: [0, 2, 4],
  start: '16:00',
  end: '20:00',
  travel: 30,
  canEdit: false,
  canRequest: true,
}
export function calendarSeed() {
  const week = [0, 1, 2, 3, 4, 5, 6]
  const clinics: Clinic[] = [
    {
      id: 'private',
      name: 'مراجعان شخصی',
      color: '#167467',
      shifts: [...week],
      start: '08:00',
      end: '20:00',
      travel: 20,
      canEdit: true,
    },
    {
      id: 'mehr',
      name: 'کلینیک توان‌بخشی مهر',
      color: '#366DA6',
      shifts: [...week],
      start: '08:00',
      end: '13:00',
      travel: 20,
      canEdit: false,
      canRequest: true,
    },
    {
      id: 'omid',
      name: 'کلینیک امید',
      color: '#8061A5',
      shifts: [...week],
      start: '14:00',
      end: '18:00',
      travel: 20,
      canEdit: false,
      canRequest: false,
    },
  ]
  const appointments: Appointment[] = []
  const blocks: Block[] = [
    { id: 'break1', date: addDays(today, 1), time: '12:00', duration: 60, reason: 'استراحت' },
  ]
  const patients = ['p1', 'p2', 'p3', 'p4', 'p6', 'p5']
  const times = ['10:00', '11:00', '13:30', '15:00', '16:00', '18:00']
  const sources = ['mehr', 'mehr', 'private', 'omid', 'omid', 'private']
  for (let day = -32; day <= 30; day++) {
    const date = addDays(today, day)
    for (let i = 0; i < patients.length; i++) {
      if (day % 7 !== 0 && (dayIndex(date) === 6 || (i + Math.abs(day)) % 3 !== 0 || i === 2)) continue
      const clinicId = sources[i]
      const clinic = clinics.find((c) => c.id === clinicId)!
      const visit = i === 5 ? 'آنلاین' : i === 2 ? 'منزل مراجع' : 'حضوری'
      const status =
        day < 0
          ? (day === -7 && i === 1) || (day === -21 && i === 3)
            ? 5
            : day === -14 && i === 5
              ? 4
              : 3
          : i % 2 === 0
            ? 1
            : 0
      appointments.push({
        id: 'session-' + day + '-' + i,
        patientId: patients[i],
        clinicId,
        date,
        time: times[i],
        duration: i === 5 ? 30 : 45,
        visit,
        status: statusLabels[status],
        reminder: 15,
        location: i === 2 ? 'تهران، یوسف‌آباد' : i === 5 ? 'تماس تصویری' : clinic.name,
        ...(day >= 0 && day % 7 === 0 && (i === 2 || i === 0) ? { series: 'weekly-' + i } : {}),
      })
    }
  }
  return {
    appointments,
    clinics,
    blocks,
    inviteStatus: 'pending' as 'pending' | 'accepted' | 'declined',
    bookingRequests: [] as Appointment[],
  }
}

export const minutes = (time: string) => {
  const [h, m] = en(time).split(':').map(Number)
  return h * 60 + m
}
export const asTime = (m: number) =>
  [Math.floor(m / 60), m % 60].map((v) => String(v).padStart(2, '0')).join(':')
export const endTime = (s: Slot) => asTime(minutes(s.time) + s.duration)
export const validTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)
export const dayDiff = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86400000)
export const weekStart = (date: string) => addDays(date, -dayIndex(date))
export const jalaliParts = (date: string) => en(jalali(date)).split('/').map(Number)
export function monthDates(date: string, offset = 0) {
  const [year, month] = jalaliParts(date)
  const first = (i: number) =>
    iso([year + Math.floor(i / 12), String(((i + 12) % 12) + 1).padStart(2, '0'), '01'].join('/'))
  const start = first(month - 1 + offset)
  return Array.from({ length: dayDiff(start, first(month + offset)) }, (_, i) => addDays(start, i))
}
export const matches = (a: Appointment, filter: string) =>
  filter === 'all' || (filter === 'clinics' ? a.clinicId !== 'private' : a.clinicId === filter)
export const sorted = <T extends Slot>(list: T[]) =>
  [...list].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
export const shift = (c: Clinic, d: number) => c.hours?.[d] ?? [c.start, c.end]
export function buffer(a: Appointment, b: Appointment, clinics: Clinic[]) {
  if (a.clinicId === b.clinicId || a.visit === 'آنلاین' || b.visit === 'آنلاین') return 0
  return Math.max(
    ...clinics.filter((c) => c.id === a.clinicId || c.id === b.clinicId).map((c) => c.travel),
    0,
  )
}
const overlap = (a: Slot, b: Slot, gap = 0) =>
  a.date === b.date &&
  minutes(a.time) < minutes(b.time) + b.duration + gap &&
  minutes(b.time) < minutes(a.time) + a.duration + gap
export function blockConflict(a: Block, db: Agenda) {
  if (!a.date || a.date < today) return 'تاریخ امروز یا بعد از آن را انتخاب کنید.'
  if (!validTime(a.time) || a.duration <= 0 || minutes(a.time) + a.duration > 1440)
    return 'ساعت پایان باید بعد از شروع و در همان روز باشد.'
  if (db.appointments.some((b) => !closed(b) && overlap(a, b)))
    return 'در این بازه جلسه دارید. ابتدا زمان جلسه را تغییر دهید.'
  if (db.blocks.some((b) => b.id !== a.id && overlap(a, b)))
    return 'این بازه با یکی از زمان‌های بسته هم‌پوشانی دارد.'
  return ''
}
export function conflict(a: Appointment, db: Agenda) {
  if (!a.date || a.date < today) return 'تاریخ امروز یا بعد از آن را انتخاب کنید.'
  if (!validTime(a.time) || minutes(a.time) + a.duration > 1440)
    return 'ساعت جلسه را در محدودهٔ همان روز وارد کنید.'
  const c = db.clinics.find((c) => c.id === a.clinicId)
  const d = dayIndex(a.date)
  if (!c?.shifts.includes(d)) return 'این روز در برنامهٔ کاری مرکز نیست.'
  const [start, end] = shift(c, d)
  if (a.time < start || endTime(a) > end)
    return 'ساعت کاری این روز از ' + fa(start) + ' تا ' + fa(end) + ' است.'
  if (db.blocks.some((b) => overlap(a, b))) return 'این بازه را در تقویم بسته‌اید.'
  for (const b of db.appointments) {
    if (a.id === b.id || a.date !== b.date || closed(b)) continue
    if (overlap(a, b)) return 'این زمان با جلسهٔ ' + fa(b.time) + ' تداخل دارد.'
    const travel = buffer(a, b, db.clinics)
    if (overlap(a, b, travel))
      return 'برای رفت‌وآمد بین دو مرکز ' + fa(travel) + ' دقیقه فاصله لازم است.'
  }
  return ''
}
export function freeSlots(
  db: Agenda,
  clinicId: string,
  date: string,
  duration: number,
  visit: Appointment['visit'] = 'حضوری',
  except = '',
) {
  const clinic = db.clinics.find((c) => c.id === clinicId)
  if (!date || !clinic || !clinic.shifts.includes(dayIndex(date))) return []
  const [start, end] = shift(clinic, dayIndex(date))
  const slots: string[] = []
  for (let i = minutes(start); i + duration <= minutes(end); i += 15) {
    const time = asTime(i)
    if (date === today && time < demoTime) continue
    const proposed: Appointment = {
      id: except,
      clinicId,
      patientId: '',
      date,
      time,
      duration,
      visit,
      location: '',
      status: statusLabels[0],
    }
    if (!conflict(proposed, db)) slots.push(time)
  }
  return slots
}

export function inScope(a: Appointment, original: Appointment, scope: Scope) {
  return (
    a.id === original.id ||
    (!!original.series &&
      a.series === original.series &&
      (scope === 'all' || (scope === 'later' && a.date >= original.date)) &&
      !closed(a) &&
      a.status !== statusLabels[3])
  )
}

/** Stage series atomically. Calendar overlays never remove conflicts in other workspaces. */
export function stageBooking(db: Agenda, proposals: Appointment[]) {
  const ids = new Set(proposals.map((a) => a.id))
  const remaining = db.appointments.filter((a) => !ids.has(a.id))
  for (const proposal of proposals) {
    const reason = conflict(proposal, { ...db, appointments: remaining })
    if (reason) return (proposals.length > 1 ? dateText(proposal.date) + '، ' : '') + reason
    remaining.push(proposal)
  }
  return ''
}
