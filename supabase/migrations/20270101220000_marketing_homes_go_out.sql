-- 20270101220000_marketing_homes_go_out.sql
-- 2027-01-01 — Marketing › Product: the homes a sofa stands in, put in use, go to the 2990 POS with what is known of them (Loo: "用现有的 homes 和 public copy 的路线送出去，不要另外开一条 …
-- 还没有 publish story 的产品：按了 Use 的实拍可以自己出现，不用等 story"). THIRD OF THREE, over 20270101210000. The contract, both sides: docs/pos-sync/contract.md.
--
--   a home told gains   facts         { layout, shape, seatSize, fabricCode, colour, leg, homeType, town, deliveredMonth, parts }: what is missing is not there
--                       photo.small   the public copy of its small picture, one of its own: it comes and goes with the large one
--                       — never `from`, nor anything of its delivery order
--   A PRODUCT TOLD BY ITS HOMES ALONE. Nothing of it is published, or its spec alone: its story is then { hero: null, items: [], sections: null, homesOn: true, homes }. It goes only to
--   a POS that says it can show one (`?homes=1`): one that does not would show a page with nothing on it. Said no more, such a product is `gone` with the next answer. Nothing else
--   of it goes along: no photo of its own, no word, no warranty.
--   pos_feed_state.homes                       NEW column: whether the POS said so last. The answer, the public copies and the page go by it
--   mkt_pos_homes(text)                        NEW   …and, until the switch, that the POS has no story of its own for it, which stays on its tablets
--   pos_products_asked(text,text[],boolean)    NEW   the question as the route puts it: notes that, and has pos_products_read answer. The service role's alone
--
-- By statements swapped in PRODUCTION's bodies (md5(prosrc) without its CRs, read 2027-01-01):
--   mkt_product_tablet(jsonb)            d3be53f8272ca31fab67c1fb81b1ce2f   all of the above
--   pos_products_read(text,text[])       22a120260661fe5376382c97a0c5cfd3   looks at every product with a home in use, too
--   mkt_product_copies(text,text[])      a36c9b8a5d2582121b49f78dccad204e   …so does the hourly job
--   pos_products_mirror(jsonb,jsonb)     e2953296020c13be008b7a7fcb18fc8f   homes alone are no story to the report and Performance
-- No row policy is made or changed. Until the POS asks with homes=1 every answer is what it was but for the two new fields of a home. Safe to run twice; the code of before goes on
-- working over it. PGlite: tests/member-sql/validate-marketing-homes-go-out.mjs, both halves together.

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

ALTER TABLE public.pos_feed_state ADD COLUMN IF NOT EXISTS homes boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.pos_feed_state.homes IS 'Whether the POS said, as it asked last, that it can show a product told by its homes alone (?homes=1, 2027-01-01). Its own switch: the portal has no second one.';

CREATE OR REPLACE FUNCTION public.mkt_pos_homes(p_key text)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN EXISTS (SELECT 1 FROM public.pos_feed_state s WHERE s.feed = 'product-stories' AND s.homes)
     AND (public.mkt_pos_reads() OR NOT EXISTS (SELECT 1 FROM public.pos_product_stories p WHERE p.model_erp_id = p_key));
END
$fn$;

-- ── What is told of a product ───────────────────────────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_product_tablet(jsonb)', $q$v_says boolean;$q$, $q$v_says  boolean;
  v_alone boolean;$q$);
-- The series of one told by its homes alone is said where somebody picked it here, as that of one with nothing published.
SELECT pg_temp.swap_check('public.mkt_product_tablet(jsonb)',
$q$IF NOT v_says AND NOT p_doc @> '{"placed": true}'::jsonb THEN
    RETURN NULL;
  END IF;
  IF NOT v_says OR p_doc @> '{"shown": {"by": "here"}}'::jsonb THEN$q$,
$q$-- The homes somebody put in use: with its story, or by themselves.
  v_homes := CASE WHEN p_doc @> '{"homesOn": true}'::jsonb THEN
    coalesce((SELECT jsonb_agg(e.v ORDER BY e.o) FROM jsonb_array_elements(p_doc -> 'homes') WITH ORDINALITY e(v, o) WHERE e.v @> '{"ok": true}'::jsonb), '[]'::jsonb) ELSE '[]'::jsonb END;
  v_alone := v_items IS NULL AND v_homes <> '[]'::jsonb AND public.mkt_pos_homes(v_key);
  IF NOT v_says AND NOT v_alone AND NOT p_doc @> '{"placed": true}'::jsonb THEN
    RETURN NULL;
  END IF;
  IF (CASE WHEN v_says THEN p_doc @> '{"shown": {"by": "here"}}'::jsonb ELSE p_doc @> '{"placed": true}'::jsonb END) THEN$q$);
SELECT pg_temp.swap_check('public.mkt_product_tablet(jsonb)',
$q$IF v_items IS NOT NULL THEN
    -- The homes whose owner agreed.
    v_homes := CASE WHEN p_doc @> '{"homesOn": true}'::jsonb THEN
      coalesce((SELECT jsonb_agg(e.v ORDER BY e.o) FROM jsonb_array_elements(p_doc -> 'homes') WITH ORDINALITY e(v, o) WHERE e.v @> '{"ok": true}'::jsonb), '[]'::jsonb) ELSE '[]'::jsonb END;$q$,
$q$IF v_alone THEN
    -- No word of it, none of its own photos.
    v_items := '[]'::jsonb;
    v_secs := NULL;
  END IF;
  IF v_items IS NOT NULL THEN$q$);
