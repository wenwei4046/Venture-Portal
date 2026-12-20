-- A KPI ITEM'S CHARGE IS THE KPI (2026-12-13, Mr Loo) — the hits, each with the Maintenance charge it carries.
--
-- HB Straight is a bed frame special KPI item (RM 50) that Product List › Maintenance also charges (RM 200), and the
-- TRION (A) (HB STR) frames are KPI SKUs that carry it (20261211235600). Mr Loo: the RM 200 is the KPI item's price —
-- it earns no commission rate, and pays the item's KPI (RM 50) alone. So a hit that carries such a charge takes the
-- whole charge off the sales the rate is paid on (the larger of the charge and qty × its amount), and the charge is
-- out of the margin once — inside the hit, not again as an option charge.
--
-- comm_kpi_hits_charged is comm_kpi_hits' rows plus `charge`: qty × the Maintenance price (sales_order_lines
-- .cost_detail.charges, a unit) of the line's charged bed frame specials that are the sub-department's KPI items in
-- force — on an option hit, its own special's; on a SKU hit (the frame's one add-on, 20261211235500), every such
-- special on its line. 0 for every other hit, and for a brand's own items (2990s). Called once per set of bills by
-- member_order_facts_with_old_bills and revenue_month_orders (20261213160100). Twin: `orderKpiHits`' `charge`
-- (src/lib/commission/kpi.ts). SECURITY INVOKER as comm_kpi_hits is, with its grants.

CREATE OR REPLACE FUNCTION public.comm_kpi_hits_charged(p_scheme uuid, p_order_ids uuid[], p_asat date)
RETURNS TABLE(order_id uuid, line_id uuid, item_id uuid, qty numeric, unit_amount numeric, charge numeric)
LANGUAGE sql
STABLE
SET search_path = public
AS $fn$
    WITH hits AS (
        SELECT h.order_id, h.line_id, h.item_id, h.qty, h.unit_amount, ROW_NUMBER() OVER () AS n
          FROM comm_kpi_hits(p_scheme, p_order_ids, p_asat) h
    ), frame_items AS (
        -- The sub-department's bed frame specials that are KPI items, in force as the hits read them.
        SELECT k.id, catalogue_value_key(k.option_value) AS value_key
          FROM comm_kpi_items k
         WHERE k.scheme_id = p_scheme AND k.brand_id IS NULL
           AND k.source = 'option' AND k.option_pool = 'bedframe_specials'
           AND k.effective_from <= p_asat AND (k.effective_to IS NULL OR k.effective_to >= p_asat)
    ), parts AS (
        SELECT l.id AS line_id, c.part->>'value' AS value, (c.part->>'price')::numeric AS price
          FROM sales_order_lines l
          CROSS JOIN LATERAL jsonb_array_elements(
                CASE WHEN jsonb_typeof(l.cost_detail->'charges') = 'array' THEN l.cost_detail->'charges' ELSE '[]'::jsonb END
              ) AS c(part)
         WHERE l.id IN (SELECT hits.line_id FROM hits)
           AND c.part->>'pool' = 'bedframe_specials'
           AND jsonb_typeof(c.part->'price') = 'number' AND (c.part->>'price')::numeric > 0
    ), charged AS (
        -- Exact spelling first; without a trailing "(…)" only when no item has the exact one (`optionFor`).
        SELECT p.line_id, fi.id AS item_id, p.price
          FROM parts p
          JOIN frame_items fi ON fi.value_key = CASE
                 WHEN EXISTS (SELECT 1 FROM frame_items f2 WHERE f2.value_key = catalogue_value_key(p.value))
                 THEN catalogue_value_key(p.value)
                 ELSE catalogue_value_key(REGEXP_REPLACE(p.value, '\s*\(.*\)\s*$', '')) END
    )
    SELECT h.order_id, h.line_id, h.item_id, h.qty, h.unit_amount,
           COALESCE(h.qty * SUM(ch.price), 0) AS charge
      FROM hits h
      LEFT JOIN comm_kpi_items k ON k.id = h.item_id AND k.brand_id IS NULL
      LEFT JOIN charged ch ON ch.line_id = h.line_id AND k.id IS NOT NULL
                          AND (ch.item_id = h.item_id OR COALESCE(k.source, 'sku') = 'sku')
     GROUP BY h.n, h.order_id, h.line_id, h.item_id, h.qty, h.unit_amount
$fn$;

REVOKE ALL ON FUNCTION public.comm_kpi_hits_charged(uuid, uuid[], date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.comm_kpi_hits_charged(uuid, uuid[], date) TO authenticated, service_role;
