-- 20261231040000_marketing_in_charge_and_day_kind.sql
-- 2026-12-31 — Marketing › a task (the user, of a task's page and My Space: "for every task. i need to have a setting for me to set task pic, then the pic can be more
-- than one" — "PIC 不需要负责其中一个 subtask … like person in charge"; of New Task: "在 due 那边加多一个 toggle，写 working day 跟 normal day").
--
-- 1. WHO IS IN CHARGE. `mkt_projects.in_charge` — anybody on the team, any number up to 20, with a stage of it or without. A recurring task's are its series', for every run of
--    it: they are kept there alone and read from there.
--   mkt_in_charge_set(uuid,uuid[])    NEW   keeps them, a line on the trail, a notice to whoever is new (the owner's own)
--   mkt_task_in_charge(uuid,uuid[])   NEW   the page's: whoever opened the task, or a manager
-- 2. WHAT A STAGE'S DAYS ARE. `mkt_projects.every_day`: false — Monday to Friday, as until now; true — every day there is. In a rule that repeats on the day it is due: `anyDay`.
--   mkt_shift_days(date,integer,boolean)                     NEW   so many days on or back, of either kind
--   mkt_stage_dates(date,integer[],boolean)                  NEW   beside the one of working days, which it asks
--   mkt_own_day(date,date,date,integer,boolean)              NEW   the same
--   mkt_held_next(…, timestamptz, boolean)                   NEW   production's body with the kind of day; the one without it hands on `false`
--
-- By one statement swapped (whitespace-blind, exactly so many times) in production's bodies (md5(prosrc) without \r, read 2026-12-31):
--   mkt_stages_held()              caf12a4dc07b337c379a328eb54196a8     mkt_subtasks_held()            d417a55b654f070aececab64abe83ac6
--   mkt_date_back(uuid,date,date)  3a864c4d9f9f07837e895afcef3aa6da     mkt_run_make(uuid,integer,date) 70ddbaea7ce6ad4d11a442ac677c96df
--   mkt_recur_days(jsonb,date,integer) 57de4e8d1b91fe3da07a21ea7bf22fab mkt_task_begin(uuid,text)      a67206fcad19a0428bd66473ee388b2c
--   mkt_stage_move(uuid,integer,date,date) 1ae0c9aef3a7f91d6c9b5256b4dcbf72
--   mkt_waits_on(uuid,uuid)        406c050cb021c7a9d3cc7da9d061ff11     mkt_subtask_nudge(uuid)        7be6e0cb5c750b01fb11895a41674cad
--   mkt_board_rows(date,date)      96ad9762cdd6839c13d987d3b69f1d53     mkt_project_rows(text)         93657c66b7e469de6cd685d516dcfa0c
--   mkt_replace_scan(uuid)         ff68207ec0e73b63ebbe296fd9b113c3     mkt_replace_person(uuid,uuid,text[],text) abd63ec81416e8eb054ca80eb9b3af5e
--   mkt_held_next(…)               2087c4bb116072274dc7d2ae1eed83ec (the 11-argument one hands on to the new one)
-- With one argument more, so made anew from production's own definition in this transaction (a second overload would leave PostgREST two to choose from), their grants as they were:
--   mkt_task_create        6d639eb2ace35a90294d3576a57f45c9   + p_every boolean DEFAULT false
--   mkt_task_from_template cf61469792ebd3742c6d9024777e370e   + p_every boolean DEFAULT false
--   mkt_task_make          d402a28e3a876c0480c8a5eafa2ea575   + p_more jsonb DEFAULT NULL — { everyDay, inCharge: [staff] }
-- Every task there is stays as it was: nobody in charge, working days. Safe to run twice. PGlite: tests/member-sql/validate-marketing-in-charge.mjs, validate-marketing-day-kind.mjs.

BEGIN;

ALTER TABLE public.mkt_projects ADD COLUMN IF NOT EXISTS in_charge uuid[] NOT NULL DEFAULT '{}';
ALTER TABLE public.mkt_projects ADD COLUMN IF NOT EXISTS every_day boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.mkt_projects.in_charge IS 'Who is in charge of the task (staff ids, in the order they were picked), whether a stage of it is theirs or not. A recurring task''s: on its series alone, for every run.';
COMMENT ON COLUMN public.mkt_projects.every_day IS 'What its stages'' days are: false — working days, Monday to Friday; true — every day there is.';

-- ── The two ways a live body is changed here ──

CREATE OR REPLACE FUNCTION pg_temp.swap_text(p_name text, p_src text, p_old text, p_new text)
RETURNS text
LANGUAGE plpgsql AS $fn$
DECLARE
  v_pat   text := regexp_replace(regexp_replace(p_old, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g'), '\s+', '\\s+', 'g');
  v_n     integer;
  v_found text;
BEGIN
  SELECT count(*) INTO v_n FROM regexp_matches(p_src, v_pat, 'g');
  IF v_n <> 1 THEN
    RAISE EXCEPTION '%: its statement is there % times, not once — production changed since this migration was written: %', p_name, v_n, left(p_old, 80);
  END IF;
  v_found := (regexp_match(p_src, '(' || v_pat || ')'))[1];
  RETURN replace(p_src, v_found, p_new);
END
$fn$;

CREATE OR REPLACE FUNCTION pg_temp.swap_check(p_sig regprocedure, p_old text, p_new text)
RETURNS void
LANGUAGE plpgsql AS $fn$
BEGIN
  IF strpos((SELECT prosrc FROM pg_proc WHERE oid = p_sig), p_new) > 0 THEN
    RETURN;  -- already swapped
  END IF;
  EXECUTE pg_temp.swap_text(p_sig::text, pg_get_functiondef(p_sig), p_old, p_new);
END
$fn$;

-- ── The days ──

CREATE OR REPLACE FUNCTION public.mkt_shift_days(p_day date, p_n integer, p_every boolean)
RETURNS date
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
BEGIN
  RETURN CASE WHEN p_every THEN p_day + coalesce(p_n, 0) ELSE public.mkt_shift_work_days(p_day, p_n) END;
END
$$;
COMMENT ON FUNCTION public.mkt_shift_days(date, integer, boolean) IS 'Marketing: so many days on (or back) from a day — every day there is, or Monday to Friday.';

CREATE OR REPLACE FUNCTION public.mkt_stage_dates(p_base date, p_slas integer[], p_every boolean)
RETURNS TABLE(idx integer, starts_on date, due_on date)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_day date := p_base;
  i     integer;
BEGIN
  IF NOT coalesce(p_every, false) THEN
    RETURN QUERY SELECT d.idx, d.starts_on, d.due_on FROM public.mkt_stage_dates(p_base, p_slas) d;
    RETURN;
  END IF;
  FOR i IN 1 .. coalesce(array_length(p_slas, 1), 0) LOOP
    idx := i - 1;
    starts_on := CASE WHEN i = 1 THEN p_base ELSE v_day + 1 END;
    v_day := v_day + greatest(coalesce(p_slas[i], 1), 1);
    due_on := v_day;
    RETURN NEXT;
  END LOOP;
END
$$;
COMMENT ON FUNCTION public.mkt_stage_dates(date, integer[], boolean) IS 'Marketing: each stage''s first and last day from a day on, by the kind of day the task counts.';

CREATE OR REPLACE FUNCTION public.mkt_own_day(p_due date, p_starts date, p_came date, p_days integer, p_every boolean)
RETURNS date
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
BEGIN
  IF NOT coalesce(p_every, false) THEN
    RETURN public.mkt_own_day(p_due, p_starts, p_came, p_days);
  END IF;
  IF p_due IS NULL OR p_came < p_starts THEN
    RETURN p_due;
  END IF;
  RETURN greatest(p_due, p_came + greatest(coalesce(p_days, 1), 1));
END
$$;
COMMENT ON FUNCTION public.mkt_own_day(date, date, date, integer, boolean) IS 'Marketing: the day whoever something comes to is held to, by the kind of day the task counts.';

DO $held$
DECLARE
  v_old regprocedure := 'public.mkt_held_next(jsonb,text,text,text,text,date,date,integer,boolean,boolean,timestamptz)'::regprocedure;
  v_def text;
BEGIN
  IF to_regprocedure('public.mkt_held_next(jsonb,text,text,text,text,date,date,integer,boolean,boolean,timestamptz,boolean)') IS NOT NULL THEN
    RETURN;  -- there already
  END IF;
  v_def := pg_get_functiondef(v_old);
  v_def := pg_temp.swap_text('mkt_held_next', v_def, 'p_at timestamp with time zone)', 'p_at timestamp with time zone, p_every boolean)');
  v_def := pg_temp.swap_text('mkt_held_next', v_def, 'public.mkt_own_day(v_day, NULL, v_today, 1)', 'public.mkt_own_day(v_day, NULL, v_today, 1, p_every)');
  v_def := pg_temp.swap_text('mkt_held_next', v_def, 'public.mkt_own_day(v_day, NULL, v_today, p_days)', 'public.mkt_own_day(v_day, NULL, v_today, p_days, p_every)');
  v_def := pg_temp.swap_text('mkt_held_next', v_def, 'public.mkt_own_day(p_due, p_starts, v_today, p_days)', 'public.mkt_own_day(p_due, p_starts, v_today, p_days, p_every)');
  EXECUTE v_def;
END
$held$;
COMMENT ON FUNCTION public.mkt_held_next(jsonb, text, text, text, text, date, date, integer, boolean, boolean, timestamptz, boolean) IS 'Marketing: one step from hand to hand, and the day it leaves its person — by the kind of day the task counts.';

CREATE OR REPLACE FUNCTION public.mkt_held_next(p_held jsonb, p_was text, p_is text, p_from text, p_to text, p_due date, p_starts date, p_days integer, p_hand boolean, p_asked boolean, p_at timestamp with time zone)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
BEGIN
  RETURN public.mkt_held_next(p_held, p_was, p_is, p_from, p_to, p_due, p_starts, p_days, p_hand, p_asked, p_at, false);
END
$$;

-- Whoever has something is held to a day of their own, by the kind of day its task counts.
SELECT pg_temp.swap_check('public.mkt_stages_held()',
  $old$v_ask  boolean := NEW.status = 'review';$old$,
  $new$v_ask  boolean := NEW.status = 'review';
  v_every boolean := coalesce((SELECT p.every_day FROM public.mkt_projects p WHERE p.id = NEW.project_id), false);$new$);
SELECT pg_temp.swap_check('public.mkt_stages_held()',
  $old$NEW.due_on, NEW.starts_on, NEW.sla, v_hand, v_ask, now());$old$,
  $new$NEW.due_on, NEW.starts_on, NEW.sla, v_hand, v_ask, now(), v_every);$new$);
SELECT pg_temp.swap_check('public.mkt_stages_held()',
  $old$(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date, 1))$old$,
  $new$(now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date, 1, v_every))$new$);
