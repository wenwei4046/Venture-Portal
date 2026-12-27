-- 20261227223000_marketing_products_to_the_pos.sql
-- 2026-12-27 — Marketing View v2, Product: the second round, in the user's own words.
--   "这个 publish 谁都可以，但是要放一个通知给 manager 和 assistant manager，让他们知道." (his 13)
--   "以后所有的 product story 都透过这边写，然后串联过去 pos system 那边。我会删除掉在 pos system 那边写 product story 的 function." (his 15)
--   "Marketing View 送去 2990 POS 的不只是 story，spec 等产品资料（spec、story、category）也要送过去，POS 以 Marketing View 这边为准，不要两边各写一份。
--    价钱、combo、哪个尺寸和 compartment 有卖，还是由 POS（Modular）决定，Marketing View 不要改这些。" (the same day, 17:12)
--
-- 1. PUBLISHED, THE MANAGERS ARE TOLD. Whoever has Edit publishes, as before; Marketing's own people who hold Marketing · Manage hear
-- it (a notice, mkt_product), never the one who pressed, the same news once within the hour. Taken back: nobody is told.
--
-- 2. 2990'S PRODUCTS ARE WRITTEN HERE, ITS POS READS THEM (GET /api/pos/v1/products, docs/pos-sync/contract.md): of each product what
-- is published of it — its spec, its story with the long page, photos and homes, its kind and its series — and the words of the three
-- series. Nothing is sent to it: it asks, with the key it has. An answer is what a customer may read: no draft, no home without its
-- owner's yes, nobody's name; and what was taken back. A sentence being typed waits until it rests, a story whose photos are being
-- copied until they are; a yes taken back never waits.
--
-- PRICES ARE THE POS'S ALONE. No answer has one: not a series', not a design's own. It goes on telling them (POST …/product-stories,
-- `prices`), here they are shown as it has them, and mkt_product_save and mkt_product_series_save take none for 2990. Which sizes,
-- modules, legs and fabrics it sells is its own too: SKU Master's facts are read here and never go back.
--
-- A SERIES GOES BY *PUBLISH*, a tablet's price going by the series. What a product was last published in stands beside it
-- (out_series), and whether it had a story then (out_story): words go as they are typed, a series and a first story with the next
-- press. One with nothing published goes with the series somebody picked for it here, and with nothing else; one nobody touched is not
-- named at all.
--
-- THE SWITCH is pos_feed_state.reads_since. NULL: as until today — the POS's feed is read, and a product nobody wrote on here shows
-- the POS's story, its series' words and places are the POS's until somebody here says otherwise. It turns by itself, in the moment
-- the POS says that it HAS the answer it was given last (it sends its version back): then the POS's stories become ours word for word
-- (mkt_product_take_over), so that nothing on a tablet changes by it, and from there on all of this is written here alone: the POS
-- takes no edit any more, and what it pushes is read for its prices alone. Only a POS that tells its prices apart turns it — the
-- version of it that reads —; a look by hand turns nothing.
-- Turned back, for good — the POS is given nothing more, whatever it asks —, and open again (NULL):
--   UPDATE public.pos_feed_state SET reads_since = 'infinity', given = NULL, first_read_at = NULL WHERE feed = 'product-stories';
-- What only this page knows of the turning: a home's yes that was taken back, here or there, stays taken back (withdrawn), and a spec that
-- was a draft beside the POS's story waits for Publish (held).
--
-- PHOTOS. A tablet cannot sign in: the public bucket product-stories holds a copy of each photo a published story shows, under a name
-- of its own that nothing tells (mkt_product_copies), and nothing else — no draft's, no home's without a yes, none at all before the POS
-- asked for the first time (its question has them made) nor while it is held off. Shown no more, the copy
-- goes: a home's, and those of a story taken back, at once; another once the tablets have the story without it. A photo that came
-- from the POS stays where it is, at the POS's address.
--
--   mkt_product_tablets   what the POS was given of each product, and what it says it has
--   mkt_product_copies    the public copies
--   service role alone:   pos_products_read (the answer), pos_feed_heard (what the POS pushes)
--   Edit, and the hourly job:  mkt_product_copies(key, done) — what is to be copied and what is to go
--
-- Six live functions change, by statements swapped in PRODUCTION's body (read 2026-12-27, md5(prosrc) without its CRs; all of them
-- 20261227110000's):
--   mkt_product_save(text,text,integer,jsonb)         b18da3f6e58029c8df4f6cb32c5f4411
--   mkt_product_rows(uuid,text,text[],boolean)        afe421fd2d361c084e2ac1668bfc80de
--   mkt_product(text,text)                            a7003beb0231f2a6fb7593649c96ebe8
--   mkt_product_put(text,jsonb)                       6a791aa9ff315379b4e4306b7277ce45
--   mkt_product_series_price(mkt_product_series)      d03a05276e657cc93b5acce7ae82258a
--   mkt_product_series_save(text,uuid,integer,jsonb)  88aea43772559ef1a98738600c9677bf
-- Safe to run twice; the app of before goes on working over it. PGlite: tests/member-sql/validate-marketing-products-to-the-pos.mjs (both
-- sides: the POS's own SQL, docs/pos-sync/2990s-side, reads from this one).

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
  ADD COLUMN IF NOT EXISTS given       text,
  ADD COLUMN IF NOT EXISTS looked_at   timestamptz,
  ADD COLUMN IF NOT EXISTS prices      jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS first_read_at timestamptz;
COMMENT ON COLUMN public.pos_feed_state.reads_since IS 'THE SWITCH: since when the POS reads its products from here (it said that it has an answer). NULL: it does not, and what was written there stands on its tablets. infinity: held off — it is given nothing.';
COMMENT ON COLUMN public.pos_feed_state.given IS 'The version of the answer it was given last; read_at: when it asked last; looked_at: when everything was looked through last, nothing of it waiting.';
COMMENT ON COLUMN public.pos_feed_state.first_read_at IS 'When the POS asked for its products for the first time: until then no photo has a public copy.';
COMMENT ON COLUMN public.pos_feed_state.prices IS 'What the POS asks, as it told last: { series: { "1": 2990, … }, products: { "<model id>": a design''s own price } }. Its alone to say.';

ALTER TABLE public.mkt_product_stories
  -- The series it was last published in, and whether it had a story then: what a tablet shows changes with a press of Publish. Whose
  -- series that is: 'here' it was picked here, 'pos' it is the one the POS has it in; NULL: never published here, nor taken over.
  ADD COLUMN IF NOT EXISTS out_series uuid REFERENCES public.mkt_product_series(id),
  ADD COLUMN IF NOT EXISTS out_story  boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS out_by     text CHECK (out_by IN ('here', 'pos')),
  -- Its words are being typed: the tablets keep what they have until they rest. infinity: a yes was taken back, nothing waits until
  -- they have it.
  ADD COLUMN IF NOT EXISTS typed_at   timestamptz,
  -- The series the POS has it in, story or no story, as it told last: what is picked here is another (series_own), or the same.
  ADD COLUMN IF NOT EXISTS pos_series uuid REFERENCES public.mkt_product_series(id),
  -- The homes whose yes was taken back, here or in the POS, or that were taken off: by their id, their file or the Library's. No earlier
  -- story of it brings that yes back, only a new one does.
  ADD COLUMN IF NOT EXISTS withdrawn text[] NOT NULL DEFAULT '{}',
  -- Its spec was a draft when the POS's story became ours, published as it stood: the spec waits for a press of Publish.
  ADD COLUMN IF NOT EXISTS held boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.mkt_product_stories.out_series IS 'The series it was last published in: the POS''s tablets show it, and the price that goes with it, by a press of Publish alone (2026-12-27).';

-- One published here before this: in the series it stands in.
DO $$
BEGIN
  -- None: Marketing's own tables stand alone (the PGlite suites).
  IF to_regclass('public.pos_product_stories') IS NOT NULL THEN
    UPDATE public.mkt_product_stories s
       SET out_series = s.series_id, out_by = CASE WHEN s.series_own THEN 'here' ELSE 'pos' END,
           out_story = CASE WHEN s.written THEN s.story -> 'items' @? '$[*] ? (@.name like_regex "\\S" && @.t like_regex "\\S")' ELSE EXISTS (SELECT 1 FROM public.pos_product_stories t WHERE t.model_erp_id = s.model_key) END
     WHERE s.published AND NOT s.typed AND s.out_by IS NULL AND s.published_by IS NOT NULL;
  END IF;
END
$$;
-- A price of 2990's is the POS's to say: none typed here stands before it (none was, when this was written).
UPDATE public.mkt_product_stories s SET price = NULL WHERE s.price IS NOT NULL AND s.subsidiary_id = (SELECT c.id FROM public.mkt_subsidiaries c WHERE c.code = '2990');
UPDATE public.mkt_product_series s SET price = NULL WHERE s.price IS NOT NULL AND s.subsidiary_id = (SELECT c.id FROM public.mkt_subsidiaries c WHERE c.code = '2990');

SELECT public.audit_register('mkt_product_stories', 'Marketing product stories', 'Marketing', '{marketing}', 'all', p_keys => '{id}', p_labels => '{name}',
  p_ignore => '{rev,updated_at,updated_by,by_name,series_own,telling,typed_at,out_by,out_story,pos_series,withdrawn,held}', p_omit => '{story,spec,photos,homes,gone,kept,pos_seen,withdrawn}', p_diff => true);

CREATE TABLE IF NOT EXISTS public.mkt_product_tablets (
  -- The ERP's model id. Here once the POS was given it: taken back since, it is named as gone.
  model_key text PRIMARY KEY CHECK (length(model_key) BETWEEN 1 AND 64),
  first_at  timestamptz NOT NULL DEFAULT now(),
  -- What the last answer said of it, and what the POS says it has. '': taken back; NULL: nothing; one that begins with s: the series
  -- it stands in, and no word.
  sent      text,
  has       text,
  has_at    timestamptz,
  -- The POS has the answer, but could not put this one in: it goes on having what `has` says.
  other     boolean NOT NULL DEFAULT false,
  -- A word of it was given once: not told any more, it is named as gone in every answer, for good — whatever the POS missed meanwhile.
  told      boolean NOT NULL DEFAULT false
);
COMMENT ON TABLE public.mkt_product_tablets IS 'What the 2990 POS was given of each product, and what it says it has (2026-12-27).';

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
SELECT public.audit_register('mkt_product_tablets', 'Products on the tablets', 'Marketing', '{}', 'none',
  p_reason => 'What the 2990 POS was given and says it has: written by its questions');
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

-- The switch: the POS reads its products from here.
CREATE OR REPLACE FUNCTION public.mkt_pos_reads()
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN EXISTS (SELECT 1 FROM public.pos_feed_state s WHERE s.feed = 'product-stories' AND s.reads_since <= now());
END
$fn$;

-- What the POS asks for a series: as it says; from the POS of before, which said it with each story alone, as with the last one of it
-- — a price a series only starts from is no story's —; else as it asked when it was read.
CREATE OR REPLACE FUNCTION public.mkt_product_pos_price(p public.mkt_product_series)
RETURNS numeric
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN coalesce(
    (SELECT (s.prices #>> ARRAY['series', p.pos_no::text])::numeric FROM public.pos_feed_state s WHERE s.feed = 'product-stories'),
    CASE WHEN p.pos_no IS NOT NULL AND NOT p.price_from AND NOT public.mkt_pos_reads() THEN
      (SELECT s.price FROM public.pos_product_stories s WHERE s.series = p.pos_no AND s.price > 0 ORDER BY s.story_updated_at DESC NULLS LAST, s.story_id LIMIT 1) END,
    p.pos_price);
END
$fn$;

-- What a tablet shows of the price of a story in a series: the POS's own figure for it — a design's own where the series says "from" —,
-- or none: in no series, or in one the POS does not know.
CREATE OR REPLACE FUNCTION public.mkt_product_price_words(p_series uuid, p_key text)
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_s   public.mkt_product_series;
  v_own numeric;
BEGIN
  SELECT * INTO v_s FROM public.mkt_product_series s WHERE s.id = p_series AND s.pos_no BETWEEN 1 AND 3 AND s.deleted_at IS NULL;
  IF NOT FOUND THEN
    RETURN 'no price';
  END IF;
  IF v_s.price_from THEN
    v_own := (SELECT (s.prices #>> ARRAY['products', p_key])::numeric FROM public.pos_feed_state s WHERE s.feed = 'product-stories');
  END IF;
  RETURN coalesce(CASE WHEN v_s.price_from AND v_own IS NULL THEN 'From ' ELSE '' END || 'RM ' || to_char(coalesce(v_own, public.mkt_product_pos_price(v_s)), 'FM999,999,990'), 'no price');
END
$fn$;

-- What is told of a product with "published": where it stands and what the tablets show of it — or, where it was published before
-- (`p_was`), what of the two changes.
CREATE OR REPLACE FUNCTION public.mkt_product_news(p_key text, p_was boolean, p_was_series uuid, p_was_story boolean, p_series uuid, p_story boolean)
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_old  text := CASE WHEN p_was_story THEN public.mkt_product_price_words(p_was_series, p_key) ELSE 'its spec' END;
  v_new  text := CASE WHEN p_story THEN public.mkt_product_price_words(p_series, p_key) ELSE 'its spec' END;
  v_from text := coalesce((SELECT regexp_replace(s.name, '^2990\W?s\s+', '', 'i') FROM public.mkt_product_series s WHERE s.id = p_was_series AND s.deleted_at IS NULL), 'Non-series');
  v_to   text := coalesce((SELECT regexp_replace(s.name, '^2990\W?s\s+', '', 'i') FROM public.mkt_product_series s WHERE s.id = p_series AND s.deleted_at IS NULL), 'Non-series');
BEGIN
  IF NOT coalesce(p_was, false) THEN
    RETURN v_to || ' · ' || v_new;
  END IF;
  RETURN CASE WHEN v_from <> v_to THEN 'Series ' || v_from || ' → ' || v_to ELSE v_to END || ' · '
      || CASE WHEN v_old = v_new THEN v_new ELSE v_old || ' → ' || CASE WHEN v_old LIKE 'RM %' AND v_new LIKE 'RM %' THEN substr(v_new, 4) ELSE v_new END END;
END
$fn$;

-- "Mei published 2392" to Marketing's managers: its own people who hold Marketing · Manage — by a cell of their own, or their title's
-- template (as mkt_talk_say reads who may see) —, not whoever pressed. Told once within the hour; a change of what the tablets show
-- (→) always is.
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

-- Homes with no yes on any that is named (`p_no`, mkt_product_stories.withdrawn).
CREATE OR REPLACE FUNCTION public.mkt_product_unsay(p_homes jsonb, p_no text[])
RETURNS jsonb
LANGUAGE sql IMMUTABLE
SET search_path = public
AS $fn$
  SELECT coalesce(jsonb_agg(CASE WHEN h.v -> 'ok' = 'true'::jsonb AND p_no && ARRAY[h.v ->> 'id', h.v ->> 'lib', h.v ->> 'path'] THEN h.v || '{"ok": false}'::jsonb ELSE h.v END ORDER BY h.o), '[]'::jsonb)
    FROM jsonb_array_elements(p_homes) WITH ORDINALITY h(v, o)
$fn$;

-- What a customer may read of one product (whole, as mkt_product_rows gives it), its story in the POS's own shape (its contentSchema:
-- what does not fit that reads as empty there) —:
-- { told: { modelId, modelName, category, series, spec, story }, sum, says, shows: [{ photo, source, ext, home }], bare } — `says`: a
-- spec or a story is among it, not its series alone; `shows`: the photos of ours the story is told with, each under its public copy's
-- name; `bare`: one of them has none yet and is left out. NULL: nothing of it is for them.
-- `series`: the POS's number of the one it was last published in — of one with nothing published, of the one it stands in —, where
-- somebody picked it here: 0 for none, and for one the POS does not know. NULL: nobody did, the POS keeps the one it has.
CREATE OR REPLACE FUNCTION public.mkt_product_tablet(p_doc jsonb)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_key   text := p_doc ->> 'key';
  v_live  boolean := p_doc @> '{"live": true}'::jsonb;
  v_rows  jsonb;
  v_items jsonb;
  v_secs  jsonb := CASE WHEN jsonb_typeof(p_doc -> 'secs') = 'array' THEN p_doc -> 'secs' END;
  v_homes jsonb;
  v_face  text;
  v_first text;
  v_media jsonb;
  v_shows jsonb := '[]'::jsonb;
  v_bare  boolean := false;
  v_says  boolean;
  v_no    smallint;
  v_story jsonb;
  v_told  jsonb;
BEGIN
  -- One typed here is in no POS; one the ERP took off its list is sold no more.
  IF p_doc @> '{"typed": true}'::jsonb OR NOT EXISTS (SELECT 1 FROM public.erp_product_models e WHERE e.erp_id::text = v_key AND e.erp_company_id = 2 AND e.removed_at IS NULL) THEN
    RETURN NULL;
  END IF;
  -- A spec that was a draft at the switch waits for the next press, as a story begun since does.
  IF v_live AND NOT p_doc @> '{"shown": {"held": true}}'::jsonb THEN
    v_rows := (SELECT jsonb_agg(jsonb_build_object('name', public.mkt_product_fit(e.v ->> 'name', 100), 'text', public.mkt_product_fit(e.v ->> 'v', 5000)) ORDER BY e.o)
                 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_doc -> 'rows') = 'array' THEN p_doc -> 'rows' ELSE '[]'::jsonb END) WITH ORDINALITY e(v, o)
                WHERE e.v ->> 'name' ~ '\S' AND e.v ->> 'v' ~ '\S');
  END IF;
  -- A story begun since it was published with its spec alone waits for the next press.
  IF v_live AND p_doc @> '{"shown": {"story": true}}'::jsonb THEN
    v_items := (SELECT jsonb_agg(e.v ORDER BY e.o) FROM jsonb_array_elements(p_doc -> 'items') WITH ORDINALITY e(v, o) WHERE e.v ->> 'name' ~ '\S' AND e.v ->> 't' ~ '\S');
  END IF;
  v_says := v_rows IS NOT NULL OR v_items IS NOT NULL;
  IF NOT v_says AND NOT p_doc @> '{"placed": true}'::jsonb THEN
    RETURN NULL;
  END IF;
  IF NOT v_says OR p_doc @> '{"shown": {"by": "here"}}'::jsonb THEN
    v_no := coalesce((SELECT s.pos_no FROM public.mkt_product_series s
                       WHERE s.id::text = CASE WHEN v_says THEN p_doc #>> '{shown,series}' ELSE p_doc ->> 'series' END AND s.pos_no BETWEEN 1 AND 3 AND s.deleted_at IS NULL), 0);
  END IF;

  IF v_items IS NOT NULL THEN
    -- The homes whose owner agreed.
    v_homes := CASE WHEN p_doc @> '{"homesOn": true}'::jsonb THEN
      coalesce((SELECT jsonb_agg(e.v ORDER BY e.o) FROM jsonb_array_elements(p_doc -> 'homes') WITH ORDINALITY e(v, o) WHERE e.v @> '{"ok": true}'::jsonb), '[]'::jsonb) ELSE '[]'::jsonb END;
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
     CROSS JOIN LATERAL (VALUES (1, i.v ->> 'm'), (2, CASE WHEN i.v @> '{"two": true}'::jsonb THEN i.v ->> 'p1' END)) x(n, id)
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
                  OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_items) i(v) WHERE p.v ->> 'id' = i.v ->> 'm' OR (i.v @> '{"two": true}'::jsonb AND p.v ->> 'id' = i.v ->> 'p1'))
                  OR EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(v_secs, '[]'::jsonb)) s(v) WHERE s.v ? 'own' AND NOT s.v @> '{"hide": true}'::jsonb AND p.v ->> 'id' = s.v ->> 'm')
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
    v_story := jsonb_build_object(
      'hero', CASE WHEN p_doc ->> 'hero' IS NOT NULL OR v_face IS DISTINCT FROM v_first THEN v_media -> v_face END,
      'items', (SELECT jsonb_agg(jsonb_build_object('id', i.v -> 'id', 'name', public.mkt_product_fit(i.v ->> 'name', 200), 'h', public.mkt_product_fit(i.v ->> 'h', 200),
                         't', public.mkt_product_fit(i.v ->> 't', 20000), 'f', public.mkt_product_fit(i.v ->> 'f', 20000), 'two', i.two,
                         'b1', CASE WHEN i.two THEN public.mkt_product_fit(i.v ->> 'b1', 200) ELSE '' END, 'b2', CASE WHEN i.two THEN public.mkt_product_fit(i.v ->> 'b2', 200) ELSE '' END,
                         'm', v_media -> (i.v ->> 'm'), 'p1', CASE WHEN i.two THEN v_media -> (i.v ->> 'p1') END) ORDER BY i.o)
                  FROM (SELECT e.v, e.o, e.v @> '{"two": true}'::jsonb AS two FROM jsonb_array_elements(v_items) WITH ORDINALITY e(v, o)) i),
      -- How its long page is laid out. A hidden section written for the page alone is nobody's to read; an item's says only that it is.
      'sections', CASE WHEN v_secs IS NOT NULL THEN coalesce((
          SELECT jsonb_agg(jsonb_build_object('id', s.v -> 'id', 'lay', s.v -> 'lay', 'tint', s.v -> 'tint', 'hide', s.v -> 'hide', 'h', public.mkt_product_fit(s.v ->> 'h', 200),
                             't', public.mkt_product_fit(s.v ->> 't', 20000), 'm', v_media -> (s.v ->> 'm')) || CASE WHEN s.v ? 'own' THEN jsonb_build_object('own', s.v -> 'own') ELSE '{}'::jsonb END ORDER BY s.o)
            FROM jsonb_array_elements(v_secs) WITH ORDINALITY s(v, o)
           WHERE CASE WHEN s.v ? 'own' THEN NOT s.v @> '{"hide": true}'::jsonb ELSE EXISTS (SELECT 1 FROM jsonb_array_elements(v_items) i(v) WHERE i.v -> 'id' = s.v -> 'id') END), '[]'::jsonb) END,
      'homesOn', p_doc -> 'homesOn',
      'homes', coalesce((SELECT jsonb_agg(jsonb_build_object('id', h.v -> 'id', 'no', h.o, 'photo', v_media -> (h.v ->> 'id'), 'area', public.mkt_product_fit(h.v ->> 'area', 200),
                                   'lay', public.mkt_product_fit(h.v ->> 'lay', 200), 'say', public.mkt_product_fit(h.v ->> 'say', 1000), 'ok', true) ORDER BY h.o)
                           FROM jsonb_array_elements(v_homes) WITH ORDINALITY h(v, o) WHERE v_media ? (h.v ->> 'id')), '[]'::jsonb));
  END IF;
  v_told := jsonb_build_object(
    'modelId', v_key, 'modelName', public.mkt_product_fit(p_doc ->> 'name', 200),
    'category', CASE p_doc ->> 'kind' WHEN 'FABRIC_ACCESSORY' THEN 'Sofa Accessory' ELSE initcap(replace(lower(coalesce(p_doc ->> 'kind', 'Other')), '_', ' ')) END,
    'series', v_no, 'spec', coalesce(v_rows, '[]'::jsonb), 'story', v_story);
  RETURN jsonb_build_object('told', v_told, 'sum', CASE WHEN v_says THEN '' ELSE 's' END || md5(v_told::text), 'says', v_says, 'shows', v_shows, 'bare', v_bare);
