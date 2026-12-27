-- 20261227150000_marketing_tracking_passed.sql
-- 2026-12-27 — Marketing View v2, the Tracking Dashboard: a stage passed on.
--
--   1. LATE BELONGS TO WHOEVER HAD IT WHEN ITS DAY PASSED. A stage that was late already when it was given to somebody else
--      was charged to them, who never had a chance; whoever had let its day go by was never charged. Now each turn with a
--      stage is held against its day by itself:
--        whoever it was taken from        by the day it had that morning: handed in by then, or late — on the day it left
--                                         their hands. Taken before its day was over and not handed in: neither.
--        whoever it was given to          by its day too — unless that was over before it was theirs, and no new day was set
--                                         (one can only be moved to today or later). Else neither on time nor late; it is
--                                         work done all the same. Come back with that same day to whoever had it when it
--                                         passed, it goes on where they left it: one turn of theirs.
--      Only of a stage passed on: one that merely opened after its day, for the one before it was late, is late for whoever
--      has it, as before — given to them in good time too. A task nobody passed on has the figures it had.
--      A day is over at six, as everywhere (stand.ts); one the office does not work is over with the next it does.
--   2. THE SAME OF WHAT IS IN HAND: a job that came to whoever has it with its day over says on which day (`given`), one
--      handed in before it was theirs that it was (`idle`): neither is late by them. And every job, since when it is theirs.
--   3. AND OF A YES: whoever took over an approval has it since then (`took`) — on the page, and in how long they take to
--      answer. Of several each has their own wait. Whoever is named has had it all along, whatever stage they get besides;
--      and so has whoever it comes back to while it still waits.
--   4. THE LOG KEEPS WHO. A stage, a sub-task or an approval passed on kept two first names; now also from whom, to whom, how
--      it stood and when it was due (mkt_events.data). Replace Person kept them in its record already (mkt_replacements).
--      A hand-over logged before this without them is read by who had handed the stage in, as it was.
--
-- Every function here starts from PRODUCTION's body (read 2026-12-27, md5(prosrc)), its statements swapped (pg_temp.swap_check
-- — production's own statement, whitespace-blind, exactly once):
--   mkt_tracking           bf0920286476737a93c43dc434c38698
--   mkt_stage_reassign     c536008f769abacafa3d6b72888ec92c
--   mkt_deliverable_plan   0abd93c60fbefcb90a7bc032ef34fe3d
--   mkt_subtask_change     59ab4a2604be4c2eb16cf29858e6fcb5
--   mkt_approver_reassign  3c82514c0e3562073883634227735273
-- mkt_tracking's answer only grows (two more figures a person, `timed` and `idle` a stage, `given`, `idle` and `took` a job): the
-- page as it runs reads it.
-- Safe to run twice. PGlite: tests/member-sql/validate-marketing-tracking.mjs.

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

-- ── 1. The log keeps from whom and to whom, how it stood and when it was due ────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_stage_reassign(uuid, integer, uuid, text)',
$q$PERFORM public.mkt_log(v_p.id, 'reassigned', v_s.idx, v_s.name, v_from || ' → ' || v_to, v_reason);$q$,
$q$PERFORM public.mkt_log(v_p.id, 'reassigned', v_s.idx, v_s.name, v_from || ' → ' || v_to, v_reason,
            p_data => jsonb_build_object('from', v_s.owner_staff, 'to', p_staff, 'status', v_s.status, 'due', v_s.due_on));$q$);

-- A plan gives the stages still to come new days before it says who has them: the day it had, and the one it is given `with`.
SELECT pg_temp.swap_check('public.mkt_deliverable_plan(uuid, jsonb)',
$q$'was', v_s.owner_staff, 'owner', v_owner,$q$,
$q$'was', v_s.owner_staff, 'due', v_s.due_on, 'owner', v_owner,$q$);
SELECT pg_temp.swap_check('public.mkt_deliverable_plan(uuid, jsonb)',
$q$|| coalesce(public.mkt_staff_name((v_st ->> 'owner')::uuid), 'Picked by the stage before'),
                v_st ->> 'reason');$q$,
