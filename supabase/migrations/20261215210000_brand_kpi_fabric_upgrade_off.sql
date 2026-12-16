-- A brand's own FABRIC SERIES takes its upgrade price off the sales (2026-12-15, the user, of 2990s: "Upgrade fabric
-- EMBRACE & WEAVE - RM125/RM250(corner) · HOMELY - RM250/RM500(corner) · Bonus RM50").
--
-- Until now it took nothing off, because no bill charges for a series apart: the ERP folds the upgrade into the sofa's
-- price, so the rate was paid on the upgrade AND its RM 50. The price is the item's own, on the two columns an item has
-- had since 20261114040000 / 100000 and nothing has read since 20261114230000: cost_amount (a sofa, a bed frame) and
-- corner_cost_amount (a sofa with a CNR piece; none set = cost_amount). It comes off once per sofa; the bonus stays
-- once a bill. Every other item keeps taking off what the bill charged for it (Latex Seat RM 500, a corner RM 1,000).
--
-- Twin: brandOrderKpiHits in src/lib/commission/kpi.ts. Statements of production's bodies swapped, md5-guarded
-- (CLAUDE.md > Do NOT). EXECUTE grants stay. Run again it changes nothing.

CREATE OR REPLACE FUNCTION pg_temp.swap_body(p_fn regprocedure, p_md5 text, p_swaps text[]) RETURNS void
LANGUAGE plpgsql AS $fn$
DECLARE
  v_src TEXT;
  v_def TEXT := replace(pg_get_functiondef(p_fn), E'\r', '');
  i     INTEGER;
BEGIN
  SELECT replace(prosrc, E'\r', '') INTO v_src FROM pg_proc WHERE oid = p_fn;
  IF position('20261215210000' IN v_src) > 0 THEN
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

SELECT pg_temp.swap_body('public.comm_kpi_hits(uuid,uuid[],date)', '3742db9522833fc301bdb028b19a1d56', ARRAY[
  $t$AS value_key, k.kpi_amount, k.brand_id
$t$,
  $t$AS value_key, k.kpi_amount, k.brand_id,
               -- (20261215210000) What a brand's own fabric series takes off a sofa, and off one with a corner.
               COALESCE(k.cost_amount, 0) AS off_amount,
               COALESCE(k.corner_cost_amount, k.cost_amount, 0) AS corner_off_amount
$t$,
  $t$        SELECT se.order_id, se.line_id, se.code_key, se.qty, i.id AS item_id, i.option_pool
          FROM brand_series se$t$,
  $t$        SELECT se.order_id, se.line_id, se.code_key, se.qty, i.id AS item_id, i.option_pool,
               i.off_amount, i.corner_off_amount,
               COALESCE(NULLIF(SPLIT_PART(se.code_key, '-', 1), ''), se.line_id::TEXT) AS sofa
          FROM brand_series se$t$,
  $t$        -- A fabric series: a bed frame's once per bed frame, a sofa's once per sofa SET — nothing comes off: no bill
        -- charges for a series apart.
        SELECT fl.order_id, fl.line_id, fl.item_id, fl.qty, 0::NUMERIC
          FROM brand_fabric_lines fl
         WHERE fl.option_pool = 'bedframe_fabric_series'
        UNION ALL
        SELECT fl.order_id, MIN(fl.line_id::TEXT)::UUID, fl.item_id,
               SIGN(SUM(fl.qty)) * GREATEST(FLOOR(MIN(ABS(fl.qty))), 1), 0::NUMERIC
          FROM brand_fabric_lines fl
         WHERE fl.option_pool = 'sofa_fabric_series'
         GROUP BY fl.order_id, COALESCE(NULLIF(SPLIT_PART(fl.code_key, '-', 1), ''), fl.line_id::TEXT), fl.item_id
        HAVING SIGN(SUM(fl.qty)) <> 0
$t$,
  $t$        -- A fabric series (20261215210000 — the user: "EMBRACE & WEAVE RM125/RM250(corner) · HOMELY RM250/RM500(corner)"):
        -- a bed frame's once per bed frame, a sofa's once per sofa, at the item's upgrade price — the ERP folds it into
        -- the sofa's price, so no bill says it —, its corner price where the sofa has a CNR piece; nothing where the
        -- piece comes off whole.
        SELECT fl.order_id, fl.line_id, fl.item_id, fl.qty,
               CASE WHEN EXISTS (SELECT 1 FROM brand_whole w WHERE w.line_id = fl.line_id) THEN 0 ELSE fl.off_amount END
          FROM brand_fabric_lines fl
         WHERE fl.option_pool = 'bedframe_fabric_series'
        UNION ALL
        -- A sofa's pieces, each code's quantities summed first: the same piece on two lines is two sofas.
        SELECT pc.order_id, MIN(pc.line_id)::UUID, pc.item_id,
               SIGN(SUM(pc.qty)) * GREATEST(FLOOR(MIN(ABS(pc.qty))), 1),
               CASE WHEN EXISTS (SELECT 1 FROM brand_whole w WHERE w.order_id = pc.order_id AND w.sofa = pc.sofa) THEN 0
                    WHEN EXISTS (SELECT 1 FROM brand_lines bl
                                  WHERE bl.order_id = pc.order_id AND bl.sofa = pc.sofa AND bl.compartment = 'CNR')
                    THEN MAX(pc.corner_off_amount) ELSE MAX(pc.off_amount) END
          FROM (SELECT fl.order_id, fl.sofa, fl.item_id, fl.code_key, MIN(fl.line_id::TEXT) AS line_id, SUM(fl.qty) AS qty,
                       MAX(fl.off_amount) AS off_amount, MAX(fl.corner_off_amount) AS corner_off_amount
                  FROM brand_fabric_lines fl
                 WHERE fl.option_pool = 'sofa_fabric_series'
                 GROUP BY fl.order_id, fl.sofa, fl.item_id, fl.code_key) pc
         GROUP BY pc.order_id, pc.sofa, pc.item_id
        HAVING SIGN(SUM(pc.qty)) <> 0
$t$
]);

