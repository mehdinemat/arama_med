import examples from '../data/exercises.json'
import type { Exercise, Patient, Plan, PlanItem } from '@arama/types'
import { today, addDays, dayIndex, uid } from '@arama/utils'

export const week = [0, 1, 2, 3, 4, 5, 6]
export const alternate = [0, 2, 4]
export const levels = ['آسان', 'متوسط', 'پیشرفته']
export const categories = Array.from(new Set(examples.map((e) => e.category)))
export const matchesAge = (exercise: Exercise, months: number) =>
  months >= exercise.minMonths && months <= exercise.maxMonths
export const titleKey = (s: string) =>
  s
    .trim()
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\s\u200c]/g, '')
    .toLowerCase()

export function task(e: Exercise, days: number[] = alternate): PlanItem {
  return {
    exerciseId: e.id,
    days,
    duration: e.duration,
    reps: 1,
    level: e.level,
    instructions: '',
    media: e.media,
  }
}

export function planSeed(): { plans: Plan[]; exercises: Exercise[] } {
  const exercises: Exercise[] = examples
  const item = (id: string, days = week) =>
    task(
      exercises.find((e) => e.id === id)!,
      days,
    )
  const active = (
    patientId: string,
    title: string,
    goal: string,
    n: number,
    items: PlanItem[],
  ): Plan => ({
    id: 'plan-' + patientId,
    status: 'active',
    patientId,
    title,
    goal,
    start: addDays(today, -63),
    end: addDays(today, n),
    items,
  })
  return {
    exercises,
    plans: [
      active('p1', 'هماهنگی دست و چشم', 'چیدن الگوی سه‌رنگ و گرفتن توپ با دو دست', 2, [
        item('beads'),
        item('basket', alternate),
        item('star'),
      ]),
      active('p2', 'مهارت‌های روزمره', 'بستن دکمه‌ها و چیدن میز بدون کمک دیگران', 7, [
        item('buttons'),
        item('table'),
        { ...item('towel'), reps: 3 },
      ]),
      active('p3', 'توجه و حافظه', 'پیدا کردن کارت‌های جفت در دو نوبت متوالی', 18, [
        item('star'),
        item('cards'),
        item('talk', alternate),
      ]),
      active('p4', 'هماهنگی دو دست', 'استفاده هم‌زمان از دو دست در کارهای خانه', 14, [
        item('towel'),
        item('buttons', alternate),
      ]),
      {
        ...active('', 'تمرکز و حافظه', 'دنبال کردن ترتیب تصاویر و تشخیص شباهت‌ها', 27, [
          item('star', alternate),
          item('cards', alternate),
        ]),
        id: 'template-focus',
        status: 'template',
        start: today,
      },
    ],
  }
}

// The client stores only attachment keys in JSON. Resolve large files lazily.
function transaction<T>(
  mode: IDBTransactionMode,
  run: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('arama-attachments', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('media')
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(new Error('storage unavailable'))
    req.onsuccess = () => {
      const db = req.result
      try {
        const tx = db.transaction('media', mode)
        tx.onabort = () => reject(tx.error)
        const op = run(tx.objectStore('media'))
        tx.oncomplete = () => resolve(op.result)
      } catch (error) {
        reject(error)
      } finally {
        db.close()
      }
    }
  })
}

export async function saveMedia(file: File): Promise<string> {
  const key = uid()
  await transaction('readwrite', (store) => store.put(file, key))
  return key
}

export async function loadMedia(id: string): Promise<Blob | undefined> {
  return transaction<Blob | undefined>('readonly', (store) => store.get(id)).catch(() => undefined)
}

export type Filter = { category: string; level: string; from: string; to: string; unit: 'ماه' | 'سال' }
export const initialFilter: Filter = { category: '', level: '', from: '', to: '', unit: 'سال' }
export function filterExercises(exercises: Exercise[], scope: string, query: string, f: Filter) {
  const factor = f.unit === 'سال' ? 12 : 1
  const result = exercises.filter(
    (e) =>
      ((scope === 'favorite' && e.favorite) ||
        (scope === 'personal' && e.personal) ||
        (scope === 'recent' && e.recent) ||
        scope === 'all') &&
      (!f.category || f.category === e.category) &&
      (!f.level || f.level === e.level) &&
      (!f.from || e.maxMonths >= +f.from * factor) &&
      (!f.to || e.minMonths <= +f.to * factor) &&
      titleKey(e.title + e.category).includes(titleKey(query)),
  )
  return scope === 'recent' ? result.sort((a, b) => (b.recent || 0) - (a.recent || 0)) : result
}

export const periodDays = (plan: Plan) =>
  Math.round((Date.parse(plan.end) - Date.parse(plan.start)) / 86400000) + 1
export const isEnded = (p: Plan) => p.status === 'ended' || (p.status === 'active' && p.end < today)
export function repeatPlan(
  source: Plan | undefined,
  mode: string | undefined,
  patientId: string | undefined,
  exercises: Exercise[],
  selected?: Exercise,
): Plan {
  if (source && mode === 'renew')
    return { ...source, end: addDays(source.end > today ? source.end : today, 28) }
  if (source && mode !== 'duplicate' && source.status !== 'template') return source
  const days = source && periodDays(source) > 0 ? periodDays(source) : 28
  return {
    id: uid(),
    patientId: patientId ?? source?.patientId ?? '',
    status: 'draft',
    title: source?.title || selected?.title || '',
    goal: source?.goal || '',
    start: today,
    end: addDays(today, days - 1),
    // Drop patient-specific notes & media when forking a plan.
    items:
      source?.items.map((i) => ({
        ...i,
        instructions: '',
        media: exercises.find((e) => e.id === i.exerciseId)?.media,
      })) || (selected ? [task(selected)] : []),
  }
}

export function savePlan(plans: Plan[], plan: Plan, asDraft: boolean): { saved: Plan; plans: Plan[] } {
  const base = plans.find((p) => p.id === plan.id)
  const staging = asDraft && base && base.status !== 'draft'
  const id = staging ? uid() : (!asDraft && plan.sourceId) || plan.id
  const saved: Plan = {
    ...plan,
    id,
    status: asDraft ? 'draft' : 'active',
    sourceId: asDraft ? (staging ? base.id : plan.sourceId) : undefined,
  }
  const remaining = staging ? plans : plans.filter((p) => p.id !== id && p.id !== plan.id)
  return { saved, plans: [saved, ...remaining] }
}

export function planError(p: Plan, step: number, patients: Patient[]) {
  if (step === 1) {
    if (!patients.some((v) => v.id === p.patientId && !v.archived)) return 'یک مراجع فعال انتخاب کنید.'
    if (!p.title.trim()) return 'عنوان برنامه را بنویسید.'
    if (!p.goal.trim()) return 'هدف درمانی را بنویسید.'
    if (!p.start || !p.end || p.start > p.end) return 'تاریخ پایان نمی‌تواند قبل از شروع باشد.'
    if (p.end < today) return 'تاریخ پایان برنامه گذشته است.'
  }
  if (step === 2 && !p.items.length) return 'حداقل یک تمرین انتخاب کنید.'
  if (step === 3) {
    if (p.items.some((i) => !i.days.length)) return 'برای هر تمرین حداقل یک روز انتخاب کنید.'
    const first = dayIndex(p.start)
    if (p.items.some((i) => !i.days.some((d) => (d - first + 7) % 7 < periodDays(p))))
      return 'روزهای تمرین باید داخل بازهٔ برنامه باشند.'
  }
  return ''
}
