-- 20261227060000_marketing_minutes_v3.sql
-- 2026-12-27 — Marketing View v2, Minutes and Builder › Minutes (docs/design_handoff_marketing_view_v2/notes/09-minutes.md).
--
-- Loo, 26 Dec 2026: minutes stand on their own, linked to no task, to one or to many; they are written on a page of their own from a
-- template, are done once what has to be filled in is, are signed by whoever wrote them and approved by the PIC on a link.
--
--   mkt_minutes         project_id may be empty: one with a project is that project's intake, written on its page as before.
--                       held_on, written_by, people: the day, who writes, who was there. touched: the count at which each part last
--                       changed, so that two people on two parts never stop each other. link_code, sent_at, pic_name, pic_wa, pic_reply:
--                       the PIC's own link of minutes that stand alone (/t/<code>). deleted_at: gone, for an hour with a way back
--   mkt_minutes_links   minutes to tasks, each once; `item`: the action item the task was made from. What was linked is carried over
--   templates, versions icon, people (who is always there)
--
-- A template's sections stay the kinds of `fields`; `ask` says which of the page's ten a section is (Discussion, Decisions, Action
-- items: a Table; Location: a Short text; Photo and File: the new kind File), `pre` what is already written in a text. The project, the
-- attendees, the title and the rules the page does not show stay in the data: a product project's intake still asks them.
--
--   mkt_minutes_whole(key)            one minutes, by its ID (MIN-2612-005) or database id
--   mkt_minutes_write(id, rev, patch) kept as typed: made at the first change under the id the browser gave it, then only what changed.
--                                     Refused (PT409) only when that very part changed since it was read; `open` says a finished one is
--                                     being changed: whoever signed it, and the PIC, sign again
--   mkt_minutes_finish(id, rev, pic)  Done: everything required is there, whoever presses it signs, the PIC gets their link — a new one
--                                     whenever the PIC is somebody else, or on another number
--   mkt_minutes_unsend(id)            their link stopped: it opens nothing any more
--   mkt_minutes_link(…)               a task linked, or let go
--   mkt_minutes_task(…)               an action item made a task in one step: New Task's own write, linked
--   mkt_minutes_remove / _restore     deleted, and put back within the hour
--   mkt_minutes_form_save(…)          a template saved — and with p_publish what new minutes start from — on the count it was read at; made
--                                     under the id its browser calls it by; the same save asked again (p_key) is done once
--   mkt_minutes_form_copy(id, new)    a copy of one, with everything it holds
--   mkt_pic_minutes(code)             the PIC's page, by their code alone; mkt_pic_minutes_answer: their approval, or what to change
--
-- Every function that was there starts from PRODUCTION's body (read 2026-12-27, md5(prosrc)), one statement swapped
-- (pg_temp.swap_check — production's own statement, whitespace-blind, exactly once):
--   mkt_minutes_check      19e03cf8   mkt_minutes_value      d9ce127d   mkt_minutes_publish    49a59038
--   mkt_minutes_discard    b90e7bed   mkt_minutes_duplicate  bfec14f1   mkt_minutes_templates  8fc85080
--   mkt_minutes_picker     bef17bc5   mkt_minutes_fill       e3192850   mkt_minutes_sign       6fbf4d66
--   mkt_minutes_send       82cda4e9   mkt_campaign_link      425cad08   mkt_pic_stage_file     be92e957
--   mkt_minutes_delete     7a9b6a38
--   mkt_new_task           6fbbe7a7   (20261227100000)
--   mkt_campaign_whole     cae91de6   mkt_pic_may_read       630dbe1a   (20261227090000)
--   mkt_lib_unfiled        0d75d145   mkt_lib_uses           f4a7e774   (20261227110000)
--   mkt_talk_doc           c397fede   mkt_talk_counts        f8d60f49   (20261227040000)
--   mkt_calendar           73527e8e   (20261227055000)
-- Made again whole, most of it being new: mkt_minutes_list (bbf5e288). Its rows keep every key they had.
-- Apply after 20261227040000 (Comments), 20261227055000 (the Calendar), 20261227090000 (the Library), 20261227110000 (Product) and
-- 20261227100000 (Billing); none of them again after it. Safe to run twice. PGlite: tests/member-sql/validate-marketing-minutes-v3.mjs.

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

ALTER TABLE public.mkt_minutes ALTER COLUMN project_id DROP NOT NULL;
ALTER TABLE public.mkt_minutes ADD COLUMN IF NOT EXISTS held_on date;
ALTER TABLE public.mkt_minutes ADD COLUMN IF NOT EXISTS written_by uuid REFERENCES public.hr_staff_costs(id) ON DELETE SET NULL;
ALTER TABLE public.mkt_minutes ADD COLUMN IF NOT EXISTS people jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(people) = 'array');
ALTER TABLE public.mkt_minutes ADD COLUMN IF NOT EXISTS touched jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(touched) = 'object');
ALTER TABLE public.mkt_minutes ADD COLUMN IF NOT EXISTS link_code text UNIQUE CHECK (link_code ~ '^[0-9a-f]{32}$');
ALTER TABLE public.mkt_minutes ADD COLUMN IF NOT EXISTS sent_at timestamptz;
ALTER TABLE public.mkt_minutes ADD COLUMN IF NOT EXISTS pic_name text CHECK (length(pic_name) <= 80);
ALTER TABLE public.mkt_minutes ADD COLUMN IF NOT EXISTS pic_wa text CHECK (length(pic_wa) <= 40);
ALTER TABLE public.mkt_minutes ADD COLUMN IF NOT EXISTS pic_reply jsonb CHECK (jsonb_typeof(pic_reply) = 'object');
ALTER TABLE public.mkt_minutes ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
ALTER TABLE public.mkt_minutes ADD COLUMN IF NOT EXISTS deleted_by uuid REFERENCES public.users(id);
-- Intake minutes are a project's and are called something; those that stand alone may still be called nothing.
ALTER TABLE public.mkt_minutes DROP CONSTRAINT IF EXISTS mkt_minutes_title_check;
ALTER TABLE public.mkt_minutes ADD CONSTRAINT mkt_minutes_title_check CHECK (length(title) <= 100 AND (NOT intake OR length(btrim(title)) >= 1));
ALTER TABLE public.mkt_minutes DROP CONSTRAINT IF EXISTS mkt_minutes_intake_check;
ALTER TABLE public.mkt_minutes ADD CONSTRAINT mkt_minutes_intake_check CHECK (NOT intake OR project_id IS NOT NULL);
COMMENT ON COLUMN public.mkt_minutes.project_id IS 'The project whose intake they are, written on its page; none for minutes that stand on their own (2026-12-27): mkt_minutes_links says what those are linked to.';
COMMENT ON COLUMN public.mkt_minutes.touched IS 'The count (rev) at which each part last changed: title, on, writer, people, and v:<a section''s name>.';
COMMENT ON COLUMN public.mkt_minutes.signed IS 'Intake: each attendee''s, by their People record. Minutes that stand alone: { by: { name, staff, at }, pic: { name, at } }.';

CREATE TABLE IF NOT EXISTS public.mkt_minutes_links (
  minutes_id uuid NOT NULL REFERENCES public.mkt_minutes(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.mkt_projects(id) ON DELETE CASCADE,
  item       text CHECK (item ~ '^[A-Za-z0-9_-]{1,24}$'),
  created_by uuid REFERENCES public.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  seq        bigint GENERATED ALWAYS AS IDENTITY,
  PRIMARY KEY (minutes_id, project_id)
);
CREATE INDEX IF NOT EXISTS mkt_minutes_links_project ON public.mkt_minutes_links (project_id);
COMMENT ON TABLE public.mkt_minutes_links IS 'Meeting minutes linked to tasks, each once (2026-12-27).';
COMMENT ON COLUMN public.mkt_minutes_links.item IS 'The action item (its line''s own key) the task was made from.';
ALTER TABLE public.mkt_minutes_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mkt_minutes_links FROM PUBLIC, anon, authenticated;
SELECT public.audit_register('mkt_minutes_links', 'Marketing minutes links', 'Marketing', '{marketing}', 'all', p_keys => '{minutes_id,project_id}', p_labels => '{minutes_id}');
-- Who named them, dated them, finished, opened or deleted them is on record; what is written in them is not copied at every word.
SELECT public.audit_register('mkt_minutes', 'Marketing meeting minutes', 'Marketing', '{marketing}', 'all', p_keys => '{id}', p_labels => '{title}',
  p_ignore => '{rev,updated_at,updated_by,vals,touched}', p_omit => '{vals,touched,notes,link_code}', p_diff => true);

-- What is linked today is carried over; a project's own minutes are linked to it from the day they are made.
INSERT INTO public.mkt_minutes_links (minutes_id, project_id, created_by, created_at)
SELECT m.id, m.project_id, m.created_by, m.created_at FROM public.mkt_minutes m WHERE m.project_id IS NOT NULL ORDER BY m.created_at, m.id
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.mkt_minutes_own_link()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  INSERT INTO public.mkt_minutes_links (minutes_id, project_id, created_by) VALUES (NEW.id, NEW.project_id, NEW.created_by) ON CONFLICT DO NOTHING;
  RETURN NULL;
END
$fn$;
CREATE OR REPLACE TRIGGER mkt_minutes_own_link AFTER INSERT ON public.mkt_minutes FOR EACH ROW WHEN (NEW.project_id IS NOT NULL) EXECUTE FUNCTION public.mkt_minutes_own_link();

ALTER TABLE public.mkt_minutes_templates ADD COLUMN IF NOT EXISTS icon text CHECK (icon ~ '^[a-z]{2,16}$');
ALTER TABLE public.mkt_minutes_templates ADD COLUMN IF NOT EXISTS people jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(people) = 'array');
ALTER TABLE public.mkt_minutes_versions ADD COLUMN IF NOT EXISTS icon text CHECK (icon ~ '^[a-z]{2,16}$');
ALTER TABLE public.mkt_minutes_versions ADD COLUMN IF NOT EXISTS people jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(people) = 'array');
COMMENT ON COLUMN public.mkt_minutes_templates.icon IS 'Its sign, by name (2026-12-27); none: its name tells.';
COMMENT ON COLUMN public.mkt_minutes_templates.people IS 'Who is always there, by their People record (2026-12-27).';
ALTER TABLE public.mkt_minutes_templates ADD COLUMN IF NOT EXISTS last_save jsonb;
COMMENT ON COLUMN public.mkt_minutes_templates.last_save IS 'The Builder''s last save of it (2026-12-27): {key — that save''s own, rev — the draft count it left}. The same save asked again is answered, not done again.';

-- ── The files of a Photo or a File section: sent under minutes/, filed once minutes name them ───────────────────────

DROP POLICY IF EXISTS mkt_minutes_files_upload ON public.file_objects;
CREATE POLICY mkt_minutes_files_upload ON public.file_objects FOR INSERT TO authenticated
  WITH CHECK ((bucket_id = 'marketing'::text) AND ((storage.foldername(name))[1] = 'minutes'::text)
    AND (SELECT public.has_any_action(ARRAY['marketing.create'::text, 'marketing.edit'::text])));

-- Do any minutes name this file — or the small picture beside one of theirs?
CREATE OR REPLACE FUNCTION public.mkt_minutes_hold(p_path text)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN EXISTS (SELECT 1 FROM public.mkt_minutes m WHERE jsonb_path_exists(m.vals, '$.*[*] ? (@.path == $p || @.look == $p)', jsonb_build_object('p', p_path)));
END
$fn$;

