-- 20261227030000_marketing_new_task.sql
-- 2026-12-27 — Marketing View v2, New Task and Builder › Workflow (docs/design_handoff_marketing_view_v2/notes/08, 19, 20).
--
--   1. A DUE DAY COUNTS THE STAGES BACK. New Task asks when the work is due, not when it begins: its last stage is due that
--      day and each one before it as many working days earlier as the next one takes (mkt_shift_work_days). A day too early
--      is let through — stages whose day is past already say so. mkt_task_make makes the task as New Task sends it (through
--      mkt_task_create or mkt_task_from_template, which stay) and dates it in the same transaction. One draft makes one task:
--      the draft goes with it, its id stays on the task (mkt_projects.draft_id), and asked again — the answer was lost, or it
--      stood in a second tab — the task already made is the answer.
--   2. A RECURRING TASK REPEATS ON THE DAY IT IS FIRST DUE: every working day, week, 2 weeks, or month on that day of the
--      month (the last day where a month is shorter). The rule keeps `first` — its first due day — and `lead`, the working
--      days its stages take: a run opens that much before its day. A rule without them is what it was: its days are the
--      days a run opens on. The day it is reckoned from is the database's to say where it is not given, or has gone by.
--   3. ONE NAME, AN ICON, A DRAFT UNTIL SAVE. A workflow is called by its category alone (its template is then `Standard`) or
--      "category · template"; two never share a name. mkt_workflows.icon is its sign. A version keeps the name and the icon
--      it was saved with, so New Task offers a workflow as it was last saved. mkt_flow_save saves a draft or — Save — saves
--      and publishes in one step; mkt_flow_undo puts the draft back to the version last saved; mkt_flow_copy copies one with
--      everything it holds. The versions saved before are given the name and the icon they had.
--   4. A STAGE MAY NAME ITS PERSON. `who {mode: 'assign', cands: [one]}` is that person, and publishing keeps them (it emptied
--      the list); a handoff's shortlist is what it was.
--   5. NINE KINDS. A Text is words, a link or a place, a File a paper, a photo or a video: the field says which (`ask`).
--      Unset, its name tells, as before.
--   6. New Task reads what it needs in one go: mkt_new_task().
--   7. The nine workflows of the handoff (sample-data/workflows.json) go in as DRAFTS, each only where no workflow has its
--      name; nobody is named in them, nothing is published (note 20, question 5).
--
-- Every function that was there starts from PRODUCTION's body (read 2026-12-27, md5(prosrc)), one statement swapped
-- (pg_temp.swap_check — production's own statement, whitespace-blind, exactly once):
--   mkt_field_extras        ff418705   mkt_workflow_check      995806a7   mkt_workflow_publish    1b180a5f
--   mkt_workflow_picker     241940d4   mkt_workflows           243969d4   mkt_task_from_template  c2b13a40
--   mkt_task_create         959ff356   mkt_recur_days          34f4a5af   mkt_run_make            e4aff100
--   mkt_replace_person      1084ebe0
-- New: mkt_task_make, mkt_new_task, mkt_flow_save, mkt_flow_undo, mkt_flow_copy; helpers nobody calls but these: mkt_date_back,
-- mkt_run_due, mkt_recur_on, mkt_flow_called, mkt_flow_free.
-- Safe to run twice. PGlite: tests/member-sql/validate-marketing-new-task.mjs.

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

-- ── 1. A due day counts the stages back ─────────────────────────────────────────────────────────────────────────────

-- A task's stages dated from the day it is due: the last on that day, each one before it as many working days earlier as the
-- next one takes. The first begins on p_from — on its own day where that is past already — a later one the working day after
-- the one before it is due.
CREATE OR REPLACE FUNCTION public.mkt_date_back(p_project uuid, p_due date, p_from date)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_day  date := p_due;
  v_prev date;
  r      record;
BEGIN
  FOR r IN SELECT s.idx, s.sla FROM public.mkt_stages s WHERE s.project_id = p_project ORDER BY s.idx DESC LOOP
    v_prev := CASE WHEN r.idx > 0 THEN public.mkt_shift_work_days(v_day, -r.sla) END;
    UPDATE public.mkt_stages
       SET due_on = v_day, starts_on = least(v_day, coalesce(public.mkt_shift_work_days(v_prev, 1), p_from))
     WHERE project_id = p_project AND idx = r.idx;
    v_day := v_prev;
  END LOOP;
END
$fn$;

ALTER TABLE public.mkt_projects ADD COLUMN IF NOT EXISTS draft_id uuid;
COMMENT ON COLUMN public.mkt_projects.draft_id IS 'What it was made from in New Task (2026-12-27): its draft, gone with it, or an id of that window''s own. One of them makes one task.';
CREATE UNIQUE INDEX IF NOT EXISTS mkt_projects_draft ON public.mkt_projects (created_by, draft_id) WHERE draft_id IS NOT NULL;

-- A rule from the day it is made on. New Task may have stood open past midnight, or gone on from a draft of last month: the day
-- the rule is reckoned from — the one it is first due; in a rule of the older kind the one it starts —, not given or gone by, is
-- the next its repeat says, in the weeks it always counted. One that is not whole is left as it is: mkt_task_create says what is
-- wrong with it.
CREATE OR REPLACE FUNCTION public.mkt_recur_on(p_rule jsonb, p_today date)
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
DECLARE
  v_by   text := CASE WHEN coalesce(p_rule ->> 'first', '') <> '' THEN 'first' ELSE 'start' END;
  v_rule jsonb;
BEGIN
  IF jsonb_typeof(p_rule) IS DISTINCT FROM 'object' OR coalesce(p_rule ->> 'freq', '') NOT IN ('daily', 'weekly', 'monthly')
     OR coalesce(p_rule ->> 'start', '') !~ '^(\d{4}-\d{2}-\d{2})?$' OR coalesce(p_rule ->> 'first', '') !~ '^(\d{4}-\d{2}-\d{2})?$'
     OR coalesce(p_rule ->> 'every', '1') !~ '^[124]$'
     OR (p_rule ->> 'freq' = 'monthly' AND coalesce(p_rule ->> 'mday', '') !~ '^([1-9]|[12][0-9]|3[01]|last)$')
     OR (p_rule ->> 'freq' = 'weekly' AND NOT coalesce((SELECT bool_and(d ~ '^[1-7]$') FROM jsonb_array_elements_text(
           CASE WHEN jsonb_typeof(p_rule -> 'days') = 'array' THEN p_rule -> 'days' ELSE '[]'::jsonb END) d), false)) THEN
    RETURN p_rule;
  END IF;
  v_rule := p_rule || jsonb_build_object('start', coalesce(nullif(p_rule ->> 'start', '')::date, p_today));
  IF (v_rule ->> v_by)::date < p_today THEN
    v_rule := v_rule || jsonb_build_object(v_by, coalesce(
      (SELECT min(d) FROM unnest(public.mkt_recur_days((v_rule - 'first') || jsonb_build_object('start', v_rule ->> v_by, 'endMode', 'never'), p_today + 400, 999)) d
        WHERE d >= p_today), p_today));
  END IF;
  RETURN v_rule || jsonb_build_object('start', greatest((v_rule ->> 'start')::date, p_today));
END
$fn$;

-- New Task's one write: the task made as mkt_task_create makes it — or mkt_task_from_template, for a saved workflow's version —
-- and, a one-time task, dated back from the day it is due. One whose minutes wait for the PIC has no dates yet: it is dated the
-- day its work starts, as before. p_draft is what it is made from: one of them makes one task, however often it is asked for.
CREATE OR REPLACE FUNCTION public.mkt_task_make(
  p_subsidiary uuid, p_kind text, p_title text, p_q_type text, p_brief text, p_stages jsonb, p_recur jsonb DEFAULT NULL,
  p_source uuid DEFAULT NULL, p_minutes jsonb DEFAULT NULL, p_pic jsonb DEFAULT NULL,
  p_workflow uuid DEFAULT NULL, p_version integer DEFAULT NULL, p_due date DEFAULT NULL, p_draft uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  v_recur jsonb := p_recur;
  v_made  jsonb;
  v_id    uuid;
  v_track text;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.create'], 'Starting a task is not open to your account.');
  IF p_draft IS NOT NULL THEN
    -- One at a time: whoever asks second waits, and finds it made.
    PERFORM pg_advisory_xact_lock(hashtext('mkt_task_make:' || p_draft::text));
    SELECT p.id, p.track_id INTO v_id, v_track FROM public.mkt_projects p
     WHERE p.created_by = auth.uid() AND p.draft_id = p_draft AND p.deleted_at IS NULL;
    IF FOUND THEN
      RETURN jsonb_build_object('id', v_id, 'track', v_track, 'again', true,
        'open', coalesce((SELECT r.id FROM public.mkt_projects r WHERE r.series_id = v_id AND r.run_no = 1), v_id));
    END IF;
    -- One made from it and deleted since is no answer: it may be made again.
    UPDATE public.mkt_projects SET draft_id = NULL WHERE created_by = auth.uid() AND draft_id = p_draft;
  END IF;
  IF p_due IS NOT NULL THEN
    IF p_kind IS DISTINCT FROM 'quick' THEN
      RAISE EXCEPTION 'A recurring task is due as its repeat says.' USING ERRCODE = '22023';
    END IF;
    IF p_due < v_today OR p_due > v_today + 1100 THEN
      RAISE EXCEPTION 'Pick the day it is due — today or later.' USING ERRCODE = '22023';
    END IF;
  END IF;
  IF p_kind = 'recurring' THEN
    v_recur := public.mkt_recur_on(p_recur, v_today);
  END IF;
  v_made := CASE WHEN p_workflow IS NULL
                 THEN public.mkt_task_create(p_subsidiary, p_kind, p_title, p_q_type, p_brief, p_stages, v_recur, p_source, p_minutes, p_pic)
                 ELSE public.mkt_task_from_template(p_workflow, p_version, p_subsidiary, p_kind, p_title, p_q_type, p_brief, p_stages, v_recur,
                                                    p_source, p_minutes, p_pic) END;
  v_id := (v_made ->> 'id')::uuid;
  IF p_due IS NOT NULL AND EXISTS (SELECT 1 FROM public.mkt_projects p WHERE p.id = v_id AND p.status = 'active') THEN
    PERFORM public.mkt_date_back(v_id, p_due, v_today);
    UPDATE public.mkt_projects SET due_on = p_due WHERE id = v_id;
  END IF;
  IF p_draft IS NOT NULL THEN
    UPDATE public.mkt_projects SET draft_id = p_draft WHERE id = v_id;
    DELETE FROM public.mkt_new_drafts WHERE id = p_draft AND user_id = auth.uid();
  END IF;
  RETURN v_made;
END
$fn$;

-- ── 2. A recurring task repeats on the day it is first due ──────────────────────────────────────────────────────────

-- Every month on any day of the month; a month too short for it has its last day.
SELECT pg_temp.swap_check('public.mkt_recur_days(jsonb, date, integer)',
$q$ELSE extract(day FROM v_day)::integer = v_mday::integer END$q$,
$q$ELSE extract(day FROM v_day)::integer = least(v_mday::integer, extract(day FROM (date_trunc('month', v_day::timestamp) + interval '1 month' - interval '1 day'))::integer) END$q$);

-- A rule that knows its first due day: the days it repeats on are those its work is due, reckoned as the days a run opens on
-- always were; each run opens as many working days before as its stages take — never before the day the task was made.
SELECT pg_temp.swap_check('public.mkt_recur_days(jsonb, date, integer)',
$q$IF v_start IS NULL THEN
    RETURN v_out;
  END IF;$q$,
$q$IF v_start IS NULL THEN
    RETURN v_out;
  END IF;
  IF p_rule ? 'first' THEN
    RETURN ARRAY(SELECT x.opens
                   FROM (SELECT u.n, greatest(public.mkt_shift_work_days(u.d, -coalesce((p_rule ->> 'lead')::integer, 0)), v_start) AS opens
                           FROM unnest(public.mkt_recur_days((p_rule - 'first') || jsonb_build_object('start', p_rule ->> 'first'),
                                                             p_until + 7 + 2 * coalesce((p_rule ->> 'lead')::integer, 0), p_cap)) WITH ORDINALITY AS u(d, n)) x
                  WHERE x.opens <= p_until
                  ORDER BY x.n);
  END IF;$q$);

-- The day a run of such a rule is due.
CREATE OR REPLACE FUNCTION public.mkt_run_due(p_rule jsonb, p_run integer)
RETURNS date
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
BEGIN
  RETURN (public.mkt_recur_days((p_rule - 'first') || jsonb_build_object('start', p_rule ->> 'first'),
                                (p_rule ->> 'first')::date + 31 * p_run + 31, p_run))[p_run];
END
$fn$;

SELECT pg_temp.swap_check('public.mkt_run_make(uuid, integer, date)',
$q$SELECT max(s.due_on) INTO v_due FROM public.mkt_stages s WHERE s.project_id = v_id;$q$,
$q$-- Its rule says when it is due (2026-12-27): its stages counted back from that day.
  IF v_s.recur -> 'rule' ? 'first' THEN
    PERFORM public.mkt_date_back(v_id, public.mkt_run_due(v_s.recur -> 'rule', p_run), p_day);
  END IF;
  SELECT max(s.due_on) INTO v_due FROM public.mkt_stages s WHERE s.project_id = v_id;$q$);

SELECT pg_temp.swap_check(
  'public.mkt_task_create(uuid, text, text, text, text, jsonb, jsonb, uuid, jsonb, jsonb)',
$q$IF coalesce(p_recur ->> 'mday', '') NOT IN ('1', '15', 'last') THEN
        RAISE EXCEPTION 'The 1st, the 15th or the last day of the month.' USING ERRCODE = '22023';$q$,
$q$IF coalesce(p_recur ->> 'mday', '') !~ '^([1-9]|[12][0-9]|3[01]|last)$' THEN
        RAISE EXCEPTION 'Pick the day of the month.' USING ERRCODE = '22023';$q$);

SELECT pg_temp.swap_check(
  'public.mkt_task_create(uuid, text, text, text, text, jsonb, jsonb, uuid, jsonb, jsonb)',
$q$v_days := public.mkt_recur_days(v_rule, v_today + 400, 999);$q$,
$q$-- On the day it is first due (2026-12-27): its days are those its work is due, and a run opens its stages' working days before.
    IF coalesce(p_recur ->> 'first', '') <> '' THEN
      IF p_recur ->> 'first' !~ '^\d{4}-\d{2}-\d{2}$' OR (p_recur ->> 'first')::date < v_today THEN
        RAISE EXCEPTION 'Pick the day it is first due — today or later.' USING ERRCODE = '22023';
      END IF;
      v_rule := v_rule || jsonb_build_object('first', (p_recur ->> 'first')::date,
                  'lead', (SELECT sum((x ->> 'sla')::integer) FROM jsonb_array_elements(v_clean) x));
    END IF;
    v_days := public.mkt_recur_days(v_rule, v_today + 400, 999);$q$);

-- ── 3. One name, an icon, a draft until Save ────────────────────────────────────────────────────────────────────────

ALTER TABLE public.mkt_workflows ADD COLUMN IF NOT EXISTS icon text CHECK (icon ~ '^[a-z]{2,16}$');
ALTER TABLE public.mkt_workflow_versions ADD COLUMN IF NOT EXISTS icon text CHECK (icon ~ '^[a-z]{2,16}$');
ALTER TABLE public.mkt_workflow_versions ADD COLUMN IF NOT EXISTS name text CHECK (length(name) BETWEEN 1 AND 124);
COMMENT ON COLUMN public.mkt_workflows.icon IS 'Its sign, by name (2026-12-27); none: its name tells.';
COMMENT ON COLUMN public.mkt_workflow_versions.name IS 'What it was called when this version was saved (2026-12-27).';
ALTER TABLE public.mkt_workflows ADD COLUMN IF NOT EXISTS last_save jsonb;
COMMENT ON COLUMN public.mkt_workflows.last_save IS 'The Builder''s last save of it (2026-12-27): {key — that save''s own, rev — the draft count it left}. The same save asked again is answered, not done again.';

-- What a workflow is called: its category, and its template's name after it unless that says nothing.
CREATE OR REPLACE FUNCTION public.mkt_flow_called(p_action text, p_tname text)
RETURNS text
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
BEGIN
  RETURN CASE WHEN lower(p_tname) = 'standard' THEN p_action ELSE p_action || ' · ' || p_tname END;
END
$fn$;

-- What was saved before tonight was called, and signed, as it is now: a draft renamed since is no new name until it is saved.
UPDATE public.mkt_workflow_versions v
   SET name = left(public.mkt_flow_called(w.action, w.tname), 124), icon = w.icon
  FROM public.mkt_workflows w
 WHERE w.id = v.workflow_id AND v.name IS NULL;

-- A name nobody else has: the second of two gets a number. What it is saved as counts, and what it is called in its draft.
CREATE OR REPLACE FUNCTION public.mkt_flow_free(p_name text, p_id uuid)
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_name text := left(coalesce(nullif(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), ''), 'New workflow'), 60);
  v_as   text := btrim(v_name);
  n      integer := 1;
BEGIN
  WHILE EXISTS (SELECT 1 FROM public.mkt_workflows w
                  LEFT JOIN public.mkt_workflow_versions v ON v.workflow_id = w.id AND v.version = w.version
                 WHERE w.id IS DISTINCT FROM p_id
                   AND lower(v_as) IN (lower(public.mkt_flow_called(w.action, w.tname)), lower(v.name))) LOOP
    n := n + 1;
    v_as := btrim(left(v_name, 56)) || ' ' || n;
  END LOOP;
  RETURN v_as;
END
$fn$;

-- A workflow saved: made (p_rev null; p_id, where given, is the id its browser calls it by), or what changed of its draft — name,
-- icon, stages, canvas and whatever else mkt_workflow_save takes — on the draft count it was read at; and with p_publish,
-- published in the same step: what New Task offers from then on. Nothing sent and nothing to publish: nothing happens. p_key is
-- this save's own: asked again with it, since no answer came back, it is answered as it was and done once — unless somebody
-- has changed the workflow since.
CREATE OR REPLACE FUNCTION public.mkt_flow_save(p_id uuid, p_rev integer, p_patch jsonb, p_publish boolean DEFAULT false, p_key uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_patch jsonb := coalesce(p_patch, '{}'::jsonb);
  v_w     public.mkt_workflows;
  v_cat   public.mkt_workflow_categories;
  v_name  text;
  v_icon  text;
  v_was   uuid;
  v_alone boolean;
  v_new   boolean := p_rev IS NULL;
  v_id    uuid;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'The Workflow Builder is the manager''s.');
  IF jsonb_typeof(v_patch) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Nothing to save.' USING ERRCODE = '22023';
  END IF;
  -- One name at a time: two people naming the same thing at once get two names.
  PERFORM pg_advisory_xact_lock(hashtext('mkt_workflows:name'));
  IF p_id IS NOT NULL THEN
    SELECT * INTO v_w FROM public.mkt_workflows WHERE id = p_id FOR UPDATE;
    IF FOUND THEN
      IF v_w.last_save ->> 'key' = p_key::text AND (v_w.last_save ->> 'rev')::integer = v_w.draft_rev THEN
        RETURN jsonb_build_object('id', v_w.id, 'rev', v_w.draft_rev, 'version', v_w.version, 'name', public.mkt_flow_called(v_w.action, v_w.tname));
      END IF;
      IF p_rev IS DISTINCT FROM v_w.draft_rev THEN
        RAISE EXCEPTION '% changed this workflow since you opened it — reload to see it.',
          coalesce((SELECT u.name FROM public.users u WHERE u.id = v_w.updated_by), 'Somebody') USING ERRCODE = 'PT409';
      END IF;
    ELSIF NOT v_new THEN
      RAISE EXCEPTION 'That workflow is not there any more.' USING ERRCODE = 'P0002';
    END IF;
  ELSIF NOT v_new THEN
    RAISE EXCEPTION 'That workflow is not there any more.' USING ERRCODE = 'P0002';
  END IF;
  v_icon := nullif(v_patch ->> 'icon', '');
  IF v_icon !~ '^[a-z]{2,16}$' THEN
    RAISE EXCEPTION 'Not an icon.' USING ERRCODE = '22023';
  END IF;

  IF v_new OR (v_patch ? 'name' AND btrim(coalesce(v_patch ->> 'name', '')) IS DISTINCT FROM public.mkt_flow_called(v_w.action, v_w.tname)) THEN
    -- Its name is its category's: that one renamed while it is this workflow's alone, else one of its own — or the one it is in
    -- with others, called by that one's name.
    v_name := public.mkt_flow_free(v_patch ->> 'name', p_id);
    v_was := v_w.category_id;
    v_alone := v_was IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.mkt_workflows w WHERE w.category_id = v_was AND w.id <> p_id);
    SELECT * INTO v_cat FROM public.mkt_workflow_categories c WHERE lower(c.name) = lower(v_name) AND NOT (v_alone AND c.id = v_was);
    IF NOT FOUND THEN
      IF v_alone THEN
        UPDATE public.mkt_workflow_categories SET name = v_name, updated_by = auth.uid(), updated_at = now() WHERE id = v_was
        RETURNING * INTO v_cat;
      ELSE
        INSERT INTO public.mkt_workflow_categories (name, emoji, sort, created_by, updated_by)
        VALUES (v_name, coalesce(v_w.emoji, '✨'), coalesce((SELECT max(sort) FROM public.mkt_workflow_categories), 0) + 1, auth.uid(), auth.uid())
        RETURNING * INTO v_cat;
      END IF;
    END IF;
    v_patch := v_patch || jsonb_build_object('category', v_cat.id, 'tname', 'Standard');
  END IF;
  v_patch := v_patch - 'name' - 'icon' - 'action' - 'emoji';

  IF v_new OR v_patch <> '{}'::jsonb OR (v_icon IS NOT NULL AND v_icon IS DISTINCT FROM v_w.icon) THEN
    v_id := (public.mkt_workflow_save(CASE WHEN NOT v_new THEN p_id END, p_rev, v_patch) ->> 'id')::uuid;
    UPDATE public.mkt_workflows SET icon = coalesce(v_icon, icon), id = coalesce(p_id, id) WHERE id = v_id RETURNING * INTO v_w;
    -- A category left with nothing in it said only what this workflow was called.
    IF v_was IS NOT NULL AND v_was <> v_w.category_id THEN
      DELETE FROM public.mkt_workflow_categories c
       WHERE c.id = v_was AND NOT EXISTS (SELECT 1 FROM public.mkt_workflows w WHERE w.category_id = c.id);
    END IF;
  END IF;

  IF coalesce(p_publish, false) AND v_w.published_rev IS DISTINCT FROM v_w.draft_rev THEN
    PERFORM public.mkt_workflow_publish(v_w.id, v_w.draft_rev);
    SELECT * INTO v_w FROM public.mkt_workflows WHERE id = v_w.id;
  END IF;
  IF p_key IS NOT NULL THEN
    UPDATE public.mkt_workflows SET last_save = jsonb_build_object('key', p_key, 'rev', draft_rev) WHERE id = v_w.id;
  END IF;
  RETURN jsonb_build_object('id', v_w.id, 'rev', v_w.draft_rev, 'version', v_w.version, 'name', public.mkt_flow_called(v_w.action, v_w.tname));
