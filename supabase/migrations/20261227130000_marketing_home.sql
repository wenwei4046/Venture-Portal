-- 20261227130000_marketing_home.sql
-- 2026-12-27 — Marketing View v2, PR 14: the buddies' Home with Upload 3D, and what Working Buddy speaks
-- (docs/design_handoff_marketing_view_v2/notes/03, 04, 19).
--
--   1. THE ROOM HAS A NEW SHAPE, in the column it was in (mkt_spaces.room):
--        {wall, floor, art, has: {<piece>: [x, how far from the wall or how high on it, turned, colour]}}
--      x in units from the middle of the room; a piece of the tray once, a model of one's own as m:<id>. What was kept in the
--      old shape ({wall, floor, items}) stays as it is until its owner changes something: the app draws a given home for it.
--      It is saved piece by piece (mkt_home_save), so two computers never put one's whole room over the other's; the old
--      page's whole room (mkt_space_save) is refused once the new one is there.
--   2. A MODEL OF ONE'S OWN (mkt_home_models): its eight pictures on one sheet under space/, which everybody's room draws,
--      and the file itself under mine/, which the bucket opens to its owner alone (policies mkt_space_mine_*, 23 Oct 2026).
--      Deleted: out of the room and the bucket.
--   3. EVERYBODY'S HOME IN ONE READ (mkt_homes): who lives there, the room, the models that stand in it, the trophies, the
--      hearts. The trophies are counted from the stages one finished this quarter (mkt_home_cups).
--   4. HEARTS (mkt_home_likes), and what goes to the team chat by itself: a sticker, a photo, a snack given to somebody's
--      buddy, a home liked — mkt_chat.data says which; its body says it in plain words too, for whoever reads words alone
--      (the phone app until its turn, the review, the AI connector).
--   5. SPEAKS (mkt_spaces.buddy.lang): 中文 or English. An old page that saves without it leaves it as it was.
--
-- Every function that was there starts from PRODUCTION's body, a statement swapped (pg_temp.swap_check — production's own,
-- whitespace-blind, exactly once; read 2026-12-27, md5(prosrc)):
--     mkt_space_save      0ff34c6de2d57fe1545773719c12efda
--     mkt_buddy_save      f559fbe7bc63fd70be8d107991654f9c
--     mkt_chat_thread     f0c330f1d1296c4d1bea2da111660805
--     mkt_lib_unfiled     56731a5db482813d5dfe9625bdc18262   (with 20261227090000, the Library’s small pictures)
-- mkt_space, mkt_space_of, mkt_lobby, mkt_buddy, mkt_chat_send, mkt_chat_list and mkt_chat_read stay as they are: the app that
-- runs meanwhile, and the phone app, call them as before.
-- Safe to run twice. PGlite: tests/member-sql/validate-marketing-home.mjs.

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