SELECT pg_temp.swap_check('public.mkt_subtasks_held()',
  $old$v_hand boolean := NEW.held ? 'hand';$old$,
  $new$v_hand boolean := NEW.held ? 'hand';
  v_every boolean := coalesce((SELECT p.every_day FROM public.mkt_projects p WHERE p.id = NEW.project_id), false);$new$);
SELECT pg_temp.swap_check('public.mkt_subtasks_held()',
  $old$NEW.due_on, NULL, 1, v_hand, v_was <> 'yes', now());$old$,
  $new$NEW.due_on, NULL, 1, v_hand, v_was <> 'yes', now(), v_every);$new$);

-- Its stages counted back from the day it is due; a run of a recurring task as its series counts.
SELECT pg_temp.swap_check('public.mkt_date_back(uuid,date,date)',
  $old$v_prev date;
  r      record;$old$,
  $new$v_prev date;
  v_every boolean := coalesce((SELECT p.every_day FROM public.mkt_projects p WHERE p.id = p_project), false);
  r      record;$new$);
SELECT pg_temp.swap_check('public.mkt_date_back(uuid,date,date)',
  $old$public.mkt_shift_work_days(v_day, -r.sla)$old$, $new$public.mkt_shift_days(v_day, -r.sla, v_every)$new$);