END
$fn$;

-- A copy of one as its draft stands, with everything the Builder does not show — the lock, the promise, overdue, finish, handoffs
-- (mkt_workflow_clone) —, a draft under the id its browser calls it by (p_new; asked twice, one copy). It is called "… copy": a
-- name of its own; one template of a category's several stays beside the others.
CREATE OR REPLACE FUNCTION public.mkt_flow_copy(p_id uuid, p_new uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_w  public.mkt_workflows;
  v_id uuid;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'The Workflow Builder is the manager''s.');
  IF p_new IS NULL THEN
    RAISE EXCEPTION 'Nothing to copy it to.' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('mkt_workflows:name'));
  IF NOT EXISTS (SELECT 1 FROM public.mkt_workflows WHERE id = p_new) THEN
    SELECT * INTO v_w FROM public.mkt_workflows WHERE id = p_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'That workflow is not there any more.' USING ERRCODE = 'P0002';
    END IF;
    v_id := (public.mkt_workflow_clone(p_id) ->> 'id')::uuid;
    UPDATE public.mkt_workflows SET id = p_new, icon = v_w.icon WHERE id = v_id;
    IF lower(v_w.tname) = 'standard' THEN
      PERFORM public.mkt_flow_save(p_new, 1, jsonb_build_object('name', left(v_w.action, 55) || ' copy'));
    END IF;
  END IF;
  SELECT * INTO v_w FROM public.mkt_workflows WHERE id = p_new;
  RETURN jsonb_build_object('id', v_w.id, 'rev', v_w.draft_rev, 'version', v_w.version, 'name', public.mkt_flow_called(v_w.action, v_w.tname));
