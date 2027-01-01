-- ════════════════════════════════════════════════════════════════════════════
-- 20270101234500 — Zanotti's margin incentive has not started: its two tiers go (2027-01-01)
-- ════════════════════════════════════════════════════════════════════════════
--
-- WHY. The second half of 20270101233000 — the user: "margin tier 还没开始，incentive 也没有开始 for zanotti 的", "但是我不要影响
-- 其他 brand 的".
--
-- APPLY ONLY AFTER THE APP IS LIVE. Until this change a brand with no incentive tier BLOCKED the month's incentive of
-- everybody who sold it; since it, such a brand is passed over and the others are judged alone (engine.ts
-- marginIncentiveAcrossBrands, lib/member/arena.ts arenaIncentive).
--
-- WHAT. Fair's ZANOTTI incentive bands are deleted. Its Standard Margin (the reference row) stays; no other brand's row
-- is touched. To start it again:
--     incentive_tier_1 · Incentive Tier 1 · 0.33 · RM 1,000 · 20
--     incentive_tier_2 · Incentive Tier 2 · 0.36 · RM 1,500 · 10
-- The bands carry no date: put back, they judge every month still open.
-- ════════════════════════════════════════════════════════════════════════════

DO $$
DECLARE
  v_scheme uuid;
  v_brand  uuid;
  v_got    text;
BEGIN
  SELECT s.id INTO v_scheme
    FROM public.comm_schemes s JOIN public.comm_sub_departments d ON d.id = s.sub_department_id
   WHERE (upper(btrim(coalesce(d.code, ''))) = 'FAIR' OR d.name = 'Fair') AND s.is_active AND s.effective_to IS NULL
   ORDER BY s.effective_from DESC LIMIT 1;
  IF v_scheme IS NULL THEN
    RAISE EXCEPTION 'Fair has no active commission scheme';
  END IF;
  SELECT b.id INTO v_brand FROM public.comm_brands b WHERE b.scheme_id = v_scheme AND upper(btrim(b.code)) = 'ZANOTTI';
  IF v_brand IS NULL THEN
    RAISE EXCEPTION 'Fair has no brand ZANOTTI';
  END IF;

  SELECT string_agg(to_char(margin_pct * 100, 'FM990.00') || '=' || to_char(monthly_incentive, 'FM99990'), ' ' ORDER BY margin_pct)
    INTO v_got FROM public.comm_margin_bands WHERE brand_id = v_brand AND kind = 'incentive';
  -- Gone already (a second run): nothing to do.
  IF v_got IS NULL THEN RETURN; END IF;
  IF v_got <> '33.00=1000 36.00=1500' THEN
    RAISE EXCEPTION 'ZANOTTI''s incentive bands are %, not the ones this migration takes away', v_got;
  END IF;

  DELETE FROM public.comm_margin_bands WHERE brand_id = v_brand AND kind = 'incentive';
END $$;
