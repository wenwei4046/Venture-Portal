/**
 * The CRM's leads for Lead Gen OS — `GET /api/leadgen/v1/leads` and `POST /api/leadgen/v1/leads/people` (2026-12-27,
 * docs/leadgen-feed/contract.md).
 *
 * Lead Gen OS is Marketing's dashboard of the ads behind each brand. IR (The Conts) and DC (Dream Crafter) keep every
 * enquiry in the CRM, so their funnel is read from it: who came in on which day and from which ad, who has them, their
 * appointments and visits, whether they were won, and The Conts ERP's sales orders linked to them.
 *
 * Counted as the CRM's own screens count, by their own functions — never a second rule here:
 *  - whose CRM a customer is: the number or Page they wrote to (crm-source.ts › accountsOf);
 *  - a person who wrote on two channels is one lead (desk/vm/figures.ts › noAdRepeats), and a customer of an ad hidden
 *    from Ads Performance is in no figure (crm-data.ts › withoutHiddenAds): neither is handed over;
 *  - an auto-reply is no answer, and a reply is counted from our first template, else our first own message
 *    (shared/reply-groups.ts › replyAnchor);
 *  - a day is the office's (office-time.ts); a cancelled appointment is no appointment (panel/vm/common.ts › numbersOf);
 *  - a sale is a sales order of The Conts ERP the ERP did not stop, at its total, on the day it was signed
 *    (crm-orders.ts › ordersFrom, soldIn), an order its customer's once linked (conts_order_chats);
 *  - when a customer was won: the journey's word for it, else the visit they were won at (sales/vm/deals-figures.ts).
 *
 * A lead is rebuilt from the fields named in `leadRow`, so a name, a phone, an address or anything somebody typed cannot
 * ride along. Names and phones leave by the people route alone, for the ids asked, and are kept nowhere.
 *
 * Pure: leads-read.ts does the reading.
 */
import { noAdRepeats } from '@/components/member/crm/desk/vm/figures'
import { teamName } from '@/components/member/crm/shared/people'
import { replyAnchor } from '@/components/member/crm/shared/reply-groups'
import { lostReasonLabel } from '@/lib/member/crm'
import { customerFromRow, personName, withoutHiddenAds, type CrmContactRowX, type CrmCustomer, type CrmData, type CrmMessageRowX, type CrmPerson } from '@/lib/member/crm-data'
import { ordersFrom, type CrmOrder } from '@/lib/member/crm-orders'
import type { SourceBrand } from '@/lib/member/crm-source'
import { officeDayStart, officeTime } from '@/lib/office-time'

export type FeedCrm = 'IR' | 'DC'
/** IR sells as The Conts, DC as Dream Crafter (lib/mcp/toolkit/crm.ts › BRANDS). */
export const CRM_BRAND: Readonly<Record<FeedCrm, SourceBrand>> = { IR: 'conts', DC: 'dc' }

/** With neither `since` nor `changed_since`: the leads of the last 45 days, as the orders feed reads. */
export const LEADS_DEFAULT_DAYS = 45
/** A page of leads. Each one's chat is read for its first reply, so a page is kept small. */
export const LEADS_PAGE = 200
export const PEOPLE_MAX = 200
/** `as_of` is this far before the read began: a change written while it ran is handed over again next time, never lost. */
export const AS_OF_OVERLAP_MS = 30_000

/** What a lead is made of. No name, no phone, no address, nothing somebody typed. */
export const LEAD_COLUMNS = 'id, channel, account_id, ad_source_id, status, lost_reason, assigned_to, team_id, created_at, assigned_at, last_customer_at, form:lead_form->>kind, form_lead_id:lead_form->>leadId, form_at:lead_form->>at'
/** Read to tell one person from two (noAdRepeats), and for nothing else. */
export const SAME_PERSON_COLUMNS = 'id, ad_source_id, name, phone, created_at'
export const VISIT_COLUMNS = 'id, contact_id, start_at, state, outcome, created_at'
/** A message's side and time, never its words. */
export const MESSAGE_COLUMNS = 'id, contact_id, direction, kind, auto, sent_at'
export const WON_COLUMNS = 'id, kind, contact_id, data, at'
export const AD_COLUMNS = 'ad_source_id, name, hidden_at'
/** Of conts_sales_rows: never the customer's or the project's name. */
export const ORDER_COLUMNS = 'doc_no, brand, so_date, total, stopped'
export const PEOPLE_COLUMNS = 'id, name, phone'

