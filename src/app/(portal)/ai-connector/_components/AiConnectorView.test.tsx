import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const m = vi.hoisted(() => ({ allowed: vi.fn(), load: vi.fn(), pages: vi.fn(), disconnect: vi.fn(), activity: vi.fn(), data: vi.fn() }))
vi.mock('../actions', () => ({
  setConnectorAllowed: m.allowed, loadConnectorPages: m.load, setConnectorPages: m.pages, disconnectConnector: m.disconnect,
  loadConnectorActivity: m.activity, loadConnectorData: m.data,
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
  id: 'a', name: 'Ann', email: 'a@x', title: null, department: null, allowed: false, decided: false, off: [], apps: [],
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
const tool = (over: Partial<ToolRow>): ToolRow => ({ name: 'whoami', title: 'Who is connected', area: 'Everyone', about: 'The account.', pages: [], asks: [], who: ['b'], asked: [], ...over })
const TOOLS = [
  tool({}),
  tool({ name: 'profit_and_loss', title: 'Profit & Loss', area: 'Finance', about: 'What was earned and spent in a month.', pages: ['Reports'], asks: [{ name: 'month', about: 'YYYY-MM.', needed: false }], asked: [{ person: 'b', times: 9 }] }),
  tool({ name: 'payroll_month', title: 'Payroll', area: 'HR', about: 'One month of payroll.', pages: ['HR Costing'], who: [] }),
]
const show = (canEdit = true) => render(
  <AiConnectorView
    people={PEOPLE} tools={TOOLS} without={[{ page: 'Dept Pool', where: '/dept-pool', why: 'Reads through the service role.' }]}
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
  m.activity.mockResolvedValue({ ok: true, more: false, lines: [line({ id: 'l3', what: 'Payroll' })] })
  m.data.mockResolvedValue({ ok: true, rows: [{ kind: 'report', name: 'mkt_board', about: null, pages: ['Projects'], asked: 3 }, { kind: 'table', name: 'loans', about: null, pages: ['Fund OUT'], asked: 0 }] })
  m.load.mockResolvedValue({ ok: true, off: ['hr.payroll'], pages: [{ id: 'hr.payroll', also: ['hr.payment'] }, { id: 'hr.payment', also: ['hr.payroll'] }, { id: 'hr.documentation', also: [] }] })
})

describe('who is connected', () => {
  it('lists who is linked first — the app, when it last asked on the office’s clock, how much, and their tools', () => {
    show()
    expect(screen.getByText('https://portal.test/api/mcp/v1')).toBeTruthy()
    expect(rows('People and their AI')).toEqual([
      expect.stringMatching(/Bob.*Connected.*Claudesince 20 Dec 2026.*25 Dec · 14:30604 today2 tools1 page off/), expect.stringMatching(/Cat.*Blocked/), expect.stringMatching(/Ann.*Not allowed/),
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

  it('sends only the pages that moved, and says where a page taken off is still partly read', async () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Pages · Bob' }))
    const payroll = await screen.findByRole('checkbox', { name: /^Payroll/ })
    expect(payroll).toHaveProperty('checked', false)
    expect(screen.getByText('Partly read on Payment')).toBeTruthy()
    fireEvent.click(payroll)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Documentation' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(m.pages).toHaveBeenCalledWith('b', ['hr.documentation'], ['hr.payroll']))
  })

  it('only shows to whoever may not change it', () => {
    show(false)
    expect(screen.queryByRole('button', { name: /^(Block|Allow) ·/ })).toBeNull()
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
  it('is listed by its view with whose AI has it, the pages with none and why', () => {
    show()
    tab(/^Tools/)
    expect(rows('Tools')).toEqual([expect.stringMatching(/Who is connected/), expect.stringMatching(/Profit & Loss.*profit_and_loss.*earned and spent.*Reports.*All 1.*9/), expect.stringMatching(/Payroll.*Nobody yet/)])
    expect(rows('Pages with no tool')).toEqual([expect.stringMatching(/Dept Pool.*Reads through the service role/)])
    fireEvent.click(screen.getByRole('button', { name: 'Finance 1' }))
    expect(rows('Tools')).toHaveLength(1)
    fireEvent.click(within(screen.getByRole('table', { name: 'Tools' })).getAllByRole('row')[1])
    expect(screen.getByRole('dialog').textContent).toMatch(/monthYYYY-MM\..*Bob9 in 30 days/)
  })

  it('narrows to one person’s from their row', () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: 'Tools · Bob' }))
    act(() => nav.heard.forEach(l => l()))
    expect(rows('Tools')).toHaveLength(2)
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
