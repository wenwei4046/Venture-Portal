import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const m = vi.hoisted(() => ({ allowed: vi.fn(), load: vi.fn(), pages: vi.fn(), disconnect: vi.fn() }))
vi.mock('../actions', () => ({ setConnectorAllowed: m.allowed, loadConnectorPages: m.load, setConnectorPages: m.pages, disconnectConnector: m.disconnect }))

import type { ConnectorPerson } from '@/lib/mcp/people'
import AiConnectorView from './AiConnectorView'

const person = (over: Partial<ConnectorPerson>): ConnectorPerson => ({
  id: 'a', name: 'Ann', email: 'a@x', title: null, department: null, allowed: false, decided: false, off: [], apps: [], last_asked: null, asked_week: 0, ...over,
})
const PEOPLE = [
  person({ id: 'a', name: 'Ann' }),
  person({ id: 'b', name: 'Bob', allowed: true, decided: true, off: ['hr.payroll'], apps: [{ name: 'Claude', since: '2026-12-20T01:00:00Z' }] }),
  person({ id: 'c', name: 'Cat', decided: true }),
]
const show = (canEdit = true) => render(<AiConnectorView people={PEOPLE} address="https://portal.test/api/mcp/v1" canEdit={canEdit} />)

beforeEach(() => {
  vi.clearAllMocks()
  m.allowed.mockResolvedValue({ ok: true })
  m.pages.mockResolvedValue({ ok: true })
  m.load.mockResolvedValue({ ok: true, off: ['hr.payroll'], pages: [{ id: 'hr.payroll', also: ['hr.payment'] }, { id: 'hr.payment', also: ['hr.payroll'] }, { id: 'hr.documentation', also: [] }] })
})

describe('AI Connector', () => {
  it('lists who is linked first, with the link to connect by', () => {
    show()
    expect(screen.getByText('https://portal.test/api/mcp/v1')).toBeTruthy()
    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1)
    expect(rows.map(r => r.textContent)).toEqual([expect.stringMatching(/Bob.*Connected.*Claude/), expect.stringMatching(/Cat.*Blocked/), expect.stringMatching(/Ann.*Not allowed/)])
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
