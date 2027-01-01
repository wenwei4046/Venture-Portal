import { adLabel } from '@/lib/leads/ads'
import { CHANNEL_LABEL, channelOf } from '@/lib/leads/channel'
import { handedTo } from '@/lib/leads/handoff'
import { BRAND_BRANCH, branchBrand, passesBranch, type LeadOutlet, type OutletFilter } from '@/lib/leads/outlets'
import type { OverviewFigures } from '@/lib/leads/overview'
import { findPhone, formatPhone } from '@/lib/leads/phone'
import type { Read } from '@/lib/leads/server'
import { PROGRESS, STAGE_LABEL, followUp, lastUpdate, stageDays, stageOf, type LeadStage } from '@/lib/leads/stage'
import type { ReplyTemplate, TemplateStep } from '@/lib/leads/template'
import type { LeadBrand, LeadConfig, LeadContact, LeadMessage } from '@/lib/leads/types'
import { officeDay, officeDayStart } from '@/lib/office-time'
import { opensPage, type PageRoute } from '@/lib/page-tabs'
import { can } from '@/lib/permissions'
import { startRead } from '@/lib/start-read'
import type { User } from '@/types'
import { ToolProblem, choice, flag, listTool, needText, text, tool, wholeNumber, type PortalTool, type ToolContext } from '../tool'
import { cut, dayOf, daysAsked, daysOf, groupsOf, howLong, minute, moved, within, type Days, type DaysAsked } from './chats'
import { finds, onPortal, r2, said, sum } from './shape'

/**
 * Lead View as tools (2026-12-26): Customer Service's inbox for the brands' Messenger, Instagram and WhatsApp enquiries.
 * The database keeps every read to the brands and outlets the person works.
 */

const opens = (user: User) => can(user, 'leads')
/** A part of an answer that has a page of its own stays with whoever that page opens for. */
const shows = (ctx: ToolContext, page: PageRoute) => opensPage(ctx.user.tabs, page)

/** What a reader answered, or its own words for why not. */
function got<T>(read: Read<T>): T {
  if (!read.ok) throw new ToolProblem(read.reason)
  return read.data
}
/** What the page draws without when it cannot be read. */
const orNone = <T>(read: Read<T>, none: T): T => (read.ok ? read.data : none)

// ── Brands and outlets, by name ─────────────────────────────────────────────

const BRANCH = text('One brand or one outlet, by name; "none": the chats with no outlet. Every one when left out.')

interface Places {
  brands: Array<Pick<LeadBrand, 'id' | 'name'>>
  outlets: LeadOutlet[]
  brand: (id: string | null | undefined) => string | null
  outlet: (id: string | null | undefined) => string | null
}
const placesOf = (brands: Places['brands'], outlets: LeadOutlet[]): Places => {
  const names = new Map([...brands, ...outlets].map(x => [x.id, x.name])), nameOf = (id: string | null | undefined) => (id ? names.get(id) ?? null : null)
  return { brands, outlets, brand: nameOf, outlet: nameOf }
}
export async function readPlaces(): Promise<{ config: LeadConfig; places: Places }> {
  const { loadLeadConfig, loadOutlets } = await import('@/lib/leads/server')
  const [config, outlets] = await Promise.all([loadLeadConfig(), loadOutlets()])
  return { config: got(config), places: placesOf(got(config).brands, orNone(outlets, [])) }
}

