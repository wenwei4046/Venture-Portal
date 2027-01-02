-- 20270108100000_marketing_pos_photo.sql
-- 2027-01-02 — Marketing › Product: the photo the 2990 POS shows of a product in its catalogue is put up here, and nowhere else. Loo: "POS system 是从 Marketing View 这边来 upload 那个 product 的照片。
-- 原本 House ERP 那边 upload 照片，你就给它 sync 就好 … 以后换照片只能从 Marketing 这边换". Until now it was sent up in the Houzs ERP (product_models.photo_url), which the POS reads.
--
--   mkt_product_stories.pos_photo, .pos_photo_at   NEW   that photo, and when it was last put, changed or taken off here (NULL: nobody here ever said, and the ERP keeps what it has). IT IS NOT ONE
--                                                        OF THE STORY'S: a sofa on white in the catalogue, a room in its story. Another telling in the story's place leaves it, it makes no draft,
--                                                        it waits for no Publish, and it goes alone — no word of a draft with it, none of the story's photos
--   mkt_pos_photos, mkt_pos_photos_feed            NEW   what the ERP was told of each product, and what it says it has put in; whether it is answered at all (open_since) and when it asked last
--   erp_pos_photos_asked(text, text[])             NEW   GET /api/erp/v1/product-photos: the whole list, or that nothing changed. The service role's alone
--   erp_pos_photo_file(text)                       NEW   …/<photoId>: where that one is, while a product has it. The service role's alone
--   mkt_pos_photo_is(jsonb)                        NEW   whether the POS has it, for the product's page
--
-- NOTHING IS SENT: the ERP asks, once a minute, with the key its feed has (docs/erp-sync/contract.md §17). What is not in the list stays there as it is. It is answered from the day this says so,
-- once the photos in use had been brought over:   UPDATE public.mkt_pos_photos_feed SET open_since = now();   and held off again with NULL.
--
-- By statements swapped in PRODUCTION's bodies (md5(prosrc) without its CRs, read 2027-01-02):
--   mkt_product_rows(uuid,text,text[],boolean)  391768c7dfb10cb5a01484f05635df64   a product's own photo; in a list of 2990's that one alone is its picture — what the POS shows, or nothing —;
--                                                                                  one the ERP took off its list does not stay for a photo's sake
--   mkt_product_save(text,text,integer,jsonb)   fa93001bf2f3c2c2ca7526ef829bff42   + posPhoto: a JPG, PNG or WebP of its own, 4 MB at the most, or null
--   mkt_product_seen(jsonb)                     8a06bca320c9f158be0353913a3d83e6   + posPhotoIs
--   mkt_product_sweep()                         4dcee7b2ea94de41e7bd9282341850cb   one deleted for good takes it along
--   mkt_lib_unfiled(text)                       d00679ab5d1fc2687576e556e93962c4   its file is in use: nobody takes it away from under it
--   lead_ai_catalogue(uuid,text)                0c47b66cf4e870c15a36b60e26644d80   it is none of what Lead View's AI reads
-- No row policy is made or changed. Safe to run twice; the app of before goes on working over it. PGlite: tests/member-sql/validate-marketing-pos-photo.mjs.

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

-- ── The photo ───────────────────────────────────────────────────────────────────────────────────────────────────────

ALTER TABLE public.mkt_product_stories
  ADD COLUMN IF NOT EXISTS pos_photo    jsonb CHECK (jsonb_typeof(pos_photo) = 'object'),
  ADD COLUMN IF NOT EXISTS pos_photo_at timestamptz;
COMMENT ON COLUMN public.mkt_product_stories.pos_photo IS 'The photo the POS''s catalogue shows of it, as a story''s photo is kept: { id, path, preview, name, size, mime, by, at }, always a file of its own. None of its story''s (2027-01-02).';
COMMENT ON COLUMN public.mkt_product_stories.pos_photo_at IS 'When that photo was last put, changed or taken off here. NULL: nobody here ever said, and the ERP keeps the one it has.';

-- In the history: that it changed, when and by whom; not the file's own line.
SELECT public.audit_register('mkt_product_stories', 'Marketing product stories', 'Marketing', '{marketing}', 'all', p_keys => '{id}', p_labels => '{name}',
  p_ignore => '{rev,updated_at,updated_by,by_name,series_own,telling,typed_at,out_by,out_story,pos_series,withdrawn,held}', p_omit => '{story,spec,photos,homes,gone,kept,pos_seen,withdrawn,pos_photo}', p_diff => true);

