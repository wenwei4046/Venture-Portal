'use client'

import { useCallback, useLayoutEffect, useRef, useState, type FocusEvent, type MouseEvent, type ReactNode, type RefObject } from 'react'
import Link from 'next/link'
import { fig, typedPrice } from '@/lib/marketing/bill-book'
import type { FlowPerson } from '@/lib/marketing/flows'
import { everySays, KINDS, MAX_LINES, MAX_N, NEW_PACK, priceSays, withCount, withFlow, type PackFlow, type PackJob } from '@/lib/marketing/packs'
import fl from '../flow/flow.module.css'
import Relay from '../flow/Relay'
import Trail from '../flow/Trail'
import { useSides } from '../flow/useSides'
import { useDrop, useMenu, type DropList } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import type { Known, OpenPack } from './usePacks'
import p from './pack.module.css'

// One product (note 17): the workflows in it and how many of each, and its price; at the right how it looks — one preview for the team
// and for the client. A workflow in it opens in its own tab; pointed at, it shows its stages. On a narrow screen the preview is a page of
// its own.

/** So many workflows that the list of them searches itself. */
const MANY = 7
const WAIT = 160
export const flowHref = (id: string) => `/marketing/workflows?w=${id}`

export default function PackEditor({ pack, jobs, flows, people, head, put, more }: {
  pack: OpenPack
  jobs: readonly PackJob[]
  flows: readonly PackFlow[]
  people: ReadonlyMap<string, FlowPerson>
  /** What stands over the left side: its name, its dots, Save. */
  head: ReactNode
  /** Null: only read. */
  put: ((change: Partial<Known> | ((now: OpenPack) => Partial<Known>)) => void) | null
  /** What can be done with it, for a right click on its preview. */
  more: () => DropList
}) {
  const { choose } = useDrop()
  const [seeing, setSeeing] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  useSides(root, seeing, '[data-see]', () => setSeeing(false))
  const nameOf = useCallback((id: string) => people.get(id)?.name ?? '', [people])
  const menu = useMenu(el => { const on = el.closest<HTMLElement>('article'); return put && on ? { el: on, list: more() } : null })

  const count = (i: number, by: 1 | -1) => {
    put?.(now => ({ lines: withCount(now.lines, i, by) }))
    // The one that went took its buttons with it: the keys go on from the line that has its place, or from + Workflow.
    if (by < 0 && pack.lines[i].n === 1) requestAnimationFrame(() => { if (document.activeElement === document.body) (list.current?.querySelectorAll<HTMLElement>('[data-less]')[i] ?? list.current?.querySelector<HTMLElement>('[data-add]'))?.focus({ preventScroll: true }) })
  }
  const add = (): DropList => ({
    label: 'Workflow', find: flows.length > MANY, pick: id => put?.(now => ({ lines: withFlow(now.lines, id) })),
    items: flows.map(w => ({ v: w.id, name: w.name, icon: w.icon, note: w.saved ? `${w.stages.reduce((n, g) => n + g.sla, 0)}d` : 'Draft', off: pack.lines.length >= MAX_LINES && !pack.lines.some(l => l.flow === w.id) })),
  })

  return (
    <div className={`${fl.editor} ${p.pack}${seeing ? ` ${fl.looking}` : ''}`} ref={root} data-looking={seeing || undefined}>
      <div className={fl.two}>
        <section className={fl.left} aria-label="What is in it">
          <div className={fl.head}>
            {head}
            <button type="button" className={`${f.round} ${p.see}`} data-see="" title="How it looks" aria-label="How it looks" onClick={() => setSeeing(true)}><Icon name="eye" /></button>
          </div>
          <div className={fl.pane} ref={list}>
            {jobs.length ? (
              <ol className={p.lines}>
                {jobs.map((j, i) => (
                  <li key={j.flow || `${j.name}${i}`} className={p.line}>
                    <b className={p.sign} aria-hidden="true"><Icon name={j.icon} /></b>
                    <span className={p.what}>
                      {j.stages.length ? <Link href={flowHref(j.flow)} prefetch={false} title="Open this workflow">{j.name}</Link> : <span title={j.name}>{j.name}</span>}
                      {j.flow && !j.saved ? <small>Draft</small> : null}
                    </span>
                    {put ? (
                      <div className={p.count} role="group" aria-label={`How many: ${j.name}`}>
                        <button type="button" data-less="" title={j.n > 1 ? 'One less' : 'Remove'} aria-label={j.n > 1 ? 'One less' : 'Remove'} onClick={() => count(i, -1)}><Icon name={j.n > 1 ? 'minus' : 'trash'} /></button>
                        <b aria-live="polite">{j.n}</b>
                        <button type="button" title="One more" aria-label="One more" disabled={j.n >= MAX_N} onClick={() => count(i, 1)}><Icon name="plus" /></button>
                      </div>
                    ) : <b>{`×${j.n}`}</b>}
                  </li>
                ))}
              </ol>
            ) : null}
            {put ? <button type="button" className={fl.addStage} data-add="" aria-haspopup="listbox" onClick={e => choose(e, add())}><b className={fl.no}><Icon name="plus" /></b><span>Workflow</span></button> : null}
            <div className={p.price}>
              <Icon name="tag" /><span>Price</span>
              {put ? <Price price={pack.price} put={price => put({ price })} /> : <b>{priceSays(pack)}</b>}
              {put ? (
                <button type="button" className={f.choice} title="How often" aria-haspopup="listbox" onClick={e => choose(e, { label: 'How often', end: true, now: pack.kind, pick: v => put({ kind: v === 'recurring' ? 'recurring' : 'one' }), items: KINDS.map(k => ({ v: k.kind, name: k.name })) })}>
                  <span>{KINDS.find(k => k.kind === pack.kind)?.name}</span><Icon name="pick" />
                </button>
              ) : null}
            </div>
          </div>
        </section>
        <section className={fl.right} aria-label="How it looks">
          <div className={fl.head}>
            <button type="button" className={`${f.round} ${fl.back}`} data-back="" title="What is in it" aria-label="Back to what is in it" onClick={() => setSeeing(false)}><Icon name="left" /></button>
            <span className={fl.eye} aria-hidden="true"><Icon name="eye" /></span>
            <span className={p.says}>Preview</span>
          </div>
          <Look pack={pack} jobs={jobs} people={people} nameOf={nameOf} room={root} menu={menu} />
        </section>
      </div>
    </div>
  )
}

