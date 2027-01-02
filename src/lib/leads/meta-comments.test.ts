import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
import type { SupabaseClient } from '@supabase/supabase-js'
import { commentThreads, igCommentThreads, sweepAllComments } from './meta-comments'
import { deliverToComment, COMMENT_SHUT } from './messenger'

const P = '5550001'
const at = (m: number) => `2026-12-29T10:0${m}:00+0000`

describe('commentThreads', () => {
  it('makes a chat of a comment and what is under it, oldest first', () => {
    const t = commentThreads([{ id: `${P}_1`, adId: '120', comments: { data: [
      { id: '1_12', created_time: at(3), message: 'PM sent', from: { id: P, name: 'Us' }, parent: { id: '1_11' } },
      { id: '1_11', created_time: at(1), message: ' How much? ', permalink_url: 'https://www.facebook.com/x?comment_id=11' },
    ] } }], P)
    expect(t).toEqual([{ id: '1_11', name: '', adId: '120', url: 'https://www.facebook.com/x?comment_id=11', messages: [
      { mid: '1_11', in: true, at: at(1), body: 'How much?', mediaUrl: null }, { mid: '1_12', in: false, at: at(3), body: 'PM sent', mediaUrl: null }] }])
  })
  it('leaves out the Page’s own comment nobody answered, and a picture reads as one', () => {
    expect(commentThreads([{ comments: { data: [{ id: '1_1', created_time: at(1), message: 'Promo!', from: { id: P } }] } }], P)).toEqual([])
    const [t] = commentThreads([{ comments: { data: [{ id: '1_2', created_time: at(1), from: { id: '9', name: 'A' }, attachment: { media: { image: { src: 'https://scontent.x.fbcdn.net/a.jpg' } } } }] } }], P)
    expect([t.name, t.messages[0].body, t.messages[0].mediaUrl]).toEqual(['A', '[Photo]', 'https://scontent.x.fbcdn.net/a.jpg'])
  })
  it('keeps the ad of a post that is read twice', () => {
    const c = { id: '1_3', created_time: at(1), message: 'hi' }
    expect(commentThreads([{ adId: '7', comments: { data: [c] } }, { comments: { data: [c] } }], P).map(t => [t.adId, t.messages.length])).toEqual([['7', 1]])
  })
})

describe('igCommentThreads', () => {
  it('makes a chat of a comment and its replies: ours is the one with a user', () => {
    expect(igCommentThreads([{ id: '180', caption: ' Raya promo ', permalink: 'https://www.instagram.com/p/x/', comments: { data: [
      { id: '1791', timestamp: at(1), text: 'What time open', replies: { data: [{ id: '1793', timestamp: at(3), text: '@a 11am', user: { id: '9' } }, { id: '1792', timestamp: at(2), text: 'same q' }] } },
      { id: '1794', timestamp: at(4), text: 'New in!', user: { id: '9' } },
    ] } }])).toEqual([{ id: '1791', ig: true, name: '', adId: null, url: 'https://www.instagram.com/p/x/', post: 'Raya promo', messages: [
      { mid: '1791', in: true, at: at(1), body: 'What time open', mediaUrl: null }, { mid: '1792', in: true, at: at(2), body: 'same q', mediaUrl: null },
      { mid: '1793', in: false, at: at(3), body: '@a 11am', mediaUrl: null }] }])
  })
})

