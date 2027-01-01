import { hasTab } from '@/lib/page-tabs'
import type { ReportState } from '@/lib/report/model'
import type { User } from '@/types'
import { ToolProblem, choice, listTool, needText, optionalDay, optionalMonth, text, tool, type PortalTool, type ToolContext } from '../../tool'
import { finds, onPortal, r2, said, sum } from '../shape'
import { byName, moment, pct, plain } from './shared'

/** The Sales & Marketing Report as tools (2026-12-25): its own reader and engine. Which branches somebody sees is the database's answer (`report_scope`). */

/** What 2990's Home sells is a page of Marketing's Performance too. */
const PAGES = ['/marketing/performance/products']
/** /report is a page of its own, open to whoever leads a brand in the CRM or a showroom in Lead View… */
const TABS = ['rev.leads', 'rev.crm_team', 'lead.inbox', 'lead.insight']
/** …and to everybody in Marketing, while the three pages of Performance it is made of are open to them (2026-12-27). */
const MONEY = ['mkt.perf_overview', 'mkt.perf_ads', 'mkt.perf_products']
const hasReport = ({ tabs }: Pick<User, 'tabs'>) => TABS.some(t => hasTab(tabs, t)) || MONEY.every(t => hasTab(tabs, t))

/**
 * The most one question covers. The database works the report out from its day on until today, every chat of it, megabytes for
 * a year: so a question reads its own days and the ones it is compared with, no more, and none starts further back than the
 * longest one would.
 */
const LONGEST = 92

const PERIOD = {
  month: optionalMonth('A month, YYYY-MM. This month so far when no days are given either.'),
  from: optionalDay(`Or the days: from, YYYY-MM-DD. At most ${LONGEST} days in one question, and about five months back.`),
  to: optionalDay('…to, YYYY-MM-DD. Today when left out.'),
}

const plusDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

/** The days asked for, never past today, and as many days just before them, which the report compares them with. */
function daysOf(a: { month: string | undefined; from: string | undefined; to: string | undefined }, ctx: Pick<ToolContext, 'today' | 'month' | 'link'>) {
  const ended = (day: string) => (day < ctx.today ? day : ctx.today)
  let from = a.from ?? (a.to ? `${a.to.slice(0, 7)}-01` : null)
  let to = ended(a.to ?? ctx.today)
  if (!from) {
    const m = a.month ?? ctx.month
    if (m > ctx.month) throw new ToolProblem(`${m} has not come yet.`)
    const [year, month] = m.split('-').map(Number)
    from = `${m}-01`
    to = ended(new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10))
  }
  if (from > to) throw new ToolProblem('from is after to.')
  const length = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1
  if (length > LONGEST) throw new ToolProblem(`That is ${length} days. Ask for at most ${LONGEST} at a time: a month, or a quarter.`)
  const before = { from: plusDays(from, -length), to: plusDays(from, -1) }
  const oldest = plusDays(ctx.today, 1 - 2 * LONGEST)
  if (before.from < oldest) throw new ToolProblem(`An AI reads the report back to ${oldest}, the days a period is compared with included. For older ones open ${ctx.link('/report')}.`)
  return { days: { from, to }, before }
}

/** The report's own address (lib/report/url.ts): the screen, the branch, the days. */
const onReport = (ctx: ToolContext, days: { from: string; to: string }, screen?: string, branch?: string) =>
  onPortal(ctx, '/report', { s: screen, b: branch, p: 'custom', from: days.from, to: days.to })

/** What 2990's Home sells, where the person sees it. */
const onSales = (ctx: ToolContext, days: { from: string; to: string }) =>
  (hasReport(ctx.user) ? onReport(ctx, days, 'erp') : onPortal(ctx, PAGES[0], { days: `${days.from}~${days.to}`, brand: '2990' }))

/** What 2990's Home sold from a day on, and its prices when they are asked for: only for whoever the database gives those orders to. */
async function shop(since: string, prices: boolean) {
  const [{ readShop }, { ERP_FROM, erpShowrooms, venueKey }] = await Promise.all([import('@/lib/report/server'), import('@/lib/report/erp-sales')])
  const read = await readShop(since, prices)
  if (!read.ok) throw new ToolProblem(read.reason)
  const { erp } = read
  if (!erp) throw new ToolProblem('2990’s sales and products are not open to this account.')
  const rooms = erpShowrooms(erp, read.branches.filter(b => b.type === 'Showroom'))
  /** A showroom by name, every fair together, or everywhere. */
  const place = (name: string | undefined) => {
    if (!name) return { venue: 'all', at: 'Everywhere' }
    if (plain(name).startsWith('fair')) return { venue: 'fairs', at: 'Every fair' }
    const room = byName(rooms, r => r.name, name, 'among the showrooms 2990’s sold at in these days')
    return { venue: venueKey(room.name), at: room.name }
  }
  const gaps = since < ERP_FROM ? `Every order from ${ERP_FROM} on is here; some before it are not.` : null
  return { erp, rooms, place, gaps }
}

