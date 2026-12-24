'use client'

import { useLayoutEffect, useRef } from 'react'
import { layDust } from '@/lib/marketing/dust'
import s from './glass.module.css'

/** The silver dust over a covered week (lib/marketing/dust.ts). `at`: where on the screen it flies in from, when somebody just covered it. */
export default function Dust({ at }: { at: { x: number; y: number } | null }) {
  const ref = useRef<HTMLDivElement>(null)
  const first = useRef(at)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const p = first.current
    return layDust(el, p ? { x: p.x - r.left, y: Math.max(0, Math.min(r.height, p.y - r.top)) } : null)
  }, [])
  return <div ref={ref} className={s.dust} data-dust="" aria-hidden="true"><canvas /></div>
}
