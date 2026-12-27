-- ============================================================================
-- 20261227210000_margin_read_to_one_decimal.sql
-- A bill's margin is read to one decimal of a percent before its penalty band (2026-12-27, the user:
-- "改规则，以后所有单都四舍五入到一位小数，019 和 185 都会升档").
-- ============================================================================
--
-- 32.95% is 33.0% and is not cut; 32.94% is 32.9% and is Akemi's Below margin Tier 1. The TypeScript rule is
-- penaltyCovers (src/lib/commission/penalty-edge.ts); here its two SQL twins:
--   member_comm_ratio_context          — the band a bill's commission ratio names (md5 77555f97…);
--   member_order_facts_with_old_bills  — the multiplier a bill's sales count at in the app (md5 6de96492…).
-- The margin itself is handed out unrounded as before; the month's margin and its incentive are not touched.
-- On 2026-12-27 two December bills move, neither closed: HC-SO-2612-019 (× 0.5 → × 0.75), HC-SO-2612-185 (× 0.75 → × 1).
--
-- Production's bodies, one statement swapped each (pg_temp.swap_check, as in 20261221110000).

CREATE OR REPLACE FUNCTION pg_temp.swap_check(p_sig regprocedure, p_old text, p_new text)
RETURNS void
LANGUAGE plpgsql AS $fn$
DECLARE
  v_src   text := (SELECT prosrc FROM pg_proc WHERE oid = p_sig);
  v_pat   text;
  v_found text;
  v_n     integer;
BEGIN
  IF strpos(v_src, p_new) > 0 THEN
    RETURN;  -- already swapped
  END IF;
  -- The old statement, every run of whitespace matching any run.
  v_pat := regexp_replace(regexp_replace(p_old, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g'), '\s+', '\\s+', 'g');
  SELECT count(*) INTO v_n FROM regexp_matches(v_src, v_pat, 'g');
  IF v_n <> 1 THEN
    RAISE EXCEPTION '%: its statement is there % times, not once — production changed since this migration was written', p_sig, v_n;
  END IF;
  v_found := (regexp_match(v_src, '(' || v_pat || ')'))[1];
  EXECUTE replace(pg_get_functiondef(p_sig), v_found, p_new);
END
$fn$;

SELECT pg_temp.swap_check('public.member_comm_ratio_context(uuid)',
  $q$AND v_margin < b.margin_pct + 0.0001$q$,
  $q$AND round(v_margin, 3) < b.margin_pct + 0.0001$q$);

SELECT pg_temp.swap_check('public.member_order_facts_with_old_bills(uuid,date,date)',
  $q$h.margin_pct<bd.margin_pct+0.0001$q$,
  $q$round(h.margin_pct,3)<bd.margin_pct+0.0001$q$);