SELECT pg_temp.swap_body('public.catalogue_save_kpi_items(uuid,jsonb,jsonb,uuid[])', '362291ee2d25b3e8746415dbe730b18c', ARRAY[
  $t$    v_tiers   JSONB;
$t$,
  $t$    v_tiers   JSONB;
    v_off     NUMERIC;
    v_corner  NUMERIC;
$t$,
  $t$(20261114230000) A cost or a
    -- corner cost sent is neither written nor refused: nothing reads them any more.$t$,
  $t$(20261215210000) And
    -- what a brand's fabric series takes off a sofa, and off one with a corner: 0 = none any more.$t$,
  $t$AS c(id UUID, kpi_amount NUMERIC, unit_tiers JSONB) LOOP$t$,
  $t$AS c(id UUID, kpi_amount NUMERIC, unit_tiers JSONB, cost_amount NUMERIC, corner_cost_amount NUMERIC) LOOP$t$,
  $t$        v_tiers := COALESCE(r.unit_tiers, v_item.unit_tiers);
$t$,
  $t$        v_tiers := COALESCE(r.unit_tiers, v_item.unit_tiers);
        v_off := NULLIF(COALESCE(r.cost_amount, v_item.cost_amount), 0);
        v_corner := NULLIF(COALESCE(r.corner_cost_amount, v_item.corner_cost_amount), 0);
        IF (v_off IS NOT NULL OR v_corner IS NOT NULL)
           AND (v_item.brand_id IS NULL
                OR COALESCE(v_item.option_pool, '') NOT IN ('bedframe_fabric_series', 'sofa_fabric_series')) THEN
            RAISE EXCEPTION 'Only a brand''s own fabric series says what comes off the sales' USING ERRCODE = '22023';
        END IF;
$t$,
  $t$v_item.kpi_amount = v_amount AND v_item.unit_tiers = v_tiers;$t$,
  $t$v_item.kpi_amount = v_amount AND v_item.unit_tiers = v_tiers
            AND v_item.cost_amount IS NOT DISTINCT FROM v_off AND v_item.corner_cost_amount IS NOT DISTINCT FROM v_corner;$t$,
  $t$option_pool, option_value, kpi_amount, unit_tiers, effective_from, effective_to,
$t$,
  $t$option_pool, option_value, kpi_amount, unit_tiers, cost_amount, corner_cost_amount,
                                        effective_from, effective_to,
$t$,
  $t$v_item.option_value, v_amount, v_tiers, v_today,
$t$,
  $t$v_item.option_value, v_amount, v_tiers, v_off, v_corner, v_today,
$t$,
  $t$SET kpi_amount = v_amount, unit_tiers = v_tiers WHERE$t$,
  $t$SET kpi_amount = v_amount, unit_tiers = v_tiers,
                                      cost_amount = v_off, corner_cost_amount = v_corner WHERE$t$,
  $t$                    brand_id UUID, label TEXT, unit_tiers JSONB) LOOP$t$,
  $t$                    brand_id UUID, label TEXT, unit_tiers JSONB, cost_amount NUMERIC, corner_cost_amount NUMERIC) LOOP$t$,
  $t$        v_label := NULL;
