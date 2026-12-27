-- 20261227235000_marketing_campaign_picks.sql
-- 2026-12-27 — Marketing View v2, round 2: what a campaign picks from. The user, of his live test (point 14): "Campaign：Carres 的
-- 24 个 product 选不到；+ Task 会列别家公司的 task".
--
--   mkt_campaign_kit    its products are the Product page's own (mkt_product_rows), of every company that has some there: Carres's,
--                       typed on that page, were in no list of a campaign's. HOUZS Century, which has no such page, keeps the
--                       ERP's models. One off sale is there too — a launch, a clearance — and says so (`off`); a photo in the
--                       portal's own bucket comes as `face`, one at the POS's public address as `pic`.
--                       `code`: a product's, where that says more than its name — one types it in the name's place.
--                       `known`: every company there is, beside `subs`, those a new campaign is offered for
--                       (20261227234500 leaves CMI and Ohana out of these): one made for a task is that task's company's.
--   mkt_campaign_link   only a task of the campaign's own company is linked to it, whoever asks: its page, New Task, New Campaign
--                       for a task, minutes. One linked across companies before stays as it is; taken off, its Undo puts it back
--                       (within the hour, by what the task's trail says).
--
-- Two live functions change, one statement swapped in each of PRODUCTION's bodies; md5(prosrc) without its CRs, by the migrations
-- (production was down as this was written: compare before applying):
--   mkt_campaign_kit(uuid)                        eb48e93fda0e78ba62bdfa5532ffedb9 -> 93446f4a6c0bb15dfddfdde388f3b4c3   (20261227050000's)
--   mkt_campaign_link(uuid, text, uuid, boolean)  a379fef9e1028534b6124576462c115c -> ca037ab018d0d76377ba75d42ab9e54e   (the same, with 20261227060000's swap)
-- 20261227234500 swaps another statement of mkt_campaign_kit's: any order (after it, neither md5 is the one here).
-- It needs 20261227110000 (the Product page). No table, no new function, no grant. The app that runs now reads both as before.
-- Safe to run twice. PGlite: tests/member-sql/validate-marketing-campaign-picks.mjs.

BEGIN;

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
  v_pat := regexp_replace(regexp_replace(p_old, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g'), '\s+', '\\s+', 'g');
  SELECT count(*) INTO v_n FROM regexp_matches(v_src, v_pat, 'g');
  IF v_n <> 1 THEN
    RAISE EXCEPTION '%: its statement is there % times, not once — production changed since this migration was written', p_sig, v_n;
  END IF;
  v_found := (regexp_match(v_src, '(' || v_pat || ')'))[1];
  EXECUTE replace(pg_get_functiondef(p_sig), v_found, p_new);
END
$fn$;

-- ── Its products ────────────────────────────────────────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_campaign_kit(uuid)',
$q$'models', coalesce((
      SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('sub', s.id, 'id', 'model:' || m.erp_id, 'name', coalesce(nullif(btrim(m.name), ''), m.model_code),
                         'kind', m.category, 'brand', nullif(btrim(m.branding), ''), 'pic', p.at))
                       ORDER BY s.sort_order, s.name, lower(coalesce(nullif(btrim(m.name), ''), m.model_code)), m.erp_id)
        FROM public.mkt_subsidiaries s
        JOIN public.erp_product_models m ON m.erp_company_id = CASE s.code WHEN '2990' THEN 2 WHEN 'HC' THEN 1 END
        -- The first picture of its product story, at the POS's own public address.
        LEFT JOIN LATERAL (
          SELECT t.media_base || '/' || regexp_replace(i.m ->> 'key', '^.*/', '') AS at
            FROM public.pos_product_stories t
           CROSS JOIN LATERAL (SELECT t.content -> 'hero' AS m, 0 AS n
                               UNION ALL
                               SELECT e -> 'm', o::integer FROM jsonb_array_elements(CASE WHEN jsonb_typeof(t.content -> 'items') = 'array' THEN t.content -> 'items' ELSE '[]'::jsonb END)
                                                                 WITH ORDINALITY AS a(e, o)) i
           WHERE t.model_erp_id = m.erp_id::text AND t.media_base LIKE 'https://%' AND i.m ->> 'kind' = 'image' AND coalesce(i.m ->> 'key', '') <> ''
           ORDER BY i.n LIMIT 1) p ON true
       WHERE s.active AND (p_sub IS NULL OR s.id = p_sub) AND m.active AND m.removed_at IS NULL AND m.category IS DISTINCT FROM 'SERVICE'), '[]'::jsonb),$q$,
$q$-- Every company there is, offered for something new or not: a campaign made for a task is that task's company's.
    'known', coalesce((SELECT jsonb_agg(jsonb_build_object('id', n.id, 'code', n.code, 'name', n.name) ORDER BY n.sort_order, n.name) FROM public.mkt_subsidiaries n WHERE n.active), '[]'::jsonb),
    'models', coalesce((
      SELECT jsonb_agg(jsonb_strip_nulls(x.good) ORDER BY x.sort_order, x.co, lower(x.good ->> 'name'), x.good ->> 'id')
        FROM (
          -- As the Product page has them, of whichever company it holds some: on sale or off, by their series and code too.
          SELECT s.sort_order, s.name AS co,
                 jsonb_build_object('sub', s.id, 'id', 'model:' || (r.v ->> 'key'), 'name', r.v ->> 'name', 'code', r.v ->> 'code', 'kind', r.v ->> 'kind',
                   'brand', nullif(concat_ws(' ', e.name, r.v ->> 'code'), ''), 'off', CASE WHEN r.v -> 'on' = 'false'::jsonb THEN true END,
                   'pic', r.v -> 'face' ->> 'url', 'face', coalesce(r.v -> 'face' ->> 'preview', r.v -> 'face' ->> 'path')) AS good
            FROM public.mkt_subsidiaries s
           CROSS JOIN LATERAL jsonb_array_elements(public.mkt_product_rows(s.id, s.code)) AS r(v)
            LEFT JOIN public.mkt_product_series e ON e.id::text = r.v ->> 'series'
           WHERE s.active AND (p_sub IS NULL OR s.id = p_sub)
          UNION ALL
          -- HOUZS Century has no page of products: the ERP's models on sale.
          SELECT s.sort_order, s.name,
                 jsonb_build_object('sub', s.id, 'id', 'model:' || m.erp_id, 'name', coalesce(nullif(btrim(m.name), ''), m.model_code),
                   'code', CASE WHEN lower(m.model_code) <> lower(coalesce(nullif(btrim(m.name), ''), m.model_code)) THEN m.model_code END, 'kind', m.category, 'brand', nullif(btrim(m.branding), ''))
            FROM public.mkt_subsidiaries s
            JOIN public.erp_product_models m ON m.erp_company_id = 1
           WHERE s.code = 'HC' AND s.active AND (p_sub IS NULL OR s.id = p_sub) AND m.active AND m.removed_at IS NULL AND m.category IS DISTINCT FROM 'SERVICE') x), '[]'::jsonb),$q$);

COMMENT ON FUNCTION public.mkt_campaign_kit(uuid) IS 'What a campaign is made with: the companies, the holidays, the products of the Product page (2990''s, Carres''s, whichever has some) and HOUZS Century''s models by name and kind, and the names typed on campaigns before. No cost and no price.';

-- ── Its tasks ───────────────────────────────────────────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_campaign_link(uuid, text, uuid, boolean)',
$q$IF NOT EXISTS (SELECT 1 FROM public.mkt_projects p WHERE p.id = p_id AND p.deleted_at IS NULL) THEN
      RAISE EXCEPTION 'That task is not there any more.' USING ERRCODE = 'P0002';
    END IF;$q$,
$q$IF NOT EXISTS (SELECT 1 FROM public.mkt_projects p WHERE p.id = p_id AND p.deleted_at IS NULL) THEN
      RAISE EXCEPTION 'That task is not there any more.' USING ERRCODE = 'P0002';
    END IF;
    -- Its own company's alone (2026-12-27). One that was linked across companies before stays; just taken off, Undo puts it back.
    IF coalesce(p_on, false) AND EXISTS (SELECT 1 FROM public.mkt_projects p WHERE p.id = p_id AND p.subsidiary_id <> v_c.subsidiary_id)
       AND NOT EXISTS (SELECT 1 FROM public.mkt_campaign_links l WHERE l.campaign_id = v_c.id AND l.project_id = p_id)
       AND NOT EXISTS (SELECT 1 FROM public.mkt_events e WHERE e.project_id = p_id AND e.at > now() - interval '1 hour'
                          AND e.action = 'campaign unlinked' AND e.data ->> 'campaign' = v_c.id::text) THEN
      RAISE EXCEPTION '%', 'Only a task of ' || (SELECT s.name FROM public.mkt_subsidiaries s WHERE s.id = v_c.subsidiary_id) || ' goes with this campaign.' USING ERRCODE = '22023';
    END IF;$q$);

NOTIFY pgrst, 'reload schema';

COMMIT;
