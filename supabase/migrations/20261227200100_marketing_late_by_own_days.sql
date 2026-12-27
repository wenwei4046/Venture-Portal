-- Marketing View v2, second round — LATE IS ONE'S OWN (Loo, 27 Dec 2026): "前面的人迟到的话，就算上一个 stage 的人，这个 stage 的人就算
-- on time，但是他可以知道，按照整个 total task 的 timeline 来看，他自己的 stage 其实已经过时了，所以他自己要加急去 cover 前面的人."
--
-- A stage had one day, the plan's, and whoever had it once that day was over was late: also somebody it had come to a day after it.
-- Now whoever has it is held to a day of their own, `day_on`, and the plan's stays beside it, `due_on`:
--
--   it comes in time (before the day it is planned to begin)   the plan's day
--   it comes late — the one before was late, or it was         the later of the plan's day and the day it came + the stage's own
--     passed on late                                           working days, counted as the plan counts them: the day it comes
--                                                              is not one of them
--   somebody sets a day while they have it, or gives it to     that day
--     them with one
--   it is sent back to be changed                              a day still to come stays; on that day or after it, the stage's
--                                                              own working days again
--   somebody has to say yes to it                              the later of the stage's day and one working day after it was sent
--   a sub-task, which has no working days of its own           its day; passed on or sent back on it or after it, one working day
--
-- (The last three are the integrator's decisions of the same day.) One rule in one place: mkt_held_next() — lib/marketing/stand.ts
-- has the same one, and tests/member-sql/own-days.json is the table of cases both are held to. The two tables keep the day themselves,
-- by a trigger: nine functions put work into somebody's hands, and none of them can forget it. `held` is what the rule has to remember.
--
-- WHAT READS IT. For a person: mkt_overdue_sweep (whom it rings, and when), mkt_shell (the figures on the menu), mkt_buddy, mkt_home_cups,
-- mkt_replace_scan, the notices of mkt_advance, mkt_stage_reassign and mkt_subtask_change, how late a sub-task may be due
-- (mkt_subtask_add, mkt_subtask_change), a claim's task (payment_requests_json), the client's calendar (mkt_pic_calendar) and
-- mkt_tracking. Handed over beside the plan's, for the pages: mkt_board_rows, mkt_project_rows,
-- mkt_campaign_whole, mkt_product_project_rows. The PLAN's day stays what it was for: mkt_stage_dates, mkt_date_back, mkt_task_create,
-- mkt_task_begin, mkt_run_make, mkt_product_run_next, mkt_deliverable_plan, mkt_quote_assign — and the task's own day.
--
-- TRACKING. A stage is held against the day whoever had it was held to, read out of the log (mkt_day_then): what #1365 counted neither
-- way — it came after its day was over — counts now, by its own days. Whoever had it when their day passed still answers for it when it
-- is passed on. The next four weeks give what comes late its own days too.
--
-- Every function here starts from PRODUCTION's body (read 2026-12-27, md5(prosrc)), its statements swapped (pg_temp.swap_check —
-- production's own statement, whitespace-blind, exactly once):
--   mkt_stage_move             b32301e460e90be691897bb4a09426fe   mkt_stage_move_undo    1793f29cbc7328df340476c22604c08d
--   mkt_advance                1ff017930d6429ecf6f8e4a577ff3961   mkt_stage_reassign     7d3dbe4996ea871429c58f822652f977
--   mkt_subtask_add            ab6906a1461d6eadfacecc55a60c56e5   mkt_subtask_change     e8fc56604737d28a85cea59736620ef8
--   mkt_overdue_sweep          be4d75503fb49e75be8fb7ea52f84b2b   mkt_shell              dc65c1f7ae2283c85bd1c8bc0dcb23d2
--   mkt_buddy                  f72ddacc6fed999f86afd561ec979758   mkt_home_cups          ea6c70720063c32be46059ec2f586874
--   mkt_replace_scan           a99df3f8167d1973e9465547bca0d9cc   mkt_board_rows         c66f6ba5bdd4912c0608d27f07c2b2d9
--   mkt_project_rows           93b069de08b37e74c45cb168941a6d86   mkt_campaign_whole     b128378eda60edaf7f8ff29bc494b4c3
--   mkt_product_project_rows   d0b8dbe5c29250a526b81893158be369   mkt_pic_calendar       0477f9eb80fc90dbe9aa002ab94d95f0
--   payment_requests_json      b6f9710b867fc9712dfc07f34e23de1d   mkt_tracking           29acfe1609ceb245aee98c77c794c452
-- The app as it runs reads on: a `due` the menu, the buddy or Tracking is handed is the person's own, every other row only grows, and
-- a day it moves is taken by the day it was planned for or the one it is held to.
-- Safe to run twice. PGlite: tests/member-sql/validate-marketing-late.mjs, validate-marketing-tracking.mjs.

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

-- ── 1. The rule ─────────────────────────────────────────────────────────────────────────────────────────────────────

-- The day whoever something comes to is held to. `p_starts`: the day it is planned to begin — before it, it came in time.
CREATE OR REPLACE FUNCTION public.mkt_own_day(p_due date, p_starts date, p_came date, p_days integer)
RETURNS date
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
BEGIN
  IF p_due IS NULL OR p_came < p_starts THEN
    RETURN p_due;
  END IF;
  RETURN greatest(p_due, public.mkt_shift_work_days(p_came, greatest(coalesce(p_days, 1), 1)));
END
$fn$;

-- One step of a stage, or of a sub-task, from hand to hand. How it stood (`p_was`) and stands (`p_is`): `plan` nobody's yet, `do`
-- somebody has it to do, `yes` it waits for one, `done` — and `new`, what is there with its task: the first stage, a sub-task given.
-- Whose it was and is; the plan's day, the day it is planned to begin, its working days; whether somebody sets the day by hand;
-- whether somebody is asked for a yes who was not; when.
--   own    the day whoever does it is held to, and `who` that is
--   day    the day whoever has it now is held to: `own`, or a yes's
--   set    the office day somebody last set its day by hand: given to somebody that day, it was set for them
--   late   the day of everybody it was taken from with that day over: what comes back to them goes on where they left it
CREATE OR REPLACE FUNCTION public.mkt_held_next(p_held jsonb, p_was text, p_is text, p_from text, p_to text, p_due date, p_starts date,
                                                p_days integer, p_hand boolean, p_asked boolean, p_at timestamptz)
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
DECLARE
  v_today date  := (p_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  v_held  jsonb := coalesce(p_held, '{}'::jsonb);
  v_day   date;
BEGIN
  IF p_is = 'plan' THEN
    RETURN CASE WHEN p_hand THEN jsonb_build_object('set', v_today)
                WHEN v_held ? 'set' THEN jsonb_build_object('set', v_held -> 'set') ELSE '{}'::jsonb END;
  END IF;
  IF p_hand THEN
    RETURN jsonb_build_object('set', v_today, 'own', p_due, 'day', p_due, 'who', CASE WHEN p_is = 'do' THEN p_to ELSE coalesce(v_held ->> 'who', p_to) END);
  END IF;
  IF p_is IN ('yes', 'done') THEN
    IF NOT v_held ? 'who' THEN
      v_held := v_held || jsonb_build_object('own', p_due, 'who', p_to);
    END IF;
    v_day := (v_held ->> 'own')::date;
    IF p_is = 'yes' AND NOT p_asked THEN
      RETURN v_held;
    END IF;
    RETURN v_held || jsonb_build_object('day', CASE WHEN p_is = 'yes' THEN public.mkt_own_day(v_day, NULL, v_today, 1) ELSE v_day END);
  END IF;
  IF p_was = 'do' THEN
    IF p_from = p_to THEN
      RETURN v_held;
    END IF;
    IF p_at > ((v_held ->> 'own')::date + time '18:00') AT TIME ZONE 'Asia/Kuala_Lumpur' THEN
      v_held := v_held || jsonb_build_object('late', coalesce(v_held -> 'late', '{}'::jsonb) || jsonb_build_object(p_from, v_held -> 'own'));
    END IF;
    v_day := CASE WHEN v_held -> 'late' ? p_to THEN (v_held -> 'late' ->> p_to)::date
                  WHEN v_held ->> 'set' = v_today::text THEN p_due
                  ELSE public.mkt_own_day(p_due, p_starts, v_today, p_days) END;
  ELSIF p_was = 'new' THEN
    v_day := p_due;
  ELSIF p_was IN ('yes', 'done') AND v_held ->> 'who' = p_to THEN
    v_day := (v_held ->> 'own')::date;
    IF v_day <= v_today THEN
      v_day := public.mkt_own_day(v_day, NULL, v_today, p_days);
    END IF;
  ELSE
    -- Opened; or passed on while it waited for its yes and sent back now: it comes to them.
    v_day := public.mkt_own_day(p_due, p_starts, v_today, p_days);
  END IF;
  RETURN v_held || jsonb_build_object('own', v_day, 'day', v_day, 'who', p_to);
END
$fn$;

-- ── 2. The tables keep it ───────────────────────────────────────────────────────────────────────────────────────────

ALTER TABLE public.mkt_stages   ADD COLUMN IF NOT EXISTS day_on date, ADD COLUMN IF NOT EXISTS held jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.mkt_subtasks ADD COLUMN IF NOT EXISTS day_on date, ADD COLUMN IF NOT EXISTS held jsonb NOT NULL DEFAULT '{}'::jsonb;
COMMENT ON COLUMN public.mkt_stages.day_on IS 'The day whoever has it now is held to — who does it, or who has to say yes; once it is done, the day whoever did it was. NULL: nobody has it yet, the plan''s day (due_on) stands. Kept by mkt_held_next().';
COMMENT ON COLUMN public.mkt_subtasks.day_on IS 'As mkt_stages.day_on.';
COMMENT ON COLUMN public.mkt_stages.held IS 'What mkt_held_next() remembers of whose day is which; only it writes here.';
COMMENT ON COLUMN public.mkt_subtasks.held IS 'As mkt_stages.held.';

-- What is in somebody's hands already, or was: since it last came to them.
UPDATE public.mkt_stages s
   SET held = jsonb_build_object('own', x.own, 'day', x.day, 'who', coalesce(s.owner_staff::text, '-')), day_on = x.day
  FROM (SELECT s.project_id, s.idx, o.own,
               CASE WHEN s.status = 'review' THEN public.mkt_own_day(o.own, NULL, (coalesce(s.submitted_at, s.entered_at, now()) AT TIME ZONE 'Asia/Kuala_Lumpur')::date, 1)
                    ELSE o.own END AS day
          FROM public.mkt_stages s
          CROSS JOIN LATERAL (SELECT (s.entered_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date AS came) c
          CROSS JOIN LATERAL (SELECT CASE
                 WHEN c.came IS NULL OR (s.idx = 0 AND c.came <= s.starts_on) THEN s.due_on
                 WHEN EXISTS (SELECT 1 FROM public.mkt_events e
                               WHERE e.project_id = s.project_id AND e.action = 'moved' AND e.stage_idx = s.idx
                                 AND (e.at AT TIME ZONE 'Asia/Kuala_Lumpur')::date >= c.came) THEN s.due_on
                 WHEN s.status = 'changes' AND s.due_on > c.came THEN s.due_on
                 ELSE public.mkt_own_day(s.due_on, s.starts_on, c.came, s.sla) END AS own) o
         WHERE s.status <> 'planned' AND s.due_on IS NOT NULL) x
 WHERE x.project_id = s.project_id AND x.idx = s.idx AND s.held = '{}'::jsonb;
UPDATE public.mkt_subtasks t
   SET held = jsonb_build_object('own', x.own, 'day', x.day, 'who', t.assignee::text), day_on = x.day
  FROM (SELECT t.id, o.own,
               CASE WHEN t.status = 'ready' THEN public.mkt_own_day(o.own, NULL, (coalesce((t.delivery ->> 'at')::timestamptz, t.updated_at) AT TIME ZONE 'Asia/Kuala_Lumpur')::date, 1)
                    ELSE o.own END AS day
          FROM public.mkt_subtasks t
          CROSS JOIN LATERAL (SELECT (max(e.at) AT TIME ZONE 'Asia/Kuala_Lumpur')::date AS came FROM public.mkt_events e
                               WHERE e.project_id = t.project_id AND e.data ->> 'subtask' = t.id::text AND e.action IN ('subtask reassigned', 'delivery returned')) c
          CROSS JOIN LATERAL (SELECT CASE WHEN c.came IS NULL THEN t.due_on ELSE public.mkt_own_day(t.due_on, NULL, c.came, 1) END AS own) o
         WHERE t.due_on IS NOT NULL) x
 WHERE x.id = t.id AND t.held = '{}'::jsonb;

-- After mkt_stages_engine_v2, by its name. A move by hand says so in `held` ("hand"); one taken back puts `held` as it was.
CREATE OR REPLACE FUNCTION public.mkt_stages_held()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $fn$
DECLARE
  v_kind jsonb := '{"planned": "plan", "todo": "do", "accepted": "do", "changes": "do", "review": "yes", "done": "done"}';
  v_was  text := 'new';
  v_is   text := v_kind ->> NEW.status;
  v_from text := '-';
  v_to   text := coalesce(NEW.owner_staff::text, '-');
  v_hand boolean := NEW.held ? 'hand';
  v_ask  boolean := NEW.status = 'review';
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.held IS DISTINCT FROM OLD.held AND NOT v_hand THEN
      NEW.day_on := (NEW.held ->> 'day')::date;
      RETURN NEW;
    END IF;
    v_was := CASE WHEN OLD.status = 'planned' AND NEW.idx = 0 THEN 'new' ELSE v_kind ->> OLD.status END;
    v_from := coalesce(OLD.owner_staff::text, '-');
    v_hand := v_hand OR (NEW.due_on IS DISTINCT FROM OLD.due_on AND v_was IN ('do', 'yes'));
    -- Handed in, on to the next level, or somebody else asked in an approver's place.
    v_ask := v_ask AND (OLD.status <> 'review' OR NEW.appr_idx <> OLD.appr_idx
             OR NOT public.mkt_stage_waits(NEW.appr, NEW.appr_idx, NEW.appr_ok) <@ public.mkt_stage_waits(OLD.appr, OLD.appr_idx, OLD.appr_ok));
  END IF;
  NEW.held := public.mkt_held_next(NEW.held - 'hand', v_was, v_is, v_from, v_to, NEW.due_on, NEW.starts_on, NEW.sla, v_hand, v_ask, now());
  NEW.day_on := (NEW.held ->> 'day')::date;
  IF TG_OP = 'UPDATE' THEN
    -- Another day: whoever is late with it is told anew (mkt_overdue_sweep).
    IF NEW.day_on IS DISTINCT FROM OLD.day_on THEN
      NEW.late_told_at := NULL;
    END IF;
    -- What its sub-tasks delivered is the new person's to look at from now on.
    IF v_is = 'do' AND v_from <> v_to THEN
      UPDATE public.mkt_subtasks t
         SET held = t.held || jsonb_build_object('day', public.mkt_own_day((t.held ->> 'day')::date, NULL, (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date, 1))
       WHERE t.project_id = NEW.project_id AND t.stage_idx = NEW.idx AND t.status = 'ready';
    END IF;
  END IF;
  RETURN NEW;
END
$fn$;

CREATE OR REPLACE FUNCTION public.mkt_subtasks_held()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $fn$
DECLARE
  v_kind jsonb := '{"todo": "do", "working": "do", "revising": "do", "ready": "yes", "approved": "done"}';
  v_was  text := 'new';
  v_from text := '-';
  v_hand boolean := NEW.held ? 'hand';
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.held IS DISTINCT FROM OLD.held AND NOT v_hand THEN
      NEW.day_on := (NEW.held ->> 'day')::date;
      RETURN NEW;
    END IF;
    v_was := v_kind ->> OLD.status;
    v_from := OLD.assignee::text;
    v_hand := v_hand OR NEW.due_on IS DISTINCT FROM OLD.due_on;
  END IF;
  NEW.held := public.mkt_held_next(NEW.held - 'hand', v_was, v_kind ->> NEW.status, v_from, NEW.assignee::text, NEW.due_on, NULL, 1, v_hand, v_was <> 'yes', now());
  NEW.day_on := (NEW.held ->> 'day')::date;
  RETURN NEW;
END
$fn$;

DROP TRIGGER IF EXISTS mkt_stages_held ON public.mkt_stages;
CREATE TRIGGER mkt_stages_held BEFORE INSERT OR UPDATE ON public.mkt_stages FOR EACH ROW EXECUTE FUNCTION public.mkt_stages_held();
DROP TRIGGER IF EXISTS mkt_subtasks_held ON public.mkt_subtasks;
CREATE TRIGGER mkt_subtasks_held BEFORE INSERT OR UPDATE ON public.mkt_subtasks FOR EACH ROW EXECUTE FUNCTION public.mkt_subtasks_held();

-- ── 3. A day set by hand ────────────────────────────────────────────────────────────────────────────────────────────

-- Moved from the day the page showed it on: the plan's, or its person's own.
SELECT pg_temp.swap_check('public.mkt_stage_move(uuid, integer, date, date)',
$q$IF v_s.due_on IS DISTINCT FROM p_was THEN
    RAISE EXCEPTION '% was moved to % meanwhile. Look at it again.', v_s.name, to_char(v_s.due_on, 'FMDD Mon') USING ERRCODE = 'PT409';$q$,
$q$IF p_was IS DISTINCT FROM v_s.due_on AND p_was IS DISTINCT FROM v_s.day_on THEN
    RAISE EXCEPTION '% was moved to % meanwhile. Look at it again.', v_s.name, to_char(coalesce(v_s.day_on, v_s.due_on), 'FMDD Mon') USING ERRCODE = 'PT409';$q$);
-- …also to the plan's day, for somebody held to a later one.
SELECT pg_temp.swap_check('public.mkt_stage_move(uuid, integer, date, date)',
$q$IF p_day = v_s.due_on THEN$q$,
$q$IF p_day = coalesce(v_s.day_on, v_s.due_on) THEN$q$);
SELECT pg_temp.swap_check('public.mkt_stage_move(uuid, integer, date, date)',
$q$SELECT max(t.due_on) INTO v_sub FROM public.mkt_subtasks t
   WHERE t.project_id = v_p.id AND t.stage_idx = v_s.idx AND t.status <> 'approved' AND t.due_on <= v_s.due_on;$q$,
$q$SELECT max(coalesce(t.day_on, t.due_on)) INTO v_sub FROM public.mkt_subtasks t
   WHERE t.project_id = v_p.id AND t.stage_idx = v_s.idx AND t.status <> 'approved' AND coalesce(t.day_on, t.due_on) <= coalesce(v_s.day_on, v_s.due_on);$q$);
SELECT pg_temp.swap_check('public.mkt_stage_move(uuid, integer, date, date)',
$q$CONTINUE WHEN v_due = v_o.due_on AND v_start IS NOT DISTINCT FROM v_o.starts_on;
    UPDATE public.mkt_stages SET due_on = v_due, starts_on = v_start, late_told_at = NULL WHERE project_id = v_p.id AND idx = v_o.idx;
    v_moved := v_moved || jsonb_build_object('idx', v_o.idx, 'due0', v_o.due_on, 'due', v_due, 'start0', v_o.starts_on, 'start', v_start);
    IF v_due <> v_o.due_on THEN$q$,
$q$CONTINUE WHEN v_o.idx <> v_s.idx AND v_due = v_o.due_on AND v_start IS NOT DISTINCT FROM v_o.starts_on;
    -- The one moved, by hand: that is the day of whoever has it (mkt_stages_held); what it was is kept to be put back.
    UPDATE public.mkt_stages SET due_on = v_due, starts_on = v_start, late_told_at = NULL,
           held = CASE WHEN idx = v_s.idx THEN held || '{"hand": true}'::jsonb ELSE held END
     WHERE project_id = v_p.id AND idx = v_o.idx;
    v_moved := v_moved || (jsonb_build_object('idx', v_o.idx, 'due0', v_o.due_on, 'due', v_due, 'start0', v_o.starts_on, 'start', v_start)
                           || CASE WHEN v_o.idx = v_s.idx THEN jsonb_build_object('held0', v_o.held) ELSE '{}'::jsonb END);
    IF v_o.idx = v_s.idx OR v_due <> v_o.due_on THEN$q$);
SELECT pg_temp.swap_check('public.mkt_stage_move(uuid, integer, date, date)',
$q$to_char(v_s.due_on, 'FMDD Mon') || ' → ' || to_char(p_day, 'FMDD Mon'), jsonb_build_object('stages', v_moved))$q$,
$q$to_char(coalesce(v_s.day_on, v_s.due_on), 'FMDD Mon') || ' → ' || to_char(p_day, 'FMDD Mon'), jsonb_build_object('stages', v_moved))$q$);

SELECT pg_temp.swap_check('public.mkt_stage_move_undo(uuid, bigint)',
$q$FROM jsonb_to_recordset(v_e.data -> 'stages') AS m(idx integer, due date, start date)
    JOIN public.mkt_stages s ON s.project_id = v_p.id AND s.idx = m.idx AND s.due_on = m.due
                            AND s.starts_on IS NOT DISTINCT FROM m.start AND s.status <> 'done';$q$,
$q$FROM jsonb_to_recordset(v_e.data -> 'stages') AS m(idx integer, due date, start date, held0 jsonb)
    JOIN public.mkt_stages s ON s.project_id = v_p.id AND s.idx = m.idx AND s.due_on = m.due
                            AND s.starts_on IS NOT DISTINCT FROM m.start AND s.status <> 'done'
                            -- …the one moved with whoever had it, and on the day it was moved to.
                            AND (m.held0 IS NULL OR (s.held ->> 'who' IS NOT DISTINCT FROM m.held0 ->> 'who' AND coalesce(s.day_on, m.due) = m.due));$q$);
SELECT pg_temp.swap_check('public.mkt_stage_move_undo(uuid, bigint)',
$q$UPDATE public.mkt_stages s SET due_on = m.due0, starts_on = m.start0, late_told_at = NULL
    FROM jsonb_to_recordset(v_e.data -> 'stages') AS m(idx integer, due0 date, start0 date)$q$,
$q$UPDATE public.mkt_stages s SET due_on = m.due0, starts_on = m.start0, late_told_at = NULL, held = coalesce(m.held0, s.held)
    FROM jsonb_to_recordset(v_e.data -> 'stages') AS m(idx integer, due0 date, start0 date, held0 jsonb)$q$);
SELECT pg_temp.swap_check('public.mkt_stage_move_undo(uuid, bigint)',
$q$split_part(v_e.from_to, ' → ', 2) || ' → ' || split_part(v_e.from_to, ' → ', 1));$q$,
$q$split_part(v_e.from_to, ' → ', 2) || ' → ' || split_part(v_e.from_to, ' → ', 1), p_data => jsonb_build_object('event', v_e.id));$q$);

