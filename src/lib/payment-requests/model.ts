// Staff payment requests (2026-10-29, PR ② of docs/module-spec-payment-requests.md — the claim process the user settled
// with the boss): a claim (pay it back — oneself by default, or who the sender says) or a direct pay to a supplier, what it was for, its receipts, who is
// paid and which pool pays — as the database hands it (`payment_requests_json`), as the Claim page lists it, as the New
// request window builds it, and as Finance's Create PV starts from it. Pure.

import type { CardTone, ChipTone, HubCardItem } from '@/components/finv/Hub'
import type { HrIconName } from '@/components/hrv/icons'
import { rm } from '@/lib/fin-app/page-model'
import { officeDay } from '@/lib/office-time'

export type RequestKind = 'claim' | 'direct_pay'
export type RequestStatus = 'draft' | 'pending_approval' | 'with_finance' | 'rejected' | 'in_pv' | 'paid' | 'cancelled'

/** The private bucket a request's receipts go up into (mig 20261029180000) — the uploader's own folder. */
export const PR_BUCKET = 'payment-request-files'

/** As the database holds them (payment_request_save's own limits), and a file as the voucher's attachments take it. */
export const PR_LIMITS = { items: 30, shares: 10, files: 10, fileBytes: 25 * 1024 * 1024, words: 200 } as const

export interface RequestItem {
  id: string
  description: string
  amount: number
}

export interface RequestShare {
  id: string
  party: 'department' | 'company'
  departmentId: string | null
  departmentName: string | null
  companyId: string | null
  companyName: string | null
  amount: number
  /** Typed as a percent of the total (its amount worked out from it), else null. */
  percent: number | null
  /** A part worked out By headcount: its heads on the Billing Allocator's list, else null. */
  heads: number | null
  /** A department's share is borne by its pool (`dept_pool_<segment>`, Venture's `venture_pool`) — never billed. */
  pool: string | null
  /** The share is Venture's own (Venture Office). */
  venture: boolean
  /** A company's share: Finance's answer — Yes drafts the invoice when the PV is made; null until answered. */
  billBack: boolean | null
  invoiceId: string | null
  invoiceNo: string | null
  invoiceStatus: string | null
}

export interface RequestFile {
  id: string
  kind: 'receipt' | 'supplier_invoice'
  name: string
  contentType: string | null
  size: number | null
  /** Where it lies in the bucket (2026-12-27): opened under the reader's own session, the bucket's policy deciding. */
  path?: string | null
}

/** Whose it is, as Marketing knows a company: its code, its name, its colour. */
export interface AttachedCo { code: string; name: string; dot: string }
/**
 * What a request is for (2026-12-27, Marketing View v2 — mig 20261227070000): a task of Marketing's, or a campaign, as it
 * stands now. Said to whoever reads Marketing, and to whoever sent it.
 */
export interface Attached {
  kind: 'task' | 'campaign'
  id: string
  /** TSK-CAR-2612-014, CMP-CAR-2612-001. */
  code: string
  name: string
  co: AttachedCo | null
  /** Deleted since: it keeps the name it had. */
  gone: boolean
  /** A task's: where it stands, the step it is at and by when; the campaign it is part of. */
  status: string
  step: string
  due: string
  campaign: { id: string; code: string; name: string; co: AttachedCo | null } | null
  /** A campaign's days. */
  from: string
  until: string
}

/** A request as one of its edits kept it (mig 20261227213000). */
export interface RequestSnap {
  kind: RequestKind
  /** The ids say whether it is another one; a name may have been changed by somebody else since. */
  departmentId: string | null
  departmentName: string
  total: number
  payToSalary: boolean
  payeeName: string | null
  payeeBank: string | null
  /** Whole or its last four, as the request's own is for this reader. */
  payeeAccount: string | null
  items: Array<{ description: string; amount: number }>
  /** Each file as it was, one taken off since still there to be opened. */
  files: Array<{ name: string; path: string | null }>
  byHeadcount: boolean
  shares: Array<{ partyId: string | null; who: string; amount: number; percent: number | null }>
  attached: { kind: 'task' | 'campaign'; id: string | null; code: string; name: string } | null
  unattached: boolean
}

/** Edited after it was sent (2026-12-27, the user: "它会显示曾经被 edit 过了"): who, when, what it was and what it became — and
 * whose yes that undid. Its words: ./edits. */
export interface RequestEdit {
  id: string
  at: string
  byName: string
  approvedAt: string | null
  approvedByName: string | null
  /** Another account number — also where both read the same to whoever sees only the last four. */
  accountChanged: boolean
  /** Paid to the same person on HR's list, whatever they are called there now. */
  samePerson?: boolean
  /** Attached to something else — also for whoever is not told to what (it is Marketing's). */
  attachedChanged?: boolean
  was: RequestSnap
  now: RequestSnap
}

export interface PaymentRequest {
  id: string
  /** PRQ-2610-0001 — from its first Submit. */
  requestNo: string | null
  status: RequestStatus
  kind: RequestKind
  /** The reader sent it. */
  mine: boolean
  requesterName: string
  departmentId: string
  departmentName: string
  /** The requester's department's pool, `dept_pool_<segment>`. */
  pool: string | null
  billingMode: string | null
  /** A claim paid into the salary account on the People record. */
  payToSalary: boolean
  payeeName: string | null
  /** A claim's payee on People; none for a name typed, or a supplier. */
  payeeStaffId: string | null
  payeeBank: string | null
  /** Whole for the requester, for whoever is asked to approve it where somebody typed it (2026-12-27: a salary account nobody did), and for a reader with the Bank tick; else `•••• 4821`. */
  payeeAccount: string | null
  description: string
  total: number
  /** Sent By headcount (2026-12-04): Finance splits it by the Billing Allocator's headcount when it makes the PV. */
  byHeadcount: boolean
  /** Which headcount split it — 'current' or 'YYYY-MM' — once the PV is made. */
  hcSource: string | null
  submittedAt: string | null
  createdAt: string
  updatedAt: string
  rejectedStage: 'approval' | 'finance' | null
  rejectedAt: string | null
  rejectReason: string | null
  rejectedByName: string | null
  /** Sent to its department's Claim & approve first (PR ③). */
  needsApproval: boolean
  approvedAt: string | null
  approvedByName: string | null
  /** While it waits for approval: who may approve it (the department's holders but its sender). */
  reviewers: string[] | null
  pvId: string | null
  pvNo: string | null
  pvStatus: string | null
  items: RequestItem[]
  shares: RequestShare[]
  files: RequestFile[]
  // Since 2026-12-27 (mig 20261227070000); Marketing's Claim page draws them.
  /** What it is for: a task or a campaign; null for none, or not asked. */
  attached?: Attached | null
  /** None was chosen: it is for no task and no campaign. */
  unattached?: boolean
  /** Whoever sent it, on People. */
  requesterStaffId?: string | null
  /** The day it was paid, as its voucher says it. */
  paidOn?: string | null
  /** A payment not paid yet whose payee this department paid before, the last time into another account. */
  accountMoved?: boolean
  /** Each time it was edited after it was sent, the first one first. */
  edits?: RequestEdit[]
}

