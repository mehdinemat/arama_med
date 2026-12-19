import { useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  CalendarPlus,
  MapPin,
  CalendarDays,
  Clock3,
  Send,
  Check,
  ChartNoAxesColumn,
} from 'lucide-react'
import { toJalaali, jalaaliMonthLength } from 'jalaali-js'
import type { Appointment, DB } from '@arama/types'
import { activities, type Activity } from './model'
import { addDays, today, dateText, dayIndex, days, fa } from '@arama/utils'
import { Task, Visit, outcomeNames } from './ui'

export function Schedule({
  db,
  pid,
  date,
  select,
  open,
  visit,
  progress,
}: {
  db: DB
  pid: string
  date: string
  select: (s: string) => void
  open: (a: Activity) => void
  visit: (a: Appointment) => void
  progress: () => void
}) {
  const [month, toggle] = useState(false)
  const { jy, jm, jd } = toJalaali(new Date(date + 'T12:00:00'))
  const start = addDays(date, month ? 1 - jd : -dayIndex(date)),
    length = month ? jalaaliMonthLength(jy, jm) : 7
  const items = activities(db, pid, date)
  const visits = db.appointments.filter((a) => a.patientId === pid)
  return (
    <>
      <div className="segments">
        <button aria-pressed={!month} onClick={() => toggle(false)}>
          هفته
        </button>
        <button aria-pressed={month} onClick={() => toggle(true)}>
          ماه
        </button>
        <button onClick={progress}>
          <ChartNoAxesColumn size={19} />
          گزارش
        </button>
      </div>
      <section className="card stack">
        <div className="between">
          <button
            className="round"
            aria-label="قبلی"
            onClick={() => select(addDays(start, month ? -1 : -7))}
          >
            <ChevronRight />
          </button>
          <b>
            {month
              ? dateText(date, true).split(' ').slice(-2).join(' ')
              : dateText(start) + ' تا ' + dateText(addDays(start, 6))}
          </b>
          <button className="round" aria-label="بعدی" onClick={() => select(addDays(start, length))}>
            <ChevronLeft />
          </button>
        </div>
        <div className="calendar">
          {days.map((d) => (
            <small key={d}>{d[0]}</small>
          ))}
          {Array.from({ length }, (_, i) => {
            const d = addDays(start, i),
              has = activities(db, pid, d).length > 0,
              appointment = visits.some((a) => a.date === d)
            return (
              <button
                key={d}
                style={i === 0 ? { gridColumnStart: 1 + dayIndex(start) } : {}}
                aria-label={dateText(d, true)}
                aria-pressed={date === d}
                className={d === today ? 'current' : ''}
                onClick={() => select(d)}
              >
                {dateText(d).split(' ')[0]}
                <span>
                  {has && <i />}
                  {appointment && <i className="blue" />}
                </span>
              </button>
            )
          })}
        </div>
        <div className="legend">
          <i />
          تمرین
          <i className="blue" />
          جلسه
          <button className="link" onClick={() => select(today)}>
            امروز
          </button>
        </div>
      </section>
      <h3>{dateText(date, true)}</h3>
      {visits
        .filter((a) => a.date === date)
        .map((a) => (
          <Visit key={a.id} a={a} open={() => visit(a)} />
        ))}
      {items.map((a) => (
        <Task key={a.id} item={a} open={() => open(a)} />
      ))}
      {!items.length && <div className="card center">برای این روز تمرینی تعیین نشده.</div>}
      {Array.from(new Set(items.map((a) => a.plan))).map((p) => (
        <div className="card stack" key={p.id}>
          <small>هدف برنامه · تا {dateText(p.end)}</small>
          <b>{p.title}</b>
          <p>{p.goal}</p>
        </div>
      ))}
    </>
  )
}
export function Progress({ db, pid, go }: { db: DB; pid: string; go: (d: string) => void }) {
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6))
  const items = week.flatMap((d) => activities(db, pid, d))
  const counts = outcomeNames.map((_, i) => items.filter((a) => a.outcome === i).length)
  return (
    <>
      <section className="card stack">
        <small>۷ روز اخیر · {dateText(week[0])} تا امروز</small>
        <h2>
          {fa(items.length - counts[5])} گزارش از {fa(items.length)} تمرین
        </h2>
        <div className="plot">
          {week.map((d) => {
            const list = items.filter((a) => a.date === d),
              num = list.filter((a) => a.outcome < 2).length
            return (
              <button key={d} onClick={() => go(d)} aria-label={dateText(d, true)}>
                <span>{fa(num)}</span>
                <div>
                  <i style={{ height: (list.length ? (100 * num) / list.length : 0) + '%' }} />
                </div>
                {days[dayIndex(d)][0]}
              </button>
            )
          })}
        </div>
        <small>تعداد تمرین‌های کامل، مستقل یا با کمک. برای دیدن جزئیات روی هر روز بزن.</small>
      </section>
      <div className="card stack">
        {counts.map((n, i) => (
          <div className="between" key={i}>
            <span>{outcomeNames[i]}</span>
            <b>{fa(n)} تمرین</b>
          </div>
        ))}
      </div>
    </>
  )
}
export function calendarFile(date: string, time: string, duration: number, repeat = false) {
  const start = new Date(date + 'T' + time)
  const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z'
  const data = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Arama//Patient//FA',
    'BEGIN:VEVENT',
    'UID:' + date + time.replace(':', '') + repeat + '@arama.local',
    'DTSTAMP:' + fmt(new Date()),
    'DTSTART:' + fmt(start),
    'DTEND:' + fmt(new Date(+start + duration * 60000)),
    ...(repeat ? ['RRULE:FREQ=DAILY'] : []),
    'SUMMARY:' + (repeat ? 'زمان تمرین' : 'زمان جلسه'),
    'BEGIN:VALARM',
    'TRIGGER:' + (repeat ? 'PT0M' : '-PT15M'),
    'ACTION:DISPLAY',
    'DESCRIPTION:Arama',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n')
  const el = document.createElement('a')
  el.href = URL.createObjectURL(new Blob([data], { type: 'text/calendar;charset=utf-8' }))
  el.download = 'Arama.ics'
  el.click()
  setTimeout(() => URL.revokeObjectURL(el.href), 30000)
}
export function Session({
  a,
  db,
  canEdit,
  request,
}: {
  a: Appointment
  db: DB
  canEdit: boolean
  request: (s: string) => void
}) {
  const [edit, set] = useState(false),
    [body, write] = useState('')
  const previous = db.feedback.find((m) => m.id.startsWith('patient-request:' + a.id + ':'))
  return (
    <>
      <section className="card stack">
        <small>
          {a.clinicId === 'private' ? 'جلسهٔ خصوصی' : db.clinics.find((c) => c.id === a.clinicId)?.name}{' '}
          · {a.status}
        </small>
        <h2>{db.profile.name}</h2>
        <div className="row">
          <CalendarDays />
          {dateText(a.date, true)}
        </div>
        <div className="row">
          <Clock3 />
          ساعت {fa(a.time)} · {fa(a.duration)} دقیقه
        </div>
        <div className="row">
          <MapPin />
          {a.visit} · {a.location}
        </div>
      </section>
      {previous && (
        <div className="card stack">
          <b className="row">
            <Check />
            درخواست ثبت شده
          </b>
          <p>{previous.body}</p>
          {previous.reply && <div className="reply">{previous.reply}</div>}
        </div>
      )}
      {canEdit && (
        <>
          <button className="primary" onClick={() => calendarFile(a.date, a.time, a.duration)}>
            <CalendarPlus />
            افزودن به تقویم گوشی
          </button>
          {edit ? (
            <section className="card stack">
              <b>درخواست تغییر زمان</b>
              <textarea
                value={body}
                onChange={(e) => write(e.target.value)}
                placeholder="چه زمانی برایت مناسب است؟"
              />
              <p>
                تا زمان تأیید {a.clinicId === 'private' ? 'درمانگر' : 'کلینیک'}، زمان قبلی معتبر است.
                درخواست در پیام‌های درمانگر ثبت می‌شود.
              </p>
              <button
                className="primary"
                disabled={!body.trim()}
                onClick={() => {
                  request(
                    'جلسهٔ ' + dateText(a.date, true) + ' ساعت ' + fa(a.time) + ' — ' + body.trim(),
                  )
                  set(false)
                }}
              >
                <Send />
                ثبت درخواست
              </button>
            </section>
          ) : (
            (!previous || previous.reply) && (
              <button className="secondary" onClick={() => set(true)}>
                درخواست تغییر زمان
              </button>
            )
          )}
        </>
      )}
    </>
  )
}
