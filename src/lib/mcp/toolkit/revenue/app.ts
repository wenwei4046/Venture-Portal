import type { InsightInput } from '@/components/member/app/insight/insight-model'
import type { PeriodKind } from '@/components/member/app/insight/period'
import type { TeamKidVM } from '@/components/member/app/profile/profile-vm'
import { payoutStepsLabel } from '@/lib/commission/payout-steps'
import type { ArenaMetric, ArenaRankedPerson, MemberArenaSnapshot } from '@/lib/member/arena'
import type { ContsBook } from '@/lib/member/conts-book'
import type { MemberMembership, MemberPerson, MemberReadContext, OptionCharge } from '@/lib/member/types'
import { hasTab } from '@/lib/page-tabs'
import { isPrincipalAccount } from '@/lib/view-as'
import type { User } from '@/types'
import { ToolProblem, choice, listTool, month, text, tool, type PortalTool, type ToolContext } from '../../tool'
import { finds, onPortal, r2, said, sum } from '../shape'
import { byName, moment } from './shared'

/**
 * The Revenue app's own screens as tools (2026-12-25), by the app's readers and models: a member reads themselves and their
 * team, the Principal anybody, or a whole sub-department. Never a cost nor how one is made: the app says neither to a
 * member. My income and My honours are worked out by the service role, so they have no tool.
 */

/** The app's gate on a page: the member's key, or a Principal looking at somebody. */
const inApp = (key: string) => (user: User) => isPrincipalAccount(user) || user.permissions.includes(key)

const PERSON = text('Somebody of the team, by name. Oneself when left out; for the Principal, the whole sub-department.')
const SUB = text('The sub-department, by name: Fair, IR, DC. Their first one when left out.')
const PERIOD = choice('The month given, or the quarter or the year it is in.', ['month', 'quarter', 'year'], 'month')
const KIND: Readonly<Record<'month' | 'quarter' | 'year', PeriodKind>> = { month: 'monthly', quarter: 'quarterly', year: 'annual' }

/** One decimal, as the app prints a margin (30.5). */
const one = (n: number | null): number | null => (n === null ? null : Math.round(n * 10) / 10)

function got<T>(answer: { ok: true; data: T } | { ok: false; error: string }): T {
  if (!answer.ok) throw new ToolProblem(answer.error)
  return answer.data
}

/** Whose app is read: oneself (nobody named), somebody of the team, or the whole sub-department (a Principal naming nobody). */
async function whose(ctx: ToolContext, a: { sub_department: string | undefined; person?: string | undefined }) {
  const { loadMemberData } = await import('@/lib/member/server')
  const data = await loadMemberData({ lite: true })
  if (!data.configured) throw new ToolProblem(data.message ?? 'The Revenue app could not be read.')
  const principal = isPrincipalAccount(ctx.user)
  // A view held for the CRM alone opens none of these pages.
  const seats = data.memberships.filter(m => !m.crm)
  if (!seats.length) throw new ToolProblem('This account has no place in a Revenue sub-department, so the app holds no sales, team or scheme of its own for it.')
  const subs = a.sub_department ? [byName(seats, m => m.name, a.sub_department, 'among the sub-departments open to this account')] : seats
  let sub: MemberMembership = subs[0]
  let person: MemberPerson | null = null
  if (a.person) {
    const everybody = subs.flatMap(s => s.people.map(p => ({ s, p })))
    const found = byName(everybody.filter((x, i) => everybody.findIndex(y => y.p.id === x.p.id) === i), x => x.p.name, a.person, `in ${subs.map(s => s.name).join(', ')}`)
    sub = found.s
    if (principal || !(found.p.self || found.p.id === data.profile.id)) person = found.p
  }
  const context: MemberReadContext | undefined = principal && person ? { staffId: person.id, subDepartmentId: sub.id } : undefined
  const whole = principal && !person
  return { data, sub, person, principal, context, whole, name: person?.name ?? (whole ? `All of ${sub.name}` : data.profile.name) }
}
type Whose = Awaited<ReturnType<typeof whose>>

/** Which of these pages of the app they open: a Principal reads it with no box of its own, and then every one. */
function openOf(user: User, tabs: readonly string[]): ReadonlySet<string> {
  const held = tabs.filter(t => hasTab(user.tabs, t))
  return new Set(held.length ? held : tabs)
}

/** A page of somebody's own: a whole sub-department has none, and a member's app shows nobody else's. */
function ownPage(who: Whose, theirs: string, everybodys: string): void {
  if (who.whole) throw new ToolProblem(`Name whose. Everybody’s are in ${everybodys}.`)
  if (who.person && !who.principal) throw new ToolProblem(`A member’s app shows their own ${theirs} only.`)
}

/** The app's page as the person reads it: which one, the sub-department, whom a Principal views. */
const inTheApp = (ctx: ToolContext, who: Whose, query: Record<string, string>) =>
  onPortal(ctx, '/member', { ...query, department: who.sub.id, staff: who.context?.staffId })

interface Asked { month: string; period: 'month' | 'quarter' | 'year'; sub_department: string | undefined; person: string | undefined }
/** Whose Insight is asked for, and — of IR and DC — The Conts ERP's orders it is made of (2026-12-26): no margin, no KPI. */
async function whoseInsight(ctx: ToolContext, a: Asked): Promise<{ who: Whose; conts: ContsBook | null }> {
  if (a.month > ctx.month) throw new ToolProblem(`${a.month} has not come yet.`)
  const [who, { crmBrandsOfView }] = await Promise.all([whose(ctx, a), import('@/lib/member/crm-view')])
  if (!crmBrandsOfView(who.sub.code || who.sub.name)?.length) return { who, conts: null }
  const { loadContsBook } = await import('@/lib/member/conts-book-server')
  return { who, conts: got(await loadContsBook(who.sub.id, who.context, who.whole)) }
}

