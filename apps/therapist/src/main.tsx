import { WebGate } from '../../../packages/iam-session/web.generated.js'
import { useLayoutEffect, useState, useEffect, useRef, useCallback } from 'react'
import { createRoot } from 'react-dom/client'
import { Info, WifiOff, TriangleAlert } from 'lucide-react'
import '@fontsource-variable/vazirmatn'
import '@arama/theme'
import './theme/base.css'
import './theme/shell.css'
import { AppContext, type AppContextValue } from './hooks/useApp'
import { Button, Sheet, Skeleton } from './components'
import Navigation from './navigation/Navigation'
import { routes } from './navigation/routes'
import { load, save } from '@arama/services/store'
import { uid } from '@arama/utils'
import type { Params, Route } from '@arama/types'

const tabs = new Set(['home', 'calendar', 'patients', 'more'])
function linkedTab() {
  if (!location.hash) return 'home'
  return [...tabs].find((name) => location.hash === '#tab/' + name)
}
const entry = (name: string, params: Params = {}) => ({ ...params, name, key: uid() })
type Prompt = { title: string; body: string; action: () => void; danger?: boolean }

function App() {
  const [db, setDB] = useState(load)
  useEffect(() => {
    function refresh(event: StorageEvent) {
      if (event.key === 'arama-v1' && event.newValue) setDB(load())
    }
    window.addEventListener('storage', refresh)
    return () => window.removeEventListener('storage', refresh)
  }, [])
  const [stack, setStack] = useState(() => [entry(db.loggedOut ? 'welcome' : (linkedTab() ?? 'home'))])
  const [cached, cache] = useState<ReturnType<typeof entry>[]>([])
  const [prompt, ask] = useState<Prompt>()
  const [message, tell] = useState('')
  const [loading, setLoading] = useState(true)
  const [persisted, setPersisted] = useState(true)
  const timer = useRef<number>(0)
  useEffect(() => {
    setPersisted(save(db))
  }, [db])
  useEffect(() => {
    const t = requestAnimationFrame(() => setLoading(false))
    return () => cancelAnimationFrame(t)
  }, [])
  const toast = useCallback((text: string) => {
    clearTimeout(timer.current)
    tell(text)
    timer.current = window.setTimeout(() => tell(''), 2600)
  }, [])
  const back = useCallback(() => setStack((s) => (s.length > 1 ? s.slice(0, -1) : [entry('home')])), [])
  const context = (route: Route): AppContextValue => ({
    route,
    active: route === stack[stack.length - 1],
    db,
    toast,
    back,
    update: (changes) => setDB((d) => ({ ...d, ...changes })),
    go: (name, p) => setStack((s) => [...s, entry(name, p)]),
    replace: (name, p) => setStack((s) => [...s.slice(0, -1), entry(name, p)]),
    reset: (name, p) => {
      const current = stack[0]
      if (stack.length !== 1 || !tabs.has(name) || !tabs.has(current.name)) {
        cache([])
        setStack([entry(name, p)])
        return
      }
      if (current.name === name && !p) {
        document.querySelector('.screen:not([hidden])')?.scrollTo({ top: 0 })
        return
      }
      const next = !p && cached.find((r) => r.name === name)
      cache([...cached, current].filter((r) => r.name !== name))
      setStack([next || entry(name, p)])
    },
    confirm: (title, body, action, danger) => ask({ title, body, action, danger }),
  })
  const top = stack[stack.length - 1]
  // Only root tabs have public fragment links. Forms and account gates keep their own stack.
  useLayoutEffect(() => {
    if (db.loggedOut || !tabs.has(top.name)) return
    if (linkedTab() !== top.name) window.history.pushState(null, '', '#tab/' + top.name)
    const restore = () => {
      const name = linkedTab()
      if (name && name !== top.name && !document.querySelector('.overlay')) context(top).reset(name)
    }
    window.addEventListener('hashchange', restore)
    return () => window.removeEventListener('hashchange', restore)
  }, [top.key, db.loggedOut])
  useLayoutEffect(() => {
    const screen = document.querySelector<HTMLElement>('.screen:not([hidden])')
    if (screen && !screen.contains(document.activeElement) && !document.querySelector('.overlay'))
      screen.focus({ preventScroll: true })
  }, [top.key, loading])
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key !== 'Escape') return
      const modal = document.querySelectorAll<HTMLElement>('.overlay .sheet-head .icon-btn')
      if (modal.length) {
        modal[modal.length - 1].click()
        return
      }
      if (stack.length > 1) {
        const header = document.querySelector<HTMLButtonElement>(
          '.screen:not([hidden]) .app-header [aria-label="بازگشت"]',
        )
        if (header) header.click()
        else back()
      }
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [stack, back])
  return (
    <div
      className="device"
      onPointerDownCapture={() => {
        if (message) tell('')
      }}
    >
      {(!persisted || db.settings.offline) && (
        <div className="connection">
          {!persisted ? (
            <>
              <TriangleAlert size={16} /> ذخیره نشد. تغییرات فقط تا بستن صفحه می‌مانند.
            </>
          ) : (
            <>
              <WifiOff size={16} /> آفلاین هستید. تغییرات روی این دستگاه می‌مانند.
            </>
          )}
        </div>
      )}
      {loading ? (
        <Skeleton />
      ) : (
        [...cached, ...stack].map((r) => {
          const Screen = routes[r.name] || routes.home
          return (
            <AppContext.Provider
              key={
                r.key +
                (r.name === 'calendar'
                  ? db.workspace + db.settings.view
                  : r.name === 'patients'
                    ? db.workspace + String(db.settings.hidden)
                    : '')
              }
              value={context(r)}
            >
              <div className="screen" tabIndex={-1} hidden={r !== top} data-route={r.name}>
                <Screen />
              </div>
            </AppContext.Provider>
          )
        })
      )}
      <AppContext.Provider value={context(top)}>
        <Navigation />
        <Sheet open={!!prompt} title={prompt?.title} onClose={() => ask(undefined)}>
          <p>{prompt?.body}</p>
          <div className="grid2">
            <Button
              variant={prompt?.danger ? 'danger' : 'primary'}
              onClick={() => {
                ask(undefined)
                prompt?.action()
              }}
            >
              تأیید
            </Button>
            <Button variant="secondary" onClick={() => ask(undefined)}>
              انصراف
            </Button>
          </div>
        </Sheet>
      </AppContext.Provider>
      {message && (
        <div className="toast" role="status">
          <Info size={19} />
          {message}
        </div>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<WebGate role="therapist"><App /></WebGate>)
