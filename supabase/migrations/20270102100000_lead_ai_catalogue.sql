-- 20270102100000_lead_ai_catalogue.sql
-- 2027-01-02 — What Lead View's AI Agent looks things up in (PR 3 of its plan; the owner: a customer asks for a product, a price, an offer or a showroom, and the AI answers only
-- what it has looked up). Nothing here changes anything: one function that reads.
--
--   lead_ai_catalogue(p_brand, p_known)   NEW   one brand's products with their prices, its published stories, its showrooms and instalments — whole, or, where `p_known` is the version it
--                                               answers today, the version alone ({"v": …, "same": true}): the app keeps what it read and asks each time whether it still stands
--   ingest_erp_retail_prices(jsonb)       ONE STATEMENT, from production's body (md5 b4782c014f60ce5e133e08020750e6b3, read 2027-01-02): a fabric add-on of 0 — "free for this product" — is
--                                               kept in `addons.free`, apart from the amounts 2990 Sales shows (contract §15.1)
--
-- Who may read it: Lead View · Create or Manage, and the app's own server. It says what a customer may be told and no more: no cost (there is none in these tables), no price of Marketing's
-- series, no name of who wrote a story. A customer's home comes with its town for the app to leave out, and only once Marketing pressed Use on it.
-- Each brand reads its own list alone: 2990s the 2990 POS, Carres its own, any other brand none yet. No table, no policy and no grant on a table is added.
-- Safe to run twice. PGlite: tests/member-sql/validate-lead-ai-catalogue.mjs.

BEGIN;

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
  v_v := md5(concat_ws('|', '1', v_today, v_name,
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
    (SELECT md5(string_agg(concat_ws(':', c.id, c.kind, c.label, c.deleted_at), ',' ORDER BY c.id)) FROM public.lead_info_cats c)));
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

COMMENT ON FUNCTION public.lead_ai_catalogue(uuid, text) IS 'What Lead View''s AI looks things up in, one brand''s alone. Read only. {v, same: true} where p_known still stands.';
REVOKE ALL ON FUNCTION public.lead_ai_catalogue(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lead_ai_catalogue(uuid, text) TO authenticated, service_role;

-- A fabric add-on of nothing ("free for this product") is an answer of its own: without it the usual amount would be charged. It is kept beside the amounts, where 2990 Sales does not look.
DO $do$
DECLARE
  v_body text := (SELECT replace(p.prosrc, E'\r', '') FROM pg_proc p WHERE p.oid = 'public.ingest_erp_retail_prices(jsonb)'::regprocedure);
  v_was  CONSTANT text := $a$                           WHERE retail_rm(f -> 'priceSen') IS NOT NULL), '[]'::jsonb)),
      v_fabrics, v_promotions,$a$;
  v_is   CONSTANT text := $a$                           WHERE retail_rm(f -> 'priceSen') IS NOT NULL), '[]'::jsonb),
      -- Free for one product, or with one piece: an amount of 0 takes the place of the usual (2027-01-02). 2990 Sales reads the two lists above.
      'free', coalesce((SELECT jsonb_agg(jsonb_build_object('on', f ->> 'on', 'ref', f ->> 'ref', 'tier', f ->> 'tier', 'price', 0) ORDER BY o)
                          FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_batch -> 'fabric') = 'array' THEN p_batch -> 'fabric' ELSE '[]'::jsonb END) WITH ORDINALITY AS x(f, o)
                         WHERE retail_fee(f -> 'priceSen') = 0 AND f ->> 'on' IN ('model', 'sofa with') AND coalesce(f ->> 'ref', '') <> ''), '[]'::jsonb)),
      v_fabrics, v_promotions,$a$;
BEGIN
  IF strpos(v_body, v_is) > 0 THEN
    RETURN;
  END IF;
  IF md5(v_body) <> 'b4782c014f60ce5e133e08020750e6b3' THEN
    RAISE EXCEPTION 'ingest_erp_retail_prices changed since this migration was written (%)', md5(v_body);
  END IF;
  IF (length(v_body) - length(replace(v_body, v_was, ''))) <> length(v_was) THEN
    RAISE EXCEPTION 'ingest_erp_retail_prices: the statement to change is not there once';
  END IF;
  EXECUTE format('CREATE OR REPLACE FUNCTION public.ingest_erp_retail_prices(p_batch jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS %L', replace(v_body, v_was, v_is));
END
$do$;

COMMIT;

NOTIFY pgrst, 'reload schema';
