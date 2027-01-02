// The database's answer (`report_read`) turned into the report's own shapes.
//
// Pure: no clock, no client — `now` is handed in, so the tests pin every day. Each source becomes LEADS and days of
// SPEND (model.ts); what a source cannot say is left as the engine reads "unknown" (a sheet row has no reply time).
//
// The mapping the owner was told (2026-12-10):
//   IR / DC     a CRM customer of the branch's brand. Messenger, an ad or an Instant Form → Facebook; WhatsApp with
//               no ad → WhatsApp. Status: new & unanswered → Needs reply; new & answered, the customer silent → Cold;
//               follow_up → Follow up; appointment → Appointment; won; lost.
//   Lead View   every chat is the Lead View branch's lead; its appointment's showroom (the chat's outlet) is `to`.
//               The same chat is ALSO the showroom's lead (its outlet's branch), so a showroom's funnel starts at
//               its own enquiries; the uploaded sales row that names it (by phone) marks its visit and its sale.
//   Showrooms   an uploaded sales row no chat claims is a lead of its own: its source → the platform.
//   Spend       a Meta account's day under Facebook (Meta does not split Facebook from Instagram), on every branch
//               that lists the account; a brand when the account's name starts with one of the branch's brands.

import { daysBetween, officeDayOf } from './engine'
import type { ErpSales } from './erp-sales'
import { sheetAccount, sheetAdsAccount, type InqRow, type SpendRow } from './spend-merge'
import type {
  PendingBranch, PlatformId, PortalKind, ReportBranch, ReportData, ReportLead, ReportReply, ReportSpend, ReportViewer,
  ScreenId, SheetImport, StatusId, BranchType,
} from './model'

// ── what report_read answers ───────────────────────────────────────────────
export interface RawScope { all: boolean; marketing: boolean; branches: string[] }
export interface RawBranch {
  id: string; name: string; kind: string; type: BranchType; color: string; portal: PortalKind
  crmBrand: string | null; outletIds: string[]; handsTo: string[]; adAccounts: string[]; brands: string[]
  /** Read from its Google Sheet alone (spend-merge SHEET_ONLY), set by the server. */
  sheetOnly?: boolean
  erpBranch: string; sheetUrl: string; isNew: boolean; addedOn: string | null
  syncedAt?: string | null; sheetRows?: number | null; triedAt?: string | null; syncError?: string
}
export interface RawCrm {
  id: string; brand: string | null; channel: string; ad: string; form: string; name: string | null; phone: string | null
  status: string; amount: number | null; agent: string; createdAt: string; repAt: string | null; repBy: string
  crAt: string | null; wonAt: string | null; apAt: string | null; apState: string | null
}
export interface RawLv {
  id: string; channel: string; brandId: string | null; ad: string; name: string | null; phone: string | null
  phoneState: string | null; createdAt: string; outletId: string | null; agent: string; repAt: string | null
  repBy: string; crAt: string | null; appt: string | null; apptAt: string | null; shown: string | null
  cameAt: string | null; closedAt: string | null; sale: number | null; lostAt: string | null
}
export interface RawVisit {
  id: string; outletId: string; visitOn: string; name: string | null; phone: string | null; salesPerson: string | null
  brand: string | null; source: string | null; products: string | null; status: string | null; purchaseOn: string | null
  orderNo: string | null; sales: number | null; contactId: string | null; updatedAt: string | null
}
/** Our replies summed by office day (report_read's `replies`): CRM by brand, Lead View by the chat's outlet. */
export interface RawReplyDay { day: string; p: string; by: string; n: number; m: number }
export interface RawReplyCrm extends RawReplyDay { brand: string | null }
export interface RawReplyLv extends RawReplyDay { outletId: string | null }
export interface RawReport {
  /** IR / DC: each ad's spend a day (live-spend.ts liveAds). */
  ads?: { rows: { a: string; id: string; name: string; day: string; amt: number }[]; missing: { a: string; since: string; until: string }[] }
  scope: RawScope
  branches: RawBranch[]
  outlets: { id: string; name: string }[]
  lvBrands?: { id: string; name: string }[]
  accounts: { id: string; name: string }[]
  spend: SpendRow[]
  crm: RawCrm[]
  lv: RawLv[]
  visits: RawVisit[]
  replies?: { crm: RawReplyCrm[]; lv: RawReplyLv[] }
  /** A showroom sheet's PM a day (live-spend.ts; not from report_read). */
  sheetInq?: InqRow[]
  pending: { erp: string; staff: string[]; detected: string }[]
  myTitle?: string | null
  earliest: string | null
}

