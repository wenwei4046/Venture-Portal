-- 20261227010000_marketing_accept_start.sql
-- 2026-12-26 — Marketing View v2, the Work List and the Task page (docs/design_handoff_marketing_view_v2/notes/05, 06, 19).
--
--   1. ACCEPT, THEN START. Loo, 26 Dec 2026: "我 accept 了那个 task 过后，我可以选择是要 start … 我 start 了，其实它就变成
--      on the way". This takes back *No Accept* (13 Nov 2026, 20261113210000):
--        todo                          Assigned    with somebody who has not accepted it
--        accepted, started_at empty    Pending     accepted, not begun
--        accepted, started_at          On the way  begun
--      The status list stays. New: mkt_stages.started_at and mkt_stage_start, which sets it (and accepts a stage not
--      accepted yet). The next stage of the same person begins at once, another person's is Assigned; whoever makes a task
--      for themselves has accepted it. Stages open on the day of this migration count as begun.
--   2. A PART FOR SOMEBODY ELSE. A sub-task has its own ID (<the task's>-S1), is accepted and started as a stage is, may be
--      for one field of its stage — it then asks for that same thing, what was typed goes along, and its answer comes back
--      into the field once whoever gave it says yes — and keeps what its person fills in until it is sent.
--   3. MINUTES HAVE AN ID: MIN-2612-005 (mkt_minutes.code), as the tasks have theirs.
--   4. EVERYTHING ASKED FOR IS FILLED IN before a stage is handed on: No is an answer to a Yes / No, and a quick task's
--      table is asked for as its other fields are.
--
-- Every function that was there starts from PRODUCTION's body (read 2026-12-26, md5(prosrc)):
--   one statement swapped (pg_temp.swap_check — production's own statement, whitespace-blind, exactly once):
--     mkt_advance            9b338cd4c496adb16122aab0caee9d54
--     mkt_deliverable_plan   752c25aca61dc02cdbd0574235e4d536
--     mkt_stage_reassign     437cb947cbc60fa9a1d7ba7817fc6c12
--     mkt_stage_missing      b3c150f7b64a42b613a296cbfc246b76
--     mkt_board_rows         c3ec2d03e41811759138f5b56ddc824b
--     mkt_project_rows       635315da5154fcdfd2a2edf4ef564e13
--     mkt_minutes_list       6dd3ac72ef8710ca9add5fe495826d32
--     mkt_shell              1f3a6e70be2a43f5f55159e82f1781e1
--     mkt_lib_unfiled        e2733c0d6d14c17880f0a21b4d419d57
--     mkt_pic_may_read       db7da5fe8879c8787e806d415236cc86
--     mkt_replace_person     ba42f8cade37d5e222809f81aef82dd5
--   written whole, from the copy production runs:
--     mkt_stages_engine_v2   68de302339de790b4c6a3e0072cc3616
--     mkt_stage_save         29cf53201ed1ecaedd931cbab4e8b42f  (its keeping of the work moved, unchanged, to mkt_work_keep;
--                            what was typed on a stage that is over is refused)
--     mkt_subtask_add        2e7caff1c599c749c4d4d1c23e8f6934
--     mkt_subtask_deliver    92bf9c1dafc1b389b8cfb0e4d18af2ec
--     mkt_subtask_review     8a363f17b9c18bacea6d5748c2a33106
--     mkt_subtask_remove     2e9503828d9cd279576337370a1887c1
--   mkt_stage_accept, mkt_task_create, mkt_run_make, mkt_task_begin, mkt_product_run_next and mkt_replace_person open a
--   stage `todo` already; it stands again now that the trigger leaves it.
-- Safe to run twice. PGlite: tests/member-sql/validate-marketing-accept-start.mjs.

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

-- ── 1. Accept, then start ───────────────────────────────────────────────────────────────────────────────────────────

-- The column, and — once, as it comes — the stages open that day: begun when they were accepted.
DO $do$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'mkt_stages' AND column_name = 'started_at') THEN
    ALTER TABLE public.mkt_stages ADD COLUMN started_at timestamptz;
    UPDATE public.mkt_stages
       SET started_at = coalesce(accepted_at, entered_at, submitted_at, done_at, now())
     WHERE status IN ('accepted', 'review', 'changes', 'done');
  END IF;
END
$do$;
COMMENT ON COLUMN public.mkt_stages.started_at IS 'When its person began it: accepted and empty = Pending (2026-12-26).';

CREATE OR REPLACE FUNCTION public.mkt_stages_engine_v2()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $fn$
BEGIN
  -- A stage opened `todo` waits to be accepted (Loo, 26 Dec 2026 — it was accepted here by itself since 13 Nov). Begun is
  -- what somebody works on, sent, was sent back or finished; a stage not come yet, or still to be accepted, is not.
  IF NEW.status IN ('planned', 'todo') THEN
    NEW.accepted_at := NULL;
    NEW.started_at := NULL;
  ELSIF NEW.status IN ('review', 'changes', 'done') THEN
    NEW.started_at := coalesce(NEW.started_at, now());
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.work IS DISTINCT FROM OLD.work THEN
      NEW.started_at := coalesce(NEW.started_at, now());
    END IF;
  END IF;
  NEW.dept := public.mkt_dept_key(NEW.dept);
  RETURN NEW;
END
$fn$;

-- Start: the stage now, by its person — one not accepted yet is accepted with it. Begun already: nothing happens.
CREATE OR REPLACE FUNCTION public.mkt_stage_start(p_project uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_me uuid := public.mkt_me_staff();
  v_p  public.mkt_projects;
  v_s  public.mkt_stages;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Working on a stage is not open to your account.');
  v_p := public.mkt_open_project(p_project);
  SELECT * INTO v_s FROM public.mkt_stages WHERE project_id = v_p.id AND idx = v_p.cur FOR UPDATE;
  IF v_me IS NULL OR v_s.owner_staff IS DISTINCT FROM v_me THEN
    RAISE EXCEPTION 'This stage is not yours.' USING ERRCODE = '42501';
  END IF;
  IF v_s.status NOT IN ('todo', 'accepted', 'changes') THEN
    RAISE EXCEPTION 'It is with its approver now.' USING ERRCODE = '22023';
  END IF;
  IF v_s.status = 'todo' THEN
    PERFORM public.mkt_log(v_p.id, 'accepted', v_s.idx, v_s.name);
  END IF;
  IF v_s.status = 'todo' OR (v_s.status = 'accepted' AND v_s.started_at IS NULL) THEN
    UPDATE public.mkt_stages
       SET status = 'accepted', accepted_at = coalesce(accepted_at, now()), started_at = now()
     WHERE project_id = v_p.id AND idx = v_s.idx;
    UPDATE public.mkt_projects SET updated_at = now() WHERE id = v_p.id;
    PERFORM public.mkt_log(v_p.id, 'started', v_s.idx, v_s.name);
  END IF;
  PERFORM public.mkt_top_up_due();
  RETURN jsonb_build_object('id', v_p.id, 'track', v_p.track_id);
END
$fn$;

-- The stage after one that is done: the same person goes straight on, somebody else is asked to accept it.
SELECT pg_temp.swap_check('public.mkt_advance(uuid)',
$q$  UPDATE public.mkt_stages
     SET status = 'accepted', entered_at = now(), accepted_at = now(), appr_idx = 0, appr_ok = '{}'::jsonb, pic_ok = NULL,
         changes = NULL, late_told_at = NULL
   WHERE project_id = v_p.id AND idx = v_next.idx;$q$,
$q$  -- The same person goes straight on; somebody else is asked to accept it first (26 Dec 2026).
  UPDATE public.mkt_stages
     SET status = CASE WHEN x.same THEN 'accepted' ELSE 'todo' END, entered_at = now(),
         accepted_at = CASE WHEN x.same THEN now() END, started_at = CASE WHEN x.same THEN now() END,
         appr_idx = 0, appr_ok = '{}'::jsonb, pic_ok = NULL, changes = NULL, late_told_at = NULL
    FROM (SELECT d.owner_staff = v_next.owner_staff AS same
            FROM public.mkt_stages d WHERE d.project_id = v_p.id AND d.idx = v_p.cur) x
   WHERE project_id = v_p.id AND idx = v_next.idx;$q$);

-- A deliverable planned: its first stage is its person's to accept — the planner's own is accepted.
SELECT pg_temp.swap_check('public.mkt_deliverable_plan(uuid,jsonb)',
$q$    UPDATE public.mkt_stages
       SET status = 'accepted', entered_at = v_at, accepted_at = v_at, appr_idx = 0, appr_ok = '{}'::jsonb, changes = NULL
     WHERE project_id = v_p.id AND idx = 0;$q$,
$q$    UPDATE public.mkt_stages
       SET status = CASE WHEN owner_staff = v_me THEN 'accepted' ELSE 'todo' END, entered_at = v_at,
           accepted_at = CASE WHEN owner_staff = v_me THEN v_at END, started_at = NULL, appr_idx = 0, appr_ok = '{}'::jsonb,
           changes = NULL
     WHERE project_id = v_p.id AND idx = 0;$q$);
SELECT pg_temp.swap_check('public.mkt_deliverable_plan(uuid,jsonb)',
$q$-- Stage 1 opens on the start day — its person's to work then (no Accept).$q$,
$q$-- Stage 1 opens on the start day — its person's to accept then (26 Dec 2026).$q$);
SELECT pg_temp.swap_check('public.mkt_deliverable_plan(uuid,jsonb)',
$q$        UPDATE public.mkt_stages SET status = 'accepted', entered_at = now(), accepted_at = now(), late_told_at = NULL
         WHERE project_id = v_p.id AND idx = i;$q$,
$q$        UPDATE public.mkt_stages
           SET status = CASE WHEN owner_staff = v_me THEN 'accepted' ELSE 'todo' END, entered_at = now(),
               accepted_at = CASE WHEN owner_staff = v_me THEN now() END, started_at = NULL, late_told_at = NULL
         WHERE project_id = v_p.id AND idx = i;$q$);

-- Passed on: the new person accepts it — whoever takes it for themselves has.
SELECT pg_temp.swap_check('public.mkt_stage_reassign(uuid,integer,uuid,text)',
$q$     SET owner_staff = p_staff,
         entered_at = CASE WHEN idx = v_p.cur AND status IN ('accepted', 'changes') THEN now() ELSE entered_at END,
         late_told_at = NULL$q$,
$q$     SET owner_staff = p_staff,
         -- In hand: the new person accepts it first — whoever takes it for themselves has (26 Dec 2026).
         status = CASE WHEN idx <> v_p.cur OR status NOT IN ('todo', 'accepted', 'changes') THEN status
                       WHEN p_staff = public.mkt_me_staff() THEN 'accepted' ELSE 'todo' END,
         entered_at = CASE WHEN idx = v_p.cur AND status IN ('todo', 'accepted', 'changes') THEN now() ELSE entered_at END,
         accepted_at = CASE WHEN idx <> v_p.cur OR status NOT IN ('todo', 'accepted', 'changes') THEN accepted_at
                            WHEN p_staff = public.mkt_me_staff() THEN now() END,
         started_at = CASE WHEN idx = v_p.cur AND status IN ('todo', 'accepted', 'changes') THEN NULL ELSE started_at END,
         late_told_at = NULL$q$);

-- ── 4. Everything asked for is filled in ────────────────────────────────────────────────────────────────────────────

-- No is an answer (a Yes / No, the older Checkbox).
SELECT pg_temp.swap_check('public.mkt_stage_missing(jsonb,jsonb)',
$q$IF v IS NULL OR jsonb_typeof(v) = 'null' OR v = 'false'::jsonb OR (jsonb_typeof(v) = 'string' AND btrim(v #>> '{}') = '') THEN$q$,
$q$IF v IS NULL OR jsonb_typeof(v) = 'null'
       OR (jsonb_typeof(v) = 'string' AND btrim(v #>> '{}') = '') THEN$q$);
-- A quick task's table (its field carries no `req`): a row with something in it, and every cell of the rows it came with.
SELECT pg_temp.swap_check('public.mkt_stage_missing(jsonb,jsonb)',
$q$    CONTINUE WHEN f ->> 'type' IN ('Note', 'Table');$q$,
$q$    CONTINUE WHEN f ->> 'type' = 'Note';
    IF f ->> 'type' = 'Table' THEN
      v_inputs := v_inputs + 1;
      v := CASE WHEN jsonb_typeof(v_vals -> (f ->> 'label') -> 'rows') = 'array' THEN v_vals -> (f ->> 'label') -> 'rows' ELSE '[]'::jsonb END;
      IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v) r, jsonb_array_elements_text(r) c WHERE btrim(c) <> '')
         OR EXISTS (SELECT 1
                      FROM generate_series(1, CASE WHEN jsonb_typeof(f -> 'rows') = 'array' THEN jsonb_array_length(f -> 'rows') ELSE 0 END) n,
                           generate_series(1, CASE WHEN jsonb_typeof(f -> 'cols') = 'array' THEN jsonb_array_length(f -> 'cols') ELSE 0 END) k
                     WHERE btrim(coalesce(v -> (n - 1) ->> (k - 1), '')) = '') THEN
        v_out := v_out || (f ->> 'label');
      END IF;
      CONTINUE;
    END IF;$q$);

-- ── What a person fills in, kept ────────────────────────────────────────────────────────────────────────────────────

-- The work of a stage or of a sub-task as it is saved: only what is sent changes — the notes, the links (the whole list),
-- the files (the whole list, each already there or the caller's own just arrived under `p_dir`/), the fields one by one.
-- mkt_stage_save's own body (production, 29cf5320…), so that a sub-task is kept by the same rules. `p_project` and
-- `p_stage`: the stage it is; `p_sub`: the sub-task, else NULL.
CREATE OR REPLACE FUNCTION public.mkt_work_keep(p_spec jsonb, p_extra jsonb, p_was jsonb, p_work jsonb, p_dir text,
                                                p_project uuid, p_stage integer, p_sub uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_form  jsonb := CASE WHEN jsonb_typeof(p_spec -> 'form') = 'array' THEN p_spec -> 'form' ELSE '[]'::jsonb END;
  v_notes text;
  v_links jsonb := '[]'::jsonb;
  v_vals  jsonb;
  v_ok    text[];
  v_l     jsonb;
  v_k     text;
  v_v     jsonb;
  v_old   jsonb;
  v_files jsonb := '[]'::jsonb;
  v_forms text[];
  v_path  text;
  v_field text;
  v_name  text;
  v_was   jsonb;
  v_o     public.file_objects;
  v_multi text[];
  v_picks jsonb;
  v_pick  text;
BEGIN
  IF jsonb_typeof(p_work) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Nothing to save.' USING ERRCODE = '22023';
  END IF;
  v_notes := CASE WHEN p_work ? 'notes' THEN coalesce(p_work ->> 'notes', '') ELSE coalesce(p_was ->> 'notes', '') END;
  IF length(v_notes) > 4000 THEN
    RAISE EXCEPTION 'Notes: at most 4,000 characters.' USING ERRCODE = '22023';
  END IF;
  IF p_work ? 'links' THEN
    IF jsonb_typeof(p_work -> 'links') IS DISTINCT FROM 'array' OR jsonb_array_length(p_work -> 'links') > 20 THEN
      RAISE EXCEPTION 'At most 20 links.' USING ERRCODE = '22023';
    END IF;
    FOR v_l IN SELECT x FROM jsonb_array_elements(p_work -> 'links') x LOOP
      IF coalesce(v_l ->> 'url', '') !~* '^https?://[^\s]+$' OR length(v_l ->> 'url') > 500 THEN
        RAISE EXCEPTION 'A link starts with https:// (at most 500 characters).' USING ERRCODE = '22023';
      END IF;
      v_links := v_links || jsonb_build_array(jsonb_build_object('url', v_l ->> 'url',
                   'label', left(btrim(coalesce(v_l ->> 'label', '')), 80)));
    END LOOP;
  ELSE
    v_links := CASE WHEN jsonb_typeof(p_was -> 'links') = 'array' THEN p_was -> 'links' ELSE '[]'::jsonb END;
  END IF;
  -- Its files (②b-2e): sent under stage/ or subtask/ first — a File field's (field: its label) or its own Files (none).
  -- The whole list when sent, as the links: one already here keeps its record; a new one is the caller's own arrived row,
  -- never another's; one taken off loses its bytes' row (R2's hourly sweep takes the bytes) unless somebody else names it.
  v_old := CASE WHEN jsonb_typeof(p_was -> 'files') = 'array' THEN p_was -> 'files' ELSE '[]'::jsonb END;
  IF p_work ? 'files' THEN
    IF jsonb_typeof(p_work -> 'files') IS DISTINCT FROM 'array' OR jsonb_array_length(p_work -> 'files') > 20 THEN
      RAISE EXCEPTION 'At most 20 files.' USING ERRCODE = '22023';
    END IF;
    v_forms := ARRAY(SELECT f ->> 'label' FROM jsonb_array_elements(v_form) f WHERE f ->> 'type' = 'File');
    FOR v_l IN SELECT x FROM jsonb_array_elements(p_work -> 'files') x LOOP
      v_path := CASE WHEN jsonb_typeof(v_l) = 'object' THEN btrim(coalesce(v_l ->> 'path', '')) ELSE '' END;
      CONTINUE WHEN v_path = '' OR v_files @> jsonb_build_array(jsonb_build_object('path', v_path));
      v_field := nullif(btrim(coalesce(v_l ->> 'field', '')), '');
      IF v_field IS NOT NULL AND NOT (v_field = ANY (v_forms)) THEN
        RAISE EXCEPTION 'That file is for a field this stage does not have.' USING ERRCODE = '22023';
      END IF;
      v_name := left(btrim(regexp_replace(coalesce(v_l ->> 'name', ''), '\s+', ' ', 'g')), 200);
      SELECT x INTO v_was FROM jsonb_array_elements(v_old) x WHERE x ->> 'path' = v_path LIMIT 1;
      IF v_was IS NOT NULL THEN
        v_files := v_files || jsonb_build_array(v_was || jsonb_build_object('field', v_field,
                     'name', coalesce(nullif(v_name, ''), v_was ->> 'name')));
        CONTINUE;
      END IF;
      SELECT * INTO v_o FROM public.file_objects o
       WHERE o.bucket_id = 'marketing' AND o.name = v_path AND o.owner_id = auth.uid()::text;
      IF NOT FOUND OR v_path !~ ('^' || p_dir || '/[0-9a-f-]{36}/[^/]+$') THEN
        RAISE EXCEPTION 'That file has not arrived — upload it again.' USING ERRCODE = 'P0002';
      END IF;
      IF EXISTS (SELECT 1 FROM public.mkt_stages x
                  WHERE (p_sub IS NOT NULL OR NOT (x.project_id = p_project AND x.idx = p_stage))
                    AND x.work -> 'files' @> jsonb_build_array(jsonb_build_object('path', v_path))) THEN
        RAISE EXCEPTION 'That file is another stage''s.' USING ERRCODE = '23505';
      END IF;
      IF EXISTS (SELECT 1 FROM public.mkt_subtasks x
                  WHERE x.id IS DISTINCT FROM p_sub
                    AND (x.work -> 'files' @> jsonb_build_array(jsonb_build_object('path', v_path))
                      OR x.delivery -> 'files' @> jsonb_build_array(jsonb_build_object('path', v_path)))) THEN
        RAISE EXCEPTION 'That file is another subtask''s.' USING ERRCODE = '23505';
      END IF;
      v_files := v_files || jsonb_build_array(jsonb_build_object('path', v_path,
                   'name', coalesce(nullif(v_name, ''), regexp_replace(v_path, '^.*/', '')),
                   'size', coalesce((v_o.metadata ->> 'size')::bigint, 0), 'mime', coalesce(v_o.metadata ->> 'mimetype', ''),
                   'field', v_field, 'by', public.mkt_actor(), 'at', now()));
    END LOOP;
    DELETE FROM public.file_objects o
     WHERE o.bucket_id = 'marketing'
       AND o.name IN (SELECT x ->> 'path' FROM jsonb_array_elements(v_old) x)
       AND NOT v_files @> jsonb_build_array(jsonb_build_object('path', o.name))
       AND NOT EXISTS (SELECT 1 FROM public.mkt_stages s
                        WHERE (p_sub IS NOT NULL OR NOT (s.project_id = p_project AND s.idx = p_stage))
                          AND s.work -> 'files' @> jsonb_build_array(jsonb_build_object('path', o.name)))
       AND NOT EXISTS (SELECT 1 FROM public.mkt_subtasks t
                        WHERE t.delivery -> 'files' @> jsonb_build_array(jsonb_build_object('path', o.name))
                           OR (t.id IS DISTINCT FROM p_sub AND t.work -> 'files' @> jsonb_build_array(jsonb_build_object('path', o.name))));
  ELSE
    v_files := v_old;
  END IF;
  -- Only its own fields, each a text or a tick — a Multi-select's its picks (③d-2) — merged over what was there.
  v_vals := CASE WHEN jsonb_typeof(p_was -> 'vals') = 'object' THEN p_was -> 'vals' ELSE '{}'::jsonb END;
  v_ok := ARRAY(SELECT f ->> 'label' FROM jsonb_array_elements(v_form) f WHERE f ->> 'type' NOT IN ('Note', 'Table'));
  v_multi := ARRAY(SELECT f ->> 'label' FROM jsonb_array_elements(v_form) f WHERE f ->> 'type' = 'Multi-select');
  IF jsonb_typeof(p_work -> 'vals') = 'object' THEN
    FOR v_k, v_v IN SELECT * FROM jsonb_each(p_work -> 'vals') LOOP
      -- A table (Workflow Builder 2a): its rows, the template's columns and the task's own.
      IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_form) tf WHERE tf ->> 'type' = 'Table' AND tf ->> 'label' = v_k) THEN
        v_vals := CASE WHEN jsonb_typeof(v_v) = 'null' THEN v_vals - v_k ELSE v_vals || jsonb_build_object(v_k, (
                    SELECT public.mkt_table_value(tf, p_extra -> coalesce(tf ->> 'id', tf ->> 'label'), v_v)
                      FROM jsonb_array_elements(v_form) tf WHERE tf ->> 'type' = 'Table' AND tf ->> 'label' = v_k LIMIT 1)) END;
        CONTINUE;
      END IF;
      CONTINUE WHEN NOT (v_k = ANY (v_ok));
      IF jsonb_typeof(v_v) = 'null' THEN
        v_vals := v_vals - v_k;
      ELSIF jsonb_typeof(v_v) = 'boolean' THEN
        v_vals := v_vals || jsonb_build_object(v_k, v_v);
      ELSIF jsonb_typeof(v_v) IN ('string', 'number') THEN
        IF length(v_v #>> '{}') > 2000 THEN
          RAISE EXCEPTION '"%": at most 2,000 characters.', v_k USING ERRCODE = '22023';
        END IF;
        v_vals := v_vals || jsonb_build_object(v_k, v_v #>> '{}');
      ELSIF jsonb_typeof(v_v) = 'array' AND v_k = ANY (v_multi) THEN
        -- A Multi-select's picks: words of at most 40, each once, 30 at most; none picked — no answer.
        v_picks := '[]'::jsonb;
        FOR v_pick IN SELECT btrim(x #>> '{}') FROM jsonb_array_elements(v_v) x WHERE jsonb_typeof(x) = 'string' LOOP
          CONTINUE WHEN v_pick = '' OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(v_picks) y WHERE lower(y) = lower(v_pick));
          IF length(v_pick) > 40 THEN
            RAISE EXCEPTION '"%": a pick of at most 40 characters.', v_k USING ERRCODE = '22023';
          END IF;
          v_picks := v_picks || to_jsonb(v_pick);
        END LOOP;
        IF jsonb_array_length(v_picks) > 30 THEN
          RAISE EXCEPTION '"%": at most 30 picks.', v_k USING ERRCODE = '22023';
        END IF;
        v_vals := CASE WHEN jsonb_array_length(v_picks) = 0 THEN v_vals - v_k ELSE v_vals || jsonb_build_object(v_k, v_picks) END;
      END IF;
    END LOOP;
  END IF;
  RETURN jsonb_build_object('notes', v_notes, 'links', v_links, 'vals', v_vals, 'files', v_files);
END
$fn$;

CREATE OR REPLACE FUNCTION public.mkt_stage_save(p_project uuid, p_work jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_me   uuid := public.mkt_me_staff();
  v_p    public.mkt_projects;
  v_s    public.mkt_stages;
  v_work jsonb;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Working on a stage is not open to your account.');
  v_p := public.mkt_open_project(p_project);
  SELECT * INTO v_s FROM public.mkt_stages WHERE project_id = v_p.id AND idx = v_p.cur FOR UPDATE;
  -- The stage it was typed on, said with it (26 Dec 2026): over by now, nothing of it is written on the next.
  IF p_work ? 'stage' AND p_work -> 'stage' IS DISTINCT FROM to_jsonb(v_s.idx) THEN
    RAISE EXCEPTION 'That stage was handed on. Look at it again.' USING ERRCODE = 'PT409';
  END IF;
  IF v_me IS NULL OR v_s.owner_staff IS DISTINCT FROM v_me THEN
    RAISE EXCEPTION 'This stage is not yours.' USING ERRCODE = '42501';
  END IF;
  IF v_s.status NOT IN ('accepted', 'changes') THEN
    RAISE EXCEPTION 'Accept the stage first — or it is with its approver now.' USING ERRCODE = '22023';
  END IF;
  v_work := public.mkt_work_keep(v_s.spec, v_p.extra_cols, v_s.work, p_work, 'stage', v_p.id, v_s.idx, NULL);
  UPDATE public.mkt_stages SET work = v_work WHERE project_id = v_p.id AND idx = v_s.idx;
  UPDATE public.mkt_projects SET updated_at = now() WHERE id = v_p.id;
  RETURN jsonb_build_object('id', v_p.id, 'missing', to_jsonb(public.mkt_stage_missing(v_s.spec, v_work)));
END
$fn$;

-- ── 2. A part for somebody else ─────────────────────────────────────────────────────────────────────────────────────

-- What a sub-task gains. Its status: todo (Assigned) · working (Pending until started_at, then On the way) · ready (waits
-- for whoever gave it) · revising (sent back) · approved. Those there already were being worked on.
DO $do$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'mkt_subtasks' AND column_name = 'code') THEN
    ALTER TABLE public.mkt_subtasks
      ADD COLUMN code text,
      ADD COLUMN field text,
      ADD COLUMN ask jsonb,
      ADD COLUMN work jsonb NOT NULL DEFAULT '{}'::jsonb,
      ADD COLUMN accepted_at timestamptz,
      ADD COLUMN started_at timestamptz;
    UPDATE public.mkt_subtasks t
       SET code = x.code, accepted_at = t.created_at, started_at = t.created_at,
           work = CASE WHEN t.delivery = '{}'::jsonb THEN '{}'::jsonb
                       ELSE jsonb_build_object('notes', coalesce(t.delivery ->> 'note', ''), 'vals', '{}'::jsonb,
                              'links', coalesce(t.delivery -> 'links', '[]'::jsonb), 'files', coalesce(t.delivery -> 'files', '[]'::jsonb)) END
      FROM (SELECT s.id, p.track_id || '-S' || row_number() OVER (PARTITION BY s.project_id ORDER BY s.created_at, s.id) AS code
              FROM public.mkt_subtasks s JOIN public.mkt_projects p ON p.id = s.project_id) x
     WHERE x.id = t.id;
    ALTER TABLE public.mkt_subtasks ALTER COLUMN code SET NOT NULL;
    ALTER TABLE public.mkt_subtasks ADD CONSTRAINT mkt_subtasks_code_key UNIQUE (code);
    ALTER TABLE public.mkt_subtasks ADD CONSTRAINT mkt_subtasks_code_check
      CHECK (code ~ '^(MKT|TSK|RCR)-[A-Z0-9]{2,6}-[0-9]{4}-[0-9]{3}(-R[0-9]{2,3}|-D[0-9]{2,3})?-S[0-9]{1,4}$');
    ALTER TABLE public.mkt_subtasks ADD CONSTRAINT mkt_subtasks_ask_check CHECK (ask IS NULL OR jsonb_typeof(ask) = 'object');
    ALTER TABLE public.mkt_subtasks ADD CONSTRAINT mkt_subtasks_field_check CHECK ((field IS NULL) = (ask IS NULL));
    ALTER TABLE public.mkt_subtasks ADD CONSTRAINT mkt_subtasks_work_check CHECK (jsonb_typeof(work) = 'object');
    ALTER TABLE public.mkt_subtasks DROP CONSTRAINT IF EXISTS mkt_subtasks_status_check;
    ALTER TABLE public.mkt_subtasks ADD CONSTRAINT mkt_subtasks_status_check
      CHECK (status = ANY (ARRAY['todo'::text, 'working'::text, 'ready'::text, 'revising'::text, 'approved'::text]));
    ALTER TABLE public.mkt_subtasks ALTER COLUMN status SET DEFAULT 'todo';
  END IF;
END
$do$;
COMMENT ON COLUMN public.mkt_subtasks.code IS 'Its own ID: the task''s with -S1, -S2 … (2026-12-26).';
COMMENT ON COLUMN public.mkt_subtasks.field IS 'The field of its stage it is for, NULL for a part of its own.';
COMMENT ON COLUMN public.mkt_subtasks.ask IS 'That field as it was when it was given: its kind, its table.';

-- The form a sub-task fills in: the field it is for — or a note, a file or a link.
CREATE OR REPLACE FUNCTION public.mkt_subtask_spec(p_ask jsonb)
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
BEGIN
  RETURN jsonb_build_object('form', CASE WHEN p_ask IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(p_ask) END);
END
$fn$;

-- Told about a sub-task: as mkt_notify, but it opens the sub-task's own page.
CREATE OR REPLACE FUNCTION public.mkt_subtask_tell(p_staff uuid, p_code text, p_title text, p_body text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  INSERT INTO public.app_notifications (user_id, kind, title, body, ref_kind, ref_id, data)
  SELECT u.id, 'marketing', left(p_title, 200), left(coalesce(p_body, ''), 400), 'mkt_project', p_code,
         jsonb_build_object('type', 'subtask', 'track', p_code)
    FROM public.hr_staff_costs s
    JOIN public.users u ON u.id = s.user_id
   WHERE s.id = p_staff AND u.is_active AND u.id IS DISTINCT FROM auth.uid();
END
$fn$;

-- What a sub-task holds put into its field of the stage — its answer once it is approved, or what was typed so far when it
-- is taken back. A part of its own puts nothing there.
CREATE OR REPLACE FUNCTION public.mkt_subtask_into_field(p_subtask uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_t public.mkt_subtasks;
BEGIN
  SELECT * INTO v_t FROM public.mkt_subtasks WHERE id = p_subtask;
  IF v_t.field IS NULL THEN
    RETURN;
  END IF;
  UPDATE public.mkt_stages s
     SET work = jsonb_build_object(
           'notes', coalesce(s.work ->> 'notes', ''),
           'links', CASE WHEN jsonb_typeof(s.work -> 'links') = 'array' THEN s.work -> 'links' ELSE '[]'::jsonb END,
           'vals', (CASE WHEN jsonb_typeof(s.work -> 'vals') = 'object' THEN s.work -> 'vals' ELSE '{}'::jsonb END)
                   || CASE WHEN v_t.work -> 'vals' ? v_t.field THEN jsonb_build_object(v_t.field, v_t.work -> 'vals' -> v_t.field) ELSE '{}'::jsonb END,
           'files', coalesce((SELECT jsonb_agg(f ORDER BY n, o) FROM (
                       SELECT 0 AS n, o, f FROM jsonb_array_elements(CASE WHEN jsonb_typeof(s.work -> 'files') = 'array' THEN s.work -> 'files' ELSE '[]'::jsonb END)
                                                WITH ORDINALITY AS a(f, o)
                        WHERE NOT (CASE WHEN jsonb_typeof(v_t.work -> 'files') = 'array' THEN v_t.work -> 'files' ELSE '[]'::jsonb END)
                                  @> jsonb_build_array(jsonb_build_object('path', f ->> 'path'))
                       UNION ALL
                       SELECT 1, o, f || jsonb_build_object('field', v_t.field)
                         FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_t.work -> 'files') = 'array' THEN v_t.work -> 'files' ELSE '[]'::jsonb END)
                              WITH ORDINALITY AS b(f, o)) z), '[]'::jsonb))
   WHERE s.project_id = v_t.project_id AND s.idx = v_t.stage_idx;
END
$fn$;

DROP FUNCTION IF EXISTS public.mkt_subtask_add(uuid, text, uuid, date);
CREATE OR REPLACE FUNCTION public.mkt_subtask_add(p_project uuid, p_title text, p_assignee uuid, p_due date, p_field text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_me    uuid := public.mkt_me_staff();
  v_today date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  v_field text := nullif(btrim(coalesce(p_field, '')), '');
  v_p     public.mkt_projects;
  v_s     public.mkt_stages;
  v_title text;
  v_ask   jsonb;
  v_vals  jsonb;
  v_files jsonb;
  v_work  jsonb := '{}'::jsonb;
  v_code  text;
  v_id    uuid;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Working on a stage is not open to your account.');
  v_p := public.mkt_open_project(p_project);
  SELECT * INTO v_s FROM public.mkt_stages WHERE project_id = v_p.id AND idx = v_p.cur FOR UPDATE;
  IF v_me IS NULL OR v_s.owner_staff IS DISTINCT FROM v_me THEN
    RAISE EXCEPTION 'This stage is not yours.' USING ERRCODE = '42501';
  END IF;
  IF v_s.status NOT IN ('accepted', 'changes') THEN
    RAISE EXCEPTION 'Accept the stage first — or it is with its approver now.' USING ERRCODE = '22023';
  END IF;
  -- Every stage takes them (26 Dec 2026) — a deliverable's as its plan says.
  IF v_p.kind = 'deliverable' AND NOT v_s.split THEN
    RAISE EXCEPTION '% does not split into subtasks.', v_s.name USING ERRCODE = '22023';
  END IF;
  -- For one field: it asks for the same thing, and what was filled in goes along.
  IF v_field IS NOT NULL THEN
    SELECT f INTO v_ask
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(v_s.spec -> 'form') = 'array' THEN v_s.spec -> 'form' ELSE '[]'::jsonb END) f
     WHERE f ->> 'label' = v_field AND f ->> 'type' <> 'Note' LIMIT 1;
    IF v_ask IS NULL THEN
      RAISE EXCEPTION '"%" is not on this stage.', v_field USING ERRCODE = 'P0002';
    END IF;
    IF EXISTS (SELECT 1 FROM public.mkt_subtasks t
                WHERE t.project_id = v_p.id AND t.stage_idx = v_s.idx AND t.field = v_field AND t.status <> 'approved') THEN
      RAISE EXCEPTION '"%" is with somebody already.', v_field USING ERRCODE = '22023';
    END IF;
    -- Asked for, whatever its template says of the field.
    v_ask := v_ask || CASE WHEN v_ask ? 'req' THEN '{"req": true}'::jsonb ELSE '{}'::jsonb END;
    v_vals := CASE WHEN jsonb_typeof(v_s.work -> 'vals') = 'object' THEN v_s.work -> 'vals' ELSE '{}'::jsonb END;
    v_files := CASE WHEN jsonb_typeof(v_s.work -> 'files') = 'array' THEN v_s.work -> 'files' ELSE '[]'::jsonb END;
    v_work := jsonb_build_object('notes', '', 'links', '[]'::jsonb,
                'vals', CASE WHEN v_vals ? v_field THEN jsonb_build_object(v_field, v_vals -> v_field) ELSE '{}'::jsonb END,
                'files', coalesce((SELECT jsonb_agg(f ORDER BY o) FROM jsonb_array_elements(v_files) WITH ORDINALITY AS a(f, o)
                                    WHERE f ->> 'field' = v_field), '[]'::jsonb));
  END IF;
  v_title := btrim(regexp_replace(coalesce(nullif(btrim(coalesce(p_title, '')), ''), v_field, ''), '\s+', ' ', 'g'));
  IF length(v_title) NOT BETWEEN 1 AND 120 THEN
    RAISE EXCEPTION 'Name the deliverable — 120 characters at most.' USING ERRCODE = '22023';
  END IF;
  IF p_assignee IS NULL OR p_assignee = v_me
     OR NOT EXISTS (SELECT 1 FROM public.mkt_roster() r WHERE r.staff_id = p_assignee AND r.user_id IS NOT NULL) THEN
    RAISE EXCEPTION 'A subtask goes to somebody else on Marketing''s roster.' USING ERRCODE = '22023';
  END IF;
  IF p_due IS NULL OR p_due < v_today THEN
    RAISE EXCEPTION 'Give it a deadline — today or later.' USING ERRCODE = '22023';
  END IF;
  -- On or before its stage's day — today when that day has passed.
  IF v_s.due_on IS NOT NULL AND p_due > greatest(v_s.due_on, v_today) THEN
    RAISE EXCEPTION 'Must be on or before % — the % stage deadline.', to_char(greatest(v_s.due_on, v_today), 'FMDD Mon'), v_s.name USING ERRCODE = '22023';
  END IF;
  -- The next number — never one given before: a notice about a part taken back must not open somebody else's.
  v_code := v_p.track_id || '-S' || (SELECT coalesce(max(substring(x.code FROM '-S([0-9]+)$')::integer), 0) + 1
                                       FROM (SELECT t.code FROM public.mkt_subtasks t WHERE t.project_id = v_p.id
                                             UNION ALL
                                             SELECT e.data ->> 'code' FROM public.mkt_events e WHERE e.project_id = v_p.id AND e.action = 'subtask') x);
  INSERT INTO public.mkt_subtasks (project_id, stage_idx, title, assignee, due_on, created_by, code, field, ask, work, status)
  VALUES (v_p.id, v_s.idx, v_title, p_assignee, p_due, auth.uid(), v_code, v_field, v_ask, v_work, 'todo')
  RETURNING id INTO v_id;
  IF v_field IS NOT NULL THEN
    UPDATE public.mkt_stages
       SET work = work || jsonb_build_object('vals', v_vals - v_field,
                    'files', coalesce((SELECT jsonb_agg(f ORDER BY o) FROM jsonb_array_elements(v_files) WITH ORDINALITY AS a(f, o)
                                        WHERE f ->> 'field' IS DISTINCT FROM v_field), '[]'::jsonb))
     WHERE project_id = v_p.id AND idx = v_s.idx AND (v_vals ? v_field OR v_work -> 'files' <> '[]'::jsonb);
  END IF;
  UPDATE public.mkt_projects SET updated_at = now() WHERE id = v_p.id;
  PERFORM public.mkt_log(v_p.id, 'subtask', v_s.idx, v_s.name, public.mkt_staff_name(p_assignee),
            p_data => jsonb_build_object('subtask', v_id, 'code', v_code, 'title', v_title, 'to', p_assignee, 'due', p_due)
                      || CASE WHEN v_field IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('field', v_field) END);
  PERFORM public.mkt_subtask_tell(p_assignee, v_code, public.mkt_actor() || ' gave you a sub-task: ' || v_title,
            v_code || ' · ' || v_p.title || ' · due ' || to_char(p_due, 'FMDD Mon'));
  RETURN jsonb_build_object('id', v_p.id, 'track', v_p.track_id, 'subtask', v_id, 'code', v_code);
END
$fn$;

-- The sub-task the caller works on: theirs, its task open, its stage still in hand.
CREATE OR REPLACE FUNCTION public.mkt_subtask_mine(p_subtask uuid)
RETURNS public.mkt_subtasks
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_me uuid := public.mkt_me_staff();
  v_t  public.mkt_subtasks;
  v_p  public.mkt_projects;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Working on a sub-task is not open to your account.');
  SELECT * INTO v_t FROM public.mkt_subtasks WHERE id = p_subtask;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That sub-task is not there.' USING ERRCODE = 'P0002';
  END IF;
  IF v_me IS NULL OR v_t.assignee IS DISTINCT FROM v_me THEN
    RAISE EXCEPTION 'This sub-task is not yours.' USING ERRCODE = '42501';
  END IF;
  v_p := public.mkt_open_project(v_t.project_id);
  SELECT * INTO v_t FROM public.mkt_subtasks WHERE id = p_subtask FOR UPDATE;
  IF v_p.cur <> v_t.stage_idx
     OR (SELECT s.status FROM public.mkt_stages s WHERE s.project_id = v_t.project_id AND s.idx = v_t.stage_idx) NOT IN ('todo', 'accepted', 'changes') THEN
    RAISE EXCEPTION 'Its stage is not open for it now.' USING ERRCODE = '22023';
  END IF;
  IF v_t.status = 'ready' THEN
    RAISE EXCEPTION 'Sent already — it waits for its review.' USING ERRCODE = '22023';
  END IF;
  IF v_t.status = 'approved' THEN
    RAISE EXCEPTION 'Approved already.' USING ERRCODE = '22023';
  END IF;
  RETURN v_t;
END
$fn$;

-- Accept, or Start, a sub-task: as a stage's.
CREATE OR REPLACE FUNCTION public.mkt_subtask_take(p_subtask uuid, p_start boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_t public.mkt_subtasks := public.mkt_subtask_mine(p_subtask);
  v_s public.mkt_stages;
BEGIN
  SELECT * INTO v_s FROM public.mkt_stages WHERE project_id = v_t.project_id AND idx = v_t.stage_idx;
  IF v_t.status = 'todo' THEN
    PERFORM public.mkt_log(v_t.project_id, 'subtask accepted', v_s.idx, v_s.name,
              p_data => jsonb_build_object('subtask', v_t.id, 'code', v_t.code, 'title', v_t.title));
  END IF;
  IF v_t.status = 'todo' OR (coalesce(p_start, false) AND v_t.started_at IS NULL) THEN
    UPDATE public.mkt_subtasks
       SET status = CASE WHEN status = 'todo' THEN 'working' ELSE status END, accepted_at = coalesce(accepted_at, now()),
           started_at = CASE WHEN coalesce(p_start, false) THEN coalesce(started_at, now()) ELSE started_at END, updated_at = now()
     WHERE id = v_t.id;
    UPDATE public.mkt_projects SET updated_at = now() WHERE id = v_t.project_id;
  END IF;
  RETURN jsonb_build_object('id', v_t.project_id, 'code', v_t.code);
END
$fn$;

-- What its person fills in, kept as it is typed — nobody is told; filling in is beginning.
CREATE OR REPLACE FUNCTION public.mkt_subtask_save(p_subtask uuid, p_work jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_t    public.mkt_subtasks := public.mkt_subtask_mine(p_subtask);
  v_spec jsonb;
  v_work jsonb;
BEGIN
  IF v_t.status = 'todo' THEN
    RAISE EXCEPTION 'Accept it first.' USING ERRCODE = '22023';
  END IF;
  v_spec := public.mkt_subtask_spec(v_t.ask);
  v_work := public.mkt_work_keep(v_spec, NULL, v_t.work, p_work, 'subtask', v_t.project_id, v_t.stage_idx, v_t.id);
  UPDATE public.mkt_subtasks SET work = v_work, started_at = coalesce(started_at, now()), updated_at = now() WHERE id = v_t.id;
  RETURN jsonb_build_object('id', v_t.project_id, 'missing', to_jsonb(public.mkt_stage_missing(v_spec, v_work)));
END
$fn$;

-- Sent to whoever gave it: what it holds, whole, as version n.
DROP FUNCTION IF EXISTS public.mkt_subtask_deliver(uuid, text, jsonb, jsonb);
CREATE OR REPLACE FUNCTION public.mkt_subtask_deliver(p_subtask uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_t       public.mkt_subtasks := public.mkt_subtask_mine(p_subtask);
  v_p       public.mkt_projects;
  v_s       public.mkt_stages;
  v_missing text[];
  v_files   jsonb;
  v_v       integer;
BEGIN
  IF v_t.status = 'todo' THEN
    RAISE EXCEPTION 'Accept it first.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_p FROM public.mkt_projects WHERE id = v_t.project_id;
  SELECT * INTO v_s FROM public.mkt_stages WHERE project_id = v_t.project_id AND idx = v_t.stage_idx;
  v_missing := public.mkt_stage_missing(public.mkt_subtask_spec(v_t.ask), v_t.work);
  IF coalesce(array_length(v_missing, 1), 0) > 0 THEN
    RAISE EXCEPTION 'Fill in %.', array_to_string(v_missing, ', ') USING ERRCODE = '22023';
  END IF;
  v_files := CASE WHEN jsonb_typeof(v_t.work -> 'files') = 'array' THEN v_t.work -> 'files' ELSE '[]'::jsonb END;
  v_v := coalesce((v_t.delivery ->> 'v')::integer, 0) + 1;
  UPDATE public.mkt_subtasks
     SET status = 'ready', started_at = coalesce(started_at, now()), updated_at = now(),
         delivery = jsonb_build_object('v', v_v, 'files', v_files,
                      'links', CASE WHEN jsonb_typeof(v_t.work -> 'links') = 'array' THEN v_t.work -> 'links' ELSE '[]'::jsonb END,
                      'note', nullif(btrim(coalesce(v_t.work ->> 'notes', '')), ''),
                      'vals', CASE WHEN jsonb_typeof(v_t.work -> 'vals') = 'object' THEN v_t.work -> 'vals' ELSE '{}'::jsonb END, 'at', now())
   WHERE id = v_t.id;
  -- The last version's files not sent again: their bytes' rows go (R2's hourly sweep takes the bytes).
  DELETE FROM public.file_objects o
   WHERE o.bucket_id = 'marketing'
     AND o.name IN (SELECT e ->> 'path' FROM jsonb_array_elements(coalesce(v_t.delivery -> 'files', '[]'::jsonb)) e)
     AND NOT v_files @> jsonb_build_array(jsonb_build_object('path', o.name))
     AND NOT EXISTS (SELECT 1 FROM public.mkt_stages x WHERE x.work -> 'files' @> jsonb_build_array(jsonb_build_object('path', o.name)));
  UPDATE public.mkt_projects SET updated_at = now() WHERE id = v_p.id;
  PERFORM public.mkt_log(v_p.id, 'delivered', v_s.idx, v_s.name, public.mkt_staff_name(v_s.owner_staff), p_version => 'v' || v_v,
            p_data => jsonb_build_object('subtask', v_t.id, 'code', v_t.code, 'title', v_t.title, 'links', coalesce(v_t.work -> 'links', '[]'::jsonb),
                        'files', (SELECT coalesce(jsonb_agg(f ->> 'name'), '[]'::jsonb) FROM jsonb_array_elements(v_files) f)));
  PERFORM public.mkt_subtask_tell(v_s.owner_staff, v_t.code, public.mkt_actor() || ' sent ' || v_t.title || ' for your review',
            v_t.code || ' · ' || v_p.title);
  RETURN jsonb_build_object('id', v_p.id, 'track', v_p.track_id, 'code', v_t.code);
END
$fn$;

-- The review, by whoever gave it: yes — the answer goes into the field it was for — or back, with what to change.
CREATE OR REPLACE FUNCTION public.mkt_subtask_review(p_subtask uuid, p_approve boolean, p_reason text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_me     uuid := public.mkt_me_staff();
  v_t      public.mkt_subtasks;
  v_p      public.mkt_projects;
  v_s      public.mkt_stages;
  v_reason text;
  v_n      integer;
  v_v      text;
  v_who    text;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Working on a stage is not open to your account.');
  SELECT * INTO v_t FROM public.mkt_subtasks WHERE id = p_subtask;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That subtask is not there.' USING ERRCODE = 'P0002';
  END IF;
  v_p := public.mkt_open_project(v_t.project_id);
  SELECT * INTO v_t FROM public.mkt_subtasks WHERE id = p_subtask FOR UPDATE;
  SELECT * INTO v_s FROM public.mkt_stages WHERE project_id = v_t.project_id AND idx = v_t.stage_idx FOR UPDATE;
  IF v_me IS NULL OR v_s.owner_staff IS DISTINCT FROM v_me THEN
    RAISE EXCEPTION 'Only %''s owner reviews its subtasks.', v_s.name USING ERRCODE = '42501';
  END IF;
  IF v_t.status <> 'ready' THEN
    RAISE EXCEPTION 'Nothing delivered to review.' USING ERRCODE = '22023';
  END IF;
  v_v := 'v' || coalesce(v_t.delivery ->> 'v', '1');
  v_who := public.mkt_staff_name(v_t.assignee);
  IF coalesce(p_approve, false) THEN
    UPDATE public.mkt_subtasks SET status = 'approved', updated_at = now() WHERE id = v_t.id;
    PERFORM public.mkt_subtask_into_field(v_t.id);
    PERFORM public.mkt_log(v_p.id, 'delivery approved', v_s.idx, v_s.name, v_who, p_version => v_v,
              p_data => jsonb_build_object('subtask', v_t.id, 'code', v_t.code, 'title', v_t.title));
    PERFORM public.mkt_subtask_tell(v_t.assignee, v_t.code, public.mkt_actor() || ' approved your sub-task: ' || v_t.title,
              v_t.code || ' · ' || v_p.title);
  ELSE
    v_reason := btrim(coalesce(p_reason, ''));
    IF length(v_reason) NOT BETWEEN 1 AND 1000 THEN
      RAISE EXCEPTION 'Say what needs to change — 1,000 characters at most.' USING ERRCODE = '22023';
    END IF;
    v_n := v_t.returns + 1;
    UPDATE public.mkt_subtasks SET status = 'revising', returns = v_n, updated_at = now() WHERE id = v_t.id;
    PERFORM public.mkt_log(v_p.id, 'delivery returned', v_s.idx, v_s.name, v_who, p_reason => v_reason, p_version => v_v,
              p_data => jsonb_build_object('subtask', v_t.id, 'code', v_t.code, 'title', v_t.title, 'returns', v_n));
    PERFORM public.mkt_subtask_tell(v_t.assignee, v_t.code, public.mkt_actor() || ' asked for changes: ' || v_t.title, '"' || v_reason || '"');
    IF v_n >= 3 THEN
      PERFORM public.mkt_subtask_tell(r.staff_id, v_t.code, v_who || '''s sub-task has been sent back ' || v_n || ' times',
                v_t.code || ' · ' || v_t.title || ' · ' || v_p.title)
         FROM public.mkt_roster() r
        WHERE r.user_id IS NOT NULL AND upper(coalesce(r.title, '')) LIKE '%MARKETING MANAGER%' AND r.staff_id <> v_me;
    END IF;
  END IF;
  UPDATE public.mkt_projects SET updated_at = now() WHERE id = v_p.id;
  RETURN jsonb_build_object('id', v_p.id, 'track', v_p.track_id, 'code', v_t.code);
END
$fn$;

-- Taken back before it is approved, by whoever gave it or a manager: what was filled in for a field stays in the field.
CREATE OR REPLACE FUNCTION public.mkt_subtask_remove(p_subtask uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_me uuid := public.mkt_me_staff();
  v_t  public.mkt_subtasks;
  v_p  public.mkt_projects;
  v_s  public.mkt_stages;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit', 'marketing.manage'], 'Working on a stage is not open to your account.');
  SELECT * INTO v_t FROM public.mkt_subtasks WHERE id = p_subtask;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That subtask is not there.' USING ERRCODE = 'P0002';
  END IF;
  v_p := public.mkt_open_project(v_t.project_id);
  SELECT * INTO v_t FROM public.mkt_subtasks WHERE id = p_subtask FOR UPDATE;
  SELECT * INTO v_s FROM public.mkt_stages WHERE project_id = v_t.project_id AND idx = v_t.stage_idx FOR UPDATE;
  IF (v_me IS NULL OR v_s.owner_staff IS DISTINCT FROM v_me) AND NOT coalesce(public.has_any_action(ARRAY['marketing.manage']), false) THEN
    RAISE EXCEPTION 'Only %''s owner takes a subtask back.', v_s.name USING ERRCODE = '42501';
  END IF;
  IF v_t.status = 'approved' THEN
    RAISE EXCEPTION 'Approved already — it stays.' USING ERRCODE = '22023';
  END IF;
  IF v_p.cur <> v_t.stage_idx OR v_s.status NOT IN ('todo', 'accepted', 'changes') THEN
    RAISE EXCEPTION 'Its stage is not open now.' USING ERRCODE = '22023';
  END IF;
  PERFORM public.mkt_subtask_into_field(v_t.id);
  DELETE FROM public.mkt_subtasks WHERE id = v_t.id;
  DELETE FROM public.file_objects o
   WHERE o.bucket_id = 'marketing'
     AND (o.name IN (SELECT e ->> 'path' FROM jsonb_array_elements(coalesce(v_t.delivery -> 'files', '[]'::jsonb)) e)
       OR o.name IN (SELECT e ->> 'path' FROM jsonb_array_elements(coalesce(v_t.work -> 'files', '[]'::jsonb)) e))
     AND NOT EXISTS (SELECT 1 FROM public.mkt_stages x WHERE x.work -> 'files' @> jsonb_build_array(jsonb_build_object('path', o.name)));
  UPDATE public.mkt_projects SET updated_at = now() WHERE id = v_p.id;
  PERFORM public.mkt_log(v_p.id, 'subtask removed', v_s.idx, v_s.name, public.mkt_staff_name(v_t.assignee),
            p_data => jsonb_build_object('subtask', v_t.id, 'code', v_t.code, 'title', v_t.title));
  PERFORM public.mkt_notify(v_t.assignee, v_p.id, public.mkt_actor() || ' took back a sub-task: ' || v_t.title,
            v_p.track_id || ' · ' || v_p.title, 'subtask');
  RETURN jsonb_build_object('id', v_p.id, 'track', v_p.track_id);
END
$fn$;

-- Passed to somebody else, or due another day — by whoever gave it or a manager, until it is sent. `p_was`: the day the page
-- showed; another by now is refused (PT409).
CREATE OR REPLACE FUNCTION public.mkt_subtask_change(p_subtask uuid, p_staff uuid DEFAULT NULL, p_due date DEFAULT NULL, p_was date DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_me    uuid := public.mkt_me_staff();
  v_today date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  v_t     public.mkt_subtasks;
  v_p     public.mkt_projects;
  v_s     public.mkt_stages;
  v_data  jsonb;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit', 'marketing.manage'], 'Working on a stage is not open to your account.');
  SELECT * INTO v_t FROM public.mkt_subtasks WHERE id = p_subtask;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That sub-task is not there.' USING ERRCODE = 'P0002';
  END IF;
  v_p := public.mkt_open_project(v_t.project_id);
  SELECT * INTO v_t FROM public.mkt_subtasks WHERE id = p_subtask FOR UPDATE;
  SELECT * INTO v_s FROM public.mkt_stages WHERE project_id = v_t.project_id AND idx = v_t.stage_idx;
  IF (v_me IS NULL OR v_s.owner_staff IS DISTINCT FROM v_me) AND NOT coalesce(public.has_any_action(ARRAY['marketing.manage']), false) THEN
    RAISE EXCEPTION 'Only %''s owner, or Marketing''s managers, may change it.', v_s.name USING ERRCODE = '42501';
  END IF;
  IF v_t.status IN ('ready', 'approved') OR v_p.cur <> v_t.stage_idx OR v_s.status NOT IN ('todo', 'accepted', 'changes') THEN
    RAISE EXCEPTION 'It is not in anybody''s hands now.' USING ERRCODE = '22023';
  END IF;
  v_data := jsonb_build_object('subtask', v_t.id, 'code', v_t.code, 'title', v_t.title);
  IF p_staff IS NOT NULL AND p_staff <> v_t.assignee THEN
    IF p_staff IS NOT DISTINCT FROM v_s.owner_staff
       OR NOT EXISTS (SELECT 1 FROM public.mkt_roster() r WHERE r.staff_id = p_staff AND r.user_id IS NOT NULL) THEN
      RAISE EXCEPTION 'A subtask goes to somebody else on Marketing''s roster.' USING ERRCODE = '22023';
    END IF;
    UPDATE public.mkt_subtasks SET assignee = p_staff, status = 'todo', accepted_at = NULL, started_at = NULL, updated_at = now() WHERE id = v_t.id;
    PERFORM public.mkt_log(v_p.id, 'subtask reassigned', v_s.idx, v_s.name,
              public.mkt_staff_name(v_t.assignee) || ' → ' || public.mkt_staff_name(p_staff), p_data => v_data);
    PERFORM public.mkt_subtask_tell(p_staff, v_t.code, public.mkt_actor() || ' gave you a sub-task: ' || v_t.title,
              v_t.code || ' · ' || v_p.title || coalesce(' · due ' || to_char(coalesce(p_due, v_t.due_on), 'FMDD Mon'), ''));
    PERFORM public.mkt_notify(v_t.assignee, v_p.id, left(v_t.title || ' moved to ' || public.mkt_staff_name(p_staff), 200),
              v_p.track_id || ' · ' || v_p.title, 'subtask');
  END IF;
  IF p_due IS NOT NULL AND p_due IS DISTINCT FROM v_t.due_on THEN
    IF p_was IS NOT NULL AND p_was IS DISTINCT FROM v_t.due_on THEN
      RAISE EXCEPTION 'It was moved to % meanwhile. Look at it again.', to_char(v_t.due_on, 'FMDD Mon') USING ERRCODE = 'PT409';
    END IF;
    IF p_due < v_today THEN
      RAISE EXCEPTION 'Pick today or a later day.' USING ERRCODE = '22023';
    END IF;
    IF v_s.due_on IS NOT NULL AND p_due > greatest(v_s.due_on, v_today) THEN
      RAISE EXCEPTION 'Must be on or before % — the % stage deadline.', to_char(greatest(v_s.due_on, v_today), 'FMDD Mon'), v_s.name USING ERRCODE = '22023';
    END IF;
    UPDATE public.mkt_subtasks SET due_on = p_due, updated_at = now() WHERE id = v_t.id;
    PERFORM public.mkt_log(v_p.id, 'subtask moved', v_s.idx, v_s.name,
              coalesce(to_char(v_t.due_on, 'FMDD Mon'), '–') || ' → ' || to_char(p_due, 'FMDD Mon'), p_data => v_data);
    IF p_staff IS NULL OR p_staff = v_t.assignee THEN
      PERFORM public.mkt_subtask_tell(v_t.assignee, v_t.code, v_t.title || ' is now due ' || to_char(p_due, 'FMDD Mon'), v_t.code || ' · ' || v_p.title);
    END IF;
  END IF;
  UPDATE public.mkt_projects SET updated_at = now() WHERE id = v_p.id;
  RETURN jsonb_build_object('id', v_p.id, 'track', v_p.track_id, 'code', v_t.code);
END
$fn$;

-- Replace Person: a sub-task not sent yet is the new person's to accept, as a stage is; its day and what was filled in stay.
SELECT pg_temp.swap_check('public.mkt_replace_person(uuid,uuid,text[],text)',
$q$      UPDATE public.mkt_subtasks SET assignee = p_to, updated_at = now()
       WHERE id = split_part(v_key, ':', 2)::uuid AND assignee = p_from;$q$,
$q$      UPDATE public.mkt_subtasks
         SET assignee = p_to, updated_at = now(),
             status = CASE WHEN status = 'working' THEN 'todo' ELSE status END,
             accepted_at = CASE WHEN status IN ('todo', 'working') THEN NULL ELSE accepted_at END,
             started_at = CASE WHEN status IN ('todo', 'working') THEN NULL ELSE started_at END
       WHERE id = split_part(v_key, ':', 2)::uuid AND assignee = p_from;$q$);

-- A file a sub-task holds is filed, sent or not; the PIC may open one that came back into a field they see.
SELECT pg_temp.swap_check('public.mkt_lib_unfiled(text)',
$q$WHERE t.delivery -> 'files' @> jsonb_build_array(jsonb_build_object('path', p_name)))$q$,
$q$WHERE t.delivery -> 'files' @> jsonb_build_array(jsonb_build_object('path', p_name))
                         OR t.work -> 'files' @> jsonb_build_array(jsonb_build_object('path', p_name)))$q$);
SELECT pg_temp.swap_check('public.mkt_pic_may_read(text)',
$q$'^stage/[0-9a-f-]{36}/[^/]+$'$q$,
$q$'^(stage|subtask)/[0-9a-f-]{36}/[^/]+$'$q$);

-- ── 3. Minutes have an ID ───────────────────────────────────────────────────────────────────────────────────────────

-- MIN-<YYMM>-<NNN>, numbered in the office's month they were made.
CREATE OR REPLACE FUNCTION public.mkt_minutes_code()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $fn$
DECLARE
  v_ym text := to_char((now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date, 'YYMM');
  v_n  integer;
BEGIN
  IF NEW.code IS NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('mkt_track:MIN-' || v_ym));
    SELECT coalesce(max(split_part(m.code, '-', 3)::integer), 0) + 1 INTO v_n
      FROM public.mkt_minutes m WHERE split_part(m.code, '-', 2) = v_ym;
    NEW.code := 'MIN-' || v_ym || '-' || lpad(v_n::text, greatest(3, length(v_n::text)), '0');
  END IF;
  RETURN NEW;
END
$fn$;

DO $do$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'mkt_minutes' AND column_name = 'code') THEN
    ALTER TABLE public.mkt_minutes ADD COLUMN code text;
    UPDATE public.mkt_minutes m SET code = x.code
      FROM (SELECT z.id, 'MIN-' || z.ym || '-' || lpad(z.n::text, greatest(3, length(z.n::text)), '0') AS code
              FROM (SELECT id, to_char((created_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date, 'YYMM') AS ym,
                           row_number() OVER (PARTITION BY to_char((created_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date, 'YYMM')
                                              ORDER BY created_at, id) AS n
                      FROM public.mkt_minutes) z) x
     WHERE x.id = m.id;
    ALTER TABLE public.mkt_minutes ALTER COLUMN code SET NOT NULL;
    ALTER TABLE public.mkt_minutes ADD CONSTRAINT mkt_minutes_code_key UNIQUE (code);
    ALTER TABLE public.mkt_minutes ADD CONSTRAINT mkt_minutes_code_check CHECK (code ~ '^MIN-[0-9]{4}-[0-9]{3,}$');
    CREATE TRIGGER mkt_minutes_code BEFORE INSERT ON public.mkt_minutes FOR EACH ROW EXECUTE FUNCTION public.mkt_minutes_code();
  END IF;
END
$do$;

-- ── What the pages read ─────────────────────────────────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_board_rows(date,date)',
$q$'updatedAt', p.updated_at, 'doneAt', p.done_at, 'campaign',$q$,
$q$'updatedAt', p.updated_at, 'doneAt', p.done_at,
                             -- Whose hand made it: their name on Marketing's lists, else their account's.
                             'by', (SELECT coalesce(nullif(btrim(h.first_name), ''), split_part(btrim(h.employee_name), ' ', 1), nullif(btrim(u.name), ''))
                                      FROM public.users u LEFT JOIN public.hr_staff_costs h ON h.user_id = u.id AND h.status = 'active'
                                     WHERE u.id = p.created_by ORDER BY h.created_at, h.id LIMIT 1),
                             'campaign',$q$);
SELECT pg_temp.swap_check('public.mkt_board_rows(date,date)',
$q$'enteredAt', s.entered_at, 'acceptedAt', s.accepted_at,$q$,
$q$'enteredAt', s.entered_at, 'acceptedAt', s.accepted_at, 'startedAt', s.started_at,$q$);
SELECT pg_temp.swap_check('public.mkt_board_rows(date,date)',
$q$'by', t.created_by, 'createdAt', t.created_at, 'updatedAt', t.updated_at)$q$,
$q$'by', t.created_by, 'createdAt', t.created_at, 'updatedAt', t.updated_at,
                             'code', t.code, 'field', t.field, 'acceptedAt', t.accepted_at, 'startedAt', t.started_at,
                             'sentAt', t.delivery ->> 'at', 'v', coalesce((t.delivery ->> 'v')::integer, 0))$q$);

SELECT pg_temp.swap_check('public.mkt_project_rows(text)',
$q$'changes', s.changes, 'enteredAt', s.entered_at, 'acceptedAt', s.accepted_at,$q$,
$q$'changes', s.changes, 'enteredAt', s.entered_at, 'acceptedAt', s.accepted_at, 'startedAt', s.started_at,$q$);
SELECT pg_temp.swap_check('public.mkt_project_rows(text)',
$q$'by', t.created_by, 'createdAt', t.created_at, 'updatedAt', t.updated_at)$q$,
$q$'by', t.created_by, 'createdAt', t.created_at, 'updatedAt', t.updated_at,
                             'code', t.code, 'field', t.field, 'ask', t.ask, 'work', t.work,
                             'acceptedAt', t.accepted_at, 'startedAt', t.started_at,
                             'sentAt', t.delivery ->> 'at', 'v', coalesce((t.delivery ->> 'v')::integer, 0))$q$);
-- A pattern's runs, each where it stands: its stage now, begun or not, since when, due when.
SELECT pg_temp.swap_check('public.mkt_project_rows(text)',
$q$'stage', (SELECT x.status FROM public.mkt_stages x WHERE x.project_id = r.id AND x.idx = r.cur))$q$,
$q$'stage', (SELECT x.status FROM public.mkt_stages x WHERE x.project_id = r.id AND x.idx = r.cur),
                                          'now', (SELECT jsonb_build_object('status', x.status, 'startedAt', x.started_at, 'enteredAt', x.entered_at, 'dueOn', x.due_on)
                                                    FROM public.mkt_stages x WHERE x.project_id = r.id AND x.idx = r.cur))$q$);

SELECT pg_temp.swap_check('public.mkt_minutes_list()',
$q$'id', m.id, 'title', m.title, 'status', m.status,$q$,
$q$'id', m.id, 'code', m.code, 'title', m.title, 'status', m.status,
           -- Who wrote them: their name on Marketing's lists, else their account's.
           'by', (SELECT coalesce(nullif(btrim(h.first_name), ''), split_part(btrim(h.employee_name), ' ', 1), nullif(btrim(u.name), ''))
                    FROM public.users u LEFT JOIN public.hr_staff_costs h ON h.user_id = u.id AND h.status = 'active'
                   WHERE u.id = m.created_by ORDER BY h.created_at, h.id LIMIT 1),
           'madeAt', m.created_at, 'doneAt', m.completed_at,$q$);

-- A sub-task still to be accepted is on its person's plate — also while its stage waits for a new person to accept it.
SELECT pg_temp.swap_check('public.mkt_shell()',
$q$AND p.cur = s.idx AND s.status IN ('accepted', 'changes')
       AND ((s.owner_staff = v_me AND t.assignee <> v_me AND t.status = 'ready')
         OR (t.assignee = v_me AND s.owner_staff IS DISTINCT FROM v_me AND t.status IN ('working', 'revising')))$q$,
$q$AND p.cur = s.idx AND s.status IN ('todo', 'accepted', 'changes')
       AND ((s.owner_staff = v_me AND t.assignee <> v_me AND t.status = 'ready')
         OR (t.assignee = v_me AND s.owner_staff IS DISTINCT FROM v_me AND t.status IN ('todo', 'working', 'revising')))$q$);

-- ── Who may call what ───────────────────────────────────────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.mkt_work_keep(jsonb, jsonb, jsonb, jsonb, text, uuid, integer, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_subtask_spec(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_subtask_tell(uuid, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_subtask_into_field(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_subtask_mine(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_minutes_code() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_work_keep(jsonb, jsonb, jsonb, jsonb, text, uuid, integer, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_subtask_spec(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_subtask_tell(uuid, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_subtask_into_field(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_subtask_mine(uuid) TO service_role;

REVOKE ALL ON FUNCTION public.mkt_stage_start(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_stage_save(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_subtask_add(uuid, text, uuid, date, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_subtask_take(uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_subtask_save(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_subtask_deliver(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_subtask_review(uuid, boolean, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_subtask_remove(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_subtask_change(uuid, uuid, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_stage_start(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_stage_save(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_subtask_add(uuid, text, uuid, date, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_subtask_take(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_subtask_save(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_subtask_deliver(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_subtask_review(uuid, boolean, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_subtask_remove(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_subtask_change(uuid, uuid, date, date) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
