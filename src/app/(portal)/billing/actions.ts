'use server'

import type { Database } from '@/lib/supabase/database.types'

import { directorInvoiceDescription, directorInvoicePlan } from '@/lib/director-invoice-plan'
import { revalidatePath } from 'next/cache'
import { AR_PARENT, resolveArGlCode } from '@/lib/ar-accounts'
import { headerAccounts } from '@/lib/postable-accounts'
import { redirect } from 'next/navigation'
import dayjs from 'dayjs'
import { createClient } from '@/lib/supabase/server'
import { requireActionOn, requirePermission } from '@/lib/auth'
import { assertPeriodOpen } from '@/lib/period-lock'
import { officeTime, officeToday } from '@/lib/office-time'
import { postJournalEntry } from '@/lib/journal'
import { adjustPool } from '@/lib/voucher-paid-helpers'
import { validateConsolidation, poolAttributions, segmentForBillingMode, lineAttributions, receiptShares, type SegmentAttribution } from '@/lib/invoice-settlement'
import { deptNameToSegment, fallbackRevenueGlCode, invoiceJeDate } from '@/lib/billing'
import { payerExpenseSplits, type NatureSplit } from '@/lib/inter-billing-nature'
import { INVOICE_BILLING_MODE_TO_POOL } from '@/lib/cfo-reports'
import { extraDeptNameToSegment, primedModeToPool, primedModeToSegment, primeDeptRegistryFromDb } from '@/lib/dept-registry'
import {
  buildConsolidatedInvoiceLines,
  periodShortLabel,
  PAYROLL_SEGMENT_LABEL,
  componentsTotal,
  type DeptComponentGroup,
  type PayrollSegment,
} from '@/lib/staff-allocation'
import {
  componentOfLine,
  computeBillingDeltas,
  type CompanyBillingDelta,
  type PayrollBillingDeltas,
  type ShouldBillRow,
  type BilledRow,
} from '@/lib/payroll-billing-delta'
import type { User } from '@/types'
import type { Address } from '@/lib/address/address'
import { partyAddress } from '@/lib/address/address-form'
import { MALAYSIA_DATA } from '@/lib/address/malaysia-data'

/** The six parts of a typed party's address as a form sent them (JSON), or null. */
const partsSent = (v: FormDataEntryValue | null): unknown => {
  if (typeof v !== 'string' || !v) return null
  try {
    return JSON.parse(v)
  } catch {
    return null
  }
}

// Payer-side inter-billing splits BY NATURE (user 2026-07-24): the paying
// dept's expense JE debits what the charge actually was — rent share → 9094,
// utilities share → 9091, payroll share → 9030 — instead of one lumped 905x.
// The dept's 905x stays as the FALLBACK for uncategorised lines only.
// Sum must equal the invoice total or we fail loud (asymmetric JE otherwise).
async function interBillingNatureSplits(
  supabase: Awaited<ReturnType<typeof createClient>>,
  invoiceId: string,
  invoiceTotal: number,
  fallbackCode: string,
): Promise<NatureSplit[]> {
  const [{ data: hdr }, { data: ilines }] = await Promise.all([
    supabase.from('invoices').select('category_code').eq('id', invoiceId).maybeSingle(),
    supabase.from('invoice_lines').select('category_code, amount').eq('invoice_id', invoiceId),
  ])
  const headerCategory = (hdr?.category_code as string | null) ?? null
  const cats = [
    ...new Set(
      [...(ilines ?? []).map((l) => l.category_code as string | null), headerCategory].filter(
        (c): c is string => !!c,
      ),
    ),
  ]
  const { data: coa } = cats.length
    ? await supabase.from('chart_of_accounts').select('code, type').in('code', cats)
    : { data: [] }
  const typeMap = new Map((coa ?? []).map((c) => [c.code as string, c.type as string]))
  const splits = payerExpenseSplits(
    (ilines ?? []).map((l) => ({ category_code: (l.category_code as string | null) ?? null, amount: Number(l.amount) })),
    invoiceTotal,
    headerCategory,
    (code) => typeMap.get(code),
    fallbackCode,
  )
  const sum = Math.round(splits.reduce((s, x) => s + x.amount, 0) * 100) / 100
  if (Math.abs(sum - invoiceTotal) > 0.005) {
    throw new Error(
      `Inter-billing nature split RM ${sum.toFixed(2)} does not match invoice total RM ${invoiceTotal.toFixed(2)}`,
    )
  }
  return splits
}

// Mig 200/P1-6a: invoice billing_mode → revenue GL code mapping.
// 2026-06-11: fallback now lives in lib/billing.ts (fallbackRevenueGlCode) —
// the four *_attribution modes are salary recharges and default to 5050
// Salary Income; everything else stays on 5011 Service Revenue — Subs.
function revenueGlCode(billingMode: string | null): string {
  return fallbackRevenueGlCode(billingMode)
}

// Note: invoices.category_code (added by mig 230) keeps its column name; only
// payment_voucher_sources.category_code was renamed by mig 238. Values stored
// here are chart_of_accounts.code post-unified-COA — the COA IS the GL now,
// so we trust whatever account the user picked as the credit side. Typical
// uses:
//   - revenue (5000-series)  → ordinary service billing
//   - other_income (9000)    → expense-recovery invoices
//   - receivable (3050-3071) → "bill-back / pay-on-behalf" — clearing the
//                              receivable originally booked when HV paid on
//                              someone's behalf
// Previously this function would silently force a non-revenue pick back to
// 5000, which mis-credited the GL on bill-back invoices.
async function resolveRevenueGlCode(
  supabase: Awaited<ReturnType<typeof createClient>>,
  categoryCode: string | null,
  billingMode: string | null,
): Promise<string> {
  if (categoryCode) {
    const { data: acct } = await supabase
      .from('chart_of_accounts')
      .select('code')
      .eq('code', categoryCode)
      .eq('is_active', true)
      .maybeSingle()
    if (acct?.code) return acct.code
  }
  return revenueGlCode(billingMode)
}

export interface GenerateInvoicesResult {
  generated: number
  skipped: number
  errors: string[]
  period: string
  mode_counts: Record<string, number>
}

// ─── Create one-off invoice (Finance, Stage 4) ─────────────────────────────
//
// Full-featured sibling of createOpexInvoice, used by the Create Invoice
// button on the billing page. Accepts the richer metadata Finance needs on
// an actual invoice (invoice_date, due_date, description, reference_no) on
// top of the existing company/period/amount/billing_mode fields.

const CREATE_INVOICE_MODES = [
  'hr_attribution',
  'finance_attribution',
  'director_office_attribution',
  'director_attribution',
  'marketing_project',
  'venture_attribution',
] as const

export type CreateInvoiceMode = (typeof CREATE_INVOICE_MODES)[number]

// A billing mode is valid if it is a built-in OR a provisioned department's
// own '<segment>_attribution' (dept registry, 2026-08-24). The registry maps
// live in a module store that page renders prime as a side effect — a server
// action on a cold instance sees it EMPTY, so prime from the DB here before
// consulting it (user 2026-09-15: editing a revenue_department_attribution
// draft threw "Unsupported billing mode"; only createManualInvoice had the
// registry fallback, and even that one relied on a warm instance).
async function assertBillingModeSupported(
  supabase: Awaited<ReturnType<typeof createClient>>,
  mode: string,
): Promise<void> {
  if (CREATE_INVOICE_MODES.includes(mode as CreateInvoiceMode)) return
  if (!(mode in primedModeToSegment())) await primeDeptRegistryFromDb(supabase)
  if (!(mode in primedModeToSegment())) {
    throw new Error(`Unsupported billing mode: ${mode}`)
  }
}

export type BillableToKind = 'subsidiary' | 'director' | 'dept_pool' | 'freetext'

export async function createManualInvoice(formData: FormData): Promise<{ invoice_no: string }> {
  const user = await requireActionOn('/invoices/[id]', 'billing', 'create')
  const supabase = await createClient()

  // Item 5: 4-way billable target. Subsidiary still uses the existing
  // company_id column; director/dept_pool/freetext use the new columns
  // added in mig 225.
  const billableToType = (String(formData.get('billable_to_type') ?? 'subsidiary')) as BillableToKind
  const companyId = String(formData.get('company_id') ?? '')
  const billableDeptId = String(formData.get('billable_to_department_id') ?? '')
  const billableFreetext = String(formData.get('billable_to_freetext_name') ?? '').trim()
  // Someone else's address, phone and email, as the multi-line invoice keeps
  // them (2026-10-14: Create invoice's dialog asks them for any party it names).
  const contact = (key: string) =>
    billableToType === 'freetext' ? String(formData.get(key) ?? '').trim() || null : null

  const rawPeriod = String(formData.get('period_month') ?? '')
  const rawMode = String(formData.get('billing_mode') ?? '')
  const rawAmount = String(formData.get('amount') ?? '')
  const invoiceDate = String(formData.get('invoice_date') ?? '').trim() || null
  const dueDate = String(formData.get('due_date') ?? '').trim() || null
  const description = String(formData.get('description') ?? '').trim() || null
  const referenceNo = String(formData.get('reference_no') ?? '').trim() || null
  const categoryCode = String(formData.get('category_code') ?? '').trim() || null

  if (!['subsidiary', 'director', 'dept_pool', 'freetext'].includes(billableToType)) {
    throw new Error(`Unsupported billable_to_type: ${billableToType}`)
  }
  if (billableToType === 'subsidiary' && !companyId) {
    throw new Error('Subsidiary is required')
  }
  if (billableToType === 'director' && !billableFreetext) {
    throw new Error('Director name is required')
  }
  if (billableToType === 'dept_pool' && !billableDeptId) {
    throw new Error('Department is required')
  }
  if (billableToType === 'freetext' && !billableFreetext) {
    throw new Error('Billable party name is required')
  }
  // A typed party's address in its six parts — State → City → Postcode one place on Malaysia's list (2026-10-20) —
  // checked before a number is minted; its one line put together from them.
  const freetextAddress =
    billableToType === 'freetext'
      ? partyAddress(formData.get('billable_to_freetext_address'), partsSent(formData.get('billable_to_freetext_address_parts')), MALAYSIA_DATA)
      : { line: null, parts: null }
  if (!rawPeriod) throw new Error('Period is required')
  await assertBillingModeSupported(supabase, rawMode)
  const billingMode = rawMode as CreateInvoiceMode

  const amount = Number(rawAmount)
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Amount must be a positive number')
  }

  const period = dayjs(rawPeriod).startOf('month').format('YYYY-MM-DD')
  await assertPeriodOpen(supabase, period)

  // P0-2: mint invoice_no via RPC so it holds the hv_invoice_no advisory lock.
  // Prevents collisions with concurrent generate_invoices_from_request calls.
  const { data: invoiceNo, error: mintErr } = await supabase.rpc('mint_invoice_no', {
    p_period: period,
  })
  if (mintErr || !invoiceNo) {
    throw new Error(`Failed to mint invoice number: ${mintErr?.message ?? 'unknown'}`)
  }

  const { error } = await supabase.from('invoices').insert({
    invoice_no: invoiceNo,
    period_month: period,
    billing_mode: billingMode,
    category_code: categoryCode,
    base_amount: amount,
    total_amount: amount,
    status: 'draft',
    invoice_date: invoiceDate,
    due_date: dueDate,
    description,
    reference_no: referenceNo,
    created_by: user.id,
    billable_to_type: billableToType,
    company_id: billableToType === 'subsidiary' ? companyId : null,
    billable_to_department_id: billableToType === 'dept_pool' ? billableDeptId : null,
    billable_to_freetext_name:
      billableToType === 'director' || billableToType === 'freetext' ? billableFreetext : null,
    billable_to_freetext_address: freetextAddress.line,
    billable_to_freetext_address_parts: freetextAddress.parts,
    billable_to_freetext_phone: contact('billable_to_freetext_phone'),
    billable_to_freetext_email: contact('billable_to_freetext_email'),
  })

  if (error) throw new Error(`Failed to create invoice: ${error.message}`)

  revalidatePath('/billing')
  revalidatePath('/statements')
  return { invoice_no: invoiceNo as string }
}

// ─── Create multi-line invoice (Finance) ────────────────────────────────────
//
// One invoice with N line items: same bill-to + billing_mode for all lines,
// but each line has its own description, amount, and category_code.
// invoices.total_amount = SUM(lines.amount). Per-line categories feed the
// approve/issue JE (per-line Cr) so P&L attribution stays correct even when
// items hit different account codes.

export interface InvoiceLineInput {
  description: string
  amount: number
  categoryCode: string
  /** The department pool this line's money goes back to (its gl_segment); absent = the invoice's billing mode. The
   *  Billing Allocator's Pool choice (2026-12-02) — issue and receipt split the invoice per line segment. */
  segment?: string | null
}

// ─── Copy an existing invoice into a new DRAFT for the current month ──────────
// Monthly billing repeats with small tweaks, so let Finance duplicate a prior
// invoice (header + line items + who-to-bill + mode) as a fresh draft, then
// edit the amount / description via the inline Edit modal before issuing.
// It answers the draft it made (2026-10-15, the Finance revamp v2 — an
// invoice's full page opens the copy; it used to send the reader to /billing).
export async function copyInvoice(formData: FormData): Promise<{ id: string; no: string }> {
  const user = await requireActionOn('/invoices/[id]', 'billing', 'create')
  const supabase = await createClient()

  const sourceId = (formData.get('invoice_id') as string) ?? ''
  if (!sourceId) throw new Error('Invoice id is required')

  const { data: src, error: srcErr } = await supabase
    .from('invoices')
    .select('billing_mode, billable_to_type, company_id, billable_to_department_id, billable_to_freetext_name, billable_to_freetext_address, billable_to_freetext_address_parts, billable_to_freetext_phone, billable_to_freetext_email, category_code, base_amount, total_amount, description, reference_no')
    .eq('id', sourceId)
    .single()
  if (srcErr || !src) throw new Error('Source invoice not found')

  // New draft lands in the CURRENT billing month (copy last month → bill this).
  const period = officeTime().startOf('month').format('YYYY-MM-DD')
  await assertPeriodOpen(supabase, period)

  const { data: invoiceNo, error: mintErr } = await supabase.rpc('mint_invoice_no', { p_period: period })
  if (mintErr || !invoiceNo) {
    throw new Error(`Failed to mint invoice number: ${mintErr?.message ?? 'unknown'}`)
  }

  const { data: created, error: invErr } = await supabase
    .from('invoices')
    .insert({
      invoice_no: invoiceNo as string,
      period_month: period,
      billing_mode: src.billing_mode,
      category_code: src.category_code,
      base_amount: src.base_amount,
      total_amount: src.total_amount,
      status: 'draft',
      invoice_date: officeToday(),
      due_date: null,
      description: src.description,
      reference_no: src.reference_no,
      created_by: user.id,
      billable_to_type: src.billable_to_type,
      company_id: src.company_id,
      billable_to_department_id: src.billable_to_department_id,
      billable_to_freetext_name: src.billable_to_freetext_name,
      billable_to_freetext_address: src.billable_to_freetext_address,
      billable_to_freetext_address_parts: src.billable_to_freetext_address_parts,
      billable_to_freetext_phone: src.billable_to_freetext_phone,
      billable_to_freetext_email: src.billable_to_freetext_email,
    })
    .select('id')
    .single()
  if (invErr || !created) throw new Error(`Failed to copy invoice: ${invErr?.message ?? 'unknown'}`)

  // Copy line items if the source is a multi-line invoice.
  const { data: lines } = await supabase
    .from('invoice_lines')
    .select('line_no, description, amount, category_code')
    .eq('invoice_id', sourceId)
    .order('line_no')
  if (lines && lines.length > 0) {
    const { error: linesErr } = await supabase.from('invoice_lines').insert(
      lines.map((l) => ({
        invoice_id: created.id,
        line_no: l.line_no,
        description: l.description,
        amount: l.amount,
        category_code: l.category_code,
      })),
    )
    if (linesErr) {
      await supabase.from('invoices').delete().eq('id', created.id).eq('status', 'draft')
      throw new Error(`Failed to copy invoice lines (rolled back): ${linesErr.message}`)
    }
  }

  revalidatePath('/billing')
  revalidatePath('/statements')
  return { id: created.id as string, no: invoiceNo as string }
}

export async function createMultiLineInvoice(
  payload: {
    billableType: BillableToKind
    billingMode: CreateInvoiceMode
    period: string // YYYY-MM
    invoiceDate: string // YYYY-MM-DD
    dueDate: string
    referenceNo: string
    headerDescription: string
    companyId?: string
    departmentId?: string
    freetextName?: string
    freetextAddress?: string
    freetextAddressParts?: Address | null
    freetextPhone?: string
    freetextEmail?: string
    lines: InvoiceLineInput[]
  },
): Promise<{ id: string; invoice_no: string | null }> {
  const user = await requireActionOn(['/ba', '/billing-allocator', '/statements'], 'billing', 'create')
  const supabase = await createClient()

  if (!['subsidiary', 'director', 'dept_pool', 'freetext'].includes(payload.billableType)) {
    throw new Error(`Unsupported billable_to_type: ${payload.billableType}`)
  }
  await assertBillingModeSupported(supabase, payload.billingMode)
  if (payload.billableType === 'subsidiary' && !payload.companyId) {
    throw new Error('Subsidiary is required')
  }
  if (payload.billableType === 'director' && !payload.freetextName?.trim()) {
    throw new Error('Director name is required')
  }
  if (payload.billableType === 'dept_pool' && !payload.departmentId) {
    throw new Error('Department is required')
  }
  if (payload.billableType === 'freetext' && !payload.freetextName?.trim()) {
    throw new Error('Billable party name is required')
  }
  // A typed party's address in its six parts — State → City → Postcode one place on Malaysia's list (2026-10-20) —
  // its one line put together from them.
  const freetextAddress =
    payload.billableType === 'freetext'
      ? partyAddress(payload.freetextAddress, payload.freetextAddressParts, MALAYSIA_DATA)
      : { line: null, parts: null }
  if (!payload.period) throw new Error('Period is required')
  if (!payload.lines || payload.lines.length === 0) {
    throw new Error('At least one line item is required')
  }

  // Validate every line.
  for (let i = 0; i < payload.lines.length; i++) {
    const ln = payload.lines[i]
    if (!Number.isFinite(ln.amount) || ln.amount <= 0) {
      throw new Error(`Line ${i + 1}: amount must be a positive number`)
    }
    if (payload.lines.length >= 2 && !ln.description.trim()) {
      throw new Error(`Line ${i + 1}: description is required (with 2+ lines)`)
    }
    // category_code is optional but recommended; allow empty (will fall back
    // to revenueGlCode 5000 at issue time, same as single-line invoices).
  }

  const total = payload.lines.reduce((s, l) => s + Number(l.amount), 0)
  if (!(total > 0)) throw new Error('Total amount must be positive')
  const totalRounded = Math.round(total * 100) / 100

  const period = dayjs(payload.period).startOf('month').format('YYYY-MM-DD')
  await assertPeriodOpen(supabase, period)

  const { data: invoiceNo, error: mintErr } = await supabase.rpc('mint_invoice_no', {
    p_period: period,
  })
  if (mintErr || !invoiceNo) {
    throw new Error(`Failed to mint invoice number: ${mintErr?.message ?? 'unknown'}`)
  }

  const { data: created, error: invErr } = await supabase
    .from('invoices')
    .insert({
      invoice_no: invoiceNo as string,
      period_month: period,
      billing_mode: payload.billingMode,
      // Header description is just a summary; per-line descriptions are the
      // source of truth. Leave category_code NULL so issue flow knows to
      // fan out by line (Cr per line) rather than crediting one account.
      category_code: null,
      base_amount: totalRounded,
      total_amount: totalRounded,
      status: 'draft',
      invoice_date: payload.invoiceDate || null,
      due_date: payload.dueDate || null,
      description: payload.headerDescription.trim() || null,
      reference_no: payload.referenceNo.trim() || null,
      created_by: user.id,
      billable_to_type: payload.billableType,
      company_id: payload.billableType === 'subsidiary' ? payload.companyId : null,
      billable_to_department_id: payload.billableType === 'dept_pool' ? payload.departmentId : null,
      billable_to_freetext_name:
        payload.billableType === 'director' || payload.billableType === 'freetext'
          ? payload.freetextName?.trim() ?? null
          : null,
      billable_to_freetext_address: freetextAddress.line,
      billable_to_freetext_address_parts: freetextAddress.parts,
      billable_to_freetext_phone:
        payload.billableType === 'freetext' ? payload.freetextPhone?.trim() || null : null,
      billable_to_freetext_email:
        payload.billableType === 'freetext' ? payload.freetextEmail?.trim() || null : null,
    })
    .select('id, invoice_no')
    .single()

  if (invErr || !created) {
    throw new Error(`Failed to create invoice: ${invErr?.message ?? 'unknown'}`)
  }

  // Insert lines. If this fails we should roll back the invoice — but
  // there's no atomic SQL transaction available via PostgREST, so on
  // failure we attempt to clean up.
  const lineRows = payload.lines.map((l, idx) => ({
    invoice_id: created.id,
    line_no: idx + 1,
    description: l.description.trim(),
    amount: Math.round(Number(l.amount) * 100) / 100,
    category_code: l.categoryCode.trim() || null,
    ...(l.segment ? { segment: l.segment as Database['public']['Enums']['gl_segment'] } : {}),
  }))

  const { error: linesErr } = await supabase.from('invoice_lines').insert(lineRows)
  if (linesErr) {
    // Best-effort cleanup; the invoice is still draft so it's safe to delete.
    await supabase.from('invoices').delete().eq('id', created.id).eq('status', 'draft')
    throw new Error(`Failed to create invoice lines (invoice rolled back): ${linesErr.message}`)
  }

  revalidatePath('/billing')
  revalidatePath('/statements')

  return { id: created.id, invoice_no: created.invoice_no }
}

