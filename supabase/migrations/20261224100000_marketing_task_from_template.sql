-- 2026-12-24 — A quick or recurring task starts from a published workflow template (the user, of InHub, phase 2: a task
-- has 7 or 10 stages, "每个 stage 可以不一样，也可以有 approval").
--
--   mkt_workflow_picker()        Marketing · Create: the templates published, each at the version running now.
--   mkt_task_from_template(…)    Marketing · Create: mkt_task_create, then the task (a series and its runs) names the
--                                template's version and takes its overdue rule, its finish and its canvas's sections —
--                                one transaction. The stages are the ones sent: New Project lays the template's out and
--                                they may be changed there before the task is made.
--   mkt_task_create              keeps what a template's field carries: its id, its section, a table's preset rows and
--                                its columns' own stage / required / PIC; the stage's key (sid) the columns name; as many
--                                fields (100) and columns (12) as a canvas holds. Sent without them: kept as before.
--   mkt_run_make                 a run opened later carries its series' template.
--
-- Statements swapped in PRODUCTION's bodies (read 2026-12-23: md5(prosrc) mkt_task_create
-- 351b8391ebc43bd4edb12002349dce09, mkt_run_make a68233fe9ac42b04176323bd2484841b, mkt_quick_field_extras
-- ad468663b35467fb1b9745ef9e1f90d6 = 20261220160000's). Each must be there exactly once, else this stops. Safe to run
-- twice. PGlite: tests/member-sql/validate-marketing-task-template.mjs.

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

-- ── A field as a template carries it ─────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.mkt_quick_field_extras(p_f jsonb, p_type text, p_label text, p_where text)
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
DECLARE
  v_out jsonb := coalesce((SELECT jsonb_object_agg(x.key, x.value)
                             FROM jsonb_each(public.mkt_field_extras(p_f, p_type, p_label, false, p_where, true)) x
                            WHERE p_f ? x.key AND jsonb_typeof(p_f -> x.key) <> 'null'), '{}'::jsonb);
  v_k   text;
BEGIN
  -- Its id and its section on the canvas (mig 20261224100000).
  FOREACH v_k IN ARRAY ARRAY['id', 'section', 'sectionTitle'] LOOP
    IF jsonb_typeof(p_f -> v_k) = 'string' AND p_f ->> 'id' ~ '^[A-Za-z0-9_-]{1,40}$' AND btrim(p_f ->> v_k) <> '' THEN
      v_out := v_out || jsonb_build_object(v_k, left(btrim(p_f ->> v_k), 120));
    END IF;
  END LOOP;
  -- A table's preset rows: a text a cell.
  IF p_type = 'Table' AND jsonb_typeof(p_f -> 'rows') = 'array' AND jsonb_array_length(p_f -> 'rows') > 0 THEN
    IF jsonb_array_length(p_f -> 'rows') > 200 OR octet_length((p_f -> 'rows')::text) > 60000
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_f -> 'rows') r WHERE jsonb_typeof(r) <> 'array') THEN
      RAISE EXCEPTION '%: "%" — its rows cannot be kept.', p_where, p_label USING ERRCODE = '22023';
    END IF;
    v_out := v_out || jsonb_build_object('rows', (
      SELECT jsonb_agg((SELECT coalesce(jsonb_agg(CASE WHEN jsonb_typeof(c.v) = 'string' THEN c.v ELSE '""'::jsonb END ORDER BY c.n), '[]'::jsonb)
                          FROM jsonb_array_elements(r.v) WITH ORDINALITY AS c(v, n)) ORDER BY r.n)
        FROM jsonb_array_elements(p_f -> 'rows') WITH ORDINALITY AS r(v, n)));
  END IF;
  RETURN v_out;
