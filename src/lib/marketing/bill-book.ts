// Billing as its page has it (Marketing View v2, 2026-12-27 — note 17, mig 20261227100000): what each company buys of Marketing's
// products, a line each, with its months — how much falls in each and how it stands. Read whole from mkt_bill_book(); the
// figures are the database's. What is changed here and not kept yet is worked out by the same rule until the database has
// answered (bill-book.test.ts holds the two to the same numbers). Months are 'YYYY-MM'; money is added in sen. Pure.

export type BillKind = 'one' | 'recurring'
/** To submit · its month has not begun · with Finance · billed · paid. The invoice says it, never a word typed here. */
export type BillStand = 'open' | 'soon' | 'sub' | 'sent' | 'paid'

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
export interface BookTask { id: string; code: string; name: string; done: boolean }
export interface BookPrice { month: string; amount: number | null }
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
  items: BookItem[]
  prices: BookPrice[]
  tasks: BookTask[]
  months: BookCell[]
}
export interface BookGood { id: string; name: string; kind: BillKind; price: number | null; items: BookItem[] }
export interface BookCo { id: string; code: string; name: string; group: boolean }
export interface Book {
  /** The moment it was read, in milliseconds of the database's clock. */
  read: number
  today: string
  now: string
  from: string
  to: string
  cos: BookCo[]
  goods: BookGood[]
  lines: BookLine[]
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
    bill: b && { id: str(b.id), on: str(b.on), by: str(b.by), no: orNull(b.no), billed: orNull(b.billed), paid: orNull(b.paid) },
  }]
}
const lineOf = (l: Record<string, unknown>): BookLine => ({
  id: str(l.id), project: orNull(l.project), co: str(l.co), product: str(l.product), name: str(l.name), note: str(l.note), kind: kindOf(l.kind),
  first: mon(l.first) ?? '', last: mon(l.last), over: Math.max(1, num(l.over) ?? 1), rev: num(l.rev) ?? 0, items: rows(l.items).map(itemOf),
  prices: rows(l.prices).flatMap(p => { const month = mon(p.month); return month ? [{ month, amount: num(p.amount) }] : [] }),
  tasks: rows(l.tasks).map(t => ({ id: str(t.id), code: str(t.code), name: str(t.name), done: t.done === true })),
  months: rows(l.months).flatMap(cellOf),
})

/** mkt_bill_book()'s answer; null for anything else. */
export function bookFromRow(raw: unknown): Book | null {
  if (!isObj(raw)) return null
  const now = mon(raw.now)
  if (!now) return null
  return {
    read: num(raw.read) ?? 0, today: str(raw.today), now, from: mon(raw.from) ?? now, to: mon(raw.to) ?? now,
    cos: rows(raw.cos).map(c => ({ id: str(c.id), code: str(c.code), name: str(c.name) || str(c.code), group: c.group === true })),
    goods: rows(raw.goods).map(g => ({ id: str(g.id), name: str(g.name), kind: kindOf(g.kind), price: num(g.price), items: rows(g.items).map(itemOf) })),
    lines: rows(raw.lines).map(lineOf),
  }
}

// ── Months and money ────────────────────────────────────────────────────────────────────────────────────────────────

const LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const at = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1
export const plus = (m: string, n: number) => { const i = at(m) + n; return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}` }
/** 'December' · 'Dec' · 'Dec 2026' · '24 Dec'. */
export const monthLong = (m: string) => LONG[Number(m.slice(5, 7)) - 1] ?? ''
export const monthShort = (m: string) => monthLong(m).slice(0, 3)
export const monthName = (m: string) => `${monthShort(m)} ${m.slice(0, 4)}`
export const dayName = (d: string) => `${Number(d.slice(8, 10))} ${monthShort(d)}`

const sen = (n: number | null) => Math.round((n ?? 0) * 100)
/** 1,900 · 1,933.33 */
export const fig = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })
export const rm = (n: number) => `RM ${fig(n)}`

export interface OnMonth { line: BookLine; cell: BookCell }
export const totalOf = (list: readonly OnMonth[]) => list.reduce((a, x) => a + sen(x.cell.amount), 0) / 100

/** What falls in a month: every company's, or one's. */
export const onMonth = (lines: readonly BookLine[], month: string, co = ''): OnMonth[] =>
  lines.flatMap(line => { const cell = (!co || line.co === co) && line.months.find(c => c.month === month); return cell ? [{ line, cell }] : [] })

// ── The rule of a month, as mkt_sold_due has it ─────────────────────────────────────────────────────────────────────

type Rule = Pick<BookLine, 'kind' | 'first' | 'last' | 'over' | 'prices'>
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

type Span = Pick<Book, 'now' | 'from' | 'to'>
/** Its months: what is submitted as it was submitted, the rest by the rule. */
function monthsOf(l: BookLine, span: Span): BookCell[] {
  const billed = l.months.filter(c => c.bill)
  const due = duesOf(l, span.from, span.to).map((d): BookCell => billed.find(c => c.month === d.month) ?? { ...d, is: d.month > span.now ? 'soon' : 'open', bill: null })
  return [...due, ...billed.filter(c => !due.includes(c))].sort((a, b) => (a.month < b.month ? -1 : 1))
}

// ── A line changed here ─────────────────────────────────────────────────────────────────────────────────────────────

/** What is sent of a change (`mkt_sold_save`'s patch). `last`: null, until it is stopped. */
export interface LinePatch { note?: string; kind?: BillKind; over?: number; last?: string | null; price?: BookPrice }

/** The last month submitted of it; none. */
export const lastSent = (l: BookLine) => l.months.filter(c => c.bill).at(-1)?.month ?? null
/** Its price as it is typed: a month's, or a one-time line's whole. */
export const priceAt = (l: BookLine, month: string) => (l.kind === 'one' ? l.prices[0]?.amount ?? null : l.prices.filter(p => p.month <= month).at(-1)?.amount ?? l.prices[0]?.amount ?? null)

/** The line with a change on it, as the database will answer. */
export function patched(l: BookLine, p: LinePatch, span: Span): BookLine {
  let next = { ...l }
  if (p.note !== undefined) next.note = p.note
  if (p.kind && p.kind !== l.kind) next = { ...next, kind: p.kind, over: 1, last: null, prices: l.prices.slice(0, 1) }
  if (p.over) next.over = p.over
  if (p.last !== undefined) next.last = p.last
  if (p.price) {
    const month = next.kind === 'one' || p.price.month < next.first ? next.first : p.price.month
    const rest = next.prices.filter(x => x.month !== month)
    const before = rest.filter(x => x.month < month).at(-1)
    next.prices = before && before.amount === p.price.amount ? rest : [...rest, { month, amount: p.price.amount }].sort((a, b) => (a.month < b.month ? -1 : 1))
  }
  return { ...next, months: monthsOf(next, span) }
}
/** What somebody else changed on it meanwhile is what `p` changes too. */
export function clashes(was: BookLine, now: BookLine, p: LinePatch): boolean {
  return (p.note !== undefined && was.note !== now.note) || (p.kind !== undefined && was.kind !== now.kind) || (p.over !== undefined && was.over !== now.over)
    || (p.last !== undefined && was.last !== now.last) || (!!p.price && priceAt(was, p.price.month) !== priceAt(now, p.price.month)) || was.kind !== now.kind
}

/** A product just put on a company's bill. */
export function lineFrom(good: BookGood, co: string, month: string, id: string, span: Span): BookLine {
  const line: BookLine = {
    id, project: null, co, product: good.id, name: good.name, note: '', kind: good.kind, first: month, last: null, over: 1, rev: 1, items: good.items,
    prices: [{ month, amount: good.price }], tasks: [], months: [],
  }
  return { ...line, months: monthsOf(line, span) }
}
/** Off the bill from a month on: null, it goes; else what is left of it. */
export function cutFrom(l: BookLine, month: string, span: Span): BookLine | null {
  const sent = lastSent(l)
  if (!sent && month <= l.first) return null
  const to = sent && sent >= month ? sent : plus(month, -1)
  const last = l.last && l.last < to ? l.last : to
  return { ...l, last, months: monthsOf({ ...l, last }, span) }
}
const over = (l: BookLine, month: string, cell: (c: BookCell) => BookCell) => ({ ...l, months: l.months.map(c => (c.month === month ? cell(c) : c)) })
export const submittedOn = (l: BookLine, month: string, today: string) => over(l, month, c => (c.bill ? c : { ...c, is: 'sub', bill: { id: '', on: today, by: '', no: null, billed: null, paid: null } }))
export const takenBack = (l: BookLine, month: string, span: Span) => over(l, month, c => ({ ...c, is: month > span.now ? 'soon' : 'open', bill: null }))

// ── What a line says ────────────────────────────────────────────────────────────────────────────────────────────────

/** Reels video ×2, Social media poster ×4 */
export const inside = (items: readonly { name: string; n: number }[]) => items.map(i => i.name + (i.n > 1 ? ` ×${i.n}` : '')).join(', ')
/** Under its name: what for, which part of how many, until when. */
export const subOf = (l: BookLine, c: BookCell, open = false) => [
  open ? '' : l.note, l.over > 1 && c.part ? `${c.part} of ${l.over}` : '', !open && l.kind === 'recurring' && l.last ? `until ${monthName(l.last)}` : '',
].filter(Boolean).join(' · ')
export const saysOf = (c: BookCell) => {
  const no = c.bill?.no ? ` · ${c.bill.no}` : ''
  if (c.is === 'open') return 'To submit'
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
/** Until when, or over how many months: what may still be picked of a line, on a month — null, nothing. */
export function termOf(l: BookLine, month: string): { says: string; what: string; now: string; items: { v: string; name: string }[] } | null {
  if (l.project) return null
  if (l.kind === 'recurring') {
    const sent = lastSent(l)
    const least = sent && sent > month ? sent : month
    return {
      says: l.last ? `Until ${monthName(l.last)}` : 'Until stopped', what: 'Until when', now: l.last ?? '',
      items: [{ v: '', name: 'Until stopped' }, ...Array.from({ length: 12 }, (_, i) => plus(least, i)).map(v => ({ v, name: `Until ${monthName(v)}` }))],
    }
  }
  if (lastSent(l)) return null
  const name = (n: number) => (n > 1 ? `Over ${n} months` : 'All at once')
  return { says: name(l.over), what: 'In how many months', now: String(l.over), items: [1, 2, 3, 4, 6, 12].map(n => ({ v: String(n), name: name(n) })) }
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
const split = (list: readonly OnMonth[]) => ({ rec: totalOf(list.filter(x => x.line.kind === 'recurring')), one: totalOf(list.filter(x => x.line.kind === 'one')) })
export function monthSum(lines: readonly BookLine[], span: Span, month: string, co = ''): MonthSum {
  const of = (m: string) => onMonth(lines, m, co)
  const total = totalOf(of(month))
  const before = month > span.from ? totalOf(of(plus(month, -1))) : null
  const from = month > plus(span.now, 1) ? plus(month, -6) : month < plus(span.now, -5) ? month : plus(span.now, -5)
  return {
    total, ...split(of(month)), before, more: before === null ? null : (sen(total) - sen(before)) / 100, soon: month > span.now,
    bars: Array.from({ length: 7 }, (_, i) => plus(from, i)).map(m => { const l = of(m); return { month: m, ...split(l), soon: m > span.now, open: l.some(x => x.cell.is === 'open') } }),
  }
}
/** The months before this one with something still to submit — the latest first. */
export function openBefore(lines: readonly BookLine[], month: string, co = ''): string[] {
  const all = lines.flatMap(l => (co && l.co !== co ? [] : l.months.filter(c => c.is === 'open' && c.month < month).map(c => c.month)))
  return [...new Set(all)].sort().reverse()
}

// ── Every company, by how its money stands ──────────────────────────────────────────────────────────────────────────

export interface CoSum { co: BookCo; list: OnMonth[]; total: number; what: string }
export interface StandGroup { is: BillStand; total: number; cos: CoSum[] }
const ORDER: readonly BillStand[] = ['open', 'soon', 'sub', 'sent', 'paid']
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

/** One company's month at its foot: what is submitted with a press, and why it cannot be yet; else how it stands. */
export function footOf(list: readonly OnMonth[], month: string): { total: number; open: boolean; wait: string | null; says: string; is: BillStand } {
  const open = list.filter(x => x.cell.is === 'open')
  const soon = list.some(x => x.cell.is === 'soon')
  const priceless = open.some(x => x.cell.amount === null)
  return {
    total: totalOf(list), open: !!open.length || soon, wait: priceless ? 'A price is missing' : open.length ? null : 'Its month has not started',
    says: open.length ? 'Submit bill' : `Submit from 1 ${monthShort(month)}`, is: list.some(x => x.cell.is === 'sub') ? 'sub' : list.some(x => x.cell.is === 'sent') ? 'sent' : 'paid',
  }
}

/** A price as it is typed: ringgit and sen, seven figures at most. */
export function typedPrice(v: string): { text: string; amount: number | null } {
  const text = v.replace(/[^\d.]/g, '').replace(/^(\d*\.?\d{0,2}).*$/, '$1').replace(/^(\d{7})\d+/, '$1')
  const n = Number(text)
  return { text, amount: text && text !== '.' && n > 0 ? n : null }
}