/** What it sells for: typed as one types it, written out once it is left. */
function Price({ price, put }: { price: number | null; put: (price: number | null) => void }) {
  const [typed, setTyped] = useState<string | null>(null)
  return (
    <label className={p.typed}>
      RM
      <input
        inputMode="decimal" placeholder="0" aria-label="Price in RM" value={typed ?? (price === null ? '' : fig(price))}
        onChange={e => { const v = typedPrice(e.target.value); setTyped(v.text); put(v.amount) }} onBlur={() => setTyped(null)} onKeyDown={e => { if (e.key === 'Enter') setTyped(null) }}
      />
    </label>
  )
}

/** The preview: the work, who passes it to whom, and the price. */
function Look({ pack, jobs, people, nameOf, room, menu }: {
  pack: OpenPack; jobs: readonly PackJob[]; people: ReadonlyMap<string, FlowPerson>; nameOf: (id: string) => string; room: RefObject<HTMLElement | null>; menu: ReturnType<typeof useMenu>
}) {
  const [peek, setPeek] = useState<{ by: HTMLElement; job: PackJob } | null>(null)
  const box = useRef<HTMLDivElement>(null)
  /** Where the pointer is; null: come to by the keys. */
  const at = useRef<number | null>(null)
  const timer = useRef(0)
  useLayoutEffect(() => () => window.clearTimeout(timer.current), [])
  /** At the upper right of the pointer, or at its left near the page's right edge; above the row, or under it where there is no room. */
  const place = useCallback((by: HTMLElement | undefined) => {
    const el = box.current
    const page = room.current?.closest('[data-mv-room]')?.getBoundingClientRect()
    if (!el || !by?.isConnected || !page) return
    Object.assign(el.style, { left: '0px', top: '0px' })
    const own = el.getBoundingClientRect()
    const row = by.getBoundingClientRect()
    const k = own.width / el.offsetWidth || 1
    const x = at.current ?? row.left
    const right = x + 14 * k
    const over = row.top - 8 * k - own.height
    el.style.left = `${(Math.max(page.left + 12 * k, right + own.width <= page.right - 12 * k ? right : x - 14 * k - own.width) - own.left) / k}px`
    el.style.top = `${((over >= page.top + 12 * k ? over : row.bottom + 8 * k) - own.top) / k}px`
  }, [room])
  useLayoutEffect(() => place(peek?.by), [peek, place])
  const show = (by: HTMLElement, job: PackJob, x: number | null) => {
    window.clearTimeout(timer.current)
    at.current = x
    if (job.stages.length) timer.current = window.setTimeout(() => setPeek({ by, job }), WAIT)
  }
  const hide = () => { window.clearTimeout(timer.current); setPeek(null) }
  return (
    <>
      <div className={`${fl.pane} ${p.look}`} onScroll={hide}>
        <article className={p.leaf} {...menu} onContextMenu={e => { hide(); menu.onContextMenu(e) }}>
          <h2>{pack.name || NEW_PACK}</h2>
          {jobs.length ? (
            <ol className={p.jobs}>
              {jobs.map((j, i) => (
                <li
                  key={j.flow || `${j.name}${i}`}
                  onMouseEnter={(e: MouseEvent<HTMLElement>) => { if (window.matchMedia?.('(hover: hover)').matches) show(e.currentTarget, j, e.clientX) }}
                  onMouseMove={e => { at.current = e.clientX; if (peek) place(peek.by) }} onMouseLeave={hide}
                  onFocus={(e: FocusEvent<HTMLElement>) => { if (e.target.matches(':focus-visible')) show(e.currentTarget, j, null) }} onBlur={hide}
                >
                  <Icon name={j.icon} />
                  <span className={p.job}>{j.stages.length ? <Link href={flowHref(j.flow)} prefetch={false} onClick={hide}>{j.name}</Link> : j.name} <small>{`×${j.n}`}</small></span>
                  {j.stages.length ? <Relay stages={j.stages} people={people} look={p.relay} /> : null}
                </li>
              ))}
            </ol>
          ) : null}
          <div className={p.total}><span>Price</span><b>{priceSays(pack)}</b><small>{everySays(pack)}</small></div>
        </article>
      </div>
      {peek ? <div className={fl.peek} role="tooltip" ref={box}><Trail stages={peek.job.stages} nameOf={nameOf} /></div> : null}
    </>
  )
}