/** What moves a lead in the customer's journey (crm_events): given to somebody, a status, an appointment, a visit, an order. */
export const CHANGE_KINDS: readonly string[] = ['assigned', 'status', 'won', 'lost', 'appt_booked', 'appt_changed', 'appt_cancelled', 'visit', 'order']
export const WON_KINDS: readonly string[] = ['won', 'status']

export interface LeadRow {
  id: string; channel: string; account_id: string | null; ad_source_id: string | null; status: string; lost_reason: string | null
  assigned_to: string | null; team_id: string | null; created_at: string; assigned_at: string | null; last_customer_at: string | null
  /** lead_form's kind alone: "instant" is a Facebook form. Its answers are never read. */
  form: string | null
  /** Meta's own number for the form filled in, and the moment it was. */
  form_lead_id?: string | null; form_at?: string | null
}
export interface SamePersonRow { id: string; ad_source_id: string | null; name: string | null; phone: string | null; created_at: string }
export interface VisitRow { id: string; contact_id: string; start_at: string; state: string; outcome: string | null; created_at: string }
export interface MessageRow { id: string; contact_id: string; direction: string; kind: string; auto: boolean | null; sent_at: string }
export interface WonRow { id: number; kind: string; contact_id: string; data: Record<string, unknown> | null; at: string }
export interface AdRow { ad_source_id: string; name: string | null; hidden_at: string | null }
export interface StaffRow { id: string; employee_name: string | null }
export interface LinkRow { doc_no: string; contact_id: string }
export interface SalesRow { doc_no: string; brand: string | null; so_date: string; total: number | string | null; stopped: string | null }
export interface PersonRow { id: string; name: string | null; phone: string | null }

/** `booked_at` / `visit_at`: the moments behind the two days, for a reader that must say when to the second (Meta). */
export interface FeedAppt { booked_day: string; visit_day: string; showed: boolean | null; booked_at: string; visit_at: string }
/** Of a lead that filled in a Facebook Instant Form: Meta's number for that form, and when. It names nobody. */
export interface FeedFormLead { id: string; at: string }
export interface FeedOrder { id: string; day: string; total: number }
export interface FeedLead {
  id: string; day: string; channel: 'whatsapp' | 'messenger' | 'form' | 'other'; ad_id: string | null; ad_name: string | null
  by: string | null; team: string | null; replied_day: string | null; status: string; appts: FeedAppt[]
  won_day: string | null; lost_reason: string | null; orders: FeedOrder[]; form_lead: FeedFormLead | null; open: string
}
export interface UnlinkedDay { day: string; count: number; total: number }

type Refused = { ok: false; error: string }
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/
const MOMENT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:?\d{2})$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const MS = 86_400_000

/** The office's day of a moment (lib/mcp/toolkit/chats.ts › dayOf). */
export const dayOf = (at: string | number) => officeTime(at).format('YYYY-MM-DD')
export const feedId = (contact: string) => `c_${contact}`

// ── What was asked ──────────────────────────────────────────────────────────

export function crmOf(param: string | null | undefined): { ok: true; crm: FeedCrm; brand: SourceBrand } | Refused {
  const crm = (param ?? '').trim().toUpperCase()
  return crm === 'IR' || crm === 'DC' ? { ok: true, crm, brand: CRM_BRAND[crm] } : { ok: false, error: 'crm must be IR or DC' }
}

export interface Asked {
  /** The first day a lead came in, 'YYYY-MM-DD'. */
  since: string | null
  /** A moment: what changed after it. */
  changedSince: string | null
}

/**
 * `since`: a day. `changed_since`: a moment with its zone, as `as_of` is handed back. Both: came in since the day, or
 * changed after the moment. Neither: the last 45 days. `today` is the office's.
 */