END
$fn$;

-- A story as the feed's own table keeps one (`customerContent`, lib/pos-sync/stories.ts): what the report and Performance read.
CREATE OR REPLACE FUNCTION public.mkt_product_plain(p_story jsonb)
RETURNS jsonb
LANGUAGE sql IMMUTABLE
SET search_path = public
AS $fn$
  SELECT jsonb_build_object('hero', p_story -> 'hero',
    'items', coalesce((SELECT jsonb_agg(i.v - '{id,two}'::text[] ORDER BY i.o) FROM jsonb_array_elements(p_story -> 'items') WITH ORDINALITY i(v, o)), '[]'::jsonb),
    'homes', coalesce((SELECT jsonb_agg(h.v - '{id,no,ok}'::text[] ORDER BY h.o) FROM jsonb_array_elements(p_story -> 'homes') WITH ORDINALITY h(v, o)), '[]'::jsonb))
$fn$;

-- Its public copies: { want: the photos shown that have none yet, off: the names of those over }. One its story shows no more stays
-- until the tablets have the story without it; a home's, one of a story taken back, and one that never arrived do not. Nothing is copied
-- before the POS asked for the first time; held off, every copy goes.
CREATE OR REPLACE FUNCTION public.mkt_product_copy_plan(p_key text, p_tablet jsonb)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_st    public.pos_feed_state;
  v_held  boolean;
  v_shows jsonb;
