import type { SupabaseClient } from '@supabase/supabase-js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { User } from '@/types'
import { wordsOf } from '../card'
import { asPerson } from '../named'
import { readInput } from '../tool'
import { LEAD_CHANGES } from './leads'

vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))

/** Lead View's changes over one customer, at 10:00 on Saturday 26 December 2026: the page's own actions, down to what the database is asked. */
const AH_KOW = '00000000-0000-4000-8000-00000000000a'
const LABELS = [{ id: 'l1', name: 'Hot', tone: 'red', used: 3 }, { id: 'l2', name: 'Sofa', tone: 'blue', used: 1 }, { id: 'l3', name: 'Sofa bed', tone: 'grey', used: 0 }]
const lead = (over: object = {}) => ({
  id: AH_KOW, name: 'Tan Ah Kow', brandId: 'b1', outletId: 'o1', channel: 'messenger', isTest: false, sourceAd: '', phone: '0123384721' as string | null, phoneState: 'detected', phoneAt: null, interest: 'Sofa', budget: '',
  showroom: '', preferredTime: '', note: '', handedSalesId: null, handedSalesName: null, handedAt: null, handedByName: null, appt: 'unknown', shown: 'unknown', lastAt: '2026-12-26T01:00:00Z', lastDir: 'in', lastText: '',
  createdAt: '2026-12-25T02:00:00Z', labels: [LABELS[0]], assignedTo: null, assignedName: '', ...over,
})
const wrote = (at: string, direction = 'in') => ({ id: 1, direction, sender: 'customer', byName: '', body: 'How much?', delivery: 'recorded', at })
const VISIT = {
  id: '00000000-0000-4000-8000-0000000000f1', outletId: 'o1', visitOn: '2026-12-20', name: 'Mdm Lee', phone: '0171234567', salesPerson: 'Ben', brand: '2990s', source: 'facebook', products: 'Bed', remarks: '', priceOffered: 3500,
  status: 'follow_up', purchaseOn: null, orderNo: '', items: '', sales: null, repeat: false, purchaseReason: '', purchaseRemarks: '', whys: [] as object[], contactId: null, createdBy: '', updatedBy: '', updatedAt: '',
}

let asked: Array<[string, Record<string, unknown>]> = []
let now = lead(), messages = [wrote('2026-12-26T01:00:00Z')], answers: Record<string, unknown> = {}
const db = {
  rpc: async (fn: string, args: Record<string, unknown> = {}) => {
    asked.push([fn, args])
    const given: Record<string, unknown> = {
      lead_config: { today: '2026-12-26', brands: [{ id: 'b1', name: '2990s', sales: [{ id: 's1', name: 'Ben', phone: '0120001101', showroom: 'PJ', sortOrder: 1, week: 0 }, { id: 's2', name: 'Mei', phone: '0120001102', showroom: '', sortOrder: 2, week: 0 }] }], waiting: 0, unhanded: 0 },
      lead_outlets: [{ id: 'o1', brandId: 'b1', name: '2990s Petaling Jaya' }], lead_inbox_more: [now], lead_thread: { contact: now, messages, events: [] }, lead_labels: LABELS,
      lead_agents: [{ id: 'u1', name: 'Wei Lam' }, { id: 'u2', name: 'Siti' }], lead_visits: [VISIT], lead_save_visit: { ...VISIT, ...(args.p as object) }, ...answers,
    }
    return { data: given[fn] ?? null, error: null }
  },
} as unknown as SupabaseClient
const CS = { id: 'u1', name: 'Wei Lam', role: 'staff', is_active: true, permissions: ['leads'], actions: { 'leads.view': 'all', 'leads.create': 'all', 'leads.edit': 'all', 'leads.manage': 'all' } } as unknown as User

const of = (name: string) => LEAD_CHANGES.find(c => c.name === name)!
const as = <T>(work: (ctx: never) => Promise<T>) => asPerson({ user: CS, origin: 'https://portal.test' }, db, work as never) as Promise<T>
const settle = (name: string, given: object) => as(ctx => of(name).settle(readInput(of(name), given as never) as never, ctx))
const card = async (name: string, given: object) => { const s = await settle(name, given); return { s, words: wordsOf(await as(ctx => of(name).card(s as never, ctx))) } }
const run = (name: string, s: unknown) => { asked = []; return as(ctx => of(name).run(s as never, ctx)) }
const wroteTo = (fn: string) => asked.filter(([f]) => f === fn).map(([, args]) => args)

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-26T02:00:00Z'), toFake: ['Date'] })
  asked = []; now = lead(); messages = [wrote('2026-12-26T01:00:00Z')]; answers = {}
})
afterEach(() => vi.useRealTimers())

