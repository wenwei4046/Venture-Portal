/**
 * PAYMENT TRANCHES (2026-12-26 — the user, of IR's and DC's commission, asked how much the first and the last payment
 * let out: "不用跟着 The Conts erp 一样比，就由我们这边来选 … 在 scheme rules 上边加多一个 payment channel，我可以分为 1、2、3、4
 * 这样子，然后我设多少 percent，多少 percent 就开始 payout").
 *
 * Rules › Scheme rules says, tranche by tranche, how much of an order its customer must have paid and how much of the
 * order's commission is paid out then. An order of RM 11,000 at 3% is RM 330; with 15% → 50% and 100% → 50% it pays
 * RM 165 once RM 1,650 is in and RM 165 once all of it is.
 *
 *   - The SALE counts once, whole, in the month its first tranche opens (its holder's rung, the group's sales).
 *   - The rate is the one that month paid: a rung climbed or lost later changes nothing of an order already begun, for
 *     the salesperson and for whoever overrides them.
 *   - Every close keeps what it paid each person on each order (`PayoutPart`). A later month pays what is open NOW less
 *     what was paid BEFORE — so a total that changes meanwhile (a variation order) is settled by the next tranche, and
 *     two people closed in different months each get exactly their own.
 *   - An order its ERP CANCELLED, or has no more, is owed nothing (2026-12-26, the user, asked whether what was paid on it should
 *     come back by itself as Fair's does: "need auto deduct"): everything paid on it is taken back, each person's from their own
 *     pay, in the month it was cancelled in or the first after it still open for them. No month pays less than nothing: it takes
 *     back what the person's commission covers, a later month the rest.
 *   - Where no tranches are set an order pays whole once the first batch of its ERP's own terms is in — and is followed the same
 *     way after: cancelled, it comes back whole; what a variation adds is paid once that batch is in.
 *
 * Pure: the engine, the ledger, the close and the app all read it here. Its SQL twin is `comm_payout_share`
 * (mig 20261226080000): the two must open the same share of the same order.
 */

export interface PayoutStep {
  /** The share of the order's total the customer has paid by then, 0–1. */
  paid: number
  /** The share of its commission paid out then, 0–1. The tranches' shares add up to 1. */
  pays: number
}

export const MAX_PAYOUT_STEPS = 12

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
/** Hundredths of a per cent and sen: whole numbers, so nothing is compared or added up in floating point. */
const points = (share: number) => Math.round(share * 10_000)
const sen = (amount: number) => Math.round(amount * 100)

const isShare = (v: number) => Number.isFinite(v) && points(v) >= 0 && points(v) <= 10_000

/** "15%", "33.33%". */
export const shareLabel = (share: number): string => `${points(share) / 100}%`

/** What a set of tranches must be before it is saved, in words; null when it is fine. The database checks the same. */
export function payoutStepsProblem(steps: readonly PayoutStep[]): string | null {
  if (steps.length === 0) return 'Fill in at least one tranche, or switch it off'
  if (steps.length > MAX_PAYOUT_STEPS) return `At most ${MAX_PAYOUT_STEPS} tranches`
  for (const [i, step] of steps.entries()) {
    if (![step.paid, step.pays].every(isShare)) return `Tranche ${i + 1}: both figures are 0 to 100%`
    if (i > 0 && points(step.paid) <= points(steps[i - 1].paid)) return `Tranche ${i + 1} asks for no more than the one before it`
  }
  const total = steps.reduce((sum, step) => sum + points(step.pays), 0)
  return total === 10_000 ? null : `The commission paid out adds up to ${total / 100}%. It must come to 100%`
}

/**
 * A row of Rules › Scheme rules › Payment tranches as typed: 15 for 15%, and empty while nobody has filled it in. Each figure is
 * that tranche's alone, of the whole order and of its whole commission — 15 · 50 · 30 · 5 — never added up to (the user, whose 30
 * after 50 was refused by a column that asked for everything paid by then: "那个 percentage 不是 top up … 第二个 50% 不是 top up 50%，
 * 而是给多 50% of 100 千的 revenue … 以此类推，而不是累积").
 */