$q$|| coalesce(public.mkt_staff_name((v_st ->> 'owner')::uuid), 'Picked by the stage before'),
                v_st ->> 'reason',
                p_data => jsonb_strip_nulls(jsonb_build_object('from', v_st ->> 'was', 'to', v_st ->> 'owner', 'status', v_st ->> 'status', 'due', v_st ->> 'due',
                            'with', (SELECT nullif(s.due_on, (v_st ->> 'due')::date) FROM public.mkt_stages s WHERE s.project_id = v_p.id AND s.idx = i))));$q$);

SELECT pg_temp.swap_check('public.mkt_subtask_change(uuid, uuid, date, date)',
$q$public.mkt_staff_name(v_t.assignee) || ' → ' || public.mkt_staff_name(p_staff), p_data => v_data);$q$,
$q$public.mkt_staff_name(v_t.assignee) || ' → ' || public.mkt_staff_name(p_staff),
              p_data => v_data || jsonb_build_object('from', v_t.assignee, 'to', p_staff, 'status', v_t.status, 'due', v_t.due_on));$q$);

SELECT pg_temp.swap_check('public.mkt_approver_reassign(uuid, integer, integer, text, uuid, text)',
$q$p_data => jsonb_build_object('role', 'appr', 'level', p_level + 1, 'swap', v_from || ' → ' || v_to));$q$,
$q$p_data => jsonb_build_object('role', 'appr', 'level', p_level + 1, 'swap', v_from || ' → ' || v_to, 'from', v_was, 'to', p_staff));$q$);

-- ── 2. The figures ──────────────────────────────────────────────────────────────────────────────────────────────────

-- Whose a stage was, turn by turn.
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$-- Every time a stage went on to somebody else: from there on it is theirs. `before`: the time before that.
    given AS MATERIALIZED (
      SELECT e.id, e.project_id, e.stage_idx, e.stage_name, e.at, coalesce(lag(e.id) OVER w, 0) AS before, lead(e.id) OVER w IS NULL AS last
        FROM public.mkt_events e
       WHERE e.action = 'reassigned' OR (e.action = 'replaced' AND e.data ->> 'role' = 'owner')
      WINDOW w AS (PARTITION BY e.project_id, e.stage_idx ORDER BY e.id)
    ),$q$,
