-- 20270101193000_retail_every_price_level.sql
-- 2027-01-01 — What 2990's Home charges at each of its six price levels, for Lead View's AI Agent (the owner: a price an AI says comes from the POS alone, and one it cannot
-- find is never guessed). The Houzs ERP's price list gains keys and changes none; what each of them means is docs/erp-sync/contract.md §15.
--
--   erp_retail_prices.level_prices                       NEW   a SKU at each level, with its PWP price: [{"h":"24","t":"PRICE_3","p":1390,"w":990}] — no level where a fabric does not price it
--   erp_retail_combos.level_prices, .level_pwp           NEW   a sofa set at each level: {"PRICE_3":{"24":4390}}
--   erp_retail_combos.pick_order, .includes              NEW   which set the POS takes when two fit, and the cushions a set's price covers and needs
--   erp_retail_deliveries.fabrics, .promotions, .delivery, .order_add_ons   NEW   each fabric's level and add-on, the promotions, the delivery fee, and what an order may add (an old
--                                                              mattress taken away, carried up the stairs) — as the last list had them
--   retail_fee(jsonb), retail_levels_rm(jsonb,text[]), retail_items(jsonb)   NEW   the ingest's own
--   ingest_erp_retail_prices(jsonb)                      REPLACED WHOLE, from production's body (md5 785a49e574de9573ee015ff0b2d90f0b, read 2027-01-01)
--
-- What was there stays. Every old column is filled by the statement that filled it, and report_products_read() is not touched: 2990 Sales reads what it read.
-- Each list is the whole of it: a new part a list leaves out is emptied, never kept from the one before — so the ERP takes a part back by not sending it.
-- NO COST. Every key is picked by its name, in the lists inside a promotion too. No table, no policy and no grant to a session is added.
-- Safe to run twice. PGlite: tests/member-sql/validate-retail-levels.mjs.

BEGIN;

DO $$
DECLARE
  v_now text := (SELECT md5(replace(prosrc, E'\r', '')) FROM pg_proc WHERE oid = 'public.ingest_erp_retail_prices(jsonb)'::regprocedure);
BEGIN
  -- The body this file was written from, or the one it writes.
  IF v_now NOT IN ('785a49e574de9573ee015ff0b2d90f0b', 'b4782c014f60ce5e133e08020750e6b3') THEN
    RAISE EXCEPTION 'ingest_erp_retail_prices changed since this migration was written (%)', v_now;
  END IF;
END
$$;

ALTER TABLE public.erp_retail_prices ADD COLUMN IF NOT EXISTS level_prices jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.erp_retail_combos ADD COLUMN IF NOT EXISTS level_prices jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.erp_retail_combos ADD COLUMN IF NOT EXISTS level_pwp jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.erp_retail_combos ADD COLUMN IF NOT EXISTS pick_order integer;
ALTER TABLE public.erp_retail_combos ADD COLUMN IF NOT EXISTS includes jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.erp_retail_deliveries ADD COLUMN IF NOT EXISTS fabrics jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.erp_retail_deliveries ADD COLUMN IF NOT EXISTS promotions jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.erp_retail_deliveries ADD COLUMN IF NOT EXISTS delivery jsonb;
ALTER TABLE public.erp_retail_deliveries ADD COLUMN IF NOT EXISTS order_add_ons jsonb NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN public.erp_retail_prices.level_prices IS 'RM at each price level: [{h: seat height, t: level, p: price, w: PWP price}]. No row = not sold at that level; another level never stands in for it.';
COMMENT ON COLUMN public.erp_retail_combos.pick_order IS 'Which set the POS takes when more than one fits, 1 first, within one base model.';
COMMENT ON COLUMN public.erp_retail_combos.includes IS '[{modelId, model, qty}]: the cushions the set''s price covers and needs — a sofa without them does not get the set.';
COMMENT ON COLUMN public.erp_retail_deliveries.delivery IS 'The delivery fee, RM: {base, cross, rules: [{label, on, fee, cross}]} — a fee a rule does not say is the normal one. NULL = the last list did not say.';
COMMENT ON COLUMN public.erp_retail_deliveries.order_add_ons IS 'What an order may add, RM: [{id, name, about, price, per: piece | order | floor_item, freeFloors}].';