/**
 * What Marketing's Performance reads instead (`mkt_perf_outlets`, mig 20261227203000): the same rows of some days, by the same words,
 * without whoever they are of — no name but the salesperson's, no number, no reply, no showroom's sheet.
 */
export interface PerfRows {
  branches: Pick<RawBranch, 'id' | 'name' | 'type' | 'color' | 'crmBrand' | 'outletIds' | 'adAccounts' | 'brands' | 'erpBranch'>[]
  accounts: { id: string; name: string }[]
  spend: SpendRow[]
  crm: (Pick<RawCrm, 'brand' | 'channel' | 'status' | 'createdAt'> & Partial<RawCrm>)[]
  lv: (Pick<RawLv, 'channel' | 'createdAt' | 'outletId'> & Partial<RawLv>)[]
  visits: (Pick<RawVisit, 'outletId' | 'visitOn'> & Partial<RawVisit>)[]
}
const NO_CRM = { id: '', ad: '', form: '', name: null, phone: null, amount: null, agent: '', repAt: null, repBy: '', crAt: null, wonAt: null, apAt: null, apState: null }
const NO_LV = { id: '', brandId: null, ad: '', name: null, phone: null, phoneState: null, agent: '', repAt: null, repBy: '', crAt: null, appt: null, apptAt: null, shown: null, cameAt: null, closedAt: null, sale: null, lostAt: null }
const NO_VISIT = { id: '', name: null, phone: null, salesPerson: null, brand: null, source: null, products: null, status: null, purchaseOn: null, orderNo: null, sales: null, contactId: null, updatedAt: null }
/** Those rows in the report's own shape, so that one set of rules counts both; what they leave out stands empty. */
export const fromPerf = (x: PerfRows): RawReport => ({
  scope: { all: false, marketing: true, branches: x.branches.map((b) => b.id) }, outlets: [], pending: [], earliest: null, accounts: x.accounts, spend: x.spend,
  branches: x.branches.map((b) => ({ ...b, kind: '', portal: 'Lead View', handsTo: [], sheetUrl: '', isNew: false, addedOn: null })),
  crm: x.crm.map((c) => ({ ...NO_CRM, ...c })), lv: x.lv.map((c) => ({ ...NO_LV, ...c })), visits: x.visits.map((v) => ({ ...NO_VISIT, ...v })),
})

export const CRM_CHAT = (id: string) => `/member?page=account&view=crm&chat=${id}`
export const LV_CHAT = (id: string) => `/leads?c=${id}`

const ms = (s: string | null | undefined) => (s ? Date.parse(s) : null)
const minutesBetween = (a: number, b: number) => Math.max(0, Math.round((b - a) / 60000))

/** A sheet row's source → the report's platform. */
export function platformOfSource(source: string | null | undefined): PlatformId {
  switch ((source ?? '').toLowerCase()) {
    case 'facebook': return 'fb'
    case 'instagram': return 'ig'
    case 'xhs': return 'xhs'
    case 'google': return 'gg'
    case 'referral': return 'ref'
    case 'whatsapp': return 'wa'
    case 'tiktok': return 'tt'
    default: return 'walk'
  }
}

/** A CRM customer's platform: an ad, an Instant Form or Messenger is Facebook; WhatsApp with none is WhatsApp. */
export function crmPlatform(c: Pick<RawCrm, 'channel' | 'ad' | 'form'>): PlatformId {
  if (c.channel === 'messenger' || c.ad || c.form) return 'fb'
  return 'wa'
}

