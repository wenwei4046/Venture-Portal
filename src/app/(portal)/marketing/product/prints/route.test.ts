import { beforeEach, describe, expect, it, vi } from 'vitest'

// 2027-01-01 — a photo an AI looks over before customers see it: read from what its person sent ahead, thrown away after, and never in the way of a press (a GET does not queue).

const mocks = vi.hoisted(() => ({ on: vi.fn(), marks: vi.fn(), file: vi.fn(), drop: vi.fn(async () => undefined), later: [] as (() => Promise<unknown>)[] }))
vi.mock('@/lib/auth', () => ({ requireActionOn: mocks.on }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({}) }))
vi.mock('next/server', () => ({ after: (f: () => Promise<unknown>) => { mocks.later.push(f) } }))
vi.mock('@/lib/storage/staged', () => ({ formFile: mocks.file, dropStaged: mocks.drop }))
vi.mock('@/lib/marketing/print-ai', () => ({ findMarks: mocks.marks }))

import { GET } from './route'

const LINE = '{"staged":"a/b/look.jpg","name":"look.jpg","type":"image/jpeg","size":2}'
const file = { bytes: async () => new Uint8Array([1, 2]) }
const ask = async (q: Record<string, string> = { photo: LINE, w: '1280', h: '960' }) => {
  const r = await GET(new Request(`http://localhost/marketing/product/prints?${new URLSearchParams(q)}`))
  return [r.status, r.headers.get('cache-control'), await r.json()]
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.later.length = 0
  mocks.file.mockResolvedValue({ ok: true, file })
  mocks.marks.mockResolvedValue([{ left: 1, top: 2, right: 3, bottom: 4 }])
})

describe('GET /marketing/product/prints', () => {
  it('asks Edit on Product’s page, reads what was sent ahead, has it looked over, and throws it away', async () => {
    expect(await ask()).toEqual([200, 'private, no-store', [{ left: 1, top: 2, right: 3, bottom: 4 }]])
    expect(mocks.on).toHaveBeenCalledExactlyOnceWith('/marketing/product', 'marketing', 'edit')
    expect([mocks.file.mock.calls[0][1].get('photo'), mocks.marks.mock.calls]).toEqual([LINE, [[new Uint8Array([1, 2]), [1280, 960]]]])
    await mocks.later[0]()
    expect(mocks.drop).toHaveBeenCalledExactlyOnceWith(expect.anything(), [file])
  })
  it('who may not press *Use* has nothing looked over', async () => {
    mocks.on.mockRejectedValueOnce(new Error('NEXT_REDIRECT'))
    await expect(ask()).rejects.toThrow('NEXT_REDIRECT')
    expect([mocks.file.mock.calls.length, mocks.marks.mock.calls.length]).toEqual([0, 0])
  })
  it('whatever goes wrong, nobody looked: no file, one that did not arrive, no size, no answer', async () => {
    mocks.file.mockResolvedValueOnce({ ok: true, file: null })
    expect((await ask({}))[2]).toBeNull()
    mocks.file.mockResolvedValueOnce({ ok: false, reason: 'x' })
    expect((await ask())[2]).toBeNull()
    expect((await ask({ photo: LINE }))[2]).toBeNull()
    expect(mocks.marks).not.toHaveBeenCalled()
    mocks.marks.mockRejectedValueOnce(new Error('down'))
    expect((await ask())[2]).toBeNull()
    mocks.file.mockResolvedValueOnce({ ok: true, file: { bytes: async () => { throw new Error('gone') } } })
    expect((await ask())[2]).toBeNull()
  })
})
