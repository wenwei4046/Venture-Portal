import type { SupabaseClient } from '@supabase/supabase-js'
import { officeTime } from '@/lib/office-time'
import { canDo } from '@/lib/permission-actions'
import { can } from '@/lib/permissions'
import { overviewFor } from '@/lib/surfaces'
import type { PersonRead } from '@/app/(portal)/team/people/_lib/roster-read'
import type { BoardRead } from '@/lib/hiring/board'
import type { User } from '@/types'
import { ToolProblem, choice, flag, listTool, month, needText, optionalMonth, text, tool, wholeNumber, type PortalTool } from '../tool'
import { finds, onPortal, r2, said, sum } from './shape'

/**
 * HR's pages as tools (2026-12-25): each runs its page's own reader. No NRIC, bank account number, file link or guest code
 * is put in an answer, whoever asks: everything here leaves the portal for the AI provider.
 */

/** The reads of the portal's pages want the server client; inside a tool that is this person's session. */
async function session() {
  const { createClient } = await import('@/lib/supabase/server')
  return createClient()
}

/** A payroll month as the database keeps it: its first day. */
const first = (m: string) => `${m}-01`
const moment = (at: string | null | undefined) => (at ? officeTime(at).format('YYYY-MM-DD HH:mm') : null)
/** A figure worth a line of its own: 0 says nothing. */
const some = (n: number | null | undefined) => (n ? r2(n) : null)

const plain = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')
/** Every word of the first is a word of the second: ANTHONY is in "Lee Hong Chang ANTHONY". */
const within = (short: string, long: string) => { const words = new Set(plain(long).split(' ')); return plain(short).split(' ').every(w => words.has(w)) }
/** Is this who somebody means? The roster lists a full name, payroll and the chart the one on the IC: one inside the other is the same person. */
const means = (wanted: string | undefined, ...names: readonly (string | null | undefined)[]) => !wanted || names.some(n => !!n && (finds(wanted, n) || within(n, wanted)))

/** A reader's answer, or why it was refused, in its own words. */
function dataOf<T>(read: { ok: true; data: T } | { ok: false; reason: string }): T {
  if (!read.ok) throw new ToolProblem(read.reason)
  return read.data
}

/** The hiring board, or why it was refused. */
function boardOf(read: BoardRead) {
  if (!read.ok) throw new ToolProblem(read.reason)
  return read.board
}

/** Answers somebody typed under a label of HR's own: an IC, a passport or an account number among them is left out. */
const withoutIds = <T extends { label: string }>(answers: readonly T[]) => answers.filter(a => !/\b(nric|ic|passport)\b|account/i.test(a.label))

/** One row by the name (or code) somebody typed: the whole of it first, then every word of it, then a name inside a longer one. */
function pickOne<T>(rows: readonly T[], wanted: string, wordsOf: (row: T) => readonly (string | null | undefined)[], what: string): T {
  const steps = [(w: string) => plain(w) === plain(wanted), (w: string) => finds(wanted, w), (w: string) => within(w, wanted)]
  const found = steps.map(is => rows.filter(r => wordsOf(r).some(w => !!w && is(w)))).find(some => some.length) ?? []
  if (found.length === 1) return found[0]
  const names = (list: readonly T[]) => `${[...new Set(list.map(r => wordsOf(r)[0]))].slice(0, 30).join(', ')}${list.length > 30 ? ' …' : ''}`
  if (found.length > 1) throw new ToolProblem(`${wanted} is more than one ${what}: is it ${names(found)}?`)
  throw new ToolProblem(`There is no ${what} ${wanted} here.${rows.length && rows.length <= 80 ? ` It is one of ${names(rows)}.` : ''}`)
}
/** The department a name stands for, among these. */
const pickDepartment = (names: readonly string[], wanted: string) => pickOne([...new Set(names)].sort(), wanted, n => [n], 'department')

/** One person of the roster by name or staff code: somebody who left only when nobody here is meant. */
function pickPerson(people: readonly PersonRead[], wanted: string) {
  const wordsOf = ({ person, record }: PersonRead) => [person.name, person.icName, person.code, record.first_name]
  const here = people.filter(p => p.person.active)
  return pickOne(here.some(p => means(wanted, ...wordsOf(p))) ? here : people, wanted, wordsOf, 'person on the roster').person
}

/** A figure a page's model keeps as its own words ("RM 9,500", "16", "3 pax"); null for its dash. */
const figureOf = (words: string) => { const n = /^(?:RM )?([\d,]+(?:\.\d+)?)(?: pax)?$/.exec(words)?.[1]; return n ? Number(n.replace(/,/g, '')) : null }

const paysStaff = (user: User) => can(user, 'hr_costing')
/** The staff table's readers, and Team · View without it: they read through the directory, less than HR does. */
const opensPeople = (user: User) => can(user, 'team', 'team_directory')
const seesAttendance = (user: User) => can(user, 'attendance')
const readsHiring = (user: User) => can(user, 'hiring')
const readsDocuments = (user: User) => canDo(user, 'documentation', 'view')
/** Every part of Member services but its memos, which live in Documentation now. */
const runsMemberServices = (user: User) => user.permissions.includes('member_requests_manage')
const PAYROLL_MONTH = month('The payroll month, YYYY-MM. This month when left out.')

