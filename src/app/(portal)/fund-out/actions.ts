'use server'

import { monthlyRateOf, rateBasisOf, ratePctCap } from '@/lib/rate-basis'
import { basisSent, type DealKind } from '@/lib/rate-basis-save'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import dayjs from 'dayjs'
import { createClient } from '@/lib/supabase/server'
import { requireActionOn, requireAnyActionOn, requirePermission } from '@/lib/auth'
import { canDo } from '@/lib/permission-actions'
import { assertPeriodOpen } from '@/lib/period-lock'
import { officeToday } from '@/lib/office-time'
import { postJournalEntry } from '@/lib/journal'
import { validateDisbursementAccount } from '@/lib/loan-disbursement'
import {
  resolveLoansReceivableLeaf,
  resolveInterestSuspenseLeaf,
  loanSuspenseCredit,
  INTEREST_INCOME_CODE,
  INTEREST_SUSPENSE_PARENT,
} from '@/lib/loans-coa'
import type { PaymentType } from '@/types'
import type { Json } from '@/lib/supabase/database.types'
import { amendMonthWords, compoundSent, explainAmendRefusal, openFromSent, principalPerMonthSent } from '@/lib/fund-amend'
import { loadNewLoanOptions, type NewLoanOptions } from './_lib/new-loan-options'
import { minPayFromDate } from '@/lib/min-pay'
import { loanTagOf } from '@/lib/gl-reports'
import { loanInterestLeft } from '@/lib/loan-interest-left'

type Db = Awaited<ReturnType<typeof createClient>>

/** The Principal's own change: the deal is said in the basis its rate was typed in (mig 20261113130000). */
async function keepDealBasis(supabase: Db, kind: DealKind, id: string, fd: FormData): Promise<string | null> {
  const basis = basisSent(fd)
  if (!basis) return null
  const { error } = await supabase.rpc('set_deal_rate_basis' as never, { p_record_kind: kind, p_record_id: id, p_basis: basis } as never)
  return error ? error.message : null
}

/** A change filed for the Principal says how its rate was typed, for the approval to keep. */
async function keepRequestBasis(supabase: Db, kind: DealKind, requestId: unknown, fd: FormData): Promise<string | null> {
  const basis = basisSent(fd)
  if (!basis || typeof requestId !== 'string') return null
  const { error } = await supabase.rpc('set_terms_request_rate_basis' as never, { p_record_kind: kind, p_request: requestId, p_basis: basis } as never)
  return error ? error.message : null
}


// ─── Create new loan (Finance) ────────────────────────────────────────────────
//
// Returns `{ error }` for validation/RPC failures so the message survives
// Next.js 15's production error redaction. Only `redirect()` (which throws
// NEXT_REDIRECT internally) propagates as a throw.

export type CreateLoanResult = { error: string } | undefined

export async function createLoan(formData: FormData): Promise<CreateLoanResult> {
  await requireActionOn('/fund-out', 'treasury', 'create')
  const made = await createLoanInner(formData)
  if ('error' in made) return made
  loanCreated()
  redirect(`/fund-out/${made.id}`)
}

/**
 * The hub's *Create fund out* (2026-10-15, the Finance revamp v2 — D12): the
 * same loan as the form page's, every rule its own (createLoanInner), answered
 * in words instead of a redirect — the hub stays where it is and says so.
 */
export async function createLoanFromDialog(formData: FormData): Promise<{ ok: true; id: string } | { ok: false; reason: string }> {
  await requireActionOn('/fund-out', 'treasury', 'create')
  try {
    const made = await createLoanInner(formData)
    if ('error' in made) return { ok: false, reason: made.error }
    loanCreated()
    return { ok: true, id: made.id }
  } catch (err) {
    return { ok: false, reason: err instanceof Error ? err.message : 'The loan could not be saved. Try again.' }
  }
}

/** What *Create fund out* chooses from — the form page's lists, read when the dialog opens (Treasury · Create). */
export async function openCreateLoan(): Promise<{ ok: true; options: NewLoanOptions } | { ok: false; reason: string }> {
  await requireActionOn('/fund-out', 'treasury', 'create')
  const options = await loadNewLoanOptions(await createClient())
  if (!options.baseRate) return { ok: false, reason: 'No approved base rate yet — the Principal approves the quarter’s rate in Settings before a loan can be made.' }
  return { ok: true, options }
}

function loanCreated() {
  revalidatePath('/fund-out')
  revalidatePath('/approvals')
  revalidatePath('/dashboard')
}

