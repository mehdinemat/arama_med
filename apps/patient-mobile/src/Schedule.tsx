import React, { useState } from 'react'
import { Alert, View } from 'react-native'
import { addDays, dateText, dayIndex, days, en, fa, today } from '@arama/utils'
import type { Appointment, DB } from '@arama/types'
import { activities, type Activity } from './model'
import {
  Button,
  Card,
  Field,
  Icon,
  Round,
  Segments,
  Small,
  Tap,
  Task,
  Txt,
  Visit,
  c,
  media,
  outcomes,
  s,
} from './ui'
type Data = { db: DB; pid: string }
type Plan = Data & {
  date: string
  select: (date: string) => void
  open: (a: Activity) => void
  visit: (a: Appointment) => void
  progress: () => void
}
const jd = (date: string) => Number(en(dateText(date).split(' ')[0]))
function Dot({ visit = false, on = false }) {
  return (
    <View
      style={{
        width: 6,
        height: 6,
        borderRadius: 3,
        backgroundColor: visit ? (on ? '#e1d6ff' : '#9b82cc') : on ? '#c9f6d9' : '#48a98b',
      }}
    />
  )
}
export function Schedule({ db, pid, date, select, open, visit, progress }: Plan) {
  const [month, set] = useState(false)
  const start = addDays(date, month ? 1 - jd(date) : -dayIndex(date))
  const length = month ? ([29, 30, 31].find((i) => jd(addDays(start, i)) === 1) ?? 31) : 7
  const offset = dayIndex(start),
    items = activities(db, pid, date),
    visits = db.appointments.filter((a) => a.patientId === pid)
  const visible = visits.filter((a) => a.date === date).sort((a, b) => a.time.localeCompare(b.time))
  return (
    <>
      <Segments
        labels={['هفته', 'ماه', 'گزارش']}
        selected={Number(month)}
        change={(i) => (i === 2 ? progress() : set(i === 1))}
      />
      <Card>
        <View style={s.between}>
          <Round
            label="قبلی"
            icon="ChevronRight"
            onPress={() => select(addDays(start, month ? -1 : -7))}
          />
          <Txt center bold style={s.grow}>
            {month
              ? dateText(date, true).split(' ').slice(-2).join(' ')
              : dateText(start) + ' تا ' + dateText(addDays(start, 6))}
          </Txt>
          <Round label="بعدی" icon="ChevronLeft" onPress={() => select(addDays(start, length))} />
        </View>
        <View>
          <View style={[s.row, { gap: 0 }]}>
            {days.map((d) => (
              <Txt size={13} center tone={c.muted} style={s.grow} key={d}>
                {d[0]}
              </Txt>
            ))}
          </View>
          {Array.from({ length: Math.ceil((length + offset) / 7) }, (_, week) => (
            <View key={week} style={[s.row, { gap: 1, marginTop: 5 }]}>
              {days.map((day, i) => {
                const idx = week * 7 + i - offset
                if (idx < 0 || idx >= length) return <View style={s.grow} key={day} />
                const d = addDays(start, idx),
                  on = d === date
                return (
                  <Tap
                    key={d}
                    label={dateText(d, true)}
                    selected={on}
                    onPress={() => select(d)}
                    style={[
                      s.grow,
                      s.center,
                      {
                        minHeight: 48,
                        gap: 3,
                        borderRadius: 16,
                        backgroundColor: on ? c.teal : 'transparent',
                        borderColor: d === today && !on ? c.teal : 'transparent',
                        borderWidth: 1,
                      },
                    ]}
                  >
                    <Txt bold tone={on ? 'white' : c.ink}>
                      {fa(jd(d))}
                    </Txt>
                    <View style={[s.row, { gap: 3, height: 7 }]}>
                      {activities(db, pid, d).length > 0 && <Dot on={on} />}
                      {visits.some((v) => v.date === d) && <Dot on={on} visit />}
                    </View>
                  </Tap>
                )
              })}
            </View>
          ))}
        </View>
        <View style={s.row}>
          <View style={[s.row, { gap: 5 }]}>
            <Dot />
            <Small>تمرین</Small>
          </View>
          <View style={[s.row, { gap: 5 }]}>
            <Dot visit />
            <Small>جلسه</Small>
          </View>
          <View style={s.grow} />
          <Button variant="link" title="امروز" onPress={() => select(today)} />
        </View>
      </Card>
      <Txt bold size={16.5}>
        {dateText(date, true)}
      </Txt>
      {visible.map((v) => (
        <Visit key={v.id} a={v} open={visit} />
      ))}
      {items.map((a) => (
        <Task key={a.id} a={a} open={open} />
      ))}
      {!items.length && !visible.length && (
        <Card>
          <Txt center tone={c.muted}>
            برای این روز تمرین یا جلسه‌ای در برنامه نیست.
          </Txt>
        </Card>
      )}
    </>
  )
}
export function Progress({ db, pid, go }: Data & { go: (date: string) => void }) {
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6)),
    items = week.flatMap((d) => activities(db, pid, d)),
    counts = outcomes.map((_, i) => items.filter((a) => a.outcome === i).length)
  return (
    <>
      <Card>
        <Small>۷ روز اخیر · {dateText(week[0])} تا امروز</Small>
        <Txt bold size={18.5}>
          {fa(items.length - counts[5])} گزارش از {fa(items.length)} تمرین
        </Txt>
        <View style={s.row}>
          {week.map((d) => {
            const list = items.filter((a) => a.date === d),
              n = list.filter((a) => a.outcome < 2).length
            return (
              <Tap
                key={d}
                label={dateText(d, true) + '، ' + fa(n) + ' تمرین کامل'}
                onPress={() => go(d)}
                style={[s.grow, { gap: 8 }]}
              >
                <Txt center bold tone={c.muted} size={13}>
                  {fa(n)}
                </Txt>
                <View
                  style={{
                    height: 110,
                    backgroundColor: '#e6f0ea',
                    justifyContent: 'flex-end',
                    borderRadius: 11,
                  }}
                >
                  <View
                    style={{
                      backgroundColor: '#348e79',
                      borderRadius: 11,
                      height: (110 * n) / (list.length || 1),
                    }}
                  />
                </View>
                <Txt center bold tone={c.muted} size={13}>
                  {days[dayIndex(d)][0]}
                </Txt>
              </Tap>
            )
          })}
        </View>
        <Small>تعداد تمرین‌های کامل، مستقل یا با کمک. برای دیدن جزئیات روی هر روز بزن.</Small>
      </Card>
      <Card>
        {counts.map((n, i) => (
          <View style={s.between} key={i}>
            <Txt>{outcomes[i]}</Txt>
            <Txt bold>{fa(n)} تمرین</Txt>
          </View>
        ))}
      </Card>
    </>
  )
}
export function calendar(date: string, time: string, duration: number, daily = false) {
  const [year, month, day] = date.split('-').map(Number),
    [hour, minute] = time.split(':').map(Number)
  const begin = new Date(year, month - 1, day, hour, minute)
  if (daily && begin.getTime() < Date.now()) begin.setDate(day + 1)
  media
    .calendar(daily ? 'زمان تمرین' : 'زمان جلسه', begin.getTime(), duration, daily)
    .catch(() => Alert.alert('تقویم گوشی در دسترس نیست.'))
}
export function Session({
  a,
  db,
  editable,
  request,
}: {
  a: Appointment
  db: DB
  editable: boolean
  request: (value: string) => Promise<boolean>
}) {
  const [body, write] = useState(''),
    [edit, show] = useState(false)
  const previous = db.feedback.find((f) => f.id.startsWith('patient-request:' + a.id + ':'))
  return (
    <>
      <Card>
        <Small>
          {a.clinicId === 'private' ? 'جلسهٔ خصوصی' : db.clinics.find((h) => h.id === a.clinicId)?.name}{' '}
          · {a.status}
        </Small>
        <Txt size={18.5} bold>
          {db.profile.name}
        </Txt>
        <View style={s.row}>
          <Icon name="CalendarDays" />
          <Txt>{dateText(a.date, true)}</Txt>
        </View>
        <View style={s.row}>
          <Icon name="Clock3" />
          <Txt>
            ساعت {fa(a.time)} · {fa(a.duration)} دقیقه
          </Txt>
        </View>
        <View style={s.row}>
          <Icon name="MapPin" />
          <Txt style={s.grow}>
            {a.visit || 'حضوری'} · {a.location}
          </Txt>
        </View>
      </Card>
      {previous && (
        <Card>
          <Txt bold>درخواست ثبت شده</Txt>
          <Txt>{previous.body}</Txt>
          {!!previous.reply && <Txt>{previous.reply}</Txt>}
        </Card>
      )}
      {editable && (
        <>
          <Button
            title="افزودن به تقویم گوشی"
            icon="CalendarPlus"
            onPress={() => calendar(a.date, a.time, a.duration)}
          />
          <Button
            title={edit ? 'انصراف' : 'درخواست تغییر جلسه'}
            variant="secondary"
            onPress={() => show(!edit)}
          />
          {edit && (
            <Card>
              <Field
                multiline
                placeholder="زمان پیشنهادی یا دلیل تغییر"
                value={body}
                onChangeText={write}
              />
              <Small>این درخواست در نسخهٔ نمایشی فقط روی گوشی ذخیره می‌شود.</Small>
              <Button
                icon="Send"
                title="ثبت درخواست"
                disabled={!body.trim()}
                onPress={async () => {
                  if (await request(body.trim())) {
                    write('')
                    show(false)
                  }
                }}
              />
            </Card>
          )}
        </>
      )}
    </>
  )
}