-- ── What the ERP was told, and what it has ──────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.mkt_pos_photos (
  -- The ERP's model id.
  model_key text PRIMARY KEY CHECK (length(model_key) BETWEEN 1 AND 64),
  -- The photo it was told last, by its id, and the one it says it has put in. '': none.
  sent      text NOT NULL,
  has       text,
  has_at    timestamptz
);
COMMENT ON TABLE public.mkt_pos_photos IS 'Which photo of each product the Houzs ERP was told, and which one it says its POS shows (2027-01-02).';

CREATE TABLE IF NOT EXISTS public.mkt_pos_photos_feed (
  id         boolean PRIMARY KEY DEFAULT true CHECK (id),
  -- NULL: held off. The ERP is told nothing, and its own photos are changed there.
  open_since timestamptz,
  -- The list it was given last, by its version; when it asked last.
  given      text,
  read_at    timestamptz
);
COMMENT ON TABLE public.mkt_pos_photos_feed IS 'One line: since when the Houzs ERP is told the products'' photos, and when it asked last (2027-01-02).';
INSERT INTO public.mkt_pos_photos_feed (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.mkt_pos_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mkt_pos_photos_feed ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mkt_pos_photos, public.mkt_pos_photos_feed FROM PUBLIC, anon, authenticated;
SELECT public.audit_register('mkt_pos_photos', 'Product photos in the POS', 'Marketing', '{}', 'none',
  p_reason => 'What the Houzs ERP was told and says it has: written by its questions');
SELECT public.audit_register('mkt_pos_photos_feed', 'Product photos'' feed', 'Marketing', '{}', 'none',
  p_reason => 'When the Houzs ERP asked last: written by its questions');

-- Of a product as its page reads it: { in: the POS has this very photo — or none, where it has none here —, at: since when, asked, quiet: it has not asked for a while }. NULL: typed here,
-- never said here, or the ERP is not told yet.
CREATE OR REPLACE FUNCTION public.mkt_pos_photo_is(p_doc jsonb)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_f public.mkt_pos_photos_feed;
  v_t public.mkt_pos_photos;
BEGIN
  SELECT * INTO v_f FROM public.mkt_pos_photos_feed f;
  IF v_f.open_since IS NULL OR p_doc @> '{"typed": true}'::jsonb OR p_doc ->> 'posPhotoAt' IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT * INTO v_t FROM public.mkt_pos_photos t WHERE t.model_key = p_doc ->> 'key';
  RETURN jsonb_build_object('in', coalesce(v_t.has = coalesce(p_doc #>> '{posPhoto,id}', ''), false), 'at', v_t.has_at, 'asked', v_f.read_at,
           'quiet', coalesce(v_f.read_at < now() - interval '5 minutes', true));
END
$fn$;

-- ── The functions that were there ───────────────────────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_product_rows(uuid, text, text[], boolean)',
  $q$OR EXISTS (SELECT 1 FROM public.mkt_product_stories s WHERE s.subsidiary_id = p_sub AND s.model_key = e.erp_id::text))$q$,
  $q$OR EXISTS (SELECT 1 FROM public.mkt_product_stories s WHERE s.subsidiary_id = p_sub AND s.model_key = e.erp_id::text
                                                         AND (s.written OR s.published IS NOT NULL OR s.series_own OR s.pos_photo_at IS NULL)))$q$);
SELECT pg_temp.swap_check('public.mkt_product_rows(uuid, text, text[], boolean)',
  $q$r.telling, r.kept, r.pos_seen, r.price,$q$, $q$r.telling, r.kept, r.pos_seen, r.price, r.pos_photo, r.pos_photo_at,$q$);
SELECT pg_temp.swap_check('public.mkt_product_rows(uuid, text, text[], boolean)',
  $q$'photos', x.photos, 'hero', x.hero, 'homes', x.homes,$q$, $q$'photos', x.photos, 'hero', x.hero, 'posPhoto', x.pos_photo, 'posPhotoAt', x.pos_photo_at, 'homes', x.homes,$q$);
SELECT pg_temp.swap_check('public.mkt_product_rows(uuid, text, text[], boolean)',
  $q$ELSE jsonb_build_object('face', f.v) END$q$,
  $q$-- Its own photo; of one typed here without one, its story's.
                ELSE jsonb_build_object('face', CASE WHEN x.pos_photo IS NOT NULL THEN jsonb_strip_nulls(jsonb_build_object('path', x.pos_photo -> 'path', 'preview', x.pos_photo -> 'preview'))
                                                     WHEN x.typed THEN f.v END) END$q$);