SELECT pg_temp.swap_check('public.mkt_date_back(uuid,date,date)',
  $old$public.mkt_shift_work_days(v_prev, 1)$old$, $new$public.mkt_shift_days(v_prev, 1, v_every)$new$);
SELECT pg_temp.swap_check('public.mkt_run_make(uuid,integer,date)',
  $old$workflow_id, workflow_version, workflow_name, overdue, finish, canvas_def)
  VALUES$old$,
  $new$workflow_id, workflow_version, workflow_name, overdue, finish, canvas_def, every_day)
  VALUES$new$);
SELECT pg_temp.swap_check('public.mkt_run_make(uuid,integer,date)',
  $old$v_s.workflow_id, v_s.workflow_version, v_s.workflow_name, v_s.overdue, v_s.finish, v_s.canvas_def)$old$,
  $new$v_s.workflow_id, v_s.workflow_version, v_s.workflow_name, v_s.overdue, v_s.finish, v_s.canvas_def, v_s.every_day)$new$);
SELECT pg_temp.swap_check('public.mkt_run_make(uuid,integer,date)',
  $old$WHERE x.project_id = p_series ORDER BY x.idx)) d$old$,
  $new$WHERE x.project_id = p_series ORDER BY x.idx), v_s.every_day) d$new$);
