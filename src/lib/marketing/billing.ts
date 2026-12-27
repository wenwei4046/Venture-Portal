// What a product project owes (②b-2b, mig 20261025121000 — the user's answers 43–48, 50, 51): the manager's amount (a quote,
// typed when it is made); a one-time project is billed the month it is done, a recurring one every month from the month its
// work starts until the manager stops it. And an outside client's billing details, which are Marketing's; a group company
// is billed as Finance keeps it. What is billed each month: bill-book.ts. Pure: the pages draw what this says.

import dayjs from 'dayjs'
import { addressFromParts, addressLines, cleanAddress, isEmptyAddress, sameAddress, type Address } from '@/lib/address/address'

export type BillKind = 'one' | 'recurring'

/** An outside client's billing details, as Marketing keeps them (each null when not given). */
export interface ClientBill {
  name: string | null
  address: Address | null
  phone: string | null
  email: string | null
}

/** A product project's billing, on its page — the manager's (null for anybody else). */
export interface ProjectBill {
  amount: number | null
  from: string | null
  until: string | null
  /** How many months (or the one bill) are confirmed, and the last of them. */
  confirmed: number
  last: string | null
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const strOrNull = (v: unknown) => (typeof v === 'string' && v ? v : null)
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null)
const MONTH_RE = /^\d{4}-\d{2}-01$/
const month = (v: unknown) => (typeof v === 'string' && MONTH_RE.test(v.slice(0, 10)) ? v.slice(0, 10) : null)

export function clientBillFromRow(v: unknown): ClientBill | null {
  if (!isObj(v)) return null
  const address = addressFromParts(v.address)
  return {
    name: strOrNull(v.name),
    address: address && !isEmptyAddress(address) ? address : null,
    phone: strOrNull(v.phone),
    email: strOrNull(v.email),
  }
}

export function projectBillFromRow(v: unknown): ProjectBill | null {
  if (!isObj(v)) return null
  return { amount: num(v.amount), from: month(v.from), until: month(v.until), confirmed: Math.max(0, num(v.confirmed) ?? 0), last: month(v.last) }
}

// ── Months ──────────────────────────────────────────────────────────────────────────────────────────────────

/** '2026-10-01' → '2026-10' (the page's ?m=). */
export const monthKey = (m: string) => m.slice(0, 7)

/** '2026-10-01' → 'Oct 2026'. */
export const monthLabel = (m: string) => dayjs(m).format('MMM YYYY')

/** A month n months on (n < 0: back). */
export const shiftMonth = (m: string, n: number) => dayjs(m).add(n, 'month').format('YYYY-MM-01')

// ── An outside client ───────────────────────────────────────────────────────────────────────────────────────

/** An outside client's billing details as lines: the name, the address, then phone · email. */
export function billPartyLines(b: ClientBill | null): string[] {
  if (!b) return []
  return [b.name ?? '', ...(b.address ? addressLines(b.address) : []), [b.phone, b.email].filter(Boolean).join(' · ')].filter(Boolean)
}

// ── A product project's billing card ─────────────────────────────────────────────────────────────────────────

/** Its card's words: when it is billed, and what was confirmed. */
export function projectBillWords(kind: BillKind, b: ProjectBill, status: string): string {
  if (kind === 'one') {
    if (b.confirmed > 0 && b.last) return `Billed once done · submitted for ${monthLabel(b.last)}`
    return status === 'done' ? 'Done · to submit on Billing' : 'Billed once it is done'
  }
  if (!b.from) return 'Monthly · from the month its work starts'
  if (b.until) return `Stopped · ${monthLabel(b.from)} – ${monthLabel(b.until)}`
  // Paused (②b-2g): billed all the same (answer 51 — paused months too).
  return `Monthly · from ${monthLabel(b.from)}${status === 'paused' ? ' · paused, still billed' : ''}${b.last ? ` · submitted to ${monthLabel(b.last)}` : ''}`
}

/** A recurring project the manager may stop: its work started, not stopped yet, not closed. */
export const canStop = (kind: BillKind, b: ProjectBill | null, status: string) =>
  kind === 'recurring' && !!b?.from && !b.until && (status === 'active' || status === 'paused')

/** A one-time project's amount stays once its billing is confirmed (withdraw it first). */
export const amountLocked = (kind: BillKind, b: ProjectBill | null) => kind === 'one' && (b?.confirmed ?? 0) > 0

// ── An outside client's billing details, as its forms edit them ─────────────────────────────────────────────

/** The form's own copy: words as typed, the address in its parts. */
export interface BillEdit {
  billName: string
  billAddress: Address
  billPhone: string
  billEmail: string
}

const tidy = (v: string) => v.trim().replace(/\s+/g, ' ')
export const EMPTY_ADDR: Address = { line1: '', line2: '', postcode: '', city: '', state: '', country: 'Malaysia' }

export const billEditOf = (b: ClientBill | null): BillEdit => ({
  billName: b?.name ?? '',
  billAddress: b?.address ?? EMPTY_ADDR,
  billPhone: b?.phone ?? '',
  billEmail: b?.email ?? '',
})

export type BillPatch = Partial<{ billName: string | null; billAddress: Address | null; billPhone: string | null; billEmail: string | null }>

/** Only what changed, as mkt_sub_edit takes it (emptied: null). */
export function billPatch(saved: BillEdit, now: BillEdit): BillPatch {
  const out: BillPatch = {}
  for (const k of ['billName', 'billPhone', 'billEmail'] as const) {
    const v = tidy(now[k])
    if (v !== tidy(saved[k])) out[k] = v || null
  }
  if (!sameAddress(now.billAddress, saved.billAddress)) out.billAddress = isEmptyAddress(now.billAddress) ? null : cleanAddress(now.billAddress)
  return out
}

/** The whole of it, for a client being added (mkt_sub_add's p_bill) — null when nothing is given. */
export function billOf(now: BillEdit): { name: string | null; address: Address | null; phone: string | null; email: string | null } | null {
  const b = {
    name: tidy(now.billName) || null,
    address: isEmptyAddress(now.billAddress) ? null : cleanAddress(now.billAddress),
    phone: tidy(now.billPhone) || null,
    email: now.billEmail.trim() || null,
  }
  return b.name || b.address || b.phone || b.email ? b : null
}

const PHONE = /^[+0-9 ()-]*$/
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

/** What mkt_bill_party would refuse, in its words (the address's own refusal is the page's — `addressRefusal`). */
export function billProblems(now: BillEdit): string[] {
  const out: string[] = []
  if (tidy(now.billName).length > 120) out.push('A billing name of at most 120 characters')
  if (!PHONE.test(now.billPhone.trim()) || now.billPhone.trim().length > 40) out.push('A phone number, digits only')
  const email = now.billEmail.trim()
  if (email && (!EMAIL.test(email) || email.length > 200)) out.push('An email address, like name@company.com')
  return out
}
