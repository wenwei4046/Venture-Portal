import type { CatalogueSku } from '@/app/(member)/member/(app)/products/load'
import type { ContsState } from '@/lib/conts/sku'
import { can } from '@/lib/permissions'
import type { User } from '@/types'
import { ToolProblem, choice, listTool, text, tool, wholeNumber, type PortalTool } from '../../tool'
import { finds, onPortal, r2, said, sum } from '../shape'
import { plain } from './shared'

/** The Product List as tools (2026-12-25): what the portal costs each item at, for whoever holds the Product List alone. */

const TABS = ['rev.product_list']
const PAGE = '/member/products'
const holdsIt = (user: User) => can(user, 'product_list')
/** Said on every answer that carries one: people read "price" as a customer's. */
const WHAT_A_PRICE_IS = 'A price here is what the portal costs the item at, which every margin is measured against. It is never what a customer pays.'

/** The Product List's own gate and its loaders. */
async function productList() {
  const [{ requireProductList }, loaders] = await Promise.all([import('@/lib/member/product-access'), import('@/app/(member)/member/(app)/products/load')])
  await requireProductList()
  return loaders
}

/** What somebody asks for first: the rows that pass the first test, then the second; the rest as they came. */
const first = <T>(...tests: ReadonlyArray<(row: T) => boolean>) => (x: T, y: T) => {
  for (const test of tests) if (test(x) !== test(y)) return test(x) ? -1 : 1
  return 0
}

/** A sofa module's prices, a seat height a row. */
const bySeat = (grid: CatalogueSku['grid']) => {
  const heights = [...new Set((grid ?? []).map(c => c.height))]
  return heights.map(height => ({ seat_height: height, ...Object.fromEntries((grid ?? []).filter(c => c.height === height).map(c => [c.tier.replace('PRICE_', 'tier_'), r2(c.price)])) }))
}

