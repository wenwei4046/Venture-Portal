import { scheduleList, type ListDeal, type ListRow } from '@/lib/schedule-list'
import type { CompoundRow, MinInterestRow, NoTermRow, SchedRow } from '../_components/ScheduleView'
import type { RepaymentSchedule } from './schedule-data'

// What the Repayment Schedule works out of its month (schedule-data): the cards' figures, and each side as a list. The
// page and the AI connector's repayment_schedule (lib/mcp/toolkit/finance.ts) say the same.

function r2(n: number): number {
  return Math.round(n * 100) / 100
}

/** The cards: the month's scheduled cash, what is done, what is short. */
export function monthFigures({ collectRows, repayRows, events, today }: Pick<RepaymentSchedule, 'collectRows' | 'repayRows' | 'events' | 'today'>) {
  const sumDue = (rows: SchedRow[]) => r2(rows.reduce((t, r) => t + r.totalDue, 0))
  const toCollect = sumDue(collectRows)
  const toPay = sumDue(repayRows)
  const collected = sumDue(collectRows.filter((r) => r.done))
  const paid = sumDue(repayRows.filter((r) => r.done))
  const shortOf = (kind: 'collect' | 'pay') =>
    r2(events.filter((e) => e.kind === kind && e.date <= today && (e.status === 'overdue' || e.status === 'partial')).reduce((t, e) => t + e.outstanding, 0))
  const shortCollect = shortOf('collect')
  const shortPay = shortOf('pay')
  const netMonth = r2(toCollect - toPay)
  return { toCollect, toPay, collected, paid, shortCollect, shortPay, netMonth }
}

/**
 * We collect / We pay a month at a time (2026-11-04): one row an instalment, read off the calendar's entries; a
 * compounding or no-fixed-term deal whose plan has no row this month stands on the month's last day.
 */
export function monthLists(s: RepaymentSchedule): { collectList: ListRow[]; payList: ListRow[] } {
  const listOf = (
    kind: 'collect' | 'pay',
    rowsBy: { rows: SchedRow[]; min: MinInterestRow[]; compound: CompoundRow[]; noTerm: NoTermRow[] },
  ) => {
    const deals = new Map<string, ListDeal>()
    for (const r of [...rowsBy.min, ...rowsBy.compound, ...rowsBy.noTerm]) deals.set(r.key, { counterparty: r.counterparty, detail: r.detail, source: 'source' in r ? r.source : null })
    for (const r of rowsBy.rows) deals.set(r.key, { counterparty: r.counterparty, detail: r.detail, source: r.source ?? null, pending: r.pending })
    return scheduleList({
      entries: [...s.arrears, ...s.events].filter((e) => e.kind === kind),
      deals,
      compounding: new Set(rowsBy.compound.map((r) => r.key)),
      extras: [
        ...rowsBy.compound.map((r) => ({ id: r.key, interest: r.thisMonthInterest, received: r.received ?? 0 })),
        ...rowsBy.noTerm.map((r) => ({ id: r.key, interest: r.monthlyInterest, received: r.received ?? 0 })),
      ],
      month: s.currentYM,
      today: s.today,
    })
  }
  return {
    collectList: listOf('collect', { rows: s.collectRows, min: s.collectMin, compound: s.collectCompound, noTerm: s.collectNoTerm }),
    payList: listOf('pay', { rows: s.repayRows, min: s.repayMin, compound: s.repayCompound, noTerm: s.repayNoTerm }),
  }
}
