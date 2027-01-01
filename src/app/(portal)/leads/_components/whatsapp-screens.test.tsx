import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { LeadBrand } from '@/lib/leads/types'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
const act = vi.hoisted(() => ({
  listManagedPages: vi.fn(async () => ({ ok: true, data: [] })),
  listWhatsAppNumbers: vi.fn(async () => ({ ok: true, data: [{ id: '7001', phone: '+60 11-1234 5678', name: '2990s', nameStatus: 'APPROVED', registered: true }] })),
  connectWhatsApp: vi.fn(async () => ({ ok: true, data: 'p9' })),
  connectPage: vi.fn(),
  leadTemplates: vi.fn(async () => ({ ok: true, data: [{ name: 'follow_up', language: 'en', text: 'Hi {{1}}, the {{2}} is on.', params: 2, header: '', footer: '2990s', buttons: [] }] })),
  sendLeadTemplate: vi.fn(async () => ({ ok: true, data: { id: 1, notSent: null } })),
}))
vi.mock('@/lib/leads/actions', () => ({ ...act, disconnectPage: vi.fn(), fetchAdNames: vi.fn(), nameAd: vi.fn(), saveLeadBrand: vi.fn(), saveOutlets: vi.fn(), sendTestEnquiry: vi.fn(), setAdOutlet: vi.fn(), setPage: vi.fn(), saveTeamMember: vi.fn(), removeTeamMember: vi.fn(), setAdAccountOutlet: vi.fn() }))
vi.mock('@/lib/leads/ad-actions', () => ({ adProducts: vi.fn(), setAdProducts: vi.fn() }))

import SettingsView from './SettingsView'
import WhatsAppTemplates from './WhatsAppTemplates'

afterEach(() => { cleanup(); vi.clearAllMocks() })
const brand = { id: 'b1', name: '2990s', tone: 'ink' } as unknown as LeadBrand

describe('Settings › Connect page › WhatsApp', () => {
  it('finds the account’s numbers and connects the picked one', async () => {
    render(<SettingsView brands={[brand]} pages={[]} ready managed={[]} rules={null} templates={[]} ads={null} canManage canTest={false} team={null} />)
    fireEvent.click(screen.getAllByRole('button', { name: /Connect page/ })[0])
    fireEvent.click(await screen.findByRole('button', { name: 'WhatsApp' }))
    fireEvent.change(screen.getByLabelText('WhatsApp Business Account ID'), { target: { value: '8001' } })
    fireEvent.click(screen.getByRole('button', { name: 'Find numbers' }))
    fireEvent.click(await screen.findByRole('radio', { name: /\+60 11-1234 5678/ }))
    const brands = screen.getAllByRole('button', { name: '2990s' })
    fireEvent.click(brands[brands.length - 1])
    const go = screen.getByRole('button', { name: 'Connect' })
    await waitFor(() => expect(go.hasAttribute('disabled')).toBe(false))
    fireEvent.click(go)
    await waitFor(() => expect(act.connectWhatsApp).toHaveBeenCalledWith({ account: '8001', numberId: '7001', brandId: 'b1' }))
    expect(act.connectPage).not.toHaveBeenCalled()
    expect(screen.queryByText('FIRST REPLY')).toBeNull()
  })
})

describe('Send a template', () => {
  it('sends only once every blank is filled', async () => {
    const onSent = vi.fn()
    render(<WhatsAppTemplates contactId="c1" firstName="Wei" onClose={() => undefined} onSent={onSent} />)
    fireEvent.click(await screen.findByRole('radio', { name: /follow up/ }))
    expect(screen.getByText('Hi Wei, the {{2}} is on.')).toBeTruthy()
    const send = screen.getByRole('button', { name: 'Send' })
    expect(send.hasAttribute('disabled')).toBe(true)
    fireEvent.change(screen.getByLabelText('Blank 2'), { target: { value: 'sofa week' } })
    fireEvent.click(send)
    await waitFor(() => expect(onSent).toHaveBeenCalledWith(null))
    expect(act.sendLeadTemplate).toHaveBeenCalledWith('c1', 'follow_up', 'en', ['Wei', 'sofa week'])
  })
})
