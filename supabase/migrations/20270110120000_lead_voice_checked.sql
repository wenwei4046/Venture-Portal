-- ═══ Lead View: what a person put right in a voice note counts (the user, 2 Jan 2027, shown both ways by an example, a colleague who puts 9 feet right
-- to 6: "Go with b") ═══
-- A size, a price or a phone number that one of us listened to and put right is as good as typed: the AI does not ask the customer about it again. What
-- nobody put right in the same voice note is still asked back.
--
-- What the AI, an opened chat and the AI connector read of a voice note carries its words as the machine had written them too (`heard`, mig
-- 20270110110000), where a person put them right: the app sees from the two what is theirs (src/lib/leads/voice/for-ai.ts). Any other voice is handed over
-- as it was. Safe to run twice. PGlite: tests/member-sql/validate-lead-voice.mjs.
BEGIN;

CREATE OR REPLACE FUNCTION pg_temp.swap_n(p_sig regprocedure, p_old text, p_new text, p_times integer DEFAULT 1)
RETURNS void LANGUAGE plpgsql AS $fn$
DECLARE
  v_src text := (SELECT prosrc FROM pg_proc WHERE oid = p_sig);
  v_n   integer;
BEGIN
  IF strpos(v_src, p_new) > 0 THEN RETURN; END IF;
  v_n := (length(v_src) - length(replace(v_src, p_old, ''))) / length(p_old);
  IF v_n <> p_times THEN
    RAISE EXCEPTION '%: its statement is there % times, not % — production changed since this migration was written', p_sig, v_n, p_times;
  END IF;
  EXECUTE replace(pg_get_functiondef(p_sig), p_old, p_new);
END
$fn$;

SELECT pg_temp.swap_n('public.lead_thread(uuid)'::regprocedure,
  $q$(SELECT jsonb_build_object('label', w.label, 'words', w.words) FROM$q$,
  $q$(SELECT jsonb_strip_nulls(jsonb_build_object('label', w.label, 'words', w.words, 'heard', w.heard)) FROM$q$);
SELECT pg_temp.swap_n('public.lead_ai_context(uuid)'::regprocedure,
  $q$(SELECT jsonb_build_object('label', w.label, 'words', w.words) FROM$q$,
  $q$(SELECT jsonb_strip_nulls(jsonb_build_object('label', w.label, 'words', w.words, 'heard', w.heard)) FROM$q$);
-- The same customer's other chats: one that was put right comes whole, for of two texts that were cut nobody can say what is different at their ends.
SELECT pg_temp.swap_n('public.lead_ai_earlier(uuid)'::regprocedure,
  $q$(SELECT jsonb_build_object('label', w.label, 'words', left(w.words, 500)) FROM$q$,
  $q$(SELECT jsonb_strip_nulls(jsonb_build_object('label', w.label, 'words', CASE WHEN w.heard IS NULL THEN left(w.words, 500) ELSE w.words END, 'heard', w.heard)) FROM$q$);

COMMIT;

NOTIFY pgrst, 'reload schema';
