// Payments › Payment request, as a list (2026-10-29, PR ① of docs/module-spec-payment-requests.md): what is sent to
// Finance to pay, one row each — HR's payroll funding requests (the Payroll card, for Payroll payouts holders only, as
// their old page) and the members' claims HR approved for payment, under their department. The cards are the hub's
// filters, as Payment voucher's are: All, Payroll, then every department, each with what it holds. Pure.

import type { HrIconName } from '@/components/hrv/icons'
import type { CardTone, ChipTone, HubCardItem } from '@/components/finv/Hub'
import { claimReference, type ClaimQueueRow } from '@/lib/claim-requests'
import type { PayrollRequestLine } from '@/lib/fin-app/payroll-requests-model'
import type { StatutoryPeriod } from '../../payroll-requests/_lib/payroll-read'
import { officeDay } from '@/lib/office-time'
import { plural, rm } from '@/lib/fin-app/page-model'
import { payeeOf, whatOf, whoPaysWords, type PaymentRequest } from '@/lib/payment-requests/model'

// Since PR ② (2026-10-29): the staff's own requests too — a claim or a direct payment from the Claim page, under the
// requester's department, worked here (Bill back?, Reject…, Create PV). Since PR ⑥: the statutory payments HR made for a
// payroll (the old Payroll Requests page's read-only section) — vouchers to see, on a card of their own.
export type RequestSource = 'payroll' | 'claim' | 'request' | 'statutory'
/** With Finance (to fund, or waiting for a voucher), with the Principal (funded, or its voucher raised), or HR's own (a statutory voucher, to see). */
export type RequestStage = 'finance' | 'principal' | 'hr'

export interface PaymentRequestRow {
  /** `payroll:<request>` or `claim:<claim>` — one key for every row the page lists. */
  key: string
  /** The payroll request's id, or the claim's. */
  id: string
  source: RequestSource
  /** The card it is under: `payroll`, or its department's. */
  card: string
  /** Who sent it, and how it came ("HR · funding request", "Revenue Department · approved by HR"). */
  from: string
  fromSub: string
  /** What it is for. */
  what: string
  /** The day it reached Finance (YYYY-MM-DD, the office's): the request, or HR's approval. */
  sent: string
  ref: string
  department: string
  payTo: string
  whoPays: string
  /** Still to fund (a payroll), or the claim — what Finance pays from here. */
  amount: number
  stage: RequestStage
  voucherId: string | null
  voucherNo: string | null
  payroll: PayrollRequestLine | null
  claim: ClaimQueueRow | null
  /** A staff member's request (the Claim page's). */
  request: PaymentRequest | null
  /** A statutory payment's voucher status (draft, pending_approval, paid…). */
  voucherStatus?: string
}

/** A department as its card names it. */
export interface RequestDepartment {
  key: string
  name: string
}

/** The departments a request may come from: every one but the office's own and the directors' (who claim nothing). */
export function requestDepartments(registry: ReadonlyArray<{ id: string; name: string; segmentKey: string | null; isInternal: boolean }>): RequestDepartment[] {
  return registry.filter((d) => !d.isInternal && d.segmentKey !== 'director').map((d) => ({ key: `dept:${d.id}`, name: d.name }))
}

const day = (iso: string | null) => (iso ? officeDay(iso).format('YYYY-MM-DD') : '')

/** A payroll funding request, as a row. */
export function payrollRow(line: PayrollRequestLine, request: { requested_at: string; requested_by_name: string }): PaymentRequestRow {
  const funded = line.remaining <= 0.005
  return {
    key: `payroll:${line.id}`,
    id: line.id,
    source: 'payroll',
    card: 'payroll',
    from: request.requested_by_name || 'HR',
    fromSub: line.isDirector ? 'Director salary · funding request' : 'HR · funding request',
    what: `Payroll · ${line.label}`,
    sent: day(request.requested_at),
    ref: line.sub,
    department: line.isDirector ? 'Director' : 'Payroll',
    payTo: 'Payroll',
    whoPays: plural(line.pools.length, 'department’s pool', 'departments’ pools'),
    amount: funded ? line.amount : line.remaining,
    stage: funded ? 'principal' : 'finance',
    voucherId: null,
    voucherNo: line.pendingPvs[0]?.voucherNo ?? null,
    payroll: line,
    claim: null,
    request: null,
  }
}

const POOL_WORDS: Record<string, string> = { venture_pool: 'Venture pool' }