/** What the New request window offers (`payment_request_context`). */
/** One on People, as Pay to lists them: whether HR holds their account, never the account. */
export interface RequestPerson {
  id: string
  name: string
  department: string
  hasSalary: boolean
}

export interface RequestContext {
  name: string
  /** The sender's People record — Pay to's default. */
  staffId: string
  people: RequestPerson[]
  departmentId: string
  departmentName: string
  pool: string | null
  /** The salary account HR holds: its bank and last four — or none on file. */
  salaryAccount: { bank: string; last4: string } | null
  /** Who may bear a share: every other department with a pool, and Venture itself (`venture`). */
  departments: Array<{ id: string; name: string; venture: boolean }>
  companies: Array<{ id: string; name: string }>
  /** Who approves a sent request first (PR ③); null — it goes straight to Finance. */
  reviewers: string[] | null
}

// ── Reading the database's answers ─────────────────────────────────────────

type Raw = Record<string, unknown>
const obj = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {})
const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null)
const n = (v: unknown): number => {
  const x = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN
  return Number.isFinite(x) ? Math.round(x * 100) / 100 : 0
}
const list = (v: unknown): Raw[] => (Array.isArray(v) ? v.map(obj) : [])
/** A list of names as the database hands it — none (null) when it is not a list. */
const names = (v: unknown): string[] | null => (Array.isArray(v) ? v.flatMap((x) => (str(x) ? [str(x)!] : [])) : null)
const STATUSES: readonly RequestStatus[] = ['draft', 'pending_approval', 'with_finance', 'rejected', 'in_pv', 'paid', 'cancelled']

const coOf = (v: unknown): AttachedCo | null => {
  const c = obj(v)
  return str(c.code) ? { code: str(c.code)!, name: str(c.name) ?? str(c.code)!, dot: str(c.dot) ?? '' } : null
}
function attachedOf(v: unknown): Attached | null {
  const a = obj(v)
  if (!str(a.id) || (a.kind !== 'task' && a.kind !== 'campaign')) return null
  const up = obj(a.campaign)
  return {
    kind: a.kind, id: str(a.id)!, code: str(a.code) ?? '', name: str(a.name) ?? '', co: coOf(a.co), gone: a.gone === true,
    status: str(a.status) ?? '', step: str(a.step) ?? '', due: str(a.due) ?? '', from: str(a.from) ?? '', until: str(a.until) ?? '',
    campaign: str(up.id) ? { id: str(up.id)!, code: str(up.code) ?? '', name: str(up.name) ?? '', co: coOf(up.co) } : null,
  }
}

function snapOf(v: unknown): RequestSnap {
  const s = obj(v)
  const a = obj(s.attached)
  return {
    kind: s.kind === 'direct_pay' ? 'direct_pay' : 'claim', departmentId: str(s.departmentId), departmentName: str(s.departmentName) ?? '', total: n(s.total),
    payToSalary: s.payToSalary === true, payeeName: str(s.payeeName), payeeBank: str(s.payeeBank), payeeAccount: str(s.payeeAccount),
    items: list(s.items).map((i) => ({ description: str(i.description) ?? '', amount: n(i.amount) })),
    files: list(s.files).map((f) => ({ name: str(f.name) ?? 'file', path: str(f.path) })),
    byHeadcount: s.byHeadcount === true,
    shares: list(s.shares).map((x) => ({ partyId: str(x.partyId), who: str(x.who) ?? '—', amount: n(x.amount), percent: x.percent == null || x.percent === '' ? null : n(x.percent) })),
    attached: str(a.name) && (a.kind === 'task' || a.kind === 'campaign') ? { kind: a.kind, id: str(a.id), code: str(a.code) ?? '', name: str(a.name)! } : null,
    unattached: s.unattached === true,
  }
}

export function parseRequest(raw: unknown): PaymentRequest | null {
  const r = obj(raw)
  const id = str(r.id)
  const status = STATUSES.find((s) => s === r.status)
  if (!id || !status) return null
  return {
    id,
    requestNo: str(r.requestNo),
    status,
    kind: r.kind === 'direct_pay' ? 'direct_pay' : 'claim',
    mine: r.mine === true,
    requesterName: str(r.requesterName) ?? 'Somebody',
    departmentId: str(r.departmentId) ?? '',
    departmentName: str(r.departmentName) ?? '—',
    pool: str(r.pool),
    billingMode: str(r.billingMode),
    payToSalary: r.payToSalary !== false,
    payeeName: str(r.payeeName),
    payeeStaffId: str(r.payeeStaffId),
    payeeBank: str(r.payeeBank),
    payeeAccount: str(r.payeeAccount),
    description: str(r.description) ?? '',
    total: n(r.total),
    byHeadcount: r.byHeadcount === true,
    hcSource: str(r.hcSource),
    submittedAt: str(r.submittedAt),
    createdAt: str(r.createdAt) ?? '',
    updatedAt: str(r.updatedAt) ?? '',
    rejectedStage: r.rejectedStage === 'approval' || r.rejectedStage === 'finance' ? r.rejectedStage : null,
    rejectedAt: str(r.rejectedAt),
    rejectReason: str(r.rejectReason),
    rejectedByName: str(r.rejectedByName),
    needsApproval: r.needsApproval === true,
    approvedAt: str(r.approvedAt),
    approvedByName: str(r.approvedByName),
    reviewers: names(r.reviewers),
    pvId: str(r.pvId),
    pvNo: str(r.pvNo),
    pvStatus: str(r.pvStatus),
    items: list(r.items).map((i) => ({ id: str(i.id) ?? '', description: str(i.description) ?? '', amount: n(i.amount) })),
    shares: list(r.shares).map((s) => ({
      id: str(s.id) ?? '',
      party: s.party === 'company' ? 'company' : 'department',
      departmentId: str(s.departmentId),
      departmentName: str(s.departmentName),
      companyId: str(s.companyId),
      companyName: str(s.companyName),
      amount: n(s.amount),
      percent: s.percent == null || s.percent === '' ? null : n(s.percent),
      heads: s.heads == null || s.heads === '' ? null : n(s.heads),
      pool: str(s.pool),
      venture: s.venture === true,
      billBack: typeof s.billBack === 'boolean' ? s.billBack : null,
      invoiceId: str(s.invoiceId),
      invoiceNo: str(s.invoiceNo),
      invoiceStatus: str(s.invoiceStatus),
    })),
    files: list(r.files).map((f) => ({
      id: str(f.id) ?? '',
      kind: f.kind === 'supplier_invoice' ? 'supplier_invoice' : 'receipt',
      name: str(f.name) ?? 'file',
      contentType: str(f.contentType),
      size: typeof f.size === 'number' ? f.size : f.size == null ? null : n(f.size),
      path: str(f.path),
    })),
    attached: attachedOf(r.attached),
    unattached: r.unattached === true,
    requesterStaffId: str(r.requesterStaffId),
    paidOn: str(r.paidOn),
    accountMoved: r.accountMoved === true,
    edits: list(r.edits).flatMap((e) => (str(e.id) && str(e.at) ? [{
      id: str(e.id)!, at: str(e.at)!, byName: str(e.byName) ?? 'Somebody', approvedAt: str(e.approvedAt), approvedByName: str(e.approvedByName),
      accountChanged: e.accountChanged === true, attachedChanged: e.attachedChanged === true, samePerson: e.samePerson === true, was: snapOf(e.was), now: snapOf(e.now),
    }] : [])),
  }
}

