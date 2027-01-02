import type { SupabaseClient } from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '@/types'
import { hidePrivate } from '../hide'
import { asAgent } from '../session'
import { opensFor, readInput } from '../tool'
import { LEADS } from './leads'

vi.mock('server-only', () => ({}))

/** Lead View's tools over a small inbox (2026-12-26), at 10:00 on Saturday 26 December 2026: what the tools add to the pages' own models. */
const brand = (id: string, name: string) => ({ id, name, tone: 'ink', fbPageId: null, igAccountId: null, handoffMode: 'rotate', sortOrder: 1, sales: [] })
const chat = (id: string, name: string, over: object = {}) => ({
  id, name, brandId: 'b1', outletId: 'o2', channel: 'messenger', isTest: false, sourceAd: '', phone: null as string | null, phoneState: 'none', phoneAt: null, interest: '', budget: '', showroom: '', preferredTime: '', note: '',
  handedSalesId: null, handedSalesName: null, handedAt: null, handedByName: null, appt: 'unknown', shown: 'unknown', lastAt: '2026-12-25T02:00:00Z', lastDir: 'in', lastText: 'How much?', createdAt: '2026-12-25T02:00:00Z',
  flowState: 'none', adId: null, unread: 0, pageId: 'page-1', psid: 'psid-1', labels: [], ...over,
})
const AH_KOW = chat('00000000-0000-4000-8000-00000000000a', 'Tan Ah Kow', { phone: '0123384721', phoneState: 'detected', unread: 2, lastAt: '2026-12-24T02:00:00Z' })
const INBOX = [
  chat('c1', 'Answered', { lastDir: 'out' }), chat('c2', 'Siti', { brandId: 'b3', outletId: 'o3' }), chat('c3', 'Handed', { unread: 1, handedAt: '2026-12-25T03:00:00Z' }),
  chat('c4', 'Blocked', { unread: 1, blockedAt: '2026-12-25T03:00:00Z' }), chat('c5', 'A test', { unread: 1, isTest: true }), AH_KOW,
]
const flow = (id: string, name: string, steps: object[]) => ({ id, name, steps, brandId: null, triggerKind: 'first', triggerValue: '', active: false, sortOrder: 1, updatedAt: '2026-12-23T02:00:00Z', started: 3, phones: 1 })
const change = (id: number, table: string, op: string, newRow: object | null, oldRow: object | null, changed: string[] | null) => ({
  id, occurred_at: '2026-12-24T02:00:00Z', actor_id: 'u', actor_name: 'Kai Yee', actor_source: 'app', table_name: table, row_key: String(id), op, old_row: oldRow, new_row: newRow, changed, masked: [], txid: id,
})

