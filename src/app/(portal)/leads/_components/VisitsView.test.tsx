import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { LeadVisit } from '@/lib/leads/visits'

const calls = vi.hoisted(() => ({ saveVisit: vi.fn(), deleteVisit: vi.fn() }))
vi.mock('@/lib/leads/actions', () => calls)
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
import VisitsView from './VisitsView'

const visit: LeadVisit = {
  id: 'v1', outletId: 'pj', visitOn: '2026-12-20', name: 'Mdm Lee', phone: '0171234567', salesPerson: 'Ben', brand: '2990s', source: 'facebook', products: 'Bed', remarks: '', priceOffered: null, status: 'follow_up', purchaseOn: null, orderNo: '', items: '',
  sales: null, repeat: false, purchaseReason: '要问家人', purchaseRemarks: '', whys: [{ status: 'follow_up', picks: ['价钱'], said: '要问家人', voice: 18 }, { status: 'not_buying', on: '2026-12-12', picks: [], said: '只是看看' }], contactId: null, createdBy: '', updatedBy: '', updatedAt: '',
}
const draw = (visits = [visit], canEdit = true) => render(<VisitsView visits={visits} outlets={[{ id: 'pj', brandId: 'b', name: '2990s PJ' } as never]} brands={[{ id: 'b', name: '2990s' }]} month="2026-12" today="2026-12-30" canEdit={canEdit} />)
beforeEach(() => { vi.resetAllMocks(); calls.saveVisit.mockResolvedValue({ ok: true }) })

describe('Leads › Showroom visits', () => {
  it('says why on the list and in the window, and what was said before', () => {
    draw()
    const row = screen.getByText('Mdm Lee').closest('tr')!
    expect(within(row).getByText('价钱 · 要问家人')).toHaveAttribute('title', 'Follow up: 价钱 · 要问家人 · Recording 0:18\nNot buying: 只是看看')
    fireEvent.change(screen.getByLabelText('Search visits'), { target: { value: '家人' } })
    fireEvent.click(screen.getByText('Mdm Lee'))
    expect(screen.getByLabelText('Why not yet')).toHaveValue('要问家人')
    expect([screen.getByText('Picked: 价钱'), screen.getByText('Not buying · 12/12/2026: 只是看看')].every(x => x.tagName === 'P')).toBe(true)
  })
  // 2 Jan 2027, the owner: "why this show in showrrom link . it should just show together on here with one more collum".
  it('plays what was said aloud, where the visit is read, for somebody who may only look too', () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
    const aloud = (path: string, voice: number) => ({ picks: [], said: '', voice, path })
    draw([{ ...visit, status: 'close_sales', whys: [{ status: 'close_sales', ...aloud('b.m4a', 7) }, { status: 'follow_up', on: '2026-12-12', ...aloud('a.m4a', 18) }] }, { ...visit, id: 'v2', name: 'Mr Tan', whys: [] }], false)
    const row = screen.getByText('Mdm Lee').closest('tr')!
    const pills = within(row).getAllByRole('button', { name: /^Play the recording/ })
    expect(pills.map(x => [x.textContent, x.querySelector('audio')!.getAttribute('src')])).toEqual([['0:07', '/files/showroom-voice/b.m4a'], ['Follow up0:18', '/files/showroom-voice/a.m4a']])
    fireEvent.click(pills[1])
    expect(play).toHaveBeenCalledOnce()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(within(screen.getByText('Mr Tan').closest('tr')!).queryByRole('button')).toBeNull()
    fireEvent.click(screen.getByText('Mdm Lee'))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByLabelText('Why they bought')).toBeDisabled()
    for (const x of within(dialog).getAllByRole('button', { name: /^Play the recording/ })) expect(x).toBeEnabled()
    expect(within(dialog).getAllByRole('button', { name: /^Play the recording/ })).toHaveLength(2)
  })
  // 1 Jan 2027: "Purchase reason" was asked of a closed sale alone, and the reason somebody had not bought would have been saved as why they did.
  it('never takes why they had not bought for why they did', async () => {
    draw()
    fireEvent.click(screen.getByText('Mdm Lee'))
    const status = (v: string) => fireEvent.change(screen.getByLabelText('Status'), { target: { value: v } })
    fireEvent.change(screen.getByLabelText('Why not yet'), { target: { value: '要问太太' } })
    status('close_sales')
    expect(screen.getByLabelText('Why they bought')).toHaveValue('')
    status('not_buying')
    expect(screen.getByLabelText('Why they did not buy')).toHaveValue('只是看看')
    status('follow_up')
    expect(screen.getByLabelText('Why not yet')).toHaveValue('要问太太')
    status('close_sales')
    fireEvent.change(screen.getByLabelText('Why they bought'), { target: { value: '有优惠' } })
    fireEvent.change(screen.getByLabelText('Purchase date'), { target: { value: '2026-12-29' } })
    fireEvent.change(screen.getByLabelText('Sales (RM)'), { target: { value: '2990' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(calls.saveVisit).toHaveBeenCalledWith('v1', expect.objectContaining({ status: 'close_sales', purchaseReason: '有优惠' })))
  })
})