END
$fn$;

-- What was changed since it was last saved, taken back: the draft is that version again, its name and its icon too.
CREATE OR REPLACE FUNCTION public.mkt_flow_undo(p_id uuid, p_rev integer)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_w public.mkt_workflows;
  v_v public.mkt_workflow_versions;
  v_r jsonb;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'The Workflow Builder is the manager''s.');
  SELECT * INTO v_w FROM public.mkt_workflows WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That workflow is not there any more.' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO v_v FROM public.mkt_workflow_versions WHERE workflow_id = p_id AND version = v_w.version;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'It was never saved.' USING ERRCODE = '22023';
  END IF;
  v_r := public.mkt_flow_save(p_id, p_rev, jsonb_build_object('stages', v_v.stages, 'canvas', v_v.canvas, 'locked', v_v.locked, 'promise', v_v.promise,
                                                              'overdue', v_v.overdue, 'finish', v_v.finish)
             || CASE WHEN v_v.name IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('name', v_v.name) END);
  -- Its sign as it was saved: none, too.
  UPDATE public.mkt_workflows SET published_rev = draft_rev, icon = v_v.icon WHERE id = p_id;
  RETURN v_r;
END
$fn$;

SELECT pg_temp.swap_check('public.mkt_workflow_publish(uuid, integer)',
$q$INSERT INTO public.mkt_workflow_versions (workflow_id, version, stages, canvas, locked, promise, overdue, finish, published_by)
  VALUES (v_w.id, v_w.version + 1, v_stages, v_canvas, v_w.locked, v_w.promise, public.mkt_wf_overdue(v_w.overdue), v_w.finish, auth.uid());$q$,
$q$INSERT INTO public.mkt_workflow_versions (workflow_id, version, stages, canvas, locked, promise, overdue, finish, published_by, name, icon)
  VALUES (v_w.id, v_w.version + 1, v_stages, v_canvas, v_w.locked, v_w.promise, public.mkt_wf_overdue(v_w.overdue), v_w.finish, auth.uid(),
          public.mkt_flow_called(v_w.action, v_w.tname), v_w.icon);$q$);

