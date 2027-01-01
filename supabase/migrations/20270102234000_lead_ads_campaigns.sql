-- 20270102234000_lead_ads_campaigns.sql
-- 2027-01-02 — What an ad is about, and which campaign a customer may be told of (PR 6 of the AI Agent's plan, its first half; Loo, asked whether to start it, "要加 3 张新表，
-- Marketing 的 campaign 表也要多一个开关（预设关）": "1 do it"). Nothing here tells a customer anything: the AI answers in the Test chat alone.
--
--   mkt_campaigns.for_customers                 NEW COLUMN, false for every campaign there is and every one to come: "the AI may tell customers", switched on its page (What AI reads)
--   mkt_campaign_whole(uuid)                    ONE STATEMENT, from production's body: the page reads the switch (`told`)
--   mkt_campaign_save(uuid, integer, jsonb)     TWO STATEMENTS, from production's body: and keeps it, as any other change of a campaign (Marketing · Edit)
--   lead_ad_products                            NEW TABLE: an ad, and the kind or the products it is about, as somebody confirmed it. An ad nobody confirmed has no line: the AI does not guess
--   lead_ad_products()                          reads them for Settings › Ads (Lead View · View)
--   lead_set_ad_products(text, uuid, jsonb)     confirms one, or takes it off (Lead View · Manage, with the Settings page's box)
--   lead_ai_catalogue(uuid, text)               the brand's campaigns with the switch on, on the days they run, without what they give away (its amounts are the POS's); and its confirmed ads.
--                                               Its version follows both. The rest is mig 20270102100000's, word for word, as production runs it
--
-- No row policy is made or changed. Safe to run twice. PGlite: tests/member-sql/validate-lead-ai-catalogue.mjs.

BEGIN;

-- ── 1. A campaign's switch ───────────────────────────────────────────────────

ALTER TABLE public.mkt_campaigns ADD COLUMN IF NOT EXISTS for_customers boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.mkt_campaigns.for_customers IS 'The AI may tell customers of it, on the days it runs (2027-01-02). Off until somebody switches it on.';

-- A statement of production's own body changed, as 20261227010000 does it: once, or the migration stops.
CREATE OR REPLACE FUNCTION pg_temp.swap_once(p_sig regprocedure, p_old text, p_new text)
RETURNS void LANGUAGE plpgsql AS $fn$
DECLARE
  v_src text := (SELECT prosrc FROM pg_proc WHERE oid = p_sig);
  -- The old statement, every run of whitespace matching any run.
  v_pat text := regexp_replace(regexp_replace(p_old, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g'), '\s+', '\\s+', 'g');
  v_n   integer;
BEGIN
  IF strpos(regexp_replace(v_src, '\s+', ' ', 'g'), regexp_replace(p_new, '\s+', ' ', 'g')) > 0 THEN
    RETURN;  -- already swapped
  END IF;
  SELECT count(*) INTO v_n FROM regexp_matches(v_src, v_pat, 'g');
  IF v_n <> 1 THEN
    RAISE EXCEPTION '%: the statement is there % times, not once: production changed since this migration was written', p_sig, v_n;
  END IF;
  EXECUTE replace(pg_get_functiondef(p_sig), (regexp_match(v_src, '(' || v_pat || ')'))[1], p_new);
END
$fn$;

SELECT pg_temp.swap_once('public.mkt_campaign_whole(uuid)', $a$'products', c.products, 'offers', c.offers, 'from', c.starts_on,$a$, $b$'products', c.products, 'offers', c.offers, 'told', c.for_customers, 'from', c.starts_on,$b$);
SELECT pg_temp.swap_once('public.mkt_campaign_save(uuid, integer, jsonb)', $a$IF v_new OR p_patch ? 'from' OR p_patch ? 'until' THEN$a$, $b$-- The AI may tell customers of it (2027-01-02): on, or off.
  IF p_patch ? 'told' THEN
    v_c.for_customers := coalesce(p_patch -> 'told' = 'true'::jsonb, false);
  END IF;
  IF v_new OR p_patch ? 'from' OR p_patch ? 'until' THEN$b$);
SELECT pg_temp.swap_once('public.mkt_campaign_save(uuid, integer, jsonb)', $a$starts_on = v_c.starts_on, ends_on = v_c.ends_on,$a$, $b$starts_on = v_c.starts_on, ends_on = v_c.ends_on, for_customers = v_c.for_customers,$b$);

-- ── 2. What an ad is about ───────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.lead_ad_products (
  ad_id         text PRIMARY KEY CHECK (ad_id ~ '^[0-9]{5,30}$'),
  -- Whose customers it brings, and what the page called it when it was confirmed.
  brand_id      uuid NOT NULL REFERENCES public.lead_brands(id),
  name          text NOT NULL DEFAULT '' CHECK (length(name) <= 200),
  -- What it sells: all of one kind, or the products named.
  kind          text NOT NULL CHECK (kind IN ('sofa', 'mattress', 'bed frame', 'dining', 'accessory')),
  products      jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(products) = 'array' AND jsonb_array_length(products) <= 12),
  confirmed_by  text NOT NULL DEFAULT '',
  confirmed_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lead_ad_products_brand ON public.lead_ad_products (brand_id);
COMMENT ON TABLE public.lead_ad_products IS 'What an ad is about, as somebody confirmed it (2027-01-02). products: [{ key, name }], key = the product''s in lead_ai_catalogue. An ad without a line: nobody has said.';
ALTER TABLE public.lead_ad_products ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lead_ad_products FROM PUBLIC, anon, authenticated;
SELECT public.audit_register('lead_ad_products', 'Lead View ads'' products', 'Member services', '{leads}', p_keys => ARRAY['ad_id'], p_labels => ARRAY['name']);

CREATE OR REPLACE FUNCTION public.lead_ad_products()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
BEGIN
  PERFORM public.lead_need(ARRAY['leads.view'], 'Lead View needs its own permission.');
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('adId', a.ad_id, 'kind', a.kind, 'products', a.products, 'by', a.confirmed_by, 'at', a.confirmed_at) ORDER BY a.ad_id) FROM public.lead_ad_products a), '[]'::jsonb);
END
$$;
COMMENT ON FUNCTION public.lead_ad_products() IS 'Settings › Ads: what each confirmed ad is about. Read only.';