describe('a customer’s card', () => {
  it('saves what is new, a phone as the database keeps it, and shows what was', async () => {
    const { s, words } = await card('update_lead', { customer: 'tan ah kow', phone: '+60 17-888 9999', interest: 'Sofa', budget: 'RM 5k', visit_day: '2026-12-28' })
    expect(words).toBe('Save Tan Ah Kow’s details\nPhone: 012-338 4721 → 017-888 9999\nBudget: RM 5k\nVisit: Mon 28 Dec')
    expect(asked.some(([fn]) => fn.startsWith('lead_save'))).toBe(false)
    expect(await run('update_lead', s)).toEqual({ said: 'Saved on their card.', path: `/leads?c=${AH_KOW}` })
    expect(wroteTo('lead_save_card')).toEqual([{ p_contact: AH_KOW, p_fields: { phone: '0178889999', budget: 'RM 5k', preferredTime: '2026-12-28' } }])
  })

  it('is asked back when nothing is new, or too long to keep', async () => {
    await expect(settle('update_lead', { customer: AH_KOW, interest: 'Sofa' })).rejects.toThrow('Their card says that already.')
    await expect(settle('update_lead', { customer: AH_KOW, budget: 'x'.repeat(61) })).rejects.toThrow('Budget is 60 characters at most.')
    await expect(settle('update_lead', { customer: AH_KOW, phone: 'ask him' })).rejects.toThrow('phone is a phone number.')
  })

  it('is labelled with the labels there are: the whole list is sent, as the panel sends it', async () => {
    const { s, words } = await card('label_lead', { customer: AH_KOW, add: 'sofa', take_off: 'hot' })
    expect(words).toBe('Label Tan Ah Kow\nLabels: Hot → Sofa')
    await run('label_lead', s)
    expect(wroteTo('lead_set_labels')).toEqual([{ p_contact: AH_KOW, p_labels: ['l2'] }])
    await expect(settle('label_lead', { customer: AH_KOW, add: 'Hot' })).rejects.toThrow('They are labelled like that already.')
    await expect(settle('label_lead', { customer: AH_KOW, take_off: 'Sofa' })).rejects.toThrow('There is no label on them “Sofa”. There is: Hot.')
    await expect(settle('label_lead', { customer: AH_KOW })).rejects.toThrow('Name a label. There are: Hot, Sofa, Sofa bed.')
  })
})

describe('how far a lead has got', () => {
  it('moves once handed over; a sale is for a closed one', async () => {
    await expect(settle('set_lead_status', { customer: AH_KOW, status: 'came' })).rejects.toThrow('Hand the lead over first: hand_over_lead.')
    now = lead({ handedAt: '2026-12-25T03:00:00Z', handedSalesId: 's1', handedSalesName: 'Ben' })
    const { s, words } = await card('set_lead_status', { customer: AH_KOW, status: 'closed', sale: 'RM 4,990' })
    expect(words).toBe('Tan Ah Kow: Closed\nStatus: Handed → Closed\nSale: RM 4,990.00')
    await run('set_lead_status', s)
    expect(wroteTo('lead_set_stage')).toEqual([{ p_contact: AH_KOW, p_stage: 'closed', p_value: 4990 }])
    await expect(settle('set_lead_status', { customer: AH_KOW, status: 'came', sale: '10' })).rejects.toThrow('A sale is for a closed lead.')
    await expect(settle('set_lead_status', { customer: AH_KOW, status: 'handed_over' })).rejects.toThrow('It stands there already: Handed.')
  })

  it('says what a step back takes off', async () => {
    now = lead({ handedAt: '2026-12-25T03:00:00Z', contactedAt: '2026-12-25T04:00:00Z', closedAt: '2026-12-26T01:00:00Z', saleValue: 4990 })
    expect((await card('set_lead_status', { customer: AH_KOW, status: 'contacted' })).words).toBe('Tan Ah Kow: Contacted\nStatus: Closed → Contacted\nThe later steps are taken off, with their days and the sale.')
    await expect(settle('set_lead_status', { customer: AH_KOW, status: 'lost', reason: 'Too far' })).rejects.toThrow('This lead is closed: it bought.')
  })

  it('is lost with why, and open again where it was', async () => {
    await expect(settle('set_lead_status', { customer: AH_KOW, status: 'lost' })).rejects.toThrow('Give reason: why it was lost.')
    const { s, words } = await card('set_lead_status', { customer: AH_KOW, status: 'lost', reason: 'Too far' })
    expect(words).toBe('Tan Ah Kow: Lost\nStatus: Not handed yet → Lost\nReason: Too far')
    await run('set_lead_status', s)
    expect(wroteTo('lead_mark_lost')).toEqual([{ p_contact: AH_KOW, p_reason: 'Too far' }])
    now = lead({ lostAt: '2026-12-26T01:00:00Z' })
    const again = await card('set_lead_status', { customer: AH_KOW, status: 'open_again' })
    expect(again.words).toBe('Tan Ah Kow: Not handed yet\nStatus: Lost → Not handed yet')
    await run('set_lead_status', again.s)
    expect(wroteTo('lead_reopen')).toEqual([{ p_contact: AH_KOW }])
  })
})