SELECT pg_temp.swap_check('public.mkt_lib_unfiled(text)',
$q$NOT EXISTS (SELECT 1 FROM public.mkt_campaign_files cf WHERE$q$,
$q$NOT public.mkt_minutes_hold(p_name)
     AND NOT EXISTS (SELECT 1 FROM public.mkt_campaign_files cf WHERE$q$);

-- A Library file minutes hold is in use, as one on a task is — where the Library already asks (20261227090000). Each minutes' files are
-- read once, not once a file: a folder of 200 asks this whenever it opens.
DO $do$
BEGIN
  IF to_regprocedure('public.mkt_lib_uses(uuid[])') IS NOT NULL THEN
    PERFORM pg_temp.swap_check('public.mkt_lib_uses(uuid[])'::regprocedure,
$q$WHERE k.lib_file_id = ANY (p_ids);$q$,
$q$WHERE k.lib_file_id = ANY (p_ids)
  UNION ALL
  SELECT DISTINCT l.id, m.id, m.code, coalesce(nullif(btrim(m.title), ''), 'Minutes'), m.status <> 'completed'
    FROM public.mkt_minutes m
   CROSS JOIN LATERAL jsonb_path_query(m.vals, '$.*[*].path') x(p)
    JOIN public.mkt_lib_files l ON l.path = x.p #>> '{}' AND l.id = ANY (p_ids)
   WHERE m.deleted_at IS NULL;$q$);
  END IF;
  -- The Calendar (20261227055000) shows the day a meeting was held and the days its minutes set — each day once — to whoever writes them
  -- and whoever was there.
  IF to_regprocedure('public.mkt_calendar(date,date)') IS NOT NULL THEN
    PERFORM pg_temp.swap_check('public.mkt_calendar(date,date)'::regprocedure,
$q$SELECT s.id::text FROM public.hr_staff_costs s WHERE s.user_id = m.created_by AND s.status = 'active'$q$,
$q$SELECT s.id::text FROM public.hr_staff_costs s WHERE s.user_id = m.created_by AND s.status = 'active'
                   UNION ALL SELECT m.written_by::text WHERE m.written_by IS NOT NULL
                   UNION ALL SELECT e.x FROM jsonb_array_elements_text(m.people) e(x)$q$);
    PERFORM pg_temp.swap_check('public.mkt_calendar(date,date)'::regprocedure,
$q$SELECT jsonb_agg(jsonb_build_object('name', f.v ->> 'name', 'day', m.vals ->> (f.v ->> 'name')) ORDER BY f.n) AS dates
           FROM jsonb_array_elements(v.fields) WITH ORDINALITY f(v, n)
          WHERE f.v ->> 'type' = 'Date' AND m.vals ->> (f.v ->> 'name') ~ c_day
            AND m.vals ->> (f.v ->> 'name') BETWEEN p_from::text AND p_to::text) d
       WHERE p.deleted_at IS NULL AND d.dates IS NOT NULL$q$,
$q$SELECT jsonb_agg(jsonb_build_object('name', x.name, 'day', x.day) ORDER BY x.n) AS dates
           FROM (SELECT DISTINCT ON (y.day) y.name, y.day, y.n
                   FROM (SELECT 'Meeting' AS name, m.held_on::text AS day, 0::bigint AS n WHERE m.held_on IS NOT NULL
                         UNION ALL
                         SELECT f.v ->> 'name', m.vals ->> (f.v ->> 'name'), f.n FROM jsonb_array_elements(v.fields) WITH ORDINALITY f(v, n)
                          WHERE f.v ->> 'type' = 'Date' AND m.vals ->> (f.v ->> 'name') ~ c_day) y
                  WHERE y.day BETWEEN p_from::text AND p_to::text
                  ORDER BY y.day, y.n) x) d
       WHERE p.deleted_at IS NULL AND m.deleted_at IS NULL AND d.dates IS NOT NULL$q$);
  END IF;
  -- Comments (20261227040000) stand on minutes that are there; whoever writes them hears of one, else whoever made them.
  IF to_regprocedure('public.mkt_talk_doc(text)') IS NOT NULL THEN
    PERFORM pg_temp.swap_check('public.mkt_talk_doc(text)'::regprocedure,
$q$'code', m.code, 'name', m.title, 'staff', '[]'::jsonb, 'login', m.created_by)$q$,
$q$'code', m.code, 'name', coalesce(nullif(btrim(m.title), ''), 'Minutes'), 'staff', to_jsonb(array_remove(ARRAY[m.written_by], NULL)),
           'login', CASE WHEN m.written_by IS NULL THEN m.created_by END)$q$);
    PERFORM pg_temp.swap_check('public.mkt_talk_doc(text)'::regprocedure,
$q$WHERE p.deleted_at IS NULL AND (m.id = v_id$q$, $q$WHERE p.deleted_at IS NULL AND m.deleted_at IS NULL AND (m.id = v_id$q$);
  END IF;
  -- What is said on minutes that were deleted waits with them: nobody has it to read meanwhile.
  IF to_regprocedure('public.mkt_talk_counts()') IS NOT NULL THEN
    PERFORM pg_temp.swap_check('public.mkt_talk_counts()'::regprocedure,
$q$ON t.kind = 'minutes' AND m.id = t.doc_id$q$, $q$ON t.kind = 'minutes' AND m.id = t.doc_id AND m.deleted_at IS NULL$q$);
  END IF;
END
$do$;

-- ── A template's sections ───────────────────────────────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_minutes_check(jsonb, jsonb, boolean)',
$q$'Campaign period', 'Title'];$q$, $q$'Campaign period', 'Title', 'File'];$q$);
SELECT pg_temp.swap_check('public.mkt_minutes_check(jsonb, jsonb, boolean)',
$q$IF length(v_help) > 120 THEN$q$,
$q$IF length(v_f ->> 'pre') > (CASE WHEN v_type = 'Short text' THEN 200 ELSE 4000 END) THEN
      RAISE EXCEPTION '"%": what is already written is too long.', v_name USING ERRCODE = '22023';
    END IF;
    IF length(v_help) > 120 THEN$q$);
-- A starting line takes as much as the line of the minutes it becomes (mkt_minutes_value, below).
SELECT pg_temp.swap_check('public.mkt_minutes_check(jsonb, jsonb, boolean)',
$q$OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_row) c WHERE jsonb_typeof(c) <> 'string' OR length(c #>> '{}') > 500) THEN$q$,
$q$OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_row) c WHERE jsonb_typeof(c) <> 'string'
                        OR length(c #>> '{}') > (CASE WHEN v_f ->> 'ask' IN ('points', 'decide') THEN 4000 ELSE 500 END)) THEN$q$);
SELECT pg_temp.swap_check('public.mkt_minutes_check(jsonb, jsonb, boolean)',
$q$'staffCols', CASE WHEN v_type = 'Table' THEN coalesce(v_f ->> 'staffCols', '') = 'true' END)));$q$,
$q$'staffCols', CASE WHEN v_type = 'Table' THEN coalesce(v_f ->> 'staffCols', '') = 'true' END,
      -- Which of the page's sections it is (2026-12-27) — a Table's only with the columns that section has — and what is already
      -- written in it.
      'ask', CASE WHEN (v_type = 'Short text' AND v_f ->> 'ask' = 'place') OR (v_type = 'File' AND v_f ->> 'ask' IN ('photo', 'file'))
                    OR (v_type = 'Table' AND (SELECT string_agg(c ->> 'type', ',' ORDER BY n) FROM jsonb_array_elements(v_cols) WITH ORDINALITY x(c, n))
                          = CASE v_f ->> 'ask' WHEN 'points' THEN 'Text,Text' WHEN 'decide' THEN 'Text' WHEN 'action' THEN 'Text,Person,Date' END)
                  THEN v_f ->> 'ask' END,
      'pre', CASE WHEN v_type IN ('Short text', 'Long text') THEN nullif(v_f ->> 'pre', '') END)));$q$);

-- The keys of a list's lines, one a line, kept for good: a comment, or the task made of it, stands on the line and not on its place.
CREATE OR REPLACE FUNCTION public.mkt_minutes_ids(p_v jsonb)
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
BEGIN
  IF jsonb_typeof(p_v -> 'ids') IS DISTINCT FROM 'array' THEN
    RETURN NULL;
  END IF;
  IF jsonb_array_length(p_v -> 'ids') <> jsonb_array_length(p_v -> 'rows')
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_v -> 'ids') x WHERE coalesce(x #>> '{}', '') !~ '^[A-Za-z0-9_-]{1,24}$')
     OR (SELECT count(DISTINCT x) FROM jsonb_array_elements_text(p_v -> 'ids') x) <> jsonb_array_length(p_v -> 'ids') THEN
    RAISE EXCEPTION 'Each line has a key of its own.' USING ERRCODE = '22023';
  END IF;
  RETURN p_v -> 'ids';
END
$fn$;

SELECT pg_temp.swap_check('public.mkt_minutes_value(jsonb, jsonb)',
$q$OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_row) c WHERE jsonb_typeof(c) <> 'string' OR length(c #>> '{}') > 500) THEN$q$,
$q$OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_row) c WHERE jsonb_typeof(c) <> 'string'
                      OR length(c #>> '{}') > (CASE WHEN p_field ->> 'ask' IN ('points', 'decide') THEN 4000 ELSE 500 END)) THEN$q$);
SELECT pg_temp.swap_check('public.mkt_minutes_value(jsonb, jsonb)',
$q$jsonb_build_object('rows', p_v -> 'rows', 'xcols', v_xcols)$q$,
$q$jsonb_build_object('rows', p_v -> 'rows', 'xcols', v_xcols, 'ids', public.mkt_minutes_ids(p_v))$q$);
SELECT pg_temp.swap_check('public.mkt_minutes_value(jsonb, jsonb)',
$q$ELSIF v_type = 'Campaign period' THEN$q$,
$q$ELSIF v_type = 'File' THEN
    IF jsonb_typeof(p_v) IS DISTINCT FROM 'array' OR jsonb_array_length(p_v) > 30
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_v) x WHERE coalesce(x ->> 'path', '') !~ '^(minutes|library)/[0-9a-f-]{36}/[^/]+$') THEN
      RAISE EXCEPTION '"%": at most 30 files.', v_name USING ERRCODE = '22023';
    END IF;
    -- `look`: the small picture sent beside it, in its own folder.
    RETURN (SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('path', x ->> 'path', 'name', left(coalesce(nullif(btrim(x ->> 'name'), ''), 'File'), 200),
                               'size', CASE WHEN coalesce(x ->> 'size', '') ~ '^[0-9]{1,15}$' THEN (x ->> 'size')::bigint ELSE 0 END,
                               'mime', left(coalesce(x ->> 'mime', ''), 120),
                               'look', CASE WHEN x ->> 'look' ~ ('^' || split_part(x ->> 'path', '/', 1) || '/' || split_part(x ->> 'path', '/', 2) || '/[^/]+$')
                                             AND x ->> 'look' <> x ->> 'path' THEN x ->> 'look' END)) ORDER BY n)
              FROM jsonb_array_elements(p_v) WITH ORDINALITY u(x, n));
  ELSIF v_type = 'Campaign period' THEN$q$);

-- What of a template's fields stands on the page's top, and not among its sections: its title, the project, who was there, the
-- meeting's own day.
CREATE OR REPLACE FUNCTION public.mkt_minutes_on_top(p_field jsonb)
RETURNS boolean
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
BEGIN
  RETURN p_field ->> 'type' IN ('Title', 'Project link') OR (p_field ->> 'type' = 'People' AND coalesce((p_field -> 'lock') = 'true'::jsonb, false))
      OR (p_field ->> 'type' = 'Date' AND lower(btrim(p_field ->> 'name')) = 'meeting date');
END
$fn$;

-- ── The project's own minutes stay its page's: their writers know no others ─────────────────────────────────────────

SELECT pg_temp.swap_check(f::regprocedure, 'SELECT * INTO v_m FROM public.mkt_minutes WHERE id = p_minutes FOR UPDATE;',
                          'SELECT * INTO v_m FROM public.mkt_minutes WHERE id = p_minutes AND project_id IS NOT NULL FOR UPDATE;')
  FROM unnest(ARRAY['public.mkt_minutes_fill(uuid, integer, jsonb)', 'public.mkt_minutes_sign(uuid)', 'public.mkt_minutes_send(uuid, integer)']) f;