/** A name without what people leave out of it: "2990's" is 2990s, "Carres" is Carress. */
const bare = (name: string) => name.toLowerCase().replace(/['’]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean).map(w => w.replace(/(?<=..)s+$/, ''))

/** What a name stands for in the pages' Branch menu: a whole brand, one outlet, or the chats with none. */
function branchOf(places: Places, asked: string | undefined): OutletFilter {
  if (!asked) return 'all'
  const wanted = bare(asked)
  if (['none', 'no outlet', 'no branch'].includes(wanted.join(' '))) return 'none'
  const lists = [places.brands.map(b => ({ name: b.name, value: BRAND_BRANCH + b.id })), places.outlets.map(o => ({ name: o.name, value: o.id }))]
  const ways = [(name: string) => bare(name).join(' ') === wanted.join(' '), (name: string) => wanted.every(w => bare(name).some(n => n.startsWith(w)))]
  for (const way of ways) for (const list of lists) {
    const found = list.filter(x => way(x.name))
    if (found.length === 1) return found[0].value
    if (found.length > 1) throw new ToolProblem(`Which ${asked}: ${found.map(x => x.name).join(', ')}?`)
  }
  throw new ToolProblem(`No brand or outlet is called ${asked}. The brands: ${lists[0].map(b => b.name).join(', ')}. The outlets: ${lists[1].map(o => o.name).join(', ')}.`)
}
/** Where a page goes by brand alone, an outlet stands for its brand. Null: every one. */
const brandOf = (places: Places, asked: string | undefined) => branchBrand(places.outlets, branchOf(places, asked))

// ── Days ────────────────────────────────────────────────────────────────────

const daysIn = (d: Days) => officeDay(d.to).diff(officeDay(d.from), 'day') + 1
/** A quarter is the longest the pages offer by name; every lead's own card is read for it. */
const QUARTER = 92
const YEAR = 366

function askedDays(a: DaysAsked, today: string, most: number): Days {
  const days = daysOf(a, today)
  if (daysIn(days) <= most) return days
  if (a.period === 'all_time' && !a.from && most === YEAR) return { from: moved(days.to, 1 - YEAR), to: days.to }
  throw new ToolProblem(`${most === YEAR ? 'A year' : 'Three months'} at most in one answer: give from and to.`)
}
/** The pages' own words for some days: both ends in. */
const pageDays = (d: Days) => ({ r: 'custom', from: d.from, to: d.to })

// ── A lead ──────────────────────────────────────────────────────────────────

/** What names a customer in every list: `id` is what lead_conversation takes. */
const headOf = (places: Places, c: LeadContact) => ({
  id: c.id, customer: c.name || 'No name', phone: c.phone ? formatPhone(c.phone) : null,
  brand: places.brand(c.brandId), outlet: places.outlet(c.outletId), channel: CHANNEL_LABEL[channelOf(c)], ad: adLabel(c) ? cut(adLabel(c), 80) : null,
})
const whereOf = (places: Places, c: LeadContact) => places.outlet(c.outletId) ?? `${places.brand(c.brandId) ?? 'No brand'} · no outlet`

/** The conversation that is meant, by its id, a phone number or a name; several of them: asked back, each with its id. */
export async function leadOf(asked: string, placesNow: () => Promise<Places> = async () => (await readPlaces()).places): Promise<string> {
  if (/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(asked)) return asked.toLowerCase()
  const { readMoreChats } = await import('@/lib/leads/actions')
  const digits = asked.replace(/\D/g, '').replace(/^60(?=1)/, '0'), number = findPhone(asked) ?? (digits.length >= 5 && !/\p{L}/u.test(asked) ? digits : null)
  // The search takes a moment to look before; every chat is before this one.
  const all = got(await readMoreChats(number ?? asked, '9999-12-31T00:00:00Z')).filter(c => (number ? (c.phone ?? '').includes(number) : finds(asked, c.name)))
  const same = all.filter(c => c.name.trim().toLowerCase() === asked.toLowerCase()), found = same.length ? same : all
  if (found.length === 1) return found[0].id
  if (!found.length) throw new ToolProblem(`No enquiry is from ${asked}. A Messenger customer goes by their Facebook name; lead_customers lists them by days, outlet and ad.`)
  const places = await placesNow()
  const some = found.slice(0, 10).map(c => `${c.name}${c.phone ? ` ${formatPhone(c.phone)}` : ''} at ${whereOf(places, c)}, last wrote ${dayOf(c.lastAt)} (id ${c.id})`)
  throw new ToolProblem(`${found.length} enquiries match ${asked}. Give the id of one: ${some.join('; ')}${found.length > 10 ? '; …' : ''}`)
}

const STATUS = {
  no_phone: 'nophone', not_handed_over: 'new', handed_over: 'handed', contacted: 'contacted', appointment: 'appt', came: 'came', closed: 'closed', lost: 'lost',
} as const satisfies Readonly<Record<string, LeadStage>>
type Status = keyof typeof STATUS

/** The Leads page's function hands its newest 5,000 and no word that there were more. */
const MOST_LEADS = 5000

// ── What a template and a rule say ──────────────────────────────────────────

const nextName = (steps: readonly TemplateStep[], id: string | null | undefined): string => {
  if (!id) return 'the end'
  if (id === 'person') return 'a person'
  const i = steps.findIndex(s => s.id === id)
  return i < 0 ? 'a step that is gone' : steps[i].name?.trim() || `step ${i + 1}`
}

/** The kept templates as Reply templates reads them: the newer words may be absent. */
const templatesOf = (flows: ReadonlyArray<{ id: string; name: string }>) => flows as unknown as readonly ReplyTemplate[]

// ── The tools ───────────────────────────────────────────────────────────────

export const LEADS: readonly PortalTool[] = [
  tool({
    name: 'lead_insight',
    title: 'Insight · Performance Overview',
    area: 'Lead View',
    about: 'Lead View over some days: enquiries and phones got, who replied first and how fast, and for each outlet its showroom visits, orders, sales, ad spend, cost per lead and ROAS. Handed to sales, came and closed count only what Customer Service marked on a lead; visits, orders and sales come from Showroom visits. First replies are those sent from Lead View: one sent in Business Suite is not among them. Longer than three months, the outlets\' figures alone.',
    also: 'overview summary dashboard report how many leads enquiries inquiry funnel conversion cpl roas cost per lead branch trend first response time',
    pages: ['/leads/insight'],
    may: opens,
    input: { branch: BRANCH, ...daysAsked('this_month') },
    async run(a, ctx) {
      const [{ loadInsightMore, loadLeadList, loadOverview }, { byReplyOf, rate, trendLabel, trendOf }, { figuresOf, hasFigures }, { VISIT_SOURCES }] = await Promise.all([
        import('@/lib/leads/server'), import('@/lib/leads/insight'), import('@/lib/leads/overview'), import('@/lib/leads/visits'),
      ])
      const days = askedDays(a, ctx.today, YEAR), n = daysIn(days), near = n <= QUARTER
      const [{ config, places }, overview, list, more] = await Promise.all([
        readPlaces(), loadOverview(days.from, days.to), near ? loadLeadList(days.from, moved(days.to, 1)) : null, near ? loadInsightMore(days.from, days.to) : null,
      ])
      const branch = branchOf(places, a.branch), data = got(overview)
      const chats = list ? got(list).filter(c => !c.isTest && passesBranch(branch, c.outletId, c.brandId)) : []
      const ours = new Set(chats.map(c => c.id)), replies = more ? orNone(more, { replies: [], steps: [] }).replies.filter(r => ours.has(r.contactId ?? '')) : []
      const trend = trendOf(chats, days.from, days.to)

      // Spend is kept day by day as somebody opens the page; a day nobody read is a day it leaves out.
      const accounts = data.accounts.filter(x => !x.hidden), read = accounts.map(x => x.days ?? 0), lastRead = accounts.map(x => x.fetchedAt ?? '').sort().at(-1)
      const whole = read.every(d => d >= n)
      const parts = (x: number | null) => (x === null ? null : r2(x * 100)), ringgit = (x: number | null) => (x === null ? null : r2(x))
      const figures = (f: OverviewFigures, phones: number) => said({
        enquiries: f.inquiries, got_phone: near ? phones : null,
        showroom_visits: f.visits, visits_per_enquiry_percent: parts(f.visitRate), orders: f.orders, orders_per_visit_percent: parts(f.conversion),
        sales: r2(f.sales), average_order: ringgit(f.aov),
        ad_spend: r2(f.spend), ad_spend_for_leads: r2(f.funnel),
        ...(whole ? { cost_per_lead: ringgit(f.cpl), cost_per_order: ringgit(f.cpa), sales_per_ringgit_of_ads: ringgit(f.roas) } : {}),
        by_source: f.visits || f.orders ? Object.fromEntries(VISIT_SOURCES.filter(([k]) => f.visitsBy[k] || f.salesBy[k]).map(([k, label]) => [label, { visits: f.visitsBy[k], sales: r2(f.salesBy[k]) }])) : null,
      })
      const phonesAt = (keep: (outletId: string | null) => boolean) => chats.filter(c => c.phone && keep(c.outletId ?? null)).length
      const among = places.outlets.filter(o => passesBranch(branch, o.id, o.brandId)), here = new Set(among.map(o => o.id))
      const outlets = among.map(o => ({ o, f: figuresOf(data, id => id === o.id, n) })), none = figuresOf(data, id => id === null, n)
      const inAll = (id: string | null) => branch === 'all' || (id === null ? branch === 'none' : here.has(id))
      return said({
        days,
        branch: a.branch ? (branch === 'none' ? 'No outlet' : places.brand(branch.replace(BRAND_BRANCH, ''))) : 'All',
        chats: near ? {
          started: chats.length, got_phone: chats.filter(c => c.phone).length, got_phone_percent: rate(chats.filter(c => c.phone).length, chats.length),
          handed_to_sales: chats.filter(c => c.handedAt).length, came_to_showroom: chats.filter(c => c.cameAt || c.shown === 'came').length, closed: chats.filter(c => c.closedAt).length,
        } : null,
        first_reply_from_lead_view: replies.length ? {
          by: byReplyOf(replies).filter(r => r.chats).map(r => said({ who: r.label, chats: r.chats, got_phone_percent: r.rate, middle_reply_time: r.speed })),
          no_reply_from_lead_view: replies.filter(r => !r.by).length,
        } : null,
        total: figures(figuresOf(data, inAll, n), phonesAt(inAll)),
        by_outlet: [
          ...outlets.filter(x => hasFigures(x.f)).map(x => ({ outlet: x.o.name, brand: places.brand(x.o.brandId), ...figures(x.f, phonesAt(id => id === x.o.id)) })),
          ...(branch === 'all' && hasFigures(none) ? [{ outlet: 'No outlet', ...figures(none, phonesAt(id => id === null)) }] : []),
        ],
        nothing_in_these_days: outlets.filter(x => !hasFigures(x.f)).map(x => x.o.name),
        ad_spend_read: accounts.length ? said({
          includes: '8% service tax', last_read_from_meta: lastRead ? minute(lastRead) : 'Never', days_read: Math.min(...read), days_in_period: n,
          accounts_on_no_outlet: accounts.filter(x => !x.outletId).map(x => x.name),
          note: whole ? null : 'Part of the period\'s ad spend was never read from Meta, so what is divided by it is left out. Opening Performance Overview in the portal reads it (Lead View · Manage); ask again after.',
        }) : null,
        by_day: near && n > 1 && n <= 31 ? trend.keys.map((day, i) => ({ day, chats: trend.chats[i], phones: trend.phones[i] })) : null,
        by_hour: n === 1 ? trend.keys.map((h, i) => ({ hour: trendLabel(h, 'hour'), chats: trend.chats[i], phones: trend.phones[i] })).filter(h => h.chats || h.phones) : null,
        now_at_any_age: a.branch ? null : { customer_wrote_last_and_not_handed_over: config.waiting, phone_got_and_not_handed_over: config.unhanded },
        ...onPortal(ctx, '/leads/insight', { v: 'overview', ...pageDays(days) }),
        chats_in_portal: ctx.link(`/leads/insight?${new URLSearchParams(pageDays(days)).toString()}`),
      })
    },
  }),
  listTool({
    name: 'lead_waiting_for_reply',
    title: 'Inbox · Waiting for a reply',
    area: 'Lead View',
    about: 'Lead View\'s enquiries whose customer is waiting for us, the longest wait first, with their last words. Waiting: nobody of ours has opened the chat since they wrote (the Inbox\'s Waiting tab). Seen: opened, not answered. Handed-over and blocked chats are left out. time_left_to_reply is Meta\'s limit: a person may answer for 7 days after the customer\'s last message, 24 hours on WhatsApp.',
    also: 'unread unanswered not replied pending enquiries who has not replied follow up seen urgent overdue customer service',
    pages: ['/leads'],
    may: opens,
    input: {
      branch: BRANCH,
      state: choice('Waiting, Seen, or both.', ['both', 'waiting', 'seen'], 'both'),
      days: wholeNumber('How many days back, by the chat\'s last message: 7, up to 14.', 1, 14, 7),
    },
    async run(a, ctx) {
      const [{ loadInbox, loadUnreadMarks }, { readMoreChats }, { replyWindowOf, withMetaUnread }, { metaUnread }, { inboxState }, { REPLIERS, replierOf }] = await Promise.all([
        import('@/lib/leads/server'), import('@/lib/leads/actions'), import('@/lib/leads/inbox'), import('@/lib/leads/meta-sync'), import('@/lib/leads/handoff'), import('@/lib/leads/inbox-filters'),
      ])
      const [{ config, places }, inbox, marks] = await Promise.all([readPlaces(), loadInbox(), loadUnreadMarks()])
      const branch = branchOf(places, a.branch), since = Date.parse(officeDayStart(moved(ctx.today, 1 - a.days))), now = Date.now()
      const newest = got(inbox), real = newest.filter(c => c.channel === 'messenger' && !c.isTest && c.pageId).map(c => c.pageId as string)
      const chats = withMetaUnread(newest, await metaUnread(real, process.env.META_SYSTEM_USER_TOKEN?.trim()))
      // The Inbox opens on its newest 500 and brings older ones 200 at a time.
      let last = newest.length === 500 ? newest.at(-1) : undefined
      while (last && Date.parse(last.lastAt) >= since) {
        const older = got(await readMoreChats('', last.lastAt))
        chats.push(...older)
        last = older.length >= 200 ? older.at(-1) : undefined
      }
      const marked = new Set(orNone(marks, []))
      const stateOf = (c: LeadContact) => {
        const state = inboxState({ ...c, unread: marked.has(c.id) ? Math.max(1, c.unread ?? 0) : c.unread })
        return state === 'waiting' ? 'Waiting' : state === 'answered' && c.lastDir === 'in' ? 'Seen' : null
      }
      const waits = chats.filter(c => !c.isTest && !c.blockedAt && Date.parse(c.lastAt) >= since && passesBranch(branch, c.outletId, c.brandId))
        .flatMap(c => {
          const state = stateOf(c)
          return state && (a.state === 'both' || state.toLowerCase() === a.state) ? [{ c, state, at: Date.parse(c.lastAt) }] : []
        })
        .sort((x, y) => x.at - y.at)
      return {
        since: dayOf(since), waiting: waits.filter(w => w.state === 'Waiting').length, seen_not_answered: waits.filter(w => w.state === 'Seen').length,
        longest_wait: waits.length ? howLong(now - waits[0].at) : null,
        by_outlet: [...groupsOf(waits, w => whereOf(places, w.c))].map(([outlet, ws]) => ({ outlet, chats: ws.length, longest_wait: howLong(now - ws[0].at) })).sort((x, y) => y.chats - x.chats),
        ...(a.branch ? {} : { at_any_age: { customer_wrote_last_and_not_handed_over: config.waiting } }),
        rows: waits.map(({ c, state, at }) => said({
          ...headOf(places, c), state, waited: howLong(now - at), last_message: minute(at), last_words: cut(c.lastText.replace(/\s+/g, ' ').trim(), 160),
          unread_messages: c.unread || null,
          time_left_to_reply: c.lastDir === 'in' ? replyWindowOf(c.lastAt, now, c.channel === 'whatsapp' ? 1 : 7)?.left : null,
          answering_now: replierOf(c) === 'cs' ? null : `${REPLIERS.find(r => r.v === replierOf(c))?.label}${c.flowState === 'running' && c.flowName ? ` · ${c.flowName}` : ''}`,
          handled_by: c.assignedName, labels: c.labels?.map(l => l.name),
        })),
        ...onPortal(ctx, '/leads'),
      }
    },
  }),
  listTool({
    name: 'lead_customers',
    title: 'Leads',
    area: 'Lead View',
    about: 'Everybody who wrote to the brands, the newest update first, counted by status and by outlet. Its days go by a lead\'s last update; with came_in, by the day they first wrote. A status is No phone yet, Not handed yet, then what Customer Service marked: Handed, Contacted, Appointment, Came, Closed or Lost. needs_follow_up: handed over a day ago or more and not contacted since.',
    also: 'enquiries list new leads today phone numbers by stage by brand by outlet search customer salesperson handed over follow up',
    pages: ['/leads/list'],
    may: opens,
    input: {
      branch: BRANCH,
      status: choice('One status.', ['any', ...(Object.keys(STATUS) as Status[]), 'needs_follow_up'], 'any'),
      search: text('Words in the name, the interest, the ad or the salesperson, or digits of the phone.'),
      came_in: flag('Take the days by when they first wrote.'),
      ...daysAsked('last_7_days'),
    },
    async run(a, ctx) {
      const { loadLeadList, loadLeads } = await import('@/lib/leads/server')
      const days = askedDays(a, ctx.today, QUARTER), end = moved(days.to, 1), now = Date.now()
      const [{ places }, read] = await Promise.all([readPlaces(), a.came_in ? loadLeadList(days.from, end) : loadLeads(days.from, end, ctx.today)])
      const all = got<LeadContact[] | { contacts: LeadContact[] }>(read), contacts = Array.isArray(all) ? all : all.contacts
      const branch = branchOf(places, a.branch), digits = (a.search ?? '').replace(/[\s-]/g, '')
      const base = contacts.filter(c => !c.isTest && passesBranch(branch, c.outletId, c.brandId)
        && (finds(a.search, c.name, c.interest, adLabel(c), handedTo(c)) || (/^\d{3,}$/.test(digits) && (c.phone ?? '').includes(digits))))
      const { status } = a
      const rows = status === 'any' ? base : base.filter(c => (status === 'needs_follow_up' ? followUp(c, now) : stageOf(c) === STATUS[status]))
      const stages = groupsOf(base, c => STAGE_LABEL[stageOf(c)])
      return {
        days, days_by: a.came_in ? 'first message' : 'last update',
        leads: rows.length, got_phone: rows.filter(c => c.phone).length,
        by_status: Object.fromEntries([...stages].map(([label, cs]) => [label, cs.length])), needs_follow_up: base.filter(c => followUp(c, now)).length,
        by_outlet: [...groupsOf(rows, c => whereOf(places, c))].map(([outlet, cs]) => ({ outlet, leads: cs.length, got_phone: cs.filter(c => c.phone).length })).sort((x, y) => y.leads - x.leads),
        ...(!a.came_in && contacts.length >= MOST_LEADS ? { note: `More than ${MOST_LEADS.toLocaleString('en-US')} leads were updated in these days: only the newest are counted here, as on the page. Ask for fewer days.` } : {}),
        rows: rows.map(c => said({
          ...headOf(places, c), status: STAGE_LABEL[stageOf(c)], needs_follow_up: followUp(c, now), salesperson: handedTo(c), handled_by: c.assignedName,
          interest: cut(c.interest, 120), budget: cut(c.budget, 60), showroom_wanted: cut(c.showroom, 60), visit_day: c.preferredTime, note: cut(c.note, 200), labels: c.labels?.map(l => l.name),
          sale: c.saleValue ? r2(Number(c.saleValue)) : null, lost_because: c.lostReason ? cut(c.lostReason, 100) : null,
          first_wrote: dayOf(c.createdAt), last_update: minute(lastUpdate(c)),
        })),
        ...onPortal(ctx, '/leads/list', pageDays(days)),
      }
    },
  }),
  tool({
    name: 'lead_conversation',
    title: 'Inbox · One conversation',
    area: 'Lead View',
    about: 'One Lead View customer by name, phone number or the id another Lead View tool gave: their phone, outlet, ad, how far the lead has got and who answers the chat now, and the conversation itself in office time, the newest message last, with who wrote each (the customer, a person of ours, Business Suite, a template, the AI agent).',
    also: 'chat messages show me this enquiry history read inbox what did the customer say timeline',
    pages: ['/leads'],
    may: opens,
    input: { customer: needText('Their name, their phone number, or the id from another Lead View tool.'), messages: wholeNumber('How many of the newest messages: 30, up to 200.', 1, 200, 30) },
    async run(a, ctx) {
      const [{ loadThread }, { readRuleOf }, { bylineOf, inMessengerOrder, isMediaPlaceholder, mediaKind, noteOf, phoneLabel }, { answeringNow, ruleReply, ruleSource }] = await Promise.all([
        import('@/lib/leads/server'), import('@/lib/leads/actions'), import('@/lib/leads/inbox'), import('@/lib/leads/rule-of'),
      ])
      const reading = startRead(readPlaces())
      const id = await leadOf(a.customer, async () => (await reading).places)
      const [{ places }, read, rule] = await Promise.all([reading, loadThread(id), readRuleOf(id)])
      const thread = got(read)
      if (!thread) throw new ToolProblem('That conversation is gone, or it is not open to this account.')
      const c = thread.contact, words = (m: LeadMessage) => {
        const what = m.mediaPath || m.mediaUrl || m.mediaMime ? { image: 'Photo', video: 'Video', audio: 'Voice message', file: 'File' }[mediaKind(m.mediaMime, m.body)] : null
        return [what && !isMediaPlaceholder(m.body) ? `[${what}]` : '', cut(m.body.trim(), 400)].filter(Boolean).join(' ')
      }
      const messages = inMessengerOrder(thread.messages), reached = stageDays(c)
      return said({
        ...headOf(places, c), phone_is: c.phone ? phoneLabel(c).replace(/^Phone( · )?/, '') : null,
        status: STAGE_LABEL[stageOf(c)], reached: Object.fromEntries(PROGRESS.flatMap(({ id: stage, label }) => { const at = reached[stage]; return at ? [[label, dayOf(at)] as const] : [] })),
        salesperson: handedTo(c), handled_by: c.assignedName, answering_now: answeringNow(c),
        reply_rule: rule.ok ? `${ruleReply(rule.data)}. ${cut(ruleSource(rule.data), 160)}` : null,
        interest: c.interest, budget: c.budget, showroom_wanted: c.showroom, visit_day: c.preferredTime, language: c.language, special_request: c.specialRequest, note: cut(c.note, 600),
        labels: c.labels?.map(l => l.name), sale: c.saleValue ? r2(Number(c.saleValue)) : null, lost_because: c.lostReason,
        agreed_to_promotions: c.optIn === 'in' ? true : c.optIn === 'out' ? false : null, blocked: c.blockedAt ? `${dayOf(c.blockedAt)}${c.blockedBy ? ` by ${c.blockedBy}` : ''}` : null,
        messages_in_all: messages.length,
        messages: messages.slice(-a.messages).map(m => said({
          at: minute(m.at), from: noteOf(m) ? 'Messenger\'s note' : m.direction === 'in' ? c.name || 'Customer' : bylineOf(m), words: noteOf(m) ?? words(m), buttons: m.buttons,
          not_delivered: m.delivery === 'failed' ? m.error || 'Meta refused it.' : null, reacted: [m.reaction, m.theirReaction].filter(Boolean),
        })),
        timeline: thread.events.slice(-15).map(e => `${minute(e.at)} · ${cut(e.what, 200)}${e.by ? ` · ${e.by}` : ''}`),
        ...onPortal(ctx, '/leads', { c: id }),
      })
    },
  }),
  listTool({
    name: 'lead_showroom_visits',
    title: 'Showroom visits',
    area: 'Lead View',
    about: 'The showrooms\' own log of who came: outlet, customer, salesperson, brand, where they heard of us, what they asked about, why they bought or have not (pressed and written, of the status it has and of an earlier one), and the sale once it closed. A visit is here when it was made or bought in the days asked for; visits count by the day they came, orders and sales by the day they bought. Totals by outlet, salesperson and source. Whoever comes or orders is often not who chatted: conversation_id is a phone that matches, never the measure of what a chat, or the AI Agent, brought.',
    also: 'walk in customers showroom sales orders closed close sales person performance source facebook xhs google referral organic follow up not buying reason why objection',
    pages: ['/leads/list'],
    may: opens,
    input: {
      branch: BRANCH,
      status: choice('How the visit stands.', ['any', 'follow_up', 'close_sales', 'not_buying'], 'any'),
      search: text('Words in the customer, phone, salesperson, brand, source, product, order number or why.'),
      ...daysAsked('this_month'),
    },
    async run(a, ctx) {
      const [{ loadVisits }, { phoneText, sourceLabel, statusLabel, voiceTime, whyLine }] = await Promise.all([import('@/lib/leads/server'), import('@/lib/leads/visits')])
      const days = askedDays(a, ctx.today, YEAR)
      const [{ places }, read] = await Promise.all([readPlaces(), loadVisits(days.from, days.to)])
      const branch = branchOf(places, a.branch), brandAt = new Map(places.outlets.map(o => [o.id, o.brandId]))
      const visits = got(read).filter(v => (a.status === 'any' || v.status === a.status) && passesBranch(branch, v.outletId, brandAt.get(v.outletId))
        && (finds(a.search, v.name, v.phone, v.salesPerson, v.brand, sourceLabel(v.source), v.products, v.items, v.orderNo, ...v.whys.map(whyLine)) || (!!a.search && v.phone.includes(a.search.replace(/[\s-]/g, '') || ' '))))
      const inDays = (day: string | null) => !!day && day >= days.from && day <= days.to
      const totals = (vs: typeof visits) => {
        const bought = vs.filter(v => v.status === 'close_sales' && inDays(v.purchaseOn))
        return { visits: vs.filter(v => inDays(v.visitOn)).length, orders: bought.length, sales: sum(bought, v => Number(v.sales)) }
      }
      const by = (of: (v: (typeof visits)[number]) => string) => [...groupsOf(visits, of)].map(([name, vs]) => ({ name, ...totals(vs) })).sort((x, y) => y.sales - x.sales || y.visits - x.visits)
      return {
        days, ...totals(visits),
        by_outlet: by(v => places.outlet(v.outletId) ?? 'Another outlet'), by_salesperson: by(v => v.salesPerson.trim() || 'Not written'), by_source: by(v => sourceLabel(v.source)),
        rows: visits.map(v => ({ v, now: v.whys.find(w => w.status === v.status) })).map(({ v, now }) => said({
          id: v.id, came: v.visitOn, outlet: places.outlet(v.outletId), customer: v.name, phone: phoneText(v.phone), salesperson: v.salesPerson, brand: v.brand, source: sourceLabel(v.source),
          asked_about: cut(v.products, 120), price_offered: v.priceOffered === null ? null : r2(Number(v.priceOffered)), status: statusLabel(v.status),
          bought: v.purchaseOn, order: v.orderNo, items: cut(v.items, 160), sales: v.sales === null ? null : r2(Number(v.sales)), repeat_customer: v.repeat || null,
          why: now?.picks, why_in_their_words: v.purchaseReason, why_recording: now?.voice && voiceTime(now.voice), why_ai_heard: now?.heard,
          why_before: v.whys.filter(w => w !== now).map(w => said({ status: statusLabel(w.status), on: w.on, why: w.picks, in_their_words: w.said, recording: w.voice && voiceTime(w.voice), ai_heard: w.heard })),
          remarks: [v.remarks, v.purchaseRemarks].filter(Boolean).join(' · '), conversation_id: v.contactId,
        })),
        ...onPortal(ctx, '/leads/list', { v: 'visits', m: days.to.slice(0, 7) }),
      }
    },
  }),
  listTool({
    name: 'lead_ad_results',
    title: 'Insight · By ad',
    area: 'Lead View',
    about: 'What each Facebook and Instagram ad brought into Lead View over some days: chats, phones got, came and closed, with its outlet and whether it is running. An ad goes by its headline until it is named in Settings, so two rows may read alike: ad_id tells them apart in Ads Manager. Organic is every chat no ad brought. Spend is by outlet, in lead_insight.',
    also: 'advertisement campaign which ad works best leads by ad phone rate running paused organic facebook instagram creative',
    pages: ['/leads/insight'],
    may: opens,
    input: { branch: BRANCH, search: text('Words in the ad\'s name or headline.'), ...daysAsked('last_30_days') },
    async run(a, ctx) {
      const [{ loadAds, loadLeadList }, { adRowsOf, rate }, { AD_STATUS_LABEL, adStateOf }, { readAdStatuses }] = await Promise.all([
        import('@/lib/leads/server'), import('@/lib/leads/insight'), import('@/lib/leads/ad-status'), import('@/lib/leads/ad-status-server'),
      ])
      const days = askedDays(a, ctx.today, QUARTER)
      const [{ places }, list, known] = await Promise.all([readPlaces(), loadLeadList(days.from, moved(days.to, 1)), loadAds()])
      const branch = branchOf(places, a.branch), ads = new Map(orNone(known, []).map(x => [x.adId, x]))
      const chats = got(list).filter(c => !c.isTest && passesBranch(branch, c.outletId, c.brandId)), newest = new Map<string, string>()
      for (const c of chats) if (c.adId && c.createdAt > (newest.get(c.adId) ?? '')) newest.set(c.adId, c.createdAt)
      const statuses = await readAdStatuses([...newest.keys()]), now = new Date()
      const found = adRowsOf(chats, places.brands).filter(r => finds(a.search, r.name)).sort((x, y) => y.chats - x.chats)
      const statusOf = (key: string) => {
        // Without Meta's word a quiet week reads as paused, which only days up to today can tell.
        if (!statuses[key] && days.to < ctx.today) return null
        const state = adStateOf(statuses[key], newest.get(key), now)
        return `${AD_STATUS_LABEL[state.status]}${state.estimated ? ' (by its chats)' : ''}`
      }
      return {
        days, chats: sum(found, r => r.chats), got_phone: sum(found, r => r.phones), ads: found.filter(r => !r.organic).length,
        rows: found.map(r => {
          const ad = ads.get(r.key)
          return said({
            ad: cut(r.name, 120), ad_id: r.organic ? null : r.key, brand: places.brand(r.brandId), outlet: places.outlet(ad?.outletId), channel: CHANNEL_LABEL[r.channel], status: r.organic ? null : statusOf(r.key),
            campaign: ad?.campaign, ad_set: ad?.adset, chats: r.chats, got_phone: r.phones, got_phone_percent: rate(r.phones, r.chats), came: r.came, closed: r.bought, chats_ever: ad?.conversations,
          })
        }),
        ...onPortal(ctx, '/leads/insight', pageDays(days)),
      }
    },
  }),
  tool({
    name: 'lead_campaign_results',
    title: 'Campaigns',
    area: 'Lead View',
    about: 'Lead View\'s campaigns — one message sent to many customers: who each is for, its words, when it goes or went, and what came of the sent ones (sent, replied, gave a phone, bought). With how many customers agreed to promotions: past 24 hours after their last message, Meta lets a campaign reach only those.',
    also: 'broadcast blast promotion message mass marketing opt in consent unsubscribed scheduled',
    pages: ['/leads/campaigns'],
    may: opens,
    async run(_, ctx) {
      const [{ loadCampaigns, loadConsent }, { audienceOf, consentTotals, resultSteps }] = await Promise.all([import('@/lib/leads/server'), import('@/lib/leads/campaign')])
      const [{ places }, campaigns, consent] = await Promise.all([readPlaces(), loadCampaigns(), loadConsent()])
      const totals = consentTotals(orNone(consent, []))
      return {
        promotions_consent: { agreed: totals.agreed, not_asked: totals.notAsked, stopped: totals.unsub },
        campaigns: got(campaigns).slice(0, 60).map(c => {
          const who = audienceOf(c.audience)
          return said({
            name: c.name, brand: places.brand(c.brandId), channel: c.channel === 'all' ? 'Messenger and Instagram' : CHANNEL_LABEL[c.channel], status: { draft: 'Draft', scheduled: 'Scheduled', sent: 'Sent' }[c.status],
            goes: c.scheduledAt && c.status === 'scheduled' ? minute(c.scheduledAt) : null, sent: c.sentAt ? minute(c.sentAt) : null, by: c.sentByName || c.updatedByName,
            who_gets_it: said({
              wrote_in_the_last_days: who.days, interest: who.interest, phone: who.phone === 'any' ? null : who.phone, handed_over: who.handed === 'any' ? null : who.handed, came_from: who.source === 'any' ? null : who.source,
              did_not_buy_yet: who.notBought || null, came_and_did_not_buy: who.cameNotBought || null,
            }),
            says: cut(c.body, 600), buttons: c.buttons,
            result: c.status === 'sent' ? Object.fromEntries(resultSteps(c).filter(s => s.n !== null).map(s => [s.label.toLowerCase().replace(/ /g, '_'), s.n])) : null,
          })
        }),
        ...onPortal(ctx, '/leads/campaigns'),
      }
    },
  }),
  tool({
    name: 'lead_automation',
    title: 'Reply rules & templates',
    area: 'Lead View',
    about: 'What answers a Lead View customer by itself: which template, person or AI agent takes a new chat, by page and by ad, in and after working hours; the follow-up messages sent to those who went quiet; every reply template and the step library. With template: that one\'s steps in full — what each says, its buttons and where they lead.',
    also: 'auto reply flow chatbot bot welcome message reply rules follow-up day 3 day 7 step library buttons after hours',
    pages: ['/leads/rules', '/leads/flows', '/leads/library'],
    may: opens,
    input: { template: text('One reply template by name: its steps in full.') },
    async run(a, ctx) {
      const [{ loadAds, loadFlows, loadFollowUp, loadLibrary, loadPages, loadReplyRules }, { SAVE_AS, doneOf, filesOf, kindOf, labelOf, usedBy }, { adSlots, replyLabel, routeRows }] = await Promise.all([
        import('@/lib/leads/server'), import('@/lib/leads/template'), import('@/lib/leads/pages'),
      ])
      const onRules = shows(ctx, '/leads/rules'), onTemplates = shows(ctx, '/leads/flows')
      const flows = got(await loadFlows()), templates = templatesOf(flows)

      if (a.template) {
        if (!onTemplates) throw new ToolProblem('Reply templates are not open to this account.')
        const wanted = a.template.toLowerCase(), exact = templates.filter(t => t.name.trim().toLowerCase() === wanted), found = exact.length ? exact : templates.filter(t => finds(a.template, t.name))
        if (found.length !== 1) throw new ToolProblem(found.length ? `Which template: ${found.map(t => t.name).join(', ')}?` : `No reply template is called ${a.template}. They are: ${templates.map(t => t.name).join(', ')}.`)
        const [t] = found
        return said({
          template: t.name, description: t.description, updated: dayOf(t.updatedAt), last_words: cut(t.endMsg ?? '', 400),
          steps: t.steps.map(s => said({
            step: nextName(t.steps, s.id), what: kindOf(s.kind).label, says: cut(s.text ?? '', 400), says_in_chinese: cut(s.textZh ?? '', 200), sends_files: filesOf(s).map(f => f.name),
            options: s.buttons?.map(b => `${labelOf(b)} → ${[...(b.also ?? []), b.next].filter((x, k, all) => x || k === all.length - 1).map(x => nextName(t.steps, x)).join(', then ')}`),
            then: s.kind === 'handoff' || s.kind === 'ai' ? null : s.kind !== 'question' ? nextName(t.steps, s.next) : s.multi ? `${doneOf(s)} → ${nextName(t.steps, s.next)}` : null,
            answer_kept_as: SAVE_AS.find(x => x.v === s.saveAs)?.l, may_pick_several: s.multi || null, can_go_back: s.back || null,
          })),
          ...onPortal(ctx, '/leads/flows', { t: t.id }),
        })
      }

      const [{ config, places }, rules, ads, pages, followUps, library] = await Promise.all([
        readPlaces(), loadReplyRules(), loadAds(), onRules ? loadPages() : null, onRules ? loadFollowUp() : null, shows(ctx, '/leads/library') ? loadLibrary() : null,
      ])
      const kept = orNone(rules, { ads: [], pages: [] }), adsById = new Map(orNone(ads, []).map(x => [x.adId, x])), names = templates.map(t => ({ id: t.id, name: t.name }))
      const adName = (id: string) => { const ad = adsById.get(id); return cut(ad?.name || ad?.headline || `Ad ${id}`, 90) }
      const brandName = (id: string) => places.brand(id) ?? 'A brand'
      const replyFor = (slot: string) => (slot === 'follow' ? 'As its page' : replyLabel(slot, names))
      const followed = followUps ? orNone(followUps, []) : []
      // The page's own list looks at the rules alone and calls a template only a follow-up sends unused.
      const usedAt = (id: string) => {
        const rule = kept.ads.some(r => r.reply === id) || kept.pages.some(p => p.work === id || p.after === id) ? [usedBy(id, kept, brandName, adName)] : []
        return [...rule, ...followed.flatMap(f => f.steps.filter(s => s.flowId === id).map(s => `${brandName(f.brandId)}'s follow-up on day ${s.day}${f.on ? '' : ', switched off'}`))]
      }
      return said({
        by_page: pages ? routeRows(config.brands, orNone(pages, []), null).flatMap(r => r.channels.map(channel => {
          const row = kept.pages.find(p => p.brandId === r.brandId && p.channel === channel)
          return { page: `${r.brand} · ${CHANNEL_LABEL[channel]}`, working_hours: replyLabel(row?.work, names), after_hours: replyLabel(row?.after, names) }
        })) : null,
        by_ad: onRules ? [...new Set(kept.ads.map(r => r.adId))].map(id => {
          const slots = adSlots(kept.ads, id)
          return { ad: adName(id), outlet: places.outlet(adsById.get(id)?.outletId), working_hours: replyFor(slots.w), after_hours: replyFor(slots.a) }
        }) : null,
        ads_that_follow_their_page: onRules ? [...adsById.keys()].filter(id => !kept.ads.some(r => r.adId === id)).length : null,
        follow_up: followUps ? followed.map(f => said({
          brand: brandName(f.brandId), on: f.on, steps: f.steps.map(s => `Day ${s.day} at ${s.time}: ${replyLabel(s.flowId, names)}`),
          last_30_days: f.sent || f.failed ? { customers_sent_to: f.sent, wrote_back: f.replied, refused_by_meta: f.failed } : null, last_error: f.lastError,
        })) : null,
        templates: onTemplates ? templates.map((t, i) => said({
          name: t.name, description: cut(t.description ?? '', 200), steps: t.steps.length, used_by: usedAt(t.id).join(' · ') || 'Nothing',
          chats_started_last_7_days: flows[i].started, phones_from_them: flows[i].phones, updated: dayOf(t.updatedAt),
        })) : null,
        step_library: library ? orNone(library, []).map(l => said({
          name: l.name, kind: l.kind, description: cut(l.description ?? '', 200), steps: l.steps.length, used_in: l.usedIn.map(u => u.flowName),
        })) : null,
        ...onPortal(ctx, onRules ? '/leads/rules' : onTemplates ? '/leads/flows' : '/leads/library'),
      })
    },
  }),
  tool({
    name: 'lead_ai_agent',
    title: 'AI Agent & corrections',
    area: 'Lead View',
    about: 'Each brand\'s Lead View AI agent: whether it is on, how it was told to reply, its fixed answers, sales playbook and memory, the files it reads, and what became of its drafts in the last 30 days — and the AI corrections, the drafts Customer Service changed before sending in the last 90 days.',
    also: 'chatbot soul prompt persona instructions fixed answers faq playbook knowledge memory training drafts edited wrong answers',
    pages: ['/leads/ai', '/leads/corrections'],
    may: opens,
    input: { brand: text('One brand. Every brand when left out.') },
    async run(a, ctx) {
      const [
        { loadAiMore, loadCorrections, loadDataFiles, loadDataFolders, loadDismissed, loadPersonas }, { fileStatus, settingsOf, settingsPrompt, topicOf }, { adoptionRate },
        { memoryOf, rateOf }, { autoReads, hostOf },
      ] = await Promise.all([
        import('@/lib/leads/server'), import('@/lib/leads/agent'), import('@/lib/leads/ai'), import('@/lib/leads/agent-memory'), import('@/lib/leads/data-center'),
      ])
      const onAgent = shows(ctx, '/leads/ai'), onCorrections = shows(ctx, '/leads/corrections'), { places } = await readPlaces(), brandId = brandOf(places, a.brand)
      const brands = places.brands.filter(b => !brandId || b.id === brandId)
      const [personas, files, folders, more, corrections, dismissed] = await Promise.all([
        onAgent ? loadPersonas() : null, onAgent ? loadDataFiles() : null, onAgent ? loadDataFolders() : null, Promise.all(brands.map(b => loadAiMore(b.id))),
        onCorrections ? Promise.all(brands.map(b => loadCorrections(b.id, 90))) : null, onCorrections ? loadDismissed() : null,
      ])
      const allFiles = files ? orNone(files, []) : [], allFolders = folders ? orNone(folders, []) : [], gone = new Set(dismissed ? orNone(dismissed, []) : [])
      const agentOf = (b: (typeof brands)[number], i: number) => {
        const p = got(personas!).find(x => x.brandId === b.id), m = orNone(more[i], null)
        if (!p?.saved && !m?.answers.length) return { brand: b.name, agent: 'Not set up' }
        const settings = settingsOf(m?.settings, p?.goal ?? ''), { memory, fileQs, suggestions } = memoryOf(m)
        const reads = autoReads(b.id, allFiles, allFolders, m?.knowledge ?? []), nameOf = (f: (typeof allFiles)[number]) => (f.kind === 'link' ? hostOf(f.url ?? '') : f.name)
        const used = reads.filter(r => !r.off && fileStatus(r.file, ctx.today).usable)
        return said({
          brand: b.name, agent: p?.mode === 'copilot' ? 'On' : 'Off', name: p?.agentName, saved: p?.updatedAt ? `${dayOf(p.updatedAt)} by ${p.updatedByName}` : null,
          goal: settings.goal, how_to_reach_it: settings.howGoal, personality: p?.personality, does: p?.dos, does_not: p?.donts, instructions: settingsPrompt(settings),
          fixed_answers: m?.answers.map(x => ({ asks: cut(x.question, 200), answer: cut(x.answer, 500) })),
          playbook: m?.playbook.map(x => said({ situation: x.name, on: x.active, customer_says: x.words, how: x.approaches, reply: cut(x.reply, 400) })),
          about_files: fileQs.map(q => ({ of: [...allFolders, ...allFiles].find(f => f.id === q.ref)?.name ?? 'Gone', asks: q.question, answer: cut(q.instruction, 300) })),
          memory: memory.map(x => said({
            kind: { fixed: 'Fixed', collected: 'Collected', goal: 'From goal results', outlet: 'Outlet' }[x.kind], outlet: places.outlet(x.outletId), says: cut(x.body, 300),
            status: x.kind === 'collected' ? { review: 'To review', on: 'In use', off: 'Off' }[x.status] : null, result: x.chats ? rateOf(x, settings.learn.min).text : null,
          })),
          suggestions_to_decide: suggestions.length || null,
          reads: used.map(r => nameOf(r.file)), does_not_read: reads.filter(r => !used.includes(r)).map(r => nameOf(r.file)),
          drafts_last_30_days: p?.drafts?.total ? said({ ...p.drafts, sent_or_edited_percent: adoptionRate(p.drafts) }) : null,
        })
      }
      const wrong = corrections?.flatMap((read, i) => got(read).map(c => {
        const saved = !!c.answerId && !!orNone(more[i], null)?.answers.some(x => x.id === c.answerId)
        return { c, brand: brands[i].name, status: saved ? 'Saved as a fixed answer' : gone.has(c.id) ? 'Dismissed' : 'To review' }
      })).sort((x, y) => y.c.at.localeCompare(x.c.at))
      return said({
        agents: onAgent ? brands.map(agentOf) : null,
        corrections_last_90_days: wrong ? {
          to_review: wrong.filter(w => w.status === 'To review').length, in_all: wrong.length,
          newest: wrong.slice(0, 25).map(w => said({
            at: minute(w.c.at), brand: w.brand, by: w.c.by, topic: topicOf(w.c.question ?? ''), customer: w.c.conversation, asked: cut(w.c.question ?? '', 200), ai_said: cut(w.c.wrong, 300), we_sent: cut(w.c.right, 300), status: w.status,
          })),
        } : null,
        ...onPortal(ctx, onAgent ? '/leads/ai' : '/leads/corrections'),
      })
    },
  }),
  listTool({
    name: 'lead_data_center',
    title: 'Data Center',
    area: 'Lead View',
    about: 'Lead View\'s Data Center: the price lists, catalogues, warranties, photos and web links the AI agent answers from, each with its brand, folder, outlets, dates and whether it is in use, paused or expired — and Customer Service\'s quick replies. With file: the words of that one file as well.',
    also: 'price list catalogue warranty brochure documents files knowledge base quick replies shortcuts expired promotion what does the price list say',
    pages: ['/leads/knowledge'],
    may: opens,
    input: { brand: text('One brand\'s, with what every brand shares.'), search: text('Words in the name, the folder or the category.'), file: text('One file by name: its words as well.') },
    async run(a, ctx) {
      const [{ loadDataFiles, loadDataFolders, loadQuickReplies }, { checkedLabel, dcState, folderPath, hostOf, outletsOf }] = await Promise.all([import('@/lib/leads/server'), import('@/lib/leads/data-center')])
      const [{ places }, read, folderRead, quick] = await Promise.all([readPlaces(), loadDataFiles(), loadDataFolders(), loadQuickReplies()])
      const asked = brandOf(places, a.brand), folders = orNone(folderRead, []), ours = (brandId: string | null) => !asked || !brandId || brandId === asked
      const files = got(read).filter(f => ours(f.brandId) && finds(a.search, f.name, f.url, f.category, folderPath(f, folders)))
      let words: Record<string, unknown> | null = null
      if (a.file) {
        const found = files.filter(f => f.kind === 'file' && finds(a.file, f.name))
        if (found.length !== 1) throw new ToolProblem(found.length ? `Which file: ${found.map(f => f.name).join(', ')}?` : `No file is called ${a.file}. lead_data_center lists them.`)
        const { data, error } = await ctx.db.rpc('lead_file_texts', { p_ids: [found[0].id] })
        if (error) throw new Error(error.message)
        const text = (data as Array<{ content: string | null }>)[0]?.content?.trim() ?? ''
        words = { file: found[0].name, words: text ? cut(text, 24_000) : 'A picture, or not read yet: it has no words to give.', ...(text.length > 24_000 ? { characters_in_all: text.length } : {}) }
      }
      const stateOf = (f: (typeof files)[number]) => dcState(f, ctx.today).label
      return {
        files: files.length, in_use: files.filter(f => /^(In use|Ends)/.test(stateOf(f))).length, expired: files.filter(f => stateOf(f) === 'Expired').length,
        ...(words ? { words_of: words } : {}),
        rows: (words ? [] : files).map(f => said({
          name: f.kind === 'link' ? f.name || hostOf(f.url ?? '') : f.name, kind: f.kind === 'link' ? 'Web link' : 'File', address: f.kind === 'link' ? f.url : null,
          brand: f.brandId ? places.brand(f.brandId) : 'Shared', folder: folderPath(f, folders), category: f.category,
          outlets: f.kind === 'file' ? outletsOf(f, folders).map(id => places.outlet(id)) : null, state: stateOf(f), from: f.validFrom, until: f.validUntil, version: f.ver > 1 ? f.ver : null,
          checked: f.kind === 'link' ? checkedLabel(f.checkedAt ?? null, Date.now()) : null, problem: f.checkError, updated: `${dayOf(f.updatedAt)}${f.updatedByName ? ` by ${f.updatedByName}` : ''}`,
        })),
        quick_replies: orNone(quick, []).filter(q => ours(q.brandId) && finds(a.search, q.shortcut, q.body)).map(q => ({
          shortcut: q.shortcut, brand: q.brandId ? places.brand(q.brandId) : 'Every brand', says: cut(q.body, 300), used: q.used,
        })),
        ...onPortal(ctx, '/leads/knowledge'),
      }
    },
  }),
  tool({
    name: 'lead_general_info',
    title: 'General info & Working hours',
    area: 'Lead View',
    about: 'What Customer Service tells the customers of a brand: showroom addresses and hours, payment and instalments, delivery, promotions and saved replies, in the very words that are sent, with whether each is in use — and Customer Service\'s own working hours, public holidays and who is on leave.',
    also: 'showroom address location opening hours waze google maps instalment payment delivery fee promotion saved reply holiday leave outlets faq',
    pages: ['/leads/info', '/leads/hours'],
    may: opens,
    input: { brand: text('Only what is told to one brand\'s customers.'), search: text('Words in the title, the category or the message.') },
    async run(a, ctx) {
      const [{ loadHours, loadInfo, loadLeave }, { DAY_NAMES, forBrand, infoKind, infoMessage }, { dayRange, holidayMode, timeLabel }] = await Promise.all([
        import('@/lib/leads/server'), import('@/lib/leads/info'), import('@/lib/leads/pages'),
      ])
      const onInfo = shows(ctx, '/leads/info'), onHours = shows(ctx, '/leads/hours')
      const [{ places }, info, hours, leave] = await Promise.all([readPlaces(), onInfo ? loadInfo() : null, onHours ? loadHours() : null, onHours ? loadLeave() : null])
      const brandId = brandOf(places, a.brand)
      const cats = new Map((info ? got(info).cats : []).map(c => [c.id, c.label])), year = Number(ctx.today.slice(0, 4)), range = (x: { from: string; to: string }) => dayRange(x.from, x.to, year)
      const cards = info ? got(info).cards.filter(c => (!brandId || forBrand(c, brandId)) && finds(a.search, c.name, cats.get(c.catId), infoMessage(c))) : []
      const week = hours ? got(hours) : null
      return said({
        general_info: onInfo ? cards.map(c => said({
          title: c.name, category: cats.get(c.catId), for: c.brandIds?.length ? c.brandIds.map(places.brand) : ['Every brand'], status: infoKind(c, ctx.today).label, from: c.validFrom, until: c.validUntil,
          says: cut(infoMessage(c), 900), pictures: c.files?.length || null, shortcut: c.code ? `/${c.code}` : null,
        })) : null,
        outlets: a.search ? null : places.outlets.filter(o => !brandId || o.brandId === brandId).map(o => ({ outlet: o.name, brand: places.brand(o.brandId) })),
        working_hours: week ? Object.fromEntries(week.week.map(d => [DAY_NAMES[d.day - 1], d.on ? `${timeLabel(d.from)} – ${timeLabel(d.to)}` : 'Closed'])) : null,
        public_holidays: week?.specials.filter(s => s.to >= ctx.today).map(s => ({ name: s.name, days: range(s), hours: holidayMode(s) })),
        on_leave: leave ? orNone(leave, []).filter(l => l.to >= ctx.today).map(l => ({ who: l.name, days: range(l) })) : null,
        ...onPortal(ctx, onInfo ? '/leads/info' : '/leads/hours'),
      })
    },
  }),
  tool({
    name: 'lead_setup',
    title: 'Settings · Pages, brands, team',
    area: 'Lead View',
    about: 'How Lead View is set up: the Facebook Pages, Instagram accounts and WhatsApp numbers that come into the Inbox and whether each is receiving, the brands with their outlets and salespeople, who answers the Inbox and who is on the team with what role, the labels, and how many ads have no outlet yet.',
    also: 'settings connected page receiving paused reconnect customer service team members role access salespeople labels ads without outlet',
    pages: ['/leads/settings'],
    may: opens,
    async run(_, ctx) {
      const [{ loadAds, loadAgentBrands, loadAgents, loadLabels, loadPages, loadTeam }, { managedPages }, { STATE_LABEL, pageName, pageState }, { ROLES, stopped, subLine }] = await Promise.all([
        import('@/lib/leads/server'), import('@/lib/leads/pages-server'), import('@/lib/leads/pages'), import('@/lib/leads/team'),
      ])
      const [{ config, places }, pages, managed, team, agents, handles, labels, ads] = await Promise.all([
        readPlaces(), loadPages(), managedPages(), loadTeam(), loadAgents(), loadAgentBrands(), shows(ctx, '/leads') ? loadLabels() : null, loadAds(),
      ])
      const brandsOf = new Map(orNone(handles, []).map(h => [h.userId, h.brandIds]))
      return said({
        pages: orNone(pages, []).map(p => said({
          page: pageName(p, managed), channel: CHANNEL_LABEL[p.channel], brand: places.brand(p.brandId), state: STATE_LABEL[pageState(p, managed)], connected: `${dayOf(p.connectedAt)}${p.connectedByName ? ` by ${p.connectedByName}` : ''}`,
        })),
        brands: config.brands.map(b => said({
          brand: b.name, outlets: places.outlets.filter(o => o.brandId === b.id).map(o => o.name),
          salespeople: b.sales.map(s => said({ name: s.name, showroom: s.showroom, leads_last_7_days: s.week })), shares_leads: b.sales.length ? (b.handoffMode === 'rotate' ? 'In turn' : 'By hand') : null,
        })),
        answers_the_inbox: orNone(agents, []).map(p => { const only = brandsOf.get(p.id); return only?.length ? `${p.name} (${only.map(places.brand).join(', ')} only)` : p.name }),
        team: orNone(team, []).map(m => said({
          name: m.name, role: ROLES[m.role][0], sees: m.role === 'outlet' ? m.outlets.map(id => places.outlet(id)).filter(Boolean).join(', ') || 'All outlets' : 'All outlets', may_reply: m.role === 'outlet' ? m.reply : null,
          stopped: stopped(m) ? subLine(m, places.outlets) : null, from: m.from, until: m.to,
        })),
        labels: labels ? orNone(labels, []).map(l => ({ label: l.name, customers: l.used })) : null,
        ads_with_no_outlet: orNone(ads, []).filter(x => !x.outletId).length,
        ...onPortal(ctx, '/leads/settings'),
      })
    },
  }),
  listTool({
    name: 'lead_history',
    title: 'Audit log',
    area: 'Lead View',
    about: 'Who changed Lead View\'s set-up, when and what: General info, Reply rules, Reply templates, the Step library, AI Agent, Data Center, Working hours, Campaigns and Settings, the newest first. It reaches back over the newest 500 changes. What happened in a chat is in lead_conversation.',
    also: 'audit log changes edited deleted added paused who changed the reply rule template history',
    pages: ['/leads/audit'],
    may: opens,
    input: {
      search: text('Words in who changed it, the section, the item or the change.'),
      action: choice('One kind of change.', ['any', 'Added', 'Edited', 'Deleted', 'Paused', 'Resumed'], 'any'),
      ...daysAsked('last_30_days'),
    },
    async run(a, ctx) {
      const [{ loadAds, loadAudit, loadFlows }, { auditRow }, { ruleLog }] = await Promise.all([import('@/lib/leads/server'), import('@/lib/leads/audit'), import('@/lib/leads/pages')])
      const days = daysOf(a, ctx.today), { changes, lines } = got(await loadAudit()), oldest = changes.at(-1)?.occurred_at
      const lineOf = new Map(lines.map(l => [l.table_name, l]))
      const found = changes.filter(c => within(c.occurred_at, days)).flatMap(c => {
        const row = auditRow(c, lineOf.get(c.table_name))
        return row ? [{ c, row }] : []
      })
      // A rule is kept by its ad's number: Reply rules' own log says which ad, when, and what answers it now.
      const ruled = found.some(f => f.row.module === 'Reply rules')
      const [at, ads, flows] = await Promise.all([ruled ? readPlaces() : null, ruled ? loadAds() : null, ruled ? loadFlows() : null])
      const adNames = new Map((ads ? orNone(ads, []) : []).map(x => [x.adId, x.name || x.headline]))
      const names = {
        brand: (id: string) => at?.places.brand(id) ?? 'A brand', outlet: (id: string) => at?.places.outlet(id) ?? 'An outlet',
        ad: (id: string) => cut(adNames.get(id) || `Ad ${id}`, 90), templates: flows ? orNone(flows, []) : [],
      }
      const rows = found.map(({ c, row }) => {
        const rule = row.module === 'Reply rules' ? ruleLog([c], names).map(l => l.what).join('; ') : ''
        // Steps are kept as data: that they changed is all those words say.
        return rule ? { ...row, item: '', change: rule } : { ...row, change: row.change.replace(/“[[{][^”]*” → “[[{][^”]*”/g, 'changed') }
      }).filter(r => (a.action === 'any' || r.action === a.action) && finds(a.search, r.by, r.module, r.item, r.change))
      return {
        days, changes: rows.length,
        ...(changes.length >= 500 && oldest && dayOf(oldest) > days.from ? { note: `The newest 500 changes reach back to ${dayOf(oldest)} only.` } : {}),
        by_section: Object.fromEntries([...groupsOf(rows, r => r.module)].map(([section, rs]) => [section, rs.length])),
        rows: rows.map(r => said({ at: minute(r.at), by: r.by, section: r.module, item: cut(r.item, 100), action: r.action, change: cut(r.change, 300) })),
        ...onPortal(ctx, '/leads/audit'),
      }
    },
  }),
]
