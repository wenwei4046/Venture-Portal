-- 20261227223000_marketing_stories_to_the_pos.sql
-- 2026-12-27 — Marketing View v2, Product: the second round, in the user's own words.
--   "这个 publish 谁都可以，但是要放一个通知给 manager 和 assistant manager，让他们知道." (his 13)
--   "以后所有的 product story 都透过这边写，然后串联过去 pos system 那边。我会删除掉在 pos system 那边写 product story 的 function." (his 15)
--
-- 1. PUBLISHED, THE MANAGERS ARE TOLD. Whoever has Edit publishes, as before; Marketing's own people who hold Marketing · Manage hear
-- it (a notice, mkt_product), never the one who pressed, the same news once within the hour. Taken back: nobody is told.
--
-- 2. THE STORIES ARE WRITTEN HERE, THE 2990 POS READS THEM (GET /api/pos/v1/stories, docs/pos-sync/contract.md). Nothing is sent to it:
-- it asks, twice a minute, with the key it has. An answer is what a customer may read, in the POS's own shape of a story — no
-- draft, no home without its owner's yes, nobody's name —, with what was taken back. A sentence being typed waits until it rests, a
-- story whose photos are being copied until they are; a yes taken back never waits.
--
-- THE SWITCH is pos_feed_state.reads_since. NULL: as until today — the POS's feed is read, and a product nobody wrote on here shows
-- the POS's story. It turns by itself, in the moment the POS says that it HAS the answer it was given last (it sends its version
-- back): then the POS's stories become ours word for word (mkt_product_take_over), and from there on they are written here alone.
-- A look by hand turns nothing. What the POS still pushes after that is taken in as before, for the report; a story somebody
-- changed there meanwhile is kept on its product and shown, never taken over by itself (pos_stories_heard).
-- Turned back, for good — the POS is given nothing more, whatever it asks —, and open again (NULL):
--   UPDATE public.pos_feed_state SET reads_since = 'infinity', given = NULL WHERE feed = 'product-stories';
--
-- WHAT A TABLET SHOWS OF A PRICE GOES BY *PUBLISH* ALONE. In the POS a product's series says which of its prices stands on the
-- story — 2,990, 3,990, from 4,990 or a price of its own, none —, and no order reads that. The series and the price a product was
-- last published at stand beside it (out_series, out_price); words go as they are typed, these two with the next press.
--
-- PHOTOS. A tablet cannot sign in: the public bucket product-stories holds a copy of each photo a published story shows, under a name
-- of its own that nothing tells (mkt_product_copies), and nothing else — no draft's, no home's without a yes. Shown no more, the copy
-- goes: a home's, and those of a story taken back, at once; another once the tablets have the story without it. A photo that came
-- from the POS stays where it is, at the POS's address.
--
--   mkt_product_tablets   what the POS was given of each product, and what it says it has
--   mkt_product_copies    the public copies
--   service role alone:   pos_stories_read (the answer), pos_stories_heard (what the POS pushes)
--   Edit, and the hourly job:  mkt_product_copies(key, done) — what is to be copied and what is to go
--
-- Seven live functions change, by statements swapped in PRODUCTION's body (read 2026-12-27, md5(prosrc) without its CRs; all of them
-- 20261227110000's):
--   mkt_product_save(text,text,integer,jsonb)       b18da3f6e58029c8df4f6cb32c5f4411
--   mkt_product_rows(uuid,text,text[],boolean)      afe421fd2d361c084e2ac1668bfc80de
--   mkt_product(text,text)                          a7003beb0231f2a6fb7593649c96ebe8
--   mkt_product_list(text,boolean)                  6d5e87fd70e3e6bb39c9af7ee917bcf3
--   mkt_product_put(text,jsonb)                     6a791aa9ff315379b4e4306b7277ce45
--   mkt_product_series_price(mkt_product_series)    d03a05276e657cc93b5acce7ae82258a
--   mkt_product_series_row(mkt_product_series)      fc8304372218ace94230b72f4ae49fe3
-- Safe to run twice; the app of before goes on working over it. PGlite: tests/member-sql/validate-marketing-stories-to-the-pos.mjs (both
-- sides: the POS's own SQL, docs/pos-sync/2990s-side/02, reads from this one).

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

-- ── A notice may point at a product ─────────────────────────────────────────────────────────────────────────────────
-- Widened from what the check holds now (others add kinds too): nothing it allowed is dropped.
DO $$
DECLARE
  v_def  text := (SELECT pg_get_constraintdef(c.oid) FROM pg_constraint c WHERE c.conrelid = 'public.app_notifications'::regclass AND c.conname = 'app_notifications_ref_kind_check');
  v_vals text[];
BEGIN
  -- None: a stand-in with no check (the PGlite tests).
  IF v_def IS NOT NULL AND v_def NOT LIKE '%''mkt_product''%' THEN
    v_vals := ARRAY(SELECT DISTINCT btrim(v, '"') FROM regexp_matches(v_def, '''([^'']+)''', 'g') m,
                           unnest(CASE WHEN m[1] LIKE '{%}' THEN string_to_array(btrim(m[1], '{}'), ',') ELSE ARRAY[m[1]] END) v);
    ALTER TABLE public.app_notifications DROP CONSTRAINT app_notifications_ref_kind_check;
    EXECUTE format('ALTER TABLE public.app_notifications ADD CONSTRAINT app_notifications_ref_kind_check CHECK (ref_kind = ANY (ARRAY[%s]))',
                   (SELECT string_agg(quote_literal(x), ', ' ORDER BY x) FROM (SELECT DISTINCT x FROM unnest(v_vals || 'mkt_product'::text) x) y));
  END IF;
END
$$;

-- ── The tables ──────────────────────────────────────────────────────────────────────────────────────────────────────

ALTER TABLE public.pos_feed_state
  ADD COLUMN IF NOT EXISTS reads_since timestamptz,
  ADD COLUMN IF NOT EXISTS read_at     timestamptz,
  ADD COLUMN IF NOT EXISTS given       text;
COMMENT ON COLUMN public.pos_feed_state.reads_since IS 'THE SWITCH: since when the POS reads its stories from here (it said that it has an answer). NULL: it does not, and its own stand on its tablets. infinity: held off — it is given nothing.';
COMMENT ON COLUMN public.pos_feed_state.given IS 'The version of the answer it was given last; read_at: when it asked last.';

ALTER TABLE public.mkt_product_stories
  -- The series and the price of its own it was last published at: what a tablet shows of its price. By whom: 'here' by a press of
  -- Publish; 'pos' as the POS had it when its story became ours; NULL never.
  ADD COLUMN IF NOT EXISTS out_series uuid REFERENCES public.mkt_product_series(id),
  ADD COLUMN IF NOT EXISTS out_price  numeric(15,2) CHECK (out_price >= 0),
  ADD COLUMN IF NOT EXISTS out_by     text CHECK (out_by IN ('here', 'pos')),
  -- Its words are being typed: the tablets keep what they have until they rest. infinity: a yes was taken back, nothing waits until
  -- they have it.
  ADD COLUMN IF NOT EXISTS typed_at   timestamptz;
COMMENT ON COLUMN public.mkt_product_stories.out_series IS 'The series it was last published in, with out_price: what the POS''s tablets show of its price changes with a press of Publish alone (2026-12-27).';
COMMENT ON COLUMN public.mkt_product_stories.kept IS '[{ id, at, by, story, photos, hero, homes, homesOn, seen }]: stories written here and set aside, the newest first; picked again by their id (telling). pos: somebody changed it in the POS after the POS reads from here — shown on its page until it is taken over or left (left).';

-- One published here before this: at the series and the price it stands at.
UPDATE public.mkt_product_stories s SET out_series = s.series_id, out_price = s.price, out_by = 'here'
 WHERE s.published AND NOT s.typed AND s.out_by IS NULL AND s.published_by IS NOT NULL;

SELECT public.audit_register('mkt_product_stories', 'Marketing product stories', 'Marketing', '{marketing}', 'all', p_keys => '{id}', p_labels => '{name}',
  p_ignore => '{rev,updated_at,updated_by,by_name,series_own,telling,typed_at,out_by}', p_omit => '{story,spec,photos,homes,gone,kept,pos_seen}', p_diff => true);

CREATE TABLE IF NOT EXISTS public.mkt_product_tablets (
  -- The ERP's model id. Here once the POS was given it: taken back since, it is named as gone.
  model_key text PRIMARY KEY CHECK (length(model_key) BETWEEN 1 AND 64),
  first_at  timestamptz NOT NULL DEFAULT now(),
  -- What the last answer said of it ('': taken back; NULL: nothing), and what the POS says it has.
  sent      text,
  has       text,
  has_at    timestamptz,
  -- The POS has the answer, but another story than ours stands there: changed in the POS, or one it could not put in.
  other     boolean NOT NULL DEFAULT false,
  -- Asked for by hand: it is put in again.
  again     integer NOT NULL DEFAULT 0,
  -- The words it was given lately, as the POS pushes them back: its own echo is no change made there.
  sums      text[] NOT NULL DEFAULT '{}'
);
COMMENT ON TABLE public.mkt_product_tablets IS 'What the 2990 POS was given of each product''s story, and what it says it has (2026-12-27).';

CREATE TABLE IF NOT EXISTS public.mkt_product_copies (
  -- Its name in the public bucket product-stories: its own, told by nothing.
  name      text PRIMARY KEY CHECK (name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp|mp4|mov|webm)$'),
  model_key text NOT NULL,
  photo     text NOT NULL,
  -- The file it is a copy of, in the bucket marketing.
  source    text NOT NULL,
  -- A customer's home: public only while its owner's yes is there.
  home      boolean NOT NULL DEFAULT false,
  asked_at  timestamptz NOT NULL DEFAULT now(),
  ready_at  timestamptz,
  -- Shown no more: it goes.
  off_at    timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS mkt_product_copies_one ON public.mkt_product_copies (model_key, photo, source) WHERE off_at IS NULL;
COMMENT ON TABLE public.mkt_product_copies IS 'The public copies of the photos a published story shows: a tablet and a customer''s link cannot sign in (2026-12-27).';

ALTER TABLE public.mkt_product_tablets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mkt_product_copies ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mkt_product_tablets, public.mkt_product_copies FROM PUBLIC, anon, authenticated;
SELECT public.audit_register('mkt_product_tablets', 'Product stories on the tablets', 'Marketing', '{}', 'none',
  p_reason => 'What the 2990 POS was given and says it has: written by its questions, twice a minute');
SELECT public.audit_register('mkt_product_copies', 'Product photos'' public copies', 'Marketing', '{}', 'none',
  p_reason => 'Which copy of a photo stands in the public bucket: made and taken away with its story, whose own changes are kept');

-- ── The public bucket ───────────────────────────────────────────────────────────────────────────────────────────────
-- The types are the POS's own: one it has no name for has no copy.
INSERT INTO public.file_buckets (id, public, file_size_limit, allowed_mime_types, backend, public_url)
VALUES ('product-stories', true, 2147483648, ARRAY['image/jpeg', 'image/png', 'image/webp', 'video/mp4', 'video/quicktime', 'video/webm'], 'r2', 'https://cdn.houzsventure.com/product-stories')
ON CONFLICT (id) DO NOTHING;

-- Is it a copy to be made (p_new) — or one that is over, or did not arrive? Asked by the bucket's rules: nothing else goes into it, or out of it.
CREATE OR REPLACE FUNCTION public.mkt_product_copy_may(p_name text, p_new boolean)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN EXISTS (SELECT 1 FROM public.mkt_product_copies c
                  WHERE c.name = p_name AND CASE WHEN p_new THEN c.ready_at IS NULL AND c.off_at IS NULL ELSE c.ready_at IS NULL OR c.off_at IS NOT NULL END);
END
$fn$;

DROP POLICY IF EXISTS mkt_product_copies_make ON public.file_objects;
CREATE POLICY mkt_product_copies_make ON public.file_objects FOR INSERT TO authenticated
  WITH CHECK ((bucket_id = 'product-stories'::text) AND (SELECT public.has_any_action(ARRAY['marketing.edit'::text])) AND public.mkt_product_copy_may(name, true));
DROP POLICY IF EXISTS mkt_product_copies_read ON public.file_objects;
CREATE POLICY mkt_product_copies_read ON public.file_objects FOR SELECT TO authenticated
  USING ((bucket_id = 'product-stories'::text) AND (SELECT public.has_any_action(ARRAY['marketing.view'::text])));
DROP POLICY IF EXISTS mkt_product_copies_drop ON public.file_objects;
CREATE POLICY mkt_product_copies_drop ON public.file_objects FOR DELETE TO authenticated
  USING ((bucket_id = 'product-stories'::text) AND (SELECT public.has_any_action(ARRAY['marketing.edit'::text])) AND public.mkt_product_copy_may(name, false));

-- ── Helpers (nobody's to call) ──────────────────────────────────────────────────────────────────────────────────────

-- The switch: the POS reads its stories from here.
CREATE OR REPLACE FUNCTION public.mkt_pos_reads()
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN EXISTS (SELECT 1 FROM public.pos_feed_state s WHERE s.feed = 'product-stories' AND s.reads_since <= now());
END
$fn$;

-- What the POS itself asks for a series: as its feed told last — a price a series only starts from is no story's —, else as it asked
-- when it was read; and as it stood when the POS began to read from here.
CREATE OR REPLACE FUNCTION public.mkt_product_pos_price(p public.mkt_product_series)
RETURNS numeric
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN coalesce(
    CASE WHEN p.pos_no IS NOT NULL AND NOT p.price_from AND NOT public.mkt_pos_reads() THEN
      (SELECT s.price FROM public.pos_product_stories s WHERE s.series = p.pos_no AND s.price > 0 ORDER BY s.story_updated_at DESC NULLS LAST, s.story_id LIMIT 1) END,
    p.pos_price);
END
$fn$;

-- A series and a price of its own, as one word: what whoever pressed Publish read (`stampOf`, lib/marketing/stories.ts).
CREATE OR REPLACE FUNCTION public.mkt_product_stamp(p_series uuid, p_price numeric)
RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = public
AS $fn$
  SELECT coalesce(p_series::text, '') || '|' || coalesce(trim_scale(p_price)::text, '')
$fn$;

-- What a tablet shows of a product's price: the POS's own figure for its series — a design's own where the series says "from" —, or
-- none: in no series, or in one the POS does not know.
CREATE OR REPLACE FUNCTION public.mkt_product_price_words(p_series uuid, p_price numeric)
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_s public.mkt_product_series;
BEGIN
  SELECT * INTO v_s FROM public.mkt_product_series s WHERE s.id = p_series AND s.pos_no BETWEEN 1 AND 3 AND s.deleted_at IS NULL;
  IF NOT FOUND THEN
    RETURN 'no price';
  END IF;
  RETURN coalesce(CASE WHEN v_s.price_from AND p_price IS NULL THEN 'From ' ELSE '' END || 'RM '
      || to_char(CASE WHEN v_s.price_from THEN coalesce(p_price, public.mkt_product_pos_price(v_s)) ELSE public.mkt_product_pos_price(v_s) END, 'FM999,999,990'), 'no price');
END
$fn$;

-- What is told of a product with "published": where it stands and the price a tablet shows — or what changes of the two since it was
-- last published (`p_was`: it was).
CREATE OR REPLACE FUNCTION public.mkt_product_news(p_was boolean, p_was_series uuid, p_was_price numeric, p_series uuid, p_price numeric)
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_old  text := public.mkt_product_price_words(p_was_series, p_was_price);
  v_new  text := public.mkt_product_price_words(p_series, p_price);
  v_from text := coalesce((SELECT regexp_replace(s.name, '^2990\W?s\s+', '', 'i') FROM public.mkt_product_series s WHERE s.id = p_was_series AND s.deleted_at IS NULL), 'Non-series');
  v_to   text := coalesce((SELECT regexp_replace(s.name, '^2990\W?s\s+', '', 'i') FROM public.mkt_product_series s WHERE s.id = p_series AND s.deleted_at IS NULL), 'Non-series');
BEGIN
  IF NOT coalesce(p_was, false) OR v_old = v_new THEN
    RETURN v_to || ' · ' || v_new;
  END IF;
  RETURN CASE WHEN v_from <> v_to THEN 'Series ' || v_from || ' → ' || v_to || ' · ' ELSE '' END
      || v_old || ' → ' || CASE WHEN v_old LIKE 'RM %' AND v_new LIKE 'RM %' THEN substr(v_new, 4) ELSE v_new END;
END
$fn$;

-- "Mei published 2392" to Marketing's managers: its own people who hold Marketing · Manage — by a cell of their own, or their title's
-- template (as mkt_talk_say reads who may see) —, not whoever pressed. Told once within the hour; a price that changes is always told.
CREATE OR REPLACE FUNCTION public.mkt_product_tell(p_code text, p_key text, p_name text, p_news text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  INSERT INTO public.app_notifications (user_id, kind, title, body, ref_kind, ref_id, data)
  SELECT DISTINCT u.id, 'marketing', left(public.mkt_actor() || ' published ' || p_name, 200), left(p_news, 400), 'mkt_product', p_code || ':' || p_key,
         jsonb_build_object('type', 'published', 'name', p_name, 'by', public.mkt_me_staff())
    FROM public.mkt_roster() r
    JOIN public.users u ON u.id = r.user_id AND u.is_active AND u.id IS DISTINCT FROM auth.uid()
    JOIN public.hr_staff_costs h ON h.id = r.staff_id
    LEFT JOIN public.titles k ON k.id = h.title_id
   WHERE coalesce((SELECT c.scope IS NOT NULL FROM public.user_permission_cells c WHERE c.user_id = u.id AND c.function_key = 'marketing' AND c.action = 'manage' LIMIT 1),
                  EXISTS (SELECT 1 FROM public.permission_template_grants g WHERE g.template_id = k.template_id AND g.function_key = 'marketing' AND g.action = 'manage'))
     AND NOT EXISTS (SELECT 1 FROM public.app_notifications n
                      WHERE n.user_id = u.id AND n.ref_kind = 'mkt_product' AND n.ref_id = p_code || ':' || p_key AND p_news NOT LIKE '% → %' AND n.created_at > now() - interval '1 hour');
END
$fn$;

-- Words as the POS counts their length — a sign outside the common plane is two there —: one too long and it reads the story as empty.
CREATE OR REPLACE FUNCTION public.mkt_product_fit(p text, p_max integer)
RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = public
AS $fn$
  SELECT CASE WHEN length(x.w) + x.two <= p_max THEN x.w ELSE left(x.w, greatest(p_max - x.two, 0)) END
    FROM (SELECT w.w, length(regexp_replace(w.w, '[^\U00010000-\U0010ffff]+', '', 'g')) AS two FROM (SELECT btrim(coalesce(p, ''), E' \t\r\n') AS w) w) x
$fn$;

-- What a customer may read of one product (whole, as mkt_product_rows gives it), in the POS's own shape of a story — its
-- contentSchema: what does not fit that reads as empty there —:
-- { told: { modelId, modelName, category, series, content }, sum, shows: [{ photo, source, ext, home }], bare } — `shows`: the photos of
-- ours it is told with, each under its public copy's name; `bare`: one of them has none yet and is left out of `told`. NULL: nothing
-- of it is for them. `series` NULL: nobody published it here, the POS keeps the series and the price it has. Else both are as they
-- were last published.
CREATE OR REPLACE FUNCTION public.mkt_product_tablet(p_doc jsonb)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_key   text := p_doc ->> 'key';
  v_items jsonb;
  v_secs  jsonb := CASE WHEN jsonb_typeof(p_doc -> 'secs') = 'array' THEN p_doc -> 'secs' END;
  v_homes jsonb;
  v_face  text;
  v_first text;
  v_media jsonb;
  v_shows jsonb;
  v_bare  boolean;
  v_no    smallint;
  v_told  jsonb;
BEGIN
  IF p_doc -> 'live' IS DISTINCT FROM 'true'::jsonb OR p_doc -> 'typed' = 'true'::jsonb THEN
    RETURN NULL;
  END IF;
  -- What says something, and the homes whose owner agreed.
  v_items := (SELECT jsonb_agg(e.v ORDER BY e.o) FROM jsonb_array_elements(p_doc -> 'items') WITH ORDINALITY e(v, o) WHERE e.v ->> 'name' ~ '\S' AND e.v ->> 't' ~ '\S');
  -- Nor one the ERP took off its list: nobody sells it any more.
  IF v_items IS NULL OR NOT EXISTS (SELECT 1 FROM public.erp_product_models e WHERE e.erp_id::text = v_key AND e.erp_company_id = 2 AND e.removed_at IS NULL) THEN
    RETURN NULL;
  END IF;
  v_homes := CASE WHEN p_doc -> 'homesOn' = 'true'::jsonb THEN
    coalesce((SELECT jsonb_agg(e.v ORDER BY e.o) FROM jsonb_array_elements(p_doc -> 'homes') WITH ORDINALITY e(v, o) WHERE e.v -> 'ok' = 'true'::jsonb), '[]'::jsonb) ELSE '[]'::jsonb END;
  -- The picture it is known by, as its page has it (`faceOf`): the main one, else the first its items show, else its first.
  SELECT p.v ->> 'id' INTO v_face
    FROM jsonb_array_elements(p_doc -> 'photos') WITH ORDINALITY p(v, o)
   WHERE p.v ->> 'mime' LIKE 'image/%'
   ORDER BY (p.v ->> 'id' IS NOT DISTINCT FROM p_doc ->> 'hero') DESC,
            (SELECT min(i.o) FROM jsonb_array_elements(p_doc -> 'items') WITH ORDINALITY i(v, o) WHERE i.v ->> 'm' = p.v ->> 'id') NULLS LAST, p.o
   LIMIT 1;
  -- The one the POS comes to by itself where none is named: the first picture its items show.
  SELECT x.id INTO v_first
    FROM jsonb_array_elements(v_items) WITH ORDINALITY i(v, o)
   CROSS JOIN LATERAL (VALUES (1, i.v ->> 'm'), (2, CASE WHEN i.v -> 'two' = 'true'::jsonb THEN i.v ->> 'p1' END)) x(n, id)
    JOIN jsonb_array_elements(p_doc -> 'photos') p(v) ON p.v ->> 'id' = x.id AND p.v ->> 'mime' LIKE 'image/%'
   ORDER BY i.o, x.n
   LIMIT 1;
  -- Every photo and film it shows, by the name a tablet asks for it: the POS's own, or the public copy's.
  WITH shown AS (
    SELECT DISTINCT ON (f.v ->> 'id') f.v ->> 'id' AS id, f.v ->> 'path' AS source, f.v ->> 'mime' AS mime, f.home,
           CASE WHEN f.v ->> 'pos' ~ '^product-stories/[0-9a-f-]{36}\.(jpg|png|webp|mp4|mov|webm)$' THEN f.v ->> 'pos' END AS pos,
           CASE f.v ->> 'mime' WHEN 'image/jpeg' THEN 'jpg' WHEN 'image/png' THEN 'png' WHEN 'image/webp' THEN 'webp'
                WHEN 'video/mp4' THEN 'mp4' WHEN 'video/quicktime' THEN 'mov' WHEN 'video/webm' THEN 'webm' END AS ext
      FROM (SELECT p.v, false AS home FROM jsonb_array_elements(p_doc -> 'photos') p(v)
             WHERE p.v ->> 'id' = v_face
                OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_items) i(v) WHERE p.v ->> 'id' = i.v ->> 'm' OR (i.v -> 'two' = 'true'::jsonb AND p.v ->> 'id' = i.v ->> 'p1'))
                OR EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(v_secs, '[]'::jsonb)) s(v) WHERE s.v ? 'own' AND s.v -> 'hide' IS DISTINCT FROM 'true'::jsonb AND p.v ->> 'id' = s.v ->> 'm')
            UNION ALL
            SELECT h.v, true FROM jsonb_array_elements(v_homes) h(v)) f(v, home)
  ), named AS (
    SELECT s.*, coalesce(s.pos, (SELECT 'product-stories/' || c.name FROM public.mkt_product_copies c
                                  WHERE c.model_key = v_key AND c.photo = s.id AND c.source = s.source AND c.ready_at IS NOT NULL AND c.off_at IS NULL)) AS file
      FROM shown s
  )
  SELECT coalesce(jsonb_object_agg(n.id, jsonb_build_object('key', n.file, 'kind', CASE WHEN n.mime LIKE 'video/%' THEN 'video' ELSE 'image' END)) FILTER (WHERE n.file IS NOT NULL), '{}'::jsonb),
         coalesce(jsonb_agg(jsonb_build_object('photo', n.id, 'source', n.source, 'ext', n.ext, 'home', n.home) ORDER BY n.id) FILTER (WHERE n.pos IS NULL AND n.source IS NOT NULL AND n.ext IS NOT NULL), '[]'::jsonb),
         coalesce(bool_or(n.file IS NULL AND n.source IS NOT NULL AND n.ext IS NOT NULL), false)
    INTO v_media, v_shows, v_bare
    FROM named n;
  -- Published here: the POS's number of the series it was published in, 0 for none, and for one it does not know.
  IF p_doc #>> '{shown,by}' = 'here' THEN
    v_no := coalesce((SELECT s.pos_no FROM public.mkt_product_series s WHERE s.id::text = p_doc #>> '{shown,series}' AND s.pos_no BETWEEN 1 AND 3 AND s.deleted_at IS NULL), 0);
  END IF;
  v_told := jsonb_build_object(
    'modelId', v_key, 'modelName', public.mkt_product_fit(p_doc ->> 'name', 200), 'series', v_no,
    'category', CASE p_doc ->> 'kind' WHEN 'FABRIC_ACCESSORY' THEN 'Sofa Accessory' ELSE initcap(replace(lower(coalesce(p_doc ->> 'kind', 'Other')), '_', ' ')) END,
    'content', jsonb_build_object(
      'draft', false, 'price', CASE WHEN v_no = 3 AND (p_doc #>> '{shown,price}')::numeric BETWEEN 1 AND 9999999 THEN trunc((p_doc #>> '{shown,price}')::numeric)::integer END, 'photos', '[]'::jsonb,
      'hero', CASE WHEN p_doc ->> 'hero' IS NOT NULL OR v_face IS DISTINCT FROM v_first THEN v_media -> v_face END,
      'items', (SELECT jsonb_agg(jsonb_build_object('id', i.v -> 'id', 'name', public.mkt_product_fit(i.v ->> 'name', 200), 'h', public.mkt_product_fit(i.v ->> 'h', 200),
                         't', public.mkt_product_fit(i.v ->> 't', 20000), 'f', public.mkt_product_fit(i.v ->> 'f', 20000), 'two', i.two,
                         'b1', CASE WHEN i.two THEN public.mkt_product_fit(i.v ->> 'b1', 200) ELSE '' END, 'b2', CASE WHEN i.two THEN public.mkt_product_fit(i.v ->> 'b2', 200) ELSE '' END,
                         'm', v_media -> (i.v ->> 'm'), 'p1', CASE WHEN i.two THEN v_media -> (i.v ->> 'p1') END, 'pics', '[]'::jsonb) ORDER BY i.o)
                  FROM (SELECT e.v, e.o, coalesce(e.v -> 'two' = 'true'::jsonb, false) AS two FROM jsonb_array_elements(v_items) WITH ORDINALITY e(v, o)) i),
      -- How its long page is laid out. A hidden section written for the page alone is nobody's to read; an item's says only that it is.
      'sections', CASE WHEN v_secs IS NOT NULL THEN coalesce((
          SELECT jsonb_agg(jsonb_build_object('id', s.v -> 'id', 'lay', s.v -> 'lay', 'tint', s.v -> 'tint', 'hide', s.v -> 'hide', 'h', public.mkt_product_fit(s.v ->> 'h', 200),
                             't', public.mkt_product_fit(s.v ->> 't', 20000), 'm', v_media -> (s.v ->> 'm')) || CASE WHEN s.v ? 'own' THEN jsonb_build_object('own', s.v -> 'own') ELSE '{}'::jsonb END ORDER BY s.o)
            FROM jsonb_array_elements(v_secs) WITH ORDINALITY s(v, o)
           WHERE CASE WHEN s.v ? 'own' THEN s.v -> 'hide' IS DISTINCT FROM 'true'::jsonb ELSE EXISTS (SELECT 1 FROM jsonb_array_elements(v_items) i(v) WHERE i.v -> 'id' = s.v -> 'id') END), '[]'::jsonb) END,
      'homesOn', p_doc -> 'homesOn',
      'homes', coalesce((SELECT jsonb_agg(jsonb_build_object('id', h.v -> 'id', 'no', h.o, 'photo', v_media -> (h.v ->> 'id'), 'area', public.mkt_product_fit(h.v ->> 'area', 200),
                                   'lay', public.mkt_product_fit(h.v ->> 'lay', 200), 'say', public.mkt_product_fit(h.v ->> 'say', 1000), 'ok', true, 'okBy', NULL, 'okAt', NULL) ORDER BY h.o)
                           FROM jsonb_array_elements(v_homes) WITH ORDINALITY h(v, o) WHERE v_media ? (h.v ->> 'id')), '[]'::jsonb)));
  RETURN jsonb_build_object('told', v_told, 'shows', v_shows, 'bare', v_bare,
           'sum', md5(v_told::text || coalesce((SELECT '#' || t.again FROM public.mkt_product_tablets t WHERE t.model_key = v_key AND t.again > 0), '')));
END
$fn$;

-- The same as the POS pushes it back and its receiver keeps it (`customerContent`, lib/pos-sync/stories.ts): by this its own echo is known.
CREATE OR REPLACE FUNCTION public.mkt_product_plain(p_content jsonb)
RETURNS jsonb
LANGUAGE sql IMMUTABLE
SET search_path = public
AS $fn$
  SELECT jsonb_build_object('hero', p_content -> 'hero',
    'items', coalesce((SELECT jsonb_agg(i.v - '{id,two,pics}'::text[] ORDER BY i.o) FROM jsonb_array_elements(p_content -> 'items') WITH ORDINALITY i(v, o)), '[]'::jsonb),
    'homes', coalesce((SELECT jsonb_agg(h.v - '{id,no,ok,okBy,okAt}'::text[] ORDER BY h.o) FROM jsonb_array_elements(p_content -> 'homes') WITH ORDINALITY h(v, o)), '[]'::jsonb))
$fn$;

-- Its public copies: { want: the photos shown that have none yet, off: the names of those over }. One its story shows no more stays
-- until the tablets have the story without it; a home's, one of a story taken back, and one that never arrived do not.
CREATE OR REPLACE FUNCTION public.mkt_product_copy_plan(p_key text, p_tablet jsonb)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_shows jsonb := coalesce(p_tablet -> 'shows', '[]'::jsonb);
BEGIN
  RETURN jsonb_build_object(
    'want', coalesce((SELECT jsonb_agg(w) FROM jsonb_array_elements(v_shows) w
                       WHERE NOT EXISTS (SELECT 1 FROM public.mkt_product_copies c WHERE c.model_key = p_key AND c.photo = w ->> 'photo' AND c.source = w ->> 'source' AND c.ready_at IS NOT NULL AND c.off_at IS NULL)), '[]'::jsonb),
    'off', coalesce((SELECT jsonb_agg(c.name ORDER BY c.name) FROM public.mkt_product_copies c
                      WHERE c.model_key = p_key AND c.off_at IS NULL
                        AND ((c.ready_at IS NULL AND c.asked_at < now() - interval '10 minutes')
                          OR (NOT v_shows @> jsonb_build_array(jsonb_build_object('photo', c.photo, 'source', c.source))
                              AND (p_tablet IS NULL OR c.home OR c.ready_at IS NULL
                                OR NOT EXISTS (SELECT 1 FROM public.mkt_product_tablets t WHERE t.model_key = p_key AND t.has <> '' AND t.has <> p_tablet ->> 'sum'))))), '[]'::jsonb));
END
$fn$;

-- A product as its page reads it, with where its story stands on the tablets once they read from here — `is`: on, on its way (way),
-- another one stands there (other), taken back and not gone yet (leaving), turned off in the POS (off); `at`: when the POS asked last,
-- `quiet`: that is a while ago —, and whether its public copies want making or taking away (`copy`).
CREATE OR REPLACE FUNCTION public.mkt_product_seen(p_doc jsonb)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_t  jsonb;
  v_st public.pos_feed_state;
  v_b  public.mkt_product_tablets;
BEGIN
  IF p_doc IS NULL OR p_doc -> 'typed' = 'true'::jsonb THEN
    RETURN p_doc;
  END IF;
  v_t := public.mkt_product_tablet(p_doc);
  SELECT * INTO v_st FROM public.pos_feed_state s WHERE s.feed = 'product-stories';
  SELECT * INTO v_b FROM public.mkt_product_tablets t WHERE t.model_key = p_doc ->> 'key';
  RETURN p_doc || jsonb_build_object(
    'copy', public.mkt_product_copy_plan(p_doc ->> 'key', v_t) <> '{"want": [], "off": []}'::jsonb
         OR EXISTS (SELECT 1 FROM public.mkt_product_copies c WHERE c.model_key = p_doc ->> 'key' AND c.off_at IS NOT NULL),
    'tablet', CASE WHEN v_st.reads_since <= now() THEN jsonb_build_object('at', v_st.read_at, 'quiet', v_st.read_at < now() - interval '5 minutes', 'is',
      CASE WHEN v_t IS NULL THEN CASE WHEN coalesce(v_b.has, '') <> '' THEN 'leaving' END
           WHEN p_doc -> 'on' IS DISTINCT FROM 'true'::jsonb THEN 'off'
           WHEN v_b.other AND v_b.sent = v_t ->> 'sum' THEN 'other'
           WHEN v_b.has = v_t ->> 'sum' THEN 'on'
           ELSE 'way' END) END);
END
$fn$;

-- ── The functions that were there ───────────────────────────────────────────────────────────────────────────────────

-- What a series costs: as it was typed here, else as the POS asks it.
SELECT pg_temp.swap_check('public.mkt_product_series_price(public.mkt_product_series)',
$q$coalesce(p.price,
    CASE WHEN p.pos_no IS NOT NULL AND NOT p.price_from THEN
      (SELECT s.price FROM public.pos_product_stories s WHERE s.series = p.pos_no AND s.price > 0 ORDER BY s.story_updated_at DESC NULLS LAST, s.story_id LIMIT 1) END,
    p.pos_price);$q$,
$q$coalesce(p.price, public.mkt_product_pos_price(p));$q$);
SELECT pg_temp.swap_check('public.mkt_product_series_row(public.mkt_product_series)',
  $q$'own', p.price IS NOT NULL,$q$, $q$'own', p.price IS NOT NULL, 'asks', public.mkt_product_pos_price(p),$q$);

-- A product: once the POS reads from here there is no story of the POS's beside ours, and a home's yes is given here. With it: what
-- the tablets show of its price (`shown`), and whether somebody changed its story in the POS since (`heard`).
SELECT pg_temp.swap_check('public.mkt_product_rows(uuid, text, text[], boolean)',
  $q$SELECT * FROM public.mkt_product_pos(p_keys) WHERE p_code = '2990'$q$, $q$SELECT * FROM public.mkt_product_pos(p_keys) WHERE p_code = '2990' AND NOT public.mkt_pos_reads()$q$);
SELECT pg_temp.swap_check('public.mkt_product_rows(uuid, text, text[], boolean)',
$q$coalesce(pos.homes, '[]'::jsonb) AS agreed, pos.seen, pos.at AS told_at$q$,
$q$coalesce(pos.homes, '[]'::jsonb) AS agreed, pos.seen, pos.at AS told_at,
             -- What its price on a tablet goes by: as it was last published here, else the series the POS has it in.
             CASE WHEN r.out_by = 'here' THEN jsonb_build_object('by', r.out_by, 'series', os.id, 'price', r.out_price)
                  WHEN pos.key IS NOT NULL THEN jsonb_build_object('by', 'pos', 'series', ps.id)
                  WHEN r.out_by = 'pos' THEN jsonb_build_object('by', r.out_by, 'series', os.id) END AS shown,
             coalesce(r.kept, '[]'::jsonb) @? '$[*] ? (@.pos == true && !exists(@.left))' AS heard$q$);
SELECT pg_temp.swap_check('public.mkt_product_rows(uuid, text, text[], boolean)',
$q$LEFT JOIN public.mkt_product_series rs ON rs.id = r.series_id AND rs.deleted_at IS NULL$q$,
$q$LEFT JOIN public.mkt_product_series rs ON rs.id = r.series_id AND rs.deleted_at IS NULL
        LEFT JOIN public.mkt_product_series os ON os.id = r.out_series AND os.deleted_at IS NULL$q$);
SELECT pg_temp.swap_check('public.mkt_product_rows(uuid, text, text[], boolean)',
  $q$CASE WHEN d.stays @? '$[*].pos' THEN$q$, $q$CASE WHEN d.stays @? '$[*].pos' AND NOT public.mkt_pos_reads() THEN$q$);
SELECT pg_temp.swap_check('public.mkt_product_rows(uuid, text, text[], boolean)',
$q$'live', x.live) || CASE WHEN p_whole THEN$q$,
$q$'live', x.live)
             || CASE WHEN x.typed THEN '{}'::jsonb ELSE jsonb_build_object('shown', x.shown, 'heard', x.heard) END
             || CASE WHEN p_whole THEN$q$);
SELECT pg_temp.swap_check('public.mkt_product_rows(uuid, text, text[], boolean)',
$q$jsonb_build_object('id', e.v -> 'id', 'at', e.v -> 'at', 'by', e.v -> 'by')$q$,
$q$jsonb_build_object('id', e.v -> 'id', 'at', e.v -> 'at', 'by', e.v -> 'by') || jsonb_strip_nulls(jsonb_build_object('pos', e.v -> 'pos', 'left', e.v -> 'left'))$q$);

SELECT pg_temp.swap_check('public.mkt_product(text, text)',
  $q$RETURN public.mkt_product_rows(v_sub.id, v_sub.code, ARRAY[v_key], true) -> 0;$q$, $q$RETURN public.mkt_product_seen(public.mkt_product_rows(v_sub.id, v_sub.code, ARRAY[v_key], true) -> 0);$q$);
SELECT pg_temp.swap_check('public.mkt_product_list(text, boolean)',
  $q$'feed', v_sub.code = '2990',$q$,
  $q$'feed', v_sub.code = '2990', 'tablets', (SELECT s.read_at FROM public.pos_feed_state s WHERE v_sub.code = '2990' AND s.feed = 'product-stories' AND s.reads_since <= now()),$q$);

-- Put in a series: once the POS reads from here, whichever it is was picked here.
SELECT pg_temp.swap_check('public.mkt_product_put(text, jsonb)',
  $q$WHERE v_sub.code = '2990' ORDER BY s.model_erp_id,$q$, $q$WHERE v_sub.code = '2990' AND NOT public.mkt_pos_reads() ORDER BY s.model_erp_id,$q$);
SELECT pg_temp.swap_check('public.mkt_product_put(text, jsonb)',
  $q$v_own := v_ser::text IS DISTINCT FROM v_pos ->> v_key;$q$, $q$v_own := public.mkt_pos_reads() OR v_ser::text IS DISTINCT FROM v_pos ->> v_key;$q$);

-- Written. `pub`: published at the series and the price it stands at — `out`: the two as whoever pressed read them —, and the managers
-- are told. `leave`: a change made in the POS (its id among those kept) is not taken over, and shown no more. `again`: the tablets are to
-- put its story in once more.
SELECT pg_temp.swap_check('public.mkt_product_save(text, text, integer, jsonb)', $q$v_said boolean;$q$, $q$v_said boolean;
  v_news text;$q$);
SELECT pg_temp.swap_check('public.mkt_product_save(text, text, integer, jsonb)',
  $q$FROM public.mkt_product_pos(ARRAY[v_key]) p WHERE v_sub.code = '2990';$q$, $q$FROM public.mkt_product_pos(ARRAY[v_key]) p WHERE v_sub.code = '2990' AND NOT public.mkt_pos_reads();$q$);
SELECT pg_temp.swap_check('public.mkt_product_save(text, text, integer, jsonb)',
  $q$v_r.series_own := v_r.series_id IS DISTINCT FROM v_ps.id;$q$, $q$v_r.series_own := public.mkt_pos_reads() OR v_r.series_id IS DISTINCT FROM v_ps.id;$q$);
SELECT pg_temp.swap_check('public.mkt_product_save(text, text, integer, jsonb)',
  $q$public.mkt_product_shots(p_patch -> 'homes', v_r.homes, v_r.gone, true, coalesce(v_pos.homes, '[]'::jsonb));$q$,
  $q$public.mkt_product_shots(p_patch -> 'homes', v_r.homes, v_r.gone, true, CASE WHEN public.mkt_pos_reads() THEN p_patch -> 'homes' ELSE coalesce(v_pos.homes, '[]'::jsonb) END);$q$);
SELECT pg_temp.swap_check('public.mkt_product_save(text, text, integer, jsonb)',
$q$        v_r.published_at := now();
        v_r.published_by := auth.uid();
      END IF;
      v_r.published := true;$q$,
$q$        v_r.published_at := now();
        v_r.published_by := auth.uid();
      END IF;
      IF v_r.typed THEN
        v_news := CASE WHEN v_r.published IS DISTINCT FROM true THEN v_sub.name END;
      ELSE
        IF p_patch ? 'out' AND p_patch ->> 'out' IS DISTINCT FROM public.mkt_product_stamp(v_r.series_id, v_r.price) THEN
          RAISE EXCEPTION 'Its series or its price changed meanwhile. Look at it again.' USING ERRCODE = '22023';
        END IF;
        IF v_r.price <> trunc(v_r.price) AND EXISTS (SELECT 1 FROM public.mkt_product_series s WHERE s.id = v_r.series_id AND s.price_from) THEN
          RAISE EXCEPTION 'The tablets show whole ringgit.' USING ERRCODE = '22023';
        END IF;
        IF v_r.published IS DISTINCT FROM true OR v_r.out_by IS DISTINCT FROM 'here' OR (v_r.out_series, v_r.out_price) IS DISTINCT FROM (v_r.series_id, v_r.price) THEN
          v_news := public.mkt_product_news(v_r.out_by IS NOT NULL OR v_pos.key IS NOT NULL, CASE WHEN v_r.out_by IS DISTINCT FROM 'here' AND v_pos.key IS NOT NULL THEN v_ps.id ELSE v_r.out_series END,
                      v_r.out_price, v_r.series_id, v_r.price);
        END IF;
        v_r.out_series := v_r.series_id;
        v_r.out_price := v_r.price;
        v_r.out_by := 'here';
      END IF;
      v_r.published := true;$q$);
SELECT pg_temp.swap_check('public.mkt_product_save(text, text, integer, jsonb)',
$q$IF length(v_r.story::text) > 600000 THEN$q$,
$q$IF p_patch ? 'leave' THEN
    v_r.kept := coalesce((SELECT jsonb_agg(CASE WHEN e.v ->> 'id' = p_patch ->> 'leave' THEN e.v || '{"left": true}'::jsonb ELSE e.v END ORDER BY e.o)
                            FROM jsonb_array_elements(v_r.kept) WITH ORDINALITY e(v, o)), '[]'::jsonb);
  END IF;
  IF p_patch ? 'again' THEN
    UPDATE public.mkt_product_tablets t SET again = t.again + 1 WHERE t.model_key = v_key;
  END IF;
  -- Words being typed wait until they rest. A yes taken back does not, nor does anything after it, until the tablets have it.
  v_r.typed_at := CASE
    WHEN v_r.typed_at = 'infinity' OR p_patch -> 'homesOn' = 'false'::jsonb
      OR EXISTS (SELECT 1 FROM public.mkt_product_stories s CROSS JOIN LATERAL jsonb_array_elements(s.homes) e
                  WHERE s.id = v_r.id AND e -> 'ok' = 'true'::jsonb AND NOT v_r.homes @> jsonb_build_array(jsonb_build_object('id', e -> 'id', 'ok', true))) THEN 'infinity'
    WHEN p_patch ?| ARRAY['pub', 'telling', 'photos', 'hero', 'homesOn', 'again'] THEN NULL
    WHEN p_patch ?| ARRAY['items', 'secs', 'homes'] THEN now() ELSE v_r.typed_at END;
  IF length(v_r.story::text) > 600000 THEN$q$);
SELECT pg_temp.swap_check('public.mkt_product_save(text, text, integer, jsonb)',
  $q$published, published_at, published_by, created_by, updated_by, by_name)$q$, $q$published, published_at, published_by, out_series, out_price, out_by, typed_at, created_by, updated_by, by_name)$q$);
