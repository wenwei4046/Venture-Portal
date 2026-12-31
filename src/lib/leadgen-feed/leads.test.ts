import { describe, expect, it } from 'vitest'
import {
  AD_COLUMNS, AS_OF_OVERLAP_MS, LEAD_COLUMNS, LEADS_PAGE, MESSAGE_COLUMNS, ORDER_COLUMNS, PEOPLE_MAX, VISIT_COLUMNS, WON_COLUMNS,
  asOf, askedOf, asksEverybody, candidates, countedOrders, createdFrom, crmOf, cursorAfter, feedLeads, keptLeads, pageOf, peopleAsked, peopleOf, readCursor,
  unlinkedOrders, windowOf, type AdRow, type Candidate, type LeadFacts, type LeadRow, type MessageRow, type SamePersonRow, type VisitRow,
} from './leads'

// Made-up people, ads and orders throughout.
const ID = (n: number) => `${String(n).padStart(8, '0')}-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`
const AD = '120000000000001'
const lead = (n: number, over: Partial<LeadRow> = {}): LeadRow => ({
  id: ID(n), channel: 'whatsapp', account_id: 'number-1', ad_source_id: AD, status: 'follow_up', lost_reason: null, assigned_to: 'staff-1', team_id: 'staff-2',
  created_at: '2026-12-03T02:00:00+00:00', assigned_at: '2026-12-03T02:00:01+00:00', last_customer_at: '2026-12-03T02:00:00+00:00', form: null, ...over,
})
const cand = (row: LeadRow, onlyWrote = false): Candidate => ({ row, onlyWrote })
const message = (n: number, contact: number, direction: 'in' | 'out', sent_at: string, over: Partial<MessageRow> = {}): MessageRow =>
  ({ id: `m${n}`, contact_id: ID(contact), direction, kind: 'text', auto: false, sent_at, ...over })
const visit = (n: number, contact: number, over: Partial<VisitRow> = {}): VisitRow =>
  ({ id: `v${n}`, contact_id: ID(contact), start_at: '2026-12-09T06:00:00+00:00', state: 'booked', outcome: null, created_at: '2026-12-05T03:00:00+00:00', ...over })
const facts = (over: Partial<LeadFacts> = {}): LeadFacts => ({
  visits: [], messages: [], won: [], ads: [{ ad_source_id: AD, name: 'Showroom video', hidden_at: null }], orders: [],
  staff: [{ id: 'staff-1', employee_name: 'ALPHA TESTER' }, { id: 'staff-2', employee_name: 'BRAVO TESTER' }],
  origin: 'https://portal.test', after: '2026-12-01T00:00:00.000Z', ...over,
})

