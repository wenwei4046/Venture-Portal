import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
import type { SupabaseClient } from '@supabase/supabase-js'
import { commentThreads, sweepAllComments } from './meta-comments'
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

describe('sweepAllComments', () => {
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
  it('does not ask after 7 days, and says so of a comment answered before', async () => {
    const never = vi.fn() as unknown as typeof fetch
    expect(await deliverToComment({ pageId: '5550003', commentId: '1_11', body: 'Hi', lastInAt: '2026-12-20T10:00:00Z' }, 's', now, never)).toEqual({ error: COMMENT_SHUT })
    const f = (async (_u: string, init?: RequestInit) => (init?.method === 'POST' ? Response.json({ error: { code: 10900 } }, { status: 400 }) : Response.json({ access_token: 't' }))) as unknown as typeof fetch
    expect(await deliverToComment({ pageId: '5550004', commentId: '1_11', body: 'Hi', lastInAt: '2026-12-29T10:00:00Z' }, 'system-token-c', now, f)).toEqual({ error: 'This comment has had its one private reply — go on in its Messenger chat.' })
  })
})