$q$-- Every time a stage (role owner), a sub-task or an approval (appr) went on to somebody else: from there on it is theirs.
    -- From whom (`was`) and to whom, how it stood and when it was due, the log keeps, or Replace Person's record — a sub-task's
    -- lines there stand in the order of the log's. `due`: the day for whoever had it — one moved while they had it, on the day it
    -- was passed on, was moved for whoever got it, unless it was over by then too; `with_due`: the day it was given with.
    given AS MATERIALIZED (
      SELECT e.id, e.project_id, e.stage_idx, e.at, e.role,
             CASE WHEN e.role = 'subtask' THEN coalesce(CASE WHEN e.action = 'replaced' THEN split_part(o.v ->> 'key', ':', 2) ELSE e.data ->> 'subtask' END, '-') END AS part,
             coalesce(e.data ->> 'from', r.from_staff::text) AS was, coalesce(e.data ->> 'to', r.to_staff::text) AS who,
             coalesce(e.data ->> 'status', o.v ->> 'status') AS status,
             CASE WHEN n.due < (e.at AT TIME ZONE 'Asia/Kuala_Lumpur' + interval '6 hours')::date THEN n.due ELSE coalesce(d.due0, n.due) END AS due, coalesce((e.data ->> 'with')::date, n.due) AS with_due
        FROM (SELECT e.*, k.role, count(*) FILTER (WHERE k.role = 'subtask') OVER (PARTITION BY e.data ->> 'rec' ORDER BY e.id) AS nth,
                     coalesce(lag(e.id) OVER (PARTITION BY e.project_id, e.stage_idx, k.role ORDER BY e.id), 0) AS before
                FROM public.mkt_events e
                CROSS JOIN LATERAL (SELECT CASE e.action WHEN 'reassigned' THEN 'owner' WHEN 'subtask reassigned' THEN 'subtask' ELSE e.data ->> 'role' END AS role) k
               WHERE e.action IN ('reassigned', 'subtask reassigned') OR (e.action = 'replaced' AND e.data ->> 'role' IN ('owner', 'subtask', 'appr'))) e
        LEFT JOIN public.mkt_replacements r ON r.id = (e.data ->> 'rec')::bigint
        LEFT JOIN LATERAL (SELECT x.v, row_number() OVER (ORDER BY x.o) AS nth FROM jsonb_array_elements(r.done) WITH ORDINALITY AS x(v, o)
                            WHERE CASE WHEN e.role = 'subtask' THEN x.v ->> 'key' LIKE 'sub:%' ELSE x.v ->> 'key' = 'st:' || e.project_id || ':' || e.stage_idx || ':owner' END) o
          ON o.nth = CASE WHEN e.role = 'subtask' THEN e.nth ELSE 1 END
        CROSS JOIN LATERAL (SELECT coalesce(e.data ->> 'due', o.v ->> 'due')::date AS due) n
        LEFT JOIN LATERAL (SELECT (x.v ->> 'due0')::date AS due0 FROM public.mkt_events b, jsonb_array_elements(b.data -> 'stages') AS x(v)
                            WHERE e.role = 'owner' AND b.project_id = e.project_id AND b.action = 'moved' AND b.id > e.before AND b.id < e.id
                              AND b.at >= date_trunc('day', e.at AT TIME ZONE 'Asia/Kuala_Lumpur') AT TIME ZONE 'Asia/Kuala_Lumpur'
                              AND (x.v ->> 'idx')::integer = e.stage_idx
                            ORDER BY b.id LIMIT 1) d ON true
    ),
    -- What happens to a stage, in its order: it is handed in (`sent`), sent back to be changed (`back`), or given to somebody
    -- else (`theirs`: a run given before its day is theirs from its day). To a sub-task the same (`part`). Of tasks that ran since
    -- the first of the days asked. Whoever had it first may have no line of their own: one stands before the others of what was
    -- passed on.
    ran AS MATERIALIZED (
      SELECT p.id, greatest(p.created_at, p.starts_on::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur') AS opens
        FROM public.mkt_projects p WHERE p.deleted_at IS NULL AND (p.done_at IS NULL OR p.done_at >= v_lo::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')
    ),
    steps AS (
      SELECT DISTINCT g.project_id, g.stage_idx AS idx, g.part, 0::bigint AS id, 'first' AS step, NULL::timestamptz AS at, NULL::uuid AS by,
             NULL::text AS was, NULL::text AS who, NULL::text AS status, NULL::date AS due, NULL::date AS with_due, NULL::timestamptz AS theirs
        FROM given g JOIN ran a ON a.id = g.project_id WHERE g.role <> 'appr'
      UNION ALL
      SELECT e.project_id, coalesce(CASE WHEN e.action IN ('changes', 'pic changes') THEN (e.data ->> 'back')::integer END, e.stage_idx), e.data ->> 'subtask', e.id,
             CASE WHEN e.action IN ('submitted', 'completed', 'delivered') THEN 'sent' ELSE 'back' END, e.at, e.actor_user, NULL, NULL, NULL, NULL, NULL, NULL
        FROM public.mkt_events e JOIN ran a ON a.id = e.project_id
       WHERE e.action IN ('submitted', 'completed', 'delivered', 'changes', 'pic changes', 'delivery returned')
      UNION ALL
      SELECT g.project_id, g.stage_idx, g.part, g.id, 'given', g.at, NULL, g.was, g.who, g.status, g.due, g.with_due, greatest(g.at, CASE WHEN g.stage_idx = 0 THEN a.opens END)
        FROM given g JOIN ran a ON a.id = g.project_id WHERE g.role <> 'appr'
    ),
    -- Everybody's turn with it, one after the other (`turn`; whose: `who`). `came`: of one it was given to, since when it was
    -- theirs to do, before they handed it in the first time (`sent`) — that it opened late has nothing to do with who has it;
    -- `lately`: the last time it came to them; `back`: how often they were asked to change it; `stood`: how it was given to them.
    -- Of whoever it was taken from: until when, who (`by`: whoever handed it in, where the log does not say), and how it stood then.
    held AS (
      SELECT x.project_id, x.idx, x.part, x.turn, coalesce(lead(min(x.was)) OVER w, min(x.who)) AS who, min(x.status) AS stood, min(x.with_due) AS with_due,
             CASE WHEN x.turn > 0 THEN max(x.at) FILTER (WHERE x.step <> 'sent' AND x.sends = 0) END AS came, greatest(max(x.at) FILTER (WHERE x.step = 'back'), max(x.theirs)) AS lately,
             min(x.at) FILTER (WHERE x.step = 'sent') AS sent, (count(*) FILTER (WHERE x.step = 'back'))::integer AS back,
             (array_agg(x.by ORDER BY x.id DESC) FILTER (WHERE x.step = 'sent'))[1] AS by,
             lead(min(x.at) FILTER (WHERE x.step = 'given')) OVER w AS until, lead(min(x.was)) OVER w AS was, lead(min(x.status)) OVER w AS status, lead(min(x.due)) OVER w AS due
        FROM (SELECT y.*, count(*) FILTER (WHERE y.step = 'sent') OVER (PARTITION BY y.project_id, y.idx, y.part, y.turn ORDER BY y.id) AS sends
                FROM (SELECT z.*, count(*) FILTER (WHERE z.step = 'given') OVER (PARTITION BY z.project_id, z.idx, z.part ORDER BY z.id) AS turn FROM steps z) y) x
       GROUP BY x.project_id, x.idx, x.part, x.turn
      WINDOW w AS (PARTITION BY x.project_id, x.idx, x.part ORDER BY x.turn)
    ),
    -- …and one turn of what comes back (`again`) to whoever had it when its day passed (`gone`), with that same day: it goes on
    -- where they left it. Not of what somebody else handed in and only waits for its yes.
    turns AS MATERIALIZED (
      SELECT z.project_id, z.idx, z.part, min(z.turn) AS turn, (array_agg(z.came ORDER BY z.turn))[1] AS came, max(z.lately) AS lately, min(z.sent) AS sent, sum(z.back)::integer AS back,
             (array_agg(z.by ORDER BY z.turn DESC))[1] AS by, (array_agg(z.until ORDER BY z.turn DESC))[1] AS until, (array_agg(z.was ORDER BY z.turn DESC))[1] AS was,
             (array_agg(z.status ORDER BY z.turn DESC))[1] AS status, (array_agg(z.due ORDER BY z.turn DESC))[1] AS due
        FROM (SELECT y.*, count(*) FILTER (WHERE NOT y.again) OVER (PARTITION BY y.project_id, y.idx, y.part, y.who ORDER BY y.turn) AS run
                FROM (SELECT t.*, coalesce(t.who IS NOT NULL AND t.with_due = lag(t.due) OVER v AND lag(t.gone) OVER v
                                           AND (lag(t.sent) OVER v IS NOT NULL OR (t.stood NOT IN ('review', 'ready') AND lag(t.status) OVER v NOT IN ('review', 'ready'))), false) AS again
                        FROM (SELECT h.*, h.until IS NOT NULL AND EXISTS (
                                       SELECT 1 FROM generate_series(h.due, (h.until AT TIME ZONE 'Asia/Kuala_Lumpur' + interval '6 hours')::date - 1, interval '1 day') g(d)
                                        WHERE extract(isodow FROM g.d) < 6 AND NOT (g.d::date = ANY (v_shut))) AS gone FROM held h) t
                      WINDOW v AS (PARTITION BY t.project_id, t.idx, t.part, t.who ORDER BY t.turn)) y) z
       GROUP BY z.project_id, z.idx, z.part, z.who, z.run
    ),
    -- Whoever has a yes to give that was somebody else's before: since when. An approver; and a stage's person, whose yes it is
    -- to what its sub-tasks deliver and, where the approval is the next one's to give and they are not named in it besides, to
    -- the stage before it. `lost`: when it had been taken from them before — while it waited, it only came back.
    took AS MATERIALIZED (
      SELECT g.project_id, g.stage_idx - v.back AS stage_idx, v.kind, g.who, g.at,
             (SELECT max(e.at) FROM given e WHERE e.project_id = g.project_id AND e.stage_idx = g.stage_idx AND e.role = g.role AND e.was = g.who AND e.id < g.id) AS lost
        FROM given g JOIN ran a ON a.id = g.project_id JOIN (VALUES ('appr', 'stage', 0), ('owner', 'part', 0), ('owner', 'stage', 1)) AS v(role, kind, back) ON v.role = g.role
       WHERE v.back = 0 OR (SELECT bool_or(l.v -> 'ids' ? 'next') AND NOT bool_or(l.v -> 'ids' ? g.who)
                              FROM public.mkt_stages s, jsonb_array_elements(public.mkt_levels_norm(s.appr)) AS l(v) WHERE s.project_id = g.project_id AND s.idx = g.stage_idx - 1)
    ),$q$);

-- The stages finished, and those passed on.
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$-- `passed`: somebody was asked to change it, and then it was given to somebody else. The stage and its days are whose it is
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
    ),$q$,
