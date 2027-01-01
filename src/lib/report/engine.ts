// The Sales & Marketing Report's numbers — the prototype's logic class
// (`.design/sales-marketing-report/Branch Dashboard.dc.html`, `renderVals`),
// kept formula for formula so the screens say exactly what the design says.
// Pure: data + state + viewer in, a view model out (no handlers, no React).

import {
  PLATFORMS,
  PLATFORM_BY_ID,
  SCREEN_LABEL,
  SLA_MINUTES,
  STATUS,
  isInq,
  type ReportBranch,
  type ReportReply,
  type ReportData,
  type ReportLead,
  type ReportSpend,
  type ReportState,
  type ReportViewer,
  type ScreenId,
  type StatusId,
} from './model'
import { adPlatform, cameBy, PHONE_CARD, PRODUCT_KINDS } from './model'
import { asSheetProducts, ERP_FROM, productKey, venueKey } from './erp-sales'

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const DAY = 86400000
const OFFICE_OFFSET = 8 * 3600000

const GOOD = 'var(--good)', BAD = 'var(--bad)', MUTE = 'var(--color-neutral-700)', WARN = 'var(--warn)', INK = 'var(--color-text)'

// ── formats (the prototype's, verbatim) ─────────────────────────────────────
export const int = (n: number) => Math.round(n).toLocaleString('en-US')
/** The figures By brand can chart (2026-12-11, the owner: a bar chart with a drop-down of figures, and the full table). */
export type BrandFigure = 'n' | 'sp' | 'cpl' | 'vis' | 'vr' | 'won' | 'rev' | 'roas' | 'aov'

export const rm = (x: number) => (x ? 'RM ' + Math.round(x).toLocaleString('en-US') : '—')
export const rm2 = (x: number) => (x ? 'RM ' + x.toFixed(2) : '—')
export const rmK = (x: number) =>
  !x ? '—' : x >= 1e6 ? 'RM ' + (x / 1e6).toFixed(2) + 'M' : x >= 1e4 ? 'RM ' + Math.round(x / 1000) + 'k' : 'RM ' + Math.round(x).toLocaleString('en-US')
export const pct = (x: number) => (x * 100).toFixed(1) + '%'
export const xx = (x: number) => (x ? x.toFixed(1) + '×' : '—')
export const mins = (m: number | null | undefined) => {
  if (!m && m !== 0) return '—'
  if (m < 60) return Math.round(m) + ' min'
  const h = Math.floor(m / 60)
  return h + 'h ' + Math.round(m % 60) + 'm'
}
export const ini = (s: string) =>
  s.split(' ').filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase()

/** Office-clock parts of an instant. */
function office(t: number) {
  const x = new Date(t + OFFICE_OFFSET)
  return { y: x.getUTCFullYear(), m: x.getUTCMonth(), d: x.getUTCDate(), hh: x.getUTCHours(), mm: x.getUTCMinutes() }
}
export const dstr = (t: number) => {
  const o = office(t)
  return o.d + ' ' + MON[o.m]
}
export const dtstr = (t: number) => {
  const o = office(t)
  return o.d + ' ' + MON[o.m] + ', ' + String(o.hh).padStart(2, '0') + ':' + String(o.mm).padStart(2, '0')
}

/** YYYY-MM-DD → UTC midnight ms (a calendar day, no zone). */
export const dayMs = (day: string) => {
  const [y, m, d] = day.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}
export const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10)
/** Days between two YYYY-MM-DD days (a − b). */
export const daysBetween = (a: string, b: string) => Math.round((dayMs(a) - dayMs(b)) / DAY)
/** The office day `t` falls on, YYYY-MM-DD. */
export const officeDayOf = (t: number) => isoDay(t + OFFICE_OFFSET)

export function urgency(now: number, t: number) {
  const h = (now - t) / 3600000
  const lab = h < 48 ? Math.floor(h) + 'h' : Math.floor(h / 24) + 'd'
  if (h >= 9) return { t: 'Overdue · ' + lab, bg: 'var(--bad)', fg: 'var(--on-dark)' }
  if (h >= 6) return { t: 'Urgent · ' + lab, bg: 'var(--warn)', fg: 'var(--on-dark)' }
  if (h >= 3) return { t: 'Reply soon · ' + lab, bg: 'var(--warn-tint)', fg: 'var(--warn-ink)' }
  return { t: 'New · ' + lab, bg: 'var(--color-neutral-200)', fg: 'var(--color-neutral-800)' }
}

/** Σ waits ÷ Σ replies, in minutes (0 with none). */
export function avgReply(reps: ReportReply[]): number {
  let n = 0, m = 0
  for (const r of reps) { n += r.n; m += r.m }
  return n ? m / n : 0
}

export interface Agg {
  n: number; sp: number; spF: number; paid: number; rep: number; un: number; cr: number; ap: number; show: number; won: number; rev: number
  cpl: number; rr: number; frt: number; sla: number; crr: number; conv: number; roas: number; cpa: number
  [k: string]: number
}

/**
 * A group of leads summed. `reps`: our replies the same view reads (the CRM Insight's Avg. reply — each customer message →
 * our next reply, in the period); without them the Avg reply is each lead's first reply (data read before replies were sent).
 */
export function agg(leads: ReportLead[], spend: ReportSpend[], sla: number, reps?: ReportReply[]): Agg {
  const n = leads.filter(isInq).length, sp = spend.reduce((s, x) => s + x.a, 0), spF = spend.reduce((s, x) => s + (x.br ? 0 : x.a), 0)
  let revOwn = 0, paid = 0, rep = 0, fs = 0, timed = 0, cr = 0, ap = 0, show = 0, won = 0, rev = 0, inSla = 0
  for (const l of leads) {
    if (isInq(l) && PLATFORM_BY_ID[l.p].paid) paid++
    if (l.rep) {
      rep++
      // A sheet row says it was served but has no chat to time: counted as replied, left out of the mean.
      if (l.frt != null) { fs += l.frt; timed++; if (l.frt <= sla) inSla++ }
    }
    if (l.cr) cr++
    if (l.ap) ap++
    if (l.show) show++
    if (l.won) { won++; rev += l.amt; if (!l.from) revOwn += l.amt }
  }
  return {
    n, sp, spF, paid, rep, un: n - rep, cr, ap, show, won, rev,
    cpl: paid ? sp / paid : 0, rr: n ? rep / n : 0, frt: reps ? avgReply(reps) : timed ? fs / timed : 0, sla: n ? inSla / n : 0,
    crr: rep ? cr / rep : 0, conv: n ? won / n : 0, roas: sp ? revOwn / sp : 0, cpa: won ? sp / won : 0,
  }
}

const fmtRow = (a: Agg) => ({
  n: int(a.n), sp: rm(a.sp), cpl: rm2(a.cpl), rr: pct(a.rr), un: int(a.un), frt: mins(a.frt), sla: pct(a.sla),
  crr: pct(a.crr), ap: int(a.ap), won: int(a.won), rev: rmK(a.rev), roas: xx(a.roas), conv: pct(a.conv),
})

export type Chip = { label: string; on: boolean; dot: string; bd: string; fg: string; bg: string }
const chip = (on: boolean, label: string, dot?: string): Chip => ({
  label, on, dot: dot || 'transparent',
  bd: on ? 'var(--color-accent)' : 'var(--color-neutral-300)',
  fg: on ? 'var(--color-accent-700)' : INK,
  bg: on ? 'var(--color-accent-100)' : 'transparent',
})
const seg = (on: boolean) => ({
  bg: on ? 'var(--color-neutral-100)' : 'transparent',
  fg: on ? INK : 'var(--color-neutral-700)',
  sh: on ? '0 1px 2px rgba(46,43,37,.14)' : 'none',
})

/** The screen a viewer lands on for a state (a screen they may not open falls back to their first). */
export function screenFor(viewer: ReportViewer, state: ReportState): ScreenId {
  const s = state.screen
  return s && viewer.screens.includes(s) ? s : viewer.screens[0]
}

