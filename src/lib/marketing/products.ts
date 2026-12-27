// Marketing's products as the price list, the quotations and the AI connector read them (mkt_products, mig 20261023235900): what each
// includes, its list price and internal cost, what is on sale. Builder › Product writes them (packs.ts, 2026-12-27); an item that is a
// workflow has no name of its own in a draft. Prices and costs are the manager's alone. Its revenue account is Finance's (2026-10-26,
// ②b-2h: the import posts its lines there). Pure.

export type ProductKind = 'one' | 'recurring'
export type ProductStatus = 'draft' | 'active' | 'retired'

export interface ProductItem {
  name: string
  qty: number
  /** The unit price, RM; null when not set. */
  price: number | null
  /** A workflow's id. */
  workflow: string | null
}
export interface ProductGroup {
  name: string
  items: ProductItem[]
}

export interface Product {
  id: string
  code: string
  name: string
  description: string
  kind: ProductKind
  groups: ProductGroup[]
  intake: string | null
  price: number | null
  cost: number | null
  /** The revenue account its billing posts to (Finance's chart). */
  account: string | null
  effectiveFrom: string | null
  /** The day it stops being on sale; null = never. */
  effectiveTo: string | null
  status: ProductStatus
  retiredOn: string | null
  version: number
  changed: boolean
  /** Projects running on it, whatever their version. */
  live: number
}

/** A workflow an item may be done by. */
export interface ProductWorkflowOption {
  id: string
  action: string
  tname: string
  version: number
}
/** A revenue account a product may post to: Finance's, under 5030 Service Management Charge. */
export interface ProductAccount {
  code: string
  name: string
}
export interface ProductBook {
  products: Product[]
  workflows: ProductWorkflowOption[]
  /** The minutes templates a product may take as its intake. */
  minutes: { id: string; name: string }[]
  accounts: ProductAccount[]
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const rows = (v: unknown) => (Array.isArray(v) ? v.filter(isObj) : [])
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const strOrNull = (v: unknown) => (typeof v === 'string' && v ? v : null)
const int = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.trunc(v) : null)
const money = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null
}

/** mkt_products(): the products on sale first, then drafts, then those retired. */
export function productBookFromRow(v: unknown): ProductBook {
  const r = isObj(v) ? v : {}
  return {
    products: rows(r.products).map((p): Product => ({
      id: str(p.id),
      code: str(p.code),
      name: str(p.name),
      description: str(p.description),
      kind: p.kind === 'recurring' ? 'recurring' : 'one',
      groups: rows(p.groups).map(g => ({
        name: str(g.name),
        items: rows(g.items).map(it => ({ name: str(it.name), qty: Math.max(0, int(it.qty) ?? 0), price: money(it.price), workflow: strOrNull(it.workflow) })),
      })),
      intake: strOrNull(p.intake),
      price: money(p.price),
      cost: money(p.cost),
      account: strOrNull(p.account),
      effectiveFrom: strOrNull(p.effectiveFrom),
      effectiveTo: strOrNull(p.effectiveTo),
      status: p.status === 'active' || p.status === 'retired' ? p.status : 'draft',
      retiredOn: strOrNull(p.retiredOn),
      version: int(p.version) ?? 0,
      changed: p.changed !== false,
      live: int(p.live) ?? 0,
    })),
    workflows: rows(r.workflows).map(w => ({ id: str(w.id), action: str(w.action), tname: str(w.tname), version: int(w.version) ?? 0 })),
    minutes: rows(r.minutes).map(t => ({ id: str(t.id), name: str(t.name) })),
    accounts: rows(r.accounts).map(a => ({ code: str(a.code), name: str(a.name) })).filter(a => a.code),
  }
}

/** "5019 · Design Income"; an account Finance no longer offers, its code and that. */
export function accountLabel(code: string, accounts: readonly ProductAccount[]): string {
  const a = accounts.find(x => x.code === code)
  return a ? `${a.code} · ${a.name}` : `${code} · no longer on Finance's list`
}

/** The margin on the list price — (price − cost) ÷ price, whole per cent — or null without both. */
export function margin(price: number | null, cost: number | null): number | null {
  if (price == null || price <= 0 || cost == null || cost < 0) return null
  return Math.round(((price - cost) / price) * 100)
}

/** Typed ringgit, as the inputs take it: digits and one point, two decimals at most; empty = not set. */
export function ringgitOf(typed: string): number | null | undefined {
  const t = typed.replace(/[^\d.]/g, '')
  if (t === '') return null
  if (!/^\d{0,13}(\.\d{0,2})?$/.test(t)) return undefined
  const n = Number(t)
  return Number.isFinite(n) ? n : undefined
}
