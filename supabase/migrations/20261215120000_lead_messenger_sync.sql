-- Lead View and Messenger in step, both ways (2026-12-15 — the user: "如果CS 这里点开，或FB点开后，未读信息的数字就不见了，确保两者
-- 联动" and "CS反馈有些在messanger 的在lead view找不到").
--
-- Unread: a chat any of us opened is read for everybody (`read`: it wins over Messenger's own count, which Meta keeps
-- when it refuses our "seen" — a message request, an old chat); one read on Facebook beyond the newest chats the page
-- asks Meta for is kept on the contact (`page_read_at`, written by the check below). A chat somebody marked Unread stops
-- being so once a message follows or a colleague opens it: the marks used to stay for ever.
--
-- Missing chats: Meta sends no webhook for a chat it makes from a comment on a post, and a delivery can be lost. Every
-- 5 minutes /api/lead-sync lists each Page's conversations: `lead_sync_check` says which are missing or behind,
-- `lead_sync_chat` keeps one through lead_ingest_history — so no template, rule or AI Agent ever answers it.
--
-- The Inbox hands the newest 500 chats; `lead_inbox_more` finds an older one by its words, or the next 200 older.

ALTER TABLE public.lead_contacts ADD COLUMN IF NOT EXISTS page_read_at timestamptz;
COMMENT ON COLUMN public.lead_contacts.page_read_at IS 'Messenger said this conversation was read up to here (/api/lead-sync).';
DO $do$
BEGIN
  IF to_regclass('public.audit_tables') IS NOT NULL THEN -- not a change anybody made
    UPDATE public.audit_tables SET ignore_columns = array_append(ignore_columns, 'page_read_at')
     WHERE table_name = 'lead_contacts' AND NOT ('page_read_at' = ANY (ignore_columns));
  END IF;
END
$do$;

ALTER TABLE public.lead_seen ADD COLUMN IF NOT EXISTS marked_at timestamptz;
-- A mark from before: made at or after its person's last read, the only time kept.
UPDATE public.lead_seen SET marked_at = seen_at WHERE marked_unread AND marked_at IS NULL;

CREATE OR REPLACE FUNCTION public.lead_unread_json(c public.lead_contacts)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT jsonb_build_object(
    'unread', (SELECT count(*) FROM public.lead_messages m
                WHERE m.contact_id = c.id AND m.direction = 'in' AND m.id > r.seen
                  AND m.created_at > greatest(coalesce((SELECT max(o.created_at) FROM public.lead_messages o WHERE o.contact_id = c.id AND o.direction = 'out'), '-infinity'::timestamptz),
                                              coalesce(c.page_read_at, '-infinity'::timestamptz))),
    'read', r.seen > 0 AND r.seen >= coalesce((SELECT max(i.id) FROM public.lead_messages i WHERE i.contact_id = c.id AND i.direction = 'in'), 0))
    FROM (SELECT coalesce(max(s.seen_id), 0) AS seen FROM public.lead_seen s WHERE s.contact_id = c.id) r;
$function$;
REVOKE ALL ON FUNCTION public.lead_unread_json(public.lead_contacts) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lead_unread_json(public.lead_contacts) TO service_role;
CREATE INDEX IF NOT EXISTS lead_seen_contact ON public.lead_seen (contact_id);

-- lead_inbox and lead_inbox_ads as they are live, only their count replaced.
DO $do$
DECLARE
  fn text;
  def text;
  old text := $old$jsonb_build_object('unread', (
      SELECT count(*) FROM public.lead_messages m
       WHERE m.contact_id = c.id AND m.direction = 'in'
         AND m.created_at > greatest(coalesce((SELECT max(o.created_at) FROM public.lead_messages o WHERE o.contact_id = c.id AND o.direction = 'out'), '-infinity'::timestamptz),
                                 coalesce((SELECT s.seen_at FROM public.lead_seen s WHERE s.user_id = auth.uid() AND s.contact_id = c.id), '-infinity'::timestamptz))))$old$;
BEGIN
  old := replace(old, E'\r\n', E'\n');
  FOREACH fn IN ARRAY ARRAY['public.lead_inbox()', 'public.lead_inbox_ads(text[])'] LOOP
    def := replace(pg_get_functiondef(fn::regprocedure), E'\r\n', E'\n');
    CONTINUE WHEN position('public.lead_unread_json(c)' IN def) > 0;
    IF (length(def) - length(replace(def, old, ''))) / length(old) <> 1 THEN
      RAISE EXCEPTION '% is not the one this migration was written for', fn;
    END IF;
    EXECUTE replace(def, old, 'public.lead_unread_json(c)');
  END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION public.lead_inbox_more(p_query text, p_before timestamptz)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_q text := lower(btrim(left(coalesce(p_query, ''), 80)));
  v_digits text := regexp_replace(v_q, '[\s+-]', '', 'g');
BEGIN
  PERFORM public.lead_need(ARRAY['leads.view'], 'Lead View needs Lead View · View.');
  IF v_digits !~ '^[0-9]{3,}$' THEN
    v_digits := NULL;
  END IF;
  IF length(v_q) < 2 AND p_before IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;
  RETURN coalesce((
    SELECT jsonb_agg(public.lead_contact_json(c) || public.lead_unread_json(c) ORDER BY c.last_at DESC)
      FROM (SELECT * FROM public.lead_contacts x
             WHERE (p_before IS NULL OR x.last_at < p_before)
               AND (v_q = '' OR position(v_q IN lower(x.name)) > 0 OR position(v_q IN lower(x.last_text)) > 0
                    OR position(v_q IN lower(x.source_ad)) > 0
                    OR (v_digits IS NOT NULL AND position(v_digits IN coalesce(x.phone, '')) > 0))
               AND ((SELECT public.lead_my_brands()) IS NULL OR x.brand_id = ANY ((SELECT public.lead_my_brands())::uuid[]))
               AND public.lead_outlet_ok((SELECT public.lead_my_outlets()), x.outlet_by, x.outlet_id, x.ad_id)
             ORDER BY x.last_at DESC LIMIT 200) c), '[]'::jsonb);
END
$function$;
REVOKE ALL ON FUNCTION public.lead_inbox_more(text, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lead_inbox_more(text, timestamptz) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.lead_my_unread_marks()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM public.lead_need(ARRAY['leads.view'], 'Lead View needs Lead View · View.');
  RETURN coalesce((SELECT jsonb_agg(s.contact_id) FROM public.lead_seen s
    WHERE s.user_id = auth.uid() AND s.marked_unread
      AND NOT EXISTS (SELECT 1 FROM public.lead_messages m WHERE m.contact_id = s.contact_id AND m.created_at > coalesce(s.marked_at, s.seen_at))
      AND NOT EXISTS (SELECT 1 FROM public.lead_seen o WHERE o.contact_id = s.contact_id AND o.user_id <> s.user_id AND o.seen_id > 0
                         AND o.seen_at > coalesce(s.marked_at, s.seen_at))), '[]'::jsonb);
END
$function$;

CREATE OR REPLACE FUNCTION public.lead_mark_unread(p_contact uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  PERFORM public.lead_need(ARRAY['leads.view'], 'Lead View needs Lead View · View.');
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.lead_contacts WHERE id = p_contact) THEN
    RAISE EXCEPTION 'That conversation is not there.' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO public.lead_seen (user_id, contact_id, seen_id, marked_unread, marked_at) VALUES (auth.uid(), p_contact, 0, true, now())
  ON CONFLICT (user_id, contact_id) DO UPDATE SET marked_unread = true, marked_at = now();
END
$function$;

-- One Page's conversations as Meta lists them ([{psid, at, unread}]): what Messenger has read is kept, and the
-- customers whose chat is missing here or stops more than 2 minutes before Meta's last activity are handed back.
CREATE OR REPLACE FUNCTION public.lead_sync_check(p_page text, p_chats jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_want jsonb;
BEGIN
  IF jsonb_typeof(coalesce(p_chats, '[]'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION 'The conversations are not in the right shape.' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.lead_brands WHERE fb_page_id = p_page AND deleted_at IS NULL) THEN
    RETURN '[]'::jsonb;
  END IF;
  UPDATE public.lead_contacts c SET page_read_at = x.at + interval '1 second'
    FROM jsonb_to_recordset(p_chats) AS x(psid text, at timestamptz, unread integer)
   WHERE c.channel = 'messenger' AND c.page_id = p_page AND c.external_id = x.psid AND x.unread = 0 AND x.at IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.lead_messages m
                  WHERE m.contact_id = c.id AND m.direction = 'in' AND m.created_at > coalesce(c.page_read_at, '-infinity'::timestamptz)
                    AND m.created_at <= x.at + interval '1 second'
                    AND NOT EXISTS (SELECT 1 FROM public.lead_messages o WHERE o.contact_id = c.id AND o.direction = 'out' AND o.created_at >= m.created_at));
  SELECT coalesce(jsonb_agg(x.psid ORDER BY x.at DESC), '[]'::jsonb) INTO v_want
    FROM jsonb_to_recordset(p_chats) AS x(psid text, at timestamptz)
   WHERE x.psid ~ '^[0-9]{5,32}$' AND x.at IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.lead_contacts c
                      WHERE c.channel = 'messenger' AND c.page_id = p_page AND c.external_id = x.psid
                        AND c.last_at >= x.at - interval '2 minutes');
  RETURN v_want;
END
$function$;
REVOKE ALL ON FUNCTION public.lead_sync_check(text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lead_sync_check(text, jsonb) TO service_role;

-- One conversation read whole from Meta. A new customer comes in dated by their first message, so Insight counts them
-- on the day they wrote. Returns how many messages were added.
CREATE OR REPLACE FUNCTION public.lead_sync_chat(p_page text, p_psid text, p_name text, p_messages jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_brand public.lead_brands;
  v_mini uuid;
  v_id uuid;
  v_first timestamptz;
BEGIN
  SELECT * INTO v_brand FROM public.lead_brands WHERE fb_page_id = p_page AND deleted_at IS NULL;
  IF NOT FOUND OR coalesce(p_psid, '') !~ '^[0-9]{5,32}$' OR jsonb_typeof(coalesce(p_messages, 'null'::jsonb)) <> 'array' OR jsonb_array_length(p_messages) = 0 THEN
    RETURN 0;
  END IF;
  SELECT b.id INTO v_mini FROM public.lead_brands b
   WHERE b.deleted_at IS NULL AND b.fb_page_id IS NULL AND b.ig_account_id IS NULL AND lower(b.name) = lower(v_brand.name) || ' mini';
  SELECT c.id INTO v_id FROM public.lead_contacts c
   WHERE c.channel = 'messenger' AND c.external_id = p_psid AND (c.brand_id = v_brand.id OR c.brand_id = v_mini)
   ORDER BY c.created_at LIMIT 1;
  IF v_id IS NULL THEN
    SELECT min((m->>'at')::timestamptz) INTO v_first FROM jsonb_array_elements(p_messages) m;
    INSERT INTO public.lead_contacts (brand_id, channel, external_id, is_test, name, page_id, created_at)
    VALUES (v_brand.id, 'messenger', p_psid, false, left(btrim(coalesce(p_name, '')), 80), p_page, least(coalesce(v_first, now()), now()))
    ON CONFLICT (brand_id, channel, external_id) DO NOTHING RETURNING id INTO v_id;
    IF v_id IS NULL THEN
      RETURN 0; -- its webhook came this moment
    END IF;
    PERFORM public.lead_event(v_id, 'Came in on Messenger — found by the check with Messenger');
  END IF;
  RETURN public.lead_ingest_history(v_id, p_messages);
END
$function$;
REVOKE ALL ON FUNCTION public.lead_sync_chat(text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lead_sync_chat(text, text, text, jsonb) TO service_role;

NOTIFY pgrst, 'reload schema';
