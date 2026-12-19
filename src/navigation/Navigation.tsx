import { useState } from 'react'
import {
  House,
  CalendarDays,
  UsersRound,
  Ellipsis,
  Plus,
  UserRoundPlus,
  CalendarPlus,
  ClipboardPlus,
  Shapes,
  NotebookPen,
  BellPlus,
} from 'lucide-react'
import { useApp } from '../hooks/useApp'
import { Sheet } from '../components'

const items = [
  ['home', 'خانه', House],
  ['calendar', 'جلسات', CalendarDays],
  ['add', 'افزودن سریع', Plus],
  ['patients', 'مراجعان', UsersRound],
  ['more', 'بیشتر', Ellipsis],
] as const
const actions = [
  ['patientForm', 'افزودن مراجع', UserRoundPlus, 'teal'],
  ['appointmentForm', 'ثبت جلسه', CalendarPlus, 'blue'],
  ['planForm', 'ساخت برنامه درمانی', ClipboardPlus, 'purple'],
  ['exerciseForm', 'افزودن تمرین', Shapes, 'amber'],
  ['noteForm', 'ثبت یادداشت', NotebookPen, 'blue'],
  ['reminder', 'ایجاد یادآوری', BellPlus, 'teal'],
] as const
export default function Navigation() {
  const { route, reset, go } = useApp()
  const [open, setOpen] = useState(false)
  if (!items.some(([id]) => route.name === id)) return null
  return (
    <>
      <nav className="tabs" aria-label="پیمایش اصلی">
        {items.map(([id, label, Icon]) =>
          id === 'add' ? (
            <button className="plus" key={id} aria-label={label} onClick={() => setOpen(true)}>
              <Plus size={30} absoluteStrokeWidth />
            </button>
          ) : (
            <button
              key={id}
              aria-current={route.name === id ? 'page' : undefined}
              onClick={() => reset(id)}
            >
              <Icon size={24} />
              {label}
            </button>
          ),
        )}
      </nav>
      <Sheet open={open} title="افزودن سریع" onClose={() => setOpen(false)}>
        <div className="quick grid2">
          {actions.map(([id, label, Icon, tone]) => (
            <button
              key={id}
              onClick={() => {
                setOpen(false)
                go(id)
              }}
            >
              <span className={'tile tone-' + tone}>
                <Icon size={24} />
              </span>
              {label}
            </button>
          ))}
        </div>
      </Sheet>
    </>
  )
}