// ─── Director CTC per subsidiary (Finance auto-fill helper) ──────────────────
//
// Mig 206: when Finance opens Create Invoice with mode=director_attribution,
// pre-populate the per-sub amount rows from director_ctc (HR already entered).
// Aggregate-only — does NOT leak per-director breakdown. Returns [] when HR
// hasn't entered CTC yet for the period.

export interface DirectorCtcRow {
  companyId: string
  shortCode: string
  name: string
  totalCtc: number
  /** The same total the way HR keyed it — the invoice's lines (2026-10-06,
   *  lib/director-ctc-lines). Per company, never per director. */
  basic: number
  kpi: number
  allowance: number
  epf: number
  socso: number
  eis: number
}

export async function fetchDirectorCtcByCompany(
  periodMonth: string,
): Promise<DirectorCtcRow[]> {
  await requirePermission('billing', 'hr_costing')
  const supabase = await createClient()

  const period = dayjs(periodMonth).startOf('month').format('YYYY-MM-DD')

  const { data, error } = await supabase.rpc('get_director_ctc_by_company', {
    p_period_month: period,
  })

  if (error) throw new Error(`Failed to fetch director CTC: ${error.message}`)

  return (data ?? []).map((r) => ({
    companyId: r.company_id,
    shortCode: r.company_short_code,
    name: r.company_name,
    totalCtc: Number(r.total_ctc),
    basic: Number(r.basic),
    kpi: Number(r.kpi),
    allowance: Number(r.allowance),
    epf: Number(r.epf_er),
    socso: Number(r.socso_er),
    eis: Number(r.eis_er),
  }))
}

// ─── Staff allocation per company for a dept (invoice auto-fill) ─────────────
//
// 2026-07-03: same idea as fetchDirectorCtcByCompany but for shared-services
// staff. HR enters per-employee % splits (/hr-costing/allocation); the RPC
// aggregates employer cost × pct per dept × company. Aggregate-only — no
// staff names or salaries. Used to pre-populate the per-sub amount rows when
// Finance opens Create Invoice with an *_attribution mode.

export interface StaffAllocationCompanyRow {
  companyId: string
  shortCode: string
  name: string
  amount: number
  /** Invoice line components (user sample 2026-07-03) — sum equals amount. */
  salary: number
  allowance: number
  epf: number
  socso: number
  eis: number
}

const MODE_TO_DEPT: Partial<Record<CreateInvoiceMode, string>> = {
  hr_attribution: 'HR',
  finance_attribution: 'Finance',
  director_office_attribution: 'Director Office',
}

export async function fetchStaffAllocationByCompany(
  periodMonth: string,
  mode: CreateInvoiceMode,
): Promise<StaffAllocationCompanyRow[]> {
  await requirePermission('billing', 'hr_costing')
  const supabase = await createClient()

  const deptName = MODE_TO_DEPT[mode]
  if (!deptName) return []

  const period = dayjs(periodMonth).startOf('month').format('YYYY-MM-DD')

  const { data, error } = await supabase.rpc('get_staff_billing_allocation', {
    p_period_month: period,
  })

  if (error) throw new Error(`Failed to fetch staff allocation: ${error.message}`)

  return (data ?? [])
    // company_id NULL = the HV own-share row (dept total − billed). It is
    // display-only on the Billing page — never something Finance invoices.
    .filter((r) => r.department_name === deptName && r.company_id !== null)
    .map((r) => ({
      companyId: r.company_id as string,
      shortCode: r.company_short_code,
      name: r.company_name,
      amount: Number(r.amount),
      salary: Number(r.salary_amount),
      allowance: Number(r.allowance_amount),
      epf: Number(r.epf_amount),
      socso: Number(r.socso_amount),
      eis: Number(r.eis_amount),
    }))
}

// ─── Generate monthly invoices for a period (Finance) ────────────────────────

export async function generateMonthlyInvoices(
  formData: FormData
): Promise<GenerateInvoicesResult> {
  await requireActionOn('/invoices/[id]', 'billing', 'create')
  const supabase = await createClient()

  const rawPeriod = (formData.get('period_month') as string) ?? ''
  if (!rawPeriod) throw new Error('Period month is required')

  const period = dayjs(rawPeriod).startOf('month').format('YYYY-MM-DD')

  await assertPeriodOpen(supabase, period)

  // Optional: generate only specific billing modes
  const modesRaw = formData.get('modes') as string | null
  const modes = modesRaw ? modesRaw.split(',').filter(Boolean) : null

  const { data, error } = await supabase.rpc('generate_monthly_invoices', {
    p_period_month: period,
    ...(modes ? { p_modes: modes } : {}),
  })

  if (error) {
    if (error.message.includes('No HR cost submission')) {
      throw new Error(
        `No HR cost submission for ${dayjs(period).format('MMM YYYY')}. Ask HR to submit via /hr-costing before generating invoices.`
      )
    }
    throw new Error(`Failed to generate invoices: ${error.message}`)
  }

  const result = data as unknown as GenerateInvoicesResult

  revalidatePath('/billing')
  revalidatePath('/statements')
  revalidatePath('/dashboard')

  return {
    generated: Number(result.generated ?? 0),
    skipped: Number(result.skipped ?? 0),
    errors: Array.isArray(result.errors) ? result.errors.map(String) : [],
    period: String(result.period ?? period),
    mode_counts: (result.mode_counts ?? {}) as Record<string, number>,
  }
}

// ─── Create marketing project contract (Finance) ────────────────────────────

export async function createContract(formData: FormData) {
  const user = await requireActionOn(['/billing/contracts/new', '/dept-pool/contracts/new'], 'billing', 'create')
  await createContractWork(user, formData)
  redirect((formData.get('return_path') as string) || '/billing')
}

async function createContractWork(user: User, formData: FormData) {
  const supabase = await createClient()

  const companyId = (formData.get('company_id') as string) ?? ''
  const description = (formData.get('description') as string) ?? ''
  const amount = parseFloat((formData.get('amount') as string) ?? '0')
  const startDate = (formData.get('start_date') as string) || null
  const endDate = (formData.get('end_date') as string) || null

  if (!companyId) throw new Error('Company is required')
  if (!description.trim()) throw new Error('Description is required')
  if (isNaN(amount) || amount <= 0) throw new Error('Amount must be > 0')

  // Fetch Marketing department ID
  const { data: mktDept } = await supabase
    .from('departments')
    .select('id')
    .eq('name', 'Marketing')
    .single()

  if (!mktDept) throw new Error('Marketing department not found')

  // Insert contract (active but not yet approved)
  const { data: contract, error } = await supabase
    .from('service_contracts')
    .insert({
      department_id: mktDept.id,
      company_id: companyId,
      billing_mode: 'marketing_project',
      description,
      amount,
      start_date: startDate,
      end_date: endDate,
      status: 'active',
      created_by: user.id,
    })
    .select('id')
    .single()

  if (error || !contract) {
    throw new Error(`Failed to create contract: ${error?.message ?? 'unknown'}`)
  }

  // Create approval request for Principal
  const { data: company } = await supabase
    .from('companies')
    .select('name')
    .eq('id', companyId)
    .single()

  await supabase.from('approval_requests').insert({
    request_type: 'new_contract',
    reference_id: contract.id,
    reference_table: 'service_contracts',
    submitted_by: user.id,
    description: `Marketing contract: ${description} (${company?.name ?? companyId})`,
    amount,
    status: 'pending',
    workflow_state: 'submitted',
  })

  revalidatePath('/billing')
  revalidatePath('/dept-pool')
  revalidatePath('/approvals')
}

// ─── Update marketing project contract (Finance) ────────────────────────────

export async function updateContract(formData: FormData) {
  await requireActionOn(['/billing/contracts/new', '/dept-pool/contracts/new'], 'billing', 'edit')
  await updateContractWork(formData)
  redirect('/billing')
}

// Only the fields sent are written (lib/contract-edit — the forms send what was
// edited, 2026-10-16: the shared logins open one contract on two screens).
async function updateContractWork(formData: FormData) {
  const supabase = await createClient()

  const id = (formData.get('id') as string) ?? ''
  if (!id) throw new Error('Contract id is required')

  const patch: { company_id?: string; description?: string; amount?: number; start_date?: string | null; end_date?: string | null } = {}
  if (formData.has('company_id')) {
    const companyId = (formData.get('company_id') as string) ?? ''
    if (!companyId) throw new Error('Company is required')
    patch.company_id = companyId
  }
  if (formData.has('description')) {
    const description = (formData.get('description') as string) ?? ''
    if (!description.trim()) throw new Error('Description is required')
    patch.description = description
  }
  if (formData.has('amount')) {
    const amount = parseFloat((formData.get('amount') as string) ?? '0')
    if (isNaN(amount) || amount <= 0) throw new Error('Amount must be > 0')
    patch.amount = amount
  }
  if (formData.has('start_date')) patch.start_date = (formData.get('start_date') as string) || null
  if (formData.has('end_date')) patch.end_date = (formData.get('end_date') as string) || null
  if (Object.keys(patch).length === 0) return

  const { error } = await supabase
    .from('service_contracts')
    .update(patch)
    .eq('id', id)
    .eq('billing_mode', 'marketing_project')

  if (error) {
    throw new Error(`Failed to update contract: ${error.message}`)
  }

  revalidatePath('/billing')
}

/**
 * A marketing contract's New and Edit answered in words (2026-10-16, the
 * Finance phone app's sheet): the same gates and work as `createContract` /
 * `updateContract`, without the redirect to the portal's Billing.
 */
export async function createContractInWords(formData: FormData): Promise<{ ok: true } | { ok: false; reason: string }> {
  const user = await requireActionOn(['/billing/contracts/new', '/dept-pool/contracts/new'], 'billing', 'create')
  try {
    await createContractWork(user, formData)
    return { ok: true }
  } catch (e) {
    return { ok: false, reason: e instanceof Error && e.message ? e.message : 'The contract could not be saved.' }
  }
}

export async function updateContractInWords(formData: FormData): Promise<{ ok: true } | { ok: false; reason: string }> {
  await requireActionOn(['/billing/contracts/new', '/dept-pool/contracts/new'], 'billing', 'edit')
  try {
    await updateContractWork(formData)
    return { ok: true }
  } catch (e) {
    return { ok: false, reason: e instanceof Error && e.message ? e.message : 'The contract could not be saved.' }
  }
}

// ─── Credit Notes (Finance creates, Principal approves) ─────────────────────

export async function createCreditNote(formData: FormData) {
  const user = await requireActionOn('/invoices/[id]', 'billing', 'create')
  const supabase = await createClient()

  const invoiceId = (formData.get('invoice_id') as string) ?? ''
  const amount = parseFloat((formData.get('amount') as string) ?? '0')
  const reason = (formData.get('reason') as string)?.trim() ?? ''
  // Phase 11: each CN carries its own pool + category for GL routing.
  // Optional on action input — caller may omit to inherit from invoice.
  const rawBillingMode = String(formData.get('billing_mode') ?? '').trim() || null
  const billingMode =
    rawBillingMode && CREATE_INVOICE_MODES.includes(rawBillingMode as CreateInvoiceMode)
      ? (rawBillingMode as CreateInvoiceMode)
      : null
  const categoryCode = String(formData.get('category_code') ?? '').trim() || null

  if (!invoiceId) throw new Error('Invoice is required')
  if (isNaN(amount) || amount <= 0) throw new Error('Amount must be greater than 0')
  if (!reason) throw new Error('Reason is required')

  // Item 5: credit note inherits billable_to from its parent invoice. The
  // 4 polymorphic columns are mirrored across — saves needing a separate
  // selector on the credit-note form.
  // Phase 11: also inherit billing_mode if the caller didn't override.
  const { data: invoice, error: invErr } = await supabase
    .from('invoices')
    .select(
      'id, invoice_no, status, company_id, total_amount, billable_to_type, billable_to_department_id, billable_to_freetext_name, billing_mode'
    )
    .eq('id', invoiceId)
    .single()

  if (invErr || !invoice) throw new Error('Invoice not found')
  // CN v2 (2026-08-19): a CN nets against the invoice's OUTSTANDING balance,
  // so it only makes sense on an issued (still-collectable) invoice. A paid
  // invoice needs a refund (cash-out PV), not a CN; consolidated payroll
  // invoices settle in full by design, so no CN there either.
  if (invoice.status !== 'issued') {
    throw new Error(`Credit notes only apply to issued invoices — this one is ${invoice.status}`)
  }
  if (invoice.billing_mode === 'payroll_consolidated') {
    throw new Error('Consolidated payroll invoices settle in full — credit notes are not supported on them')
  }
  const [{ data: receiptRows }, { data: priorCnRows }] = await Promise.all([
    supabase
      .from('payment_vouchers')
      .select('amount')
      .eq('invoice_id', invoiceId)
      .eq('direction', 'credit')
      .neq('status', 'voided'),
    supabase.from('credit_notes').select('amount, status').eq('invoice_id', invoiceId),
  ])
  const received = (receiptRows ?? []).reduce((s, r) => s + Number(r.amount), 0)
  // Drafts reserve their amount too — two drafts must not over-allocate.
  const priorCn = (priorCnRows ?? [])
    .filter((c) => c.status !== 'voided')
    .reduce((s, c) => s + Number(c.amount), 0)
  const outstanding = Math.round((Number(invoice.total_amount) - received - priorCn) * 100) / 100
  if (amount > outstanding + 0.005) {
    throw new Error(
      `Credit note amount exceeds the invoice's outstanding balance (RM ${outstanding.toFixed(2)} after receipts and earlier credit notes)`,
    )
  }

  // Mint CN number under advisory lock (mig 227). Replaces the old
  // SELECT count(*) + 1 pattern which collided under concurrent creates.
  const { data: creditNoteNo, error: mintErr } = await supabase.rpc('mint_credit_note_no', {
    p_period: officeToday(),
  })
  if (mintErr || !creditNoteNo) {
    throw new Error(`Failed to mint credit note number: ${mintErr?.message ?? 'unknown'}`)
  }

  const { data, error } = await supabase
    .from('credit_notes')
    .insert({
      credit_note_no: creditNoteNo,
      invoice_id: invoiceId,
      company_id: invoice.company_id,
      billable_to_type: invoice.billable_to_type,
      billable_to_department_id: invoice.billable_to_department_id,
      billable_to_freetext_name: invoice.billable_to_freetext_name,
      billing_mode: billingMode ?? invoice.billing_mode,
      category_code: categoryCode,
      amount,
      reason,
      status: 'draft',
      created_by: user.id,
    })
    .select('id')
    .single()

  if (error) throw new Error(`Failed to create credit note: ${error.message}`)

  revalidatePath('/billing')
  revalidatePath('/statements')
  // Its number too (2026-10-14): the credit-note dialog says which it saved.
  return { id: data.id, credit_note_no: creditNoteNo as string }
}

// ─── 作废已开发票 · Void ISSUED invoices (Finance, 2026-09-15) ────────────────
// An issued invoice that nothing has attached to (no receipt, no batch
// settlement, no credit note) can be voided in place: the RPC reverses its
// journal entries with is_reversed mirror pairs and flips status → 'voided'.
// The number stays (audit trail; mint_invoice_no keeps counting it), and the
// billing allocator no longer treats the batch as live, so the underlying
// allocation can be edited and re-billed. All checks live in the RPC.

export async function voidIssuedInvoices(payload: {
  ids: string[]
  reason: string
}): Promise<{ voided: string[] }> {
  await requireActionOn('/invoices/[id]', 'billing', 'void')
  const supabase = await createClient()

  const ids = [...new Set((payload.ids ?? []).map((s) => s.trim()).filter(Boolean))]
  const reason = (payload.reason ?? '').trim()
  if (ids.length === 0) throw new Error('没有选到发票')
  if (!reason) throw new Error('作废要写原因')

  const { data: rows, error } = await supabase
    .from('invoices')
    .select('id, invoice_no, status')
    .in('id', ids)
  if (error) throw new Error(`Failed to load invoices: ${error.message}`)
  const notIssued = (rows ?? []).filter((r) => r.status !== 'issued')
  if (notIssued.length > 0) {
    throw new Error(
      `只有 issued 的发票可以作废：${notIssued.map((r) => `${r.invoice_no} (${r.status})`).join('、')}`,
    )
  }

  // Sequential and fail-loud: the RPC refuses any invoice with a receipt / CN
  // / batch settlement, and we stop at the first refusal so the user sees
  // exactly which one blocked (earlier ones in the list are already voided —
  // each RPC call is its own transaction).
  const voided: string[] = []
  for (const r of rows ?? []) {
    const { error: rpcErr } = await supabase.rpc('void_issued_invoice', {
      p_invoice_id: r.id,
      p_reason: reason,
    })
    if (rpcErr) {
      throw new Error(
        `${r.invoice_no} 作废失败：${rpcErr.message}${voided.length ? `（已作废：${voided.join('、')}）` : ''}`,
      )
    }
    voided.push(r.invoice_no as string)
  }

  revalidatePath('/billing')
  revalidatePath('/statements')
  revalidatePath('/billing-allocator')
  revalidatePath('/reports/debtor-aging')
  return { voided }
}

