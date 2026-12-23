'use client'

import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { longDay } from '@/lib/marketing/board'
import { eventRows, type CalEvent } from '@/lib/marketing/calendar'
import { stageOf, type TaskPath } from '@/lib/marketing/calendar-cards'
import { spring, type Spring } from '@/lib/marketing/motion'
import { linkPlace } from '@/lib/marketing/posts'
import { Sign } from './signs'
import s from './glass.module.css'

// The preview (InHub's #pop): it grows out of the card pointed at, flows to the next one and goes back into the card. In it
// the task's code and its whole path — every stage, its day, who has it — and what the date itself says. Drawn in the
// shell's own box, over everything: a card's panel cuts off what leaves it.

export interface PeekAt { e: CalEvent; el: HTMLElement }

const W = 352
const R = 24
const boxOf = (el: HTMLElement) => {
  const r = el.getBoundingClientRect()
  return { x: r.left, y: r.top, w: r.width, h: r.height, r: parseFloat(getComputedStyle(el).borderTopLeftRadius) || 13 }
}

/** Beside the card, right or left, growing down or up: the first spot that hides the fewest lit cards. */
function spotFor(el: HTMLElement, h: number): { x: number; y: number } {
  const r = el.getBoundingClientRect()
  const inY = (y: number) => Math.max(12, Math.min(y, window.innerHeight - h - 12))
  const lit = [...document.querySelectorAll<HTMLElement>('[data-kin]')].map(k => k.getBoundingClientRect())
  const spots = [r.right + 10, r.left - W - 10].filter(x => x >= 12 && x + W <= window.innerWidth - 12).flatMap(x => [r.top, r.bottom - h].map(y => ({ x, y: inY(y) })))
  if (!spots.length) return { x: Math.max(8, Math.min(12, window.innerWidth - W - 8)), y: inY(r.bottom + 10) }
  const hides = (p: { x: number; y: number }) => lit.filter(q => q.left < p.x + W && q.right > p.x && q.top < p.y + h && q.bottom > p.y).length
  return spots.reduce((best, p) => (hides(p) < hides(best) ? p : best))
}

export default function TaskPeek({ at, fast, paths, nameOf, onEnter, onLeave }: {
  at: PeekAt | null
  /** Gone at once, not back into its card (the page scrolled). */
  fast: boolean
  paths: Record<string, TaskPath>
  nameOf: (id: string) => string
  onEnter: () => void
  onLeave: () => void
}) {
  const [drawn, setDrawn] = useState<PeekAt | null>(null)
  if (at && at !== drawn) setDrawn(at)
  const pop = useRef<HTMLDivElement>(null)
  const sp = useRef<Spring | null>(null)

  useLayoutEffect(() => {
    const box = pop.current
    if (!box || !drawn) return
    const inner = box.firstElementChild as HTMLElement
    if (at) {
      const h = inner.offsetHeight
      if (!sp.current) {
        sp.current = spring(p => {
          const o = Math.max(0, Math.min(1, p.o))
          box.style.transform = `translate(${p.x}px,${p.y}px)`
          box.style.width = `${Math.max(20, p.w)}px`
          box.style.height = `${Math.max(16, p.h)}px`
          box.style.borderRadius = `${p.r}px`
          box.style.opacity = String(Math.min(1, o * 3))
          box.style.pointerEvents = o > 0.93 ? 'auto' : 'none'
          inner.style.opacity = String(Math.max(0, (o - 0.3) / 0.7))
          inner.style.filter = o < 0.98 ? `blur(${(1 - o) * 7}px)` : ''
        })
        sp.current.jump({ ...boxOf(at.el), o: 0 })
      }
      sp.current.to({ ...spotFor(at.el, h), w: W, h, r: R, o: 1 }, 0.4, 0.17)
      return
    }
    const shut = () => {
      sp.current = null
      setDrawn(null)
    }
    if (!sp.current) return
    if (fast || !drawn.el.isConnected) sp.current.to({ o: 0 }, 0.18, 0, shut)
    else sp.current.to({ ...boxOf(drawn.el), o: 0 }, 0.3, 0, shut)
  }, [at, drawn, fast])
  useLayoutEffect(() => () => sp.current?.stop(), [])

  if (!drawn) return null
  const { e } = drawn
  const path = paths[e.id.split(':')[1] ?? '']
  const here = stageOf(e)
  // A stage's date is its line in the path; every other date says itself.
  const rows = e.kind === 'due' && !e.recur ? [] : [...eventRows(e, nameOf).filter(r => r.k !== 'Subsidiary'), { k: 'Status', v: e.label }]
  return createPortal(
    <div ref={pop} className={s.pop} role="group" aria-label={`${e.title}, preview`} onPointerEnter={onEnter} onPointerLeave={onLeave}>
      <div className={s.popIn}>
        <div className={s.popHead}>
          <h4>{e.title}</h4>
          {e.trackId ? <Link href={`/marketing/projects/${encodeURIComponent(e.trackId)}`} prefetch={false} className={s.link}>Open ›</Link> : null}
        </div>
        <div className={s.popSub}>
          {e.trackId ? <span className={s.code}>{e.trackId}</span> : null}
          <span>{[e.sub?.name, path?.status].filter(Boolean).join(' · ')}</span>
        </div>
        {rows.length ? (
          <dl className={s.facts}>
            {rows.map(r => (
              <div key={r.k}>
                <dt>{r.k}</dt>
                <dd>{r.k === 'Posted' ? <a className={s.link} href={r.v} target="_blank" rel="noopener noreferrer">{linkPlace(r.v)} ↗</a> : r.v}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        <ol className={s.path}>
          {path?.stages.map(x => (
            <li key={x.idx} className={`${s.prow}${x.idx === here && !e.recur ? ` ${s.cur}` : ''}${x.state === 'done' ? ` ${s.pdone}` : ''}`}>
              <span className={`${s.ptick}${x.state === 'done' ? ` ${s.ptickOn}` : x.state === 'now' ? ` ${s.ptickNow}` : ''}`} role="img" aria-label={x.state === 'done' ? 'Done' : x.state === 'now' ? 'Now' : 'Later'}>
                {x.state === 'done' ? <Sign of="check" /> : null}
              </span>
              <span className={s.pname}>{x.name}</span>
              <span className={x.late ? s.plate : s.pwhen}>{x.due ? longDay(x.due) : ''}</span>
              <span className={s.pwho}>{x.who}</span>
              {x.note || x.late ? <span className={s.pnote}>{[x.note, x.late ? 'Overdue' : null].filter(Boolean).join(' · ')}</span> : null}
            </li>
          ))}
        </ol>
      </div>
    </div>,
    document.querySelector('[data-mkt-shell]') ?? document.body,
  )
}
