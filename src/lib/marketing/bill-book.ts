// Billing as its page has it (Marketing View v2, 2026-12-27 — note 17, migs 20261227100000, 20261227160000 and 20261227234000): what each company buys of Marketing's
// products, a line each, with its months — how much falls in each and how it stands. Read whole from mkt_bill_book(); the
// figures are the database's. What is changed here and not kept yet is worked out by the same rule until the database has
// answered (bill-book.test.ts holds the two to the same numbers). Months are 'YYYY-MM'; money is added in sen. Pure.

import { calledName } from './called'

export type BillKind = 'one' | 'recurring'
/** To submit · its month has not begun · with Finance · billed · paid. The invoice says it, never a word typed here. `going`: this page has handed
 * it in, and the database has not said yet that it is. */
export type BillStand = 'open' | 'soon' | 'going' | 'sub' | 'sent' | 'paid'

export interface CellBill {
  /** '' while the database has not answered. */
  id: string
  on: string
  by: string
  /** Finance's invoice — a draft of theirs too; none yet. */
  no: string | null
  billed: string | null
  paid: string | null
}
export interface BookCell { month: string; part: number | null; amount: number | null; is: BillStand; bill: CellBill | null }
export interface BookItem { name: string; icon: string | null; n: number; flow: string | null; saved: boolean }
/** `flow`: the workflow it is of. `covers`: that one need not be started again — not cancelled; on a recurring line, not done either. */
export interface BookTask { id: string; code: string; name: string; done: boolean; flow: string | null; covers: boolean }
/** `given`: the day it was. */
export interface BookPrice { month: string; amount: number | null; given: string }
export interface BookLine {
  id: string
  /** A product project's line: its Track ID. It is billed as its page says, and changed there. */
  project: string | null
  co: string
  product: string
  name: string
  note: string
  kind: BillKind
  first: string
  last: string | null
  over: number
  rev: number
  /** The lines in whose place it was put on the bill: stopped by then, or what it was sold again from. */
  instead: string[]
  items: BookItem[]
  prices: BookPrice[]
  tasks: BookTask[]
  months: BookCell[]
}
export interface BookGood { id: string; name: string; kind: BillKind; price: number | null; items: BookItem[] }
export interface BookCo { id: string; code: string; name: string; group: boolean }
/** An invoice of Marketing's that Finance made by hand: on no line here. It is shown, and counted nowhere. */
export interface BookOwn { id: string; co: string; month: string; no: string; is: 'draft' | 'sent' | 'paid'; total: number }
export interface Book {
  /** The moment it was read, in milliseconds of the database's clock. */
  read: number
  today: string
  now: string
  from: string
  to: string
  /** The months Finance has closed: nothing more is submitted in them. */
  closed: string[]
  cos: BookCo[]
  goods: BookGood[]
  lines: BookLine[]
  own: BookOwn[]
}

// ── Read ────────────────────────────────────────────────────────────────────────────────────────────────────────────

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const rows = (v: unknown) => (Array.isArray(v) ? v.filter(isObj) : [])
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const orNull = (v: unknown) => (typeof v === 'string' && v ? v : null)
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null)
const MONTH = /^\d{4}-(0[1-9]|1[0-2])/
const mon = (v: unknown) => (typeof v === 'string' && MONTH.test(v) ? v.slice(0, 7) : null)
const kindOf = (v: unknown): BillKind => (v === 'recurring' ? 'recurring' : 'one')
const STANDS: readonly BillStand[] = ['open', 'soon', 'sub', 'sent', 'paid']

