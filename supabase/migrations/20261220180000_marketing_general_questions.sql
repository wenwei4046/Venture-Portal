-- Marketing — the user's *General Question* list (2026-12-20; "最后2题不用管，其他都做"). Four of its five need the database:
--
--   开了 Task 不能删掉            whoever opened a quick or recurring task deletes it (mkt_may_delete), and takes back a
--                                delete of their own; a product project and its deliverables stay the managers'.
--   不能看回去自己的 Task          mkt_done_tasks(mine) — finished tasks, the caller's or Marketing's, read only
--                                (My Space's table, and /marketing/tasks: "希望可以有一个地方可以看 Done Task").
--   存放 Ideation 的地方           mkt_ideas, mkt_ideas_list(), mkt_idea_save(), mkt_idea_delete() — /marketing/ideas.
--   Done Task 之后 Notify 某个人   mkt_projects.notify_done, mkt_task_notify(), told by mkt_advance as the task closes.
--
-- (Senior 看 Junior 的 Task — /marketing/team — reads mkt_board(), which every holder of Marketing · View reads already.)
--
-- mkt_project_delete, mkt_project_restore, mkt_advance: one statement or a few swapped in PRODUCTION's bodies (read
-- 2026-12-20: md5(prosrc) 06dd0a3cac56b78adecb1ad5fbed6184, 9ae2f00c0d3803839e95d51c24a8931d,
-- 61aba8c551ec791aa7071c856e73dafd), each there exactly once, else the migration stops. Safe to run twice.
-- PGlite: tests/member-sql/validate-marketing-general-questions.mjs.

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

-- ── 1. A task deleted by whoever opened it ──────────────────────────────────────────────────────────────────────

-- A manager deletes anything; whoever opened a quick or recurring task (its owner, or the login that made it) theirs.
CREATE OR REPLACE FUNCTION public.mkt_may_delete(p_id uuid)
RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_me uuid := public.mkt_me_staff();
BEGIN
  IF auth.uid() IS NOT NULL AND coalesce(public.has_any_action(ARRAY['marketing.create', 'marketing.edit']), false)
     AND EXISTS (SELECT 1 FROM public.mkt_projects p
                  WHERE p.id = p_id AND p.kind IN ('quick', 'recurring')
                    AND (p.created_by = auth.uid() OR (v_me IS NOT NULL AND p.owner_staff = v_me))) THEN
    RETURN;
  END IF;
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'Only whoever opened a task, or Marketing''s managers, may delete it.');
END
$fn$;

-- Undo: a manager, or whoever deleted that batch themselves.
CREATE OR REPLACE FUNCTION public.mkt_may_restore(p_batch uuid)
RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF auth.uid() IS NOT NULL AND coalesce(public.has_any_action(ARRAY['marketing.create', 'marketing.edit']), false)
     AND EXISTS (SELECT 1 FROM public.mkt_projects p WHERE p.deleted_batch = p_batch AND p.deleted_by = auth.uid()) THEN
    RETURN;
  END IF;
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'Only whoever deleted it, or Marketing''s managers, may put it back.');
END
$fn$;

