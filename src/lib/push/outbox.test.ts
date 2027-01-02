import { createHmac } from 'node:crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
// The server's public key, as a pair with the test's private key below (RFC 8291's example pair).
vi.mock('./config', () => ({
  VAPID_PUBLIC_KEY: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  VAPID_SUBJECT: 'https://venture.example',
}))
import { flushPush, outboxSecret, pushMessageOf } from './outbox'
import { crmPushFromRow, meOpenTarget, noticeTag, noticeUrl, noticesFromRow, openTarget, pushUrl, talkFromPush } from './notices'

// RFC 8291's example keys stand in for the server's (any valid P-256 pair will do).
const PRIVATE = 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'
const DEVICE = { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' }

afterEach(() => {
  delete process.env.VAPID_PRIVATE_KEY
})

describe('the outbox’s secret', () => {
  it('is the HMAC of the private key the key generator wrote the hash of', async () => {
    expect(await outboxSecret(PRIVATE)).toBe(createHmac('sha256', Buffer.from(PRIVATE, 'base64url')).update('push-outbox').digest('base64url'))
  })
})

function fakeDb(due: unknown[]) {
  const calls: Array<{ fn: string; args: Record<string, unknown> }> = []
  let served = false
  return {
    calls,
    client: {
      rpc: async (fn: string, args: Record<string, unknown>) => {
        calls.push({ fn, args })
        if (fn === 'push_outbox_take') {
          const data = served ? [] : due
          served = true
          return { data, error: null }
        }
        return { data: null, error: null }
      },
    },
  }
}

describe('pushing what is due', () => {
  it('does nothing without the private key', async () => {
    const db = fakeDb([])
    expect(await flushPush({ client: db.client as never })).toBeNull()
    expect(db.calls).toEqual([])
  })

  it('sends each notice to each device, opens it in that device’s app, and says what happened', async () => {
    process.env.VAPID_PRIVATE_KEY = PRIVATE
    const db = fakeDb([
      { id: 'n1', title: 'Grace Lim booked a room for you', body: 'Interview · Meeting Room 1', refKind: 'booking', refId: 'b1',
        subs: [{ endpoint: 'https://fcm.googleapis.com/a', ...DEVICE, app: 'revenue' }, { endpoint: 'https://web.push.apple.com/b', ...DEVICE, app: 'hr' }] },
      { id: 'n2', title: 'New claim · Kar Jun', body: 'Travel', refKind: 'member_request', refId: 'r9',
        subs: [{ endpoint: 'https://fcm.googleapis.com/gone', ...DEVICE, app: 'hr' }] },
      { id: 'n3', title: 'Later', body: '', refKind: 'hiring_request', refId: 'HR-301',
        subs: [{ endpoint: 'https://fcm.googleapis.com/busy', ...DEVICE, app: 'hr' }] },
    ])
    const sentTo: string[] = []
    const fetcher = vi.fn(async (url: string) => {
      sentTo.push(url)
      return new Response(null, { status: url.endsWith('/gone') ? 410 : url.endsWith('/busy') ? 429 : 201 })
    })
    expect(await flushPush({ client: db.client as never, fetcher: fetcher as never })).toEqual({ sent: 2, gone: 1 })
    expect(sentTo.sort()).toEqual(['https://fcm.googleapis.com/a', 'https://fcm.googleapis.com/busy', 'https://fcm.googleapis.com/gone', 'https://web.push.apple.com/b'])
    const done = db.calls.find(c => c.fn === 'push_outbox_done')!
    expect(done.args.p_secret).toBe(await outboxSecret(PRIVATE))
    expect((done.args.p_sent as string[]).sort()).toEqual(['n1', 'n2'])
    expect(done.args.p_gone).toEqual(['https://fcm.googleapis.com/gone'])
  })

  // 2026-10-16: the user's iPhone got nothing, and nothing said what Apple answered — the notice counted as sent
  // because the Android took it. A push service's refusal is said in the server's log, by host and its own words.
  it('says what a push service refused, even when another device took the notice', async () => {
    process.env.VAPID_PRIVATE_KEY = PRIVATE
    const db = fakeDb([
      { id: 'n1', title: 'Principal added you to a meeting', body: '', refKind: 'booking', refId: 'b1',
        subs: [{ endpoint: 'https://fcm.googleapis.com/a', ...DEVICE, app: 'hr' }, { endpoint: 'https://web.push.apple.com/secret-token', ...DEVICE, app: 'hr' }] },
    ])
    const fetcher = vi.fn(async (url: string) => url.includes('apple')
      ? new Response('{"reason":"BadJwtToken"}', { status: 403 })
      : new Response(null, { status: 201 }))
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await flushPush({ client: db.client as never, fetcher: fetcher as never })).toEqual({ sent: 1, gone: 0 })
    expect(log).toHaveBeenCalledWith('[push] refused', JSON.stringify({ host: 'web.push.apple.com', status: 403, reason: '{"reason":"BadJwtToken"}' }))
    // The host only — never the device's own address.
    expect(JSON.stringify(log.mock.calls)).not.toContain('secret-token')
    log.mockRestore()
  })

  it('never throws into the work that called it', async () => {
    process.env.VAPID_PRIVATE_KEY = PRIVATE
    const client = { rpc: async () => { throw new Error('network') } }
    expect(await flushPush({ client: client as never })).toBeNull()
  })

  // 2 January 2027: with nobody's phone reached, or the outbox not read, the job said "ok". Now it hears what was wrong.
  describe('says what was wrong to whoever asks', () => {
    const phone = (n: number) => ({ id: `n${n}`, title: 'A', body: '', refKind: 'booking', refId: 'b', subs: [{ endpoint: `https://fcm.googleapis.com/${n}`, ...DEVICE, app: 'hr' }] })
    const heard = async (client: unknown, status: (url: string) => number = () => 201) => {
      process.env.VAPID_PRIVATE_KEY = PRIVATE
      vi.spyOn(console, 'error').mockImplementation(() => undefined)
      const wrong: unknown[] = []
      await flushPush({ client: client as never, fetcher: (async (url: string) => new Response(null, { status: status(url) })) as never, wrong: e => wrong.push(e) })
      vi.restoreAllMocks()
      return wrong
    }

    it('the database’s no, at either end, and what was thrown', async () => {
      const no = { code: 'PGRST003' }
      expect(await heard({ rpc: async () => ({ data: null, error: no }) })).toEqual([no])
      const db = fakeDb([phone(1)])
      expect(await heard({ rpc: async (fn: string, args: never) => (fn === 'push_outbox_done' ? { data: null, error: no } : db.client.rpc(fn, args)) })).toEqual([no])
      const thrown = new Error('network')
      expect(await heard({ rpc: async () => { throw thrown } })).toEqual([thrown])
    })

    it('how many phones took something and how many refused: those that are gone are neither, and where nothing was due there is no number', async () => {
      const count = async (due: unknown[], status: (url: string) => number) => {
        process.env.VAPID_PRIVATE_KEY = PRIVATE
        vi.spyOn(console, 'error').mockImplementation(() => undefined)
        const phones = vi.fn()
        await flushPush({ client: fakeDb(due).client as never, fetcher: (async (url: string) => new Response(null, { status: status(url) })) as never, phones })
        vi.restoreAllMocks()
        return phones.mock.calls
      }
      const three = [phone(1), phone(2), phone(3)]
      expect(await count(three, () => 403)).toEqual([[0, 3]])
      expect(await count(three, url => (url.endsWith('/3') ? 201 : 403))).toEqual([[1, 2]])
      expect(await count(three, () => 410)).toEqual([])
      expect(await count([], () => 201)).toEqual([])
    })
  })
})

