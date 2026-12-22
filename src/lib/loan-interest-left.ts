import type { SupabaseClient } from '@supabase/supabase-js'
import { buildRepaymentPlan } from './repayment-plan'
import { loanStart } from './repayment-start'
import { minPayPlanFrom } from './min-pay'
import { fetchTermsHistory, isLoanPrincipal, termsForLoan } from './treasury-terms-data'

// A repaid loan's interest still to collect (2026-12-22 — the user, on The Cont's 10,000: its principal repaid, its
// RM 1,600.04 interest received later; "可以，帮我改"). The same plan the loan page builds (loan-page.ts), so Record
// repayment takes no more than the strip over the schedule says is owed.

type Row = Record<string, unknown>

/** What the loan's plan leaves unpaid, as of `today` — 0 when nothing is. */
export async function loanInterestLeft(supabase: SupabaseClient, loan: Row & { id: string }, today: string): Promise<number> {
  const [{ data: reps }, hist] = await Promise.all([
    supabase.from('repayments').select('payment_date, payment_type, amount').eq('loan_id', loan.id),
    fetchTermsHistory(supabase, 'loan', [loan.id]),
  ])
  const plan = buildRepaymentPlan({
    terms: termsForLoan(loan as unknown as Parameters<typeof termsForLoan>[0], hist.get(loan.id) ?? []),
    payments: ((reps ?? []) as Row[]).map((r) => ({
      date: String(r.payment_date).slice(0, 10),
      type: r.payment_type as string,
      amount: Number(r.amount),
      ref: null,
    })),
    isPrincipal: isLoanPrincipal,
    today,
    dueDay: loanStart(loan as Parameters<typeof loanStart>[0]).day,
    status: loan.status as string,
    minPayFromYM: minPayPlanFrom(loan as { min_pay_interest?: boolean; min_pay_interest_from?: string | null }),
  })
  return Math.max(0, Math.round(plan.outstandingDue * 100) / 100)
}
