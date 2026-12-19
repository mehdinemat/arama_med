import { useEffect, useState } from 'react'
import {
  Bell,
  BookOpen,
  Building2,
  CalendarDays,
  Check,
  Clock3,
  CreditCard,
  Fingerprint,
  HeartHandshake,
  Home,
  LockKeyhole,
  LogOut,
  MessageCircle,
  Phone,
  UserRound,
  WifiOff,
} from 'lucide-react'
import { useApp } from '../hooks/useApp'
import {
  Avatar,
  Badge,
  Button,
  Field,
  Footer,
  Header,
  Input,
  Panel,
  Row,
  Section,
  Segment,
  Sheet,
  Switch,
  TimeField,
} from '../components'
import { days, en, fa } from '@arama/utils'
import { categories } from '@arama/services/patients'
import type { Settings } from '@arama/types'
import brand from '@arama/theme/assets/brand.svg'
import lake from '@arama/theme/assets/lake.svg'
import './account.css'

export default function Account() {
  const { route } = useApp()
  switch (route.name) {
    case 'splash':
      return <Splash />
    case 'welcome':
      return <Welcome />
    case 'phone':
      return <Auth />
    case 'otp':
      return <Auth verify />
    case 'profile':
    case 'setup':
      return <Profile />
    case 'specialties':
      return <Expertise />
    case 'hours':
      return <Hours />
    case 'practice':
      return <Practice />
    default:
      return <Preferences />
  }
}
function Splash() {
  const { replace } = useApp()
  useEffect(() => {
    const timer = setTimeout(() => replace('welcome'), 1800)
    return () => clearTimeout(timer)
  }, [])
  return (
    <button className="ac-splash" onClick={() => replace('welcome')}>
      <img src={brand} alt="آراما" />
      <span>همراه روزانهٔ کاردرمانگران</span>
    </button>
  )
}
function Welcome() {
  const { db, go, reset, update, confirm } = useApp()
  const enter = () => {
    update({ loggedOut: false })
    reset('home')
  }
  return (
    <main className="content stack ac-welcome">
      <img className="ac-logo" src={brand} alt="آراما" />
      <img className="ac-illustration" src={lake} alt="" />
      <h1>به آراما خوش آمدید</h1>
      <p className="muted">جلسه‌ها، تمرین‌ها و روند پیشرفت مراجعان را در یک جا دنبال کنید.</p>
      <div className="stack ac-welcome-actions">
        <Button full onClick={() => go('phone')}>
          شروع با شمارهٔ همراه
        </Button>
        {db.settings.biometric && db.loggedOut ? (
          <Button
            variant="secondary"
            icon={Fingerprint}
            onClick={() =>
              confirm(
                'ورود آزمایشی',
                'تأیید هویت در این نسخه شبیه‌سازی می‌شود. ورود به حساب نمونه را تأیید می‌کنید؟',
                enter,
              )
            }
          >
            ورود با اثر انگشت یا چهره
          </Button>
        ) : (
          <Button variant="ghost" full onClick={enter}>
            مشاهدهٔ حساب نمونه
          </Button>
        )}
        <small className="muted">نسخهٔ نمایشی · فقط از اطلاعات ساختگی استفاده کنید.</small>
      </div>
    </main>
  )
}
const mobile = (phone: string) => /^09\d{9}$/.test(phone)
function Auth({ verify = false }: { verify?: boolean }) {
  const { db, route, go, back, update, toast } = useApp()
  const [value, setValue] = useState('')
  const [issue, setIssue] = useState('')
  const [seconds, setSeconds] = useState(verify ? 30 : 0)
  useEffect(() => {
    if (!seconds) return
    const t = setTimeout(() => setSeconds(seconds - 1), 1000)
    return () => clearTimeout(t)
  }, [seconds])
  const submit = () => {
    if (!verify) {
      if (!mobile(value)) return setIssue('شمارهٔ همراه را با ۰۹ و در ۱۱ رقم وارد کنید.')
      go('otp', { id: value })
    } else {
      if (value !== '1234') return setIssue('کد تأیید درست نیست. کد نمونه ۱۲۳۴ است.')
      update({ profile: { ...db.profile, phone: route.id! } })
      go('setup')
    }
  }
  return (
    <>
      <Header title="ورود به آراما" />
      <main className="content stack ac-auth">
        <span className="tile tone-teal">{verify ? <MessageCircle /> : <Phone />}</span>
        <h1>{verify ? 'کد تأیید را وارد کنید' : 'شمارهٔ همراه شما'}</h1>
        <p className="muted">
          {verify ? (
            <>
              کد چهاررقمی برای شمارهٔ <bdi>{fa(route.id || '')}</bdi>
            </>
          ) : (
            'برای ورود یا ساخت حساب کاردرمانی، شمارهٔ همراه خود را وارد کنید.'
          )}
        </p>
        <Field label={verify ? 'کد تأیید' : 'شمارهٔ همراه'} error={issue}>
          <Input
            dir="ltr"
            className={verify ? 'ac-code' : ''}
            inputMode={verify ? 'numeric' : 'tel'}
            autoComplete={verify ? 'one-time-code' : 'tel-national'}
            placeholder={verify ? '••••' : '۰۹۰۰۰۰۰۰۰۰۰'}
            maxLength={verify ? 4 : 11}
            value={fa(value)}
            onChange={(e) => {
              setValue(en(e.target.value).replace(/\D/g, ''))
              setIssue('')
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submit()
            }}
          />
        </Field>
        {verify ? (
          <>
            <div className="between">
              <button className="link" onClick={back}>
                ویرایش شماره
              </button>
              <button
                className="link"
                disabled={seconds > 0}
                onClick={() => {
                  setSeconds(30)
                  setIssue('')
                  setValue('')
                  toast('کد نمونه ۱۲۳۴ است')
                }}
              >
                ارسال دوباره {seconds > 0 && '· ' + fa(seconds) + ' ثانیه'}
              </button>
            </div>
            <p className="ac-hint">
              کد نمونه <bdi>۱۲۳۴</bdi> است. پیامک واقعی ارسال نمی‌شود.
            </p>
          </>
        ) : (
          <button
            className="ac-hint"
            onClick={() => {
              setValue('09000000000')
              setIssue('')
            }}
          >
            استفاده از شمارهٔ نمونه · ۰۹۰۰۰۰۰۰۰۰۰
          </button>
        )}
      </main>
      <Footer>
        <Button full onClick={submit}>
          {verify ? 'تأیید و ادامه' : 'دریافت کد تأیید'}
        </Button>
      </Footer>
    </>
  )
}
function Step({ n }: { n: number }) {
  return (
    <div className="ac-step">
      <small>مرحلهٔ {fa(n)} از ۴</small>
      {[1, 2, 3, 4].map((i) => (
        <i key={i} className={i <= n ? 'done' : ''} />
      ))}
    </div>
  )
}
function Profile() {
  const { db, route, go, back, update, toast } = useApp()
  const setup = route.name === 'setup'
  const [name, setName] = useState(db.profile.name)
  const [code, setCode] = useState(db.profile.code || '')
  const [phone, setPhone] = useState(db.profile.phone)
  const [error, setError] = useState('')
  const save = () => {
    if (name.trim().length < 3) return setError('نام و نام خانوادگی را وارد کنید.')
    if (!mobile(phone)) return setError('شمارهٔ همراه باید ۱۱ رقمی و با ۰۹ شروع شود.')
    update({ profile: { ...db.profile, name: name.trim(), code: code.trim(), phone } })
    if (setup) go('specialties')
    else {
      back()
      toast('مشخصات ذخیره شد')
    }
  }
  return (
    <>
      <Header title={setup ? 'آشنایی با شما' : 'مشخصات من'} />
      <main className="content stack">
        {setup && <Step n={1} />}
        <div className="ac-portrait">
          <Avatar size={78} />
          <h2>کاردرمانگر</h2>
        </div>
        <Field label="نام و نام خانوادگی">
          <Input
            value={name}
            onChange={(e) => {
              setName(fa(e.target.value))
              setError('')
            }}
            maxLength={70}
          />
        </Field>
        <Field label="شمارهٔ همراه">
          <Input
            dir="ltr"
            inputMode="tel"
            value={fa(phone)}
            readOnly={setup}
            maxLength={11}
            onChange={(e) => {
              setPhone(en(e.target.value))
              setError('')
            }}
          />
        </Field>
        <Field label="شمارهٔ نظام پزشکی (اختیاری)">
          <Input value={fa(code)} maxLength={24} onChange={(e) => setCode(en(e.target.value))} />
        </Field>
        {error && (
          <p className="ac-error" role="alert">
            {error}
          </p>
        )}
        {!setup && (
          <Panel>
            <Row
              title="تخصص و محدودهٔ سنی"
              subtitle={db.profile.specialties.join('، ')}
              leading={<HeartHandshake size={20} />}
              onClick={() => go('specialties', { mode: 'edit' })}
            />
            <Row
              title="روزها و ساعت کاری"
              leading={<Clock3 size={20} />}
              onClick={() => go('hours', { mode: 'edit' })}
            />
          </Panel>
        )}
      </main>
      <Footer>
        <Button full onClick={save}>
          {setup ? 'ادامه' : 'ذخیرهٔ تغییرات'}
        </Button>
      </Footer>
    </>
  )
}
function Choices({
  values,
  options,
  set,
}: {
  values: string[]
  options: string[]
  set: (v: string[]) => void
}) {
  return (
    <div className="ac-choices">
      {Array.from(new Set([...options, ...values])).map((v) => (
        <button
          key={v}
          aria-pressed={values.includes(v)}
          onClick={() => set(values.includes(v) ? values.filter((s) => s !== v) : [...values, v])}
        >
          {values.includes(v) && <Check size={16} />}
          {v}
        </button>
      ))}
    </div>
  )
}
function Expertise() {
  const { db, update, route, go, back, toast } = useApp()
  const edit = route.mode === 'edit'
  const p = db.profile
  const [specialties, setSpec] = useState(p.specialties)
  const [cats, setCats] = useState(p.categories || [])
  const [min, setMin] = useState(String(p.minAge))
  const [max, setMax] = useState(String(p.maxAge))
  const [unit, setUnit] = useState<'ماه' | 'سال'>(p.ageUnit || 'سال')
  const [error, setError] = useState('')
  const save = () => {
    if (!specialties.length) return setError('دست‌کم یک تخصص انتخاب کنید.')
    if (!/^\d+$/.test(min) || !/^\d+$/.test(max) || +min > +max || +max > (unit === 'سال' ? 120 : 1440))
      return setError('بازهٔ سن را به ترتیب و در محدودهٔ صفر تا ۱۲۰ سال وارد کنید.')
    update({
      profile: { ...p, specialties, categories: cats, minAge: +min, maxAge: +max, ageUnit: unit },
    })
    if (edit) {
      back()
      toast('تخصص‌ها ذخیره شد')
    } else go('hours')
  }
  return (
    <>
      <Header title="زمینهٔ فعالیت" />
      <main className="content stack">
        {!edit && <Step n={2} />}
        <Section title="تخصص‌های شما" />
        <Choices
          options={[
            'کاردرمانی جسمی',
            'کاردرمانی کودکان',
            'کاردرمانی ذهنی',
            'سلامت روان',
            'سالمندان',
            'توان‌بخشی دست',
            'توان‌بخشی عصبی',
          ]}
          values={specialties}
          set={(v) => {
            setSpec(v)
            setError('')
          }}
        />
        <Section title="سن مراجعان" />
        <Segment
          options={['سال', 'ماه'].map((v) => ({ label: v, value: v }))}
          value={unit}
          onChange={(v) => {
            if (v === unit) return
            setUnit(v as typeof unit)
            setMin(String(v === 'ماه' ? +min * 12 : Math.floor(+min / 12)))
            setMax(String(v === 'ماه' ? +max * 12 : Math.ceil(+max / 12)))
            setError('')
          }}
        />
        <div className="grid2">
          <Field label={'از (' + unit + ')'}>
            <Input
              inputMode="numeric"
              value={fa(min)}
              maxLength={4}
              onChange={(e) => {
                setMin(en(e.target.value))
                setError('')
              }}
            />
          </Field>
          <Field label={'تا (' + unit + ')'}>
            <Input
              inputMode="numeric"
              value={fa(max)}
              maxLength={4}
              onChange={(e) => {
                setMax(en(e.target.value))
                setError('')
              }}
            />
          </Field>
        </div>
        <Section title="حوزه‌های درمانی" />
        <Choices options={categories} values={cats} set={setCats} />
      </main>
      <Footer className="ac-actions">
        {error && (
          <p role="alert" className="ac-error">
            {error}
          </p>
        )}
        <Button full onClick={save}>
          {edit ? 'ذخیرهٔ تغییرات' : 'ادامه'}
        </Button>
      </Footer>
    </>
  )
}
function Hours() {
  const { db, update, go, route, back, toast } = useApp()
  const edit = route.mode === 'edit'
  const [working, setWorking] = useState(db.profile.days)
  const [start, setStart] = useState(db.profile.start),
    [end, setEnd] = useState(db.profile.end)
  const issue = !working.length
    ? 'یک روز کاری انتخاب کنید.'
    : start >= end
      ? 'پایان کار باید بعد از شروع باشد.'
      : ''
  const save = () => {
    if (issue) return
    update({
      profile: { ...db.profile, days: working, start, end },
      clinics: db.clinics.map((c) =>
        c.id === 'private' ? { ...c, shifts: working, start, end, hours: undefined } : c,
      ),
    })
    if (edit) {
      back()
      toast('ساعت کاری ذخیره شد')
    } else go('practice')
  }
  return (
    <>
      <Header title="برنامهٔ کاری" />
      <main className="content stack">
        {!edit && <Step n={3} />}
        <Section title="روزهای کاری شما" />
        <div className="ac-choices">
          {days.map((day, i) => (
            <button
              key={day}
              aria-pressed={working.includes(i)}
              onClick={() =>
                setWorking(
                  working.includes(i) ? working.filter((d) => d !== i) : [...working, i].sort(),
                )
              }
            >
              {working.includes(i) && <Check size={16} />}
              {day}
            </button>
          ))}
        </div>
        <Section title="ساعت کاری شخصی" />
        <div className="grid2">
          <TimeField label="شروع" value={start} onChange={setStart} />
          <TimeField label="پایان" value={end} onChange={setEnd} />
        </div>
        {issue && (
          <p className="ac-error" role="alert">
            {issue}
          </p>
        )}
        <p className="ac-hint">
          این ساعت‌ها برای تمام روزهای انتخابی جایگزین می‌شوند. برای تعیین ساعت متفاوت هر روز، به «مراکز
          همکاری من» بروید.
        </p>
      </main>
      <Footer>
        <Button disabled={!!issue} full onClick={save}>
          {edit ? 'ذخیرهٔ تغییرات' : 'ادامه'}
        </Button>
      </Footer>
    </>
  )
}
function Practice() {
  const { db, go, update, reset, toast } = useApp()
  const [workspace, setWorkspace] = useState(db.workspace)
  return (
    <>
      <Header title="محل فعالیت" />
      <main className="content stack">
        <Step n={4} />
        <h2>از کجا شروع می‌کنید؟</h2>
        <p className="muted">
          بعداً می‌توانید بین فضاهای کاری جابه‌جا شوید. برای فعالیت مستقل نیازی به عضویت در کلینیک
          ندارید.
        </p>
        <Panel>
          {[...db.clinics, { id: 'all', name: 'همهٔ مراکز و مراجعان شخصی' }].map((c) => (
            <Row
              key={c.id}
              title={c.name}
              leading={c.id === 'private' ? <Home size={21} /> : <Building2 size={21} />}
              trailing={
                <span className={'ac-radio ' + (workspace === c.id ? 'on' : '')}>
                  {workspace === c.id && <Check size={16} />}
                </span>
              }
              onClick={() => setWorkspace(c.id)}
            />
          ))}
        </Panel>
        {db.inviteStatus !== 'accepted' && (
          <Button variant="secondary" onClick={() => go('invite')}>
            پیوستن به مرکز با دعوت‌نامه
          </Button>
        )}
      </main>
      <Footer>
        <Button
          full
          onClick={() => {
            update({ workspace, loggedOut: false })
            reset('home')
            toast('به آراما خوش آمدید')
          }}
        >
          ورود به آراما
        </Button>
      </Footer>
    </>
  )
}