export function parseRequests(raw: unknown): PaymentRequest[] {
  return (Array.isArray(raw) ? raw : []).map(parseRequest).filter((r): r is PaymentRequest => r !== null)
}

export function parseContext(raw: unknown): RequestContext | null {
  const c = obj(raw)
  const departmentId = str(c.departmentId)
  if (!departmentId) return null
  const acct = obj(c.salaryAccount)
  const named = (v: unknown) => list(v).map((x) => ({ id: str(x.id) ?? '', name: str(x.name) ?? '' })).filter((x) => x.id && x.name)
  return {
    name: str(c.name) ?? '',
    staffId: str(c.staffId) ?? '',
    people: list(c.people)
      .map((p) => ({ id: str(p.id) ?? '', name: str(p.name) ?? '', department: str(p.department) ?? '', hasSalary: p.hasSalary === true }))
      .filter((p) => p.id && p.name),
    departmentId,
    departmentName: str(c.departmentName) ?? '',
    pool: str(c.pool),
    salaryAccount: str(acct.bank) && str(acct.last4) ? { bank: str(acct.bank)!, last4: str(acct.last4)! } : null,
    departments: list(c.departments)
      .map((x) => ({ id: str(x.id) ?? '', name: str(x.name) ?? '', venture: x.venture === true }))
      .filter((x) => x.id && x.name),
    companies: named(c.companies),
    reviewers: names(c.reviewers)?.length ? names(c.reviewers) : null,
  }
}

// ── Words ──────────────────────────────────────────────────────────────────

/** RM 1,234.50 — the hubs' own figure (lib/fin-app/page-model). */
export const rmOf = rm

/** The day it was sent (or made, a draft), the office's. */
export const requestDay = (r: PaymentRequest): string => {
  const at = r.submittedAt ?? r.createdAt
  return at ? officeDay(at).format('YYYY-MM-DD') : ''
}

/** What it was for, in a line: its items' words (the request's description), else the kind. */
export const whatOf = (r: PaymentRequest): string => r.description || (r.kind === 'claim' ? 'Claim' : 'Direct payment')

/** The Marketing task or campaign it was for, in a line (the connector's): its number, its name, whose — and the campaign a task
 * is part of. "none" where that was chosen; null where nobody was asked. */
export function attachedLine(r: PaymentRequest): string | null {
  const a = r.attached
  if (!a) return r.unattached ? 'none' : null
  const own = `${a.kind} ${a.code} ${a.name}${a.co ? ` (${a.co.name})` : ''}${a.gone ? ', deleted since' : ''}`
  return a.campaign ? `${own}, part of campaign ${a.campaign.code} ${a.campaign.name}` : own
}

/** Who is paid: the name on a request, a claim's sender when it names nobody (saved before Pay to was asked). */
export const payeeOf = (r: PaymentRequest): string | null => r.payeeName ?? (r.kind === 'claim' ? r.requesterName : null)

/** Where it is paid: "Salary account · Hong Leong Bank •••• 4821", "Public Bank 3187450210", a supplier's. */
export function intoWords(r: PaymentRequest): string {
  const where = [r.payeeBank, r.payeeAccount].filter(Boolean).join(' ')
  if (r.kind === 'claim') return r.payToSalary ? (where ? `Salary account · ${where}` : 'Salary account') : where || 'Another account'
  return [r.payeeName, where].filter(Boolean).join(' · ') || 'Supplier'
}

/** Who is paid, and where — a claim names its payee only when it is not the one who sent it. */
export function payToWords(r: PaymentRequest): string {
  const into = intoWords(r)
  return r.kind === 'claim' && r.payeeName && r.payeeName !== r.requesterName ? `${r.payeeName} · ${into}` : into
}

/** Which pool pays: the department's, and any split ("Marketing · Dream Crafter RM 100.00"). */
export function whoPaysWords(r: PaymentRequest): string {
  if (r.byHeadcount && r.shares.length === 0) return 'By headcount — Finance splits it'
  if (r.shares.length === 0) return r.departmentName
  const own = ownPart(r)
  return [...(own > 0 ? [r.departmentName] : []), ...r.shares.map((s) => `${shareWho(s)} ${rmOf(s.amount)}`)].join(' · ')
}

/** Who a share is: the company, the department, or Venture. */
export const shareWho = (s: RequestShare): string =>
  (s.party === 'company' ? s.companyName : s.venture ? 'Venture' : s.departmentName) ?? (s.party === 'company' ? 'Company' : 'Department')

/** A share as typed: "30%", else its amount. */
export const shareTyped = (s: RequestShare): string => (s.percent != null ? `${s.percent}% · ${rmOf(s.amount)}` : rmOf(s.amount))

/** What the department's own pool bears: the total, less every share. */
export const ownPart = (r: PaymentRequest): number => Math.round((r.total - r.shares.reduce((t, s) => t + s.amount, 0)) * 100) / 100

/** A share's Bill back, as it stands. */
export function billBackWords(s: RequestShare): string {
  if (s.party === 'department' && s.heads == null) return 'No — borne by its pool'
  if (s.invoiceNo && s.invoiceStatus !== 'voided') return `Yes · ${s.invoiceNo} (${s.invoiceStatus === 'draft' ? 'draft' : s.invoiceStatus ?? 'draft'})`
  if (s.billBack === false) return 'No — the department pays it'
  // Answered in the Create PV window, with the voucher.
  return 'Decided when the PV is made'
}

/** Where it is, for the requester (the Claim page's chip). */
export function whereItIs(r: PaymentRequest): { text: string; tone: ChipTone } {
  switch (r.status) {
    case 'draft':
      return { text: 'Draft', tone: 'def' }
    case 'pending_approval':
      return { text: 'Waiting for approval', tone: 'wait' }
    case 'with_finance':
      return { text: 'With Finance', tone: 'wait' }
    case 'rejected':
      return { text: 'Rejected — fix and send again', tone: 'danger' }
    case 'in_pv':
      return { text: r.pvStatus === 'approved' ? `${r.pvNo ?? 'PV'} approved — to be paid` : `${r.pvNo ?? 'PV'} · waiting for approval`, tone: 'accent' }
    case 'paid':
      return { text: 'Paid', tone: 'ledger' }
    case 'cancelled':
      return { text: 'Cancelled', tone: 'def' }
  }
}

