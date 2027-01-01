-- HOW MANY REQUESTS WAIT FOR FINANCE IS COUNTED, NOT READ (2027-01-02, PR 6 of the database's lightening). The same number.
--
-- The number beside Payment request in Finance's and the Principal's menu read the whole page behind it, some nine requests (the
-- payrolls with their departments and vouchers, the claims, the staff's requests, the banks), with every page that was opened.
-- This counts them in one.
--
-- The rule is the page's own "Waiting for you" (requests-model.ts › waitingForFinance), by the page's own sources: a payroll
-- that is not funded yet, a claim HR approved and a request of the staff's with no voucher yet. The claims and the staff's
-- requests come from the functions the page reads, so what those leave out, or refuse, is left out and refused here. It runs as
-- whoever asks (SECURITY INVOKER): the payrolls and their vouchers are counted under those tables' own row policies.
-- p_payroll: whether the account sees payroll on that page (canSeePayrollPayouts), as the page asks it.
--
-- To undo: revert the app's commit; the function may stay.

CREATE OR REPLACE FUNCTION public.finance_requests_waiting(p_payroll boolean)
 RETURNS integer
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN
    -- A payroll still to fund: HR's open request, less the vouchers that stand for it (payroll-read.ts).
    CASE WHEN p_payroll THEN (
      SELECT count(*) FROM public.payroll_payment_requests r
       WHERE r.status IN ('submitted', 'pv_generated')
         AND r.amount - coalesce((SELECT sum(v.amount) FROM public.payment_vouchers v
                                   WHERE v.reference_type = 'payroll_payment_request' AND v.reference_id = r.id AND v.status <> 'voided'), 0) > 0.005
    ) ELSE 0 END
    + (SELECT count(*) FROM public.claim_payment_queue() q WHERE q.voucher_id IS NULL)
    + (SELECT count(*) FROM jsonb_array_elements(public.payment_requests_for_finance()) x WHERE x->>'pvId' IS NULL);
END
$function$;

REVOKE ALL ON FUNCTION public.finance_requests_waiting(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finance_requests_waiting(boolean) TO authenticated, service_role;
