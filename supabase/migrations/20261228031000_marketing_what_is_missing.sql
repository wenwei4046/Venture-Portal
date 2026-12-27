-- 20261228031000_marketing_what_is_missing.sql
-- 2026-12-28 — Marketing View v2, after Loo's live test (his A3 and A4): what still has to be filled in before a stage is handed on.
--
-- A3. "Post link 乱打字也可以 Done … 不是 https:// 的 link 就不能交，页面和 database 都要挡，并写清楚为什么。" A thing asked for as a link was
--     taken with any words in it. It has to be one now: https, a place, no blank.
-- A4. "Sub-task 的 table 有空格也能 approve，之后 parent 卡住 … sub-task 和 parent 用同一个规则，在 sub-task 交的时候就挡，并写明是哪一行、
--     哪一格。" A table's columns say which stage fills them in; a sub-task did not say which stage it is of, so none of them was asked for.
--
--   mkt_is_link(text)             a link as it may be handed in                                   (nobody's to call; as isLink, lib/marketing/tasks.ts)
--   mkt_table_gaps(f, rows, sid)  the cells of a table still to be filled in, by row and column    (nobody's to call)
--   mkt_stage_missing(spec, work) whole again: what is missing in words — "Post link (a link, starting with https://)",
--                                 "Shot list (row 2, Time and 2 more)" — as the page says it before it is sent (missingWork). Both are held to
--                                 one list of cases: tests/member-sql/marketing-missing.json.
--   mkt_subtask_asks(sub-task)    what a sub-task is asked for, and the stage it is of: mkt_subtask_deliver, mkt_subtask_save, mkt_space_work
--   mkt_post_mark, mkt_work_keep  a post marked posted, a link kept on a stage: https too (none on production is http)
--
-- From production's bodies (md5(prosrc) without \r, read 2026-12-28):
--   mkt_stage_missing(jsonb,jsonb)   7a353607d7e2492f402627fc076ecb6b
--   mkt_subtask_deliver(uuid)        7d2dce4d7452d2df4d6639478641e6de
--   mkt_subtask_save(uuid,jsonb)     f64653cbc66b50bea0b0660880e4a152
--   mkt_space_work(uuid,date)        22a179bb64c54df8d12750b3ca937943
--   mkt_post_mark(uuid,integer,text,text)   29fe70383c772d8e42e3a037d9ad2e02
--   mkt_work_keep(jsonb,jsonb,jsonb,jsonb,text,uuid,integer,uuid)   07247007416224bd2e9b797977ac5828
-- Safe to run twice. PGlite: tests/member-sql/validate-marketing-what-is-missing.mjs.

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

-- ── What is missing, and where ───────────────────────────────────────────────────────────────────

-- It is written whole below: only over the body it was written from (or its own).
DO $do$
BEGIN
  IF to_regprocedure('public.mkt_table_gaps(jsonb,jsonb,text)') IS NULL
     AND (SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc WHERE oid = 'public.mkt_stage_missing(jsonb,jsonb)'::regprocedure) <> '7a353607d7e2492f402627fc076ecb6b' THEN
    RAISE EXCEPTION 'mkt_stage_missing(jsonb,jsonb): production changed since this migration was written';
  END IF;
END
$do$;

CREATE OR REPLACE FUNCTION public.mkt_is_link(p_words text)
RETURNS boolean
LANGUAGE sql IMMUTABLE
SET search_path = public
AS $fn$
  SELECT coalesce(btrim(p_words) ~* '^https://[^[:space:]/?#.]+(\.[^[:space:]/?#.]+)+([/?#][^[:space:]]*)?$', false)
$fn$;

CREATE OR REPLACE FUNCTION public.mkt_table_gaps(p_field jsonb, p_rows jsonb, p_sid text)
RETURNS text[]
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
DECLARE
  v_came  jsonb := CASE WHEN jsonb_typeof(p_field -> 'rows') = 'array' THEN p_field -> 'rows' ELSE '[]'::jsonb END;
  v_cols  jsonb := CASE WHEN jsonb_typeof(p_field -> 'cols') = 'array' THEN p_field -> 'cols' ELSE '[]'::jsonb END;
  v_n     integer := jsonb_array_length(v_came);
  -- Its template wrote a name in the first cell of every row: a row is called by it, else by its number.
  v_named boolean := v_n > 0 AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_came) r WHERE btrim(coalesce(r ->> 0, '')) = '');
