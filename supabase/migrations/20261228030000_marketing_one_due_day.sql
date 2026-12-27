-- 20261228030000_marketing_one_due_day.sql
-- 2026-12-28 — Marketing View v2, after Loo's live test (his A1): one task, one due day. "选一个正确的来源，全部地方读同一个日期，包括 Undo、
-- Billing、minutes、AI connector。"
--
-- The day a task is due IS its last stage's (mkt_stages.due_on). mkt_projects.due_on was a copy of it that each function wrote for itself;
-- mkt_stage_move and its Undo did not, so Billing › Link a task, the PIC's link and the AI connector went on saying the day before.
--
--   mkt_task_due()       a trigger on mkt_stages: whoever changes a stage's day, mkt_projects.due_on is the last stage's from that moment.
--                        Nobody has to remember it any more — a move, its Undo, a run, a plan, whatever is written next.
--   An action item of minutes that is a task is due when the task is. What was typed at the meeting stays in the minutes as it was typed;
--   what is shown is the task's day (`due` beside each link):
--     mkt_minutes_whole, mkt_minutes_task   say it with the link
--     mkt_minutes_list                      the card's action items
--
-- Nothing here changes a task that is there already: the ones moved before today are put right on their own, once he has seen which.
-- By statements swapped (pg_temp.swap_check — whitespace-blind, exactly once) in production's bodies (md5(prosrc) without \r, read 2026-12-28):
--   mkt_minutes_whole(text)            27cc478fd78e13287f6613974b38abea
--   mkt_minutes_list()                 96d8196367cc4ed6d00f23d6ed41f143
--   mkt_minutes_task(uuid,text,uuid)   225e1478f2b689d830e7f0bf39a466de
-- Safe to run twice.
-- PGlite: tests/member-sql/validate-marketing-one-due-day.mjs.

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

-- ── A task is due when its last stage is ──────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.mkt_task_due()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  UPDATE public.mkt_projects p SET due_on = x.day
    FROM (SELECT max(s.due_on) AS day FROM public.mkt_stages s WHERE s.project_id = NEW.project_id) x
   WHERE p.id = NEW.project_id AND p.due_on IS DISTINCT FROM x.day;
  RETURN NULL;
END
$fn$;
REVOKE ALL ON FUNCTION public.mkt_task_due() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS mkt_stages_task_due ON public.mkt_stages;
CREATE TRIGGER mkt_stages_task_due AFTER UPDATE OF due_on ON public.mkt_stages
  FOR EACH ROW WHEN (OLD.due_on IS DISTINCT FROM NEW.due_on) EXECUTE FUNCTION public.mkt_task_due();

-- ── An action item that is a task ─────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_minutes_whole(text)',
  $old$'title', p.title, 'sub', p.subsidiary_id, 'item', k.item) ORDER BY k.seq)$old$,
  $new$'title', p.title, 'sub', p.subsidiary_id, 'due', p.due_on, 'item', k.item) ORDER BY k.seq)$new$);

SELECT pg_temp.swap_check('public.mkt_minutes_list()',
  $old$jsonb_build_array(left(r.v ->> 0, 300), r.v ->> 1, r.v ->> 2) AS c$old$,
  $new$jsonb_build_array(left(r.v ->> 0, 300), r.v ->> 1,
                                   coalesce((SELECT t.due_on::text FROM public.mkt_minutes_links x JOIN public.mkt_projects t ON t.id = x.project_id AND t.deleted_at IS NULL
                                              WHERE x.minutes_id = m.id AND x.item = m.vals -> (f.v ->> 'name') -> 'ids' ->> (r.n - 1)::integer ORDER BY x.seq LIMIT 1), r.v ->> 2)) AS c$new$);

SELECT pg_temp.swap_check('public.mkt_minutes_task(uuid,text,uuid)',
  $old$SELECT jsonb_build_object('id', p.id, 'track', p.track_id, 'title', p.title, 'sub', p.subsidiary_id)$old$,
  $new$SELECT jsonb_build_object('id', p.id, 'track', p.track_id, 'title', p.title, 'sub', p.subsidiary_id, 'due', p.due_on)$new$);
SELECT pg_temp.swap_check('public.mkt_minutes_task(uuid,text,uuid)',
  $old$'title', left(v_what, 140), 'sub', p_sub);$old$,
  $new$'title', left(v_what, 140), 'sub', p_sub, 'due', v_due);$new$);

COMMIT;
