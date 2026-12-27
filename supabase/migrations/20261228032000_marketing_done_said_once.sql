-- 20261228032000_marketing_done_said_once.sql
-- 2026-12-28 — Marketing View v2, after Loo's live test (his B9): "通知里名字写两次。" Only one notice did: a task that is finished said its name in its
-- title ("🏁 Done: Reel sofa swap") and again under it ("TSK-CAR-2612-004 · Reel sofa swap"), in the bell and on the phone. The title says
-- what happened, the line under it which task it is, as every other notice does. (The bell says those already sent the same way: noticeWords,
-- lib/marketing/shell.ts.)
--
-- By two statements swapped (pg_temp.swap_check — whitespace-blind, exactly once) in production's body (md5(prosrc) without \r, read 2026-12-28):
--   mkt_advance(uuid)   9e83881805ef800b72efa6bf46d9dad9
-- Safe to run twice. PGlite: tests/member-sql/validate-marketing-done-said-once.mjs.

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

-- Whoever its workflow tells.
SELECT pg_temp.swap_check('public.mkt_advance(uuid)',
  $old$PERFORM public.mkt_notify(v_who, v_p.id, left('🏁 Done: ' || v_p.title, 200), v_p.track_id || ' · ' || v_p.title, 'done');
        v_n := v_n + 1;
        v_told := v_told || v_who;$old$,
  $new$PERFORM public.mkt_notify(v_who, v_p.id, '🏁 Done', v_p.track_id || ' · ' || v_p.title, 'done');
        v_n := v_n + 1;
        v_told := v_told || v_who;$new$);
-- Whoever was asked to be told on the task itself (Notify when done).
SELECT pg_temp.swap_check('public.mkt_advance(uuid)',
  $old$PERFORM public.mkt_notify(v_who, v_p.id, left('🏁 Done: ' || v_p.title, 200), v_p.track_id || ' · ' || v_p.title, 'done');
      v_n := v_n + 1;
    END LOOP;$old$,
  $new$PERFORM public.mkt_notify(v_who, v_p.id, '🏁 Done', v_p.track_id || ' · ' || v_p.title, 'done');
      v_n := v_n + 1;
    END LOOP;$new$);

COMMIT;
