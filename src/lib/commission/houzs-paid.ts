import { addMonths, countsInTally, monthOf, tallyMonthShort, type OurState, type TallyBill, type TallyChipTone, type TallyOrder } from './tally'

/**
 * COMM CAL › TALLY › BY SALES ORDER (2026-12-24, the user: "我不知道哪一张 sales order 是已经给了，哪一张 sales order
 * 是没有给的 … this is for venture make sure got collect right").
 *
 * Every bill of the Tally beside what Houzs Century REALLY paid on it — its closed Event Commission months, pushed by
 * the ERP (`revenue_houzs_commission`), never the date rule the month view estimates with. One order can be paid in
 * several months, plus and minus, so its months are added up; an order nothing was paid on says why, and only one with
 * no reason at all reads `unpaid` — the list to ask Houzs about.
 *
 * Pure: `revenue/_lib/tally.ts` reads, this decides.
 */

export type HouzsMarkKind = 'exclude' | 'defer' | 'exclude_change' | 'keep_paid'

/** `revenue_houzs_commission`'s answer; every month `YYYY-MM-01`. */
export interface HouzsCommission {
  snapshotAt: string | null
  /** The months Houzs has closed. */
  months: string[]
  orders: Array<{ orderNo: string; month: string; paidSen: number }>
  marks: Array<{ orderNo: string; kind: HouzsMarkKind; month: string | null; reason: string | null }>
  invoices: Array<{ invoiceNo: string; month: string; amountSen: number; status: string | null }>
}

/**
 * `paid` what we bill · `differs` paid another amount, or taken back · `unpaid` its month is closed and nothing says why
 * · `excluded` Houzs Finance marked it not to count · `waiting` its month is not closed yet · `below_deposit` ·
 * `no_fair` · `no_list` its month was paid before Houzs kept a list by order · `no_rate` its brand has no Bill to HC %
 * (2990s) · `nothing` RM 0 to bill · `extra` Houzs paid it and it is not one of our counted bills.
 */
export type HouzsPaidState =
  | 'unpaid' | 'differs' | 'excluded' | 'extra' | 'paid' | 'waiting' | 'below_deposit' | 'no_fair' | 'no_list' | 'no_rate' | 'nothing'

/**
 * The two calendars apart, order by order — Houzs pays by the SO date, we pay the team by the fair date: `we_first` we
 * have paid the team and Houzs has paid nothing yet · `houzs_first` Houzs has paid and we have not. Null = neither.
 */
export type HouzsCarry = 'we_first' | 'houzs_first'

export interface HouzsPaidRow {
  key: string
  orderNo: string
  refNo: string | null
  salesperson: string | null
  soDate: string | null
  brandName: string | null
  /** The bill's page; null for an order that is not one of our bills. */
  bill: { orderId: string; saleMonth: string } | null
  /** The month Houzs should pay it in, by its rule; null when it owes nothing yet. */
  dueMonth: string | null
  fairDate: string | null
  /** The month we pay the team in, and whether we have; null when it is not a bill we count. */
  ours: { state: OurState; month: string | null } | null
  carry: HouzsCarry | null
  /** Our Bill to HC; null when no % is set, or it is not our bill. */
  expected: number | null
  paid: number
  /** Each month that paid it (or took it back), oldest first. */
  payments: Array<{ month: string; amount: number }>
  state: HouzsPaidState
  /** Why, in a few words. */
  note: string | null
}

export interface HouzsInvoiceMonth {
  month: string
  invoices: Array<{ no: string; status: string | null }>
  invoiced: number
  /** What the month's close paid, order by order, added up; null when Houzs has no list for it. */
  listed: number | null
}

export interface HouzsPaidView {
  snapshotAt: string | null
  rows: HouzsPaidRow[]
  /** Newest first. */
  months: HouzsInvoiceMonth[]
}

/** A rounded share, not an answer: Houzs works an order out line by line. */
const SAME = 1

const key = (no: string) => no.trim().toUpperCase()
const at = (month: string) => month.slice(0, 10)
const sum = (ns: readonly number[]) => ns.reduce((a, b) => a + b, 0)

