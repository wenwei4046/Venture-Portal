import { beforeEach, describe, expect, it, vi } from 'vitest'

// A campaign's writes (Marketing View v2, 2026-12-27 — note 10): each behind its gate, only what a campaign has is sent, a
// refusal in words, a version somebody has moved on from answered with the campaign as it stands now.

const mocks = vi.hoisted(() => ({ on: vi.fn(), any: vi.fn(), rpc: vi.fn(), revalidate: vi.fn() }))
vi.mock('@/lib/auth', () => ({ requireActionOn: mocks.on, requireAnyActionOn: mocks.any }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: mocks.rpc }) }))
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidate }))

import { createMktCampaign, deleteMktCampaign, linkMktCampaign, restoreMktCampaign, saveMktCampaign } from './campaign-actions'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const ROW = { id: A, code: 'CMP-CAR-2612-001', name: 'CNY sofas', rev: 3, from: '2026-12-29', until: '2027-02-05' }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.rpc.mockResolvedValue({ data: ROW, error: null })
})

describe('made', () => {
  const NEW = { id: A, sub: B, name: 'CNY sofas', from: '2026-12-29', until: '2027-02-05' }
  it('asks Create; only what a campaign has goes along, and what it is made for', async () => {
    const r = await createMktCampaign({ ...NEW, theme: 'A new sofa', task: A, code: 'CMP-X', mine: true } as never)
    expect(r).toMatchObject({ ok: true, doc: { code: 'CMP-CAR-2612-001', rev: 3 } })
    // From My Space's right click too (2026-12-27).
    expect(mocks.on).toHaveBeenCalledExactlyOnceWith(['/marketing', '/marketing/campaigns/new'], 'marketing', 'create')
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('mkt_campaign_save', { p_id: null, p_rev: null, p_patch: { ...NEW, theme: 'A new sofa', task: A } })
    expect(mocks.revalidate).toHaveBeenCalledExactlyOnceWith('/marketing', 'layout')
  })
  it('refused in words, before the database for what it cannot read', async () => {
    expect(await createMktCampaign({ ...NEW, sub: 'CAR' })).toEqual({ ok: false, reason: 'Pick whose campaign it is.' })
    expect(await createMktCampaign({ ...NEW, minutes: 'x' })).toEqual({ ok: false, reason: 'Open it from the task again.' })
    expect(await createMktCampaign({ ...NEW, id: '' })).toEqual({ ok: false, reason: 'Open New Campaign again.' })
    expect(mocks.rpc).not.toHaveBeenCalled()
    mocks.rpc.mockResolvedValue({ data: null, error: { message: 'A campaign needs a name.' } })
    expect(await createMktCampaign(NEW)).toEqual({ ok: false, reason: 'A campaign needs a name.' })
    expect(mocks.revalidate).not.toHaveBeenCalled()
  })
})

describe('changed', () => {
  it('asks Edit, on the version it was read; while one types no other page is drawn again', async () => {
    expect((await saveMktCampaign(A, 2, { theme: 'x' }, true)).ok).toBe(true)
    expect(mocks.on).toHaveBeenCalledExactlyOnceWith('/marketing/campaigns/[id]', 'marketing', 'edit')
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('mkt_campaign_save', { p_id: A, p_rev: 2, p_patch: { theme: 'x' } })
    expect(mocks.revalidate).not.toHaveBeenCalled()
    await saveMktCampaign(A, 3, {})
    expect(mocks.revalidate).toHaveBeenCalledTimes(1)
  })
  it('somebody was faster: the campaign as it stands now comes along', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: 'PT409', message: 'Siti changed this campaign meanwhile.' } }).mockResolvedValueOnce({ data: { ...ROW, rev: 7 }, error: null })
    expect(await saveMktCampaign(A, 2, { theme: 'x' })).toMatchObject({ ok: false, reason: 'Siti changed this campaign meanwhile.', fresh: { rev: 7 } })
    expect(mocks.rpc).toHaveBeenLastCalledWith('mkt_campaign', { p_key: A })
    // Any other refusal brings nothing; a value that is not taken is told from one that may be sent again.
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: '22023', message: 'At most 30 offers.' } })
    expect(await saveMktCampaign(A, 2, { offers: [] })).toEqual({ ok: false, reason: 'At most 30 offers.', bad: true })
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: '42501', message: 'Changing a campaign is not open to your account.' } })
    expect(await saveMktCampaign(A, 2, { theme: 'x' })).toEqual({ ok: false, reason: 'Changing a campaign is not open to your account.' })
    expect((await saveMktCampaign('x', 2, {})).ok).toBe(false)
  })
})

describe('linked, deleted, given back', () => {
  it('linked by whoever creates or edits, to a task or to minutes', async () => {
    expect(await linkMktCampaign(A, 'minutes', B, true)).toEqual({ ok: true })
    expect(mocks.any).toHaveBeenCalledExactlyOnceWith(['/marketing', '/marketing/campaigns/[id]', '/marketing/projects', '/marketing/projects/[id]', '/marketing/calendar'], ['marketing', 'create'], ['marketing', 'edit'])
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('mkt_campaign_link', { p_campaign: A, p_kind: 'minutes', p_id: B, p_on: true })
    expect((await linkMktCampaign(A, 'day' as never, B, true)).ok).toBe(false)
  })
  it('deleted: its own page is not drawn again, every other place is; put back', async () => {
    expect(await deleteMktCampaign(A, true)).toEqual({ ok: true })
    expect(mocks.revalidate).not.toHaveBeenCalled()
    expect(await deleteMktCampaign(A)).toEqual({ ok: true })
    expect(await restoreMktCampaign(A)).toEqual({ ok: true })
    expect([mocks.revalidate.mock.calls.length, mocks.rpc.mock.calls.map(c => c[0])]).toEqual([2, ['mkt_campaign_delete', 'mkt_campaign_delete', 'mkt_campaign_restore']])
    mocks.rpc.mockResolvedValue({ data: null, error: { message: 'It can no longer be put back.' } })
    expect(await restoreMktCampaign(A)).toEqual({ ok: false, reason: 'It can no longer be put back.' })
  })
})
