-- Lead View and Instagram in step (2026-12-29 — the user, App Review approved: "我现在要把所有的lead 都串接进lead view里").
-- What 20261215120000 does for Messenger, for Instagram Direct: /api/lead-sync lists each account's conversations, and
-- `lead_sync_check` / `lead_sync_chat` take the channel (Messenger when not said, so the app before this one still works).
-- Nothing brought in this way is answered by a template, a rule or the AI Agent.
--
--   - Instagram gives no unread count: what the customer wrote more than 7 days ago (Meta's last day for a reply) comes
--     in read, so the first import does not fill Waiting with chats nobody may answer any more.
--   - A reply sent from the Instagram app or Business Suite is kept (lead_ingest_page_replies). Instagram's own automatic
--     answer comes seconds after the customer's message and is nobody's reply: it does not make a chat read.

DROP FUNCTION IF EXISTS public.lead_sync_check(text, jsonb);
CREATE OR REPLACE FUNCTION public.lead_sync_check(p_page text, p_chats jsonb, p_channel text DEFAULT 'messenger')
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_want jsonb;
BEGIN
  IF jsonb_typeof(coalesce(p_chats, '[]'::jsonb)) <> 'array' OR coalesce(p_channel, '') NOT IN ('messenger', 'instagram') THEN
    RAISE EXCEPTION 'The conversations are not in the right shape.' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.lead_brands WHERE fb_page_id = p_page AND deleted_at IS NULL AND (p_channel = 'messenger' OR ig_account_id IS NOT NULL)) THEN
    RETURN '[]'::jsonb;
  END IF;
  UPDATE public.lead_contacts c SET page_read_at = x.at + interval '1 second'
    FROM jsonb_to_recordset(p_chats) AS x(psid text, at timestamptz, unread integer)
   WHERE c.channel = p_channel AND c.page_id = p_page AND c.external_id = x.psid AND x.unread = 0 AND x.at IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.lead_messages m
                  WHERE m.contact_id = c.id AND m.direction = 'in' AND m.created_at > coalesce(c.page_read_at, '-infinity'::timestamptz)
                    AND m.created_at <= x.at + interval '1 second'
                    AND NOT EXISTS (SELECT 1 FROM public.lead_messages o WHERE o.contact_id = c.id AND o.direction = 'out' AND o.created_at >= m.created_at));
  SELECT coalesce(jsonb_agg(x.psid ORDER BY x.at DESC), '[]'::jsonb) INTO v_want
    FROM jsonb_to_recordset(p_chats) AS x(psid text, at timestamptz)
   WHERE x.psid ~ '^[0-9]{5,32}$' AND x.at IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.lead_contacts c
                      WHERE c.channel = p_channel AND c.page_id = p_page AND c.external_id = x.psid
                        AND c.last_at >= x.at - interval '2 minutes');
  RETURN v_want;
END
$function$;
REVOKE ALL ON FUNCTION public.lead_sync_check(text, jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lead_sync_check(text, jsonb, text) TO service_role;

DROP FUNCTION IF EXISTS public.lead_sync_chat(text, text, text, jsonb);
CREATE OR REPLACE FUNCTION public.lead_sync_chat(p_page text, p_psid text, p_name text, p_messages jsonb, p_channel text DEFAULT 'messenger')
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
  v_app text := CASE p_channel WHEN 'instagram' THEN 'Instagram' ELSE 'Messenger' END;
BEGIN
  SELECT * INTO v_brand FROM public.lead_brands WHERE fb_page_id = p_page AND deleted_at IS NULL AND (p_channel = 'messenger' OR ig_account_id IS NOT NULL);
  IF NOT FOUND OR coalesce(p_channel, '') NOT IN ('messenger', 'instagram') OR coalesce(p_psid, '') !~ '^[0-9]{5,32}$'
     OR jsonb_typeof(coalesce(p_messages, 'null'::jsonb)) <> 'array' OR jsonb_array_length(p_messages) = 0 THEN
    RETURN 0;
  END IF;
  SELECT b.id INTO v_mini FROM public.lead_brands b
   WHERE b.deleted_at IS NULL AND b.fb_page_id IS NULL AND b.ig_account_id IS NULL AND lower(b.name) = lower(v_brand.name) || ' mini';
  SELECT c.id INTO v_id FROM public.lead_contacts c
   WHERE c.channel = p_channel AND c.external_id = p_psid AND (c.brand_id = v_brand.id OR c.brand_id = v_mini)
   ORDER BY c.created_at LIMIT 1;
  IF v_id IS NULL THEN
    SELECT min((m->>'at')::timestamptz) INTO v_first FROM jsonb_array_elements(p_messages) m;
    INSERT INTO public.lead_contacts (brand_id, channel, external_id, is_test, name, page_id, created_at, page_read_at)
    VALUES (v_brand.id, p_channel, p_psid, false, left(btrim(coalesce(p_name, '')), 80), p_page, least(coalesce(v_first, now()), now()),
            CASE WHEN p_channel = 'instagram' THEN now() - interval '7 days' END)
    ON CONFLICT (brand_id, channel, external_id) DO NOTHING RETURNING id INTO v_id;
    IF v_id IS NULL THEN
      RETURN 0; -- its webhook came this moment
    END IF;
    PERFORM public.lead_event(v_id, 'Came in on ' || v_app || ' — found by the check with ' || v_app);
  END IF;
  RETURN public.lead_ingest_history(v_id, p_messages);
END
$function$;
REVOKE ALL ON FUNCTION public.lead_sync_chat(text, text, text, jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lead_sync_chat(text, text, text, jsonb, text) TO service_role;

-- Instagram's conversations too; `self` is who wrote our side of it: the Instagram account, or the Page.
CREATE OR REPLACE FUNCTION public.lead_history_wanted(p_contacts uuid[])
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'pageId', c.page_id, 'psid', c.external_id, 'channel', c.channel,
           'self', CASE WHEN c.channel = 'instagram' THEN b.ig_account_id ELSE c.page_id END)), '[]'::jsonb)
    FROM public.lead_contacts c
    LEFT JOIN public.lead_brands b ON b.fb_page_id = c.page_id AND b.deleted_at IS NULL
   WHERE c.id = ANY (coalesce(p_contacts, '{}')) AND c.history_at IS NULL AND NOT c.is_test AND c.page_id IS NOT NULL
     AND (c.channel = 'messenger' OR (c.channel = 'instagram' AND b.ig_account_id IS NOT NULL));
