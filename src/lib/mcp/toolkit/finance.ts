import type { SupabaseClient } from '@supabase/supabase-js'
import type { HubBatchMember, HubCardKey } from '@/app/(portal)/payments/_lib/hub-ledger'
import type { ReconSessionRow } from '@/app/(portal)/reconciliation/_lib/recon-read'
import { canSeeApprovals } from '@/lib/approval-domains'
import type { Ledger, LedgerLine } from '@/lib/cfo-reports'
import type { SegAmounts } from '@/lib/daily-bank'
import type { DeptPoolAccrual } from '@/lib/dept-pool-accrual'
import type { ListingRow } from '@/lib/fixed-assets'
import type { FundCardKey, FundRecord } from '@/lib/fund-hub'
import type { ReportBlock } from '@/lib/gl-report-blocks'
import type { DayAgingBuckets } from '@/lib/loan-aging'
import type { MonitorSide, OutstandingRow } from '@/lib/loan-monitor'
import type { MatrixColumn, MatrixRow } from '@/lib/monthly-matrix'
import { can } from '@/lib/permissions'
import { canDo, type FunctionKey } from '@/lib/permission-actions'
import type { ReconReportItem } from '@/lib/recon-report'
import type { RepaymentPlan } from '@/lib/repayment-plan'
import type { ReportRange } from '@/lib/report-range'
import { canSeePayrollPayouts, listsPayrollByPerson } from '@/lib/roles'
import type { ListRow } from '@/lib/schedule-list'
import { overviewFor, readsEveryPool, reportsCompanyWide } from '@/lib/surfaces'
import type { TermsSegment } from '@/lib/treasury-terms'
import type { User } from '@/types'
import { ToolProblem, choice, day, flag, listTool, month, needText, optionalDay, optionalMonth, text, tool, type PortalTool, type ToolContext } from '../tool'
import { finds, onPortal, r2, said, statementOf, sum } from './shape'

/** Finance's pages as tools (2026-12-25): each runs its page's own reader. */

// ── Who ─────────────────────────────────────────────────────────────────────

/** The statements' own gate: Reports for the whole company. */
const readsStatements = (user: User) => can(user, 'dept_reports') && reportsCompanyWide(user)
const readsReports = (user: User) => can(user, 'reports') && reportsCompanyWide(user)
const treasury = (user: User) => can(user, 'treasury')
const billing = (user: User) => can(user, 'billing')
const books = (user: User) => can(user, 'reconciliation')
const everyPool = (user: User) => can(user, 'dept_pool') && readsEveryPool(user)

// ── What the answers share ──────────────────────────────────────────────────

const DEPARTMENT = text('One department, by name: Marketing, HR, Finance, Director, Venture (Office), Revenue Department … The whole company, consolidated, when left out.')
const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

/** The reads of the portal's statements want the server client; inside a tool that is this person's session. */
async function session() {
  const { createClient } = await import('@/lib/supabase/server')
  return createClient()
}

/** The segments there are, a department added since the first ones too: the registry is filled as a session opens. */
async function segments() {
  const [{ REPORT_SEGMENTS }, { extraReportSegments, primedRegistryRows }] = await Promise.all([
    import('@/app/(portal)/reports/_components/report-segments'),
    import('@/lib/dept-registry'),
    session(),
  ])
  return [...REPORT_SEGMENTS, ...extraReportSegments(primedRegistryRows())]
}

/** The segment a department's name stands for; '' = all of them. */
export async function segmentOf(name: string | undefined): Promise<{ value: string; label: string }> {
  if (!name) return { value: '', label: 'All departments (consolidated)' }
  const all = (await segments()).filter(s => s.value)
  const wanted = plain(name)
  const found = all.find(s => plain(s.label) === wanted || plain(s.value) === wanted) ?? all.find(s => plain(s.label).startsWith(wanted) || wanted.startsWith(plain(s.label)))
  if (!found) throw new ToolProblem(`There is no department ${name}. It is one of ${all.map(s => s.label).join(', ')}.`)
  return { value: found.value, label: found.label }
}

/** A segment as the pages name it: the treasury's is Venture's. */
const segmentName = (all: ReadonlyArray<{ value: string; label: string }>, segment: string | null) => all.find(s => s.value && s.value === (segment === 'treasury' ? 'corporate' : segment))?.label ?? segment

const CJK = /[\u3400-\u9fff]/
/** Some of the reports' own labels say a thing twice, "流入合计 · Total money in": the English half. */
function english(label: string): string {
  if (!CJK.test(label)) return label
  const parts = label.replace(/\s*\([^)]*\)/g, m => (CJK.test(m) ? '' : m)).split(' · ').filter(p => p.trim() && !CJK.test(p))
  return parts.length ? parts.join(' · ') : label
}

const PERIOD = { month: optionalMonth('A whole month, YYYY-MM.'), from: optionalDay('Or from this day, YYYY-MM-DD.'), to: optionalDay('To this day, YYYY-MM-DD.') }
const lastDay = (ym: string) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).toISOString().slice(0, 10)
/** The days asked for: a month, or from and to; what is left out is `otherwise`'s. */
function periodOf<T extends string | undefined>(a: { month: string | undefined; from: string | undefined; to: string | undefined }, otherwise: { from: T; to: T }): { from: string | T; to: string | T } {
  const days: { from: string | T; to: string | T } = a.month ? { from: `${a.month}-01`, to: lastDay(a.month) } : { from: a.from ?? otherwise.from, to: a.to ?? otherwise.to }
  if (days.from && days.to && days.from > days.to) throw new ToolProblem(`from (${days.from}) is after to (${days.to}).`)
  return days
}

/** A monthly rate, 0.0125 = 1.25 (%). */
const percent = (rate: number) => Math.round(rate * 100_000) / 1000

/** The deals name a company by its short code, "CAR": its full name. */
async function fullNames(): Promise<(label: string) => string> {
  const { data } = await (await session()).from('companies').select('name, short_code')
  const byCode = new Map((data ?? []).map(c => [c.short_code, c.name]))
  return label => byCode.get(label) ?? label
}

/** The one meant by a name: spelled so, or the only one that holds the words. The first of its names is the one said. */
function theOne<T>(all: readonly T[], asked: string, namesOf: (row: T) => readonly string[], what: string): T {
  const wanted = plain(asked)
  const exact = all.filter(row => namesOf(row).some(n => plain(n) === wanted))
  const found = exact.length ? exact : all.filter(row => finds(asked, ...namesOf(row)))
  if (found.length === 1) return found[0]
  const some = (found.length ? found : all).slice(0, 25).map(row => namesOf(row)[0]).join(', ')
  throw new ToolProblem(found.length ? `Which ${what}: ${some}?` : `There is no ${what} called ${asked}. There is ${some || 'none'}.`)
}

/** The accounts a code or a name stands for. */
function accountsNamed<T extends { code: string; name: string }>(chart: readonly T[], asked: string): T[] {
  const wanted = plain(asked)
  const exact = chart.filter(c => c.code === asked || plain(c.name) === wanted || plain(`${c.code}${c.name}`) === wanted)
  const found = exact.length ? exact : chart.filter(c => finds(asked, c.code, c.name))
  if (!found.length) throw new ToolProblem(`No account in use is called ${asked}. gl_accounts lists them.`)
  return found
}

/** The page's files, for whoever may take them out: its export route asks the same. */
const filesFor = (user: User, fn: FunctionKey, params: Readonly<Record<string, string | undefined>> = {}) => (canDo(user, fn, 'export') ? { params } : undefined)

const STATEMENT = { month: month(), compare_with: optionalMonth('Another month to put beside it, YYYY-MM.'), department: DEPARTMENT }
const statementLinks = (ctx: ToolContext, path: string, a: { month: string; compare_with: string | undefined }, segment: string, fn: FunctionKey = 'reports') =>
  onPortal(ctx, path, { period: a.month, compare: a.compare_with, segment }, filesFor(ctx.user, fn))
const englishBlocks = (blocks: readonly ReportBlock[]): ReportBlock[] =>
  blocks.map(b => (b.kind === 'section' ? { ...b, section: { ...b.section, label: english(b.section.label) } } : { ...b, row: { ...b.row, label: english(b.row.label) } }))

// ── The month-by-month reports ──────────────────────────────────────────────

const MONTHS = {
  from: optionalMonth('First month, YYYY-MM, in the same financial year (July to June) as the last. The first month of that year when left out.'),
  to: month('Last month, YYYY-MM. This month when left out.'),
  department: DEPARTMENT,
}

async function rangeOf(a: { from: string | undefined; to: string }, nowYM: string): Promise<ReportRange> {
  const [{ reportRange }, { fyLabel, fyStartOf }] = await Promise.all([import('@/lib/report-range'), import('@/lib/fiscal-year')])
  if (a.from && (a.from > a.to || a.from < fyStartOf(a.to))) {
    throw new ToolProblem(`This report keeps to one financial year. Up to ${a.to} (${fyLabel(a.to)}) from is a month between ${fyStartOf(a.to)} and ${a.to}; ask for an earlier year on its own.`)
  }
  return reportRange({ from: a.from, period: a.to }, nowYM)
}

const monthlyLinks = (ctx: ToolContext, path: string, range: ReportRange, segment: string) =>
  onPortal(ctx, path, { period: range.to, from: range.wholeYear ? undefined : range.from, segment }, filesFor(ctx.user, 'dept_reports'))

interface MatrixLine { code?: string; account?: string; total: number; by_month: Record<string, number>; of_which?: MatrixLine[] }

/** A month-by-month report in the page's own order: its sections with their accounts, and the totals between them. A month with nothing in it is left out. */
/**
 * Money in and money out come to the net change, to the cent. Once, on a busy PC, a month came back with another month's
 * net beside its own receipts and payments (2026-12-26, never seen again): figures that do not add up are not given.
 */
export function addsUp(moneyIn: readonly number[], moneyOut: readonly number[], net: readonly number[]): void {
  if (net.some((n, i) => Math.abs((moneyIn[i] ?? 0) + (moneyOut[i] ?? 0) - n) > 0.05)) throw new ToolProblem('These figures did not add up, so they are kept back. Ask once more.')
}

