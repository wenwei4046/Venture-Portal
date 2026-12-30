-- 20261231050000_marketing_work_tags.sql
-- 2026-12-31 — Marketing › a task (the user, of its Note: "i need here to have a function put @ can tag people or can select file from library"; of its parts: "select the
-- single task or the whole sub task to assign other people to do").
--
-- 1. @ IN WHAT IS WRITTEN ON A TASK. The words stay words — "@Aina", "@Raya poster.jpg" — so the client's link, a PDF, an AI read them as they are; which person or
--    which file of the Library that is stands beside them:
--   mkt_work_marks                                    NEW table   function-only
--   mkt_work_mark(uuid,uuid,integer,text,jsonb)       NEW   keeps what a field's words name, once they are saved there; whoever is named hears of it (type `tag`)
--   mkt_work_marks_of(uuid)                           NEW   a task's, for its page
--   mkt_buddy_calls()                                 a `tag` is brought by the buddy of whoever wrote it, as a comment is
-- 2. A STAGE THAT ASKS FOR NOTHING BY NAME HAS A NOTE AND FILES: each may be given to somebody else, as a field may.
--   mkt_subtask_add(uuid,text,uuid,date,text)         p_field 'Note' or 'File' there; what was typed goes along
--   mkt_subtask_into_field(uuid)                      and the answer comes back into the note, or among the files
--
-- By statements swapped in production's bodies (md5(prosrc) without \r, read 2026-12-31):
--   mkt_buddy_calls()        696ee237d19930f69fe54983a5a69288     mkt_subtask_add(…)   ff9889f3b7db0f3e51d290c6d648cdf9
--   mkt_subtask_into_field   cc532723b604ec4bcb98fd29c36a9e5a
-- Safe to run twice. PGlite: tests/member-sql/validate-marketing-work-tags.mjs.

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

-- ── 1. Who and what the words of a task name ──

CREATE TABLE IF NOT EXISTS public.mkt_work_marks (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.mkt_projects(id) ON DELETE CASCADE,
  -- Where it was written: a stage — or a sub-task of it — and the field, '' for its note.
  stage_idx  integer NOT NULL,
  sub_id     uuid,
  field      text NOT NULL,
  kind       text NOT NULL CHECK (kind IN ('person', 'file')),
  -- hr_staff_costs or mkt_lib_files, by its kind: it holds neither back.
  ref        uuid NOT NULL,
  -- As it stands behind the @.
  said       text NOT NULL CHECK (length(said) BETWEEN 1 AND 80),
  created_by uuid,
  told_at    timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS mkt_work_marks_once ON public.mkt_work_marks (project_id, stage_idx, coalesce(sub_id, project_id), field, kind, ref, said);
ALTER TABLE public.mkt_work_marks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mkt_work_marks FROM PUBLIC, anon, authenticated;
COMMENT ON TABLE public.mkt_work_marks IS 'Whom and which Library file an @ in the words of a task means (2026-12-31). The words themselves are the task''s.';
SELECT public.audit_register('mkt_work_marks', 'Marketing @ in a task', 'Marketing', '{}', 'none', p_reason => 'Which person or Library file an @ in a task''s words means; the words are the task''s own.');

CREATE OR REPLACE FUNCTION public.mkt_work_marks_of(p_project uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  -- The same words said of two files: the one said last.
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object('k', x.kind, 'id', x.ref, 'as', x.said) ORDER BY x.said)
      FROM (SELECT DISTINCT ON (k.kind, k.said) k.kind, k.ref, k.said
              FROM public.mkt_work_marks k
             WHERE k.project_id = p_project
               AND (k.kind = 'person' OR EXISTS (SELECT 1 FROM public.mkt_lib_files f JOIN public.mkt_lib_live() l ON l.dir = f.folder_id
                                                  WHERE f.id = k.ref AND f.trashed_at IS NULL))
             ORDER BY k.kind, k.said, k.told_at DESC, k.id) x), '[]'::jsonb);
END
$fn$;

