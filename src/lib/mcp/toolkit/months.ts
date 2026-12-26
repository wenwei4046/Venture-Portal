import type { MatrixColumn, MatrixRow } from '@/lib/monthly-matrix'
import type { monthlyCashFlowOf, monthlyPnlOf } from '@/lib/monthly-statements'
import type { ReportRange } from '@/lib/report-range'
import { ToolProblem, choice, month, optionalMonth } from '../tool'
import { r2 } from './shape'

/** The month-by-month statements as answers: Reports', a department's under Dept Pool, and Marketing's own Pool. */

const CJK = /[\u3400-\u9fff]/
/** Some of the reports' own labels say a thing twice, "流入合计 · Total money in": the English half. */
export function english(label: string): string {
  if (!CJK.test(label)) return label
  const parts = label.replace(/\s*\([^)]*\)/g, m => (CJK.test(m) ? '' : m)).split(' · ').filter(p => p.trim() && !CJK.test(p))
  return parts.length ? parts.join(' · ') : label
}

interface MatrixLine { code?: string; account?: string; total: number; by_month: Record<string, number>; of_which?: MatrixLine[] }

/**
 * Money in and money out come to the net change, to the cent. Once, on a busy PC, a month came back with another month's
 * net beside its own receipts and payments (2026-12-26, never seen again): figures that do not add up are not given.
 */
export function addsUp(moneyIn: readonly number[], moneyOut: readonly number[], net: readonly number[]): void {
  if (net.some((n, i) => Math.abs((moneyIn[i] ?? 0) + (moneyOut[i] ?? 0) - n) > 0.05)) throw new ToolProblem('These figures did not add up, so they are kept back. Ask once more.')
}

/** A month-by-month report in the page's own order: its sections with their accounts, and the totals between them. A month with nothing in it is left out. */
export async function matrixOf(data: { columns: MatrixColumn[] }, rows: MatrixRow[], from: string) {
  const [{ sliceMatrixMonths }, { sheetFromMatrix }] = await Promise.all([import('@/lib/monthly-matrix'), import('@/lib/report-sheet')])
  const cut = sliceMatrixMonths(data.columns, rows, from)
  const months = cut.columns.slice(1).map(c => c.key)
  const figures = (values: readonly number[]) => ({
    total: r2(values[0] ?? 0),
    by_month: Object.fromEntries(months.map((m, i) => [m, r2(values[i + 1] ?? 0)] as const).filter(([, v]) => v !== 0).reverse()),
  })
  const lines: object[] = []
  let block: { section: string; accounts: MatrixLine[] } | null = null
  let open: MatrixLine[] = []
  for (const r of sheetFromMatrix(cut.rows)) {
    if (r.kind === 'title') {
      block = { section: english(r.label), accounts: [] }
      open = []
    } else if (r.kind === 'total') {
      lines.push(block ? { section: block.section, ...figures(r.values), accounts: block.accounts } : { total_line: english(r.label), ...figures(r.values) })
      block = null
    } else if (r.values.some(v => Math.abs(v) >= 0.005)) {
      const line: MatrixLine = { ...(r.code ? { code: r.code } : {}), account: english(r.code && r.label.startsWith(`${r.code} `) ? r.label.slice(r.code.length + 1) : r.label), ...figures(r.values) }
      const parent = r.depth > 1 ? open[r.depth - 2] : undefined
      if (parent) (parent.of_which ??= []).push(line)
      else (block?.accounts ?? lines).push(line)
      open = [...open.slice(0, r.depth - 1), line]
    }
  }
  const pick = (values: number[], key = 'flow') => figures(sliceMatrixMonths(data.columns, [{ key, values }], from).rows[0].values)
  return { lines, pick }
}

// ── One department's statement ───────────────────────────────────────────────

/** What a department's page asks for: which of the two, and its months, which may run back across the financial year. */
export const STATEMENT_MONTHS = {
  statement: choice('Which of the two.', ['cash_flow', 'profit_and_loss'], 'cash_flow'),
  from: optionalMonth('First month, YYYY-MM, up to eleven months before the last. The financial year’s first month when left out.'),
  to: month('Last month, YYYY-MM. This month when left out.'),
} as const

/** …as the page reads its address: `kept` is what its links carry, `args` what its figures are worked out by. */
export async function statementMonths(a: { statement: 'cash_flow' | 'profit_and_loss'; from: string | undefined; to: string }, nowYM: string) {
  const [{ statementPeriod }, { crossYearFromChoices }] = await Promise.all([import('@/lib/dept-statements'), import('@/lib/report-range')])
  const choices = crossYearFromChoices(a.to)
  if (a.from && !choices.includes(a.from)) throw new ToolProblem(`from is a month between ${choices[0]} and ${a.to}.`)
  const { view, range, kept } = statementPeriod({ view: a.statement === 'profit_and_loss' ? 'pnl' : 'cash-flow', period: a.to, from: a.from }, nowYM)
  return { view, range, kept, args: { year: range.year, throughMonth: range.throughMonth, consolidated: false, ...(range.buildFrom ? { from: range.buildFrom } : {}) } }
}

export async function pnlAnswer({ data, rows }: ReturnType<typeof monthlyPnlOf>, range: Pick<ReportRange, 'from' | 'to'>) {
  const { lines, pick } = await matrixOf(data, rows, range.from)
  const net = rows.find(r => r.key === 'NET_INCOME')?.values
  return { statement: 'Profit & Loss by month', from: range.from, to: range.to, revenue: pick(data.salesByColumn), ...(net ? { net_profit: pick(net) } : {}), lines }
}

export async function cashFlowAnswer({ data, rows }: ReturnType<typeof monthlyCashFlowOf>, range: Pick<ReportRange, 'from' | 'to'>) {
  addsUp(data.inflowTotalByCol, data.outflowTotalByCol, data.netChangeByCol)
  const { lines, pick } = await matrixOf(data, rows, range.from)
  return {
    statement: 'Cash Flow by month', from: range.from, to: range.to,
    opening_cash: pick(data.openingByCol, 'OPENING_CASH').total, money_in: pick(data.inflowTotalByCol).total, money_out: pick(data.outflowTotalByCol).total,
    net_change: pick(data.netChangeByCol).total, closing_cash: pick(data.closingByCol, 'CLOSING_CASH').total, lines,
  }
}
