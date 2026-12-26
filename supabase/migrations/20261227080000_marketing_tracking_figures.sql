-- 20261227080000_marketing_tracking_figures.sql
-- 2026-12-27 — Marketing View v2, PR 9: the Tracking Dashboard (docs/design_handoff_marketing_view_v2/notes/16). Loo, 26 Dec
-- 2026: "这个最主要是要看每个人的 productivity".
--
--   mkt_tracking(from, to, company, spans)   every figure of the page, worked out here, for a range of days:
--     Productivity    planned days (mkt_stages.sla) of the stages finished ÷ the working days of those days
--     On time         handed in by the due day, the first time ÷ all handed in
--     First-time OK   approved without having been sent back ÷ all that needed a yes
--     — each person's, and the same again for every other run of days asked for (`spans`: the days before, the bars of the
--     chart) — with the stages behind them, the time an answer took, what everybody has in hand now, and the work booked on
--     each of the next four weeks' days.
--   mkt_days_off(from, to)                   HR's days for it: the public holidays and whole days off, and each person's
--     approved leave — THE DAYS ONLY. Neither the kind of leave nor its reason leaves this function, and nobody's session
--     may call it: mkt_tracking alone does, for whoever may see Tracking.
--   mkt_office_hours(from, to, shut)         the office's hours between two instants: 9–1 and 2–6, Monday to Friday
--     (lib/marketing/board.ts › workingHours).
--
-- Leave and holidays count against nobody: they come off the working days, off the days a stage ran over, off the days left
-- for a job and off the days its work is spread over. Nor do the days before Marketing's first task, or before somebody joined.
-- All three are new; nothing that runs changes. Safe to run twice. PGlite: tests/member-sql/validate-marketing-tracking.mjs.

BEGIN;

-- ── HR's days ───────────────────────────────────────────────────────────────────────────────────────────────────────
-- `staff` empty: nobody works that day, and what it is called. `part`: 1, or the part of the day somebody is away.

CREATE OR REPLACE FUNCTION public.mkt_days_off(p_from date, p_to date)
RETURNS TABLE(day date, staff uuid, part numeric, name text)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'Tracking is for Marketing''s managers.');
  RETURN QUERY
  WITH team AS (SELECT r.staff_id FROM public.mkt_roster() r),
  shut AS (
    -- A day HR set for everybody stands over the list of holidays — a working day too.
    SELECT h.day AS d, min(h.name) AS n
      FROM public.att_holidays h
     WHERE h.deleted_at IS NULL AND h.day BETWEEN p_from AND p_to AND public.mkt_holiday_ok(h.states)
       AND NOT EXISTS (SELECT 1 FROM public.att_day_overrides o WHERE o.day = h.day)
     GROUP BY h.day
    UNION ALL
    SELECT o.day, coalesce(nullif(btrim(o.name), ''), 'Day off')
      FROM public.att_day_overrides o
     WHERE o.day BETWEEN p_from AND p_to AND o.code <> 'WD'
  ),
  away AS (
    -- HR's own mark on a day wins over a request; anything but at work or missing is a day off.
    SELECT m.day AS d, m.staff_id AS s, 1::numeric AS part
      FROM public.att_day_marks m
     WHERE m.day BETWEEN p_from AND p_to AND m.code NOT IN ('P', 'L', 'I', 'A') AND m.staff_id IN (SELECT t.staff_id FROM team t)
    UNION ALL
    -- Two half days are a day.
    SELECT g.d::date, r.staff_id, least(1, sum(CASE WHEN r.date_from = r.date_to AND r.days > 0 AND r.days < 1 THEN r.days ELSE 1 END))
      FROM public.att_requests r
      CROSS JOIN LATERAL generate_series(greatest(r.date_from, p_from), least(r.date_to, p_to), interval '1 day') AS g(d)
     WHERE r.kind = 'leave' AND r.status = 'approved' AND r.date_from <= p_to AND r.date_to >= p_from
       AND r.staff_id IN (SELECT t.staff_id FROM team t)
       AND NOT EXISTS (SELECT 1 FROM public.att_day_marks m WHERE m.staff_id = r.staff_id AND m.day = g.d::date)
     GROUP BY g.d::date, r.staff_id
  )
  SELECT s.d, NULL::uuid, 1::numeric, s.n FROM shut s WHERE extract(isodow FROM s.d) < 6
  UNION ALL
  SELECT a.d, a.s, a.part, NULL::text FROM away a WHERE extract(isodow FROM a.d) < 6;
