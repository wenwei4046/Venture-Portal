// The Sales & Marketing Report's data, as every source hands it in.
//
// The report reads four places (CRM for IR and DC, Lead View, the showrooms'
// the showrooms' Google Sheets, the ad accounts) and turns each into the same two
// shapes — a LEAD and a day of SPEND — so the screens and every formula work
// the same whichever branch a lead came from. The design handoff
// (`.design/sales-marketing-report/README.md`) names the formulas; `engine.ts`
// keeps them exactly as the prototype computes them.

import type { ErpSales } from './erp-sales'

export type ScreenId = 'overview' | 'branch' | 'leadgen' | 'leads' | 'channels' | 'team' | 'report' | 'erp' | 'settings'
export type PeriodKey = 'today' | '7' | '30' | '90' | 'custom'
export type StatusId = 'needs' | 'cold' | 'follow' | 'appt' | 'won' | 'lost'
export type PlatformId = 'fb' | 'ig' | 'tt' | 'gg' | 'xhs' | 'wa' | 'web' | 'walk' | 'ref' | 'lv'
export type BranchType = 'Showroom' | 'Revenue Team' | 'Lead generation'
export type PortalKind = 'IR CRM' | 'DC CRM' | 'Google Sheet' | 'Lead View'

export interface Platform {
  id: PlatformId
  name: string
  /** A paid platform's leads are what its spend is divided by (CPL). */
  paid: boolean
}

/** The platforms in the prototype's order (Channels, the matrix, the chips). */
export const PLATFORMS: readonly Platform[] = [
  { id: 'fb', name: 'Facebook', paid: true },
  { id: 'ig', name: 'Instagram', paid: true },
  { id: 'tt', name: 'TikTok', paid: true },
  { id: 'gg', name: 'Google Ads', paid: true },
  { id: 'xhs', name: 'Xiaohongshu', paid: true },
  { id: 'wa', name: 'WhatsApp', paid: false },
  { id: 'web', name: 'Website form', paid: false },
  { id: 'walk', name: 'Walk-in', paid: false },
  { id: 'ref', name: 'Referral', paid: false },
  { id: 'lv', name: 'Lead View handover', paid: false },
]

export const PLATFORM_BY_ID: Readonly<Record<PlatformId, Platform>> = Object.fromEntries(
  PLATFORMS.map((p) => [p.id, p]),
) as Record<PlatformId, Platform>

export const STATUS: Readonly<Record<StatusId, { label: string; bg: string; fg: string }>> = {
  needs: { label: 'Needs reply', bg: 'var(--bad-tint)', fg: 'var(--bad)' },
  cold: { label: 'Cold', bg: 'var(--color-neutral-200)', fg: 'var(--color-neutral-700)' },
  follow: { label: 'Follow up', bg: 'var(--color-accent-100)', fg: 'var(--color-accent-700)' },
  appt: { label: 'Appointment', bg: 'var(--color-accent-2-200)', fg: 'var(--color-accent-2-800)' },
  won: { label: 'Won', bg: 'var(--good)', fg: 'var(--on-dark)' },
  lost: { label: 'Lost', bg: 'var(--color-neutral-300)', fg: 'var(--color-neutral-800)' },
}

export const SCREEN_LABEL: Readonly<Record<ScreenId, string>> = {
  overview: 'Overview',
  branch: 'Branch',
  leads: 'Lead tracker',
  channels: 'Channels',
  team: 'Sales team',
  report: 'Monthly report',
  erp: '2990 Sales',
  settings: 'Branch settings',
  leadgen: 'Lead View',
}