-- Somebody replaced in it: a new version of what was saved, whole — its overdue rule and its finish were left behind.
SELECT pg_temp.swap_check('public.mkt_replace_person(uuid, uuid, text[], text)',
$q$INSERT INTO public.mkt_workflow_versions (workflow_id, version, stages, canvas, locked, promise, published_by)
          VALUES (v_w.id, v_w.version + 1, v_stages, v_v.canvas, v_v.locked, v_v.promise, auth.uid());$q$,
$q$INSERT INTO public.mkt_workflow_versions (workflow_id, version, stages, canvas, locked, promise, overdue, finish, name, icon, published_by)
          VALUES (v_w.id, v_w.version + 1, v_stages, v_v.canvas, v_v.locked, v_v.promise, v_v.overdue, v_v.finish, v_v.name, v_v.icon, auth.uid());$q$);

SELECT pg_temp.swap_check('public.mkt_workflows()',
$q$'emoji', w.emoji, 'note', w.note, 'promise', w.promise,$q$,
$q$'emoji', w.emoji, 'icon', w.icon, 'pubName', v.name, 'pubIcon', v.icon, 'note', w.note, 'promise', w.promise,$q$);

SELECT pg_temp.swap_check('public.mkt_workflow_picker()',
$q$'note', w.note, 'version', v.version,$q$,
$q$'note', w.note, 'called', coalesce(v.name, public.mkt_flow_called(w.action, w.tname)), 'icon', v.icon, 'version', v.version,$q$);

