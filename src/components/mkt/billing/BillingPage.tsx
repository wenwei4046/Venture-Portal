'use client'

import { useEffect, useRef, useState } from 'react'
import { useEscape } from '@/components/hrv/overlay'
import { monthSum, onMonth, openBefore, ownOn, ownTotal, ready, rm, standGroups, stillOpen, totalOf, type Book, type BookLine, type CoSum } from '@/lib/marketing/bill-book'
import { lineMonth } from '@/lib/marketing/bill-ties'
import { useTell } from '../campaign/useTell'
import { useDrop } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { Focus, keepIn } from '../frame/Layer'
import MvPage from '../frame/Page'
import { useSay } from '../frame/Say'
import { useAgain } from '../frame/useAgain'
import Bill from './Bill'
import Goods from './Goods'
import Groups, { PickCo } from './Groups'
import Month, { MonthNav } from './Month'
import Own from './Own'
import Strip from './Strip'
import { useBillAt } from './useBillAt'
import { useBook } from './useBook'
import { useLeaving } from './useLeaving'
import b from './billing.module.css'

// Billing (Marketing View v2, 2026-12-27 — note 17): choose a company, choose its products, bill it. All of them by how their
// money stands; one of them with the product list at its left and its bill at its right. Marketing submits a month to Finance,
// and takes it back until an invoice of theirs has it. The managers' alone. What is on it follows its address (useBillAt.ts).