/** One lead, whichever source it came from. Times are epoch ms; days are counted back from the office's today. */
export interface ReportLead {
  id: string
  /** The office day it came in, as days before today (0 = today). */
  d: number
  /** When it came in. */
  t: number
  /** The branch it belongs to (a report branch id). */
  b: string
  p: PlatformId
  agent: string
  name: string
  phone: string
  /** We replied. */
  rep: boolean
  /** Minutes from inquiry to our first reply; null when we never did or the source has no chat (a sheet row). */
  frt: number | null
  /** When we first replied. */
  repAt?: number | null
  /** The customer replied after our first reply. */
  cr: boolean
  crAt?: number | null
  /** An appointment was booked. */
  ap: boolean
  apAt?: number | null
  /** The appointment is in the past (its show / no-show is known). */
  apDue?: boolean
  show: boolean
  won: boolean
  amt: number
  st: StatusId
  /** Lead View: a phone number was captured. */
  phc: boolean
  /** Lead View: the branch (outlet) the chat belongs to; absent while it has none. */
  o?: string
  /** Lead View: the showroom the appointment was handed to. */
  to?: string | null
  /** A handover from Lead View (its sales count at the showroom but never in its ROAS). */
  from?: 'LV'
  /** The office day it was bought, as days before today (= d when it was not bought). */
  pd: number
  /** Showroom sheets: the brand and product the row names. */
  brand?: string | null
  product?: string | null
  /** IR / DC: the ad the customer came from (Meta's ad id). */
  ad?: string
  /** Where to open its chat (CRM or Lead View), when it has one. */
  chatUrl?: string | null
  chatLabel?: string | null
  /**
   * false: a visit, not an inquiry (2026-12-10, the owner: inquiries = every Lead View chat + the sheet's visitors from
   * anywhere but Facebook). A sheet row saying Facebook that no chat's phone matches most likely IS one of the chats
   * (Messenger rarely gives a phone), so it counts as a visit and an order but not as an inquiry a second time.
   */
  inq?: false
  /** Showrooms: the office day it visited, as days before today (the sheet's Visit date, or when the chat's customer came). */
  vd?: number
  /** Showrooms: the Source whoever served them wrote, of a visit whose phone is a chat's: `p` is then the chat's platform. */
  src?: PlatformId
}
/**
 * What the visit rate counts as ads: Facebook and Instagram, and none of the others, whose inquiries nobody counts (2027-01-01, the
 * owner: "visit rate = 广告来的 visit ÷ 广告的 inquiries"). A visit goes by its own Source, never by the chat it is matched to.
 */
export const adPlatform = (p: PlatformId) => p === 'fb' || p === 'ig'
export const cameBy = (l: Pick<ReportLead, 'p' | 'src'>): PlatformId => l.src ?? l.p

/** Whether a lead counts as an inquiry (see ReportLead.inq). */
/** Showrooms whose page has the Phone captured card (2026-12-15, the owner, "抓成功拿到电话号码的数量": Carress Kelana Jaya, then "2990 也要"). */
export const PHONE_CARD: ReadonlySet<string> = new Set(['CKJ', 'PJ'])
export const isInq = (l: Pick<ReportLead, 'inq'>) => l.inq !== false

/** One day of ad spend on one platform for one branch (and brand, where the account names one). */
/**
 * Our replies made on an office day, summed (the CRM Insight's Avg. reply — 2026-12-10, the owner: "B 改成和 CRM 一样"):
 * every customer message → our next reply that was not automatic, old customers' included. `m` = the waits in minutes,
 * summed, over `n` replies; the report's Avg reply is Σm ÷ Σn of the ones its view reads.
 */
export interface ReportReply {
  d: number
  b: string
  p: PlatformId
  /** Lead View: the chat's branch (outlet). */
  o?: string
  /** Who replied. */
  agent: string
  n: number
  m: number
}

export interface ReportSpend {
  d: number
  b: string
  p: PlatformId
  a: number
  brand?: string | null
  /** Branding spend (a showroom sheet's Branding Ad Spend), left out of the CPL (2026-12-10, the owner: "改成只用 Lead funnel"). */
  br?: true
  /** From the showroom's sheet, not Meta. */
  sh?: true
}

