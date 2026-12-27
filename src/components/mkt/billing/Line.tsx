'use client'

import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import Link from 'next/link'
import {
  cancelOn, fig, invoiceOf, lastSent, leftOf, monthNear, openOn, priceAt, priceOpen, rm, saysOf, subOf, termOf, typedPrice, type BookGood, type BookLine, type LinePatch,
  type OnMonth, type Span,
} from '@/lib/marketing/bill-book'
import { useDrop } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { Sign, STANDS } from './parts'
import b from './billing.module.css'

export interface LineDoes {
  change: (id: string, patch: LinePatch, typed?: boolean) => void
  settle: () => void
  cut: (line: BookLine, month: string) => void
  back: (line: BookLine, month: string) => void
}
const stop = (e: MouseEvent) => e.stopPropagation()
/** A pointer that hovers has keys beside it: the price is ready to be typed. */
const keys = () => !!window.matchMedia?.('(hover: hover)').matches

/** One line of a bill. Pressed, it opens where it stands: its price, how often and until when; once submitted it says where it is. In a month gone by
 * it is changed as in this one until it, or one after it, is submitted; then it is read — but for its price, where it has none. */
export default function Line({ on, month, open, fresh, unsaved, good, co, does, span, setOpen }: {
  on: OnMonth
  month: string
  open: boolean
  /** Just put on the bill. */
  fresh: boolean
  /** Something of it is not kept, and nobody answers. */
  unsaved: boolean
  /** Its product as it is on the list now; none. */
  good: BookGood | null
  /** Its company's code. */
  co: string
  /** null: nobody changes anything here. */
  does: LineDoes | null
  span: Span
  setOpen: (open: boolean) => void
}) {
  const { line, cell } = on
  const { choose, shut } = useDrop()
  const button = useRef<HTMLButtonElement>(null)
  const price = useRef<HTMLInputElement>(null)
  const [typed, setTyped] = useState<string | null>(null)
  const mine = !!does && openOn(line, month, span)
  const edit = open && mine && !cell.bill
  const asks = open && !!does && !cell.bill && priceOpen(line, month, span)
  const past = !!lastSent(line)
  const full = priceAt(line, month)

  // The one just added is seen, its price ready to be typed.
  useEffect(() => {
    const el = price.current
    if (!open || !fresh || !el || !(keys() || !el.value)) return
    el.focus({ preventScroll: true })
    el.select()
  }, [open, fresh])

  const toggle = (e: MouseEvent) => { stop(e); if (!shut()) setOpen(!open) }
  const leave = () => { setTyped(null); does?.settle() }
  /** Enter, where one types: done with it. */
  const done = (e: KeyboardEvent) => {
    if (e.key !== 'Enter') return
    e.preventDefault()
    leave()
    setOpen(false)
    button.current?.focus({ preventScroll: true })
  }
  const setPrice = (amount: number | null, still = true) => does?.change(line.id, { price: { month, amount } }, still)
  const list = asks && good?.price && (!past || full === null) && full !== good.price ? good.price : null
  const term = mine ? termOf(line, month) : null
  const cuts = mine && !cell.bill ? cancelOn(line, month, span) : null
  const cutSays = cuts?.gone ? 'Remove' : `Cancel it from ${monthNear(cuts?.from ?? month, span.now)}`
  return (
    <div className={`${b.line}${open ? ` ${b.open}` : ''}${fresh ? ` ${b.fresh}` : ''}`} data-line={line.id} data-on={open || undefined} onClick={toggle}>
      <Sign items={line.items} />
      <div className={b.what}>
        <button ref={button} type="button" aria-expanded={open} onClick={toggle}>{line.name}</button>
        {edit ? (
          <input
            className={b.note} placeholder="What for" aria-label="What for" maxLength={40} value={line.note} onClick={stop} onKeyDown={done}
            onChange={e => does?.change(line.id, { note: e.target.value }, true)} onBlur={leave}
          />
        ) : null}
        {subOf(line, cell, edit) ? <small>{subOf(line, cell, edit)}</small> : null}
        {unsaved ? <small className={b.unsaved}>Not saved</small> : null}
      </div>
      {asks ? (
        <div className={b.ask}>
          <label className={b.price} onClick={stop}>
            RM
            <input
              ref={price} className={b.priceIn} inputMode="decimal" placeholder="0" aria-label={line.over > 1 ? 'Price in RM, all of it' : 'Price in RM'} value={typed ?? (full === null ? '' : fig(full))}
              onChange={e => { const v = typedPrice(e.target.value); setTyped(v.text); setPrice(v.amount) }} onBlur={leave} onKeyDown={done}
            />
          </label>
          {list ? <button type="button" title="Back to the list price" onClick={e => { stop(e); setTyped(null); setPrice(list, false) }}>List {fig(list)}</button> : null}
        </div>
      ) : (
        <b className={`${b.rm}${cell.amount === null ? ` ${b.noPrice}` : ''}`}>{cell.amount === null ? 'No price' : rm(cell.amount)}</b>
      )}
      <span className={b.mark} data-is={cell.is} title={saysOf(cell)} role="img" aria-label={saysOf(cell)}>
        {cell.is === 'open' ? <i /> : cell.is === 'soon' ? null : <Icon name={STANDS[cell.is].icon} />}
      </span>
      {open ? (
        <div className={b.about} onClick={stop}>
          {edit && !past && month === line.first ? (
            <div className={`${f.seg} ${f.words} ${b.often}`} role="group" aria-label="How often">
              <button type="button" aria-pressed={line.kind === 'recurring'} onClick={() => { if (line.kind === 'one') does?.change(line.id, { kind: 'recurring' }) }}><Icon name="repeat" />Recurring</button>
              <button type="button" aria-pressed={line.kind === 'one'} onClick={() => { if (line.kind === 'recurring') does?.change(line.id, { kind: 'one' }) }}>One-time</button>
            </div>
          ) : null}
          {cell.bill && cell.is !== 'going' ? <span className={b.inv}><b>{invoiceOf(cell.bill).no}</b><small>{invoiceOf(cell.bill).says}</small></span> : null}
          {line.project ? <Link className={b.ofProject} href={`/marketing/projects/${encodeURIComponent(line.project)}`} prefetch={false}>{line.project}</Link> : null}
          {term ? (
            <button
              type="button" className={`${f.choice} ${b.term}`} title={term.what} aria-haspopup="listbox"
              onClick={e => choose(e, { label: term.what, now: term.now, items: term.items, pick: v => { const to = term.items.find(x => x.v === v); if (to && v !== term.now) does?.change(line.id, to.patch) } })}
            >
              <span>{term.says}</span><Icon name="pick" />
            </button>
          ) : null}
          {line.over > 1 && cell.amount !== null ? <span className={b.each}>{rm(cell.amount)} {asks ? 'this month' : `of ${fig(full ?? 0)}`}</span> : null}
          <span className={b.acts}>
            {does && !line.project ? <Tasks line={line} co={co} /> : null}
            {does && cell.is === 'sub' && cell.bill && !cell.bill.no ? (
              <button type="button" className={f.round} title="Take it back" aria-label="Take it back" onClick={() => does.back(line, month)}><Icon name="back" /></button>
            ) : null}
            {cuts ? (
              <button type="button" className={f.round} title={cutSays} aria-label={cutSays} onClick={() => { setOpen(false); does?.cut(line, month) }}><Icon name="trash" /></button>
            ) : null}
          </span>
        </div>
      ) : null}
    </div>
  )
}

