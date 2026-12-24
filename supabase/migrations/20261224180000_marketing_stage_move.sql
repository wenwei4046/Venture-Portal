-- 20261224180000_marketing_stage_move.sql
-- 2026-12-24 — Marketing: a stage's due day moved on the Calendar, as InHub's cards are dragged (the user: "我要它的 calendar，
-- and then 它的 motion"; his answers of the same day: the later stages move along, Marketing's managers and the task's owner
-- may drag).
--   mkt_stage_move(project, stage, day, was)  a stage not done gets a new due day; every later stage not done moves by the
--                                             same number of working days (Monday to Friday, as mkt_stage_dates counts).
--                                             `was` is the day the screen showed: another by now is refused (PT409).
--   mkt_stage_move_undo(project, event)       one's own last move taken back, day for day, while nobody has changed it since.
-- Each is a line on the task's log ('moved' / 'moved back'), and whoever does a stage that moved is told once.
-- PGlite: tests/member-sql/validate-marketing-stage-move.mjs.

-- `n` working days before (n < 0) or after a day.
CREATE OR REPLACE FUNCTION public.mkt_shift_work_days(p_day date, p_n integer)
RETURNS date
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
DECLARE
  v_day  date := p_day;
  v_left integer := abs(coalesce(p_n, 0));
BEGIN
  IF p_day IS NULL THEN
    RETURN NULL;
  END IF;
  WHILE v_left > 0 LOOP
    v_day := v_day + sign(p_n)::integer;
    IF extract(isodow FROM v_day) < 6 THEN
      v_left := v_left - 1;
    END IF;
  END LOOP;
  RETURN v_day;
END
$fn$;

-- Who may: Marketing's managers, and the task's owner.
CREATE OR REPLACE FUNCTION public.mkt_may_move(p_owner uuid)
RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_me uuid := public.mkt_me_staff();
BEGIN
  IF auth.uid() IS NOT NULL AND v_me IS NOT NULL AND p_owner = v_me
     AND coalesce(public.has_any_action(ARRAY['marketing.create', 'marketing.edit']), false) THEN
    RETURN;
  END IF;
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'Only the task''s owner, or Marketing''s managers, may move its days.');
END
$fn$;

-- Whoever does a stage among `p_stages` is told once, the first of theirs named.
CREATE OR REPLACE FUNCTION public.mkt_stage_move_tell(p_project uuid, p_stages integer[])
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v record;
BEGIN
  FOR v IN
    SELECT DISTINCT ON (s.owner_staff) s.owner_staff, s.name, s.due_on, p.track_id, p.title
      FROM public.mkt_stages s JOIN public.mkt_projects p ON p.id = s.project_id
     WHERE s.project_id = p_project AND s.idx = ANY (p_stages) AND s.owner_staff IS NOT NULL
     ORDER BY s.owner_staff, s.idx
  LOOP
    CONTINUE WHEN v.owner_staff IS NOT DISTINCT FROM public.mkt_me_staff();
    PERFORM public.mkt_notify(v.owner_staff, p_project, left(v.name || ' is now due ' || to_char(v.due_on, 'FMDD Mon'), 200),
              v.track_id || ' · ' || v.title, 'task');
  END LOOP;
END
$fn$;

