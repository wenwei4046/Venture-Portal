import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const m = vi.hoisted(() => ({ allowed: vi.fn(), load: vi.fn(), pages: vi.fn(), disconnect: vi.fn(), activity: vi.fn(), data: vi.fn(), tools: vi.fn(), main: vi.fn(), switches: vi.fn() }))
vi.mock('../actions', () => ({
  setConnectorAllowed: m.allowed, loadConnectorPages: m.load, setConnectorLevels: m.pages, setConnectorMain: m.main, disconnectConnector: m.disconnect,
  loadConnectorActivity: m.activity, loadConnectorData: m.data, setConnectorTools: m.tools, loadConnectorSwitches: m.switches,
}))
// Next syncs useSearchParams with the browser's own history; here the test does.
const nav = vi.hoisted(() => ({ heard: new Set<() => void>() }))
vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await import('react')
  return { useSearchParams: () => new URLSearchParams(useSyncExternalStore(l => { nav.heard.add(l); return () => nav.heard.delete(l) }, () => window.location.search)) }
})

import type { AskedLine } from '@/lib/mcp/activity'
import type { ConnectorPerson } from '@/lib/mcp/people'
import type { ToolRow } from '@/lib/mcp/tool-list'
import AiConnectorView from './AiConnectorView'

const person = (over: Partial<ConnectorPerson>): ConnectorPerson => ({
  id: 'a', name: 'Ann', email: 'a@x', title: null, department: null, allowed: false, decided: false, off: [], changes: {}, apps: [],
  first_asked: null, last_asked: null, asked_today: 0, asked_week: 0, asked_total: 0, unanswered_week: 0, ...over,
})
const PEOPLE = [
  person({ id: 'a', name: 'Ann' }),
  person({
    id: 'b', name: 'Bob', allowed: true, decided: true, off: ['hr.payroll'], apps: [{ name: 'Claude', since: '2026-12-20T01:00:00Z', last_asked: '2026-12-25T06:30:00Z' }],
    last_asked: '2026-12-25T06:30:00Z', asked_today: 4, asked_week: 60, asked_total: 60, unanswered_week: 7,
  }),
  person({ id: 'c', name: 'Cat', decided: true }),
]
const line = (over: Partial<AskedLine>): AskedLine => ({ id: 'l1', at: '2026-12-25T06:30:00Z', person: 'Bob', what: 'Profit & Loss', detail: 'month 2026-11', outcome: 'ok', rows: null, note: null, ...over })
const tool = (over: Partial<ToolRow>): ToolRow => ({ name: 'whoami', title: 'Who is connected', area: 'Everyone', about: 'The account.', brief: 'The account', on: true, raw: false, risk: null, can: [], pages: [], tabs: [], asks: [], who: ['b'], asked: [], ...over })
const TOOLS = [
  tool({}),
  tool({ name: 'profit_and_loss', title: 'Profit & Loss', area: 'Finance', about: 'What was earned and spent in a month.', brief: 'What was earned and spent in a month', raw: true, pages: ['Reports'], tabs: ['fin.reports'], asks: [{ name: 'month', about: 'YYYY-MM.', needed: false }], asked: [{ person: 'b', times: 9 }] }),
  tool({ name: 'payroll_month', title: 'Payroll', area: 'HR', about: 'One month of payroll.', brief: 'One month of payroll', on: false, raw: true, pages: ['HR Costing'], tabs: ['hr.payroll', 'hr.payment'], who: [] }),
  tool({ name: 'read_table', title: 'Read a table', area: 'General', brief: 'Rows of one table' }),
  tool({ name: 'pay_salaries', title: 'Pay salaries', area: 'HR', brief: 'Pays a month', risk: 'high', pages: ['Payment'], tabs: ['hr.payment'], can: ['b'], who: [] }),
  tool({ name: 'send_letter', title: 'File a letter', area: 'HR', brief: 'Files a letter', risk: 'normal', pages: ['Documentation'], tabs: ['hr.documentation', 'hr.payment'], can: ['b'], who: [] }),
]
const show = (canEdit = true, main = true, tools = TOOLS) => render(
  <AiConnectorView
    people={PEOPLE} tools={tools} main={main} without={[{ page: 'Dept Pool', where: '/dept-pool', why: 'Reads through the service role.' }]}
    activity={{ more: true, lines: [line({}), line({ id: 'l2', what: 'Table loans', detail: null, outcome: 'refused', note: 'There is no table loans.' })] }}
    address="https://portal.test/api/mcp/v1" canEdit={canEdit}
  />,
)
const tab = (name: RegExp) => { fireEvent.click(screen.getByRole('tab', { name })); act(() => nav.heard.forEach(l => l())) }
const rows = (label: string) => within(screen.getByRole('table', { name: label })).getAllByRole('row').slice(1).map(r => r.textContent)