CREATE OR REPLACE FUNCTION public.mkt_work_mark(p_project uuid, p_sub uuid, p_stage integer, p_field text, p_marks jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  -- Words are always one's own, whomever one works for.
  v_me    uuid := public.mkt_me_own();
  v_field text := left(coalesce(p_field, ''), 200);
  v_p     public.mkt_projects;
  v_has   uuid;
  v_work  jsonb;
  v_words text;
  v_code  text;
  v_name  text;
  v_new   uuid;
  v_as    text;
  m       record;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Working on a task is not open to your account.');
  SELECT * INTO v_p FROM public.mkt_projects WHERE id = p_project AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That task is not there.' USING ERRCODE = 'P0002';
  END IF;
  IF p_sub IS NULL THEN
    SELECT s.owner_staff, s.work, v_p.track_id, v_p.title INTO v_has, v_work, v_code, v_name FROM public.mkt_stages s WHERE s.project_id = v_p.id AND s.idx = p_stage;
  ELSE
    SELECT t.assignee, t.work, t.code, t.title INTO v_has, v_work, v_code, v_name FROM public.mkt_subtasks t WHERE t.id = p_sub AND t.project_id = v_p.id AND t.stage_idx = p_stage;
  END IF;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That is not there any more.' USING ERRCODE = 'P0002';
  END IF;
  IF (v_me IS NULL OR v_has IS DISTINCT FROM v_me) AND NOT coalesce(public.has_any_action(ARRAY['marketing.manage']), false) THEN
    RAISE EXCEPTION 'This is not yours to write in.' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_marks) IS DISTINCT FROM 'array' OR jsonb_array_length(p_marks) > 30 THEN
    RAISE EXCEPTION 'At most 30 at a time.' USING ERRCODE = '22023';
  END IF;
  v_words := CASE WHEN v_field = '' THEN v_work ->> 'notes' ELSE v_work -> 'vals' ->> v_field END;

  FOR m IN SELECT DISTINCT e ->> 'k' AS k, (e ->> 'id')::uuid AS id, btrim(e ->> 'as') AS said FROM jsonb_array_elements(p_marks) e LOOP
    v_as := m.said;
    -- Only what stands in the words as they are kept.
    CONTINUE WHEN coalesce(length(v_as), 0) NOT BETWEEN 1 AND 80 OR strpos(lower(coalesce(v_words, '')), '@' || lower(v_as)) = 0;
    IF m.k = 'person' THEN
      CONTINUE WHEN NOT EXISTS (SELECT 1 FROM public.mkt_roster() r WHERE r.staff_id = m.id);
    ELSIF m.k = 'file' THEN
      CONTINUE WHEN NOT EXISTS (SELECT 1 FROM public.mkt_lib_files f WHERE f.id = m.id AND f.trashed_at IS NULL);
    ELSE
      CONTINUE;
    END IF;
    v_new := NULL;
    -- Taken out and put in again within ten minutes, it is the same one: nobody is told twice.
    INSERT INTO public.mkt_work_marks AS w (project_id, stage_idx, sub_id, field, kind, ref, said, created_by)
    VALUES (v_p.id, p_stage, p_sub, v_field, m.k, m.id, v_as, auth.uid())
    ON CONFLICT (project_id, stage_idx, (coalesce(sub_id, project_id)), field, kind, ref, said)
      DO UPDATE SET told_at = now(), created_by = excluded.created_by WHERE w.told_at < now() - interval '10 minutes'
    RETURNING w.id INTO v_new;
    IF m.k = 'person' AND v_new IS NOT NULL THEN
      INSERT INTO public.app_notifications (user_id, kind, title, body, ref_kind, ref_id, data)
      SELECT u.id, 'marketing', left(public.mkt_own_name() || ' named you in ' || CASE WHEN v_field = '' THEN 'the note' ELSE v_field END, 200),
             left(v_code || ' · ' || v_name || ': ' || regexp_replace(v_words, '\s+', ' ', 'g'), 400), 'mkt_project', v_code,
             jsonb_build_object('type', 'tag', 'track', v_code, 'by', v_me, 'who', public.mkt_own_name())
        FROM public.hr_staff_costs h
        JOIN public.users u ON u.id = h.user_id
       WHERE h.id = m.id AND u.is_active AND u.id IS DISTINCT FROM auth.uid();
    END IF;
  END LOOP;
  RETURN public.mkt_work_marks_of(v_p.id);
END
$fn$;

SELECT pg_temp.swap_check('public.mkt_buddy_calls()',
  $q$WHEN 'chat' THEN true$q$,
  $q$WHEN 'chat' THEN true WHEN 'tag' THEN true$q$);
SELECT pg_temp.swap_check('public.mkt_buddy_calls()',
  $q$n.data ->> 'type' IN ('comment', 'chat') THEN n.id::text$q$,
  $q$n.data ->> 'type' IN ('comment', 'chat', 'tag') THEN n.id::text$q$);

-- ── 2. The note, or the files, of a stage given to somebody else ──

