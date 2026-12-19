import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Archive,
  ArchiveRestore,
  CalendarDays,
  CalendarPlus,
  ChartNoAxesCombined,
  Check,
  ChevronLeft,
  ClipboardList,
  Download,
  Ellipsis,
  List,
  EyeOff,
  FilePlus2,
  FileText,
  FolderOpen,
  Goal,
  LockKeyhole,
  MessageCircle,
  NotebookPen,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  UserRound,
  UserRoundPlus,
  UsersRound,
  X,
} from 'lucide-react'
import {
  Avatar,
  Badge,
  Button,
  Chips,
  DateField,
  Empty,
  Field,
  Footer,
  Header,
  IconButton,
  Input,
  Panel,
  Row,
  Section,
  Segment,
  Select,
  Sheet,
  Switch,
  Textarea,
} from '../components'
import { useApp } from '../hooks/useApp'
import {
  activePlan,
  adherence,
  ageMonths,
  categories,
  exportRows,
  monthsOf,
  nextAppointment,
  outcomeLabels,
  reportRows,
  searchKey,
  stats,
} from '@arama/services/patients'
import type { Note, Report, PatientFile } from '@arama/services/patients'
import { futureReminder } from '@arama/services/followups'
import { saveMedia, loadMedia } from '@arama/services/plans'
import type { Patient, Plan, Appointment } from '@arama/types'
import { fa, en, today, dateText, dayIndex, days, addDays, jalali, uid, patientName } from '@arama/utils'
import './patients.css'

const options = (data: string[][]) => data.map(([value, label]) => ({ value, label }))
const ageLabel = (p: Patient) => fa(p.age) + ' ' + p.unit
const textDate = (d: string) => (d === today ? 'امروز' : d === addDays(today, 1) ? 'فردا' : dateText(d))
const appointmentText = (a: Appointment) => textDate(a.date) + '، ساعت ' + fa(a.time)
const newest = <T extends { date: string }>(a: T, b: T) => b.date.localeCompare(a.date)
const isLive = (p: Plan) => p.status === 'active' && p.end >= today
const planLabel = (p: Plan) =>
  p.status === 'draft'
    ? 'پیش‌نویس'
    : !isLive(p)
      ? 'پایان‌یافته'
      : p.start > today
        ? 'آینده'
        : p.end <= addDays(today, 3)
          ? 'نیاز به تمدید'
          : 'فعال'
const planTone = (p: Plan) =>
  p.status === 'draft'
    ? 'purple'
    : !isLive(p)
      ? 'gray'
      : p.start > today
        ? 'blue'
        : p.end <= addDays(today, 3)
          ? 'amber'
          : 'teal'

export default function Patients() {
  const { db, route } = useApp()
  if (route.name === 'patients') return <PatientList />
  if (db.settings.hidden)
    return (
      <>
        <Header title="اطلاعات مراجع" />
        <main className="content">
          <Empty
            icon={EyeOff}
            title="اطلاعات مراجعان پنهان است"
            text="برای دسترسی به پرونده، حالت پنهان را در تنظیمات حریم خصوصی خاموش کنید."
            action={<OpenSettings />}
          />
        </main>
      </>
    )
  if (route.name === 'patientForm') return <PatientForm />
  if (route.name === 'noteForm') return <NoteForm />
  if (route.name === 'reports' && route.mode === 'summary') return <WeeklySummary />
  if (route.name === 'reports' || route.name === 'progress') return <Reports />
  const p = db.patients.find((p) => p.id === route.id)
  if (!p)
    return (
      <>
        <Header title="پرونده" />
        <Empty icon={UserRound} title="پرونده پیدا نشد" />
      </>
    )
  return <Profile p={p} />
}

function OpenSettings() {
  const { go } = useApp()
  return (
    <Button variant="secondary" onClick={() => go('settings')}>
      تنظیمات
    </Button>
  )
}

