-- 20261227110000_marketing_product_stories.sql
-- 2026-12-27 — Marketing View v2, Product (docs/design_handoff_marketing_view_v2/notes/15, 19, 20 question 2).
--
-- What Marketing says of each product: its story, its spec, its photos, the homes it stands in, and the series it belongs to
-- (Loo, 25 Dec 2026: "主要的东西呢是帮他 set 他的 product spec 跟 product story"). For the people who write and for an AI
-- that reads: every fact is a field of its own.
--
--   mkt_product_series    a series of a company: its name, what it is, how it feels and sounds, what sets it apart, its price
--   mkt_product_stories   one product's page: series, story, spec, photos, homes, published or not
--   mkt_product_names     the names an item of a story is offered, by company and kind of product
--
-- STEP 1 OF THREE. The 2990 POS stays the master of what stands on its tablets: nothing here is sent to it, and its feed
-- (pos_product_stories, once a minute) is read, never changed. A product nobody wrote on here shows the POS's story as it is
-- and as it changes; the first word of its story written here copies it (`written`), and from then on this one stands, whatever
-- the feed brings. The POS's picked again: the one written here is set aside (`kept`) and comes back when it is picked. What
-- nobody said here goes on following the POS: its series, what it costs, the yes of a home that came from there.
--
-- Published means that Marketing and its AI connector may tell it, and is this page's own switch (`published`). While nothing is
-- written here it is as the POS has it: a story it tells is published. From the first word on the switch stays where its writer
-- saw it, until somebody presses it: the feed never publishes what is written here, a spec alone never shuts the POS's story out.
--
-- The list is not kept twice: 2990's products are the ERP's models (erp_product_models, company 2 — delivery and disposal left
-- out), on in the POS while the model is active and one of its SKUs is on sale. Carres has no feed: its products are rows typed
-- here, begun with the models its showroom's visit log names (lead_visits, read 2026-12-27).
--
-- For everybody in Marketing: mkt_product_list, mkt_product (View); mkt_product_save, mkt_product_put, mkt_product_drop,
-- mkt_product_series_save, mkt_product_series_drop, mkt_product_name (Edit). A product is saved by the parts that changed, on
-- the version it was read (PT409). No cost and no margin is read anywhere here; a price is its series' own.
--
-- Two live functions change, by one statement each swapped in PRODUCTION's body (read 2026-12-27, md5(prosrc) without its CRs;
-- both with the Library's 20261227090000, which has to be there; Home and the Minutes swap statements of their own in them, in
-- whatever order they come):
--   mkt_lib_unfiled(text)   abf5920c259edea36c12a4d8632e1aee   a product's photo is filed: its sender cannot take it back
--   mkt_lib_uses(uuid[])    9fa35b08c3685536cf94db62007214cb   a product uses a file of the Library: it says so, and keeps it
-- Safe to run twice. PGlite: tests/member-sql/validate-marketing-product-stories.mjs.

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

-- ── The tables ──────────────────────────────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.mkt_product_series (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subsidiary_id uuid NOT NULL REFERENCES public.mkt_subsidiaries(id),
  -- The 2990 POS's number of it (1 Signature, 2 Beyond, 3 Atelier); none for one made here.
  pos_no        smallint CHECK (pos_no BETWEEN 1 AND 99),
  name          text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80 AND length(name) <= 80),
  description   text NOT NULL DEFAULT '' CHECK (length(description) <= 5000),
  tone          text NOT NULL DEFAULT '' CHECK (length(tone) <= 2000),
  features      text NOT NULL DEFAULT '' CHECK (length(features) <= 2000),
  -- What each of its products costs a customer, or the least one does: typed here. NULL: as the POS asks it (`pos_price`: as it
  -- asked when its series were read — its feed tells a price with each story, and that one stands before it).
  price         numeric(15,2) CHECK (price > 0),
  pos_price     numeric(15,2) CHECK (pos_price > 0),
  price_from    boolean NOT NULL DEFAULT false,
  shade         smallint NOT NULL DEFAULT 0,
  rev           integer NOT NULL DEFAULT 1,
  created_by    uuid REFERENCES public.users(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_by    uuid REFERENCES public.users(id),
  by_name       text,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz,
  deleted_by    uuid REFERENCES public.users(id),
  UNIQUE (subsidiary_id, pos_no)
);
COMMENT ON TABLE public.mkt_product_series IS 'A company''s series of products: name, description, tone, features, and the price each of its products has (2026-12-27).';

CREATE TABLE IF NOT EXISTS public.mkt_product_stories (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subsidiary_id uuid NOT NULL REFERENCES public.mkt_subsidiaries(id),
  -- Which product: the ERP's model id, or an id of its own for one typed here.
  model_key     text NOT NULL CHECK (model_key ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  -- Typed here (a company without a feed): its name, its kind and whether it is on sale are this row's own. Of the ERP's, the
  -- name is as it was when somebody wrote last, for the history.
  typed         boolean NOT NULL DEFAULT false,
  name          text NOT NULL DEFAULT '' CHECK (length(name) <= 200),
  kind          text CHECK (kind ~ '^[A-Z_]{2,40}$'),
  on_sale       boolean NOT NULL DEFAULT true,
  series_id     uuid REFERENCES public.mkt_product_series(id),
  -- Its series was picked here, another than the POS's. Else it goes with the story: the POS's, as it moves there.
  series_own    boolean NOT NULL DEFAULT false,
  -- This design's own price, typed here, where its series says "from". NULL: what the POS asks for it.
  price         numeric(15,2) CHECK (price >= 0),
  -- Its story is written here; until then the POS's is shown, as it comes in. `telling`: which of those written here it is.
  written       boolean NOT NULL DEFAULT false,
  telling       uuid NOT NULL DEFAULT gen_random_uuid(),
  pos_seen      text,
  story         jsonb NOT NULL DEFAULT '{"items": [], "secs": null}'::jsonb CHECK (jsonb_typeof(story) = 'object'),
  spec          jsonb NOT NULL DEFAULT '{"rows": null, "off": []}'::jsonb CHECK (jsonb_typeof(spec) = 'object'),
  photos        jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(photos) = 'array'),
  hero          text,
  homes         jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(homes) = 'array'),
  homes_on      boolean NOT NULL DEFAULT true,
  -- Photos taken off within the hour: Undo finds them, then their bytes go.
  gone          jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(gone) = 'array'),
  -- Stories written here that another one took the place of: the newest first, ten at most.
  kept          jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(kept) = 'array'),
  -- Its switch, for all that is written here, story and spec. NULL: nothing is, or nobody pressed it yet — as the POS has it.
  published     boolean,
  published_at  timestamptz,
  published_by  uuid REFERENCES public.users(id),
  rev           integer NOT NULL DEFAULT 1,
  created_by    uuid REFERENCES public.users(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_by    uuid REFERENCES public.users(id),
  by_name       text,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz,
  deleted_by    uuid REFERENCES public.users(id),
  CHECK (NOT typed OR (length(btrim(name)) >= 1 AND kind IS NOT NULL)),
  UNIQUE (subsidiary_id, model_key)
);
CREATE INDEX IF NOT EXISTS mkt_product_stories_series ON public.mkt_product_stories (series_id) WHERE series_id IS NOT NULL;
COMMENT ON TABLE public.mkt_product_stories IS 'What Marketing says of one product: its series, story, spec, photos and customers'' homes, published or not (2026-12-27).';
COMMENT ON COLUMN public.mkt_product_stories.story IS '{ items: [{ id, name, h, t, f, two, b1, b2, m, p1 }], secs: null (arranged by itself) | [{ id, lay, tint, hide, own, h, t, m }] }: h = heading, t = short text, f = read more, m / p1 = photo ids, b1 / b2 = the names of its two positions.';
COMMENT ON COLUMN public.mkt_product_stories.spec IS '{ rows: null (nothing written) | [{ id, name, v }], off: [the facts of SKU Master customers do not see] }.';
COMMENT ON COLUMN public.mkt_product_stories.photos IS '[{ id, path, preview, name, size, mime, by, at } | { id, lib } | { id, pos, url, mime }]: its own (bucket marketing, product/), the Library''s, the POS''s at its public address.';
COMMENT ON COLUMN public.mkt_product_stories.homes IS 'As photos, with { area, lay, say, ok }: ok = the customer agreed. Without a yes no customer and no AI ever sees it. One of the POS''s is agreed only while its feed has it.';
COMMENT ON COLUMN public.mkt_product_stories.kept IS '[{ id, at, by, story, photos, hero, homes, homesOn, seen }]: stories written here and set aside, the newest first; picked again by their id (telling).';

CREATE TABLE IF NOT EXISTS public.mkt_product_names (
  subsidiary_id uuid NOT NULL REFERENCES public.mkt_subsidiaries(id),
  kind          text NOT NULL CHECK (kind ~ '^[A-Z_]{2,40}$'),
  groups        jsonb NOT NULL CHECK (jsonb_typeof(groups) = 'array'),
  updated_by    uuid REFERENCES public.users(id),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (subsidiary_id, kind)
);
COMMENT ON TABLE public.mkt_product_names IS 'The names a story''s item is offered, by company and kind of product: [{ name, items: [text] }] (2026-12-27).';

ALTER TABLE public.mkt_product_series ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mkt_product_stories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mkt_product_names ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mkt_product_series, public.mkt_product_stories, public.mkt_product_names FROM PUBLIC, anon, authenticated;

SELECT public.audit_register('mkt_product_series', 'Marketing product series', 'Marketing', '{marketing}', 'all', p_keys => '{id}', p_labels => '{name}',
  p_ignore => '{rev,updated_at,updated_by,by_name}', p_diff => true);
-- Published, its series, its price, its name: a record each. Its words and photos are saved as they are typed, so not every letter.
SELECT public.audit_register('mkt_product_stories', 'Marketing product stories', 'Marketing', '{marketing}', 'all', p_keys => '{id}', p_labels => '{name}',
  p_ignore => '{rev,updated_at,updated_by,by_name,series_own,telling}', p_omit => '{story,spec,photos,homes,gone,kept,pos_seen}', p_diff => true);
SELECT public.audit_register('mkt_product_names', 'Marketing product item names', 'Marketing', '{marketing}', 'all', p_keys => '{subsidiary_id,kind}', p_labels => '{kind}',
  p_ignore => '{updated_at,updated_by}', p_diff => true);

-- ── What it starts with ─────────────────────────────────────────────────────────────────────────────────────────────

-- 2990's three series, in the POS's own words (its series, read 2026-12-27) — the owner's, word for word.
INSERT INTO public.mkt_product_series (subsidiary_id, pos_no, name, description, pos_price, price_from)
SELECT s.id, v.no, v.name, v.words, v.price, v.price_from
  FROM public.mkt_subsidiaries s
 CROSS JOIN (VALUES
    (1::smallint, '2990’s Signature', 2990::numeric, false,
$w$2990’s Signature is the collection that carries our name. It brings together the designs that define how we make furniture: timeless in design, made for everyday living, and built to the same 2990’s standard in materials, workmanship and warranty.

Across the collection, from one piece to the next, the price stays the same: RM2,990. One clear price, so your attention can stay where it belongs: on finding the piece that suits your home.$w$),
    (2::smallint, '2990’s Beyond', 3990::numeric, false,
$w$2990’s Beyond is a collection of designs that take one idea further; Be it a material chosen for the way it feels, a structure to showcase your sense of style or a function built around the way you live.

Every piece comes with a distinct feature, so you know exactly where its character lies. Made to the same 2990’s standard, the collection is priced at RM3,990, reflecting what it takes to bring each of these details to life.$w$),
    (3::smallint, '2990’s Atelier', 4990::numeric, true,
$w$/əˈtɛlieɪ/ — the private studio where a design is first imagined, then shaped by hand.
The Atelier is our most considered work. Each piece begins with a point of view, and carries the story of where it came from and what brought it into being.

Every design is released in an edition of 99. Each piece is individually numbered and signed, and bears the quiet, unrepeatable marks of its making — no two exactly alike. From RM4,990. Each price set for one design alone, in honour of the time and care it was given.$w$)
  ) v(no, name, price, price_from, words)
 WHERE s.code = '2990'