beforeEach(() => {
  vi.clearAllMocks()
  window.history.replaceState(null, '', '/ai-connector')
  m.allowed.mockResolvedValue({ ok: true })
  m.pages.mockResolvedValue({ ok: true })
  m.tools.mockResolvedValue({ ok: true })
  m.main.mockResolvedValue({ ok: true })
  m.activity.mockResolvedValue({ ok: true, more: false, lines: [line({ id: 'l3', what: 'Payroll' })] })
  m.data.mockResolvedValue({ ok: true, rows: [{ kind: 'report', name: 'mkt_board', about: null, pages: ['Projects'], asked: 3 }, { kind: 'table', name: 'loans', about: null, pages: ['Fund OUT'], asked: 0 }] })
  m.load.mockResolvedValue({ ok: true, off: ['hr.payroll'], changes: { 'hr.payment': 'normal' }, pages: [{ id: 'hr.payroll', also: ['hr.payment'] }, { id: 'hr.payment', also: ['hr.payroll'] }, { id: 'hr.documentation', also: [] }] })
})

describe('who is connected', () => {
  it('lists who is linked first — the app, when it last asked on the office’s clock, how much, and their tools', () => {
    show()
    expect(screen.getByText('https://portal.test/api/mcp/v1')).toBeTruthy()
    expect(rows('People and their AI')).toEqual([
      expect.stringMatching(/Bob.*Connected.*Claudesince 20 Dec 2026.*25 Dec · 14:30604 today3 tools1 page off/), expect.stringMatching(/Cat.*Blocked/), expect.stringMatching(/Ann.*Not allowed/),
    ])
    expect(screen.getByRole('group', { name: 'No answer, 7 days' }).textContent).toContain('7')
  })

  it('blocks and allows', async () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Block · Bob' }))
    await waitFor(() => expect(m.allowed).toHaveBeenCalledWith('b', false))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Allow · Ann' })).toHaveProperty('disabled', false))
    fireEvent.click(screen.getByRole('button', { name: 'Allow · Ann' }))
    await waitFor(() => expect(m.allowed).toHaveBeenLastCalledWith('a', true))
  })

  it('only shows to whoever may not change it', () => {
    show(false)
    expect(screen.queryByRole('button', { name: /^(Block|Allow) ·/ })).toBeNull()
  })
})