-- ── Helpers (nobody's to call) ──────────────────────────────────────────────────────────────────────────────────────

-- One line to whoever writes these minutes and whoever made them, as mkt_notify writes it: its address is the minutes' own ID.
CREATE OR REPLACE FUNCTION public.mkt_minutes_tell(p_minutes uuid, p_title text, p_body text, p_type text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  INSERT INTO public.app_notifications (user_id, kind, title, body, ref_kind, ref_id, data)
  SELECT u.id, 'marketing', left(p_title, 200), left(coalesce(p_body, ''), 400), 'mkt_project', m.code, jsonb_build_object('type', p_type, 'track', m.code, 'on', 'minutes')
    FROM public.mkt_minutes m
    JOIN public.users u ON u.is_active AND (u.id = m.created_by OR u.id = (SELECT h.user_id FROM public.hr_staff_costs h WHERE h.id = m.written_by))
   WHERE m.id = p_minutes AND u.id IS DISTINCT FROM auth.uid();
END
$fn$;

-- A file of minutes the PIC sees, by its key: only on their own link, only once the minutes are done with.
CREATE OR REPLACE FUNCTION public.mkt_pic_minutes_file(p_code text, p_key text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN (SELECT x.v
            FROM public.mkt_minutes m
            JOIN public.mkt_minutes_versions t ON t.template_id = m.template_id AND t.version = m.template_version
            CROSS JOIN LATERAL jsonb_array_elements(t.fields) f(v)
            CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(m.vals -> (f.v ->> 'name')) = 'array' THEN m.vals -> (f.v ->> 'name') ELSE '[]'::jsonb END) x(v)
           WHERE m.link_code = p_code AND NOT m.intake AND m.deleted_at IS NULL AND m.status <> 'draft'
             AND f.v ->> 'type' = 'File' AND coalesce((f.v -> 'pic') = 'true'::jsonb, false) AND split_part(x.v ->> 'path', '/', 2) = p_key
           LIMIT 1);
END
$fn$;

SELECT pg_temp.swap_check('public.mkt_pic_stage_file(text, text)',
$q$IF NOT FOUND THEN
    RETURN NULL;
  END IF;$q$,
$q$IF NOT FOUND THEN
    RETURN public.mkt_pic_minutes_file(v_code, p_key);  -- minutes have a link of their own (2026-12-27)
  END IF;$q$);
SELECT pg_temp.swap_check('public.mkt_pic_may_read(text)',
$q$IF coalesce(p_name, '') !~$q$,
$q$IF p_name ~ '^(minutes|library)/[0-9a-f-]{36}/[^/]+$' THEN
    RETURN coalesce((public.mkt_pic_stage_file(v_code, split_part(p_name, '/', 2)) ->> 'path') = p_name, false);
  END IF;
  IF coalesce(p_name, '') !~$q$);

-- ── Read ────────────────────────────────────────────────────────────────────────────────────────────────────────────

-- One minutes, whole: what is written, what it was started from, the tasks and the campaigns it is linked to, the PIC's link and
-- answer. A project's own minutes too: their page is the project's. NULL: none, or deleted.
CREATE OR REPLACE FUNCTION public.mkt_minutes_whole(p_key text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_key  text := lower(btrim(coalesce(p_key, '')));
  v_m    public.mkt_minutes;
  v_mine boolean;
  v_may  boolean;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  SELECT * INTO v_m FROM public.mkt_minutes m WHERE (m.id::text = v_key OR m.code = upper(v_key)) AND m.deleted_at IS NULL;
  IF NOT FOUND OR EXISTS (SELECT 1 FROM public.mkt_projects p WHERE p.id = v_m.project_id AND p.deleted_at IS NOT NULL) THEN
    RETURN NULL;
  END IF;
  v_mine := public.mkt_campaign_mine(v_m.created_by);
  v_may := coalesce(public.has_any_action(ARRAY['marketing.create', 'marketing.edit']), false);
  RETURN (
    SELECT jsonb_build_object(
      'id', v_m.id, 'code', v_m.code, 'intake', v_m.intake, 'project', v_m.project_id, 'title', v_m.title, 'on', v_m.held_on,
      'writer', v_m.written_by, 'people', v_m.people, 'status', v_m.status, 'rev', v_m.rev, 'vals', v_m.vals,
      'signed', CASE WHEN v_m.intake THEN '{}'::jsonb ELSE v_m.signed END,
      'today', (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date, 'madeAt', v_m.created_at, 'updatedAt', v_m.updated_at,
      'updatedBy', (SELECT coalesce(public.mkt_staff_name(h.id), nullif(btrim(u.name), '')) FROM public.users u LEFT JOIN public.hr_staff_costs h ON h.user_id = u.id AND h.status = 'active'
                     WHERE u.id = v_m.updated_by ORDER BY h.created_at, h.id LIMIT 1),
      'mine', v_mine,
      'template', jsonb_build_object('id', t.id, 'version', v.version, 'name', coalesce(v.name, t.name), 'icon', coalesce(v.icon, t.icon), 'fields', v.fields, 'rules', v.rules),
      'pic', jsonb_build_object('name', v_m.pic_name, 'wa', v_m.pic_wa, 'sentAt', v_m.sent_at, 'reply', v_m.pic_reply,
                                -- Named so that the AI connector takes it out (lib/mcp/hide.ts).
                                'linkCode', CASE WHEN v_may AND v_m.status <> 'draft' THEN v_m.link_code END),
      -- Whom the PIC would be: a linked task's own, else its company's, else a linked campaign's company's.
      'picFor', (SELECT jsonb_build_object('name', x.n, 'wa', x.w)
                   FROM (SELECT p.pic_name AS n, p.pic_whatsapp AS w, 1 AS r, k.seq FROM public.mkt_minutes_links k JOIN public.mkt_projects p ON p.id = k.project_id AND p.deleted_at IS NULL
                          WHERE k.minutes_id = v_m.id
                         UNION ALL
                         SELECT s.pic_name, s.pic_whatsapp, 2, k.seq FROM public.mkt_minutes_links k JOIN public.mkt_projects p ON p.id = k.project_id AND p.deleted_at IS NULL
                                                                       JOIN public.mkt_subsidiaries s ON s.id = p.subsidiary_id
                          WHERE k.minutes_id = v_m.id
                         UNION ALL
                         SELECT s.pic_name, s.pic_whatsapp, 3, k.seq FROM public.mkt_campaign_links k JOIN public.mkt_campaigns c ON c.id = k.campaign_id AND c.deleted_at IS NULL
                                                                       JOIN public.mkt_subsidiaries s ON s.id = c.subsidiary_id
                          WHERE k.minutes_id = v_m.id) x
                  WHERE nullif(btrim(x.n), '') IS NOT NULL ORDER BY x.r, x.seq LIMIT 1),
      'links', coalesce((SELECT jsonb_agg(jsonb_build_object('id', p.id, 'trackId', p.track_id, 'title', p.title, 'sub', p.subsidiary_id, 'item', k.item) ORDER BY k.seq)
                           FROM public.mkt_minutes_links k JOIN public.mkt_projects p ON p.id = k.project_id AND p.deleted_at IS NULL WHERE k.minutes_id = v_m.id), '[]'::jsonb),
      'campaigns', coalesce((SELECT jsonb_agg(jsonb_build_object('id', c.id, 'code', c.code, 'name', c.name, 'sub', c.subsidiary_id) ORDER BY k.seq)
                               FROM public.mkt_campaign_links k JOIN public.mkt_campaigns c ON c.id = k.campaign_id AND c.deleted_at IS NULL WHERE k.minutes_id = v_m.id), '[]'::jsonb),
      -- Everybody named in them by their People record, on the team or gone since.
      'names', coalesce((SELECT jsonb_object_agg(s.id, public.mkt_staff_name(s.id)) FROM public.hr_staff_costs s
                          WHERE s.id::text IN (SELECT x FROM jsonb_array_elements_text(v_m.people) x UNION SELECT v_m.written_by::text
                                               UNION SELECT j #>> '{}' FROM jsonb_path_query(v_m.vals, 'strict $.** ? (@.type() == "string")') j)), '{}'::jsonb))
      FROM public.mkt_minutes_versions v JOIN public.mkt_minutes_templates t ON t.id = v.template_id
     WHERE v.template_id = v_m.template_id AND v.version = v_m.template_version);
END
$fn$;

-- Every minutes, for the lists. As it was (20261220120000), and now also those that stand on their own: their day, who writes them,
-- who was there, what they are linked to; and of each what was decided and who does what, for the window beside the pointer.
CREATE OR REPLACE FUNCTION public.mkt_minutes_list()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  -- A staff id among the answers: never shown or searched as it is, only as its person's name.
  c_uuid CONSTANT text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  v_rows   jsonb;
  v_people jsonb;
  v_boss   boolean;
  v_may    boolean;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  v_boss := coalesce(public.has_any_action(ARRAY['marketing.manage']), false);
  v_may := coalesce(public.has_any_action(ARRAY['marketing.create', 'marketing.edit']), false);

  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'id', m.id, 'code', m.code, 'title', m.title, 'status', m.status, 'intake', m.intake,
           -- Who writes them; of a project's own, who made them: their name on Marketing's lists, else their account's.
           'writer', m.written_by,
           'by', coalesce((SELECT coalesce(nullif(btrim(h.first_name), ''), split_part(btrim(h.employee_name), ' ', 1)) FROM public.hr_staff_costs h WHERE h.id = m.written_by),
                          (SELECT coalesce(nullif(btrim(h.first_name), ''), split_part(btrim(h.employee_name), ' ', 1), nullif(btrim(u.name), ''))
                             FROM public.users u LEFT JOIN public.hr_staff_costs h ON h.user_id = u.id AND h.status = 'active'
                            WHERE u.id = m.created_by ORDER BY h.created_at, h.id LIMIT 1)),
           'mine', v_boss OR (v_may AND m.created_by IS NOT DISTINCT FROM auth.uid()),
           'madeAt', m.created_at, 'updatedAt', m.updated_at, 'doneAt', m.completed_at, 'made', (m.created_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date,
           'project', p.id, 'trackId', p.track_id, 'kind', p.kind, 'projectTitle', p.title, 'projectStatus', p.status, 'sub', p.subsidiary_id,
           'links', k.links,
           -- The meeting's day; of a project's own, the Date field that says so, else the first — as written, read by the page.
           'day', coalesce(m.held_on::text, (SELECT m.vals ->> (f.v ->> 'name') FROM jsonb_array_elements(v.fields) WITH ORDINALITY f(v, n)
                    WHERE f.v ->> 'type' = 'Date' AND coalesce(m.vals ->> (f.v ->> 'name'), '') <> '' AND m.intake
                    ORDER BY (f.v ->> 'name') ~* 'meeting' DESC, f.n LIMIT 1)),
           -- Who attended; of a project's own, the template's (locked) People field, else its first.
           'attendees', CASE WHEN m.intake THEN (SELECT CASE WHEN jsonb_typeof(m.vals -> (f.v ->> 'name')) = 'array' THEN m.vals -> (f.v ->> 'name') ELSE '[]'::jsonb END
                           FROM jsonb_array_elements(v.fields) WITH ORDINALITY f(v, n)
                          WHERE f.v ->> 'type' = 'People'
                          ORDER BY coalesce(f.v -> 'lock' = 'true'::jsonb, false) DESC, f.n LIMIT 1) ELSE m.people END,
           'who', w.who || m.people || coalesce(to_jsonb(array_remove(ARRAY[m.written_by::text], NULL)), '[]'::jsonb),
           'reply', m.pic_reply ->> 'decision',
           'decided', (SELECT coalesce(jsonb_agg(x.c ORDER BY x.fn, x.rn), '[]'::jsonb)
                         FROM (SELECT left(r.v ->> 0, 300) AS c, f.n AS fn, r.n AS rn
                                 FROM jsonb_array_elements(v.fields) WITH ORDINALITY f(v, n)
                                CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(m.vals -> (f.v ->> 'name') -> 'rows') = 'array' THEN m.vals -> (f.v ->> 'name') -> 'rows' ELSE '[]'::jsonb END)
                                      WITH ORDINALITY r(v, n)
                                WHERE f.v ->> 'ask' = 'decide' AND btrim(coalesce(r.v ->> 0, '')) <> '' ORDER BY f.n, r.n LIMIT 3) x),
           'acts', (SELECT coalesce(jsonb_agg(x.c ORDER BY x.fn, x.rn), '[]'::jsonb)
                      FROM (SELECT jsonb_build_array(left(r.v ->> 0, 300), r.v ->> 1, r.v ->> 2) AS c, f.n AS fn, r.n AS rn
                              FROM jsonb_array_elements(v.fields) WITH ORDINALITY f(v, n)
                             CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(m.vals -> (f.v ->> 'name') -> 'rows') = 'array' THEN m.vals -> (f.v ->> 'name') -> 'rows' ELSE '[]'::jsonb END)
                                   WITH ORDINALITY r(v, n)
                             WHERE f.v ->> 'ask' = 'action' AND btrim(coalesce(r.v ->> 0, '')) <> '' ORDER BY f.n, r.n LIMIT 4) x),
           'text', left(concat_ws(' ', w.words, nullif(m.notes, '')), 8000))
           ORDER BY m.created_at DESC, m.id), '[]'::jsonb)
    INTO v_rows
    FROM public.mkt_minutes m
    LEFT JOIN public.mkt_projects p ON p.id = m.project_id
    JOIN public.mkt_minutes_versions v ON v.template_id = m.template_id AND v.version = m.template_version
    CROSS JOIN LATERAL (
      SELECT string_agg(x.t, ' ') FILTER (WHERE x.t !~* c_uuid AND x.t !~ '^(minutes|library)/') AS words,
             coalesce(jsonb_agg(DISTINCT x.t) FILTER (WHERE x.t ~* c_uuid), '[]'::jsonb) AS who
        FROM (SELECT j #>> '{}' AS t FROM jsonb_path_query(m.vals, 'strict $.** ? (@.type() == "string" || @.type() == "number")') j) x
       WHERE btrim(x.t) <> '') w
    CROSS JOIN LATERAL (
      SELECT coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'trackId', l.track_id, 'title', l.title, 'sub', l.subsidiary_id) ORDER BY x.seq), '[]'::jsonb) AS links
        FROM public.mkt_minutes_links x JOIN public.mkt_projects l ON l.id = x.project_id AND l.deleted_at IS NULL WHERE x.minutes_id = m.id) k
   WHERE m.deleted_at IS NULL AND p.deleted_at IS NULL;

  -- The names once, however many minutes name a person.
  SELECT coalesce(jsonb_object_agg(s.id, coalesce(nullif(btrim(s.first_name), ''), split_part(btrim(s.employee_name), ' ', 1))), '{}'::jsonb)
    INTO v_people
    FROM public.hr_staff_costs s
   WHERE s.id::text IN (SELECT e.x FROM jsonb_array_elements(v_rows) r, jsonb_array_elements_text(r -> 'who') e(x));

  RETURN jsonb_build_object('rows', v_rows, 'people', v_people,
    'subs', coalesce((SELECT jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'emoji', s.emoji) ORDER BY s.name)
                        FROM public.mkt_subsidiaries s
                       WHERE s.id::text IN (SELECT r ->> 'sub' FROM jsonb_array_elements(v_rows) r
                                            UNION SELECT l ->> 'sub' FROM jsonb_array_elements(v_rows) r, jsonb_array_elements(r -> 'links') l)), '[]'::jsonb));
