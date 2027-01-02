import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { commentNote, noteOf, withMetaUnread } from './inbox'
import type { LeadContact } from './types'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/messenger/send', () => ({ pageToken: async () => 'PAGE-TOKEN' }))
const admin = vi.hoisted(() => ({ from: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ adminClient: () => admin }))

const { sweepPage } = await import('./meta-sweep')
const { GET } = await import('@/app/api/lead-sync/route')

const PAGE = '504171022789980'
const NOW = Date.parse('2026-12-15T04:00:00Z')
const NOTE = "Facebook created this chat because Koay Chee Kooi commented on your post. Koay Chee Kooi won't see this until you've started a conversation."
const json = (body: unknown) => ({ ok: true, json: async () => body }) as Response
const conv = (id: string, psid: string, at: string, unread = 0) => ({ id, updated_time: at, unread_count: unread, participants: { data: [{ id: psid, name: 'N' + psid }, { id: PAGE }] } })

describe('Lead View › every Messenger chat is here (2026-12-15)', () => {
  const wanted = ['7001', '7002', '7003']
  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => ({ data: fn === 'lead_sync_check' ? wanted : fn === 'lead_sync_unread' ? [] : (args.p_messages as unknown[]).length, error: null }))
  const chats: Record<string, unknown[]> = {
    t1: [{ id: 'm2', from: { id: '7001' }, created_time: '2026-12-14T14:53:43+0000', message: 'Pm price' }, { id: 'm1', from: { id: '7001' }, created_time: '2026-12-14T14:53:42+0000', message: NOTE }],
    t2: [{ id: 'm3', from: { id: PAGE }, created_time: '2026-12-14T06:48:53+0000', message: 'Hi! How can we help?' }],
    t3: [{ id: 'm5', from: { id: PAGE }, created_time: '2026-12-14T06:48:54+0000', message: '您好' }, { id: 'm4', from: { id: PAGE }, created_time: '2026-12-14T06:48:53+0000', message: '你正在回复你的公共主页帖上的用户评论。 查看评论。' }],
  }
  const fetchImpl = vi.fn(async (url: string) => {
    if (url.includes('/conversations')) return json({ data: [conv('t0', '7000', '2026-12-15T03:59:00+0000', 1), conv('t1', '7001', '2026-12-14T14:53:43+0000', 1), conv('t2', '7002', '2026-12-14T06:48:53+0000'), conv('t3', '7003', '2026-12-14T06:48:54+0000')] })
    return json({ data: chats[/\/(t\d)\/messages/.exec(url)![1]] })
  }) as unknown as typeof fetch
  beforeEach(() => { rpc.mockClear() })

  it('brings in a chat made from a comment, leaves the newest to the webhook, and a greeting nobody answered out', async () => {
    const r = await sweepPage({ rpc } as unknown as SupabaseClient, PAGE, 'SYS', { now: NOW, fetchImpl })
    expect(r).toEqual({ pageId: PAGE, channel: 'messenger', listed: 4, read: 3, added: 4, failed: 0 })
    const calls = rpc.mock.calls.filter(c => c[0] !== 'lead_sync_unread')
    expect((calls[0][1].p_chats as Array<{ psid: string }>).map(c => c.psid)).toEqual(['7001', '7002', '7003'])
    const kept = calls.slice(1).map(c => c[1])
    expect(kept.map(k => k.p_psid)).toEqual(['7001', '7003'])
    // Meta's note is nobody's message; the comment is the customer's.
    expect((kept[0].p_messages as Array<{ mid: string; in: boolean }>).map(m => [m.mid, m.in])).toEqual([['m1', false], ['m2', true]])
  })

  it('does the same for Instagram: its account writes our side, no unread count, a chat of only ours read once', async () => {
    const IG = '17841472774160694'
    const ig = (id: string, psid: string) => ({ id, updated_time: '2026-12-14T06:48:54+0000', participants: { data: [{ id: IG, username: 'carres' }, { id: psid, username: 'u' + psid }] } })
    const msgs: Record<string, unknown[]> = {
      i1: [{ id: 'g2', from: { id: IG }, created_time: '2026-12-14T06:48:54+0000', message: 'Hi' }, { id: 'g1', from: { id: '7001' }, created_time: '2026-12-14T06:48:50+0000', attachments: { data: [{ image_data: { url: 'https://lookaside.fbsbx.com/a' } }] } }],
      i2: [{ id: 'g3', from: { id: IG }, created_time: '2026-12-14T06:48:54+0000', message: 'Welcome' }],
    }
    const asked: string[] = []
    const f = (async (url: string) => {
      asked.push(url)
      return json({ data: url.includes('/conversations') ? [ig('i1', '7001'), ig('i2', '7002')] : msgs[/\/(i\d)\/messages/.exec(url)![1]] })
    }) as unknown as typeof fetch
    const r = await sweepPage({ rpc } as unknown as SupabaseClient, PAGE, 'SYS', { now: NOW, igId: IG, fetchImpl: f })
    expect(r).toEqual({ pageId: PAGE, channel: 'instagram', listed: 2, read: 2, added: 2, failed: 0 })
    expect(asked[0]).toContain(`${PAGE}/conversations?platform=instagram`)
    expect(rpc.mock.calls[0][1]).toEqual({ p_page: PAGE, p_channel: 'instagram', p_chats: [{ psid: '7001', at: '2026-12-14T06:48:54+0000', unread: null }, { psid: '7002', at: '2026-12-14T06:48:54+0000', unread: null }] })
    expect(rpc.mock.calls[1][1]).toMatchObject({ p_psid: '7001', p_name: 'u7001', p_channel: 'instagram', p_messages: [{ mid: 'g1', in: true, body: '[Photo]', mediaUrl: 'https://lookaside.fbsbx.com/a' }, { mid: 'g2', in: false }] })
    asked.length = 0
    await sweepPage({ rpc } as unknown as SupabaseClient, PAGE, 'SYS', { now: NOW, igId: IG, fetchImpl: f })
    expect(asked.some(u => u.includes('/i2/messages'))).toBe(false)
  })

  it('keeps Messenger’s unread counts, and asks for the unread chats it did not list (2026-12-29)', async () => {
    const asked: string[] = []
    const f = (async (url: string) => {
      asked.push(url)
      if (url.includes('user_id=8001')) return json({ data: [{ unread_count: 3 }] })
      if (url.includes('user_id=8002')) return json({ data: [] }) // Meta no longer has it
      if (url.includes('user_id=8003')) return { ok: false, json: async () => ({ error: {} }) } as Response
      return json({ data: [conv('t0', '7000', '2026-12-15T03:59:00+0000', 1)] })
    }) as unknown as typeof fetch
    const told = vi.fn(async (fn: string, args: Record<string, unknown>) => ({ data: fn === 'lead_sync_unread' && (args.p_chats as Array<{ psid: string }>)[0]?.psid === '7000' ? ['8001', '8002', '8003'] : [], error: null }))
    await sweepPage({ rpc: told } as unknown as SupabaseClient, PAGE, 'SYS', { now: NOW, fetchImpl: f })
    const kept = told.mock.calls.filter(c => c[0] === 'lead_sync_unread').map(c => (c[1].p_chats as Array<{ psid: string; unread: number }>).map(x => [x.psid, x.unread]))
    expect(kept).toEqual([[['7000', 1]], [['8001', 3], ['8002', 0]]])
  })

  it('reads at most what it is told', async () => {
    expect((await sweepPage({ rpc } as unknown as SupabaseClient, PAGE, 'SYS', { now: NOW, most: 1, fetchImpl }))?.read).toBe(1)
  })

  it('draws Meta’s comment line as a note', () => {
    expect(noteOf({ direction: 'out', body: NOTE })).toBe('Koay Chee Kooi commented on your post')
    expect(commentNote('Facebook 创建这个聊天是因为 Sai Moy  Chai 评论了你的帖子。除非你发起对话')).toBe('Sai Moy  Chai 评论了你的帖子')
    expect(commentNote('how much')).toBeNull()
  })

  it('a chat one of us opened stays read though Messenger kept its count', () => {
    const c = { channel: 'messenger', isTest: false, pageId: PAGE, psid: '7001', unread: 0, read: true } as LeadContact
    const counts = new Map([[`${PAGE}:7001`, 6]])
    expect(withMetaUnread([c], counts)[0].unread).toBe(0)
    expect(withMetaUnread([{ ...c, read: false }], counts)[0].unread).toBe(6)
  })

  it('answers Vercel Cron only', async () => {
    process.env.CRON_SECRET = 'a-cron-secret-of-at-least-thirty-two-characters'
    process.env.META_SYSTEM_USER_TOKEN = 'SYS'
    expect((await GET(new Request('https://erp.example/api/lead-sync'))).status).toBe(401)
    delete process.env.CRON_SECRET
    expect((await GET(new Request('https://erp.example/api/lead-sync'))).status).toBe(503)
    delete process.env.META_SYSTEM_USER_TOKEN
    expect(admin.from).not.toHaveBeenCalled()
  })
})