// ─── Delete draft invoice (Finance — soft to recover from mistakes) ───────

export async function deleteDraftInvoice(formData: FormData): Promise<void> {
  await requireActionOn('/invoices/[id]', 'billing', 'edit')
  const supabase = await createClient()

  const id = String(formData.get('id') ?? '').trim()
  if (!id) throw new Error('Invoice id is required')

  const { data: inv } = await supabase
    .from('invoices')
    .select('id, status, period_month, invoice_no')
    .eq('id', id)
    .single()
  if (!inv) throw new Error('Invoice not found')
  if (inv.status !== 'draft') {
    throw new Error(`Cannot delete: invoice ${inv.invoice_no ?? inv.id} is ${inv.status}`)
  }
  await assertPeriodOpen(supabase, inv.period_month)

  const { error } = await supabase
    .from('invoices')
    .delete()
    .eq('id', id)
    .eq('status', 'draft') // guard against races

  if (error) throw new Error(`Failed to delete invoice: ${error.message}`)

  revalidatePath('/billing')
  revalidatePath('/statements')
}

// ─── Update draft invoice (Finance — fix typos before approving) ──────────
//
// Only edits the "soft" fields: amount, category, description, dates,
// reference. Hard structural fields (billing_mode, billable_to_*, company)
// stay locked — those are essentially "which pool / who to bill", changing
// them = delete + recreate. Per user request 2026-05-27.

export async function updateDraftInvoice(formData: FormData): Promise<void> {
  await requireActionOn('/invoices/[id]', 'billing', 'edit')
  const supabase = await createClient()

  const id = String(formData.get('id') ?? '').trim()
  if (!id) throw new Error('Invoice id is required')

  const { data: inv } = await supabase
    .from('invoices')
    .select('id, status, period_month, invoice_no')
    .eq('id', id)
    .single()
  if (!inv) throw new Error('Invoice not found')
  if (inv.status !== 'draft') {
    throw new Error(`Cannot edit: invoice ${inv.invoice_no ?? inv.id} is ${inv.status}`)
  }
  await assertPeriodOpen(supabase, inv.period_month)

  const rawAmount = String(formData.get('amount') ?? '')
  const amount = Number(rawAmount)
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('Amount must be a positive number')
  }

  // Multi-line invoices: total_amount must stay = SUM(lines). Until a line
  // editor exists, an amount change here would silently break that tie.
  const { data: lineRows } = await supabase
    .from('invoice_lines')
    .select('amount')
    .eq('invoice_id', id)
  if (lineRows && lineRows.length > 0) {
    const lineSum = lineRows.reduce((s, l) => s + Number(l.amount), 0)
    if (Math.abs(lineSum - amount) > 0.005) {
      throw new Error(
        `This invoice has ${lineRows.length} line items summing RM ${lineSum.toFixed(2)} — the total must match. Edit or recreate the lines instead of overriding the total.`,
      )
    }
  }

  const categoryCode = String(formData.get('category_code') ?? '').trim() || null
  const description = String(formData.get('description') ?? '').trim() || null
  const invoiceDate = String(formData.get('invoice_date') ?? '').trim() || null
  const dueDate = String(formData.get('due_date') ?? '').trim() || null
  const referenceNo = String(formData.get('reference_no') ?? '').trim() || null

  // Structural fields — fully editable while draft (user 2026-06-12). Drafts
  // have no GL/pool/statement footprint (everything posts at issue), so the
  // same validation as createManualInvoice is all that's needed.
  const updates: {
    total_amount: number
    base_amount: number
    category_code: string | null
    description: string | null
    invoice_date: string | null
    due_date: string | null
    reference_no: string | null
    billing_mode?: CreateInvoiceMode
    billable_to_type?: BillableToKind
    company_id?: string | null
    billable_to_department_id?: string | null
    billable_to_freetext_name?: string | null
    period_month?: string
  } = {
    total_amount: amount,
    base_amount: amount,
    category_code: categoryCode,
    description,
    invoice_date: invoiceDate,
    due_date: dueDate,
    reference_no: referenceNo,
  }

  const rawMode = String(formData.get('billing_mode') ?? '').trim()
  if (rawMode) {
    await assertBillingModeSupported(supabase, rawMode)
    updates.billing_mode = rawMode as CreateInvoiceMode
  }

  const rawBillableType = String(formData.get('billable_to_type') ?? '').trim()
  if (rawBillableType) {
    if (!['subsidiary', 'director', 'dept_pool', 'freetext'].includes(rawBillableType)) {
      throw new Error(`Unsupported billable_to_type: ${rawBillableType}`)
    }
    const companyId = String(formData.get('company_id') ?? '').trim()
    const billableDeptId = String(formData.get('billable_to_department_id') ?? '').trim()
    const billableFreetext = String(formData.get('billable_to_freetext_name') ?? '').trim()
    if (rawBillableType === 'subsidiary' && !companyId) throw new Error('Subsidiary is required')
    if (rawBillableType === 'dept_pool' && !billableDeptId) throw new Error('Department is required')
    if ((rawBillableType === 'director' || rawBillableType === 'freetext') && !billableFreetext) {
      throw new Error('Billable party name is required')
    }
    updates.billable_to_type = rawBillableType as BillableToKind
    updates.company_id = rawBillableType === 'subsidiary' ? companyId : null
    updates.billable_to_department_id = rawBillableType === 'dept_pool' ? billableDeptId : null
    updates.billable_to_freetext_name =
      rawBillableType === 'director' || rawBillableType === 'freetext' ? billableFreetext : null
  }

  const rawPeriod = String(formData.get('period_month') ?? '').trim()
  if (rawPeriod) {
    const newPeriod = dayjs(rawPeriod).startOf('month').format('YYYY-MM-DD')
    if (newPeriod !== inv.period_month) {
      await assertPeriodOpen(supabase, newPeriod)
      updates.period_month = newPeriod
    }
  }

  const { error } = await supabase
    .from('invoices')
    .update(updates)
    .eq('id', id)
    .eq('status', 'draft')

  if (error) throw new Error(`Failed to update invoice: ${error.message}`)

  revalidatePath('/billing')
  revalidatePath('/statements')
}

// ─── Full draft edit (Finance) ───────────────────────────────────────────────
// The edit modal mirrors the create form 1:1 (user 2026-06-12: "edit 时和我开
// invoice 时一样，全部都能改，multi-line 也一样"). Same payload contract +
// validation as createMultiLineInvoice; lines are REPLACED wholesale.
// Format rule: 2+ lines → multi-line shape (invoice_lines rows, header
// category NULL so issue fans the Cr out per line); exactly 1 line → simple
// shape (no line rows; the line's description/category live on the header,
// same as createManualInvoice would have written).
export async function updateDraftInvoiceFull(payload: {
  id: string
  billableType: BillableToKind
  billingMode: CreateInvoiceMode
  period: string // YYYY-MM
  invoiceDate: string
  dueDate: string
  referenceNo: string
  headerDescription: string
  companyId?: string
  departmentId?: string
  freetextName?: string
  freetextAddress?: string
  freetextAddressParts?: Address | null
  freetextPhone?: string
  freetextEmail?: string
  lines: InvoiceLineInput[]
}): Promise<void> {
  await requireActionOn('/invoices/[id]', 'billing', 'edit')
  const supabase = await createClient()

  if (!payload.id) throw new Error('Invoice id is required')
  if (!['subsidiary', 'director', 'dept_pool', 'freetext'].includes(payload.billableType)) {
    throw new Error(`Unsupported billable_to_type: ${payload.billableType}`)
  }
  await assertBillingModeSupported(supabase, payload.billingMode)
  if (payload.billableType === 'subsidiary' && !payload.companyId) throw new Error('Subsidiary is required')
  if (payload.billableType === 'dept_pool' && !payload.departmentId) throw new Error('Department is required')
  if (
    (payload.billableType === 'director' || payload.billableType === 'freetext') &&
    !payload.freetextName?.trim()
  ) {
    throw new Error('Billable party name is required')
  }
  // A typed party's address in its six parts — State → City → Postcode one place on Malaysia's list (2026-10-20) —
  // its one line put together from them.
  const freetextAddress =
    payload.billableType === 'freetext'
      ? partyAddress(payload.freetextAddress, payload.freetextAddressParts, MALAYSIA_DATA)
      : { line: null, parts: null }
  if (!payload.period) throw new Error('Period is required')
  if (!payload.lines || payload.lines.length === 0) {
    throw new Error('At least one line item is required')
  }
  for (let i = 0; i < payload.lines.length; i++) {
    const ln = payload.lines[i]
    if (!Number.isFinite(ln.amount) || ln.amount <= 0) {
      throw new Error(`Line ${i + 1}: amount must be a positive number`)
    }
    if (payload.lines.length >= 2 && !ln.description.trim()) {
      throw new Error(`Line ${i + 1}: description is required (with 2+ lines)`)
    }
  }

  const { data: inv } = await supabase
    .from('invoices')
    .select('id, status, period_month, invoice_no')
    .eq('id', payload.id)
    .single()
  if (!inv) throw new Error('Invoice not found')
  if (inv.status !== 'draft') {
    throw new Error(`Cannot edit: invoice ${inv.invoice_no ?? inv.id} is ${inv.status}`)
  }
  await assertPeriodOpen(supabase, inv.period_month)
  const period = dayjs(payload.period).startOf('month').format('YYYY-MM-DD')
  if (period !== inv.period_month) await assertPeriodOpen(supabase, period)

  const total = payload.lines.reduce((s, l) => s + Number(l.amount), 0)
  const totalRounded = Math.round(total * 100) / 100
  // Mirror createMultiLineInvoice: header description is independent of the
  // lines, lines always persist (even a single one), and category lives per
  // line (header category_code stays NULL so issue fans Cr out by line). This
  // keeps the edit round-trip symmetric — the header no longer collapses into
  // line 1 the way the old 1-line "simple" shape did.
  const { error: updErr } = await supabase
    .from('invoices')
    .update({
      period_month: period,
      billing_mode: payload.billingMode,
      category_code: null,
      base_amount: totalRounded,
      total_amount: totalRounded,
      invoice_date: payload.invoiceDate || null,
      due_date: payload.dueDate || null,
      description: payload.headerDescription.trim() || null,
      reference_no: payload.referenceNo.trim() || null,
      billable_to_type: payload.billableType,
      company_id: payload.billableType === 'subsidiary' ? payload.companyId : null,
      billable_to_department_id: payload.billableType === 'dept_pool' ? payload.departmentId : null,
      billable_to_freetext_name:
        payload.billableType === 'director' || payload.billableType === 'freetext'
          ? payload.freetextName?.trim() ?? null
          : null,
      billable_to_freetext_address: freetextAddress.line,
      billable_to_freetext_address_parts: freetextAddress.parts,
      billable_to_freetext_phone:
        payload.billableType === 'freetext' ? payload.freetextPhone?.trim() || null : null,
      billable_to_freetext_email:
        payload.billableType === 'freetext' ? payload.freetextEmail?.trim() || null : null,
    })
    .eq('id', payload.id)
    .eq('status', 'draft')
  if (updErr) throw new Error(`Failed to update invoice: ${updErr.message}`)

  // Replace the line set. Wholesale delete+insert keeps line_no contiguous.
  const { error: delErr } = await supabase
    .from('invoice_lines')
    .delete()
    .eq('invoice_id', payload.id)
  if (delErr) throw new Error(`Failed to replace invoice lines: ${delErr.message}`)
  const { error: insErr } = await supabase.from('invoice_lines').insert(
    payload.lines.map((l, i) => ({
      invoice_id: payload.id,
      line_no: i + 1,
      description: l.description.trim(),
      amount: Math.round(Number(l.amount) * 100) / 100,
      category_code: l.categoryCode.trim() || null,
    })),
  )
  if (insErr) throw new Error(`Failed to write invoice lines: ${insErr.message}`)

  revalidatePath('/billing')
  revalidatePath('/statements')
}

/** An issued invoice billed to a department: its cost entry's lines — Dr what each line was (payerExpenseSplits), Cr the internal receivable. */
async function departmentCostLines(
  supabase: Awaited<ReturnType<typeof createClient>>,
  p: {
    departmentId: string
    lines: Array<{ amount: number; category_code: string | null }>
    total: number
    arCode: string
    invoiceNo: string | null
  },
): Promise<Array<{ account_code: string; debit: number | null; credit: number | null; description: string }>> {
  const { data: dept } = await supabase.from('departments').select('name').eq('id', p.departmentId).maybeSingle()
  if (!dept?.name) throw new Error('Department not found')
  const { data: fallback } = await supabase
    .from('chart_of_accounts')
    .select('code')
    .eq('type', 'expense')
    .ilike('name', `Inter-billing % ${dept.name}`)
    .maybeSingle()
  if (!fallback?.code) throw new Error(`No expense account named "Inter-billing — ${dept.name}" in the Chart of Accounts`)
  const codes = [...new Set(p.lines.map((l) => l.category_code).filter((c): c is string => !!c))]
  const { data: coa, error } = codes.length
    ? await supabase.from('chart_of_accounts').select('code, type').in('code', codes)
    : { data: [], error: null }
  if (error) throw new Error(`Failed to read the accounts: ${error.message}`)
  const typeOf = new Map((coa ?? []).map((c) => [c.code as string, c.type as string]))
  const splits = payerExpenseSplits(p.lines, p.total, null, (code) => typeOf.get(code), fallback.code as string)
  return [
    ...splits.map((s) => ({ account_code: s.accountCode, debit: s.amount, credit: null, description: `Inter-billing (${dept.name}) — by nature` })),
    { account_code: p.arCode, debit: null, credit: p.total, description: `AR cleared — inter-billing ${p.invoiceNo ?? ''}`.trim() },
  ]
}

// ─── Full ISSUED-invoice edit (Finance, 2026-10-07) ─────────────────────────
// User: "invoice edit 我要全部都可以改". The same form as a draft's edit, for an
// invoice that is already issued. Its AR-accrual entry, posted at issue, is
// corrected IN PLACE — same entry_no — by amend_issued_invoice, which also
// owns the guards: money already received fixes the amount, the payer and
// the period; approved credit notes cap the total; the entry's month before
// and after must be open; the entry must balance. This side resolves the
// entry's accounts exactly as the issue did (the customer's receivable
// account, each line's revenue account). Billed to a department, its cost
// entry goes with it (2026-12-21 — "issue 后也可以直接换部门"): posted, corrected
// or reversed by the same call, before any money or credit note. Refused: a
// consolidated payroll invoice (one entry per segment), which keeps 改
// account, a credit note, or void and re-issue.
export async function updateIssuedInvoiceFull(payload: {
  id: string
  billableType: BillableToKind
  billingMode: CreateInvoiceMode
  period: string // YYYY-MM
  invoiceDate: string
  dueDate: string
  referenceNo: string
  headerDescription: string
  companyId?: string
  departmentId?: string
  freetextName?: string
  freetextAddress?: string
  freetextAddressParts?: Address | null
  freetextPhone?: string
  freetextEmail?: string
  lines: InvoiceLineInput[]
  /** Goes on the audit trail and the entry's description. */
  reason: string
}): Promise<{ entryNo: string | null }> {
  await requireActionOn('/invoices/[id]', 'billing', 'edit')
  const supabase = await createClient()

  const reason = (payload.reason ?? '').trim()
  if (!reason) throw new Error('A reason is required (it goes on the audit trail)')
  if (!payload.id) throw new Error('Invoice id is required')
  if (!['subsidiary', 'director', 'dept_pool', 'freetext'].includes(payload.billableType)) {
    throw new Error(`Unsupported billable_to_type: ${payload.billableType}`)
  }
  // Not a CreateInvoiceMode, but a generated invoice could still arrive here.
  if ((payload.billingMode as string) === 'payroll_consolidated') {
    throw new Error('A consolidated payroll invoice posts one entry per department — change it with 改 account, a credit note, or void and re-issue')
  }
  if (payload.billableType === 'subsidiary' && !payload.companyId) throw new Error('Subsidiary is required')
  if (payload.billableType === 'dept_pool' && !payload.departmentId) throw new Error('Department is required')
  if (
    (payload.billableType === 'director' || payload.billableType === 'freetext') &&
    !payload.freetextName?.trim()
  ) {
    throw new Error('Billable party name is required')
  }
  // A typed party's address in its six parts — State → City → Postcode one place on Malaysia's list (2026-10-20) —
  // its one line put together from them.
  const freetextAddress =
    payload.billableType === 'freetext'
      ? partyAddress(payload.freetextAddress, payload.freetextAddressParts, MALAYSIA_DATA)
      : { line: null, parts: null }
  if (!payload.period) throw new Error('Period is required')
  if (!payload.lines || payload.lines.length === 0) {
    throw new Error('At least one line item is required')
  }
  for (let i = 0; i < payload.lines.length; i++) {
    const ln = payload.lines[i]
    if (!Number.isFinite(ln.amount) || ln.amount <= 0) {
      throw new Error(`Line ${i + 1}: amount must be a positive number`)
    }
    if (payload.lines.length >= 2 && !ln.description.trim()) {
      throw new Error(`Line ${i + 1}: description is required (with 2+ lines)`)
    }
  }

  const { data: inv } = await supabase
    .from('invoices')
    .select('id, invoice_no, status, period_month, total_amount, billing_mode, billable_to_type, company_id, billable_to_department_id, billable_to_freetext_name, settlement_voucher_id, invoice_date')
    .eq('id', payload.id)
    .single()
  if (!inv) throw new Error('Invoice not found')
  if (!['issued', 'paid', 'paid_via_netting'].includes(inv.status)) {
    throw new Error(`Invoice ${inv.invoice_no ?? inv.id} is ${inv.status} — a draft is edited normally`)
  }
  const { data: oldLines } = await supabase.from('invoice_lines').select('segment').eq('invoice_id', payload.id)
  if (inv.billing_mode === 'payroll_consolidated' || (oldLines ?? []).some((l) => (l as { segment?: string | null }).segment)) {
    throw new Error('A consolidated payroll invoice posts one entry per department — change it with 改 account, a credit note, or void and re-issue')
  }

  await assertBillingModeSupported(supabase, payload.billingMode)
  await assertPeriodOpen(supabase, inv.period_month)
  const period = dayjs(payload.period).startOf('month').format('YYYY-MM-DD')
  if (period !== inv.period_month) await assertPeriodOpen(supabase, period)

  const r2 = (n: number) => Math.round(n * 100) / 100
  const lines = payload.lines.map((l, i) => ({
    line_no: i + 1,
    description: l.description.trim(),
    amount: r2(Number(l.amount)),
    category_code: l.categoryCode.trim() || null,
  }))
  const total = r2(lines.reduce((s, l) => s + l.amount, 0))
  const isParty = payload.billableType === 'director' || payload.billableType === 'freetext'
  const departmentId = payload.billableType === 'dept_pool' ? (payload.departmentId ?? null) : null
  const header = {
    period_month: period,
    billing_mode: payload.billingMode,
    total_amount: total,
    invoice_date: payload.invoiceDate || null,
    due_date: payload.dueDate || null,
    description: payload.headerDescription.trim() || null,
    reference_no: payload.referenceNo.trim() || null,
    billable_to_type: payload.billableType,
    company_id: payload.billableType === 'subsidiary' ? (payload.companyId ?? null) : null,
    billable_to_department_id: departmentId,
    billable_to_freetext_name: isParty ? (payload.freetextName?.trim() ?? null) : null,
    billable_to_freetext_address: freetextAddress.line,
    billable_to_freetext_address_parts: freetextAddress.parts,
    billable_to_freetext_phone: payload.billableType === 'freetext' ? payload.freetextPhone?.trim() || null : null,
    billable_to_freetext_email: payload.billableType === 'freetext' ? payload.freetextEmail?.trim() || null : null,
  }

  // The entry as the issue would post it today: dated by the invoice, Dr the
  // customer's receivable account for the total, Cr each line's account.
  const jeDate = invoiceJeDate(header.invoice_date, period, officeToday())
  const arCode = await resolveArGlCode(supabase, {
    companyId: header.company_id,
    departmentId,
    freetext: header.billable_to_freetext_name,
  })
  const journalLines: Array<{ account_code: string; debit: number | null; credit: number | null; description: string }> = [
    { account_code: arCode, debit: total, credit: null, description: `AR — invoice ${inv.invoice_no ?? ''}`.trim() },
  ]
  for (const l of lines) {
    journalLines.push({
      account_code: await resolveRevenueGlCode(supabase, l.category_code, payload.billingMode),
      debit: null,
      credit: l.amount,
      description: l.description || 'Line item',
    })
  }

  // The paying department's cost, as the issue posts it: by nature, its own
  // 905x for the rest; the database gives it the department's segment.
  const expense = departmentId
    ? { lines: await departmentCostLines(supabase, { departmentId, lines, total, arCode, invoiceNo: inv.invoice_no }) }
    : null

  const { data, error } = await supabase.rpc('amend_issued_invoice' as never, {
    p_invoice_id: payload.id,
    p_header: header,
    p_lines: lines,
    p_journal: { transaction_date: jeDate, lines: journalLines, ...(expense ? { expense } : {}) },
    p_reason: reason,
  } as never)
  if (error) throw new Error(error.message)

  revalidatePath('/billing')
  revalidatePath('/statements')
  revalidatePath('/reports')
  return { entryNo: (data as { entry_no?: string | null } | null)?.entry_no ?? null }
}