export interface ReportPortal {
  label: PortalKind
  /** Where "Open in …" goes. */
  url?: string
  /** A showroom's Google Sheet link. */
  sheet?: string
}

export interface ReportBranch {
  id: string
  name: string
  kind: string
  type: BranchType
  color: string
  /** Lead generation (Lead View): not a sales branch, never in sales totals. */
  leadgen?: boolean
  /** Lead generation: the showrooms it books visits for. */
  handsTo?: string[]
  agents: string[]
  erp: string
  acc: string[]
  portal: ReportPortal
  /** A showroom's Lead View outlets (its Google Sheet's rows go to them). */
  outlets?: { id: string; name: string }[]
  /** Read from its Google Sheet alone (spend-merge SHEET_ONLY): its inquiries are the sheet's PM even when that is 0. */
  sheetOnly?: boolean
  /** Brands sold at a showroom (By brand shows when there are two or more). */
  brands?: string[]
  /** Set up from the ERP's pending list: data starts on this office day. */
  isNew?: boolean
  addedOn?: string | null
}

export interface PendingBranch {
  erp: string
  staff: string[]
  detected: string
  accounts: { id: string; n: string; sug: boolean }[]
}

/** A showroom's last Google Sheet sync (the rows its sheet gave Lead View's showroom visits; see sales-sheet.ts). */
export interface SheetImport {
  /** The last good read (or, before the first, the latest row kept). */
  when: string | null
  /** Why the last read failed (the sheet not shared, gone …); empty when it worked. */
  error: string
  sheet: string
  rows: number
  matched: number
  walk: number
  issues: number
  /** Problem rows first, then a few matched ones. */
  sample: { date: string; name: string; phone: string; sp: string; amt: string; match: string; tone: 'ok' | 'warn' | 'bad' }[]
}

export interface ReportData {
  /** The office's now, epoch ms. */
  now: number
  /** The office's today, YYYY-MM-DD. */
  today: string
  /** The earliest office day any source has data for (the custom calendar's min). */
  earliest: string
  leads: ReportLead[]
  spend: ReportSpend[]
  /** Optional: data read before replies were sent has none, and the Avg reply falls back to each lead's first reply. */
  replies?: ReportReply[]
  /**
   * A showroom's inquiries a day from its own sheet's PM column (2026-12-10, the owner: "那先照着sheet" — Lead View gets no
   * Instagram messages yet). Where a showroom has them they are its Online inquiry; d = days before today.
   */
  sheetInq?: { d: number; b: string; n: number; brand?: string; /** the sheet's PM, not Meta's */ sh?: true }[]
  branches: ReportBranch[]
  /** IR / DC: each ad's spend a day (d = days before today). */
  ads?: { d: number; b: string; id: string; name: string; a: number }[]
  /** The days Meta has not given for a branch's ads yet (from > to: both days before today). */
  adsMissing?: { b: string; from: number; to: number }[]
  /** Lead View's own branches (its outlets), the report's colour where one is a showroom's. */
  lvOutlets?: { id: string; name: string; color: string }[]
  pending: PendingBranch | null
  imports: Record<string, SheetImport>
  /** 2990's Home's ERP orders (the 2990 Sales screen); absent for a viewer who may not see them. */
  erp?: ErpSales
  /** Which sources could not be read — said on the page, never hidden. */
  notes: string[]
}

export interface ReportViewer {
  name: string
  title: string
  /** The branches this viewer may see; null = every branch. */
  scope: string[] | null
  screens: ScreenId[]
  /** May change a showroom's sheet link / sync its Google Sheet. */
  canEditSheets: boolean
}