SELECT pg_temp.swap_check('public.mkt_subtask_add(uuid,text,uuid,date,text)',
  $q$IF v_ask IS NULL THEN
      RAISE EXCEPTION '"%" is not on this stage.', v_field USING ERRCODE = 'P0002';
    END IF;$q$,
  $q$-- A stage that asks for nothing by name has a note and files of its own (2026-12-31): each goes as a field does.
    IF v_ask IS NULL AND v_field IN ('Note', 'File') AND NOT EXISTS (
         SELECT 1 FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_s.spec -> 'form') = 'array' THEN v_s.spec -> 'form' ELSE '[]'::jsonb END) f WHERE f ->> 'type' <> 'Note') THEN
      v_ask := jsonb_build_object('label', v_field, 'type', CASE v_field WHEN 'Note' THEN 'Text' ELSE 'File' END, 'own', true);
    END IF;
    IF v_ask IS NULL THEN
      RAISE EXCEPTION '"%" is not on this stage.', v_field USING ERRCODE = 'P0002';
    END IF;$q$);
SELECT pg_temp.swap_check('public.mkt_subtask_add(uuid,text,uuid,date,text)',
  $q$v_files := CASE WHEN jsonb_typeof(v_s.work -> 'files') = 'array' THEN v_s.work -> 'files' ELSE '[]'::jsonb END;$q$,
  $q$v_files := CASE WHEN jsonb_typeof(v_s.work -> 'files') = 'array' THEN v_s.work -> 'files' ELSE '[]'::jsonb END;
    IF v_ask -> 'own' = 'true'::jsonb AND v_field = 'Note' AND btrim(coalesce(v_s.work ->> 'notes', '')) <> '' THEN
      v_vals := v_vals || jsonb_build_object('Note', v_s.work ->> 'notes');
    ELSIF v_ask -> 'own' = 'true'::jsonb AND v_field = 'File' THEN
      v_files := coalesce((SELECT jsonb_agg(f || '{"field": "File"}'::jsonb ORDER BY o) FROM jsonb_array_elements(v_files) WITH ORDINALITY AS a(f, o)), '[]'::jsonb);
    END IF;$q$);
SELECT pg_temp.swap_check('public.mkt_subtask_add(uuid,text,uuid,date,text)',
  $q$SET work = work || jsonb_build_object('vals', v_vals - v_field,$q$,
  $q$SET work = work || CASE WHEN v_ask -> 'own' = 'true'::jsonb AND v_field = 'Note' THEN '{"notes": ""}'::jsonb ELSE '{}'::jsonb END || jsonb_build_object('vals', v_vals - v_field,$q$);

SELECT pg_temp.swap_check('public.mkt_subtask_into_field(uuid)',
  $q$WHERE s.project_id = v_t.project_id AND s.idx = v_t.stage_idx;$q$,
  $q$WHERE s.project_id = v_t.project_id AND s.idx = v_t.stage_idx;
  -- The stage's own note, or its own files (2026-12-31): back where they stand without a name.
  IF v_t.ask -> 'own' = 'true'::jsonb THEN
    UPDATE public.mkt_stages g
       SET work = g.work || jsonb_build_object(
             'vals', (g.work -> 'vals') - v_t.field,
             'notes', CASE WHEN v_t.field = 'Note' THEN concat_ws(E'\n', nullif(btrim(g.work ->> 'notes'), ''), nullif(g.work -> 'vals' ->> 'Note', '')) ELSE g.work ->> 'notes' END,
             'links', CASE WHEN v_t.field = 'File' AND g.work -> 'vals' ->> 'File' <> '' AND NOT g.work -> 'links' @> jsonb_build_array(jsonb_build_object('url', g.work -> 'vals' ->> 'File'))
                           THEN g.work -> 'links' || jsonb_build_array(jsonb_build_object('url', g.work -> 'vals' ->> 'File', 'label', '')) ELSE g.work -> 'links' END,
             'files', coalesce((SELECT jsonb_agg(CASE WHEN f ->> 'field' = v_t.field THEN f || '{"field": null}'::jsonb ELSE f END ORDER BY o)
                                  FROM jsonb_array_elements(g.work -> 'files') WITH ORDINALITY AS c(f, o)), '[]'::jsonb))
     WHERE g.project_id = v_t.project_id AND g.idx = v_t.stage_idx;
  END IF;$q$);

REVOKE ALL ON FUNCTION public.mkt_work_mark(uuid, uuid, integer, text, jsonb), public.mkt_work_marks_of(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_work_mark(uuid, uuid, integer, text, jsonb), public.mkt_work_marks_of(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
