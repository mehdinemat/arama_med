import React, { useEffect, useRef, useState } from 'react'
import { Alert, AppState, Image, PermissionsAndroid, View } from 'react-native'
import { dateText, en, fa, pad, today, uid } from '@arama/utils'
import type { Patient, Feedback, DB } from '@arama/types'
import type { Preferences } from './model'
import {
  Avatar,
  Button,
  Card,
  Field,
  Icon,
  Round,
  Segments,
  Small,
  Speak,
  Tap,
  Txt,
  c,
  media,
  s,
  silence,
} from './ui'
import { art } from './art'
import { calendar } from './Schedule'
type Update = (patch: Partial<Preferences>, next?: () => void) => void
export function Profile({
  person,
  prefs,
  update,
  people,
  home,
}: {
  person: Patient
  prefs: Preferences
  update: Update
  people: () => void
  home: () => void
}) {
  const modes = ['standard', 'simple', 'child'] as const
  const reminder = prefs.reminder || '17:00'
  return (
    <>
      <Tap style={[s.card, s.row, s.task]} onPress={people}>
        <Avatar n={person.avatar} />
        <View style={s.grow}>
          <Txt bold>{person.name}</Txt>
          <Small>تغییر پروندهٔ نمونه</Small>
        </View>
        <Icon name="UsersRound" color="#7a9288" size={20} />
      </Tap>
      <Card>
        <Txt size={16.5} bold>
          چه کسی نتیجه را ثبت می‌کند؟
        </Txt>
        <Segments
          labels={['خودم', 'همراه بیمار']}
          selected={Number(prefs.caregiver)}
          change={(i) => update({ caregiver: i === 1 })}
        />
        <Txt size={16.5} bold>
          نمایش برنامه
        </Txt>
        <Segments
          labels={['معمولی', 'ساده', 'کودک']}
          selected={modes.indexOf(prefs.mode)}
          change={(i) => update({ mode: modes[i] }, home)}
        />
        <Small>
          حالت ساده هر بار یک تمرین نشان می‌دهد. در حالت کودک، پیام‌ها و حساب پنهان‌اند. برای خروج، قفل
          را بزن.
        </Small>
        {(
          [
            ['large', 'نوشته‌های درشت'],
            ['motion', 'حرکت‌های ملایم'],
            ['garden', 'نمایش باغ آراما'],
          ] as const
        ).map(([key, label]) => (
          <Tap
            style={[s.between, { minHeight: 41 }]}
            key={key}
            selected={prefs[key]}
            onPress={() => update({ [key]: !prefs[key] })}
          >
            <Txt>{label}</Txt>
            <View
              style={{
                width: 47,
                height: 28,
                borderRadius: 20,
                padding: 3,
                backgroundColor: prefs[key] ? c.teal : '#cbd7d1',
                alignItems: prefs[key] ? 'flex-start' : 'flex-end',
              }}
            >
              <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: 'white' }} />
            </View>
          </Tap>
        ))}
      </Card>
      <Card>
        <View style={s.between}>
          <Txt>یادآور روزانه</Txt>
          <Tap
            style={[s.row, { padding: 12, borderWidth: 1, borderRadius: 14, borderColor: '#bdcec6' }]}
            onPress={async () => {
              const [h, m] = reminder.split(':').map(Number)
              const result = await media.chooseTime(h, m).catch(() => null)
              if (result) update({ reminder: result })
            }}
          >
            <Icon name="Clock3" size={18} color={c.ink} />
            <Txt>{fa(reminder)}</Txt>
          </Tap>
        </View>
        <Button
          variant="secondary"
          title="افزودن به تقویم گوشی"
          icon="CalendarPlus"
          onPress={() => calendar(today, reminder, 10, true)}
        />
        <Small>یادآور را در تقویم گوشی ذخیره کن. تغییر یا حذف آن هم از تقویم انجام می‌شود.</Small>
      </Card>
      <Txt size={14} style={s.notice}>
        نسخهٔ آزمایشی آراما با اطلاعات نمونه. اطلاعات فقط روی این دستگاه ذخیره می‌شوند. از ورود اطلاعات
        واقعی پزشکی خودداری کن.
      </Txt>
    </>
  )
}
export function Lock({ unlock }: { unlock: () => void }) {
  const [nums] = useState(() => [5 + Math.floor(Math.random() * 7), 5 + Math.floor(Math.random() * 6)]),
    [answer, write] = useState('')
  return (
    <Card>
      <Txt bold center size={18.5}>
        ویژهٔ بزرگ‌ترها
      </Txt>
      <Txt center tone={c.muted}>
        برای خروج حاصل جمع را بنویس.
      </Txt>
      <Txt center bold size={22}>
        {'\u200e' + fa(nums[0]) + ' + ' + fa(nums[1]) + ' = ؟'}
      </Txt>
      <Field keyboardType="numeric" value={answer} onChangeText={write} placeholder="پاسخ" />
      <Button
        title="خروج از حالت کودک"
        onPress={() =>
          Number(en(answer)) === nums[0] + nums[1]
            ? unlock()
            : Alert.alert('پاسخ درست نیست. دوباره امتحان کن.')
        }
      />
    </Card>
  )
}
function Attachment({ name }: { name: string }) {
  if (name === 'photo')
    return (
      <Image
        style={{ width: 64, height: 58, borderRadius: 16, alignSelf: 'flex-end' }}
        source={art.buttons}
      />
    )
  if (name.startsWith('voice-'))
    return (
      <View style={s.row}>
        <Speak name={name} label="شنیدن پیام صوتی" />
        <Txt>پیام صوتی</Txt>
      </View>
    )
  if (name.startsWith('content://'))
    return (
      <Button
        icon="Paperclip"
        variant="link"
        title="باز کردن پیوست"
        onPress={() => media.open(name).catch(() => Alert.alert('پیوست در دسترس نیست.'))}
      />
    )
  return null
}
export function Messages({
  db,
  pid,
  topic,
  sender,
  commit,
}: {
  db: DB
  pid: string
  topic: string
  sender: string
  commit: (db: DB) => Promise<boolean>
}) {
  const [body, write] = useState(''),
    [file, attach] = useState(''),
    [recording, setRec] = useState(false),
    [busy, wait] = useState(false)
  const live = useRef(true),
    draft = useRef('')
  const items = db.feedback.filter(
    (f) => f.patientId === pid && ['message', 'feedback', 'missed'].includes(f.kind),
  )
  const notes = db.notes.filter((n) => n.patientId === pid && n.shared)
  useEffect(() => {
    live.current = true
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') setRec(false)
    })
    return () => {
      live.current = false
      sub.remove()
      media.cancelRecording()
      if (draft.current) media.discard(draft.current)
    }
  }, [])
  function replace(value: string) {
    silence()
    if (draft.current) media.discard(draft.current)
    draft.current = value.startsWith('voice-') ? value : ''
    attach(value)
  }
  async function record() {
    wait(true)
    try {
      silence()
      if (recording) {
        const name = await media.finishRecording()
        if (live.current) replace(name)
        else media.discard(name)
        setRec(false)
      } else {
        const status = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO)
        if (!live.current) return
        if (status !== 'granted') {
          Alert.alert('برای ضبط پیام، اجازهٔ میکروفن لازم است.')
          return
        }
        await media.record()
        if (live.current) setRec(true)
        else media.cancelRecording()
      }
    } catch {
      setRec(false)
      Alert.alert('ضبط انجام نشد. می‌توانی فایل صدا را پیوست کنی.')
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    if (!recording) return
    const t = setTimeout(record, 60000)
    return () => clearTimeout(t)
  }, [recording])
  async function send() {
    wait(true)
    silence()
    const now = new Date()
    const msg: Feedback = {
      id: uid(),
      patientId: pid,
      kind: 'message',
      date: today,
      time: pad(now.getHours()) + ':' + pad(now.getMinutes()),
      title: topic || 'پیام ' + sender,
      body: body.trim(),
      sender,
      read: false,
      media: file || undefined,
    }
    if (await commit({ ...db, feedback: [msg, ...db.feedback] })) {
      draft.current = ''
      write('')
      attach('')
    }
    wait(false)
  }
  return (
    <>
      <View style={s.row}>
        <Avatar n={0} />
        <View style={s.grow}>
          <Txt bold>{db.profile.name}</Txt>
          <Small>کاردرمانگر · گفت‌وگوی آزمایشی روی این دستگاه</Small>
        </View>
      </View>
      <Card>
        {!!topic && <Txt bold>{topic}</Txt>}
        <Field multiline value={body} placeholder="برای درمانگرت بنویس…" onChangeText={write} />
        {!!file && (
          <View style={s.between}>
            <Attachment name={file} />
            <Round label="حذف پیوست" icon="X" onPress={() => replace('')} />
          </View>
        )}
        {recording && <Txt tone="#9a5237">در حال ضبط صدا · برای پایان، مربع را بزن</Txt>}
        <View style={s.row}>
          <Round
            label={recording ? 'توقف ضبط' : 'ضبط پیام صوتی'}
            icon={recording ? 'Square' : 'Mic'}
            active={recording}
            disabled={busy}
            onPress={record}
          />
          <Round
            label="افزودن پیوست"
            icon="Paperclip"
            disabled={busy || recording}
            onPress={async () => {
              try {
                const chosen = await media.attach()
                if (chosen && live.current) replace(chosen.uri)
              } catch {
                Alert.alert('پیوست باز نشد.')
              }
            }}
          />
          <Button
            title="ثبت پیام"
            icon="Send"
            style={s.grow}
            disabled={busy || recording || (!body.trim() && !file)}
            onPress={send}
          />
        </View>
      </Card>
      {notes.map((n) => (
        <Card key={n.id}>
          <Small>یادداشت درمانگر · {dateText(n.date)}</Small>
          <Txt>{n.body}</Txt>
        </Card>
      ))}
      {items.map((f) => (
        <Card key={f.id}>
          <Small>
            {f.title} · {f.date === today ? 'امروز' : dateText(f.date)}
            {f.time ? '، ' + fa(f.time) : ''}
          </Small>
          {!!f.body && <Txt>{f.body}</Txt>}
          {!!f.media && <Attachment name={f.media} />}
          {!!f.reply && (
            <View style={[s.notice, s.stack, { backgroundColor: c.mint }]}>
              <Txt bold>پاسخ {db.profile.name}</Txt>
              <Txt>{f.reply}</Txt>
            </View>
          )}
        </Card>
      ))}
    </>
  )
}