/** Every rule of a new loan: it checks, then files the loan and its approval request (create_loan_with_approval). */
async function createLoanInner(formData: FormData): Promise<{ error: string } | { id: string }> {
  const supabase = await createClient()

  const companyId = (formData.get('company_id') as string) ?? ''
  const principal = parseFloat((formData.get('principal') as string) ?? '0')
  const rawTenure = (formData.get('tenure_months') as string) ?? ''
  const tenureMonths = parseInt(rawTenure, 10)
  // Tenure is OPTIONAL (2026-06-12): blank = 无固定期限. Interest still accrues
  // from the loan start date. Match the existing no-term convention — store
  // tenure_months=1 as a placeholder and mark repayment_terms 未定 so
  // isLoanUnscheduled() routes it to the compounding / no-fixed-term bucket.
  // Repayment type "A fixed amount a month" (2026-10-27) sends no tenure: it is
  // worked out from the amount below.
  const ppm = principalPerMonthSent(formData)
  if (!ppm.ok) return { error: ppm.error }
  const noFixedTerm = rawTenure.trim() === '' && ppm.value === null
  let repaymentTerms = (formData.get('repayment_terms') as string) ?? ''
  const loanStartDate = (formData.get('loan_start_date') as string) ?? ''
  const disbursementAccountCode = ((formData.get('disbursement_account_code') as string) ?? '').trim()

  if (!companyId) return { error: 'Company is required' }
  if (isNaN(principal) || principal <= 0) {
    return { error: 'Principal must be greater than 0' }
  }
  if (principal > 100_000_000) {
    return { error: 'Principal exceeds RM 100M ceiling' }
  }
  // 1..120 like fund sources (2026-09-22, mig 20260922020000 lifted the RPC's 12).
  if (!noFixedTerm && ppm.value === null && (isNaN(tenureMonths) || tenureMonths < 1 || tenureMonths > 120)) {
    return { error: 'Repayment period must be between 1 and 120 months (or leave blank for no fixed term)' }
  }
  // A fixed amount a month: the months that clear the principal at it, the last taking what is left.
  const fixedMonths = ppm.value !== null ? Math.max(1, Math.ceil(principal / ppm.value - 1e-9)) : null
  if (fixedMonths !== null && fixedMonths > 120) {
    return { error: `At RM ${ppm.value!.toLocaleString('en-MY', { minimumFractionDigits: 2 })} a month the principal takes ${fixedMonths} months — the most is 120.` }
  }
  if (!loanStartDate || !dayjs(loanStartDate).isValid()) {
    return { error: 'Loan start date is required' }
  }
  // 首期还款日 (2026-09-22, "首期日 fund in 和 fund out 要一样"): optional, on or
  // after the start date; only its month matters (repayment_start_month).
  const repaymentStartDate = ((formData.get('repayment_start_date') as string) ?? '').trim()
  if (repaymentStartDate) {
    if (!dayjs(repaymentStartDate).isValid()) return { error: 'Expected repayment date is not a valid date' }
    if (dayjs(repaymentStartDate).isBefore(dayjs(loanStartDate), 'day')) {
      return { error: 'Expected repayment date must be on or after the loan start date' }
    }
  }
  const effectiveTenure = noFixedTerm ? 1 : (fixedMonths ?? tenureMonths)
  if (noFixedTerm) {
    // Ensure the schedule treats it as unscheduled even if the user left
    // Repayment terms blank (isLoanUnscheduled keys on this text).
    repaymentTerms = repaymentTerms.trim()
      ? `未定还款 · ${repaymentTerms.trim()}`
      : '利滚利挂账(未定还款) · 利息从放款日起算'
  }

  // 资金来源 rides inside repayment_terms as a `· 资金来源: X` suffix —
  // fundingSourceFromTerms() parses it back out for the SC badge. `·` is the
  // segment delimiter of that parser, so it can't appear in the value.
  const fundingSource = ((formData.get('funding_source') as string) ?? '')
    .replace(/[·\r\n]+/g, ' ')
    .trim()
  if (fundingSource) {
    repaymentTerms = repaymentTerms.trim()
      ? `${repaymentTerms.trim()} · 资金来源: ${fundingSource}`
      : `资金来源: ${fundingSource}`
  }

  // Surface period-lock conflicts at creation time rather than at approval
  // time — the auto-generated disbursement PV will be dated loanStartDate
  // and would otherwise fail on approval if its period is locked. Mirrors
  // the assertPeriodOpen call in recordRepayment.
  await assertPeriodOpen(supabase, loanStartDate)

  // Validate the disbursement account: must exist, be active, and be
  // BS-classified (asset / fixed_asset / liability / equity in the unified
  // COA). This guarantees the loan principal can never leak into the P&L via
  // the auto-created disbursement PV.
  const { data: acctRows, error: acctErr } = await supabase
    .from('chart_of_accounts')
    .select('code, name, type, is_active, parent_code')
  if (acctErr) return { error: `Account lookup failed: ${acctErr.message}` }
  const acctErrMsg = validateDisbursementAccount(
    disbursementAccountCode,
    (acctRows ?? []).map((r) => ({
      code: r.code,
      name: r.name,
      account_type: r.type as string,
      is_active: r.is_active,
      parent_code: r.parent_code ?? null,
    })),
  )
  if (acctErrMsg) return { error: acctErrMsg }

  // Per year (2026-11-04, the user's method 1): the year's rate typed directly — no base rate plus premium; kept as the
  // month's, ten decimals, with base 0 and the whole rate the premium, so an amend is never refused for going under
  // a base rate the deal never had.
  const rateBasis = rateBasisOf(formData.get('rate_basis'))

  // ─── Look up active base rate ───
  const { data: baseRate, error: brError } = await supabase
    .from('base_rate_history')
    .select('base_rate, effective_from, effective_to')
    .not('approved_at', 'is', null)
    .lte('effective_from', officeToday())
    .order('effective_from', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (brError) return { error: `Base rate lookup failed: ${brError.message}` }
  if (!baseRate && rateBasis === 'month') {
    return {
      error:
        'No approved base rate found. Principal must approve a base rate before loans can be created.',
    }
  }

  // ─── Look up company ───
  const { data: company, error: cError } = await supabase
    .from('companies')
    .select('name')
    .eq('id', companyId)
    .eq('is_active', true)
    .single()

  if (cError || !company) return { error: 'Company not found or inactive' }

  // Custom interest rate from form (% per month → decimal)
  const customRatePercent = parseFloat((formData.get('custom_rate_percent') as string) ?? '0')
  if (isNaN(customRatePercent) || customRatePercent < 0 || customRatePercent >= ratePctCap(formData)) {
    return { error: rateBasis === 'year' ? 'The rate a year must be from 0 to 1,200%' : 'Custom interest rate must be between 0 and 100%' }
  }
  const customRate = monthlyRateOf(customRatePercent, rateBasis)

  const base = rateBasis === 'year' ? 0 : Number(baseRate!.base_rate)
  const premium = customRate
  const effective = rateBasis === 'year' ? customRate : base + premium

  // Bank balance check moved to approval/disbursement time. At creation the
  // loan is only pending_approval — no money moves — so blocking Finance
  // here was premature (the bank can be capitalised between submit and
  // Principal's approval).

  // ─── Atomic loan + approval creation (M1 fix) ───
  // Mig 239: the 10-arg create_loan_with_approval RPC accepts the BS account
  // code and writes it on the disbursement PV source row in a single
  // transaction. No post-RPC patch needed.
  const { data: loanId, error: rpcError } = await supabase.rpc(
    'create_loan_with_approval',
    {
      p_company_id: companyId,
      p_principal: principal,
      p_base_rate: base,
      p_risk_premium: premium,
      p_effective_rate: effective,
      p_tenure_months: effectiveTenure,
      p_repayment_terms: repaymentTerms || undefined,
      p_company_name: company.name,
      p_disbursement_date: loanStartDate,
      p_disbursement_account_code: disbursementAccountCode,
      // Mig 20260612040000: which bank pays out (empty = primary).
      p_bank_account_id: ((formData.get('bank_account_id') as string) || null) as never,
    }
  )

  if (rpcError || !loanId) {
    return { error: `Failed to create loan: ${rpcError?.message ?? 'unknown'}` }
  }

  // 利滚利 / 最低还息 — settable at creation (2026-06-12 / 2026-09-04). The RPC
  // doesn't take them, so flag the just-created loan. Safe: it's still
  // pending_approval (no GL/cash yet), and both flags only affect the
  // schedule/tracking math, not the disbursement.
  const creationFlags: {
    compound_interest?: boolean
    min_pay_interest?: boolean
    min_pay_interest_from?: string
    repayment_start_month?: string
    principal_per_month?: number
    rate_basis?: string
  } = {}
  if (rateBasis === 'year') creationFlags.rate_basis = 'year'
  if (formData.get('compound_interest') === 'on') creationFlags.compound_interest = true
  if (formData.get('min_pay_interest') === 'on') {
    creationFlags.min_pay_interest = true
    // The month it is checked from (2026-10-30): a later month's first day; none is the first instalment.
    const minPayFrom = minPayFromDate(formData.get('min_pay_interest_from'))
    if (minPayFrom) creationFlags.min_pay_interest_from = minPayFrom
  }
  // First installment month, same field the detail page's 还款起始月 editor sets.
  if (repaymentStartDate) creationFlags.repayment_start_month = dayjs(repaymentStartDate).startOf('month').format('YYYY-MM-DD')
  if (ppm.value !== null) creationFlags.principal_per_month = ppm.value
  if (Object.keys(creationFlags).length > 0) {
    const { error: cErr } = await supabase
      .from('loans')
      .update(creationFlags)
      .eq('id', loanId as string)
      .eq('status', 'pending_approval')
    if (cErr) return { error: `The loan was filed, but its compound interest / minimum pay / first repayment / amount a month or its rate per year were not set: ${cErr.message} — set them on its page.` }
  }

  return { id: loanId as string }
}

// ─── Record repayment (Finance) ───────────────────────────────────────────────

export async function recordRepayment(formData: FormData) {
  const user = await requireActionOn('/fund-out', 'treasury', 'create')
  const supabase = await createClient()

  const loanId = (formData.get('loan_id') as string) ?? ''
  const paymentType = (formData.get('payment_type') as PaymentType) ?? 'interest'
  const amount = parseFloat((formData.get('amount') as string) ?? '0')
  const paymentDate = (formData.get('payment_date') as string) ?? ''
  const notes = (formData.get('notes') as string) || null

  if (!loanId) throw new Error('Loan id is required')
  // Netting left Record repayment (2026-11-04): it posted Dr bank / Cr interest income and moved no principal — a
  // loan knocked off against a deposit is a Fund contra now (Contra on Fund OUT / Fund IN, mig 20261104230000).
  if (paymentType === 'netting') throw new Error('Netting is not recorded here — use Contra on Fund OUT or Fund IN')
  if (!['principal', 'interest', 'penalty'].includes(paymentType)) {
    throw new Error('Invalid payment type')
  }
  if (isNaN(amount) || amount <= 0) {
    throw new Error('Amount must be greater than 0')
  }
  if (!paymentDate) {
    throw new Error('Payment date is required')
  }
  if (dayjs(paymentDate).isAfter(officeToday(), 'day')) {
    throw new Error('Payment date cannot be in the future')
  }

  await assertPeriodOpen(supabase, paymentDate)

  // Check loan is active and amount doesn't exceed outstanding for principal payments
  const { data: loan, error: loanError } = await supabase
    .from('loans')
    .select('*, companies(short_code, name)')
    .eq('id', loanId)
    .single()

  if (loanError || !loan) throw new Error('Loan not found')
  // Who and which loan, in the entry's words (2026-11-05 — the user, on the P&L's "interest repayment offset" rows):
  // "Loan interest repayment — CAR [LO#16]", where it said the loan's id.
  const loanCo = (Array.isArray(loan.companies) ? loan.companies[0] : loan.companies) as { short_code: string | null; name: string | null } | null
  const loanTag = loanTagOf(loan.repayment_terms as string | null)
  const loanName = [loanCo?.short_code || loanCo?.name, loanTag ? `[${loanTag}]` : null].filter(Boolean).join(' ') || loanId
  // A repaid loan still takes the interest it owes (2026-12-22 — the user: The Cont's 10,000, principal repaid, its
  // 1,600.04 interest received later; "可以，帮我改"): interest up to what is still owed, or a penalty — never principal,
  // and not once the rest was waived. The database guard says the same (mig 20261222010000).
  if (loan.status === 'fully_repaid') {
    if (paymentType === 'principal') throw new Error('This loan is fully repaid — only the interest or penalty still owed can be recorded on it')
    if ((loan as { interest_waived?: boolean }).interest_waived === true) {
      throw new Error('This loan’s leftover interest was waived — Undo waive before recording interest on it')
    }
    if (paymentType === 'interest') {
      const left = await loanInterestLeft(supabase, loan as unknown as { id: string } & Record<string, unknown>, officeToday())
      if (amount > left + 0.005) {
        throw new Error(left > 0.005 ? `Interest ${amount} exceeds the ${left.toFixed(2)} still owed on this repaid loan` : 'No interest is still owed on this repaid loan')
      }
    }
  } else if (loan.status !== 'active') {
    throw new Error(`Cannot record repayment on ${loan.status} loan`)
  }

  // For principal payments, check against outstanding via the view
  if (paymentType === 'principal') {
    const { data: outstanding } = await supabase
      .from('loan_outstanding')
      .select('outstanding')
      .eq('loan_id', loanId)
      .single()

    const currentOutstanding = Number(outstanding?.outstanding ?? loan.principal)
    if (amount > currentOutstanding) {
      throw new Error(
        `Principal payment ${amount} exceeds outstanding ${currentOutstanding}`
      )
    }
  }

  // The bank, the accounts and the journal entry come FIRST, the repayment row
  // after — written with the entry it posted (2026-10-21, mig 20261021200000;
  // the user: 选 A). A row that did not know its entry was matched to one by
  // its loan, amount, day and type, and Void on the second of two identical
  // repayments reversed the FIRST one's entry. Anything refused on the way —
  // an account, the entry itself — now leaves nothing behind (it left the row
  // recorded, the pool and the bank moved, and no entry).
  //
  // Mig 197/P1-7: post matching GL journal for the direct recordRepayment
  // path. PV-driven repayments already write JE via approve_single_voucher;
  // this path only fires when Finance records a repayment outside the PV
  // flow (rare), so we add the JE here for symmetry.
  //
  //   principal → dr Bank / cr 1020 Loans Receivable
  //   interest  → dr Bank / cr 4010 Interest Income — Loans
  //   penalty   → dr Bank / cr 4020 Penalty Income
  //   netting   → dr Bank / cr 4010 (treated as interest-style gain)
  // Honor a caller-supplied bank (e.g. the receive form's bank picker); else
  // fall back to the primary active bank (the loan-detail RepaymentForm path).
  const bankAccountIdParam = (formData.get('bank_account_id') as string) || null
  const { data: primaryBank } = bankAccountIdParam
    ? await supabase.from('bank_accounts').select('id, gl_account_code, current_balance').eq('id', bankAccountIdParam).maybeSingle()
    : await supabase.from('bank_accounts').select('id, gl_account_code, current_balance').eq('is_primary', true).eq('status', 'active').maybeSingle()

  const bankGl = primaryBank?.gl_account_code ?? '3000'

  // Mig 238 unified COA + 2026-05-15 fix:
  //   - principal → <borrower's leaf under 3020 Loans Receivable>. The user
  //     split 3020 into a header + per-borrower leaves (`3051 Amount Due
  //     From - <code>`); posting directly to 3020 silently dropped from
  //     Trial Balance and tripped mig 256's header-rejection trigger.
  //     resolveLoansReceivableLeaf() does the per-borrower lookup.
  //   - 7010 Penalty Income (other_income)
  //   - 5027 Interest Income — Loans (revenue) ← interest + netting.
  //     User 2026-06-15: interest income belongs in Revenue (it's the core
  //     lending revenue), so it was reclassed 7000 → 5027 (revenue range).
  //   - interest may instead draw down the borrower's Interest-in-Suspense
  //     leaf (3060 family) when the caller says so — the 300k back-to-back
  //     carved the whole term's interest out of the receivable up front, so
  //     crediting 5027 again would double-count the income (user 2026-07-31).
  //     Only 5027 or a 3060 child is accepted; anything else is rejected
  //     rather than silently posted somewhere odd.
  let interestCredit = INTEREST_INCOME_CODE
  const requestedInterestAccount = ((formData.get('interest_account_code') as string) ?? '').trim()
  if (paymentType === 'interest' && requestedInterestAccount && requestedInterestAccount !== INTEREST_INCOME_CODE) {
    const { data: acc } = await supabase
      .from('chart_of_accounts')
      .select('code, parent_code, is_active')
      .eq('code', requestedInterestAccount)
      .maybeSingle()
    if (!acc?.is_active || acc.parent_code !== INTEREST_SUSPENSE_PARENT) {
      throw new Error(
        `利息科目 ${requestedInterestAccount} 不可用 — 只能选 ${INTEREST_INCOME_CODE} 利息收入,或 ${INTEREST_SUSPENSE_PARENT} 底下的利息挂账科目`,
      )
    }
    interestCredit = acc.code
  }
  // IIS (2026-11-13): once live, the deal has its own account (made at the go-live, or as its disbursement was
  // approved); in suspense, its interest comes off it too (the month-end run moves the interest received into 5027).
  const suspenseCredit = paymentType === 'interest' ? await loanSuspenseCredit(supabase, loanId) : null
  const creditAccount =
    paymentType === 'principal' ? await resolveLoansReceivableLeaf(supabase, loanId) :
    paymentType === 'penalty'   ? '7010' :
    suspenseCredit              ? suspenseCredit :
                                  interestCredit   // interest + netting

  let journalEntryId: string
  try {
    journalEntryId = await postJournalEntry(supabase, {
      transactionDate: paymentDate,
      description: `Loan ${paymentType} repayment — ${loanName}`,
      referenceType: 'repayment',
      referenceId: loanId,
      createdBy: user.id,
      lines: [
        { accountCode: bankGl, debit: amount, description: `Loan ${paymentType} received — ${loanName}` },
        { accountCode: creditAccount, credit: amount, description: `Loan ${paymentType} received — ${loanName}` },
      ],
    })
  } catch (jeErr) {
    const msg = jeErr instanceof Error ? jeErr.message : 'unknown'
    throw new Error(`Repayment not recorded — its journal entry failed: ${msg}`)
  }

  const { error: insertError } = await supabase.from('repayments').insert({
    loan_id: loanId,
    amount,
    payment_type: paymentType,
    payment_date: paymentDate,
    notes,
    created_by: user.id,
    journal_entry_id: journalEntryId,
  })

  if (insertError) {
    throw new Error(`Its journal entry was posted, but the repayment was not recorded: ${insertError.message} — have that entry reversed before recording it again`)
  }

  // Venture Pool cash ledger: only principal repayments return capital to HV
  // (Phase 10 / mig 192, Q3=A). Interest/penalty/netting are revenue streams,
  // not cash-back, and don't hit venture_pool.
  if (paymentType === 'principal') {
    const { error: vpError } = await supabase.from('venture_pool').insert({
      transaction_type: 'loan_repayment_in',
      amount,
      description: `Loan principal repayment — ${loanName}`,
      reference_id: loanId,
      reference_table: 'loans',
      created_by: user.id,
    })
    if (vpError) {
      throw new Error(`Repayment recorded but venture_pool loan_repayment_in failed: ${vpError.message}`)
    }
  }

  // Bank cache: a repayment received increases the bank balance. The GL Dr Bank
  // is posted above, but the cached current_balance must move too (it's not
  // trigger-maintained), else the dashboard/settings bank figure understates.
  // Via bump_bank_balance RPC (mig 20260610000000): the old direct
  // bank_accounts.update was silently blocked by RLS for Finance (UPDATE policy
  // is principal-only, PostgREST returns success with 0 rows) — cache drifted
  // vs GL on every Finance-recorded repayment.
  if (primaryBank?.id) {
    const { error: bumpErr } = await supabase.rpc('bump_bank_balance', {
      p_bank_account_id: primaryBank.id,
      p_delta: amount,
    })
    if (bumpErr) {
      throw new Error(`Repayment recorded but bank balance update failed: ${bumpErr.message}`)
    }
  }

  revalidatePath(`/fund-out/${loanId}`)
  revalidatePath('/fund-out')
  revalidatePath('/dashboard')
}

// ─── Record a loan repayment RECEIVED, from the receive (收款) form ──────────
// Thin wrapper so the unified receive form can record an incoming loan
// repayment (sub → HV) with a principal / interest / penalty split, reusing the
// proven recordRepayment logic (one call per non-zero type). Mirrors the
// outgoing payment form's "this is a loan repayment" option.
export async function recordLoanRepaymentReceived(formData: FormData) {
  await requireActionOn('/payments/new', 'treasury', 'create')
  const loanId = await recordReceivedParts(formData)
  redirect(`/fund-out/${loanId}`)
}

/**
 * Loan repayment received, Receipt's dialog (2026-10-14, the Finance revamp v2 —
 * D09): the same parts the form page records (recordReceivedParts), answered in
 * words — the dialog stays on Receipt. Asked on Receipt's page; each part's own
 * record asks Fund OUT's, as the form page's always has.
 */
export async function recordLoanRepaymentFromDialog(formData: FormData): Promise<{ ok: true; total: number } | { ok: false; reason: string }> {
  await requireActionOn('/receipts', 'treasury', 'create')
  try {
    await recordReceivedParts(formData)
    const total = ['repayment_principal', 'repayment_interest', 'repayment_penalty'].reduce((n, k) => n + (parseFloat((formData.get(k) as string) ?? '0') || 0), 0)
    return { ok: true, total: Math.round(total * 100) / 100 }
  } catch (err) {
    const digest = (err as { digest?: string })?.digest
    if ((typeof digest === 'string' && digest.startsWith('NEXT_REDIRECT')) || (err instanceof Error && err.message.includes('NEXT_REDIRECT'))) throw err
    return { ok: false, reason: err instanceof Error ? err.message : 'Unknown error' }
  }
}

/**
 * Record repayment on a loan, the Finance phone app's sheet (2026-10-15 — M13):
 * the loan page's form (`recordRepayment`, every rule of it — one type, one
 * amount, its day, the bank, the journal), answered in words — production
 * reduces a thrown message to a digest, and the sheet says why it was refused.
 */
export async function recordRepaymentFromSheet(formData: FormData): Promise<{ ok: true } | { ok: false; reason: string }> {
  await requireActionOn('/fund-out', 'treasury', 'create')
  try {
    await recordRepayment(formData)
    return { ok: true }
  } catch (err) {
    const digest = (err as { digest?: string })?.digest
    if ((typeof digest === 'string' && digest.startsWith('NEXT_REDIRECT')) || (err instanceof Error && err.message.includes('NEXT_REDIRECT'))) throw err
    return { ok: false, reason: err instanceof Error ? err.message : 'The repayment was not recorded. Try again.' }
  }
}

/**
 * Settle all on a loan's page (2026-12-10 — the user: "interest principal自动分好"): its Record repayment records the
 * interest and the principal together — the same parts the receive form records (recordReceivedParts: interest
 * first, the principal last), answered in words so the form says why when refused.
 */
export async function recordLoanRepaymentParts(formData: FormData): Promise<{ ok: true } | { ok: false; reason: string }> {
  await requireActionOn('/fund-out', 'treasury', 'create')
  try {
    const loanId = await recordReceivedParts(formData)
    revalidatePath(`/fund-out/${loanId}`)
    revalidatePath('/repayment-schedule')
    return { ok: true }
  } catch (err) {
    const digest = (err as { digest?: string })?.digest
    if ((typeof digest === 'string' && digest.startsWith('NEXT_REDIRECT')) || (err instanceof Error && err.message.includes('NEXT_REDIRECT'))) throw err
    return { ok: false, reason: err instanceof Error ? err.message : 'The repayment was not recorded. Try again.' }
  }
}

/** A received repayment's parts, each its own record — interest and penalty first, the principal last. */
async function recordReceivedParts(formData: FormData): Promise<string> {
  const loanId = (formData.get('loan_id') as string) ?? ''
  const paymentDate = (formData.get('payment_date') as string) ?? ''
  const bankAccountId = (formData.get('bank_account_id') as string) || ''
  const notes = (formData.get('notes') as string) || ''
  if (!loanId) throw new Error('Loan is required')
  if (!paymentDate) throw new Error('Payment date is required')

  // ORDER MATTERS: record interest + penalty BEFORE principal. A principal
  // repayment that clears the outstanding balance flips the loan to
  // `fully_repaid` (DB trigger), after which recordRepayment's active-loan
  // guard rejects any further repayment. So principal MUST be last — otherwise
  // a combined principal+interest payment that fully settles the loan records
  // the principal, then throws "Cannot record repayment on fully_repaid loan"
  // on the interest leg, leaving a half-posted transaction.
  const parts: Array<[PaymentType, number]> = [
    ['interest', parseFloat((formData.get('repayment_interest') as string) ?? '0') || 0],
    ['penalty', parseFloat((formData.get('repayment_penalty') as string) ?? '0') || 0],
    ['principal', parseFloat((formData.get('repayment_principal') as string) ?? '0') || 0],
  ]
  const nonZero = parts.filter(([, amt]) => amt > 0)
  if (nonZero.length === 0) throw new Error('Enter at least one of principal / interest / penalty')

  for (const [type, amt] of nonZero) {
    const fd = new FormData()
    fd.set('loan_id', loanId)
    fd.set('payment_type', type)
    fd.set('amount', String(amt))
    fd.set('payment_date', paymentDate)
    if (bankAccountId) fd.set('bank_account_id', bankAccountId)
    if (notes) fd.set('notes', notes)
    // Interest may be routed to the borrower's Interest-in-Suspense leaf.
    if (type === 'interest') {
      const acct = ((formData.get('interest_account_code') as string) ?? '').trim()
      if (acct) fd.set('interest_account_code', acct)
    }
    await recordRepayment(fd)
  }

  revalidatePath('/payments')
  revalidatePath('/receipts')
  revalidatePath('/fund-out')
  revalidatePath('/dashboard')
  return loanId
}

// ─── Repayment start (Finance self-service, mig 20260724050000) ─────────────
// The agreed first instalment for the schedules. NULL = default (the month
// after disbursement, on its day). Display/schedule metadata only.
// 2026-10-12 (user: 现在只能选月份不能选日期): a date — the first instalment's,
// every later one on its day. The RPC keeps it as repayment_start_date with
// its month as the start month (p_month carries the whole date).
export async function setLoanRepaymentStart(
  id: string,
  date: string
): Promise<{ error: string } | undefined> {
  await requireActionOn('/fund-out', 'treasury', 'edit')
  const supabase = await createClient()

  if (!id) return { error: 'Loan id is required' }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !dayjs(date).isValid()) return { error: 'Pick a date' }

  const { data: loan } = await supabase.from('loans').select('disbursement_date').eq('id', id).maybeSingle()
  if (!loan) return { error: 'Loan not found' }
  const disbursed = (loan as { disbursement_date: string | null }).disbursement_date
  if (disbursed && date < disbursed) {
    return { error: `The repayment cannot start before the disbursement, ${dayjs(disbursed).format('D MMM YYYY')}` }
  }

  const { error } = await supabase.rpc('set_loan_repayment_start' as never, {
    p_loan_id: id,
    p_month: date,
  } as never)
  if (error) return { error: `Could not save: ${error.message}` }

  revalidatePath(`/fund-out/${id}`)
  revalidatePath('/fund-out')
  revalidatePath('/dashboard')
  revalidatePath('/reports/loan-aging')
  revalidatePath('/repayment-schedule')
  return undefined
}

