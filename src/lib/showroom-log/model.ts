// A showroom's link /marketing/showroom/<its name>, or /v/<code> as it was first (2026-12-30, mig 20261231090000, 20261231110000): what its page is handed, the form, and what stops it saving — the
// database asks the same again. Pure, tested in model.test.ts.
import { amountOf, type VisitSource, type VisitStatus, type VisitWhy } from '@/lib/leads/visits'
import { listedIn, typedName } from './products'

export const LOG_CODE = /^v-[A-HJ-NP-Z2-9]{10}$/
/** Its name in the address, in small letters or not: "kelanajaya". */
export const LOG_SLUG = /^(?=.{2,40}$)[a-z0-9]+(-[a-z0-9]+)*$/i
export const isLogCode = (c: unknown): c is string => typeof c === 'string' && (LOG_CODE.test(c) || LOG_SLUG.test(c))
/** The link says a number by its last four alone; sent back so, it stays the number it is. */
export const isMasked = (phone: string) => /^•+ \S{4}$/.test(phone)
/** A number typed whole finds it all the same. */
export const phoneFound = (phone: string, digits: string) => digits.length > 2 && !!phone && (isMasked(phone) && digits.length > 7 ? digits.endsWith(phone.slice(-4)) : phone.includes(digits))
export const LOG_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Instagram apart from Facebook here alone: the reports count both as Meta's. A showroom's own source is its own words. */
export type LogSource = VisitSource | 'instagram' | (string & {})
export const KINDS = [['text', 'Short text'], ['long', 'Long text'], ['number', 'Number'], ['date', 'Date'], ['one', 'Single choice'], ['many', 'Multiple choice']] as const
export type LogKind = (typeof KINDS)[number][0]
/** A part of a showroom's form, its managers' own. What is asked of a sale alone is always SOLD's. */
export interface LogSection { v: string; label: string }
export const SOLD = 'sold'
/** v: what is kept; label: what is read. */
export interface LogOption { v: string; label: string; /** One of a showroom's own sources: the one the reports count it with. */ as?: string; /** Hidden: not offered, and still read where it was said. */ off?: boolean }
/** A field of a showroom's own form. The reports' are named in BUILT; the others are its managers', their answers in `extra`. */
export interface LogFieldDef { key: string; label: string; kind: LogKind; section: string; must: boolean; options: LogOption[] }
export const BUILT = ['staff', 'visitOn', 'name', 'phone', 'repeat', 'source', 'brand', 'products', 'status', 'purchaseOn', 'orderNo', 'items', 'addOns', 'sales', 'remarks'] as const
export const isBuilt = (key: string) => (BUILT as readonly string[]).includes(key)
export type Extra = Record<string, string | string[]>
export const optionsOf = (fields: readonly LogFieldDef[], key: string): readonly LogOption[] => fields.find(x => x.key === key)?.options ?? []
/** In the showroom's own words; one it took off since, in ours. */
export const wordOf = (fields: readonly LogFieldDef[], key: 'source' | 'status' | 'brand', v: string): string =>
  optionsOf(fields, key).find(o => o.v === v)?.label ?? (key === 'brand' ? brandWord(v) : (key === 'source' ? SOURCES : RESULTS).find(o => o[0] === v)?.[1] ?? v)
/** Why: a field a status (mig 20270101120000), its question and its choices the showroom's own. The link is handed them apart from the others. */
export const whyKey = (status: VisitStatus) => `why_${status}`
export const isWhy = (key: string) => key.startsWith('why_')
/** What is pressed, as it is kept, and what is written. */
export interface LogWhy { picks: string[]; said: string }
/** A visit's reasons as they are read: each pick by the name its choice has today. */
export const inWords = (whys: readonly VisitWhy[], asks: readonly LogFieldDef[]): VisitWhy[] =>
  whys.map(w => ({ ...w, picks: w.picks.map(v => optionsOf(asks, whyKey(w.status)).find(o => o.v === v)?.label ?? v) }))
