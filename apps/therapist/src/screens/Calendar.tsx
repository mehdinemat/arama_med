import { useRef, useState, type CSSProperties } from 'react'
import {
  ArrowLeft,
  Ban,
  Bell,
  Building2,
  CalendarCheck,
  CalendarDays,
  Car,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CirclePlus,
  Clock,
  Home,
  LockKeyhole,
  Mail,
  MapPin,
  NotebookPen,
  Pencil,
  Plus,
  Repeat2,
  ShieldCheck,
  Trash2,
  Video,
} from 'lucide-react'
import type { Appointment, Clinic } from '@arama/types'
import { useApp } from '../hooks/useApp'
import { fa, en, today, addDays, dayIndex, dateText, days, months, uid, patientName } from '@arama/utils'
import {
  Avatar,
  Badge,
  Button,
  DateField,
  Empty,
  Field,
  Footer,
  Header,
  IconButton,
  Input,
  Panel,
  Row,
  Section,
  Segment,
  Select,
  Sheet,
  Textarea,
  TimeField,
} from '../components'
import {
  type Block,
  type Scope,
  demoTime,
  statusLabels,
  tones,
  closed,
  invited,
  minutes,
  asTime,
  endTime,
  validTime,
  dayDiff,
  weekStart,
  jalaliParts,
  monthDates,
  matches,
  sorted,
  shift,
  buffer,
  blockConflict,
  freeSlots,
  inScope,
  stageBooking,
} from '@arama/services/calendar'
import './calendar.css'

export default function Calendar() {
  const { route } = useApp()
  switch (route.name) {
    case 'appointment':
      return <VisitDetails />
    case 'appointmentForm':
      return <VisitForm />
    case 'clinics':
      return <WorkspaceList />
    case 'clinic':
      return <WorkspaceSettings />
    case 'invite':
      return <Invitation />
    case 'blockForm':
      return <UnavailableForm />
    default:
      return <Agenda />
  }
}

const source = (color: string) => ({ '--source': color }) as CSSProperties
const views = [
  { label: 'روزانه', value: 'day' },
  { label: 'هفتگی', value: 'week' },
  { label: 'ماهانه', value: 'month' },
]
const visitNames = ['حضوری', 'منزل مراجع', 'آنلاین'] as const
const visitIcons = { حضوری: MapPin, 'منزل مراجع': Home, آنلاین: Video }
const swatches = ['#167467', '#366DA6', '#8061A5', '#A25F3C', '#9F4966', '#575D77']

function Status({ a }: { a: Appointment }) {
  return <Badge tone={tones[statusLabels.findIndex((s) => s === a.status)] ?? 'gray'}>{a.status}</Badge>
}
function Source({ c }: { c: Clinic }) {
  return (
    <span className="cal-line">
      <i className="cal-dot" style={source(c.color)} />
      {c.name}
    </span>
  )
}
function PatientLine({ id }: { id: string }) {
  const { db, go } = useApp()
  const p = db.patients.find((p) => p.id === id)
  if (!p) return null
  return (
    <Row
      title={patientName(p, db.settings.hidden)}
      subtitle={db.settings.hidden ? 'پروندهٔ مراجع' : fa(p.age) + ' ' + p.unit + ' · ' + p.category}
      leading={<Avatar patient={p} size={48} />}
      onClick={() => go('patient', { id })}
    />
  )
}

