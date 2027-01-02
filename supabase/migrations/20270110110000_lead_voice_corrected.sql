-- ═══ Lead View: a voice note's words put right (the user, 2 Jan 2027: "for the 虚线, i want can right click then put correction for nino, then elevenlab
-- will learn"; told that ElevenLabs learns from nobody, but is sent a list of words to listen for: "1 and 2 ok") ═══
--   lead_media_words.heard, fixed_by_name, fixed_at   what the machine had written, who put it right and when. Empty: nobody did.
--   lead_voice_correct    the words of one voice as a person heard them; and, where they say so, a word for our own list (lead_voice_settings.own_words),
--                         which ElevenLabs is sent with every voice after it.
--
-- The AI reads the words as they are now. A price, a size or a phone number is still asked back: it was said in a voice, not written.
-- Safe to run twice. PGlite: tests/member-sql/validate-lead-voice.mjs.
BEGIN;

ALTER TABLE public.lead_media_words
  ADD COLUMN IF NOT EXISTS heard text,
  ADD COLUMN IF NOT EXISTS fixed_by_name text,
  ADD COLUMN IF NOT EXISTS fixed_at timestamptz;
COMMENT ON COLUMN public.lead_media_words.heard IS 'A voice note''s words as ElevenLabs wrote them, kept when a person puts them right the first time. Empty: nobody did.';
SELECT public.audit_register('lead_media_words', 'Lead View photos and voices in words', 'Member services', '{}', 'none',
  p_reason => 'A record already: one note a photo or a voice, made by the AI. What a person puts right stands beside what was heard, with who and when.');

-- p_was: the words as that person saw them. p_listen: a word for our own list, or nothing. Handed back: the label and the words, and our list where it grew.
CREATE OR REPLACE FUNCTION public.lead_voice_correct(p_message bigint, p_was text, p_now text, p_listen text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  w        public.lead_media_words;
  v_chat   uuid;
  v_now    text := btrim(coalesce(p_now, ''));
  v_listen text := btrim(regexp_replace(coalesce(p_listen, ''), '[\s,，、;；⟦⟧]+', ' ', 'g'));
  v_own    text;
BEGIN
  PERFORM public.lead_need(ARRAY['leads.edit', 'leads.manage'], 'Putting a voice note right needs Lead View · Edit.');
  PERFORM public.tab_write_guard_sites(ARRAY['/leads|leads.edit', '/leads/settings|leads.manage']);
  -- A chat they may open (lead_thread).
  SELECT c.id INTO v_chat FROM public.lead_messages m JOIN public.lead_contacts c ON c.id = m.contact_id
   WHERE m.id = p_message AND (public.lead_my_brands() IS NULL OR c.brand_id = ANY (public.lead_my_brands()))
     AND public.lead_outlet_ok(public.lead_my_outlets(), c.outlet_by, c.outlet_id, c.ad_id);
  SELECT * INTO w FROM public.lead_media_words x WHERE x.message_id = p_message AND x.kind = 'voice' FOR UPDATE;
  IF v_chat IS NULL OR w.message_id IS NULL THEN
    RAISE EXCEPTION 'That voice note is gone.' USING ERRCODE = 'P0002';
  END IF;
  IF v_now = '' OR length(v_now) > 8000 OR w.label NOT IN ('ok', 'unclear') THEN
    RAISE EXCEPTION 'Nothing to put right.' USING ERRCODE = '22023';
  END IF;
  IF w.words IS DISTINCT FROM p_was THEN
    RAISE EXCEPTION 'Somebody put it right since you opened it. Close this and look again.' USING ERRCODE = 'PT409';
  END IF;
  IF v_now <> w.words THEN
    UPDATE public.lead_media_words SET words = v_now, heard = coalesce(heard, w.words), fixed_by_name = left(public.lead_actor_name(), 80), fixed_at = now(),
           -- Heard by a person, with nothing doubtful left in it.
           label = CASE WHEN strpos(v_now, '⟦') = 0 THEN 'ok' ELSE label END
     WHERE message_id = p_message RETURNING * INTO w;
    -- Whoever has the chat open reads it again (lead_voice_done).
    BEGIN
      PERFORM realtime.send(jsonb_build_object('chats', jsonb_build_array(v_chat)), 'words', 'leads:inbox', true);
    EXCEPTION WHEN others THEN
      RAISE WARNING 'lead_voice_correct: %', SQLERRM;
    END;
  END IF;
  -- Once, and only where there is room: the words are right either way.
  IF length(v_listen) BETWEEN 2 AND 49 THEN
    UPDATE public.lead_voice_settings s
       SET own_words = btrim(s.own_words || E'\n' || v_listen, E' \n'), updated_by_name = left(public.lead_actor_name(), 80), updated_at = now()
     WHERE s.id AND length(s.own_words) + 1 + length(v_listen) <= 2000
       AND NOT EXISTS (SELECT 1 FROM regexp_split_to_table(s.own_words, '[\n,，、;；]+') o(word) WHERE lower(btrim(o.word)) = lower(v_listen))
    RETURNING s.own_words INTO v_own;
  END IF;
  RETURN jsonb_strip_nulls(jsonb_build_object('label', w.label, 'words', w.words, 'ownWords', v_own));
END
$$;
COMMENT ON FUNCTION public.lead_voice_correct(bigint, text, text, text) IS 'A voice note''s words put right by a person who heard it; p_listen joins our own words, which ElevenLabs is sent with every voice.';
REVOKE ALL ON FUNCTION public.lead_voice_correct(bigint, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lead_voice_correct(bigint, text, text, text) TO authenticated, service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