-- A task says which workflow it was made from by the name that version was saved with.
SELECT pg_temp.swap_check(
  'public.mkt_task_from_template(uuid, integer, uuid, text, text, text, text, jsonb, jsonb, uuid, jsonb, jsonb)',
$q$workflow_name = left(v_w.action || ' · ' || v_w.tname, 120),$q$,
$q$workflow_name = left(coalesce(v_v.name, v_w.action || ' · ' || v_w.tname), 120),$q$);

-- ── 4. A stage may name its person ──────────────────────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_workflow_check(jsonb, boolean, boolean)',
$q$IF p_publish AND v_mode = 'assign' THEN
      v_cands := '[]'::jsonb;
    END IF;$q$,
$q$-- One person on a stage that is nobody's handoff is whoever does it (2026-12-27); a handoff the lock took away keeps nobody.
    IF p_publish AND v_mode = 'assign' AND (coalesce(v_st -> 'who' ->> 'mode', '') = 'prev' OR jsonb_array_length(v_cands) <> 1) THEN
      v_cands := '[]'::jsonb;
    END IF;$q$);

-- ── 5. Nine kinds ───────────────────────────────────────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_field_extras(jsonb, text, text, boolean, text, boolean)',
$q$IF p_type = 'Date' AND jsonb_typeof(p_f -> 'cal') = 'object' THEN$q$,
$q$IF (p_type = 'Text' AND p_f ->> 'ask' IN ('text', 'link', 'place')) OR (p_type = 'File' AND p_f ->> 'ask' IN ('file', 'photo', 'video')) THEN
    v_out := v_out || jsonb_build_object('ask', p_f ->> 'ask');
  END IF;
  IF p_type = 'Date' AND jsonb_typeof(p_f -> 'cal') = 'object' THEN$q$);