BEGIN
  RETURN coalesce((
    SELECT array_agg(CASE WHEN v_named AND btrim(coalesce(x.r ->> 0, '')) <> '' THEN left(btrim(x.r ->> 0), 40) ELSE 'row ' || x.n END
                     || ', ' || coalesce(nullif(btrim(c.col ->> 'name'), ''), 'Column ' || c.o) ORDER BY x.n, c.o)
      FROM (SELECT g.n, coalesce(p_rows -> (g.n - 1), '[]'::jsonb) AS r FROM generate_series(1, greatest(jsonb_array_length(p_rows), v_n)) g(n)) x
     CROSS JOIN LATERAL jsonb_array_elements(v_cols) WITH ORDINALITY c(col, o)
     WHERE btrim(coalesce(x.r ->> (c.o::integer - 1), '')) = ''
       -- A row added and left empty is nothing yet.
       AND (x.n <= v_n OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(x.r) w WHERE btrim(w) <> ''))
       AND CASE WHEN p_field ? 'req'
                -- The columns marked, that this stage fills in.
                THEN c.col -> 'req' = 'true'::jsonb AND coalesce(c.col ->> 'stage', '') IN ('', coalesce(p_sid, ''))
                -- A table of the task's own marks none: every cell of the rows it came with.
                ELSE x.n <= v_n END), '{}');
END
$fn$;

CREATE OR REPLACE FUNCTION public.mkt_stage_missing(p_spec jsonb, p_work jsonb)
RETURNS text[]
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
DECLARE
  c_link   CONSTANT text := ' (a link, starting with https://)';
  v_form   jsonb := CASE WHEN jsonb_typeof(p_spec -> 'form') = 'array' THEN p_spec -> 'form' ELSE '[]'::jsonb END;
  v_vals   jsonb := CASE WHEN jsonb_typeof(p_work -> 'vals') = 'object' THEN p_work -> 'vals' ELSE '{}'::jsonb END;
  v_links  jsonb := CASE WHEN jsonb_typeof(p_work -> 'links') = 'array' THEN p_work -> 'links' ELSE '[]'::jsonb END;
  v_files  jsonb := CASE WHEN jsonb_typeof(p_work -> 'files') = 'array' THEN p_work -> 'files' ELSE '[]'::jsonb END;
  v_out    text[] := '{}';
  v_inputs integer := 0;
  v_gaps   text[];
  f        jsonb;
  v        jsonb;
  v_name   text;