BEGIN
  SELECT * INTO v_st FROM public.pos_feed_state s WHERE s.feed = 'product-stories';
  v_held := coalesce(v_st.reads_since = 'infinity', false);
  v_shows := CASE WHEN v_held OR v_st.first_read_at IS NULL THEN '[]'::jsonb ELSE coalesce(p_tablet -> 'shows', '[]'::jsonb) END;
  RETURN jsonb_build_object(
    'want', coalesce((SELECT jsonb_agg(w) FROM jsonb_array_elements(v_shows) w
                       WHERE NOT EXISTS (SELECT 1 FROM public.mkt_product_copies c WHERE c.model_key = p_key AND c.photo = w ->> 'photo' AND c.source = w ->> 'source' AND c.ready_at IS NOT NULL AND c.off_at IS NULL)), '[]'::jsonb),
    'off', coalesce((SELECT jsonb_agg(c.name ORDER BY c.name) FROM public.mkt_product_copies c
                      WHERE c.model_key = p_key AND c.off_at IS NULL
                        AND (v_held OR (c.ready_at IS NULL AND c.asked_at < now() - interval '10 minutes')
                          OR (NOT v_shows @> jsonb_build_array(jsonb_build_object('photo', c.photo, 'source', c.source))
                              AND (jsonb_typeof(p_tablet #> '{told,story}') IS DISTINCT FROM 'object' OR c.home OR c.ready_at IS NULL
                                OR NOT EXISTS (SELECT 1 FROM public.mkt_product_tablets t WHERE t.model_key = p_key AND t.has <> '' AND t.has <> p_tablet ->> 'sum'))))), '[]'::jsonb));
END
$fn$;

-- A product as its page reads it, with where it stands on the tablets once they read from here — `is`: on, on its way (way), one the
-- POS could not put in (other), taken back and not gone yet (leaving), turned off in the POS (off); `at`: when the POS asked last,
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
  IF p_doc IS NULL OR p_doc @> '{"typed": true}'::jsonb THEN
    RETURN p_doc;
  END IF;
  v_t := public.mkt_product_tablet(p_doc);
  SELECT * INTO v_st FROM public.pos_feed_state s WHERE s.feed = 'product-stories';
  SELECT * INTO v_b FROM public.mkt_product_tablets t WHERE t.model_key = p_doc ->> 'key';
  RETURN p_doc || jsonb_build_object(
    'copy', public.mkt_product_copy_plan(p_doc ->> 'key', v_t) <> '{"want": [], "off": []}'::jsonb
         OR EXISTS (SELECT 1 FROM public.mkt_product_copies c JOIN public.file_objects o ON o.bucket_id = 'product-stories' AND o.name = c.name
                     WHERE c.model_key = p_doc ->> 'key' AND c.off_at IS NOT NULL),
    'tablet', CASE WHEN v_st.reads_since <= now() THEN jsonb_build_object('at', v_st.read_at, 'quiet', v_st.read_at < now() - interval '5 minutes', 'is',
      CASE WHEN v_t -> 'says' IS DISTINCT FROM 'true'::jsonb THEN CASE WHEN v_b.told AND coalesce(v_b.has, '-') <> '' AND coalesce(v_b.has, '-') NOT LIKE 's%' THEN 'leaving' END
           WHEN NOT p_doc @> '{"on": true}'::jsonb THEN 'off'
           WHEN v_b.other AND v_b.sent = v_t ->> 'sum' THEN 'other'
           WHEN v_b.has = v_t ->> 'sum' THEN 'on'
           ELSE 'way' END) END);
END
$fn$;

-- ── The functions that were there ───────────────────────────────────────────────────────────────────────────────────

-- What a series costs: as it was typed here — of a company without a POS —, else as the POS asks it.
SELECT pg_temp.swap_check('public.mkt_product_series_price(public.mkt_product_series)',
$q$coalesce(p.price,
    CASE WHEN p.pos_no IS NOT NULL AND NOT p.price_from THEN
      (SELECT s.price FROM public.pos_product_stories s WHERE s.series = p.pos_no AND s.price > 0 ORDER BY s.story_updated_at DESC NULLS LAST, s.story_id LIMIT 1) END,
    p.pos_price);$q$,
$q$coalesce(p.price, public.mkt_product_pos_price(p));$q$);

-- A product: once the POS reads from here there is no story of the POS's beside ours, and a home's yes is given here. With it: what
-- the POS asks for this very design (`asks`), whether it has a story (`story`), what the tablets go by (`shown`), and whether its series
-- was picked here (`placed`).
SELECT pg_temp.swap_check('public.mkt_product_rows(uuid, text, text[], boolean)',
  $q$SELECT * FROM public.mkt_product_pos(p_keys) WHERE p_code = '2990'$q$, $q$SELECT * FROM public.mkt_product_pos(p_keys) WHERE p_code = '2990' AND NOT public.mkt_pos_reads()$q$);
SELECT pg_temp.swap_check('public.mkt_product_rows(uuid, text, text[], boolean)',
$q$-- What the POS asks for it, in the series it has it in.
             CASE WHEN pos.price > 0 THEN jsonb_build_object('series', ps.id, 'price', pos.price) END AS asks,$q$,
$q$-- What the POS asks for this very design, where its series says "from".
             (own.asks ->> m.key)::numeric AS asks,$q$);
SELECT pg_temp.swap_check('public.mkt_product_rows(uuid, text, text[], boolean)',
$q$coalesce(pos.homes, '[]'::jsonb) AS agreed, pos.seen, pos.at AS told_at$q$,
$q$coalesce(pos.homes, '[]'::jsonb) AS agreed, pos.seen, pos.at AS told_at,
             -- What the tablets go by: the series it was last published in, where that one was picked here, else the one the POS has
             -- it in; and whether it had a story then.
             CASE WHEN r.out_by = 'here' THEN jsonb_build_object('by', 'here', 'series', os.id, 'story', r.out_story)
                  WHEN pos.key IS NOT NULL OR r.out_by = 'pos' THEN jsonb_build_object('by', 'pos', 'series', CASE WHEN pos.key IS NOT NULL THEN ps.id WHEN r.series_own THEN os.id ELSE rs.id END,
                    'story', r.out_by IS NULL OR r.out_story) || CASE WHEN r.held THEN '{"held": true}'::jsonb ELSE '{}'::jsonb END END AS shown,
             coalesce(r.series_own, false) AS placed$q$);
-- A yes taken back here is none, though the POS still tells that home.
SELECT pg_temp.swap_check('public.mkt_product_rows(uuid, text, text[], boolean)',
  $q$CASE WHEN r.written THEN r.homes ELSE coalesce(pos.homes, '[]'::jsonb) END AS stays$q$,
  $q$CASE WHEN r.written THEN r.homes ELSE public.mkt_product_unsay(coalesce(pos.homes, '[]'::jsonb), r.withdrawn) END AS stays$q$);
SELECT pg_temp.swap_check('public.mkt_product_rows(uuid, text, text[], boolean)',
$q$LEFT JOIN public.mkt_product_series rs ON rs.id = r.series_id AND rs.deleted_at IS NULL$q$,
$q$LEFT JOIN public.mkt_product_series rs ON rs.id = r.series_id AND rs.deleted_at IS NULL
        LEFT JOIN public.mkt_product_series os ON os.id = r.out_series AND os.deleted_at IS NULL
        LEFT JOIN (SELECT f.prices -> 'products' AS asks FROM public.pos_feed_state f WHERE p_code = '2990' AND f.feed = 'product-stories') own ON true$q$);
SELECT pg_temp.swap_check('public.mkt_product_rows(uuid, text, text[], boolean)',
  $q$CASE WHEN d.stays @? '$[*].pos' THEN$q$, $q$CASE WHEN d.stays @? '$[*].pos' AND NOT public.mkt_pos_reads() THEN$q$);
SELECT pg_temp.swap_check('public.mkt_product_rows(uuid, text, text[], boolean)',
$q$'live', x.live) || CASE WHEN p_whole THEN$q$,
$q$'live', x.live)
             || CASE WHEN x.typed THEN '{}'::jsonb ELSE jsonb_build_object('shown', x.shown, 'placed', x.placed, 'story', x.items @? '$[*] ? (@.name like_regex "\\S" && @.t like_regex "\\S")') END
             || CASE WHEN p_whole THEN$q$);

