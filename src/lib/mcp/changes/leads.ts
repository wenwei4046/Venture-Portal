import { CHANNEL_LABEL } from '@/lib/leads/channel'
import { handedTo, SALES_GROUP, visitDay } from '@/lib/leads/handoff'
import { findPhone, formatPhone } from '@/lib/leads/phone'
import type { Read } from '@/lib/leads/server'
import { STAGE_LABEL, stageOf, stageReached, type LeadStage, type SetStage } from '@/lib/leads/stage'
import { LEAD_LANGUAGES, type LeadCardFields, type LeadContact, type LeadLabelChip, type LeadThread } from '@/lib/leads/types'
import { VISIT_SOURCES, amountOf, blankVisit, draftOf, phoneText, sourceLabel, statusLabel, visitProblem, whySaid, type LeadVisit, type VisitDraft, type VisitStatus } from '@/lib/leads/visits'
import { officeDay } from '@/lib/office-time'
import type { Card, CardLine } from '../card'
import { change, mayDo, type PortalChange } from '../change'
import { ToolProblem, needChoice, needText, needWords, optionalChoice, optionalDay, text, words, type ToolContext } from '../tool'
import { leadOf, readPlaces } from '../toolkit/leads'
import { plain, list, rm, theOne } from './shape'

/** Lead View (2026-12-26): a customer's card, labels, status and salesperson, a reply, and the showrooms' own log of who came. */

const INBOX = ['/leads'] as const
const LEADS_PAGE = ['/leads/list'] as const
const edits = mayDo(INBOX, 'leads', 'edit')
const editsList = mayDo(LEADS_PAGE, 'leads', 'edit')

const CUSTOMER = needText('Their name, their phone number, or the id another Lead View tool gave.')
const inInbox = (id: string) => `/leads?c=${id}`

type Said<T> = { ok: true; data: T } | { ok: false; reason: string }
function got<T>(read: Read<T> | Said<T>): T {
  if (!read.ok) throw new ToolProblem(read.reason)
  return read.data
}
const actions = () => import('@/lib/leads/actions')

async function threadNow(id: string): Promise<LeadThread> {
  const thread = got(await (await import('@/lib/leads/server')).loadThread(id))
  if (!thread) throw new ToolProblem('That conversation is gone, or it is not open to this account.')
  return thread
}
const leadNow = async (id: string): Promise<LeadContact> => (await threadNow(id)).contact
const nameOf = (c: Pick<LeadContact, 'name' | 'phone'>) => c.name || (c.phone ? formatPhone(c.phone) : 'No name')

// ── Their card ──────────────────────────────────────────────────────────────

/** The card's fields as CustomerPanel names them, each no longer than lead_save_card keeps. */
const FIELDS: ReadonlyArray<{ key: keyof LeadCardFields; label: string; most: number }> = [
  { key: 'name', label: 'Name', most: 80 }, { key: 'phone', label: 'Phone', most: 30 }, { key: 'interest', label: 'Interest', most: 120 }, { key: 'budget', label: 'Budget', most: 60 },
  { key: 'showroom', label: 'Showroom', most: 60 }, { key: 'preferredTime', label: 'Visit', most: 60 }, { key: 'language', label: 'Language', most: 20 },
  { key: 'specialRequest', label: 'Special request', most: 500 }, { key: 'note', label: 'Note', most: 1000 },
]
const kept = (c: LeadContact, key: keyof LeadCardFields): string => c[key] ?? ''
const drawn = (key: keyof LeadCardFields, value: string) => (key === 'phone' ? formatPhone(value) : key === 'preferredTime' && value ? visitDay(value) : value)

// ── Labels ──────────────────────────────────────────────────────────────────

const labelNames = (labels: readonly Pick<LeadLabelChip, 'name'>[]) => labels.map(l => l.name).join(', ')
/** Their labels with some put on and some taken off, in Customer Service's order. */
const labelled = (all: readonly LeadLabelChip[], now: readonly LeadLabelChip[], s: { add: string[]; off: string[] }) =>
  all.filter(l => (now.some(n => n.id === l.id) || s.add.includes(l.id)) && !s.off.includes(l.id))
