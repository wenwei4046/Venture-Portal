'use client'

import { useEffect, useRef, useState, type RefObject } from 'react'
import { useRouter } from 'next/navigation'
import { useStatusBar } from '@/components/pwa/status-bar'
import type { ChatList } from '@/lib/marketing/chat'
import type { AppTab, AppTabRow } from '@/lib/mkt-app/tabs'
import { warmWhenIdle } from '@/lib/nav-warm'
import { readChatListNow } from '../mkt/myspace/chat-read'
import { useWay, type AppWay } from './useWay'

// What the Marketing app adds to Marketing's shell on a phone: the way back, the phone's own bar in the page's colour, the other
// tabs ready before they are pressed, and what is unread in Space.

/** A token's colour as the phone's status bar takes it (`#efe8de`). */
function tokenHex(el: HTMLElement | null, token: string): string | null {
  const m = el && /^(\d+)\s+(\d+)\s+(\d+)$/.exec(getComputedStyle(el).getPropertyValue(token).trim())
  return m ? `#${[m[1], m[2], m[3]].map(n => Number(n).toString(16).padStart(2, '0')).join('')}` : null
}
const unreadOf = (l: ChatList) => l.dms.filter(d => d.unread).length + (l.lobby.unread ? 1 : 0)

export function useAppFrame({ on, tabs, tab, root, me }: {
  on: boolean
  tabs: readonly AppTabRow[]
  tab: AppTab | null
  root: RefObject<HTMLDivElement | null>
  /** Me stands over it, white. */
  me: boolean
}): { way: AppWay; unread: number } {
  const router = useRouter()
  const way = useWay(on)
  const [bar, setBar] = useState<string | null>(null)
  useEffect(() => { if (on) setBar(tokenHex(root.current, '--mv-ground')) }, [on, root])
  useStatusBar(bar, on && !me)

  // The other tabs' pages, once the phone has nothing better to do: a press then finds them there.
  const rest = useRef(tabs)
  useEffect(() => (on ? warmWhenIdle(router, rest.current.map(t => t.href)) : undefined), [on, router])

  // Read as the app opens, as it comes back into view and as Space is left.
  const [unread, setUnread] = useState(0)
  const inSpace = tab === 'space'
  useEffect(() => {
    if (!on || inSpace) return
    let live = true
    const read = () => void readChatListNow().then(l => { if (live && l) setUnread(unreadOf(l)) })
    const back = () => { if (document.visibilityState === 'visible') read() }
    read()
    document.addEventListener('visibilitychange', back)
    return () => {
      live = false
      document.removeEventListener('visibilitychange', back)
    }
  }, [on, inSpace])
  return { way, unread }
}
