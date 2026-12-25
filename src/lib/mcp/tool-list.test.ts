import { describe, expect, it } from 'vitest'
import type { Catalogue } from './catalogue'
import { tool, needText } from './tool'
import { briefOf, dataRows, toolRows, type LetIn, type Usage } from './tool-list'

const kit = [
  tool({ name: 'payroll_month', title: 'Payroll', area: 'HR', about: 'One month.', pages: ['/hr-costing'], input: { month: needText('YYYY-MM') }, run: async () => null }),
  tool({ name: 'pay_by_person', title: 'Pay', area: 'HR', about: 'By person.', pages: ['/hr-costing'], may: u => !!u.sensitive?.includes('salary'), run: async () => null }),
]
const general = [{ name: 'run_report', title: 'Run a report', description: 'A report.', inputSchema: { properties: { name: { description: 'Its name.' }, args: {} }, required: ['name'] } }]
const person = (id: string, over: object): LetIn => ({ id, kind: 'hr', permissions: ['hr_costing'], actions: { 'hr_costing.view': 'all' }, tabs: { ticks: ['hr.hr_costing.view'], boxes: [], cells: false }, sensitive: [], reach: {}, allowed: true, off: [], whole: [], ...over }) as LetIn
const people = [person('hana', { sensitive: ['salary'] }), person('harry', {}), person('without', { off: ['hr.hr_costing'] }), person('boss', { kind: 'principal', permissions: ['view_switch'], tabs: null, sensitive: ['salary'] })]
const usage: Usage[] = [
  { user_id: 'harry', tool: 'payroll_month', subject: null, asked: 3, last: '2026-12-25T01:00:00Z' },
  { user_id: 'hana', tool: 'payroll_month', subject: null, asked: 5, last: '2026-12-25T01:00:00Z' },
  { user_id: 'boss', tool: 'run_report', subject: 'mkt_board', asked: 2, last: '2026-12-25T01:00:00Z' },
  { user_id: 'boss', tool: 'run_report', subject: 'dashboard_summary', asked: 1, last: '2026-12-25T01:00:00Z' },
]

describe('the list of tools', () => {
  const rows = toolRows(kit, general, people, usage, ['pay_by_person', 'gone_since'])
  const row = (name: string) => rows.find(r => r.name === name)!

  it('says whose AI has each: by their page, less what was taken off, and by the page’s own gate', () => {
    expect(row('payroll_month').who).toEqual(['hana', 'harry', 'boss'])
    expect(row('pay_by_person').who).toEqual(['hana', 'boss'])
    expect(row('run_report').who).toEqual(['hana', 'harry', 'without', 'boss'])
  })

  it('says which are off for everybody, and whether the tables still hold what it reads', () => {
    expect(rows.map(r => [r.name, r.on, r.raw])).toEqual([['payroll_month', true, true], ['pay_by_person', false, true], ['run_report', true, false]])
  })

  it('says what it is asked with, its pages, and who asked it most', () => {
    expect(row('payroll_month')).toMatchObject({ area: 'HR', asks: [{ name: 'month', about: 'YYYY-MM', needed: true }], asked: [{ person: 'hana', times: 5 }, { person: 'harry', times: 3 }] })
    expect(row('payroll_month').pages).toEqual(['HR Costing'])
    // Its two reports, added up.
    expect(row('run_report')).toMatchObject({ area: 'General', asked: [{ person: 'boss', times: 3 }] })
  })
})

it('says in one line what it answers', () => {
  expect(briefOf('The Cash Flow of a month, direct method: money in, money out. By account.')).toBe('The Cash Flow of a month, direct method')
  expect(briefOf('The loans given — to whom, at what rate.')).toBe('The loans given')
  expect(briefOf('Payment vouchers (HV-PV-1.2), newest first.')).toBe('Payment vouchers (HV-PV-1.2), newest first')
})

it('lists the reports and tables beside the tools, once each, with the pages that read them', () => {
  const catalogue: Catalogue = {
    enums: {}, tables: [{ name: 'loans', about: null, columns: [{ name: 'id', type: 'uuid' }] }],
    functions: [{ name: 'mkt_board', about: 'The board.', returns_rows: false, args: [] }, { name: 'mkt_board', about: 'The board.', returns_rows: false, args: [{ name: 'p_id', type: 'uuid', required: true }] }],
  }
  const rows = dataRows(catalogue, usage)
  expect(rows.map(r => [r.kind, r.name, r.asked])).toEqual([['report', 'mkt_board', 2], ['table', 'loans', 0]])
  expect(rows[1].pages).toContain('Fund OUT')
})