SELECT pg_temp.swap_check('public.mkt_product_save(text, text, integer, jsonb)',
  $q$v_r.published_at, v_r.published_by, auth.uid(), auth.uid(), public.mkt_actor());$q$,
  $q$v_r.published_at, v_r.published_by, v_r.out_series, v_r.out_price, v_r.out_by, v_r.typed_at, auth.uid(), auth.uid(), public.mkt_actor());$q$);
SELECT pg_temp.swap_check('public.mkt_product_save(text, text, integer, jsonb)',
  $q$published_by = v_r.published_by, rev = s.rev + 1,$q$,
  $q$published_by = v_r.published_by, out_series = v_r.out_series, out_price = v_r.out_price, out_by = v_r.out_by, typed_at = v_r.typed_at, rev = s.rev + 1,$q$);
SELECT pg_temp.swap_check('public.mkt_product_save(text, text, integer, jsonb)',
$q$PERFORM public.mkt_product_sweep();
  RETURN public.mkt_product_rows(v_sub.id, v_sub.code, ARRAY[v_key], true) -> 0;$q$,
$q$PERFORM public.mkt_product_sweep();
  IF v_news IS NOT NULL THEN
    PERFORM public.mkt_product_tell(v_sub.code, v_key, v_r.name, v_news);
  END IF;
  RETURN public.mkt_product_seen(public.mkt_product_rows(v_sub.id, v_sub.code, ARRAY[v_key], true) -> 0);$q$);