/** The fields in the order they are asked: right under the status why, then what is asked of a sale. */
export function asked(fields: readonly LogFieldDef[], sections: readonly LogSection[], status: VisitStatus | '', whys: readonly LogFieldDef[] = []): LogFieldDef[] {
  return sections.filter(s => s.v !== SOLD).flatMap(s => fields.filter(x => x.section === s.v))
    .flatMap(x => (x.key !== 'status' || !status ? [x] : [x, ...whys.filter(w => w.key === whyKey(status)).map(w => ({ ...w, section: x.section })), ...(status === 'close_sales' ? fields.filter(y => y.section === SOLD) : [])]))
}
export const SOURCES: readonly (readonly [LogSource, string])[] = [['facebook', 'Facebook'], ['instagram', 'Instagram'], ['xhs', 'XHS 小红书'], ['google', 'Google'], ['organic', 'Organic'], ['whatsapp', 'WhatsApp'], ['referral', 'Referral']]
/** The reports keep Kelana Jaya's own brand as "Carress"; its people write it as the brand does. */
export const brandWord = (b: string) => (b === 'Carress' ? 'Carres' : b)
export const RESULTS: readonly (readonly [VisitStatus, string])[] = [['follow_up', 'Follow Up'], ['close_sales', 'Close Sales'], ['not_buying', 'Failed']]

export interface LogShop { id: string; name: string; /** Whose it is, as Lead View names the brand. */ house: string; staff: { id: string; name: string }[] }
/** The link's one showroom; null: the link is closed. */
export interface LogPage { shop: LogShop | null; /** Open to practise: the day it is counted from. */ practice?: string }
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** "1 Jan 2027" */
export const longDay = (day: string) => `${Number(day.slice(8, 10))} ${MON[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`
export interface LogVisit {
  id: string; visitOn: string; name: string; phone: string; brand: string; source: LogSource; repeat: boolean; products: string; remarks: string
  priceOffered: number | null; status: VisitStatus; purchaseOn: string | null; orderNo: string; items: string; addOns: string; /** Who served, by name. */ by: string; sales: number | null; extra: Extra; /** Why, a status each, the one it has first; what was pressed as it is kept. */ whys: VisitWhy[]
  /** Where each recording lies and what an AI heard in it: told to the managers' table, never to the link. */ voices?: Partial<Record<VisitStatus, { path: string; heard?: string }>>
}
/** Bought, in ringgit: their own today, then this month's, their own and their whole showroom's. */
export interface LogSales { today: number; mine: number; shop: number; /** This month's, theirs and the showroom's. */ orders: Pair; visits: Pair; brands: BrandSales[]; /** The same a day, 90 days back: what was bought, by brand; who came. */ days: DaySales[]; came: (Pair & { on: string })[] }
export interface DaySales { on: string; brand: string; mine: number; shop: number; mineOrders: number; shopOrders: number }
/** From one day to another, both counted. */
export interface Span { from: string; to: string }
export interface Pair { mine: number; shop: number }
/** Orders, AOV and conversion of one of the two, as Performance › Overview works them; null: nothing to divide by. */
export const rates = (s: LogSales, of: keyof Pair) => ({ orders: s.orders[of], aov: s.orders[of] ? s[of] / s.orders[of] : null, conversion: s.visits[of] ? s.orders[of] / s.visits[of] : null })
export interface BrandSales { brand: string; today: number; mine: number; shop: number }
/** The figures of the days picked, as the month's are made: orders by the day bought, visits by the day they came. */
export function salesIn(s: LogSales, span: Span): LogSales {
  const inside = (d: { on: string }) => d.on >= span.from && d.on <= span.to
  const days = s.days.filter(inside), came = s.came.filter(inside)
  const sum = <T,>(l: readonly T[], of: (x: T) => number) => l.reduce((n, x) => n + of(x), 0)
  return {
    ...s, mine: sum(days, d => d.mine), shop: sum(days, d => d.shop), orders: { mine: sum(days, d => d.mineOrders), shop: sum(days, d => d.shopOrders) }, visits: { mine: sum(came, d => d.mine), shop: sum(came, d => d.shop) },
    brands: [...new Set(days.map(d => d.brand))].map(brand => { const l = days.filter(d => d.brand === brand); return { brand, today: 0, mine: sum(l, d => d.mine), shop: sum(l, d => d.shop) } }),
  }
}
/** A line a brand the showroom offers, sold or not, then any other that sold this month. */
export const brandLines = (home: Pick<LogHome, 'brands' | 'sales'>): BrandSales[] => [
  ...home.brands.map(b => home.sales.brands.find(x => x.brand === b) ?? { brand: b, today: 0, mine: 0, shop: 0 }),
  ...home.sales.brands.filter(x => !home.brands.includes(x.brand)),
]
/** Everybody of a showroom, a day at a time: what each sold, and who came to them. */
export interface LogTeam { today: string; people: { id: string; name: string }[]; days: TeamDay[] }
export interface TeamDay { on: string; /** Empty: not on the list. */ id: string; name: string; sales: number; orders: number; visits: number }
export type TeamLine = Omit<TeamDay, 'on'>
/** The days' figures a person, the most sold first: everybody on the list, sold or not, and whoever else has any. */
export function teamIn(t: LogTeam, span: Span): TeamLine[] {
  const lines = new Map<string, TeamLine>(t.people.filter(p => !isOther(p.name)).map(p => [p.id, { ...p, sales: 0, orders: 0, visits: 0 }]))
  for (const d of t.days) {
    if (d.on < span.from || d.on > span.to) continue
    const k = d.id || `:${d.name.toLowerCase()}`, x = lines.get(k) ?? { id: d.id, name: d.name, sales: 0, orders: 0, visits: 0 }
    lines.set(k, { ...x, sales: x.sales + d.sales, orders: x.orders + d.orders, visits: x.visits + d.visits })
  }
  return [...lines.values()].sort((a, b) => b.sales - a.sales || b.orders - a.orders || b.visits - a.visits || a.name.localeCompare(b.name))
}
export function teamFromRow(row: unknown): LogTeam {
  const r = obj(row)
  return { today: str(r.today), people: list(r.people).map(obj).map(p => ({ id: str(p.id), name: str(p.name) })), days: list(r.days).map(obj).map(d => ({ on: str(d.on), id: str(d.id), name: str(d.name), sales: num(d.sales) ?? 0, orders: num(d.orders) ?? 0, visits: num(d.visits) ?? 0 })) }
}
/** An ad that runs for the showroom, and how many asked by it this month. Never what it costs. */
export interface LogAd { id: string; name: string; photo: string | null; asked: number }
export interface LogHome { today: string; /** The first day a visit may be logged of. */ from: string; me: string; meId: string; staff: { id: string; name: string }[]; shop: string; sales: LogSales; fields: LogFieldDef[]; /** Why, a field a status; none: not asked. */ whys: LogFieldDef[]; /** It may be said aloud. */ voice: boolean; /** Whoever is booked to the showroom is on it (booked.ts). */ calendar?: boolean; sections: LogSection[]; /** What the form offers as brands. */ brands: string[]; products: LogProduct[]; visits: LogVisit[] }
export interface LogProduct { /** What a visit keeps. */ name: string; /** Marketing › Product's name of it; one typed for the showroom has none. */ label?: string; /** One of the showroom's own categories. */ category: string }
/** Of the salespeople's list: somebody who is not on it. */
export const isOther = (name: string | undefined) => (name ?? '').trim().toLowerCase() === 'other'

