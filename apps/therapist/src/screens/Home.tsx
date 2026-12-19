import {
  ArrowLeft,
  Bell,
  CalendarPlus,
  Check,
  ChevronLeft,
  Clock3,
  MapPin,
  NotebookPen,
  UserRound,
  EyeOff,
  Eye,
  MessageSquareText,
  ClipboardClock,
  CalendarClock,
  ListChecks,
  ChartNoAxesCombined,
} from 'lucide-react'
import { Avatar, Button, Empty, IconButton, Section } from '../components'
import { useApp } from '../hooks/useApp'
import { demoTime, closed, sorted, matches, minutes, endTime } from '@arama/services/calendar'
import { visibleItems, futureReminder } from '@arama/services/followups'
import { stats, reportRows } from '@arama/services/patients'
import { addDays, fa, today, patientName, dateText } from '@arama/utils'
import './home.css'

export default function Home() {
  const { db, go, reset, update, toast } = useApp()
  const appointments = sorted(
    db.appointments.filter((a) => a.date === today && matches(a, db.workspace) && !closed(a)),
  )
  const upcoming = appointments.filter(
    (a) => a.status !== 'انجام شده' && (a.time >= demoTime || a.status === 'در حال برگزاری'),
  )
  const next = upcoming.find((a) => a.status === 'در حال برگزاری') ?? upcoming[0]
  const later = upcoming.filter((a) => a !== next)
  const hidden = db.settings.hidden
  const visitLabel = (a: typeof next) => {
    const c = db.clinics.find((c) => c.id === a.clinicId)
    return [a.visit === 'حضوری' ? null : a.visit, c?.id === 'private' ? 'شخصی' : c?.name]
      .filter(Boolean)
      .join(' · ')
  }
  const patient = (id: string) => db.patients.find((p) => p.id === id)
  const display = (id: string) => patientName(patient(id), db.settings.hidden)
  const visible = (id: string) => db.workspace === 'all' || patient(id)?.clinicId === db.workspace
  const alerts = visibleItems(db).filter((f) => !f.read && !futureReminder(f))
  const week = reportRows(db.plans, db.reports, addDays(today, -6), today).filter((r) =>
    visible(r.patientId),
  )
  const { percent, reported, missing } = stats(week)
  const notify =
    alerts.some((f) => db.settings.messages || !['message', 'feedback'].includes(f.kind)) ||
    db.inviteStatus === 'pending'
  const groups = [
    {
      label: 'بازخورد و پیام جدید',
      icon: MessageSquareText,
      kind: ['feedback', 'message'],
      tone: 'blue',
    },
    { label: 'برنامه در آستانهٔ پایان', icon: ClipboardClock, kind: ['renew'], tone: 'amber' },
    { label: 'تمرین انجام‌نشده', icon: ListChecks, kind: ['missed'], tone: 'purple' },
    { label: 'یادآوری', icon: CalendarClock, kind: ['reminder'], tone: 'teal' },
  ]
    .map((o) => ({ ...o, items: alerts.filter((f) => o.kind.includes(f.kind)) }))
    .filter((o) => o.items.length)
  const delay = next ? minutes(next.time) - minutes(demoTime) : 0
  const calendar = () => reset('calendar', { mode: 'day', date: today })
  return (
    <main className="home content">
      <header className="between hi">
        <button className="row" onClick={() => go('profile')}>
          <Avatar size={49} />
          <div>
            <h1 className="row">سلام، {db.profile.name.trim().split(' ')[0]}</h1>
            <p className="muted">{dateText(today, true)}</p>
          </div>
        </button>
        <div className="row home-tools">
          <IconButton
            icon={hidden ? EyeOff : Eye}
            aria-pressed={hidden}
            label={hidden ? 'نمایش نام مراجعان' : 'پنهان کردن نام مراجعان'}
            onClick={() => {
              update({ settings: { ...db.settings, hidden: !hidden } })
              toast(hidden ? 'نمایش اطلاعات فعال شد' : 'اطلاعات مراجعان پنهان شد')
            }}
          />
          <IconButton
            icon={Bell}
            label="اعلان‌ها"
            className={'bell ' + (notify && db.settings.notifications ? 'unread' : '')}
            onClick={() => go('notifications')}
          />
        </div>
      </header>
      {db.workspace !== 'all' && (
        <button className="link" onClick={() => go('clinics')}>
          {db.clinics.find((c) => c.id === db.workspace)?.name}
          <ChevronLeft size={17} />
        </button>
      )}
      {next ? (
        <section className="next-card">
          <button className="next-visit" onClick={() => go('appointment', { id: next.id })}>
            <span className="next-label">
              <i />
              {next.status === 'در حال برگزاری' ? 'جلسهٔ جاری' : 'جلسه بعدی'}
              {next.status !== 'در حال برگزاری' && delay > 0 && delay < 60 && (
                <span> · {fa(delay)} دقیقه دیگر</span>
              )}
            </span>
            <strong>{display(next.patientId)}</strong>
            <span className="next-time">
              <Clock3 size={16} />
              <bdi>{fa(next.time)}</bdi> تا <bdi>{fa(endTime(next))}</bdi>
            </span>
            <span className="next-place">
              <MapPin size={16} />
              {visitLabel(next)}
            </span>
            <span className="visit-arrow">
              <span className="visually-hidden">مشاهده جلسه</span>
              <ArrowLeft size={20} />
            </span>
          </button>
          {!hidden && (
            <div className="visit-tools">
              <button onClick={() => go('patient', { id: next.patientId })}>
                <UserRound size={18} />
                پروندهٔ مراجع
              </button>
              <button onClick={() => go('noteForm', { patientId: next.patientId, id: next.id })}>
                <NotebookPen size={18} />
                ثبت یادداشت
              </button>
            </div>
          )}
        </section>
      ) : (
        <button className="next-visit" onClick={() => go('appointmentForm')}>
          <strong>پایان برنامهٔ امروز</strong>
          <span>جلسهٔ دیگری باقی نمانده است.</span>
          <span className="next-open">
            ثبت جلسه <CalendarPlus size={17} />
          </span>
        </button>
      )}
      {later.length > 0 ? (
        <>
          <Section
            title={
              <>
                ادامهٔ امروز <em>{fa(later.length)}</em>
              </>
            }
            action={
              <button className="link" onClick={calendar}>
                همه جلسات <ChevronLeft size={16} />
              </button>
            }
          />
          <div className="home-list">
            {later.slice(0, 2).map((a) => {
              const c = db.clinics.find((c) => c.id === a.clinicId)
              return (
                <button key={a.id} onClick={() => go('appointment', { id: a.id })}>
                  <div className="home-time">
                    <b>{fa(a.time)}</b>
                    <small>{fa(endTime(a))}</small>
                  </div>
                  <i className="source-bar" style={{ background: c?.color }} />
                  <Avatar size={43} patient={patient(a.patientId)} />
                  <div className="grow">
                    <b>{display(a.patientId)}</b>
                    <small>{visitLabel(a)}</small>
                  </div>
                  {a.status === 'انجام شده' ? <Check size={18} /> : <ChevronLeft size={18} />}
                </button>
              )
            })}
          </div>
        </>
      ) : (
        <button className="link full" onClick={calendar}>
          تقویم و همهٔ جلسات امروز <ChevronLeft size={18} />
        </button>
      )}
      <Section
        title="نیاز به پیگیری"
        action={
          <button className="link" onClick={() => go('followups')}>
            مشاهده همه <ChevronLeft size={16} />
          </button>
        }
      />
      <div className="home-list">
        {groups.length ? (
          groups.map(({ label, items, kind, icon: Icon, tone }) => (
            <button
              key={label}
              onClick={() =>
                items.length === 1
                  ? go('feedback', { id: items[0].id })
                  : go('followups', { tab: kind.length > 1 ? 'inbox' : kind[0], mode: 'pending' })
              }
            >
              <span className={'tile tone-' + tone}>
                <Icon size={22} />
              </span>
              <div className="grow">
                <b>
                  {fa(items.length)} {label}
                </b>
                <small>
                  {[...new Set(items.map((f) => (f.patientId ? display(f.patientId) : 'شخصی')))]
                    .slice(0, 3)
                    .join('، ')}
                </small>
              </div>
              <ChevronLeft size={18} />
            </button>
          ))
        ) : (
          <Empty icon={Check} title="همه موارد را بررسی کرده‌اید" />
        )}
      </div>
      <Section
        title="تمرین‌های خانه"
        action={
          <button className="link" onClick={() => go('reports', { mode: 'summary' })}>
            گزارش‌ها <ChevronLeft size={16} />
          </button>
        }
      />
      <button className="week-cta" onClick={() => go('reports', { mode: 'summary' })}>
        <span className="between">
          <b className="row">
            <ChartNoAxesCombined size={21} />
            انجام تمرین در ۷ روز اخیر
          </b>
          <strong>{percent == null ? '—' : fa(percent) + '٪'}</strong>
        </span>
        <span className="home-meter">
          <i style={{ width: (percent || 0) + '%' }} />
        </span>
        <small>
          از {fa(reported)} گزارش ثبت‌شده · {fa(missing)} تمرین بدون گزارش
        </small>
      </button>
    </main>
  )
}
