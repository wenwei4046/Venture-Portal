'use client'

import type { CSSProperties, MouseEvent } from 'react'
import type { WfGroup, WfStage } from '@/lib/marketing/workflows'
import { longPress } from './longPress'
import w from './workflows.module.css'

// One stage on the flow row (2026-12-20 — the user: "我希望 1 显示少一点东西，然后点进去的时候直接看到 Canvas Template"): its
// number and name, who does it, its days. Everything else is under the row once it is picked.

export default function StageCard({
  stage,
  at,
  selected,
  groups,
  nameOf,
  onSelect,
  onMenu,
}: {
  /** As it runs (the lock applied). */
  stage: WfStage
  at: number
  selected: boolean
  groups: WfGroup[]
  nameOf: (id: string) => string
  onSelect: () => void
  onMenu: (x: number, y: number) => void
}) {
  const prev = stage.who.mode === 'prev'
  const cands = stage.who.cands
  const group = groups.find(g => g.key === stage.dept) ?? null
  const hue = group ? ({ '--g-h': group.hue } as CSSProperties) : undefined
  const name = stage.name || 'Untitled stage'
  const menu = (e: MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    onMenu(e.clientX, e.clientY)
  }
  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={`Stage ${at + 1} · ${name}`}
      className={`${w.card}${selected ? ` ${w.cardOn}` : ''}`}
      onClick={() => onSelect()}
      onKeyDown={e => { if (e.key === 'Enter' && e.target === e.currentTarget) onSelect() }}
      onContextMenu={menu}
      {...longPress((x, y) => onMenu(x, y))}
    >
      <div className={w.cardHead}>
        <span className={w.num}>{at + 1}</span>
        <span className={w.cardName}>{name}</span>
      </div>
      <div className={w.cardFoot} style={hue}>
        <span className={`${w.dot}${group ? '' : ` ${w.dotNone}`}`} title={group?.name} />
        <span className={`${w.deptName}${prev && !cands.length ? ` ${w.deptRed}` : ''}`}>
          {!prev ? 'Anyone' : cands.length ? cands.map(nameOf).join(' / ') : 'No shortlist'}
        </span>
        <span className={w.sla}>{stage.sla}d</span>
      </div>
    </div>
  )
}