export interface ReportState {
  screen: ScreenId | null
  branch: string
  /** The Lead View screen: one of its branches (an outlet), 'none' = chats with no branch yet. */
  lvOutlet: string
  period: PeriodKey
  cFrom: string
  cTo: string
  salesBy: 'purchase' | 'inquiry'
  /** Monthly report: 0 = this month, 1 = last month … 5. */
  month: number
  platform: PlatformId | 'all'
  /** Products on a showroom's page: the kind picked (PRODUCT_KINDS). */
  prodKind: ProductKind
  status: StatusId | 'all'
  q: string
  limit: number
  sel: string | null
  selAgent: string | null
}

export const DEFAULT_STATE: ReportState = {
  screen: null,
  branch: 'all',
  lvOutlet: 'all',
  period: '7',
  cFrom: '',
  cTo: '',
  salesBy: 'purchase',
  month: 0,
  platform: 'all',
  prodKind: 'all',
  status: 'all',
  q: '',
  limit: 30,
  sel: null,
  selAgent: null,
}

/**
 * A showroom's Products by kind (2026-12-16, the owner), from the product's name as its sheet writes it. A row of several
 * products is under each of their kinds.
 *  - Carress Kelana Jaya, "1. mattress, 2. 2990s 3. bedframe": "[Mattress] H1401F", "[2990's] Sofa - Kabbin", "Bedframe";
 *    then "Carress 也加一个 Sofa 分类": its own "[Sofa] AM 9023" (a 2990's sofa stays under 2990s).
 *  - 2990s PJ, "2990 的product 也帮我分类": "[2990's] Sofa - Kabbin", "[Happi Sleep] Mattress - …", the ERP's "Dining set";
 *    Others is what is none of them (the sheet's "Other", an accessory sold).
 */
export type ProductKind = 'all' | 'mattress' | '2990' | 'bedframe' | 'sofa' | 'dining' | 'other'
export interface ProductKindOption { id: ProductKind; label: string; is: (product: string) => boolean }
const PJ_KINDS: ProductKindOption[] = [
  { id: 'sofa', label: 'Sofa', is: (p) => /^\[[^\]]*\] *sofa\b/i.test(p) },
  { id: 'mattress', label: 'Mattress', is: (p) => /^\[[^\]]*\] *mattress\b/i.test(p) },
  { id: 'bedframe', label: 'Bedframe', is: (p) => /^\[[^\]]*\] *bed ?frame\b/i.test(p) },
  { id: 'dining', label: 'Dining', is: (p) => /^\[[^\]]*\] *dining\b/i.test(p) },
]
export const PRODUCT_KINDS: Readonly<Record<string, readonly ProductKindOption[]>> = {
  CKJ: [
    { id: 'all', label: 'All products', is: () => true },
    { id: 'mattress', label: 'Mattress', is: (p) => /^\[mattress\]/i.test(p) },
    { id: '2990', label: '2990s', is: (p) => /^\[2990/.test(p) },
    { id: 'bedframe', label: 'Bedframe', is: (p) => /^\[?bed ?frame/i.test(p) },
    { id: 'sofa', label: 'Sofa', is: (p) => /^\[sofa\]/i.test(p) },
  ],
  PJ: [
    { id: 'all', label: 'All products', is: () => true },
    ...PJ_KINDS,
    { id: 'other', label: 'Others', is: (p) => !PJ_KINDS.some((k) => k.is(p)) },
  ],
}

/** The first reply SLA, minutes (the prototype's `slaMinutes`). */
export const SLA_MINUTES = 15

/** Branch settings › Set up branch: the prototype's TYPES, PORTAL_OPTS and SWATCH, in its order. */
export const BRANCH_TYPES: readonly BranchType[] = ['Showroom', 'Revenue Team', 'Lead generation']
export const PORTAL_OPTIONS: readonly PortalKind[] = ['IR CRM', 'DC CRM', 'Google Sheet', 'Lead View']
export const BRANCH_SWATCHES: readonly string[] = ['#2f6b3f', '#8bb04a', '#ffc23d', '#e07a3f', '#7a5230', '#3a7ca5', '#b5446e']
