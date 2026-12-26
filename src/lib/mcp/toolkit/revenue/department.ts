import { payoutStepsOf } from '@/lib/commission/payout-steps'
import type { TallyBill, TallySide } from '@/lib/commission/tally'
import { can } from '@/lib/permissions'
import { revenuePath } from '@/lib/revenue'
import type { User } from '@/types'
import { ToolProblem, choice, listTool, optionalMonth, text, tool, type PortalTool } from '../../tool'
import { finds, onPortal, r2, said, sum } from '../shape'
import { SUB, moment, opensRevenue, pct, session, subDepartment } from './shared'

/** The Revenue Department's other pages as tools (2026-12-25): Comm Cal's months and Tally, Sales Groups, Rules. */

const COMM_CAL_PAGE = '/revenue/[sub]'
/** The waiting list, the replacements and the capacity are only for whoever handles member requests, as on the pages. */
const handlesRequests = (user: User) => can(user, 'member_requests_manage')

const side = (s: TallySide) => ({ bills: s.bills, sales: r2(s.sales), bill_to_hc: r2(s.bill) })

/** Comm Cal's front page, with its Tally. */
async function tallyOf(name: string | undefined, byOrder: boolean) {
  const [{ readCommCal }, sub, db] = await Promise.all([import('@/app/(portal)/revenue/_lib/comm-cal-read'), subDepartment('comm_cal', name), session()])
  const { tally, cutover } = await readCommCal(db, sub, { tally: true, byOrder })
  if (!tally || !tally.report.months.length) throw new ToolProblem(`${sub.name} has nothing to tally with Houzs yet.`)
  return { sub, tally, cutover }
}