// ─── Consolidated invoice settlement (Finance) ─────────────────────────────
// Settle N issued invoices of the SAME payer into ONE Official Receipt voucher.
// Cross-payer selections are rejected (one receipt = one company). Replaces the
// older per-invoice batch settle — see invoices.settlement_voucher_id (mig 276).
export async function settleInvoicesConsolidated(payload: {
  invoiceIds: string[]
  bankAccountId: string
  paymentDate: string // YYYY-MM-DD
  /** Partial payment (user 2026-08-11): allowed only when ONE invoice is
   *  selected. Below the balance → the invoice stays issued and further
   *  receipts are accepted until it is fully collected. */
  partialAmount?: number
}): Promise<{ voucherId: string; voucherNo: string; settledCount: number; total: number; isPartial: boolean }> {
  const user = await requireActionOn('/invoices/[id]', 'billing', 'create')
  const supabase = await createClient()

  if (!payload.invoiceIds?.length) throw new Error('No invoices selected')
  if (!payload.bankAccountId) throw new Error('Bank account is required')
  if (!payload.paymentDate) throw new Error('Payment date is required')

  // Bank + its GL cash account
  const { data: bank } = await supabase
    .from('bank_accounts')
    .select('id, gl_account_code')
    .eq('id', payload.bankAccountId)
    .maybeSingle()
  if (!bank) throw new Error('Bank account not found')
  const bankGlCode = bank.gl_account_code ?? '3000'

  // Fetch selected invoices
  const { data: invoices } = await supabase
    .from('invoices')
    .select(
      'id, invoice_no, company_id, total_amount, status, billable_to_type, billable_to_freetext_name, billing_mode',
    )
    .in('id', payload.invoiceIds)
  if (!invoices || invoices.length === 0) throw new Error('No invoices found')

  // Prior receipts per invoice (partial payments) — an issued invoice's
  // balance is total − Σ non-voided credit vouchers linked via invoice_id.
  const { data: priorRows } = await supabase
    .from('payment_vouchers')
    .select('invoice_id, amount')
    .in('invoice_id', invoices.map((i) => i.id))
    .eq('direction', 'credit')
    .neq('status', 'voided')
  const paidById = new Map<string, number>()
  for (const r of priorRows ?? []) {
    if (!r.invoice_id) continue
    paidById.set(r.invoice_id, (paidById.get(r.invoice_id) ?? 0) + Number(r.amount))
  }

  // Approved credit notes reduce the balance like receipts do (CN v2,
  // 2026-08-19) — the receipt then collects total − receipts − CNs.
  const { data: cnRows } = await supabase
    .from('credit_notes')
    .select('invoice_id, amount')
    .in('invoice_id', invoices.map((i) => i.id))
    .eq('status', 'approved')
  const creditedById = new Map<string, number>()
  for (const r of cnRows ?? []) {
    creditedById.set(r.invoice_id, (creditedById.get(r.invoice_id) ?? 0) + Number(r.amount))
  }

  // Same-company + issued + non-dept_pool + balance validation (pure helper)
  const check = validateConsolidation(
    invoices.map((i) => ({
      id: i.id,
      status: i.status,
      billable_to_type: i.billable_to_type,
      company_id: i.company_id,
      billable_to_freetext_name: i.billable_to_freetext_name,
      total_amount: i.total_amount,
      paid_to_date: paidById.get(i.id) ?? 0,
      credited_to_date: creditedById.get(i.id) ?? 0,
    })),
    { partialAmount: payload.partialAmount },
  )
  if (!check.ok) throw new Error(check.error)
  if (check.isPartial && invoices[0].billing_mode === 'payroll_consolidated') {
    throw new Error('Consolidated payroll invoices must be settled in full')
  }
  const total = check.total
  // What this receipt collects per invoice: the partial amount, else the
  // remaining balance (which equals total_amount for untouched invoices).
  const collectFor = (invoiceId: string): number =>
    check.isPartial ? check.total : check.remainingById[invoiceId]

  // Payee label
  const companyId = invoices[0].company_id
  let payeeName = invoices[0].billable_to_freetext_name ?? '—'
  // Every invoice in a settlement belongs to one payer, so one AR account.
  const arCode = await resolveArGlCode(supabase, { invoiceId: invoices[0].id })
  // Checked BEFORE the receipt is written (2026-10-22): a header account takes
  // no posting, and the receipt — written received — stayed received with no
  // line, no bank and no books. A customer with no receivable account of its
  // own falls back to 3030, a header since AR was split by customer. (Billing ·
  // Create may not update a voucher, so this receipt cannot start a draft.)
  if ((await headerAccounts(supabase, [arCode])).size > 0) {
    throw new Error(`The receivable account ${arCode} is a header account (it has sub-accounts) — nothing was saved. ${arCode === AR_PARENT
      ? 'This customer has no receivable account of its own yet: give it one first.'
      : 'Point the customer at one of its sub-accounts first.'}`)
  }
  if (companyId) {
    const { data: company } = await supabase
      .from('companies')
      .select('name')
      .eq('id', companyId)
      .maybeSingle()
    payeeName = company?.name ?? '—'
  }

  // Mint OR voucher_no — period from the chosen payment date
  const period = dayjs(payload.paymentDate).format('YYYYMM')
  const { count } = await supabase
    .from('payment_vouchers')
    .select('*', { count: 'exact', head: true })
  const seq = (count ?? 0) + 1
  const voucherNo = `HV-OR-${period}-${String(seq).padStart(4, '0')}`

  const nowIso = new Date().toISOString()
  const invoiceNos = invoices.map((i) => i.invoice_no ?? i.id.slice(0, 8)).join(', ')
  const description = check.isPartial
    ? `Partial payment — ${payeeName} (${invoiceNos}): RM ${total.toFixed(2)} of RM ${check.remainingById[invoices[0].id].toFixed(2)} balance`
    : `Settle ${invoices.length} invoice(s) — ${payeeName} (${invoiceNos})`

  // ONE Official Receipt voucher for the whole group. Full settle: invoice_id
  // NULL, link via invoices.settlement_voucher_id below. PARTIAL: link via
  // invoice_id so the balance maths (Σ receipts per invoice) can find it, and
  // the invoice deliberately keeps status 'issued'.
  const { data: pv, error: pvErr } = await supabase
    .from('payment_vouchers')
    .insert({
      voucher_no: voucherNo,
      voucher_type: 'billing_payment',
      direction: 'credit',
      source_pool: null,
      target_pool: 'venture_pool',
      status: 'paid',
      amount: total,
      payee_name: payeeName,
      payee_company_id: companyId,
      bank_account_id: payload.bankAccountId,
      invoice_id: check.isPartial ? invoices[0].id : null,
      description,
      payment_method: 'bank_transfer',
      created_by: user.id,
      approved_by: user.id,
      approved_at: nowIso,
      executed_by: user.id,
      executed_at: nowIso,
      payment_date: payload.paymentDate,
    })
    .select('id')
    .single()
  if (pvErr || !pv) throw new Error(`voucher insert failed: ${pvErr?.message ?? 'unknown'}`)

  // Primary source row (AR clearing account)
  const { error: srcErr } = await supabase
    .from('payment_voucher_sources')
    .insert({ voucher_id: pv.id, pool: 'venture_pool', amount: total, account_code: arCode })
  if (srcErr) throw new Error(`source row insert failed: ${srcErr.message}`)

  // Bank cache — fail loud (2026-06-11 audit): a swallowed bump drifts the
  // bank cache vs GL and the next big approval bounces on "insufficient".
  const { error: bumpErr } = await supabase.rpc('bump_bank_for_paid_credit', {
    p_voucher_id: pv.id,
  })
  if (bumpErr) {
    throw new Error(`Receipt ${voucherNo} created but bank balance update failed: ${bumpErr.message}`)
  }

  // Invoices route PER LINE where their lines carry departments: a consolidated
  // payroll invoice always, and any other invoice with a line of its own
  // department (2026-12-02 — the user: "invoice laptop 自动放去finance pool":
  // Finance's laptop line among Venture's water and software). Fetch every
  // invoice's lines so both the pool credit and the GL split below can expand
  // them per department; a part payment takes each department its share.
  const linesByInvoice = new Map<string, Array<{ amount: number; segment: string | null }>>()
  {
    const { data: cLines } = await supabase
      .from('invoice_lines')
      .select('invoice_id, amount, segment')
      .in('invoice_id', invoices.map((i) => i.id))
    for (const ln of cLines ?? []) {
      const arr = linesByInvoice.get(ln.invoice_id as string) ?? []
      arr.push({ amount: Number(ln.amount), segment: (ln.segment as string | null) ?? null })
      linesByInvoice.set(ln.invoice_id as string, arr)
    }
  }
  // An invoice's department groups for what THIS receipt collects — null when it
  // settles to one pool by its billing_mode.
  const lineGroupsFor = (i: (typeof invoices)[number]): SegmentAttribution[] | null => {
    const lines = linesByInvoice.get(i.id) ?? []
    if (i.billing_mode === 'payroll_consolidated') return lineAttributions(lines, i.billing_mode)
    if (!lines.some((l) => l.segment)) return null
    const groups = lineAttributions(lines, i.billing_mode)
    if (groups.length < 2) return null
    return receiptShares(groups, Number(i.total_amount), collectFor(i.id)).filter((g) => g.amount > 0)
  }

  // Pool credit — attribute EACH invoice to its OWN dept pool. A consolidated
  // receipt can span departments (a consolidated payroll invoice alone spans
  // HR/Finance/Director Office), so cash is split per invoice-line-segment (or
  // per invoice billing_mode for single-mode invoices) — NEVER lumped under one
  // pool. (Earlier bug: everything went to venture_pool / "Office".)
  const attributions = invoices.flatMap((i) => {
    const groups = lineGroupsFor(i)
    if (groups) {
      const invNo = i.invoice_no ?? i.id.slice(0, 8)
      return groups.map((g) => ({
        pool: g.pool,
        amount: g.amount,
        invoiceNo: `${invNo} (${g.segment})`,
      }))
    }
    // Partial payments: attribute what THIS receipt collects (the partial /
    // remaining balance), never the printed invoice total.
    return poolAttributions(
      [{ id: i.id, invoice_no: i.invoice_no, billing_mode: i.billing_mode, total_amount: collectFor(i.id) }],
      { ...INVOICE_BILLING_MODE_TO_POOL, ...primedModeToPool() },
    )
  })
  for (const a of attributions) {
    await adjustPool(
      supabase,
      a.pool,
      'in',
      a.amount,
      `PV ${voucherNo}: settle ${a.invoiceNo}`,
      user.id,
      null,
      nowIso,
    )
  }

  // GL: Dr Bank / Cr 3030, SPLIT per department segment so the GL-derived
  // Venture figure (corporate+treasury bank) doesn't absorb dept settlements.
  // Group by segment: invoices with department lines split per line-segment;
  // others by segmentForBillingMode(billing_mode). One JE per segment.
  const bySegment = new Map<string, number>()
  for (const inv of invoices) {
    const groups = lineGroupsFor(inv)
    if (groups) {
      for (const g of groups) {
        bySegment.set(g.segment, Math.round(((bySegment.get(g.segment) ?? 0) + g.amount) * 100) / 100)
      }
    } else {
      const seg = segmentForBillingMode(inv.billing_mode)
      bySegment.set(seg, Math.round(((bySegment.get(seg) ?? 0) + collectFor(inv.id)) * 100) / 100)
    }
  }
  for (const [seg, segAmount] of bySegment) {
    if (segAmount <= 0) continue
    try {
      await postJournalEntry(supabase, {
        transactionDate: payload.paymentDate,
        description: `PV ${voucherNo}: ${description} [${seg}]`,
        referenceType: 'payment_voucher',
        referenceId: pv.id,
        segment: seg,
        lines: [
          { accountCode: bankGlCode, debit: segAmount, description: `Bank deposit — ${voucherNo}` },
          { accountCode: arCode, credit: segAmount, description: `Payment received — ${payeeName}` },
        ],
        createdBy: user.id,
      })
    } catch (jeErr) {
      // Fail loud (2026-06-11 audit): a swallowed JE leaves the settlement
      // cash missing from the GL — bank-segment recon and the statements
      // silently drift until someone hunts it down.
      const msg = jeErr instanceof Error ? jeErr.message : 'unknown'
      throw new Error(`Receipt ${voucherNo} created but settlement GL posting failed (segment ${seg}): ${msg}`)
    }
  }

  // Mark every invoice paid + link to this voucher (race-guarded on issued).
  // PARTIAL receipts skip this on purpose — the invoice stays 'issued' with a
  // reduced balance until receipts cover the full total.
  // NOTE: the credit_dept_pool_on_invoice_paid trigger does NOT fire here — it
  // keys off payment_vouchers.reference_type='invoice' + reference_id, which a
  // consolidated voucher (invoice_id NULL, many invoices) deliberately leaves
  // unset. Dept-pool attribution is handled by the per-invoice adjustPool loop
  // above instead.
  if (!check.isPartial) {
    const { error: updErr } = await supabase
      .from('invoices')
      .update({ status: 'paid', settlement_voucher_id: pv.id } as never)
      .in('id', invoices.map((i) => i.id))
      .eq('status', 'issued')
    if (updErr) throw new Error(`invoice status update failed: ${updErr.message}`)
  }

  revalidatePath('/billing')
  revalidatePath('/statements')
  revalidatePath('/payments')
  revalidatePath('/dashboard')

  return { voucherId: pv.id, voucherNo, settledCount: invoices.length, total, isPartial: check.isPartial }
}

// ─── Approve / Issue Invoice (Finance — draft → issued) ────────────────────

// ─── Consolidated payroll invoice (2026-07-03) ───────────────────────────────
// One draft invoice per subsidiary combining HR + Finance + Director Office.
// Each line carries its own gl_segment (invoice_lines.segment) so issue /
// settlement / P&L route PER LINE, not by the invoice-level billing_mode.
// The HV own-share row (company_id IS NULL) is never billed.

interface AllocationRpcRow {
  department_name: string
  company_id: string | null
  company_name: string
  company_short_code: string
  salary_amount: number | string
  allowance_amount: number | string
  epf_amount: number | string
  socso_amount: number | string
  eis_amount: number | string
}

// The departments a payroll invoice bills, by the department registry (2026-11-03): a literal of four dropped any
// department added later, and a cost-center department that payroll is moved into bills it on to the companies too.
// Those four keep their place on the invoice; any other follows them.
const PAYROLL_DEPT_ORDER: string[] = ['hr', 'finance', 'director_office', 'it']
const payrollDeptRank = (segment: string) => {
  const at = PAYROLL_DEPT_ORDER.indexOf(segment)
  return at < 0 ? PAYROLL_DEPT_ORDER.length : at
}

/** Department name → its segment for the payroll invoices: the five cores, then the registry (read here, so a cold
 *  instance does not fold IT away). A department with no pool of its own answers nothing and bills nothing. */
async function payrollSegmentOf(
  supabase: Awaited<ReturnType<typeof createClient>>,
): Promise<(departmentName: string) => string | undefined> {
  const extra = extraDeptNameToSegment(await primeDeptRegistryFromDb(supabase))
  return (departmentName) => deptNameToSegment(departmentName, extra)
}

export interface ConsolidatedCompanyPreview {
  companyId: string
  shortCode: string
  name: string
  groups: DeptComponentGroup[]
  total: number
}

function groupPayrollAllocation(
  rows: AllocationRpcRow[],
  segmentOf: (departmentName: string) => string | undefined,
): ConsolidatedCompanyPreview[] {
  const byCompany = new Map<string, ConsolidatedCompanyPreview>()
  for (const r of rows) {
    if (!r.company_id) continue // HV own-share — never billed
    const seg = segmentOf(r.department_name)
    if (!seg) continue // a department with no pool of its own
    let entry = byCompany.get(r.company_id)
    if (!entry) {
      entry = { companyId: r.company_id, shortCode: r.company_short_code, name: r.company_name, groups: [], total: 0 }
      byCompany.set(r.company_id, entry)
    }
    entry.groups.push({
      deptLabel: PAYROLL_SEGMENT_LABEL[seg as PayrollSegment] ?? r.department_name,
      segment: seg as PayrollSegment,
      components: {
        salary: Number(r.salary_amount ?? 0),
        allowance: Number(r.allowance_amount ?? 0),
        epf: Number(r.epf_amount ?? 0),
        socso: Number(r.socso_amount ?? 0),
        eis: Number(r.eis_amount ?? 0),
      },
    })
  }
  const out = [...byCompany.values()]
  for (const c of out) {
    c.groups.sort((a, b) => payrollDeptRank(a.segment) - payrollDeptRank(b.segment))
    const grand = c.groups.reduce((s, g) => {
      const k = g.components
      return s + k.salary + k.allowance + k.epf + k.socso + k.eis
    }, 0)
    c.total = Math.round(grand * 100) / 100
  }
  out.sort((a, b) => a.shortCode.localeCompare(b.shortCode))
  return out
}

/** The month's payroll invoices as the review modal shows them (2026-11-03):
 *  the companies', the internal invoices for payroll moved between departments
 *  (sender → receiver, no names), and what each receiver keeps. */
