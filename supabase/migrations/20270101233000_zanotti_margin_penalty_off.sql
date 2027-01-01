-- ════════════════════════════════════════════════════════════════════════════
-- 20270101233000 — Zanotti's margin penalty has not started: its three bands go (2027-01-01)
-- ════════════════════════════════════════════════════════════════════════════
--
-- WHY. ZNT6853 (HC-SO-2612-239, RM 4,000 at 21.43%) counted RM 0 in PEI FEN's app. The user: "zanotti margin tier 还没开始，
-- 你可以先帮我关闭吗" — then "margin tier 还没开始，incentive 也没有开始 for zanotti 的", "但是我不要影响其他 brand 的" —
-- then "可以，两步都做 — 先拿掉 3 个扣的 tier，再改程序让奖金跳过 Zanotti".
--
-- WHAT. Fair's ZANOTTI penalty bands, as 20261201143500 left them, are deleted; every Zanotti bill of a month not closed
-- pays and counts whole. Its Standard Margin and its incentives are not touched here; no other brand's row is.
--
-- To start it again (the rows taken, band_key · label · margin_pct · multiplier · sort_order):
--     below_tier_1 · Below margin Tier 1 · 0.2999 · 0.75 · 50
--     below_tier_2 · Below margin Tier 2 · 0.2699 · 0.50 · 60
--     below_tier_3 · Below margin Tier 3 · 0.2499 · 0    · 70
-- The bands carry no date: put back, they cut every month still open.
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

  SELECT string_agg(to_char(margin_pct * 100, 'FM990.00') || 'x' || to_char(commission_multiplier, 'FM0.00'), ' ' ORDER BY margin_pct DESC)
    INTO v_got FROM public.comm_margin_bands WHERE brand_id = v_brand AND kind = 'penalty';
  -- Gone already (a second run): nothing to do.
  IF v_got IS NULL THEN RETURN; END IF;
  IF v_got <> '29.99x0.75 26.99x0.50 24.99x0.00' THEN
    RAISE EXCEPTION 'ZANOTTI''s penalty bands are %, not the ones this migration takes away', v_got;
  END IF;

  DELETE FROM public.comm_margin_bands WHERE brand_id = v_brand AND kind = 'penalty';
END $$;
