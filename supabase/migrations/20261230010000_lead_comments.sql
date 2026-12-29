-- Facebook comments in the Inbox (2026-12-29 — the user: "fb comment 的也需要加进来").
-- A comment on one of the brands' posts or ads is a chat of its own, channel `comment`: the comment, what was written
-- under it, our answers. /api/lead-sync brings them (`lead_sync_comments`), as history: no template, rule, AI Agent or
-- follow-up answers one. Customer Service's reply goes to the person's Messenger (Meta's private reply: one a comment,
-- 7 days), and the chat then becomes that Messenger chat (`lead_comment_to_chat`).
-- Meta mostly gives no name, so a chat is one comment's thread, not one person. A comment is a lead in the figures
-- (Leads, Insight, Overview, the reports) once it has a phone or has become a Messenger chat.

ALTER TABLE public.lead_contacts DROP CONSTRAINT IF EXISTS lead_contacts_channel_check;
ALTER TABLE public.lead_contacts ADD CONSTRAINT lead_contacts_channel_check CHECK (channel IN ('messenger', 'instagram', 'whatsapp', 'comment'));
ALTER TABLE public.lead_contacts ADD COLUMN IF NOT EXISTS comment_url text CHECK (comment_url ~ '^https://' AND length(comment_url) <= 1000);
COMMENT ON COLUMN public.lead_contacts.comment_url IS 'Where Facebook shows the comment this chat began with.';

