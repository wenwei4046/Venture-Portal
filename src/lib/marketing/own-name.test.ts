import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ rpc: vi.fn(), viewing: false }))
vi.mock('server-only', () => ({}))
// Once per request, by React's cache; each test is a request of its own.
vi.mock('react', async original => ({ ...(await original<typeof import('react')>()), cache: (f: unknown) => f }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: db.rpc }) }))
vi.mock('@/lib/view-as-person', () => ({ viewingAsSomebody: async () => db.viewing }))

import { readOwnName } from './own-name'

beforeEach(() => { db.viewing = false; db.rpc.mockReset() })

describe('one’s own name in Marketing (Loo, 28 Dec 2026: "我的名字有三种写法 … 请统一")', () => {
  it('is what the database writes on what one does, and whether one said how one wants to be called', async () => {
    db.rpc.mockResolvedValue({ data: { called: 'Loo', preferred: 'Loo' }, error: null })
    expect(await readOwnName()).toEqual({ called: 'Loo', preferred: 'Loo' })
    expect(db.rpc).toHaveBeenCalledWith('mkt_me_called')
    db.rpc.mockResolvedValue({ data: { called: 'YEE MUN', preferred: null }, error: null })
    expect(await readOwnName()).toEqual({ called: 'YEE MUN', preferred: null })
  })

  it('is nothing while the portal is seen as somebody else: the database would answer for the login that looks', async () => {
    db.viewing = true
    expect(await readOwnName()).toEqual({ called: null, preferred: null })
    expect(db.rpc).not.toHaveBeenCalled()
  })

  it('is nothing when it could not be asked, or says nothing: the login’s own name stands there', async () => {
    for (const answer of [{ data: null, error: { message: 'gone' } }, { data: null, error: null }, { data: { called: '  ', preferred: 7 }, error: null }]) {
      db.rpc.mockResolvedValue(answer)
      expect(await readOwnName()).toEqual({ called: null, preferred: null })
    }
  })
})