describe('sweepPages', () => {
  it('asks every Page at once, and one that fails leaves the others', async () => {
    const { sweepPages } = await import('./meta-sweep')
    let going = 0, most = 0
    const slow = vi.spyOn(globalThis, 'fetch').mockImplementation(async u => {
      most = Math.max(most, ++going)
      await new Promise(r => setTimeout(r, 5))
      going--
      return String(u).includes('/222/') ? new Response('{}', { status: 500 }) : Response.json({ data: [] })
    })
    const client = {
      from: () => ({ select: () => ({ not: () => ({ is: async () => ({ data: [{ fb_page_id: '111', ig_account_id: '999' }, { fb_page_id: '222', ig_account_id: null }], error: null }) }) }) }),
      rpc: async () => ({ data: [], error: null }),
    } as unknown as SupabaseClient
    const r = await sweepPages(client, 'token')
    slow.mockRestore()
    expect(r.map(x => [x.pageId, x.channel])).toEqual([['111', 'messenger'], ['111', 'instagram']])
    expect(most).toBe(3)
  })

  // 2 January 2027: with Meta's token gone every Page was left out, and the job said "ok".
  it('tells whoever asks when not one Page could be gone through, and of a chat the database would not keep', async () => {
    const { sweepPages } = await import('./meta-sweep')
    for (const way of ['warn', 'error'] as const) vi.spyOn(console, way).mockImplementation(() => undefined)
    const heard = async (meta: (url: string) => Response, rpc: (fn: string) => unknown = () => ({ data: [], error: null }), pages = ['111', '222']) => {
      vi.spyOn(globalThis, 'fetch').mockImplementation(async u => meta(String(u)))
      const wrong: unknown[] = []
      const client = {
        from: () => ({ select: () => ({ not: () => ({ is: async () => ({ data: pages.map(fb_page_id => ({ fb_page_id, ig_account_id: null })), error: null }) }) }) }),
        rpc: async (fn: string) => rpc(fn),
      } as unknown as SupabaseClient
      await sweepPages(client, 'token', undefined, e => wrong.push(e))
      return wrong
    }
    const down = () => new Response('{}', { status: 500 }), up = () => Response.json({ data: [] })
    expect(await heard(down)).toEqual(['no-answer'])
    expect(await heard(u => (u.includes('/222/') ? down() : up()))).toEqual([])
    expect(await heard(down, undefined, [])).toEqual([])
    const no = { code: '57014', message: 'canceling statement' }
    expect(await heard(up, fn => (fn === 'lead_sync_check' ? { data: null, error: no } : { data: [], error: null }))).toMatchObject([{ message: 'lead_sync_check: canceling statement', cause: no }])
    const chat = (u: string) => Response.json({ data: u.includes('/conversations') ? [conv('t1', '7001', '2026-12-14T14:53:43+0000')] : [{ id: 'm1', from: { id: '7001' }, created_time: '2026-12-14T14:53:42+0000', message: 'Hi' }] })
    expect(await heard(chat, fn => (fn === 'lead_sync_check' ? { data: ['7001'], error: null } : fn === 'lead_sync_chat' ? { data: null, error: no } : { data: [], error: null }), ['111'])).toEqual([no])
    expect(await heard(up, fn => (fn === 'lead_sync_unread' ? { data: null, error: no } : { data: [], error: null }), ['111'])).toEqual([no])
    // Listed, and not one of them opened: three and more, for one chat Meta will not open is asked for at every run.
    const shut = (n: number) => heard(u => (u.includes('/conversations') ? Response.json({ data: Array.from({ length: n }, (_, i) => conv(`t${i}`, `700${i}`, '2026-12-14T14:53:43+0000')) }) : down()),
      fn => ({ data: fn === 'lead_sync_check' ? Array.from({ length: n }, (_, i) => `700${i}`) : [], error: null }), ['111'])
    expect([await shut(2), await shut(3)]).toEqual([[], ['no-answer']])
    vi.restoreAllMocks()
  })
})