-- ── 6. What New Task needs, in one read ─────────────────────────────────────────────────────────────────────────────

-- The day, the companies with their PICs, Marketing's team with how much each has in hand (lib/marketing/work-list.ts ›
-- mktMates: the stages and sub-tasks out with them, none that waits for a yes), the workflows saved, one's own drafts, and what
-- it is opened with (p_links: from, campaign, minutes, sold): the task it is opened from — never a recurring task's pattern: its
-- runs are the work —, and the name of what it is made for (about: a campaign, mig 20261227050000; minutes come with theirs).
CREATE OR REPLACE FUNCTION public.mkt_new_task(p_links jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  v_from  text := btrim(coalesce(p_links ->> 'from', ''));
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.create'], 'Starting a task is not open to your account.');
  RETURN jsonb_build_object(
    'today', v_today,
    'me', public.mkt_me_staff(),
    'team', coalesce((
      WITH live AS (
        SELECT p.id, p.cur FROM public.mkt_projects p
         WHERE p.status = 'active' AND p.deleted_at IS NULL AND NOT (p.kind = 'recurring' AND p.series_id IS NULL)
           AND NOT ((p.series_id IS NOT NULL OR p.parent_id IS NOT NULL) AND p.starts_on > v_today)
      ), hand AS (
        SELECT s.owner_staff AS who FROM live l JOIN public.mkt_stages s ON s.project_id = l.id AND s.idx = l.cur
         WHERE s.status IN ('todo', 'accepted', 'changes')
        UNION ALL
        SELECT t.assignee FROM live l JOIN public.mkt_subtasks t ON t.project_id = l.id WHERE t.status IN ('todo', 'working', 'revising')
      )
      SELECT jsonb_agg(jsonb_build_object('id', r.staff_id, 'first', r.first_name, 'full', r.full_name, 'title', r.title,
                                          'login', r.user_id IS NOT NULL, 'load', (SELECT count(*) FROM hand h WHERE h.who = r.staff_id))
                       ORDER BY r.first_name, r.staff_id)
        FROM public.mkt_roster() r), '[]'::jsonb),
    'subs', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', x.id, 'code', x.code, 'name', x.name, 'pic', x.pic_name, 'whatsapp', x.pic_whatsapp,
                                          'pic2', x.pic2_name, 'whatsapp2', x.pic2_whatsapp) ORDER BY x.sort_order, x.name)
        FROM public.mkt_subsidiaries x WHERE x.active), '[]'::jsonb),
    'workflows', public.mkt_workflow_picker(),
    'drafts', public.mkt_new_drafts(),
    'from', (
      SELECT jsonb_build_object('id', p.id, 'track', p.track_id, 'title', p.title, 'sub', p.subsidiary_id)
        FROM public.mkt_projects p
       WHERE v_from <> '' AND (p.track_id = upper(v_from) OR p.id::text = lower(v_from))
         AND p.deleted_at IS NULL AND NOT (p.kind = 'recurring' AND p.series_id IS NULL)),
    'about', coalesce((
      SELECT jsonb_agg(jsonb_build_object('kind', 'campaign', 'name', c.name, 'sub', c.subsidiary_id))
        FROM public.mkt_campaigns c
       WHERE c.id::text = lower(btrim(p_links ->> 'campaign')) AND c.deleted_at IS NULL), '[]'::jsonb));
