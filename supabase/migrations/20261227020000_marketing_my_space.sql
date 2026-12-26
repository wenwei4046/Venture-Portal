-- 20261227020000_marketing_my_space.sql
-- 2026-12-27 — Marketing View v2, PR 3: My Space by status and by week (docs/design_handoff_marketing_view_v2/notes/02).
--
--   1. WHAT THE BOARD DOES NOT SAY about one person's work — mkt_space_work: which tasks they had a hand in (the trail:
--      *Following* and *Done* are theirs), what still has to be filled in on what they have now (the card says *Continue*,
--      or hands it on), who passed it to them, and the last nudge on every running task. One's own; anybody's on the team
--      for a manager. It reads the trail by who acted, so that has an index.
--   2. NUDGE IS FOR WHOEVER WAITS, not only a manager (note 02): the task's owner, whoever handed in what waits for a yes,
--      whoever does a later stage or says yes later. Still once an hour per person and task, still one line on the trail.
--      A sub-task is nudged by itself — whoever gave it nudges its person, and once sent its person nudges them.
--   3. THE MENU'S COUNT is the Assigned lane's: what was given to me and I have not accepted.
--   4. A SUB-TASK PASSED ON IS NEW TO ITS PERSON: the four working hours to accept it run from that moment (the board and
--      the task's page say when), not from the day it was first given.
--   5. A STEP IS FOR THE STAGE THAT WAS SEEN — mkt_stage_step: the page says which stage, version and approval its card
--      showed; handed on meanwhile, nothing is done (PT409). It asks, then calls the step's own function, which stays as it is.
--
-- Every function that was there starts from PRODUCTION's body, a statement swapped (pg_temp.swap_check — production's own,
-- whitespace-blind, exactly once; read 2026-12-27, md5(prosrc)):
--     mkt_nudge           e09e853007c9a41002d50c96b478ad6d
--     mkt_shell           e0054e5b97c13a4773594cb5d2e7b843
--     mkt_board_rows      769e101f225a57ef948293bb230302b7
--     mkt_project_rows    73fff4df2d2d41e249a8f0ae8c0eb695
-- The app that runs meanwhile calls mkt_nudge(p_project) as before and does not know the rest.
-- Safe to run twice. PGlite: tests/member-sql/validate-marketing-my-space.mjs.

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

-- ── 1. What the board does not say ──────────────────────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS mkt_events_actor ON public.mkt_events (actor_user, project_id);

