import { useEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  BookOpen,
  CalendarDays,
  ChartNoAxesCombined,
  Check,
  ChevronLeft,
  CirclePlus,
  Clock3,
  Copy,
  Heart,
  ImagePlus,
  Images,
  LibraryBig,
  ListOrdered,
  Minus,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  UserRound,
  Video,
} from 'lucide-react'
import type { Exercise, Patient, Plan, PlanItem } from '../types'
import {
  alternate,
  categories,
  filterExercises,
  initialFilter,
  isEnded,
  levels,
  loadMedia,
  matchesAge,
  periodDays,
  planError,
  repeatPlan,
  saveMedia,
  savePlan,
  task,
  titleKey,
  week,
  type Filter,
} from '../services/plans'
import { monthsOf } from '../services/patients'
import { useApp } from '../hooks/useApp'
import { fa, en, today, addDays, days, dateText, jalali, uid, patientName } from '../utils'
import {
  Header,
  Button,
  IconButton,
  Avatar,
  Field,
  Input,
  Select,
  Textarea,
  DateField,
  Sheet,
  Badge,
  Empty,
  Section,
  Chips,
  Footer,
  Panel,
  Segment,
  Row,
} from '../components'
import './plans.css'

const previews = import.meta.glob('../assets/exercises/*.svg', {
  eager: true,
  import: 'default',
}) as Record<string, string>
const art = (id: string) => previews['../assets/exercises/' + id + '.svg']
const ageLabel = (months: number) =>
  months === 0 ? 'تولد' : fa(months % 12 ? months + ' ماه' : months / 12 + ' سال')
const spanLabel = (e: Exercise) => ageLabel(e.minMonths) + ' تا ' + ageLabel(e.maxMonths)
const num = (value: string) => en(value).replace(/\D/g, '').slice(0, 4)
const options = (labels: string[]) => labels.map((label) => ({ label, value: label }))
const daysLabel = (ds: number[]) => (ds.length === 7 ? 'هر روز' : ds.map((d) => days[d]).join('، '))
const durationLabel = (item: PlanItem) => fa(item.reps + ' نوبت · هر بار ' + item.duration + ' دقیقه')
const exerciseById = (list: Exercise[], id: string) => list.find((v) => v.id === id)!
const nameOf = (p: Patient, hidden: boolean) =>
  patientName(p, hidden) + (hidden ? '' : fa(' · ' + p.age + ' ' + p.unit))

function Media({ id, thumbnail = false }: { id: string; thumbnail?: boolean }) {
  const [file, setFile] = useState<{ src: string; video: boolean } | null>()
  useEffect(() => {
    let src = '',
      mounted = true
    setFile(undefined)
    loadMedia(id).then((blob) => {
      if (!mounted) return
      if (!blob) {
        setFile(null)
        return
      }
      src = URL.createObjectURL(blob)
      setFile({ src, video: blob.type.startsWith('video/') })
    })
    return () => {
      mounted = false
      if (src) URL.revokeObjectURL(src)
    }
  }, [id])
  if (thumbnail) {
    if (!file) return <Images size={24} />
    return file.video ? <Video size={26} /> : <img src={file.src} alt="" />
  }
  if (file === undefined) return <span className="small muted">در حال بارگذاری…</span>
  if (!file) return <span className="small muted">فایل در این دستگاه در دسترس نیست.</span>
  return file.video ? (
    <video className="pl-media" aria-label="فیلم تمرین" controls playsInline src={file.src} />
  ) : (
    <img className="pl-media" alt="تصویر تمرین" src={file.src} />
  )
}