ON CONFLICT (subsidiary_id, pos_no) DO NOTHING;

-- Carres's products: the models its showroom's visit log names, two of them off sale in the handoff's own list (DSL8019,
-- AM9038 Modulo). The rest are added on the page.
INSERT INTO public.mkt_product_stories (subsidiary_id, model_key, typed, name, kind, on_sale, written)
SELECT s.id, md5('mkt_product:CAR:' || v.name)::uuid::text, true, v.name, v.kind, v.name NOT IN ('DSL 8019', 'AM 9038'), true
  FROM public.mkt_subsidiaries s
 CROSS JOIN (VALUES ('B1201F', 'MATTRESS'), ('B1201S', 'MATTRESS'), ('Forte', 'MATTRESS'), ('H1401F', 'MATTRESS'), ('H1401S', 'MATTRESS'), ('L1201F', 'MATTRESS'),
                    ('L1201S', 'MATTRESS'), ('M1401F', 'MATTRESS'), ('M1401S', 'MATTRESS'), ('N1001F', 'MATTRESS'), ('N1001S', 'MATTRESS'), ('S1601F', 'MATTRESS'),
                    ('S1601S', 'MATTRESS'), ('Sonic', 'MATTRESS'), ('AM 9015', 'SOFA'), ('AM 9023', 'SOFA'), ('AM 9038', 'SOFA'), ('AM 9055', 'SOFA'), ('Discovery', 'SOFA'),
                    ('DSL 8019', 'SOFA'), ('DSL 8022', 'SOFA'), ('TH 5090', 'SOFA'), ('TH 5117A', 'SOFA')) v(name, kind)
 WHERE s.code = 'CAR'
ON CONFLICT (subsidiary_id, model_key) DO NOTHING;

-- The names an item is offered, for each kind of product: the handoff's own lists, shorter than the POS's.
INSERT INTO public.mkt_product_names (subsidiary_id, kind, groups)
SELECT s.id, v.kind, ('[{"name": "Introduction", "items": ["About", "Featured", "Background"]}, ' || v.rest || ']')::jsonb
  FROM public.mkt_subsidiaries s
 CROSS JOIN (VALUES
    ('SOFA', '{"name": "Movement", "items": ["Push back", "Recliner", "Incliner", "Headrest", "Footrest"]}, {"name": "Comfort", "items": ["Seat", "Backrest", "Armrest"]}'),
    ('MATTRESS', '{"name": "Feel and support", "items": ["Feel", "Springs", "Foam", "Edge support"]}, {"name": "Material", "items": ["Material", "Cover"]}'),
    ('BEDFRAME', '{"name": "Design", "items": ["Headboard", "Colour", "Legs"]}, {"name": "Material and build", "items": ["Material", "Frame", "Storage"]}'),
    ('DINING', '{"name": "Table", "items": ["Table top", "Table legs"]}, {"name": "Chairs", "items": ["Chairs", "Seat", "Backrest"]}'),
    ('ACCESSORY', '{"name": "Design", "items": ["Colour", "Shape"]}, {"name": "Material", "items": ["Material"]}'),
    ('FABRIC_ACCESSORY', '{"name": "Comfort", "items": ["Headrest", "Armrest", "Cushion"]}, {"name": "Material", "items": ["Material", "Colour"]}')
  ) v(kind, rest)
 WHERE s.code IN ('2990', 'CAR')
ON CONFLICT (subsidiary_id, kind) DO NOTHING;

-- ── Its photos: sent under product/, read by Marketing, filed once a product names them ─────────────────────────────

DROP POLICY IF EXISTS mkt_product_files_upload ON public.file_objects;
CREATE POLICY mkt_product_files_upload ON public.file_objects FOR INSERT TO authenticated
  WITH CHECK ((bucket_id = 'marketing'::text) AND ((storage.foldername(name))[1] = 'product'::text)
    AND (SELECT public.has_any_action(ARRAY['marketing.edit'::text])));

-- Every photo and home of the stories set aside.
CREATE OR REPLACE FUNCTION public.mkt_product_aside(p_kept jsonb)
RETURNS jsonb
LANGUAGE sql IMMUTABLE
SET search_path = public
AS $fn$
  SELECT jsonb_path_query_array(p_kept, '$[*].photos[*]') || jsonb_path_query_array(p_kept, '$[*].homes[*]')
$fn$;