END
$fn$;
REVOKE ALL ON FUNCTION public.mkt_quick_field_extras(jsonb, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_quick_field_extras(jsonb, text, text, text) TO service_role;

-- A table's column as sent: its name and kind, and what a template says of it — its id, the stage that fills it in,
-- required, shown to the PIC.
CREATE OR REPLACE FUNCTION public.mkt_quick_col(p_c jsonb)
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
BEGIN
  RETURN jsonb_build_object('name', btrim(p_c ->> 'name'), 'type', p_c ->> 'type')
    || CASE WHEN p_c ->> 'id' ~ '^[A-Za-z0-9_-]{1,40}$' THEN jsonb_build_object('id', p_c ->> 'id') ELSE '{}'::jsonb END
    || CASE WHEN p_c ->> 'stage' ~ '^[A-Za-z0-9_-]{1,40}$' THEN jsonb_build_object('stage', p_c ->> 'stage') ELSE '{}'::jsonb END
    || CASE WHEN jsonb_typeof(p_c -> 'req') = 'boolean' THEN jsonb_build_object('req', p_c -> 'req') ELSE '{}'::jsonb END
    || CASE WHEN jsonb_typeof(p_c -> 'pic') = 'boolean' THEN jsonb_build_object('pic', p_c -> 'pic') ELSE '{}'::jsonb END;
END
$fn$;
REVOKE ALL ON FUNCTION public.mkt_quick_col(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_quick_col(jsonb) TO service_role;

SELECT pg_temp.swap_check('public.mkt_task_create(uuid,text,text,text,text,jsonb,jsonb,uuid,jsonb,jsonb)',
  $q$jsonb_array_length(v_st -> 'form') > 20 THEN
        RAISE EXCEPTION 'Stage %: at most 20 fields.'$q$,
  $q$jsonb_array_length(v_st -> 'form') > 100 THEN
        RAISE EXCEPTION 'Stage %: at most 100 fields.'$q$);
SELECT pg_temp.swap_check('public.mkt_task_create(uuid,text,text,text,text,jsonb,jsonb,uuid,jsonb,jsonb)',
  $q$jsonb_array_length(v_f -> 'cols') NOT BETWEEN 1 AND 8 THEN
            RAISE EXCEPTION 'Stage %: a table has 1 to 8 columns.'$q$,
  $q$jsonb_array_length(v_f -> 'cols') NOT BETWEEN 1 AND 12 THEN
            RAISE EXCEPTION 'Stage %: a table has 1 to 12 columns.'$q$);
SELECT pg_temp.swap_check('public.mkt_task_create(uuid,text,text,text,text,jsonb,jsonb,uuid,jsonb,jsonb)',
  $q$(SELECT jsonb_agg(jsonb_build_object('name', btrim(c ->> 'name'), 'type', c ->> 'type')) FROM$q$,
  $q$(SELECT jsonb_agg(public.mkt_quick_col(c)) FROM$q$);
-- The stage's key, which a table's columns name.
SELECT pg_temp.swap_check('public.mkt_task_create(uuid,text,text,text,text,jsonb,jsonb,uuid,jsonb,jsonb)',
  $q$v_clean := v_clean || jsonb_build_array(jsonb_build_object('name', v_name,$q$,
  $q$v_clean := v_clean || jsonb_build_array(jsonb_build_object('name', v_name,
                 'sid', CASE WHEN v_st ->> 'sid' ~ '^[A-Za-z0-9_-]{1,40}$' THEN v_st ->> 'sid' END,$q$);
SELECT pg_temp.swap_check('public.mkt_task_create(uuid,text,text,text,text,jsonb,jsonb,uuid,jsonb,jsonb)',
  $q$'picText', x.st -> 'picText')), -- Waiting for the PIC (②a-4): every stage planned$q$,
  $q$'picText', x.st -> 'picText', 'sid', x.st -> 'sid')),
           -- Waiting for the PIC (②a-4): every stage planned$q$);
SELECT pg_temp.swap_check('public.mkt_task_create(uuid,text,text,text,text,jsonb,jsonb,uuid,jsonb,jsonb)',
  $q$'picText', x.st -> 'picText')), 'planned'$q$,
  $q$'picText', x.st -> 'picText', 'sid', x.st -> 'sid')), 'planned'$q$);

