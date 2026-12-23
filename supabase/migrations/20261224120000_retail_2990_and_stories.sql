-- 2990's Home's retail prices and product stories (2026-12-24 — Loo, for Marketing's loop: ads → enquiries → what was
-- sold, and what the product is). Two feeds, one reader:
--
--   erp_retail_prices       what a customer pays for each 2990 SKU — the Houzs ERP's selling price, the one its POS charges
--   erp_retail_combos       the POS's sofa sets (modules at one price), per seat height
--   erp_retail_deliveries   the last price list taken in per company, with its add-ons (fabric, specials, options)
--   pos_product_stories     what Marketing wrote about each model in the 2990 POS
--   pos_feed_state          the POS feed's key — its SHA-256 only — and its last delivery
--   report_products_read()  the four beside the ERP catalogue, for whoever reads the report's 2990 orders
--
-- RETAIL ONLY. The catalogue feed (erp_products) still carries no price and the Product List still works from its own cost
-- sheets (2026-09-24): nothing here feeds a margin, a quote or a commission, and no column here can hold a cost.

CREATE TABLE IF NOT EXISTS public.erp_retail_prices (
  company_id   integer NOT NULL,
  item_code    text NOT NULL CHECK (length(item_code) BETWEEN 1 AND 120),
  erp_id       text,
  name         text NOT NULL DEFAULT '',
  category     text NOT NULL DEFAULT '',
  base_model   text,
  model_erp_id text,
  size_label   text,
  on_sale      boolean NOT NULL DEFAULT false,
  price        numeric(15, 2) CHECK (price > 0),
  -- A sofa module is priced per seat height: [{"h":"24","t":"PRICE_1","p":1990}], RM.
  seat_prices  jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, item_code)
);

CREATE TABLE IF NOT EXISTS public.erp_retail_combos (
  company_id     integer NOT NULL,
  combo_id       text NOT NULL CHECK (length(combo_id) BETWEEN 1 AND 64),
  base_model     text NOT NULL DEFAULT '',
  label          text,
  modules        jsonb NOT NULL DEFAULT '[]'::jsonb,
  tier           text,
  effective_from date,
  -- {"24": 2990}: RM for the whole set at that seat height.
  prices         jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, combo_id)
);

