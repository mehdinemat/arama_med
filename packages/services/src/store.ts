import { calendarSeed } from './calendar'
import { patientSeed } from './patients'
import { planSeed } from './plans'
import { feedbackSeed } from './followups'
import type { DB } from '@arama/types'

const key = 'arama-v1'
export function seed(): DB {
  return {
    ...calendarSeed(),
    ...patientSeed(),
    ...planSeed(),
    feedback: feedbackSeed(),
    workspace: 'all',
    profile: {
      name: 'سارا نادری',
      phone: '09000000000',
      specialties: ['کاردرمانی جسمی', 'کاردرمانی کودکان'],
      categories: ['مهارت‌های حرکتی ظریف', 'هماهنگی چشم و دست'],
      minAge: 0,
      maxAge: 90,
      ageUnit: 'سال',
      days: [0, 1, 2, 3, 4, 5, 6],
      start: '08:00',
      end: '20:00',
    },
    settings: {
      hidden: false,
      offline: false,
      view: 'day',
      biometric: false,
      notifications: true,
      messages: true,
      reminders: true,
      subscription: false,
    },
  }
}
export function load(): DB {
  try {
    const raw = localStorage.getItem(key)
    if (raw) return JSON.parse(raw)
  } catch {
    /* ephemeral demo in restricted browsers */
  }
  return seed()
}
export function save(db: DB) {
  try {
    localStorage.setItem(key, JSON.stringify(db))
    return true
  } catch {
    return false
  }
}