describe('who a lead is with', () => {
  it('is handed to one of its brand’s salespeople, or the group; nobody is messaged', async () => {
    const { s, words } = await card('hand_over_lead', { customer: AH_KOW, to: 'ben' })
    expect(words).toBe('Hand over Tan Ah Kow\nTo: Ben · PJ\nPhone: 012-338 4721\nNobody is messaged: the person sends it on WhatsApp from the Inbox.')
    await run('hand_over_lead', s)
    expect(wroteTo('lead_handoff')).toEqual([{ p_contact: AH_KOW, p_sales: 's1' }])
    await run('hand_over_lead', await settle('hand_over_lead', { customer: AH_KOW }))
    expect(wroteTo('lead_handoff_group')).toEqual([{ p_contact: AH_KOW }])
    await expect(settle('hand_over_lead', { customer: AH_KOW, to: 'Ali' })).rejects.toThrow('There is no salesperson of 2990s “Ali”. There are: Ben, Mei.')
    now = lead({ phone: null })
    await expect(settle('hand_over_lead', { customer: AH_KOW })).rejects.toThrow('Get the customer’s phone before handing them over.')
  })

  it('is given to one of Customer Service, or back to nobody', async () => {
    const { s, words } = await card('assign_lead_chat', { customer: AH_KOW, to: 'siti' })
    expect(words).toBe('Give Tan Ah Kow’s chat to Siti\nAnswered by: Nobody → Siti')
    await run('assign_lead_chat', s)
    expect(wroteTo('lead_assign')).toEqual([{ p_contact: AH_KOW, p_user: 'u2' }])
    await expect(settle('assign_lead_chat', { customer: AH_KOW, to: 'nobody' })).rejects.toThrow('It is nobody’s already.')
  })
})

describe('words to a customer', () => {
  it('wait for the person’s own yes, and go out as the Inbox sends them', async () => {
    expect(of('reply_to_lead').risk).toBe('high')
    const { s, words } = await card('reply_to_lead', { customer: AH_KOW, message: 'Hi! It is RM 2,990.\nCome and try it?' })
    expect(words).toBe('Reply to Tan Ah Kow\nFrom: 2990s · Messenger\nMessage: Hi! It is RM 2,990.\n  Come and try it?\nThe customer gets it at once.')
    answers = { lead_reply: 7, lead_reply_target: { isTest: true } }
    expect(await run('reply_to_lead', s)).toEqual({ said: 'Sent to the customer.', path: `/leads?c=${AH_KOW}` })
    expect(wroteTo('lead_reply')).toEqual([{ p_contact: AH_KOW, p_body: 'Hi! It is RM 2,990.\nCome and try it?' }])
  })

  it('are refused once Meta takes no reply, to somebody blocked — and one that did not arrive is no success', async () => {
    messages = [wrote('2026-12-18T01:00:00Z'), wrote('2026-12-26T01:30:00Z', 'out')]
    await expect(card('reply_to_lead', { customer: AH_KOW, message: 'Hi' })).rejects.toThrow('It is too long since Tan Ah Kow last wrote: Messenger takes no reply now.')
    messages = [wrote('2026-12-24T01:00:00Z')]
    await expect(card('reply_to_lead', { customer: AH_KOW, message: 'Hi' })).resolves.toBeTruthy()
    now = lead({ channel: 'whatsapp' })
    await expect(card('reply_to_lead', { customer: AH_KOW, message: 'Hi' })).rejects.toThrow('WhatsApp takes no reply now.')
    now = lead({ blockedAt: '2026-12-25T03:00:00Z' })
    await expect(card('reply_to_lead', { customer: AH_KOW, message: 'Hi' })).rejects.toThrow('Tan Ah Kow is blocked.')
    vi.stubEnv('META_SYSTEM_USER_TOKEN', '')
    answers = { lead_reply: 7, lead_reply_target: { isTest: false, channel: 'messenger', pageId: 'p', psid: 'x', body: 'Hi', lastInAt: '2026-12-26T01:00:00Z' } }
    await expect(run('reply_to_lead', { id: AH_KOW, message: 'Hi' })).rejects.toThrow('It is in the chat, but did not reach the customer: Messenger is not connected')
    vi.unstubAllEnvs()
  })
})