$q$-- `passed`: it was given to somebody else — on the day it left their hands, what stays with whoever had it before: having been
    -- asked to change it, and whether it was handed in by the day it had that morning. The stage and its planned days are whose
    -- it is now.
    -- `timed`: it is held against its day (On time). Not where that day was over before it was given to them: whoever had it
    -- then answers for it; nor where it was handed in before it was theirs (`idle`), or taken from them before its day was over.
    done AS MATERIALIZED (
      SELECT o.track_id, o.title, o.subsidiary_id, o.name, o.who AS owner_staff, o.sla, o.day, o.ver, o.passed, CASE WHEN o.timed THEN o.over ELSE 0 END AS over, o.timed,
             NOT o.passed AND o.sent IS NULL AS idle
        FROM (SELECT f.*, n.over,
                     f.sent IS NOT NULL AND (f.taken IS NULL OR n.over > 0) AND NOT EXISTS (
                       SELECT 1 FROM generate_series(f.due, f.came - 1, interval '1 day') g(d) WHERE extract(isodow FROM g.d) < 6 AND NOT (g.d::date = ANY (v_shut))) AS timed
                FROM (SELECT p.track_id, p.title, p.subsidiary_id, s.name, s.owner_staff AS who, s.sla, s.due_on AS due, (s.done_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date AS day,
                             CASE WHEN u.back > 0 OR (s.ver > 0 AND s.appr_ok <> '{}'::jsonb) THEN 1 + coalesce(u.back, 0) ELSE 0 END AS ver, false AS passed,
                             (u.came AT TIME ZONE 'Asia/Kuala_Lumpur' + interval '6 hours')::date AS came, NULL::date AS taken,
                             (CASE WHEN u.turn > 0 THEN u.sent ELSE coalesce(u.sent, s.submitted_at, s.done_at) END AT TIME ZONE 'Asia/Kuala_Lumpur')::date AS sent
                        FROM public.mkt_stages s JOIN public.mkt_projects p ON p.id = s.project_id
                        LEFT JOIN turns u ON u.project_id = s.project_id AND u.idx = s.idx AND u.part IS NULL AND u.until IS NULL
                       WHERE s.status = 'done' AND p.deleted_at IS NULL
                         AND s.done_at >= v_lo::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur' AND s.done_at < (v_hi + 1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur'
                         AND s.owner_staff IN (SELECT t.staff_id FROM team t)
                      UNION ALL
                      -- Never handed in (`taken`), it was in their hands until it was taken.
                      SELECT p.track_id, p.title, p.subsidiary_id, s.name, w.staff_id, s.sla, coalesce(u.due, s.due_on), (u.until AT TIME ZONE 'Asia/Kuala_Lumpur')::date,
                             CASE WHEN u.back > 0 THEN 1 + u.back ELSE 0 END, true, (u.came AT TIME ZONE 'Asia/Kuala_Lumpur' + interval '6 hours')::date,
                             CASE WHEN h.had THEN (u.until AT TIME ZONE 'Asia/Kuala_Lumpur' + interval '6 hours')::date END,
                             (CASE WHEN h.had THEN u.until ELSE u.sent END AT TIME ZONE 'Asia/Kuala_Lumpur')::date
                        FROM turns u JOIN public.mkt_projects p ON p.id = u.project_id JOIN public.mkt_stages s ON s.project_id = u.project_id AND s.idx = u.idx
                        JOIN team w ON w.staff_id::text = u.was OR (u.was IS NULL AND w.user_id = u.by)
                        CROSS JOIN LATERAL (SELECT u.sent IS NULL AND u.status IN ('todo', 'accepted', 'changes') AS had) h
                       WHERE u.part IS NULL AND p.deleted_at IS NULL
                         AND u.until >= v_lo::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur' AND u.until < (v_hi + 1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur') f
                LEFT JOIN cal a ON a.staff_id = f.who AND a.day = f.due
                LEFT JOIN cal b ON b.staff_id = f.who AND b.day = f.sent
                LEFT JOIN cal c ON c.staff_id = f.who AND c.day = f.taken
                CROSS JOIN LATERAL (SELECT CASE WHEN greatest(f.sent, f.taken) > f.due THEN greatest(
                  -- Taken after a day of theirs from its due day on was over, that evening too: a day at least.
                  CASE WHEN c.upto - c.work > coalesce(a.upto - a.work, 0) THEN 1 ELSE 0 END,
                  b.upto - coalesce(a.upto, 0) - CASE WHEN a.work = 0 THEN 1 ELSE 0 END) ELSE 0 END AS over) n) o
       WHERE NOT o.passed OR o.ver > 0 OR o.timed
    ),$q$);

SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$SELECT x.o, d.owner_staff, sum(d.sla) AS plan, count(*) FILTER (WHERE NOT d.passed) AS n, count(*) FILTER (WHERE NOT d.passed AND d.over = 0) AS good,
             count(*) FILTER (WHERE d.ver > 0) AS asked, count(*) FILTER (WHERE d.ver = 1) AS once$q$,
$q$SELECT x.o, d.owner_staff, sum(d.sla) FILTER (WHERE NOT d.passed) AS plan, count(*) FILTER (WHERE NOT d.passed) AS n, count(*) FILTER (WHERE d.timed AND d.over = 0) AS good,
             count(*) FILTER (WHERE d.ver > 0) AS asked, count(*) FILTER (WHERE d.ver = 1) AS once,
             count(*) FILTER (WHERE d.timed) AS timed, count(*) FILTER (WHERE NOT d.passed AND NOT d.timed AND NOT d.idle) AS loose$q$);

SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$-- A person's figures: [planned days finished, working days, days away, stages finished, on time, that needed a yes, approved at once].$q$,
$q$-- A person's figures: [planned days finished, working days, days away, stages finished, on time, that needed a yes, approved at once,
      -- held against their day, finished but with that day over before it was given to them].$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$coalesce(m.asked, 0), coalesce(m.once, 0)))$q$,
