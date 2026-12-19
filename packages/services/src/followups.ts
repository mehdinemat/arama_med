import type { Feedback, DB } from '@arama/types'
import { today, addDays, dateText, fa } from '@arama/utils'
import { demoTime } from './calendar'

export function feedbackSeed(): Feedback[] {
  return [
    {
      id: 'f2',
      patientId: 'p2',
      kind: 'feedback',
      sender: 'مراجع',
      title: 'بازخورد تمرین بستن دکمه‌ها',
      body: 'امروز دو دکمهٔ اول را خودم بستم. برای دکمه‌های کوچک‌تر هنوز به کمک نیاز دارم. عکس تمرین را هم فرستادم.',
      date: today,
      time: '09:16',
      read: false,
      media: 'photo',
    },
    {
      id: 'f3',
      patientId: 'p3',
      kind: 'message',
      sender: 'پدر مراجع',
      title: 'پیام پدر مراجع',
      body: 'سلام، ویدئوی بازی با کارت‌ها را فرستادم. این بار هر دو کارت را پیدا کرد. دفعهٔ بعد هم با همین تعداد شروع کنیم؟',
      date: today,
      time: '08:53',
      read: false,
      media: 'video',
    },
    {
      id: 'f1',
      patientId: 'p1',
      kind: 'renew',
      sender: 'آراما',
      title: 'نزدیک شدن به پایان برنامه',
      body:
        'برنامهٔ «هماهنگی دست و چشم» تا ' +
        dateText(addDays(today, 2)) +
        ' اعتبار دارد. پیش از تمدید، گزارش‌های تمرین و هدف‌ها را مرور کنید.',
      date: today,
      time: '08:00',
      read: false,
    },
    {
      id: 'f4',
      patientId: 'p4',
      kind: 'missed',
      sender: 'دختر مراجع',
      title: 'تمرین انجام‌نشده',
      body: 'دیروز فرصت نشد تمرین حوله را انجام دهیم. می‌شود در جلسهٔ بعد دربارهٔ زمان مناسب تمرین‌ها صحبت کنیم؟',
      date: addDays(today, -1),
      time: '17:20',
      read: false,
    },
    {
      id: 'f5',
      patientId: 'p1',
      kind: 'feedback',
      sender: 'مادر مراجع',
      title: 'بازخورد تمرین الگوی مهره‌ها',
      body: 'الگوی دو رنگ را به‌تنهایی و الگوی سه رنگ را با یک یادآوری چید.',
      date: addDays(today, -2),
      time: '18:15',
      read: true,
      reply: 'ممنونم که توضیح دادید. جلسهٔ آینده الگوها را با هم بررسی می‌کنیم.',
    },
    {
      id: 'f6',
      patientId: 'p2',
      kind: 'message',
      sender: 'مراجع',
      title: 'پیام مراجع',
      body: 'برای جلسهٔ آینده پیراهنی را که با آن تمرین می‌کنم همراه می‌آورم.',
      date: addDays(today, -3),
      time: '14:25',
      read: true,
    },
  ]
}
export const futureReminder = (f: Feedback) =>
  f.kind === 'reminder' && f.date + (f.time || '') > today + demoTime
export const stamp = (f: Feedback) =>
  (f.date === today ? 'امروز' : f.date === addDays(today, -1) ? 'دیروز' : dateText(f.date)) +
  (f.time ? '، ' + fa(f.time) : '')
export const visibleItems = (db: DB, patientId?: string) =>
  db.feedback.filter((f) =>
    patientId
      ? f.patientId === patientId
      : db.workspace === 'all' ||
        !f.patientId ||
        db.patients.some((p) => p.id === f.patientId && p.clinicId === db.workspace),
  )
export const newest = (a: Feedback, b: Feedback) =>
  (b.date + (b.time || '')).localeCompare(a.date + (a.time || ''))
export const validReminder = (date: string, time: string) => date + time > today + demoTime