-- ── The public copies ───────────────────────────────────────────────────────────────────────────────────────────────

-- What is to be copied into the public bucket and what is to go from it, for one product — or, for the hourly job, for all: { make:
-- [{ name, from }], drop: [name] }. `p_done`: copies just made; they are shown from now on. One that never arrived is asked for
-- again under another name.
CREATE OR REPLACE FUNCTION public.mkt_product_copies(p_key text DEFAULT NULL, p_done text[] DEFAULT '{}')
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_sub  public.mkt_subsidiaries;
  v_keys text[];
  v_docs jsonb;
  v_key  text;
  v_plan jsonb;
BEGIN
  -- Nobody signed in: the hourly job alone may ask then (nobody else may call it).
  IF auth.uid() IS NOT NULL THEN
    PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Writing a product''s story is not open to your account.');
    IF p_key IS NULL THEN
      RAISE EXCEPTION 'Which product?' USING ERRCODE = '22023';
    END IF;
  END IF;
  SELECT * INTO v_sub FROM public.mkt_subsidiaries s WHERE s.code = '2990';
  PERFORM pg_advisory_xact_lock(hashtext('mkt_product_copies'));
  UPDATE public.mkt_product_copies c SET ready_at = now()
   WHERE c.name = ANY (p_done) AND c.ready_at IS NULL AND c.off_at IS NULL AND EXISTS (SELECT 1 FROM public.file_objects o WHERE o.bucket_id = 'product-stories' AND o.name = c.name);
  v_keys := CASE WHEN p_key IS NOT NULL THEN ARRAY[lower(p_key)]
                 ELSE ARRAY(SELECT s.model_key FROM public.mkt_product_stories s WHERE s.subsidiary_id = v_sub.id AND s.deleted_at IS NULL AND s.published UNION SELECT c.model_key FROM public.mkt_product_copies c) END;
  v_docs := public.mkt_product_rows(v_sub.id, v_sub.code, v_keys, true);
  FOREACH v_key IN ARRAY v_keys LOOP
    v_plan := public.mkt_product_copy_plan(v_key, public.mkt_product_tablet((SELECT e FROM jsonb_array_elements(v_docs) e WHERE e ->> 'key' = v_key)));
    UPDATE public.mkt_product_copies c SET off_at = now() WHERE v_plan -> 'off' ? c.name;
    INSERT INTO public.mkt_product_copies (name, model_key, photo, source, home)
    SELECT gen_random_uuid() || '.' || (w ->> 'ext'), v_key, w ->> 'photo', w ->> 'source', w -> 'home' = 'true'::jsonb FROM jsonb_array_elements(v_plan -> 'want') w
    ON CONFLICT (model_key, photo, source) WHERE off_at IS NULL DO NOTHING;
  END LOOP;
  DELETE FROM public.mkt_product_copies c
   WHERE c.model_key = ANY (v_keys) AND c.off_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.file_objects o WHERE o.bucket_id = 'product-stories' AND o.name = c.name);
  RETURN jsonb_build_object(
    'make', coalesce((SELECT jsonb_agg(jsonb_build_object('name', c.name, 'from', c.source) ORDER BY c.asked_at, c.name) FROM public.mkt_product_copies c
                       WHERE c.model_key = ANY (v_keys) AND c.ready_at IS NULL AND c.off_at IS NULL), '[]'::jsonb),
    'drop', coalesce((SELECT jsonb_agg(c.name ORDER BY c.name) FROM public.mkt_product_copies c WHERE c.model_key = ANY (v_keys) AND c.off_at IS NOT NULL), '[]'::jsonb));