async function matrixOf(data: { columns: MatrixColumn[] }, rows: MatrixRow[], from: string) {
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

// ── Vouchers ────────────────────────────────────────────────────────────────

/** Payments and Receipt list alike: the ledger's one side, a payroll batch folded, a salary's payee only where the reader sees payroll by person. */
async function vouchersOf(a: { status: HubCardKey; search: string | undefined; month: string | undefined; from: string | undefined; to: string | undefined }, ctx: ToolContext, side: 'debit' | 'credit') {
  const [{ loadHubLedger, statusWord }, supabase] = await Promise.all([import('@/app/(portal)/payments/_lib/hub-ledger'), session()])
  const ledger = await loadHubLedger(supabase as unknown as SupabaseClient, ctx.user, side, {}, { payInto: false })
  const days = periodOf(a, { from: undefined, to: undefined })
  const inDays = (date: string) => (!days.from || date >= days.from) && (!days.to || date <= days.to)
  const membersHit = (batch: string | null) => (a.search ? (ledger.batches.find(b => b.key === batch)?.members ?? []).filter(m => finds(a.search, m.who, m.no)) : [])
  const part = (m: HubBatchMember) => ({ [m.id ? 'person' : 'department']: m.who, number: m.no, amount: r2(m.amount), status: statusWord(m.status) })
  const word = (status: string) => statusWord(status, ledger.receipts)
  const outside = ledger.receipts ? 'outside_a_receipt' : 'outside_a_voucher'
  const batches = ledger.batches.filter(b => inDays(b.latest) && (finds(a.search, b.name, b.statusText) || membersHit(b.key).length > 0))
  const rows: Array<Record<string, unknown> & { amount?: number; status?: string }> = a.status === 'payroll'
    ? batches.map(b => ({ batch: b.name, date: b.latest, vouchers: b.count, amount: r2(b.total), status: b.statusText, ...(batches.length <= 3 ? { parts: b.members.map(part) } : { parts: 'Name one batch in search for its parts.' }) }))
    : ledger.rows
        .filter(r => r.cards.includes(a.status) && inDays(r.date) && (finds(a.search, r.no, r.name, r.desc, r.cat, r.pool) || membersHit(r.batch).length > 0))
        .map(r => said({
          number: r.no, date: r.date, [ledger.receipts ? 'from' : 'payee']: r.name, what: r.desc, category: english(r.cat.replace('还款', 'Repayment')), pool: poolsOnce(r.pool), bank: r.bank,
          status: word(r.status), amount: r2(r.amount), vouchers: r.kind === 'batch' ? r.items : null, [outside]: r.kind === 'extra' || null, parts_found: membersHit(r.batch).map(part),
        }))
  const page = ledger.receipts ? '/receipts' : '/payments'
  const wholeCard = !days.from && !days.to
  return {
    // Receipt's headline counts the receipts alone; its list the loans repaid and the funds in as well.
    this_month: { month: ctx.month, [ledger.receipts ? 'received_on_receipts' : 'paid']: r2(ledger.hero.amount) },
    all_time: Object.fromEntries(ledger.cards.map(c => [c.key === 'payroll' ? 'payroll_batches' : c.key, said({ count: c.count, [outside]: c.other || null, amount: r2(c.amount) })])),
    listed: { count: rows.length, amount: sum(rows, r => r.amount), by_status: Object.fromEntries([...new Set(rows.map(r => String(r.status)))].map(st => [st, sum(rows.filter(r => r.status === st), r => r.amount)])) },
    ...onPortal(ctx, page, { status: a.status === 'all' ? undefined : a.status, q: a.search }, wholeCard && canDo(ctx.user, 'treasury', 'export') ? { path: '/payments/export', params: { direction: side } } : undefined),
    rows,
  }
}

/** "Marketing + Marketing" is one pool; "dept pool revenue department" its key said aloud. */
const poolsOnce = (label: string | null) => (!label || label === '—' ? null : [...new Set(label.split(' + '))].map(p => p.replace(/^dept pool (.+)$/, (_, d: string) => `${d.replace(/\b[a-z]/g, c => c.toUpperCase())} pool`)).join(' + '))

/** The record a number names: spelled so, or the only one that ends or holds it. */
async function numbered(asked: string, what: string, find: (like: string) => PromiseLike<{ data: Array<{ id: string; number: string | null }> | null }>): Promise<string> {
  const { data } = await find(`%${asked.replace(/[%_\\]/g, c => `\\${c}`)}%`)
  const found = data ?? []
  const one = found.find(f => f.number?.toLowerCase() === asked.toLowerCase()) ?? (found.length === 1 ? found[0] : undefined)
  if (one) return one.id
  throw new ToolProblem(found.length ? `Which ${what}: ${found.map(f => f.number).join(', ')}?` : `There is no ${what} ${asked}.`)
}

interface TreasurySummary {
  error?: string
  hv_fund_balance?: number
  total_pool?: number
  loans_outstanding?: number
  billing_float?: number
  weighted_cost_rate?: number
  current_base_rate?: number
  monthly_interest_income?: number
  monthly_interest_expense?: number
  net_interest_income?: number
  pool_breakdown?: { dept_pool: number; fund_sources: number }
  subsidiaries?: Array<{ id: string; name: string; loans_outstanding: number; savings_deposited: number; net_position: number }>
}

// ── Loans and funds ─────────────────────────────────────────────────────────

const DEAL = (list: string, words: string) => `The deal: its id from ${list}, or words that single it out — ${words}.`

/** Fund OUT's or Fund IN's list, with its cards' figures. */
function dealsOf(records: FundRecord[], hub: typeof import('@/lib/fund-hub'), a: { show: FundCardKey; search: string | undefined }, ctx: ToolContext, side: 'out' | 'in') {
  // "active" is Fund OUT's own card; on Fund IN it is what is still owed, a matured fund too.
  const on = (r: FundRecord) => (side === 'in' && a.show === 'active' ? r.status === 'active' || r.status === 'matured' : hub.onFundCard(r, a.show))
  const rows = records.filter(r => on(r) && finds(a.search, r.party, r.typeLabel, r.notes, r.fundingSource, hub.fundStatus(r).text))
  const owed = (of: FundRecord[]) => sum(of, r => r.outstanding)
  return {
    this_month: { month: ctx.month, [side === 'out' ? 'went_out' : 'came_in']: hub.movedInMonth(records, ctx.month) }, still_owed: owed(records),
    cards: Object.fromEntries((side === 'out' ? hub.OUT_CARDS : hub.IN_CARDS).map(k => [k, (({ count, amount }) => ({ count, amount }))(hub.fundCard(records, k))])),
    listed: { count: rows.length, amount: sum(rows, hub.fundAmountOf), still_owed: owed(rows) },
    ...onPortal(ctx, side === 'out' ? '/fund-out' : '/fund-in', { status: a.show === 'all' || (side === 'in' && a.show === 'active') ? undefined : a.show }),
    rows: rows.map(r => said({
      party: r.party, kind: side === 'in' ? r.typeLabel : null, status: hub.fundStatus(r).text, amount: r2(r.amount), still_owed: r.outstanding === null ? null : r2(r.outstanding), rate_percent_a_month: percent(r.rate), months: r.months ?? 'no fixed term', compounding: r.compound || null,
      date: r.date, matures: r.maturity, overdue: r.overdue ? overdueWords(r.overdue) : null, capital_from: r.fundingSource, bank: r.bank?.name, terms: r.notes, id: r.id,
    })),
  }
}

const overdueWords = (o: { amount: number; since: string; days: number }) => ({ amount: r2(o.amount), since: o.since, days: o.days })

/** The deal somebody means: its id, or the one its words single out — the live one when only one of them is. */
async function dealNamed(asked: string, all: () => Promise<FundRecord[]>, what: string): Promise<string> {
  if (/^[0-9a-f-]{36}$/i.test(asked)) return asked
  // "LO#1" is not LO#16, and "200,000" is 200000.
  const words = asked.toLowerCase().replace(/(\d),(?=\d{3})/g, '$1').split(/\s+/).filter(w => w !== 'rm')
  const holds = (r: FundRecord) => {
    const says = [r.party, r.typeLabel, r.notes, r.date, r.fundingSource, r.amount, r.amount.toFixed(2)].join(' ').toLowerCase()
    return words.every(w => (/#\d+$/.test(w) ? new RegExp(`${w.replace(/[^a-z0-9#]/g, '')}(?!\\d)`).test(says) : says.includes(w)))
  }
  const found = (await all()).filter(holds)
  const live = found.filter(r => r.status !== 'repaid' && r.status !== 'cancelled')
  const one = found.length === 1 ? found[0] : live.length === 1 ? live[0] : null
  if (one) return one.id
  if (!found.length) throw new ToolProblem(`There is no ${what} like "${asked}". fund_${what === 'loan' ? 'out' : 'in'} lists them.`)
  throw new ToolProblem(`Which ${what}: ${(live.length ? live : found).slice(0, 15).map(r => `${r.party} RM ${r.amount} of ${r.date ?? 'no date'} (id ${r.id})`).join('; ')}?`)
}

/** A deal's schedule: every instalment, what it asks and what of it is unpaid. */
const planOf = (p: RepaymentPlan) => said({
  instalments_paid: p.months === null ? null : `${p.paidCount} of ${p.months}`, overdue_now: r2(p.overdue) || null, overdue_since: p.overdueSince, principal_paid: r2(p.principalPaid), interest_paid: r2(p.interestPaid),
  owed_now_with_rolled_in_interest: p.compound ? r2(p.compound.owedNow) : null, next_instalment: p.next ? { due: p.next.due, amount: r2(p.next.amount), principal: r2(p.next.principal), interest: r2(p.next.interest) } : null,
  schedule: p.rows.map(r => said({ no: r.no, due: r.due, instalment: r2(r.installment), principal: r.principal === null ? null : r2(r.principal), interest: r2(r.interest), balance_after: r2(r.balance), unpaid: r2(r.outstanding) || null, remark: english(r.remark), late: r.late || null })),
})

const termsOf = (s: TermsSegment) => said({
  from: s.fromYM, to: s.toYM, rate_percent_a_month: percent(s.rate), months: s.months, compounding: s.compounding || null, on_principal: r2(s.base), principal_a_month: r2(s.principalPerMonth), interest_a_month: r2(s.interestPerMonth), reason: s.reason,
})

// ── The tools ───────────────────────────────────────────────────────────────

const REPORTS: readonly PortalTool[] = [
  tool({
    name: 'profit_and_loss',
    title: 'Profit & Loss',
    area: 'Finance',
    about: 'The Profit & Loss of a month from the general ledger: revenue, cost, other income and expenses account by account, gross profit and net profit — for the whole company or one department, beside another month if asked. For several months ask monthly_profit_and_loss once.',
    also: 'pnl p&l income statement net profit loss expenses margin',
    pages: ['/reports/income-statement'],
    may: readsStatements,
    input: STATEMENT,
    async run(a, ctx) {
      const [{ readPnlStatement }, segment, supabase] = await Promise.all([import('@/app/(portal)/reports/_lib/statement-reads'), segmentOf(a.department), session()])
      const { pnl, blocks } = await readPnlStatement(supabase, ctx.user, { period: a.month, compare: a.compare_with ?? '', segment: segment.value, totalsOnly: true })
      const both = !!a.compare_with
      return {
        statement: 'Profit & Loss', month: a.month, ...(both ? { compared_with_month: a.compare_with } : {}), department: segment.label,
        revenue: r2(pnl.revenue.current), gross_profit: r2(pnl.grossProfit.current), expenses: r2(pnl.expense.current), net_profit: r2(pnl.netIncome.current),
        lines: statementOf(englishBlocks(blocks), both),
        ...statementLinks(ctx, '/reports/income-statement', a, segment.value),
      }
    },
  }),
  tool({
    name: 'monthly_profit_and_loss',
    title: 'P&L month by month',
    area: 'Finance',
    about: 'The Profit & Loss month by month over a financial year or part of it: every account with its figure for each month and the total of the period, for the whole company or one department. Use it for a trend, a year to date or several months; profit_and_loss gives one month.',
    also: 'pnl p&l income statement trend year to date accumulated ytd net profit by month',
    pages: ['/reports/monthly-pnl'],
    may: readsStatements,
    input: MONTHS,
    async run(a, ctx) {
      const [{ loadMonthlyPnl }, { segmentFilterFor }, range, segment, supabase] = await Promise.all([
        import('@/lib/monthly-statements'), import('@/app/(portal)/reports/_components/report-segments'), rangeOf(a, ctx.month), segmentOf(a.department), session(),
      ])
      const { data, rows } = await loadMonthlyPnl(supabase, { year: range.year, throughMonth: range.throughMonth, segment: segmentFilterFor(segment.value), consolidated: !segment.value, ...(range.buildFrom ? { from: range.buildFrom } : {}) })
      const { lines, pick } = await matrixOf(data, rows, range.from)
      const net = rows.find(r => r.key === 'NET_INCOME')?.values
      return {
        statement: 'Profit & Loss by month', from: range.from, to: range.to, department: segment.label,
        revenue: pick(data.salesByColumn), ...(net ? { net_profit: pick(net) } : {}),
        lines,
        ...monthlyLinks(ctx, '/reports/monthly-pnl', range, segment.value),
      }
    },
  }),
  tool({
    name: 'cash_flow',
    title: 'Cash Flow',
    area: 'Finance',
    about: 'The Cash Flow of a month, direct method: opening cash, money in and money out by account, the net change and closing cash — for the whole company or one department, beside another month if asked. For several months ask monthly_cash_flow once.',
    also: 'cashflow money in out bank balance opening closing',
    pages: ['/reports/cash-flow'],
    may: readsStatements,
    input: STATEMENT,
    async run(a, ctx) {
      const [{ readCashFlowStatement }, segment, supabase] = await Promise.all([import('@/app/(portal)/reports/_lib/statement-reads'), segmentOf(a.department), session()])
      const { cf, blocks } = await readCashFlowStatement(supabase, ctx.user, { period: a.month, compare: a.compare_with ?? '', segment: segment.value, totalsOnly: true })
      addsUp([cf.inflow.current, cf.inflow.previous], [cf.outflow.current, cf.outflow.previous], [cf.netChange.current, cf.netChange.previous])
      const both = !!a.compare_with
      return {
        statement: 'Cash Flow', month: a.month, ...(both ? { compared_with_month: a.compare_with } : {}), department: segment.label,
        opening_cash: r2(cf.openingCash.current), money_in: r2(cf.inflow.current), money_out: r2(cf.outflow.current), net_change: r2(cf.netChange.current), closing_cash: r2(cf.closingCash.current),
        lines: statementOf(englishBlocks(blocks), both),
        ...statementLinks(ctx, '/reports/cash-flow', a, segment.value),
      }
    },
  }),
  tool({
    name: 'monthly_cash_flow',
    title: 'Cash Flow month by month',
    area: 'Finance',
    about: 'The Cash Flow month by month over a financial year or part of it: money in and money out by account for each month, the net change, and each month’s opening and closing cash, for the whole company or one department. cash_flow gives one month.',
    also: 'cashflow money in out trend year to date accumulated ytd by month closing cash',
    pages: ['/reports/monthly-cash-flow'],
    may: readsStatements,
    input: MONTHS,
    async run(a, ctx) {
      const [{ loadMonthlyCashFlow }, { segmentFilterFor }, range, segment, supabase] = await Promise.all([
        import('@/lib/monthly-statements'), import('@/app/(portal)/reports/_components/report-segments'), rangeOf(a, ctx.month), segmentOf(a.department), session(),
      ])
      const { data, rows } = await loadMonthlyCashFlow(supabase, { year: range.year, throughMonth: range.throughMonth, segment: segmentFilterFor(segment.value), consolidated: !segment.value, ...(range.buildFrom ? { from: range.buildFrom } : {}) })
      addsUp(data.inflowTotalByCol, data.outflowTotalByCol, data.netChangeByCol)
      const { lines, pick } = await matrixOf(data, rows, range.from)
      return {
        statement: 'Cash Flow by month', from: range.from, to: range.to, department: segment.label,
        opening_cash: pick(data.openingByCol, 'OPENING_CASH').total, money_in: pick(data.inflowTotalByCol).total, money_out: pick(data.outflowTotalByCol).total,
        net_change: pick(data.netChangeByCol).total, closing_cash: pick(data.closingByCol, 'CLOSING_CASH').total,
        lines,
        ...monthlyLinks(ctx, '/reports/monthly-cash-flow', range, segment.value),
      }
    },
  }),
  tool({
    name: 'receipts_and_payments',
    title: 'Receipt & Payment',
    area: 'Finance',
    about: 'Receipts and payments of a month: opening cash, what came in and what went out by account, closing cash — and, for one department, every invoice of it still to be collected, of any month. Beside another month if asked; for several months ask monthly_receipts_and_payments once.',
    also: 'r&p receipt payment to collect uncollected outstanding invoices of a department money in out',
    pages: ['/reports/receipt-payment'],
    may: readsStatements,
    input: STATEMENT,
    async run(a, ctx) {
      const [{ readCashFlowStatement }, { fetchDeptOutstanding }, segment, supabase] = await Promise.all([
        import('@/app/(portal)/reports/_lib/statement-reads'), import('@/lib/dept-receipt-payment'), segmentOf(a.department), session(),
      ])
      const [{ cf, blocks }, owed, { data: companies }] = await Promise.all([
        readCashFlowStatement(supabase, ctx.user, { period: a.month, compare: a.compare_with ?? '', segment: segment.value, totalsOnly: true }),
        segment.value ? fetchDeptOutstanding(supabase as never, { segment: segment.value }) : null,
        segment.value ? supabase.from('companies').select('id, name') : { data: [] },
      ])
      addsUp([cf.inflow.current, cf.inflow.previous], [cf.outflow.current, cf.outflow.previous], [cf.netChange.current, cf.netChange.previous])
      const nameOf = new Map((companies ?? []).map(c => [c.id, c.name]))
      const both = !!a.compare_with
      return {
        statement: 'Receipt & Payment', month: a.month, ...(both ? { compared_with_month: a.compare_with } : {}), department: segment.label,
        opening_cash: r2(cf.openingCash.current), receipts: r2(cf.inflow.current), payments: r2(cf.outflow.current), net: r2(cf.netChange.current), closing_cash: r2(cf.closingCash.current),
        lines: statementOf(englishBlocks(blocks), both),
        ...(owed
          ? {
              to_collect: {
                total: sum(owed, i => i.outstanding),
                invoices: owed.map(i => said({
                  invoice: i.invoiceNo, party: i.companyId ? nameOf.get(i.companyId) : i.partyFallback, month: i.periodMonth.slice(0, 7), dated: i.invoiceDate,
                  amount: r2(i.totalAmount), received: r2(i.receipts) || null, credited: r2(i.credits) || null, still_owed: r2(i.outstanding),
                })),
              },
            }
          : { to_collect: 'Name one department to see its invoices still to be collected.' }),
        ...statementLinks(ctx, '/reports/receipt-payment', a, segment.value, 'dept_reports'),
      }
    },
  }),
  tool({
    name: 'monthly_receipts_and_payments',
    title: 'Receipt & Payment month by month',
    area: 'Finance',
    about: 'Receipts and payments month by month over a financial year or part of it, by account, and under them what each customer still owed on invoices at each month’s end — for the whole company or one department.',
    also: 'r&p receipt payment outstanding uncollected debtors month end trend by month',
    pages: ['/reports/monthly-receipt-payment'],
    may: readsStatements,
    input: MONTHS,
    async run(a, ctx) {
      const [{ loadMonthlyReceiptPayment }, { segmentFilterFor }, range, segment, supabase] = await Promise.all([
        import('@/lib/monthly-statements'), import('@/app/(portal)/reports/_components/report-segments'), rangeOf(a, ctx.month), segmentOf(a.department), session(),
      ])
      const { data, rows } = await loadMonthlyReceiptPayment(supabase, {
        year: range.year, throughMonth: range.throughMonth, segment: segmentFilterFor(segment.value), consolidated: !segment.value, segmentKey: segment.value, ...(range.buildFrom ? { from: range.buildFrom } : {}),
      })
      addsUp(data.inflowTotalByCol, data.outflowTotalByCol, data.netChangeByCol)
      const { lines, pick } = await matrixOf(data, rows, range.from)
      const owed = rows.find(r => r.key === 'AR_OUTSTANDING')?.values ?? data.columns.map(() => 0)
      return {
        statement: 'Receipt & Payment by month', from: range.from, to: range.to, department: segment.label,
        receipts: pick(data.inflowTotalByCol).total, payments: pick(data.outflowTotalByCol).total, net: pick(data.netChangeByCol).total, still_owed_at_the_end: pick(owed, 'AR_OUTSTANDING').total,
        note: 'Outstanding names only who still owes at the end; its total for an earlier month counts everyone who owed then.',
        lines,
        ...monthlyLinks(ctx, '/reports/monthly-receipt-payment', range, segment.value),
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
      const { bs, blocks } = await readBalanceSheet(supabase, ctx.user, { period: a.month, compare: a.compare_with ?? '', segment: segment.value, totalsOnly: true })
      const both = !!a.compare_with
      return {
        statement: 'Balance Sheet', as_at_end_of: a.month, ...(both ? { compared_with_month: a.compare_with } : {}), department: segment.label,
        total_assets: r2(bs.totalAssets.current), total_liabilities: r2(bs.liabilities.current), total_liabilities_and_equity: r2(bs.totalLiabEquity.current),
        lines: statementOf(englishBlocks(blocks), both),
        ...statementLinks(ctx, '/reports/balance-sheet', a, segment.value),
      }
    },
  }),
  tool({
    name: 'trial_balance_report',
    title: 'Trial Balance',
    area: 'Finance',
    about: 'The Trial Balance as at a day: every account with a balance, debit or credit, grouped as the chart of accounts groups them, the totals, and whether debits equal credits. Profit and loss accounts count from the first day of the financial year.',
    also: 'tb debit credit account balances',
    pages: ['/reports/trial-balance'],
    may: user => can(user, 'reports'),
    input: { as_at: optionalDay('YYYY-MM-DD. Today when left out.'), department: DEPARTMENT },
    async run(a, ctx) {
      const [{ fetchTrialBalance }, { groupTrialBalance }, { segmentFilterFor }, segment, supabase] = await Promise.all([
        import('@/lib/cfo-reports'), import('@/lib/trial-balance-groups'), import('@/app/(portal)/reports/_components/report-segments'), segmentOf(a.department), session(),
      ])
      const asOf = a.as_at ?? ctx.today
      const [tb, { data: chart }] = await Promise.all([
        fetchTrialBalance(supabase, { asOf, showZeroBalance: false, segment: segmentFilterFor(segment.value) }),
        supabase.from('chart_of_accounts').select('code, name, parent_code'),
      ])
      const side = (x: { debit: number; credit: number }) => said({ debit: r2(x.debit) || null, credit: r2(x.credit) || null })
      return {
        as_at: asOf, department: segment.label,
        total_debit: r2(tb.totals.debit), total_credit: r2(tb.totals.credit), difference: r2(tb.totals.debit - tb.totals.credit), balances: tb.reconciles,
        accounts: groupTrialBalance(tb.rows, chart ?? []).map(b => ({
          type: b.title, ...side(b),
          groups: b.groups.map(g => (g.items.length === 1 && g.items[0].code === g.code
            ? { code: g.code, account: g.name, ...side(g) }
            : { code: g.code, account: g.name, ...side(g), accounts: g.items.map(i => ({ code: i.code, account: i.name, ...side(i) })) })),
        })),
        ...onPortal(ctx, '/reports/trial-balance', { as_of: asOf, segment: segment.value }, filesFor(ctx.user, 'reports')),
      }
    },
  }),
  listTool({
    name: 'general_ledger',
    title: 'General Ledger',
    area: 'Finance',
    about: 'The general ledger for a period. Name one account (code or name) for its entries with the running balance, newest first; without one, every account’s opening balance, debits, credits and closing balance. With search and no single account, the entries whose words match, in any account.',
    also: 'gl ledger journal account entries transactions balance debit credit search',
    pages: ['/reports/ledger'],
    may: user => can(user, 'reports'),
    input: { account: text('An account by code or name, e.g. "9030" or "Salary Expense". A heading gives the accounts under it.'), search: text('Words in an entry: a party, a document number, what it was for.'), ...PERIOD },
    async run(a, ctx) {
      const [{ fetchLedgers }, { hasLedgerActivity }, names, supabase] = await Promise.all([import('@/lib/cfo-reports'), import('@/lib/ledger-view'), segments(), session()])
      const { from, to } = periodOf(a, { from: `${ctx.month}-01`, to: ctx.today })
      const { data, error } = await supabase.from('chart_of_accounts').select('code, name, type, parent_code, is_active').eq('is_active', true).order('code')
      const chart = data ?? []
      const under = (code: string): string[] => {
        const own = chart.filter(c => c.parent_code === code)
        return own.length ? own.flatMap(c => under(c.code)) : [code]
      }
      const codes = a.account ? [...new Set(accountsNamed(chart, a.account).flatMap(c => under(c.code)))] : []
      const ledgers = await fetchLedgers(supabase, { codes, from, to, coa: Promise.resolve({ data: chart, error }), payrollByPerson: listsPayrollByPerson(ctx.user) })
      const entry = (e: LedgerLine) => said({
        date: e.entryDate, entry: e.entryNo, what: e.description, type: e.journalType, document: e.ref,
        department: segmentName(names, e.segment), debit: r2(e.debit) || null, credit: r2(e.credit) || null,
      })
      // A ledger's first line is its balance brought forward: said above the list, not in it.
      const entriesOf = (l: Ledger) => l.lines.slice(1).filter(e => finds(a.search, e.description, e.ref, e.entryNo, e.journalType))
      const links = onPortal(ctx, '/reports/ledger', { codes: codes.join(','), from, to }, filesFor(ctx.user, 'reports', { codes: codes.join(','), from, to }))
      const reads = 'Balances are debit less credit: a liability, equity or revenue account stands negative.'
      if (ledgers.length === 1) {
        const [l] = ledgers
        return {
          account: `${l.code} ${l.accountName}`, type: l.accountType, from, to,
          opening_balance: r2(l.openingBalance), debits: r2(l.periodTotals.debit), credits: r2(l.periodTotals.credit), closing_balance: r2(l.closingBalance), note: reads,
          ...links,
          rows: entriesOf(l).map(e => ({ ...entry(e), balance: r2(e.runningBalance) })).reverse(),
        }
      }
      if (a.search) {
        const found = ledgers.flatMap(l => entriesOf(l).map(e => ({ account: `${l.code} ${l.accountName}`, ...entry(e) })))
        return { from, to, search: a.search, note: 'An entry stands in two accounts or more: do not add these up.', ...links, rows: found.sort((x, y) => String(y.date).localeCompare(String(x.date))) }
      }
      const shown = ledgers.filter(hasLedgerActivity)
      return {
        from, to, total_debits: sum(shown, l => l.periodTotals.debit), total_credits: sum(shown, l => l.periodTotals.credit), note: reads,
        ...links,
        rows: shown.map(l => ({
          code: l.code, account: l.accountName, type: l.accountType, opening_balance: r2(l.openingBalance), debits: r2(l.periodTotals.debit), credits: r2(l.periodTotals.credit), closing_balance: r2(l.closingBalance), entries: l.lines.length - 1,
        })),
      }
    },
  }),
  listTool({
    name: 'debtor_aging',
    title: 'Debtor Aging',
    area: 'Finance',
    about: 'Who owes HOUZS Venture on issued invoices and for how long: each company’s unpaid invoices by days since the invoice (0–30, 31–60, 61–90, over 90), and the invoices themselves, oldest first. As at a past month it lists the invoices dated by then at what is still unpaid today.',
    also: 'receivables ar outstanding invoices owe unpaid overdue collect customers',
    pages: ['/reports/debtor-aging'],
    may: readsStatements,
    input: { as_at: optionalMonth('As at the end of this month, YYYY-MM. Today when left out.'), company: text('One company or party, by name.') },
    async run(a, ctx) {
      const [{ debtorAgingView, invoicesAsAt, resolveAgingAsAt }, { readDebtorInvoices }, supabase] = await Promise.all([import('@/lib/debtor-aging'), import('@/app/(portal)/reports/debtor-aging/_lib/debtor-read'), session()])
      const asAt = resolveAgingAsAt(a.as_at, ctx.today)
      const all = invoicesAsAt(await readDebtorInvoices(supabase), asAt)
      const view = debtorAgingView(all.filter(i => finds(a.company, i.payer)), asAt)
      if (a.company && !view.invoices.length) throw new ToolProblem(`Nothing is owed by ${a.company}. Those who owe: ${[...new Set(all.map(i => i.payer))].join(', ') || 'nobody'}.`)
      const ages = (b: Record<string, number>) => ({ days_0_30: r2(b.d0_30 ?? 0), days_31_60: r2(b.d31_60 ?? 0), days_61_90: r2(b.d61_90 ?? 0), over_90_days: r2(b.d90_plus ?? 0) })
      return {
        as_at: asAt, ...(asAt === ctx.today ? {} : { note: 'What is still unpaid today of the invoices dated by then.' }),
        total: r2(view.totals.total), invoices: view.totals.count, ...ages(view.totals.buckets),
        by_company: view.byPayer.map(p => ({ company: p.payer, total: r2(p.total), invoices: p.count, ...ages(p.buckets) })),
        ...onPortal(ctx, '/reports/debtor-aging', { as_at: a.as_at }, filesFor(ctx.user, 'dept_reports', { view: 'detail' })),
        rows: [...view.invoices].sort((x, y) => y.age - x.age).map(i => said({ invoice: i.invoiceNo, company: i.payer, dated: i.invoiceDate, due: i.dueDate, days_old: i.age, unpaid: r2(i.amount), what: i.description })),
      }
    },
  }),
  tool({
    name: 'loan_aging',
    title: 'Loan Aging',
    area: 'Finance',
    about: 'The loans HOUZS Venture gave (to collect) and the funds it took in (to repay), as at any past month’s end: every balance still open, and the unpaid instalments of the deals with a fixed schedule by days late — not due yet, 1–30, 31–90, over 90. Compounding deals and deals with no fixed term stand by their balance alone, never as late: for all that is overdue ask repayment_schedule, show "overdue".',
    also: 'loans fund sources outstanding balance who owes us repay aging days late',
    pages: ['/reports/loan-aging'],
    may: user => can(user, 'reports'),
    input: { as_at: optionalMonth('As at the end of this month, YYYY-MM. Today when left out.') },
    async run(a, ctx) {
      const [{ fetchLoanMonitorData }, { resolveAgingAsAt }, full, supabase] = await Promise.all([import('@/lib/loan-monitor'), import('@/lib/debtor-aging'), fullNames(), session()])
      const asAt = resolveAgingAsAt(a.as_at, ctx.today)
      const data = await fetchLoanMonitorData(supabase, { asOf: asAt })
      const late = (d: DayAgingBuckets) => ({ total: r2(d.total), ...said({ not_due_yet: r2(d.notDue) || null, days_late_1_30: r2(d.d30) || null, days_late_31_90: r2(d.d90) || null, over_90_days_late: r2(d.d90plus) || null }) })
      const open = (rows: OutstandingRow[]) => rows.map(o => said({ party: full(o.counterparty), deal: o.detail, capital_from: o.source, outstanding: r2(o.outstanding), repayment_starts: o.startLabel }))
      const side = (s: MonitorSide) => ({
        outstanding: r2(s.grandTotal), due_and_unpaid: late(s.dueDaysTotal),
        instalments_due: s.due.map(d => ({ ...said({ party: full(d.counterparty), deal: d.detail, capital_from: d.source }), ...late(d.days) })),
        with_a_schedule: { total: r2(s.scheduledTotal), deals: open(s.scheduled) }, without_a_schedule: { total: r2(s.noTermTotal), deals: open(s.noTerm) },
      })
      const note = 'due_and_unpaid leaves out the deals under without_a_schedule, late or not: repayment_schedule, show "overdue", has those.'
      return { as_at: asAt, note, to_collect: side(data.collect), to_repay: side(data.repay), ...onPortal(ctx, '/reports/loan-aging', { as_at: a.as_at }, filesFor(ctx.user, 'reports', { view: 'aging' })) }
    },
  }),
  tool({
    name: 'company_statement',
    title: 'Company Statement',
    area: 'Finance',
    about: 'What stands between HOUZS Venture and each company, director or department on loans and funds: what to collect, what to repay, principal and interest to the end of the deals, and the net. Name one party for each of its deals: terms, original amount, principal and interest due, instalments left and the payoff month.',
    also: 'counterparty position net owe loans funds borrowed lent carres conts ohana subsidiary balance',
    pages: ['/reports/company-statement'],
    may: user => can(user, 'reports'),
    input: { company: text('One company, director or department, by name.') },
    async run(a, ctx) {
      const [{ fetchCounterpartyStatement }, view, full, supabase] = await Promise.all([import('@/lib/counterparty-statement-data'), import('@/lib/counterparty-statement-view'), fullNames(), session()])
      const { rows, totals } = await fetchCounterpartyStatement(supabase as unknown as SupabaseClient)
      const shown = view.shownCounterparties(rows, {})
      const position = (g: { collectPrincipal: number; collectInterest: number; repayPrincipal: number; repayInterest: number; net: number }) => ({
        to_collect: r2(g.collectPrincipal + g.collectInterest), to_repay: r2(g.repayPrincipal + g.repayInterest), net: r2(g.net),
        principal_to_collect: r2(g.collectPrincipal), interest_to_collect: r2(g.collectInterest), principal_to_repay: r2(g.repayPrincipal), interest_to_repay: r2(g.repayInterest),
      })
      const net = 'Positive: they owe HOUZS Venture more than it owes them.'
      const files = (cp?: string) => onPortal(ctx, '/reports/company-statement', {}, filesFor(ctx.user, 'reports', { cp }))
      if (!a.company) return { ...position(totals), net_reads: net, companies: shown.map(g => ({ company: full(g.counterparty), deals: g.items.length, ...position(g) })), ...files() }
      const one = theOne(shown, a.company, g => [full(g.counterparty), g.counterparty], 'party with an open deal')
      const deals = (which: 'collect' | 'repay') => view.orderPositions(one.items.filter(i => i.side === which)).map(i => said({
        dated: i.startDate, terms: view.termsText(i), original: r2(i.principal), total_interest: view.totalInterestOf(i), principal_due: r2(i.principalOutstanding), interest_due: r2(i.interestOutstanding) || null,
        interest_a_month: view.monthlyReference(i), total_due: view.totalDueOf(i), instalments_left: view.leftText(i), paid_off_by: view.payoffMonth(i) ?? 'No fixed date', capital_from: i.source,
      }))
      return { company: full(one.counterparty), ...position(one), net_reads: net, they_owe_us: deals('collect'), we_owe_them: deals('repay'), ...files(one.counterparty) }
    },
  }),
  tool({
    name: 'fund_summary',
    title: 'Fund Summary',
    area: 'Finance',
    about: 'HOUZS Venture’s capital at a glance: what it borrowed and at what weighted cost a month, by kind of source; what is free in the Venture pool and the department pools; what is allocated to loans and to the invoice payout pool.',
    also: 'capital paid free allocated weighted cost of funds pool balances',
    pages: ['/reports/fund-summary'],
    may: user => can(user, 'reports'),
    async run(_a, ctx) {
      const [{ readFundSummary }, { SOURCE_TYPE_LABELS }, supabase] = await Promise.all([import('@/app/(portal)/reports/fund-summary/_lib/fund-summary-read'), import('@/lib/fund-hub'), session()])
      const s = await readFundSummary(supabase)
      const kinds = [...new Set(s.fundSources.map(f => f.source_type))]
      return {
        paid_capital: {
          total: r2(s.totalPaid), weighted_cost_percent_a_month: percent(s.weightedCost), sources: s.fundSources.length,
          by_kind: kinds.map(k => {
            const of = s.fundSources.filter(f => f.source_type === k)
            return { kind: SOURCE_TYPE_LABELS[k] ?? k, sources: of.length, amount: sum(of, f => Number(f.amount)) }
          }),
        },
        free_capital: { venture_pool: r2(s.hvFundBalance), department_pools: r2(s.deptPoolBalance), total: r2(s.hvFundBalance + s.deptPoolBalance) },
        allocated: { active_loans_at_their_original_amount: r2(s.loansOutstanding), invoice_payout_pool: r2(s.invoicePoolBalance) },
        ...onPortal(ctx, '/reports/fund-summary', {}, filesFor(ctx.user, 'reports')),
      }
    },
  }),
  tool({
    name: 'base_rate',
    title: 'Base Rate History',
    area: 'Finance',
    about: 'The base rate a month at which HOUZS Venture lends, quarter by quarter: the weighted cost of its paid capital plus the operating margin, and when each was approved. A loan’s own rate is this plus its premium.',
    also: 'interest rate lending cost of capital op margin quarter',
    pages: ['/reports/base-rate'],
    may: user => can(user, 'reports'),
    async run(_a, ctx) {
      const [{ officeTime }, supabase] = await Promise.all([import('@/lib/office-time'), session()])
      const { data } = await supabase.from('base_rate_history').select('quarter, base_rate, weighted_cost, op_margin, approved_at').order('approved_at', { ascending: false }).limit(20)
      const history = (data ?? []).map(h => said({
        quarter: h.quarter, base_rate_percent_a_month: percent(Number(h.base_rate)), weighted_cost_percent: percent(Number(h.weighted_cost)), op_margin_percent: percent(Number(h.op_margin)),
        approved: h.approved_at ? officeTime(h.approved_at).format('YYYY-MM-DD') : null,
      }))
      return { current: history[0] ?? 'No base rate has been approved.', history, ...onPortal(ctx, '/reports/base-rate', {}, filesFor(ctx.user, 'reports')) }
    },
  }),
  tool({
    name: 'claims_report',
    title: 'Claims Summary',
    area: 'Finance',
    about: 'Staff claims and pool claims counted by where they stand: approved (paid ones too), pending and rejected, with the amounts.',
    also: 'claim reimbursement benefit project expense',
    pages: ['/reports/claims'],
    may: user => can(user, 'reports', 'claims_approve'),
    async run(_a, ctx) {
      const [{ readClaimsSummary }, supabase] = await Promise.all([import('@/app/(portal)/reports/claims/_lib/claims-read'), session()])
      const stats = await readClaimsSummary(supabase)
      const kind = (s: typeof stats.benefit) => ({ approved: { claims: s.approved, amount: r2(s.approvedAmt) }, pending: { claims: s.pending, amount: r2(s.pendingAmt) }, rejected: { claims: s.rejected } })
      return { benefit_claims: kind(stats.benefit), pool_claims: kind(stats.project), ...onPortal(ctx, '/reports/claims', {}, filesFor(ctx.user, 'reports')) }
    },
  }),
]

const MONEY: readonly PortalTool[] = [
  tool({
    name: 'finance_overview',
    title: 'Overview',
    area: 'Finance',
    about: 'The treasury at a glance, now: what waits (vouchers for approval, drafts, unpaid invoices, allocations to bill, requests this person may decide), what the Venture pool and the department pools hold, what is borrowed and lent out, this month’s interest, each company’s position, and the loan and fund instalments overdue or due in the next 14 days.',
    also: 'dashboard summary treasury today what is waiting net position interest income pool balance',
    pages: ['/dashboard'],
    tabs: ['fin.overview', 'pri.overview'],
    may: user => overviewFor(user) === 'treasury',
    async run(_a, ctx) {
      const [{ loadFinanceOverviewCounts }, { readApprovalsWaiting }, { bookWindow, loadRepaymentBook }, full, supabase] = await Promise.all([
        import('@/app/(portal)/dashboard/_lib/finance-overview'), import('@/lib/approvals-waiting'), import('@/lib/repayment-book'), fullNames(), session(),
      ])
      const db = supabase as unknown as SupabaseClient
      const [counts, waiting, { data, error }, deals] = await Promise.all([
        loadFinanceOverviewCounts(db, ctx.user), canSeeApprovals(ctx.user) ? readApprovalsWaiting(db, ctx.user) : null, supabase.rpc('dashboard_summary'), loadRepaymentBook(db, ctx.today),
      ])
      const s = (data ?? {}) as unknown as TreasurySummary
      if (error || s.error) throw new ToolProblem('The treasury summary could not be read.')
      const book = bookWindow(deals, ctx.today)
      const late = new Set(book.overdue.filter(e => e.kind === 'collect').map(e => e.companyId))
      const parties = [...new Set(book.overdue.map(e => `${e.kind}|${e.name}`))].map(k => book.overdue.filter(e => `${e.kind}|${e.name}` === k))
      return {
        as_at: ctx.today,
        waiting: said({ vouchers_for_approval: counts.pending, draft_vouchers: counts.draft, unpaid_invoices: counts.outstanding, allocations_to_bill: counts.toBill, requests_you_may_decide: waiting }),
        pools: { venture_pool: r2(Number(s.hv_fund_balance ?? 0)), department_pools: r2(Number(s.pool_breakdown?.dept_pool ?? 0)), total: r2(Number(s.total_pool ?? 0)) },
        lent_out_and_still_owed: r2(Number(s.loans_outstanding ?? 0)), active_fund_sources: r2(Number(s.pool_breakdown?.fund_sources ?? 0)), unpaid_invoices: r2(Number(s.billing_float ?? 0)),
        interest_this_month: { earned: r2(Number(s.monthly_interest_income ?? 0)), paid: r2(Number(s.monthly_interest_expense ?? 0)), net: r2(Number(s.net_interest_income ?? 0)) },
        rates_percent_a_month: { base_rate: percent(Number(s.current_base_rate ?? 0)), weighted_cost: percent(Number(s.weighted_cost_rate ?? 0)) },
        companies: (s.subsidiaries ?? []).map(c => ({ company: c.name, owes_on_loans: r2(Number(c.loans_outstanding)), placed_with_us: r2(Number(c.savings_deposited)), net: r2(Number(c.net_position)), instalment_overdue: late.has(c.id) })),
        overdue: parties.map(es => ({ we: es[0].kind, party: full(es[0].name), instalments: es.length, unpaid: sum(es, e => e.outstanding), since: es[0].due })),
        due_in_14_days: book.upcoming.map(e => ({ we: e.kind, party: full(e.name), due: e.due, unpaid: r2(e.outstanding) })),
        ...onPortal(ctx, '/dashboard'),
      }
    },
  }),
  listTool({
    name: 'payments',
    title: 'Payment Voucher',
    area: 'Finance',
    about: 'Payment vouchers (HV-PV-…), newest first: whom each pays, for what, from which pool and category, the amount and where it stands — draft, pending_approval (with the Principal), approved, paid, voided — with the count and sum of each status. Payroll is one row a batch; status "payroll" lists every batch with its parts. Money paid outside a voucher (direct loan repayments, loans out) is marked so.',
    also: 'pv payment vouchers pending approval waiting for payment paid out money out payee supplier expense draft voided payroll batch salary',
    pages: ['/payments'],
    may: treasury,
    input: {
      status: choice('Where it stands. all when left out; payroll = the payroll batches.', ['all', 'draft', 'pending_approval', 'approved', 'paid', 'voided', 'payroll'], 'all'),
      search: text('Words in the payee, the description, the number, the pool or the category.'), ...PERIOD,
    },
    run: (a, ctx) => vouchersOf(a, ctx, 'debit'),
  }),
  tool({
    name: 'payment_voucher',
    title: 'A payment voucher or receipt',
    area: 'Finance',
    about: 'One payment voucher (HV-PV-…) or receipt (HV-OR-…) in full, by its number: whom it pays or who paid, every line with its pool, account and amount, the bank and the day, its notes, the invoices it settled, the names of its files, who made, submitted and approved it and when, its history — and for a payroll voucher the people or contributions in it, where this person may see them.',
    also: 'pv or voucher detail lines approval trail who approved attachments receipt official',
    pages: ['/payments/[id]', '/receipts'],
    may: treasury,
    input: { number: needText('Its number, e.g. HV-PV-202611-0729 or HV-OR-202611-0706. The last digits will do when only one ends so.') },
    async run(a, ctx) {
      const [{ loadVoucherDetail }, { loadVoucherPageExtras }, { officeTime }, supabase] = await Promise.all([
        import('@/app/(portal)/payments/_lib/voucher-detail'), import('@/app/(portal)/payments/_lib/voucher-page'), import('@/lib/office-time'), session(),
      ])
      const db = supabase as unknown as SupabaseClient
      const id = await numbered(a.number, 'voucher', like => supabase.from('payment_vouchers').select('id, number:voucher_no').ilike('voucher_no', like).order('voucher_no', { ascending: false }).limit(12))
      const read = await loadVoucherDetail(db, ctx.user, id)
      if (!read.ok) throw new ToolProblem(read.reason === 'payroll' ? 'That is a payroll voucher, and this account reads payroll by department only: payments, status payroll.' : `There is no voucher ${a.number}.`)
      const v = read.detail
      const more = await loadVoucherPageExtras(db, ctx.user, v)
      return {
        ...said({
          number: v.no, kind: v.credit ? 'receipt' : 'payment', status: v.status, amount: r2(v.amount), [v.credit ? 'received_from' : 'payee']: v.payee, company: v.payeeCompany, what: v.description, notes: v.notes,
          date: v.paymentDate, method: v.method, bank: v.bank?.name, bank_charged: v.noCash ? false : null, pool: poolsOnce(v.pool), settles_invoices: v.settledInvoices,
        }),
        lines: v.sources.map(l => said({ pool: poolsOnce(l.pool), account: [l.code, l.account].filter(Boolean).join(' '), what: l.description, amount: r2(l.amount) })),
        ...said({
          people_paid: more.people.map(p => said({ name: p.name, department: p.department, payment: p.payment, amount: r2(p.amount) })),
          contributions: more.statutory.map(p => ({ name: p.name, department: p.department, scheme: p.scheme, amount: r2(p.amount) })),
          files: v.files.map(f => f.name),
        }),
        steps: v.trail.map(t => said({ step: t.label, by: t.by, at: t.at ? officeTime(t.at).format('YYYY-MM-DD HH:mm') : null, note: t.note, done: t.state !== 'todo' })),
        history: more.audit.map(h => `${h.at} · ${h.who} · ${h.what}`),
        ...onPortal(ctx, `/payments/${id}`, {}, canDo(ctx.user, 'treasury', 'export') ? { path: '/payments/voucher-doc', params: { id }, formats: ['pdf'] } : undefined),
      }
    },
  }),
  listTool({
    name: 'payment_requests',
    title: 'Payment request',
    area: 'Finance',
    about: 'What was sent to Finance to pay and is not paid yet, oldest first: staff claims and supplier bills, the Revenue members’ claims HR approved, HR’s payroll funding — who asked, whom it pays, which pool bears it, what it is for, and whether it still waits for Finance (no voucher yet, payroll to fund) or is with the Principal.',
    also: 'waiting for finance to pay to do claims direct payment staff request prq payroll funding pending unpaid bills reimbursement',
    pages: ['/payments/requests'],
    may: treasury,
    input: {
      show: choice('waiting = Finance has still to act; principal = its voucher waits for approval; statutory = HR’s own EPF, SOCSO and tax vouchers.', ['all', 'waiting', 'principal', 'statutory'], 'all'),
      search: text('Words in who asked, whom it pays, what it is for, the department or the reference.'),
    },
    async run(a, ctx) {
      const [{ readPaymentRequests }, { stageChip, waitingForFinance }] = await Promise.all([import('@/app/(portal)/payments/requests/_lib/requests-read'), import('@/app/(portal)/payments/requests/_lib/requests-model')])
      const { rows: all } = await readPaymentRequests(ctx.user)
      const waiting = waitingForFinance(all)
      const stage = { waiting: 'finance', principal: 'principal', statutory: 'hr' } as const
      const rows = all
        .filter(r => (a.show === 'all' ? r.stage !== 'hr' : r.stage === stage[a.show]))
        .map(r => said({
          reference: r.ref, kind: r.source === 'request' ? (r.request?.kind === 'direct_pay' ? 'direct payment' : 'staff claim') : { payroll: 'payroll funding', claim: 'Revenue claim', statutory: 'statutory payment' }[r.source],
          from: r.from, department: r.department, what: r.what, pays: r.payTo, borne_by: r.whoPays, sent: r.sent, amount: r2(r.amount), status: english(stageChip(r).text), voucher: r.voucherNo,
          note: r.request?.description, items: (r.request?.items ?? []).map(i => ({ what: i.description, amount: r2(i.amount) })),
          shares: (r.request?.shares ?? []).map(s => said({ party: s.departmentName ?? s.companyName, amount: r2(s.amount), bill_back: s.billBack, invoice: s.invoiceNo })),
          approved_by: r.request?.approvedByName ?? r.claim?.approvedByName, files: (r.request?.files ?? []).map(f => f.name),
          to_fund: (r.payroll?.pools ?? []).map(p => ({ department: p.label, asked: r2(p.required), funded: r2(p.committed), still_to_fund: r2(p.remaining), pool_balance: r2(p.pool_balance) })),
        }))
        .filter(r => finds(a.search, r.reference, r.from, r.department, r.what, r.pays, r.borne_by, r.note, r.voucher))
      return {
        waiting_for_finance: { requests: waiting.length, amount: sum(waiting, r => r.amount) }, listed: { requests: rows.length, amount: sum(rows, r => r.amount) },
        ...onPortal(ctx, '/payments/requests'), rows,
      }
    },
  }),
  listTool({
    name: 'receipts',
    title: 'Receipt',
    area: 'Finance',
    about: 'Receipts (HV-OR-…), newest first: who paid, for what, into which bank and pool, the amount and where it stands (paid = received) — with what customers paid ahead and is still to be knocked off. Money received outside a receipt (loan repayments, funds in) is marked so.',
    also: 'official receipt or money received collected income customer paid advance deposit',
    pages: ['/receipts'],
    may: treasury,
    input: {
      status: choice('Where it stands; paid = received. all when left out.', ['all', 'draft', 'pending_approval', 'approved', 'paid', 'voided'], 'all'),
      search: text('Words in who paid, the description, the number, the pool or the category.'), ...PERIOD,
    },
    async run(a, ctx) {
      const [{ customerAdvances }, supabase] = await Promise.all([import('@/lib/customer-advance'), session()])
      const [answer, advances] = await Promise.all([vouchersOf(a, ctx, 'credit'), customerAdvances(supabase as unknown as SupabaseClient)])
      return { advances_to_knock_off: { total: sum(advances, x => x.left), receipts: advances.map(x => ({ number: x.no, date: x.date, from: x.payer, paid: x.amount, left: x.left })) }, ...answer }
    },
  }),
]

const BILLING: readonly PortalTool[] = [
  listTool({
    name: 'invoice_list',
    title: 'Invoice',
    area: 'Finance',
    about: 'The invoices HOUZS Venture bills its companies, departments and others for a month — service billing, payroll, marketing, rent: who and for what, the amount, what came in, what is still owed, when it is due and where it stands (draft; issued = waiting for payment; paid; voided), with the month’s totals. show "unpaid" lists every invoice still owed, of any month. Also the month’s credit notes, Marketing’s confirmed lines to bill, and the Venture pool’s movements that bill nobody.',
    also: 'service billing bill invoice to a company subsidiary hv-inv issued unpaid outstanding overdue receivable recharge credit note cn marketing billing non billable carres conts century',
    pages: ['/statements'],
    may: billing,
    input: {
      month: month('The month billed, YYYY-MM. This month when left out.'),
      show: choice('What to list. unpaid = issued invoices of every month still owed.', ['all', 'draft', 'issued', 'paid', 'voided', 'unpaid', 'credit_notes', 'marketing_billing', 'non_billable'], 'all'),
      search: text('Words in the party, the number, what it is for or the account.'),
    },
    async run(a, ctx) {
      const [{ loadInvoiceHub }, { dueNote, invoicedTotal, onCard, statusCard, statusText }, { mktLineState, mktSummary }, { officeTime }, supabase] = await Promise.all([
        import('@/app/(portal)/statements/_lib/invoice-hub'), import('@/app/(portal)/statements/_lib/invoice-model'), import('@/app/(portal)/statements/_lib/marketing-lines'), import('@/lib/office-time'), session(),
      ])
      const hub = await loadInvoiceHub(supabase, `${a.month}-01`)
      const owed = [...hub.invoices.filter(i => i.status === 'issued'), ...hub.otherOpen]
      const marketing = mktSummary(hub.marketing)
      const card = a.show === 'unpaid' || a.show === 'issued' ? 'issued' : { credit_notes: 'cn', marketing_billing: 'mkt', non_billable: 'nonbill', all: undefined, draft: 'draft', paid: 'paid', voided: 'voided' }[a.show]
      const head = {
        month: a.month, invoiced: invoicedTotal(hub.invoices),
        by_status: Object.fromEntries((['draft', 'issued', 'paid', 'voided'] as const).map(s => [s, statusCard(hub.invoices, s)])),
        unpaid_of_every_month: { count: owed.length, still_owed: sum(owed, i => i.remaining) },
        ...said({ credit_notes: hub.creditNotes.length || null, marketing_lines_not_yet_billed: marketing.toImport || null }),
        ...onPortal(ctx, '/statements', { period: a.month, status: card }, canDo(ctx.user, 'treasury', 'export') ? { params: { status: undefined } } : undefined),
      }
      if (a.show === 'credit_notes') {
        const rows = hub.creditNotes.map(c => said({ number: c.no, invoice: c.invoiceNo, party: c.party, amount: r2(c.amount), reason: c.reason, account: c.category, status: c.status, made: c.createdAt ? officeTime(c.createdAt).format('YYYY-MM-DD') : null }))
        return { ...head, rows: rows.filter(r => finds(a.search, r.number, r.invoice, r.party, r.reason, r.account)) }
      }
      if (a.show === 'marketing_billing') {
        const rows = hub.marketing.lines.map(l => said({ party: l.party.name, project: l.title, track: l.track, what: l.words, amount: r2(l.amount), account: l.account ? `${l.account.code} ${l.account.name}` : null, state: mktLineState(l) }))
        return { ...head, marketing_lines: { lines: marketing.lines, amount: marketing.amount, not_yet_billed: marketing.toImport, amount_not_yet_billed: marketing.toImportAmount }, typed_by_hand: hub.marketing.typed.map(t => said({ number: t.no, party: t.party, what: t.words, amount: r2(t.total), status: t.status })), rows: rows.filter(r => finds(a.search, r.party, r.project, r.track, r.what, r.account)) }
      }
      if (a.show === 'non_billable') {
        const rows = hub.nonBillable.map(m => ({ date: officeTime(m.at).format('YYYY-MM-DD'), direction: m.out ? 'out' : 'in', amount: r2(m.amount), what: m.description, from: m.source }))
        return { ...head, rows: rows.filter(r => finds(a.search, r.what, r.from)) }
      }
      const list = a.show === 'unpaid' ? [...owed].sort((x, y) => (x.due ?? '9').localeCompare(y.due ?? '9')) : hub.invoices.filter(i => onCard(i, a.show as 'all' | 'draft' | 'issued' | 'paid' | 'voided'))
      const found = list.filter(i => finds(a.search, i.no, i.party.name, i.description, i.category, i.mode, ...i.lines.map(l => l.description)))
      return {
        ...head, listed: { count: found.length, amount: sum(found, i => i.total), still_owed: sum(found.filter(i => i.status === 'issued'), i => i.remaining) },
        rows: found.map(i => said({
          number: i.no, party: i.party.name, what: i.summary, month: i.other ? i.periodMonth.slice(0, 7) : null, billed_as: i.mode, account: i.category, dated: i.date, due: i.due, status: statusText(i.status),
          due_in: i.status === 'issued' && i.due ? dueNote(i, ctx.today) : null, amount: r2(i.total), received: r2(i.received) || null, credited: r2(i.credited) || null, still_owed: r2(i.remaining) || null,
        })),
      }
    },
  }),
  tool({
    name: 'invoice',
    title: 'An invoice',
    area: 'Finance',
    about: 'One invoice in full, by its number: who it bills and for which month, every line with its account and department, what came in and by which receipts, its credit notes, what is still owed and when it is due, its files’ names, who made, issued and settled it, and its history.',
    also: 'invoice detail hv-inv lines receipts paid by credit note history',
    pages: ['/invoices/[id]'],
    may: billing,
    input: { number: needText('Its number, e.g. HV-INV-202611-0013. The last digits will do when only one ends so.') },
    async run(a, ctx) {
      const [{ loadInvoicePage }, { readInvoiceFiles }, { dueNote, statusText }, { departmentOfSegment }, supabase] = await Promise.all([
        import('@/app/(portal)/invoices/[id]/_lib/invoice-page'), import('@/app/(portal)/invoices/[id]/_lib/invoice-files'), import('@/app/(portal)/statements/_lib/invoice-model'), import('@/lib/invoice-departments'), session(),
      ])
      const id = await numbered(a.number, 'invoice', like => supabase.from('invoices').select('id, number:invoice_no').ilike('invoice_no', like).order('invoice_no', { ascending: false }).limit(12))
      const [page, files] = await Promise.all([loadInvoicePage(supabase, id), readInvoiceFiles(supabase as unknown as SupabaseClient, id)])
      if (!page) throw new ToolProblem(`There is no invoice ${a.number}, or it is not open to this account.`)
      const i = page.invoice
      return {
        ...said({
          number: i.no, party: i.party.name, month: i.periodMonth.slice(0, 7), status: statusText(i.status), billed_as: i.mode, dated: i.date, due: i.due, due_in: i.status === 'issued' && i.due ? dueNote(i, ctx.today) : null, reference: i.reference,
          amount: r2(i.total), received: r2(i.received), credited: r2(i.credited) || null, still_owed: r2(i.remaining), what: page.said,
        }),
        lines: i.lines.map(l => said({ what: l.description, account: [l.code, l.account].filter(Boolean).join(' '), department: l.segment ? departmentOfSegment(l.segment) : null, amount: r2(l.amount) })),
        ...said({
          receipts: i.receipts.map(r => said({ number: r.no, date: r.date, amount: r2(r.amount), receipt_total: r.batchTotal })),
          credit_notes: i.creditNotes.map(c => said({ number: c.no, amount: r2(c.amount), status: c.status, reason: c.reason })),
          advances_to_knock_off: page.advances.map(x => said({ receipt: x.no, date: x.date, left: r2(x.left) })),
          files: files.map(f => f.name),
        }),
        steps: page.trail.map(t => said({ step: t.label, by: t.by, at: t.when, done: t.state !== 'todo' })),
        history: page.audit.map(h => `${h.at} · ${h.who} · ${h.what}`),
        ...onPortal(ctx, `/invoices/${id}`, {}, canDo(ctx.user, 'billing', 'export') ? { path: '/billing/invoice-doc', params: { id }, formats: ['pdf'] } : undefined),
      }
    },
  }),
  tool({
    name: 'payroll_billing_basis',
    title: 'Payroll basis',
    area: 'Finance',
    about: 'What the month’s payroll says each company should be billed, against what was billed: each department’s cost and how much of it is on invoices, the directors’ cost by company, and each department’s staff cost by the company it is charged to, with the share HOUZS Venture keeps.',
    also: 'payroll recharge billed required allocation director salary billing staff cost to subsidiaries reconcile under billed',
    pages: ['/statements'],
    may: billing,
    input: { month: month('The payroll month, YYYY-MM. This month when left out.') },
    async run(a, ctx) {
      const [{ loadInvoiceHub }, supabase] = await Promise.all([import('@/app/(portal)/statements/_lib/invoice-hub'), session()])
      const { basis, department } = await loadInvoiceHub(supabase, `${a.month}-01`)
      return {
        month: a.month, payroll: basis.status, note: basis.note, summary: basis.summary,
        billed_of_required: Object.fromEntries(basis.lines.map(l => [l.label, l.value])),
        ...(basis.director ? { directors: { people: basis.director.count, gross: r2(basis.director.gross), to_bill: r2(basis.director.billed), by_company: basis.director.rows.map(d => ({ company: d.name, amount: r2(d.total) })) } } : {}),
        staff_cost_by_department: basis.allocation.map(d => ({ department: d.department, to_bill: r2(d.billable), by_company: d.rows.map(r => ({ company: r.name, amount: r2(r.amount) })), ...(d.own ? { kept_by_houzs_venture: r2(d.own.amount) } : {}) })),
        ...(department ? { finance_department_runs_as: department.costModel.replace(/_/g, ' ') } : {}),
        ...onPortal(ctx, '/statements', { period: a.month }),
      }
    },
  }),
  listTool({
    name: 'billing_allocations',
    title: 'Billing Allocator',
    area: 'Finance',
    about: 'Shared costs HOUZS Venture paid and splits among the companies for a month: each expense, how it is split (headcount, percentage, equal, custom), each company’s share, what HOUZS Venture keeps, and whether it is billed yet; with the month’s totals by company. show "staff" lists whom the headcount counts and for which company; show "setup" the companies, categories and templates.',
    also: 'allocation shared expense split headcount rent utilities water electricity internet recharge subsidiaries staff share',
    pages: ['/billing-allocator', '/billing-allocator/[id]'],
    may: billing,
    input: {
      month: month('The month allocated, YYYY-MM. This month when left out.'),
      show: choice('What to list.', ['records', 'staff', 'setup'], 'records'),
      search: text('Words in the expense, the category, a company or a person.'),
    },
    async run(a, ctx) {
      const [{ loadAllocatorData }, { allocatorSummary, byCompanyRows, methodLabel }, full, supabase] = await Promise.all([
        import('@/app/(portal)/billing-allocator/_lib/allocator-data'), import('@/lib/allocator-sheet'), fullNames(), session(),
      ])
      const data = await loadAllocatorData(supabase as unknown as SupabaseClient, a.month)
      const s = allocatorSummary(data.txns, data.invoices)
      const party = (label: string) => full(label.replace(/ \(dept\)$/, ''))
      const head = {
        month: a.month, allocated: s.allocated, expenses: s.txnCount, to_bill: s.toBill, expenses_to_bill: s.toBillCount, billed: s.billed, kept_by_houzs_venture: s.ownShare,
        by_company: byCompanyRows(data.txns, data.invoices).filter(c => !c.own).map(c => said({ company: party(c.label), share: c.share, billed: c.billed || null, to_bill: c.toBill || null, invoices: c.invoices.map(i => `${i.invoiceNo} (${i.status})`) })),
        ...onPortal(ctx, '/billing-allocator', { period: a.month, card: a.show === 'records' ? undefined : a.show }),
      }
      if (a.show === 'staff') {
        const rows = data.staff.map(p => ({ name: p.name, team: p.department, status: p.status, counted_for: p.splits.map(x => `${party(x.label)} ${x.pct}%`).join(', ') }))
        return { ...head, staff_counted: data.staff.filter(p => p.status === 'active').length, rows: rows.filter(r => finds(a.search, r.name, r.team, r.counted_for)) }
      }
      if (a.show === 'setup') {
        const category = new Map(data.categories.map(c => [c.id, c.name]))
        return {
          ...head, companies: data.companySettings.map(c => ({ company: c.name ?? c.label, enabled: c.enabled })), categories: data.categories.map(c => ({ name: c.name, account: c.coaCode })),
          rows: data.templates.map(t => said({ template: t.name, split: methodLabel(t.method), usual_amount: r2(t.amount) || null, category: category.get(t.categoryId ?? ''), status: t.status })).filter(r => finds(a.search, r.template, r.category)),
        }
      }
      const rows = data.txns.map(t => said({
        number: t.txnNo, what: t.description, category: t.categoryName, amount: r2(t.amount), split_by: methodLabel(t.method), headcount_of: t.hcPeriod, goes_back_to: t.poolName, status: t.locked ? 'billed' : 'to bill', batch: t.locked ? t.billedRef : null,
        shares: t.details.map(d => ({ company: d.isOwnShare ? 'HOUZS Venture (kept)' : party(d.companyLabel), amount: r2(d.amount), how: d.detail })),
      }))
      return { ...head, rows: rows.filter(r => finds(a.search, r.number, r.what, r.category, ...(r.shares ?? []).map(x => x.company))) }
    },
  }),
]

const TREASURY: readonly PortalTool[] = [
  tool({
    name: 'daily_bank',
    title: 'Daily Bank',
    area: 'Finance',
    about: 'What is in the bank: for each bank account on a day, the balance brought forward, what came in, what was paid out, the balance, the payments still waiting for the Principal’s approval, and what is truly available after them — also by department — with the day’s receipts and the waiting payments. Today when no day is given.',
    also: 'bank balance now cash in bank available hong leong alliance today daily position brought forward received pending how much money',
    pages: ['/daily-bank'],
    may: treasury,
    input: { date: day() },
    async run(a, ctx) {
      const [{ fetchDailyBank }, supabase] = await Promise.all([import('@/lib/daily-bank-data'), session()])
      const data = await fetchDailyBank(supabase as unknown as SupabaseClient, a.date, { seesPayroll: listsPayrollByPerson(ctx.user) })
      const over = (amounts: SegAmounts) => sum(data.columns, c => amounts[c.key])
      const banks = data.banks.map(b => ({
        bank: b.bankName, brought_forward: over(b.bf), received: over(b.inToday), paid_out: over(b.outToday), balance: over(b.current), waiting_for_approval: over(b.pendingTotal), available: over(b.available),
        by_department: data.columns.filter(c => [b.bf, b.current, b.pendingTotal, b.available].some(x => (x[c.key] ?? 0) !== 0)).map(c => ({
          department: c.label, balance: r2(b.current[c.key] ?? 0), waiting_for_approval: r2(b.pendingTotal[c.key] ?? 0), available: r2(b.available[c.key] ?? 0),
        })),
        ...said({
          receipts: b.receipts.map(r => said({ number: r.voucherNo, from: r.payer, what: r.description, amount: r2(r.amount) })),
          other_money_in: Math.abs(b.otherInToday) >= 0.005 ? r2(b.otherInToday) : null,
          payments_waiting: b.pending.map(p => said({ number: p.voucherNo, payee: p.payee, what: p.description, amount: r2(p.total) })),
        }),
      }))
      return {
        date: data.date, balance: sum(banks, b => b.balance), waiting_for_approval: sum(banks, b => b.waiting_for_approval), available: sum(banks, b => b.available), banks,
        ...onPortal(ctx, '/daily-bank', { date: a.date }, canDo(ctx.user, 'treasury', 'export') ? { formats: ['pdf'] } : undefined),
      }
    },
  }),
  listTool({
    name: 'fund_out',
    title: 'Fund OUT',
    area: 'Finance',
    about: 'The loans HOUZS Venture gave its companies: who, how much, what is still owed, the rate a month, the term, whose capital it is, when it went out and where it stands — with what is overdue, read live. The totals of each status and what went out this month stand above the list.',
    also: 'loan lending lent borrower disbursed outstanding interest rate tenure overdue subsidiary',
    pages: ['/fund-out'],
    may: treasury,
    input: {
      show: choice('Which loans. overdue = active with an instalment past its day unpaid.', ['all', 'active', 'overdue', 'pending_approval', 'repaid', 'cancelled'], 'all'),
      search: text('Words in the borrower, its terms, its tag (LO#16) or the capital’s source.'),
    },
    async run(a, ctx) {
      const [{ loadLoanHub }, hub, supabase] = await Promise.all([import('@/app/(portal)/fund-out/_lib/loan-hub'), import('@/lib/fund-hub'), session()])
      return dealsOf(await loadLoanHub(supabase as unknown as SupabaseClient, ctx.today), hub, a, ctx, 'out')
    },
  }),
  listTool({
    name: 'fund_in',
    title: 'Fund IN',
    area: 'Finance',
    about: 'The capital HOUZS Venture took in from its companies, its directors and others: from whom, how much, what it still owes them, the rate it pays a month, the lock-in, when it came in, into which bank, and where it stands. The totals of each kind and what came in this month stand above the list.',
    also: 'fund source capital borrowed deposit saving director loan lender cost of funds outstanding owe',
    pages: ['/fund-in'],
    may: treasury,
    input: {
      show: choice('Which funds. active = still owed; the rest are the kinds of source.', ['all', 'active', 'subsidiary', 'director_saving', 'director_loan', 'department_pool', 'outsource', 'pending_approval'], 'all'),
      search: text('Words in the lender, its notes or its tag (BI#1).'),
    },
    async run(a, ctx) {
      const [{ loadSourceHub }, hub, supabase] = await Promise.all([import('@/app/(portal)/fund-in/_lib/source-hub'), import('@/lib/fund-hub'), session()])
      return dealsOf(await loadSourceHub(supabase as unknown as SupabaseClient), hub, a, ctx, 'in')
    },
  }),
  tool({
    name: 'loan',
    title: 'A loan',
    area: 'Finance',
    about: 'One loan HOUZS Venture gave, in full: its terms and how they changed, what is still owed, the whole repayment schedule instalment by instalment with what is paid and what is late, every repayment received, and its history.',
    also: 'fund out deal repayment schedule instalment amortisation terms borrower',
    pages: ['/fund-out/[id]'],
    may: treasury,
    input: { deal: needText(DEAL('fund_out', 'the borrower and the amount, e.g. "Carres 200000", or its tag, "LO#16"')) },
    async run(a, ctx) {
      const [{ loadLoanHub }, { loadLoanPage }, { rateWords }, supabase] = await Promise.all([
        import('@/app/(portal)/fund-out/_lib/loan-hub'), import('@/app/(portal)/fund-out/[id]/_lib/loan-page'), import('@/lib/rate-basis'), session(),
      ])
      const id = await dealNamed(a.deal, () => loadLoanHub(supabase as unknown as SupabaseClient, ctx.today), 'loan')
      const l = await loadLoanPage(supabase, ctx.user, id)
      if (!l) throw new ToolProblem(`There is no loan ${a.deal}, or it is not open to this account.`)
      return {
        ...said({
          borrower: l.borrower, status: l.chip, principal: r2(l.principal), rate: l.rate.words ?? rateWords(l.rate.effective, l.rate.basis ?? 'month'), base_rate_percent_a_month: percent(l.rate.base), premium_percent_a_month: percent(l.rate.premium) || null,
          months: l.noFixedTerm ? 'no fixed term' : l.tenureMonths, disbursed: l.disbursementDate, matures: l.maturity, capital_from: l.fundingSource, terms: l.repaymentTerms, minimum_pay_interest_from: l.minPayInterest ? (l.minPayFrom ?? 'the first instalment') : null,
          principal_still_owed: r2(l.outstanding), principal_repaid: r2(l.totalPrincipalPaid), interest_a_month: r2(l.monthlyInterest), interest_left_unpaid: l.interestLeft ? r2(l.interestLeft.owed) : null, interest_waived: l.interestLeft?.waived || null,
          overdue: l.late ? overdueWords({ amount: l.late.outstanding, since: l.late.oldestDue, days: l.late.daysPast }) : null, cancellation_requested: l.pendingCancel ? `${l.pendingCancel.by}, ${l.pendingCancel.at}` : null,
        }),
        ...planOf(l.plan),
        ...said({ terms_over_time: l.termsSegments.length > 1 ? l.termsSegments.map(termsOf) : null, repayments: l.repayments.map(p => said({ date: p.date, kind: p.type, amount: r2(p.amount), note: p.notes })) }),
        steps: l.trail.map(t => said({ step: t.label, by: t.by, at: t.when })), history: l.audit.map(h => `${h.at} · ${h.who} · ${h.what}`),
        ...onPortal(ctx, `/fund-out/${id}`),
      }
    },
  }),
  tool({
    name: 'fund_source',
    title: 'A fund source',
    area: 'Finance',
    about: 'One fund HOUZS Venture took in, in full: its terms and how they changed, what is still owed to the lender, the whole repayment schedule instalment by instalment with what is paid and what is late, every repayment made, and its history.',
    also: 'fund in deal lender repayment schedule instalment terms savings director loan',
    pages: ['/fund-in/[id]'],
    may: treasury,
    input: { deal: needText(DEAL('fund_in', 'the lender and the amount, e.g. "HOUZS Century 98000", or its tag, "BI#1"')) },
    async run(a, ctx) {
      const [{ loadSourceHub }, { loadSourcePage }, supabase] = await Promise.all([import('@/app/(portal)/fund-in/_lib/source-hub'), import('@/app/(portal)/fund-in/[id]/_lib/source-page'), session()])
      const id = await dealNamed(a.deal, () => loadSourceHub(supabase as unknown as SupabaseClient), 'fund source')
      const f = await loadSourcePage(supabase, ctx.user, id)
      if (!f) throw new ToolProblem(`There is no fund source ${a.deal}, or it is not open to this account.`)
      return {
        ...said({
          lender: f.fromWithCode, kind: f.typeLabel, status: f.status.replace(/_/g, ' '), amount: r2(f.amount), rate: f.rate, months: f.lockInMonths ?? 'no fixed term', compounding: f.compound || null, received: f.effectiveDate, matures: f.maturityDate, repaid_in_full_by: f.fullyRepaid,
          bank: f.bank?.label, account: f.account ? `${f.account.code} ${f.account.name}` : null, notes: f.notes, minimum_pay_interest_from: f.minPayInterest ? (f.minPayFrom ?? 'the first instalment') : null,
          principal_still_owed: r2(f.outstanding), principal_repaid: r2(f.totalPrincipalPaid), interest_a_month: r2(f.monthlyInterest), instalment_a_month: r2(f.monthlyPayment) || null, interest_left_unpaid: f.interestLeft ? r2(f.interestLeft.owed) : null, interest_waived: f.interestLeft?.waived || null,
        }),
        ...planOf(f.plan),
        ...said({ terms_over_time: f.termsSegments.length > 1 ? f.termsSegments.map(termsOf) : null, repayments: f.repayments.map(p => said({ date: p.date, kind: p.type, amount: r2(p.amount), voucher: p.voucherNo, note: p.notes })) }),
        steps: f.trail.map(t => said({ step: t.label, by: t.by, at: t.when })), history: f.audit.map(h => `${h.at} · ${h.who} · ${h.what}`),
        ...onPortal(ctx, `/fund-in/${id}`),
      }
    },
  }),
  listTool({
    name: 'invoice_financing',
    title: 'Invoice Financing',
    area: 'Finance',
    about: 'The bankers’ acceptances (BA) drawn for the companies: the borrower, the bank, the face amount, the days and the maturity, what HOUZS Venture charges the borrower, what it owes HOUZS Century and its margin, whether the interest is billed and paid, and each company’s limit with what is used of it. Active ones first, by maturity.',
    also: 'ba bankers acceptance trade financing facility limit maturity bank interest margin',
    pages: ['/ba', '/ba/[id]'],
    may: treasury,
    input: { status: choice('Where it stands.', ['all', 'active', 'settled', 'cancelled'], 'all'), search: text('Words in the reference, the bank, the borrower or the notes.') },
    async run(a, ctx) {
      const [{ readBaRegister }, { baRefOf, baState, calcOf }, full, supabase] = await Promise.all([import('@/app/(portal)/ba/_lib/ba-read'), import('@/lib/fin-app/ba-model'), fullNames(), session()])
      const { rows, limits } = await readBaRegister(supabase as unknown as SupabaseClient)
      const active = rows.filter(r => r.status === 'active')
      const order = { active: 0, settled: 1, cancelled: 2 }
      const shown = rows
        .filter(r => (a.status === 'all' || r.status === a.status) && finds(a.search, baRefOf(r), r.bankName, r.borrower, full(r.borrower), r.notes))
        .sort((x, y) => order[x.status] - order[y.status] || x.maturityDate.localeCompare(y.maturityDate))
      return {
        active: { financings: active.length, face: sum(active, r => r.faceAmount), to_charge_borrowers: sum(active, r => calcOf(r).chargeToBorrower), to_pay_houzs_century: sum(active, r => calcOf(r).oweToHc), margin: sum(active, r => calcOf(r).margin) },
        limits: limits.filter(l => l.limit > 0 || l.used > 0).map(l => ({ company: l.label, limit: r2(l.limit), used: r2(l.used), available: r2(l.limit - l.used) })),
        ...onPortal(ctx, '/ba'),
        rows: shown.map(r => {
          const c = calcOf(r)
          return said({
            reference: baRefOf(r), borrower: full(r.borrower), bank: r.bankName, face: r2(r.faceAmount), from: r.startDate, days: r.tenorDays, matures: r.maturityDate, state: baState(r, ctx.today).words,
            charge_percent_a_month: percent(r.chargeRateMonthly), houzs_century_percent_a_month: percent(r.hcRateMonthly), bank_percent_a_year: percent(r.bankAnnualRate),
            charge_to_borrower: c.chargeToBorrower, owed_to_houzs_century: c.oweToHc, margin: c.margin, collect_at_maturity: c.collectTotal,
            interest_invoice: r.interestInvoice ? `${r.interestInvoice.no ?? 'draft'} (${r.interestInvoice.status})` : null, interest_voucher: r.interestPv ? `${r.interestPv.no ?? 'draft'} (${r.interestPv.status.replace(/_/g, ' ')})` : null,
            documents: r.attachments.map(d => d.name), notes: r.notes,
          })
        }),
      }
    },
  }),
  tool({
    name: 'repayment_schedule',
    title: 'Repayment Schedule',
    area: 'Finance',
    about: 'What falls due in a month on every loan and fund: what to collect and what to pay, instalment by instalment with principal and interest, what is done and what is late, and each company’s month — due, settled, still to settle, overdue — with the net. show "overdue" lists every instalment late, earlier months’ too. An instalment that "rolls in" is interest added to the balance, not cash.',
    also: 'due this month collect pay instalment overdue who must pay repayment calendar net',
    pages: ['/repayment-schedule'],
    may: treasury,
    input: {
      month: month(), company: text('One company, director or lender, by name.'),
      show: choice('Which instalments to list: the month’s own, those late (earlier months’ stand only in the current month), or both.', ['month', 'overdue', 'all'], 'month'),
    },
    async run(a, ctx) {
      const [{ loadRepaymentSchedule }, { monthFigures, monthLists }, { listTotals, statusWords }, { byCompany, figuresOf }, full, supabase] = await Promise.all([
        import('@/app/(portal)/repayment-schedule/_lib/schedule-data'), import('@/app/(portal)/repayment-schedule/_lib/month-lists'), import('@/lib/schedule-list'), import('@/lib/schedule-by-company'), fullNames(), session(),
      ])
      const schedule = await loadRepaymentSchedule(supabase as unknown as SupabaseClient, a.month)
      const f = monthFigures(schedule)
      const { collectList, payList } = monthLists(schedule)
      const late = (r: ListRow) => r.status === 'overdue' || (r.status === 'partial' && r.date < schedule.today)
      const listed = (rows: ListRow[]) => rows.filter(r => finds(a.company, r.counterparty, full(r.counterparty)) && (a.show === 'all' || (a.show === 'overdue' ? late(r) : r.date.slice(0, 7) === a.month)))
      const line = (r: ListRow) => said({
        party: full(r.counterparty), deal: r.detail, due: r.date, instalment: r.no === null ? null : `${r.no} of ${r.months}`, principal: r2(r.principal) || null, interest: r2(r.interest) || null, amount: r.due, received: r.received || null,
        still_owed: r.owed, status: statusWords(r, schedule.today), voucher_with_the_principal: r.pending || null, capital_from: r.source,
      })
      const companies = byCompany({ facts: schedule.deals, collectList, payList, month: schedule.currentYM }).filter(c => finds(a.company, c.name, full(c.name)))
      if (a.company && !companies.length) throw new ToolProblem(`Nothing falls due with ${a.company} in ${a.month}.`)
      const side = (deals: ReadonlySet<string>, rows: ListRow[], due: number, settled: number, open: number) => ({ this_month: due, settled, still_to_settle: open, overdue: listTotals(rows.filter(r => deals.has(r.id)), schedule.today).overdue })
      return {
        month: a.month,
        ...(a.company
          ? {}
          : {
              to_collect: f.toCollect, to_pay: f.toPay, net: f.netMonth, collected: f.collected, paid: f.paid, late_or_short_this_month: { to_collect: f.shortCollect, to_pay: f.shortPay },
              overdue_of_every_month: { to_collect: listTotals(collectList, schedule.today).overdue, to_pay: listTotals(payList, schedule.today).overdue },
            }),
        by_company: companies.map(c => {
          const g = figuresOf(c.deals)
          const of = (which: 'collect' | 'pay') => new Set(c.deals.filter(d => d.side === which).map(d => d.id))
          const [collect, pay] = [of('collect'), of('pay')]
          return {
            company: full(c.name),
            ...(collect.size ? { collect: side(collect, collectList, g.nowCollect, g.settledCollect, g.openCollect) } : {}),
            ...(pay.size ? { pay: side(pay, payList, g.nowPay, g.settledPay, g.openPay) } : {}),
            net_cash_so_far: g.net,
          }
        }),
        listed: a.show, collect: listed(collectList).map(line), pay: listed(payList).map(line),
        ...onPortal(ctx, '/repayment-schedule', { month: a.month }, filesFor(ctx.user, 'treasury')),
      }
    },
  }),
  tool({
    name: 'company_monthly_statements',
    title: 'Statements',
    area: 'Finance',
    about: 'The monthly statements HOUZS Venture sends its companies: for a month, each company’s invoices, contra (loan repayments and savings interest set off) and net, and whether it is a draft, issued or paid. Name a company for its statement line by line. A positive net is what the company pays.',
    also: 'consolidated statement of account contra net amount subsidiary month issue',
    pages: ['/statements/monthly', '/statements/[id]'],
    may: treasury,
    input: { month: optionalMonth('YYYY-MM. The newest month that has statements when left out.'), company: text('One company, by name or code.') },
    async run(a, ctx) {
      const [{ readStatement, readStatementList, statementCategory }, { statementMonths, statementsMonth, statementsSummary }, { officeTime }, supabase] = await Promise.all([
        import('@/app/(portal)/statements/_lib/statement-read'), import('@/lib/billing-sheet'), import('@/lib/office-time'), session(),
      ])
      const db = supabase as unknown as SupabaseClient
      const { statements, companies } = await readStatementList(db)
      const months = statementMonths(statements)
      const of = statementsMonth(a.month, months, ctx.month)
      const shown = statements.filter(s => s.period_month.slice(0, 7) === of)
      const nameOf = (id: string) => companies.get(id)?.name ?? 'Unknown company'
      const files = onPortal(ctx, '/statements/monthly', { period: of }, filesFor(ctx.user, 'treasury'))
      if (!shown.length) return { month: of, statements: `None for ${of}. There are statements for ${months.join(', ') || 'no month'}.`, ...files }
      if (a.company) {
        const one = theOne(shown, a.company, s => [nameOf(s.company_id), companies.get(s.company_id)?.code ?? ''], `company with a statement for ${of}`)
        const read = await readStatement(db, one.id)
        if (!read) throw new ToolProblem('That statement could not be read.')
        const lines = (which: typeof read.invoiceLines) => which.map(l => said({ kind: statementCategory(l.category_code), what: l.description, amount: r2(Number(l.amount)) }))
        return {
          month: of, company: nameOf(one.company_id), status: one.status, ...(read.statement.issued_at ? { issued: officeTime(read.statement.issued_at).format('YYYY-MM-DD') } : {}),
          invoices: r2(Number(one.total_invoice)), contra: r2(Number(one.total_contra)), net: r2(Number(one.net_amount)), invoice_lines: lines(read.invoiceLines), contra_lines: lines(read.contraLines), ...onPortal(ctx, `/statements/${one.id}`),
        }
      }
      const s = statementsSummary(statements, of)
      return {
        month: of, invoices: s.invoice, contra: s.contra, net: s.net,
        statements: shown.map(x => ({ company: nameOf(x.company_id), status: x.status, invoices: r2(Number(x.total_invoice)), contra: r2(Number(x.total_contra)), net: r2(Number(x.net_amount)) })),
        drafts_of_every_month: s.draft, months_with_statements: months, ...files,
      }
    },
  }),
]

const POOLS: readonly PortalTool[] = [
  tool({
    name: 'department_pools',
    title: 'Dept Pool',
    area: 'Finance',
    about: 'Every department’s pool. As cash (the default): what each pool holds, all that ever came in and went out, the staff cost HR submitted, the Venture (Office) pool, how much of each bank is whose, and the total, which is the money in the bank. As profit: each department’s revenue, cost, expenses, what other departments billed it and its net margin, from the start to the end of this month.',
    also: 'department pool balance marketing hr finance director office revenue department it venture budget money left accrual net margin each department',
    pages: ['/dept-pool'],
    may: everyPool,
    input: { basis: choice('cash = what each pool holds; profit = its accrual P&L to date.', ['cash', 'profit'], 'cash') },
    async run(a, ctx) {
      const [{ DEPT_NAME_TO_SLUG, readPoolAccrual, readPoolCash }, supabase] = await Promise.all([import('@/app/(portal)/dept-pool/_lib/pool-read'), session()])
      if (a.basis === 'profit') {
        const p = await readPoolAccrual(supabase, ctx.user, `${ctx.month}-01`)
        const row = (department: string, x: DeptPoolAccrual) => ({ department, revenue: r2(x.revenue), cost: r2(x.cost), expenses: r2(x.expense), billed_by_other_departments: r2(x.interBilling), net_margin: r2(x.netMargin) })
        return {
          basis: 'profit, all time to the end of this month', net_margin: r2(p.totalNetMargin),
          departments: [...p.rows.map(d => row(d.dept.name, d.a)), ...(p.ventureAccrual ? [row('Venture (Office)', p.ventureAccrual)] : [])],
          ...onPortal(ctx, '/dept-pool', { basis: 'accrual' }),
        }
      }
      const p = await readPoolCash(supabase, ctx.user)
      const state: Record<string, string> = { pending: 'waiting for the Principal', approved_for_execution: 'approved', executed: 'executed' }
      return {
        basis: 'cash', total_in_the_bank: r2(p.totalDeployed),
        departments: [
          ...p.visible.map(d => {
            const io = p.inOutByDept.get(d.id)
            const hr = p.latestHr.get(d.id)
            return {
              department: d.name, balance: r2(p.balanceMap.get(d.id) ?? 0), in_all_time: r2(io?.in_amt ?? 0), out_all_time: r2(io?.out_amt ?? 0),
              ...said({ staff_cost_submitted_and_approved: r2(p.costingByDept.get(d.id) ?? 0) || null, latest_staff_cost_submission: hr ? `${hr.period.slice(0, 7)}, ${state[hr.state] ?? hr.state}` : null, own_page: DEPT_NAME_TO_SLUG[d.name] ? 'department_pool' : null }),
            }
          }),
          ...(p.ventureCash ? [{ department: 'Venture (Office)', balance: r2(p.ventureCash.balance), in_all_time: r2(p.ventureCash.in_amt), out_all_time: r2(p.ventureCash.out_amt), own_page: 'venture_pool_ledger' }] : []),
        ],
        ...(p.perBankBreakdown
          ? {
              by_bank: p.perBankBreakdown.banks.map(b => ({
                bank: b.name, total: r2(p.perBankBreakdown!.totals.perBank[b.code] ?? 0),
                of_which: Object.fromEntries(p.perBankBreakdown!.rows.filter(x => Math.abs(x.perBank[b.code] ?? 0) >= 0.005).map(x => [x.label, r2(x.perBank[b.code])])),
              })),
            }
          : {}),
        ...onPortal(ctx, '/dept-pool'),
      }
    },
  }),
  listTool({
    name: 'department_pool',
    title: 'A department’s pool',
    area: 'Finance',
    about: 'One department’s pool — Marketing, HR, Finance or Director Office: what it holds, what came in and went out in a month, the month’s profit and loss (what it billed, what it spent, what other departments billed it), and its latest 200 movements, newest first, each with what it was for. The other departments’ balances are in department_pools, their month-by-month figures in department_statement.',
    also: 'department pool of marketing balance history transactions in out np net profit opex expenses pending charges',
    pages: ['/dept-pool/[slug]', '/dept-pool/marketing'],
    may: everyPool,
    input: {
      department: needText('Marketing, HR, Finance or Director Office.'),
      month: optionalMonth('The month of the in, the out and the profit, YYYY-MM; its movements alone are then listed. This month, and every movement, when left out.'),
      direction: choice('Which movements.', ['all', 'in', 'out'], 'all'), search: text('Words in a movement: a voucher, a payee, what it was for.'),
    },
    async run(a, ctx) {
      const [read, { DEPT_NAME_TO_SLUG }, { officeTime }, supabase] = await Promise.all([import('@/app/(portal)/dept-pool/_lib/dept-read'), import('@/app/(portal)/dept-pool/_lib/pool-read'), import('@/lib/office-time'), session()])
      const name = theOne(Object.keys(DEPT_NAME_TO_SLUG), a.department, n => [n], 'department with a pool page')
      const { data: dept } = await supabase.from('departments').select('id').eq('name', name).single()
      if (!dept) throw new ToolProblem(`${name} could not be read.`)
      const seesPayroll = listsPayrollByPerson(ctx.user)
      const period = `${a.month ?? ctx.month}-01`
      const profit = async () => {
        if (name === 'Marketing') {
          const p = await read.readMarketingMonth(supabase, { deptId: dept.id, period })
          return { revenue: r2(p.revenue), total_out: r2(p.expenses), of_which_staff: r2(p.opex), staff: p.headcount, net_profit: r2(p.netProfit) }
        }
        const p = await read.readDeptPnl(supabase, { deptId: dept.id, deptName: name, period })
        return said({
          revenue: r2(p.revenue), settled_charges_of_other_departments: r2(p.settledIb), pending_charges_of_other_departments: r2(p.pendingIb), other_expenses: r2(p.directExp), net: r2(p.net),
          pending_charges: p.pendingInvoiceRows.map(i => ({ invoice: i.invoice_no, from: read.BILLING_LABEL[i.billing_mode] ?? i.billing_mode, amount: r2(Number(i.total_amount)) })),
        })
      }
      const [balance, moved, pnl, history] = await Promise.all([
        read.readPoolBalance(supabase, dept.id), read.readPoolMonth(supabase, dept.id, period), profit(), read.readPoolHistory(supabase, { deptId: dept.id, filter: a.direction, seesPayroll }),
      ])
      const rows = history.map(h => said({
        date: officeTime(h.created_at).format('YYYY-MM-DD'), direction: read.isPoolIn(h.transaction_type) ? 'in' : 'out', amount: r2(Number(h.amount)), for_month: h.period_month?.slice(0, 7),
        what: h.description?.replace(/(\d+) 笔/, '$1 payments').replace(' · 只显示总数', ' · total only'),
      }))
      return {
        department: name, balance: r2(balance), month: period.slice(0, 7), came_in: r2(moved.monthIn), went_out: r2(moved.monthOut), profit_and_loss: pnl,
        ...onPortal(ctx, `/dept-pool/${DEPT_NAME_TO_SLUG[name]}`, { tab: 'history' }),
        rows: rows.filter(r => (!a.month || r.date?.slice(0, 7) === a.month) && finds(a.search, r.what)),
      }
    },
  }),
  tool({
    name: 'department_statement',
    title: 'A department’s statement',
    area: 'Finance',
    about: 'A department’s own Cash Flow or Profit & Loss month by month, as its page under Dept Pool draws it: Venture, Marketing, Finance, HR, Director Office, IT, Revenue Department and any added since. It may run back eleven months, across the financial year.',
    also: 'department cash flow p&l pnl trend twelve months revenue department it marketing hr finance venture',
    pages: ['/dept-pool/statements/[seg]'],
    may: user => canDo(user, 'reports', 'view') && canDo(user, 'dept_pool', 'view'),
    input: {
      department: needText('The department, by name.'), statement: choice('Which of the two.', ['cash_flow', 'profit_and_loss'], 'cash_flow'),
      from: optionalMonth('First month, YYYY-MM, up to eleven months before the last. The financial year’s first month when left out.'), to: month('Last month, YYYY-MM. This month when left out.'),
    },
    async run(a, ctx) {
      const [{ loadMonthlyCashFlow, loadMonthlyPnl }, { statementDepts, statementPeriod }, { crossYearFromChoices }, { primedRegistryRows }, { segmentFilterFor }, supabase] = await Promise.all([
        import('@/lib/monthly-statements'), import('@/lib/dept-statements'), import('@/lib/report-range'), import('@/lib/dept-registry'), import('@/app/(portal)/reports/_components/report-segments'), session(),
      ])
      const dept = theOne(statementDepts(primedRegistryRows()), a.department, d => [d.label, d.segment], 'department')
      const choices = crossYearFromChoices(a.to)
      if (a.from && !choices.includes(a.from)) throw new ToolProblem(`from is a month between ${choices[0]} and ${a.to}.`)
      const profit = a.statement === 'profit_and_loss'
      const { range } = statementPeriod({ view: profit ? 'pnl' : 'cash-flow', period: a.to, from: a.from }, ctx.month)
      const args = { year: range.year, throughMonth: range.throughMonth, segment: segmentFilterFor(dept.segment), consolidated: false, ...(range.buildFrom ? { from: range.buildFrom } : {}) }
      const links = onPortal(ctx, `/dept-pool/statements/${dept.slug}`, { view: profit ? 'pnl' : undefined, period: range.to, from: range.wholeYear ? undefined : range.from })
      const head = { department: dept.label, statement: profit ? 'Profit & Loss by month' : 'Cash Flow by month', from: range.from, to: range.to }
      if (profit) {
        const { data, rows } = await loadMonthlyPnl(supabase, args)
        const { lines, pick } = await matrixOf(data, rows, range.from)
        const net = rows.find(r => r.key === 'NET_INCOME')?.values
        return { ...head, revenue: pick(data.salesByColumn), ...(net ? { net_profit: pick(net) } : {}), lines, ...links }
      }
      const { data, rows } = await loadMonthlyCashFlow(supabase, args)
      const { lines, pick } = await matrixOf(data, rows, range.from)
      return {
        ...head, opening_cash: pick(data.openingByCol, 'OPENING_CASH').total, money_in: pick(data.inflowTotalByCol).total, money_out: pick(data.outflowTotalByCol).total, net_change: pick(data.netChangeByCol).total,
        closing_cash: pick(data.closingByCol, 'CLOSING_CASH').total, lines, ...links,
      }
    },
  }),
  tool({
    name: 'staff_cost_submissions',
    title: 'HR Past Month Submission',
    area: 'Finance',
    about: 'The staff cost HR submitted each month, department by department — how many staff, basic, the employer’s contributions, allowances and the total — with when it was submitted, by whom, and whether the Principal approved it and it was executed. Totals of departments, never one person’s.',
    also: 'hr cost submission costing department staff cost ctc monthly payroll total executed approved',
    pages: ['/dept-pool/submissions'],
    may: user => can(user, 'dept_pool'),
    input: { month: optionalMonth('One month, YYYY-MM. Every month submitted when left out.') },
    async run(a, ctx) {
      const [{ readHrSubmissions }, { officeTime }, supabase] = await Promise.all([import('@/app/(portal)/dept-pool/_lib/dept-read'), import('@/lib/office-time'), session()])
      const state: Record<string, string> = { pending: 'waiting for the Principal', approved_for_execution: 'approved', executed: 'executed' }
      const all = (await readHrSubmissions(supabase)).filter(s => !a.month || s.period_month.startsWith(a.month))
      return {
        submissions: all.map(s => {
          const departments = Object.entries(s.dept_summaries ?? {}).map(([department, d]) => ({
            department, staff: d.staff_count ?? 0, basic: r2(Number(d.total_basic ?? 0)), employer_contributions: r2(Number(d.total_statutory ?? 0)), allowance: r2(Number(d.total_allowance ?? 0)), total: r2(Number(d.total_ctc ?? 0)),
          }))
          return { month: s.period_month.slice(0, 7), status: state[s.execution_state] ?? s.execution_state, total: sum(departments, d => d.total), ...said({ submitted: officeTime(s.submitted_at).format('YYYY-MM-DD HH:mm'), by: s.submitted_by_name }), departments: departments.sort((x, y) => y.total - x.total) }
        }),
        ...onPortal(ctx, '/dept-pool/submissions'),
      }
    },
  }),
  listTool({
    name: 'venture_pool_ledger',
    title: 'Venture Pool',
    area: 'Finance',
    about: 'HOUZS Venture’s own cash, the Venture (Office) pool: its balance, what came in and went out in a month, the last twelve months, and every movement — loans, funds, repayments, expenses — newest first.',
    also: 'venture office pool treasury balance movements in out corporate cash ledger',
    pages: ['/venture-pool'],
    may: user => can(user, 'venture_pool'),
    input: { month: optionalMonth('Its month in and out, YYYY-MM; that month’s movements alone are then listed. This month, and every movement, when left out.'), search: text('Words in a movement or its kind.') },
    async run(a, ctx) {
      const [{ readVenturePool }, supabase] = await Promise.all([import('@/app/(portal)/venture-pool/_lib/venture-read'), session()])
      const { shiftMonth } = await import('@/lib/report-range')
      const of = a.month ?? ctx.month
      const p = await readVenturePool(supabase, `${of}-01`)
      const rows = p.lines
        .filter(l => (!a.month || l.date.startsWith(a.month)) && finds(a.search, l.description, l.type))
        .sort((x, y) => y.date.localeCompare(x.date))
        .map(l => ({ date: l.date, kind: l.type, direction: l.dir, amount: r2(Math.abs(l.amount)), what: l.description }))
      return {
        balance: r2(p.balance), note: 'What its lines at the bank come to. department_pools adds what departments paid it without a bank movement.', month: of, came_in: r2(p.monthIn), went_out: r2(p.monthOut), net: r2(p.netChange),
        twelve_months: Object.fromEntries(p.trend.map((t, i) => [shiftMonth(of, i - p.trend.length + 1), { in: t.in, out: t.out }])),
        listed: { count: rows.length, in: sum(rows.filter(r => r.direction === 'in'), r => r.amount), out: sum(rows.filter(r => r.direction === 'out'), r => r.amount) },
        ...onPortal(ctx, '/venture-pool', {}, { formats: ['xlsx'] }), rows,
      }
    },
  }),
  tool({
    name: 'invoice_pool',
    title: 'Invoice Payout Pool',
    area: 'Finance',
    about: 'The part of the directors’ salary kept aside to be paid against their invoices: the pool’s balance and its latest hundred movements — what each director’s salary put in and what was released.',
    also: 'director invoice 25% outsource payout pool accumulate release',
    pages: ['/invoice-pool'],
    // One named director's payout: the page asks Treasury with Payroll payouts.
    may: user => treasury(user) && canSeePayrollPayouts(user),
    async run(_a, ctx) {
      const [{ readInvoicePayoutPool }, { officeTime }, supabase] = await Promise.all([import('@/app/(portal)/invoice-pool/_lib/invoice-pool-read'), import('@/lib/office-time'), session()])
      const { transactions, balance } = await readInvoicePayoutPool(supabase)
      return {
        balance: r2(balance),
        movements: (transactions ?? []).map(t => said({
          date: officeTime(t.created_at).format('YYYY-MM-DD'), kind: t.transaction_type.replace(/_/g, ' '), director: (t.directors as { name: string } | null)?.name, what: t.description, amount: r2(Number(t.amount)), direction: t.transaction_type === 'accumulate' ? 'in' : 'out',
        })),
        ...onPortal(ctx, '/invoice-pool'),
      }
    },
  }),
]

const BOOKS: readonly PortalTool[] = [
  tool({
    name: 'bank_reconciliation',
    title: 'Bank Reconciliation',
    area: 'Finance',
    about: 'Whether the bank agrees with the books. Without a month: each bank’s balance against the general ledger, and every month reconciled so far with how many of its statement lines are cleared. With a month (and a bank): the walk from the bank’s closing balance to the ledger’s, whether it ties, and every item still open — payments not yet presented, receipts not yet banked, and what is at the bank but not in the books.',
    also: 'recon reconcile bank statement matched unmatched outstanding cheque tie difference gl',
    pages: ['/reconciliation', '/reconciliation/[sessionId]', '/reconciliation/[sessionId]/report'],
    may: books,
    input: { month: optionalMonth('The statement month, YYYY-MM.'), bank: text('One bank, by name: Hong Leong, Alliance.') },
    async run(a, ctx) {
      const [{ readReconHub }, { fetchReconReport }, supabase] = await Promise.all([import('@/app/(portal)/reconciliation/_lib/recon-read'), import('@/lib/recon-report-data'), session()])
      const db = supabase as unknown as SupabaseClient
      const { banks, sessions } = await readReconHub(db)
      const theirs = sessions.filter(s => finds(a.bank, s.bank) && (!a.month || s.periodMonth.startsWith(a.month)))
      const line = (s: ReconSessionRow) => ({ bank: s.bank, month: s.periodMonth.slice(0, 7), status: s.status, cleared: `${s.cleared} of ${s.total} statement lines` })
      if (!a.month) {
        return {
          banks: banks.filter(b => finds(a.bank, b.bank_name)).map(b => ({ bank: b.bank_name, account: b.gl_account_code, balance: r2(b.current_balance), general_ledger: r2(b.gl), difference: r2(b.current_balance - b.gl) })),
          months: theirs.map(line), ...onPortal(ctx, '/reconciliation'),
        }
      }
      if (!theirs.length) throw new ToolProblem(`No statement of ${a.month}${a.bank ? ` for ${a.bank}` : ''} was uploaded. There are ${sessions.map(s => `${s.bank} ${s.periodMonth.slice(0, 7)}`).join(', ') || 'none'}.`)
      // The bank's own statement names each payee, so for a reader of payroll by department the lines stand without their words.
      const words = listsPayrollByPerson(ctx.user)
      const items = (of: ReconReportItem[]) => of.map(i => said({ date: i.date, entry: i.ref, party: words ? i.party : null, what: words ? i.description : null, amount: r2(i.amount), ignored: i.ignored || null }))
      const reports = await Promise.all(theirs.map(async s => {
        const report = await fetchReconReport(db, ctx.user, s.id)
        if (!report) return line(s)
        const m = report.model
        return {
          ...line(s), statement_opening: m.statementOpening, statement_closing: m.statementClosing,
          receipts_in_the_books_not_at_the_bank: r2(m.sums.bookReceipts), payments_in_the_books_not_at_the_bank: r2(m.sums.bookPayments), receipts_at_the_bank_not_in_the_books: r2(m.sums.stmtReceipts), payments_at_the_bank_not_in_the_books: r2(m.sums.stmtPayments),
          bank_balance_after_these: m.adjustedBank, general_ledger: r2(m.glClosing), difference: m.diff, ties: m.tie,
          ...said({
            payments_not_yet_presented: items(m.outstandingPayments), receipts_not_yet_banked: items(m.outstandingReceipts), bank_payments_not_in_the_books: items(m.stmtPaymentsNotInBooks), bank_receipts_not_in_the_books: items(m.stmtReceiptsNotInBooks),
          }),
          ...onPortal(ctx, `/reconciliation/${s.id}/report`, {}, {}),
        }
      }))
      return { month: a.month, ...(words ? {} : { note: 'This account reads payroll by department, so the lines stand without their words.' }), reports }
    },
  }),
  listTool({
    name: 'journal_vouchers',
    title: 'Journal Entries',
    area: 'Finance',
    about: 'The journal vouchers posted by hand and the payroll accruals the portal posts by itself, newest first: number, date, what for, the department and the amount. Entries a voucher, a receipt or an invoice posts are in general_ledger.',
    also: 'jv je manual journal adjustment accrual depreciation posting',
    pages: ['/reconciliation/journal-entries'],
    may: books,
    input: { search: text('Words in the number, the description or the department.'), ...PERIOD },
    async run(a, ctx) {
      const [{ readJournalList }, names, supabase] = await Promise.all([import('@/app/(portal)/reconciliation/journal-entries/_lib/jv-read'), segments(), session()])
      const days = periodOf(a, { from: undefined, to: undefined })
      const all = await readJournalList(supabase)
      if (!all) throw new ToolProblem('The journal entries could not be read.')
      const rows = all
        .filter(e => (!days.from || e.transaction_date >= days.from) && (!days.to || e.transaction_date <= days.to))
        .map(e => said({ number: e.entry_no, date: e.transaction_date, what: e.description, department: segmentName(names, e.segment), amount: r2(e.total_amount), lines: e.lineCount, posted_by_itself: e.auto || null }))
        .filter(r => finds(a.search, r.number, r.what, r.department))
      return { listed: { count: rows.length, amount: sum(rows, r => r.amount) }, ...onPortal(ctx, '/reconciliation/journal-entries'), rows }
    },
  }),
  tool({
    name: 'journal_voucher',
    title: 'A journal entry',
    area: 'Finance',
    about: 'One journal voucher or payroll accrual by its number: its date, what it was for, the department, and every line with its account, debit and credit.',
    also: 'jv je journal lines debit credit detail',
    pages: ['/reconciliation/journal-entries/[id]'],
    may: books,
    input: { number: needText('Its number, e.g. JE-202611-1593.') },
    async run(a, ctx) {
      const [{ readJournalVoucher }, names, supabase] = await Promise.all([import('@/app/(portal)/reconciliation/journal-entries/_lib/jv-read'), segments(), session()])
      const id = await numbered(a.number, 'journal entry', like => supabase.from('journal_entries').select('id, number:entry_no').ilike('entry_no', like).order('entry_no', { ascending: false }).limit(12))
      const read = await readJournalVoucher(supabase, id)
      if (!read) throw new ToolProblem(`${a.number} was posted by a voucher, a receipt or an invoice: general_ledger with search "${a.number}" gives its lines.`)
      const lines = read.lines.map(l => said({ account: `${l.account_code} ${read.nameOf.get(l.account_code) ?? ''}`.trim(), what: l.description, debit: r2(Number(l.debit ?? 0)) || null, credit: r2(Number(l.credit ?? 0)) || null }))
      return {
        ...said({ number: read.entry.entry_no, date: read.entry.transaction_date, what: read.entry.description, department: segmentName(names, read.entry.segment), kind: read.entry.reference_type === 'payroll_accrual' ? 'payroll accrual' : 'posted by hand' }),
        total_debit: sum(lines, l => l.debit), total_credit: sum(lines, l => l.credit), lines, ...onPortal(ctx, `/reconciliation/journal-entries/${id}`),
      }
    },
  }),
  tool({
    name: 'fixed_assets',
    title: 'Fixed Assets',
    area: 'Finance',
    about: 'The fixed assets and their depreciation for a financial year, class by class: each asset’s cost brought forward, added, disposed of and carried forward, its depreciation the same way, the year’s charge and the net book value — with the totals.',
    also: 'ppe property plant equipment depreciation schedule register net book value nbv furniture computer renovation',
    pages: ['/reconciliation/fixed-assets'],
    may: books,
    input: { year: optionalMonth('Any month of the financial year (July to June), YYYY-MM. The current year when left out.') },
    async run(a, ctx) {
      const [{ faDataOf, figuresOf, listingOf, sumRows }, { fyEndOf, fyLabel, fyStartOf }, supabase] = await Promise.all([import('@/lib/fixed-assets'), import('@/lib/fiscal-year'), session()])
      const { data: raw, error } = await supabase.rpc('fa_read' as never)
      if (error) throw new ToolProblem('The fixed assets could not be read.')
      const data = faDataOf(raw)
      const from = fyStartOf(a.year ?? ctx.month)
      const end = fyEndOf(from)
      const asAt = end < ctx.month ? end : ctx.month
      const groups = listingOf(data, from, asAt)
      const monthly = new Map(figuresOf(data, asAt).map(f => [f.asset.id, f.monthly]))
      const figures = (x: Omit<ListingRow, 'asset' | 'rate'>) => ({
        cost_brought_forward: r2(x.costBf), added: r2(x.addition), disposed: r2(x.disposal), cost: r2(x.costCf), depreciation_brought_forward: r2(x.accBf), charge_this_year: r2(x.charge), depreciation: r2(x.accCf), net_book_value: r2(x.nbv),
      })
      return {
        financial_year: fyLabel(from), as_at_end_of: asAt, total: figures(sumRows(groups.map(g => g.total))),
        classes: groups.map(g => ({
          class: g.cls.name, rate_percent_a_year: g.cls.ratePct, account: g.cls.assetAccount, total: figures(g.total),
          assets: g.rows.map(x => said({ asset: x.asset.name, bought: x.asset.inServiceDate, voucher: x.asset.voucher, rate_percent_a_year: x.rate === g.cls.ratePct ? null : x.rate, charge_a_month: monthly.get(x.asset.id), disposed_on: x.asset.disposedOn, not_yet_in_the_register: x.asset.draft || null, ...figures(x) })),
        })),
        ...onPortal(ctx, '/reconciliation/fixed-assets', { fy: a.year ? from : undefined }, { params: { fy: from }, formats: ['xlsx'] }),
      }
    },
  }),
  listTool({
    name: 'gl_accounts',
    title: 'Chart of Accounts',
    area: 'Finance',
    about: 'The general ledger’s accounts: code, name, type (asset, liability, equity, revenue, cost, other income, expense), the heading each stands under, its cash-flow kind, and whether it is still in use.',
    also: 'coa gl account code category list accounts',
    pages: ['/settings'],
    tabs: ['fin.chart_of_account'],
    may: user => can(user, 'categories'),
    input: {
      type: choice('One type of account.', ['all', 'asset', 'fixed_asset', 'liability', 'equity', 'revenue', 'cost', 'other_income', 'expense'], 'all'),
      search: text('Words in the code or the name.'), unused: flag('Accounts no longer in use too.'),
    },
    async run(a, ctx) {
      const [{ readAccountRows }, { typeLabel }, supabase] = await Promise.all([import('@/app/(portal)/settings/_lib/accounts-read'), import('@/lib/coa'), session()])
      const all = await readAccountRows(supabase)
      const nameOf = new Map(all.map(c => [c.code, c.name]))
      const rows = all.filter(c => (a.unused || c.is_active) && (a.type === 'all' || c.type === a.type) && finds(a.search, c.code, c.name))
      return {
        in_use: all.filter(c => c.is_active).length, no_longer_in_use: all.filter(c => !c.is_active).length, ...onPortal(ctx, '/settings', { tab: 'accounts' }),
        rows: rows.map(c => said({ code: c.code, name: c.name, type: typeLabel(c.type), under: c.parent_code ? `${c.parent_code} ${nameOf.get(c.parent_code) ?? ''}`.trim() : null, cash_flow: c.cash_flow_category, in_use: c.is_active })),
      }
    },
  }),
  tool({
    name: 'opex',
    title: 'OPEX',
    area: 'Finance',
    about: 'What a department’s payroll costs in a month — basic, KPI, allowance and the employer’s contributions — person by person, with the twelve months up to it. Without a department, every department’s total for the month.',
    also: 'operating expense staff cost payroll department salary cost employer epf socso headcount ctc',
    pages: ['/opex'],
    may: user => can(user, 'opex') && canDo(user, 'opex', 'view'),
    input: { department: text('One department, by name.'), month: month() },
    async run(a, ctx) {
      const [{ readDeptOpex, readOpexDepartments }, { sees }, supabase] = await Promise.all([import('@/app/(portal)/opex/_lib/opex-read'), import('@/lib/sensitive'), session()])
      const departments = await readOpexDepartments(supabase)
      const period = `${a.month}-01`
      if (!a.department) {
        const all = await Promise.all(departments.map(async d => ({ department: d.name, ...(await readDeptOpex(supabase, d.id, period, 1)) })))
        return { month: a.month, total: sum(all, d => d.monthOpex), departments: all.map(d => ({ department: d.department, staff: d.currentRows.length, opex: r2(d.monthOpex) })), ...onPortal(ctx, '/opex') }
      }
      const dept = theOne(departments, a.department, d => [d.name], 'department')
      const { trend, currentRows, monthOpex } = await readDeptOpex(supabase, dept.id, period)
      const figures = (x: { basic: number; kpi: number; allowance: number; erStat: number; total: number }) => ({ basic: r2(x.basic), kpi: r2(x.kpi), allowance: r2(x.allowance), employer_contributions: r2(x.erStat), total: r2(x.total) })
      const total = currentRows.reduce((t, r) => ({ basic: t.basic + r.basic, kpi: t.kpi + r.kpi, allowance: t.allowance + r.allowance, erStat: t.erStat + r.erStat, total: t.total + r.total }), { basic: 0, kpi: 0, allowance: 0, erStat: 0, total: 0 })
      return {
        department: dept.name, month: a.month, opex: r2(monthOpex), staff: currentRows.length, of_which: figures(total),
        // One person's pay only for a title that may see salaries.
        ...(sees(ctx.user, 'salary') ? { people: currentRows.map(r => ({ name: r.name, ...figures(r) })) } : {}),
        twelve_months: Object.fromEntries(trend.map(([m, v]) => [m.slice(0, 7), r2(v)])), ...onPortal(ctx, '/opex', { dept: dept.id }),
      }
    },
  }),
]

export const FINANCE: readonly PortalTool[] = [...REPORTS, ...MONEY, ...BILLING, ...TREASURY, ...POOLS, ...BOOKS]