-- Whose: p_staff; none: one's own — a manager who is nobody on the team (the shared login) opens on the first of it. NULL
-- when p_staff is nobody on the team. p_from: from which day finished tasks count.
CREATE OR REPLACE FUNCTION public.mkt_space_work(p_staff uuid DEFAULT NULL, p_from date DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_from   timestamptz := coalesce(p_from, (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date - 60)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur';
  v_me     uuid := public.mkt_me_staff();
  v_who    uuid := p_staff;
  v_manage boolean;
  v_login  uuid;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  v_manage := coalesce(public.has_any_action(ARRAY['marketing.manage']), false);
  IF v_who IS NULL THEN
    v_who := v_me;
    IF v_manage AND NOT EXISTS (SELECT 1 FROM public.mkt_roster() r WHERE r.staff_id = v_me) THEN
      v_who := coalesce((SELECT r.staff_id FROM public.mkt_roster() r ORDER BY r.first_name, r.staff_id LIMIT 1), v_me);
    END IF;
  ELSIF v_who IS DISTINCT FROM v_me THEN
    IF NOT v_manage THEN
      RAISE EXCEPTION 'Somebody else''s space is the managers'' to open.' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.mkt_roster() r WHERE r.staff_id = v_who) THEN
      RETURN NULL;
    END IF;
  END IF;
  v_login := CASE WHEN v_who IS NOT DISTINCT FROM v_me THEN auth.uid()
                  ELSE (SELECT s.user_id FROM public.hr_staff_costs s WHERE s.id = v_who) END;
  RETURN jsonb_build_object(
    'staff', v_who,
    -- What they had a hand in: opened, worked, said yes to, sent back, passed on or moved. A nudge is none of it. A
    -- sub-task's line is the sub-task's, not its task's.
    'parts', coalesce((
      SELECT jsonb_agg(DISTINCT CASE WHEN e.action LIKE 'subtask%' OR e.action LIKE 'deliver%' THEN e.data ->> 'subtask' ELSE e.project_id::text END)
        FROM public.mkt_events e JOIN public.mkt_projects p ON p.id = e.project_id
       WHERE e.actor_user = v_login AND p.deleted_at IS NULL AND p.status <> 'cancelled' AND (p.status <> 'done' OR p.done_at >= v_from)
         AND e.action IN ('created', 'accepted', 'started', 'submitted', 'completed', 'approved', 'changes', 'picked', 'reassigned', 'moved',
                          'subtask', 'subtask accepted', 'delivered', 'delivery approved', 'delivery returned', 'subtask reassigned', 'subtask moved')), '[]'::jsonb),
    -- What is in their hands now: what still has to be filled in — as handing it on asks — and who passed it to them, when
    -- it did not come from the stage before.
    'hands', coalesce((
      SELECT jsonb_agg(h.x) FROM (
        SELECT jsonb_build_object(
                 'key', p.id, 'missing', to_jsonb(public.mkt_stage_missing(s.spec, s.work)),
                 'open', (SELECT count(*) FROM public.mkt_subtasks t WHERE t.project_id = p.id AND t.stage_idx = s.idx AND t.status <> 'approved'),
                 'from', (SELECT jsonb_build_object('staff', (SELECT h.id FROM public.hr_staff_costs h WHERE h.user_id = e.actor_user
                                                               ORDER BY (h.status = 'active') DESC, h.created_at, h.id LIMIT 1), 'name', e.actor_name)
                            FROM public.mkt_events e
                           -- An approver replaced on it passed nothing on.
                           WHERE e.project_id = p.id AND (e.action = 'reassigned' OR (e.action = 'replaced' AND e.data ->> 'role' = 'owner'))
                             AND e.stage_idx = s.idx AND e.at >= s.entered_at
                           ORDER BY e.at DESC, e.id DESC LIMIT 1)) AS x
          FROM public.mkt_projects p JOIN public.mkt_stages s ON s.project_id = p.id AND s.idx = p.cur
         WHERE p.status = 'active' AND p.deleted_at IS NULL AND s.owner_staff = v_who AND s.status IN ('todo', 'accepted', 'changes')
        UNION ALL
        SELECT jsonb_build_object(
                 'key', t.id, 'missing', to_jsonb(public.mkt_stage_missing(public.mkt_subtask_spec(t.ask), t.work)), 'open', 0,
                 'from', (SELECT jsonb_build_object('staff', (SELECT h.id FROM public.hr_staff_costs h WHERE h.user_id = e.actor_user
                                                               ORDER BY (h.status = 'active') DESC, h.created_at, h.id LIMIT 1), 'name', e.actor_name)
                            FROM public.mkt_events e
                           WHERE e.project_id = t.project_id AND e.action = 'subtask reassigned' AND e.data ->> 'subtask' = t.id::text
                           ORDER BY e.at DESC, e.id DESC LIMIT 1))
          FROM public.mkt_subtasks t JOIN public.mkt_projects p ON p.id = t.project_id
         WHERE p.status = 'active' AND p.deleted_at IS NULL AND p.cur = t.stage_idx AND t.assignee = v_who AND t.status IN ('todo', 'working', 'revising')) h), '[]'::jsonb),
    -- The last nudge on each running task (and sub-task) since its stage came: a bell rings once an hour, and whoever was
    -- nudged sees by whom. One from before it was handed in, answered or passed on was somebody else's.
    'nudges', coalesce((
      SELECT jsonb_agg(jsonb_build_object('key', n.k, 'at', n.at, 'by', n.actor_name, 'to', n.from_to))
        FROM (SELECT DISTINCT ON (coalesce(e.data ->> 'subtask', p.id::text)) coalesce(e.data ->> 'subtask', p.id::text) AS k, e.at, e.actor_name, e.from_to
                FROM public.mkt_projects p
                JOIN public.mkt_stages s ON s.project_id = p.id AND s.idx = p.cur
                JOIN public.mkt_events e ON e.project_id = p.id AND e.action = 'nudged' AND e.stage_idx = s.idx AND e.at >= s.entered_at
               WHERE p.status = 'active' AND p.deleted_at IS NULL
                 AND NOT EXISTS (
                   SELECT 1 FROM public.mkt_events x
                    WHERE x.project_id = p.id AND x.id > e.id
                      AND CASE WHEN e.data ->> 'subtask' IS NULL
                               THEN x.stage_idx = s.idx AND (x.action IN ('submitted', 'approved', 'pic approved', 'changes', 'pic changes', 'reassigned')
                                                             OR (x.action = 'replaced' AND x.data ->> 'role' IN ('owner', 'appr')))
                               ELSE (x.action IN ('delivered', 'delivery returned', 'subtask reassigned') AND x.data ->> 'subtask' = e.data ->> 'subtask')
                                    OR (x.action = 'replaced' AND x.data ->> 'role' = 'subtask' AND x.data ->> 'subtask' = e.data ->> 'title') END)
               ORDER BY coalesce(e.data ->> 'subtask', p.id::text), e.at DESC, e.id DESC) n), '[]'::jsonb));
END
$fn$;

-- ── 2. Nudge, for whoever waits ─────────────────────────────────────────────────────────────────────────────────────

-- Somebody waits for a task when it is theirs, when what they handed in waits for a yes, or when a stage or a yes of
-- theirs is still to come (lib/marketing/space-lanes.ts › waitsFor says the same).
CREATE OR REPLACE FUNCTION public.mkt_waits_on(p_project uuid, p_staff uuid)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN p_staff IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.mkt_projects p
     WHERE p.id = p_project
       AND (p.owner_staff = p_staff
            OR EXISTS (SELECT 1 FROM public.mkt_stages s
                        WHERE s.project_id = p.id AND s.idx >= p.cur
                          AND ((s.owner_staff = p_staff AND (s.idx > p.cur OR s.status = 'review'))
                               OR EXISTS (SELECT 1 FROM jsonb_array_elements(public.mkt_levels_norm(s.appr)) WITH ORDINALITY AS a(l, o)
                                           WHERE p_staff::text = ANY (public.mkt_level_ids(a.l))
                                             AND (s.idx > p.cur OR s.status <> 'review' OR a.o - 1 > s.appr_idx))))));