REVOKE ALL ON FUNCTION public.mkt_may_delete(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_may_restore(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_may_delete(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_may_restore(uuid) TO service_role;

SELECT pg_temp.swap_check('public.mkt_project_delete(uuid)',
  $q$PERFORM public.mkt_need(ARRAY['marketing.manage'], 'Only Marketing''s managers delete projects.');$q$,
  $q$PERFORM public.mkt_may_delete(p_id);$q$);
SELECT pg_temp.swap_check('public.mkt_project_restore(uuid)',
  $q$PERFORM public.mkt_need(ARRAY['marketing.manage'], 'Only Marketing''s managers delete projects.');$q$,
  $q$PERFORM public.mkt_may_restore(p_batch);$q$);

-- ── 2. Finished tasks ───────────────────────────────────────────────────────────────────────────────────────────

-- Finished tasks, the newest first. The caller's: a task done that they opened or worked on, and one still running whose
-- every part of theirs is done. p_mine false: every task done in Marketing beside them (`mine` says which are theirs). Never a series' pattern (its runs are the work), a cancelled or a deleted one.
CREATE OR REPLACE FUNCTION public.mkt_done_tasks(p_mine boolean)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_me uuid := public.mkt_me_staff();
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  IF v_me IS NULL AND p_mine THEN
    RETURN '[]'::jsonb;
  END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object('id', z.id, 'trackId', z.track_id, 'title', z.title, 'sub', z.sub, 'emoji', z.emoji,
                       'closed', z.closed, 'day', (z.at AT TIME ZONE 'Asia/Kuala_Lumpur')::date, 'parts', z.parts, 'mine', z.mine,
                       'who', z.who, 'whoTitle', z.who_title)
                     ORDER BY z.at DESC, z.id)
      FROM (
        SELECT p.id, p.track_id, p.title, b.name AS sub, b.emoji, p.status = 'done' AS closed,
               CASE WHEN p.status = 'done' THEN coalesce(p.done_at, p.updated_at) ELSE greatest(st.at, su.at) END AS at,
               coalesce(st.parts, '[]'::jsonb) || coalesce(su.parts, '[]'::jsonb) AS parts,
               (st.n + su.n > 0 OR coalesce(p.owner_staff = v_me, false)) AS mine, o.employee_name AS who, ti.name AS who_title
          FROM public.mkt_projects p
          JOIN public.mkt_subsidiaries b ON b.id = p.subsidiary_id
          LEFT JOIN LATERAL (SELECT jsonb_agg(s.name ORDER BY s.idx) FILTER (WHERE s.status = 'done') AS parts, max(s.done_at) AS at,
                                    count(*) FILTER (WHERE s.status <> 'done') AS open, count(*) AS n
                               FROM public.mkt_stages s WHERE s.project_id = p.id AND s.owner_staff = v_me) st ON true
          LEFT JOIN LATERAL (SELECT jsonb_agg(t.title ORDER BY t.created_at) FILTER (WHERE t.status = 'approved') AS parts,
                                    max(t.updated_at) FILTER (WHERE t.status = 'approved') AS at,
                                    count(*) FILTER (WHERE t.status <> 'approved') AS open, count(*) AS n
                               FROM public.mkt_subtasks t WHERE t.project_id = p.id AND t.assignee = v_me) su ON true
          LEFT JOIN public.hr_staff_costs o ON o.id = p.owner_staff
          LEFT JOIN public.titles ti ON ti.id = o.title_id
         WHERE p.deleted_at IS NULL AND p.status <> 'cancelled' AND NOT (p.kind = 'recurring' AND p.series_id IS NULL)
           AND (NOT p_mine OR st.n + su.n > 0 OR p.owner_staff = v_me)
           AND (p.status = 'done' OR (st.n + su.n > 0 AND st.open + su.open = 0))
         ORDER BY 7 DESC, p.id
         LIMIT CASE WHEN p_mine THEN 300 ELSE 2000 END) z), '[]'::jsonb);
END
$fn$;

REVOKE ALL ON FUNCTION public.mkt_done_tasks(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_done_tasks(boolean) TO authenticated;

-- ── 3. The Ideation Bank ────────────────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.mkt_ideas (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title         text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 140),
  note          text NOT NULL DEFAULT '' CHECK (length(note) <= 4000),
  link          text CHECK (length(link) <= 500),
  subsidiary_id uuid REFERENCES public.mkt_subsidiaries(id),
  author_name   text NOT NULL CHECK (length(author_name) <= 120),
  created_by    uuid NOT NULL REFERENCES public.users(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz,
  deleted_by    uuid REFERENCES public.users(id)
);
CREATE INDEX IF NOT EXISTS mkt_ideas_live ON public.mkt_ideas (created_at DESC) WHERE deleted_at IS NULL;
ALTER TABLE public.mkt_ideas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mkt_ideas FROM PUBLIC, anon, authenticated;
SELECT public.audit_register('mkt_ideas', 'Marketing ideas', 'Marketing', '{marketing}', 'all', p_keys => '{id}', p_labels => '{title}');

-- Every idea, the newest first; `mine` those the caller may change (their own, and a manager every one).
CREATE OR REPLACE FUNCTION public.mkt_ideas_list()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_all boolean;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  v_all := coalesce(public.has_any_action(ARRAY['marketing.manage']), false);
  RETURN jsonb_build_object(
    'ideas', coalesce((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'title', i.title, 'note', i.note, 'link', i.link,
                                'sub', i.subsidiary_id, 'by', i.author_name, 'day', (i.created_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date,
                                'mine', v_all OR i.created_by = auth.uid()) ORDER BY i.created_at DESC, i.id)
                         FROM public.mkt_ideas i WHERE i.deleted_at IS NULL), '[]'::jsonb),
    'subs', coalesce((SELECT jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'emoji', s.emoji) ORDER BY s.sort_order, s.name)
                        FROM public.mkt_subsidiaries s WHERE s.active), '[]'::jsonb));
