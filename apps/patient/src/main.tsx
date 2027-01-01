import { WebGate } from '../../../packages/iam-session/web.generated.js'
import { useEffect, useLayoutEffect, useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/vazirmatn'
import '@arama/theme'
import './style.css'
import { GlassNav } from '@arama/ui/GlassNav'
import {
  patientTabs,
  patientTab,
  usePatientUnread,
  type PatientTab,
} from '../../../packages/ui/patientNav'
import {
  ChevronRight,
  ChevronLeft,
  Play,
  Leaf,
  Sprout,
  Check,
  ArrowLeft,
  LockKeyhole,
  UsersRound,
  ChartNoAxesColumn,
  CalendarPlus,
  WifiOff,
  CheckCircle2,
  Clock3,
} from 'lucide-react'
import { dateText, today, fa, en, addDays } from '@arama/utils'
import { load, save } from '@arama/services/store'
import type { Appointment } from '@arama/types'
import {
  activities,
  preferences,
  storePreferences,
  validPatients,
  upcoming,
  gardenFor,
  writeReport,
  addRequest,
  type Preferences,
  type Activity,
} from './model'
import { Art, Avatar, Speak, Task, Visit, Meta, silence } from './ui'
import { Showcase } from './Showcase'
import { hasDemo } from '@arama/animations'
import { Training } from './training'
import { GardenView } from './garden'
import { Messages } from './messages'
import { Schedule, Session, Progress, calendarFile } from './schedule'

const titles = {
  today: 'امروز',
  plan: 'برنامه',
  visits: 'جلسه‌ها',
  messages: 'پیام‌ها',
  profile: 'حساب من',
  garden: 'باغ آراما',
  progress: 'روند تمرین‌ها',
  session: 'جزئیات جلسه',
  people: 'انتخاب پرونده',
  lock: 'خروج از حالت کودک',
  training: 'تمرین',
}
type Page = keyof typeof titles
function linkedTab() {
  if (!location.hash) return 'today'
  return patientTabs.find((item) => location.hash === '#tab/' + item.id)?.id
}
function initial() {
  const db = load()
  try {
    if (!localStorage.getItem('arama-v1')) save(db)
  } catch {}
  return db
}
function App() {
  const [db, commit] = useState(initial),
    [prefs, set] = useState(preferences)
  const [page, show] = useState<Page>(() =>
      prefs.mode === 'child' ? 'today' : (linkedTab() ?? 'today'),
    ),
    [previous, origin] = useState<Page>('today')
  const [entry, task] = useState<Activity>(),
    [date, select] = useState(today),
    [session, pick] = useState('')
  const [info, tell] = useState(''),
    timer = useRef(0)
  const [topic, subject] = useState(''),
    [online, connect] = useState(navigator.onLine),
    [answer, write] = useState('')
  const [challenge, quiz] = useState([8, 5])
  const main = useRef<HTMLElement>(null)
  const people = validPatients(db),
    person = people.find((p) => p.id === prefs.patientId) || people[0]
  const child = prefs.mode === 'child',
    simple = prefs.mode === 'simple',
    care = prefs.caregiver && !child
  const unread = usePatientUnread(db, person?.id, !child && page === 'messages')
  useEffect(() => {
    function restoreTab() {
      const tab = linkedTab()
      if (child || !tab) return
      silence()
      tell('')
      subject('')
      if (tab === 'plan') select(today)
      show(tab)
    }
    window.addEventListener('hashchange', restoreTab)
    return () => window.removeEventListener('hashchange', restoreTab)
  }, [child])
  const sender = care ? 'همراه مراجع' : 'مراجع'
  useEffect(() => {
    function refresh(event: StorageEvent) {
      if (event.key === 'arama-v1') commit(load())
      if (event.key === 'arama-patient-v2') {
        set(preferences())
        show('today')
        silence()
      }
    }
    function network() {
      connect(navigator.onLine)
    }
    window.addEventListener('storage', refresh)
    window.addEventListener('online', network)
    window.addEventListener('offline', network)
    return () => {
      window.removeEventListener('storage', refresh)
      window.removeEventListener('online', network)
      window.removeEventListener('offline', network)
    }
  }, [])
  useEffect(() => {
    if (page !== 'today') return
    function checkDate() {
      const now = new Date()
      if (now.toDateString() !== new Date(today + 'T12:00:00').toDateString()) location.reload()
    }
    checkDate()
    const timer = window.setInterval(checkDate, 60000)
    document.addEventListener('visibilitychange', checkDate)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', checkDate)
    }
  }, [page])
  useLayoutEffect(() => {
    main.current?.scrollTo(0, 0)
    main.current?.focus({ preventScroll: true })
  }, [page])
  if (!person) return <main className="card">هنوز پروندهٔ فعالی وجود ندارد.</main>
  const pid = person.id,
    name = person.name.split(' ')[0],
    garden = gardenFor(prefs, pid)
  const todayItems = activities(db, pid, today),
    pending = todayItems.filter((a) => a.outcome === 5),
    next = pending[0],
    count = todayItems.length - pending.length
  const visits = upcoming(db, person),
    chosen = db.appointments.find((a) => a.id === session && a.patientId === pid)
  const [first] = visits
  function toast(s: string) {
    clearTimeout(timer.current)
    tell(s)
    timer.current = window.setTimeout(() => tell(''), 3400)
  }
  function update(patch: Partial<Preferences>) {
    const value = { ...prefs, ...patch }
    set(value)
    if (!storePreferences(value)) toast('تنظیمات روی این دستگاه ذخیره نشد.')
  }
  function plant(patch: Partial<typeof garden>) {
    update({ gardens: { ...prefs.gardens, [pid]: { ...garden, ...patch } } })
  }
  function go(p: Page) {
    if (!child && patientTabs.some((item) => item.id === p) && linkedTab() !== p) {
      window.history.pushState(null, '', '#tab/' + p)
    }
    silence()
    tell('')
    origin(page)
    show(p)
    if (p !== 'messages') subject('')
    main.current?.scrollTo(0, 0)
  }
  function home() {
    go('today')
  }
  function open(a: Activity) {
    task(a)
    go('training')
  }
  function visit(a: Appointment) {
    pick(a.id)
    go('session')
  }
  function back() {
    go(
      page === 'people'
        ? 'profile'
        : page === 'progress'
          ? 'plan'
          : page === 'session' || page === 'garden'
            ? previous
            : 'today',
    )
  }
  function report(result: number, note: string) {
    if (!entry) return false
    const next = writeReport(entry, result, pid, sender, note)
    if (!next) {
      toast('ذخیره نشد. برنامه یا فضای دستگاه را بررسی کن.')
      return false
    }
    commit(next)
    if (result < 3 && !garden.credited.includes(entry.id))
      plant({ credited: [...garden.credited, entry.id] })
    return true
  }
  const nav = page !== 'training' && !child
  const speak =
    page === 'today'
      ? !todayItems.length
        ? 'noActivity'
        : !next
          ? prefs.garden
            ? 'rest'
            : 'done'
          : child
            ? 'child'
            : 'today'
      : page === 'session'
        ? 'visits'
        : page === 'people'
          ? 'profile'
          : page
  const history = db.appointments
    .filter((a) => a.patientId === pid && !visits.includes(a))
    .sort((a, b) => b.date.localeCompare(a.date))
  return (
    <div
      className={'app ' + prefs.mode + (prefs.large ? ' large' : '') + (!prefs.motion ? ' calm' : '')}
    >
      <main ref={main} tabIndex={-1}>
        {!online && (
          <small className="row">
            <WifiOff size={16} />
            آفلاین · داده‌ها روی این دستگاه می‌مانند.
          </small>
        )}
        {page === 'today' ? (
          <>
            <header className="greet">
              {!child && (
                <button aria-label="انتخاب پرونده" onClick={() => go('people')}>
                  <Avatar n={person.avatar} />
                </button>
              )}
              <div className="grow">
                <h1>{care ? 'برنامهٔ ' + name : 'سلام ' + name + ' جان'}</h1>
                <small>
                  {care ? 'همراه · ' : ''}
                  {dateText(today, true)}
                </small>
              </div>
              <Speak name={speak} />
              {child ? (
                <button
                  aria-label="خروج از حالت کودک"
                  className="round"
                  onClick={() => {
                    quiz([Math.floor(Math.random() * 7) + 5, Math.floor(Math.random() * 6) + 5])
                    write('')
                    go('lock')
                  }}
                >
                  <LockKeyhole size={20} />
                </button>
              ) : (
                <button className="round" aria-label="روند تمرین‌ها" onClick={() => go('progress')}>
                  <ChartNoAxesColumn size={21} />
                </button>
              )}
            </header>
            {prefs.garden ? (
              <button className="hero" onClick={() => go('garden')}>
                <span className="gardenTitle">
                  <Sprout size={20} /> باغ آراما
                </span>
                <strong>
                  {!todayItems.length
                    ? 'امروز وقت استراحته'
                    : !pending.length
                      ? 'همه را ثبت کردی!'
                      : count
                        ? 'چه خوب پیش می‌ری!'
                        : 'با هم شروع کنیم'}
                </strong>
                <span>
                  {todayItems.length
                    ? fa(count) + ' از ' + fa(todayItems.length) + ' تمرین ثبت شده'
                    : 'گیاهت منتظرته'}
                </span>
                <span className="meter">
                  {todayItems.map((a) => (
                    <i key={a.id} className={a.outcome !== 5 ? 'fill' : ''} />
                  ))}
                </span>
                <span className="gardenLink">
                  دیدن باغ من <ChevronLeft size={16} />
                </span>
              </button>
            ) : (
              <div className="card between">
                <b>تمرین‌های امروز</b>
                {fa(count)} از {fa(todayItems.length)} ثبت شده
              </div>
            )}
            {next ? (
              <>
                <div className="between section">
                  <h2>{child ? 'بازی بعدی' : 'تمرین بعدی'}</h2>
                  {!child && (
                    <button
                      className="link"
                      onClick={() => {
                        select(today)
                        go('plan')
                      }}
                    >
                      کل برنامه <ChevronLeft size={17} />
                    </button>
                  )}
                </div>
                <article className="card stack featured">
                  <button className="row" onClick={() => open(next)}>
                    <Art item={next} />
                    <div className="grow">
                      <small>{next.plan.title}</small>
                      <h2>{next.exercise.title}</h2>
                      <Meta item={next} />
                    </div>
                  </button>
                  <button className="primary" onClick={() => open(next)}>
                    <Play size={21} fill="currentColor" />
                    {child ? 'بزن بریم' : 'شروع تمرین'}
                  </button>
                </article>
              </>
            ) : (
              <section className="card center stack success">
                <span className="tile">{todayItems.length ? <CheckCircle2 /> : <Leaf />}</span>
                <h2>{todayItems.length ? 'برنامهٔ امروز ثبت شد' : 'امروز تمرینی نداری'}</h2>
                {!child && (
                  <button
                    className="link"
                    onClick={() => {
                      select(addDays(today, 1))
                      go('plan')
                    }}
                  >
                    دیدن برنامهٔ فردا <ArrowLeft size={18} />
                  </button>
                )}
              </section>
            )}
            {!child && (!simple || !next) && todayItems.length > Number(!!next) && (
              <>
                <div className="between section">
                  <h2>{pending.length > 1 ? 'دیگر تمرین‌ها' : 'نتیجه‌های امروز'}</h2>
                  {pending.length > 1 && (
                    <small className="row">
                      <Clock3 size={15} />
                      {fa(pending.slice(1).reduce((v, a) => v + a.item.duration * a.item.reps, 0))}{' '}
                      دقیقه
                    </small>
                  )}
                </div>
                {[...pending.slice(1), ...todayItems.filter((a) => a.outcome !== 5)].map((a) => (
                  <Task key={a.id} item={a} open={() => open(a)} />
                ))}
              </>
            )}
            {first && !child && (
              <>
                <h2 className="section">جلسهٔ بعدی</h2>
                <Visit a={first} open={() => visit(first)} />
              </>
            )}
          </>
        ) : (
          page !== 'training' && (
            <header>
              <button aria-label="بازگشت" className="round" onClick={back}>
                <ChevronRight />
              </button>
              <h2>{titles[page]}</h2>
              {page === 'lock' ? <LockKeyhole /> : <Speak name={speak} />}
            </header>
          )
        )}
        {page === 'training' && entry && entry.plan.patientId === pid && (
          <Training
            entry={entry}
            care={care}
            child={child}
            garden={prefs.garden}
            home={home}
            close={() => go(previous)}
            message={() => {
              subject('سؤال دربارهٔ ' + entry.exercise.title)
              go('messages')
            }}
            save={report}
          />
        )}
        {page === 'garden' && <GardenView g={garden} update={plant} />}
        {page === 'plan' && (
          <Schedule
            db={db}
            pid={pid}
            date={date}
            select={select}
            open={open}
            visit={visit}
            progress={() => go('progress')}
          />
        )}
        {page === 'progress' && (
          <Progress
            db={db}
            pid={pid}
            go={(d) => {
              select(d)
              go('plan')
            }}
          />
        )}
        {page === 'visits' && (
          <>
            <h3>جلسه‌های پیش رو</h3>
            {!first && <p className="card">نوبت جدیدی ثبت نشده است.</p>}
            {visits.map((a) => (
              <Visit key={a.id} a={a} open={() => visit(a)} />
            ))}
            {!!history.length && (
              <details>
                <summary>سوابق و جلسه‌های لغوشده</summary>
                <div className="stack">
                  {history.map((a) => (
                    <Visit key={a.id} a={a} open={() => visit(a)} />
                  ))}
                </div>
              </details>
            )}
          </>
        )}
        {page === 'session' &&
          (chosen ? (
            <Session
              a={chosen}
              canEdit={visits.includes(chosen)}
              db={db}
              request={(s) => {
                const latest = addRequest(chosen, s, sender)
                if (latest) {
                  commit(latest)
                  toast('درخواست در پیام‌های درمانگر ثبت شد.')
                } else toast('ذخیره نشد. دوباره تلاش کن.')
              }}
            />
          ) : (
            <p>جلسه دیگر در دسترس نیست.</p>
          ))}
        {page === 'messages' && (
          <Messages
            db={db}
            person={person}
            title={topic}
            sender={sender}
            commit={commit}
            toast={toast}
          />
        )}
        {page === 'people' && (
          <>
            <p>برای امتحان نسخهٔ نمایشی، یکی از پرونده‌های نمونه را انتخاب کن.</p>
            {people.map((p) => (
              <button
                className="card row task"
                key={p.id}
                onClick={() => {
                  update({ patientId: p.id, caregiver: !!p.caregiver })
                  select(today)
                  home()
                }}
              >
                <Avatar n={p.avatar} />
                <div className="grow">
                  <b>{p.name}</b>
                  <small>
                    {fa(p.age)} {p.unit} · {fa(activities(db, p.id, today).length)} تمرین امروز
                  </small>
                </div>
                {p.id === pid && <Check />}
              </button>
            ))}
          </>
        )}
        {page === 'profile' && (
          <>
            <button className="card row task" onClick={() => go('people')}>
              <Avatar n={person.avatar} />
              <div className="grow">
                <b>{person.name}</b>
                <small>تغییر پروندهٔ نمونه</small>
              </div>
              <UsersRound />
            </button>
            <div className="card stack">
              <h3>چه کسی نتیجه را ثبت می‌کند؟</h3>
              <div className="segments">
                <button aria-pressed={!care} onClick={() => update({ caregiver: false })}>
                  خودم
                </button>
                <button aria-pressed={care} onClick={() => update({ caregiver: true })}>
                  همراه بیمار
                </button>
              </div>
              <h3>نمایش برنامه</h3>
              <div className="segments">
                {(['standard', 'simple', 'child'] as const).map((m, i) => (
                  <button
                    key={m}
                    aria-pressed={prefs.mode === m}
                    onClick={() => {
                      update({ mode: m })
                      if (m !== 'standard') home()
                    }}
                  >
                    {['معمولی', 'ساده', 'کودک'][i]}
                  </button>
                ))}
              </div>
              <small>
                حالت ساده هر بار یک تمرین نشان می‌دهد. در حالت کودک، پیام‌ها و حساب پنهان‌اند. برای
                خروج، قفل را بزن.
              </small>
              {(
                [
                  ['large', 'نوشته‌های درشت'],
                  ['motion', 'حرکت‌های ملایم'],
                  ['garden', 'نمایش باغ آراما'],
                ] as const
              ).map(([k, label]) => (
                <label key={k} className="between toggle">
                  {label}
                  <input
                    type="checkbox"
                    role="switch"
                    checked={!!prefs[k]}
                    onChange={() => update({ [k]: !prefs[k] })}
                  />
                </label>
              ))}
            </div>
            <div className="card stack">
              <label className="between">
                یادآور روزانه
                <input
                  type="time"
                  value={prefs.reminder || '17:00'}
                  onChange={(e) => update({ reminder: e.target.value })}
                />
              </label>
              <button
                className="secondary"
                onClick={() => calendarFile(today, prefs.reminder || '17:00', 10, true)}
              >
                <CalendarPlus />
                دریافت برای تقویم گوشی
              </button>
              <small>
                فایل را در تقویم باز و ذخیره کن. تغییر یا حذف یادآور هم از تقویم انجام می‌شود.
              </small>
            </div>
            <p className="notice">
              نسخهٔ آزمایشی آراما با اطلاعات نمونه. اطلاعات در همین مرورگر ثبت می‌شوند. از ورود اطلاعات
              واقعی پزشکی خودداری کن.
            </p>
          </>
        )}
        {page === 'lock' && (
          <form
            className="card stack center"
            onSubmit={(e) => {
              e.preventDefault()
              if (Number(en(answer)) === challenge[0] + challenge[1]) {
                update({ mode: 'standard' })
                go('profile')
              } else toast('پاسخ درست نیست. دوباره امتحان کن.')
            }}
          >
            <h2>ویژهٔ بزرگ‌ترها</h2>
            <p>برای خروج حاصل جمع را بنویس.</p>
            <h1 dir="ltr">
              {fa(challenge[0])} + {fa(challenge[1])} = ؟
            </h1>
            <input
              aria-label="پاسخ"
              value={answer}
              inputMode="numeric"
              onChange={(e) => write(e.target.value)}
            />
            <button className="primary">خروج از حالت کودک</button>
          </form>
        )}
      </main>
      {info && (
        <div className="toast" role="status">
          {info}
        </div>
      )}
      {nav && (
        <GlassNav<PatientTab>
          items={patientTabs.map((item) => ({ ...item, unread: item.id === 'messages' && unread }))}
          active={patientTab(page)}
          onSelect={(p) => {
            if (p === 'plan') select(today)
            if (p === 'messages') subject('')
            go(p)
          }}
        />
      )}
    </div>
  )
}
function Root() {
  const [hash, route] = useState(location.hash)
  useEffect(() => {
    const change = () => {
      silence()
      route(location.hash)
    }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  const id = hash.replace(/^#motion\//, '')
  return hasDemo(id) ? <Showcase id={id} /> : <App />
}
createRoot(document.getElementById('root')!).render(<WebGate role="patient"><Root /></WebGate>)
