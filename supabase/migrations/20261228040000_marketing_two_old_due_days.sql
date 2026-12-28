-- 20261228040000_marketing_two_old_due_days.sql
-- 2026-12-28 — Marketing View v2, after Loo's live test: the end of his A1. "已经改过日期的旧 task 也要对回来。补旧资料之前，先列出会改哪些 task
-- 给我看。" He was shown the two and said yes the same day.
--
-- mig 20261228030000 made a task's due day its last stage's from then on. Two had been moved before it and go on saying the day before:
--   TSK-CAR-2612-004    1 Jan 2027  →   4 Jan 2027
--   TSK-CAR-2612-005   29 Dec 2026  →  30 Dec 2026
-- Those two and no other, and each only while it still says the day he was shown and its last stage the new one: moved since, it is right
-- already. Its page, history and notices are not touched. Safe to run twice.
-- PGlite: tests/member-sql/validate-marketing-two-old-due-days.mjs.

BEGIN;

UPDATE public.mkt_projects p SET due_on = x.new_day
  FROM (VALUES ('TSK-CAR-2612-004', date '2027-01-01', date '2027-01-04'),
               ('TSK-CAR-2612-005', date '2026-12-29', date '2026-12-30')) x(track, old_day, new_day)
 WHERE p.track_id = x.track AND p.due_on = x.old_day
   AND x.new_day = (SELECT max(s.due_on) FROM public.mkt_stages s WHERE s.project_id = p.id);

COMMIT;