export function askedOf(p: { since?: string | null; changedSince?: string | null }, today: string): ({ ok: true } & Asked) | Refused {
  const day = (p.since ?? '').trim(), at = (p.changedSince ?? '').trim().replace(' ', '+') // a "+" not escaped in an address arrives as a space
  let since: string | null = null, changedSince: string | null = null
  if (day) {
    const m = DAY.exec(day), t = m ? Date.parse(m[0] + 'T00:00:00Z') : NaN
    // "2026-02-31" parses as 3 March: a day that reads back differently was not a day.
    if (!m || Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== m[0]) return { ok: false, error: 'since must be a day, YYYY-MM-DD' }
    since = m[0]
  }
  if (at) {
    const t = MOMENT.test(at) ? Date.parse(at) : NaN
    if (Number.isNaN(t)) return { ok: false, error: 'changed_since must be a moment with its zone, as as_of gives it: 2026-12-27T08:00:00Z' }
    changedSince = new Date(t).toISOString()
  }
  if (!since && !changedSince) since = new Date(Date.parse(today + 'T00:00:00Z') - LEADS_DEFAULT_DAYS * MS).toISOString().slice(0, 10)
  return { ok: true, since, changedSince }
}

export interface Window {
  /** Whoever came in from this moment on is asked for. Null: nobody is, for coming in alone. */
  cameFrom: string | null
  /** What changed from this moment on is asked for. */
  after: string
  /** With a day alone (the whole pass): whoever has a visit due from it on, marked or not. */
  visitsFrom: string | null
}
export function windowOf(a: Asked): Window {
  const start = a.since ? officeDayStart(a.since) : null
  return { cameFrom: start, after: a.changedSince ?? start ?? new Date(0).toISOString(), visitsFrom: a.changedSince ? null : start }
}
/** The earlier of the two: one read of crm_contacts.created_at covers both. */
export const createdFrom = (w: Window) => (w.cameFrom && Date.parse(w.cameFrom) < Date.parse(w.after) ? w.cameFrom : w.after)
/** `as_of`: handed back as the next `changed_since`. */
export const asOf = (now: number) => new Date(now - AS_OF_OVERLAP_MS).toISOString()

// ── Which leads ─────────────────────────────────────────────────────────────

export interface Candidate {
  row: LeadRow
  /** Asked for only because they wrote: handed over only when that was their first reply (feedLeads). */
  onlyWrote: boolean
}
const from = (at: string | null | undefined, moment: string) => !!at && Date.parse(at) >= Date.parse(moment)

/**
 * Of the customers read, the ones asked for: came in since the day, or changed since the moment — given to somebody,
 * wrote to us, or named by `moved` (a status, an appointment, a visit, an order: crm_events, the orders, the calendar).
 */
export function candidates(rows: readonly LeadRow[], w: Window, moved: ReadonlySet<string>): Candidate[] {
  const seen = new Set<string>(), out: Candidate[] = []
  for (const row of rows) {
    if (seen.has(row.id)) continue
    seen.add(row.id)
    const came = (!!w.cameFrom && from(row.created_at, w.cameFrom)) || from(row.created_at, w.after)
    const other = came || from(row.assigned_at, w.after) || moved.has(row.id), wrote = from(row.last_customer_at, w.after)
    if (other || wrote) out.push({ row, onlyWrote: !other })
  }
  return out
}