describe('a notice', () => {
  it('opens where the phone’s app shows it', () => {
    expect(noticeUrl({ refKind: 'booking', refId: 'b1' }, 'hr')).toBe('/hr-app?open=booking:b1')
    expect(noticeUrl({ refKind: 'hiring_request', refId: 'HR-301' }, 'hr')).toBe('/hr-app?open=hire:HR-301')
    expect(noticeUrl({ refKind: 'member_request', refId: 'r9' }, 'hr')).toBe('/hr-app?open=req:r9')
    expect(noticeUrl({ refKind: 'booking', refId: 'b1' }, 'revenue')).toBe('/member?page=account&view=rooms')
    expect(noticeUrl({ refKind: 'hiring_request', refId: 'HR-301' }, 'revenue')).toBe('/member?bell=1')
    // A memo names its page as well (2026-10-17): the app's first drawing is Profile › Memos with the memo, not Today.
    expect(noticeUrl({ refKind: 'memo', refId: 'm 1' }, 'revenue')).toBe('/member?page=account&view=memos&memo=m%201')
    expect(noticeUrl({ refKind: 'memo', refId: 'm1' }, 'hr')).toBe('/hr-app?open=memo:m1')
    expect(noticeUrl({ refKind: 'it_request', refId: 'it 1' }, 'hr')).toBe('/?open=it:it%201')
    expect(noticeUrl({ refKind: 'it_request', refId: 'it1' }, 'revenue')).toBe('/member?page=account&view=it&it=it1')
    expect(openTarget('it:it1')).toEqual({ k: 'it', id: 'it1' })
    // A share request (2026-10-21): the Revenue app's, whichever app the phone signed up in — the request over Today.
    expect(noticeUrl({ refKind: 'share_request', refId: 's 1' }, 'revenue')).toBe('/member?share=s%201')
    // A payment request (2026-10-29, the claim process's PR ③): the Claim page, its drawer open, from either app.
    expect(noticeUrl({ refKind: 'payment_request', refId: 'p 1' }, 'hr')).toBe('/claims?open=p%201')
    expect(noticeUrl({ refKind: 'payment_request', refId: 'p1' }, 'revenue')).toBe('/claims?open=p1')
    expect(noticesFromRow({ unread: 1, items: [{ id: 'n', kind: 'claims', title: 'A claim to approve — CHIN YEE RU', body: '', refKind: 'payment_request', refId: 'p1', at: 'x', read: false }] }).items)
      .toHaveLength(1)
    expect(noticeUrl({ refKind: 'share_request', refId: 's1' }, 'hr')).toBe('/member?share=s1')
    // A product published (2026-12-27): its own page, whichever company's; anything else, the list.
    const model = '0f0e0d0c-0000-4000-8000-000000000001'
    expect(['2990:' + model, 'CAR:' + model, '2990:x&y'].map(refId => noticeUrl({ refKind: 'mkt_product', refId }, 'hr'))).toEqual([`/marketing/product?brand=2990&model=${model}`, `/marketing/product?brand=carres&model=${model}`, '/marketing/product'])
    // A Not my order request HR answered (2026-11-14): the Revenue app's, its request open, from either app — and the bells
    // read the notice.
    expect(noticeUrl({ refKind: 'not_mine_request', refId: 'n 1' }, 'revenue')).toBe('/member?notmine=n%201')
    expect(noticeUrl({ refKind: 'not_mine_request', refId: 'n1' }, 'hr')).toBe('/member?notmine=n1')
    expect(noticesFromRow({ unread: 1, items: [{ id: 'n', kind: 'share', title: 'HC-SO-2611-044 · not counted', body: '', refKind: 'not_mine_request', refId: 'n1', at: 'x', read: false }] }).items)
      .toHaveLength(1)
    // A bill whose commission a Revenue Director adjusted (2026-11-27): the Revenue app's My sales orders, the bill open,
    // from either app — and the bells read the notice.
    expect(noticeUrl({ refKind: 'comm_ratio', refId: 'o 1' }, 'revenue')).toBe('/member?page=insight&view=bills&so=o%201')
    expect(noticeUrl({ refKind: 'comm_ratio', refId: 'o1' }, 'hr')).toBe('/member?page=insight&view=bills&so=o1')
    expect(noticesFromRow({ unread: 1, items: [{ id: 'n', kind: 'share', title: "KRIS set HC-SO-2611-006's commission to 75%", body: '', refKind: 'comm_ratio', refId: 'o1', at: 'x', read: false }] }).items)
      .toHaveLength(1)
    // A share that took effect on its Accept (2026-11-07), to HR: Comm Cal's month, its Requests tab — nothing else.
    expect(noticeUrl({ refKind: 'share_taken', refId: 'fair/2026-11-01' }, 'hr')).toBe('/revenue/fair/2026-11-01?view=requests')
    expect(noticeUrl({ refKind: 'share_taken', refId: '//evil.example/x' }, 'hr')).toBe('/revenue')
    expect(noticeUrl({ refKind: 'share_taken', refId: 'fair/2026-11-07' }, 'revenue')).toBe('/revenue')
    expect(noticesFromRow({ unread: 1, items: [{ id: 'n', kind: 'share', title: 'HC-SO-2611-028 · shared', body: '', refKind: 'share_taken', refId: 'fair/2026-11-01', at: 'x', read: false }] }).items)
      .toHaveLength(1)
    // Today › Remind all (2026-10-15): the app's front page, either app.
    expect(noticeUrl({ refKind: 'att_today', refId: '2026-11-02' }, 'hr')).toBe('/hr-app')
    expect(noticeUrl({ refKind: 'att_today', refId: '2026-11-02' }, 'revenue')).toBe('/member')
    expect(openTarget('hire:HR-301')).toEqual({ k: 'hire', id: 'HR-301' })
    expect(openTarget('nope:1')).toBeNull()
  })

  it('about one’s own request, decided (2026-10-17): Me on that request — through the start, which knows the face', () => {
    expect(noticeUrl({ refKind: 'att_request', refId: 'a1b2' }, 'hr')).toBe('/?open=me:a1b2')
    // The Revenue app has no Me: its front page.
    expect(noticeUrl({ refKind: 'att_request', refId: 'a1b2' }, 'revenue')).toBe('/member')
    expect(openTarget('me:a1b2')).toEqual({ k: 'me', id: 'a1b2' })
    expect(meOpenTarget('?open=me:a1b2&x=1')).toBe('a1b2')
    expect(meOpenTarget('?open=hire:HR-301')).toBeNull()
    expect(meOpenTarget('')).toBeNull()
    // Never in a bell.
    expect(noticesFromRow({ unread: 0, items: [{ id: 'n', kind: 'attendance', title: 'T', refKind: 'att_request', refId: 'a1b2' }] }).items).toEqual([])
  })

  it('reads the database’s answer, keeping only well-formed notices', () => {
    expect(noticesFromRow({ unread: 2, items: [
      { id: 'n1', kind: 'rooms', title: 'T', body: 'B', refKind: 'booking', refId: 'b1', at: '2026-10-11T03:00:00Z', read: false },
      { id: 'n2', kind: 'nonsense', title: 'T', refKind: 'booking', refId: 'b1' },
    ] })).toEqual({ unread: 2, items: [{ id: 'n1', kind: 'rooms', title: 'T', body: 'B', refKind: 'booking', refId: 'b1', at: '2026-10-11T03:00:00Z', read: false }] })
    expect(noticesFromRow(null)).toEqual({ unread: 0, items: [] })
  })

  // A probation ending (2026-10-23, mig 20261024223000 — the user: "HR 手机 app 里的提醒和推送"): the person, in the HR app.
  it('about a probation ending: kept, and opens the person in the HR app whichever app the phone signed up in', () => {
    const row = { id: 'n3', kind: 'people', title: 'Probation ending · LI SEAN', body: 'Ends 31 Oct 2026 · in 8 days · HR', refKind: 'hr_staff', refId: 'st 1', at: '2026-10-23T02:00:00Z', read: false }
    expect(noticesFromRow({ unread: 1, items: [row] }).items).toEqual([row])
    expect(noticeUrl({ refKind: 'hr_staff', refId: 'st 1' }, 'hr')).toBe('/hr-app?open=person:st%201')
    expect(noticeUrl({ refKind: 'hr_staff', refId: 'st1' }, 'revenue')).toBe('/hr-app?open=person:st1')
    expect(openTarget('person:st1')).toEqual({ k: 'person', id: 'st1' })
    expect(noticeTag({ id: 'n3', refKind: 'hr_staff', refId: 'st1' })).toBe('n3')
  })
})