export function buildView(D: ReportData, s: ReportState, R: ReportViewer, sla = SLA_MINUTES) {
  const NOW = D.now
  const BRX = D.branches
  const BRX_m: Record<string, ReportBranch> = Object.fromEntries(BRX.map((b) => [b.id, b]))
  const lvId = BRX.find((b) => b.leadgen)?.id ?? 'LV'
  const allowed = R.scope || BRX.map((b) => b.id)
  const screen = screenFor(R, s)
  const pKey = s.period
  const todayMs = dayMs(D.today)
  const dayDate = (d: number) => {
    const x = new Date(todayMs - d * DAY)
    return x.getUTCDate() + ' ' + MON[x.getUTCMonth()]
  }
  const yearOf = (d: number) => new Date(todayMs - d * DAY).getUTCFullYear()
  const toD = (v: string) => (v ? daysBetween(D.today, v) : 0)
  const maxBack = Math.max(0, daysBetween(D.today, D.earliest))
  let cLo = Math.max(0, toD(s.cTo)), cHi = Math.min(maxBack, toD(s.cFrom || D.today))
  if (cHi < cLo) { const t = cHi; cHi = cLo; cLo = t }
  const win = pKey === 'today' ? [0, 0] : pKey === 'custom' ? [cLo, cHi] : [0, Number(pKey) - 1]
  const P = win[1] - win[0] + 1
  let bSel = allowed.length === 1 ? allowed[0] : allowed.includes(s.branch) ? s.branch : 'all'
  const salesBranches = allowed.filter((id) => !BRX_m[id]?.leadgen)
  if (screen === 'branch' && (bSel === 'all' || BRX_m[bSel]?.leadgen)) bSel = salesBranches[0] ?? allowed[0]
  if (screen === 'overview') bSel = 'all'
  const isLG = screen === 'leadgen'
  // Lead View's own branches (2026-12-15, the owner: "是否可以分开branch", "单单专门是看lead view performance"): those with chats,
  // busiest first; a chat whose ad names no branch yet is 'none'.
  const lvCount = new Map<string, number>()
  if (isLG) for (const l of D.leads) if (l.b === lvId) lvCount.set(l.o ?? 'none', (lvCount.get(l.o ?? 'none') ?? 0) + 1)
  const lvOutlets = [...(D.lvOutlets ?? []), { id: 'none', name: 'No branch yet', color: 'var(--color-neutral-400)' }].filter((o) => lvCount.has(o.id))
    .sort((a, b) => Number(a.id === 'none') - Number(b.id === 'none') || (lvCount.get(b.id) ?? 0) - (lvCount.get(a.id) ?? 0))
  const lvSel = lvOutlets.some((o) => o.id === s.lvOutlet) ? s.lvOutlet : 'all'
  const inScope = (x: { b: string; o?: string }) => (isLG ? x.b === lvId && (lvSel === 'all' || (x.o ?? 'none') === lvSel) : allowed.includes(x.b) && x.b !== lvId && (bSel === 'all' || x.b === bSel))
  const inAllowed = (x: { b: string }) => (isLG ? x.b === lvId : allowed.includes(x.b) && x.b !== lvId)

  // month window for the report
  let lo = win[0], hi = win[1], plo = hi + 1, phi = hi + P
  const isReport = screen === 'report'
  const mIdx = Math.min(5, Math.max(0, s.month))
  const tY = Number(D.today.slice(0, 4)), tM = Number(D.today.slice(5, 7)) - 1
  const mDate = new Date(Date.UTC(tY, tM - mIdx, 1))
  const mNum = mDate.getUTCMonth(), mYear = mDate.getUTCFullYear()
  if (isReport) {
    const first = Date.UTC(mYear, mNum, 1), last = Date.UTC(mYear, mNum + 1, 0)
    hi = Math.round((todayMs - first) / DAY); lo = Math.max(0, Math.round((todayMs - last) / DAY))
    const pf = Date.UTC(mYear, mNum - 1, 1), pl = Date.UTC(mYear, mNum, 0)
    phi = Math.round((todayMs - pf) / DAY); plo = Math.round((todayMs - pl) / DAY)
  }
  const inW = (x: { d: number }, a: number, b: number) => x.d >= a && x.d <= b
  const isShowroom = (id: string) => BRX_m[id]?.type === 'Showroom'
  // Overview and Monthly report (2026-12-15, the owner: "overview 下面的carress kelana jaya 总leads 就不对"): a showroom's figures
  // there are its own page's — the sheet's inquiries, its visits and sales by their day, its spend with 8% SST.
  const wide = screen === 'overview' || isReport
  const sst = (x: ReportSpend): ReportSpend => (wide && isShowroom(x.b) ? { ...x, a: x.a * 1.08 } : x)
  const curA = D.leads.filter((l) => inW(l, lo, hi) && inAllowed(l)), curSA = D.spend.filter((x) => inW(x, lo, hi) && inAllowed(x)).map(sst)
  const cur = curA.filter(inScope), curS = curSA.filter(inScope)
  const prv = D.leads.filter((l) => inW(l, plo, phi) && inScope(l)), prvS = D.spend.filter((x) => inW(x, plo, phi) && inScope(x)).map(sst)
  const isDue = (l: ReportLead) => (l.apDue ?? l.d > 2)
  const RP = D.replies
  const repIn = (a: number, b: number, f: (r: ReportReply) => boolean) => (RP ? RP.filter((r) => inW(r, a, b) && f(r)) : undefined)
  const lvAgg = (L: ReportLead[], S: ReportSpend[], R: ReportReply[] | undefined) => {
    const a = agg(L, S, sla, R)
    const phc = L.filter((l) => l.phc).length
    const due = L.filter((l) => l.ap && isDue(l)).length
    return Object.assign(a, { phc, phr: a.n ? phc / a.n : 0, apr: a.n ? a.ap / a.n : 0, cpap: a.ap ? a.sp / a.ap : 0, showr: due ? a.show / due : 0 })
  }
  const curR = repIn(lo, hi, inScope), prvR = repIn(plo, phi, inScope)
  const A = isLG ? lvAgg(cur, curS, curR) : agg(cur, curS, sla, curR), B = isLG ? lvAgg(prv, prvS, prvR) : agg(prv, prvS, sla, prvR)
  const byP = s.salesBy === 'purchase' && screen === 'branch' && isShowroom(bSel)
  const fixS = (X: Agg, L: ReportLead[]) => {
    X.won = L.length; X.rev = L.reduce((t, l) => t + l.amt, 0)
    const ro = L.filter((l) => !l.from).reduce((t, l) => t + l.amt, 0)
    X.roas = X.sp ? ro / X.sp : 0; X.cpa = X.won ? X.sp / X.won : 0; X.conv = X.n ? X.won / X.n : 0
    return X
  }
  // A showroom 2990's Home sells at: its sales are its ERP orders from ERP_FROM on, as billed (delivery included), and its
  // sheet's before that day. An order of RM 0 (a gift sent on its own) is no sale.
  const erpFirst = daysBetween(D.today, ERP_FROM)
  const erpOf: Record<string, { first: number; L: ReportLead[] }> = {}
  if (D.erp) for (const b of BRX) {
    if (!isShowroom(b.id)) continue
    const L = D.erp.orders.filter((o) => o.day >= ERP_FROM && o.total > 0 && venueKey(o.venue) === venueKey(b.name)).map((o): ReportLead => {
      const d = daysBetween(D.today, o.day)
      return { id: 'erp:' + o.id, d, t: dayMs(o.day), b: b.id, p: 'walk', inq: false, vd: d, agent: o.by ?? '', name: '', phone: '', rep: false, frt: null, cr: false, ap: false, show: false, won: true, amt: o.total, st: 'won', phc: false, pd: d, brand: null, product: null, chatUrl: null, chatLabel: null }
    })
    if (L.length) erpOf[b.id] = { first: erpFirst, L }
  }
  const inErp = (l: ReportLead) => l.won && !!erpOf[l.b] && l.pd <= erpOf[l.b].first
  const erpSold = (a: number, b: number, f: (l: ReportLead) => boolean) => Object.values(erpOf).flatMap((e) => e.L.filter((l) => l.d >= a && l.d <= b && f(l)))
  /** Sales by the day they bought: a showroom's page (its switch), and every showroom on Overview and Monthly report. */
  const onPd = (l: ReportLead) => byP || (wide && isShowroom(l.b))
  const salesL = (a: number, b: number, base: ReportLead[], f: (l: ReportLead) => boolean) =>
    D.leads.filter((l) => l.won && onPd(l) && l.pd >= a && l.pd <= b && f(l)).concat(base.filter((l) => l.won && !onPd(l))).filter((l) => !inErp(l)).concat(erpSold(a, b, f))
  // A showroom's visits by the day they visited, as its sheet counts them (2026-12-10, the owner: Conversion "改成跟 Sheet
  // 一样" — the period's orders ÷ the period's visits): a customer who asked in November and came in December is December's.
  const visitsIn = (a: number, b: number, f: (x: ReportLead) => boolean = inScope) => D.leads.filter((l) => l.show && f(l) && (l.vd ?? l.d) >= a && (l.vd ?? l.d) <= b).length
  /** Those an ad brought, and the inquiries ads brought: the visit rate's two (model.ts › adPlatform). */
  const adVisitsIn = (a: number, b: number) => visitsIn(a, b, (l) => inScope(l) && adPlatform(cameBy(l)))
  const adAsked = (L: ReportLead[]) => L.filter((l) => isInq(l) && adPlatform(l.p)).length
  /** A showroom's inquiries as its sheet (or Meta) has them; null = Lead View's count stands. */
  const pmBr = (id: string, a: number, b: number) => {
    const n = (D.sheetInq ?? []).filter((x) => x.b === id && inW(x, a, b)).reduce((t, x) => t + x.n, 0)
    // A sheet whose PM reads 0 for the whole period has not been filled (CKJ's tracker, Dec 2026): Lead View's count stands.
    // A showroom read from its sheet alone (SHEET_ONLY) keeps the sheet's 0.
    return n > 0 || BRX_m[id]?.sheetOnly ? n : null
  }
  /** On Overview and Monthly report: the showrooms among `X`'s leads `L` counted as on their own page. Rates of chats keep the chats. */
  const asRooms = (X: Agg, L: ReportLead[], a: number, b: number, f: (x: { b: string }) => boolean) => {
    if (!wide) return X
    for (const r of BRX) {
      if (!isShowroom(r.id) || !f({ b: r.id })) continue
      const own = L.filter((l) => l.b === r.id), pm = pmBr(r.id, a, b)
      X.show += visitsIn(a, b, (x) => x.b === r.id) - own.filter((l) => l.show).length
      if (pm == null) continue
      const chats = own.filter(isInq)
      X.n += pm - chats.length; X.paid += pm - chats.filter((l) => PLATFORM_BY_ID[l.p].paid).length
    }
    X.cpl = X.paid ? X.spF / X.paid : 0; X.conv = X.n ? X.won / X.n : 0
    return X
  }
  if (!isLG) {
    A.wonInq = cur.filter((l) => l.won).length; B.wonInq = prv.filter((l) => l.won).length
    fixS(A, salesL(lo, hi, cur, inScope)); fixS(B, salesL(plo, phi, prv, inScope))
    asRooms(A, cur, lo, hi, inScope); asRooms(B, prv, plo, phi, inScope)
  }

  type K = [string, string, (v: number) => string, number, number, string]
  let KS: K[] = [
    ['n', 'Leads', int, 1, 0, 'Inquiries received from every platform; a showroom’s as its own page counts them'],
    ['sp', 'Ad spend', rm, 0, 0, 'Paid platforms only; a showroom’s with 8% SST, as its own page'],
    ['cpl', 'CPL', rm2, -1, 0, 'Spend ÷ paid leads'],
    ['rr', 'Response rate', pct, 1, 1, 'Leads we replied to'],
    ['frt', 'Avg reply', mins, -1, 0, 'A customer\'s message to our next reply, averaged · replies made in the period · auto-replies don\'t count'],
    ['crr', 'Customer reply rate', pct, 1, 1, 'Customers who replied ÷ leads we replied to'],
    ['ap', 'Appointments', int, 1, 0, 'Showroom visits booked'],
    ['won', 'Won', int, 1, 0, 'Deals closed'],
    ['rev', 'Revenue', rmK, 1, 0, 'Amount of deals won'],
    ['roas', 'ROAS', xx, 1, 0, 'Revenue from own leads ÷ ad spend (Lead View handovers excluded)'],
  ]
  const isShow = screen === 'branch' && isShowroom(bSel)
  // The whole period from the ERP, or only its days from ERP_FROM on.
  const byErp = isShow && !!erpOf[bSel] && hi <= erpFirst, erpPart = isShow && !!erpOf[bSel] && hi > erpFirst && lo <= erpFirst
  const ext = (a: Agg) => Object.assign(a, {
    // The spend cards with 8% SST (2026-12-10, the owner: "Total ad spend & Avg daily ad spend 也把sst吧"), as the
    // showroom's own sheet shows them; ROAS, Ad cost % and CPA worked straight from the cards' figures (the owner: "直接用数据
    // 算出"): Total sales and Total ad spend as shown.
    spT: a.sp * 1.08, spd: (a.sp * 1.08) / P, acos: a.rev ? (a.sp * 1.08) / a.rev : 0,
    roas: a.sp ? a.rev / (a.sp * 1.08) : 0, cpa: a.won ? (a.sp * 1.08) / a.won : 0, cplS: a.paid ? (a.spF * 1.08) / a.paid : 0,
    vr: a.adN ? a.adShow / a.adN : 0, cv: a.show ? a.won / a.show : 0, aov: a.won ? a.rev / a.won : 0,
  })
  // A showroom whose sheet keeps PM: its Online inquiry is the sheet's (all from the ads: the CPL's divisor too) — until
  // Lead View receives Instagram messages (the owner, 2026-12-10: "那先照着sheet", "等ig 串好了再改").
  const sheetOnlyB = isShow && !!D.branches.find((x) => x.id === bSel)?.sheetOnly
  const pmA = isShow ? pmBr(bSel, lo, hi) : null, pmB = isShow ? pmBr(bSel, plo, phi) : null
  if (pmA != null) { A.n = pmA; A.paid = pmA }
  if (pmB != null) { B.n = pmB; B.paid = pmB }
  if (isShow) {
    A.show = visitsIn(lo, hi); B.show = visitsIn(plo, phi)
    A.adShow = adVisitsIn(lo, hi); B.adShow = adVisitsIn(plo, phi)
    A.adN = pmA ?? adAsked(cur); B.adN = pmB ?? adAsked(prv)
  }
  // Phone captured: the showroom's Lead View chats (by the day they first wrote) where the customer left a number. Its
  // sheet keeps no such column, and a walk-in's number on the sheet is not one a chat captured.
  const lvChats = (L: ReportLead[]) => L.filter((l) => isInq(l) && l.chatLabel === 'Open in Lead View')
  const phoneCard = isShow && PHONE_CARD.has(bSel)
  if (phoneCard) { A.phc = lvChats(cur).filter((l) => l.phc).length; B.phc = lvChats(prv).filter((l) => l.phc).length }
  if (isShow) {
    ext(A); ext(B)
    KS = [
      // Total sales first (2026-12-15, the owner: "total sales 放到数据的第一个").
      ['rev', 'Total sales', rmK, 1, 0, byErp ? 'This showroom’s orders in the ERP, delivery included' : erpPart ? 'From the showroom’s Google Sheet to ' + dayDate(erpFirst + 1) + ', its orders in the ERP (delivery included) from ' + dayDate(erpFirst) : 'From the showroom’s Google Sheet'],
      ['n', 'Online inquiry', int, 1, 0, 'Leads from every platform'],
      ...(phoneCard ? [['phc', 'Phone captured', int, 1, 0, 'Lead View chats where the customer left a phone number'] as K] : []),
      ['spT', 'Total ad spend', rm, 0, 0, 'Lead funnel + branding ad spend, with 8% SST'],
      ['spd', 'Avg daily ad spend', rm2, 0, 0, 'Total ad spend (with 8% SST) ÷ days in the period'],
      ['cplS', 'CPL (incl. 8% SST)', rm2, -1, 0, 'Lead funnel ad spend × 1.08 ÷ inquiries (branding left out, as the sheet)'],
      ['show', 'Visits', int, 1, 0, 'Customers who came to the showroom in the period, by the day they came'],
      ['vr', 'Visit rate', pct, 1, 1, 'Visits from ads (Source: Facebook or Instagram) ÷ inquiries from ads'],
      ['won', 'Orders', int, 1, 0, 'Order count'],
      ['cv', 'Conversion rate', pct, 1, 1, 'The period’s orders ÷ the period’s visits, as the sheet works it'],
      ['roas', 'ROAS', xx, 1, 0, 'Total sales ÷ Total ad spend (with 8% SST)'],
      ['acos', 'Ad cost %', pct, -1, 1, 'Total ad spend (with 8% SST) ÷ Total sales'],
      ['cpa', 'CPA', rm2, -1, 0, 'Total ad spend (with 8% SST) ÷ orders'],
      ['aov', 'AOV', rm, 1, 0, 'Sales ÷ orders'],
    ]
  }
  if (isLG) KS = [
    ['n', 'Chats', int, 1, 0, 'Messenger & Instagram chats received'],
    ['rr', 'Response rate', pct, 1, 1, 'Chats we replied to'],
    ['frt', 'Avg reply', mins, -1, 0, 'A customer\'s message to our next reply, averaged · replies made in the period'],
    ['crr', 'Customer reply rate', pct, 1, 1, 'Customers who wrote again after our reply ÷ chats we replied to'],
    ['phc', 'Phone captured', int, 1, 0, 'Chats where the customer left a phone number'],
    ['phr', 'Phone rate', pct, 1, 1, 'Phone captured ÷ chats'],
    ['ap', 'Appointments made', int, 1, 0, 'Visits booked for a showroom'],
    ['apr', 'Appointment rate', pct, 1, 1, 'Appointments ÷ chats'],
    ['showr', 'Show-up rate', pct, 1, 1, 'Showed up ÷ visits already due'],
  ]
  const vsTxt = isReport ? ' vs prev. month' : ' vs prev.'
  // The figures behind each showroom card, written out on hover (2026-12-10, the owner: "要数据，鼠标指向它要写明").
  const work: Record<string, string> = {}
  const rmW = (x: number) => 'RM ' + x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  if (isShow) {
    const lv = (l: ReportLead) => l.chatLabel === 'Open in Lead View'
    const chats = cur.filter((l) => isInq(l) && lv(l)).length
    const others = cur.filter((l) => isInq(l) && !lv(l)).length
    const fbOnly = cur.filter((l) => !isInq(l)).length
    const X = A as Agg & Record<string, number>
    const pmIn = (D.sheetInq ?? []).filter((x) => inW(x, lo, hi) && inScope(x))
    const pmS = pmIn.filter((x) => x.sh).reduce((t, x) => t + x.n, 0), pmM = X.n - pmS
    const spM = curS.filter((x) => !x.sh).reduce((t, x) => t + x.a, 0), spSh = X.sp - spM
    const spFrom = spSh <= 0 ? ' (from Meta)' : spM >= 0.01 ? ' (' + rmW(spSh) + ' from the Google Sheet + ' + rmW(spM) + ' from Meta, for days the sheet is not filled in)' : ' (from the Google Sheet)'
    work.n = sheetOnlyB
      ? int(X.n) + ' = the PM column of its Google Sheet, every brand’s Performance Tracker added up (a blank day counts 0)'
      : pmA != null
      ? int(X.n) + ' = ' + (pmS ? int(pmS) + ' from the Google Sheet’s PM column' + (pmM ? ' + ' + int(pmM) + ' from Meta, for days the sheet is not filled in' : '') : 'the private messages the ads started, from Meta — the sheet is not filled in for these days') + '. Lead View has ' + int(chats) + ' chats — it gets no Instagram messages yet'
      : int(X.n) + ' = ' + int(chats) + ' Lead View chats + ' + int(others) + ' visitors on the sheet not from Facebook (walk-in, Xiaohongshu, Google…)'
      + (pmA == null && fbOnly ? '. ' + int(fbOnly) + ' Facebook visitors whose phone matches no chat count as visits, not as inquiries again' : '')
    work.spT = rmW(X.sp) + ' × 1.08 = ' + rmW(X.spT ?? 0) + ' over ' + int(P) + ' days' + spFrom
    work.spd = rmW(X.spT ?? 0) + ' ÷ ' + int(P) + ' days = ' + rmW(X.spd ?? 0)
    work.cplS = 'Lead funnel ' + rmW(X.spF) + ' (' + rmW(X.sp) + ' less branding ' + rmW(X.sp - X.spF) + ') × 1.08 ÷ ' + int(X.paid) + (pmA != null ? ' inquiries = ' : ' paid inquiries = ') + rmW(X.cplS ?? 0)
    const chatsN = lvChats(cur).length
    work.phc = int(X.phc ?? 0) + ' of ' + int(chatsN) + ' Lead View chats' + (chatsN ? ' = ' + pct((X.phc ?? 0) / chatsN) : '') + '. Lead View gets no Instagram messages yet, so a number left there is not counted'
    work.show = int(X.show) + ' = ' + int(X.adShow) + ' from Facebook / Instagram + ' + int(X.show - X.adShow) + ' from elsewhere'
    work.vr = int(X.adShow) + ' visits from ads ÷ ' + int(X.adN) + ' inquiries from ads = ' + pct(X.vr ?? 0)
    work.cv = int(X.won) + ' orders ÷ ' + int(X.show) + ' visits = ' + pct(X.cv ?? 0)
    work.rev = rmW(X.rev) + ' from ' + int(X.won) + ' orders'
    work.roas = rmW(X.rev) + ' ÷ ' + rmW(X.spT ?? 0) + ' = ' + xx(X.roas)
    work.acos = rmW(X.spT ?? 0) + ' ÷ ' + rmW(X.rev) + ' = ' + pct(X.acos ?? 0)
    work.cpa = rmW(X.spT ?? 0) + ' ÷ ' + int(X.won) + ' orders = ' + rmW(X.cpa)
    work.aov = rmW(X.rev) + ' ÷ ' + int(X.won) + ' orders = ' + rm(X.aov ?? 0)
  }
  const kpis = KS.map(([k, label, f, good, rate, help]) => {
    const c = A[k] ?? 0, p = B[k] ?? 0
    let delta = 'No change', dc = MUTE
    if (p) {
      const ch = rate ? (c - p) * 100 : ((c - p) / p) * 100
      if (Math.abs(ch) >= 0.05) {
        delta = (ch > 0 ? '▲ ' : '▼ ') + Math.abs(ch).toFixed(rate ? 1 : 0) + (rate ? ' pts' : '%') + vsTxt
        if (good) dc = ch * good > 0 ? GOOD : BAD
      }
    }
    return { key: k, label, value: f(c), delta, dc, help: work[k] ? help + '\n\n' + work[k] : help }
  })
  const kpiCsv = KS.map(([k, label]) => [label, String(A[k] ?? 0), String(B[k] ?? 0)])
  // The trend over the period chosen (2026-12-10 — the owner: "时间线应该是我选取的时间的数据图才对"): days for two
  // weeks or less, Monday–Sunday weeks up to 14 weeks, months beyond; a bucket the period cuts is counted from its first
  // day in the period.
  const span = hi - lo + 1
  const gran: 'day' | 'week' | 'month' = span <= 14 ? 'day' : span <= 98 ? 'week' : 'month'
  const bOf: Record<number, number> = {}
  const bk: { label: string; from: number; to: number }[] = []
  let lastKey = ''
  for (let d = hi; d >= lo; d--) {
    const x = new Date(todayMs - d * DAY)
    const key = gran === 'day' ? String(d)
      : gran === 'week' ? String(Math.floor((todayMs - d * DAY - ((x.getUTCDay() + 6) % 7) * DAY) / DAY))
        : x.getUTCFullYear() + '-' + x.getUTCMonth()
    if (key !== lastKey) {
      lastKey = key
      bk.push({ label: gran === 'month' ? MON[x.getUTCMonth()] + (yearOf(hi) !== yearOf(lo) ? ' ' + String(x.getUTCFullYear()).slice(2) : '') : dayDate(d), from: d, to: d })
    }
    bk[bk.length - 1].to = d
    bOf[d] = bk.length - 1
  }
  const wkN = bk.map(() => 0), wkW = bk.map(() => 0)
  const pmDays = wide ? BRX.filter((b) => isShowroom(b.id) && inScope({ b: b.id }) && pmBr(b.id, lo, hi) != null).map((b) => b.id) : []
  for (const l of D.leads) {
    if (inW(l, lo, hi) && inScope(l) && !pmDays.includes(l.b)) { const w = bOf[l.d]; if (isInq(l)) wkN[w]++; if (isLG && l.phc) wkW[w]++ }
  }
  // The Online inquiry card's own count a day, so the bars add up to it (2026-12-14, the owner: the leads are the sheet's).
  for (const x of D.sheetInq ?? []) if (inW(x, lo, hi) && pmDays.includes(x.b)) wkN[bOf[x.d]] += x.n
  if (pmA != null) {
    wkN.fill(0)
    for (const x of D.sheetInq ?? []) if (inW(x, lo, hi) && inScope(x)) wkN[bOf[x.d]] += x.n
  }
  // Sales by purchase date: the green is the day they bought, so it adds up to the Orders card (2026-12-13, the owner).
  if (!isLG) for (const l of salesL(lo, hi, cur, inScope)) wkW[bOf[onPd(l) ? l.pd : l.d]]++
  // A day may close more deals than it had inquiries: the bar is then as tall as its deals, all green.
  const tall = bk.map((_, i) => Math.max(wkN[i], wkW[i]))
  const mxW = Math.max(1, ...tall)
  const noun = isLG ? ' chats, ' : ' leads, ', noun2 = isLG ? ' phone numbers' : ' won'
  const trend: { n: number; h: string; w: string; bg: string; label: string; title: string }[] = bk.map((x, i) => ({
    n: wkN[i], h: Math.max(2, (tall[i] / mxW) * 88) + '%', w: (tall[i] ? (wkW[i] / tall[i]) * 100 : 0) + '%',
    bg: 'var(--sun)', label: x.label,
    title: (gran === 'day' ? dayDate(x.from) : gran === 'week' ? (x.from === x.to ? dayDate(x.from) : dayDate(x.from) + ' – ' + dayDate(x.to)) : MONL[new Date(todayMs - x.from * DAY).getUTCMonth()])
      + ': ' + wkN[i] + noun + wkW[i] + noun2,
  }))
  const per = gran === 'day' ? 'day' : gran === 'week' ? 'week' : 'month'

  const F: [string, number, string][] = isLG
    ? [['Chats', A.n, 'var(--color-accent)'], ['We replied', A.rep, 'var(--color-accent-500)'], ['Phone captured', A.phc, 'var(--color-accent-2-400)'], ['Appointment', A.ap, 'var(--sun)'], ['Showed up', A.show, 'var(--b4)'], ['Won at showroom', A.won, 'var(--b5)']]
    : [['Inquiries', A.n, 'var(--color-accent)'], ['We replied', A.rep, 'var(--color-accent-500)'], ['Customer replied', A.cr, 'var(--color-accent-2-400)'], ['Appointment', A.ap, 'var(--sun)'], ['Showed up', A.show, 'var(--b4)'], ['Won', A.won, 'var(--b5)']]
  const funnel = F.map(([label, v, c]) => ({ label, value: int(v), c, w: (A.n ? (v / A.n) * 100 : 0) + '%' }))

  const recentWait = (b: string) => D.leads.filter((l) => l.b === b && !l.rep && NOW - l.t < 36 * 3600000).length
  const brAgg = (b: string) => {
    const L = curA.filter((l) => l.b === b)
    const X = asRooms(fixS(agg(L, curSA.filter((x) => x.b === b), sla, repIn(lo, hi, (r) => r.b === b && inAllowed(r))), salesL(lo, hi, L, (l) => l.b === b)), L, lo, hi, (x) => x.b === b)
    if (wide && isShowroom(b)) X.roas = X.sp ? X.rev / X.sp : 0
    return X
  }
  const visBR = BRX.filter((b) => allowed.includes(b.id) && !b.leadgen)
  const frtCol = (f: number) => (f > sla * 1.5 ? BAD : f > sla ? WARN : INK)
  const branchRows = visBR.map((b) => {
    const a = brAgg(b.id)
    return Object.assign(fmtRow(a), { id: b.id, name: b.name, color: b.color, unC: a.n && a.un / a.n > 0.1 ? BAD : INK, frtC: frtCol(a.frt) })
  })
  const tot = fmtRow(asRooms(fixS(agg(curA, curSA, sla, repIn(lo, hi, inAllowed)), salesL(lo, hi, curA, inAllowed)), curA, lo, hi, inAllowed))

  const scorecards = visBR.map((b) => {
    const pL = D.leads.filter((l) => inW(l, plo, phi) && l.b === b.id)
    const a = brAgg(b.id), pa = asRooms(agg(pL, [], sla, repIn(plo, phi, (r) => r.b === b.id)), pL, plo, phi, (x) => x.b === b.id)
    const wait = recentWait(b.id)
    const cnt = Array(12).fill(0)
    if (isShowroom(b.id) && pmBr(b.id, 0, 83) != null) { for (const x of D.sheetInq ?? []) if (x.d >= 0 && x.d < 84 && x.b === b.id) cnt[Math.floor(x.d / 7)] += x.n }
    else for (const l of D.leads) if (l.d < 84 && l.b === b.id && isInq(l)) cnt[Math.floor(l.d / 7)]++
    const mx = Math.max(1, ...cnt)
    const spark: { h: string; c: string }[] = []
    for (let w = 11; w >= 0; w--) spark.push({ h: Math.max(6, (cnt[w] / mx) * 100) + '%', c: w === 0 ? b.color : 'var(--color-neutral-300)' })
    const ch = pa.n ? ((a.n - pa.n) / pa.n) * 100 : 0
    return {
      id: b.id, name: b.name, kind: b.kind, color: b.color, n: int(a.n),
      delta: (ch >= 0 ? '▲ ' : '▼ ') + Math.abs(ch).toFixed(0) + '%', dc: ch >= 0 ? GOOD : BAD, spark,
      hasAlert: wait > 0, alertText: wait + ' waiting',
      stats: [
        { k: 'CPL', v: rm2(a.cpl), c: INK }, { k: 'Response', v: pct(a.rr), c: INK }, { k: 'Avg reply', v: mins(a.frt), c: frtCol(a.frt) },
        { k: 'Cust. reply', v: pct(a.crr), c: INK }, { k: 'Appt', v: int(a.ap), c: INK }, { k: 'Won', v: int(a.won), c: INK },
        { k: 'Revenue', v: rmK(a.rev), c: INK }, { k: 'ROAS', v: xx(a.roas), c: INK },
      ],
    }
  })

  const navItems = R.screens.map((id) => ({ id, label: SCREEN_LABEL[id], on: screen === id, ...seg(screen === id) }))
  const periods = (['today', '7', '30', '90', 'custom'] as const).map((k) => ({
    key: k, label: { today: 'Today', '7': '7 days', '30': '30 days', '90': '90 days', custom: 'Custom' }[k], ...seg(k === pKey),
  }))
  const branchChips = (screen === 'branch' ? [] : [{ id: 'all', ...chip(bSel === 'all', 'All branches', 'var(--color-neutral-500)') }])
    .concat(visBR.map((b) => ({ id: b.id, ...chip(bSel === b.id, b.name, b.color) })))
  const monthChips = [0, 1, 2, 3, 4, 5].map((i) => {
    const m = new Date(Date.UTC(tY, tM - i, 1))
    return { i, ...chip(i === mIdx, MON[m.getUTCMonth()] + ' ' + m.getUTCFullYear() + (i === 0 ? ' (to date)' : '')) }
  })

  const chatN = wide ? cur.filter(isInq).length : A.n // the rows below are chats; a sheet's inquiries name no platform
  const platformRows = PLATFORMS.map((p) => {
    const a = agg(cur.filter((l) => l.p === p.id), curS.filter((x) => x.p === p.id), sla, repIn(lo, hi, (r) => r.p === p.id && inScope(r)))
    return Object.assign(fmtRow(a), {
      id: p.id, name: p.name, kind: p.paid ? 'Paid' : 'Organic', share: pct(chatN ? a.n / chatN : 0), shareW: (chatN ? (a.n / chatN) * 100 : 0) + '%',
      cpl: p.paid ? rm2(a.cpl) : '—', sp: p.paid ? rm(a.sp) : '—', roas: p.paid ? xx(a.roas) : '—', _n: a.n,
    })
  }).filter((r) => r._n).sort((x, y) => y._n - x._n)
  let mmx = 1
  const cnt: Record<string, number> = {}
  for (const l of curA) { const k = l.b + '|' + l.p; cnt[k] = (cnt[k] || 0) + 1; mmx = Math.max(mmx, cnt[k]) }
  const matrixHead = PLATFORMS.map((p) => p.name)
  const matrix = visBR.map((b) => ({
    name: b.name,
    cells: PLATFORMS.map((p) => {
      const n = cnt[b.id + '|' + p.id] || 0, i = n / mmx
      return {
        n: n ? int(n) : '—', title: b.name + ' · ' + p.name + ': ' + n + ' leads',
        bg: n ? 'color-mix(in srgb, var(--color-accent) ' + Math.round(8 + i * 80) + '%, var(--color-neutral-100))' : 'var(--color-neutral-200)',
        fg: i > 0.55 ? 'var(--on-dark)' : INK,
      }
    }),
  }))

  const ag: Record<string, ReportLead[]> = {}
  // Who sold it, as the sales above: the ERP's salesperson where its orders count (a viewer it names none to sees none).
  const curW = isLG ? cur : cur.map((l) => (inErp(l) ? { ...l, won: false, amt: 0 } : l)).concat(erpSold(lo, hi, (l) => inScope(l) && !!l.agent))
  for (const l of curW) { const k = l.b + '|' + l.agent; (ag[k] || (ag[k] = [])).push(l) }
  const agentRowsRaw = Object.keys(ag).map((k) => {
    const [b, ...rest] = k.split('|'); const name = rest.join('|')
    const a = agg(ag[k], [], sla, repIn(lo, hi, (r) => r.b === b && r.agent === name && inScope(r)))
    return Object.assign(fmtRow(a), {
      key: k, vis: int(a.show), cv: pct(a.show ? a.won / a.show : 0), aov: rm(a.won ? a.rev / a.won : 0), name, ini: ini(name),
      branch: BRX_m[b]?.name ?? b, color: BRX_m[b]?.color ?? 'var(--color-neutral-500)', _r: a.rev, _n: a.n, unC: a.n && a.un / a.n > 0.1 ? BAD : INK, frtC: frtCol(a.frt),
    })
  }).sort((x, y) => y._r - x._r || y._n - x._n)
  const mxR = Math.max(1, ...agentRowsRaw.map((r) => r._r))
  const agentRows = agentRowsRaw.map((r, i) => Object.assign(r, {
    bar: (r._r / mxR) * 100 + '%', revFull: rm(r._r), rank: i + 1,
    rkBg: i < 3 ? 'var(--color-accent)' : 'var(--color-neutral-200)', rkFg: i < 3 ? 'var(--on-dark)' : 'var(--color-neutral-700)',
  }))
  const topAgents = agentRows.slice(0, 4)

  let brandRows: { name: string; n: string; sp: string; cpl: string; vis: string; vr: string; won: string; rev: string; roas: string; aov: string; v: Record<BrandFigure, number> }[] = []
  const prodKinds = isShow ? PRODUCT_KINDS[bSel] ?? [] : []
  const prodKind = prodKinds.find((k) => k.id === s.prodKind) ?? prodKinds[0]
  let prodRows: { name: string; n: string; won: string; cv: string; rev: string; _r: number }[] = []
  let prodHold: typeof prodRows = [] // the rows of All products: the table keeps their height, so picking a kind does not move the page
  if (isShow) {
    const own = cur.filter((l) => !l.from)
    // One brand however it is written (2026-12-11: the sheet's "2990's" and Lead View's "2990s" were two rows): the
    // branch's own spelling first, then the first seen.
    const brandKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
    const brandCanon = new Map<string, string>()
    for (const nm of [...(BRX_m[bSel]?.brands ?? []), ...own.map((l) => l.brand).filter((x): x is string => !!x)]) if (!brandCanon.has(brandKey(nm))) brandCanon.set(brandKey(nm), nm)
    const brandNames = Array.from(new Set(brandCanon.values()))
    const spT = curS.reduce((t, x) => t + x.a, 0), spTF = curS.reduce((t, x) => t + (x.br ? 0 : x.a), 0)
    const brandOf = (l: ReportLead) => (l.brand && brandCanon.get(brandKey(l.brand))) || brandNames[0] || ''
    const named = curS.some((x) => x.brand)
    // Inquiries read from Meta know their ad account's brand: the rows then add up to the card above (2026-12-13).
    const pmRows = (D.sheetInq ?? []).filter((x) => x.n > 0 && inW(x, lo, hi) && inScope(x))
    const sold = salesL(lo, hi, cur, inScope)
    const pmNamed = pmA != null && pmRows.every((x) => x.brand)
    brandRows = brandNames.map((nm) => {
      const L = cur.filter((l) => brandOf(l) === nm), Q = L.filter(isInq)
      // Spend by the brand its ad account names; an account naming no brand is shared by inquiry share.
      const sp = named ? curS.filter((x) => x.brand && brandCanon.get(brandKey(x.brand)) === nm).reduce((t, x) => t + x.a, 0) : spT * (cur.filter(isInq).length ? Q.length / cur.filter(isInq).length : 0)
      const nq = pmNamed ? pmRows.filter((x) => x.brand && brandCanon.get(brandKey(x.brand)) === nm).reduce((t, x) => t + x.n, 0) : Q.length
      const paid = pmNamed ? nq : Q.filter((l) => PLATFORM_BY_ID[l.p].paid).length
      const spF = named ? curS.filter((x) => x.brand && brandCanon.get(brandKey(x.brand)) === nm && !x.br).reduce((t, x) => t + x.a, 0) : spTF * (cur.filter(isInq).length ? Q.length / cur.filter(isInq).length : 0)
      const vis = visitsIn(lo, hi, (l) => inScope(l) && brandOf(l) === nm)
      const adVis = visitsIn(lo, hi, (l) => inScope(l) && brandOf(l) === nm && adPlatform(cameBy(l))), adN = pmNamed ? nq : adAsked(Q)
      // The cards' own sales (by purchase date or inquiry date, as picked) and spend (with 8% SST), so the rows add up to them.
      const wn = sold.filter((l) => brandOf(l) === nm)
      const rv = wn.reduce((t, l) => t + l.amt, 0)
      const v: Record<BrandFigure, number> = {
        n: nq, sp: sp * 1.08, cpl: paid ? (spF * 1.08) / paid : 0, vis, vr: adN ? adVis / adN : 0, won: wn.length, rev: rv,
        roas: sp ? rv / (sp * 1.08) : 0, aov: wn.length ? rv / wn.length : 0,
      }
      return { name: nm, n: int(v.n), sp: rm(v.sp), cpl: rm2(v.cpl), vis: int(v.vis), vr: pct(v.vr), won: int(v.won), rev: rm(v.rev), roas: xx(v.roas), aov: rm(v.aov), v }
    })
    // 2990s PJ (2026-12-15, the owner: "改用 ERP"): the orders and sales of the cards above by what was bought, the sheet's to 13 Dec
    // and the ERP's from 14 Dec (delivery is no product); the inquiries are the sheet's throughout.
    if (erpOf[bSel] && D.erp) {
      const rows = D.leads.filter((l) => l.b === bSel && l.product).map((l) => l.product as string)
      const orders = new Map(D.erp.orders.map((o) => ['erp:' + o.id, o]))
      const P = new Map<string, { name: string; n: number; won: number; r: number }>()
      const at = (name: string) => { const k = productKey(name), p = P.get(k) ?? { name, n: 0, won: 0, r: 0 }; P.set(k, p); return p }
      for (const l of cur) if (l.product) at(l.product).n++
      for (const l of sold) {
        const o = orders.get(l.id), b = o ? asSheetProducts(o, rows) : { product: l.product, goods: l.amt }
        if (b.product) { const p = at(b.product); p.won++; p.r += b.goods }
      }
      prodRows = [...P.values()].map((p) => ({ name: p.name, n: int(p.n), won: int(p.won), cv: p.n ? pct(p.won / p.n) : '—', rev: rm(p.r), _r: p.r })).sort((a, b) => b._r - a._r)
    } else {
    const byProd: Record<string, ReportLead[]> = {}
    for (const l of cur) if (l.product) (byProd[l.product] || (byProd[l.product] = [])).push(l)
    prodRows = Object.keys(byProd).map((nm) => {
      const L = byProd[nm], wn = L.filter((l) => l.won), r = wn.reduce((t, l) => t + l.amt, 0)
      return { name: nm, n: int(L.length), won: int(wn.length), cv: pct(L.length ? wn.length / L.length : 0), rev: rm(r), _r: r }
    }).sort((a, b) => b._r - a._r)
    }
    if (prodKind && prodKind.id !== 'all') {
      prodHold = prodRows.slice(0, 12)
      prodRows = prodRows.filter((r) => r.name.split(',').some((p) => prodKind.is(p.trim())))
    }
    prodRows = prodRows.slice(0, 12)
  }
  const lv = BRX_m[lvId]
  const lvChips = [{ id: 'all', ...chip(lvSel === 'all', 'All branches', 'var(--color-neutral-500)') }].concat(lvOutlets.map((o) => ({ id: o.id, ...chip(lvSel === o.id, o.name, o.color) })))
  // Every branch beside the others, whichever one is picked above.
  const lvRows = lvOutlets.map((o) => {
    const at = (x: { b: string; o?: string }) => x.b === lvId && (x.o ?? 'none') === o.id
    const a = lvAgg(D.leads.filter((l) => inW(l, lo, hi) && at(l)), [], repIn(lo, hi, at))
    return { id: o.id, name: o.name, color: o.color, on: lvSel === o.id, n: int(a.n), rr: pct(a.rr), frt: mins(a.frt), frtC: frtCol(a.frt), crr: pct(a.crr), phc: int(a.phc), phr: pct(a.phr), ap: int(a.ap), _n: a.n }
  }).filter((r) => r._n)
  const csNames = isLG ? Array.from(new Set([...(lv?.agents ?? []), ...cur.map((l) => l.agent)])).filter(Boolean) : []
  const csRows = csNames.map((n) => {
    const L = cur.filter((l) => l.agent === n)
    const a = lvAgg(L, [], repIn(lo, hi, (r) => r.agent === n && inScope(r)))
    return { name: n, ini: ini(n), n: int(a.n), frt: mins(a.frt), frtC: frtCol(a.frt), phr: pct(a.phr), ap: int(a.ap), apr: pct(a.apr), showr: pct(a.showr), _a: a.ap, _n: a.n }
  }).filter((r) => r._n).sort((x, y) => y._a - x._a)

  // highlights (monthly report)
  const highlights: { k: string; v: string; note: string }[] = []
  if (isReport) {
    const bs = visBR.map((b) => ({ b, a: brAgg(b.id) })).filter((x) => x.a.n)
    const by = (f: (a: Agg) => number, dir: number) => bs.slice().sort((x, y) => dir * (f(y.a) - f(x.a)))[0]
    const pl = PLATFORMS.filter((p) => p.paid).map((p) => ({ p, a: agg(curA.filter((l) => l.p === p.id), curSA.filter((x) => x.p === p.id), sla, repIn(lo, hi, (r) => r.p === p.id && inAllowed(r))) })).filter((x) => x.a.paid)
    const cheap = pl.slice().sort((x, y) => x.a.cpl - y.a.cpl)[0], best = pl.slice().sort((x, y) => y.a.roas - x.a.roas)[0]
    if (bs.length > 1) {
      const r1 = by((a) => a.roas, 1), f1 = by((a) => a.frt, -1), f2 = by((a) => a.frt, 1)
      highlights.push({ k: 'Highest ROAS', v: r1.b.name + ' · ' + xx(r1.a.roas), note: rmK(r1.a.rev) + ' revenue on ' + rm(r1.a.sp) + ' spend' })
      highlights.push({ k: 'Fastest reply', v: f1.b.name + ' · ' + mins(f1.a.frt), note: pct(f1.a.sla) + ' of leads answered within ' + sla + ' min' })
      highlights.push({ k: 'Slowest reply', v: f2.b.name + ' · ' + mins(f2.a.frt), note: int(f2.a.un) + ' leads never got a reply' })
    }
    if (cheap) highlights.push({ k: 'Lowest CPL platform', v: cheap.p.name + ' · ' + rm2(cheap.a.cpl), note: int(cheap.a.n) + ' leads' })
    if (best) highlights.push({ k: 'Best-returning platform', v: best.p.name + ' · ' + xx(best.a.roas), note: int(best.a.won) + ' deals won' })
    if (R.screens.includes('leadgen')) {
      const LL = D.leads.filter((l) => l.b === lvId && inW(l, lo, hi))
      const la = lvAgg(LL, D.spend.filter((x) => x.b === lvId && inW(x, lo, hi)), repIn(lo, hi, (r) => r.b === lvId))
      highlights.push({ k: 'Lead View appointments', v: int(la.ap) + ' booked · ' + pct(la.showr) + ' showed up', note: rm2(la.cpap) + ' per appointment · ' + rmK(la.rev) + ' won at showrooms' })
    }
    if (agentRows[0] && R.screens.includes('team')) highlights.push({ k: 'Top salesperson', v: agentRows[0].name + ' (' + agentRows[0].branch + ')', note: agentRows[0].won + ' won · ' + agentRows[0].rev })
  }

  // lead tracker
  const q = s.q.trim().toLowerCase()
  const fl0 = cur.filter((l) => (s.platform === 'all' || l.p === s.platform) && (!q || l.name.toLowerCase().includes(q) || l.phone.includes(q) || l.id.toLowerCase().includes(q)))
  const fl = fl0.filter((l) => s.status === 'all' || l.st === s.status)
  const exportRows = screen === 'leads' ? fl : cur
  const stc: Record<string, number> = {}
  for (const l of fl0) stc[l.st] = (stc[l.st] || 0) + 1
  const statusChips = [{ id: 'all' as StatusId | 'all', n: int(fl0.length), ...chip(s.status === 'all', 'All') }]
    .concat((Object.keys(STATUS) as StatusId[]).map((k) => ({ id: k, n: int(stc[k] || 0), ...chip(s.status === k, STATUS[k].label) })))
  const platformOptions = [{ id: 'all' as string, label: 'All platforms' }].concat(PLATFORMS.map((p) => ({ id: p.id as string, label: p.name })))
  const leadRows = fl.slice(0, s.limit).map((l) => {
    const u = l.rep ? null : urgency(NOW, l.t)
    const slow = l.rep && l.frt != null && l.frt > sla
    return {
      id: l.id, name: l.name, phone: l.phone || '—', when: dtstr(l.t), branch: BRX_m[l.b]?.name ?? l.b, color: BRX_m[l.b]?.color ?? 'var(--color-neutral-500)',
      platform: PLATFORM_BY_ID[l.p].name, agent: l.agent || '—',
      frt: l.rep ? mins(l.frt) : u!.t,
      frtBg: l.rep ? (l.frt == null ? 'var(--color-neutral-200)' : slow ? 'var(--bad-tint)' : 'var(--color-accent-2-200)') : u!.bg,
      frtFg: l.rep ? (l.frt == null ? 'var(--color-neutral-700)' : slow ? BAD : 'var(--color-accent-2-800)') : u!.fg,
      cr: !l.rep ? '—' : l.cr ? 'Yes' : 'No', crC: l.cr ? GOOD : MUTE,
      st: STATUS[l.st].label, stBg: STATUS[l.st].bg, stFg: STATUS[l.st].fg, amt: l.won ? rm(l.amt) : '',
    }
  })

  // lead drawer
  let sel: null | {
    id: string; name: string; phone: string; hasPortal: boolean; portal: string; portalUrl: string
    facts: { k: string; v: string; c: string }[]; timeline: { t: string; time: string; note: string; c: string }[]
  } = null
  if (s.sel) {
    const l = D.leads.find((x) => x.id === s.sel && (allowed.includes(x.b)))
    if (l) {
      const bn = BRX_m[l.b]?.name ?? l.b
      const tl = [{ t: 'Inquiry received', time: dtstr(l.t), note: 'via ' + PLATFORM_BY_ID[l.p].name, c: 'var(--color-accent)' }]
      if (l.rep && l.frt != null) tl.push({ t: 'First reply', time: dtstr(l.repAt ?? l.t + l.frt * 60000), note: l.agent + ' · ' + mins(l.frt) + (l.frt > sla ? ' (over SLA)' : ''), c: l.frt > sla ? WARN : GOOD })
      else if (!l.rep) tl.push({ t: 'Waiting for first reply', time: urgency(NOW, l.t).t, note: 'Assigned to ' + (l.agent || 'nobody yet'), c: BAD })
      if (l.cr) tl.push({ t: 'Customer replied', time: l.crAt ? dtstr(l.crAt) : '—', note: 'Conversation active', c: GOOD })
      else if (l.rep && l.frt != null) tl.push({ t: 'No reply from customer', time: '—', note: 'Cold lead · follow-up recommended', c: 'var(--color-neutral-500)' })
      const apTime = l.apAt ? dstr(l.apAt) : '—'
      const apWhere = l.to ? BRX_m[l.to]?.name ?? bn : bn
      if (l.ap) tl.push({ t: 'Appointment booked', time: apTime, note: apWhere, c: 'var(--color-accent-2-500)' })
      if (l.ap && !l.show && isDue(l)) tl.push({ t: 'No show', time: apTime, note: 'Visit missed', c: 'var(--color-neutral-500)' })
      if (l.show) tl.push({ t: 'Showed up', time: apTime, note: apWhere, c: GOOD })
      if (l.won) tl.push({ t: 'Purchased', time: dayDate(l.pd) + ' · ' + (l.d - l.pd) + ' days after inquiry', note: rm(l.amt) + ' · ' + l.agent, c: GOOD })
      if (l.st === 'lost') tl.push({ t: 'Marked lost', time: '—', note: 'No progress after follow-ups', c: 'var(--color-neutral-600)' })
      sel = {
        id: l.id, name: l.name, phone: l.phone || '—', hasPortal: !!l.chatUrl, portal: l.chatUrl ? 'Open chat in ' + (l.chatLabel ?? 'CRM') + ' ↗' : '', portalUrl: l.chatUrl ?? '',
        timeline: tl,
        facts: [
          { k: 'Branch', v: bn, c: INK }, { k: 'Platform', v: PLATFORM_BY_ID[l.p].name, c: INK }, { k: 'Salesperson', v: l.agent || '—', c: INK },
          { k: 'Status', v: STATUS[l.st].label, c: INK },
          { k: 'First reply', v: l.rep ? mins(l.frt) : 'Not yet', c: !l.rep ? BAD : l.frt != null && l.frt > sla ? WARN : GOOD },
          { k: 'Customer replied', v: l.cr ? 'Yes' : 'No', c: l.cr ? GOOD : MUTE },
          { k: 'Appointment', v: l.ap ? (l.show ? 'Showed up' : isDue(l) ? 'No show' : 'Booked') : '—', c: INK },
          { k: 'Amount', v: l.won ? rm(l.amt) : '—', c: INK },
        ],
      }
    }
  }

  // salesperson drawer
  let agent: null | { name: string; ini: string; branch: string; facts: { k: string; v: string }[]; src: { name: string; n: string; o: string; s: string }[]; orders: { date: string; name: string; src: string; amt: string }[] } = null
  if (s.selAgent && ag[s.selAgent]) {
    const L = ag[s.selAgent]
    const [b, ...rest] = s.selAgent.split('|'); const name = rest.join('|')
    const a = agg(L, [], sla, repIn(lo, hi, (r) => r.b === b && r.agent === name && inScope(r))), W = L.filter((l) => l.won)
    const src = PLATFORMS.map((p) => {
      const w = W.filter((l) => l.p === p.id)
      return { name: p.name, n: L.filter((l) => l.p === p.id).length, o: w.length, s: w.reduce((t, l) => t + l.amt, 0) }
    }).filter((x) => x.n).sort((x, y) => y.s - x.s).map((x) => ({ name: x.name, n: int(x.n), o: int(x.o), s: rm(x.s) }))
    agent = {
      name, ini: ini(name), branch: BRX_m[b]?.name ?? b,
      facts: [{ k: 'Leads', v: int(a.n) }, { k: 'Visits', v: int(a.show) }, { k: 'Orders', v: int(a.won) }, { k: 'Conversion', v: pct(a.show ? a.won / a.show : 0) }, { k: 'Total sales', v: rm(a.rev) }, { k: 'AOV', v: rm(a.won ? a.rev / a.won : 0) }],
      src, orders: W.slice(0, 12).map((l) => ({ date: dayDate(l.pd), name: l.name, src: PLATFORM_BY_ID[l.p].name, amt: rm(l.amt) })),
    }
  }

  const loY = yearOf(lo), hiY = yearOf(hi)
  const rangeText = isReport
    ? MONL[mNum] + ' ' + mYear
    : pKey === 'today'
      ? 'Today · ' + dayDate(0) + ' ' + yearOf(0)
      : dayDate(hi) + (hiY !== loY ? ' ' + hiY : '') + ' – ' + dayDate(lo) + ' ' + loY + ' · ' + P + (P === 1 ? ' day' : ' days')
  const bName = bSel === 'all' ? (allowed.length > 1 ? 'All branches' : BRX_m[allowed[0]]?.name ?? '') : BRX_m[bSel]?.name ?? ''
  const cb = BRX_m[bSel]
  // IR / DC's ads (2026-12-16, the owner: "DC & IR 能不能帮我做一个广告成效"): the period's customers by the ad they came from, beside
  // what Meta spent on it. Counted as the cards above, so spend and leads add up to theirs; an ad with neither is left out.
  const isAds = screen === 'branch' && cb?.type === 'Revenue Team' && !!D.ads
  const adName = new Map((D.ads ?? []).map((x) => [x.id, x.name]))
  const adL = new Map<string, ReportLead[]>(), adS = new Map<string, number>()
  if (isAds) {
    for (const l of cur) if (l.ad) adL.set(l.ad, [...(adL.get(l.ad) ?? []), l])
    for (const x of D.ads ?? []) if (x.b === bSel && inW(x, lo, hi)) adS.set(x.id, (adS.get(x.id) ?? 0) + x.a)
  }
  const adRow = (id: string, name: string, l: ReportLead[], sp: number) => {
    const a = agg(l, [], sla)
    return { id, name, url: '/report/ad/' + id, n: int(a.n), sp: rm(sp), cpl: a.n ? rm2(sp / a.n) : '—', rr: pct(a.rr), crr: pct(a.crr), ap: int(a.ap), won: int(a.won), rev: rm(a.rev), roas: xx(sp ? a.rev / sp : 0), _sp: sp, _n: a.n }
  }
  const adRows = [...new Set([...adS.keys(), ...adL.keys()])].map((id) => adRow(id, adName.get(id) ?? 'Ad ' + id, adL.get(id) ?? [], adS.get(id) ?? 0))
    .sort((a, b) => b._sp - a._sp || b._n - a._n)
  const adTotal = adRow('', 'Total', [...adL.values()].flat(), [...adS.values()].reduce((t, x) => t + x, 0))
  const adNote = isAds ? int(adTotal._n) + ' of ' + int(cur.length) + ' leads came from an ad' : ''
  const adWait = isAds && (D.adsMissing ?? []).some((x) => x.b === bSel && x.from >= lo && x.to <= hi)
  const heads: Record<ScreenId, [string, string, string]> = {
    overview: ['All branches', 'Overview', rangeText],
    branch: [cb ? cb.kind : '', cb ? cb.name : '', cb && cb.isNew && cb.addedOn && daysBetween(D.today, cb.addedOn) < 7 ? 'Added ' + dayDate(daysBetween(D.today, cb.addedOn)) + ' ' + cb.addedOn.slice(0, 4) + ' · data starts that day' : rangeText],
    leadgen: ['Lead generation · CS team', 'Lead View', rangeText],
    settings: ['', 'Branch settings', ''],
    erp: ['2990’s Home · from the ERP', '2990 Sales', rangeText],
    leads: [bName, 'Lead tracker', rangeText],
    channels: [bName, 'Channels', rangeText],
    team: [bName, 'Sales team', rangeText],
    report: [bName, 'Monthly report', rangeText + (mIdx === 0 ? ' (month to date)' : '')],
  }
  const head = heads[screen]
  const canSet = R.screens.includes('settings')
  const cp0 = screen === 'branch' ? cb?.portal ?? null : isLG ? lv?.portal ?? null : null
  const isExcel = !!(cp0 && cp0.label === 'Google Sheet')
  const curPortal = isExcel ? null : cp0
  const li = isExcel ? D.imports[bSel] ?? { when: null, error: '', sheet: (cb?.name ?? '') + ' · Sales', rows: 0, matched: 0, walk: 0, issues: 0, sample: [] } : null
  const ov = screen === 'overview'

  return {
    screen, bSel, allowed, P, lo, hi, isReport, isLG, isShow, ov,
    kicker: head[0], title: head[1], subtitle: head[2],
    navItems, periods, branchChips, monthChips,
    showPeriod: !isReport && screen !== 'settings',
    showCustom: pKey === 'custom' && !isReport && screen !== 'settings',
    showMonths: isReport,
    isErp: screen === 'erp',
    // The 2990 Sales screen's days, as the period above picks them.
    from: isoDay(todayMs - hi * DAY), to: isoDay(todayMs - lo * DAY),
    showBranchChips: screen !== 'settings' && screen !== 'erp' && !isLG && !ov && visBR.length > 1,
    showKpis: ov || screen === 'branch' || isReport || isLG,
    showScorecards: ov,
    showTrend: ov || screen === 'branch' || isLG,
    trendTitle: (isLG ? 'Chats per ' : 'Leads per ') + per, trendA: isLG ? 'Chats' : 'Leads', trendB: isLG ? 'Phone captured' : 'Won',
    showBranchTable: isReport && bSel === 'all' && visBR.length > 1, tableTitle: 'Branches this month',
    showHighlights: isReport && highlights.length > 0, highlights,
    showBranchExtras: screen === 'branch', topAgents,
    showPlatforms: screen === 'channels' || screen === 'branch' || isReport || (isLG && platformRows.length > 1),
    showAds: isAds && adRows.length > 0, adRows, adTotal, adNote, adWait,
    showMatrix: screen === 'channels' && bSel === 'all' && visBR.length > 1,
    kpis, kpiCols: Math.ceil(kpis.length / 2), kpiCsv, trend, funnel, branchRows, tot, scorecards, platformRows, matrixHead, matrix,
    agentRows, lvRows, lvChips, showLvChips: isLG && lvOutlets.length > 1, csRows, brandRows, prodRows, prodKinds: prodKinds.map((k) => ({ id: k.id, label: k.label })), prodKind: prodKind?.id ?? 'all', prodHold, showBrands: isShow && brandRows.length > 1,
    showSalesBy: isShow && !byErp, byErp,
    salesByChips: (['purchase', 'inquiry'] as const).map((k) => ({ key: k, label: k === 'purchase' ? 'Purchase date' : 'Inquiry date', title: k === 'purchase' ? 'Sales count on the day the customer bought' : 'Sales count on the day the lead first came in', ...seg(s.salesBy === k) })),
    hasPortal: !!curPortal, portalLabel: curPortal ? 'Open in ' + curPortal.label + ' ↗' : '', portalUrl: curPortal?.url ?? '',
    hasImport: isExcel, impBranch: isExcel ? cb?.name ?? '' : '', sheetUrl: isExcel ? cp0?.sheet ?? '' : '',
    imp: li,
    impNote: li ? (li.when ? 'Last sync ' + li.when + ' · ' + int(li.rows) + ' rows' + (li.issues ? ' · ' + li.issues + ' rows need attention' : '') : 'Not synced yet') : '',
    impWarn: !!li && (li.issues > 0 || !li.when),
    isLeads: screen === 'leads', isTeam: screen === 'team', isSettings: screen === 'settings',
    statusChips, platform: s.platform, platformOptions, leadRows, leadCountText: 'Showing ' + int(Math.min(s.limit, fl.length)) + ' of ' + int(fl.length) + ' leads', hasMore: fl.length > s.limit,
    exportRows, sel, agent,
    canSet, hasPending: canSet && !!D.pending, showPendingBanner: canSet && !!D.pending && ov, pending: D.pending,
    branchName: (id: string) => BRX_m[id]?.name ?? id,
  }
}

export type ReportView = ReturnType<typeof buildView>

/** The lead tracker's CSV (the prototype's `download`). */
export function leadsCsv(rows: ReportLead[], branchName: (id: string) => string): string {
  const head = ['Lead ID', 'Received', 'Customer', 'Phone', 'Branch', 'Platform', 'Salesperson', 'We replied', 'First reply (min)', 'Customer replied', 'Status', 'Amount (RM)']
  const lines = [head.join(',')].concat(rows.map((l) =>
    [l.id, dtstr(l.t), l.name, l.phone, branchName(l.b), PLATFORM_BY_ID[l.p].name, l.agent, l.rep ? 'Yes' : 'No', l.rep && l.frt != null ? String(Math.round(l.frt)) : '', l.cr ? 'Yes' : 'No', STATUS[l.st].label, l.amt ? String(l.amt) : '']
      .map((v) => '"' + String(v).replace(/"/g, '""') + '"').join(','),
  ))
  return '﻿' + lines.join('\n')
}