-- A sub-task's day, moved from the one the page showed; on or before the day its stage's person is held to.
SELECT pg_temp.swap_check('public.mkt_subtask_change(uuid, uuid, date, date)',
$q$IF p_due IS NOT NULL AND p_due IS DISTINCT FROM v_t.due_on THEN
    IF p_was IS NOT NULL AND p_was IS DISTINCT FROM v_t.due_on THEN
      RAISE EXCEPTION 'It was moved to % meanwhile. Look at it again.', to_char(v_t.due_on, 'FMDD Mon') USING ERRCODE = 'PT409';$q$,
$q$IF p_due IS NOT NULL AND p_due IS DISTINCT FROM coalesce(v_t.day_on, v_t.due_on) THEN
    IF p_was IS NOT NULL AND p_was IS DISTINCT FROM v_t.due_on AND p_was IS DISTINCT FROM v_t.day_on THEN
      RAISE EXCEPTION 'It was moved to % meanwhile. Look at it again.', to_char(coalesce(v_t.day_on, v_t.due_on), 'FMDD Mon') USING ERRCODE = 'PT409';$q$);
SELECT pg_temp.swap_check('public.mkt_subtask_change(uuid, uuid, date, date)',
$q$IF v_s.due_on IS NOT NULL AND p_due > greatest(v_s.due_on, v_today) THEN
      RAISE EXCEPTION 'Must be on or before % — the % stage deadline.', to_char(greatest(v_s.due_on, v_today), 'FMDD Mon'), v_s.name USING ERRCODE = '22023';
    END IF;
    UPDATE public.mkt_subtasks SET due_on = p_due, updated_at = now() WHERE id = v_t.id;$q$,
$q$IF v_s.due_on IS NOT NULL AND p_due > greatest(v_s.due_on, v_s.day_on, v_today) THEN
      RAISE EXCEPTION 'Must be on or before % — the % stage deadline.', to_char(greatest(v_s.due_on, v_s.day_on, v_today), 'FMDD Mon'), v_s.name USING ERRCODE = '22023';
    END IF;
    UPDATE public.mkt_subtasks SET due_on = p_due, held = held || '{"hand": true}'::jsonb, updated_at = now() WHERE id = v_t.id;$q$);
