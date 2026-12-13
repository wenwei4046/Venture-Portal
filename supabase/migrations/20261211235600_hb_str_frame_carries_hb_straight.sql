-- AN (HB STR) BED FRAME CARRIES HB STRAIGHT (2026-12-13).
--
-- TRION (A) (HB STR) and TRION (A) NO PIPING (HB STR) ARE the HB Straight frames. HB Straight is charged RM 200 on
-- Maintenance — the customer's price for the option, taken out of the margin (20261006050000) — but a line found it
-- only when the salesperson ticked it in the special order: of the 78 (HB STR) frame lines since October, 43 carried
-- no HB Straight, so their RM 200 stayed in the margin. The user: "(HB STR) 自动当作有 tick HB Straight", and a frame
-- picked as (HB STR) with HB Straight ticked too still charges it once.
--
-- So a bed frame whose SKU code names "(HB STR)" is charged HB Straight as if its special order named it — unless
-- it already does (any spelling, a trailing "(…)" set aside), so it is never charged twice. What it costs, its KPI
-- items and everything else a line's specials decide are unchanged. Lines are charged when they land (the fill-cost
-- trigger) and when a month is Recosted — a month already landed changes only when somebody presses Recost.
--
-- One statement of production's catalogue_line_option_charge swapped, md5-guarded (CLAUDE.md › Do NOT). EXECUTE
-- grants stay as they are (CREATE OR REPLACE keeps them).

DO $mig$
DECLARE
  v_fn  CONSTANT regprocedure := 'public.catalogue_line_option_charge(bigint,text,text,text,jsonb,numeric)'::regprocedure;
  v_old CONSTANT TEXT := $old$    SELECT * INTO c FROM catalogue_line_charge(p_company, v_cat, f.divan, f.leg, f.gap, f.total, f.specials);
$old$;
  v_new CONSTANT TEXT := $new$    -- (20261211235600) A frame whose SKU code names "(HB STR)" IS the HB Straight frame: charged HB Straight as if
    -- its special order named it, unless it already does.
    SELECT * INTO c FROM catalogue_line_charge(p_company, v_cat, f.divan, f.leg, f.gap, f.total,
        CASE WHEN UPPER(COALESCE(p_code, '')) LIKE '%(HB STR)%'
              AND NOT EXISTS (SELECT 1 FROM UNNEST(COALESCE(f.specials, '{}'::TEXT[])) s
                               WHERE catalogue_value_key(REGEXP_REPLACE(s, '\s*\(.*\)\s*$', ''))
                                     = catalogue_value_key('HB Straight'))
             THEN COALESCE(f.specials, '{}'::TEXT[]) || 'HB Straight'::TEXT
             ELSE f.specials END);
$new$;
  v_src TEXT;
BEGIN
  SELECT prosrc INTO v_src FROM pg_proc WHERE oid = v_fn;
  IF md5(v_src) <> '3f97dee2c547c8af6b2a56c88cd8cd90' THEN
    RAISE EXCEPTION 'catalogue_line_option_charge is not the body this migration was written against (md5 %)', md5(v_src);
  END IF;
  IF (length(v_src) - length(replace(v_src, v_old, ''))) / length(v_old) <> 1 THEN
    RAISE EXCEPTION 'catalogue_line_option_charge: the statement to swap is not there exactly once';
  END IF;
  EXECUTE replace(pg_get_functiondef(v_fn), v_old, v_new);
  SELECT prosrc INTO v_src FROM pg_proc WHERE oid = v_fn;
  IF position(v_new IN v_src) = 0 THEN
    RAISE EXCEPTION 'catalogue_line_option_charge: the swap did not land';
  END IF;
  RAISE NOTICE 'catalogue_line_option_charge md5 now %', md5(v_src);
END
$mig$;
