-- The report's 2990 Sales screen (2026-12-13 — the owner: "2990 我要能抓到2990 erp的数据，包含销售量，购买的产品的分析客户喜欢的
-- 产品"; "主要这个报告，过后会串接到 marketing view 中").
--
-- The ERP already posts every 2990's Home order (company 2, documents 2990-SO-…) to /api/erp/v1/sales-orders, but Comm Cal
-- keeps only those a Fair team member sold (erp_sync_outside_team, 20261112003700) and drops the rest. Comm Cal stays
-- exactly as it is: this is a copy of its own, every order whoever sold it, which no commission figure reads.
--
-- Kept: the order, its day, place, state, salesperson and what was bought. NOT kept: the customer's name, phone and
-- address, what anything cost, and the free text of a line.

CREATE TABLE IF NOT EXISTS public.report_erp_orders (
  doc_no        text PRIMARY KEY,
  company_id    bigint NOT NULL,
  snapshot_at   timestamptz,
  order_date    date NOT NULL,
  status        text NOT NULL,
  salesperson   text,
  venue         text,
  state         text,
  total         numeric(15, 2) NOT NULL DEFAULT 0,
  -- [{g: item group, c: item code, n: name, q: qty, a: amount, f: fabric code, fl: fabric label, sh: seat height}]
  lines         jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(lines) = 'array'),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS report_erp_orders_day ON public.report_erp_orders (company_id, order_date);
ALTER TABLE public.report_erp_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.report_erp_orders FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.report_erp_orders TO service_role;
SELECT public.audit_register('report_erp_orders', '2990 Sales orders (the report)', 'Revenue', '{}', 'none',
  p_reason => 'A copy of the 2990 Home orders the ERP sends; every delivery is on erp_sync_events.');

-- A line as the report keeps it. `fl` is the description's first part only when it starts with the fabric's own code
-- ("HG1313-04 BE-04 Sand / SEAT 28 …"): anything else there may be a remark somebody typed.
CREATE OR REPLACE FUNCTION public.report_erp_line(p_group text, p_code text, p_name text, p_desc2 text, p_qty numeric, p_amount numeric, p_variants jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object(
    'g', lower(btrim(coalesce(p_group, ''))), 'c', p_code, 'n', p_name, 'q', coalesce(p_qty, 0), 'a', coalesce(p_amount, 0),
    'f', nullif(btrim(coalesce(p_variants ->> 'fabricCode', '')), ''),
    'fl', CASE WHEN btrim(coalesce(p_variants ->> 'fabricCode', '')) <> ''
                AND starts_with(coalesce(p_desc2, ''), btrim(p_variants ->> 'fabricCode')) THEN left(btrim(split_part(p_desc2, ' / ', 1)), 80) END,
    'sh', nullif(btrim(coalesce(p_variants ->> 'seatHeight', '')), '')))
$$;

-- One delivery (the receiver's canonical order) → the report's copy. Only 2990's Home; an older snapshot changes nothing.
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
  INSERT INTO report_erp_orders AS t (doc_no, company_id, snapshot_at, order_date, status, salesperson, venue, state, total, lines)
  VALUES (v_doc, 2, v_snap, (p_order ->> 'orderDate')::date, upper(coalesce(nullif(btrim(p_order ->> 'status'), ''), 'CONFIRMED')),
    nullif(btrim(p_order ->> 'salespersonName'), ''), nullif(btrim(p_order ->> 'venue'), ''),
    nullif(btrim(p_order -> 'raw' -> 'header' ->> 'customer_state'), ''), coalesce((p_order ->> 'total')::numeric, 0),
    coalesce((SELECT jsonb_agg(report_erp_line(l ->> 'itemGroup', l ->> 'itemCode', l ->> 'description', l ->> 'description2',
                                               (l ->> 'qty')::numeric, (l ->> 'amount')::numeric, l -> 'variants') ORDER BY o)
                FROM jsonb_array_elements(coalesce(p_order -> 'lines', '[]'::jsonb)) WITH ORDINALITY AS x(l, o)), '[]'::jsonb))
  ON CONFLICT (doc_no) DO UPDATE SET snapshot_at = excluded.snapshot_at, order_date = excluded.order_date, status = excluded.status,
    salesperson = excluded.salesperson, venue = excluded.venue, state = excluded.state, total = excluded.total, lines = excluded.lines,
    updated_at = now()
   WHERE t.snapshot_at IS NULL OR excluded.snapshot_at IS NULL OR excluded.snapshot_at >= t.snapshot_at;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN CASE WHEN v_n > 0 THEN 'kept' ELSE 'stale' END;
END
$$;

-- What the screen reads: every order for every branch's readers (the CRM's View at All, or Marketing · View); a showroom's
-- manager gets that showroom's alone (2026-12-13, the owner: "2990 的记得分不同 showroom") — the ERP writes the showroom's name
-- as the order's venue, any other venue is a fair. Who sold it is for All only, as the report's Sales team is.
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
          'by', CASE WHEN v_all THEN o.salesperson END, 'total', o.total, 'lines', l.lines) ORDER BY o.order_date, o.doc_no)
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
GRANT EXECUTE ON FUNCTION public.report_erp_line(text, text, text, text, numeric, numeric, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.report_erp_keep(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.report_erp_read(date) TO authenticated, service_role;

-- The orders Comm Cal holds already (the Fair team's) are copied now; the rest come when the ERP sends them again.
INSERT INTO public.report_erp_orders (doc_no, company_id, snapshot_at, order_date, status, salesperson, venue, state, total, lines)
SELECT o.order_no, 2, o.erp_snapshot_at, o.order_date, CASE WHEN o.erp_status = 'DELETED' THEN 'DELETED' ELSE coalesce(o.erp_status, 'CONFIRMED') END,
       o.agent_name, o.venue, nullif(btrim(o.raw -> 'header' ->> 'customer_state'), ''), coalesce(o.order_total, 0),
       coalesce((SELECT jsonb_agg(public.report_erp_line(l.item_group, l.product_code, l.product_name, l.description2, l.qty, l.line_amount, l.raw -> 'variants') ORDER BY l.line_no)
                   FROM public.sales_order_lines l WHERE l.order_id = o.id), '[]'::jsonb)
  FROM public.sales_orders o
 WHERE o.erp_company_id = 2 AND o.source = 'erp_sync' AND o.order_date IS NOT NULL
ON CONFLICT (doc_no) DO NOTHING;