END
$fn$;

SELECT pg_temp.swap_check('public.mkt_nudge(uuid)',
$q$PERFORM public.mkt_need(ARRAY['marketing.manage'], 'Nudging is not open to your account.');$q$,
$q$PERFORM public.mkt_need(ARRAY['marketing.edit', 'marketing.manage'], 'Nudging is not open to your account.');$q$);
SELECT pg_temp.swap_check('public.mkt_nudge(uuid)',
$q$SELECT s.user_id INTO v_user FROM public.hr_staff_costs s WHERE s.id = v_who;$q$,
$q$IF v_who IS NOT DISTINCT FROM public.mkt_me_staff() THEN
    RAISE EXCEPTION 'It waits for you.' USING ERRCODE = '22023';
  END IF;
  -- Whoever waits for it may, besides a manager (27 Dec 2026).
  IF NOT coalesce(public.has_any_action(ARRAY['marketing.manage']), false) AND NOT public.mkt_waits_on(v_p.id, public.mkt_me_staff()) THEN
    RAISE EXCEPTION 'Only whoever waits for it, or Marketing''s managers, may nudge.' USING ERRCODE = '42501';
  END IF;
  SELECT s.user_id INTO v_user FROM public.hr_staff_costs s WHERE s.id = v_who;$q$);