SELECT pg_temp.swap_check('public.mkt_product(text, text)',
  $q$RETURN public.mkt_product_rows(v_sub.id, v_sub.code, ARRAY[v_key], true) -> 0;$q$, $q$RETURN public.mkt_product_seen(public.mkt_product_rows(v_sub.id, v_sub.code, ARRAY[v_key], true) -> 0);$q$);

-- Put in a series, that is a pick of its own where the POS has it in another; put where the POS has it, it goes on following the POS, until
-- that reads from here: then whichever it is was picked here.
SELECT pg_temp.swap_check('public.mkt_product_put(text, jsonb)',
  $q$WHERE v_sub.code = '2990' ORDER BY s.model_erp_id,$q$, $q$WHERE v_sub.code = '2990' AND NOT public.mkt_pos_reads() ORDER BY s.model_erp_id,$q$);
SELECT pg_temp.swap_check('public.mkt_product_put(text, jsonb)',
  $q$v_own := v_ser::text IS DISTINCT FROM v_pos ->> v_key;$q$, $q$v_own := public.mkt_pos_reads() OR v_ser::text IS DISTINCT FROM coalesce(v_pos ->> v_key, (SELECT s.pos_series::text FROM public.mkt_product_stories s WHERE s.subsidiary_id = v_sub.id AND s.model_key = v_key));$q$);

-- A price of 2990's is the POS's to say.
SELECT pg_temp.swap_check('public.mkt_product_series_save(text, uuid, integer, jsonb)',
  $q$IF p_patch ? 'price' THEN$q$,
$q$IF p_patch ? 'price' THEN
    IF v_sub.code = '2990' THEN
      RAISE EXCEPTION 'Its price comes from the POS.' USING ERRCODE = '22023';
    END IF;$q$);
SELECT pg_temp.swap_check('public.mkt_product_save(text, text, integer, jsonb)',
  $q$IF p_patch ? 'price' THEN$q$,
$q$IF p_patch ? 'price' THEN
    IF v_sub.code = '2990' THEN
      RAISE EXCEPTION 'Its price comes from the POS.' USING ERRCODE = '22023';
    END IF;$q$);

