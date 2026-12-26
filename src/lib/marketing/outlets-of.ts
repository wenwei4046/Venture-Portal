// Overview's days, made of the Sales & Marketing Report's own rows (lib/report: the CRM, Lead View, the showrooms' visit logs,
// 2990's orders in the ERP, Meta's spend) by its own rules; outlets.test.ts holds them to its showroom page to the sen.
// Totals only: a customer's name never leaves the server. Pure — made on the server, read by outlets.ts in the browser.

import { SST } from '@/lib/leads/overview'
import { daysBetween, dayMs, isoDay, officeDayOf } from '@/lib/report/engine'
import { ERP_FROM, tidyName, venueKey } from '@/lib/report/erp-sales'
import type { RawBranch, RawVisit } from '@/lib/report/load'
import { isInq, PLATFORM_BY_ID, type ReportBranch, type ReportData, type ReportLead } from '@/lib/report/model'
import type { Outlet, OutletBrand, OutletDay, Seller } from './outlets'

const BRANDS: Record<string, OutletBrand> = {
  '2990': { code: '2990', name: '2990 Home' }, CAR: { code: 'CAR', name: 'Carres' }, DC: { code: 'DC', name: 'Dreamcrafter' }, CONTS: { code: 'CONTS', name: 'The Conts' },
}
const bare = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
/** The brand a branch of the report sells for; a branch that names none of the group's is its own. */
export function brandOf(b: Pick<RawBranch, 'id' | 'name' | 'crmBrand'>): OutletBrand {
  const key = bare(b.crmBrand || b.name)
  return key.startsWith('2990') ? BRANDS['2990'] : key.startsWith('carres') ? BRANDS.CAR : key === 'dc' || key.startsWith('dreamcraft') ? BRANDS.DC
    : key === 'conts' || key.startsWith('theconts') ? BRANDS.CONTS : { code: b.id, name: b.name }
}
/** A showroom is known by its place; a team has none and goes by its brand. */
export const placeOf = (b: Pick<RawBranch, 'id' | 'name' | 'type' | 'erpBranch' | 'crmBrand'>): string => (b.type === 'Showroom' && b.erpBranch ? b.erpBranch : brandOf(b).name)

/** The day a customer came: as the visit log has it, else the day of the appointment they kept, else the day they asked. */
const came = (D: ReportData, l: ReportLead) => l.vd ?? (l.apAt != null && l.apAt <= D.now ? daysBetween(D.today, officeDayOf(l.apAt)) : l.d)

/** Every outlet's days. `raw`: the branches as the database keeps them, which the report's own shape leaves out some words of. */
export function outletsOf(D: ReportData, raw: readonly RawBranch[]): Outlet[] {
  const erpFirst = daysBetween(D.today, ERP_FROM)
  const dayOf = (ago: number) => isoDay(dayMs(D.today) - ago * 86400000)
  return D.branches.filter(b => !b.leadgen).flatMap((b: ReportBranch) => {
    const own = raw.find(x => x.id === b.id)
    if (!own) return []
    const at = new Map<number, number[]>()
    const add = (ago: number, k: number, n: number) => {
      const row = at.get(ago) ?? [0, 0, 0, 0, 0, 0, 0, 0, 0]
      row[k] += n
      at.set(ago, row)
    }
    for (const x of D.spend) {
      if (x.b !== b.id) continue
      add(x.d, 0, x.a * (1 + SST))
      if (!x.br) add(x.d, 1, x.a * (1 + SST))
    }
    for (const x of D.sheetInq ?? []) if (x.b === b.id) add(x.d, 2, x.n)
    // From ERP_FROM a showroom 2990's Home sells at has its orders from the ERP, as billed; one of RM 0 is a gift sent alone.
    const billed = b.type !== 'Showroom' ? [] : (D.erp?.orders ?? []).filter(o => o.day >= ERP_FROM && o.total > 0 && venueKey(o.venue) === venueKey(b.name))
    for (const l of D.leads) {
      if (l.b !== b.id) continue
      if (isInq(l)) {
        add(l.d, 3, 1)
        if (PLATFORM_BY_ID[l.p].paid) add(l.d, 4, 1)
      }
      if (l.show) add(came(D, l), 5, 1)
      if (!l.won || (billed.length && l.pd <= erpFirst)) continue
      add(l.pd, 6, 1)
      add(l.pd, 7, l.amt)
      if (!l.amt) add(l.pd, 8, 1)
    }
    for (const o of billed) {
      const ago = daysBetween(D.today, o.day)
      add(ago, 6, 1)
      add(ago, 7, o.total)
    }
    const brand = brandOf(own)
    return [{
      id: b.id, name: placeOf(own), brand, sheetOnly: !!b.sheetOnly,
      also: own.type === 'Showroom' ? own.brands.filter(x => brandOf({ id: '', name: x, crmBrand: null }).code !== brand.code) : [],
      days: [...at].filter(([ago]) => ago >= 0).sort((x, y) => y[0] - x[0]).map(([ago, n]) => [dayOf(ago), ...n.map(sen)] as OutletDay),
    }]
  })
}
/** What adding up leaves behind the third place is no money. */
const sen = (n: number) => Math.round(n * 1000) / 1000

/** "MEI LIN" and "mei lin" are both Mei Lin; a name written with care stays as it is. */
export const personName = (said: string) => tidyName(said === said.toLowerCase() ? said.toUpperCase() : said)

/** Every salesperson of the showrooms' visit logs: whoever walked in, not only those an ad brought. */
export function sellersOf(visits: readonly RawVisit[], branches: readonly RawBranch[], today: string): Seller[] {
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
      if (day > today) return
      const row = s.days.get(day) ?? [0, 0, 0]
      row[k] += n
      s.days.set(day, row)
    }
    add(v.visitOn, 0, 1)
    if (v.status !== 'close_sales') continue
    add(v.purchaseOn ?? v.visitOn, 1, 1)
    add(v.purchaseOn ?? v.visitOn, 2, Number(v.sales ?? 0))
  }
  return [...at.values()].map(s => ({ outlet: s.outlet, name: s.name, days: [...s.days].sort((a, b) => a[0].localeCompare(b[0])).map(([d, n]) => [d, ...n] as [string, number, number, number]) }))
}