CREATE OR REPLACE FUNCTION public.mkt_stage_move(p_project uuid, p_stage integer, p_day date, p_was date)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  v_p     public.mkt_projects;
  v_s     public.mkt_stages;
  v_o     public.mkt_stages;
  v_prev  record;
  v_sub   date;
  v_n     integer;
  v_due   date;
  v_start date;
  v_moved jsonb := '[]'::jsonb;
  v_ids   integer[] := '{}';
  v_event bigint;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.create', 'marketing.edit', 'marketing.manage'], 'Marketing is not open to your account.');
  SELECT * INTO v_p FROM public.mkt_projects WHERE id = p_project FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That task is not there.' USING ERRCODE = 'P0002';
  END IF;
  PERFORM public.mkt_may_move(v_p.owner_staff);
  IF v_p.kind = 'product' OR (v_p.kind = 'recurring' AND v_p.series_id IS NULL) THEN
    RAISE EXCEPTION 'Move a stage of a task, a run or a deliverable.' USING ERRCODE = '22023';
  END IF;
  IF v_p.status NOT IN ('active', 'paused', 'planning') THEN
    RAISE EXCEPTION 'That task is not open (%).', v_p.status USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_s FROM public.mkt_stages WHERE project_id = v_p.id AND idx = p_stage FOR UPDATE;
  IF NOT FOUND OR v_s.due_on IS NULL THEN
    RAISE EXCEPTION 'That stage has no day to move.' USING ERRCODE = 'P0002';
  END IF;
  IF v_s.status = 'done' THEN
    RAISE EXCEPTION '% is done — it stays as it was.', v_s.name USING ERRCODE = '22023';
  END IF;
  IF v_s.due_on IS DISTINCT FROM p_was THEN
    RAISE EXCEPTION '% was moved to % meanwhile. Look at it again.', v_s.name, to_char(v_s.due_on, 'FMDD Mon') USING ERRCODE = 'PT409';
  END IF;
  IF p_day IS NULL OR p_day < v_today OR p_day > v_today + 730 THEN
    RAISE EXCEPTION 'Pick today or a later day.' USING ERRCODE = '22023';
  END IF;
  IF p_day = v_s.due_on THEN
    RAISE EXCEPTION '% is due that day already.', v_s.name USING ERRCODE = '22023';
  END IF;
  SELECT s.name, s.due_on INTO v_prev FROM public.mkt_stages s
   WHERE s.project_id = v_p.id AND s.idx < v_s.idx AND s.status <> 'done' AND s.due_on > p_day
   ORDER BY s.idx DESC LIMIT 1;
  IF FOUND THEN
    RAISE EXCEPTION '% comes first, and is due %.', v_prev.name, to_char(v_prev.due_on, 'FMDD Mon') USING ERRCODE = '22023';
  END IF;
  SELECT max(t.due_on) INTO v_sub FROM public.mkt_subtasks t
   WHERE t.project_id = v_p.id AND t.stage_idx = v_s.idx AND t.status <> 'approved' AND t.due_on <= v_s.due_on;
  IF v_sub > p_day THEN
    RAISE EXCEPTION 'A subtask of % is due %.', v_s.name, to_char(v_sub, 'FMDD Mon') USING ERRCODE = '22023';
  END IF;

  -- The working days between the two: what every later stage moves by.
  SELECT count(*)::integer * CASE WHEN p_day > v_s.due_on THEN 1 ELSE -1 END INTO v_n
    FROM generate_series(least(p_day, v_s.due_on) + 1, greatest(p_day, v_s.due_on), interval '1 day') d
   WHERE extract(isodow FROM d) < 6;

  FOR v_o IN SELECT * FROM public.mkt_stages WHERE project_id = v_p.id AND idx >= v_s.idx AND status <> 'done' AND due_on IS NOT NULL
              ORDER BY idx FOR UPDATE LOOP
    IF v_o.idx = v_s.idx THEN
      v_due := p_day;
      v_start := least(v_o.starts_on, p_day);
    ELSE
      v_due := greatest(public.mkt_shift_work_days(v_o.due_on, v_n), p_day);
      v_start := least(greatest(public.mkt_shift_work_days(v_o.starts_on, v_n), p_day), v_due);
    END IF;
    CONTINUE WHEN v_due = v_o.due_on AND v_start IS NOT DISTINCT FROM v_o.starts_on;
    UPDATE public.mkt_stages SET due_on = v_due, starts_on = v_start, late_told_at = NULL WHERE project_id = v_p.id AND idx = v_o.idx;
    v_moved := v_moved || jsonb_build_object('idx', v_o.idx, 'due0', v_o.due_on, 'due', v_due, 'start0', v_o.starts_on, 'start', v_start);
    IF v_due <> v_o.due_on THEN
      v_ids := v_ids || v_o.idx;
    END IF;
  END LOOP;

  UPDATE public.mkt_projects SET updated_at = now() WHERE id = v_p.id;
  INSERT INTO public.mkt_events (project_id, actor_user, actor_name, action, stage_idx, stage_name, from_to, data)
  VALUES (v_p.id, auth.uid(), public.mkt_actor(), 'moved', v_s.idx, left(v_s.name, 80),
          to_char(v_s.due_on, 'FMDD Mon') || ' → ' || to_char(p_day, 'FMDD Mon'), jsonb_build_object('stages', v_moved))
  RETURNING id INTO v_event;
  PERFORM public.mkt_stage_move_tell(v_p.id, v_ids);
  RETURN jsonb_build_object('event', v_event, 'later', greatest(coalesce(array_length(v_ids, 1), 0) - 1, 0));