/** A customer of the CRM from the fields named here and no others: whatever else a row carries stays behind. */
function leadRow(r: LeadRow, messages: readonly MessageRow[] = []): CrmCustomer {
  const row = {
    id: r.id, channel: r.channel === 'messenger' ? 'messenger' : 'whatsapp', account_id: r.account_id, external_id: '', name: null, phone: null,
    ad_source_id: r.ad_source_id, ad_headline: null, status: r.status, lost_reason: r.lost_reason, assigned_to: r.assigned_to, team_id: r.team_id,
    last_customer_at: r.last_customer_at, unread: 0, created_at: r.created_at, lead_form: r.form ? { kind: r.form, answers: [] } : null,
  }
  const sent = messages.map((m) => ({ id: m.id, contact_id: r.id, direction: m.direction, kind: m.kind, auto: m.auto, sent_at: m.sent_at, body: null }))
  return customerFromRow(row as unknown as CrmContactRowX, sent as unknown as CrmMessageRowX[])
}
/** Somebody as noAdRepeats reads them: their name and number as the CRM shows them. */
const samePerson = (r: SamePersonRow): CrmCustomer => customerFromRow({
  id: r.id, channel: 'whatsapp', account_id: null, external_id: '', name: r.name, phone: r.phone, ad_source_id: r.ad_source_id, ad_headline: null,
  status: 'new', lost_reason: null, assigned_to: null, team_id: null, last_customer_at: null, unread: 0, created_at: r.created_at,
} as unknown as CrmContactRowX, [])

/** The ads' names, and which are hidden, as the CRM's own read keeps them (crm-data.ts › crmDataFromRows). */
export function adNamesOf(ads: readonly AdRow[]): NonNullable<CrmData['adNames']> {
  const names: NonNullable<CrmData['adNames']> = {}
  for (const a of ads) if (a.name?.trim()) names[a.ad_source_id] = { name: a.name.trim(), source: 'manual', ...(a.hidden_at ? { hidden: true } : {}) }
  return names
}
const shown = <T extends Pick<CrmCustomer, 'adId'>>(customers: T[], adNames: NonNullable<CrmData['adNames']>): T[] =>
  withoutHiddenAds({ customers, adNames } as unknown as CrmData).customers as unknown as T[]

/** Whether the whole CRM must be read to tell one person from two: only a customer from no ad can be somebody's second chat. */
export const asksEverybody = (cands: readonly Candidate[], ads: readonly AdRow[]) => {
  const names = adNamesOf(ads)
  return shown(cands.map((c) => ({ adId: c.row.ad_source_id })), names).some((c) => !c.adId)
}

/**
 * The leads of those asked for, oldest first: less the customers of a hidden ad, and less a "no ad" chat of somebody who
 * is an ad's lead already. `everybody`: every customer of the CRM, when one of those asked for came from no ad.
 */
export function keptLeads(cands: readonly Candidate[], ads: readonly AdRow[], everybody: readonly SamePersonRow[] | null): { kept: Candidate[]; leftOut: { same_person: number; hidden_ad: number } } {
  const names = adNamesOf(ads)
  const open = new Set(shown(cands.map((c) => ({ id: c.row.id, adId: c.row.ad_source_id })), names).map((c) => c.id))
  const twice = everybody ? noAdRepeats(shown(everybody.map(samePerson), names)) : new Set<string>()
  const kept = cands.filter((c) => open.has(c.row.id) && !twice.has(c.row.id)).sort(byArrival)
  return { kept, leftOut: { same_person: cands.filter((c) => open.has(c.row.id) && twice.has(c.row.id)).length, hidden_ad: cands.length - open.size } }
}

// ── A page ──────────────────────────────────────────────────────────────────

const arrived = (c: Candidate) => Date.parse(c.row.created_at)
const byArrival = (a: Candidate, b: Candidate) => arrived(a) - arrived(b) || (a.row.id < b.row.id ? -1 : a.row.id > b.row.id ? 1 : 0)

/** Where a page ended: the lead's arrival and id, so the next one starts after it whatever came in meanwhile. */
export const cursorAfter = (c: Candidate) => Buffer.from(`${arrived(c)}:${c.row.id}`, 'utf8').toString('base64url')
export function readCursor(param: string | null | undefined): { ok: true; after: { at: number; id: string } | null } | Refused {
  if (param == null || param.trim() === '') return { ok: true, after: null }
  const m = /^(\d{1,16}):([0-9a-f-]{36})$/.exec(Buffer.from(param.trim(), 'base64url').toString('utf8'))
  return m && UUID.test(m[2]) ? { ok: true, after: { at: Number(m[1]), id: m[2] } } : { ok: false, error: 'cursor is not one this feed gave' }
}
export function pageOf(kept: readonly Candidate[], after: { at: number; id: string } | null, size: number = LEADS_PAGE): { page: Candidate[]; next: string | null } {
  const rest = after ? kept.filter((c) => arrived(c) > after.at || (arrived(c) === after.at && c.row.id > after.id)) : [...kept]
  const page = rest.slice(0, size)
  return { page, next: rest.length > size ? cursorAfter(page[page.length - 1]) : null }
}

