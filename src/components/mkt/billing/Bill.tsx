'use client'

import { useLayoutEffect, useRef } from 'react'
import { alreadySays, footOf, ready, rm, totalOf, type Book, type BookCo, type BookGood, type BookOwn, type OnMonth } from '@/lib/marketing/bill-book'
import { useDrop } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import Already from './Already'
import Line, { type LineDoes } from './Line'
import { Mark, STANDS } from './parts'
import b from './billing.module.css'

const KINDS = [{ kind: 'recurring', name: 'Recurring', icon: 'repeat' }, { kind: 'one', name: 'One-time', icon: 'once' }] as const

/** One company's bill of a month: what comes every month, what comes once, and at its foot the whole of it with the one button. */
export default function Bill({ co, list, month, book, goods, own, open, fresh, unsaved, does, setOpen, submit, empty }: {
  co: BookCo
  list: readonly OnMonth[]
  month: string
  book: Book
  goods: readonly BookGood[]
  /** What Finance billed of it by hand: said before the rest is submitted. */
  own: readonly BookOwn[]
  open: string
  fresh: string
  unsaved: ReadonlySet<string>
  does: LineDoes | null
  setOpen: (id: string) => void
  /** `known`: Finance's own invoices that were said, by their ids. */
  submit: ((known: readonly string[]) => void) | null
  empty: { says: string; list: (() => void) | null }
}) {
  const { choose } = useDrop()
  const box = useRef<HTMLDivElement>(null)
  // A line that changed its kind slides over to the other card.
  const was = useRef(new Map<string, { kind: string; top: number }>())
  useLayoutEffect(() => {
    const calm = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const now = new Map<string, { kind: string; top: number }>()
    for (const { line } of list) {
      const el = box.current?.querySelector<HTMLElement>(`[data-line="${line.id}"]`)
      if (!el) continue
      const r = el.getBoundingClientRect()
      const old = was.current.get(line.id)
      if (old && old.kind !== line.kind && !calm) {
        const k = r.width / el.offsetWidth || 1
        el.animate?.([{ transform: `translateY(${(old.top - r.top) / k}px)` }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2, .8, .2, 1)' })
      }
      now.set(line.id, { kind: line.kind, top: r.top })
    }
    was.current = now
  })
  const foot = footOf(list, month, book)
  if (!list.length) {
    return (
      <section className={`${f.sheet} ${b.empty}`}>
        <Icon name="pack" />
        <b>{empty.says}</b>
        {empty.list ? <button type="button" className={`${f.btn} ${f.dark} ${b.onlyNarrow}`} onClick={empty.list}>Product list</button> : null}
      </section>
    )
  }
  return (
    <div ref={box} style={{ display: 'contents' }}>
      {KINDS.map(k => {
        const mine = list.filter(x => x.line.kind === k.kind)
        return mine.length ? (
          <section key={k.kind} className={f.sheet} aria-label={k.name}>
            <header className={b.head}>
              <i className={b.disc} data-is={k.kind} aria-hidden="true"><Icon name={k.icon} /></i>
              <h2>{k.name}</h2>
              <small>{rm(totalOf(mine))}</small>
            </header>
            {mine.map(x => (
              <Line
                key={x.line.id} on={x} month={month} open={open === x.line.id} fresh={fresh === x.line.id} unsaved={unsaved.has(x.line.id)}
                good={goods.find(g => g.id === x.line.product) ?? null} co={co.code} does={does} span={book}
                setOpen={yes => setOpen(yes ? x.line.id : '')}
              />
            ))}
          </section>
        ) : null
      })}
      <footer className={`${f.glass} ${b.foot}`}>
        <Mark co={co} />
        <b>{rm(foot.total)}</b>
        {foot.open && submit ? (
          <button type="button" className={`${f.btn} ${f.dark} ${b.submit}`} disabled={!!foot.wait} title={foot.wait ?? `Submit to Finance, who bills ${co.name}`}
            // The second press of two that was meant for what stood over it — the product list, closed by the first — submits nothing.
            aria-haspopup={own.length ? 'dialog' : undefined}
            onClick={e => {
              if (e.detail > 1) return
              if (!own.length) return submit([])
              const says = alreadySays(co, own, month)
              choose(e, { label: says, end: true, look: `${b.pickCo} ${b.give}`, body: ({ close }) => <Already says={says} much={totalOf(ready(list))} close={() => close(true)} go={() => { close(true); submit(own.map(o => o.id)) }} /> })
            }}
          >
            {foot.says}
          </button>
        ) : foot.open ? null : (
          <span className={b.state} data-is={foot.is}><Icon name={STANDS[foot.is].icon} />{STANDS[foot.is].name}</span>
        )}
      </footer>
    </div>
  )
}