END
$fn$;

-- ── 7. The nine workflows of the handoff, as drafts ─────────────────────────────────────────────────────────────────

DO $do$
DECLARE
  -- [stage, working days, what it asks for [kind, label, columns, rows], who says yes ('assign': picked with the task; 'pic')]
  v_flows jsonb := $j$[
    {"name": "Reels video", "icon": "video", "stages": [
      ["Script", 2, [["text", "Hook"], ["table", "Shot list", ["Visual", "Voice", "Seconds"], ["Opening", "Middle", "Ending"]], ["file", "Script doc"]], ["assign"]],
      ["Shoot", 1, [["video", "Raw footage"]], []],
      ["Edit", 3, [["video", "Draft video"], ["tick", "Music licensed"], ["text", "Edit notes"]], ["assign"]],
      ["Caption", 1, [["text", "Caption"]], []],
      ["Post", 1, [["link", "Post link"]], []]]},
    {"name": "Design photo", "icon": "photo", "stages": [
      ["Design", 2, [["photo", "Artwork"]], ["assign"]],
      ["Caption & schedule", 1, [["text", "Caption"], ["date", "Post date"]], ["pic"]]]},
    {"name": "Media buying", "icon": "ads", "stages": [
      ["Ad copy", 2, [["text", "Ad copy"]], ["assign"]],
      ["Creative", 3, [["photo", "Creative"]], ["assign"]],
      ["Ads setup", 1, [["text", "Audience"], ["text", "Budget"]], ["assign", "assign"]],
      ["Monitor & report", 8, [["file", "Report"]], []]]},
    {"name": "Product photos", "icon": "camera", "stages": [
      ["Shoot", 2, [["photo", "Raw photos"]], []],
      ["Retouch", 2, [["photo", "Final photos"]], ["assign"]],
      ["Upload", 1, [["link", "Product page"]], []]]},
    {"name": "Fair booth", "icon": "store", "stages": [
      ["Brief", 2, [["text", "Booth size"], ["file", "Floor plan"]], []],
      ["Design", 3, [["photo", "Backdrop"]], ["assign"]],
      ["Print & install", 4, [["photo", "Photo on site"]], ["assign"]]]},
    {"name": "Banner", "icon": "flag", "stages": [
      ["Copy", 1, [["text", "Copy"]], []],
      ["Design", 2, [["photo", "Artwork"]], ["assign"]],
      ["Final check", 1, [["tick", "Size and price checked"]], []],
      ["Print & deliver", 2, [["photo", "Photo on site"]], []]]},
    {"name": "Weekly post", "icon": "repeat", "stages": [
      ["Numbers", 1, [["text", "Numbers"]], []],
      ["Design", 1, [["photo", "Artwork"]], ["assign"]],
      ["Post", 1, [["link", "Post link"]], []]]},
    {"name": "Landing page", "icon": "globe", "stages": [
      ["Wireframe", 2, [["file", "Wireframe"]], []],
      ["Design", 4, [["link", "Design link"]], ["assign"]],
      ["Handover", 1, [["link", "Live link"]], []]]},
    {"name": "Social media poster", "icon": "share", "stages": [
      ["Copy", 1, [["text", "Headline"], ["text", "Caption"]], []],
      ["Design", 2, [["photo", "Poster"]], ["assign"]],
      ["Post", 1, [["date", "Post date"], ["link", "Post link"]], []]]}
  ]$j$;
  v_kinds jsonb := '{"text": "Text", "link": "Text", "file": "File", "photo": "File", "video": "File", "tick": "Checkbox", "date": "Date", "table": "Table"}';
  v_flow   jsonb;
  v_stages jsonb;
  v_canvas jsonb;
  v_cat    uuid;