const itemOf = (i: Record<string, unknown>): BookItem => ({ name: str(i.name), icon: orNull(i.icon), n: Math.max(1, num(i.n) ?? 1), flow: orNull(i.flow), saved: i.saved === true })
const cellOf = (c: Record<string, unknown>): BookCell[] => {
  const month = mon(c.month)
  if (!month) return []
  const b = isObj(c.bill) ? c.bill : null
  return [{
    month, part: num(c.part), amount: num(c.amount), is: STANDS.find(s => s === c.is) ?? 'open',
    bill: b && { id: str(b.id), on: str(b.on), by: calledName(str(b.by)), no: orNull(b.no), billed: orNull(b.billed), paid: orNull(b.paid) },
  }]
}
const lineOf = (l: Record<string, unknown>): BookLine => ({
  id: str(l.id), project: orNull(l.project), co: str(l.co), product: str(l.product), name: str(l.name), note: str(l.note), kind: kindOf(l.kind),
  first: mon(l.first) ?? '', last: mon(l.last), over: Math.max(1, num(l.over) ?? 1), rev: num(l.rev) ?? 0, instead: Array.isArray(l.instead) ? l.instead.filter((x): x is string => typeof x === 'string') : [], items: rows(l.items).map(itemOf),
  prices: rows(l.prices).flatMap(p => { const month = mon(p.month); return month ? [{ month, amount: num(p.amount), given: str(p.given) }] : [] }),
  tasks: rows(l.tasks).map(t => ({ id: str(t.id), code: str(t.code), name: str(t.name), done: t.done === true, flow: orNull(t.flow), covers: t.covers === true })),
  months: rows(l.months).flatMap(cellOf),
})

/** mkt_bill_book()'s answer; null for anything else. */
export function bookFromRow(raw: unknown): Book | null {
  if (!isObj(raw)) return null
  const now = mon(raw.now)
  if (!now) return null
  const cos = rows(raw.cos).map(c => ({ id: str(c.id), code: str(c.code), name: str(c.name) || str(c.code), group: c.group === true }))
  return {
    read: num(raw.read) ?? 0, today: str(raw.today), now, from: mon(raw.from) ?? now, to: mon(raw.to) ?? now,
    closed: (Array.isArray(raw.closed) ? raw.closed : []).flatMap(m => mon(m) ?? []),
    cos,
    goods: rows(raw.goods).map(g => ({ id: str(g.id), name: str(g.name), kind: kindOf(g.kind), price: num(g.price), items: rows(g.items).map(itemOf) })),
    lines: rows(raw.lines).map(lineOf),
    // Of a company that is not on the page there is nothing to say.
    own: rows(raw.own).flatMap((o): BookOwn[] => {
      const [month, total] = [mon(o.month), num(o.total)]
      return month && total !== null && cos.some(c => c.id === o.co) ? [{ id: str(o.id), co: str(o.co), month, no: str(o.no), is: o.is === 'draft' || o.is === 'paid' ? o.is : 'sent', total }] : []
    }),
  }
}

// ── Months and money ────────────────────────────────────────────────────────────────────────────────────────────────

const LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const at = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1
export const plus = (m: string, n: number) => { const i = at(m) + n; return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}` }
/** The last month of a one-time line, if nobody stops it. */
const endOf = (l: Pick<BookLine, 'first' | 'over'>) => plus(l.first, l.over - 1)
/** 'December' · 'Dec' · 'Dec 2026' · '24 Dec'. */
export const monthLong = (m: string) => LONG[Number(m.slice(5, 7)) - 1] ?? ''
export const monthShort = (m: string) => monthLong(m).slice(0, 3)
export const monthName = (m: string) => `${monthShort(m)} ${m.slice(0, 4)}`
export const dayName = (d: string) => `${Number(d.slice(8, 10))} ${monthShort(d)}`
/** 'Dec' — with its year where another of that name is as near. */
export const monthNear = (m: string, now: string) => (Math.abs(at(m) - at(now)) < 12 ? monthShort(m) : monthName(m))
/** 'Nov 2026' · 'Jul – Nov 2026' · 'Nov 2026 – Jan 2027'. */
export const monthsSay = (a: string, b: string) => (a === b ? monthName(a) : `${a.slice(0, 4) === b.slice(0, 4) ? monthShort(a) : monthName(a)} – ${monthName(b)}`)

const sen = (n: number | null) => Math.round((n ?? 0) * 100)
/** 1,900 · 1,933.33 */
export const fig = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })
export const rm = (n: number) => `RM ${fig(n)}`

export interface OnMonth { line: BookLine; cell: BookCell }
export const totalOf = (list: readonly OnMonth[]) => list.reduce((a, x) => a + sen(x.cell.amount), 0) / 100

/** What Finance billed of a month by hand: every company, or one. */
export const ownOn = (own: readonly BookOwn[], month: string, co = '') => own.filter(o => o.month === month && (!co || o.co === co))
export const ownTotal = (list: readonly BookOwn[]) => list.reduce((a, o) => a + sen(o.total), 0) / 100
/** Finance already billed 2990 RM 37,421.65 for Dec · Finance has a draft of RM 500 for Houzs Century, for Dec · …and a draft of RM 500 more. */
export function alreadySays(co: Pick<BookCo, 'name'>, own: readonly BookOwn[], month: string): string {
  const [drafts, out] = [own.filter(o => o.is === 'draft'), own.filter(o => o.is !== 'draft')]
  const draft = `${drafts.length > 1 ? 'drafts' : 'a draft'} of ${rm(ownTotal(drafts))}`
  if (!out.length) return `Finance has ${draft} for ${co.name}, for ${monthShort(month)}`
  return `Finance already billed ${co.name} ${rm(ownTotal(out))} for ${monthShort(month)}${drafts.length ? `, and has ${draft}` : ''}`
}

/** What falls in a month: every company's, or one's. */
export const onMonth = (lines: readonly BookLine[], month: string, co = ''): OnMonth[] =>
  lines.flatMap(line => { const cell = (!co || line.co === co) && line.months.find(c => c.month === month); return cell ? [{ line, cell }] : [] })

// ── The rule of a month, as mkt_sold_due has it ─────────────────────────────────────────────────────────────────────

type Rule = Pick<BookLine, 'kind' | 'first' | 'last' | 'over'> & { prices: readonly Pick<BookPrice, 'month' | 'amount'>[] }
/** Every month from `from` to `to` a line is billed in: a recurring one at the price that counts from that month or one before it; a
 * one-time one its part — each the same, the last takes the rounding. */
export function duesOf(l: Rule, from: string, to: string): { month: string; part: number; amount: number | null }[] {
  const end = l.last && l.last < to ? l.last : to
  const out: { month: string; part: number; amount: number | null }[] = []
  if (l.kind === 'recurring') {
    for (let m = l.first > from ? l.first : from; m <= end; m = plus(m, 1)) {
      out.push({ month: m, part: 1, amount: l.prices.filter(p => p.month <= m).at(-1)?.amount ?? null })
    }
    return out
  }
  const all = l.prices[0]?.amount ?? null
  const part = Math.round(sen(all) / l.over)
  for (let n = 1; n <= l.over; n++) {
    const month = plus(l.first, n - 1)
    if (month >= from && month <= end) out.push({ month, part: n, amount: all === null ? null : (n < l.over ? part : sen(all) - part * (l.over - 1)) / 100 })
  }
  return out
}

export type Span = Pick<Book, 'today' | 'now' | 'from' | 'to' | 'closed'>
/** Its months: what is submitted as it was submitted, the rest by the rule. */
function monthsOf(l: BookLine, span: Span): BookCell[] {
  const billed = l.months.filter(c => c.bill)
  const due = duesOf(l, span.from, span.to).map((d): BookCell => billed.find(c => c.month === d.month) ?? { ...d, is: d.month > span.now ? 'soon' : 'open', bill: null })
  return [...due, ...billed.filter(c => !due.includes(c))].sort((a, b) => (a.month < b.month ? -1 : 1))
}

// ── A line changed here ─────────────────────────────────────────────────────────────────────────────────────────────

/** What is sent of a change (`mkt_sold_save`'s patch). `last`: null, until it is stopped — a one-time line, all of its months. `first`, with `over`: the
 * month it begins in from then on. */
export interface LinePatch { note?: string; kind?: BillKind; over?: number; first?: string; last?: string | null; price?: Pick<BookPrice, 'month' | 'amount'> }

/** The last month submitted of it; none. */
export const lastSent = (l: BookLine) => l.months.filter(c => c.bill).at(-1)?.month ?? null
/** The step its price in a month comes from: a one-time line has one, for the whole of it. */
const stepAt = <P extends { month: string }>(l: { kind: BillKind; prices: readonly P[] }, month: string): P | undefined => (l.kind === 'one' ? undefined : l.prices.filter(p => p.month <= month).at(-1)) ?? l.prices[0]
/** Its price as it is typed: a month's, or a one-time line's whole. None there: none, whatever it was before. */
export const priceAt = (l: Rule, month: string) => stepAt(l, month)?.amount ?? null
/** Whether a line may be changed on a month's page: this month's, and those to come; one gone by until it, or one after it, is submitted — not once
 * Finance has closed it. */
export const openOn = (l: BookLine, month: string, span: Span) => !l.project && (month >= span.now || ((lastSent(l) ?? '') < month && !span.closed.includes(month)))
/** Whether its price may be typed on a month that is not submitted. Before one that is, a price stays: another there would be another for the months after
 * that one too, unseen. Where the line has none it is given one, and that one put right that day — as long as those months have one of their own.
 * A one-time line's, until part of it is submitted. */
export function priceOpen(l: BookLine, month: string, span: Span): boolean {
  const sent = lastSent(l)
  if (l.project || (l.kind === 'one' && sent)) return false
  if (openOn(l, month, span)) return true
  if (!sent || span.closed.includes(month)) return false
  const step = stepAt(l, month)
  return !step || step.amount === null || (step.month === month && step.given === span.today && l.prices.some(p => p.month > month && p.month <= sent))
}

type Ruled = Pick<BookLine, 'note' | 'kind' | 'first' | 'last' | 'over' | 'prices'>
/** A change on what a line is: its months follow. */
function changed<T extends Ruled>(l: T, p: LinePatch, today: string): T {
  let next = { ...l }
  if (p.note !== undefined) next.note = p.note
  if (p.kind && p.kind !== l.kind) next = { ...next, kind: p.kind, over: 1, last: null, prices: l.prices.slice(0, 1) }
  // All of its months: one that was stopped is not any more. Its price goes with the month it begins in.
  if (p.over) next = { ...next, over: p.over, last: null, ...(p.first ? { first: p.first, prices: next.prices.map((x, i) => (i ? x : { ...x, month: p.first as string })) } : {}) }
  if (p.last !== undefined) next.last = p.last && next.kind === 'one' && p.last >= endOf(next) ? null : p.last
  if (p.price) {
    const month = next.kind === 'one' || p.price.month < next.first ? next.first : p.price.month
    const rest = next.prices.filter(x => x.month !== month)
    const before = rest.filter(x => x.month < month).at(-1)
    next.prices = before && before.amount === p.price.amount ? rest : [...rest, { month, amount: p.price.amount, given: today }].sort((a, b) => (a.month < b.month ? -1 : 1))
  }
  return next
}
/** The line with a change on it, as the database will answer. */
export function patched(l: BookLine, p: LinePatch, span: Span): BookLine {
  const next = changed(l, p, span.today)
  return { ...next, months: monthsOf(next, span) }
}
/** Of what somebody changed on it meanwhile, `p` would change something again. What stands there as `p` has it already is no such thing: it may
 * have been this very change, whose answer was lost. */
export function clashes(was: BookLine, now: BookLine, p: LinePatch): boolean {
  const next = changed(now, p, '')
  const tidy = (v: string | number | null) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : v)
  if (was.kind !== now.kind && p.kind !== now.kind) return true
  if ((['note', 'kind', 'over', 'first', 'last'] as const).some(k => was[k] !== now[k] && tidy(next[k]) !== now[k])) return true
  if (p.price) return priceAt(was, p.price.month) !== priceAt(now, p.price.month) && priceAt(now, p.price.month) !== p.price.amount
  const steps = (l: Ruled) => JSON.stringify(l.prices.map(x => [x.month, x.amount]))
  return steps(was) !== steps(now) && steps(next) !== steps(now)
}

/** A product just put on a company's bill. */
export function lineFrom(good: BookGood, co: string, month: string, id: string, span: Span): BookLine {
  const line: BookLine = {
    id, project: null, co, product: good.id, name: good.name, note: '', kind: good.kind, first: month, last: null, over: 1, rev: 1, instead: [], items: good.items,
    prices: [{ month, amount: good.price, given: span.today }], tasks: [], months: [],
  }
  return { ...line, months: monthsOf(line, span) }
}
/** Off the bill from a month on: null, it goes; else what is left of it. */
export function cutFrom(l: BookLine, month: string, span: Span): BookLine | null {
  if (!lastSent(l) && month <= l.first) return null
  const to = plus(month, -1)
  const last = l.last && l.last < to ? l.last : to
  return { ...l, last, months: monthsOf({ ...l, last }, span) }
}
/** The last month it is billed in; null: until somebody stops it. */
const lastOf = (l: BookLine) => l.last ?? (l.kind === 'one' ? endOf(l) : null)

/** Stopped on a month: that one is its last — where a later one is submitted, that one: nothing submitted changes. null: it ends by then anyway, or
 * is a product project's, stopped on its own page. */
export function stopOn(l: BookLine, month: string): string | null {
  const sent = lastSent(l)
  const to = sent && sent > month ? sent : month
  const end = lastOf(l)
  return l.project || (end && end <= to) ? null : to
}
/** `gone`: nothing of it is left. `back`: the months taken back with it, submitted and on no invoice yet. `stays`: the last one before it goes that is
 * Finance's — on an invoice, or closed. */
export interface Cancel { from: string; gone: boolean; back: BookCell[]; stays: BookCell | null }
/** Cancelled on a month: it goes from that one on, or from the one after the last bill of it that is Finance's: one an invoice has, or of a month they
 * closed — taken back, that one could never be submitted again. In a month gone by that they closed nothing is changed. null: nothing is left to go. */
export function cancelOn(l: BookLine, month: string, span: Pick<Span, 'now' | 'closed'>): Cancel | null {
  const theirs = l.months.filter(c => c.month >= month && c.bill && (c.bill.no || span.closed.includes(c.month))).at(-1)
  let from = theirs ? plus(theirs.month, 1) : month
  while (from < span.now && span.closed.includes(from)) from = plus(from, 1)
  const end = lastOf(l)
  if (l.project || (end && end < from)) return null
  return { from, gone: from <= l.first, back: l.months.filter(c => c.month >= from && c.bill), stays: l.months.filter(c => c.month >= month && c.month < from).at(-1) ?? null }
}

/** One thing sold, to whom and for what, every month or once: where all of it is the same, it is there once more. */
const sameOf = (l: BookLine) => [l.co, l.product, l.note.trim().toLowerCase(), l.kind].join('|')
/** The one it was sold again as (mkt_sold_again): the same, begun after this one's last month — where this one was stopped, put on the bill in its place: not what stood beside it by then. */
export function soldSince(l: BookLine, lines: readonly BookLine[]): BookLine | undefined {
  const end = lastOf(l)
  return end ? lines.filter(x => x.id !== l.id && x.first > end && (!l.last || x.instead.includes(l.id)) && sameOf(x) === sameOf(l)).sort((a, b) => a.first.localeCompare(b.first))[0] : undefined
}
/** Sold once more (mkt_sold_again): from the month after its last, this one at the earliest — never twice in one. null: it goes on by itself, or was sold
 * again already (`lines`: all there is). */
export function againOn(l: BookLine, span: Pick<Span, 'now' | 'to'>, lines: readonly BookLine[]): string | null {
  const end = lastOf(l)
  if (l.project || !end || soldSince(l, lines)) return null
  const next = plus(end, 1)
  const from = next > span.now ? next : span.now
  return from > span.to ? null : from
}
/** What it is sold for then: what it was last. */
export const againFor = (l: BookLine) => priceAt(l, lastOf(l) ?? l.first)
/** All that is sold again of it, to tell whether somebody changed it meanwhile. */
export const againAs = (l: BookLine) => JSON.stringify([sameOf(l), l.over, l.first, l.last, againFor(l)])
/** The line it makes: the product of today, sold as this one was — its words, how often, over how many months, the price it had last. */
export const againFrom = (l: BookLine, good: BookGood, month: string, id: string, span: Span) =>
  patched({ ...lineFrom(good, l.co, month, id, span), instead: [l.id] }, { note: l.note, kind: l.kind, ...(l.kind === 'one' ? { over: l.over } : {}), price: { month, amount: againFor(l) } }, span)

const over = (l: BookLine, month: string, cell: (c: BookCell) => BookCell) => ({ ...l, months: l.months.map(c => (c.month === month ? cell(c) : c)) })
export const submittedOn = (l: BookLine, month: string, today: string) => over(l, month, c => (c.bill ? c : { ...c, is: 'sub', bill: { id: '', on: today, by: '', no: null, billed: null, paid: null } }))
/** Handed in, and nobody has said yet that it is: what may be changed of it is as if it were. */
export const sending = (l: BookLine, month: string, today: string) => over(submittedOn(l, month, today), month, c => (c.bill?.id === '' ? { ...c, is: 'going' } : c))
/** To submit again, at the price that counts in it by now; a product project's line keeps its amount: its own page has its price. */
export function takenBack(l: BookLine, month: string, span: Span): BookLine {
  if (l.project) return over(l, month, c => ({ ...c, is: month > span.now ? 'soon' : 'open', bill: null }))
  const rest = { ...l, months: l.months.filter(c => c.month !== month) }
  return { ...rest, months: monthsOf(rest, span) }
}

// ── What a line says ────────────────────────────────────────────────────────────────────────────────────────────────

/** Reels video ×2, Social media poster ×4 */
export const inside = (items: readonly { name: string; n: number }[]) => items.map(i => i.name + (i.n > 1 ? ` ×${i.n}` : '')).join(', ')
/** Under its name: what for, which part of how many, until when. */
export const subOf = (l: BookLine, c: BookCell, open = false) => [
  open ? '' : l.note, l.over > 1 && c.part ? `${c.part} of ${l.over}` : '', !open && l.last ? `until ${monthName(l.last)}` : '',
].filter(Boolean).join(' · ')
/** How many of its workflows no task of it covers yet: what New Task then offers (mkt_task_pack). One nobody saved is offered nowhere. */
export function leftOf(l: BookLine): number {
  const has = new Map<string, number>()
  for (const t of l.tasks) if (t.covers && t.flow) has.set(t.flow, (has.get(t.flow) ?? 0) + 1)
  return l.items.reduce((n, i) => {
    if (!i.flow || !i.saved) return n
    const done = Math.min(has.get(i.flow) ?? 0, i.n)
    has.set(i.flow, (has.get(i.flow) ?? 0) - done)
    return n + i.n - done
  }, 0)
}
export const saysOf = (c: BookCell) => {
  const no = c.bill?.no ? ` · ${c.bill.no}` : ''
  if (c.is === 'open') return 'To submit'
  if (c.is === 'going') return 'Submitting'
  if (c.is === 'soon') return `From 1 ${monthName(c.month)}`
  const b = c.bill
  if (!b) return ''
  return (c.is === 'sub' ? `Submitted ${dayName(b.on)}` : c.is === 'sent' ? `Billed ${dayName(b.billed ?? b.on)}` : `Paid ${dayName(b.paid ?? b.billed ?? b.on)}`) + no
}
/** Its invoice, and the days: Billed 1 Dec · Paid 10 Dec. */
export const invoiceOf = (b: CellBill) => ({
  no: b.no ?? 'With Finance',
  says: b.billed ? `Billed ${dayName(b.billed)}${b.paid ? ` · Paid ${dayName(b.paid)}` : ''}` : `Submitted ${dayName(b.on)}`,
})
export interface TermPick { v: string; name: string; patch: LinePatch }
/** Until when, or over how many months: what may still be picked of a line, on a month — null, nothing. A one-time line that was stopped says until when,
 * and goes on whole: over as many months as are picked — once part of it is submitted, over those it had. Months that would end before the one it
 * is picked on begin there: what is picked on a page stays on it. */
export function termOf(l: BookLine, month: string): { says: string; what: string; now: string; items: TermPick[] } | null {
  if (l.project) return null
  const until = (v: string): TermPick => ({ v, name: `Until ${monthName(v)}`, patch: { last: v } })
  const sent = lastSent(l)
  if (l.kind === 'recurring') {
    const least = sent && sent > month ? sent : month
    return {
      says: l.last ? until(l.last).name : 'Until stopped', what: 'Until when', now: l.last ?? '',
      items: [{ v: '', name: 'Until stopped', patch: { last: null } }, ...Array.from({ length: 12 }, (_, i) => until(plus(least, i)))],
    }
  }
  const over = (n: number): TermPick => ({ v: String(n), name: n > 1 ? `Over ${n} months` : 'All at once', patch: { over: n, ...(plus(l.first, n - 1) < month ? { first: month } : {}) } })
  if (sent) return l.last ? { says: until(l.last).name, what: 'Until when', now: l.last, items: [{ v: '', name: `All ${l.over} months`, patch: { last: null } }, until(l.last)] } : null
  const items = [1, 2, 3, 4, 6, 12].map(over)
  return l.last ? { says: until(l.last).name, what: 'Until when', now: l.last, items: [until(l.last), ...items] } : { says: over(l.over).name, what: 'In how many months', now: String(l.over), items }
}

// ── The month in figures, the months around it ──────────────────────────────────────────────────────────────────────

export interface MonthBar { month: string; rec: number; one: number; soon: boolean; open: boolean }
export interface MonthSum {
  total: number
  rec: number
  one: number
  /** Against the month before: more or less; null where there is none to hold it to. */
  more: number | null
  before: number | null
  soon: boolean
  bars: MonthBar[]
}
/** Something of a month is still to submit: not in one Finance has closed. */
export const stillOpen = (list: readonly OnMonth[], span: Pick<Span, 'closed'>) => list.some(x => x.cell.is === 'open' && !span.closed.includes(x.cell.month))
const split = (list: readonly OnMonth[]) => ({ rec: totalOf(list.filter(x => x.line.kind === 'recurring')), one: totalOf(list.filter(x => x.line.kind === 'one')) })
export function monthSum(lines: readonly BookLine[], span: Span, month: string, co = ''): MonthSum {
  const of = (m: string) => onMonth(lines, m, co)
  const total = totalOf(of(month))
  const before = month > span.from ? totalOf(of(plus(month, -1))) : null
  const from = month > plus(span.now, 1) ? plus(month, -6) : month < plus(span.now, -5) ? month : plus(span.now, -5)
  return {
    total, ...split(of(month)), before, more: before === null ? null : (sen(total) - sen(before)) / 100, soon: month > span.now,
    bars: Array.from({ length: 7 }, (_, i) => plus(from, i)).map(m => { const l = of(m); return { month: m, ...split(l), soon: m > span.now, open: stillOpen(l, span) } }),
  }
}
/** The months before this one with something still to submit — the latest first. */
export function openBefore(lines: readonly BookLine[], span: Pick<Span, 'closed'>, month: string, co = ''): string[] {
  const all = lines.flatMap(l => (co && l.co !== co ? [] : l.months.filter(c => c.is === 'open' && c.month < month && !span.closed.includes(c.month)).map(c => c.month)))
  return [...new Set(all)].sort().reverse()
}

// ── Every company, by how its money stands ──────────────────────────────────────────────────────────────────────────

export interface CoSum { co: BookCo; list: OnMonth[]; total: number; what: string }
export interface StandGroup { is: BillStand; total: number; cos: CoSum[] }
const ORDER: readonly BillStand[] = ['open', 'soon', 'going', 'sub', 'sent', 'paid']
const names = (list: readonly OnMonth[]) => {
  const by = new Map<string, number>()
  for (const x of list) by.set(x.line.name, (by.get(x.line.name) ?? 0) + 1)
  return [...by].map(([name, n]) => name + (n > 1 ? ` ×${n}` : '')).join(', ')
}
export function standGroups(lines: readonly BookLine[], cos: readonly BookCo[], month: string): StandGroup[] {
  const all = onMonth(lines, month)
  return ORDER.map((is): StandGroup => {
    const mine = all.filter(x => x.cell.is === is)
    const by = cos.map(co => ({ co, list: mine.filter(x => x.line.co === co.id) })).filter(c => c.list.length)
      .map((c): CoSum => ({ ...c, total: totalOf(c.list), what: names(c.list) })).sort((a, b) => b.total - a.total)
    return { is, total: totalOf(mine), cos: by }
  }).filter(g => g.cos.length)
}
/** What may be submitted of these: its month has come, it has a price. */
export const ready = (list: readonly OnMonth[]) => list.filter(x => x.cell.is === 'open' && x.cell.amount !== null)

/** One company's month at its foot: what is submitted with a press, and why it cannot be; else how it stands. */
export function footOf(list: readonly OnMonth[], month: string, span: Pick<Span, 'closed'>): { total: number; open: boolean; wait: string | null; says: string; is: BillStand } {
  const open = list.filter(x => x.cell.is === 'open')
  const soon = list.some(x => x.cell.is === 'soon')
  const priceless = open.some(x => x.cell.amount === null)
  const shut = span.closed.includes(month)
  const has = (is: BillStand) => list.some(x => x.cell.is === is)
  return {
    total: totalOf(list), open: !!open.length || soon,
    wait: shut ? `Finance has closed ${monthName(month)}` : priceless ? 'A price is missing' : open.length ? null : 'Its month has not started',
    says: open.length ? 'Submit bill' : `Submit from 1 ${monthShort(month)}`, is: (['going', 'sub', 'sent'] as const).find(has) ?? 'paid',
  }
}

// ── Sold: what Marketing sold, over every company (Builder › Product › Sold) ─────────────────────────────────────────

export interface Sold {
  /** Every month, in the month asked: what runs, where it is this one. */
  every: OnMonth[]
  /** Once, or a part of it. */
  once: OnMonth[]
  /** Beside this month: what came every month, and does no more. */
  ended: BookLine[]
}
/** What was sold in a month, a product after another, its companies as Venture lists them. What ended in the last twelve months stands beside this one,
 * the latest first — until the same is sold again. */
export function soldOn(lines: readonly BookLine[], cos: readonly BookCo[], month: string, span: Pick<Span, 'now'>): Sold {
  const place = new Map(cos.map((c, i) => [c.id, i]))
  const byGood = (a: BookLine, b: BookLine) => a.name.localeCompare(b.name, 'en') || (place.get(a.co) ?? 99) - (place.get(b.co) ?? 99) || a.first.localeCompare(b.first)
  const all = onMonth(lines, month).sort((a, b) => byGood(a.line, b.line))
  const old = month === span.now ? lines.filter(l => l.kind === 'recurring' && !l.project && l.last && l.last < span.now && l.last >= plus(span.now, -12) && !soldSince(l, lines)) : []
  const ended = [...old].sort((a, b) => (b.last ?? '').localeCompare(a.last ?? '') || byGood(a, b))
  return { every: all.filter(x => x.line.kind === 'recurring'), once: all.filter(x => x.line.kind === 'one'), ended }
}
/** How many of each product run this month. */
export function runsOf(lines: readonly BookLine[], now: string): Map<string, number> {
  const out = new Map<string, number>()
  for (const { line } of onMonth(lines, now)) if (line.kind === 'recurring') out.set(line.product, (out.get(line.product) ?? 0) + 1)
  return out
}
/** Under its name there, beside what for: since when, or which part of how many; until when. */
export const sinceOf = (l: BookLine, c: BookCell) => [
  l.kind === 'recurring' ? (l.first === c.month ? `new in ${monthShort(c.month)}` : `since ${monthName(l.first)}`) : l.over > 1 && c.part ? `${c.part} of ${l.over}` : '',
  l.last ? `until ${monthName(l.last)}` : '',
].filter(Boolean).join(' · ')
/** What a cancel did, in one line: from when, what was taken back with it, what stays with Finance. */
export const cancelSays = ({ from, gone, back, stays }: Cancel, now: string, word = 'cancelled') =>
  (gone ? word : `cancelled from ${monthNear(from, now)}`)
  + (back.length ? `, its ${back.length > 1 ? `${back.length} bills` : 'bill'} taken back` : '')
  + (stays ? `. ${monthNear(stays.month, now)} stays, ${stays.bill?.no ? `on ${stays.bill.no}` : 'closed by Finance'}` : '')

/** A price as it is typed: ringgit and sen, seven figures at most. */
export function typedPrice(v: string): { text: string; amount: number | null } {
  const text = v.replace(/[^\d.]/g, '').replace(/^(\d*\.?\d{0,2}).*$/, '$1').replace(/^(\d{7})\d+/, '$1')
  const n = Number(text)
  return { text, amount: text && text !== '.' && n > 0 ? n : null }
}