/** "SIA JOSIAH", "SIA JOSIAH or KHO WEI JIE", "A, B or C". */
export function orWords(people: readonly string[]): string {
  if (people.length <= 1) return people[0] ?? ''
  return `${people.slice(0, -1).join(', ')} or ${people[people.length - 1]}`
}

/** Under the chip: who approves it, who approved it, who sent it back (PR ③) — none when nothing more is to say. One that was
 * edited after it was sent says so, wherever it is listed (2026-12-27). */
export function whereItIsNote(r: PaymentRequest): string | null {
  const by = byWhom(r)
  return !r.edits?.length ? by : by ? `${by} · edited` : 'Edited'
}

function byWhom(r: PaymentRequest): string | null {
  if (r.status === 'pending_approval') return r.reviewers?.length ? `${orWords(r.reviewers)} approves it` : 'Waiting for its approver'
  if (r.status === 'rejected') return r.rejectedStage === 'approval' ? `Sent back by ${r.rejectedByName ?? 'the approver'}` : 'Rejected by Finance'
  if ((r.status === 'with_finance' || r.status === 'in_pv' || r.status === 'paid') && r.approvedByName) return `Approved by ${r.approvedByName}`
  return null
}

/** The New request window's last line: who approves it first, or straight to Finance. */
export function routeWords(ctx: Pick<RequestContext, 'reviewers'> | null): string {
  const who = ctx?.reviewers ?? []
  if (who.length === 0) return 'After you submit: it goes straight to Finance.'
  if (who.length === 1) return `After you submit: ${who[0]} approves it first, then it goes to Finance.`
  return `After you submit: ${orWords(who)} approves it first — one approval is enough — then it goes to Finance.`
}

// ── The Claim page ─────────────────────────────────────────────────────────

export type StaffCard = 'all' | 'draft' | 'finance' | 'rejected' | 'paid'
export const STAFF_ALL: StaffCard = 'all'

/** The card a request is under: a draft, with Finance (sent, or in its voucher), rejected, paid. A cancelled one only under All. */
export function staffCardOf(r: PaymentRequest): StaffCard | null {
  if (r.status === 'draft') return 'draft'
  if (r.status === 'with_finance' || r.status === 'pending_approval' || r.status === 'in_pv') return 'finance'
  if (r.status === 'rejected') return 'rejected'
  if (r.status === 'paid') return 'paid'
  return null
}

const sum = (rows: readonly PaymentRequest[]) => Math.round(rows.reduce((t, r) => t + r.total, 0) * 100) / 100
const count = (k: number) => `${k} ${k === 1 ? 'request' : 'requests'}`

/** The cards beside the list: All · Draft · With Finance · Rejected · Paid, each with what it holds. */
export function staffCards(rows: readonly PaymentRequest[]): HubCardItem[] {
  const card = (key: StaffCard, label: string, tone: CardTone, icon: HrIconName): HubCardItem => {
    const of = rowsOfStaffCard(rows, key)
    return { key, label, tone, icon, sub: count(of.length), value: rmOf(sum(of)) }
  }
  return [
    card('all', 'All requests', 'all', 'receipt'),
    card('draft', 'Draft', 'draft', 'doc'),
    card('finance', 'With Finance', 'pending_approval', 'inbox'),
    card('rejected', 'Rejected', 'peach', 'fileAlert'),
    card('paid', 'Paid', 'paid', 'approve'),
  ]
}

export function rowsOfStaffCard(rows: readonly PaymentRequest[], card: string): PaymentRequest[] {
  return card === STAFF_ALL ? [...rows] : rows.filter((r) => staffCardOf(r) === card)
}

/** The total over the cards: what Finance still owes the reader — sent, not yet paid. */
export function staffHero(rows: readonly PaymentRequest[]): { label: string; value: string } {
  const owed = rows.filter((r) => staffCardOf(r) === 'finance')
  return { label: `Waiting to be paid · ${count(owed.length)}`, value: rmOf(sum(owed)) }
}

/** The requester may still change it (a draft, or one Finance sent back) or withdraw it (no voucher yet). */
export const canEdit = (r: PaymentRequest) => r.mine && (r.status === 'draft' || r.status === 'rejected')
export const canCancel = (r: PaymentRequest) =>
  r.mine && !r.pvId && (r.status === 'draft' || r.status === 'pending_approval' || r.status === 'with_finance' || r.status === 'rejected')
/** One that was sent may still be edited by whoever sent it (2026-12-27, the user: "送出的 claim 可以按 edit") — Marketing's page
 * alone: while it waits for its yes, or for Finance, until there is a voucher; never with a share that is billed back already. */
export const mayEdit = (r: PaymentRequest) =>
  r.mine && !r.pvId && (r.status === 'pending_approval' || r.status === 'with_finance') && !r.shares.some((s) => s.invoiceId && s.invoiceStatus !== 'voided')
/** Each as it was read, by its version: a yes, a no and a voucher are for that one, and for no other. */
export const versionsOf = (rows: readonly PaymentRequest[]): Record<string, string> => Object.fromEntries(rows.map((r) => [r.id, r.updatedAt]))

// ── Claim & approve (PR ③) ─────────────────────────────────────────────────

/** A holder's page (`payment_requests_for_approval`): their department's sent requests, who approves them, may they. */
export interface ApprovalRead {
  departmentName: string
  canApprove: boolean
  approvers: Array<{ id: string; name: string }>
  requests: PaymentRequest[]
}

export function parseApproval(raw: unknown): ApprovalRead | null {
  const a = obj(raw)
  const departmentName = str(a.departmentName)
  if (!departmentName) return null
  return {
    departmentName,
    canApprove: a.canApprove === true,
    approvers: list(a.approvers).map((x) => ({ id: str(x.id) ?? '', name: str(x.name) ?? '' })).filter((x) => x.id && x.name),
    requests: parseRequests(a.requests),
  }
}

export type ApproveCard = 'to_approve' | 'department' | 'mine'

/** It waits for the reader's approval: their department's, sent for approval, not their own. */
export const waitsForMe = (r: PaymentRequest) => r.status === 'pending_approval' && !r.mine

/** The cards: To approve · All {department} · Mine (the reader's own, drafts too). */
export function approveCards(read: ApprovalRead, mine: readonly PaymentRequest[]): HubCardItem[] {
  const card = (key: ApproveCard, label: string, tone: CardTone, icon: HrIconName): HubCardItem => {
    const of = rowsOfApproveCard(read, mine, key)
    return { key, label, tone, icon, sub: count(of.length), value: rmOf(sum(of)) }
  }
  return [
    card('to_approve', 'To approve', 'pending_approval', 'approve'),
    card('department', `All ${read.departmentName}`, 'all', 'receipt'),
    card('mine', 'Mine', 'draft', 'doc'),
  ]
}