// ─── 最低还息单 toggle (user 2026-09-04) ─────────────────────────────────────
// Flagged = "本金可以慢慢还，但每月利息一定要还". Drives the minimum-interest
// tracking on /repayment-schedule and the note on the company statement.
// Display/tracking metadata only — no GL impact. Turned on from a month (2026-10-30): `from` a later month's
// `YYYY-MM`, or none — the first instalment.
export async function setLoanMinPayInterest(
  id: string,
  value: boolean,
  from?: string | null
): Promise<{ error: string } | undefined> {
  await requireActionOn('/fund-out', 'treasury', 'edit')
  const supabase = await createClient()

  if (!id) return { error: 'Loan id is required' }

  const { error } = await supabase.rpc('set_loan_min_pay_interest' as never, {
    p_loan_id: id,
    p_value: value,
    p_from: value ? minPayFromDate(from) : null,
  } as never)
  if (error) return { error: `Could not save: ${error.message}` }

  revalidatePath(`/fund-out/${id}`)
  revalidatePath('/repayment-schedule')
  revalidatePath('/reports/company-statement')
  return undefined
}

// ─── Void a recorded repayment (2026-08-20) ──────────────────────────────────
// One atomic SECURITY DEFINER RPC (mig 20260819050000) reverses everything a
// mis-keyed recordRepayment did: mirror JE (both legs flagged is_reversed so
// reports drop the pair), bank-cache bump-down, venture_pool VOID counter-row
// for principal, repayments row deleted, fully_repaid un-flipped when needed.
// Built after a Hookka repayment landed on the wrong loan — void here, then
// re-record on the right one.
export async function voidRepayment(formData: FormData): Promise<{ error: string } | undefined> {
  await requireActionOn('/fund-out', 'treasury', 'void')
  const supabase = await createClient()

  const repaymentId = (formData.get('repayment_id') as string) ?? ''
  const loanId = (formData.get('loan_id') as string) ?? ''
  if (!repaymentId) return { error: 'Repayment id is required' }

  const { error } = await supabase.rpc('void_loan_repayment' as never, {
    p_repayment_id: repaymentId,
  } as never)
  if (error) return { error: `The repayment was not voided: ${error.message}` }

  if (loanId) revalidatePath(`/fund-out/${loanId}`)
  revalidatePath('/fund-out')
  revalidatePath('/repayment-schedule')
  revalidatePath('/reports/loan-aging')
  revalidatePath('/dashboard')
  return undefined
}