export interface PayrollInvoicesPreview {
  companies: ConsolidatedCompanyPreview[]
  internal: Array<{ from: string; to: string; amount: number }>
  staysIn: Array<{ department: string; amount: number }>
}

/** Preview for the review modal: what one consolidated invoice per subsidiary
 *  will contain for the given period, the internal invoices beside them, and
 *  what stays in a receiving department. Reads live HR allocation; no writes. */
export async function fetchConsolidatedPayrollPreview(
  periodMonth: string,
): Promise<PayrollInvoicesPreview> {
  await requirePermission('billing')
  const supabase = await createClient()
  const period = dayjs(periodMonth).startOf('month').format('YYYY-MM-DD')
  const [{ data, error }, { data: moves, error: movesErr }, { data: summary, error: summaryErr }] = await Promise.all([
    supabase.rpc('get_staff_billing_allocation', { p_period_month: period }),
    supabase.rpc('get_staff_dept_moves_allocation', { p_period_month: period }),
    supabase.rpc('get_payroll_moves_summary', { p_period_month: period }),
  ])
  if (error) throw new Error(`Failed to load payroll allocation: ${error.message}`)
  if (movesErr) throw new Error(`Failed to load the payroll moved between departments: ${movesErr.message}`)
  if (summaryErr) throw new Error(`Failed to load what stays in the departments: ${summaryErr.message}`)
  const r2 = (n: number) => Math.round(n * 100) / 100
  return {
    companies: groupPayrollAllocation((data ?? []) as unknown as AllocationRpcRow[], await payrollSegmentOf(supabase)),
    internal: ((moves ?? []) as unknown as DeptMoveRpcRow[])
      .map((m) => ({ from: m.from_department_name, to: m.to_department_name, amount: r2(Number(m.amount)) }))
      .filter((m) => m.amount > 0)
      .sort((a, b) => a.to.localeCompare(b.to) || a.from.localeCompare(b.from)),
    staysIn: ((summary ?? []) as Array<{ department_name: string; stays: number | string }>)
      .map((s) => ({ department: s.department_name, amount: r2(Number(s.stays)) }))
      .filter((s) => s.amount > 0.005),
  }
}

/** Generate one DRAFT consolidated invoice per subsidiary for the period, and
 *  the internal invoices for payroll moved between departments.
 *  Amounts come server-side from get_staff_billing_allocation (authoritative);
 *  `categoryCode` is the user-chosen revenue category applied to every line
 *  (default 5050 in the UI). Idempotent — clears its own drafts first. */
export async function generateConsolidatedPayrollInvoices(
  periodMonth: string,
  categoryCode: string | null,
): Promise<{ generated: number; companies: string[]; receivers: string[] }> {
  const user = await requireActionOn('/invoices/[id]', 'billing', 'create')
  const supabase = await createClient()
  const period = dayjs(periodMonth).startOf('month').format('YYYY-MM-DD')
  await assertPeriodOpen(supabase, period)

  const { data, error } = await supabase.rpc('get_staff_billing_allocation', {
    p_period_month: period,
  })
  if (error) throw new Error(`Failed to load payroll allocation: ${error.message}`)
  const companies = groupPayrollAllocation((data ?? []) as unknown as AllocationRpcRow[], await payrollSegmentOf(supabase))

  // Idempotent: clear the period's DRAFT company invoices (+ their lines) so
  // re-running regenerates cleanly. Issued/paid are untouched, and so are the
  // drafts this did not make (2026-11-03): the own-share invoice to Venture
  // Office and the internal invoices are billed to departments, and a top-up
  // carries the adjustment marker — each has its own generate.
  const { data: existing } = await supabase
    .from('invoices')
    .select('id')
    .eq('period_month', period)
    .eq('billing_mode', 'payroll_consolidated')
    .eq('billable_to_type', 'subsidiary')
    .not('description', 'like', `%${ADJUSTMENT_MARKER}%`)
    .eq('status', 'draft')
  const existingIds = (existing ?? []).map((r) => r.id as string)
  if (existingIds.length > 0) {
    await supabase.from('invoice_lines').delete().in('invoice_id', existingIds)
    await supabase.from('invoices').delete().in('id', existingIds).eq('status', 'draft')
  }

  // A company already billed this month (issued, paid, netted — a top-up aside) gets no second draft: Generate run
  // again, as the reconciliation's "void and generate again" asks, re-drafts only what has no live invoice — Approve
  // all would otherwise bill it twice (the review, 2026-11-03). A gap on a billed one is the reconciliation's.
  const { data: billedRows, error: billedErr } = await supabase
    .from('invoices')
    .select('company_id')
    .eq('period_month', period)
    .eq('billing_mode', 'payroll_consolidated')
    .eq('billable_to_type', 'subsidiary')
    .not('description', 'like', `%${ADJUSTMENT_MARKER}%`)
    .in('status', [...BILLED_STATUSES])
  if (billedErr) throw new Error(`Failed to read the month's payroll invoices: ${billedErr.message}`)
  const billedCompanies = new Set((billedRows ?? []).map((r) => r.company_id as string))

  const periodShort = periodShortLabel(period)
  const invoiceDate = dayjs(period).endOf('month').format('YYYY-MM-DD')
  const category = categoryCode && categoryCode.trim() ? categoryCode.trim() : null

  const generatedCompanies: string[] = []
  for (const c of companies) {
    if (billedCompanies.has(c.companyId)) continue
    const lines = buildConsolidatedInvoiceLines(c.groups, periodShort)
    if (lines.length === 0) continue
    const total = Math.round(lines.reduce((s, l) => s + l.amount, 0) * 100) / 100

    const { data: invoiceNo, error: mintErr } = await supabase.rpc('mint_invoice_no', {
      p_period: period,
    })
    if (mintErr || !invoiceNo) {
      throw new Error(`Failed to mint invoice number: ${mintErr?.message ?? 'unknown'}`)
    }

    const { data: created, error: invErr } = await supabase
      .from('invoices')
      .insert({
        invoice_no: invoiceNo as string,
        period_month: period,
        billing_mode: 'payroll_consolidated',
        // Header category NULL — issue fans out per line (each line carries the
        // chosen category + its own segment).
        category_code: null,
        base_amount: total,
        total_amount: total,
        status: 'draft',
        invoice_date: invoiceDate,
        due_date: null,
        description: `Payroll cost share — ${periodShort}`,
        created_by: user.id,
        billable_to_type: 'subsidiary',
        company_id: c.companyId,
      })
      .select('id')
      .single()
    if (invErr || !created) {
      throw new Error(
        `Failed to create consolidated invoice for ${c.shortCode}: ${invErr?.message ?? 'unknown'}`,
      )
    }

    const { error: linesErr } = await supabase.from('invoice_lines').insert(
      lines.map((l, i) => ({
        invoice_id: created.id,
        line_no: i + 1,
        description: l.description,
        amount: l.amount,
        category_code: category,
        segment: l.segment,
      })),
    )
    if (linesErr) {
      await supabase.from('invoices').delete().eq('id', created.id).eq('status', 'draft')
      throw new Error(
        `Failed to insert lines for ${c.shortCode} (rolled back): ${linesErr.message}`,
      )
    }
    generatedCompanies.push(c.shortCode)
  }

  const { receivers } = await makeDeptMoveInvoices(supabase, user.id, period, category)

  revalidatePath('/billing')
  revalidatePath('/statements')
  return { generated: generatedCompanies.length + receivers.length, companies: generatedCompanies, receivers }
}

// ─── Payroll moved to another department (2026-11-03, method B) ─────────────
// HR moves part of a person's cost to another department (hr_staff_dept_moves),
// and the move is billed (the user: "这就是我说的转过去要开单"): one internal
// invoice per receiving department, with the month's payroll invoices — the
// sending departments' lines by cost item, no names. Its shape and paths are
// the own-share invoice's, billed to the receiver instead of Venture Office:
// issued, the sender recovers in its segment and the receiver bears it in its
// own; settled by netting. Its drafts carry the month's marker in reference_no
// so a second Generate replaces them, and only them.

const deptMoveMarker = (period: string) => `DPM-${dayjs(period).format('YYYYMM')}`

interface DeptMoveRpcRow {
  from_department_id: string
  from_department_name: string
  to_department_id: string
  to_department_name: string
  staff_count: number
  amount: number | string
  salary_amount: number | string
  allowance_amount: number | string
  epf_amount: number | string
  socso_amount: number | string
  eis_amount: number | string
}

async function makeDeptMoveInvoices(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  period: string,
  category: string | null,
): Promise<{ receivers: string[] }> {
  const { data, error } = await supabase.rpc('get_staff_dept_moves_allocation', { p_period_month: period })
  if (error) throw new Error(`Failed to load the payroll moved between departments: ${error.message}`)
  const moves = (data ?? []) as unknown as DeptMoveRpcRow[]
  const marker = deptMoveMarker(period)

  // A top-up carries the marker too (the reconciliation's), with the adjustment's words: it stays.
  const { data: existing, error: existingErr } = await supabase
    .from('invoices')
    .select('id')
    .eq('period_month', period)
    .eq('billing_mode', 'payroll_consolidated')
    .eq('billable_to_type', 'dept_pool')
    .eq('reference_no', marker)
    .not('description', 'like', `%${ADJUSTMENT_MARKER}%`)
    .eq('status', 'draft')
  if (existingErr) throw new Error(`Failed to read the month's internal drafts: ${existingErr.message}`)
  const existingIds = (existing ?? []).map((r) => r.id as string)
  if (existingIds.length > 0) {
    await supabase.from('invoice_lines').delete().in('invoice_id', existingIds)
    await supabase.from('invoices').delete().in('id', existingIds).eq('status', 'draft')
  }
  if (moves.length === 0) return { receivers: [] }

  // A receiver already billed this month (its internal invoice issued, paid or netted) gets no second draft — as the
  // companies' Generate: after "void the internal invoice and generate again" only the voided one is drafted again.
  const { data: billedRows, error: billedErr } = await supabase
    .from('invoices')
    .select('billable_to_department_id')
    .eq('period_month', period)
    .eq('billing_mode', 'payroll_consolidated')
    .eq('billable_to_type', 'dept_pool')
    .eq('reference_no', marker)
    .not('description', 'like', `%${ADJUSTMENT_MARKER}%`)
    .in('status', [...BILLED_STATUSES])
  if (billedErr) throw new Error(`Failed to read the month's internal invoices: ${billedErr.message}`)
  const billedReceivers = new Set((billedRows ?? []).map((r) => r.billable_to_department_id as string))

  // Each sender bills on its own segment, read off the department itself — IT
  // and any department added later included (HR's line needs one to save).
  const { data: senders, error: sendersErr } = await supabase
    .from('departments')
    .select('id, segment_key')
    .in('id', [...new Set(moves.map((m) => m.from_department_id))])
  if (sendersErr) throw new Error(`Failed to read the sending departments: ${sendersErr.message}`)
  const segmentOf = new Map((senders ?? []).map((d) => [d.id as string, (d.segment_key as string | null) ?? null]))

  const byReceiver = new Map<string, { name: string; groups: DeptComponentGroup[] }>()
  for (const m of moves) {
    const segment = segmentOf.get(m.from_department_id)
    if (!segment) {
      throw new Error(`${m.from_department_name} has no pool of its own — its payroll cannot be billed to ${m.to_department_name}`)
    }
    const receiver = byReceiver.get(m.to_department_id) ?? { name: m.to_department_name, groups: [] }
    byReceiver.set(m.to_department_id, receiver)
    receiver.groups.push({
      deptLabel: PAYROLL_SEGMENT_LABEL[segment as PayrollSegment] ?? m.from_department_name,
      segment: segment as PayrollSegment,
      components: {
        salary: Number(m.salary_amount ?? 0),
        allowance: Number(m.allowance_amount ?? 0),
        epf: Number(m.epf_amount ?? 0),
        socso: Number(m.socso_amount ?? 0),
        eis: Number(m.eis_amount ?? 0),
      },
    })
  }

  const periodShort = periodShortLabel(period)
  const invoiceDate = dayjs(period).endOf('month').format('YYYY-MM-DD')
  const receivers: string[] = []
  for (const [departmentId, receiver] of byReceiver) {
    if (billedReceivers.has(departmentId)) continue
    const lines = buildConsolidatedInvoiceLines(receiver.groups, periodShort)
    if (lines.length === 0) continue
    const total = Math.round(lines.reduce((s, l) => s + l.amount, 0) * 100) / 100

    const { data: invoiceNo, error: mintErr } = await supabase.rpc('mint_invoice_no', { p_period: period })
    if (mintErr || !invoiceNo) {
      throw new Error(`Failed to mint invoice number: ${mintErr?.message ?? 'unknown'}`)
    }
    const { data: created, error: invErr } = await supabase
      .from('invoices')
      .insert({
        invoice_no: invoiceNo as string,
        period_month: period,
        billing_mode: 'payroll_consolidated',
        category_code: null, // issue fans out per line, as the own-share invoice
        base_amount: total,
        total_amount: total,
        status: 'draft',
        invoice_date: invoiceDate,
        due_date: null,
        description: `Payroll cost moved in — ${periodShort}`,
        reference_no: marker,
        created_by: userId,
        billable_to_type: 'dept_pool',
        billable_to_department_id: departmentId,
        company_id: null,
      })
      .select('id')
      .single()
    if (invErr || !created) {
      throw new Error(`Failed to create the internal invoice to ${receiver.name}: ${invErr?.message ?? 'unknown'}`)
    }
    const { error: linesErr } = await supabase.from('invoice_lines').insert(
      lines.map((l, i) => ({
        invoice_id: created.id,
        line_no: i + 1,
        description: l.description,
        amount: l.amount,
        category_code: category,
        segment: l.segment,
      })),
    )
    if (linesErr) {
      await supabase.from('invoices').delete().eq('id', created.id).eq('status', 'draft')
      throw new Error(`Failed to insert the lines to ${receiver.name} (rolled back): ${linesErr.message}`)
    }
    receivers.push(receiver.name)
  }
  return { receivers }
}

/** The month's internal invoices alone, one DRAFT per receiving department
 *  (the payroll invoices' Generate makes them too). Idempotent. */
export async function generateDeptMoveInvoices(
  periodMonth: string,
  categoryCode: string | null,
): Promise<{ generated: number; receivers: string[] }> {
  const user = await requireActionOn('/invoices/[id]', 'billing', 'create')
  const supabase = await createClient()
  const period = dayjs(periodMonth).startOf('month').format('YYYY-MM-DD')
  await assertPeriodOpen(supabase, period)
  const category = categoryCode && categoryCode.trim() ? categoryCode.trim() : null
  const { receivers } = await makeDeptMoveInvoices(supabase, user.id, period, category)
  revalidatePath('/billing')
  revalidatePath('/statements')
  return { generated: receivers.length, receivers }
}

// ─── 对数补差 · Payroll billing reconciliation (user 2026-09-04) ─────────────
// Born from the Aug'26 case: HR corrected payroll AFTER the consolidated
// invoices were issued (Director Office +569.80), leaving three subsidiaries
// under-billed by 497.39 total. This compares live allocation vs what the
// period's issued/paid consolidated invoices billed, per segment, and tops up
// the gap with ONE adjustment invoice per company in the SAME consolidated
// format (per-segment lines → identical issue/settle/P&L routing). Over-billed
// segments are report-only: consolidated invoices take no credit notes.

const ADJUSTMENT_MARKER = '· adjustment'
const BILLED_STATUSES = ['issued', 'paid', 'paid_via_netting'] as const

type BillingClient = Awaited<ReturnType<typeof createClient>>

/** The lines of these invoices as billed rows, each under its invoice's payer. */
async function billedLinesOf(
  supabase: BillingClient,
  payerByInvoice: Map<string, string>,
): Promise<BilledRow[]> {
  const invoiceIds = [...payerByInvoice.keys()]
  if (invoiceIds.length === 0) return []
  const { data: lines, error } = await supabase
    .from('invoice_lines')
    .select('invoice_id, segment, amount, description')
    .in('invoice_id', invoiceIds)
  if (error) throw new Error(`Failed to load invoice lines: ${error.message}`)
  const billed: BilledRow[] = []
  for (const l of lines ?? []) {
    const companyId = payerByInvoice.get(l.invoice_id as string)
    if (!companyId || !l.segment) continue
    billed.push({
      companyId,
      segment: l.segment as string,
      amount: Number(l.amount),
      component: componentOfLine(l.description as string | null),
    })
  }
  return billed
}

async function loadCompanyBillingDeltas(supabase: BillingClient, period: string): Promise<CompanyBillingDelta[]> {
  const [{ data: alloc, error: allocErr }, { data: invs, error: invErr }, { data: cos }] =
    await Promise.all([
      supabase.rpc('get_staff_billing_allocation', { p_period_month: period }),
      supabase
        .from('invoices')
        .select('id, company_id')
        .eq('period_month', period)
        .eq('billing_mode', 'payroll_consolidated')
        .eq('billable_to_type', 'subsidiary')
        .in('status', [...BILLED_STATUSES]),
      supabase.from('companies').select('id, short_code, name'),
    ])
  if (allocErr) throw new Error(`Failed to load payroll allocation: ${allocErr.message}`)
  if (invErr) throw new Error(`Failed to load consolidated invoices: ${invErr.message}`)

  const segmentOf = await payrollSegmentOf(supabase)
  const should: ShouldBillRow[] = []
  for (const r of (alloc ?? []) as unknown as AllocationRpcRow[]) {
    if (!r.company_id) continue // HV own-share — never billed to a subsidiary
    const seg = segmentOf(r.department_name)
    if (!seg) continue
    should.push({
      companyId: r.company_id,
      shortCode: r.company_short_code,
      name: r.company_name,
      segment: seg,
      deptLabel: PAYROLL_SEGMENT_LABEL[seg as PayrollSegment] ?? r.department_name,
      amount:
        Number(r.salary_amount ?? 0) +
        Number(r.allowance_amount ?? 0) +
        Number(r.epf_amount ?? 0) +
        Number(r.socso_amount ?? 0) +
        Number(r.eis_amount ?? 0),
      components: {
        salary: Number(r.salary_amount ?? 0),
        allowance: Number(r.allowance_amount ?? 0),
        epf: Number(r.epf_amount ?? 0),
        socso: Number(r.socso_amount ?? 0),
        eis: Number(r.eis_amount ?? 0),
      },
    })
  }

  const billed = await billedLinesOf(
    supabase,
    new Map((invs ?? []).map((i) => [i.id as string, i.company_id as string])),
  )
  const companyMetaById = new Map(
    (cos ?? []).map((c) => [
      c.id as string,
      { shortCode: ((c.short_code as string | null) ?? (c.name as string)) || '—', name: c.name as string },
    ]),
  )
  return computeBillingDeltas(should, billed, PAYROLL_SEGMENT_LABEL, companyMetaById)
}

/** Payroll moved between departments (2026-11-03): what each receiver should be
 *  billed is the moves now, by the sender's segment and item; what it was billed
 *  is its issued / paid internal invoices of the month (the marker), top-ups
 *  included. A receiver's row is keyed by its department id. */
