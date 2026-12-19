import { useEffect, useState } from 'react'
import { ChevronLeft, Clock3, Repeat2, Volume2, Square, Leaf, CalendarDays, Play } from 'lucide-react'
import { exerciseArt, type Activity } from './model'
import { dateText, fa } from '@arama/utils'
import type { Appointment } from '@arama/types'
import portraits from '@arama/theme/assets/portraits.png'
import words from './voice.json'
import demos from '@arama/animations/steps'
const sounds = import.meta.glob('./assets/voice/*.mp3', { eager: true, import: 'default' }) as Record<
  string,
  string
>
let audio: HTMLAudioElement | undefined
export function silence() {
  audio?.pause()
  window.speechSynthesis?.cancel()
  window.dispatchEvent(new Event('quiet'))
}
export function Speak({ name, custom, label }: { name: string; custom?: string; label?: string }) {
  const [playing, toggle] = useState(false),
    [error, fail] = useState(false)
  useEffect(() => {
    const stop = () => toggle(false)
    window.addEventListener('quiet', stop)
    return () => window.removeEventListener('quiet', stop)
  }, [])
  function play() {
    silence()
    fail(false)
    if (playing) return
    const done = () => toggle(false),
      bad = () => {
        done()
        fail(true)
        setTimeout(() => fail(false), 4000)
      }
    toggle(true)
    const url = sounds['@arama/theme/assets/voice/' + name + '.mp3']
    if (url && !custom) {
      audio = new Audio(url)
      audio.onended = done
      audio.play().catch(bad)
    } else if ('speechSynthesis' in window) {
      const speech = new SpeechSynthesisUtterance(custom || words[name as keyof typeof words])
      speech.lang = 'fa-IR'
      speech.rate = 0.88
      speech.onend = done
      speech.onerror = bad
      window.speechSynthesis.speak(speech)
    } else bad()
  }
  return (
    <>
      <button
        className={'round sound ' + (playing ? 'playing' : '')}
        aria-label={playing ? 'توقف پخش' : label || 'شنیدن راهنما'}
        onClick={play}
      >
        {playing ? <Square size={17} fill="currentColor" /> : <Volume2 size={22} />}
      </button>
      {error && (
        <div className="toast" role="status">
          پخش صدای فارسی روی این دستگاه ممکن نیست.
        </div>
      )}
    </>
  )
}
export function Avatar({ n = 0 }: { n?: number }) {
  return (
    <span
      className="avatar"
      style={{
        backgroundImage: 'url(' + portraits + ')',
        backgroundPosition: (n % 3) * 50 + '% ' + Math.floor(n / 3) * 50 + '%',
      }}
    />
  )
}
export function Art({ item }: { item: Activity }) {
  const url = exerciseArt(item.exercise.id)
  if (url && Object.hasOwn(demos, item.exercise.id)) {
    return (
      <span className="art art-demo">
        <img src={url} alt={item.exercise.title + '، دارای انیمیشن'} />
        <span>
          <Play fill="currentColor" size={13} />
        </span>
      </span>
    )
  }
  return url ? (
    <img src={url} className="art" alt={'تصویر ' + item.exercise.title} />
  ) : (
    <span className="art tile">
      <Leaf />
    </span>
  )
}
export const outcomeNames = ['مستقل', 'با کمک', 'بخشی از تمرین', 'نتوانستم', 'انجام نشد', 'بدون گزارش']
export const outcomeText = (i: number, care: boolean) =>
  words[((care ? 'c' : 'o') + i) as keyof typeof words].replace(/\.$/, '')
export function Meta({ item: a }: { item: Activity }) {
  return (
    <div className="meta">
      <Clock3 />
      {fa(a.item.duration)} دقیقه <span />
      <Repeat2 />
      {fa(a.item.reps)} نوبت
    </div>
  )
}
export function Task({ item: a, open }: { item: Activity; open: () => void }) {
  return (
    <button className="card row task" onClick={open}>
      <Art item={a} />
      <div className="grow">
        <b>{a.exercise.title}</b>
        {a.outcome === 5 ? (
          <Meta item={a} />
        ) : (
          <small className="green">{outcomeNames[a.outcome]} · ویرایش نتیجه</small>
        )}
      </div>
      <ChevronLeft />
    </button>
  )
}
export function Visit({ a, open }: { a: Appointment; open: () => void }) {
  return (
    <button className="card row task" onClick={open}>
      <span className="tile violet">
        <CalendarDays />
      </span>
      <div className="grow">
        <b>
          {dateText(a.date, true).slice(0, -5)}، ساعت {fa(a.time)}
        </b>
        <small>
          {a.clinicId === 'private' ? 'جلسهٔ خصوصی' : a.location} · {a.visit || 'حضوری'}
          {['لغو شده', 'عدم حضور'].includes(a.status) && ' · ' + a.status}
        </small>
      </div>
      <ChevronLeft />
    </button>
  )
}