$q$coalesce(m.asked, 0), coalesce(m.once, 0), coalesce(m.timed, 0), coalesce(m.loose, 0)))$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$'over', d.over, 'ver', d.ver, 'day', d.day)$q$,
$q$'over', d.over, 'ver', d.ver, 'day', d.day, 'timed', d.timed, 'idle', d.idle)$q$);

-- ── 3. What is in hand ──────────────────────────────────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$-- What is in somebody's hands now: a task at its stage, and each sub-task by itself. `since`: how long whoever says yes
    -- has had it — the approval before theirs, else when it was sent.$q$,
$q$-- What is in somebody's hands now: a task at its stage, and each sub-task by itself. `came`: since when. `since`: how long whoever
    -- says yes has had it — the approval before theirs, else when it was sent; `took`: whoever took that over after it, since when.
    -- `own`: given to them, since when it was theirs to do; `idle`: it was handed in before that, and waits for its yes.$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$r.entered_at AS came, r.waits, r.pic_name,
             CASE WHEN r.status = 'review' THEN coalesce((
               SELECT max(e.at) FROM public.mkt_events e
                WHERE e.project_id = r.id AND e.stage_idx = r.idx AND e.at >= r.submitted_at AND e.action IN ('submitted', 'approved', 'pic approved')
                  AND NOT coalesce(e.data ? 'waiting', false)), r.submitted_at) END AS since
        FROM running r WHERE r.now$q$,
$q$greatest(r.entered_at, u.lately) AS came, r.waits, r.pic_name, b.at AS since, u.came AS own, r.status = 'review' AND u.turn > 0 AND u.sent IS NULL AS idle,
             (SELECT jsonb_object_agg(k.who, k.at) FROM (
               SELECT o.who, max(o.at) AS at FROM took o
                WHERE o.project_id = r.id AND o.stage_idx = r.idx AND o.kind = 'stage' AND o.who = ANY (r.waits) AND o.at > b.at AND coalesce(o.lost <= b.at, true) GROUP BY o.who) k) AS took
        FROM running r
        LEFT JOIN turns u ON u.project_id = r.id AND u.idx = r.idx AND u.part IS NULL AND u.until IS NULL
        CROSS JOIN LATERAL (SELECT CASE WHEN r.status = 'review' THEN coalesce((
               SELECT max(e.at) FROM public.mkt_events e
                WHERE e.project_id = r.id AND e.stage_idx = r.idx AND e.at >= r.submitted_at AND e.action IN ('submitted', 'approved', 'pic approved')
                  AND NOT coalesce(e.data ? 'waiting', false)), r.submitted_at) END AS at) b
       WHERE r.now$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$-- Passed on, it is new to whoever has it now.
             coalesce((SELECT max(e.at) FROM public.mkt_events e
                        WHERE e.project_id = r.id AND e.action = 'subtask reassigned' AND e.data ->> 'subtask' = t.id::text), t.created_at),$q$,
