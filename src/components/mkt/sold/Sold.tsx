'use client'

import { useMemo, useRef, type MouseEvent, type ReactNode } from 'react'
import Link from 'next/link'
import {
  againFor, againOn, cancelOn, monthNear, monthsSay, monthSum, priceAt, rm, saysOf, sinceOf, soldOn, stopOn, totalOf, type BookCell, type BookCo, type BookItem, type BookLine,
} from '@/lib/marketing/bill-book'
import { billHref } from '@/lib/marketing/bill-ties'
import { BUILDER_TABS } from '@/lib/marketing/nav'
import Month, { MonthNav } from '../billing/Month'
import { Sign, signOf, STANDS } from '../billing/parts'
import Strip from '../billing/Strip'
import type { BillBook } from '../billing/useBook'
import b from '../billing/billing.module.css'
import CoMark from '../frame/CoMark'
import { useDrop, useMenu, type DropItem, type DropList } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import MvPage from '../frame/Page'
import type { SoldAt } from './useSoldAt'
import s from './sold.module.css'

// Builder › Product › Sold (Marketing View v2, 2026-12-27; Loo: "product 本身要多一个 tab，显示它已经卖了什么 product"): what Marketing sold, over every
// company — what comes every month, which this month is what runs now, and what was sold once —, a month at a time, with where its money stands. A line
// is stopped, or cancelled, or sold again from here. They are Billing's own lines, months, rules and queue (bill-book.ts, useBook.ts): what is done here
// shows there, and the other way round.

/** So many products that the list of them searches itself. */
const MANY = 7