export function rowsOfApproveCard(read: ApprovalRead, mine: readonly PaymentRequest[], card: string): PaymentRequest[] {
  if (card === 'mine') return [...mine]
  if (card === 'department') return [...read.requests]
  return read.requests.filter(waitsForMe)
}

/** The total over the cards: what waits for the reader. */
export function approveHero(read: ApprovalRead): { label: string; value: string } {
  const waiting = read.requests.filter(waitsForMe)
  return { label: `Waiting for you · ${count(waiting.length)}`, value: rmOf(sum(waiting)) }
}

/** The page's line under its head (the mockup's ②), the reader's fellow approvers named. */
export function approveLede(read: ApprovalRead, me: string): string {
  const others = read.approvers.map((a) => a.name).filter((name) => name !== me)
  const who = others.length ? `you or ${orWords(others)} — one approval is enough` : 'you'
  return `${read.departmentName}’s requests. Your team’s wait here for ${who}. Yours go straight to Finance.`
}

// ── The New request window ─────────────────────────────────────────────────

export interface DraftItem {
  description: string
  amount: string
}

export interface DraftShare {
  /** Venture is a department too (Venture Office) — picked on its own. */
  party: 'department' | 'venture' | 'company' | ''
  /** The department's (Venture Office's) or the company's id. */
  partyId: string
  /** As typed: ringgit, or a percent when the split is by percent. */
  amount: string
}

/** Who bears it: the sender's department, another department whole, split, or by the Billing Allocator's headcount. */
export type BearChoice = 'own' | 'other' | 'split' | 'headcount'

/** What the window holds. Nothing is chosen until it is picked (the user, 2026-10-27: pre-choose nothing). */
export interface RequestDraft {
  kind: RequestKind | null
  /** A claim's Pay to as it reads: null until changed — the one sending it. */
  payToName: string | null
  /** The person on People that name is; none for a name typed. */
  payToStaffId: string | null
  /** A claim: into the salary account HR holds (true), or another this time (false). */
  salary: boolean | null
  /** Another account's, or the supplier's. */
  bank: string
  accountNo: string
  supplier: string
  items: DraftItem[]
  /** Who bears it — nothing picked until it is. */
  bears: BearChoice | null
  /** Another department bearing all of it: its id (Venture Office's for Venture). */
  other: string
  /** A split's shares typed in ringgit or as percents. */
  by: 'amount' | 'percent' | null
  shares: DraftShare[]
}

export const emptyItem = (): DraftItem => ({ description: '', amount: '' })
export const emptyShare = (): DraftShare => ({ party: '', partyId: '', amount: '' })

export function emptyDraft(): RequestDraft {
  return { kind: null, payToName: null, payToStaffId: null, salary: null, bank: '', accountNo: '', supplier: '', items: [emptyItem()], bears: null, other: '', by: null, shares: [] }
}

const amountText = (v: number) => (v > 0 ? v.toFixed(2) : '')

/** A saved request, back in the window to be changed (a draft, or a rejected one being fixed). */
export function draftOf(r: PaymentRequest): RequestDraft {
  const other = r.kind === 'direct_pay' || !r.payToSalary
  const someoneElse = r.kind === 'claim' && r.payeeName !== r.requesterName
  return {
    kind: r.kind,
    payToName: someoneElse ? r.payeeName ?? '' : null,
    payToStaffId: someoneElse ? r.payeeStaffId : null,
    salary: r.kind === 'claim' ? r.payToSalary : null,
    bank: other ? r.payeeBank ?? '' : '',
    accountNo: other ? r.payeeAccount ?? '' : '',
    supplier: r.kind === 'direct_pay' ? r.payeeName ?? '' : '',
    items: r.items.length > 0 ? r.items.map((i) => ({ description: i.description, amount: amountText(i.amount) })) : [emptyItem()],
    ...bearsOf(r),
  }
}

/** A department bearing the whole of it: one department's share, typed in ringgit, the total. */
const wholeShare = (r: PaymentRequest) => {
  const s = r.shares.length === 1 ? r.shares[0] : null
  return s && s.party === 'department' && s.percent == null && r.total > 0 && s.amount === r.total ? s : null
}

function bearsOf(r: PaymentRequest): Pick<RequestDraft, 'bears' | 'other' | 'by' | 'shares'> {
  if (r.byHeadcount) return { bears: 'headcount', other: '', by: null, shares: [] }
  if (r.shares.length === 0) return { bears: r.requestNo || r.items.length > 0 ? 'own' : null, other: '', by: null, shares: [] }
  const whole = wholeShare(r)
  if (whole) return { bears: 'other', other: whole.departmentId ?? '', by: null, shares: [] }
  const byPercent = r.shares.some((s) => s.percent != null)
  return {
    bears: 'split',
    other: '',
    by: byPercent ? 'percent' : 'amount',
    shares: r.shares.map((s) => ({
      party: s.party === 'company' ? 'company' : s.venture ? 'venture' : 'department',
      partyId: (s.party === 'company' ? s.companyId : s.departmentId) ?? '',
      amount: byPercent ? (s.percent != null && s.percent > 0 ? String(s.percent) : '') : amountText(s.amount),
    })),
  }
}

/** A typed amount, as ringgit — NaN when it is not one (12, 12.5, 1,234.50). */
export function amountOf(text: string): number {
  const t = text.replace(/,/g, '').trim()
  if (t === '') return 0
  return /^\d{1,12}(\.\d{1,2})?$/.test(t) ? Number(t) : NaN
}

/** A typed percent — NaN when it is not one up to 100 (30, 33.33). */
export function percentOf(text: string): number {
  const t = text.replace(/%/g, '').trim()
  if (t === '') return 0
  return /^\d{1,3}(\.\d{1,2})?$/.test(t) && Number(t) <= 100 ? Number(t) : NaN
}

const round = (v: number) => Math.round(v * 100) / 100
const ok = (v: number) => (Number.isFinite(v) ? v : 0)

export const draftTotal = (d: RequestDraft) => round(d.items.reduce((t, i) => t + ok(amountOf(i.amount)), 0))

/** A share's ringgit: as typed, or its percent of the total cut down to the sen (as payment_request_save works it out). */
export function shareRinggit(d: RequestDraft, s: DraftShare): number {
  if (d.by !== 'percent') return ok(amountOf(s.amount))
  const cents = Math.round(draftTotal(d) * 100)
  return Math.floor((cents * Math.round(ok(percentOf(s.amount)) * 100)) / 10000) / 100
}