-- ── A run opened later carries its series' template ──────────────────────────────────────────────────────────────
SELECT pg_temp.swap_check('public.mkt_run_make(uuid,integer,date)',
  $q$series_id, run_no, starts_on, created_by)$q$,
  $q$series_id, run_no, starts_on, created_by,
                                   workflow_id, workflow_version, workflow_name, overdue, finish, canvas_def)$q$);
SELECT pg_temp.swap_check('public.mkt_run_make(uuid,integer,date)',
  $q$v_s.created_by) RETURNING id INTO v_id;$q$,
  $q$v_s.created_by,
          v_s.workflow_id, v_s.workflow_version, v_s.workflow_name, v_s.overdue, v_s.finish, v_s.canvas_def)
  RETURNING id INTO v_id;$q$);

-- ── New Project's templates ──────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.mkt_workflow_picker()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.create'], 'Starting a task is not open to your account.');
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object('id', w.id, 'name', w.tname, 'emoji', w.emoji, 'category', w.action, 'note', w.note,
                                        'version', v.version, 'stages', v.stages, 'canvas', v.canvas)
           ORDER BY lower(w.action), lower(w.tname), w.id)
      FROM public.mkt_workflows w
      JOIN public.mkt_workflow_versions v ON v.workflow_id = w.id AND v.version = w.version
     WHERE w.version > 0), '[]'::jsonb);
END
$fn$;
REVOKE ALL ON FUNCTION public.mkt_workflow_picker() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_workflow_picker() TO authenticated;

CREATE OR REPLACE FUNCTION public.mkt_task_from_template(p_workflow uuid, p_version integer, p_subsidiary uuid, p_kind text,
  p_title text, p_q_type text, p_brief text, p_stages jsonb, p_recur jsonb DEFAULT NULL, p_source uuid DEFAULT NULL,
  p_minutes jsonb DEFAULT NULL, p_pic jsonb DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_w    public.mkt_workflows;
  v_v    public.mkt_workflow_versions;
  v_made jsonb;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.create'], 'Starting a task is not open to your account.');
  SELECT * INTO v_w FROM public.mkt_workflows WHERE id = p_workflow;
  SELECT * INTO v_v FROM public.mkt_workflow_versions WHERE workflow_id = p_workflow AND version = p_version;
  IF v_w.id IS NULL OR v_v.workflow_id IS NULL THEN
    RAISE EXCEPTION 'That workflow template is not there any more — pick another.' USING ERRCODE = '22023';
  END IF;
  v_made := public.mkt_task_create(p_subsidiary, p_kind, p_title, p_q_type, p_brief, p_stages, p_recur, p_source, p_minutes, p_pic);
  -- The task — or the series and the runs it has opened.
  UPDATE public.mkt_projects
     SET workflow_id = v_v.workflow_id, workflow_version = v_v.version, workflow_name = left(v_w.action || ' · ' || v_w.tname, 120),
         overdue = CASE WHEN jsonb_typeof(v_v.overdue) = 'object' THEN v_v.overdue END,
         finish = CASE WHEN jsonb_typeof(v_v.finish) = 'object' THEN v_v.finish END,
         canvas_def = v_v.canvas
   WHERE id = (v_made ->> 'id')::uuid OR series_id = (v_made ->> 'id')::uuid;
  RETURN v_made;
END
$fn$;
REVOKE ALL ON FUNCTION public.mkt_task_from_template(uuid, integer, uuid, text, text, text, text, jsonb, jsonb, uuid, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_task_from_template(uuid, integer, uuid, text, text, text, text, jsonb, jsonb, uuid, jsonb, jsonb) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