describe('what each may do', () => {
  const pages = () => screen.getAllByRole('radiogroup').map(g => `${g.getAttribute('aria-label')}: ${within(g).getByRole('radio', { checked: true }).textContent}`)
  const press = (page: string, level: string) => fireEvent.click(within(screen.getByRole('radiogroup', { name: page })).getByRole('radio', { name: level }))
  const open = async (canEdit = true, main = true, tools = TOOLS) => {
    show(canEdit, main, tools)
    fireEvent.click(screen.getByRole('button', { name: 'Permission · Bob' }))
    act(() => nav.heard.forEach(l => l()))
    await screen.findByText(/^2 of \d pages on/)
  }

  it('opens on the person whose row was pressed: every page of theirs with its level, and where one off is still read', async () => {
    await open()
    expect(m.load).toHaveBeenCalledWith('b')
    expect(pages()).toEqual(['Payroll: Off', 'Payment: Normal', 'Documentation: Read'])
    expect(screen.getByText('2 of 3 pages on · 1 may change')).toBeTruthy()
    // Only what the page has: nothing changes on Payroll, nothing high-risk on Documentation.
    expect(screen.getAllByRole('radiogroup').map(g => g.textContent)).toEqual(['OffRead', 'OffReadNormal+ High-risk', 'OffReadNormal'])
    expect(screen.getByRole('region', { name: 'HR view' }).textContent).toMatch(/PayrollData only · still on Payment.*Payment1 change · 1 high-risk.*Documentation1 change/)
    // Only whoever is let in has anything to set.
    expect(within(screen.getByRole('combobox', { name: 'Whose AI' })).getAllByRole('option').map(o => o.textContent)).toEqual(['Bob'])
  })

  it('saves at the press, only what moved — and what is pressed meanwhile goes together after it', async () => {
    let answer: (r: { ok: true }) => void = () => {}
    m.pages.mockReturnValueOnce(new Promise(r => { answer = r }))
    await open()
    press('Payroll', 'Read')
    press('Payment', 'Off')
    press('Documentation', 'Off')
    press('Documentation', 'Read')
    expect(m.pages.mock.calls).toEqual([['b', { 'hr.payroll': 'read' }]])
    await act(async () => answer({ ok: true }))
    await waitFor(() => expect(m.pages.mock.calls.at(-1)).toEqual(['b', { 'hr.payment': 'off' }]))
    expect(m.pages).toHaveBeenCalledTimes(2)
    expect(pages()).toEqual(['Payroll: Read', 'Payment: Off', 'Documentation: Read'])
  })

  it('turns a whole view, and goes back to what is saved when it is refused', async () => {
    m.pages.mockResolvedValue({ ok: false, reason: 'Not open to your account' })
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'All off' }))
    expect(pages()).toEqual(['Payroll: Off', 'Payment: Off', 'Documentation: Off'])
    await waitFor(() => expect(pages()).toEqual(['Payroll: Off', 'Payment: Normal', 'Documentation: Read']))
    expect(m.pages).toHaveBeenCalledWith('b', { 'hr.payment': 'off', 'hr.documentation': 'off' })
  })

  it('gives a whole view as much as each page has', async () => {
    await open()
    fireEvent.click(screen.getByRole('button', { name: 'All + High-risk' }))
    expect(pages()).toEqual(['Payroll: Read', 'Payment: + High-risk', 'Documentation: Normal'])
    await waitFor(() => expect(m.pages).toHaveBeenCalledWith('b', { 'hr.payroll': 'read', 'hr.payment': 'high', 'hr.documentation': 'normal' }))
  })

  it('has one switch over everybody’s: off, the levels stay and say they do nothing', async () => {
    await open()
    fireEvent.click(screen.getByRole('switch', { name: 'AI may change data' }))
    await waitFor(() => expect(m.main).toHaveBeenCalledWith(false))
    expect(screen.getByText('2 of 3 pages on')).toBeTruthy()
    expect(pages()).toContain('Payment: Normal')
    expect(screen.getAllByRole('radio').filter(r => r.dataset.idle).map(r => r.textContent)).toEqual(['Normal', '+ High-risk', 'Normal'])
  })

  it('never says less than an AI was given: with no answer, what is saved is read again', async () => {
    await open()
    m.pages.mockRejectedValueOnce(new Error('offline'))
    m.load.mockResolvedValueOnce({ ok: true, off: [], changes: { 'hr.payment': 'high' }, pages: [{ id: 'hr.payroll', also: [] }, { id: 'hr.payment', also: [] }, { id: 'hr.documentation', also: [] }] })
    fireEvent.click(within(screen.getByRole('radiogroup', { name: 'Payment' })).getByRole('radio', { name: '+ High-risk' }))
    await waitFor(() => expect(m.load).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(pages()).toEqual(['Payroll: Read', 'Payment: + High-risk', 'Documentation: Read']))
    // The same of the main switch.
    m.main.mockRejectedValueOnce(new Error('offline'))
    m.switches.mockResolvedValueOnce({ ok: true, main: false, off: [] })
    fireEvent.click(screen.getByRole('switch', { name: 'AI may change data' }))
    await waitFor(() => expect(m.switches).toHaveBeenCalled())
    await waitFor(() => expect(screen.getByRole('switch', { name: 'AI may change data' }).getAttribute('aria-checked')).toBe('false'))
  })

  it('keeps a switch pressed while its tab is left, before the answer is back', async () => {
    await open(true, false)
    let answer = (_: { ok: true }) => {}
    m.main.mockReturnValueOnce(new Promise(done => { answer = done }))
    fireEvent.click(screen.getByRole('switch', { name: 'AI may change data' }))
    tab(/^People/)
    tab(/^Permission/)
    expect(screen.getByRole('switch', { name: 'AI may change data' }).getAttribute('aria-checked')).toBe('true')
    await act(async () => answer({ ok: true }))
    expect(screen.getByRole('switch', { name: 'AI may change data' }).getAttribute('aria-checked')).toBe('true')
  })

  it('shows a level that was given while its changes are off on Tools: they come back with it', async () => {
    m.load.mockResolvedValue({ ok: true, off: [], changes: { 'hr.payment': 'high' }, pages: [{ id: 'hr.payment', also: [] }, { id: 'hr.documentation', also: [] }] })
    await open(true, true, TOOLS.map(t => (t.risk ? { ...t, on: false } : t)))
    expect(pages()).toEqual(['Payment: + High-risk', 'Documentation: Read'])
    expect(screen.getAllByRole('radio').map(r => r.textContent)).toEqual(['Off', 'Read', '+ High-risk', 'Off', 'Read'])
    expect(screen.getByText('2 of 2 pages on')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'All + High-risk' })).toBeNull()
  })

  it('finds a page, and shows only what is on', async () => {
    await open()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Only what is on' }))
    expect(pages()).toEqual(['Payment: Normal', 'Documentation: Read'])
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a page' }), { target: { value: 'pay' } })
    expect(pages()).toEqual(['Payment: Normal'])
  })

  it('only shows to whoever may not change it', async () => {
    await open(false)
    expect(screen.queryByRole('button', { name: /^(All |Disconnect)/ })).toBeNull()
    expect([...screen.getAllByRole('radio'), screen.getByRole('switch')].every(r => (r as HTMLButtonElement).disabled)).toBe(true)
  })
})