/** IR's or DC's Insight over a period: these people's orders in it (one's own; a whole sub-department's), as its page counts them. */
async function contsInsight(ctx: ToolContext, a: Asked, who: Whose, book: ContsBook) {
  const [{ periodOf }, model] = await Promise.all([import('@/components/member/app/insight/period'), import('@/components/member/app/insight/conts/conts-model')])
  const period = periodOf(KIND[a.period], a.month, ctx.month), staff = who.person?.id ?? (who.whole ? null : who.data.profile.id)
  return { period, model, staff, figures: (ids: readonly string[] | null) => model.contsFigures(book, period, ids && new Set(ids)) }
}

/** Insight over a period, as the app reads it, for whoever it is. A whole sub-department's bills only a month at a time: a year of Fair's is thousands. */
async function insight(ctx: ToolContext, a: Asked, who: Whose) {
  const [{ periodOf }, member, { loadMemberKpiSummary, loadMemberTeamKpiSummary }, { firstName }] = await Promise.all([
    import('@/components/member/app/insight/period'), import('@/lib/member/server'), import('@/lib/member/kpi-summary-server'), import('@/components/member/app/format'),
  ])
  const period = periodOf(KIND[a.period], a.month, ctx.month)
  const monthly = period.kind === 'monthly'
  const { data, sub, person, context, whole } = who
  const base = { period, bands: data.bands, name: who.name, title: whole ? '' : person?.title ?? sub.title }

  if (whole) {
    const { departmentKpi } = await import('@/lib/member/department-view')
    const all = got(await member.loadDepartmentInsight(sub.id, period.from, period.through))
    const book = monthly ? got(await member.loadDepartmentOrderBook(sub.id, period.from, period.through)) : null
    const input: InsightInput = { ...base, book, me: null, downline: all.people, target: null, kpi: monthly ? departmentKpi(all) : null, kpiEnabled: all.kpi.enabled, whole: sub.name }
    return { input, team: all.team }
  }
  if (person && !context) {
    // A member reading somebody of their team: that person's bills and KPI items, as Insight › My team opens them.
    const [book, kpi] = await Promise.all([
      member.loadMemberTeamOrderBook(sub.id, person.id, period.from, period.through),
      loadMemberTeamKpiSummary(sub.schemeId, person.id, monthly ? period.from : ctx.month),
    ])
    const rule = kpi.ok ? kpi.data : null
    const input: InsightInput = { ...base, book: got(book), me: null, downline: [], target: null, kpi: monthly ? rule : null, kpiEnabled: rule?.enabled, of: firstName(person.name) }
    return { input, team: null }
  }
  const [book, kpi, own, range] = await Promise.all([
    member.loadMemberOrderBook(sub.id, period.from, period.through, context),
    loadMemberKpiSummary(sub.schemeId, context, monthly ? period.from : ctx.month),
    monthly ? member.loadMemberInsight(period.from, context) : null,
    monthly ? null : member.loadMemberInsightRange(sub.id, period.from, period.through, context),
  ])
  const rule = kpi.ok ? kpi.data : null
  const blocks = own ? got(own).blocks : []
  const block = blocks.find(b => b.membershipId === sub.id) ?? blocks[0] ?? null
  const over = range ? got(range) : null
  const input: InsightInput = {
    ...base, book: got(book), me: block?.me ?? over?.me ?? null, downline: block?.downline ?? over?.downline ?? [], target: block?.target ?? null, kpi: monthly ? rule : null, kpiEnabled: rule?.enabled,
  }
  // A brand's own units (2990s) count toward no threshold of the sub-department's: the Arena knows them brand by brand.
  if (monthly && rule?.enabled && rule.threshold !== null && input.downline.length) {
    const [{ fetchMemberArena }, { ownSchemeBrandCodes, ownSchemeKpiQty }] = await Promise.all([import('@/app/(member)/member/arena-actions'), import('@/lib/member/arena')])
    const arena = await fetchMemberArena(sub.id, period.from, 'monthly', context, { history: false })
    const codes = arena.ok ? ownSchemeBrandCodes(arena.data.brands) : []
    if (arena.ok && codes.length) input.ownSchemeKpi = new Map(arena.data.people.map(p => [p.id, ownSchemeKpiQty(p, codes)]))
  }
  return { input, team: block?.team ?? null }
}

/** The Arena's boards of a window, and every fair's booths when a board needs them. */
async function boards(who: Whose, from: string, window: PeriodKind, history: boolean): Promise<MemberArenaSnapshot> {
  const { fetchDepartmentArena, fetchMemberArena } = await import('@/app/(member)/member/arena-actions')
  return got(who.whole ? await fetchDepartmentArena(who.sub.id, from, window, { history }) : await fetchMemberArena(who.sub.id, from, window, who.context, { history }))
}

/** Whether KPI counts here now, and what a person needs of it. */
async function kpiRule(who: Whose, now: string) {
  if (who.whole) {
    const { loadDepartmentInsight } = await import('@/lib/member/server')
    const read = await loadDepartmentInsight(who.sub.id, now, now)
    return read.ok ? read.data.kpi : { enabled: false, threshold: null }
  }
  const { loadMemberKpiSummary } = await import('@/lib/member/kpi-summary-server')
  const read = await loadMemberKpiSummary(who.sub.schemeId, who.context, now)
  return { enabled: read.ok && read.data.enabled, threshold: read.ok ? read.data.threshold : null }
}

const BILLS = ['all', 'counted', 'waiting_for_deposit', 'cost_pending'] as const