END
$fn$;

CREATE OR REPLACE FUNCTION public.mkt_office_hours(p_from timestamptz, p_to timestamptz, p_shut date[] DEFAULT '{}')
RETURNS numeric
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
DECLARE
  v_a timestamp := p_from AT TIME ZONE 'Asia/Kuala_Lumpur';
  v_b timestamp := p_to AT TIME ZONE 'Asia/Kuala_Lumpur';
BEGIN
  IF v_a IS NULL OR v_b IS NULL OR v_b <= v_a THEN
    RETURN 0;
  END IF;
  RETURN (
    SELECT coalesce(sum(greatest(0, extract(epoch FROM least(v_b, d.d::date + w.z) - greatest(v_a, d.d::date + w.a)) / 3600.0)), 0)
      FROM generate_series(v_a::date, v_b::date, interval '1 day') AS d(d)
      CROSS JOIN (VALUES (time '09:00', time '13:00'), (time '14:00', time '18:00')) AS w(a, z)
     WHERE extract(isodow FROM d.d) < 6 AND NOT (d.d::date = ANY (coalesce(p_shut, '{}'))));
END
$fn$;

-- ── The figures ─────────────────────────────────────────────────────────────────────────────────────────────────────
-- p_co: one company's, by its code — the figures and the answers; the jobs, the stages finished and the work booked are always
-- everybody's whole work, each with its company, because somebody is only free when nobody has work for them.
-- p_spans: [{"from": "2026-11-01", "to": "2026-11-24"}, …], at most 100 (five years are sixty months, and the days before
-- them): the same figures for these days, in this order.