END
$fn$;

-- ── The POS reads ───────────────────────────────────────────────────────────────────────────────────────────────────

-- In the moment the POS reads from here: its own stories, as its feed has them, become ours, word for word, published as they stand
-- on its tablets. One written here and published stays: it is what the tablets are given. One written here that is a draft while the
-- POS tells another is set aside, never lost: no story goes from a tablet by this. Answers how many it took.
CREATE OR REPLACE FUNCTION public.mkt_product_take_over()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_sub  public.mkt_subsidiaries;
  v_r    public.mkt_product_stories;
  v_ps   uuid;
  v_name text;
  v_kept jsonb;
  v_n    integer := 0;
  p      record;
BEGIN
  SELECT * INTO v_sub FROM public.mkt_subsidiaries s WHERE s.code = '2990';
  -- What the POS asks for its series, as it stands.
  UPDATE public.mkt_product_series s SET pos_price = public.mkt_product_pos_price(s)
   WHERE s.subsidiary_id = v_sub.id AND s.pos_no IS NOT NULL AND s.pos_price IS DISTINCT FROM public.mkt_product_pos_price(s);
  FOR p IN SELECT * FROM public.mkt_product_pos() t ORDER BY t.key LOOP
    SELECT coalesce(nullif(btrim(e.name), ''), e.model_code) INTO v_name FROM public.erp_product_models e WHERE e.erp_id::text = p.key AND e.erp_company_id = 2;
    CONTINUE WHEN v_name IS NULL;
    -- Whoever writes on it just now is through first (mkt_product_save).
    PERFORM pg_advisory_xact_lock(hashtext('mkt_product:2990:' || p.key));
    v_r := NULL;
    SELECT * INTO v_r FROM public.mkt_product_stories s WHERE s.subsidiary_id = v_sub.id AND s.model_key = p.key FOR UPDATE;
    v_ps := (SELECT s.id FROM public.mkt_product_series s WHERE s.subsidiary_id = v_sub.id AND s.pos_no = p.series AND s.deleted_at IS NULL);
    IF v_r.written AND v_r.published AND v_r.story -> 'items' @? '$[*] ? (@.name like_regex "\\S" && @.t like_regex "\\S")' THEN
      -- Its price on the tablets stays the POS's until somebody presses Publish.
      UPDATE public.mkt_product_stories s SET out_series = v_ps, out_by = 'pos' WHERE s.id = v_r.id AND s.out_by IS NULL;
      CONTINUE;
    END IF;
    v_kept := CASE WHEN v_r.written THEN jsonb_build_array(jsonb_build_object('id', v_r.telling, 'at', v_r.updated_at, 'by', v_r.by_name, 'story', v_r.story, 'photos', v_r.photos,
                'hero', v_r.hero, 'homes', v_r.homes, 'homesOn', v_r.homes_on, 'seen', v_r.pos_seen)) ELSE '[]'::jsonb END || coalesce(v_r.kept, '[]'::jsonb);
    INSERT INTO public.mkt_product_stories AS s (subsidiary_id, model_key, name, series_id, written, pos_seen, story, photos, hero, homes, homes_on, published, published_at, out_series, out_by)
    VALUES (v_sub.id, p.key, left(v_name, 200), v_ps, true, p.seen, jsonb_build_object('items', p.items, 'secs', NULL), p.photos, p.hero, p.homes, true, true, coalesce(p.at, now()), v_ps, 'pos')
    ON CONFLICT (subsidiary_id, model_key) DO UPDATE
       SET name = EXCLUDED.name, series_id = CASE WHEN s.series_own THEN s.series_id ELSE EXCLUDED.series_id END, written = true, telling = gen_random_uuid(), pos_seen = EXCLUDED.pos_seen, story = EXCLUDED.story,
           photos = EXCLUDED.photos, hero = EXCLUDED.hero, homes = EXCLUDED.homes, homes_on = true, kept = jsonb_path_query_array(v_kept, '$[0 to 9]'),
           -- The eleventh goes, its photos as if they had just been taken off.
           gone = s.gone || coalesce((SELECT jsonb_agg(e || jsonb_build_object('off', now())) FROM jsonb_array_elements(public.mkt_product_aside(jsonb_path_query_array(v_kept, '$[10 to last]'))) e), '[]'::jsonb),
           published = true, published_at = CASE WHEN s.published THEN s.published_at ELSE EXCLUDED.published_at END,
           out_series = EXCLUDED.out_series, out_price = NULL, out_by = 'pos', typed_at = NULL, rev = s.rev + 1, updated_at = now(), updated_by = NULL, by_name = NULL;
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END
$fn$;

