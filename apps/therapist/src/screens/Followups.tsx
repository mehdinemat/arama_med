import { Attachment } from '@arama/ui/Attachment'
import { useEffect, useRef, useState } from 'react'
import {
  AlarmClock,
  AlarmClockPlus,
  Bell,
  BellOff,
  Building2,
  CalendarClock,
  CheckCheck,
  CheckCircle2,
  ChevronLeft,
  Clock3,
  EyeOff,
  Image as Photo,
  MessageCircle,
  Pause,
  Play,
  Send,
  Settings2,
  Video,
} from 'lucide-react'
import {
  Avatar,
  Badge,
  Button,
  Chips,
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
  Select,
  Sheet,
  Textarea,
  TimeField,
} from '../components'
import { useApp } from '../hooks/useApp'
import { addDays, dateText, fa, patientName, today, uid } from '@arama/utils'
import { closed, demoTime, matches, sorted } from '@arama/services/calendar'
import { futureReminder, newest, stamp, validReminder, visibleItems } from '@arama/services/followups'
import type { Feedback } from '@arama/types'
import buttons from '@arama/theme/assets/exercises/buttons.svg'
import './followups.css'

const filters = [
  { value: 'all', label: 'همه' },
  { value: 'unread', label: 'بررسی‌نشده' },
  { value: 'inbox', label: 'پیام و بازخورد' },
  { value: 'feedback', label: 'بازخوردها' },
  { value: 'message', label: 'پیام‌ها' },
  { value: 'reminder', label: 'یادآوری‌ها' },
  { value: 'missed', label: 'تمرین‌های انجام‌نشده' },
  { value: 'renew', label: 'تمدید برنامه' },
  { value: 'read', label: 'بررسی‌شده' },
]
const names = {
  feedback: 'بازخورد تمرین',
  message: 'پیام',
  reminder: 'یادآوری',
  missed: 'پیگیری تمرین',
  renew: 'تمدید برنامه',
}
const tones = {
  feedback: 'teal',
  message: 'blue',
  renew: 'amber',
  missed: 'purple',
  reminder: 'blue',
} as const