SELECT pg_temp.swap_check('public.mkt_subtask_change(uuid, uuid, date, date)',
$q$coalesce(to_char(v_t.due_on, 'FMDD Mon'), '–') || ' → ' || to_char(p_due, 'FMDD Mon'), p_data => v_data);$q$,
$q$coalesce(to_char(coalesce(v_t.day_on, v_t.due_on), 'FMDD Mon'), '–') || ' → ' || to_char(p_due, 'FMDD Mon'), p_data => v_data);$q$);
SELECT pg_temp.swap_check('public.mkt_subtask_add(uuid, text, uuid, date, text)',
$q$IF v_s.due_on IS NOT NULL AND p_due > greatest(v_s.due_on, v_today) THEN
    RAISE EXCEPTION 'Must be on or before % — the % stage deadline.', to_char(greatest(v_s.due_on, v_today), 'FMDD Mon'), v_s.name USING ERRCODE = '22023';$q$,
$q$IF v_s.due_on IS NOT NULL AND p_due > greatest(v_s.due_on, v_s.day_on, v_today) THEN
    RAISE EXCEPTION 'Must be on or before % — the % stage deadline.', to_char(greatest(v_s.due_on, v_s.day_on, v_today), 'FMDD Mon'), v_s.name USING ERRCODE = '22023';$q$);