describe('sweepAllComments', () => {
  it('asks an Instagram account every time, and its ads’ posts once an hour', async () => {
    const kept: Array<{ id: string; adId: string | null }> = [], asked: string[] = []
    const rpc = vi.fn(async (fn: string, a?: { p_threads: typeof kept }) => {
      if (fn === 'lead_ad_posts') return { data: [{ adId: '77', postUrl: 'https://www.facebook.com/5550007_9' }], error: null }
      kept.push(...a!.p_threads)
      return { data: a!.p_threads.length, error: null }
    })
    const from = () => ({ select: () => ({ not: () => ({ is: async () => ({ data: [{ fb_page_id: '5550007', ig_account_id: '178' }], error: null }) }) }) })
    const c = (id: string) => ({ comments: { data: [{ id, timestamp: at(1), text: 'price' }] } })
    const f = (async (u: string) => {
      asked.push(String(u))
      if (String(u).includes('access_token')) return Response.json({ access_token: 't' })
      if (String(u).includes('creative')) return Response.json({ creative: { effective_instagram_media_id: '990' } })
      return Response.json(String(u).includes('/178/media') ? { data: [c('1001')] } : String(u).includes('/990?') ? c('1002') : { data: [] })
    }) as unknown as typeof fetch
    const run = (min: string) => sweepAllComments({ rpc, from } as unknown as SupabaseClient, 'system-token-ig', f, new Date(`2026-12-30T10:${min}:00Z`))
    expect(await run('32')).toEqual([{ pageId: '5550007', added: 0 }, { pageId: '5550007', ig: true, added: 1 }])
    expect(asked.some(u => u.includes('creative'))).toBe(false)
    expect((await run('02'))[1].added).toBe(2)
    expect(kept.find(k => k.id === '1002')?.adId).toBe('77')
  })
  it('asks the database for the ads’ posts once a round, whoever needs them', async () => {
    const rpc = vi.fn(async (_fn: string) => ({ data: [], error: null }))
    const brands = [{ fb_page_id: '5550011', ig_account_id: '1781' }, { fb_page_id: '5550012', ig_account_id: '1782' }, { fb_page_id: '5550013', ig_account_id: null }]
    const from = () => ({ select: () => ({ not: () => ({ is: async () => ({ data: brands, error: null }) }) }) })
    const f = (async (u: string) => Response.json(String(u).includes('access_token') ? { access_token: 't' } : { data: [] })) as unknown as typeof fetch
    const round = async () => {
      rpc.mockClear()
      // 10:02, so the Instagram accounts want them too.
      expect(await sweepAllComments({ rpc, from } as unknown as SupabaseClient, 'system-token-once', f, new Date('2027-01-02T10:02:00Z'))).toHaveLength(5)
      return rpc.mock.calls.map(c => c[0])
    }
    expect(await round()).toEqual(['lead_ad_posts'])
    // The next round asks again: nothing is kept between two.
    expect(await round()).toEqual(['lead_ad_posts'])
  })
  it('asks every Page, and one that Meta refuses leaves the others alone', async () => {
    const rpc = vi.fn(async (fn: string) => ({ data: fn === 'lead_ad_posts' ? [{ adId: '77', postUrl: 'https://www.facebook.com/5550002_9' }, { adId: '78', postUrl: 'https://www.facebook.com/5550001_9' }] : 1, error: null }))
    const from = () => ({ select: () => ({ not: () => ({ is: async () => ({ data: [{ fb_page_id: '5550001' }, { fb_page_id: '5550002' }], error: null }) }) }) })
    const f = (async (u: string) => {
      if (String(u).includes('/5550001/published_posts')) return Response.json({ error: { code: 1 } }, { status: 500 })
      return Response.json(String(u).includes('access_token') ? { access_token: 't' } : String(u).includes('published_posts') ? { data: [] }
        : { id: '5550002_9', comments: { data: [{ id: '9_1', created_time: at(1), message: 'price' }] } })
    }) as unknown as typeof fetch
    expect(await sweepAllComments({ rpc, from } as unknown as SupabaseClient, 'system-token-a', f)).toEqual([{ pageId: '5550001', added: null }, { pageId: '5550002', added: 1 }])
    expect(rpc).toHaveBeenLastCalledWith('lead_sync_comments', { p_page: '5550002', p_threads: [expect.objectContaining({ id: '9_1', adId: '77' })] })
  })
  // 2 January 2027: refused by the database on every Page that had any, it was "ok" for the one that had none.
  it('tells whoever asks what the database refused, of whichever Page; that one Page did not answer is that Page’s', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const no = { code: '42883', message: 'no' }
    const heard = async (broken: string, answers = true) => {
      const wrong: unknown[] = []
      const rpc = async (fn: string) => (fn === broken ? { data: null, error: no } : { data: fn === 'lead_ad_posts' ? [] : 1, error: null })
      const from = () => ({ select: () => ({ not: () => ({ is: async () => ({ data: [{ fb_page_id: '5550011' }, { fb_page_id: '5550012' }], error: null }) }) }) })
      const f = (async (u: string) => {
        if (String(u).includes('access_token')) return Response.json({ access_token: 't' })
        if (!answers) return Response.json({}, { status: 500 })
        return Response.json({ data: String(u).includes('/5550011/') ? [{ id: '5550011_1', comments: { data: [{ id: '1_1', created_time: at(1), message: 'price' }] } }] : [] })
      }) as unknown as typeof fetch
      await sweepAllComments({ rpc, from } as unknown as SupabaseClient, 'system-token-w', f, undefined, e => wrong.push(e))
      return wrong
    }
    expect(await heard('')).toEqual([])
    expect(await heard('', false)).toEqual([])
    expect(await heard('lead_ad_posts')).toEqual([no])
    expect(await heard('lead_sync_comments')).toMatchObject([{ cause: no }])
    vi.restoreAllMocks()
  })
})

