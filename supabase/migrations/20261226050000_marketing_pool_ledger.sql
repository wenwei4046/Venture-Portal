-- ============================================================================
-- 20261226050000_marketing_pool_ledger.sql
-- Marketing's own P&L and Cash Flow, for the AI of somebody who opens Marketing › Pool (2026-12-26 — the owner, of a
-- Marketing manager's AI: "如果要读他 marketing 的 finance status( pnl & cashflow) 的话，是可以读得到的吗？", then "补上吧").
-- ============================================================================
--
-- The page reads the ledger through the service role, which the AI connector never uses; the person's own key reads none
-- of it (the journal opens to the treasury). This is the door between them: what that page works Marketing's figures out
-- of, and nothing else's, for whoever holds Marketing pool · View.
--
-- Figures and no words: a line's entry (a number of its own, not the ledger's), day, account and sides; the pool's
-- internal transfers by their voucher's number. No payee, no description, no other department's line. The figures are
-- worked out by the portal's own code (lib/monthly-statements.ts), so they are the page's to the cent.
--
-- No row policy, no table and nobody's page changes. Running it twice changes nothing.

CREATE OR REPLACE FUNCTION public.marketing_pool_ledger()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF public.has_any_action(ARRAY['marketing_pool.view']) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Marketing''s pool is not open to your account.' USING ERRCODE = '42501';
  END IF;

  RETURN (
    WITH own AS (
      SELECT p.id, p.transaction_type::text AS type, p.amount, p.created_at, p.description
        FROM public.dept_pools p
        JOIN public.departments d ON d.id = p.department_id
       WHERE d.name = 'Marketing'
         AND p.transaction_type IN ('inter_billing_out', 'np_in', 'expense_out')
    ), moved AS (
      -- What the Cash Flow's bridge reads, by the same rows (lib/inter-billing-cash-flow.ts › fetchInterBillingCashFlow):
      -- what Marketing paid another department, …
      SELECT o.id, 'paid' AS kind, substring(o.description from 'HV-OR-[0-9]+-[0-9]+') AS ref, o.amount, o.created_at
        FROM own o WHERE o.type = 'inter_billing_out'
      UNION ALL
      -- … what it was paid back, where the one who paid is there, …
      SELECT o.id, 'received', substring(o.description from 'HV-OR-[0-9]+-[0-9]+'), o.amount, o.created_at
        FROM own o
       WHERE o.type = 'np_in' AND o.description LIKE 'PV HV-OR-%'
         AND EXISTS (SELECT 1 FROM public.dept_pools payer
                      WHERE payer.transaction_type = 'inter_billing_out'
                        AND substring(payer.description from 'HV-OR-[0-9]+-[0-9]+') = substring(o.description from 'HV-OR-[0-9]+-[0-9]+'))
      UNION ALL
      -- … and what it gave HR for its payroll: a round's total, never one person's.
      SELECT o.id, 'funded', substring(o.description from 'HV-PV-[0-9]+-[0-9]+'), o.amount, o.created_at
        FROM own o
       WHERE o.type = 'expense_out'
         AND (o.description LIKE 'PV HV-PV-%: Payroll bank transfer%' OR o.description LIKE 'PV HV-PV-%: Director salary bank transfer%')
    )
    SELECT jsonb_build_object(
      'lines', coalesce((
        SELECT jsonb_agg(jsonb_build_object('entry', x.entry, 'date', x.transaction_date, 'account_code', x.account_code, 'debit', x.debit, 'credit', x.credit) ORDER BY x.id)
          FROM (SELECT l.id, dense_rank() OVER (ORDER BY e.transaction_date, e.id) AS entry, e.transaction_date, l.account_code,
                       coalesce(l.debit, 0) AS debit, coalesce(l.credit, 0) AS credit
                  FROM public.journal_lines l
                  JOIN public.journal_entries e ON e.id = l.entry_id
                 -- A void and its reversal are left out together, as every statement leaves them.
                 WHERE e.segment = 'marketing' AND e.is_reversed IS NOT TRUE) x), '[]'::jsonb),
      'layouts', coalesce((
        SELECT jsonb_object_agg(r.report_key, r.layout) FROM public.report_layouts r
         WHERE r.report_key IN ('pnl', 'cash_flow_in', 'cash_flow_out')), '{}'::jsonb),
      'bank_codes', to_jsonb(public.bank_gl_codes()),
      'pool', coalesce((
        SELECT jsonb_agg(jsonb_build_object('kind', m.kind, 'ref', m.ref, 'amount', m.amount, 'created_at', m.created_at) ORDER BY m.created_at, m.id)
          FROM moved m), '[]'::jsonb),
      'flags', public.bridge_ref_flags(),
      'slices', coalesce((
        SELECT jsonb_agg(jsonb_build_object('voucher_no', pv.voucher_no, 'account_code', s.account_code, 'amount', s.amount))
          FROM public.payment_voucher_sources s
          JOIN public.payment_vouchers pv ON pv.id = s.voucher_id
         WHERE s.role = 'mirror' AND pv.voucher_no IN (SELECT m.ref FROM moved m WHERE m.kind = 'paid')), '[]'::jsonb)
    )
  );
END
$function$;

COMMENT ON FUNCTION public.marketing_pool_ledger() IS
  'What Marketing''s own P&L and Cash Flow are worked out of, for whoever holds Marketing pool · View: figures, no words. The AI connector''s marketing_pool reads it.';

REVOKE ALL ON FUNCTION public.marketing_pool_ledger() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.marketing_pool_ledger() TO authenticated, service_role;