// ─── Amend a recorded repayment's AMOUNT (2026-09-03) ────────────────────────
// User: "不能直接点开receipt 的单去edit?" — in-place fix for a mis-keyed
// amount, without voiding the whole thing. One atomic RPC adjusts the
// repayments row, its GL entry (audit note stamped), the bank cache delta,
// venture_pool counter + loan status for principal. Ambiguous cases (no or
// several matching JEs) error out and the void + re-record path applies.
export async function amendRepayment(
  formData: FormData,
): Promise<{ error?: string; old?: number; newAmount?: number }> {
  await requireActionOn(['/payments', '/receipts'], 'treasury', 'edit')
  const supabase = await createClient()

  const repaymentId = ((formData.get('repayment_id') as string) ?? '').trim()
  const newAmount = parseFloat((formData.get('new_amount') as string) ?? '')
  const reason = ((formData.get('reason') as string) ?? '').trim()
  if (!repaymentId) return { error: 'Repayment id is required' }
  if (!Number.isFinite(newAmount) || newAmount <= 0) return { error: '金额必须大于 0' }
  if (!reason) return { error: '写一句原因(会记进 GL 的审计注记)' }

  const { data, error } = await supabase.rpc('amend_loan_repayment' as never, {
    p_repayment_id: repaymentId,
    p_new_amount: newAmount,
    p_reason: reason,
  } as never)
  if (error) return { error: error.message }

  const res = (data ?? {}) as { old?: number; new?: number }
  revalidatePath('/receipts')
  revalidatePath('/fund-out')
  revalidatePath('/repayment-schedule')
  revalidatePath('/reports')
  revalidatePath('/dashboard')
  return { old: Number(res.old ?? 0), newAmount: Number(res.new ?? newAmount) }
}