END
$fn$;

-- An idea written down (p_id null) or changed: whoever wrote it, or a manager.
CREATE OR REPLACE FUNCTION public.mkt_idea_save(p_id uuid, p_title text, p_note text, p_link text, p_sub uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_title text := btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g'));
  v_note  text := btrim(coalesce(p_note, ''));
  v_link  text := nullif(btrim(coalesce(p_link, '')), '');
  v_i     public.mkt_ideas;
  v_id    uuid;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.create', 'marketing.edit'], 'Your account cannot write ideas.');
  IF length(v_title) NOT BETWEEN 1 AND 140 THEN
    RAISE EXCEPTION 'Give the idea a title of at most 140 characters.' USING ERRCODE = '22023';
  END IF;
  IF length(v_note) > 4000 THEN
    RAISE EXCEPTION 'Keep the idea to at most 4,000 characters.' USING ERRCODE = '22023';
  END IF;
  IF v_link IS NOT NULL AND (length(v_link) > 500 OR v_link !~* '^https?://\S+$') THEN
    RAISE EXCEPTION 'The link starts with https:// and has no spaces.' USING ERRCODE = '22023';
  END IF;
  IF p_sub IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.mkt_subsidiaries s WHERE s.id = p_sub) THEN
    RAISE EXCEPTION 'That subsidiary is not there.' USING ERRCODE = '22023';
  END IF;
  IF p_id IS NULL THEN
    INSERT INTO public.mkt_ideas (title, note, link, subsidiary_id, author_name, created_by)
    VALUES (v_title, v_note, v_link, p_sub, public.mkt_actor(), auth.uid()) RETURNING id INTO v_id;
    RETURN v_id;
  END IF;
  SELECT * INTO v_i FROM public.mkt_ideas WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR v_i.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'That idea is not there any more.' USING ERRCODE = 'P0002';
  END IF;
  IF v_i.created_by IS DISTINCT FROM auth.uid() THEN
    PERFORM public.mkt_need(ARRAY['marketing.manage'], 'Only whoever wrote an idea, or Marketing''s managers, may change it.');
  END IF;
  UPDATE public.mkt_ideas SET title = v_title, note = v_note, link = v_link, subsidiary_id = p_sub, updated_at = now() WHERE id = p_id;
  RETURN p_id;
END
$fn$;