async function loadDeptMoveBillingDeltas(supabase: BillingClient, period: string): Promise<CompanyBillingDelta[]> {
  const [{ data: moveData, error: movesErr }, { data: invs, error: invErr }] = await Promise.all([
    supabase.rpc('get_staff_dept_moves_allocation', { p_period_month: period }),
    supabase
      .from('invoices')
      .select('id, billable_to_department_id')
      .eq('period_month', period)
      .eq('billing_mode', 'payroll_consolidated')
      .eq('billable_to_type', 'dept_pool')
      .eq('reference_no', deptMoveMarker(period))
      .in('status', [...BILLED_STATUSES]),
  ])
  if (movesErr) throw new Error(`Failed to load the payroll moved between departments: ${movesErr.message}`)
  if (invErr) throw new Error(`Failed to load the internal invoices: ${invErr.message}`)
  const moves = (moveData ?? []) as unknown as DeptMoveRpcRow[]
  const payerByInvoice = new Map((invs ?? []).map((i) => [i.id as string, i.billable_to_department_id as string]))

  const deptIds = [
    ...new Set([...moves.flatMap((m) => [m.from_department_id, m.to_department_id]), ...payerByInvoice.values()]),
  ]
  const { data: depts, error: deptsErr } = deptIds.length
    ? await supabase.from('departments').select('id, name, segment_key').in('id', deptIds)
    : { data: [], error: null }
  if (deptsErr) throw new Error(`Failed to read the departments: ${deptsErr.message}`)
  const deptById = new Map(
    (depts ?? []).map((d) => [d.id as string, { name: d.name as string, segment: (d.segment_key as string | null) ?? null }]),
  )

  // A sender the payroll labels do not name (Marketing) goes by its own name, as on the internal invoice.
  const labelBySegment: Record<string, string> = { ...PAYROLL_SEGMENT_LABEL }
  const should: ShouldBillRow[] = []
  for (const m of moves) {
    const segment = deptById.get(m.from_department_id)?.segment
    if (!segment) continue // no pool of its own: Generate refuses it, nothing was billed
    labelBySegment[segment] ??= m.from_department_name
    const components = {
      salary: Number(m.salary_amount ?? 0),
      allowance: Number(m.allowance_amount ?? 0),
      epf: Number(m.epf_amount ?? 0),
      socso: Number(m.socso_amount ?? 0),
      eis: Number(m.eis_amount ?? 0),
    }
    should.push({
      companyId: m.to_department_id,
      shortCode: m.to_department_name,
      name: m.to_department_name,
      segment,
      deptLabel: labelBySegment[segment],
      amount: componentsTotal(components),
      components,
    })
  }

  const billed = await billedLinesOf(supabase, payerByInvoice)
  const metaById = new Map([...deptById].map(([id, d]) => [id, { shortCode: d.name, name: d.name }]))
  return computeBillingDeltas(should, billed, labelBySegment, metaById)
}

/** HOUZS Venture's own share (2026-11-03 — the user: "做b"): what each department's leftover is now
 *  (get_staff_own_share_allocation) against what the month's issued / paid own-share invoices to Venture Office billed.
 *  The bill-back is picked per run, so only the segments those invoices carry are compared; with none issued there is
 *  nothing to compare — a missing own-share invoice is its own Generate's. One row, keyed by Venture Office's id. */
async function loadOwnShareBillingDeltas(supabase: BillingClient, period: string): Promise<CompanyBillingDelta[]> {
  const { data: vo, error: voErr } = await supabase
    .from('departments')
    .select('id, name')
    .eq('is_internal', true)
    .eq('name', 'Venture Office')
    .maybeSingle()
  if (voErr) throw new Error(`Failed to read Venture Office: ${voErr.message}`)
  if (!vo?.id) return []
  const ventureOfficeId = vo.id as string
  const { data: invs, error: invErr } = await supabase
    .from('invoices')
    .select('id')
    .eq('period_month', period)
    .eq('billing_mode', 'payroll_consolidated')
    .eq('billable_to_type', 'dept_pool')
    .eq('billable_to_department_id', ventureOfficeId)
    .in('status', [...BILLED_STATUSES])
  if (invErr) throw new Error(`Failed to load the own-share invoices: ${invErr.message}`)
  const billed = await billedLinesOf(supabase, new Map((invs ?? []).map((i) => [i.id as string, ventureOfficeId])))
  if (billed.length === 0) return []

  const { data, error } = await supabase.rpc('get_staff_own_share_allocation' as never, { p_period_month: period } as never)
  if (error) throw new Error(`Failed to load own-share allocation: ${error.message}`)
  const billedSegments = new Set(billed.map((b) => b.segment))
  const labelBySegment: Record<string, string> = { ...PAYROLL_SEGMENT_LABEL }
  const should: ShouldBillRow[] = groupOwnShareAllocation((data ?? []) as unknown as OwnShareRpcRow[], billedSegments).map((g) => {
    labelBySegment[g.segment] ??= g.deptLabel
    return {
      companyId: ventureOfficeId,
      shortCode: 'Venture Office',
      name: 'Venture Office',
      segment: g.segment,
      deptLabel: g.deptLabel,
      amount: componentsTotal(g.components),
      components: g.components,
    }
  })
  return computeBillingDeltas(should, billed, labelBySegment, new Map([[ventureOfficeId, { shortCode: 'Venture Office', name: 'Venture Office' }]]))
}

async function loadPayrollBillingDeltas(supabase: BillingClient, period: string): Promise<PayrollBillingDeltas> {
  const [companies, departments, ownShare] = await Promise.all([
    loadCompanyBillingDeltas(supabase, period),
    loadDeptMoveBillingDeltas(supabase, period),
    loadOwnShareBillingDeltas(supabase, period),
  ])
  return { companies, departments, ownShare }
}

/** Read-only preview: per-company and per-receiving-department 已开 vs 应开 vs 差额 for the period. */
export async function fetchPayrollBillingDelta(
  periodMonth: string,
): Promise<PayrollBillingDeltas> {
  await requirePermission('billing')
  const supabase = await createClient()
  const period = dayjs(periodMonth).startOf('month').format('YYYY-MM-DD')
  return loadPayrollBillingDeltas(supabase, period)
}

/** The one category these invoices' lines carry — the adjustment reuses it.
 *  Refuses on ambiguity rather than guessing a P&L account. */
async function categoryOfLines(supabase: BillingClient, invoiceIds: string[], refusal: (found: string) => string): Promise<string> {
  const { data: catRows, error: catErr } = invoiceIds.length
    ? await supabase.from('invoice_lines').select('category_code').in('invoice_id', invoiceIds)
    : { data: [], error: null }
  if (catErr) throw new Error(`Failed to read original invoice categories: ${catErr.message}`)
  const categories = [...new Set((catRows ?? []).map((r) => r.category_code as string | null).filter(Boolean))]
  if (categories.length !== 1) throw new Error(refusal(categories.join(', ') || 'none'))
  return categories[0] as string
}

/** A segment's gaps as adjustment lines — itemised like the original invoice
 *  (user 2026-09-29), so the payer sees Salary / Allowance / EPF / SOCSO / EIS
 *  rather than one lump. componentDeltas already sums to the segment gap to the
 *  sen; when it is null the split could not be read, and one line is still right. */
function adjustmentLines(d: CompanyBillingDelta, periodShort: string) {
  return d.segments
    .filter((s) => s.delta > 0.005)
    .flatMap((s) =>
      s.componentDeltas
        ? s.componentDeltas.map((c) => ({
            description: `${s.deptLabel} ${c.label} adjustment - ${periodShort}`,
            amount: c.amount,
            segment: s.segment as PayrollSegment,
          }))
        : [
            {
              description: `${s.deptLabel} payroll adjustment - ${periodShort}`,
              amount: Math.round(s.delta * 100) / 100,
              segment: s.segment as PayrollSegment,
            },
          ],
    )
}

/** Create one DRAFT adjustment invoice per under-billed subsidiary, and one per
 *  under-billed receiving department (an internal invoice, the month's marker
 *  on it) — the same payroll_consolidated format as the originals. Deltas are
 *  recomputed server-side; the client's preview is display-only. */
export async function generatePayrollAdjustmentInvoices(
  periodMonth: string,
): Promise<{ generated: string[]; overBilled: string[]; missingInvoice: string[] }> {
  const user = await requireActionOn('/invoices/[id]', 'billing', 'create')
  const supabase = await createClient()
  const period = dayjs(periodMonth).startOf('month').format('YYYY-MM-DD')
  await assertPeriodOpen(supabase, period)

  const { companies, departments, ownShare } = await loadPayrollBillingDeltas(supabase, period)
  const underBilled = (rows: CompanyBillingDelta[]) => rows.filter((d) => d.hasIssuedInvoice && d.positiveTotal > 0.005)
  const eligibleCompanies = underBilled(companies)
  const eligibleDepts = underBilled(departments)
  const eligibleOwnShare = underBilled(ownShare)
  const overBilled = [...companies, ...departments, ...ownShare].filter((d) => d.negatives.length > 0).map((d) => d.shortCode)
  const missingInvoice = [...companies, ...departments]
    .filter((d) => !d.hasIssuedInvoice && d.positiveTotal > 0.005)
    .map((d) => d.shortCode)
  if (eligibleCompanies.length === 0 && eligibleDepts.length === 0 && eligibleOwnShare.length === 0) {
    throw new Error('没有需要补开的差额 — nothing under-billed on issued invoices for this period.')
  }

  // Adjustment lines reuse the category the originals were issued with.
  const originalIds = async (billableToType: 'subsidiary' | 'dept_pool', toDepartment?: string) => {
    let q = supabase
      .from('invoices')
      .select('id')
      .eq('period_month', period)
      .eq('billing_mode', 'payroll_consolidated')
      .eq('billable_to_type', billableToType)
    if (toDepartment) q = q.eq('billable_to_department_id', toDepartment)
    else if (billableToType === 'dept_pool') q = q.eq('reference_no', deptMoveMarker(period))
    const { data, error } = await q.in('status', [...BILLED_STATUSES])
    if (error) throw new Error(`Failed to load original invoices: ${error.message}`)
    return (data ?? []).map((r) => r.id as string)
  }
  const companyCategory = eligibleCompanies.length
    ? await categoryOfLines(
        supabase,
        await originalIds('subsidiary'),
        (found) => `原发票的 revenue category 不唯一 (${found}) — 无法自动选账，请找 Finance 手动处理。`,
      )
    : null
  const deptCategory = eligibleDepts.length
    ? await categoryOfLines(
        supabase,
        await originalIds('dept_pool'),
        (found) => `The internal invoices carry more than one category (${found}) — Finance tops them up by hand.`,
      )
    : null
  const ownShareCategory = eligibleOwnShare.length
    ? await categoryOfLines(
        supabase,
        await originalIds('dept_pool', eligibleOwnShare[0].companyId),
        (found) => `The own-share invoice carries more than one category (${found}) — Finance tops it up by hand.`,
      )
    : null

  const periodShort = periodShortLabel(period)
  const companyDescription = `Payroll cost share — ${periodShort} ${ADJUSTMENT_MARKER}`
  const deptDescription = `Payroll cost moved in — ${periodShort} ${ADJUSTMENT_MARKER}`
  const ownShareDescription = `HV own-share payroll — ${periodShort} ${ADJUSTMENT_MARKER}`

  // Idempotent: re-running replaces prior UN-issued adjustment drafts.
  const { data: priorDrafts } = await supabase
    .from('invoices')
    .select('id')
    .eq('period_month', period)
    .eq('billing_mode', 'payroll_consolidated')
    .eq('status', 'draft')
    .in('description', [companyDescription, deptDescription, ownShareDescription])
  const priorIds = (priorDrafts ?? []).map((r) => r.id as string)
  if (priorIds.length > 0) {
    await supabase.from('invoice_lines').delete().in('invoice_id', priorIds)
    await supabase.from('invoices').delete().in('id', priorIds).eq('status', 'draft')
  }

  const invoiceDate = dayjs(period).endOf('month').format('YYYY-MM-DD')
  const generated: string[] = []
  const draftAdjustment = async (
    d: CompanyBillingDelta,
    category: string,
    payer: { description: string; billable_to_type: 'subsidiary' | 'dept_pool'; company_id: string | null; billable_to_department_id?: string; reference_no?: string },
  ) => {
    const lines = adjustmentLines(d, periodShort)
    const total = Math.round(lines.reduce((s, l) => s + l.amount, 0) * 100) / 100
    if (lines.length === 0 || total <= 0) return

    const { data: invoiceNo, error: mintErr } = await supabase.rpc('mint_invoice_no', {
      p_period: period,
    })
    if (mintErr || !invoiceNo) {
      throw new Error(`Failed to mint invoice number: ${mintErr?.message ?? 'unknown'}`)
    }

    const { data: created, error: invErr } = await supabase
      .from('invoices')
      .insert({
        invoice_no: invoiceNo as string,
        period_month: period,
        billing_mode: 'payroll_consolidated',
        category_code: null, // issue fans out per line, same as the originals
        base_amount: total,
        total_amount: total,
        status: 'draft',
        invoice_date: invoiceDate,
        due_date: null,
        created_by: user.id,
        ...payer,
      })
      .select('id')
      .single()
    if (invErr || !created) {
      throw new Error(
        `Failed to create adjustment invoice for ${d.shortCode}: ${invErr?.message ?? 'unknown'}`,
      )
    }

    const { error: linesErr } = await supabase.from('invoice_lines').insert(
      lines.map((l, i) => ({
        invoice_id: created.id,
        line_no: i + 1,
        description: l.description,
        amount: l.amount,
        category_code: category,
        segment: l.segment,
      })),
    )
    if (linesErr) {
      await supabase.from('invoices').delete().eq('id', created.id).eq('status', 'draft')
      throw new Error(
        `Failed to insert lines for ${d.shortCode} (rolled back): ${linesErr.message}`,
      )
    }
    generated.push(`${invoiceNo as string} (${d.shortCode} +${total.toFixed(2)})`)
  }

  for (const d of eligibleCompanies) {
    await draftAdjustment(d, companyCategory as string, {
      description: companyDescription,
      billable_to_type: 'subsidiary',
      company_id: d.companyId,
    })
  }
  // A receiver's top-up carries the month's marker, so the next reconciliation
  // counts it as billed; Generate's own replace leaves it (its adjustment words).
  for (const d of eligibleDepts) {
    await draftAdjustment(d, deptCategory as string, {
      description: deptDescription,
      billable_to_type: 'dept_pool',
      company_id: null,
      billable_to_department_id: d.companyId,
      reference_no: deptMoveMarker(period),
    })
  }
  // HV's own share topped up on Venture Office (2026-11-03, "做b"): issued and settled as the own-share invoice.
  for (const d of eligibleOwnShare) {
    await draftAdjustment(d, ownShareCategory as string, {
      description: ownShareDescription,
      billable_to_type: 'dept_pool',
      company_id: null,
      billable_to_department_id: d.companyId,
    })
  }

  revalidatePath('/billing')
  revalidatePath('/statements')
  return { generated, overBilled, missingInvoice }
}

// ─── Own-share inter-billing to Venture (Office) (2026-07) ───────────────────
// The HV own-share of each staff-attribution dept's payroll (the portion NOT
// billed to any subsidiary) is inter-billed to the internal "Venture Office"
// pseudo-dept: each dept RECOVERS its own-share, Venture (Office) BEARS it.
// ONE consolidated invoice, billable_to_type='dept_pool' → Venture Office,
// billing_mode='payroll_consolidated', per-dept segment lines. Direction is the
// reverse of the subsidiary consolidated invoice (Venture Office pays, depts
// receive). Marketing is a direct cost centre and is excluded (its segment is
// not in OWN_SHARE_SEGMENTS). Source: get_staff_own_share_allocation RPC, which
// (unlike get_staff_billing_allocation) emits every dept's residual, including
// depts that are 100% HV-absorbed.

interface OwnShareRpcRow {
  department_name: string
  staff_count: number
  amount: number | string
  salary_amount: number | string
  allowance_amount: number | string
  epf_amount: number | string
  socso_amount: number | string
  eis_amount: number | string
}

/** The segments whose own share is inter-billed to Venture Office, per the
 *  department registry. Finance sets it in Settings → Departments; before
 *  2026-09-29 it was a literal in lib/staff-allocation.ts. */
async function ownShareBillbackSegments(
  supabase: Awaited<ReturnType<typeof createClient>>,
): Promise<Set<string>> {
  const { data, error } = await supabase
    .from('departments')
    .select('segment_key, own_share_billback')
    .eq('own_share_billback', true)
  if (error) throw new Error(`Failed to read the bill-back settings: ${error.message}`)
  return new Set(
    (data ?? [])
      .map((d) => (d as { segment_key: string | null }).segment_key)
      .filter((s): s is string => Boolean(s)),
  )
}

/** Every department with a residual this period, whether or not it bills the
 *  residual back — the dialog needs the unticked ones too. `billBack` is the
 *  registry's answer; pass a Set to filter, or null to keep them all. */
function groupOwnShareAllocation(
  rows: OwnShareRpcRow[],
  billBack: Set<string> | null,
): DeptComponentGroup[] {
  const groups: DeptComponentGroup[] = []
  for (const r of rows) {
    const seg = deptNameToSegment(r.department_name)
    // Anything the dept registry cannot map to a segment is not billable.
    if (!seg) continue
    if (billBack && !billBack.has(seg)) continue
    groups.push({
      // A department the payroll labels do not name (Marketing's own share, 2026-10-14) by its own name.
      deptLabel: PAYROLL_SEGMENT_LABEL[seg as PayrollSegment] ?? r.department_name,
      segment: seg as PayrollSegment,
      components: {
        salary: Number(r.salary_amount ?? 0),
        allowance: Number(r.allowance_amount ?? 0),
        epf: Number(r.epf_amount ?? 0),
        socso: Number(r.socso_amount ?? 0),
        eis: Number(r.eis_amount ?? 0),
      },
    })
  }
  // Biggest first: the one worth a second look before it is billed.
  groups.sort((a, b) => componentsTotal(b.components) - componentsTotal(a.components))
  return groups
}

export interface OwnShareInvoicePreview {
  /** EVERY department with a residual, ticked or not. */
  groups: DeptComponentGroup[]
  /** Total of the ticked ones only. */
  total: number
  /** Segments the registry bills back — the dialog's initial ticks. */
  billBack: string[]
}

/** Preview for the own-share review modal: the single Venture (Office) invoice's
 *  per-dept groups + grand total. Reads live own-share allocation; no writes. */
export async function fetchOwnShareInvoicePreview(periodMonth: string): Promise<OwnShareInvoicePreview> {
  await requirePermission('billing')
  const supabase = await createClient()
  const period = dayjs(periodMonth).startOf('month').format('YYYY-MM-DD')
  const { data, error } = await supabase.rpc('get_staff_own_share_allocation' as never, { p_period_month: period } as never)
  if (error) throw new Error(`Failed to load own-share allocation: ${error.message}`)
  const billBack = await ownShareBillbackSegments(supabase)
  const groups = groupOwnShareAllocation((data ?? []) as unknown as OwnShareRpcRow[], null)
  const total = Math.round(
    groups
      .filter((g) => billBack.has(g.segment))
      .reduce((s, g) => s + componentsTotal(g.components), 0) * 100,
  ) / 100
  return { groups, total, billBack: [...billBack] }
}

/** Generate ONE draft own-share invoice for the period, billed to Venture
 *  (Office). Amounts come server-side from get_staff_own_share_allocation;
 *  `categoryCode` (default 5020) applies to every line. Idempotent — clears the
 *  period's existing Venture-Office own-share draft first. */
