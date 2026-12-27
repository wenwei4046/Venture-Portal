'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { BuddyKind } from '@/lib/marketing/buddy/rules'
import f from '../frame/frame.module.css'
import BuddyPage from './BuddyPage'
import './buddy.css'

// Working Buddy's settings in a window of their own: the phone app's. Marketing's view has them as the first tab of its
// Settings (shell/MktSettings.tsx); the page inside is one (BuddyPage.tsx, Marketing View v2, note 04).

export default function BuddySettings({ at, onClose }: { at: 'who' | BuddyKind; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [was] = useState(() => document.activeElement as HTMLElement | null)
  useEffect(() => {
    if (!box.current?.contains(document.activeElement)) box.current?.focus()
    return () => was?.focus?.()
  }, [was])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [onClose])
  return createPortal(
    <div className="mkt-shell contents">
      <div className="bd-skin bd-window" data-buddy-settings="">
        <div className="bd-veil" onClick={onClose} aria-hidden="true" />
        <div ref={box} className={`${f.mv} bd-sheet`} role="dialog" aria-modal="true" aria-label="Working Buddy" tabIndex={-1}>
          <div className="bd-head">
            <h2>Working Buddy</h2>
            <button type="button" className="bd-x" onClick={onClose} aria-label="Close">×</button>
          </div>
          <div className="bd-scroll">
            <BuddyPage at={at} />
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
