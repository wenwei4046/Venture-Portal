'use client'

import { useState } from 'react'
import { LeadIcon } from '@/components/layout/lead-icons'
import { branchLabel, branchMenu, type LeadOutlet, type OutletFilter as Filter } from '@/lib/leads/outlets'
import s from './outlet-filter.module.css'

/**
 * The Branch filter (2026-12-10 — the user: "所有的brands 都改成branch"; was the All outlets filter of Lead View v3 § 3):
 * a ghost button with a store — olive while a branch is picked — opening a 240px menu of All branches, each brand in
 * bold (its whole brand, `b:<id>`) with its outlets under it, and No branch last, each with its count (`branchCounts`).
 * `size` 'sm' is Reply rules' (28px, 12px, over the outlet column), 'md' Leads' and Insight's (34px, 14px).
 */
export default function OutletFilter({ outlets, brands, value, onChange, counts, size = 'md' }: {
  outlets: LeadOutlet[]
  brands: Array<{ id: string; name: string }>
  value: Filter
  onChange: (v: Filter) => void
  counts: Map<string, number>
  size?: 'sm' | 'md'
}) {
  const [open, setOpen] = useState(false)
  const rows = branchMenu(outlets, brands, counts)
  return (
    <div className={s.wrap} data-size={size}>
      <button type="button" className={s.btn} data-on={value !== 'all' || undefined} onClick={() => setOpen(o => !o)} aria-haspopup="menu" aria-expanded={open}>
        <LeadIcon name="store" size={size === 'sm' ? 13 : 15} className={s.pin} />{branchLabel(outlets, brands, value)}<LeadIcon name="chevron-down" size={size === 'sm' ? 13 : 14} className={s.chev} />
      </button>
      {open ? (
        <>
          <div className={s.catch} onClick={() => setOpen(false)} aria-hidden="true" />
          <div className={s.menu} role="menu" aria-label="Branch">
            {rows.map(o => (
              <button key={o.value} type="button" role="menuitemradio" aria-checked={value === o.value} className={s.item} data-kind={o.kind} onClick={() => { onChange(o.value); setOpen(false) }}>
                <span className={s.label}>{o.label}</span><span className={s.n}>{o.count}</span>
              </button>
            ))}
          </div>
        </>
      ) : null}
    </div>
  )
}
