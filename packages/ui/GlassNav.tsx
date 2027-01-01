import { useEffect, useLayoutEffect, useRef, type CSSProperties, type PointerEvent } from 'react'
import icons from './nav-icons.json'
import './GlassNav.css'

type Item<K> = { id: K; title: string; icon: keyof typeof icons; unread?: boolean; testId?: string }
type Props<K> = {
  items: readonly Item<K>[]
  active: K
  onSelect: (key: K) => void
  rtl?: boolean
}

export function GlassNav<K extends string>({ items, active, onSelect, rtl = true }: Props<K>) {
  const dock = useRef<HTMLElement>(null)
  const lens = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: number; start: number; moving: boolean } | null>(null)
  const previous = useRef(active)
  const count = items.length
  const physical = (index: number) => (rtl ? count - 1 - index : index)
  const target = physical(items.findIndex((item) => item.id === active))

  useEffect(() => {
    const viewport = window.visualViewport
    const host = dock.current?.parentElement
    if (!viewport || !host) return
    const resize = () => {
      const typing = document.activeElement?.matches('input, textarea, [contenteditable=true]')
      const keyboard = typing && viewport.height * viewport.scale < window.innerHeight - 100
      host.style.visibility = keyboard ? 'hidden' : ''
    }
    viewport.addEventListener('resize', resize)
    document.addEventListener('focusout', resize)
    return () => {
      viewport.removeEventListener('resize', resize)
      document.removeEventListener('focusout', resize)
    }
  }, [])

  function point(event: PointerEvent<HTMLElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect()
    const x = ((event.clientX - left - 7) * count) / (width - 14) - 0.5
    return Math.max(0, Math.min(count - 1, x))
  }
  function position(x: number, moving = false) {
    dock.current!.style.setProperty('--light', ((x + 0.5) * 100) / count + '%')
    lens.current!.style.transform = `translateX(${x * 100}%) scale(${moving ? '1.14,1.09' : '1,1'})`
  }
  function highlight(className: string, index: number) {
    dock.current!.querySelectorAll('button').forEach((button, i) => {
      button.classList.toggle(className, index === i)
    })
  }
  function settle() {
    drag.current = null
    dock.current!.classList.remove('dragging')
    highlight('near', -1)
    highlight('pressed', -1)
    position(target)
  }

  // The committed route alone drives the resting position and the one-shot glint.
  useLayoutEffect(() => {
    settle()
    if (previous.current !== active) {
      previous.current = active
      const el = lens.current!
      el.classList.remove('flash')
      void el.offsetWidth
      el.classList.add('flash')
    }
  }, [active, target, count, rtl])

  function start(event: PointerEvent<HTMLElement>) {
    if (drag.current || !event.isPrimary || event.button !== 0) return
    drag.current = { id: event.pointerId, start: event.clientX, moving: false }
    event.currentTarget.setPointerCapture(event.pointerId)
    highlight('pressed', physical(Math.round(point(event))))
  }
  function move(event: PointerEvent<HTMLElement>) {
    const input = drag.current
    if (!input || input.id !== event.pointerId) return
    if (!input.moving) {
      if (Math.abs(event.clientX - input.start) <= 4) return
      input.moving = true
      event.currentTarget.classList.add('dragging')
      highlight('pressed', -1)
    }
    const x = point(event)
    position(x, true)
    highlight('near', physical(Math.round(x)))
  }
  function finish(event: PointerEvent<HTMLElement>) {
    if (drag.current?.id !== event.pointerId) return
    settle()
    if (event.type === 'pointerup') onSelect(items[physical(Math.round(point(event)))].id)
  }

  return (
    <div className="arama-nav-host" dir={rtl ? 'rtl' : 'ltr'} lang="fa">
      <div className="arama-nav-shade" aria-hidden="true" />
      <nav
        ref={dock}
        className="arama-dock"
        aria-label="پیمایش اصلی"
        style={{ '--count': count, direction: rtl ? 'rtl' : 'ltr' } as CSSProperties}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={finish}
        onPointerCancel={finish}
        onLostPointerCapture={finish}
      >
        <div className="arama-lens" ref={lens} aria-hidden="true" />
        {items.map(({ id, title, icon, unread, testId }) => (
          <button
            type="button"
            key={id}
            data-testid={testId}
            aria-current={active === id ? 'page' : undefined}
            aria-description={unread ? 'پیام خوانده‌نشده' : undefined}
            onClick={(event) => {
              if (!drag.current && (!event.detail || !window.PointerEvent)) onSelect(id)
            }}
          >
            <svg className="arama-glyph" width="23" height="23" viewBox="0 0 24 24" aria-hidden="true">
              <path d={icons[icon]} />
            </svg>
            {title}
            {unread && <span className="arama-unread" aria-hidden="true" />}
          </button>
        ))}
      </nav>
    </div>
  )
}
