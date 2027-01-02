import type { SupabaseClient } from '@supabase/supabase-js'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('./send', async original => ({ ...(await original<typeof import('./send')>()), pageToken: async () => 'PAGE-TOKEN' }))
import { blockedOnPage, refreshMessengerBlocked } from './blocked'

const res = (j: unknown, ok = true) => ({ ok, json: async () => j }) as Response

describe('blockedOnPage', () => {
  it("lists the people a Page cannot reply to, across Meta's pages and every folder, and says the list is whole", async () => {
    // The owner, 2026-11-09: Bailan Apo, blocked and moved to spam ("垃圾信息"), sat in the API's `other` folder.
    const f = vi.fn(async (url: string) => {
      if (url === 'https://graph.facebook.com/next') return res({ data: [{ can_reply: false, participants: { data: [{ id: '222' }] } }] })
      const folder = new URL(url).searchParams.get('folder')
      if (folder === 'inbox') return res({ data: [
        { can_reply: false, participants: { data: [{ id: '29194119233532997' }, { id: '102351059576534' }] } },
        { can_reply: true, participants: { data: [{ id: '111' }, { id: '102351059576534' }] } },
      ], paging: { next: 'https://graph.facebook.com/next' } })
      if (folder === 'other') return res({ data: [{ can_reply: false, participants: { data: [{ id: '28801803619475959' }, { id: '102351059576534' }] } }] })
      return res({ data: [] })
    })
    const got = await blockedOnPage('102351059576534', 'tok', f as unknown as typeof fetch)
    expect(got).toEqual({ psids: ['29194119233532997', '222', '28801803619475959'], complete: true })
    expect(f.mock.calls.map(c => new URL(c[0]).searchParams.get('folder')).filter(Boolean)).toEqual(['inbox', 'other', 'spam', 'page_done'])
  })
  it('says the list is not whole when it stops early, and gives up on an error', async () => {
    const f = vi.fn().mockResolvedValue(res({ data: [], paging: { next: 'https://graph.facebook.com/more' } }))
    expect(await blockedOnPage('1', 'tok', f as unknown as typeof fetch, 2)).toEqual({ psids: [], complete: false })
    const bad = vi.fn().mockResolvedValue(res({ error: { message: 'no' } }, false))
    expect(await blockedOnPage('1', 'tok', bad as unknown as typeof fetch)).toBeNull()
  })
  // 2026-12-09: reading every folder had grown past the hourly sweep's minute. Out of time, it stops: not whole, so nobody
  // is unblocked on a part.
  it('stops when out of time and says the list is not whole', async () => {
    const f = vi.fn().mockResolvedValue(res({ data: [{ can_reply: false, participants: { data: [{ id: '5' }] } }] }))
    expect(await blockedOnPage('1', 'tok', f as unknown as typeof fetch, 30, Date.now() - 1)).toEqual({ psids: [], complete: false })
    expect(f).not.toHaveBeenCalled()
  })
})

// 2 January 2027: it answered 0 whether nobody had blocked us or Meta had said nothing at all.
describe('refreshMessengerBlocked tells whoever asks', () => {
  afterEach(() => vi.unstubAllEnvs())
  const heard = async (meta: (url: string) => Response, answer: unknown = { data: 1, error: null }) => {
    vi.stubEnv('META_PAGE_IDS', '111,222')
    const wrong: unknown[] = []
    const changed = await refreshMessengerBlocked({ rpc: async () => answer } as unknown as SupabaseClient, 'SYS', (async (url: string) => meta(url)) as unknown as typeof fetch, undefined, e => wrong.push(e))
    return [changed, wrong]
  }
  it('when no Page was answered for, and what the database refused: not one Page alone', async () => {
    const keyless = vi.fn()
    await refreshMessengerBlocked({} as SupabaseClient, undefined, undefined, undefined, keyless)
    expect(keyless).toHaveBeenCalledWith('not-set')
    expect(await heard(() => res({ data: [] }))).toEqual([2, []])
    expect(await heard(url => (url.includes('/222/') ? res({}, false) : res({ data: [] })))).toEqual([1, []])
    expect(await heard(() => res({}, false))).toEqual([0, ['no-answer']])
    expect(await heard(() => res({ data: [] }), { data: null, error: { code: '42883' } })).toEqual([0, [{ code: '42883' }, { code: '42883' }]])
  })
})
