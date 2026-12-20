import type { Appointment, DB, Patient } from '@arama/types'
import { addDays, dayIndex, today } from '@arama/utils'

export type Mode = 'standard' | 'simple' | 'child'
export type Garden = { plant: string; credited: string[]; watered?: string }
export type Preferences = {
  patientId: string
  mode: Mode
  caregiver: boolean
  garden: boolean
  motion: boolean
  reminder?: string
  large: boolean
  gardens: Record<string, Garden>
}
export const initialPreferences: Preferences = {
  patientId: 'p2',
  mode: 'standard',
  caregiver: false,
  garden: true,
  motion: true,
  large: false,
  gardens: {},
}
export const gardenFor = (prefs: Preferences, patientId: string): Garden =>
  prefs.gardens[patientId] || { plant: 'ریحان', credited: [] }
export const gardenStage = (n: number) => (n >= 6 ? 3 : n >= 3 ? 2 : n >= 1 ? 1 : 0)
export const stageNames = ['بذر', 'جوانه', 'برگ‌های تازه', 'گیاه پر برگ']
export type Activity = {
  id: string
  plan: DB['plans'][number]
  exercise: DB['exercises'][number]
  item: DB['plans'][number]['items'][number]
  date: string
  outcome: number
}
export function activities(db: DB, pid: string, date: string): Activity[] {
  return db.plans
    .filter(
      (p) =>
        p.patientId === pid &&
        (p.status === 'active' || (p.status === 'ended' && date < today)) &&
        p.start <= date &&
        p.end >= date,
    )
    .flatMap((plan) =>
      plan.items
        .filter((item) => item.days.includes(dayIndex(date)))
        .flatMap((item) => {
          const exercise = db.exercises.find((e) => e.id === item.exerciseId)
          if (!exercise) return []
          const id = [plan.id, item.exerciseId, date].join(':')
          return [
            {
              id,
              plan,
              exercise,
              item,
              date,
              outcome: db.reports.find((r) => r.id === id)?.outcome ?? 5,
            },
          ]
        }),
    )
}
export function upcoming(db: DB, person: Patient) {
  return db.appointments
    .filter(
      (a) =>
        a.patientId === person.id &&
        (a.date > today ||
          (a.date === today && Date.parse(a.date + 'T' + a.time) + 60000 * a.duration > Date.now())) &&
        ['زمان‌بندی شده', 'تأیید شده', 'در حال برگزاری'].includes(a.status),
    )
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
}
export const appointmentsFor = (db: DB, pid: string) =>
  db.appointments
    .filter((a) => a.patientId === pid)
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
export function nextDate(date: string, delta: number) {
  return addDays(date, delta)
}
export function report(
  db: DB,
  item: Activity,
  outcome: number,
  patientId: string,
  sender: string,
  note = '',
): DB {
  if (item.date > today) return db
  const report = {
    id: item.id,
    planId: item.plan.id,
    exerciseId: item.exercise.id,
    date: item.date,
    outcome,
    patientId,
  }
  const feedback = note.trim()
    ? [
        {
          id: 'feedback:' + item.id + ':' + Date.now(),
          patientId,
          sender,
          kind: 'feedback' as const,
          date: today,
          time: new Date().toTimeString().slice(0, 5),
          read: false,
          title: 'بازخورد تمرین ' + item.exercise.title,
          body: note.trim(),
        },
        ...db.feedback,
      ]
    : db.feedback
  return { ...db, reports: [...db.reports.filter((r) => r.id !== item.id), report], feedback }
}
export function requestAppointment(
  db: DB,
  appt: Appointment,
  body: string,
  patientId: string,
  sender: string,
): DB {
  const f = {
    id: 'patient-request:' + appt.id + ':' + Date.now(),
    patientId,
    date: today,
    time: new Date().toTimeString().slice(0, 5),
    kind: 'message' as const,
    title: 'درخواست تغییر جلسه',
    body,
    sender,
    read: false,
  }
  return { ...db, feedback: [f, ...db.feedback] }
}
export const outcomeTitles = [
  'خودم انجام دادم',
  'با کمی کمک',
  'بخشی را انجام دادم',
  'نتوانستم',
  'امروز انجام ندادم',
  'هنوز ثبت نشده',
]
