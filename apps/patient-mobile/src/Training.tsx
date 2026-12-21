import React, { useContext, useEffect, useRef, useState } from 'react'
import {
  AppState,
  BackHandler,
  DeviceEventEmitter,
  NativeModules,
  View,
  requireNativeComponent,
  StyleSheet,
  useWindowDimensions,
  type ViewProps,
} from 'react-native'
import { dateText, fa, pad, today } from '@arama/utils'
import type { Activity } from './model'
import {
  Art,
  Button,
  c,
  Card,
  Display,
  Field,
  Header,
  hasDemo,
  Icon,
  Meta,
  Round,
  s,
  silence,
  Small,
  Speak,
  Tap,
  Txt,
} from './ui'
import voice from '../../patient/src/voice.json'
const Motion = requireNativeComponent<ViewProps & { clip: string; quiet: number; textSize: number }>(
  'AramaMotion',
)
const Ring = requireNativeComponent<ViewProps & { fraction: number }>('AramaTimerRing')
function Player({ id }: { id: string }) {
  const { large } = useContext(Display)
  const { width, fontScale } = useWindowDimensions()
  const [height, resize] = useState(0),
    [quiet, pause] = useState(0),
    [error, fail] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => fail(true), 8000)
    const events = DeviceEventEmitter.addListener('AramaMotionEvent', (value: number) => {
      if (value === 0) silence(false)
      else if (value < 0) fail(true)
      else {
        clearTimeout(timer)
        resize(value)
        fail(false)
      }
    })
    const other = DeviceEventEmitter.addListener('quietClip', () => pause((n) => n + 1))
    return () => {
      events.remove()
      other.remove()
      clearTimeout(timer)
    }
  }, [])
  if (error)
    return (
      <Txt style={s.notice}>پخش انیمیشن ممکن نشد. «روش انجام تمرین» را باز کن یا دکمهٔ صدا را بزن.</Txt>
    )
  return (
    <Motion
      clip={id}
      quiet={quiet}
      textSize={Math.round((large ? 18 : 15) * fontScale)}
      style={{
        width: '100%',
        height: height || Math.round((Math.min(width, 440) - 74) * 0.7) + 199,
        marginBottom: -5,
      }}
    />
  )
}
const stages = {
  detail: 'راهنمای تمرین',
  active: 'انجام تمرین',
  feedback: 'نتیجهٔ تمرین',
  done: 'ثبت نتیجه',
}
const choices = ['CircleCheck', 'HandHeart', 'CircleDashed', 'Hand', 'SkipForward'] as const
const colors = [
  [c.mint, c.teal],
  ['#ece9f8', '#705c99'],
  ['#fdf0d9', '#965720'],
  ['#f9e6dd', '#9a5237'],
  ['#edf1f4', '#4e667c'],
]
type Params = {
  entry: Activity
  care: boolean
  child: boolean
  garden: boolean
  close: () => void
  home: () => void
  message: () => void
  top: () => void
  save: (answer: number, note: string) => Promise<boolean>
}
type Draft = { seconds: number; reps: number }
const drafts = new Map<string, Draft>()
const timers = NativeModules.AramaPatientRecords as {
  readTimers(): Promise<string>
  writeTimers(value: string): void
}
export async function restoreTimers() {
  try {
    const rows: [string, Draft][] = JSON.parse(await timers.readTimers())
    for (const [id, draft] of rows) {
      if (id.endsWith(':' + today) && Number.isFinite(draft.seconds) && Number.isFinite(draft.reps))
        drafts.set(id, draft)
    }
  } catch {
    // A broken timer must not prevent access to the patient's schedule.
    drafts.clear()
  }
}
function saveTimers() {
  timers.writeTimers(JSON.stringify(Array.from(drafts.entries())))
}
export function Training({ entry: a, care, child, garden, close, home, message, top, save }: Params) {
  const { exercise: e, item } = a,
    total = item.duration * 60
  const [stage, set] = useState<keyof typeof stages>('detail'),
    [expanded, expand] = useState(false)
  const [answer, select] = useState(a.outcome),
    [note, write] = useState(''),
    [pain, warn] = useState(false)
  const [seconds, time] = useState(drafts.get(a.id)?.seconds ?? total),
    [paused, pause] = useState(true),
    [reps, count] = useState(drafts.get(a.id)?.reps ?? 0)
  const diameter = Math.min(215, Math.floor((useWindowDimensions().width - 74) * 0.9))
  const deadline = useRef(0)
  const guide = voice[e.id as keyof typeof voice] || e.instructions
  const demo = hasDemo(e.id)
  const outcome = (i: number) =>
    voice[((care ? 'c' : 'o') + i) as keyof typeof voice].replace(/\.$/, '')
  const move = (p: keyof typeof stages) => {
    silence()
    pause(true)
    set(p)
    top()
  }
  function back() {
    if (stage === 'done') home()
    else if (stage === 'detail') close()
    else move('detail')
  }
  useEffect(() => {
    const handler = BackHandler.addEventListener('hardwareBackPress', () => {
      back()
      return true
    })
    const life = AppState.addEventListener('change', (state) => {
      if (state !== 'active') pause(true)
    })
    return () => {
      handler.remove()
      life.remove()
    }
  }, [stage])
  useEffect(() => {
    if (stage === 'done') drafts.delete(a.id)
    if (stage === 'active') drafts.set(a.id, { seconds, reps })
    if (stage !== 'active' || paused || seconds % 5 === 0) saveTimers()
  }, [stage, seconds, reps, a.id, paused])
  useEffect(() => {
    if (paused) return
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000))
      time(left)
      if (!left) pause(true)
    }, 250)
    return () => clearInterval(timer)
  }, [paused])
  function resume() {
    silence()
    const left = seconds || total
    deadline.current = Date.now() + 1000 * left
    time(left)
    pause(false)
  }
  async function submit() {
    if (
      answer < 5 &&
      (await save(
        answer,
        [pain ? 'درد یا ناراحتی هنگام تمرین.' : '', note.trim()].filter(Boolean).join(' '),
      ))
    )
      move('done')
  }
  const method = <Speak name={e.id} label="شنیدن روش تمرین" />
  const info = (
    <Small>
      {a.plan.title} · {dateText(a.date)}
    </Small>
  )
  return (
    <>
      <Header
        title={stages[stage]}
        back={back}
        sound={paused && stage === 'active' ? 'paused' : stage}
      />
      {stage === 'detail' && (
        <>
          <Card>
            {demo ? (
              <>
                <View style={[s.between, { flexWrap: 'wrap' }]}>
                  <Txt bold size={18.75}>
                    {e.title}
                  </Txt>
                  <Meta item={a} />
                </View>
                <Player id={e.id} />
                {info}
              </>
            ) : (
              <>
                <Art item={a} mode="detail" />
                <View>
                  {info}
                  <Txt bold size={22}>
                    {e.title}
                  </Txt>
                  <Meta item={a} />
                </View>
              </>
            )}
            {!!item.instructions.trim() && (
              <View style={[s.notice, { backgroundColor: c.mint }]}>
                <Txt bold>راهنمای اختصاصی درمانگر</Txt>
                <Txt>{item.instructions}</Txt>
              </View>
            )}
            {item.reps > 1 && (
              <Txt style={s.notice} size={14} tone="#725029">
                {fa(item.reps)} نوبت در روز، هر نوبت {fa(item.duration)} دقیقه.{' '}
                {reps > 0 ? fa(reps) + ' نوبت را شمرده‌ای.' : ''}
              </Txt>
            )}
            <View style={s.between}>
              {demo ? (
                <Tap
                  style={[s.row, { gap: 5, minHeight: 45, flex: 1 }]}
                  onPress={() => expand(!expanded)}
                >
                  <View style={{ transform: [{ rotate: expanded ? '90deg' : '0deg' }] }}>
                    <Icon name="Play" size={10} />
                  </View>
                  <Txt size={14} tone={c.teal} bold>
                    روش انجام تمرین
                  </Txt>
                </Tap>
              ) : (
                <Txt bold size={16.5}>
                  روش انجام
                </Txt>
              )}
              {method}
            </View>
            {demo
              ? expanded && <Txt tone={c.muted}>{guide}</Txt>
              : guide
                  .split(/[.\n]/)
                  .filter((t) => t.trim())
                  .map((text, i) => (
                    <View style={s.row} key={i}>
                      <View style={[s.tile, { width: 31, height: 31, borderRadius: 11 }]}>
                        <Txt tone={c.teal} bold>
                          {fa(i + 1)}
                        </Txt>
                      </View>
                      <Txt style={s.grow}>{text.trim()}</Txt>
                    </View>
                  ))}
          </Card>
          {a.date > today ? (
            <Card style={s.row}>
              <Icon name="CalendarClock" />
              <Txt style={s.grow}>از {dateText(a.date)} می‌توانی نتیجه را ثبت کنی.</Txt>
            </Card>
          ) : (
            <>
              {a.date === today && (
                <Button
                  title={seconds < total && seconds ? 'ادامهٔ تمرین' : 'شروع تمرین'}
                  icon="Play"
                  onPress={() => {
                    move('active')
                    resume()
                  }}
                />
              )}
              <Button
                title={a.outcome !== 5 ? 'ویرایش نتیجه' : 'ثبت نتیجه بدون زمان‌سنج'}
                icon="PencilLine"
                variant="secondary"
                onPress={() => move('feedback')}
              />
            </>
          )}
          {!child && (
            <Button variant="link" title="سؤال از درمانگر" icon="MessageCircle" onPress={message} />
          )}
        </>
      )}
      {stage === 'active' && (
        <>
          <Card>
            <Txt center bold size={22}>
              {e.title}
            </Txt>
            <View
              style={[
                s.center,
                { width: diameter, height: diameter, alignSelf: 'center', marginVertical: 5 },
              ]}
            >
              <Ring fraction={seconds / total} style={StyleSheet.absoluteFill} />
              <Txt fixed bold center tone={c.teal} size={39} style={{ lineHeight: 51 }}>
                {'\u200e' + fa(pad(Math.floor(seconds / 60)) + ':' + pad(seconds % 60))}
              </Txt>
              <Small>{!seconds ? 'زمان تمام شد' : paused ? 'در حال مکث' : 'زمان باقی‌مانده'}</Small>
            </View>
            <View style={s.row}>
              {method}
              <Txt center style={s.grow}>
                {guide}
              </Txt>
            </View>
            {!!item.instructions.trim() && (
              <Txt style={[s.notice, { backgroundColor: c.mint }]}>{item.instructions}</Txt>
            )}
            {demo && (
              <Button
                variant="link"
                icon="Play"
                title="مکث و دیدن انیمیشن"
                onPress={() => move('detail')}
              />
            )}
            <View style={[s.between, { borderTopWidth: 1, borderColor: c.line, paddingTop: 10 }]}>
              <Round
                icon="Minus"
                label="یک بار کمتر"
                disabled={reps === 0}
                onPress={() => count(reps - 1)}
              />
              <View style={[s.row, { gap: 5 }]}>
                <Icon name="Repeat2" size={19} color={c.ink} />
                <Txt bold>
                  {fa(reps)} از {fa(item.reps)} نوبت
                </Txt>
              </View>
              <Round
                icon="Plus"
                label="یک بار بیشتر"
                disabled={reps >= item.reps}
                onPress={() => count(reps + 1)}
              />
            </View>
          </Card>
          <Button
            variant="secondary"
            title={paused ? (seconds ? 'ادامه' : 'تکرار زمان‌سنج') : 'مکث'}
            icon={paused ? 'Play' : 'Pause'}
            onPress={() => (paused ? resume() : pause(true))}
          />
          {reps + 1 < item.reps && (
            <Button
              variant="secondary"
              title="ثبت یک نوبت و استراحت"
              onPress={() => {
                drafts.set(a.id, { seconds: total, reps: reps + 1 })
                count(reps + 1)
                time(total)
                move('detail')
              }}
            />
          )}
          <Button title="پایان و ثبت نتیجه" icon="Check" onPress={() => move('feedback')} />
        </>
      )}
      {stage === 'feedback' && (
        <>
          <View>
            <Small center>
              {e.title} · {dateText(a.date)}
            </Small>
            <Txt size={22} bold center>
              تمرین چطور پیش رفت؟
            </Txt>
          </View>
          <View style={{ gap: 9 }}>
            {choices.map((name, i) => (
              <View
                key={i}
                style={[
                  s.card,
                  s.row,
                  {
                    borderRadius: 18,
                    gap: 4,
                    paddingHorizontal: 10,
                    paddingVertical: 7,
                    borderWidth: 2,
                    borderColor: i === answer ? c.teal : 'transparent',
                    backgroundColor: i === answer ? '#f0fbf6' : 'white',
                  },
                ]}
              >
                <Tap onPress={() => select(i)} selected={answer === i} style={[s.row, s.grow]}>
                  <View style={[s.tile, { width: 46, height: 46, backgroundColor: colors[i][0] }]}>
                    <Icon name={name} color={colors[i][1]} />
                  </View>
                  <Txt bold style={s.grow}>
                    {outcome(i)}
                  </Txt>
                </Tap>
                <Speak name={(care ? 'c' : 'o') + i} label={'شنیدن گزینهٔ ' + fa(i + 1)} />
              </View>
            ))}
          </View>
          {!child && (
            <>
              <Tap selected={pain} style={s.row} onPress={() => warn(!pain)}>
                <View
                  style={[
                    s.center,
                    {
                      width: 23,
                      height: 23,
                      borderRadius: 3,
                      borderWidth: 1,
                      borderColor: '#8b9992',
                      backgroundColor: pain ? c.teal : 'white',
                    },
                  ]}
                >
                  {pain && <Icon name="Check" color="white" size={18} />}
                </View>
                <Txt style={s.grow}>هنگام تمرین درد یا ناراحتی وجود داشت</Txt>
              </Tap>
              {pain && (
                <Txt size={14} tone="#725029" style={s.notice}>
                  تمرین را متوقف کن و با درمانگرت تماس بگیر. پیام‌های این نسخه فقط روی همین دستگاه ذخیره
                  می‌شوند.
                </Txt>
              )}
              <Field
                placeholder="توضیح برای درمانگر (اختیاری)"
                value={note}
                onChangeText={write}
                multiline
              />
            </>
          )}
          <Button icon="Check" disabled={answer === 5} title="ثبت نتیجه" onPress={submit} />
        </>
      )}
      {stage === 'done' && (
        <>
          <Card style={{ alignItems: 'center', paddingVertical: 38 }}>
            <View style={[s.tile, { width: 75, height: 75, borderRadius: 38 }]}>
              <Icon name="CircleCheck" size={48} />
            </View>
            <Txt bold center size={22}>
              نتیجه ثبت شد
            </Txt>
            <Txt center tone={c.muted}>
              {e.title} · {outcome(answer)}
            </Txt>
            <Txt center tone={c.muted}>
              {answer < 3
                ? 'ممنون که امروز برای تمرین وقت گذاشتی.'
                : 'ممنون که گفتی. می‌توانی امروز استراحت کنی.'}
            </Txt>
            {garden && (
              <View style={s.row}>
                <Icon name="Sprout" />
                <Txt tone={c.teal} center style={{ flexShrink: 1 }}>
                  {answer < 3 ? 'تلاشت در باغ آراما ثبت شد.' : 'گیاهت همچنان سالم می‌ماند.'}
                </Txt>
              </View>
            )}
          </Card>
          <Button title="بازگشت به امروز" onPress={home} />
          <Button
            title="اصلاح نتیجه"
            variant="link"
            onPress={() => {
              write('')
              warn(false)
              move('feedback')
            }}
          />
        </>
      )}
    </>
  )
}