/** A claim HR approved to be paid by Finance, as a row under its department's card. */
export function claimRow(c: ClaimQueueRow, departments: readonly RequestDepartment[]): PaymentRequestRow {
  const dept = departments.find((d) => d.name === c.department) ?? null
  return {
    key: `claim:${c.claimId}`,
    id: c.claimId,
    source: 'claim',
    card: dept?.key ?? 'other',
    from: c.claimantName,
    fromSub: [c.department, c.claimType === 'benefit' ? `approved by ${c.approvedByName ? `HR (${c.approvedByName})` : 'HR'}` : null].filter(Boolean).join(' · '),
    what: c.description ?? claimReference(c),
    sent: day(c.approvedAt),
    ref: claimReference(c),
    department: c.department ?? '—',
    payTo: `Claim · ${c.claimantName}`,
    whoPays: POOL_WORDS[c.sourcePool ?? ''] ?? (c.sourcePool ? c.sourcePool.replace(/_/g, ' ') : 'Venture pool'),
    amount: c.amount,
    stage: c.voucherId ? 'principal' : 'finance',
    voucherId: c.voucherId,
    voucherNo: c.voucherNo,
    payroll: null,
    claim: c,
    request: null,
  }
}

/** Edited after it was sent (2026-12-27): said beside what it is for, and what it was before in its drawer. */
export const editedTag = (r: PaymentRequestRow): string | null => (r.request?.edits?.length ? 'Edited' : null)

/** A staff member's request (a claim or a direct payment), under its department's card — with Finance, or in its PV. */
export function staffRequestRow(r: PaymentRequest, departments: readonly RequestDepartment[]): PaymentRequestRow {
  const dept = departments.find((d) => d.key === `dept:${r.departmentId}`) ?? null
  return {
    key: `request:${r.id}`,
    id: r.id,
    source: 'request',
    card: dept?.key ?? 'other',
    from: r.requesterName,
    fromSub: [r.departmentName, r.kind === 'claim' ? 'claim' : 'direct payment', ...(r.edits?.length ? ['edited'] : [])].join(' · '),
    what: whatOf(r),
    sent: r.submittedAt ? day(r.submittedAt) : '',
    ref: r.requestNo ?? '',
    department: r.departmentName,
    payTo: [r.kind === 'claim' ? 'Claim' : 'Supplier', payeeOf(r)].filter(Boolean).join(' · '),
    whoPays: whoPaysWords(r),
    amount: r.total,
    stage: r.pvId ? 'principal' : 'finance',
    voucherId: r.pvId,
    voucherNo: r.pvNo,
    payroll: null,
    claim: null,
    request: r,
  }
}

const MONTH = (iso: string) => (iso ? officeDay(iso).format('MMM YYYY') : '')

/** A statutory payment HR made for a payroll (PR ⑥ — the old Payroll Requests page's read-only section): its voucher, to see. */
export function statutoryRow(month: string, pv: StatutoryPeriod['pvs'][number]): PaymentRequestRow {
  return {
    key: `statutory:${pv.id}`,
    id: pv.id,
    source: 'statutory',
    card: 'statutory',
    from: pv.payee_name?.trim() || 'Statutory',
    fromSub: 'HR · statutory payment',
    what: `Statutory · ${MONTH(month)}`.trim(),
    sent: pv.payment_date ?? '',
    ref: pv.voucher_no ?? '',
    department: 'Payroll',
    payTo: 'Statutory',
    whoPays: 'Payroll',
    amount: pv.amount,
    stage: 'hr',
    voucherId: pv.id,
    voucherNo: pv.voucher_no,
    payroll: null,
    claim: null,
    request: null,
    voucherStatus: pv.status,
  }
}

const STAGE_ORDER: Record<RequestStage, number> = { finance: 0, principal: 1, hr: 2 }

/** Oldest first within each stage — what waits for Finance, then what is with the Principal, then HR's statutory vouchers. */
export function sortRequests(rows: readonly PaymentRequestRow[]): PaymentRequestRow[] {
  return [...rows].sort((a, b) => STAGE_ORDER[a.stage] - STAGE_ORDER[b.stage] || a.sent.localeCompare(b.sent) || a.key.localeCompare(b.key))
}

const sum = (rows: readonly PaymentRequestRow[]) => Math.round(rows.reduce((t, r) => t + r.amount, 0) * 100) / 100

export const ALL_CARD = 'all'

/** The requests — every row but a statutory voucher (those are HR's, on their own card). */
const requestsOnly = (rows: readonly PaymentRequestRow[]) => rows.filter((r) => r.source !== 'statutory')

