import { AndroidGate } from '../../../packages/iam-session/native.generated.js'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Image,
  ImageBackground,
  KeyboardAvoidingView,
  NativeModules,
  Pressable,
  ScrollView,
  StatusBar,
  Text,
  View,
} from 'react-native'
import type { DB, Appointment } from '@arama/types'
import { seed } from '@arama/services/store'
import { closed, endTime, sorted } from '@arama/services/calendar'
import { searchKey, adherence } from '@arama/services/patients'
import { addDays, dateText, fa, today, uid } from '@arama/utils'
import { Action, Avatar, Card, color, Field, Item, Label, s } from './ui'
import { Progress } from './Progress'
import { Booking, PatientForm, PlanForm } from './Forms'

const tabs = ['خانه', 'تقویم', 'افزودن', 'مراجعان', 'بیشتر'] as const
type Tab = (typeof tabs)[number]
type Page =
  | Tab
  | 'پیگیری‌ها'
  | 'روند تمرین'
  | 'بانک تمرین‌ها'
  | 'انتخاب برای جلسه'
  | 'انتخاب برای برنامه'
  | 'پرونده'
  | 'مراجع جدید'
  | 'یادداشت جلسه'
  | 'برنامهٔ جدید'
  | 'ثبت نوبت'
  | 'جزئیات جلسه'
  | 'پیام'
