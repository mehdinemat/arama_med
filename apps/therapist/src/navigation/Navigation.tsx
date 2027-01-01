import { GlassNav } from '@arama/ui/GlassNav'
import { useState } from 'react'
import { UserRoundPlus, CalendarPlus, ClipboardPlus, Shapes, NotebookPen, BellPlus } from 'lucide-react'
import { useApp } from '../hooks/useApp'
import { Sheet } from '../components'

const items = [
  { id: 'home', title: 'خانه', icon: 'home' },
  { id: 'calendar', title: 'جلسات', icon: 'calendar' },
  { id: 'add', title: 'افزودن سریع', icon: 'add' },
  { id: 'patients', title: 'مراجعان', icon: 'people' },
  { id: 'more', title: 'بیشتر', icon: 'more' },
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
  if (!items.some(({ id }) => route.name === id)) return null
  return (
    <>
      <GlassNav
        items={items}
        active={route.name}
        onSelect={(id) => (id === 'add' ? setOpen(true) : reset(id))}
      />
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
