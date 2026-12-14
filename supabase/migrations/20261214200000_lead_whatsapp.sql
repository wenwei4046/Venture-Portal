-- Lead View: WhatsApp, the first version (2026-12-14 — the user: a WhatsApp Business account for 2990s, "link 到 lead
-- view", then "是的 去lead view"). Supersedes "no WhatsApp channel" (2026-10-16). Customer Service answers it by hand; no
-- template flow, no AI Agent and no campaign goes to WhatsApp yet.
--
-- A brand's WhatsApp number is a `lead_pages` row: channel 'whatsapp', external_id = Meta's phone number id, page_id = its
-- WhatsApp Business Account (its templates are read there). A conversation keeps the number it came to in page_id.
-- The webhook (one for the app, the CRM's) asks `lead_whatsapp_lines()` which numbers are Lead View's and keeps them out
-- of the CRM. Seven functions are swapped from PRODUCTION's bodies, md5 checked 2026-12-14.

ALTER TABLE public.lead_contacts DROP CONSTRAINT IF EXISTS lead_contacts_channel_check;
ALTER TABLE public.lead_contacts ADD CONSTRAINT lead_contacts_channel_check CHECK (channel IN ('messenger', 'instagram', 'whatsapp'));
ALTER TABLE public.lead_pages DROP CONSTRAINT IF EXISTS lead_pages_channel_check;
ALTER TABLE public.lead_pages ADD CONSTRAINT lead_pages_channel_check CHECK (channel IN ('messenger', 'instagram', 'whatsapp'));

-- WhatsApp gives a file as an id (kept 7 days at Meta), never an address: copied into lead-media after the delivery.
ALTER TABLE public.lead_messages ADD COLUMN IF NOT EXISTS media_id text;
ALTER TABLE public.lead_messages DROP CONSTRAINT IF EXISTS lead_messages_media_id_check;
ALTER TABLE public.lead_messages ADD CONSTRAINT lead_messages_media_id_check CHECK (media_id IS NULL OR media_id ~ '^[0-9]{5,32}$');
-- The customer's emoji on a message (the CRM's crm_messages.their_reaction); and WhatsApp's words run to 4,096.
ALTER TABLE public.lead_messages ADD COLUMN IF NOT EXISTS their_reaction text;
ALTER TABLE public.lead_messages DROP CONSTRAINT IF EXISTS lead_messages_their_reaction_check;
ALTER TABLE public.lead_messages ADD CONSTRAINT lead_messages_their_reaction_check CHECK (their_reaction IS NULL OR length(their_reaction) BETWEEN 1 AND 16);
ALTER TABLE public.lead_messages DROP CONSTRAINT IF EXISTS lead_messages_body_check;
ALTER TABLE public.lead_messages ADD CONSTRAINT lead_messages_body_check CHECK (btrim(body) <> '' AND length(body) <= 4096);

DO $do$
DECLARE
  r record;
  v_oid oid;
  v_src text;
  v_def text;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    -- A WhatsApp number is kept on lead_pages alone; the brand's Page columns are not its.
    ('lead_page_sync', '26928bf708096f34a4c3ef8912bccc3d',
     $$  SELECT p.external_id INTO v_id FROM$$,
     $$  IF p_channel = 'whatsapp' THEN  -- mig 20261214200000
    RETURN;
  END IF;
  SELECT p.external_id INTO v_id FROM$$),
    ('lead_set_page', 'd0ea80857e6a0a930ec03d4bf1bd562e',
     $$CASE WHEN p.channel = 'messenger' THEN 'Facebook Page' ELSE$$,
     $$CASE WHEN p.channel = 'messenger' THEN 'Facebook Page' WHEN p.channel = 'whatsapp' THEN 'WhatsApp number' /* mig 20261214200000 */ ELSE$$),
    ('lead_media_to_keep', 'ed3f7db1e6f3d0ed270670ea1a2f939a',
     $$'url', x.media_url, 'body', x.body)), '[]'::jsonb)
    FROM (SELECT m.id, m.contact_id, m.media_url, m.body FROM public.lead_messages m
           WHERE m.media_url IS NOT NULL AND m.media_path IS NULL$$,
     $$'url', x.media_url, 'mediaId', x.media_id, 'body', x.body)), '[]'::jsonb)
    FROM (SELECT m.id, m.contact_id, m.media_url, m.media_id, m.body FROM public.lead_messages m
           -- mig 20261214200000: WhatsApp's files too, while Meta still has them (7 days).
           WHERE (m.media_url IS NOT NULL OR (m.media_id IS NOT NULL AND m.created_at > now() - interval '7 days')) AND m.media_path IS NULL$$),
    ('lead_thread', 'e31f2e32ba8d3712a7bba0f693a33aa6',
     $$'reaction', m.reaction)$$,
     $$'reaction', m.reaction, 'theirReaction', m.their_reaction, 'error', m.delivery_error, 'mediaPending', (m.media_id IS NOT NULL AND m.media_path IS NULL))  -- mig 20261214200000
       $$),
    -- WhatsApp is Customer Service's alone for now: no rule, template or AI Agent starts on it.
    ('lead_flow_on_message', '96ecfc3e51c11e3b503e70c5cd53bf1a',
     $$  IF c.blocked_at IS NOT NULL THEN$$,
     $$  IF c.blocked_at IS NOT NULL OR c.channel = 'whatsapp' THEN  -- mig 20261214200000$$),
    ('lead_give_to_ai', 'bfe4b9d20212cf1c65e81d11148944f3',
     $$  IF coalesce(p_on, false) THEN$$,
     $$  IF coalesce(p_on, false) AND c.channel = 'whatsapp' THEN  -- mig 20261214200000
    RAISE EXCEPTION 'The AI Agent does not answer on WhatsApp yet.' USING ERRCODE = '22023';
  END IF;
  IF coalesce(p_on, false) THEN$$),
    -- A campaign is Messenger's and Instagram's; "all" never counts a WhatsApp customer.
    ('lead_audience', '28180df33a4890e59eccaeef3c8a7ddd',
     $$(coalesce(p_channel, 'all') = 'all' OR c.channel = p_channel)$$,
     $$((coalesce(p_channel, 'all') = 'all' AND c.channel <> 'whatsapp') OR c.channel = p_channel)  /* mig 20261214200000 */$$)
  ) AS t(fn, was, old, new) LOOP
    SELECT p.oid, p.prosrc INTO STRICT v_oid, v_src FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = r.fn;
    CONTINUE WHEN position('mig 20261214200000' IN v_src) > 0;
    IF md5(v_src) IS DISTINCT FROM r.was THEN
      RAISE EXCEPTION '%: not the body this migration was written against (md5 %) — compare it with production first', r.fn, md5(v_src);
    END IF;
    v_def := pg_get_functiondef(v_oid);
    IF (length(v_def) - length(replace(v_def, r.old, ''))) / length(r.old) <> 1 THEN
      RAISE EXCEPTION '%: the text to swap is not there exactly once', r.fn;
    END IF;
    EXECUTE replace(v_def, r.old, r.new);
  END LOOP;