-- Sen → RM for a fee, where nothing to pay is an answer too. (For a price a zero is no price: retail_rm.)
CREATE OR REPLACE FUNCTION public.retail_fee(p_sen jsonb)
RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT CASE WHEN jsonb_typeof(p_sen) = 'number' AND (p_sen #>> '{}')::numeric >= 0 AND (p_sen #>> '{}')::numeric < 1e11
              THEN round((p_sen #>> '{}')::numeric / 100, 2) END
$$;

-- {level: {height: sen}} → RM: the levels named, and only what has a price.
CREATE OR REPLACE FUNCTION public.retail_levels_rm(p_prices jsonb, p_levels text[])
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT coalesce(jsonb_object_agg(x.level, x.prices), '{}'::jsonb)
    FROM (SELECT l.key AS level, jsonb_object_agg(h.key, retail_rm(h.value)) AS prices
            FROM jsonb_each(CASE WHEN jsonb_typeof(p_prices) = 'object' THEN p_prices ELSE '{}'::jsonb END) l
           CROSS JOIN LATERAL jsonb_each(CASE WHEN jsonb_typeof(l.value) = 'object' THEN l.value ELSE '{}'::jsonb END) h
           WHERE l.key = ANY (p_levels) AND retail_rm(h.value) IS NOT NULL
           GROUP BY l.key) x
$$;

-- What a promotion or a delivery rule is about — a kind, a model, some of its sizes or compartments, a sofa set, a gift — by these names alone.
CREATE OR REPLACE FUNCTION public.retail_items(p_items jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT coalesce(jsonb_agg(x.item ORDER BY x.o) FILTER (WHERE x.item <> '{}'::jsonb), '[]'::jsonb)
    FROM (SELECT i.o, jsonb_strip_nulls(jsonb_build_object(
                   'category', i.e ->> 'category', 'modelId', i.e ->> 'modelId', 'model', i.e ->> 'model', 'comboId', i.e ->> 'comboId', 'baseModel', i.e ->> 'baseModel',
                   'modules', CASE WHEN jsonb_typeof(i.e -> 'modules') = 'array' THEN i.e -> 'modules' END, 'code', i.e ->> 'code', 'name', i.e ->> 'name',
                   'sizes', (SELECT jsonb_agg(w) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(i.e -> 'sizes') = 'array' THEN i.e -> 'sizes' ELSE '[]'::jsonb END) w WHERE jsonb_typeof(w) = 'string'),
                   'compartments', (SELECT jsonb_agg(w) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(i.e -> 'compartments') = 'array' THEN i.e -> 'compartments' ELSE '[]'::jsonb END) w WHERE jsonb_typeof(w) = 'string'))) AS item
            FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_items) = 'array' THEN p_items ELSE '[]'::jsonb END) WITH ORDINALITY AS i(e, o)) x
$$;

