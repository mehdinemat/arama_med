import { useEffect, useRef } from 'react'
import type { DB } from '../types'

export const patientTabs = [
  { id: 'today', title: 'امروز', icon: 'home' },
  { id: 'plan', title: 'برنامه', icon: 'games' },
  { id: 'visits', title: 'جلسه‌ها', icon: 'calendar' },
  { id: 'messages', title: 'پیام‌ها', icon: 'chat' },
  { id: 'profile', title: 'حساب من', icon: 'profile' },
] as const
export type PatientTab = (typeof patientTabs)[number]['id']

export function patientTab(page: string): PatientTab {
  switch (page) {
    case 'progress':
      return 'plan'
    case 'session':
      return 'visits'
    case 'people':
      return 'profile'
    default:
      return patientTabs.find((item) => item.id === page)?.id ?? 'today'
  }
}

// Feedback.read belongs to the therapist. Only count incoming items visible in this
// patient's Messages screen. Keep the view receipt local to this session and profile.
export function usePatientUnread(db: DB | undefined, pid: string | undefined, viewing: boolean) {
  const seen = useRef(new Map<string, Set<string>>())
  const incoming =
    !db || !pid
      ? []
      : [
          ...db.feedback
            .filter(
              (f) =>
                f.patientId === pid && f.reply && ['message', 'feedback', 'missed'].includes(f.kind),
            )
            .map((f) => 'reply:' + f.id),
          ...db.notes.filter((n) => n.patientId === pid && n.shared).map((n) => 'note:' + n.id),
        ]
  useEffect(() => {
    if (viewing && pid) seen.current.set(pid, new Set(incoming))
  }, [viewing, pid, db])
  return !!pid && !viewing && incoming.some((id) => !seen.current.get(pid)?.has(id))
}