$q$greatest(t.created_at, u.lately),$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$CASE WHEN t.status = 'ready' THEN coalesce((t.delivery ->> 'at')::timestamptz, t.updated_at) END
        FROM running r JOIN public.mkt_subtasks t ON t.project_id = r.id AND t.stage_idx = r.idx$q$,
$q$CASE WHEN t.status = 'ready' THEN greatest(b.at, (
               SELECT max(o.at) FROM took o
                WHERE o.project_id = r.id AND o.stage_idx = r.idx AND o.kind = 'part' AND o.who = r.owner_staff::text AND coalesce(o.lost <= b.at, true))) END,
             u.came, t.status = 'ready' AND u.turn > 0 AND u.sent IS NULL, NULL
        FROM running r JOIN public.mkt_subtasks t ON t.project_id = r.id AND t.stage_idx = r.idx
        LEFT JOIN turns u ON u.project_id = r.id AND u.part = t.id::text AND u.until IS NULL
        CROSS JOIN LATERAL (SELECT coalesce((t.delivery ->> 'at')::timestamptz, t.updated_at) AS at) b$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$'since', h.since,
                                           -- The working days its person has left for it after today.$q$,
$q$'since', h.since, 'took', h.took,
                                           -- The day it was given to whoever has it, where its own was over by then; and whether it was
                                           -- handed in already.
                                           'given', CASE WHEN EXISTS (SELECT 1 FROM generate_series(h.due_on, (h.own AT TIME ZONE 'Asia/Kuala_Lumpur' + interval '6 hours')::date - 1, interval '1 day') g(d)
                                                                       WHERE extract(isodow FROM g.d) < 6 AND NOT (g.d::date = ANY (v_shut)))
                                                         THEN (h.own AT TIME ZONE 'Asia/Kuala_Lumpur')::date END, 'idle', h.idle,
                                           -- The working days its person has left for it after today.$q$);

-- ── 4. How long an answer took ──────────────────────────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$-- Every answer given in the days asked, and how long it was waited for: since it was sent, or since the approval before.
    said AS (
      SELECT e.actor_user, e.actor_name, e.at,$q$,
$q$-- Every answer given in the days asked, and how long it was waited for: since it was sent, or since the approval before.
    said AS (
      SELECT e.project_id, e.stage_idx, 'stage' AS kind, e.actor_user, e.actor_name, e.at,$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$SELECT e.actor_user, e.actor_name, e.at,
             (SELECT max(b.at) FROM public.mkt_events b
               WHERE b.project_id = e.project_id AND b.action = 'delivered'$q$,
$q$SELECT e.project_id, e.stage_idx, 'part', e.actor_user, e.actor_name, e.at,
             (SELECT max(b.at) FROM public.mkt_events b
               WHERE b.project_id = e.project_id AND b.action = 'delivered'$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$round(sum(public.mkt_office_hours(s.since, s.at, v_shut)), 2) AS hours
                                     FROM said s LEFT JOIN team t ON t.user_id = s.actor_user$q$,
$q$round(sum(public.mkt_office_hours(greatest(s.since, k.at), s.at, v_shut)), 2) AS hours
                                     FROM said s LEFT JOIN team t ON t.user_id = s.actor_user
                                     -- …or since it was theirs to give.
                                     LEFT JOIN LATERAL (SELECT max(o.at) AS at FROM took o WHERE o.project_id = s.project_id AND o.stage_idx = s.stage_idx
                                                           AND o.kind = s.kind AND o.who = t.staff_id::text AND o.at <= s.at AND coalesce(o.lost <= s.since, true)) k ON true$q$);

NOTIFY pgrst, 'reload schema';

COMMIT;
