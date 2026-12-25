/**
 * The Conts ERP's orders on IR's and DC's Commission Calculation (2026-12-25): what conts_orders_overview answers, and what the
 * page adds up of it. Pure. Which orders count, and what may be claimed on each, are the database's answers (conts_claim_rows,
 * migs 20261226010000, 20261226030100); nothing here decides either.
 */
export type ClaimPart = 'first' | 'balance' | 'full' | 'back'
/** The batches an order's payment terms set in the ERP, and the first of them: what finance confirmed on it, and what waits for finance. */
export interface ContsBatches { count: number; received: number; first: { label: string; amount: number; paid: number; waiting: number } }
export interface ContsFeed { side: 'conts' | 'dream_crafter'; company: string | null; billPct: number; firstPart: number; fromDate: string; updatedAt: string; updatedByName: string | null }
export interface ContsSync { running: boolean; finishedAt: string | null; failedAt: string | null; error: string | null; orders: number | null; unnamed: number }
export interface ContsPerson { erpId: string; name: string; active: boolean; orders: number; staffId: string | null; staffName: string | null; matchedBy: 'email' | 'hand' | null; notOurs: boolean; decidedByName: string | null }
export interface ContsOrder {
  docNo: string; date: string; status: string; customer: string; project: string; salesperson: string; total: number; paid: number; balance: number
  /** Null: the ERP has no payment terms for it. */ batches: ContsBatches | null
  /** The day the money came to the first batch, and to the total. */ firstPaidOn: string | null; fullyPaidOn: string | null
  /** A bill of its month · waiting (its month is paid or was imported) · not counted, with why in `note`. */
  state: 'written' | 'held' | 'out'; note: string | null
  /** Nothing in the ERP names its company: it is The Conts' by the ERP's own rule. */ companyGuessed: boolean
  orderId: string | null; month: string; counts: boolean; takenOut: boolean
  claimed: number; /** The whole share: billPct of the total. */ whole: number; first: number; /** Due now, less what was claimed. */ open: number; part: ClaimPart | null
}
export interface ContsClaimLine { docNo: string; part: ClaimPart; sales: number; billPct: number; amount: number }
export interface ContsClaim { id: string; on: string; invoiceNo: string | null; note: string | null; total: number; byName: string | null; cancelledAt: string | null; cancelledByName: string | null; lines: ContsClaimLine[] }
export interface ContsOverview { feed: ContsFeed; sync: ContsSync; people: ContsPerson[]; orders: ContsOrder[]; claims: ContsClaim[] }

/** What the page is handed: the answer above, or null for a sub-department this ERP does not feed. */
export function contsOverviewFrom(raw: unknown): ContsOverview | null {
  const o = raw as ContsOverview | null
  return o && typeof o === 'object' && o.feed && Array.isArray(o.orders) ? o : null
}

/** Added up in sen: a thousand orders in floating ringgit drift. */
export const addUp = (amounts: number[]) => amounts.reduce((n, a) => n + Math.round(a * 100), 0) / 100
const sum = (orders: ContsOrder[], of: (o: ContsOrder) => number) => addUp(orders.map(of))
/** "1 order", "1,204 orders". */
export const orderCount = (n: number) => `${n.toLocaleString('en')} order${n === 1 ? '' : 's'}`
/** "10%", "12.5%". */
export const percent = (share: number) => `${Math.round(share * 10000) / 100}%`

export interface ContsTotals {
  orders: number; sales: number; collected: number
  /** The share of every order that counts. */ share: number
  claimed: number; due: number; dueOrders: number; /** On orders that no longer count, below nothing. */ back: number; backOrders: number; /** Of the share, still to come: the customers have not paid it yet. */ later: number
  /** Orders nothing can be claimed on yet because the ERP has no payment terms for them: somebody has to set them there. */ noTerms: number
}
export function contsTotals(orders: ContsOrder[]): ContsTotals {
  const ours = orders.filter(o => o.counts), due = orders.filter(o => o.open > 0), back = orders.filter(o => o.open < 0)
  const share = sum(ours, o => o.whole)
  return {
    orders: ours.length, sales: sum(ours, o => o.total), collected: sum(ours, o => o.paid), share, claimed: sum(orders, o => o.claimed),
    due: sum(due, o => o.open), dueOrders: due.length, back: sum(back, o => o.open), backOrders: back.length, later: addUp([share, ...ours.map(o => -o.claimed), ...ours.map(o => -o.open)]),
    noTerms: ours.filter(o => !o.batches && o.claimed === 0 && o.open === 0).length,
  }
}

/** Each month's own totals, by the month its bills sit in: `YYYY-MM-01`. */
export function contsByMonth(orders: ContsOrder[]): Map<string, ContsTotals> {
  const months = new Map<string, ContsOrder[]>()
  for (const o of orders) if (o.counts) months.set(o.month, [...(months.get(o.month) ?? []), o])
  return new Map([...months].map(([month, list]) => [month, contsTotals(list)]))
}