/** What the shares put on others: none, the whole of it, or the split's shares. */
export const draftShared = (d: RequestDraft) =>
  d.bears === 'other' ? draftTotal(d) : d.bears === 'split' ? round(d.shares.reduce((t, s) => t + shareRinggit(d, s), 0)) : 0

/** The split's percents added up. */
export const draftPercent = (d: RequestDraft) => round(d.shares.reduce((t, s) => t + ok(percentOf(s.amount)), 0))

/** A file going up from the window: where it is in the bucket, as payment_request_save files it. */
export interface UploadedFile {
  path: string
  name: string
  contentType: string
  size: number
}

/** What a request is for, as it is saved: null for not chosen yet. */
export type AttachPayload = { kind: 'task' | 'campaign'; id: string } | { kind: 'none' } | null

/** What payment_request_save takes. */
export interface SavePayload {
  kind: RequestKind
  /** Neither staffId nor name: the one sending it. */
  payTo?: { staffId?: string; name?: string } & ({ salary: true } | { salary: false; bank: string; accountNo: string })
  supplier?: { name: string; bank: string; accountNo: string }
  items: Array<{ description: string; amount: string }>
  shares: Array<{ party: 'department' | 'company'; departmentId?: string; companyId?: string; amount: string; percent?: string }>
  /** Split by the Billing Allocator's headcount — Finance's, when it makes the PV; no shares then. */
  byHeadcount?: boolean
  files: UploadedFile[]
  removeFiles: string[]
  // Marketing's Claim page sends these too (2026-12-27); a page that does not leaves what there is.
  /** What it is for. */
  attach?: AttachPayload
  /** A new one's own id, given before it is made: sent again after a lost answer, it is found and not made twice. */
  id?: string
  /** Its `updatedAt` as it was read: changed since, it is refused (PT409). */
  seen?: string
  /** `files` are all it has: any other on the request is taken off. */
  filesAll?: boolean
  /** An edit of one that was sent (2026-12-27): its own id, one press, one edit. With `id`, `seen` and Submit alone. */
  edit?: string
}

const digits = (s: string) => s.replace(/[\s-]/g, '')

export function draftPayload(d: RequestDraft, files: UploadedFile[], removeFiles: string[]): SavePayload | null {
  if (!d.kind) return null
  return {
    kind: d.kind,
    ...(d.kind === 'claim'
      ? {
          payTo: {
            ...(d.payToStaffId ? { staffId: d.payToStaffId } : d.payToName !== null ? { name: d.payToName.trim() } : {}),
            ...(d.salary === false ? { salary: false as const, bank: d.bank.trim(), accountNo: digits(d.accountNo) } : { salary: true as const }),
          },
        }
      : { supplier: { name: d.supplier.trim(), bank: d.bank.trim(), accountNo: digits(d.accountNo) } }),
    items: d.items
      .filter((i) => i.description.trim() || i.amount.trim())
      .map((i) => ({ description: i.description.trim(), amount: i.amount.replace(/,/g, '').trim() })),
    shares:
      d.bears === 'other'
        ? [{ party: 'department' as const, departmentId: d.other, amount: draftTotal(d).toFixed(2) }]
        : d.bears === 'split' && d.by
          ? d.shares
              .filter((s) => s.party || s.partyId || s.amount.trim())
              .map((s) => ({
                party: s.party === 'company' ? ('company' as const) : ('department' as const),
                ...(s.party === 'company' ? { companyId: s.partyId } : { departmentId: s.partyId }),
                ...(d.by === 'percent' ? { amount: '', percent: s.amount.replace(/%/g, '').trim() } : { amount: s.amount.replace(/,/g, '').trim() }),
              }))
          : [],
    ...(d.bears === 'headcount' ? { byHeadcount: true } : {}),
    files,
    removeFiles,
  }
}

/** The person Pay to names on People; the sender until it is changed. */
export function payeePerson(d: RequestDraft, ctx: RequestContext | null): RequestPerson | null {
  const id = d.payToName === null ? ctx?.staffId : d.payToStaffId
  return id ? ctx?.people.find((p) => p.id === id) ?? null : null
}

/**
 * Pay to changed: its name, and the person picked (or a typed name that is exactly someone on People). A person starts
 * again at where to pay them; a typed name has only an account typed, kept while the name is still being typed.
 */
export function payeePatch(d: RequestDraft, name: string, staffId: string, ctx: RequestContext | null): Partial<RequestDraft> {
  const typed = name.trim().toLowerCase()
  const person = ctx?.people.find((p) => p.id === staffId) ?? (typed ? ctx?.people.find((p) => p.name.toLowerCase() === typed) : null) ?? null
  if (person) return { payToName: person.name, payToStaffId: person.id, salary: null, bank: '', accountNo: '' }
  const stillTyping = d.payToName !== null && !d.payToStaffId
  return { payToName: name, payToStaffId: null, salary: false, bank: stillTyping ? d.bank : '', accountNo: stillTyping ? d.accountNo : '' }
}

/** What stops Save as draft — or null. A draft keeps what was typed; only what it is must be picked. */
export function saveProblem(d: RequestDraft): string | null {
  if (!d.kind) return 'Pick what it is first.'
  const bad = [...d.items.map((i) => i.amount), ...(d.bears === 'split' && d.by === 'amount' ? d.shares.map((s) => s.amount) : [])].find((a) => Number.isNaN(amountOf(a)))
  if (bad !== undefined) return `“${bad}” is not an amount — write it like 99.90.`
  const badPct = d.bears === 'split' && d.by === 'percent' ? d.shares.map((s) => s.amount).find((a) => Number.isNaN(percentOf(a))) : undefined
  if (badPct !== undefined) return `“${badPct}” is not a percent — write it like 33.33, up to 100.`
  if (d.items.length > PR_LIMITS.items) return `Up to ${PR_LIMITS.items} items on one request.`
  return null
}

