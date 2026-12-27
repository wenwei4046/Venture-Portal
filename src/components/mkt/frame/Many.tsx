'use client'

import { useLayoutEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Icon } from './icons'
import { Layer, useGround } from './Layer'
import s from './frame.module.css'

// Several things of a page at once (2026-12-27): a bar at the page's foot — in a <p> how many they are and what they come to, in
// a <span> what can be done with them. Its ✕ lets them go; so does Esc, which is the page's to mind. On a phone it lies over the
// tabs.

/** Where the page lies in the window, beside the menu. */
function usePlace(): CSSProperties {
  const [at, setAt] = useState<CSSProperties>({})
  useLayoutEffect(() => {
    const on = document.querySelector<HTMLElement>('[data-mv-stage]') ?? document.querySelector<HTMLElement>('[data-mkt-own]')
    if (!on) return
    const see = () => {
      const r = on.getBoundingClientRect()
      setAt({ '--x': `${r.left}px`, '--w': `${r.width}px` } as CSSProperties)
    }
    see()
    window.addEventListener('resize', see)
    const eye = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(see)
    eye?.observe(on)
    return () => {
      window.removeEventListener('resize', see)
      eye?.disconnect()
    }
  }, [])
  return at
}

export default function Many({ label, onClear, children }: { label: string; onClear: () => void; children: ReactNode }) {
  const { zoom = 1 } = useGround()
  const at = usePlace()
  return (
    <Layer>
      <div className={`${s.mv} ${s.glass} ${s.many}`} style={{ ...at, '--mv-zoom': zoom } as CSSProperties} data-mv="" role="toolbar" aria-label={label}>
        <button type="button" className={s.round} title="Clear" aria-label="Clear" onClick={onClear}><Icon name="x" /></button>
        {children}
      </div>
    </Layer>
  )
}
