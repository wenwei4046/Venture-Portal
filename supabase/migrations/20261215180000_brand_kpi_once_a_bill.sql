-- A BRAND'S KPI ITEM PAYS ONCE A BILL (2026-12-15).
--
-- 2990-SO-2612-040: a KABBIN sofa and a 5159, both in EMBRACE, paid EMBRACE's RM 50 twice — a brand's sofa item was
-- counted once per sofa SET. The user: "是按照 per bill 去算". Now one sofa item of a brand's own (a sofa special, a
-- sofa fabric series, a compartment, a model's sofa) is ONE unit a bill, however many of its sofas carry it; what
-- comes off the bill is still what all of them charged. Two different items on a bill are still two. A SKU and a bed
-- frame's special or series stay per unit; the sub-department's own items are untouched.
--
-- Twin: brandOrderKpiHits in src/lib/commission/kpi.ts. Two statements of production's body swapped, md5-guarded
-- (CLAUDE.md > Do NOT). EXECUTE grants stay (CREATE OR REPLACE keeps them). Run again it changes nothing.

DO $mig$
DECLARE
  v_fn   CONSTANT regprocedure := 'public.comm_kpi_hits(uuid,uuid[],date)'::regprocedure;
  v_old1 CONSTANT TEXT := $old$    ), found AS (
$old$;
  v_new1 CONSTANT TEXT := $new$    ), per_set AS (
$new$;
  v_old2 CONSTANT TEXT := $old$    ), goods AS (
$old$;
  v_new2 CONSTANT TEXT := $new$    ), counted AS (
        -- (20261215180000) Which hits are a brand's own sofa item: they pay once a bill (the user: "按照 per bill 去算").
        SELECT p.order_id, p.line_id, p.item_id, p.qty, p.kpi_amount,
               (i.brand_id IS NOT NULL AND i.source = 'option' AND l.grp = 'SOFA') AS once
          FROM per_set p
          JOIN items i ON i.id = p.item_id
          JOIN lines l ON l.id = p.line_id
    ), found AS (
        SELECT c.order_id, c.line_id, c.item_id, c.qty, c.kpi_amount FROM counted c WHERE NOT c.once
        UNION ALL
        -- One unit, its sign the sofas', at what all of the bill's sofas charged for it.
        SELECT c.order_id, MIN(c.line_id::TEXT)::UUID, c.item_id, SIGN(SUM(c.qty)),
               SUM(c.qty * c.kpi_amount) / NULLIF(SIGN(SUM(c.qty)), 0)
          FROM counted c
         WHERE c.once
         GROUP BY c.order_id, c.item_id
        HAVING SIGN(SUM(c.qty)) <> 0
    ), goods AS (
$new$;
  v_src TEXT;
  v_def TEXT;
BEGIN
  SELECT replace(prosrc, E'\r', '') INTO v_src FROM pg_proc WHERE oid = v_fn;
  IF position(v_new2 IN v_src) > 0 THEN
    RETURN;
  END IF;
  IF md5(v_src) <> 'afc2319b8641c0cdbb5bdb24c3d8647b' THEN
    RAISE EXCEPTION 'comm_kpi_hits is not the body this migration was written against (md5 %)', md5(v_src);
  END IF;
  IF (length(v_src) - length(replace(v_src, v_old1, ''))) / length(v_old1) <> 1
     OR (length(v_src) - length(replace(v_src, v_old2, ''))) / length(v_old2) <> 1 THEN
    RAISE EXCEPTION 'comm_kpi_hits: a statement to swap is not there exactly once';
  END IF;
  v_def := replace(replace(replace(pg_get_functiondef(v_fn), E'\r', ''), v_old1, v_new1), v_old2, v_new2);
  EXECUTE v_def;
  SELECT prosrc INTO v_src FROM pg_proc WHERE oid = v_fn;
  IF position(v_new2 IN v_src) = 0 OR position(v_new1 IN v_src) = 0 THEN
    RAISE EXCEPTION 'comm_kpi_hits: the swap did not land';
  END IF;
END
$mig$;
