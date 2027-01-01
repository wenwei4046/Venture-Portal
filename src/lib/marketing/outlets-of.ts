// Overview's days, made of the Sales & Marketing Report's own rows (lib/report: the CRM, Lead View, the showrooms' visit logs,
// 2990's orders in the ERP, Meta's spend) by its own rules; outlets.test.ts holds them to its showroom page to the sen.
// Totals only: a customer's name never leaves the server. Pure — made on the server, read by outlets.ts in the browser.

import { SST } from '@/lib/leads/overview'
import { daysBetween, dayMs, isoDay, officeDayOf } from '@/lib/report/engine'
import { ERP_FROM, venueKey } from '@/lib/report/erp-sales'
import type { RawBranch, RawVisit } from '@/lib/report/load'
import { adPlatform, cameBy, isInq, PLATFORM_BY_ID, type ReportBranch, type ReportData, type ReportLead } from '@/lib/report/model'
import type { InquiryGap } from '@/lib/report/spend-merge'
import { calledName } from './called'
import type { Outlet, OutletBrand, OutletDay, Seller } from './outlets'
import type { Days } from './range'

const BRANDS: Record<string, OutletBrand> = {
  '2990': { code: '2990', name: '2990 Home' }, CAR: { code: 'CAR', name: 'Carres' }, DC: { code: 'DC', name: 'Dreamcrafter' }, CONTS: { code: 'CONTS', name: 'The Conts' },
}
export const PERF_BRANDS: readonly OutletBrand[] = Object.values(BRANDS)
const bare = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
/** The brand a branch of the report sells for; a branch that names none of the group's is its own. */
export function brandOf(b: Pick<RawBranch, 'id' | 'name' | 'crmBrand'>): OutletBrand {
  const key = bare(b.crmBrand || b.name)
  return key.startsWith('2990') ? BRANDS['2990'] : key.startsWith('carres') ? BRANDS.CAR : key === 'dc' || key.startsWith('dreamcraft') ? BRANDS.DC
    : key === 'conts' || key.startsWith('theconts') ? BRANDS.CONTS : { code: b.id, name: b.name }
}
/** A brand of a showroom, however it is written: "Carress" is Carres, "2990's" and "2990's Mini" are 2990's; '': none is named. */
const partOf = (said: string) => { const b = brandOf({ id: '', name: said, crmBrand: null }); return b.code || bare(said) }
/** A showroom is known by its place; a team has none and goes by its brand. */
export const placeOf = (b: Pick<RawBranch, 'id' | 'name' | 'type' | 'erpBranch' | 'crmBrand'>): string => (b.type === 'Showroom' && b.erpBranch ? b.erpBranch : brandOf(b).name)

/** The day a customer came: as the visit log has it, else the day of the appointment they kept, else the day they asked. */
const came = (D: ReportData, l: ReportLead) => l.vd ?? (l.apAt != null && l.apAt <= D.now ? daysBetween(D.today, officeDayOf(l.apAt)) : l.d)

/** Why 2990's orders are not here, by the database's own word for it: they are not this person's to see, or they were not read. */
export const noOrders = (code: string | null | undefined): string | null =>
  (!code ? null : code === '42501' ? '2990’s orders are not open to your account.' : '2990’s orders could not be read. Try again in a moment.')

/** One day while it is counted: `counted` is the sheet's inquiries, or Meta's count of the chats the ads began; `chats` those
 * written to the portal's own inboxes, `paid` of them from a platform ads run on, `meta` from Facebook or Instagram. Of the visits,
 * those an ad brought (report/model.ts › adPlatform) and the organic ones. */
interface Tally { spend: number; lead: number; counted: number; chats: number; paid: number; meta: number; visits: number; ads: number; organic: number; orders: number; sales: number; blank: number }

/**
 * Every outlet's days, of those the page asked for: `D` reaches further back, because a customer is handed over by the day they
 * first wrote. `raw`: the branches as the database keeps them, which the report's own shape leaves out some words of.
 *
 * Whose count of the inquiries stands is settled here, a month at a time, so any bars of these days add up to them. A team's are
 * its CRM's customers, those a form brought too. A showroom's are its sheet's or Meta's — Lead View gets no Instagram chats —
 * and Lead View's chats in a month neither has any for. The days Meta did not answer for are `gaps` — nobody knows them — and,
 * of the ad spend, `unspent`; `late`: whose last days are as Meta said them before.
 */