// ─── Amend a recorded repayment's DATE (2026-10-02) ──────────────────────────
// User: "这个日期我录错了怎么办？能自己改吗？" — the same in-place fix as the
// amount, for the day. One atomic RPC moves the repayments row and its one GL
// entry (transaction date + period, audit note stamped); the amount, the bank
// and the pool are not touched. It refuses a closed month, a future date and a
// repayment already matched in a bank reconciliation.
export async function amendRepaymentDate(
  formData: FormData,
): Promise<{ error?: string; old?: string; newDate?: string }> {
  await requireActionOn(['/payments', '/payments/[id]', '/receipts'], 'treasury', 'edit')
  const supabase = await createClient()

  const repaymentId = ((formData.get('id') as string) ?? '').trim()
  const newDate = ((formData.get('new_date') as string) ?? '').trim()
  const reason = ((formData.get('reason') as string) ?? '').trim()
  if (!repaymentId) return { error: 'Repayment id is required' }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(newDate)) return { error: '选一个日期' }
  if (!reason) return { error: '写一句原因(会留在记录里)' }

  const { data, error } = await supabase.rpc('amend_loan_repayment_date' as never, {
    p_repayment_id: repaymentId,
    p_new_date: newDate,
    p_reason: reason,
  } as never)
  if (error) return { error: error.message }

  const res = (data ?? {}) as { old?: string; new?: string }
  revalidatePath('/receipts')
  revalidatePath('/fund-out')
  revalidatePath('/repayment-schedule')
  revalidatePath('/reports')
  revalidatePath('/dashboard')
  return { old: res.old, newDate: res.new ?? newDate }
}

// ─── Amend an active loan: the terms in force recalculated ────────────────────
// Principal is the top approval authority, so edits apply immediately via the
// amend_loan SECURITY DEFINER RPC (audited by loans.updated_at). Only the
// fields the form sends are changed. Treasury · Edit without Approve
// (2026-10-27, the user: "Finance 也能提交「从第一期起重算」给 Principal 核准")
// FILES the same change for the Principal — the rate, the tenure, compounding —
// and the approval applies it (file_terms_change p_whole).
export async function amendLoan(formData: FormData): Promise<{ error: string } | undefined> {
  const user = await requireAnyActionOn('/fund-out', ['treasury', 'approve'], ['treasury', 'edit'])
  const refused = canDo(user, 'treasury', 'approve') ? await amendLoanWork(formData) : await fileWholeLoan(formData)
  if (refused) return refused
  redirect(`/fund-out/${formData.get('loan_id') as string}`)
}

