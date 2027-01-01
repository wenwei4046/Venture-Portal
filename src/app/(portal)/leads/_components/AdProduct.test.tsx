import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { LeadAd } from '@/lib/leads/ads'
import type { LeadBrand } from '@/lib/leads/types'

const router = vi.hoisted(() => ({ refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
vi.mock('@/lib/leads/actions', () => Object.fromEntries(['connectPage', 'connectWhatsApp', 'listWhatsAppNumbers', 'disconnectPage', 'fetchAdNames', 'listManagedPages', 'nameAd', 'saveLeadBrand', 'saveOutlets', 'sendTestEnquiry', 'setAdOutlet', 'setPage', 'saveTeamMember', 'removeTeamMember'].map(n => [n, vi.fn()])))
const act = vi.hoisted(() => ({ adProducts: vi.fn(), setAdProducts: vi.fn() }))
vi.mock('@/lib/leads/ad-actions', () => act)

import SettingsView from './SettingsView'

// 2027-01-02 — Settings › Ads: what an ad sells, said by somebody and never guessed.

afterEach(() => { cleanup(); vi.clearAllMocks() })
const brand = { id: 'b1', name: '2990s', tone: 'ink' } as unknown as LeadBrand
const ad = (more: Partial<LeadAd> = {}) => ({ adId: '77', name: 'Sofa reel', headline: 'Chat with us', campaign: '', adset: '', account: '', status: '', link: '', source: 'meta', brandIds: ['b1'], channels: ['messenger'], chats: 3, phones: 1, firstAt: '', lastAt: '', outletId: 'o1', ...more }) as unknown as LeadAd
const SOLD = [{ key: 'm1', name: 'MERANTI', code: '7101', kind: 'sofa', on: true }, { key: 'm2', name: 'MERBAU', code: null, kind: 'sofa', on: false }, { key: 'm3', name: 'TENUN', code: null, kind: 'mattress', on: true }]
const draw = (ads: LeadAd[], canManage = true) => {
  render(<SettingsView brands={[brand]} pages={[]} ready managed={[]} rules={null} templates={[]} ads={ads} canManage={canManage} canTest={false} team={null} />)
  fireEvent.click(screen.getByRole('button', { name: /^Ads/ }))
}
const kinds = () => screen.getByRole('group', { name: 'What it sells' })

describe('what an ad sells', () => {
  it('is a kind and, if one wants, the products, kept on Confirm', async () => {
    act.adProducts.mockResolvedValue({ ok: true, data: SOLD })
    act.setAdProducts.mockResolvedValue({ ok: true, data: null })
    draw([ad()])
    expect(screen.queryByRole('button', { name: 'Confirm' })).toBeNull()
    fireEvent.click(within(kinds()).getByRole('button', { name: 'Sofa' }))
    fireEvent.focus(screen.getByLabelText('Which product'))
    await waitFor(() => expect(act.adProducts).toHaveBeenCalledWith('b1'))
    fireEvent.change(screen.getByLabelText('Which product'), { target: { value: 'mer' } })
    // A mattress is not offered for a sofa ad; one no longer sold says so.
    await waitFor(() => expect(screen.getAllByRole('option', { name: /MER/ }).map(o => o.textContent)).toEqual(['MERANTI7101', 'MERBAUNo longer sold']))
    fireEvent.click(screen.getByRole('option', { name: /MERANTI/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() => expect(act.setAdProducts).toHaveBeenCalledWith('77', 'b1', { kind: 'sofa', products: [{ key: 'm1', name: 'MERANTI' }], name: 'Sofa reel' }))
    await waitFor(() => expect(router.refresh).toHaveBeenCalled())
  })
  it('once said, says who and when, and may be taken off; another kind lets the products go', async () => {
    act.setAdProducts.mockResolvedValue({ ok: true, data: null })
    draw([ad({ about: { kind: 'sofa', products: [{ key: 'm1', name: 'MERANTI' }], by: 'Siti', at: '2027-01-02T03:00:00Z' } })])
    expect([screen.getByText(/Confirmed by Siti/).textContent, screen.queryByRole('button', { name: 'Confirm' })]).toEqual([expect.stringContaining('2 Jan'), null])
    fireEvent.click(within(kinds()).getByRole('button', { name: 'Mattress' }))
    expect([screen.queryByText('MERANTI'), !!screen.getByRole('button', { name: 'Confirm' })]).toEqual([null, true])
    fireEvent.click(within(kinds()).getByRole('button', { name: 'Sofa' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() => expect(act.setAdProducts).toHaveBeenCalledWith('77', 'b1', { kind: 'sofa', products: [], name: 'Sofa reel' }))
  })
  it('a refusal is said, and what was picked stays', async () => {
    act.setAdProducts.mockResolvedValue({ ok: false, reason: 'Lead View needs the right permission for that.' })
    draw([ad()])
    fireEvent.click(within(kinds()).getByRole('button', { name: 'Dining' }))
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    await screen.findByText('Lead View needs the right permission for that.')
    expect(within(kinds()).getByRole('button', { name: 'Dining' }).getAttribute('aria-pressed')).toBe('true')
  })
  it('No product lists those nobody said anything of; without Manage nothing can be pressed', () => {
    draw([ad(), ad({ adId: '78', name: 'Mattress reel', about: { kind: 'mattress', products: [], by: 'Siti', at: '2027-01-02T03:00:00Z' } })], false)
    expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual([expect.stringMatching(/Sofa reelMessenger(?! ·)/), expect.stringContaining('Mattress reelMessenger · Mattress')])
    const only = screen.getByRole('button', { name: /No product/ })
    expect(only.textContent).toBe('No product1')
    fireEvent.click(only)
    expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual([expect.stringContaining('Sofa reel')])
    expect(within(kinds()).getAllByRole('button').every(b => (b as HTMLButtonElement).disabled)).toBe(true)
  })
})