export default function BillingPage({ book: sent, may }: { book: Book; may: boolean }) {
  const { choose, isOpen, shut } = useDrop()
  const { say, said } = useSay()
  // Left with something on its way, what became of it is said wherever one is by then.
  const { book, lines, waits, unsaved, change, settle, add, cut, submit, back, tie, reread } = useBook(sent, useTell(say, 'Billing'), undefined, lead)
  const { month, co, line: asked, go, turn, opened } = useBillAt(book)
  /** To a line, on the month it is billed in that is nearest to this one. */
  function lead(l: BookLine) {
    settle()
    go(book.cos.find(c => c.id === l.co)?.code ?? '', lineMonth({ first: l.first, end: l.last }, month), l.id)
  }
  useLeaving([...new Set(lines.flatMap(l => (unsaved.has(l.id) ? [l.name] : [])))].join(', '))
  // What Finance did with a bill meanwhile shows once the window comes back.
  useAgain(() => waits || isOpen())
  /** The line that is open, the one just added, and the one to be brought into sight; the product list over the page, where there is no room beside it. */
  const [open, setOpen] = useState('')
  const [fresh, setFresh] = useState('')
  const [sight, setSight] = useState('')
  const [list, setList] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const over = useRef<HTMLElement>(null)

  const close = () => {
    const el = document.activeElement
    settle()
    if (el instanceof HTMLElement && el.closest('[data-on]')) document.querySelector<HTMLElement>('[data-line][data-on] button[aria-expanded]')?.focus({ preventScroll: true })
    setOpen('')
  }
  useEscape(!!open && !list, close)
  useEscape(list, () => setList(false))
  // A press beside the line that is open closes it.
  useEffect(() => {
    if (!open) return
    const press = (e: Event) => { if (!shut() && e.target instanceof Element && e.target.isConnected && !e.target.closest('[data-line], [data-drop], [data-side], [role="status"]')) { settle(); setOpen('') } }
    document.addEventListener('click', press)
    return () => document.removeEventListener('click', press)
  }, [open, settle, shut])
  // Another company, or month: nothing is open on it, and it begins at its top.
  const [place, setPlace] = useState(`${co?.id}${month}`)
  if (place !== `${co?.id}${month}`) {
    setPlace(`${co?.id}${month}`)
    setOpen('')
    setList(false)
  }
  // A line that was asked for by whatever led here: open. The address has done its work then.
  const [took, setTook] = useState('')
  if (asked !== took) {
    setTook(asked)
    if (asked) {
      setOpen(asked)
      setSight(asked)
    }
  }
  useEffect(() => { if (asked) opened() }, [asked, opened])
  useEffect(() => { if (box.current) box.current.scrollTop = 0 }, [co?.id])
  useEffect(() => {
    if (!sight) return
    document.querySelector(`[data-line="${sight}"]`)?.scrollIntoView?.({ block: 'center', behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }, [sight])

  const pick = (code: string, at?: string) => { settle(); go(code, at) }
  const gone = month < book.now
  const on = co ? onMonth(lines, month, co.id) : []
  /** What Finance billed of the month by hand. */
  const own = ownOn(book.own, month, co?.id)
  const sells = may && !!co && !gone
  const put = (g: Book['goods'][number]) => {
    if (!co) return
    settle()
    const id = add(g, co.id, month)
    setFresh(id)
    setSight(id)
    setOpen(id)
    setList(false)
  }
  const send = (cos: readonly CoSum[], known: readonly string[]) => {
    submit(cos.flatMap(c => ready(c.list)), month, made => {
      const whose = cos.filter(c => made.some(x => x.line.co === c.co.id))
      return `${whose.length > 1 ? `${whose.length} companies` : whose[0]?.co.name}: submitted ${rm(totalOf(made))}`
    }, known)
  }
  const nav = { month, now: book.now, from: book.from, to: book.to, left: openBefore(lines, book, month, co?.id)[0] ?? null, turn: (m: string) => { settle(); turn(m) } }
  return (
    <MvPage
      title="Billing" beside={<MonthNav {...nav} />} scroller={box}
      plus={!may ? null : co ? (
        sells ? <button type="button" className={`${f.btn} ${f.make} ${b.make} ${b.onlyNarrow}`} title="Add a product" aria-label="Add a product" onClick={() => { settle(); setOpen(''); setList(true) }}><Icon name="plus" /><span>Product</span></button> : null
      ) : (
        <button
          type="button" className={`${f.btn} ${f.make} ${b.make}`} title="New bill" aria-label="New bill" aria-haspopup="dialog"
          onClick={e => choose(e, { label: 'New bill', end: true, look: b.pickCo, body: ({ close }) => <PickCo cos={book.cos.filter(c => c.group)} pick={v => { close(); pick(v, gone ? book.now : undefined) }} /> })}
        >
          <Icon name="plus" /><span>New bill</span>
        </button>
      )}
      over={list && sells ? (
        <div className={b.over}>
          <div className={b.dim} onClick={() => setList(false)} aria-hidden="true" />
          <section ref={over} className={`${b.side} ${b.goods}`} data-side="" role="dialog" aria-modal="true" aria-label="Product list" tabIndex={-1} onKeyDown={keepIn}>
            <Goods goods={book.goods} add={put} close={() => setList(false)} />
          </section>
          <Focus box={over} />
        </div>
      ) : null}
    >
      <MonthNav {...nav} phone />
      <Strip cos={book.cos} at={co} waiting={c => stillOpen(onMonth(lines, month, c.id), book)} pick={code => pick(code)} reread={async () => { const now = await reread(); if (now) say(`${now.cos.length} companies, up to date with Venture`) }} />
      <main className={b.main}>
        {sells ? (
          <section className={`${b.side} ${b.goods}`} data-side="" aria-label="Product list"><Goods goods={book.goods} add={put} /></section>
        ) : (
          <Month month={month} of={co?.name ?? ''} sum={monthSum(lines, book, month, co?.id)} own={ownTotal(own)} turn={nav.turn} />
        )}
        <div className={b.list}>
          {co ? <Own list={own} /> : null}
          {co ? (
            <Bill
              co={co} list={on} month={month} book={book} goods={book.goods} own={own} open={open} fresh={fresh} unsaved={unsaved} setOpen={id => { settle(); setOpen(id) }}
              does={may ? { change, settle, cut, back, tie } : null}
              submit={may ? known => { setOpen(''); send([{ co, list: on, total: 0, what: '' }], known) } : null}
              empty={{ says: sells ? 'Choose a product' : 'No bill', list: sells ? () => setList(true) : null }}
            />
          ) : (
            <Groups groups={standGroups(lines, book.cos, month)} cos={book.cos} own={own} month={month} pick={code => pick(code)} submit={may && !book.closed.includes(month) ? send : null} />
          )}
        </div>
      </main>
      {said}
    </MvPage>
  )
}