-- ── 4. The notices: by when it is theirs ────────────────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_advance(uuid)',
$q$'Your turn: ' || v_next.name || coalesce(', due ' || to_char(v_next.due_on, 'FMDD Mon'), ''),$q$,
$q$'Your turn: ' || v_next.name || coalesce(', due ' || to_char((SELECT s.day_on FROM public.mkt_stages s WHERE s.project_id = v_p.id AND s.idx = v_next.idx), 'FMDD Mon'), ''),$q$);
SELECT pg_temp.swap_check('public.mkt_stage_reassign(uuid, integer, uuid, text)',
$q$|| v_s.name || coalesce(', due ' || to_char(v_s.due_on, 'FMDD Mon'), ''),$q$,
$q$|| v_s.name || coalesce(', due ' || to_char((SELECT coalesce(s.day_on, s.due_on) FROM public.mkt_stages s WHERE s.project_id = v_p.id AND s.idx = v_s.idx), 'FMDD Mon'), ''),$q$);
SELECT pg_temp.swap_check('public.mkt_subtask_change(uuid, uuid, date, date)',
$q$coalesce(' · due ' || to_char(coalesce(p_due, v_t.due_on), 'FMDD Mon'), ''));$q$,
$q$coalesce(' · due ' || to_char(coalesce(nullif(p_due, coalesce(v_t.day_on, v_t.due_on)), (SELECT t.day_on FROM public.mkt_subtasks t WHERE t.id = v_t.id)), 'FMDD Mon'), ''));$q$);

