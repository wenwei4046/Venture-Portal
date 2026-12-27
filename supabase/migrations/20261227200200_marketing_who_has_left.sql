-- Marketing View v2, second round — WHO HAS LEFT (Loo, 27 Dec 2026, of his live test): "Jonas 的 left_on 是 30 Nov，还可以分 task，Tracking
-- 也算他。mkt_roster() 只看 status，要看 left_on；旧 task 的名字保留." And: "没人完成过 stage 时，Tracking 写 "–"，不要 0%."
--
-- Marketing's team was whoever People keeps as active — and somebody whose last day is over (hr_staff_costs.resignation_date) stays active
-- there until HR closes their record. Now they are here until their last day is over, by the office's clock, and gone from the day after:
--
--   mkt_has_left(staff)     that, for one person — a record closed (not active) has left too, as it had
--   mkt_roster()            asks it: nobody who left is offered, or taken where somebody hands them work (each of those functions asks the
--                           roster), named in a comment, on Tracking or in the four weeks to come
--   mkt_stage_submit        whoever hands in picks the next person among those still here; with none of them left it goes on without one, and
--                           a manager chooses
--   mkt_notify, mkt_subtask_tell, mkt_minutes_tell, mkt_talk_say   tell them nothing; mkt_nudge and mkt_subtask_nudge say that they have left
--   mkt_left_tell           tells Marketing's managers instead (whoever holds Marketing · Manage), whoever presses among them, that it wants somebody
--                           else: a stage that comes to them or back to them (mkt_notify), a sub-task sent back to them or handed to them to look at
--                           (mkt_subtask_tell), a yes that cannot be given without them (mkt_level_tell, mkt_level_left), and, once a series, runs
--                           made or opening for them (mkt_run_make, the sweep)
--   mkt_overdue_sweep       a task of theirs that is late rings the managers, and says so; so does one that nobody has
--
-- WHAT WAS THEIRS KEEPS THEIR NAME: a page is handed who is named on it and is not on the team (`gone`: mkt_gone) — the board, a task's page,
-- a product project's. What is theirs still stays where it stands; a manager passes it on (mkt_stage_reassign, Replace Person).
--
-- TRACKING of days when they were here has them still, with their figures up to their last day (mkt_left_since, mkt_days_off); of days after
-- it, nothing. Somebody with a last day to come is there as before, and has no working day after it in the four weeks to come. And it says
-- since when each of them has finished anything at all (`began`), so that a page can tell "nothing yet" from 0%.
--
-- Each function starts from the body the migrations before this one left (md5(prosrc)), its statements swapped (pg_temp.swap_check —
-- whitespace-blind, exactly once): all as production has them (read 2026-12-27), but mkt_overdue_sweep, mkt_board_rows and mkt_tracking,
-- which 20261227200100 changes before.
--   mkt_roster             0131aa36f4ad0cd5015b73e43fc0f247   mkt_days_off           59b5ca16b77b985addd7b6ea8316a344
--   mkt_notify             01808022e53282b826bc78d655b4311b   mkt_subtask_tell       c1430b3f7a117e3aef4cfe619d662107
--   mkt_minutes_tell       f2cd10759bd17d78365e0c3785e9b523   mkt_talk_say           3ad2468376b9e96742694cb176c47d3a
--   mkt_nudge              f6b3bdbc1c57aebe239e60fa076ed519   mkt_subtask_nudge      6aa9c6f9aee9f6d295ad71ec8307af69
--   mkt_overdue_sweep      1ff3a13b4b4fb21adbc21827199ae034   mkt_board_rows         0327da6b77ad88ca4c88c24cad90879a
--   mkt_project            adff51affdf9a886f231f0f534566fe9   mkt_product_project    3462a4d755f1e0342ade04ac6a589dbc
--   mkt_tracking           184cb926c81de12545bea0a851f2bab8   mkt_stage_submit       888d7aeab202798e626d2c4ba0a03925
--   mkt_run_make           929a931f03b772c11ed2db2d6941aaac   mkt_level_tell         fb359bde6d874ec19d35540f80da1bc5
-- The app as it runs reads on: every answer only grows. Safe to run twice. PGlite: tests/member-sql/validate-marketing-left.mjs.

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
  v_pat := regexp_replace(regexp_replace(p_old, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g'), '\s+', '\\s+', 'g');
  -- Already swapped: the new statement is there, and the old one only inside it.
  IF strpos(v_src, p_new) > 0 AND (p_new ~ v_pat OR v_src !~ v_pat) THEN
    RETURN;
  END IF;
  SELECT count(*) INTO v_n FROM regexp_matches(v_src, v_pat, 'g');
  IF v_n <> 1 THEN
    RAISE EXCEPTION '%: its statement is there % times, not once — it changed since this migration was written', p_sig, v_n;
  END IF;
  v_found := (regexp_match(v_src, '(' || v_pat || ')'))[1];
  EXECUTE replace(pg_get_functiondef(p_sig), v_found, p_new);
END
$fn$;

-- ── 1. Who has left ─────────────────────────────────────────────────────────────────────────────────────────────────

-- On People's list no more, or past their last day; that day itself they are here.
CREATE OR REPLACE FUNCTION public.mkt_has_left(p_staff uuid)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN EXISTS (SELECT 1 FROM public.hr_staff_costs s
                  WHERE s.id = p_staff AND (s.status <> 'active' OR s.resignation_date < (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date));
END
$fn$;

-- Marketing's who left, and were here that day or after it: for Tracking.
CREATE OR REPLACE FUNCTION public.mkt_left_since(p_day date)
RETURNS TABLE(staff_id uuid, user_id uuid, full_name text, first_name text, title text, role_label text, last_on date)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN QUERY
  SELECT s.id, s.user_id, s.employee_name, coalesce(nullif(btrim(s.first_name), ''), split_part(btrim(s.employee_name), ' ', 1)), t.name, m.role_label,
         s.resignation_date
    FROM public.hr_staff_costs s
    LEFT JOIN public.titles t ON t.id = s.title_id
    LEFT JOIN public.departments d ON d.id = s.department_id
    LEFT JOIN public.mkt_team m ON m.staff_id = s.id
   WHERE s.resignation_date >= p_day AND public.mkt_has_left(s.id)
     AND ((d.segment_key = 'marketing' AND coalesce(m.in_roster, true)) OR coalesce(m.in_roster, false));
END
$fn$;

-- Of these people, whoever is not on Marketing's team now, by name. `left`: they work here no more — since when, where People knows it.
CREATE OR REPLACE FUNCTION public.mkt_gone(p_ids uuid[])
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_roster uuid[] := ARRAY(SELECT r.staff_id FROM public.mkt_roster() r);
BEGIN
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object('id', s.id, 'user', s.user_id, 'full', s.employee_name,
                       'first', coalesce(nullif(btrim(s.first_name), ''), split_part(btrim(s.employee_name), ' ', 1)), 'title', t.name)
                     || CASE WHEN public.mkt_has_left(s.id) THEN jsonb_build_object('left', coalesce(s.resignation_date::text, '')) ELSE '{}'::jsonb END
                     ORDER BY s.employee_name, s.id)
      FROM public.hr_staff_costs s LEFT JOIN public.titles t ON t.id = s.title_id
     WHERE s.id = ANY (p_ids) AND NOT (s.id = ANY (v_roster))), '[]'::jsonb);