-- A sub-task: its person, until they have sent it; then whoever gave it, who says yes. Its notice opens the sub-task.
CREATE OR REPLACE FUNCTION public.mkt_subtask_nudge(p_subtask uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_me   uuid := public.mkt_me_staff();
  v_t    public.mkt_subtasks;
  v_p    public.mkt_projects;
  v_s    public.mkt_stages;
  v_who  uuid;
  v_user uuid;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit', 'marketing.manage'], 'Nudging is not open to your account.');
  SELECT * INTO v_t FROM public.mkt_subtasks WHERE id = p_subtask;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That sub-task is not there.' USING ERRCODE = 'P0002';
  END IF;
  -- Locks its task: two nudges at once come one after the other, and the second finds the first.
  v_p := public.mkt_open_project(v_t.project_id);
  SELECT * INTO v_t FROM public.mkt_subtasks WHERE id = p_subtask;
  SELECT * INTO v_s FROM public.mkt_stages WHERE project_id = v_t.project_id AND idx = v_t.stage_idx;
  IF v_t.id IS NULL OR v_t.status = 'approved' OR v_p.cur <> v_t.stage_idx OR v_s.status NOT IN ('todo', 'accepted', 'changes') THEN
    RAISE EXCEPTION 'It is not in anybody''s hands now.' USING ERRCODE = '22023';
  END IF;
  v_who := CASE WHEN v_t.status = 'ready' THEN v_s.owner_staff ELSE v_t.assignee END;
  IF v_who IS NOT DISTINCT FROM v_me THEN
    RAISE EXCEPTION 'It waits for you.' USING ERRCODE = '22023';
  END IF;
  IF NOT coalesce(public.has_any_action(ARRAY['marketing.manage']), false)
     AND NOT coalesce(v_me = v_s.owner_staff OR (v_t.status = 'ready' AND v_me = v_t.assignee), false) THEN
    RAISE EXCEPTION 'Only whoever waits for it, or Marketing''s managers, may nudge.' USING ERRCODE = '42501';
  END IF;
  SELECT s.user_id INTO v_user FROM public.hr_staff_costs s WHERE s.id = v_who;
  IF v_user IS NULL THEN
    RAISE EXCEPTION '% has no login yet.', coalesce(public.mkt_staff_name(v_who), 'Whoever has it') USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.app_notifications n
              WHERE n.user_id = v_user AND n.kind = 'marketing' AND n.ref_id = v_t.code
                AND n.data ->> 'type' = 'nudge' AND n.created_at > now() - interval '1 hour') THEN
    RETURN jsonb_build_object('id', v_p.id, 'who', public.mkt_staff_name(v_who), 'already', true);
  END IF;
  INSERT INTO public.app_notifications (user_id, kind, title, body, ref_kind, ref_id, data)
  SELECT u.id, 'marketing', left(public.mkt_actor() || ' nudged you: ' || v_t.title, 200), left(v_t.code || ' · ' || v_p.title, 400),
         'mkt_project', v_t.code, jsonb_build_object('type', 'nudge', 'track', v_t.code)
    FROM public.users u WHERE u.id = v_user AND u.is_active AND u.id IS DISTINCT FROM auth.uid();
  PERFORM public.mkt_log(v_p.id, 'nudged', v_s.idx, v_s.name, public.mkt_staff_name(v_who),
            p_data => jsonb_build_object('subtask', v_t.id, 'code', v_t.code, 'title', v_t.title));
  RETURN jsonb_build_object('id', v_p.id, 'who', public.mkt_staff_name(v_who), 'already', false);
END
$fn$;

-- ── 3. The menu's count: the Assigned lane's ────────────────────────────────────────────────────────────────────────
-- Its companies' and the Calendar's counts stay what is on the caller's plate, as they were.

SELECT pg_temp.swap_check('public.mkt_shell()',
$q$'myspace', coalesce((v_mine ->> 'turn')::int, 0),$q$,
$q$-- Given to them and not accepted: My Space's Assigned lane (27 Dec 2026) — a sub-task too, whoever has its stage by now.
      'myspace', CASE WHEN v_me IS NULL THEN 0 ELSE
                   (SELECT count(*) FROM public.mkt_stages s JOIN public.mkt_projects p ON p.id = s.project_id AND p.cur = s.idx
                     WHERE s.owner_staff = v_me AND s.status = 'todo' AND p.status = 'active' AND p.deleted_at IS NULL
                       AND NOT (p.kind = 'recurring' AND p.series_id IS NULL) AND coalesce(p.starts_on, v_today) <= v_today)
                 + (SELECT count(*) FROM public.mkt_subtasks t
                      JOIN public.mkt_stages s ON s.project_id = t.project_id AND s.idx = t.stage_idx
                      JOIN public.mkt_projects p ON p.id = t.project_id AND p.cur = s.idx
                     WHERE t.assignee = v_me AND t.status = 'todo' AND s.status IN ('todo', 'accepted', 'changes') AND p.status = 'active'
                       AND p.deleted_at IS NULL AND NOT (p.kind = 'recurring' AND p.series_id IS NULL)
                       AND coalesce(p.starts_on, v_today) <= v_today) END,$q$);

