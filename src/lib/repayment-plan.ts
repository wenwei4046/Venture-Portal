// The Repayment schedule on a fund source's and a loan's page (2026-10-09,
// the user's Claude Design handoff — "the repayment schedule replaces the
// repayment history, with Balance / Outstanding / Remark columns").
//
// One row per installment by the terms in force (lib/treasury-terms: a rate
// that changed mid-life re-bases from the month it took effect, on the
// principal still owed then). The money received is set against the rows
// oldest first — principal against principal, interest against interest; a
// penalty pays neither — so a lump that covers three months covers the three
// oldest, and a late payment clears the month it was late for. A row reads:
//   Paid <date> · <voucher>        paid in full (green)
//   Part paid RM x · short RM y    some of it (amber)
//   Overdue n days                 nothing yet, and its day has passed (red)
//   Settled early · <date>         the principal was all repaid before it (grey)
// Balance is what the plan still has to collect after the row; Outstanding
// what is unpaid on the row itself.
//
// A deal with no fixed term runs month by month to date: interest on the base
// (the flat convention, user 2026-09-22), principal as it came in, Balance =
// principal still owed — principal repaid before its first month too (BI#7,
// 2026-10-24: the 5 Apr 2025 payment, made the day the money came, had been
// left on the balance). A deal that turned no-fixed-term later still asks its
// earlier fixed months' principal: those rows read as a fixed plan's do
// (BI#7's May–Dec 2025, 1,000 + 300 = 1,300, had read 300). A compounding
// deal (利滚利) rolls an unpaid month's interest into the balance
// (lib/treasury-schedule compoundInterestState) — from the terms' first
// compounding month, as the Company Statement's roll does (lib/treasury-terms
// compoundRoll): a deal that was flat before keeps those months as their terms
// asked them (LO#7, 2026-10-24: 0.5% flat to December 2025, 1,000 + 300 a
// month, then 4% compounding from January on the 51,000 still owed). Its rows
// also say what came in and what was rolled in, and its plan the figures over
// the table and where the terms change (`compound`). One with no fixed term
// that is paid along the way (LO#7, 2026-10-26 — the user: "没有固定期数、每个月
// 在还", overdue is all the interest not paid, the oldest first) rolls nothing:
// its money pays the months' interest oldest first and what is over repays the
// principal, so a month reads what of its interest was paid, and what is short
// once its day has passed is overdue. One paid off in one sum (一次还清) still
// rolls a month's unpaid interest into the balance.
// A repaid deal's month-by-month rows stop at the month it was repaid.

import dayjs from 'dayjs'
import { addMonthsYM, buildTermsSegments, principalDueIn, type PositionTerms, type TermsSegment } from './treasury-terms'

