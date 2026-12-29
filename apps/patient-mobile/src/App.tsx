import { AndroidGate } from '../../../packages/iam-session/native.generated.js'
import React, { useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  AppState,
  BackHandler,
  NativeModules,
  ScrollView,
  StatusBar,
  View,
  useWindowDimensions,
} from 'react-native'
import type { Appointment, DB } from '@arama/types'
import { seed } from '@arama/services/store'
import { addDays, fa, today } from '@arama/utils'
import {
  activities,
  appointmentsFor,
  gardenFor,
  initialPreferences,
  report,
  requestAppointment,
  upcoming,
  type Activity,
  type Preferences,
} from './model'
import { Avatar, Button, Display, Header, Icon, Small, Tap, Txt, Visit, c, s, silence } from './ui'
import { Home, GardenView } from './Home'
import { Training, restoreTimers } from './Training'
import { Progress, Schedule, Session } from './Schedule'
import { Lock, Messages, Profile } from './Account'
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
type Saved = { db: DB; prefs: Preferences }
const tabs = ['today', 'plan', 'visits', 'messages', 'profile'] as const
const icons = ['House', 'CalendarRange', 'CalendarDays', 'MessageCircle', 'UserRound'] as const
const records = NativeModules.AramaPatientRecords as {
  read(): Promise<string | null>
  write(value: string): Promise<void>
}
export default function App() {
  return <AndroidGate role="patient"><DemoApp /></AndroidGate>
}
function DemoApp() {
  const [saved, setSaved] = useState<Saved>(),
    [error, setError] = useState(false),
    [rev, retry] = useState(0)
  const [page, show] = useState<Page>('today'),
    [previous, origin] = useState<Page>('today')
  const [date, select] = useState(today),
    [entry, task] = useState<Activity>(),
    [chosen, pick] = useState<Appointment>(),
    [topic, subject] = useState(''),
    [history, toggle] = useState(false)
  const scroller = useRef<ScrollView>(null),
    busy = useRef(false)
  const { width } = useWindowDimensions()
  useEffect(() => {
    let live = true
    async function init() {
      try {
        setError(false)
        await restoreTimers()
        const raw = await records.read(),
          value: Saved = raw ? JSON.parse(raw) : { db: seed(), prefs: initialPreferences }
        value.prefs = { ...initialPreferences, ...value.prefs }
        if (!raw) await records.write(JSON.stringify(value))
        if (live) setSaved(value)
      } catch {
        if (live) setError(true)
      }
    }
    init()
    const life = AppState.addEventListener('change', (state) => {
      if (state !== 'active') silence()
    })
    return () => {
      live = false
      life.remove()
      silence()
    }
  }, [rev])
  const top = () => scroller.current?.scrollTo({ y: 0, animated: false })
  function go(next: Page) {
    silence()
    if (next !== 'messages') subject('')
    origin(page)
    show(next)
    top()
  }
  function back() {
    go(
      page === 'people'
        ? 'profile'
        : page === 'garden' || page === 'progress' || page === 'session'
          ? previous
          : 'today',
    )
  }
  useEffect(() => {
    if (page === 'training') return
    const event = BackHandler.addEventListener('hardwareBackPress', () => {
      if (page === 'today') return false
      back()
      return true
    })
    return () => event.remove()
  }, [page, previous])
  async function persist(next: Saved) {
    if (busy.current) return false
    busy.current = true
    try {
      await records.write(JSON.stringify(next))
      setSaved(next)
      return true
    } catch {
      Alert.alert('ذخیره نشد', 'حافظهٔ گوشی را بررسی کن و دوباره تلاش کن.')
      return false
    } finally {
      busy.current = false
    }
  }
  if (!saved)
    return (
      <View style={[s.center, s.grow, { backgroundColor: c.bg }]}>
        {error ? (
          <Button title="تلاش دوباره" onPress={() => retry(rev + 1)} />
        ) : (
          <ActivityIndicator color={c.teal} />
        )}
      </View>
    )
  const { db, prefs } = saved
  const people = db.patients.filter((p) => !p.archived),
    person = people.find((p) => p.id === prefs.patientId) || people[0]
  if (!person) return <Txt>هنوز پروندهٔ فعالی وجود ندارد.</Txt>
  const pid = person.id,
    child = prefs.mode === 'child',
    simple = child || prefs.mode === 'simple',
    care = prefs.caregiver && !child,
    sender = care ? 'همراه مراجع' : 'مراجع'
  const garden = gardenFor(prefs, pid),
    list = activities(db, pid, today),
    visits = upcoming(db, person)
  const past = appointmentsFor(db, pid)
    .filter((a) => !visits.includes(a))
    .reverse()
  const update = async (patch: Partial<Preferences>, next?: () => void) => {
    if (await persist({ db, prefs: { ...prefs, ...patch } })) next?.()
  }
  const commit = (value: DB) => persist({ db: value, prefs })
  const open = (item: Activity) => {
    task(item)
    go('training')
  }
  const visit = (a: Appointment) => {
    pick(a)
    go('session')
  }
  const home = () => go('today')
  const plan = (d: string) => {
    select(d)
    go('plan')
  }
  const save = async (answer: number, note: string) => {
    if (!entry || entry.date > today || entry.plan.patientId !== pid) return false
    const next = report(db, entry, answer, pid, sender, note)
    const credit = answer < 3 && !garden.credited.includes(entry.id)
    const gardens = credit
      ? { ...prefs.gardens, [pid]: { ...garden, credited: [...garden.credited, entry.id] } }
      : prefs.gardens
    return persist({ db: next, prefs: { ...prefs, gardens } })
  }
  const active =
    page === 'session'
      ? 'visits'
      : page === 'progress'
        ? 'plan'
        : page === 'garden'
          ? 'today'
          : page === 'people'
            ? 'profile'
            : page
  const sound =
    page === 'lock' ? undefined : page === 'session' ? 'visits' : page === 'people' ? 'profile' : page
  return (
    <Display.Provider value={{ large: prefs.large || simple, simple, motion: prefs.motion }}>
      <View style={{ flex: 1, backgroundColor: c.bg, direction: 'ltr' }}>
        <StatusBar barStyle="dark-content" backgroundColor={c.bg} />
        <View style={{ flex: 1, width: '100%', maxWidth: 440, alignSelf: 'center' }}>
          <ScrollView
            ref={scroller}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            style={s.grow}
            contentContainerStyle={{
              paddingHorizontal: width <= 375 ? 12 : 19,
              paddingTop: 20,
              paddingBottom: 26,
              gap: width <= 375 ? 11 : 13,
            }}
          >
            {page !== 'today' && page !== 'training' && (
              <Header title={titles[page]} back={back} sound={sound} />
            )}
            {page === 'today' && (
              <Home
                person={person}
                prefs={prefs}
                list={list}
                first={visits[0]}
                open={open}
                visit={visit}
                go={go}
                plan={(n) => plan(addDays(today, n))}
              />
            )}
            {page === 'training' && entry && (
              <Training
                key={entry.id}
                entry={entry}
                care={care}
                child={child}
                garden={prefs.garden}
                close={() => go(previous)}
                home={home}
                message={() => {
                  subject('سؤال دربارهٔ ' + entry.exercise.title)
                  go('messages')
                }}
                top={top}
                save={save}
              />
            )}
            {page === 'garden' && (
              <GardenView
                garden={garden}
                update={(patch) =>
                  update({ gardens: { ...prefs.gardens, [pid]: { ...garden, ...patch } } })
                }
              />
            )}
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
            {page === 'progress' && <Progress db={db} pid={pid} go={plan} />}
            {page === 'visits' && (
              <>
                <Txt bold size={16.5}>
                  جلسه‌های پیش رو
                </Txt>
                {!visits.length && <Small>جلسه‌ای در پیش نداری.</Small>}
                {visits.map((a) => (
                  <Visit key={a.id} a={a} open={visit} />
                ))}
                {!!past.length && (
                  <Button
                    variant="link"
                    title={history ? 'بستن سوابق' : 'سوابق و جلسه‌های لغوشده'}
                    onPress={() => toggle(!history)}
                  />
                )}
                {history && past.map((a) => <Visit key={a.id} a={a} open={visit} />)}
              </>
            )}
            {page === 'session' && chosen && (
              <Session
                db={db}
                a={chosen}
                editable={visits.includes(chosen)}
                request={(body) => commit(requestAppointment(db, chosen, body, pid, sender))}
              />
            )}
            {page === 'messages' && (
              <Messages pid={pid} topic={topic} sender={sender} db={db} commit={commit} />
            )}
            {page === 'profile' && (
              <Profile
                prefs={prefs}
                person={person}
                update={update}
                home={home}
                people={() => go('people')}
              />
            )}
            {page === 'people' && (
              <>
                <Txt tone={c.muted}>برای امتحان نسخهٔ نمایشی، یکی از پرونده‌های نمونه را انتخاب کن.</Txt>
                {people.map((p) => (
                  <Tap
                    key={p.id}
                    style={[s.card, s.row, s.task]}
                    onPress={() =>
                      update({ patientId: p.id, caregiver: !!p.caregiver }, () => {
                        select(today)
                        home()
                      })
                    }
                  >
                    <Avatar n={p.avatar} />
                    <View style={s.grow}>
                      <Txt bold>{p.name}</Txt>
                      <Small>
                        {fa(p.age)} {p.unit} · {fa(activities(db, p.id, today).length)} تمرین امروز
                      </Small>
                    </View>
                    {p.id === pid && <Icon name="Check" />}
                  </Tap>
                ))}
              </>
            )}
            {page === 'lock' && (
              <Lock unlock={() => update({ mode: 'standard' }, () => go('profile'))} />
            )}
          </ScrollView>
          {!child && page !== 'training' && (
            <View
              style={[
                s.row,
                {
                  gap: 0,
                  paddingHorizontal: 4,
                  paddingVertical: 9,
                  borderTopWidth: 1,
                  borderTopColor: '#e7ede8',
                  backgroundColor: 'white',
                },
              ]}
            >
              {tabs.map((p, i) => {
                const chosen = p === active,
                  tone = chosen ? c.teal : '#586e68'
                return (
                  <Tap
                    key={p}
                    selected={chosen}
                    onPress={() => {
                      if (p === 'messages') subject('')
                      go(p)
                    }}
                    style={[s.grow, s.center, { gap: 3 }]}
                  >
                    <View
                      style={[
                        s.center,
                        {
                          borderRadius: 22,
                          minWidth: 50,
                          height: 33,
                          backgroundColor: chosen ? c.mint : 'transparent',
                        },
                      ]}
                    >
                      <Icon name={icons[i]} size={23} color={tone} />
                    </View>
                    <Txt center size={12.2} bold={chosen} tone={tone}>
                      {titles[p]}
                    </Txt>
                  </Tap>
                )
              })}
            </View>
          )}
        </View>
      </View>
    </Display.Provider>
  )
}