// ── A lead, as it is handed over ────────────────────────────────────────────

/** Meta's own ad ids are digits (shared/insight-overview.ts › isMetaId); anything else is a source the CRM named itself. */
const isMetaId = (id: string) => /^[0-9]{5,32}$/.test(id)
const amount = (v: unknown): number => { const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN; return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0 }
function groups<T>(rows: readonly T[], key: (row: T) => string): Map<string, T[]> {
  const by = new Map<string, T[]>()
  for (const row of rows) { const k = key(row); const had = by.get(k); if (had) had.push(row); else by.set(k, [row]) }
  return by
}

const momentOf = (at: string | null | undefined): string | null => { const t = Date.parse(at ?? ''); return Number.isNaN(t) ? null : new Date(t).toISOString() }
/** Meta's number for an Instant Form's lead: digits, or it is not one. A Messenger lead ad's id is not this. */
const formLead = (r: LeadRow): FeedFormLead | null =>
  r.form === 'instant' && r.form_lead_id && isMetaId(r.form_lead_id) ? { id: r.form_lead_id, at: momentOf(r.form_at) ?? momentOf(r.created_at)! } : null

/** When the customer first wrote back after our first message (replyAnchor: the first template, else our first own message). */
function firstReply(c: CrmCustomer): number | null {
  const anchor = replyAnchor(c)
  if (anchor == null) return null
  const after = c.messages.filter((m) => m.from === 'lead').map((m) => new Date(m.at).getTime()).filter((t) => t > anchor)
  return after.length ? Math.min(...after) : null
}

/** The CRM's sales orders of one brand that count: never one the ERP stopped (crm-orders.ts › soldIn). */
export function countedOrders(rows: readonly SalesRow[], links: readonly LinkRow[], brand: SourceBrand): CrmOrder[] {
  const whose = new Map(links.map((l) => [l.doc_no, l.contact_id]))
  return ordersFrom(rows.map((r) => ({ doc: r.doc_no, brand: r.brand, date: r.so_date, total: r.total, stopped: r.stopped, contact: whose.get(r.doc_no) ?? null })))
    .filter((o) => o.brand === brand && !o.stopped)
}

export interface LeadFacts {
  visits: readonly VisitRow[]; messages: readonly MessageRow[]; won: readonly WonRow[]; staff: readonly StaffRow[]; ads: readonly AdRow[]
  /** The brand's orders that count, each with the customer it is linked to (countedOrders). */
  orders: readonly CrmOrder[]
  /** The portal's own address: where a lead opens for a signed-in member. */
  origin: string
  /** Somebody asked for only because they wrote is handed over only when their first reply came from this moment on. */
  after: string
}

