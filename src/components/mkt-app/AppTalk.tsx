'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import { GroundProvider } from '@/components/mkt/frame/Layer'
import { useTalk, useTalkState } from '@/components/mkt/talk'
import Talk from '@/components/mkt/talk/Talk'
import { BackStep } from './kit'

// The comments of a page on the phone (Marketing View v2, 2026-12-27 — note 07; components/mkt/talk): a sheet over the screen
// it stands on, and one step of the phone's Back.

const GROUND = { className: 'mkt-shell', style: {} }

function Back({ onSeen }: { onSeen: () => void }) {
  const { show } = useTalk()
  const open = !!useTalkState().open
  const seen = useRef(onSeen)
  seen.current = onSeen
  useEffect(() => { if (open) seen.current() }, [open])
  return open ? <BackStep k="mkt-app-talk" onBack={() => show(null)} /> : null
}

export default function AppTalk({ on, code, thread, onSeen, children }: {
  /** Its screen is on top: one that slides out has none. */
  on: boolean
  /** The page's ID, or its database id. */
  code: string
  /** The one a notice is about: it stands open. */
  thread: string | null
  /** It did: coming back to this screen does not open it again. */
  onSeen: () => void
  children: ReactNode
}) {
  if (!on) return children
  return (
    <GroundProvider value={GROUND}>
      <Talk page={code} start={thread}><Back onSeen={onSeen} />{children}</Talk>
    </GroundProvider>
  )
}