-- Overdue: whoever has it is rung — the one who does it, or whoever has to say yes — from their own day on.
SELECT pg_temp.swap_check('public.mkt_overdue_sweep(timestamptz)',
$q$SELECT p.id AS pid, p.track_id, p.title, p.overdue, s.idx, s.name, s.status, s.owner_staff, s.due_on, s.entered_at,$q$,
$q$SELECT p.id AS pid, p.track_id, p.title, p.overdue, s.idx, s.name, s.status, s.owner_staff, coalesce(s.day_on, s.due_on) AS due_on, s.entered_at,$q$);
SELECT pg_temp.swap_check('public.mkt_overdue_sweep(timestamptz)',
$q$AND s.due_on IS NOT NULL
       AND s.due_on < v_today + 1$q$,
$q$AND s.due_on IS NOT NULL
       AND coalesce(s.day_on, s.due_on) < v_today + 1$q$);

-- ── 5. What counts somebody's work, and what the pages are drawn from ───────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_shell()', $q$SELECT p.subsidiary_id AS sub, s.due_on AS due$q$, $q$SELECT p.subsidiary_id AS sub, coalesce(s.day_on, s.due_on) AS due$q$);
SELECT pg_temp.swap_check('public.mkt_shell()', $q$SELECT p.subsidiary_id, t.due_on
      FROM public.mkt_subtasks t$q$, $q$SELECT p.subsidiary_id, coalesce(t.day_on, t.due_on)
      FROM public.mkt_subtasks t$q$);
SELECT pg_temp.swap_check('public.mkt_shell()', $q$AND s.status IN ('todo', 'accepted', 'review', 'changes') AND s.due_on < v_today) ELSE 0 END,$q$,
  $q$AND s.status IN ('todo', 'accepted', 'review', 'changes') AND coalesce(s.day_on, s.due_on) < v_today) ELSE 0 END,$q$);

SELECT pg_temp.swap_check('public.mkt_buddy()', $q$SELECT s.project_id, s.idx, p.title, s.name, s.due_on, s.sla, s.done_at,$q$, $q$SELECT s.project_id, s.idx, p.title, s.name, coalesce(s.day_on, s.due_on) AS due_on, s.sla, s.done_at,$q$);
SELECT pg_temp.swap_check('public.mkt_buddy()', $q$SELECT s.project_id, s.idx, p.title, s.name, s.due_on, s.sla, NULL::timestamptz, true$q$,
  $q$SELECT s.project_id, s.idx, p.title, s.name, coalesce(s.day_on, s.due_on) AS due_on, s.sla, NULL::timestamptz, true$q$);