export interface LogForm {
  visitOn: string; name: string; phone: string; brand: string; source: LogSource | ''; repeat: 'new' | 'repeat' | ''; /** Whose customer: somebody of the showroom's list. */ staff: string; /** Their name, where that is "Other". */ staffOther: string; products: string[]; /** "Other" ticked, and what it is; null: not ticked. */ productOther: string | null; remarks: string
  priceOffered: string; status: VisitStatus | ''; purchaseOn: string; orderNo: string; items: string[]; itemOther: string | null; /** In their own words. */ addOns: string; sales: string; extra: Extra; /** A status each: what is pressed and written of one stays its own, whatever is chosen after it. */ whys: Partial<Record<VisitStatus, LogWhy>>
}
export const blankForm = (home: Pick<LogHome, 'today' | 'brands' | 'meId'>): LogForm => ({
  visitOn: home.today, name: '', phone: '', brand: home.brands.length === 1 ? home.brands[0] : '', source: '', repeat: '', staff: home.meId, staffOther: '', products: [], productOther: null, remarks: '',
  priceOffered: '', status: '', purchaseOn: home.today, orderNo: '', items: [], itemOther: null, addOns: '', sales: '', extra: {}, whys: {},
})
export const formOf = (v: LogVisit, { today, me, meId, products }: Pick<LogHome, 'today' | 'me' | 'meId' | 'products'>): LogForm => ({
  visitOn: v.visitOn, name: v.name, phone: v.phone, brand: v.brand, source: v.source, repeat: v.repeat ? 'repeat' : 'new', staff: meId, staffOther: isOther(me) && !isOther(v.by) ? v.by : '', products: listedIn(products, v.products), productOther: null, remarks: v.remarks,
  priceOffered: v.priceOffered === null ? '' : String(v.priceOffered), status: v.status, purchaseOn: v.purchaseOn ?? today, orderNo: v.orderNo,
  items: listedIn(products, v.items), itemOther: null, addOns: v.addOns, sales: v.sales === null ? '' : String(v.sales), extra: v.extra,
  whys: Object.fromEntries(v.whys.map(w => [w.status, { picks: w.picks, said: w.said }])),
})

