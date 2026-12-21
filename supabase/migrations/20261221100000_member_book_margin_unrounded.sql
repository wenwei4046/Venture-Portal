-- ============================================================================
-- 20261221100000_member_book_margin_unrounded.sql
-- A bill's margin reaches the Revenue app as it is, never rounded first (2026-12-21, the user, of Sally's
-- HC-SO-2612-185 reading "33.0% · Below margin Tier 1" on Insight: "修四舍五入").
-- ============================================================================
--
-- HC-SO-2612-185's margin is 32.99403%. Comm Cal's engine (`penaltyBandFor`) and the Quote's calculator
-- (`bandFor`) read it as it is: above Akemi's Below margin Tier 1 (32.99%, "30% 到 33%（即 32.99% 这个区间）",
-- 2026-11-27), so no penalty — × 1. The order book handed the app `round(margin_pct * 100, 2)` = 32.99, and the
-- app's `rowFor` (Insight › Orders by margin, a brand's page, a bill) read THAT on the ladder: Below margin Tier 1.
-- Any bill within half a hundredth above a band's edge was shown one band down from what it is paid.
--
-- Both order books now hand the margin unrounded (`margin_pct * 100`); every screen already writes it with
-- toFixed(1) / toFixed(2), so nothing on screen changes but the tier. The brand and month blends were already
-- round(…, 4) — no edge sits there.
--
-- Production's bodies, one statement swapped each (pg_temp.swap_check, as in 20261014213000: production's
-- statement, whitespace-blind, exactly once; a body already swapped is left alone):
--   member_order_book_for_staff            md5 73dcbe01784ed412dea50593a63f9f6c
--   member_principal_department_order_book md5 18a045f6806bc57ecfc0ca8331d89f7a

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

SELECT pg_temp.swap_check('public.member_order_book_for_staff(uuid,uuid,date,date)',
  $q$'margin',CASE WHEN f.margin_pct IS NULL THEN NULL ELSE round(f.margin_pct*100,2) END,$q$,
  $q$'margin',CASE WHEN f.margin_pct IS NULL THEN NULL ELSE f.margin_pct*100 END,$q$);

SELECT pg_temp.swap_check('public.member_principal_department_order_book(uuid,text,text)',
  $q$'margin',CASE WHEN f.margin_pct IS NULL THEN NULL ELSE round(f.margin_pct*100,2) END,$q$,
  $q$'margin',CASE WHEN f.margin_pct IS NULL THEN NULL ELSE f.margin_pct*100 END,$q$);