CREATE TABLE IF NOT EXISTS public.erp_retail_deliveries (
  company_id  integer PRIMARY KEY,
  snapshot_at timestamptz NOT NULL,
  products    integer NOT NULL DEFAULT 0,
  combos      integer NOT NULL DEFAULT 0,
  addons      jsonb NOT NULL DEFAULT '{}'::jsonb,
  applied_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.pos_product_stories (
  story_id         text PRIMARY KEY CHECK (length(story_id) BETWEEN 1 AND 64),
  model_erp_id     text NOT NULL,
  model_name       text NOT NULL DEFAULT '',
  category         text NOT NULL DEFAULT '',
  series           smallint,
  price            numeric(15, 2),
  content          jsonb NOT NULL DEFAULT '{}'::jsonb,
  media_base       text,
  story_updated_at timestamptz,
  updated_at       timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.pos_feed_state (
  feed        text PRIMARY KEY,
  key_sha256  text NOT NULL CHECK (key_sha256 ~ '^[0-9a-f]{64}$'),
  snapshot_at timestamptz,
  applied_at  timestamptz
);

ALTER TABLE public.erp_retail_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_retail_combos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_retail_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pos_product_stories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pos_feed_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.erp_retail_prices, public.erp_retail_combos, public.erp_retail_deliveries, public.pos_product_stories,
  public.pos_feed_state FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.erp_retail_prices, public.erp_retail_combos, public.erp_retail_deliveries, public.pos_product_stories,
  public.pos_feed_state TO service_role;

SELECT public.audit_register('erp_retail_prices', '2990 retail prices', 'Revenue', '{}', 'none',
  p_reason => 'A mirror of the Houzs ERP''s selling prices, replaced whole by each delivery (erp_sync_events logs them).');
SELECT public.audit_register('erp_retail_combos', '2990 sofa set prices', 'Revenue', '{}', 'none',
  p_reason => 'A mirror of the 2990 POS''s sofa sets, replaced whole by each delivery (erp_sync_events logs them).');
SELECT public.audit_register('erp_retail_deliveries', '2990 retail price deliveries', 'Revenue', '{}', 'none',
  p_reason => 'One row a company: the last price list taken in.');
SELECT public.audit_register('pos_product_stories', '2990 product stories', 'Revenue', '{}', 'none',
  p_reason => 'A mirror of the 2990 POS''s product stories, replaced whole by each delivery (erp_sync_events logs them).');
SELECT public.audit_register('pos_feed_state', '2990 POS feed', 'Revenue', '{}', 'none',
  p_reason => 'One row a feed: the hash of its key and its last delivery.');

-- Sen as the ERP keeps them → RM. Nothing, zero or unreadable is no price.
CREATE OR REPLACE FUNCTION public.retail_rm(p_sen jsonb)
RETURNS numeric LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT CASE WHEN jsonb_typeof(p_sen) = 'number' AND (p_sen #>> '{}')::numeric > 0 AND (p_sen #>> '{}')::numeric < 1e11
              THEN round((p_sen #>> '{}')::numeric / 100, 2) END
$$;

-- One company's whole price list. Older than the one held → 'stale'. A SKU or set the delivery does not list is gone.
CREATE OR REPLACE FUNCTION public.ingest_erp_retail_prices(p_batch jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_company  integer;
  v_snapshot timestamptz;
  v_last     timestamptz;
  v_products integer;
  v_combos   integer;
  v_priced   integer;
  v_gone     integer;
  v_gone_c   integer;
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

  INSERT INTO erp_retail_prices AS t (company_id, item_code, erp_id, name, category, base_model, model_erp_id, size_label, on_sale, price, seat_prices, updated_at)
  SELECT DISTINCT ON (btrim(e ->> 'code')) v_company, btrim(e ->> 'code'), nullif(e ->> 'id', ''), left(coalesce(e ->> 'name', ''), 300),
         upper(left(coalesce(e ->> 'category', ''), 60)), nullif(btrim(e ->> 'baseModel'), ''), nullif(e ->> 'modelId', ''),
         nullif(btrim(e ->> 'size'), ''), coalesce(e -> 'onSale' = 'true'::jsonb, false), retail_rm(e -> 'priceSen'),
         coalesce((SELECT jsonb_agg(jsonb_build_object('h', s ->> 'height', 't', s ->> 'tier', 'p', retail_rm(s -> 'priceSen')) ORDER BY o)
                     FROM jsonb_array_elements(CASE WHEN jsonb_typeof(e -> 'seatPrices') = 'array' THEN e -> 'seatPrices' ELSE '[]'::jsonb END) WITH ORDINALITY AS x(s, o)
                    WHERE retail_rm(s -> 'priceSen') IS NOT NULL AND coalesce(s ->> 'height', '') <> ''), '[]'::jsonb), now()
    FROM jsonb_array_elements(p_batch -> 'products') e
   WHERE jsonb_typeof(e) = 'object' AND length(btrim(coalesce(e ->> 'code', ''))) BETWEEN 1 AND 120
   ORDER BY btrim(e ->> 'code'), (e -> 'onSale' = 'true'::jsonb) DESC NULLS LAST
  ON CONFLICT (company_id, item_code) DO UPDATE SET erp_id = excluded.erp_id, name = excluded.name, category = excluded.category,
    base_model = excluded.base_model, model_erp_id = excluded.model_erp_id, size_label = excluded.size_label, on_sale = excluded.on_sale,
    price = excluded.price, seat_prices = excluded.seat_prices, updated_at = now();
  GET DIAGNOSTICS v_products = ROW_COUNT;
  IF v_products = 0 THEN
    RAISE EXCEPTION 'No product of the price list could be read' USING ERRCODE = '22023';
  END IF;
  DELETE FROM erp_retail_prices t WHERE t.company_id = v_company
     AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_batch -> 'products') e WHERE btrim(e ->> 'code') = t.item_code);
  GET DIAGNOSTICS v_gone = ROW_COUNT;

  INSERT INTO erp_retail_combos AS t (company_id, combo_id, base_model, label, modules, tier, effective_from, prices, updated_at)
  SELECT DISTINCT ON (e ->> 'id') v_company, e ->> 'id', left(coalesce(btrim(e ->> 'baseModel'), ''), 120), nullif(left(btrim(coalesce(e ->> 'label', '')), 200), ''),
         CASE WHEN jsonb_typeof(e -> 'modules') = 'array' THEN e -> 'modules' ELSE '[]'::jsonb END, nullif(e ->> 'tier', ''),
         CASE WHEN e ->> 'effectiveFrom' ~ '^\d{4}-\d{2}-\d{2}$' THEN (e ->> 'effectiveFrom')::date END,
         coalesce((SELECT jsonb_object_agg(p.key, retail_rm(p.value))
                     FROM jsonb_each(CASE WHEN jsonb_typeof(e -> 'pricesSen') = 'object' THEN e -> 'pricesSen' ELSE '{}'::jsonb END) p
                    WHERE retail_rm(p.value) IS NOT NULL), '{}'::jsonb), now()
    FROM jsonb_array_elements(p_batch -> 'combos') e
   WHERE jsonb_typeof(e) = 'object' AND length(coalesce(e ->> 'id', '')) BETWEEN 1 AND 64
   ORDER BY e ->> 'id'
  ON CONFLICT (company_id, combo_id) DO UPDATE SET base_model = excluded.base_model, label = excluded.label, modules = excluded.modules,
    tier = excluded.tier, effective_from = excluded.effective_from, prices = excluded.prices, updated_at = now();
  GET DIAGNOSTICS v_combos = ROW_COUNT;
  DELETE FROM erp_retail_combos t WHERE t.company_id = v_company
     AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_batch -> 'combos') e WHERE e ->> 'id' = t.combo_id);
  GET DIAGNOSTICS v_gone_c = ROW_COUNT;

  INSERT INTO erp_retail_deliveries AS d (company_id, snapshot_at, products, combos, addons, applied_at)
  VALUES (v_company, v_snapshot, v_products, v_combos, jsonb_build_object(
      -- Only the named keys of each add-on: a field the ERP adds later is not kept by accident.
      'fabric', coalesce((SELECT jsonb_agg(jsonb_build_object('on', f ->> 'on', 'ref', f ->> 'ref', 'tier', f ->> 'tier', 'price', retail_rm(f -> 'priceSen')) ORDER BY o)
                            FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_batch -> 'fabric') = 'array' THEN p_batch -> 'fabric' ELSE '[]'::jsonb END) WITH ORDINALITY AS x(f, o)
                           WHERE retail_rm(f -> 'priceSen') IS NOT NULL), '[]'::jsonb),
      'extras', coalesce((SELECT jsonb_agg(jsonb_build_object('group', f ->> 'group', 'label', f ->> 'label', 'when', f ->> 'when', 'price', retail_rm(f -> 'priceSen')) ORDER BY o)
                            FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_batch -> 'extras') = 'array' THEN p_batch -> 'extras' ELSE '[]'::jsonb END) WITH ORDINALITY AS x(f, o)
                           WHERE retail_rm(f -> 'priceSen') IS NOT NULL), '[]'::jsonb)), now())
  ON CONFLICT (company_id) DO UPDATE SET snapshot_at = excluded.snapshot_at, products = excluded.products, combos = excluded.combos,
    addons = excluded.addons, applied_at = now();

  SELECT count(*) INTO v_priced FROM erp_retail_prices t WHERE t.company_id = v_company AND (t.price IS NOT NULL OR t.seat_prices <> '[]'::jsonb);
  RETURN jsonb_build_object('outcome', 'applied', 'products', v_products, 'priced', v_priced, 'combos', v_combos, 'retired', v_gone + v_gone_c);