const ANSWERS: Record<string, unknown> = {
  lead_config: { today: '2026-12-26', brands: [brand('b1', '2990s'), brand('b2', '2990s mini'), brand('b3', 'Carress')], waiting: 9, unhanded: 4 },
  lead_outlets: [{ id: 'o1', brandId: 'b1', name: '2990s Kelana Jaya' }, { id: 'o2', brandId: 'b1', name: '2990s Petaling Jaya' }, { id: 'o3', brandId: 'b3', name: 'Carress Kelana Jaya' }],
  lead_inbox: INBOX, lead_my_unread_marks: [], lead_leads: INBOX, lead_list: INBOX, lead_flows: [flow('t1', 'Christmas', [
    { id: 's1', kind: 'question', name: 'Welcome', text: 'Hi {name}!', buttons: [{ label: 'Showroom', next: 's2' }, { label: 'Talk to us', next: '' }] }, { id: 's2', kind: 'phone', name: '', text: 'Your number?', next: '' },
  ]), flow('t2', 'Day 3', [])],
  lead_reply_rules: { ads: [{ id: 'r', adId: '120', when: 'any', reply: 't1' }], pages: [] }, lead_ads: [{ adId: '120', name: '', headline: 'Buy 1 free 1', outletId: 'o3', conversations: 5 }], lead_pages: [],
  lead_follow_up_settings: [{ brandId: 'b3', on: true, steps: [{ day: 3, time: '12:30', flowId: 't2' }], sent: 8, replied: 1, failed: 0, lastError: null }], lead_library: [],
  lead_info: { cats: [], cards: [] }, lead_leave: [],
  lead_business_hours: { week: [1, 2, 3, 4, 5, 6, 7].map(day => ({ day, on: day < 7, from: '09:00', to: '18:00' })), specials: [] },
  lead_insight_more: { replies: [{ brandId: 'b1', test: false, phone: true, by: 'cs', secs: 300, contactId: AH_KOW.id }], steps: [] },
  lead_rule_of: { source: 'page', when: 'open', open: true, reply: 'cs', templateName: null, adId: null, adName: null, headline: '', brand: '2990s', channel: 'messenger' },
  lead_inbox_more: ({ p_query }: { p_query: string }) => [AH_KOW, chat('c9', 'Tan Ah Kow', { brandId: 'b3', outletId: null })].filter(c => (/^\d/.test(p_query) ? c.phone?.includes(p_query) : true)),
  lead_thread: {
    contact: AH_KOW, events: [{ what: 'Came in from the ad Buy 1 free 1', by: 'System', at: '2026-12-24T01:00:00Z' }],
    messages: [
      { id: 1, direction: 'out', sender: 'page', byName: '', body: 'Tan replied to an ad.', delivery: 'sent', at: '2026-12-24T01:00:00Z' },
      { id: 2, direction: 'in', sender: 'customer', byName: '', body: '[Photo]', mediaUrl: 'https://scontent.fbcdn.net/secret', delivery: 'recorded', at: '2026-12-24T01:01:00Z' },
      { id: 3, direction: 'out', sender: 'cs', byName: 'Wei Lam', body: 'The door code is 4471', delivery: 'failed', error: 'Outside the window', at: '2026-12-24T01:02:00Z' },
    ],
  },
  audit_tables: [{ table_name: 'lead_reply_rules', label: 'Reply rules', area: 'leads', mode: 'full', label_columns: ['ad_id'], reason: '' }],
  audit_changes: [change(1, 'lead_reply_rules', 'INSERT', { ad_id: '120', at_when: 'any', reply: 't1' }, null, null)],
}
const overview = (days: number) => ({
  inquiries: [{ outletId: 'o2', n: 4 }], visits: [{ outletId: 'o2', source: 'facebook', n: 2 }], sales: [{ outletId: 'o2', source: 'facebook', orders: 1, amount: 2990 }],
  spend: [{ outletId: 'o2', funnel: 100, branding: 0 }], accounts: [{ accountId: '7', name: '2990s ads', outletId: 'o2', fetchedAt: '2026-12-10T01:58:00Z', days }],
})

let asked: Array<[string, Record<string, unknown>]> = [], answers = ANSWERS
const db = {
  rpc: async (fn: string, args: Record<string, unknown> = {}) => {
    asked.push([fn, args])
    const answer = answers[fn]
    return { data: typeof answer === 'function' ? answer(args) : answer ?? null, error: null }
  },
  from: (table: string) => ({ select: () => ({ in: async () => ({ data: answers[table], error: null }) }) }),
} as unknown as SupabaseClient

const TABS = ['inbox', 'leads', 'calendar', 'insight', 'campaigns', 'flows', 'rules', 'library', 'ai', 'corrections', 'info', 'hours', 'audit', 'settings'].map(t => `lead.${t}.view`)
const CS = { id: 'u', name: 'Wei Lam', email: '', role: 'staff', is_active: true, created_at: '', updated_at: '', permissions: ['leads'], actions: { 'leads.view': 'all' }, tabs: TABS } as unknown as User
async function ask(name: string, given: Record<string, unknown> = {}, user = CS): Promise<Record<string, unknown> & { rows: Array<Record<string, unknown>> }> {
  const tool = LEADS.find(t => t.name === name)!
  const ctx = { db, user, today: '2026-12-26', month: '2026-12', link: (path: string) => `https://portal.test${path}` }
  return hidePrivate(await asAgent({ db, user }, () => tool.run(readInput(tool, given) as never, ctx))) as never
}