const PLACE = text('One showroom by name, or “fairs” for every fair together. Everywhere when left out.')

export const REPORT: readonly PortalTool[] = [
  tool({
    name: 'sales_marketing_report',
    title: 'Sales & Marketing Report',
    area: 'Revenue',
    about: 'Each branch’s marketing and sales over some days: inquiries, ad spend, cost per lead, response and reply times, appointments, visits, orders won, sales, ROAS — beside the same number of days before. Every branch this person may see, or one branch with its platforms, salespeople, brands, products and ads.',
    also: 'analysis marketing performance roas cpl ad spend facebook instagram leads inquiries showroom branch conversion ckj pj lead view overview monthly report',
    tabs: [...MONEY, ...TABS],
    may: hasReport,
    input: { branch: text('One branch, by name: a showroom, IR, DC, or Lead View. Every branch when left out.'), ...PERIOD },
    async run(a, ctx) {
      const { days, before } = daysOf(a, ctx)
      const [{ readReport }, { buildView }, { DEFAULT_STATE }] = await Promise.all([import('@/lib/report/server'), import('@/lib/report/engine'), import('@/lib/report/model')])
      const read = await readReport({ name: ctx.user.name, title: '' }, before.from)
      if (!read.ok) throw new ToolProblem(read.reason)
      const { data, viewer } = read
      const state = (over: Partial<ReportState>): ReportState => ({ ...DEFAULT_STATE, period: 'custom', cFrom: days.from, cTo: days.to, ...over })
      const seen = data.branches.filter(b => !viewer.scope || viewer.scope.includes(b.id))
      const pages = seen.filter(b => (b.leadgen ? viewer.screens.includes('leadgen') : viewer.screens.includes('branch')))
      const pageOf = (b: (typeof seen)[number]) => buildView(data, b.leadgen ? state({ screen: 'leadgen' }) : state({ screen: 'branch', branch: b.id }), viewer)
      /** The cards at the top of a branch's page, each beside the days before. */
      const cards = (view: ReturnType<typeof buildView>) => Object.fromEntries(view.kpiCsv.map(([label, now, before]) => [label, { now: r2(Number(now)), before: r2(Number(before)) }]))
      const head = {
        ...days,
        how_to_read: `Rates and ROAS are plain ratios (0.32 is 32%, ROAS 4.5 is RM 4.50 sold per RM 1 spent), Avg reply is minutes, money is RM; a showroom’s Visit rate is its visits from ads (Source: Facebook or Instagram) ÷ its inquiries from ads, its Conversion rate orders ÷ every visit; before = ${before.from} to ${before.to}.`,
        ...said({ notes: data.notes }),
      }
      if (!a.branch) {
        return {
          ...head,
          ...(viewer.screens.includes('overview') && pages.length > 1 ? { all_branches: cards(buildView(data, state({ screen: 'overview' }), viewer)) } : {}),
          branches: pages.map(b => ({ branch: b.name, type: b.type, ...cards(pageOf(b)) })),
          ...onReport(ctx, days),
        }
      }
      const branch = byName(pages, b => b.name, a.branch, 'among the branches open to this account')
      const view = pageOf(branch)
      return {
        ...head,
        branch: branch.name, type: branch.type,
        figures: Object.fromEntries(view.kpis.map((k, i) => [k.label, { now: r2(Number(view.kpiCsv[i][1])), before: r2(Number(view.kpiCsv[i][2])), what: k.help.split('\n')[0] }])),
        ...said({
          trend: view.trend.map(t => t.title),
          platforms: view.platformRows.map(p => ({ platform: p.name, leads: p.n, share: p.share, ad_spend: p.sp, cpl: p.cpl, responded: p.rr, avg_reply: p.frt, appointments: p.ap, won: p.won, sales: p.rev, roas: p.roas })),
          salespeople: view.isLG ? [] : view.agentRows.slice(0, 30).map(r => ({ name: r.name, leads: r.n, responded: r.rr, avg_reply: r.frt, visits: r.vis, won: r.won, sales: r.revFull, average_order: r.aov })),
          customer_service: view.csRows.map(r => ({ name: r.name, chats: r.n, avg_reply: r.frt, phone_rate: r.phr, appointments: r.ap, showed_up: r.showr })),
          by_showroom: view.isLG ? view.lvRows.map(r => ({ branch: r.name, chats: r.n, responded: r.rr, avg_reply: r.frt, phones: r.phc, appointments: r.ap })) : [],
          brands: view.brandRows.map(r => ({ brand: r.name, inquiries: r.v.n, ad_spend: r2(r.v.sp), cpl: r2(r.v.cpl), visits: r.v.vis, orders: r.v.won, sales: r2(r.v.rev), roas: r2(r.v.roas) })),
          products: view.prodRows.map(r => ({ product: r.name, inquiries: r.n, orders: r.won, sales: r2(r._r) })),
          ads: view.adRows.slice(0, 25).map(r => ({ ad: r.name, leads: r.n, spend: r.sp, cost_per_lead: r.cpl, responded: r.rr, appointments: r.ap, won: r.won, sales: r.rev, roas: r.roas })),
          ads_note: view.adNote || null,
          google_sheet_read_at: moment(data.imports[branch.id]?.when), google_sheet_problem: data.imports[branch.id]?.error,
        }),
        ...onReport(ctx, days, branch.leadgen ? 'leadgen' : 'branch', branch.leadgen ? undefined : branch.id),
      }
    },
  }),
  tool({
    name: 'retail_sales',
    title: '2990 Sales',
    area: 'Revenue',
    about: 'What 2990’s Home sold over some days, from its ERP orders: orders, sales, average order, and what customers buy — products, sofa layouts, sizes, fabrics, seat heights, upgrades, what is bought together, by place, state and salesperson.',
    also: '2990s home showroom sales popular best seller sofa mattress fabric layout pj ckj orders aov delivery fee',
    pages: PAGES,
    tabs: TABS,
    input: { place: PLACE, category: choice('The products of one category.', ['all', 'Sofa', 'Mattress', 'Bed frame', 'Dining', 'Accessory'], 'all'), ...PERIOD },
    async run(a, ctx) {
      const { days, before } = daysOf(a, ctx)
      const [{ erp, rooms, place, gaps }, { erpView }] = await Promise.all([shop(before.from, false), import('@/lib/report/erp-sales')])
      const { venue, at } = place(a.place)
      const v = erpView(erp, { ...days, venue, cat: a.category, rooms })
      const was = erpView(erp, { ...before, venue, cat: a.category, rooms })
      const ranked = (rows: typeof v.products) => rows.map(r => said({ name: r.name, category: r.sub, orders: r.orders, share_of_orders_pct: pct(r.share), sales: r.amt ? r2(r.amt) : null }))
      return {
        ...days, at,
        orders: v.orders, sales: r2(v.sales), average_order: r2(v.aov), of_which_fees: r2(v.services), fabric_add_on_inside_the_sofas: r2(v.fabricAddon),
        as_many_days_before: { ...before, orders: was.orders, sales: r2(was.sales), average_order: r2(was.aov) },
        ...said({
          orders_missing: gaps, orders_the_erp_must_send_again: erp.missing || null,
          fees: v.fees.map(f => ({ fee: f.name, orders: f.orders, amount: r2(f.amt) })), categories: v.cats.map(c => ({ category: c.name, orders: c.orders, sales: r2(c.amt) })),
          products: ranked(v.products), sofa_layouts: ranked(v.layouts), sizes: ranked(v.sizes), fabrics: ranked(v.fabrics), seat_heights: ranked(v.seats), upgrades: ranked(v.upgrades), bought_together: ranked(v.pairs),
          places: v.venueRows.map(r => ({ place: r.name, orders: r.orders, sales: r2(r.amt) })), states: v.states.map(r => ({ state: r.name, orders: r.orders, sales: r2(r.amt) })),
          salespeople: v.staff.map(r => ({ name: r.name, orders: r.orders, sales: r2(r.amt) })), by_date: v.bars.map(b => ({ days: b.title, orders: b.orders, sales: r2(b.amt) })),
        }),
        ...onSales(ctx, days),
      }
    },
  }),
  listTool({
    name: 'retail_products',
    title: '2990’s products and prices',
    area: 'Revenue',
    about: 'Every product 2990’s Home sells, with the price a customer pays (the ERP’s selling price: from and to), how many were sold over some days and for how much, and whether its story is written. A product’s own sizes, modules, set prices and story are in retail_product.',
    also: 'retail price selling price sofa mattress bed frame dining product story 2990s home catalogue best seller units sold',
    pages: PAGES,
    tabs: TABS,
    input: { search: text('Words in the product’s name or a code.'), category: choice('One category.', ['all', 'Sofa', 'Mattress', 'Bed frame', 'Dining', 'Accessory'], 'all'), place: PLACE, ...PERIOD },
    async run(a, ctx) {
      const { days } = daysOf(a, ctx)
      const [{ erp, rooms, place, gaps }, { productRows }] = await Promise.all([shop(days.from, true), import('@/lib/report/retail')])
      const { venue, at } = place(a.place)
      const rows = productRows(erp.shop ?? null, erp.orders, { ...days, venue, rooms })
        .filter(r => (a.category === 'all' || r.cat === a.category) && finds(a.search, r.name, ...r.skus.map(s => s.code)))
      return {
        sold: { ...days, at },
        ...said({ orders_missing: gaps, prices_as_the_erp_sent_them: moment(erp.shop?.pricesAt), units: sum(rows, r => r.units), sales: sum(rows, r => r.amt) }),
        ...onSales(ctx, days),
        rows: rows.map(r => said({
          product: r.name, category: r.cat, price_from: r.from, price_to: r.to === r.from ? null : r.to, no_price: r.from === null || null, on_sale: r.on, units_sold: r.units, orders: r.orders, sales: r2(r.amt), codes: r.skus.length, story: r.story ? 'Written' : 'None yet',
        })),
      }
    },
  }),
  tool({
    name: 'retail_product',
    title: 'One 2990’s product',
    area: 'Revenue',
    about: 'One product of 2990’s Home: its price by size, module and seat height as a customer pays it, the prices of its sofa sets, the fabric and extra charges, how many were sold this month so far (or over the days asked), and the story Marketing wrote about it.',
    also: 'product story retail price sofa set price seat height module size description materials selling points 2990s',
    pages: PAGES,
    tabs: TABS,
    input: { product: needText('Its name, or one of its codes: Kabbin, 5531, Arrus Firm.'), ...PERIOD },
    async run(a, ctx) {
      const { days } = daysOf(a, ctx)
      const [{ erp, rooms }, { productRows }] = await Promise.all([shop(days.from, true), import('@/lib/report/retail')])
      const all = productRows(erp.shop ?? null, erp.orders, { ...days, venue: 'all', rooms })
      const byCode = all.filter(r => r.skus.some(s => s.code.toLowerCase() === a.product.toLowerCase()))
      const same = all.filter(r => plain(r.name) === plain(a.product))
      const r = byCode[0] ?? (same.length === 1 ? same[0] : byName(all, x => `${x.name} (${x.cat})`, a.product, 'among 2990’s products'))
      const price = (p: { at: string; rm: number }) => (p.at ? `${p.at}": RM ${r2(p.rm)}` : `RM ${r2(p.rm)}`)
      const addons = r.cat === 'Sofa' || r.cat === 'Bed frame' ? erp.shop?.addons : null
      return {
        product: r.name, category: r.cat, on_sale: r.on,
        ...said({
          price_from: r.from, price_to: r.to, prices_as_the_erp_sent_them: moment(erp.shop?.pricesAt),
          sold: { ...days, units: r.units, orders: r.orders, sales: r2(r.amt) },
          sofa_sets: r.combos.map(k => ({ set: k.label, by_seat_height: k.prices.map(price) })),
          codes: r.skus.map(s => said({ code: s.code, option: s.label === s.code ? null : s.label, on_sale: s.on ? null : false, price: s.prices.map(price), units_sold: s.units || null })),
          fabric_charges: addons?.fabric.map(f => said({ on: [f.on, f.ref].filter(Boolean).join(' '), fabric_price_group: f.tier?.replace('PRICE_', ''), charge: r2(f.price) })),
          extra_charges: addons?.extras.map(e => said({ for: e.label, kind: e.group, when: e.when, charge: r2(e.price) })),
        }),
        story: r.story ? said({
          name: r.story.name, series: r.story.series, written_at: moment(r.story.at),
          points: r.story.content.items.map(i => said({ about: i.name, headline: i.h, text: i.t, note: i.f, good: [i.b1, i.b2].filter(Boolean) })),
          customers_homes: r.story.content.homes.map(h => said({ area: h.area, layout: h.lay, they_said: h.say })),
        }) : 'No story is written for it yet.',
        ...onSales(ctx, days),
      }
    },
  }),
]