const cleanFilters = {
  clinic: 'all',
  category: '',
  min: '',
  max: '',
  unit: 'سال',
  attention: false,
  plan: '',
}
function PatientList() {
  const { db, go } = useApp()
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState('active')
  const [filters, setFilters] = useState({ ...cleanFilters, clinic: db.workspace })
  const [draft, setDraft] = useState(filters)
  const [error, setError] = useState('')
  const [open, setOpen] = useState(false)
  const hidden = db.settings.hidden
  const needsFollowup = (id: string) =>
    db.feedback.some((f) => f.patientId === id && !f.read && !futureReminder(f))
  const plansFor = (id: string) => db.plans.filter((p) => p.patientId === id && p.status !== 'template')
  const planFor = (id: string) =>
    plansFor(id).find(activePlan) || plansFor(id).find(isLive) || plansFor(id)[0]
  const matches = (p: Patient) => {
    if (
      !hidden &&
      query.trim() &&
      !searchKey([p.name, p.phone, p.caregiver, p.caregiverPhone].join(' ')).includes(
        searchKey(en(query)),
      )
    )
      return false
    if (filters.clinic !== 'all' && p.clinicId !== filters.clinic) return false
    if (filters.category && p.category !== filters.category) return false
    const age = filters.unit === 'ماه' ? monthsOf(p) : Math.floor(monthsOf(p) / 12)
    if ((filters.min && Number(filters.min) > age) || (filters.max && Number(filters.max) < age))
      return false
    if (filters.attention && !needsFollowup(p.id)) return false
    if (filters.plan && (filters.plan === 'active') !== plansFor(p.id).some(activePlan)) return false
    return true
  }
  const all = db.patients.filter(matches)
  const list = all.filter((p) => Boolean(p.archived) === (tab === 'archived'))
  const changed =
    filters.clinic !== 'all' ||
    filters.category ||
    filters.max ||
    filters.min ||
    filters.attention ||
    filters.plan
  const reset = () => {
    setQuery('')
    setFilters(cleanFilters)
  }
  const apply = () => {
    if ((draft.min && !/^\d+$/.test(draft.min)) || (draft.max && !/^\d+$/.test(draft.max)))
      return setError('سن را با عدد صحیح وارد کنید.')
    if (draft.max && Number(draft.max) < Number(draft.min))
      return setError('حداکثر سن باید از حداقل سن کمتر نباشد.')
    setFilters(draft)
    setOpen(false)
  }
  return (
    <>
      <Header
        title="مراجعان"
        back={false}
        action={
          <IconButton
            icon={UserRoundPlus}
            label="افزودن مراجع"
            className="pt-plus"
            onClick={() => go('patientForm')}
          />
        }
      />
      <main className="content stack pt-list">
        {hidden ? (
          <Panel>
            <div className="row small">
              <EyeOff size={18} />
              <span className="grow">اطلاعات پنهان است</span>
              <OpenSettings />
            </div>
          </Panel>
        ) : (
          <div className="row">
            <div className="pt-search grow">
              <Search size={19} />
              <Input
                aria-label="جست‌وجوی مراجعان"
                placeholder="جست‌وجوی نام یا شماره تماس"
                value={query}
                onChange={(e) => setQuery(fa(e.target.value))}
              />
              {query && <IconButton icon={X} label="پاک کردن جست‌وجو" onClick={() => setQuery('')} />}
            </div>
            <IconButton
              icon={SlidersHorizontal}
              label="فیلتر مراجعان"
              className={changed ? 'pt-plus' : 'pt-filter'}
              onClick={() => {
                setDraft(filters)
                setError('')
                setOpen(true)
              }}
            />
          </div>
        )}
        <Segment
          options={options([
            ['active', 'فعال' + '  (' + fa(all.filter((p) => !p.archived).length) + ')'],
            ['archived', 'بایگانی' + '  (' + fa(all.filter((p) => p.archived).length) + ')'],
          ])}
          value={tab}
          onChange={setTab}
        />
        {changed && (
          <div className="between small">
            <span>
              {[
                db.clinics.find((c) => c.id === filters.clinic)?.name,
                filters.category,
                filters.attention ? 'نیاز به پیگیری' : '',
                filters.plan && (filters.plan === 'active' ? 'برنامهٔ فعال' : 'بدون برنامهٔ فعال'),
                filters.min || filters.max ? 'محدودیت سنی' : '',
              ]
                .filter(Boolean)
                .join(' • ')}
            </span>
            <button className="link" onClick={reset}>
              حذف فیلترها
            </button>
          </div>
        )}
        {list.length === 0 ? (
          <Empty
            icon={UsersRound}
            title={
              query || changed
                ? 'نتیجه‌ای پیدا نشد'
                : tab === 'active'
                  ? 'هنوز مراجعی ثبت نشده'
                  : 'بایگانی خالی است'
            }
            text={query || changed ? 'نام دیگری را جست‌وجو کنید یا فیلترها را تغییر دهید.' : ''}
            action={
              query || changed ? (
                <Button onClick={reset} variant="secondary">
                  نمایش همه
                </Button>
              ) : (
                <Button onClick={() => go('patientForm')} icon={UserRoundPlus}>
                  افزودن مراجع
                </Button>
              )
            }
          />
        ) : (
          <div className="pt-people">
            {list.map((p) => {
              const plan = planFor(p.id),
                appt = nextAppointment(db.appointments, p.id)
              return (
                <button key={p.id} className="pt-person" onClick={() => go('patient', { id: p.id })}>
                  <div className="pt-avatar">
                    <Avatar patient={p} size={48} />
                  </div>
                  <div className="grow">
                    <div className="row pt-person-title">
                      <b>{patientName(p, hidden)}</b>
                      {!hidden && <span className="muted">{ageLabel(p)}</span>}
                    </div>
                    {!hidden && <div className="muted pt-caption">{p.category}</div>}
                    {!hidden && (
                      <div className="row pt-next">
                        <CalendarDays size={14} />
                        {appt ? appointmentText(appt) : 'بدون جلسهٔ پیش رو'}
                      </div>
                    )}
                  </div>
                  {!hidden && (
                    <div className="pt-side">
                      {plan ? (
                        <Badge tone={planTone(plan)}>
                          {planLabel(plan) === 'فعال' ? 'برنامهٔ فعال' : planLabel(plan)}
                        </Badge>
                      ) : (
                        <Badge tone="gray">بدون برنامه</Badge>
                      )}
                      {needsFollowup(p.id) ? (
                        <span className="pt-attention">نیاز به پیگیری</span>
                      ) : (
                        <span className="muted">
                          {db.clinics
                            .find((c) => c.id === p.clinicId)
                            ?.name.replace('کلینیک توان‌بخشی ', '')
                            .replace('کلینیک ', '')}
                        </span>
                      )}
                    </div>
                  )}
                  <ChevronLeft size={16} />
                </button>
              )
            })}
          </div>
        )}
      </main>
      <Sheet title="فیلتر مراجعان" open={open} onClose={() => setOpen(false)}>
        <div className="stack">
          <Field label="مرکز همکاری">
            <Select
              value={draft.clinic}
              onChange={(e) => setDraft({ ...draft, clinic: e.target.value })}
            >
              <option value="all">همهٔ مراکز و مراجعان شخصی</option>
              {db.clinics.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="حوزهٔ درمان">
            <Select
              value={draft.category}
              onChange={(e) => setDraft({ ...draft, category: e.target.value })}
            >
              <option value="">همهٔ حوزه‌ها</option>
              {[...new Set([...categories, ...db.patients.map((p) => p.category)])]
                .filter(Boolean)
                .map((c) => (
                  <option key={c}>{c}</option>
                ))}
            </Select>
          </Field>
          <div className="pt-bounds">
            <Field label="حداقل سن">
              <Input
                inputMode="numeric"
                placeholder="۰"
                value={fa(draft.min)}
                onChange={(e) => setDraft({ ...draft, min: en(e.target.value) })}
              />
            </Field>
            <Field label="حداکثر سن">
              <Input
                inputMode="numeric"
                placeholder="همه"
                value={fa(draft.max)}
                onChange={(e) => setDraft({ ...draft, max: en(e.target.value) })}
              />
            </Field>
            <Field label="واحد">
              <Select value={draft.unit} onChange={(e) => setDraft({ ...draft, unit: e.target.value })}>
                <option>سال</option>
                <option>ماه</option>
              </Select>
            </Field>
          </div>
          {error && (
            <p className="pt-error" role="alert">
              {error}
            </p>
          )}
          <Field label="برنامهٔ درمانی">
            <Select value={draft.plan} onChange={(e) => setDraft({ ...draft, plan: e.target.value })}>
              <option value="">همهٔ وضعیت‌ها</option>
              <option value="active">دارای برنامهٔ فعال</option>
              <option value="none">بدون برنامهٔ فعال</option>
            </Select>
          </Field>
          <Switch
            label="فقط نیازمند پیگیری"
            checked={draft.attention}
            onChange={(attention) => setDraft({ ...draft, attention })}
          />
          <div className="row">
            <Button className="grow" onClick={apply}>
              اعمال فیلتر
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setDraft(cleanFilters)
                setError('')
              }}
            >
              پاک کردن
            </Button>
          </div>
        </div>
      </Sheet>
    </>
  )
}

