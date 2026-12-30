-- 20261231060000_marketing_own_stage_passed_on.sql
-- 2026-12-31 — Marketing › a task (the user, asked whether staff too may give a whole stage to somebody: "yes, let everyone assign the whole stage too"). Whoever has a stage
-- passes it on themselves, the one in hand and those to come; a manager passes on anybody's, as before. One that waits for its yes stays with whoever handed it in, but for a manager.
--
-- By statements swapped in production's body (md5(prosrc) without \r, read 2026-12-31): mkt_stage_reassign(uuid,integer,uuid,text) ac0d3cfc116f73281a2be09d63ab4a72.
-- Safe to run twice. PGlite: tests/member-sql/validate-marketing-own-stage.mjs.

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

SELECT pg_temp.swap_check('public.mkt_stage_reassign(uuid,integer,uuid,text)',
  $q$PERFORM public.mkt_need(ARRAY['marketing.manage'], 'Reassigning a stage is the manager''s.');$q$,
  $q$PERFORM public.mkt_need(ARRAY['marketing.edit', 'marketing.manage'], 'Working on a stage is not open to your account.');$q$);
SELECT pg_temp.swap_check('public.mkt_stage_reassign(uuid,integer,uuid,text)',
  $q$RAISE EXCEPTION 'That stage is not there.' USING ERRCODE = 'P0002';
  END IF;$q$,
  $q$RAISE EXCEPTION 'That stage is not there.' USING ERRCODE = 'P0002';
  END IF;
  -- Whoever has it, or a manager (31 Dec 2026).
  IF NOT coalesce(public.has_any_action(ARRAY['marketing.manage']), false) THEN
    IF public.mkt_me_staff() IS NULL OR v_s.owner_staff IS DISTINCT FROM public.mkt_me_staff() THEN
      RAISE EXCEPTION 'Only whoever has this stage, or Marketing''s managers, may pass it on.' USING ERRCODE = '42501';
    END IF;
    IF v_s.status = 'review' THEN
      RAISE EXCEPTION '% waits for its approval now.', v_s.name USING ERRCODE = '22023';
    END IF;
  END IF;$q$);

COMMIT;