const labelsNow = async () => got(await (await import('@/lib/leads/server')).loadLabels())

// ── Status ──────────────────────────────────────────────────────────────────

const STATUS = { handed_over: 'handed', contacted: 'contacted', came: 'came', closed: 'closed' } as const satisfies Readonly<Record<string, SetStage>>
const STEPS: readonly LeadStage[] = ['handed', 'contacted', 'appt', 'came', 'closed']
type Status = keyof typeof STATUS | 'lost' | 'open_again'

/** What the database would refuse, said before anybody is asked for a yes (lead_set_stage, lead_mark_lost). */
function mustTake(c: LeadContact, status: Status) {
  if (status === 'open_again') {
    if (!c.lostAt) throw new ToolProblem(`${nameOf(c)} is not lost: ${STAGE_LABEL[stageOf(c)]}.`)
  } else if (status === 'lost') {
    if (c.lostAt) throw new ToolProblem(`${nameOf(c)} is lost already.`)
    if (!c.phone) throw new ToolProblem('A customer with no phone yet is not a lead to lose.')
    if (c.closedAt) throw new ToolProblem('This lead is closed: it bought.')
  } else if (!c.handedAt) throw new ToolProblem('Hand the lead over first: hand_over_lead.')
}

// ── A showroom visit ────────────────────────────────────────────────────────

const VISIT = {
  day: optionalDay('The day they came, YYYY-MM-DD.'),
  customer: text('The customer’s name.'),
  phone: text('Their phone number.'),
  salesperson: text('Who served them.'),
  brand: text('The brand they looked at.'),
  source: optionalChoice('Where they heard of us.', VISIT_SOURCES.map(([k]) => k)),
  asked_about: words('What they asked about.', 500),
  remarks: words('Remarks.', 500),
  price_offered: text('RM.'),
  status: optionalChoice('How it stands.', ['follow_up', 'close_sales', 'not_buying']),
  bought_on: optionalDay('The day they bought, YYYY-MM-DD.'),
  order_no: text('The order’s number.'),
  items: words('What they bought.', 500),
  sales: text('The sale, RM.'),
  why: words('Why they bought — or, of a follow_up or not_buying, why they have not. What was said of an earlier status is kept by itself.', 500),
} as const
const DRAFT = {
  day: 'visitOn', customer: 'name', phone: 'phone', salesperson: 'salesPerson', brand: 'brand', source: 'source', asked_about: 'products', remarks: 'remarks', price_offered: 'priceOffered',
  status: 'status', bought_on: 'purchaseOn', order_no: 'orderNo', items: 'items', sales: 'sales', why: 'purchaseReason',
} as const satisfies Readonly<Record<keyof typeof VISIT, keyof VisitDraft>>
const LABELS: Readonly<Partial<Record<keyof VisitDraft, string>>> = {
  visitOn: 'Came', name: 'Customer', phone: 'Phone', salesPerson: 'Salesperson', brand: 'Brand', source: 'Source', products: 'Asked about', remarks: 'Remarks', priceOffered: 'Price offered',
  status: 'Status', purchaseOn: 'Bought', orderNo: 'Order', items: 'Items', sales: 'Sales', purchaseReason: 'Why',
}
type VisitPatch = Partial<Record<keyof VisitDraft, string>>

