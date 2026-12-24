-- COMM CAL › TALLY › BY SALES ORDER — THE INVOICES OF A COMPANY THAT CLOSES BY ORDER (2026-12-24).
--
-- The ERP's first delivery brought two companies: Houzs Century, with its closed months order by order, and 2990, with
-- one commission invoice (Oct, RM 18,846.40) and no list by order. Added into October it read as RM 18,846.40 invoiced
-- that no order explains. The reader now hands over only the invoices of a company that has closed months; the rows
-- stay in the mirror. One condition added to production's body (20261224110000), nothing else.

CREATE OR REPLACE FUNCTION public.revenue_houzs_commission(p_sub_department_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
BEGIN
  IF NOT coalesce(public.has_scope(ARRAY['hr', 'admin']) AND public.may_read('comm_salesperson_closes'), false) THEN
    RETURN NULL;
  END IF;
  IF p_sub_department_id IS DISTINCT FROM public.erp_sync_sub_department()
     OR NOT EXISTS (SELECT 1 FROM erp_commission_months) THEN
    RETURN NULL;
  END IF;
  RETURN jsonb_build_object(
    'snapshotAt', (SELECT max(d.snapshot_at) FROM erp_commission_deliveries d),
    'months', (SELECT jsonb_agg(DISTINCT m.month ORDER BY m.month) FROM erp_commission_months m),
    'orders', coalesce((SELECT jsonb_agg(jsonb_build_object('orderNo', o.order_no, 'month', o.month, 'paidSen', o.paid_sen)
                                         ORDER BY o.month, o.order_no) FROM erp_commission_orders o), '[]'::jsonb),
    'marks', coalesce((SELECT jsonb_agg(jsonb_build_object('orderNo', k.order_no, 'kind', k.kind, 'month', k.month, 'reason', k.reason)
                                        ORDER BY k.order_no, k.id) FROM erp_commission_marks k), '[]'::jsonb),
    'invoices', coalesce((SELECT jsonb_agg(jsonb_build_object('invoiceNo', i.invoice_no, 'month', i.month, 'amountSen', i.amount_sen, 'status', i.status)
                                           ORDER BY i.month, i.invoice_no) FROM erp_commission_invoices i
                          WHERE EXISTS (SELECT 1 FROM erp_commission_months m WHERE m.company_id = i.company_id)), '[]'::jsonb));
END
$fn$;

NOTIFY pgrst, 'reload schema';