/** Where an order stands in its two claims. Null: it does not count and nothing was claimed on it. */
export type ClaimStage = 'due' | 'back' | 'waiting' | 'claimed'
export function claimStage(o: ContsOrder): ClaimStage | null {
  if (o.open > 0) return 'due'
  if (o.open < 0) return 'back'
  // On hold after a claim: it stands where it was, neither due nor given back.
  if (!o.counts) return o.claimed > 0 ? 'waiting' : null
  return o.claimed > 0 && o.claimed >= o.whole ? 'claimed' : 'waiting'
}

export type ClaimFilter = 'due' | 'waiting' | 'claimed' | 'all'
/** The lists an order stands in. Claimed: whatever something was claimed on, as its card counts — one whose first payment's half was claimed and whose last is waited for is in both. */
export const CLAIM_FILTERS: ReadonlyArray<{ key: ClaimFilter; label: string; has: (o: ContsOrder, stage: ClaimStage) => boolean }> = [
  { key: 'due', label: 'To claim', has: (_, stage) => stage === 'due' || stage === 'back' },
  { key: 'waiting', label: 'Waiting for payment', has: (_, stage) => stage === 'waiting' },
  { key: 'claimed', label: 'Claimed', has: o => o.claimed !== 0 },
  { key: 'all', label: 'All', has: () => true },
]

export interface ClaimHalf { amount: number; state: 'claimed' | 'due' | 'waiting'; /** The day the money came, or the day it was claimed. */ on: string | null; invoiceNo: string | null }
/**
 * An order's two parts as the page draws them: the first payment's, and the last payment's. What was claimed stands as it was
 * claimed; the last part is the whole less it, so a variation approved in between shows there.
 */
export function claimHalves(o: ContsOrder, claims: ContsClaim[]): { first: ClaimHalf; last: ClaimHalf } {
  let lines: Array<ContsClaimLine & { on: string; invoiceNo: string | null }> = []
  for (const c of [...claims].filter(c => !c.cancelledAt).sort((a, b) => a.on.localeCompare(b.on))) {
    for (const l of c.lines) if (l.docNo === o.docNo) lines = [...lines, { ...l, on: c.on, invoiceNo: c.invoiceNo }]
    // All of it given back: the order starts over.
    if (addUp(lines.map(l => l.amount)) === 0) lines = []
  }
  // Its total went down after the first claim: what was given back is its last part.
  const full = lines.find(l => l.part === 'full'), first = lines.find(l => l.part === 'first') ?? full, last = lines.findLast(l => l.part === 'balance' || l.part === 'back') ?? full
  const settled = o.claimed > 0 && o.claimed >= o.whole
  // Claimed, and more to come: what was claimed so far, and the rest of the whole, which is what the next claim records.
  if (o.claimed > 0 && !settled) {
    return {
      first: { amount: o.claimed, state: 'claimed', on: first?.on ?? null, invoiceNo: first?.invoiceNo ?? null },
      last: { amount: addUp([o.whole, -o.claimed]), state: o.open > 0 ? 'due' : 'waiting', on: o.fullyPaidOn, invoiceNo: null },
    }
  }
  const firstAmount = first && first !== full ? first.amount : o.first
  return {
    first: first ? { amount: firstAmount, state: 'claimed', on: first.on, invoiceNo: first.invoiceNo } : { amount: firstAmount, state: o.part === 'first' || o.part === 'full' ? 'due' : 'waiting', on: o.firstPaidOn, invoiceNo: null },
    last: settled && last ? { amount: addUp([o.whole, -firstAmount]), state: 'claimed', on: last.on, invoiceNo: last.invoiceNo } : { amount: addUp([o.whole, -firstAmount]), state: o.part === 'balance' || o.part === 'full' ? 'due' : 'waiting', on: o.fullyPaidOn, invoiceNo: null },
  }
}

/** Why a part is not to be claimed yet. The ERP's terms decide the first (2026-12-26 — the user: "the frist follow by erp batch payment only consider"). */
export function firstWaitsFor({ batches: b }: ContsOrder): string {
  if (!b) return 'No payment terms'
  const { amount, paid, waiting } = b.first
  // Short by under a ringgit is in: the ERP's own allowance.
  if (waiting > 0 && paid + waiting > amount - 1) return 'Finance to confirm'
  return paid + waiting > 0 ? 'Part paid' : 'Not paid yet'
}
export const lastWaitsFor = ({ batches: b }: ContsOrder) => (b ? `${b.received} of ${b.count} paid` : 'Not paid in full')

export const CLAIM_PART_WORD: Record<ClaimPart, string> = { first: 'First payment', balance: 'Last payment', full: 'Both payments', back: 'Given back' }

/** No sync has gone through for half an hour, though one runs every five minutes. */
export const syncLate = (sync: ContsSync, now: number) => sync.finishedAt === null || now - new Date(sync.finishedAt).getTime() > 30 * 60_000

/** Who still has to be told apart: they sell there, and nobody has said whether they are ours. */
export const unanswered = (people: ContsPerson[]) => people.filter(p => p.staffId === null && !p.notOurs && p.orders > 0)
