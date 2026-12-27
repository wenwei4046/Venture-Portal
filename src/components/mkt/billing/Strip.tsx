'use client'

import { useEffect, useRef, useState } from 'react'
import type { BookCo } from '@/lib/marketing/bill-book'
import { Icon } from '../frame/icons'
import { TabMark } from './parts'
import b from './billing.module.css'

/** All, then each company of Venture's own list — a dot where something of the month is still to submit —, and the list read again. */
export default function Strip({ cos, at, waiting, pick, reread }: { cos: readonly BookCo[]; at: BookCo | null; waiting: (co: BookCo) => boolean; pick: (co: string) => void; reread: () => Promise<void> }) {
  const strip = useRef<HTMLElement>(null)
  const [busy, setBusy] = useState(false)
  // Where they do not all fit, the one that is on is in sight.
  useEffect(() => {
    const el = strip.current
    const on = el?.querySelector<HTMLElement>('[aria-current="true"]')
    if (el && on && el.scrollWidth > el.clientWidth + 2) el.scrollLeft = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2
  }, [at?.id])
  const says = `${cos.length} ${cos.length === 1 ? 'company' : 'companies'}, from Venture’s own list`
  return (
    <nav className={b.strip} aria-label="Company" ref={strip}>
      <button type="button" className={b.tile} aria-current={at ? undefined : 'true'} title="All companies" aria-label="All companies" onClick={() => pick('')}><b className={b.all}>All</b></button>
      {cos.map(co => {
        const says = co.name + (waiting(co) ? ', to submit' : '')
        return (
          <button key={co.id} type="button" className={b.tile} aria-current={at?.id === co.id ? 'true' : undefined} title={says} aria-label={says} onClick={() => pick(co.code)}>
            <TabMark co={co} />
            {waiting(co) ? <i className={b.dot} aria-hidden="true" /> : null}
          </button>
        )
      })}
      <button
        type="button" className={`${b.sync}${busy ? ` ${b.spin}` : ''}`} title={says} aria-label={`${says}. Read it again`} aria-busy={busy}
        onClick={() => { if (busy) return; setBusy(true); void reread().finally(() => setBusy(false)) }}
      >
        <Icon name="sync" /><span>Venture</span>
      </button>
    </nav>
  )
}