-- On time, and a day early: by their own day — and by the day they handed it in, not the day somebody said yes.
SELECT pg_temp.swap_check('public.mkt_home_cups()',
$q$SELECT s.owner_staff AS who, s.project_id AS project, s.ver, s.due_on AS due,
                 (s.done_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date AS day,$q$,
$q$SELECT s.owner_staff AS who, s.project_id AS project, s.ver, coalesce(s.day_on, s.due_on) AS due,
                 (coalesce(s.submitted_at, s.done_at) AT TIME ZONE 'Asia/Kuala_Lumpur')::date AS day,$q$);

SELECT pg_temp.swap_check('public.mkt_replace_scan(uuid)', $q$'status', s.status, 'starts', s.starts_on, 'due', s.due_on, 'ver', s.ver,
                            'late', s.due_on < v_today,$q$, $q$'status', s.status, 'starts', s.starts_on, 'due', coalesce(s.day_on, s.due_on), 'ver', s.ver,
                            'late', coalesce(s.day_on, s.due_on) < v_today,$q$);
SELECT pg_temp.swap_check('public.mkt_replace_scan(uuid)', $q$'subtask', t.title, 'status', t.status, 'due', t.due_on, 'late', t.due_on < v_today)$q$,
  $q$'subtask', t.title, 'status', t.status, 'due', coalesce(t.day_on, t.due_on), 'late', coalesce(t.day_on, t.due_on) < v_today)$q$);

SELECT pg_temp.swap_check('public.mkt_board_rows(date, date)', $q$'startsOn', s.starts_on, 'dueOn', s.due_on,
                           'status', s.status,$q$, $q$'startsOn', s.starts_on, 'dueOn', s.due_on, 'dayOn', s.day_on,
                           'status', s.status,$q$);
SELECT pg_temp.swap_check('public.mkt_board_rows(date, date)', $q$'assignee', t.assignee, 'dueOn', t.due_on, 'status', t.status, 'returns', t.returns,$q$,
  $q$'assignee', t.assignee, 'dueOn', t.due_on, 'dayOn', t.day_on, 'status', t.status, 'returns', t.returns,$q$);
SELECT pg_temp.swap_check('public.mkt_project_rows(text)', $q$'dueOn', s.due_on, 'status', s.status, 'apprIdx', s.appr_idx,$q$, $q$'dueOn', s.due_on, 'dayOn', s.day_on, 'status', s.status, 'apprIdx', s.appr_idx,$q$);
SELECT pg_temp.swap_check('public.mkt_project_rows(text)', $q$'assignee', t.assignee, 'dueOn', t.due_on, 'status', t.status, 'returns', t.returns,$q$,
  $q$'assignee', t.assignee, 'dueOn', t.due_on, 'dayOn', t.day_on, 'status', t.status, 'returns', t.returns,$q$);
SELECT pg_temp.swap_check('public.mkt_project_rows(text)', $q$'enteredAt', x.entered_at, 'dueOn', x.due_on)$q$, $q$'enteredAt', x.entered_at, 'dueOn', x.due_on, 'dayOn', x.day_on)$q$);
SELECT pg_temp.swap_check('public.mkt_campaign_whole(uuid)', $q$'status', g.status, 'dueOn', g.due_on,$q$, $q$'status', g.status, 'dueOn', g.due_on, 'dayOn', g.day_on,$q$);
SELECT pg_temp.swap_check('public.mkt_product_project_rows(text)', $q$'dueOn', s.due_on)$q$, $q$'dueOn', s.due_on, 'dayOn', s.day_on)$q$);

-- A claim's task, by the day of the stage it is at; the client's calendar, by the day their yes is asked for.
SELECT pg_temp.swap_check('public.payment_requests_json(uuid[])', $q$'due', coalesce(g.due_on, p.due_on),$q$, $q$'due', coalesce(g.day_on, g.due_on, p.due_on),$q$);
SELECT pg_temp.swap_check('public.mkt_pic_calendar(text)', $q$'day', s.due_on, 'title', t.title, 'product', t.product, 'stage', s.name, 'code', t.code,$q$,
  $q$'day', coalesce(s.day_on, s.due_on), 'title', t.title, 'product', t.product, 'stage', s.name, 'code', t.code,$q$);
SELECT pg_temp.swap_check('public.mkt_pic_calendar(text)', $q$ORDER BY s.due_on, t.title, s.idx)$q$, $q$ORDER BY coalesce(s.day_on, s.due_on), t.title, s.idx)$q$);
SELECT pg_temp.swap_check('public.mkt_pic_calendar(text)', $q$AND (s.due_on BETWEEN v_from AND v_to OR (s.status = 'review' AND l.lvl = s.appr_idx))$q$,
  $q$AND (coalesce(s.day_on, s.due_on) BETWEEN v_from AND v_to OR (s.status = 'review' AND l.lvl = s.appr_idx))$q$);

-- ── 6. Tracking ─────────────────────────────────────────────────────────────────────────────────────────────────────

-- The day whoever had a stage was held to when they handed it in the first time, or when it was taken from them (`p_at`), out of the
-- log — by the rule above. `p_first`: they had it first; else `p_came`: since when it was theirs to do. `p_due`: the plan's day while
-- they had it, where the caller knows it.
CREATE OR REPLACE FUNCTION public.mkt_day_then(p_project uuid, p_idx integer, p_first boolean, p_came timestamptz, p_at timestamptz, p_due date)
RETURNS date
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_opened timestamptz;
  v_came   timestamptz;
  v_since  timestamptz;
  v_due    date;
  v_starts date;
  v_days   integer;