-- One company's whole price list. Older than the one held → 'stale'. A SKU or set the delivery does not list is gone.
CREATE OR REPLACE FUNCTION public.ingest_erp_retail_prices(p_batch jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  -- Price 1 to Price 6: two of fabric, then half leather, half thick leather, full leather, full thick leather.
  v_levels CONSTANT text[] := ARRAY['PRICE_1', 'PRICE_2', 'PRICE_3', 'PRICE_HTL', 'PRICE_4', 'PRICE_FTL'];
  v_company    integer;
  v_snapshot   timestamptz;
  v_last       timestamptz;
  v_products   integer;
  v_combos     integer;
  v_priced     integer;
  v_gone       integer;
  v_gone_c     integer;
  v_levels_n   integer;
  v_sets_n     integer;
  v_fabrics    jsonb;
  v_promotions jsonb;
  v_rules      jsonb;
  v_add_ons    jsonb;
BEGIN
  BEGIN
    v_company := (p_batch ->> 'companyId')::integer;
    v_snapshot := (p_batch ->> 'snapshotAt')::timestamptz;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'companyId and snapshotAt must be a number and a time' USING ERRCODE = '22023';
  END;
  IF v_company IS DISTINCT FROM 2 THEN
    RAISE EXCEPTION 'Retail prices are taken for 2990''s Home (company 2) only' USING ERRCODE = '22023';
  END IF;
  -- An empty list would take every price away: a list that says nothing is a fault, not news.
  IF v_snapshot IS NULL OR jsonb_typeof(p_batch -> 'products') IS DISTINCT FROM 'array' OR jsonb_array_length(p_batch -> 'products') = 0
     OR jsonb_typeof(p_batch -> 'combos') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'A price list is a snapshotAt, its products and its combos' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('ingest_erp_retail_prices'), v_company);
  SELECT d.snapshot_at INTO v_last FROM erp_retail_deliveries d WHERE d.company_id = v_company;
  IF v_last IS NOT NULL AND v_snapshot < v_last THEN
    RETURN jsonb_build_object('outcome', 'stale', 'snapshotAt', v_snapshot, 'kept', v_last);
  END IF;

  INSERT INTO erp_retail_prices AS t (company_id, item_code, erp_id, name, category, base_model, model_erp_id, size_label, on_sale, price, seat_prices, level_prices, updated_at)
  SELECT DISTINCT ON (btrim(e ->> 'code')) v_company, btrim(e ->> 'code'), nullif(e ->> 'id', ''), left(coalesce(e ->> 'name', ''), 300),
         upper(left(coalesce(e ->> 'category', ''), 60)), nullif(btrim(e ->> 'baseModel'), ''), nullif(e ->> 'modelId', ''),
         nullif(btrim(e ->> 'size'), ''), coalesce(e -> 'onSale' = 'true'::jsonb, false), retail_rm(e -> 'priceSen'),
         coalesce((SELECT jsonb_agg(jsonb_build_object('h', s ->> 'height', 't', s ->> 'tier', 'p', retail_rm(s -> 'priceSen')) ORDER BY o)
                     FROM jsonb_array_elements(CASE WHEN jsonb_typeof(e -> 'seatPrices') = 'array' THEN e -> 'seatPrices' ELSE '[]'::jsonb END) WITH ORDINALITY AS x(s, o)
                    WHERE retail_rm(s -> 'priceSen') IS NOT NULL AND coalesce(s ->> 'height', '') <> ''), '[]'::jsonb),
         -- A level nobody wrote down is left out, and the count says so; no level at all is a product a fabric does not price.
         coalesce((SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('h', nullif(btrim(s ->> 'height'), ''), 't', s ->> 'level',
                                                                         'p', retail_rm(s -> 'priceSen'), 'w', retail_rm(s -> 'pwpPriceSen'))) ORDER BY o)
                     FROM jsonb_array_elements(CASE WHEN jsonb_typeof(e -> 'levelPrices') = 'array' THEN e -> 'levelPrices' ELSE '[]'::jsonb END) WITH ORDINALITY AS x(s, o)
                    WHERE retail_rm(s -> 'priceSen') IS NOT NULL AND coalesce(s ->> 'level' = ANY (v_levels), true)), '[]'::jsonb), now()
    FROM jsonb_array_elements(p_batch -> 'products') e
   WHERE jsonb_typeof(e) = 'object' AND length(btrim(coalesce(e ->> 'code', ''))) BETWEEN 1 AND 120
   ORDER BY btrim(e ->> 'code'), (e -> 'onSale' = 'true'::jsonb) DESC NULLS LAST
  ON CONFLICT (company_id, item_code) DO UPDATE SET erp_id = excluded.erp_id, name = excluded.name, category = excluded.category,
    base_model = excluded.base_model, model_erp_id = excluded.model_erp_id, size_label = excluded.size_label, on_sale = excluded.on_sale,
    price = excluded.price, seat_prices = excluded.seat_prices, level_prices = excluded.level_prices, updated_at = now();
  GET DIAGNOSTICS v_products = ROW_COUNT;
  IF v_products = 0 THEN
    RAISE EXCEPTION 'No product of the price list could be read' USING ERRCODE = '22023';
  END IF;
  DELETE FROM erp_retail_prices t WHERE t.company_id = v_company
     AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_batch -> 'products') e WHERE btrim(e ->> 'code') = t.item_code);
  GET DIAGNOSTICS v_gone = ROW_COUNT;

  INSERT INTO erp_retail_combos AS t (company_id, combo_id, base_model, label, modules, tier, effective_from, prices, level_prices, level_pwp, pick_order, includes, updated_at)
  SELECT DISTINCT ON (e ->> 'id') v_company, e ->> 'id', left(coalesce(btrim(e ->> 'baseModel'), ''), 120), nullif(left(btrim(coalesce(e ->> 'label', '')), 200), ''),
         CASE WHEN jsonb_typeof(e -> 'modules') = 'array' THEN e -> 'modules' ELSE '[]'::jsonb END, nullif(e ->> 'tier', ''),
         CASE WHEN e ->> 'effectiveFrom' ~ '^\d{4}-\d{2}-\d{2}$' THEN (e ->> 'effectiveFrom')::date END,
         coalesce((SELECT jsonb_object_agg(p.key, retail_rm(p.value))
                     FROM jsonb_each(CASE WHEN jsonb_typeof(e -> 'pricesSen') = 'object' THEN e -> 'pricesSen' ELSE '{}'::jsonb END) p
                    WHERE retail_rm(p.value) IS NOT NULL), '{}'::jsonb),
         retail_levels_rm(e -> 'levelPricesSen', v_levels), retail_levels_rm(e -> 'levelPwpPricesSen', v_levels),
         CASE WHEN e ->> 'pickOrder' ~ '^\d{1,6}$' THEN (e ->> 'pickOrder')::integer END,
         -- One that cannot be read stays as one without a quantity: a set that needs something is never taken for a set that needs nothing.
         coalesce((SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('modelId', s ->> 'modelId', 'model', s ->> 'model',
                                                                         'qty', CASE WHEN s ->> 'qty' ~ '^[1-9]\d{0,3}$' THEN (s ->> 'qty')::integer END)) ORDER BY o)
                     FROM jsonb_array_elements(CASE WHEN jsonb_typeof(e -> 'includes') = 'array' THEN e -> 'includes' ELSE '[]'::jsonb END) WITH ORDINALITY AS x(s, o)), '[]'::jsonb), now()
    FROM jsonb_array_elements(p_batch -> 'combos') e
   WHERE jsonb_typeof(e) = 'object' AND length(coalesce(e ->> 'id', '')) BETWEEN 1 AND 64
   ORDER BY e ->> 'id'
  ON CONFLICT (company_id, combo_id) DO UPDATE SET base_model = excluded.base_model, label = excluded.label, modules = excluded.modules,
    tier = excluded.tier, effective_from = excluded.effective_from, prices = excluded.prices, level_prices = excluded.level_prices,
    level_pwp = excluded.level_pwp, pick_order = excluded.pick_order, includes = excluded.includes, updated_at = now();
  GET DIAGNOSTICS v_combos = ROW_COUNT;
  DELETE FROM erp_retail_combos t WHERE t.company_id = v_company
     AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_batch -> 'combos') e WHERE e ->> 'id' = t.combo_id);
  GET DIAGNOSTICS v_gone_c = ROW_COUNT;

  SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
             'series', nullif(btrim(f ->> 'series'), ''), 'code', btrim(f ->> 'code'), 'name', nullif(left(btrim(f ->> 'name'), 200), ''), 'active', coalesce(f -> 'active' = 'true'::jsonb, false),
             'sofaLevel', CASE WHEN f ->> 'sofaLevel' = ANY (v_levels) THEN f ->> 'sofaLevel' END, 'bedframeLevel', CASE WHEN f ->> 'bedframeLevel' = ANY (v_levels) THEN f ->> 'bedframeLevel' END,
             'sofaAddOn', CASE WHEN f ->> 'sofaAddOn' IN ('none', 'A', 'B') THEN f ->> 'sofaAddOn' END, 'bedframeAddOn', CASE WHEN f ->> 'bedframeAddOn' IN ('none', 'A', 'B') THEN f ->> 'bedframeAddOn' END)) ORDER BY o), '[]'::jsonb)
    INTO v_fabrics
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_batch -> 'fabrics') = 'array' THEN p_batch -> 'fabrics' ELSE '[]'::jsonb END) WITH ORDINALITY AS x(f, o)
   WHERE coalesce(btrim(f ->> 'code'), '') <> '';
  SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
             'id', f ->> 'id', 'name', left(f ->> 'name', 200), 'type', f ->> 'type', 'active', coalesce(f -> 'active' = 'true'::jsonb, false),
             'qty', CASE WHEN f ->> 'qty' ~ '^[1-9]\d{0,3}$' THEN (f ->> 'qty')::integer END, 'buy', retail_items(f -> 'buy'), 'get', retail_items(f -> 'get'))) ORDER BY o), '[]'::jsonb)
    INTO v_promotions
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_batch -> 'promotions') = 'array' THEN p_batch -> 'promotions' ELSE '[]'::jsonb END) WITH ORDINALITY AS x(f, o)
   WHERE f ->> 'type' IN ('pwp', 'promo', 'free_item', 'free_gift');
  SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('label', left(r ->> 'label', 200), 'on', retail_items(r -> 'on'), 'fee', retail_fee(r -> 'feeSen'), 'cross', retail_fee(r -> 'crossCategorySen'))) ORDER BY o), '[]'::jsonb)
    INTO v_rules
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_batch #> '{delivery,rules}') = 'array' THEN p_batch #> '{delivery,rules}' ELSE '[]'::jsonb END) WITH ORDINALITY AS x(r, o)
   WHERE coalesce(retail_fee(r -> 'feeSen'), retail_fee(r -> 'crossCategorySen')) IS NOT NULL AND retail_items(r -> 'on') <> '[]'::jsonb;
  SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', f ->> 'id', 'name', left(btrim(f ->> 'name'), 200), 'about', nullif(left(btrim(f ->> 'about'), 500), ''), 'price', retail_fee(f -> 'priceSen'),
             'per', CASE WHEN f ->> 'per' IN ('piece', 'order', 'floor_item') THEN f ->> 'per' END, 'freeFloors', CASE WHEN f ->> 'freeFloors' ~ '^\d{1,2}$' THEN (f ->> 'freeFloors')::integer END)) ORDER BY o), '[]'::jsonb)
    INTO v_add_ons
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_batch -> 'orderAddOns') = 'array' THEN p_batch -> 'orderAddOns' ELSE '[]'::jsonb END) WITH ORDINALITY AS x(f, o)
   WHERE coalesce(btrim(f ->> 'name'), '') <> '' AND retail_fee(f -> 'priceSen') IS NOT NULL;

  INSERT INTO erp_retail_deliveries AS d (company_id, snapshot_at, products, combos, addons, fabrics, promotions, delivery, order_add_ons, applied_at)
  VALUES (v_company, v_snapshot, v_products, v_combos, jsonb_build_object(
      -- Only the named keys of each add-on: a field the ERP adds later is not kept by accident.
      'fabric', coalesce((SELECT jsonb_agg(jsonb_build_object('on', f ->> 'on', 'ref', f ->> 'ref', 'tier', f ->> 'tier', 'price', retail_rm(f -> 'priceSen')) ORDER BY o)
                            FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_batch -> 'fabric') = 'array' THEN p_batch -> 'fabric' ELSE '[]'::jsonb END) WITH ORDINALITY AS x(f, o)
                           WHERE retail_rm(f -> 'priceSen') IS NOT NULL), '[]'::jsonb),
      'extras', coalesce((SELECT jsonb_agg(jsonb_build_object('group', f ->> 'group', 'label', f ->> 'label', 'when', f ->> 'when', 'price', retail_rm(f -> 'priceSen')) ORDER BY o)
                            FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_batch -> 'extras') = 'array' THEN p_batch -> 'extras' ELSE '[]'::jsonb END) WITH ORDINALITY AS x(f, o)
                           WHERE retail_rm(f -> 'priceSen') IS NOT NULL), '[]'::jsonb)),
      v_fabrics, v_promotions,
      CASE WHEN retail_fee(p_batch #> '{delivery,baseSen}') IS NOT NULL THEN jsonb_strip_nulls(jsonb_build_object(
             'base', retail_fee(p_batch #> '{delivery,baseSen}'), 'cross', retail_fee(p_batch #> '{delivery,crossCategorySen}'), 'rules', v_rules)) END, v_add_ons, now())
  ON CONFLICT (company_id) DO UPDATE SET snapshot_at = excluded.snapshot_at, products = excluded.products, combos = excluded.combos,
    addons = excluded.addons, fabrics = excluded.fabrics, promotions = excluded.promotions, delivery = excluded.delivery, order_add_ons = excluded.order_add_ons, applied_at = now();

  SELECT count(*) FILTER (WHERE t.price IS NOT NULL OR t.seat_prices <> '[]'::jsonb), coalesce(sum(jsonb_array_length(t.level_prices)), 0)
    INTO v_priced, v_levels_n FROM erp_retail_prices t WHERE t.company_id = v_company;
  SELECT count(*) INTO v_sets_n FROM erp_retail_combos t CROSS JOIN LATERAL jsonb_each(t.level_prices) l CROSS JOIN LATERAL jsonb_each(l.value) h WHERE t.company_id = v_company;
  -- What was kept, for the ERP to hold against what it sent (contract §15).
  RETURN jsonb_build_object('outcome', 'applied', 'products', v_products, 'priced', v_priced, 'combos', v_combos, 'retired', v_gone + v_gone_c,
    'levelPrices', v_levels_n, 'comboLevelPrices', v_sets_n, 'fabrics', jsonb_array_length(v_fabrics), 'promotions', jsonb_array_length(v_promotions),
    'deliveryRules', CASE WHEN retail_fee(p_batch #> '{delivery,baseSen}') IS NOT NULL THEN jsonb_array_length(v_rules) ELSE 0 END, 'orderAddOns', jsonb_array_length(v_add_ons));
END
$$;

REVOKE ALL ON FUNCTION public.retail_fee(jsonb), public.retail_levels_rm(jsonb, text[]), public.retail_items(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.retail_fee(jsonb), public.retail_levels_rm(jsonb, text[]), public.retail_items(jsonb) TO service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