SELECT pg_temp.swap_check('public.mkt_recur_days(jsonb,date,integer)',
  $old$public.mkt_shift_work_days(u.d, -coalesce((p_rule ->> 'lead')::integer, 0))$old$,
  $new$public.mkt_shift_days(u.d, -coalesce((p_rule ->> 'lead')::integer, 0), coalesce((p_rule ->> 'anyDay')::boolean, false))$new$);
SELECT pg_temp.swap_check('public.mkt_task_begin(uuid,text)',
  $old$WHERE x.project_id = v_p.id ORDER BY x.idx)) d$old$,
  $new$WHERE x.project_id = v_p.id ORDER BY x.idx), v_p.every_day) d$new$);

-- A stage moved takes the later ones along by as many days, of the kind its task counts.
SELECT pg_temp.swap_check('public.mkt_stage_move(uuid,integer,date,date)',
  $old$WHERE extract(isodow FROM d) < 6;$old$, $new$WHERE v_p.every_day OR extract(isodow FROM d) < 6;$new$);
SELECT pg_temp.swap_check('public.mkt_stage_move(uuid,integer,date,date)',
  $old$public.mkt_shift_work_days(v_o.due_on, v_n)$old$, $new$public.mkt_shift_days(v_o.due_on, v_n, v_p.every_day)$new$);
SELECT pg_temp.swap_check('public.mkt_stage_move(uuid,integer,date,date)',
  $old$public.mkt_shift_work_days(v_o.starts_on, v_n)$old$, $new$public.mkt_shift_days(v_o.starts_on, v_n, v_p.every_day)$new$);
SELECT pg_temp.swap_check('public.mkt_stage_move(uuid,integer,date,date)',
  $old$p_day, starts_on, sla, true, false, now())$old$, $new$p_day, starts_on, sla, true, false, now(), v_p.every_day)$new$);

-- ── Who is in charge ──