export function crmStatus(c: Pick<RawCrm, 'status' | 'repAt' | 'crAt'>): StatusId {
  switch (c.status) {
    case 'won': return 'won'
    case 'lost': return 'lost'
    case 'appointment': return 'appt'
    case 'follow_up': return 'follow'
    default: return !c.repAt ? 'needs' : c.crAt ? 'follow' : 'cold'
  }
}

export function lvStatus(c: Pick<RawLv, 'closedAt' | 'lostAt' | 'apptAt' | 'repAt' | 'crAt'>): StatusId {
  if (c.closedAt) return 'won'
  if (c.lostAt) return 'lost'
  if (c.apptAt) return 'appt'
  if (!c.repAt) return 'needs'
  return c.crAt ? 'follow' : 'cold'
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

/** The branch brand an ad account's name starts with (the longest one), else null. */
export function brandOfAccount(accountName: string, brands: string[]): string | null {
  const a = norm(accountName)
  let best: string | null = null
  for (const b of brands) {
    const key = norm(b).slice(0, 6)
    if (key && a.startsWith(key) && (!best || norm(b).length > norm(best).length)) best = b
  }
  return best
}

export function toReportData(raw: RawReport, now: number): ReportData {
  const today = officeDayOf(now)
  const dayOf = (t: number) => daysBetween(today, officeDayOf(t))
  const accName = new Map(raw.accounts.map((a) => [a.id, a.name]))
  const lvBrand = new Map((raw.lvBrands ?? []).map((b) => [b.id, b.name]))

  const showroomOfOutlet = new Map<string, string>()
  for (const b of raw.branches) if (b.type === 'Showroom') for (const o of b.outletIds) showroomOfOutlet.set(o, b.id)
  const crmBranch = new Map(raw.branches.filter((b) => b.crmBrand).map((b) => [b.crmBrand as string, b.id]))
  const lvBranch = raw.branches.find((b) => b.type === 'Lead generation')?.id ?? null

  const adBranches = (account: string) => raw.branches.filter((b) => b.type === 'Revenue Team' && b.adAccounts.includes(account)).map((b) => b.id)

  const leads: ReportLead[] = []

  for (const c of raw.crm) {
    const b = c.brand ? crmBranch.get(c.brand) : undefined
    const t = ms(c.createdAt)
    if (!b || t == null) continue
    const repAt = ms(c.repAt), crAt = ms(c.crAt), apAt = ms(c.apAt), wonAt = ms(c.wonAt)
    const st = crmStatus(c)
    const won = st === 'won'
    const d = dayOf(t)
    leads.push({
      id: c.id, d, t, b, p: crmPlatform(c), agent: c.agent || c.repBy || '', name: c.name || 'Customer', phone: c.phone ?? '',
      rep: repAt != null, frt: repAt != null ? minutesBetween(t, repAt) : null, repAt, cr: crAt != null, crAt,
      ap: apAt != null || st === 'appt', apAt, apDue: apAt != null && apAt < now,
      show: c.apState === 'attended' || (won && apAt != null), won, amt: won ? Number(c.amount ?? 0) : 0, st,
      phc: !!c.phone, pd: won && wonAt != null ? dayOf(wonAt) : d, ...(c.ad ? { ad: c.ad } : {}),
      chatUrl: CRM_CHAT(c.id), chatLabel: b === 'DC' ? 'Open in DC CRM' : 'Open in IR CRM',
    })
  }

  // The uploaded rows a chat claims, by that chat and the showroom the customer came to. A visit counts where the
  // customer came (2026-12-11, the owner: "另外两项也一起修"): a chat from another outlet's ad whose customer came here
  // is this showroom's visit, an own row below — not the chat's showroom's.
  const visitOf = new Map<string, RawVisit>()
  for (const v of raw.visits) {
    const at = showroomOfOutlet.get(v.outletId)
    const k = v.contactId && at ? v.contactId + '@' + at : null
    if (k && !visitOf.has(k)) visitOf.set(k, v)
  }
  // Booked from one showroom's chat and logged at another (2027-01-02): the chat says they came, the visit says where.
  const logged = new Set(raw.visits.map((v) => v.contactId))
  const chatShowroom = new Map(raw.lv.map((c) => [c.id, c.outletId ? showroomOfOutlet.get(c.outletId) ?? null : null]))

  for (const c of raw.lv) {
    const t = ms(c.createdAt)
    if (t == null) continue
    const repAt = ms(c.repAt), crAt = ms(c.crAt), apAt = ms(c.apptAt), came = ms(c.cameAt), closed = ms(c.closedAt)
    const d = dayOf(t)
    const st = lvStatus(c)
    const showroom = c.outletId ? showroomOfOutlet.get(c.outletId) ?? null : null
    const base: Omit<ReportLead, 'id' | 'b'> = {
      d, t, p: c.channel === 'instagram' ? 'ig' : c.channel === 'whatsapp' && !c.ad ? 'wa' : 'fb', agent: c.agent || c.repBy || '', name: c.name || 'Customer',
      phone: c.phone ?? '', rep: repAt != null, frt: repAt != null ? minutesBetween(t, repAt) : null, repAt,
      cr: crAt != null, crAt, ap: apAt != null, apAt, apDue: apAt != null && apAt < now, show: came != null,
      won: closed != null, amt: closed != null ? Number(c.sale ?? 0) : 0, st,
      phc: !!c.phone || c.phoneState === 'detected' || c.phoneState === 'confirmed',
      pd: closed != null ? dayOf(closed) : d, brand: c.brandId ? lvBrand.get(c.brandId) ?? null : null,
      chatUrl: LV_CHAT(c.id), chatLabel: 'Open in Lead View',
    }
    if (lvBranch) leads.push({ ...base, id: c.id, b: lvBranch, to: base.ap ? showroom : null, ...(c.outletId ? { o: c.outletId } : {}) })
    if (showroom) {
      const v = visitOf.get(c.id + '@' + showroom)
      const sold = v?.status === 'close_sales'
      leads.push({
        ...base, id: `${c.id}@${showroom}`, b: showroom,
        ...(v ? { vd: daysBetween(today, v.visitOn), src: platformOfSource(v.source) } : came != null ? { vd: dayOf(came) } : {}),
        show: !!v || (base.show && !logged.has(c.id)),
        won: base.won || sold,
        amt: sold ? Number(v?.sales ?? 0) : base.amt,
        pd: sold && v?.purchaseOn ? daysBetween(today, v.purchaseOn) : base.pd,
        st: sold ? 'won' : v?.status === 'not_buying' ? 'lost' : base.st,
        agent: v?.salesPerson || base.agent,
        product: v?.products ?? null,
        brand: v?.brand || base.brand,
      })
    }
  }

  // The uploaded rows no chat (of the chats read) of THIS showroom claims: a showroom's own lead.
  for (const v of raw.visits) {
    const b = showroomOfOutlet.get(v.outletId)
    if (!b) continue
    // The chat's row above took its customer's first row; a second order by the same customer is a row of its own, as the
    // sheet counts it (2026-12-13: an order was missing) — never a second inquiry.
    const again = !!v.contactId && chatShowroom.get(v.contactId) === b
    if (again && visitOf.get(v.contactId + '@' + b) === v) continue
    const d = daysBetween(today, v.visitOn)
    const sold = v.status === 'close_sales'
    const p = platformOfSource(v.source)
    leads.push({
      id: v.id, d, t: Date.parse(v.visitOn + 'T02:00:00Z'), b, p,
      // Facebook / Instagram: the showroom's Lead View chats already count that inquiry (no phone to match it by).
      ...(p === 'fb' || p === 'ig' || again ? { inq: false as const } : {}), vd: d, agent: v.salesPerson ?? '',
      name: v.name || 'Walk-in', phone: v.phone ?? '', rep: false, frt: null, cr: false, ap: false, show: true,
      won: sold, amt: sold ? Number(v.sales ?? 0) : 0, st: sold ? 'won' : v.status === 'not_buying' ? 'lost' : 'follow',
      phc: !!v.phone, pd: sold && v.purchaseOn ? daysBetween(today, v.purchaseOn) : d,
      brand: v.brand, product: v.products, chatUrl: null, chatLabel: null,
    })
  }

  // Our replies, on the branch each chat is read under: a CRM brand's branch; Lead View's, and its outlet's showroom too.
  const plat = (p: string): PlatformId => (p === 'ig' ? 'ig' : p === 'wa' ? 'wa' : 'fb')
  const replies: ReportReply[] = []
  for (const r of raw.replies?.crm ?? []) {
    const b = r.brand ? crmBranch.get(r.brand) : undefined
    if (b) replies.push({ d: daysBetween(today, r.day), b, p: plat(r.p), agent: r.by, n: Number(r.n), m: Number(r.m) })
  }
  for (const r of raw.replies?.lv ?? []) {
    const x = { d: daysBetween(today, r.day), p: plat(r.p), agent: r.by, n: Number(r.n), m: Number(r.m) }
    if (lvBranch) replies.push({ ...x, b: lvBranch, ...(r.outletId ? { o: r.outletId } : {}) })
    const showroom = r.outletId ? showroomOfOutlet.get(r.outletId) : undefined
    if (showroom) replies.push({ ...x, b: showroom })
  }

  const spend: ReportSpend[] = []
  for (const s of raw.spend) {
    for (const b of raw.branches) {
      // A showroom sheet's branding (live-spend.ts) is kept under its branch: sheet:<branch>.
      if (!b.adAccounts.includes(s.a) && s.a !== sheetAccount(b.id) && s.a !== sheetAdsAccount(b.id)) continue
      spend.push({ d: daysBetween(today, s.day), b: b.id, p: 'fb', a: Number(s.amt), brand: brandOfAccount(s.brand ?? accName.get(s.a) ?? '', b.brands), ...(s.a === sheetAccount(b.id) ? { br: true as const } : {}), ...(s.sh ? { sh: true as const } : {}) })
    }
  }

  const branches: ReportBranch[] = raw.branches.map((b) => {
    const agents = Array.from(new Set(leads.filter((l) => l.b === b.id).map((l) => l.agent).filter(Boolean))).sort()
    return {
      id: b.id, name: b.name, kind: b.kind, type: b.type, color: b.color,
      leadgen: b.type === 'Lead generation' || undefined,
      handsTo: b.handsTo.length ? b.handsTo : undefined,
      agents, erp: b.erpBranch, acc: b.adAccounts.map((a) => accName.get(a) ?? a),
      portal: {
        label: b.portal,
        url: b.portal === 'Lead View' ? '/leads' : b.portal === 'Google Sheet' ? b.sheetUrl || undefined : '/member?page=account&view=crm',
        sheet: b.sheetUrl || undefined,
      },
      outlets: b.type === 'Showroom' ? raw.outlets.filter((o) => b.outletIds.includes(o.id)) : undefined,
      brands: b.brands.length ? b.brands : undefined, isNew: b.isNew || undefined, addedOn: b.addedOn,
      sheetOnly: b.sheetOnly || undefined,
    }
  })

  const imports: Record<string, SheetImport> = {}
  for (const b of raw.branches.filter((x) => x.type === 'Showroom')) {
    const rows = raw.visits.filter((v) => b.outletIds.includes(v.outletId))
    if (!rows.length && !b.syncedAt && !b.syncError) continue
    const last = b.syncedAt ?? rows.reduce<string | null>((m, v) => (v.updatedAt && (!m || v.updatedAt > m) ? v.updatedAt : m), null)
    const issues = rows.filter((v) => !v.phone || (v.status === 'close_sales' && !v.sales))
    const ok = rows.filter((v) => !issues.includes(v))
    const sample = [...issues, ...ok].slice(0, 8).map((v) => {
      const bad = !v.phone ? 'No phone' : v.status === 'close_sales' && !v.sales ? 'No amount' : null
      return {
        date: v.visitOn, name: v.name ?? '', phone: v.phone ?? '', sp: v.salesPerson ?? '',
        amt: v.sales ? 'RM ' + Math.round(Number(v.sales)).toLocaleString('en-US') : '—',
        match: bad ?? (v.contactId ? 'Matched chat' : 'Walk-in'),
        tone: (bad ? 'bad' : v.contactId ? 'ok' : 'warn') as 'ok' | 'warn' | 'bad',
      }
    })
    imports[b.id] = {
      when: last, error: b.syncError ?? '', sheet: b.name + ' · Sales', rows: rows.length, matched: rows.filter((v) => v.contactId).length,
      walk: rows.filter((v) => !v.contactId).length, issues: issues.length, sample,
    }
  }

  const p = raw.pending[0]
  const pending: PendingBranch | null = p
    ? { erp: p.erp, staff: p.staff, detected: p.detected, accounts: raw.accounts.map((a) => ({ id: a.id, n: a.name, sug: norm(a.name).includes(norm(p.erp).slice(0, 5)) })) }
    : null

  return {
    now, today, earliest: raw.earliest && raw.earliest < today ? raw.earliest : today,
    leads, spend, ...(raw.replies ? { replies } : {}),
    ...(raw.sheetInq?.length ? { sheetInq: raw.sheetInq.map((x) => {
      const brand = x.a || x.brand ? brandOfAccount(x.brand ?? accName.get(x.a ?? '') ?? '', raw.branches.find((b) => b.id === x.b)?.brands ?? []) : null
      return { d: daysBetween(today, x.day), b: x.b, n: Number(x.n), ...(brand ? { brand } : {}), ...(x.sh ? { sh: true as const } : {}) }
    }) } : {}),
    ...(lvBranch ? { lvOutlets: raw.outlets.map((o) => ({ id: o.id, name: o.name, color: raw.branches.find((b) => b.id === showroomOfOutlet.get(o.id))?.color ?? 'var(--color-neutral-500)' })) } : {}),
    ...(raw.ads ? {
      ads: raw.ads.rows.flatMap((x) => adBranches(x.a).map((b) => ({ d: daysBetween(today, x.day), b, id: x.id, name: x.name, a: x.amt }))),
      adsMissing: raw.ads.missing.flatMap((x) => adBranches(x.a).map((b) => ({ b, from: daysBetween(today, x.since), to: daysBetween(today, x.until) }))),
    } : {}),
    branches, pending, imports, notes: [],
  }
}

const ALL_SCREENS: ScreenId[] = ['overview', 'branch', 'leadgen', 'leads', 'channels', 'team', 'report', 'settings']
const MARKETING_SCREENS: ScreenId[] = ['overview', 'leadgen', 'channels', 'branch', 'leads', 'report']
const MANAGER_SCREENS: ScreenId[] = ['branch', 'leads', 'channels', 'team', 'report']

/** The report with 2990's Home's ERP orders, the calendar reaching back to the first of them. */
export function withErp(D: ReportData, erp: ErpSales | null): ReportData {
  if (!erp) return D
  return { ...D, erp, earliest: erp.orders.reduce((m, o) => (o.day < m ? o.day : m), D.earliest) }
}

/** Who is looking, from the database's scope: every branch, Marketing's, or a branch manager's own. */
export function viewerFrom(scope: RawScope, who: { name: string; title: string }, erp = false): ReportViewer {
  const plus = (s: ScreenId[]): ScreenId[] => (erp ? s.flatMap((x): ScreenId[] => (x === 'report' ? ['erp', x] : [x])) : s)
  if (scope.all) return { ...who, scope: null, screens: plus(ALL_SCREENS), canEditSheets: true }
  if (scope.marketing) return { ...who, scope: null, screens: plus(MARKETING_SCREENS), canEditSheets: false }
  return { ...who, scope: scope.branches, screens: MANAGER_SCREENS, canEditSheets: false }
}