describe('the showrooms’ log', () => {
  it('takes a visit, with today where no day was said', async () => {
    const { s, words } = await card('log_showroom_visit', { outlet: 'petaling', customer: 'Mr Ong', phone: '012 338 4721', source: 'google', status: 'close_sales', sales: '2,990', order_no: 'SO-1' })
    expect(words).toBe('Log a visit to 2990s Petaling Jaya\nCame: 2026-12-26\nCustomer: Mr Ong\nPhone: 012-338 4721\nSource: Google\nStatus: Close sales\nBought: 2026-12-26\nOrder: SO-1\nSales: RM 2,990.00')
    await run('log_showroom_visit', s)
    expect(wroteTo('lead_save_visit')).toEqual([{ p_id: null, p: expect.objectContaining({ outletId: 'o1', visitOn: '2026-12-26', name: 'Mr Ong', phone: '0123384721', source: 'google', status: 'close_sales', purchaseOn: '2026-12-26', sales: '2990', priceOffered: '' }) }])
    await expect(settle('log_showroom_visit', { outlet: 'petaling', source: 'google' })).rejects.toThrow('A name or a phone, please.')
    await expect(settle('log_showroom_visit', { outlet: 'petaling', customer: 'X' })).rejects.toThrow('Give source: facebook, xhs, google, referral, organic, whatsapp.')
    await expect(settle('log_showroom_visit', { outlet: 'petaling', customer: 'X', source: 'google', status: 'close_sales' })).rejects.toThrow('A closed sale needs its amount.')
  })

  it('has one changed: only what was said, over what it says now', async () => {
    const { s, words } = await card('update_showroom_visit', { visit: '017-123 4567', status: 'close_sales', sales: '3300' })
    expect(words).toBe('Change the visit of Mdm Lee, 2026-12-20\nShowroom: 2990s Petaling Jaya\nStatus: Follow up → Close sales\nBought: 2026-12-26\nSales: RM 3,300.00')
    expect(s).toEqual({ id: VISIT.id, patch: { status: 'close_sales', sales: '3300', purchaseOn: '2026-12-26' } })
    await run('update_showroom_visit', s)
    expect(wroteTo('lead_save_visit')[0]).toMatchObject({ p_id: VISIT.id, p: { name: 'Mdm Lee', salesPerson: 'Ben', products: 'Bed', priceOffered: '3500', status: 'close_sales', purchaseOn: '2026-12-26', sales: '3300' } })
    await expect(settle('update_showroom_visit', { visit: 'lee', brand: '2990s' })).rejects.toThrow('The visit says that already.')
    // Why she had not bought is not why she did: it stays with what it was said of, and nobody is asked to agree that it goes.
    answers = { lead_visits: [{ ...VISIT, purchaseReason: '要问家人', whys: [{ status: 'follow_up', picks: [], said: '要问家人' }] }] }
    const bought = await card('update_showroom_visit', { visit: 'lee', status: 'close_sales', sales: '3300' })
    expect([bought.words.includes('Why'), (bought.s as { patch: object }).patch]).toEqual([false, expect.objectContaining({ purchaseReason: '' })])
    const told = await card('update_showroom_visit', { visit: 'lee', status: 'close_sales', sales: '3300', why: '有优惠' })
    expect([told.words.split('\n').at(-1), (told.s as { patch: object }).patch]).toEqual(['Why: 有优惠', expect.objectContaining({ purchaseReason: '有优惠' })])
    expect((await card('update_showroom_visit', { visit: 'lee', why: '等新屋' })).words.split('\n').at(-1)).toBe('Why: 要问家人 → 等新屋')
    const again = { ...VISIT, id: '00000000-0000-4000-8000-0000000000f2', visitOn: '2026-12-24' }
    answers = { lead_visits: [VISIT, again] }
    await expect(settle('update_showroom_visit', { visit: '017-123 4567', brand: 'X' })).rejects.toThrow(`017-123 4567 came 2 times. Give the id of one: Mdm Lee, 2026-12-20 (id ${VISIT.id}); Mdm Lee, 2026-12-24 (id ${again.id})`)
    expect(await settle('update_showroom_visit', { visit: again.id, brand: 'X' })).toMatchObject({ id: again.id })
    answers = {}
    await expect(settle('update_showroom_visit', { visit: 'nobody', brand: 'X' })).rejects.toThrow('There is no showroom visit “nobody”. There is: Mdm Lee, 2026-12-20.')
  })
})