END
$fn$;

-- ── Written ─────────────────────────────────────────────────────────────────────────────────────────────────────────

-- To a task, or let go of it; said on the task's trail. Pressed twice, it is there once.
CREATE OR REPLACE FUNCTION public.mkt_minutes_link(p_minutes uuid, p_project uuid, p_on boolean)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_m   public.mkt_minutes;
  v_did integer;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.create', 'marketing.edit'], 'Linking minutes is not open to your account.');
  SELECT * INTO v_m FROM public.mkt_minutes WHERE id = p_minutes FOR UPDATE;
  IF NOT FOUND OR v_m.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Those minutes are not there any more.' USING ERRCODE = 'P0002';
  END IF;
  IF coalesce(p_on, false) THEN
    IF NOT EXISTS (SELECT 1 FROM public.mkt_projects p WHERE p.id = p_project AND p.deleted_at IS NULL) THEN
      RAISE EXCEPTION 'That task is not there any more.' USING ERRCODE = 'P0002';
    END IF;
    IF (SELECT count(*) FROM public.mkt_minutes_links l WHERE l.minutes_id = v_m.id) >= 100 THEN
      RAISE EXCEPTION 'At most 100 tasks.' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.mkt_minutes_links (minutes_id, project_id, created_by) VALUES (v_m.id, p_project, auth.uid()) ON CONFLICT DO NOTHING;
  ELSE
    IF v_m.project_id = p_project THEN
      RAISE EXCEPTION 'The task starts from these minutes: they stay with it.' USING ERRCODE = '22023';
    END IF;
    DELETE FROM public.mkt_minutes_links l WHERE l.minutes_id = v_m.id AND l.project_id = p_project;
  END IF;
  GET DIAGNOSTICS v_did = ROW_COUNT;
  IF v_did > 0 THEN
    PERFORM public.mkt_log(p_project, CASE WHEN p_on THEN 'minutes linked' ELSE 'minutes unlinked' END,
              p_data => jsonb_build_object('minutes', v_m.id, 'code', v_m.code, 'title', coalesce(nullif(btrim(v_m.title), ''), 'Minutes')));
  END IF;
  RETURN jsonb_build_object('id', v_m.id, 'code', v_m.code, 'on', coalesce(p_on, false));
END
$fn$;

-- Who approves them, as it is kept: a name, and a number their link can go to.
CREATE OR REPLACE FUNCTION public.mkt_minutes_pic(p_pic jsonb)
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
DECLARE
  v_name text := btrim(regexp_replace(coalesce(p_pic ->> 'name', ''), '\s+', ' ', 'g'));
  v_wa   text := btrim(coalesce(p_pic ->> 'wa', ''));
BEGIN
  IF length(v_name) NOT BETWEEN 1 AND 80 THEN
    RAISE EXCEPTION 'Name the PIC who approves them.' USING ERRCODE = '22023';
  END IF;
  IF length(v_wa) > 40 OR v_wa !~ '^[+0-9 ()-]+$' OR length(regexp_replace(v_wa, '[^0-9]', '', 'g')) < 8 THEN
    RAISE EXCEPTION 'Add the PIC''s WhatsApp: the link goes there.' USING ERRCODE = '22023';
  END IF;
  RETURN jsonb_build_object('name', v_name, 'wa', v_wa);
END
$fn$;
-- Somebody else than the minutes name, or the same on another number: what went to the one before opens nothing any more.
CREATE OR REPLACE FUNCTION public.mkt_minutes_other_pic(p_minutes public.mkt_minutes, p_pic jsonb)
RETURNS boolean
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
BEGIN
  RETURN lower(p_pic ->> 'name') IS DISTINCT FROM lower(btrim(p_minutes.pic_name)) OR public.mkt_wa_key(p_pic ->> 'wa') IS DISTINCT FROM public.mkt_wa_key(p_minutes.pic_wa);
END
$fn$;

-- Kept as typed. The first change makes them, under the id the browser gave (p_rev null; `template`, `version`, and `tasks`, `campaign`
-- to link): sent again after its answer was lost on the way, they are there once. After that only what changed, on the count it was
-- read at: title, on, writer, people, pic { name, wa }, vals { a section's name: what is in it }. Finished ones take a change only with
-- `open`: somebody pressed Edit.
CREATE OR REPLACE FUNCTION public.mkt_minutes_write(p_id uuid, p_rev integer, p_patch jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_patch  jsonb := coalesce(p_patch, '{}'::jsonb);
  v_today  date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  v_m      public.mkt_minutes;
  v_v      public.mkt_minutes_versions;
  v_keys   text[];
  v_vals   jsonb;
  v_name   text;
  v_x      jsonb;
  v_f      jsonb;
  v_file   jsonb;
  v_was    jsonb;
  v_files  jsonb;
  v_lib    public.mkt_lib_files;
  v_gone   text[] := '{}';
  v_roster uuid[];
  v_people jsonb;
  v_day    date;
  v_writer uuid;
  v_by     text;
  v_new    boolean := false;
  v_me     uuid := public.mkt_me_staff();
  v_pic    jsonb;
  v_other  boolean := false;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.create', 'marketing.edit'], 'Writing minutes is not open to your account.');
  IF p_id IS NULL OR jsonb_typeof(v_patch) IS DISTINCT FROM 'object' OR (v_patch ? 'vals' AND jsonb_typeof(v_patch -> 'vals') IS DISTINCT FROM 'object') THEN
    RAISE EXCEPTION 'Nothing to save.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_m FROM public.mkt_minutes WHERE id = p_id FOR UPDATE;
  IF NOT FOUND AND p_rev IS NULL THEN
    PERFORM public.mkt_need(ARRAY['marketing.create'], 'New minutes are not open to your account.');
    SELECT v.* INTO v_v FROM public.mkt_minutes_versions v
     WHERE v.template_id::text = lower(coalesce(v_patch ->> 'template', '')) AND v.version::text = coalesce(v_patch ->> 'version', '');
    IF NOT FOUND THEN
      RAISE EXCEPTION 'That template is not there any more.' USING ERRCODE = 'P0002';
    END IF;
    INSERT INTO public.mkt_minutes (id, template_id, template_version, title, held_on, written_by, created_by, updated_by)
    VALUES (p_id, v_v.template_id, v_v.version, '', v_today, public.mkt_me_staff(), auth.uid(), auth.uid())
    ON CONFLICT (id) DO NOTHING;
    v_new := FOUND;
    SELECT * INTO v_m FROM public.mkt_minutes WHERE id = p_id FOR UPDATE;
  END IF;
  IF v_m.id IS NULL OR v_m.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Those minutes are not there any more.' USING ERRCODE = 'P0002';
  END IF;
  IF v_m.intake THEN
    RAISE EXCEPTION 'These minutes are written on the page of their task.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_v FROM public.mkt_minutes_versions WHERE template_id = v_m.template_id AND version = v_m.template_version;

  -- What changed, by its key; one that changed since it was read is said, and nothing of this is written.
  v_keys := ARRAY(SELECT k FROM unnest(ARRAY['title', 'on', 'writer', 'people', 'pic']) k WHERE v_patch ? k)
         || ARRAY(SELECT 'v:' || k FROM jsonb_object_keys(coalesce(v_patch -> 'vals', '{}'::jsonb)) k);
  -- Nothing did: they stand as they are, finished or not.
  IF cardinality(v_keys) = 0 AND p_rev IS NOT NULL THEN
    RETURN jsonb_build_object('id', v_m.id, 'code', v_m.code, 'rev', v_m.rev, 'status', v_m.status);
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(v_keys) k WHERE (v_m.touched ->> k)::integer > coalesce(p_rev, 1)) OR (p_rev IS NULL AND v_m.created_by IS DISTINCT FROM auth.uid())
     OR (v_m.status <> 'draft' AND coalesce(v_patch ->> 'open', '') <> 'true') THEN
    v_by := coalesce((SELECT u.name FROM public.users u WHERE u.id = v_m.updated_by), 'Somebody');
    RAISE EXCEPTION '% changed these minutes since you opened them.', v_by USING ERRCODE = 'PT409';
  END IF;

  IF length(coalesce(v_patch ->> 'title', '')) > 100 THEN
    RAISE EXCEPTION 'A title has at most 100 characters.' USING ERRCODE = '22023';
  END IF;
  IF v_patch ? 'on' THEN
    BEGIN
      v_day := CASE WHEN v_patch ->> 'on' ~ '^\d{4}-\d{2}-\d{2}$' THEN (v_patch ->> 'on')::date END;
    EXCEPTION WHEN others THEN
      v_day := NULL;
    END;
    IF v_day IS NULL OR v_day NOT BETWEEN date '2020-01-01' AND v_today + 730 THEN
      RAISE EXCEPTION 'Pick the day of the meeting.' USING ERRCODE = '22023';
    END IF;
  END IF;
  -- Somebody on the team, who is named there already, or whoever is writing: a director, or Finance, may be open to Marketing and is on
  -- nobody's team.
  v_roster := array_remove(ARRAY(SELECT r.staff_id FROM public.mkt_roster() r) || ARRAY[v_me, v_m.written_by], NULL);
  IF v_patch ? 'writer' THEN
    v_writer := CASE WHEN coalesce(v_patch ->> 'writer', '') ~* '^[0-9a-f-]{36}$' THEN (v_patch ->> 'writer')::uuid END;
    IF v_writer IS NOT NULL AND NOT (v_writer = ANY (v_roster)) THEN
      RAISE EXCEPTION 'Pick somebody on Marketing''s team.' USING ERRCODE = '22023';
    END IF;
  END IF;
  IF v_patch ? 'people' THEN
    IF jsonb_typeof(v_patch -> 'people') IS DISTINCT FROM 'array' OR jsonb_array_length(v_patch -> 'people') > 60 THEN
      RAISE EXCEPTION 'Pick somebody on Marketing''s team.' USING ERRCODE = '22023';
    END IF;
    -- New ones start with whoever is always there: one who has left since is left out, and stops nobody.
    v_people := (SELECT coalesce(jsonb_agg(x ORDER BY n), '[]'::jsonb) FROM (SELECT x, min(n) AS n FROM jsonb_array_elements_text(v_patch -> 'people') WITH ORDINALITY u(x, n) GROUP BY x) d
                  WHERE NOT (p_rev IS NULL AND v_v.people ? x AND x <> ALL (v_roster::text[])));
    IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(v_people) x WHERE x <> ALL (v_roster::text[]) AND NOT v_m.people ? x) THEN
      RAISE EXCEPTION 'Pick somebody on Marketing''s team.' USING ERRCODE = '22023';
    END IF;
  END IF;
  IF v_patch ? 'pic' THEN
    v_pic := public.mkt_minutes_pic(v_patch -> 'pic');
    v_other := public.mkt_minutes_other_pic(v_m, v_pic);
  END IF;

  v_vals := v_m.vals;
  FOR v_name, v_x IN SELECT * FROM jsonb_each(coalesce(v_patch -> 'vals', '{}'::jsonb)) LOOP
    v_f := (SELECT f FROM jsonb_array_elements(v_v.fields) f WHERE f ->> 'name' = v_name LIMIT 1);
    IF v_f IS NULL OR v_f ->> 'type' = 'Signature' OR public.mkt_minutes_on_top(v_f) THEN
      RAISE EXCEPTION '"%" is not a section of these minutes.', v_name USING ERRCODE = '22023';
    END IF;
    v_x := public.mkt_minutes_value(v_f, v_x);
    IF v_f ->> 'type' = 'File' THEN
      -- One that is in them already stays as it was kept. A new one of their own is the caller's, just arrived, or one taken off within
      -- the hour, and no other minutes'; the Library's is there, and is called what it is there.
      v_files := '[]'::jsonb;
      FOR v_file IN SELECT f FROM jsonb_array_elements(coalesce(v_x, '[]'::jsonb)) f LOOP
        CONTINUE WHEN v_files @> jsonb_build_array(jsonb_build_object('path', v_file -> 'path'));
        v_was := (SELECT o FROM jsonb_array_elements(coalesce(v_m.vals -> v_name, '[]'::jsonb)) o WHERE o -> 'path' = v_file -> 'path' LIMIT 1);
        IF v_was IS NOT NULL THEN
          v_file := v_was;
        ELSIF v_file ->> 'path' LIKE 'library/%' THEN
          SELECT * INTO v_lib FROM public.mkt_lib_files l WHERE l.path = v_file ->> 'path' AND l.trashed_at IS NULL;
          IF NOT FOUND OR EXISTS (SELECT 1 FROM public.mkt_lib_folders d WHERE d.id = v_lib.folder_id AND d.trashed_at IS NOT NULL) THEN
            RAISE EXCEPTION 'That file is not in the Library any more.' USING ERRCODE = 'P0002';
          END IF;
          -- Its small picture, where the Library keeps one (20261227090000).
          v_file := jsonb_strip_nulls(jsonb_build_object('path', v_lib.path, 'name', v_lib.name, 'size', v_lib.size, 'mime', v_lib.mime, 'look', to_jsonb(v_lib) ->> 'preview'));
        ELSIF public.mkt_minutes_hold(v_file ->> 'path')
              OR NOT EXISTS (SELECT 1 FROM public.file_objects o WHERE o.bucket_id = 'marketing' AND o.name = v_file ->> 'path' AND (o.owner_id = auth.uid()::text OR o.metadata ? 'off')) THEN
          RAISE EXCEPTION 'That file has not arrived. Send it again.' USING ERRCODE = 'P0002';
        ELSIF NOT EXISTS (SELECT 1 FROM public.file_objects o WHERE o.bucket_id = 'marketing' AND o.name = v_file ->> 'look' AND (o.owner_id = auth.uid()::text OR o.metadata ? 'off')) THEN
          v_file := v_file - 'look';
        END IF;
        v_files := v_files || jsonb_build_array(v_file);
      END LOOP;
      v_gone := v_gone || ARRAY(SELECT x FROM jsonb_array_elements(coalesce(v_m.vals -> v_name, '[]'::jsonb)) o, unnest(ARRAY[o ->> 'path', o ->> 'look']) x
                                 WHERE x LIKE 'minutes/%' AND NOT v_files @> jsonb_build_array(jsonb_build_object('path', o -> 'path')));
      v_x := nullif(v_files, '[]'::jsonb);
    END IF;
    v_vals := CASE WHEN v_x IS NULL THEN v_vals - v_name ELSE v_vals || jsonb_build_object(v_name, v_x) END;
  END LOOP;

  UPDATE public.mkt_minutes
     SET title = CASE WHEN v_patch ? 'title' THEN regexp_replace(coalesce(v_patch ->> 'title', ''), '\s+', ' ', 'g') ELSE title END,
         held_on = CASE WHEN v_patch ? 'on' THEN v_day ELSE held_on END,
         written_by = CASE WHEN v_patch ? 'writer' THEN v_writer ELSE written_by END,
         people = CASE WHEN v_patch ? 'people' THEN v_people ELSE people END,
         pic_name = coalesce(v_pic ->> 'name', pic_name), pic_wa = coalesce(v_pic ->> 'wa', pic_wa),
         link_code = CASE WHEN NOT v_other THEN link_code END, sent_at = CASE WHEN NOT v_other THEN sent_at END,
         vals = v_vals, rev = rev + (NOT v_new)::integer,
         touched = touched || coalesce((SELECT jsonb_object_agg(k, v_m.rev + (NOT v_new)::integer) FROM unnest(v_keys) k), '{}'::jsonb),
         -- Changed after they were finished: signed, and approved, again.
         status = 'draft', completed_at = NULL, completed_by = NULL, signed = CASE WHEN status = 'draft' THEN signed ELSE '{}'::jsonb END,
         pic_reply = CASE WHEN status = 'draft' AND NOT v_other THEN pic_reply END, updated_by = auth.uid(), updated_at = now()
   WHERE id = v_m.id
  RETURNING * INTO v_m;
  -- What was taken off can be put back for an hour; then its bytes go, the next time something is taken off or minutes are made.
  IF v_new OR cardinality(v_gone) > 0 THEN
    UPDATE public.file_objects o SET metadata = o.metadata || jsonb_build_object('off', now()) WHERE o.bucket_id = 'marketing' AND o.name = ANY (v_gone);
    DELETE FROM public.file_objects o WHERE o.bucket_id = 'marketing' AND o.name LIKE 'minutes/%' AND (o.metadata ->> 'off')::timestamptz < now() - interval '1 hour'
       AND NOT public.mkt_minutes_hold(o.name);
  END IF;

  IF p_rev IS NULL THEN
    FOR v_name IN SELECT x FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(v_patch -> 'tasks') = 'array' THEN v_patch -> 'tasks' ELSE '[]'::jsonb END) x LOOP
      PERFORM public.mkt_minutes_link(v_m.id, v_name::uuid, true);
    END LOOP;
    IF nullif(v_patch ->> 'campaign', '') IS NOT NULL THEN
      PERFORM public.mkt_campaign_link((v_patch ->> 'campaign')::uuid, 'minutes', v_m.id, true);
    END IF;
  END IF;
  RETURN jsonb_build_object('id', v_m.id, 'code', v_m.code, 'rev', v_m.rev, 'status', v_m.status);