/** The cards: All, Payroll and Statutory (only for an account that sees payroll), every department — and a card for any other. */
export function requestCards(rows: readonly PaymentRequestRow[], departments: readonly RequestDepartment[], seesPayroll: boolean): HubCardItem[] {
  const card = (key: string, label: string, tone: CardTone, icon: HrIconName, of: readonly PaymentRequestRow[], one = 'request', many = 'requests'): HubCardItem => ({
    key,
    tone,
    icon,
    label,
    sub: plural(of.length, one, many),
    value: rm(sum(of)),
  })
  const under = (key: string) => rows.filter((r) => r.card === key)
  const other = under('other')
  const statutory = under('statutory')
  return [
    card(ALL_CARD, 'All requests', 'all', 'doc', requestsOnly(rows)),
    ...(seesPayroll ? [card('payroll', 'Payroll', 'payroll', 'payroll', under('payroll'))] : []),
    // Only when HR made some (as the old page's section), and only for whoever sees payroll.
    ...(seesPayroll && statutory.length > 0 ? [card('statutory', 'Statutory', 'quiet', 'receipt', statutory, 'voucher', 'vouchers')] : []),
    ...departments.map((d) => card(d.key, d.name, 'quiet', 'people', under(d.key))),
    ...(other.length > 0 ? [card('other', 'Other', 'quiet', 'doc', other)] : []),
  ]
}

/** What waits for Finance: a payroll still to fund, a claim or a request with no voucher yet — the hero's, and the sidebar's count. */
export function waitingForFinance(rows: readonly PaymentRequestRow[]): PaymentRequestRow[] {
  return rows.filter((r) => r.stage === 'finance')
}

/** The total over the cards: what waits for Finance. */
export function requestHero(rows: readonly PaymentRequestRow[]): { label: string; value: string } {
  const waiting = waitingForFinance(rows)
  return { label: `Waiting for you · ${plural(waiting.length, 'request', 'requests')}`, value: rm(sum(waiting)) }
}

const STATUTORY_CHIP: Record<string, { text: string; tone: ChipTone }> = {
  draft: { text: 'Draft · HR’s', tone: 'def' },
  pending_approval: { text: 'With the Principal', tone: 'accent' },
  approved: { text: 'Approved · to be paid', tone: 'accent' },
  paid: { text: 'Paid', tone: 'ledger' },
}

/** The status chip. */
export function stageChip(r: PaymentRequestRow): { text: string; tone: ChipTone } {
  if (r.source === 'statutory') return STATUTORY_CHIP[r.voucherStatus ?? ''] ?? { text: r.voucherStatus ?? 'Voucher', tone: 'def' }
  if (r.source === 'payroll') {
    if (r.stage === 'principal') return { text: 'Funded · with the Principal', tone: 'accent' }
    return { text: (r.payroll?.committed ?? 0) > 0.005 ? 'Part funded' : 'To fund', tone: 'wait' }
  }
  // A staff request's voucher may still be Finance's own draft.
  if (r.request?.pvId && r.request.pvStatus === 'draft') return { text: `${r.request.pvNo ?? 'PV'} · draft`, tone: 'accent' }
  if (r.request?.pvId && r.request.pvStatus === 'approved') return { text: 'Approved · to be paid', tone: 'accent' }
  return r.stage === 'principal' ? { text: 'PV with the Principal', tone: 'accent' } : { text: 'Waiting for a PV', tone: 'wait' }
}

// Several at once (PR ④; the phone's too since PR ⑥): a staff request waiting for its PV is ticked; payroll, a Revenue
// claim and a statutory voucher are worked one by one, and a press on their box says why.
export const tickable = (r: PaymentRequestRow) => r.source === 'request' && r.stage === 'finance' && r.request?.status === 'with_finance' && !r.request.pvId
/** A tick is of what was read (2026-12-27): edited since, it is another version, and is ticked no more. */
export const tickedAt = (r: PaymentRequestRow): string => r.request?.updatedAt ?? ''
export const whyNot = (r: PaymentRequestRow) =>
  r.source === 'payroll'
    ? 'Payroll is funded one by one — open it to Generate PV.'
    : r.source === 'claim'
      ? 'A Revenue claim is paid on its own — open it to Create PV.'
      : r.source === 'statutory'
        ? 'A statutory payment is HR’s voucher — open it to see it.'
        : 'Only a request waiting for its PV can be ticked.'

/** The rows a card lists — All, every request (a statutory voucher is on its own card). */
export function rowsOf(rows: readonly PaymentRequestRow[], card: string): PaymentRequestRow[] {
  return card === ALL_CARD ? requestsOnly(rows) : rows.filter((r) => r.card === card)
}