export function outletsOf(D: ReportData, raw: readonly RawBranch[], { from, to, gaps, unspent = [], late = [] }: Days & { gaps: readonly InquiryGap[]; unspent?: readonly InquiryGap[]; late?: readonly { b: string; at: number }[] }): Outlet[] {
  const of = (l: readonly InquiryGap[], id: string): Days[] => l.filter(g => g.b === id).map(g => ({ from: g.since, to: g.until }))
  const erpFirst = daysBetween(D.today, ERP_FROM)
  const dayOf = (ago: number) => isoDay(dayMs(D.today) - ago * 86400000)
  return D.branches.filter(b => !b.leadgen).flatMap((b: ReportBranch) => {
    const own = raw.find(x => x.id === b.id)
    if (!own) return []
    const at = new Map<string, Tally>()
    const parts = new Map<string, { name: string; at: Map<string, Tally> }>(own.brands.map(x => [partOf(x), { name: x, at: new Map() }]))
    const apart = b.type === 'Showroom' && parts.size > 1
    const add = (ago: number, what: Partial<Tally>, said?: string | null) => {
      const day = dayOf(ago)
      if (day < from || day > to) return
      const key = partOf(said ?? '')
      if (apart && !parts.has(key)) parts.set(key, { name: said || 'No brand', at: new Map() })
      for (const to of apart ? [at, parts.get(key)!.at] : [at]) {
        const t = to.get(day) ?? { spend: 0, lead: 0, counted: 0, chats: 0, paid: 0, meta: 0, visits: 0, ads: 0, organic: 0, orders: 0, sales: 0, blank: 0 }
        for (const [k, n] of Object.entries(what) as [keyof Tally, number][]) t[k] += n
        to.set(day, t)
      }
    }
    const room = b.type === 'Showroom'
    for (const x of D.spend) if (x.b === b.id) add(x.d, { spend: x.a * (1 + SST), lead: x.br ? 0 : x.a * (1 + SST) }, x.brand)
    for (const x of D.sheetInq ?? []) if (room && x.b === b.id) add(x.d, { counted: x.n }, x.brand)
    // From ERP_FROM a showroom 2990's Home sells at has its orders from the ERP, as billed; one of RM 0 is a gift sent alone.
    const billed = !room ? [] : (D.erp?.orders ?? []).filter(o => o.day >= ERP_FROM && o.total > 0 && venueKey(o.venue) === venueKey(b.name))
    // 2990's are its ERP orders alone from then on, none where it has none: what a salesperson logs there counts as a visit (the
    // owner, 2026-12-30: "carres 的需要算业绩", "2990 不需要"). The ERP not read, the log stands in, and the page says so (noOrders).
    const erpOnly = billed.length > 0 || (room && !!D.erp && brandOf(own).code === '2990')
    for (const l of D.leads) {
      if (l.b !== b.id) continue
      if (isInq(l)) add(l.d, { chats: 1, paid: Number(PLATFORM_BY_ID[l.p].paid), meta: Number(adPlatform(l.p)) }, l.brand)
      if (l.show) add(came(D, l), { visits: 1, ads: Number(adPlatform(cameBy(l))), organic: Number(cameBy(l) === 'walk') }, l.brand)
      if (l.won && !(erpOnly && l.pd <= erpFirst)) add(l.pd, { orders: 1, sales: l.amt, blank: Number(!l.amt) }, l.brand)
    }
    for (const o of billed) add(daysBetween(D.today, o.day), { orders: 1, sales: o.total })
    const months = new Set([...at].flatMap(([day, t]) => (t.counted > 0 ? [day.slice(0, 7)] : [])))
    const brand = brandOf(own)
    const daysOf = (l: Map<string, Tally>) => [...l].sort((x, y) => x[0].localeCompare(y[0])).map(([day, t]): OutletDay => {
      const [inq, asked, meta] = b.sheetOnly || months.has(day.slice(0, 7)) ? [t.counted, t.counted, t.counted] : [t.chats, t.paid, t.meta]
      return [day, sen(t.spend), sen(t.lead), inq, asked, t.visits, t.orders, sen(t.sales), t.blank, meta, t.ads, t.organic]
    })
    const known = { unsaid: room ? of(gaps, b.id) : [], unspent: of(unspent, b.id), late: late.find(x => x.b === b.id)?.at ?? null }
    return [{
      id: b.id, name: placeOf(own), brand,
      also: room ? own.brands.filter(x => brandOf({ id: '', name: x, crmBrand: null }).code !== brand.code) : [],
      days: daysOf(at), ...known,
      ...(apart ? { parts: [...parts].filter(([, p]) => p.at.size).map(([key, p]): Outlet => {
        const whose = brandOf({ id: '', name: p.name, crmBrand: null })
        return { id: `${b.id}|${key}`, name: whose.code === 'CAR' ? whose.name : p.name, brand: { ...whose, code: whose.code || key }, also: [], days: daysOf(p.at), ...known }
      }) } : {}),
    }]
  })
}
/** What adding up leaves behind the third place is no money. */
const sen = (n: number) => Math.round(n * 1000) / 1000

/** "MEI LIN" and "mei lin" are both Mei Lin; a name written with care stays as it is. */
export const personName = (said: string) => calledName(said === said.toLowerCase() ? said.toUpperCase() : said)

/** Every salesperson of the showrooms' visit logs over some days: whoever walked in, not only those an ad brought. */
export function sellersOf(visits: readonly RawVisit[], branches: readonly RawBranch[], { from, to }: Days): Seller[] {
  const room = new Map(branches.filter(b => b.type === 'Showroom').flatMap(b => b.outletIds.map(o => [o, b.id] as const)))
  const at = new Map<string, { outlet: string; name: string; days: Map<string, [number, number, number]> }>()
  for (const v of visits) {
    const outlet = room.get(v.outletId)
    if (!outlet) continue
    const said = (v.salesPerson ?? '').replace(/\s+/g, ' ').trim()
    const key = `${outlet}|${said.toUpperCase()}`
    const s = at.get(key) ?? { outlet, name: personName(said), days: new Map() }
    at.set(key, s)
    const add = (day: string, k: number, n: number) => {
      if (day < from || day > to) return
      const row = s.days.get(day) ?? [0, 0, 0]
      row[k] += n
      s.days.set(day, row)
    }
    add(v.visitOn, 0, 1)
    if (v.status !== 'close_sales') continue
    add(v.purchaseOn ?? v.visitOn, 1, 1)
    add(v.purchaseOn ?? v.visitOn, 2, Number(v.sales ?? 0))
  }
  return [...at.values()].filter(s => s.days.size).map(s => ({ outlet: s.outlet, name: s.name, days: [...s.days].sort((a, b) => a[0].localeCompare(b[0])).map(([d, n]) => [d, ...n] as [string, number, number, number]) }))
}
