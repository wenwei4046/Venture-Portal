import type { SupabaseClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { accountsOf } from '@/lib/member/crm-source'
import { LEAD_COLUMNS, PEOPLE_COLUMNS, SAME_PERSON_COLUMNS, type Asked } from './leads'
import { readLeads, readPeople } from './leads-read'

// A database of made-up people that answers as PostgREST does for the few filters the reads use, and keeps what it was asked.
type Row = Record<string, unknown>
interface Asking { from: string; select: string; filters: [string, string, unknown][]; args?: Row }
function database(tables: Record<string, Row[]>) {
  const asked: Asking[] = []
  const ask = (q: Asking) => {
    const b = {
      select(columns: string) { q.select = columns; return b },
      in(column: string, values: unknown[]) { q.filters.push(['in', column, values]); return b },
      gte(column: string, value: unknown) { q.filters.push(['gte', column, value]); return b },
      order() { return b }, range() { return b }, limit() { return b },
      then(done: (answer: { data: Row[]; error: null; count: number }) => unknown) {
        asked.push(q)
        const only = q.args?.p_docs as string[] | null | undefined
        const rows = (tables[q.from] ?? []).filter((row) => (!only || only.includes(String(row.doc_no))) && q.filters.every(([how, column, value]) =>
          how === 'in' ? (value as unknown[]).includes(row[column]) : row[column] != null && Date.parse(String(row[column])) >= Date.parse(String(value))))
          .sort((a, b) => String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')))
        return Promise.resolve(done({ data: rows, error: null, count: rows.length }))
      },
    }
    return b
  }
  const sb = { from: (table: string) => ask({ from: table, select: '', filters: [] }), rpc: (name: string, args: Row) => ask({ from: name, select: '', filters: [], args }) }
  return { sb: sb as unknown as SupabaseClient, asked, of: (table: string) => asked.filter((q) => q.from === table) }
}

const ID = (n: number) => `${String(n).padStart(8, '0')}-aaaa-4aaa-8aaa-${String(n).padStart(12, '0')}`
const [OURS] = accountsOf('conts'), [THEIRS] = accountsOf('dc')
const AD = '120000000000001'
const contact = (n: number, over: Row = {}): Row => ({
  id: ID(n), channel: 'whatsapp', account_id: OURS, ad_source_id: AD, status: 'follow_up', lost_reason: null, assigned_to: 'staff-1', team_id: 'staff-2',
  created_at: `2026-11-${String(n).padStart(2, '0')}T02:00:00+00:00`, assigned_at: `2026-11-${String(n).padStart(2, '0')}T02:00:01+00:00`, last_customer_at: `2026-11-${String(n).padStart(2, '0')}T02:00:00+00:00`,
  form: null, name: `Person ${n}`, phone: `+60 12-000 000${n}`, ...over,
})
const tables = (over: Record<string, Row[]> = {}): Record<string, Row[]> => ({
  crm_contacts: [contact(1), contact(2), contact(3), contact(9, { account_id: THEIRS })],
  crm_events: [], crm_appointments: [], crm_messages: [], conts_orders: [], conts_order_chats: [],
  crm_ad_names: [{ ad_source_id: AD, name: 'Showroom video', hidden_at: null }],
  hr_staff_costs: [{ id: 'staff-1', employee_name: 'ALPHA TESTER' }, { id: 'staff-2', employee_name: 'BRAVO TESTER' }],
  conts_sales_rows: [], ...over,
})
const look = (db: ReturnType<typeof database>, asked: Asked, after: { at: number; id: string } | null = null) =>
  readLeads(db.sb, { crm: 'IR', brand: 'conts', asked, after, origin: 'https://portal.test' })
const SINCE: Asked = { since: null, changedSince: '2026-12-27T08:00:00.000Z' }

describe("reading the CRM's leads for Lead Gen OS", () => {
  it('nothing changed since the moment: seven small questions, and no chat, name or order is read', async () => {
    const db = database(tables())
    expect(await look(db, SINCE)).toEqual({ first_day: '2026-11-01', next_cursor: null, left_out: { same_person: 0, hidden_ad: 0 }, leads: [], unlinked_orders: null })
    expect(db.asked.map((q) => q.from).sort()).toEqual(['conts_order_chats', 'conts_orders', 'crm_contacts', 'crm_contacts', 'crm_contacts', 'crm_contacts', 'crm_events'])
    // Of the CRM's own numbers and Pages, by when each came in, was given, wrote.
    for (const q of db.of('crm_contacts')) expect(q.filters).toContainEqual(['in', 'account_id', accountsOf('conts')])
    expect(db.of('crm_contacts').flatMap((q) => q.filters.filter(([how]) => how === 'gte').map(([, column, value]) => [column, value]))).toEqual([
      ['created_at', '2026-12-27T08:00:00.000Z'], ['assigned_at', '2026-12-27T08:00:00.000Z'], ['last_customer_at', '2026-12-27T08:00:00.000Z'],
    ])
  })

  it('a lead given to somebody since is handed over, and only its own chat and appointments are read', async () => {
    const db = database(tables({ crm_contacts: [contact(1), contact(2, { assigned_at: '2026-12-27T08:01:00+00:00' }), contact(3)] }))
    const answer = await look(db, SINCE)
    expect(answer.leads.map((l) => [l.id, l.day, l.by, l.team, l.ad_name])).toEqual([[`c_${ID(2)}`, '2026-11-02', 'Alpha Tester', 'Team Bravo', 'Showroom video']])
    expect(answer.unlinked_orders).toBeNull()
    for (const table of ['crm_messages', 'crm_appointments']) expect(db.of(table).map((q) => q.filters)).toEqual([[['in', 'contact_id', [ID(2)]]]])
    // An ad's lead is nobody's second chat: the CRM's names stay unread, and so do the orders.
    expect(db.of('crm_contacts').every((q) => q.select !== SAME_PERSON_COLUMNS)).toBe(true)
    expect(db.of('conts_sales_rows')).toEqual([])
    expect(db.of('hr_staff_costs').map((q) => q.select)).toEqual(['id, employee_name'])
  })

  it('what the journey names is read though the customer row itself did not move', async () => {
    const db = database(tables({ crm_events: [{ contact_id: ID(3), kind: 'appt_booked', at: '2026-12-27T08:02:00+00:00' }, { contact_id: ID(9), kind: 'visit', at: '2026-12-27T08:03:00+00:00' }],
      crm_appointments: [{ id: 'v1', contact_id: ID(3), start_at: '2026-12-30T06:00:00+00:00', state: 'booked', outcome: null, created_at: '2026-12-27T08:02:00+00:00' }] }))
    const answer = await look(db, SINCE)
    // The other CRM's customer is not this one's to hand over.
    expect(answer.leads.map((l) => [l.id, l.appts])).toEqual([[`c_${ID(3)}`, [expect.objectContaining({ booked_day: '2026-12-27', visit_day: '2026-12-30', showed: null })]]])
  })

  it('a lead from no ad: the whole CRM is read to tell one person from two, and their second chat is left out', async () => {
    const db = database(tables({ crm_contacts: [
      contact(1), contact(2),
      contact(4, { ad_source_id: null, name: 'Somebody New', phone: '+60 12-000 0004', created_at: '2026-12-27T08:05:00+00:00' }),
      contact(5, { ad_source_id: null, name: 'P. One', phone: '60120000001', created_at: '2026-12-27T08:06:00+00:00' }),
    ] }))
    const answer = await look(db, SINCE)
    expect(answer.leads.map((l) => l.id)).toEqual([`c_${ID(4)}`])
    expect(answer.left_out).toEqual({ same_person: 1, hidden_ad: 0 })
    expect(db.of('crm_contacts').filter((q) => q.select === SAME_PERSON_COLUMNS)).toHaveLength(1)
    expect(JSON.stringify(answer)).not.toMatch(/Somebody New|P\. One|12-000|60120000001/)
  })

  it('an order linked since: its lead carries it, and the orders linked to nobody are listed whole', async () => {
    const db = database(tables({
      crm_events: [{ contact_id: ID(1), kind: 'order', at: '2026-12-27T08:04:00+00:00' }],
      conts_order_chats: [{ doc_no: 'SO-TEST-001', contact_id: ID(1) }],
      conts_sales_rows: [
        { doc_no: 'SO-TEST-001', brand: 'conts', so_date: '2026-12-20', total: 11000, stopped: null },
        { doc_no: 'SO-TEST-002', brand: 'conts', so_date: '2026-10-05', total: 5000, stopped: null },
        { doc_no: 'SO-TEST-003', brand: 'dc', so_date: '2026-12-21', total: 900, stopped: null },
      ],
    }))
    const answer = await look(db, SINCE)
    expect(answer.leads.map((l) => [l.id, l.orders])).toEqual([[`c_${ID(1)}`, [{ id: 'SO-TEST-001', day: '2026-12-20', total: 11000 }]]])
    expect(answer.unlinked_orders).toEqual([{ day: '2026-10-05', count: 1, total: 5000 }])
    expect(db.of('conts_sales_rows').map((q) => [q.args, q.select])).toEqual([[{ p_sub_department: null, p_docs: null }, 'doc_no, brand, so_date, total, stopped']])
  })

  it('an order the ERP changed since: the lead it is linked to is handed over again', async () => {
    const db = database(tables({
      conts_orders: [{ doc_no: 'SO-TEST-001', changed_at: '2026-12-27T08:09:00+00:00' }, { doc_no: 'SO-TEST-007', changed_at: '2026-12-01T00:00:00+00:00' }],
      conts_order_chats: [{ doc_no: 'SO-TEST-001', contact_id: ID(2) }, { doc_no: 'SO-TEST-007', contact_id: ID(3) }],
      conts_sales_rows: [{ doc_no: 'SO-TEST-001', brand: 'conts', so_date: '2026-12-20', total: 12500, stopped: null }],
    }))
    const answer = await look(db, SINCE)
    expect(answer.leads.map((l) => [l.id, l.orders])).toEqual([[`c_${ID(2)}`, [{ id: 'SO-TEST-001', day: '2026-12-20', total: 12500 }]]])
    expect(answer.unlinked_orders).toEqual([])
  })

  it('a day before the CRM began asks for every lead: the journey is not read, and the orders are listed from that day', async () => {
    const db = database(tables({ conts_sales_rows: [{ doc_no: 'SO-TEST-002', brand: 'conts', so_date: '2026-10-05', total: 5000, stopped: null }, { doc_no: 'SO-TEST-004', brand: 'conts', so_date: '2026-09-01', total: 1, stopped: null }] }))
    const answer = await look(db, { since: '2026-10-01', changedSince: null })
    expect(answer.leads.map((l) => l.id)).toEqual([`c_${ID(1)}`, `c_${ID(2)}`, `c_${ID(3)}`])
    expect(answer.unlinked_orders).toEqual([{ day: '2026-10-05', count: 1, total: 5000 }])
    for (const table of ['crm_events', 'conts_orders']) expect(db.of(table)).toEqual([])
  })

  it('a day alone, inside what the CRM holds: who came in since, and who has a visit due from it', async () => {
    const db = database(tables({ crm_appointments: [{ id: 'v1', contact_id: ID(1), start_at: '2026-11-20T06:00:00+00:00', state: 'attended', outcome: null, created_at: '2026-11-02T03:00:00+00:00' }] }))
    const answer = await look(db, { since: '2026-11-03', changedSince: null })
    expect(answer.leads.map((l) => l.id)).toEqual([`c_${ID(1)}`, `c_${ID(3)}`])
    expect(answer.leads[0].appts).toEqual([expect.objectContaining({ booked_day: '2026-11-02', visit_day: '2026-11-20', showed: true })])
  })

  it('a later page begins after the cursor, and leaves the orders linked to nobody to the first', async () => {
    const db = database(tables())
    const answer = await look(db, { since: '2026-10-01', changedSince: null }, { at: Date.parse('2026-11-01T02:00:00Z'), id: ID(1) })
    expect(answer.leads.map((l) => l.id)).toEqual([`c_${ID(2)}`, `c_${ID(3)}`])
    expect(answer.unlinked_orders).toBeNull()
  })

  it('never asks the database for a name or a number of a lead it hands over', async () => {
    const db = database(tables({ crm_contacts: [contact(1, { assigned_at: '2026-12-27T08:01:00+00:00' })] }))
    await look(db, SINCE)
    // An ad's name is the ad's, a salesperson's their own: of a customer, no name, number or word.
    for (const q of db.asked.filter((x) => x.from !== 'crm_ad_names')) expect(q.select).not.toMatch(/\b(name|phone|body)\b/)
    expect(db.of('crm_contacts').map((q) => q.select).filter(Boolean).every((columns) => columns === LEAD_COLUMNS || columns === 'created_at')).toBe(true)
  })

  it("the people route's read: the ids asked for, of that CRM's own customers", async () => {
    const db = database(tables())
    expect(await readPeople(db.sb, { brand: 'conts', ids: [ID(1), ID(9), ID(7)] })).toEqual({ [`c_${ID(1)}`]: { name: 'Person 1', phone: '+60 12-000 0001' } })
    expect(db.asked).toEqual([{ from: 'crm_contacts', select: PEOPLE_COLUMNS, filters: [['in', 'account_id', accountsOf('conts')], ['in', 'id', [ID(1), ID(9), ID(7)]]] }])
  })
})
