-- ════════════════════════════════════════════════════════════════════════════
-- 20261201143500 — Fair's margin ladder for Dunlopillo and Zanotti (2026-12-01)
-- ════════════════════════════════════════════════════════════════════════════
--
-- WHY. Four days after Akemi's and Ergotex's new ladder (20261127140500, when Dunlopillo and Zanotti kept theirs), the
-- user: "for dunllop, margin leader, change to — 30%-33% margin是100% commission。29.99%-27%是75% commission。26.99%-25%是
-- 50% commission。25% margin below是0% commission。(same go with zanotti as well)".
--
-- Fair's DUNLOP and ZANOTTI penalty bands, read "at or below" as every penalty band is (engine.ts penaltyBandFor), at the
-- user's own upper bounds, as Akemi's are:
--     ≤ 29.99% × 0.75 (Below margin Tier 1)   was ≤ 27% × 0.5
--     ≤ 26.99% × 0.5  (Below margin Tier 2)   was ≤ 25% × 0.25
--     ≤ 24.99% × 0    (Below margin Tier 3)   was ≤ 24% × 0
-- Their Standard Margin (30%, the reference row keyed `low`) and their incentives (33%, 36%) stay as they are, so 30% to
-- 33% pays the whole commission. Akemi's and Ergotex's rows are not touched.
--
-- WHEN. The bands carry no date: a month is cut by the ladder as it stands when the month is worked out. Fair's penalty
-- cuts bills from December 2026 on (comm_schemes.margin_penalty_from, 20261127140600), so this ladder cuts December's
-- bills on and no earlier month's pay moves; on the day it went on, 2026-12-01, Fair had no December bill yet.
--
-- Rollback (in words): set the three bands of each brand back to 0.27 × 0.5, 0.25 × 0.25, 0.24 × 0.
--
-- PGlite: tests/member-sql/validate-dunlop-zanotti-ladder.mjs (production's rows, the migration verbatim, twice).
-- ════════════════════════════════════════════════════════════════════════════

DO $$
DECLARE
  v_scheme uuid;
  v_brand  uuid;
  v_code   text;
  v_got    text;
BEGIN
  SELECT s.id INTO v_scheme
    FROM public.comm_schemes s JOIN public.comm_sub_departments d ON d.id = s.sub_department_id
   WHERE (upper(btrim(coalesce(d.code, ''))) = 'FAIR' OR d.name = 'Fair') AND s.is_active AND s.effective_to IS NULL
   ORDER BY s.effective_from DESC LIMIT 1;
  IF v_scheme IS NULL THEN
    RAISE EXCEPTION 'Fair has no active commission scheme';
  END IF;

  FOREACH v_code IN ARRAY ARRAY['DUNLOP', 'ZANOTTI'] LOOP
    SELECT b.id INTO v_brand FROM public.comm_brands b WHERE b.scheme_id = v_scheme AND upper(btrim(b.code)) = v_code;
    IF v_brand IS NULL THEN
      RAISE EXCEPTION 'Fair has no brand %', v_code;
    END IF;

    INSERT INTO public.comm_margin_bands (scheme_id, brand_id, band_key, label, kind, margin_pct, commission_multiplier,
                                          monthly_incentive, sort_order)
    VALUES (v_scheme, v_brand, 'below_tier_1', 'Below margin Tier 1', 'penalty', 0.2999, 0.75, 0, 50),
           (v_scheme, v_brand, 'below_tier_2', 'Below margin Tier 2', 'penalty', 0.2699, 0.50, 0, 60),
           (v_scheme, v_brand, 'below_tier_3', 'Below margin Tier 3', 'penalty', 0.2499, 0, 0, 70)
    ON CONFLICT (brand_id, band_key) DO UPDATE
      SET label = EXCLUDED.label, kind = EXCLUDED.kind, margin_pct = EXCLUDED.margin_pct,
          commission_multiplier = EXCLUDED.commission_multiplier, monthly_incentive = 0, sort_order = EXCLUDED.sort_order;

    -- Exactly the user's ladder below Standard, nothing else cutting.
    SELECT string_agg(to_char(margin_pct * 100, 'FM990.00') || 'x' || to_char(commission_multiplier, 'FM0.00'), ' ' ORDER BY margin_pct DESC)
      INTO v_got FROM public.comm_margin_bands WHERE brand_id = v_brand AND kind = 'penalty';
    IF v_got IS DISTINCT FROM '29.99x0.75 26.99x0.50 24.99x0.00' THEN
      RAISE EXCEPTION '%''s penalty bands are %, not the ladder this migration sets', v_code, v_got;
    END IF;

    -- And whole from 30%: the lowest band that does not cut is the Standard Margin at 30%.
    SELECT to_char(min(margin_pct) * 100, 'FM990.00') INTO v_got
      FROM public.comm_margin_bands WHERE brand_id = v_brand AND kind <> 'penalty';
    IF v_got IS DISTINCT FROM '30.00' THEN
      RAISE EXCEPTION '%''s lowest band that pays in full is at %, not 30%%', v_code, coalesce(v_got || '%', 'none');
    END IF;
  END LOOP;
END $$;