export interface PayoutStepTyped { payment: string; pays: string }

export const typedPayoutSteps = (steps: readonly PayoutStep[]): PayoutStepTyped[] =>
  steps.map((step, i) => ({ payment: String((points(step.paid) - (i > 0 ? points(steps[i - 1].paid) : 0)) / 100), pays: String(points(step.pays) / 100) }))

const typedShare = (typed: string) => (typed.trim() ? Math.round(Number(typed) * 100) / 10_000 : NaN)

/** What the rows come to, or what is wrong with them, a row called by its place on the page. One left wholly empty is none: the page opens on four. */
export function readPayoutSteps(rows: readonly PayoutStepTyped[]): { steps: PayoutStep[] } | { problem: string } {
  const steps: PayoutStep[] = []
  let far = 0
  for (const [i, row] of rows.entries()) {
    const n = `Tranche ${i + 1}`, payment = typedShare(row.payment), pays = typedShare(row.pays)
    if (!row.payment.trim() && !row.pays.trim()) continue
    if (!row.payment.trim() || !row.pays.trim()) return { problem: `${n}: fill in both figures` }
    if (![payment, pays].every(isShare)) return { problem: `${n}: both figures are 0 to 100%` }
    if (steps.length > 0 && points(payment) === 0) return { problem: `${n}: the customer pays nothing with it. Type its share of the order, or remove it` }
    far += points(payment)
    steps.push({ paid: far / 10_000, pays })
  }
  if (far > 10_000) return { problem: `What the customer pays adds up to ${far / 100}% of the order. It cannot be more than 100%` }
  const problem = payoutStepsProblem(steps)
  return problem ? { problem } : { steps }
}

/** What the page sends (`payout_steps`): its rows, or nothing when they are switched off. Throws what is wrong, in words. */
export function payoutStepsField(sent: string): PayoutStep[] | null {
  if (!sent.trim()) return null
  let rows: unknown
  try { rows = JSON.parse(sent) } catch { rows = null }
  // A page opened before 2026-12-27 sends `paid`, everything paid by then: never read as one payment.
  if (!Array.isArray(rows) || rows.some(row => row?.paid !== undefined)) throw new Error('Could not read the payment tranches. Refresh the page and try again')
  const read = readPayoutSteps(rows.map(row => ({ payment: String(row?.payment ?? ''), pays: String(row?.pays ?? '') })))
  if ('problem' in read) throw new Error(read.problem)
  return read.steps
}

/** What a column comes to, in per cent; null while nothing in it is filled in. */
export function typedTotal(rows: readonly PayoutStepTyped[], column: keyof PayoutStepTyped): number | null {
  const filled = rows.map(row => typedShare(row[column])).filter(Number.isFinite)
  return filled.length === 0 ? null : filled.reduce((sum, share) => sum + points(share), 0) / 100
}

/** "15% paid → 50%, 100% paid → 50%". */
export const payoutStepsLabel = (steps: readonly PayoutStep[]): string => steps.map(step => `${shareLabel(step.paid)} paid → ${shareLabel(step.pays)}`).join(', ')

/** The scheme's tranches as the database keeps them (`comm_schemes.payout_steps`); null when there are none, or they are not a set the page could have saved. */
export function payoutStepsOf(raw: unknown): PayoutStep[] | null {
  if (!Array.isArray(raw)) return null
  const steps = raw.map(step => {
    const { paid, pays } = (step ?? {}) as Record<string, unknown>
    return { paid: Number(paid ?? NaN), pays: Number(pays ?? NaN) }
  })
  return payoutStepsProblem(steps) === null ? steps : null
}

/** What the customer must have paid for a tranche to open, to the sen: 15% of RM 55,855.50 is RM 8,378.33, as the database has it (8,378.325). */
export const stepNeeds = (step: Pick<PayoutStep, 'paid'>, total: number): number => Math.round(sen(total) * points(step.paid) / 10_000) / 100