BEGIN
  SELECT s.due_on, s.starts_on, s.sla INTO v_due, v_starts, v_days FROM public.mkt_stages s WHERE s.project_id = p_project AND s.idx = p_idx;
  -- Moved since: the plan as it was before that.
  SELECT coalesce((x.v ->> 'due0')::date, v_due), coalesce((x.v ->> 'start0')::date, v_starts) INTO v_due, v_starts
    FROM (SELECT 1) one
    LEFT JOIN LATERAL (SELECT y.v FROM public.mkt_events b, jsonb_array_elements(b.data -> 'stages') AS y(v)
                        WHERE b.project_id = p_project AND b.action = 'moved' AND b.at > p_at AND (y.v ->> 'idx')::integer = p_idx ORDER BY b.id LIMIT 1) x ON true;
  v_due := coalesce(p_due, v_due);
  IF p_first AND p_idx = 0 THEN
    RETURN v_due;
  END IF;
  SELECT max(e.at) INTO v_opened FROM public.mkt_events e
   WHERE e.project_id = p_project AND e.action = 'opened' AND e.stage_idx = p_idx AND p_idx > 0 AND e.at <= coalesce(p_at, now());
  v_came := CASE WHEN p_first THEN v_opened ELSE greatest(p_came, v_opened) END;
  IF v_came IS NULL THEN
    RETURN v_due;
  END IF;
  -- Set by hand while they had it — or for them, the day it was given to them.
  v_since := CASE WHEN p_first OR v_came IS DISTINCT FROM p_came THEN v_came
                  ELSE date_trunc('day', v_came AT TIME ZONE 'Asia/Kuala_Lumpur') AT TIME ZONE 'Asia/Kuala_Lumpur' END;
  IF EXISTS (SELECT 1 FROM public.mkt_events b
              WHERE b.project_id = p_project AND b.action = 'moved' AND b.stage_idx = p_idx AND b.at >= v_since AND b.at <= coalesce(p_at, now())
                AND NOT EXISTS (SELECT 1 FROM public.mkt_events u WHERE u.project_id = p_project AND u.action = 'moved back' AND (u.data ->> 'event')::bigint = b.id)) THEN
    RETURN v_due;
  END IF;
  RETURN public.mkt_own_day(v_due, v_starts, (v_came AT TIME ZONE 'Asia/Kuala_Lumpur')::date, v_days);
END
$fn$;

-- What comes back to whoever let their day pass: theirs, not the plan's.
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$FROM (SELECT h.*, h.until IS NOT NULL AND EXISTS (
                                       SELECT 1 FROM generate_series(h.due, (h.until AT TIME ZONE 'Asia/Kuala_Lumpur' + interval '6 hours')::date - 1, interval '1 day') g(d)
                                        WHERE extract(isodow FROM g.d) < 6 AND NOT (g.d::date = ANY (v_shut))) AS gone FROM held h) t$q$,
$q$FROM (SELECT h.*, h.until IS NOT NULL AND h.part IS NULL AND EXISTS (
                                       SELECT 1 FROM generate_series(public.mkt_day_then(h.project_id, h.idx, h.turn = 0, h.came,
                                                                       coalesce(h.sent, date_trunc('day', h.until AT TIME ZONE 'Asia/Kuala_Lumpur') AT TIME ZONE 'Asia/Kuala_Lumpur'), h.due),
                                                                     (h.until AT TIME ZONE 'Asia/Kuala_Lumpur' + interval '6 hours')::date - 1, interval '1 day') g(d)
                                        WHERE extract(isodow FROM g.d) < 6 AND NOT (g.d::date = ANY (v_shut))) AS gone FROM held h) t$q$);

-- Held against the day whoever had it was held to.
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$`over`: their own working days from its due
    -- day until they handed it in, the first time; due on a day that is not theirs to work, it is due on the next that is.$q$,
$q$`due`: the day they were held to (mkt_day_then);
    -- `over`: their own working days from it until they handed it in, the first time; on a day that is not theirs to work, it is due on the next that is.$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$-- `timed`: it is held against its day (On time). Not where that day was over before it was given to them: whoever had it
    -- then answers for it; nor where it was handed in before it was theirs (`idle`), or taken from them before its day was over.$q$,
$q$-- `timed`: it is held against their day (On time) — not where it was handed in before it was theirs (`idle`), or taken from them
    -- before that day was over. Whoever it came to late has a day of their own, and is on time by it.$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$f.sent IS NOT NULL AND (f.taken IS NULL OR n.over > 0) AND NOT EXISTS (
                       SELECT 1 FROM generate_series(f.due, f.came - 1, interval '1 day') g(d) WHERE extract(isodow FROM g.d) < 6 AND NOT (g.d::date = ANY (v_shut))) AS timed$q$,
$q$f.sent IS NOT NULL AND (f.taken IS NULL OR n.over > 0) AS timed$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$s.owner_staff AS who, s.sla, s.due_on AS due, (s.done_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date AS day,$q$,
$q$s.owner_staff AS who, s.sla,
                             public.mkt_day_then(s.project_id, s.idx, coalesce(u.turn, 0) = 0, u.came, coalesce(u.sent, s.submitted_at, s.done_at), NULL) AS due,
                             (s.done_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date AS day,$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$false AS passed,
                             (u.came AT TIME ZONE 'Asia/Kuala_Lumpur' + interval '6 hours')::date AS came, NULL::date AS taken,$q$,
$q$false AS passed, NULL::date AS taken,$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$SELECT p.track_id, p.title, p.subsidiary_id, s.name, w.staff_id, s.sla, coalesce(u.due, s.due_on), (u.until AT TIME ZONE 'Asia/Kuala_Lumpur')::date,
                             CASE WHEN u.back > 0 THEN 1 + u.back ELSE 0 END, true, (u.came AT TIME ZONE 'Asia/Kuala_Lumpur' + interval '6 hours')::date,$q$,
$q$SELECT p.track_id, p.title, p.subsidiary_id, s.name, w.staff_id, s.sla,
                             public.mkt_day_then(u.project_id, u.idx, u.turn = 0, u.came,
                               coalesce(u.sent, date_trunc('day', u.until AT TIME ZONE 'Asia/Kuala_Lumpur') AT TIME ZONE 'Asia/Kuala_Lumpur'), u.due),
                             (u.until AT TIME ZONE 'Asia/Kuala_Lumpur')::date, CASE WHEN u.back > 0 THEN 1 + u.back ELSE 0 END, true,$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$count(*) FILTER (WHERE d.timed) AS timed, count(*) FILTER (WHERE NOT d.passed AND NOT d.timed AND NOT d.idle) AS loose$q$,
$q$count(*) FILTER (WHERE d.timed) AS timed$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$-- held against their day, finished but with that day over before it was given to them].$q$, $q$-- held against their day].$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$coalesce(m.once, 0), coalesce(m.timed, 0), coalesce(m.loose, 0)))$q$, $q$coalesce(m.once, 0), coalesce(m.timed, 0)))$q$);

