-- Marketing — the canvas written like a document, and options added on a task (2026-12-20).
--
--   1. "那个 Canvas 里面可以像 Notion 那样比较 flexi 一点": a canvas's Note may be a block (`block` {kind, text, body}:
--      text, headings, lists, toggles, a callout, a divider, a plain table, a link, another stage's table) — kept by
--      mkt_field_extras, so it follows the canvas to the version and the task. 100 lines a section (it was 20).
--   2. "开Task的时候，预设的Select不能用，不能预设，后期也补不了": mkt_stage_option_add — an option added to a choice on a
--      task, by its stage's person or a manager. That task's alone; a shared list's goes on its list as before.
--
-- mkt_canvas_check, mkt_field_extras: statements swapped in PRODUCTION's bodies (read 2026-12-20: md5(prosrc)
-- 1ac55ce934cb1fce48c3b2cdd652d99d, f9dd9a976d85b4f86fa07f41bee58db2). Safe to run twice.
-- PGlite: tests/member-sql/validate-marketing-canvas-blocks.mjs.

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

SELECT pg_temp.swap_check('public.mkt_canvas_check(jsonb,text[],boolean)',
  $q$'[]'::jsonb)) > 20 THEN RAISE EXCEPTION '%: at most 20 fields.', v_where$q$,
  $q$'[]'::jsonb)) > 100 THEN
      RAISE EXCEPTION '%: at most 100 lines.', v_where$q$);

SELECT pg_temp.swap_check('public.mkt_field_extras(jsonb,text,text,boolean,text,boolean)',
  $q$RETURN v_out;$q$,
  $q$-- A note that is a block of the page (2026-12-20): its kind, its words whole and what it holds.
  IF p_type = 'Note' AND jsonb_typeof(p_f -> 'block') = 'object' THEN
    IF coalesce(p_f -> 'block' ->> 'kind', '') NOT IN ('text', 'h1', 'h2', 'bullet', 'number', 'toggle', 'toggle1', 'toggle2',
                                                       'callout', 'divider', 'table', 'link', 'sync') THEN
      RAISE EXCEPTION '%: a block of a kind it cannot hold.', p_where USING ERRCODE = '22023';
    END IF;
    IF length(coalesce(p_f -> 'block' ->> 'text', '')) > 2000 OR length(coalesce(p_f -> 'block' ->> 'body', '')) > 8000 THEN
      RAISE EXCEPTION '%: a block is too long — split it in two.', p_where USING ERRCODE = '22023';
    END IF;
    v_out := v_out || jsonb_build_object('block', jsonb_build_object('kind', p_f -> 'block' ->> 'kind',
      'text', coalesce(p_f -> 'block' ->> 'text', ''), 'body', coalesce(p_f -> 'block' ->> 'body', '')));
  END IF;
  RETURN v_out;$q$);

-- An option added to a choice on a task: its stage's person, or a manager; the stage not done, the task open.
CREATE OR REPLACE FUNCTION public.mkt_stage_option_add(p_project uuid, p_stage integer, p_field text, p_option text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_me   uuid := public.mkt_me_staff();
  v_p    public.mkt_projects;
  v_s    public.mkt_stages;
  v_o    text := btrim(regexp_replace(coalesce(p_option, ''), '\s+', ' ', 'g'));
  v_f    jsonb;
  v_pos  integer;
  v_opts jsonb;
  v_was  text;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Working on a stage is not open to your account.');
  v_p := public.mkt_open_project(p_project);
  SELECT * INTO v_s FROM public.mkt_stages WHERE project_id = v_p.id AND idx = p_stage FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That stage is not there.' USING ERRCODE = '22023';
  END IF;
  IF v_me IS NULL OR v_s.owner_staff IS DISTINCT FROM v_me THEN
    PERFORM public.mkt_need(ARRAY['marketing.manage'], 'This stage is not yours.');
  END IF;
  IF v_s.status = 'done' THEN
    RAISE EXCEPTION 'This stage is done.' USING ERRCODE = '22023';
  END IF;
  IF length(v_o) NOT BETWEEN 1 AND 40 THEN
    RAISE EXCEPTION 'An option is 1 to 40 characters.' USING ERRCODE = '22023';
  END IF;
  SELECT t.f, t.n::integer - 1 INTO v_f, v_pos
    FROM jsonb_array_elements(coalesce(v_s.spec -> 'form', '[]'::jsonb)) WITH ORDINALITY AS t(f, n)
   WHERE t.f ->> 'type' IN ('Select', 'Multi-select') AND (t.f ->> 'id' = p_field OR t.f ->> 'label' = p_field)
   ORDER BY (t.f ->> 'id' IS NOT DISTINCT FROM p_field) DESC, t.n LIMIT 1;
  IF v_f IS NULL THEN
    RAISE EXCEPTION 'That choice is not this stage''s.' USING ERRCODE = '22023';
  END IF;
  IF coalesce(v_f ->> 'list', '') <> '' THEN
    RAISE EXCEPTION 'Its options are a shared list''s.' USING ERRCODE = '22023';
  END IF;
  v_opts := CASE WHEN jsonb_typeof(v_f -> 'opts') = 'array' THEN v_f -> 'opts' ELSE '[]'::jsonb END;
  SELECT x INTO v_was FROM jsonb_array_elements_text(v_opts) x WHERE lower(x) = lower(v_o) LIMIT 1;
  IF v_was IS NOT NULL THEN
    RETURN v_was;
  END IF;
  IF jsonb_array_length(v_opts) >= 30 THEN
    RAISE EXCEPTION 'A choice has at most 30 options.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.mkt_stages SET spec = jsonb_set(spec, ARRAY['form', v_pos::text, 'opts'], v_opts || to_jsonb(v_o), true)
   WHERE project_id = v_p.id AND idx = v_s.idx;
  PERFORM public.mkt_log(v_p.id, 'option added', v_s.idx, v_s.name, v_f ->> 'label', v_o);
  RETURN v_o;
END
$fn$;
REVOKE ALL ON FUNCTION public.mkt_stage_option_add(uuid, integer, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_stage_option_add(uuid, integer, text, text) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