/** What was said of the visit, by the form's own names; amounts as its database takes them. */
function patchOf(a: Partial<Record<keyof typeof VISIT, string | undefined>>): VisitPatch {
  const patch: VisitPatch = {}
  for (const key of Object.keys(DRAFT) as Array<keyof typeof DRAFT>) if (a[key] !== undefined) patch[DRAFT[key]] = a[key]
  for (const key of ['priceOffered', 'sales'] as const) {
    if (patch[key] === undefined) continue
    const amount = amountOf(patch[key])
    if (!amount) throw new ToolProblem(`${LABELS[key]} is an amount in ringgit.`)
    patch[key] = amount
  }
  if (patch.phone !== undefined) patch.phone = findPhone(patch.phone) ?? patch.phone.replace(/\D/g, '')
  return patch
}
const visitWord = (key: keyof VisitDraft, value: string): string | undefined =>
  !value ? undefined
    : key === 'phone' ? phoneText(value) : key === 'source' ? sourceLabel(value) : key === 'status' ? statusLabel(value)
      : key === 'priceOffered' || key === 'sales' ? rm(Number(value)) : value
/** A line for each field that changes; of a new visit, for each it has. */
const visitLines = (now: VisitDraft, was: VisitDraft | null): CardLine[] =>
  (Object.keys(LABELS) as Array<keyof VisitDraft>).flatMap(key => {
    const after = visitWord(key, String(now[key])), before = was ? visitWord(key, String(was[key])) : undefined
    return after === before ? [] : [{ label: LABELS[key]!, ...(before ? { before } : {}), after: after ?? 'None' }]
  })
function checked(draft: VisitDraft): VisitDraft {
  const problem = visitProblem(draft)
  if (problem) throw new ToolProblem(problem)
  return draft
}
/** Another status, and nothing said of why: what was said of the one before is not this one's. */
function withWhy(patch: VisitPatch, was: LeadVisit): VisitPatch {
  const purchaseReason = whySaid(was.whys, (patch.status ?? was.status) as VisitStatus)
  return patch.purchaseReason !== undefined || purchaseReason === was.purchaseReason ? patch : { ...patch, purchaseReason }
}
/** The visit as it was, for what changes of it: why, as it was said of the status it is to have. */
const wasOf = (was: LeadVisit, now: VisitDraft): VisitDraft => ({ ...draftOf(was), purchaseReason: whySaid(was.whys, now.status) })
/** A closed sale without its day was bought the day it is told. */
const withDay = (draft: VisitDraft, today: string): VisitDraft => (draft.status === 'close_sales' && !draft.purchaseOn ? { ...draft, purchaseOn: today } : draft)

const visitsBetween = async (from: string, to: string) => got(await (await import('@/lib/leads/server')).loadVisits(from, to))
const yearBefore = (today: string) => officeDay(today).subtract(1, 'year').format('YYYY-MM-DD')
const visitName = (v: Pick<LeadVisit, 'name' | 'phone' | 'visitOn'>) => `${v.name || phoneText(v.phone)}, ${v.visitOn}`
/** A visit of the last year, by its id, or by whose it was. */
async function visitOf(asked: string, today: string): Promise<LeadVisit> {
  const all = await visitsBetween(yearBefore(today), today), one = all.find(v => v.id === asked.toLowerCase())
  if (one) return one
  const digits = findPhone(asked), theirs = digits ? all.filter(v => v.phone === digits) : []
  if (theirs.length > 1) throw new ToolProblem(`${asked} came ${theirs.length} times. Give the id of one: ${theirs.map(v => `${visitName(v)} (id ${v.id})`).join('; ')}`)
  return theirs[0] ?? theOne(asked, all, visitName, 'showroom visit')
}
async function visitNow(id: string, today: string): Promise<LeadVisit> {
  const visit = (await visitsBetween(yearBefore(today), today)).find(v => v.id === id)
  if (!visit) throw new ToolProblem('That visit is gone.')
  return visit
}

// ── The changes ─────────────────────────────────────────────────────────────

const base = { area: 'Lead View', risk: 'normal' } as const

