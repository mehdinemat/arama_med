import type { JSX } from 'react'
import type icons from './nav-icons.json'
export function NativeGlassNav<K extends string>(props: {
  active: K
  items: readonly { id: K; title: string; icon: keyof typeof icons; unread?: boolean }[]
  onSelect: (key: K) => void
  motion?: boolean
  Blur: { displayName?: string }
}): JSX.Element
