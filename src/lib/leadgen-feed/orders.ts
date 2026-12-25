/**
 * 2990's Home orders for Lead Gen OS — `GET /api/leadgen/v1/orders?from=YYYY-MM-DD` (2026-12-24, docs/leadgen-feed/contract.md).
 *
 * Lead Gen OS is Marketing's dashboard of the ads behind each showroom. It reads what the report's 2990 Sales screen
 * already holds (`report_erp_orders`, mig 20261214100000) so the products that sold can stand beside the ads that ran:
 * the order, its day, place, state, who sold it, and its lines. That copy never held a customer's name, phone or address,
 * and nothing here adds one: each line is rebuilt from the names below.
 *
 * Pure: the route does the reading.
 */

/**
 * The SHA-256 of the feed's key. The key was made inside Lead Gen OS's database Vault and has never been shown to
 * anybody (`feed_key_make('venture_portal_orders')` there answers with this hash alone); 256 random bits cannot be
 * worked back from their hash, so this line opens nothing. A new key: make one there, then change this line.
 */
export const LEADGEN_FEED_KEY_SHA256 = '7c1cc9be4974f9c7b41a3f49e662582fed87dd0a2c199ce43955de3bb90aea43'

/** 2990's Home in the ERP. */
export const LEADGEN_COMPANY = 2
/** As the report reads: at most 400 days back. */
export const LEADGEN_MAX_DAYS = 400
export const LEADGEN_DEFAULT_DAYS = 45
/** Never sold, so never in the report's figures (report_erp_read). */
export const LEADGEN_HIDDEN_STATUSES: readonly string[] = ['DRAFT', 'CANCELLED', 'DELETED']

export const ORDER_COLUMNS = 'doc_no, order_date, status, salesperson, venue, state, total, lines, snapshot_at'
export const PRODUCT_COLUMNS = 'item_code, category, base_model, module_code, size_label, size_display, model_erp_id, removed_at, synced_at'

export interface OrderRow {
  doc_no: string; order_date: string; status: string; salesperson: string | null; venue: string | null; state: string | null
  total: number | string | null; lines: unknown; snapshot_at: string | null
}
export interface ProductRow {
  item_code: string; category: string | null; base_model: string | null; module_code: string | null
  size_label: string | null; size_display: string | null; model_erp_id: string | number | null
  removed_at: string | null; synced_at: string | null
}
export interface ModelRow { erp_id: string | number; name: string | null }

/** A line as the report's own reader hands it (report_erp_read): the kept fields + the catalogue's category, model, module, size. */
export interface FeedLine {
  g?: string; c: string; n?: string; q: number; a: number; f?: string; fl?: string; sh?: string; up?: string[]
  k?: string; m?: string; mod?: string; sz?: string
}
export interface FeedOrder { id: string; day: string; venue: string | null; state: string | null; by: string | null; total: number; lines: FeedLine[] }

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/
const MS = 86_400_000

/** The first day to read: the one asked for, or 45 days back; never more than 400. `today` is the office's. */
export function firstDay(param: string | null | undefined, today: string): { ok: true; from: string } | { ok: false; error: string } {
  const now = Date.parse(today + 'T00:00:00Z')
  if (param == null || param.trim() === '') return { ok: true, from: new Date(now - LEADGEN_DEFAULT_DAYS * MS).toISOString().slice(0, 10) }
  const m = DAY.exec(param.trim())
  const t = m ? Date.parse(m[0] + 'T00:00:00Z') : NaN
  // "2026-02-31" parses as 3 March: a day that reads back differently was not a day.
  if (!m || Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== m[0]) return { ok: false, error: 'from must be a day, YYYY-MM-DD' }
  if (t < now - LEADGEN_MAX_DAYS * MS) return { ok: false, error: `from may be at most ${LEADGEN_MAX_DAYS} days back` }
  return { ok: true, from: m[0] }
}

const isRow = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() !== '' ? v : undefined)
const num = (v: unknown): number => { const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN; return Number.isFinite(n) ? n : 0 }
const linesOf = (o: OrderRow): Record<string, unknown>[] => (Array.isArray(o.lines) ? o.lines.filter(isRow) : [])

/** Every item code the orders name, once: what the catalogue is asked for. */
export function lineCodes(rows: readonly OrderRow[]): string[] {
  const codes = new Set<string>()
  for (const o of rows) for (const l of linesOf(o)) { const c = text(l.c); if (c) codes.add(c) }
  return [...codes]
}

/** The catalogue's row for a code as report_erp_read picks it: one still sold before one removed, then the newest. */
function pick(products: readonly ProductRow[]): Map<string, ProductRow> {
  const by = new Map<string, ProductRow>()
  const better = (a: ProductRow, b: ProductRow) =>
    (a.removed_at === null) !== (b.removed_at === null) ? a.removed_at === null : (a.synced_at ?? '') > (b.synced_at ?? '')
  for (const p of products) { const had = by.get(p.item_code); if (!had || better(p, had)) by.set(p.item_code, p) }
  return by
}

const strip = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T

export function feedOrders(rows: readonly OrderRow[], products: readonly ProductRow[], models: readonly ModelRow[]): FeedOrder[] {
  const catalogue = pick(products)
  const model = new Map(models.map((m) => [String(m.erp_id), text(m.name)]))
  return rows
    .filter((o) => !LEADGEN_HIDDEN_STATUSES.includes(o.status))
    .map((o) => ({
      id: o.doc_no, day: o.order_date, venue: o.venue, state: o.state, by: o.salesperson, total: num(o.total),
      lines: linesOf(o).flatMap((l): FeedLine[] => {
        const c = text(l.c)
        if (!c) return []
        const p = catalogue.get(c)
        const up = Array.isArray(l.up) ? l.up.filter((u): u is string => typeof u === 'string' && u !== '') : []
        return [strip({
          g: text(l.g), c, n: text(l.n), q: num(l.q), a: num(l.a), f: text(l.f), fl: text(l.fl), sh: text(l.sh), up: up.length ? up : undefined,
          k: text(p?.category), m: (p?.model_erp_id != null ? model.get(String(p.model_erp_id)) : undefined) ?? text(p?.base_model),
          mod: text(p?.module_code), sz: text(p?.size_label) ?? text(p?.size_display),
        })]
      }),
    }))
    .sort((a, b) => a.day.localeCompare(b.day) || a.id.localeCompare(b.id))
}
