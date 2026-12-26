-- 20261227090000_marketing_library_folders.sql
-- 2026-12-27 — Marketing View v2, PR 10, the Library (docs/design_handoff_marketing_view_v2/notes/14-library.md).
--
--   1. FREE FOLDERS. Company → folder → file: a folder has a name and a colour of its own and may stand in another, 8 deep;
--      its type is only what it came from. mkt_lib_types is now what *Usual folders* adds in one click: the design's seven
--      ("minis 不需要在里面，然后 office 的东西也不需要在里面"), and whatever two companies have by the same name.
--   2. A FILE SAYS WHAT IS IN IT: mkt_lib_files.reads { shows, words, script, text, inside } — written once by an AI as it
--      comes in, corrected by hand, and what the search looks through. It may be a link (url), and carries two small
--      pictures of itself: `preview` (about 400 px) for the lists, `look` (about 1,600) for its window. Both are made in the
--      browser and lie beside it, under library/<the file's own uuid>/.
--   3. A COMPANY'S PAGE: its colour (dot — note 01's, one of ten), its logo and background, Vision, Mission, Brand book, in
--      mkt_subsidiaries.profile beside what a share page wears. An outside client goes while nothing is in it.
--   4. A TASK'S FILES ARE THE LIBRARY'S. A field may name a Library file by its path (library/…); one sent straight from a
--      task is filed in its company's *Tasks* folder by the same save. A file an open task still needs is not deleted.
--   5. A CAMPAIGN'S MAY BE (20261227050000): asked by the way down to its folder, drawn by its small picture, and not
--      deleted while the campaign has not ended.
--   6. BYTES SOMETHING STILL NAMES ARE NOBODY'S TO TAKE OUT of the bucket, a manager's neither (the DELETE policy of
--      public.file_objects): what is deleted for good goes through the functions, which ask the same.
--
-- Every function that was there starts from PRODUCTION's body (read 2026-12-27, md5(prosrc)):
--   statements swapped (pg_temp.swap_check — production's own statement, whitespace-blind, exactly once):
--     mkt_work_keep          6a73fa5d19f608b0d9b83098bc066614
--     mkt_subtask_deliver    4a693c5a7c7f15d72d1f81d26c3c3d0b
--     mkt_subtask_remove     ece45baebd8666e7ff7b7526768172cf
--     mkt_subtask_into_field a7a92a8e5cc1190c07150ac4c1f6da3c
--     mkt_lib_unfiled        4c9b31cb3a4fc570bb968e21fe9b029c
--     mkt_pic_may_read       180cc4d11f519d7591215ce6e477add3
--     mkt_shell              87a92eae798c01ba6ca77940f76e2c0f (after 20261227020000, My Space)
--     mkt_sub_add            19aec49575667a608506dfcc3533b452
--     mkt_task_attach        6b2af7bd3742353e521652ff3ca0db4b
--     mkt_lib_folder_add     017d9a6c4b256e74e5d7295d7f0c2dca
--     mkt_lib_profile_save   719e33415a57d1bfd6b4840554a27da9
--     mkt_lib_share          59f3f809855fccf78459f0eb556032b1
--     mkt_lib_shared_file    9c246859305c67f2240b3f9c13a5feac
--     mkt_campaign_whole     e3c836c87fad462f396195ff5b98ccd0
--     mkt_campaign_list      f017525ffe69e189eef416f9026f46eb
--     mkt_campaign_save      6be75e4ebe5b5e8eccfa1c7729dcf728
--   written whole, from the copy production runs (most of each changes: folders in folders, a name of their own):
--     mkt_lib_purge          ca6a5da895eb8407a3ecfa83731d72b0
--     mkt_lib_move           2b3199169e8429080c76aa9a743b6895
--     mkt_lib_bin            86b4857aecdcf21d6042e7ec31cd8b76
--     mkt_lib_restore        07ad9725999a0a99092d38b9e1d9b0a2
--     mkt_lib_delete         2e7aa424c264642c2f9ffd55e3de2337
--     mkt_lib_shared         8f68954c2eb97702f73faab17bf4701f
--     mkt_lib_share_may_read f12ddf6f02a3daeeda84a9f023d026d5
--     mkt_task_library       aa090658ca5dd4f7049f19c2e1e86e91
-- The portal running before this PR goes on working: mkt_library() and the writes it calls answer as they did.
-- Safe to run twice. PGlite: tests/member-sql/validate-marketing-library-folders.mjs.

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

-- ── 1. The tables ───────────────────────────────────────────────────────────────────────────────────────────────────

ALTER TABLE public.mkt_lib_folders
  ADD COLUMN IF NOT EXISTS name       text,
  ADD COLUMN IF NOT EXISTS parent_id  uuid REFERENCES public.mkt_lib_folders(id),
  ADD COLUMN IF NOT EXISTS color      text,
  -- The company's folder of what its tasks were sent: one of it, whatever it is called by now.
  ADD COLUMN IF NOT EXISTS from_tasks boolean NOT NULL DEFAULT false;
UPDATE public.mkt_lib_folders d
   SET name = coalesce(d.name, t.name), color = coalesce(d.color, t.color)
  FROM public.mkt_lib_types t
 WHERE t.id = d.type_id AND (d.name IS NULL OR d.color IS NULL);
ALTER TABLE public.mkt_lib_folders
  ALTER COLUMN type_id DROP NOT NULL,
  ALTER COLUMN name SET NOT NULL,
  ALTER COLUMN color SET NOT NULL,
  DROP CONSTRAINT IF EXISTS mkt_lib_folders_name_check,
  DROP CONSTRAINT IF EXISTS mkt_lib_folders_color_check,
  DROP CONSTRAINT IF EXISTS mkt_lib_folders_in_check,
  ADD CONSTRAINT mkt_lib_folders_name_check CHECK (length(btrim(name)) BETWEEN 1 AND 60),
  ADD CONSTRAINT mkt_lib_folders_color_check CHECK (color ~ '^oklch\([0-9.]+ [0-9.]+ [0-9]{1,3}\)$'),
  ADD CONSTRAINT mkt_lib_folders_in_check CHECK (parent_id IS DISTINCT FROM id);
DROP INDEX IF EXISTS public.mkt_lib_folders_one;
CREATE INDEX IF NOT EXISTS mkt_lib_folders_in ON public.mkt_lib_folders (parent_id);
CREATE INDEX IF NOT EXISTS mkt_lib_folders_sub ON public.mkt_lib_folders (subsidiary_id);
CREATE UNIQUE INDEX IF NOT EXISTS mkt_lib_folders_tasks ON public.mkt_lib_folders (subsidiary_id) WHERE from_tasks AND trashed_at IS NULL;

ALTER TABLE public.mkt_lib_files
  ALTER COLUMN path DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS url     text,
  ADD COLUMN IF NOT EXISTS preview text,
  ADD COLUMN IF NOT EXISTS look    text,
  -- Its picture's width by its height.
  ADD COLUMN IF NOT EXISTS shape   numeric(6, 3),
  ADD COLUMN IF NOT EXISTS reads   jsonb NOT NULL DEFAULT '{}'::jsonb,
  -- When an AI read it, or tried to.
  ADD COLUMN IF NOT EXISTS ai_at   timestamptz,
  -- Which parts of reads are an AI's words still, no person's: nobody is refused for having written over those unseen.
  ADD COLUMN IF NOT EXISTS ai_keys text[] NOT NULL DEFAULT '{}'::text[];
ALTER TABLE public.mkt_lib_files
  ADD COLUMN IF NOT EXISTS kind text GENERATED ALWAYS AS (
    CASE WHEN url IS NOT NULL THEN 'link'
         WHEN mime LIKE 'image/%' THEN 'photo'
         WHEN mime LIKE 'video/%' THEN 'video'
         WHEN lower(coalesce(substring(path from '\.([A-Za-z0-9]{1,8})$'), '')) IN ('jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif', 'avif', 'svg', 'bmp', 'tif', 'tiff') THEN 'photo'
         WHEN lower(coalesce(substring(path from '\.([A-Za-z0-9]{1,8})$'), '')) IN ('mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi') THEN 'video'
         WHEN mime LIKE 'application/%zip%' OR lower(coalesce(substring(path from '\.([A-Za-z0-9]{1,8})$'), '')) IN ('zip', 'rar', '7z', 'tar', 'gz') THEN 'zip'
         ELSE 'paper' END) STORED;
-- Whether an AI knows what is in it, not its name alone: what a picture shows, what a film says, what a paper reads, what is
-- inside a link or a ZIP.
ALTER TABLE public.mkt_lib_files
  ADD COLUMN IF NOT EXISTS known boolean GENERATED ALWAYS AS (
    btrim(coalesce(CASE WHEN url IS NOT NULL THEN reads ->> 'inside'
         WHEN mime LIKE 'image/%' THEN reads ->> 'shows'
         WHEN mime LIKE 'video/%' THEN reads ->> 'script'
         WHEN lower(coalesce(substring(path from '\.([A-Za-z0-9]{1,8})$'), '')) IN ('jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'heif', 'avif', 'svg', 'bmp', 'tif', 'tiff') THEN reads ->> 'shows'
         WHEN lower(coalesce(substring(path from '\.([A-Za-z0-9]{1,8})$'), '')) IN ('mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi') THEN reads ->> 'script'
         WHEN mime LIKE 'application/%zip%' OR lower(coalesce(substring(path from '\.([A-Za-z0-9]{1,8})$'), '')) IN ('zip', 'rar', '7z', 'tar', 'gz') THEN reads ->> 'inside'
         ELSE reads ->> 'text' END, '')) <> '') STORED;
ALTER TABLE public.mkt_lib_files
  DROP CONSTRAINT IF EXISTS mkt_lib_files_place_check,
  DROP CONSTRAINT IF EXISTS mkt_lib_files_url_check,
  DROP CONSTRAINT IF EXISTS mkt_lib_files_small_check,
  DROP CONSTRAINT IF EXISTS mkt_lib_files_reads_check,
  ADD CONSTRAINT mkt_lib_files_place_check CHECK ((path IS NULL) <> (url IS NULL)),
  ADD CONSTRAINT mkt_lib_files_url_check CHECK (url IS NULL OR (url ~* '^https?://[^\s]+$' AND length(url) <= 1000)),
  ADD CONSTRAINT mkt_lib_files_small_check CHECK (
    (preview IS NULL OR (path IS NOT NULL AND preview ~ ('^library/' || split_part(path, '/', 2) || '/[^/]+$') AND preview <> path))
    AND (look IS NULL OR (path IS NOT NULL AND look ~ ('^library/' || split_part(path, '/', 2) || '/[^/]+$') AND look <> path))),
  ADD CONSTRAINT mkt_lib_files_reads_check CHECK (jsonb_typeof(reads) = 'object');
DROP INDEX IF EXISTS public.mkt_lib_files_folder;
CREATE INDEX IF NOT EXISTS mkt_lib_files_in ON public.mkt_lib_files (folder_id, created_at DESC);
CREATE INDEX IF NOT EXISTS mkt_lib_files_preview ON public.mkt_lib_files (preview) WHERE preview IS NOT NULL;
CREATE INDEX IF NOT EXISTS mkt_lib_files_look ON public.mkt_lib_files (look) WHERE look IS NOT NULL;
-- Which tasks name a file: a stage's files, a sub-task's, what it sent.
CREATE INDEX IF NOT EXISTS mkt_stages_files ON public.mkt_stages USING gin ((work -> 'files') jsonb_path_ops);
CREATE INDEX IF NOT EXISTS mkt_subtasks_files ON public.mkt_subtasks USING gin ((work -> 'files') jsonb_path_ops);
CREATE INDEX IF NOT EXISTS mkt_subtasks_sent ON public.mkt_subtasks USING gin ((delivery -> 'files') jsonb_path_ops);
COMMENT ON COLUMN public.mkt_lib_files.reads IS 'What an AI knows of it: shows, words, script, text, inside (2026-12-27).';

-- Its history: what somebody changed, never the small pictures nor what follows from the rest.
SELECT public.audit_register('mkt_lib_folders', 'Marketing Library folders', 'Marketing', '{marketing}', 'all',
  p_keys => '{id}', p_labels => '{name}');
SELECT public.audit_register('mkt_lib_files', 'Marketing Library files', 'Marketing', '{marketing}', 'all',
  p_keys => '{id}', p_labels => '{name}', p_ignore => '{preview,look,shape,ai_at,ai_keys,kind,known}');

-- *Usual folders*: the design's seven in the place of the thirteen types nobody made a folder of.
DELETE FROM public.mkt_lib_types t
 WHERE t.created_by IS NULL AND NOT EXISTS (SELECT 1 FROM public.mkt_lib_folders d WHERE d.type_id = t.id)
   AND lower(btrim(t.name)) NOT IN ('character', 'brand', 'product photos', 'ads & posters', 'video', 'storyboard', 'campaign');
INSERT INTO public.mkt_lib_types (name, color, cat, link, sort_order) VALUES
  ('Character', 'oklch(0.62 0.13 340)', 'Content', false, 1),
  ('Brand', 'oklch(0.62 0.13 300)', 'Brand', false, 2),
  ('Product photos', 'oklch(0.62 0.13 55)', 'Photo', false, 3),
  ('Ads & posters', 'oklch(0.62 0.13 235)', 'Content', false, 4),
  ('Video', 'oklch(0.62 0.13 20)', 'Video', false, 5),
  ('Storyboard', 'oklch(0.62 0.13 195)', 'Content', false, 6),
  ('Campaign', 'oklch(0.62 0.13 150)', 'Content', false, 7)
ON CONFLICT (lower(btrim(name))) DO UPDATE SET color = excluded.color, link = false, sort_order = excluded.sort_order;

-- A company's colour (note 01), where it is still the one the menu's dot was seeded with.
UPDATE public.mkt_subsidiaries s SET dot = v.now, updated_at = now()
  FROM (VALUES ('2990', 'oklch(0.64 0.15 295)', 'rgb(238 108 53)'), ('CAR', 'oklch(0.70 0.12 235)', 'rgb(206 38 84)'),
               ('DC', 'oklch(0.56 0.15 270)', 'rgb(178 142 28)'), ('HC', 'oklch(0.52 0.06 55)', 'rgb(44 104 196)'),
               ('HK', 'oklch(0.70 0.13 345)', 'rgb(44 142 88)'), ('CONTS', 'oklch(0.62 0.12 320)', 'rgb(132 84 196)'),
               -- The two the design does not draw: colours nobody has.
               ('OHN', 'oklch(0.66 0.10 195)', 'rgb(20 142 152)'), ('CMI', 'oklch(0.60 0.03 250)', 'rgb(134 90 58)')) AS v(code, was, now)
 WHERE s.code = v.code AND s.dot = v.was;

-- ── 2. What the functions share (nobody's to call) ──────────────────────────────────────────────────────────────────

/* The way down to a folder, itself last — NULL when it, or one it stands in, is deleted. */
CREATE OR REPLACE FUNCTION public.mkt_lib_way(p_folder uuid)
RETURNS uuid[]
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_at  uuid := p_folder;
  v_way uuid[] := '{}';
  v_d   public.mkt_lib_folders;
BEGIN
  WHILE v_at IS NOT NULL LOOP
    SELECT * INTO v_d FROM public.mkt_lib_folders WHERE id = v_at;
    IF NOT FOUND OR v_d.trashed_at IS NOT NULL OR cardinality(v_way) > 20 THEN
      RETURN NULL;
    END IF;
    v_way := v_at || v_way;
    v_at := v_d.parent_id;
  END LOOP;
  RETURN nullif(v_way, '{}');
END
$fn$;

/* Every folder that is there, with its way down and the words of it — the company's name first. */
CREATE OR REPLACE FUNCTION public.mkt_lib_live()
RETURNS TABLE (dir uuid, sub uuid, way uuid[], said text)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN QUERY
  WITH RECURSIVE x AS (
    SELECT d.id, d.subsidiary_id AS s, ARRAY[d.id] AS w, c.name || ' ' || d.name AS t
      FROM public.mkt_lib_folders d JOIN public.mkt_subsidiaries c ON c.id = d.subsidiary_id AND c.active
     WHERE d.parent_id IS NULL AND d.trashed_at IS NULL
    UNION ALL
    SELECT d.id, x.s, x.w || d.id, x.t || ' ' || d.name
      FROM x JOIN public.mkt_lib_folders d ON d.parent_id = x.id AND d.trashed_at IS NULL)
  SELECT x.id, x.s, x.w, x.t FROM x;
END
$fn$;

/* What uses each of these files: a task — it was put on it, or answers one of its stages or sub-tasks — or a campaign.
   `open`: it is not over, and needs it still. */
CREATE OR REPLACE FUNCTION public.mkt_lib_uses(p_ids uuid[])
RETURNS TABLE (file uuid, used_by uuid, track text, title text, open boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN QUERY
  SELECT DISTINCT x.f, p.id, p.track_id, p.title, p.status NOT IN ('done', 'cancelled')
    FROM (SELECT t.file_id AS f, t.project_id AS pr FROM public.mkt_task_files t WHERE t.file_id = ANY (p_ids)
          UNION ALL
          SELECT l.id, s.project_id FROM public.mkt_lib_files l
            JOIN public.mkt_stages s ON s.work -> 'files' @> jsonb_build_array(jsonb_build_object('path', l.path))
           WHERE l.id = ANY (p_ids) AND l.path IS NOT NULL
          UNION ALL
          SELECT l.id, s.project_id FROM public.mkt_lib_files l
            JOIN public.mkt_subtasks s ON s.work -> 'files' @> jsonb_build_array(jsonb_build_object('path', l.path))
                                       OR s.delivery -> 'files' @> jsonb_build_array(jsonb_build_object('path', l.path))
           WHERE l.id = ANY (p_ids) AND l.path IS NOT NULL) x
    JOIN public.mkt_projects p ON p.id = x.pr AND p.deleted_at IS NULL
  UNION ALL
  SELECT k.lib_file_id, c.id, c.code, c.name, c.ends_on >= (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date
    FROM public.mkt_campaign_files k JOIN public.mkt_campaigns c ON c.id = k.campaign_id AND c.deleted_at IS NULL
   WHERE k.lib_file_id = ANY (p_ids);
END
$fn$;

/* These files as the pages draw them, in this order; `p_full`: with what an AI reads in them. */
CREATE OR REPLACE FUNCTION public.mkt_lib_rows(p_ids uuid[], p_full boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN coalesce((
    -- A dozen at most: those still open first, then the newest.
    WITH used AS (
      SELECT u.file, jsonb_agg(jsonb_build_object('id', u.used_by, 'track', u.track, 'title', u.title, 'open', u.open) ORDER BY u.r) AS l
        FROM (SELECT x.*, row_number() OVER (PARTITION BY x.file ORDER BY x.open DESC, x.track DESC) AS r FROM public.mkt_lib_uses(p_ids) x) u
       WHERE u.r <= 12 GROUP BY u.file)
    SELECT jsonb_agg(jsonb_build_object(
             'id', f.id, 'folder', f.folder_id, 'name', f.name, 'kind', f.kind, 'path', f.path, 'url', f.url, 'preview', f.preview,
             'look', f.look, 'shape', f.shape, 'size', f.size, 'mime', f.mime, 'by', f.by_name, 'at', f.created_at, 'known', f.known,
             'asked', f.ai_at IS NOT NULL, 'gone', f.trashed_at, 'uses', coalesce(used.l, '[]'::jsonb))
             || CASE WHEN p_full THEN jsonb_build_object('reads', f.reads) ELSE '{}'::jsonb END ORDER BY i.n)
      FROM unnest(p_ids) WITH ORDINALITY AS i(id, n)
      JOIN public.mkt_lib_files f ON f.id = i.id
      LEFT JOIN used ON used.file = f.id), '[]'::jsonb);
END
$fn$;

/* The ten a company may wear, in the design's order. */
CREATE OR REPLACE FUNCTION public.mkt_sub_hues()
RETURNS text[]
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
BEGIN
  RETURN ARRAY['rgb(238 108 53)', 'rgb(206 38 84)', 'rgb(178 142 28)', 'rgb(44 142 88)', 'rgb(20 142 152)',
               'rgb(44 104 196)', 'rgb(132 84 196)', 'rgb(222 84 164)', 'rgb(134 90 58)', 'rgb(96 100 110)'];
END
$fn$;

/* The first no company wears yet; all taken, they go round. */
CREATE OR REPLACE FUNCTION public.mkt_sub_hue()
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_all text[] := public.mkt_sub_hues();
BEGIN
  RETURN coalesce(
    (SELECT h FROM unnest(v_all) WITH ORDINALITY AS x(h, n)
      WHERE NOT EXISTS (SELECT 1 FROM public.mkt_subsidiaries s WHERE s.active AND s.dot = x.h) ORDER BY n LIMIT 1),
    v_all[1 + (SELECT count(*)::integer FROM public.mkt_subsidiaries s WHERE s.active) % 10]);
END
$fn$;

/* Whether nothing stands on a company: no file in a folder of it that is there, and nothing of any other page — whatever
   table names it. */
CREATE OR REPLACE FUNCTION public.mkt_sub_empty(p_sub uuid)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_t  record;
  v_on boolean;
BEGIN
  FOR v_t IN SELECT c.conrelid::regclass::text AS named, a.attname AS col
               FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
              WHERE c.contype = 'f' AND c.confrelid = 'public.mkt_subsidiaries'::regclass AND c.confdeltype <> 'c'
                AND c.conrelid <> 'public.mkt_lib_folders'::regclass LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM %s WHERE %I = $1)', v_t.named, v_t.col) INTO v_on USING p_sub;
    IF v_on THEN
      RETURN false;
    END IF;
  END LOOP;
  RETURN NOT EXISTS (SELECT 1 FROM public.mkt_lib_folders d
                      WHERE d.subsidiary_id = p_sub AND EXISTS (SELECT 1 FROM public.mkt_lib_files f WHERE f.folder_id = d.id AND f.trashed_at IS NULL)
                        AND public.mkt_lib_way(d.id) IS NOT NULL);
END
$fn$;

/* What a company wears where a guest sees it: a background that is a picture of the Library only while that picture is there. */
CREATE OR REPLACE FUNCTION public.mkt_sub_wears(p_profile jsonb)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF p_profile ->> 'cover' IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.mkt_lib_files f
        WHERE f.id::text = p_profile ->> 'cover' AND f.trashed_at IS NULL AND public.mkt_lib_way(f.folder_id) IS NOT NULL) THEN
    RETURN p_profile - ARRAY['cover', 'banner_path', 'at'];
  END IF;
  RETURN p_profile;
END
$fn$;

/* The companies as the Library draws them — one of them, or all: the logo, the background and the brand book as they are now. */
CREATE OR REPLACE FUNCTION public.mkt_lib_companies(p_sub uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
             'id', s.id, 'code', s.code, 'name', s.name, 'dot', s.dot, 'client', s.company_id IS NULL,
             'logo', s.profile ->> 'avatar_path', 'wide', s.profile -> 'wide',
             'vision', coalesce(s.profile ->> 'vision', ''), 'mission', coalesce(s.profile ->> 'mission', ''),
             -- A picture of the Library, or one put there for it.
             'cover', CASE WHEN c.id IS NOT NULL THEN jsonb_build_object('file', c.id, 'path', coalesce(c.look, c.path), 'at', coalesce(s.profile -> 'at', '50'::jsonb))
                           WHEN s.profile ->> 'cover' IS NULL AND s.profile ->> 'banner_path' IS NOT NULL
                           THEN jsonb_build_object('file', NULL, 'path', s.profile ->> 'banner_path', 'at', coalesce(s.profile -> 'at', '50'::jsonb)) END,
             'book', CASE WHEN b.id IS NOT NULL THEN public.mkt_lib_rows(ARRAY[b.id]) -> 0 END,
             'empty', s.company_id IS NULL AND public.mkt_sub_empty(s.id))
             ORDER BY s.company_id IS NULL, s.sort_order, s.created_at, s.name)
      FROM public.mkt_subsidiaries s
      LEFT JOIN public.mkt_lib_files c ON c.id::text = s.profile ->> 'cover' AND c.trashed_at IS NULL AND public.mkt_lib_way(c.folder_id) IS NOT NULL
      LEFT JOIN public.mkt_lib_files b ON b.id::text = s.profile ->> 'book' AND b.trashed_at IS NULL AND public.mkt_lib_way(b.folder_id) IS NOT NULL
     WHERE s.active AND (p_sub IS NULL OR s.id = p_sub)), '[]'::jsonb);
END
$fn$;

/* What *Usual folders* adds: the seven, then whatever two companies have by the same name. */
CREATE OR REPLACE FUNCTION public.mkt_lib_usual_set()
RETURNS TABLE (called text, hue text, ord bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN QUERY
  SELECT x.n, x.c, row_number() OVER (ORDER BY x.k, x.o, lower(x.n))
    FROM (SELECT t.name AS n, t.color AS c, 0 AS k, t.sort_order AS o FROM public.mkt_lib_types t WHERE NOT t.link
          UNION ALL
          SELECT min(d.name), min(d.color), 1, 0
            FROM public.mkt_lib_folders d JOIN public.mkt_subsidiaries s ON s.id = d.subsidiary_id AND s.active
           WHERE d.parent_id IS NULL AND d.trashed_at IS NULL AND NOT d.from_tasks
             AND NOT EXISTS (SELECT 1 FROM public.mkt_lib_types t WHERE lower(btrim(t.name)) = lower(btrim(d.name)))
           GROUP BY lower(btrim(d.name)) HAVING count(DISTINCT d.subsidiary_id) > 1) x;
END
$fn$;

/* A file put into a folder: a link, or the bytes the caller has just sent — with the small pictures that arrived beside them.
   `p_n`: its place among those put in together, so that they stand as they were picked. */
CREATE OR REPLACE FUNCTION public.mkt_lib_put(p_folder uuid, p_file jsonb, p_n integer DEFAULT 0)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_name  text := coalesce(nullif(left(btrim(regexp_replace(coalesce(p_file ->> 'name', ''), '\s+', ' ', 'g')), 200), ''), 'File');
  v_url   text := nullif(btrim(coalesce(p_file ->> 'url', '')), '');
  v_path  text := nullif(btrim(coalesce(p_file ->> 'path', '')), '');
  v_o     public.file_objects;
  v_small text[] := ARRAY[NULL, NULL]::text[];
  v_shape numeric;
  v_id    uuid;
  i       integer;
BEGIN
  IF v_url IS NOT NULL THEN
    IF v_url !~* '^https?://[^\s]+$' OR length(v_url) > 1000 THEN
      RAISE EXCEPTION 'A link starts with https://' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.mkt_lib_files (folder_id, name, url, size, created_by, by_name, created_at)
    VALUES (p_folder, v_name, v_url, 0, auth.uid(), public.mkt_actor(), now() - p_n * interval '1 microsecond')
    RETURNING id INTO v_id;
    RETURN v_id;
  END IF;
  -- The bytes' row: in the bucket, put there by this caller — the Library lists only what is there.
  SELECT * INTO v_o FROM public.file_objects o WHERE o.bucket_id = 'marketing' AND o.name = v_path AND o.owner_id = auth.uid()::text;
  IF NOT FOUND OR v_path !~ '^library/[0-9a-f-]{36}/[^/]+$' THEN
    RAISE EXCEPTION '% has not arrived. Upload it again.', v_name USING ERRCODE = 'P0002';
  END IF;
  -- Asked for once more, its answer lost on the way: it is the file that is there, never a second one.
  SELECT x.id INTO v_id FROM public.mkt_lib_files x
   WHERE x.path = v_path AND x.folder_id = p_folder AND x.created_by = auth.uid() AND x.trashed_at IS NULL;
  IF FOUND THEN
    RETURN v_id;
  END IF;
  IF EXISTS (SELECT 1 FROM public.mkt_lib_files x WHERE v_path IN (x.path, x.preview, x.look)) THEN
    RAISE EXCEPTION '% is in the Library already.', v_name USING ERRCODE = '23505';
  END IF;
  -- The small pictures: a picture sent by the same hand, beside it. One that did not arrive is only not there.
  FOR i IN 1..2 LOOP
    v_small[i] := (SELECT o.name FROM public.file_objects o
                    WHERE o.bucket_id = 'marketing' AND o.owner_id = auth.uid()::text AND o.name <> v_path
                      AND o.name = p_file ->> (CASE i WHEN 1 THEN 'preview' ELSE 'look' END)
                      AND split_part(o.name, '/', 1) = 'library' AND split_part(o.name, '/', 2) = split_part(v_path, '/', 2)
                      AND coalesce(o.metadata ->> 'mimetype', '') LIKE 'image/%');
  END LOOP;
  IF jsonb_typeof(p_file -> 'shape') = 'number' THEN
    v_shape := least(20, greatest(0.05, (p_file ->> 'shape')::numeric));
  END IF;
  INSERT INTO public.mkt_lib_files (folder_id, name, path, size, mime, preview, look, shape, reads, created_by, by_name, created_at)
  VALUES (p_folder, v_name, v_path, coalesce((v_o.metadata ->> 'size')::bigint, 0), coalesce(v_o.metadata ->> 'mimetype', ''),
          v_small[1], v_small[2], v_shape,
          -- A text file's own words, read by the browser as it went up.
          CASE WHEN nullif(btrim(coalesce(p_file ->> 'text', '')), '') IS NULL THEN '{}'::jsonb
               ELSE jsonb_build_object('text', left(btrim(p_file ->> 'text'), 4000)) END,
          auth.uid(), public.mkt_actor(), now() - p_n * interval '1 microsecond')
  RETURNING id INTO v_id;
  RETURN v_id;
END
$fn$;

/* A file a field of a task names by its path (mkt_work_keep): one of the Library, whoever put it there — or one just sent
   from the task, which is filed in its company's Tasks folder by the same save. What the field keeps of it. */
CREATE OR REPLACE FUNCTION public.mkt_lib_for_work(p_project uuid, p_file jsonb, p_field text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_sub uuid := (SELECT p.subsidiary_id FROM public.mkt_projects p WHERE p.id = p_project);
  v_dir uuid;
  v_id  uuid;
  v_f   public.mkt_lib_files;
BEGIN
  SELECT * INTO v_f FROM public.mkt_lib_files f WHERE f.path = btrim(coalesce(p_file ->> 'path', ''));
  IF FOUND THEN
    IF v_f.trashed_at IS NOT NULL OR public.mkt_lib_way(v_f.folder_id) IS NULL THEN
      RAISE EXCEPTION '% is deleted. Put it back in the Library first.', v_f.name USING ERRCODE = 'P0002';
    END IF;
  ELSE
    IF v_sub IS NULL THEN
      RAISE EXCEPTION 'This task is for no company: its files are its own.' USING ERRCODE = '22023';
    END IF;
    SELECT d.id INTO v_dir FROM public.mkt_lib_folders d WHERE d.subsidiary_id = v_sub AND d.from_tasks AND d.trashed_at IS NULL;
    IF v_dir IS NULL THEN
      INSERT INTO public.mkt_lib_folders (subsidiary_id, name, color, from_tasks, created_by)
      VALUES (v_sub, 'Tasks', 'oklch(0.62 0.13 250)', true, auth.uid())
      ON CONFLICT DO NOTHING RETURNING id INTO v_dir;
      IF v_dir IS NULL THEN  -- two at once: the other's
        SELECT d.id INTO v_dir FROM public.mkt_lib_folders d WHERE d.subsidiary_id = v_sub AND d.from_tasks AND d.trashed_at IS NULL;
      END IF;
    END IF;
    v_id := public.mkt_lib_put(v_dir, p_file || jsonb_build_object('url', NULL,
              'name', regexp_replace(coalesce(p_file ->> 'name', ''), '\.[A-Za-z0-9]{1,6}$', '')));
    UPDATE public.mkt_lib_folders SET updated_at = now() WHERE id = v_dir;
    SELECT * INTO v_f FROM public.mkt_lib_files f WHERE f.id = v_id;
  END IF;
  IF v_f.path IS NULL THEN
    RAISE EXCEPTION '% is a link.', v_f.name USING ERRCODE = '22023';
  END IF;
  RETURN jsonb_build_object('path', v_f.path, 'lib', v_f.id, 'size', v_f.size, 'mime', v_f.mime, 'field', p_field, 'by', public.mkt_actor(), 'at', now(),
           'name', coalesce(nullif(left(btrim(regexp_replace(coalesce(p_file ->> 'name', ''), '\s+', ' ', 'g')), 200), ''), v_f.name));
END
$fn$;

/* The bytes nobody names any more go: their rows here, the bytes themselves with R2's hourly sweep. */
CREATE OR REPLACE FUNCTION public.mkt_lib_sweep(p_names text[])
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  DELETE FROM public.file_objects o
   WHERE o.bucket_id = 'marketing' AND o.name = ANY (p_names) AND public.mkt_lib_unfiled(o.name);
END
$fn$;

/* These folders and files, and all that is in them, gone for good — off the page of a company that wore one, too. A finished
   task that names one keeps its bytes. */
CREATE OR REPLACE FUNCTION public.mkt_lib_wipe(p_dirs uuid[], p_files uuid[])
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_dirs  uuid[];
  v_ids   text[];
  v_names text[];
BEGIN
  WITH RECURSIVE down AS (
    SELECT d.id FROM public.mkt_lib_folders d WHERE d.id = ANY (p_dirs)
    UNION
    SELECT d.id FROM down JOIN public.mkt_lib_folders d ON d.parent_id = down.id)
  SELECT coalesce(array_agg(down.id), '{}') INTO v_dirs FROM down;
  WITH gone AS (
    DELETE FROM public.mkt_lib_files f WHERE f.id = ANY (p_files) OR f.folder_id = ANY (v_dirs)
    RETURNING f.id, f.path, f.preview, f.look)
  -- (read~.webp: what an AI was shown of a picture, beside the other two.)
  SELECT coalesce(array_agg(DISTINCT gone.id::text), '{}'), coalesce(array_agg(n) FILTER (WHERE n IS NOT NULL), '{}') INTO v_ids, v_names
    FROM gone CROSS JOIN LATERAL unnest(ARRAY[gone.path, gone.preview, gone.look, 'library/' || split_part(gone.path, '/', 2) || '/read~.webp']) AS n;
  DELETE FROM public.mkt_lib_folders d WHERE d.id = ANY (v_dirs);
  UPDATE public.mkt_subsidiaries s
     SET profile = s.profile - CASE WHEN s.profile ->> 'cover' = ANY (v_ids) THEN ARRAY['cover', 'banner_path', 'at'] ELSE '{}'::text[] END
                             - CASE WHEN s.profile ->> 'book' = ANY (v_ids) THEN ARRAY['book'] ELSE '{}'::text[] END,
         updated_at = now()
   WHERE s.profile ->> 'cover' = ANY (v_ids) OR s.profile ->> 'book' = ANY (v_ids);
  PERFORM public.mkt_lib_sweep(v_names);
  RETURN cardinality(v_ids);
END
$fn$;

/* 60 days in *Recently deleted* (2026-10-24: "60 days , auto clean"): gone for good. The hourly cron asks, and every write here. */
CREATE OR REPLACE FUNCTION public.mkt_lib_purge()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_cut   timestamptz := now() - interval '60 days';
  v_dirs  uuid[] := ARRAY(SELECT d.id FROM public.mkt_lib_folders d WHERE d.trashed_at < v_cut);
  v_files uuid[] := ARRAY(SELECT f.id FROM public.mkt_lib_files f WHERE f.trashed_at < v_cut);
BEGIN
  IF cardinality(v_dirs) + cardinality(v_files) > 0 THEN
    PERFORM public.mkt_lib_wipe(v_dirs, v_files);
  END IF;
END
$fn$;

-- ── 3. What the pages read (Marketing · View) ───────────────────────────────────────────────────────────────────────

/* The Library but for its files: the companies, every folder — what is in it counted, its three newest to draw it by — what
   *Usual folders* would add, how much is deleted, the links that are out, and the tasks open now, which a file may go on. */
CREATE OR REPLACE FUNCTION public.mkt_lib_tree()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_cut   timestamptz := now() - interval '60 days';
  v_today date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  RETURN jsonb_build_object(
    'today', v_today,
    'subs', public.mkt_lib_companies(),
    'folders', coalesce((
      WITH held AS (SELECT f.folder_id AS d, count(*)::integer AS n, max(f.created_at) AS last
                      FROM public.mkt_lib_files f WHERE f.trashed_at IS NULL GROUP BY f.folder_id),
           faces AS (SELECT x.folder_id AS d, jsonb_agg(jsonb_build_object('id', x.id, 'kind', x.kind, 'preview', x.preview, 'path', x.path, 'shape', x.shape, 'at', x.created_at) ORDER BY x.r) AS l
                       FROM (SELECT f.folder_id, f.id, f.kind, f.preview, f.path, f.shape, f.created_at,
                                    row_number() OVER (PARTITION BY f.folder_id ORDER BY f.preview IS NULL, f.created_at DESC, f.id) AS r
                               FROM public.mkt_lib_files f WHERE f.trashed_at IS NULL) x
                      WHERE x.r <= 3 GROUP BY x.folder_id)
      SELECT jsonb_agg(jsonb_build_object('id', d.id, 'sub', d.subsidiary_id, 'parent', d.parent_id, 'name', d.name, 'color', d.color, 'tasks', d.from_tasks,
                                          'n', coalesce(held.n, 0), 'last', held.last, 'faces', coalesce(faces.l, '[]'::jsonb)) ORDER BY d.created_at, d.id)
        FROM public.mkt_lib_live() l JOIN public.mkt_lib_folders d ON d.id = l.dir
        LEFT JOIN held ON held.d = d.id LEFT JOIN faces ON faces.d = d.id), '[]'::jsonb),
    'usual', coalesce((SELECT jsonb_agg(jsonb_build_object('name', u.called, 'color', u.hue) ORDER BY u.ord) FROM public.mkt_lib_usual_set() u), '[]'::jsonb),
    'bin', coalesce((SELECT jsonb_object_agg(x.s, x.n) FROM (
        SELECT b.s, count(*)::integer AS n FROM (
          SELECT l.sub AS s FROM public.mkt_lib_files f JOIN public.mkt_lib_live() l ON l.dir = f.folder_id WHERE f.trashed_at >= v_cut
          UNION ALL
          SELECT d.subsidiary_id FROM public.mkt_lib_folders d JOIN public.mkt_subsidiaries s ON s.id = d.subsidiary_id AND s.active
           WHERE d.trashed_at >= v_cut AND (d.parent_id IS NULL OR public.mkt_lib_way(d.parent_id) IS NOT NULL)) b
         GROUP BY b.s) x), '{}'::jsonb),
    'shares', coalesce((SELECT jsonb_agg(jsonb_build_object('kind', CASE WHEN h.file_id IS NOT NULL THEN 'file' ELSE 'folder' END,
                                                            'id', coalesce(h.file_id, h.folder_id), 'code', h.code,
                                                            'download', h.download, 'expiry', h.expiry, 'expires', h.expires_at))
                          FROM public.mkt_lib_shares h
                         WHERE h.stopped_at IS NULL AND (h.expires_at IS NULL OR h.expires_at > now())), '[]'::jsonb),
    'tasks', coalesce((SELECT jsonb_agg(jsonb_build_object('id', x.id, 'track', x.track_id, 'title', x.title, 'sub', x.subsidiary_id) ORDER BY x.created_at DESC, x.id)
                         FROM (SELECT p.id, p.track_id, p.title, p.subsidiary_id, p.created_at FROM public.mkt_projects p
                                WHERE p.kind <> 'product' AND NOT (p.kind = 'recurring' AND p.series_id IS NULL) AND p.deleted_at IS NULL
                                  AND p.status NOT IN ('done', 'cancelled', 'planning') AND (p.starts_on IS NULL OR p.starts_on <= v_today)
                                ORDER BY p.created_at DESC, p.id LIMIT 300) x), '[]'::jsonb));
END
$fn$;

/* Files, 200 at a time. `in`:
     folder   a folder's own                       recent   the newest of everything, a company, or a folder and those in it
     find     what holds every word of `q` — its name, where it stands, its kind, what is in it; `others`: found elsewhere
     missing  those an AI knows by name alone      ids      these, with what an AI reads in them
     bin      what was deleted, the folders too — each once, by what was deleted last
   `sub`, `folder`: where; `kinds`: only these; `sort` day · name · kind · by, `down`; `from`, `take`; `full`: with what an
   AI reads in each. */
CREATE OR REPLACE FUNCTION public.mkt_lib_list(p_ask jsonb)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_in     text := coalesce(p_ask ->> 'in', 'recent');
  v_folder uuid := nullif(p_ask ->> 'folder', '')::uuid;
  v_sub    uuid := nullif(p_ask ->> 'sub', '')::uuid;
  v_kinds  text[] := CASE WHEN jsonb_typeof(p_ask -> 'kinds') = 'array' THEN ARRAY(SELECT jsonb_array_elements_text(p_ask -> 'kinds')) END;
  v_words  text[] := (ARRAY(SELECT w FROM unnest(regexp_split_to_array(lower(left(coalesce(p_ask ->> 'q', ''), 200)), '\s+')) AS w WHERE w <> ''))[1:12];
  v_sort   text := coalesce(p_ask ->> 'sort', 'day');
  v_down   boolean := coalesce((p_ask ->> 'down')::boolean, true);
  v_from   integer := greatest(0, coalesce((p_ask ->> 'from')::integer, 0));
  v_take   integer := least(200, greatest(1, coalesce((p_ask ->> 'take')::integer, 200)));
  v_cut    timestamptz := now() - interval '60 days';
  v_ids    uuid[];
  v_total  integer;
  v_all    integer;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  IF v_in = 'ids' THEN
    v_ids := ARRAY(SELECT x::uuid FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(p_ask -> 'ids') = 'array' THEN p_ask -> 'ids' ELSE '[]'::jsonb END) x LIMIT 200);
    RETURN jsonb_build_object('total', cardinality(v_ids), 'others', 0, 'files', public.mkt_lib_rows(v_ids, true));
  END IF;
  IF v_in = 'bin' THEN
    v_ids := ARRAY(SELECT f.id FROM public.mkt_lib_files f JOIN public.mkt_lib_live() l ON l.dir = f.folder_id
                    WHERE f.trashed_at >= v_cut AND (v_sub IS NULL OR l.sub = v_sub) ORDER BY f.trashed_at DESC, f.id LIMIT v_take OFFSET v_from);
    RETURN jsonb_build_object('others', 0, 'files', public.mkt_lib_rows(v_ids),
      'total', (SELECT count(*) FROM public.mkt_lib_files f JOIN public.mkt_lib_live() l ON l.dir = f.folder_id
                 WHERE f.trashed_at >= v_cut AND (v_sub IS NULL OR l.sub = v_sub)),
      'folders', CASE WHEN v_from > 0 THEN '[]'::jsonb ELSE coalesce((
        SELECT jsonb_agg(jsonb_build_object('id', d.id, 'sub', d.subsidiary_id, 'parent', d.parent_id, 'name', d.name, 'color', d.color, 'at', d.trashed_at, 'by', d.trashed_by,
                                            'faces', coalesce((SELECT jsonb_agg(jsonb_build_object('id', x.id, 'kind', x.kind, 'preview', x.preview, 'path', x.path, 'shape', x.shape, 'at', x.created_at))
                                                                 FROM (SELECT f.id, f.kind, f.preview, f.path, f.shape, f.created_at FROM public.mkt_lib_files f
                                                                        WHERE f.folder_id = d.id AND f.trashed_at IS NULL ORDER BY f.preview IS NULL, f.created_at DESC, f.id LIMIT 3) x), '[]'::jsonb))
                         ORDER BY d.trashed_at DESC, d.id)
          FROM public.mkt_lib_folders d JOIN public.mkt_subsidiaries s ON s.id = d.subsidiary_id AND s.active
         WHERE d.trashed_at >= v_cut AND (v_sub IS NULL OR d.subsidiary_id = v_sub)
           AND (d.parent_id IS NULL OR public.mkt_lib_way(d.parent_id) IS NOT NULL)), '[]'::jsonb) END);
  END IF;
  WITH hit AS (
    SELECT f.id, f.name, f.created_at, f.by_name, l.sub,
           CASE f.kind WHEN 'photo' THEN 'photo' WHEN 'video' THEN 'video' WHEN 'link' THEN 'link'
                       ELSE lower(coalesce(substring(f.path from '\.([A-Za-z0-9]{1,8})$'), 'file')) END AS k
      FROM public.mkt_lib_files f JOIN public.mkt_lib_live() l ON l.dir = f.folder_id
     WHERE f.trashed_at IS NULL
       AND (v_kinds IS NULL OR f.kind = ANY (v_kinds))
       AND (v_folder IS NULL OR f.folder_id = v_folder OR (v_in <> 'folder' AND v_folder = ANY (l.way)))
       AND (v_in = 'find' OR v_sub IS NULL OR l.sub = v_sub)
       AND (v_in <> 'missing' OR NOT f.known)
       AND NOT EXISTS (
         SELECT 1 FROM unnest(v_words) AS w
          WHERE strpos(lower(concat_ws(' ', f.name, l.said, CASE f.kind WHEN 'photo' THEN 'photo' WHEN 'video' THEN 'video' WHEN 'link' THEN 'link ' || f.url ELSE f.path END,
                                       f.reads ->> 'shows', f.reads ->> 'words', f.reads ->> 'script', f.reads ->> 'text', f.reads ->> 'inside')), w) = 0)),
  mine AS (SELECT * FROM hit WHERE v_sub IS NULL OR hit.sub = v_sub)
  SELECT ARRAY(SELECT m.id FROM mine m
                ORDER BY CASE WHEN NOT v_down THEN CASE v_sort WHEN 'name' THEN lower(m.name) WHEN 'kind' THEN m.k WHEN 'by' THEN lower(m.by_name) END END,
                         CASE WHEN v_down THEN CASE v_sort WHEN 'name' THEN lower(m.name) WHEN 'kind' THEN m.k WHEN 'by' THEN lower(m.by_name) END END DESC,
                         CASE WHEN v_sort = 'day' AND NOT v_down THEN m.created_at END,
                         m.created_at DESC, m.id
                LIMIT v_take OFFSET v_from),
         (SELECT count(*) FROM mine), (SELECT count(*) FROM hit)
    INTO v_ids, v_total, v_all;
  RETURN jsonb_build_object('total', v_total, 'others', v_all - v_total, 'files', public.mkt_lib_rows(v_ids, coalesce((p_ask ->> 'full')::boolean, false)));
END
$fn$;

-- ── 4. What the pages write (Marketing · Edit; a company is made and goes, and a file goes for good, by a manager) ──

/* A folder of a company, or in another folder: 8 deep at most. Its colour goes round; one of the usual names has its own. */
CREATE OR REPLACE FUNCTION public.mkt_lib_folder_new(p_sub uuid, p_parent uuid, p_name text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_sub  uuid := p_sub;
  v_way  uuid[];
  v_n    integer;
  v_d    public.mkt_lib_folders;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Adding to the Library is not open to your account.');
  IF length(v_name) NOT BETWEEN 1 AND 60 THEN
    RAISE EXCEPTION 'A folder''s name has at most 60 characters.' USING ERRCODE = '22023';
  END IF;
  -- Folders are made and moved one after another: neither two of a kind nor a folder in itself.
  PERFORM pg_advisory_xact_lock(hashtext('mkt_lib_folders'));
  PERFORM public.mkt_lib_purge();
  IF p_parent IS NOT NULL THEN
    v_way := public.mkt_lib_way(p_parent);
    IF v_way IS NULL THEN
      RAISE EXCEPTION 'That folder is not there any more.' USING ERRCODE = 'P0002';
    END IF;
    IF cardinality(v_way) >= 8 THEN
      RAISE EXCEPTION 'Folders go 8 deep at most.' USING ERRCODE = '22023';
    END IF;
    SELECT d.subsidiary_id INTO v_sub FROM public.mkt_lib_folders d WHERE d.id = p_parent;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.mkt_subsidiaries s WHERE s.id = v_sub AND s.active) THEN
    RAISE EXCEPTION 'That company is not there any more.' USING ERRCODE = 'P0002';
  END IF;
  SELECT count(*)::integer INTO v_n FROM public.mkt_lib_folders d WHERE d.subsidiary_id = v_sub AND d.parent_id IS NOT DISTINCT FROM p_parent;
  INSERT INTO public.mkt_lib_folders (subsidiary_id, parent_id, name, color, created_by)
  VALUES (v_sub, p_parent, v_name,
          coalesce((SELECT u.hue FROM public.mkt_lib_usual_set() u WHERE lower(u.called) = lower(v_name)),
                   format('oklch(0.62 0.13 %s)', (ARRAY[85, 175, 320, 215, 110, 285, 40, 250])[1 + v_n % 8])), auth.uid())
  RETURNING * INTO v_d;
  RETURN jsonb_build_object('id', v_d.id, 'name', v_d.name, 'color', v_d.color, 'sub', v_d.subsidiary_id, 'parent', v_d.parent_id);
END
$fn$;

/* *Usual folders*: those the company has not yet. */
CREATE OR REPLACE FUNCTION public.mkt_lib_usual(p_sub uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_ids uuid[];
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Adding to the Library is not open to your account.');
  IF NOT EXISTS (SELECT 1 FROM public.mkt_subsidiaries s WHERE s.id = p_sub AND s.active) THEN
    RAISE EXCEPTION 'That company is not there any more.' USING ERRCODE = 'P0002';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('mkt_lib_folders'));
  WITH made AS (
    INSERT INTO public.mkt_lib_folders (subsidiary_id, type_id, name, color, created_by, created_at)
    SELECT p_sub, (SELECT t.id FROM public.mkt_lib_types t WHERE lower(btrim(t.name)) = lower(btrim(u.called))), u.called, u.hue, auth.uid(),
           now() + u.ord * interval '1 microsecond'
      FROM public.mkt_lib_usual_set() u
     WHERE NOT EXISTS (SELECT 1 FROM public.mkt_lib_folders d WHERE d.subsidiary_id = p_sub AND d.parent_id IS NULL AND d.trashed_at IS NULL
                                                                AND lower(btrim(d.name)) = lower(btrim(u.called)))
    RETURNING id)
  SELECT coalesce(array_agg(made.id), '{}') INTO v_ids FROM made;
  RETURN jsonb_build_object('ids', to_jsonb(v_ids));
END
$fn$;

/* …and their Undo: the caller's own, with nothing in them yet. */
CREATE OR REPLACE FUNCTION public.mkt_lib_unmake(p_ids uuid[])
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Changing the Library is not open to your account.');
  PERFORM pg_advisory_xact_lock(hashtext('mkt_lib_folders'));
  DELETE FROM public.mkt_lib_folders d
   WHERE d.id = ANY (p_ids) AND d.created_by = auth.uid()
     AND NOT EXISTS (SELECT 1 FROM public.mkt_lib_files f WHERE f.folder_id = d.id)
     AND NOT EXISTS (SELECT 1 FROM public.mkt_lib_folders c WHERE c.parent_id = d.id);
END
$fn$;

/* Files into a folder, 50 at a time: what was just sent (name, path, preview, look, shape, text) or links (name, url). */
CREATE OR REPLACE FUNCTION public.mkt_lib_files_new(p_folder uuid, p_files jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_ids uuid[] := '{}';
  v_x   jsonb;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Adding to the Library is not open to your account.');
  IF jsonb_typeof(p_files) IS DISTINCT FROM 'array' OR jsonb_array_length(p_files) NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'Up to 50 files at a time.' USING ERRCODE = '22023';
  END IF;
  PERFORM public.mkt_lib_purge();
  PERFORM 1 FROM public.mkt_lib_folders d WHERE d.id = p_folder FOR UPDATE;
  IF public.mkt_lib_way(p_folder) IS NULL THEN
    RAISE EXCEPTION 'That folder is not there any more.' USING ERRCODE = 'P0002';
  END IF;
  FOR v_x IN SELECT x FROM jsonb_array_elements(p_files) x LOOP
    v_ids := v_ids || public.mkt_lib_put(p_folder, v_x, cardinality(v_ids));
  END LOOP;
  UPDATE public.mkt_lib_folders SET updated_at = now() WHERE id = p_folder;
  RETURN public.mkt_lib_rows(v_ids);
END
$fn$;

/* A name, a folder's colour, or one part of what an AI reads in a file. `p_was`: what it was as it was read — somebody else's
   words are never written over unseen. An AI's own are: it may have written while a person did. Sent again after an answer
   that was lost, what is there already is no refusal either. */
CREATE OR REPLACE FUNCTION public.mkt_lib_edit(p_id uuid, p_patch jsonb, p_was jsonb DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_f   public.mkt_lib_files;
  v_d   public.mkt_lib_folders;
  v_now jsonb;
  v_key text;
  v_val text;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Changing the Library is not open to your account.');
  IF jsonb_typeof(p_patch) IS DISTINCT FROM 'object' OR p_patch = '{}'::jsonb THEN
    RAISE EXCEPTION 'Nothing to save.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_f FROM public.mkt_lib_files WHERE id = p_id AND trashed_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    SELECT * INTO v_d FROM public.mkt_lib_folders WHERE id = p_id AND trashed_at IS NULL FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'That is not there any more.' USING ERRCODE = 'P0002';
    END IF;
  END IF;
  v_now := CASE WHEN v_f.id IS NULL THEN jsonb_build_object('name', v_d.name, 'color', v_d.color) ELSE v_f.reads || jsonb_build_object('name', v_f.name) END;
  FOR v_key IN SELECT jsonb_object_keys(p_patch) LOOP
    IF NOT v_key = ANY (CASE WHEN v_f.id IS NULL THEN ARRAY['name', 'color'] ELSE ARRAY['name', 'shows', 'words', 'script', 'text', 'inside'] END) THEN
      RAISE EXCEPTION '"%" is not there to change.', v_key USING ERRCODE = '22023';
    END IF;
    v_val := coalesce(p_patch ->> v_key, '');
    IF v_key = 'name' THEN
      v_val := btrim(regexp_replace(v_val, '\s+', ' ', 'g'));
      IF length(v_val) NOT BETWEEN 1 AND (CASE WHEN v_f.id IS NULL THEN 60 ELSE 200 END) THEN
        RAISE EXCEPTION 'A name has 1 to % characters.', CASE WHEN v_f.id IS NULL THEN 60 ELSE 200 END USING ERRCODE = '22023';
      END IF;
    ELSIF v_key = 'color' THEN
      IF v_val !~ '^oklch\(0\.62 0\.13 [0-9]{1,3}\)$' THEN
        RAISE EXCEPTION 'That is not a folder''s colour.' USING ERRCODE = '22023';
      END IF;
    ELSE
      v_val := btrim(v_val);
      IF length(v_val) > 4000 THEN
        RAISE EXCEPTION 'At most 4,000 characters.' USING ERRCODE = '22023';
      END IF;
    END IF;
    IF p_was ? v_key AND coalesce(v_now ->> v_key, '') NOT IN (coalesce(p_was ->> v_key, ''), v_val) AND NOT v_key = ANY (coalesce(v_f.ai_keys, '{}')) THEN
      RAISE EXCEPTION 'Somebody changed it meanwhile. Look at it again.' USING ERRCODE = 'PT409';
    END IF;
    v_now := CASE WHEN v_val = '' THEN v_now - v_key ELSE v_now || jsonb_build_object(v_key, v_val) END;
  END LOOP;
  IF v_f.id IS NULL THEN
    UPDATE public.mkt_lib_folders SET name = v_now ->> 'name', color = v_now ->> 'color', updated_at = now() WHERE id = p_id;
    RETURN jsonb_build_object('id', p_id, 'name', v_now ->> 'name', 'color', v_now ->> 'color');
  END IF;
  UPDATE public.mkt_lib_files SET name = v_now ->> 'name', reads = v_now - 'name', ai_keys = ARRAY(SELECT k FROM unnest(ai_keys) AS k WHERE NOT p_patch ? k) WHERE id = p_id;
  RETURN public.mkt_lib_rows(ARRAY[p_id], true) -> 0;
END
$fn$;

/* What an AI read in a file that has just come in: what nobody has written yet. Nothing read: it was asked, that is all. */
CREATE OR REPLACE FUNCTION public.mkt_lib_ai_read(p_file uuid, p_reads jsonb)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_new jsonb := '{}'::jsonb;
  v_key text;
  v_val text;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Changing the Library is not open to your account.');
  FOREACH v_key IN ARRAY ARRAY['shows', 'words', 'script', 'text', 'inside'] LOOP
    v_val := left(btrim(coalesce(p_reads ->> v_key, '')), 4000);
    IF v_val <> '' THEN
      v_new := v_new || jsonb_build_object(v_key, v_val);
    END IF;
  END LOOP;
  -- What a person wrote meanwhile stays.
  UPDATE public.mkt_lib_files
     SET reads = v_new || reads, ai_at = now(), ai_keys = ai_keys || ARRAY(SELECT k FROM jsonb_object_keys(v_new) AS k WHERE NOT reads ? k)
   WHERE id = p_file;
END
$fn$;

/* Files and folders somewhere else, each { id, folder, sub }: into a folder, or — folder null — a folder to the top of a
   company. Answers where each was, which sent back is its Undo — `tasks`: it was the folder of what the company's tasks were
   sent, and is again, unless another one is by now. */
CREATE OR REPLACE FUNCTION public.mkt_lib_put_in(p_moves jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_was  jsonb := '[]'::jsonb;
  v_m    jsonb;
  v_id   uuid;
  v_to   uuid;
  v_sub  uuid;
  v_way  uuid[];
  v_f    public.mkt_lib_files;
  v_d    public.mkt_lib_folders;
  v_deep integer;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Changing the Library is not open to your account.');
  IF jsonb_typeof(p_moves) IS DISTINCT FROM 'array' OR jsonb_array_length(p_moves) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'Up to 500 at a time.' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('mkt_lib_folders'));
  FOR v_m IN SELECT x FROM jsonb_array_elements(p_moves) x LOOP
    v_id := nullif(v_m ->> 'id', '')::uuid;
    v_to := nullif(v_m ->> 'folder', '')::uuid;
    v_sub := nullif(v_m ->> 'sub', '')::uuid;
    v_way := '{}';
    IF v_to IS NOT NULL THEN
      v_way := public.mkt_lib_way(v_to);
      IF v_way IS NULL THEN
        RAISE EXCEPTION 'That folder is not there any more.' USING ERRCODE = 'P0002';
      END IF;
      SELECT d.subsidiary_id INTO v_sub FROM public.mkt_lib_folders d WHERE d.id = v_to;
    END IF;
    SELECT * INTO v_f FROM public.mkt_lib_files WHERE id = v_id AND trashed_at IS NULL FOR UPDATE;
    IF FOUND THEN
      IF v_to IS NULL THEN
        RAISE EXCEPTION 'A file goes into a folder.' USING ERRCODE = '22023';
      END IF;
      v_was := v_was || jsonb_build_object('id', v_id, 'folder', v_f.folder_id);
      UPDATE public.mkt_lib_files SET folder_id = v_to WHERE id = v_id AND folder_id <> v_to;
      CONTINUE;
    END IF;
    SELECT * INTO v_d FROM public.mkt_lib_folders WHERE id = v_id AND trashed_at IS NULL FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'That is not there any more.' USING ERRCODE = 'P0002';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.mkt_subsidiaries s WHERE s.id = v_sub AND s.active) THEN
      RAISE EXCEPTION 'That company is not there any more.' USING ERRCODE = 'P0002';
    END IF;
    IF v_id = ANY (v_way) THEN
      RAISE EXCEPTION 'A folder cannot go into itself.' USING ERRCODE = '22023';
    END IF;
    WITH RECURSIVE down AS (
      SELECT v_id AS id, 1 AS n UNION ALL SELECT d.id, down.n + 1 FROM down JOIN public.mkt_lib_folders d ON d.parent_id = down.id)
    SELECT max(down.n) INTO v_deep FROM down;
    IF cardinality(v_way) + v_deep > 8 THEN
      RAISE EXCEPTION 'Folders go 8 deep at most.' USING ERRCODE = '22023';
    END IF;
    v_was := v_was || (jsonb_build_object('id', v_id, 'folder', v_d.parent_id, 'sub', v_d.subsidiary_id)
                       || CASE WHEN v_d.from_tasks THEN '{"tasks": true}'::jsonb ELSE '{}'::jsonb END);
    UPDATE public.mkt_lib_folders d
       SET parent_id = v_to, subsidiary_id = v_sub, updated_at = now(),
           from_tasks = v_to IS NULL AND ((d.from_tasks AND d.subsidiary_id = v_sub)
             OR (v_m @> '{"tasks": true}'
                 AND NOT EXISTS (SELECT 1 FROM public.mkt_lib_folders x WHERE x.subsidiary_id = v_sub AND x.from_tasks AND x.trashed_at IS NULL AND x.id <> d.id)))
     WHERE d.id = v_id;
    WITH RECURSIVE down AS (
      SELECT d.id FROM public.mkt_lib_folders d WHERE d.parent_id = v_id
      UNION SELECT d.id FROM down JOIN public.mkt_lib_folders d ON d.parent_id = down.id)
    UPDATE public.mkt_lib_folders x SET subsidiary_id = v_sub, from_tasks = false FROM down WHERE x.id = down.id AND x.subsidiary_id <> v_sub;
  END LOOP;
  PERFORM public.mkt_lib_purge();
  RETURN jsonb_build_object('was', v_was);
END
$fn$;

/* Deleted: 60 days in *Recently deleted*, a folder with all that is in it. What an open task or a campaign still needs is not. */
CREATE OR REPLACE FUNCTION public.mkt_lib_gone(p_ids uuid[])
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_dirs  uuid[];
  v_files uuid[];
  v_all   uuid[];
  v_n     integer;
  v_in    text;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Changing the Library is not open to your account.');
  PERFORM pg_advisory_xact_lock(hashtext('mkt_lib_folders'));
  v_dirs := ARRAY(SELECT d.id FROM public.mkt_lib_folders d WHERE d.id = ANY (p_ids) AND d.trashed_at IS NULL);
  v_files := ARRAY(SELECT f.id FROM public.mkt_lib_files f WHERE f.id = ANY (p_ids) AND f.trashed_at IS NULL FOR UPDATE);
  IF cardinality(v_dirs) + cardinality(v_files) = 0 THEN
    RAISE EXCEPTION 'That is not there any more.' USING ERRCODE = 'P0002';
  END IF;
  WITH RECURSIVE down AS (
    SELECT d.id FROM public.mkt_lib_folders d WHERE d.id = ANY (v_dirs)
    UNION SELECT d.id FROM down JOIN public.mkt_lib_folders d ON d.parent_id = down.id AND d.trashed_at IS NULL)
  SELECT coalesce(array_agg(f.id), '{}') INTO v_all FROM public.mkt_lib_files f
   WHERE f.trashed_at IS NULL AND (f.id = ANY (v_files) OR f.folder_id IN (SELECT down.id FROM down));
  SELECT count(DISTINCT u.file)::integer, min(u.title) INTO v_n, v_in FROM public.mkt_lib_uses(v_all) u WHERE u.open;
  IF v_n > 0 THEN
    RAISE EXCEPTION '%', CASE WHEN cardinality(v_all) = 1 THEN 'Still used in ' || v_in
                              ELSE v_n || ' of these ' || CASE WHEN v_n = 1 THEN 'is' ELSE 'are' END || ' still used' END USING ERRCODE = '22023';
  END IF;
  UPDATE public.mkt_lib_files SET trashed_at = now(), trashed_by = public.mkt_actor() WHERE id = ANY (v_files);
  UPDATE public.mkt_lib_folders SET trashed_at = now(), trashed_by = public.mkt_actor() WHERE id = ANY (v_dirs);
  PERFORM public.mkt_lib_purge();
END
$fn$;

/* Put back where it was. */
CREATE OR REPLACE FUNCTION public.mkt_lib_back(p_ids uuid[])
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_n integer;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Changing the Library is not open to your account.');
  PERFORM pg_advisory_xact_lock(hashtext('mkt_lib_folders'));
  PERFORM public.mkt_lib_purge();
  -- The folders first: a file put back with its folder finds it.
  UPDATE public.mkt_lib_folders d
     SET trashed_at = NULL, trashed_by = NULL, updated_at = now(),
         from_tasks = d.from_tasks AND NOT EXISTS (SELECT 1 FROM public.mkt_lib_folders x WHERE x.subsidiary_id = d.subsidiary_id AND x.from_tasks AND x.trashed_at IS NULL)
   WHERE d.id = ANY (p_ids) AND d.trashed_at IS NOT NULL;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF EXISTS (SELECT 1 FROM public.mkt_lib_folders d WHERE d.id = ANY (p_ids) AND public.mkt_lib_way(d.id) IS NULL)
     OR EXISTS (SELECT 1 FROM public.mkt_lib_files f WHERE f.id = ANY (p_ids) AND f.trashed_at IS NOT NULL AND public.mkt_lib_way(f.folder_id) IS NULL) THEN
    RAISE EXCEPTION 'Its folder is deleted too. Put that back first.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.mkt_lib_files SET trashed_at = NULL, trashed_by = NULL WHERE id = ANY (p_ids) AND trashed_at IS NOT NULL;
  IF NOT FOUND AND v_n = 0 THEN
    RAISE EXCEPTION 'That is not there any more.' USING ERRCODE = 'P0002';
  END IF;
END
$fn$;

/* A company's page, written on the page itself: its colour (dot), logo { path, wide }, background (cover: a picture of the
   Library { file, at }, or one just sent { path, at }), vision, mission, brand book (a file's id). Null takes one off.
   The logo and the background before stay one step long: that is their Undo. */
CREATE OR REPLACE FUNCTION public.mkt_sub_brand(p_sub uuid, p_patch jsonb, p_was jsonb DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_s    public.mkt_subsidiaries;
  v_old  jsonb;
  v_new  jsonb;
  v_dot  text;
  v_key  text;
  v_x    jsonb;
  v_val  text;
  v_f    public.mkt_lib_files;
  v_mime text;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Changing a company''s page is not open to your account.');
  IF jsonb_typeof(p_patch) IS DISTINCT FROM 'object' OR p_patch = '{}'::jsonb THEN
    RAISE EXCEPTION 'Nothing to save.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_s FROM public.mkt_subsidiaries WHERE id = p_sub AND active FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That company is not there any more.' USING ERRCODE = 'P0002';
  END IF;
  v_old := coalesce(v_s.profile, '{}'::jsonb);
  v_new := v_old;
  v_dot := v_s.dot;
  FOR v_key, v_x IN SELECT * FROM jsonb_each(p_patch) LOOP
    v_val := nullif(btrim(coalesce(CASE WHEN jsonb_typeof(v_x) = 'object' THEN v_x ->> 'path' ELSE v_x #>> '{}' END, '')), '');
    IF v_key = 'dot' THEN
      IF v_val IS NULL OR NOT v_val = ANY (public.mkt_sub_hues()) THEN
        RAISE EXCEPTION 'Pick one of the ten colours.' USING ERRCODE = '22023';
      END IF;
      v_dot := v_val;
    ELSIF v_key IN ('vision', 'mission') THEN
      IF length(v_val) > 400 THEN
        RAISE EXCEPTION 'At most 400 characters.' USING ERRCODE = '22023';
      END IF;
      IF p_was ? v_key AND coalesce(v_old ->> v_key, '') NOT IN (coalesce(p_was ->> v_key, ''), coalesce(v_val, '')) THEN
        RAISE EXCEPTION 'Somebody changed it meanwhile. Look at it again.' USING ERRCODE = 'PT409';
      END IF;
      v_new := CASE WHEN v_val IS NULL THEN v_new - v_key ELSE v_new || jsonb_build_object(v_key, v_val) END;
    ELSIF v_key = 'book' THEN
      IF v_val IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.mkt_lib_files f WHERE f.id::text = v_val AND f.trashed_at IS NULL AND public.mkt_lib_way(f.folder_id) IS NOT NULL) THEN
        RAISE EXCEPTION 'That file is not in the Library any more.' USING ERRCODE = 'P0002';
      END IF;
      v_new := CASE WHEN v_val IS NULL THEN v_new - 'book' ELSE v_new || jsonb_build_object('book', v_val) END;
    ELSIF v_key IN ('logo', 'cover') THEN
      IF v_key = 'cover' AND v_x ->> 'file' IS NOT NULL THEN
        SELECT * INTO v_f FROM public.mkt_lib_files f WHERE f.id::text = v_x ->> 'file' AND f.trashed_at IS NULL AND public.mkt_lib_way(f.folder_id) IS NOT NULL;
        IF NOT FOUND OR (v_f.kind <> 'photo' AND v_f.look IS NULL) THEN
          RAISE EXCEPTION 'That picture is not in the Library any more.' USING ERRCODE = 'P0002';
        END IF;
        v_val := coalesce(v_f.look, v_f.path);
      ELSIF v_val IS NOT NULL AND v_val IS DISTINCT FROM v_old ->> (CASE v_key WHEN 'logo' THEN 'avatar_path' ELSE 'banner_path' END)
                              AND v_val IS DISTINCT FROM v_old ->> (v_key || '_was') THEN
        -- One this person has just sent under brand/ — or the one before it, put back.
        SELECT o.metadata ->> 'mimetype' INTO v_mime FROM public.file_objects o
         WHERE o.bucket_id = 'marketing' AND o.name = v_val AND o.owner_id = auth.uid()::text;
        IF NOT FOUND OR v_val !~ '^brand/[0-9a-f-]{36}/[^/]+$' OR coalesce(v_mime, '') NOT LIKE 'image/%' THEN
          RAISE EXCEPTION 'That picture has not arrived. Upload it again.' USING ERRCODE = 'P0002';
        END IF;
      END IF;
      IF v_key = 'logo' THEN
        v_new := (v_new - ARRAY['avatar_path', 'wide', 'logo_was']) || jsonb_strip_nulls(jsonb_build_object('avatar_path', v_val,
                   'wide', CASE WHEN v_val IS NOT NULL AND jsonb_typeof(v_x -> 'wide') = 'number' THEN round(least(3.8, greatest(1, (v_x ->> 'wide')::numeric)), 2) END,
                   'logo_was', nullif(v_old ->> 'avatar_path', v_val)));
      ELSE
        v_new := (v_new - ARRAY['banner_path', 'banner', 'cover', 'at', 'cover_was']) || jsonb_strip_nulls(jsonb_build_object('banner_path', v_val, 'cover', v_x ->> 'file',
                   'at', CASE WHEN v_val IS NOT NULL THEN coalesce(CASE WHEN jsonb_typeof(v_x -> 'at') = 'number' THEN round(least(100, greatest(0, (v_x ->> 'at')::numeric))) END, 50) END,
                   'cover_was', CASE WHEN v_old ->> 'cover' IS NULL THEN nullif(v_old ->> 'banner_path', v_val) END));
      END IF;
    ELSE
      RAISE EXCEPTION '"%" is not a company''s to change here.', v_key USING ERRCODE = '22023';
    END IF;
  END LOOP;
  UPDATE public.mkt_subsidiaries SET profile = v_new, dot = v_dot, updated_at = now() WHERE id = p_sub;
  -- A picture two steps back: nobody shows it any more.
  PERFORM public.mkt_lib_sweep(ARRAY(SELECT v_old ->> k FROM unnest(ARRAY['avatar_path', 'banner_path', 'logo_was', 'cover_was']) AS k
                                      WHERE v_old ->> k LIKE 'brand/%'));
  RETURN public.mkt_lib_companies(p_sub) -> 0;
END
$fn$;

/* An outside client goes while nothing is in it, and comes back; the group's own companies are Venture's. */
CREATE OR REPLACE FUNCTION public.mkt_sub_drop(p_sub uuid, p_back boolean DEFAULT false)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_s public.mkt_subsidiaries;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'A client is added and taken off by a manager.');
  PERFORM pg_advisory_xact_lock(hashtext('mkt_sub_add'));
  SELECT * INTO v_s FROM public.mkt_subsidiaries WHERE id = p_sub FOR UPDATE;
  IF NOT FOUND OR v_s.active = coalesce(p_back, false) THEN
    RAISE EXCEPTION 'That company is not there any more.' USING ERRCODE = 'P0002';
  END IF;
  IF v_s.company_id IS NOT NULL THEN
    RAISE EXCEPTION '% is the group''s own.', v_s.name USING ERRCODE = '22023';
  END IF;
  IF coalesce(p_back, false) THEN
    IF EXISTS (SELECT 1 FROM public.mkt_subsidiaries x WHERE x.active AND lower(x.name) = lower(v_s.name)) THEN
      RAISE EXCEPTION '% is on the list already.', v_s.name USING ERRCODE = '23505';
    END IF;
  ELSIF NOT public.mkt_sub_empty(p_sub) THEN
    RAISE EXCEPTION '% still has files or tasks.', v_s.name USING ERRCODE = '22023';
  END IF;
  UPDATE public.mkt_subsidiaries SET active = coalesce(p_back, false), updated_at = now() WHERE id = p_sub;
END
$fn$;

-- ── 5. What was there ───────────────────────────────────────────────────────────────────────────────────────────────

-- The writes of the page before this one, by those above (it runs until the new one is out).
CREATE OR REPLACE FUNCTION public.mkt_lib_move(p_kind text, p_id uuid, p_to uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Changing the Library is not open to your account.');
  IF p_kind IS NULL OR p_kind NOT IN ('file', 'folder') THEN
    RAISE EXCEPTION 'Move a file or a folder.' USING ERRCODE = '22023';
  END IF;
  PERFORM public.mkt_lib_put_in(jsonb_build_array(jsonb_build_object('id', p_id, CASE p_kind WHEN 'file' THEN 'folder' ELSE 'sub' END, p_to)));
  RETURN jsonb_build_object('id', p_id);
END
$fn$;

CREATE OR REPLACE FUNCTION public.mkt_lib_bin(p_kind text, p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  PERFORM public.mkt_lib_gone(ARRAY[p_id]);
  RETURN jsonb_build_object('id', p_id);
END
$fn$;

CREATE OR REPLACE FUNCTION public.mkt_lib_restore(p_kind text, p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  PERFORM public.mkt_lib_back(ARRAY[p_id]);
  RETURN jsonb_build_object('id', p_id);
END
$fn$;

/* Out of *Recently deleted*, for good: a manager's. */
CREATE OR REPLACE FUNCTION public.mkt_lib_delete(p_kind text, p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_n integer;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'Deleting for good is the manager''s.');
  IF p_kind IS NULL OR p_kind NOT IN ('file', 'folder') THEN
    RAISE EXCEPTION 'Delete a file or a folder.' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('mkt_lib_folders'));
  IF NOT EXISTS (SELECT 1 FROM public.mkt_lib_files f WHERE p_kind = 'file' AND f.id = p_id AND f.trashed_at IS NOT NULL
                 UNION ALL SELECT 1 FROM public.mkt_lib_folders d WHERE p_kind = 'folder' AND d.id = p_id AND d.trashed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'Only what is deleted already goes for good.' USING ERRCODE = '22023';
  END IF;
  v_n := public.mkt_lib_wipe(CASE WHEN p_kind = 'folder' THEN ARRAY[p_id] ELSE '{}'::uuid[] END, CASE WHEN p_kind = 'file' THEN ARRAY[p_id] ELSE '{}'::uuid[] END);
  PERFORM public.mkt_lib_purge();
  RETURN jsonb_build_object('id', p_id, 'files', v_n);
END
$fn$;

-- A folder made the old way has a name and a colour too, and a brand profile saved the old way leaves the rest of it — and
-- takes no bytes out that something else still names.
SELECT pg_temp.swap_check('public.mkt_lib_folder_add(uuid, uuid, text)',
  'INSERT INTO public.mkt_lib_folders (subsidiary_id, type_id, url, created_by) VALUES (v_s.id, v_t.id, v_url, auth.uid())',
  'INSERT INTO public.mkt_lib_folders (subsidiary_id, type_id, url, created_by, name, color) VALUES (v_s.id, v_t.id, v_url, auth.uid(), v_t.name, v_t.color)');
SELECT pg_temp.swap_check('public.mkt_lib_profile_save(uuid, jsonb)',
  'UPDATE public.mkt_subsidiaries SET profile = v_new, updated_at = now() WHERE id = p_sub;',
  'UPDATE public.mkt_subsidiaries SET updated_at = now(),
         profile = (v_old - ARRAY[''avatar'', ''avatar_path'', ''banner'', ''banner_path'', ''font'', ''name'', ''caption'']
                          - CASE WHEN v_new ->> ''banner_path'' IS DISTINCT FROM v_old ->> ''banner_path'' THEN ARRAY[''cover'', ''at''] ELSE ''{}''::text[] END) || v_new
   WHERE id = p_sub;');
SELECT pg_temp.swap_check('public.mkt_lib_profile_save(uuid, jsonb)',
  'AND NOT EXISTS (SELECT 1 FROM public.mkt_subsidiaries x
                      WHERE x.profile ->> ''avatar_path'' = o.name OR x.profile ->> ''banner_path'' = o.name);',
  'AND public.mkt_lib_unfiled(o.name);');

-- A file is filed while anything of the Library names it: itself, its small pictures, a company's page.
SELECT pg_temp.swap_check('public.mkt_lib_unfiled(text)',
  'NOT EXISTS (SELECT 1 FROM public.mkt_lib_files f WHERE f.path = p_name)',
  'NOT EXISTS (SELECT 1 FROM public.mkt_lib_files f WHERE f.path = p_name OR f.preview = p_name OR f.look = p_name)');
SELECT pg_temp.swap_check('public.mkt_lib_unfiled(text)',
  's.profile ->> ''avatar_path'' = p_name OR s.profile ->> ''banner_path'' = p_name',
  'p_name IN (s.profile ->> ''avatar_path'', s.profile ->> ''banner_path'', s.profile ->> ''logo_was'', s.profile ->> ''cover_was'')');

-- …and what is filed nobody takes out of the bucket by itself, a manager neither: a page that has not heard the answer of a
-- save would take back what the save did keep.
ALTER POLICY mkt_library_files_delete ON public.file_objects
  USING ((bucket_id = 'marketing'::text)
    AND ((SELECT public.has_any_action(ARRAY['marketing.manage'::text])) OR (owner_id = ((SELECT auth.uid()))::text))
    AND public.mkt_lib_unfiled(name));

-- A new client wears the first colour nobody has.
SELECT pg_temp.swap_check('public.mkt_sub_add(text, text, jsonb)',
  'INSERT INTO public.mkt_subsidiaries (code, name, pic_name, created_by,', 'INSERT INTO public.mkt_subsidiaries (dot, code, name, pic_name, created_by,');
SELECT pg_temp.swap_check('public.mkt_sub_add(text, text, jsonb)', 'VALUES (v_code, v_name, v_pic, auth.uid(),', 'VALUES (public.mkt_sub_hue(), v_code, v_name, v_pic, auth.uid(),');

-- Every page of the view draws a company by the logo it was given here.
SELECT pg_temp.swap_check('public.mkt_shell()', '''emoji'', x.emoji, ''client'', x.company_id IS NULL,',
  '''emoji'', x.emoji, ''client'', x.company_id IS NULL, ''logo'', x.profile ->> ''avatar_path'', ''wide'', x.profile -> ''wide'',');

-- A field's answer may be a Library file, by its path — of two fields the same one; what a task lets go stays the Library's.
SELECT pg_temp.swap_check('public.mkt_work_keep(jsonb, jsonb, jsonb, jsonb, text, uuid, integer, uuid)',
  'CONTINUE WHEN v_path = '''' OR v_files @> jsonb_build_array(jsonb_build_object(''path'', v_path));
      v_field := nullif(btrim(coalesce(v_l ->> ''field'', '''')), '''');',
  'v_field := nullif(btrim(coalesce(v_l ->> ''field'', '''')), '''');
      -- Once for each field it answers.
      CONTINUE WHEN v_path = '''' OR v_files @> jsonb_build_array(jsonb_build_object(''path'', v_path, ''field'', v_field));');
SELECT pg_temp.swap_check('public.mkt_work_keep(jsonb, jsonb, jsonb, jsonb, text, uuid, integer, uuid)',
  'SELECT x INTO v_was FROM jsonb_array_elements(v_old) x WHERE x ->> ''path'' = v_path LIMIT 1;',
  'SELECT x INTO v_was FROM jsonb_array_elements(v_old) x
       WHERE x ->> ''path'' = v_path AND (v_path NOT LIKE ''library/%'' OR x ->> ''field'' IS NOT DISTINCT FROM v_field)
       ORDER BY x ->> ''field'' IS NOT DISTINCT FROM v_field DESC LIMIT 1;');
SELECT pg_temp.swap_check('public.mkt_work_keep(jsonb, jsonb, jsonb, jsonb, text, uuid, integer, uuid)',
  'SELECT * INTO v_o FROM public.file_objects o WHERE o.bucket_id = ''marketing'' AND o.name = v_path AND o.owner_id = auth.uid()::text;',
  '-- A Library file, named as it lies there — one just sent from here is filed first (20261227090000).
      IF v_path LIKE ''library/%'' THEN
        v_files := v_files || jsonb_build_array(public.mkt_lib_for_work(p_project, v_l, v_field));
        CONTINUE;
      END IF;
      SELECT * INTO v_o FROM public.file_objects o WHERE o.bucket_id = ''marketing'' AND o.name = v_path AND o.owner_id = auth.uid()::text;');
SELECT pg_temp.swap_check('public.mkt_work_keep(jsonb, jsonb, jsonb, jsonb, text, uuid, integer, uuid)',
  'AND NOT v_files @> jsonb_build_array(jsonb_build_object(''path'', o.name))',
  'AND NOT v_files @> jsonb_build_array(jsonb_build_object(''path'', o.name))
       AND NOT EXISTS (SELECT 1 FROM public.mkt_lib_files l WHERE l.path = o.name)');
SELECT pg_temp.swap_check('public.mkt_subtask_deliver(uuid)',
  'AND NOT v_files @> jsonb_build_array(jsonb_build_object(''path'', o.name))',
  'AND NOT v_files @> jsonb_build_array(jsonb_build_object(''path'', o.name))
     AND NOT EXISTS (SELECT 1 FROM public.mkt_lib_files l WHERE l.path = o.name)');
SELECT pg_temp.swap_check('public.mkt_subtask_remove(uuid)',
  'AND NOT EXISTS (SELECT 1 FROM public.mkt_stages x WHERE x.work -> ''files'' @> jsonb_build_array(jsonb_build_object(''path'', o.name)))',
  'AND NOT EXISTS (SELECT 1 FROM public.mkt_lib_files l WHERE l.path = o.name)
     AND NOT EXISTS (SELECT 1 FROM public.mkt_stages x WHERE x.work -> ''files'' @> jsonb_build_array(jsonb_build_object(''path'', o.name)))');
-- A sub-task's answer comes back into its own field: the same file in another one stays there.
SELECT pg_temp.swap_check('public.mkt_subtask_into_field(uuid)',
  'WHERE NOT (CASE WHEN jsonb_typeof(v_t.work -> ''files'') = ''array'' THEN v_t.work -> ''files'' ELSE ''[]''::jsonb END)
                                  @> jsonb_build_array(jsonb_build_object(''path'', f ->> ''path''))',
  'WHERE f ->> ''field'' IS DISTINCT FROM v_t.field
                           OR NOT (CASE WHEN jsonb_typeof(v_t.work -> ''files'') = ''array'' THEN v_t.work -> ''files'' ELSE ''[]''::jsonb END)
                                  @> jsonb_build_array(jsonb_build_object(''path'', f ->> ''path''))');
-- …and opens on the PIC's link as a file of the task's own does: only while the stage now names it.
SELECT pg_temp.swap_check('public.mkt_pic_may_read(text)', '''^(stage|subtask)/[0-9a-f-]{36}/[^/]+$''', '''^(stage|subtask|library)/[0-9a-f-]{36}/[^/]+$''');

-- Any company's file goes on a task, as the Library offers every open one — while every folder it stands in is there; so
-- with a guest's link.
SELECT pg_temp.swap_check('public.mkt_task_attach(uuid, uuid[])',
  'IF v_f.subsidiary_id IS DISTINCT FROM v_p.subsidiary_id THEN RAISE EXCEPTION ''"%" is another subsidiary''''s.'', v_f.name USING ERRCODE = ''22023''; END IF;',
  '-- (any company''s: 20261227090000)');
SELECT pg_temp.swap_check('public.mkt_task_attach(uuid, uuid[])',
  'LEFT JOIN public.mkt_lib_folders d ON d.id = f.folder_id AND d.trashed_at IS NULL',
  'LEFT JOIN public.mkt_lib_folders d ON d.id = f.folder_id AND public.mkt_lib_way(d.id) IS NOT NULL');
SELECT pg_temp.swap_check('public.mkt_lib_share(text, uuid, text, boolean)',
  'IF NOT EXISTS (SELECT 1 FROM public.mkt_lib_files f JOIN public.mkt_lib_folders d ON d.id = f.folder_id
                    WHERE f.id = p_id AND f.trashed_at IS NULL AND d.trashed_at IS NULL) THEN',
  'IF NOT EXISTS (SELECT 1 FROM public.mkt_lib_files f WHERE f.id = p_id AND f.trashed_at IS NULL AND public.mkt_lib_way(f.folder_id) IS NOT NULL) THEN');
SELECT pg_temp.swap_check('public.mkt_lib_share(text, uuid, text, boolean)',
  'IF NOT EXISTS (SELECT 1 FROM public.mkt_lib_folders d WHERE d.id = p_id AND d.trashed_at IS NULL) THEN',
  'IF public.mkt_lib_way(p_id) IS NULL THEN');

/* A task's files from the Library: each by its own folder's name; a link opens where it points. */
CREATE OR REPLACE FUNCTION public.mkt_task_library(p_project uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'path', f.path, 'url', f.url, 'size', f.size, 'mime', f.mime,
                                                       'folder', d.name, 'by', tf.by_name, 'at', tf.created_at)
                                    ORDER BY tf.created_at DESC, f.name)
                     FROM public.mkt_task_files tf
                     JOIN public.mkt_lib_files f ON f.id = tf.file_id AND f.trashed_at IS NULL
                     JOIN public.mkt_lib_folders d ON d.id = f.folder_id
                    WHERE tf.project_id = p_project AND public.mkt_lib_way(d.id) IS NOT NULL), '[]'::jsonb);
END
$fn$;

-- A campaign's: there while the Library's file is, every folder it stands in too; its small picture is the Library's. A link
-- has nothing to show, and is none of its photos.
SELECT pg_temp.swap_check('public.mkt_campaign_whole(uuid)', '''preview'', f.preview,', '''preview'', coalesce(f.preview, l.preview),');
SELECT pg_temp.swap_check('public.mkt_campaign_whole(uuid)',
  'LEFT JOIN public.mkt_lib_folders d ON d.id = l.folder_id
                          WHERE f.campaign_id = c.id AND l.trashed_at IS NULL AND d.trashed_at IS NULL',
  'WHERE f.campaign_id = c.id AND (l.id IS NULL OR (l.trashed_at IS NULL AND public.mkt_lib_way(l.folder_id) IS NOT NULL))');
SELECT pg_temp.swap_check('public.mkt_campaign_list(date, date)', 'coalesce(f.preview, f.path, l.path) AS at', 'coalesce(f.preview, l.preview, f.path, l.path) AS at');
SELECT pg_temp.swap_check('public.mkt_campaign_list(date, date)',
  'LEFT JOIN public.mkt_lib_folders d ON d.id = l.folder_id
                                        WHERE f.campaign_id = c.id AND l.trashed_at IS NULL AND d.trashed_at IS NULL
                                          AND (f.preview IS NOT NULL OR',
  'WHERE f.campaign_id = c.id AND (l.id IS NULL OR (l.trashed_at IS NULL AND public.mkt_lib_way(l.folder_id) IS NOT NULL))
                                          AND (coalesce(f.preview, l.preview) IS NOT NULL OR');
SELECT pg_temp.swap_check('public.mkt_campaign_save(uuid, integer, jsonb)',
  'IF NOT EXISTS (SELECT 1 FROM public.mkt_lib_files l JOIN public.mkt_lib_folders d ON d.id = l.folder_id
                      WHERE l.id::text = x ->> ''lib'' AND l.trashed_at IS NULL AND d.trashed_at IS NULL) THEN',
  'IF NOT EXISTS (SELECT 1 FROM public.mkt_lib_files l
                      WHERE l.id::text = x ->> ''lib'' AND l.path IS NOT NULL AND l.trashed_at IS NULL AND public.mkt_lib_way(l.folder_id) IS NOT NULL) THEN');

-- ── A guest's link (/l/<code>): a folder with the folders in it ──

/* Whether the code in the request's header opens these bytes: the link's file, one in its folder or a folder in it — and
   the small pictures of them — or the brand's own pictures its page wears. */
CREATE OR REPLACE FUNCTION public.mkt_lib_share_may_read(p_name text)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_code text := lower(btrim(coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-link-code', '')));
BEGIN
  IF v_code !~ '^[0-9a-f]{32}$' THEN
    RETURN false;
  END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.mkt_lib_shares sh
      JOIN public.mkt_lib_files f ON (f.path = p_name OR f.preview = p_name OR f.look = p_name) AND f.trashed_at IS NULL
     WHERE sh.code = v_code AND sh.stopped_at IS NULL AND (sh.expires_at IS NULL OR sh.expires_at > now())
       AND CASE WHEN sh.file_id IS NOT NULL THEN sh.file_id = f.id AND public.mkt_lib_way(f.folder_id) IS NOT NULL
                ELSE sh.folder_id = ANY (public.mkt_lib_way(f.folder_id)) END)
    -- …and the brand's own pictures (⑥-2) of the subsidiary the link's item belongs to: its page wears them.
    OR EXISTS (
    SELECT 1 FROM public.mkt_lib_shares sh
      LEFT JOIN public.mkt_lib_files f ON f.id = sh.file_id
      JOIN public.mkt_lib_folders d ON d.id = coalesce(sh.folder_id, f.folder_id)
      JOIN public.mkt_subsidiaries s ON s.id = d.subsidiary_id
     WHERE sh.code = v_code AND sh.stopped_at IS NULL AND (sh.expires_at IS NULL OR sh.expires_at > now())
       AND (sh.file_id IS NULL OR f.trashed_at IS NULL) AND public.mkt_lib_way(d.id) IS NOT NULL
       AND p_name IN (s.profile ->> 'avatar_path', public.mkt_sub_wears(s.profile) ->> 'banner_path'));
END
$fn$;

CREATE OR REPLACE FUNCTION public.mkt_lib_shared(p_code text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_code text := lower(btrim(coalesce(p_code, '')));
  v_sh   public.mkt_lib_shares;
  v_d    public.mkt_lib_folders;
  v_f    public.mkt_lib_files;
  v_s    public.mkt_subsidiaries;
BEGIN
  IF v_code !~ '^[0-9a-f]{32}$' THEN
    RETURN NULL;
  END IF;
  SELECT * INTO v_sh FROM public.mkt_lib_shares
   WHERE code = v_code AND stopped_at IS NULL AND (expires_at IS NULL OR expires_at > now());
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  IF v_sh.file_id IS NOT NULL THEN
    SELECT * INTO v_f FROM public.mkt_lib_files WHERE id = v_sh.file_id AND trashed_at IS NULL;
    IF NOT FOUND THEN RETURN NULL; END IF;
  END IF;
  SELECT * INTO v_d FROM public.mkt_lib_folders WHERE id = coalesce(v_sh.folder_id, v_f.folder_id);
  IF v_d.id IS NULL OR public.mkt_lib_way(v_d.id) IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT * INTO v_s FROM public.mkt_subsidiaries WHERE id = v_d.subsidiary_id;
  RETURN jsonb_build_object(
    'kind', CASE WHEN v_sh.file_id IS NOT NULL THEN 'file' ELSE 'folder' END,
    'name', CASE WHEN v_sh.file_id IS NOT NULL THEN v_f.name ELSE v_d.name END,
    'folder', v_d.name,
    -- What the page wears of the brand, never what Marketing wrote about it for itself.
    'sub', jsonb_build_object('name', v_s.name, 'code', v_s.code, 'emoji', v_s.emoji, 'dot', v_s.dot,
                              'client', v_s.company_id IS NULL, 'profile', public.mkt_sub_wears(v_s.profile) - ARRAY['vision', 'mission', 'book', 'cover', 'logo_was', 'cover_was']),
    'download', v_sh.download,
    'expires', v_sh.expires_at,
    'files', coalesce((
      WITH RECURSIVE down AS (
        SELECT v_d.id AS id, '' AS said, 0 AS n
        UNION ALL
        SELECT d.id, CASE WHEN down.n = 0 THEN d.name ELSE down.said || ' / ' || d.name END, down.n + 1
          FROM down JOIN public.mkt_lib_folders d ON d.parent_id = down.id AND d.trashed_at IS NULL
         WHERE v_sh.folder_id IS NOT NULL)
      SELECT jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'size', f.size, 'mime', f.mime, 'at', f.created_at, 'in', down.said, 'url', f.url,
                                          'pic', f.preview IS NOT NULL,
                                          'ext', upper(coalesce(substring(f.path from '\.([A-Za-z0-9]{1,8})$'), '')))
                       ORDER BY down.said, f.created_at DESC, f.id)
        FROM down JOIN public.mkt_lib_files f ON f.folder_id = down.id
       WHERE f.trashed_at IS NULL AND (v_sh.file_id IS NULL OR f.id = v_sh.file_id)), '[]'::jsonb));
END
$fn$;

SELECT pg_temp.swap_check('public.mkt_lib_shared_file(text, uuid)',
  'jsonb_build_object(''path'', f.path, ''name'', f.name,', 'jsonb_build_object(''path'', f.path, ''preview'', f.preview, ''name'', f.name,');
SELECT pg_temp.swap_check('public.mkt_lib_shared_file(text, uuid)', 'AND (sh.file_id = f.id OR sh.folder_id = d.id);',
  'AND f.path IS NOT NULL AND CASE WHEN sh.file_id IS NOT NULL THEN sh.file_id = f.id AND public.mkt_lib_way(d.id) IS NOT NULL
                                          ELSE sh.folder_id = ANY (public.mkt_lib_way(d.id)) END;');

-- ── 6. Who may call what ────────────────────────────────────────────────────────────────────────────────────────────

REVOKE ALL ON FUNCTION public.mkt_lib_way(uuid), public.mkt_lib_live(), public.mkt_lib_uses(uuid[]), public.mkt_lib_rows(uuid[], boolean),
  public.mkt_sub_hues(), public.mkt_sub_hue(), public.mkt_sub_empty(uuid), public.mkt_sub_wears(jsonb), public.mkt_lib_companies(uuid), public.mkt_lib_usual_set(),
  public.mkt_lib_put(uuid, jsonb, integer), public.mkt_lib_for_work(uuid, jsonb, text), public.mkt_lib_sweep(text[]), public.mkt_lib_wipe(uuid[], uuid[]),
  public.mkt_lib_purge() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_lib_way(uuid), public.mkt_lib_live(), public.mkt_lib_uses(uuid[]), public.mkt_lib_rows(uuid[], boolean),
  public.mkt_sub_hues(), public.mkt_sub_hue(), public.mkt_sub_empty(uuid), public.mkt_sub_wears(jsonb), public.mkt_lib_companies(uuid), public.mkt_lib_usual_set(),
  public.mkt_lib_put(uuid, jsonb, integer), public.mkt_lib_for_work(uuid, jsonb, text), public.mkt_lib_sweep(text[]), public.mkt_lib_wipe(uuid[], uuid[]),
  public.mkt_lib_purge() TO service_role;

REVOKE ALL ON FUNCTION public.mkt_lib_tree(), public.mkt_lib_list(jsonb), public.mkt_lib_folder_new(uuid, uuid, text), public.mkt_lib_usual(uuid),
  public.mkt_lib_unmake(uuid[]), public.mkt_lib_files_new(uuid, jsonb), public.mkt_lib_edit(uuid, jsonb, jsonb), public.mkt_lib_ai_read(uuid, jsonb),
  public.mkt_lib_put_in(jsonb), public.mkt_lib_gone(uuid[]), public.mkt_lib_back(uuid[]), public.mkt_sub_brand(uuid, jsonb, jsonb),
  public.mkt_sub_drop(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_lib_tree(), public.mkt_lib_list(jsonb), public.mkt_lib_folder_new(uuid, uuid, text), public.mkt_lib_usual(uuid),
  public.mkt_lib_unmake(uuid[]), public.mkt_lib_files_new(uuid, jsonb), public.mkt_lib_edit(uuid, jsonb, jsonb), public.mkt_lib_ai_read(uuid, jsonb),
  public.mkt_lib_put_in(jsonb), public.mkt_lib_gone(uuid[]), public.mkt_lib_back(uuid[]), public.mkt_sub_brand(uuid, jsonb, jsonb),
  public.mkt_sub_drop(uuid, boolean) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