const views = [
  { value: 'day', label: 'روزانه' },
  { value: 'week', label: 'هفتگی' },
  { value: 'month', label: 'ماهانه' },
]
const help = [
  [
    'چگونه جلسه ثبت کنم؟',
    'دکمهٔ میانی پایین صفحه و سپس «ثبت جلسه» را بزنید. برای مراجع شخصی زمان آزاد انتخاب کنید. تغییر نوبت‌های کلینیکی به دسترسی پذیرش بستگی دارد.',
  ],
  [
    'چگونه برنامهٔ هفتگی بسازم؟',
    'از پروندهٔ مراجع، ساخت برنامهٔ درمانی را انتخاب کنید. پس از تعیین بازه و هدف، تمرین‌ها و روزهای انجام را مشخص کنید و پیش‌نمایش را ببینید.',
  ],
  [
    'چرا بعضی اطلاعات نمایش داده نمی‌شود؟',
    'حالت پنهان در «حریم خصوصی» و فضای کاری فعال در «مراکز همکاری من» را بررسی کنید.',
  ],
  [
    'اگر مشکلی پیش آمد چه کنم؟',
    'نسخهٔ نمایشی تنها روی همین دستگاه کار می‌کند. ابتدا فضای ذخیره‌سازی مرورگر و تنظیمات آفلاین را بررسی کنید. پشتیبانی زنده در این نسخه فعال نیست.',
  ],
]
function Preferences() {
  const { db, update, go, confirm, reset, toast } = useApp()
  const s = db.settings
  const [sheet, setSheet] = useState('')
  const set = (settings: Partial<Settings>) => update({ settings: { ...s, ...settings } })
  const close = () => setSheet('')
  const logout = () =>
    confirm(
      'خروج از حساب',
      'اطلاعات نمونه در این دستگاه باقی می‌ماند. از حساب خارج می‌شوید؟',
      () => {
        update({ loggedOut: true })
        reset('welcome')
      },
      true,
    )
  return (
    <>
      <Header title="تنظیمات" />
      <main className="content stack">
        <Panel>
          <Row
            leading={<Avatar size={50} />}
            title={db.profile.name}
            subtitle="مشخصات فردی و حرفه‌ای"
            onClick={() => go('profile')}
          />
        </Panel>
        <Panel>
          <Row
            title="تخصص و سن مراجعان"
            leading={<UserRound size={20} />}
            onClick={() => go('specialties', { mode: 'edit' })}
          />
          <Row
            title="روزها و ساعت کاری"
            leading={<Clock3 size={20} />}
            onClick={() => go('hours', { mode: 'edit' })}
          />
          <Row
            title="مراکز همکاری من"
            leading={<Building2 size={20} />}
            onClick={() => go('clinics')}
          />
        </Panel>
        <Panel>
          <Row title="اعلان‌ها" leading={<Bell size={20} />} onClick={() => setSheet('اعلان‌ها')} />
          <Row
            title="تقویم"
            subtitle={'نمای ' + views.find((v) => v.value === s.view)?.label}
            leading={<CalendarDays size={20} />}
            onClick={() => setSheet('تقویم')}
          />
          <Row
            title="حریم خصوصی"
            subtitle={s.hidden ? 'اطلاعات مراجعان پنهان است' : undefined}
            leading={<LockKeyhole size={20} />}
            onClick={() => setSheet('حریم خصوصی')}
          />
        </Panel>
        <Panel>
          <Row
            title="مدیریت اشتراک"
            leading={<CreditCard size={20} />}
            onClick={() => setSheet('مدیریت اشتراک')}
          />
          <Row
            title="راهنما و پشتیبانی"
            leading={<BookOpen size={20} />}
            onClick={() => setSheet('راهنما و پشتیبانی')}
          />
          <Switch
            label={
              <span className="row">
                <WifiOff size={20} />
                حالت آفلاین آزمایشی
              </span>
            }
            checked={s.offline}
            onChange={(offline) => set({ offline })}
          />
        </Panel>
        <Button className="ac-logout" icon={LogOut} variant="ghost" onClick={logout}>
          خروج از حساب
        </Button>
      </main>
      <Sheet title={sheet} open={!!sheet} onClose={close}>
        {sheet === 'اعلان‌ها' && (
          <>
            <Switch
              label="دریافت اعلان‌ها"
              checked={s.notifications}
              onChange={(notifications) => set({ notifications })}
            />
            {s.notifications && (
              <>
                <Switch
                  label="پیام‌ها و بازخوردها"
                  checked={s.messages}
                  onChange={(messages) => set({ messages })}
                />
                <Switch
                  label="یادآوری جلسه‌ها"
                  checked={s.reminders}
                  onChange={(reminders) => set({ reminders })}
                />
              </>
            )}
            <p className="ac-hint">
              تنظیمات ذخیره می‌شوند. در نسخهٔ نمایشی، اعلان سیستمی ارسال نمی‌شود.
            </p>
          </>
        )}
        {sheet === 'تقویم' && (
          <>
            <h3>نمای پیش‌فرض جلسات</h3>
            <Segment
              value={s.view}
              options={views}
              onChange={(view) => set({ view: view as Settings['view'] })}
            />
            <p className="muted">تقویم شمسی · آغاز هفته شنبه · ساعت ۲۴ ساعته</p>
          </>
        )}
        {sheet === 'حریم خصوصی' && (
          <>
            <Switch
              label="پنهان کردن اطلاعات مراجعان"
              checked={s.hidden}
              onChange={(hidden) => set({ hidden })}
              hint="برای زمانی که صفحه در دید دیگران است."
            />
            <Switch
              label="ورود با اثر انگشت یا چهره"
              checked={s.biometric}
              onChange={(biometric) => {
                if (!biometric) set({ biometric })
                else
                  confirm(
                    'ورود آزمایشی با اثر انگشت یا چهره',
                    'این گزینه تنها تجربهٔ ورود را شبیه‌سازی می‌کند و به حسگر دستگاه دسترسی ندارد. فعال شود؟',
                    () => set({ biometric: true }),
                  )
              }}
              hint="در صفحهٔ ورود پس از خروج از حساب"
            />
            <p className="ac-hint">
              اطلاعات روی همین دستگاه ذخیره می‌شود. در این نسخه هیچ اطلاعات واقعی وارد نکنید.
            </p>
          </>
        )}
        {sheet === 'مدیریت اشتراک' && (
          <>
            <div className="between">
              <h3>اشتراک حرفه‌ای آراما</h3>
              <Badge tone={s.subscription ? 'teal' : 'gray'}>
                {s.subscription ? 'فعال' : 'غیرفعال'}
              </Badge>
            </div>
            <p className="muted">
              تغییر اشتراک نمایشی است. هزینه‌ای دریافت نمی‌شود و همهٔ امکانات نمونه در دسترس می‌ماند.
            </p>
            <Button
              variant={s.subscription ? 'secondary' : 'primary'}
              onClick={() =>
                confirm(
                  s.subscription ? 'لغو اشتراک' : 'فعال‌سازی اشتراک',
                  'تغییر وضعیت اشتراک نمونه را تأیید می‌کنید؟',
                  () => {
                    set({ subscription: !s.subscription })
                    toast('وضعیت اشتراک تغییر کرد')
                  },
                  s.subscription,
                )
              }
            >
              {s.subscription ? 'لغو اشتراک' : 'فعال‌سازی اشتراک'}
            </Button>
          </>
        )}
        {sheet === 'راهنما و پشتیبانی' &&
          help.map(([q, a]) => (
            <details key={q} className="ac-faq">
              <summary>{q}</summary>
              <p className="muted">{a}</p>
            </details>
          ))}
        <Button variant="secondary" onClick={close}>
          بستن
        </Button>
      </Sheet>
    </>
  )
}
