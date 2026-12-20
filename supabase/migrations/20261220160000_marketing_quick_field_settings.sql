-- 2026-12-20 — A quick or recurring task's fields keep their settings (the user, of New Project's greyed *Canvas
-- template* tab: "有些功能还没有 Active … 点不到"). Until now mkt_task_create kept a field's name and kind only, so a
-- choice had no options to pick from. Now what New Project sends of a field's settings is kept, as a workflow's canvas
-- keeps them (mkt_field_extras): required before its stage is handed in, seen by the PIC, a date on the calendar, a
-- choice's options or its shared list. Only what is sent — a field sent without any is kept exactly as before. Read
-- already by mkt_stage_missing, mkt_board's dates, the PIC's page and the task page.
--
-- Two statements of PRODUCTION's body swapped (read 2026-12-20: md5(prosrc) c0ae191f9de9cb79a2767e8b60537bc7), by the
-- Workflow Builder 2a's way: each must be there exactly once, else the migration stops. Safe to run twice.

BEGIN;

CREATE OR REPLACE FUNCTION public.mkt_quick_field_extras(p_f jsonb, p_type text, p_label text, p_where text)
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
BEGIN
  RETURN coalesce((SELECT jsonb_object_agg(x.key, x.value)
                     FROM jsonb_each(public.mkt_field_extras(p_f, p_type, p_label, false, p_where, true)) x
                    WHERE p_f ? x.key AND jsonb_typeof(p_f -> x.key) <> 'null'), '{}'::jsonb);
END
$fn$;
REVOKE ALL ON FUNCTION public.mkt_quick_field_extras(jsonb, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_quick_field_extras(jsonb, text, text, text) TO service_role;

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

SELECT pg_temp.swap_check('public.mkt_task_create(uuid,text,text,text,text,jsonb,jsonb,uuid,jsonb,jsonb)',
  $q$FROM jsonb_array_elements(v_f -> 'cols') c)));$q$,
  $q$FROM jsonb_array_elements(v_f -> 'cols') c)) || public.mkt_quick_field_extras(v_f, 'Table', v_label, 'Stage ' || (i + 1)));$q$);
SELECT pg_temp.swap_check('public.mkt_task_create(uuid,text,text,text,text,jsonb,jsonb,uuid,jsonb,jsonb)',
  $q$v_form := v_form || jsonb_build_array(jsonb_build_object('label', v_label, 'type', v_f ->> 'type'));$q$,
  $q$v_form := v_form || jsonb_build_array(jsonb_build_object('label', v_label, 'type', v_f ->> 'type')
                      || public.mkt_quick_field_extras(v_f, v_f ->> 'type', v_label, 'Stage ' || (i + 1)));$q$);

COMMIT;