CREATE OR REPLACE FUNCTION public.mkt_idea_delete(p_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_i public.mkt_ideas;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.create', 'marketing.edit'], 'Your account cannot delete ideas.');
  SELECT * INTO v_i FROM public.mkt_ideas WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR v_i.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'That idea is not there any more.' USING ERRCODE = 'P0002';
  END IF;
  IF v_i.created_by IS DISTINCT FROM auth.uid() THEN
    PERFORM public.mkt_need(ARRAY['marketing.manage'], 'Only whoever wrote an idea, or Marketing''s managers, may delete it.');
  END IF;
  UPDATE public.mkt_ideas SET deleted_at = now(), deleted_by = auth.uid() WHERE id = p_id;
END
$fn$;

REVOKE ALL ON FUNCTION public.mkt_ideas_list() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_idea_save(uuid, text, text, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_idea_delete(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_ideas_list() TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_idea_save(uuid, text, text, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_idea_delete(uuid) TO authenticated;

-- ── 4. Who is told once a task is done ──────────────────────────────────────────────────────────────────────────

ALTER TABLE public.mkt_projects ADD COLUMN IF NOT EXISTS notify_done uuid[] NOT NULL DEFAULT '{}';

-- Set by the task's owner or a manager, while it is not done; a recurring task's is its series', for every run.
CREATE OR REPLACE FUNCTION public.mkt_task_notify(p_project uuid, p_people uuid[])
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_p      public.mkt_projects;
  v_people uuid[] := ARRAY(SELECT DISTINCT x FROM unnest(coalesce(p_people, '{}'::uuid[])) x WHERE x IS NOT NULL);
  v_me     uuid := public.mkt_me_staff();
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.create', 'marketing.edit', 'marketing.manage'], 'Your account cannot change tasks.');
  SELECT * INTO v_p FROM public.mkt_projects WHERE id = p_project;
  IF FOUND AND v_p.series_id IS NOT NULL THEN
    SELECT * INTO v_p FROM public.mkt_projects WHERE id = v_p.series_id;
  END IF;
  IF v_p.id IS NULL OR v_p.deleted_at IS NOT NULL OR v_p.kind = 'product' THEN
    RAISE EXCEPTION 'That task is not there.' USING ERRCODE = 'P0002';
  END IF;
  IF v_p.created_by IS DISTINCT FROM auth.uid() AND (v_me IS NULL OR v_p.owner_staff IS DISTINCT FROM v_me) THEN
    PERFORM public.mkt_need(ARRAY['marketing.manage'], 'Only whoever opened the task, or Marketing''s managers, say who is told.');
  END IF;
  IF v_p.status IN ('done', 'cancelled') THEN
    RAISE EXCEPTION 'This task is closed.' USING ERRCODE = '22023';
  END IF;
  IF cardinality(v_people) > 20 THEN
    RAISE EXCEPTION 'At most 20 people are told.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(v_people) x WHERE NOT EXISTS (SELECT 1 FROM public.mkt_roster() r WHERE r.staff_id = x)) THEN
    RAISE EXCEPTION 'Somebody picked is not on Marketing''s team.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.mkt_projects SET notify_done = v_people WHERE id = v_p.id;
END
$fn$;

REVOKE ALL ON FUNCTION public.mkt_task_notify(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_task_notify(uuid, uuid[]) TO authenticated;

-- Told as the task closes, beside its template's own 🏁 (each person once).
SELECT pg_temp.swap_check('public.mkt_advance(uuid)', $q$v_n    integer := 0;$q$, $q$v_n    integer := 0;
  v_told uuid[] := '{}';$q$);
SELECT pg_temp.swap_check('public.mkt_advance(uuid)', $q$v_n := v_n + 1;$q$, $q$v_n := v_n + 1;
        v_told := v_told || v_who;$q$);
SELECT pg_temp.swap_check('public.mkt_advance(uuid)',
  $q$PERFORM public.mkt_log(v_p.id, 'closed', p_data => jsonb_build_object('xp', 60, 'told', v_n));$q$,
  $q$FOR v_who IN
      SELECT DISTINCT r.staff_id FROM public.mkt_roster() r
       WHERE r.staff_id = ANY (coalesce((SELECT x.notify_done FROM public.mkt_projects x WHERE x.id = coalesce(v_p.series_id, v_p.id)), '{}'::uuid[]))
         AND r.staff_id <> ALL (v_told)
    LOOP
      CONTINUE WHEN v_who IS NOT DISTINCT FROM public.mkt_me_staff();
      PERFORM public.mkt_notify(v_who, v_p.id, left('🏁 Done: ' || v_p.title, 200), v_p.track_id || ' · ' || v_p.title, 'done');
      v_n := v_n + 1;
    END LOOP;
    PERFORM public.mkt_log(v_p.id, 'closed', p_data => jsonb_build_object('xp', 60, 'told', v_n));$q$);

-- The task page reads who is told (the wrapper of 20261117120000, its body as production's, one key added).
CREATE OR REPLACE FUNCTION public.mkt_project(p_key text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
AS $fn$
DECLARE
  v jsonb;
BEGIN
  IF public.mkt_key_deleted(p_key) THEN
    PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
    RETURN NULL;
  END IF;
  v := public.mkt_project_rows(p_key);
  IF v IS NULL OR jsonb_typeof(v -> 'project') IS DISTINCT FROM 'object' THEN
    RETURN v;
  END IF;
  RETURN jsonb_set(v, '{project,notifyDone}', coalesce((
    SELECT to_jsonb(s.notify_done) FROM public.mkt_projects p JOIN public.mkt_projects s ON s.id = coalesce(p.series_id, p.id)
     WHERE p.id = (v -> 'project' ->> 'id')::uuid), '[]'::jsonb));
END
$fn$;
REVOKE ALL ON FUNCTION public.mkt_project(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_project(text) TO authenticated;

-- ── The three new pages, on the Projects tab ──────────────────────────────────────────────────────────────────────

INSERT INTO public.permission_page_tabs (page, tab_id) VALUES
  ('/marketing/ideas', 'mkt.projects'), ('/marketing/team', 'mkt.projects'), ('/marketing/tasks', 'mkt.projects')
ON CONFLICT DO NOTHING;

NOTIFY pgrst, 'reload schema';

COMMIT;