export const REVENUE_APP: readonly PortalTool[] = [
  tool({
    name: 'my_sales',
    title: 'Revenue app · Insight',
    area: 'Revenue',
    about: 'The Revenue app’s Insight over a month, a quarter or a year: counted sales against the target, what waits for a deposit, KPI items against the threshold, the margin by brand and the tier it reaches, and the team with each person’s sales. IR’s and DC’s are The Conts ERP’s sales orders: what was signed, what has come in, and how many have their 1st payment in (its commission may be paid) and their last (the balance of it). Oneself, or somebody of the team; the Principal may name anybody, or nobody for a whole sub-department.',
    also: 'today my month sales target kpi margin tier brand team downline salesperson performance insight group sales streak promotion',
    tabs: ['rev.insight'],
    may: inApp('member_insight'),
    input: { month: month(), period: PERIOD, person: PERSON, sub_department: SUB },
    async run(a, ctx) {
      const { who, conts } = await whoseInsight(ctx, a)
      if (conts) {
        const { period, staff, figures } = await contsInsight(ctx, a, who, conts)
        const f = figures(staff ? [staff] : null), sellers = [...new Map(figures(null).orders.flatMap(o => o.holders).map(h => [h.id, h.name]))].map(([id, name]) => ({ name, f: figures([id]) }))
        const totals = (x: typeof f) => ({ sales: r2(x.sales), sales_orders: x.orders.length, received: r2(x.received),
          // Rules' own payment tranches (2026-12-26), else the ERP's 1st and last payment.
          ...(conts.tranches ? { first_tranche_in: x.first.orders.length, ...(x.last ? { last_tranche_in: x.last.orders.length } : {}) } : { first_payment_in: x.first.orders.length, paid_in_full: x.last?.orders.length ?? 0 }) })
        return {
          ...said({ who: who.name, title: who.whole ? '' : who.person?.title ?? who.sub.title, sub_department: who.sub.name, period: period.label, from: period.from, until: period.through }),
          ...totals(f), to_come: r2(f.sales - f.received),
          note: `The Conts ERP’s sales orders, from the day each is signed. ${conts.tranches ? `Commission is paid out as the customer pays: ${payoutStepsLabel(conts.tranches.filter(t => t.pays > 0))}` : 'The 1st payment in: its commission may be paid; paid in full: the balance of it'}. No margin, target or KPI is kept for them.`,
          ...(sellers.length > 1 ? { by_salesperson: sellers.sort((x, y) => y.f.sales - x.f.sales).map(s => ({ name: s.name, ...totals(s.f) })) } : {}),
          ...inTheApp(ctx, who, { page: 'insight' }),
        }
      }
      const [{ input, team }, model, { blendedMargin, gateProgress }] = await Promise.all([insight(ctx, a, who), import('@/components/member/app/insight/insight-model'), import('@/lib/member/insight')])
      const { book, target, period } = input
      const view = model.insightMain(input)
      const kpi = model.kpiView(input, who.sub.name)
      const done = model.counted(book)
      const held = model.waiting(book)
      const standing = model.marginStanding(book, input.bands)
      const pills = new Map(view.personal.brands.map(b => [b.code, b.pill]))
      const rows = new Map(input.downline.map(d => [d.staffId, d]))
      const everyone = input.me ? [input.me, ...input.downline] : input.downline
      const own = sum(done, o => o.revenue)
      const apart = done.filter(model.ownSchemeBill)
      return {
        ...said({ who: who.name, title: input.title, sub_department: who.sub.name, period: period.label, from: period.from, until: period.through }),
        ...(book ? {
          sales: said({
            counted: own, orders: done.length, target: target?.personal, still_to_go: gateProgress(own, target?.personal)?.gap, target_must_be_met_months_running: target?.months,
            waiting_for_a_deposit: held.length ? { orders: held.length, sales: sum(held, o => o.revenue) } : null,
            of_which_brands_on_their_own_scheme: apart.length ? { orders: apart.length, sales: sum(apart, o => o.revenue), note: 'In no margin and on no brand’s ladder below.' } : null,
          }),
          margin: said({
            overall_pct: one(standing.margin), none_because: standing.margin === null ? view.personal.overall : null, tier_every_brand_reaches: who.whole ? null : standing.tier?.label, bills_without_a_cost: standing.blind || null, held_because: view.personal.notice?.body,
          }),
          brands: model.brandStats(book, input.bands).map(b => said({ brand: model.brandName(b.code), sales: r2(b.goods), orders: b.orders, margin_pct: one(b.margin), tier: pills.get(b.code), bills_without_a_cost: b.blind || null })),
          kpi: kpi.enabled ? said({ items_sold: Number(kpi.total), standing: kpi.pill, needed: period.kind === 'monthly' ? kpi.need : null, items: kpi.how?.items.map(i => ({ item: i.name, sold: i.n })) }) : 'KPI items are not counted',
        } : {}),
        // A director's: every bill of the sub-department, not theirs alone. The whole's over more than a month has only this.
        ...(team && !(who.whole && book) ? { whole_sub_department: said({
          sales: r2(team.sales), orders: team.orders, waiting_for_a_deposit: r2(team.held) || null, margin_pct: one(blendedMargin(team)), kpi_items: team.kpiQty || null, bills_without_a_cost: team.blindOrders || null,
        }) } : {}),
        ...said({ months_toward_the_target: target?.streak?.map(m => ({ month: m.period, sales: r2(m.sales), met: m.met })) }),
        ...(input.downline.length ? { team: {
          people: everyone.length, sales: sum(everyone, p => p.sales), ...said({ target: target?.group, kpi_threshold_hit_by: view.team.kpiHit.value === '—' ? null : view.team.kpiHit.value }),
          members: view.team.rows.filter(r => !r.mine).map(r => {
            const p = rows.get(r.id)
            return said({ name: r.name, title: r.title, sales: p ? r2(p.sales) : null, orders: p?.orders, waiting_for_a_deposit: p?.held ? r2(p.held) : null, kpi_items: p?.kpiQty || null, margin: r.meta })
          }),
        } } : {}),
        ...said({ note: book ? null : 'Brands and KPI items of a whole sub-department are read a month at a time.' }),
        ...inTheApp(ctx, who, { page: 'insight' }),
      }
    },
  }),
  listTool({
    name: 'my_sales_orders',
    title: 'Revenue app · My sales orders',
    area: 'Revenue',
    about: 'The bills behind the Revenue app’s Insight: number, customer, venue and week, brand, sales, whether the deposit is in, margin with its tier, KPI items, and what is shared, cut or topped up. Oneself, or somebody of the team; the Principal may name anybody, or nobody for a whole sub-department’s month. Five bills or fewer come with their items. IR’s and DC’s are The Conts ERP’s sales orders: the total, each payment of its terms and what is in, and the CRM customer and the ad it is linked to.',
    also: 'my bills orders order book deposit due cost pending customer fair week brand share order commission ratio',
    tabs: ['rev.insight'],
    may: inApp('member_insight'),
    input: {
      month: month(), period: PERIOD, person: PERSON, sub_department: SUB,
      status: choice('counted (the deposit is in; of IR and DC, the 1st payment or tranche), waiting_for_deposit, cost_pending (no margin yet), or all.', BILLS, 'all'),
      search: text('Words in the number, paper reference, customer, venue, brand or salesperson.'),
    },
    async run(a, ctx) {
      const { who, conts } = await whoseInsight(ctx, a)
      if (conts) {
        const { period, model, staff, figures } = await contsInsight(ctx, a, who, conts), { first } = figures(null)
        const rows = conts.orders
          .filter(o => o.month >= period.from && o.month <= period.through && (!staff || o.holders.some(h => h.id === staff)))
          .filter(o => a.status === 'all' || (model.counts(o) && (a.status === 'counted' ? first.has(o) : a.status === 'waiting_for_deposit' && !first.has(o))))
          .filter(o => finds(a.search, o.doc, o.customer, o.project, o.seller.name, o.chat?.who?.name, o.chat?.who?.ad))
          .sort((x, y) => y.date.localeCompare(x.date) || y.doc.localeCompare(x.doc))
        const signed = rows.filter(model.counts)
        return {
          who: who.name, sub_department: who.sub.name, period: period.label,
          sales_orders: signed.length, total: sum(signed, o => o.total), received: sum(signed, o => o.paid),
          ...inTheApp(ctx, who, { page: 'insight' }),
          rows: rows.map(o => said({
            order: o.doc, date: o.date, customer: o.customer, project: o.project === o.customer ? null : o.project, salesperson: o.seller.name,
            shared: o.holders.length > 1 ? o.holders.map(h => `${h.name} ${Math.round(h.part * 100)}%`).join(', ') : null,
            total: r2(o.total), received: r2(o.paid), to_come: r2(Math.max(0, o.balance)), standing: model.standing(o, conts.tranches).text,
            commission: conts.tranches ? model.contsSheet(o, { who: null, tranches: conts.tranches }).tranches.map(t => said({ when: t.name, needs: t.amount, pays: t.pays, collected: t.state === 'in', still: t.line })) : null,
            payments: o.steps.map((s, i) => said({ payment: model.stepName(s, i), percent: s.bp === null ? null : s.bp / 100, amount: r2(s.amount), received: r2(s.paid), waiting_to_be_confirmed: s.waiting ? r2(s.waiting) : null, in: s.received })),
            chat: !o.chat ? 'No chat linked' : o.chat.who ? said({ customer: o.chat.who.name, ad: o.chat.who.ad || 'No ad', first_message: moment(o.chat.who.since) }) : 'Linked to a customer outside this CRM',
          })),
        }
      }
      const [{ input }, model] = await Promise.all([insight(ctx, a, who), import('@/components/member/app/insight/insight-model')])
      const { book } = input
      if (!book) throw new ToolProblem(`The bills of all of ${who.sub.name} are read a month at a time: ask with period = month, or name somebody.`)
      const week = new Map(model.billGroups(input).flatMap(g => g.orders.map(o => [o.id, g.title] as const)))
      const counted = new Set(model.counted(book).map(o => o.id))
      const waiting = new Set(model.waiting(book).map(o => o.id))
      const bills = book.orders.map(o => ({ o, sheet: model.orderSheet(input, o.id)! }))
        .filter(({ o, sheet }) => a.status === 'all' || (a.status === 'counted' ? counted.has(o.id) : a.status === 'waiting_for_deposit' ? waiting.has(o.id) : sheet.tier === 'Cost pending'))
        .filter(({ o }) => finds(a.search, o.number, o.ref, o.customer, o.venue, model.brandName(o.brand), o.seller?.name))
        .sort((x, y) => y.o.date.localeCompare(x.o.date) || y.o.number.localeCompare(x.o.number))
      const total = (ids: ReadonlySet<string>) => ({ orders: bills.filter(b => ids.has(b.o.id)).length, sales: sum(bills.filter(b => ids.has(b.o.id)), b => b.o.revenue) })
      return {
        who: who.name, sub_department: who.sub.name, period: input.period.label,
        counted: total(counted), waiting_for_a_deposit: total(waiting),
        ...inTheApp(ctx, who, { page: 'insight', view: 'bills' }),
        rows: bills.map(({ o, sheet }) => said({
          order: o.number, ref: o.ref, date: o.date, counts_in: o.recognitionMonth === o.sourceMonth ? null : o.recognitionMonth, customer: o.customer,
          salesperson: who.whole ? o.seller?.name ?? 'No salesperson' : null, week: week.get(o.id), venue: o.venue, organiser: o.organiser, brand: model.brandName(o.brand),
          bill_total: r2(o.total), paid: r2(o.paid), sales: r2(o.fullRevenue ?? o.revenue), counted_as: o.fullRevenue !== undefined && r2(o.fullRevenue) !== r2(o.revenue) ? r2(o.revenue) : null,
          status: sheet.status, margin_pct: one(o.margin), tier: sheet.tier, kpi_items: o.kpiQty || null,
          note: [sheet.share, sheet.oldBill, sheet.arena, sheet.ratio].flatMap(x => (x ? [`${x.line} (${x.sub})`] : [])),
          items: bills.length <= 5 ? o.lines.map(l => said({ item: l.name, code: l.code === l.name ? null : l.code, qty: l.qty, amount: r2(l.amount), kpi_items: l.kpiQty || null })) : null,
        })),
      }
    },
  }),
  tool({
    name: 'arena',
    title: 'Revenue app · Arena',
    area: 'Revenue',
    about: 'The Revenue team’s rankings over a month, a quarter or a year. totals: everybody’s place by sales, margin and KPI items. by_brand: the sales and margin places brand by brand. fairs: how often each finished 1st, 2nd or 3rd at their own fair, and the highest fair records. championship: the points of its seven contributions added up.',
    also: 'ranking leaderboard top seller first place who sold the most championship points fair record medal best salesperson brand arena',
    tabs: ['rev.arena'],
    may: inApp('member_insight'),
    input: { month: month(), period: PERIOD, board: choice('totals, by_brand, fairs or championship.', ['totals', 'by_brand', 'fairs', 'championship'], 'totals'), person: PERSON, sub_department: SUB },
    async run(a, ctx) {
      if (a.month > ctx.month) throw new ToolProblem(`${a.month} has not come yet.`)
      const [{ addMonths, periodOf }, arena, { boardBrands, fairTallies }, { arenaFairRecords }, champ, who] = await Promise.all([
        import('@/components/member/app/insight/period'), import('@/lib/member/arena'), import('@/components/member/app/arena/arena-model'), import('@/lib/member/arena-history'), import('@/lib/member/championship'), whose(ctx, a),
      ])
      const period = periodOf(KIND[a.period], a.month, ctx.month)
      const head = (snap: MemberArenaSnapshot) => said({
        sub_department: who.sub.name, period: period.label, seen_as: who.whole ? null : who.name,
        places_may_still_move: snap.final ? null : `These months are not closed for everybody: ${(snap.openMonths ?? []).join(', ') || period.label}.`, fair_results: snap.historyError,
      })
      const me = who.person?.id ?? null
      const mine = (id: string, self: boolean) => (me ? id === me : self) || null
      const placed = (people: MemberArenaSnapshot['people'], metric: ArenaMetric, brand?: string) => arena.arenaRankings(people, metric, brand).filter(p => p.position !== null)
      const board = (rows: ArenaRankedPerson[], value: (n: number) => number | null, called: string) => rows.map(p => said({ place: p.position, name: p.name, them: mine(p.id, p.self), [called]: p.value === null ? null : value(p.value) }))
      const link = (query: Record<string, string>) => inTheApp(ctx, who, { page: 'arena', ...query })

      if (a.board === 'totals') {
        const [snap, rule] = [await boards(who, period.from, period.kind, false), await kpiRule(who, ctx.month)]
        const place = (metric: ArenaMetric) => new Map(arena.arenaRankings(snap.people, metric).map(p => [p.id, p]))
        const [margin, kpi] = [place('margin'), place('kpi')]
        const ownOnly = new Set(snap.people.filter(arena.arenaOwnOnly).map(p => p.id))
        return {
          ...head(snap), kpi_items_counted: rule.enabled,
          people: arena.arenaRankings(snap.people, 'sales').map(p => {
            const m = margin.get(p.id), k = kpi.get(p.id)
            return said({
              name: p.name, them: mine(p.id, p.self), sales_place: p.position, sales: r2(p.value ?? 0),
              margin_place: m?.position, margin_pct: m?.position ? one(m.value) : null, no_margin_because: m?.position ? null : m?.pending ? 'Cost pending' : ownOnly.has(p.id) ? 'Own scheme' : null,
              kpi_place: rule.enabled ? k?.position : null, kpi_items: rule.enabled && k?.position ? k.value : null,
            })
          }),
          ...link({}),
        }
      }
      if (a.board === 'by_brand') {
        const snap = await boards(who, period.from, period.kind, false)
        const margins = new Set(boardBrands(snap, true).map(b => b.code))
        return {
          ...head(snap),
          brands: boardBrands(snap).map(b => said({
            brand: b.label, sales: board(placed(snap.people, 'sales', b.code), r2, 'sales'), margin: margins.has(b.code) ? board(placed(snap.people, 'margin', b.code), one, 'margin_pct') : null,
          })),
          ...link({ view: 'board', board: 'sales' }),
        }
      }
      if (a.board === 'fairs') {
        const snap = await boards(who, period.from, period.kind, true)
        const tallies = fairTallies(snap.people, snap.history ?? null, period.from, period.through)
        const own = tallies.find(t => mine(t.id, t.self))
        return {
          ...head(snap),
          people: tallies.filter(t => t.position !== null).map(t => said({ place: t.position, name: t.name, them: mine(t.id, t.self), fairs: t.fairs.length, first: t.g, second: t.s, third: t.b })),
          ...said({
            their_fairs: own?.fairs.map(f => said({ week: f.week, venue: f.venue, brand: f.brand, from: f.start, to: f.end, sales: r2(f.sales), place: `${f.position} of ${f.of}` })),
            highest_fair_records: snap.history ? arenaFairRecords(snap.history).filter(r => r.position !== null && r.value !== null).slice(0, 10)
              .map(r => said({ place: r.position, name: r.name, sales: r2(r.value!), venue: r.venue, brand: r.brand, from: r.start, to: r.end })) : null,
          }),
          ...link({ view: 'record' }),
        }
      }
      // Each month of the period is worked out on its own, one after another: a year's would be twelve reads for one question.
      if (a.period === 'year') throw new ToolProblem('The championship is read a month or a quarter at a time. A year’s points are its quarters’ added up.')
      const months: string[] = []
      for (let m = period.from; m <= period.through; m = addMonths(m, 1)) months.push(m)
      const snaps: MemberArenaSnapshot[] = []
      for (const m of months) snaps.push(await boards(who, m, 'monthly', !snaps.length))
      const rule = await kpiRule(who, ctx.month)
      const last = snaps[snaps.length - 1]
      const history = snaps[0].history ?? null
      const standings = champ.championshipStandings(snaps.map(s => champ.championshipMonth({
        month: s.period, people: s.people, brands: s.brands.map(b => b.code), marginBrands: arena.marginBrandCodes(s.brands), tiers: s.tiers, history, kpi: rule,
      })))
      return {
        ...head(last), months_counted: months,
        standings: standings.filter(s => s.position !== null).map(s => said({
          place: s.position, name: s.name, them: mine(s.id, s.id === last.selfId), points: s.total, sales_by_brand: s.parts.salesByBrand, fair_results: s.parts.fairResults, total_sales: s.parts.totalSales,
          margin_by_brand: s.parts.marginByBrand, total_margin: s.parts.totalMargin, kpi: s.parts.kpi, highest_fair_record: s.parts.record,
        })),
        ...link({ view: 'board', board: 'champ' }),
      }
    },
  }),
  tool({
    name: 'revenue_team',
    title: 'Revenue app · Team & capacity',
    area: 'Revenue',
    about: 'Somebody’s place in their Revenue sub-department as the app draws it: the directors and uplines above them, everybody below them at every level with this month’s sales and whether they are selling or have hit the KPI threshold, and how many places the sub-department has left. For the Principal naming nobody, everybody below its director.',
    also: 'my team downline upline who reports to capacity open places group leader recruit direct report kpi hit',
    tabs: ['rev.team'],
    may: inApp('member_portal'),
    input: { person: PERSON, sub_department: SUB },
    async run(a, ctx) {
      const who = await whose(ctx, a)
      const { sub } = who
      const [{ teamVM }, { loadMemberOrgMap }, { ownSchemeBrandCodes }] = await Promise.all([
        import('@/components/member/app/profile/profile-model'), import('@/lib/member/server'), import('@/lib/member/arena'),
      ])
      const map = got(await loadMemberOrgMap(who.principal ? { subDepartmentId: sub.id } : undefined))
      const director = map.departments.find(d => d.id === sub.id)?.directors[0]?.id
      const [snap, kpi] = [await boards(who, ctx.month, 'monthly', false), await kpiRule(who, ctx.month)]
      const view = teamVM({
        map, departmentId: sub.id, subName: sub.name, staffId: who.person?.id ?? (who.whole ? director ?? '' : who.data.profile.id), people: snap.people, month: ctx.month, kpi, ownSchemeBrands: ownSchemeBrandCodes(snap.brands),
        capacity: sub.capacity, occupied: sub.occupied, ranks: new Map(sub.people.map(p => [p.id, p.rank])),
      })
      if (!view) throw new ToolProblem(who.whole ? `${sub.name} has no director to start from: name somebody, or ask sales_groups for the whole tree.` : `${who.name} holds no place in ${sub.name}.`)
      const staffOf = new Map(map.people.map(p => [p.id, p.staffId]))
      const sold = new Map(snap.people.map(p => [p.id, p]))
      const below = (kids: readonly TeamKidVM[], reportsTo: string): Array<Record<string, unknown>> => kids.flatMap(k => {
        const p = sold.get(staffOf.get(k.id) ?? '')
        const status = view.sheets[k.id]?.stats.find(s => s.label === 'Status')?.value
        return [said({ name: k.name, title: k.title, reports_to: reportsTo, sales: p ? r2(p.sales) : null, orders: p?.orders, standing: status, direct_reports: k.kids.length || null }), ...below(k.kids, k.name)]
      })
      return {
        sub_department: sub.name, month: ctx.month,
        name: view.me.name, ...said({ title: view.sheets[view.me.id]?.role }),
        places: said({ taken: view.capacity.occupied, limit: view.capacity.capacity, standing: view.capacity.chip }),
        ...said({ above: view.ups.flatMap(l => l.nodes.map(n => ({ name: n.name, title: n.title }))) }),
        below: below(view.kids, view.me.name),
        ...inTheApp(ctx, who, { page: 'account', view: 'team' }),
      }
    },
  }),
  listTool({
    name: 'revenue_requests',
    title: 'Revenue app · Requests',
    area: 'Revenue',
    about: 'What somebody of the Revenue team sent HR from the app and where each stands: claims (outstation, Airbnb, air ticket, food, others) with how they are paid, waiting-list applicants with their place in the queue, and replacements. With a number: that request’s history. Requests to share a bill, or that a bill is not theirs, are here only for the Principal.',
    also: 'my claim outstation airbnb food air ticket reimbursement waiting list applicant replacement share order not my order status paid rq',
    tabs: ['rev.requests', 'rev.track'],
    may: inApp('member_requests'),
    input: {
      person: text('Whose, by name, for the Principal. A member reads their own.'),
      number: text('One request, by its number (RQ-2610-004): with its history.'),
      sub_department: SUB,
    },
    async run(a, ctx) {
      const who = await whose(ctx, a)
      ownPage(who, 'requests', 'member_services')
      const [{ requestCode, requestDetailVM, requestTitle }, { requestPageOf }, { loadMemberRequestHistory, loadMemberWaitingQueue }, { klDate }] = await Promise.all([
        import('@/components/member/app/profile/profile-model'), import('@/lib/member/app-pages'), import('@/lib/member/server'), import('@/components/member/app/format'),
      ])
      // Claims are Requests'; a waiting list and a replacement are a page of their own: only what is open of the two.
      const tabs = openOf(ctx.user, ['rev.requests', 'rev.track'])
      const open = { requests: tabs.has('rev.requests'), track: tabs.has('rev.track') }
      const nameOf = (id: string) => who.data.memberships.flatMap(m => m.people).find(p => p.id === id)?.name ?? null
      const sent = who.data.requests
        .filter(r => (!who.principal || r.staffId === who.person?.id) && r.status !== 'draft' && open[requestPageOf(r.kind)] && (!a.number || finds(a.number, requestCode(r))))
        .sort((x, y) => (y.submittedAt ?? y.createdAt).localeCompare(x.submittedAt ?? x.createdAt))
      if (a.number && !sent.length) throw new ToolProblem(`${who.name} has no request ${a.number}.`)
      const queues = open.track ? await loadMemberWaitingQueue(who.context && { staffId: who.context.staffId }) : null
      const lists = queues?.ok ? queues.data : []
      const history = a.number && sent.length === 1 ? await loadMemberRequestHistory(sent[0].id) : null
      const asked = !a.number && open.requests ? await billRequests(who.context) : {}
      return {
        who: who.name,
        ...said({
          waiting_list: lists.filter(q => q.rows.length).map(q => ({ sub_department: q.name, in_the_queue: q.rows.length, their_own: q.rows.filter(r => r.mine).map(r => `#${r.position} ${r.name}`) })),
          history: history?.ok ? requestDetailVM(sent[0], history.data, { nameOf, readOnly: true, queues: lists }).log.map(e => said({ what: e.what, who: e.who === 'You' ? who.name : e.who, when: e.when, note: e.note })) : null,
        }),
        ...asked,
        ...inTheApp(ctx, who, { page: 'account', view: open.requests ? 'requests' : 'track' }),
        rows: sent.map(r => {
          const d = requestDetailVM(r, null, { nameOf, readOnly: true, queues: lists })
          return said({
            number: d.code, what: requestTitle(r, nameOf), status: d.status, sent_on: klDate(r.submittedAt ?? r.createdAt),
            ...Object.fromEntries(d.facts.filter(f => !['Submitted', 'Current step'].includes(f.l)).map(f => [f.l.toLowerCase().replace(/[^a-z]+/g, '_'), f.v])),
            hr_wrote: r.note,
          })
        }),
      }
    },
  }),
  tool({
    name: 'my_brand_weeks',
    title: 'Revenue app · My brand weeks',
    area: 'Revenue',
    about: 'Where somebody of the Revenue team worked each fair weekend of this month and the two before it, up to this week’s: the brand, the venue and the organiser — the booth the ERP’s Sales Attending lists them at, or the one they wrote the most bills at. Everybody’s, by month, is brand_weeks.',
    also: 'which fair am i at booth weekend roster brand week sales attending venue',
    tabs: ['rev.brand_weeks'],
    may: inApp('member_insight'),
    input: { person: text('Whose, by name, for the Principal. A member reads their own.'), sub_department: SUB },
    async run(a, ctx) {
      const who = await whose(ctx, a)
      ownPage(who, 'brand weeks', 'brand_weeks')
      const { brandWeeksVM } = await import('@/components/member/app/profile/brand-weeks-model')
      const snap = await boards(who, ctx.month, 'monthly', true)
      if (!snap.history) throw new ToolProblem(snap.historyError ?? 'The brand weeks could not be read.')
      return {
        who: who.name, sub_department: who.sub.name,
        months: brandWeeksVM(snap, ctx.today, who.person?.id ?? null).map(m => ({
          month: m.period, summary: m.summary,
          weekends: m.weeks.map(w => said({
            week_of: w.key, days: w.when, this_week: w.current || null, brand: w.brandName, venue: w.venue, organiser: w.organizer, none: w.empty,
            from: w.source === 'erp' ? 'The ERP’s Sales Attending' : w.source === 'auto' ? 'Where they wrote the most bills' : null,
          })),
        })),
        ...inTheApp(ctx, who, { page: 'account', view: 'brandWeeks' }),
      }
    },
  }),
  tool({
    name: 'commission_scheme',
    title: 'Revenue app · Commission scheme',
    area: 'Revenue',
    about: 'A Revenue member’s place in the commission scheme and each brand’s margin ladder as the app shows them: title, rank, rate, fixed salary and since when, then every tier with its margin range and what it does — a margin incentive, normal commission, or a cut. What a month paid is on My income in the app.',
    also: 'my rate rank margin tier incentive penalty ladder commission percentage how much commission brand',
    tabs: ['rev.scheme'],
    may: inApp('member_portal'),
    input: { sub_department: SUB },
    async run(a, ctx) {
      const [{ schemeVM }, who] = await Promise.all([import('@/components/member/app/profile/scheme-model'), whose(ctx, a)])
      const { data, sub, principal } = who
      const view = schemeVM({
        name: data.profile.name, ini: '', title: principal ? '' : sub.title, rank: principal ? '' : sub.rank, membership: principal ? undefined : sub, salary: principal ? undefined : data.profile.salary, bands: data.bands, hidden: false,
      })
      return {
        sub_department: sub.name,
        ...(principal ? {} : { name: view.name, role: view.role, ...Object.fromEntries(view.stats.filter(s => s.value !== '—').map(s => [s.label.toLowerCase().replace(/ /g, '_'), s.value])) }),
        brands: view.brands.map(b => ({ brand: b.brand, tiers: b.rows.map(r => ({ tier: r.label, margin: r.value, effect: r.sub })) })),
        note: view.note,
        ...inTheApp(ctx, who, { page: 'account' }),
      }
    },
  }),
  tool({
    name: 'free_tests',
    title: 'Revenue app · Free test',
    area: 'Revenue',
    about: 'The tests the IR team takes in the Revenue app: each with its questions and points, how often one took it, the best and the last score, and what waits for a mark. For whoever writes them: how many people took each, what is still to be marked, and — naming a test — everybody’s scores. Never the questions or their answers.',
    also: 'test quiz training exam score result ir marks attempts',
    tabs: ['rev.tests', 'rev.training'],
    may: user => inApp('member_portal')(user) || user.permissions.includes('rev_training'),
    input: { test: text('One test, by its title: everybody’s scores, for whoever writes the tests.') },
    async run(a, ctx) {
      const [{ fetchAdminTests, fetchTestScores, fetchTests, fetchToMark }, { canDo }] = await Promise.all([import('@/app/(member)/member/training-actions'), import('@/lib/permission-actions')])
      const tabs = openOf(ctx.user, ['rev.tests', 'rev.training'])
      const writes = canDo(ctx.user, 'rev_training', 'view') && tabs.has('rev.training')
      const link = onPortal(ctx, '/member', { page: 'account', view: 'tests' })
      if (a.test) {
        if (!writes) throw new ToolProblem('Everybody’s scores are for whoever writes the tests.')
        const found = byName(got(await fetchAdminTests()), t => t.title, a.test, 'among the tests')
        const scores = got(await fetchTestScores(found.id))
        return { test: found.title, points: found.points, people: scores.map(s => said({ name: s.name, attempts: s.attempts, best: s.best, last: s.last, out_of: s.total, last_waits_for_a_mark: s.lastPending || null, last_on: moment(s.lastAt) })), ...link }
      }
      const mine = tabs.has('rev.tests') ? await fetchTests() : null
      const [all, toMark] = writes ? [await fetchAdminTests(), await fetchToMark()] : [null, null]
      if (mine && !mine.ok && !all?.ok) throw new ToolProblem(mine.error)
      const nothing = !(mine?.ok && mine.data.length) && !(all?.ok && all.data.length)
      return {
        ...(nothing ? { note: 'There is no test yet.' } : {}),
        ...(mine?.ok && !nothing ? { to_take: mine.data.map(t => said({
          test: t.title, about: t.intro, draft: t.published ? null : true, questions: t.questions, points: t.points, attempts: t.attempts, best: t.best, last: t.last, out_of: t.lastTotal, last_waits_for_a_mark: t.lastPending || null, last_on: moment(t.lastAt),
        })) } : {}),
        ...(all?.ok && !nothing ? { written: all.data.map(t => said({ test: t.title, published: t.published, questions: t.questions, points: t.points, people: t.people, attempts: t.attempts, to_mark: t.toMark || null, written_by: t.byName, changed_on: moment(t.updatedAt) })) } : {}),
        ...(toMark?.ok ? said({ waiting_for_a_mark: toMark.data.map(m => ({ test: m.title, name: m.name, handed_in: moment(m.at), score_so_far: `${m.score} of ${m.total}` })) }) : {}),
        ...link,
      }
    },
  }),
  listTool({
    name: 'revenue_library',
    title: 'Revenue app · Library',
    area: 'Revenue',
    about: 'The training files and links the IR team finds in the Revenue app’s Library, by category: title, kind, note, who added it and when, and whether this person has opened it. The files and links themselves open in the app.',
    also: 'training material document pdf video link guide library ir',
    tabs: ['rev.library'],
    may: inApp('member_portal'),
    input: { search: text('Words in the category, the title or the note.') },
    async run(a, ctx) {
      const [{ fetchLibrary }, { safeLink }] = await Promise.all([import('@/app/(member)/member/training-actions'), import('@/lib/rev-training/model')])
      // The site alone: a shared drive's whole address opens it for anybody who has it.
      const host = (url: string | null) => { const link = safeLink(url); return link ? new URL(link).hostname : null }
      const rows = got(await fetchLibrary()).flatMap(c => c.items.map(i => ({ c, i }))).filter(({ c, i }) => finds(a.search, c.name, i.title, i.note, i.fileName))
      return {
        not_opened_yet: rows.filter(({ i }) => !i.seen).length,
        ...onPortal(ctx, '/member', { page: 'account', view: 'library' }),
        rows: rows.map(({ c, i }) => said({ category: c.name, title: i.title, kind: i.kind, file: i.fileName === i.title ? null : i.fileName, on: i.kind === 'link' ? host(i.url) : null, note: i.note, added_by: i.byName, added_on: moment(i.createdAt), opened: i.seen })),
      }
    },
  }),
  listTool({
    name: 'quote_products',
    title: 'Revenue app · Quote’s products',
    area: 'Revenue',
    about: 'What a Revenue member may put in a quote: each SKU with its brand, category, size, whether it may be given free, and a sofa’s seat heights and fabric tiers. When the search comes down to a few models: the options they take and what each charges the customer. No cost and no margin: the Quote works those out in the app. The Product List’s own tools are products and product_settings.',
    also: 'quote product sofa mattress bed frame sku size seat height fabric tier divan leg height special option charge free gift',
    tabs: ['rev.quote'],
    // The members' alone: a Principal's catalogue comes with the whole app's data (4 s), and the Product List tells them more.
    may: user => user.permissions.includes('member_quote'),
    input: {
      search: text('Words in the product’s name, code, brand or size.'),
      category: text('Words of its category: sofa, mattress, bed frame, accessory.'),
    },
    async run(a, ctx) {
      const { loadMemberCatalogue } = await import('@/lib/member/server')
      const { products, catalogueModels } = got(await loadMemberCatalogue())
      const rows = products.filter(p => finds(a.search, p.name, p.code, p.brand, p.size) && finds(a.category, p.category, p.kind, p.kind === 'BEDFRAME' ? 'bed frame' : null)).sort((x, y) => x.name.localeCompare(y.name) || x.code.localeCompare(y.code))
      const wanted = new Set(rows.map(p => p.modelId).filter(Boolean))
      const models = wanted.size <= 5 ? catalogueModels.filter(m => wanted.has(m.id)) : []
      const unique = (values: readonly string[]) => [...new Set(values)]
      const tier = (t: string) => t.replace('PRICE_', 'Tier ')
      return {
        ...said({
          options: models.map(m => said({
            model: unique(rows.filter(p => p.modelId === m.id).map(p => p.baseModel ?? p.name)).slice(0, 3).join(', '),
            ...m.options,
            charged_to_the_customer: Object.entries(m.charges ?? {}).flatMap(([kind, list]: [string, OptionCharge[] | undefined]) => (list ?? []).map(o => `${kind.replace(/_/g, ' ')} ${o.value}: RM ${r2(o.charge)}${o.byQuantity ? ' each' : ''}`)),
          })),
        }),
        ...onPortal(ctx, '/member', { page: 'quote' }),
        rows: rows.map(p => said({
          product: p.name, code: p.code === p.name ? null : p.code, brand: p.brand, category: p.category, size: p.size, colour: p.color, not_available: p.available ? null : true, may_be_a_free_gift: p.gift || null,
          seat_heights: unique((p.options ?? []).map(o => o.height)), fabric_tiers: unique((p.options ?? []).map(o => tier(o.tier))),
        })),
      }
    },
  }),
]

/** Their requests about their bills — to share one, and that one is not theirs. */
async function billRequests(context: MemberReadContext | undefined) {
  const [{ loadShareRequests }, { loadNotMineRequests }, { shareStatus }, { notMineStatus }] = await Promise.all([
    import('@/lib/member/share-server'), import('@/lib/member/not-mine-server'), import('@/lib/member/share-requests'), import('@/lib/member/not-mine-requests'),
  ])
  const [shares, notMine] = [await loadShareRequests(context), await loadNotMineRequests(context)]
  return said({
    share_a_bill: shares.ok ? shares.data.map(q => said({ order: q.orderNo, from: q.owner.name, with: q.parts.map(p => p.name).join(', '), status: shareStatus(q).text, sent_at: moment(q.createdAt), reason: q.note })) : null,
    not_my_order: notMine.ok ? notMine.data.map(q => said({ order: q.orderNo, status: notMineStatus(q).text, reason: q.reason, sent_at: moment(q.createdAt), decided_by: q.decidedByName, decision_note: q.decisionNote })) : null,
  })
}