export default function Sold({ bill, at, may, page, views, names }: {
  bill: BillBook
  at: SoldAt
  /** Viewing as somebody, it is only read. */
  may: boolean
  page: string
  /** The switch to the products and back. */
  views: ReactNode
  /** What the products are called now: a line keeps the name it was sold by. */
  names: ReadonlyMap<string, string>
}) {
  const { choose, shut, by } = useDrop()
  const { book, lines, unsaved } = bill
  const { month, co, of, narrow } = at
  const box = useRef<HTMLDivElement>(null)

  const shown = useMemo(() => lines.filter(l => (!co || l.co === co.id) && (!of || l.product === of)), [lines, co, of])
  const { every, once, ended } = useMemo(() => soldOn(shown, book.cos, month, book), [shown, book, month])
  const sum = useMemo(() => monthSum(shown, book, month), [shown, book, month])
  const cos = useMemo(() => new Map(book.cos.map(c => [c.id, c])), [book.cos])
  const goods = useMemo(() => {
    const all = new Map<string, { name: string; items: readonly BookItem[] }>()
    for (const l of lines) all.set(l.product, { name: names.get(l.product) ?? l.name, items: l.items })
    if (of && !all.has(of)) all.set(of, { name: names.get(of) ?? 'That product', items: [] })
    return [...all].map(([id, g]) => ({ id, ...g })).sort((a, c) => a.name.localeCompare(c.name, 'en'))
  }, [lines, names, of])

  // ── What can be done with a line, on the month it stands in ──
  const near = (m: string) => monthNear(m, book.now)
  const coOf = (l: BookLine) => cos.get(l.co)
  const billAt = (l: BookLine, m: string) => billHref(coOf(l)?.code ?? '', l.id, m, book.now)
  const goodOf = (l: BookLine) => book.goods.find(g => g.id === l.product) ?? null
  const sell = (l: BookLine): { says: string; note: string; go: (() => void) | null } | null => {
    const from = may ? againOn(l, book, lines) : null
    if (!from) return null
    const good = goodOf(l)
    const much = againFor(l)
    return {
      says: `Sell again ${l.kind === 'recurring' ? 'from' : 'in'} ${near(from)}`, note: !good ? 'Not on the list' : much === null ? 'No price' : rm(much),
      go: good && (() => bill.resell(l, good, from)),
    }
  }
  const listOf = (l: BookLine, m: string): DropList => {
    const last = may ? stopOn(l, m) : null
    const cut = may ? cancelOn(l, m, book) : null
    const more = sell(l)
    const items: DropItem[] = []
    if (last) items.push({ name: `Stop after ${near(last)}`, icon: 'halt', do: () => bill.stop(l, last) })
    if (cut) {
      items.push({
        name: l.kind === 'one' && l.over === 1 ? 'Cancel' : `Cancel from ${near(cut.from)}`, icon: 'trash',
        note: cut.back.length > 1 ? `${cut.back.length} bills taken back` : cut.back.length ? 'bill taken back' : cut.stays ? `${near(cut.stays.month)} stays` : undefined, do: () => bill.cut(l, m, 'cancelled'),
      })
    }
    if (more) items.push({ name: more.says, icon: 'plus', note: more.note, off: !more.go, do: () => more.go?.() })
    items.push({ name: 'Open in Billing', icon: 'bill', gap: items.length > 0, href: billAt(l, m) })
    if (l.project) items.push({ name: l.project, icon: 'pack', href: `/marketing/projects/${encodeURIComponent(l.project)}` })
    return { label: `${l.name}, ${coOf(l)?.name ?? ''}`, end: true, items }
  }
  /** The month its row is about: one that ended stands beside this one, and is about its last. */
  const aboutOf = (l: BookLine) => (ended.includes(l) ? l.last ?? month : month)
  const menu = useMenu(el => {
    const row = el.closest<HTMLElement>('[data-row]')
    const line = row && shown.find(l => l.id === row.dataset.row)
    return row && line ? { el: row.querySelector<HTMLElement>('a') ?? row, list: { ...listOf(line, aboutOf(line)), end: false } } : null
  })
  const lit = by?.closest<HTMLElement>('[data-row]')?.dataset.row ?? null
  const hands = {
    ...menu,
    // The press that closed a list opens nothing: stopped here, before a line's own link hears it.
    onClickCapture: (e: MouseEvent<HTMLElement>) => {
      menu.onClickCapture(e)
      if (!shut()) return
      e.preventDefault()
      e.stopPropagation()
    },
  }

  // ── What stands over the lists ──
  /** No month before the first there is anything of, nor over a year ahead. */
  const turn = (m: string) => { if (m >= book.from && m <= book.to) narrow({ m: m === book.now ? '' : m }) }
  const nav = { month, now: book.now, from: book.from, to: book.to, left: null, turn }
  const good = goods.find(g => g.id === of)
  const pick = (
    <button
      type="button" className={s.pick} title="Product" aria-label={`Product: ${good?.name ?? 'All products'}`} aria-haspopup="listbox"
      onClick={e => choose(e, {
        label: 'Product', end: true, find: goods.length > MANY, now: of, pick: v => narrow({ of: v }),
        items: [{ v: '', name: 'All products', icon: 'all' }, ...goods.map(g => ({ v: g.id, name: g.name, icon: signOf(g.items) }))],
      })}
    >
      <Icon name={good ? signOf(good.items) : 'all'} /><span>{good?.name ?? 'All products'}</span><Icon name="pick" />
    </button>
  )
  const row = (line: BookLine, cell: BookCell) => {
    const now = coOf(line)
    return now ? (
      <Row
        key={line.id} line={line} co={now} when={sinceOf(line, cell)} amount={cell.amount} href={billAt(line, month)} on={lit === line.id} unsaved={unsaved.has(line.id)} tip={saysOf(cell)}
        stand={<span className={s.stand} data-is={cell.is}>{cell.is === 'open' ? <i aria-hidden="true" /> : <Icon name={STANDS[cell.is].icon} />}{STANDS[cell.is].name}</span>}
      >
        <button type="button" className={`${f.round} ${s.dots}`} title="Stop, cancel, sell again" aria-label={`${line.name}, ${now.name}, more`} aria-haspopup="menu" onClick={e => choose(e, listOf(line, month))}><Icon name="more" /></button>
      </Row>
    ) : null
  }
  const now = month === book.now
  return (
    <MvPage title="Builder" tabs={BUILDER_TABS.map(t => ({ ...t, on: t.href === page }))} beside={<span className={s.inBar}>{views}</span>} tools={<span className={s.inBarToo}><MonthNav {...nav} />{pick}</span>} plus={null} scroller={box}>
      <div className={s.under}>{views}{pick}<span className={s.nav}><MonthNav {...nav} phone /></span></div>
      <Strip cos={book.cos} at={co} waiting={() => false} pick={code => narrow({ co: code })} reread={async () => { await bill.reread() }} />
      <main className={b.main}>
        <Month month={month} of={[good?.name, co?.name].filter(Boolean).join(', ')} sum={sum} turn={turn} />
        <div className={b.list} {...hands}>
          {every.length ? <Card icon="repeat" is="recurring" name={now ? 'Running' : 'Recurring'} sum={`${rm(totalOf(every))}${now ? ' a month' : ''}`}>{every.map(x => row(x.line, x.cell))}</Card> : null}
          {once.length ? <Card icon="once" is="one" name="One-time" sum={rm(totalOf(once))}>{once.map(x => row(x.line, x.cell))}</Card> : null}
          {ended.length ? (
            <Card icon="halt" is="ended" name="Stopped" sum="">
              {ended.map(l => {
                const whose = coOf(l)
                const more = sell(l)
                return whose ? (
                  <Row key={l.id} line={l} co={whose} when={monthsSay(l.first, l.last ?? l.first)} amount={priceAt(l, l.last ?? month)} href={billAt(l, l.last ?? month)} on={lit === l.id} unsaved={unsaved.has(l.id)} tip="" stand={<span className={s.stand}>a month</span>}>
                    {more ? (
                      <button
                        type="button" className={`${f.btn} ${s.again}`} title={`${more.says}: ${more.note}`} disabled={!more.go}
                        // Pressed twice, or a key held down: once.
                        onClick={e => { if (e.detail < 2) more.go?.() }} onKeyDown={e => { if (e.repeat && e.key === 'Enter') e.preventDefault() }}
                      >
                        Sell again
                      </button>
                    ) : null}
                  </Row>
                ) : null
              })}
            </Card>
          ) : null}
          {every.length || once.length || ended.length ? null : (
            <section className={`${f.sheet} ${b.empty}`}>
              <Icon name="pack" />
              <b>{lines.length ? 'Nothing sold' : 'Nothing sold yet'}</b>
              {may && !lines.length ? <Link prefetch={false} className={`${f.btn} ${f.dark}`} href="/marketing/billing">Billing</Link> : null}
            </section>
          )}
        </div>
      </main>
    </MvPage>
  )
}