/** Short by under a ringgit is in, as the ERP itself reads a payment. */
function isIn(step: PayoutStep, total: number, collected: number): boolean {
  const needed = sen(stepNeeds(step, total))
  return needed <= 0 || (sen(collected) > 0 && sen(collected) > needed - 100)
}

/** The share of an order's commission that is open, 0–1. An order of nothing, or a credit, waits for nothing. */
export function openShare(steps: readonly PayoutStep[], total: number, collected: number): number {
  if (total <= 0) return 1
  return steps.reduce((sum, step) => sum + (isIn(step, total, collected) ? points(step.pays) : 0), 0) / 10_000
}

/** The next tranche that pays something. */
export interface PayoutNext {
  /** The share of the order it asks for, 0–1. */
  paid: number
  /** What that comes to, and how much of it is still to come in. */
  needed: number
  short: number
  /** The share of the commission it opens. */
  pays: number
}

/** What an order's commission waits for now; null when all of it is open. */
export function nextStep(steps: readonly PayoutStep[], total: number, collected: number): PayoutNext | null {
  if (total <= 0) return null
  const step = steps.find(s => points(s.pays) > 0 && !isIn(s, total, collected))
  if (!step) return null
  const needed = stepNeeds(step, total)
  return { paid: step.paid, needed, short: Math.max(0, round2(needed - collected)), pays: step.pays }
}

/** What an order waits for before ANY of its commission is paid: its first tranche that pays. */
export const firstNeeds = (steps: readonly PayoutStep[], total: number): number =>
  stepNeeds(steps.find(s => points(s.pays) > 0) ?? { paid: 1 }, total)

// ─── An order's commission, paid in parts ───────────────────────────────────

/** Where an order stands in its own ERP now (`sales_orders.standing`). */
export interface OrderStanding {
  total: number
  /** Money its finance has confirmed. */
  collected: number
  /** The first batch of its ERP's own payment terms: what it comes to (null: it has none), and whether it is in. */
  firstDue: number | null
  firstIn: boolean
  /** Why it no longer counts there (cancelled, on hold …): nothing more is paid on it while it says so. */
  stopped: string | null
  /** The day it was found cancelled there, or gone (YYYY-MM-DD): what was paid on it comes back. Null while it stands, or is held. */
  cancelledOn: string | null
}

export function standingOf(raw: unknown): OrderStanding | null {
  if (!raw || typeof raw !== 'object') return null
  const { total, collected, stopped, first_due: firstDue, first_in: firstIn, cancelled_on: cancelledOn } = raw as Record<string, unknown>
  const figures = [Number(total ?? NaN), Number(collected ?? NaN)], due = Number(firstDue ?? NaN)
  if (!figures.every(Number.isFinite)) return null
  return {
    total: figures[0], collected: figures[1], firstDue: Number.isFinite(due) ? due : null, firstIn: firstIn !== false, stopped: typeof stopped === 'string' && stopped.trim() ? stopped : null,
    cancelledOn: typeof cancelledOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(cancelledOn) ? cancelledOn : null,
  }
}

/** What one close paid one person on one order — `comm_salesperson_closes.payout_parts`, an element. */
export interface PayoutPart {
  order_id: string
  order_no: string
  order_date: string
  /** The month its sale was counted in, YYYY-MM-01. */
  sale_month: string
  /** Their own commission on it, or the override on somebody's under them. */
  component: 'own' | 'override'
  /** Whose sale it is: the person themselves, or the one under them. */
  seller_id: string
  brand: string | null
  /** The whole order's total then. */
  total: number
  /** Their part of it that earns, at `rate`; `factor` is what a director's ratio, half comm or no commission leaves of that. */
  basis: number
  rate: number
  factor: number
  /** The share of the commission open once this close had paid, 0–1; 0 where it took back a cancelled order's. */
  share: number
  /** RM this close paid, and RM the closes before it had. */
  amount: number
  paid_before: number
}

