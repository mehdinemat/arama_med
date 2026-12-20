import React, { useState } from 'react'
import { View } from 'react-native'
import type { Appointment, DB, Patient, Plan } from '@arama/types'
import { categories, monthsOf } from '@arama/services/patients'
import { freeSlots, conflict } from '@arama/services/calendar'
import { matchesAge, task, planError, savePlan } from '@arama/services/plans'
import { addDays, dateText, days, en, fa, today, uid } from '@arama/utils'
import { Action, Card, Field, Label, s } from './ui'
type Props = { db: DB; onSave: (db: DB, id?: string) => void }
export function PatientForm({ db, onSave }: Props) {
  const [name, setName] = useState(''),
    [age, setAge] = useState(''),
    [unit, setUnit] = useState<'ماه' | 'سال'>('سال'),
    [clinic, setClinic] = useState('private'),
    [category, choose] = useState(categories[0])
  const valid =
    !!name.trim() && /^\d{1,3}$/.test(en(age)) && Number(en(age)) <= (unit === 'سال' ? 120 : 999)
  return (
    <Card>
      <Field title="نام و نام خانوادگی" value={name} onChangeText={setName} />
      <Field title="سن" value={age} keyboardType="numeric" onChangeText={setAge} />
      <View style={s.wrap}>
        {(['سال', 'ماه'] as const).map((u) => (
          <Action key={u} title={u} primary={unit === u} onPress={() => setUnit(u)} />
        ))}
      </View>
      <Label bold>مرکز</Label>
      {db.clinics.map((c) => (
        <Action key={c.id} title={c.name} primary={c.id === clinic} onPress={() => setClinic(c.id)} />
      ))}
      <Label bold>حوزهٔ درمان</Label>
      <View style={s.wrap}>
        {categories.map((c) => (
          <Action key={c} title={c} primary={category === c} onPress={() => choose(c)} />
        ))}
      </View>
      <Action
        title="ثبت مراجع"
        primary
        disabled={!valid}
        onPress={() => {
          const patient: Patient = {
            id: uid(),
            name: name.trim(),
            age: Number(en(age)),
            unit,
            clinicId: clinic,
            category,
            phone: '',
          }
          onSave({ ...db, patients: [...db.patients, patient] }, patient.id)
        }}
      />
    </Card>
  )
}
export function PlanForm({ db, person, onSave }: Props & { person: Patient }) {
  const [title, rename] = useState(''),
    [goal, setGoal] = useState(''),
    [ids, select] = useState<string[]>([]),
    [week, schedule] = useState<number[]>([0, 2, 4]),
    [weeks, length] = useState(2)
  const eligible = db.exercises.filter((e) => matchesAge(e, monthsOf(person)))
  const plan: Plan = {
    id: '',
    title: title.trim(),
    goal: goal.trim(),
    patientId: person.id,
    status: 'active',
    start: today,
    end: addDays(today, weeks * 7 - 1),
    items: eligible.filter((e) => ids.includes(e.id)).map((e) => task(e, week)),
  }
  const problem = [1, 2, 3].map((step) => planError(plan, step, db.patients)).find(Boolean)
  return (
    <Card>
      <Label bold>{person.name}</Label>
      <Field title="عنوان برنامه" value={title} onChangeText={rename} />
      <Field title="هدف درمانی" multiline value={goal} onChangeText={setGoal} />
      <Label bold>تمرین‌های مناسب سن مراجع</Label>
      {eligible.map((e) => (
        <Action
          key={e.id}
          title={e.title + ' · ' + fa(e.duration) + ' دقیقه'}
          primary={ids.includes(e.id)}
          onPress={() => select(ids.includes(e.id) ? ids.filter((i) => i !== e.id) : [...ids, e.id])}
        />
      ))}
      <Label bold>روزهای تمرین</Label>
      <View style={s.wrap}>
        {days.map((d, i) => (
          <Action
            key={d}
            title={d}
            primary={week.includes(i)}
            onPress={() => schedule(week.includes(i) ? week.filter((n) => n !== i) : [...week, i])}
          />
        ))}
      </View>
      <Label bold>مدت برنامه</Label>
      <View style={s.wrap}>
        {[1, 2, 4].map((w) => (
          <Action key={w} title={fa(w) + ' هفته'} primary={weeks === w} onPress={() => length(w)} />
        ))}
      </View>
      {problem && <Label size={13}>{problem}</Label>}
      <Action
        title="ثبت برنامه"
        primary
        disabled={!!problem}
        onPress={() =>
          onSave({ ...db, plans: savePlan(db.plans, { ...plan, id: uid() }, false).plans })
        }
      />
    </Card>
  )
}
export function Booking({ db, person, onSave }: Props & { person: Patient }) {
  const clinic = db.clinics.find((c) => c.id === person.clinicId)!
  const [day, setDay] = useState(today),
    [time, setTime] = useState(''),
    [duration, setDuration] = useState(45)
  const choices = freeSlots(db, clinic.id, day, duration)
  const visit: Appointment = {
    id: '',
    patientId: person.id,
    clinicId: clinic.id,
    date: day,
    time,
    duration,
    status: 'زمان‌بندی شده',
    location: clinic.name,
    visit: 'حضوری',
  }
  return (
    <Card>
      <Label bold>
        {person.name} · {clinic.name}
      </Label>
      <View style={s.wrap}>
        <Action
          title="روز قبل"
          disabled={day <= today}
          onPress={() => {
            setDay(addDays(day, -1))
            setTime('')
          }}
        />
        <Action
          title="روز بعد"
          onPress={() => {
            setDay(addDays(day, 1))
            setTime('')
          }}
        />
      </View>
      <Label>{dateText(day, true)}</Label>
      <View style={s.wrap}>
        {[30, 45, 60].map((n) => (
          <Action
            key={n}
            title={fa(n) + ' دقیقه'}
            primary={duration === n}
            onPress={() => {
              setDuration(n)
              setTime('')
            }}
          />
        ))}
      </View>
      <Label bold>زمان‌های آزاد</Label>
      <View style={s.wrap}>
        {choices.map((t) => (
          <Action key={t} title={fa(t)} primary={t === time} onPress={() => setTime(t)} />
        ))}
      </View>
      {!choices.length && <Label>برای این روز زمانی آزاد نیست.</Label>}
      <Action
        primary
        title={clinic.canEdit ? 'ثبت جلسه' : 'ثبت درخواست کلینیک'}
        disabled={
          !choices.includes(time) || !!conflict(visit, db) || !(clinic.canEdit || clinic.canRequest)
        }
        onPress={() => {
          const record = { ...visit, id: uid() }
          onSave(
            clinic.canEdit
              ? { ...db, appointments: [...db.appointments, record] }
              : { ...db, bookingRequests: [...db.bookingRequests, record] },
          )
        }}
      />
    </Card>
  )
}