$t$,
  $t$        v_label := NULL;
        v_off := NULLIF(r.cost_amount, 0);
        v_corner := NULLIF(r.corner_cost_amount, 0);
        IF (v_off IS NOT NULL OR v_corner IS NOT NULL)
           AND (r.brand_id IS NULL OR r.source IS DISTINCT FROM 'option'
                OR COALESCE(r.option_pool, '') NOT IN ('bedframe_fabric_series', 'sofa_fabric_series')) THEN
            RAISE EXCEPTION 'Only a brand''s own fabric series says what comes off the sales' USING ERRCODE = '22023';
        END IF;
$t$,
  $t$            INSERT INTO comm_kpi_items (scheme_id, brand_id, source, option_pool, option_value, product_name,
                                        kpi_amount, unit_tiers, effective_from, created_by)
            VALUES (p_scheme, r.brand_id, 'option', r.option_pool, v_value,
                    COALESCE(v_label,
                             v_value || CASE r.option_pool WHEN 'sofa_fabric_series' THEN ' · Sofa fabric'
                                                           ELSE ' · Bed frame fabric' END),
                    r.kpi_amount, v_tiers, v_today, auth.uid());
$t$,
  $t$            INSERT INTO comm_kpi_items (scheme_id, brand_id, source, option_pool, option_value, product_name,
                                        kpi_amount, unit_tiers, cost_amount, corner_cost_amount, effective_from,
                                        created_by)
            VALUES (p_scheme, r.brand_id, 'option', r.option_pool, v_value,
                    COALESCE(v_label,
                             v_value || CASE r.option_pool WHEN 'sofa_fabric_series' THEN ' · Sofa fabric'
                                                           ELSE ' · Bed frame fabric' END),
                    r.kpi_amount, v_tiers, v_off, v_corner, v_today, auth.uid());
$t$
]);

DROP FUNCTION pg_temp.swap_body(regprocedure, text, text[]);

-- The three series in force, as the user gave them — set in place, not from today: they come off every bill the items
-- are paid on (November is not closed).
UPDATE comm_kpi_items k
   SET cost_amount = v.off, corner_cost_amount = v.corner
  FROM (VALUES ('EMBRACE', 125, 250), ('WEAVE', 125, 250), ('HOMELY', 250, 500)) AS v(series, off, corner), comm_brands b
 WHERE b.id = k.brand_id AND UPPER(BTRIM(b.code)) = '2990S' AND k.option_pool = 'sofa_fabric_series'
   AND catalogue_value_key(k.option_value) = catalogue_value_key(v.series)
   AND k.effective_to IS NULL AND k.cost_amount IS NULL AND k.corner_cost_amount IS NULL;