-- Written. `pub`: published in the series it stands in — `out`: that series as whoever pressed read it, '' for none —, and the managers
-- are told.
SELECT pg_temp.swap_check('public.mkt_product_save(text, text, integer, jsonb)', $q$v_said boolean;$q$, $q$v_said boolean;
  v_tale boolean;
  v_news text;
  v_ser  uuid;$q$);
-- A home's yes that was taken back — or the home was taken off — stays taken back, whichever story of it stands here next, until somebody
-- ticks it again.
SELECT pg_temp.swap_check('public.mkt_product_save(text, text, integer, jsonb)',
  $q$v_r.homes := coalesce(v_out -> 'homes', '[]'::jsonb);$q$, $q$v_r.homes := public.mkt_product_unsay(coalesce(v_out -> 'homes', '[]'::jsonb), v_r.withdrawn);$q$);
SELECT pg_temp.swap_check('public.mkt_product_save(text, text, integer, jsonb)',
  $q$v_r.homes := coalesce(v_pos.homes, '[]'::jsonb);$q$, $q$v_r.homes := public.mkt_product_unsay(coalesce(v_pos.homes, '[]'::jsonb), v_r.withdrawn);$q$);
SELECT pg_temp.swap_check('public.mkt_product_save(text, text, integer, jsonb)',
  $q$v_r.homes := v_out -> 'now';$q$,
$q$-- All that had a yes, but for those that have one now.
    v_r.withdrawn := ARRAY(
      SELECT x FROM (SELECT unnest(v_r.withdrawn) UNION SELECT unnest(ARRAY[h ->> 'id', h ->> 'lib', h ->> 'path']) FROM jsonb_array_elements(v_r.homes) h WHERE h -> 'ok' = 'true'::jsonb) had(x)
       WHERE x IS NOT NULL AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_out -> 'now') h WHERE h -> 'ok' = 'true'::jsonb AND x IN (h ->> 'id', h ->> 'lib', h ->> 'path')) ORDER BY x);
    v_r.homes := v_out -> 'now';$q$);
SELECT pg_temp.swap_check('public.mkt_product_save(text, text, integer, jsonb)',
  $q$FROM public.mkt_product_pos(ARRAY[v_key]) p WHERE v_sub.code = '2990';$q$, $q$FROM public.mkt_product_pos(ARRAY[v_key]) p WHERE v_sub.code = '2990' AND NOT public.mkt_pos_reads();$q$);
SELECT pg_temp.swap_check('public.mkt_product_save(text, text, integer, jsonb)',
  $q$v_r.series_own := v_r.series_id IS DISTINCT FROM v_ps.id;$q$, $q$v_r.series_own := public.mkt_pos_reads() OR v_r.series_id IS DISTINCT FROM coalesce(v_ps.id, v_r.pos_series);$q$);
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
        -- One deleted since is none: put back, the product is in it again, and that waits for a press.
        v_ser := (SELECT s.id FROM public.mkt_product_series s WHERE s.id = v_r.series_id AND s.deleted_at IS NULL);
        IF p_patch ? 'out' AND p_patch ->> 'out' IS DISTINCT FROM coalesce(v_ser::text, '') THEN
          RAISE EXCEPTION 'Its series changed meanwhile. Look at it again.' USING ERRCODE = '22023';
        END IF;
        v_tale := CASE WHEN v_r.written THEN v_r.story -> 'items' ELSE coalesce(v_pos.items, '[]'::jsonb) END @? '$[*] ? (@.name like_regex "\\S" && @.t like_regex "\\S")';
        IF v_r.out_by IS NULL AND v_pos.key IS NOT NULL THEN
          -- On the tablets as the POS has it, until now.
          v_r.out_series := v_ps.id;
          v_r.out_story := true;
          v_r.out_by := 'pos';
        END IF;
        IF v_r.published IS DISTINCT FROM true OR v_r.out_by IS NULL OR v_r.out_series IS DISTINCT FROM v_ser OR (v_tale AND NOT coalesce(v_r.out_story, false)) OR v_r.held THEN
          -- A story taken off since is on no tablet any more.
          v_news := public.mkt_product_news(v_key, v_r.out_by IS NOT NULL, v_r.out_series, v_tale AND coalesce(v_r.out_story, false), v_ser, v_tale);
        END IF;
        v_r.held := false;
        v_r.out_series := v_ser;
        v_r.out_story := v_tale;
        v_r.out_by := CASE WHEN v_r.series_own THEN 'here' ELSE 'pos' END;
      END IF;
      v_r.published := true;$q$);
SELECT pg_temp.swap_check('public.mkt_product_save(text, text, integer, jsonb)',
$q$IF length(v_r.story::text) > 600000 THEN$q$,
$q$-- Words being typed wait until they rest. A yes taken back does not, nor does anything after it, until the tablets have it.
  v_r.typed_at := CASE
    WHEN v_r.typed_at = 'infinity' OR p_patch -> 'homesOn' = 'false'::jsonb
      OR EXISTS (SELECT 1 FROM public.mkt_product_stories s CROSS JOIN LATERAL jsonb_array_elements(s.homes) e
                  WHERE s.id = v_r.id AND e -> 'ok' = 'true'::jsonb AND NOT v_r.homes @> jsonb_build_array(jsonb_build_object('id', e -> 'id', 'ok', true))) THEN 'infinity'
    WHEN p_patch ?| ARRAY['pub', 'telling', 'photos', 'hero', 'homesOn'] THEN NULL
    WHEN p_patch ?| ARRAY['items', 'secs', 'homes', 'rows'] THEN now() ELSE v_r.typed_at END;
  -- A spec emptied waits for nothing.
  v_r.held := coalesce(v_r.held, false) AND v_said;
  IF length(v_r.story::text) > 600000 THEN$q$);
SELECT pg_temp.swap_check('public.mkt_product_save(text, text, integer, jsonb)',
  $q$published, published_at, published_by, created_by, updated_by, by_name)$q$, $q$published, published_at, published_by, out_series, out_story, out_by, typed_at, withdrawn, held, created_by, updated_by, by_name)$q$);
SELECT pg_temp.swap_check('public.mkt_product_save(text, text, integer, jsonb)',
  $q$v_r.published_at, v_r.published_by, auth.uid(), auth.uid(), public.mkt_actor());$q$,
  $q$v_r.published_at, v_r.published_by, v_r.out_series, coalesce(v_r.out_story, false), v_r.out_by, v_r.typed_at, coalesce(v_r.withdrawn, '{}'), v_r.held, auth.uid(), auth.uid(), public.mkt_actor());$q$);
SELECT pg_temp.swap_check('public.mkt_product_save(text, text, integer, jsonb)',
  $q$published_by = v_r.published_by, rev = s.rev + 1,$q$,
  $q$published_by = v_r.published_by, out_series = v_r.out_series, out_story = v_r.out_story, out_by = v_r.out_by, typed_at = v_r.typed_at, withdrawn = v_r.withdrawn, held = v_r.held, rev = s.rev + 1,$q$);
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
  -- Forgotten once its file is gone. One that never arrived may still be on its way — the job that copies passes every policy —: it is
  -- remembered for an hour, or it would stand in the public bucket with nobody left to take it away.
  DELETE FROM public.mkt_product_copies c
   WHERE c.model_key = ANY (v_keys) AND (c.ready_at IS NOT NULL OR c.off_at < now() - interval '1 hour')
     AND c.off_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.file_objects o WHERE o.bucket_id = 'product-stories' AND o.name = c.name);
  RETURN jsonb_build_object(
    'make', coalesce((SELECT jsonb_agg(jsonb_build_object('name', c.name, 'from', c.source) ORDER BY c.asked_at, c.name) FROM public.mkt_product_copies c
                       WHERE c.model_key = ANY (v_keys) AND c.ready_at IS NULL AND c.off_at IS NULL), '[]'::jsonb),
    -- One not wanted any more while it is on its way is its copier's to take away, as it says that it is there (p_done) — and
    -- anybody's ten minutes on, should that one have died.
    'drop', coalesce((SELECT jsonb_agg(c.name ORDER BY c.name) FROM public.mkt_product_copies c
                       JOIN public.file_objects o ON o.bucket_id = 'product-stories' AND o.name = c.name
                       WHERE c.model_key = ANY (v_keys) AND c.off_at IS NOT NULL AND (c.ready_at IS NOT NULL OR c.name = ANY (p_done) OR c.off_at < now() - interval '10 minutes')), '[]'::jsonb));
END
$fn$;

-- ── The POS reads ───────────────────────────────────────────────────────────────────────────────────────────────────

