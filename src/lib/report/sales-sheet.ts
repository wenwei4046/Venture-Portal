// A showroom's sales sheet (2026-12-10). The outlets keep their sales in Google Sheets; the owner chose to have the report
// read each sheet straight from its link (shared "Anyone with the link", gsheet.ts downloads it as CSV). Each row
// becomes a Lead View showroom visit (`lead_visits`, through `lead_save_visit` — the same record Lead View › Leads ›
// Showroom visits keeps, so the two never disagree). A row already kept (same day, phone, name and order no.) is
// updated, never added twice.
//
// Pure: the workbook in, the rows (or why each was skipped) out.

import { read, utils } from 'xlsx'
import { amountOf, type VisitDraft, type VisitSource, type VisitStatus } from '@/lib/leads/visits'

export interface SheetRow {
  /** The sheet's own row number (1-based, as the spreadsheet shows it). */
  line: number
  draft: VisitDraft
}
export interface SheetSkip { line: number; why: string }
export interface ParsedSheet { sheet: string; rows: SheetRow[]; skipped: SheetSkip[] }

type Field = keyof Omit<VisitDraft, 'outletId'> | 'outlet'

const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')

/** The sheet's column names (and the ways outlets write them) → the visit's fields. */
const HEADERS: ReadonlyArray<[Field, string[]]> = [
  ['visitOn', ['date', 'visitdate', 'dateofvisit', 'visiton', 'day']],
  ['outlet', ['outlet', 'branch', 'showroom']],
  ['name', ['name', 'customername', 'customer', 'clientname']],
  ['phone', ['phoneno', 'phone', 'phonenumber', 'contact', 'contactno', 'hp', 'hpno', 'mobile']],
  ['salesPerson', ['salesperson', 'salesman', 'sa', 'salesadvisor', 'staff']],
  ['brand', ['brand']],
  ['source', ['source', 'leadsource', 'channel', 'platform']],
  ['products', ['productinquiry', 'productenquiry', 'product', 'products', 'inquiry', 'enquiry']],
  ['remarks', ['remarks', 'remark', 'note', 'notes']],
  ['priceOffered', ['priceoffered', 'price', 'quotation', 'quoted']],
  ['status', ['status']],
  ['purchaseOn', ['purchasedate', 'purchaseday', 'dateofpurchase', 'closedate']],
  ['orderNo', ['orderno', 'ordernumber', 'order', 'invoiceno', 'sono']],
  ['items', ['itempurchase', 'itempurchased', 'items', 'item']],
  ['sales', ['salesamount', 'amount', 'totalsales', 'salesrm', 'sales']],
  ['repeat', ['repeatpurchase', 'repeat', 'repeatcustomer']],
  ['purchaseReason', ['purchasereason', 'reason']],
  ['purchaseRemarks', ['purchaseremarks', 'purchaseremark']],
]

/** A header row's cells → which column each field is in. "Sales" names the amount unless a Sales Person column exists and nothing else does. */
export function mapHeaders(cells: unknown[]): Partial<Record<Field, number>> {
  const at: Partial<Record<Field, number>> = {}
  const seen = cells.map(norm)
  // Remarks appear twice in the outlets' sheet: the first is the visit's, the second the purchase's.
  const remarkCols = seen.map((c, i) => (c === 'remarks' || c === 'remark' ? i : -1)).filter((i) => i >= 0)
  for (const [field, names] of HEADERS) {
    for (const n of names) {
      const i = seen.findIndex((c, j) => c === n && !Object.values(at).includes(j))
      if (i >= 0) { at[field] = i; break }
    }
  }
  if (remarkCols.length > 1) { at.remarks = remarkCols[0]; at.purchaseRemarks ??= remarkCols[1] }
  return at
}