END
$$;

-- The POS feed's key as the receiver checks it: its hash. NULL while none is set → the receiver answers 503.
CREATE OR REPLACE FUNCTION public.pos_feed_key_hash(p_feed text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT key_sha256 FROM pos_feed_state WHERE feed = p_feed
$$;

-- Every live story, whole. An empty list is real news here: the last one was taken down.
CREATE OR REPLACE FUNCTION public.ingest_pos_product_stories(p_batch jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_snapshot timestamptz;
  v_last     timestamptz;
  v_kept     integer;
  v_gone     integer;
BEGIN
  BEGIN
    v_snapshot := (p_batch ->> 'snapshotAt')::timestamptz;
  EXCEPTION WHEN others THEN
    v_snapshot := NULL;
  END;
  IF v_snapshot IS NULL OR jsonb_typeof(p_batch -> 'stories') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'A story delivery is a snapshotAt and a list of stories' USING ERRCODE = '22023';
  END IF;
  SELECT s.snapshot_at INTO v_last FROM pos_feed_state s WHERE s.feed = 'product-stories' FOR UPDATE;
  IF v_last IS NOT NULL AND v_snapshot < v_last THEN
    RETURN jsonb_build_object('outcome', 'stale', 'snapshotAt', v_snapshot, 'kept', v_last);
  END IF;

  INSERT INTO pos_product_stories AS t (story_id, model_erp_id, model_name, category, series, price, content, media_base, story_updated_at, updated_at)
  SELECT DISTINCT ON (e ->> 'id') e ->> 'id', e ->> 'modelId', left(coalesce(e ->> 'modelName', ''), 200), left(coalesce(e ->> 'category', ''), 60),
         CASE WHEN e ->> 'series' ~ '^\d$' THEN (e ->> 'series')::smallint END, CASE WHEN e ->> 'price' ~ '^\d{1,9}(\.\d{1,2})?$' THEN (e ->> 'price')::numeric END,
         e -> 'content', CASE WHEN p_batch ->> 'mediaBase' ~ '^https://' THEN p_batch ->> 'mediaBase' END,
         CASE WHEN e ->> 'updatedAt' ~ '^\d{4}-\d{2}-\d{2}T' THEN (e ->> 'updatedAt')::timestamptz END, now()
    FROM jsonb_array_elements(p_batch -> 'stories') e
   WHERE jsonb_typeof(e -> 'content') = 'object' AND length(coalesce(e ->> 'id', '')) BETWEEN 1 AND 64 AND coalesce(e ->> 'modelId', '') <> ''
   ORDER BY e ->> 'id'
  ON CONFLICT (story_id) DO UPDATE SET model_erp_id = excluded.model_erp_id, model_name = excluded.model_name, category = excluded.category,
    series = excluded.series, price = excluded.price, content = excluded.content, media_base = excluded.media_base,
    story_updated_at = excluded.story_updated_at, updated_at = now();
  GET DIAGNOSTICS v_kept = ROW_COUNT;
  DELETE FROM pos_product_stories t WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_batch -> 'stories') e WHERE e ->> 'id' = t.story_id);
  GET DIAGNOSTICS v_gone = ROW_COUNT;
  UPDATE pos_feed_state SET snapshot_at = v_snapshot, applied_at = now() WHERE feed = 'product-stories';
  RETURN jsonb_build_object('outcome', 'applied', 'stories', v_kept, 'retired', v_gone);