/** A group of them: what it is, how much, then its lines. */
function Card({ icon, is, name, sum, children }: { icon: 'repeat' | 'once' | 'halt'; is: string; name: string; sum: string; children: ReactNode }) {
  return (
    <section className={`${f.sheet} ${s.card}`} aria-label={name}>
      <header className={b.head}>
        <i className={b.disc} data-is={is} aria-hidden="true"><Icon name={icon} /></i>
        <h2>{name}</h2>
        <small>{sum}</small>
      </header>
      <ul className={s.rows}>{children}</ul>
    </section>
  )
}

/** One line: the product and what for, whose, how much and where it stands. Pressed, it opens on Billing, where the rest of it is changed. */
function Row({ line, co, when, amount, href, on, unsaved, stand, tip, children }: {
  line: BookLine
  co: BookCo
  /** Its months, in words: they stand whole, what for gives way. */
  when: string
  amount: number | null
  href: string
  on: boolean
  unsaved: boolean
  stand: ReactNode
  /** Where it stands, with its days and its invoice. */
  tip: string
  children: ReactNode
}) {
  const much = amount === null ? 'No price' : rm(amount)
  return (
    <li className={s.row} data-row={line.id} data-on={on || undefined}>
      <Sign items={line.items} />
      <div className={s.what}>
        <Link href={href} prefetch={false} draggable={false} title={[`${line.name}, ${co.name}`, [line.note, when].filter(Boolean).join(' · '), [much, tip].filter(Boolean).join(' · ')].filter(Boolean).join('\n')}>{line.name}</Link>
        {line.note || when ? <small>{line.note ? <span>{line.note}</span> : null}{when ? <time>{line.note ? ' · ' : ''}{when}</time> : null}</small> : null}
        {unsaved ? <small className={s.unsaved}>Not saved</small> : null}
      </div>
      <CoMark co={co} className={s.co} />
      <div className={s.money}>
        <b className={amount === null ? b.noPrice : undefined}>{much}</b>
        {stand}
      </div>
      {children}
    </li>
  )
}