/** `billsOf` the Tally's facts, `orders` the same rows before the uncounted ones were left out, `from` its first month. */
export function houzsPaid(bills: readonly TallyBill[], orders: readonly TallyOrder[], houzs: HouzsCommission, from: string | null): HouzsPaidView {
  const closed = new Set(houzs.months.map(at))
  const firstListed = [...closed].sort()[0] ?? null

  const paidOf = new Map<string, Map<string, number>>()
  for (const o of houzs.orders) {
    const months = paidOf.get(key(o.orderNo)) ?? new Map<string, number>()
    months.set(at(o.month), (months.get(at(o.month)) ?? 0) + o.paidSen)
    paidOf.set(key(o.orderNo), months)
  }
  const marksOf = new Map<string, HouzsCommission['marks']>()
  for (const m of houzs.marks) marksOf.set(key(m.orderNo), [...(marksOf.get(key(m.orderNo)) ?? []), m])

  const paymentsOf = (no: string) =>
    [...(paidOf.get(key(no)) ?? new Map<string, number>()).entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, sen]) => ({ month, amount: sen / 100 }))
  const paidSen = (no: string) => sum([...(paidOf.get(key(no))?.values() ?? [])])

  const rows: HouzsPaidRow[] = []
  const billed = new Set<string>()
  for (const b of bills) {
    const payments = paymentsOf(b.orderNo)
    const sits = [b.ourMonth, b.houzsMonth].filter((m): m is string => m !== null)
    // As the month view: from the first month the portal pays — and whatever Houzs has paid.
    if (payments.length === 0 && from && !(sits.length > 0 ? sits : [b.saleMonth]).some(m => m >= at(from))) continue
    billed.add(key(b.orderNo))
    const marks = marksOf.get(key(b.orderNo)) ?? []
    const deferred = marks.some(m => m.kind === 'defer' && m.month !== null && b.houzsMonth !== null && at(m.month) === b.houzsMonth)
    const dueMonth = b.houzsMonth && deferred ? addMonths(b.houzsMonth, 1) : b.houzsMonth
    const { state, note } = judge(b, paidSen(b.orderNo), payments.length > 0, dueMonth, marks, closed, firstListed)
    rows.push({
      key: b.orderId, orderNo: b.orderNo, refNo: b.refNo, salesperson: b.salesperson, soDate: b.soDate, brandName: b.brandName,
      bill: { orderId: b.orderId, saleMonth: b.saleMonth },
      dueMonth, fairDate: b.fairDate, ours: { state: b.ours, month: b.ourMonth }, carry: carryOf(b.ours, state, paidSen(b.orderNo)), expected: b.bill, paid: paidSen(b.orderNo) / 100, payments, state, note,
    })
  }

  // What Houzs paid beside our bills: an order cancelled or left out here, or one the portal never took in.
  const held = new Map(orders.map(o => [key(o.orderNo), o]))
  for (const no of paidOf.keys()) {
    if (billed.has(no)) continue
    const o = held.get(no)
    rows.push({
      key: `extra:${no}`, orderNo: no, refNo: o?.refNo ?? null, salesperson: o?.salesperson ?? null, soDate: o ? o.orderDate.slice(0, 10) : null,
      brandName: null, bill: o ? { orderId: o.orderId, saleMonth: at(o.periodMonth) } : null,
      dueMonth: null, fairDate: o?.fairDate?.slice(0, 10) ?? null, ours: null, carry: null, expected: null, paid: paidSen(no) / 100, payments: paymentsOf(no), state: 'extra',
      note: !o ? 'Not on Comm Cal' : o.cancelled ? 'Cancelled' : countsInTally(o) ? null : 'Left out on Comm Cal',
    })
  }
  rows.sort((a, b) => (b.soDate ?? '').localeCompare(a.soDate ?? '') || b.orderNo.localeCompare(a.orderNo))

  const invoiceMonths = new Set([...closed, ...houzs.invoices.map(i => at(i.month))])
  const months = [...invoiceMonths].sort().reverse().map((month): HouzsInvoiceMonth => {
    const invoices = houzs.invoices.filter(i => at(i.month) === month)
    return {
      month,
      invoices: invoices.map(i => ({ no: i.invoiceNo, status: i.status })),
      invoiced: sum(invoices.map(i => i.amountSen)) / 100,
      listed: closed.has(month) ? sum(houzs.orders.filter(o => at(o.month) === month).map(o => o.paidSen)) / 100 : null,
    }
  })
  return { snapshotAt: houzs.snapshotAt, rows, months }
}

/** Houzs has paid nothing on it, and something is owed. */
const OWED: ReadonlySet<HouzsPaidState> = new Set(['unpaid', 'excluded', 'waiting', 'below_deposit', 'no_fair'])

function carryOf(ours: OurState, state: HouzsPaidState, sen: number): HouzsCarry | null {
  const wePaid = ours === 'paid' || ours === 'by_hand'
  if (wePaid) return OWED.has(state) ? 'we_first' : null
  return sen > 0 ? 'houzs_first' : null
}

