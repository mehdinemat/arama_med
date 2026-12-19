import { load, save } from '../services/store'
import type { Appointment, DB, Patient } from '../types'
import { dayIndex, today, dateText, pad } from '../utils'

export type Mode = 'standard' | 'simple' | 'child'
type Garden = { plant: string; credited: string[]; watered?: string }
export type Preferences = {
  patientId: string
  mode: Mode
  caregiver: boolean
  garden: boolean
  motion: boolean
  gardens: Record<string, Garden>
  reminder?: string
  large?: boolean
}
const key = 'arama-patient-v2'
const initial: Preferences = {
  patientId: 'p2',
  mode: 'standard',
  caregiver: false,
  garden: true,
  motion: true,
  gardens: {},
}
export function preferences(): Preferences {
  try {
    return { ...initial, ...JSON.parse(localStorage.getItem(key) || '{}') }
  } catch {
    return initial
  }
}
export function storePreferences(prefs: Preferences) {
  try {
    localStorage.setItem(key, JSON.stringify(prefs))
    return true
  } catch {
    return false
  }
}
export const validPatients = (db: DB) => db.patients.filter((patient) => !patient.archived)
export const gardenFor = (prefs: Preferences, patientId: string): Garden =>
  prefs.gardens[patientId] || { plant: 'ریحان', credited: [] }
export const gardenStage = (count: number) => (count >= 6 ? 3 : count >= 3 ? 2 : count >= 1 ? 1 : 0)
export const stageLabels = ['بذر', 'جوانه', 'برگ‌های تازه', 'گیاه پر برگ']
const art = import.meta.glob('../assets/exercises/*.svg', { eager: true, import: 'default' }) as Record<
  string,
  string
>
export const exerciseArt = (id: string) => art['../assets/exercises/' + id + '.svg']
export function activities(db: DB, patientId: string, date: string) {
  return db.plans
    .filter(
      (plan) =>
        plan.patientId === patientId &&
        (plan.status === 'active' || (plan.status === 'ended' && date < today)) &&
        plan.start <= date &&
        plan.end >= date,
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
              outcome: db.reports.find((report) => report.id === id)?.outcome ?? 5,
            },
          ]
        }),
    )
}
export type Activity = ReturnType<typeof activities>[number]
const messageTime = () => {
  const d = new Date()
  return pad(d.getHours()) + ':' + pad(d.getMinutes())
}
export const upcoming = (db: DB, patient: Patient) =>
  db.appointments
    .filter(
      (a) =>
        a.patientId === patient.id &&
        (a.date > today ||
          (a.date === today && Date.parse(a.date + 'T' + a.time) + 60000 * a.duration > Date.now())) &&
        ['زمان‌بندی شده', 'تأیید شده', 'در حال برگزاری'].includes(a.status),
    )
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
export function writeReport(
  entry: Activity,
  outcome: number,
  patientId: string,
  sender: string,
  note: string,
) {
  const latest = load()
  if (entry.date > today || !activities(latest, patientId, entry.date).some((a) => a.id === entry.id))
    return null
  const report = {
    id: entry.id,
    planId: entry.plan.id,
    exerciseId: entry.exercise.id,
    date: entry.date,
    outcome,
    patientId,
  }
  const feedback = note.trim()
    ? [
        {
          id: 'feedback:' + entry.id + ':' + Date.now(),
          patientId,
          sender,
          kind: 'feedback' as const,
          date: today,
          time: messageTime(),
          read: false,
          title: 'بازخورد تمرین ' + entry.exercise.title + '، ' + dateText(entry.date),
          body: note.trim(),
        },
        ...latest.feedback,
      ]
    : latest.feedback
  const next = {
    ...latest,
    feedback,
    reports: [...latest.reports.filter((report) => report.id !== entry.id), report],
  }
  return save(next) ? next : null
}
export function addRequest(a: Appointment, request: string, sender: string) {
  const latest = load()
  if (
    !latest.appointments.some(
      (item) =>
        item.id === a.id &&
        item.patientId === a.patientId &&
        item.date === a.date &&
        item.time === a.time &&
        item.status === a.status,
    )
  )
    return null
  const id = 'patient-request:' + a.id + ':' + Date.now()
  const message = {
    id,
    patientId: a.patientId,
    date: today,
    time: messageTime(),
    kind: 'message' as const,
    title: 'درخواست تغییر جلسه',
    body: request,
    sender,
    read: false,
  }
  const next = { ...latest, feedback: [message, ...latest.feedback.filter((item) => item.id !== id)] }
  return save(next) ? next : null
}
