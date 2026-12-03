-- The payroll basis lists every provisioned department (2026-12-03, the user: "好，改" — Lead Department's payroll went to
-- Finance and Invoice › Payroll ▾ › Payroll basis never showed it).
--
-- A department provisioned after payroll_runs' columns were drawn is paid in the bucket "other" (mig 20261203120000), and
-- the run keeps one other_opex_total for all of them. The basis needs each one's cost apart: its people's CTC in the
-- month's standing batches, by segment. payroll_batch_lines is HR's and admin's to read (Finance reads the run, not the
-- lines), so this is read through a function gated as the basis' other payroll reads are (Billing or HR Costing · View).

CREATE OR REPLACE FUNCTION public.payroll_other_cost_by_segment(p_period_month DATE)
RETURNS TABLE(segment_key TEXT, ctc NUMERIC)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
    IF auth.uid() IS NOT NULL AND NOT public.has_any_action(ARRAY['billing.view', 'hr_costing.view']) THEN
        RAISE EXCEPTION 'payroll_other_cost_by_segment: needs Billing or HR Costing · View' USING ERRCODE = '42501';
    END IF;
    RETURN QUERY
    SELECT l.segment_key, ROUND(SUM(l.ctc), 2)
      FROM payroll_batch_lines l
      JOIN payroll_batches b ON b.id = l.batch_id
     WHERE l.period_month = p_period_month
       AND l.bucket = 'other'
       AND b.status = 'submitted'
       AND l.segment_key IS NOT NULL
     GROUP BY l.segment_key
     ORDER BY l.segment_key;
END;
$fn$;
REVOKE ALL ON FUNCTION public.payroll_other_cost_by_segment(DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payroll_other_cost_by_segment(DATE) TO authenticated, service_role;

COMMENT ON FUNCTION public.payroll_other_cost_by_segment(DATE) IS
    'Each provisioned department''s payroll cost for a month (bucket other, standing batches), by segment — the payroll basis'' line for a department beyond the fixed ones.';