END
$$;

-- For whoever report_erp_read answers: every branch, Marketing, or the manager of a showroom. A price and a story are the
-- same for everybody, so nothing here is narrowed. The names are report_erp_read's (k category, m model, mod module), so a
-- line sold and its price are found under one product.
CREATE OR REPLACE FUNCTION public.report_products_read()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  v_scope jsonb := public.report_scope();
BEGIN
  IF NOT (coalesce((v_scope ->> 'all')::boolean, false) OR coalesce((v_scope ->> 'marketing')::boolean, false)
          OR EXISTS (SELECT 1 FROM report_branches b WHERE b.type = 'Showroom' AND v_scope -> 'branches' ? b.id)) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'skus', coalesce((SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('c', r.item_code, 'n', r.name, 'k', coalesce(p.category, r.category),
                'm', coalesce(p.model, r.base_model), 'bm', r.base_model, 'id', r.model_erp_id, 'mod', p.module_code, 'sz', coalesce(p.size_label, r.size_label),
                'on', r.on_sale, 'p', r.price, 's', CASE WHEN r.seat_prices <> '[]'::jsonb THEN r.seat_prices END)) ORDER BY r.item_code)
              FROM erp_retail_prices r
              LEFT JOIN LATERAL (SELECT e.category, coalesce(m.name, e.base_model) AS model, e.module_code, coalesce(e.size_label, e.size_display) AS size_label
                                   FROM erp_products e LEFT JOIN erp_product_models m ON m.erp_id = e.model_erp_id
                                  WHERE e.erp_company_id = r.company_id AND e.item_code = r.item_code
                                  ORDER BY (e.removed_at IS NULL) DESC, e.synced_at DESC LIMIT 1) p ON true
             WHERE r.company_id = 2), '[]'::jsonb),
    'combos', coalesce((SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('bm', c.base_model, 'l', c.label, 'mods', c.modules, 'p', c.prices)) ORDER BY c.base_model, c.combo_id)
                          FROM erp_retail_combos c WHERE c.company_id = 2 AND c.prices <> '{}'::jsonb), '[]'::jsonb),
    'addons', (SELECT d.addons FROM erp_retail_deliveries d WHERE d.company_id = 2),
    'pricesAt', (SELECT d.snapshot_at FROM erp_retail_deliveries d WHERE d.company_id = 2),
    'stories', coalesce((SELECT jsonb_agg(jsonb_build_object('id', s.model_erp_id, 'name', s.model_name, 'cat', s.category, 'series', s.series, 'price', s.price,
                'content', s.content, 'media', s.media_base, 'at', s.story_updated_at) ORDER BY s.model_name)
                          FROM pos_product_stories s), '[]'::jsonb));
END
$$;

REVOKE ALL ON FUNCTION public.retail_rm(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ingest_erp_retail_prices(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.pos_feed_key_hash(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ingest_pos_product_stories(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.report_products_read() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.retail_rm(jsonb), public.ingest_erp_retail_prices(jsonb), public.pos_feed_key_hash(text),
  public.ingest_pos_product_stories(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.report_products_read() TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