CREATE TABLE IF NOT EXISTS public.mkt_home_models (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name       text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 24),
  -- The eight pictures, on one sheet: Marketing's to see.
  sheet      text NOT NULL UNIQUE CHECK (sheet ~ '^space/[0-9a-f-]{36}/[^/]+$'),
  -- {w, h, sides: [{at: [x, y, w, h] px on the sheet, box: [left, top, w, h] units from its foot, foot: [half its width, half its depth]}]}
  shots      jsonb NOT NULL CHECK (jsonb_typeof(shots) = 'object'),
  -- The model itself: its owner's alone.
  file       text NOT NULL UNIQUE CHECK (file ~ '^mine/[0-9a-f-]{36}/[^/]+$'),
  size       bigint NOT NULL DEFAULT 0 CHECK (size >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mkt_home_models_user ON public.mkt_home_models (user_id, created_at);
ALTER TABLE public.mkt_home_models ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mkt_home_models FROM PUBLIC, anon, authenticated;
SELECT public.audit_register('mkt_home_models', 'Marketing home models', 'Marketing', '{}', 'none', p_keys => '{id}',
  p_reason => 'A toy somebody put in their room; nothing in it is worth a history.');

CREATE TABLE IF NOT EXISTS public.mkt_home_likes (
  home_user uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  by_user   uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  at        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (home_user, by_user),
  CHECK (home_user <> by_user)
);
CREATE INDEX IF NOT EXISTS mkt_home_likes_by ON public.mkt_home_likes (by_user);
ALTER TABLE public.mkt_home_likes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mkt_home_likes FROM PUBLIC, anon, authenticated;
SELECT public.audit_register('mkt_home_likes', 'Marketing home likes', 'Marketing', '{}', 'none', p_keys => '{home_user,by_user}',
  p_reason => 'A heart given to a colleague''s room; the team chat says it.');

-- What a message is besides words: {stick, pet} · {photo, w, h, of} · {fed, pet, food} · {liked}.
ALTER TABLE public.mkt_chat ADD COLUMN IF NOT EXISTS data jsonb;
CREATE INDEX IF NOT EXISTS mkt_chat_photo ON public.mkt_chat ((data ->> 'photo')) WHERE data ? 'photo';

-- ── The trophies ────────────────────────────────────────────────────────────────────────────────────────────────────
-- What everybody reached this quarter, out of the stages they finished (note 03): by the due day · a day early · approved
-- with no changes · in a task somebody else began · videos (each once) · copy and scripts. By the office's days.
CREATE OR REPLACE FUNCTION public.mkt_home_cups()
RETURNS TABLE (staff uuid, ontime integer, early integer, first_try integer, help integer, reel integer, idea integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_from timestamptz := date_trunc('quarter', now() AT TIME ZONE 'Asia/Kuala_Lumpur') AT TIME ZONE 'Asia/Kuala_Lumpur';
BEGIN
  RETURN QUERY
  SELECT d.who,
         (count(*) FILTER (WHERE d.day <= d.due))::integer,
         (count(*) FILTER (WHERE d.day < d.due))::integer,
         (count(*) FILTER (WHERE d.asked AND d.ver <= 1))::integer,
         (count(*) FILTER (WHERE d.begun_by IS NOT NULL AND d.begun_by <> d.who))::integer,
         (count(DISTINCT d.project) FILTER (WHERE d.film AND NOT d.looks))::integer,
         (count(*) FILTER (WHERE d.words AND NOT d.looks))::integer
    FROM (SELECT s.owner_staff AS who, s.project_id AS project, s.ver, s.due_on AS due,
                 (s.done_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date AS day,
                 jsonb_array_length(public.mkt_levels_norm(s.appr)) > 0 AS asked,
                 coalesce((SELECT f.owner_staff FROM public.mkt_stages f WHERE f.project_id = s.project_id ORDER BY f.idx LIMIT 1), p.owner_staff) AS begun_by,
                 (p.q_type = 'content' OR p.title ~* '(reel|video|kol)') IS TRUE AS film,
                 s.name ~* '(copy|idea|script|concept)' AS words,
                 s.name ~* '(review|approv)' AS looks
            FROM public.mkt_stages s
            JOIN public.mkt_projects p ON p.id = s.project_id
           WHERE s.status = 'done' AND s.done_at >= v_from AND s.owner_staff IS NOT NULL
             AND p.deleted_at IS NULL AND p.status <> 'cancelled' AND NOT (p.kind = 'recurring' AND p.series_id IS NULL)) d
   GROUP BY d.who;
END
$fn$;

-- ── Everybody's home ────────────────────────────────────────────────────────────────────────────────────────────────
-- One's own first: the room as it is kept (NULL: nothing in the new shape yet), every model, how many hearts. Then each
-- colleague's who has a login: who lives there, the room, the models that stand in it (their pictures, never the file),
-- the trophies, the hearts and whether one is mine. Marketing · View.
CREATE OR REPLACE FUNCTION public.mkt_homes()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_me   uuid := public.mkt_me_staff();
  v_cups jsonb;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  SELECT coalesce(jsonb_object_agg(c.staff, jsonb_build_object('ontime', c.ontime, 'early', c.early, 'first', c.first_try, 'help', c.help,
                                                               'reel', c.reel, 'idea', c.idea)), '{}'::jsonb)
    INTO v_cups FROM public.mkt_home_cups() c;
  RETURN jsonb_build_object(
    'me', (
      SELECT jsonb_build_object('staff', r.staff_id, 'first', r.first_name, 'room', CASE WHEN sp.room ? 'has' THEN sp.room END,
                                'cups', coalesce(v_cups -> (r.staff_id::text), '{}'::jsonb),
                                'likes', (SELECT count(*) FROM public.mkt_home_likes l WHERE l.home_user = auth.uid()))
        FROM (SELECT 1) one
        LEFT JOIN public.mkt_roster() r ON r.staff_id = v_me
        LEFT JOIN public.mkt_spaces sp ON sp.user_id = auth.uid()),
    'models', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'sheet', m.sheet, 'shots', m.shots, 'file', m.file, 'size', m.size)
                       ORDER BY m.created_at, m.id)
        FROM public.mkt_home_models m WHERE m.user_id = auth.uid()), '[]'::jsonb),
    'people', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'staff', r.staff_id, 'first', r.first_name, 'title', r.title, 'buddy', public.mkt_buddies_shown(sp.buddy),
               'room', CASE WHEN sp.room ? 'has' THEN sp.room END,
               'models', coalesce((
                 SELECT jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name, 'sheet', m.sheet, 'shots', m.shots) ORDER BY m.created_at, m.id)
                   FROM public.mkt_home_models m
                  WHERE m.user_id = r.user_id AND sp.room -> 'has' ? ('m:' || m.id)), '[]'::jsonb),
               'cups', coalesce(v_cups -> (r.staff_id::text), '{}'::jsonb),
               'likes', (SELECT count(*) FROM public.mkt_home_likes l WHERE l.home_user = r.user_id),
               'liked', EXISTS (SELECT 1 FROM public.mkt_home_likes l WHERE l.home_user = r.user_id AND l.by_user = auth.uid()))
             ORDER BY r.first_name, r.staff_id)
        FROM public.mkt_roster() r
        LEFT JOIN public.mkt_spaces sp ON sp.user_id = r.user_id
       WHERE r.user_id IS NOT NULL AND r.user_id <> auth.uid()), '[]'::jsonb));