END
$fn$;

-- One page, with whoever is named anywhere on it: a stage's person, an approver, somebody in its minutes.
CREATE OR REPLACE FUNCTION public.mkt_with_gone(p_page jsonb)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN p_page || jsonb_build_object('gone', public.mkt_gone(ARRAY(
           SELECT DISTINCT m.x[1]::uuid FROM regexp_matches(p_page::text, '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', 'g') AS m(x))));
END
$fn$;

-- Of an approval level, whoever has left and it cannot be given without: every one of them where all have to say yes, and where any may, only
-- when nobody else is asked.
CREATE OR REPLACE FUNCTION public.mkt_level_left(p_level jsonb)
RETURNS uuid[]
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_ids  text[] := public.mkt_level_ids(p_level);
  v_left uuid[] := ARRAY(SELECT x::uuid FROM unnest(v_ids) x WHERE x ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' AND public.mkt_has_left(x::uuid));
BEGIN
  RETURN CASE WHEN p_level ->> 'rule' = 'all' OR cardinality(v_left) = cardinality(v_ids) THEN v_left ELSE '{}'::uuid[] END;
END
$fn$;

-- "Siti has left. Pass on Design" to Marketing's managers: its own people who hold Marketing · Manage — by a cell of their own, or their title's
-- template —, whoever presses too, for they cannot know. `p_once`: each of them once for this person there. Without a person: `p_what` alone.
CREATE OR REPLACE FUNCTION public.mkt_left_tell(p_who uuid, p_project uuid, p_what text, p_once boolean DEFAULT false)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  INSERT INTO public.app_notifications (user_id, kind, title, body, ref_kind, ref_id, data)
  SELECT DISTINCT u.id, 'marketing', left(coalesce(public.mkt_staff_name(p_who) || ' has left. ', '') || coalesce(p_what, 'Pass it on'), 200), left(p.track_id || ' · ' || p.title, 400), 'mkt_project', p.id::text,
         jsonb_build_object('type', 'task', 'track', p.track_id, 'left', p_who)
    FROM public.mkt_projects p
    CROSS JOIN public.mkt_roster() r
    JOIN public.users u ON u.id = r.user_id AND u.is_active
    JOIN public.hr_staff_costs h ON h.id = r.staff_id
    LEFT JOIN public.titles k ON k.id = h.title_id
   WHERE p.id = p_project
     AND coalesce((SELECT c.scope IS NOT NULL FROM public.user_permission_cells c WHERE c.user_id = u.id AND c.function_key = 'marketing' AND c.action = 'manage' LIMIT 1),
                  EXISTS (SELECT 1 FROM public.permission_template_grants g WHERE g.template_id = k.template_id AND g.function_key = 'marketing' AND g.action = 'manage'))
     AND NOT (p_once AND EXISTS (SELECT 1 FROM public.app_notifications n
                                  WHERE n.user_id = u.id AND n.ref_kind = 'mkt_project' AND n.ref_id = p_project::text AND n.data ->> 'left' = p_who::text));
END
$fn$;

SELECT pg_temp.swap_check('public.mkt_roster()',
$q$WHERE s.status = 'active'
     AND ((d.segment_key$q$,
$q$WHERE s.status = 'active' AND coalesce(s.resignation_date >= (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date, true)
     AND ((d.segment_key$q$);

-- ── 2. Nobody who left is told; the managers are ────────────────────────────────────────────────────────────────────

-- A stage that comes to them, or back to them: the one the task is at now.
SELECT pg_temp.swap_check('public.mkt_notify(uuid, uuid, text, text, text)',
$q$WHERE s.id = p_staff AND u.is_active AND u.id IS DISTINCT FROM auth.uid();$q$,
$q$WHERE s.id = p_staff AND u.is_active AND u.id IS DISTINCT FROM auth.uid() AND NOT public.mkt_has_left(s.id);
  IF p_type IN ('open', 'changes') AND public.mkt_has_left(p_staff) THEN
    PERFORM public.mkt_left_tell(p_staff, p_project, 'Pass on ' || (SELECT s.name FROM public.mkt_stages s JOIN public.mkt_projects p ON p.id = s.project_id AND p.cur = s.idx WHERE p.id = p_project));
  END IF;$q$);
SELECT pg_temp.swap_check('public.mkt_level_tell(uuid, jsonb, text, text, text)',
$q$PERFORM public.mkt_notify(v_id::uuid, p_project, p_title, p_body, p_type);
  END LOOP;$q$,
$q$PERFORM public.mkt_notify(v_id::uuid, p_project, p_title, p_body, p_type);
  END LOOP;
  IF p_type = 'review' THEN
    PERFORM public.mkt_left_tell(w, p_project, 'Pick who approves ' || (SELECT s.name FROM public.mkt_stages s JOIN public.mkt_projects p ON p.id = s.project_id AND p.cur = s.idx WHERE p.id = p_project))
       FROM unnest(public.mkt_level_left(p_level)) w;
  END IF;$q$);
-- A recurring task that goes on making runs for them: said once, on the series, where Replace Person changes it.
SELECT pg_temp.swap_check('public.mkt_run_make(uuid, integer, date)',
$q$UPDATE public.mkt_projects SET due_on = v_due WHERE id = v_id;$q$,
$q$UPDATE public.mkt_projects SET due_on = v_due WHERE id = v_id;
  PERFORM public.mkt_left_tell(x.who, p_series, 'Replace them in ' || v_s.title, true)
     FROM (SELECT s.owner_staff AS who FROM public.mkt_stages s WHERE s.project_id = v_id
           UNION
           SELECT w FROM public.mkt_stages s, generate_series(0, jsonb_array_length(public.mkt_levels_norm(s.appr)) - 1) l, unnest(public.mkt_level_left(public.mkt_level_at(s.appr, l))) w
            WHERE s.project_id = v_id) x
    WHERE public.mkt_has_left(x.who);$q$);
-- Whoever hands in picks the next person among those of the list who are here; with none of them left, a manager does.
SELECT pg_temp.swap_check('public.mkt_stage_submit(uuid, uuid)',
$q$v_lvl     integer := 0;
BEGIN$q$,
$q$v_lvl     integer := 0;
  v_here    uuid[];
BEGIN$q$);
SELECT pg_temp.swap_check('public.mkt_stage_submit(uuid, uuid)',
$q$IF p_pick IS NULL OR NOT (p_pick = ANY (v_next.cands)) THEN
      RAISE EXCEPTION 'Pick who takes % next.', v_next.name USING ERRCODE = '22023';
    END IF;
    UPDATE public.mkt_stages SET owner_staff = p_pick WHERE project_id = v_p.id AND idx = v_next.idx;
    PERFORM public.mkt_log(v_p.id, 'picked', v_next.idx, v_next.name, public.mkt_staff_name(p_pick));$q$,
$q$v_here := ARRAY(SELECT r.staff_id FROM public.mkt_roster() r WHERE r.staff_id = ANY (v_next.cands));
    IF cardinality(v_here) = 0 THEN
      -- Whoever takes that one says yes to this one: with nobody there, nobody would, and it would be done all the same.
      IF EXISTS (SELECT 1 FROM jsonb_array_elements(public.mkt_levels_norm(v_s.appr)) l WHERE l -> 'ids' ? 'next') THEN
        RAISE EXCEPTION 'A manager picks who takes % first: they approve % too.', v_next.name, v_s.name USING ERRCODE = '22023';
      END IF;
      PERFORM public.mkt_left_tell(NULL, v_p.id, 'Nobody to pass ' || v_next.name || ' to. Pick who takes it');
    ELSIF p_pick = ANY (v_next.cands) AND NOT (p_pick = ANY (v_here)) THEN
      RAISE EXCEPTION '% is not on Marketing''s team now. Pick somebody else for %.', public.mkt_staff_name(p_pick), v_next.name USING ERRCODE = '22023';
    ELSIF p_pick IS NULL OR NOT (p_pick = ANY (v_here)) THEN
      RAISE EXCEPTION 'Pick who takes % next.', v_next.name USING ERRCODE = '22023';
    ELSE
      UPDATE public.mkt_stages SET owner_staff = p_pick WHERE project_id = v_p.id AND idx = v_next.idx;
      PERFORM public.mkt_log(v_p.id, 'picked', v_next.idx, v_next.name, public.mkt_staff_name(p_pick));
    END IF;$q$);
-- A sub-task: theirs to do again, or theirs to look at, whose stage it is. One that is done wants nobody.
SELECT pg_temp.swap_check('public.mkt_subtask_tell(uuid, text, text, text)',
$q$WHERE s.id = p_staff AND u.is_active AND u.id IS DISTINCT FROM auth.uid();$q$,
$q$WHERE s.id = p_staff AND u.is_active AND u.id IS DISTINCT FROM auth.uid() AND NOT public.mkt_has_left(s.id);
  IF public.mkt_has_left(p_staff) THEN
    PERFORM public.mkt_left_tell(p_staff, t.project_id, 'Pass on ' || CASE WHEN t.assignee = p_staff THEN t.title ELSE g.name END)
       FROM public.mkt_subtasks t JOIN public.mkt_stages g ON g.project_id = t.project_id AND g.idx = t.stage_idx
      WHERE t.code = p_code AND t.status <> 'approved';
  END IF;$q$);
-- Whoever wrote them, by their login: a shared one is nobody's record, and nobody who can leave.
SELECT pg_temp.swap_check('public.mkt_minutes_tell(uuid, text, text, text)',
$q$WHERE m.id = p_minutes AND u.id IS DISTINCT FROM auth.uid();$q$,
$q$WHERE m.id = p_minutes AND u.id IS DISTINCT FROM auth.uid()
     AND (NOT EXISTS (SELECT 1 FROM public.hr_staff_costs h WHERE h.user_id = u.id) OR EXISTS (SELECT 1 FROM public.hr_staff_costs h WHERE h.user_id = u.id AND NOT public.mkt_has_left(h.id)));$q$);
SELECT pg_temp.swap_check('public.mkt_talk_say(text, uuid, uuid, text, uuid[], jsonb)',
$q$OR (h.status = 'active' AND coalesce($q$,
$q$OR (NOT public.mkt_has_left(h.id) AND coalesce($q$);

SELECT pg_temp.swap_check('public.mkt_nudge(uuid)', $q$ORDER BY u.o LIMIT 1)$q$, $q$ORDER BY public.mkt_has_left(u.x::uuid), u.o LIMIT 1)$q$);
SELECT pg_temp.swap_check('public.mkt_nudge(uuid)',
$q$SELECT s.user_id INTO v_user FROM public.hr_staff_costs s WHERE s.id = v_who;$q$,
$q$IF public.mkt_has_left(v_who) THEN
    RAISE EXCEPTION '% has left. Pass it on instead.', public.mkt_staff_name(v_who) USING ERRCODE = '22023';
  END IF;
  SELECT s.user_id INTO v_user FROM public.hr_staff_costs s WHERE s.id = v_who;$q$);
SELECT pg_temp.swap_check('public.mkt_subtask_nudge(uuid)',
$q$SELECT s.user_id INTO v_user FROM public.hr_staff_costs s WHERE s.id = v_who;$q$,
$q$IF public.mkt_has_left(v_who) THEN
    RAISE EXCEPTION '% has left. Pass it on instead.', public.mkt_staff_name(v_who) USING ERRCODE = '22023';
  END IF;
  SELECT s.user_id INTO v_user FROM public.hr_staff_costs s WHERE s.id = v_who;$q$);

-- Overdue, and whoever has it has left: the managers hear it, whatever its workflow says, and that it wants somebody else.
SELECT pg_temp.swap_check('public.mkt_overdue_sweep(timestamptz)',
$q$v_title  text;
  v_n      integer := 0;$q$,
$q$v_title  text;
  v_left   text;
  v_n      integer := 0;$q$);
SELECT pg_temp.swap_check('public.mkt_overdue_sweep(timestamptz)',
$q$ELSE ARRAY['doer', 'mm'] END;
    v_who := ARRAY($q$,
$q$ELSE ARRAY['doer', 'mm'] END;
    v_left := (SELECT string_agg(public.mkt_staff_name(h.who), ', ')
                 FROM (SELECT r.owner_staff AS who WHERE r.status <> 'review'
                       UNION
                       SELECT x::uuid FROM unnest(public.mkt_stage_waits(r.appr, r.appr_idx, r.appr_ok)) x
                        WHERE r.status = 'review' AND x ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') h
               HAVING bool_and(public.mkt_has_left(h.who)));
    v_who := ARRAY($q$);
SELECT pg_temp.swap_check('public.mkt_overdue_sweep(timestamptz)',
$q$SELECT m FROM unnest(v_mm) m WHERE 'mm' = ANY (v_kinds) OR v_cfg ->> 'action' = 'reassign'$q$,
$q$SELECT m FROM unnest(v_mm) m WHERE 'mm' = ANY (v_kinds) OR v_cfg ->> 'action' = 'reassign' OR v_left IS NOT NULL OR (r.owner_staff IS NULL AND r.status <> 'review')$q$);
SELECT pg_temp.swap_check('public.mkt_overdue_sweep(timestamptz)',
$q$) z WHERE w IS NOT NULL);$q$,
$q$) z WHERE w IS NOT NULL AND NOT public.mkt_has_left(w));$q$);
SELECT pg_temp.swap_check('public.mkt_overdue_sweep(timestamptz)',
$q$v_title := '⏰ ' || r.name || ' is ' || v_late || 'd overdue';$q$,
$q$v_title := '⏰ ' || r.name || ' is ' || v_late || 'd overdue' || CASE WHEN r.owner_staff IS NULL AND r.status <> 'review' THEN ' · nobody has it' ELSE coalesce(' · ' || v_left || ' has left', '') END;$q$);

-- A run made before they left, whose day has come: as mkt_run_make says of a new one, and with it once a series.
SELECT pg_temp.swap_check('public.mkt_overdue_sweep(timestamptz)',
$q$v_n := v_n + 1;
  END LOOP;
  RETURN v_n;$q$,
$q$v_n := v_n + 1;
  END LOOP;
  PERFORM public.mkt_left_tell(x.who, x.series_id, 'Replace them in ' || x.title, true)
     FROM (SELECT DISTINCT p.series_id, s.owner_staff AS who, q.title
             FROM public.mkt_projects p
             JOIN public.mkt_projects q ON q.id = p.series_id AND q.kind = 'recurring' AND q.status = 'active'
             JOIN public.mkt_stages s ON s.project_id = p.id AND s.idx = p.cur AND s.status IN ('todo', 'accepted', 'changes')
            WHERE p.status = 'active' AND p.starts_on <= v_today AND s.owner_staff IS NOT NULL) x
    WHERE public.mkt_has_left(x.who);
  RETURN v_n;$q$);

-- ── 3. What was theirs keeps their name ─────────────────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_board_rows(date, date)',
$q$FROM public.mkt_roster() r), '[]'::jsonb),
    'subs',$q$,
$q$FROM public.mkt_roster() r), '[]'::jsonb),
    -- Whoever else is named on what follows: they left the team, or Marketing.
    'gone', public.mkt_gone(ARRAY(
      SELECT p.owner_staff FROM public.mkt_projects p WHERE p.id = ANY (v_ids)
      UNION SELECT s.owner_staff FROM public.mkt_stages s WHERE s.project_id = ANY (v_ids)
      UNION SELECT t.assignee FROM public.mkt_subtasks t WHERE t.project_id = ANY (v_ids)
      UNION SELECT h.id FROM public.mkt_subtasks t JOIN public.hr_staff_costs h ON h.user_id = t.created_by WHERE t.project_id = ANY (v_ids)
      UNION SELECT m.x[1]::uuid FROM public.mkt_stages s
             CROSS JOIN LATERAL regexp_matches(s.appr::text, '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', 'g') AS m(x)
             WHERE s.project_id = ANY (v_ids) AND s.appr <> '[]'::jsonb)),
    'subs',$q$);
SELECT pg_temp.swap_check('public.mkt_project(text)', $q$v := public.mkt_project_rows(p_key);$q$, $q$v := public.mkt_with_gone(public.mkt_project_rows(p_key));$q$);
SELECT pg_temp.swap_check('public.mkt_product_project(text)', $q$RETURN public.mkt_product_project_rows(p_key);$q$, $q$RETURN public.mkt_with_gone(public.mkt_product_project_rows(p_key));$q$);

-- ── 4. Tracking ─────────────────────────────────────────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_days_off(date, date)',
$q$WITH team AS (SELECT r.staff_id FROM public.mkt_roster() r),$q$,
$q$WITH team AS (SELECT r.staff_id FROM public.mkt_roster() r UNION SELECT l.staff_id FROM public.mkt_left_since(p_from) l),$q$);

SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$team AS MATERIALIZED (
      SELECT r.staff_id, r.user_id, r.full_name, r.first_name, r.title, r.role_label, greatest(v_first, coalesce(h.hire_date, v_first)) AS since
        FROM public.mkt_roster() r JOIN public.hr_staff_costs h ON h.id = r.staff_id
    ),$q$,
$q$-- Marketing's people; and those who have left (`gone`) since the first of the days asked, up to their last day.
    team AS MATERIALIZED (
      SELECT r.staff_id, r.user_id, r.full_name, r.first_name, r.title, r.role_label, greatest(v_first, coalesce(h.hire_date, v_first)) AS since, h.resignation_date AS last_on, r.gone
        FROM (SELECT x.staff_id, x.user_id, x.full_name, x.first_name, x.title, x.role_label, false AS gone FROM public.mkt_roster() x
              UNION ALL SELECT l.staff_id, l.user_id, l.full_name, l.first_name, l.title, l.role_label, true FROM public.mkt_left_since(v_lo) l) r
        JOIN public.hr_staff_costs h ON h.id = r.staff_id
    ),$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$It counts from the first task, or from the day they joined, up to today. Nobody's
    -- (staff_id NULL) are the office's own days.$q$,
$q$It counts from the first task, or from the day they joined, up to today or their last
    -- day, and none after that one is theirs. Nobody's (staff_id NULL) are the office's own days.$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$d.day BETWEEN t.since AND v_today AS counts
        FROM (SELECT t.staff_id, t.since FROM team t UNION ALL SELECT NULL::uuid, v_first) t$q$,
$q$d.day BETWEEN t.since AND least(t.last_on, v_today) AS counts
        FROM (SELECT t.staff_id, t.since, t.last_on FROM team t UNION ALL SELECT NULL::uuid, v_first, NULL::date) t$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$CROSS JOIN LATERAL (SELECT d.open * (1 - coalesce(o.part, 0)) AS work, d.open * coalesce(o.part, 0) AS away) x$q$,
$q$CROSS JOIN LATERAL (SELECT CASE WHEN d.day > t.last_on THEN 1 ELSE coalesce(o.part, 0) END AS off) f
        CROSS JOIN LATERAL (SELECT d.open * (1 - f.off) AS work, d.open * f.off AS away) x$q$);
