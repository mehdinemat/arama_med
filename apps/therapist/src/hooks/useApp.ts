import { createContext, useContext } from 'react'
import type { DB, Params, Route } from '@arama/types'

type Navigate = (name: string, params?: Params) => void
export type AppContextValue = {
  active: boolean
  db: DB
  update: (changes: Partial<DB>) => void
  route: Route
  go: Navigate
  replace: Navigate
  reset: Navigate
  back: () => void
  toast: (message: string) => void
  confirm: (title: string, body: string, action: () => void, danger?: boolean) => void
}
export const AppContext = createContext<AppContextValue>(null!)
export const useApp = () => useContext(AppContext)
