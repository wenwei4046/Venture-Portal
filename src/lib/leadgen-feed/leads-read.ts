/**
 * The reads behind Lead Gen OS's leads (leads.ts says what a lead is; docs/leadgen-feed/contract.md). Handed the route's
 * client — the service role, as there is no session: another system's server asks — and READS ONLY: the CRM's customers,
 * appointments, the sides and times of their messages, their journey, the ads' names, a salesperson's name, and The Conts
 * ERP's orders through the function the CRM's own sales figures are read from (conts_sales_rows). Nothing is written.
 *
 * Little is read when little changed. A look for what changed since a moment asks seven small questions — three of
 * crm_contacts (came in, given, wrote), the journey since, the orders the ERP changed since, the links, the first lead —
 * and stops there when they answer nothing. Only the leads to hand over have their appointments and chats read, a page
 * at a time, and the whole CRM is read (names and numbers, to tell one person from two) only when one of them came from
 * no ad.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { accountsOf, type SourceBrand } from '@/lib/member/crm-source'
import { fetchAllRows, fetchAllRowsParallel, fetchByKeys } from '@/lib/paginate'
import {
  AD_COLUMNS, CHANGE_KINDS, LEAD_COLUMNS, MESSAGE_COLUMNS, ORDER_COLUMNS, PEOPLE_COLUMNS, SAME_PERSON_COLUMNS, VISIT_COLUMNS, WON_COLUMNS, WON_KINDS,
  asksEverybody, candidates, countedOrders, createdFrom, dayOf, feedLeads, keptLeads, pageOf, peopleOf, unlinkedOrders, windowOf,
  type AdRow, type Asked, type FeedCrm, type FeedLead, type LeadRow, type LinkRow, type MessageRow, type PersonRow, type SalesRow, type SamePersonRow,
  type StaffRow, type UnlinkedDay, type VisitRow, type WonRow,
} from './leads'

type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null; count?: number | null; status?: number }>
const KEYS_AT_ONCE = 100

/** Rows by a list of keys, a hundred keys at a time and each hundred page by page: a customer's chat runs to hundreds of rows. */
async function ofKeys<T>(keys: readonly string[], ask: (some: string[], from: number, to: number) => Page<T>, label: string): Promise<T[]> {
  const out: T[] = []
  for (let i = 0; i < keys.length; i += KEYS_AT_ONCE) {
    const some = keys.slice(i, i + KEYS_AT_ONCE)
    out.push(...await fetchAllRows<T>((from, to) => ask(some, from, to), label))
  }
  return out
}

export interface LeadsAnswer {
  first_day: string | null
  next_cursor: string | null
  left_out: { same_person: number; hidden_ad: number }
  leads: FeedLead[]
  /** Null: not on this page, or nothing about the orders moved since `changed_since`. */
  unlinked_orders: UnlinkedDay[] | null
}

