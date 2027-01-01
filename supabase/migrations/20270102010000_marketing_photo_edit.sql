-- 20270102010000_marketing_photo_edit.sql
-- 2027-01-02 — Marketing › Product: a driver's photo is changed by hand before it is put in use (Loo, 1 January in the evening: "给 marketing 他们自己手动按 use 之前，他们可以按 edit 那个照片，
-- 这样就不需要 AI 那边确认"): a printed address covered, the photo cut down or turned, in the browser. Over 20270101200000 and 20270101210000.
--
--   mkt_delivery_photos.edit             NEW   the file it was changed to (bucket marketing, product/<uuid>/edit.jpg): it stands for the photo from then on, on Marketing's pages, and
--                                              *Use* makes the version customers see out of it. None: the driver's own — which stays as it is, and can be gone back to
--   mkt_delivery_edit(text,text,text)    NEW   Edit: of one that is not in use
--
-- By statements swapped in the functions those two made:
--   mkt_delivery_book(text,text,integer)           each photo with its edit
--   mkt_delivery_press(text,text,text,jsonb,text)  *Use* says which edit its version was made of: another one stands there by now, and it is refused (PT409) — an address somebody has
--                                                  just covered does not go out from a page that was open before
--   mkt_lib_unfiled(text)                          the file of an edit is filed: nobody takes it away from under its photo
--   mkt_delivery_sweep()                           it goes with its photo; one that stands for no photo, a day after it came
-- No row policy is made or changed. Safe to run twice; the app of before goes on working over it. PGlite: tests/member-sql/validate-marketing-photo-edit.mjs.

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

ALTER TABLE public.mkt_delivery_photos ADD COLUMN IF NOT EXISTS edit text UNIQUE CHECK (edit ~ '^product/[0-9a-f-]{36}/edit\.jpg$');
COMMENT ON COLUMN public.mkt_delivery_photos.edit IS 'The file it was changed to by hand before its Use (2027-01-02): it stands for the photo. None: as the driver took it (path).';

-- `p_path`: what it was changed to, just put into the bucket; none: the driver's own again. `p_was`: what stood for it where it was changed — another one by now, and it is refused.
CREATE OR REPLACE FUNCTION public.mkt_delivery_edit(p_photo text, p_path text, p_was text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_p public.mkt_delivery_photos;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Changing photos is not open to your account.');
  SELECT * INTO v_p FROM public.mkt_delivery_photos p WHERE p.photo_id = p_photo FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That photo is not there any more.' USING ERRCODE = 'P0002';
  END IF;
  -- Asked again, for the answer was lost: it is done.
  IF v_p.stands IS DISTINCT FROM 'use' AND v_p.edit IS NOT DISTINCT FROM p_path THEN
    RETURN;
  END IF;
  IF v_p.stands = 'use' OR v_p.edit IS DISTINCT FROM p_was THEN
    RAISE EXCEPTION 'Somebody worked on that photo meanwhile. Look at it again.' USING ERRCODE = 'PT409';
  END IF;
  IF p_path IS NOT NULL AND (p_path !~ '^product/[0-9a-f-]{36}/edit\.jpg$' OR NOT EXISTS (SELECT 1 FROM public.file_objects o WHERE o.bucket_id = 'marketing' AND o.name = p_path)
     OR NOT public.mkt_lib_unfiled(p_path)) THEN
    RAISE EXCEPTION 'That photo is not there. Change it again.' USING ERRCODE = 'P0002';
  END IF;
  UPDATE public.mkt_delivery_photos p SET edit = p_path WHERE p.photo_id = p_photo;
END
$fn$;

SELECT pg_temp.swap_check('public.mkt_delivery_book(text, text, integer)',
  $q$'passed', p.passed)$q$,
  $q$'passed', p.passed, 'edit', p.edit)$q$);

SELECT pg_temp.swap_check('public.mkt_delivery_press(text, text, text, jsonb, text)',
  $q$OR (p_do = 'use' AND v_p.stands = 'use') OR$q$,
  $q$OR (p_do = 'use' AND (v_p.stands = 'use' OR v_p.edit IS DISTINCT FROM p_home ->> 'edit')) OR$q$);
SELECT pg_temp.swap_check('public.mkt_delivery_press(text, text, text, jsonb, text)',
  $q$(p_home - '{place,ok,from}'::text[])$q$,
  $q$(p_home - '{place,ok,from,edit}'::text[])$q$);

SELECT pg_temp.swap_check('public.mkt_lib_unfiled(text)',
  $q$WHERE dp.path = p_name)$q$,
  $q$WHERE dp.path = p_name OR dp.edit = p_name)$q$);

SELECT pg_temp.swap_check('public.mkt_delivery_sweep()',
  $q$SELECT p.photo_id, p.path FROM public.mkt_delivery_photos p$q$,
  $q$SELECT p.photo_id, p.path, p.edit FROM public.mkt_delivery_photos p$q$);
SELECT pg_temp.swap_check('public.mkt_delivery_sweep()',
  $q$SET path = NULL FROM over$q$,
  $q$SET path = NULL, edit = NULL FROM over$q$);
SELECT pg_temp.swap_check('public.mkt_delivery_sweep()',
  $q$AND o.name = over.path;$q$,
  $q$AND o.name IN (over.path, over.edit);
  -- What a photo was changed to, and is not any more.
  DELETE FROM public.file_objects o
   WHERE o.bucket_id = 'marketing' AND o.name ~ '^product/[0-9a-f-]{36}/edit\.jpg$' AND o.created_at < now() - interval '1 day'
     AND NOT EXISTS (SELECT 1 FROM public.mkt_delivery_photos p WHERE p.edit = o.name);$q$);

REVOKE ALL ON FUNCTION public.mkt_delivery_edit(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_delivery_edit(text, text, text) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