function PatientForm() {
  const { db, route, update, back, replace, toast, confirm } = useApp()
  const existing = db.patients.find((p) => p.id === route.id)
  const [p, setP] = useState<Patient>(
    () =>
      existing || {
        id: uid(),
        name: '',
        age: 0,
        unit: 'سال',
        gender: '',
        clinicId: db.workspace === 'all' ? 'private' : db.workspace,
        phone: '',
        category: '',
      },
  )
  const [age, setAge] = useState(existing ? String(existing.age) : '')
  const [birth, setBirth] = useState(Boolean(existing?.dob))
  const [care, setCare] = useState(Boolean(p.caregiver || p.caregiverPhone))
  const [step, setStep] = useState(0)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const patch = (changes: Partial<Patient>) => {
    setErrors({})
    setP((prev) => ({ ...prev, ...changes }))
  }
  const main = useRef<HTMLElement>(null)
  const stepTo = (s: number) => {
    setStep(s)
    setErrors({})
    main.current?.closest('.screen')?.scrollTo({ top: 0 })
  }
  const goBack = () => {
    if (step > 0) return stepTo(step - 1)
    if (existing ? existing !== p || age !== String(p.age) : p.name || age || p.dob)
      confirm('خروج از فرم؟', 'تغییرات ذخیره نشده از دست می‌رود.', back, true)
    else back()
  }
  const months = birth ? ageMonths(p.dob || '') : Number(age) * (p.unit === 'ماه' ? 1 : 12)
  const actual = birth
    ? {
        age: months < 24 ? months : Math.floor(months / 12),
        unit: (months < 24 ? 'ماه' : 'سال') as Patient['unit'],
      }
    : { age: Number(age), unit: p.unit, dob: '' }
  const submit = () => {
    const e: Record<string, string> = {}
    if (step === 0) {
      if (p.name.trim().length < 2 || !/[\p{L}]/u.test(p.name)) e.name = 'نام مراجع را وارد کنید.'
      if (birth && (!p.dob || p.dob > today || !Number.isFinite(months) || months > 1451))
        e.age = 'تاریخ تولد معتبر نیست.'
      if (!birth && (!/^\d+$/.test(age) || months > 1451 || (months === 0 && p.unit === 'سال')))
        e.age = 'سن را تا ۱۲۰ سال وارد کنید. برای نوزاد از ماه استفاده کنید.'
      if (Object.keys(e).length) return setErrors(e)
      if (!p.caregiver && !p.caregiverPhone && months < 216) setCare(true)
      patch(actual)
      return stepTo(1)
    }
    if (step === 1) {
      const valid = (s: string) => /^0\d{10}$/.test(s)
      if (p.phone && !valid(p.phone)) e.phone = 'شمارهٔ ۱۱ رقمی را با صفر وارد کنید.'
      if (care && p.caregiverPhone && !valid(p.caregiverPhone))
        e.guardian = 'شمارهٔ ۱۱ رقمی را با صفر وارد کنید.'
      if (care && p.caregiverPhone && !p.caregiver?.trim()) e.caregiver = 'نام همراه را بنویسید.'
      if (Object.keys(e).length) return setErrors(e)
      return stepTo(2)
    }
    if (!p.category) return setErrors({ category: 'حوزهٔ درمان را انتخاب کنید.' })
    const record = {
      ...p,
      name: p.name.trim(),
      caregiver: care ? p.caregiver : '',
      caregiverPhone: care ? p.caregiverPhone : '',
    }
    update({
      patients: existing
        ? db.patients.map((prev) => (prev.id === p.id ? record : prev))
        : [record, ...db.patients],
    })
    if (existing) back()
    else replace('patient', { id: p.id })
    toast(existing ? 'تغییرات ذخیره شد' : 'پروندهٔ مراجع ساخته شد')
  }
  return (
    <>
      <Header title={existing ? 'ویرایش پرونده' : 'افزودن مراجع'} back={goBack} />
      <main ref={main} className="content stack">
        <div className="pt-stepper" aria-label={'مرحلهٔ ' + fa(step + 1) + ' از ۳'}>
          {['مشخصات', 'ارتباط', 'درمان'].map((name, i) => (
            <button
              key={name}
              disabled={i >= step}
              className={i <= step ? 'pt-reached' : ''}
              aria-current={i === step ? 'step' : undefined}
              onClick={() => stepTo(i)}
            >
              <span>{i < step ? <Check size={15} /> : fa(i + 1)}</span>
              {name}
            </button>
          ))}
        </div>
        {step === 0 && (
          <>
            <h2>مشخصات فردی</h2>
            <Field label="نام و نام خانوادگی" error={errors.name}>
              <Input
                value={p.name}
                maxLength={75}
                placeholder="مثلاً سارا بهرامی"
                onChange={(e) => patch({ name: fa(e.target.value) })}
              />
            </Field>
            <Field label="جنسیت" hint="اختیاری">
              <Segment
                options={options([
                  ['', 'مشخص نیست'],
                  ['زن', 'زن'],
                  ['مرد', 'مرد'],
                ])}
                value={p.gender || ''}
                onChange={(gender) => patch({ gender })}
              />
            </Field>
            <div className="between">
              <h3>سن مراجع</h3>
              <button
                className="link"
                onClick={() => {
                  setBirth(!birth)
                  setErrors({})
                }}
              >
                {birth ? 'ورود سن' : 'ورود تاریخ تولد'}
              </button>
            </div>
            {birth ? (
              <>
                <DateField
                  label="تاریخ تولد"
                  value={p.dob || ''}
                  onChange={(dob) => patch({ dob })}
                  error={errors.age}
                />
                {p.dob && months >= 0 && months <= 1451 && (
                  <p className="muted">
                    سن کنونی · {fa(actual.age)} {actual.unit}
                  </p>
                )}
              </>
            ) : (
              <>
                <div className="grid2">
                  <Field label="سن">
                    <Input
                      inputMode="numeric"
                      value={fa(age)}
                      placeholder="مثلاً ۸"
                      maxLength={4}
                      onChange={(e) => {
                        setAge(en(e.target.value))
                        setErrors({})
                      }}
                    />
                  </Field>
                  <Field label="واحد سن">
                    <Segment
                      options={options([
                        ['سال', 'سال'],
                        ['ماه', 'ماه'],
                      ])}
                      value={p.unit}
                      onChange={(unit) => patch({ unit: unit as Patient['unit'] })}
                    />
                  </Field>
                </div>
                {errors.age && (
                  <p role="alert" className="pt-error">
                    {errors.age}
                  </p>
                )}
              </>
            )}
          </>
        )}
        {step === 1 && (
          <>
            <h2>راه‌های ارتباطی</h2>
            <Field label="مرکز همکاری">
              <Select value={p.clinicId} onChange={(e) => patch({ clinicId: e.target.value })}>
                {db.clinics.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label="شماره تماس اصلی"
              hint="اختیاری، همراه یا ثابت با پیش‌شماره"
              error={errors.phone}
            >
              <Input
                dir="ltr"
                inputMode="tel"
                value={fa(p.phone)}
                placeholder="۰۹۰۰۰۰۰۰۰۰۰"
                onChange={(e) => patch({ phone: en(e.target.value).replace(/[ -]/g, '') })}
              />
            </Field>
            <Switch
              checked={care}
              onChange={setCare}
              label="ثبت سرپرست یا مراقب"
              hint="برای ارتباط با والدین یا همراه مراجع"
            />
            {care && (
              <>
                <Field label="نام و نسبت همراه" error={errors.caregiver}>
                  <Input
                    placeholder="مثلاً مهسا بهرامی، مادر"
                    value={p.caregiver || ''}
                    maxLength={100}
                    onChange={(e) => patch({ caregiver: fa(e.target.value) })}
                  />
                </Field>
                <Field
                  label="شماره تماس همراه"
                  hint="اگر با شمارهٔ اصلی متفاوت است"
                  error={errors.guardian}
                >
                  <Input
                    dir="ltr"
                    inputMode="tel"
                    value={fa(p.caregiverPhone || '')}
                    onChange={(e) => patch({ caregiverPhone: en(e.target.value).replace(/[ -]/g, '') })}
                  />
                </Field>
              </>
            )}
          </>
        )}
        {step === 2 && (
          <>
            <h2>پروندهٔ درمانی</h2>
            <Field label="حوزهٔ درمان" error={errors.category}>
              <Select value={p.category} onChange={(e) => patch({ category: e.target.value })}>
                <option value="">انتخاب کنید</option>
                {[...new Set([...(db.profile.categories || []), ...categories, p.category])]
                  .filter(Boolean)
                  .map((c) => (
                    <option key={c}>{c}</option>
                  ))}
              </Select>
            </Field>
            <Field label="هدف‌های درمان" hint="اختیاری، هر هدف را در یک سطر بنویسید">
              <Textarea
                value={p.goals || ''}
                maxLength={1200}
                placeholder="مثلاً پوشیدن مستقل لباس"
                onChange={(e) => patch({ goals: fa(e.target.value) })}
              />
            </Field>
            <Field label="ارزیابی اولیه" hint="اختیاری">
              <Textarea
                value={p.assessment || ''}
                maxLength={2200}
                placeholder="مشاهده‌های جلسهٔ اول"
                onChange={(e) => patch({ assessment: fa(e.target.value) })}
              />
            </Field>
            <details className="pt-details" open={p.privateNote ? true : undefined}>
              <summary>
                <LockKeyhole size={17} />
                یادداشت خصوصی
              </summary>
              <Field label="فقط برای شما">
                <Textarea
                  value={p.privateNote || ''}
                  maxLength={2200}
                  onChange={(e) => patch({ privateNote: fa(e.target.value) })}
                />
              </Field>
            </details>
          </>
        )}
      </main>
      <Footer>
        <Button full icon={step === 2 ? Check : ChevronLeft} onClick={submit}>
          {step < 2 ? 'ادامه' : existing ? 'ذخیرهٔ تغییرات' : 'ثبت مراجع'}
        </Button>
      </Footer>
    </>
  )
}

const tabs = options([
  ['about', 'اطلاعات کلی'],
  ['plans', 'برنامهٔ درمانی'],
  ['sessions', 'جلسات'],
  ['progress', 'روند پیشرفت'],
  ['exercises', 'تمرین‌ها'],
  ['notes', 'یادداشت‌ها'],
  ['files', 'فایل‌ها'],
])

function Profile({ p }: { p: Patient }) {
  const { db, route, go, toast, confirm, update } = useApp()
  const [tab, setTab] = useState(route.tab || 'about')
  const [menu, setMenu] = useState(false)
  const [sections, showSections] = useState(false)
  const tabsRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const nav = tabsRef.current?.querySelector<HTMLElement>('.chips')
    const active = nav?.querySelector<HTMLElement>('[aria-pressed=true]')
    if (nav && active)
      nav.scrollLeft +=
        active.getBoundingClientRect().left -
        nav.getBoundingClientRect().left -
        (nav.offsetWidth - active.offsetWidth) / 2
  }, [tab])
  const choose = (value: string) => {
    setTab(value)
    showSections(false)
    tabsRef.current?.closest('.screen')?.scrollTo({ top: 0 })
  }
  const patientId = p.id
  const plans = db.plans.filter((plan) => plan.patientId === p.id && plan.status !== 'template')
  const active = plans.filter(activePlan)
  const appt = nextAppointment(db.appointments, p.id)
  const clinic = db.clinics.find((c) => c.id === p.clinicId)
  const messages = db.feedback.filter((f) => f.patientId === p.id).sort(newest)
  const unread = messages.filter((f) => !f.read && !futureReminder(f)).length
  const weekly = adherence(db.reports, p.id)
  const archive = () => {
    setMenu(false)
    confirm(
      p.archived ? 'بازگرداندن پرونده؟' : 'بایگانی پرونده؟',
      p.archived
        ? 'نام مراجع دوباره در فهرست فعال دیده می‌شود.'
        : 'سوابق محفوظ می‌ماند. بایگانی، جلسه‌ها و برنامه‌های قبلی را لغو نمی‌کند.',
      () => {
        update({
          patients: db.patients.map((item) =>
            item.id === p.id ? { ...p, archived: !p.archived } : item,
          ),
        })
        toast(p.archived ? 'پرونده فعال شد' : 'پرونده بایگانی شد')
      },
      !p.archived,
    )
  }
  const createPlan = (
    <Button full icon={Plus} onClick={() => go('planForm', { patientId })}>
      ساخت برنامه درمانی
    </Button>
  )
  return (
    <>
      <Header
        title="پروندهٔ مراجع"
        action={<IconButton icon={Ellipsis} label="گزینه‌های پرونده" onClick={() => setMenu(true)} />}
      />
      <main className="content stack pt-profile">
        <div className="pt-id row">
          <Avatar patient={p} size={62} />
          <div className="grow">
            <h2>{p.name}</h2>
            <p className="muted">
              {ageLabel(p)} · {p.category}
            </p>
            <div className="small row pt-caption">
              <i style={{ backgroundColor: clinic?.color }} />
              {clinic?.name}
            </div>
          </div>
          <IconButton
            icon={Pencil}
            label="ویرایش پرونده"
            onClick={() => go('patientForm', { id: p.id })}
          />
        </div>
        {p.archived ? (
          <div className="between">
            <Badge tone="gray">بایگانی</Badge>
            <Button icon={ArchiveRestore} variant="secondary" onClick={archive}>
              بازگرداندن به فهرست
            </Button>
          </div>
        ) : (
          tab === 'about' &&
          (!active.length ? (
            createPlan
          ) : (
            <div className="grid2 pt-actions">
              <Button icon={CalendarPlus} onClick={() => go('appointmentForm', { patientId })}>
                ثبت جلسه
              </Button>
              <Button
                icon={NotebookPen}
                variant="secondary"
                onClick={() => go('noteForm', { patientId })}
              >
                یادداشت
              </Button>
            </div>
          ))
        )}
        <div className="pt-tabs" ref={tabsRef}>
          <Chips className="underlined" options={tabs} value={tab} onChange={choose} />
          <IconButton label="همهٔ بخش‌های پرونده" icon={List} onClick={() => showSections(true)} />
          <Sheet open={sections} title="بخش‌های پرونده" onClose={() => showSections(false)}>
            <div>
              {tabs.map((t) => (
                <Row
                  key={t.value}
                  title={t.label}
                  onClick={() => choose(t.value)}
                  trailing={tab === t.value ? <Check size={19} /> : undefined}
                />
              ))}
            </div>
          </Sheet>
        </div>
        {tab === 'about' && (
          <>
            {appt ? (
              <Panel className="pt-appointment">
                <Row
                  title="جلسهٔ بعدی"
                  subtitle={appointmentText(appt)}
                  leading={
                    <span className="tile tone-teal">
                      <CalendarDays size={21} />
                    </span>
                  }
                  onClick={() => go('appointment', { id: appt.id })}
                />
              </Panel>
            ) : (
              !p.archived &&
              !active.length && (
                <Button
                  variant="secondary"
                  icon={CalendarPlus}
                  full
                  onClick={() => go('appointmentForm', { patientId })}
                >
                  ثبت جلسه
                </Button>
              )
            )}
            {active.length > 0 && (
              <>
                <Section
                  title="برنامهٔ درمانی"
                  action={
                    <button className="link" onClick={() => setTab('plans')}>
                      همهٔ برنامه‌ها
                    </button>
                  }
                />
                <PlanSummary plan={active[0]} />
              </>
            )}
            <Panel className="pt-rows">
              <Row
                title="روند پیشرفت"
                subtitle={
                  weekly === null
                    ? 'هنوز گزارش هفتگی نداریم'
                    : 'انجام تمرین‌ها در گزارش‌های هفته · ' + fa(weekly) + '٪'
                }
                leading={<ChartNoAxesCombined className="pt-teal" size={21} />}
                onClick={() => setTab('progress')}
              />
              <Row
                title="بازخورد و پیام‌ها"
                subtitle={unread ? fa(unread) + ' مورد بررسی‌نشده' : 'تاریخچهٔ ارتباط با مراجع و همراه'}
                leading={<MessageCircle className="pt-teal" size={21} />}
                onClick={() => go('followups', { patientId })}
              />
            </Panel>
            <Goals p={p} />
            <Panel className="pt-info">
              <h3>مشخصات و راه‌های ارتباطی</h3>
              {[
                ['جنسیت', p.gender],
                ['تاریخ تولد', p.dob && jalali(p.dob)],
                ['شماره تماس', fa(p.phone)],
                ['همراه', p.caregiver],
                ['تماس با همراه', p.caregiverPhone && fa(p.caregiverPhone)],
              ].map(
                ([name, value]) =>
                  value && (
                    <div className="between" key={name}>
                      <span className="muted">{name}</span>
                      <span>{value}</span>
                    </div>
                  ),
              )}
              {!!p.assessment && (
                <>
                  <h3>ارزیابی اولیه</h3>
                  <p>{p.assessment}</p>
                </>
              )}
              <button className="link" onClick={() => go('patientForm', { id: p.id })}>
                ویرایش اطلاعات
              </button>
            </Panel>
          </>
        )}
        {tab === 'plans' && (
          <>
            {!p.archived && createPlan}
            {plans.length ? (
              plans.map((plan) => <PlanSummary key={plan.id} plan={plan} />)
            ) : (
              <Empty
                icon={ClipboardList}
                title="برنامه‌ای ثبت نشده"
                text="هدف‌ها و تمرین‌های مراجع را در یک برنامه تنظیم کنید."
              />
            )}
          </>
        )}
        {tab === 'sessions' && <Sessions p={p} />}
        {tab === 'progress' && <Progress p={p} />}
        {tab === 'exercises' && (
          <>
            {active.length ? (
              <>
                <Section
                  title="تمرین‌های فعال"
                  action={
                    <button className="link" onClick={() => setTab('progress')}>
                      ثبت نتیجه
                    </button>
                  }
                />
                {active.map((plan) => (
                  <Panel key={plan.id} className="pt-rows">
                    <h3>{plan.title}</h3>
                    {plan.items.map((item) => {
                      const ex = db.exercises.find((e) => e.id === item.exerciseId)
                      return (
                        <Row
                          key={item.exerciseId}
                          title={ex?.title}
                          subtitle={
                            <>
                              {item.days.length === 7
                                ? 'هر روز'
                                : item.days.map((day) => days[day]).join('، ')}
                              <br />
                              {fa(item.reps)} بار · {fa(item.duration)} دقیقه · {item.level}
                              {item.instructions && <p>{item.instructions}</p>}
                            </>
                          }
                          onClick={() => go('exercise', { id: item.exerciseId })}
                        />
                      )
                    })}
                  </Panel>
                ))}
              </>
            ) : (
              <Empty
                icon={ClipboardList}
                title="تمرین فعالی وجود ندارد"
                text="برای مرور تمرین‌‌های قبلی، برنامه‌های پیشین را باز کنید."
                action={
                  <Button variant="secondary" onClick={() => setTab('plans')}>
                    برنامه‌های درمانی
                  </Button>
                }
              />
            )}
          </>
        )}
        {tab === 'notes' && <PatientNotes p={p} />}
        {tab === 'files' && <Files p={p} />}
      </main>
      <Sheet title={p.name} open={menu} onClose={() => setMenu(false)}>
        <div className="pt-rows">
          {!p.archived && (
            <Row
              title="ساخت برنامه درمانی"
              leading={<ClipboardList />}
              onClick={() => {
                setMenu(false)
                go('planForm', { patientId })
              }}
            />
          )}
          <Row
            title="ثبت یادداشت"
            leading={<NotebookPen />}
            onClick={() => {
              setMenu(false)
              go('noteForm', { patientId })
            }}
          />
          <Row
            title="ایجاد یادآوری"
            leading={<CalendarPlus />}
            onClick={() => {
              setMenu(false)
              go('reminder', { patientId })
            }}
          />
          <Row
            title={p.archived ? 'بازگرداندن پرونده' : 'بایگانی پرونده'}
            leading={p.archived ? <ArchiveRestore /> : <Archive />}
            onClick={archive}
          />
        </div>
      </Sheet>
    </>
  )
}