/** The whole terms filed for the Principal: the rate, the tenure, compounding — never the disbursement or the terms' words. */
async function fileWholeLoan(formData: FormData): Promise<{ error: string } | undefined> {
  const supabase = await createClient()

  const loanId = (formData.get('loan_id') as string) ?? ''
  if (!loanId) return { error: 'Loan id is required' }
  const ratePctRaw = ((formData.get('effective_rate_percent') as string) ?? '').trim()
  let rate: number | null = null
  if (ratePctRaw !== '') {
    const ratePct = parseFloat(ratePctRaw)
    if (isNaN(ratePct) || ratePct < 0 || ratePct >= ratePctCap(formData)) return { error: 'The rate must be from 0 to 100% a month.' }
    rate = monthlyRateOf(ratePct, rateBasisOf(formData.get('rate_basis')))
  }
  const tenureRaw = ((formData.get('tenure_months') as string) ?? '').trim()
  let tenure: number | null = null
  if (tenureRaw !== '') {
    const n = parseInt(tenureRaw, 10)
    if (isNaN(n) || n < 1 || n > 120) return { error: 'The tenure is a whole number of months from 1 to 120.' }
    tenure = n
  }
  const compound = compoundSent(formData)
  // A fixed amount a month (2026-10-27), and the month the fixed term ends.
  const ppm = principalPerMonthSent(formData)
  if (!ppm.ok) return { error: ppm.error }
  if (ppm.value !== null && tenure !== null) return { error: 'Choose a fixed amount a month, a number of months or no fixed term — one of them.' }
  const openFrom = openFromSent(formData)
  if (rate === null && tenure === null && compound === null && ppm.value === null && !openFrom) {
    return { error: 'Nothing was changed — change the rate, the repayment or compounding first.' }
  }
  const reason = ((formData.get('reason') as string) ?? '').trim()

  const { data: filed, error } = await supabase.rpc('file_terms_change' as never, {
    p_record_kind: 'loan',
    p_record_id: loanId,
    // The database takes the month the terms in force began; a date is asked all the same.
    p_effective_from: officeToday(),
    p_rate: rate,
    p_remaining_months: tenure,
    p_compound_interest: compound,
    p_reason: reason || null,
    p_whole: true,
    p_principal_per_month: ppm.value,
    p_open_from: openFrom ? `${openFrom}-01` : null,
  } as never)
  if (error) return { error: `Not submitted: ${error.message}` }
  const basisErr = await keepRequestBasis(supabase, 'loan', filed, formData)
  if (basisErr) return { error: `Submitted, but not that its rate is per year / per month: ${basisErr}` }
  revalidatePath(`/fund-out/${loanId}`)
  revalidatePath('/fund-out')
  revalidatePath('/approvals')
  return undefined
}

async function amendLoanWork(formData: FormData): Promise<{ error: string } | undefined> {
  // Applied at once is Treasury · Approve's — the RPC asks it too.
  await requireActionOn('/fund-out', 'treasury', 'approve')
  const supabase = await createClient()

  const loanId = (formData.get('loan_id') as string) ?? ''
  if (!loanId) return { error: 'Loan id is required' }

  // Only what the form sends is changed (lib/fund-amend — the forms send what was edited, 2026-10-16).
  const ratePctRaw = (formData.get('effective_rate_percent') as string) ?? ''
  const tenureRaw = (formData.get('tenure_months') as string) ?? ''
  const disbursementDate = (formData.get('disbursement_date') as string) || null
  const repaymentTerms = (formData.get('repayment_terms') as string) ?? ''
  const compound = compoundSent(formData)

  const payload: Record<string, Json> = {}
  if (compound !== null) payload.compound_interest = compound

  if (ratePctRaw.trim() !== '') {
    const ratePct = parseFloat(ratePctRaw)
    if (isNaN(ratePct) || ratePct < 0 || ratePct >= ratePctCap(formData)) return { error: 'The rate must be from 0 to 100% a month.' }
    payload.effective_rate = monthlyRateOf(ratePct, rateBasisOf(formData.get('rate_basis')))
  }
  if (tenureRaw.trim() !== '') {
    const tenure = parseInt(tenureRaw, 10)
    if (isNaN(tenure) || tenure < 1 || tenure > 120) return { error: 'The tenure is a whole number of months from 1 to 120.' }
    payload.tenure_months = tenure
  }
  // A fixed amount a month (2026-10-27): its months are worked out from what the terms began on.
  const ppm = principalPerMonthSent(formData)
  if (!ppm.ok) return { error: ppm.error }
  if (ppm.value !== null) {
    if ('tenure_months' in payload) return { error: 'Choose a fixed amount a month, a number of months or no fixed term — one of them.' }
    payload.principal_per_month = ppm.value
  }
  if (disbursementDate) payload.disbursement_date = disbursementDate
  if (repaymentTerms.trim()) payload.repayment_terms = repaymentTerms.trim()

  const { error } = await supabase.rpc('amend_loan', { p_loan_id: loanId, p_payload: payload })
  if (error) return { error: `Not saved: ${error.message}` }
  const basisErr = await keepDealBasis(supabase, 'loan', loanId, formData)
  if (basisErr) return { error: `The terms were saved, but not that the rate is per year / per month: ${basisErr}` }
  // No fixed term from a later month: the terms just saved end their fixed term there, the interest kept on the same amount.
  const openFrom = openFromSent(formData)
  if (openFrom) {
    const { error: openErr } = await supabase.rpc('amend_loan_from', {
      p_loan_id: loanId,
      p_effective_from: `${openFrom}-01`,
      p_effective_rate: null,
      p_remaining_months: null,
      p_compound_interest: null,
      p_reason: ((formData.get('reason') as string) ?? '').trim() || null,
      p_no_fixed_term: true,
      p_interest_keeps_base: true,
    })
    if (openErr) {
      return { error: `The terms were saved, but their fixed term was not ended from ${amendMonthWords(openFrom)}: ${explainAmendRefusal(openErr.message) ?? openErr.message}` }
    }
  }

  revalidatePath(`/fund-out/${loanId}`)
  revalidatePath('/fund-out')
  revalidatePath('/repayment-schedule')
  revalidatePath('/dashboard')
  return undefined
}

// ─── 「从某月起生效」 (user 2026-09-21) ────────────────────────────────────────
// Principal-only like amendLoan, but the months before the chosen one keep
// their old terms (treasury_terms_history + lib/treasury-terms). Treasury · Edit
// without Approve FILES the change for the Principal (file_terms_change, 2026-10-24).
export async function amendLoanFrom(formData: FormData): Promise<{ error: string } | undefined> {
  const user = await requireAnyActionOn('/fund-out', ['treasury', 'approve'], ['treasury', 'edit'])
  const refused = await amendLoanFromWork(formData, canDo(user, 'treasury', 'approve'))
  if (refused) return refused
  redirect(`/fund-out/${formData.get('loan_id') as string}`)
}