$function$;
REVOKE ALL ON FUNCTION public.lead_history_wanted(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lead_history_wanted(uuid[]) TO service_role;

CREATE OR REPLACE FUNCTION public.lead_unread_json(c public.lead_contacts)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT jsonb_build_object(
    'unread', (SELECT count(*) FROM public.lead_messages m
                WHERE m.contact_id = c.id AND m.direction = 'in' AND m.id > r.seen
                  AND m.created_at > greatest(coalesce((SELECT max(o.created_at) FROM public.lead_messages o WHERE o.contact_id = c.id AND o.direction = 'out'
                                                          -- Instagram's automatic answer, within 30 seconds of the customer's message.
                                                          AND NOT (c.channel = 'instagram' AND o.sender = 'page' AND EXISTS (
                                                            SELECT 1 FROM public.lead_messages i WHERE i.contact_id = c.id AND i.direction = 'in'
                                                               AND i.created_at <= o.created_at AND i.created_at > o.created_at - interval '30 seconds'))), '-infinity'::timestamptz),
                                              coalesce(c.page_read_at, '-infinity'::timestamptz))),
    'read', r.seen > 0 AND r.seen >= coalesce((SELECT max(i.id) FROM public.lead_messages i WHERE i.contact_id = c.id AND i.direction = 'in'), 0))
    FROM (SELECT coalesce(max(s.seen_id), 0) AS seen FROM public.lead_seen s WHERE s.contact_id = c.id) r;
$function$;
REVOKE ALL ON FUNCTION public.lead_unread_json(public.lead_contacts) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lead_unread_json(public.lead_contacts) TO service_role;

-- The page replies' ingest and the history's, as they are live: only the brand's account, the channel and one line's words.
DO $do$
DECLARE
  r record;
  def text;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('public.lead_ingest_page_replies(jsonb)', $a$WHERE fb_page_id = m->>'pageId' AND deleted_at IS NULL$a$, $b$WHERE (fb_page_id = m->>'pageId' OR ig_account_id = m->>'pageId') AND deleted_at IS NULL$b$),
    ('public.lead_ingest_page_replies(jsonb)', $a$WHERE c.channel = 'messenger' AND c.external_id$a$, $b$WHERE c.channel = CASE WHEN v_brand.ig_account_id = m->>'pageId' THEN 'instagram' ELSE 'messenger' END AND c.external_id$b$),
    ('public.lead_ingest_history(uuid,jsonb)', $a$'Earlier messages from Messenger added ('$a$, $b$'Earlier messages from ' || (SELECT CASE c.channel WHEN 'instagram' THEN 'Instagram' ELSE 'Messenger' END FROM public.lead_contacts c WHERE c.id = p_contact) || ' added ('$b$)
  ) AS x(fn, old, new) LOOP
    def := replace(pg_get_functiondef(r.fn::regprocedure), E'\r\n', E'\n');
    CONTINUE WHEN position(r.new IN def) > 0;
    IF (length(def) - length(replace(def, r.old, ''))) / length(r.old) <> 1 THEN
      RAISE EXCEPTION '% is not the one this migration was written for', r.fn;
    END IF;
    EXECUTE replace(def, r.old, r.new);
  END LOOP;
END
$do$;

NOTIFY pgrst, 'reload schema';