function Agenda() {
  const { db, route, go, update, confirm, toast } = useApp()
  const [filter, setFilter] = useState(route.clinicId || db.workspace)
  const [view, setView] = useState<string>(route.mode || db.settings.view)
  const [date, setDate] = useState(route.date || today)
  const [sheet, setSheet] = useState('')
  const [slotClinic, setSlotClinic] = useState('private')
  const touch = useRef([0, 0])
  const options = [
    { value: 'all', label: 'همه جلسات' },
    { value: 'clinics', label: 'جلسات کلینیکی' },
    ...db.clinics.map((c) => ({ value: c.id, label: c.id === 'private' ? 'جلسات شخصی' : c.name })),
  ]
  const active = sorted(db.appointments.filter((a) => matches(a, filter)))
  const booked = active.filter((a) => !closed(a))
  const requests = sorted(db.bookingRequests.filter((a) => matches(a, filter)))
  const month = view === 'month'
  const week = view === 'week'
  const dates = month
    ? monthDates(date)
    : Array.from({ length: 7 }, (_, i) => addDays(weekStart(date), i))
  const [year, m, d] = jalaliParts(date)
  const count = booked.filter((a) => (week ? dates.includes(a.date) : a.date === date)).length
  const nav = (sign: number) => {
    if (month) {
      const next = monthDates(date, sign)
      setDate(next[Math.min(next.length, d) - 1])
    } else setDate(addDays(date, sign * 7))
  }
  const showDay = (day: string) => {
    setDate(day)
    if (week || month) setView('day')
  }
  const add = (time?: string, clinicId?: string) => {
    setSheet('')
    go('appointmentForm', {
      date: date < today ? today : date,
      time,
      clinicId: clinicId || (filter === 'all' || filter === 'clinics' ? undefined : filter),
    })
  }
  const openSlots = () => {
    setSlotClinic(filter === 'all' ? 'private' : filter === 'clinics' ? 'mehr' : filter)
    setSheet('slots')
  }
  const slots = freeSlots(db, slotClinic, date, 45)
  const selected = options.find((o) => o.value === filter)!
  return (
    <>
      <Header
        title="جلسات"
        back={false}
        action={
          <div className="cal-line">
            <IconButton
              icon={Ban}
              label="بستن بازهٔ زمانی"
              onClick={() => go('blockForm', { date: date < today ? today : date })}
            />
            <IconButton icon={Plus} className="cal-add" label="ثبت جلسه" onClick={() => add()} />
          </div>
        }
      />
      <main className="content stack">
        <div>
          <Segment options={views} value={view} onChange={setView} />
          <div className="cal-date-nav">
            <button className="cal-chip" aria-label="فیلتر مرکز" onClick={() => setSheet('filter')}>
              {selected.label}
              <ChevronDown size={15} />
            </button>
            <button
              className="cal-link"
              onClick={() => {
                setDate(today)
                setView('day')
              }}
            >
              امروز
            </button>
          </div>
          <div
            className="cal-board"
            onTouchStart={(e) => {
              touch.current = [e.touches[0].clientX, e.touches[0].clientY]
            }}
            onTouchEnd={(e) => {
              const dx = e.changedTouches[0].clientX - touch.current[0]
              const dy = e.changedTouches[0].clientY - touch.current[1]
              if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.5) nav(Math.sign(dx))
            }}
          >
            <div className="cal-board-hd">
              <button
                className="cal-nav-btn"
                aria-label={month ? 'ماه قبل' : 'هفتهٔ قبل'}
                onClick={() => nav(-1)}
              >
                <ChevronRight size={21} />
              </button>
              <strong className="cal-title" aria-live="polite">
                {months[m - 1]} {fa(year)}
              </strong>
              <button
                className="cal-nav-btn"
                aria-label={month ? 'ماه بعد' : 'هفتهٔ بعد'}
                onClick={() => nav(1)}
              >
                <ChevronLeft size={21} />
              </button>
            </div>
            <div className={'cal-grid ' + (month ? 'cal-grid-month' : '')}>
              {month &&
                days.map((day) => (
                  <span className="cal-day-name" key={day}>
                    {day[0]}
                  </span>
                ))}
              {month && Array.from({ length: dayIndex(dates[0]) }, (_, i) => <span key={i} />)}
              {dates.map((day) => {
                const centers = db.clinics.filter((c) =>
                  booked.some((a) => a.date === day && a.clinicId === c.id),
                )
                return (
                  <button
                    key={day}
                    className={'cal-day ' + (today === day ? 'cal-day-today' : '')}
                    aria-label={
                      dateText(day, true) +
                      '، ' +
                      fa(booked.filter((a) => a.date === day).length) +
                      ' جلسه'
                    }
                    aria-pressed={date === day}
                    onClick={() => showDay(day)}
                  >
                    {!month && <span className="cal-day-name">{days[dayIndex(day)][0]}</span>}
                    {fa(jalaliParts(day)[2])}
                    <span className="cal-dots">
                      {centers.map((c) => (
                        <i key={c.id} style={source(c.color)} />
                      ))}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
          {!!requests.length && (
            <button className="cal-option cal-pending" onClick={() => setSheet('pending')}>
              <Mail size={18} />
              <span className="cal-col">{fa(requests.length)} درخواست در انتظار پذیرش</span>
              <ChevronLeft size={16} />
            </button>
          )}
          <div className="cal-section-hd">
            <strong>
              {week ? 'برنامهٔ هفته' : date === today ? 'برنامهٔ امروز' : dateText(date)}{' '}
              <span className="cal-counter">· {fa(count)} جلسه</span>
            </strong>
            {!week && date >= today && (
              <button className="cal-link" onClick={openSlots}>
                <Clock size={16} />
                زمان‌های آزاد
              </button>
            )}
          </div>
          {week ? (
            dates.map((day) => {
              const list = active.filter((a) => a.date === day)
              const blocked = db.blocks.filter((a) => a.date === day)
              return (
                <button key={day} className="cal-week-row" onClick={() => showDay(day)}>
                  <span className="cal-week-day">
                    {days[dayIndex(day)]}
                    <small>{dateText(day)}</small>
                  </span>
                  <span className="cal-col">
                    {!list.length && !blocked.length && <span className="cal-meta">بدون جلسه</span>}
                    {list.map((a) => (
                      <span
                        key={a.id}
                        className="cal-week-event"
                        style={source(db.clinics.find((c) => c.id === a.clinicId)!.color)}
                      >
                        <i className="cal-dot" />
                        <bdi>{fa(a.time)}</bdi>
                        <span
                          className="cal-ellip"
                          style={{ textDecoration: closed(a) ? 'line-through' : '' }}
                        >
                          {patientName(
                            db.patients.find((p) => p.id === a.patientId),
                            db.settings.hidden,
                          )}
                        </span>
                      </span>
                    ))}
                    {blocked.map((b) => (
                      <span className="cal-meta" key={b.id}>
                        <Ban size={14} />
                        {fa(b.time)} · زمان بسته
                      </span>
                    ))}
                  </span>
                  <ChevronLeft size={16} />
                </button>
              )
            })
          ) : (
            <Timeline
              visits={active.filter((a) => a.date === date)}
              blocks={db.blocks.filter((a) => a.date === date)}
              add={() => add()}
            />
          )}
        </div>
      </main>
      <Sheet title="فیلتر جلسات" open={sheet === 'filter'} onClose={() => setSheet('')}>
        {options.map((o) => (
          <button
            key={o.value}
            className="cal-option"
            aria-pressed={filter === o.value}
            onClick={() => {
              setFilter(o.value)
              setSheet('')
            }}
          >
            <i
              className="cal-dot"
              style={source(db.clinics.find((c) => c.id === o.value)?.color ?? 'var(--muted)')}
            />
            <span className="cal-col">{o.label}</span>
            {filter === o.value && <Check size={18} />}
          </button>
        ))}
      </Sheet>
      <Sheet title="زمان‌های آزاد" open={sheet === 'slots'} onClose={() => setSheet('')}>
        <div className="stack">
          <Field label={dateText(date, true) + ' · ۴۵ دقیقه'}>
            <Select value={slotClinic} onChange={(e) => setSlotClinic(e.target.value)}>
              {db.clinics.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          {slotClinic !== 'private' && <p className="small muted">ثبت نهایی نوبت با پذیرش مرکز است.</p>}
          {db.clinics.find((c) => c.id === slotClinic)?.canRequest === false ? (
            <p className="cal-note">این مرکز دسترسی ثبت درخواست را به شما نداده است.</p>
          ) : slots.length ? (
            <SlotList slots={slots} onSelect={(t) => add(t, slotClinic)} />
          ) : (
            <p className="muted">زمان آزادی برای این روز پیدا نشد.</p>
          )}
          <Button
            variant="secondary"
            icon={Ban}
            onClick={() => {
              setSheet('')
              go('blockForm', { date })
            }}
          >
            بستن بازهٔ زمانی
          </Button>
        </div>
      </Sheet>
      <Sheet title="درخواست‌های نوبت" open={sheet === 'pending'} onClose={() => setSheet('')}>
        {requests.map((a) => (
          <div className="cal-option" key={a.id}>
            <div className="cal-col">
              <strong>
                {patientName(
                  db.patients.find((p) => p.id === a.patientId),
                  db.settings.hidden,
                )}
              </strong>
              <p className="cal-meta">
                {dateText(a.date)} · {fa(a.time)} · {db.clinics.find((c) => c.id === a.clinicId)?.name}
              </p>
            </div>
            <button
              className="cal-link"
              onClick={() =>
                confirm(
                  'پس گرفتن درخواست',
                  'این درخواست از فهرست پذیرش حذف شود؟',
                  () => {
                    update({ bookingRequests: db.bookingRequests.filter((b) => b.id !== a.id) })
                    setSheet('')
                    toast('درخواست پس گرفته شد')
                  },
                  true,
                )
              }
            >
              پس گرفتن
            </button>
          </div>
        ))}
      </Sheet>
    </>
  )
}

function SlotList({ slots, onSelect }: { slots: string[]; onSelect: (t: string) => void }) {
  return (
    <div className="cal-slots">
      {slots.map((t) => (
        <button key={t} className="cal-slot" onClick={() => onSelect(t)}>
          {fa(t)}
        </button>
      ))}
    </div>
  )
}

function Timeline({
  visits,
  blocks,
  add,
}: {
  visits: Appointment[]
  blocks: Block[]
  add: () => void
}) {
  const { db, go } = useApp()
  const list = sorted<Appointment | Block>([...visits, ...blocks])
  if (!list.length)
    return (
      <Empty
        title="جلسه‌ای در این روز نیست"
        icon={CalendarDays}
        action={
          <Button icon={Plus} onClick={add}>
            ثبت جلسه
          </Button>
        }
      />
    )
  return (
    <div className="cal-timeline">
      {list.map((a, i) => {
        const time = (
          <span className="cal-time">
            <bdi>{fa(a.time)}</bdi>
            <small>{fa(endTime(a))}</small>
          </span>
        )
        if ('reason' in a)
          return (
            <div key={a.id} className="cal-entry">
              {time}
              <button className="cal-item cal-block" onClick={() => go('blockForm', { id: a.id })}>
                <Ban size={18} />
                <span className="cal-col">{a.reason || 'زمان بسته'}</span>
                <Pencil size={16} />
              </button>
            </div>
          )
        const p = db.patients.find((p) => p.id === a.patientId)
        const c = db.clinics.find((c) => c.id === a.clinicId)!
        const prev = list
          .slice(0, i)
          .reverse()
          .find((b): b is Appointment => 'patientId' in b && !closed(b))
        const travel = prev && !closed(a) ? buffer(prev, a, db.clinics) : 0
        return (
          <div key={a.id}>
            {travel > 0 && (
              <div className="cal-travel">
                <Car size={16} />
                {fa(travel)} دقیقه برای رفت‌وآمد
              </div>
            )}
            <div className="cal-entry" style={source(c.color)}>
              {time}
              <button className="cal-item" onClick={() => go('appointment', { id: a.id })}>
                <div className="cal-col">
                  <div className="cal-line">
                    <strong className="cal-title-sm cal-ellip">
                      {patientName(p, db.settings.hidden)}
                    </strong>
                    {a.series && <Repeat2 size={14} />}
                  </div>
                  <div className="cal-meta">
                    {c.name}
                    {a.visit && a.visit !== 'حضوری' && ' · ' + a.visit}
                  </div>
                  <div className="cal-meta">
                    <Status a={a} />
                    <span>{fa(a.duration)} دقیقه</span>
                    {a.request && <Mail size={15} />}
                  </div>
                </div>
                <ChevronLeft size={17} color="var(--muted)" />
              </button>
            </div>
          </div>
        )
      })}
    </div>
  )
}

function VisitDetails() {
  const { db, route, go, update, toast, confirm } = useApp()
  const [sheet, setSheet] = useState('')
  const [request, setRequest] = useState('')
  const [error, setError] = useState('')
  const [scope, setScope] = useState<Scope>('one')
  const a = db.appointments.find((a) => a.id === route.id)!
  const c = db.clinics.find((c) => c.id === a.clinicId)!
  const VisitIcon = visitIcons[a.visit ?? 'حضوری']
  const permission = c.canEdit || !!c.canRequest
  const activeNow = a.date === today && !closed(a) && a.status !== statusLabels[3]
  const canMove = !closed(a) && a.status !== statusLabels[3] && a.date >= today
  const saveChanges = (patch: Partial<Appointment>, msg: string, forSeries = false) => {
    update({
      appointments: db.appointments.map((b) =>
        (forSeries ? inScope(b, a, scope) : b.id === a.id) ? { ...b, ...patch } : b,
      ),
    })
    setSheet('')
    toast(msg)
  }
  const edit = (scope: Scope) => {
    setScope(scope)
    setSheet('')
    if (db.settings.hidden) {
      toast('برای ویرایش، حالت پنهان را در تنظیمات خاموش کنید.')
      return
    }
    if (c.canEdit) go('appointmentForm', { id: a.id, mode: scope })
    else {
      setRequest(a.request ?? '')
      setError('')
      setSheet('request')
    }
  }
  const setStatus = (index: number) => {
    if (
      index === 2 &&
      db.appointments.some(
        (other) => other.id !== a.id && other.status === statusLabels[2] && other.date === a.date,
      )
    ) {
      setSheet('')
      toast('ابتدا جلسهٔ در حال برگزاری را پایان دهید.')
      return
    }
    const status = statusLabels[index]
    if (index === 4) {
      confirm(
        'لغو جلسه',
        'جلسهٔ ' + dateText(a.date) + ' ساعت ' + fa(a.time) + ' لغو و این بازه آزاد شود؟',
        () => saveChanges({ status, request: undefined }, 'جلسه لغو شد'),
        true,
      )
    } else if (index === 5) {
      confirm(
        'ثبت عدم حضور',
        'عدم حضور مراجع در پرونده ثبت شود؟',
        () => saveChanges({ status }, 'عدم حضور ثبت شد'),
        true,
      )
    } else {
      if (closed(a)) {
        const error = stageBooking(db, [{ ...a, status }])
        if (error) {
          toast(error)
          return
        }
      }
      saveChanges({ status }, 'وضعیت جلسه تغییر کرد')
    }
  }
  return (
    <>
      <Header title="جزئیات جلسه" />
      <main className="content stack">
        <Panel className="cal-hero">
          <div className="between">
            <Source c={c} />
            <Status a={a} />
          </div>
          <h2 className="cal-hero-time" dir="ltr">
            {fa(a.time)} – {fa(endTime(a))}
          </h2>
          <div className="cal-meta">
            {dateText(a.date, true)} · {fa(a.duration)} دقیقه
          </div>
        </Panel>
        <Panel>
          <PatientLine id={a.patientId} />
          <Row
            leading={<VisitIcon size={20} />}
            title={a.visit || 'حضوری'}
            subtitle={db.settings.hidden ? 'مکان پنهان است' : a.location}
          />
          {a.series && (
            <Row
              leading={<Repeat2 size={20} />}
              title="جلسهٔ تکرارشونده"
              subtitle={
                fa(db.appointments.filter((b) => b.series === a.series).length) + ' جلسه در این مجموعه'
              }
            />
          )}
          <Row
            leading={<Bell size={20} />}
            title="یادآوری"
            subtitle={a.reminder ? fa(a.reminder) + ' دقیقه پیش از جلسه' : 'خاموش'}
            trailing={
              <button className="cal-link" onClick={() => setSheet('reminder')}>
                تغییر
              </button>
            }
          />
        </Panel>
        {!c.canEdit && (
          <p className="cal-note">
            <LockKeyhole size={18} />
            {c.canRequest
              ? 'زمان‌بندی با پذیرش است. تا تأیید درخواست تغییر، نوبت قبلی معتبر است.'
              : 'تغییر زمان و لغو جلسه فقط از طریق پذیرش این مرکز ممکن است.'}
          </p>
        )}
        {a.request && (
          <Panel>
            <Badge tone="amber">در انتظار بررسی پذیرش</Badge>
            <p className="cal-wrap">{db.settings.hidden ? 'متن درخواست پنهان است' : a.request}</p>
            <button
              className="cal-link"
              onClick={() =>
                confirm(
                  'پس گرفتن درخواست',
                  'درخواست تغییر همین نوبت پس گرفته شود؟',
                  () => saveChanges({ request: undefined }, 'درخواست پس گرفته شد'),
                  true,
                )
              }
            >
              پس گرفتن درخواست
            </button>
          </Panel>
        )}
        {permission && canMove && !a.request && (
          <Button
            variant="secondary"
            icon={Pencil}
            onClick={() => (a.series ? setSheet('scope') : edit('one'))}
          >
            {c.canEdit ? 'ویرایش جلسه' : 'درخواست تغییر از پذیرش'}
          </Button>
        )}
        <Button
          variant="secondary"
          icon={NotebookPen}
          onClick={() => go('noteForm', { id: a.id, patientId: a.patientId })}
        >
          ثبت یادداشت جلسه
        </Button>
      </main>
      <Footer>
        {activeNow && (
          <Button full onClick={() => setStatus(a.status === statusLabels[2] ? 3 : 2)}>
            {a.status === statusLabels[2] ? 'پایان جلسه' : 'شروع جلسه'}
          </Button>
        )}
        <Button
          full
          variant={activeNow ? 'secondary' : 'primary'}
          icon={CalendarCheck}
          onClick={() => setSheet('status')}
        >
          {activeNow ? 'تغییر وضعیت' : 'تغییر وضعیت جلسه'}
        </Button>
      </Footer>
      <Sheet title="تغییر وضعیت جلسه" open={sheet === 'status'} onClose={() => setSheet('')}>
        {statusLabels.map((label, i) => {
          if (!c.canEdit && (i === 4 || closed(a) || (i < 2 && a.status !== statusLabels[0])))
            return null
          return (
            <button
              className="cal-option"
              key={label}
              aria-pressed={a.status === label}
              onClick={() => setStatus(i)}
            >
              {label}
              {a.status === label && <Check size={18} />}
            </button>
          )
        })}
        {!c.canEdit && closed(a) && (
          <p className="muted">برای بازگرداندن این نوبت با پذیرش مرکز هماهنگ کنید.</p>
        )}
      </Sheet>
      <Sheet title="زمان یادآوری" open={sheet === 'reminder'} onClose={() => setSheet('')}>
        {[0, 5, 15, 30, 60, 120].map((v) => (
          <button
            key={v}
            className="cal-option"
            aria-pressed={v === (a.reminder ?? 0)}
            onClick={() => saveChanges({ reminder: v }, 'یادآوری به‌روز شد')}
          >
            {v ? fa(v) + ' دقیقه پیش از جلسه' : 'بدون یادآوری'}
            {v === a.reminder && <Check size={18} />}
          </button>
        ))}
      </Sheet>
      <Sheet title="کدام جلسات تغییر کنند؟" open={sheet === 'scope'} onClose={() => setSheet('')}>
        <p className="muted small">جلسات انجام‌شده، لغوشده و نوبت‌های عدم حضور تغییر نمی‌کنند.</p>
        <button className="cal-option" onClick={() => edit('one')}>
          فقط این جلسه
        </button>
        <button className="cal-option" onClick={() => edit('later')}>
          این جلسه و جلسات بعدی
        </button>
        <button className="cal-option" onClick={() => edit('all')}>
          همهٔ جلسات این مجموعه
        </button>
      </Sheet>
      <Sheet title="درخواست تغییر از پذیرش" open={sheet === 'request'} onClose={() => setSheet('')}>
        <p className="cal-meta">
          <Source c={c} /> ·{' '}
          {scope === 'all'
            ? 'همهٔ جلسات'
            : scope === 'later'
              ? 'این جلسه و جلسات بعدی'
              : dateText(a.date)}
        </p>
        <Field
          label="تغییر موردنظر"
          hint="اطلاعات سایر مراکز و مراجعان را در پیام ننویسید."
          error={error}
        >
          <Textarea
            maxLength={400}
            placeholder="مثلاً لطفاً نوبت را به ساعت ۱۲ منتقل کنید."
            value={request}
            onChange={(e) => {
              setRequest(fa(e.target.value))
              setError('')
            }}
          />
        </Field>
        <Button
          full
          onClick={() => {
            if (!request.trim()) {
              setError('متن درخواست را وارد کنید.')
              return
            }
            saveChanges({ request: request.trim() }, 'درخواست تغییر ثبت شد', true)
          }}
        >
          ثبت درخواست
        </Button>
      </Sheet>
    </>
  )
}

function VisitForm() {
  const { db, route, update, back, replace, go, toast } = useApp()
  const original = db.appointments.find((a) => a.id === route.id)
  const [patientId, setPatientId] = useState(original?.patientId || route.patientId || '')
  const p = db.patients.find((p) => p.id === patientId)
  const c = db.clinics.find(
    (c) => c.id === (original?.clinicId || p?.clinicId || route.clinicId || 'private'),
  )!
  const [date, setDate] = useState(original?.date || route.date || today)
  const [visit, setVisit] = useState<NonNullable<Appointment['visit']>>(original?.visit ?? 'حضوری')
  const [duration, setDuration] = useState(original?.duration ?? 45)
  const slots = freeSlots(db, c.id, date, duration, visit, original?.id)
  const [time, setTime] = useState(original?.time || route.time || slots[0] || c.start)
  const [location, setLocation] = useState(original?.location || '')
  const [reminder, setReminder] = useState(original?.reminder ?? 15)
  const [repeat, setRepeat] = useState(0)
  const [count, setCount] = useState(4)
  const [sheet, setSheet] = useState('')
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const scope = (route.mode ?? 'one') as Scope
  const available = db.patients.filter(
    (p) => !p.archived && (!route.clinicId || route.clinicId === p.clinicId),
  )
  const visible = available.filter((p) => patientName(p, db.settings.hidden).includes(query.trim()))
  const allowed = c.canEdit || (!original && c.canRequest)
  const fail = (message: string) => {
    setError(message)
    toast(message)
  }
  const save = () => {
    if (!p) return fail('ابتدا مراجع را انتخاب کنید.')
    if (!allowed) return fail('برای ثبت نوبت با پذیرش مرکز هماهنگ کنید.')
    if (!date || date < today) return fail('امروز یا روزهای بعد را انتخاب کنید.')
    if (!original && date === today && time < demoTime)
      return fail('برای امروز ساعتی بعد از ' + fa(demoTime) + ' انتخاب کنید.')
    if (visit === 'منزل مراجع' && !location.trim()) return fail('نشانی محل جلسه را بنویسید.')
    const values = {
      patientId: p.id,
      clinicId: c.id,
      time,
      duration,
      visit,
      reminder,
      location:
        location.trim() ||
        (visit === 'آنلاین' ? 'تماس تصویری' : c.id === 'private' ? 'مطب شخصی' : c.name),
    }
    let proposals: Appointment[]
    if (original) {
      const delta = dayDiff(original.date, date)
      proposals = db.appointments
        .filter((a) => inScope(a, original, scope))
        .map((a) => ({ ...a, ...values, date: addDays(a.date, delta) }))
    } else {
      const series = repeat ? uid() : undefined
      proposals = Array.from({ length: repeat ? count : 1 }, (_, i) => ({
        ...values,
        series,
        id: uid(),
        status: statusLabels[0],
        date: addDays(date, i * repeat),
      }))
    }
    const issue = stageBooking(db, proposals)
    if (issue) return fail(issue)
    if (c.canEdit) {
      const moved = new Set(proposals.map((a) => a.id))
      update({
        appointments: sorted([...db.appointments.filter((a) => !moved.has(a.id)), ...proposals]),
      })
      if (original) back()
      else replace('appointment', { id: proposals[0].id })
      toast(
        original
          ? 'تغییرات ذخیره شد'
          : proposals.length > 1
            ? fa(proposals.length) + ' جلسه ثبت شد'
            : 'جلسه ثبت شد',
      )
    } else {
      if (
        proposals.some((a) =>
          db.bookingRequests.some(
            (b) => a.date === b.date && a.time === b.time && a.patientId === b.patientId,
          ),
        )
      )
        return fail('این درخواست قبلاً ثبت شده است.')
      update({ bookingRequests: [...db.bookingRequests, ...proposals] })
      back()
      toast('درخواست نوبت در تقویم ثبت شد')
    }
  }
  return (
    <>
      <Header title={original ? 'ویرایش جلسه' : 'ثبت جلسه'} />
      <main className="content stack" onChange={() => setError('')}>
        {original ? (
          <Panel>
            <PatientLine id={patientId} />
          </Panel>
        ) : (
          <Field label="مراجع" error={error && !p ? error : ''}>
            <button
              className="control between"
              aria-label={p ? patientName(p, db.settings.hidden) : 'انتخاب مراجع'}
              onClick={() => setSheet('patient')}
            >
              <span className="cal-line">
                {p && <Avatar patient={p} size={30} />}{' '}
                {p ? patientName(p, db.settings.hidden) : 'انتخاب مراجع'}
              </span>
              <ChevronDown size={18} />
            </button>
          </Field>
        )}
        {(p || route.clinicId) && (
          <div className="cal-meta">
            <Source c={c} /> · {c.canEdit ? 'زمان‌بندی مستقیم' : 'زمان‌بندی با پذیرش'}
          </div>
        )}
        {!allowed && (
          <p className="cal-note">
            <LockKeyhole size={18} />
            این مرکز امکان ثبت درخواست نوبت را نداده است. با پذیرش هماهنگ کنید.
          </p>
        )}
        {allowed && !c.canEdit && (
          <p className="cal-note">درخواست در تقویم شما می‌ماند تا پذیرش نوبت را تأیید کند.</p>
        )}
        {original?.series && (
          <p className="cal-note">
            <Repeat2 size={17} />
            {scope === 'all'
              ? 'ویرایش همهٔ جلسات این مجموعه'
              : scope === 'later'
                ? 'ویرایش این جلسه و جلسات بعدی'
                : 'فقط ویرایش همین جلسه'}
          </p>
        )}
        <div className="grid2">
          <DateField
            label="تاریخ"
            value={date}
            onChange={(v) => {
              setDate(v)
              if (!original) {
                const available = freeSlots(db, c.id, v, duration, visit)
                if (!available.includes(time) && available.length) setTime(available[0])
              }
              setError('')
            }}
          />
          <TimeField
            label="ساعت شروع"
            value={time}
            onChange={(v) => {
              setTime(v)
              setError('')
            }}
          />
        </div>
        {!original && p && allowed && (
          <div className="slot-strip" role="group" aria-label="پیشنهاد زمان آزاد">
            {slots.slice(0, 4).map((t) => (
              <button
                key={t}
                aria-pressed={t === time}
                onClick={() => {
                  setTime(t)
                  setError('')
                }}
              >
                {fa(t)}
              </button>
            ))}
            {!slots.length && (
              <p className="cal-error">زمان آزادی برای این مدت نیست. روز یا مدت دیگری انتخاب کنید.</p>
            )}
          </div>
        )}
        <div className="between">
          <button className="cal-link" onClick={() => setSheet('time')}>
            <Clock size={17} />
            زمان‌های آزاد
          </button>
          <span className="cal-meta">
            پایان جلسه · <bdi>{fa(asTime(minutes(time) + duration))}</bdi>
          </span>
        </div>
        <div className="grid2">
          <Field label="مدت جلسه">
            <Select value={duration} onChange={(e) => setDuration(+e.target.value)}>
              {[15, 20, 30, 45, 60, 75, 90, 120].map((v) => (
                <option value={v} key={v}>
                  {fa(v)} دقیقه
                </option>
              ))}
            </Select>
          </Field>
          <Field label="یادآوری">
            <Select value={reminder} onChange={(e) => setReminder(+e.target.value)}>
              {[0, 5, 15, 30, 60, 120].map((v) => (
                <option key={v} value={v}>
                  {v ? fa(v) + ' دقیقه قبل' : 'خاموش'}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="نوع جلسه">
          <Select
            value={visit}
            onChange={(e) => {
              setVisit(e.target.value as typeof visit)
              setLocation('')
            }}
          >
            {visitNames.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </Select>
        </Field>
        <Field
          label={
            visit === 'آنلاین'
              ? 'روش تماس (اختیاری)'
              : visit === 'منزل مراجع'
                ? 'نشانی منزل'
                : 'محل جلسه (اختیاری)'
          }
        >
          <Input
            maxLength={150}
            value={location}
            onChange={(e) => setLocation(fa(e.target.value))}
            placeholder={
              visit === 'آنلاین'
                ? 'تماس تصویری'
                : visit === 'منزل مراجع'
                  ? 'نشانی محل جلسه'
                  : c.id === 'private'
                    ? 'مطب شخصی'
                    : c.name
            }
          />
        </Field>
        {!original && (
          <div className="grid2">
            <Field label="تکرار جلسه">
              <Select value={repeat} onChange={(e) => setRepeat(+e.target.value)}>
                <option value={0}>بدون تکرار</option>
                <option value={1}>هر روز</option>
                <option value={7}>هر هفته</option>
                <option value={14}>هر دو هفته</option>
              </Select>
            </Field>
            {!!repeat && (
              <Field label="تعداد جلسات">
                <Select value={count} onChange={(e) => setCount(+e.target.value)}>
                  {Array.from({ length: 11 }, (_, i) => (
                    <option key={i} value={i + 2}>
                      {fa(i + 2)} جلسه
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </div>
        )}
        {!!repeat && (
          <p className="cal-meta">
            پایان مجموعه · {dateText(addDays(date, repeat * (count - 1)), true)}
          </p>
        )}
        {error && p && (
          <p className="cal-error" role="alert">
            {error}
          </p>
        )}
      </main>
      <Footer>
        <Button full disabled={!allowed} onClick={save}>
          {original
            ? 'ذخیرهٔ تغییرات'
            : !c.canEdit
              ? 'ثبت درخواست نوبت'
              : repeat
                ? 'ثبت ' + fa(count) + ' جلسه'
                : 'ثبت جلسه'}
        </Button>
      </Footer>
      <Sheet title="انتخاب مراجع" open={sheet === 'patient'} onClose={() => setSheet('')}>
        <Input
          aria-label="جست‌وجوی مراجع"
          placeholder="جست‌وجوی نام مراجع"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {visible.map((p) => (
          <button
            key={p.id}
            className="cal-option"
            aria-pressed={patientId === p.id}
            onClick={() => {
              if (patientId !== p.id) {
                setPatientId(p.id)
                setLocation('')
                if (!route.time) setTime(freeSlots(db, p.clinicId, date, duration, visit)[0] ?? time)
              }
              setQuery('')
              setSheet('')
              setError('')
            }}
          >
            <Avatar patient={p} size={38} />
            <span className="cal-col">
              {patientName(p, db.settings.hidden)}
              <span className="cal-meta">{db.clinics.find((c) => c.id === p.clinicId)?.name}</span>
            </span>
            {p.id === patientId && <Check size={18} />}
          </button>
        ))}
        {!visible.length && (
          <Empty
            title="مراجعی پیدا نشد"
            text={route.clinicId ? 'فقط مراجعان مرکز انتخابی نمایش داده می‌شوند.' : undefined}
            action={
              <Button
                variant="secondary"
                icon={Plus}
                onClick={() => {
                  setSheet('')
                  go('patientForm', { clinicId: route.clinicId })
                }}
              >
                افزودن مراجع
              </Button>
            }
          />
        )}
      </Sheet>
      <Sheet title="زمان‌های آزاد" open={sheet === 'time'} onClose={() => setSheet('')}>
        <p className="cal-meta">
          {dateText(date)} · {fa(duration)} دقیقه · {c.name}
        </p>
        {slots.length ? (
          <SlotList
            slots={slots}
            onSelect={(t) => {
              setTime(t)
              setSheet('')
              setError('')
            }}
          />
        ) : (
          <p>در این روز زمان کافی برای جلسه وجود ندارد.</p>
        )}
      </Sheet>
    </>
  )
}

function WorkspaceList() {
  const { db, go, update, toast } = useApp()
  const [switching, setSwitching] = useState(false)
  const selected = db.clinics.find((c) => c.id === db.workspace)
  const blocks = sorted(db.blocks.filter((a) => a.date >= today))
  return (
    <>
      <Header title="مراکز همکاری من" />
      <main className="content stack">
        <button className="cal-workspace-select" onClick={() => setSwitching(true)}>
          <div className="cal-col">
            <p className="cal-meta">فضای کاری فعال</p>
            <h3>{selected?.name || 'همهٔ مراکز و مراجعان شخصی'}</h3>
          </div>
          <ChevronDown size={21} />
        </button>
        <p className="small muted">این انتخاب، فیلتر پیش‌فرض جلسات و مراجعان را تغییر می‌دهد.</p>
        <Panel>
          {db.clinics.map((c) => (
            <Row
              key={c.id}
              leading={
                <span className="cal-center-icon" style={source(c.color)}>
                  {c.id === 'private' ? <Home size={21} /> : <Building2 size={21} />}
                </span>
              }
              title={c.name}
              subtitle={
                fa(c.shifts.length) + ' روز در هفته · ' + (c.canEdit ? 'مدیریت شخصی' : 'با پذیرش مرکز')
              }
              onClick={() => go('clinic', { id: c.id })}
            />
          ))}
        </Panel>
        {db.inviteStatus !== 'accepted' && (
          <Panel>
            <Row
              leading={<Mail size={21} />}
              title={db.inviteStatus === 'pending' ? 'دعوت به همکاری' : 'پیوستن با کد دعوت'}
              subtitle={db.inviteStatus === 'pending' ? invited.name : 'بررسی مجدد دعوت‌نامه'}
              trailing={db.inviteStatus === 'pending' ? <Badge tone="amber">۱ جدید</Badge> : undefined}
              onClick={() => go('invite')}
            />
          </Panel>
        )}
        <Section
          title="زمان‌های بسته"
          action={
            <IconButton icon={CirclePlus} label="بستن بازهٔ زمانی" onClick={() => go('blockForm')} />
          }
        />
        <Panel>
          {blocks.length ? (
            blocks.map((b) => (
              <Row
                key={b.id}
                leading={<Ban size={19} />}
                title={b.reason || 'زمان بسته'}
                subtitle={
                  <>
                    {dateText(b.date)} · <bdi>{fa(b.time)}</bdi> تا <bdi>{fa(endTime(b))}</bdi>
                  </>
                }
                onClick={() => go('blockForm', { id: b.id })}
              />
            ))
          ) : (
            <Row
              title="بستن بازهٔ زمانی"
              subtitle="جلوگیری از رزرو جلسه در همهٔ مراکز"
              leading={<Ban size={19} />}
              onClick={() => go('blockForm')}
            />
          )}
        </Panel>
        <p className="cal-note">
          <ShieldCheck size={19} />
          هر مرکز فقط جلسات خودش و زمان‌های آزاد شما را می‌بیند. علت بستن زمان و اطلاعات سایر مراکز
          خصوصی است.
        </p>
      </main>
      <Sheet title="انتخاب فضای کاری" open={switching} onClose={() => setSwitching(false)}>
        {[{ id: 'all', name: 'همهٔ مراکز و مراجعان شخصی', color: 'var(--muted)' }, ...db.clinics].map(
          (c) => (
            <button
              key={c.id}
              className="cal-option"
              aria-pressed={c.id === db.workspace}
              onClick={() => {
                update({ workspace: c.id })
                setSwitching(false)
                toast('فضای کاری تغییر کرد')
              }}
            >
              <i className="cal-dot" style={source(c.color)} />
              <span className="cal-col">{c.name}</span>
              {c.id === db.workspace && <Check size={19} />}
            </button>
          ),
        )}
      </Sheet>
    </>
  )
}

function WorkspaceSettings() {
  const { db, route, update, back, toast } = useApp()
  const [draft, setDraft] = useState<Clinic>(db.clinics.find((c) => c.id === route.id)!)
  const [preview, setPreview] = useState(false)
  const [previewDay, setPreviewDay] = useState(today)
  const personal = draft.id === 'private'
  const change = (patch: Partial<Clinic>) => setDraft({ ...draft, ...patch })
  const editDay = (i: number, times: [string, string]) => {
    change({ hours: { ...draft.hours, [i]: times } })
  }
  const toggle = (i: number) => {
    const active = draft.shifts.includes(i)
    change({ shifts: active ? draft.shifts.filter((d) => d !== i) : [...draft.shifts, i].sort() })
  }
  const clinics = db.clinics.map((c) => (c.id === draft.id ? draft : c))
  const previewSlots = freeSlots({ ...db, clinics }, draft.id, previewDay, 45)
  const previewEvents = sorted(
    db.appointments.filter((a) => a.clinicId === draft.id && a.date === previewDay && !closed(a)),
  )
  const invalid = draft.shifts.find((d) => {
    const [s, e] = shift(draft, d)
    return !validTime(s) || !validTime(e) || e <= s
  })
  const save = () => {
    if (!draft.shifts.length) {
      toast('حداقل یک روز کاری انتخاب کنید.')
      return
    }
    if (invalid != null) {
      toast('ساعت پایان ' + days[invalid] + ' باید بعد از شروع باشد.')
      return
    }
    const [start, end] = shift(draft, draft.shifts[0])
    const patched = {
      ...draft,
      start,
      end,
      hours: Object.fromEntries(days.map((_, i) => [i, shift(draft, i)])) as Record<
        number,
        [string, string]
      >,
    }
    update({
      clinics: clinics.map((c) => (c.id === draft.id ? patched : c)),
      ...(personal ? { profile: { ...db.profile, days: draft.shifts, start, end } } : {}),
    })
    back()
    toast('برنامهٔ کاری ذخیره شد')
  }
  return (
    <>
      <Header title={personal ? 'مراجعان شخصی' : 'تنظیمات مرکز'} />
      <main className="content stack">
        <Panel className="stack">
          <h3>
            <Source c={draft} />
          </h3>
          <div className="cal-swatch-row" role="group" aria-label="رنگ مرکز">
            {swatches.map((color, i) => (
              <button
                key={color}
                className="cal-swatch"
                aria-label={['یشمی', 'آبی', 'بنفش', 'کهربایی', 'زرشکی', 'خاکستری'][i]}
                aria-pressed={draft.color === color}
                style={source(color)}
                onClick={() => change({ color })}
              >
                <span>{draft.color === color && <Check size={19} />}</span>
              </button>
            ))}
          </div>
          <p className="cal-note">
            <ShieldCheck size={18} />
            {draft.canEdit
              ? 'ثبت، ویرایش و لغو نوبت‌ها در اختیار شماست.'
              : draft.canRequest
                ? 'پذیرش نوبت‌ها را مدیریت می‌کند. شما می‌توانید درخواست تغییر بدهید و حضور را ثبت کنید.'
                : 'ثبت حضور با شماست. ثبت نوبت، تغییر و لغو فقط در اختیار پذیرش است.'}
          </p>
          {!personal && (
            <button className="cal-link" onClick={() => setPreview(true)}>
              پذیرش چه می‌بیند؟ <ArrowLeft size={16} />
            </button>
          )}
        </Panel>
        <Section title="شیفت‌های هفتگی" />
        <Panel className="cal-shifts">
          <div className="cal-shift-row cal-meta">
            <span>روز کاری</span>
            <span>شروع</span>
            <span>پایان</span>
          </div>
          {days.map((day, i) => {
            const on = draft.shifts.includes(i)
            const [s, e] = shift(draft, i)
            return (
              <div className="cal-shift-row" key={i}>
                <button className="cal-toggle" aria-pressed={on} onClick={() => toggle(i)}>
                  <span>{on && <Check size={15} />}</span>
                  {day}
                </button>
                {on ? (
                  <>
                    <TimeField label={'شروع ' + day} value={s} onChange={(v) => editDay(i, [v, e])} />
                    <TimeField label={'پایان ' + day} value={e} onChange={(v) => editDay(i, [s, v])} />
                  </>
                ) : (
                  <span className="cal-meta">تعطیل</span>
                )}
              </div>
            )
          })}
        </Panel>
        {invalid != null && (
          <p className="cal-error" role="alert">
            ساعت پایان {days[invalid]} باید بعد از شروع باشد.
          </p>
        )}
        <Field
          label="زمان رفت‌وآمد بین مراکز"
          hint="فاصلهٔ بیشتر بین دو مرکز ملاک است. جلسات آنلاین نیاز به رفت‌وآمد ندارند."
        >
          <Select value={draft.travel} onChange={(e) => change({ travel: +e.target.value })}>
            {[0, 10, 15, 20, 30, 45, 60, 90].map((n) => (
              <option key={n} value={n}>
                {n ? fa(n) + ' دقیقه' : 'بدون فاصله'}
              </option>
            ))}
          </Select>
        </Field>
        <p className="small muted">تغییر شیفت‌ها بر زمان جلسات قبلی اثری ندارد.</p>
      </main>
      <Footer>
        <Button full onClick={save}>
          ذخیرهٔ تنظیمات
        </Button>
      </Footer>
      <Sheet title="اطلاعات قابل مشاهده برای پذیرش" open={preview} onClose={() => setPreview(false)}>
        <p className="cal-meta">
          <Source c={draft} />
        </p>
        <div className="between">
          <IconButton
            icon={ChevronRight}
            label="روز قبل"
            disabled={previewDay <= today}
            onClick={() => setPreviewDay(addDays(previewDay, -1))}
          />
          <strong>{dateText(previewDay, true)}</strong>
          <IconButton
            icon={ChevronLeft}
            label="روز بعد"
            onClick={() => setPreviewDay(addDays(previewDay, 1))}
          />
        </div>
        <h3>جلسات همین مرکز</h3>
        {previewEvents.length ? (
          previewEvents.map((a) => (
            <p key={a.id}>
              {fa(a.time)} ·{' '}
              {patientName(
                db.patients.find((p) => p.id === a.patientId),
                db.settings.hidden,
              )}
            </p>
          ))
        ) : (
          <p className="muted">جلسه‌ای ثبت نشده است.</p>
        )}
        <h3>زمان‌های آزاد برای جلسهٔ ۴۵ دقیقه‌ای</h3>
        <p className="cal-note">
          {previewSlots.length ? previewSlots.map(fa).join(' ، ') : 'زمان آزادی وجود ندارد.'}
        </p>
        <p className="small muted">جزئیات سایر نوبت‌ها و دلیل بسته بودن زمان‌ها پنهان است.</p>
      </Sheet>
    </>
  )
}

function Invitation() {
  const { db, update, confirm, toast, back } = useApp()
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [valid, setValid] = useState(db.inviteStatus === 'pending')
  const accept = () => {
    update({ inviteStatus: 'accepted', clinics: [...db.clinics, invited] })
    back()
    toast('به ' + invited.name + ' پیوستید')
  }
  const decline = () =>
    confirm(
      'رد دعوت‌نامه',
      'دعوت به همکاری با ' + invited.name + ' رد شود؟',
      () => {
        update({ inviteStatus: 'declined' })
        back()
        toast('دعوت‌نامه رد شد')
      },
      true,
    )
  return (
    <>
      <Header title="دعوت به همکاری" />
      <main className="content stack">
        {db.inviteStatus === 'accepted' ? (
          <Empty
            title="عضو کلینیک نوین هستید"
            icon={CircleCheck}
            action={<Button onClick={back}>بازگشت</Button>}
          />
        ) : valid ? (
          <>
            <Panel className="cal-invite stack">
              <span className="cal-center-icon" style={source(invited.color)}>
                <Building2 size={26} />
              </span>
              <h2>{invited.name}</h2>
              <p className="muted">از شما برای همکاری به عنوان کاردرمانگر دعوت شده است.</p>
            </Panel>
            <Panel>
              <Row
                leading={<Clock size={21} />}
                title="شیفت پیشنهادی"
                subtitle="شنبه، دوشنبه و چهارشنبه · ۱۶ تا ۲۰"
              />
              <Row
                leading={<CalendarDays size={21} />}
                title="مدیریت نوبت‌ها با پذیرش"
                subtitle="امکان ثبت درخواست تغییر و ثبت حضور مراجع"
              />
              <Row
                leading={<ShieldCheck size={21} />}
                title="حریم خصوصی"
                subtitle="مرکز فقط نوبت‌های خودش و زمان‌های آزاد شما را می‌بیند."
              />
            </Panel>
            <Button full onClick={accept}>
              پذیرفتن دعوت و پیوستن
            </Button>
            <Button variant="ghost" full onClick={decline}>
              رد دعوت‌نامه
            </Button>
          </>
        ) : (
          <>
            <Field label="کد دعوت مرکز" hint="کد نمونه برای کلینیک نوین ۱۴۰۵ است." error={error}>
              <Input
                inputMode="numeric"
                maxLength={4}
                value={fa(code)}
                onChange={(e) => {
                  setCode(en(e.target.value))
                  setError('')
                }}
              />
            </Field>
            <Button onClick={() => (code === '1405' ? setValid(true) : setError('کد دعوت درست نیست.'))}>
              بررسی کد دعوت
            </Button>
          </>
        )}
      </main>
    </>
  )
}

function UnavailableForm() {
  const { db, route, toast, confirm, update, back } = useApp()
  const old = db.blocks.find((b) => b.id === route.id)
  const [date, setDate] = useState(old?.date || route.date || today)
  const [time, setTime] = useState(old?.time || route.time || '12:00')
  const [end, setEnd] = useState(old ? endTime(old) : '13:00')
  const [reason, setReason] = useState(old?.reason || '')
  const [error, setError] = useState('')
  const rest = db.blocks.filter((b) => b.id !== old?.id)
  const save = () => {
    const block = {
      date,
      time,
      duration: minutes(end) - minutes(time),
      reason: reason.trim(),
      id: old?.id || uid(),
    }
    const message = blockConflict(block, db)
    if (message) {
      setError(message)
      return
    }
    update({ blocks: [...rest, block] })
    back()
    toast('زمان در همهٔ مراکز بسته شد')
  }
  const remove = () =>
    confirm(
      'باز کردن زمان',
      'این بازه دوباره برای ثبت جلسه در دسترس باشد؟',
      () => {
        update({ blocks: rest })
        back()
        toast('بازهٔ زمانی باز شد')
      },
      true,
    )
  return (
    <>
      <Header title={old ? 'ویرایش زمان بسته' : 'بستن بازهٔ زمانی'} />
      <main className="content stack">
        <p className="cal-note">
          <LockKeyhole size={18} />
          این بازه برای تمام مراکز بسته می‌شود. دلیل آن فقط برای شما قابل مشاهده است.
        </p>
        <DateField
          label="تاریخ"
          value={date}
          onChange={(v) => {
            setDate(v)
            setError('')
          }}
        />
        <div className="grid2">
          <TimeField
            label="از ساعت"
            value={time}
            onChange={(v) => {
              setTime(v)
              setError('')
            }}
          />
          <TimeField
            label="تا ساعت"
            value={end}
            onChange={(v) => {
              setEnd(v)
              setError('')
            }}
          />
        </div>
        <Field label="دلیل (اختیاری)">
          <Input
            value={reason}
            maxLength={70}
            onChange={(e) => setReason(fa(e.target.value))}
            placeholder="مثلاً استراحت"
          />
        </Field>
        {error && (
          <p className="cal-error" role="alert">
            {error}
          </p>
        )}
        {old && (
          <Button variant="ghost" icon={Trash2} onClick={remove}>
            باز کردن بازه
          </Button>
        )}
      </main>
      <Footer>
        <Button full onClick={save}>
          {old ? 'ذخیرهٔ تغییرات' : 'بستن بازه'}
        </Button>
      </Footer>
    </>
  )
}