SELECT pg_temp.swap_check('public.mkt_lib_unfiled(text)',
$q$NOT EXISTS (SELECT 1 FROM public.mkt_subtasks t$q$,
$q$NOT EXISTS (SELECT 1 FROM public.mkt_product_stories ps CROSS JOIN LATERAL jsonb_array_elements(ps.photos || ps.homes || ps.gone || public.mkt_product_aside(ps.kept)) pf
                      WHERE p_name IN (pf ->> 'path', pf ->> 'preview'))
     AND NOT EXISTS (SELECT 1 FROM public.mkt_subtasks t$q$);

-- A product uses what stands among its photos and homes: "Product 2990", the ERP's model, its name — still, while it stands
-- there now; not any more, where only a story set aside has it.
SELECT pg_temp.swap_check('public.mkt_lib_uses(uuid[])',
$q$SELECT DISTINCT x.f, p.id, p.track_id, p.title, p.status NOT IN ('done', 'cancelled')$q$,
$q$SELECT (e.v ->> 'lib')::uuid, ps.model_key::uuid, 'Product ' || ss.code, ps.name, bool_or(e.now)
    FROM public.mkt_product_stories ps
    JOIN public.mkt_subsidiaries ss ON ss.id = ps.subsidiary_id
   CROSS JOIN LATERAL (SELECT a.v, true AS now FROM jsonb_array_elements(ps.photos || ps.homes) a(v)
                       UNION ALL SELECT a.v, false FROM jsonb_array_elements(public.mkt_product_aside(ps.kept)) a(v)) e
   WHERE ps.deleted_at IS NULL AND e.v ->> 'lib' = ANY (p_ids::text[])
   GROUP BY 1, 2, 3, 4
  UNION ALL
  SELECT DISTINCT x.f, p.id, p.track_id, p.title, p.status NOT IN ('done', 'cancelled')$q$);

-- ── Helpers (nobody's to call) ──────────────────────────────────────────────────────────────────────────────────────

-- A name as anybody writes it: "AM-9015", "am 9015" and "AM9015" are one. Letters of any language count.
CREATE OR REPLACE FUNCTION public.mkt_product_word(p_name text)
RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = public
AS $fn$
  SELECT regexp_replace(lower(coalesce(p_name, '')), '[\u0001-\u002f\u003a-\u0060\u007b-\u00bf\u2010-\u2027]+', '', 'g')
$fn$;

-- The companies with a page of products: 2990, whose list comes by itself, and Carres, whose list is kept here.
CREATE OR REPLACE FUNCTION public.mkt_product_brand(p_brand text)
RETURNS public.mkt_subsidiaries
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_sub public.mkt_subsidiaries;
BEGIN
  SELECT * INTO v_sub FROM public.mkt_subsidiaries s WHERE s.code = upper(btrim(coalesce(p_brand, ''))) AND s.code IN ('2990', 'CAR');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pick 2990 or Carres.' USING ERRCODE = '22023';
  END IF;
  RETURN v_sub;
END
$fn$;

-- The POS's stories as this page keeps one — read, never changed. `seen` says which telling it is: what was written on top of
-- another one is refused.
CREATE OR REPLACE FUNCTION public.mkt_product_pos(p_keys text[] DEFAULT NULL)
RETURNS TABLE (key text, seen text, at timestamptz, series smallint, price numeric, items jsonb, photos jsonb, hero text, homes jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
#variable_conflict use_column
BEGIN
  RETURN QUERY
  WITH t AS (
    SELECT DISTINCT ON (s.model_erp_id) s.model_erp_id AS k, s.content AS c, CASE WHEN s.media_base LIKE 'https://%' THEN s.media_base END AS base, s.series AS ser, s.price AS rm,
           coalesce(s.story_updated_at, s.updated_at) AS told_at, md5(s.content::text || '|' || coalesce(s.series::text, '') || '|' || coalesce(s.price::text, '')) AS sum
      FROM public.pos_product_stories s
     WHERE p_keys IS NULL OR s.model_erp_id = ANY (p_keys)
     ORDER BY s.model_erp_id, s.story_updated_at DESC NULLS LAST, s.story_id
  ), i AS (
    -- An item is known by its name: one put before it there is not taken for it.
    SELECT t.k, a.o::integer AS n, a.e, 'pos-' || left(md5(lower(btrim(coalesce(a.e ->> 'name', '')))), 10) || '-' || row_number() OVER (PARTITION BY t.k, lower(btrim(coalesce(a.e ->> 'name', ''))) ORDER BY a.o) AS id
      FROM t CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(t.c -> 'items') = 'array' THEN t.c -> 'items' ELSE '[]'::jsonb END) WITH ORDINALITY a(e, o)
  ), h AS (
    SELECT t.k, a.o::integer AS n, a.e
      FROM t CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(t.c -> 'homes') = 'array' THEN t.c -> 'homes' ELSE '[]'::jsonb END) WITH ORDINALITY a(e, o)
  ), f AS (
    -- Every file it shows, once, in the order it shows them; its id is the POS's own.
    SELECT x.k, x.id, min(x.n) AS n,
           jsonb_build_object('id', x.id, 'pos', min(x.file), 'url', min(x.base) || '/' || min(regexp_replace(x.file, '^.*/', '')),
             'mime', CASE min(substring(x.file FROM '[^.]+$')) WHEN 'jpg' THEN 'image/jpeg' WHEN 'png' THEN 'image/png' WHEN 'webp' THEN 'image/webp'
                       WHEN 'mp4' THEN 'video/mp4' WHEN 'mov' THEN 'video/quicktime' ELSE 'video/webm' END) AS photo
      FROM (SELECT m.k, m.n, m.home, m.file, substring(m.file FROM '^product-stories/([0-9a-f-]{36})\.(?:jpg|png|webp|mp4|mov|webm)$') AS id, t.base
              FROM (SELECT t.k, 0 AS n, false AS home, t.c -> 'hero' ->> 'key' AS file FROM t
                    UNION ALL SELECT i.k, i.n * 2, false, i.e -> 'm' ->> 'key' FROM i
                    UNION ALL SELECT i.k, i.n * 2 + 1, false, i.e -> 'p1' ->> 'key' FROM i
                    UNION ALL SELECT h.k, h.n, true, h.e -> 'photo' ->> 'key' FROM h) m
              JOIN t ON t.k = m.k AND t.base IS NOT NULL) x
     WHERE x.id IS NOT NULL
     GROUP BY x.k, x.id, x.home
  )
  SELECT t.k, t.sum, t.told_at, t.ser, t.rm,
         coalesce((SELECT jsonb_agg(jsonb_build_object(
                            'id', i.id, 'name', left(coalesce(i.e ->> 'name', ''), 200), 'h', left(coalesce(i.e ->> 'h', ''), 200), 't', left(coalesce(i.e ->> 't', ''), 20000),
                            'f', left(coalesce(i.e ->> 'f', ''), 20000), 'b1', left(coalesce(i.e ->> 'b1', ''), 60), 'b2', left(coalesce(i.e ->> 'b2', ''), 60),
                            'two', coalesce(i.e ->> 'b1', '') <> '' OR coalesce(i.e ->> 'b2', '') <> '' OR i.e -> 'p1' ->> 'key' IS NOT NULL,
                            'm', (SELECT f.id FROM f WHERE f.k = t.k AND f.photo ->> 'pos' = i.e -> 'm' ->> 'key' LIMIT 1),
                            'p1', (SELECT f.id FROM f WHERE f.k = t.k AND f.photo ->> 'pos' = i.e -> 'p1' ->> 'key' LIMIT 1)) ORDER BY i.n)
                     FROM i WHERE i.k = t.k), '[]'::jsonb),
         -- What stands in the story: the homes' own photos are the homes'.
         coalesce((SELECT jsonb_agg(f.photo ORDER BY f.n) FROM f
                    WHERE f.k = t.k AND (f.photo ->> 'pos' = t.c -> 'hero' ->> 'key'
                      OR EXISTS (SELECT 1 FROM i WHERE i.k = t.k AND f.photo ->> 'pos' IN (i.e -> 'm' ->> 'key', i.e -> 'p1' ->> 'key')))), '[]'::jsonb),
         (SELECT f.id FROM f WHERE f.k = t.k AND f.photo ->> 'pos' = t.c -> 'hero' ->> 'key' LIMIT 1),
         -- The POS sends a home only with its owner's yes.
         coalesce((SELECT jsonb_agg(f.photo || jsonb_build_object('area', left(coalesce(h.e ->> 'area', ''), 200), 'lay', left(coalesce(h.e ->> 'lay', ''), 200),
                                      'say', left(coalesce(h.e ->> 'say', ''), 1000), 'ok', true) ORDER BY h.n)
                     FROM h JOIN (SELECT DISTINCT ON (f.k, f.id) f.k, f.id, f.photo FROM f ORDER BY f.k, f.id, f.n) f ON f.k = h.k AND f.photo ->> 'pos' = h.e -> 'photo' ->> 'key'
                    WHERE h.k = t.k), '[]'::jsonb)
    FROM t;
END
$fn$;

-- What each product of a series costs a customer, or the least one does: as it was typed here; else as the POS asks it with the story
-- of its series it told of last — a price a series only starts from is no story's —; else as the POS asked when it was read.
CREATE OR REPLACE FUNCTION public.mkt_product_series_price(p public.mkt_product_series)
RETURNS numeric
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN coalesce(p.price,
    CASE WHEN p.pos_no IS NOT NULL AND NOT p.price_from THEN
      (SELECT s.price FROM public.pos_product_stories s WHERE s.series = p.pos_no AND s.price > 0 ORDER BY s.story_updated_at DESC NULLS LAST, s.story_id LIMIT 1) END,
    p.pos_price);
END
$fn$;

-- A series as its readers have it; `own`: its price was typed here.
CREATE OR REPLACE FUNCTION public.mkt_product_series_row(p public.mkt_product_series)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN jsonb_build_object('id', p.id, 'no', p.pos_no, 'name', p.name, 'text', p.description, 'tone', p.tone, 'feat', p.features, 'price', public.mkt_product_series_price(p),
           'own', p.price IS NOT NULL, 'from', p.price_from, 'shade', p.shade, 'rev', p.rev, 'by', p.by_name, 'at', p.updated_at);
END
$fn$;

-- A design with a price of its own (typed here) is never published under what its series starts from. `p_name`: which one, among many.
CREATE OR REPLACE FUNCTION public.mkt_product_floor(p_series uuid, p_price numeric, p_name text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_s public.mkt_product_series;
BEGIN
  SELECT * INTO v_s FROM public.mkt_product_series s WHERE s.id = p_series AND s.price_from AND s.deleted_at IS NULL;
  IF p_price < public.mkt_product_series_price(v_s) THEN
    RAISE EXCEPTION '%', coalesce(p_name || ' is at RM ' || to_char(p_price, 'FM999,999,990') || ': ', '') || regexp_replace(v_s.name, '^2990\W?s\s+', '', 'i')
      || ' starts from RM ' || to_char(public.mkt_product_series_price(v_s), 'FM999,999,990') USING ERRCODE = '22023';
  END IF;
END
$fn$;

-- Photos, or homes, as they are kept: one of the Library's is named as it is there now, and is not among them while it or a
-- folder above it is deleted there.
CREATE OR REPLACE FUNCTION public.mkt_product_lib(p jsonb)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF NOT p @? '$[*].lib' THEN
    RETURN p;
  END IF;
  RETURN coalesce((
    SELECT jsonb_agg(CASE WHEN e.v ? 'lib' THEN e.v || jsonb_strip_nulls(jsonb_build_object('path', l.path, 'preview', l.preview, 'name', l.name, 'size', l.size, 'mime', l.mime)) ELSE e.v END ORDER BY e.o)
      FROM jsonb_array_elements(p) WITH ORDINALITY e(v, o)
      LEFT JOIN public.mkt_lib_files l ON l.id::text = e.v ->> 'lib' AND l.trashed_at IS NULL AND l.path IS NOT NULL
     WHERE NOT e.v ? 'lib' OR public.mkt_lib_way(l.folder_id) IS NOT NULL), '[]'::jsonb);
END
$fn$;

-- The products of a company: every one of them for its list, or the ones asked for. A light row says what a list needs; whole, a
-- product is everything written of it, and what SKU Master knows of it (its options, never a cost).
CREATE OR REPLACE FUNCTION public.mkt_product_rows(p_sub uuid, p_code text, p_keys text[] DEFAULT NULL, p_whole boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN coalesce((
    WITH m AS (
      SELECT e.erp_id::text AS key, coalesce(nullif(btrim(e.name), ''), e.model_code) AS name, e.category AS kind, e.model_code AS code, false AS typed,
             -- On in the POS: the model is, and at least one of its SKUs is on sale.
             e.removed_at IS NULL AND e.active AND EXISTS (SELECT 1 FROM public.erp_retail_prices r WHERE r.company_id = 2 AND r.model_erp_id = e.erp_id::text AND r.on_sale) AS on_sale,
             coalesce(n.skus, 0) AS skus, e.allowed_options AS o
        FROM public.erp_product_models e
        LEFT JOIN (SELECT p.model_erp_id, count(*)::integer AS skus FROM public.erp_products p WHERE p.erp_company_id = 2 AND p.removed_at IS NULL GROUP BY 1) n ON n.model_erp_id = e.erp_id
       WHERE p_code = '2990' AND e.erp_company_id = 2 AND e.category IS DISTINCT FROM 'SERVICE' AND (p_keys IS NULL OR e.erp_id::text = ANY (p_keys))
         -- One the ERP took off its list stays while something is written of it.
         AND (e.removed_at IS NULL OR EXISTS (SELECT 1 FROM public.mkt_product_stories s WHERE s.subsidiary_id = p_sub AND s.model_key = e.erp_id::text))
      UNION ALL
      SELECT s.model_key, s.name, s.kind, NULL, true, s.on_sale, 0, '{}'::jsonb
        FROM public.mkt_product_stories s
       WHERE s.subsidiary_id = p_sub AND s.typed AND s.deleted_at IS NULL AND (p_keys IS NULL OR s.model_key = ANY (p_keys))
    ), pos AS (
      SELECT * FROM public.mkt_product_pos(p_keys) WHERE p_code = '2990'
    ), d AS (
      -- Its story: the one written here, else the POS's, as it is now.
      SELECT m.*, r.id AS row_id, coalesce(r.rev, 0) AS rev, r.by_name, r.updated_at, r.spec, coalesce(r.written, false) AS written, r.telling, r.kept, r.pos_seen, r.price,
             -- Its series: the one picked here, else where the POS has it — or had it when somebody wrote here last, once it tells no story of it.
             CASE WHEN m.typed OR r.series_own OR pos.key IS NULL THEN rs.id ELSE ps.id END AS series,
             -- What the POS asks for it, in the series it has it in.
             CASE WHEN pos.price > 0 THEN jsonb_build_object('series', ps.id, 'price', pos.price) END AS asks,
             CASE WHEN r.written THEN r.story -> 'items' ELSE coalesce(pos.items, '[]'::jsonb) END AS items,
             CASE WHEN r.written THEN r.story -> 'secs' END AS secs,
             CASE WHEN r.written THEN r.photos ELSE coalesce(pos.photos, '[]'::jsonb) END AS shots,
             CASE WHEN r.written THEN r.hero ELSE pos.hero END AS hero,
             CASE WHEN r.written THEN r.homes ELSE coalesce(pos.homes, '[]'::jsonb) END AS stays,
             CASE WHEN r.written THEN r.homes_on ELSE true END AS homes_on,
             -- Published: as its switch stands here, else as the POS has it.
             coalesce(r.published, pos.key IS NOT NULL) AS live,
             coalesce(pos.homes, '[]'::jsonb) AS agreed, pos.seen, pos.at AS told_at
        FROM m
        LEFT JOIN public.mkt_product_stories r ON r.subsidiary_id = p_sub AND r.model_key = m.key AND r.deleted_at IS NULL
        LEFT JOIN public.mkt_product_series rs ON rs.id = r.series_id AND rs.deleted_at IS NULL
        LEFT JOIN pos ON pos.key = m.key
        LEFT JOIN public.mkt_product_series ps ON ps.subsidiary_id = p_sub AND ps.pos_no = pos.series AND ps.deleted_at IS NULL
    ), x AS (
      SELECT d.*, public.mkt_product_lib(d.shots) AS photos,
             -- A home of the POS's is agreed only while its feed has it: its owner may have taken the yes back there (`lost`).
             public.mkt_product_lib(CASE WHEN d.stays @? '$[*].pos' THEN
               (SELECT jsonb_agg(CASE WHEN e.v ? 'pos' AND NOT d.agreed @> jsonb_build_array(jsonb_build_object('id', e.v -> 'id')) THEN e.v || '{"ok": false, "lost": true}'::jsonb ELSE e.v END ORDER BY e.o)
                  FROM jsonb_array_elements(d.stays) WITH ORDINALITY e(v, o)) ELSE d.stays END) AS homes
        FROM d
    ), k AS (
      -- What a fabric list covers: a colour named by its code, or every colour of a series named; one the fabric list does not
      -- know counts as itself, one no longer sold does not count.
      SELECT q.key, count(DISTINCT coalesce(y.fabric, q.code)) FILTER (WHERE y.fabric IS NULL OR y.live)::integer AS n
        FROM (SELECT DISTINCT x.key, lower(regexp_replace(v, '[^a-zA-Z0-9]+', '-', 'g')) AS code
                FROM x CROSS JOIN LATERAL jsonb_array_elements_text(CASE WHEN p_whole AND jsonb_typeof(x.o -> 'fabrics') = 'array' THEN x.o -> 'fabrics' ELSE '[]'::jsonb END) v) q
        JOIN LATERAL (SELECT 1) one ON true
        LEFT JOIN (SELECT c.code, w.code AS fabric, w.live
                     FROM (SELECT DISTINCT lower(regexp_replace(v, '[^a-zA-Z0-9]+', '-', 'g')) AS code
                             FROM x CROSS JOIN LATERAL jsonb_array_elements_text(CASE WHEN p_whole AND jsonb_typeof(x.o -> 'fabrics') = 'array' THEN x.o -> 'fabrics' ELSE '[]'::jsonb END) v) c
                     JOIN (SELECT lower(regexp_replace(b.fabric_code, '[^a-zA-Z0-9]+', '-', 'g')) AS code, bool_or(b.active AND b.removed_at IS NULL) AS live
                             FROM public.erp_fabrics b WHERE p_whole AND b.erp_company_id = 2 GROUP BY 1) w ON w.code = c.code OR starts_with(w.code, c.code || '-')) y ON y.code = q.code
       GROUP BY q.key
    )
    SELECT jsonb_agg(
             jsonb_build_object('key', x.key, 'name', x.name, 'kind', x.kind, 'on', x.on_sale, 'typed', x.typed, 'skus', x.skus, 'series', x.series, 'price', x.price, 'asks', x.asks, 'rev', x.rev,
               'code', CASE WHEN lower(x.code) <> lower(x.name) THEN x.code END,
               'told', x.items @? '$[*] ? (@.name like_regex "\\S" && @.t like_regex "\\S")' OR coalesce(x.spec -> 'rows', '[]'::jsonb) @? '$[*] ? (@.v like_regex "\\S")',
               'live', x.live)
             || CASE WHEN p_whole THEN jsonb_build_object(
                  'options', jsonb_build_object('sizes', x.o -> 'sizes', 'modules', CASE WHEN jsonb_typeof(x.o -> 'compartments') = 'array' THEN jsonb_array_length(x.o -> 'compartments') END,
                               'divan', x.o -> 'divan_heights', 'total', x.o -> 'total_heights', 'thick', x.o -> 'mattress_thickness_cm', 'legs', x.o -> 'leg_heights', 'fabrics', k.n),
                  'items', x.items, 'secs', x.secs, 'rows', x.spec -> 'rows', 'off', coalesce(x.spec -> 'off', '[]'::jsonb), 'photos', x.photos, 'hero', x.hero, 'homes', x.homes, 'homesOn', x.homes_on,
                  -- Which story written here it is, '' for the POS's; the ones set aside.
                  'telling', CASE WHEN x.written THEN x.telling::text ELSE '' END, 'by', x.by_name, 'at', x.updated_at,
                  'kept', coalesce((SELECT jsonb_agg(jsonb_build_object('id', e.v -> 'id', 'at', e.v -> 'at', 'by', e.v -> 'by') ORDER BY e.o) FROM jsonb_array_elements(x.kept) WITH ORDINALITY e(v, o)), '[]'::jsonb),
                  'pos', CASE WHEN x.seen IS NOT NULL THEN jsonb_build_object('seen', x.seen, 'at', x.told_at, 'same', x.pos_seen IS NOT DISTINCT FROM x.seen) END)
                ELSE jsonb_build_object('face', f.v) END
             ORDER BY lower(x.name), x.key)
      FROM x
      LEFT JOIN k ON k.key = x.key
      -- Its face: the main photo, else the first picture its story shows, else its first.
      LEFT JOIN LATERAL (
        SELECT jsonb_strip_nulls(jsonb_build_object('path', e.v -> 'path', 'preview', e.v -> 'preview', 'url', e.v -> 'url')) AS v
          FROM jsonb_array_elements(x.photos) WITH ORDINALITY e(v, o)
         WHERE NOT p_whole AND e.v ->> 'mime' LIKE 'image/%'
         ORDER BY (e.v ->> 'id' IS NOT DISTINCT FROM x.hero) DESC,
                  (SELECT min(i.o) FROM jsonb_array_elements(x.items) WITH ORDINALITY i(v, o) WHERE i.v ->> 'm' = e.v ->> 'id') NULLS LAST, e.o
         LIMIT 1) f ON true), '[]'::jsonb);
END
$fn$;

-- The file a photo or a home stands on: as it is kept already (or was, within the hour), one of the Library's, or the caller's
-- own, just arrived under product/<its id>/. One that is refused is named (DETAIL): the others go without it.
CREATE OR REPLACE FUNCTION public.mkt_product_file(p jsonb, p_kept jsonb)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_id   text := coalesce(p ->> 'id', '');
  v_kept jsonb;
  v_o    public.file_objects;
  v_path text := coalesce(p ->> 'path', '');
  v_pre  text := nullif(p ->> 'preview', '');
BEGIN
  IF v_id !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'Each photo has an id of its own.' USING ERRCODE = '22023';
  END IF;
  SELECT e INTO v_kept FROM jsonb_array_elements(p_kept) e WHERE e ->> 'id' = v_id LIMIT 1;
  IF v_kept IS NOT NULL THEN
    RETURN v_kept - '{area,lay,say,ok,off}'::text[];
  END IF;
  IF p ? 'lib' THEN
    IF NOT EXISTS (SELECT 1 FROM public.mkt_lib_files l
                    WHERE l.id::text = p ->> 'lib' AND l.trashed_at IS NULL AND l.path IS NOT NULL AND l.mime ~ '^(image|video)/' AND public.mkt_lib_way(l.folder_id) IS NOT NULL) THEN
      RAISE EXCEPTION 'That photo is not in the Library.' USING ERRCODE = 'P0002', DETAIL = v_id;
    END IF;
    RETURN jsonb_build_object('id', v_id, 'lib', p ->> 'lib');
  END IF;
  SELECT * INTO v_o FROM public.file_objects o WHERE o.bucket_id = 'marketing' AND o.name = v_path AND o.owner_id = auth.uid()::text;
  IF NOT FOUND OR v_path !~ '^product/[0-9a-f-]{36}/[^/]+$' OR split_part(v_path, '/', 2) <> v_id OR NOT public.mkt_lib_unfiled(v_path) THEN
    RAISE EXCEPTION 'That photo is not there. Upload it again.' USING ERRCODE = 'P0002', DETAIL = v_id;
  END IF;
  IF coalesce(v_o.metadata ->> 'mimetype', '') !~ '^(image|video)/' THEN
    RAISE EXCEPTION 'A photo or a video.' USING ERRCODE = '22023', DETAIL = v_id;
  END IF;
  -- Its small picture stands beside it, in the same place; one that did not arrive is done without.
  IF v_pre IS NOT NULL AND (split_part(v_pre, '/', 1) <> 'product' OR split_part(v_pre, '/', 2) <> v_id OR v_pre = v_path
     OR NOT EXISTS (SELECT 1 FROM public.file_objects o WHERE o.bucket_id = 'marketing' AND o.name = v_pre AND o.owner_id = auth.uid()::text)) THEN
    v_pre := NULL;
  END IF;
  RETURN jsonb_strip_nulls(jsonb_build_object('id', v_id, 'path', v_path, 'preview', v_pre,
           'name', left(coalesce(nullif(btrim(regexp_replace(coalesce(p ->> 'name', ''), '\s+', ' ', 'g')), ''), regexp_replace(v_path, '^.*/', '')), 200),
           'size', coalesce((v_o.metadata ->> 'size')::bigint, 0), 'mime', v_o.metadata ->> 'mimetype', 'by', public.mkt_actor(), 'at', now()));
END
$fn$;

-- The photos, or the homes, as sent: each once, on a file that is there. { now, gone }: one taken off waits an hour in `gone`.
-- `p_agreed`: the homes the POS's feed has — of one it had, the yes is the feed's to give back.
CREATE OR REPLACE FUNCTION public.mkt_product_shots(p_new jsonb, p_was jsonb, p_gone jsonb, p_homes boolean, p_agreed jsonb DEFAULT '[]'::jsonb)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_now  jsonb := '[]'::jsonb;
  v_seen text[] := '{}';
  x      jsonb;
  v_f    jsonb;
BEGIN
  IF jsonb_typeof(p_new) IS DISTINCT FROM 'array' OR jsonb_array_length(p_new) > 80 THEN
    RAISE EXCEPTION '%', CASE WHEN p_homes THEN 'At most 80 homes.' ELSE 'At most 80 photos and videos.' END USING ERRCODE = '22023';
  END IF;
  FOR x IN SELECT e FROM jsonb_array_elements(p_new) e LOOP
    v_f := public.mkt_product_file(x, p_was || p_gone);
    CONTINUE WHEN v_f ->> 'id' = ANY (v_seen);
    v_seen := v_seen || (v_f ->> 'id');
    IF p_homes THEN
      IF v_f ->> 'mime' LIKE 'video/%' OR EXISTS (SELECT 1 FROM public.mkt_lib_files l WHERE l.id::text = v_f ->> 'lib' AND l.mime LIKE 'video/%') THEN
        RAISE EXCEPTION 'A photo of the home.' USING ERRCODE = '22023', DETAIL = v_f ->> 'id';
      END IF;
      IF length(coalesce(x ->> 'area', '')) > 200 OR length(coalesce(x ->> 'lay', '')) > 200 OR length(coalesce(x ->> 'say', '')) > 1000 THEN
        RAISE EXCEPTION 'A home: its area and layout at most 200 characters, the customer''s words at most 1,000.' USING ERRCODE = '22023';
      END IF;
      v_f := v_f || jsonb_build_object('area', coalesce(x ->> 'area', ''), 'lay', coalesce(x ->> 'lay', ''), 'say', coalesce(x ->> 'say', ''), 'ok',
               CASE WHEN v_f ? 'pos' AND NOT p_agreed @> jsonb_build_array(jsonb_build_object('id', v_f -> 'id'))
                    THEN EXISTS (SELECT 1 FROM jsonb_array_elements(p_was) e WHERE e -> 'id' = v_f -> 'id' AND e -> 'ok' = 'true'::jsonb)
                    ELSE coalesce(x -> 'ok' = 'true'::jsonb, false) END);
    END IF;
    v_now := v_now || jsonb_build_array(v_f);
  END LOOP;
  RETURN jsonb_build_object('now', v_now, 'gone',
    coalesce((SELECT jsonb_agg(e) FROM jsonb_array_elements(p_gone) e WHERE NOT e ->> 'id' = ANY (v_seen)), '[]'::jsonb)
    || coalesce((SELECT jsonb_agg(e || jsonb_build_object('off', now())) FROM jsonb_array_elements(p_was) e WHERE NOT e ->> 'id' = ANY (v_seen)), '[]'::jsonb));
END
$fn$;

-- What a story is told in, kept as typed: only its shape is checked. A photo it names that is not there is no photo.
CREATE OR REPLACE FUNCTION public.mkt_product_items(p jsonb, p_photos text[])
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
DECLARE
  v_out  jsonb := '[]'::jsonb;
  v_seen text[] := '{}';
  x      jsonb;
BEGIN
  IF jsonb_typeof(p) IS DISTINCT FROM 'array' OR jsonb_array_length(p) > 60 THEN
    RAISE EXCEPTION 'At most 60 items in a story.' USING ERRCODE = '22023';
  END IF;
  FOR x IN SELECT e FROM jsonb_array_elements(p) e LOOP
    IF coalesce(x ->> 'id', '') !~ '^[a-z0-9-]{1,40}$' OR x ->> 'id' = ANY (v_seen) THEN
      RAISE EXCEPTION 'Each item has an id of its own.' USING ERRCODE = '22023';
    END IF;
    v_seen := v_seen || (x ->> 'id');
    IF length(coalesce(x ->> 'name', '')) > 200 OR length(coalesce(x ->> 'h', '')) > 200 OR length(coalesce(x ->> 't', '')) > 20000 OR length(coalesce(x ->> 'f', '')) > 20000
       OR length(coalesce(x ->> 'b1', '')) > 60 OR length(coalesce(x ->> 'b2', '')) > 60 THEN
      RAISE EXCEPTION 'An item: its name and heading at most 200 characters, its texts at most 20,000, a position at most 60.' USING ERRCODE = '22023';
    END IF;
    v_out := v_out || jsonb_build_array(jsonb_build_object('id', x ->> 'id', 'name', coalesce(x ->> 'name', ''), 'h', coalesce(x ->> 'h', ''), 't', coalesce(x ->> 't', ''),
               'f', coalesce(x ->> 'f', ''), 'two', coalesce(x -> 'two' = 'true'::jsonb, false), 'b1', coalesce(x ->> 'b1', ''), 'b2', coalesce(x ->> 'b2', ''),
               'm', CASE WHEN x ->> 'm' = ANY (p_photos) THEN x ->> 'm' END, 'p1', CASE WHEN x ->> 'p1' = ANY (p_photos) THEN x ->> 'p1' END));
  END LOOP;
  RETURN v_out;
END
$fn$;

-- How the long page is laid out: NULL lays it out by itself.
CREATE OR REPLACE FUNCTION public.mkt_product_secs(p jsonb, p_photos text[])
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
DECLARE
  v_out  jsonb := '[]'::jsonb;
  v_seen text[] := '{}';
  x      jsonb;
BEGIN
  IF p IS NULL OR p = 'null'::jsonb THEN
    RETURN 'null'::jsonb;
  END IF;
  IF jsonb_typeof(p) IS DISTINCT FROM 'array' OR jsonb_array_length(p) > 200 THEN
    RAISE EXCEPTION 'At most 200 sections.' USING ERRCODE = '22023';
  END IF;
  FOR x IN SELECT e FROM jsonb_array_elements(p) e LOOP
    IF coalesce(x ->> 'id', '') !~ '^[a-z0-9-]{1,40}$' OR x ->> 'id' = ANY (v_seen) OR coalesce(x ->> 'lay', '') NOT IN ('text', 'wide', 'left', 'right')
       OR coalesce(x ->> 'own', 'text') NOT IN ('text', 'pic') OR length(coalesce(x ->> 'h', '')) > 200 OR length(coalesce(x ->> 't', '')) > 20000 THEN
      RAISE EXCEPTION 'A section: an id of its own, one of the four layouts, a heading of at most 200 characters.' USING ERRCODE = '22023';
    END IF;
    v_seen := v_seen || (x ->> 'id');
    v_out := v_out || jsonb_build_array(jsonb_build_object('id', x ->> 'id', 'lay', x ->> 'lay', 'tint', coalesce(x -> 'tint' = 'true'::jsonb, false), 'hide', coalesce(x -> 'hide' = 'true'::jsonb, false))
               || CASE WHEN x ->> 'own' IS NOT NULL THEN jsonb_build_object('own', x ->> 'own', 'h', coalesce(x ->> 'h', ''), 't', coalesce(x ->> 't', ''),
                    'm', CASE WHEN x ->> 'm' = ANY (p_photos) THEN x ->> 'm' END) ELSE '{}'::jsonb END);
  END LOOP;
  RETURN v_out;
END
$fn$;

-- What Marketing fills in under SKU Master's facts, kept as typed.
CREATE OR REPLACE FUNCTION public.mkt_product_spec(p jsonb)
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
DECLARE
  v_out  jsonb := '[]'::jsonb;
  v_seen text[] := '{}';
  x      jsonb;
BEGIN
  IF jsonb_typeof(p) IS DISTINCT FROM 'array' OR jsonb_array_length(p) > 60 THEN
    RAISE EXCEPTION 'At most 60 rows in a spec.' USING ERRCODE = '22023';
  END IF;
  FOR x IN SELECT e FROM jsonb_array_elements(p) e LOOP
    IF coalesce(x ->> 'id', '') !~ '^[a-z0-9-]{1,40}$' OR x ->> 'id' = ANY (v_seen) THEN
      RAISE EXCEPTION 'Each row has an id of its own.' USING ERRCODE = '22023';
    END IF;
    v_seen := v_seen || (x ->> 'id');
    IF length(coalesce(x ->> 'name', '')) > 100 OR length(coalesce(x ->> 'v', '')) > 5000 THEN
      RAISE EXCEPTION 'A row: its name at most 100 characters, its words at most 5,000.' USING ERRCODE = '22023';
    END IF;
    v_out := v_out || jsonb_build_array(jsonb_build_object('id', x ->> 'id', 'name', coalesce(x ->> 'name', ''), 'v', coalesce(x ->> 'v', '')));
  END LOOP;
  RETURN v_out;
END
$fn$;

-- What is gone for good: photos taken off over an hour ago, and a product typed here thirty days after it was deleted, its photos and
-- its customers' homes with it. Their rows go, and R2's hourly sweep takes the bytes. Asked every hour (api/member-queue), and
-- by every save.
CREATE OR REPLACE FUNCTION public.mkt_product_sweep()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT s.id, s.gone FROM public.mkt_product_stories s
     WHERE s.gone <> '[]'::jsonb AND EXISTS (SELECT 1 FROM jsonb_array_elements(s.gone) e WHERE (e ->> 'off')::timestamptz < now() - interval '1 hour')
     FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE public.mkt_product_stories s
       SET gone = coalesce((SELECT jsonb_agg(e) FROM jsonb_array_elements(r.gone) e WHERE (e ->> 'off')::timestamptz >= now() - interval '1 hour'), '[]'::jsonb)
     WHERE s.id = r.id;
    DELETE FROM public.file_objects o
     USING (SELECT unnest(ARRAY[e ->> 'path', e ->> 'preview']) AS name FROM jsonb_array_elements(r.gone) e WHERE (e ->> 'off')::timestamptz < now() - interval '1 hour') g
     WHERE o.bucket_id = 'marketing' AND o.name = g.name AND public.mkt_lib_unfiled(o.name);
  END LOOP;
  FOR r IN
    SELECT s.id, s.photos || s.homes || s.gone || public.mkt_product_aside(s.kept) AS files FROM public.mkt_product_stories s
     WHERE s.typed AND s.deleted_at < now() - interval '30 days'
     FOR UPDATE SKIP LOCKED
  LOOP
    DELETE FROM public.mkt_product_stories s WHERE s.id = r.id;
    -- The Library's stay where they are: only a file of its own goes.
    DELETE FROM public.file_objects o
     USING (SELECT unnest(ARRAY[e ->> 'path', e ->> 'preview']) AS name FROM jsonb_array_elements(r.files) e WHERE NOT e ? 'lib') g
     WHERE o.bucket_id = 'marketing' AND o.name = g.name AND public.mkt_lib_unfiled(o.name);
  END LOOP;
END
$fn$;

-- ── Read ────────────────────────────────────────────────────────────────────────────────────────────────────────────

-- A company's series, its products — whole when asked, for whoever reads all of them at once — and the names its items are
-- offered.
CREATE OR REPLACE FUNCTION public.mkt_product_list(p_brand text, p_whole boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_sub public.mkt_subsidiaries;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  v_sub := public.mkt_product_brand(p_brand);
  RETURN jsonb_build_object(
    'co', jsonb_build_object('id', v_sub.id, 'code', v_sub.code, 'name', v_sub.name), 'feed', v_sub.code = '2990',
    'series', coalesce((SELECT jsonb_agg(public.mkt_product_series_row(s) ORDER BY s.pos_no NULLS LAST, s.created_at, s.id)
                          FROM public.mkt_product_series s WHERE s.subsidiary_id = v_sub.id AND s.deleted_at IS NULL), '[]'::jsonb),
    'names', coalesce((SELECT jsonb_object_agg(n.kind, n.groups) FROM public.mkt_product_names n WHERE n.subsidiary_id = v_sub.id), '{}'::jsonb),
    'rows', public.mkt_product_rows(v_sub.id, v_sub.code, NULL, coalesce(p_whole, false)));
END
$fn$;

-- One product, whole: by its id, or by its name or code as anybody writes it. NULL for none.
CREATE OR REPLACE FUNCTION public.mkt_product(p_brand text, p_key text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_sub  public.mkt_subsidiaries;
  v_key  text := lower(btrim(coalesce(p_key, '')));
  v_word text;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  v_sub := public.mkt_product_brand(p_brand);
  IF v_key !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    v_word := public.mkt_product_word(v_key);
    IF v_word = '' THEN
      RETURN NULL;
    END IF;
    SELECT x.key INTO v_key
      FROM (SELECT e.erp_id::text AS key, coalesce(nullif(btrim(e.name), ''), e.model_code) AS name, e.model_code AS code, e.active AS live
              FROM public.erp_product_models e WHERE v_sub.code = '2990' AND e.erp_company_id = 2 AND e.category IS DISTINCT FROM 'SERVICE' AND e.removed_at IS NULL
            UNION ALL
            SELECT s.model_key, s.name, NULL, true FROM public.mkt_product_stories s WHERE s.subsidiary_id = v_sub.id AND s.typed AND s.deleted_at IS NULL) x
     WHERE v_word IN (public.mkt_product_word(x.name), public.mkt_product_word(x.code))
     ORDER BY (public.mkt_product_word(x.name) = v_word) DESC, x.live DESC, x.key LIMIT 1;
    IF NOT FOUND THEN
      RETURN NULL;
    END IF;
  END IF;
  RETURN public.mkt_product_rows(v_sub.id, v_sub.code, ARRAY[v_key], true) -> 0;
END
$fn$;

-- ── Written ─────────────────────────────────────────────────────────────────────────────────────────────────────────

-- One product: only the parts that changed, each whole, on the version it was read (0: nothing was written of it yet). The
-- parts: series, price, items, secs, photos, hero, homes, homesOn, pub (published or not), rows, off; `telling`: which story
-- stands, '' the POS's, or the id of one written here and set aside; for one typed here also name, kind, on — and sent with an id
-- of its own at version 0, a new one. The first word of its story written here starts from the POS's, as the writer saw it (`pos`:
-- its `seen`). Answers with the product, whole. P0002 is the product's — or, of one of its parts, names what is not there.
CREATE OR REPLACE FUNCTION public.mkt_product_save(p_brand text, p_key text, p_rev integer, p_patch jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_sub  public.mkt_subsidiaries;
  v_key  text := lower(btrim(coalesce(p_key, '')));
  v_r    public.mkt_product_stories;
  v_new  boolean;
  v_erp  text;
  v_pos  record;
  v_ps   public.mkt_product_series;
  v_out  jsonb;
  v_ids  text[];
  v_want text;
  v_said boolean;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Writing a product''s story is not open to your account.');
  IF jsonb_typeof(p_patch) IS DISTINCT FROM 'object' OR p_patch - 'pos' = '{}'::jsonb THEN
    RAISE EXCEPTION 'Nothing to save.' USING ERRCODE = '22023';
  END IF;
  v_sub := public.mkt_product_brand(p_brand);
  IF v_key !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'That product is not on the list.' USING ERRCODE = 'P0002';
  END IF;
  -- Two first words at once: the second waits for the first, and is told.
  PERFORM pg_advisory_xact_lock(hashtext('mkt_product:' || v_sub.code || ':' || v_key));
  SELECT * INTO v_r FROM public.mkt_product_stories s WHERE s.subsidiary_id = v_sub.id AND s.model_key = v_key FOR UPDATE;
  v_new := NOT FOUND;
  IF v_sub.code = '2990' THEN
    SELECT coalesce(nullif(btrim(e.name), ''), e.model_code) INTO v_erp FROM public.erp_product_models e
     WHERE e.erp_id = v_key::uuid AND e.erp_company_id = 2 AND e.category IS DISTINCT FROM 'SERVICE' AND (e.removed_at IS NULL OR NOT v_new);
  END IF;
  IF v_r.deleted_at IS NOT NULL OR (v_new AND v_erp IS NULL AND (v_sub.code = '2990' OR NOT p_patch ? 'name')) THEN
    RAISE EXCEPTION 'That product is not there any more.' USING ERRCODE = 'P0002';
  END IF;
  IF coalesce(v_r.rev, 0) IS DISTINCT FROM coalesce(p_rev, 0) THEN
    RAISE EXCEPTION 'Somebody changed this product meanwhile. Look at it again.' USING ERRCODE = 'PT409';
  END IF;
  SELECT * INTO v_pos FROM public.mkt_product_pos(ARRAY[v_key]) p WHERE v_sub.code = '2990';
  IF v_new THEN
    v_r.subsidiary_id := v_sub.id;
    v_r.model_key := v_key;
    v_r.typed := v_erp IS NULL;
    v_r.name := '';
    v_r.on_sale := true;
    v_r.written := v_erp IS NULL;
    v_r.story := '{"items": [], "secs": null}'::jsonb;
    v_r.spec := '{"rows": null, "off": []}'::jsonb;
    v_r.photos := '[]'::jsonb;
    v_r.homes := '[]'::jsonb;
    v_r.homes_on := true;
    v_r.series_own := false;
    v_r.telling := gen_random_uuid();
    v_r.gone := '[]'::jsonb;
    v_r.kept := '[]'::jsonb;
  END IF;
  -- The series the POS has it in.
  SELECT * INTO v_ps FROM public.mkt_product_series s WHERE s.subsidiary_id = v_sub.id AND s.pos_no = v_pos.series AND s.deleted_at IS NULL;

  -- Its name, its kind and whether it is on sale: only of one typed here.
  IF p_patch ?| ARRAY['name', 'kind', 'on'] AND NOT v_r.typed THEN
    RAISE EXCEPTION 'Its name comes from the POS.' USING ERRCODE = '22023';
  END IF;
  IF v_r.typed THEN
    IF p_patch ? 'name' THEN
      v_r.name := btrim(regexp_replace(coalesce(p_patch ->> 'name', ''), '\s+', ' ', 'g'));
      IF length(v_r.name) NOT BETWEEN 1 AND 120 THEN
        RAISE EXCEPTION 'A product''s name is 1 to 120 characters.' USING ERRCODE = '22023';
      END IF;
      -- Two names at once: the second waits, and is told that it is there.
      PERFORM pg_advisory_xact_lock(hashtext('mkt_product_name:' || v_sub.code));
      IF EXISTS (SELECT 1 FROM public.mkt_product_stories s WHERE s.subsidiary_id = v_sub.id AND s.typed AND s.deleted_at IS NULL AND s.model_key <> v_key
                    AND public.mkt_product_word(s.name) = public.mkt_product_word(v_r.name)) THEN
        RAISE EXCEPTION '%', v_r.name || ' is on the list already.' USING ERRCODE = '22023';
      END IF;
    END IF;
    IF p_patch ? 'kind' OR v_new THEN
      v_r.kind := p_patch ->> 'kind';
      IF v_r.kind IS NULL OR v_r.kind NOT IN ('SOFA', 'MATTRESS', 'BEDFRAME', 'DINING', 'ACCESSORY') THEN
        RAISE EXCEPTION 'Pick what kind of product it is.' USING ERRCODE = '22023';
      END IF;
    END IF;
    IF p_patch ? 'on' THEN
      v_r.on_sale := p_patch -> 'on' = 'true'::jsonb;
    END IF;
  ELSE
    v_r.name := left(v_erp, 200);
  END IF;

  IF p_patch ? 'series' THEN
    SELECT s.id INTO v_r.series_id FROM public.mkt_product_series s WHERE s.id::text = p_patch ->> 'series' AND s.subsidiary_id = v_sub.id AND s.deleted_at IS NULL;
    IF v_r.series_id IS NULL AND nullif(p_patch ->> 'series', '') IS NOT NULL THEN
      RAISE EXCEPTION 'That series is not there any more.' USING ERRCODE = 'P0002';
    END IF;
    v_r.series_own := v_r.series_id IS DISTINCT FROM v_ps.id;
  ELSIF NOT v_r.typed AND NOT v_r.series_own AND v_pos.key IS NOT NULL THEN
    -- Nobody picked one here: where the POS has it, noted for the day it tells no story of it.
    v_r.series_id := v_ps.id;
  END IF;

  -- Another story in this one's place: the POS's, or one written here before. The one written here that gives way is set aside —
  -- not where it says what the POS says, word for word —, and nothing of it is lost.
  v_want := coalesce(p_patch ->> 'telling', '');
  IF p_patch ? 'telling' AND v_want = v_r.telling::text THEN
    v_r.written := true;
  ELSIF p_patch ? 'telling' AND (v_want <> '' OR v_r.written) THEN
    IF v_want = '' AND v_pos.key IS NULL THEN
      RAISE EXCEPTION 'The POS has no story of it.' USING ERRCODE = '22023';
    END IF;
    SELECT e INTO v_out FROM jsonb_array_elements(v_r.kept) e WHERE e ->> 'id' = v_want;
    IF v_want <> '' AND v_out IS NULL THEN
      RAISE EXCEPTION 'That story is not there any more.' USING ERRCODE = 'P0002';
    END IF;
    v_r.kept := coalesce((SELECT jsonb_agg(e.v ORDER BY e.o) FROM jsonb_array_elements(v_r.kept) WITH ORDINALITY e(v, o) WHERE e.v ->> 'id' <> v_want), '[]'::jsonb);
    IF v_r.written AND NOT (v_r.story = jsonb_build_object('items', coalesce(v_pos.items, '[]'::jsonb), 'secs', NULL) AND v_r.photos = coalesce(v_pos.photos, '[]'::jsonb)
         AND v_r.homes = coalesce(v_pos.homes, '[]'::jsonb) AND v_r.hero IS NOT DISTINCT FROM v_pos.hero AND v_r.homes_on) THEN
      v_r.kept := jsonb_build_array(jsonb_build_object('id', v_r.telling, 'at', v_r.updated_at, 'by', v_r.by_name, 'story', v_r.story, 'photos', v_r.photos, 'hero', v_r.hero,
                    'homes', v_r.homes, 'homesOn', v_r.homes_on, 'seen', v_r.pos_seen)) || v_r.kept;
    END IF;
    IF jsonb_array_length(v_r.kept) > 10 THEN
      -- The eleventh goes, its photos as if they had just been taken off.
      v_r.gone := v_r.gone || coalesce((SELECT jsonb_agg(e || jsonb_build_object('off', now())) FROM jsonb_array_elements(public.mkt_product_aside(jsonb_path_query_array(v_r.kept, '$[10 to last]'))) e), '[]'::jsonb);
      v_r.kept := jsonb_path_query_array(v_r.kept, '$[0 to 9]');
    END IF;
    v_r.written := v_want <> '';
    v_r.telling := coalesce((v_out ->> 'id')::uuid, gen_random_uuid());
    v_r.story := coalesce(v_out -> 'story', '{"items": [], "secs": null}'::jsonb);
    v_r.photos := coalesce(v_out -> 'photos', '[]'::jsonb);
    v_r.hero := v_out ->> 'hero';
    v_r.homes := coalesce(v_out -> 'homes', '[]'::jsonb);
    v_r.homes_on := coalesce((v_out ->> 'homesOn')::boolean, true);
    v_r.pos_seen := v_out ->> 'seen';
  END IF;
  -- The first word of a story written here: it starts from the POS's.
  IF NOT v_r.written AND p_patch ?| ARRAY['items', 'secs', 'photos', 'hero', 'homes', 'homesOn'] THEN
    IF v_pos.seen IS DISTINCT FROM p_patch ->> 'pos' THEN
      RAISE EXCEPTION 'The POS sent a newer story meanwhile. Look at it again.' USING ERRCODE = 'PT409';
    END IF;
    v_r.story := jsonb_build_object('items', coalesce(v_pos.items, '[]'::jsonb), 'secs', NULL);
    v_r.photos := coalesce(v_pos.photos, '[]'::jsonb);
    v_r.hero := v_pos.hero;
    v_r.homes := coalesce(v_pos.homes, '[]'::jsonb);
    v_r.homes_on := true;
    v_r.pos_seen := v_pos.seen;
    v_r.written := true;
  END IF;

  IF p_patch ? 'price' THEN
    IF coalesce(p_patch ->> 'price', '') !~ '^([0-9]{1,6}(\.[0-9]{1,2})?)?$' THEN
      RAISE EXCEPTION 'A price in RM, up to 999,999.' USING ERRCODE = '22023';
    END IF;
    v_r.price := nullif(p_patch ->> 'price', '')::numeric;
  END IF;
  IF p_patch ? 'photos' THEN
    v_out := public.mkt_product_shots(p_patch -> 'photos', v_r.photos, v_r.gone, false);
    v_r.photos := v_out -> 'now';
    v_r.gone := v_out -> 'gone';
  END IF;
  IF p_patch ? 'homes' THEN
    v_out := public.mkt_product_shots(p_patch -> 'homes', v_r.homes, v_r.gone, true, coalesce(v_pos.homes, '[]'::jsonb));
    v_r.homes := v_out -> 'now';
    v_r.gone := v_out -> 'gone';
  END IF;
  IF p_patch ? 'homesOn' THEN
    v_r.homes_on := p_patch -> 'homesOn' = 'true'::jsonb;
  END IF;
  -- What names a photo follows the photos: one taken off is named nowhere.
  v_ids := ARRAY(SELECT e ->> 'id' FROM jsonb_array_elements(v_r.photos) e);
  IF p_patch ?| ARRAY['items', 'secs', 'photos'] THEN
    v_r.story := jsonb_build_object('items', public.mkt_product_items(CASE WHEN p_patch ? 'items' THEN p_patch -> 'items' ELSE v_r.story -> 'items' END, v_ids),
                   'secs', public.mkt_product_secs(CASE WHEN p_patch ? 'secs' THEN p_patch -> 'secs' ELSE v_r.story -> 'secs' END, v_ids));
  END IF;
  IF p_patch ? 'hero' THEN
    v_r.hero := p_patch ->> 'hero';
  END IF;
  IF v_r.hero IS NOT NULL AND NOT v_r.hero = ANY (v_ids) THEN
    v_r.hero := NULL;
  END IF;
  IF p_patch ? 'rows' THEN
    v_r.spec := v_r.spec || jsonb_build_object('rows', public.mkt_product_spec(p_patch -> 'rows'));
  END IF;
  IF p_patch ? 'off' THEN
    IF jsonb_typeof(p_patch -> 'off') <> 'array' OR jsonb_array_length(p_patch -> 'off') > 20 OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_patch -> 'off') e WHERE NOT e #>> '{}' ~ '^[a-z]{2,20}$') THEN
      RAISE EXCEPTION 'Pick which facts customers do not see.' USING ERRCODE = '22023';
    END IF;
    v_r.spec := v_r.spec || jsonb_build_object('off', p_patch -> 'off');
  END IF;
  -- All of it taken out again, and the POS tells none: nobody wrote of it, and what the POS tells one day shows.
  IF v_r.written AND NOT v_r.typed AND v_pos.key IS NULL AND v_r.story = '{"items": [], "secs": null}'::jsonb AND v_r.photos = '[]'::jsonb AND v_r.homes = '[]'::jsonb THEN
    v_r.written := false;
  END IF;

  -- Published or not. Pressed: as it was pressed. Else, from the first word written here on, it stands where its writer saw it — on
  -- for a story the POS tells, off for one nobody told —, and what the feed brings later does not move it.
  v_said := coalesce(v_r.spec -> 'rows', '[]'::jsonb) @? '$[*] ? (@.v like_regex "\\S")';
  IF p_patch ? 'pub' THEN
    IF p_patch -> 'pub' = 'true'::jsonb THEN
      IF NOT (v_said OR CASE WHEN v_r.written THEN v_r.story -> 'items' ELSE coalesce(v_pos.items, '[]'::jsonb) END @? '$[*] ? (@.name like_regex "\\S" && @.t like_regex "\\S")') THEN
        RAISE EXCEPTION 'Nothing is written of it yet.' USING ERRCODE = '22023';
      END IF;
      IF v_r.published IS DISTINCT FROM true THEN
        v_r.published_at := now();
        v_r.published_by := auth.uid();
      END IF;
      v_r.published := true;
    ELSE
      v_r.published := false;
      v_r.published_at := NULL;
      v_r.published_by := NULL;
    END IF;
  ELSIF v_r.published IS NULL AND (v_r.written OR v_said) THEN
    v_r.published := v_pos.key IS NOT NULL AND p_patch ->> 'pos' IS NOT NULL;
    v_r.published_at := CASE WHEN v_r.published THEN v_pos.at END;
  END IF;
  -- Nothing is written here any more: as the POS has it again — but for a story of the POS's that somebody took back to a draft.
  IF NOT v_r.written AND NOT v_said AND v_r.published = (v_pos.key IS NOT NULL) THEN
    v_r.published := NULL;
    v_r.published_at := NULL;
    v_r.published_by := NULL;
  END IF;
  -- Published, a price of its own is not under what its series starts from: asked when it is one of these three that changes, so
  -- that nothing else ever waits for it.
  IF (p_patch ?| ARRAY['price', 'series'] OR p_patch -> 'pub' = 'true'::jsonb) AND coalesce(v_r.published, v_pos.key IS NOT NULL) THEN
    PERFORM public.mkt_product_floor(v_r.series_id, v_r.price);
  END IF;
  IF length(v_r.story::text) > 600000 THEN
    RAISE EXCEPTION 'That story is too long to keep.' USING ERRCODE = '22023';
  END IF;

  IF v_new THEN
    INSERT INTO public.mkt_product_stories (subsidiary_id, model_key, typed, name, kind, on_sale, series_id, series_own, price, written, telling, pos_seen, story, spec, photos, hero, homes, homes_on,
      gone, kept, published, published_at, published_by, created_by, updated_by, by_name)
    VALUES (v_r.subsidiary_id, v_r.model_key, v_r.typed, v_r.name, v_r.kind, v_r.on_sale, v_r.series_id, v_r.series_own, v_r.price, v_r.written, v_r.telling, v_r.pos_seen, v_r.story, v_r.spec, v_r.photos,
      v_r.hero, v_r.homes, v_r.homes_on, v_r.gone, v_r.kept, v_r.published, v_r.published_at, v_r.published_by, auth.uid(), auth.uid(), public.mkt_actor());
  ELSE
    UPDATE public.mkt_product_stories s
       SET name = v_r.name, kind = v_r.kind, on_sale = v_r.on_sale, series_id = v_r.series_id, series_own = v_r.series_own, price = v_r.price, written = v_r.written, telling = v_r.telling,
           pos_seen = v_r.pos_seen, story = v_r.story, spec = v_r.spec, photos = v_r.photos, hero = v_r.hero, homes = v_r.homes, homes_on = v_r.homes_on, gone = v_r.gone, kept = v_r.kept,
           published = v_r.published, published_at = v_r.published_at, published_by = v_r.published_by, rev = s.rev + 1, updated_at = now(), updated_by = auth.uid(), by_name = public.mkt_actor()
     WHERE s.id = v_r.id;
  END IF;
  PERFORM public.mkt_product_sweep();
  RETURN public.mkt_product_rows(v_sub.id, v_sub.code, ARRAY[v_key], true) -> 0;
END
$fn$;

-- Many products into one series at once, or each into its own (Undo): [{ key, series }], series null for none. What is written
-- of them stays as it is, the POS's story too. One that is published at a price of its own goes into none that starts above it.
CREATE OR REPLACE FUNCTION public.mkt_product_put(p_brand text, p_moves jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_sub  public.mkt_subsidiaries;
  x      jsonb;
  v_key  text;
  v_ser  uuid;
  v_name text;
  v_keys text[] := '{}';
  v_pos  jsonb;
  v_own  boolean;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Putting a product in a series is not open to your account.');
  v_sub := public.mkt_product_brand(p_brand);
  IF jsonb_typeof(p_moves) IS DISTINCT FROM 'array' OR jsonb_array_length(p_moves) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'Pick the products.' USING ERRCODE = '22023';
  END IF;
  -- The series the POS has each in: one put there is where the POS has it, and goes where the POS moves it.
  v_pos := (SELECT jsonb_object_agg(t.k, ps.id)
              FROM (SELECT DISTINCT ON (s.model_erp_id) s.model_erp_id AS k, s.series AS no FROM public.pos_product_stories s
                     WHERE v_sub.code = '2990' ORDER BY s.model_erp_id, s.story_updated_at DESC NULLS LAST, s.story_id) t
              LEFT JOIN public.mkt_product_series ps ON ps.subsidiary_id = v_sub.id AND ps.pos_no = t.no AND ps.deleted_at IS NULL);
  -- In one order, whoever asks: two at once wait for each other, never both.
  FOR x IN SELECT e FROM jsonb_array_elements(p_moves) e ORDER BY e ->> 'key' LOOP
    v_key := lower(coalesce(x ->> 'key', ''));
    v_ser := NULL;
    IF nullif(x ->> 'series', '') IS NOT NULL THEN
      SELECT s.id INTO v_ser FROM public.mkt_product_series s WHERE s.id::text = x ->> 'series' AND s.subsidiary_id = v_sub.id AND s.deleted_at IS NULL;
      IF v_ser IS NULL THEN
        RAISE EXCEPTION 'That series is not there any more.' USING ERRCODE = 'P0002';
      END IF;
    END IF;
    PERFORM pg_advisory_xact_lock(hashtext('mkt_product:' || v_sub.code || ':' || v_key));
    v_name := NULL;
    IF v_sub.code = '2990' AND v_key ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      SELECT coalesce(nullif(btrim(e.name), ''), e.model_code) INTO v_name FROM public.erp_product_models e
       WHERE e.erp_id = v_key::uuid AND e.erp_company_id = 2 AND e.category IS DISTINCT FROM 'SERVICE';
    END IF;
    IF v_name IS NULL AND NOT EXISTS (SELECT 1 FROM public.mkt_product_stories s WHERE s.subsidiary_id = v_sub.id AND s.model_key = v_key AND s.typed AND s.deleted_at IS NULL) THEN
      RAISE EXCEPTION 'That product is not there any more.' USING ERRCODE = 'P0002';
    END IF;
    PERFORM public.mkt_product_floor(v_ser, s.price, s.name) FROM public.mkt_product_stories s
     WHERE s.subsidiary_id = v_sub.id AND s.model_key = v_key AND coalesce(s.published, coalesce(v_pos, '{}'::jsonb) ? v_key);
    IF v_name IS NULL THEN
      UPDATE public.mkt_product_stories s
         SET series_id = v_ser, rev = s.rev + 1, updated_at = now(), updated_by = auth.uid(), by_name = public.mkt_actor()
       WHERE s.subsidiary_id = v_sub.id AND s.model_key = v_key AND s.series_id IS DISTINCT FROM v_ser;
    ELSE
      v_own := v_ser::text IS DISTINCT FROM v_pos ->> v_key;
      INSERT INTO public.mkt_product_stories AS s (subsidiary_id, model_key, name, series_id, series_own, created_by, updated_by, by_name)
      VALUES (v_sub.id, v_key, left(v_name, 200), v_ser, v_own, auth.uid(), auth.uid(), public.mkt_actor())
      ON CONFLICT (subsidiary_id, model_key) DO UPDATE
         SET series_id = EXCLUDED.series_id, series_own = EXCLUDED.series_own, name = EXCLUDED.name, rev = s.rev + 1, updated_at = now(), updated_by = auth.uid(), by_name = EXCLUDED.by_name
       WHERE (s.series_id, s.series_own) IS DISTINCT FROM (EXCLUDED.series_id, EXCLUDED.series_own);
    END IF;
    v_keys := v_keys || v_key;
  END LOOP;
  RETURN public.mkt_product_rows(v_sub.id, v_sub.code, v_keys, false);
END
$fn$;

-- One typed here, taken off the list; put back within the hour (p_back), as it was.
CREATE OR REPLACE FUNCTION public.mkt_product_drop(p_brand text, p_key text, p_back boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_sub public.mkt_subsidiaries;
  v_r   public.mkt_product_stories;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Taking a product off the list is not open to your account.');
  v_sub := public.mkt_product_brand(p_brand);
  SELECT * INTO v_r FROM public.mkt_product_stories s WHERE s.subsidiary_id = v_sub.id AND s.model_key = lower(btrim(coalesce(p_key, ''))) FOR UPDATE;
  IF NOT FOUND OR (v_r.deleted_at IS NOT NULL) IS DISTINCT FROM coalesce(p_back, false) THEN
    RAISE EXCEPTION 'That product is not there any more.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT v_r.typed THEN
    RAISE EXCEPTION 'It comes from the POS: turn it off there.' USING ERRCODE = '22023';
  END IF;
  IF coalesce(p_back, false) THEN
    IF v_r.deleted_at < now() - interval '1 hour' THEN
      RAISE EXCEPTION 'It can no longer be put back.' USING ERRCODE = 'P0002';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtext('mkt_product_name:' || v_sub.code));
    IF EXISTS (SELECT 1 FROM public.mkt_product_stories s WHERE s.subsidiary_id = v_sub.id AND s.typed AND s.deleted_at IS NULL
                  AND public.mkt_product_word(s.name) = public.mkt_product_word(v_r.name)) THEN
      RAISE EXCEPTION '%', v_r.name || ' is on the list already.' USING ERRCODE = '22023';
    END IF;
    UPDATE public.mkt_product_stories SET deleted_at = NULL, deleted_by = NULL WHERE id = v_r.id;
  ELSE
    UPDATE public.mkt_product_stories SET deleted_at = now(), deleted_by = auth.uid() WHERE id = v_r.id;
  END IF;
  RETURN jsonb_build_object('key', v_r.model_key, 'name', v_r.name);
END
$fn$;

-- A series: a new one with the id its window gave it (version 0), or only what changed of it (name, text, tone, feat, price — '' for
-- none of its own: as the POS asks it).
CREATE OR REPLACE FUNCTION public.mkt_product_series_save(p_brand text, p_id uuid, p_rev integer, p_patch jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_sub public.mkt_subsidiaries;
  v_s   public.mkt_product_series;
  v_new boolean;
  v_low text;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Writing a series is not open to your account.');
  v_sub := public.mkt_product_brand(p_brand);
  IF p_id IS NULL OR jsonb_typeof(p_patch) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Nothing to save.' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('mkt_product_series:' || v_sub.code));
  SELECT * INTO v_s FROM public.mkt_product_series s WHERE s.id = p_id FOR UPDATE;
  v_new := NOT FOUND;
  IF NOT v_new AND (v_s.deleted_at IS NOT NULL OR v_s.subsidiary_id <> v_sub.id) OR (v_new AND coalesce(p_rev, 0) <> 0) THEN
    RAISE EXCEPTION 'That series is not there any more.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT v_new AND v_s.rev IS DISTINCT FROM p_rev THEN
    RAISE EXCEPTION 'Somebody changed this series meanwhile. Look at it again.' USING ERRCODE = 'PT409';
  END IF;
  IF v_new THEN
    IF (SELECT count(*) FROM public.mkt_product_series s WHERE s.subsidiary_id = v_sub.id AND s.deleted_at IS NULL) >= 40 THEN
      RAISE EXCEPTION 'At most 40 series.' USING ERRCODE = '22023';
    END IF;
    v_s.description := '';
    v_s.tone := '';
    v_s.features := '';
    v_s.price_from := false;
    -- The next of the four colours, whatever was deleted since.
    v_s.shade := (SELECT count(*) FROM public.mkt_product_series s WHERE s.subsidiary_id = v_sub.id AND s.pos_no IS NULL) % 4;
  END IF;
  IF v_new OR p_patch ? 'name' THEN
    v_s.name := coalesce(p_patch ->> 'name', '');
  END IF;
  IF length(btrim(v_s.name)) < 1 OR length(v_s.name) > 80 THEN
    RAISE EXCEPTION 'Give this series a name' USING ERRCODE = '22023';
  END IF;
  IF p_patch ? 'text' THEN v_s.description := coalesce(p_patch ->> 'text', ''); END IF;
  IF p_patch ? 'tone' THEN v_s.tone := coalesce(p_patch ->> 'tone', ''); END IF;
  IF p_patch ? 'feat' THEN v_s.features := coalesce(p_patch ->> 'feat', ''); END IF;
  IF length(v_s.description) > 5000 OR length(v_s.tone) > 2000 OR length(v_s.features) > 2000 THEN
    RAISE EXCEPTION 'A description of at most 5,000 characters, a tone and features of at most 2,000.' USING ERRCODE = '22023';
  END IF;
  IF p_patch ? 'price' THEN
    IF coalesce(p_patch ->> 'price', '') !~ '^([0-9]{1,6}(\.[0-9]{1,2})?)?$' OR p_patch ->> 'price' ~ '^[0.]+$' THEN
      RAISE EXCEPTION 'A price in RM, up to 999,999.' USING ERRCODE = '22023';
    END IF;
    v_s.price := nullif(p_patch ->> 'price', '')::numeric;
    -- It starts higher now: no design of it is told at less.
    IF v_s.price_from THEN
      SELECT e ->> 'name' INTO v_low FROM jsonb_array_elements(public.mkt_product_rows(v_sub.id, v_sub.code)) e
       WHERE e ->> 'series' = p_id::text AND e -> 'live' = 'true'::jsonb AND (e ->> 'price')::numeric < public.mkt_product_series_price(v_s) ORDER BY 1 LIMIT 1;
      IF v_low IS NOT NULL THEN
        RAISE EXCEPTION '%', v_low || ' is published at less.' USING ERRCODE = '22023';
      END IF;
    END IF;
  END IF;
  IF v_new THEN
    INSERT INTO public.mkt_product_series (id, subsidiary_id, name, description, tone, features, price, shade, created_by, updated_by, by_name)
    VALUES (p_id, v_sub.id, v_s.name, v_s.description, v_s.tone, v_s.features, v_s.price, v_s.shade, auth.uid(), auth.uid(), public.mkt_actor())
    RETURNING * INTO v_s;
  ELSE
    UPDATE public.mkt_product_series s
       SET name = v_s.name, description = v_s.description, tone = v_s.tone, features = v_s.features, price = v_s.price, rev = s.rev + 1, updated_at = now(), updated_by = auth.uid(), by_name = public.mkt_actor()
     WHERE s.id = p_id RETURNING * INTO v_s;
  END IF;
  RETURN public.mkt_product_series_row(v_s);
END
$fn$;

-- One made here, deleted: its products are in none; put back within the hour (p_back), they are in it again.
CREATE OR REPLACE FUNCTION public.mkt_product_series_drop(p_id uuid, p_back boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_s public.mkt_product_series;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Deleting a series is not open to your account.');
  SELECT * INTO v_s FROM public.mkt_product_series s WHERE s.id = p_id FOR UPDATE;
  IF NOT FOUND OR (v_s.deleted_at IS NOT NULL) IS DISTINCT FROM coalesce(p_back, false) THEN
    RAISE EXCEPTION 'That series is not there any more.' USING ERRCODE = 'P0002';
  END IF;
  IF v_s.pos_no IS NOT NULL THEN
    RAISE EXCEPTION 'The POS has this series: it stays.' USING ERRCODE = '22023';
  END IF;
  IF coalesce(p_back, false) AND v_s.deleted_at < now() - interval '1 hour' THEN
    RAISE EXCEPTION 'It can no longer be put back.' USING ERRCODE = 'P0002';
  END IF;
  UPDATE public.mkt_product_series
     SET deleted_at = CASE WHEN coalesce(p_back, false) THEN NULL ELSE now() END, deleted_by = CASE WHEN coalesce(p_back, false) THEN NULL ELSE auth.uid() END
   WHERE id = p_id;
  RETURN jsonb_build_object('id', v_s.id, 'name', v_s.name);
END
$fn$;

-- A name offered for an item of every product of a kind: put on the list (at its end), or taken off it.
CREATE OR REPLACE FUNCTION public.mkt_product_name(p_brand text, p_kind text, p_name text, p_on boolean)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_sub  public.mkt_subsidiaries;
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_all  jsonb;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Changing this list is not open to your account.');
  v_sub := public.mkt_product_brand(p_brand);
  IF length(v_name) NOT BETWEEN 1 AND 100 OR coalesce(p_kind, '') !~ '^[A-Z_]{2,40}$' THEN
    RAISE EXCEPTION 'A name of 1 to 100 characters.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.mkt_product_names (subsidiary_id, kind, groups, updated_by)
  VALUES (v_sub.id, p_kind, '[{"name": "Introduction", "items": ["About", "Featured", "Background"]}, {"name": "Material", "items": ["Material"]}]'::jsonb, auth.uid())
  ON CONFLICT DO NOTHING;
  SELECT n.groups INTO v_all FROM public.mkt_product_names n WHERE n.subsidiary_id = v_sub.id AND n.kind = p_kind FOR UPDATE;
  IF coalesce(p_on, false) THEN
    IF (SELECT count(*) FROM jsonb_array_elements(v_all) g, jsonb_array_elements(g -> 'items')) >= 100 THEN
      RAISE EXCEPTION 'At most 100 names.' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_all) g, jsonb_array_elements_text(g -> 'items') i WHERE lower(i) = lower(v_name)) THEN
      v_all := jsonb_set(v_all, ARRAY[(jsonb_array_length(v_all) - 1)::text, 'items'], (v_all -> -1 -> 'items') || to_jsonb(v_name));
    END IF;
  ELSE
    v_all := (SELECT jsonb_agg(jsonb_build_object('name', g.v -> 'name', 'items',
                       coalesce((SELECT jsonb_agg(i.v ORDER BY i.o) FROM jsonb_array_elements_text(g.v -> 'items') WITH ORDINALITY i(v, o) WHERE lower(i.v) <> lower(v_name)), '[]'::jsonb)) ORDER BY g.o)
                FROM jsonb_array_elements(v_all) WITH ORDINALITY g(v, o));
  END IF;
  UPDATE public.mkt_product_names n SET groups = v_all, updated_by = auth.uid(), updated_at = now()
   WHERE n.subsidiary_id = v_sub.id AND n.kind = p_kind AND n.groups IS DISTINCT FROM v_all;
  RETURN v_all;
END
$fn$;

COMMENT ON FUNCTION public.mkt_product_list(text, boolean) IS 'A company''s products (2990 or CAR) as Marketing tells them: its series, its products (on or off, series, whether a story is written and published), the names a story''s items are offered. No cost, no margin.';
COMMENT ON FUNCTION public.mkt_product(text, text) IS 'One product of 2990 or CAR as Marketing writes it, by its id, name or code: what SKU Master knows, series, story, spec, photos, customers'' homes, published or not. No cost, no margin.';

-- ── Who may call what ───────────────────────────────────────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.mkt_product_word(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_brand(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_pos(text[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_lib(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_rows(uuid, text, text[], boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_file(jsonb, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_shots(jsonb, jsonb, jsonb, boolean, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_aside(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_series_price(public.mkt_product_series) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_series_row(public.mkt_product_series) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_floor(uuid, numeric, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_items(jsonb, text[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_secs(jsonb, text[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_spec(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_sweep() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_product_word(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_product_brand(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_product_pos(text[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_product_lib(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_product_rows(uuid, text, text[], boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_product_file(jsonb, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_product_shots(jsonb, jsonb, jsonb, boolean, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_product_aside(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_product_series_price(public.mkt_product_series) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_product_series_row(public.mkt_product_series) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_product_floor(uuid, numeric, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_product_items(jsonb, text[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_product_secs(jsonb, text[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_product_spec(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_product_sweep() TO service_role;

REVOKE ALL ON FUNCTION public.mkt_product_list(text, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_product(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_product_save(text, text, integer, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_product_put(text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_product_drop(text, text, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_product_series_save(text, uuid, integer, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_product_series_drop(uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_product_name(text, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_product_list(text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_product(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_product_save(text, text, integer, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_product_put(text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_product_drop(text, text, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_product_series_save(text, uuid, integer, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_product_series_drop(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_product_name(text, text, text, boolean) TO authenticated;

-- ── Its page ────────────────────────────────────────────────────────────────────────────────────────────────────────
INSERT INTO public.permission_page_tabs (page, tab_id) VALUES ('/marketing/product', 'mkt.projects')
ON CONFLICT DO NOTHING;

NOTIFY pgrst, 'reload schema';

COMMIT;