export default function Followups() {
  const { route } = useApp()
  if (route.name === 'feedback') return <Detail />
  if (route.name === 'reminder') return <Reminder />
  if (route.name === 'notifications') return <Notifications />
  return <Inbox />
}
function Inbox() {
  const { go, route, db } = useApp()
  const [tab, chooseTab] = useState(route.tab || 'all')
  const [pending, setPending] = useState(route.mode === 'pending')
  const setTab = (v: string) => {
    setPending(false)
    chooseTab(v)
  }
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (route.tab)
      row.current
        ?.querySelector('[aria-pressed=true]')
        ?.scrollIntoView({ inline: 'center', block: 'nearest' })
  }, [route.tab])
  const p = db.patients.find((p) => p.id === route.patientId)
  const items = visibleItems(db, p?.id)
    .filter((f) => !pending || (!f.read && !futureReminder(f)))
    .filter(
      (f) =>
        tab === 'all' ||
        (tab === 'inbox' && ['message', 'feedback'].includes(f.kind)) ||
        tab === f.kind ||
        (tab === 'read' && f.read) ||
        (tab === 'unread' && !f.read),
    )
  const groups = [
    { title: 'نیاز به پیگیری', items: items.filter((f) => !f.read && !futureReminder(f)).sort(newest) },
    {
      title: 'برنامه‌ریزی‌شده',
      items: items
        .filter((f) => !f.read && futureReminder(f))
        .sort(newest)
        .reverse(),
    },
    { title: 'بررسی‌شده', items: items.filter((f) => f.read).sort(newest) },
  ]
  return (
    <>
      <Header
        title="پیگیری‌ها و پیام‌ها"
        action={
          <IconButton
            icon={AlarmClockPlus}
            label="ایجاد یادآوری"
            onClick={() => go('reminder', { patientId: p?.id })}
          />
        }
      />
      <main className="content stack fu">
        {p ? (
          <div className="row">
            <Avatar patient={p} />
            <b>{patientName(p, db.settings.hidden)}</b>
          </div>
        ) : (
          db.workspace !== 'all' && (
            <button className="link" onClick={() => go('clinics')}>
              {db.clinics.find((c) => c.id === db.workspace)?.name}
              <ChevronLeft size={16} />
            </button>
          )
        )}
        <div ref={row}>
          <Chips
            className="underlined"
            value={tab}
            options={filters.filter((f) => f.value !== 'inbox' || tab === 'inbox')}
            onChange={setTab}
          />
        </div>
        {pending && (
          <button className="link" onClick={() => setPending(false)}>
            نمایش همهٔ موارد این گروه
          </button>
        )}
        {groups.map(
          (group) =>
            group.items.length > 0 && (
              <section key={group.title}>
                <Section
                  title={group.title}
                  action={<Badge tone="gray">{fa(group.items.length)} مورد</Badge>}
                />
                <Panel className="fu-list">
                  {group.items.map((f) => (
                    <EventRow key={f.id} f={f} />
                  ))}
                </Panel>
              </section>
            ),
        )}
        {!items.length && (
          <Empty
            icon={CheckCircle2}
            title="موردی برای نمایش نیست"
            text={tab === 'unread' ? 'همهٔ موارد را بررسی کرده‌اید.' : undefined}
            action={
              tab !== 'all' ? (
                <Button variant="secondary" onClick={() => setTab('all')}>
                  همهٔ پیگیری‌ها
                </Button>
              ) : (
                <Button onClick={() => go('reminder', { patientId: p?.id })}>ایجاد یادآوری</Button>
              )
            }
          />
        )}
      </main>
    </>
  )
}
function EventRow({ f }: { f: Feedback }) {
  const { db, go } = useApp()
  const p = db.patients.find((p) => p.id === f.patientId)
  const hidden = db.settings.hidden
  return (
    <button className="fu-item" onClick={() => go('feedback', { id: f.id })}>
      {p ? (
        <Avatar patient={p} size={45} />
      ) : (
        <span className="tile tone-blue">
          <AlarmClock size={22} />
        </span>
      )}
      <span className="grow">
        <span className="between">
          <b>{p ? patientName(p, hidden) : 'یادآوری شخصی'}</b>
          <small className="muted">{stamp(f)}</small>
        </span>
        <span className="fu-topic" style={{ color: 'var(--' + tones[f.kind] + ')' }}>
          {f.media === 'video' ? <Video size={16} /> : f.media === 'photo' ? <Photo size={16} /> : null}
          {hidden ? names[f.kind] : f.title}
        </span>
        {!hidden && <span className="fu-preview">{f.body}</span>}
      </span>
      {f.read ? (
        <CheckCheck aria-label="بررسی‌شده" size={17} className="muted" />
      ) : (
        <ChevronLeft size={17} className="muted" />
      )}
    </button>
  )
}
function Notifications() {
  const { db, go } = useApp()
  const s = db.settings
  const news = visibleItems(db)
    .filter((f) => !futureReminder(f))
    .filter((f) => !f.read && (s.messages || !['feedback', 'message'].includes(f.kind)))
    .sort(newest)
  const next = sorted(
    db.appointments.filter(
      (a) =>
        a.date === today &&
        a.time > demoTime &&
        !closed(a) &&
        a.status !== 'انجام شده' &&
        matches(a, db.workspace) &&
        !!a.reminder,
    ),
  )[0]
  return (
    <>
      <Header
        title="اعلان‌ها"
        action={<IconButton label="تنظیمات" icon={Settings2} onClick={() => go('settings')} />}
      />
      <main className="content stack fu">
        {!s.notifications ? (
          <Empty
            icon={BellOff}
            title="اعلان‌ها خاموش‌اند"
            text="همهٔ موارد را در بخش پیگیری‌ها می‌بینید."
            action={
              <Button variant="secondary" onClick={() => go('settings')}>
                تنظیمات اعلان‌ها
              </Button>
            }
          />
        ) : (
          <>
            {next && s.reminders && (
              <Panel>
                <Row
                  title={'جلسهٔ ساعت ' + fa(next.time)}
                  subtitle={
                    patientName(
                      db.patients.find((p) => p.id === next.patientId),
                      s.hidden,
                    ) +
                    ' · یادآوری ' +
                    fa(next.reminder!) +
                    ' دقیقه قبل'
                  }
                  leading={
                    <span className="tile">
                      <CalendarClock size={21} />
                    </span>
                  }
                  onClick={() => go('appointment', { id: next.id })}
                />
              </Panel>
            )}
            {db.inviteStatus === 'pending' && (
              <Panel>
                <Row
                  leading={
                    <span className="tile tone-purple">
                      <Building2 size={21} />
                    </span>
                  }
                  title="دعوت به همکاری"
                  subtitle="کلینیک نوین"
                  onClick={() => go('invite')}
                />
              </Panel>
            )}
            {news.length ? (
              <section>
                <Section title="پیگیری‌های باز" />
                <Panel className="fu-list">
                  {news.map((f) => (
                    <EventRow key={f.id} f={f} />
                  ))}
                </Panel>
              </section>
            ) : (
              <Empty icon={Bell} title="پیگیری تازه‌ای ندارید" />
            )}
          </>
        )}
        <Button variant="secondary" icon={MessageCircle} onClick={() => go('followups')}>
          همهٔ پیگیری‌ها و پیام‌ها
        </Button>
        <Button variant="ghost" icon={AlarmClockPlus} onClick={() => go('reminder')}>
          ایجاد یادآوری
        </Button>
      </main>
    </>
  )
}
function Detail() {
  const { db, go, route, update, toast, confirm, back } = useApp()
  const [media, setMedia] = useState(false)
  const [draft, setDraft] = useState('')
  const [compose, setCompose] = useState(false)
  const f = db.feedback.find((x) => x.id === route.id)
  if (!f)
    return (
      <>
        <Header title="پیگیری" />
        <Empty title="این مورد دیگر در دسترس نیست" />
      </>
    )
  const hidden = db.settings.hidden
  const patient = db.patients.find((p) => p.id === f.patientId)
  const plan = db.plans.find((p) => p.patientId === f.patientId && p.status === 'active')
  const change = (next: Partial<Feedback>) =>
    update({ feedback: db.feedback.map((x) => (x.id === f.id ? { ...f, ...next } : x)) })
  const review = () => {
    change({ read: !f.read })
    toast(f.read ? 'به فهرست پیگیری برگشت' : 'به‌عنوان بررسی‌شده ثبت شد')
    back()
  }
  function reply() {
    if (!f || !draft.trim()) return
    change({ read: true, reply: [f.reply, draft.trim()].filter(Boolean).join('\n\n') })
    setDraft('')
    setCompose(false)
    toast('پاسخ در این دستگاه ذخیره شد')
  }
  const personal = f.kind === 'reminder'
  const chat = ['message', 'feedback', 'missed'].includes(f.kind)
  return (
    <>
      <Header
        title={names[f.kind]}
        action={
          <Badge tone={f.read ? 'gray' : tones[f.kind]}>
            {f.read ? 'بررسی‌شده' : futureReminder(f) ? 'زمان‌بندی‌شده' : 'نیاز به پیگیری'}
          </Badge>
        }
      />
      <main className="content stack fu">
        {patient && (
          <Row
            title={patientName(patient, hidden)}
            subtitle="مشاهدهٔ پرونده"
            leading={<Avatar patient={patient} size={52} />}
            onClick={() => go('patient', { id: patient.id })}
          />
        )}
        <Panel className="stack">
          <div className="between muted small">
            <span>{f.sender}</span>
            <span>{stamp(f)}</span>
          </div>
          {hidden ? (
            <div className="row muted">
              <EyeOff size={18} />
              محتوا در حالت خصوصی پنهان است.
            </div>
          ) : (
            <>
              <h2>{f.title}</h2>
              {f.body && <p className="fu-body">{f.body}</p>}
              {f.media && !['photo', 'video'].includes(f.media) ? (
                <Attachment id={f.media} />
              ) : (
                f.media && (
                  <button className="fu-attachment" onClick={() => setMedia(true)}>
                    {f.media === 'video' ? (
                      <>
                        <span className="tile tone-purple">
                          <Play size={19} />
                        </span>
                        <b>ویدئوی بازی با کارت‌ها</b>
                      </>
                    ) : (
                      <>
                        <img src={buttons} alt="" />
                        <b>تصویر تمرین دکمه‌ها</b>
                      </>
                    )}
                    <ChevronLeft size={18} />
                  </button>
                )
              )}
            </>
          )}
        </Panel>
        {!hidden && f.reply && (
          <div className="fu-sent">
            <b className="small">پاسخ شما · نمایشی</b>
            <p className="fu-body">{f.reply}</p>
          </div>
        )}
        {chat && !hidden && (
          <Button icon={Send} variant="secondary" onClick={() => setCompose(true)}>
            پاسخ به {f.sender}
          </Button>
        )}
        {f.kind === 'renew' && plan && (
          <Button
            variant="secondary"
            icon={CalendarClock}
            onClick={() => go('planForm', { id: plan.id, mode: 'renew' })}
          >
            تمدید برنامه
          </Button>
        )}
        {!personal && patient && (
          <Panel>
            <Row
              title="زمان‌بندی پیگیری"
              leading={<AlarmClockPlus size={20} />}
              onClick={() => go('reminder', { patientId: f.patientId })}
            />
            <Row
              title="مرور روند پیشرفت"
              leading={<Clock3 size={20} />}
              onClick={() => go('patient', { id: patient.id, tab: 'progress' })}
            />
          </Panel>
        )}
        {personal && !hidden && (
          <>
            <Button
              variant="secondary"
              icon={CalendarClock}
              onClick={() => go('reminder', { id: f.id })}
            >
              ویرایش یادآوری
            </Button>
            <button
              className="link"
              style={{ color: 'var(--red)' }}
              onClick={() =>
                confirm(
                  'حذف یادآوری',
                  'این یادآوری از فهرست شما حذف شود؟',
                  () => {
                    update({ feedback: db.feedback.filter((x) => x.id !== f.id) })
                    toast('یادآوری حذف شد')
                    back()
                  },
                  true,
                )
              }
            >
              حذف یادآوری
            </button>
          </>
        )}
      </main>
      <Footer>
        <Button icon={CheckCircle2} onClick={review} variant={f.read ? 'secondary' : 'primary'}>
          {f.read ? 'بازگرداندن به پیگیری' : 'بررسی شد'}
        </Button>
      </Footer>
      <Sheet
        title={f.media === 'video' ? 'ویدئوی نمونه' : 'تصویر نمونه'}
        open={media}
        onClose={() => setMedia(false)}
      >
        {f.media === 'video' ? (
          <CardClip />
        ) : (
          <img className="fu-photo" src={buttons} alt="دو دکمه و جای دکمه روی پیراهن" />
        )}
        <p className="muted small">این پیوست نمایشی است و از اطلاعات واقعی مراجعان استفاده نشده است.</p>
      </Sheet>
      <Sheet open={compose} onClose={() => setCompose(false)} title={'پاسخ به ' + f.sender}>
        <Field
          label="متن پاسخ"
          hint="نسخهٔ نمایشی · پیام روی دستگاه ثبت می‌شود و برای کسی فرستاده نمی‌شود."
        >
          <Textarea
            rows={4}
            maxLength={1000}
            value={draft}
            onChange={(e) => setDraft(fa(e.target.value))}
          />
        </Field>
        <Button icon={Send} disabled={!draft.trim()} onClick={reply}>
          ثبت پاسخ
        </Button>
      </Sheet>
    </>
  )
}
function Reminder() {
  const { db, go, route, update, back, toast } = useApp()
  const current = db.feedback.find((f) => f.id === route.id && f.kind === 'reminder')
  const [patientId, select] = useState(current?.patientId || route.patientId || '')
  const [title, name] = useState(current?.title || (route.patientId ? 'پیگیری تمرین‌های خانه' : ''))
  const [body, describe] = useState(current?.body || '')
  const [date, setDate] = useState(current?.date || addDays(today, 1))
  const [time, setTime] = useState(current?.time || '10:00')
  const [tried, validate] = useState(false)
  const invalid = !validReminder(date, time)
  function submit() {
    validate(true)
    if (!title.trim() || invalid) return
    const reminder: Feedback = {
      id: current?.id || uid(),
      sender: 'شما',
      kind: 'reminder',
      read: false,
      patientId,
      date,
      time,
      title: title.trim(),
      body: body.trim(),
    }
    update({
      feedback: current
        ? db.feedback.map((f) => (f.id === current.id ? reminder : f))
        : [reminder, ...db.feedback],
    })
    toast('یادآوری برای ' + dateText(date) + '، ساعت ' + fa(time) + ' ثبت شد')
    back()
  }
  return (
    <>
      <Header title={current ? 'ویرایش یادآوری' : 'ایجاد یادآوری'} />
      <main className="content stack fu">
        <Field
          label="عنوان یادآوری"
          error={tried && !title.trim() ? 'عنوان یادآوری را بنویسید.' : undefined}
        >
          <Input
            placeholder="مثلاً مرور گزارش هفتگی"
            maxLength={80}
            value={title}
            onChange={(e) => name(fa(e.target.value))}
          />
        </Field>
        <Field label="مراجع (اختیاری)">
          <Select value={patientId} onChange={(e) => select(e.target.value)}>
            <option value="">یادآوری شخصی</option>
            {db.patients
              .filter((p) => !p.archived || p.id === patientId)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {patientName(p, db.settings.hidden)}
                </option>
              ))}
          </Select>
        </Field>
        <div className="grid2">
          <DateField label="تاریخ" value={date} onChange={setDate} />
          <TimeField label="ساعت" value={time} onChange={setTime} />
        </div>
        {tried && invalid && (
          <p role="alert" style={{ color: 'var(--red)' }}>
            زمانی بعد از امروز ساعت {fa(demoTime)} انتخاب کنید.
          </p>
        )}
        <Field label="توضیحات (اختیاری)">
          <Textarea value={body} maxLength={500} onChange={(e) => describe(fa(e.target.value))} />
        </Field>
        <p className="small muted">
          این یادآوری فقط برای شما در بخش پیگیری‌ها ثبت می‌شود و برای مراجع فرستاده نمی‌شود.
        </p>
        {!current && (
          <button className="link" onClick={() => go('followups', { tab: 'reminder' })}>
            مشاهدهٔ یادآوری‌ها
          </button>
        )}
      </main>
      <Footer>
        <Button icon={AlarmClock} onClick={submit}>
          {current ? 'ذخیرهٔ تغییرات' : 'ثبت یادآوری'}
        </Button>
      </Footer>
    </>
  )
}
function CardClip() {
  const [tick, setTick] = useState(0)
  const [playing, play] = useState(false)
  useEffect(() => {
    if (!playing) return
    const id = window.setInterval(() => setTick((t) => Math.min(t + 1, 60)), 100)
    return () => clearInterval(id)
  }, [playing])
  useEffect(() => {
    if (tick === 60) play(false)
  }, [tick])
  return (
    <div className="fu-clip">
      <div
        className="fu-table"
        role="img"
        aria-label="دو کارت به ترتیب برمی‌گردند و شکل یکسان قلب روی هر دو نمایان می‌شود."
      >
        {[10, 33].map((start, i) => (
          <div
            key={start}
            className="fu-card"
            style={{
              transform:
                'rotateY(' +
                Math.min(180, Math.max(0, (tick - start) * 18)) +
                'deg) rotateZ(' +
                (i ? -9 : 9) +
                'deg)',
            }}
          >
            <div />
            <div>
              <svg viewBox="0 0 40 40" width="52">
                <path d="M20 34C-10 13 9-3 20 12C32-3 50 13 20 34Z" fill="#d37164" />
              </svg>
            </div>
          </div>
        ))}
      </div>
      <div className="row" dir="ltr">
        <IconButton
          icon={playing ? Pause : Play}
          label={playing ? 'مکث' : 'پخش'}
          onClick={() => {
            if (tick === 60) setTick(0)
            play(!playing)
          }}
        />
        <input
          className="grow"
          type="range"
          min="0"
          max="60"
          aria-label="زمان پخش"
          value={tick}
          onChange={(e) => setTick(+e.target.value)}
        />
        <small>{fa('۰:۰' + Math.floor(tick / 10))} / ۰:۰۶</small>
      </div>
    </div>
  )
}
