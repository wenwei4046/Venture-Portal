'use client'

import { useEffect, useState, type RefObject } from 'react'
import { openLayers } from '@/components/hrv/overlay'
import { useStatusBar, useStatusBarHold } from '@/components/pwa/status-bar'
import type { ChatList } from '@/lib/marketing/chat'
import type { AppTab } from '@/lib/mkt-app/tabs'
import { readChatListNow } from '@/lib/marketing/chat-read'
import { useWay, type AppWay } from './useWay'

// What the Marketing app adds to Marketing's shell on a phone: the way back, the phone's own bar in the colour of what stands
// under it, and what is unread in Space. The other tabs' pages are not fetched ahead (2026-12-27): three of them were drawn whole on
// the server as the app opened and again after every write, and seldom looked at. A tab stands at once as its skeleton (shell/Coming.tsx).

/** A token's colour as the phone's status bar takes it (`#efe8de`). */
function tokenHex(el: HTMLElement | null, token: string): string | null {
  const m = el && /^(\d+)\s+(\d+)\s+(\d+)$/.exec(getComputedStyle(el).getPropertyValue(token).trim())
  return m ? `#${[m[1], m[2], m[3]].map(n => Number(n).toString(16).padStart(2, '0')).join('')}` : null
}
/** What stands at the very top of the screen is as white as a sheet: a window over the whole of it. */
function sheetOnTop(sheet: string): boolean {
  for (let el = document.elementFromPoint(window.innerWidth / 2, 1); el; el = el.parentElement) {
    const c = getComputedStyle(el).backgroundColor
    if (c && c !== 'transparent' && c !== 'rgba(0, 0, 0, 0)') return c.replace(/[^\d,.]/g, '') === sheet
  }
  return false
}
const unreadOf = (l: ChatList) => l.dms.filter(d => d.unread).length + (l.lobby.unread ? 1 : 0)

/** A window has come up by then. */
const UP = 260

export function useAppFrame({ on, tab, root, me }: {
  on: boolean
  tab: AppTab | null
  root: RefObject<HTMLDivElement | null>
  /** Me stands over it, white. */
  me: boolean
}): { way: AppWay; unread: number } {
  const way = useWay(on)
  const [bar, setBar] = useState<string | null>(null)
  useEffect(() => { if (on) setBar(tokenHex(root.current, '--mv-ground')) }, [on, root])
  useStatusBar(bar, on && !me)

  // A window over the whole screen takes the phone's bar with it; over a sheet it stays the page's.
  const [white, setWhite] = useState<string | null>(null)
  useEffect(() => {
    if (!on) return
    let timer = 0
    const quiet = openLayers.watch(() => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        const sheet = root.current ? getComputedStyle(root.current).getPropertyValue('--mv-sheet').trim().replace(/\s+/g, ',') : ''
        setWhite(sheet && sheetOnTop(sheet) ? tokenHex(root.current, '--mv-sheet') : null)
      }, UP)
    })
    return () => {
      quiet()
      window.clearTimeout(timer)
    }
  }, [on, root])
  useStatusBarHold(white)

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