-- What 2990's stories are to whoever reads the feed's own table (the report, Performance): once the POS reads from here, what its
-- tablets were given, whether it still pushes them back or not.
CREATE OR REPLACE FUNCTION public.pos_stories_mirror(p_stories jsonb, p_gone jsonb)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_sub  uuid := (SELECT s.id FROM public.mkt_subsidiaries s WHERE s.code = '2990');
  v_base text := coalesce((SELECT s.media_base FROM public.pos_product_stories s WHERE s.media_base IS NOT NULL ORDER BY s.story_updated_at DESC NULLS LAST LIMIT 1),
                          'https://api.2990shome.com/product-stories/media');
  d      jsonb;
BEGIN
  DELETE FROM public.pos_product_stories s WHERE p_gone ? s.model_erp_id;
  FOR d IN SELECT e FROM jsonb_array_elements(p_stories) e LOOP
    INSERT INTO public.pos_product_stories AS s (story_id, model_erp_id, model_name, category, series, content, media_base, story_updated_at)
    VALUES (coalesce((SELECT x.story_id FROM public.pos_product_stories x WHERE x.model_erp_id = d ->> 'modelId' ORDER BY x.story_updated_at DESC NULLS LAST, x.story_id LIMIT 1), d ->> 'modelId'),
            d ->> 'modelId', d ->> 'modelName', d ->> 'category', nullif((d ->> 'series')::smallint, 0), public.mkt_product_plain(d -> 'content'), v_base, (d ->> 'updatedAt')::timestamptz)
    ON CONFLICT (story_id) DO UPDATE
       SET model_name = EXCLUDED.model_name, category = EXCLUDED.category, content = EXCLUDED.content, story_updated_at = EXCLUDED.story_updated_at, updated_at = now(),
           -- None said here: as the POS has it.
           series = CASE WHEN d ->> 'series' IS NULL THEN s.series ELSE EXCLUDED.series END;
    UPDATE public.pos_product_stories s
       SET price = (SELECT coalesce(CASE WHEN r.price_from THEN (d #>> '{content,price}')::numeric END, public.mkt_product_pos_price(r))
                      FROM public.mkt_product_series r WHERE r.subsidiary_id = v_sub AND r.pos_no = s.series)
     WHERE s.model_erp_id = d ->> 'modelId' AND d ->> 'series' IS NOT NULL;
  END LOOP;
END
$fn$;

-- The answer to the POS: { version, same: true } while it has it already (p_have), else { version, stories, gone } — every story a
-- customer may read, whole, and the products whose story was taken back. What is in neither — a story being typed, or whose photos
-- are being copied — stays as it is there. p_have is sent once that answer was PUT IN, and says so: this is what turns the switch, and
-- what the page's "On the tablets" goes by; p_not: the products for which another story than ours stands there all the same.
-- { off: true }: it is held off. Asked by the service role alone.
CREATE OR REPLACE FUNCTION public.pos_stories_read(p_have text DEFAULT NULL, p_not text[] DEFAULT '{}')
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_st      public.pos_feed_state;
  v_sub     public.mkt_subsidiaries;
  v_not     text[] := coalesce(p_not, '{}');
  v_turned  boolean := false;
  v_told    text[] := '{}';
  v_stories jsonb := '[]'::jsonb;
  v_gone    jsonb := '[]'::jsonb;
  v_version text;
  v_new     integer;
  v_off     integer;
  v_t       jsonb;
  d         jsonb;
BEGIN
  SELECT * INTO v_st FROM public.pos_feed_state s WHERE s.feed = 'product-stories' FOR UPDATE;
  SELECT * INTO v_sub FROM public.mkt_subsidiaries s WHERE s.code = '2990';
  IF v_st.feed IS NULL OR v_sub.id IS NULL THEN
    RAISE EXCEPTION 'The POS has no feed here.' USING ERRCODE = 'P0002';
  END IF;
  IF v_st.reads_since = 'infinity' THEN
    RETURN '{"off": true}'::jsonb;
  END IF;

  IF p_have = v_st.given THEN
    IF v_st.reads_since IS NULL THEN
      PERFORM public.mkt_product_take_over();
      UPDATE public.pos_feed_state SET reads_since = now() WHERE feed = 'product-stories';
      v_turned := true;
    END IF;
    UPDATE public.mkt_product_tablets t
       SET other = t.model_key = ANY (v_not), has = CASE WHEN t.model_key = ANY (v_not) THEN NULL ELSE t.sent END, has_at = now()
     WHERE t.sent IS NOT NULL AND (t.other, t.has) IS DISTINCT FROM (t.model_key = ANY (v_not), CASE WHEN t.model_key = ANY (v_not) THEN NULL ELSE t.sent END);
    -- A yes that was taken back is taken back there too: its words may wait again when they are typed.
    UPDATE public.mkt_product_stories s SET typed_at = NULL
     WHERE s.subsidiary_id = v_sub.id AND s.typed_at = 'infinity' AND s.updated_at <= v_st.read_at
       AND EXISTS (SELECT 1 FROM public.mkt_product_tablets t WHERE t.model_key = s.model_key AND t.sent IS NOT NULL);
  END IF;

  FOR d IN
    SELECT e FROM jsonb_array_elements(public.mkt_product_rows(v_sub.id, v_sub.code,
             ARRAY(SELECT s.model_key FROM public.mkt_product_stories s WHERE s.subsidiary_id = v_sub.id AND s.deleted_at IS NULL AND s.published
                   UNION SELECT t.model_erp_id FROM public.pos_product_stories t WHERE NOT public.mkt_pos_reads()), true)) e
     ORDER BY e ->> 'key'
  LOOP
    v_t := public.mkt_product_tablet(d);
    CONTINUE WHEN v_t IS NULL;
    v_told := v_told || (d ->> 'key');
    CONTINUE WHEN EXISTS (SELECT 1 FROM public.mkt_product_stories s
                           WHERE s.subsidiary_id = v_sub.id AND s.model_key = d ->> 'key' AND s.typed_at IS DISTINCT FROM 'infinity'
                             AND (s.typed_at > now() - interval '20 seconds' OR (v_t -> 'bare' = 'true'::jsonb AND s.updated_at > now() - interval '10 minutes')));
    v_stories := v_stories || jsonb_build_array((v_t -> 'told') || jsonb_build_object('stamp', v_t -> 'sum', 'rev', d -> 'rev', 'updatedAt', coalesce(d ->> 'at', d #>> '{pos,at}')));
  END LOOP;
  -- Taken back since it was given. Until the POS reads from here, what it takes off its tablets is its own.
  IF public.mkt_pos_reads() THEN
    v_gone := coalesce((SELECT jsonb_agg(t.model_key ORDER BY t.model_key) FROM public.mkt_product_tablets t WHERE t.model_key <> ALL (v_told)), '[]'::jsonb);
  END IF;
  v_version := md5(coalesce((SELECT string_agg((s ->> 'modelId') || ':' || (s ->> 'stamp'), ',' ORDER BY s ->> 'modelId') FROM jsonb_array_elements(v_stories) s), '') || '|' || v_gone::text);

  IF v_turned OR (v_version IS DISTINCT FROM v_st.given AND public.mkt_pos_reads()) THEN
    PERFORM public.pos_stories_mirror(v_stories, v_gone);
  END IF;
  IF v_version IS DISTINCT FROM v_st.given THEN
    v_new := (SELECT count(*) FROM jsonb_array_elements(v_stories) s WHERE NOT EXISTS (SELECT 1 FROM public.mkt_product_tablets t WHERE t.model_key = s ->> 'modelId' AND (s ->> 'stamp') IN (t.sent, t.has)));
    v_off := (SELECT count(*) FROM public.mkt_product_tablets t WHERE v_gone ? t.model_key AND '' NOT IN (coalesce(t.sent, '-'), coalesce(t.has, '-')));
    UPDATE public.mkt_product_tablets t SET sent = CASE WHEN v_gone ? t.model_key THEN '' END
     WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_stories) s WHERE s ->> 'modelId' = t.model_key);
    INSERT INTO public.mkt_product_tablets AS t (model_key, sent, sums)
    SELECT s ->> 'modelId', s ->> 'stamp', ARRAY[md5(public.mkt_product_plain(s -> 'content')::text)] FROM jsonb_array_elements(v_stories) s
    ON CONFLICT (model_key) DO UPDATE SET sent = EXCLUDED.sent, sums = (EXCLUDED.sums || array_remove(t.sums, EXCLUDED.sums[1]))[1:60];
    UPDATE public.pos_feed_state SET given = v_version, read_at = now() WHERE feed = 'product-stories';
    -- Noted when something is news; a log that fails takes no answer with it.
    IF v_new > 0 OR v_off > 0 THEN
      BEGIN
        INSERT INTO public.erp_sync_events (doc_no, status, message, snapshot_at)
        VALUES ('stories-to-pos', 'applied', concat_ws(', ', CASE WHEN v_new > 0 THEN v_new || ' product stor' || CASE WHEN v_new = 1 THEN 'y' ELSE 'ies' END || ' given to the POS' END,
                 CASE WHEN v_off > 0 THEN v_off || ' taken back' END), now());
      EXCEPTION WHEN OTHERS THEN
        NULL;
      END;
    END IF;
  ELSIF v_st.read_at IS NULL OR v_st.read_at < now() - interval '1 minute' THEN
    UPDATE public.pos_feed_state SET read_at = now() WHERE feed = 'product-stories';
  END IF;
  RETURN jsonb_build_object('version', v_version) || CASE WHEN p_have = v_version THEN '{"same": true}'::jsonb ELSE jsonb_build_object('stories', v_stories, 'gone', v_gone) END;
END
$fn$;

-- What the POS pushes, taken in as before (ingest_pos_product_stories). Once it reads from here, a story that says something else than
-- it was given was changed there, in the editor that is to close: it is kept on its product — the latest one of them —, and its page
-- says so until somebody takes it over or leaves it. Never by itself, and never lost.
CREATE OR REPLACE FUNCTION public.pos_stories_heard(p_batch jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_sub   public.mkt_subsidiaries;
  v_keys  text[] := '{}';
  v_names text[] := '{}';
  v_name  text;
  v_out   jsonb;
  p       record;
BEGIN
  PERFORM 1 FROM public.pos_feed_state s WHERE s.feed = 'product-stories' FOR UPDATE;
  IF public.mkt_pos_reads() AND jsonb_typeof(p_batch -> 'stories') = 'array' THEN
    v_keys := ARRAY(SELECT DISTINCT e ->> 'modelId' FROM jsonb_array_elements(p_batch -> 'stories') e
                     WHERE jsonb_typeof(e -> 'content') = 'object'
                       AND NOT EXISTS (SELECT 1 FROM public.mkt_product_tablets t WHERE t.model_key = e ->> 'modelId' AND md5((e -> 'content')::text) = ANY (t.sums))
                       -- As it stood here already: nothing was changed since.
                       AND NOT EXISTS (SELECT 1 FROM public.pos_product_stories s WHERE s.model_erp_id = e ->> 'modelId' AND s.content = e -> 'content'));
  END IF;
  v_out := public.ingest_pos_product_stories(p_batch);
  IF v_out ->> 'outcome' IS DISTINCT FROM 'applied' OR v_keys = '{}' THEN
    RETURN v_out;
  END IF;
  SELECT * INTO v_sub FROM public.mkt_subsidiaries s WHERE s.code = '2990';
  FOR p IN SELECT * FROM public.mkt_product_pos(v_keys) t ORDER BY t.key LOOP
    SELECT coalesce(nullif(btrim(e.name), ''), e.model_code) INTO v_name FROM public.erp_product_models e WHERE e.erp_id::text = p.key AND e.erp_company_id = 2;
    -- Seen already, taken over or left: pushed again beside another's change it is no news.
    CONTINUE WHEN v_name IS NULL OR EXISTS (SELECT 1 FROM public.mkt_product_stories s CROSS JOIN LATERAL jsonb_array_elements(s.kept) e
                                             WHERE s.subsidiary_id = v_sub.id AND s.model_key = p.key AND e -> 'pos' = 'true'::jsonb AND e ->> 'seen' = p.seen);
    PERFORM pg_advisory_xact_lock(hashtext('mkt_product:2990:' || p.key));
    INSERT INTO public.mkt_product_stories AS s (subsidiary_id, model_key, name) VALUES (v_sub.id, p.key, left(v_name, 200)) ON CONFLICT (subsidiary_id, model_key) DO NOTHING;
    UPDATE public.mkt_product_stories s
       SET kept = jsonb_path_query_array(jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'at', p.at, 'by', 'the POS', 'pos', true, 'story', jsonb_build_object('items', p.items, 'secs', NULL),
                    'photos', p.photos, 'hero', p.hero, 'homes', p.homes, 'homesOn', true, 'seen', p.seen))
                  || coalesce((SELECT jsonb_agg(e.v ORDER BY e.o) FROM jsonb_array_elements(s.kept) WITH ORDINALITY e(v, o) WHERE e.v -> 'pos' IS DISTINCT FROM 'true'::jsonb), '[]'::jsonb), '$[0 to 10]')
     WHERE s.subsidiary_id = v_sub.id AND s.model_key = p.key;
    v_names := v_names || v_name;
  END LOOP;
  RETURN v_out || jsonb_build_object('changedThere', to_jsonb(v_names));
END
$fn$;

COMMENT ON FUNCTION public.pos_stories_read(text, text[]) IS 'GET /api/pos/v1/stories: 2990''s published stories as a customer may read them, in the POS''s own shape, and what was taken back; or that nothing changed. The POS sends a version back once it has put it in: that turns the switch.';

-- ── Who may call what ───────────────────────────────────────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.mkt_pos_reads() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_pos_price(public.mkt_product_series) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_stamp(uuid, numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_price_words(uuid, numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_news(boolean, uuid, numeric, uuid, numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_tell(text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_fit(text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_tablet(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_plain(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_seen(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_copy_plan(text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_take_over() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.pos_stories_mirror(jsonb, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.pos_stories_read(text, text[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.pos_stories_heard(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_pos_reads(), public.mkt_product_pos_price(public.mkt_product_series), public.mkt_product_stamp(uuid, numeric), public.mkt_product_price_words(uuid, numeric),
  public.mkt_product_news(boolean, uuid, numeric, uuid, numeric), public.mkt_product_tell(text, text, text, text), public.mkt_product_fit(text, integer), public.mkt_product_tablet(jsonb),
  public.mkt_product_plain(jsonb), public.mkt_product_copy_plan(text, jsonb), public.mkt_product_seen(jsonb), public.mkt_product_take_over(), public.pos_stories_mirror(jsonb, jsonb),
  public.pos_stories_read(text, text[]), public.pos_stories_heard(jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.mkt_product_copy_may(text, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_product_copies(text, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_product_copy_may(text, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mkt_product_copies(text, text[]) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
