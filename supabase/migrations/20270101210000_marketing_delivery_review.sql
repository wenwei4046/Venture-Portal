-- 20270101210000_marketing_delivery_review.sql
-- 2027-01-01 — Marketing › Product: the photos drivers take, looked at (Loo: "两个大按钮：Don’t use 和 Use … 三个 tab：New、In use、Not used … In use 每张有 Take down … 每个产品的
-- Homes 也看得到自己的新照片，可以排先后 … 自己 upload 的顾客家照片，也是按 Use"). SECOND OF THREE, over 20270101200000.
--
-- USE IS THE ONLY GATE. A photo in use is a home of its product (mkt_product_stories.homes) with its *Use* (`ok`) — no customer is asked any more, and nothing of it is noted.
-- What customers see is another file than the driver's, made as Use is pressed: at most 2000 px, without what a phone hides in it — where it was taken, for one. It is called
-- home.jpg, and ONLY A HOME ON SUCH A FILE CAN HAVE A USE: one on anything else — a file of before, one of the Library's own — stays without, whatever is sent. What can be seen on
-- the photo is Marketing's to see to: nothing looks it over.
--
-- A delivery of two models shows its photos under both: *Don't use* is said of one of them, and the photo stays new under the other (`passed`); said of all, it is not used. *Use*
-- is of the photo itself: it is new nowhere any more.
--
--   a home gains     from    the driver's photo it is made of (the team's alone; mkt_delivery_press makes the link, and no page can)
--                    facts   { layout, shape, seatSize, fabricCode, colour, leg, homeType, town, deliveredMonth, parts }: every one may be missing. With facts, `area` and `lay` are
--                            what they say of the town and the layout — for a POS that knows no facts yet
--   mkt_delivery_book(text,text,integer)           NEW   View: the photos that are new, in use or not used, 60 at a time, with their deliveries; how many there are of each
--   mkt_delivery_press(text,text,text,jsonb,text)  NEW   Edit: use · no (Don't use, or Take down) · new (Undo) · facts (put right)
--   mkt_delivery_settle()                          NEW   a trigger: whoever changes a product's homes — a press here, the product's own page, a story of before — the photos they
--                                                        are made of stand as the homes do, with who did it and when
--   mkt_home_facts(jsonb), mkt_home_kept(jsonb,jsonb,boolean), mkt_delivery_stay(jsonb,jsonb)   NEW   nobody's to call
--
-- PHOTOS IN USE BELONG TO THE PRODUCT, not to the story that stood there when they were: another story in its place, the POS's too, leaves them where they are — and one taken
-- down comes back with none. Only somebody's Use brings it back.
--
-- By statements swapped in PRODUCTION's bodies (md5(prosrc) without its CRs, read 2027-01-01):
--   mkt_product_shots(jsonb,jsonb,jsonb,boolean,jsonb)   bf99fa8718aafaa0562d209b1cfcadd7   a home as above
--   mkt_product_save(text,text,integer,jsonb)            dfdcafb8afbfaa9a6c7719365597d04e   another story leaves them
--   mkt_product_take_over()                              30dbc7808902ebc89196c40eb3cc5942   …the POS's, as it becomes ours, too
--   mkt_shell()                                          2ab0a41f8e7e06e9e18dc8ee521900e1   + counts.product: the new ones, for whoever may press
-- No row policy is made or changed. Safe to run twice; the app of before goes on working over it. PGlite: tests/member-sql/validate-marketing-delivery-review.mjs.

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

COMMENT ON COLUMN public.mkt_product_stories.homes IS 'As photos, with { area, lay, say, ok, from, facts }: ok = Marketing pressed Use (2027-01-01; before, that the customer agreed) — without it no customer and no AI ever sees it, and only one on the customers'' version of its photo (product/<id>/home.jpg) has it. from = mkt_delivery_photos.photo_id. One of the POS''s has it only while its feed has the home.';

-- Where it was said "Don't use" while another model of its delivery was still open: the models, by the ERP's id, '' for one it does not know.
ALTER TABLE public.mkt_delivery_photos ADD COLUMN IF NOT EXISTS passed text[] NOT NULL DEFAULT '{}';

-- ── Helpers (nobody's to call) ──────────────────────────────────────────────────────────────────────────────────────

-- What is known of a home, as it was sent — as it is typed, spaces and all: the names we know, each on one line, those that say something. NULL: none was sent.
CREATE OR REPLACE FUNCTION public.mkt_home_facts(p jsonb)
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
BEGIN
  IF jsonb_typeof(p) IS DISTINCT FROM 'object' THEN
    RETURN NULL;
  END IF;
  RETURN coalesce((SELECT jsonb_object_agg(k.name, left(regexp_replace(p ->> k.name, '[[:cntrl:]]+', ' ', 'g'), k.most))
                     FROM (VALUES ('layout', 120), ('seatSize', 20), ('fabricCode', 60), ('colour', 80), ('leg', 40), ('homeType', 40), ('town', 80)) k(name, most)
                    WHERE jsonb_typeof(p -> k.name) = 'string' AND p ->> k.name ~ '\S'), '{}'::jsonb)
      || CASE WHEN p ->> 'shape' IN ('L-shape', '2-seater', '3-seater', 'Corner') THEN jsonb_build_object('shape', p ->> 'shape') ELSE '{}'::jsonb END
      || CASE WHEN p ->> 'deliveredMonth' ~ '^[0-9]{4}-(0[1-9]|1[0-2])$' THEN jsonb_build_object('deliveredMonth', p ->> 'deliveredMonth') ELSE '{}'::jsonb END
      || CASE WHEN jsonb_typeof(p -> 'parts') = 'array' AND jsonb_array_length(p -> 'parts') BETWEEN 1 AND 30
                   AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p -> 'parts') e WHERE jsonb_typeof(e) <> 'string' OR length(e #>> '{}') NOT BETWEEN 1 AND 40)
              THEN jsonb_build_object('parts', p -> 'parts') ELSE '{}'::jsonb END;
END
$fn$;

-- A home as it is kept: on its file (`p_file`, mkt_product_file — with what was known of it already), as it was sent. A page that says nothing of its facts takes none away.
CREATE OR REPLACE FUNCTION public.mkt_home_kept(p_file jsonb, p_sent jsonb, p_ok boolean)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_facts jsonb := CASE WHEN p_sent ? 'facts' THEN public.mkt_home_facts(p_sent -> 'facts') ELSE p_file -> 'facts' END;
  -- The photo whose Use is being pressed (mkt_delivery_press), else the one it is made of already.
  v_from  text := coalesce(p_file ->> 'from', CASE WHEN nullif(p_sent ->> 'from', '') = current_setting('app.delivery_photo', true) THEN p_sent ->> 'from' END);
BEGIN
  RETURN (p_file - '{facts,from}'::text[]) || jsonb_strip_nulls(jsonb_build_object('from', v_from, 'facts', nullif(v_facts, '{}'::jsonb)))
      || jsonb_build_object('area', CASE WHEN v_facts IS NOT NULL THEN coalesce(v_facts ->> 'town', '') ELSE coalesce(p_sent ->> 'area', '') END,
           'lay', CASE WHEN v_facts IS NOT NULL THEN coalesce(v_facts ->> 'layout', '') ELSE coalesce(p_sent ->> 'lay', '') END, 'say', coalesce(p_sent ->> 'say', ''),
           -- Never on a file nobody made for customers: where it was taken may stand in it.
           'ok', coalesce(p_ok, false) AND (p_file ? 'pos' OR coalesce(p_file ->> 'path', '') ~ '^product/[0-9a-f-]{36}/home\.jpg$'));
END
$fn$;

-- The homes of another story (`p_next`), in this one's place: with those made of drivers' photos as they stand now (`p_was`), and none that stood in that story.
CREATE OR REPLACE FUNCTION public.mkt_delivery_stay(p_next jsonb, p_was jsonb)
RETURNS jsonb
LANGUAGE sql IMMUTABLE
SET search_path = public
AS $fn$
  SELECT coalesce((SELECT jsonb_agg(e.v ORDER BY e.o) FROM jsonb_array_elements(p_next) WITH ORDINALITY e(v, o) WHERE NOT e.v ? 'from'), '[]'::jsonb)
      || coalesce((SELECT jsonb_agg(e.v ORDER BY e.o) FROM jsonb_array_elements(p_was) WITH ORDINALITY e(v, o) WHERE e.v ? 'from'), '[]'::jsonb)
$fn$;

-- As the homes stand, so do the photos they are made of: written in the same moment, by whoever changed them. The home is the truth; this is what the lists go by.
CREATE OR REPLACE FUNCTION public.mkt_delivery_settle()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_now text[];
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.homes IS NOT DISTINCT FROM OLD.homes THEN
    RETURN NULL;
  END IF;
  v_now := ARRAY(SELECT h ->> 'from' FROM jsonb_array_elements(NEW.homes) h WHERE h ? 'from' AND h -> 'ok' = 'true'::jsonb);
  IF EXISTS (SELECT 1 FROM public.mkt_delivery_photos p WHERE p.photo_id = ANY (v_now) AND p.stands = 'use' AND p.model_key <> NEW.model_key) THEN
    RAISE EXCEPTION 'That photo is in use with another product.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.mkt_delivery_photos p
     SET stands = CASE WHEN p.photo_id = ANY (v_now) THEN 'use' ELSE 'no' END, model_key = NEW.model_key, pressed_by = auth.uid(),
         by_name = CASE WHEN auth.uid() IS NOT NULL THEN public.mkt_actor() END, pressed_at = now()
   WHERE (p.photo_id = ANY (v_now) AND p.stands IS DISTINCT FROM 'use')
      OR (p.stands = 'use' AND p.model_key = NEW.model_key AND p.photo_id <> ALL (v_now));
  RETURN NULL;
END
$fn$;
CREATE OR REPLACE TRIGGER mkt_delivery_settle AFTER INSERT OR UPDATE OF homes ON public.mkt_product_stories
  FOR EACH ROW EXECUTE FUNCTION public.mkt_delivery_settle();

-- How many there are of each: what the tabs say.
CREATE OR REPLACE FUNCTION public.mkt_delivery_counts()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN jsonb_build_object(
    'new', (SELECT count(*) FROM public.mkt_delivery_photos p WHERE p.stands IS NULL AND p.off_at IS NULL AND p.path IS NOT NULL),
    'use', (SELECT count(*) FROM public.mkt_delivery_photos p WHERE p.stands = 'use'),
    'no', (SELECT count(*) FROM public.mkt_delivery_photos p WHERE p.stands = 'no' AND p.off_at IS NULL AND p.path IS NOT NULL));
END
$fn$;

-- ── Read ────────────────────────────────────────────────────────────────────────────────────────────────────────────

-- The photos of one tab — new, the newest delivery first; in use (use) and not used (no), what was pressed last first —, 60 from `p_from` on, each with its whole delivery:
-- { n: { new, use, no }, photos: [photo id], more, deliveries: [{ id, no, on, town, home, sofas, photos: [{ id, n, path, stands, key, by, at, off, passed }] }],
--   homes: { "<photo id>": the home it is } }. `p_key`: one product's alone. `n` is of all products. Its delivery order's number is for the team: this reader is never offered
-- to an AI.
CREATE OR REPLACE FUNCTION public.mkt_delivery_book(p_tab text DEFAULT 'new', p_key text DEFAULT NULL, p_from integer DEFAULT 0)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_ids  text[];
  v_more boolean;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  IF p_tab IS NULL OR p_tab NOT IN ('new', 'use', 'no') THEN
    RAISE EXCEPTION 'New, in use or not used.' USING ERRCODE = '22023';
  END IF;
  IF p_tab = 'new' THEN
    v_ids := ARRAY(SELECT p.photo_id FROM public.mkt_delivery_photos p JOIN public.mkt_deliveries d ON d.delivery_id = p.delivery_id
                    WHERE p.stands IS NULL AND p.off_at IS NULL AND p.path IS NOT NULL
                      AND (p_key IS NULL OR (d.sofas @> jsonb_build_array(jsonb_build_object('modelId', p_key)) AND p_key <> ALL (p.passed)))
                    ORDER BY d.delivered_on DESC NULLS LAST, d.delivery_id, p.n, p.photo_id LIMIT 61 OFFSET greatest(coalesce(p_from, 0), 0));
  ELSE
    v_ids := ARRAY(SELECT p.photo_id FROM public.mkt_delivery_photos p
                    WHERE p.stands = p_tab AND (p_tab = 'use' OR (p.off_at IS NULL AND p.path IS NOT NULL)) AND (p_key IS NULL OR p.model_key = p_key)
                    ORDER BY p.pressed_at DESC, p.photo_id LIMIT 61 OFFSET greatest(coalesce(p_from, 0), 0));
  END IF;
  v_more := cardinality(v_ids) > 60;
  v_ids := v_ids[1:60];
  RETURN jsonb_build_object('n', public.mkt_delivery_counts(), 'photos', to_jsonb(v_ids), 'more', v_more,
    'deliveries', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', d.delivery_id, 'no', d.do_no, 'on', d.delivered_on, 'town', d.town, 'home', d.home_type, 'sofas', d.sofas,
               'photos', (SELECT jsonb_agg(jsonb_build_object('id', p.photo_id, 'n', p.n, 'path', p.path, 'stands', p.stands, 'key', p.model_key, 'by', p.by_name, 'at', p.pressed_at, 'off', p.off_at IS NOT NULL,
                                             'passed', p.passed)
                                           ORDER BY p.n, p.photo_id)
                            FROM public.mkt_delivery_photos p WHERE p.delivery_id = d.delivery_id AND (p.photo_id = ANY (v_ids) OR (p.path IS NOT NULL AND p.off_at IS NULL)))))
        FROM public.mkt_deliveries d WHERE d.delivery_id IN (SELECT p.delivery_id FROM public.mkt_delivery_photos p WHERE p.photo_id = ANY (v_ids))), '[]'::jsonb),
    'homes', CASE WHEN p_tab = 'use' THEN coalesce((
      SELECT jsonb_object_agg(h ->> 'from', h)
        FROM public.mkt_product_stories s CROSS JOIN LATERAL jsonb_array_elements(s.homes) h
       WHERE s.model_key IN (SELECT p.model_key FROM public.mkt_delivery_photos p WHERE p.photo_id = ANY (v_ids)) AND h ->> 'from' = ANY (v_ids)), '{}'::jsonb) ELSE '{}'::jsonb END);