END
$fn$;

-- ── My room, piece by piece ─────────────────────────────────────────────────────────────────────────────────────────
-- Pieces checked and tidied: each the tray's or a model of its owner's, its place numbers within the room.
CREATE OR REPLACE FUNCTION public.mkt_home_pieces(p_has jsonb, p_user uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_hung  text[] := ARRAY['window', 'frame', 'ledge', 'clock', 'vines', 'lights'];
  v_stood text[] := ARRAY['rug', 'mat', 'sofa', 'chair', 'bean', 'pouf', 'bed', 'tent', 'slide', 'music', 'game', 'cam', 'books', 'table',
                          'lamp', 'plant', 'cactus'];
  v_k     text;
  v_v     jsonb;
  v_own   boolean;
  v_out   jsonb := '{}'::jsonb;
BEGIN
  IF jsonb_typeof(p_has) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Pick the pieces from the tray.' USING ERRCODE = '22023';
  END IF;
  FOR v_k, v_v IN SELECT e.key, e.value FROM jsonb_each(p_has) e LOOP
    v_own := left(v_k, 2) = 'm:';
    IF v_own THEN
      IF NOT EXISTS (SELECT 1 FROM public.mkt_home_models m WHERE m.user_id = p_user AND 'm:' || m.id = v_k) THEN
        RAISE EXCEPTION 'That model is not here any more.' USING ERRCODE = 'P0002';
      END IF;
    ELSIF NOT (v_k = ANY (v_hung || v_stood)) THEN
      RAISE EXCEPTION 'Pick the pieces from the tray.' USING ERRCODE = '22023';
    END IF;
    IF jsonb_typeof(v_v) IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'A piece''s place is numbers.' USING ERRCODE = '22023';
    END IF;
    IF jsonb_array_length(v_v) NOT BETWEEN 2 AND 4 OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_v) n WHERE jsonb_typeof(n) <> 'number') THEN
      RAISE EXCEPTION 'A piece''s place is numbers.' USING ERRCODE = '22023';
    END IF;
    v_out := v_out || jsonb_build_object(v_k, jsonb_build_array(
      round(least(40, greatest(-40, (v_v ->> 0)::numeric)), 2),
      CASE WHEN v_k = ANY (v_hung) THEN round(least(14, greatest(2, (v_v ->> 1)::numeric)), 2)
           ELSE round(least(0.92, greatest(0.02, (v_v ->> 1)::numeric)), 3) END,
      round(least(CASE WHEN v_own THEN 7 ELSE 1 END, greatest(0, coalesce((v_v ->> 2)::numeric, 0)))),
      round(least(CASE WHEN v_own THEN 6 ELSE 4 END, greatest(CASE WHEN v_own THEN -5 ELSE 0 END, coalesce((v_v ->> 3)::numeric, 0))))));
  END LOOP;
  RETURN v_out;
END
$fn$;