function PlanSummary({ plan }: { plan: Plan }) {
  const { go } = useApp()
  return (
    <button
      className="pt-plan"
      onClick={() => go(plan.status === 'draft' ? 'planForm' : 'plan', { id: plan.id })}
    >
      <div className="between">
        <h3>{plan.title || 'برنامهٔ بدون عنوان'}</h3>
        <Badge tone={planTone(plan)}>{planLabel(plan)}</Badge>
      </div>
      {plan.goal && <p>{plan.goal}</p>}
      <div className="between small">
        <span>
          {fa(plan.items.length)} تمرین {plan.end && ' · تا ' + dateText(plan.end)}
        </span>
        <ChevronLeft size={18} />
      </div>
    </button>
  )
}

function Sessions({ p }: { p: Patient }) {
  const { db, go } = useApp()
  const sessions = db.appointments
    .filter((a) => a.patientId === p.id)
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
  const past = sessions
    .filter((a) => a.date < today || ['انجام شده', 'عدم حضور', 'لغو شده'].includes(a.status))
    .reverse()
  const upcoming = sessions.filter((a) => !past.includes(a))
  return (
    <>
      {!p.archived && (
        <Button full icon={CalendarPlus} onClick={() => go('appointmentForm', { patientId: p.id })}>
          ثبت جلسه
        </Button>
      )}
      {!sessions.length && <Empty title="هنوز جلسه‌ای ثبت نشده" icon={CalendarDays} />}
      {[upcoming, past].map(
        (list, i) =>
          list.length > 0 && (
            <div key={i} className="stack">
              <h3>{i ? 'سوابق حضور' : 'جلسات پیش رو'}</h3>
              <Panel className="pt-rows">
                {list.map((a) => (
                  <div className="pt-session" key={a.id}>
                    <Row
                      title={appointmentText(a)}
                      subtitle={db.clinics.find((c) => c.id === a.clinicId)?.name}
                      trailing={
                        <Badge
                          tone={a.status === 'لغو شده' || a.status === 'عدم حضور' ? 'red' : 'teal'}
                        >
                          {a.status}
                        </Badge>
                      }
                      onClick={() => go('appointment', { id: a.id })}
                    />
                    {db.notes
                      .filter((n) => n.appointmentId === a.id)
                      .map((n) => (
                        <p className="small muted" key={n.id}>
                          {n.shared ? 'مشترک' : 'خصوصی'} · {n.body}
                        </p>
                      ))}
                    {a.status === 'انجام شده' && (
                      <button
                        className="link"
                        onClick={() => go('noteForm', { id: a.id, patientId: p.id })}
                      >
                        یادداشت جلسه
                      </button>
                    )}
                  </div>
                ))}
              </Panel>
            </div>
          ),
      )}
    </>
  )
}

