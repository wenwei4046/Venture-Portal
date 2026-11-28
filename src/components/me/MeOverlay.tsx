'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Screen } from './HubScreen'
import { MeApp, type MeLook } from './MeApp'
import type { MeHandle } from './useMe'

/**
 * Me on a phone (2026-10-17): the whole screen over the app it opened from — the HR app's avatar, the Finance app's
 * Profile — pushed in as the HR app's sub screens are (28px from the right and a fade, .26s on the house curve) and
 * back out the same way.
 *
 * Lead View's phone (2026-11-28) opens it from Profile's rows on the screen each names (`startScreen`), in its own
 * colours (`look`), inside its own frame (`container` — where Lead View's tokens and face are), and slid the whole width
 * in .32s as its chats are (`motion: 'push'`, the handoff's push).
 */
export function MeOverlay({ me, open, onClose, backLabel, startPunch, startRequest, accountRows, startScreen = null, look, container = null, motion = 'fade' }: {
  me: MeHandle
  open: boolean
  onClose: () => void
  backLabel: string
  startPunch?: 'in' | 'out' | null
  /** A tapped notice's request (2026-10-17): Me opens on it. */
  startRequest?: string | null
  accountRows?: ReactNode
  /** Open on this screen; its back arrow closes Me. */
  startScreen?: Screen | null
  look?: MeLook
  /** Where it is drawn: the page's body unless an app hands in its own frame. */
  container?: HTMLElement | null
  motion?: 'fade' | 'push'
}) {
  const push = motion === 'push'
  const ms = push ? 320 : 260
  const [mounted, setMounted] = useState(open)
  const [shown, setShown] = useState(false)
  // The screen this opening started on, kept while it slides out (the host may already have let go of it).
  const [at, setAt] = useState<Screen | null>(startScreen)
  if (open && at !== startScreen) setAt(startScreen)
  useEffect(() => {
    if (open) {
      setMounted(true)
      const r = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)))
      return () => cancelAnimationFrame(r)
    }
    setShown(false)
    const t = setTimeout(() => setMounted(false), ms)
    return () => clearTimeout(t)
  }, [open, ms])
  if (!mounted || typeof document === 'undefined') return null
  const ease = 'cubic-bezier(.2,.8,.2,1)'
  return createPortal(
    <div style={{
      position: 'fixed', inset: 0, zIndex: 80, background: 'rgb(255 255 255)',
      ...(push
        ? { transform: shown ? 'translateX(0)' : 'translateX(100%)', transition: `transform .32s ${ease}` }
        : { transform: shown ? 'none' : 'translateX(28px)', opacity: shown ? 1 : 0, transition: `transform .26s ${ease}, opacity .26s ${ease}` }),
    }}>
      <div style={{ height: '100%', maxWidth: 560, margin: '0 auto' }}>
        <MeApp key={at ?? 'hub'} me={me} mode="phone" hostLabel="" backLabel={backLabel} onClose={onClose} source="app" startPunch={startPunch} startRequest={startRequest}
          accountRows={accountRows} startScreen={at} look={look} />
      </div>
    </div>,
    container ?? document.body,
  )
}