-- Only what changed: {wall?, floor?, art?, put?: {<piece>: [x, z, turned, colour]}, off?: [<piece>]}. base: the given home the
-- page drew, taken when nothing is kept in the new shape yet. art: one of the eight pictures given, or the drawing just sent —
-- in the place of the one it was drawn over (over?), for good: one hung from another computer meanwhile is refused once, and
-- the page shows it before it asks again.
CREATE OR REPLACE FUNCTION public.mkt_home_save(p_patch jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_was  jsonb;
  v_room jsonb;
  v_art  text;
  v_mime text;
  v_k    text;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Changing your home is not open to your account.');
  IF p_patch IS NULL OR jsonb_typeof(p_patch) IS DISTINCT FROM 'object' OR NOT (p_patch ?| ARRAY['wall', 'floor', 'art', 'put', 'off']) THEN
    RAISE EXCEPTION 'Nothing to save.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.mkt_spaces (user_id) VALUES (auth.uid()) ON CONFLICT (user_id) DO NOTHING;
  SELECT s.room INTO v_was FROM public.mkt_spaces s WHERE s.user_id = auth.uid() FOR UPDATE;
  IF p_patch ? 'over' AND v_was ? 'has' AND (v_was ->> 'art') IS DISTINCT FROM (p_patch ->> 'over') THEN
    RAISE EXCEPTION 'Another picture hangs there now, from another computer. Hang yours up again to replace it.' USING ERRCODE = 'PT409';
  END IF;
  v_room := CASE WHEN v_was ? 'has' THEN v_was
                 ELSE jsonb_build_object('wall', p_patch #> '{base,wall}', 'floor', p_patch #> '{base,floor}', 'art', p_patch #> '{base,art}',
                                         'has', public.mkt_home_pieces(coalesce(p_patch #> '{base,has}', '{}'::jsonb), auth.uid())) END;
  FOREACH v_k IN ARRAY ARRAY['wall', 'floor', 'art'] LOOP
    IF p_patch ? v_k THEN
      v_room := v_room || jsonb_build_object(v_k, p_patch -> v_k);
    END IF;
  END LOOP;
  IF coalesce(v_room ->> 'wall', '') NOT IN ('cream', 'blush', 'sage', 'sky', 'lilac', 'sun')
     OR coalesce(v_room ->> 'floor', '') NOT IN ('oak', 'walnut', 'tile', 'wool') THEN
    RAISE EXCEPTION 'Pick a wall and a floor from the tray.' USING ERRCODE = '22023';
  END IF;
  IF p_patch ? 'off' THEN
    IF jsonb_typeof(p_patch -> 'off') IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'Nothing to save.' USING ERRCODE = '22023';
    END IF;
    FOR v_k IN SELECT o FROM jsonb_array_elements_text(p_patch -> 'off') o LOOP
      v_room := jsonb_set(v_room, '{has}', (v_room -> 'has') - v_k);
    END LOOP;
  END IF;
  IF p_patch ? 'put' THEN
    v_room := jsonb_set(v_room, '{has}', (v_room -> 'has') || public.mkt_home_pieces(p_patch -> 'put', auth.uid()));
  END IF;
  IF (SELECT count(*) FROM jsonb_object_keys(v_room -> 'has')) > 60 THEN
    RAISE EXCEPTION 'The room is full — put something away first.' USING ERRCODE = '22023';
  END IF;

  v_art := v_room ->> 'art';
  IF coalesce(v_art, '') NOT IN ('hills', 'shapes', 'fish', 'cup', 'cake', 'leaf', 'horse', 'moon') AND v_art IS DISTINCT FROM (v_was ->> 'art') THEN
    SELECT o.metadata ->> 'mimetype' INTO v_mime FROM public.file_objects o
     WHERE o.bucket_id = 'marketing' AND o.name = v_art AND o.owner_id = auth.uid()::text;
    IF NOT FOUND OR v_art !~ '^space/[0-9a-f-]{36}/[^/]+$' THEN
      RAISE EXCEPTION 'Your picture has not arrived — hang it up again.' USING ERRCODE = 'P0002';
    END IF;
    IF coalesce(v_mime, '') NOT LIKE 'image/%' THEN
      RAISE EXCEPTION 'A picture here is an image.' USING ERRCODE = '22023';
    END IF;
  END IF;

  UPDATE public.mkt_spaces SET room = v_room, updated_at = now() WHERE user_id = auth.uid();
  -- The drawing that hung there: its bytes' row goes (R2's hourly sweep takes the bytes).
  IF v_was ? 'has' AND (v_was ->> 'art') LIKE 'space/%' AND (v_was ->> 'art') IS DISTINCT FROM v_art THEN
    DELETE FROM public.file_objects o WHERE o.bucket_id = 'marketing' AND o.name = v_was ->> 'art' AND o.owner_id = auth.uid()::text;
  END IF;
  RETURN v_room;
END
$fn$;

-- ── A model of one's own ────────────────────────────────────────────────────────────────────────────────────────────
-- Its pictures and its file, both just sent, and where it stands: into the room at once.
CREATE OR REPLACE FUNCTION public.mkt_home_model_add(p_name text, p_sheet text, p_shots jsonb, p_file text, p_at jsonb, p_base jsonb DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_pic  public.file_objects;
  v_own  public.file_objects;
  v_id   uuid;
  v_room jsonb;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Changing your home is not open to your account.');
  IF length(v_name) NOT BETWEEN 1 AND 24 THEN
    RAISE EXCEPTION 'Name it — at most 24 characters.' USING ERRCODE = '22023';
  END IF;
  -- One at a time a person.
  INSERT INTO public.mkt_spaces (user_id) VALUES (auth.uid()) ON CONFLICT (user_id) DO NOTHING;
  PERFORM 1 FROM public.mkt_spaces s WHERE s.user_id = auth.uid() FOR UPDATE;
  IF (SELECT count(*) FROM public.mkt_home_models m WHERE m.user_id = auth.uid()) >= 24 THEN
    RAISE EXCEPTION 'You have 24 models — delete one first.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_pic FROM public.file_objects o WHERE o.bucket_id = 'marketing' AND o.name = p_sheet AND o.owner_id = auth.uid()::text;
  IF NOT FOUND OR p_sheet !~ '^space/[0-9a-f-]{36}/[^/]+$' OR coalesce(v_pic.metadata ->> 'mimetype', '') NOT IN ('image/webp', 'image/png')
     OR coalesce((v_pic.metadata ->> 'size')::bigint, 0) > 10485760 THEN
    RAISE EXCEPTION 'Its pictures have not arrived — put it in your room again.' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO v_own FROM public.file_objects o WHERE o.bucket_id = 'marketing' AND o.name = p_file AND o.owner_id = auth.uid()::text;
  IF NOT FOUND OR p_file !~ '^mine/[0-9a-f-]{36}/[^/]+\.(glb|gltf|obj|stl)$' THEN
    RAISE EXCEPTION 'The model has not arrived — put it in your room again.' USING ERRCODE = 'P0002';
  END IF;
  IF coalesce((v_own.metadata ->> 'size')::bigint, 0) > 62914560 THEN
    RAISE EXCEPTION 'That is over 60 MB. Save a lighter one.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p_shots) IS DISTINCT FROM 'object' OR jsonb_typeof(p_shots -> 'w') IS DISTINCT FROM 'number' OR jsonb_typeof(p_shots -> 'h') IS DISTINCT FROM 'number'
     OR jsonb_typeof(p_shots -> 'sides') IS DISTINCT FROM 'array' OR length(p_shots::text) > 6000 THEN
    RAISE EXCEPTION 'Its pictures are not eight sides on a sheet.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_shots -> 'sides') <> 8 OR EXISTS (
       SELECT 1 FROM jsonb_array_elements(p_shots -> 'sides') s
        WHERE public.mkt_numbers(s -> 'at', 4) IS NOT TRUE OR public.mkt_numbers(s -> 'box', 4) IS NOT TRUE OR public.mkt_numbers(s -> 'foot', 2) IS NOT TRUE) THEN
    RAISE EXCEPTION 'Its pictures are not eight sides on a sheet.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.mkt_home_models (user_id, name, sheet, shots, file, size)
  VALUES (auth.uid(), v_name, p_sheet, jsonb_build_object('w', p_shots -> 'w', 'h', p_shots -> 'h', 'sides', (
            SELECT jsonb_agg(jsonb_build_object('at', s -> 'at', 'box', s -> 'box', 'foot', s -> 'foot') ORDER BY o)
              FROM jsonb_array_elements(p_shots -> 'sides') WITH ORDINALITY AS t(s, o))),
          p_file, coalesce((v_own.metadata ->> 'size')::bigint, 0))
  RETURNING id INTO v_id;
  v_room := public.mkt_home_save(jsonb_strip_nulls(jsonb_build_object('put', jsonb_build_object('m:' || v_id, p_at), 'base', p_base)));
  RETURN jsonb_build_object('room', v_room, 'model', (
    SELECT jsonb_build_object('id', m.id, 'name', m.name, 'sheet', m.sheet, 'shots', m.shots, 'file', m.file, 'size', m.size)
      FROM public.mkt_home_models m WHERE m.id = v_id));
END
$fn$;

-- A list of so many numbers, none of them absurd.
CREATE OR REPLACE FUNCTION public.mkt_numbers(p jsonb, p_n integer)
RETURNS boolean
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
BEGIN
  IF jsonb_typeof(p) IS DISTINCT FROM 'array' OR jsonb_array_length(p) <> p_n THEN
    RETURN false;
  END IF;
  RETURN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p) n WHERE jsonb_typeof(n) <> 'number')
     AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements_text(p) n WHERE abs(n::numeric) > 8192);