-- Whoever is in it already stays, though they have left since; anybody new is on the team.
CREATE OR REPLACE FUNCTION public.mkt_in_charge_set(p_project uuid, p_people uuid[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_p      public.mkt_projects;
  v_people uuid[] := ARRAY(SELECT u.x FROM unnest(coalesce(p_people, '{}'::uuid[])) WITH ORDINALITY AS u(x, n) WHERE u.x IS NOT NULL GROUP BY u.x ORDER BY min(u.n));
  v_new    uuid;
BEGIN
  SELECT * INTO v_p FROM public.mkt_projects WHERE id = p_project FOR UPDATE;
  IF cardinality(v_people) > 20 THEN
    RAISE EXCEPTION 'At most 20 people are in charge.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(v_people) x WHERE NOT (x = ANY (v_p.in_charge)) AND NOT EXISTS (SELECT 1 FROM public.mkt_roster() r WHERE r.staff_id = x)) THEN
    RAISE EXCEPTION 'Somebody picked is not on Marketing''s team.' USING ERRCODE = '22023';
  END IF;
  IF v_people = v_p.in_charge THEN
    RETURN;
  END IF;
  UPDATE public.mkt_projects SET in_charge = v_people, updated_at = now() WHERE id = v_p.id;
  PERFORM public.mkt_log(v_p.id, 'in charge',
            p_from_to => nullif(array_to_string(ARRAY(SELECT coalesce(public.mkt_staff_name(u.x), 'Somebody') FROM unnest(v_people) WITH ORDINALITY AS u(x, n) ORDER BY u.n), ', '), ''),
            p_data => jsonb_build_object('people', to_jsonb(v_people), 'was', to_jsonb(v_p.in_charge)));
  FOREACH v_new IN ARRAY v_people LOOP
    IF NOT (v_new = ANY (v_p.in_charge)) THEN
      PERFORM public.mkt_notify(v_new, v_p.id, 'You''re in charge of "' || v_p.title || '"', v_p.track_id, 'task');
    END IF;
  END LOOP;
END
$$;
COMMENT ON FUNCTION public.mkt_in_charge_set(uuid, uuid[]) IS 'Marketing: keeps who is in charge of a task (a recurring task''s: its series). Asked by mkt_task_in_charge and mkt_task_make, which ask who may.';

CREATE OR REPLACE FUNCTION public.mkt_task_in_charge(p_project uuid, p_people uuid[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_p  public.mkt_projects;
  v_me uuid := public.mkt_me_staff();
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
    PERFORM public.mkt_need(ARRAY['marketing.manage'], 'Only whoever opened the task, or Marketing''s managers, say who is in charge.');
  END IF;
  IF v_p.status IN ('done', 'cancelled') THEN
    RAISE EXCEPTION 'This task is closed.' USING ERRCODE = '22023';
  END IF;
  PERFORM public.mkt_in_charge_set(v_p.id, p_people);
END
$$;
COMMENT ON FUNCTION public.mkt_task_in_charge(uuid, uuid[]) IS 'Marketing: who is in charge of a task — whoever opened it, or Marketing · Manage; of a run: of the whole recurring task.';

-- They wait for it, whoever has it: they may nudge.
SELECT pg_temp.swap_check('public.mkt_waits_on(uuid,uuid)',
  $old$AND (p.owner_staff = p_staff
            OR EXISTS$old$,
  $new$AND (p.owner_staff = p_staff
            OR EXISTS (SELECT 1 FROM public.mkt_projects q WHERE q.id = coalesce(p.series_id, p.id) AND p_staff = ANY (q.in_charge))
            OR EXISTS$new$);
SELECT pg_temp.swap_check('public.mkt_subtask_nudge(uuid)',
  $old$AND NOT coalesce(v_me = v_s.owner_staff OR (v_t.status = 'ready' AND v_me = v_t.assignee), false) THEN$old$,
  $new$AND NOT coalesce(v_me = v_s.owner_staff OR (v_t.status = 'ready' AND v_me = v_t.assignee), false)
     AND NOT EXISTS (SELECT 1 FROM public.mkt_projects q WHERE q.id = coalesce(v_p.series_id, v_p.id) AND v_me = ANY (q.in_charge)) THEN$new$);

-- What the board and a task's page say of it: only where there is something to say.
SELECT pg_temp.swap_check('public.mkt_board_rows(date,date)',
  $old$'updatedAt', p.updated_at, 'doneAt', p.done_at,$old$,
  $new$'updatedAt', p.updated_at, 'doneAt', p.done_at,
                             'inCharge', (SELECT nullif(to_jsonb(q.in_charge), '[]'::jsonb) FROM public.mkt_projects q WHERE q.id = coalesce(p.series_id, p.id)),
                             'everyDay', nullif(p.every_day, false),$new$);
SELECT pg_temp.swap_check('public.mkt_board_rows(date,date)',
  $old$SELECT p.owner_staff FROM public.mkt_projects p WHERE p.id = ANY (v_ids)
      UNION$old$,
  $new$SELECT p.owner_staff FROM public.mkt_projects p WHERE p.id = ANY (v_ids)
      UNION SELECT unnest(q.in_charge) FROM public.mkt_projects p JOIN public.mkt_projects q ON q.id = coalesce(p.series_id, p.id) WHERE p.id = ANY (v_ids)
      UNION$new$);
SELECT pg_temp.swap_check('public.mkt_project_rows(text)',
  $old$'updatedAt', v_p.updated_at, 'doneAt', v_p.done_at,$old$,
  $new$'updatedAt', v_p.updated_at, 'doneAt', v_p.done_at,
      -- A run's are its series'.
      'inCharge', (SELECT to_jsonb(x.in_charge) FROM public.mkt_projects x WHERE x.id = coalesce(v_p.series_id, v_p.id)),
      'everyDay', nullif(v_p.every_day, false),$new$);

-- Replace Person: a place of theirs like any other.
SELECT pg_temp.swap_check('public.mkt_replace_scan(uuid)',
  $old$WHERE p.owner_staff IS NOT NULL AND p.status NOT IN ('done', 'cancelled')
     AND (p_staff IS NULL OR p.owner_staff = p_staff);$old$,
  $new$WHERE p.owner_staff IS NOT NULL AND p.status NOT IN ('done', 'cancelled')
     AND (p_staff IS NULL OR p.owner_staff = p_staff);

  -- A task they are in charge of, still open (a recurring one: its series).
  RETURN QUERY
  SELECT c.who, 'own'::text, 'chg:' || p.id::text, 'charge'::text, p.id,
         jsonb_build_object('track', p.track_id, 'title', p.title, 'kind', p.kind, 'status', p.status, 'due', p.due_on,
                            'series', p.kind = 'recurring' AND p.series_id IS NULL)
    FROM public.mkt_projects p CROSS JOIN LATERAL unnest(p.in_charge) AS c(who)
   WHERE p.status NOT IN ('done', 'cancelled') AND p.deleted_at IS NULL
     AND (p_staff IS NULL OR c.who = p_staff);$new$);
SELECT pg_temp.swap_check('public.mkt_replace_person(uuid,uuid,text[],text)',
  $old$ELSE
      UPDATE public.mkt_projects SET owner_staff = p_to WHERE id = v_id AND owner_staff = p_from;$old$,
  $new$ELSIF v_key LIKE 'chg:%' THEN
      SELECT p_to = ANY (p.in_charge) INTO v_dupe FROM public.mkt_projects p WHERE p.id = v_id FOR UPDATE;
      UPDATE public.mkt_projects SET in_charge = CASE WHEN v_dupe THEN array_remove(in_charge, p_from) ELSE array_replace(in_charge, p_from, p_to) END WHERE id = v_id;
      PERFORM public.mkt_log(v_id, 'replaced', NULL, NULL, v_from || ' → ' || v_to, v_reason,
                p_data => jsonb_build_object('role', 'charge', 'rec', v_rec, 'dupe', v_dupe, 'swap', v_from || ' → ' || v_to));
    ELSE
      UPDATE public.mkt_projects SET owner_staff = p_to WHERE id = v_id AND owner_staff = p_from;$new$);

-- ── A task is made with both ──

DO $make$
DECLARE
  v_def text;
BEGIN
  IF to_regprocedure('public.mkt_task_create(uuid,text,text,text,text,jsonb,jsonb,uuid,jsonb,jsonb)') IS NOT NULL THEN
    v_def := pg_get_functiondef('public.mkt_task_create(uuid,text,text,text,text,jsonb,jsonb,uuid,jsonb,jsonb)'::regprocedure);
    v_def := pg_temp.swap_text('mkt_task_create', v_def, 'p_pic jsonb DEFAULT NULL::jsonb)', 'p_pic jsonb DEFAULT NULL::jsonb, p_every boolean DEFAULT false)');
    v_def := pg_temp.swap_text('mkt_task_create', v_def, $old$'lead', (SELECT sum((x ->> 'sla')::integer) FROM jsonb_array_elements(v_clean) x));$old$,
      $new$'lead', (SELECT sum((x ->> 'sla')::integer) FROM jsonb_array_elements(v_clean) x))
                || CASE WHEN p_every THEN '{"anyDay": true}'::jsonb ELSE '{}'::jsonb END;$new$);
    v_def := pg_temp.swap_text('mkt_task_create', v_def, $old$pic2_whatsapp, link_code, link2_code)
  VALUES$old$, $new$pic2_whatsapp, link_code, link2_code, every_day)
  VALUES$new$);
    v_def := pg_temp.swap_text('mkt_task_create', v_def, $old$CASE WHEN v_picn > 0 AND NOT v_wait AND v_pic2 IS NOT NULL THEN replace(gen_random_uuid()::text, '-', '') END)
  RETURNING id INTO v_id;$old$, $new$CASE WHEN v_picn > 0 AND NOT v_wait AND v_pic2 IS NOT NULL THEN replace(gen_random_uuid()::text, '-', '') END,
          coalesce(p_every, false))
  RETURNING id INTO v_id;$new$);
    v_def := pg_temp.swap_text('mkt_task_create', v_def, $old$ARRAY(SELECT (y ->> 'sla')::integer FROM jsonb_array_elements(v_clean) y)) d$old$,
      $new$ARRAY(SELECT (y ->> 'sla')::integer FROM jsonb_array_elements(v_clean) y), coalesce(p_every, false)) d$new$);
    DROP FUNCTION public.mkt_task_create(uuid, text, text, text, text, jsonb, jsonb, uuid, jsonb, jsonb);
    EXECUTE v_def;
  END IF;

  IF to_regprocedure('public.mkt_task_from_template(uuid,integer,uuid,text,text,text,text,jsonb,jsonb,uuid,jsonb,jsonb)') IS NOT NULL THEN
    v_def := pg_get_functiondef('public.mkt_task_from_template(uuid,integer,uuid,text,text,text,text,jsonb,jsonb,uuid,jsonb,jsonb)'::regprocedure);
    v_def := pg_temp.swap_text('mkt_task_from_template', v_def, 'p_pic jsonb DEFAULT NULL::jsonb)', 'p_pic jsonb DEFAULT NULL::jsonb, p_every boolean DEFAULT false)');
    v_def := pg_temp.swap_text('mkt_task_from_template', v_def, 'p_recur, p_source, p_minutes, p_pic);', 'p_recur, p_source, p_minutes, p_pic, p_every);');
    DROP FUNCTION public.mkt_task_from_template(uuid, integer, uuid, text, text, text, text, jsonb, jsonb, uuid, jsonb, jsonb);
    EXECUTE v_def;
  END IF;

  IF to_regprocedure('public.mkt_task_make(uuid,text,text,text,text,jsonb,jsonb,uuid,jsonb,jsonb,uuid,integer,date,uuid)') IS NOT NULL THEN
    v_def := pg_get_functiondef('public.mkt_task_make(uuid,text,text,text,text,jsonb,jsonb,uuid,jsonb,jsonb,uuid,integer,date,uuid)'::regprocedure);
    v_def := pg_temp.swap_text('mkt_task_make', v_def, 'p_draft uuid DEFAULT NULL::uuid)', 'p_draft uuid DEFAULT NULL::uuid, p_more jsonb DEFAULT NULL::jsonb)');
    v_def := pg_temp.swap_text('mkt_task_make', v_def, 'v_recur jsonb := p_recur;', $new$v_recur jsonb := p_recur;
  v_every boolean := coalesce(p_more -> 'everyDay' = 'true'::jsonb, false);$new$);
    v_def := pg_temp.swap_text('mkt_task_make', v_def, 'p_stages, v_recur, p_source, p_minutes, p_pic)
                 ELSE', 'p_stages, v_recur, p_source, p_minutes, p_pic, v_every)
                 ELSE');
    v_def := pg_temp.swap_text('mkt_task_make', v_def, 'p_source, p_minutes, p_pic) END;', 'p_source, p_minutes, p_pic, v_every) END;');
    v_def := pg_temp.swap_text('mkt_task_make', v_def, 'IF p_draft IS NOT NULL THEN
    UPDATE public.mkt_projects SET draft_id = p_draft WHERE id = v_id;', $new$IF jsonb_typeof(p_more -> 'inCharge') = 'array' AND jsonb_array_length(p_more -> 'inCharge') > 0 THEN
    PERFORM public.mkt_in_charge_set(v_id, ARRAY(SELECT x.v::uuid FROM jsonb_array_elements_text(p_more -> 'inCharge') WITH ORDINALITY AS x(v, n) ORDER BY x.n));
  END IF;
  IF p_draft IS NOT NULL THEN
    UPDATE public.mkt_projects SET draft_id = p_draft WHERE id = v_id;$new$);
    DROP FUNCTION public.mkt_task_make(uuid, text, text, text, text, jsonb, jsonb, uuid, jsonb, jsonb, uuid, integer, date, uuid);
    EXECUTE v_def;
  END IF;