-- What was said yes to after their last day counts for nobody, and nobody is late with anything after it.
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$WHERE NOT o.passed OR o.ver > 0 OR o.timed
    ),$q$,
$q$WHERE (NOT o.passed OR o.ver > 0 OR o.timed) AND NOT EXISTS (SELECT 1 FROM team t WHERE t.staff_id = o.who AND o.day > t.last_on)
    ),$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$(SELECT t.staff_id FROM team t WHERE t.staff_id = s.owner_staff) AS days_of$q$,
$q$(SELECT t.staff_id FROM team t WHERE t.staff_id = s.owner_staff AND NOT t.gone) AS days_of$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$WHERE NOT b.sent AND b.owner_staff IN (SELECT t.staff_id FROM team t)),$q$,
$q$WHERE NOT b.sent AND b.owner_staff IN (SELECT t.staff_id FROM team t WHERE NOT t.gone)),
    -- Whom the page has a row of: the team, and of those who left whoever has something in the days asked, all of it from when they were here.
    shown AS MATERIALIZED (
      SELECT t.* FROM team t
       WHERE NOT t.gone OR (t.last_on >= p_from AND (EXISTS (SELECT 1 FROM done d WHERE d.owner_staff = t.staff_id AND d.day BETWEEN p_from AND p_to)
                                                     OR EXISTS (SELECT 1 FROM said a WHERE a.actor_user = t.user_id AND (a.at AT TIME ZONE 'Asia/Kuala_Lumpur')::date <= t.last_on)))
    ),
    -- Who has something in hand, or has to say yes to it.
    named AS MATERIALIZED (
      SELECT h.who AS id FROM hands h WHERE h.who IS NOT NULL
      UNION SELECT w::uuid FROM hands h, unnest(h.waits) w WHERE w ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    ),$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$'login', t.user_id IS NOT NULL) ORDER BY t.first_name, t.staff_id) FROM team t), '[]'::jsonb),
      -- Whoever else has a job, or has to say yes to one: somebody who left the team, or Marketing.
      'others', coalesce((SELECT jsonb_object_agg(z.id, public.mkt_staff_name(z.id::uuid))
                            FROM (SELECT h.who::text AS id FROM hands h WHERE h.who IS NOT NULL
                                  UNION SELECT w FROM hands h, unnest(h.waits) w WHERE w ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') z
                           WHERE z.id NOT IN (SELECT t.staff_id::text FROM team t)), '{}'::jsonb),$q$,
$q$'login', t.user_id IS NOT NULL AND NOT t.gone)
                                           -- Their last day, once it is over.
                                           || CASE WHEN t.gone THEN jsonb_build_object('left', t.last_on) ELSE '{}'::jsonb END
                                           ORDER BY t.first_name, t.staff_id) FROM shown t), '[]'::jsonb),
      -- Whoever else has a job, or has to say yes to one: somebody who left the team, or Marketing.
      'others', coalesce((SELECT jsonb_object_agg(z.id, public.mkt_staff_name(z.id)) FROM named z WHERE z.id NOT IN (SELECT t.staff_id FROM shown t)), '{}'::jsonb),
      -- …and who of them works here no more: their last day, where People knows it.
      'left', coalesce((SELECT jsonb_object_agg(z.id, coalesce(h.resignation_date::text, '')) FROM named z JOIN public.hr_staff_costs h ON h.id = z.id WHERE public.mkt_has_left(z.id)), '{}'::jsonb),
      -- The first day each of them ever finished a stage: who is not here has not yet.
      'began', coalesce((SELECT jsonb_object_agg(b.staff_id, b.day)
                           FROM (SELECT t.staff_id, min((s.done_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date) AS day
                                   FROM team t JOIN public.mkt_stages s ON s.owner_staff = t.staff_id AND s.status = 'done' JOIN public.mkt_projects p ON p.id = s.project_id AND p.deleted_at IS NULL
                                  GROUP BY t.staff_id) b
                          WHERE b.day IS NOT NULL), '{}'::jsonb),$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$FROM cal c WHERE c.away > 0 AND c.day BETWEEN v_today AND v_today + 27), '[]'::jsonb),$q$,
$q$FROM cal c WHERE c.away > 0 AND c.day BETWEEN v_today AND v_today + 27 AND c.staff_id IN (SELECT t.staff_id FROM team t WHERE NOT t.gone)), '[]'::jsonb),$q$);

DO $grants$
DECLARE
  v_fn regprocedure;
BEGIN
  FOREACH v_fn IN ARRAY ARRAY['public.mkt_has_left(uuid)', 'public.mkt_left_since(date)', 'public.mkt_gone(uuid[])', 'public.mkt_with_gone(jsonb)',
                                   'public.mkt_level_left(jsonb)', 'public.mkt_left_tell(uuid, uuid, text, boolean)']::regprocedure[] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', v_fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', v_fn);
  END LOOP;
END
$grants$;

NOTIFY pgrst, 'reload schema';

COMMIT;