SELECT pg_temp.swap_check('public.mkt_product_tablet(jsonb)',
$q$WHERE p.v ->> 'mime' LIKE 'image/%'
     ORDER BY (p.v ->> 'id' IS NOT DISTINCT FROM p_doc ->> 'hero') DESC,$q$,
$q$WHERE p.v ->> 'mime' LIKE 'image/%' AND NOT v_alone
     ORDER BY (p.v ->> 'id' IS NOT DISTINCT FROM p_doc ->> 'hero') DESC,$q$);
SELECT pg_temp.swap_check('public.mkt_product_tablet(jsonb)',
$q$SELECT h.v, true FROM jsonb_array_elements(v_homes) h(v)) f(v, home)$q$,
$q$SELECT h.v, true FROM jsonb_array_elements(v_homes) h(v)
              UNION ALL
              -- …each with its small picture, a copy of its own: the one made with the large one, no other file.
              SELECT jsonb_build_object('id', (h.v ->> 'id') || '/small', 'path', h.v -> 'preview', 'mime', 'image/jpeg'), true FROM jsonb_array_elements(v_homes) h(v)
               WHERE h.v ->> 'preview' = replace(h.v ->> 'path', '/home.jpg', '/small.jpg')) f(v, home)$q$);
SELECT pg_temp.swap_check('public.mkt_product_tablet(jsonb)',
$q$'homes', coalesce((SELECT jsonb_agg(jsonb_build_object('id', h.v -> 'id', 'no', h.o, 'photo', v_media -> (h.v ->> 'id'), 'area', public.mkt_product_fit(h.v ->> 'area', 200),
                                   'lay', public.mkt_product_fit(h.v ->> 'lay', 200), 'say', public.mkt_product_fit(h.v ->> 'say', 1000), 'ok', true) ORDER BY h.o)$q$,
$q$'homes', coalesce((SELECT jsonb_agg(jsonb_build_object('id', h.v -> 'id', 'no', h.o,
                                   'photo', (v_media -> (h.v ->> 'id')) || CASE WHEN v_media ? ((h.v ->> 'id') || '/small') THEN jsonb_build_object('small', v_media #> ARRAY[(h.v ->> 'id') || '/small', 'key']) ELSE '{}'::jsonb END,
                                   'area', public.mkt_product_fit(h.v ->> 'area', 200), 'lay', public.mkt_product_fit(h.v ->> 'lay', 200), 'say', public.mkt_product_fit(h.v ->> 'say', 1000), 'ok', true)
                                   || CASE WHEN jsonb_typeof(h.v -> 'facts') = 'object' THEN jsonb_build_object('facts', (
                                        SELECT coalesce(jsonb_object_agg(f.key, CASE jsonb_typeof(f.value) WHEN 'string' THEN to_jsonb(public.mkt_product_fit(f.value #>> '{}', 120)) ELSE f.value END), '{}'::jsonb)
                                          FROM jsonb_each(h.v -> 'facts') f)) ELSE '{}'::jsonb END ORDER BY h.o)$q$);
SELECT pg_temp.swap_check('public.mkt_product_tablet(jsonb)',
$q$v_told := jsonb_build_object(
    'modelId', v_key,$q$,
$q$IF v_alone THEN
    -- Not one of them has its public copy yet: nothing is told.
    v_story := CASE WHEN v_story -> 'homes' <> '[]'::jsonb THEN v_story || '{"items": []}'::jsonb END;
  END IF;
  v_says := v_says OR v_story IS NOT NULL;
  v_told := jsonb_build_object(
    'modelId', v_key,$q$);

-- ── Which products are looked at ────────────────────────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.pos_products_read(text, text[])',
  $q$AND s.deleted_at IS NULL AND (s.published OR s.series_own)$q$,
  $q$AND s.deleted_at IS NULL AND (s.published OR s.series_own OR s.homes @> '[{"ok": true}]'::jsonb)$q$);
SELECT pg_temp.swap_check('public.mkt_product_copies(text, text[])',
  $q$AND s.deleted_at IS NULL AND s.published UNION SELECT$q$,
  $q$AND s.deleted_at IS NULL AND (s.published OR s.homes @> '[{"ok": true}]'::jsonb) UNION SELECT$q$);

-- Homes alone are no story: the report's list of products and Performance go on as they are.
SELECT pg_temp.swap_check('public.pos_products_mirror(jsonb, jsonb)',
  $q$AND jsonb_typeof(d -> 'story') <> 'object');$q$,
  $q$AND (jsonb_typeof(d -> 'story') <> 'object' OR d #> '{story,items}' = '[]'::jsonb));$q$);
SELECT pg_temp.swap_check('public.pos_products_mirror(jsonb, jsonb)',
  $q$FROM jsonb_array_elements(p_products) d WHERE jsonb_typeof(d -> 'story') = 'object'$q$,
  $q$FROM jsonb_array_elements(p_products) d WHERE jsonb_typeof(d -> 'story') = 'object' AND d #> '{story,items}' <> '[]'::jsonb$q$);

-- ── The POS asks ────────────────────────────────────────────────────────────────────────────────────────────────────

-- `p_homes`: it can show a product told by its homes alone. What it says is kept, and all of it looked through again when that changes. A look by hand names no version: it
-- takes nothing away.
CREATE OR REPLACE FUNCTION public.pos_products_asked(p_have text, p_not text[], p_homes boolean)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  UPDATE public.pos_feed_state s SET homes = coalesce(p_homes, false), looked_at = NULL
   WHERE s.feed = 'product-stories' AND s.homes IS DISTINCT FROM coalesce(p_homes, false) AND (p_homes OR p_have IS NOT NULL);
  RETURN public.pos_products_read(p_have, p_not);
END
$fn$;

REVOKE ALL ON FUNCTION public.mkt_pos_homes(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.pos_products_asked(text, text[], boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_pos_homes(text), public.pos_products_asked(text, text[], boolean) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