export const DEPARTMENT: readonly PortalTool[] = [
  tool({
    name: 'commission_months',
    title: 'Comm Cal, month by month',
    area: 'Revenue',
    about: 'Every month Comm Cal has sales for: how many orders, how many name nobody the portal pays, open double claims, and whether the ERP still feeds the month, it was closed to the feed or settled by hand — with the state of the ERP’s live feed (last delivery, deliveries held, names nobody is matched to).',
    also: 'erp sync feed live orders imported unmatched agent months commission calculation last synced',
    pages: [COMM_CAL_PAGE],
    may: opensRevenue,
    input: { sub_department: SUB },
    async run(a, ctx) {
      const [{ readCommCal }, sub, db] = await Promise.all([import('@/app/(portal)/revenue/_lib/comm-cal-read'), subDepartment('comm_cal', a.sub_department), session()])
      const { months, sync, conts, doubleClaims, cutover } = await readCommCal(db, sub)
      return {
        sub_department: sub.name,
        ...said({ portal_pays_from: cutover?.firstPaidMonth?.slice(0, 7) }),
        possible_double_claims_open: doubleClaims.unavailable ? 'Could not be checked' : doubleClaims.groups.filter(g => !g.dismissed).length,
        months: months.map(m => said({
          month: m.period.slice(0, 7), orders: m.conts?.orders ?? m.orders, orders_naming_nobody: m.unmatched || null, double_claims_open: m.claims || null, source: m.source.text, file: m.source.file,
          ...(m.conts ? { total_sales: r2(m.conts.sales), collected: r2(m.conts.collected), venture_bills: r2(m.conts.share), orders_held: m.conts.held || null } : {}),
        })),
        erp_feed: sync ? said({
          last_delivery: moment(sync.lastEventAt),
          held: sync.held.map(h => ({ month: h.period.slice(0, 7), deliveries: h.count })),
          names_matched_to_nobody: sync.unmatched.map(u => ({ name: u.agentName, orders: u.orders, sales_value: r2(u.total) })),
          names_ignored: sync.ignored.map(u => said({ name: u.agentName, orders: u.orders, why: u.note })),
          latest: sync.events.slice(0, 8).map(e => said({ at: moment(e.receivedAt), order: e.docNo, status: e.status, message: e.message, warnings: e.warnings })),
        }) : conts ? said({ from: 'The Conts ERP', last_read: moment(conts.sync.finishedAt), problem: conts.sync.error, salespeople_to_match: conts.people.filter(p => !p.staffId && !p.notOurs && p.orders > 0).map(p => ({ name: p.name, orders: p.orders })) })
          : 'The ERP does not feed this sub-department.',
        ...onPortal(ctx, revenuePath(sub.slug)),
      }
    },
  }),
  listTool({
    name: 'commission_tally',
    title: 'Tally with Houzs',
    area: 'Revenue',
    about: 'What Houzs (HC) pays Venture on the Revenue team’s bills beside what we pay the salespeople. Without a month: each month on both sides, the gap and what is carried. With a month: its bills the two sides pay in different months, and the ones below their deposit, which neither pays. Bill to HC is the brand’s share of the sales.',
    also: 'houzs century event commission bill to hc gap reconcile commission received paid apart carried',
    pages: [COMM_CAL_PAGE],
    may: opensRevenue,
    input: { month: optionalMonth('YYYY-MM, for that month’s bills paid apart. Every month’s totals when left out.'), sub_department: SUB },
    async run(a, ctx) {
      const [{ sub, tally }, { tallyChips }, { canDo }] = await Promise.all([tallyOf(a.sub_department, false), import('@/lib/commission/tally'), import('@/lib/permission-actions')])
      const { report, commission } = tally
      const row = (m: (typeof report.months)[number]) => ({
        month: m.month.slice(0, 7), houzs_pays: side(m.houzs), we_pay: side(m.we), ...(m.open.bills ? { of_ours_not_closed_yet: side(m.open) } : {}),
        commission_of_closed_salespeople: commission[m.month] ? r2(commission[m.month].total) : null, gap_we_less_houzs: side(m.gap), carried_at_month_end: side(m.carried),
      })
      const links = (path?: string) => onPortal(ctx, revenuePath(sub.slug), { tab: 'tally', month: a.month }, path && canDo(ctx.user, 'revenue', 'export') ? { path, params: { format: undefined, tab: undefined }, formats: ['xlsx'] } : undefined)
      if (!a.month) return { sub_department: sub.name, bills_paid_apart: report.apartBills, ...said({ bills_with_no_bill_to_hc_pct: report.noPctBills || null }), ...links(), rows: report.months.map(row) }
      const m = report.months.find(x => x.month.slice(0, 7) === a.month)
      if (!m) throw new ToolProblem(`The Tally has no ${a.month}. It has ${report.months.map(x => x.month.slice(0, 7)).join(', ')}.`)
      const bill = (list: 'ours' | 'theirs' | 'held', where: string) => (b: TallyBill) => said({
        list: where, order: b.orderNo, ref: b.refNo, salesperson: b.salesperson, customer: b.customer, brand: b.brandName, so_date: b.soDate, fair_date: b.fairDate, deposit_reached_on: b.reachedOn,
        sales: r2(b.sales), bill_to_hc: b.bill === null ? null : r2(b.bill), standing: tallyChips(b, list).map(c => (c.title ? `${c.text} (${c.title})` : c.text)).join(' · '),
      })
      return {
        sub_department: sub.name, ...row(m), ...links(revenuePath(sub.slug, 'tally', 'export')),
        rows: [
          ...m.ours.map(bill('ours', 'We pay it this month, Houzs does not')), ...m.theirs.map(bill('theirs', 'Houzs pays it this month, we do not')), ...m.held.map(bill('held', 'Below its deposit, neither pays')),
        ],
      }
    },
  }),
  listTool({
    name: 'houzs_commission',
    title: 'What Houzs paid, by sales order',
    area: 'Revenue',
    about: 'Order by order, what Houzs should pay Venture on the Revenue team’s bills and what it really paid: Not paid, Paid but differs, Left out by Houzs, Not our bill, Paid, Month open, Below deposit and so on, with the months that paid it. Also Houzs’s invoices by month against the orders it listed.',
    also: 'houzs century commission received invoice unpaid orders short paid differs excluded bill to hc',
    pages: [COMM_CAL_PAGE],
    may: opensRevenue,
    input: {
      state: choice('unpaid, differs, excluded (left out by Houzs), extra (not our bill), paid, waiting (its month is open), below_deposit, no_fair, no_list, no_rate, nothing (RM 0) — or we_first (we paid, Houzs has not), houzs_first (Houzs paid, we have not), all.',
        ['unpaid', 'differs', 'excluded', 'extra', 'paid', 'waiting', 'below_deposit', 'no_fair', 'no_list', 'no_rate', 'nothing', 'we_first', 'houzs_first', 'all'], 'all'),
      month: optionalMonth('Only the orders due or paid in this month, YYYY-MM.'),
      search: text('An order number, a paper reference or a salesperson.'),
      sub_department: SUB,
    },
    async run(a, ctx) {
      const [{ sub, tally }, { HOUZS_PAID_STATES, HOUZS_CARRIES, filterHouzsPaid }] = await Promise.all([tallyOf(a.sub_department, true), import('@/lib/commission/houzs-paid')])
      const { houzs } = tally
      if (!houzs) throw new ToolProblem(`Houzs has not sent what it paid on ${sub.name}’s orders.`)
      const rows = filterHouzsPaid(houzs.rows, a.state, a.month ? `${a.month}-01` : '', a.search ?? '')
      const words = new Map(HOUZS_PAID_STATES.map(s => [s.state, s.label]))
      return {
        sub_department: sub.name,
        ...said({ as_houzs_sent_it: moment(houzs.snapshotAt) }),
        by_state: HOUZS_PAID_STATES.map(s => ({ state: s.label, orders: rows.filter(r => r.state === s.state).length })).filter(s => s.orders),
        should_pay: sum(rows, r => r.expected),
        paid: sum(rows, r => r.paid),
        houzs_invoices: houzs.months.filter(m => !a.month || m.month.slice(0, 7) === a.month).map(m => said({
          month: m.month.slice(0, 7), invoices: m.invoices.map(i => (i.status ? `${i.no} (${i.status})` : i.no)), invoiced: r2(m.invoiced), orders_listed_add_up_to: m.listed === null ? null : r2(m.listed),
        })),
        ...onPortal(ctx, revenuePath(sub.slug), { tab: 'tally', view: 'orders' }),
        rows: rows.map(r => said({
          order: r.orderNo, ref: r.refNo, salesperson: r.salesperson, brand: r.brandName, so_date: r.soDate, state: words.get(r.state) ?? r.state, why: r.note, due_month: r.dueMonth?.slice(0, 7),
          should_pay: r.expected === null ? null : r2(r.expected), paid: r2(r.paid), paid_in: r.payments.map(p => `${p.month.slice(0, 7)}: ${r2(p.amount)}`),
          carried: HOUZS_CARRIES.find(c => c.carry === r.carry)?.label,
        })),
      }
    },
  }),
  listTool({
    name: 'conts_sales_orders',
    title: 'The Conts ERP’s sales orders',
    area: 'Revenue',
    about: 'What the Revenue team sold for The Conts (IR) or Dream Crafter (DC), order by order: its total, what the customer has paid, and what Venture bills on it in two parts, at the first payment and at the last — to claim now, waiting for the customer, or claimed. With the totals and the claims recorded.',
    also: 'the conts dream crafter ir dc renovation total sales collected commission claim first payment last payment balance invoice billing',
    pages: [COMM_CAL_PAGE],
    may: opensRevenue,
    input: {
      state: choice('due (to claim now, or to give back), waiting (for the customer’s payment), claimed (something was claimed on it), all.', ['due', 'waiting', 'claimed', 'all'], 'all'),
      month: optionalMonth('Only the orders of this month, YYYY-MM.'),
      search: text('An order number, a customer, a salesperson or a project.'),
      sub_department: text('IR (The Conts) or DC (Dream Crafter). IR when left out.'),
    },
    async run(a, ctx) {
      const [{ loadContsView }, { claimHalves, claimStage, CLAIM_FILTERS, contsTotals, firstWaitsFor, lastWaitsFor }, sub, db] = await Promise.all([
        import('@/app/(portal)/revenue/_lib/conts-orders'), import('@/lib/commission/conts-orders'), subDepartment('comm_cal', a.sub_department ?? 'IR'), session(),
      ])
      const conts = await loadContsView(db, sub.id, false)
      if (!conts) throw new ToolProblem(`${sub.name}’s orders do not come from The Conts ERP. IR’s and DC’s do.`)
      const { has } = CLAIM_FILTERS.find(f => f.key === a.state)!
      const orders = conts.orders.filter(o => {
        const stage = claimStage(o)
        return (stage ? has(o, stage) : a.state === 'all') && (!a.month || o.month.slice(0, 7) === a.month) && finds(a.search, o.docNo, o.customer, o.salesperson, o.project)
      })
      const t = contsTotals(orders)
      const half = (h: ReturnType<typeof claimHalves>['first'], waits: string) => said({ bills: r2(h.amount), standing: { due: 'to claim now', claimed: 'claimed', waiting: waits.toLowerCase() }[h.state], [h.state === 'claimed' ? 'claimed_on' : 'paid_on']: h.on, invoice: h.invoiceNo })
      return {
        sub_department: sub.name,
        ...said({ billed_to: conts.feed.company, last_read: moment(conts.sync.finishedAt), problem: conts.sync.error }),
        venture_bills_pct: pct(conts.feed.billPct), of_it_at_the_first_payment_pct: pct(conts.feed.firstPart), orders_from: conts.feed.fromDate,
        orders: t.orders, total_sales: r2(t.sales), collected: r2(t.collected), venture_bills: r2(t.share), to_claim_now: r2(t.due), waiting_for_payment: r2(t.later), claimed: r2(t.claimed),
        ...said({ to_give_back: t.back || null, claims: conts.claims.filter(c => !c.cancelledAt).map(c => said({ on: c.on, invoice: c.invoiceNo, amount: r2(c.total), orders: c.lines.length, by: c.byName })) }),
        ...onPortal(ctx, revenuePath(sub.slug), { tab: 'claims' }),
        rows: orders.map(o => {
          const { first, last } = claimHalves(o, conts.claims)
          return said({
            order: o.docNo, date: o.date, salesperson: o.salesperson, customer: o.customer, project: o.project, total_sales: r2(o.total), collected: r2(o.paid),
            ...(o.open < 0 ? { to_give_back: r2(o.open) } : o.counts || o.claimed !== 0 ? { first_payment: half(first, firstWaitsFor(o)), last_payment: half(last, lastWaitsFor(o)) } : {}),
            not_counted_because: o.counts ? null : o.takenOut ? 'Not counted by hand' : o.note, note: o.counts ? o.note : null,
          })
        }),
      }
    },
  }),
  listTool({
    name: 'fair_events',
    title: 'Fairs',
    area: 'Revenue',
    about: 'The fairs the Revenue team sold at, as the ERP names them on its sales orders: venue, days, organiser, bills and sales value, latest first. A fair is here from its first order on, so one still to come is not.',
    also: 'fair event exhibition calendar roadshow venue organiser dates homelove mega home bighome',
    pages: ['/revenue/[sub]/[period]'],
    may: opensRevenue,
    input: { month: optionalMonth('Only the fairs of this month, YYYY-MM.'), search: text('Words in the venue or the organiser.') },
    async run(a, ctx) {
      const [{ loadFairCalendar }, sub, db] = await Promise.all([import('@/app/(portal)/revenue/_lib/fair-calendar'), subDepartment('comm_cal', undefined), session()])
      const rows = (await loadFairCalendar(db))
        .filter(f => !a.month || f.periodMonth.slice(0, 7) === a.month)
        .filter(f => finds(a.search, f.displayName, f.organiserName, f.erpOrganiserText))
        .sort((x, y) => (y.startDate ?? y.periodMonth).localeCompare(x.startDate ?? x.periodMonth))
      return {
        bills: sum(rows, f => f.bills), sales_value: sum(rows, f => f.total),
        ...onPortal(ctx, revenuePath(sub.slug, `${a.month ?? ctx.month}-01`), { view: 'exhibition' }),
        rows: rows.map(f => said({
          venue: f.displayName, from: f.startDate, to: f.endDate, month: f.periodMonth.slice(0, 7), organiser: f.organiserName ?? f.erpOrganiserText, bills: f.bills, sales_value: r2(f.total), erp_project: f.notes,
        })),
      }
    },
  }),
  tool({
    name: 'sales_groups',
    title: 'Sales Groups',
    area: 'Revenue',
    about: 'The Revenue Department’s sales teams: who sits under whom, each person’s title, rank and commission rate, how many direct-line slots they use (a leaver whose place is still open holds one), the directors above them, and how full the sub-department is.',
    also: 'team hierarchy upline downline salesperson title rank org chart members capacity headcount group leader',
    pages: ['/revenue/[sub]/hierarchy'],
    may: opensRevenue,
    input: { sub_department: SUB, person: text('One person: only them, whoever is above them and whoever is under them.') },
    async run(a, ctx) {
      const [{ loadTeam }, { loadSubDepartmentCapacity }, { rankPayLabelOf }, sub] = await Promise.all([
        import('@/app/(portal)/revenue/_components/config/load'), import('@/app/(portal)/revenue/_lib/capacity'), import('@/lib/commission/ranks'), subDepartment('sales_groups', a.sub_department),
      ])
      if (!sub.schemeId) return { sub_department: sub.name, note: 'It has no commission scheme yet, so nobody is placed in it.', ...onPortal(ctx, revenuePath(sub.slug, 'hierarchy')) }
      const [team, capacity] = await Promise.all([loadTeam(sub.schemeId, { subDepartmentId: sub.id }), handlesRequests(ctx.user) ? loadSubDepartmentCapacity(sub.id) : null])
      const nameOf = new Map(team.people.map(p => [p.staff_id, p.employee_name]))
      const pays = new Map(team.ranks.map(r => [r.id, rankPayLabelOf(r)]))
      const under = (id: string) => team.people.filter(p => p.upline_staff_id === id)
      const below = (id: string): typeof team.people => under(id).flatMap(p => [p, ...below(p.staff_id)])
      let shown = team.people
      if (a.person) {
        const who = team.people.filter(p => finds(a.person, p.employee_name))
        if (!who.length) throw new ToolProblem(`Nobody called ${a.person} is in ${sub.name}. It has ${[...nameOf.values()].sort().join(', ')}.`)
        const above = who.flatMap(p => { const line = []; for (let up = p.upline_staff_id; up; up = team.people.find(x => x.staff_id === up)?.upline_staff_id ?? null) line.push(up); return line })
        const keep = new Set([...who.map(p => p.staff_id), ...above, ...who.flatMap(p => below(p.staff_id).map(d => d.staff_id))])
        shown = team.people.filter(p => keep.has(p.staff_id))
      }
      return {
        sub_department: sub.name,
        members: team.people.length,
        ...(capacity?.ok ? { places: { limit: capacity.data.capacity, taken: capacity.data.occupied, held_for_an_applicant: capacity.data.reserved, free: capacity.data.free, waiting_list: capacity.data.waiting } } : {}),
        directors: team.directors.map(d => said({ name: d.employee_name, title: d.title_name })),
        people: shown.map(p => said({
          name: p.employee_name, code: p.employee_code, title: p.title_name, rank: p.rank_label, pays: p.rank_id ? pays.get(p.rank_id) : null, reports_to: p.upline_staff_id ? nameOf.get(p.upline_staff_id) : null,
          direct_line_slots_used: p.direct_line_count || null, direct_line_slots: p.direct_line_limit, whole_team_below: below(p.staff_id).length || null, placed_since: p.placed_since, also_works_elsewhere: p.based_here ? null : 'Based in another sub-department',
        })),
        ...onPortal(ctx, revenuePath(sub.slug, 'hierarchy')),
      }
    },
  }),
  tool({
    name: 'sales_waiting_list',
    title: 'Waiting list and replacements',
    area: 'Revenue',
    about: 'Who is waiting for a place in a Revenue sub-department, in the order HR accepted them, and the replacements asked for: who leaves or moves, who comes in, when, and where each stands.',
    also: 'waiting list applicant join replacement resignation transfer vacancy recruit salesperson',
    pages: ['/revenue/[sub]/hierarchy'],
    may: user => opensRevenue(user) && handlesRequests(user),
    input: { sub_department: SUB },
    async run(a, ctx) {
      const [{ loadSubDepartmentRequests }, words, sub] = await Promise.all([
        import('@/app/(portal)/revenue/_lib/sub-department-requests'), import('@/lib/commission/sales-group-requests'), subDepartment('sales_groups', a.sub_department),
      ])
      const read = await loadSubDepartmentRequests(sub.id)
      if (!read.ok) throw new ToolProblem(read.reason)
      return {
        sub_department: sub.name,
        waiting_list: words.waitingList(read.rows).map(r => said({
          position: r.position, name: r.newPerson, contact: r.contact, may_join: words.joiningDayLabel(r.start), status: words.statusOf(r.status).name, sent_by: r.submittedBy, sent_at: moment(r.submittedAt), accepted_at: moment(r.acceptedAt),
          signed_form: r.signedForm ? 'On file' : 'None yet', number: r.requestNo, reason: r.reason,
        })),
        replacements: words.replacementList(read.rows).reverse().map(r => said({
          what: words.replacementTitle(r), who_leaves: r.original, arrangement: words.arrangementOf(r), who_comes_in: r.newPerson, from: r.replacementSource ? words.SOURCE_WORDS[r.replacementSource] ?? r.replacementSource : null,
          effective: r.effective, status: words.statusOf(r.status).name, sent_by: r.submittedBy, sent_at: moment(r.submittedAt), reason: r.reason, number: r.requestNo,
        })),
        ...onPortal(ctx, revenuePath(sub.slug, 'hierarchy')),
      }
    },
  }),
  tool({
    name: 'commission_rules',
    title: 'Commission rules',
    area: 'Revenue',
    about: 'The rules a Revenue sub-department’s commission is worked out by: what the month pays (switches), the deposit a bill needs or the payment tranches its commission is paid out in, the title ladder with its rates and targets, the directors’ pay, the KPI items and their bonus tiers, which item groups earn, the brands with their share billed to HC and margin bands (penalty and incentive), and the headcount limit.',
    also: 'scheme rate rank title ladder promotion target kpi item margin band penalty incentive deposit brand director revenue rules sub-department',
    pages: ['/revenue/[sub]/rules', '/revenue/department'],
    may: opensRevenue,
    input: { sub_department: SUB },
    async run(a, ctx) {
      const [{ loadCommissionSettings, loadRankHolders }, { loadSubDepartmentCapacity }, { rankPayLabelOf }, { toUnitTiers }, { listReachedSubDepartments }, sub] = await Promise.all([
        import('@/app/(portal)/revenue/_components/config/load'), import('@/app/(portal)/revenue/_lib/capacity'), import('@/lib/commission/ranks'), import('@/lib/commission/kpi'),
        import('@/app/(portal)/revenue/_lib/sub-departments'), subDepartment('rules', a.sub_department),
      ])
      const [data, holders, capacity, reached] = await Promise.all([
        loadCommissionSettings(sub.schemeId), loadRankHolders(sub.schemeId), handlesRequests(ctx.user) ? loadSubDepartmentCapacity(sub.id) : null, listReachedSubDepartments('rules'),
      ])
      const { scheme } = data
      const brandOf = new Map(data.brands.map(b => [b.id, b.name]))
      const titleOf = new Map(data.titles.map(t => [t.id, t.name]))
      const bandsOf = (brand: string, kind: 'incentive' | 'penalty') => data.marginBands.filter(m => m.brand_id === brand && m.kind === kind).sort((x, y) => y.margin_pct - x.margin_pct)
      const kpiItem = (k: (typeof data.kpiItems)[number]) => said({
        item: k.product_name ?? k.option_value ?? k.product_code, code: k.product_name ? k.product_code ?? k.option_value : null, brand: k.brand_id ? brandOf.get(k.brand_id) : null, pays_each: r2(Number(k.kpi_amount)),
        by_units_in_the_month: toUnitTiers(k.unit_tiers).map(t => ({ from_units: t.minQty, pays_each: r2(t.amount) })), from: k.effective_from, until: k.effective_to,
      })
      return {
        sub_department: sub.name,
        ...said({ other_sub_departments: reached.filter(s => s.id !== sub.id).map(s => s.name) }),
        ...(scheme ? {
          scheme: scheme.scheme_name,
          pays: said({
            own_sales: scheme.enable_product_revenue, kpi_items: scheme.enable_kpi, overriding: scheme.enable_override, overriding_on_kpi_too: scheme.override_includes_kpi,
            margin_penalty: scheme.enable_margin_penalty, margin_penalty_from: scheme.margin_penalty_from?.slice(0, 7), margin_incentive: scheme.enable_margin_incentive, group_incentive: scheme.enable_group_incentive,
          }),
          ...said({
            deposit_a_bill_needs_pct: pct(scheme.deposit_threshold_pct === null ? null : Number(scheme.deposit_threshold_pct)), rate_a_new_member_starts_on: scheme.default_rate_mode,
            // The commission of an order paid out in parts as its customer pays (2026-12-26): IR and DC.
            payment_tranches: payoutStepsOf(scheme.payout_steps)?.map(t => ({ customer_has_paid_pct: pct(t.paid), commission_paid_out_pct: pct(t.pays) })),
            levels_counted_in_group_sales: scheme.group_sales_depth, levels_overridden: scheme.override_depth, direct_lines_allowed: scheme.direct_line_limit,
          }),
        } : { note: 'It has no commission scheme yet.' }),
        title_ladder: [...data.ranks].sort((x, y) => y.sort_order - x.sort_order).map(r => said({
          title: titleOf.get(r.title_id), rank: r.label, pays: rankPayLabelOf(r), may_have_downlines: r.can_recruit, group_sales_a_month_needed: r.group_sales_threshold === null ? null : r2(Number(r.group_sales_threshold)),
          own_sales_to_be_raised: r.personal_sales_threshold === null ? null : r2(Number(r.personal_sales_threshold)), months_running: r.consecutive_months,
        })),
        ranks: [...data.rankDefs].sort((x, y) => y.sort_order - x.sort_order).map(r => said({
          rank: r.label, pays: rankPayLabelOf(r), on_own_scheme_brands: Object.entries(r.brand_rates ?? {}).map(([id, rate]) => `${brandOf.get(id) ?? 'a brand'} ${pct(Number(rate))}%`), held_by: holders[r.id],
        })),
        directors: data.directors.map(d => said({ name: d.name, title: d.titleName, fixed_a_month: d.fixedAmount, incentive: d.incentiveAmount, when_the_month_sells: d.salesThreshold })),
        kpi_items: [...data.kpiItems, ...(data.brandKpiItems ?? [])].map(kpiItem),
        kpi_bonus_tiers: data.kpiThresholds.map(t => said({ tier: t.tier_label, from_items: t.min_qty, bonus_pct: pct(Number(t.bonus_pct)) })),
        brands: data.brands.filter(b => b.is_active).map(b => said({
          brand: b.name, code: b.code, billed_to_hc_pct: b.hc_bill_pct === null ? null : pct(Number(b.hc_bill_pct)), own_scheme: b.own_scheme || null, also_covers: b.sub_brands, paper_numbers_start: b.ref_prefixes,
          margin_incentive: bandsOf(b.id, 'incentive').map(m => ({ from_margin_pct: pct(Number(m.margin_pct)), pays_a_month: r2(Number(m.monthly_incentive)) })),
          margin_penalty: bandsOf(b.id, 'penalty').map(m => ({ below_margin_pct: pct(Number(m.margin_pct)), commission_paid_pct: pct(Number(m.commission_multiplier)) })),
        })),
        item_groups: { earn: data.itemGroups.filter(g => g.commissionable).map(g => g.item_group), do_not: data.itemGroups.filter(g => !g.commissionable).map(g => g.item_group) },
        ...(capacity?.ok ? { places: { limit: capacity.data.capacity, taken: capacity.data.occupied, held_for_an_applicant: capacity.data.reserved, free: capacity.data.free } } : {}),
        ...onPortal(ctx, revenuePath(sub.slug, 'rules')),
      }
    },
  }),
]
