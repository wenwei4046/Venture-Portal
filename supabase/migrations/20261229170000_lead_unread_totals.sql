-- Unread as Facebook counts it, on every screen; the Inbox past its newest 500 (2026-12-29 — the user: "检查未读的讯息是否
-- meta & lead view 同步", "拿掉500 的限制").
--
--   - Facebook's own unread count of a Messenger chat is kept on the chat (`page_unread`, as of `page_unread_at`) by
--     /api/lead-sync every 5 minutes. Before, a screen had it only while its server had just asked Facebook, and only
--     for the newest 200 of a Page; the rest showed Lead View's own count, which took an automatic answer for a reply
--     and kept old chats waiting that were read on Facebook long ago.
--   - Read here (opened by one of ours, or answered from here) is still read, whatever Facebook says.
--   - lead_inbox_totals(): how many chats there are, by what the Inbox filters on, and every chat that waits whatever
--     its age. The list itself stays the newest 500, read again every 15 seconds; lead_inbox_more() brings the rest as
--     the list is scrolled, now of the brand / outlet / kind picked.
--   - A chat's history brought in pings no open screen (15,000 of them would).

ALTER TABLE public.lead_contacts ADD COLUMN IF NOT EXISTS page_unread integer CHECK (page_unread >= 0);
ALTER TABLE public.lead_contacts ADD COLUMN IF NOT EXISTS page_unread_at timestamptz;
COMMENT ON COLUMN public.lead_contacts.page_unread IS 'Messenger''s own unread count (/api/lead-sync), as of page_unread_at.';
CREATE INDEX IF NOT EXISTS lead_contacts_page_unread ON public.lead_contacts (page_id) WHERE page_unread > 0;

DO $do$
BEGIN
  IF to_regclass('public.audit_tables') IS NULL THEN RETURN; END IF; -- the SQL tests' database
  UPDATE public.audit_tables SET ignore_columns = ARRAY(SELECT DISTINCT x FROM unnest(ignore_columns || ARRAY['page_unread', 'page_unread_at']) x)
   WHERE table_name = 'lead_contacts' AND NOT (ARRAY['page_unread', 'page_unread_at'] <@ ignore_columns);
END
$do$;

-- One Page's Messenger chats as Facebook just listed them: [{psid, at, unread}]. Hands back the chats Lead View may
-- still show unread that are not in the list — to be asked for one by one.
CREATE OR REPLACE FUNCTION public.lead_sync_unread(p_page text, p_chats jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF jsonb_typeof(coalesce(p_chats, '[]'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION 'The conversations are not in the right shape.' USING ERRCODE = '22023';
  END IF;
  -- Facebook's times are whole seconds.
  UPDATE public.lead_contacts c SET page_unread = x.unread, page_unread_at = x.at + interval '1 second'
    FROM jsonb_to_recordset(p_chats) AS x(psid text, at timestamptz, unread integer)
   WHERE c.channel = 'messenger' AND c.page_id = p_page AND c.external_id = x.psid AND x.at IS NOT NULL AND x.unread >= 0
     AND (c.page_unread, c.page_unread_at) IS DISTINCT FROM (x.unread, x.at + interval '1 second');
  RETURN coalesce((
    SELECT jsonb_agg(l.external_id) FROM (
      SELECT c.external_id FROM public.lead_contacts c
       WHERE c.channel = 'messenger' AND c.page_id = p_page AND NOT c.is_test
         AND (c.page_unread > 0 OR (c.last_dir = 'in' AND c.last_at > greatest(coalesce(c.page_unread_at, '-infinity'::timestamptz), coalesce(c.page_read_at, '-infinity'::timestamptz))))
         AND c.last_at < now() - interval '10 minutes'
         AND NOT EXISTS (SELECT 1 FROM jsonb_to_recordset(p_chats) AS x(psid text) WHERE x.psid = c.external_id)
       ORDER BY c.last_at DESC LIMIT 200) l), '[]'::jsonb);
END
$function$;
REVOKE ALL ON FUNCTION public.lead_sync_unread(text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lead_sync_unread(text, jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.lead_unread_json(c public.lead_contacts)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT jsonb_build_object(
    'unread', CASE WHEN r.seen > 0 AND r.seen >= i.last_id THEN 0
                   -- Answered from here, or on Facebook after its count.
                   WHEN o.cs_at >= i.last_at THEN 0
                   ELSE CASE WHEN c.page_unread_at IS NOT NULL AND c.page_unread_at >= coalesce(o.reply_at, '-infinity'::timestamptz) THEN c.page_unread ELSE 0 END
                     + (SELECT count(*) FROM public.lead_messages m
                         WHERE m.contact_id = c.id AND m.direction = 'in' AND m.id > r.seen
                           AND m.created_at > greatest(coalesce(o.reply_at, '-infinity'::timestamptz), coalesce(c.page_read_at, '-infinity'::timestamptz),
                                                       coalesce(c.page_unread_at, '-infinity'::timestamptz))) END,
    'read', r.seen > 0 AND r.seen >= i.last_id)
    FROM (SELECT coalesce(max(s.seen_id), 0) AS seen FROM public.lead_seen s WHERE s.contact_id = c.id) r,
         (SELECT coalesce(max(m.id), 0) AS last_id, max(m.created_at) AS last_at FROM public.lead_messages m WHERE m.contact_id = c.id AND m.direction = 'in') i,
         -- What went out and counts as a reply. Not an automatic answer: Instagram's or Facebook's own within 30 seconds of
         -- the customer's message, nor (once Facebook has counted the chat, as it counts them) a template's, a campaign's or the AI's.
         (SELECT max(m.created_at) FILTER (WHERE m.sender = 'cs') AS cs_at,
                 max(m.created_at) FILTER (WHERE NOT (c.page_unread_at IS NOT NULL AND m.sender IN ('flow', 'campaign', 'ai'))
                   AND NOT ((c.channel = 'instagram' OR c.page_unread_at IS NOT NULL) AND m.sender = 'page' AND EXISTS (
                     SELECT 1 FROM public.lead_messages n WHERE n.contact_id = c.id AND n.direction = 'in'
                        AND n.created_at <= m.created_at AND n.created_at > m.created_at - interval '30 seconds'))) AS reply_at
            FROM public.lead_messages m WHERE m.contact_id = c.id AND m.direction = 'out') o;
$function$;
REVOKE ALL ON FUNCTION public.lead_unread_json(public.lead_contacts) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lead_unread_json(public.lead_contacts) TO service_role;

-- Where a lead stands — the twin of lib/leads/stage.ts › stageOf.
CREATE OR REPLACE FUNCTION public.lead_stage_of(c public.lead_contacts)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE WHEN c.lost_at IS NOT NULL THEN 'lost' WHEN c.closed_at IS NOT NULL THEN 'closed'
    WHEN c.handed_at IS NULL THEN CASE WHEN coalesce(c.phone, '') <> '' THEN 'new' ELSE 'nophone' END
    WHEN c.came_at IS NOT NULL OR c.shown = 'came' THEN 'came' WHEN c.appt_at IS NOT NULL OR c.appt = 'booked' THEN 'appt'
    WHEN c.contacted_at IS NOT NULL THEN 'contacted' ELSE 'handed' END;
$function$;
REVOKE ALL ON FUNCTION public.lead_stage_of(public.lead_contacts) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lead_stage_of(public.lead_contacts) TO service_role;

CREATE OR REPLACE FUNCTION public.lead_inbox_totals()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_brands uuid[] := public.lead_my_brands();
  v_outlets uuid[] := public.lead_my_outlets();
BEGIN
  PERFORM public.lead_need(ARRAY['leads.view'], 'Lead View needs Lead View · View.');
  RETURN jsonb_build_object(
    'groups', coalesce((
      SELECT jsonb_agg(jsonb_build_object('brandId', g.brand_id, 'outletId', g.outlet, 'adId', g.ad_id, 'sourceAd', g.source_ad,
               'adName', coalesce(a.name, ''), 'adCampaign', coalesce(a.campaign, ''), 'replier', g.replier, 'blocked', g.blocked, 'handed', g.handed, 'stage', g.stage, 'n', g.n))
        FROM (SELECT x.brand_id, CASE WHEN x.outlet_by = 'cs' THEN x.outlet_id ELSE ao.outlet_id END AS outlet, x.ad_id, max(x.source_ad) AS source_ad,
                     CASE WHEN x.ai_on THEN 'ai' WHEN x.flow_state = 'running' THEN 'template' ELSE 'cs' END AS replier,
                     x.blocked_at IS NOT NULL AS blocked, x.handed_at IS NOT NULL AS handed, public.lead_stage_of(x) AS stage, count(*) AS n
                FROM public.lead_contacts x
                LEFT JOIN public.lead_ad_outlets ao ON ao.ad_id = x.ad_id
               WHERE (v_brands IS NULL OR x.brand_id = ANY (v_brands))
                 AND (v_outlets IS NULL OR public.lead_outlet_ok(v_outlets, x.outlet_by, x.outlet_id, x.ad_id))
               GROUP BY 1, 2, 3, 5, 6, 7, 8) g
        LEFT JOIN public.lead_ads a ON a.ad_id = g.ad_id), '[]'::jsonb),
    'waiting', coalesce((
      SELECT jsonb_agg(public.lead_contact_json(w.x) || w.u ORDER BY (w.x).last_at DESC)
        FROM (SELECT x, public.lead_unread_json(x) AS u
                FROM public.lead_contacts x
               WHERE (x.page_unread > 0 OR (x.channel = 'instagram' AND x.last_at > now() - interval '8 days') -- its automatic answer may be last
                      OR (x.last_dir = 'in' AND x.last_at > greatest(coalesce(x.page_unread_at, '-infinity'::timestamptz), coalesce(x.page_read_at, '-infinity'::timestamptz))))
                 AND (v_brands IS NULL OR x.brand_id = ANY (v_brands))
                 AND (v_outlets IS NULL OR public.lead_outlet_ok(v_outlets, x.outlet_by, x.outlet_id, x.ad_id))) w
       WHERE (w.u->>'unread')::integer > 0), '[]'::jsonb));
END
$function$;
REVOKE ALL ON FUNCTION public.lead_inbox_totals() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lead_inbox_totals() TO authenticated, service_role;

-- As it was, plus what is picked in the Inbox: {brand, outlet, handed, blocked, ad, replier, stage, label}
-- ('none' = no outlet, no ad). No chat is passed
-- over when several share the last one's time.
DROP FUNCTION IF EXISTS public.lead_inbox_more(text, timestamptz);
CREATE OR REPLACE FUNCTION public.lead_inbox_more(p_query text, p_before timestamptz, p_filter jsonb DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_q text := lower(btrim(left(coalesce(p_query, ''), 80)));
  v_digits text := regexp_replace(v_q, '[\s+-]', '', 'g');
  v_brand text := p_filter->>'brand';
  v_outlet text := p_filter->>'outlet';
  v_handed boolean := (p_filter->>'handed')::boolean;
  v_blocked boolean := (p_filter->>'blocked')::boolean;
  v_ad text := p_filter->>'ad';
  v_replier text := p_filter->>'replier';
  v_stage text := p_filter->>'stage';
  v_label text := p_filter->>'label';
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
               AND (v_brand IS NULL OR x.brand_id::text = v_brand)
               AND (v_outlet IS NULL OR coalesce((CASE WHEN x.outlet_by = 'cs' THEN x.outlet_id
                      ELSE (SELECT ao.outlet_id FROM public.lead_ad_outlets ao WHERE ao.ad_id = x.ad_id) END)::text, 'none') = v_outlet)
               AND (v_handed IS NULL OR (x.handed_at IS NOT NULL) = v_handed)
               AND (v_blocked IS NULL OR (x.blocked_at IS NOT NULL) = v_blocked)
               AND (v_ad IS NULL OR coalesce(x.ad_id, 'none') = v_ad)
               AND (v_replier IS NULL OR CASE WHEN x.ai_on THEN 'ai' WHEN x.flow_state = 'running' THEN 'template' ELSE 'cs' END = v_replier)
               AND (v_stage IS NULL OR public.lead_stage_of(x) = v_stage)
               AND (v_label IS NULL OR EXISTS (SELECT 1 FROM public.lead_contact_labels l WHERE l.contact_id = x.id AND l.label_id::text = v_label))
               AND ((SELECT public.lead_my_brands()) IS NULL OR x.brand_id = ANY ((SELECT public.lead_my_brands())::uuid[]))
               AND public.lead_outlet_ok((SELECT public.lead_my_outlets()), x.outlet_by, x.outlet_id, x.ad_id)
             ORDER BY x.last_at DESC FETCH FIRST 200 ROWS WITH TIES) c), '[]'::jsonb);
END
$function$;
REVOKE ALL ON FUNCTION public.lead_inbox_more(text, timestamptz, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lead_inbox_more(text, timestamptz, jsonb) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.lead_inbox_ping()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF coalesce(current_setting('lead.history', true), '') = 'on' THEN
    RETURN NULL; -- a chat's history: the open screens read it on their next 15 seconds
  END IF;
  BEGIN
    PERFORM realtime.send(jsonb_build_object('at', now()), 'message', 'leads:inbox', true);
  EXCEPTION WHEN others THEN
    RAISE WARNING 'lead_inbox_ping: %', SQLERRM;
  END;
  RETURN NULL;
END
$function$;
REVOKE ALL ON FUNCTION public.lead_inbox_ping() FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