CREATE OR REPLACE FUNCTION public.mkt_tracking(p_from date, p_to date, p_co text DEFAULT NULL, p_spans jsonb DEFAULT '[]'::jsonb)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_now   timestamptz := now();
  v_today date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  v_spans jsonb := coalesce(p_spans, '[]'::jsonb);
  v_sub   uuid := (SELECT s.id FROM public.mkt_subsidiaries s WHERE s.code = p_co);
  v_first date;
  v_lo    date;
  v_hi    date;
  v_a     date;
  v_z     date;
  v_shut  date[];
  v_next  date;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'Tracking is for Marketing''s managers.');
  IF jsonb_typeof(v_spans) <> 'array' OR jsonb_array_length(v_spans) > 100 THEN
    RAISE EXCEPTION 'At most 100 runs of days at a time.' USING ERRCODE = '22023';
  END IF;
  v_spans := jsonb_build_array(jsonb_build_object('from', p_from, 'to', p_to)) || v_spans;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_spans) x
              WHERE (x ->> 'from') IS NULL OR (x ->> 'to') IS NULL OR (x ->> 'to')::date NOT BETWEEN (x ->> 'from')::date AND (x ->> 'from')::date + 1900) THEN
    RAISE EXCEPTION 'Pick days in their order, at most 1,900 of them.' USING ERRCODE = '22023';
  END IF;

  -- The first day there is anything of.
  v_first := coalesce((SELECT min((p.created_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date) FROM public.mkt_projects p WHERE p.deleted_at IS NULL), v_today);
  SELECT min((x ->> 'from')::date), max((x ->> 'to')::date) INTO v_lo, v_hi FROM jsonb_array_elements(v_spans) x;
  -- The days all of it leans on: a stage finished then was due before it, one in hand came before today and is due after the
  -- four weeks shown — no stage is planned for more than sixty working days.
  v_a := least(v_lo, v_today) - 120;
  v_z := greatest(v_hi, v_today + 27) + 120;
  v_shut := ARRAY(SELECT o.day FROM public.mkt_days_off(v_a, v_z) o WHERE o.staff IS NULL ORDER BY 1);
  SELECT min(g.d::date) INTO v_next FROM generate_series(v_today + 1, v_today + 30, interval '1 day') g(d)
   WHERE extract(isodow FROM g.d) < 6 AND NOT (g.d::date = ANY (v_shut));

  RETURN (
    WITH RECURSIVE spans AS MATERIALIZED (
      SELECT x.o::integer - 1 AS o, (x.v ->> 'from')::date AS f, (x.v ->> 'to')::date AS t FROM jsonb_array_elements(v_spans) WITH ORDINALITY AS x(v, o)
    ),
    team AS MATERIALIZED (
      SELECT r.staff_id, r.user_id, r.full_name, r.first_name, r.title, r.role_label, greatest(v_first, coalesce(h.hire_date, v_first)) AS since
        FROM public.mkt_roster() r JOIN public.hr_staff_costs h ON h.id = r.staff_id
    ),
    -- Every day of everybody: how much of it is theirs to work (none of a weekend or a holiday), how much they were away, and
    -- how many days they had worked by then. It counts from the first task, or from the day they joined, up to today. Nobody's
    -- (staff_id NULL) are the office's own days.
    cal AS MATERIALIZED (
      SELECT t.staff_id, d.day, x.work, x.away, sum(x.work) OVER (PARTITION BY t.staff_id ORDER BY d.day) AS upto, d.day BETWEEN t.since AND v_today AS counts
        FROM (SELECT t.staff_id, t.since FROM team t UNION ALL SELECT NULL::uuid, v_first) t
        CROSS JOIN (SELECT g.d::date AS day, (extract(isodow FROM g.d) < 6 AND NOT (g.d::date = ANY (v_shut)))::integer AS open
                      FROM generate_series(v_a, v_z, interval '1 day') g(d)) d
        LEFT JOIN (SELECT o.day, o.staff, o.part FROM public.mkt_days_off(v_a, v_z) o WHERE o.staff IS NOT NULL) o ON o.staff = t.staff_id AND o.day = d.day
        CROSS JOIN LATERAL (SELECT d.open * (1 - coalesce(o.part, 0)) AS work, d.open * coalesce(o.part, 0) AS away) x
    ),
    -- Every time a stage went on to somebody else: from there on it is theirs. `before`: the time before that.
    given AS MATERIALIZED (
      SELECT e.id, e.project_id, e.stage_idx, e.stage_name, e.at, coalesce(lag(e.id) OVER w, 0) AS before, lead(e.id) OVER w IS NULL AS last
        FROM public.mkt_events e
       WHERE e.action = 'reassigned' OR (e.action = 'replaced' AND e.data ->> 'role' = 'owner')
      WINDOW w AS (PARTITION BY e.project_id, e.stage_idx ORDER BY e.id)
    ),
    -- The stages finished, for whoever finished them — since each was theirs. `ver`: 1, and one more every time it was sent back
    -- to be changed; nothing where nobody had to say yes. That is said of the stage that has to change: neither of the one
    -- whose approver said so, nor of those between them, which are only done again. `over`: their own working days from its due
    -- day until they handed it in, the first time; due on a day that is not theirs to work, it is due on the next that is.
    -- `passed`: somebody was asked to change it, and then it was given to somebody else. The stage and its days are whose it is
    -- now; having been asked stays with whoever was, on the day it left their hands.
    done AS MATERIALIZED (
      SELECT f.track_id, f.title, f.subsidiary_id, f.name, f.owner_staff, f.sla, f.day, f.ver, false AS passed,
             CASE WHEN f.sent > f.due_on THEN greatest(0, b.upto - coalesce(a.upto, 0) - CASE WHEN a.work = 0 THEN 1 ELSE 0 END) ELSE 0 END AS over
        FROM (SELECT p.track_id, p.title, p.subsidiary_id, s.name, s.owner_staff, s.sla, s.due_on, (s.done_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date AS day,
                     CASE WHEN e.back > 0 OR (s.ver > 0 AND s.appr_ok <> '{}'::jsonb) THEN 1 + e.back ELSE 0 END AS ver,
                     (coalesce(e.sent, s.submitted_at, s.done_at) AT TIME ZONE 'Asia/Kuala_Lumpur')::date AS sent
                FROM public.mkt_stages s JOIN public.mkt_projects p ON p.id = s.project_id
                LEFT JOIN given g ON g.project_id = s.project_id AND g.stage_idx = s.idx AND g.last
                CROSS JOIN LATERAL (
                  SELECT min(e.at) FILTER (WHERE e.action IN ('submitted', 'completed') AND e.stage_idx = s.idx) AS sent,
                         (count(*) FILTER (WHERE e.action IN ('changes', 'pic changes') AND coalesce((e.data ->> 'back')::integer, e.stage_idx) = s.idx))::integer AS back
                    FROM public.mkt_events e
                   WHERE e.project_id = s.project_id AND e.id > coalesce(g.id, 0) AND e.action IN ('submitted', 'completed', 'changes', 'pic changes')) e
               WHERE s.status = 'done' AND p.deleted_at IS NULL
                 AND s.done_at >= v_lo::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur' AND s.done_at < (v_hi + 1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur'
                 AND s.owner_staff IN (SELECT t.staff_id FROM team t)) f
        LEFT JOIN cal a ON a.staff_id = f.owner_staff AND a.day = f.due_on
        LEFT JOIN cal b ON b.staff_id = f.owner_staff AND b.day = f.sent
      UNION ALL
      SELECT p.track_id, p.title, p.subsidiary_id, h.stage_name, w.staff_id, 0, (h.at AT TIME ZONE 'Asia/Kuala_Lumpur')::date, 1 + c.back, true, 0
        FROM given h JOIN public.mkt_projects p ON p.id = h.project_id
        CROSS JOIN LATERAL (SELECT count(*)::integer AS back FROM public.mkt_events e
                             WHERE e.project_id = h.project_id AND e.id > h.before AND e.id < h.id AND e.action IN ('changes', 'pic changes')
                               AND coalesce((e.data ->> 'back')::integer, e.stage_idx) = h.stage_idx) c
        -- It was whose who had handed it in.
        CROSS JOIN LATERAL (SELECT t.staff_id FROM public.mkt_events e JOIN team t ON t.user_id = e.actor_user
                             WHERE e.project_id = h.project_id AND e.stage_idx = h.stage_idx AND e.id > h.before AND e.id < h.id AND e.action IN ('submitted', 'completed')
                             ORDER BY e.id DESC LIMIT 1) w
       WHERE c.back > 0 AND p.deleted_at IS NULL
         AND h.at >= v_lo::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur' AND h.at < (v_hi + 1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur'
    ),
    worked AS (
      SELECT x.o, c.staff_id, sum(c.work) AS days, sum(c.away) AS away
        FROM spans x JOIN cal c ON c.counts AND c.day BETWEEN x.f AND x.t GROUP BY x.o, c.staff_id
    ),
    made AS (
      SELECT x.o, d.owner_staff, sum(d.sla) AS plan, count(*) FILTER (WHERE NOT d.passed) AS n, count(*) FILTER (WHERE NOT d.passed AND d.over = 0) AS good,
             count(*) FILTER (WHERE d.ver > 0) AS asked, count(*) FILTER (WHERE d.ver = 1) AS once
        FROM spans x JOIN done d ON d.day BETWEEN x.f AND x.t AND (v_sub IS NULL OR d.subsidiary_id = v_sub) GROUP BY x.o, d.owner_staff
    ),
    -- What still has to be done of the work that runs — its stage now and those after it, before its first day too.
    running AS MATERIALIZED (
      SELECT p.id, p.track_id, p.title, p.subsidiary_id, p.pic_name, s.idx = p.cur AS here, s.idx = p.cur AND coalesce(p.starts_on, v_today) <= v_today AS now,
             s.idx, s.name, s.owner_staff, (SELECT t.staff_id FROM team t WHERE t.staff_id = s.owner_staff) AS days_of, s.sla, s.starts_on, s.due_on, s.status, s.entered_at, s.started_at, s.submitted_at,
             CASE WHEN s.status = 'review' THEN public.mkt_stage_waits(s.appr, s.appr_idx, s.appr_ok) ELSE '{}'::text[] END AS waits,
             v_now > (s.due_on + time '18:00') AT TIME ZONE 'Asia/Kuala_Lumpur' AS late
        FROM public.mkt_projects p JOIN public.mkt_stages s ON s.project_id = p.id AND s.idx >= p.cur
       WHERE p.deleted_at IS NULL AND p.status = 'active' AND NOT (p.kind = 'recurring' AND p.series_id IS NULL) AND s.status <> 'done'
    ),
    -- What is in somebody's hands now: a task at its stage, and each sub-task by itself. `since`: how long whoever says yes
    -- has had it — the approval before theirs, else when it was sent.
    hands AS MATERIALIZED (
      SELECT r.id AS project, NULL::uuid AS part, r.track_id AS code, r.title, r.subsidiary_id, r.name AS stage, r.idx, r.owner_staff AS who, r.sla AS plan, r.due_on,
             CASE WHEN r.status = 'accepted' AND r.started_at IS NOT NULL THEN 'way' WHEN r.status = 'accepted' THEN 'todo' WHEN r.status = 'review' THEN 'ok'
                  WHEN r.status = 'changes' THEN 'back' ELSE 'new' END AS lane,
             r.entered_at AS came, r.waits, r.pic_name,
             CASE WHEN r.status = 'review' THEN coalesce((
               SELECT max(e.at) FROM public.mkt_events e
                WHERE e.project_id = r.id AND e.stage_idx = r.idx AND e.at >= r.submitted_at AND e.action IN ('submitted', 'approved', 'pic approved')
                  AND NOT coalesce(e.data ? 'waiting', false)), r.submitted_at) END AS since
        FROM running r WHERE r.now AND r.status IN ('todo', 'accepted', 'review', 'changes')
      UNION ALL
      SELECT r.id, t.id, t.code, t.title, r.subsidiary_id, 'Delivery', r.idx, t.assignee, 0, t.due_on,
             CASE WHEN t.status = 'working' AND t.started_at IS NOT NULL THEN 'way' WHEN t.status = 'working' THEN 'todo' WHEN t.status = 'ready' THEN 'ok'
                  WHEN t.status = 'revising' THEN 'back' ELSE 'new' END,
             -- Passed on, it is new to whoever has it now.
             coalesce((SELECT max(e.at) FROM public.mkt_events e
                        WHERE e.project_id = r.id AND e.action = 'subtask reassigned' AND e.data ->> 'subtask' = t.id::text), t.created_at),
             CASE WHEN t.status = 'ready' AND r.owner_staff IS NOT NULL THEN ARRAY[r.owner_staff::text] ELSE '{}'::text[] END, NULL,
             CASE WHEN t.status = 'ready' THEN coalesce((t.delivery ->> 'at')::timestamptz, t.updated_at) END
        FROM running r JOIN public.mkt_subtasks t ON t.project_id = r.id AND t.stage_idx = r.idx
       WHERE r.now AND r.status IN ('todo', 'accepted', 'changes') AND t.status <> 'approved'
    ),
    -- Every answer given in the days asked, and how long it was waited for: since it was sent, or since the approval before.
    said AS (
      SELECT e.actor_user, e.actor_name, e.at,
             (SELECT max(b.at) FROM public.mkt_events b
               WHERE b.project_id = e.project_id AND b.stage_idx = e.stage_idx AND b.at <= e.at AND b.id < e.id
                 AND (b.action = 'submitted' OR (b.action IN ('approved', 'pic approved') AND NOT coalesce(b.data ? 'waiting', false)))) AS since
        FROM public.mkt_events e JOIN public.mkt_projects p ON p.id = e.project_id
       WHERE e.action IN ('approved', 'changes', 'pic approved', 'pic changes') AND e.stage_idx IS NOT NULL
         AND e.at >= p_from::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur' AND e.at < (p_to + 1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur'
         AND p.deleted_at IS NULL AND (v_sub IS NULL OR p.subsidiary_id = v_sub)
      UNION ALL
      SELECT e.actor_user, e.actor_name, e.at,
             (SELECT max(b.at) FROM public.mkt_events b
               WHERE b.project_id = e.project_id AND b.action = 'delivered' AND b.data ->> 'subtask' = e.data ->> 'subtask' AND b.at <= e.at AND b.id < e.id)
        FROM public.mkt_events e JOIN public.mkt_projects p ON p.id = e.project_id
       WHERE e.action IN ('delivery approved', 'delivery returned')
         AND e.at >= p_from::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur' AND e.at < (p_to + 1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur'
         AND p.deleted_at IS NULL AND (v_sub IS NULL OR p.subsidiary_id = v_sub)
    ),
    -- From tomorrow on: whose days are left, and the office's.
    ahead AS MATERIALIZED (SELECT c.staff_id, c.day, c.work, c.upto FROM cal c WHERE c.day >= v_next),
    -- The next four weeks: a stage's planned days spread over the days it has. One in hand has had its days since it was begun —
    -- a late one is a day's work still, from tomorrow; one that waits for a yes takes nobody's time; one to come has the days
    -- between the stage before it and its own. With none of those left, for what is before it is late, it has as many of its
    -- person's coming days as it is planned for, once the stage before it is over — and those after it come after that.
    road AS (
      SELECT r.id, r.idx, r.track_id, r.title, r.subsidiary_id, r.name, r.owner_staff, r.now AND r.status = 'review' AS sent, b.f,
             CASE WHEN r.now AND r.status = 'review' THEN v_today ELSE greatest(coalesce(r.due_on, b.f), b.f) END AS t,
             CASE WHEN r.now AND r.late THEN least(1, r.sla) ELSE r.sla END AS n, false AS moved
        FROM running r
        CROSS JOIN LATERAL (SELECT least(r.entered_at, r.started_at) AT TIME ZONE 'Asia/Kuala_Lumpur' AS at) c
        CROSS JOIN LATERAL (SELECT CASE
             WHEN NOT r.now THEN greatest(coalesce(r.starts_on, v_next), v_next)
             WHEN r.late OR c.at IS NULL THEN v_next
             WHEN c.at::time < time '13:00' THEN c.at::date
             ELSE (SELECT min(g.d::date) FROM generate_series(c.at::date + 1, c.at::date + 30, interval '1 day') g(d)
                    WHERE extract(isodow FROM g.d) < 6 AND NOT (g.d::date = ANY (v_shut))) END AS f) b
       WHERE r.here
      UNION ALL
      SELECT r.id, r.idx, r.track_id, r.title, r.subsidiary_id, r.name, r.owner_staff, false, x.f,
             CASE WHEN l.fits THEN r.due_on ELSE coalesce(e.day, greatest(x.f, v_z)) END, r.sla, NOT l.fits
        FROM road b JOIN running r ON r.id = b.id AND r.idx = b.idx + 1
        CROSS JOIN LATERAL (SELECT greatest(r.starts_on, v_next, CASE WHEN b.moved THEN b.t + 1 END) AS f) o
        CROSS JOIN LATERAL (SELECT EXISTS (SELECT 1 FROM ahead c WHERE c.staff_id IS NULL AND c.work > 0 AND c.day BETWEEN o.f AND r.due_on) AS fits) l
        CROSS JOIN LATERAL (SELECT CASE WHEN l.fits THEN o.f ELSE greatest(v_next, b.t + 1) END AS f) x
        CROSS JOIN LATERAL (SELECT min(c.day) AS day FROM ahead c
                             WHERE NOT l.fits AND c.staff_id IS NOT DISTINCT FROM r.days_of AND c.day >= x.f AND c.work > 0
                               AND c.upto - (SELECT a.upto - a.work FROM ahead a WHERE a.staff_id IS NOT DISTINCT FROM r.days_of AND a.day = x.f) >= r.sla) e
    ),
    booked AS (SELECT b.* FROM road b WHERE NOT b.sent AND b.owner_staff IN (SELECT t.staff_id FROM team t)),
    -- None of its days theirs to work: all of it stands on its last one.
    spread AS (
      SELECT b.*, coalesce(c.day, b.t) AS day,
             CASE WHEN c.day IS NULL THEN b.n ELSE b.n * c.work / sum(c.work) OVER (PARTITION BY b.track_id, b.idx) END AS part
        FROM booked b LEFT JOIN cal c ON c.staff_id = b.owner_staff AND c.day BETWEEN b.f AND b.t AND c.work > 0
    )
    SELECT jsonb_build_object(
      'today', v_today, 'first', v_first, 'me', public.mkt_me_staff(),
      'people', coalesce((SELECT jsonb_agg(jsonb_build_object('id', t.staff_id, 'full', t.full_name, 'first', t.first_name, 'title', t.title, 'role', t.role_label,
                                             'login', t.user_id IS NOT NULL) ORDER BY t.first_name, t.staff_id) FROM team t), '[]'::jsonb),
      -- Whoever else has a job, or has to say yes to one: somebody who left the team, or Marketing.
      'others', coalesce((SELECT jsonb_object_agg(z.id, public.mkt_staff_name(z.id::uuid))
                            FROM (SELECT h.who::text AS id FROM hands h WHERE h.who IS NOT NULL
                                  UNION SELECT w FROM hands h, unnest(h.waits) w WHERE w ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') z
                           WHERE z.id NOT IN (SELECT t.staff_id::text FROM team t)), '{}'::jsonb),
      'subs', coalesce((SELECT jsonb_agg(jsonb_build_object('id', x.id, 'code', x.code, 'name', x.name, 'active', x.active) ORDER BY x.sort_order, x.name)
                          FROM public.mkt_subsidiaries x), '[]'::jsonb),
      -- A person's figures: [planned days finished, working days, days away, stages finished, on time, that needed a yes, approved at once].
      'spans', (SELECT jsonb_agg(z.people ORDER BY z.o)
                  FROM (SELECT x.o, coalesce(jsonb_object_agg(t.staff_id, jsonb_build_array(coalesce(m.plan, 0), coalesce(w.days, 0), coalesce(w.away, 0),
                                                       coalesce(m.n, 0), coalesce(m.good, 0), coalesce(m.asked, 0), coalesce(m.once, 0))) FILTER (WHERE t.staff_id IS NOT NULL), '{}'::jsonb) AS people
                          FROM spans x
                          LEFT JOIN team t ON true
                          LEFT JOIN worked w ON w.o = x.o AND w.staff_id = t.staff_id
                          LEFT JOIN made m ON m.o = x.o AND m.owner_staff = t.staff_id
                         GROUP BY x.o) z),
      'done', coalesce((SELECT jsonb_agg(jsonb_build_object('who', d.owner_staff, 'code', d.track_id, 'name', d.title, 'sub', d.subsidiary_id, 'stage', d.name,
                                           'plan', d.sla, 'over', d.over, 'ver', d.ver, 'day', d.day) || CASE WHEN d.passed THEN '{"passed": true}'::jsonb ELSE '{}'::jsonb END
                                           ORDER BY d.day, d.track_id, d.name, d.passed)
                          FROM done d WHERE d.day BETWEEN p_from AND p_to), '[]'::jsonb),
      'jobs', coalesce((SELECT jsonb_agg(jsonb_build_object('project', h.project, 'part', h.part, 'code', h.code, 'name', h.title, 'sub', h.subsidiary_id, 'stage', h.stage,
                                           'who', h.who, 'plan', h.plan, 'due', h.due_on, 'lane', h.lane, 'came', h.came, 'waits', to_jsonb(h.waits), 'pic', h.pic_name,
                                           'since', h.since,
                                           -- The working days its person has left for it after today.
                                           'left', greatest(0, coalesce(b.upto - a.upto, (SELECT count(*) FROM generate_series(v_today + 1, least(h.due_on, v_z), interval '1 day') g(d)
                                                                                           WHERE extract(isodow FROM g.d) < 6 AND NOT (g.d::date = ANY (v_shut))))),
                                           'nudged', (SELECT max(e.at) FROM public.mkt_events e
                                                       WHERE e.project_id = h.project AND e.action = 'nudged' AND e.stage_idx = h.idx AND e.at >= coalesce(h.since, h.came)
                                                         AND e.data ->> 'subtask' IS NOT DISTINCT FROM h.part::text)) ORDER BY h.code)
                          FROM hands h
                          LEFT JOIN cal a ON a.staff_id = h.who AND a.day = v_today
                          LEFT JOIN cal b ON b.staff_id = h.who AND b.day = least(h.due_on, v_z)), '[]'::jsonb),
      'answers', coalesce((SELECT jsonb_agg(jsonb_build_object('who', z.staff_id, 'name', z.name, 'n', z.n, 'hours', z.hours) ORDER BY z.name)
                             FROM (SELECT t.staff_id, min(coalesce(t.first_name, s.actor_name)) AS name, count(*) AS n,
                                          round(sum(public.mkt_office_hours(s.since, s.at, v_shut)), 2) AS hours
                                     FROM said s LEFT JOIN team t ON t.user_id = s.actor_user
                                    WHERE s.since IS NOT NULL
                                    GROUP BY t.staff_id, CASE WHEN t.staff_id IS NULL THEN s.actor_name END) z), '[]'::jsonb),
      'load', coalesce((SELECT jsonb_agg(z.row ORDER BY z.row ->> 'code', z.idx)
                          FROM (SELECT x.idx, jsonb_build_object('who', x.owner_staff, 'code', x.track_id, 'name', x.title, 'sub', x.subsidiary_id, 'stage', x.name,
                                                'days', jsonb_agg(jsonb_build_array(x.day, round(x.part, 3)) ORDER BY x.day)) AS row
                                  FROM spread x WHERE x.day BETWEEN v_today AND v_today + 27
                                 GROUP BY x.idx, x.owner_staff, x.track_id, x.title, x.subsidiary_id, x.name) z), '[]'::jsonb),
      'away', coalesce((SELECT jsonb_agg(jsonb_build_array(c.staff_id, c.day, c.away) ORDER BY c.day, c.staff_id)
                          FROM cal c WHERE c.away > 0 AND c.day BETWEEN v_today AND v_today + 27), '[]'::jsonb),
      'holidays', coalesce((SELECT jsonb_agg(jsonb_build_array(o.day, o.name) ORDER BY o.day) FROM public.mkt_days_off(v_a, v_today + 27) o WHERE o.staff IS NULL), '[]'::jsonb)));
END
$fn$;

COMMENT ON FUNCTION public.mkt_tracking(date, date, text, jsonb) IS 'The Tracking Dashboard (2026-12-27): everybody''s figures for some days, and what is in hand — Marketing · Manage.';

-- ── Who may call what ───────────────────────────────────────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.mkt_days_off(date, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_office_hours(timestamptz, timestamptz, date[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_days_off(date, date) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_office_hours(timestamptz, timestamptz, date[]) TO service_role;
REVOKE ALL ON FUNCTION public.mkt_tracking(date, date, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_tracking(date, date, text, jsonb) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
