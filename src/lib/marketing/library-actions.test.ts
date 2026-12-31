import { beforeEach, describe, expect, it, vi } from 'vitest'

// The Library's writes (Marketing View v2, note 14): each behind its gate, only what they know is sent, a refusal in words —
// and the page read again where somebody else was faster, so that what is there now can be looked at and written over.

const mocks = vi.hoisted(() => ({ on: vi.fn(), rpc: vi.fn(), revalidate: vi.fn(), prepare: vi.fn() }))
vi.mock('@/lib/auth', () => ({ requireActionOn: mocks.on }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: mocks.rpc }) }))
vi.mock('@/lib/storage/server', () => ({ prepareUpload: mocks.prepare }))
vi.mock('next/cache', () => ({ revalidatePath: mocks.revalidate }))
vi.mock('next/server', () => ({ after: vi.fn() }))
vi.mock('./library-ai', () => ({ readFiles: vi.fn() }))

import { editMktLib, moveMktLib, newMktFolders, offerMktCompany, prepareMktFiles, saveMktCompany } from './library-actions'

const [A, B, CO] = ['1', '2', '3'].map(n => `${n.repeat(8)}-${n.repeat(4)}-4${n.repeat(3)}-8${n.repeat(3)}-${n.repeat(12)}`)

beforeEach(() => {
  vi.clearAllMocks()
  mocks.rpc.mockResolvedValue({ data: {}, error: null })
  mocks.prepare.mockImplementation(async (_: unknown, bucket: string, f: { path: string }) => ({ ok: true, backend: 'r2', url: `https://r2/${bucket}/${f.path}`, headers: {} }))
})

describe('the Library’s writes', () => {
  it('a move: where each goes and nothing else; Tasks on its way back says that it was Tasks', async () => {
    const was = [{ id: A, folder: null, sub: CO, tasks: true }, { id: B, folder: A, sub: null }]
    mocks.rpc.mockResolvedValue({ data: { was }, error: null })
    expect(await moveMktLib([{ id: A, folder: B, sub: CO, name: 'x' } as never])).toEqual({ ok: true, was })
    expect(mocks.on).toHaveBeenCalledExactlyOnceWith('/marketing/library', 'marketing', 'edit')
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('mkt_lib_put_in', { p_moves: [{ id: A, folder: B, sub: CO }] })
    // Its Undo.
    await moveMktLib(was)
    expect(mocks.rpc).toHaveBeenLastCalledWith('mkt_lib_put_in', { p_moves: was })
    await moveMktLib([{ id: A, folder: null, sub: CO, tasks: 'yes' as never }])
    expect(mocks.rpc).toHaveBeenLastCalledWith('mkt_lib_put_in', { p_moves: [{ id: A, folder: null, sub: CO }] })
  })

  it('a folder from the disk: all its folders in one question, answered in their order', async () => {
    const folders = [{ id: A, name: 'Sofa', color: 'oklch(0.62 0.13 85)', sub: CO, parent: null }, { id: B, name: 'Clay', color: 'oklch(0.62 0.13 85)', sub: CO, parent: A }]
    mocks.rpc.mockResolvedValue({ data: { folders }, error: null })
    expect(await newMktFolders(CO, null, [['Sofa'], ['Sofa', 'Clay']])).toEqual({ ok: true, folders })
    expect(mocks.on).toHaveBeenCalledExactlyOnceWith('/marketing/library', 'marketing', 'edit')
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('mkt_lib_folders_make', { p_sub: CO, p_parent: null, p_ways: [['Sofa'], ['Sofa', 'Clay']] })
    expect(mocks.revalidate).toHaveBeenCalledExactlyOnceWith('/marketing/library')
    // An answer that is not one for each is none; too many are never asked for.
    expect((await newMktFolders(CO, A, [['Sofa']])).ok).toBe(false)
    expect(await newMktFolders(CO, null, Array.from({ length: 501 }, (_, i) => [`F${i}`]))).toEqual({ ok: false, reason: 'Up to 500 folders at a time.' })
    expect((await newMktFolders('x', null, [['Sofa']])).ok).toBe(false)
    expect(mocks.rpc).toHaveBeenCalledTimes(2)
  })

  it('somebody was faster: said in words, and the page is read again; any other refusal leaves it as it is', async () => {
    const reason = 'Mei changed this meanwhile.'
    mocks.rpc.mockResolvedValue({ data: null, error: { code: 'PT409', message: reason } })
    expect(await editMktLib(A, { script: 'mine', path: 'x' } as never, { script: '' })).toEqual({ ok: false, reason })
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('mkt_lib_edit', { p_id: A, p_patch: { script: 'mine' }, p_was: { script: '' } })
    expect(mocks.revalidate).toHaveBeenCalledExactlyOnceWith('/marketing/library')
    expect(await saveMktCompany(CO, { vision: 'Rest first' }, { vision: '' })).toEqual({ ok: false, reason })
    expect(mocks.revalidate).toHaveBeenLastCalledWith('/marketing', 'layout')
    mocks.revalidate.mockClear()
    mocks.rpc.mockResolvedValue({ data: null, error: { code: '22023', message: 'At most 4,000 characters.' } })
    expect([(await editMktLib(A, { script: 'mine' }, { script: '' })).ok, (await saveMktCompany(CO, { vision: 'x' }, { vision: '' })).ok, mocks.revalidate.mock.calls.length]).toEqual([false, false, 0])
  })

  it('a company is offered for new work, or not, by a manager; every page that lists companies is drawn again', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null })
    expect(await offerMktCompany(CO, false)).toEqual({ ok: true })
    expect(mocks.on).toHaveBeenCalledExactlyOnceWith('/marketing/library', 'marketing', 'manage')
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('mkt_sub_offer', { p_sub: CO, p_on: false })
    expect(mocks.revalidate).toHaveBeenCalledExactlyOnceWith('/marketing', 'layout')
    expect((await offerMktCompany(CO, 'yes' as never)).ok).toBe(false)
    expect(mocks.rpc).toHaveBeenCalledOnce()
    const reason = 'CMI has stopped by its own record in the portal.'
    mocks.rpc.mockResolvedValue({ data: null, error: { code: '22023', message: reason } })
    expect(await offerMktCompany(CO, true)).toEqual({ ok: false, reason })
    expect(mocks.revalidate).toHaveBeenCalledOnce()
    // Nobody may: nothing is asked of the database.
    mocks.on.mockRejectedValueOnce(new Error('NEXT_REDIRECT'))
    await expect(offerMktCompany(CO, true)).rejects.toThrow()
    expect(mocks.rpc).toHaveBeenCalledTimes(2)
  })

  it('as many as one question asks for (library/send.ts: forty) are each given their way; nothing outside the Library is', async () => {
    const file = (i: number) => ({ path: `library/${A}/${i}.png`, size: 1, type: 'image/png' })
    const r = await prepareMktFiles(Array.from({ length: 40 }, (_, i) => file(i)))
    expect(r.ok && r.plans.length).toBe(40)
    expect(await prepareMktFiles([file(1), { path: `stage/${A}/x.png`, size: 1, type: 'image/png' }])).toEqual({ ok: false, reason: 'Pick a file.' })
  })
})
