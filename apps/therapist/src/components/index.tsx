import { createPortal } from 'react-dom'
import {
  useId,
  cloneElement,
  isValidElement,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type ComponentProps,
} from 'react'
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Inbox,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react'
import { jalaaliMonthLength, toJalaali } from 'jalaali-js'
import { useApp } from '../hooks/useApp'
import { days, dayIndex, en, fa, iso, jalali, months, pad, today } from '@arama/utils'
import type { Patient } from '@arama/types'

type Box = { children?: ReactNode; className?: string }
type Action = { action?: ReactNode; title: ReactNode; className?: string }
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
export function Button({
  icon: Icon,
  variant = 'primary',
  className = '',
  full,
  children,
  ...rest
}: ComponentProps<'button'> & { icon?: LucideIcon; variant?: Variant; full?: boolean }) {
  return (
    <button
      type="button"
      className={['btn', 'btn-' + variant, full ? 'full' : '', className].join(' ')}
      {...rest}
    >
      {Icon && <Icon size={20} />}
      {children}
    </button>
  )
}
export function IconButton({
  icon: Icon,
  label,
  className = '',
  ...rest
}: ComponentProps<'button'> & { icon: LucideIcon; label: string }) {
  return (
    <button
      type="button"
      className={'icon-btn ' + className}
      aria-label={label}
      title={label}
      {...rest}
    >
      <Icon size={22} />
    </button>
  )
}
export function Header({
  title,
  action,
  back,
  className = '',
}: Action & { back?: false | (() => void) }) {
  const app = useApp()
  return (
    <header className={'app-header ' + className}>
      {back !== false && <IconButton icon={ChevronRight} label="بازگشت" onClick={back || app.back} />}
      <h1 className="grow">{title}</h1>
      {action}
    </header>
  )
}
export const Panel = ({ className = '', children }: Box) => (
  <div className={'panel ' + className}>{children}</div>
)
export const Footer = ({ className = '', children }: Box) => (
  <footer className={'form-footer ' + className}>{children}</footer>
)
export const Section = ({ title, action, className = '' }: Action) => (
  <div className={'section-head between ' + className}>
    <h2>{title}</h2>
    {action}
  </div>
)
export const Badge = ({
  tone = 'teal',
  className = '',
  children,
}: Box & { tone?: 'teal' | 'blue' | 'amber' | 'red' | 'gray' | 'purple' }) => (
  <span className={'badge tone-' + tone + ' ' + className}>{children}</span>
)
export const Empty = ({
  title,
  text,
  icon: Icon = Inbox,
  action,
  className = '',
}: Action & { icon?: LucideIcon; text?: ReactNode }) => (
  <div className={'empty ' + className}>
    <div className="tile tone-teal">
      <Icon size={26} />
    </div>
    <h3>{title}</h3>
    {text && <p className="muted">{text}</p>}
    {action}
  </div>
)
export const Skeleton = () => (
  <div role="status" aria-label="در حال بارگذاری" className="content stack">
    {[64, 164, 50, 78, 78, 78].map((n, i) => (
      <div key={i} style={{ height: n }} className="skeleton" />
    ))}
  </div>
)
export function Avatar({
  patient,
  size = 44,
  className = '',
}: {
  patient?: Patient
  size?: number
  className?: string
}) {
  const hidden = useApp()?.db.settings.hidden && patient
  const id = patient ? patient.avatar : 0
  const photo = !hidden && id != null && id >= 0 && id <= 8
  return (
    <span
      aria-hidden
      className={'avatar ' + (photo ? 'portrait ' : '') + className}
      style={{
        width: size,
        height: size,
        fontSize: size * 0.4,
        ...(photo ? { backgroundPosition: (id % 3) * 50 + '% ' + Math.floor(id / 3) * 50 + '%' } : {}),
      }}
    >
      {!photo && (hidden ? <UserRound size={size * 0.48} /> : patient?.name[0])}
    </span>
  )
}
export function Row({
  title,
  subtitle,
  leading,
  trailing,
  onClick,
  className = '',
}: {
  title: ReactNode
  subtitle?: ReactNode
  leading?: ReactNode
  trailing?: ReactNode
  onClick?: () => void
  className?: string
}) {
  const contents = (
    <>
      {leading}
      <div className="grow">
        <div className="row-title">{title}</div>
        {subtitle && <div className="small muted">{subtitle}</div>}
      </div>
      {trailing ?? (onClick ? <ChevronLeft size={18} className="muted" /> : null)}
    </>
  )
  const cls = 'item-row ' + className
  return onClick ? (
    <button type="button" className={cls} onClick={onClick}>
      {contents}
    </button>
  ) : (
    <div className={cls}>{contents}</div>
  )
}
type FieldProps = { label: ReactNode; hint?: ReactNode; error?: ReactNode }
export function Field({ label, hint, error, children, className = '' }: FieldProps & Box) {
  const auto = useId()
  const desc = error || hint ? auto + '-hint' : undefined
  const control =
    isValidElement<{ id?: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string }>(children) &&
    (children.type === Input ||
      children.type === Textarea ||
      children.type === Select ||
      children.type === 'input' ||
      children.type === 'textarea' ||
      children.type === 'select')
      ? children
      : null
  const id = control?.props.id || auto
  return (
    <div
      className={'field ' + (error ? 'invalid ' : '') + className}
      role={control ? undefined : 'group'}
      aria-labelledby={control ? undefined : auto}
      aria-describedby={control ? undefined : desc}
    >
      {control ? <label htmlFor={id}>{label}</label> : <span id={auto}>{label}</span>}
      {control
        ? cloneElement(control, {
            id,
            'aria-invalid': error ? true : undefined,
            'aria-describedby': desc,
          })
        : children}
      {error ? (
        <small id={desc} role="alert">
          {error}
        </small>
      ) : hint ? (
        <small id={desc}>{hint}</small>
      ) : null}
    </div>
  )
}
export function Input({ className = '', ...props }: ComponentProps<'input'>) {
  return <input className={'control ' + className} {...props} />
}
export function Select({ className = '', ...props }: ComponentProps<'select'>) {
  return (
    <span className="select-shell">
      <select className={'control ' + className} {...props} />
      <ChevronDown size={18} />
    </span>
  )
}
export function Textarea({ className = '', ...props }: ComponentProps<'textarea'>) {
  return <textarea className={'control ' + className} rows={3} {...props} />
}
export function Switch({
  label,
  hint,
  checked,
  onChange,
  className = '',
}: FieldProps & { checked: boolean; onChange: (v: boolean) => void; className?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className={'item-row ' + className}
      onClick={() => onChange(!checked)}
    >
      <div className="grow">
        <div className="row-title">{label}</div>
        {hint && <p className="small muted">{hint}</p>}
      </div>
      <span className="toggle" />
    </button>
  )
}
type Choices = {
  value: string
  options: { label: ReactNode; value: string }[]
  onChange: (v: string) => void
  className?: string
}
export function Chips({ value, options, onChange, className = '' }: Choices) {
  const strip = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const bar = strip.current
    const button = bar?.querySelector<HTMLElement>('[aria-pressed=true]')
    if (!bar || !button || bar.scrollWidth <= bar.clientWidth) return
    const { left, right } = button.getBoundingClientRect()
    const frame = bar.getBoundingClientRect()
    if (left < frame.left + 6 || right > frame.right - 6)
      bar.scrollLeft += (left + right - frame.left - frame.right) / 2
  }, [value])
  return (
    <div ref={strip} className={'chips ' + className}>
      {options.map((o) => (
        <button
          type="button"
          key={o.value}
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
export function Segment(props: Choices) {
  return <Chips {...props} className={'segment ' + (props.className || '')} />
}
export function Sheet({
  title,
  children,
  open,
  onClose,
  className = '',
}: Box & { title: ReactNode; open: boolean; onClose: () => void }) {
  // The host sits above the scroll viewport, including for fields nested in cards.
  const active = useApp()?.active ?? true
  const host = document.querySelector('.device')
  const box = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const touch = useRef(0)
  useLayoutEffect(() => {
    if (!open || !active || !box.current || !host) return
    const el = box.current
    const old = document.activeElement as HTMLElement
    const behind = Array.from(host.children).filter(
      (node): node is HTMLElement =>
        node instanceof HTMLElement &&
        !node.inert &&
        !node.contains(el) &&
        !node.classList.contains('toast'),
    )
    behind.forEach((node) => (node.inert = true))
    el.focus({ preventScroll: true })
    return () => {
      behind.forEach((node) => (node.inert = false))
      old?.focus?.({ preventScroll: true })
    }
  }, [open, active, host])
  if (!open || !active || !host) return null
  return createPortal(
    <div
      className="overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={box}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={'sheet ' + className}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation()
            onClose()
          }
          if (e.key === 'Tab' && box.current) {
            const elems = Array.from(
              box.current.querySelectorAll<HTMLElement>(
                'button:not(:disabled),input,select,textarea,[tabindex="0"]',
              ),
            ).filter((el) => el.offsetWidth)
            const first = elems[0],
              last = elems[elems.length - 1]
            if (
              e.shiftKey &&
              (document.activeElement === first || document.activeElement === box.current)
            ) {
              e.preventDefault()
              last?.focus()
            } else if (!e.shiftKey && document.activeElement === last) {
              e.preventDefault()
              first?.focus()
            }
          }
        }}
      >
        <div
          className="sheet-head"
          onTouchStart={(e) => (touch.current = e.touches[0].clientY)}
          onTouchEnd={(e) => {
            if (e.changedTouches[0].clientY - touch.current > 60) onClose()
          }}
        >
          <div className="between">
            <h2 id={titleId}>{title}</h2>
            <IconButton icon={X} label="بستن" onClick={onClose} />
          </div>
        </div>
        <div className="sheet-body stack">{children}</div>
      </div>
    </div>,
    host,
  )
}
type Temporal = FieldProps & { value: string; onChange: (s: string) => void; className?: string }
export function DateField({ label, value, onChange, className = '', error, hint }: Temporal) {
  const [open, setOpen] = useState(false)
  const [{ jy: y, jm: m }, setMonth] = useState(() =>
    toJalaali(new Date((value || today) + 'T12:00:00')),
  )
  const shift = (delta: number) =>
    setMonth({ jy: y + Math.floor((m - 1 + delta) / 12), jm: ((m - 1 + delta + 12) % 12) + 1, jd: 1 })
  const date = (n: number) => iso([y, m, n].join('/'))
  const current = toJalaali(new Date()).jy
  return (
    <>
      <Field label={label} className={className} error={error} hint={hint}>
        <button
          type="button"
          className="control between"
          aria-label={typeof label === 'string' ? label + ' ' + jalali(value) : undefined}
          onClick={() => {
            setMonth(toJalaali(new Date((value || today) + 'T12:00:00')))
            setOpen(true)
          }}
        >
          <bdi dir="ltr">{jalali(value) || 'انتخاب تاریخ'}</bdi>
          <CalendarDays size={18} />
        </button>
      </Field>
      <Sheet open={open} title={label} onClose={() => setOpen(false)}>
        <div className="date-nav row">
          <IconButton icon={ChevronRight} label="ماه قبل" onClick={() => shift(-1)} />
          <Select
            aria-label="ماه"
            value={m}
            onChange={(e) => setMonth({ jy: y, jm: +e.target.value, jd: 1 })}
          >
            {months.map((month, i) => (
              <option key={i} value={i + 1}>
                {month}
              </option>
            ))}
          </Select>
          <Select
            aria-label="سال"
            value={y}
            onChange={(e) => setMonth({ jy: +e.target.value, jm: m, jd: 1 })}
          >
            {Array.from({ length: 141 }, (_, i) => (
              <option key={i} value={current + 20 - i}>
                {fa(current + 20 - i)}
              </option>
            ))}
          </Select>
          <IconButton icon={ChevronLeft} label="ماه بعد" onClick={() => shift(1)} />
        </div>
        <div className="date-grid">
          {days.map((d) => (
            <span key={d}>{d[0]}</span>
          ))}
          {Array.from({ length: dayIndex(date(1)) }, (_, i) => (
            <i key={i} />
          ))}
          {Array.from({ length: jalaaliMonthLength(y, m) }, (_, i) => (
            <button
              type="button"
              key={i + 10}
              aria-label={fa(i + 1) + ' ' + months[m - 1]}
              aria-pressed={value === date(i + 1)}
              className={today === date(i + 1) ? 'today' : ''}
              onClick={() => {
                onChange(date(i + 1))
                setOpen(false)
              }}
            >
              {fa(i + 1)}
            </button>
          ))}
        </div>
        <Button
          full
          variant="secondary"
          onClick={() => {
            onChange(today)
            setOpen(false)
          }}
        >
          امروز
        </Button>
      </Sheet>
    </>
  )
}
export function TimeField({ label, value, onChange, error, className = '', hint }: Temporal) {
  const [open, setOpen] = useState(false)
  const [t, setT] = useState(value || '09:00')
  const [hh, mm] = en(t).split(':')
  const opts = (n: number) =>
    Array.from({ length: n }, (_, i) => (
      <option key={i} value={pad(i)}>
        {fa(pad(i))}
      </option>
    ))
  return (
    <>
      <Field label={label} className={className} error={error} hint={hint}>
        <button
          type="button"
          className="control between"
          aria-label={typeof label === 'string' ? label + ' ' + fa(value) : undefined}
          onClick={() => {
            setT(value || '09:00')
            setOpen(true)
          }}
        >
          <bdi dir="ltr">{fa(value) || 'انتخاب ساعت'}</bdi>
          <Clock3 size={18} />
        </button>
      </Field>
      <Sheet title={label} open={open} onClose={() => setOpen(false)}>
        <div className="grid2" dir="ltr">
          <Field label="ساعت">
            <Select value={hh} onChange={(e) => setT(e.target.value + ':' + mm)}>
              {opts(24)}
            </Select>
          </Field>
          <Field label="دقیقه">
            <Select value={mm} onChange={(e) => setT(hh + ':' + e.target.value)}>
              {opts(60)}
            </Select>
          </Field>
        </div>
        <Button
          onClick={() => {
            onChange(t)
            setOpen(false)
          }}
        >
          تأیید ساعت
        </Button>
      </Sheet>
    </>
  )
}