describe('what they asked', () => {
  it('opens on one person’s from their row, and says why a question got no answer', async () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Activity · Bob' }))
    act(() => nav.heard.forEach(l => l()))
    expect(m.activity).toHaveBeenCalledWith({ person: 'b', result: 'all', period: 'all', search: '' }, null)
    await waitFor(() => expect(rows('What people’s AIs asked')).toEqual([expect.stringMatching(/25 Dec · 14:30Bob.*Payroll/)]))
    expect(screen.getByRole('link', { name: 'Excel' }).getAttribute('href')).toBe('/ai-connector/export?list=activity&result=all&period=all&person=b')
  })

  it('turns to the tab at the press, while its questions are still on their way — and back by the browser', async () => {
    m.activity.mockReturnValue(new Promise(() => {}))
    show()
    // Next has not moved the address yet: nothing is told to the readers of it.
    fireEvent.click(screen.getByRole('tab', { name: 'Activity' }))
    expect(rows('What people’s AIs asked')).toHaveLength(2)
    act(() => nav.heard.forEach(l => l()))
    expect(rows('What people’s AIs asked')).toHaveLength(2)
    window.history.replaceState(null, '', '/ai-connector')
    act(() => nav.heard.forEach(l => l()))
    expect(rows('People and their AI')).toHaveLength(3)
  })

  it('adds the older ones under the last line, and asks nothing by itself when the page opens on it', async () => {
    window.history.replaceState(null, '', '/ai-connector?tab=activity')
    show()
    expect(m.activity).not.toHaveBeenCalled()
    expect(rows('What people’s AIs asked')[1]).toMatch(/Table loans.*Not answered.*There is no table loans\./)
    fireEvent.click(screen.getByRole('button', { name: 'Older' }))
    await waitFor(() => expect(rows('What people’s AIs asked')).toHaveLength(3))
    expect(m.activity).toHaveBeenCalledWith(expect.objectContaining({ person: null }), { at: '2026-12-25T06:30:00Z', id: 'l2' })
    expect(screen.queryByRole('button', { name: 'Older' })).toBeNull()
  })
})