export const PRODUCTS: readonly PortalTool[] = [
  listTool({
    name: 'products',
    title: 'Product List',
    area: 'Revenue',
    about: `The Houzs ERP’s products as the portal’s Product List has them: code, description, model, category, size or module, brand, the price the portal costs it at, and whether the Revenue app offers it. ${WHAT_A_PRICE_IS} What 2990’s charges a customer is in retail_products.`,
    also: 'sku master product price cost sofa mattress bed frame model module seat height item code catalogue',
    tabs: TABS,
    may: holdsIt,
    input: {
      search: text('Words in the code, the description, the model or the brand.'),
      category: text('One category: sofa, mattress, bedframe, accessory …'),
      show: choice('current (still in the ERP), offered (the Revenue app sells it), without_price, new, or all (also what the ERP has dropped).', ['current', 'offered', 'without_price', 'new', 'all'], 'current'),
    },
    async run(a, ctx) {
      const { loadSkus, loadMirrorStatus } = await productList()
      const [skus, status] = await Promise.all([loadSkus(), loadMirrorStatus()])
      const unpriced = (s: CatalogueSku) => s.price === null && !(s.grid?.length)
      const wanted = a.category ? plain(a.category).replace(/s$/, '') : null
      if (wanted && !skus.some(s => plain(s.category ?? '').startsWith(wanted))) {
        throw new ToolProblem(`There is no category ${a.category}. It is one of ${[...new Set(skus.map(s => (s.category ?? '').toLowerCase()).filter(Boolean))].sort().join(', ')}.`)
      }
      const rows = skus
        .filter(s => (a.show === 'all' ? true : s.active && !s.removed) && (a.show === 'offered' ? s.offered && s.modelOffered : a.show === 'without_price' ? unpriced(s) : a.show === 'new' ? s.isNew : true))
        .filter(s => !wanted || plain(s.category ?? '').startsWith(wanted))
        .filter(s => finds(a.search, s.code, s.description, s.modelCode, s.modelName, s.brand, s.branding))
        .sort(first(s => s.offered && s.modelOffered, s => !unpriced(s)))
      return {
        what_a_price_is: WHAT_A_PRICE_IS,
        without_a_price: rows.filter(unpriced).length,
        ...(status.lastStatus && status.lastStatus !== 'applied' ? { note: `The ERP’s last catalogue delivery was ${status.lastStatus}.` } : {}),
        ...onPortal(ctx, PAGE, { q: a.search }),
        rows: rows.map(s => said({
          code: s.code, description: s.description, model: s.modelName ?? s.modelCode, category: s.category?.toLowerCase(), option: s.optionLabel === s.code ? null : s.optionLabel, brand: s.brand ?? 'Any (goes with every brand)',
          price: s.price === null ? null : r2(s.price), prices_by_seat_height: bySeat(s.grid), offered: s.offered && s.modelOffered, state: s.removed ? 'Gone from the ERP' : s.active ? (s.isNew ? 'New' : null) : 'Inactive in the ERP',
        })),
      }
    },
  }),
  listTool({
    name: 'product_settings',
    title: 'Product List settings',
    area: 'Revenue',
    about: `The Product List’s other tabs, one at a time: models (what the Revenue app offers of each), options (bed frame and sofa options and what each is charged), fabrics (with their price tier) and fabric upgrades, sofa_combos (a set’s price per seat height), gifts (gifts with purchase) and cost_ratios (what a cost is divided by for the Revenue Team). ${WHAT_A_PRICE_IS}`,
    also: 'modular maintenance option leg divan gap special fabric series combo set gift with purchase gwp costing setting ratio kiv',
    tabs: TABS,
    may: holdsIt,
    input: {
      show: choice('Which tab.', ['models', 'options', 'fabrics', 'fabric_upgrades', 'sofa_combos', 'gifts', 'cost_ratios'], 'models'),
      search: text('Words in the names and codes of that tab.'),
      sub_department: text('For cost_ratios: whose ratios — Fair, IR or DC. Fair when left out.'),
    },
    async run(a, ctx) {
      const L = await productList()
      const link = (tab: string) => onPortal(ctx, PAGE, { tab })
      if (a.show === 'models') {
        const { models } = await L.loadModels()
        return {
          ...link('modular'),
          rows: models.filter(m => m.active && !m.removed && finds(a.search, m.code, m.name, m.erpName, m.brand, m.category)).sort(first(m => m.offered)).map(m => said({
            model: m.name ?? m.code, code: m.code, category: m.category?.toLowerCase(), section: m.calcCategory, brand: m.brand, offered: m.offered, skus: m.skus.length, skus_offered: m.skus.filter(s => s.offered).length,
            options_offered: Object.entries(m.enabled).filter(([, v]) => v.length).map(([key, v]) => `${key}: ${v.join(', ')}`), may_be_a_free_gift: m.gift || null, state: m.isNew ? 'New' : null,
          })),
        }
      }
      if (a.show === 'options' || a.show === 'fabrics' || a.show === 'fabric_upgrades') {
        const [{ options, fabrics, upgrades }, { MAINTENANCE_SECTIONS }] = await Promise.all([L.loadMaintenance(), import('@/lib/catalogue/options')])
        const poolOf = new Map(MAINTENANCE_SECTIONS.flatMap(s => s.pools.map(p => [p.pool, `${s.section} · ${p.label}`] as const)))
        if (a.show === 'fabric_upgrades') return { ...link('maintenance'), rows: upgrades.filter(u => finds(a.search, u.name, u.series.join(' '))).map(u => ({ upgrade: u.name, of: u.category.toLowerCase(), charged: r2(u.price), fabric_series: u.series })) }
        if (a.show === 'fabrics') {
          return {
            ...link('maintenance'),
            rows: fabrics.filter(f => f.active && !f.removed && finds(a.search, f.code, f.description, f.series)).map(f => said({
              fabric: f.code, description: f.description, series: f.series, sofa_tier: f.sofaTier ?? f.priceTier, bed_frame_tier: f.bedframeTier ?? f.priceTier,
            })),
          }
        }
        return {
          ...link('maintenance'),
          rows: options.filter(o => o.active && !o.removed && finds(a.search, o.label, o.value, poolOf.get(o.pool))).sort(first(o => o.price !== null)).map(o => said({
            option: o.label || o.value, of: poolOf.get(o.pool) ?? o.pool, charged: o.price === null ? null : r2(o.price), charged_per_piece: o.byQuantity || null, state: o.isNew ? 'New' : null,
          })),
        }
      }
      if (a.show === 'sofa_combos') {
        const combos = await L.loadCombos()
        return {
          ...link('combos'),
          rows: combos.filter(k => finds(a.search, k.baseModel, k.modelName, k.label, k.slots.flat().join(' '))).sort(first(k => Object.keys(k.prices).length > 0)).map(k => said({
            model: k.modelName ?? k.baseModel, set: k.label ?? k.slots.map(s => s.join(' or ')).join(' + '), modules: k.slots.map(s => s.join(' or ')), fabric_tier: k.tier?.replace('PRICE_', ''),
            prices_by_seat_height: Object.entries(k.prices).map(([height, p]) => ({ seat_height: height, price: r2(p) })), from: k.effectiveFrom, state: k.isNew ? 'New' : null,
          })),
        }
      }
      if (a.show === 'gifts') {
        const gifts = await L.loadGwp()
        return {
          ...link('gwp'),
          rows: gifts.filter(g => finds(a.search, ...g.buy.map(b => b.code), ...g.gifts.map(x => x.code))).map(g => ({ buying_any_of: g.buy.map(b => b.code), gives: g.gifts.map(x => `${x.qty} × ${x.code}`) })),
        }
      }
      const { listSubDepartments } = await import('@/app/(portal)/revenue/_lib/sub-departments')
      const subs = await listSubDepartments()
      const sub = a.sub_department ? subs.find(s => plain(s.name) === plain(a.sub_department ?? '')) : subs.find(s => s.isHome) ?? subs[0]
      if (!sub) throw new ToolProblem(`There is no sub-department ${a.sub_department ?? ''}. It is one of ${subs.map(s => s.name).join(', ')}.`)
      if (!sub.schemeId) throw new ToolProblem(`${sub.name} has no commission scheme yet.`)
      const [rules, ratios, kiv, byBrand, brands, brandRatios, { KIV_SIZE_LABEL }] = await Promise.all([
        L.loadSchemeRules(sub.schemeId), L.loadCostRatios(sub.schemeId), L.loadKivCosts(), L.loadCostRatioBrands(sub.schemeId), L.loadSchemeBrands(sub.schemeId), L.loadBrandDivisors(sub.schemeId), import('@/lib/catalogue/edits'),
      ])
      const brandOf = new Map(brands.map(b => [b.code, b.name]))
      return {
        sub_department: sub.name,
        what_a_ratio_is: 'What the Revenue Team is costed at is the item’s price divided by its ratio: the item’s own for the brand it is sold under, else the item’s, else the brand’s, else the sub-department’s.',
        every_item: rules?.divisor ?? null,
        by_brand: brandRatios.map(b => ({ brand: brandOf.get(b.brand) ?? b.brand, ratio: b.ratio })),
        bed_frame_still_to_be_chosen: kiv.map(k => ({ size: KIV_SIZE_LABEL[k.size], price: r2(k.cost) })),
        ...onPortal(ctx, PAGE, { tab: 'costing', sub: sub.slug }),
        rows: ratios.filter(r => finds(a.search, r.code)).map(r => said({
          code: r.code, ratio: r.ratio, by_brand: byBrand.filter(b => b.erpId === r.erpId).map(b => `${brandOf.get(b.brand) ?? b.brand} ${b.ratio}`),
        })).concat(byBrand.filter(b => !ratios.some(r => r.erpId === b.erpId) && finds(a.search, b.code)).map(b => ({ code: b.code, by_brand: [`${brandOf.get(b.brand) ?? b.brand} ${b.ratio}`] }))),
      }
    },
  }),
  listTool({
    name: 'costing_gaps',
    title: 'Costing gaps',
    area: 'Revenue',
    about: 'What was sold and the portal cannot cost, worth first: the item, why (its price is needed, it is missing from the SKU Master, its seat size matched nothing), how many lines and bills it is on and the sales waiting. Those bills have no margin until it is put right on the Product List and their month is recosted.',
    also: 'cost pending missing price no cost margin blank uncosted items unpriced',
    tabs: TABS,
    may: holdsIt,
    input: { search: text('Words in the item code, its name, group or brand.') },
    async run(a, ctx) {
      const [{ loadCostingGaps, costingGapWindow }, { REASONS }] = await Promise.all([productList(), import('@/app/(member)/member/(app)/products/_components/gap-reasons')])
      const { from, to } = costingGapWindow()
      const rows = (await loadCostingGaps(from, to)).filter(g => finds(a.search, g.item_code, g.product_name, g.item_group, g.brand_code)).sort((x, y) => y.revenue - x.revenue || y.lines - x.lines)
      return {
        sold_from: from, sold_before: to,
        lines: sum(rows, g => g.lines),
        sales_waiting: sum(rows, g => g.revenue),
        ...onPortal(ctx, PAGE, { tab: 'gaps' }),
        rows: rows.map(g => said({
          code: g.item_code, item: g.product_name, group: g.item_group?.toLowerCase(), brand: g.brand_code, why: REASONS[g.reason] ?? g.reason, price_there_now: g.has_price || null, in_the_erp_catalogue: g.in_sku_master,
          lines: g.lines, bills: g.bills, units: g.qty, sales: r2(g.revenue),
        })),
      }
    },
  }),
  tool({
    name: 'ir_products',
    title: 'IR SKU Master',
    area: 'Revenue',
    about: 'IR’s own product list from The Conts ERP: each SKU with its category, unit and selling price (IR’s own where one was typed), and whether an IR quote offers it, and why not. The ones a quote offers unless another state is asked for, 50 a page.',
    also: 'conts interior renovation quote sku price furniture ir quotation catalogue',
    tabs: TABS,
    may: holdsIt,
    input: {
      search: text('Words in the code, name, description or model.'),
      state: choice('any, on, off, offered (a quote may pick it), attention (switched on but held back), new, gone (from the ERP).', ['any', 'on', 'off', 'offered', 'attention', 'new', 'gone'], 'offered'),
      page: wholeNumber('Which page of 50. The first when left out.', 1, 1000, 1),
    },
    async run(a, ctx) {
      const [{ contsOverview, contsSkuPage }, { heldBack }] = await Promise.all([import('@/app/(member)/member/(app)/products/conts-actions'), import('@/lib/conts/sku')])
      const state: ContsState = a.state === 'any' ? '' : a.state
      const [overview, page] = await Promise.all([contsOverview(), contsSkuPage({ q: a.search ?? '', state }, (a.page - 1) * 50)])
      if (!overview.ok) throw new ToolProblem(overview.error)
      if (!page.ok) throw new ToolProblem(page.error)
      // A description runs to ten lines of sizes, materials and cartons: whole when a few are left, its first line in a list.
      const words = (s: string) => (page.data.rows.length <= 5 ? s : s.split('\n')[0].slice(0, 140))
      return {
        skus: overview.data.total, switched_on: overview.data.on, offered_on_a_quote: overview.data.offered,
        categories: overview.data.groups.map(g => ({ category: g.name ?? g.key, on: g.on, skus: g.skus, offered: g.offered })),
        found: page.data.total, page: a.page, pages: Math.ceil(page.data.total / 50),
        ...onPortal(ctx, PAGE, { tab: 'conts', q: a.search }),
        items: page.data.rows.map(s => said({
          code: s.code, item: words(s.description.includes(s.name) ? s.description : [s.name, s.description].filter(Boolean).join(': ')), category: s.category, model: s.model_name || s.model,
          unit: s.uom, price: s.own_price ?? s.erp_price, price_is: s.own_price === null ? null : 'IR’s own',
          supplier: s.main_supplier, on: s.is_on, offered: s.offered, held_back: heldBack(s), own_item: s.own || null,
        })),
      }
    },
  }),
]
