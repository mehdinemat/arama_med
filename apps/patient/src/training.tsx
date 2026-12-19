import { useState, useEffect, useRef } from 'react'
import {
  Check,
  ChevronRight,
  Play,
  Pause,
  CalendarClock,
  Repeat2,
  CheckCircle2,
  HandHeart,
  CircleDashed,
  Hand,
  SkipForward,
  MessageCircle,
  PencilLine,
  Sprout,
  Plus,
  Minus,
} from 'lucide-react'
import { Art, Meta, Speak, outcomeText, silence } from './ui'
import { Attachment } from '@arama/ui/Attachment'
import { type Activity } from './model'
import { dateText, fa, pad, today } from '@arama/utils'
import voice from './voice.json'
import { hasDemo, Player } from '@arama/animations'

type Props = {
  entry: Activity
  care: boolean
  child: boolean
  garden: boolean
  close: () => void
  home: () => void
  message: () => void
  save: (result: number, note: string) => boolean
}
const options = [CheckCircle2, HandHeart, CircleDashed, Hand, SkipForward]
const titles = {
  detail: 'راهنمای تمرین',
  active: 'انجام تمرین',
  feedback: 'نتیجهٔ تمرین',
  done: 'ثبت نتیجه',
}
export function Training({ entry: a, care, child, garden, close, home, message, save }: Props) {
  const { exercise: e, item } = a
  const [page, set] = useState<keyof typeof titles>('detail')
  const [answer, choose] = useState(a.outcome),
    [note, write] = useState(''),
    [pain, toggle] = useState(false)
  const total = item.duration * 60
  const draftKey = 'arama-session:' + a.plan.patientId + ':' + a.id
  const [draft] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(draftKey) || '{}')
    } catch {
      return {}
    }
  })
  const [seconds, time] = useState<number>(Math.min(draft.seconds ?? total, total)),
    [paused, freeze] = useState(true),
    [reps, count] = useState<number>(Math.min(draft.reps ?? 0, item.reps))
  useEffect(() => {
    if (a.date !== today) return
    try {
      if (page === 'done') localStorage.removeItem(draftKey)
      else if (page === 'active') localStorage.setItem(draftKey, JSON.stringify({ seconds, reps }))
    } catch {}
  }, [page, reps, seconds, a.date, draftKey])
  const end = useRef(0)
  const personal = item.instructions.trim()
  const instructions = (!e.personal && voice[e.id as keyof typeof voice]) || e.instructions
  const custom = e.personal ? instructions : ''
  const media = item.media || e.media
  const future = a.date > today
  function move(p: typeof page) {
    silence()
    freeze(true)
    set(p)
    document.querySelector('main')?.scrollTo(0, 0)
  }
  function resume() {
    const left = seconds || total
    end.current = Date.now() + left * 1000
    time(left)
    freeze(false)
  }
  useEffect(() => {
    if (paused) return
    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((end.current - Date.now()) / 1000))
      time(remaining)
      if (!remaining) freeze(true)
    }, 250)
    return () => clearInterval(timer)
  }, [paused])
  function back() {
    silence()
    if (page === 'done') home()
    else if (page === 'detail') close()
    else move('detail')
  }
  return (
    <>
      <header>
        <button className="round" onClick={back} aria-label="بازگشت">
          <ChevronRight />
        </button>
        <h2>{titles[page]}</h2>
        <Speak name={page === 'active' && paused ? 'paused' : page} />
      </header>
      {page === 'detail' && (
        <>
          <div className="card stack detail">
            {hasDemo(e.id) ? (
              <>
                <div className="motion-heading">
                  <h1>{e.title}</h1>
                  <Meta item={a} />
                </div>
                <Player id={e.id} onBeforePlay={silence} />
                <small>
                  {a.plan.title} · {dateText(a.date)}
                </small>
              </>
            ) : (
              <>
                <Art item={a} />
                <div>
                  <small>
                    {a.plan.title} · {dateText(a.date)}
                  </small>
                  <h1>{e.title}</h1>
                  <Meta item={a} />
                </div>
              </>
            )}
            {media && <Attachment id={media} />}
            {personal && (
              <div className="reply stack">
                <div className="between">
                  <h3>راهنمای اختصاصی درمانگر</h3>
                  <Speak name="custom" custom={personal} label="شنیدن راهنمای اختصاصی" />
                </div>
                {personal}
              </div>
            )}
            {item.reps > 1 && (
              <div className="notice">
                {fa(item.reps)} نوبت در روز، هر نوبت {fa(item.duration)} دقیقه.{' '}
                {reps > 0 && fa(reps) + ' نوبت را شمرده‌ای.'}
              </div>
            )}
            {hasDemo(e.id) ? (
              <div className="between">
                <details className="grow">
                  <summary>روش انجام تمرین</summary>
                  <p>{instructions}</p>
                </details>
                <Speak name={e.id} label="شنیدن روش تمرین" />
              </div>
            ) : (
              <>
                <div className="between">
                  <h3>روش انجام</h3>
                  <Speak
                    name={e.id}
                    custom={custom || (!voice[e.id as keyof typeof voice] ? instructions : '')}
                    label="شنیدن روش تمرین"
                  />
                </div>
                {instructions
                  .split(/[.\n]/)
                  .map((s) => s.trim())
                  .filter(Boolean)
                  .map((s, i) => (
                    <div className="row step" key={i}>
                      <i>{fa(i + 1)}</i>
                      {s}
                    </div>
                  ))}
              </>
            )}
          </div>
          {future ? (
            <div className="card row">
              <CalendarClock />
              از {dateText(a.date)} می‌توانی نتیجه را ثبت کنی.
            </div>
          ) : (
            <>
              {a.date === today && (
                <button
                  className="primary"
                  onClick={() => {
                    move('active')
                    resume()
                  }}
                >
                  <Play fill="currentColor" />
                  {seconds < total && seconds ? 'ادامهٔ تمرین' : 'شروع تمرین'}
                </button>
              )}
              <button className="secondary" onClick={() => move('feedback')}>
                <PencilLine />
                {a.outcome !== 5 ? 'ویرایش نتیجه' : 'ثبت نتیجه بدون زمان‌سنج'}
              </button>
            </>
          )}
          {!child && (
            <button className="link" onClick={message}>
              <MessageCircle />
              سؤال از درمانگر
            </button>
          )}
        </>
      )}
      {page === 'active' && (
        <>
          <div className="card stack center">
            <h1>{e.title}</h1>
            <div
              className="timer"
              style={{
                background: 'conic-gradient(var(--teal) ' + (100 * seconds) / total + '%, #e3eee9 0)',
              }}
            >
              <div>
                <span dir="ltr">{fa(pad(Math.floor(seconds / 60)) + ':' + pad(seconds % 60))}</span>
                <small aria-live="polite">
                  {!seconds ? 'زمان تمام شد' : paused ? 'در حال مکث' : 'زمان باقی‌مانده'}
                </small>
              </div>
            </div>
            <div className="row">
              <Speak name={e.id} custom={custom} label="شنیدن روش تمرین" />
              <span>{instructions}</span>
            </div>
            {personal && (
              <div className="row reply">
                <Speak name="custom" custom={personal} label="شنیدن راهنمای اختصاصی" />
                {personal}
              </div>
            )}
            {hasDemo(e.id) && (
              <button className="link" onClick={() => move('detail')}>
                <Play size={18} />
                مکث و دیدن انیمیشن
              </button>
            )}
            <div className="between counter">
              <button
                className="round"
                disabled={!reps}
                aria-label="یک بار کمتر"
                onClick={() => count(reps - 1)}
              >
                <Minus />
              </button>
              <b>
                <Repeat2 size={19} /> {fa(reps)} از {fa(item.reps)} نوبت
              </b>
              <button
                className="round"
                disabled={reps >= item.reps}
                aria-label="یک بار بیشتر"
                onClick={() => count(reps + 1)}
              >
                <Plus />
              </button>
            </div>
          </div>
          <button
            className="secondary"
            onClick={() => {
              silence()
              if (paused) resume()
              else freeze(true)
            }}
          >
            {paused ? (
              <>
                <Play />
                {seconds ? 'ادامه' : 'تکرار زمان‌سنج'}
              </>
            ) : (
              <>
                <Pause />
                مکث
              </>
            )}
          </button>
          {item.reps > 1 && reps + 1 < item.reps && (
            <button
              className="secondary"
              onClick={() => {
                count(reps + 1)
                time(total)
                move('detail')
              }}
            >
              ثبت یک نوبت و استراحت
            </button>
          )}
          <button className="primary" onClick={() => move('feedback')}>
            <Check />
            پایان و ثبت نتیجه
          </button>
        </>
      )}
      {page === 'feedback' && (
        <>
          <div className="center">
            <small>
              {e.title} · {dateText(a.date)}
            </small>
            <h1>تمرین چطور پیش رفت؟</h1>
          </div>
          <div className="stack answers">
            {options.map((Icon, i) => (
              <div className={'card row answer ' + (answer === i ? 'chosen' : '')} key={i}>
                <button aria-pressed={answer === i} className="row grow" onClick={() => choose(i)}>
                  <span className={'tile tone' + i}>
                    <Icon />
                  </span>
                  {outcomeText(i, care)}
                </button>
                <Speak name={(care ? 'c' : 'o') + i} label={'شنیدن گزینهٔ ' + fa(i + 1)} />
              </div>
            ))}
          </div>
          {!child && (
            <>
              <label className="row check">
                <input type="checkbox" checked={pain} onChange={() => toggle(!pain)} />
                هنگام تمرین درد یا ناراحتی وجود داشت
              </label>
              {pain && (
                <p className="notice">
                  تمرین را متوقف کن و با درمانگرت تماس بگیر. پیام‌های این نسخه فقط روی همین دستگاه ذخیره
                  می‌شوند.
                </p>
              )}
              <textarea
                aria-label="یادداشت برای درمانگر"
                placeholder="توضیح برای درمانگر (اختیاری)"
                value={note}
                onChange={(ev) => write(ev.target.value)}
              />
            </>
          )}
          <button
            className="primary"
            disabled={answer === 5}
            onClick={() => {
              if (
                save(
                  answer,
                  [pain ? 'درد یا ناراحتی هنگام تمرین.' : '', note].filter(Boolean).join(' '),
                )
              )
                move('done')
            }}
          >
            <Check />
            ثبت نتیجه
          </button>
        </>
      )}
      {page === 'done' && (
        <>
          <div className="card stack center success">
            <span className="tile">
              <CheckCircle2 size={48} />
            </span>
            <h1>نتیجه ثبت شد</h1>
            <p>
              {e.title} · {outcomeText(answer, care)}
            </p>
            <p>
              {answer < 3
                ? 'ممنون که امروز برای تمرین وقت گذاشتی.'
                : 'ممنون که گفتی. می‌توانی امروز استراحت کنی.'}
            </p>
            {garden && (
              <p className="green">
                <Sprout /> {answer < 3 ? 'تلاشت در باغ آراما ثبت شد.' : 'گیاهت همچنان سالم می‌ماند.'}
              </p>
            )}
          </div>
          <button className="primary" onClick={home}>
            بازگشت به امروز
          </button>
          <button
            className="link"
            onClick={() => {
              write('')
              toggle(false)
              move('feedback')
            }}
          >
            اصلاح نتیجه
          </button>
        </>
      )}
    </>
  )
}