describe('every tool', () => {
  const area = (name: string) => screen.getByRole('region', { name })
  const switches = () => screen.queryAllByRole('switch').map(x => `${x.getAttribute('aria-label')}: ${x.getAttribute('aria-checked') === 'true' ? 'On' : 'Off'}`)

  it('is a line under its view: what it gives, its page, whose AI has it and how often — the rest in its drawer', () => {
    show()
    tab(/^Tools/)
    expect(area('Finance').textContent).toBe('Finance1 toolProfit & LossWhat was earned and spent in a monthReports · Everyone allowed · 9 in 30 daysOn')
    expect(area('HR').textContent).toMatch(/PayrollOne month of payrollHR Costing · Nobody yet · data still in Read a tableOffPay salaries High-riskPays a month.*File a letter Changes/)
    expect(screen.getByRole('tab', { name: /^Tools/ }).textContent).toMatch(/5$/)
    fireEvent.click(screen.getByRole('button', { name: 'Changes 2' }))
    expect(switches()).toEqual(['Pay salaries: On', 'File a letter: On'])
    fireEvent.click(screen.getByRole('button', { name: 'Finance 1' }))
    expect(screen.queryByRole('region', { name: 'HR' })).toBeNull()
    fireEvent.click(within(area('Finance')).getByRole('button'))
    expect(screen.getByRole('dialog').textContent).toMatch(/What was earned and spent.*monthYYYY-MM\..*Bob9 in 30 days/)
  })

  it('goes off for everybody at a press, and back on; with raw reading off too, off is off', async () => {
    show()
    tab(/^Tools/)
    fireEvent.click(screen.getByRole('switch', { name: 'Read a table' }))
    await waitFor(() => expect(m.tools).toHaveBeenCalledWith(['read_table'], []))
    expect(area('HR').textContent).not.toContain('still in')
    fireEvent.click(screen.getByRole('switch', { name: 'Payroll' }))
    await waitFor(() => expect(m.tools).toHaveBeenLastCalledWith([], ['payroll_month']))
    expect(switches()).toEqual(['Who is connected: On', 'Profit & Loss: On', 'Payroll: On', 'Pay salaries: On', 'File a letter: On', 'Read a table: Off'])
  })

  it('goes back when it is refused, and is only shown to whoever may not change it', async () => {
    m.tools.mockResolvedValue({ ok: false, reason: 'Not open to your account' })
    const { unmount } = show()
    tab(/^Tools/)
    fireEvent.click(screen.getByRole('switch', { name: 'Profit & Loss' }))
    expect(switches()).toContain('Profit & Loss: Off')
    await waitFor(() => expect(switches()).toContain('Profit & Loss: On'))
    unmount()
    show(false)
    expect(screen.getAllByRole('switch').every(x => (x as HTMLButtonElement).disabled)).toBe(true)
  })

  it('narrows to one person’s from their row: what their AI has, with nothing to press — a press is for everybody', () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Tools · Bob' }))
    act(() => nav.heard.forEach(l => l()))
    expect(screen.queryByRole('region', { name: 'HR' })).toBeNull()
    expect(area('Finance').textContent).toContain('Profit & Loss')
    expect(switches()).toEqual([])
  })

  it('lists the pages with none, and why', () => {
    show()
    tab(/^Tools/)
    expect(screen.queryByRole('table', { name: 'Pages with no tool' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Pages with no tool · 1' }))
    expect(rows('Pages with no tool')).toEqual([expect.stringMatching(/Dept Pool.*Reads through the service role/)])
  })

  it('reads the reports and tables only once they are asked for', async () => {
    show()
    tab(/^Tools/)
    expect(m.data).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Reports' }))
    await waitFor(() => expect(rows('Reports')).toEqual([expect.stringMatching(/mkt_board.*Projects.*3/)]))
    fireEvent.click(screen.getByRole('button', { name: 'Tables' }))
    expect(rows('Tables')).toEqual([expect.stringMatching(/loans.*Fund OUT/)])
    expect(m.data).toHaveBeenCalledTimes(1)
  })
})
