import type { Appointment, Patient, Plan } from '../types'
import { today, addDays, dayIndex, en, jalali } from '../utils'
import patientsJson from '../data/patients.json'
import { planSeed } from './plans'

export type Note = {
  id: string
  patientId: string
  body: string
  date: string
  shared: boolean
  appointmentId?: string
  goal?: string
  stage?: string
}
export type PatientFile = {
  id: string
  patientId: string
  name: string
  data: string
  date: string
  mime: string
  size: number
}
export type Report = {
  id: string
  patientId: string
  planId: string
  exerciseId: string
  date: string
  outcome: number
}

export const categories = [
  'مهارت‌های حرکتی ظریف',
  'مهارت‌های حرکتی درشت',
  'توجه و تمرکز',
  'حافظه',
  'مهارت‌های شناختی',
  'یکپارچگی حسی',
  'مهارت‌های روزمره زندگی',
  'هماهنگی چشم و دست',
  'مهارت‌های اجتماعی',
  'استقلال فردی',
  'توان‌بخشی عصبی',
]

export function ageMonths(dob: string) {
  if (!dob || dob > today) return -1
  const [y, m, d] = en(jalali(today)).split('/').map(Number)
  const [yy, mm, dd] = en(jalali(dob)).split('/').map(Number)
  return (y - yy) * 12 + m - mm - Number(d < dd)
}

export function monthsOf(p: Patient) {
  return p.dob ? ageMonths(p.dob) : p.age * (p.unit === 'ماه' ? 1 : 12)
}

export function activePlan(plan: Plan) {
  return plan.status === 'active' && plan.start <= today && plan.end >= today
}

export function nextAppointment(sessions: Appointment[], patientId: string) {
  return sessions
    .filter(
      (s) =>
        s.patientId === patientId &&
        s.date >= today &&
        ['زمان‌بندی شده', 'تأیید شده', 'در حال برگزاری'].includes(s.status),
    )
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))[0]
}

export function adherence(reports: Report[], patientId?: string): number | null {
  const week = addDays(today, -6)
  return stats(
    reports.filter(
      (r) => (!patientId || r.patientId === patientId) && r.date >= week && r.date <= today,
    ),
  ).percent
}

export function stats(reports: Report[]) {
  const counts = Array(6).fill(0) as number[]
  for (const row of reports) counts[row.outcome]++
  const total = reports.length
  const complete = counts[0] + counts[1]
  const missing = counts[5]
  const reported = total - missing
  const percent = reported ? Math.round((100 * complete) / reported) : null
  return { counts, total, complete, missing, reported, percent }
}

/** Merge explicit records with scheduled tasks. Never fabricate responses for new plans. */
export function reportRows(plans: Plan[], entries: Report[], from: string, until: string) {
  const results = new Map<string, Report>()
  for (const row of entries) if (row.date >= from && row.date <= until) results.set(row.id, row)
  for (const plan of plans) {
    if (!['active', 'ended'].includes(plan.status) || plan.start > until || plan.end < from) continue
    for (
      let date = plan.start > from ? plan.start : from;
      date <= until && date <= plan.end;
      date = addDays(date, 1)
    ) {
      const weekDay = dayIndex(date)
      for (const item of plan.items) {
        if (!item.days.includes(weekDay)) continue
        const id = [plan.id, item.exerciseId, date].join(':')
        if (!results.has(id))
          results.set(id, {
            id,
            patientId: plan.patientId,
            planId: plan.id,
            date,
            exerciseId: item.exerciseId,
            outcome: 5,
          })
      }
    }
  }
  return [...results.values()].sort((a, b) => b.date.localeCompare(a.date))
}

export function patientSeed() {
  const patients = patientsJson as Patient[]
  const notes: Note[] = [
    {
      id: 'pn1',
      patientId: 'p1',
      body: 'آراد امروز با یک اشاره دکمهٔ بزرگ را بست. مادرش در جلسه حضور داشت.',
      date: addDays(today, -2),
      shared: false,
      goal: patients[0].goals!.split('\n')[0],
      stage: 'در حال پیشرفت',
    },
    {
      id: 'pn2',
      patientId: 'p1',
      body: 'لطفاً در جلسهٔ بعد پیراهن مورد علاقهٔ آراد را همراه داشته باشید.',
      date: addDays(today, -4),
      shared: true,
    },
    {
      id: 'pn3',
      patientId: 'p2',
      body: 'فهرست خرید را با دو بار یادآوری آماده کرد.',
      date: addDays(today, -1),
      shared: false,
      goal: 'برنامه‌ریزی برای خرید هفتگی',
      stage: 'در حال پیشرفت',
    },
    {
      id: 'pn4',
      patientId: 'p3',
      body: 'امیرعلی بازی مورد علاقه‌اش را تا پایان دنبال کرد.',
      date: addDays(today, -3),
      shared: false,
    },
    {
      id: 'pn5',
      patientId: 'p4',
      body: 'دختر مریم در جلسه حضور داشت و روند فعالیت‌های روزانه را شرح داد.',
      date: addDays(today, -2),
      shared: false,
    },
  ]
  const { plans } = planSeed()
  const pattern = [
    0, 0, 1, 0, 5, 0, 2, 0, 0, 1, 0, 0, 3, 1, 0, 1, 4, 0, 0, 1, 2, 0, 5, 1, 0, 0, 1, 1, 0,
  ]
  const reports = reportRows(plans, [], addDays(today, -61), addDays(today, -1))
    .map((row, i) => ({
      ...row,
      outcome: pattern[(i * 7 + (Number(row.patientId.slice(1)) % 4)) % pattern.length] ?? 5,
    }))
    .filter((r) => r.outcome !== 5)
  return { patients, notes, reports, files: [] as PatientFile[] }
}

/** Export deliberately omits direct identifiers, notes, contact details and attachments. */
export function exportRows(csvRows: (string | number)[][]) {
  const cell = (value: string | number) => {
    let s = String(value)
    if (/^\s*[=+\-@\t\r]/.test(s)) s = "'" + s
    return '"' + s.replace(/"/g, '""') + '"'
  }
  const body = csvRows.map((row) => row.map(cell).join(',')).join('\r\n')
  const anchor = document.createElement('a')
  anchor.href = URL.createObjectURL(new Blob(['\uFEFF', body], { type: 'text/csv;charset=utf-8' }))
  anchor.download = 'گزارش-تمرین.csv'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(anchor.href), 60_000)
}

export function searchKey(s: string) {
  return s
    .toLowerCase()
    .replace(/\u064a/g, 'ی')
    .replace(/\u0643/g, 'ک')
    .replace(/[\s\u200c\u064b-\u065f]/g, '')
}

export const outcomeLabels = [
  'مستقل انجام داد',
  'با کمک انجام داد',
  'بخشی از تمرین را انجام داد',
  'قادر به انجام نبود',
  'انجام نشد',
  'گزارشی ثبت نشده',
]