BEGIN
  FOR f IN SELECT x FROM jsonb_array_elements(v_form) x LOOP
    CONTINUE WHEN f ->> 'type' = 'Note';
    v_inputs := v_inputs + 1;
    v_name := f ->> 'label';
    v := v_vals -> v_name;
    IF f ->> 'type' = 'Table' THEN
      v := CASE WHEN jsonb_typeof(v -> 'rows') = 'array' THEN v -> 'rows' ELSE '[]'::jsonb END;
      -- Nothing in it at all: not filled in, or — where nobody has to — not begun.
      IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v) r, jsonb_array_elements_text(r) c WHERE btrim(c) <> '') THEN
        v_out := CASE WHEN f -> 'req' = 'false'::jsonb THEN v_out ELSE v_out || v_name END;
        CONTINUE;
      END IF;
      v_gaps := public.mkt_table_gaps(f, v, p_spec ->> 'sid');
      IF cardinality(v_gaps) > 0 THEN
        v_out := v_out || (v_name || ' (' || v_gaps[1] || CASE WHEN cardinality(v_gaps) > 1 THEN ' and ' || cardinality(v_gaps) - 1 || ' more' ELSE '' END || ')');
      END IF;
      CONTINUE;
    END IF;
    -- A File field: a file of its own does (②b-2e).
    CONTINUE WHEN f ->> 'type' = 'File' AND EXISTS (SELECT 1 FROM jsonb_array_elements(v_files) x WHERE x ->> 'field' = v_name);
    IF v IS NULL OR v IN ('null'::jsonb, '[]'::jsonb) OR (jsonb_typeof(v) = 'string' AND btrim(v #>> '{}') = '') THEN
      -- A field its template marks not required is never asked for (②b-2a: a template's fields carry req).
      v_out := CASE WHEN f -> 'req' = 'false'::jsonb THEN v_out ELSE v_out || v_name END;
    ELSIF (f ->> 'ask' = 'link' OR f ->> 'type' = 'File') AND NOT public.mkt_is_link(v #>> '{}') THEN
      v_out := v_out || (v_name || c_link);
    END IF;
  END LOOP;
  IF v_inputs = 0 AND btrim(coalesce(p_work ->> 'notes', '')) = '' AND jsonb_array_length(v_links) = 0 AND jsonb_array_length(v_files) = 0 THEN
    v_out := v_out || 'a note, a file or a link'::text;
  END IF;
  RETURN v_out;
END
$fn$;

-- ── A sub-task is asked for what its stage asks for ──────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.mkt_subtask_asks(p_sub public.mkt_subtasks)
RETURNS jsonb
LANGUAGE sql STABLE
SET search_path = public
AS $fn$
  SELECT public.mkt_subtask_spec(p_sub.ask)
         || jsonb_build_object('sid', (SELECT s.spec ->> 'sid' FROM public.mkt_stages s WHERE s.project_id = p_sub.project_id AND s.idx = p_sub.stage_idx))
$fn$;

SELECT pg_temp.swap_check('public.mkt_subtask_deliver(uuid)',
  $old$v_missing := public.mkt_stage_missing(public.mkt_subtask_spec(v_t.ask), v_t.work);$old$,
  $new$v_missing := public.mkt_stage_missing(public.mkt_subtask_asks(v_t), v_t.work);$new$);
SELECT pg_temp.swap_check('public.mkt_subtask_save(uuid,jsonb)',
  $old$v_spec := public.mkt_subtask_spec(v_t.ask);$old$,
  $new$v_spec := public.mkt_subtask_asks(v_t);$new$);
SELECT pg_temp.swap_check('public.mkt_space_work(uuid,date)',
  $old$to_jsonb(public.mkt_stage_missing(public.mkt_subtask_spec(t.ask), t.work))$old$,
  $new$to_jsonb(public.mkt_stage_missing(public.mkt_subtask_asks(t), t.work))$new$);

-- ── Every link that is handed in ─────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_post_mark(uuid,integer,text,text)',
  $old$IF v_link !~* '^https?://[^[:space:]]+$' OR length(v_link) > 500 THEN
    RAISE EXCEPTION 'The post''s link: https://… — at most 500 characters.' USING ERRCODE = '22023';$old$,
  $new$IF NOT public.mkt_is_link(v_link) OR length(v_link) > 500 THEN
    RAISE EXCEPTION 'The post''s link starts with https:// (at most 500 characters).' USING ERRCODE = '22023';$new$);
SELECT pg_temp.swap_check('public.mkt_work_keep(jsonb,jsonb,jsonb,jsonb,text,uuid,integer,uuid)',
  $old$IF coalesce(v_l ->> 'url', '') !~* '^https?://[^\s]+$' OR length(v_l ->> 'url') > 500 THEN$old$,
  $new$IF NOT public.mkt_is_link(v_l ->> 'url') OR length(v_l ->> 'url') > 500 THEN$new$);

REVOKE ALL ON FUNCTION public.mkt_is_link(text), public.mkt_table_gaps(jsonb, jsonb, text), public.mkt_stage_missing(jsonb, jsonb), public.mkt_subtask_asks(public.mkt_subtasks)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_is_link(text), public.mkt_table_gaps(jsonb, jsonb, text), public.mkt_stage_missing(jsonb, jsonb), public.mkt_subtask_asks(public.mkt_subtasks) TO service_role;

COMMIT;
