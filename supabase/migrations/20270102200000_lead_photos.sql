-- 20270102200000_lead_photos.sql
-- 2027-01-02 — Lead View's AI Agent and photos (PR 5 of its plan). The owner's yes of 2027-01-02 ("continue with pr5") covers the two things here: one new table, and one rule of who may open a file.
-- Nothing that runs today is changed: no live function, table or rule is touched.
--
-- 1. A PHOTO IS LOOKED AT ONCE. What it shows is noted, and every reply after that reads the note.
--   lead_media_words                       what a message's photo shows. Of a payment slip, an IC, a medical paper: only that it is one. Shared with voice notes and video, which are to put their words here too.
--   lead_photos(p_contact)                 READS the photos among a chat's newest 30 messages, and the notes there are
--   lead_photos_seen(p_contact, p_rows, p_by)   WRITES the notes of photos that were looked at, each once
--   Nobody calls the two yet: real chats are as they were, until the step that is taken with Customer Service (src/lib/leads/turn/chat-photos.ts).
--
-- 2. WHO MAY OPEN A PRODUCT'S PHOTOS. Until now Marketing · View alone: Customer Service saw "Your account cannot open this file" under a reply.
--   The rule on file_objects lead_product_photos_read: whoever has Lead View · View may open the photos and videos of a product that is PUBLISHED, and no other file of Marketing's.
--   Taken back, or a photo taken off, it closes by itself. A customer's home is not in it. The database asks the rules of a table from the last name to the first: this one's name stands before Marketing's, so that whoever those let in is not asked again (5 ms a file, measured).
--   lead_product_file(p_name)              what the rule asks: is that file shown by a published product?
--
-- Safe to run twice. PGlite: tests/member-sql/validate-lead-photos.mjs.

BEGIN;

CREATE TABLE IF NOT EXISTS public.lead_media_words (
  message_id bigint PRIMARY KEY REFERENCES public.lead_messages(id) ON DELETE CASCADE,
  kind       text NOT NULL CHECK (kind IN ('photo', 'voice', 'video')),
  -- A photo: what it is ('room', 'payment' …), and the product's name written on it.
  label      text NOT NULL DEFAULT '' CHECK (label ~ '^[a-z_]{0,30}$'),
  name       text NOT NULL DEFAULT '' CHECK (length(name) <= 60),
  -- A voice note is kept whole, however long it was.
  words      text NOT NULL DEFAULT '',
  -- The model that made them.
  made_by    text NOT NULL DEFAULT '' CHECK (length(made_by) <= 60),
  made_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lead_media_words_photo_short CHECK (kind <> 'photo' OR length(words) <= 2000)
);
COMMENT ON TABLE public.lead_media_words IS 'What a message''s photo shows (2027-01-02), noted once; a voice note''s and a video''s words are to stand here too. No price, no size, nothing private: the app takes them out first.';
ALTER TABLE public.lead_media_words ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lead_media_words FROM PUBLIC, anon, authenticated;
SELECT public.audit_register('lead_media_words', 'Lead View photos in words', 'Member services', '{}', 'none',
  p_reason => 'A record already: one note a photo, made by the AI and never changed after.');

