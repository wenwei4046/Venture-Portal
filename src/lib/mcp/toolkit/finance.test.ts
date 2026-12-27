import { describe, expect, it, vi } from 'vitest'
import { actionsFromKeys } from '@/lib/permission-actions'
import { filteredRows, type Row } from '@/test/filtered-rows'
import { recordingSupabase } from '@/test/recording-supabase'
import type { Permission } from '@/lib/permissions'
import type { User } from '@/types'
import type { AgentCaller } from '../caller'
import { runNamed } from '../named'
import { FINANCE } from './finance'
import { addsUp } from './months'

vi.mock('server-only', () => ({}))

/**
 * An account without Payroll payouts reads payroll by department, and its AI never learns whom a salary voucher pays
 * (2026-12-26). Held here, because no such login can be tried on the real data.
 */
const PERSON = 'AINA RAHMAN'
const told = vi.hoisted(() => ({}) as Record<string, unknown>)

vi.mock('@/lib/daily-bank-data', () => ({
  fetchDailyBank: async (_db: unknown, date: string, o: { seesPayroll: boolean }) => { told.daily_bank = o.seesPayroll; return { date, columns: [], banks: [] } },
}))
vi.mock('@/lib/cfo-reports', async real => ({
  ...(await real<object>()),
  fetchLedgers: async (_db: unknown, o: { payrollByPerson?: boolean }) => { told.general_ledger = o.payrollByPerson; return [] },
}))
vi.mock('@/app/(portal)/dept-pool/_lib/dept-read', async real => ({
  ...(await real<object>()),
  readPoolHistory: async (_db: unknown, o: { seesPayroll: boolean }) => { told.department_pool = o.seesPayroll; return [] },
}))
vi.mock('@/app/(portal)/reconciliation/_lib/recon-read', () => ({
  readReconHub: async () => ({ banks: [], sessions: [{ id: 's', bankId: 'b', bank: 'Alliance', periodMonth: '2026-11-01', file: null, status: 'open', cleared: 1, total: 2 }] }),
}))
vi.mock('@/lib/recon-report-data', () => ({
  fetchReconReport: async () => ({
    model: {
      statementOpening: 0, statementClosing: 0, adjustedBank: 0, glClosing: 0, diff: 0, tie: true, sums: { bookReceipts: 0, bookPayments: 3000, stmtReceipts: 0, stmtPayments: 0 },
      outstandingPayments: [{ date: '2026-11-30', ref: 'JE-202611-0001', party: PERSON, description: `Salary Nov 2026 — ${PERSON}`, amount: 3000 }], outstandingReceipts: [], stmtPaymentsNotInBooks: [], stmtReceiptsNotInBooks: [],
    },
  }),
}))

vi.mock('@/app/(portal)/payments/requests/_lib/requests-read', async () => {
  const [{ staffRequestRow }, { parseRequest }] = await Promise.all([import('@/app/(portal)/payments/requests/_lib/requests-model'), import('@/lib/payment-requests/model')])
  const snap = { kind: 'direct_pay', departmentName: 'Marketing', total: 1425, payeeName: 'Bright Print', payeeBank: 'CIMB Bank', payeeAccount: '8001234567', items: [{ description: 'Backdrop', amount: 1425 }], files: [], shares: [] }
  const r = parseRequest({
    ...snap, id: 'r', requestNo: 'PRQ-2612-0018', status: 'with_finance', requesterName: 'AINA', departmentId: 'mkt', description: 'Backdrop', total: 1525, submittedAt: '2026-12-24T02:00:00Z', approvedByName: 'RACHEL',
    edits: [{ id: 'e', at: '2026-12-24T03:00:00Z', byName: 'AINA', approvedAt: '2026-12-24T02:30:00Z', approvedByName: 'RACHEL', was: snap, now: { ...snap, total: 1525 } }],
  })!
  return { readPaymentRequests: async () => ({ rows: [staffRequestRow(r, [])] }) }
})

const voucher = (id: string, over: Row) => ({
  id, voucher_no: `HV-PV-202611-${id}`, number: `HV-PV-202611-${id}`, direction: 'debit', amount: 100, payee_name: 'Tenaga Nasional', status: 'paid', voucher_type: 'expense', reference_type: null, description: 'Electricity', payment_date: '2026-11-30',
  created_at: '2026-11-30T02:00:00Z', target_pool: null, source_pool: null, fund_source_id: null, loan_id: null, bank_account_id: null, ...over,
})
const TABLES: Record<string, Row[]> = {
  payment_vouchers: [
    voucher('0001', {}),
    voucher('0900', { amount: 3000, payee_name: PERSON, reference_type: 'payroll_disbursement', description: `Payroll disbursement Nov 2026 — ${PERSON} (Marketing)` }),
  ],
  departments: [{ id: 'hr', name: 'HR', is_internal: false }, { id: 'mkt', name: 'Marketing', is_internal: false }],
}
const pay = { basic_salary: 2500, statutory_allowance: 0, non_statutory_allowance: 0, commission_amount: 0, epf_er: 325, socso_er: 0, eis_er: 0, period_month: '2026-11-01', employee_name: PERSON }
const { client } = recordingSupabase(
  call => { const rows = filteredRows(TABLES[call.table] ?? [], call.chain); return { data: call.single ? rows[0] ?? null : rows } },
  fn => ({ data: fn === 'get_dept_opex_rows' ? [pay] : [] }),
)

