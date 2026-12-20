-- Lead View › Inbox › the campaign / ad filter shows EVERY chat of the ad (2026-12-10 — the user, Inbox "All 33" for an ad
-- Insight counts 239 for, then "要，改"). `lead_inbox()` hands the newest 500 conversations only (production has ~2,200),
-- so an ad's older chats were never in the list. `lead_inbox_ads(p_ads)` = lead_inbox's own rows (the card + `unread`,
-- the caller's brands and outlets) for the conversations from those ads, any age, 3,000 at most; the Inbox asks it when
-- an ad or campaign is picked and adds what the 500 lacked. A read: Lead View · View, no page guard.

CREATE OR REPLACE FUNCTION public.lead_inbox_ads(p_ads text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  PERFORM public.lead_need(ARRAY['leads.view'], 'Lead View needs Lead View · View.');
  IF p_ads IS NULL OR cardinality(p_ads) = 0 OR cardinality(p_ads) > 200 THEN
    RETURN '[]'::jsonb;
  END IF;
  RETURN coalesce((
    SELECT jsonb_agg(public.lead_contact_json(c) || jsonb_build_object('unread', (
      SELECT count(*) FROM public.lead_messages m
       WHERE m.contact_id = c.id AND m.direction = 'in'
         AND m.created_at > greatest(coalesce((SELECT max(o.created_at) FROM public.lead_messages o WHERE o.contact_id = c.id AND o.direction = 'out'), '-infinity'::timestamptz),
                                 coalesce((SELECT s.seen_at FROM public.lead_seen s WHERE s.user_id = auth.uid() AND s.contact_id = c.id), '-infinity'::timestamptz))))
      ORDER BY c.last_at DESC)
      FROM (SELECT * FROM public.lead_contacts x
             WHERE x.ad_id = ANY (p_ads)
               AND ((SELECT public.lead_my_brands()) IS NULL OR x.brand_id = ANY ((SELECT public.lead_my_brands())::uuid[]))
               AND public.lead_outlet_ok((SELECT public.lead_my_outlets()), x.outlet_by, x.outlet_id, x.ad_id)
             ORDER BY last_at DESC LIMIT 3000) c), '[]'::jsonb);
END
$function$;
REVOKE ALL ON FUNCTION public.lead_inbox_ads(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lead_inbox_ads(text[]) TO authenticated, service_role;