/** 45992 (an Excel day) / "2026-12-10" / "10/12/2026" (day first, as Malaysia writes it) / "10 Dec 2026" → YYYY-MM-DD. */
export function dayOf(v: unknown): string | null {
  if (v == null || v === '') return null
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`
  }
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000)
    return d.toISOString().slice(0, 10)
  }
  const s = String(v).trim()
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s)
  if (m) return ymd(+m[1], +m[2], +m[3])
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(s)
  if (m) return ymd(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1])
  m = /^(\d{1,2})[\s-]+([A-Za-z]{3,9})[\s,-]+(\d{4})$/.exec(s)
  if (m) {
    const mon = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(m[2].slice(0, 3).toLowerCase())
    if (mon >= 0) return ymd(+m[3], mon + 1, +m[1])
  }
  return null
}

function ymd(y: number, mo: number, d: number): string | null {
  const t = new Date(Date.UTC(y, mo - 1, d))
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null
  return t.toISOString().slice(0, 10)
}

export function sourceOf(v: unknown): VisitSource {
  const s = norm(v)
  if (s.startsWith('fb') || s.includes('facebook') || s.includes('meta') || s.includes('instagram') || s === 'ig') return 'facebook'
  if (s.includes('xhs') || s.includes('xiaohongshu') || s.includes('redbook') || s.includes('rednote')) return 'xhs'
  if (s.includes('google') || s.includes('waze') || s.includes('gmap')) return 'google'
  if (s.includes('referr') || s.includes('friend')) return 'referral'
  if (s.includes('whatsapp') || s === 'wa') return 'whatsapp'
  return 'organic'
}

export function statusOf(v: unknown, sold: boolean): VisitStatus {
  const s = norm(v)
  if (s.includes('close') || s.includes('won') || s.includes('sold') || s.includes('deal') || s.includes('purchas')) return 'close_sales'
  if (s.includes('notbuy') || s.includes('lost') || s.includes('nobuy') || s.includes('reject')) return 'not_buying'
  if (!s && sold) return 'close_sales'
  return 'follow_up'
}

const text = (v: unknown) => (v == null ? '' : String(v).trim())
const money = (v: unknown) => (typeof v === 'number' ? String(Math.round(v * 100) / 100) : amountOf(text(v)) ?? '')

/**
 * The first sheet whose header row (within its first ten rows) names a date and a name or a phone; each row under it
 * a draft. `outlets` are the branch's Lead View outlets: an Outlet column picks among them by name, else the Brand
 * column by the outlet whose name starts with it, else the first.
 */
export function parseSheet(bytes: ArrayBuffer | Uint8Array, outlets: { id: string; name: string }[]): ParsedSheet {
  // raw: a CSV's cells stay the text the sheet shows — never guessed into US-order dates (10/12 is 10 Dec here).
  // codepage: Google's CSV is UTF-8 and does not say so; untold, every Chinese word of it was kept garbled (2027-01-01).
  const wb = read(bytes, { type: 'array', cellDates: false, raw: true, codepage: 65001 })
  for (const sheetName of wb.SheetNames) {
    const grid = utils.sheet_to_json<unknown[]>(wb.Sheets[sheetName], { header: 1, raw: true, defval: '' })
    const h = grid.slice(0, 10).findIndex((r) => {
      const at = mapHeaders(r)
      return at.visitOn != null && (at.name != null || at.phone != null)
    })
    if (h < 0) continue
    const at = mapHeaders(grid[h])
    const rows: SheetRow[] = []
    const skipped: SheetSkip[] = []
    const cell = (r: unknown[], f: Field) => (at[f] == null ? '' : r[at[f] as number])
    for (let i = h + 1; i < grid.length; i++) {
      const r = grid[i]
      if (!r.some((c) => text(c) !== '')) continue
      const line = i + 1
      const visitOn = dayOf(cell(r, 'visitOn'))
      let name = text(cell(r, 'name'))
      const phone = text(cell(r, 'phone')).replace(/[^\d+]/g, '')
      // A row with neither a day nor a person is the sheet's ready-made blank (formulas, drop-downs): not a row.
      if (!visitOn && !name && !phone) continue
      if (!visitOn) { skipped.push({ line, why: 'No date' }); continue }
      // A visit nobody's name or phone was taken for still counts on the sheet's own Overview (2026-12-13, the owner:
      // Carress "跟sheet 的数据一样"): kept as "N/A", the way the outlets write it, when a sales person or product is there.
      if (!name && !phone && (text(cell(r, 'salesPerson')) || text(cell(r, 'products')))) name = 'N/A'
      if (!name && !phone) { skipped.push({ line, why: 'No name or phone' }); continue }
      const sales = money(cell(r, 'sales'))
      const status = statusOf(cell(r, 'status'), !!sales && Number(sales) > 0)
      const purchaseOn = dayOf(cell(r, 'purchaseOn')) ?? (status === 'close_sales' ? visitOn : '')
      if (status === 'close_sales' && !(Number(sales) > 0)) { skipped.push({ line, why: 'Closed sale without an amount' }); continue }
      const brand = text(cell(r, 'brand'))
      const outletName = norm(cell(r, 'outlet'))
      const outlet =
        (outletName && outlets.find((o) => norm(o.name) === outletName || norm(o.name).includes(outletName))) ||
        (brand && outlets.find((o) => norm(o.name).startsWith(norm(brand).slice(0, 5)))) ||
        outlets[0]
      if (!outlet) { skipped.push({ line, why: 'This branch has no Lead View outlet' }); continue }
      rows.push({
        line,
        draft: {
          outletId: outlet.id, visitOn, name, phone, salesPerson: text(cell(r, 'salesPerson')), brand,
          source: sourceOf(cell(r, 'source')), products: text(cell(r, 'products')), remarks: text(cell(r, 'remarks')),
          priceOffered: money(cell(r, 'priceOffered')), status, purchaseOn: status === 'close_sales' ? purchaseOn : '',
          orderNo: text(cell(r, 'orderNo')), items: text(cell(r, 'items')), sales: status === 'close_sales' ? sales : '',
          repeat: /^(y|yes|true|1|✓)$/i.test(text(cell(r, 'repeat'))), purchaseReason: text(cell(r, 'purchaseReason')),
          purchaseRemarks: text(cell(r, 'purchaseRemarks')),
        },
      })
    }
    return { sheet: sheetName, rows, skipped }
  }
  return { sheet: '', rows: [], skipped: [{ line: 0, why: 'No sheet with a Date column and a Name or Phone column' }] }
}

/** The same row kept before: its day, phone (digits), name and order no. */
export const rowKey = (v: { visitOn: string; phone: string | null; name: string | null; orderNo: string | null; outletId: string }) =>
  [v.outletId, v.visitOn, (v.phone ?? '').replace(/\D/g, '').replace(/^60/, '0'), norm(v.name), norm(v.orderNo)].join('|')