function Goals({ p }: { p: Patient }) {
  const { db, go, update, toast } = useApp()
  const [goal, setGoal] = useState('')
  const [stage, setStage] = useState('')
  const [body, setBody] = useState('')
  const targets = [
    ...new Set(
      [
        ...(p.goals || '').split('\n'),
        ...db.plans.filter((pl) => pl.patientId === p.id && activePlan(pl)).map((pl) => pl.goal),
      ]
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ]
  const save = () => {
    const entry: Note = {
      id: uid(),
      date: today,
      patientId: p.id,
      shared: false,
      goal,
      stage,
      body: body.trim() || stage,
    }
    update({ notes: [entry, ...db.notes] })
    setGoal('')
    toast('ارزیابی در یادداشت‌های خصوصی ذخیره شد')
  }
  return (
    <>
      <Section
        title="هدف‌های درمان"
        action={
          <button className="link" onClick={() => go('patientForm', { id: p.id })}>
            ویرایش پرونده
          </button>
        }
      />
      {targets.length ? (
        <Panel className="pt-rows">
          {targets.map((target) => {
            const latest = db.notes.find((n) => n.patientId === p.id && n.goal === target)
            return (
              <Row
                key={target}
                title={target}
                leading={<Goal className="pt-teal" size={19} />}
                subtitle={latest ? latest.stage + ' · ' + dateText(latest.date) : 'ثبت ارزیابی بالینی'}
                onClick={() => {
                  setGoal(target)
                  setBody('')
                  setStage(latest?.stage || 'در حال تمرین')
                }}
              />
            )
          })}
        </Panel>
      ) : (
        <p className="muted">هنوز هدفی ثبت نشده است.</p>
      )}
      <Sheet open={!!goal} title="ارزیابی بالینی" onClose={() => setGoal('')}>
        <h3>{goal}</h3>
        <Field label="وضعیت هدف">
          <Select value={stage} onChange={(e) => setStage(e.target.value)}>
            {['هنوز شروع نشده', 'در حال تمرین', 'در حال پیشرفت', 'نیاز به بازبینی', 'محقق شده'].map(
              (s) => (
                <option key={s}>{s}</option>
              ),
            )}
          </Select>
        </Field>
        <Field label="مشاهدهٔ درمانگر" hint="فقط در یادداشت‌های خصوصی شما ثبت می‌شود.">
          <Textarea maxLength={1200} value={body} onChange={(e) => setBody(fa(e.target.value))} />
        </Field>
        <Button full icon={LockKeyhole} onClick={save}>
          ثبت ارزیابی
        </Button>
      </Sheet>
    </>
  )
}

function PatientPicker({ id, onChange }: { id: string; onChange: (s: string) => void }) {
  const { db } = useApp()
  return (
    <Field label="مراجع">
      <Select value={id} onChange={(e) => onChange(e.target.value)}>
        <option value="" disabled>
          انتخاب مراجع
        </option>
        {db.patients.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
            {p.archived ? ' (بایگانی)' : ''}
          </option>
        ))}
      </Select>
    </Field>
  )
}