async function amendLoanFromWork(formData: FormData, direct = true): Promise<{ error: string } | undefined> {
  const supabase = await createClient()

  const loanId = (formData.get('loan_id') as string) ?? ''
  if (!loanId) return { error: 'Loan id is required' }
  const fromYM = ((formData.get('effective_from') as string) ?? '').trim()
  if (!/^\d{4}-\d{2}$/.test(fromYM)) return { error: 'Choose the month it takes effect.' }

  const ratePctRaw = ((formData.get('effective_rate_percent') as string) ?? '').trim()
  let rate: number | null = null
  if (ratePctRaw !== '') {
    const ratePct = parseFloat(ratePctRaw)
    if (isNaN(ratePct) || ratePct < 0 || ratePct >= ratePctCap(formData)) return { error: 'The rate must be from 0 to 100% a month.' }
    rate = monthlyRateOf(ratePct, rateBasisOf(formData.get('rate_basis')))
  }
  const remainingRaw = ((formData.get('remaining_months') as string) ?? '').trim()
  let remaining: number | null = null
  if (remainingRaw !== '') {
    const n = parseInt(remainingRaw, 10)
    if (isNaN(n) || n < 1 || n > 120) return { error: 'The months left are a whole number from 1 to 120, or blank to keep the end month.' }
    remaining = n
  }
  const reason = ((formData.get('reason') as string) ?? '').trim()
  const noFixedTerm = formData.get('no_fixed_term') === 'on'
  const interestOnOriginal = formData.get('interest_on_original') === 'on'
  const interestKeepsBase = formData.get('interest_keeps_base') === 'on'
  if (interestOnOriginal && interestKeepsBase) return { error: 'Choose one amount for the interest to be charged on.' }
  // A fixed amount a month (2026-10-27), and the month the fixed term ends.
  const ppm = principalPerMonthSent(formData)
  if (!ppm.ok) return { error: ppm.error }
  if (ppm.value !== null && (noFixedTerm || remaining !== null)) return { error: 'Choose a fixed amount a month, a number of months or no fixed term — one of them.' }
  const openFrom = openFromSent(formData)
  if (openFrom && noFixedTerm) return { error: 'With no fixed term there is no fixed term to end later.' }
  if (openFrom && openFrom <= fromYM) return { error: `No fixed term from has to come after ${amendMonthWords(fromYM)}, when the new terms start.` }

  if (!direct) {
    const { data: filed, error: fileErr } = await supabase.rpc('file_terms_change' as never, {
      p_record_kind: 'loan',
      p_record_id: loanId,
      p_effective_from: `${fromYM}-01`,
      p_rate: rate,
      p_remaining_months: noFixedTerm ? null : remaining,
      p_compound_interest: compoundSent(formData),
      p_no_fixed_term: noFixedTerm,
      p_interest_on_original: interestOnOriginal,
      p_interest_keeps_base: interestKeepsBase,
      p_reason: reason || null,
      p_principal_per_month: ppm.value,
      p_open_from: openFrom ? `${openFrom}-01` : null,
    } as never)
    if (fileErr) return { error: `Not submitted: ${explainAmendRefusal(fileErr.message) ?? fileErr.message}` }
    const basisErr = await keepRequestBasis(supabase, 'loan', filed, formData)
    if (basisErr) return { error: `Submitted, but not that its rate is per year / per month: ${basisErr}` }
    revalidatePath(`/fund-out/${loanId}`)
    revalidatePath('/fund-out')
    revalidatePath('/approvals')
    return undefined
  }

  // Applied at once is Treasury · Approve's — the RPC asks it too.
  await requireActionOn('/fund-out', 'treasury', 'approve')
  const { error } = await supabase.rpc('amend_loan_from', {
    p_loan_id: loanId,
    p_effective_from: `${fromYM}-01`,
    p_effective_rate: rate,
    p_remaining_months: noFixedTerm ? null : remaining,
    // Not sent = as it is (the RPC keeps a null).
    p_compound_interest: compoundSent(formData),
    p_reason: reason || null,
    p_no_fixed_term: noFixedTerm,
    p_interest_on_original: interestOnOriginal,
    p_interest_keeps_base: interestKeepsBase,
    p_principal_per_month: ppm.value,
  })
  if (error) return { error: `Not saved: ${explainAmendRefusal(error.message) ?? error.message}` }
  const basisErr = await keepDealBasis(supabase, 'loan', loanId, formData)
  if (basisErr) return { error: `The terms were saved, but not that the rate is per year / per month: ${basisErr}` }
  // No fixed term from a later month: the terms just applied end their fixed term there, the interest kept on the same amount.
  if (openFrom) {
    const { error: openErr } = await supabase.rpc('amend_loan_from', {
      p_loan_id: loanId,
      p_effective_from: `${openFrom}-01`,
      p_effective_rate: null,
      p_remaining_months: null,
      p_compound_interest: null,
      p_reason: reason || null,
      p_no_fixed_term: true,
      p_interest_keeps_base: true,
    })
    if (openErr) {
      return { error: `The new terms were applied, but their fixed term was not ended from ${amendMonthWords(openFrom)}: ${explainAmendRefusal(openErr.message) ?? openErr.message}` }
    }
  }

  revalidatePath(`/fund-out/${loanId}`)
  revalidatePath('/fund-out')
  revalidatePath('/repayment-schedule')
  revalidatePath('/reports/company-statement')
  revalidatePath('/reports/loan-aging')
  revalidatePath('/dashboard')
  return undefined
}

/**
 * Amend terms answered in words (2026-10-16, the Finance phone app's deal):
 * the same gate and work as `amendLoan` / `amendLoanFrom`, without the
 * redirect to the portal's page — the app stays on its own screen.
 */
export async function amendLoanInWords(mode: 'from' | 'whole', formData: FormData): Promise<{ ok: true; filed?: boolean } | { ok: false; reason: string }> {
  // Treasury · Edit files either change for the Principal (the whole terms since 2026-10-27); Approve applies it.
  const user = await requireAnyActionOn('/fund-out', ['treasury', 'approve'], ['treasury', 'edit'])
  const direct = canDo(user, 'treasury', 'approve')
  try {
    const refused = mode === 'from' ? await amendLoanFromWork(formData, direct) : direct ? await amendLoanWork(formData) : await fileWholeLoan(formData)
    return refused ? { ok: false, reason: refused.error } : { ok: true, filed: !direct }
  } catch (e) {
    return { ok: false, reason: e instanceof Error && e.message ? e.message : 'The terms could not be changed.' }
  }
}

// ─── 资金来源 (Finance self-service, mig 20260722000000) ─────────────────────
// Unlike amendLoan (Principal-only, whole-terms edit), this may be called by
// Finance too: the set_loan_funding_source RPC rewrites ONLY the
// `· 资金来源: X` segment inside repayment_terms — rates, tenure, dates and
// the rest of the terms text are untouchable through this path. Empty value
// removes the segment (badge disappears).
export async function setLoanFundingSource(
  formData: FormData
): Promise<{ error: string } | undefined> {
  await requireActionOn('/fund-out', 'treasury', 'edit')
  const supabase = await createClient()

  const loanId = (formData.get('loan_id') as string) ?? ''
  if (!loanId) return { error: 'Loan id is required' }
  // `·` is the segment delimiter the badge parser splits on — strip it here
  // too so what the user sees submitted matches what the RPC stores.
  const source = ((formData.get('funding_source') as string) ?? '')
    .replace(/[·\r\n]+/g, ' ')
    .trim()
  if (source.length > 60) return { error: 'A funding source is 60 characters at most.' }

  const { error } = await supabase.rpc('set_loan_funding_source' as never, {
    p_loan_id: loanId,
    p_source: source,
  } as never)
  if (error) return { error: `Could not save: ${error.message}` }

  revalidatePath(`/fund-out/${loanId}`)
  revalidatePath('/fund-out')
  revalidatePath('/repayment-schedule')
  return undefined
}

// ─── Cancel loan (Finance) ───────────────────────────────────────────────────
// Two paths depending on current loan status:
//  - pending_approval → cancel directly via cancel_loan_and_approval (mig 17/107)
//  - active           → file a loan_cancel approval_request (mig 226). Principal
//                        approves, then approveRequest fires execute_loan_cancel
//                        and reverses the bank/venture-pool/JE side.

