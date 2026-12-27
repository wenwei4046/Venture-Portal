import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { bookFromRow, duesOf, type Book } from '@/lib/marketing/bill-book'
import { sampleFlowId } from './mkt-sample-newtask'

// Billing's own sample: the handoff's made-up bills (docs/design_handoff_marketing_view_v2/sample-data/billing.json, packages.json, workflows.json)
// as mkt_bill_book() answers them (mig 20261227100000) on Thursday 24 December 2026 — so a page drawn with it can be held against the
// handoff's pictures (17a, 17b, 17c, 18n) — and its six products as mkt_products() does, for Builder › Product (17d, 17e).

const read = (name: string) => JSON.parse(readFileSync(join(process.cwd(), `docs/design_handoff_marketing_view_v2/sample-data/${name}.json`), 'utf8'))
type Sold = { id: string; co: string; p: string; name: string; note: string; every: boolean; from: string; to: string; over: number; price: [string, number | null][]; done: Record<string, [string, string, string]> }
type Pack = { id: string; name: string; lines: [string, number][]; price: number; per: string }
const SOLD = read('billing') as { first: Sold[]; companies: [string, string, string][] }
const PACKS = (read('packages') as { rows: Pack[] }).rows
const FLOWS = (read('workflows') as { rows: { id: string; name: string; icon: string }[] }).rows

const uuid = (kind: number, n: number) => `00000000-0000-4000-8${String(kind).padStart(3, '0')}-${String(n).padStart(12, '0')}`
export const sampleCo = (code: string) => uuid(1, SOLD.companies.findIndex(c => c[0] === code) + 1)
export const sampleGood = (name: string) => uuid(2, PACKS.findIndex(p => p.name === name) + 1)
export const sampleLine = (n: number) => uuid(3, n)
export const SAMPLE_BILL_DAY = '2026-12-24'
const NOW = '2026-12', FROM = '2026-07', TO = '2027-12'
const first = (m: string) => `${m}-01`

const itemsOf = (p: Pack) => p.lines.map(([id, n]) => { const i = FLOWS.findIndex(f => f.id === id); return { name: FLOWS[i].name, icon: FLOWS[i].icon, n, flow: uuid(4, i + 1), saved: true } })
export interface BookRow { read: number; today: string; now: string; from: string; to: string; closed: string[]; cos: Record<string, unknown>[]; goods: Record<string, unknown>[]; lines: (Record<string, unknown> & { months: Record<string, unknown>[] })[]; own?: Record<string, unknown>[] }

/** As the database answers it, to change something of. */
export function sampleBookRow(): BookRow {
  return {
    read: 1, today: SAMPLE_BILL_DAY, now: first(NOW), from: first(FROM), to: first(TO), closed: [],
    cos: SOLD.companies.map(([code, name]) => ({ id: sampleCo(code), code, name, group: true })),
    goods: PACKS.map(p => ({ id: sampleGood(p.name), name: p.name, kind: p.per ? 'recurring' : 'one', price: p.price, items: itemsOf(p) })),
    lines: SOLD.first.map((l, i) => {
      const pack = PACKS.find(p => p.id === l.p) as Pack
      const rule = { kind: l.every ? 'recurring' as const : 'one' as const, first: l.from, last: l.to || null, over: l.over, prices: l.price.map(([month, amount]) => ({ month, amount })) }
      return {
        id: sampleLine(i + 1), project: null, co: sampleCo(l.co), product: sampleGood(pack.name), name: l.name, note: l.note, kind: rule.kind, first: first(l.from), last: rule.last && first(rule.last),
        over: l.over, rev: 1, items: itemsOf(pack), prices: rule.prices.map(p => ({ month: first(p.month), amount: p.amount, given: first(p.month) })), tasks: [],
        months: duesOf(rule, FROM, TO).map(d => {
          const done = l.done[d.month]
          return {
            month: first(d.month), part: d.part, amount: d.amount, is: done ? (done[2] ? 'paid' : done[0] ? 'sent' : 'sub') : d.month > NOW ? 'soon' : 'open',
            bill: done ? { id: uuid(5, (i + 1) * 100 + Number(d.month.slice(5))), on: done[1], by: 'Rachel', no: done[0] || null, billed: done[0] ? done[1] : null, paid: done[2] || null } : null,
          }
        }),
      }
    }),
  }
}
/** mkt_products(): saved, each with its price. */
export const samplePackRow = (): { products: Record<string, unknown>[] } => ({
  products: PACKS.map((p, i) => ({
    id: sampleGood(p.name), code: `PRD-26${String(i + 1).padStart(3, '0')}`, name: p.name, kind: p.per ? 'recurring' : 'one', price: p.price, cost: null, status: 'active', rev: 1, version: 1, changed: false, account: null,
    groups: [{ name: '', items: p.lines.map(([id, n]) => ({ name: '', qty: n, workflow: sampleFlowId((FLOWS.find(f => f.id === id) as { name: string }).name) })) }],
  })),
})
export const sampleBook = (change: (row: BookRow) => BookRow = row => row): Book => bookFromRow(change(sampleBookRow())) as Book