const r2 = (n: number) => Math.round(n * 100) / 100
const EPS = 0.005
// A row's slack: 1% of what it asks. A stored rate's rounding leaves each
// month a few sen short (300,000 at 0.5556% asks 1,666.80 and 1,666.67 is
// paid) and a few sen over one month sit on the next; neither is a shortfall.
const slack = (amount: number) => Math.max(EPS, amount * 0.01)
// The principal counts as all repaid within a ringgit.
const PAID_UP = 1
const money = (n: number) => `RM ${n.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const day = (d: string) => dayjs(d).format('D MMM YYYY')

export interface PlanPayment {
  /** YYYY-MM-DD */
  date: string
  /** principal / interest / penalty / netting */
  type: string
  amount: number
  /** The voucher it came in on, when known. */
  ref: string | null
}

export type PlanTone = 'ledger' | 'alert' | 'danger' | 'info' | ''

export interface PlanRow {
  no: number
  /** YYYY-MM */
  ym: string
  /** YYYY-MM-DD — the installment's day in its month. */
  due: string
  installment: number
  /** null = no principal falls due (a no-fixed-term month with none repaid). */
  principal: number | null
  interest: number
  balance: number
  outstanding: number
  remark: string
  tone: PlanTone
  /** Its day has passed with something still unpaid on it. */
  late?: boolean
  /** 利滚利 plans: what came in against the row — a compounding month's payments, a flat month's share of them. */
  paid?: number
  /** 利滚利 plans: a past month's unpaid interest, rolled into the balance. */
  toBalance?: number
  /** YYYY-MM-DD — a row paid in full: the day the payment that completed it came (oldest first); a row settled
   *  early: the day the principal was all repaid. The calendar leaves out a row paid before its month (2026-11-02). */
  paidOn?: string
}

/** A 利滚利 plan's figures over its table, and where its terms change (2026-10-24, the user's tidied LO#7). */
export interface CompoundFacts {
  /** A line over the row that starts each set of terms: "Apr 2025 – Dec 2025" · "0.500% /mo flat · …". */
  breaks: Array<{ no: number; head: string; rest: string }>
  /** The balance after the last row: what is owed now, the rolled-in interest with it. */
  owedNow: number
  /** What came in — principal and interest (a penalty not). */
  paidToDate: number
  /** The unpaid interest rolled into the balance, and the months it was. */
  addedToBalance: number
  addedFrom: string | null
  addedTo: string | null
  /** No fixed term, paid along the way (2026-10-26): the money on the months' interest oldest first, what is short
   *  overdue, nothing rolled in — Paid and the plan's principal / interest paid as set, not as recorded. */
  interestFirst: boolean
}

export interface RepaymentPlan {
  /** fixed = installments by the terms; open = month by month to date; none = no schedule. */
  kind: 'fixed' | 'open' | 'none'
  rows: PlanRow[]
  /** Installments in the plan (fixed); null when open. */
  months: number | null
  paidCount: number
  /** Σ outstanding over the rows. */
  outstandingDue: number
  /** What is overdue today: Σ outstanding over the rows whose day has passed (lib/repayment-calendar overdueOf's rule). */
  overdue: number
  /** The oldest of those rows' day, and the days since it. */
  overdueSince: string | null
  overdueDays: number
  firstDue: string | null
  firstInstallment: number
  totalInterest: number
  principalPaid: number
  interestPaid: number
  principalOwed: number
  /** 利滚利 (a compounding deal) — null otherwise. */
  compound: CompoundFacts | null
  /** The next installment (2026-10-26, the schedule's fourth card — the user: "改成 next installment"); null when nothing
   *  more falls due. Set by buildRepaymentPlan. */
  next?: PlanNext | null
}

export interface PlanNext {
  /** Its day, YYYY-MM-DD. */
  due: string
  amount: number
  /** The principal it asks (0 with no fixed term) and the interest. */
  principal: number
  interest: number
}

export interface PlanInput {
  terms: PositionTerms
  payments: readonly PlanPayment[]
  /** Which payment types repay principal (loans: principal; fund sources: principal + netting). */
  isPrincipal: (type: string) => boolean
  /** The office's today, YYYY-MM-DD. */
  today: string
  /** The day of the month an installment falls due (the record's own day); 1 when unknown. */
  dueDay?: number
  /** The record's status: cancelled has no schedule; pending shows the plan untouched. */
  status: string
  /** Minimum pay interest: the first month it is checked (`YYYY-MM`); absent — off. */
  minPayFromYM?: string | null
}

function dueOn(ym: string, dueDay: number): string {
  const last = dayjs(`${ym}-01`).daysInMonth()
  return `${ym}-${String(Math.min(Math.max(1, dueDay), last)).padStart(2, '0')}`
}

interface Reach {
  date: string
  ref: string | null
}

/** The payment at which a pool's running total first reaches `target`. */
function reach(pays: readonly PlanPayment[], target: number): Reach | null {
  if (target <= EPS) return null
  let run = 0
  for (const p of pays) {
    run = r2(run + p.amount)
    if (run >= target - EPS) return { date: p.date, ref: p.ref }
  }
  return null
}

const later = (a: Reach | null, b: Reach | null): Reach | null => (!a ? b : !b ? a : a.date >= b.date ? a : b)
const paidRemark = (at: Reach | null) => (at ? `Paid ${day(at.date)}${at.ref ? ` · ${at.ref}` : ''}` : 'Paid')
const overdue = (today: string, due: string) => `Overdue ${dayjs(today).diff(dayjs(due), 'day')} days`

function summary(
  kind: RepaymentPlan['kind'],
  rows: PlanRow[],
  months: number | null,
  paidCount: number,
  principal: number,
  principalPaid: number,
  interestPaid: number,
  compound: CompoundFacts | null = null,
): RepaymentPlan {
  return {
    kind,
    rows,
    months,
    paidCount,
    outstandingDue: r2(rows.reduce((s, r) => s + r.outstanding, 0)),
    overdue: 0,
    overdueSince: null,
    overdueDays: 0,
    firstDue: rows[0]?.due ?? null,
    firstInstallment: rows[0]?.installment ?? 0,
    totalInterest: r2(rows.reduce((s, r) => s + r.interest, 0)),
    principalPaid,
    interestPaid,
    principalOwed: r2(Math.max(0, principal - principalPaid)),
    compound,
  }
}

export function buildRepaymentPlan(input: PlanInput): RepaymentPlan {
  const plan = planOf(input)
  // What is overdue today — a row whose day has passed with something still unpaid (a plan waiting for approval owes nothing yet).
  if (input.status === 'pending_approval') return plan
  const late = plan.rows.filter((r) => r.due < input.today && r.outstanding > EPS)
  for (const r of late) r.late = true
  plan.overdue = r2(late.reduce((s, r) => s + r.outstanding, 0))
  plan.overdueSince = late[0]?.due ?? null
  plan.overdueDays = late[0] ? dayjs(input.today).diff(dayjs(late[0].due), 'day') : 0
  return plan
}

function planOf(input: PlanInput): RepaymentPlan {
  const { terms, isPrincipal, status } = input
  const dueDay = input.dueDay ?? 1
  const pending = status === 'pending_approval'
  const sorted = [...input.payments].sort((a, b) => a.date.localeCompare(b.date))
  const principalPays = pending ? [] : sorted.filter((p) => isPrincipal(p.type))
  const interestPays = pending ? [] : sorted.filter((p) => !isPrincipal(p.type) && p.type !== 'penalty')
  const principalPaid = r2(principalPays.reduce((s, p) => s + p.amount, 0))
  const interestPaid = r2(interestPays.reduce((s, p) => s + p.amount, 0))
  if (status === 'cancelled') return summary('none', [], null, 0, terms.principal, principalPaid, interestPaid)

  const principalByMonth: Record<string, number> = {}
  for (const p of principalPays) principalByMonth[p.date.slice(0, 7)] = r2((principalByMonth[p.date.slice(0, 7)] ?? 0) + p.amount)
  const segments = buildTermsSegments(terms, principalByMonth)
  if (segments[0].fromYM === '0000-00') return summary('none', [], null, 0, terms.principal, principalPaid, interestPaid)

  const pools = { principalPays, interestPays, principalPaid, interestPaid }
  const plan = segments.some((s) => s.compounding)
    ? compoundPlan(input, segments, pools, dueDay)
    : !segments[segments.length - 1].months
      ? openPlan(input, segments, pools, dueDay)
      : fixedPlan(input, segments, pools, dueDay)
  plan.next = nextOf(plan, input, segments, dueDay)
  return plan
}

/**
 * The next installment: the first row still to fall due — else, on a plan that runs month by month to today (no
 * fixed term, 利滚利), the month after its last: the interest on what is owed then (利滚利: the whole balance; else the
 * terms' monthly interest) with any principal its terms ask. Nothing on a plan paid up, repaid, or past its term.
 */
function nextOf(plan: RepaymentPlan, input: PlanInput, segments: TermsSegment[], dueDay: number): PlanNext | null {
  if (input.status === 'repaid' || input.status === 'fully_repaid' || input.status === 'cancelled') return null
  const upcoming = plan.rows.find((r) => r.due > input.today)
  if (upcoming) {
    const interest = upcoming.interest
    return { due: upcoming.due, amount: upcoming.installment, principal: r2(Math.max(0, upcoming.installment - interest)), interest }
  }
  const last = plan.rows[plan.rows.length - 1]
  if (plan.kind !== 'open' || !last || last.balance <= PAID_UP) return null
  const ym = addMonthsYM(last.ym, 1)
  const seg = segmentFor(segments, ym)
  const interest = seg.compounding ? r2(last.balance * seg.rate) : seg.interestPerMonth
  const principal = seg.months && !seg.compounding && (!seg.scheduledEndYM || ym <= seg.scheduledEndYM) ? seg.principalPerMonth : 0
  return { due: dueOn(ym, dueDay), amount: r2(principal + interest), principal, interest }
}

interface Pools {
  principalPays: PlanPayment[]
  interestPays: PlanPayment[]
  principalPaid: number
  interestPaid: number
}

function fixedPlan(input: PlanInput, segments: TermsSegment[], pools: Pools, dueDay: number): RepaymentPlan {
  const { terms, status, today } = input
  const { principalPays, interestPays, principalPaid, interestPaid } = pools
  const pending = status === 'pending_approval'
  // The plan: each segment's months, up to where the next one takes over.
  const plan: Array<{ ym: string; principal: number; interest: number; change: TermsSegment | null }> = []
  segments.forEach((seg, s) => {
    const nextFrom = segments[s + 1]?.fromYM ?? null
    const end = seg.scheduledEndYM ?? seg.fromYM
    let ym = seg.fromYM
    let k = 0
    while (ym <= end && (!nextFrom || ym < nextFrom)) {
      k++
      // The segment's last installment takes the cents its equal parts left over.
      const isLast = !nextFrom && ym === end
      const principal = isLast && seg.months ? r2(seg.base - seg.principalPerMonth * (seg.months - 1)) : seg.principalPerMonth
      plan.push({ ym, principal, interest: seg.interestPerMonth, change: k === 1 && seg.changed ? seg : null })
      ym = addMonthsYM(ym, 1)
    }
  })

  const planTotal = r2(plan.reduce((s, q) => s + q.principal + q.interest, 0))
  const owed = r2(Math.max(0, terms.principal - principalPaid))
  const payoff = owed <= PAID_UP && principalPaid > 0 ? reach(principalPays, principalPaid) : null
  const rows: PlanRow[] = []
  let cumDue = 0
  let cumP = 0
  let cumI = 0
  let poolP = principalPaid
  let poolI = interestPaid
  let paidCount = 0
  plan.forEach((q, i) => {
    const installment = r2(q.principal + q.interest)
    cumDue = r2(cumDue + installment)
    cumP = r2(cumP + q.principal)
    cumI = r2(cumI + q.interest)
    const due = dueOn(q.ym, dueDay)
    let outstanding = installment
    let remark = ''
    let tone: PlanTone = ''
    let paidOn: string | undefined
    if (!pending) {
      // Oldest first: what is left of each pool goes to this row.
      const fullP = q.principal <= EPS || poolP >= q.principal - slack(q.principal)
      const fullI = q.interest <= EPS || poolI >= q.interest - slack(q.interest)
      const pc = fullP ? q.principal : Math.max(0, poolP)
      const ic = fullI ? q.interest : Math.max(0, poolI)
      poolP = Math.max(0, r2(poolP - q.principal))
      poolI = Math.max(0, r2(poolI - q.interest))
      const paid = r2(pc + ic)
      outstanding = r2(Math.max(0, installment - paid))
      if (fullP && fullI) {
        outstanding = 0
        tone = 'ledger'
        paidCount++
        const at = later(
          q.principal > EPS ? reach(principalPays, Math.min(cumP, principalPaid)) : null,
          q.interest > EPS ? reach(interestPays, Math.min(cumI, interestPaid)) : null,
        )
        remark = paidRemark(at)
        paidOn = at?.date
      } else if (payoff && q.ym > payoff.date.slice(0, 7)) {
        outstanding = 0
        tone = 'info'
        remark = `Settled early · ${day(payoff.date)}`
        paidOn = payoff.date
      } else if (paid > slack(installment)) {
        tone = 'alert'
        remark = `Part paid ${money(paid)} · short ${money(outstanding)}`
      } else if (due < today) {
        tone = 'danger'
        remark = overdue(today, due)
      }
    }
    if (q.change) {
      const note = `Rate change from ${q.change.fromYM}: ${(q.change.rate * 100).toFixed(3)}%`
      remark = remark ? `${remark} · ${note}` : note
      if (!tone) tone = 'alert'
    }
    rows.push({ no: i + 1, ym: q.ym, due, installment, principal: q.principal, interest: q.interest, balance: r2(planTotal - cumDue), outstanding, remark, tone, ...(paidOn ? { paidOn } : {}) })
  })
  return summary('fixed', rows, rows.length, paidCount, terms.principal, principalPaid, interestPaid)
}

const segmentFor = (segments: TermsSegment[], ym: string): TermsSegment =>
  [...segments].reverse().find((s) => s.fromYM <= ym) ?? segments[0]

/** A month-by-month plan runs to this month — or, once repaid, to the month
 *  of the last payment. */
function endMonth(input: PlanInput, pays: readonly PlanPayment[]): string {
  const repaid = input.status === 'repaid' || input.status === 'fully_repaid'
  if (repaid && pays.length > 0) return pays.reduce((m, p) => (p.date > m ? p.date : m), '').slice(0, 7)
  return input.today.slice(0, 7)
}

function openPlan(input: PlanInput, segments: TermsSegment[], pools: Pools, dueDay: number): RepaymentPlan {
  const { terms, today, status } = input
  const { principalPays, interestPays, principalPaid, interestPaid } = pools
  const pending = status === 'pending_approval'
  const endYM = endMonth(input, [...principalPays, ...interestPays])
  const rows: PlanRow[] = []
  let cumI = 0
  let cumP = 0
  let poolI = interestPaid
  let poolP = principalPaid
  const firstYM = segments[0].fromYM
  // Principal repaid before the first month — the day the money moved, say — is off the balance all the same.
  let principalSoFar = r2(principalPays.filter((p) => p.date.slice(0, 7) < firstYM).reduce((s, p) => s + p.amount, 0))
  let paidCount = 0
  let ym = firstYM
  while (ym <= endYM && rows.length < 600) {
    const seg = segmentFor(segments, ym)
    const interest = seg.interestPerMonth
    // A month an earlier fixed segment governs, within its schedule, still asks that segment's principal.
    const scheduled = seg.months && !seg.compounding && (!seg.scheduledEndYM || ym <= seg.scheduledEndYM) ? principalDueIn(seg, ym) : 0
    const installment = r2(scheduled + interest)
    cumI = r2(cumI + interest)
    cumP = r2(cumP + scheduled)
    const monthPrincipal = r2(principalPays.filter((p) => p.date.slice(0, 7) === ym).reduce((s, p) => s + p.amount, 0))
    principalSoFar = r2(principalSoFar + monthPrincipal)
    const due = dueOn(ym, dueDay)
    let outstanding = installment
    let remark = ''
    let tone: PlanTone = ''
    let paidOn: string | undefined
    if (installment <= EPS) {
      // Nothing falls due this month (no interest, no scheduled principal), only principal as it came.
      outstanding = 0
    } else if (!pending) {
      // Oldest first, as a fixed plan sets it: interest against interest, a fixed month's principal against principal.
      const fullI = interest <= EPS || poolI >= interest - slack(interest)
      const fullP = scheduled <= EPS || poolP >= scheduled - slack(scheduled)
      const ic = fullI ? interest : Math.max(0, poolI)
      const pc = fullP ? scheduled : Math.max(0, poolP)
      poolI = Math.max(0, r2(poolI - interest))
      poolP = Math.max(0, r2(poolP - scheduled))
      const paid = r2(ic + pc)
      outstanding = r2(Math.max(0, installment - paid))
      if (fullI && fullP) {
        outstanding = 0
        tone = 'ledger'
        paidCount++
        const at = later(
          scheduled > EPS ? reach(principalPays, Math.min(cumP, principalPaid)) : null,
          interest > EPS ? reach(interestPays, Math.min(cumI, interestPaid)) : null,
        )
        remark = paidRemark(at)
        paidOn = at?.date
      } else if (paid > slack(installment)) {
        tone = 'alert'
        remark = `Part paid ${money(paid)} · short ${money(outstanding)}`
      } else if (due < today) {
        tone = 'danger'
        remark = overdue(today, due)
      }
    }
    // A no-fixed-term month says the principal that came in; a fixed month's Principal is what it asks.
    if (!pending && monthPrincipal > 0 && scheduled <= EPS) remark = remark ? `${remark} · principal ${money(monthPrincipal)}` : `Principal ${money(monthPrincipal)} repaid`
    const balance = r2(Math.max(0, terms.principal - principalSoFar))
    rows.push({ no: rows.length + 1, ym, due, installment, principal: scheduled > EPS ? scheduled : monthPrincipal > 0 ? monthPrincipal : null, interest, balance, outstanding, remark, tone, ...(paidOn ? { paidOn } : {}) })
    if (balance <= PAID_UP) break
    ym = addMonthsYM(ym, 1)
  }
  return summary('open', rows, null, paidCount, terms.principal, principalPaid, interestPaid)
}

const figure = (n: number) => n.toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const monthWords = (ym: string) => dayjs(`${ym}-01`).format('MMM YYYY')

/** The line over the row that starts a set of terms in a 利滚利 plan. */
function termsBreak(seg: TermsSegment, toYM: string, rolledFrom: number | null, interestFirst = false): { head: string; rest: string } {
  const rate = `${(seg.rate * 100).toFixed(3)}% /mo`
  if (!seg.compounding) {
    return {
      head: `${monthWords(seg.fromYM)} – ${monthWords(toYM)}`,
      rest: `${rate} flat · ${seg.months ? `RM ${figure(seg.principalPerMonth)} + ${figure(seg.interestPerMonth)} a month` : `interest RM ${figure(seg.interestPerMonth)} a month`}`,
    }
  }
  return {
    head: `From ${monthWords(seg.fromYM)}`,
    rest: `${rate} compounding · ${seg.months ? `${seg.months} months` : 'no fixed term'}${rolledFrom != null ? ` · rolls from RM ${figure(rolledFrom)} owed` : ''}${interestFirst ? ' · payments set against the oldest interest first' : ''}`,
  }
}

/**
 * A 利滚利 deal with no fixed term paid along the way (2026-10-26): each payment, in date order, pays the interest of
 * the months up to its own still unpaid, oldest first, and what is over repays the principal. A month then reads what
 * of its interest was paid — in full on the day the money first reached it — and what is short, overdue once its day
 * has passed. Returns the months paid in full and what went to interest and to principal.
 */
function setInterestFirst(rows: PlanRow[], pays: readonly PlanPayment[], today: string): { paidCount: number; interest: number; principal: number } {
  // What the months ask, running total through each.
  const asked: number[] = []
  let sum = 0
  for (const r of rows) {
    sum = r2(sum + r.interest)
    asked.push(sum)
  }
  let interest = 0
  let principal = 0
  let upTo = 0
  let i = 0
  const principalIn: Record<string, number> = {}
  const steps: Array<{ interest: number; at: Reach }> = []
  for (const p of pays) {
    const ym = p.date.slice(0, 7)
    while (i < rows.length && rows[i].ym <= ym) upTo = asked[i++]
    const toInterest = r2(Math.min(p.amount, Math.max(0, upTo - interest)))
    interest = r2(interest + toInterest)
    const over = r2(p.amount - toInterest)
    if (over > EPS) {
      principal = r2(principal + over)
      principalIn[ym] = r2((principalIn[ym] ?? 0) + over)
    }
    if (toInterest > EPS) steps.push({ interest, at: { date: p.date, ref: p.ref } })
  }
  let paidCount = 0
  rows.forEach((r, n) => {
    const paid = r2(Math.min(r.interest, Math.max(0, interest - (n > 0 ? asked[n - 1] : 0))))
    r.paid = paid
    r.outstanding = r2(r.interest - paid)
    r.principal = principalIn[r.ym] ?? null
    r.remark = ''
    r.tone = ''
    if (r.interest <= EPS) {
      r.outstanding = 0
    } else if (r.outstanding <= EPS) {
      r.outstanding = 0
      r.tone = 'ledger'
      paidCount++
      const at = steps.find((s) => s.interest >= asked[n] - EPS)?.at ?? null
      r.remark = paidRemark(at)
      // The day the money that cleared it came — the calendar leaves out a month paid before its own (paidOn).
      if (at) r.paidOn = at.date
      else delete r.paidOn
    } else if (r.due < today) {
      r.tone = 'danger'
      r.remark = paid > EPS ? `Part paid ${figure(paid)} · short ${figure(r.outstanding)} · ${dayjs(today).diff(dayjs(r.due), 'day')} days` : overdue(today, r.due)
    } else if (paid > EPS) {
      r.tone = 'alert'
      r.remark = `Part paid ${figure(paid)} · short ${figure(r.outstanding)}`
    }
    const over = principalIn[r.ym]
    if (over) r.remark = r.remark ? `${r.remark} · principal ${money(over)}` : `Principal ${money(over)} repaid`
  })
  return { paidCount, interest, principal }
}

function compoundPlan(input: PlanInput, segments: TermsSegment[], pools: Pools, dueDay: number): RepaymentPlan {
  const { terms, today, status, isPrincipal } = input
  const { principalPays, interestPays, principalPaid, interestPaid } = pools
  const pending = status === 'pending_approval'
  const pays = [...principalPays, ...interestPays].sort((a, b) => a.date.localeCompare(b.date))
  const endYM = endMonth(input, pays)
  const nowYM = today.slice(0, 7)
  const rows: PlanRow[] = []
  const breaks: CompoundFacts['breaks'] = []
  let paidCount = 0
  // 利滚利 rolls from the terms' first compounding month (lib/treasury-terms compoundRoll — the Company Statement's):
  // compounding from day one, the original principal from the first month; flat before and compounding from X, the
  // flat months as their terms asked them — principal and interest, the payments before X set against them oldest
  // first, as an open plan sets them — and the roll from X on the principal still owed then (the segment's base). The
  // flat months' interest was paid apart: none of it is rolled in.
  const k = Math.max(0, segments.findIndex((s) => s.compounding))
  const rollYM = segments[k].fromYM
  const early = (p: PlanPayment) => p.date.slice(0, 7) < rollYM
  // No fixed term and paid along the way — a payment before its last month, not one sum that settled it: the money
  // goes on the oldest interest first (setInterestFirst), nothing rolled into the balance.
  const runPays = pays.filter((p) => !early(p))
  const latest = segments[segments.length - 1]
  const interestFirst = !pending && latest.compounding && !latest.months && runPays.some((p) => p.date.slice(0, 7) < endYM)
  let ym = segments[0].fromYM
  if (k > 0) {
    const flatP = principalPays.filter(early)
    const flatI = interestPays.filter(early)
    const paidP = r2(flatP.reduce((s, p) => s + p.amount, 0))
    const paidI = r2(flatI.reduce((s, p) => s + p.amount, 0))
    let poolP = paidP
    let poolI = paidI
    let cumP = 0
    let cumI = 0
    // Principal repaid before the first month is off the balance all the same (openPlan's rule).
    let principalSoFar = r2(flatP.filter((p) => p.date.slice(0, 7) < ym).reduce((s, p) => s + p.amount, 0))
    while (ym < rollYM && ym <= endYM && rows.length < 600) {
      const seg = segmentFor(segments, ym)
      if (ym === seg.fromYM || rows.length === 0) {
        const next = segments.find((s) => s.fromYM > ym)
        breaks.push({ no: rows.length + 1, ...termsBreak(seg, addMonthsYM(next ? next.fromYM : rollYM, -1), null) })
      }
      const scheduled = seg.months && (!seg.scheduledEndYM || ym <= seg.scheduledEndYM) ? principalDueIn(seg, ym) : 0
      const interest = seg.interestPerMonth
      const installment = r2(scheduled + interest)
      cumP = r2(cumP + scheduled)
      cumI = r2(cumI + interest)
      principalSoFar = r2(principalSoFar + flatP.filter((p) => p.date.slice(0, 7) === ym).reduce((s, p) => s + p.amount, 0))
      const due = dueOn(ym, dueDay)
      let outstanding = installment
      let paid = 0
      let remark = ''
      let tone: PlanTone = ''
      let paidOn: string | undefined
      if (!pending && installment > EPS) {
        const fullI = interest <= EPS || poolI >= interest - slack(interest)
        const fullP = scheduled <= EPS || poolP >= scheduled - slack(scheduled)
        paid = r2((fullI ? interest : Math.max(0, poolI)) + (fullP ? scheduled : Math.max(0, poolP)))
        poolI = Math.max(0, r2(poolI - interest))
        poolP = Math.max(0, r2(poolP - scheduled))
        outstanding = r2(Math.max(0, installment - paid))
        if (fullI && fullP) {
          outstanding = 0
          paid = installment
          tone = 'ledger'
          paidCount++
          const at = later(scheduled > EPS ? reach(flatP, Math.min(cumP, paidP)) : null, interest > EPS ? reach(flatI, Math.min(cumI, paidI)) : null)
          remark = paidRemark(at)
          paidOn = at?.date
        } else if (paid > slack(installment)) {
          tone = 'alert'
          remark = `Part paid ${money(paid)} · short ${money(outstanding)}`
        } else if (due < today) {
          tone = 'danger'
          remark = overdue(today, due)
        }
      } else if (installment <= EPS) {
        outstanding = 0
      }
      const balance = r2(Math.max(0, terms.principal - principalSoFar))
      rows.push({ no: rows.length + 1, ym, due, installment, principal: scheduled > EPS ? scheduled : null, interest, balance, outstanding, remark, tone, paid, toBalance: 0, ...(paidOn ? { paidOn } : {}) })
      ym = addMonthsYM(ym, 1)
    }
  }
  let balance = k > 0 ? segments[k].base : terms.principal
  // A one-off (一次还清, one instalment) keeps rolling as before: only instalments change how it reads.
  if (compoundsByInstalment(segments) && !pending) return termCompoundPlan(input, segments, pools, dueDay, { rows, breaks, paidCount, ym, base: balance, runPays })
  const runFrom = rows.length
  while (ym <= endYM && rows.length < 600) {
    const seg = segmentFor(segments, ym)
    if (segments.length > 1 && ym === seg.fromYM)
      breaks.push({ no: rows.length + 1, ...termsBreak(seg, ym, k > 0 && seg === segments[k] ? balance : null, interestFirst && seg === segments[k]) })
    const interest = r2(balance * seg.rate)
    const month = pays.filter((p) => p.date.slice(0, 7) === ym)
    const paid = r2(month.reduce((s, p) => s + p.amount, 0))
    const monthPrincipal = r2(month.filter((p) => isPrincipal(p.type)).reduce((s, p) => s + p.amount, 0))
    const due = dueOn(ym, dueDay)
    const last = month[month.length - 1] ?? null
    let outstanding = 0
    let toBalance = 0
    let remark = ''
    let tone: PlanTone = ''
    let paidOn: string | undefined
    if (interestFirst) {
      // Paid, short, overdue: once every month's interest is known (setInterestFirst, below).
    } else if (paid > 0 && paid >= interest - slack(interest)) {
      tone = 'ledger'
      paidCount++
      remark = paidRemark(last ? { date: last.date, ref: last.ref } : null)
      // A compounding month is paid by its own month's payments, so never before it.
      paidOn = last?.date
    } else if (ym === nowYM) {
      outstanding = r2(interest - paid)
      if (paid > EPS) {
        tone = 'alert'
        remark = `Part paid · short ${figure(outstanding)}`
      } else if (due < today && !pending) {
        tone = 'danger'
        remark = overdue(today, due)
      }
    } else if (!pending) {
      toBalance = r2(interest - paid)
      tone = 'alert'
      remark = `${paid > EPS ? 'Part paid' : 'Unpaid'} · ${figure(toBalance)} to balance`
    }
    balance = r2(Math.max(0, balance + interest - paid))
    rows.push({ no: rows.length + 1, ym, due, installment: interest, principal: monthPrincipal > 0 ? monthPrincipal : null, interest, balance, outstanding, remark, tone, paid, toBalance, ...(paidOn ? { paidOn } : {}) })
    if (balance <= PAID_UP) break
    ym = addMonthsYM(ym, 1)
  }
  // Rolled is still overdue (2026-12-09 — the user: "overdue now不是包括全部了吗？就是目前为此到期还没还的钱"): a month's
  // interest rolled into the balance compounds there all the same, and stays overdue till money comes in for it. Only the
  // last month can carry money here (paid along the way is interestFirst), and what it pays over its own interest clears
  // the rolled months oldest first; the balance paid up clears them all.
  // A one-off (一次还清, one instalment — "本金到期没还也要算进overdue"): its day asks the principal too, so that row's Due
  // is the principal and its interest, and the principal not paid by then is overdue with it; money over the months'
  // interest clears it after the rolled interest before it.
  if (!interestFirst && !pending) {
    const run = rows.slice(runFrom)
    const cleared = run.length > 0 && run[run.length - 1].balance <= PAID_UP
    const oneOff = latest.compounding && latest.months === 1 && latest.scheduledEndYM ? latest : null
    let spare = r2(run.reduce((s, r) => s + Math.max(0, (r.paid ?? 0) - r.interest), 0))
    for (const r of run) {
      const matures = !!oneOff && r.ym === oneOff.scheduledEndYM
      const rolled = r.toBalance ?? 0
      const principal = matures ? r2(oneOff!.base) : 0
      if (matures) {
        r.installment = r2(r.interest + principal)
        r.principal = principal
      }
      if (rolled + principal <= EPS) continue
      const metI = cleared ? rolled : Math.min(rolled, spare)
      spare = r2(spare - metI)
      const metP = cleared ? principal : Math.min(principal, spare)
      spare = r2(spare - metP)
      const unpaidI = r2(rolled - metI)
      const unpaidP = r2(principal - metP)
      if (unpaidP > EPS) {
        // The month's own interest, if not rolled, is already its outstanding (this month, or paid).
        r.outstanding = r2(r.outstanding + unpaidP)
        r.remark = r.remark ? `${r.remark} · principal ${figure(unpaidP)} due` : `Principal ${figure(unpaidP)} due`
      }
      if (unpaidI + unpaidP <= EPS || r.due >= today) continue
      r.outstanding = r2(r.outstanding + unpaidI)
      r.tone = 'danger'
      if (!r.remark.includes('Overdue')) r.remark = `${r.remark} · ${overdue(today, r.due)}`
    }
  }
  // Paid along the way: the principal and interest paid as the money was set — the months before the roll as recorded.
  let paidP = principalPaid
  let paidI = interestPaid
  if (interestFirst) {
    const set = setInterestFirst(rows.slice(runFrom), runPays, today)
    paidCount += set.paidCount
    paidP = r2(principalPays.filter(early).reduce((s, p) => s + p.amount, 0) + set.principal)
    paidI = r2(interestPays.filter(early).reduce((s, p) => s + p.amount, 0) + set.interest)
  }
  const added = rows.filter((r) => (r.toBalance ?? 0) > EPS)
  return summary('open', rows, null, paidCount, terms.principal, paidP, paidI, {
    breaks,
    owedNow: rows.length > 0 ? rows[rows.length - 1].balance : terms.principal,
    paidToDate: r2(principalPaid + interestPaid),
    addedToBalance: r2(added.reduce((s, r) => s + (r.toBalance ?? 0), 0)),
    addedFrom: added[0]?.ym ?? null,
    addedTo: added[added.length - 1]?.ym ?? null,
    interestFirst,
  })
}

/**
 * 利滚利 on a deal WITH a fixed term (2026-11-04, the user — 60,000 · 4% · 12 instalments): each instalment asks its
 * principal and the flat interest on what its terms started from ("无论换到怎样都是用60000*4%" — a principal repaid
 * never lowers it); whatever fell due and is still unpaid compounds at the rate the next month ("叠加利息"); past the
 * last instalment the rate runs on everything still owed. A payment counts as the type it was recorded as: interest
 * pays interest owed (the oldest first), principal pays principal; what is left of either pays the other, then the
 * principal not yet due. Minimum pay (`minPayFromYM`): a month whose flat interest came in is not late — its principal
 * still shows owed, and still compounds; a month short of it is late by what its flat interest is short.
 */
/** A deal that compounds by instalment — its latest terms compound over a fixed term of more than one (2026-11-04):
 *  its plan, not a rolled balance, gives its figures everywhere (the Repayment Schedule, the Company Statement). */
export function compoundsByInstalment(segments: readonly TermsSegment[]): boolean {
  const latest = segments[segments.length - 1]
  return !!latest && latest.compounding && (latest.months ?? 0) > 1
}

function termCompoundPlan(
  input: PlanInput,
  segments: TermsSegment[],
  pools: Pools,
  dueDay: number,
  from: { rows: PlanRow[]; breaks: CompoundFacts['breaks']; paidCount: number; ym: string; base: number; runPays: PlanPayment[] },
): RepaymentPlan {
  const { terms, today, isPrincipal, minPayFromYM } = input
  const { principalPaid, interestPaid } = pools
  const { rows, breaks } = from
  let { paidCount, ym } = from
  const endYM = endMonth(input, from.runPays)
  const pays = from.runPays.filter((p) => p.date <= today).sort((a, b) => a.date.localeCompare(b.date))
  const take = (owed: number, cash: number): [number, number] => {
    const t = Math.min(owed, cash)
    return [r2(owed - t), r2(cash - t)]
  }
  let pDue = 0
  let iOwed = 0
  let pLater = from.base
  let charged = 0
  let ahead: number | null = null
  let askedAhead = 0
  let k = 0
  const runFrom = rows.length
  // Each run row's own charges, for setting the money against them oldest first afterwards.
  const charges: Array<{ due: string; amount: number; flat: number; window: number; met: boolean | null; pOwed: number }> = []
  while (rows.length < 600) {
    const seg = segmentFor(segments, ym)
    const inTerm = !!seg.months && !!seg.scheduledEndYM && ym <= seg.scheduledEndYM
    const due = dueOn(ym, dueDay)
    if (!inTerm && (ym > endYM || r2(pDue + iOwed + pLater) <= PAID_UP)) break
    if (segments.length > 1 && ym === seg.fromYM) breaks.push({ no: rows.length + 1, ...termsBreak(seg, seg.scheduledEndYM ?? ym, null) })
    let cashI = 0
    let cashP = 0
    while (k < pays.length && pays[k].date <= due) {
      if (isPrincipal(pays[k].type)) cashP = r2(cashP + pays[k].amount)
      else cashI = r2(cashI + pays[k].amount)
      k++
    }
    const window = r2(cashI + cashP)
    const windowInterest = cashI
    ;[iOwed, cashI] = take(iOwed, cashI)
    ;[pDue, cashP] = take(pDue, cashP)
    const past = due <= today
    // What fell due before and is still unpaid compounds; past the term, everything still owed.
    const compound = past ? r2(seg.rate * (inTerm ? pDue + iOwed : pDue + iOwed + pLater)) : 0
    const flat = inTerm ? seg.interestPerMonth : 0
    const last = inTerm && ym === seg.scheduledEndYM && seg === segments[segments.length - 1]
    const principal = inTerm ? (last ? r2(pLater - askedAhead) : Math.min(r2(pLater - askedAhead), principalDueIn(seg, ym))) : 0
    const minPay = !!minPayFromYM && ym >= minPayFromYM && flat > EPS
    const interest = r2(flat + compound)
    if (!past) {
      // Not due yet: nothing is owed on it. Money already in clears what is still owed from before (the oldest
      // instalment first, "先clear 之前的installment"), the rest goes off the principal. Its balance is what is left
      // after it, paid as the terms ask.
      ;[pDue, cashI] = take(pDue, cashI)
      ;[iOwed, cashP] = take(iOwed, cashP)
      ;[pLater, cashP] = take(pLater, r2(cashP + cashI))
      ahead = r2(Math.max(0, (ahead ?? pDue + iOwed + pLater) - principal))
      askedAhead = r2(askedAhead + principal)
      charges.push({ due, amount: r2(principal + interest), flat, window: windowInterest, met: null, pOwed: pDue })
      rows.push({ no: rows.length + 1, ym, due, installment: r2(principal + interest), principal: principal > EPS ? principal : null, interest, balance: ahead, outstanding: 0, remark: '', tone: '', paid: window, toBalance: 0 })
      if (!inTerm) break
      ym = addMonthsYM(ym, 1)
      continue
    }
    if (!inTerm) {
      pDue = r2(pDue + pLater)
      pLater = 0
    }
    iOwed = r2(iOwed + flat + compound)
    charged = r2(charged + compound)
    ;[iOwed, cashI] = take(iOwed, cashI)
    pLater = r2(pLater - principal)
    pDue = r2(pDue + principal)
    ;[pDue, cashP] = take(pDue, cashP)
    ;[pLater, cashP] = take(pLater, cashP)
    ;[pDue, cashI] = take(pDue, cashI)
    ;[pLater, cashI] = take(pLater, cashI)
    ;[iOwed, cashP] = take(iOwed, cashP)
    charges.push({ due, amount: r2(principal + interest), flat, window: windowInterest, met: minPay && past ? windowInterest >= flat - slack(flat) : null, pOwed: pDue })
    rows.push({ no: rows.length + 1, ym, due, installment: r2(principal + interest), principal: principal > EPS ? principal : null, interest, balance: r2(pDue + iOwed + pLater), outstanding: 0, remark: '', tone: '', paid: window, toBalance: 0 })
    if (!inTerm && r2(pDue + iOwed + pLater) <= PAID_UP) break
    ym = addMonthsYM(ym, 1)
  }
  // The money set against the rows oldest first: what is unpaid on each, Paid, Part paid, Overdue.
  let pool = r2(pays.reduce((s, p) => s + p.amount, 0))
  charges.forEach((c, i) => {
    const r = rows[runFrom + i]
    const got = Math.min(pool, c.amount)
    pool = r2(pool - got)
    const unpaid = r2(c.amount - got)
    // What the money paid of this instalment — the oldest still unpaid first, whatever day it came.
    r.paid = r2(got)
    if (unpaid <= slack(c.amount)) {
      r.outstanding = 0
      r.tone = 'ledger'
      paidCount++
      const at = reach(pays, r2(charges.slice(0, i + 1).reduce((s, x) => s + x.amount, 0)))
      r.remark = paidRemark(at)
      if (at) r.paidOn = at.date
      return
    }
    // A past month is late by all of its instalment still unpaid — its principal, its interest and the compounding on
    // it (2026-12-02, the user: "overdue 包括compound interest的，而不是单单due的" · 做法 1) — minimum pay or not: a
    // month whose interest came in is late by its principal still owed ("要，算进去").
    r.outstanding = unpaid
    if (c.met === true && c.due < today) {
      r.tone = 'danger'
      r.remark = `Interest paid · short ${figure(unpaid)} · ${dayjs(today).diff(dayjs(c.due), 'day')} days`
      return
    }
    if (c.due < today) {
      r.tone = 'danger'
      r.remark = got > EPS ? `Part paid ${figure(got)} · short ${figure(unpaid)} · ${dayjs(today).diff(dayjs(c.due), 'day')} days` : overdue(today, c.due)
    } else if (got > EPS) {
      r.tone = 'alert'
      r.remark = `Part paid ${figure(got)} · short ${figure(unpaid)}`
    }
  })
  const termRows = rows.slice(runFrom).filter((r) => r.principal != null || r.interest > 0)
  // Owed today: money that came after the last day read still clears what is owed, oldest first.
  let rest = r2(pays.slice(k).filter((p) => p.date <= today).reduce((s, p) => s + p.amount, 0))
  ;[iOwed, rest] = take(iOwed, rest)
  ;[pDue, rest] = take(pDue, rest)
  ;[pLater, rest] = take(pLater, rest)
  const plan = summary('fixed', rows, termRows.length > 0 ? rows.length : null, paidCount, terms.principal, principalPaid, interestPaid, {
    breaks,
    owedNow: r2(pDue + iOwed + pLater),
    paidToDate: r2(principalPaid + interestPaid),
    addedToBalance: charged,
    addedFrom: null,
    addedTo: null,
    interestFirst: false,
  })
  return plan
}


/**
 * A repaid deal whose rest is waived (2026-11-27 — the user: "这几笔其实收完了，schedule 也别显示还欠" · "完全不显示"):
 * its schedule as paid — an instalment's unpaid part comes off its interest (then its principal) and the row reads
 * settled; one nothing came in on is not shown; nothing owed, nothing overdue. Display only: the interest in suspense
 * reads the plan itself (lib/iis).
 */
export function waivedPlan(plan: RepaymentPlan): RepaymentPlan {
  // Nothing left owed — nothing to waive: a 利滚利 deal paid off in one sum keeps its months rolled in and paid.
  if (plan.outstandingDue <= EPS) return plan
  const rows: PlanRow[] = []
  for (const r of plan.rows) {
    if (r.outstanding <= EPS) {
      // 利滚利: a month whose unpaid interest rolled into the balance — none of it is shown; what came in on it is.
      const rolled = r.toBalance ?? 0
      if (rolled > EPS && (r.paid ?? 0) <= EPS) continue
      rows.push(rolled > EPS ? { ...r, installment: r2(r.installment - rolled), interest: r2(Math.max(0, r.interest - rolled)), toBalance: 0, remark: 'Settled', tone: '' } : r)
      continue
    }
    const paid = r2(Math.max(0, r.installment - r.outstanding))
    // Nothing came in on it and no principal was repaid with it — not shown. (A month-by-month plan's row repaid the
    // principal beside its interest: its installment is the interest alone.)
    if (paid <= EPS && !((r.principal ?? 0) > EPS)) continue
    const fromInterest = Math.min(r.interest, r.outstanding)
    const fromPrincipal = r2(r.outstanding - fromInterest)
    rows.push({
      ...r,
      installment: paid,
      interest: r2(r.interest - fromInterest),
      principal: r.principal == null ? null : r2(Math.max(0, r.principal - fromPrincipal)),
      outstanding: 0,
      remark: 'Settled',
      tone: '',
      late: false,
    })
  }
  return {
    ...plan,
    rows,
    paidCount: rows.length,
    outstandingDue: 0,
    overdue: 0,
    overdueSince: null,
    overdueDays: 0,
    totalInterest: r2(rows.reduce((t, r) => t + r.interest, 0)),
    compound: plan.compound ? { ...plan.compound, owedNow: 0, addedToBalance: 0, addedFrom: null, addedTo: null } : null,
  }
}