/** A part with the close it is of. */
export interface ClosedPart extends PayoutPart {
  staffId: string
  /** YYYY-MM-01. */
  periodMonth: string
}

/** A close as its parts are read back. */
export interface PayoutCloseRow {
  staff_id: string
  period_month: string
  payout_parts?: unknown
}

const num = (v: unknown) => { const n = Number(v ?? NaN); return Number.isFinite(n) ? n : 0 }
const str = (v: unknown) => (typeof v === 'string' ? v : '')

/** The parts of standing closes, one a person, an order and a sale. One that names no order is left out. */
export function closedParts(closes: readonly PayoutCloseRow[]): ClosedPart[] {
  return closes.flatMap(close => (Array.isArray(close.payout_parts) ? close.payout_parts : []).flatMap((raw): ClosedPart[] => {
    const p = (raw ?? {}) as Record<string, unknown>
    if (!str(p.order_no) || !str(p.seller_id)) return []
    return [{
      staffId: close.staff_id, periodMonth: close.period_month.slice(0, 10),
      order_id: str(p.order_id), order_no: str(p.order_no), order_date: str(p.order_date), sale_month: str(p.sale_month).slice(0, 10),
      component: p.component === 'override' ? 'override' : 'own', seller_id: str(p.seller_id), brand: str(p.brand) || null,
      total: num(p.total), basis: num(p.basis), rate: num(p.rate), factor: num(p.factor), share: num(p.share), amount: num(p.amount), paid_before: num(p.paid_before),
    }]
  }))
}

/** What rounding an override over a month's orders may leave on one of them. */
export const SEN = 0.01

/** The whole of a person's commission on an order. */
export const wholePay = (basis: number, rate: number, factor: number): number => round2(round2(basis * rate) * factor)

/** One person's commission on an order begun in an earlier month. */
interface Begun {
  orderId: string
  orderNo: string
  orderDate: string
  saleMonth: string
  component: 'own' | 'override'
  payeeStaffId: string
  sellerStaffId: string
  brandCode: string | null
  /** The order's total now and what of it has come in; what of it earns for this person, and what the whole comes to for them. */
  total: number
  collected: number
  basis: number
  rate: number
  factor: number
  whole: number
  /** RM earlier months paid, and the share that was. */
  paidBefore: number
  shareFrom: number
}

/** What this month pays of it (`EngineInput.balances`). */
export interface PayoutBalance extends Begun {
  /** 0: its ERP cancelled it, and nothing of it is owed. */
  shareTo: number
  /** RM: what is open now less what was paid. Below zero it is taken back: the order was cancelled, or its total came down. */
  amount: number
  next: PayoutNext | null
  /** Why its ERP has it no more; null while it stands. */
  stopped: string | null
  /** This month's own close made it: it stays what that close paid. */
  settled?: true
}

/** What an order with no tranches waits for: the first batch of its ERP's own terms. Null: it has none, or it is in. */
function firstBatch({ total, collected, firstDue, firstIn }: OrderStanding): PayoutNext | null {
  if (firstIn || firstDue === null || total <= 0) return null
  return { paid: firstDue / total, needed: firstDue, short: Math.max(0, round2(firstDue - collected)), pays: 1 }
}

/** What nobody is paid yet, and why. */
export interface PayoutWaiting extends Begun {
  next: PayoutNext | null
  stopped: string | null
}

/**
 * What a month pays, and what still waits, of the commission earlier months began (`parts`: every standing close's).
 * Each person's is their own: a month pays it once their last closed month is before it (`paysHere`, carry.ts), and one
 * already closed keeps exactly what its close paid. With no tranches set (any more) the rest of it is open.
 */