BEGIN
  FOR v_flow IN SELECT x FROM jsonb_array_elements(v_flows) WITH ORDINALITY AS u(x, n) ORDER BY n LOOP
    CONTINUE WHEN EXISTS (SELECT 1 FROM public.mkt_workflows w
                           WHERE lower(v_flow ->> 'name') IN (lower(w.action), lower(w.tname), lower(public.mkt_flow_called(w.action, w.tname))));
    -- Each stage keyed for good; each with a section of its own, holding what it asks for.
    v_stages := public.mkt_workflow_check((
      SELECT jsonb_agg(jsonb_build_object('sid', 's' || left(md5((v_flow ->> 'name') || s.n), 12), 'name', s.x ->> 0, 'dept', '',
               'who', '{"mode": "assign", "cands": []}'::jsonb, 'sla', s.x -> 1, 'split', false, 'back', NULL, 'picText', '',
               'appr', (SELECT coalesce(jsonb_agg(jsonb_build_object('ids', jsonb_build_array(a), 'rule', 'any')), '[]'::jsonb)
                          FROM jsonb_array_elements_text(s.x -> 3) a)) ORDER BY s.n)
        FROM jsonb_array_elements(v_flow -> 'stages') WITH ORDINALITY AS s(x, n)), false, false);
    v_canvas := public.mkt_canvas_check(jsonb_build_object('req', '{"pic": true}'::jsonb, 'sections', (
      SELECT jsonb_agg(jsonb_build_object('id', 'x' || left(md5((v_flow ->> 'name') || s.n), 12), 'emoji', '🎯', 'title', s.x ->> 0,
               'stage', v_stages -> (s.n - 1)::integer ->> 'sid', 'locked', false, 'req', true, 'pic', true,
               'fields', (SELECT jsonb_agg(jsonb_build_object('label', f.x ->> 1, 'type', v_kinds ->> (f.x ->> 0), 'req', true, 'pic', true,
                                    'stage', v_stages -> (s.n - 1)::integer ->> 'sid')
                                  || CASE WHEN v_kinds ->> (f.x ->> 0) IN ('Text', 'File') THEN jsonb_build_object('ask', f.x ->> 0) ELSE '{}'::jsonb END
                                  -- A table's rows are named in its first column, and every cell beside them is asked for.
                                  || CASE WHEN f.x ->> 0 = 'table' THEN jsonb_build_object(
                                       'cols', '[{"name": "Part", "type": "Text"}]'::jsonb || (
                                                 SELECT jsonb_agg(jsonb_build_object('name', c, 'type', 'Text', 'req', true, 'pic', true, 'stage', v_stages -> (s.n - 1)::integer ->> 'sid') ORDER BY o)
                                                   FROM jsonb_array_elements_text(f.x -> 2) WITH ORDINALITY AS t(c, o)),
                                       'rows', (SELECT jsonb_agg(jsonb_build_array(r) || (SELECT jsonb_agg(''::text) FROM jsonb_array_elements(f.x -> 2)) ORDER BY o)
                                                  FROM jsonb_array_elements_text(f.x -> 3) WITH ORDINALITY AS t(r, o))) ELSE '{}'::jsonb END
                                  ORDER BY f.n)
                            FROM jsonb_array_elements(s.x -> 2) WITH ORDINALITY AS f(x, n))) ORDER BY s.n)
        FROM jsonb_array_elements(v_flow -> 'stages') WITH ORDINALITY AS s(x, n))),
      ARRAY(SELECT x ->> 'sid' FROM jsonb_array_elements(v_stages) x), false);
    SELECT id INTO v_cat FROM public.mkt_workflow_categories WHERE lower(name) = lower(v_flow ->> 'name');
    IF NOT FOUND THEN
      INSERT INTO public.mkt_workflow_categories (name, sort)
      VALUES (v_flow ->> 'name', coalesce((SELECT max(sort) FROM public.mkt_workflow_categories), 0) + 1)
      RETURNING id INTO v_cat;
    END IF;
    INSERT INTO public.mkt_workflows (category_id, action, tname, icon, draft, canvas, overdue, finish)
    VALUES (v_cat, v_flow ->> 'name', 'Standard', v_flow ->> 'icon', v_stages, v_canvas, public.mkt_wf_overdue(NULL),
            public.mkt_wf_finish(NULL, v_flow ->> 'name', NULL));
  END LOOP;
END
$do$;

-- ── Who may call what ───────────────────────────────────────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.mkt_date_back(uuid, date, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_run_due(jsonb, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_recur_on(jsonb, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_flow_called(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_flow_free(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_date_back(uuid, date, date) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_run_due(jsonb, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_recur_on(jsonb, date) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_flow_called(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_flow_free(text, uuid) TO service_role;

REVOKE ALL ON FUNCTION public.mkt_task_make(uuid, text, text, text, text, jsonb, jsonb, uuid, jsonb, jsonb, uuid, integer, date, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_new_task(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_flow_save(uuid, integer, jsonb, boolean, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_flow_copy(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_flow_undo(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_task_make(uuid, text, text, text, text, jsonb, jsonb, uuid, jsonb, jsonb, uuid, integer, date, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_new_task(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_flow_save(uuid, integer, jsonb, boolean, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_flow_copy(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_flow_undo(uuid, integer) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