beforeEach(() => {
  asked = []
  answers = ANSWERS
  vi.stubEnv('META_SYSTEM_USER_TOKEN', '')
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-26T02:00:00Z') })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs() })

describe('whose they are', () => {
  it('every one is Lead View’s, by its page’s own tab', () => {
    expect(LEADS.filter(t => !opensFor(t, { pages: null, user: CS }))).toEqual([])
    expect(LEADS.filter(t => opensFor(t, { pages: null, user: { ...CS, permissions: ['treasury'] } as unknown as User }))).toEqual([])
    expect(LEADS.filter(t => opensFor(t, { pages: ['lead.inbox'], user: CS })).map(t => t.name)).toEqual(['lead_waiting_for_reply', 'lead_conversation'])
  })

  it('and a part with a page of its own stays with whoever that page opens for', async () => {
    const only = (tab: string) => ({ ...CS, tabs: [`lead.${tab}.view`] }) as User
    expect(await ask('lead_general_info', {}, only('hours'))).toMatchObject({ working_hours: { Monday: '9:00 AM – 6:00 PM', Sunday: 'Closed' } })
    expect(asked.map(([fn]) => fn)).not.toContain('lead_info')
    const templates = await ask('lead_automation', {}, only('flows'))
    expect(templates).toHaveProperty('templates')
    expect(templates).not.toHaveProperty('by_ad')
    expect(templates).not.toHaveProperty('follow_up')
  })
})

describe('who is waiting for a reply', () => {
  it('is whoever wrote last and was neither answered, handed over nor blocked, the longest wait first', async () => {
    const out = await ask('lead_waiting_for_reply')
    expect(out).toMatchObject({ waiting: 1, seen_not_answered: 1, longest_wait: '2 d 0 h', at_any_age: { customer_wrote_last_and_not_handed_over: 9 } })
    expect(out.rows.map(r => [r.customer, r.state, r.waited, r.time_left_to_reply])).toEqual([['Tan Ah Kow', 'Waiting', '2 d 0 h', '5d 0h left'], ['Siti', 'Seen', '1 d 0 h', '6d 0h left']])
    expect(JSON.stringify(out)).not.toMatch(/psid|page-1/)
  })

  it('counts a chat this person marked unread as waiting, as their Inbox does', async () => {
    answers = { ...ANSWERS, lead_my_unread_marks: ['c2'] }
    expect(await ask('lead_waiting_for_reply', { state: 'waiting' })).toMatchObject({ waiting: 2, seen_not_answered: 0 })
  })

  it('reads past the Inbox’s newest 500 only when the days asked for go further back', async () => {
    const many = (lastAt: string) => Array.from({ length: 500 }, (_, i) => chat(`m${i}`, 'Many', { lastDir: 'out', lastAt }))
    answers = { ...ANSWERS, lead_inbox: many('2026-12-10T02:00:00Z') }
    await ask('lead_waiting_for_reply')
    expect(asked.filter(([fn]) => fn === 'lead_inbox_more')).toEqual([])
    answers = { ...ANSWERS, lead_inbox: many('2026-12-25T02:00:00Z') }
    await ask('lead_waiting_for_reply')
    expect(asked.filter(([fn]) => fn === 'lead_inbox_more')).toEqual([['lead_inbox_more', { p_query: '', p_before: '2026-12-25T02:00:00Z' }]])
  })
})

describe('a brand or an outlet by name', () => {
  const leads = async (branch: string) => (await ask('lead_customers', { branch })).leads
  it('is found however it is written, the brand before its outlets', async () => {
    expect([await leads("2990's"), await leads('Carres'), await leads('petaling'), await leads('2990s mini'), await leads('none')]).toEqual([4, 1, 4, 0, 0])
  })

  it('is asked back when two carry it, or none does', async () => {
    await expect(leads('Kelana Jaya')).rejects.toThrow('Which Kelana Jaya: 2990s Kelana Jaya, Carress Kelana Jaya?')
    await expect(leads('Johor')).rejects.toThrow('The brands: 2990s, 2990s mini, Carress. The outlets: 2990s Kelana Jaya')
  })
})

describe('the leads of some days', () => {
  it('say when the page’s function handed no more than its most', async () => {
    expect(await ask('lead_customers')).not.toHaveProperty('note')
    answers = { ...ANSWERS, lead_leads: Array.from({ length: 5000 }, (_, i) => chat(`m${i}`, 'Many')) }
    expect((await ask('lead_customers')).note).toContain('5,000')
  })

  it('are three months’ at most, each lead’s card being read', async () => {
    await expect(ask('lead_customers', { period: 'this_year' })).rejects.toThrow('Three months at most')
    expect(asked).toEqual([])
  })
})

describe('one conversation', () => {
  it('is found by a phone number however it is typed, its photos named, its codes kept', async () => {
    const out = await ask('lead_conversation', { customer: '+60 12-338 4721' })
    expect(asked).toContainEqual(['lead_inbox_more', { p_query: '0123384721', p_before: '9999-12-31T00:00:00Z' }])
    expect(out).toMatchObject({ phone: '012-338 4721', outlet: '2990s Petaling Jaya', messages_in_all: 3, answering_now: 'Customer Service answers this chat now' })
    expect(out.messages).toEqual([
      { at: '2026-12-24 09:00', from: 'Messenger\'s note', words: 'Tan replied to an ad' }, { at: '2026-12-24 09:01', from: 'Tan Ah Kow', words: '[Photo]' },
      { at: '2026-12-24 09:02', from: 'CS · Wei Lam', words: 'The door code is [hidden]', not_delivered: 'Outside the window' },
    ])
    expect(JSON.stringify(out)).not.toMatch(/fbcdn|psid/)
  })

  it('a voice message comes with what was heard, its figures and doubtful words with (?), what a person put right with (checked) (2027-01-02)', async () => {
    const note = (id: number, direction: string, voice: unknown) => ({ id, direction, sender: direction === 'in' ? 'customer' : 'page', byName: '', body: '[Voice message]', mediaPath: `chat/x/${id}.mp4`, mediaMime: 'video/mp4', delivery: 'sent', at: `2026-12-24T01:0${id}:00Z`, voice })
    answers = { ...ANSWERS, lead_thread: { ...(ANSWERS.lead_thread as object), messages: [note(1, 'in', { label: 'ok', words: 'a ⟦grey⟧ one, 3,000' }), note(2, 'out', { label: 'unclear', words: '⟦hm⟧' }), note(3, 'in', null), note(4, 'in', { label: 'ok', words: '6 feet, 3,000', heard: '9 feet, 3,000' })] } }
    const out = await ask('lead_conversation', { customer: '+60 12-338 4721' })
    expect((out.messages as Array<{ words: string }>).map(m => m.words)).toEqual(['[Voice message] a grey(?) one, 3,000(?)', '[Voice message] hard to hear: hm(?)', '[Voice message]', '[Voice message] 6 feet(checked), 3,000(?)'])
  })

  it('is asked back when two people share the name', async () => {
    await expect(ask('lead_conversation', { customer: 'tan ah kow' })).rejects.toThrow(`2 enquiries match tan ah kow. Give the id of one: Tan Ah Kow 012-338 4721 at 2990s Petaling Jaya, last wrote 2026-12-24 (id ${AH_KOW.id}); Tan Ah Kow at Carress · no outlet`)
  })
})

describe('the showrooms’ visits', () => {
  // 1 Jan 2027, the owner: "都要读得到快选、打的字 … 现在 Remarks 和原因合起来只给 160 个字，不够就加长".
  it('say why, pressed and in words, apart from the remarks and from what was said before', async () => {
    const long = '要量尺寸。'.repeat(90)
    const visit = { id: 'v1', outletId: 'o2', visitOn: '2026-12-20', name: 'Mdm Lee', phone: '0171234567', salesPerson: 'Ben', brand: '2990s', source: 'facebook', products: 'Bed', remarks: 'Came with her son', priceOffered: null, status: 'close_sales', purchaseOn: '2026-12-26',
      orderNo: 'SO-1', items: 'Bed', sales: 2990, repeat: false, purchaseReason: long, purchaseRemarks: '', whys: [{ status: 'close_sales', picks: ['优惠', '款式喜欢'], said: long }, { status: 'follow_up', on: '2026-12-20', picks: ['价钱'], said: '要问家人', voice: 7, path: 'a.m4a', heard: '太太要看' }], contactId: null, createdBy: '', updatedBy: '', updatedAt: '' }
    answers = { ...ANSWERS, lead_visits: [visit, { ...visit, id: 'v2', name: 'N/A', status: 'not_buying', purchaseOn: null, sales: null, purchaseReason: '', whys: [] }] }
    const { rows } = await ask('lead_showroom_visits')
    expect(rows[0]).toMatchObject({ why: ['优惠', '款式喜欢'], why_in_their_words: long, why_before: [{ status: 'Follow up', on: '2026-12-20', why: ['价钱'], in_their_words: '要问家人', recording: '0:07', ai_heard: '太太要看' }], remarks: 'Came with her son' })
    for (const k of ['why', 'why_in_their_words', 'why_recording', 'why_ai_heard', 'why_before']) expect(rows[1]).not.toHaveProperty(k)
    expect(JSON.stringify(rows)).not.toContain('.m4a') // what was said, never where it lies
    expect((await ask('lead_showroom_visits', { search: '要问家人' })).rows.map(r => r.id)).toEqual(['v1'])
  })
})

describe('the Calendar', () => {
  const week = [1, 2, 3, 4, 5, 6, 7].map(day => ({ day, on: day !== 1, from: '11:00', to: '21:00' }))
  const shop = (id: string, name: string) => ({ id, name, taking: true, week, specials: [], minutes: 60, places: 5, days: 14, address: '51, Jln Utara', mapUrl: '', outletIds: ['o2'], brandIds: ['b1'], taken: {} })
  const visit = (id: string, start: string, over: object = {}) => ({ id, shop: 'PJ', shopName: '2990s PJ', start, minutes: 60, contactId: 'c1', brandId: 'b1', name: 'Mdm Lee', phone: '0123384721', people: 3, kinds: ['Sofa'], products: 'Sellat', note: 'cats', by: 'ai', byName: '', state: 'booked', log: [], createdAt: '2026-12-24T02:00:00Z', ...over })

  it('counts who came, who did not and who nobody has spoken of, and says who booked them', async () => {
    answers = { ...ANSWERS, lead_booking_places: [shop('PJ', '2990s PJ'), shop('CKJ', 'Carress Kelana Jaya')], lead_calendar: [
      visit('1', '2026-12-26T01:00:00Z', { state: 'came' }), visit('2', '2026-12-25T06:00:00Z', { by: 'cs', byName: 'Wei Lam' }), visit('3', '2026-12-27T06:00:00Z', { people: null }), visit('4', '2026-12-27T06:00:00Z', { shop: 'CKJ', shopName: 'Carress Kelana Jaya' })] }
    const r = await ask('lead_showroom_calendar', { showroom: '2990s', from: '2026-12-25' })
    expect(r).toMatchObject({ days: { from: '2026-12-25', to: '2027-01-08' }, booked: 3, came: 1, no_show: 0, nobody_has_said_yet: 1, still_to_come: 1, showrooms: [{ showroom: '2990s PJ', open: ['closed', ...Array(6).fill('11:00–21:00')] }] })
    expect(r.rows.map(x => [x.when, x.stands, x.booked_by])).toEqual([['2026-12-26 09:00', 'Came', 'AI'], ['2026-12-25 14:00', 'Nobody has said yet', 'Customer Service · Wei Lam'], ['2026-12-27 14:00', 'Booked', 'AI']])
    expect(r.rows[2]).not.toHaveProperty('people')
    expect(asked.find(([fn]) => fn === 'lead_calendar')?.[1]).toEqual({ p_from: '2026-12-25', p_to: '2027-01-08' })
    await expect(ask('lead_showroom_calendar', { showroom: 'Ipoh' })).rejects.toThrow('No showroom by that name')
    await expect(ask('lead_showroom_calendar', { from: '2026-12-01', to: '2027-03-01' })).rejects.toThrow('62 days')
  })
})

describe('Insight', () => {
  it('divides by the ad spend only when every day of it was read from Meta', async () => {
    answers = { ...ANSWERS, lead_overview: overview(26) }
    expect(await ask('lead_insight')).toMatchObject({ by_outlet: [{ outlet: '2990s Petaling Jaya', enquiries: 4, orders: 1, ad_spend: 108, cost_per_lead: 27 }], first_reply_from_lead_view: { by: [{ who: 'Person', chats: 1, middle_reply_time: '5 min' }] } })
    answers = { ...ANSWERS, lead_overview: overview(10) }
    const part = await ask('lead_insight')
    expect((part.by_outlet as object[])[0]).not.toHaveProperty('cost_per_lead')
    expect(part.ad_spend_read).toMatchObject({ days_read: 10, days_in_period: 26, last_read_from_meta: '2026-12-10 09:58' })
  })

  it('reads no lead’s card for more than three months', async () => {
    answers = { ...ANSWERS, lead_overview: overview(360) }
    expect(await ask('lead_insight', { period: 'this_year' })).not.toHaveProperty('chats')
    expect(asked.map(([fn]) => fn)).toEqual(expect.not.arrayContaining(['lead_list', 'lead_insight_more']))
  })
})

describe('what answers by itself', () => {
  it('names a template that only a follow-up sends as used, and says where each button leads', async () => {
    const { templates } = await ask('lead_automation') as unknown as { templates: Array<Record<string, unknown>> }
    expect(templates.map(t => t.used_by)).toEqual(['Buy 1 free 1 ad', 'Carress\'s follow-up on day 3'])
    expect(await ask('lead_automation', { template: 'christ' })).toMatchObject({ steps: [{ step: 'Welcome', options: ['Showroom → step 2', 'Talk to us → the end'] }, { step: 'step 2', then: 'the end' }] })
  })

  it('tells a changed rule by its ad and its template, not by their numbers', async () => {
    expect((await ask('lead_history')).rows).toEqual([{ at: '2026-12-24 10:00', by: 'Kai Yee', section: 'Reply rules', action: 'Added', change: 'Buy 1 free 1 · any time → Christmas' }])
  })
})