CREATE OR REPLACE FUNCTION public.lead_photos(p_contact uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  c public.lead_contacts;
BEGIN
  PERFORM public.lead_need(ARRAY['leads.create', 'leads.manage'], 'A chat''s photos need Lead View · Create or Manage.');
  SELECT * INTO c FROM public.lead_contacts WHERE id = p_contact;
  -- Another brand's or another outlet's, for somebody who handles only theirs: as if it were not there (lead_thread).
  IF NOT FOUND OR NOT (public.lead_my_brands() IS NULL OR c.brand_id = ANY (public.lead_my_brands()))
     OR NOT public.lead_outlet_ok(public.lead_my_outlets(), c.outlet_by, c.outlet_id, c.ad_id) THEN
    RAISE EXCEPTION 'That conversation is gone.' USING ERRCODE = 'P0002';
  END IF;
  RETURN (
    WITH m AS (SELECT x.* FROM public.lead_messages x WHERE x.contact_id = p_contact ORDER BY x.created_at DESC, x.id DESC LIMIT 30),
         last AS (SELECT max(o.created_at) AS at FROM m o WHERE o.direction = 'out' AND o.sender NOT IN ('flow', 'campaign'))
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'body', m.body, 'path', m.media_path, 'mime', m.media_mime,
             -- Since somebody of ours, or the AI, last wrote: what the next reply answers. A template's greeting in between answers nothing.
             'due', last.at IS NULL OR m.created_at > last.at,
             'note', CASE WHEN w.message_id IS NOT NULL THEN jsonb_build_object('shows', w.label, 'name', w.name, 'words', w.words) END) ORDER BY m.created_at, m.id), '[]'::jsonb)
      FROM m CROSS JOIN last LEFT JOIN public.lead_media_words w ON w.message_id = m.id AND w.kind = 'photo'
     WHERE m.direction = 'in' AND (m.media_path IS NOT NULL OR m.media_url IS NOT NULL OR m.media_id IS NOT NULL));
END
$$;
COMMENT ON FUNCTION public.lead_photos(uuid) IS 'The photos a customer sent among a chat''s newest 30 messages: where each is stored, whether it came since we last wrote, and the note of what it shows. Read only.';

CREATE OR REPLACE FUNCTION public.lead_photos_seen(p_contact uuid, p_rows jsonb, p_by text DEFAULT '')
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  v_n integer;
BEGIN
  PERFORM public.lead_need(ARRAY['leads.create', 'leads.manage'], 'A chat''s photos need Lead View · Create or Manage.');
  PERFORM public.tab_write_guard(ARRAY['/leads'], ARRAY['leads.create']);
  -- Whoever may not see the chat is refused here, as by lead_photos.
  PERFORM public.lead_photos(p_contact);
  INSERT INTO public.lead_media_words (message_id, kind, label, name, words, made_by)
  SELECT m.id, 'photo', coalesce(r.v ->> 'shows', ''), left(coalesce(r.v ->> 'name', ''), 60), left(coalesce(r.v ->> 'words', ''), 2000), left(coalesce(p_by, ''), 60)
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_rows) = 'array' THEN p_rows ELSE '[]'::jsonb END) r(v)
    JOIN public.lead_messages m ON m.id = (r.v ->> 'id')::bigint AND m.contact_id = p_contact AND m.direction = 'in' AND m.media_path IS NOT NULL
  ON CONFLICT (message_id) DO NOTHING;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END
$$;
COMMENT ON FUNCTION public.lead_photos_seen(uuid, jsonb, text) IS 'What a chat''s photos show, kept: [{id, shows, name, words}]. A photo that has its note keeps it.';

CREATE OR REPLACE FUNCTION public.lead_product_file(p_name text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.mkt_product_stories s CROSS JOIN LATERAL jsonb_array_elements(public.mkt_product_lib(coalesce(s.photos, '[]'::jsonb))) f(v)
     WHERE s.published AND s.written AND s.deleted_at IS NULL AND p_name IN (f.v ->> 'path', f.v ->> 'preview'));
END
$$;
COMMENT ON FUNCTION public.lead_product_file(text) IS 'Is this file of the bucket marketing a photo or a video of a product that is published? Asked by the rule lead_product_photos_read.';

REVOKE ALL ON FUNCTION public.lead_photos(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.lead_photos_seen(uuid, jsonb, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.lead_product_file(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lead_photos(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.lead_photos_seen(uuid, jsonb, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.lead_product_file(text) TO authenticated, service_role;

DROP POLICY IF EXISTS lead_product_photos_read ON public.file_objects;
CREATE POLICY lead_product_photos_read ON public.file_objects FOR SELECT TO authenticated
  USING ((bucket_id = 'marketing'::text) AND (SELECT public.has_any_action(ARRAY['leads.view'::text])) AND public.lead_product_file(name));

COMMIT;

NOTIFY pgrst, 'reload schema';