END
$fn$;

CREATE OR REPLACE FUNCTION public.mkt_stage_move_undo(p_project uuid, p_event bigint)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_p   public.mkt_projects;
  v_e   public.mkt_events;
  v_n   integer;
  v_ids integer[];
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.create', 'marketing.edit', 'marketing.manage'], 'Marketing is not open to your account.');
  SELECT * INTO v_p FROM public.mkt_projects WHERE id = p_project FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That task is not there.' USING ERRCODE = 'P0002';
  END IF;
  PERFORM public.mkt_may_move(v_p.owner_staff);
  SELECT * INTO v_e FROM public.mkt_events WHERE id = p_event AND project_id = v_p.id AND action = 'moved' AND actor_user = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That move is not yours to take back.' USING ERRCODE = 'P0002';
  END IF;
  PERFORM 1 FROM public.mkt_stages WHERE project_id = v_p.id FOR UPDATE;
  -- Every stage still as the move left it, and none finished since.
  SELECT count(*), array_agg(s.idx) INTO v_n, v_ids
    FROM jsonb_to_recordset(v_e.data -> 'stages') AS m(idx integer, due date, start date)
    JOIN public.mkt_stages s ON s.project_id = v_p.id AND s.idx = m.idx AND s.due_on = m.due
                            AND s.starts_on IS NOT DISTINCT FROM m.start AND s.status <> 'done';
  IF v_p.status NOT IN ('active', 'paused', 'planning') OR v_n = 0 OR v_n <> jsonb_array_length(v_e.data -> 'stages') THEN
    RAISE EXCEPTION 'The task changed since, so the days were left as they are.' USING ERRCODE = 'PT409';
  END IF;
  UPDATE public.mkt_stages s SET due_on = m.due0, starts_on = m.start0, late_told_at = NULL
    FROM jsonb_to_recordset(v_e.data -> 'stages') AS m(idx integer, due0 date, start0 date)
   WHERE s.project_id = v_p.id AND s.idx = m.idx;
  UPDATE public.mkt_projects SET updated_at = now() WHERE id = v_p.id;
  PERFORM public.mkt_log(v_p.id, 'moved back', v_e.stage_idx, v_e.stage_name,
            split_part(v_e.from_to, ' → ', 2) || ' → ' || split_part(v_e.from_to, ' → ', 1));
  PERFORM public.mkt_stage_move_tell(v_p.id, v_ids);
  RETURN jsonb_build_object('stages', v_n);
END
$fn$;

-- ── Who may call what ──────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.mkt_shift_work_days(date, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_may_move(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_stage_move_tell(uuid, integer[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_shift_work_days(date, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_may_move(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_stage_move_tell(uuid, integer[]) TO service_role;
REVOKE ALL ON FUNCTION public.mkt_stage_move(uuid, integer, date, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_stage_move_undo(uuid, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_stage_move(uuid, integer, date, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_stage_move_undo(uuid, bigint) TO authenticated;

NOTIFY pgrst, 'reload schema';