const person = (sensitive: User['sensitive'], ...permissions: Permission[]) => ({ id: 'u', name: 'Finance', role: 'finance', permissions, actions: actionsFromKeys(permissions), sensitive }) as unknown as User
const PAGES: Permission[] = ['treasury', 'reports', 'dept_reports', 'dept_pool', 'reconciliation', 'opex']
const BY_DEPARTMENT = person([], ...PAGES)
const BY_PERSON = person(['salary'], ...PAGES, 'payroll_payouts')
const named = (name: string) => FINANCE.find(t => t.name === name)!
const ask = (user: User, name: string, args: Record<string, unknown> = {}) => runNamed({ db: client, user, origin: 'https://portal.test' } as unknown as AgentCaller, named(name), args)

describe('payroll, for an account that reads it by department', () => {
  it('lists a batch by its departments, and does not find it by a name', async () => {
    expect(await ask(BY_DEPARTMENT, 'payments', { status: 'payroll' })).toMatchObject({ rows: [{ batch: 'Payroll disbursement Nov 2026', amount: 3000, parts: [{ department: 'Marketing', amount: 3000 }] }] })
    expect(await ask(BY_DEPARTMENT, 'payments', { status: 'payroll', search: 'aina' })).toMatchObject({ rows: [] })
    expect(JSON.stringify(await ask(BY_DEPARTMENT, 'payments'))).not.toContain(PERSON)
    // The same rows do name her to somebody who reads payroll by person.
    expect(await ask(BY_PERSON, 'payments', { status: 'payroll', search: 'aina' })).toMatchObject({ rows: [{ parts: [{ person: PERSON, amount: 3000 }] }] })
  })

  it('does not open a salary voucher by its number, nor the directors’ invoice pool at all', async () => {
    await expect(ask(BY_DEPARTMENT, 'payment_voucher', { number: '0900' })).rejects.toThrow('reads payroll by department only')
    expect([BY_DEPARTMENT, BY_PERSON].map(u => named('invoice_pool').may(u))).toEqual([false, true])
  })

  it.each(['daily_bank', 'general_ledger', 'department_pool'])('%s tells its page’s reader so', async name => {
    const args = name === 'department_pool' ? { department: 'HR' } : {}
    await ask(BY_DEPARTMENT, name, args)
    expect(told[name]).toBe(false)
    await ask(BY_PERSON, name, args)
    expect(told[name]).toBe(true)
  })

  it('gives the bank’s open lines without their words', async () => {
    const answer = await ask(BY_DEPARTMENT, 'bank_reconciliation', { month: '2026-11' })
    expect(answer).toMatchObject({ reports: [{ payments_not_yet_presented: [{ entry: 'JE-202611-0001', amount: 3000 }] }] })
    expect(JSON.stringify(answer)).not.toContain(PERSON)
    expect(JSON.stringify(await ask(BY_PERSON, 'bank_reconciliation', { month: '2026-11' }))).toContain(PERSON)
  })

  it('says what a department’s staff cost, and each person only to who may see salaries', async () => {
    const answer = await ask(BY_DEPARTMENT, 'opex', { month: '2026-11', department: 'Marketing' })
    expect(answer).toMatchObject({ opex: 2825, staff: 1 })
    expect(answer).not.toHaveProperty('people')
    expect(await ask(BY_PERSON, 'opex', { month: '2026-11', department: 'Marketing' })).toMatchObject({ people: [{ name: PERSON, total: 2825 }] })
  })
})

describe('what Finance is asked to pay', () => {
  it('says that a request was edited after it was sent, from what to what, and whose yes that undid', async () => {
    const answer = await ask(BY_DEPARTMENT, 'payment_requests')
    expect(answer).toMatchObject({ rows: [{ reference: 'PRQ-2612-0018', amount: 1525, approved_by: 'RACHEL', edited: ['24 Dec 2026, 11:00, AINA: amount RM 1,425.00 → RM 1,525.00 (RACHEL had approved it)'] }] })
    expect(JSON.stringify(answer)).not.toContain('8001')
  })
})

describe('a cash report', () => {
  it('is not given when its receipts and payments do not come to its net', () => {
    expect(() => addsUp([486_681.68, 573_537.2], [-131_408.22, -585_492.57], [355_273.46, -11_955.37])).not.toThrow()
    expect(() => addsUp([486_681.68, 573_537.2], [-131_408.22, -585_492.57], [-11_955.37, -11_955.37])).toThrow(/did not add up/)
  })
})