function judge(
  b: TallyBill,
  sen: number,
  listed: boolean,
  dueMonth: string | null,
  marks: HouzsCommission['marks'],
  closed: ReadonlySet<string>,
  firstListed: string | null,
): { state: HouzsPaidState; note: string | null } {
  // Paid in a month Houzs kept no list for: what a later month moved on it is not what it was paid.
  if (firstListed !== null && b.houzsMonth !== null && b.houzsMonth < firstListed) {
    return { state: 'no_list', note: `${tallyMonthShort(b.houzsMonth)} has no list by order` }
  }
  const out = marks.find(m => m.kind === 'exclude')
  if (sen > 0) {
    if (b.bill === null || Math.abs(sen / 100 - b.bill) <= SAME) return { state: 'paid', note: null }
    return { state: 'differs', note: sen / 100 < b.bill ? 'Paid less' : 'Paid more' }
  }
  if (out) return { state: 'excluded', note: out.reason ?? 'No reason given' }
  if (listed) return { state: 'differs', note: 'Taken back' }
  if (b.pct === null) return { state: 'no_rate', note: null }
  if (b.houzs === 'no_fair') return { state: 'no_fair', note: null }
  if (b.houzs === 'below_deposit' || dueMonth === null) return { state: 'below_deposit', note: b.ours === 'below_deposit' ? 'Neither pays yet' : null }
  if (Math.abs(b.bill ?? 0) < 0.005) return { state: 'nothing', note: null }
  if (!closed.has(dueMonth)) {
    // Not closed because it is still to come — or a gap in the closes, which is worth asking about.
    return { state: 'waiting', note: dueMonth === b.houzsMonth ? null : `Moved to ${tallyMonthShort(dueMonth)} by Houzs` }
  }
  const kept = marks.find(m => m.kind === 'keep_paid' || m.kind === 'exclude_change')
  return { state: 'unpaid', note: kept?.reason ?? null }
}

/** The filter's order: what needs asking first. */
export const HOUZS_PAID_STATES: ReadonlyArray<{ state: HouzsPaidState; label: string; tone: TallyChipTone; title: string }> = [
  { state: 'unpaid', label: 'Not paid', tone: 'alert', title: 'Houzs closed its month without it and gives no reason' },
  { state: 'differs', label: 'Paid, differs', tone: 'alert', title: 'Houzs paid another amount than our Bill to HC, or took it back' },
  { state: 'excluded', label: 'Left out by Houzs', tone: 'alert', title: 'Houzs Finance marked it not to count' },
  { state: 'extra', label: 'Not our bill', tone: 'info', title: 'Houzs paid it, and Comm Cal does not count it' },
  { state: 'paid', label: 'Paid', tone: 'ledger', title: 'Houzs paid our Bill to HC, to the ringgit' },
  { state: 'waiting', label: 'Month open', tone: 'plain', title: 'Houzs has not closed its month yet' },
  { state: 'below_deposit', label: 'Below deposit', tone: 'plain', title: 'Its payments have not reached the deposit' },
  { state: 'no_fair', label: 'No fair in ERP', tone: 'alert', title: 'The ERP names no fair on it, so Houzs counts it nowhere' },
  { state: 'no_list', label: 'No list', tone: 'plain', title: 'Its month was paid as one total, before Houzs kept a list by order' },
  { state: 'no_rate', label: 'No Bill to HC %', tone: 'plain', title: 'Its brand has no Bill to HC %' },
  { state: 'nothing', label: 'RM 0', tone: 'plain', title: 'Nothing on it earns commission' },
]

export const HOUZS_CARRIES: ReadonlyArray<{ carry: HouzsCarry; label: string; title: string }> = [
  { carry: 'we_first', label: 'We paid, Houzs has not', title: 'The team has been paid and Houzs has paid us nothing yet — carried until it does' },
  { carry: 'houzs_first', label: 'Houzs paid, we have not', title: 'Houzs has paid us and the team is not paid yet — carried until we do' },
]
export type HouzsPaidFilter = HouzsPaidState | HouzsCarry | 'all'

/** The rows of a state or a carry, matching what was typed: SO number, Ref No. or salesperson. */
export function filterHouzsPaid(rows: readonly HouzsPaidRow[], state: HouzsPaidFilter, month: string, search: string): HouzsPaidRow[] {
  const words = search.trim().toLowerCase()
  return rows.filter(r =>
    (state === 'all' || r.state === state || r.carry === state) &&
    (month === '' || r.dueMonth === month || r.payments.some(p => p.month === month) || (r.dueMonth === null && r.payments.length === 0 && r.soDate !== null && monthOf(r.soDate) === month)) &&
    (words === '' || [r.orderNo, r.refNo, r.salesperson].some(v => v?.toLowerCase().includes(words))))
}