CREATE OR REPLACE FUNCTION public.lead_set_ad_products(p_ad text, p_brand uuid, p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  v_kind text := p_data ->> 'kind';
  v_list jsonb;
  r      public.lead_ad_products;
BEGIN
  PERFORM public.lead_need(ARRAY['leads.manage'], 'What an ad is about needs Lead View · Manage.');
  PERFORM public.tab_write_guard(ARRAY['/leads/settings'], ARRAY['leads.manage']);
  IF coalesce(p_ad, '') !~ '^[0-9]{5,30}$' THEN
    RAISE EXCEPTION 'That ad is not one of Meta''s.' USING ERRCODE = '22023';
  END IF;
  -- Nothing said of it any more.
  IF p_data IS NULL OR jsonb_typeof(p_data) = 'null' THEN
    DELETE FROM public.lead_ad_products a WHERE a.ad_id = p_ad;
    RETURN NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.lead_brands b WHERE b.id = p_brand AND b.deleted_at IS NULL) THEN
    RAISE EXCEPTION 'That brand is gone.' USING ERRCODE = 'P0002';
  END IF;
  IF v_kind IS NULL OR v_kind NOT IN ('sofa', 'mattress', 'bed frame', 'dining', 'accessory') THEN
    RAISE EXCEPTION 'Say what the ad sells first.' USING ERRCODE = '22023';
  END IF;
  v_list := coalesce((SELECT jsonb_agg(jsonb_build_object('key', left(x.v ->> 'key', 80), 'name', left(btrim(x.v ->> 'name'), 80)) ORDER BY x.o)
                        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_data -> 'products') = 'array' THEN p_data -> 'products' ELSE '[]'::jsonb END) WITH ORDINALITY x(v, o)
                       WHERE coalesce(btrim(x.v ->> 'key'), '') <> '' AND coalesce(btrim(x.v ->> 'name'), '') <> ''), '[]'::jsonb);
  IF jsonb_array_length(v_list) > 12 THEN
    RAISE EXCEPTION 'At most 12 products: for more, say the kind alone.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.lead_ad_products AS a (ad_id, brand_id, name, kind, products, confirmed_by, confirmed_at)
  VALUES (p_ad, p_brand, left(btrim(coalesce(p_data ->> 'name', '')), 200), v_kind, v_list, public.lead_actor_name(), now())
  ON CONFLICT (ad_id) DO UPDATE SET brand_id = EXCLUDED.brand_id, name = EXCLUDED.name, kind = EXCLUDED.kind, products = EXCLUDED.products, confirmed_by = EXCLUDED.confirmed_by, confirmed_at = EXCLUDED.confirmed_at
  RETURNING * INTO r;
  RETURN jsonb_build_object('adId', r.ad_id, 'kind', r.kind, 'products', r.products, 'by', r.confirmed_by, 'at', r.confirmed_at);