-- [{id, name, adId, url, messages: [{mid, in, at, body, mediaUrl}]}] of one Page; answers how many messages were new.
CREATE OR REPLACE FUNCTION public.lead_sync_comments(p_page text, p_threads jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_brand uuid;
  v_of uuid;
  v_ad text;
  v_headline text;
  v_id uuid;
  t jsonb;
  n integer := 0;
BEGIN
  IF jsonb_typeof(coalesce(p_threads, 'null'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION 'The comments are not in the right shape.' USING ERRCODE = '22023';
  END IF;
  SELECT id INTO v_brand FROM public.lead_brands WHERE fb_page_id = p_page AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;
  FOR t IN SELECT * FROM jsonb_array_elements(p_threads) LOOP
    CONTINUE WHEN coalesce(t->>'id', '') !~ '^[0-9_]{5,80}$' OR jsonb_typeof(coalesce(t->'messages', 'null'::jsonb)) <> 'array';
    CONTINUE WHEN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(t->'messages') m
                               WHERE coalesce(m->>'mid', '') <> '' AND NOT EXISTS (SELECT 1 FROM public.lead_messages x WHERE x.external_id = m->>'mid'));
    -- Its chat, a Messenger one by now or not.
    SELECT x.contact_id INTO v_id FROM public.lead_messages x WHERE x.external_id = t->>'id';
    IF v_id IS NULL THEN
      -- An ad's comment goes where the ad's chats went (2990s mini rides on the 2990s Page).
      v_ad := substring(coalesce(t->>'adId', '') FROM '^[0-9]{5,30}$');
      v_of := NULL;
      v_headline := NULL;
      IF v_ad IS NOT NULL THEN
        SELECT c.brand_id, c.source_ad INTO v_of, v_headline FROM public.lead_contacts c
         WHERE c.ad_id = v_ad AND c.page_id = p_page AND NOT c.is_test ORDER BY c.created_at DESC LIMIT 1;
      END IF;
      INSERT INTO public.lead_contacts (brand_id, channel, external_id, is_test, name, page_id, ad_id, source_ad, comment_url, created_at, updated_at, page_read_at)
      SELECT coalesce(v_of, v_brand), 'comment', t->>'id', false, left(btrim(coalesce(t->>'name', '')), 80), p_page, v_ad, coalesce(v_headline, ''),
             CASE WHEN t->>'url' ~ '^https://' THEN left(t->>'url', 1000) END,
             least(coalesce((SELECT min((m->>'at')::timestamptz) FROM jsonb_array_elements(t->'messages') m), now()), now()),
             least(coalesce((SELECT max((m->>'at')::timestamptz) FROM jsonb_array_elements(t->'messages') m), now()), now()),
             now() - interval '7 days' -- nobody may answer an older one any more
      ON CONFLICT (brand_id, channel, external_id) DO NOTHING RETURNING id INTO v_id;
      CONTINUE WHEN v_id IS NULL;
      PERFORM public.lead_event(v_id, 'Commented on Facebook');
    END IF;
    n := n + public.lead_ingest_history(v_id, t->'messages');
  END LOOP;
  RETURN n;
END
$function$;
REVOKE ALL ON FUNCTION public.lead_sync_comments(text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lead_sync_comments(text, jsonb) TO service_role;

-- A private reply went: Meta says whose Messenger it reached. The chat becomes theirs, unless they have one already.
CREATE OR REPLACE FUNCTION public.lead_comment_to_chat(p_message bigint, p_psid text, p_name text DEFAULT NULL)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  c public.lead_contacts;
BEGIN
  PERFORM public.lead_need(ARRAY['leads.create'], 'Replying needs Lead View · Create.');
  PERFORM public.tab_write_guard(ARRAY['/leads'], ARRAY['leads.create']);
  IF coalesce(p_psid, '') !~ '^[0-9]{5,32}$' THEN
    RETURN false;
  END IF;
  SELECT x.* INTO c FROM public.lead_contacts x JOIN public.lead_messages m ON m.contact_id = x.id
   WHERE m.id = p_message AND m.direction = 'out' AND m.sender = 'cs' AND m.by_user = auth.uid() AND x.channel = 'comment' AND NOT x.is_test
     FOR UPDATE OF x;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  IF EXISTS (SELECT 1 FROM public.lead_contacts x WHERE x.channel = 'messenger' AND x.page_id = c.page_id AND x.external_id = p_psid) THEN
    PERFORM public.lead_event(c.id, 'Answered in Messenger — this customer has a Messenger chat already');
    RETURN false;
  END IF;
  UPDATE public.lead_contacts SET channel = 'messenger', external_id = p_psid, name = CASE WHEN name = '' THEN left(btrim(coalesce(p_name, '')), 80) ELSE name END, history_at = NULL, updated_at = now() WHERE id = c.id;
  PERFORM public.lead_event(c.id, 'Answered in Messenger — the comment goes on as a Messenger chat');
  RETURN true;
END
$function$;
REVOKE ALL ON FUNCTION public.lead_comment_to_chat(bigint, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lead_comment_to_chat(bigint, text, text) TO authenticated, service_role;

-- The rest as they are live, one condition or key each.
DO $do$
DECLARE
  r record;
  def text;
  v_lead constant text := '(%s.channel <> ''comment'' OR %s.phone IS NOT NULL)';
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('public.lead_contact_json(public.lead_contacts)', $a$'blockedBy', c.blocked_by_name)$a$, $b$'blockedBy', c.blocked_by_name, 'commentUrl', c.comment_url)$b$),
    ('public.lead_ingest_history(uuid,jsonb)', $a$CASE c.channel WHEN 'instagram' THEN 'Instagram' ELSE$a$, $b$CASE c.channel WHEN 'instagram' THEN 'Instagram' WHEN 'comment' THEN 'Facebook comments' ELSE$b$),
    ('public.lead_reply_target(bigint)', $a$'psid', c.external_id,$a$, $b$'psid', c.external_id,
             'commentId', CASE WHEN c.channel = 'comment' THEN coalesce(m.reply_to_mid, (SELECT i.external_id FROM public.lead_messages i
                WHERE i.contact_id = c.id AND i.direction = 'in' ORDER BY i.created_at DESC, i.id DESC LIMIT 1)) END,$b$),
    ('public.lead_react(bigint,text)', $a$SELECT * INTO c FROM public.lead_contacts WHERE id = m.contact_id;$a$, $b$SELECT * INTO c FROM public.lead_contacts WHERE id = m.contact_id;
  IF c.channel = 'comment' THEN
    RAISE EXCEPTION 'A comment cannot be reacted to from here.' USING ERRCODE = '22023';
  END IF;$b$),
    ('public.lead_give_to_ai(uuid,boolean)', $a$IF coalesce(p_on, false) AND c.channel = 'whatsapp' THEN$a$, $b$IF coalesce(p_on, false) AND c.channel = 'comment' THEN
    RAISE EXCEPTION 'The AI Agent does not answer comments.' USING ERRCODE = '22023';
  END IF;
  IF coalesce(p_on, false) AND c.channel = 'whatsapp' THEN$b$),
    ('public.lead_flow_on_message()', $a$OR c.channel = 'whatsapp' THEN$a$, $b$OR c.channel IN ('whatsapp', 'comment') THEN$b$),
    ('public.lead_audience(uuid,text,jsonb,timestamptz)', $a$c.channel <> 'whatsapp')$a$, $b$c.channel NOT IN ('whatsapp', 'comment'))$b$),
    -- A chat found late was last touched when it was last written in, not when it was found: Leads goes by that day.
    ('public.lead_sync_chat(text,text,text,jsonb,text)', $a$name, page_id, created_at, page_read_at)$a$, $b$name, page_id, created_at, updated_at, page_read_at)$b$),
    ('public.lead_sync_chat(text,text,text,jsonb,text)', $a$least(coalesce(v_first, now()), now()),$a$, $b$least(coalesce(v_first, now()), now()),
            least(coalesce((SELECT max((m->>'at')::timestamptz) FROM jsonb_array_elements(p_messages) m), now()), now()),$b$),
    -- Facebook's own second for the chat and for its last message can be one apart.
    ('public.lead_sync_unread(text,jsonb)', $a$SET page_unread = x.unread, page_unread_at = x.at + interval '1 second'$a$, $b$SET page_unread = x.unread, page_unread_at = x.at + interval '3 seconds'$b$),
    ('public.lead_sync_unread(text,jsonb)', $a$(x.unread, x.at + interval '1 second')$a$, $b$(x.unread, x.at + interval '3 seconds')$b$),
    ('public.lead_leads(date,date)', $a$WHERE public.lead_outlet_ok((SELECT public.lead_my_outlets()), x.outlet_by, x.outlet_id, x.ad_id)$a$, 'WHERE ' || format(v_lead, 'x', 'x') || $b$
               AND public.lead_outlet_ok((SELECT public.lead_my_outlets()), x.outlet_by, x.outlet_id, x.ad_id)$b$),
    ('public.lead_list(date,date)', $a$WHERE (c.created_at AT TIME ZONE$a$, 'WHERE ' || format(v_lead, 'c', 'c') || $b$
       AND (c.created_at AT TIME ZONE$b$),
    ('public.lead_insight_more(date,date)', $a$WHERE (p_from IS NULL OR$a$, 'WHERE ' || format(v_lead, 'c', 'c') || $b$
         AND (p_from IS NULL OR$b$),
    ('public.lead_overview(date,date)', $a$WHERE NOT c.is_test$a$, 'WHERE NOT c.is_test AND ' || format(v_lead, 'c', 'c')),
    ('public.lead_ads()', $a$WHERE c.ad_id IS NOT NULL GROUP BY$a$, $b$WHERE c.ad_id IS NOT NULL AND c.channel <> 'comment' GROUP BY$b$),
    ('public.report_read(date)', $a$WHERE NOT c.is_test AND c.created_at >= v_from) x$a$, 'WHERE NOT c.is_test AND ' || format(v_lead, 'c', 'c') || $b$ AND c.created_at >= v_from) x$b$),
    ('public.report_read(date)', $a$WHERE c.id = o.contact_id AND NOT c.is_test) x$a$, 'WHERE c.id = o.contact_id AND NOT c.is_test AND ' || format(v_lead, 'c', 'c') || ') x'),
    ('public.mkt_perf_outlets(date)', $a$SELECT c.id FROM lead_contacts c WHERE NOT c.is_test$a$, 'SELECT c.id FROM lead_contacts c WHERE NOT c.is_test AND ' || format(v_lead, 'c', 'c'))
  ) AS x(fn, old, new) LOOP
    CONTINUE WHEN to_regprocedure(r.fn) IS NULL AND r.fn ~ '^public\.(report|mkt)_'; -- the SQL tests' database
    def := replace(pg_get_functiondef(r.fn::regprocedure), E'\r\n', E'\n');
    CONTINUE WHEN position(r.new IN def) > 0;
    IF (length(def) - length(replace(def, r.old, ''))) / length(r.old) <> 1 THEN
      RAISE EXCEPTION '% is not the one this migration was written for', r.fn;
    END IF;
    EXECUTE replace(def, r.old, r.new);
  END LOOP;
END
$do$;

-- The chats brought in on 2026-12-29 / 30 (17,009, none worked by anybody) stood under Leads › This month: back to the
-- day of their last message.
UPDATE public.lead_contacts c SET updated_at = c.last_at
 WHERE NOT c.is_test AND c.updated_at > '2026-12-29 14:00+00' AND c.last_at < c.updated_at - interval '1 hour'
   AND c.phone_state <> 'confirmed' AND c.handed_at IS NULL AND c.assigned_to IS NULL
   AND NOT EXISTS (SELECT 1 FROM public.lead_events e WHERE e.contact_id = c.id AND e.actor_user IS NOT NULL AND e.at > '2026-12-29 14:00+00')
   AND EXISTS (SELECT 1 FROM public.lead_events e WHERE e.contact_id = c.id AND e.what LIKE 'Came in on % — found by the check with %');

NOTIFY pgrst, 'reload schema';