-- ── 4. A sub-task passed on is new to its person ────────────────────────────────────────────────────────────────────
-- When it was given to whoever has it now; none: the day it was made. (A person replaced everywhere is logged by the
-- sub-task's title.)

SELECT pg_temp.swap_check('public.mkt_board_rows(date,date)',
$q$'code', t.code, 'field', t.field, 'acceptedAt', t.accepted_at,$q$,
$q$'code', t.code, 'field', t.field,
                             'givenAt', (SELECT max(e.at) FROM public.mkt_events e
                                          WHERE e.project_id = t.project_id
                                            AND ((e.action = 'subtask reassigned' AND e.data ->> 'subtask' = t.id::text)
                                              OR (e.action = 'replaced' AND e.data ->> 'role' = 'subtask' AND e.data ->> 'subtask' = t.title))),
                             'acceptedAt', t.accepted_at,$q$);
SELECT pg_temp.swap_check('public.mkt_project_rows(text)',
$q$'code', t.code, 'field', t.field, 'ask', t.ask,$q$,
$q$'code', t.code, 'field', t.field,
                             'givenAt', (SELECT max(e.at) FROM public.mkt_events e
                                          WHERE e.project_id = t.project_id
                                            AND ((e.action = 'subtask reassigned' AND e.data ->> 'subtask' = t.id::text)
                                              OR (e.action = 'replaced' AND e.data ->> 'role' = 'subtask' AND e.data ->> 'subtask' = t.title))),
                             'ask', t.ask,$q$);

-- ── 5. A step is for the stage that was seen ────────────────────────────────────────────────────────────────────────

-- p_step: accept, start, submit (p_pick: who takes the next stage), approve, changes (p_reason). p_stage, p_ver: the stage
-- the screen showed and its version; p_level: the approval it waited for (none: whichever). Its task is locked from here on,
-- so what is asked next finds it as it is found here; who may, and all the rest, is the step's own function's to say.
CREATE OR REPLACE FUNCTION public.mkt_stage_step(p_project uuid, p_step text, p_stage integer, p_ver integer, p_level integer DEFAULT NULL,
  p_pick uuid DEFAULT NULL, p_reason text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_p public.mkt_projects;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit', 'marketing.approve'], 'Working on a stage is not open to your account.');
  v_p := public.mkt_open_project(p_project);
  IF NOT EXISTS (SELECT 1 FROM public.mkt_stages s
                  WHERE s.project_id = v_p.id AND s.idx = v_p.cur AND s.idx = p_stage AND s.ver = p_ver
                    AND (p_level IS NULL OR s.appr_idx = p_level)) THEN
    RAISE EXCEPTION 'That stage was handed on. Look at it again.' USING ERRCODE = 'PT409';
  END IF;
  IF p_step = 'accept' THEN
    RETURN public.mkt_stage_accept(v_p.id);
  ELSIF p_step = 'start' THEN
    RETURN public.mkt_stage_start(v_p.id);
  ELSIF p_step = 'submit' THEN
    RETURN public.mkt_stage_submit(v_p.id, p_pick);
  ELSIF p_step = 'approve' THEN
    RETURN public.mkt_stage_decide(v_p.id, true, NULL);
  ELSIF p_step = 'changes' THEN
    RETURN public.mkt_stage_decide(v_p.id, false, p_reason);
  END IF;
  RAISE EXCEPTION 'There is no such step.' USING ERRCODE = '22023';
END
$fn$;

-- ── Who may call what ───────────────────────────────────────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.mkt_waits_on(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_waits_on(uuid, uuid) TO service_role;
REVOKE ALL ON FUNCTION public.mkt_space_work(uuid, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_subtask_nudge(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_stage_step(uuid, text, integer, integer, integer, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_space_work(uuid, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_subtask_nudge(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_stage_step(uuid, text, integer, integer, integer, uuid, text) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