/** What is still missing before it can be sent, as one sentence — or null (the database asks the same again). */
export function submitProblem(d: RequestDraft, files: number, ctx: RequestContext | null): string | null {
  const saving = saveProblem(d)
  if (saving) return saving
  const need: string[] = []
  if (d.kind === 'claim') {
    const person = payeePerson(d, ctx)
    const me = d.payToName === null || (!!ctx?.staffId && d.payToStaffId === ctx.staffId)
    if (d.payToName !== null && !d.payToName.trim()) need.push('who to pay')
    else if (d.salary === null) need.push(me ? 'where to pay you' : 'where to pay them')
    else if (d.salary && me && !ctx?.salaryAccount) return 'HR has no salary account for you — pick “Another account”, or ask HR to add yours.'
    else if (d.salary && !me && !person?.hasSalary) return `HR has no salary account for ${d.payToName} — pick “Another account”, or ask HR to add it.`
  } else if (!d.supplier.trim()) need.push('the supplier’s name')
  const other = d.kind === 'direct_pay' || d.salary === false
  if (other && !d.bank.trim()) need.push('the bank')
  if (other && !/^[0-9A-Za-z]{4,30}$/.test(digits(d.accountNo))) need.push('the account number')
  const items = d.items.filter((i) => i.description.trim() || i.amount.trim())
  if (items.length === 0 || items.some((i) => !i.description.trim() || !(amountOf(i.amount) > 0))) need.push('each item’s words and amount')
  if (files === 0) need.push('the receipts or invoices')
  if (d.bears === null) need.push('who bears it')
  if (d.bears === 'other' && !d.other) need.push('which department bears it')
  if (d.bears === 'split') {
    const pct = d.by === 'percent'
    if (!d.by) need.push('how to split it — by amount or by percent')
    else if (d.shares.length === 0 || d.shares.some((s) => !s.party || !s.partyId || !((pct ? percentOf(s.amount) : amountOf(s.amount)) > 0)))
      need.push(`each share’s who and ${pct ? 'percent' : 'amount'}`)
    else if (pct && draftPercent(d) > 100) return `The shares come to ${draftPercent(d)}% — more than 100%.`
    else if (draftShared(d) > draftTotal(d)) return `The shares come to ${rmOf(draftShared(d))} — more than the ${rmOf(draftTotal(d))} total.`
  }
  if (need.length === 0) return null
  const last = need.pop()!
  return `Add ${need.length ? `${need.join(', ')} and ${last}` : last}.`
}

// ── Files ──────────────────────────────────────────────────────────────────

/** The kinds a voucher's attachments take (payments/actions — PDF, JPG, PNG, Excel, Word, CSV): a request's receipts carry onto its PV. */
const BY_NAME: Readonly<Record<string, string>> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  doc: 'application/msword',
  csv: 'text/csv',
}
export const PR_ACCEPT = '.pdf,.jpg,.jpeg,.png,.xlsx,.xls,.docx,.doc,.csv'

const extOf = (name: string) => (/\.([A-Za-z0-9]{1,5})$/.exec(name)?.[1] ?? '').toLowerCase()

/** The type a file goes up as — by its name, so the voucher it carries onto takes it; null when it cannot. */
export const prContentType = (name: string): string | null => BY_NAME[extOf(name)] ?? null

/** Why a file cannot go up — or null. */
export function prFileRefusal(file: { name: string; size: number }): string | null {
  const name = file.name || 'That file'
  if (!prContentType(file.name)) return `${name}: a PDF, a photo (JPG, PNG), an Excel, a Word or a CSV file.`
  if (file.size < 1) return `${name} is empty.`
  if (file.size > PR_LIMITS.fileBytes) return `${name} is over 25 MB.`
  return null
}

/** Where a file goes in the bucket: the uploader's own folder, a fresh folder each time, a safe name. */
export function prObjectPath(uid: string, name: string, key: string): string {
  const safe = (name || 'file').normalize('NFKD').replace(/[^\w.\-]+/g, '_').replace(/_+/g, '_').replace(/^[_.]+/, '').slice(-80) || 'file'
  return `${uid}/${key}/${safe}`
}

// ── Finance: Create PV from requests ───────────────────────────────────────

/** One payee, into one account: the requests one PV may pay together. */
export const payeeKey = (r: PaymentRequest) => `${(r.payeeName ?? '').trim().toLowerCase()}|${(r.payeeAccount ?? '').replace(/[^0-9A-Za-z•]/g, '')}`

/** The same person's other requests with no PV yet — combined into one PV until Finance makes it ("自动合成认的是我有没有开pv"). */
export function samePayeeOpen(rows: readonly PaymentRequest[], r: PaymentRequest): PaymentRequest[] {
  const key = payeeKey(r)
  return rows.filter((x) => x.status === 'with_finance' && !x.pvId && payeeKey(x) === key)
}

/** A line of the PV a request starts: its item's words, the requester's department's pool, the amount — the category Finance's. */
export interface RequestLine {
  requestId: string
  description: string
  pool: string
  amount: number
}

/**
 * A split of the requests a PV pays, as the Create PV window asks its Bill back? (the user: "我开pv 时就要确定是不是要开单了").
 * One whose invoice is drafted already (a voided one counts as none) is not asked again.
 */
export interface RequestSplit {
  shareId: string
  requestId: string
  requestNo: string
  /** The company or the department it is billed back to. */
  who: string
  amount: number
  /** Its invoice, drafted with an earlier PV of this request — its answer stands. */
  invoiceNo: string | null
}

export interface RequestVoucherStart {
  requestIds: string[]
  payee: string
  /** "Pay into Hong Leong Bank 1234…" under the payee — the account as Finance reads it. */
  payInto: string
  description: string
  lines: RequestLine[]
  notes: string
  /** Each split of the requests, its Bill back? asked in the window. */
  splits: RequestSplit[]
  /** The requests sent By headcount: Finance picks the headcount in the window, each part's Bill back Yes unless said No. */
  headcount: Array<{ requestId: string; requestNo: string; total: number }>
  /** Who pays a split answered No: the requester's department. */
  department: string
  files: Array<{ id: string; name: string; size: number | null }>
  /** The version of each it was filled in from: edited since, it is another amount or another account, and the voucher is refused. */
  seen: Record<string, string>
  /** What they come to. */
  total: number
  /** Those edited after they were sent. */
  edited: Array<{ requestNo: string; edits: RequestEdit[] }>
}

/**
 * A request's lines on its PV: its items under the requester's department's pool — or, when other departments (or
 * Venture) bear shares of it, one line for each bearer under its own pool, the department's line the rest (a company's
 * share stays in it, billed back or not as Finance says).
 */
function requestLines(r: PaymentRequest): RequestLine[] {
  // By headcount: paid from the requester's pool (Finance may change it); its parts are billed back, not borne.
  const borne = r.byHeadcount ? [] : r.shares.filter((s) => s.party === 'department' && s.amount > 0)
  if (borne.length === 0) return r.items.map((i) => ({ requestId: r.id, description: i.description, pool: r.pool ?? '', amount: i.amount }))
  const what = whatOf(r)
  const rest = Math.round((r.total - borne.reduce((t, s) => t + s.amount, 0)) * 100) / 100
  return [
    ...(rest > 0 ? [{ requestId: r.id, description: what.slice(0, 200), pool: r.pool ?? '', amount: rest }] : []),
    ...borne.map((s) => ({ requestId: r.id, description: `${what} · ${shareWho(s)}’s share`.slice(0, 200), pool: s.pool ?? '', amount: s.amount })),
  ]
}