-- In the moment the POS reads from here: its own stories, as its feed has them, become ours, word for word, published as they stand
-- on its tablets. One written here and published stays: it is what the tablets are given. One written here that is a draft while the
-- POS tells another is set aside, never lost: no story goes from a tablet by this; and a spec that was a draft beside it waits for Publish
-- (held). A home of the POS's that its feed has no more is noted as taken back first, in every story of the product kept here: from now on
-- nobody looks there any more. Answers how many stories it took.
CREATE OR REPLACE FUNCTION public.mkt_product_take_over()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_sub  uuid := (SELECT s.id FROM public.mkt_subsidiaries s WHERE s.code = '2990');
  v_r    public.mkt_product_stories;
  v_ps   uuid;
  v_name text;
  v_kept jsonb;
  v_lost text[];
  v_n    integer := 0;
  p      record;
BEGIN
  FOR p IN
    WITH t AS MATERIALIZED (SELECT * FROM public.mkt_product_pos())
    SELECT k.model, t.* FROM (SELECT t.key AS model FROM t
                              UNION SELECT s.model_key FROM public.mkt_product_stories s WHERE s.subsidiary_id = v_sub AND (s.homes @? '$[*].pos' OR s.kept @? '$[*].homes[*].pos')) k
      LEFT JOIN t ON t.key = k.model ORDER BY k.model
  LOOP
    -- Whoever writes on it just now is through first (mkt_product_save, which takes the two in this order).
    PERFORM pg_advisory_xact_lock(hashtext('mkt_product:2990:' || p.model));
    v_r := NULL;
    SELECT * INTO v_r FROM public.mkt_product_stories s WHERE s.subsidiary_id = v_sub AND s.model_key = p.model FOR UPDATE;
    v_lost := ARRAY(SELECT DISTINCT h ->> 'id' FROM jsonb_array_elements(coalesce(v_r.homes, '[]'::jsonb) || jsonb_path_query_array(coalesce(v_r.kept, '[]'::jsonb), '$[*].homes[*]')) h
                     WHERE h ? 'pos' AND NOT coalesce(p.homes, '[]'::jsonb) @> jsonb_build_array(jsonb_build_object('id', h -> 'id')));
    IF v_lost <> '{}' THEN
      v_r.withdrawn := ARRAY(SELECT unnest(v_r.withdrawn || v_lost) AS x GROUP BY x ORDER BY x);
      v_r.homes := public.mkt_product_unsay(v_r.homes, v_lost);
      v_r.kept := coalesce((SELECT jsonb_agg(CASE WHEN jsonb_typeof(e.v -> 'homes') = 'array' THEN e.v || jsonb_build_object('homes', public.mkt_product_unsay(e.v -> 'homes', v_lost)) ELSE e.v END ORDER BY e.o)
                              FROM jsonb_array_elements(v_r.kept) WITH ORDINALITY e(v, o)), '[]'::jsonb);
      -- Another version: a page that stood open meanwhile does not send the yes back.
      UPDATE public.mkt_product_stories s SET withdrawn = v_r.withdrawn, homes = v_r.homes, kept = v_r.kept, rev = s.rev + 1
       WHERE s.id = v_r.id AND (s.withdrawn, s.homes, s.kept) IS DISTINCT FROM (v_r.withdrawn, v_r.homes, v_r.kept);
    END IF;
    CONTINUE WHEN p.key IS NULL;
    SELECT coalesce(nullif(btrim(e.name), ''), e.model_code) INTO v_name FROM public.erp_product_models e WHERE e.erp_id::text = p.key AND e.erp_company_id = 2;
    CONTINUE WHEN v_name IS NULL;
    v_ps := (SELECT s.id FROM public.mkt_product_series s WHERE s.subsidiary_id = v_sub AND s.pos_no = p.series AND s.deleted_at IS NULL);
    IF v_r.written AND v_r.published AND (v_r.out_by IS NULL OR v_r.out_story) AND v_r.story -> 'items' @? '$[*] ? (@.name like_regex "\\S" && @.t like_regex "\\S")' THEN
      -- In the series the POS has it in until somebody presses Publish.
      UPDATE public.mkt_product_stories s SET out_series = v_ps, out_story = true, out_by = 'pos' WHERE s.id = v_r.id AND s.out_by IS NULL;
      CONTINUE;
    END IF;
    v_kept := CASE WHEN v_r.written THEN jsonb_build_array(jsonb_build_object('id', v_r.telling, 'at', v_r.updated_at, 'by', v_r.by_name, 'story', v_r.story, 'photos', v_r.photos,
                'hero', v_r.hero, 'homes', v_r.homes, 'homesOn', v_r.homes_on, 'seen', v_r.pos_seen)) ELSE '[]'::jsonb END || coalesce(v_r.kept, '[]'::jsonb);
    INSERT INTO public.mkt_product_stories AS s (subsidiary_id, model_key, name, series_id, written, pos_seen, story, photos, hero, homes, homes_on, published, published_at, out_series, out_story, out_by)
    VALUES (v_sub, p.key, left(v_name, 200), v_ps, true, p.seen, jsonb_build_object('items', p.items, 'secs', NULL), p.photos, p.hero, public.mkt_product_unsay(p.homes, v_r.withdrawn), true, true, coalesce(p.at, now()), v_ps, true, 'pos')
    ON CONFLICT (subsidiary_id, model_key) DO UPDATE
       SET name = EXCLUDED.name, series_id = CASE WHEN s.series_own THEN s.series_id ELSE EXCLUDED.series_id END, written = true, telling = gen_random_uuid(), pos_seen = EXCLUDED.pos_seen, story = EXCLUDED.story,
           photos = EXCLUDED.photos, hero = EXCLUDED.hero, homes = EXCLUDED.homes, homes_on = true, kept = jsonb_path_query_array(v_kept, '$[0 to 9]'),
           -- The eleventh goes, its photos as if they had just been taken off.
           gone = s.gone || coalesce((SELECT jsonb_agg(e || jsonb_build_object('off', now())) FROM jsonb_array_elements(public.mkt_product_aside(jsonb_path_query_array(v_kept, '$[10 to last]'))) e), '[]'::jsonb),
           -- Held at an earlier switch and not published since, it still waits.
           held = (s.held OR s.published IS DISTINCT FROM true) AND coalesce(s.spec -> 'rows', '[]'::jsonb) @? '$[*] ? (@.v like_regex "\\S")',
           published = true, published_at = CASE WHEN s.published THEN s.published_at ELSE EXCLUDED.published_at END,
           out_series = EXCLUDED.out_series, out_story = true, out_by = 'pos', typed_at = NULL, rev = s.rev + 1, updated_at = now(), updated_by = NULL, by_name = NULL;
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END
$fn$;

-- What 2990's stories are to whoever reads the feed's own table (the report, Performance): once the POS reads from here, what its
-- tablets were given, at the prices it asks.
CREATE OR REPLACE FUNCTION public.pos_products_mirror(p_products jsonb, p_gone jsonb)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_sub  uuid := (SELECT s.id FROM public.mkt_subsidiaries s WHERE s.code = '2990');
  v_base text := coalesce((SELECT s.media_base FROM public.pos_product_stories s WHERE s.media_base IS NOT NULL ORDER BY s.story_updated_at DESC NULLS LAST LIMIT 1),
                          'https://api.2990shome.com/product-stories/media');