export async function generateOwnShareInvoice(
  periodMonth: string,
  categoryCode: string | null,
  /** This run only. Omit to bill back exactly what the registry says. */
  segments?: string[] | null,
): Promise<{ generated: number; total: number }> {
  const user = await requireActionOn('/invoices/[id]', 'billing', 'create')
  const supabase = await createClient()
  const period = dayjs(periodMonth).startOf('month').format('YYYY-MM-DD')
  await assertPeriodOpen(supabase, period)

  const { data, error } = await supabase.rpc('get_staff_own_share_allocation' as never, { p_period_month: period } as never)
  if (error) throw new Error(`Failed to load own-share allocation: ${error.message}`)
  // A run may tick a department the registry leaves off (and untick one it
  // leaves on) without changing the setting — e.g. one month where HR's
  // leftover should go back to Venture Office after all.
  const billBack = segments ? new Set(segments) : await ownShareBillbackSegments(supabase)
  const groups = groupOwnShareAllocation((data ?? []) as unknown as OwnShareRpcRow[], billBack)

  const { data: ventureOffice, error: voErr } = await supabase
    .from('departments')
    .select('id')
    .eq('is_internal', true)
    .eq('name', 'Venture Office')
    .maybeSingle()
  if (voErr || !ventureOffice?.id) {
    throw new Error(`'Venture Office' pseudo-department not found${voErr ? `: ${voErr.message}` : ''}`)
  }
  const ventureOfficeId = ventureOffice.id as string

  // Idempotent: clear the period's existing DRAFT own-share invoice (dept_pool →
  // Venture Office). Filter tightly so the SUBSIDIARY consolidated drafts (same
  // billing_mode + period, but billable_to_type='subsidiary') are NOT clobbered.
  const { data: existing } = await supabase
    .from('invoices')
    .select('id')
    .eq('period_month', period)
    .eq('billing_mode', 'payroll_consolidated')
    .eq('billable_to_type', 'dept_pool')
    .eq('billable_to_department_id', ventureOfficeId)
    // A top-up (the reconciliation's, "· adjustment") stays: it is not this Generate's.
    .not('description', 'like', `%${ADJUSTMENT_MARKER}%`)
    .eq('status', 'draft')
  const existingIds = (existing ?? []).map((r) => r.id as string)
  if (existingIds.length > 0) {
    await supabase.from('invoice_lines').delete().in('invoice_id', existingIds)
    await supabase.from('invoices').delete().in('id', existingIds).eq('status', 'draft')
  }

  const periodShort = periodShortLabel(period)
  const lines = buildConsolidatedInvoiceLines(groups, periodShort)
  if (lines.length === 0) {
    revalidatePath('/billing')
    revalidatePath('/statements')
    return { generated: 0, total: 0 }
  }
  const total = Math.round(lines.reduce((s, l) => s + l.amount, 0) * 100) / 100
  const invoiceDate = dayjs(period).endOf('month').format('YYYY-MM-DD')
  const category = categoryCode && categoryCode.trim() ? categoryCode.trim() : null

  const { data: invoiceNo, error: mintErr } = await supabase.rpc('mint_invoice_no', { p_period: period })
  if (mintErr || !invoiceNo) {
    throw new Error(`Failed to mint invoice number: ${mintErr?.message ?? 'unknown'}`)
  }

  const { data: created, error: invErr } = await supabase
    .from('invoices')
    .insert({
      invoice_no: invoiceNo as string,
      period_month: period,
      billing_mode: 'payroll_consolidated',
      category_code: null,
      base_amount: total,
      total_amount: total,
      status: 'draft',
      invoice_date: invoiceDate,
      due_date: null,
      description: `HV own-share payroll — ${periodShort}`,
      created_by: user.id,
      billable_to_type: 'dept_pool',
      billable_to_department_id: ventureOfficeId,
      company_id: null,
    })
    .select('id')
    .single()
  if (invErr || !created) {
    throw new Error(`Failed to create own-share invoice: ${invErr?.message ?? 'unknown'}`)
  }

  const { error: linesErr } = await supabase.from('invoice_lines').insert(
    lines.map((l, i) => ({
      invoice_id: created.id,
      line_no: i + 1,
      description: l.description,
      amount: l.amount,
      category_code: category,
      segment: l.segment,
    })),
  )
  if (linesErr) {
    await supabase.from('invoices').delete().eq('id', created.id).eq('status', 'draft')
    throw new Error(`Failed to insert own-share lines (rolled back): ${linesErr.message}`)
  }

  revalidatePath('/billing')
  revalidatePath('/statements')
  return { generated: 1, total }
}

// ─── Payroll ▾ › Generate director payroll invoices (2026-11-04) ─────────────
//
// The user: "做进去payroll 按， 但分开按generate director payroll invoice 可以吗？". One Director OPEX draft a company
// from HR's director CTC (get_director_ctc_by_company), itemised as HR keyed it — what Create invoice › Director OPEX ›
// Several companies wrote in August and September, now one press beside the staff's payroll invoices. Idempotent: the
// month's drafts this made (its own description) are replaced; a company with any other live director invoice this
// month — issued, paid, or a draft typed by hand — is left out and said.

export interface DirectorInvoicesPreview {
  rows: DirectorCtcRow[]
  /** Companies with a live director invoice this month that Generate does not replace. */
  billed: string[]
  /** Drafts this generator made for the month, which Generate replaces. */
  drafts: number
  /** The account last month's director invoices were on, the dialog's default. */
  account: string | null
}

async function directorInvoicesThisMonth(supabase: Awaited<ReturnType<typeof createClient>>, period: string) {
  const { data, error } = await supabase
    .from('invoices')
    .select('id, company_id, status, description')
    .eq('period_month', period)
    .eq('billing_mode', 'director_attribution')
    .eq('billable_to_type', 'subsidiary')
    .neq('status', 'voided')
  if (error) throw new Error(`Failed to read this month's director invoices: ${error.message}`)
  const ours = directorInvoiceDescription(period.slice(0, 7))
  const rows = (data ?? []) as Array<{ id: string; company_id: string | null; status: string; description: string | null }>
  const drafts = rows.filter((r) => r.status === 'draft' && (r.description ?? '').trim() === ours)
  const billed = rows.filter((r) => !drafts.includes(r) && r.company_id).map((r) => r.company_id as string)
  return { drafts: drafts.map((r) => r.id), billed: [...new Set(billed)] }
}

export async function fetchDirectorInvoicesPreview(periodMonth: string): Promise<DirectorInvoicesPreview> {
  await requirePermission('billing')
  const supabase = await createClient()
  const period = dayjs(periodMonth).startOf('month').format('YYYY-MM-DD')
  const prev = dayjs(period).subtract(1, 'month').format('YYYY-MM-DD')
  const [rows, mine, { data: last }] = await Promise.all([
    fetchDirectorCtcByCompany(period),
    directorInvoicesThisMonth(supabase, period),
    supabase
      .from('invoices')
      .select('invoice_lines(category_code)')
      .eq('period_month', prev)
      .eq('billing_mode', 'director_attribution')
      .neq('status', 'voided')
      .limit(1),
  ])
  const lastLines = ((last ?? [])[0] as { invoice_lines?: Array<{ category_code: string | null }> } | undefined)?.invoice_lines ?? []
  return { rows, billed: mine.billed, drafts: mine.drafts.length, account: lastLines.find((l) => l.category_code)?.category_code ?? null }
}

export async function generateDirectorPayrollInvoices(
  periodMonth: string,
  categoryCode: string,
  /** The companies ticked; empty — none. */
  companyIds: string[],
): Promise<{ generated: string[]; skipped: string[]; total: number }> {
  await requireActionOn('/invoices/[id]', 'billing', 'create')
  const supabase = await createClient()
  const period = dayjs(periodMonth).startOf('month').format('YYYY-MM-DD')
  const month = period.slice(0, 7)
  await assertPeriodOpen(supabase, period)
  const account = categoryCode.trim()
  if (!account) throw new Error('Pick the account the director invoices are booked to')

  const [rows, mine] = await Promise.all([fetchDirectorCtcByCompany(period), directorInvoicesThisMonth(supabase, period)])
  const plan = directorInvoicePlan({ rows, month, picked: new Set(companyIds), billed: new Set(mine.billed), account })

  if (mine.drafts.length > 0) {
    await supabase.from('invoice_lines').delete().in('invoice_id', mine.drafts)
    await supabase.from('invoices').delete().in('id', mine.drafts).eq('status', 'draft')
  }

  const invoiceDate = dayjs(period).endOf('month').format('YYYY-MM-DD')
  const dueDate = dayjs(invoiceDate).add(30, 'day').format('YYYY-MM-DD')
  const generated: string[] = []
  for (const inv of plan.invoices) {
    const created = await createMultiLineInvoice({
      billableType: 'subsidiary',
      companyId: inv.companyId,
      billingMode: 'director_attribution',
      period: month,
      invoiceDate,
      dueDate,
      referenceNo: '',
      headerDescription: plan.description,
      lines: inv.lines,
    })
    generated.push(`${created.invoice_no} · ${inv.shortCode}`)
  }

  revalidatePath('/billing')
  revalidatePath('/statements')
  return { generated, skipped: plan.skipped.map((s) => s.name), total: plan.total }
}

export async function approveInvoice(formData: FormData) {
  const user = await requireActionOn('/invoices/[id]', 'billing', 'edit')
  const supabase = await createClient()

  const id = (formData.get('id') as string) ?? ''
  if (!id) throw new Error('Invoice id is required')

  const { data: inv } = await supabase
    .from('invoices')
    .select('id, invoice_no, invoice_date, period_month, status, total_amount, billing_mode, company_id, category_code, billable_to_type, billable_to_department_id')
    .eq('id', id)
    .single()
  if (!inv) throw new Error('Invoice not found')
  if (inv.status !== 'draft') throw new Error(`Invoice is already ${inv.status}`)

  await assertPeriodOpen(supabase, inv.period_month)

  const { error } = await supabase
    .from('invoices')
    .update({ status: 'issued' })
    .eq('id', id)
    .eq('status', 'draft')

  if (error) throw new Error(`Failed to issue invoice: ${error.message}`)

  // Mig 200/P1-6a: AR accrual at invoice issue.
  //   dr 1040 AR — Subs   / cr <category.gl_account_code or fallback> Revenue
  // Paired with the invoice-paid flow which settles AR via
  //   dr Bank / cr 1040 AR (approve_single_voucher billing_payment branch)
  const amount = Number(inv.total_amount ?? 0)
  if (amount > 0) {
    // Mig 275: multi-line invoices have rows in invoice_lines, each with its
    // own category_code. Fan out the Cr side per line so P&L attribution
    // stays correct when items span different accounts. Falls back to the
    // legacy single-line path when no lines exist.
    const { data: invoiceLines } = await supabase
      .from('invoice_lines')
      .select('line_no, description, amount, category_code, segment')
      .eq('invoice_id', inv.id)
      .order('line_no')
    // transaction_date = the INVOICE date (user 2026-06-11): revenue belongs to
    // the month printed on the invoice, not the day Finance clicked Issue.
    // invoiceJeDate falls back to period month-end, then today.
    const jeDate = invoiceJeDate(
      (inv as { invoice_date?: string | null }).invoice_date,
      inv.period_month,
      officeToday(),
    )
    // Consolidated payroll invoice: each line carries its own gl_segment, so
    // post ONE AR-accrual JE PER segment (Dr 3030 dept-subtotal / Cr revenue per
    // line, segment FORCED) — each department's revenue lands in its own P&L,
    // mirroring how the payroll payment PV splits into per-dept JEs.
    const isConsolidated =
      inv.billing_mode === 'payroll_consolidated' ||
      (!!invoiceLines && invoiceLines.some((l) => (l as { segment?: string | null }).segment))
    try {
      if (isConsolidated && invoiceLines && invoiceLines.length > 0) {
        const order: string[] = []
        const bySeg = new Map<string, typeof invoiceLines>()
        for (const ln of invoiceLines) {
          const seg = (ln as { segment?: string | null }).segment ?? segmentForBillingMode(inv.billing_mode)
          if (!bySeg.has(seg)) {
            bySeg.set(seg, [])
            order.push(seg)
          }
          bySeg.get(seg)!.push(ln)
        }
        for (const seg of order) {
          const segLines = bySeg.get(seg)!
          const subtotal = Math.round(segLines.reduce((s, l) => s + Number(l.amount), 0) * 100) / 100
          const jeLines: Array<{ accountCode: string; debit?: number; credit?: number; description: string }> = [
              { accountCode: await resolveArGlCode(supabase, { invoiceId: inv.id }), debit: subtotal, description: `AR — invoice ${inv.invoice_no ?? ''} (${seg})`.trim() },
          ]
          for (const ln of segLines) {
            const code = await resolveRevenueGlCode(supabase, ln.category_code, inv.billing_mode)
            jeLines.push({ accountCode: code, credit: Number(ln.amount), description: ln.description ?? 'Line item' })
          }
          await postJournalEntry(supabase, {
            transactionDate: jeDate,
            segment: seg,
            description: `Invoice ${inv.invoice_no ?? inv.id} issued — ${seg}`,
            referenceType: 'invoice',
            referenceId: inv.id,
            createdBy: user.id,
            lines: jeLines,
          })
        }
      } else {
        // Legacy / single-mode invoice: one JE. Per-line Cr when lines exist
        // (mig 275), else a single Cr for the full amount. Segment is derived
        // downstream from the invoice's billing_mode.
        const jeLines: Array<{ accountCode: string; debit?: number; credit?: number; description: string }> = [
          { accountCode: await resolveArGlCode(supabase, { invoiceId: inv.id }), debit: amount, description: `AR — invoice ${inv.invoice_no ?? ''}`.trim() },
        ]
        if (invoiceLines && invoiceLines.length > 0) {
          for (const ln of invoiceLines) {
            const code = await resolveRevenueGlCode(supabase, ln.category_code, inv.billing_mode)
            jeLines.push({ accountCode: code, credit: Number(ln.amount), description: ln.description ?? 'Line item' })
          }
        } else {
          const revenueCode = await resolveRevenueGlCode(supabase, inv.category_code, inv.billing_mode)
          jeLines.push({ accountCode: revenueCode, credit: amount, description: 'Service billing revenue recognised' })
        }
        await postJournalEntry(supabase, {
          transactionDate: jeDate,
          description: `Invoice ${inv.invoice_no ?? inv.id} issued`,
          referenceType: 'invoice',
          referenceId: inv.id,
          createdBy: user.id,
          lines: jeLines,
        })
      }
    } catch (jeErr) {
      const msg = jeErr instanceof Error ? jeErr.message : 'unknown'
      // The JE is what makes an issue real. Leaving the invoice "issued"
      // with nothing in the ledger is worse than not issuing it at all
      // (2026-09-29: HV-INV-202609-0044 sat issued and unposted), so put it
      // back to draft and let Finance retry. Production masks the message a
      // server action throws, so the cause goes to the server log too.
      console.error('approveInvoice: AR accrual JE failed', {
        invoice: inv.invoice_no ?? inv.id,
        billingMode: inv.billing_mode,
        amount,
        message: msg,
      })
      await supabase
        .from('invoices')
        .update({ status: 'draft' })
        .eq('id', inv.id)
        .eq('status', 'issued')
      throw new Error(
        `Could not issue ${inv.invoice_no ?? inv.id}: the AR journal entry failed (${msg}). The invoice is back to draft.`,
      )
    }

    // Inter-billing: post expense JE at invoice issue so that the paying
    // dept's P&L expense is recognised in the same period as the receiver's
    // revenue (symmetric PNL). GL: Dr 9051-9055 / Cr 3030 — net with JE1
    // above = Dr expense / Cr revenue, AR nets to zero immediately.
    // Cash-flow effect is tracked at settlement via the billing_payment PV
    // mirror row (payments/actions.ts), keeping PNL and CF on independent dates.
    const billableType = (inv as { billable_to_type?: string | null }).billable_to_type
    const billableDeptId = (inv as { billable_to_department_id?: string | null }).billable_to_department_id
    if (billableType === 'dept_pool' && billableDeptId) {
      const { data: payingDept } = await supabase
        .from('departments')
        .select('name, segment_key')
        .eq('id', billableDeptId)
        .maybeSingle()
      // Fail loud (2026-06-11): a silent skip here posts the receiver's
      // revenue but never the payer's expense — asymmetric P&L with no trace.
      if (!payingDept?.name) {
        throw new Error(
          `Invoice issued but inter-billing expense JE skipped: paying department ${billableDeptId} not found`,
        )
      }
      const { data: expenseAcct } = await supabase
        .from('chart_of_accounts')
        .select('code')
        .eq('type', 'expense')
        .ilike('name', `Inter-billing % ${payingDept.name}`)
        .maybeSingle()
      if (!expenseAcct?.code) {
        throw new Error(
          `Invoice issued but inter-billing expense JE skipped: no active expense account named "Inter-billing — ${payingDept.name}" in the COA (9051–9055 range)`,
        )
      }
      const natureSplits = await interBillingNatureSplits(supabase, inv.id, amount, expenseAcct.code)
      try {
        await postJournalEntry(supabase, {
          transactionDate: invoiceJeDate(
            (inv as { invoice_date?: string | null }).invoice_date,
            inv.period_month,
            officeToday(),
          ),
          // The EXPENSE belongs to the PAYING dept's P&L, not the
          // invoice's billing_mode segment (user 2026-06-11): its own segment,
          // read off the department (2026-11-03 — IT, a receiver of moved
          // payroll, has none in the name map). The internal 'Venture Office'
          // pseudo-dept has none → its overhead belongs to 'corporate' (the
          // cash-page Venture (Office) slice) (own-share inter-billing 2026-07).
          segment: (payingDept.segment_key as string | null) ?? deptNameToSegment(payingDept.name) ?? 'corporate',
          description: `Invoice ${inv.invoice_no ?? inv.id} issued — inter-billing expense (${payingDept.name})`,
          referenceType: 'invoice',
          referenceId: inv.id,
          createdBy: user.id,
          lines: [
            ...natureSplits.map((s) => ({ accountCode: s.accountCode, debit: s.amount, description: `Inter-billing (${payingDept.name}) — by nature` })),
            { accountCode: await resolveArGlCode(supabase, { invoiceId: inv.id }), credit: amount, description: `AR cleared — inter-billing ${inv.invoice_no ?? ''}`.trim() },
          ],
        })
      } catch (jeErr) {
        const msg = jeErr instanceof Error ? jeErr.message : 'unknown'
        console.error('approveInvoice: inter-billing expense JE failed', {
          invoice: inv.invoice_no ?? inv.id,
          payingDept: payingDept.name,
          amount,
          message: msg,
        })
        throw new Error(`Invoice issued but inter-billing expense JE failed: ${msg}`)
      }
    }
  }

  revalidatePath('/billing')
  revalidatePath('/statements')
}