// The CRM tells a person's phone about their own chats (2026-10-14, mig 20261014030000): a customer's message, a new
// lead, a visit, a reminder, an invitation.
describe('a CRM notice', () => {
  const LEAD = {
    id: 'n9', kind: 'crm', title: 'New lead · Chrisss', body: '帅哥', refKind: 'crm_contact', refId: 'c1',
    data: { ch: 'whatsapp', name: 'Chrisss', line: 'New lead · 帅哥', at: '2026-10-14T00:08:00Z' },
  }

  it('goes at once — high urgency reaches a phone asleep — while the rest go as before', async () => {
    process.env.VAPID_PRIVATE_KEY = PRIVATE
    const db = fakeDb([
      { ...LEAD, subs: [{ endpoint: 'https://fcm.googleapis.com/crm', ...DEVICE, app: 'hr' }] },
      { id: 'n1', kind: 'rooms', title: 'Booked', body: '', refKind: 'booking', refId: 'b1', subs: [{ endpoint: 'https://fcm.googleapis.com/room', ...DEVICE, app: 'hr' }] },
    ])
    const urgency: Record<string, string> = {}
    const fetcher = vi.fn(async (url: string, init: RequestInit) => {
      urgency[url] = (init.headers as Record<string, string>).Urgency
      return new Response(null, { status: 201 })
    })
    expect(await flushPush({ client: db.client as never, fetcher: fetcher as never })).toEqual({ sent: 2, gone: 0 })
    expect(urgency).toEqual({ 'https://fcm.googleapis.com/crm': 'high', 'https://fcm.googleapis.com/room': 'normal' })
  })

  it('opens the chat in the Revenue app whichever app the phone signed up in, gathered under the chat’s tag', () => {
    const due = { ...LEAD, refKind: 'crm_contact' as const, crm: crmPushFromRow(LEAD.data) }
    const message = { title: 'New lead · Chrisss', body: '帅哥', url: '/member?page=account&view=crm&chat=c1', tag: 'crm:c1', id: 'n9',
      crm: { ch: 'whatsapp', name: 'Chrisss', line: 'New lead · 帅哥', at: '2026-10-14T00:08:00Z' } }
    expect(pushMessageOf(due, 'hr')).toEqual(message)
    expect(pushMessageOf(due, 'revenue')).toEqual(message)
  })

  it('an invitation opens the CRM’s notifications, each under its own tag', () => {
    expect(noticeUrl({ refKind: 'crm_invite', refId: 'i1' }, 'revenue')).toBe('/member?page=account&view=crm&crm=notifs')
    expect(noticeUrl({ refKind: 'crm_invite', refId: 'i1' }, 'hr')).toBe('/member?page=account&view=crm&crm=notifs')
    expect(noticeTag({ id: 'n7', refKind: 'crm_invite', refId: 'i1' })).toBe('n7')
    expect(noticeTag({ id: 'n8', refKind: 'booking', refId: 'b1' })).toBe('n8')
  })

  it('keeps only a well-formed picture and line; the rest of the bells’ notices carry none', () => {
    expect(crmPushFromRow({ ch: 'telegram', name: 'Mei', line: 'Hi', at: 'x' })).toEqual({ ch: null, name: 'Mei', line: 'Hi', at: 'x' })
    expect(crmPushFromRow({ ch: 'messenger', line: 'no name' })).toBeNull()
    expect(crmPushFromRow(null)).toBeNull()
    expect(pushMessageOf({ id: 'n1', title: 'T', body: 'B', refKind: 'booking', refId: 'b1', crm: null }, 'hr')).toEqual({ title: 'T', body: 'B', url: '/hr-app?open=booking:b1', tag: 'n1', id: 'n1' })
  })
})