export const LEAD_CHANGES: readonly PortalChange[] = [
  change({
    ...base,
    name: 'update_lead',
    title: 'Save a customer’s details',
    about: 'Saves what a Lead View customer said on their card. What is left out stays.',
    also: 'edit lead card phone interest budget showroom visit date note language',
    pages: INBOX,
    may: edits,
    input: {
      customer: CUSTOMER,
      name: text('Their name.'),
      phone: text('Their phone number.'),
      interest: text('What they want.'),
      budget: text('Their budget.'),
      showroom: text('The showroom they will come to.'),
      visit_day: optionalDay('The day they will come, YYYY-MM-DD.'),
      language: optionalChoice('The language they speak.', LEAD_LANGUAGES),
      special_request: words('Anything special.', 500),
      note: words('The whole note: it takes the place of the one there.', 1000),
    },
    async settle(a) {
      const id = await leadOf(a.customer), c = await leadNow(id)
      const phone = a.phone === undefined ? undefined : findPhone(a.phone) ?? a.phone
      if (phone !== undefined && !/\d.*\d.*\d/.test(phone)) throw new ToolProblem('phone is a phone number.')
      const said: LeadCardFields = { name: a.name, phone, interest: a.interest, budget: a.budget, showroom: a.showroom, preferredTime: a.visit_day, language: a.language, specialRequest: a.special_request, note: a.note }
      const fields: Record<string, string> = {}
      for (const { key, label, most } of FIELDS) {
        const value = said[key]
        if (value === undefined || value === kept(c, key)) continue
        if (value.length > most) throw new ToolProblem(`${label} is ${most} characters at most.`)
        fields[key] = value
      }
      if (!Object.keys(fields).length) throw new ToolProblem('Their card says that already.')
      return { id, fields }
    },
    async card(s): Promise<Card> {
      const c = await leadNow(s.id)
      const lines = FIELDS.filter(f => f.key in s.fields).map(f => ({ label: f.label, ...(kept(c, f.key) ? { before: drawn(f.key, kept(c, f.key)) } : {}), after: drawn(f.key, s.fields[f.key]) }))
      return { title: `Save ${nameOf(c)}’s details`, lines }
    },
    async run(s) {
      got(await (await actions()).saveLeadCard(s.id, s.fields))
      return { said: 'Saved on their card.', path: inInbox(s.id) }
    },
  }),
  change({
    ...base,
    name: 'label_lead',
    title: 'Label a customer',
    about: 'Puts labels on a Lead View customer, or takes them off.',
    also: 'tag add remove labels lead',
    pages: INBOX,
    may: edits,
    input: { customer: CUSTOMER, add: text('Labels to put on, with commas between.'), take_off: text('Labels to take off, with commas between.') },
    async settle(a) {
      const id = await leadOf(a.customer)
      const [c, all] = await Promise.all([leadNow(id), labelsNow()]), now = c.labels ?? []
      const s = { id, add: list(a.add).map(n => theOne(n, all, l => l.name, 'label').id), off: list(a.take_off).map(n => theOne(n, now, l => l.name, 'label on them').id) }
      if (!s.add.length && !s.off.length) throw new ToolProblem(`Name a label. There are: ${labelNames(all)}.`)
      if (labelNames(labelled(all, now, s)) === labelNames(labelled(all, now, { add: [], off: [] }))) throw new ToolProblem('They are labelled like that already.')
      return s
    },
    async card(s): Promise<Card> {
      const [c, all] = await Promise.all([leadNow(s.id), labelsNow()]), now = c.labels ?? []
      return { title: `Label ${nameOf(c)}`, lines: [{ label: 'Labels', ...(now.length ? { before: labelNames(labelled(all, now, { add: [], off: [] })) } : {}), after: labelNames(labelled(all, now, s)) || 'None' }] }
    },
    async run(s) {
      const [c, all] = await Promise.all([leadNow(s.id), labelsNow()])
      got(await (await actions()).setLeadLabels(s.id, labelled(all, c.labels ?? [], s).map(l => l.id)))
      return { said: 'Labelled.', path: inInbox(s.id) }
    },
  }),
  change({
    ...base,
    name: 'set_lead_status',
    title: 'Set how far a lead has got',
    about: 'Moves a lead that was handed over: contacted, came, closed with its sale; or marks it lost, or open again. An appointment is a day and a time: a person books it on Lead View’s Calendar.',
    also: 'stage progress lost won sale closed reopen follow up',
    pages: LEADS_PAGE,
    may: editsList,
    input: {
      customer: CUSTOMER,
      status: needChoice('Where it stands now.', [...(Object.keys(STATUS) as Array<keyof typeof STATUS>), 'lost', 'open_again']),
      sale: text('Closed: the sale, RM.'),
      reason: text('Lost: why.'),
    },
    async settle(a) {
      const id = await leadOf(a.customer), c = await leadNow(id), status: Status = a.status
      mustTake(c, status)
      const sale = a.sale === undefined ? null : amountOf(a.sale)
      if (sale === '' || (a.sale !== undefined && sale === null)) throw new ToolProblem('sale is an amount in ringgit.')
      if (sale !== null && status !== 'closed') throw new ToolProblem('A sale is for a closed lead.')
      if (status === 'lost' && !a.reason) throw new ToolProblem('Give reason: why it was lost.')
      if (status in STATUS && STATUS[status as keyof typeof STATUS] === stageOf(c) && (sale === null || Number(sale) === Number(c.saleValue ?? NaN))) throw new ToolProblem(`It stands there already: ${STAGE_LABEL[stageOf(c)]}.`)
      return { id, status, sale: sale === null ? null : Number(sale), reason: status === 'lost' ? a.reason! : null }
    },
    async card(s): Promise<Card> {
      const c = await leadNow(s.id)
      mustTake(c, s.status)
      const after = s.status === 'lost' ? 'lost' : s.status === 'open_again' ? stageReached(c) : STATUS[s.status]
      const back = s.status in STATUS && STEPS.indexOf(after) < STEPS.indexOf(stageReached(c))
      return {
        title: `${nameOf(c)}: ${STAGE_LABEL[after]}`,
        lines: [
          { label: 'Status', before: STAGE_LABEL[stageOf(c)], after: STAGE_LABEL[after] },
          ...(s.sale !== null ? [{ label: 'Sale', ...(c.saleValue ? { before: rm(Number(c.saleValue)) } : {}), after: rm(s.sale) }] : []),
          ...(s.reason ? [{ label: 'Reason', after: s.reason }] : []),
        ],
        also: back ? ['The later steps are taken off, with their days and the sale.'] : [],
      }
    },
    async run(s) {
      const { markLeadLost, reopenLead, setLeadStage } = await actions()
      got<unknown>(s.status === 'lost' ? await markLeadLost(s.id, s.reason ?? '') : s.status === 'open_again' ? await reopenLead(s.id) : await setLeadStage(s.id, STATUS[s.status], s.sale))
      return { said: 'Its status is saved.', path: inInbox(s.id) }
    },
  }),
  change({
    ...base,
    name: 'hand_over_lead',
    title: 'Hand a lead to sales',
    about: 'Records who a lead with a phone number is handed to: one of its brand’s salespeople, or the sales group.',
    also: 'handover give salesperson pass lead sales group',
    pages: INBOX,
    may: edits,
    input: { customer: CUSTOMER, to: text('The salesperson, by name. The brand’s sales group when left out.') },
    async settle(a) {
      const id = await leadOf(a.customer), [c, { config }] = await Promise.all([leadNow(id), readPlaces()])
      if (!c.phone) throw new ToolProblem('Get the customer’s phone before handing them over.')
      const brand = config.brands.find(b => b.id === c.brandId)
      const to = a.to ? theOne(a.to, brand?.sales ?? [], x => x.name, `salesperson of ${brand?.name ?? 'this brand'}`) : null
      if (c.handedAt && c.handedSalesId === (to?.id ?? null)) throw new ToolProblem(`${nameOf(c)} is with ${handedTo(c)} already.`)
      return { id, to: to?.id ?? null }
    },
    async card(s): Promise<Card> {
      const [c, { config }] = await Promise.all([leadNow(s.id), readPlaces()]), before = handedTo(c)
      const to = s.to === null ? null : config.brands.find(b => b.id === c.brandId)?.sales.find(x => x.id === s.to)
      if (to === undefined) throw new ToolProblem('That salesperson is not on the brand’s list any more.')
      return {
        title: `Hand over ${nameOf(c)}`,
        lines: [
          { label: 'To', ...(before ? { before } : {}), after: to ? [to.name, to.showroom].filter(Boolean).join(' · ') : SALES_GROUP },
          { label: 'Phone', after: formatPhone(c.phone) },
        ],
        also: ['Nobody is messaged: the person sends it on WhatsApp from the Inbox.'],
      }
    },
    async run(s) {
      const { handLeadOver, handLeadToGroup } = await actions()
      got<unknown>(s.to === null ? await handLeadToGroup(s.id) : await handLeadOver(s.id, s.to))
      return { said: 'Handed over.', path: inInbox(s.id) }
    },
  }),
  change({
    ...base,
    name: 'assign_lead_chat',
    title: 'Give a chat to somebody',
    about: 'Gives a Lead View chat to one person of Customer Service, or back to nobody.',
    also: 'assign cs agent conversation owner take over',
    pages: INBOX,
    may: mayDo(INBOX, 'leads', 'manage'),
    input: { customer: CUSTOMER, to: needText('Who answers it, by name; “nobody” gives it back.') },
    async settle(a) {
      const id = await leadOf(a.customer), c = await leadNow(id)
      const to = plain(a.to) === 'nobody' ? null : theOne(a.to, got(await (await actions()).leadAgents()), x => x.name, 'person of Customer Service')
      if ((c.assignedTo ?? null) === (to?.id ?? null)) throw new ToolProblem(`It is ${to ? `${to.name}’s` : 'nobody’s'} already.`)
      return { id, to: to?.id ?? null }
    },
    async card(s): Promise<Card> {
      const [c, all] = await Promise.all([leadNow(s.id), s.to === null ? null : (await actions()).leadAgents()])
      const to = s.to === null ? 'Nobody' : got(all!).find(x => x.id === s.to)?.name
      if (!to) throw new ToolProblem('That person answers no chats any more.')
      return { title: `Give ${nameOf(c)}’s chat to ${s.to === null ? 'nobody' : to}`, lines: [{ label: 'Answered by', before: c.assignedName || 'Nobody', after: to }] }
    },
    async run(s) {
      got(await (await actions()).assignLead(s.id, s.to))
      return { said: s.to === null ? 'Given back to nobody.' : 'Given.', path: inInbox(s.id) }
    },
  }),
  change({
    ...base,
    risk: 'high',
    name: 'reply_to_lead',
    title: 'Reply to a customer',
    about: 'Sends a message to a Lead View customer, from the brand’s own Messenger, Instagram or WhatsApp.',
    also: 'answer send message chat customer reply inbox',
    pages: INBOX,
    may: mayDo(INBOX, 'leads', 'create'),
    input: { customer: CUSTOMER, message: needWords('The words, as the customer will read them.', 2000) },
    async settle(a) {
      return { id: await leadOf(a.customer), message: a.message }
    },
    async card(s): Promise<Card> {
      const [{ contact: c, messages }, { places }, { messengerWindow }, { windowOpen }] = await Promise.all([
        threadNow(s.id), readPlaces(), import('@/lib/messenger/send'), import('@/lib/whatsapp/send'),
      ])
      if (c.blockedAt) throw new ToolProblem(`${nameOf(c)} is blocked.`)
      const wrote = messages.filter(m => m.direction === 'in').map(m => m.at).sort().at(-1) ?? null
      if (!c.isTest && (c.channel === 'whatsapp' ? !windowOpen(wrote) : messengerWindow(wrote) === 'shut')) throw new ToolProblem(`It is too long since ${nameOf(c)} last wrote: ${CHANNEL_LABEL[c.channel]} takes no reply now.`)
      return { title: `Reply to ${nameOf(c)}`, lines: [{ label: 'From', after: [places.brand(c.brandId), CHANNEL_LABEL[c.channel]].filter(Boolean).join(' · ') }, { label: 'Message', after: s.message }], also: ['The customer gets it at once.'] }
    },
    async run(s) {
      const { notSent } = got(await (await actions()).replyToLead(s.id, s.message))
      if (notSent) throw new ToolProblem(`It is in the chat, but did not reach the customer: ${notSent}`)
      return { said: 'Sent to the customer.', path: inInbox(s.id) }
    },
  }),
  change({
    ...base,
    name: 'log_showroom_visit',
    title: 'Log a showroom visit',
    about: 'Writes down a customer who came to a showroom, and the sale when they bought.',
    also: 'walk in visitor add visit sale showroom log customer came',
    pages: LEADS_PAGE,
    may: editsList,
    input: { outlet: needText('The showroom, by name.'), ...VISIT },
    async settle({ outlet, ...a }, ctx: ToolContext) {
      const { places } = await readPlaces(), at = theOne(outlet, places.outlets, o => o.name, 'showroom')
      if (!a.source) throw new ToolProblem(`Give source: ${VISIT_SOURCES.map(([k]) => k).join(', ')}.`)
      return { draft: checked(withDay({ ...blankVisit(at.id, ctx.today), ...patchOf(a) } as VisitDraft, ctx.today)) }
    },
    async card(s): Promise<Card> {
      const { places } = await readPlaces(), outlet = places.outlet(s.draft.outletId)
      if (!outlet) throw new ToolProblem('That showroom is gone.')
      return { title: `Log a visit to ${outlet}`, lines: visitLines(s.draft, null) }
    },
    async run(s) {
      const visit = got(await (await actions()).saveVisit(null, s.draft))
      return { said: `Logged: ${visitName(visit)}.`, path: `/leads/list?v=visits&m=${visit.visitOn.slice(0, 7)}` }
    },
  }),
  change({
    ...base,
    name: 'update_showroom_visit',
    title: 'Change a showroom visit',
    about: 'Changes a visit in the showrooms’ log, or closes its sale. What is left out stays.',
    also: 'edit visit bought closed sale not buying follow up showroom log',
    pages: LEADS_PAGE,
    may: editsList,
    input: { visit: needText('Its id from lead_showroom_visits, or the customer’s name or phone.'), ...VISIT },
    async settle({ visit, ...a }, ctx: ToolContext) {
      const was = await visitOf(visit, ctx.today), patch = withWhy(patchOf(a), was)
      const now = checked(withDay({ ...draftOf(was), ...patch } as VisitDraft, ctx.today))
      if (!visitLines(now, wasOf(was, now)).length) throw new ToolProblem('The visit says that already.')
      return { id: was.id, patch: { ...patch, ...(now.purchaseOn !== (was.purchaseOn ?? '') ? { purchaseOn: now.purchaseOn } : {}) } }
    },
    async card(s, ctx): Promise<Card> {
      const [was, { places }] = await Promise.all([visitNow(s.id, ctx.today), readPlaces()])
      const now = checked({ ...draftOf(was), ...s.patch } as VisitDraft)
      return { title: `Change the visit of ${visitName(was)}`, lines: [{ label: 'Showroom', after: places.outlet(was.outletId) ?? '—' }, ...visitLines(now, wasOf(was, now))] }
    },
    async run(s, ctx) {
      const visit = got(await (await actions()).saveVisit(s.id, checked({ ...draftOf(await visitNow(s.id, ctx.today)), ...s.patch } as VisitDraft)))
      return { said: `Saved: ${visitName(visit)}.`, path: `/leads/list?v=visits&m=${visit.visitOn.slice(0, 7)}` }
    },
  }),
]
