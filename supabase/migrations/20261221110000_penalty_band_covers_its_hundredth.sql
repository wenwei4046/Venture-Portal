-- ============================================================================
-- 20261221110000_penalty_band_covers_its_hundredth.sql
-- A below-margin band keyed 32.99% covers everything below 33% (2026-12-21, the user: "改，没到就算 Tier 1").
-- ============================================================================
--
-- Fair's bands are keyed to the hundredth — Akemi's Below margin Tier 1 at 32.99% is "30% 到 33%". Read "at or
-- under 32.99%" they left 32.99%–33% in no band: Sally's HC-SO-2612-185 (32.994%) was paid × 1. Now a band at t
-- covers every margin BELOW t + 0.01% — `penaltyCovers` (src/lib/commission/penalty-edge.ts) in Comm Cal's engine,
-- the calculator and the Revenue app; here its two SQL twins:
--   member_comm_ratio_context          — the band a bill's commission ratio names (md5 ab5d1f00…);
--   member_order_facts_with_old_bills  — the multiplier a bill's sales count at in the app (md5 4c9f1e8d…).
-- `margin_pct` is numeric, exact: 0.33 < 0.3299 + 0.0001 is false, so 33% is never cut.
-- On 2026-12-21 one December bill moved: HC-SO-2612-185 (× 1 → × 0.75); Sally's December was not closed.
--
-- Production's bodies, one statement swapped each (pg_temp.swap_check, as in 20261221100000).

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
  $q$AND v_margin <= b.margin_pct + 1e-9$q$,
  $q$AND v_margin < b.margin_pct + 0.0001$q$);

SELECT pg_temp.swap_check('public.member_order_facts_with_old_bills(uuid,date,date)',
  $q$h.margin_pct<=bd.margin_pct+1e-9$q$,
  $q$h.margin_pct<bd.margin_pct+0.0001$q$);