END
$make$;

-- ── Who may call them ──

REVOKE ALL ON FUNCTION public.mkt_shift_days(date, integer, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_stage_dates(date, integer[], boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_own_day(date, date, date, integer, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_held_next(jsonb, text, text, text, text, date, date, integer, boolean, boolean, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_held_next(jsonb, text, text, text, text, date, date, integer, boolean, boolean, timestamptz, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_in_charge_set(uuid, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_shift_days(date, integer, boolean), public.mkt_stage_dates(date, integer[], boolean), public.mkt_own_day(date, date, date, integer, boolean),
  public.mkt_held_next(jsonb, text, text, text, text, date, date, integer, boolean, boolean, timestamptz), public.mkt_held_next(jsonb, text, text, text, text, date, date, integer, boolean, boolean, timestamptz, boolean),
  public.mkt_in_charge_set(uuid, uuid[]) TO service_role;

REVOKE ALL ON FUNCTION public.mkt_task_in_charge(uuid, uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_task_create(uuid, text, text, text, text, jsonb, jsonb, uuid, jsonb, jsonb, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_task_from_template(uuid, integer, uuid, text, text, text, text, jsonb, jsonb, uuid, jsonb, jsonb, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_task_make(uuid, text, text, text, text, jsonb, jsonb, uuid, jsonb, jsonb, uuid, integer, date, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_task_in_charge(uuid, uuid[]), public.mkt_task_create(uuid, text, text, text, text, jsonb, jsonb, uuid, jsonb, jsonb, boolean),
  public.mkt_task_from_template(uuid, integer, uuid, text, text, text, text, jsonb, jsonb, uuid, jsonb, jsonb, boolean),
  public.mkt_task_make(uuid, text, text, text, text, jsonb, jsonb, uuid, jsonb, jsonb, uuid, integer, date, uuid, jsonb) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