END
$fn$;

-- ── Pressed ─────────────────────────────────────────────────────────────────────────────────────────────────────────

-- One photo: `use` — among the homes of this product (`p_key`), last, or where it stood before (`p_home.place`); `p_home`: the customers' version of it, just put under
-- product/<its id>/home.jpg, and its facts —; `no`: Don't use, said of this model of its delivery (`p_key`, '' for one nobody knows) — or, of one in use, taken down; `new`:
-- that taken back; `facts`: what is known of one in use, put right. `p_seen`: as it stood where it was pressed on — new, use, no —; it stands otherwise by now: PT409, so that
-- nobody's *Don't use* takes down what somebody else has just put in use. All of a product's homes go through mkt_product_save: its rules, its version, its public copies.
-- Answers { n, stands, key, home, was, copy }: `was` = the home it was until now and its place, which brings it back.
CREATE OR REPLACE FUNCTION public.mkt_delivery_press(p_photo text, p_do text, p_key text DEFAULT NULL, p_home jsonb DEFAULT NULL, p_seen text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_sub   public.mkt_subsidiaries;
  v_p     public.mkt_delivery_photos;
  v_row   text := lower(btrim(coalesce(p_key, '')));
  v_key   text;
  v_doc   jsonb;
  v_homes jsonb;
  v_home  jsonb;
  v_was   jsonb;
  v_at    integer;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Choosing photos is not open to your account.');
  IF p_do IS NULL OR p_do NOT IN ('use', 'no', 'new', 'facts') OR length(v_row) > 64 OR (p_do IN ('use', 'facts') AND jsonb_typeof(p_home) IS DISTINCT FROM 'object') THEN
    RAISE EXCEPTION 'Use, or Don''t use.' USING ERRCODE = '22023';
  END IF;
  v_sub := public.mkt_product_brand('2990');
  SELECT * INTO v_p FROM public.mkt_delivery_photos p WHERE p.photo_id = p_photo;
  v_key := CASE WHEN p_do = 'use' THEN v_row ELSE v_p.model_key END;
  -- The product first, then the photo: whoever writes on that product takes them in this order too.
  IF v_key IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('mkt_product:2990:' || v_key));
  END IF;
  SELECT * INTO v_p FROM public.mkt_delivery_photos p WHERE p.photo_id = p_photo FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That photo is not there any more.' USING ERRCODE = 'P0002';
  END IF;
  -- Pressed on by somebody else meanwhile: whoever pressed looks again.
  IF p_seen <> coalesce(v_p.stands, 'new') OR (p_do = 'use' AND v_p.stands = 'use') OR (p_do = 'facts' AND v_p.stands IS DISTINCT FROM 'use') OR (p_do <> 'use' AND v_p.model_key IS DISTINCT FROM v_key) THEN
    RAISE EXCEPTION 'Somebody pressed on that photo meanwhile. Look at it again.' USING ERRCODE = 'PT409';
  END IF;
  IF p_do = 'use' AND v_p.off_at IS NOT NULL THEN
    RAISE EXCEPTION 'The ERP took that photo back.' USING ERRCODE = '22023';
  END IF;

  IF p_do = 'use' OR v_p.stands = 'use' THEN
    v_doc := public.mkt_product_rows(v_sub.id, v_sub.code, ARRAY[v_key], true) -> 0;
    IF v_doc IS NULL THEN
      RAISE EXCEPTION 'That product is not there any more.' USING ERRCODE = 'P0002';
    END IF;
    SELECT h.v || jsonb_build_object('place', h.o - 1) INTO v_was FROM jsonb_array_elements(v_doc -> 'homes') WITH ORDINALITY h(v, o) WHERE h.v ->> 'from' = p_photo LIMIT 1;
    v_homes := coalesce((SELECT jsonb_agg(CASE WHEN h.v ->> 'from' = p_photo THEN h.v || jsonb_build_object('facts', coalesce(p_home -> 'facts', '{}'::jsonb)) ELSE h.v END ORDER BY h.o)
                           FROM jsonb_array_elements(v_doc -> 'homes') WITH ORDINALITY h(v, o) WHERE p_do = 'facts' OR h.v ->> 'from' IS DISTINCT FROM p_photo), '[]'::jsonb);
    IF p_do = 'use' THEN
      v_at := CASE WHEN p_home ->> 'place' ~ '^[0-9]{1,3}$' THEN least((p_home ->> 'place')::integer, jsonb_array_length(v_homes)) ELSE jsonb_array_length(v_homes) END;
      v_homes := jsonb_insert(v_homes, ARRAY[v_at::text], (p_home - '{place,ok,from}'::text[]) || jsonb_build_object('from', p_photo, 'ok', true));
    END IF;
    PERFORM set_config('app.delivery_photo', p_photo, true);
    v_doc := public.mkt_product_save('2990', v_key, (v_doc ->> 'rev')::integer, jsonb_strip_nulls(jsonb_build_object('homes', v_homes, 'pos', v_doc #> '{pos,seen}')));
    PERFORM set_config('app.delivery_photo', '', true);
    v_home := (SELECT h FROM jsonb_array_elements(v_doc -> 'homes') h WHERE h ->> 'from' = p_photo LIMIT 1);
    IF p_do = 'use' AND v_home -> 'ok' IS DISTINCT FROM 'true'::jsonb THEN
      RAISE EXCEPTION 'That photo was not made for customers.' USING ERRCODE = '22023';
    END IF;
  END IF;
  -- One in use stands as its home does (mkt_delivery_settle).
  IF p_do = 'no' AND v_p.stands IS DISTINCT FROM 'use' THEN
    v_p.passed := array_remove(v_p.passed, v_row) || v_row;
    IF EXISTS (SELECT 1 FROM public.mkt_deliveries d CROSS JOIN LATERAL jsonb_array_elements(d.sofas) s WHERE d.delivery_id = v_p.delivery_id AND coalesce(s ->> 'modelId', '') <> ALL (v_p.passed)) THEN
      -- Another model of the same delivery: the photo is new under that one still.
      UPDATE public.mkt_delivery_photos p SET passed = v_p.passed WHERE p.photo_id = p_photo;
    ELSE
      UPDATE public.mkt_delivery_photos p SET passed = v_p.passed, stands = 'no', model_key = nullif(v_row, ''), pressed_by = auth.uid(), by_name = public.mkt_actor(), pressed_at = now()
       WHERE p.photo_id = p_photo;
    END IF;
  ELSIF p_do = 'new' THEN
    UPDATE public.mkt_delivery_photos p SET passed = array_remove(p.passed, v_row), stands = NULL, model_key = NULL, pressed_by = NULL, by_name = NULL, pressed_at = NULL WHERE p.photo_id = p_photo;
  END IF;
  RETURN jsonb_build_object('n', public.mkt_delivery_counts(), 'stands', (SELECT p.stands FROM public.mkt_delivery_photos p WHERE p.photo_id = p_photo), 'key', v_key, 'home', v_home, 'was', v_was,
           'copy', coalesce(v_doc -> 'copy', 'false'::jsonb));
END
$fn$;

-- ── The functions that were there ───────────────────────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_product_shots(jsonb, jsonb, jsonb, boolean, jsonb)',
  $q$v_f := v_f || jsonb_build_object('area', coalesce(x ->> 'area', ''), 'lay', coalesce(x ->> 'lay', ''), 'say', coalesce(x ->> 'say', ''), 'ok',$q$,
  $q$v_f := public.mkt_home_kept(v_f, x,$q$);

SELECT pg_temp.swap_check('public.mkt_product_save(text, text, integer, jsonb)',
  $q$v_r.homes := public.mkt_product_unsay(coalesce(v_out -> 'homes', '[]'::jsonb), v_r.withdrawn);$q$,
  $q$v_r.homes := public.mkt_delivery_stay(public.mkt_product_unsay(coalesce(v_out -> 'homes', '[]'::jsonb), v_r.withdrawn), v_r.homes);$q$);
-- …and the POS's story in its place, with photos in use beside it, is ours from there on: the POS has none of them.
SELECT pg_temp.swap_check('public.mkt_product_save(text, text, integer, jsonb)',
  $q$IF NOT v_r.written AND p_patch ?| ARRAY['items', 'secs', 'photos', 'hero', 'homes', 'homesOn'] THEN$q$,
  $q$IF NOT v_r.written AND (p_patch ?| ARRAY['items', 'secs', 'photos', 'hero', 'homes', 'homesOn'] OR v_r.homes <> '[]'::jsonb) THEN$q$);
SELECT pg_temp.swap_check('public.mkt_product_save(text, text, integer, jsonb)',
  $q$v_r.homes := public.mkt_product_unsay(coalesce(v_pos.homes, '[]'::jsonb), v_r.withdrawn);$q$,
  $q$v_r.homes := public.mkt_delivery_stay(public.mkt_product_unsay(coalesce(v_pos.homes, '[]'::jsonb), v_r.withdrawn), v_r.homes);$q$);
SELECT pg_temp.swap_check('public.mkt_product_take_over()',
  $q$hero = EXCLUDED.hero, homes = EXCLUDED.homes,$q$,
  $q$hero = EXCLUDED.hero, homes = public.mkt_delivery_stay(EXCLUDED.homes, s.homes),$q$);

SELECT pg_temp.swap_check('public.mkt_shell()',
  $q$'calendar', coalesce((v_mine ->> 'today')::int, 0),$q$,
  $q$'calendar', coalesce((v_mine ->> 'today')::int, 0),
      -- Photos from deliveries nobody pressed yet, for whoever may.
      'product', CASE WHEN coalesce(public.has_any_action(ARRAY['marketing.edit']), false) THEN
                   (SELECT count(*) FROM public.mkt_delivery_photos p WHERE p.stands IS NULL AND p.off_at IS NULL AND p.path IS NOT NULL) ELSE 0 END,$q$);

-- ── Who may call what ───────────────────────────────────────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.mkt_home_facts(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_home_kept(jsonb, jsonb, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_delivery_stay(jsonb, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_delivery_settle() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_delivery_counts() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_delivery_book(text, text, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_delivery_press(text, text, text, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_home_facts(jsonb), public.mkt_home_kept(jsonb, jsonb, boolean), public.mkt_delivery_stay(jsonb, jsonb), public.mkt_delivery_counts() TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_delivery_book(text, text, integer), public.mkt_delivery_press(text, text, text, jsonb, text) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