export async function approveInvoicesForPeriod(formData: FormData) {
  const user = await requireActionOn('/invoices/[id]', 'billing', 'edit')
  const supabase = await createClient()

  const rawPeriod = (formData.get('period_month') as string) ?? ''
  if (!rawPeriod) throw new Error('Period month is required')
  const period = dayjs(rawPeriod).startOf('month').format('YYYY-MM-DD')

  await assertPeriodOpen(supabase, period)

  // Pull draft rows up-front so we can post AR accrual JEs after the bulk update.
  // Consolidated payroll invoices post ONE AR JE PER department segment (handled
  // in the loop below); everything else posts a single JE.
  const { data: draftInvoices } = await supabase
    .from('invoices')
    .select('id, invoice_no, invoice_date, total_amount, billing_mode, category_code, billable_to_type, billable_to_department_id')
    .eq('period_month', period)
    .eq('status', 'draft')

  const { error, count } = await supabase
    .from('invoices')
    .update({ status: 'issued' }, { count: 'exact' })
    .eq('period_month', period)
    .eq('status', 'draft')

  if (error) throw new Error(`Failed to bulk issue invoices: ${error.message}`)

  // Mig 200/P1-6a: post AR accrual per newly-issued invoice.
  // transaction_date = the INVOICE date (user 2026-06-11): a May-31 invoice
  // bulk-issued on June 4 must land in May's P&L, not June's.
  const todayStr = officeToday()
  for (const row of draftInvoices ?? []) {
    const amount = Number(row.total_amount ?? 0)
    if (amount <= 0) continue
    const txnDate = invoiceJeDate(
      (row as { invoice_date?: string | null }).invoice_date,
      period,
      todayStr,
    )

    // Consolidated payroll invoice: one AR JE PER department segment (Dr 3030
    // dept-subtotal / Cr revenue per line, segment forced). Subsidiary ones stop
    // here; the own-share variant (billable_to_type='dept_pool' → Venture Office)
    // must ALSO fall through to the inter-billing expense JE below, so we do NOT
    // `continue` — we skip only the single-JE revenue block via the else.
    if (row.billing_mode === 'payroll_consolidated') {
      const { data: rowLines } = await supabase
        .from('invoice_lines')
        .select('description, amount, category_code, segment')
        .eq('invoice_id', row.id)
        .order('line_no')
      const order: string[] = []
      const bySeg = new Map<string, NonNullable<typeof rowLines>>()
      for (const ln of rowLines ?? []) {
        const seg = (ln.segment as string | null) ?? segmentForBillingMode(row.billing_mode)
        if (!bySeg.has(seg)) {
          bySeg.set(seg, [])
          order.push(seg)
        }
        bySeg.get(seg)!.push(ln)
      }
      for (const seg of order) {
        const segLines = bySeg.get(seg)!
        const subtotal = Math.round(segLines.reduce((s, l) => s + Number(l.amount), 0) * 100) / 100
        const jeLines: Array<{ accountCode: string; debit?: number; credit?: number; description: string }> = [
          { accountCode: await resolveArGlCode(supabase, { invoiceId: row.id }), debit: subtotal, description: `AR — invoice ${row.invoice_no ?? ''} (${seg})`.trim() },
        ]
        for (const ln of segLines) {
          const code = await resolveRevenueGlCode(supabase, ln.category_code, row.billing_mode)
          jeLines.push({ accountCode: code, credit: Number(ln.amount), description: ln.description ?? 'Line item' })
        }
        try {
          await postJournalEntry(supabase, {
            transactionDate: txnDate,
            segment: seg,
            description: `Invoice ${row.invoice_no ?? row.id} issued (bulk) — ${seg}`,
            referenceType: 'invoice',
            referenceId: row.id,
            createdBy: user.id,
            lines: jeLines,
          })
        } catch (jeErr) {
          const msg = jeErr instanceof Error ? jeErr.message : 'unknown'
          throw new Error(`Bulk issue: per-segment JE failed for invoice ${row.invoice_no ?? row.id} (${seg}): ${msg}`)
        }
      }
    } else {
      // Mig 275 parity with the SINGLE issue path: multi-line invoices credit
      // per line by each line's category_code. The bulk path predated that and
      // credited everything to the mode default — the allocator invoices'
      // hand-set 9095/7012 lines all landed in 5000 (user caught it
      // 2026-08-01). Legacy single-credit stays for invoices with no lines.
      const { data: rowLines } = await supabase
        .from('invoice_lines')
        .select('line_no, description, amount, category_code')
        .eq('invoice_id', row.id)
        .order('line_no')
      const jeLines: Array<{ accountCode: string; debit?: number; credit?: number; description: string }> = [
        { accountCode: await resolveArGlCode(supabase, { invoiceId: row.id }), debit: amount, description: `AR — invoice ${row.invoice_no ?? ''}`.trim() },
      ]
      if (rowLines && rowLines.length > 0) {
        for (const ln of rowLines) {
          const code = await resolveRevenueGlCode(supabase, ln.category_code, row.billing_mode)
          jeLines.push({ accountCode: code, credit: Number(ln.amount), description: ln.description ?? 'Line item' })
        }
      } else {
        const revenueCode = await resolveRevenueGlCode(supabase, row.category_code, row.billing_mode)
        jeLines.push({ accountCode: revenueCode, credit: amount, description: 'Service billing revenue recognised' })
      }
      try {
        await postJournalEntry(supabase, {
          transactionDate: txnDate,
          description: `Invoice ${row.invoice_no ?? row.id} issued (bulk)`,
          referenceType: 'invoice',
          referenceId: row.id,
          createdBy: user.id,
          lines: jeLines,
        })
      } catch (jeErr) {
        const msg = jeErr instanceof Error ? jeErr.message : 'unknown'
        throw new Error(`Bulk issue: JE post failed for invoice ${row.invoice_no ?? row.id}: ${msg}`)
      }
    }

    // Inter-billing: expense JE at invoice issue — see approveInvoice for details.
    const rowBillableType = (row as { billable_to_type?: string | null }).billable_to_type
    const rowBillableDeptId = (row as { billable_to_department_id?: string | null }).billable_to_department_id
    if (rowBillableType === 'dept_pool' && rowBillableDeptId) {
      const { data: payingDept } = await supabase
        .from('departments')
        .select('name, segment_key')
        .eq('id', rowBillableDeptId)
        .maybeSingle()
      // Fail loud (2026-06-11): a silent skip posts the receiver's revenue
      // but never the payer's expense — asymmetric P&L with no trace.
      if (!payingDept?.name) {
        throw new Error(
          `Bulk issue: inter-billing expense JE skipped for invoice ${row.invoice_no ?? row.id}: paying department ${rowBillableDeptId} not found`,
        )
      }
      const { data: expenseAcct } = await supabase
        .from('chart_of_accounts')
        .select('code')
        .eq('type', 'expense')
        .ilike('name', `Inter-billing % ${payingDept.name}`)
        .maybeSingle()
      if (!expenseAcct?.code) {
        throw new Error(
          `Bulk issue: inter-billing expense JE skipped for invoice ${row.invoice_no ?? row.id}: no active expense account named "Inter-billing — ${payingDept.name}" in the COA (9051–9055 range)`,
        )
      }
      const natureSplits = await interBillingNatureSplits(supabase, row.id, amount, expenseAcct.code)
      try {
        await postJournalEntry(supabase, {
          transactionDate: txnDate,
          // The EXPENSE belongs to the PAYING dept's P&L (user 2026-06-11), in
          // its own segment; 'Venture Office' → corporate (own-share 2026-07).
          segment: (payingDept.segment_key as string | null) ?? deptNameToSegment(payingDept.name) ?? 'corporate',
          description: `Invoice ${row.invoice_no ?? row.id} issued (bulk) — inter-billing expense (${payingDept.name})`,
          referenceType: 'invoice',
          referenceId: row.id,
          createdBy: user.id,
          lines: [
            ...natureSplits.map((s) => ({ accountCode: s.accountCode, debit: s.amount, description: `Inter-billing (${payingDept.name}) — by nature` })),
            { accountCode: await resolveArGlCode(supabase, { invoiceId: row.id }), credit: amount, description: `AR cleared — inter-billing ${row.invoice_no ?? ''}`.trim() },
          ],
        })
      } catch (jeErr) {
        const msg = jeErr instanceof Error ? jeErr.message : 'unknown'
        throw new Error(`Bulk issue: inter-billing expense JE failed for invoice ${row.invoice_no ?? row.id}: ${msg}`)
      }
    }
  }

  revalidatePath('/billing')
  revalidatePath('/statements')
  return { issued: count ?? 0, period }
}

// CN v2 (2026-08-19): approval is the accounting event. It posts the credit
// against AR — Dr <cn.category, e.g. 5999 Discount Allowed> / Cr 3030 — under
// the CN's own pool segment, then flips the parent invoice to paid if the
// receipts already on file cover total − approved CNs.
export async function approveCreditNote(formData: FormData) {
  const user = await requireActionOn('/invoices/[id]', 'treasury', 'approve')
  const supabase = await createClient()

  const id = formData.get('id') as string
  if (!id) throw new Error('Credit note id is required')

  await assertPeriodOpen(supabase, new Date())

  const { data: cn } = await supabase
    .from('credit_notes')
    .select('id, credit_note_no, invoice_id, amount, reason, status, billing_mode, category_code')
    .eq('id', id)
    .single()
  if (!cn) throw new Error('Credit note not found')
  if (cn.status !== 'draft') throw new Error(`Credit note is ${cn.status}, expected draft`)

  const { data: inv } = await supabase
    .from('invoices')
    .select('id, invoice_no, status, total_amount, billing_mode')
    .eq('id', cn.invoice_id)
    .single()
  if (!inv) throw new Error('Parent invoice not found')

  const amount = Number(cn.amount)
  const mode = (cn.billing_mode as string | null) ?? inv.billing_mode
  const debitCode = await resolveRevenueGlCode(supabase, cn.category_code, mode)
  const segment = segmentForBillingMode(mode)

  // Claim the row first (blocks a concurrent double-approve), then post the
  // JE; a failed posting reverts the claim so the CN never sits approved
  // without its GL entry.
  const { data: claimed, error: claimErr } = await supabase
    .from('credit_notes')
    .update({
      status: 'approved',
      approved_by: user.id,
      approved_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('status', 'draft')
    .select('id')
  if (claimErr) throw new Error(`Failed to approve credit note: ${claimErr.message}`)
  if (!claimed || claimed.length === 0) throw new Error('Credit note was already approved')

  try {
    await postJournalEntry(supabase, {
      transactionDate: officeToday(),
      segment,
      description: `Credit note ${cn.credit_note_no ?? cn.id.slice(0, 8)} against invoice ${inv.invoice_no ?? inv.id.slice(0, 8)} — ${cn.reason}`,
      referenceType: 'credit_note',
      referenceId: cn.id,
      createdBy: user.id,
      lines: [
        { accountCode: debitCode, debit: amount, description: `Credit note — ${cn.reason}` },
        { accountCode: await resolveArGlCode(supabase, { invoiceId: inv.id }), credit: amount, description: `AR reduced — CN ${cn.credit_note_no ?? ''}`.trim() },
      ],
    })
  } catch (jeErr) {
    await supabase
      .from('credit_notes')
      .update({ status: 'draft', approved_by: null, approved_at: null })
      .eq('id', id)
    const msg = jeErr instanceof Error ? jeErr.message : 'unknown'
    throw new Error(`Credit note GL posting failed (nothing approved): ${msg}`)
  }

  // If receipts already on file now cover the net total, close the invoice —
  // mirrors the CN-aware mark_invoice_paid triggers (mig 20260819010000),
  // which only fire on voucher writes and so can't see a CN approval.
  if (inv.status === 'issued') {
    const [{ data: receiptRows }, { data: cnRows }] = await Promise.all([
      supabase
        .from('payment_vouchers')
        .select('amount')
        .eq('invoice_id', inv.id)
        .eq('direction', 'credit')
        .neq('status', 'voided'),
      supabase.from('credit_notes').select('amount').eq('invoice_id', inv.id).eq('status', 'approved'),
    ])
    const received = (receiptRows ?? []).reduce((s, r) => s + Number(r.amount), 0)
    const credited = (cnRows ?? []).reduce((s, r) => s + Number(r.amount), 0)
    if (received >= Number(inv.total_amount) - credited - 0.005) {
      await supabase.from('invoices').update({ status: 'paid' }).eq('id', inv.id).eq('status', 'issued')
    }
  }

  revalidatePath('/billing')
  revalidatePath('/statements')
}

// ─── Reassign GL account on an issued/paid invoice (Finance) ────────────────
// User 2026-08-24: "invoice 那边选的account 也是同理，我要能更改" — the twin
// of payments' reassignVoucherGlAccount. The reassign_invoice_gl_account RPC
// edits the invoice JEs' income leg in place (3030/bank legs blocked), stamps
// an audit note, and syncs invoices.category_code + invoice_lines so the
// displayed category matches the GL. old_account omitted = auto-detect.

export async function reassignInvoiceGlAccount(
  formData: FormData,
): Promise<{ error?: string; changed?: number; oldAccount?: string }> {
  try {
    await requireActionOn('/invoices/[id]', 'billing', 'edit')
    const supabase = await createClient()

    const id = ((formData.get('id') as string) ?? '').trim()
    const newAccount = ((formData.get('new_account') as string) ?? '').trim()
    const oldAccount = ((formData.get('old_account') as string) ?? '').trim()
    const reason = ((formData.get('reason') as string) ?? '').trim()
    if (!id || !newAccount) return { error: 'Invoice and new account are required' }
    if (!reason) return { error: 'Reason is required (goes into the audit note)' }

    // An invoice can post to several accounts at once (HV-INV-202609-0040 split
    // one recruitment bill across five subsidiaries' due-from accounts), and the
    // RPC moves one account per call. old_account may therefore be a list —
    // "3051,3053,3056" — and each one is moved in turn (user 2026-09-28: "我一
    // 次只能改一个?"). A blank keeps the single-account auto-detect.
    const olds = oldAccount
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean)
      .filter((c) => c !== newAccount)
    let changed = 0
    let firstOld: string | undefined
    for (const old of olds.length > 0 ? olds : [null]) {
      const { data, error } = await supabase.rpc('reassign_invoice_gl_account' as never, {
        p_invoice_id: id,
        p_new_account: newAccount,
        p_reason: reason,
        p_old_account: old,
      } as never)
      if (error) {
        return changed > 0
          ? { error: `${changed} ${changed === 1 ? 'line' : 'lines'} moved, then it stopped at ${old ?? 'the account it found'}: ${error.message}` }
          : { error: error.message }
      }
      const res = (data ?? {}) as { changed?: number; old_account?: string }
      changed += Number(res.changed ?? 0)
      firstOld = firstOld ?? res.old_account
    }

    revalidatePath('/billing')
    revalidatePath('/reports')
    return { changed, oldAccount: olds.length > 1 ? olds.join(', ') : firstOld }
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Unknown error' }
  }
}

// Void an APPROVED credit note (2026-08-24, user: "CN approve 后想撤销"):
// posts the mirror JE (Dr 3030 / Cr the CN's category), flags both legs
// is_reversed so reports drop the pair, restores the invoice to issued when
// the CN's credit was what had closed it, and marks the CN voided. Every
// balance consumer (settle math, dept_invoice_settlements, the paid
// triggers) filters status='approved', so the voided CN falls out of the
// numbers automatically.
export async function voidCreditNote(formData: FormData) {
  const user = await requireActionOn('/invoices/[id]', 'billing', 'void')
  const supabase = await createClient()

  const id = formData.get('id') as string
  if (!id) throw new Error('Credit note id is required')

  await assertPeriodOpen(supabase, new Date())

  const { data: cn } = await supabase
    .from('credit_notes')
    .select('id, credit_note_no, invoice_id, amount, reason, status')
    .eq('id', id)
    .single()
  if (!cn) throw new Error('Credit note not found')
  if (cn.status !== 'approved') throw new Error(`Only approved credit notes can be voided (status=${cn.status})`)

  // Claim first (race-guard), revert on JE failure — mirrors approveCreditNote.
  const { data: claimed, error: claimErr } = await supabase
    .from('credit_notes')
    .update({ status: 'voided' })
    .eq('id', id)
    .eq('status', 'approved')
    .select('id')
  if (claimErr) throw new Error(`Failed to void credit note: ${claimErr.message}`)
  if (!claimed || claimed.length === 0) throw new Error('Credit note was already voided')

  const { data: jes } = await supabase
    .from('journal_entries')
    .select('id, entry_no, segment, description')
    .eq('reference_type', 'credit_note')
    .eq('reference_id', cn.id)
    .eq('is_reversed', false)
  try {
    for (const e of jes ?? []) {
      const { data: lines } = await supabase
        .from('journal_lines')
        .select('account_code, debit, credit, description')
        .eq('entry_id', e.id)
      if (!lines || lines.length === 0) continue
      const reversalId = await postJournalEntry(supabase, {
        transactionDate: officeToday(),
        segment: (e.segment as string) ?? undefined,
        description: `VOID ${cn.credit_note_no ?? cn.id.slice(0, 8)}: reversal of ${e.description ?? ''}`.trim(),
        referenceType: 'credit_note_void',
        referenceId: cn.id,
        createdBy: user.id,
        lines: lines.map((l) => ({
          accountCode: l.account_code as string,
          debit: l.credit ? Number(l.credit) : undefined,
          credit: l.debit ? Number(l.debit) : undefined,
          description: `Reversal — ${l.description ?? ''}`.trim(),
        })),
      })
      const { error: flagErr } = await supabase.rpc('mark_journal_entry_reversed' as never, {
        p_original_id: e.id,
        p_reversal_id: reversalId,
      } as never)
      if (flagErr) throw new Error(`reversal posted but flagging failed: ${flagErr.message}`)
    }
  } catch (jeErr) {
    await supabase.from('credit_notes').update({ status: 'approved' }).eq('id', id)
    const msg = jeErr instanceof Error ? jeErr.message : 'unknown'
    throw new Error(`Credit note GL reversal failed (nothing voided): ${msg}`)
  }

  // If the CN's credit was what closed the invoice, reopen it. Full settles
  // (settlement_voucher_id set) are cash-closed and stay paid.
  const { data: inv } = await supabase
    .from('invoices')
    .select('id, status, total_amount, settlement_voucher_id')
    .eq('id', cn.invoice_id)
    .single()
  if (inv && inv.status === 'paid' && !inv.settlement_voucher_id) {
    const [{ data: receiptRows }, { data: cnRows }] = await Promise.all([
      supabase
        .from('payment_vouchers')
        .select('amount')
        .eq('invoice_id', inv.id)
        .eq('direction', 'credit')
        .neq('status', 'voided'),
      supabase.from('credit_notes').select('amount').eq('invoice_id', inv.id).eq('status', 'approved'),
    ])
    const received = (receiptRows ?? []).reduce((s, r) => s + Number(r.amount), 0)
    const credited = (cnRows ?? []).reduce((s, r) => s + Number(r.amount), 0)
    if (received < Number(inv.total_amount) - credited - 0.005) {
      await supabase.from('invoices').update({ status: 'issued' }).eq('id', inv.id).eq('status', 'paid')
    }
  }

  revalidatePath('/billing')
  revalidatePath('/statements')
}

// Draft CNs can be binned by Finance (same UX as draft invoices) — nothing
// has posted yet. Approved CNs are permanent: they carry a JE.
export async function deleteCreditNote(formData: FormData) {
  await requireActionOn('/invoices/[id]', 'billing', 'edit')
  const supabase = await createClient()

  const id = formData.get('id') as string
  if (!id) throw new Error('Credit note id is required')

  const { data: cn } = await supabase
    .from('credit_notes')
    .select('id, status')
    .eq('id', id)
    .single()
  if (!cn) throw new Error('Credit note not found')
  if (cn.status !== 'draft') throw new Error('Only draft credit notes can be deleted')

  const { error } = await supabase.from('credit_notes').delete().eq('id', id).eq('status', 'draft')
  if (error) throw new Error(`Failed to delete credit note: ${error.message}`)

  revalidatePath('/billing')
}
