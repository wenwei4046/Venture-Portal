/**
 * The Conts ERP's sales orders on Commission Calculation (2026-12-25), as the sync hands them to the database. Pure.
 * What may be kept, which bill it becomes and what may be claimed on it are the database's rules (migs 20261226010000, 20261226030100).
 */

/** Somebody the ERP names on its orders. An email is there only when the portal asked for it. */
export interface ContsSeller { id: string; name: string; active: boolean; orders: number; email: string | null }

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const list = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null) : [])
const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`))

/** Sen to ringgit, as the database keeps money: "1234.50". Null when it is no whole number of sen. */
export function ringgit(sen: unknown): string | null {
  if (typeof sen !== 'number' || !Number.isSafeInteger(sen)) return null
  const n = Math.abs(sen)
  return `${sen < 0 ? '-' : ''}${Math.floor(n / 100)}.${String(n % 100).padStart(2, '0')}`
}

export function sellersFromErp(raw: unknown): ContsSeller[] {
  return list(raw).filter(p => str(p.id)).map(p => ({
    id: str(p.id), name: str(p.name), active: p.active !== false,
    orders: typeof p.orders === 'number' && Number.isSafeInteger(p.orders) && p.orders > 0 ? p.orders : 0, email: str(p.email).toLowerCase() || null,
  }))
}

/** The orders made from one of the portal's quotations (Convert to Sales Order), by the portal's own reference: `<login>:<quotation>`. */
export const quotesFromErp = (raw: unknown): { doc: string; quote: string }[] =>
  list(raw).map(o => ({ doc: str(o.docNo), quote: str(o.quoteRef) })).filter(o => o.doc && o.quote.length <= 140 && /^[^:]+:[^:]+$/.test(o.quote))

/**
 * The customer's phone on each order (2027-01-02), for the database alone to compare with the chats' (conts_orders_phones). An order
 * with none says so, to forget the one before; an ERP that does not name a phone yet says nothing.
 */
export const phonesFromErp = (raw: unknown): { doc: string; phone: string }[] =>
  list(raw).filter(o => o.phone === null || typeof o.phone === 'string').map(o => ({ doc: str(o.docNo), phone: str(o.phone).slice(0, 40) })).filter(o => o.doc)

/** One order as conts_orders_ingest reads it. Null: no number, day, company, salesperson or money to go by. */
export function orderFromErp(raw: unknown): Record<string, unknown> | null {
  const [o] = list([raw])
  if (!o) return null
  const docNo = str(o.docNo), date = str(o.date), salespersonId = str(o.salespersonId)
  const total = ringgit(o.totalSen), paid = ringgit(o.paidSen), balance = ringgit(o.balanceSen)
  if (!docNo || docNo.length > 60 || !isDay(date) || !salespersonId || (o.side !== 'conts' && o.side !== 'dream_crafter') || total === null || paid === null || balance === null) return null
  const money = (rows: unknown) => list(rows).flatMap(r => { const amount = ringgit(r.sen), on = str(r.on); return amount === null ? [] : [{ no: str(r.no), on: isDay(on) ? on : null, amount }] })
  return {
    docNo, date, status: str(o.status), onHold: o.onHold === true, side: o.side, sideFrom: str(o.sideFrom) || 'default', brand: str(o.brand),
    salespersonId, customer: str(o.customer), projectCode: str(o.projectCode), projectName: str(o.projectName), total, paid, balance,
    // A payment with no day still counts in what was paid; it only names no day.
    payments: money(o.payments).flatMap(({ on, amount }) => (on ? [{ on, amount }] : [])),
    variations: money(o.variations),
    // The batches its payment terms set: what each comes to, what finance has confirmed on it, what still waits for finance.
    plan: list(o.plan).map(p => ({ seq: Number(p.seq) || 0, label: str(p.label), bp: Number(p.bp) || 0, amount: ringgit(p.sen), paid: ringgit(p.paidSen), waiting: ringgit(p.waitingSen), received: p.received === true })),
    updatedAt: str(o.updatedAt) || null,
  }
}
