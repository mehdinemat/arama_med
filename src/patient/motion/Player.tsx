import { useRef, useEffect, useState } from 'react'
import {
  ChevronRight,
  ChevronLeft,
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Repeat,
  Shirt,
  Utensils,
  ArrowRight,
} from 'lucide-react'
import { fa } from '../../utils'
import { silence } from '../ui'
import Buttons from './Buttons'
import Table from './Table'
import words from './steps.json'
import timing from './timing.json'
import buttons from './buttons.mp3'
import table from './table.mp3'
import './player.css'
const clips = { table, buttons }
export type Demo = keyof typeof clips
export const hasDemo = (id: string): id is Demo => id === 'buttons' || id === 'table'
const labels = { buttons: 'بستن دکمه‌ها', table: 'چیدن میز' }
const poses = { buttons: [0.7, 1.88, 2.7, 3.76, 4.98], table: [0.43, 1.68, 2.7, 3.9] }
export function position(id: Demo, time: number) {
  const lengths = timing[id]
  let start = 0,
    step = 0
  while (step < lengths.length - 1 && start + lengths[step] <= time) {
    start += lengths[step]
    step++
  }
  const fraction = Math.min(1, Math.max(0, (time - start) / lengths[step]))
  return { step, fraction, t: step + fraction }
}
export function Scene({ id, t }: { id: Demo; t: number }) {
  return id === 'table' ? <Table t={t} /> : <Buttons t={t} />
}
const stamp = (n: number) => fa('۰:' + Math.floor(n).toString().padStart(2, '0'))
export function Player({ id }: { id: Demo }) {
  const audio = useRef<HTMLAudioElement>(null)
  const [time, seek] = useState(0),
    [running, play] = useState(false),
    [slow, speed] = useState(false),
    [muted, mute] = useState(false),
    [repeat, loop] = useState(false),
    [error, fail] = useState(false)
  const [preview, setPose] = useState<number | undefined>(id === 'table' ? 0.33 : 0.68)
  const lengths = timing[id],
    total = lengths.reduce((a, b) => a + b, 0)
  const { step, fraction, t } = position(id, time)
  const finished = time >= total && !running
  const title = running
    ? 'مکث انیمیشن'
    : finished
      ? 'پخش دوباره'
      : time > 0 && preview === undefined
        ? 'ادامهٔ انیمیشن'
        : 'پخش انیمیشن'
  useEffect(() => {
    const a = audio.current!
    function stop() {
      a.pause()
      play(false)
    }
    function visibility() {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('quiet', stop)
    return () => {
      a.pause()
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('quiet', stop)
    }
  }, [])
  useEffect(() => {
    if (!running) return
    let frame = 0
    const tick = () => {
      if (!audio.current) return
      seek(audio.current.currentTime)
      frame = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [running])
  function start() {
    const a = audio.current!
    if (running) {
      a.pause()
      return
    }
    silence()
    if (finished) {
      a.currentTime = 0
      seek(0)
    }
    a.playbackRate = slow ? 0.65 : 1
    fail(false)
    a.play()
      .then(() => setPose(undefined))
      .catch((e) => {
        if (e.name !== 'AbortError') fail(true)
      })
  }
  function jump(i: number) {
    if (i < 0 || i >= lengths.length) return
    const seconds = lengths.slice(0, i).reduce((a, b) => a + b, 0)
    const a = audio.current!
    a.currentTime = seconds
    seek(seconds)
    if (!running) setPose(poses[id][i])
  }
  return (
    <section className="motion" aria-label={'انیمیشن ' + labels[id]}>
      <audio
        ref={audio}
        preload="auto"
        src={clips[id]}
        muted={muted}
        loop={repeat}
        onPlay={() => play(true)}
        onPause={() => play(false)}
        onEnded={() => {
          play(false)
          seek(total)
        }}
      />
      <button
        className="stage"
        aria-label={running ? 'توقف نمایش' : 'تماشای ' + labels[id]}
        onClick={start}
      >
        <Scene id={id} t={preview ?? t} />
        <span className="cliptime" dir="ltr">
          {stamp(finished ? Math.ceil(total) : Math.min(time, total))} / {stamp(Math.ceil(total))}
        </span>
      </button>
      <div className="timeline" aria-label="انتخاب مرحله">
        {lengths.map((d, i) => (
          <button
            key={i}
            aria-label={'مرحلهٔ ' + fa(i + 1)}
            aria-current={i === step ? 'step' : undefined}
            onClick={() => jump(i)}
          >
            <span>
              <i
                style={{
                  width: (i === step ? Math.max(fraction, 0.06) : i < step ? 1 : 0) * 100 + '%',
                }}
              />
            </span>
          </button>
        ))}
      </div>
      <div className="caption" aria-live="polite" aria-atomic="true">
        <span>{fa(step + 1)}</span>
        <div>{words[id][step]}</div>
      </div>
      <div className="transport">
        <button aria-label="مرحلهٔ قبل" disabled={step === 0} onClick={() => jump(step - 1)}>
          <ChevronRight />
        </button>
        <button className="watch" onClick={start} aria-label={title}>
          {running ? (
            <Pause size={19} fill="currentColor" />
          ) : finished ? (
            <RotateCcw size={20} />
          ) : (
            <Play size={18} fill="currentColor" />
          )}
          {title}
        </button>
        <button
          aria-label="مرحلهٔ بعد"
          disabled={step === lengths.length - 1}
          onClick={() => jump(step + 1)}
        >
          <ChevronLeft />
        </button>
      </div>
      <div className="cliptools">
        <button
          aria-pressed={slow}
          aria-label={slow ? 'سرعت عادی' : 'پخش آهسته'}
          onClick={() => {
            audio.current!.playbackRate = slow ? 1 : 0.65
            speed(!slow)
          }}
        >
          {' '}
          {slow ? 'آهسته' : 'عادی'} <span dir="ltr">{slow ? '۰٫۶۵×' : '۱×'}</span>
        </button>
        <button aria-pressed={repeat} onClick={() => loop(!repeat)}>
          <Repeat size={18} />
          تکرار
        </button>
        <button
          aria-pressed={!muted}
          aria-label={muted ? 'روشن کردن صدا' : 'قطع صدا'}
          onClick={() => mute(!muted)}
        >
          {muted ? <VolumeX size={19} /> : <Volume2 size={19} />}
          {muted ? 'بی‌صدا' : 'صدا'}
        </button>
      </div>
      {error && <small role="alert">پخش ممکن نشد. با فلش‌ها مراحل را مرور کن.</small>}
    </section>
  )
}
export function Showcase({ id }: { id: Demo }) {
  return (
    <div className="app gallery">
      <main>
        <header>
          <a href="#" aria-label="اپ بیمار">
            <ArrowRight size={21} /> آراما
          </a>
          <h1>راهنمای تصویری</h1>
        </header>
        <div className="segments">
          {(['buttons', 'table'] as const).map((x) => (
            <button key={x} aria-pressed={id === x} onClick={() => (location.hash = 'motion/' + x)}>
              {x === 'table' ? <Utensils size={19} /> : <Shirt size={19} />}
              {labels[x]}
            </button>
          ))}
        </div>
        <article className="card">
          <Player key={id} id={id} />
        </article>
        <small className="center">برای مرور هر مرحله، پیکان‌های کنار پخش را بزن.</small>
        <a href="#" className="secondary">
          رفتن به برنامهٔ امروز <ChevronLeft size={20} />
        </a>
      </main>
    </div>
  )
}
