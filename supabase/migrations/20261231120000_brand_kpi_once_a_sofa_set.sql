-- A BRAND'S KPI ITEM PAYS ONCE A SOFA SET AGAIN, FROM DECEMBER 2026 (2026-12-31).
--
-- 2990-SO-2612-176, 146 and 040: two sofas on a bill, the customer charged the fabric upgrade on each, one RM 50 paid.
-- The user, after reading what it moves: "一套沙发算一次". So one sofa item of a brand's own (a sofa special, a sofa
-- fabric series, a compartment, a model's sofa) is one unit a sofa SET, all of a bill's sets in one hit. It was once a
-- bill since 20261215180000; a month before December 2026 is still read that way — September to November are closed.
--
-- A sofa's sets are counted by each piece's CODE, its quantities summed (as the fabric price has been since
-- 20261215210000): the same two-seater on two lines is two sofas. Before December the other kinds count by line, as
-- they did. A SKU, a bed frame's items and the sub-department's own are untouched.
--
-- p_asat is the last day of the month that pays (every caller hands it so). Twin: brandOrderKpiHits in
-- src/lib/commission/kpi.ts (BRAND_KPI_PER_SET_FROM). Production's body, statements swapped, md5-guarded (CLAUDE.md >
-- Do NOT). EXECUTE grants stay. Run again it changes nothing.

DO $mig$
DECLARE
  v_fn  CONSTANT regprocedure := 'public.comm_kpi_hits(uuid,uuid[],date)'::regprocedure;
  v_old CONSTANT TEXT[] := ARRAY[
$o$          FROM brand_lines bl
         WHERE bl.grp = 'SOFA'
         GROUP BY bl.order_id, bl.sofa
$o$,
$o$          FROM brand_models m
         WHERE m.grp = 'SOFA'
         GROUP BY m.order_id, m.sofa, m.item_id
$o$,
$o$          FROM charged c
         WHERE c.option_pool = 'sofa_specials'
         GROUP BY c.order_id, c.sofa, c.item_id
$o$,
$o$        -- One unit, its sign the sofas', at what all of the bill's sofas charged for it.
        SELECT c.order_id, MIN(c.line_id::TEXT)::UUID, c.item_id, SIGN(SUM(c.qty)),
               SUM(c.qty * c.kpi_amount) / NULLIF(SIGN(SUM(c.qty)), 0)
$o$];
  v_new CONSTANT TEXT[] := ARRAY[
$n$          FROM (SELECT b.order_id, b.sofa, SUM(b.qty) AS qty
                  FROM brand_lines b
                 WHERE b.grp = 'SOFA'
                 GROUP BY b.order_id, b.sofa,
                          CASE WHEN p_asat >= DATE '2026-12-01' THEN b.code_key ELSE b.line_id::TEXT END) bl
         GROUP BY bl.order_id, bl.sofa
$n$,
$n$          FROM (SELECT b.order_id, b.sofa, b.item_id, MIN(b.line_id::TEXT) AS line_id, SUM(b.qty) AS qty, SUM(b.amount) AS amount
                  FROM brand_models b
                 WHERE b.grp = 'SOFA'
                 GROUP BY b.order_id, b.sofa, b.item_id,
                          CASE WHEN p_asat >= DATE '2026-12-01' THEN b.code_key ELSE b.line_id::TEXT END) m
         GROUP BY m.order_id, m.sofa, m.item_id
$n$,
$n$          FROM (SELECT b.order_id, b.sofa, b.item_id, MIN(b.line_id::TEXT) AS line_id, SUM(b.qty) AS qty, MAX(b.amount) AS amount
                  FROM charged b
                 WHERE b.option_pool = 'sofa_specials'
                 GROUP BY b.order_id, b.sofa, b.item_id,
                          CASE WHEN p_asat >= DATE '2026-12-01' THEN b.code_key ELSE b.line_id::TEXT END) c
         GROUP BY c.order_id, c.sofa, c.item_id
$n$,
$n$        -- (20261231120000) Every sofa set's unit (the user: "一套沙发算一次") — one a bill in a month before December
        -- 2026 —, at what all of the bill's sofas charged for it.
        SELECT c.order_id, MIN(c.line_id::TEXT)::UUID, c.item_id,
               CASE WHEN p_asat >= DATE '2026-12-01' THEN SUM(c.qty) ELSE SIGN(SUM(c.qty)) END,
               SUM(c.qty * c.kpi_amount)
                 / NULLIF(CASE WHEN p_asat >= DATE '2026-12-01' THEN SUM(c.qty) ELSE SIGN(SUM(c.qty)) END, 0)
$n$];
  v_src TEXT;
  v_def TEXT;
BEGIN
  SELECT replace(prosrc, E'\r', '') INTO v_src FROM pg_proc WHERE oid = v_fn;
  IF position(v_new[4] IN v_src) > 0 THEN
    RETURN;
  END IF;
  IF md5(v_src) <> 'c15cdbeb0130d55b651d8791ddf0af17' THEN
    RAISE EXCEPTION 'comm_kpi_hits is not the body this migration was written against (md5 %)', md5(v_src);
  END IF;
  v_def := replace(pg_get_functiondef(v_fn), E'\r', '');
  FOR i IN 1 .. array_length(v_old, 1) LOOP
    IF (length(v_src) - length(replace(v_src, v_old[i], ''))) / length(v_old[i]) <> 1 THEN
      RAISE EXCEPTION 'comm_kpi_hits: statement % to swap is not there exactly once', i;
    END IF;
    v_def := replace(v_def, v_old[i], v_new[i]);
  END LOOP;
  EXECUTE v_def;
  SELECT prosrc INTO v_src FROM pg_proc WHERE oid = v_fn;
  FOR i IN 1 .. array_length(v_new, 1) LOOP
    IF position(v_new[i] IN v_src) = 0 THEN
      RAISE EXCEPTION 'comm_kpi_hits: swap % did not land', i;
    END IF;
  END LOOP;
END
$mig$;