END
$fn$;

-- Where folders stand in folders (20261227090000), one of them in the Dustbin takes what is under it along.
DO $do$
BEGIN
  IF to_regprocedure('public.mkt_lib_way(uuid)') IS NOT NULL THEN
    PERFORM pg_temp.swap_check('public.mkt_minutes_write(uuid, integer, jsonb)'::regprocedure,
$q$EXISTS (SELECT 1 FROM public.mkt_lib_folders d WHERE d.id = v_lib.folder_id AND d.trashed_at IS NOT NULL)$q$,
$q$public.mkt_lib_way(v_lib.folder_id) IS NULL$q$);
  END IF;
END
$do$;

-- Done: on the minutes as they were read, everything required there, signed by whoever presses it. Where the PIC approves them they
-- wait for the PIC on a link of their own; p_pic { name, wa } says who that is. Pressed on finished ones that nobody changed, they stay
-- as they are, signed and approved — unless the PIC is somebody else now: then they go to that one, on a new link, and the old one is
-- closed.
CREATE OR REPLACE FUNCTION public.mkt_minutes_finish(p_id uuid, p_rev integer, p_pic jsonb DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_m       public.mkt_minutes;
  v_v       public.mkt_minutes_versions;
  v_missing text[];
  v_top     jsonb;
  v_pic     boolean;
  v_to      jsonb;
  v_other   boolean := false;
  v_l       uuid;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.create', 'marketing.edit'], 'Writing minutes is not open to your account.');
  SELECT * INTO v_m FROM public.mkt_minutes WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR v_m.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Those minutes are not there any more.' USING ERRCODE = 'P0002';
  END IF;
  IF v_m.intake THEN
    RAISE EXCEPTION 'These minutes are written on the page of their task.' USING ERRCODE = '22023';
  END IF;
  IF v_m.status <> 'draft' AND v_m.updated_by = auth.uid() AND p_rev = v_m.rev - 1 THEN
    RETURN jsonb_build_object('id', v_m.id, 'code', v_m.code, 'rev', v_m.rev, 'status', v_m.status);  -- pressed twice
  END IF;
  IF p_rev IS DISTINCT FROM v_m.rev THEN
    RAISE EXCEPTION '% changed these minutes since you opened them.', coalesce((SELECT u.name FROM public.users u WHERE u.id = v_m.updated_by), 'Somebody') USING ERRCODE = 'PT409';
  END IF;
  SELECT * INTO v_v FROM public.mkt_minutes_versions WHERE template_id = v_m.template_id AND version = v_m.template_version;
  v_pic := coalesce((v_v.rules -> 'pic') = 'true'::jsonb, false);
  IF v_pic AND p_pic IS NOT NULL THEN
    v_to := public.mkt_minutes_pic(p_pic);
    v_other := public.mkt_minutes_other_pic(v_m, v_to);
  END IF;
  IF v_m.status <> 'draft' AND NOT v_other THEN
    RETURN jsonb_build_object('id', v_m.id, 'code', v_m.code, 'rev', v_m.rev, 'status', v_m.status);  -- opened, and nothing was changed
  END IF;
  -- Who was there and the day stand on the page's top.
  v_top := (SELECT coalesce(jsonb_object_agg(f ->> 'name', CASE f ->> 'type' WHEN 'People' THEN v_m.people ELSE to_jsonb(v_m.held_on::text) END), '{}'::jsonb)
              FROM jsonb_array_elements(v_v.fields) f WHERE public.mkt_minutes_on_top(f) AND f ->> 'type' IN ('People', 'Date'));
  v_missing := public.mkt_minutes_missing(v_v.fields, v_m.vals || v_top);
  IF cardinality(v_missing) > 0 THEN
    RAISE EXCEPTION 'Still to fill in: %.', array_to_string(v_missing, ', ') USING ERRCODE = '22023';
  END IF;
  IF v_pic AND v_to IS NULL THEN
    v_to := public.mkt_minutes_pic(jsonb_build_object('name', v_m.pic_name, 'wa', v_m.pic_wa));
  END IF;
  UPDATE public.mkt_minutes
     SET title = coalesce(nullif(btrim(title), ''), v_v.name, 'Minutes'), rev = rev + 1, updated_by = auth.uid(), updated_at = now(),
         signed = jsonb_build_object('by', jsonb_strip_nulls(jsonb_build_object('name', public.mkt_actor(), 'staff', public.mkt_me_staff(), 'at', now()))),
         status = CASE WHEN v_pic THEN 'sent' ELSE 'completed' END, completed_at = CASE WHEN v_pic THEN NULL ELSE now() END, completed_by = CASE WHEN v_pic THEN NULL ELSE public.mkt_actor() END,
         pic_name = CASE WHEN v_pic THEN v_to ->> 'name' ELSE pic_name END, pic_wa = CASE WHEN v_pic THEN v_to ->> 'wa' ELSE pic_wa END,
         -- Sent again after the changes they asked for: their page says what they asked.
         pic_reply = CASE WHEN v_pic AND NOT v_other AND pic_reply ->> 'decision' = 'changes' THEN pic_reply END,
         link_code = CASE WHEN v_pic AND (link_code IS NULL OR v_other) THEN replace(gen_random_uuid()::text, '-', '') ELSE link_code END,
         sent_at = CASE WHEN v_pic THEN now() ELSE sent_at END
   WHERE id = v_m.id
  RETURNING * INTO v_m;
  IF NOT v_pic THEN
    FOR v_l IN SELECT l.project_id FROM public.mkt_minutes_links l WHERE l.minutes_id = v_m.id ORDER BY l.seq LOOP
      PERFORM public.mkt_log(v_l, 'minutes done', p_data => jsonb_build_object('minutes', v_m.id, 'code', v_m.code, 'title', v_m.title));
    END LOOP;
  END IF;
  RETURN jsonb_build_object('id', v_m.id, 'code', v_m.code, 'rev', v_m.rev, 'status', v_m.status);
END
$fn$;

-- The PIC's link stopped: whoever has it opens nothing any more. Minutes that still wait for the PIC are being written again — nobody could
-- approve them — and Done sends a new link; approved ones stay so.
CREATE OR REPLACE FUNCTION public.mkt_minutes_unsend(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_m public.mkt_minutes;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.create', 'marketing.edit'], 'Writing minutes is not open to your account.');
  SELECT * INTO v_m FROM public.mkt_minutes WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR v_m.deleted_at IS NOT NULL OR v_m.intake THEN
    RAISE EXCEPTION 'Those minutes are not there any more.' USING ERRCODE = 'P0002';
  END IF;
  IF v_m.link_code IS NOT NULL THEN
    UPDATE public.mkt_minutes
       SET link_code = NULL, status = CASE WHEN status = 'sent' THEN 'draft' ELSE status END, signed = CASE WHEN status = 'sent' THEN '{}'::jsonb ELSE signed END,
           sent_at = CASE WHEN status = 'sent' THEN NULL ELSE sent_at END, rev = rev + (status = 'sent')::integer, updated_by = auth.uid(), updated_at = now()
     WHERE id = v_m.id
    RETURNING * INTO v_m;
  END IF;
  RETURN jsonb_build_object('id', v_m.id, 'code', v_m.code, 'rev', v_m.rev, 'status', v_m.status);
END
$fn$;

-- An action item made a task in one step: what, who and the day it is due, as New Task makes a task of one stage; linked to these
-- minutes and to their campaigns. Pressed again, or by somebody else, it is the task that is there.
CREATE OR REPLACE FUNCTION public.mkt_minutes_task(p_minutes uuid, p_item text, p_sub uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  v_m     public.mkt_minutes;
  v_row   jsonb;
  v_what  text;
  v_who   uuid;
  v_due   date;
  v_made  jsonb;
  v_c     uuid;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.create'], 'Starting a task is not open to your account.');
  SELECT * INTO v_m FROM public.mkt_minutes WHERE id = p_minutes FOR UPDATE;
  IF NOT FOUND OR v_m.deleted_at IS NOT NULL OR v_m.intake THEN
    RAISE EXCEPTION 'Those minutes are not there any more.' USING ERRCODE = 'P0002';
  END IF;
  v_made := (SELECT jsonb_build_object('id', p.id, 'track', p.track_id, 'title', p.title, 'sub', p.subsidiary_id)
               FROM public.mkt_minutes_links l JOIN public.mkt_projects p ON p.id = l.project_id AND p.deleted_at IS NULL
              WHERE l.minutes_id = v_m.id AND l.item = p_item ORDER BY l.seq LIMIT 1);
  IF v_made IS NOT NULL THEN
    RETURN v_made;
  END IF;
  v_row := (SELECT x.v
              FROM public.mkt_minutes_versions t
             CROSS JOIN LATERAL jsonb_array_elements(t.fields) f(v)
             CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(v_m.vals -> (f.v ->> 'name') -> 'rows') = 'array' THEN v_m.vals -> (f.v ->> 'name') -> 'rows' ELSE '[]'::jsonb END) WITH ORDINALITY x(v, n)
             WHERE t.template_id = v_m.template_id AND t.version = v_m.template_version AND f.v ->> 'ask' = 'action'
               AND v_m.vals -> (f.v ->> 'name') -> 'ids' ->> (x.n - 1)::integer = p_item LIMIT 1);
  v_what := btrim(regexp_replace(coalesce(v_row ->> 0, ''), '\s+', ' ', 'g'));
  IF v_what = '' THEN
    RAISE EXCEPTION 'Say what is to be done first.' USING ERRCODE = '22023';
  END IF;
  v_who := CASE WHEN coalesce(v_row ->> 1, '') ~* '^[0-9a-f-]{36}$' THEN (v_row ->> 1)::uuid END;
  IF v_who IS NULL THEN
    RAISE EXCEPTION 'Pick who does it first.' USING ERRCODE = '22023';
  END IF;
  v_due := greatest(CASE WHEN coalesce(v_row ->> 2, '') ~ '^\d{4}-\d{2}-\d{2}$' THEN (v_row ->> 2)::date ELSE public.mkt_shift_work_days(v_today, 1) END, v_today);
  v_made := public.mkt_task_make(p_subsidiary => p_sub, p_kind => 'quick', p_title => left(v_what, 140), p_q_type => 'other', p_brief => CASE WHEN length(v_what) > 140 THEN v_what ELSE '' END,
              p_stages => jsonb_build_array(jsonb_build_object('name', 'To do', 'who', v_who, 'appr', '[]'::jsonb,
                'sla', coalesce((SELECT min(n) FROM generate_series(1, 30) n WHERE public.mkt_shift_work_days(v_today, n) >= v_due), 30))),
              p_due => v_due);
  INSERT INTO public.mkt_minutes_links (minutes_id, project_id, item, created_by) VALUES (v_m.id, (v_made ->> 'id')::uuid, p_item, auth.uid());
  PERFORM public.mkt_log((v_made ->> 'id')::uuid, 'minutes linked', p_data => jsonb_build_object('minutes', v_m.id, 'code', v_m.code, 'title', coalesce(nullif(btrim(v_m.title), ''), 'Minutes')));
  FOR v_c IN SELECT k.campaign_id FROM public.mkt_campaign_links k JOIN public.mkt_campaigns c ON c.id = k.campaign_id AND c.deleted_at IS NULL AND c.subsidiary_id = p_sub WHERE k.minutes_id = v_m.id ORDER BY k.seq LOOP
    PERFORM public.mkt_campaign_link(v_c, 'task', (v_made ->> 'id')::uuid, true);
  END LOOP;
  RETURN jsonb_build_object('id', v_made ->> 'id', 'track', v_made ->> 'track', 'title', left(v_what, 140), 'sub', p_sub);
END
$fn$;

-- Deleted softly, as a campaign is: its links and its files wait with it, and Undo brings all of it back.
CREATE OR REPLACE FUNCTION public.mkt_minutes_remove(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_m public.mkt_minutes;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.create', 'marketing.edit', 'marketing.manage'], 'Deleting minutes is not open to your account.');
  SELECT * INTO v_m FROM public.mkt_minutes WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR v_m.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Those minutes are not there any more.' USING ERRCODE = 'P0002';
  END IF;
  IF v_m.project_id IS NOT NULL THEN
    RAISE EXCEPTION 'The task starts from these minutes: they stay with it.' USING ERRCODE = '22023';
  END IF;
  IF NOT public.mkt_campaign_mine(v_m.created_by) THEN
    RAISE EXCEPTION 'Only whoever made them, or Marketing''s managers, may delete minutes.' USING ERRCODE = '42501';
  END IF;
  UPDATE public.mkt_minutes SET deleted_at = now(), deleted_by = auth.uid() WHERE id = v_m.id;
  RETURN jsonb_build_object('id', v_m.id, 'code', v_m.code, 'name', v_m.title);
END
$fn$;

CREATE OR REPLACE FUNCTION public.mkt_minutes_restore(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_m public.mkt_minutes;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.create', 'marketing.edit', 'marketing.manage'], 'Deleting minutes is not open to your account.');
  SELECT * INTO v_m FROM public.mkt_minutes WHERE id = p_id FOR UPDATE;
  IF v_m.deleted_by IS DISTINCT FROM auth.uid() AND NOT coalesce(public.has_any_action(ARRAY['marketing.manage']), false) THEN
    RAISE EXCEPTION 'Only whoever deleted them, or Marketing''s managers, may put them back.' USING ERRCODE = '42501';
  END IF;
  IF v_m.id IS NULL OR v_m.deleted_at IS NULL OR v_m.deleted_at < now() - interval '1 hour' THEN
    RAISE EXCEPTION 'They can no longer be put back.' USING ERRCODE = 'P0002';
  END IF;
  UPDATE public.mkt_minutes SET deleted_at = NULL, deleted_by = NULL WHERE id = v_m.id;
  RETURN jsonb_build_object('id', v_m.id, 'code', v_m.code, 'name', v_m.title);
END
$fn$;

-- Gone, they are no campaign's to link or to list; New Task says by name what it is made for.
SELECT pg_temp.swap_check('public.mkt_campaign_link(uuid, text, uuid, boolean)',
$q$FROM public.mkt_minutes m WHERE m.id = p_id)$q$, $q$FROM public.mkt_minutes m WHERE m.id = p_id AND m.deleted_at IS NULL)$q$);
SELECT pg_temp.swap_check('public.mkt_campaign_whole(uuid)',
$q$JOIN public.mkt_minutes m ON m.id = k.minutes_id$q$, $q$JOIN public.mkt_minutes m ON m.id = k.minutes_id AND m.deleted_at IS NULL$q$);
SELECT pg_temp.swap_check('public.mkt_new_task(jsonb)',
$q$WHERE c.id::text = lower(btrim(p_links ->> 'campaign')) AND c.deleted_at IS NULL), '[]'::jsonb)$q$,
$q$WHERE c.id::text = lower(btrim(p_links ->> 'campaign')) AND c.deleted_at IS NULL), '[]'::jsonb)
      || coalesce((
      SELECT jsonb_agg(jsonb_build_object('kind', 'minutes', 'name', coalesce(nullif(btrim(m.title), ''), 'Minutes'), 'sub',
               coalesce((SELECT p.subsidiary_id FROM public.mkt_minutes_links l JOIN public.mkt_projects p ON p.id = l.project_id AND p.deleted_at IS NULL WHERE l.minutes_id = m.id ORDER BY l.seq LIMIT 1),
                        (SELECT c.subsidiary_id FROM public.mkt_campaign_links l JOIN public.mkt_campaigns c ON c.id = l.campaign_id AND c.deleted_at IS NULL WHERE l.minutes_id = m.id ORDER BY l.seq LIMIT 1))))
        FROM public.mkt_minutes m
       WHERE m.id::text = lower(btrim(p_links ->> 'minutes')) AND m.deleted_at IS NULL), '[]'::jsonb)$q$);