END
$do$;

-- Which WhatsApp numbers and accounts are Lead View's — the webhook's question before anything goes to the CRM. A paused
-- number is still Lead View's, and so is one taken off Settings that has conversations here.
CREATE OR REPLACE FUNCTION public.lead_whatsapp_lines()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT jsonb_build_object(
    'numbers', coalesce((SELECT jsonb_agg(DISTINCT n.id) FROM (
        SELECT p.external_id AS id FROM public.lead_pages p WHERE p.channel = 'whatsapp'
        UNION SELECT c.page_id FROM public.lead_contacts c WHERE c.channel = 'whatsapp' AND c.page_id IS NOT NULL) n), '[]'::jsonb),
    'accounts', coalesce((SELECT jsonb_agg(DISTINCT p.page_id) FROM public.lead_pages p WHERE p.channel = 'whatsapp' AND p.page_id IS NOT NULL), '[]'::jsonb));
$fn$;

CREATE INDEX IF NOT EXISTS lead_contacts_whatsapp_page ON public.lead_contacts (page_id) WHERE channel = 'whatsapp';

-- A customer's WhatsApp messages, as lead_ingest_messenger (production's body, 7c623c0b…): the brand by the number, its
-- mini by the ad account or headline, once by Meta's id. Their WhatsApp id is their own number, so the phone is known and
-- confirmed at once; a hidden number (a username's id) leaves the phone to be asked for.
CREATE OR REPLACE FUNCTION public.lead_ingest_whatsapp(p_messages jsonb, p_payload jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE
  m jsonb;
  v_brand public.lead_brands;
  v_mini uuid;
  v_c public.lead_contacts;
  v_new boolean;
  v_body text;
  v_found text;
  v_wa text;
  v_phone text;
  v_head text;
  v_ad text;
  v_taken integer := 0;
  v_ignored integer := 0;
  v_ids uuid[] := '{}';
BEGIN
  IF jsonb_typeof(coalesce(p_messages, '[]'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION 'The messages are not in the right shape.' USING ERRCODE = '22023';
  END IF;
  FOR m IN SELECT * FROM jsonb_array_elements(coalesce(p_messages, '[]'::jsonb)) LOOP
    v_wa := btrim(coalesce(m->>'waId', ''));
    SELECT b.* INTO v_brand FROM public.lead_pages p JOIN public.lead_brands b ON b.id = p.brand_id AND b.deleted_at IS NULL
     WHERE p.channel = 'whatsapp' AND p.external_id = m->>'phoneNumberId' AND NOT p.paused;
    IF NOT FOUND OR coalesce(m->>'externalId', '') = '' OR length(m->>'externalId') > 200 OR v_wa = '' OR length(v_wa) > 80
       OR EXISTS (SELECT 1 FROM public.lead_messages WHERE external_id = m->>'externalId') THEN
      v_ignored := v_ignored + 1;
      CONTINUE;
    END IF;
    -- "2990s mini" shares the 2990s number until it has its own.
    SELECT b.id INTO v_mini FROM public.lead_brands b
     WHERE b.deleted_at IS NULL AND lower(b.name) = lower(v_brand.name) || ' mini'
       AND NOT EXISTS (SELECT 1 FROM public.lead_pages p WHERE p.brand_id = b.id AND p.channel = 'whatsapp');
    v_head := left(btrim(coalesce(m->'ad'->>'headline', '')), 120);
    v_ad := CASE WHEN coalesce(m->'ad'->>'sourceId', '') ~ '^[0-9]{5,30}$' THEN m->'ad'->>'sourceId' END;

    SELECT * INTO v_c FROM public.lead_contacts c
     WHERE c.channel = 'whatsapp' AND c.external_id = v_wa AND (c.brand_id = v_brand.id OR c.brand_id = v_mini)
     ORDER BY c.created_at LIMIT 1 FOR UPDATE;
    v_new := NOT FOUND;
    IF v_new THEN
      -- A Malaysian mobile as Lead View keeps it (0123384721); any other country's whole, with its +.
      v_phone := CASE WHEN v_wa ~ '^601[0-9]{8,9}$' THEN substr(v_wa, 2) WHEN v_wa ~ '^[0-9]{7,15}$' THEN '+' || v_wa END;
      INSERT INTO public.lead_contacts (brand_id, channel, external_id, is_test, name, source_ad, ad_id, page_id, phone, phone_typed, phone_at, phone_state)
      VALUES (CASE WHEN v_mini IS NOT NULL AND (v_head ILIKE '%mini%' OR coalesce(m->'ad'->>'account', '') ILIKE '%mini%') THEN v_mini ELSE v_brand.id END,
              'whatsapp', v_wa, false, left(btrim(coalesce(m->>'name', '')), 80), v_head, v_ad, m->>'phoneNumberId',
              v_phone, coalesce(v_phone LIKE '+%', false), CASE WHEN v_phone IS NOT NULL THEN now() END, CASE WHEN v_phone IS NULL THEN 'none' ELSE 'confirmed' END)
      RETURNING * INTO v_c;
    ELSE
      UPDATE public.lead_contacts SET
        name = CASE WHEN name = '' THEN left(btrim(coalesce(m->>'name', '')), 80) ELSE name END,
        page_id = m->>'phoneNumberId',
        ad_id = coalesce(v_ad, ad_id),
        source_ad = CASE WHEN v_ad IS NOT NULL AND v_head <> '' THEN v_head ELSE source_ad END,
        ad_again_at = CASE WHEN v_ad IS NOT NULL THEN now() ELSE ad_again_at END
       WHERE id = v_c.id;
      IF v_ad IS NOT NULL AND (v_c.ad_again_at IS NULL OR v_c.ad_again_at < now() - interval '2 minutes') THEN
        PERFORM public.lead_event(v_c.id, 'Came back from the ad ' || CASE WHEN v_head <> '' THEN v_head ELSE v_ad END);
      END IF;
    END IF;

    v_body := btrim(coalesce(m->>'body', ''));
    IF v_body = '' THEN
      v_body := CASE m->>'kind' WHEN 'image' THEN '[Photo]' WHEN 'video' THEN '[Video]' WHEN 'audio' THEN '[Voice message]'
                  WHEN 'document' THEN '[File]' WHEN 'sticker' THEN '[Sticker]' WHEN 'location' THEN '[Location]' ELSE '[Message]' END;
    END IF;
    v_body := left(v_body, 4096);
    v_found := public.lead_find_phone(v_body);
    INSERT INTO public.lead_messages (contact_id, direction, sender, body, phone_found, external_id, media_id, media_mime, created_at, reply_to_mid)
    VALUES (v_c.id, 'in', 'customer', v_body, v_found, m->>'externalId', CASE WHEN m->>'mediaId' ~ '^[0-9]{5,32}$' THEN m->>'mediaId' END,
            left(nullif(m->>'mediaMime', ''), 120), coalesce(public.lead_meta_time(m->>'sentAt'), now()), left(nullif(m->>'replyToMid', ''), 300));
    UPDATE public.lead_contacts
       SET (last_at, last_dir, last_text) = (SELECT l.created_at, l.direction, left(l.body, 200) FROM public.lead_messages l WHERE l.contact_id = v_c.id ORDER BY l.created_at DESC, l.id DESC LIMIT 1), updated_at = now(),
           phone = CASE WHEN phone_state = 'none' AND v_found IS NOT NULL THEN v_found ELSE phone END,
           phone_at = CASE WHEN phone_state = 'none' AND v_found IS NOT NULL THEN now() ELSE phone_at END,
           phone_state = CASE WHEN phone_state = 'none' AND v_found IS NOT NULL THEN 'detected' ELSE phone_state END
     WHERE id = v_c.id;
    IF v_new THEN
      PERFORM public.lead_event(v_c.id, CASE WHEN v_head = '' THEN 'Came in on WhatsApp' ELSE 'Came in from the ad ' || v_head END);
    END IF;
    IF v_found IS NOT NULL AND v_c.phone_state = 'none' THEN
      PERFORM public.lead_event(v_c.id, 'Phone found in the message');
    END IF;
    v_taken := v_taken + 1;
    IF NOT v_c.id = ANY (v_ids) THEN
      v_ids := v_ids || v_c.id;
    END IF;
  END LOOP;
  -- Every delivery is logged, as the CRM's are.
  IF p_payload IS NOT NULL THEN
    INSERT INTO public.crm_channel_events (channel, status, message, counts, payload)
    VALUES ('whatsapp', CASE WHEN v_taken > 0 OR jsonb_array_length(coalesce(p_messages, '[]'::jsonb)) = 0 THEN 'applied' ELSE 'ignored' END, 'Lead View',
            jsonb_build_object('messages', v_taken, 'ignored', v_ignored), p_payload);
  END IF;
  RETURN jsonb_build_object('messages', v_taken, 'ignored', v_ignored, 'contacts', to_jsonb(v_ids));
END
$fn$;

-- What became of the messages Lead View sent: WhatsApp says it message by message (delivered, read, failed and why).
CREATE OR REPLACE FUNCTION public.lead_ingest_whatsapp_status(p_statuses jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE
  s jsonb;
  v_m public.lead_messages;
  n integer := 0;
BEGIN
  FOR s IN SELECT * FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_statuses) = 'array' THEN p_statuses ELSE '[]'::jsonb END) LOOP
    SELECT m.* INTO v_m FROM public.lead_messages m JOIN public.lead_contacts c ON c.id = m.contact_id AND c.channel = 'whatsapp'
     WHERE m.external_id = s->>'externalId' AND m.direction = 'out';
    CONTINUE WHEN NOT FOUND;
    IF s->>'status' = 'failed' THEN
      UPDATE public.lead_messages SET delivery = 'failed', delivery_error = left(coalesce(nullif(btrim(s->>'error'), ''), 'WhatsApp did not deliver it.'), 300) WHERE id = v_m.id;
      UPDATE public.lead_contacts SET updated_at = now() WHERE id = v_m.contact_id;
      n := n + 1;
    ELSIF s->>'status' IN ('delivered', 'read') THEN
      UPDATE public.lead_contacts SET customer_delivered_at = greatest(customer_delivered_at, v_m.created_at),
             customer_read_at = CASE WHEN s->>'status' = 'read' THEN greatest(customer_read_at, v_m.created_at) ELSE customer_read_at END
       WHERE id = v_m.contact_id;
      n := n + 1;
    END IF;
  END LOOP;
  RETURN n;
END
$fn$;

-- The customer's reactions, onto the messages they react to (an empty emoji takes one off); never a message of their own.
CREATE OR REPLACE FUNCTION public.lead_ingest_whatsapp_reactions(p_reactions jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE
  x jsonb;
  v_contact uuid;
  n integer := 0;
BEGIN
  FOR x IN SELECT * FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_reactions) = 'array' THEN p_reactions ELSE '[]'::jsonb END) LOOP
    UPDATE public.lead_messages m SET their_reaction = nullif(left(coalesce(x->>'emoji', ''), 16), '')
      FROM public.lead_contacts c
     WHERE c.id = m.contact_id AND c.channel = 'whatsapp' AND m.external_id = nullif(x->>'target', '')
    RETURNING m.contact_id INTO v_contact;
    CONTINUE WHEN NOT FOUND;
    UPDATE public.lead_contacts SET updated_at = now() WHERE id = v_contact;
    n := n + 1;
  END LOOP;
  RETURN n;
END
$fn$;

-- Settings › Connect page › WhatsApp: the brand's number and its WhatsApp Business Account. No reply rule: a person answers.
CREATE OR REPLACE FUNCTION public.lead_connect_whatsapp(p_data jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE
  v_number text := btrim(coalesce(p_data->>'externalId', ''));
  v_account text := btrim(coalesce(p_data->>'pageId', ''));
  v_brand uuid;
  v_id uuid;
  v_actor text;
BEGIN
  PERFORM public.lead_need(ARRAY['leads.manage'], 'Connecting a number needs Lead View · Manage.');
  v_actor := public.lead_actor_name();
  IF v_number !~ '^[0-9]{5,30}$' OR v_account !~ '^[0-9]{5,30}$' THEN
    RAISE EXCEPTION 'Pick a WhatsApp number to connect.' USING ERRCODE = '22023';
  END IF;
  SELECT id INTO v_brand FROM public.lead_brands WHERE id::text = p_data->>'brandId' AND deleted_at IS NULL;
  IF v_brand IS NULL THEN
    RAISE EXCEPTION 'Pick the number''s brand.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.lead_pages WHERE channel = 'whatsapp' AND external_id = v_number) THEN
    RAISE EXCEPTION 'That number is connected already.' USING ERRCODE = '23505';
  END IF;
  IF EXISTS (SELECT 1 FROM public.lead_pages WHERE channel = 'whatsapp' AND brand_id = v_brand) THEN
    RAISE EXCEPTION 'That brand has a WhatsApp number already — disconnect it first.' USING ERRCODE = '23505';
  END IF;
  INSERT INTO public.lead_pages (brand_id, channel, external_id, page_id, name, connected_by, connected_by_name, updated_by_name)
  VALUES (v_brand, 'whatsapp', v_number, v_account, left(btrim(coalesce(p_data->>'name', '')), 120), auth.uid(), v_actor, v_actor)
  RETURNING id INTO v_id;
  RETURN v_id;
END
$fn$;

-- A WhatsApp conversation's number, account and customer: what sending it an approved template needs.
CREATE OR REPLACE FUNCTION public.lead_whatsapp_account(p_contact uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
BEGIN
  PERFORM public.lead_need(ARRAY['leads.create'], 'Replying needs Lead View · Create.');
  RETURN (SELECT jsonb_build_object('isTest', c.is_test, 'number', c.page_id, 'waId', c.external_id, 'name', c.name, 'account', p.page_id)
            FROM public.lead_contacts c LEFT JOIN public.lead_pages p ON p.channel = 'whatsapp' AND p.external_id = c.page_id
           WHERE c.id = p_contact AND c.channel = 'whatsapp');
END
$fn$;

REVOKE ALL ON FUNCTION public.lead_whatsapp_lines(), public.lead_ingest_whatsapp(jsonb, jsonb), public.lead_ingest_whatsapp_status(jsonb), public.lead_ingest_whatsapp_reactions(jsonb),
  public.lead_connect_whatsapp(jsonb), public.lead_whatsapp_account(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lead_whatsapp_lines(), public.lead_ingest_whatsapp(jsonb, jsonb), public.lead_ingest_whatsapp_status(jsonb), public.lead_ingest_whatsapp_reactions(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.lead_connect_whatsapp(jsonb), public.lead_whatsapp_account(uuid) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
