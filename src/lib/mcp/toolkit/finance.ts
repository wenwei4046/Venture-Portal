import { can } from '@/lib/permissions'
import { reportsCompanyWide } from '@/lib/surfaces'
import type { User } from '@/types'
import { ToolProblem, month, optionalMonth, text, tool, type PortalTool, type ToolContext } from '../tool'
import { onPortal, r2, statementOf } from './shape'

/** Finance's pages as tools (2026-12-25): each runs its page's own reader. */

/** The statements' own gate: Reports for the whole company. */
const readsStatements = (user: User) => can(user, 'dept_reports') && reportsCompanyWide(user)
const readsReports = (user: User) => can(user, 'reports') && reportsCompanyWide(user)

const DEPARTMENT = text('One department, by name: Marketing, HR, Finance, Director, Venture (Office), Revenue Department … The whole company, consolidated, when left out.')

/** The segment a department's name stands for; '' = all of them. */
export async function segmentOf(name: string | undefined): Promise<{ value: string; label: string }> {
  const [{ REPORT_SEGMENTS }, { extraReportSegments, primedRegistryRows }] = await Promise.all([
    import('@/app/(portal)/reports/_components/report-segments'),
    import('@/lib/dept-registry'),
  ])
  const all = [...REPORT_SEGMENTS, ...extraReportSegments(primedRegistryRows())]
  if (!name) return { value: '', label: 'All departments (consolidated)' }
  const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
  const wanted = plain(name)
  const found = all.filter(s => s.value).find(s => plain(s.label) === wanted || plain(s.value) === wanted)
    ?? all.filter(s => s.value).find(s => plain(s.label).startsWith(wanted) || wanted.startsWith(plain(s.label)))
  if (!found) throw new ToolProblem(`There is no department ${name}. It is one of ${all.filter(s => s.value).map(s => s.label).join(', ')}.`)
  return { value: found.value, label: found.label }
}

/** The reads of the portal's statements want the server client; inside a tool that is this person's session. */
async function session() {
  const { createClient } = await import('@/lib/supabase/server')
  return createClient()
}

const STATEMENT = { month: month(), compare_with: optionalMonth('Another month to put beside it, YYYY-MM.'), department: DEPARTMENT }
const statementLinks = (ctx: ToolContext, path: string, a: { month: string; compare_with: string | undefined }, segment: string) =>
  onPortal(ctx, path, { period: a.month, compare: a.compare_with, segment }, {})

export const FINANCE: readonly PortalTool[] = [
  tool({
    name: 'profit_and_loss',
    title: 'Profit & Loss',
    area: 'Finance',
    about: 'The Profit & Loss of a month from the general ledger: revenue, cost, other income and expenses account by account, gross profit and net profit — for the whole company or one department, beside another month if asked.',
    also: 'pnl income statement net profit loss expenses margin',
    pages: ['/reports/income-statement'],
    may: readsStatements,
    input: STATEMENT,
    async run(a, ctx) {
      const [{ readPnlStatement }, segment, supabase] = await Promise.all([import('@/app/(portal)/reports/_lib/statement-reads'), segmentOf(a.department), session()])
      const { pnl, blocks } = await readPnlStatement(supabase, ctx.user, { period: a.month, compare: a.compare_with ?? '', segment: segment.value })
      const both = !!a.compare_with
      return {
        statement: 'Profit & Loss', month: a.month, ...(both ? { compared_with_month: a.compare_with } : {}), department: segment.label,
        revenue: r2(pnl.revenue.current), gross_profit: r2(pnl.grossProfit.current), expenses: r2(pnl.expense.current), net_profit: r2(pnl.netIncome.current),
        lines: statementOf(blocks, both),
        ...statementLinks(ctx, '/reports/income-statement', a, segment.value),
      }
    },
  }),
  tool({
    name: 'cash_flow',
    title: 'Cash Flow',
    area: 'Finance',
    about: 'The Cash Flow of a month, direct method: opening cash, money in and money out by account, the net change and closing cash — for the whole company or one department, beside another month if asked.',
    also: 'cashflow money in out bank balance opening closing',
    pages: ['/reports/cash-flow'],
    may: readsStatements,
    input: STATEMENT,
    async run(a, ctx) {
      const [{ readCashFlowStatement }, segment, supabase] = await Promise.all([import('@/app/(portal)/reports/_lib/statement-reads'), segmentOf(a.department), session()])
      const { cf, blocks } = await readCashFlowStatement(supabase, ctx.user, { period: a.month, compare: a.compare_with ?? '', segment: segment.value })
      const both = !!a.compare_with
      return {
        statement: 'Cash Flow', month: a.month, ...(both ? { compared_with_month: a.compare_with } : {}), department: segment.label,
        opening_cash: r2(cf.openingCash.current), money_in: r2(cf.inflow.current), money_out: r2(cf.outflow.current), net_change: r2(cf.netChange.current), closing_cash: r2(cf.closingCash.current),
        lines: statementOf(blocks, both),
        ...statementLinks(ctx, '/reports/cash-flow', a, segment.value),
      }
    },
  }),
  tool({
    name: 'balance_sheet',
    title: 'Balance Sheet',
    area: 'Finance',
    about: 'The Balance Sheet as at the end of a month (or today, for this month): assets, liabilities and equity account by account, with the totals. One department alone is not expected to balance.',
    also: 'assets liabilities equity',
    pages: ['/reports/balance-sheet'],
    may: readsReports,
    input: STATEMENT,
    async run(a, ctx) {
      const [{ readBalanceSheet }, segment, supabase] = await Promise.all([import('@/app/(portal)/reports/_lib/statement-reads'), segmentOf(a.department), session()])
      const { bs, blocks } = await readBalanceSheet(supabase, ctx.user, { period: a.month, compare: a.compare_with ?? '', segment: segment.value })
      const both = !!a.compare_with
      return {
        statement: 'Balance Sheet', as_at_end_of: a.month, ...(both ? { compared_with_month: a.compare_with } : {}), department: segment.label,
        total_assets: r2(bs.totalAssets.current), total_liabilities: r2(bs.liabilities.current), total_liabilities_and_equity: r2(bs.totalLiabEquity.current),
        lines: statementOf(blocks, both),
        ...statementLinks(ctx, '/reports/balance-sheet', a, segment.value),
      }
    },
  }),
]