SELECT pg_temp.swap_check('public.mkt_product_save(text, text, integer, jsonb)',
  $q$-- What names a photo follows the photos: one taken off is named nowhere.$q$,
  $q$-- The one its POS shows: no photo of its story's, and no word of it.
  IF p_patch ? 'posPhoto' THEN
    v_out := public.mkt_product_shots(CASE WHEN jsonb_typeof(p_patch -> 'posPhoto') = 'object' THEN jsonb_build_array(p_patch -> 'posPhoto') ELSE '[]'::jsonb END,
               CASE WHEN v_r.pos_photo IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(v_r.pos_photo) END, v_r.gone, false);
    IF v_out #> '{now,0}' IS NOT NULL
       AND (v_out #>> '{now,0,mime}' IS NULL OR v_out #>> '{now,0,mime}' NOT IN ('image/jpeg', 'image/png', 'image/webp') OR (v_out #>> '{now,0,size}')::bigint > 4194304) THEN
      RAISE EXCEPTION 'A JPG, PNG or WebP of 4 MB at the most.' USING ERRCODE = '22023';
    END IF;
    v_r.pos_photo := v_out #> '{now,0}';
    v_r.pos_photo_at := now();
    v_r.gone := v_out -> 'gone';
  END IF;
  -- What names a photo follows the photos: one taken off is named nowhere.$q$);
SELECT pg_temp.swap_check('public.mkt_product_save(text, text, integer, jsonb)',
  $q$typed_at, withdrawn, held, created_by, updated_by, by_name)$q$, $q$typed_at, withdrawn, held, pos_photo, pos_photo_at, created_by, updated_by, by_name)$q$);
SELECT pg_temp.swap_check('public.mkt_product_save(text, text, integer, jsonb)',
  $q$coalesce(v_r.withdrawn, '{}'), v_r.held, auth.uid(), auth.uid(), public.mkt_actor());$q$,
  $q$coalesce(v_r.withdrawn, '{}'), v_r.held, v_r.pos_photo, v_r.pos_photo_at, auth.uid(), auth.uid(), public.mkt_actor());$q$);
SELECT pg_temp.swap_check('public.mkt_product_save(text, text, integer, jsonb)',
  $q$held = v_r.held, rev = s.rev + 1,$q$, $q$held = v_r.held, pos_photo = v_r.pos_photo, pos_photo_at = v_r.pos_photo_at, rev = s.rev + 1,$q$);

SELECT pg_temp.swap_check('public.mkt_product_seen(jsonb)',
  $q$RETURN p_doc || jsonb_build_object(
    'copy',$q$, $q$RETURN p_doc || jsonb_build_object(
    'posPhotoIs', public.mkt_pos_photo_is(p_doc),
    'copy',$q$);

SELECT pg_temp.swap_check('public.mkt_product_sweep()',
  $q$s.photos || s.homes || s.gone || public.mkt_product_aside(s.kept) AS files$q$, $q$s.photos || s.homes || s.gone || coalesce(s.pos_photo, '[]'::jsonb) || public.mkt_product_aside(s.kept) AS files$q$);
SELECT pg_temp.swap_check('public.mkt_lib_unfiled(text)',
  $q$jsonb_array_elements(ps.photos || ps.homes || ps.gone || public.mkt_product_aside(ps.kept)) pf$q$,
  $q$jsonb_array_elements(ps.photos || ps.homes || ps.gone || coalesce(ps.pos_photo, '[]'::jsonb) || public.mkt_product_aside(ps.kept)) pf$q$);

DO $$
BEGIN
  -- None: Marketing's own tables stand alone (the PGlite suites).
  IF to_regprocedure('public.lead_ai_catalogue(uuid, text)') IS NOT NULL THEN
    PERFORM pg_temp.swap_check('public.lead_ai_catalogue(uuid, text)', $q$'telling', 'rev', 'skus'];$q$, $q$'telling', 'rev', 'skus', 'posPhoto', 'posPhotoAt'];$q$);
  END IF;
END
$$;

-- ── The ERP asks ────────────────────────────────────────────────────────────────────────────────────────────────────

-- { version, same: true } while it has all of it, else { version, photos: [{ modelId, photoId, mime, bytes }] } — every product of 2990's whose photo was ever said here, `photoId` null for one that has
-- none any more. p_have: the version of the list it has put in, but for the products in p_not, which it could not: then the list comes again. { off: true }: held off.
CREATE OR REPLACE FUNCTION public.erp_pos_photos_asked(p_have text DEFAULT NULL, p_not text[] DEFAULT '{}')
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_f       public.mkt_pos_photos_feed;
  v_not     text[] := coalesce(p_not, '{}');
  v_photos  jsonb;
  v_version text;
  v_new     integer;