export function payoutBalances({ period, parts, standings, steps, paysHere }: {
  period: string
  parts: readonly ClosedPart[]
  standings: ReadonlyMap<string, OrderStanding>
  steps: readonly PayoutStep[] | null
  paysHere: (part: { staffId: string; periodMonth: string }) => boolean
}): { due: PayoutBalance[]; waiting: PayoutWaiting[] } {
  const due: PayoutBalance[] = [], waiting: PayoutWaiting[] = []
  const chains = new Map<string, ClosedPart[]>()
  for (const part of parts) {
    const key = [part.staffId, part.order_no, part.component, part.seller_id].join('|')
    chains.set(key, [...(chains.get(key) ?? []), part])
  }
  for (const chain of chains.values()) {
    const before = chain.filter(p => p.periodMonth < period).sort((a, b) => a.periodMonth.localeCompare(b.periodMonth))
    const last = before.at(-1)
    if (!last) continue
    const standing = standings.get(last.order_no), collected = standing?.collected ?? 0
    const cancelled = standing?.cancelledOn ? `${standing.cancelledOn.slice(0, 7)}-01` : null
    const begun = (now: Pick<ClosedPart, 'total' | 'basis' | 'rate' | 'factor'>, paidBefore: number): Begun => ({
      orderId: last.order_id, orderNo: last.order_no, orderDate: last.order_date, saleMonth: last.sale_month, component: last.component,
      payeeStaffId: last.staffId, sellerStaffId: last.seller_id, brandCode: last.brand,
      total: now.total, collected, basis: now.basis, rate: now.rate, factor: now.factor, whole: wholePay(now.basis, now.rate, now.factor), paidBefore, shareFrom: last.share,
    })
    const here = chain.find(p => p.periodMonth === period)
    if (here) {
      const row = begun(here, here.paid_before)
      due.push({ ...row, whole: here.share === 0 ? 0 : row.whole, shareTo: here.share, amount: here.amount, next: null, stopped: here.share === 0 ? standing?.stopped ?? 'Cancelled in the ERP' : null, settled: true })
      continue
    }
    // Taken back in the month it was cancelled in (the user, of Fair's: "放在当月"), never in an earlier one still open.
    if (chain.some(p => p.periodMonth > period) || !paysHere({ staffId: last.staffId, periodMonth: cancelled && cancelled > last.periodMonth ? cancelled : last.periodMonth })) continue
    const total = standing?.total ?? last.total
    // The same part of the order as before, of what it comes to now.
    const sized = before.findLast(p => p.total > 0) ?? last
    const basis = total === sized.total || sized.total === 0 ? sized.basis : round2(sized.basis * total / sized.total)
    const row = begun({ ...last, total, basis }, round2(before.reduce((sum, p) => sum + p.amount, 0)))
    const stopped = standing ? standing.stopped : 'No longer on Comm Cal'
    if (cancelled) {
      if (row.paidBefore !== 0) due.push({ ...row, whole: 0, shareTo: 0, amount: round2(-row.paidBefore), next: null, stopped })
      continue
    }
    // With no tranches all of it is open — but what is added to it waits for the ERP's own first batch, as the order did.
    const open = steps ? openShare(steps, total, collected) : 1, waits = !steps && standing?.firstIn === false
    const next = steps ? nextStep(steps, total, collected) : waits ? firstBatch(standing) : null
    const amount = round2(round2(row.whole * open) - row.paidBefore)
    // A sen, where nothing of the order moved, is a month's rounding: nobody's pay.
    const moved = total !== last.total || points(open) !== points(last.share) || Math.abs(amount) > SEN
    // Never taken back for a share that closed again (a variation makes the same money a smaller part of the order).
    if (stopped === null && points(open) >= points(last.share) && amount !== 0 && moved && !(waits && amount > 0)) due.push({ ...row, shareTo: open, amount, next, stopped: null })
    else if (Math.abs(round2(row.whole - row.paidBefore)) > SEN) waiting.push({ ...row, next, stopped })
  }
  const order = (a: Begun, b: Begun) => a.orderNo.localeCompare(b.orderNo) || a.payeeStaffId.localeCompare(b.payeeStaffId)
  return { due: due.sort(order), waiting: waiting.sort(order) }
}
