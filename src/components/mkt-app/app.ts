'use client'

import { createContext, useContext, type ReactNode } from 'react'
import type { MktCountKey, MktNavRow } from '@/lib/marketing/nav'
import type { BuddyKind } from '@/lib/marketing/buddy/rules'
import type { MktAccountWindow } from '../mkt/shell/MktAccount'

// What the shell hands the app's own page, More (components/mkt-app/More.tsx): the menu's rows, and what is the person's own.

/** Today as Me says it (components/mkt-app/AppMe.tsx). */
export interface AppToday {
  /** In a word, for the chip; none on a day without a punch. */
  word: string | null
  line: string
  punch: 'in' | 'out' | null
  late: boolean
  photo: string | null
}

export interface AppOwn {
  rows: readonly MktNavRow[]
  counts: Record<MktCountKey, number> | null
  me: { name: string; role: string; letter: string; hue: number }
  /** A login a People record names, and not seen as somebody: Me, the memos, a password of its own. */
  personal: boolean
  today: AppToday | null
  /** Opens Me; straight on its camera with a punch. */
  openMe: (punch?: 'in' | 'out') => void
  /** How many memos are new or waiting. */
  memos: number
  openMemos: () => void
  /** The little ones of the person; null for somebody who has none. */
  buddies: readonly BuddyKind[] | null
  openBuddies: () => void
  openLook: () => void
  openWindow: (w: MktAccountWindow) => void
  /** The view's name, which changes it. */
  view: ReactNode
  /** Nothing is saved while seen as somebody. */
  looking: boolean
}

const OwnContext = createContext<AppOwn | null>(null)
export const OwnProvider = OwnContext.Provider
/** Null on a computer. */
export const useOwn = () => useContext(OwnContext)