type Route = { page: Page; id?: string }
const icons = [
  require('../assets/House.png'),
  require('../assets/CalendarDays.png'),
  require('../assets/Plus.png'),
  require('../assets/UsersRound.png'),
  require('../assets/Ellipsis.png'),
]
const records = NativeModules.AramaRecords as {
  read(): Promise<string | null>
  write(value: string): Promise<void>
}
export default function App() {
  return <AndroidGate role="therapist"><DemoApp /></AndroidGate>
}
function DemoApp() {
  const [db, update] = useState<DB>(),
    [loadError, failed] = useState(false),
    [version, retry] = useState(0),
    [saving, setSaving] = useState(false)
  const [stack, navigate] = useState<Route[]>([{ page: 'خانه' }]),
    [day, setDay] = useState(today),
    [clinic, filter] = useState('all'),
    [query, search] = useState(''),
    [text, write] = useState('')
  const busy = useRef(false),
    scroll = useRef<ScrollView>(null)
  const { page, id } = stack[stack.length - 1]
  useEffect(() => {
    let mounted = true
    async function restore() {
      try {
        failed(false)
        const raw = await records.read()
        const restored: DB = raw ? JSON.parse(raw) : seed()
        if (!raw) await records.write(JSON.stringify(restored))
        if (mounted) update(restored)
      } catch {
        if (mounted) failed(true)
      }
    }
    restore()
    return () => {
      mounted = false
    }
  }, [version])
  const back = useCallback(() => {
    if (busy.current) return true
    if (stack.length === 1) return false
    navigate(stack.slice(0, -1))
    return true
  }, [stack])
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', back)
    return () => sub.remove()
  }, [back])
  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false })
    write('')
  }, [page, id])
  function go(dest: Page, id?: string) {
    navigate([...stack, { page: dest, id }])
  }
  async function persist(next: DB, done?: () => void) {
    if (busy.current) return
    busy.current = true
    setSaving(true)
    try {
      await records.write(JSON.stringify(next))
      update(next)
      done?.()
    } catch {
      Alert.alert('ذخیره نشد', 'فضای حافظهٔ گوشی را بررسی کنید و دوباره امتحان کنید.')
    } finally {
      busy.current = false
      setSaving(false)
    }
  }
  if (!db)
    return (
      <View
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: color.bg }}
      >
        {loadError ? (
          <Action title="تلاش دوباره برای خواندن پرونده‌ها" onPress={() => retry(version + 1)} />
        ) : (
          <ActivityIndicator color={color.accent} />
        )}
      </View>
    )
  const people = db.patients.filter((p) => !p.archived)
  const person = people.find((p) => p.id === id),
    session = db.appointments.find((a) => a.id === id),
    message = db.feedback.find((m) => m.id === id)
  const name = (patientId: string) => db.patients.find((p) => p.id === patientId)?.name || 'مراجع'
  const place = (clinicId: string) => db.clinics.find((c) => c.id === clinicId)?.name || 'مرکز'
  const currentClock = new Date().toTimeString().slice(0, 5)
  const next = sorted(db.appointments).find(
    (a) =>
      !closed(a) &&
      a.status !== 'انجام شده' &&
      (a.date > today || (a.date === today && endTime(a) > currentClock)),
  )
  const appointments = sorted(
    db.appointments.filter((a) => a.date === day && (clinic === 'all' || a.clinicId === clinic)),
  )
  const unread = db.feedback.filter((f) => !f.read)
  const plans = db.plans.filter((p) => p.patientId === id)
  function sessionRow(a: Appointment) {
    return (
      <Item
        key={a.id}
        n={db!.patients.find((p) => p.id === a.patientId)?.avatar}
        title={fa(a.time) + '  ·  ' + name(a.patientId)}
        detail={place(a.clinicId) + '  ·  ' + a.status}
        action={() => go('جزئیات جلسه', a.id)}
      />
    )
  }
  const top = stack.length === 1
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: color.bg, direction: 'ltr' }}
      behavior="height"
    >
      <StatusBar barStyle="dark-content" backgroundColor={color.bg} />
      <View pointerEvents={saving ? 'none' : 'auto'} style={{ flex: 1 }}>
        <View
          style={[s.row, { paddingHorizontal: 18, paddingVertical: 12, backgroundColor: color.bg }]}
        >
          {!top ? <Action title="بازگشت" onPress={back} /> : <Avatar n={0} />}
          <View style={{ flex: 1 }}>
            <Label bold size={22}>
              {page === 'خانه' ? 'سلام، ' + db.profile.name.split(' ')[0] : page}
            </Label>
            <Label size={12} tone={color.muted}>
              {page === 'خانه' ? dateText(today, true) : 'آراما · همراه کاردرمانگر'}
            </Label>
          </View>
        </View>
        <ScrollView
          ref={scroll}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 16, paddingTop: 4, paddingBottom: 32, gap: 12 }}
        >
          {page === 'خانه' && (
            <>
              {next && (
                <Pressable accessibilityRole="button" onPress={() => go('جزئیات جلسه', next.id)}>
                  <ImageBackground
                    source={require('../assets/lake.png')}
                    resizeMode="cover"
                    imageStyle={{ borderRadius: 22 }}
                    style={{
                      borderRadius: 22,
                      overflow: 'hidden',
                      minHeight: 178,
                      justifyContent: 'flex-end',
                      backgroundColor: '#17564a',
                    }}
                  >
                    <View style={{ padding: 18, backgroundColor: '#123f37a8', gap: 2 }}>
                      <Label size={13} tone="#e5f3dd">
                        جلسهٔ بعدی · {dateText(next.date)}
                      </Label>
                      <Label bold size={26} tone="white">
                        {name(next.patientId)}
                      </Label>
                      <Label tone="white">
                        {fa(next.time)} تا {fa(endTime(next))} · {place(next.clinicId)}
                      </Label>
                    </View>
                  </ImageBackground>
                </Pressable>
              )}
              <View style={s.row}>
                <View style={{ flex: 1 }}>
                  <Action title="افزودن مراجع" primary onPress={() => go('مراجع جدید')} />
                </View>
                <View style={{ flex: 1 }}>
                  <Action title="تقویم جلسات" onPress={() => navigate([{ page: 'تقویم' }])} />
                </View>
              </View>
              <Label bold size={19}>
                نیاز به پیگیری
              </Label>
              <Item
                title={fa(unread.length) + ' مورد بررسی‌نشده'}
                detail="پیام‌ها و بازخورد تمرین"
                action={() => go('پیگیری‌ها')}
              />
              <Label bold size={19}>
                جلسه‌های امروز
              </Label>
              {sorted(db.appointments.filter((a) => a.date === today)).map(sessionRow)}
            </>
          )}
          {page === 'تقویم' && (
            <>
              <Card>
                <View style={[s.row, { justifyContent: 'space-between' }]}>
                  <Action title="روز قبل" onPress={() => setDay(addDays(day, -1))} />
                  <Label bold>{dateText(day)}</Label>
                  <Action title="روز بعد" onPress={() => setDay(addDays(day, 1))} />
                </View>
                <Action title="برگشت به امروز" onPress={() => setDay(today)} />
              </Card>
              <View style={s.wrap}>
                {[{ id: 'all', name: 'همه' }, ...db.clinics].map((c) => (
                  <Action
                    key={c.id}
                    title={c.name}
                    primary={clinic === c.id}
                    onPress={() => filter(c.id)}
                  />
                ))}
              </View>
              {appointments.map(sessionRow)}
              {!appointments.length && (
                <Card>
                  <Label>جلسه‌ای برای این روز ثبت نشده.</Label>
                </Card>
              )}
              {db.bookingRequests
                .filter((a) => a.date === day && (clinic === 'all' || a.clinicId === clinic))
                .map((a) => (
                  <Card key={a.id}>
                    <Label>
                      {name(a.patientId)} · {fa(a.time)}
                    </Label>
                    <Label>درخواست در انتظار بررسی مرکز</Label>
                  </Card>
                ))}
            </>
          )}
          {page === 'مراجعان' && (
            <>
              <Field title="جست‌وجوی مراجع" value={query} onChangeText={search} />
              <Action primary title="افزودن مراجع" onPress={() => go('مراجع جدید')} />
              {people
                .filter((p) => searchKey(p.name).includes(searchKey(query)))
                .map((p) => (
                  <Item
                    key={p.id}
                    title={p.name}
                    detail={fa(p.age) + ' ' + p.unit + ' · ' + place(p.clinicId)}
                    n={p.avatar}
                    action={() => go('پرونده', p.id)}
                  />
                ))}
              {!people.some((p) => searchKey(p.name).includes(searchKey(query))) && (
                <Label>مراجعی پیدا نشد.</Label>
              )}
            </>
          )}
          {page === 'پرونده' && person && (
            <>
              <Card>
                <View style={s.row}>
                  <Avatar n={person.avatar} />
                  <View style={{ flex: 1 }}>
                    <Label bold size={22}>
                      {person.name}
                    </Label>
                    <Label>
                      {fa(person.age)} {person.unit} · {place(person.clinicId)}
                    </Label>
                  </View>
                </View>
                <Label>{person.category}</Label>
                {person.goals && <Label>{person.goals}</Label>}
                <Label tone={color.muted}>
                  انجام تمرین در هفتهٔ اخیر ·{' '}
                  {adherence(db.reports, person.id) === null
                    ? 'بدون گزارش'
                    : fa(adherence(db.reports, person.id)!) + '٪'}
                </Label>
              </Card>
              <Action title="روند تمرین و ثبت نتیجه" onPress={() => go('روند تمرین', id)} />
              <Action primary title="ساخت برنامهٔ تمرین" onPress={() => go('برنامهٔ جدید', id)} />
              <View style={s.wrap}>
                <Action title="یادداشت جدید" onPress={() => go('یادداشت جلسه', id)} />
                {db.clinics.some((c) => c.id === person.clinicId && (c.canEdit || c.canRequest)) && (
                  <Action title="ثبت نوبت" onPress={() => go('ثبت نوبت', id)} />
                )}
              </View>
              <Label bold size={19}>
                برنامه‌های تمرین
              </Label>
              {plans.map((p) => (
                <Card key={p.id}>
                  <Label bold>{p.title}</Label>
                  <Label>{p.goal}</Label>
                  <Label>
                    {dateText(p.start)} تا {dateText(p.end)}
                  </Label>
                  {p.items.map((i) => (
                    <Label key={i.exerciseId} size={13}>
                      {db.exercises.find((e) => e.id === i.exerciseId)?.title} · {fa(i.duration)} دقیقه
                      · {fa(i.days.length)} روز در هفته
                    </Label>
                  ))}
                </Card>
              ))}
              {!plans.length && <Label>هنوز برنامه‌ای ثبت نشده.</Label>}
              <Label bold size={19}>
                یادداشت‌ها
              </Label>
              {db.notes
                .filter((n) => n.patientId === id)
                .map((n) => (
                  <Card key={n.id}>
                    <Label size={12}>{dateText(n.date)}</Label>
                    <Label>{n.body}</Label>
                  </Card>
                ))}
            </>
          )}
          {page === 'روند تمرین' && person && (
            <Progress db={db} id={person.id} save={(next) => persist(next)} />
          )}
          {page === 'افزودن' && (
            <>
              <Item title="افزودن مراجع" action={() => go('مراجع جدید')} />
              <Item title="ثبت جلسه" action={() => go('انتخاب برای جلسه')} />
              <Item title="ساخت برنامهٔ تمرین" action={() => go('انتخاب برای برنامه')} />
            </>
          )}
          {(page === 'انتخاب برای جلسه' || page === 'انتخاب برای برنامه') && (
            <>
              <Label bold>مراجع را انتخاب کنید</Label>
              {people
                .filter(
                  (p) =>
                    page === 'انتخاب برای برنامه' ||
                    db.clinics.some((c) => c.id === p.clinicId && (c.canEdit || c.canRequest)),
                )
                .map((p) => (
                  <Item
                    key={p.id}
                    title={p.name}
                    n={p.avatar}
                    detail={place(p.clinicId)}
                    action={() => go(page === 'انتخاب برای جلسه' ? 'ثبت نوبت' : 'برنامهٔ جدید', p.id)}
                  />
                ))}
            </>
          )}
          {page === 'بیشتر' && (
            <>
              <Card>
                <Label bold size={22}>
                  {db.profile.name}
                </Label>
                <Label>{db.profile.specialties.join(' · ')}</Label>
              </Card>
              <Item
                title="پیگیری‌ها و پیام‌ها"
                detail={fa(unread.length) + ' مورد بررسی‌نشده'}
                action={() => go('پیگیری‌ها')}
              />
              <Item
                title="بانک تمرین‌ها"
                detail={fa(db.exercises.length) + ' تمرین'}
                action={() => go('بانک تمرین‌ها')}
              />
              <Card>
                <Label size={13}>نسخهٔ آزمایشی · اطلاعات روی همین گوشی ذخیره می‌شود.</Label>
              </Card>
            </>
          )}
          {page === 'بانک تمرین‌ها' &&
            db.exercises.map((e) => (
              <Card key={e.id}>
                <Label bold>{e.title}</Label>
                <Label size={13}>
                  {e.category} · {fa(e.duration)} دقیقه
                </Label>
                <Label>{e.instructions}</Label>
              </Card>
            ))}
          {page === 'مراجع جدید' && (
            <PatientForm
              db={db}
              onSave={(next, newId) =>
                persist(next, () => navigate([{ page: 'مراجعان' }, { page: 'پرونده', id: newId }]))
              }
            />
          )}
          {page === 'برنامهٔ جدید' && person && (
            <PlanForm
              db={db}
              person={person}
              onSave={(next) => persist(next, () => navigate(stack.slice(0, -1)))}
            />
          )}
          {page === 'ثبت نوبت' && person && (
            <Booking
              db={db}
              person={person}
              onSave={(next) =>
                persist(next, () => {
                  setDay(
                    (next.bookingRequests.length > db.bookingRequests.length
                      ? next.bookingRequests
                      : next.appointments
                    ).slice(-1)[0].date,
                  )
                  filter('all')
                  navigate([{ page: 'تقویم' }])
                })
              }
            />
          )}
          {page === 'یادداشت جلسه' && person && (
            <Card>
              <Label bold>{person.name}</Label>
              <Field title="یادداشت خصوصی درمانگر" multiline value={text} onChangeText={write} />
              <Action
                title="ذخیرهٔ یادداشت"
                primary
                disabled={!text.trim()}
                onPress={() =>
                  persist(
                    {
                      ...db,
                      notes: [
                        {
                          id: uid(),
                          body: text.trim(),
                          date: today,
                          patientId: person.id,
                          shared: false,
                        },
                        ...db.notes,
                      ],
                    },
                    () => navigate(stack.slice(0, -1)),
                  )
                }
              />
            </Card>
          )}
          {page === 'جزئیات جلسه' && session && (
            <Card>
              <Label bold size={22}>
                {name(session.patientId)}
              </Label>
              <Label>
                {dateText(session.date, true)} · {fa(session.time)} تا {fa(endTime(session))}
              </Label>
              <Label>
                {place(session.clinicId)} · {session.visit}
              </Label>
              <Label>{session.status}</Label>
              <Action title="پروندهٔ مراجع" primary onPress={() => go('پرونده', session.patientId)} />
              <Action title="یادداشت جدید" onPress={() => go('یادداشت جلسه', session.patientId)} />
              {session.date <= today && !closed(session) && session.status !== 'انجام شده' && (
                <Action
                  title={session.status === 'در حال برگزاری' ? 'پایان جلسه' : 'شروع جلسه'}
                  onPress={() =>
                    persist({
                      ...db,
                      appointments: db.appointments.map((a) =>
                        a.id === id
                          ? {
                              ...a,
                              status: a.status === 'در حال برگزاری' ? 'انجام شده' : 'در حال برگزاری',
                            }
                          : a,
                      ),
                    })
                  }
                />
              )}
            </Card>
          )}
          {page === 'پیگیری‌ها' &&
            db.feedback.map((f) => (
              <Item
                key={f.id}
                title={f.title}
                detail={name(f.patientId) + ' · ' + (f.read ? 'بررسی شده' : 'نیاز به بررسی')}
                action={() => go('پیام', f.id)}
              />
            ))}
          {page === 'پیام' && message && (
            <Card>
              <Label bold>{message.title}</Label>
              <Label>{message.body}</Label>
              <Label size={13}>
                {message.sender} · {dateText(message.date)}
              </Label>
              {message.reply && <Label>{message.reply}</Label>}
              <Field title="پاسخ درمانگر" value={text} multiline onChangeText={write} />
              <Action
                primary
                title="ثبت پاسخ روی دستگاه"
                disabled={!text.trim()}
                onPress={() =>
                  persist(
                    {
                      ...db,
                      feedback: db.feedback.map((f) =>
                        f.id === id
                          ? {
                              ...f,
                              reply: [f.reply, text.trim()].filter(Boolean).join('\n'),
                              read: true,
                            }
                          : f,
                      ),
                    },
                    () => write(''),
                  )
                }
              />
              {!message.read && (
                <Action
                  title="علامت‌گذاری به‌عنوان بررسی‌شده"
                  onPress={() =>
                    persist({
                      ...db,
                      feedback: db.feedback.map((f) => (f.id === id ? { ...f, read: true } : f)),
                    })
                  }
                />
              )}
            </Card>
          )}
        </ScrollView>
        {top && (
          <View
            style={[
              s.row,
              {
                gap: 0,
                backgroundColor: 'white',
                paddingVertical: 7,
                borderTopWidth: 1,
                borderColor: color.line,
              },
            ]}
          >
            {tabs.map((t, i) => (
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: page === t }}
                key={t}
                onPress={() => navigate([{ page: t }])}
                style={{ flex: 1, alignItems: 'center', gap: 2 }}
              >
                <View
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 4,
                    borderRadius: 15,
                    backgroundColor: t === 'افزودن' ? color.accent : page === t ? color.mint : 'white',
                  }}
                >
                  <Image
                    style={{
                      width: 21,
                      height: 21,
                      tintColor: t === 'افزودن' ? 'white' : page === t ? color.accent : color.muted,
                    }}
                    source={icons[i]}
                  />
                </View>
                <Label size={12} bold={page === t}>
                  {t}
                </Label>
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </KeyboardAvoidingView>
  )
}
