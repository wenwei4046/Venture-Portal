-- ============================================================================
-- 20261229120000_venture_pool_offsets.sql
-- The Venture Pool counts what departments paid it with no bank movement, and tells the directors' 5% apart
-- (2026-12-29 — the user: "这个要转个venture pool 当做他的income"; "他会优先扣自己的pool 和 fund，之后才会动到打进来的 5%").
-- ============================================================================
--
-- venture_pool_offsets(): the hidden Venture Office department's pool rows, each saying whether it is a receipt of an
-- invoice on 5070 Director Co-Saving. Asked by the page, the Finance phone app and the Export, for whoever reads the
-- Venture Pool: `dept_pools` itself opens to Dept Pool's readers alone, and a reader of the Venture Pool without it
-- would have been shown a balance short of these. One jsonb array, so no answer is cut at 1,000 rows. It writes
-- nothing. Running this file twice changes nothing.

CREATE OR REPLACE FUNCTION public.venture_pool_offsets()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
BEGIN
  IF public.has_any_action(ARRAY['venture_pool.view', 'treasury.view']) IS NOT TRUE THEN
    RAISE EXCEPTION 'venture_pool_offsets: needs Venture Pool · View' USING ERRCODE = '42501';
  END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
             'id', p.id,
             'transaction_type', p.transaction_type,
             'amount', p.amount,
             'description', p.description,
             'created_at', p.created_at,
             'co_saving', EXISTS (
               SELECT 1
                 FROM public.payment_vouchers v
                 JOIN public.invoice_lines l ON l.invoice_id = v.invoice_id
                WHERE v.voucher_no = substring(p.description from 'HV-OR-[0-9]+-[0-9]+')
                  AND l.category_code = '5070'))
           ORDER BY p.created_at, p.id)
      FROM public.dept_pools p
      JOIN public.departments d ON d.id = p.department_id
     WHERE d.is_internal AND d.name = 'Venture Office'), '[]'::jsonb);
END
$fn$;

REVOKE ALL ON FUNCTION public.venture_pool_offsets() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.venture_pool_offsets() TO authenticated;