-- ── The Builder ─────────────────────────────────────────────────────────────────────────────────────────────────────

-- Minutes of a template that were deleted over an hour ago go for good, and what only they held with them: nothing brings them back.
CREATE OR REPLACE FUNCTION public.mkt_minutes_bury(p_template uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_paths text[];
BEGIN
  WITH gone AS (
    DELETE FROM public.mkt_minutes m WHERE m.template_id = p_template AND m.deleted_at < now() - interval '1 hour' RETURNING m.vals)
  SELECT array_agg(DISTINCT x #>> '{}') INTO v_paths FROM gone, jsonb_path_query(gone.vals, '$.*[*].*') x WHERE x #>> '{}' LIKE 'minutes/%';
  DELETE FROM public.file_objects o WHERE o.bucket_id = 'marketing' AND o.name = ANY (v_paths) AND NOT public.mkt_minutes_hold(o.name);
END
$fn$;

SELECT pg_temp.swap_check('public.mkt_minutes_publish(uuid, integer)',
$q$INSERT INTO public.mkt_minutes_versions (template_id, version, name, fields, rules, published_by)
  VALUES (v_t.id, v_t.version + 1, v_t.name,$q$,
$q$INSERT INTO public.mkt_minutes_versions (template_id, version, icon, people, name, fields, rules, published_by)
  VALUES (v_t.id, v_t.version + 1, v_t.icon, v_t.people, v_t.name,$q$);
SELECT pg_temp.swap_check('public.mkt_minutes_discard(uuid, integer)',
$q$SET name = v_name, fields = v_v.fields,$q$, $q$SET icon = coalesce(v_v.icon, icon), people = v_v.people, name = v_name, fields = v_v.fields,$q$);
SELECT pg_temp.swap_check('public.mkt_minutes_duplicate(uuid)',
$q$INSERT INTO public.mkt_minutes_templates (name, fields, rules, folder_id, sort, created_by, updated_by)
  VALUES (v_name,$q$,
$q$INSERT INTO public.mkt_minutes_templates (icon, people, name, fields, rules, folder_id, sort, created_by, updated_by)
  VALUES (v_t.icon, v_t.people, v_name,$q$);
SELECT pg_temp.swap_check('public.mkt_minutes_templates()',
$q$'id', t.id, 'name', t.name, 'fields', t.fields,$q$,
$q$'id', t.id, 'icon', t.icon, 'people', t.people, 'names', (SELECT coalesce(jsonb_object_agg(s.id, public.mkt_staff_name(s.id)), '{}'::jsonb) FROM public.hr_staff_costs s WHERE t.people ? s.id::text),
               'name', t.name, 'fields', t.fields,$q$);
-- Minutes that were deleted hold their template for the hour they can be put back, and not after it.
SELECT pg_temp.swap_check('public.mkt_minutes_templates()',
$q$'inUse', EXISTS (SELECT 1 FROM public.mkt_minutes mm WHERE mm.template_id = t.id)$q$,
$q$'inUse', EXISTS (SELECT 1 FROM public.mkt_minutes mm WHERE mm.template_id = t.id AND (mm.deleted_at IS NULL OR mm.deleted_at >= now() - interval '1 hour'))$q$);
SELECT pg_temp.swap_check('public.mkt_minutes_delete(uuid, integer)',
$q$IF EXISTS (SELECT 1 FROM public.mkt_minutes mm WHERE mm.template_id = p_id) THEN$q$,
$q$PERFORM public.mkt_minutes_bury(p_id);
  IF EXISTS (SELECT 1 FROM public.mkt_minutes mm WHERE mm.template_id = p_id AND mm.deleted_at IS NOT NULL)
     AND NOT EXISTS (SELECT 1 FROM public.mkt_minutes mm WHERE mm.template_id = p_id AND mm.deleted_at IS NULL) THEN
    RAISE EXCEPTION 'Minutes written on this template were just deleted, and can still be put back. Try again in an hour.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.mkt_minutes mm WHERE mm.template_id = p_id) THEN$q$);
SELECT pg_temp.swap_check('public.mkt_minutes_templates()',
$q$ELSE jsonb_build_object('name', coalesce(v.name, t.name),$q$, $q$ELSE jsonb_build_object('icon', coalesce(v.icon, t.icon), 'people', v.people, 'name', coalesce(v.name, t.name),$q$);
SELECT pg_temp.swap_check('public.mkt_minutes_picker()',
$q$'id', t.id, 'name', t.name, 'version', t.version,$q$,
$q$'id', t.id, 'icon', coalesce(v.icon, t.icon), 'people', v.people, 'name', coalesce(v.name, t.name), 'version', t.version,$q$);

-- A template saved: made (p_rev null) under the id its browser calls it by, or what changed of its draft — name, icon, who is always
-- there, its sections, its rules — on the count it was read at; and with p_publish what new minutes start from, in the same step. Two
-- never share a name: the second gets a number. Nothing sent and nothing to publish: nothing happens. p_key is this save's own: asked
-- again with it, since no answer came back, it is answered as it was and done once — unless somebody has changed the template since.
CREATE OR REPLACE FUNCTION public.mkt_minutes_form_save(p_id uuid, p_rev integer, p_patch jsonb, p_publish boolean DEFAULT false, p_key uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_patch jsonb := coalesce(p_patch, '{}'::jsonb);
  v_t     public.mkt_minutes_templates;
  v_asked text;
  v_name  text;
  v_n     integer := 1;
  v_saved jsonb;
  v_new   boolean := p_rev IS NULL;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'The Minutes Builder is the manager''s.');
  IF jsonb_typeof(v_patch) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Nothing to save.' USING ERRCODE = '22023';
  END IF;
  IF nullif(v_patch ->> 'icon', '') !~ '^[a-z]{2,16}$' THEN
    RAISE EXCEPTION 'Not an icon.' USING ERRCODE = '22023';
  END IF;
  -- One name at a time: two people naming the same thing at once get two names.
  PERFORM pg_advisory_xact_lock(hashtext('mkt_minutes_templates:name'));
  IF p_id IS NULL THEN
    RAISE EXCEPTION 'That template is not there any more.' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO v_t FROM public.mkt_minutes_templates WHERE id = p_id FOR UPDATE;
  IF FOUND THEN
    IF v_t.last_save ->> 'key' = p_key::text AND (v_t.last_save ->> 'rev')::integer = v_t.draft_rev THEN
      RETURN jsonb_build_object('id', v_t.id, 'rev', v_t.draft_rev, 'version', v_t.version, 'name', v_t.name);
    END IF;
    IF p_rev IS DISTINCT FROM v_t.draft_rev THEN
      RAISE EXCEPTION '% changed this template since you opened it — reload to see it.',
        coalesce((SELECT u.name FROM public.users u WHERE u.id = v_t.updated_by), 'Somebody') USING ERRCODE = 'PT409';
    END IF;
  ELSIF NOT v_new THEN
    RAISE EXCEPTION 'That template is not there any more.' USING ERRCODE = 'P0002';
  END IF;
  IF v_patch ? 'people' AND (jsonb_typeof(v_patch -> 'people') IS DISTINCT FROM 'array' OR jsonb_array_length(v_patch -> 'people') > 60
     OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(v_patch -> 'people') x WHERE NOT (coalesce(v_t.people, '[]'::jsonb) ? x OR x IN (SELECT r.staff_id::text FROM public.mkt_roster() r)))) THEN
    RAISE EXCEPTION 'Pick somebody on Marketing''s team.' USING ERRCODE = '22023';
  END IF;
  IF v_new OR v_patch ? 'name' THEN
    v_asked := btrim(regexp_replace(coalesce(v_patch ->> 'name', ''), '\s+', ' ', 'g'));
    v_asked := left(coalesce(nullif(v_asked, ''), 'New template'), 60);
    v_name := btrim(v_asked);
    WHILE EXISTS (SELECT 1 FROM public.mkt_minutes_templates t WHERE t.id IS DISTINCT FROM p_id AND lower(t.name) = lower(v_name)) LOOP
      v_n := v_n + 1;
      v_name := btrim(left(v_asked, 56)) || ' ' || v_n;
    END LOOP;
    v_patch := v_patch || jsonb_build_object('name', v_name);
    -- Headed by its own name, it is headed by the name it got.
    IF v_name <> v_asked AND jsonb_typeof(v_patch -> 'fields') = 'array' THEN
      v_patch := v_patch || jsonb_build_object('fields', (SELECT jsonb_agg(CASE WHEN f ->> 'type' = 'Title' AND f ->> 'name' = v_asked THEN f || jsonb_build_object('name', v_name) ELSE f END ORDER BY n)
                                                            FROM jsonb_array_elements(v_patch -> 'fields') WITH ORDINALITY u(f, n)));
    END IF;
  END IF;
  IF v_new OR v_patch <> '{}'::jsonb THEN
    v_saved := public.mkt_minutes_save(CASE WHEN NOT v_new THEN p_id END, p_rev, v_patch - 'icon' - 'people');
    UPDATE public.mkt_minutes_templates
       SET id = p_id, icon = coalesce(nullif(v_patch ->> 'icon', ''), icon), people = CASE WHEN v_patch ? 'people' THEN v_patch -> 'people' ELSE people END
     WHERE id = (v_saved ->> 'id')::uuid
    RETURNING * INTO v_t;
  END IF;
  IF coalesce(p_publish, false) AND v_t.published_rev IS DISTINCT FROM v_t.draft_rev THEN
    PERFORM public.mkt_minutes_publish(v_t.id, CASE WHEN v_saved IS NULL THEN p_rev ELSE v_t.draft_rev END);
    SELECT * INTO v_t FROM public.mkt_minutes_templates WHERE id = v_t.id;
  END IF;
  IF p_key IS NOT NULL THEN
    UPDATE public.mkt_minutes_templates SET last_save = jsonb_build_object('key', p_key, 'rev', draft_rev) WHERE id = v_t.id;
  END IF;
  RETURN jsonb_build_object('id', v_t.id, 'rev', v_t.draft_rev, 'version', v_t.version, 'name', v_t.name);
END
$fn$;

-- A copy of one as its draft stands, with everything the Builder does not show — its folder, its rules, its hints
-- (mkt_minutes_duplicate) —, a draft under the id its browser calls it by (p_new; asked twice, one copy). Its sections keep the keys
-- they have, by which its browser knows what was changed on the copy until it was made; new minutes of one that calls them by its own
-- name are called by the copy's.
CREATE OR REPLACE FUNCTION public.mkt_minutes_form_copy(p_id uuid, p_new uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_t   public.mkt_minutes_templates;
  v_was public.mkt_minutes_templates;
  v_id  uuid;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'The Minutes Builder is the manager''s.');
  IF p_new IS NULL THEN
    RAISE EXCEPTION 'Nothing to copy it to.' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('mkt_minutes_templates:name'));
  IF NOT EXISTS (SELECT 1 FROM public.mkt_minutes_templates WHERE id = p_new) THEN
    SELECT * INTO v_was FROM public.mkt_minutes_templates WHERE id = p_id FOR UPDATE;
    v_id := (public.mkt_minutes_duplicate(p_id) ->> 'id')::uuid;
    UPDATE public.mkt_minutes_templates t
       SET id = p_new, fields = (SELECT coalesce(jsonb_agg(CASE WHEN f ->> 'type' = 'Title' AND f ->> 'name' = v_was.name THEN f || jsonb_build_object('name', t.name) ELSE f END ORDER BY n), '[]'::jsonb)
                                   FROM jsonb_array_elements(v_was.fields) WITH ORDINALITY u(f, n))
     WHERE t.id = v_id;
  END IF;
  SELECT * INTO v_t FROM public.mkt_minutes_templates WHERE id = p_new;
  RETURN jsonb_build_object('id', v_t.id, 'rev', v_t.draft_rev, 'version', v_t.version, 'name', v_t.name);
END
$fn$;

-- ── The PIC's page: by the code of their link alone ─────────────────────────────────────────────────────────────────

-- What the PIC reads: the sections they may see that hold something, people by their first names, files by name; who signed; whether it
-- waits for them. While it is being changed: that alone.
CREATE OR REPLACE FUNCTION public.mkt_pic_minutes(p_code text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_code text := lower(btrim(coalesce(p_code, '')));
  v_m    public.mkt_minutes;
  v_v    public.mkt_minutes_versions;
  v_f    jsonb;
  v_x    jsonb;
  v_out  jsonb := '[]'::jsonb;
BEGIN
  IF v_code !~ '^[0-9a-f]{32}$' THEN
    RETURN NULL;
  END IF;
  SELECT * INTO v_m FROM public.mkt_minutes m WHERE m.link_code = v_code AND m.deleted_at IS NULL AND NOT m.intake;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  SELECT * INTO v_v FROM public.mkt_minutes_versions WHERE template_id = v_m.template_id AND version = v_m.template_version;
  IF v_m.status <> 'draft' THEN
    FOR v_f IN SELECT f FROM jsonb_array_elements(v_v.fields) WITH ORDINALITY u(f, n) ORDER BY n LOOP
      CONTINUE WHEN NOT coalesce((v_f -> 'pic') = 'true'::jsonb, false) OR v_f ->> 'type' = 'Signature' OR public.mkt_minutes_on_top(v_f);
      v_x := v_m.vals -> (v_f ->> 'name');
      CONTINUE WHEN v_x IS NULL;
      v_x := CASE
        WHEN v_f ->> 'type' = 'File' THEN (SELECT jsonb_agg(jsonb_build_object('key', split_part(x ->> 'path', '/', 2), 'name', x ->> 'name', 'size', x -> 'size', 'mime', x ->> 'mime') ORDER BY n)
                                             FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_x) = 'array' THEN v_x ELSE '[]'::jsonb END) WITH ORDINALITY u(x, n))
        WHEN v_f ->> 'type' = 'People' THEN (SELECT jsonb_agg(public.mkt_staff_name(x::uuid) ORDER BY n) FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(v_x) = 'array' THEN v_x ELSE '[]'::jsonb END) WITH ORDINALITY u(x, n))
        -- A person of a table is a People record: by name, never by its number.
        WHEN v_f ->> 'type' IN ('Table', 'Free space') THEN jsonb_build_object('cols', coalesce(v_f -> 'cols', v_x -> 'cols'), 'xcols', v_x -> 'xcols', 'rows', (
          SELECT jsonb_agg((SELECT jsonb_agg(CASE WHEN c ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN coalesce(public.mkt_staff_name(c::uuid), '') ELSE c END ORDER BY i)
                              FROM jsonb_array_elements_text(r) WITH ORDINALITY y(c, i)) ORDER BY n)
            FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_x -> 'rows') = 'array' THEN v_x -> 'rows' ELSE '[]'::jsonb END) WITH ORDINALITY u(r, n)
           WHERE EXISTS (SELECT 1 FROM jsonb_array_elements_text(r) c WHERE btrim(c) <> '')))
        ELSE v_x END;
      CONTINUE WHEN v_x IS NULL OR (v_f ->> 'type' IN ('Table', 'Free space') AND jsonb_typeof(v_x -> 'rows') IS DISTINCT FROM 'array');
      v_out := v_out || jsonb_build_array(jsonb_build_object('name', v_f ->> 'name', 'type', v_f ->> 'type', 'ask', v_f ->> 'ask', 'value', v_x));
    END LOOP;
  END IF;
  RETURN jsonb_build_object(
    'today', (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date, 'title', coalesce(nullif(btrim(v_m.title), ''), 'Minutes'), 'code', v_m.code, 'on', v_m.held_on,
    'pic', v_m.pic_name, 'state', CASE v_m.status WHEN 'sent' THEN 'waiting' WHEN 'completed' THEN 'approved' ELSE 'changing' END, 'sentAt', v_m.sent_at,
    'writer', public.mkt_staff_name(v_m.written_by), 'reply', v_m.pic_reply,
    'people', (SELECT coalesce(jsonb_agg(public.mkt_staff_name(x::uuid) ORDER BY n), '[]'::jsonb) FROM jsonb_array_elements_text(v_m.people) WITH ORDINALITY u(x, n)),
    'signed', jsonb_build_object('by', (v_m.signed -> 'by') - 'staff', 'pic', v_m.signed -> 'pic'), 'sections', v_out);
END
$fn$;

-- Approved with their full name, or what they want changed: then they are open again, and whoever wrote them signs again. One answer
-- each time they are sent — of what they read: p_sent, when that was sent.
CREATE OR REPLACE FUNCTION public.mkt_pic_minutes_answer(p_code text, p_decision text, p_name text DEFAULT NULL, p_reason text DEFAULT NULL, p_sent timestamptz DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_code   text := lower(btrim(coalesce(p_code, '')));
  v_name   text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_reason text := btrim(coalesce(p_reason, ''));
  v_m      public.mkt_minutes;
  v_l      uuid;
BEGIN
  IF v_code ~ '^[0-9a-f]{32}$' THEN
    SELECT * INTO v_m FROM public.mkt_minutes m WHERE m.link_code = v_code AND m.deleted_at IS NULL AND NOT m.intake FOR UPDATE;
  END IF;
  IF v_m.id IS NULL THEN
    RAISE EXCEPTION 'This link is closed.' USING ERRCODE = '22023';
  END IF;
  IF v_m.status <> 'sent' THEN
    RAISE EXCEPTION 'Nothing is waiting for your approval now.' USING ERRCODE = '22023';
  END IF;
  IF p_sent IS NOT NULL AND p_sent IS DISTINCT FROM v_m.sent_at THEN
    RAISE EXCEPTION 'The team changed them since you opened this page. Here they are as they stand now.' USING ERRCODE = '22023';
  END IF;
  IF p_decision = 'approve' THEN
    IF length(v_name) NOT BETWEEN 3 AND 80 THEN
      RAISE EXCEPTION 'Type your full name to sign off.' USING ERRCODE = '22023';
    END IF;
    UPDATE public.mkt_minutes
       SET status = 'completed', completed_at = now(), completed_by = left(v_name || ' (PIC)', 120), signed = signed || jsonb_build_object('pic', jsonb_build_object('name', v_name, 'at', now())),
           pic_reply = jsonb_build_object('decision', 'approved', 'name', v_name, 'at', now()), rev = rev + 1, updated_at = now()
     WHERE id = v_m.id;
    FOR v_l IN SELECT l.project_id FROM public.mkt_minutes_links l WHERE l.minutes_id = v_m.id ORDER BY l.seq LOOP
      INSERT INTO public.mkt_events (project_id, actor_user, actor_name, action, data)
      VALUES (v_l, NULL, left(v_name || ' (PIC)', 120), 'minutes approved', jsonb_build_object('minutes', v_m.id, 'code', v_m.code, 'title', v_m.title));
    END LOOP;
    PERFORM public.mkt_minutes_tell(v_m.id, v_name || ' approved the minutes', v_m.title, 'pic_approved');
  ELSIF p_decision = 'changes' THEN
    IF length(v_reason) NOT BETWEEN 5 AND 500 THEN
      RAISE EXCEPTION 'Say what to change (5 to 500 characters).' USING ERRCODE = '22023';
    END IF;
    UPDATE public.mkt_minutes
       SET status = 'draft', signed = '{}'::jsonb, pic_reply = jsonb_build_object('decision', 'changes', 'name', coalesce(nullif(v_name, ''), v_m.pic_name), 'reason', v_reason, 'at', now()),
           rev = rev + 1, updated_at = now()
     WHERE id = v_m.id;
    PERFORM public.mkt_minutes_tell(v_m.id, coalesce(nullif(v_name, ''), v_m.pic_name, 'The PIC') || ' asked for changes to the minutes', v_reason, 'pic_changes');
  ELSE
    RAISE EXCEPTION 'Approve, or say what to change.' USING ERRCODE = '22023';
  END IF;
  RETURN public.mkt_pic_minutes(v_code);
END
$fn$;

COMMENT ON FUNCTION public.mkt_minutes_list() IS 'Marketing''s meeting minutes: their ID, day, who writes them, who was there, the tasks they are linked to, what was decided and who does what.';
COMMENT ON FUNCTION public.mkt_minutes_whole(text) IS 'One meeting minutes by its ID (MIN-2612-005) or database id: its sections as written, the tasks and campaigns it is linked to, who signed it, the PIC''s answer.';

-- ── The five templates of the handoff, as drafts: nobody is named in them ───────────────────────────────────────────

DO $do$
DECLARE
  -- [kind, name, has to be filled in, the PIC sees it, a table's columns, what is already written]
  v_forms jsonb := $j$[
    {"name": "Weekly meeting", "icon": "repeat", "pic": false, "parts": [
      ["text", "Since last week", false, true],
      ["points", "Discussion", true, true, null, [["Late tasks", ""], ["This week", ""], ["Leave", ""]]],
      ["decide", "Decisions", true, true],
      ["action", "Action items", true, true],
      ["date", "Next meeting", false, true]]},
    {"name": "Kickoff", "icon": "flag", "pic": true, "parts": [
      ["text", "Objective", true, true],
      ["table", "Deliverables", true, true, [["Item", "Text"], ["Qty", "Number"], ["Due", "Date"]]],
      ["points", "Discussion", false, true, null, [["Look and tone", ""], ["Where to shoot", ""]]],
      ["decide", "Decisions", true, true],
      ["text", "Budget", false, false],
      ["action", "Action items", true, true],
      ["date", "Next meeting", false, true],
      ["sign", "Signatures", true, true]]},
    {"name": "Fair briefing", "icon": "store", "pic": true, "parts": [
      ["place", "Venue", true, true],
      ["table", "Booth", true, true, [["Area", "Text"], ["What goes there", "Text"], ["Who", "Person"]], [["Back wall", "", ""], ["Front left", "", ""], ["Counter", "", ""]]],
      ["points", "Promotion", false, true, null, [["Fair price", ""], ["Free gift", ""]]],
      ["action", "Action items", true, true, null, [["Print the backdrop", "", ""], ["Set up the booth", "", ""], ["Lead ads live", "", ""]]],
      ["file", "Floor plan", false, true],
      ["sign", "Signatures", true, true]]},
    {"name": "Monthly review", "icon": "pie", "pic": true, "parts": [
      ["table", "Results", true, true, [["Channel", "Text"], ["Reach", "Number"], ["Leads", "Number"]], [["Facebook", "", ""], ["Instagram", "", ""], ["TikTok", "", ""]]],
      ["text", "What worked", true, true],
      ["text", "What to change", true, true],
      ["decide", "Decisions", true, true],
      ["action", "Next month", true, true],
      ["date", "Next meeting", false, true],
      ["sign", "Signatures", true, true]]},
    {"name": "Photo shoot", "icon": "camera", "pic": true, "parts": [
      ["date", "Shoot date", true, true],
      ["place", "Location", true, true],
      ["table", "Shot list", true, true, [["Product", "Text"], ["Angle", "Text"], ["Photos", "Number"]]],
      ["decide", "To bring", false, true, null, [["Bedding"], ["Lamp and rug"], ["Colour card"]]],
      ["photo", "Reference", false, true],
      ["action", "Action items", true, true, null, [["Move the products", "", ""], ["Retouch", "", ""]]]]}
  ]$j$;
  v_types jsonb := '{"text": "Long text", "place": "Short text", "points": "Table", "decide": "Table", "action": "Table", "table": "Table", "date": "Date", "photo": "File", "file": "File", "sign": "Signature"}';
  v_cols  jsonb := '{"points": [["Topic", "Text"], ["Notes", "Text"]], "decide": [["Decision", "Text"]], "action": [["What", "Text"], ["Who", "Person"], ["Due", "Date"]]}';
  v_form   jsonb;
  v_fields jsonb;
  v_clean  jsonb;
BEGIN
  FOR v_form IN SELECT x FROM jsonb_array_elements(v_forms) WITH ORDINALITY u(x, n) ORDER BY n LOOP
    CONTINUE WHEN EXISTS (SELECT 1 FROM public.mkt_minutes_templates t WHERE lower(t.name) = lower(v_form ->> 'name'));
    -- What every template keeps, on the page's top: what it is called, its project, who was there.
    v_fields := jsonb_build_array(
        jsonb_build_object('id', 'title', 'name', v_form ->> 'name', 'type', 'Title', 'pic', true),
        jsonb_build_object('id', 'project', 'name', 'Project (from Projects)', 'type', 'Project link', 'pic', true, 'lock', true),
        jsonb_build_object('id', 'people', 'name', 'Attendees', 'type', 'People', 'pic', true, 'lock', true))
      || (SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
                   'id', 'p' || left(md5((v_form ->> 'name') || p.n), 11), 'name', p.x ->> 1, 'type', v_types ->> (p.x ->> 0), 'req', p.x -> 2, 'pic', p.x -> 3,
                   'ask', CASE WHEN p.x ->> 0 IN ('points', 'decide', 'action', 'place', 'photo', 'file') THEN p.x ->> 0 END,
                   'cols', (SELECT jsonb_agg(jsonb_build_object('name', c ->> 0, 'type', c ->> 1) ORDER BY i)
                              FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p.x -> 4) = 'array' THEN p.x -> 4 ELSE v_cols -> (p.x ->> 0) END) WITH ORDINALITY y(c, i)),
                   'rows', CASE WHEN jsonb_typeof(p.x -> 5) = 'array' THEN p.x -> 5 END)) ORDER BY p.n)
            FROM jsonb_array_elements(v_form -> 'parts') WITH ORDINALITY p(x, n));
    v_clean := public.mkt_minutes_check(v_fields, jsonb_build_object('pic', v_form -> 'pic'), false);
    INSERT INTO public.mkt_minutes_templates (name, icon, fields, rules, sort)
    VALUES (v_form ->> 'name', v_form ->> 'icon', v_clean -> 'fields', v_clean -> 'rules', coalesce((SELECT max(sort) FROM public.mkt_minutes_templates), 0) + 1);
  END LOOP;
END
$do$;

-- ── Who may call what ───────────────────────────────────────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.mkt_minutes_own_link() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_minutes_hold(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_minutes_ids(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_minutes_on_top(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_minutes_tell(uuid, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_pic_minutes_file(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_minutes_pic(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_minutes_other_pic(public.mkt_minutes, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_minutes_bury(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_minutes_own_link(), public.mkt_minutes_hold(text), public.mkt_minutes_ids(jsonb), public.mkt_minutes_on_top(jsonb),
  public.mkt_minutes_tell(uuid, text, text, text), public.mkt_pic_minutes_file(text, text), public.mkt_minutes_pic(jsonb),
  public.mkt_minutes_other_pic(public.mkt_minutes, jsonb), public.mkt_minutes_bury(uuid) TO service_role;

REVOKE ALL ON FUNCTION public.mkt_minutes_whole(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_minutes_list() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_minutes_write(uuid, integer, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_minutes_finish(uuid, integer, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_minutes_unsend(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_minutes_link(uuid, uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_minutes_task(uuid, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_minutes_remove(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_minutes_restore(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_minutes_form_save(uuid, integer, jsonb, boolean, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_minutes_form_copy(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_minutes_whole(text), public.mkt_minutes_list(), public.mkt_minutes_write(uuid, integer, jsonb),
  public.mkt_minutes_finish(uuid, integer, jsonb), public.mkt_minutes_unsend(uuid), public.mkt_minutes_link(uuid, uuid, boolean), public.mkt_minutes_task(uuid, text, uuid),
  public.mkt_minutes_remove(uuid), public.mkt_minutes_restore(uuid), public.mkt_minutes_form_save(uuid, integer, jsonb, boolean, uuid),
  public.mkt_minutes_form_copy(uuid, uuid) TO authenticated;

-- The PIC's, by name: a stranger with the code of their link, which each asks for itself.
REVOKE ALL ON FUNCTION public.mkt_pic_minutes(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.mkt_pic_minutes_answer(text, text, text, text, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mkt_pic_minutes(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_pic_minutes_answer(text, text, text, text, timestamptz) TO anon, authenticated;

-- ── Its page ────────────────────────────────────────────────────────────────────────────────────────────────────────
INSERT INTO public.permission_page_tabs (page, tab_id) VALUES ('/marketing/meeting-minutes/[id]', 'mkt.projects') ON CONFLICT DO NOTHING;

NOTIFY pgrst, 'reload schema';

COMMIT;