function WeeklySummary() {
  const { db, go } = useApp()
  const start = addDays(today, -6)
  const people = db.patients.filter((p) => db.workspace === 'all' || db.workspace === p.clinicId)
  const ids = new Set(people.map((p) => p.id))
  const rows = reportRows(db.plans, db.reports, start, today).filter((r) => ids.has(r.patientId))
  const week = stats(rows)
  const list = people
    .map((patient) => ({ patient, ...stats(rows.filter((r) => r.patientId === patient.id)) }))
    .filter((r) => r.total)
    .sort((a, b) => b.missing - a.missing)
  return (
    <>
      <Header title="تمرین‌های خانه" />
      <main className="content stack">
        <div>
          <h2>۷ روز اخیر</h2>
          <p className="muted">
            {dateText(start)} تا {dateText(today)} ·{' '}
            {db.clinics.find((c) => c.id === db.workspace)?.name || 'همهٔ مراکز'}
          </p>
        </div>
        {list.length ? (
          <>
            <Panel>
              <div className="between">
                <b>انجام تمرین‌های گزارش‌شده</b>
                <strong className="pt-teal pt-rate">{rate(week.percent)}</strong>
              </div>
              <span className="home-meter">
                <i style={{ width: (week.percent || 0) + '%' }} />
              </span>
              <p>
                {fa(week.complete)} تمرین انجام‌شده از {fa(week.reported)} گزارش
              </p>
              <p className="muted">{fa(week.missing)} تمرین بدون گزارش در محاسبهٔ درصد وارد نشده است.</p>
            </Panel>
            <Section
              title="گزارش هر مراجع"
              action={<small className="muted">اولویت با گزارش‌های ثبت‌نشده</small>}
            />
            <Panel>
              {list.map(({ patient, missing, percent, reported }) => (
                <Row
                  key={patient.id}
                  leading={<Avatar patient={patient} />}
                  title={patient.name}
                  subtitle={fa(reported) + ' گزارش · ' + fa(missing) + ' بدون گزارش'}
                  onClick={() => go('progress', { patientId: patient.id })}
                  trailing={
                    <span className="row pt-teal">
                      <b>{rate(percent)}</b>
                      <ChevronLeft size={17} />
                    </span>
                  }
                />
              ))}
            </Panel>
          </>
        ) : (
          <Empty
            title="در این بازه تمرینی ثبت نشده است"
            action={<Button onClick={() => go('plans')}>برنامه‌های درمانی</Button>}
          />
        )}
      </main>
    </>
  )
}

function Reports() {
  const { db, route } = useApp()
  const [id, setId] = useState(
    route.patientId || route.id || db.patients.find((p) => !p.archived)?.id || '',
  )
  const p = db.patients.find((p) => p.id === id)
  return (
    <>
      <Header title="گزارش پیشرفت" />
      <main className="content stack">
        <PatientPicker id={id} onChange={setId} />
        {p ? <Progress key={p.id} p={p} /> : <Empty title="مراجع را انتخاب کنید" />}
      </main>
    </>
  )
}

const rangeOptions = options([
  ['1', 'روزانه'],
  ['7', 'هفتگی'],
  ['30', 'ماهانه'],
])
const rate = (n: number | null) => (n === null ? '—' : fa(n) + '٪')
const safeDiff = (a: number | null, b: number | null) => (a === null || b === null ? null : a - b)

function Progress({ p }: { p: Patient }) {
  const { db, go, update, toast, confirm } = useApp()
  const [span, setSpan] = useState(7)
  const [offset, setOffset] = useState(0)
  const [group, setGroup] = useState(-1)
  const [editing, setEditing] = useState<Report>()
  const [details, setDetails] = useState(false)
  const end = addDays(today, -offset * span)
  const start = addDays(end, 1 - span)
  const plans = db.plans.filter((pl) => pl.patientId === p.id)
  const all = reportRows(
    plans,
    db.reports.filter((r) => r.patientId === p.id),
    addDays(start, -span),
    end,
  )
  const curr = all.filter((r) => r.date >= start)
  const period = stats(curr)
  const previous = stats(all.filter((r) => r.date < start))
  const delta = safeDiff(period.percent, previous.percent)
  const sessions = db.appointments.filter(
    (a) =>
      a.patientId === p.id &&
      a.date >= start &&
      a.date <= end &&
      ['انجام شده', 'عدم حضور'].includes(a.status),
  )
  const attended = sessions.filter((a) => a.status === 'انجام شده').length
  const feedback = db.feedback
    .filter(
      (f) =>
        f.patientId === p.id &&
        f.date >= start &&
        f.date <= end &&
        ['message', 'feedback'].includes(f.kind),
    )
    .sort(newest)
  const exerciseTitle = (r: Report) => db.exercises.find((e) => e.id === r.exerciseId)?.title || 'تمرین'
  const planName = (r: Report) => plans.find((pl) => pl.id === r.planId)?.title || 'برنامهٔ قبلی'
  const interval = span === 30 ? 5 : 1
  const groupStart = addDays(start, Math.max(0, group) * interval)
  const groupEnd = addDays(groupStart, interval - 1)
  const rows = curr.filter((r) => group === -1 || (r.date >= groupStart && r.date <= groupEnd))
  const write = (r: Report) => {
    const reports = db.reports.filter((v) => v.id !== r.id)
    update({ reports: r.outcome === 5 ? reports : [r, ...reports] })
    setEditing(undefined)
    toast('گزارش به‌روز شد')
  }
  const saveExport = () => {
    const goals = db.notes.filter(
      (n) => n.goal && n.patientId === p.id && n.date >= start && n.date <= end,
    )
    const data = [
      ['گزارش فعالیت', jalali(start), jalali(end)],
      ['نسبت انجام کامل به تمرین‌های گزارش‌شده', rate(period.percent)],
      ['نسبت دورهٔ قبل', rate(previous.percent)],
      ['بدون گزارش', fa(period.missing)],
      ['جلسات انجام‌شده', fa(attended)],
      ['عدم حضور', fa(sessions.length - attended)],
      ['تاریخ', 'برنامه', 'تمرین', 'نتیجه'],
      ...curr.map((r) => [jalali(r.date), planName(r), exerciseTitle(r), outcomeLabels[r.outcome]]),
      ['ارزیابی بالینی', 'هدف', 'وضعیت'],
      ...goals.map((n) => [jalali(n.date), n.goal || '', n.stage || '']),
    ]
    confirm(
      'دریافت گزارش؟',
      'فایل شامل نام تمرین‌ها، برنامه‌ها، هدف‌ها و وضعیت حضور است. نام و شماره تماس مراجع و متن یادداشت‌ها در فایل نمی‌آید.',
      () => exportRows(data),
    )
  }
  return (
    <>
      <Segment
        options={rangeOptions}
        value={String(span)}
        onChange={(v) => {
          setSpan(+v)
          setOffset(0)
          setGroup(-1)
          setDetails(false)
        }}
      />
      <div className="between pt-range">
        <IconButton
          icon={ArrowRight}
          label="دورهٔ قبل"
          onClick={() => {
            setOffset(offset + 1)
            setGroup(-1)
          }}
        />
        <span className="small strong">
          {start === end
            ? dateText(end, true)
            : dateText(start) + ' تا ' + dateText(end) + ' ' + jalali(end).slice(0, 4)}
        </span>
        <IconButton
          className="pt-reverse"
          icon={ArrowRight}
          label="دورهٔ بعد"
          disabled={!offset}
          onClick={() => {
            setOffset(offset - 1)
            setGroup(-1)
          }}
        />
      </div>
      <Panel className="pt-chart">
        <div className="between">
          <h3>پایبندی به تمرین‌ها</h3>
          <IconButton label="دریافت گزارش" icon={Download} onClick={saveExport} />
        </div>
        {curr.length ? (
          <>
            <div className="row pt-rate">
              <b>{rate(period.percent)}</b>
              <div className="small">
                <div>
                  {period.reported
                    ? fa(period.complete) + ' انجام کامل از ' + fa(period.reported) + ' گزارش'
                    : 'گزارشی ثبت نشده'}
                </div>
                <div className="muted">
                  {delta === null
                    ? 'برای مقایسه هنوز گزارش کافی نیست'
                    : delta === 0
                      ? 'بدون تغییر نسبت به دورهٔ قبل'
                      : fa(Math.abs(delta)) +
                        ' واحد درصد ' +
                        (delta > 0 ? 'بیشتر' : 'کمتر') +
                        ' از دورهٔ قبل'}
                </div>
              </div>
            </div>
            {span > 1 && (
              <AdherenceChart
                rows={curr}
                start={start}
                span={span}
                group={group}
                onSelect={(n) => {
                  setGroup(group === n ? -1 : n)
                  setDetails(false)
                }}
              />
            )}
            {span > 1 && (
              <small className="muted pt-chart-help" role="status">
                {group < 0
                  ? 'برای دیدن نتیجه‌ها، ستون دلخواه را لمس کنید.'
                  : textDate(groupStart) +
                    (interval === 1 ? '' : ' تا ' + textDate(groupEnd)) +
                    ' · ' +
                    fa(rows.length) +
                    ' تمرین'}
              </small>
            )}
            <div className="pt-key small">
              <span>کامل {fa(period.complete)}</span>
              <span>ناقص یا انجام‌نشده {fa(period.reported - period.complete)}</span>
              <span>بی‌گزارش {fa(period.missing)}</span>
            </div>
            <details className="pt-details">
              <summary>جزئیات محاسبه</summary>
              {outcomeLabels.map((label, i) => (
                <div className="between small" key={label}>
                  <span>{label}</span>
                  <b>{fa(period.counts[i])}</b>
                </div>
              ))}
              <p className="small muted">
                انجام مستقل و انجام با کمک، کامل محسوب می‌شوند. تمرین‌های بی‌گزارش در محاسبهٔ درصد وارد
                نمی‌شوند. درصد دورهٔ پیش {rate(previous.percent)} است.
              </p>
            </details>
          </>
        ) : (
          <p className="muted">برای این بازه تمرینی در برنامه نیست.</p>
        )}
        <p className="small muted">میزان انجام تمرین، به‌تنهایی نشان‌دهندهٔ بهبود بالینی نیست.</p>
      </Panel>
      {!!curr.length && (
        <div>
          <Section
            title={
              group === -1
                ? 'نتیجهٔ تمرین‌ها'
                : textDate(groupStart) + (interval === 1 ? '' : ' تا ' + textDate(groupEnd))
            }
            action={
              group !== -1 ? (
                <button className="link" onClick={() => setGroup(-1)}>
                  همهٔ روزها
                </button>
              ) : undefined
            }
          />
          <Panel className="pt-rows">
            {rows.slice(0, details ? rows.length : 4).map((r) => (
              <Row
                key={r.id}
                title={exerciseTitle(r)}
                subtitle={textDate(r.date) + ' · ' + outcomeLabels[r.outcome]}
                trailing={
                  r.outcome === 5 ? (
                    <Badge tone="blue">ثبت نتیجه</Badge>
                  ) : (
                    <Pencil size={16} className="muted" />
                  )
                }
                onClick={() => setEditing(r)}
              />
            ))}
            {rows.length > 4 && (
              <button className="link" onClick={() => setDetails(!details)}>
                {details ? 'نمایش کمتر' : 'نمایش همهٔ ' + fa(rows.length) + ' تمرین'}
              </button>
            )}
          </Panel>
        </div>
      )}
      <Panel className="pt-rows">
        <Row
          title="حضور در جلسات"
          subtitle={
            sessions.length
              ? fa(attended) + ' حضور · ' + fa(sessions.length - attended) + ' غیبت'
              : 'سابقهٔ حضوری در این بازه ثبت نشده'
          }
          leading={<CalendarDays size={20} />}
          onClick={() => go('patient', { id: p.id, tab: 'sessions' })}
        />
        <Row
          title="بازخوردهای مراجع"
          subtitle={feedback.length ? feedback[0].body : 'پیام تازه‌ای در این بازه نیست'}
          leading={<MessageCircle size={20} />}
          onClick={() => go('followups', { patientId: p.id })}
        />
        <Row
          title="سابقهٔ درمان"
          subtitle="ارزیابی‌ها و گزارش‌های جلسه"
          leading={<FileText size={20} />}
          onClick={() => go('patient', { id: p.id, tab: 'notes' })}
        />
      </Panel>
      <Goals p={p} />
      <Button variant="secondary" icon={Download} full onClick={saveExport}>
        دریافت گزارش این دوره
      </Button>
      <Sheet title="نتیجهٔ تمرین" open={!!editing} onClose={() => setEditing(undefined)}>
        {editing && (
          <>
            <div>
              <h3>{exerciseTitle(editing)}</h3>
              <p className="small muted">
                {planName(editing)} · {dateText(editing.date, true)}
              </p>
            </div>
            <div className="pt-choices">
              {outcomeLabels.map((label, outcome) => (
                <button
                  key={label}
                  onClick={() => setEditing({ ...editing, outcome })}
                  aria-pressed={editing.outcome === outcome}
                >
                  {label}
                  {editing.outcome === outcome && <Check size={20} />}
                </button>
              ))}
            </div>
            <Button full onClick={() => write(editing)}>
              ذخیرهٔ نتیجه
            </Button>
          </>
        )}
      </Sheet>
    </>
  )
}

