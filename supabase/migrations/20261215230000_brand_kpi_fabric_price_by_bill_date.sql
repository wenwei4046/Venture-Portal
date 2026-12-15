-- 2990s' fabric upgrade prices from 16 December 2026, and the price of the day a bill was written (2026-12-15, the user:
-- "KPI update start from 16/12/2026 … Belong (BE) FOC · Embrace (EM) +RM190 · Weave (WEA) +RM190 · Homely +RM290 ·
-- KPI RM50"; latex seat +RM490, corner +RM990, its tiers unchanged).
--
-- A month is read with the items in force on its last day, so a new price would have come off December's earlier bills
-- too — and off an old bill a later month pays. What a brand's fabric series takes off a sofa is therefore the price in
-- force on the BILL's own date: the latest version of that series begun by then, else its first. Which items a bill
-- finds, and what they pay, stay the month end's. The latex seat needs nothing: what comes off is what its bill charged.
--
-- One corner price was given for the latex seat and none for the fabrics: from the 16th a corner sofa takes off the same
-- price as any other (corner_cost_amount empty = cost_amount).
--
-- Twin: offOn / fabricOff in src/lib/commission/kpi.ts. One statement of production's body swapped, md5-guarded
-- (CLAUDE.md > Do NOT). Run again it changes nothing.

CREATE OR REPLACE FUNCTION pg_temp.swap_body(p_fn regprocedure, p_md5 text, p_swaps text[]) RETURNS void
LANGUAGE plpgsql AS $fn$
DECLARE
  v_src TEXT;
  v_def TEXT := replace(pg_get_functiondef(p_fn), E'\r', '');
  i     INTEGER;
BEGIN
  SELECT replace(prosrc, E'\r', '') INTO v_src FROM pg_proc WHERE oid = p_fn;
  IF position('20261215230000' IN v_src) > 0 THEN
    RETURN;
  END IF;
  IF md5(v_src) <> p_md5 THEN
    RAISE EXCEPTION '% is not the body this migration was written against (md5 %)', p_fn, md5(v_src);
  END IF;
  FOR i IN 1 .. array_length(p_swaps, 1) BY 2 LOOP
    IF (length(v_def) - length(replace(v_def, p_swaps[i], ''))) <> length(p_swaps[i]) THEN
      RAISE EXCEPTION '%: statement % to swap is not there exactly once', p_fn, (i + 1) / 2;
    END IF;
    v_def := replace(v_def, p_swaps[i], p_swaps[i + 1]);
  END LOOP;
  EXECUTE v_def;
END
$fn$;

SELECT pg_temp.swap_body('public.comm_kpi_hits(uuid,uuid[],date)', '6b61654d9b6b212702cf2cfc82e3356f', ARRAY[
  $t$               i.off_amount, i.corner_off_amount,
$t$,
  $t$               -- (20261215230000) At the price in force on the bill's own date, else the series' first.
               COALESCE(pr.cost_amount, 0) AS off_amount,
               COALESCE(pr.corner_cost_amount, pr.cost_amount, 0) AS corner_off_amount,
$t$,
  $t$           AND i.value_key = se.series_key
    ), per_set AS ($t$,
  $t$           AND i.value_key = se.series_key
          JOIN sales_orders so ON so.id = se.order_id
          CROSS JOIN LATERAL (
                SELECT v.cost_amount, v.corner_cost_amount
                  FROM comm_kpi_items v
                 WHERE v.scheme_id = p_scheme AND v.brand_id = se.brand_id AND v.source = 'option'
                   AND v.option_pool = i.option_pool AND catalogue_value_key(v.option_value) = i.value_key
                 ORDER BY (v.effective_from <= so.order_date) DESC,
                          CASE WHEN v.effective_from <= so.order_date THEN v.effective_from END DESC,
                          v.effective_from
                 LIMIT 1) pr
    ), per_set AS ($t$
]);

DROP FUNCTION pg_temp.swap_body(regprocedure, text, text[]);

-- The old prices close on the 15th; the new begin on the 16th. Only where the old ones still stand.
UPDATE comm_kpi_items k SET effective_to = DATE '2026-12-15'
  FROM (VALUES ('EMBRACE', 125), ('WEAVE', 125), ('HOMELY', 250)) AS n(series, was), comm_brands b
 WHERE b.id = k.brand_id AND UPPER(BTRIM(b.code)) = '2990S' AND k.option_pool = 'sofa_fabric_series'
   AND catalogue_value_key(k.option_value) = catalogue_value_key(n.series)
   AND k.effective_to IS NULL AND k.effective_from <= DATE '2026-12-15' AND k.cost_amount = n.was;

INSERT INTO comm_kpi_items (scheme_id, brand_id, source, product_code, product_name, erp_product_id, option_pool,
                            option_value, kpi_amount, unit_tiers, cost_amount, corner_cost_amount, effective_from, created_by)
SELECT k.scheme_id, k.brand_id, k.source, k.product_code, k.product_name, k.erp_product_id, k.option_pool,
       k.option_value, k.kpi_amount, k.unit_tiers, n.off, NULL, DATE '2026-12-16', k.created_by
  FROM comm_kpi_items k
  JOIN comm_brands b ON b.id = k.brand_id AND UPPER(BTRIM(b.code)) = '2990S'
  JOIN (VALUES ('EMBRACE', 190), ('WEAVE', 190), ('HOMELY', 290)) AS n(series, off)
    ON catalogue_value_key(k.option_value) = catalogue_value_key(n.series)
 WHERE k.option_pool = 'sofa_fabric_series' AND k.effective_to = DATE '2026-12-15'
   AND NOT EXISTS (SELECT 1 FROM comm_kpi_items x
                    WHERE x.scheme_id = k.scheme_id AND x.brand_id = k.brand_id AND x.option_pool = k.option_pool
                      AND catalogue_value_key(x.option_value) = catalogue_value_key(k.option_value)
                      AND x.effective_from > DATE '2026-12-15');