describe('deliverToComment', () => {
  const now = new Date('2026-12-29T12:00:00Z')
  it('answers the comment privately and says whose Messenger it reached', async () => {
    const sent: unknown[] = []
    const f = (async (u: string, init?: RequestInit) => {
      if (init?.method === 'POST') { sent.push(JSON.parse(String(init.body))); return Response.json({ recipient_id: '880011', message_id: 'm.1' }) }
      return Response.json({ access_token: 't' })
    }) as unknown as typeof fetch
    expect(await deliverToComment({ pageId: '5550003', commentId: '1_11', body: 'Hi', lastInAt: '2026-12-29T10:00:00Z' }, 'system-token-b', now, f)).toEqual({ mid: 'm.1', psid: '880011' })
    expect(sent).toEqual([{ recipient: { comment_id: '1_11' }, message: { text: 'Hi' } }])
  })
  it('answers an Instagram comment through the Page’s Instagram account', async () => {
    const sent: string[] = []
    const f = (ig: object) => (async (u: string, init?: RequestInit) => {
      if (init?.method === 'POST') { sent.push(new URL(u).pathname, String(init.body)); return Response.json({ recipient_id: '770022', message_id: 'ig.1' }) }
      return Response.json(String(u).includes('instagram_business_account') ? ig : { access_token: 't' })
    }) as unknown as typeof fetch
    const o = { pageId: '5550005', commentId: '1791', body: 'Hi', lastInAt: '2026-12-29T10:00:00Z', ig: true }
    expect(await deliverToComment(o, 'system-token-d', now, f({ instagram_business_account: { id: '1784' } }))).toEqual({ mid: 'ig.1', psid: '770022' })
    expect(sent).toEqual([expect.stringMatching(/\/1784\/messages$/), JSON.stringify({ recipient: { comment_id: '1791' }, message: { text: 'Hi' } })])
    expect(await deliverToComment(o, 'system-token-d', now, f({}))).toEqual({ error: expect.stringContaining('which Instagram account') })
    expect(sent).toHaveLength(2)
  })
  it('does not ask after 7 days, and says so of a comment answered before', async () => {
    const never = vi.fn() as unknown as typeof fetch
    expect(await deliverToComment({ pageId: '5550003', commentId: '1_11', body: 'Hi', lastInAt: '2026-12-20T10:00:00Z' }, 's', now, never)).toEqual({ error: COMMENT_SHUT })
    const f = (async (_u: string, init?: RequestInit) => (init?.method === 'POST' ? Response.json({ error: { code: 10900 } }, { status: 400 }) : Response.json({ access_token: 't' }))) as unknown as typeof fetch
    expect(await deliverToComment({ pageId: '5550004', commentId: '1_11', body: 'Hi', lastInAt: '2026-12-29T10:00:00Z' }, 'system-token-c', now, f)).toEqual({ error: 'This comment has had its one private reply — go on in the customer’s chat.' })
  })
})