/** What Create PV fills in from the requests (oldest first), every field Finance's to change. */
export function voucherStart(requests: readonly PaymentRequest[]): RequestVoucherStart {
  const rs = [...requests].sort((a, b) => (a.submittedAt ?? '').localeCompare(b.submittedAt ?? '') || a.id.localeCompare(b.id))
  const first = rs[0]
  const nos = rs.map((r) => r.requestNo ?? 'request')
  const where = first ? [first.payeeBank, first.payeeAccount].filter(Boolean).join(' ') : ''
  return {
    requestIds: rs.map((r) => r.id),
    payee: first ? payeeOf(first) ?? '' : '',
    payInto: where ? `Pay into ${where}${first?.kind === 'claim' && first.payToSalary ? ' · salary account' : ''}` : '',
    description: rs.length === 1 ? `${first.kind === 'claim' ? 'Claim' : 'Payment'} · ${whatOf(first)}`.slice(0, 200) : `${rs.length} requests · ${(first?.kind === 'claim' ? payeeOf(first) : first?.requesterName) ?? ''}`.slice(0, 200),
    lines: rs.flatMap(requestLines),
    notes: `From Payment request · ${nos.join(', ')}`.slice(0, 500),
    splits: rs.flatMap((r) =>
      r.shares.filter((s) => s.party === 'company' && !r.byHeadcount).map((s) => ({
        shareId: s.id,
        requestId: r.id,
        requestNo: r.requestNo ?? 'Request',
        who: (s.party === 'company' ? s.companyName : s.departmentName) ?? (s.party === 'company' ? 'Company' : 'Department'),
        amount: s.amount,
        invoiceNo: s.invoiceNo && s.invoiceStatus !== 'voided' ? s.invoiceNo : null,
      })),
    ),
    headcount: rs.filter((r) => r.byHeadcount).map((r) => ({ requestId: r.id, requestNo: r.requestNo ?? 'Request', total: r.total })),
    department: first?.departmentName ?? 'The department',
    files: rs.flatMap((r) => r.files.map((f) => ({ id: f.id, name: f.name, size: f.size }))),
    seen: versionsOf(rs),
    total: Math.round(rs.reduce((t, r) => t + r.total, 0) * 100) / 100,
    edited: rs.flatMap((r) => (r.edits?.length ? [{ requestNo: r.requestNo ?? 'Request', edits: r.edits }] : [])),
  }
}
/** What a window was filled in from, and which version of it: another one is another window. */
export const versionKey = (rows: readonly PaymentRequest[]): string => rows.map((r) => `${r.id}@${r.updatedAt}`).join(',')

/** The splits still to answer: every one but those whose invoice is drafted already. */
export const openSplits = (splits: readonly RequestSplit[]) => splits.filter((s) => !s.invoiceNo)

/**
 * What the voucher's save sends for the splits: each open split's answer, and a Yes one's category — the account the
 * first of its request's lines is booked to on the voucher (empty when none is: the window says so first).
 */
export function billBackAnswers(
  splits: readonly RequestSplit[],
  answers: Readonly<Record<string, boolean>>,
  lines: ReadonlyArray<{ requestId?: string; account: string }>,
): Array<{ share: string; billBack: boolean; category?: string }> {
  return openSplits(splits).flatMap((s) => {
    const yes = answers[s.shareId]
    if (yes === undefined) return []
    return [yes ? { share: s.shareId, billBack: true, category: lines.find((l) => l.requestId === s.requestId && l.account)?.account ?? '' } : { share: s.shareId, billBack: false }]
  })
}

// ── Finance: several at once (PR ④) ────────────────────────────────────────

const waitingForPv = (r: PaymentRequest) => r.status === 'with_finance' && !r.pvId
const bySent = (a: PaymentRequest, b: PaymentRequest) => (a.submittedAt ?? '').localeCompare(b.submittedAt ?? '') || a.id.localeCompare(b.id)

/** The tag after a payee's name while their open requests go into one PV ("2 → 1 PV") — else none. */
export function combineTag(rows: readonly PaymentRequest[], r: PaymentRequest): string | null {
  if (!waitingForPv(r)) return null
  const n = samePayeeOpen(rows, r).length
  return n >= 2 ? `${n} → 1 PV` : null
}

/**
 * The PVs the ticked requests make (Create payments): one a payee — every open request of theirs, the ones not
 * ticked too, until Finance makes the PV ("自动合成认的是我有没有开pv") — or, One PV a person unticked, one a request.
 * Only requests still waiting for a PV; the oldest first.
 */
export function bulkGroups(ticked: readonly PaymentRequest[], all: readonly PaymentRequest[], combine: boolean): PaymentRequest[][] {
  const open = ticked.filter(waitingForPv).sort(bySent)
  if (!combine) return open.map((r) => [r])
  const groups = new Map<string, PaymentRequest[]>()
  for (const r of open) {
    const key = payeeKey(r)
    if (groups.has(key)) continue
    const members = new Map([...samePayeeOpen(all, r), ...open.filter((x) => payeeKey(x) === key)].map((x) => [x.id, x] as const))
    groups.set(key, [...members.values()].sort(bySent))
  }
  return [...groups.values()].sort((a, b) => bySent(a[0], b[0]))
}

// ── By headcount: the parts Finance sees in the Create PV window (2026-12-04) ──

/** A company's or a department's part of a request sent By headcount, on the headcount Finance picked. */
export interface HeadcountPart {
  /** `co:<id>` or `dept:<id>` — what a No is sent as. */
  key: string
  name: string
  /** A department's pool (`dept_pool_<segment>`); none for a company. */
  pool: string | null
  heads: number
  amount: number
}

/** `payment_request_headcount`: the parts, what stays with the pool that pays, and the months with a snapshot. */
export interface HeadcountRead {
  source: string
  totalHeads: number
  lines: HeadcountPart[]
  /** HV's own heads, a company switched off and the sen left over: the paying pool's. */
  stays: number
  months: string[]
}

export function parseHeadcount(raw: unknown): HeadcountRead | null {
  const r = obj(raw)
  const source = str(r.source)
  if (!source) return null
  return {
    source,
    totalHeads: n(r.totalHeads),
    lines: list(r.lines).flatMap((l) => {
      const key = str(l.key)
      return key ? [{ key, name: str(l.name) ?? '—', pool: str(l.pool), heads: n(l.heads), amount: n(l.amount) }] : []
    }),
    stays: n(r.stays),
    months: Array.isArray(r.months) ? r.months.flatMap((m) => (typeof m === 'string' && /^\d{4}-\d{2}$/.test(m) ? [m] : [])) : [],
  }
}

/** What the voucher's save sends for a request sent By headcount: the headcount picked, the parts answered No, its category. */
export interface HeadcountAnswer {
  request: string
  headcount: string
  category: string
  skip: string[]
}

/**
 * Which parts are billed back: every one but those answered No — and a department's part of a payment its own pool
 * makes, which is kept (the database keeps it too).
 */
export const headcountBilled = (lines: readonly HeadcountPart[], skip: readonly string[], payingPool: string) =>
  lines.filter((l) => !skip.includes(l.key) && !(l.pool && l.pool === payingPool))