BEGIN
  SELECT * INTO v_f FROM public.mkt_pos_photos_feed f FOR UPDATE;
  IF v_f.open_since IS NULL THEN
    RETURN '{"off": true}'::jsonb;
  END IF;
  IF p_have = v_f.given THEN
    UPDATE public.mkt_pos_photos t SET has = t.sent, has_at = now() WHERE t.has IS DISTINCT FROM t.sent AND t.model_key <> ALL (v_not);
  END IF;
  -- One the ERP took off its list is sold no more: nothing is said of it.
  v_photos := (SELECT coalesce(jsonb_agg(jsonb_build_object('modelId', s.model_key, 'photoId', s.pos_photo -> 'id', 'mime', s.pos_photo -> 'mime', 'bytes', s.pos_photo -> 'size') ORDER BY s.model_key), '[]'::jsonb)
                 FROM public.mkt_product_stories s
                 JOIN public.mkt_subsidiaries c ON c.id = s.subsidiary_id AND c.code = '2990'
                 JOIN public.erp_product_models e ON e.erp_id::text = s.model_key AND e.erp_company_id = 2 AND e.removed_at IS NULL
                WHERE s.pos_photo_at IS NOT NULL AND NOT s.typed AND s.deleted_at IS NULL);
  v_version := md5(coalesce((SELECT string_agg((p ->> 'modelId') || ':' || coalesce(p ->> 'photoId', ''), ',' ORDER BY p ->> 'modelId') FROM jsonb_array_elements(v_photos) p), ''));
  IF v_version IS DISTINCT FROM v_f.given THEN
    INSERT INTO public.mkt_pos_photos AS t (model_key, sent)
    SELECT p ->> 'modelId', coalesce(p ->> 'photoId', '') FROM jsonb_array_elements(v_photos) p
    ON CONFLICT (model_key) DO UPDATE SET sent = EXCLUDED.sent WHERE t.sent <> EXCLUDED.sent;
    GET DIAGNOSTICS v_new = ROW_COUNT;
    IF v_new > 0 THEN
      -- Noted where the feed's other deliveries are; a log that fails takes no answer with it.
      BEGIN
        INSERT INTO public.erp_sync_events (doc_no, status, message, snapshot_at)
        VALUES ('product-photos', 'applied', v_new || ' product photo' || CASE WHEN v_new = 1 THEN '' ELSE 's' END || ' told to the ERP', now());
      EXCEPTION WHEN OTHERS THEN
        NULL;
      END;
    END IF;
  END IF;
  UPDATE public.mkt_pos_photos_feed f SET given = v_version, read_at = now() WHERE f.given IS DISTINCT FROM v_version OR f.read_at IS NULL OR f.read_at < now() - interval '50 seconds';
  RETURN jsonb_build_object('version', v_version) || CASE WHEN p_have = v_version AND v_not = '{}' THEN '{"same": true}'::jsonb ELSE jsonb_build_object('photos', v_photos) END;
END
$fn$;

-- The file of a photo the ERP was told: only while a product has it. NULL: none has, or it is held off.
CREATE OR REPLACE FUNCTION public.erp_pos_photo_file(p_photo text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN (SELECT jsonb_build_object('path', s.pos_photo -> 'path', 'mime', s.pos_photo -> 'mime')
            FROM public.mkt_product_stories s
            JOIN public.mkt_subsidiaries c ON c.id = s.subsidiary_id AND c.code = '2990'
           WHERE s.pos_photo ->> 'id' = p_photo AND NOT s.typed AND s.deleted_at IS NULL AND EXISTS (SELECT 1 FROM public.mkt_pos_photos_feed f WHERE f.open_since IS NOT NULL)
           LIMIT 1);
END
$fn$;

COMMENT ON FUNCTION public.erp_pos_photos_asked(text, text[]) IS 'GET /api/erp/v1/product-photos: which photo each of 2990''s products has in the POS''s catalogue, as Marketing put it up — ids alone —, or that nothing changed. The ERP sends a version back once it has put it in.';

REVOKE ALL ON FUNCTION public.mkt_pos_photo_is(jsonb), public.erp_pos_photos_asked(text, text[]), public.erp_pos_photo_file(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_pos_photo_is(jsonb), public.erp_pos_photos_asked(text, text[]), public.erp_pos_photo_file(text) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