-- What is in somebody's hands: by the day they are held to; the plan's beside it.
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$s.sla, s.starts_on, s.due_on, s.status, s.entered_at, s.started_at, s.submitted_at,$q$,
$q$s.sla, s.starts_on, s.due_on, coalesce(s.day_on, s.due_on) AS day_on, s.status, s.entered_at, s.started_at, s.submitted_at,$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$v_now > (s.due_on + time '18:00') AT TIME ZONE 'Asia/Kuala_Lumpur' AS late$q$, $q$v_now > (coalesce(s.day_on, s.due_on) + time '18:00') AT TIME ZONE 'Asia/Kuala_Lumpur' AS late$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$-- says yes has had it — the approval before theirs, else when it was sent; `took`: whoever took that over after it, since when.
    -- `own`: given to them, since when it was theirs to do; `idle`: it was handed in before that, and waits for its yes.$q$,
$q$-- says yes has had it — the approval before theirs, else when it was sent; `took`: whoever took that over after it, since when.
    -- `due_on`: the day whoever has it now is held to; `planned`: the plan's.$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$r.owner_staff AS who, r.sla AS plan, r.due_on,$q$, $q$r.owner_staff AS who, r.sla AS plan, r.day_on AS due_on, r.due_on AS planned,$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$b.at AS since, u.came AS own, r.status = 'review' AND u.turn > 0 AND u.sent IS NULL AS idle,$q$, $q$b.at AS since,$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$t.title, r.subsidiary_id, 'Delivery', r.idx, t.assignee, 0, t.due_on,$q$, $q$t.title, r.subsidiary_id, 'Delivery', r.idx, t.assignee, 0, coalesce(t.day_on, t.due_on), t.due_on,$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$AND coalesce(o.lost <= b.at, true))) END,
             u.came, t.status = 'ready' AND u.turn > 0 AND u.sent IS NULL, NULL$q$, $q$AND coalesce(o.lost <= b.at, true))) END, NULL$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$'who', h.who, 'plan', h.plan, 'due', h.due_on, 'lane', h.lane,$q$, $q$'who', h.who, 'plan', h.plan, 'due', h.due_on, 'planned', h.planned, 'lane', h.lane,$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$'since', h.since, 'took', h.took,
                                           -- The day it was given to whoever has it, where its own was over by then; and whether it was
                                           -- handed in already.
                                           'given', CASE WHEN EXISTS (SELECT 1 FROM generate_series(h.due_on, (h.own AT TIME ZONE 'Asia/Kuala_Lumpur' + interval '6 hours')::date - 1, interval '1 day') g(d)
                                                                       WHERE extract(isodow FROM g.d) < 6 AND NOT (g.d::date = ANY (v_shut)))
                                                         THEN (h.own AT TIME ZONE 'Asia/Kuala_Lumpur')::date END, 'idle', h.idle,$q$,
$q$'since', h.since, 'took', h.took,$q$);

-- The next four weeks: up to the day whoever has it is held to; what comes late by its own days.
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$One in hand has had its days since it was begun —
    -- a late one is a day's work still, from tomorrow; one that waits for a yes takes nobody's time; one to come has the days
    -- between the stage before it and its own. With none of those left, for what is before it is late, it has as many of its
    -- person's coming days as it is planned for, once the stage before it is over — and those after it come after that.$q$,
$q$One in hand has had its days since it was begun, up to
    -- the one its person is held to — a late one is a day's work still, from tomorrow; one that waits for a yes takes nobody's time; one
    -- to come has the days between the stage before it and its own. Where the one before is not over by the day it is planned to begin,
    -- it comes late: then it has its own days, as many of its person's coming ones as it is planned for — and those after it the same way.$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$ELSE greatest(coalesce(r.due_on, b.f), b.f) END AS t,
             CASE WHEN r.now AND r.late THEN least(1, r.sla) ELSE r.sla END AS n, false AS moved$q$,
$q$ELSE greatest(coalesce(r.day_on, b.f), b.f) END AS t,
             CASE WHEN r.now AND r.late THEN least(1, r.sla) ELSE r.sla END AS n$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$CASE WHEN l.fits THEN r.due_on ELSE coalesce(e.day, greatest(x.f, v_z)) END, r.sla, NOT l.fits
        FROM road b JOIN running r ON r.id = b.id AND r.idx = b.idx + 1
        CROSS JOIN LATERAL (SELECT greatest(r.starts_on, v_next, CASE WHEN b.moved THEN b.t + 1 END) AS f) o
        CROSS JOIN LATERAL (SELECT EXISTS (SELECT 1 FROM ahead c WHERE c.staff_id IS NULL AND c.work > 0 AND c.day BETWEEN o.f AND r.due_on) AS fits) l
        CROSS JOIN LATERAL (SELECT CASE WHEN l.fits THEN o.f ELSE greatest(v_next, b.t + 1) END AS f) x$q$,
$q$CASE WHEN l.fits THEN r.due_on ELSE greatest(r.due_on, coalesce(e.day, greatest(x.f, v_z))) END, r.sla
        FROM road b JOIN running r ON r.id = b.id AND r.idx = b.idx + 1
        CROSS JOIN LATERAL (SELECT greatest(r.starts_on, v_next) AS f) o
        CROSS JOIN LATERAL (SELECT coalesce(b.t < r.starts_on, true) AND EXISTS (SELECT 1 FROM ahead c WHERE c.staff_id IS NULL AND c.work > 0 AND c.day BETWEEN o.f AND r.due_on) AS fits) l
        CROSS JOIN LATERAL (SELECT CASE WHEN l.fits THEN o.f ELSE greatest(v_next, r.starts_on, b.t + 1) END AS f) x$q$);

REVOKE ALL ON FUNCTION public.mkt_own_day(date, date, date, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_held_next(jsonb, text, text, text, text, date, date, integer, boolean, boolean, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_day_then(uuid, integer, boolean, timestamptz, timestamptz, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_stages_held() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_subtasks_held() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_own_day(date, date, date, integer),
  public.mkt_held_next(jsonb, text, text, text, text, date, date, integer, boolean, boolean, timestamptz),
  public.mkt_day_then(uuid, integer, boolean, timestamptz, timestamptz, date) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