export async function cancelLoan(formData: FormData) {
  await requireActionOn('/fund-out', 'treasury', 'void')
  const supabase = await createClient()

  const id = (formData.get('id') as string) ?? ''
  const reason = ((formData.get('reason') as string) ?? '').trim() || null
  if (!id) throw new Error('Loan id is required')

  const { data: loan, error: loanErr } = await supabase
    .from('loans')
    .select('status')
    .eq('id', id)
    .single()
  if (loanErr || !loan) throw new Error('Loan not found')

  if (loan.status === 'pending_approval') {
    const { error: rpcErr } = await supabase.rpc('cancel_loan_and_approval', {
      p_loan_id: id,
    })
    if (rpcErr) throw new Error(`Failed to cancel loan: ${rpcErr.message}`)
    revalidatePath('/fund-out')
    revalidatePath('/approvals')
    revalidatePath('/dashboard')
    redirect('/fund-out')
  }

  if (loan.status === 'active') {
    // Item 3: active-loan cancellation requires Principal approval. RPC files
    // the approval_request and refuses if any repayment is recorded.
    const { error: reqErr } = await supabase.rpc('request_loan_cancel', {
      p_loan_id: id,
      p_reason: reason ?? undefined,
    })
    if (reqErr) {
      throw new Error(`Failed to file cancellation request: ${reqErr.message}`)
    }
    revalidatePath(`/fund-out/${id}`)
    revalidatePath('/approvals')
    return
  }

  throw new Error(`Cannot cancel a ${loan.status} loan`)
}

// ─── Cancel a loan still waiting for approval, from the hub's drawer ─────────
// (2026-10-15, the Finance revamp v2 — D12): the same RPC as the loan page's
// *Cancel this loan*, answered in words instead of a redirect — the drawer
// stays on the hub and says so. An active loan's cancellation (a reason, the
// Principal's approval, refused once a repayment is recorded) stays on its page.

export async function cancelPendingLoan(id: string): Promise<{ error: string } | undefined> {
  await requireActionOn('/fund-out', 'treasury', 'void')
  const supabase = await createClient()
  if (!id) return { error: 'Which loan? Open it again.' }

  const { data: loan } = await supabase.from('loans').select('status').eq('id', id).maybeSingle()
  if (!loan) return { error: 'This loan is not there any more.' }
  if ((loan as { status: string }).status !== 'pending_approval') {
    return { error: 'Only a loan still waiting for approval is cancelled here — its own page requests the cancellation of an active one.' }
  }
  const { error } = await supabase.rpc('cancel_loan_and_approval', { p_loan_id: id })
  if (error) return { error: `The loan was not cancelled: ${error.message}` }

  revalidatePath('/fund-out')
  revalidatePath('/approvals')
  revalidatePath('/dashboard')
  return undefined
}

// ─── Request an active loan's cancellation, from its full page ──────────────
// (2026-10-15, the Finance revamp v2 — D06's panel): the same RPC as the old
// page's *Request cancellation (needs Principal)* — it files the approval and
// refuses once a repayment is recorded — answered in words, never thrown
// (production would read a thrown message as a digest).

export async function requestLoanCancel(id: string, reason: string): Promise<{ error: string } | undefined> {
  await requireActionOn('/fund-out', 'treasury', 'void')
  const supabase = await createClient()
  const why = (reason ?? '').trim()
  if (!id) return { error: 'Which loan? Open it again.' }
  if (!why) return { error: 'Say why it is cancelled — the Principal reads it.' }

  const { data: loan } = await supabase.from('loans').select('status').eq('id', id).maybeSingle()
  if (!loan) return { error: 'This loan is not there any more.' }
  if ((loan as { status: string }).status !== 'active') return { error: 'Only an active loan’s cancellation is requested — a pending one is cancelled at once.' }

  const { error } = await supabase.rpc('request_loan_cancel', { p_loan_id: id, p_reason: why.slice(0, 200) })
  if (error) return { error: `The cancellation was not filed: ${error.message}` }

  revalidatePath(`/fund-out/${id}`)
  revalidatePath('/fund-out')
  revalidatePath('/approvals')
  return undefined
}

// ─── List loans payable via debit voucher (Finance) — Phase 7 Step 12b ──────
//
// Active loans with outstanding > 0 + enriched with current-period overdue
// flag. Used by the "this is a loan repayment" checkbox in the voucher form.

export async function listPayableLoans() {
  await requirePermission('treasury')
  const supabase = await createClient()

  const [{ data: loans }, { data: outstanding }, { data: overdues }, { data: companies }] =
    await Promise.all([
      supabase
        .from('loans')
        .select('id, company_id, principal, effective_rate, status, disbursement_date')
        .eq('status', 'active'),
      supabase.from('loan_outstanding').select('loan_id, outstanding'),
      supabase
        .from('overdue_records')
        .select('loan_id, period_month, is_overdue, status')
        .eq('status', 'pending'),
      supabase.from('companies').select('id, name, short_code'),
    ])

  const outstandingMap = new Map(
    (outstanding ?? []).map((o) => [o.loan_id, Number(o.outstanding)])
  )
  const overdueMap = new Map<string, { period_month: string; count: number }>()
  for (const o of overdues ?? []) {
    const prev = overdueMap.get(o.loan_id)
    if (!prev) {
      overdueMap.set(o.loan_id, { period_month: o.period_month, count: 1 })
    } else {
      prev.count += 1
      if (o.period_month > prev.period_month) prev.period_month = o.period_month
    }
  }
  const companyMap = new Map((companies ?? []).map((c) => [c.id, c.name as string]))

  return (loans ?? [])
    .map((l) => ({
      id: l.id,
      company_id: l.company_id,
      company_name: companyMap.get(l.company_id) ?? '—',
      principal: Number(l.principal),
      effective_rate: Number(l.effective_rate),
      outstanding: outstandingMap.get(l.id) ?? Number(l.principal),
      overdue_count: overdueMap.get(l.id)?.count ?? 0,
      latest_overdue_period: overdueMap.get(l.id)?.period_month ?? null,
    }))
    .filter((l) => l.outstanding > 0)
    .sort((a, b) => b.overdue_count - a.overdue_count)
}

// ─── Export loan portfolio as CSV ─────────────────────────────────────────────

export async function exportLoansCSV(): Promise<string> {
  await requireActionOn('/fund-out', 'treasury', 'export')
  const supabase = await createClient()

  const { data: loans } = await supabase
    .from('loans')
    .select('*, companies(name, short_code)')
    .order('status')
    .order('disbursement_date', { ascending: false })

  if (!loans || loans.length === 0) throw new Error('No loans to export')

  const header = 'Company,Short Code,Principal (RM),Base Rate (%/mo),Risk Premium (%/mo),Effective Rate (%/mo),Disbursement Date,Status'
  const rows = loans.map(l => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const co = (l as any).companies
    return [
      `"${co?.name ?? ''}"`,
      co?.short_code ?? '',
      Number(l.principal).toFixed(2),
      (Number(l.base_rate) * 100).toFixed(3),
      (Number(l.risk_premium) * 100).toFixed(3),
      (Number(l.effective_rate) * 100).toFixed(3),
      l.disbursement_date ?? '',
      l.status,
    ].join(',')
  })

  return [header, ...rows].join('\n')
}

// ─── A repaid deal's unpaid interest: waived or still owed (2026-11-27, mig 20261127090952) ─────────────────────
// The user: CONTS's 10,000 repaid with its interest unpaid — "要收"; the deals settled some other way — "schedule 也别
// 显示还欠" · "完全不显示". Waived, its schedule shows none of what was left; not, it is owed until it comes in.
// Display only — no journal.
export async function setLoanInterestWaived(id: string, value: boolean): Promise<{ error: string } | undefined> {
  await requireActionOn('/fund-out', 'treasury', 'edit')
  const supabase = await createClient()
  if (!id) return { error: 'Deal id is required' }
  const { error } = await supabase.rpc('set_loan_interest_waived' as never, { p_loan_id: id, p_value: value } as never)
  if (error) return { error: `Could not save: ${error.message}` }
  revalidatePath(`/fund-out/${id}`)
  revalidatePath('/repayment-schedule')
  return undefined
}
