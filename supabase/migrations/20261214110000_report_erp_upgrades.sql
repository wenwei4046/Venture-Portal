-- 2990 Sales: what was charged beside the products, apart (2026-12-14 — the owner: "若是抓erp 的，就要分类好，运费，升级布料").
--
-- Delivery, transport and disposal are lines of their own already. An upgrade is not: the ERP keeps it as a pick on the
-- sofa's line ("Sofa Full Fabric", "Latex Seat"), its price inside the sofa's. So the report's copy now keeps those picks
-- (`up` — the ERP's own list, never the typed remark) and the order's fabric add-on, which the ERP has a field for.
--
-- The three functions are 20261214100000's, with those two added.

ALTER TABLE public.report_erp_orders ADD COLUMN IF NOT EXISTS fabric_addon numeric(15, 2) NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.report_erp_line(p_group text, p_code text, p_name text, p_desc2 text, p_qty numeric, p_amount numeric, p_variants jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object(
    'g', lower(btrim(coalesce(p_group, ''))), 'c', p_code, 'n', p_name, 'q', coalesce(p_qty, 0), 'a', coalesce(p_amount, 0),
    'f', nullif(btrim(coalesce(p_variants ->> 'fabricCode', '')), ''),
    'fl', CASE WHEN btrim(coalesce(p_variants ->> 'fabricCode', '')) <> ''
                AND starts_with(coalesce(p_desc2, ''), btrim(p_variants ->> 'fabricCode')) THEN left(btrim(split_part(p_desc2, ' / ', 1)), 80) END,
    'sh', nullif(btrim(coalesce(p_variants ->> 'seatHeight', '')), ''),
    'up', CASE WHEN jsonb_typeof(p_variants -> 'specials') = 'array' AND jsonb_array_length(p_variants -> 'specials') > 0 THEN p_variants -> 'specials' END))
$$;

CREATE OR REPLACE FUNCTION public.report_erp_keep(p_order jsonb)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_doc  text := nullif(btrim(p_order ->> 'docNo'), '');
  v_snap timestamptz := nullif(p_order ->> 'snapshotAt', '')::timestamptz;
  v_n    int;
BEGIN
  IF v_doc IS NULL THEN RETURN 'ignored'; END IF;
  -- A deletion names no company: it is this report's when the order is.
  IF coalesce((p_order ->> 'deleted')::boolean, false) THEN
    UPDATE report_erp_orders SET status = 'DELETED', snapshot_at = coalesce(v_snap, snapshot_at), updated_at = now()
     WHERE doc_no = v_doc AND (v_snap IS NULL OR snapshot_at IS NULL OR v_snap >= snapshot_at);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    RETURN CASE WHEN v_n > 0 THEN 'kept' ELSE 'ignored' END;
  END IF;
  IF (p_order ->> 'companyId') IS DISTINCT FROM '2' OR nullif(p_order ->> 'orderDate', '') IS NULL THEN RETURN 'ignored'; END IF;
  INSERT INTO report_erp_orders AS t (doc_no, company_id, snapshot_at, order_date, status, salesperson, venue, state, total, fabric_addon, lines)
  VALUES (v_doc, 2, v_snap, (p_order ->> 'orderDate')::date, upper(coalesce(nullif(btrim(p_order ->> 'status'), ''), 'CONFIRMED')),
    nullif(btrim(p_order ->> 'salespersonName'), ''), nullif(btrim(p_order ->> 'venue'), ''),
    nullif(btrim(p_order -> 'raw' -> 'header' ->> 'customer_state'), ''), coalesce((p_order ->> 'total')::numeric, 0),
    coalesce(nullif(p_order -> 'raw' -> 'header' ->> 'fabric_tier_addon_sen', '')::numeric, 0) / 100,
    coalesce((SELECT jsonb_agg(report_erp_line(l ->> 'itemGroup', l ->> 'itemCode', l ->> 'description', l ->> 'description2',
                                               (l ->> 'qty')::numeric, (l ->> 'amount')::numeric, l -> 'variants') ORDER BY o)
                FROM jsonb_array_elements(coalesce(p_order -> 'lines', '[]'::jsonb)) WITH ORDINALITY AS x(l, o)), '[]'::jsonb))
  ON CONFLICT (doc_no) DO UPDATE SET snapshot_at = excluded.snapshot_at, order_date = excluded.order_date, status = excluded.status,
    salesperson = excluded.salesperson, venue = excluded.venue, state = excluded.state, total = excluded.total, fabric_addon = excluded.fabric_addon, lines = excluded.lines,
    updated_at = now()
   WHERE t.snapshot_at IS NULL OR excluded.snapshot_at IS NULL OR excluded.snapshot_at >= t.snapshot_at;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN CASE WHEN v_n > 0 THEN 'kept' ELSE 'stale' END;
END
$$;

CREATE OR REPLACE FUNCTION public.report_erp_read(p_from date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_scope jsonb := public.report_scope();
  v_all   boolean := coalesce((v_scope ->> 'all')::boolean, false);
  v_every boolean := v_all OR coalesce((v_scope ->> 'marketing')::boolean, false);
  v_rooms text[];
BEGIN
  IF NOT v_every THEN
    v_rooms := ARRAY(SELECT upper(btrim(regexp_replace(b.name, '\s+', ' ', 'g'))) FROM report_branches b
                      WHERE b.type = 'Showroom' AND v_scope -> 'branches' ? b.id);
  END IF;
  IF NOT v_every AND cardinality(v_rooms) = 0 THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  IF p_from IS NULL OR p_from < (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date - 400 THEN
    RAISE EXCEPTION 'The report reads at most 400 days' USING ERRCODE = '22023';
  END IF;
  RETURN jsonb_build_object(
    'orders', coalesce((SELECT jsonb_agg(jsonb_build_object('id', o.doc_no, 'day', o.order_date, 'venue', o.venue, 'state', o.state,
          'by', CASE WHEN v_all THEN o.salesperson END, 'total', o.total, 'fab', o.fabric_addon, 'lines', l.lines) ORDER BY o.order_date, o.doc_no)
        FROM report_erp_orders o
        CROSS JOIN LATERAL (
          SELECT coalesce(jsonb_agg(x.l || jsonb_strip_nulls(jsonb_build_object('k', p.category, 'm', p.model, 'mod', p.module_code, 'sz', p.size_label)) ORDER BY x.i), '[]'::jsonb) AS lines
            FROM jsonb_array_elements(o.lines) WITH ORDINALITY AS x(l, i)
            LEFT JOIN LATERAL (SELECT e.category, coalesce(m.name, e.base_model) AS model, e.module_code, coalesce(e.size_label, e.size_display) AS size_label
                                 FROM erp_products e LEFT JOIN erp_product_models m ON m.erp_id = e.model_erp_id
                                WHERE e.erp_company_id = o.company_id AND e.item_code = x.l ->> 'c'
                                ORDER BY (e.removed_at IS NULL) DESC, e.synced_at DESC LIMIT 1) p ON true) l
       WHERE o.order_date >= p_from
         AND (v_every OR upper(btrim(regexp_replace(o.venue, '\s+', ' ', 'g'))) = ANY (v_rooms)) AND o.status NOT IN ('DRAFT', 'CANCELLED', 'DELETED')), '[]'::jsonb),
    -- Orders the ERP sent before this copy was kept: their figures are not here until the ERP sends them again.
    'missing', (SELECT count(DISTINCT e.doc_no) FROM erp_sync_events e
                 WHERE e.doc_no LIKE '2990-SO-%' AND e.status = 'skipped' AND e.message LIKE '2990s order%'
                   AND NOT EXISTS (SELECT 1 FROM report_erp_orders o WHERE o.doc_no = e.doc_no)),
    'lastAt', (SELECT max(snapshot_at) FROM report_erp_orders));
END
$$;

REVOKE ALL ON FUNCTION public.report_erp_line(text, text, text, text, numeric, numeric, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.report_erp_keep(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.report_erp_read(date) FROM PUBLIC, anon;

-- The orders Comm Cal holds whole get theirs now, where both copies are of the same snapshot; the rest when sent again.
UPDATE public.report_erp_orders t
   SET fabric_addon = coalesce(nullif(o.raw -> 'header' ->> 'fabric_tier_addon_sen', '')::numeric, 0) / 100,
       lines = x.lines
  FROM public.sales_orders o
 CROSS JOIN LATERAL (SELECT jsonb_agg(public.report_erp_line(l.item_group, l.product_code, l.product_name, l.description2, l.qty, l.line_amount, l.raw -> 'variants') ORDER BY l.line_no) AS lines
                       FROM public.sales_order_lines l WHERE l.order_id = o.id) x
 WHERE o.order_no = t.doc_no AND o.erp_company_id = 2 AND o.source = 'erp_sync' AND x.lines IS NOT NULL
   AND o.erp_snapshot_at IS NOT DISTINCT FROM t.snapshot_at;
