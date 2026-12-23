/**
 * An Event Commission delivery from the Houzs ERP — `POST /api/erp/v1/commission`, contract §14 (2026-12-24).
 *
 * What Houzs Century really paid Houzs Venture on each sales order: every month its Finance has closed ("by SO date"),
 * the marks they put on an order (don't count, next month …) and the invoices the money went out on. A delivery is the
 * WHOLE of one company's record. It is money, so nothing is skipped: one row that cannot be read refuses the delivery
 * with its reason. `ingest_erp_commission` (mig 20261224110000) owns every write.
 */

import { isRow, type Row } from './contract'

/** One delivery may carry at most this many order rows (~400 a month today). */
export const COMMISSION_MAX_ORDERS = 50_000

export const COMMISSION_MARKS = ['exclude', 'defer', 'exclude_change', 'keep_paid'] as const

export interface CommissionDelivery {
  companyId: number
  snapshotAt: string
  months: Row[]
  marks: Row[]
  invoices: Row[]
}

export type CommissionParse =
  | { ok: true; delivery: CommissionDelivery; counts: { months: number; orders: number } }
  | { ok: false; error: string }

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/
const isMonth = (v: unknown): v is string => typeof v === 'string' && MONTH.test(v)
const isSen = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v)
const isNo = (v: unknown) => typeof v === 'string' && v.trim() !== '' && v.trim().length <= 64

export function parseCommissionDelivery(body: unknown): CommissionParse {
  const no = (error: string): CommissionParse => ({ ok: false, error })
  if (!isRow(body)) return no('a commission delivery is one JSON object')
  const { companyId, snapshotAt, months, marks, invoices } = body
  if (typeof companyId !== 'number' || !Number.isSafeInteger(companyId) || companyId <= 0) return no('companyId must be the ERP company id')
  if (typeof snapshotAt !== 'string' || Number.isNaN(Date.parse(snapshotAt))) return no('snapshotAt must be a time')
  if (!Array.isArray(months) || !Array.isArray(marks) || !Array.isArray(invoices)) return no('months, marks and invoices must be lists')

  let orders = 0
  const seen = new Set<string>()
  for (const m of months) {
    if (!isRow(m) || !isMonth(m.month) || !Array.isArray(m.orders)) return no('a month needs its month (YYYY-MM) and its orders')
    if (seen.has(m.month)) return no(`${m.month} is listed twice`)
    seen.add(m.month)
    orders += m.orders.length
    const bad = m.orders.find(o => !isRow(o) || !isNo(o.orderNo) || !isSen(o.paidSen))
    if (bad !== undefined) return no(`${m.month} holds an order without an orderNo or a whole paidSen`)
  }
  if (orders > COMMISSION_MAX_ORDERS) return no(`at most ${COMMISSION_MAX_ORDERS.toLocaleString('en')} orders in one delivery`)
  for (const k of marks) {
    if (!isRow(k) || !isNo(k.orderNo) || !(COMMISSION_MARKS as readonly unknown[]).includes(k.kind)) return no('a mark needs its orderNo and a kind the portal knows')
    if (k.month !== undefined && k.month !== null && !isMonth(k.month)) return no('a mark’s month must read YYYY-MM')
  }
  for (const i of invoices) {
    if (!isRow(i) || !isNo(i.invoiceNo) || !isMonth(i.month) || !isSen(i.amountSen)) return no('an invoice needs its invoiceNo, month and a whole amountSen')
  }
  return {
    ok: true,
    delivery: { companyId, snapshotAt, months: months as Row[], marks: marks as Row[], invoices: invoices as Row[] },
    counts: { months: months.length, orders },
  }
}
