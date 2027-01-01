import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { withMetaUnread } from './inbox'
import type { LeadContact } from './types'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/messenger/send', () => ({ pageToken: async (pageId: string) => (pageId === '404' ? null : 'PAGE-TOKEN') }))

const { fillHistory, historyOf, keepMore, markSeen, metaCdn, metaUnread } = await import('./meta-sync')

const PAGE = '946946021838962'
const json = (body: unknown, ok = true) => ({ ok, json: async () => body }) as Response

describe('Lead View › the same as Messenger (mig 20261028100000)', () => {
  it('reads a conversation from the Graph as lead_ingest_history takes it, oldest first', () => {
    const out = historyOf([
      { id: 'm.2', from: { id: PAGE }, created_time: '2026-10-27T03:00:00+0000', message: '', attachments: { data: [{ mime_type: 'image/jpeg', image_data: { url: 'https://scontent.xx.fbcdn.net/v/a.jpg' } }] } },
      { id: 'm.1', from: { id: '7700' }, created_time: '2026-10-27T02:00:00+0000', message: ' sofa price? ' },
      { id: 'm.3', from: { id: '7700' }, created_time: '2026-10-27T04:00:00+0000', attachments: { data: [{ mime_type: 'application/pdf', name: 'plan.pdf', file_url: 'https://evil.example.com/x' }] } },
      { id: 'm.x', from: { id: '7700' } },
    ], PAGE)
    expect(out).toEqual([
      { mid: 'm.1', in: true, at: '2026-10-27T02:00:00+0000', body: 'sofa price?', mediaUrl: null },
      { mid: 'm.2', in: false, at: '2026-10-27T03:00:00+0000', body: '[Photo]', mediaUrl: 'https://scontent.xx.fbcdn.net/v/a.jpg' },
      { mid: 'm.3', in: true, at: '2026-10-27T04:00:00+0000', body: '[File] plan.pdf', mediaUrl: null },
    ])
    // A card the Page sent and a shared post read as their words, not "[Message]" (2026-10-28).
    const words = historyOf([
      { id: 'c.1', from: { id: PAGE }, created_time: '2026-10-27T05:00:00+0000', message: '', attachments: { data: [{ generic_template: { title: 'Hi！欢迎来到 Carress', cta: [{ title: '了解门店地址' }, { title: '了解最新优惠' }] } }] } },
      { id: 'c.2', from: { id: PAGE }, created_time: '2026-10-27T05:01:00+0000', message: '', shares: { data: [{ name: 'RM999睡出五星级酒店感' }] } },
    ], PAGE)
    expect(words.map(w => [w.body, w.mediaUrl])).toEqual([['Hi！欢迎来到 Carress\n▸ 了解门店地址\n▸ 了解最新优惠', null], ['[Shared] RM999睡出五星级酒店感', null]])
    expect(metaCdn('https://cdn.fbsbx.com/v/x')).toBe('https://cdn.fbsbx.com/v/x')
    expect(metaCdn('http://scontent.xx.fbcdn.net/v/a.jpg')).toBeNull()
  })

  it('a message with several files is a message a file, the first with its words (2027-01-02)', () => {
    const file = (n: number, more: object = { mime_type: 'image/jpeg', image_data: { url: `https://scontent.xx.fbcdn.net/v/${n}.jpg` } }) => more
    expect(historyOf([{ id: 'm.1', from: { id: '7700' }, created_time: '2026-10-27T02:00:00+0000', message: 'my room', attachments: { data: [file(1), file(2), file(3, { mime_type: 'application/pdf', name: 'plan.pdf', file_url: 'https://cdn.fbsbx.com/v/3' }), file(4, { mime_type: 'image/jpeg' })] } }], PAGE)).toEqual([
      { mid: 'm.1', in: true, at: '2026-10-27T02:00:00+0000', body: 'my room', mediaUrl: 'https://scontent.xx.fbcdn.net/v/1.jpg' }, { mid: 'm.1#2', in: true, at: '2026-10-27T02:00:00+0000', body: '[Photo]', mediaUrl: 'https://scontent.xx.fbcdn.net/v/2.jpg' },
      { mid: 'm.1#3', in: true, at: '2026-10-27T02:00:00+0000', body: '[File] plan.pdf', mediaUrl: 'https://cdn.fbsbx.com/v/3' },
    ])
  })
  it('puts a message’s other files beside it, as history and at its own time; one whose message is not here is left', async () => {
    const more = (mid: string) => ({ mid, in: true, body: '[Photo]', mediaUrl: `https://scontent.xx.fbcdn.net/v/${mid}.jpg` }), rows = [{ external_id: 'm.1', contact_id: 'c1', created_at: '2026-10-27T02:00:00.5+00:00' }, { external_id: 'm.2', contact_id: 'c2', created_at: '2026-10-27T03:00:00+00:00' }]
    const rpc = vi.fn(async (_: string, a: { p_messages: unknown[] }) => ({ data: a.p_messages.length, error: null })), asked = vi.fn(async () => ({ data: rows, error: null as null | { message: string } }))
    const client = { rpc, from: () => ({ select: () => ({ in: asked }) }) } as unknown as SupabaseClient
    expect(await keepMore(client, [more('m.1#2'), more('m.1#3'), more('m.2#2'), more('m.9#2')])).toBe(3)
    expect([asked.mock.calls, rpc.mock.calls]).toEqual([[['external_id', ['m.1', 'm.2', 'm.9']]], [
      ['lead_ingest_history', { p_contact: 'c1', p_messages: [{ ...more('m.1#2'), at: rows[0].created_at }, { ...more('m.1#3'), at: rows[0].created_at }] }], ['lead_ingest_history', { p_contact: 'c2', p_messages: [{ ...more('m.2#2'), at: rows[1].created_at }] }],
    ]])
    expect([await keepMore(client, []), asked.mock.calls.length]).toEqual([0, 1])
    vi.spyOn(console, 'error').mockImplementation(() => {})
    asked.mockResolvedValueOnce({ data: [], error: { message: 'down' } }); expect(await keepMore(client, [more('m.1#2')])).toBe(0)
  })

  it('fills only the conversations the database still wants, and never throws when Meta is silent', async () => {
    const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
      if (fn === 'lead_history_wanted') return { data: [{ id: 'c1', pageId: PAGE, psid: '7700' }, { id: 'c2', pageId: PAGE, psid: '9900' }], error: null }
      return { data: (args.p_messages as unknown[]).length, error: null }
    })
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.includes('user_id=7700')) return json({ data: [{ id: 't_1' }] })
      if (url.includes('user_id=9900')) throw new Error('down')
      return json({ data: [{ id: 'm.1', from: { id: '7700' }, created_time: '2026-10-27T02:00:00+0000', message: 'hi' }] })
    }) as unknown as typeof fetch
    const added = await fillHistory({ rpc } as unknown as SupabaseClient, ['c1', 'c2'], 'SYS', fetchImpl)
    expect(added).toBe(1)
    expect(rpc.mock.calls.map(c => c[0])).toEqual(['lead_history_wanted', 'lead_ingest_history'])
    expect(rpc.mock.calls[1][1]).toMatchObject({ p_contact: 'c1' })
    expect(await fillHistory({ rpc } as unknown as SupabaseClient, ['c1'], undefined, fetchImpl)).toBe(0)
  })

  it('reads Messenger’s own unread counts per Page, kept a few seconds, and leaves out a Page Meta did not answer for', async () => {
    const fetchImpl = vi.fn(async () => json({ data: [
      { participants: { data: [{ id: '7700' }, { id: PAGE }] }, unread_count: 1 },
      { participants: { data: [{ id: PAGE }, { id: '8800' }] }, unread_count: 0 },
    ] })) as unknown as typeof fetch
    const counts = await metaUnread([PAGE, PAGE, '404'], 'SYS', fetchImpl, 1_000_000)
    expect([...counts]).toEqual([[`${PAGE}:7700`, 1], [`${PAGE}:8800`, 0]])
    await metaUnread([PAGE], 'SYS', fetchImpl, 1_005_000)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect((await metaUnread([PAGE], undefined, fetchImpl)).size).toBe(0)
  })

  it('never keeps a screen waiting for Meta: the kept counts at once, new ones read behind', async () => {
    const P = '555000111'
    let n = 1
    let slow = 0
    const fetchImpl = vi.fn(async () => {
      const count = n
      if (slow) await new Promise(r => setTimeout(r, slow))
      return json({ data: [{ participants: { data: [{ id: '7700' }, { id: P }] }, unread_count: count }] })
    }) as unknown as typeof fetch
    slow = 700
    const t0 = Date.now()
    expect((await metaUnread([P], 'SYS', fetchImpl, 2_000_000)).size).toBe(0) // nothing kept: 0.4 s, then Lead View's own
    expect(Date.now() - t0).toBeLessThan(650)
    await new Promise(r => setTimeout(r, 500))
    expect((await metaUnread([P], 'SYS', fetchImpl, 2_001_000)).get(`${P}:7700`)).toBe(1) // read behind, kept
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    n = 2
    slow = 50
    const both = await Promise.all([metaUnread([P], 'SYS', fetchImpl, 2_030_000), metaUnread([P], 'SYS', fetchImpl, 2_030_000)])
    expect(both.map(m => m.get(`${P}:7700`))).toEqual([1, 1]) // the kept ones, at once
    await new Promise(r => setTimeout(r, 150))
    expect(fetchImpl).toHaveBeenCalledTimes(2) // asked once for both
    expect((await metaUnread([P], 'SYS', fetchImpl, 2_031_000)).get(`${P}:7700`)).toBe(2)
  })

  it('takes Messenger’s count on a real Messenger conversation only', () => {
    const base = { channel: 'messenger', isTest: false, pageId: PAGE, psid: '7700', unread: 0, lastDir: 'out' } as LeadContact
    const counts = new Map([[`${PAGE}:7700`, 1]])
    expect(withMetaUnread([base], counts)[0].unread).toBe(1)
    expect(withMetaUnread([{ ...base, isTest: true }], counts)[0].unread).toBe(0)
    expect(withMetaUnread([{ ...base, channel: 'instagram' }], counts)[0].unread).toBe(0)
    expect(withMetaUnread([{ ...base, psid: '1' }], counts)[0].unread).toBe(0)
  })

  it('marks a chat seen in Messenger with the Page’s token', async () => {
    const fetchImpl = vi.fn(async () => json({}))
    expect(await markSeen({ pageId: PAGE, psid: '7700' }, 'SYS', fetchImpl as unknown as typeof fetch)).toBe(true)
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toContain(`/${PAGE}/messages`)
    expect(JSON.parse(init.body as string)).toEqual({ recipient: { id: '7700' }, sender_action: 'mark_seen' })
    expect(await markSeen({ pageId: null, psid: '7700' }, 'SYS', fetchImpl as unknown as typeof fetch)).toBe(false)
    expect(await markSeen({ pageId: PAGE, psid: '7700' }, 'SYS', (async () => json({}, false)) as unknown as typeof fetch)).toBe(false)
  })
})