/** Start the tasks: New Task with the product's workflows, for this company. Those made for the line already are listed first; what none of them
 * covers yet is started after them. */
function Tasks({ line, co }: { line: BookLine; co: string }) {
  const { choose } = useDrop()
  const flows = line.items.filter(i => i.flow)
  if (!flows.length) return null
  const href = `/marketing/new?sub=${encodeURIComponent(co)}&sold=${line.id}`
  const waits = !flows.some(i => i.saved)
  const left = leftOf(line)
  const some = line.tasks.some(t => t.covers && flows.some(i => i.flow === t.flow))
  const says = waits ? `Save ${flows.length > 1 ? 'its workflows' : flows[0].name} in Builder first` : line.tasks.length ? `Tasks: ${line.tasks.length}` : 'Start the tasks'
  if (!line.tasks.length && !waits) return <Link className={f.round} href={href} prefetch={false} title={says} aria-label={says}><Icon name="task" /></Link>
  return (
    <button
      type="button" className={f.round} title={says} aria-label={says} aria-disabled={waits && !line.tasks.length ? true : undefined} aria-haspopup={line.tasks.length ? 'menu' : undefined}
      onClick={e => {
        if (!line.tasks.length) return
        choose(e, {
          label: 'Tasks', end: true,
          items: [
            ...line.tasks.map(t => ({ name: t.name, note: t.done ? 'Done' : t.code, icon: 'task' as const, href: `/marketing/projects/${encodeURIComponent(t.code)}`, v: t.id })),
            ...(left ? [{ name: some ? 'Start the rest' : 'Start again', icon: 'plus' as const, gap: true, href }] : []),
          ],
        })
      }}
    >
      <Icon name="task" />{line.tasks.length ? <i aria-hidden="true" /> : null}
    </button>
  )
}
