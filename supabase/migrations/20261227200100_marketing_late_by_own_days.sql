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
--   somebody sets a day while they have it, or the very day    that day — and one nearer than theirs, of what came to them late, is
--     it comes to them                                         theirs alone: the plan and the stages after it stay
--   it comes back to whoever had it that very day — the wrong   their day, as if it had never left them
--     person picked, and put right — or to whoever let their
--     day pass with it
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
-- TRACKING. A stage is held against the day whoever had it was held to, which the stage keeps (`held`): what #1365 counted neither way
-- — it came after its day was over — counts now, by its own days. Whoever had it when their day passed still answers for it when it is
-- passed on; one passed on before this is held against the plan's day, as the log has it. The next four weeks give what comes late its
-- own days too.
--
-- Every function here starts from PRODUCTION's body (read 2026-12-27, md5(prosrc)), its statements swapped (pg_temp.swap_check —
-- production's own statement, whitespace-blind, exactly once):
--   mkt_stage_move             b32301e460e90be691897bb4a09426fe   mkt_stage_move_undo    1793f29cbc7328df340476c22604c08d
--   mkt_stage_move_tell        deb12d35f5f557ca5bc9c8ce739c1168
--   mkt_advance                1ff017930d6429ecf6f8e4a577ff3961   mkt_stage_reassign     7d3dbe4996ea871429c58f822652f977
--   mkt_subtask_add            ab6906a1461d6eadfacecc55a60c56e5   mkt_subtask_change     e8fc56604737d28a85cea59736620ef8
--   mkt_overdue_sweep          be4d75503fb49e75be8fb7ea52f84b2b   mkt_shell              dc65c1f7ae2283c85bd1c8bc0dcb23d2
--   mkt_buddy                  f72ddacc6fed999f86afd561ec979758   mkt_home_cups          ea6c70720063c32be46059ec2f586874
--   mkt_replace_scan           a99df3f8167d1973e9465547bca0d9cc   mkt_board_rows         c66f6ba5bdd4912c0608d27f07c2b2d9
--   mkt_project_rows           93b069de08b37e74c45cb168941a6d86   mkt_campaign_whole     b128378eda60edaf7f8ff29bc494b4c3
--   mkt_product_project_rows   d0b8dbe5c29250a526b81893158be369   mkt_pic_calendar       0477f9eb80fc90dbe9aa002ab94d95f0
--   payment_requests_json      61d4461f9c4671940af10473422f10f9   mkt_tracking           29acfe1609ceb245aee98c77c794c452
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
  v_pat := regexp_replace(regexp_replace(p_old, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g'), '\s+', '\\s+', 'g');
  -- Already swapped: the new statement is there, and the old one only inside it.
  IF strpos(v_src, p_new) > 0 AND (p_new ~ v_pat OR v_src !~ v_pat) THEN
    RETURN;
  END IF;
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
-- Whose it was (NULL: nobody's) and is; the plan's day, the day it is planned to begin, its working days; whether somebody sets the day by hand;
-- whether somebody is asked for a yes who was not; when.
--   own, who       the day whoever does it is held to, and who that is
--   day            the day whoever has it now is held to: `own`, or a yes's
--   set, was       the office day somebody last set its day by hand, and the day it was until then: what comes to somebody that day, it
--                  was set for them — unless it is over by then —, and never for whoever it is taken from
--   late           the day of everybody it was taken from with that day over: what comes back to them goes on where they left it
--   left           …and of everybody it was taken from today, over or not: the wrong person picked and put right takes and gives no day
--   sent, sent_at  the day they were held to when they first handed it in, and when that was
--   gone           for Tracking: everybody it was taken from — who, when, and the day they were held to, where they had it to do
--   since          …written down from then on: it had been passed on before this migration
CREATE OR REPLACE FUNCTION public.mkt_held_next(p_held jsonb, p_was text, p_is text, p_from text, p_to text, p_due date, p_starts date,
                                                p_days integer, p_hand boolean, p_asked boolean, p_at timestamptz)
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
DECLARE
  v_today date    := (p_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  v_held  jsonb   := coalesce(p_held, '{}'::jsonb);
  v_who   text    := v_held ->> 'who';
  v_day   date    := (v_held ->> 'own')::date;
  v_set   boolean := coalesce(v_held ->> 'set' = v_today::text, false);
  v_over  boolean := coalesce(p_at > (v_day + time '18:00') AT TIME ZONE 'Asia/Kuala_Lumpur', false);
  v_back  boolean := false;
  v_n     integer;
  v_line  jsonb;
BEGIN
  IF p_from <> p_to AND v_who IS DISTINCT FROM p_from THEN
    -- They had it only while it waited, for its turn or for a yes to what somebody else handed in: nothing stays with them, and it only
    -- came back to whoever did it.
    v_held := v_held || jsonb_build_object('gone', coalesce(v_held -> 'gone', '[]'::jsonb) || jsonb_build_object('who', p_from, 'at', p_at));
    v_back := coalesce(v_who = p_to, false);
  ELSIF p_from <> p_to THEN
    -- Taken from whoever did it: what it leaves them with.
    v_held := v_held || jsonb_build_object('gone', coalesce(v_held -> 'gone', '[]'::jsonb) || (jsonb_build_object('who', p_from, 'at', p_at,
                'day', coalesce(v_held ->> 'sent', CASE WHEN v_set AND NOT v_over THEN v_held ->> 'was' END, v_held ->> 'own'))
                || CASE WHEN v_held ? 'sent' THEN jsonb_build_object('sent_at', v_held -> 'sent_at') ELSE '{}'::jsonb END
                || CASE WHEN v_held ? 'was' THEN jsonb_build_object('was', v_held -> 'was') ELSE '{}'::jsonb END));
    IF p_was = 'do' THEN
      v_held := (v_held - ARRAY['sent', 'sent_at', 'was']) || jsonb_build_object('left', jsonb_build_object('on', v_today,
                  'day', CASE WHEN v_held #>> '{left,on}' = v_today::text THEN v_held #> '{left,day}' ELSE '{}'::jsonb END || jsonb_build_object(p_from, v_day)));
      IF v_over THEN
        v_held := v_held || jsonb_build_object('late', coalesce(v_held -> 'late', '{}'::jsonb) || jsonb_build_object(p_from, v_day));
      END IF;
      v_back := coalesce(NOT p_hand AND (v_held #> '{left,day}' ? p_to OR v_held -> 'late' ? p_to), false);
    END IF;
  END IF;
  IF v_back THEN
    -- One turn of theirs, as if it had never left them.
    SELECT max(g.n) INTO v_n FROM jsonb_array_elements(v_held -> 'gone') WITH ORDINALITY AS g(v, n) WHERE g.v ->> 'who' = p_to AND g.v ? 'day';
    v_line := v_held -> 'gone' -> (v_n - 1);
    v_held := v_held || jsonb_build_object('gone', coalesce((SELECT jsonb_agg(g.v ORDER BY g.n) FROM jsonb_array_elements(v_held -> 'gone') WITH ORDINALITY AS g(v, n)
                                                              WHERE g.v ->> 'who' <> p_to OR g.n < v_n), '[]'::jsonb));
  END IF;

  IF p_is = 'plan' THEN
    RETURN (v_held - ARRAY['own', 'day', 'was', 'late', 'left']) || CASE WHEN p_hand THEN jsonb_build_object('set', v_today) ELSE '{}'::jsonb END;
  END IF;
  IF p_hand THEN
    RETURN (v_held - ARRAY['late', 'left', 'was']) || jsonb_build_object('set', v_today, 'own', p_due, 'day', p_due, 'who', CASE WHEN p_is = 'do' THEN p_to ELSE coalesce(v_who, p_to) END)
           || CASE WHEN v_who = p_to THEN jsonb_build_object('was', coalesce(CASE WHEN v_set THEN v_held -> 'was' END, v_held -> 'own')) ELSE '{}'::jsonb END;
  END IF;
  IF p_is IN ('yes', 'done') THEN
    IF v_who IS NULL THEN
      v_held := v_held || jsonb_build_object('own', p_due, 'who', p_to);
      v_day := p_due;
    END IF;
    IF p_was = 'do' AND NOT v_held ? 'sent' THEN
      v_held := v_held || jsonb_build_object('sent', v_day, 'sent_at', p_at);
    END IF;
    IF p_is = 'yes' AND NOT p_asked THEN
      RETURN v_held;
    END IF;
    RETURN v_held || jsonb_build_object('day', CASE WHEN p_is = 'yes' THEN public.mkt_own_day(v_day, NULL, v_today, 1) ELSE v_day END);
  END IF;

  IF p_was = 'do' AND p_from = p_to THEN
    RETURN v_held;
  END IF;
  v_day := CASE
    WHEN p_was = 'new' THEN p_due
    WHEN p_was = 'do' AND v_back THEN coalesce(v_held #>> ARRAY['left', 'day', p_to], v_held -> 'late' ->> p_to)::date
    -- Sent back to whoever did it.
    WHEN p_was IN ('yes', 'done') AND v_who = p_to THEN CASE WHEN v_day > v_today THEN v_day ELSE public.mkt_own_day(v_day, NULL, v_today, p_days) END
    -- It comes to them: opened, passed on, or passed on while it waited for its yes and sent back now.
    -- The day set by hand: theirs it was set for, else — before anybody had it — the plan's.
    WHEN v_set AND p_at <= (coalesce(v_day, p_due) + time '18:00') AT TIME ZONE 'Asia/Kuala_Lumpur' THEN coalesce(v_day, p_due)
    ELSE public.mkt_own_day(p_due, p_starts, v_today, p_days) END;
  RETURN CASE WHEN v_who = p_to THEN v_held ELSE v_held - ARRAY['sent', 'sent_at', 'was'] END || jsonb_build_object('own', v_day, 'day', v_day, 'who', p_to)
         || CASE WHEN p_was = 'do' AND v_line ? 'sent_at' THEN jsonb_build_object('sent', v_line -> 'day', 'sent_at', v_line -> 'sent_at') ELSE '{}'::jsonb END
         || CASE WHEN p_was = 'do' AND v_line ? 'was' THEN jsonb_build_object('was', v_line -> 'was') ELSE '{}'::jsonb END;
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

-- Passed on before today: whom it was taken from then is in the log alone.
UPDATE public.mkt_stages s SET held = s.held || jsonb_build_object('since', now())
 WHERE NOT s.held ?| ARRAY['since', 'gone'] AND NOT EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid = 'public.mkt_stages'::regclass AND t.tgname = 'mkt_stages_held')
   AND EXISTS (SELECT 1 FROM public.mkt_events e WHERE e.project_id = s.project_id AND e.stage_idx = s.idx AND e.action IN ('reassigned', 'replaced'));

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
  v_from text;
  v_to   text := coalesce(NEW.owner_staff::text, '-');
  v_hand boolean := NEW.held ? 'hand';
  v_ask  boolean := NEW.status = 'review';
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.held IS DISTINCT FROM OLD.held AND NOT v_hand THEN
      NEW.day_on := (NEW.held ->> 'day')::date;
      RETURN NEW;
    END IF;
    -- The first stage; and what is dated as it is made — counted back from a deadline, a plan not begun yet —: the plan's, nobody's hand.
    v_was := CASE WHEN (OLD.status = 'planned' AND NEW.idx = 0) OR (NOT v_hand AND NEW.due_on IS DISTINCT FROM OLD.due_on AND OLD.entered_at >= now()) THEN 'new'
                  ELSE v_kind ->> OLD.status END;
    v_from := OLD.owner_staff::text;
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
    IF v_is = 'do' AND v_from IS DISTINCT FROM v_to THEN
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
  v_from text;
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
-- The one before it, by the day its person is held to.
SELECT pg_temp.swap_check('public.mkt_stage_move(uuid, integer, date, date)',
$q$SELECT s.name, s.due_on INTO v_prev FROM public.mkt_stages s
   WHERE s.project_id = v_p.id AND s.idx < v_s.idx AND s.status <> 'done' AND s.due_on > p_day$q$,
$q$SELECT s.name, coalesce(s.day_on, s.due_on) AS due_on INTO v_prev FROM public.mkt_stages s
   WHERE s.project_id = v_p.id AND s.idx < v_s.idx AND s.status <> 'done' AND coalesce(s.day_on, s.due_on) > p_day$q$);
SELECT pg_temp.swap_check('public.mkt_stage_move(uuid, integer, date, date)',
$q$SELECT max(t.due_on) INTO v_sub FROM public.mkt_subtasks t
   WHERE t.project_id = v_p.id AND t.stage_idx = v_s.idx AND t.status <> 'approved' AND t.due_on <= v_s.due_on;$q$,
$q$SELECT max(coalesce(t.day_on, t.due_on)) INTO v_sub FROM public.mkt_subtasks t
   WHERE t.project_id = v_p.id AND t.stage_idx = v_s.idx AND t.status <> 'approved' AND coalesce(t.day_on, t.due_on) <= coalesce(v_s.day_on, v_s.due_on);$q$);
-- What came late, brought nearer than its person's own day: that day is theirs alone. The plan had passed it by already — counted from the
-- plan's day, the later stages would go further away.
SELECT pg_temp.swap_check('public.mkt_stage_move(uuid, integer, date, date)',
$q$v_event bigint;
BEGIN$q$,
$q$v_event bigint;
  v_near  boolean;
BEGIN$q$);
SELECT pg_temp.swap_check('public.mkt_stage_move(uuid, integer, date, date)',
$q$-- The working days between the two: what every later stage moves by.$q$,
$q$v_near := coalesce(v_s.day_on > v_s.due_on AND p_day < v_s.day_on, false);
  -- The working days between the two: what every later stage moves by.$q$);
SELECT pg_temp.swap_check('public.mkt_stage_move(uuid, integer, date, date)',
$q$idx >= v_s.idx AND status <> 'done' AND due_on IS NOT NULL$q$,
$q$idx >= v_s.idx AND (idx = v_s.idx OR NOT v_near) AND status <> 'done' AND due_on IS NOT NULL$q$);
SELECT pg_temp.swap_check('public.mkt_stage_move(uuid, integer, date, date)',
$q$v_due := p_day;
      v_start := least(v_o.starts_on, p_day);$q$,
$q$v_due := CASE WHEN v_near THEN v_o.due_on ELSE p_day END;
      v_start := CASE WHEN v_near THEN v_o.starts_on ELSE least(v_o.starts_on, p_day) END;$q$);
SELECT pg_temp.swap_check('public.mkt_stage_move(uuid, integer, date, date)',
$q$CONTINUE WHEN v_due = v_o.due_on AND v_start IS NOT DISTINCT FROM v_o.starts_on;
    UPDATE public.mkt_stages SET due_on = v_due, starts_on = v_start, late_told_at = NULL WHERE project_id = v_p.id AND idx = v_o.idx;
    v_moved := v_moved || jsonb_build_object('idx', v_o.idx, 'due0', v_o.due_on, 'due', v_due, 'start0', v_o.starts_on, 'start', v_start);
    IF v_due <> v_o.due_on THEN$q$,
$q$CONTINUE WHEN v_o.idx <> v_s.idx AND v_due = v_o.due_on AND v_start IS NOT DISTINCT FROM v_o.starts_on;
    -- The one moved, by hand: that is the day of whoever has it (mkt_stages_held); what it was is kept to be put back.
    UPDATE public.mkt_stages SET due_on = v_due, starts_on = v_start, late_told_at = NULL,
           held = CASE WHEN idx <> v_s.idx THEN held
                       WHEN v_near THEN public.mkt_held_next(held, CASE WHEN status = 'review' THEN 'yes' ELSE 'do' END, CASE WHEN status = 'review' THEN 'yes' ELSE 'do' END,
                                          coalesce(owner_staff::text, '-'), coalesce(owner_staff::text, '-'), p_day, starts_on, sla, true, false, now())
                       ELSE held || '{"hand": true}'::jsonb END
     WHERE project_id = v_p.id AND idx = v_o.idx;
    v_moved := v_moved || (jsonb_build_object('idx', v_o.idx, 'due0', v_o.due_on, 'due', v_due, 'start0', v_o.starts_on, 'start', v_start)
                           || CASE WHEN v_o.idx = v_s.idx THEN jsonb_build_object('held0', v_o.held, 'day', p_day) ELSE '{}'::jsonb END);
    IF v_o.idx = v_s.idx OR v_due <> v_o.due_on THEN$q$);
SELECT pg_temp.swap_check('public.mkt_stage_move(uuid, integer, date, date)',
$q$to_char(v_s.due_on, 'FMDD Mon') || ' → ' || to_char(p_day, 'FMDD Mon'), jsonb_build_object('stages', v_moved))$q$,
$q$to_char(coalesce(v_s.day_on, v_s.due_on), 'FMDD Mon') || ' → ' || to_char(p_day, 'FMDD Mon'), jsonb_build_object('stages', v_moved))$q$);

SELECT pg_temp.swap_check('public.mkt_stage_move_undo(uuid, bigint)',
$q$FROM jsonb_to_recordset(v_e.data -> 'stages') AS m(idx integer, due date, start date)
    JOIN public.mkt_stages s ON s.project_id = v_p.id AND s.idx = m.idx AND s.due_on = m.due
                            AND s.starts_on IS NOT DISTINCT FROM m.start AND s.status <> 'done';$q$,
$q$FROM jsonb_to_recordset(v_e.data -> 'stages') AS m(idx integer, due date, start date, held0 jsonb, day date)
    JOIN public.mkt_stages s ON s.project_id = v_p.id AND s.idx = m.idx AND s.due_on = m.due
                            AND s.starts_on IS NOT DISTINCT FROM m.start AND s.status <> 'done'
                            -- …the one moved with whoever had it, and on the day it was moved to.
                            AND (m.held0 IS NULL OR (s.held ->> 'who' IS NOT DISTINCT FROM m.held0 ->> 'who' AND coalesce(s.day_on, m.due) = coalesce(m.day, m.due)));$q$);
SELECT pg_temp.swap_check('public.mkt_stage_move_undo(uuid, bigint)',
$q$UPDATE public.mkt_stages s SET due_on = m.due0, starts_on = m.start0, late_told_at = NULL
    FROM jsonb_to_recordset(v_e.data -> 'stages') AS m(idx integer, due0 date, start0 date)$q$,
$q$UPDATE public.mkt_stages s SET due_on = m.due0, starts_on = m.start0, late_told_at = NULL, held = coalesce(m.held0, s.held)
    FROM jsonb_to_recordset(v_e.data -> 'stages') AS m(idx integer, due0 date, start0 date, held0 jsonb)$q$);
SELECT pg_temp.swap_check('public.mkt_stage_move_undo(uuid, bigint)',
$q$split_part(v_e.from_to, ' → ', 2) || ' → ' || split_part(v_e.from_to, ' → ', 1));$q$,
$q$split_part(v_e.from_to, ' → ', 2) || ' → ' || split_part(v_e.from_to, ' → ', 1), p_data => jsonb_build_object('event', v_e.id));$q$);

-- Whoever is told of it: by the day they are held to.
SELECT pg_temp.swap_check('public.mkt_stage_move_tell(uuid, integer[])',
$q$s.owner_staff, s.name, s.due_on, p.track_id$q$, $q$s.owner_staff, s.name, coalesce(s.day_on, s.due_on) AS due_on, p.track_id$q$);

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

-- One's own day, also while it waits for a yes — whose day is another's: handing in puts nothing off.
SELECT pg_temp.swap_check('public.mkt_buddy()', $q$SELECT s.project_id, s.idx, p.title, s.name, s.due_on, s.sla, s.done_at,$q$, $q$SELECT s.project_id, s.idx, p.title, s.name, coalesce((s.held ->> 'own')::date, s.due_on) AS due_on, s.sla, s.done_at,$q$);
SELECT pg_temp.swap_check('public.mkt_buddy()', $q$SELECT s.project_id, s.idx, p.title, s.name, s.due_on, s.sla, NULL::timestamptz, true$q$,
  $q$SELECT s.project_id, s.idx, p.title, s.name, coalesce((s.held ->> 'own')::date, s.due_on) AS due_on, s.sla, NULL::timestamptz, true$q$);

-- On time, and a day early: by their own day, and the day they first handed it in — as Tracking has it —, not the day somebody said yes.
-- …by whoever did it: passed on while it waited for its yes, it is on time for nobody, as Tracking has it.
SELECT pg_temp.swap_check('public.mkt_home_cups()', $q$(count(*) FILTER (WHERE d.day <= d.due))::integer,$q$, $q$(count(*) FILTER (WHERE d.theirs AND d.day <= d.due))::integer,$q$);
SELECT pg_temp.swap_check('public.mkt_home_cups()', $q$(count(*) FILTER (WHERE d.day < d.due))::integer,$q$, $q$(count(*) FILTER (WHERE d.theirs AND d.day < d.due))::integer,$q$);
SELECT pg_temp.swap_check('public.mkt_home_cups()',
$q$SELECT s.owner_staff AS who, s.project_id AS project, s.ver, s.due_on AS due,
                 (s.done_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date AS day,$q$,
$q$SELECT s.owner_staff AS who, s.project_id AS project, s.ver, coalesce(s.held ->> 'sent', s.day_on::text, s.due_on::text)::date AS due,
                 (coalesce((s.held ->> 'sent_at')::timestamptz, s.submitted_at, s.done_at) AT TIME ZONE 'Asia/Kuala_Lumpur')::date AS day,
                 coalesce(s.held ->> 'who', s.owner_staff::text) = s.owner_staff::text AS theirs,$q$);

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

-- Who had what, and when, is the log's; the day they were held to the stage itself keeps (`held`: mkt_held_next).
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$lines there stand in the order of the log's. `due`: the day for whoever had it — one moved while they had it, on the day it
    -- was passed on, was moved for whoever got it, unless it was over by then too; `with_due`: the day it was given with.$q$,
$q$lines there stand in the order of the log's.$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$CASE WHEN n.due < (e.at AT TIME ZONE 'Asia/Kuala_Lumpur' + interval '6 hours')::date THEN n.due ELSE coalesce(d.due0, n.due) END AS due, coalesce((e.data ->> 'with')::date, n.due) AS with_due$q$,
$q$coalesce(e.data ->> 'due', o.v ->> 'due')::date AS due$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$OVER (PARTITION BY e.data ->> 'rec' ORDER BY e.id) AS nth,
                     coalesce(lag(e.id) OVER (PARTITION BY e.project_id, e.stage_idx, k.role ORDER BY e.id), 0) AS before$q$,
$q$OVER (PARTITION BY e.data ->> 'rec' ORDER BY e.id) AS nth$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$ON o.nth = CASE WHEN e.role = 'subtask' THEN e.nth ELSE 1 END
        CROSS JOIN LATERAL (SELECT coalesce(e.data ->> 'due', o.v ->> 'due')::date AS due) n
        LEFT JOIN LATERAL (SELECT (x.v ->> 'due0')::date AS due0 FROM public.mkt_events b, jsonb_array_elements(b.data -> 'stages') AS x(v)
                            WHERE e.role = 'owner' AND b.project_id = e.project_id AND b.action = 'moved' AND b.id > e.before AND b.id < e.id
                              AND b.at >= date_trunc('day', e.at AT TIME ZONE 'Asia/Kuala_Lumpur') AT TIME ZONE 'Asia/Kuala_Lumpur'
                              AND (x.v ->> 'idx')::integer = e.stage_idx
                            ORDER BY b.id LIMIT 1) d ON true$q$,
$q$ON o.nth = CASE WHEN e.role = 'subtask' THEN e.nth ELSE 1 END$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$NULL::date AS due, NULL::date AS with_due, NULL::timestamptz AS theirs$q$,
$q$NULL::date AS due, NULL::timestamptz AS theirs$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$e.at, e.actor_user, NULL, NULL, NULL, NULL, NULL, NULL
        FROM public.mkt_events e JOIN ran a$q$,
$q$e.at, e.actor_user, NULL, NULL, NULL, NULL, NULL
        FROM public.mkt_events e JOIN ran a$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$g.was, g.who, g.status, g.due, g.with_due, greatest($q$,
$q$g.was, g.who, g.status, g.due, greatest($q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$-- Everybody's turn with it, one after the other (`turn`; whose: `who`). `came`: of one it was given to, since when it was
    -- theirs to do, before they handed it in the first time (`sent`) — that it opened late has nothing to do with who has it;
    -- `lately`: when it was last given to them; `back`: how often they were asked to change it; `stood`: how it was given to them.
    -- Of whoever it was taken from: until when, who (`by`: whoever handed it in, where the log does not say), and how it stood then.$q$,
$q$-- Everybody's turn with it, one after the other (`turn`; whose: `who`). `sent`: when they first handed it in; `lately`: when it was
    -- last given to them; `back`: how often they were asked to change it. Of whoever it was taken from: until when, who (`by`:
    -- whoever handed it in, where the log does not say), how it stood then, and when it was due.$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$min(x.who)) AS who, min(x.status) AS stood, min(x.with_due) AS with_due,
             CASE WHEN x.turn > 0 THEN max(x.at) FILTER (WHERE x.step <> 'sent' AND x.sends = 0) END AS came, max(x.theirs) AS lately,$q$,
$q$min(x.who)) AS who, max(x.theirs) AS lately,$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$FROM (SELECT y.*, count(*) FILTER (WHERE y.step = 'sent') OVER (PARTITION BY y.project_id, y.idx, y.part, y.turn ORDER BY y.id) AS sends
                FROM (SELECT z.*, count(*) FILTER (WHERE z.step = 'given') OVER (PARTITION BY z.project_id, z.idx, z.part ORDER BY z.id) AS turn FROM steps z) y) x$q$,
$q$FROM (SELECT z.*, count(*) FILTER (WHERE z.step = 'given') OVER (PARTITION BY z.project_id, z.idx, z.part ORDER BY z.id) AS turn FROM steps z) x$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$-- …and one turn of what comes back (`again`) to whoever had it when its day passed (`gone`), with that same day: it goes on
    -- where they left it. Not of what somebody else handed in and only waits for its yes.$q$,
$q$-- …and one turn of what came back to go on where they left it (`again`): the stage itself keeps whom it was taken from.$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$min(z.turn) AS turn, (array_agg(z.came ORDER BY z.turn))[1] AS came, max(z.lately) AS lately$q$,
$q$min(z.turn) AS turn, max(z.lately) AS lately$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$FROM (SELECT t.*, coalesce(t.who IS NOT NULL AND t.with_due = lag(t.due) OVER v AND lag(t.gone) OVER v
                                           AND (lag(t.sent) OVER v IS NOT NULL OR (t.stood NOT IN ('review', 'ready') AND lag(t.status) OVER v NOT IN ('review', 'ready'))), false) AS again
                        FROM (SELECT h.*, h.until IS NOT NULL AND EXISTS (
                                       SELECT 1 FROM generate_series(h.due, (h.until AT TIME ZONE 'Asia/Kuala_Lumpur' + interval '6 hours')::date - 1, interval '1 day') g(d)
                                        WHERE extract(isodow FROM g.d) < 6 AND NOT (g.d::date = ANY (v_shut))) AS gone FROM held h) t
                      WINDOW v AS (PARTITION BY t.project_id, t.idx, t.part, t.who ORDER BY t.turn)) y) z$q$,
$q$FROM (SELECT t.*, coalesce(t.before IS NOT NULL AND s.held ? 'gone' AND t.before >= coalesce((s.held ->> 'since')::timestamptz, '-infinity') AND NOT EXISTS (
                                     SELECT 1 FROM jsonb_array_elements(s.held -> 'gone') AS g(v) WHERE g.v ->> 'who' = t.who AND (g.v ->> 'at')::timestamptz = t.before), false) AS again
                        FROM (SELECT h.*, lag(h.until) OVER (PARTITION BY h.project_id, h.idx, h.part, h.who ORDER BY h.turn) AS before FROM held h) t
                        LEFT JOIN public.mkt_stages s ON t.part IS NULL AND s.project_id = t.project_id AND s.idx = t.idx) y) z$q$);

-- Held against the day whoever had it was held to.
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$`over`: their own working days from its due
    -- day until they handed it in, the first time; due on a day that is not theirs to work, it is due on the next that is.$q$,
$q$`due`: the day they were held to then;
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
$q$s.owner_staff AS who, s.sla, coalesce(s.held ->> 'sent', s.held ->> 'own', s.due_on::text)::date AS due, (s.done_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date AS day,$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$false AS passed,
                             (u.came AT TIME ZONE 'Asia/Kuala_Lumpur' + interval '6 hours')::date AS came, NULL::date AS taken,$q$,
$q$false AS passed, NULL::date AS taken,$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$SELECT p.track_id, p.title, p.subsidiary_id, s.name, w.staff_id, s.sla, coalesce(u.due, s.due_on), (u.until AT TIME ZONE 'Asia/Kuala_Lumpur')::date,
                             CASE WHEN u.back > 0 THEN 1 + u.back ELSE 0 END, true, (u.came AT TIME ZONE 'Asia/Kuala_Lumpur' + interval '6 hours')::date,$q$,
$q$SELECT p.track_id, p.title, p.subsidiary_id, s.name, w.staff_id, s.sla,
                             coalesce((SELECT g.v ->> 'day' FROM jsonb_array_elements(s.held -> 'gone') AS g(v) WHERE g.v ->> 'who' = u.was AND (g.v ->> 'at')::timestamptz = u.until), u.due::text, s.due_on::text)::date,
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
REVOKE ALL ON FUNCTION public.mkt_stages_held() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_subtasks_held() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_own_day(date, date, date, integer),
  public.mkt_held_next(jsonb, text, text, text, text, date, date, integer, boolean, boolean, timestamptz) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