function AdherenceChart({
  rows,
  start,
  span,
  group,
  onSelect,
}: {
  rows: Report[]
  start: string
  span: number
  group: number
  onSelect: (n: number) => void
}) {
  const size = span === 30 ? 5 : 1
  const bars = Array.from({ length: span / size }, (_, n) => {
    const date = addDays(start, n * size)
    const end = addDays(date, size - 1)
    const summary = stats(rows.filter((r) => r.date >= date && r.date <= end))
    const label =
      size === 1 ? days[dayIndex(date)][0] : jalali(date).slice(-2) + '–' + jalali(end).slice(-2)
    return { date, label, summary }
  })
  const scale = 100 / Math.max(1, ...bars.map((b) => b.summary.total))
  return (
    <div
      className="pt-bars"
      role="group"
      aria-label={size === 1 ? 'تعداد تمرین‌های هر روز' : 'تعداد تمرین‌ها در بازه‌های پنج‌روزه'}
    >
      {bars.map(({ date, label, summary: s }, i) => {
        const title =
          (size === 1 ? dateText(date) : dateText(date) + ' تا ' + dateText(addDays(date, size - 1))) +
          '، ' +
          fa(s.complete) +
          ' انجام کامل، ' +
          fa(s.reported - s.complete) +
          ' ناقص یا انجام‌نشده و ' +
          fa(s.missing) +
          ' بی‌گزارش'
        const inner = (
          <>
            <span className="pt-column">
              <i style={{ height: s.complete * scale + '%' }} />
              <i style={{ height: (s.reported - s.complete) * scale + '%' }} />
              <i style={{ height: s.missing * scale + '%' }} />
            </span>
            <bdi dir="ltr">{label}</bdi>
          </>
        )
        return (
          <button
            key={date}
            className="pt-bar"
            aria-label={title}
            aria-pressed={group === i}
            disabled={!s.total}
            onClick={() => onSelect(i)}
          >
            {inner}
          </button>
        )
      })}
    </div>
  )
}