END
$fn$;

-- Deleted for good: out of the list, out of the room, and its pictures and file out of the bucket.
CREATE OR REPLACE FUNCTION public.mkt_home_model_drop(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_m    public.mkt_home_models;
  v_room jsonb;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Changing your home is not open to your account.');
  -- The room first, as every other write of it: two at once wait for one another.
  PERFORM 1 FROM public.mkt_spaces s WHERE s.user_id = auth.uid() FOR UPDATE;
  DELETE FROM public.mkt_home_models m WHERE m.id = p_id AND m.user_id = auth.uid() RETURNING * INTO v_m;
  IF v_m.id IS NULL THEN
    RAISE EXCEPTION 'That model is not here any more.' USING ERRCODE = 'P0002';
  END IF;
  UPDATE public.mkt_spaces s SET room = jsonb_set(s.room, '{has}', (s.room -> 'has') - ('m:' || p_id)), updated_at = now()
   WHERE s.user_id = auth.uid() AND s.room ? 'has';
  DELETE FROM public.file_objects o WHERE o.bucket_id = 'marketing' AND o.name IN (v_m.sheet, v_m.file) AND o.owner_id = auth.uid()::text;
  SELECT CASE WHEN s.room ? 'has' THEN s.room END INTO v_room FROM public.mkt_spaces s WHERE s.user_id = auth.uid();
  RETURN v_room;
END
$fn$;

-- ── What goes to the team chat by itself ────────────────────────────────────────────────────────────────────────────
-- A message in the lobby with something besides words, read by its sender at once: twenty a minute from one person, at most
-- (counted over the newest hundred). Never called from outside.
CREATE OR REPLACE FUNCTION public.mkt_home_post(p_me uuid, p_body text, p_data jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_c public.mkt_chat;
BEGIN
  IF (SELECT count(*) FROM (SELECT * FROM public.mkt_chat WHERE thread = 'lobby' ORDER BY id DESC LIMIT 100) c
       WHERE c.sender = p_me AND c.data IS NOT NULL AND c.at > now() - interval '1 minute') >= 20 THEN
    RAISE EXCEPTION 'That is a lot at once. Wait a minute.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.mkt_chat (thread, sender, body, data) VALUES ('lobby', p_me, p_body, p_data) RETURNING * INTO v_c;
  INSERT INTO public.mkt_chat_reads (staff, thread, last) VALUES (p_me, 'lobby', v_c.id)
  ON CONFLICT (staff, thread) DO UPDATE SET last = greatest(public.mkt_chat_reads.last, excluded.last);
  RETURN jsonb_build_object('id', v_c.id, 'from', p_me, 'first', public.mkt_staff_first(p_me), 'body', v_c.body, 'project', NULL, 'data', v_c.data, 'at', v_c.at);
END
$fn$;

-- What a person is called in the chat, as mkt_chat_thread calls them.
CREATE OR REPLACE FUNCTION public.mkt_staff_first(p_staff uuid)
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN (SELECT coalesce(nullif(btrim(s.first_name), ''), split_part(btrim(s.employee_name), ' ', 1)) FROM public.hr_staff_costs s WHERE s.id = p_staff);
END
$fn$;

-- {stick, pet} — one of the eight movements · {photo, w, h, of?} — a picture just sent, of whose home (none: the park) ·
-- {fed, pet, food} — a snack given to a colleague's buddy. Marketing's team only, as every message.
CREATE OR REPLACE FUNCTION public.mkt_home_say(p_say jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_me    uuid;
  v_pets  text[] := ARRAY['rat', 'ox', 'tiger', 'rabbit', 'dragon', 'snake', 'horse', 'goat', 'monkey', 'rooster', 'dog', 'pig'];
  v_pet   text := p_say ->> 'pet';
  v_who   uuid;
  v_words text;
  v_o     public.file_objects;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Chatting is not open to your account.');
  v_me := public.mkt_chat_me();
  IF v_me IS NULL THEN
    RAISE EXCEPTION 'Only Marketing''s team chats here.' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_say) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Write something.' USING ERRCODE = '22023';
  END IF;

  IF p_say ? 'stick' THEN
    v_words := CASE p_say ->> 'stick' WHEN 'wave' THEN 'Hi' WHEN 'cheer' THEN 'Yay' WHEN 'giggle' THEN 'Haha' WHEN 'own' THEN 'My thing'
                                      WHEN 'sip' THEN 'Break' WHEN 'nap' THEN 'Sleepy' WHEN 'nod' THEN 'Okay' WHEN 'huff' THEN 'Hmph' END;
    IF v_words IS NULL OR NOT coalesce(v_pet = ANY (v_pets), false) THEN
      RAISE EXCEPTION 'Pick one of the stickers.' USING ERRCODE = '22023';
    END IF;
    RETURN public.mkt_home_post(v_me, v_words, jsonb_build_object('stick', p_say ->> 'stick', 'pet', v_pet));
  END IF;

  IF p_say ? 'photo' THEN
    SELECT * INTO v_o FROM public.file_objects o WHERE o.bucket_id = 'marketing' AND o.name = p_say ->> 'photo' AND o.owner_id = auth.uid()::text;
    IF NOT FOUND OR (p_say ->> 'photo') !~ '^space/[0-9a-f-]{36}/[^/]+$' OR coalesce(v_o.metadata ->> 'mimetype', '') NOT LIKE 'image/%'
       OR public.mkt_lib_unfiled(p_say ->> 'photo') IS NOT TRUE THEN
      RAISE EXCEPTION 'The photo has not arrived — take it again.' USING ERRCODE = 'P0002';
    END IF;
    IF public.mkt_numbers(jsonb_build_array(p_say -> 'w', p_say -> 'h'), 2) IS NOT TRUE THEN
      RAISE EXCEPTION 'The photo has not arrived — take it again.' USING ERRCODE = '22023';
    END IF;
    SELECT r.staff_id INTO v_who FROM public.mkt_roster() r WHERE r.staff_id::text = p_say ->> 'of' AND r.user_id IS NOT NULL;
    RETURN public.mkt_home_post(v_me, 'A photo of ' || CASE WHEN v_who IS NULL THEN 'the park' WHEN v_who = v_me THEN 'my home'
                                                            ELSE public.mkt_staff_first(v_who) || '''s home' END,
      jsonb_strip_nulls(jsonb_build_object('photo', p_say ->> 'photo', 'w', p_say -> 'w', 'h', p_say -> 'h', 'of', v_who)));
  END IF;

  IF p_say ? 'fed' THEN
    SELECT r.staff_id INTO v_who FROM public.mkt_roster() r WHERE r.staff_id::text = p_say ->> 'fed' AND r.user_id IS NOT NULL AND r.staff_id <> v_me;
    v_words := CASE p_say ->> 'food' WHEN 'toast' THEN 'some toast' WHEN 'popcorn' THEN 'popcorn' WHEN 'icecream' THEN 'an ice cream'
                                     WHEN 'boba' THEN 'a boba' WHEN 'cake' THEN 'a cake' WHEN 'durian' THEN 'durian' END;
    IF v_who IS NULL OR v_words IS NULL OR NOT coalesce(v_pet = ANY (v_pets), false) THEN
      RAISE EXCEPTION 'Give a snack to a colleague''s buddy.' USING ERRCODE = '22023';
    END IF;
    RETURN public.mkt_home_post(v_me, 'fed ' || public.mkt_staff_first(v_who) || '''s ' || v_pet || ' ' || v_words,
      jsonb_build_object('fed', v_who, 'pet', v_pet, 'food', p_say ->> 'food'));
  END IF;
  RAISE EXCEPTION 'Write something.' USING ERRCODE = '22023';
END
$fn$;

-- A heart for a colleague's home, or taken back. The chat hears of it once a day a home.
CREATE OR REPLACE FUNCTION public.mkt_home_like(p_staff uuid, p_on boolean)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_user uuid;
  v_me   uuid;
  v_new  boolean := false;
  v_said jsonb;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Liking a home is not open to your account.');
  SELECT r.user_id INTO v_user FROM public.mkt_roster() r WHERE r.staff_id = p_staff AND r.user_id IS NOT NULL;
  IF v_user IS NULL OR v_user = auth.uid() THEN
    RAISE EXCEPTION 'A heart is for a colleague''s home.' USING ERRCODE = '22023';
  END IF;
  IF coalesce(p_on, false) THEN
    INSERT INTO public.mkt_home_likes (home_user, by_user) VALUES (v_user, auth.uid()) ON CONFLICT DO NOTHING;
    v_new := FOUND;
  ELSE
    DELETE FROM public.mkt_home_likes l WHERE l.home_user = v_user AND l.by_user = auth.uid();
  END IF;
  v_me := public.mkt_chat_me();
  IF v_new AND v_me IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.mkt_chat c
        WHERE c.thread = 'lobby' AND c.sender = v_me AND c.data ->> 'liked' = p_staff::text
          AND c.at >= date_trunc('day', now() AT TIME ZONE 'Asia/Kuala_Lumpur') AT TIME ZONE 'Asia/Kuala_Lumpur') THEN
    v_said := public.mkt_home_post(v_me, 'likes ' || public.mkt_staff_first(p_staff) || '''s home', jsonb_build_object('liked', p_staff));
  END IF;
  RETURN jsonb_build_object('liked', coalesce(p_on, false), 'likes', (SELECT count(*) FROM public.mkt_home_likes l WHERE l.home_user = v_user), 'said', v_said);
END
$fn$;

-- ── What was there ──────────────────────────────────────────────────────────────────────────────────────────────────

-- An old page still open: its whole room is not put over the new one.
SELECT pg_temp.swap_check('public.mkt_space_save(jsonb)',
$q$IF p_patch ? 'room' THEN
    v_t := p_patch -> 'room';$q$,
$q$IF p_patch ? 'room' THEN
    IF v_old.room ? 'has' THEN
      RAISE EXCEPTION 'Your room is on the new Home page now — reload the page to change it.' USING ERRCODE = 'PT409';
    END IF;
    v_t := p_patch -> 'room';$q$);

-- 中文 or English (27 Dec 2026).
SELECT pg_temp.swap_check('public.mkt_buddy_save(jsonb)',
$q$OR coalesce(v_b ->> 'care', '') NOT IN ('hour', 'half', 'off') THEN$q$,
$q$OR coalesce(v_b ->> 'care', '') NOT IN ('hour', 'half', 'off')
       OR coalesce(v_b ->> 'lang', 'zh') NOT IN ('zh', 'en') THEN$q$);
SELECT pg_temp.swap_check('public.mkt_buddy_save(jsonb)',
$q$'skip', v_b -> 'skip', 'names', v_b -> 'names', 'bday', nullif(v_b ->> 'bday', '')));$q$,
$q$'skip', v_b -> 'skip', 'names', v_b -> 'names', 'bday', nullif(v_b ->> 'bday', ''), 'lang', v_b ->> 'lang'));$q$);
SELECT pg_temp.swap_check('public.mkt_buddy_save(jsonb)',
$q$SET buddy = coalesce(v_b, v_row.buddy),$q$,
$q$SET buddy = CASE WHEN v_b IS NULL THEN v_row.buddy
                      -- A page from before it could speak English: what it does not know stays.
                      WHEN v_row.buddy ? 'lang' AND NOT (v_b ? 'lang') THEN v_b || jsonb_build_object('lang', v_row.buddy -> 'lang')
                      ELSE v_b END,$q$);

-- What a message is besides words.
SELECT pg_temp.swap_check('public.mkt_chat_thread(text,bigint)',
$q$'body', m.body, 'project', m.project, 'at', m.at)$q$,
$q$'body', m.body, 'project', m.project, 'data', m.data, 'at', m.at)$q$);
SELECT pg_temp.swap_check('public.mkt_chat_thread(text,bigint)',
$q$FROM (SELECT c.id, c.sender, c.body, c.at,$q$,
$q$FROM (SELECT c.id, c.sender, c.body, c.data, c.at,$q$);

-- A drawing that hangs, a model's pictures and file, a photo in the chat: filed, so never taken back from under them.
SELECT pg_temp.swap_check('public.mkt_lib_unfiled(text)',
$q$WHERE p_name IN (sp.cover_path, sp.avatar_path, sp.photo_path, sp.pet_path))$q$,
$q$WHERE p_name IN (sp.cover_path, sp.avatar_path, sp.photo_path, sp.pet_path, sp.room ->> 'art'))
     AND NOT EXISTS (SELECT 1 FROM public.mkt_home_models hm WHERE p_name IN (hm.sheet, hm.file))
     AND NOT EXISTS (SELECT 1 FROM public.mkt_chat ch WHERE ch.data ->> 'photo' = p_name AND ch.data ? 'photo')$q$);

-- ── Who may call what ───────────────────────────────────────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.mkt_home_cups() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_home_pieces(jsonb, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_home_post(uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_staff_first(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_numbers(jsonb, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_home_cups() TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_home_pieces(jsonb, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_home_post(uuid, text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_staff_first(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_numbers(jsonb, integer) TO service_role;
REVOKE ALL ON FUNCTION public.mkt_homes() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_home_save(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_home_model_add(text, text, jsonb, text, jsonb, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_home_model_drop(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_home_say(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_home_like(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_homes() TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_home_save(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_home_model_add(text, text, jsonb, text, jsonb, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_home_model_drop(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_home_say(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_home_like(uuid, boolean) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