END
$$;
COMMENT ON FUNCTION public.lead_set_ad_products(text, uuid, jsonb) IS 'Settings › Ads: { name, kind, products: [{ key, name }] } confirmed of an ad, or, with null, taken off.';
REVOKE ALL ON FUNCTION public.lead_ad_products() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.lead_set_ad_products(text, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lead_ad_products() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.lead_set_ad_products(text, uuid, jsonb) TO authenticated;

-- ── 3. What the AI looks up ──────────────────────────────────────────────────

DO $$
BEGIN
  -- Made again whole below, from the body production runs (read 2027-01-02) or this migration's own.
  IF (SELECT md5(replace(p.prosrc, E'\r', '')) FROM pg_proc p WHERE p.oid = 'public.lead_ai_catalogue(uuid, text)'::regprocedure) <> '867e58d814810cf165614186456bc5a2'
     AND (SELECT p.prosrc !~ 'lead_ad_products' FROM pg_proc p WHERE p.oid = 'public.lead_ai_catalogue(uuid, text)'::regprocedure) THEN
    RAISE EXCEPTION 'lead_ai_catalogue changed since this migration was written';
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.lead_ai_catalogue(p_brand uuid, p_known text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  v_name  text;
  v_list  text;
  v_sub   uuid;
  v_v     text;
  v_rows  jsonb := '[]'::jsonb;
  v_keys  text[];
  -- What is of no use to a customer, or none of theirs: who wrote it and when, what the series costs, where it stands on the tablets.
  v_ours  CONSTANT text[] := ARRAY['price', 'asks', 'by', 'at', 'kept', 'pos', 'shown', 'placed', 'telling', 'rev', 'skus'];
BEGIN
  PERFORM public.lead_need(ARRAY['leads.create', 'leads.manage'], 'What the AI looks up needs Lead View · Create or Manage.');
  SELECT btrim(b.name) INTO v_name FROM public.lead_brands b WHERE b.id = p_brand AND b.deleted_at IS NULL;
  IF v_name IS NULL THEN
    RAISE EXCEPTION 'That brand is not in Lead View.' USING ERRCODE = 'P0002';
  END IF;
  v_list := CASE WHEN v_name ~* '^2990.?s$' THEN '2990' WHEN v_name ~* '^carress?$' THEN 'CAR' END;
  SELECT s.id INTO v_sub FROM public.mkt_subsidiaries s WHERE s.code = v_list;

  -- The version: everything the answer is made of, as small as it can be told apart by.
  v_v := md5(concat_ws('|', '2', v_today, v_name,
    (SELECT d.applied_at::text FROM public.erp_retail_deliveries d WHERE v_list = '2990' AND d.company_id = 2),
    (SELECT md5(string_agg(concat_ws(':', m.erp_id, m.model_code, m.name, m.category, m.active, m.removed_at IS NULL, m.allowed_options), ',' ORDER BY m.erp_id))
       FROM public.erp_product_models m WHERE v_list = '2990' AND m.erp_company_id = 2),
    (SELECT concat_ws(':', count(*), sum(s.rev), max(s.updated_at), max(s.deleted_at)) FROM public.mkt_product_stories s WHERE s.subsidiary_id = v_sub),
    (SELECT concat_ws(':', count(*), sum(s.rev), max(s.updated_at), max(s.deleted_at)) FROM public.mkt_product_series s WHERE s.subsidiary_id = v_sub),
    (SELECT string_agg(concat_ws(':', n.kind, n.warranty), ',' ORDER BY n.kind) FROM public.mkt_product_names n WHERE n.subsidiary_id = v_sub),
    -- A file of the Library's goes when it goes there.
    (SELECT md5(string_agg(public.mkt_product_lib(coalesce(s.photos, '[]'::jsonb) || coalesce(s.homes, '[]'::jsonb))::text, ',' ORDER BY s.model_key)) FROM public.mkt_product_stories s
      WHERE s.subsidiary_id = v_sub AND s.deleted_at IS NULL AND (coalesce(s.photos, '[]'::jsonb) || coalesce(s.homes, '[]'::jsonb)) @? '$[*].lib'),
    (SELECT concat_ws(':', f.applied_at, f.reads_since) FROM public.pos_feed_state f WHERE v_list = '2990' AND f.feed = 'product-stories'),
    (SELECT concat_ws(':', count(*), max(c.updated_at), max(c.deleted_at)) FROM public.lead_info_cards c),
    (SELECT md5(string_agg(concat_ws(':', c.id, c.kind, c.label, c.deleted_at), ',' ORDER BY c.id)) FROM public.lead_info_cats c),
    (SELECT md5(string_agg(concat_ws(':', c.id, c.rev), ',' ORDER BY c.id)) FROM public.mkt_campaigns c WHERE c.subsidiary_id = v_sub AND c.for_customers AND c.deleted_at IS NULL),
    (SELECT concat_ws(':', count(*), max(a.confirmed_at)) FROM public.lead_ad_products a WHERE a.brand_id = p_brand)));
  IF p_known = v_v THEN
    RETURN jsonb_build_object('v', v_v, 'same', true);
  END IF;

  IF v_sub IS NOT NULL THEN
    v_rows := public.mkt_product_rows(v_sub, v_list, NULL, false);
    -- Told of: what is published, and a home Marketing uses, which waits for no Publish.
    SELECT array_agg(k.key) INTO v_keys
      FROM (SELECT r.v ->> 'key' AS key FROM jsonb_array_elements(v_rows) r(v) WHERE r.v -> 'live' = 'true'::jsonb
            UNION
            SELECT s.model_key FROM public.mkt_product_stories s WHERE s.subsidiary_id = v_sub AND s.deleted_at IS NULL AND s.homes_on AND coalesce(s.homes, '[]'::jsonb) @? '$[*] ? (@.ok == true)') k;
  END IF;

  RETURN jsonb_build_object(
    'v', v_v, 'brand', jsonb_build_object('id', p_brand, 'name', v_name), 'list', v_list, 'today', v_today,
    'at', jsonb_build_object(
      'prices', (SELECT d.applied_at FROM public.erp_retail_deliveries d WHERE v_list = '2990' AND d.company_id = 2),
      'products', CASE WHEN v_list = '2990' THEN (SELECT max(m.synced_at) FROM public.erp_product_models m WHERE m.erp_company_id = 2)
                       ELSE (SELECT max(s.updated_at) FROM public.mkt_product_stories s WHERE s.subsidiary_id = v_sub) END,
      'stories', (SELECT max(s.updated_at) FROM public.mkt_product_stories s WHERE s.subsidiary_id = v_sub),
      'info', (SELECT max(c.updated_at) FROM public.lead_info_cards c WHERE c.deleted_at IS NULL AND (coalesce(cardinality(c.brand_ids), 0) = 0 OR p_brand = ANY (c.brand_ids)))),
    'pos', CASE WHEN v_list = '2990' THEN (
      SELECT jsonb_build_object(
          -- Sold is on in Modular. One that is off stays on the list, to be said no longer sold.
          'models', coalesce((SELECT jsonb_agg(jsonb_build_object('id', m.erp_id, 'code', m.model_code, 'name', coalesce(nullif(btrim(m.name), ''), m.model_code), 'kind', m.category,
                                 'on', m.active AND m.removed_at IS NULL, 'o', jsonb_strip_nulls(jsonb_build_object(
                                   'sizes', m.allowed_options -> 'sizes', 'fabrics', m.allowed_options -> 'fabrics', 'compartments', m.allowed_options -> 'compartments', 'specials', m.allowed_options -> 'specials',
                                   'divan_heights', m.allowed_options -> 'divan_heights', 'mattress_thickness_cm', m.allowed_options -> 'mattress_thickness_cm',
                                   'arms_optional', m.allowed_options -> 'arms_optional', 'mixed_seat_sizes', m.allowed_options -> 'mixed_seat_sizes', 'sofa_accessories_needed', m.allowed_options -> 'sofa_accessories_needed'))) ORDER BY m.model_code, m.erp_id)
                                FROM public.erp_product_models m WHERE m.erp_company_id = 2 AND m.category IS DISTINCT FROM 'SERVICE'), '[]'::jsonb),
          'skus', coalesce((SELECT jsonb_agg(jsonb_build_object('c', r.item_code, 'm', r.model_erp_id, 'n', r.name, 's', r.size_label, 'l', r.level_prices) ORDER BY r.item_code)
                              FROM public.erp_retail_prices r WHERE r.company_id = 2 AND r.on_sale AND r.category <> 'SERVICE' AND r.level_prices <> '[]'::jsonb), '[]'::jsonb),
          'sets', coalesce((SELECT jsonb_agg(jsonb_build_object('id', c.combo_id, 'b', c.base_model, 'm', c.modules, 'f', c.effective_from, 'l', c.level_prices, 'o', c.pick_order, 'i', c.includes) ORDER BY c.base_model, c.pick_order)
                              FROM public.erp_retail_combos c WHERE c.company_id = 2), '[]'::jsonb),
          'fabrics', coalesce((SELECT jsonb_agg(f.v ORDER BY f.o) FROM jsonb_array_elements(d.fabrics) WITH ORDINALITY f(v, o) WHERE f.v -> 'active' = 'true'::jsonb), '[]'::jsonb),
          'addOns', coalesce(d.addons -> 'fabric', '[]'::jsonb) || coalesce(d.addons -> 'free', '[]'::jsonb), 'extras', coalesce(d.addons -> 'extras', '[]'::jsonb),
          -- What the salesperson gives as they see fit is theirs to speak of (free_item).
          'promotions', coalesce((SELECT jsonb_agg(p.v ORDER BY p.o) FROM jsonb_array_elements(d.promotions) WITH ORDINALITY p(v, o) WHERE p.v -> 'active' = 'true'::jsonb AND p.v ->> 'type' <> 'free_item'), '[]'::jsonb),
          'delivery', d.delivery, 'orderAddOns', d.order_add_ons)
        FROM public.erp_retail_deliveries d WHERE d.company_id = 2) END,
    'list_rows', CASE WHEN v_list = 'CAR' THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('key', r.v -> 'key', 'name', r.v -> 'name', 'code', r.v -> 'code', 'kind', r.v -> 'kind', 'on', r.v -> 'on') ORDER BY r.o), '[]'::jsonb)
                                                  FROM jsonb_array_elements(v_rows) WITH ORDINALITY r(v, o)) END,
    'docs', CASE WHEN v_keys IS NULL THEN '[]'::jsonb ELSE (SELECT coalesce(jsonb_agg(r.v - v_ours ORDER BY r.o), '[]'::jsonb) FROM jsonb_array_elements(public.mkt_product_rows(v_sub, v_list, v_keys, true)) WITH ORDINALITY r(v, o)) END,
    'series', coalesce((SELECT jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'text', s.description, 'feat', s.features) ORDER BY s.created_at, s.id) FROM public.mkt_product_series s WHERE s.subsidiary_id = v_sub AND s.deleted_at IS NULL), '[]'::jsonb),
    -- The campaigns Marketing opened to customers, on the days they run. What they give has its amounts in the POS, so it is not in the answer, nor is a trial one.
    'campaigns', coalesce((SELECT jsonb_agg(jsonb_build_object('name', c.name, 'kind', c.kind, 'theme', c.theme, 'products', c.products, 'from', c.starts_on, 'until', c.ends_on) ORDER BY c.starts_on, c.created_at)
                             FROM public.mkt_campaigns c WHERE c.subsidiary_id = v_sub AND c.for_customers AND c.deleted_at IS NULL AND v_today BETWEEN c.starts_on AND c.ends_on AND c.name !~* '^\s*test\M'), '[]'::jsonb),
    -- The ads somebody said what they are about, and no other.
    'ads', coalesce((SELECT jsonb_agg(jsonb_build_object('id', a.ad_id, 'name', a.name, 'kind', a.kind, 'products', a.products) ORDER BY a.confirmed_at DESC) FROM public.lead_ad_products a WHERE a.brand_id = p_brand), '[]'::jsonb),
    -- General info's showrooms and instalments alone: what other cards say of a price or an offer is older than the POS.
    'info', (WITH k AS (SELECT c.* FROM public.lead_info_cats c WHERE c.deleted_at IS NULL AND (c.kind = 'showroom' OR c.label ~* 'payment|instal'))
      SELECT jsonb_build_object(
        'cats', coalesce((SELECT jsonb_agg(jsonb_build_object('id', k.id, 'kind', k.kind, 'label', k.label) ORDER BY k.sort_order, k.created_at) FROM k), '[]'::jsonb),
        'cards', coalesce((SELECT jsonb_agg(jsonb_build_object('id', c.id, 'catId', c.cat_id, 'brandId', c.brand_id, 'brandIds', to_jsonb(c.brand_ids), 'name', c.name, 'code', c.code, 'status', c.status,
                                    'validFrom', c.valid_from, 'validUntil', c.valid_until, 'note', c.note, 'fields', c.fields) ORDER BY c.sort_order, c.created_at)
                             FROM public.lead_info_cards c JOIN k ON k.id = c.cat_id
                            WHERE c.deleted_at IS NULL AND c.status = 'on' AND (coalesce(cardinality(c.brand_ids), 0) = 0 OR p_brand = ANY (c.brand_ids))), '[]'::jsonb))));
END
$$;

COMMIT;

NOTIFY pgrst, 'reload schema';