// The Marketing app (2026-11-28): a Marketing task's push and a payment request's go through the one app's start, which
// opens them in the Marketing app on a phone for Marketing's view (lib/one-app.ts › mktOpenPlace) — the bells keep their
// own links.
describe('a Marketing push opens through the start', () => {
  it('sends a task and a payment request to the start, the rest where the bells go', () => {
    expect(pushUrl({ refKind: 'mkt_project', refId: 'TSK-CAR-2611-004' }, 'hr')).toBe('/?open=mkt:TSK-CAR-2611-004')
    expect(pushUrl({ refKind: 'payment_request', refId: 'p 1' }, 'hr')).toBe('/?open=claim:p%201')
    expect(pushUrl({ refKind: 'payment_request', refId: 'p1' }, 'revenue')).toBe('/?open=claim:p1')
    expect(pushUrl({ refKind: 'booking', refId: 'b1' }, 'hr')).toBe(noticeUrl({ refKind: 'booking', refId: 'b1' }, 'hr'))
    expect(pushUrl({ refKind: 'crm_contact', refId: 'c1' }, 'revenue')).toBe('/member?page=account&view=crm&chat=c1')
    // The bells' own links are unchanged.
    expect(noticeUrl({ refKind: 'mkt_project', refId: 'x1' }, 'hr')).toBe('/marketing/projects/x1')
    expect(pushMessageOf({ id: 'n2', title: 'Your turn', body: '', refKind: 'mkt_project', refId: 'x1', crm: null }, 'hr').url).toBe('/?open=mkt:x1')
  })
  // 2026-12-27: a comment, with its conversation; it may stand on a campaign or on minutes.
  it('a comment’s goes with its conversation, and its page is the one its ID is of', () => {
    const talk = '0b5f1c3e-0000-4000-8000-000000000001'
    expect([talkFromPush({ type: 'comment', thread: talk }), talkFromPush({ type: 'comment', thread: 'x' }), talkFromPush({ type: 'open', thread: talk }), talkFromPush(null)]).toEqual([talk, null, null, null])
    expect(pushMessageOf({ id: 'n3', title: 'Siti commented on Artwork', body: 'OK?', refKind: 'mkt_project', refId: 'CMP-CAR-2612-001', crm: null, talk }, 'hr').url).toBe(`/?open=mkt:CMP-CAR-2612-001&talk=${talk}`)
    expect(['CMP-CAR-2612-001', 'MIN-2612-004', 'TSK-CAR-2612-014-S1'].map(refId => noticeUrl({ refKind: 'mkt_project', refId }, 'hr')))
      .toEqual(['/marketing/campaigns/CMP-CAR-2612-001', '/marketing/meeting-minutes/MIN-2612-004', '/marketing/projects/TSK-CAR-2612-014-S1'])
  })
  // 2026-12-27 (V3 — TAGS): one's name in the team's chat has no page of its own but the chat.
  it('one’s name in the team’s chat goes to the chat', () => {
    const line = { refKind: 'mkt_project' as const, refId: 'chat' }
    expect([noticeUrl(line, 'hr'), pushUrl(line, 'hr')]).toEqual(['/marketing?chat=team', '/?open=mkt:chat'])
    expect([talkFromPush({ type: 'chat', say: 7, by: 'x', who: 'Mei' }), openTarget('mkt:chat')]).toEqual([null, { k: 'mkt', id: 'chat' }])
  })
  it('reads the start’s targets and the ones it hands the Marketing app', () => {
    expect(openTarget('mkt:TSK-CAR-2611-004')).toEqual({ k: 'mkt', id: 'TSK-CAR-2611-004' })
    expect(openTarget('claim:p1')).toEqual({ k: 'claim', id: 'p1' })
    expect(openTarget('task:x1')).toEqual({ k: 'task', id: 'x1' })
    expect(meOpenTarget('?open=task:x1')).toBeNull()
  })
})