const DAY = /^\d{4}-\d{2}-\d{2}$/
const ASK: Record<string, string> = { repeat: 'New or repeat?', visitOn: 'Which day did they come?', source: 'Which source?', staff: 'Which salesperson?', brand: 'Which brand?', products: 'Which products?', status: 'Which status?', items: 'What did they buy?', orderNo: 'The order number, please.', name: 'The customer’s name, please.', phone: 'The phone number, please.' }
/** The first thing that stops it saving, and the field it stands at — "staffOther" beside a salesperson's own. */
export function formProblem(f: LogForm, home: Pick<LogHome, 'today' | 'brands' | 'staff' | 'fields' | 'whys' | 'sections'>): { at: string; why: string } | null {
  for (const x of asked(home.fields, home.sections, f.status, home.whys)) {
    const no = (why: string, at = x.key) => ({ at, why }), missing = no(ASK[x.key] ?? `${x.label}, please.`)
    const digits = f.phone.replace(/\D/g, '')
    switch (x.key) {
      case 'visitOn': if (!DAY.test(f.visitOn) || f.visitOn > home.today) return missing; break
      case 'staff':
        if (!f.staff) return missing
        if (isOther(home.staff.find(p => p.id === f.staff)?.name) && !f.staffOther.trim()) return no('The salesperson’s name, please.', 'staffOther')
        break
      case 'name': if (!f.name.trim() && (x.must || digits)) return missing; break
      case 'phone':
        if (isMasked(f.phone)) break
        if (digits ? digits.length < 8 || digits.length > 15 : x.must) return digits ? no('That phone number is not complete.') : missing
        break
      case 'brand': if (x.must && home.brands.length > 1 && !f.brand) return missing; break
      case 'products': case 'items': {
        const [l, other] = x.key === 'items' ? [f.items, f.itemOther] : [f.products, f.productOther]
        if (other !== null && !typedName(other)) return no('Which other product?')
        if (x.must && !l.length && other === null) return missing
        break
      }
      case 'purchaseOn': if (!DAY.test(f.purchaseOn) || f.purchaseOn > home.today || f.purchaseOn < f.visitOn) return no('The day they bought: from the visit on, not later than today.'); break
      case 'sales': if (!(Number(amountOf(f.sales) || 0) > 0)) return no('The amount they paid, in ringgit.'); break
      default: {
        if (isWhy(x.key)) { if (x.must && !(f.status && f.whys[f.status]?.picks.length)) return no('Pick at least one.'); break }
        const v = isBuilt(x.key) ? f[x.key as 'repeat' | 'source' | 'status' | 'orderNo' | 'addOns' | 'remarks'] : f.extra[x.key]
        const text = typeof v === 'string' ? v.trim() : ''
        if (x.must && !(Array.isArray(v) ? v.length : text)) return missing
        if (!isBuilt(x.key) && x.kind === 'number' && text && !/^-?\d{1,9}(\.\d{1,4})?$/.test(text.replace(/,/g, ''))) return no('A number, please.')
      }
    }
  }
  return null
}
/** The form as showroom_log_save takes it. A price offered is not asked any more; one the sheet kept stays with its visit. */
const withOther = (l: readonly string[], other: string | null) => [...l, ...(other !== null && typedName(other) ? [typedName(other)] : [])]
/** `fields`: a number of theirs goes without its commas. Why goes of the status that is saved alone; not asked and not there before, not at all. */
export const formPayload = ({ productOther, itemOther, whys, ...f }: LogForm, fields: readonly LogFieldDef[] = []) => ({
  ...f, ...(f.status && whys[f.status] ? { why: whys[f.status] } : {}), extra: Object.fromEntries(Object.entries(f.extra).map(([k, v]) => [k, typeof v === 'string' && fields.find(x => x.key === k)?.kind === 'number' ? v.replace(/,/g, '').trim() : v])), products: withOther(f.products, productOther), items: withOther(f.items, itemOther), priceOffered: amountOf(f.priceOffered) || '', sales: f.status === 'close_sales' ? amountOf(f.sales) || '' : '',
})

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const num = (v: unknown) => (v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v))
const pair = (x: unknown): Pair => ({ mine: num(obj(x).mine) ?? 0, shop: num(obj(x).shop) ?? 0 })
export function pageFromRow(row: unknown): LogPage {
  const r = obj(row), s = obj(r.shop)
  return { shop: r.on === true ? { id: str(s.id), name: str(s.name), house: str(s.house), staff: list(s.staff).map(obj).map(p => ({ id: str(p.id), name: str(p.name) })) } : null, ...(r.practice ? { practice: str(r.practice) } : {}) }
}
export function visitFromRow(row: unknown): LogVisit {
  const r = obj(row)
  return {
    id: str(r.id), visitOn: str(r.visitOn), name: str(r.name), phone: str(r.phone), brand: str(r.brand), source: str(r.source) as LogSource, repeat: r.repeat === true, products: str(r.products),
    remarks: str(r.remarks), priceOffered: num(r.priceOffered), status: str(r.status) as VisitStatus, purchaseOn: str(r.purchaseOn) || null, orderNo: str(r.orderNo),
    items: str(r.items), addOns: str(r.addOns), by: str(r.by), sales: num(r.sales), extra: obj(r.extra) as Extra, whys: list(r.whys) as VisitWhy[], ...(r.voices ? { voices: obj(r.voices) as LogVisit['voices'] } : {}),
  }
}
export function homeFromRow(row: unknown): LogHome {
  const r = obj(row), fields = list(r.fields) as LogFieldDef[]
  return { fields, whys: list(r.whys) as LogFieldDef[], voice: r.voice === true, calendar: r.calendar === true, sections: list(r.sections) as LogSection[], today: str(r.today), from: str(r.from), me: str(r.me), meId: str(r.meId), staff: list(r.staff).map(obj).map(p => ({ id: str(p.id), name: str(p.name) })), shop: str(r.shop), sales: { today: num(obj(r.sales).today) ?? 0, mine: num(obj(r.sales).mine) ?? 0, shop: num(obj(r.sales).shop) ?? 0, orders: pair(obj(r.sales).orders), visits: pair(obj(r.sales).visits), brands: list(obj(r.sales).brands).map(obj).map(b => ({ brand: str(b.brand), today: num(b.today) ?? 0, mine: num(b.mine) ?? 0, shop: num(b.shop) ?? 0 })), days: list(obj(r.sales).days).map(obj).map(d => ({ on: str(d.on), brand: str(d.brand), ...pair(d), mineOrders: num(d.mineOrders) ?? 0, shopOrders: num(d.shopOrders) ?? 0 })), came: list(obj(r.sales).came).map(obj).map(d => ({ on: str(d.on), ...pair(d) })) }, brands: optionsOf(fields, 'brand').filter(o => !o.off).map(o => o.v), products: list(r.products).map(obj).map(p => ({ name: str(p.name), ...(p.label ? { label: str(p.label) } : {}), category: str(p.category) })), visits: list(r.visits).map(visitFromRow) }
}
/** The newest visit first; one saved again takes its place. */
export const withVisit = (visits: readonly LogVisit[], v: LogVisit): LogVisit[] => [v, ...visits.filter(x => x.id !== v.id)].sort((a, b) => b.visitOn.localeCompare(a.visitOn))