BEGIN
  DELETE FROM public.pos_product_stories s
   WHERE p_gone ? s.model_erp_id OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_products) d WHERE d ->> 'modelId' = s.model_erp_id AND jsonb_typeof(d -> 'story') <> 'object');
  INSERT INTO public.pos_product_stories AS s (story_id, model_erp_id, model_name, category, series, content, media_base, story_updated_at)
  SELECT coalesce((SELECT x.story_id FROM public.pos_product_stories x WHERE x.model_erp_id = d ->> 'modelId' ORDER BY x.story_updated_at DESC NULLS LAST, x.story_id LIMIT 1), d ->> 'modelId'),
         d ->> 'modelId', d ->> 'modelName', d ->> 'category',
         -- None said to the POS: the one it has it in.
         coalesce(nullif((d ->> 'series')::smallint, 0), CASE WHEN d ->> 'series' IS NULL THEN
           (SELECT r.pos_no FROM public.mkt_product_stories x JOIN public.mkt_product_series r ON r.id = CASE WHEN x.series_own THEN x.out_series ELSE x.series_id END AND r.pos_no BETWEEN 1 AND 3
             WHERE x.subsidiary_id = v_sub AND x.model_key = d ->> 'modelId') END),
         public.mkt_product_plain(d -> 'story'), v_base, (d ->> 'updatedAt')::timestamptz
    FROM jsonb_array_elements(p_products) d WHERE jsonb_typeof(d -> 'story') = 'object'
  ON CONFLICT (story_id) DO UPDATE
     SET model_name = EXCLUDED.model_name, category = EXCLUDED.category, series = EXCLUDED.series, content = EXCLUDED.content, story_updated_at = EXCLUDED.story_updated_at, updated_at = now();
  UPDATE public.pos_product_stories s SET price = x.price
    FROM (SELECT t.story_id, coalesce(CASE WHEN r.price_from THEN (f.prices #>> ARRAY['products', t.model_erp_id])::numeric END, CASE WHEN r.id IS NOT NULL THEN public.mkt_product_pos_price(r) END) AS price
            FROM public.pos_product_stories t
            LEFT JOIN public.mkt_product_series r ON r.subsidiary_id = v_sub AND r.pos_no = t.series
            LEFT JOIN public.pos_feed_state f ON f.feed = 'product-stories') x
   WHERE x.story_id = s.story_id AND x.price IS DISTINCT FROM s.price;
END
$fn$;

-- The answer to the POS: { version, same: true } while it has it already (p_have), else { version, series, products, gone } — the
-- words of its series, every product of which a customer may read something, whole, and those taken back. What is in neither — words
-- being typed, a story whose photos are being copied, a series nobody touched — stays as it is there. No price is among it.
-- p_have is sent once that answer was PUT IN, and says so: this is what turns the switch, and what the page's "On the tablets" goes
-- by; p_not: the products it could not put in. { off: true }: it is held off. `copy`: photos want a public copy that nobody tried to make
-- lately — for the route, which makes them once it has answered, never for the POS. Asked by the service role alone.
CREATE OR REPLACE FUNCTION public.pos_products_read(p_have text DEFAULT NULL, p_not text[] DEFAULT '{}')
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_st       public.pos_feed_state;
  v_sub      uuid := (SELECT s.id FROM public.mkt_subsidiaries s WHERE s.code = '2990');
  v_not      text[] := coalesce(p_not, '{}');
  v_turned   boolean := false;
  v_waits    boolean;
  v_copy     boolean := false;
  v_told     text[] := '{}';
  v_series   jsonb;
  v_products jsonb := '[]'::jsonb;
  v_gone     jsonb := '[]'::jsonb;
  v_version  text;
  v_new      integer;
  v_off      integer;
  v_t        jsonb;
  d          jsonb;
BEGIN
  SELECT * INTO v_st FROM public.pos_feed_state s WHERE s.feed = 'product-stories' FOR UPDATE;
  IF v_st.feed IS NULL OR v_sub IS NULL THEN
    RAISE EXCEPTION 'The POS has no feed here.' USING ERRCODE = 'P0002';
  END IF;
  IF v_st.reads_since = 'infinity' THEN
    RETURN '{"off": true}'::jsonb;
  END IF;
  IF v_st.first_read_at IS NULL THEN
    -- From now on a photo that is shown may have a public copy.
    v_st.first_read_at := now();
    UPDATE public.pos_feed_state SET first_read_at = v_st.first_read_at WHERE feed = 'product-stories';
  END IF;

  -- It has the answer it was given last. Said for the first time this turns the switch, by a POS that tells its prices apart.
  IF p_have = v_st.given AND (v_st.reads_since IS NOT NULL OR v_st.prices ? 'series') THEN
    IF v_st.reads_since IS NULL THEN
      PERFORM public.mkt_product_take_over();
      UPDATE public.pos_feed_state SET reads_since = now() WHERE feed = 'product-stories';
      v_turned := true;
    END IF;
    UPDATE public.mkt_product_tablets t
       SET other = t.model_key = ANY (v_not), has = CASE WHEN t.model_key = ANY (v_not) THEN t.has ELSE t.sent END, has_at = now()
     WHERE t.sent IS NOT NULL AND (t.other, t.has) IS DISTINCT FROM (t.model_key = ANY (v_not), CASE WHEN t.model_key = ANY (v_not) THEN t.has ELSE t.sent END);
    -- A yes that was taken back is taken back there too: its words may wait again when they are typed.
    UPDATE public.mkt_product_stories s SET typed_at = NULL
     WHERE s.subsidiary_id = v_sub AND s.typed_at = 'infinity' AND s.updated_at <= v_st.read_at
       AND EXISTS (SELECT 1 FROM public.mkt_product_tablets t WHERE t.model_key = s.model_key AND t.sent IS NOT NULL);
    -- Nothing was written since all of it was looked through last: the same, without looking again — but for every ten minutes (a name
    -- of the ERP's, a photo deleted in the Library).
    IF NOT v_turned AND v_st.looked_at > now() - interval '10 minutes'
       AND NOT EXISTS (SELECT 1 FROM public.mkt_product_stories s WHERE s.subsidiary_id = v_sub AND s.updated_at > v_st.looked_at - interval '1 minute')
       AND NOT EXISTS (SELECT 1 FROM public.mkt_product_series s WHERE s.subsidiary_id = v_sub AND s.updated_at > v_st.looked_at - interval '1 minute')
       AND NOT EXISTS (SELECT 1 FROM public.mkt_product_copies c WHERE greatest(c.ready_at, c.off_at) > v_st.looked_at - interval '1 minute') THEN
      UPDATE public.pos_feed_state SET read_at = now() WHERE feed = 'product-stories' AND read_at < now() - interval '1 minute';
      RETURN jsonb_build_object('version', v_st.given, 'same', true);
    END IF;
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object('series', s.pos_no, 'name', public.mkt_product_fit(s.name, 80), 'description', public.mkt_product_fit(s.description, 5000),
                     'tone', public.mkt_product_fit(s.tone, 2000), 'features', public.mkt_product_fit(s.features, 2000)) ORDER BY s.pos_no) FILTER (WHERE s.updated_at <= now() - interval '20 seconds'), '[]'::jsonb),
         coalesce(bool_or(s.updated_at > now() - interval '20 seconds'), false)
    INTO v_series, v_waits
    FROM public.mkt_product_series s
   -- One nobody touched here says what the POS says already.
   WHERE s.subsidiary_id = v_sub AND s.pos_no BETWEEN 1 AND 3 AND s.deleted_at IS NULL AND s.updated_by IS NOT NULL;
  FOR d IN
    SELECT e FROM jsonb_array_elements(public.mkt_product_rows(v_sub, '2990',
             ARRAY(SELECT s.model_key FROM public.mkt_product_stories s WHERE s.subsidiary_id = v_sub AND s.deleted_at IS NULL AND (s.published OR s.series_own)
                   UNION SELECT t.model_erp_id FROM public.pos_product_stories t WHERE NOT public.mkt_pos_reads()), true)) e
     ORDER BY e ->> 'key'
  LOOP
    v_t := public.mkt_product_tablet(d);
    CONTINUE WHEN v_t IS NULL;
    v_told := v_told || (d ->> 'key');
    -- The POS tells a story of it, and none of it is published here: that one stays there until all of them are ours.
    CONTINUE WHEN jsonb_typeof(v_t #> '{told,story}') = 'null' AND NOT public.mkt_pos_reads() AND EXISTS (SELECT 1 FROM public.pos_product_stories s WHERE s.model_erp_id = d ->> 'key');
    -- A photo of it has no public copy, and nobody tried in the last ten minutes.
    v_copy := v_copy OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_t -> 'shows') w
                                 WHERE NOT EXISTS (SELECT 1 FROM public.mkt_product_copies c WHERE c.model_key = d ->> 'key' AND c.photo = w ->> 'photo' AND c.source = w ->> 'source' AND c.off_at IS NULL
                                                      AND (c.ready_at IS NOT NULL OR c.asked_at > now() - interval '10 minutes')));
    -- A yes taken back waits for neither, where a tablet may have it.
    IF EXISTS (SELECT 1 FROM public.mkt_product_stories s
                WHERE s.subsidiary_id = v_sub AND s.model_key = d ->> 'key'
                  AND ((s.typed_at > now() - interval '20 seconds' AND s.typed_at <> 'infinity')
                    OR (v_t @> '{"bare": true}'::jsonb AND greatest(s.updated_at, v_st.first_read_at) > now() - interval '10 minutes'
                        AND (s.typed_at IS DISTINCT FROM 'infinity' OR NOT EXISTS (SELECT 1 FROM public.mkt_product_tablets t WHERE t.model_key = s.model_key AND t.told))))) THEN
      v_waits := true;
      CONTINUE;
    END IF;
    v_products := v_products || jsonb_build_array((v_t -> 'told') || jsonb_build_object('stamp', v_t -> 'sum', 'rev', d -> 'rev', 'updatedAt', coalesce(d ->> 'at', d #>> '{pos,at}')));
  END LOOP;
  -- Taken back since a word of it was given, whether or not the POS ever said that it has it. Until the POS reads from here, what it takes
  -- off its tablets is its own.
  IF public.mkt_pos_reads() THEN
    v_gone := coalesce((SELECT jsonb_agg(t.model_key ORDER BY t.model_key) FROM public.mkt_product_tablets t
                         WHERE t.told AND t.model_key <> ALL (v_told)), '[]'::jsonb);
  END IF;
  v_version := md5(coalesce((SELECT string_agg((p ->> 'modelId') || ':' || (p ->> 'stamp'), ',' ORDER BY p ->> 'modelId') FROM jsonb_array_elements(v_products) p), '') || '|' || v_gone::text || '|' || v_series::text);

  IF v_turned OR (v_version IS DISTINCT FROM v_st.given AND public.mkt_pos_reads()) THEN
    PERFORM public.pos_products_mirror(v_products, v_gone);
  END IF;
  IF v_version IS DISTINCT FROM v_st.given THEN
    v_new := (SELECT count(*) FROM jsonb_array_elements(v_products) p WHERE NOT EXISTS (SELECT 1 FROM public.mkt_product_tablets t WHERE t.model_key = p ->> 'modelId' AND (p ->> 'stamp') IN (t.sent, t.has)));
    v_off := (SELECT count(*) FROM public.mkt_product_tablets t WHERE v_gone ? t.model_key AND '' NOT IN (coalesce(t.sent, '-'), coalesce(t.has, '-')));
    UPDATE public.mkt_product_tablets t SET sent = CASE WHEN v_gone ? t.model_key THEN '' END
     WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_products) p WHERE p ->> 'modelId' = t.model_key);
    INSERT INTO public.mkt_product_tablets AS t (model_key, sent, told)
    SELECT p ->> 'modelId', p ->> 'stamp', p ->> 'stamp' NOT LIKE 's%' FROM jsonb_array_elements(v_products) p
    ON CONFLICT (model_key) DO UPDATE SET sent = EXCLUDED.sent, told = t.told OR EXCLUDED.told;
    -- Noted when something is news; a log that fails takes no answer with it.
    IF v_new > 0 OR v_off > 0 THEN
      BEGIN
        INSERT INTO public.erp_sync_events (doc_no, status, message, snapshot_at)
        VALUES ('products-to-pos', 'applied', concat_ws(', ', CASE WHEN v_new > 0 THEN v_new || ' product' || CASE WHEN v_new = 1 THEN '' ELSE 's' END || ' given to the POS' END,
                 CASE WHEN v_off > 0 THEN v_off || ' taken back' END), now());
      EXCEPTION WHEN OTHERS THEN
        NULL;
      END;
    END IF;
  END IF;
  UPDATE public.pos_feed_state SET given = v_version, read_at = now(), looked_at = CASE WHEN NOT v_waits THEN now() END WHERE feed = 'product-stories';
  RETURN jsonb_build_object('version', v_version) || CASE WHEN v_copy THEN '{"copy": true}'::jsonb ELSE '{}'::jsonb END || CASE WHEN p_have = v_version THEN '{"same": true}'::jsonb ELSE jsonb_build_object('series', v_series, 'products', v_products, 'gone', v_gone) END;
END
$fn$;

-- What the POS pushes. Until it reads from here: its stories, taken in as before (ingest_pos_product_stories), and — where nobody here
-- said otherwise — the words of its series and which products stand in one. From then on it is read for its prices alone, whatever
-- else is in it.
CREATE OR REPLACE FUNCTION public.pos_feed_heard(p_batch jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_st  public.pos_feed_state;
  v_sub uuid := (SELECT s.id FROM public.mkt_subsidiaries s WHERE s.code = '2990');
  v_at  timestamptz := (p_batch ->> 'snapshotAt')::timestamptz;
  v_out jsonb := '{"outcome": "applied"}'::jsonb;
BEGIN
  SELECT * INTO v_st FROM public.pos_feed_state s WHERE s.feed = 'product-stories' FOR UPDATE;
  IF v_at IS NULL OR (jsonb_typeof(p_batch -> 'stories') IS DISTINCT FROM 'array' AND jsonb_typeof(p_batch -> 'prices') IS DISTINCT FROM 'object') THEN
    RAISE EXCEPTION 'A delivery is a snapshotAt, with a list of stories or prices.' USING ERRCODE = '22023';
  END IF;
  IF v_at < v_st.snapshot_at THEN
    RETURN jsonb_build_object('outcome', 'stale', 'snapshotAt', v_at, 'kept', v_st.snapshot_at);
  END IF;
  IF jsonb_typeof(p_batch -> 'stories') = 'array' AND NOT public.mkt_pos_reads() THEN
    v_out := public.ingest_pos_product_stories(p_batch);
    IF jsonb_typeof(p_batch -> 'series') = 'array' THEN
      UPDATE public.mkt_product_series s
         SET name = w.name, description = coalesce(w.description, ''), tone = coalesce(w.tone, ''), features = coalesce(w.features, ''), rev = s.rev + 1, updated_at = now()
        FROM jsonb_to_recordset(p_batch -> 'series') AS w(series smallint, name text, description text, tone text, features text)
       WHERE s.subsidiary_id = v_sub AND s.pos_no = w.series AND s.updated_by IS NULL AND w.name ~ '\S'
         AND (s.name, s.description, s.tone, s.features) IS DISTINCT FROM (w.name, coalesce(w.description, ''), coalesce(w.tone, ''), coalesce(w.features, ''));
    END IF;
    IF jsonb_typeof(p_batch -> 'seriesOf') = 'object' THEN
      -- A note, no change of anybody's: nothing written on it here waits for it.
      INSERT INTO public.mkt_product_stories AS s (subsidiary_id, model_key, name, series_id, pos_series)
      SELECT v_sub, e.erp_id::text, left(coalesce(nullif(btrim(e.name), ''), e.model_code), 200), r.id, r.id
        FROM jsonb_each_text(p_batch -> 'seriesOf') x(key, no)
        JOIN public.erp_product_models e ON e.erp_id::text = x.key AND e.erp_company_id = 2 AND e.category IS DISTINCT FROM 'SERVICE'
        JOIN public.mkt_product_series r ON r.subsidiary_id = v_sub AND r.pos_no::text = x.no AND r.deleted_at IS NULL
      ON CONFLICT (subsidiary_id, model_key) DO UPDATE SET pos_series = EXCLUDED.pos_series, series_id = CASE WHEN s.series_own THEN s.series_id ELSE EXCLUDED.series_id END
       WHERE s.pos_series IS DISTINCT FROM EXCLUDED.pos_series OR (NOT s.series_own AND s.series_id IS DISTINCT FROM EXCLUDED.series_id);
      UPDATE public.mkt_product_stories s SET pos_series = NULL, series_id = CASE WHEN s.series_own THEN s.series_id END
       WHERE s.subsidiary_id = v_sub AND NOT s.typed AND NOT p_batch -> 'seriesOf' ? s.model_key AND (s.pos_series IS NOT NULL OR (NOT s.series_own AND s.series_id IS NOT NULL));
    END IF;
  ELSE
    UPDATE public.pos_feed_state SET snapshot_at = v_at, applied_at = now() WHERE feed = 'product-stories';
  END IF;
  IF jsonb_typeof(p_batch -> 'prices') = 'object' THEN
    v_out := v_out || jsonb_build_object('prices', CASE WHEN p_batch -> 'prices' IS DISTINCT FROM v_st.prices THEN 'changed' ELSE 'same' END);
    UPDATE public.pos_feed_state SET prices = p_batch -> 'prices' WHERE feed = 'product-stories' AND prices IS DISTINCT FROM p_batch -> 'prices';
    IF public.mkt_pos_reads() THEN
      PERFORM public.pos_products_mirror('[]'::jsonb, '[]'::jsonb);
    END IF;
  END IF;
  RETURN v_out;
END
$fn$;

COMMENT ON FUNCTION public.pos_products_read(text, text[]) IS 'GET /api/pos/v1/products: what is published of 2990''s products as a customer may read it — spec, story, kind and series, never a price —, the words of its series, and what was taken back; or that nothing changed. The POS sends a version back once it has put it in: that turns the switch.';

-- ── Who may call what ───────────────────────────────────────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.mkt_pos_reads() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_pos_price(public.mkt_product_series) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_price_words(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_news(text, boolean, uuid, boolean, uuid, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_tell(text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_fit(text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_unsay(jsonb, text[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_tablet(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_plain(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_seen(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_copy_plan(text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_take_over() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.pos_products_mirror(jsonb, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.pos_products_read(text, text[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.pos_feed_heard(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_pos_reads(), public.mkt_product_pos_price(public.mkt_product_series), public.mkt_product_price_words(uuid, text),
  public.mkt_product_news(text, boolean, uuid, boolean, uuid, boolean), public.mkt_product_tell(text, text, text, text), public.mkt_product_fit(text, integer), public.mkt_product_unsay(jsonb, text[]), public.mkt_product_tablet(jsonb),
  public.mkt_product_plain(jsonb), public.mkt_product_copy_plan(text, jsonb), public.mkt_product_seen(jsonb), public.mkt_product_take_over(), public.pos_products_mirror(jsonb, jsonb),
  public.pos_products_read(text, text[]), public.pos_feed_heard(jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.mkt_product_copy_may(text, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_product_copies(text, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_product_copy_may(text, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mkt_product_copies(text, text[]) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