export const HR: readonly PortalTool[] = [
  tool({
    name: 'hr_overview',
    title: 'HR Overview',
    area: 'HR',
    about: 'Where HR stands today: one line on the month (attendance, payroll, director salary), what waits for HR — hiring requests, member services, attendance requests, probations and contracts ending with who they are — and the active headcount.',
    also: 'hr dashboard home summary what needs doing pending probation ending contract ending headcount',
    tabs: ['hr.overview'],
    // HR's Overview is what an HR account opens on; whoever switches views opens it through HR's view.
    may: user => overviewFor(user) === 'hr' || (!!user.canSwitchView && canDo(user, 'hr_costing', 'view')),
    async run(_, ctx) {
      const [{ loadHrOverview }, terms, { daysFrom }, supabase] = await Promise.all([
        import('@/app/(portal)/dashboard/_lib/hr-overview'), import('@/lib/term-reviews'), import('@/lib/employment-status'), session(),
      ])
      const db = supabase as unknown as SupabaseClient
      const reminded = terms.seesTermReminders(ctx.user)
      const [o, ...reviews] = await Promise.all([loadHrOverview(db, ctx.user), ...terms.TERM_KINDS.map(async kind => (reminded ? terms.reviewsFromRow((await db.rpc(`${kind}_reviews`)).data, kind) : []))])
      return said({
        month: o.period.slice(0, 7), where_it_stands: o.summary, payroll: o.notes.pay, director_salary: o.notes.dsal, people: o.notes.ppl,
        waiting: said({
          hiring_requests: some(o.badges.hire), member_services_requests: some(o.badges.memReq), attendance_requests_for_hr: some(o.badges.requests), before_month_close: some(o.badges.close),
          people_with_2_days_of_annual_leave_or_less: some(o.badges.balances), probations_and_contracts_to_acknowledge: some(o.badges.pplPeople),
        }),
        terms_ending: terms.dueReviews(reviews.flat(), ctx.today).map(r => said({
          name: r.name, department: r.department, title: r.title, what: terms.TERM_LABEL[r.kind], ends: r.endsOn, days_left: r.endsOn ? daysFrom(ctx.today, r.endsOn) : null, reminder: terms.ackLine(r, ctx.today, 'D MMM YYYY') ?? 'Not acknowledged yet',
        })),
        talent_bank: o.notes.talent ? Number(o.notes.talent) : null,
        ...onPortal(ctx, '/dashboard'),
      })
    },
  }),

  // ── Payroll and HR Costing ────────────────────────────────────────────────
  listTool({
    name: 'payroll_month',
    title: 'Payroll',
    area: 'HR',
    about: 'A month\'s payroll: where it stands (draft → completed → with Finance → paid), its totals, each department, the batches sent to Finance with their funding, and everybody\'s pay — staff, the Revenue team and the Directors. ctc is gross pay plus the employer\'s EPF, SOCSO and EIS. payslip gives one person\'s whole slip.',
    also: 'salary salaries wages gross net pcb epf socso eis commission employer cost ctc headcount submitted total close funding who is not submitted',
    pages: ['/hr-costing/payroll', '/hr-costing/payroll/[period]'],
    may: paysStaff,
    input: { month: PAYROLL_MONTH, department: text('One department, by name.'), person: text('Words of a person\'s name.') },
    async run(a, ctx) {
      const [{ lifecycleOf, payrollTotals, readPayrollMonth }, { readPayrollMonths }, { groupByDepartment }, lifecycle, supabase] = await Promise.all([
        import('@/app/(portal)/hr-costing/payroll/_lib/month-read'),
        import('@/app/(portal)/hr-costing/payroll/_lib/months-read'),
        import('@/lib/payroll-grid'),
        import('@/lib/payroll-lifecycle'),
        session(),
      ])
      const { monthStatus, closed, staffRows, directors, gridRows } = await readPayrollMonth(supabase, first(a.month))
      const links = onPortal(ctx, `/hr-costing/payroll/${first(a.month)}`)
      if (!gridRows.length) {
        const months = await readPayrollMonths(supabase)
        return { month: a.month, state: 'No payroll in this month yet.', months_with_payroll: months.map(([m, info]) => ({ month: m.slice(0, 7), people: info.count, still_draft: info.drafts })), ...links, rows: [] }
      }
      const rowsOf = new Map(lifecycleOf(gridRows).map(l => [l.id, l]))
      const all = [...rowsOf.values()]
      const counts = lifecycle.statusCounts(all)
      const department = a.department ? pickDepartment(gridRows.map(r => r.dept_name), a.department) : undefined
      const asked = (r: (typeof gridRows)[number]) => (!department || r.dept_name === department) && means(a.person, r.staff_name)
      const narrowed = !!(department || a.person)
      const totals = payrollTotals(staffRows.filter(asked), directors.filter(asked))
      const groups = groupByDepartment(gridRows.filter(asked))
      const next = lifecycle.submitPreview(all)
      return {
        month: a.month,
        state: closed ? `Closed for good ${moment(closed.at)}${closed.by ? ` by ${closed.by}` : ''}` : 'Open',
        people_by_state: said({ draft: some(counts.draft), completed: some(counts.completed), with_finance: some(counts.submitted), paid: some(counts.paid), resubmitting: some(counts.topups - counts.secondPayrolls), second_payroll: some(counts.secondPayrolls) }),
        ...(next.people ? { waiting_to_submit: { people: next.people, ctc: next.ctc } } : {}),
        ...(closed ? {} : { not_with_finance_yet: lifecycle.closeReadiness(all, false).waiting }),
        ...(narrowed ? { only: said({ department, person: a.person }) } : {}),
        totals: {
          staff: totals.staff, directors: totals.directors, ctc: r2(totals.totalCtc), gross: r2(totals.gross), net: r2(totals.net),
          epf_employer: r2(totals.epf_er), socso_and_eis_employer: r2(totals.socso_er + totals.eis_er), pcb: r2(totals.pcb),
        },
        departments: groups.map(g => ({ department: g.dept, people: g.rows.length, ctc: sum(g.rows, r => rowsOf.get(r.id)?.ctc), gross: g.gross, net: g.net })),
        ...(narrowed ? {} : {
          batches: monthStatus.batches.map(b => {
            const funding = lifecycle.batchFundingView(b)
            return said({
              batch: b.no, sent_at: moment(b.submittedAt), sent_by: b.submittedBy, people: b.people, ctc: r2(b.total),
              top_ups: lifecycle.topupSummary(b.topups, b.secondPayrolls), funding: funding.label, funding_detail: funding.detail,
            })
          }),
        }),
        ...links,
        rows: groups.flatMap(g => g.rows).map(r => {
          const row = rowsOf.get(r.id)!
          return said({
            name: r.staff_name, department: r.dept_name, state: lifecycle.rowStatusView(row).label,
            basic: some(r.basic_salary), allowances: some(r.statutory_allowance + r.non_statutory_allowance), overtime: some(r.ot_amount), commission: some(r.commission_amount),
            added_pay_lines: some(r.pay_line_earnings), deduction: some(r.deduction_amount),
            gross: r2(r.gross), employee_statutory: some(r.epf_ee + r.socso_ee + r.eis_ee), pcb: some(r.pcb), withholding_tax: some(r.withholding_tax), net: r2(r.net),
            employer_statutory: some(r.epf_er + r.socso_er + r.eis_er), ctc: row.ctc,
          })
        }),
      }
    },
  }),
  tool({
    name: 'payslip',
    title: 'Payslip',
    area: 'HR',
    about: 'One person\'s payslip for a month, line by line: every earning, the employee\'s deductions, net pay and the employer\'s contributions — for a salesperson also how the commission is split into basic pay and balance. A Director\'s pay is in director_salary.',
    also: 'salary slip pay slip net pay breakdown epf socso pcb',
    pages: ['/hr-costing/payroll/[period]/[staffId]/payslip'],
    may: paysStaff,
    input: { person: needText('The person, by name.'), month: PAYROLL_MONTH },
    async run(a, ctx) {
      const [{ readPayrollMonth }, { readPayslip }, { payLineLabel }, supabase] = await Promise.all([
        import('@/app/(portal)/hr-costing/payroll/_lib/month-read'),
        import('@/app/(portal)/hr-costing/payroll/_lib/payslip-read'),
        import('@/lib/revenue-pay-lines'),
        session(),
      ])
      const { gridRows } = await readPayrollMonth(supabase, first(a.month))
      if (!gridRows.length) throw new ToolProblem(`There is no payroll in ${a.month} yet. payroll_month lists the months that have one.`)
      const who = pickOne(gridRows, a.person, r => [r.staff_name], 'person in this payroll')
      if (who.scope === 'directors') throw new ToolProblem(`${who.staff_name} is a Director: ask director_salary for ${a.month}.`)
      const slip = await readPayslip(supabase, first(a.month), who.staff_id)
      if (!slip) throw new ToolProblem(`${who.staff_name} has no payslip in ${a.month}.`)
      const { row, split } = slip
      return said({
        month: a.month, name: who.staff_name, code: slip.staff?.employee_code ?? null, department: slip.deptName, days_worked: slip.prorated, state: row.status,
        earnings: slip.earnings.filter(l => l.muted || Number(l.value ?? 0) !== 0).map(l => ({ line: l.label, amount: r2(Number(l.value ?? 0)) })),
        gross_pay: r2(Number(row.gross)),
        deductions: [
          { line: 'EPF (employee)', amount: r2(Number(row.epf_ee)) },
          { line: 'SOCSO (employee)', amount: r2(Number(row.socso_ee)) },
          { line: 'EIS (employee)', amount: r2(Number(row.eis_ee)) },
          slip.withholding > 0 ? { line: 'Withholding tax', amount: r2(slip.withholding) } : { line: 'PCB', amount: r2(Number(row.pcb)) },
          { line: 'SKBBK', amount: r2(Number(row.skbbk_amount ?? 0)) },
          ...slip.deductionLines.map(l => ({ line: payLineLabel(l), amount: r2(l.amount) })),
        ].filter(l => l.amount),
        total_deductions: r2(slip.totalDeductions),
        net_pay: r2(Number(row.net)),
        employer_contributions: { epf: r2(Number(row.epf_er)), socso: r2(Number(row.socso_er)), eis: r2(Number(row.eis_er)), total: r2(slip.totalEr) },
        revenue_split: split ? { commission_after_adjustments: r2(Number(row.commission_amount)), basic_pay: r2(split.basicPay), commission_balance: r2(split.commissionBalance), total_to_employee: slip.netBasicSplit ? r2(split.totalPayout) : null } : null,
        ...onPortal(ctx, `/hr-costing/payroll/${first(a.month)}/${who.staff_id}/payslip`),
      })
    },
  }),
  tool({
    name: 'payroll_payments',
    title: 'Payment',
    area: 'HR',
    about: 'How far a month\'s payroll is paid, from its submission to the last statutory voucher: what to do now, the funding, each department\'s salary vouchers, EPF / SOCSO / EIS / PCB with their due days, the dates of the month and whose net pay moved most against last month.',
    also: 'salary payment vouchers pv statutory kwsp perkeso lhdn cp39 due bank file paid unpaid funding variance',
    pages: ['/hr-costing/payment'],
    may: paysStaff,
    input: { month: PAYROLL_MONTH },
    async run(a, ctx) {
      const [{ readPaymentMonth }, { bankIssue }, supabase] = await Promise.all([
        import('@/app/(portal)/hr-costing/payment/_lib/month-read'), import('@/lib/payment-cycle'), session(),
      ])
      const m = await readPaymentMonth(supabase, first(a.month))
      const links = onPortal(ctx, '/hr-costing/payment', { period: first(a.month) })
      if (!m.cycle.people.length) return { month: a.month, state: m.headline.word, detail: m.headline.detail, latest_payroll_month: m.cycle.latest_run_period?.slice(0, 7) ?? null, ...links }
      const voucher = (v: { no: string | null; status: string; payment_date: string | null }) => said({ number: v.no, state: v.status, payment_date: v.payment_date })
      const issues = { missing_account: 'no bank account on file', missing_bank: 'no bank name', numeric_bank: 'the bank name is a number' }
      return said({
        month: a.month,
        state: m.headline.word, detail: m.headline.detail, next_step: m.headline.action.label,
        next_due: m.headline.due.date ? said({ what: m.headline.due.label, date: m.headline.due.date, days_left: m.headline.due.days }) : null,
        totals: { people: m.totals.people, ctc: r2(m.facts.ctc), gross: r2(m.totals.gross), net: r2(m.totals.net), net_staff: r2(m.totals.staffNet), net_directors: r2(m.totals.directorNet), statutory: r2(m.totals.statutory), net_last_month_same_people: some(m.totals.prevNet) },
        funding: said({ state: m.facts.fundingWord, funded: r2(m.facts.fundedAmount), vouchers: m.facts.fundingPvs, funded_on: m.facts.fundedDate, hr_pool_balance: r2(m.facts.poolBalance), hr_pool_after_salaries: r2(m.facts.poolAfterSalary) }),
        departments: m.groups.map(g => said({
          department: g.name, people_to_pay: g.headcount, gross: r2(g.gross), net: r2(g.net), net_last_month: some(g.prev_net), state: g.stage.replace(/_/g, ' '),
          people_paid: g.paid, people_waiting_for_funding: some(g.awaitingFunding), vouchers: g.vouchers.map(voucher),
        })),
        statutory: m.rows.map(r => said({
          scheme: r.label, payee: r.payee, staff: r2(r.staff), directors: r2(r.directors), total: r2(r.total), due: r.due, state: r.stage.replace(/_/g, ' '),
          paid: r2(r.paidAmount), still_to_raise: some(r.remainingAmount), held_for_a_resubmit: some(r.heldAmount), vouchers: r.vouchers.map(voucher),
        })),
        dates: m.ms.map(x => said({ what: x.label, date: x.date, state: x.state })),
        net_pay_changes: said({
          compared_with: m.prevMonthName, people_compared: m.variances.compared, changed: m.variances.changed, new_this_month: some(m.variances.joiners),
          biggest: m.variances.top.map(v => ({ name: v.name, department: v.dept, last_month: r2(v.prev), this_month: r2(v.now), change: r2(v.d.abs) })),
        }),
        bank_file_cannot_pay: m.cycle.people.flatMap(p => {
          const issue = bankIssue(p)
          return issue ? [{ name: p.name, why: issues[issue] }] : []
        }),
        ...links,
      })
    },
  }),
  tool({
    name: 'hr_costing',
    title: 'HR Costing',
    area: 'HR',
    about: 'What each department\'s people cost the company as they stand now — basic, employer statutory, allowance and total CTC, with the headcount — the months already submitted, and which departments are cost centers (split over the companies) or centralized (they bill by invoice).',
    also: 'staff cost department cost headcount employer cost ctc submission cost center centralized',
    pages: ['/hr-costing'],
    may: paysStaff,
    async run(_, ctx) {
      const [{ readHrCosting, submissionTotals }, { loadDepartmentModes }, { COST_MODEL_LABEL, hasMode }, supabase] = await Promise.all([
        import('@/app/(portal)/hr-costing/_lib/costing-read'), import('@/lib/department-mode-server'), import('@/lib/department-mode'), session(),
      ])
      const [{ liveRowList, liveTotals, submissionList, submitterName }, modes] = await Promise.all([readHrCosting(supabase, first(ctx.month)), loadDepartmentModes()])
      return {
        as_at: ctx.today,
        totals: { people: liveTotals.staff_count, basic: r2(liveTotals.total_basic), statutory: r2(liveTotals.total_statutory), allowance: r2(liveTotals.total_allowance), ctc: r2(liveTotals.total_ctc) },
        departments: liveRowList.map(d => ({
          department: d.department_name ?? '—', people: Number(d.staff_count ?? 0), basic: r2(Number(d.total_basic ?? 0)), statutory: r2(Number(d.total_statutory ?? 0)),
          allowance: r2(Number(d.total_allowance ?? 0)), ctc: r2(Number(d.total_ctc ?? 0)),
        })),
        department_modes: modes.filter(hasMode).map(d => ({ department: d.name, mode: COST_MODEL_LABEL[d.costModel] })),
        months_submitted: submissionList.map(s => {
          const total = submissionTotals((s.dept_summaries ?? {}) as unknown as Parameters<typeof submissionTotals>[0])
          return said({ month: String(s.period_month).slice(0, 7), submitted_at: moment(s.submitted_at), submitted_by: submitterName.get(s.submitted_by), basic: r2(total.totalBasic), ctc: r2(total.totalCtc), state: s.execution_state })
        }),
        ...onPortal(ctx, '/hr-costing'),
      }
    },
  }),
  listTool({
    name: 'billing_allocation',
    title: 'Billing Allocation',
    area: 'HR',
    about: 'How a month\'s employer cost of the cost centers\' people is billed: the share of each company (subsidiary), what is moved to another department, and what stays HOUZS Venture\'s own — in total, by company, by department and person by person. The rows are whoever has a split; the others cost HOUZS Venture 100%.',
    also: 'employer cost by subsidiary company split percentage recharge shared services cost center bill to',
    pages: ['/hr-costing/allocation', '/hr-costing/allocation/[period]'],
    may: paysStaff,
    input: { month: PAYROLL_MONTH, department: text('One department\'s people, by name.'), company: text('One company, by name or short code: who is billed to it.'), person: text('Words of a person\'s name.') },
    async run(a, ctx) {
      const [{ readAllocationMonth }, { HV_BILL_TO, movePreview }, supabase] = await Promise.all([
        import('@/app/(portal)/hr-costing/allocation/_lib/month-read'), import('@/lib/staff-allocation'), session(),
      ])
      const m = await readAllocationMonth(supabase, first(a.month))
      const links = onPortal(ctx, `/hr-costing/allocation/${first(a.month)}`)
      if (!m.everyone.length) return { month: a.month, state: 'No payroll in this month yet: Billing Allocation splits a payroll.', ...links, rows: [] }
      const companies = m.companies ?? []
      const companyName = new Map(companies.map(c => [c.id, c.short_code]))
      const departmentName = new Map(m.departments.map(d => [d.id, d.name]))
      const department = a.department ? pickDepartment(m.everyone.map(s => s.dept), a.department) : undefined
      const company = a.company ? pickOne(companies, a.company, c => [c.short_code, c.name], 'company') : undefined
      const people = m.staff.map(s => ({ s, split: movePreview(s.employerCost, s.centralized ? [] : s.rows, s.moves) }))
        .filter(({ s, split }) => (!department || s.dept === department) && means(a.person, s.name) && (!company || split.companies.some(c => c.companyId === company.id)))
      const totalOf = (list: typeof people) => ({
        employer_cost: sum(list, p => p.s.employerCost), billed_to_companies: sum(list, p => p.split.billedTotal), moved_to_departments: sum(list, p => p.split.movedTotal), kept_by_houzs_venture: sum(list, p => p.split.hvAmount),
      })
      const costCenters = people.filter(p => !p.s.centralized)
      const narrowed = !!(department || company || a.person)
      return {
        month: a.month,
        ...(narrowed ? { only: said({ department, company: company?.short_code, person: a.person }) } : {}),
        people: costCenters.length,
        with_a_split: costCenters.filter(p => p.s.rows.length || p.s.moves.length).length,
        totals: totalOf(costCenters),
        companies: companies.map(c => {
          const lines = costCenters.flatMap(p => p.split.companies.filter(l => l.companyId === c.id))
          return { company: c.short_code, name: c.name, people: lines.length, billed: sum(lines, l => l.amount) }
        }).filter(c => c.billed),
        departments: [...new Set(costCenters.map(p => p.s.dept))].map(d => ({ department: d, ...totalOf(costCenters.filter(p => p.s.dept === d)) })),
        ...(narrowed ? {} : {
          moved_into: m.movedInto.map(({ department: d, incoming }) => said({
            department: d.name, received: sum(incoming, i => i.amount), from: incoming.map(i => ({ name: i.name, department: i.fromDept, amount: r2(i.amount) })),
            billed_on_to: m.billToOf(d.id, first(a.month)).map(b => ({ company: b.companyId === HV_BILL_TO ? 'HOUZS Venture' : (companyName.get(b.companyId) ?? '—'), percent: b.pct })),
          })),
        }),
        ...links,
        rows: people.filter(({ s }) => s.rows.length || s.moves.length).map(({ s, split }) => said({
          name: s.name, department: s.dept, employer_cost: s.employerCost,
          companies: split.companies.map(c => ({ company: companyName.get(c.companyId) ?? '—', percent: c.pct, amount: c.amount })),
          moved_to: split.moves.map(x => ({ department: departmentName.get(x.departmentId) ?? '—', percent: x.pct, amount: x.amount })),
          kept_by_houzs_venture: some(split.hvAmount),
        })),
      }
    },
  }),
  tool({
    name: 'director_salary',
    title: 'Director Salary',
    area: 'HR',
    about: 'The Directors\' month: what InfoTech paid each of them, what each subsidiary is billed for them (Pool Breakdown), HOUZS Venture\'s own share, how far it is (completed, with Finance, paid) and where the difference between billing and payroll went. With a director: their payslip, line by line.',
    also: 'director pay ctc billing subsidiary contribution pool breakdown infotech payslip saving advance outsource invoice',
    pages: ['/director-salary', '/director-salary/payslip/[id]'],
    may: user => can(user, 'director_salary'),
    input: { month: PAYROLL_MONTH, director: text('One director, by code or name.') },
    async run(a, ctx) {
      const [{ readDirectorSalaryMonth, submissionOf }, supabase] = await Promise.all([import('@/app/(portal)/director-salary/_lib/month-read'), session()])
      const m = await readDirectorSalaryMonth(supabase, first(a.month))
      const v = submissionOf({ ...m, payrollRows: m.actualRows })
      const state = { state: m.directorState.heading, detail: m.directorState.detail ? `${m.directorState.detail} HR › Payroll.` : null, to_complete: v.missing }
      if (a.director) {
        if (!m.actualRows.length) throw new ToolProblem(`No director payroll is imported for ${a.month} yet.`)
        const d = pickOne(m.actualRows, a.director, r => [r.director_code, r.employee_name], 'director')
        const lines = (of: ReadonlyArray<[string, number]>) => of.filter(([, amount]) => amount).map(([line, amount]) => ({ line, amount: r2(amount) }))
        return said({
          month: a.month, director: d.director_code, name: d.employee_name, state: d.status, source: d.source,
          earnings: lines([['Basic salary', d.basic_salary], ['Statutory allowance', d.statutory_allowance], ['Non-statutory allowance', d.non_statutory_allowance], ['OT', d.ot_amount], ['Commission', d.commission_amount], ['No pay', -d.no_pay_amount], ['Deduction', -d.deduction_amount]]),
          gross_pay: r2(d.gross),
          deductions: lines([['EPF (employee)', d.epf_ee], ['SOCSO (employee)', d.socso_ee], ['EIS (employee)', d.eis_ee], ['PCB', d.pcb], ['SKBBK', d.skbbk_amount]]),
          net_pay: r2(d.net),
          employer_contributions: { epf: r2(d.epf_er), socso: r2(d.socso_er), eis: r2(d.eis_er), total: r2(d.epf_er + d.socso_er + d.eis_er) },
          ...onPortal(ctx, `/director-salary/payslip/${d.id}`),
        })
      }
      const share = new Map(v.gap?.perDirector.map(d => [d.code, d]) ?? [])
      return said({
        month: a.month, ...state,
        figures_are: v.submitted ? 'As submitted to Finance' : 'Live: nothing is submitted yet',
        billing_snapshot_at: moment(m.submission?.submitted_at),
        totals: v.totals ? { directors: v.totals.directors, gross: r2(v.totals.gross), net: r2(v.totals.payrollNet), employer_statutory: r2(v.totals.statutoryEr), billed_to_subsidiaries: r2(v.byCompanyTotal) } : null,
        directors: m.actualRows.map(d => {
          const pool = d.director_code ? share.get(d.director_code) : undefined
          return said({
            director: d.director_code, name: d.employee_name, state: d.status, gross: r2(d.gross), pcb: r2(d.pcb), net: r2(d.net), employer_statutory: r2(d.epf_er + d.socso_er + d.eis_er),
            ...(pool ? { pool_share: r2(pool.totalPay), fixed_salary: r2(pool.fixed), vr_kpi: r2(pool.vrKpi), billing_invoice: r2(pool.billing25) } : {}),
          })
        }),
        subsidiaries: v.byCompany.map(c => said({
          company: c.company_name, basic: c.basic, kpi: c.kpi, allowance: c.allowance, employer_epf: c.epf_er, employer_socso: c.socso_er, employer_eis: c.eis_er, total_ctc: r2(c.total_ctc),
        })),
        houzs_venture_share: m.hvShare ? {
          total_ctc: r2(m.hvShare.totalCtc), state: m.hvShare.status === 'in_payroll' ? `In payroll batch #${m.hvShare.batchNo ?? '?'}` : 'Waits for the directors\' payroll',
          departments: m.hvShare.lines.map(l => said({ department: l.department, percent: l.pct, amount: r2(l.amount), borne_by_the_director_pool: l.stays || null })),
        } : null,
        billing_against_payroll: v.gap ? said({
          billed: r2(v.gap.ctcTotal), paid_out: r2(v.gap.cashOut), difference: r2(v.gap.gap),
          difference_is: 'saving + billing_invoice − advance_fronted_by_houzs_venture + employer_statutory_surplus',
          saving: r2(v.gap.saving), billing_invoice: r2(v.gap.billing25), advance_fronted_by_houzs_venture: r2(v.gap.advanceCash), employer_statutory_surplus: r2(v.gap.statutorySurplus), rounding: some(v.gap.residual),
        }) : null,
        ...onPortal(ctx, '/director-salary', { period: a.month, tab: 'submission' }),
      })
    },
  }),
  tool({
    name: 'director_pool',
    title: 'Director Pool',
    area: 'HR',
    about: 'The Director Pool calculator: a month\'s pool from the subsidiaries, and for each director their gross by weight, saving, the 75% they are paid, the 25% billing invoice, the advance and what HR pays out, with the advance, billing and saving standing at that month\'s end. With a director and no month: that director month by month.',
    also: 'director kpi weightage saving advance 25% billing invoice accumulated payout fixed salary',
    pages: ['/director-pool'],
    may: user => can(user, 'director_pool'),
    input: { month: optionalMonth('YYYY-MM. The latest month in the calculator when left out.'), director: text('One director, by code or name.') },
    async run(a, ctx) {
      const [{ loadDirectorPoolData }, engine] = await Promise.all([import('@/lib/director-pool-data'), import('@/lib/director-pool-engine')])
      const data = await loadDirectorPoolData()
      const results = engine.calcAll(data.settings, data.directors, data.months, data.dirInputs, data.fixedOverrides)
      if (!results.length) return { state: 'Nothing is entered in the calculator yet.', ...onPortal(ctx, '/director-pool') }
      const months = results.map(m => m.month.slice(0, 7))
      const picked = a.month ? results.find(m => m.month.startsWith(a.month!)) : undefined
      if (a.month && !picked) throw new ToolProblem(`${a.month} is not in the calculator. It has ${months.join(', ')}.`)
      const one = a.director ? pickOne(data.directors, a.director, d => [d.code, d.name], 'director') : undefined
      const figures = (m: (typeof results)[number], d: (typeof results)[number]['dirRes'][number]) => {
        const at = engine.standingAt(d, m.id, results, data.dirInputs, data.contra, data.settings)
        return said({
          weight: d.weight, gross: r2(d.salKpiGross + d.allowGross), saving: r2(d.totalSaving), paid_share: r2(d.totalPay), billing_invoice: r2(engine.billingRow(m, d, data.dirInputs, data.settings).total),
          fixed_salary: r2(d.dirFixed), vr_kpi: r2(d.vrKpi), advance_added: some(engine.advanceAdded(d)), advance_repaid_from_vr_kpi: some(d.advanceOffset), advance_repaid_from_billing: some(d.billingDeduct),
          hr_payout_before_statutory: r2(engine.hrPayout(d)), allowance_paid_separately: some(d.allowExcl.gb), total_received: d.allowExcl.gb > 0 ? r2(engine.hrPayoutTotal(d)) : null,
          standing_advance: r2(at.advance), standing_billing_invoice: r2(at.billing), standing_saving: r2(at.saving),
        })
      }
      const rules = { saving_percent: data.settings.savingPct, paid_percent: data.settings.gbPct, billing_percent: r2(100 - data.settings.gbPct) }
      if (one && !picked) {
        return {
          director: one.code, ...rules,
          months: results.flatMap(m => m.dirRes.filter(d => d.id === one.id).map(d => ({ month: m.month.slice(0, 7), ...figures(m, d) }))),
          ...onPortal(ctx, '/director-pool'),
        }
      }
      const m = picked ?? results[results.length - 1]
      const companyName = new Map(data.companies.map(c => [c.id, c.name]))
      return said({
        month: m.month.slice(0, 7), months_in_the_calculator: months, ...rules,
        full_payout: m.fullPayout || null, billing_included_in_pay: m.includeBilling || null, billing_repays_the_advance: m.billingDeductAdv || null,
        pool: { salary: r2(m.poolSal), kpi: r2(m.poolKpi), allowance: r2(m.poolAllow), total: r2(m.poolTotal) },
        companies: m.cos.filter(c => c.salary || c.kpi || c.allowance).map(c => said({ company: companyName.get(c.companyId) ?? '—', salary: r2(c.salary), kpi: r2(c.kpi), allowance: r2(c.allowance), allowance_paid_separately: c.excludeFromPay || null })),
        directors: m.dirRes.filter(d => !one || d.id === one.id).map(d => ({ director: d.code, ...figures(m, d) })),
        ...onPortal(ctx, '/director-pool'),
      })
    },
  }),

  // ── People ────────────────────────────────────────────────────────────────
  listTool({
    name: 'staff',
    title: 'People',
    area: 'HR',
    about: 'The roster: who works here, with their code, title, level, department, who they report to, when they joined, their employment (probation or contract, and the day it ends), login and last sign-in, and details still missing. No pay in it; staff_member gives one person in full.',
    also: 'employee employees people directory headcount colleague probation contract permanent intern part time resigned joined hire date rank login last seen missing nric bank',
    pages: ['/team/people'],
    may: opensPeople,
    input: {
      search: text('Words in a name, code, title, department or login email.'),
      department: text('One department, by name.'),
      status: choice('Working here now, or not any more.', ['active', 'inactive', 'all'], 'active'),
      employment: choice('One kind of employment. A probation or contract list reads the soonest end first.', ['any', 'probation', 'contract', 'permanent', 'part_time', 'intern', 'not_set'], 'any'),
    },
    async run(a, ctx) {
      const [{ readPeople }, roster, { compareByLadder }, { daysFrom }, supabase] = await Promise.all([
        import('@/app/(portal)/team/people/_lib/roster-read'), import('@/lib/people-roster'), import('@/lib/ladder'), import('@/lib/employment-status'), session(),
      ])
      const people = await readPeople(supabase, ctx.user)
      const nameOf = new Map(people.map(p => [p.record.id, p.person.name]))
      const endOf = (p: (typeof people)[number]) => (p.person.employmentStatus === 'contract' ? p.record.contract_end : p.person.employmentStatus === 'probation' ? p.record.probation_end : null) ?? null
      const department = a.department ? pickDepartment(people.map(p => p.person.department ?? roster.NO_DEPT), a.department) : ''
      const byId = new Map(people.map(p => [p.record.id, p]))
      const asked = people.map(p => p.person).filter(p =>
        roster.rosterMatches(p, '', a.status, department) && finds(a.search, p.name, p.icName, p.code, p.title, p.department, p.accountEmail)
        && (a.employment === 'any' || (a.employment === 'not_set' ? p.employmentStatus === null : p.employmentStatus === a.employment)))
      const groups = roster.rosterGroups(asked, compareByLadder)
      const rows = groups.flatMap(g => g.rows).map(p => byId.get(p.id)!)
      if (a.employment === 'probation' || a.employment === 'contract') rows.sort((x, y) => (endOf(x) ?? '9999').localeCompare(endOf(y) ?? '9999'))
      const { withLogin, incomplete, active, inactive } = roster.rosterCounts(people.map(p => p.person))
      return {
        whole_roster: { active, inactive, with_a_login: withLogin, active_with_details_missing: incomplete },
        by_department: groups.map(g => ({ department: g.dept, people: g.rows.length })),
        ...onPortal(ctx, '/team/people'),
        rows: rows.map(p => {
          const ends = endOf(p)
          return said({
            name: p.person.name, code: p.person.code, title: p.person.title, level: p.person.levelName, department: p.person.department,
            reports_to: p.record.reports_to ? nameOf.get(p.record.reports_to) : null,
            employment: p.person.active ? p.person.employmentChip?.label : 'Inactive', joined: p.person.hireDate, left_on: p.person.resignedOn,
            term_ends: ends, days_left: ends ? daysFrom(ctx.today, ends) : null,
            commission_rank: p.person.rankLabel ? `${p.person.rankLabel} · ${r2((p.person.rankRate ?? 0) * 100)}%` : null,
            login: p.person.accountEmail, login_disabled: p.person.accountActive === false || null, last_seen: moment(p.person.lastSeenAt), missing: p.person.missing,
          })
        }),
      }
    },
  }),
  tool({
    name: 'staff_member',
    title: 'A person',
    area: 'HR',
    about: 'One person as their page shows them: title, level, department and line manager, employment and when their probation or contract ends, contact and emergency contact, how they are paid (the amounts only for an account that may see salaries), what is missing, the next level up, and their login with its latest activity. NRIC and bank account numbers are never given.',
    also: 'employee profile phone email address emergency contact salary basic allowance probation contract promotion next level resigned login activity',
    pages: ['/team/people/[id]'],
    may: opensPeople,
    input: { person: needText('Their name or staff code.') },
    async run(a, ctx) {
      const [{ readPeople }, { getPersonCard }, record, status, { ackLine }, { fullNameOf }, { templateTicks, ticksOfPerson, boxesOf }, supabase] = await Promise.all([
        import('@/app/(portal)/team/people/_lib/roster-read'), import('@/app/(portal)/team/people/card-actions'), import('@/lib/person-record'),
        import('@/lib/employment-status'), import('@/lib/term-reviews'), import('@/lib/person-name'), import('@/lib/permission-tabs'), session(),
      ])
      const person = pickPerson(await readPeople(supabase, ctx.user), a.person)
      const card = await getPersonCard(person.id)
      const s = card.staff
      const kind = s.employment_status ?? null
      const term = kind === 'contract'
        ? { months: s.contract_months ?? null, endsOn: s.contract_end ?? null, ackEnd: s.contract_ack_end ?? null, ackName: s.contract_ack_name ?? null, ackAt: s.contract_ack_at ?? null }
        : { months: s.probation_months ?? null, endsOn: s.probation_end ?? null, ackEnd: s.probation_ack_end ?? null, ackName: s.probation_ack_name ?? null, ackAt: s.probation_ack_at ?? null }
      const ends = kind === 'contract' || kind === 'probation' ? term.endsOn : null
      const mode = record.payModeOf(s)
      const access = card.access?.kind === 'template' ? card.access : null
      const own = access ? boxesOf(templateTicks(access.template, access.cellKeys), ticksOfPerson(access.template, access, access.cellKeys)).length : 0
      return said({
        name: fullNameOf(s), name_on_ic: s.employee_name === fullNameOf(s) ? null : s.employee_name, code: card.code,
        title: card.title, level: card.ladder.level, department: card.department, reports_to: card.reportsTo,
        status: card.active ? 'Working here' : `Left${card.resignedOn ? ` on ${s.resignation_date}` : ''}`,
        joined: s.hire_date, been_here: record.tenureLabel(s.hire_date, ctx.today),
        employment: status.statusLine(kind, term.months, ends), term_ends: ends, days_left: ends ? status.daysFrom(ctx.today, ends) : null, end_reminder: ends ? ackLine(term, ctx.today, 'D MMM YYYY') : null,
        contact: said({ phone: s.contact_number, email: card.account?.email ?? s.email, address: s.address }),
        emergency_contact: s.emergency_contact_name ? said({ name: s.emergency_contact_name, relationship: s.emergency_contact_relationship, phone: s.emergency_contact_phone }) : null,
        paid_by: record.payModeLabel(mode, s),
        pay: !card.canSee.salary ? 'Not shown: this account may not see salary amounts.' : record.asksPay(mode) ? { basic: r2(s.basic_salary), allowances: r2(s.allowances), non_statutory_allowance: r2(s.non_statutory_allowance ?? 0) } : null,
        statutory: record.asksStatutory(mode) ? said({ epf: s.is_epf_exempt ? 'Exempt' : (record.EPF_LABELS[s.epf_category] ?? s.epf_category), socso: record.SOCSO_LABELS[s.socso_category] ?? s.socso_category, pcb: record.PCB_LABELS[s.pcb_category] ?? s.pcb_category, children: s.children_count }) : null,
        paid_into: [s.bank_name, s.bank_name_2].filter(Boolean),
        missing: card.missing,
        next_level: card.ladder.next ? said({ level: card.ladder.next.level, titles: card.ladder.next.titles.map(t => t.name), held_back_because: card.ladder.blocker }) : null,
        login: card.account ? said({
          email: card.account.email, state: card.account.invitePending ? 'Invited, no password chosen yet' : card.account.isActive ? 'On' : 'Disabled', last_seen: moment(card.account.lastSeenAt),
          permission_template: access?.template.name, boxes_changed_for_them: some(own),
        }) : 'No login',
        latest_activity: card.activity?.slice(0, 10).map(l => `${moment(l.at)} · ${l.verb} ${l.target}${l.detail ? ` (${l.detail})` : ''}`),
        ...onPortal(ctx, `/team/people/${person.id}`),
      })
    },
  }),
  tool({
    name: 'org_chart',
    title: 'Hierarchy',
    area: 'HR',
    about: 'Who reports to whom. The whole company as a tree by department, one department, or one person: the line above them and everybody under them. The Revenue team hangs from its directors, and a second role in another sub-department is named beside the person. show = titles gives the ladder instead: every level, its titles and who holds them.',
    also: 'hierarchy organisation chart reporting line manager team structure upline downline levels ladder titles who reports to',
    pages: ['/team/hierarchy'],
    may: opensPeople,
    input: {
      department: text('One department, by name.'),
      person: text('One person, by name or code: their line up and their team.'),
      show: choice('The reporting lines, or the ladder of titles.', ['chart', 'titles'], 'chart'),
    },
    async run(a, ctx) {
      const [{ readCompanyChart }, { layoutParent, reportsToHeads }, { compareByLadder }, { roleBands }, supabase] = await Promise.all([
        import('@/app/(portal)/team/hierarchy/_lib/chart-read'), import('@/lib/department-heads'), import('@/lib/ladder'), import('@/lib/hierarchy-roles'), session(),
      ])
      const c = await readCompanyChart(supabase, ctx.user)
      const links = onPortal(ctx, '/team/hierarchy')
      if (a.show === 'titles') {
        const department = a.department ? pickDepartment(c.roleTitles.map(t => t.departmentName ?? 'No department'), a.department) : undefined
        const bands = roleBands(c.roleTitles, c.rungs, c.rolePeople).filter(b => !department || (b.title.departmentName ?? 'No department') === department)
        const levelOf = new Map(c.rungs.map(r => [r.rank, r.name]))
        return {
          levels: [...c.rungs].sort((x, y) => y.rank - x.rank).map(r => r.name),
          titles: bands.map(b => said({
            title: b.title.name, department: b.title.departmentName, level: b.rank === null ? null : levelOf.get(b.rank), heads_the_department: b.title.isDepartmentHead || null,
            permission_template: b.title.templateName, not_used_any_more: !b.title.isActive || null, people: b.people.map(p => p.name),
          })),
          ...links,
        }
      }
      type Person = (typeof c.chartPeople)[number]
      const home = c.chartPeople.filter(p => !p.secondaryRole)
      const byId = new Map(c.chartPeople.map(p => [p.id, p]))
      const parentOf = (p: Person) => { const id = layoutParent(p); return id && byId.has(id) ? id : null }
      const under = new Map<string, Person[]>()
      for (const p of [...home].sort(compareByLadder)) { const boss = parentOf(p); if (boss) under.set(boss, [...(under.get(boss) ?? []), p]) }
      const second = (p: Person) => c.chartPeople.filter(r => r.secondaryRole && r.staffId === p.id).map(r => said({ sub_department: r.subDepartment, title: r.title, reports_to: r.reportsTo ? byId.get(r.reportsTo)?.name : null }))
      const card = (p: Person) => said({ name: p.name, title: p.title, sub_department: p.subDepartment, also_reports_to: reportsToHeads(p) ? p.leadIds.slice(1).map(id => byId.get(id)?.name) : null, also_in: second(p) })
      const tree = (p: Person, seen: readonly string[] = []): Record<string, unknown> => {
        const team = (under.get(p.id) ?? []).filter(x => !seen.includes(x.id))
        return { ...card(p), ...(team.length ? { team: team.map(x => tree(x, [...seen, p.id])) } : {}) }
      }
      const size = (p: Person, seen: readonly string[] = []): number => (under.get(p.id) ?? []).filter(x => !seen.includes(x.id)).reduce((n, x) => n + 1 + size(x, [...seen, p.id]), 0)
      if (a.person) {
        const p = pickOne(home, a.person, x => [x.name, x.code], 'person on the chart')
        const above: Person[] = []
        for (let boss = parentOf(p); boss && !above.some(x => x.id === boss); boss = parentOf(byId.get(boss)!)) above.push(byId.get(boss)!)
        return { ...card(p), department: p.department, level: p.levelName, reports_to: above.map(x => `${x.name}${x.title ? ` (${x.title})` : ''}`), people_under_them: size(p), team: (under.get(p.id) ?? []).map(x => tree(x, [p.id])), ...links }
      }
      const department = a.department ? pickDepartment(home.map(p => p.department ?? 'No department'), a.department) : undefined
      const shown = home.filter(p => !department || (p.department ?? 'No department') === department)
      const tops = shown.filter(p => { const boss = parentOf(p); return !boss || (!!department && !shown.some(x => x.id === boss)) }).sort(compareByLadder)
      const departments = [...new Set(tops.map(p => p.department ?? 'No department'))].sort()
      return {
        people: shown.length,
        departments: departments.map(d => ({ department: d, tops: tops.filter(p => (p.department ?? 'No department') === d).map(p => tree(p)) })),
        ...(c.breaks.length ? { lines_the_ladder_refuses: c.breaks.map(b => ({ name: byId.get(b.id)?.name, reports_to: byId.get(b.managerId)?.name })) } : {}),
        ...links,
      }
    },
  }),
  tool({
    name: 'titles_and_permissions',
    title: 'Permissions',
    area: 'HR',
    about: 'Who may open what on the portal. A title points at a permission template: which pages of each view it opens, and whether its holders view, create, edit or approve there, and see salaries, NRICs or bank accounts. Ask by person (their title\'s template with what was changed for them), by title, by template, or by page (everybody who may open it). With none: every template with its titles, and the logins that belong to nobody on the roster.',
    also: 'permission access rights who can open see role template login matrix view create edit approve sensitive',
    pages: ['/team/accounts/[id]'],
    may: user => can(user, 'team'),
    input: {
      person: text('One person, by name.'), title: text('One title, by name.'), template: text('One permission template, by name.'),
      page: text('One page or tab of the portal, by name (Payroll, Approvals, Claim …): who may open it and what they may do.'),
    },
    async run(a, ctx) {
      const [tabs, { SENSITIVE_FIELDS }, supabase] = await Promise.all([import('@/lib/permission-tabs'), import('@/lib/permission-matrix'), session()])
      const viewName = new Map(tabs.TAB_VIEWS.map(v => [v.id, v.label]))
      const links = onPortal(ctx, '/team/people')
      const actionsOn = (ticks: ReadonlySet<string>, tab: string) => tabs.TAB_ACTIONS.filter(x => ticks.has(tabs.grantOf(tab, x)))
      const fields = (keys: readonly string[]) => SENSITIVE_FIELDS.filter(f => keys.includes(f.key)).map(f => f.label)
      const opens = (ticks: ReadonlySet<string>, held: ReadonlyMap<string, string>) => tabs.TAB_VIEWS.flatMap(v => {
        const pages = tabs.tabsOfView(v.id).filter(t => ticks.has(tabs.grantOf(t.id, 'view')))
        return pages.length ? [{ view: v.label, pages: pages.map(t => `${t.label}: ${held.get(t.id) ?? actionsOn(ticks, t.id).join(', ')}`) }] : []
      })

      if (a.person) {
        const [{ readPeople }, { getPersonCard }, { sensitiveOf }, { AREA_OF_TAB, reachOf }, crm, { outletScopeWords }] = await Promise.all([
          import('@/app/(portal)/team/people/_lib/roster-read'), import('@/app/(portal)/team/people/card-actions'), import('@/lib/person-sensitive'),
          import('@/lib/sub-department-reach'), import('@/lib/crm-brand-ticks'), import('@/lib/lead-outlet-ticks'),
        ])
        const person = pickPerson(await readPeople(supabase, ctx.user), a.person)
        const { access, account, title } = await getPersonCard(person.id)
        const who = { name: person.name, title, login: account?.email ?? 'No login: they open nothing on the portal' }
        const theirs = onPortal(ctx, `/team/people/${person.id}`)
        if (!access) return { ...who, ...theirs }
        if (access.kind !== 'template') return { ...who, permissions_come_from: access.source, may: access.rows.filter(r => r.override ?? r.inherited).map(r => r.label), ...theirs }
        const ticks = tabs.ticksOfPerson(access.template, access, access.cellKeys)
        const own = tabs.boxesOf(tabs.templateTicks(access.template, access.cellKeys), ticks)
        const sees = sensitiveOf(access.template.sensitive, access.ownSensitive)
        const { reach, crmBrands, leadOutlets } = access
        return said({
          ...who, template: access.template.name, sees_sensitive: fields(sees), decides_claims_before_finance: (access.ownReview ?? access.template.review) || null,
          opens: opens(ticks, tabs.heldTabs(ticks, sees, access.template.baseRole, access.cellKeys)),
          changed_for_them: own.map(b => `${tabs.TAB_BY_ID.get(b.tab)?.label ?? b.tab} (${viewName.get(tabs.TAB_BY_ID.get(b.tab)!.view)}): ${tabs.TAB_ACTION_LABEL[b.action]} ${b.granted ? 'given' : 'taken away'}`),
          revenue_sub_departments: reach ? Object.entries(AREA_OF_TAB).filter(([tab]) => ticks.has(tabs.grantOf(tab, 'view'))).map(([tab, area]) => ({
            page: tabs.TAB_BY_ID.get(tab)?.label, reaches: reach.subs.filter(x => reachOf(reach, reach.ticks, area).has(x.id)).map(x => x.name),
          })) : null,
          only_crm_brands: crmBrands?.length ? crm.CRM_BRANDS.filter(b => crm.brandsOn(crmBrands).has(b.key)).map(b => b.label) : null,
          lead_view_outlets: leadOutlets?.ticked.length ? outletScopeWords(leadOutlets, leadOutlets.ticked) : null,
          ...theirs,
        })
      }

      const { loadPermissionsData } = await import('@/app/(portal)/team/_lib/permission-templates')
      const [data, { data: accounts }] = await Promise.all([
        loadPermissionsData(supabase as unknown as SupabaseClient), a.page || a.title || a.template ? { data: null } : supabase.from('users').select('id, name, email, role, is_active').order('name'),
      ])
      type Template = (typeof data.templates)[number]
      const templateTicks = (t: Template) => tabs.templateTicks(t, data.cellKeys)
      const titlesOf = (t: Template) => data.titles.filter(x => x.templateId === t.id && x.isActive)
      const templateOf = (titleId: string | null) => data.templates.find(t => t.id === data.titles.find(x => x.id === titleId)?.templateId)

      if (a.page) {
        const wanted = a.page
        const known = tabs.PERMISSION_TABS.map(t => ({ t, words: [t.label, `${viewName.get(t.view)} ${t.label}`] }))
        const exact = known.filter(k => k.words.some(w => w.toLowerCase() === wanted.toLowerCase()))
        const found = (exact.length ? exact : known.filter(k => finds(wanted, ...k.words))).map(k => k.t)
        if (!found.length) throw new ToolProblem(`No page or tab is called ${wanted}. The pages: ${[...new Set(tabs.PERMISSION_TABS.map(t => t.label))].join(', ')}.`)
        const people = data.logins.map(l => {
          const template = templateOf(l.titleId)
          if (!template) return { l, ticks: new Set<string>(), held: new Map<string, string>(), template }
          const ticks = tabs.ticksOfPerson(template, l, data.cellKeys)
          return { l, ticks: ticks as Set<string>, held: tabs.heldTabs(ticks, template.sensitive, template.baseRole, data.cellKeys), template }
        })
        return {
          pages: found.slice(0, 8).map(t => ({
            page: t.label, view: viewName.get(t.view),
            may_open_it: people.filter(p => p.ticks.has(tabs.grantOf(t.id, 'view')) && !p.held.has(t.id)).map(p => ({ name: p.l.name, title: data.titles.find(x => x.id === p.l.titleId)?.name, may: actionsOn(p.ticks, t.id).join(', ') })),
          })),
          ...(found.length > 8 ? { more_pages_match: found.slice(8).map(t => `${viewName.get(t.view)} · ${t.label}`) } : {}),
          logins_without_a_template: people.filter(p => !p.template).map(p => p.l.name),
          ...links,
        }
      }
      if (a.title || a.template) {
        const title = a.title ? pickOne(data.titles, a.title, t => [t.name, t.departmentName ? `${t.name} ${t.departmentName}` : null], 'title') : undefined
        const t = title ? data.templates.find(x => x.id === title.templateId) : pickOne(data.templates, a.template!, x => [x.name], 'permission template')
        if (!t) return { title: title!.name, permissions: 'This title has no permission template: its holders have what their account\'s kind gives.', ...links }
        const ticks = templateTicks(t)
        return said({
          title: title?.name, department: title?.departmentName, people_with_this_title: title ? title.people : null, template: t.name, description: t.description,
          titles_on_this_template: titlesOf(t).map(x => x.name), sees_sensitive: fields(t.sensitive), decides_claims_before_finance: t.review || null,
          opens: opens(ticks, tabs.heldTabs(ticks, t.sensitive, t.baseRole, data.cellKeys)),
          people_changed_from_it: data.logins.filter(l => templateOf(l.titleId)?.id === t.id && tabs.boxesOf(ticks, tabs.ticksOfPerson(t, l, data.cellKeys)).length).map(l => l.name),
          ...onPortal(ctx, '/team/people', { template: t.id }),
        })
      }
      return {
        templates: data.templates.map(t => {
          const ticks = templateTicks(t)
          const mine = titlesOf(t)
          return said({
            template: t.name, titles: mine.map(x => x.name), people: mine.reduce((n, x) => n + x.people, 0), sees_sensitive: fields(t.sensitive),
            pages_open: tabs.TAB_VIEWS.map(v => ({ v, n: tabs.viewCount(v.id, ticks) })).filter(x => x.n.seen).map(x => `${x.v.label} ${x.n.seen} of ${x.n.of}`),
          })
        }),
        titles_without_a_template: data.titles.filter(t => t.isActive && !t.templateId).map(t => ({ title: t.name, department: t.departmentName, people: t.people })),
        logins: data.logins.length,
        logins_of_nobody_on_the_roster: (accounts ?? []).filter(x => !data.logins.some(l => l.userId === x.id)).map(x => said({ name: x.name, email: x.email, kind: x.role, disabled: !x.is_active || null })),
        ...links,
      }
    },
  }),

  // ── Attendance ────────────────────────────────────────────────────────────
  tool({
    name: 'attendance_today',
    title: 'Attendance today',
    area: 'HR',
    about: 'Who is in now: clocked in on time, late, not in yet and on leave, of the people who clock in today, with the time each came in.',
    also: 'who is in office late absent on leave clock in punch now',
    pages: ['/attendance/today'],
    may: seesAttendance,
    input: { department: text('One department, by name.'), person: text('Words of a person\'s name.') },
    async run(a, ctx) {
      const [{ loadBoard }, { todayLanes }] = await Promise.all([import('@/lib/attendance/server'), import('@/lib/attendance/today')])
      const { config, month: facts } = dataOf(await loadBoard(ctx.today))
      const department = a.department ? pickDepartment(config.departments.map(d => d.name), a.department) : undefined
      const { total, status, lanes } = todayLanes({ config, month: facts, today: config.today, now: config.now }, p => (!department || p.department === department) && means(a.person, p.name, p.code))
      const lane = (key: string) => {
        const l = lanes.find(x => x.key === key)!
        return { people: l.rows.length, what: l.note, who: l.rows.map(r => said({ name: r.p.name, department: r.p.department, came_in: key === 'in' || key === 'late' ? r.right : null, detail: r.sub })) }
      }
      return said({
        as_at: status, department, people_who_clock_today: total, note: total ? null : 'Nobody here clocks in today. attendance_settings says who does, and from when.',
        clocked_in: lane('in'), late: lane('late'), not_in_yet: lane('not_in'), on_leave: lane('leave'),
        ...onPortal(ctx, '/attendance/today'),
      })
    },
  }),
  listTool({
    name: 'attendance_records',
    title: 'Attendance records',
    area: 'HR',
    about: 'A month\'s attendance, person by person: days in, late, on leave (by kind) and absent. With a person: every day of theirs, with the times in and out, how late and what HR changed.',
    also: 'late absent leave days worked hours timesheet clock in clock out punch monthly attendance report',
    pages: ['/attendance/records'],
    may: seesAttendance,
    input: { month: month(), department: text('One department, by name.'), person: text('One person, by name or code: their days one by one.') },
    async run(a, ctx) {
      const [{ loadBoard }, engine, { lookOf }] = await Promise.all([
        import('@/lib/attendance/server'), import('@/lib/attendance/engine'), import('@/app/(portal)/attendance/_components/codes'),
      ])
      const { config, month: facts } = dataOf(await loadBoard(first(a.month)))
      const links = onPortal(ctx, '/attendance/records', { m: a.month })
      const grid = engine.monthGrid({ config, month: facts, today: config.today, now: config.now })
      if (!grid.rows.length) return { month: a.month, note: 'Nobody clocks in this month. attendance_settings says who does, and from when.', ...links, rows: [] }
      const leaveOf = (cells: ReadonlyArray<{ code: string }>) => Object.fromEntries(config.leaveTypes.map(t => [t.name, cells.filter(c => c.code === t.code).length]).filter(([, n]) => n))
      if (a.person) {
        const { person, cells, t } = pickOne(grid.rows, a.person, r => [r.person.name, r.person.code], 'person who clocks in this month')
        return {
          month: a.month, name: person.name, code: person.code, department: person.department, days_in: t.inD, late: t.late, on_leave: t.leave, leave: leaveOf(cells), absent: t.abs, ...links,
          rows: cells.flatMap((c, i) => c.code ? [said({
            day: grid.days[i], weekday: engine.wd3(grid.days[i]), what: lookOf(c.code, config).label, in: c.in, out: c.out, late_minutes: some(c.lateMin), hours: c.workedMin ? r2(c.workedMin / 60) : null,
            where: c.place, flags: c.flags, holiday: c.holiday, changed_by_hr: c.edited || null, note: c.note,
          })] : []),
        }
      }
      const department = a.department ? pickDepartment(config.departments.map(d => d.name), a.department) : undefined
      const rows = grid.rows.filter(r => !department || r.person.department === department)
      return {
        month: a.month, ...(department ? { department } : {}), people: rows.length,
        totals: { days_in: sum(rows, r => r.t.inD), late: sum(rows, r => r.t.late), on_leave: sum(rows, r => r.t.leave), absent: sum(rows, r => r.t.abs) },
        ...links,
        rows: rows.map(r => said({ name: r.person.name, code: r.person.code, department: r.person.department, days_in: r.t.inD, late: r.t.late, on_leave: r.t.leave, leave: r.t.leave ? leaveOf(r.cells) : null, absent: r.t.abs })),
      }
    },
  }),
  listTool({
    name: 'leave_and_requests',
    title: 'Attendance requests',
    area: 'HR',
    about: 'What people asked for on Attendance: leave, overtime, clock-in corrections, changes to their record and extra manpower — whom each waits for (their upline, then HR), since when, and how it was decided. Newest first; the ones still waiting unless asked otherwise. A bank account or NRIC in a change is never given.',
    also: 'leave application annual leave sick leave overtime ot correction approve approval pending request apply leave who is on leave next',
    pages: ['/attendance/requests'],
    may: seesAttendance,
    input: {
      show: choice('Still waiting, or already decided.', ['waiting', 'decided', 'all'], 'waiting'),
      kind: choice('One kind of request.', ['any', 'leave', 'ot', 'correction', 'profile', 'manpower'], 'any'),
      person: text('Words of a person\'s name.'),
      month: optionalMonth('Only requests for days of this month, YYYY-MM (one with no days: sent in it).'),
    },
    async run(a, ctx) {
      const [{ loadConfig, loadRequests }, words, { touches }] = await Promise.all([import('@/lib/attendance/server'), import('@/lib/attendance/requests'), import('@/lib/attendance/close')])
      const [configRead, requestsRead] = await Promise.all([loadConfig(), loadRequests()])
      const config = dataOf(configRead)
      const all = dataOf(requestsRead).map(r => words.shownChanges(r, ctx.user))
      const now = new Date()
      const rows = all.filter(r => (a.show === 'all' || (words.bucketOf(r) === 'decided') === (a.show === 'decided')) && (a.kind === 'any' || r.kind === a.kind) && means(a.person, r.who) && (!a.month || touches(r, first(a.month))))
        .sort((x, y) => y.sentAt.localeCompare(x.sentAt))
      const changes = (r: (typeof all)[number]) => (Array.isArray(r.detail.changes) ? (r.detail.changes as Array<Record<string, unknown>>) : []).map(c => {
        const what = String(c.field ?? c.key ?? 'a field')
        return /account|nric|passport|\bic\b/i.test(`${c.key ?? ''} ${what}`.replace(/_/g, ' ')) ? `${what} (not shown)` : `${what}: ${c.from || '—'} → ${c.to || '—'}`
      })
      return {
        waiting_for_hr: all.filter(r => words.bucketOf(r) === 'hr').length, waiting_at_an_upline: all.filter(r => words.bucketOf(r) === 'upline').length, decided: all.filter(r => words.bucketOf(r) === 'decided').length,
        ...onPortal(ctx, '/attendance/requests'),
        rows: rows.map(r => {
          const at = words.waitingStep(r)
          return said({
            ref: r.ref, who: r.who, what: words.kindLabel(r, config.leaveTypes), when: words.whenLabel(r), from: r.from, to: r.to === r.from ? null : r.to, amount: words.amountLabel(r) === '—' ? null : words.amountLabel(r), reason: r.reason,
            changes: r.kind === 'profile' ? changes(r) : null, state: words.statusOf(r)[1], waits_for: at ? (at.role === 'hr' ? 'HR' : at.approver) : null, waiting_since: at ? moment(at.arrivedAt ?? r.sentAt) : null, waited: words.sinceLabel(r, now),
            sent_at: moment(r.sentAt), sent_by: r.onBehalf ? r.by : null, decided_at: moment(r.decidedAt),
            decisions: r.steps.filter(s => s.state === 'approved' || s.state === 'rejected').map(s => `${s.state === 'approved' ? 'Approved' : 'Rejected'} by ${s.decidedBy ?? s.approver}${s.note ? `: ${s.note}` : ''}`),
            has_a_file: r.hasAttachment || null,
          })
        }),
      }
    },
  }),
  listTool({
    name: 'leave_balances',
    title: 'Leave balances',
    area: 'HR',
    about: 'How many days of leave everybody has left this year, of how many, used and still waiting — annual leave unless another type is named. With a person: every type of theirs and the history of the one asked for. No opening balance entered means the days used before the portal are not counted.',
    also: 'annual leave left al balance entitlement sick leave remaining days off carry forward',
    pages: ['/attendance/balances'],
    may: seesAttendance,
    input: {
      person: text('One person, by name or code: all their leave types.'), department: text('One department, by name.'),
      leave_type: text('A leave type by name or code (Annual leave, SL …). Annual leave when left out.'),
      show: choice('low: 2 days or less left. no_opening: no opening balance entered.', ['all', 'low', 'no_opening'], 'all'),
    },
    async run(a, ctx) {
      const [{ loadConfig, loadLedger }, { balanceOf, serviceYears }] = await Promise.all([import('@/lib/attendance/server'), import('@/lib/attendance/engine')])
      const [configRead, ledgerRead] = await Promise.all([loadConfig(), loadLedger(Number(ctx.today.slice(0, 4)))])
      const config = dataOf(configRead)
      const ledger = dataOf(ledgerRead)
      const links = onPortal(ctx, '/attendance/balances')
      if (!config.leaveTypes.length) return { year: ledger.year, note: 'No leave type is set up yet.', ...links, rows: [] }
      const type = a.leave_type ? pickOne(config.leaveTypes, a.leave_type, t => [t.name, t.code], 'leave type') : config.leaveTypes.find(t => t.code === 'AL') ?? config.leaveTypes[0]
      const days = (b: ReturnType<typeof balanceOf>) => said({ covered: b.covered ? null : 'No entitlement group covers them', left: b.left, of: b.of, used: b.used, waiting: some(b.pending) })
      const opened = new Set(ledger.entries.filter(e => e.kind === 'opening' && e.code === type.code).map(e => e.staffId))
      if (a.person) {
        const p = pickOne(config.people, a.person, x => [x.name, x.code], 'person')
        return {
          year: ledger.year, name: p.name, department: p.department, years_of_service: serviceYears(p.hireDate, config.today),
          balances: config.leaveTypes.map(t => ({ leave_type: t.name, ...days(balanceOf(p, t, config, ledger, config.today)) })),
          history_of: type.name, ...links,
          rows: balanceOf(p, type, config, ledger, config.today).rows.map(r => said({ when: r.dateLabel, what: r.entry, days: r.days, left_after: r.left, by: r.by, ref: r.ref })),
        }
      }
      const department = a.department ? pickDepartment(config.departments.map(d => d.name), a.department) : undefined
      const people = config.people.filter(p => !department || p.department === department).map(p => ({ p, b: balanceOf(p, type, config, ledger, config.today), opened: opened.has(p.id) }))
      const low = people.filter(x => x.b.left !== null && x.b.left <= 2)
      const without = people.filter(x => !x.opened)
      return {
        year: ledger.year, leave_type: type.name, ...(department ? { department } : {}), people: people.length, two_days_or_less: low.length, no_opening_balance: without.length, ...links,
        rows: (a.show === 'low' ? low : a.show === 'no_opening' ? without : people).map(({ p, b, opened: entered }) => ({ name: p.name, ...said({ code: p.code, department: p.department }), ...days(b), opening_entered: entered })),
      }
    },
  }),
  listTool({
    name: 'attendance_month_close',
    title: 'Month close',
    area: 'HR',
    about: 'Whether a month\'s attendance can be closed before payroll: the steps, the absent and incomplete days still to decide, the requests still waiting, and once closed what payroll took. The rows are the register, one line per person: days, late, leave, absent, unpaid days, hours and overtime.',
    also: 'close attendance register statutory unpaid days overtime hours payroll freeze',
    pages: ['/attendance/close'],
    may: seesAttendance,
    input: { month: month() },
    async run(a, ctx) {
      const [{ loadBoard, loadRequests }, close, engine, { readRegister }, { payrollMarksFor }, { MARK_WORDS }] = await Promise.all([
        import('@/lib/attendance/server'), import('@/lib/attendance/close'), import('@/lib/attendance/engine'), import('@/lib/attendance/register'),
        import('@/lib/attendance/payroll-write'), import('@/lib/attendance/payroll'),
      ])
      const m = first(a.month)
      const [boardRead, requestsRead] = await Promise.all([loadBoard(m), loadRequests()])
      const { config, month: facts } = dataOf(boardRead)
      const requests = dataOf(requestsRead)
      const board = { config, month: facts, today: config.today, now: config.now }
      const closedAt = facts.close?.status === 'closed' ? facts.close.closedAt : null
      const people = engine.trackedPeople(board, engine.monthDays(m))
      const [register, payroll] = await Promise.all([
        readRegister(m, { ctx: board, requests }), closedAt ? payrollMarksFor(m, closedAt, people.map(p => ({ staffId: p.id, name: p.name }))) : null,
      ])
      const { frozen, rows } = dataOf(register)
      const days = engine.daysToDecide(board)
      const undecided = days.filter(d => !d.decision)
      const waiting = close.waitingIn(requests, m)
      const leaveNames = new Map(config.leaveTypes.map(t => [t.code, t.name]))
      const left = (payroll ?? []).filter((p): p is typeof p & { mark: Exclude<typeof p.mark, 'in'> } => p.mark !== 'in')
      const figures = said({
        month: a.month, state: closedAt ? `Closed ${moment(closedAt)}${facts.close?.closedBy ? ` by ${facts.close.closedBy}` : ''}` : 'Open', due: close.dueBy(m), people: people.length,
        steps: close.closeNodes(waiting.length, undecided.length, !!closedAt, closedAt ? moment(closedAt) : null).map(n => ({ step: n.label, state: n.note })),
        days_to_decide: undecided.map(d => ({ name: d.person.name, day: d.day, what: close.dayLine(d.day, d.code, d.info.in) })),
        requests_waiting: waiting.map(r => ({ ref: r.ref, who: r.who, what: close.kindLabel(r, leaveNames), when: close.whenLabel(r), where: close.waitingAt(r) })),
        payroll: payroll ? said({ state: close.payrollLine(payroll), not_sent: left.map(p => ({ name: p.name, why: MARK_WORDS[p.mark] })) }) : null,
        register_is: frozen ? 'The one frozen on close' : 'As reckoned now: the month is not closed',
        ...onPortal(ctx, '/attendance/close', { m: a.month }),
      })
      return {
        ...figures,
        rows: rows.map(r => ({ code: r.code, name: r.name, days_in: r.days, late: r.late, leave: r.leave, absent: r.absent, unpaid_days: r.unpaid, hours: r.hours, ot_hours: r.ot, rest_day_ot_hours: r.otRest, holiday_ot_hours: r.otPh })),
      }
    },
  }),
  tool({
    name: 'attendance_readiness',
    title: 'Readiness',
    area: 'HR',
    about: 'What is still missing before people can clock in properly: logins, uplines, schedules, hire dates, opening leave balances, permission templates and next year\'s holidays — each with who it is and where it is fixed.',
    also: 'setup checklist missing login schedule hire date opening balance holidays',
    pages: ['/attendance/readiness'],
    may: seesAttendance,
    async run(_, ctx) {
      const [{ loadConfig, loadLedger }, { readinessCount, readinessRows }] = await Promise.all([import('@/lib/attendance/server'), import('@/lib/attendance/readiness')])
      const [configRead, ledger] = await Promise.all([loadConfig(), loadLedger(Number(ctx.today.slice(0, 4)))])
      const config = dataOf(configRead)
      const rows = readinessRows(config, ledger.ok ? ledger.data : null, config.today)
      return { to_fix: readinessCount(rows), checks: rows.map(r => said({ what: r.title, detail: r.sub, state: r.fix ? 'To fix' : 'OK', fix_on: r.fix ? ctx.link(r.fix.href) : null })), ...onPortal(ctx, '/attendance/readiness') }
    },
  }),
  tool({
    name: 'attendance_settings',
    title: 'Attendance settings',
    area: 'HR',
    about: 'Attendance\'s rules: who clocks in and from when, the working schedules, the work locations and their fences, public holidays, leave types with their entitlement, overtime rates, who approves which request, and the clock-in policy (grace, day cutover, photo, correction limit).',
    also: 'working hours schedule shift office hours public holiday leave entitlement overtime rate approval route geofence location policy grace',
    pages: ['/attendance/settings'],
    may: seesAttendance,
    input: {
      part: choice('One part of the settings, or all of them.', ['all', 'who_clocks', 'schedules', 'locations', 'holidays', 'leave_types', 'overtime', 'approval_routes', 'policy'], 'all'),
      year: wholeNumber('The year of the public holidays. This year when left out.', 2020, 2100, 0),
    },
    async run(a, ctx) {
      const [{ loadConfig }, words, { ROUTE_WORDS }, { policyOn }] = await Promise.all([import('@/lib/attendance/server'), import('@/lib/attendance/settings'), import('@/lib/attendance/requests'), import('@/lib/attendance/engine')])
      const config = dataOf(await loadConfig())
      const titleName = (id: string) => config.titles.find(t => t.id === id)?.name ?? id
      const named = <T extends { id: string; name: string }>(rows: readonly T[], id: string | null) => rows.find(x => x.id === id)?.name ?? null
      const policy = policyOn(config.today, config.policies)
      const year = a.year || Number(ctx.today.slice(0, 4))
      const parts = {
        who_clocks: config.assignments.map(x => said({
          applies_to: x.level === 'company' ? 'Everybody, unless a title or a person says otherwise' : `${x.level === 'title' ? 'Title' : 'Person'}: ${x.label}`,
          mode: x.mode === 'clock' ? 'Clocks in' : x.mode === 'no_clock' ? 'Fixed hours, no clock-in' : 'Off', from: x.from,
          schedule: named(config.schedules, x.scheduleId), where: x.mode === 'off' ? null : x.anywhere ? 'Anywhere' : named(config.locations, x.locationId), overtime: x.mode === 'off' ? null : x.ot?.replace('_', ' '),
        })),
        schedules: config.schedules.map(s => ({ name: s.name, week: words.scheduleSum(s), used_by: words.scheduleUsers(s, config, config.today), days: s.days.map(d => (d.type === 'work' ? `${d.day} ${d.start}–${d.end}${d.break ? `, ${d.break} min break` : ''}` : `${d.day} ${d.type} day`)) })),
        locations: config.locations.map(l => said({ name: l.name, address: l.address, holidays_of: l.state, fence_metres: l.radius, no_pin_yet: l.lat === null || null })),
        holidays: config.holidays.filter(h => h.day.startsWith(`${year}-`)).sort((x, y) => x.day.localeCompare(y.day)).map(h => said({ day: h.day, name: h.name, kind: h.kind, states: h.states })),
        leave_types: config.leaveTypes.map(t => said({ code: t.code, name: t.name, entitlement: words.entitlementLine(t, titleName), groups: t.groups.map(g => words.groupSummary([g], false, titleName)), rules: t.rules, approved_by: ROUTE_WORDS[t.route], unpaid: t.unpaid || null, comes_out_of: t.drawsFrom, earned_month_by_month: t.accrues || null })),
        overtime: { rates: config.otRates.map(o => ({ day: { work: 'Work day', off: 'Off day', rest: 'Rest day', ph: 'Public holiday' }[o.dayType], times: o.multiplier, by_law_at_least: o.minimum })), base: policy?.otBase === 'fixed' ? 'Basic + fixed allowance' : 'Basic', not_paid_above_monthly_wage: policy?.otWageCap ?? null },
        approval_routes: config.routes.map(r => said({ for: r.scope === 'company' ? 'Everybody' : `Title: ${r.titleId ? titleName(r.titleId) : r.label}`, request: r.label, approved_by: ROUTE_WORDS[r.route], why: r.why })),
        policy: policy ? {
          in_force_from: policy.from, grace_minutes: policy.graceMin, may_clock_in_early_by_minutes: policy.earliestInMin, work_day_turns_at: policy.cutover, photo_required: policy.photoRequired,
          outside_the_fence: policy.fenceMode === 'refuse' ? 'Refused' : 'Allowed, and flagged', corrections_a_month: policy.correctionsPerMonth, overtime_warning_at_hours: policy.otWarnH, overtime_flag_at_hours: policy.otFlagH, photos_kept_days: policy.photoKeepDays,
        } : null,
      }
      return { ...(a.part === 'all' ? parts : { [a.part]: parts[a.part] }), ...(a.part === 'all' || a.part === 'holidays' ? { holidays_year: year } : {}), ...onPortal(ctx, '/attendance/settings') }
    },
  }),

  // ── Hiring ────────────────────────────────────────────────────────────────
  listTool({
    name: 'hiring_requests',
    title: 'Hiring requests',
    area: 'HR',
    about: 'The roles departments and subsidiaries asked HR to hire for: who asked, how many, whose it is, how long it has been open and how far its candidates are (shortlisted, done appointment, offered, hired, not selected). Pending waits for HR\'s decision, Acknowledged is being worked on. hiring_request gives one in full.',
    also: 'recruitment vacancy manpower job opening position headcount candidate interview offered hired pending approval',
    pages: ['/hiring/requests'],
    may: readsHiring,
    input: {
      status: choice('open: pending, more info needed and acknowledged.', ['open', 'pending', 'more_info_needed', 'acknowledged', 'filled', 'cancelled', 'declined', 'all'], 'open'),
      search: text('Words in the number, position, department, company, requester, owner or a candidate\'s name.'),
    },
    async run(a, ctx) {
      const [{ loadHiringBoard }, view] = await Promise.all([import('@/lib/hiring/board'), import('@/lib/hiring/view')])
      const board = boardOf(await loadHiringBoard())
      const open = ['submitted', 'needs_info', 'acknowledged']
      const wanted: Readonly<Record<string, readonly string[]>> = { open, pending: ['submitted'], more_info_needed: ['needs_info'], acknowledged: ['acknowledged'], filled: ['filled'], cancelled: ['cancelled'], declined: ['declined'] }
      const rows = board.requests
        .filter(r => a.status === 'all' || wanted[a.status].includes(r.status))
        .filter(r => finds(a.search, r.id, view.requestTitle(r), view.answerOf(r, 'dept'), r.requesterCompany, r.requesterName, view.personName(board, r.ownerId), ...r.candidates.map(c => c.name)))
      return {
        by_status: Object.fromEntries(Object.entries(view.STATUS).map(([s, w]) => [w.label, board.requests.filter(r => r.status === s).length]).filter(([, n]) => n)),
        ...onPortal(ctx, '/hiring/requests'),
        rows: rows.map(r => said({
          number: r.id, position: view.answerOf(r, 'position'), headcount: view.headcountOf(r), department: view.answerOf(r, 'dept'), company: r.requesterCompany, status: view.STATUS[r.status].label,
          requested_by: r.requesterName, through_the_guest_link: r.source === 'guest' || null, owner: view.personName(board, r.ownerId) || 'Unassigned', submitted: view.dayKey(r.submittedAt),
          open_for_days: open.includes(r.status) ? view.daysBetween(r.submittedAt, new Date().toISOString()) : null, budget_a_month: view.budgetText(view.answerOf(r, 'budget')), start: view.answerOf(r, 'start'),
          candidates: r.candidates.length ? Object.fromEntries(view.pipeline(r).filter(p => p.value !== '0').map(p => [p.label.toLowerCase().replace(/ /g, '_'), Number(p.value)])) : null,
          hired: r.hiredNames, hired_through: r.hiredThrough, hiring_cost: r.hiringCost,
        })),
      }
    },
  }),
  tool({
    name: 'hiring_request',
    title: 'A hiring request',
    area: 'HR',
    about: 'One hiring request in full: what was asked for and the job description, each candidate with their stage, contact, answers and notes, and the trail of what happened. Files are named, never opened here.',
    also: 'candidate candidates applicant interview resume job description trail recruitment',
    pages: ['/hiring/requests/[id]'],
    may: readsHiring,
    input: { request: needText('Its number (HR-012), or words of its position.') },
    async run(a, ctx) {
      const [{ loadHiringBoard }, view, { reasonLabel }] = await Promise.all([import('@/lib/hiring/board'), import('@/lib/hiring/view'), import('@/lib/hiring/reasons')])
      const board = boardOf(await loadHiringBoard())
      const label = (r: (typeof board.requests)[number]) => `${r.id} ${view.requestTitle(r)}${r.requesterCompany ? ` (${r.requesterCompany})` : ''}`
      const r = pickOne(board.requests, a.request, x => [x.id, label(x)], 'hiring request')
      return said({
        number: r.id, position: view.requestTitle(r), status: view.STATUS[r.status].label, asked: view.pageMeta(r), owner: view.personName(board, r.ownerId) || 'Unassigned', assisted_by: view.personName(board, r.assistedBy),
        requester_phone: r.requesterPhone, requirements: view.pageTiles(r).map(t => ({ what: t.label, answer: t.value })), details: view.longTexts(r).filter(t => t.value !== '—').map(t => ({ what: t.label, text: t.value })),
        candidates: r.candidates.map(c => said({
          name: c.name, stage: view.STAGE[c.stage].label, phone: c.phone, source: c.source, note: c.note, answers: withoutIds(view.candidateInfo(c, board.candidateFields)).map(i => `${i.label}: ${i.value}`),
          not_selected_because: c.stage === 'rejected' ? reasonLabel(board.talentReasons, board.talents.find(t => t.id === c.talentId)?.reason) : null, in_the_talent_bank: c.talentId ? true : null, files: c.files.map(f => `${f.type}: ${f.name}`),
        })),
        hired: r.hiredNames, trail: r.events.map(e => said({ when: moment(e.at), what: e.what, who: e.who, note: e.note })),
        ...onPortal(ctx, `/hiring/requests/${encodeURIComponent(r.id)}`),
      })
    },
  }),
  tool({
    name: 'hiring_insights',
    title: 'Hiring insights',
    area: 'HR',
    about: 'How hiring is going in a month, or over all time: open roles, people hired, average days to fill, cost and cost per hire (with the change on the month before), by source and by department, and every request of the period with its days — and the roles open today with their candidates\' stages, whatever the period.',
    also: 'recruitment statistics time to hire cost per hire source of hire open roles vacancies report',
    pages: ['/hiring/insights'],
    may: readsHiring,
    input: { month: month(), all_time: flag('Over all time instead of one month.') },
    async run(a, ctx) {
      const [{ loadHiringBoard }, view, { insightsOf, openRoles }] = await Promise.all([import('@/lib/hiring/board'), import('@/lib/hiring/view'), import('@/lib/hiring/insights')])
      const board = boardOf(await loadHiringBoard())
      const owner = (id: string | null) => view.personName(board, id)
      const period = a.all_time ? 'all' as const : a.month === ctx.month ? 'this' as const : `m:${a.month}` as const
      const i = insightsOf(board.requests, period, ctx.today, owner, view.departmentNames(board))
      return {
        period: a.all_time ? 'All time' : a.month,
        figures: i.cards.map(c => said({ what: c.label, value: figureOf(c.value), change: c.delta })),
        open_today: openRoles(board, ctx.today, owner).map(o => said({ role: o.position, where: o.where, status: view.STATUS[o.status].label, owner: o.owner, open_for: o.openFor, hired_of_wanted: o.hired, candidates: o.stages.map(x => `${view.STAGE[x.stage].label} ${x.n}`), latest: o.latest ? `${o.latest.what} · ${o.latest.when}` : null })),
        by_source: i.sources.map(x => said({ source: x.name, hired: figureOf(x.pax), cost: figureOf(x.cost) })),
        by_department: i.departments.map(d => ({ department: d.name, requests: d.mix, speed: d.avg })),
        requests: i.rows.map(x => said({ number: x.id, position: x.position, department: x.department, company: x.company, status: view.STATUS[x.status].label, submitted: x.submitted, days_to_acknowledge: x.toAck, days_to_fill: x.toFill, hired: x.hired.replace(/^Hired: /, ''), source: x.source, cost: figureOf(x.cost) })),
        ...onPortal(ctx, '/hiring/insights'),
      }
    },
  }),
  listTool({
    name: 'talent_bank',
    title: 'Talent Bank',
    area: 'HR',
    about: 'Good candidates kept on file: their position, contact, why they are kept, where they came from, whether they are in an open request now, notes and the names of their files. Files themselves open on the portal only.',
    also: 'candidates cv resume pool kept applicants phone email not selected folder',
    pages: ['/hiring/talent', '/hiring/talent/[id]'],
    may: readsHiring,
    input: { search: text('Words in a name, position, department, company, note, reason or phone.') },
    async run(a, ctx) {
      const [{ loadHiringBoard, loadTalentBank }, view, bank, { cameFrom, reasonLabel }] = await Promise.all([import('@/lib/hiring/board'), import('@/lib/hiring/view'), import('@/lib/hiring/bank'), import('@/lib/hiring/reasons')])
      const [boardRead, bankRead] = await Promise.all([loadHiringBoard(), loadTalentBank()])
      const board = boardOf(boardRead)
      const tree = { bank: bankRead.ok ? bankRead.bank : bank.EMPTY_BANK, talents: board.talents }
      const people = board.talents.map(t => said({
        number: t.no, name: t.name, position: t.position, department: t.department, kept_in: bank.pathLine(bank.placeOfTalent(t, tree.bank), tree), now: view.talentStatus(board, t).label,
        kept_because: reasonLabel(board.talentReasons, t.reason), came_from: cameFrom(board, t), phone: t.phone, email: t.email, notes: t.notes, files: t.files.map(f => `${f.type}: ${f.name}`), saved_by: t.savedBy, saved_on: t.savedAt ? view.dayKey(t.savedAt) : null,
      }))
      return {
        people_kept: board.talents.length, folders: bank.folderCards(bank.ROOT, tree).map(f => f.name),
        ...(tree.bank.files.length ? { other_files: tree.bank.files.map(f => ({ file: f.name, kept_in: bank.pathLine(f.parent, tree) })) } : {}),
        ...onPortal(ctx, '/hiring/talent'),
        rows: people.filter(p => finds(a.search, p.number, p.name, p.position, p.department, p.kept_in, p.notes, p.kept_because, p.phone, p.email)),
      }
    },
  }),

  // ── Documentation ─────────────────────────────────────────────────────────
  listTool({
    name: 'letters',
    title: 'Letters',
    area: 'HR',
    about: 'The letters on people\'s records (offer, confirmation, warning …): whose, what kind, when it was filed and whether they opened and acknowledged it — or, with show = missing, who has no letter of a kind that is compulsory. The files open on the portal only.',
    also: 'offer letter confirmation warning appointment contract employment letter acknowledged missing data center personal file',
    pages: ['/team/documentation'],
    may: readsDocuments,
    input: {
      show: choice('missing: the people without a compulsory letter.', ['all', 'not_acknowledged', 'missing'], 'all'),
      person: text('Words of a person\'s name.'), kind: text('One kind of letter, by name.'),
    },
    async run(a, ctx) {
      const [{ loadDocumentation }, model] = await Promise.all([import('@/lib/documentation/server'), import('@/lib/documentation/model')])
      const doc = dataOf(await loadDocumentation())
      const links = onPortal(ctx, '/team/documentation', { tab: a.show === 'missing' ? 'data-center' : 'letters' })
      const live = model.liveLetters(doc.letters)
      const kinds = doc.letterTypes.map(t => said({ kind: t.name, on_file: t.count, compulsory: t.compulsory || null, people_without: t.compulsory ? model.missingCount(t, doc.people, doc.letters) : null }))
      const kind = a.kind ? pickOne([...new Set(doc.letters.map(l => l.typeName).concat(doc.letterTypes.map(t => t.name)))], a.kind, n => [n], 'kind of letter') : undefined
      if (a.show === 'missing') {
        const types = kind ? doc.letterTypes.filter(t => t.name === kind) : doc.letterTypes
        const without = model.dataCenterPeople(doc).map(p => ({ p, types: model.missingFor(p.id, doc.letters, types) })).filter(x => x.types.length && means(a.person, x.p.name, x.p.code))
        return { kinds, ...links, rows: without.map(({ p, types: none }) => ({ name: p.name, position: p.line, missing: none.map(t => t.name) })) }
      }
      const rows = (a.show === 'not_acknowledged' ? live.filter(l => !l.acknowledgedAt) : doc.letters).filter(l => (!kind || l.typeName === kind) && means(a.person, l.staffName)).sort((x, y) => y.filedAt.localeCompare(x.filedAt))
      return {
        letters_on_file: live.length, acknowledged: live.filter(l => l.acknowledgedAt).length, kinds, ...links,
        rows: rows.map(l => said({
          ref: l.ref, name: l.staffName, kind: l.typeName, file: l.fileName, filed_at: moment(l.filedAt), filed_by: l.filedBy, state: model.LETTER_STATUS[model.letterStatus(l)].label,
          opened_at: moment(l.readAt), acknowledged_at: moment(l.acknowledgedAt), kept_from_them: l.hiddenAt ? true : null,
        })),
      }
    },
  }),
  listTool({
    name: 'documents',
    title: 'Documentation',
    area: 'HR',
    about: 'HR\'s files: the documents shared with departments (handbooks, policies, forms) and what HR keeps in the Data center\'s own folders — name, where it is, who sees it, who uploaded it and when. The files open on the portal only.',
    also: 'handbook policy form template company file folder data center shared department upload',
    pages: ['/team/documentation'],
    may: readsDocuments,
    input: { search: text('Words in the file\'s name, its folder or a department.') },
    async run(a, ctx) {
      const [{ loadDocumentation }, { loadDrive }, drive] = await Promise.all([import('@/lib/documentation/server'), import('@/lib/documentation/drive-server'), import('@/lib/documentation/drive')])
      const [docRead, driveRead] = await Promise.all([loadDocumentation(), loadDrive()])
      const doc = dataOf(docRead)
      const kept = driveRead.ok ? driveRead.data : drive.EMPTY_DRIVE
      const files = [
        ...doc.documents.filter(d => !d.deletedAt).map(d => said({ ref: d.ref, name: d.name, file: d.fileName, kept_in: 'Documents', shared_with: d.departments, uploaded_at: moment(d.uploadedAt), uploaded_by: d.uploadedBy, size: drive.sizeLabel(d.size) })),
        ...kept.files.filter(f => !f.deletedAt).map(f => said({
          ref: f.ref, file: f.fileName, kept_in: `Data center › ${drive.pathLine(f.parent, doc, kept)}`, only_shown_to: f.lock ? drive.lockWords(f.lock) : null, its_person_sees_it: f.memberSees,
          uploaded_at: moment(f.uploadedAt), uploaded_by: f.uploadedBy, size: drive.sizeLabel(f.size),
        })),
      ] as Array<Record<string, unknown>>
      return {
        shared_documents: doc.documents.filter(d => !d.deletedAt).length, data_center_files: kept.files.filter(f => !f.deletedAt).length, data_center_folders: kept.folders.map(f => drive.pathLine(drive.folderAt(f.id), doc, kept)).sort(),
        ...onPortal(ctx, '/team/documentation'),
        rows: files.filter(f => finds(a.search, f.name, f.file, f.kept_in, ...(Array.isArray(f.shared_with) ? f.shared_with : []))).sort((x, y) => String(y.uploaded_at ?? '').localeCompare(String(x.uploaded_at ?? ''))),
      }
    },
  }),
  tool({
    name: 'memos',
    title: 'Published memos',
    area: 'HR',
    about: 'What HR published to people: each memo with who it went to and how many acknowledged it. With words of one memo\'s title: its text and who has acknowledged, opened, or not opened it yet.',
    also: 'announcement notice memo circular acknowledged read receipt who has not read who has not acknowledged publish',
    pages: ['/team/documentation'],
    may: readsDocuments,
    input: { memo: text('One memo, by words of its title.') },
    async run(a, ctx) {
      const [{ loadDocumentation }, model] = await Promise.all([import('@/lib/documentation/server'), import('@/lib/documentation/model')])
      const doc = dataOf(await loadDocumentation())
      const links = onPortal(ctx, '/team/documentation', { tab: 'publish' })
      if (!a.memo) {
        return { memos: doc.published.map(m => said({ title: m.title, kind: m.kind, published_at: moment(m.publishedAt), went_to: model.publishedAudience(m), acknowledged: model.ackLine(m).line, file: m.attachmentName, withdrawn: model.withdrawnLine(m) })), ...links }
      }
      // By its title first: the day in the label would answer to any number in the words.
      const titled = doc.published.filter(x => finds(a.memo, x.title))
      const m = pickOne(titled.length ? titled : doc.published, a.memo, x => [`${x.title} (${x.kind}, ${moment(x.publishedAt)})`, x.title], 'published memo')
      const [{ previewPublished }, { receiptOf, previewSummary }] = await Promise.all([import('@/lib/documentation/actions'), import('@/lib/memos/model')])
      const read = await previewPublished(m.id)
      if (!read.ok) throw new ToolProblem(read.reason)
      const p = read.preview
      const standing = (label: string) => p.people.filter(x => receiptOf(x).label === label)
      return said({
        title: p.title, kind: p.kind, from: p.sender, published_at: moment(p.publishedAt), must_be_acknowledged: p.requiresAck, withdrawn_at: moment(p.withdrawnAt), file: p.attachment?.name ?? null, text: p.body, how_it_stands: previewSummary(p.people),
        acknowledged: standing('Acknowledged').map(x => ({ name: x.name, department: x.department, at: moment(x.acknowledgedAt) })),
        opened_not_acknowledged: standing('Opened').map(x => ({ name: x.name, department: x.department, opened_at: moment(x.readAt) })),
        not_opened: standing('Delivered').map(x => ({ name: x.name, department: x.department })), no_login_yet: standing('No login yet').map(x => x.name),
        ...links,
      })
    },
  }),

  // ── Member services ───────────────────────────────────────────────────────
  listTool({
    name: 'member_services',
    title: 'Member services',
    area: 'HR',
    about: 'What the Revenue team sent HR from their app: claims (outstation, Airbnb, food, others), member replacements and waiting-list applications. The pending ones unless asked otherwise. With a request number or words that name one: that request\'s facts and its history.',
    also: 'request review claim replacement waiting list revenue member pending approve reject rq submitted who sent',
    pages: ['/member-admin'],
    may: runsMemberServices,
    input: {
      status: choice('Where they stand. pending: still to be decided.', ['pending', 'approved', 'withdrawn', 'rejected', 'all'], 'pending'),
      kind: choice('One kind of request.', ['all', 'claim', 'replacement', 'waiting'], 'all'),
      search: text('Words in the number, the title, who sent it, or the person it is about.'),
      request: text('One request, by its number (RQ-2610-004): everything about it.'),
    },
    async run(a, ctx) {
      const [{ adminMemberAction }, { loadRequestFacts }, ms] = await Promise.all([import('@/lib/member/server'), import('@/app/(portal)/member-admin/_lib/member-services'), import('@/lib/member/member-services')])
      const [read, facts] = await Promise.all([adminMemberAction({ action: 'list' }), loadRequestFacts()])
      if (!read.ok) throw new ToolProblem(read.error)
      const { requests, departments } = read.data
      const amountOf = (r: (typeof requests)[number]) => { const n = Number(r.detail.amount); return r.kind === 'claim' && r.detail.amount != null && Number.isFinite(n) ? r2(n) : null }
      const line = (r: (typeof requests)[number]) => said({
        number: r.requestNo, kind: ms.KIND_WORD[r.kind] ?? r.kind, what: ms.requestTitle(r, facts?.[r.id]), sent_by: facts?.[r.id]?.submittedBy, sub_department: departments.find(d => d.id === r.detail.subDepartmentId)?.name,
        amount: amountOf(r), state: ms.requestStatus(r.status).name, sent_at: moment(r.submittedAt ?? r.createdAt),
      })
      if (a.request) {
        const r = pickOne(requests, a.request, x => [x.requestNo, `${x.requestNo ?? ''} ${ms.requestTitle(x, facts?.[x.id])}`], 'request')
        return {
          ...line(r), ...(r.note ? { note: r.note } : {}), facts: withoutIds(ms.requestFacts(r, facts?.[r.id], read.data).map(f => ({ label: f.l, value: f.v }))),
          ...onPortal(ctx, '/member-admin', { request: r.id }),
          rows: ms.requestHistory(facts?.[r.id], r.kind, r.detail).map(e => said({ when: moment(e.at), what: e.what, by: e.by, note: e.note })),
        }
      }
      const rows = ms.searchRequests(ms.filterRequests(ms.filterByStatus(requests, a.status), a.kind), a.search ?? '', facts)
      return {
        pending: Object.fromEntries(Object.entries(ms.KIND_WORD).map(([k, w]) => [w, requests.filter(r => r.kind === k && ms.isOpen(r)).length])),
        matching: rows.length, claims_total_amount: sum(rows, amountOf), ...onPortal(ctx, '/member-admin'),
        rows: [...rows].sort((x, y) => (y.submittedAt ?? y.createdAt).localeCompare(x.submittedAt ?? x.createdAt)).map(line),
      }
    },
  }),
  listTool({
    name: 'brand_weeks',
    title: 'Brand weeks',
    area: 'HR',
    about: 'Where each member of a Revenue sub-department worked every fair weekend of a month, and the brand it counts for: the booth the ERP\'s Sales Attending lists them at, or else the one they wrote the most bills at. Weeks are named by their Friday.',
    also: 'fair weekend booth roster sales attending who worked where brand duty erp',
    pages: ['/member-admin'],
    may: runsMemberServices,
    input: { month: month(), sub_department: text('The Revenue sub-department, by name. Fair when left out.'), person: text('Words of a member\'s name.') },
    async run(a, ctx) {
      const [{ listSubDepartments }, { fetchBrandWeeksAdmin }, { brandWeeksAdminRows }, { weekBrand }] = await Promise.all([
        import('@/app/(portal)/revenue/_lib/sub-departments'), import('@/app/(portal)/member-admin/brand-weeks-actions'), import('@/lib/member/brand-weeks-admin'), import('@/lib/member/member-services'),
      ])
      // The page takes them from its snapshot, which carries every request too: too much to ask for a name.
      const departments = await listSubDepartments()
      if (!departments.length) throw new ToolProblem('No Revenue sub-department is open to this account.')
      const sub = a.sub_department ? pickOne(departments, a.sub_department, d => [d.name], 'Revenue sub-department') : departments.find(d => plain(d.name) === 'fair') ?? departments[0]
      const read = await fetchBrandWeeksAdmin(sub.id, a.month)
      if (!read.ok) throw new ToolProblem(read.error)
      const brand = (code: string | null) => (code ? weekBrand(code)?.name ?? code : 'No brand')
      const rows = brandWeeksAdminRows(read.data).filter(r => means(a.person, r.person.name))
      return {
        month: a.month, sub_department: sub.name, erp_last_sent: moment(read.data.erpReceivedAt), names_the_portal_cannot_match: read.data.unlisted ?? [],
        ...onPortal(ctx, '/member-admin'),
        rows: rows.map(({ person, cells }) => said({
          name: person.name, title: person.title,
          weeks: cells.map(c => said({
            week: c.week, brand: c.state === 'none' ? null : brand(c.brand), where: c.erp?.venue ?? c.booths.find(b => b.scoring)?.venue, from: c.state === 'erp' ? 'ERP' : c.state === 'auto' ? 'Most of their bills' : null,
            nowhere: c.state === 'none' ? (c.booths.length ? 'No brand to place' : 'Not listed, no bills') : null, bills: some(sum(c.booths, b => b.orders)), sales: some(sum(c.booths, b => b.sales)), sold_at_another_booth: c.soldElsewhere || null,
          })),
        })),
      }
    },
  }),
  tool({
    name: 'claim_rates',
    title: 'Claim rates',
    area: 'HR',
    about: 'What the Revenue team may claim for a fair: the outstation rate per spot with each region\'s spots, the Airbnb limits, the food claim a day, and which titles may claim transport, air ticket and food.',
    also: 'outstation claim rate airbnb limit food claim per day transport plane ticket region venue spots allowance',
    pages: ['/member-admin'],
    may: runsMemberServices,
    async run(_, ctx) {
      const { loadClaimRates, loadFoodClaim, loadTransportClaim } = await import('@/app/(portal)/member-admin/_lib/member-services')
      const [rates, food, transport] = await Promise.all([loadClaimRates(), loadFoodClaim(), loadTransportClaim()])
      if (!rates && !food && !transport) throw new ToolProblem('The claim rates could not be read.')
      const names = (titles: ReadonlyArray<{ id: string; name: string }>, ids: readonly string[]) => titles.filter(t => ids.includes(t.id)).map(t => t.name)
      const region = new Map((rates?.regions ?? []).map(g => [g.id, g.name]))
      return {
        outstation: rates ? said({
          base: rates.base, a_spot: rates.perSpot, changed_at: moment(rates.updatedAt), changed_by: rates.updatedBy,
          regions: rates.regions.filter(g => g.active).map(g => ({ region: g.name, claim: g.noClaim ? 'No claim' : g.planeTicket ? 'The plane ticket' : `${g.spots} spots${rates.perSpot ? ` = RM ${r2(g.spots * rates.perSpot)}` : ''}` })),
          venues_without_a_region: rates.venues.filter(v => !v.regionId || !region.has(v.regionId)).map(v => v.name),
        }) : 'Could not be read',
        airbnb: rates ? said({ most_a_person_a_night: rates.perPaxNight, small_group_up_to: rates.groupMaxPax, small_group_most_a_night: rates.groupCapPerNight }) : 'Could not be read',
        food: food ? said({ for: food.subName, a_day: food.perDay, titles: names(food.titles, food.titleIds), changed_at: moment(food.updatedAt), changed_by: food.updatedBy }) : 'Could not be read',
        transport: transport ? said({ titles: names(transport.titles, transport.titleIds), air_ticket_titles: names(transport.titles, transport.airTicketTitleIds), changed_at: moment(transport.updatedAt), changed_by: transport.updatedBy }) : 'Could not be read',
        ...onPortal(ctx, '/member-admin'),
      }
    },
  }),

  // ── Admin ─────────────────────────────────────────────────────────────────
  tool({
    name: 'guest_link',
    title: 'Guest Link',
    area: 'HR',
    about: 'The link outsiders and subsidiaries book a meeting room or ask for manpower by: whether it is on, which parts are open, how many days ahead, the rooms and companies on it, and the bookings ahead made through it. The link itself is on the portal only.',
    also: 'visitor guest booking meeting room outsider subsidiary request manpower public page',
    pages: ['/admin/guest-link'],
    may: user => can(user, 'guest_link'),
    async run(_, ctx) {
      const [{ readGuestLinkAdmin }, { hm }] = await Promise.all([import('@/lib/guest/read'), import('@/lib/rooms/model')])
      const g = dataOf(await readGuestLinkAdmin())
      return {
        on: g.on, room_booking_open: g.booking, request_manpower_open: g.hiring, days_ahead: g.days,
        rooms: g.rooms.map(r => said({ room: r.name, seats: r.seats, location: r.location, guests_may_book_it: r.guestBookable })),
        companies: g.subs.map(s => ({ company: s.name, departments: s.departments })),
        bookings_ahead: g.bookings.filter(b => !b.cancelled).map(b => said({ ref: b.ref, day: b.day, from: hm(b.from), to: hm(b.to), room: b.roomName, title: b.title, booked_by: b.bookedBy, company: b.guestCompany, department: b.guestDepartment, people: b.pax })),
        hiring_requests_through_it: g.hires,
        ...onPortal(ctx, '/admin/guest-link'),
      }
    },
  }),
]