describe("the CRM's leads for Lead Gen OS", () => {
  describe('what was asked', () => {
    it('takes IR or DC, and nothing else', () => {
      expect(crmOf('IR')).toEqual({ ok: true, crm: 'IR', brand: 'conts' })
      expect(crmOf(' dc ')).toEqual({ ok: true, crm: 'DC', brand: 'dc' })
      for (const bad of [null, '', 'FAIR', 'IR,DC']) expect(crmOf(bad)).toMatchObject({ ok: false })
    })
    it('reads a day, a moment, or both; with neither, the last 45 days', () => {
      expect(askedOf({ since: '2026-12-01' }, '2026-12-27')).toEqual({ ok: true, since: '2026-12-01', changedSince: null })
      expect(askedOf({ changedSince: '2026-12-27T08:00:00Z' }, '2026-12-27')).toEqual({ ok: true, since: null, changedSince: '2026-12-27T08:00:00.000Z' })
      expect(askedOf({ since: '2026-12-01', changedSince: '2026-12-27T16:00:00+08:00' }, '2026-12-27')).toEqual({ ok: true, since: '2026-12-01', changedSince: '2026-12-27T08:00:00.000Z' })
      // A "+" not escaped in an address arrives as a space.
      expect(askedOf({ changedSince: '2026-12-27T16:00:00 08:00' }, '2026-12-27')).toMatchObject({ ok: true, changedSince: '2026-12-27T08:00:00.000Z' })
      expect(askedOf({}, '2026-12-27')).toEqual({ ok: true, since: '2026-11-12', changedSince: null })
      expect(askedOf({ since: '', changedSince: ' ' }, '2026-12-27')).toMatchObject({ since: '2026-11-12' })
    })
    it('refuses a day that is not a day, and a moment without its zone', () => {
      expect(askedOf({ since: '1 Dec' }, '2026-12-27')).toMatchObject({ ok: false })
      expect(askedOf({ since: '2026-02-31' }, '2026-12-27')).toMatchObject({ ok: false })
      expect(askedOf({ changedSince: '2026-12-27' }, '2026-12-27')).toMatchObject({ ok: false })
      expect(askedOf({ changedSince: '2026-12-27T08:00:00' }, '2026-12-27')).toMatchObject({ ok: false })
      expect(askedOf({ changedSince: 'yesterday' }, '2026-12-27')).toMatchObject({ ok: false })
    })
    it("a day begins at the office's midnight; with a day alone, visits due from it are asked for too", () => {
      expect(windowOf({ since: '2026-12-01', changedSince: null })).toEqual({ cameFrom: '2026-11-30T16:00:00.000Z', after: '2026-11-30T16:00:00.000Z', visitsFrom: '2026-11-30T16:00:00.000Z' })
      expect(windowOf({ since: null, changedSince: '2026-12-27T08:00:00.000Z' })).toEqual({ cameFrom: null, after: '2026-12-27T08:00:00.000Z', visitsFrom: null })
      const both = windowOf({ since: '2026-12-01', changedSince: '2026-12-27T08:00:00.000Z' })
      expect(both).toEqual({ cameFrom: '2026-11-30T16:00:00.000Z', after: '2026-12-27T08:00:00.000Z', visitsFrom: null })
      expect(createdFrom(both)).toBe('2026-11-30T16:00:00.000Z')
      expect(createdFrom(windowOf({ since: '2026-12-28', changedSince: '2026-12-27T08:00:00.000Z' }))).toBe('2026-12-27T08:00:00.000Z')
    })
    it('as_of is a little before the read began, so nothing written meanwhile is lost', () => {
      const now = Date.parse('2026-12-27T08:00:30Z')
      expect(asOf(now)).toBe('2026-12-27T08:00:00.000Z')
      expect(AS_OF_OVERLAP_MS).toBeGreaterThanOrEqual(10_000)
    })
  })

  describe('which leads', () => {
    const w = windowOf({ since: '2026-12-01', changedSince: null })
    it('a lead that came in since the day', () => {
      const rows = [lead(1), lead(2, { created_at: '2026-11-30T15:59:59+00:00', assigned_at: null, last_customer_at: null })]
      expect(candidates(rows, w, new Set()).map((c) => c.row.id)).toEqual([ID(1)])
    })
    it('an older lead that changed since: given to somebody, or its journey, an order or a visit names it', () => {
      const old = { created_at: '2026-10-01T02:00:00+00:00', assigned_at: '2026-10-01T02:00:01+00:00', last_customer_at: '2026-10-02T02:00:00+00:00' }
      const rows = [lead(1, { ...old, assigned_at: '2026-12-02T01:00:00+00:00' }), lead(2, old), lead(3, old)]
      expect(candidates(rows, w, new Set([ID(2)]))).toEqual([{ row: rows[0], onlyWrote: false }, { row: rows[1], onlyWrote: false }])
    })
    it('somebody who only wrote is asked for, marked: handed over only when that was their first reply', () => {
      const row = lead(1, { created_at: '2026-10-01T02:00:00+00:00', assigned_at: null, last_customer_at: '2026-12-02T02:00:00+00:00' })
      expect(candidates([row], w, new Set())).toEqual([{ row, onlyWrote: true }])
    })
    it('with a day and a moment: came in since the day, or changed since the moment', () => {
      const both = windowOf({ since: '2026-12-01', changedSince: '2026-12-27T08:00:00.000Z' })
      const rows = [
        lead(1),                                                                  // came in on 3 Dec
        lead(2, { created_at: '2026-10-01T02:00:00+00:00', assigned_at: '2026-12-10T00:00:00+00:00', last_customer_at: null }), // given on 10 Dec: before the moment
        lead(3, { created_at: '2026-10-01T02:00:00+00:00', assigned_at: '2026-12-27T08:05:00+00:00', last_customer_at: null }), // given after it
      ]
      expect(candidates(rows, both, new Set()).map((c) => c.row.id)).toEqual([ID(1), ID(3)])
    })
    it('reads a customer once, however many reads brought them', () => {
      expect(candidates([lead(1), lead(1)], w, new Set())).toHaveLength(1)
    })

    const ads: AdRow[] = [{ ad_source_id: AD, name: 'Showroom video', hidden_at: null }, { ad_source_id: '120000000000002', name: 'Old test ad', hidden_at: '2026-11-01T00:00:00Z' }]
    it('leaves out the customers of an ad hidden from Ads Performance, as Insight does', () => {
      const r = keptLeads([cand(lead(1)), cand(lead(2, { ad_source_id: '120000000000002' }))], ads, null)
      expect(r.kept.map((c) => c.row.id)).toEqual([ID(1)])
      expect(r.leftOut).toEqual({ same_person: 0, hidden_ad: 1 })
    })
    it('a person who wrote on two channels is one lead: their "no ad" chat is not a second one', () => {
      const everybody: SamePersonRow[] = [
        { id: ID(1), ad_source_id: AD, name: 'Zed Example', phone: '+60 12-000 0001', created_at: '2026-12-03T02:00:00+00:00' },
        { id: ID(2), ad_source_id: null, name: 'Z. Example', phone: '60120000001', created_at: '2026-12-04T02:00:00+00:00' },
        { id: ID(3), ad_source_id: null, name: 'Somebody Else', phone: '+60 12-000 0003', created_at: '2026-12-04T03:00:00+00:00' },
      ]
      const cands = [cand(lead(3, { ad_source_id: null, created_at: '2026-12-04T03:00:00+00:00' })), cand(lead(2, { ad_source_id: null, created_at: '2026-12-04T02:00:00+00:00' })), cand(lead(1))]
      const r = keptLeads(cands, ads, everybody)
      expect(r.kept.map((c) => c.row.id)).toEqual([ID(1), ID(3)])
      expect(r.leftOut).toEqual({ same_person: 1, hidden_ad: 0 })
    })
    it("reads the whole CRM's names only when one of those asked for came from no ad", () => {
      expect(asksEverybody([cand(lead(1))], ads)).toBe(false)
      expect(asksEverybody([cand(lead(1)), cand(lead(2, { ad_source_id: null }))], ads)).toBe(true)
      // A hidden ad's customer is left out anyway.
      expect(asksEverybody([cand(lead(2, { ad_source_id: '120000000000002' }))], ads)).toBe(false)
    })
  })

  describe('a page', () => {
    const kept = [1, 2, 3, 4, 5].map((n) => cand(lead(n, { created_at: `2026-12-0${n}T02:00:00+00:00` })))
    it(`holds ${LEADS_PAGE} leads at most, oldest first, and says where the next begins`, () => {
      expect(LEADS_PAGE).toBeLessThanOrEqual(500)
      const first = pageOf(kept, null, 2)
      expect(first.page.map((c) => c.row.id)).toEqual([ID(1), ID(2)])
      const at = readCursor(first.next)
      expect(at).toEqual({ ok: true, after: { at: Date.parse('2026-12-02T02:00:00Z'), id: ID(2) } })
      const second = pageOf(kept, at.ok ? at.after : null, 2)
      expect(second.page.map((c) => c.row.id)).toEqual([ID(3), ID(4)])
      const last = pageOf(kept, { at: Date.parse('2026-12-04T02:00:00Z'), id: ID(4) }, 2)
      expect(last).toEqual({ page: [kept[4]], next: null })
    })
    it('two leads of one instant are told apart by their id', () => {
      const same = [cand(lead(1)), cand(lead(2)), cand(lead(3))]
      expect(pageOf(same, { at: Date.parse(lead(1).created_at), id: ID(1) }, 5).page.map((c) => c.row.id)).toEqual([ID(2), ID(3)])
    })
    it('refuses a cursor it never gave', () => {
      expect(readCursor(null)).toEqual({ ok: true, after: null })
      expect(readCursor('not-a-cursor')).toMatchObject({ ok: false })
      expect(readCursor(Buffer.from('1:2').toString('base64url'))).toMatchObject({ ok: false })
      expect(readCursor(cursorAfter(kept[0]))).toMatchObject({ ok: true })
    })
  })

  describe('a lead, as it is handed over', () => {
    it('says who came in on which day and from which ad, who has them and where they stand', () => {
      const [l] = feedLeads([cand(lead(1, { created_at: '2026-12-02T17:30:00+00:00' }))], facts())
      expect(l).toEqual({
        id: `c_${ID(1)}`, day: '2026-12-03', channel: 'whatsapp', ad_id: AD, ad_name: 'Showroom video', by: 'Alpha Tester', team: 'Team Bravo',
        replied_day: null, status: 'follow_up', appts: [], won_day: null, lost_reason: null, orders: [], form_lead: null, open: `https://portal.test/member?page=account&view=crm&chat=${ID(1)}`,
      })
    })
    it('a Facebook form is its own channel; an ad the CRM named itself has no Meta id; nobody yet is nobody', () => {
      const rows = [
        cand(lead(1, { form: 'instant' })), cand(lead(2, { channel: 'messenger', form: 'messenger', ad_source_id: null, assigned_to: null, team_id: null })),
        cand(lead(3, { channel: 'telegram', ad_source_id: 'walk-in' })),
      ]
      const out = feedLeads(rows, facts({ ads: [{ ad_source_id: 'walk-in', name: 'Walk in', hidden_at: null }] }))
      expect(out.map((l) => [l.channel, l.ad_id, l.ad_name, l.by, l.team])).toEqual([
        ['form', AD, null, 'Alpha Tester', 'Team Bravo'], ['messenger', null, null, null, null], ['other', null, 'Walk in', 'Alpha Tester', 'Team Bravo'],
      ])
    })
    it('a reply is the customer writing after our first own message: an auto-reply is no answer', () => {
      const messages = [
        message(1, 1, 'in', '2026-12-03T02:00:00+00:00'),
        message(2, 1, 'out', '2026-12-03T02:00:05+00:00', { auto: true }),   // the auto-reply
        message(3, 1, 'in', '2026-12-03T02:01:00+00:00'),                     // still before anything of ours
        message(4, 1, 'out', '2026-12-03T03:00:00+00:00'),                    // our first message
        message(5, 1, 'in', '2026-12-04T17:00:00+00:00'),                     // they wrote back: 5 Dec at the office
      ]
      expect(feedLeads([cand(lead(1))], facts({ messages }))[0].replied_day).toBe('2026-12-05')
      expect(feedLeads([cand(lead(1))], facts({ messages: messages.slice(0, 4) }))[0].replied_day).toBeNull()
      expect(feedLeads([cand(lead(1))], facts({ messages: messages.slice(0, 3) }))[0].replied_day).toBeNull()
    })
    it('…and from the first template where one was sent', () => {
      const messages = [
        message(1, 1, 'out', '2026-12-03T02:00:00+00:00'),
        message(2, 1, 'in', '2026-12-03T02:10:00+00:00'),
        message(3, 1, 'out', '2026-12-06T02:00:00+00:00', { kind: 'template', auto: true }),
        message(4, 1, 'in', '2026-12-07T02:00:00+00:00'),
      ]
      expect(feedLeads([cand(lead(1))], facts({ messages }))[0].replied_day).toBe('2026-12-07')
    })
    it('somebody asked for only because they wrote is handed over only when their first reply came since', () => {
      const messages = [message(1, 1, 'out', '2026-11-01T02:00:00+00:00'), message(2, 1, 'in', '2026-11-02T02:00:00+00:00'), message(3, 1, 'in', '2026-12-20T02:00:00+00:00')]
      expect(feedLeads([cand(lead(1), true)], facts({ messages, after: '2026-12-01T00:00:00.000Z' }))).toEqual([])
      expect(feedLeads([cand(lead(1), true)], facts({ messages, after: '2026-11-01T12:00:00.000Z' }))).toHaveLength(1)
      // Asked for another reason too, they are handed over whatever they wrote.
      expect(feedLeads([cand(lead(1), false)], facts({ messages, after: '2026-12-01T00:00:00.000Z' }))).toHaveLength(1)
    })
    it('lists every appointment by the day it was booked and the day of the visit; a cancelled one is none', () => {
      const visits = [
        visit(3, 1, { start_at: '2026-12-20T06:00:00+00:00', created_at: '2026-12-10T16:30:00+00:00' }),                      // booked 11 Dec at the office, still to come
        visit(1, 1, { state: 'attended', outcome: 'follow_up' }),
        visit(2, 1, { start_at: '2026-12-12T06:00:00+00:00', state: 'no_show', created_at: '2026-12-10T03:00:00+00:00' }),
        visit(4, 1, { start_at: '2026-12-13T06:00:00+00:00', state: 'cancelled' }),
        visit(5, 2),
      ]
      expect(feedLeads([cand(lead(1))], facts({ visits }))[0].appts).toEqual([
        { booked_day: '2026-12-05', visit_day: '2026-12-09', showed: true, booked_at: expect.any(String), visit_at: expect.any(String) },
        { booked_day: '2026-12-10', visit_day: '2026-12-12', showed: false, booked_at: '2026-12-10T03:00:00.000Z', visit_at: '2026-12-12T06:00:00.000Z' },
        { booked_day: '2026-12-11', visit_day: '2026-12-20', showed: null, booked_at: '2026-12-10T16:30:00.000Z', visit_at: '2026-12-20T06:00:00.000Z' },
      ])
    })
    it("a Facebook form's lead carries Meta's own number for it and the moment it was filled in; nothing else does", () => {
      const meta = { form_lead_id: '1234567890123456', form_at: '2026-12-03T01:59:30+0000' }
      const of = (over: Partial<LeadRow>) => feedLeads([cand(lead(1, over))], facts())[0].form_lead
      expect(of({ form: 'instant', ...meta })).toEqual({ id: '1234567890123456', at: '2026-12-03T01:59:30.000Z' })
      // Without its moment there is nothing to say when: the lead's own arrival stands.
      expect(of({ form: 'instant', ...meta, form_at: null })).toEqual({ id: '1234567890123456', at: '2026-12-03T02:00:00.000Z' })
      expect(of({ form: 'instant', ...meta, form_at: 'soon' })).toEqual({ id: '1234567890123456', at: '2026-12-03T02:00:00.000Z' })
      // A Messenger lead ad's id is another thing; a word is no number; a chat has none.
      expect(of({ form: 'messenger', ...meta })).toBeNull()
      expect(of({ form: 'instant', form_lead_id: 'call me', form_at: null })).toBeNull()
      expect(of({ form: null })).toBeNull()
    })
    it("won on the day the journey says so, else the day of the visit they were won at; never while they are not Won", () => {
      const won = [{ id: 1, kind: 'status', contact_id: ID(1), data: { to: 'appointment' }, at: '2026-12-08T02:00:00+00:00' }, { id: 2, kind: 'won', contact_id: ID(1), data: {}, at: '2026-12-15T17:00:00+00:00' }]
      expect(feedLeads([cand(lead(1, { status: 'won' }))], facts({ won }))[0].won_day).toBe('2026-12-16')
      expect(feedLeads([cand(lead(1, { status: 'won' }))], facts({ visits: [visit(1, 1, { state: 'attended', outcome: 'won' })] }))[0].won_day).toBe('2026-12-09')
      expect(feedLeads([cand(lead(1, { status: 'won' }))], facts())[0].won_day).toBeNull()
      expect(feedLeads([cand(lead(1, { status: 'follow_up' }))], facts({ won }))[0].won_day).toBeNull()
    })
    it("names why a lead was lost by the CRM's own reason", () => {
      expect(feedLeads([cand(lead(1, { status: 'lost', lost_reason: 'too_expensive' }))], facts())[0].lost_reason).toBe('Too expensive')
      expect(feedLeads([cand(lead(1, { status: 'lost', lost_reason: 'other' }))], facts())[0].lost_reason).toBe('Other')
      expect(feedLeads([cand(lead(1, { status: 'follow_up', lost_reason: 'too_expensive' }))], facts())[0].lost_reason).toBeNull()
    })
  })

  describe("The Conts ERP's sales orders", () => {
    const rows = [
      { doc_no: 'SO-TEST-001', brand: 'conts', so_date: '2026-12-20', total: '11000.00', stopped: null },
      { doc_no: 'SO-TEST-002', brand: 'conts', so_date: '2026-12-11', total: 5000, stopped: null },
      { doc_no: 'SO-TEST-003', brand: 'conts', so_date: '2026-12-11', total: 700.5, stopped: null },
      { doc_no: 'SO-TEST-004', brand: 'conts', so_date: '2026-12-12', total: 9000, stopped: 'Cancelled in the ERP' },
      { doc_no: 'SO-TEST-005', brand: 'dc', so_date: '2026-12-12', total: 4000, stopped: null },
      { doc_no: 'SO-TEST-006', brand: 'conts', so_date: '2026-11-02', total: 100, stopped: null },
    ]
    const links = [{ doc_no: 'SO-TEST-001', contact_id: ID(1) }, { doc_no: 'SO-TEST-004', contact_id: ID(1) }]
    const orders = countedOrders(rows, links, 'conts')
    it("a sale is an order of the CRM's own company that the ERP did not stop", () => {
      expect(orders.map((o) => o.doc)).toEqual(['SO-TEST-001', 'SO-TEST-002', 'SO-TEST-003', 'SO-TEST-006'])
      expect(countedOrders(rows, links, 'dc').map((o) => o.doc)).toEqual(['SO-TEST-005'])
    })
    it('a lead carries the orders linked to it, on the day each was signed', () => {
      expect(feedLeads([cand(lead(1)), cand(lead(2))], facts({ orders })).map((l) => l.orders)).toEqual([[{ id: 'SO-TEST-001', day: '2026-12-20', total: 11000 }], []])
    })
    it('the ones linked to nobody are counted day by day, from the day asked for', () => {
      expect(unlinkedOrders(orders, '2026-12-01')).toEqual([{ day: '2026-12-11', count: 2, total: 5700.5 }])
      expect(unlinkedOrders(orders, null)).toEqual([{ day: '2026-11-02', count: 1, total: 100 }, { day: '2026-12-11', count: 2, total: 5700.5 }])
    })
  })

  describe('never a name, a phone or a word somebody wrote', () => {
    it('a lead is rebuilt from its named fields: whatever else a record carries stays behind', () => {
      const carried = {
        ...lead(1, { status: 'lost', lost_reason: 'other' }),
        name: 'Zed Example Person', phone: '+60 10-000 0099', lost_note: 'CALL HER HUSBAND 0100000077', requirement: 'Jalan Rahsia 5', budget: '88,000',
        lead_form: { kind: 'instant', answers: [{ q: 'Your number', a: '0100000088' }] }, extra: { ic: '000000-00-0000' },
      } as LeadRow
      const messages: MessageRow[] = [
        Object.assign(message(1, 1, 'out', '2026-12-03T03:00:00+00:00'), { body: 'Hi Zed' }),
        Object.assign(message(2, 1, 'in', '2026-12-03T04:00:00+00:00'), { body: 'my address is Jalan Rahsia 5' }),
      ]
      const visits: VisitRow[] = [Object.assign(visit(1, 1), { remarks: 'bring Zed the keys', place: 'Jalan Rahsia 5' })]
      const out = JSON.stringify(feedLeads([cand(carried)], facts({ messages, visits })))
      expect(out).not.toMatch(/Zed|Example|000 0099|0100000077|0100000088|Rahsia|88,000|000000-00|keys|husband/i)
      expect(Object.keys(JSON.parse(out)[0]).sort()).toEqual(['ad_id', 'ad_name', 'appts', 'by', 'channel', 'day', 'form_lead', 'id', 'lost_reason', 'open', 'orders', 'replied_day', 'status', 'team', 'won_day'])
    })
    it('and none of it is asked of the database for a lead: not a name, a number, a message or what was typed', () => {
      const private_ = /\b(name|phone|body|customer|project|lost_note|requirement|budget|unit_location|remarks|place|answers|extra|media\w*|card|error)\b/
      for (const columns of [LEAD_COLUMNS, MESSAGE_COLUMNS, VISIT_COLUMNS, WON_COLUMNS.replace('data', ''), ORDER_COLUMNS]) expect(columns).not.toMatch(private_)
      // An ad's name is the ad's; of a customer's form only its kind, Meta's number for it and its moment are read.
      expect(AD_COLUMNS).toBe('ad_source_id, name, hidden_at')
      expect(LEAD_COLUMNS).toContain('form:lead_form->>kind, form_lead_id:lead_form->>leadId, form_at:lead_form->>at')
      expect(LEAD_COLUMNS).not.toMatch(/(^|, )lead_form(,|$)/)
    })
  })

  describe('who they are', () => {
    const ids = (n: number) => Array.from({ length: n }, (_, i) => `c_${ID(i + 1)}`)
    it(`answers for up to ${PEOPLE_MAX} of the ids the leads route gave`, () => {
      expect(peopleAsked({ crm: 'IR', ids: [`c_${ID(1)}`, ` c_${ID(2)} `, `c_${ID(1)}`] })).toEqual({ ok: true, crm: 'IR', brand: 'conts', ids: [ID(1), ID(2)] })
      expect(peopleAsked({ crm: 'DC', ids: ids(PEOPLE_MAX) })).toMatchObject({ ok: true, brand: 'dc' })
      expect(peopleAsked({ crm: 'DC', ids: [] })).toMatchObject({ ok: true, ids: [] })
    })
    it('refuses more than that, another CRM, and anything that is not such an id', () => {
      expect(peopleAsked({ crm: 'IR', ids: ids(PEOPLE_MAX + 1) })).toMatchObject({ ok: false })
      expect(peopleAsked({ crm: 'FAIR', ids: ids(1) })).toMatchObject({ ok: false })
      expect(peopleAsked({ ids: ids(1) })).toMatchObject({ ok: false })
      for (const bad of [null, 'IR', [], { crm: 'IR' }, { crm: 'IR', ids: 'c_1' }, { crm: 'IR', ids: [1] }, { crm: 'IR', ids: [ID(1)] }, { crm: 'IR', ids: ['c_1 or 1=1'] }]) {
        expect(peopleAsked(bad)).toMatchObject({ ok: false })
      }
    })
    it('names each as the CRM shows them', () => {
      expect(peopleOf([{ id: ID(1), name: ' Zed Example ', phone: '+60 12-000 0001' }, { id: ID(2), name: null, phone: '+60 12-000 0002' }, { id: ID(3), name: '', phone: null }])).toEqual({
        [`c_${ID(1)}`]: { name: 'Zed Example', phone: '+60 12-000 0001' },
        [`c_${ID(2)}`]: { name: '+60 12-000 0002', phone: '+60 12-000 0002' },
        [`c_${ID(3)}`]: { name: 'Customer', phone: '' },
      })
    })
  })

})
