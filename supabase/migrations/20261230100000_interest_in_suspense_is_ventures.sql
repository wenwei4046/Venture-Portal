-- ============================================================================
-- 20261230100000_interest_in_suspense_is_ventures.sql
-- The month-end interest run is Venture's (2026-12-30 — the user, on RM 750.13 of loan interest under Unallocated:
-- "不应该有unallocated" → "可以，归去 Venture").
-- ============================================================================
--
-- derive_journal_segment() knew a loan, a fund source and a repayment as treasury (Venture, in every report), not the
-- entries interest in suspense posts ('iis_month', 'iis_catchup') nor a fund contra ('fund_contra'): the interest a
-- month's run takes to 5027 / 6000 landed in Unallocated. The rest of the function is 20260911010000's, word for word.
-- The one entry of this financial year it had put in the P&L, JE-202611-1254, moves to treasury; entries dated by
-- 30 Jun 2026 are the audited year's and stay. No figure changes, only whose it is. Running this twice changes nothing.

CREATE OR REPLACE FUNCTION public.derive_journal_segment(p_reference_type text, p_reference_id uuid)
RETURNS gl_segment
LANGUAGE plpgsql
AS $function$
DECLARE
    v_billing_mode TEXT;
    v_dept_name    TEXT;
    v_voucher_type TEXT;
    v_pv_ref_type  TEXT;
    v_pv_ref_id    UUID;
    v_line_scope   TEXT;
BEGIN
    IF p_reference_type IS NULL THEN
        RETURN 'unallocated'::gl_segment;
    END IF;

    -- Mig 20261230100000: interest in suspense and fund contras are loans' and fund sources' own entries.
    IF p_reference_type IN ('loan', 'fund_source', 'repayment', 'iis_month', 'iis_catchup', 'fund_contra') THEN
        RETURN 'treasury'::gl_segment;
    END IF;

    IF p_reference_type IN (
        'salary', 'director_payout', 'payroll_disbursement', 'hr_monthly_payroll'
    ) THEN
        RETURN 'director_office'::gl_segment;
    END IF;

    IF p_reference_type = 'invoice' AND p_reference_id IS NOT NULL THEN
        SELECT billing_mode INTO v_billing_mode
          FROM invoices WHERE id = p_reference_id;
        IF v_billing_mode IS NOT NULL THEN
            RETURN billing_mode_to_segment(v_billing_mode);
        END IF;
        RETURN 'corporate'::gl_segment;
    END IF;

    IF p_reference_type = 'invoice_paid_credit' AND p_reference_id IS NOT NULL THEN
        SELECT inv.billing_mode INTO v_billing_mode
          FROM payment_vouchers pv
          JOIN invoices inv ON inv.id = pv.reference_id
         WHERE pv.id = p_reference_id
           AND pv.reference_type = 'invoice';
        IF v_billing_mode IS NOT NULL THEN
            RETURN billing_mode_to_segment(v_billing_mode);
        END IF;
        RETURN 'corporate'::gl_segment;
    END IF;

    IF p_reference_type IN ('dept_expense_request', 'dept_payment_request')
       AND p_reference_id IS NOT NULL THEN
        SELECT d.name INTO v_dept_name
          FROM dept_payment_requests dpr
          JOIN departments d ON d.id = dpr.department_id
         WHERE dpr.id = p_reference_id;
        IF v_dept_name IS NOT NULL THEN
            RETURN dept_to_segment(v_dept_name);
        END IF;
        RETURN 'corporate'::gl_segment;
    END IF;

    IF p_reference_type = 'dept_transfer' THEN
        RETURN 'hr'::gl_segment;
    END IF;

    IF p_reference_type = 'claim' AND p_reference_id IS NOT NULL THEN
        SELECT d.name INTO v_dept_name
          FROM claims c
          LEFT JOIN departments d ON d.id = c.department_id
         WHERE c.id = p_reference_id;
        IF v_dept_name IS NOT NULL THEN
            RETURN dept_to_segment(v_dept_name);
        END IF;
        RETURN 'corporate'::gl_segment;
    END IF;

    IF p_reference_type = 'payment_voucher' AND p_reference_id IS NOT NULL THEN
        SELECT voucher_type, reference_type, reference_id
          INTO v_voucher_type, v_pv_ref_type, v_pv_ref_id
          FROM payment_vouchers WHERE id = p_reference_id;

        IF v_voucher_type = 'loan_repayment' THEN
            RETURN 'treasury'::gl_segment;
        END IF;

        IF v_voucher_type = 'salary_payout' THEN
            RETURN 'director_office'::gl_segment;
        END IF;

        IF v_voucher_type = 'billing_payment'
           AND v_pv_ref_type = 'invoice' AND v_pv_ref_id IS NOT NULL THEN
            SELECT billing_mode INTO v_billing_mode
              FROM invoices WHERE id = v_pv_ref_id;
            IF v_billing_mode IS NOT NULL THEN
                RETURN billing_mode_to_segment(v_billing_mode);
            END IF;
        END IF;

        IF v_pv_ref_type = 'payroll_disbursement' THEN
            -- Mig 20260910150000: the lines say who the voucher pays.
            -- Mig 20260911010000: BOTH scopes are hr — every payout spends
            -- the HR custody pot (staff and directors alike since 2026-08-07;
            -- source_pool = dept_pool_hr on the voucher). Each department's
            -- own cash-out is the funding drain, bridged in the Cash Flow.
            SELECT l.scope INTO v_line_scope
              FROM payroll_voucher_lines l
             WHERE l.voucher_id = p_reference_id
             LIMIT 1;
            IF v_line_scope IN ('staff', 'directors') THEN
                RETURN 'hr'::gl_segment;
            END IF;
        END IF;

        IF v_pv_ref_type = 'payroll_disbursement' AND v_pv_ref_id IS NOT NULL THEN
            -- Pre-lines vouchers (Jun–Aug 2026 are backfilled, this is belt and braces).
            IF EXISTS (SELECT 1 FROM hr_monthly_payroll mp WHERE mp.id = v_pv_ref_id) THEN
                RETURN 'hr'::gl_segment;
            END IF;
            IF EXISTS (SELECT 1 FROM director_monthly_payroll dmp WHERE dmp.id = v_pv_ref_id) THEN
                RETURN 'hr'::gl_segment;
            END IF;
            -- v1 director_payouts (retired, pre-custody): legacy answer kept.
            IF EXISTS (SELECT 1 FROM director_payouts dp WHERE dp.id = v_pv_ref_id) THEN
                RETURN 'director'::gl_segment;
            END IF;
        END IF;

        IF v_pv_ref_type = 'dept_payment_request' AND v_pv_ref_id IS NOT NULL THEN
            SELECT d.name INTO v_dept_name
              FROM dept_payment_requests dpr
              JOIN departments d ON d.id = dpr.department_id
             WHERE dpr.id = v_pv_ref_id;
            IF v_dept_name IS NOT NULL THEN
                RETURN dept_to_segment(v_dept_name);
            END IF;
        END IF;

        RETURN 'corporate'::gl_segment;
    END IF;

    RETURN 'unallocated'::gl_segment;
END;
$function$;

UPDATE public.journal_entries
   SET segment = 'treasury'
 WHERE entry_no = 'JE-202611-1254'
   AND reference_type = 'iis_catchup'
   AND segment = 'unallocated';