export function feedLeads(page: readonly Candidate[], f: LeadFacts): FeedLead[] {
  const names = adNamesOf(f.ads), people = new Map(f.staff.map((s) => [s.id, s.employee_name?.trim() ? personName(s.employee_name) : null]))
  const visits = groups(f.visits, (v) => v.contact_id), messages = groups(f.messages, (m) => m.contact_id), won = groups(f.won, (e) => e.contact_id)
  const orders = groups(f.orders.filter((o) => o.contact), (o) => o.contact!)
  return page.flatMap(({ row, onlyWrote }): FeedLead[] => {
    const c = leadRow(row, messages.get(row.id)), replied = firstReply(c)
    if (onlyWrote && !(replied != null && replied >= Date.parse(f.after))) return []
    // A cancelled appointment is no appointment (numbersOf).
    const held = (visits.get(row.id) ?? []).filter((v) => v.state !== 'cancelled').sort((a, b) => a.start_at.localeCompare(b.start_at) || a.id.localeCompare(b.id))
    // When they were won: the journey's word for it, else the visit they were won at (deals-figures.ts › allClosedDeals).
    const said = (won.get(row.id) ?? []).filter((e) => e.kind === 'won' || (e.kind === 'status' && e.data?.to === 'won')).sort((a, b) => b.at.localeCompare(a.at))[0]
    const wonAt = c.status !== 'won' ? null : said?.at ?? held.filter((v) => v.outcome === 'won').sort((a, b) => b.start_at.localeCompare(a.start_at))[0]?.start_at ?? null
    const team = c.teamId ? people.get(c.teamId) : null
    return [{
      id: feedId(c.id),
      day: dayOf(c.createdAt),
      channel: c.leadForm?.kind === 'instant' ? 'form' : row.channel === 'whatsapp' || row.channel === 'messenger' ? row.channel : 'other',
      ad_id: c.adId && isMetaId(c.adId) ? c.adId : null,
      ad_name: (c.adId && names[c.adId]?.name) || null,
      by: (c.assignedTo && people.get(c.assignedTo)) || null,
      team: team ? teamName({ name: team } as CrmPerson) : null,
      replied_day: replied == null ? null : dayOf(replied),
      status: c.status,
      appts: held.map((v) => ({ booked_day: dayOf(v.created_at), visit_day: dayOf(v.start_at), showed: v.state === 'attended' ? true : v.state === 'no_show' ? false : null, booked_at: momentOf(v.created_at)!, visit_at: momentOf(v.start_at)! })),
      won_day: wonAt ? dayOf(wonAt) : null,
      // The reason's own name; what somebody typed under "Other" is never read.
      lost_reason: c.lost ? lostReasonLabel(c.lost) : null,
      orders: (orders.get(c.id) ?? []).map((o) => ({ id: o.doc, day: o.date, total: amount(o.total) })).sort((a, b) => a.day.localeCompare(b.day) || a.id.localeCompare(b.id)),
      form_lead: formLead(row),
      open: `${f.origin}/member?page=account&view=crm&chat=${c.id}`,
    }]
  })
}

/** The orders that count and are linked to no CRM customer, day by day, signed from `since` on (every day when none is named). */
export function unlinkedOrders(orders: readonly CrmOrder[], since: string | null): UnlinkedDay[] {
  const days = new Map<string, UnlinkedDay>()
  for (const o of orders) {
    if (o.contact || (since && o.date < since)) continue
    const d = days.get(o.date) ?? { day: o.date, count: 0, total: 0 }
    days.set(o.date, { day: o.date, count: d.count + 1, total: amount(d.total + o.total) })
  }
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day))
}

// ── Who they are ────────────────────────────────────────────────────────────

/** `{ crm, ids }`: at most 200 of the ids the leads route gave. */
export function peopleAsked(body: unknown): { ok: true; crm: FeedCrm; brand: SourceBrand; ids: string[] } | Refused {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return { ok: false, error: 'send { crm, ids }' }
  const { crm, ids } = body as { crm?: unknown; ids?: unknown }
  const which = crmOf(typeof crm === 'string' ? crm : null)
  if (!which.ok) return which
  if (!Array.isArray(ids) || ids.some((id) => typeof id !== 'string')) return { ok: false, error: 'ids must be a list of the ids the leads route gave' }
  if (ids.length > PEOPLE_MAX) return { ok: false, error: `at most ${PEOPLE_MAX} ids at a time` }
  const asked = [...new Set((ids as string[]).map((id) => id.trim()))]
  if (asked.some((id) => !id.startsWith('c_') || !UUID.test(id.slice(2)))) return { ok: false, error: 'ids must be a list of the ids the leads route gave' }
  return { ok: true, crm: which.crm, brand: which.brand, ids: asked.map((id) => id.slice(2)) }
}

/** Each one's name and number as the CRM shows them, by the id the leads route gave. */
export function peopleOf(rows: readonly PersonRow[]): Record<string, { name: string; phone: string }> {
  return Object.fromEntries(rows.map((r) => {
    const c = samePerson({ id: r.id, ad_source_id: null, name: r.name, phone: r.phone, created_at: new Date(0).toISOString() })
    return [feedId(r.id), { name: c.name, phone: c.phone }]
  }))
}
