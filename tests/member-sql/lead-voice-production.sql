-- Production's bodies of the three functions 20270109100000 puts a statement into, as they stood on 2 Jan 2027 (md5 checked in validate-lead-voice.mjs).
CREATE OR REPLACE FUNCTION public.lead_thread(p_contact uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  c public.lead_contacts;
BEGIN
  PERFORM public.lead_need(ARRAY['leads.view'], 'Lead View needs Lead View · View.');
  SELECT * INTO c FROM public.lead_contacts WHERE id = p_contact;
  -- Another brand's, for somebody who handles only theirs (mig 20261102270000): as if it were not there.
  IF NOT FOUND OR NOT (public.lead_my_brands() IS NULL OR c.brand_id = ANY (public.lead_my_brands()))
     OR NOT public.lead_outlet_ok(public.lead_my_outlets(), c.outlet_by, c.outlet_id, c.ad_id) THEN  -- mig 20261110220100
    RETURN NULL;
  END IF;
  RETURN jsonb_build_object(
    'contact', public.lead_contact_json(c), 'booking', public.lead_booking_of(c.id),
    'messages', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', m.id, 'direction', m.direction, 'sender', m.sender, 'byName', m.by_name, 'body', m.body,
        'phoneFound', m.phone_found, 'delivery', m.delivery, 'at', m.created_at, 'buttons', m.buttons, 'mediaPath', m.media_path, 'mediaMime', m.media_mime, 'mediaUrl', m.media_url, 'mid', m.external_id, 'replyToMid', m.reply_to_mid, 'reaction', m.reaction, 'theirReaction', m.their_reaction, 'error', m.delivery_error, 'mediaPending', (m.media_id IS NOT NULL AND m.media_path IS NULL))  -- mig 20261214200000
        ORDER BY m.created_at, m.id)
        FROM public.lead_messages m WHERE m.contact_id = c.id), '[]'::jsonb),
    'events', coalesce((
      SELECT jsonb_agg(jsonb_build_object('what', e.what, 'by', e.actor_name, 'at', e.at) ORDER BY e.at, e.id)
        FROM public.lead_events e WHERE e.contact_id = c.id), '[]'::jsonb));
END
$function$;

CREATE OR REPLACE FUNCTION public.lead_ai_context(p_contact uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  c public.lead_contacts;
  v_persona jsonb;
BEGIN
  PERFORM public.lead_need(ARRAY['leads.create'], 'An AI draft needs Lead View · Create.');
  PERFORM public.tab_write_guard(ARRAY['/leads'], ARRAY['leads.create']);
  SELECT * INTO c FROM public.lead_contacts WHERE id = p_contact;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That conversation is gone.' USING ERRCODE = 'P0002';
  END IF;
  v_persona := public.lead_persona_json(c.brand_id);
  IF v_persona->>'mode' IS DISTINCT FROM 'copilot' THEN
    RAISE EXCEPTION 'The AI agent is off for this brand — switch it on in AI Agent.' USING ERRCODE = '22023';
  END IF;
  RETURN jsonb_build_object(
    'persona', v_persona,
    'knowledge', public.lead_knowledge_today(c.brand_id),
    'contact', public.lead_contact_json(c),
    'messages', coalesce((
      SELECT jsonb_agg(jsonb_build_object('direction', m.direction, 'sender', m.sender, 'body', m.body, 'at', m.created_at) ORDER BY m.id)
        FROM (SELECT * FROM public.lead_messages WHERE contact_id = c.id ORDER BY id DESC LIMIT 30) m), '[]'::jsonb),
    'today', (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date);
END
$function$;

CREATE OR REPLACE FUNCTION public.lead_ai_earlier(p_contact uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_phone text;
BEGIN
  PERFORM public.lead_need(ARRAY['leads.view'], 'Lead View needs Lead View · View.');
  SELECT nullif(btrim(c.phone), '') INTO v_phone FROM public.lead_contacts c WHERE c.id = p_contact;
  IF v_phone IS NULL THEN RETURN '[]'::jsonb; END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object('brand', b.name, 'channel', o.channel, 'lastAt', o.last_at,
             'messages', coalesce((SELECT jsonb_agg(jsonb_build_object('in', m.direction = 'in', 'body', left(m.body, 500)) ORDER BY m.created_at)
                                     FROM (SELECT * FROM public.lead_messages x WHERE x.contact_id = o.id ORDER BY x.created_at DESC LIMIT 12) m), '[]'::jsonb))
           ORDER BY o.last_at DESC)
      FROM (SELECT * FROM public.lead_contacts c
             WHERE c.id <> p_contact AND c.phone = v_phone
               AND (public.lead_my_brands() IS NULL OR c.brand_id = ANY (public.lead_my_brands()))
             ORDER BY c.last_at DESC LIMIT 3) o
      JOIN public.lead_brands b ON b.id = o.brand_id), '[]'::jsonb);
END
$function$;