function NoteForm() {
  const { db, go, update, route, back, toast, confirm } = useApp()
  const note = db.notes.find((n) => n.id === route.id)
  const session = db.appointments.find((s) => s.id === route.id)
  const [patientId, setPatientId] = useState(
    note?.patientId || session?.patientId || route.patientId || '',
  )
  const [appointmentId, setAppointment] = useState(note?.appointmentId || session?.id || '')
  const [body, setBody] = useState(note?.body || '')
  const [shared, setShared] = useState(note?.shared || false)
  const [error, setError] = useState('')
  const appointments = db.appointments.filter((s) => s.patientId === patientId).sort(newest)
  const save = () => {
    if (!patientId) return setError('مراجع را انتخاب کنید.')
    if (!body.trim()) return setError('متن یادداشت را وارد کنید.')
    const record: Note = {
      id: note?.id || uid(),
      date: note?.date || today,
      body: body.trim(),
      patientId,
      appointmentId,
      shared,
    }
    const commit = () => {
      update({ notes: [record, ...db.notes.filter((n) => n.id !== record.id)] })
      toast('یادداشت ذخیره شد')
      back()
    }
    if (shared)
      confirm(
        'اشتراک با مراجع؟',
        'متن این یادداشت در نسخهٔ نمایشی برای مراجع قابل مشاهده خواهد بود. اطلاعات خصوصی را حذف کنید.',
        commit,
      )
    else commit()
  }
  return (
    <>
      <Header
        title={note ? 'ویرایش یادداشت' : 'ثبت یادداشت'}
        back={() =>
          body !== (note?.body || '') ||
          shared !== !!note?.shared ||
          (!!note && appointmentId !== (note.appointmentId || ''))
            ? confirm('خروج از یادداشت؟', 'متن ذخیره نشده از دست می‌رود.', back, true)
            : back()
        }
      />
      <main className="content stack">
        {note ? (
          <h2>{db.patients.find((p) => p.id === patientId)?.name}</h2>
        ) : (
          <PatientPicker
            id={patientId}
            onChange={(id) => {
              setPatientId(id)
              setAppointment('')
              setError('')
            }}
          />
        )}
        {appointments.length > 0 && (
          <Field label="جلسهٔ مرتبط">
            <Select value={appointmentId} onChange={(e) => setAppointment(e.target.value)}>
              <option value="">یادداشت عمومی پرونده</option>
              {appointments.map((a) => (
                <option key={a.id} value={a.id}>
                  {dateText(a.date, true)} · {fa(a.time)}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <Field label="متن یادداشت" error={error}>
          <Textarea
            rows={7}
            value={body}
            placeholder="مشاهده‌ها و نکات جلسه را بنویسید…"
            maxLength={4000}
            onChange={(e) => {
              setBody(fa(e.target.value))
              setError('')
            }}
          />
        </Field>
        <Panel>
          <Switch
            checked={shared}
            label="اشتراک با مراجع"
            onChange={setShared}
            hint={
              shared
                ? 'اشتراک آزمایشی است و پیامی ارسال نمی‌شود.'
                : 'خصوصی، فقط شما این یادداشت را می‌بینید.'
            }
          />
        </Panel>
      </main>
      <Footer>
        <Button full onClick={save} icon={shared ? Check : LockKeyhole}>
          {shared ? 'ذخیره و اشتراک' : 'ذخیرهٔ خصوصی'}
        </Button>
      </Footer>
    </>
  )
}

function PatientNotes({ p }: { p: Patient }) {
  const { db, go } = useApp()
  const notes = db.notes.filter((n) => n.patientId === p.id).sort(newest)
  return (
    <>
      <Button full onClick={() => go('noteForm', { patientId: p.id })} icon={Plus}>
        ثبت یادداشت
      </Button>
      {p.privateNote && (
        <Panel className="pt-record">
          <Badge tone="gray">خصوصی</Badge>
          <h3>یادداشت پرونده</h3>
          <p>{p.privateNote}</p>
          <button className="link" onClick={() => go('patientForm', { id: p.id })}>
            ویرایش پرونده
          </button>
        </Panel>
      )}
      {notes.map((n) => {
        const appointment = db.appointments.find((a) => a.id === n.appointmentId)
        return (
          <Panel key={n.id} className="pt-record">
            <div className="between">
              <Badge tone={n.shared ? 'blue' : 'gray'}>{n.shared ? 'مشترک با مراجع' : 'خصوصی'}</Badge>
              <span className="small muted">{dateText(n.date, true)}</span>
            </div>
            {n.goal && (
              <>
                <h3>{n.goal}</h3>
                <b className="pt-teal small">{n.stage}</b>
              </>
            )}
            {appointment && (
              <button className="link" onClick={() => go('appointment', { id: appointment.id })}>
                جلسهٔ {appointmentText(appointment)}
              </button>
            )}
            {n.body !== n.stage && <p>{n.body}</p>}
            {!n.goal && (
              <button className="link" onClick={() => go('noteForm', { id: n.id })}>
                ویرایش یادداشت
              </button>
            )}
          </Panel>
        )
      })}
      {!p.privateNote && !notes.length && (
        <Empty
          icon={NotebookPen}
          title="یادداشتی ثبت نشده"
          text="یادداشت‌های بالینی به‌طور پیش‌فرض خصوصی هستند."
        />
      )}
    </>
  )
}

function Files({ p }: { p: Patient }) {
  const { db, update, toast, confirm } = useApp()
  const [file, setFile] = useState<PatientFile>()
  const [busy, setBusy] = useState(false)
  const [url, setUrl] = useState('')
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!file) return
    let active = true,
      object = ''
    loadMedia(file.data).then((blob) => {
      if (!active) return
      if (blob) {
        object = URL.createObjectURL(blob)
        setUrl(object)
      } else {
        setFile(undefined)
        toast('فایل در حافظهٔ این دستگاه پیدا نشد')
      }
    })
    return () => {
      active = false
      if (object) URL.revokeObjectURL(object)
    }
  }, [file])
  const files = db.files.filter((f) => f.patientId === p.id)
  const attach = async (selected?: File) => {
    if (!selected) return
    if (input.current) input.current.value = ''
    if (
      !['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'video/mp4'].includes(
        selected.type,
      ) ||
      !selected.size ||
      selected.size > 12 * 1024 * 1024
    )
      return toast('نوع یا اندازهٔ فایل مجاز نیست')
    setBusy(true)
    try {
      const key = await saveMedia(selected)
      const record = {
        id: uid(),
        patientId: p.id,
        date: today,
        name: selected.name,
        mime: selected.type,
        size: selected.size,
        data: key,
      }
      update({ files: [record, ...db.files] })
      toast('فایل به پرونده افزوده شد')
    } catch {
      toast('ذخیره در حافظهٔ محلی ممکن نیست')
    } finally {
      setBusy(false)
    }
  }
  const close = () => {
    setFile(undefined)
    setUrl('')
  }
  return (
    <>
      <input
        ref={input}
        type="file"
        hidden
        accept="image/jpeg,image/png,image/webp,application/pdf,video/mp4"
        onChange={(e) => attach(e.target.files?.[0])}
      />
      <Button full icon={FilePlus2} onClick={() => input.current?.click()} disabled={busy}>
        {busy ? 'در حال ذخیره…' : 'افزودن فایل'}
      </Button>
      <p className="small muted">
        تصویر، ویدئوی ام‌پی‌۴ یا پی‌دی‌اف تا ۱۲ مگابایت. این پروندهٔ آزمایشی فقط روی دستگاه شما ذخیره
        می‌شود. از فایل واقعی مراجع استفاده نکنید.
      </p>
      {!files.length ? (
        <Empty icon={FolderOpen} title="پرونده فایلی ندارد" />
      ) : (
        <Panel className="pt-rows">
          {files.map((f) => (
            <div key={f.id} className="row pt-file">
              <Row
                className="grow"
                leading={<FileText size={20} />}
                title={fa(f.name)}
                subtitle={dateText(f.date) + ' · ' + fa(Math.ceil(f.size / 1024)) + ' کیلوبایت'}
                onClick={() => setFile(f)}
              />
              <IconButton
                icon={Trash2}
                label="حذف از پرونده"
                onClick={() =>
                  confirm(
                    'حذف از پرونده؟',
                    'فایل از فهرست این مراجع برداشته می‌شود.',
                    () => {
                      update({ files: db.files.filter((v) => v.id !== f.id) })
                      toast('فایل از پرونده حذف شد')
                    },
                    true,
                  )
                }
              />
            </div>
          ))}
        </Panel>
      )}
      <Sheet title="فایل خصوصی" open={!!file} onClose={close}>
        {file && (
          <>
            <p>{fa(file.name)}</p>
            {url ? (
              <>
                {file.mime.startsWith('image/') ? (
                  <img className="pt-preview" src={url} alt="پیوست پرونده" />
                ) : file.mime === 'video/mp4' ? (
                  <video controls src={url} className="pt-preview" playsInline />
                ) : (
                  <div className="muted">برای مطالعه، فایل را دریافت کنید.</div>
                )}
                <a href={url} download={file.name} className="btn btn-secondary">
                  <Download size={20} />
                  دریافت فایل
                </a>
              </>
            ) : (
              <span>در حال بارگذاری…</span>
            )}
          </>
        )}
      </Sheet>
    </>
  )
}