export async function readLeads(sb: SupabaseClient, q: { crm: FeedCrm; brand: SourceBrand; asked: Asked; after: { at: number; id: string } | null; origin: string }): Promise<LeadsAnswer> {
  const accounts = accountsOf(q.brand), w = windowOf(q.asked)
  const contacts = () => sb.from('crm_contacts')
  const since = (column: 'created_at' | 'assigned_at' | 'last_customer_at', moment: string, label: string) =>
    fetchAllRowsParallel<LeadRow>((from, to, withCount) => sb.from('crm_contacts').select(LEAD_COLUMNS, withCount ? { count: 'exact' } : undefined)
      .in('account_id', accounts).gte(column, moment).order('created_at').order('id').range(from, to) as unknown as Page<LeadRow>, label)

  // The CRM's first lead: with it, a day before the CRM began asks for every lead and nothing else need be looked up.
  const first = await sb.from('crm_contacts').select('created_at').in('account_id', accounts).order('created_at', { ascending: true }).limit(1)
  if (first.error) throw new Error(`leadgen first lead: ${first.error.message}`)
  const firstAt = (first.data?.[0] as { created_at: string } | undefined)?.created_at ?? null
  const everybodyCame = !!w.cameFrom && !!firstAt && Date.parse(w.cameFrom) <= Date.parse(firstAt)

  const [came, given, wrote, events, changed, links, visiting] = await Promise.all([
    since('created_at', createdFrom(w), 'leadgen leads'),
    everybodyCame ? [] : since('assigned_at', w.after, 'leadgen leads given'),
    everybodyCame ? [] : since('last_customer_at', w.after, 'leadgen leads who wrote'),
    everybodyCame ? [] : fetchAllRows<{ contact_id: string; kind: string }>((from, to) => sb.from('crm_events').select('contact_id, kind')
      .in('kind', [...CHANGE_KINDS]).gte('at', w.after).order('id').range(from, to), 'leadgen journey'),
    everybodyCame ? [] : fetchAllRows<{ doc_no: string }>((from, to) => sb.from('conts_orders').select('doc_no').gte('changed_at', w.after).order('doc_no').range(from, to), 'leadgen orders changed'),
    fetchAllRows<LinkRow>((from, to) => sb.from('conts_order_chats').select('doc_no, contact_id').order('doc_no').range(from, to), 'leadgen order links'),
    everybodyCame || !w.visitsFrom ? [] : fetchAllRows<{ contact_id: string }>((from, to) => sb.from('crm_appointments').select('contact_id')
      .gte('start_at', w.visitsFrom!).order('id').range(from, to), 'leadgen visits due'),
  ])

  // Who the journey, the orders and the calendar name, and of them the ones the three reads above did not bring.
  const moved = new Set<string>([...events.map((e) => e.contact_id), ...visiting.map((v) => v.contact_id)])
  const docs = new Set(changed.map((o) => o.doc_no))
  for (const l of links) if (docs.has(l.doc_no)) moved.add(l.contact_id)
  const read = [...came, ...given, ...wrote], have = new Set(read.map((r) => r.id))
  const others = await fetchByKeys<LeadRow, string>([...moved].filter((id) => !have.has(id)), (ids) => contacts().select(LEAD_COLUMNS).in('account_id', accounts).in('id', ids) as unknown as Page<LeadRow>, 'leadgen leads moved')
  const cands = candidates([...read, ...others], w, moved)

  // Whether the orders' own list is wanted: on a first page, when a day was named or an order moved since the moment.
  const ordersMoved = docs.size > 0 || events.some((e) => e.kind === 'order')
  const wantsUnlinked = !q.after && (!!q.asked.since || ordersMoved)
  const salesOf = (only: string[] | null) => fetchAllRows<SalesRow>((from, to) => sb.rpc('conts_sales_rows', { p_sub_department: null, p_docs: only })
    .select(ORDER_COLUMNS).order('doc_no').range(from, to) as unknown as Page<SalesRow>, 'leadgen orders')

  const ads = cands.length ? await fetchAllRows<AdRow>((from, to) => sb.from('crm_ad_names').select(AD_COLUMNS).order('ad_source_id').range(from, to), 'leadgen ads') : []
  const everybody = cands.length && asksEverybody(cands, ads)
    ? await fetchAllRowsParallel<SamePersonRow>((from, to, withCount) => sb.from('crm_contacts').select(SAME_PERSON_COLUMNS, withCount ? { count: 'exact' } : undefined)
      .in('account_id', accounts).order('created_at').order('id').range(from, to) as unknown as Page<SamePersonRow>, 'leadgen same person')
    : null
  const { kept, leftOut } = keptLeads(cands, ads, everybody)
  const { page, next } = pageOf(kept, q.after)

  const ids = page.map((c) => c.row.id), mine = new Set(ids)
  const linked = links.filter((l) => mine.has(l.contact_id)).map((l) => l.doc_no)
  const staffIds = [...new Set(page.flatMap((c) => [c.row.assigned_to, c.row.team_id]).filter((id): id is string => !!id))]
  const wonIds = page.filter((c) => c.row.status === 'won').map((c) => c.row.id)
  const [visits, messages, won, staff, sales] = await Promise.all([
    ofKeys<VisitRow>(ids, (some, from, to) => sb.from('crm_appointments').select(VISIT_COLUMNS).in('contact_id', some).order('id').range(from, to), 'leadgen visits'),
    ofKeys<MessageRow>(ids, (some, from, to) => sb.from('crm_messages').select(MESSAGE_COLUMNS).in('contact_id', some).order('sent_at').order('id').range(from, to), 'leadgen replies'),
    ofKeys<WonRow>(wonIds, (some, from, to) => sb.from('crm_events').select(WON_COLUMNS).in('contact_id', some).in('kind', [...WON_KINDS]).order('id').range(from, to), 'leadgen won'),
    // A salesperson's name and nothing else of their record.
    fetchByKeys<StaffRow, string>(staffIds, (some) => sb.from('hr_staff_costs').select('id, employee_name').in('id', some), 'leadgen salespeople'),
    wantsUnlinked ? salesOf(null) : linked.length ? salesOf(linked) : ([] as SalesRow[]),
  ])
  const orders = countedOrders(sales, links, q.brand)

  return {
    first_day: firstAt ? dayOf(firstAt) : null,
    next_cursor: next,
    left_out: leftOut,
    leads: feedLeads(page, { visits, messages, won, staff, ads, orders, origin: q.origin, after: w.after }),
    unlinked_orders: wantsUnlinked ? unlinkedOrders(orders, q.asked.since) : null,
  }
}

/** The names and numbers of the customers asked for, of that CRM alone. */
export async function readPeople(sb: SupabaseClient, q: { brand: SourceBrand; ids: readonly string[] }): Promise<Record<string, { name: string; phone: string }>> {
  const accounts = accountsOf(q.brand)
  const rows = await fetchByKeys<PersonRow, string>(q.ids, (some) => sb.from('crm_contacts').select(PEOPLE_COLUMNS).in('account_id', accounts).in('id', some), 'leadgen people')
  return peopleOf(rows)
}
