-- ONE BED FRAME, ONE ADD-ON (2026-12-11).
--
-- The user added the TRION (A) (HB STR) bed frames as KPI SKUs at RM 50 — the SKU IS the HB Straight frame — and
-- HB Straight is also a bed frame special KPI item at RM 50. A salesperson who picks the SKU and ALSO ticks
-- HB Straight on it took RM 100 off the bill's commissionable sales (the SKU's hit and the special's hit);
-- the user: "这个应该也是 kpi 扣 RM50 的啊". Now a sub-department's bed frame special on a line whose SKU is
-- itself one of the sub-department's KPI items adds nothing more. A frame whose SKU is not an item still counts
-- its specials; a brand's own items (2990s) are untouched.
--
-- Twin: `orderKpiHits` in src/lib/commission/kpi.ts. One statement of production's body swapped, md5-guarded
-- (CLAUDE.md › Do NOT: never re-apply an old copy). EXECUTE grants stay as they are (CREATE OR REPLACE keeps them).

DO $mig$
DECLARE
  v_fn  CONSTANT regprocedure := 'public.comm_kpi_hits(uuid,uuid[],date)'::regprocedure;
  v_old CONSTANT TEXT := $old$        -- A bed frame special: once per bed frame.
        SELECT o.order_id, o.line_id, o.item_id, o.qty, o.kpi_amount
          FROM option_lines o
         WHERE o.option_pool = 'bedframe_specials'
$old$;
  v_new CONSTANT TEXT := $new$        -- A bed frame special: once per bed frame.
        SELECT o.order_id, o.line_id, o.item_id, o.qty, o.kpi_amount
          FROM option_lines o
         WHERE o.option_pool = 'bedframe_specials'
           -- (20261211235500) A bed frame whose SKU is a KPI item is ONE add-on: its special adds nothing more.
           AND NOT EXISTS (SELECT 1 FROM lines l
                             JOIN items i ON i.source = 'sku' AND i.code_key = l.code_key AND i.brand_id IS NULL
                            WHERE l.id = o.line_id AND l.brand_id IS NULL)
$new$;
  v_src TEXT;
  v_def TEXT;
BEGIN
  SELECT prosrc INTO v_src FROM pg_proc WHERE oid = v_fn;
  IF md5(v_src) <> '13619cdb8dde3e75fc2ffe7ad0900b95' THEN
    RAISE EXCEPTION 'comm_kpi_hits is not the body this migration was written against (md5 %)', md5(v_src);
  END IF;
  IF (length(v_src) - length(replace(v_src, v_old, ''))) / length(v_old) <> 1 THEN
    RAISE EXCEPTION 'comm_kpi_hits: the statement to swap is not there exactly once';
  END IF;
  v_def := replace(pg_get_functiondef(v_fn), v_old, v_new);
  EXECUTE v_def;
  SELECT prosrc INTO v_src FROM pg_proc WHERE oid = v_fn;
  IF position(v_new IN v_src) = 0 THEN
    RAISE EXCEPTION 'comm_kpi_hits: the swap did not land';
  END IF;
  RAISE NOTICE 'comm_kpi_hits md5 now %', md5(v_src);
END
$mig$;