function Thumb({ exercise }: { exercise: Exercise }) {
  const src = art(exercise.id)
  return (
    <span className="pl-thumb" aria-hidden>
      {src ? (
        <img src={src} alt="" />
      ) : exercise.media ? (
        <Media id={exercise.media} thumbnail />
      ) : (
        <Images size={25} />
      )}
    </span>
  )
}
function Attachment({ value, onChange }: { value?: string; onChange: (next?: string) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const { toast } = useApp()
  async function attach(file?: File) {
    if (!file || busy) return
    if (
      !/^(video\/(mp4|webm|quicktime)|image\/(jpeg|png|webp))$/.test(file.type) ||
      file.size > 20 * 1024 * 1024
    ) {
      toast('عکس یا ویدیویی با قالب رایج و حداکثر حجم ۲۰ مگابایت انتخاب کنید.')
      return
    }
    setBusy(true)
    try {
      onChange(await saveMedia(file))
    } catch {
      toast('ذخیرهٔ فایل ممکن نشد. فضای ذخیره‌سازی مرورگر را بررسی کنید.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="pl-attach">
      <input
        type="file"
        hidden
        accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
        ref={input}
        onChange={(e) => {
          void attach(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      {value ? (
        <>
          <Media id={value} />
          <button type="button" className="link" onClick={() => onChange()}>
            برداشتن پیوست
          </button>
        </>
      ) : (
        <Button
          full
          variant="secondary"
          icon={ImagePlus}
          disabled={busy}
          onClick={() => input.current?.click()}
        >
          {busy ? 'در حال ذخیره…' : 'پیوست عکس یا ویدیوی تمرین'}
        </Button>
      )}
    </div>
  )
}

function AgeRange({ filter, set }: { filter: Filter; set: (f: Filter) => void }) {
  return (
    <div className="pl-age">
      <Field label="از سن">
        <Input
          inputMode="numeric"
          value={fa(filter.from)}
          onChange={(e) => set({ ...filter, from: num(e.target.value) })}
          placeholder="۰"
        />
      </Field>
      <Field label="تا سن">
        <Input
          inputMode="numeric"
          value={fa(filter.to)}
          onChange={(e) => set({ ...filter, to: num(e.target.value) })}
          placeholder={filter.unit === 'سال' ? '۱۲۰' : '۱۴۴۰'}
        />
      </Field>
      <Field label="واحد">
        <Select
          value={filter.unit}
          onChange={(e) => set({ ...filter, unit: e.target.value as Filter['unit'] })}
        >
          <option>سال</option>
          <option>ماه</option>
        </Select>
      </Field>
    </div>
  )
}
function ageError(f: Filter) {
  const max = f.unit === 'ماه' ? 1440 : 120
  return +f.from > max || +f.to > max || (f.to !== '' && +f.from > +f.to)
}
function Category({ value, set, all }: { value: string; set: (v: string) => void; all?: boolean }) {
  return (
    <Field label="گروه تمرین">
      <Select value={value} onChange={(e) => set(e.target.value)}>
        {all && <option value="">همهٔ گروه‌ها</option>}
        {categories.map((c) => (
          <option key={c}>{c}</option>
        ))}
      </Select>
    </Field>
  )
}
function Level({ value, set, all }: { value: string; set: (v: string) => void; all?: boolean }) {
  return (
    <Field label="سطح دشواری">
      <Segment
        options={[...(all ? [{ label: 'همه', value: '' }] : []), ...options(levels)]}
        value={value}
        onChange={set}
      />
    </Field>
  )
}
function Counter({
  label,
  value,
  set,
  max,
}: {
  label: string
  value: number
  set: (n: number) => void
  max: number
}) {
  return (
    <div className="between pl-counter">
      <span className="strong">{label}</span>
      <div className="row">
        <IconButton
          icon={Minus}
          label={'کاهش ' + label}
          onClick={() => set(value - 1)}
          disabled={value <= 1}
        />
        <span aria-live="polite">{fa(value)}</span>
        <IconButton
          icon={Plus}
          label={'افزایش ' + label}
          onClick={() => set(value + 1)}
          disabled={value >= max}
        />
      </div>
    </div>
  )
}

function ExerciseEditor({ initial, done }: { initial?: Exercise; done: (e: Exercise) => void }) {
  const { db, update, toast } = useApp()
  const [e, set] = useState<Exercise>(
    () =>
      initial || {
        id: uid(),
        title: '',
        personal: true,
        instructions: '',
        minMonths: 0,
        maxMonths: 0,
        level: levels[0],
        category: categories[0],
        duration: 5,
      },
  )
  const [ages, setAges] = useState<Filter>(() => {
    if (!initial) return initialFilter
    const f = initial.minMonths % 12 || initial.maxMonths % 12 ? 1 : 12
    return {
      ...initialFilter,
      from: String(initial.minMonths / f),
      to: String(initial.maxMonths / f),
      unit: f === 12 ? 'سال' : 'ماه',
    }
  })
  const [validate, setValidate] = useState(false)
  const ageInvalid = ageError(ages) || !ages.from || !ages.to
  function submit() {
    if (ageInvalid || !e.instructions.trim() || !e.title.trim()) {
      setValidate(true)
      toast('نام، بازهٔ سنی و روش انجام تمرین را کامل کنید.')
      return
    }
    const factor = ages.unit === 'سال' ? 12 : 1
    const next = {
      ...e,
      title: e.title.trim(),
      instructions: e.instructions.trim(),
      minMonths: +ages.from * factor,
      maxMonths: +ages.to * factor,
    }
    update({ exercises: [next, ...db.exercises.filter((v) => v.id !== next.id)] })
    done(next)
    toast('تمرین ذخیره شد.')
  }
  return (
    <div className="stack">
      <Field
        label="نام تمرین"
        error={validate && !e.title.trim() ? 'نام تمرین را بنویسید.' : undefined}
      >
        <Input
          maxLength={55}
          value={e.title}
          placeholder="مثلاً مرتب کردن کارت‌ها"
          onChange={(ev) => set({ ...e, title: fa(ev.target.value) })}
        />
      </Field>
      <Category value={e.category} set={(category) => set({ ...e, category })} />
      <Level value={e.level} set={(level) => set({ ...e, level })} />
      <Counter
        label="مدت (دقیقه)"
        value={e.duration}
        set={(duration) => set({ ...e, duration })}
        max={120}
      />
      <AgeRange filter={ages} set={setAges} />
      {ageInvalid && validate && (
        <p className="pl-error" role="alert">
          بازهٔ سنی را به ترتیب از ۰ تا ۱۲۰ سال وارد کنید.
        </p>
      )}
      <Field
        label="روش انجام تمرین"
        error={validate && !e.instructions.trim() ? 'روش انجام تمرین را بنویسید.' : undefined}
      >
        <Textarea
          value={e.instructions}
          rows={4}
          maxLength={1200}
          placeholder="مراحل انجام تمرین را به زبان ساده بنویسید."
          onChange={(ev) => set({ ...e, instructions: fa(ev.target.value) })}
        />
      </Field>
      <Attachment value={e.media} onChange={(media) => set((cur) => ({ ...cur, media }))} />
      <Button full onClick={submit}>
        {initial ? 'ذخیرهٔ تغییرات' : 'ذخیرهٔ تمرین'}
      </Button>
    </div>
  )
}

function ExerciseSummary({ e }: { e: Exercise }) {
  return (
    <>
      {e.media ? (
        <Media id={e.media} />
      ) : (
        art(e.id) && <img className="pl-hero" alt={e.title} src={art(e.id)} />
      )}
      <div>
        <p className="muted small">{e.category}</p>
        <h1>{e.title}</h1>
      </div>
      <div className="row pl-wrap">
        <Badge tone="teal">{fa(e.duration)} دقیقه</Badge>
        <Badge tone="blue">{e.level}</Badge>
        <Badge tone="gray">{spanLabel(e)}</Badge>
      </div>
      <div>
        <h3>روش انجام</h3>
        <p className="pl-prose">{e.instructions}</p>
      </div>
    </>
  )
}
function Favorite({ e }: { e: Exercise }) {
  const { db, update } = useApp()
  return (
    <button
      className="pl-heart"
      type="button"
      aria-label={(e.favorite ? 'حذف از علاقه‌مندی‌ها، ' : 'افزودن به علاقه‌مندی‌ها، ') + e.title}
      aria-pressed={!!e.favorite}
      onClick={() =>
        update({
          exercises: db.exercises.map((v) => (v.id === e.id ? { ...v, favorite: !v.favorite } : v)),
        })
      }
    >
      <Heart size={19} fill={e.favorite ? 'currentColor' : 'none'} />
    </button>
  )
}
type Picking = { items: PlanItem[]; toggle: (e: Exercise) => void; patient?: Patient }
function ExerciseGrid({ picking }: { picking?: Picking }) {
  const { db, go } = useApp()
  const [scope, setScope] = useState('all')
  const [query, setQuery] = useState('')
  const [f, setF] = useState<Filter>(initialFilter)
  const [temp, setTemp] = useState<Filter>(f)
  const [modal, setModal] = useState('')
  const [detail, setDetail] = useState<Exercise>()
  const list = filterExercises(db.exercises, scope, query, f)
  const close = () => setModal('')
  const selected = (e: Exercise) => !!picking?.items.some((i) => i.exerciseId === e.id)
  const reset = () => {
    setF(initialFilter)
    setQuery('')
    setScope('all')
  }
  const filtered = !!(f.from || f.to || f.category || f.level)
  return (
    <>
      <div className="row">
        <div className="grow pl-search">
          <Search size={18} />
          <Input
            value={query}
            aria-label="جست‌وجوی تمرین"
            placeholder="جست‌وجوی تمرین یا گروه"
            onChange={(e) => setQuery(fa(e.target.value))}
          />
        </div>
        <IconButton
          className={filtered ? 'pl-filter active' : 'pl-filter'}
          icon={SlidersHorizontal}
          label="فیلتر تمرین‌ها"
          onClick={() => {
            setTemp(f)
            setModal('filters')
          }}
        />
      </div>
      <Chips
        className="underlined fitted"
        options={[
          { label: 'همه', value: 'all' },
          { label: 'علاقه‌مندی‌ها', value: 'favorite' },
          { label: 'اخیر', value: 'recent' },
          { label: 'تمرین‌های من', value: 'personal' },
        ]}
        value={scope}
        onChange={setScope}
      />
      {filtered && (
        <div className="row pl-wrap">
          {f.category && <Badge tone="teal">{f.category}</Badge>}
          {f.level && <Badge tone="teal">{f.level}</Badge>}
          {(f.from || f.to) && (
            <Badge tone="teal">
              {fa((f.from || '۰') + ' تا ' + (f.to || (f.unit === 'سال' ? 120 : 1440)) + ' ' + f.unit)}
            </Badge>
          )}
          <button className="link" onClick={() => setF(initialFilter)}>
            پاک کردن
          </button>
        </div>
      )}
      {picking && (
        <div className="between pl-tools">
          <span className="muted small">{fa(picking.items.length)} تمرین انتخاب شده</span>
          <button className="link row" onClick={() => setModal('custom')}>
            <Plus size={17} />
            تمرین جدید
          </button>
        </div>
      )}
      {list.length ? (
        <div className="pl-grid">
          {list.map((e) => {
            const chosen = selected(e)
            return (
              <article key={e.id} className={'pl-card' + (chosen ? ' selected' : '')}>
                <button
                  type="button"
                  className="pl-tile"
                  onClick={() => {
                    if (picking) {
                      setDetail(e)
                      setModal('preview')
                    } else go('exercise', { id: e.id })
                  }}
                >
                  <Thumb exercise={e} />
                  <span className="pl-title">{e.title}</span>
                  <span className="pl-meta">
                    <Clock3 size={14} /> {fa(e.duration)} دقیقه · {e.level}
                  </span>
                </button>
                {picking ? (
                  <button
                    className="pl-choose"
                    type="button"
                    aria-label={(chosen ? 'برداشتن ' : 'انتخاب ') + e.title}
                    aria-pressed={chosen}
                    onClick={() => picking.toggle(e)}
                  >
                    {chosen ? <Check size={20} /> : <Plus size={20} />}
                  </button>
                ) : (
                  <Favorite e={e} />
                )}
              </article>
            )
          })}
        </div>
      ) : (
        <Empty
          title="تمرینی پیدا نشد"
          text={
            scope === 'personal'
              ? 'تمرین‌های ساخته‌شدهٔ شما اینجا نمایش داده می‌شوند.'
              : 'عبارت جست‌وجو یا فیلترها را تغییر دهید.'
          }
          icon={Search}
          action={
            <Button variant="secondary" onClick={reset}>
              همهٔ تمرین‌ها
            </Button>
          }
        />
      )}
      <Sheet title="فیلتر تمرین‌ها" open={modal === 'filters'} onClose={close}>
        <div className="stack">
          <Category all value={temp.category} set={(category) => setTemp({ ...temp, category })} />
          <Level all value={temp.level} set={(level) => setTemp({ ...temp, level })} />
          <AgeRange filter={temp} set={setTemp} />
          {ageError(temp) && (
            <p role="alert" className="pl-error">
              بازهٔ سنی معتبر نیست.
            </p>
          )}
          {picking?.patient && (
            <button
              className="link"
              onClick={() => {
                const months = monthsOf(picking.patient!)
                const age = String(months % 12 ? months : months / 12)
                setTemp({ ...temp, unit: months % 12 ? 'ماه' : 'سال', from: age, to: age })
              }}
            >
              متناسب با سن مراجع
            </button>
          )}
          <div className="row">
            <Button
              full
              disabled={ageError(temp)}
              onClick={() => {
                setF(temp)
                close()
              }}
            >
              اعمال فیلتر
            </Button>
            <Button variant="ghost" onClick={() => setTemp(initialFilter)}>
              پاک‌سازی
            </Button>
          </div>
        </div>
      </Sheet>
      <Sheet title="پیش‌نمایش تمرین" open={modal === 'preview'} onClose={close}>
        {detail && picking && (
          <div className="stack">
            <ExerciseSummary e={detail} />
            <Button
              full
              onClick={() => {
                picking.toggle(detail)
                close()
              }}
            >
              {selected(detail) ? 'حذف از برنامه' : 'افزودن به برنامه'}
            </Button>
          </div>
        )}
      </Sheet>
      <Sheet title="تمرین جدید" open={modal === 'custom'} onClose={close}>
        {modal === 'custom' && picking && (
          <ExerciseEditor
            done={(e) => {
              picking.toggle(e)
              reset()
              close()
            }}
          />
        )}
      </Sheet>
    </>
  )
}

function DayPicker({ selected, set }: { selected: number[]; set: (ds: number[]) => void }) {
  return (
    <div className="pl-week" role="group" aria-label="روزهای تمرین">
      {days.map((d, i) => (
        <button
          key={d}
          type="button"
          aria-label={d}
          aria-pressed={selected.includes(i)}
          onClick={() =>
            set(selected.includes(i) ? selected.filter((n) => n !== i) : [...selected, i].sort())
          }
        >
          <span>{d[0]}</span>
        </button>
      ))}
    </div>
  )
}
function ItemForm({
  initial,
  e,
  save,
}: {
  initial: PlanItem
  e: Exercise
  save: (item: PlanItem) => void
}) {
  const [v, set] = useState(initial)
  return (
    <div className="stack">
      <div className="row">
        <Thumb exercise={e} />
        <div>
          <h3>{e.title}</h3>
          <p className="muted small">{e.category}</p>
        </div>
      </div>
      <DayPicker selected={v.days} set={(days) => set({ ...v, days })} />
      {!v.days.length && (
        <p role="alert" className="pl-error">
          حداقل یک روز انتخاب کنید.
        </p>
      )}
      <Counter
        label="دقیقه در هر نوبت"
        value={v.duration}
        set={(duration) => set({ ...v, duration })}
        max={120}
      />
      <Counter label="تکرار در روز" value={v.reps} set={(reps) => set({ ...v, reps })} max={30} />
      <Level value={v.level} set={(level) => set({ ...v, level })} />
      <Field
        label="راهنمای اختصاصی مراجع"
        hint="این توضیحات در کنار روش انجام تمرین نمایش داده می‌شود."
      >
        <Textarea
          value={v.instructions}
          maxLength={800}
          placeholder="مثلاً ابتدا با دو رنگ شروع کنید."
          onChange={(ev) => set({ ...v, instructions: fa(ev.target.value) })}
        />
      </Field>
      <Attachment value={v.media} onChange={(media) => set((cur) => ({ ...cur, media }))} />
      <Button full disabled={!v.days.length} onClick={() => save(v)}>
        ذخیرهٔ تنظیمات تمرین
      </Button>
    </div>
  )
}

function Schedule({ items, set }: { items: PlanItem[]; set: (items: PlanItem[]) => void }) {
  const { db } = useApp()
  const [reorder, sort] = useState(false)
  const [index, select] = useState<number | null>(null)
  const current = index == null ? undefined : items[index]
  const common = items.every((i) => i.days.join() === items[0].days.join())
  const daily = common && items[0]?.days.length === 7
  function move(from: number, to: number) {
    if (to < 0 || to >= items.length) return
    const next = [...items]
    next.splice(to, 0, ...next.splice(from, 1))
    set(next)
  }
  const previousDays = useRef(new Map<string, number[]>())
  const batch = (days: number[]) => set(items.map((i) => ({ ...i, days })))
  return (
    <>
      <Segment
        value={daily ? 'daily' : 'weekly'}
        options={[
          { label: 'هفتگی', value: 'weekly' },
          { label: 'هر روز', value: 'daily' },
        ]}
        onChange={(mode) => {
          if (mode === 'daily' && !daily) {
            previousDays.current = new Map(items.map((item) => [item.exerciseId, item.days]))
            batch(week)
          } else if (mode === 'weekly' && daily) {
            set(
              items.map((item) => ({
                ...item,
                days: previousDays.current.get(item.exerciseId) ?? alternate,
              })),
            )
          }
        }}
      />
      {!daily && (
        <div>
          <DayPicker selected={common ? items[0].days : []} set={batch} />
          <p className={common && !items[0].days.length ? 'pl-error' : 'small muted'}>
            {common
              ? 'انتخاب روزها برای همهٔ تمرین‌ها اعمال می‌شود.'
              : 'روزها متفاوت‌اند. انتخاب دوباره، همهٔ تمرین‌ها را هم‌زمان می‌کند.'}
          </p>
        </div>
      )}
      <Section
        title={fa(items.length) + ' تمرین'}
        action={
          items.length > 1 && (
            <button className="link row" onClick={() => sort(!reorder)}>
              {reorder ? <Check size={17} /> : <ListOrdered size={17} />}
              {reorder ? 'پایان مرتب‌سازی' : 'تغییر ترتیب'}
            </button>
          )
        }
      />
      <Panel className="pl-items">
        {items.map((i, k) => {
          const e = exerciseById(db.exercises, i.exerciseId)
          return reorder ? (
            <div key={e.id} className="item-row row">
              <Thumb exercise={e} />
              <span className="grow strong">{e.title}</span>
              <IconButton
                label={'بالا بردن ' + e.title}
                icon={ArrowUp}
                disabled={!k}
                onClick={() => move(k, k - 1)}
              />
              <IconButton
                label={'پایین بردن ' + e.title}
                icon={ArrowDown}
                disabled={k === items.length - 1}
                onClick={() => move(k, k + 1)}
              />
            </div>
          ) : (
            <Row
              key={e.id}
              leading={<Thumb exercise={e} />}
              title={e.title}
              subtitle={
                <>
                  {durationLabel(i)}
                  <br />
                  {daysLabel(i.days)}
                </>
              }
              trailing={<Pencil size={17} color="var(--teal)" />}
              onClick={() => select(k)}
            />
          )
        })}
      </Panel>
      <p className="small muted">برای تنظیم زمان، تکرار، سطح دشواری یا توضیحات، روی تمرین بزنید.</p>
      <Sheet title="تنظیمات تمرین" open={!!current} onClose={() => select(null)}>
        {current && (
          <ItemForm
            initial={current}
            e={exerciseById(db.exercises, current.exerciseId)}
            save={(item) => {
              set(items.map((i, k) => (k === index ? item : i)))
              select(null)
            }}
          />
        )}
      </Sheet>
    </>
  )
}

function PlanPreview({ plan }: { plan: Plan }) {
  const { db, go } = useApp()
  const patient = db.patients.find((p) => p.id === plan.patientId)
  const total = plan.items.reduce((s, i) => s + i.days.length * i.reps * i.duration, 0)
  const activeDays = week.filter((d) => plan.items.some((i) => i.days.includes(d)))
  return (
    <>
      {patient && (
        <Row
          title={patientName(patient, db.settings.hidden)}
          subtitle={db.settings.hidden ? undefined : patient.category}
          leading={<Avatar patient={patient} />}
          onClick={() => go('patient', { id: patient.id })}
        />
      )}
      <div className="pl-overview">
        <h2>{plan.title || 'بدون عنوان'}</h2>
        {plan.goal && <p className="pl-prose">{plan.goal}</p>}
        <div className="row pl-wrap">
          <CalendarDays size={16} />
          {plan.status === 'template' ? (
            fa(periodDays(plan) + ' روز')
          ) : (
            <>
              {jalali(plan.start)} تا {jalali(plan.end)}
            </>
          )}
        </div>
        <div className="pl-summary">
          {fa(
            plan.items.length + ' تمرین · ' + activeDays.length + ' روز · ' + total + ' دقیقه در هفته',
          )}
        </div>
      </div>
      {plan.items.length > 0 && (
        <div>
          <Section title="برنامهٔ هفتگی" />
          <div className="pl-bars">
            {days.map((d, index) => {
              const minutes = plan.items.reduce(
                (n, i) => n + (i.days.includes(index) ? i.duration * i.reps : 0),
                0,
              )
              return (
                <div
                  key={d}
                  aria-label={d + '، ' + fa(minutes) + ' دقیقه'}
                  className={minutes ? 'active' : ''}
                >
                  <span>{d[0]}</span>
                  <b>{minutes ? fa(minutes) : '–'}</b>
                </div>
              )
            })}
          </div>
          <p className="small muted">مجموع زمان تمرین در هر روز، به دقیقه</p>
        </div>
      )}
      {plan.items.map((i, k) => {
        const e = exerciseById(db.exercises, i.exerciseId)
        return (
          <details key={e.id} className="pl-disclosure">
            <summary>
              <Thumb exercise={e} />
              <div className="grow">
                <h3>
                  {fa(k + 1)}. {e.title}
                </h3>
                <p className="small muted">
                  {durationLabel(i)} · {i.level}
                </p>
                <p className="small muted">{daysLabel(i.days)}</p>
              </div>
              <ChevronLeft size={18} />
            </summary>
            <div className="stack">
              <p className="pl-prose">{e.instructions}</p>
              {i.instructions && (
                <div>
                  <h3>راهنمای اختصاصی</h3>
                  <p className="pl-prose">{i.instructions}</p>
                </div>
              )}
              {i.media && <Media id={i.media} />}
            </div>
          </details>
        )
      })}
    </>
  )
}

function PatientChoice({ id, choose }: { id: string; choose: (p: Patient) => void }) {
  const { db } = useApp()
  const [query, setQuery] = useState('')
  const names = db.patients.filter(
    (p) => !p.archived && titleKey(patientName(p, db.settings.hidden)).includes(titleKey(query)),
  )
  return (
    <>
      <Input
        aria-label="جست‌وجوی مراجع"
        placeholder="جست‌وجوی مراجع"
        value={query}
        onChange={(e) => setQuery(fa(e.target.value))}
      />
      <div>
        {names.map((p) => (
          <Row
            key={p.id}
            leading={<Avatar patient={p} />}
            title={nameOf(p, db.settings.hidden)}
            subtitle={db.settings.hidden ? undefined : p.category}
            trailing={id === p.id ? <Check color="var(--teal)" /> : undefined}
            onClick={() => choose(p)}
          />
        ))}
        {!names.length && <Empty icon={UserRound} title="مراجع فعالی پیدا نشد" />}
      </div>
    </>
  )
}

function TemplateSheet({ plan, onClose }: { plan: Plan; onClose: () => void }) {
  const { db, update, toast } = useApp()
  const [title, setTitle] = useState(plan.title)
  const [goal, setGoal] = useState(plan.goal)
  function save() {
    const template: Plan = {
      ...repeatPlan({ ...plan, title: title.trim(), goal: goal.trim() }, 'duplicate', '', db.exercises),
      status: 'template',
    }
    update({ plans: [template, ...db.plans] })
    onClose()
    toast('الگو در برنامه‌های درمانی ذخیره شد.')
  }
  return (
    <>
      <p className="muted">
        الگو بدون مشخصات مراجع، پیوست‌ها و توضیحات اختصاصی ذخیره می‌شود. نام و هدف الگو را بدون اطلاعات
        شخصی بنویسید.
      </p>
      <Field label="نام الگو">
        <Input value={title} maxLength={70} onChange={(e) => setTitle(fa(e.target.value))} />
      </Field>
      <Field label="هدف درمانی">
        <Textarea value={goal} maxLength={600} onChange={(e) => setGoal(fa(e.target.value))} />
      </Field>
      <Button full icon={Bookmark} onClick={save} disabled={!title.trim() || !goal.trim()}>
        ذخیرهٔ الگو
      </Button>
    </>
  )
}
const stageLabels = ['اطلاعات برنامه', 'انتخاب تمرین‌ها', 'زمان‌بندی تمرین‌ها', 'پیش‌نمایش برنامه']
function Builder() {
  const { route, db, back, replace, update, toast, confirm } = useApp()
  const origin = db.plans.find((p) => p.id === route.id)
  const renewal = route.mode === 'renew'
  const [p, set] = useState<Plan>(() =>
    repeatPlan(
      origin,
      route.mode,
      route.patientId,
      db.exercises,
      db.exercises.find((e) => e.id === route.exerciseId),
    ),
  )
  const [stage, setStage] = useState(1)
  const [modal, setModal] = useState('')
  const [showError, validate] = useState(false)
  const start = useRef<HTMLDivElement>(null)
  const patient = db.patients.find((v) => v.id === p.patientId)
  const close = () => setModal('')
  const editing = p.status !== 'draft' || !!p.sourceId
  const templates = db.plans.filter((v) => v.status === 'template')
  const warning = patient
    ? p.items.filter((i) => !matchesAge(exerciseById(db.exercises, i.exerciseId), monthsOf(patient)))
    : []
  const error = planError(p, stage, db.patients)
  function jump(n: number) {
    validate(false)
    setStage(n)
    start.current?.closest('.screen')?.scrollTo({ top: 0 })
  }
  function setItems(items: PlanItem[]) {
    set({ ...p, items })
  }
  function toggle(e: Exercise) {
    setItems(
      p.items.some((i) => i.exerciseId === e.id)
        ? p.items.filter((i) => i.exerciseId !== e.id)
        : [...p.items, task(e)],
    )
  }
  function persist(draft: boolean) {
    const { saved, plans } = savePlan(
      db.plans,
      { ...p, title: p.title.trim(), goal: p.goal.trim() },
      draft,
    )
    const exercises = draft
      ? db.exercises
      : db.exercises.map((e) =>
          p.items.some((i) => i.exerciseId === e.id) ? { ...e, recent: Date.now() } : e,
        )
    const feedback = draft
      ? db.feedback
      : db.feedback.map((f) =>
          f.kind === 'renew' && f.patientId === p.patientId && p.end > addDays(today, 7) && editing
            ? { ...f, read: true }
            : f,
        )
    update({ plans, exercises, feedback })
    replace('plan', { id: saved.id })
    toast(
      draft
        ? 'پیش‌نویس ذخیره شد.'
        : editing
          ? 'برنامه به‌روزرسانی شد.'
          : 'برنامه به مراجع اختصاص یافت.',
    )
  }
  function advance() {
    validate(true)
    if (error) {
      toast(error)
      return
    }
    if (stage < 4) {
      jump(stage + 1)
      return
    }
    for (let s = 1; s < 4; s++) {
      const msg = planError(p, s, db.patients)
      if (msg) {
        jump(s)
        validate(true)
        toast(msg)
        return
      }
    }
    confirm(
      editing ? 'به‌روزرسانی برنامه' : 'اختصاص برنامه',
      'برنامهٔ «' +
        p.title +
        '» برای ' +
        patientName(patient, db.settings.hidden) +
        ' ' +
        (editing ? 'به‌روزرسانی' : 'ثبت') +
        ' می‌شود. این نسخه پیامی ارسال نمی‌کند.',
      () => persist(false),
    )
  }
  function leave() {
    if (stage > 1) {
      jump(stage - 1)
      return
    }
    if (p !== origin && (p.title || p.items.length || p.goal || p.patientId)) {
      confirm(
        'خروج از برنامه‌ساز',
        'تغییرات ذخیره‌نشده از دست می‌روند. از برنامه‌ساز خارج می‌شوید؟',
        back,
        true,
      )
    } else back()
  }
  return (
    <>
      <Header
        title={renewal ? 'تمدید برنامه' : editing ? 'ویرایش برنامه' : 'برنامهٔ درمانی جدید'}
        back={leave}
        action={
          <button className="link" onClick={() => persist(true)}>
            ذخیرهٔ پیش‌نویس
          </button>
        }
      />
      <main className="content stack">
        <div ref={start}>
          <div className="pl-progress" aria-label={fa('مرحلهٔ ' + stage + ' از ۴')}>
            {stageLabels.map((s, k) => (
              <span key={s} className={stage > k ? 'active' : ''} />
            ))}
          </div>
          <div className="between">
            <h2>{stageLabels[stage - 1]}</h2>
            <span className="muted small">{fa(stage)} از ۴</span>
          </div>
        </div>
        {stage === 1 && (
          <>
            {!editing && templates.length > 0 && (
              <Button variant="secondary" icon={Bookmark} full onClick={() => setModal('reuse')}>
                شروع از روی الگو
              </Button>
            )}
            <Panel>
              <Row
                leading={
                  patient ? (
                    <Avatar patient={patient} />
                  ) : (
                    <span className="tile tone-teal">
                      <UserRound size={21} />
                    </span>
                  )
                }
                title={patient ? nameOf(patient, db.settings.hidden) : 'انتخاب مراجع'}
                subtitle={patient && !db.settings.hidden ? patient.category : undefined}
                onClick={editing ? undefined : () => setModal('patients')}
              />
            </Panel>
            <Field
              label="عنوان برنامه"
              error={showError && !p.title.trim() ? 'عنوان را بنویسید.' : undefined}
            >
              <Input
                value={p.title}
                maxLength={70}
                placeholder="مثلاً هماهنگی دست و چشم"
                onChange={(e) => set({ ...p, title: fa(e.target.value) })}
              />
            </Field>
            <Field
              label="هدف درمانی"
              error={showError && !p.goal.trim() ? 'هدف را بنویسید.' : undefined}
            >
              <Textarea
                rows={3}
                value={p.goal}
                maxLength={600}
                placeholder="انتظار دارید مراجع چه کاری را انجام دهد؟"
                onChange={(e) => set({ ...p, goal: fa(e.target.value) })}
              />
            </Field>
            {!p.goal && patient?.goals?.trim() && (
              <button
                className="link pl-use-goal"
                onClick={() => set({ ...p, goal: patient.goals!.trim().split('\n')[0].slice(0, 600) })}
              >
                استفاده از هدف ثبت‌شده در پرونده
              </button>
            )}
            <div className="grid2 pl-dates">
              <DateField
                label="تاریخ شروع"
                value={p.start}
                onChange={(start) =>
                  set({ ...p, start, end: addDays(start, Math.max(0, periodDays(p) - 1)) })
                }
              />
              <DateField label="تاریخ پایان" value={p.end} onChange={(end) => set({ ...p, end })} />
            </div>
            <Chips
              className="pl-period"
              options={[1, 2, 4, 6, 8].map((n) => ({ label: fa(n) + ' هفته', value: String(n * 7) }))}
              value={String(periodDays(p))}
              onChange={(n) => set({ ...p, end: addDays(p.start, +n - 1) })}
            />
          </>
        )}
        {stage === 2 && <ExerciseGrid picking={{ items: p.items, toggle, patient }} />}
        {stage === 3 && <Schedule items={p.items} set={setItems} />}
        {(stage === 3 || stage === 4) && warning.length > 0 && (
          <div className="pl-warning">
            {warning.map((i) => exerciseById(db.exercises, i.exerciseId).title).join('، ')} خارج از بازهٔ
            سنی مراجع است. پیش از اختصاص، انتخاب خود را بررسی کنید.
          </div>
        )}
        {stage === 4 && (
          <>
            <PlanPreview plan={p} />
            <Button variant="secondary" icon={Bookmark} full onClick={() => setModal('template')}>
              ذخیره به‌عنوان الگو
            </Button>
          </>
        )}
        {showError && error && (
          <p className="pl-error" role="alert">
            {error}
          </p>
        )}
      </main>
      <Footer className="pl-footer">
        {stage > 1 && (
          <Button variant="ghost" onClick={() => jump(stage - 1)}>
            قبلی
          </Button>
        )}
        <Button full onClick={advance}>
          {stage === 4 ? (editing ? 'ذخیرهٔ تغییرات' : 'اختصاص برنامه') : stageLabels[stage]}
        </Button>
      </Footer>
      <Sheet open={modal === 'patients'} title="انتخاب مراجع" onClose={close}>
        <PatientChoice
          id={p.patientId}
          choose={(pt) => {
            set({ ...p, patientId: pt.id })
            close()
          }}
        />
      </Sheet>
      <Sheet open={modal === 'reuse'} title="انتخاب الگوی درمانی" onClose={close}>
        {templates.map((v) => (
          <Row
            key={v.id}
            leading={<Bookmark color="var(--teal)" />}
            title={v.title}
            subtitle={fa(v.items.length + ' تمرین · ' + periodDays(v) + ' روز')}
            onClick={() => {
              const useTemplate = () => {
                set({ ...repeatPlan(v, 'duplicate', p.patientId, db.exercises), id: p.id })
                close()
              }
              if (p.items.length || p.title || p.goal)
                confirm(
                  'استفاده از الگو',
                  'عنوان، هدف، بازه و تمرین‌های فعلی با این الگو جایگزین می‌شوند.',
                  useTemplate,
                )
              else useTemplate()
            }}
          />
        ))}
      </Sheet>
      <Sheet open={modal === 'template'} title="ذخیرهٔ الگو" onClose={close}>
        <TemplateSheet plan={p} onClose={close} />
      </Sheet>
    </>
  )
}

function Status({ p }: { p: Plan }) {
  if (p.status === 'template') return <Badge tone="purple">الگو</Badge>
  if (p.status === 'draft') return <Badge tone="gray">پیش‌نویس</Badge>
  if (isEnded(p)) return <Badge tone="gray">پایان‌یافته</Badge>
  if (p.start > today) return <Badge tone="blue">در انتظار شروع</Badge>
  return p.end <= addDays(today, 3) ? <Badge tone="amber">نزدیک به پایان</Badge> : <Badge>فعال</Badge>
}

function PlanList() {
  const { db, route, go } = useApp()
  const [tab, change] = useState(route.tab || 'active')
  const [query, set] = useState('')
  const list = db.plans.filter((p) => {
    const patient = db.patients.find((v) => v.id === p.patientId)
    return (
      (isEnded(p) ? 'ended' : p.status) === tab &&
      (!route.patientId || route.patientId === p.patientId || p.status === 'template') &&
      titleKey(p.title + (patient ? patientName(patient, db.settings.hidden) : '')).includes(
        titleKey(query),
      )
    )
  })
  const add = () => go('planForm', { patientId: route.patientId })
  return (
    <>
      <Header
        title="برنامه‌های درمانی"
        action={<IconButton icon={Plus} label="برنامهٔ درمانی جدید" onClick={add} />}
      />
      <main className="content stack">
        <Input
          aria-label="جست‌وجوی برنامه"
          value={query}
          placeholder="نام مراجع یا عنوان برنامه"
          onChange={(e) => set(fa(e.target.value))}
        />
        <Chips
          className="underlined fitted"
          options={[
            { label: 'فعال', value: 'active' },
            { label: 'پیش‌نویس', value: 'draft' },
            { label: 'الگوها', value: 'template' },
            { label: 'پایان‌یافته', value: 'ended' },
          ]}
          value={tab}
          onChange={change}
        />
        {list.length ? (
          <Panel>
            {list.map((p) => {
              const pt = db.patients.find((v) => v.id === p.patientId)
              const date =
                p.status === 'template' ? fa(periodDays(p) + ' روز') : 'تا ' + dateText(p.end)
              return (
                <Row
                  key={p.id}
                  leading={
                    pt ? (
                      <Avatar patient={pt} />
                    ) : (
                      <span className="tile tone-teal">
                        <BookOpen size={20} />
                      </span>
                    )
                  }
                  title={p.title || 'بدون عنوان'}
                  subtitle={
                    <>
                      {pt && (
                        <>
                          {patientName(pt, db.settings.hidden)}
                          <br />
                        </>
                      )}
                      {fa(p.items.length)} تمرین · {date}
                    </>
                  }
                  trailing={<Status p={p} />}
                  onClick={() => go('plan', { id: p.id, patientId: route.patientId })}
                />
              )
            })}
          </Panel>
        ) : (
          <Empty
            icon={BookOpen}
            title="برنامه‌ای پیدا نشد"
            action={
              <Button variant="secondary" onClick={add}>
                ساخت برنامهٔ درمانی
              </Button>
            }
          />
        )}
        <Button variant="secondary" icon={LibraryBig} full onClick={() => go('library')}>
          کتابخانهٔ تمرین‌ها
        </Button>
      </main>
    </>
  )
}

function PlanDetail({ p }: { p: Plan }) {
  const { db, go, route, confirm, update, back } = useApp()
  const [template, setTemplate] = useState(false)
  const isTemplate = p.status === 'template'
  const draft = p.status === 'draft'
  const duplicate = () => go('planForm', { id: p.id, mode: 'duplicate', patientId: route.patientId })
  const edit = () => go('planForm', { id: p.id })
  function remove() {
    confirm(
      'حذف ' + (isTemplate ? 'الگو' : 'پیش‌نویس'),
      'این مورد حذف شود؟',
      () => {
        update({ plans: db.plans.filter((v) => v.id !== p.id) })
        back()
      },
      true,
    )
  }
  return (
    <>
      <Header title={isTemplate ? 'الگوی درمانی' : 'برنامهٔ درمانی'} action={<Status p={p} />} />
      <main className="content stack">
        <PlanPreview plan={p} />
        {!draft && !isTemplate && (
          <Panel>
            <Row
              title="روند پیشرفت"
              leading={<ChartNoAxesCombined size={20} />}
              onClick={() => go('progress', { id: p.patientId, patientId: p.patientId })}
            />
            <Row title="ساخت نسخهٔ دیگر" leading={<Copy size={20} />} onClick={duplicate} />
            <Row
              title="ذخیره به‌عنوان الگو"
              leading={<Bookmark size={20} />}
              onClick={() => setTemplate(true)}
            />
          </Panel>
        )}
        {(draft || isTemplate) && (
          <Button variant="ghost" icon={Trash2} onClick={remove}>
            حذف {draft ? 'پیش‌نویس' : 'الگو'}
          </Button>
        )}
      </main>
      <Footer>
        {draft ? (
          <Button full icon={Pencil} onClick={edit}>
            ادامهٔ ویرایش
          </Button>
        ) : isTemplate ? (
          <Button full icon={Copy} onClick={duplicate}>
            استفاده از الگو
          </Button>
        ) : (
          <>
            <Button full variant="secondary" icon={Pencil} onClick={edit}>
              ویرایش
            </Button>
            <Button full icon={RotateCcw} onClick={() => go('planForm', { id: p.id, mode: 'renew' })}>
              تمدید برنامه
            </Button>
          </>
        )}
      </Footer>
      <Sheet open={template} onClose={() => setTemplate(false)} title="ذخیرهٔ الگو">
        <TemplateSheet plan={p} onClose={() => setTemplate(false)} />
      </Sheet>
    </>
  )
}

export default function Plans() {
  const { route, db, replace, go } = useApp()
  const plan = db.plans.find((p) => p.id === route.id)
  const e = db.exercises.find((v) => v.id === route.id)
  if (db.settings.hidden && ['plans', 'plan', 'planForm'].includes(route.name))
    return (
      <>
        <Header title="برنامه‌های درمانی" />
        <Empty
          title="اطلاعات مراجعان پنهان است"
          text="برای دیدن برنامه‌های درمانی، حالت پنهان را در تنظیمات حریم خصوصی خاموش کنید."
          action={<Button onClick={() => go('settings')}>تنظیمات</Button>}
        />
      </>
    )
  if (route.name === 'plans') return <PlanList />
  if (route.name === 'planForm') return <Builder />
  if (route.name === 'plan' && plan) return <PlanDetail p={plan} />
  if (route.name === 'library')
    return (
      <>
        <Header
          title="کتابخانهٔ تمرین‌ها"
          action={<IconButton icon={Plus} label="افزودن تمرین" onClick={() => go('exerciseForm')} />}
        />
        <main className="content stack">
          <ExerciseGrid />
          <Button
            variant="secondary"
            full
            icon={Bookmark}
            onClick={() => go('plans', { tab: 'template' })}
          >
            الگوهای درمانی
          </Button>
        </main>
      </>
    )
  if (route.name === 'exercise' && e)
    return (
      <>
        <Header title="جزئیات تمرین" action={<Favorite e={e} />} />
        <main className="content stack">
          <ExerciseSummary e={e} />
          {e.personal && (
            <Button variant="secondary" icon={Pencil} onClick={() => go('exerciseForm', { id: e.id })}>
              ویرایش تمرین
            </Button>
          )}
        </main>
        <Footer>
          <Button
            full
            icon={CirclePlus}
            onClick={() => go('planForm', { exerciseId: e.id, patientId: route.patientId })}
          >
            ساخت برنامه با این تمرین
          </Button>
        </Footer>
      </>
    )
  if (route.name === 'exerciseForm')
    return (
      <>
        <Header title={e ? 'ویرایش تمرین' : 'افزودن تمرین'} />
        <main className="content stack">
          <ExerciseEditor initial={e} done={(v) => replace('exercise', { id: v.id })} />
        </main>
      </>
    )
  return (
    <>
      <Header title="برنامهٔ درمانی" />
      <Empty
        title="این مورد دیگر در دسترس نیست."
        action={<Button onClick={() => replace('plans')}>برنامه‌های درمانی</Button>}
      />
    </>
  )
}
