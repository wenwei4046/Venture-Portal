-- ═══ Lead View › Calendar: a customer booked to a showroom (the owner, 2 Jan 2027: "约顾客来门市 … 一本 calendar"; "满了就不可以再约，由 database
-- 检查，两个人同一秒约同一格也不可以超过"; "这是唯一的一份") ═══
-- Until now Lead View kept when Appointment was ticked, never which day or hour; nobody had ever ticked it, for a lead had to be handed over first
-- and none was. One table of visits booked; each showroom its own hours and places; whoever books takes the same lock.
--
--   lead_calendar_shops    a showroom's hours, closed days, length of a slot, places in one, how far ahead, its address for the customer, and
--                          whether it takes bookings (off until switched on). A row a showroom of Marketing › Showroom Link, made with it.
--   lead_bookings          one visit: which chat (none for somebody who rang), showroom, start, how many people, what they come to see, a line for
--                          the showroom, who booked, how it stands, and its own story (`log`).
--   lead_booking_write     the one way a booking is made or moved, whoever does it; the doors that ask for permission stand before it.
--   lead_calendar, lead_booking_places (View) · lead_book, lead_booking_change, lead_booking_say (Edit) · lead_save_calendar (Manage)
--
-- A lead's status follows: booked is Appointment, handed over or not, with a phone or without; came is Came; cancelled goes back. `appt_at` and
-- `came_at` are written with the booking, in the same step, so that the Inbox's counts need not look for one.
-- Nothing is sent to anybody from here. The CRM's calendar is not touched.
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

-- ── 1. What is kept ──

CREATE TABLE IF NOT EXISTS public.lead_calendar_shops (
  shop text PRIMARY KEY REFERENCES public.showroom_log_shops (id) ON DELETE CASCADE,
  taking boolean NOT NULL DEFAULT false,
  -- As lead_business_hours keeps them: seven days, Monday first; days that differ. '00:00' closes at midnight.
  week jsonb NOT NULL DEFAULT '[{"day":1,"on":true,"from":"11:00","to":"21:00"},{"day":2,"on":true,"from":"11:00","to":"21:00"},{"day":3,"on":true,"from":"11:00","to":"21:00"},{"day":4,"on":true,"from":"11:00","to":"21:00"},{"day":5,"on":true,"from":"11:00","to":"21:00"},{"day":6,"on":true,"from":"11:00","to":"21:00"},{"day":7,"on":true,"from":"11:00","to":"21:00"}]'::jsonb,
  specials jsonb NOT NULL DEFAULT '[]'::jsonb,
  minutes smallint NOT NULL DEFAULT 60 CHECK (minutes IN (30, 60, 90, 120)),
  places smallint NOT NULL DEFAULT 5 CHECK (places BETWEEN 1 AND 50),
  days smallint NOT NULL DEFAULT 14 CHECK (days BETWEEN 1 AND 60),
  address text NOT NULL DEFAULT '' CHECK (length(address) <= 300),
  map_url text NOT NULL DEFAULT '' CHECK (map_url = '' OR (map_url ~ '^https://' AND length(map_url) <= 300)),
  updated_by_name text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.lead_calendar_shops ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lead_calendar_shops FROM PUBLIC, anon, authenticated;
SELECT public.audit_register('lead_calendar_shops', 'Lead View calendar: showrooms', 'Member services', '{leads}', 'all', p_keys => '{shop}', p_labels => '{shop}', p_ignore => '{updated_at}');

-- Every showroom has its row, one made tomorrow too.
CREATE OR REPLACE FUNCTION public.lead_calendar_shop_new()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO lead_calendar_shops (shop) VALUES (NEW.id) ON CONFLICT DO NOTHING;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.lead_calendar_shop_new() FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE TRIGGER lead_calendar_shop_new AFTER INSERT ON public.showroom_log_shops FOR EACH ROW EXECUTE FUNCTION public.lead_calendar_shop_new();
-- The two there are: 11 AM to 9 PM every day, the owner's word; where each is, as General info › Showrooms says it.
INSERT INTO public.lead_calendar_shops (shop, address, map_url)
SELECT s.id, coalesce(x.address, ''), coalesce(x.map_url, '') FROM public.showroom_log_shops s LEFT JOIN (VALUES
  ('PJ', '51, Jln Utara, PJS 12, 46200 Petaling Jaya, Selangor', 'https://maps.app.goo.gl/cGbFfNvQMpt9kZCB9'),
  ('CKJ', 'Lot 109, Ground Floor, 109, Jalan SS 25/2, Taman Mayang, 47301 Petaling Jaya, Selangor', 'https://maps.app.goo.gl/ncsUvDNHZpaK6Wco8')) x(shop, address, map_url) ON x.shop = s.id
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.lead_bookings (
  id uuid PRIMARY KEY,
  shop text NOT NULL REFERENCES public.showroom_log_shops (id),
  starts_at timestamptz NOT NULL,
  minutes smallint NOT NULL,
  contact_id uuid REFERENCES public.lead_contacts (id) ON DELETE SET NULL,
  brand_id uuid REFERENCES public.lead_brands (id),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  -- Of somebody with no chat; a chat's stands on its card.
  phone text NOT NULL DEFAULT '' CHECK (phone ~ '^[0-9+]{0,20}$'),
  people smallint CHECK (people BETWEEN 1 AND 30),
  kinds text[] NOT NULL CHECK (cardinality(kinds) > 0 AND kinds <@ ARRAY['Sofa', 'Mattress', 'Bed frame', 'Dining', 'Accessory']),
  products text NOT NULL DEFAULT '' CHECK (length(products) <= 300),
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 200),
  by_kind text NOT NULL CHECK (by_kind IN ('ai', 'cs', 'showroom')),
  by_name text NOT NULL DEFAULT '',
  state text NOT NULL DEFAULT 'booked' CHECK (state IN ('booked', 'confirmed', 'moved', 'cancelled', 'came', 'no_show')),
  log jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS lead_bookings_when ON public.lead_bookings (shop, starts_at);
CREATE INDEX IF NOT EXISTS lead_bookings_whose ON public.lead_bookings (contact_id, starts_at DESC) WHERE contact_id IS NOT NULL;
ALTER TABLE public.lead_bookings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lead_bookings FROM PUBLIC, anon, authenticated;
SELECT public.audit_register('lead_bookings', 'Lead View calendar: visits booked', 'Member services', '{leads}', 'all', p_labels => '{name}', p_ignore => '{updated_at,log}');

-- ── 2. Whether a time may be had ──

-- "Sat 9 Jan, 2:00 pm", as the office's clock has it.
CREATE OR REPLACE FUNCTION public.lead_when(p_at timestamptz)
RETURNS text LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT to_char(p_at AT TIME ZONE 'Asia/Kuala_Lumpur', 'FMDy FMDD Mon, FMHH12:MI am')
$$;

-- Refuses in words, or answers nothing. `p_except`: the booking that is being moved. Whoever calls it holds the day's lock (lead_booking_write).
CREATE OR REPLACE FUNCTION public.lead_slot_check(p_shop text, p_start timestamptz, p_except uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r lead_calendar_shops;
  v_name text := (SELECT name FROM showroom_log_shops WHERE id = p_shop);
  v_local timestamp := p_start AT TIME ZONE 'Asia/Kuala_Lumpur';
  v_day date := v_local::date;
  v_at integer := extract(hour FROM v_local)::int * 60 + extract(minute FROM v_local)::int;
  s jsonb; v_from text; v_to text; v_open integer; v_shut integer;
BEGIN
  SELECT * INTO r FROM lead_calendar_shops WHERE shop = p_shop;
  IF r.shop IS NULL OR NOT r.taking THEN RAISE EXCEPTION 'That showroom takes no bookings.' USING ERRCODE = '22023'; END IF;
  IF p_start + make_interval(mins => r.minutes) <= now() THEN RAISE EXCEPTION 'That time has passed.' USING ERRCODE = '22023'; END IF;
  IF v_day > (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date + r.days THEN RAISE EXCEPTION 'Book within the next % days.', r.days USING ERRCODE = '22023'; END IF;
  SELECT x INTO s FROM jsonb_array_elements(r.specials) x WHERE v_day BETWEEN (x ->> 'from')::date AND (x ->> 'to')::date ORDER BY x ->> 'from' DESC LIMIT 1;
  IF s IS NULL THEN
    SELECT x INTO s FROM jsonb_array_elements(r.week) x WHERE (x ->> 'day')::int = extract(isodow FROM v_day)::int;
    IF (s ->> 'on')::boolean THEN v_from := s ->> 'from'; v_to := s ->> 'to'; END IF;
  ELSIF s ->> 'mode' = 'custom' THEN v_from := s ->> 'open'; v_to := s ->> 'close'; END IF;
  IF v_from IS NULL THEN RAISE EXCEPTION '% is closed that day.', v_name USING ERRCODE = '22023'; END IF;
  v_open := left(v_from, 2)::int * 60 + right(v_from, 2)::int;
  v_shut := CASE WHEN v_to = '00:00' THEN 1440 ELSE left(v_to, 2)::int * 60 + right(v_to, 2)::int END;
  IF v_at < v_open OR v_at + r.minutes > v_shut OR (v_at - v_open) % r.minutes <> 0 OR extract(second FROM v_local) <> 0 THEN
    RAISE EXCEPTION '% takes no booking at that time.', v_name USING ERRCODE = '22023';
  END IF;
  -- Whoever is there at that hour, one booked before the slots were made longer or shorter too.
  IF (SELECT count(*) FROM lead_bookings b WHERE b.shop = p_shop AND b.id IS DISTINCT FROM p_except AND b.state NOT IN ('cancelled', 'no_show')
       AND b.starts_at < p_start + make_interval(mins => r.minutes) AND b.starts_at > p_start - interval '2 hours' AND b.starts_at + make_interval(mins => b.minutes) > p_start) >= r.places THEN
    RAISE EXCEPTION '% is full at %. Choose another time.', v_name, lead_when(p_start) USING ERRCODE = '22023';
  END IF;
END $$;

-- ── 3. A booking made, or moved ──

CREATE OR REPLACE FUNCTION public.lead_booking_json(b public.lead_bookings)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_phone text := b.phone;
BEGIN
  IF b.contact_id IS NOT NULL THEN SELECT coalesce(c.phone, b.phone) INTO v_phone FROM lead_contacts c WHERE c.id = b.contact_id; END IF;
  RETURN jsonb_build_object('id', b.id, 'shop', b.shop, 'shopName', (SELECT name FROM showroom_log_shops WHERE id = b.shop), 'start', b.starts_at, 'minutes', b.minutes, 'contactId', b.contact_id, 'brandId', b.brand_id, 'name', b.name,
    'phone', v_phone, 'people', b.people, 'kinds', to_jsonb(b.kinds), 'products', b.products, 'note', b.note, 'by', b.by_kind, 'byName', b.by_name, 'state', b.state,
    'log', b.log, 'createdAt', b.created_at);
END $$;

-- New where there is none of that id, else its time, showroom and words changed. Every door comes through here, and takes its locks in one order:
-- the chat, the booking, the showroom's day. So two people at one second wait for each other, and the last place goes to one of them.
CREATE OR REPLACE FUNCTION public.lead_booking_write(p_id uuid, p jsonb, p_by text, p_who text)
RETURNS public.lead_bookings LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b lead_bookings; c lead_contacts; s showroom_log_shops;
  v_new boolean; v_moved boolean; v_contact uuid; v_start timestamptz; v_brand uuid; v_what text;
  v_kinds text[] := ARRAY(SELECT k FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(p -> 'kinds') = 'array' THEN p -> 'kinds' ELSE '[]'::jsonb END) WITH ORDINALITY x(k, i) GROUP BY k ORDER BY min(i));
  v_name text := regexp_replace(btrim(coalesce(p ->> 'name', '')), '\s+', ' ', 'g');
  v_phone text := lead_phone_digits(p ->> 'phone');
  v_products text := btrim(coalesce(p ->> 'products', ''));
  v_note text := btrim(coalesce(p ->> 'note', ''));
BEGIN
  IF p_id IS NULL OR coalesce(p ->> 'start', '') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}' THEN RAISE EXCEPTION 'Pick a day and a time.' USING ERRCODE = '22023'; END IF;
  IF cardinality(v_kinds) = 0 OR NOT v_kinds <@ ARRAY['Sofa', 'Mattress', 'Bed frame', 'Dining', 'Accessory'] THEN RAISE EXCEPTION 'What do they come to see?' USING ERRCODE = '22023'; END IF;
  IF coalesce(p ->> 'people', '') !~ '^(|[1-9]|[12][0-9]|30)$' THEN RAISE EXCEPTION 'How many people: 1 to 30.' USING ERRCODE = '22023'; END IF;
  IF length(v_name) > 80 OR length(v_products) > 300 OR length(v_note) > 200 OR length(v_phone) > 20 THEN RAISE EXCEPTION 'A field is too long.' USING ERRCODE = '22023'; END IF;
  v_start := (p ->> 'start')::timestamptz;

  SELECT * INTO b FROM lead_bookings WHERE id = p_id;
  v_new := b.id IS NULL;
  v_contact := CASE WHEN v_new THEN nullif(p ->> 'contactId', '')::uuid ELSE b.contact_id END;
  IF v_contact IS NOT NULL THEN
    SELECT * INTO c FROM lead_contacts WHERE id = v_contact FOR UPDATE;
    IF c.id IS NULL THEN RAISE EXCEPTION 'That conversation is gone.' USING ERRCODE = 'P0002'; END IF;
    IF c.is_test THEN RAISE EXCEPTION 'A test chat takes no place in the calendar.' USING ERRCODE = '22023'; END IF;
  END IF;
  IF NOT v_new THEN
    SELECT * INTO b FROM lead_bookings WHERE id = p_id FOR UPDATE;
    IF b.state NOT IN ('booked', 'confirmed', 'moved') THEN RAISE EXCEPTION 'That visit is over. Book a new one.' USING ERRCODE = '22023'; END IF;
  END IF;
  IF v_name = '' THEN v_name := left(btrim(coalesce(c.name, '')), 80); END IF;
  IF v_name = '' THEN RAISE EXCEPTION 'Whose visit is it? A name, please.' USING ERRCODE = '22023'; END IF;

  SELECT * INTO s FROM showroom_log_shops WHERE id = btrim(coalesce(p ->> 'shop', ''));
  IF s.id IS NULL THEN RAISE EXCEPTION 'Choose a showroom.' USING ERRCODE = '22023'; END IF;
  v_brand := CASE WHEN v_new THEN coalesce(c.brand_id, nullif(p ->> 'brandId', '')::uuid, s.brand) ELSE b.brand_id END;
  -- A brand with showrooms of its own goes to those; one with none (2990s mini) to any.
  IF EXISTS (SELECT 1 FROM lead_outlets o WHERE o.brand_id = v_brand AND o.deleted_at IS NULL)
     AND NOT EXISTS (SELECT 1 FROM lead_outlets o WHERE o.brand_id = v_brand AND o.deleted_at IS NULL AND o.id = ANY (s.outlet_ids)) THEN
    RAISE EXCEPTION '% is not that brand’s showroom.', s.name USING ERRCODE = '22023';
  END IF;

  v_moved := NOT v_new AND (b.starts_at, b.shop) IS DISTINCT FROM (v_start, s.id);
  -- One whose hour is over is not moved on: it would never be told whether they came.
  IF v_moved AND b.starts_at + make_interval(mins => b.minutes) <= now() THEN RAISE EXCEPTION 'Its time has passed. Say whether they came, then book a new visit.' USING ERRCODE = '22023'; END IF;
  IF v_new OR v_moved THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('lead-slot ' || s.id || ' ' || (v_start AT TIME ZONE 'Asia/Kuala_Lumpur')::date, 0));
    -- Pressed twice: the first is the booking.
    IF v_new THEN SELECT * INTO b FROM lead_bookings WHERE id = p_id; IF b.id IS NOT NULL THEN RETURN b; END IF; END IF;
    IF v_contact IS NOT NULL THEN
      SELECT lead_when(x.starts_at) INTO v_what FROM lead_bookings x
       WHERE x.contact_id = v_contact AND x.id <> p_id AND x.state IN ('booked', 'confirmed', 'moved') AND x.starts_at + make_interval(mins => x.minutes) > now() ORDER BY x.starts_at LIMIT 1;
      IF v_what IS NOT NULL THEN RAISE EXCEPTION 'They are booked already: %. Change that one.', v_what USING ERRCODE = '22023'; END IF;
    END IF;
    PERFORM lead_slot_check(s.id, v_start, p_id);
  END IF;

  IF v_new THEN
    v_what := 'Booked ' || lead_when(v_start);
    INSERT INTO lead_bookings (id, shop, starts_at, minutes, contact_id, brand_id, name, phone, people, kinds, products, note, by_kind, by_name, log)
    VALUES (p_id, s.id, v_start, (SELECT minutes FROM lead_calendar_shops WHERE shop = s.id), v_contact, v_brand, v_name, CASE WHEN v_contact IS NULL THEN v_phone ELSE '' END,
      nullif(p ->> 'people', '')::smallint, v_kinds, v_products, v_note, p_by, left(p_who, 80), jsonb_build_array(jsonb_build_object('at', now(), 'by', left(p_who, 80), 'what', v_what)))
    RETURNING * INTO b;
  ELSE
    v_what := CASE WHEN v_moved THEN 'Moved to ' || lead_when(v_start) || CASE WHEN b.shop <> s.id THEN ', ' || s.name ELSE '' END ELSE 'Changed' END;
    UPDATE lead_bookings x SET shop = s.id, starts_at = v_start, name = v_name, phone = CASE WHEN x.contact_id IS NULL THEN v_phone ELSE x.phone END, people = nullif(p ->> 'people', '')::smallint,
      kinds = v_kinds, products = v_products, note = v_note, updated_at = now(),
      minutes = CASE WHEN v_moved THEN (SELECT minutes FROM lead_calendar_shops WHERE shop = s.id) ELSE x.minutes END, state = CASE WHEN v_moved THEN 'moved' ELSE x.state END,
      log = CASE WHEN (x.starts_at, x.shop, x.name, x.people, x.kinds, x.products, x.note) IS DISTINCT FROM (v_start, s.id, v_name, nullif(p ->> 'people', '')::smallint, v_kinds, v_products, v_note)
                 THEN x.log || jsonb_build_object('at', now(), 'by', left(p_who, 80), 'what', v_what) ELSE x.log END
     WHERE x.id = p_id RETURNING * INTO b;
  END IF;
  IF v_contact IS NOT NULL AND (v_new OR v_moved) THEN
    -- Somebody lost who books is lost no more; one who did not come last time is asked nothing of it.
    UPDATE lead_contacts SET appt = 'booked', appt_at = CASE WHEN v_new THEN now() ELSE coalesce(appt_at, now()) END, shown = CASE WHEN shown = 'no_show' THEN 'unknown' ELSE shown END,
      lost_at = NULL, lost_reason = '', stage_by_name = left(p_who, 80), updated_at = now() WHERE id = v_contact;
    INSERT INTO lead_events (contact_id, what, actor_name, actor_user) VALUES (v_contact, left('Visit ' || lower(left(v_what, 1)) || substr(v_what, 2) || CASE WHEN v_new THEN ' · ' || s.name ELSE '' END, 200), p_who, auth.uid());
  END IF;
  RETURN b;
END $$;

-- What became of it: cancelled · came · no_show; `booked` takes one of those back.
CREATE OR REPLACE FUNCTION public.lead_booking_became(p_id uuid, p_state text, p_who text)
RETURNS public.lead_bookings LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b lead_bookings; v_contact uuid; v_what text;
BEGIN
  IF p_state IS NULL OR p_state NOT IN ('cancelled', 'came', 'no_show', 'booked') THEN RAISE EXCEPTION 'Came, no show or cancelled.' USING ERRCODE = '22023'; END IF;
  SELECT contact_id INTO v_contact FROM lead_bookings WHERE id = p_id;
  PERFORM 1 FROM lead_contacts WHERE id = v_contact FOR UPDATE;
  SELECT * INTO b FROM lead_bookings WHERE id = p_id FOR UPDATE;
  IF b.id IS NULL THEN RAISE EXCEPTION 'That booking is gone.' USING ERRCODE = 'P0002'; END IF;
  IF b.state = p_state OR (p_state = 'booked' AND b.state IN ('confirmed', 'moved')) THEN RETURN b; END IF;
  IF p_state = 'cancelled' AND b.state IN ('came', 'no_show') THEN RAISE EXCEPTION 'That visit is over.' USING ERRCODE = '22023'; END IF;
  IF p_state IN ('came', 'no_show') AND b.state = 'cancelled' THEN RAISE EXCEPTION 'That visit was cancelled.' USING ERRCODE = '22023'; END IF;
  IF p_state IN ('came', 'no_show') AND (b.starts_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date > (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date THEN
    RAISE EXCEPTION 'They come on %. That day has not begun.', lead_when(b.starts_at) USING ERRCODE = '22023';
  END IF;
  IF p_state = 'booked' AND b.state = 'cancelled' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('lead-slot ' || b.shop || ' ' || (b.starts_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date, 0));
    IF EXISTS (SELECT 1 FROM lead_bookings x WHERE x.contact_id = v_contact AND x.id <> p_id AND x.state IN ('booked', 'confirmed', 'moved') AND x.starts_at + make_interval(mins => x.minutes) > now()) THEN
      RAISE EXCEPTION 'They are booked for another time since.' USING ERRCODE = '22023';
    END IF;
    PERFORM lead_slot_check(b.shop, b.starts_at, p_id);
  END IF;
  v_what := CASE p_state WHEN 'cancelled' THEN 'Cancelled' WHEN 'came' THEN 'Came' WHEN 'no_show' THEN 'Did not come' ELSE 'Booked again' END;
  UPDATE lead_bookings SET state = p_state, updated_at = now(), log = log || jsonb_build_object('at', now(), 'by', left(p_who, 80), 'what', v_what) WHERE id = p_id RETURNING * INTO b;
  IF v_contact IS NOT NULL THEN
    UPDATE lead_contacts c SET
      came_at = CASE WHEN p_state = 'came' THEN coalesce(c.came_at, now()) WHEN c.closed_at IS NOT NULL OR x.came THEN c.came_at END,
      shown = CASE WHEN p_state = 'came' OR x.came THEN 'came' WHEN p_state = 'no_show' THEN 'no_show' ELSE 'unknown' END,
      appt = CASE WHEN x.any_left THEN 'booked' ELSE 'unknown' END, appt_at = CASE WHEN x.any_left THEN coalesce(c.appt_at, now()) END,
      stage_by_name = left(p_who, 80), updated_at = now()
     FROM (SELECT coalesce(bool_or(y.state = 'came'), false) came, coalesce(bool_or(y.state <> 'cancelled'), false) any_left FROM lead_bookings y WHERE y.contact_id = v_contact) x
     WHERE c.id = v_contact;
    INSERT INTO lead_events (contact_id, what, actor_name, actor_user)
    VALUES (v_contact, CASE p_state WHEN 'cancelled' THEN 'Visit cancelled · ' || lead_when(b.starts_at) WHEN 'came' THEN 'Came to the showroom' WHEN 'no_show' THEN 'Did not come · ' || lead_when(b.starts_at)
      ELSE 'Visit booked again · ' || lead_when(b.starts_at) END, p_who, auth.uid());
  END IF;
  RETURN b;
END $$;
REVOKE ALL ON FUNCTION public.lead_calendar_shop_new(), public.lead_when(timestamptz), public.lead_slot_check(text, timestamptz, uuid), public.lead_booking_json(public.lead_bookings),
  public.lead_booking_write(uuid, jsonb, text, text), public.lead_booking_became(uuid, text, text) FROM PUBLIC, anon, authenticated;

-- ── 4. Lead View's doors ──

-- Is a showroom one of the caller's (nobody's ticks: every one)?
CREATE OR REPLACE FUNCTION public.lead_shop_mine(p_shop text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v uuid[] := lead_my_outlets();
BEGIN
  RETURN v IS NULL OR EXISTS (SELECT 1 FROM showroom_log_shops s WHERE s.id = p_shop AND s.outlet_ids && v);
END $$;

-- Each showroom as the pages need it. `taken`: how many are booked at each start from today on, for whoever picks a time.
CREATE OR REPLACE FUNCTION public.lead_booking_places()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_scope uuid[];
BEGIN
  PERFORM lead_need(ARRAY['leads.view'], 'Lead View needs Lead View · View.');
  v_scope := lead_my_outlets();
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'taking', r.taking, 'week', r.week, 'specials', r.specials, 'minutes', r.minutes, 'places', r.places, 'days', r.days,
      'address', r.address, 'mapUrl', r.map_url, 'outletIds', to_jsonb(s.outlet_ids),
      'brandIds', (SELECT coalesce(jsonb_agg(DISTINCT o.brand_id), '[]'::jsonb) FROM lead_outlets o WHERE o.id = ANY (s.outlet_ids) AND o.deleted_at IS NULL),
      'taken', (SELECT coalesce(jsonb_object_agg(t.k, t.n), '{}'::jsonb) FROM (
         SELECT to_char(b.starts_at AT TIME ZONE 'Asia/Kuala_Lumpur', 'YYYY-MM-DD"T"HH24:MI') k, count(*) n FROM lead_bookings b
          WHERE b.shop = s.id AND b.state NOT IN ('cancelled', 'no_show') AND b.starts_at >= (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur' GROUP BY 1) t)) ORDER BY s.sort_order, s.name)
    FROM showroom_log_shops s JOIN lead_calendar_shops r ON r.shop = s.id WHERE v_scope IS NULL OR s.outlet_ids && v_scope), '[]'::jsonb);
END $$;

-- The bookings of some days, both counted, 62 at most.
CREATE OR REPLACE FUNCTION public.lead_calendar(p_from date, p_to date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_scope uuid[];
BEGIN
  PERFORM lead_need(ARRAY['leads.view'], 'Lead View needs Lead View · View.');
  IF p_from IS NULL OR p_to IS NULL OR p_to < p_from OR p_to - p_from > 62 THEN RAISE EXCEPTION 'A range of days, 62 at most.' USING ERRCODE = '22023'; END IF;
  v_scope := lead_my_outlets();
  RETURN coalesce((SELECT jsonb_agg(lead_booking_json(b) ORDER BY b.starts_at, b.created_at) FROM lead_bookings b JOIN showroom_log_shops s ON s.id = b.shop
    WHERE b.starts_at >= p_from::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur' AND b.starts_at < (p_to + 1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur' AND (v_scope IS NULL OR s.outlet_ids && v_scope)), '[]'::jsonb);
END $$;

-- A chat's own, for its panel: the one to come, else the last. Asked with the chat that is opened, never with the list.
CREATE OR REPLACE FUNCTION public.lead_booking_of(p_contact uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b lead_bookings;
BEGIN
  SELECT * INTO b FROM lead_bookings x WHERE x.contact_id = p_contact
   ORDER BY (x.state IN ('booked', 'confirmed', 'moved') AND x.starts_at + make_interval(mins => x.minutes) > now()) DESC, x.starts_at DESC LIMIT 1;
  RETURN CASE WHEN b.id IS NOT NULL THEN lead_booking_json(b) END;
END $$;

CREATE OR REPLACE FUNCTION public.lead_book(p_id uuid, p jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b lead_bookings; c lead_contacts;
BEGIN
  PERFORM public.lead_need(ARRAY['leads.edit'], 'Booking a visit needs Lead View · Edit.');
  -- The same press sent again: the visit it made.
  SELECT * INTO b FROM lead_bookings WHERE id = p_id;
  IF b.id IS NOT NULL THEN
    IF NOT lead_shop_mine(b.shop) THEN RAISE EXCEPTION 'That booking is gone.' USING ERRCODE = 'P0002'; END IF;
    RETURN lead_booking_json(b);
  END IF;
  IF nullif(p ->> 'contactId', '') IS NOT NULL THEN
    SELECT * INTO c FROM lead_contacts WHERE id = (p ->> 'contactId')::uuid;
    IF c.id IS NULL OR NOT (lead_my_brands() IS NULL OR c.brand_id = ANY (lead_my_brands())) OR NOT lead_outlet_ok(lead_my_outlets(), c.outlet_by, c.outlet_id, c.ad_id) THEN
      RAISE EXCEPTION 'That conversation is gone.' USING ERRCODE = 'P0002';
    END IF;
  END IF;
  IF NOT lead_shop_mine(p ->> 'shop') THEN RAISE EXCEPTION 'That showroom is not one of yours.' USING ERRCODE = '42501'; END IF;
  RETURN lead_booking_json(lead_booking_write(p_id, p, 'cs', lead_actor_name()));
END $$;

CREATE OR REPLACE FUNCTION public.lead_booking_change(p_id uuid, p jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_shop text;
BEGIN
  PERFORM public.lead_need(ARRAY['leads.edit'], 'Changing a visit needs Lead View · Edit.');
  SELECT shop INTO v_shop FROM lead_bookings WHERE id = p_id;
  IF v_shop IS NULL OR NOT lead_shop_mine(v_shop) THEN RAISE EXCEPTION 'That booking is gone.' USING ERRCODE = 'P0002'; END IF;
  IF NOT lead_shop_mine(p ->> 'shop') THEN RAISE EXCEPTION 'That showroom is not one of yours.' USING ERRCODE = '42501'; END IF;
  RETURN lead_booking_json(lead_booking_write(p_id, p, 'cs', lead_actor_name()));
END $$;

CREATE OR REPLACE FUNCTION public.lead_booking_say(p_id uuid, p_state text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_shop text;
BEGIN
  PERFORM public.lead_need(ARRAY['leads.edit'], 'Changing a visit needs Lead View · Edit.');
  SELECT shop INTO v_shop FROM lead_bookings WHERE id = p_id;
  IF v_shop IS NULL OR NOT lead_shop_mine(v_shop) THEN RAISE EXCEPTION 'That booking is gone.' USING ERRCODE = 'P0002'; END IF;
  RETURN lead_booking_json(lead_booking_became(p_id, p_state, lead_actor_name()));
END $$;

-- A showroom's hours and places. What is booked already stays where it is.
CREATE OR REPLACE FUNCTION public.lead_save_calendar(p_shop text, p jsonb)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  d jsonb; v_i integer := 0; v_week jsonb := '[]'::jsonb; v_specials jsonb := '[]'::jsonb;
  v_t constant text := '^([01][0-9]|2[0-3]):(00|30)$';
  v_map text := btrim(coalesce(p ->> 'mapUrl', ''));
BEGIN
  PERFORM public.lead_need(ARRAY['leads.manage'], 'A showroom’s hours need Lead View · Manage.');
  IF jsonb_typeof(p -> 'week') IS DISTINCT FROM 'array' OR jsonb_array_length(p -> 'week') <> 7 OR jsonb_typeof(p -> 'specials') IS DISTINCT FROM 'array' OR jsonb_array_length(p -> 'specials') > 200 THEN
    RAISE EXCEPTION 'The hours are not in the right shape.' USING ERRCODE = '22023';
  END IF;
  FOR d IN SELECT * FROM jsonb_array_elements(p -> 'week') LOOP
    v_i := v_i + 1;
    IF coalesce(d ->> 'from', '') !~ v_t OR coalesce(d ->> 'to', '') !~ v_t THEN RAISE EXCEPTION 'A time is on the hour or the half hour.' USING ERRCODE = '22023'; END IF;
    IF (d ->> 'on')::boolean AND d ->> 'to' <> '00:00' AND d ->> 'to' <= d ->> 'from' THEN RAISE EXCEPTION 'A day closes after it opens.' USING ERRCODE = '22023'; END IF;
    v_week := v_week || jsonb_build_object('day', v_i, 'on', coalesce((d ->> 'on')::boolean, false), 'from', d ->> 'from', 'to', d ->> 'to');
  END LOOP;
  FOR d IN SELECT * FROM jsonb_array_elements(p -> 'specials') LOOP
    IF coalesce(d ->> 'from', '') !~ '^\d{4}-\d{2}-\d{2}$' OR coalesce(d ->> 'to', '') !~ '^\d{4}-\d{2}-\d{2}$' OR (d ->> 'from')::date > (d ->> 'to')::date THEN
      RAISE EXCEPTION 'A closed day runs from a day to the same day or later.' USING ERRCODE = '22023';
    END IF;
    IF coalesce(d ->> 'mode', '') NOT IN ('closed', 'custom') OR coalesce(d ->> 'open', '') !~ v_t OR coalesce(d ->> 'close', '') !~ v_t
       OR (d ->> 'mode' = 'custom' AND d ->> 'close' <> '00:00' AND d ->> 'close' <= d ->> 'open') THEN
      RAISE EXCEPTION 'A day is closed, or closes after it opens.' USING ERRCODE = '22023';
    END IF;
    v_specials := v_specials || jsonb_build_object('id', left(coalesce(nullif(d ->> 'id', ''), gen_random_uuid()::text), 40), 'name', left(btrim(coalesce(d ->> 'name', '')), 80),
      'from', d ->> 'from', 'to', d ->> 'to', 'mode', d ->> 'mode', 'open', d ->> 'open', 'close', d ->> 'close');
  END LOOP;
  IF coalesce(p ->> 'minutes', '') !~ '^(30|60|90|120)$' OR coalesce(p ->> 'places', '') !~ '^([1-9]|[1-4][0-9]|50)$' OR coalesce(p ->> 'days', '') !~ '^([1-9]|[1-5][0-9]|60)$' THEN
    RAISE EXCEPTION 'A slot of 30 to 120 minutes, 1 to 50 parties in one, 1 to 60 days ahead.' USING ERRCODE = '22023';
  END IF;
  IF length(btrim(coalesce(p ->> 'address', ''))) > 300 OR (v_map <> '' AND (v_map !~ '^https://' OR length(v_map) > 300)) THEN RAISE EXCEPTION 'The map is a link that begins with https://' USING ERRCODE = '22023'; END IF;
  UPDATE lead_calendar_shops SET taking = coalesce((p ->> 'taking')::boolean, false), week = v_week, specials = v_specials, minutes = (p ->> 'minutes')::smallint, places = (p ->> 'places')::smallint,
    days = (p ->> 'days')::smallint, address = btrim(coalesce(p ->> 'address', '')), map_url = v_map, updated_by_name = lead_actor_name(), updated_at = now() WHERE shop = p_shop;
  IF NOT FOUND THEN RAISE EXCEPTION 'No such showroom.' USING ERRCODE = 'P0002'; END IF;
END $$;

REVOKE ALL ON FUNCTION public.lead_shop_mine(text), public.lead_booking_of(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.lead_booking_places(), public.lead_calendar(date, date), public.lead_book(uuid, jsonb), public.lead_booking_change(uuid, jsonb), public.lead_booking_say(uuid, text),
  public.lead_save_calendar(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lead_booking_places(), public.lead_calendar(date, date), public.lead_book(uuid, jsonb), public.lead_booking_change(uuid, jsonb), public.lead_booking_say(uuid, text),
  public.lead_save_calendar(text, jsonb) TO authenticated, service_role;

-- ── 5. The status follows the booking ──

-- Booked or come counts, handed over or not (twin: stageReached, lib/leads/stage.ts). Nobody had either on the day this was written.
SELECT pg_temp.swap_n('public.lead_stage_of(public.lead_contacts)'::regprocedure,
  $q$WHEN c.closed_at IS NOT NULL THEN 'closed'
    WHEN c.handed_at IS NULL$q$,
  $q$WHEN c.closed_at IS NOT NULL THEN 'closed'
    WHEN c.came_at IS NOT NULL OR c.shown = 'came' THEN 'came' WHEN c.appt_at IS NOT NULL OR c.appt = 'booked' THEN 'appt'
    WHEN c.handed_at IS NULL$q$);
-- Appointment is ticked no more: it is a day and a time. Where there is a booking, Appointment and Came said of the lead are said of that visit.
SELECT pg_temp.swap_n('public.lead_set_stage(uuid,text,numeric)'::regprocedure,
  $q$  SELECT * INTO c FROM public.lead_contacts WHERE id = p_contact FOR UPDATE;
$q$,
  $q$  SELECT * INTO c FROM public.lead_contacts WHERE id = p_contact FOR UPDATE;
  IF p_stage <> 'closed' AND EXISTS (SELECT 1 FROM public.lead_bookings b WHERE b.contact_id = p_contact AND b.state <> 'cancelled') THEN
    IF p_stage NOT IN ('appt', 'came') THEN RAISE EXCEPTION 'They have a visit booked. Cancel it first.' USING ERRCODE = '22023'; END IF;
    PERFORM public.lead_booking_became((SELECT b.id FROM public.lead_bookings b WHERE b.contact_id = p_contact AND b.state <> 'cancelled' ORDER BY b.starts_at DESC LIMIT 1),
      CASE p_stage WHEN 'came' THEN 'came' ELSE 'booked' END, public.lead_actor_name());
    UPDATE public.lead_contacts SET came_at = CASE WHEN p_stage = 'came' THEN coalesce(came_at, now()) END, shown = CASE WHEN p_stage = 'came' THEN 'came' ELSE 'unknown' END,
      closed_at = NULL, sale_value = NULL, lost_at = NULL, lost_reason = '', stage_by_name = public.lead_actor_name(), updated_at = now() WHERE id = p_contact;
    IF c.closed_at IS NOT NULL THEN PERFORM public.lead_event(p_contact, 'Status: not closed'); END IF;
    RETURN;
  END IF;
  IF p_stage = 'appt' THEN
    RAISE EXCEPTION 'An appointment is a day and a time: book the visit.' USING ERRCODE = '22023';
  END IF;
$q$);
-- An opened chat says what is booked.
SELECT pg_temp.swap_n('public.lead_thread(uuid)'::regprocedure,
  $q$'contact', public.lead_contact_json(c),$q$,
  $q$'contact', public.lead_contact_json(c), 'booking', public.lead_booking_of(c.id),$q$);

-- ── 6. Who opens the page ──

-- Three boxes: View reads it, Create books, moves and says who came, Edit sets a showroom's hours and places.
INSERT INTO public.permission_page_tabs (page, tab_id) VALUES ('/leads/calendar', 'lead.calendar') ON CONFLICT DO NOTHING;
INSERT INTO public.permission_tab_cells (tab_id, action, cell) VALUES ('lead.calendar', 'view', 'leads.view'), ('lead.calendar', 'create', 'leads.edit'), ('lead.calendar', 'edit', 'leads.manage') ON CONFLICT DO NOTHING;
-- A title that keeps its ticks (Lead Department, Ultimate): whoever opens Leads opens the Calendar, whoever changes a lead books, whoever changes
-- Settings sets the hours. One that keeps none has the new boxes from its cells. Before the ticks: run again, it moves none.
UPDATE public.permission_templates t SET version = version + 1, updated_at = now()
 WHERE EXISTS (SELECT 1 FROM public.permission_template_tabs x WHERE x.template_id = t.id AND x.tab_id = 'lead.leads')
   AND NOT EXISTS (SELECT 1 FROM public.permission_template_tabs x WHERE x.template_id = t.id AND x.tab_id = 'lead.calendar');
INSERT INTO public.permission_template_tabs (template_id, tab_id, action)
SELECT x.template_id, 'lead.calendar', CASE WHEN x.action = 'view' THEN 'view' WHEN x.tab_id = 'lead.leads' THEN 'create' ELSE 'edit' END FROM public.permission_template_tabs x
 WHERE (x.tab_id = 'lead.leads' AND x.action IN ('view', 'edit')) OR (x.tab_id = 'lead.settings' AND x.action = 'edit')
ON CONFLICT (template_id, tab_id, action) DO NOTHING;
-- Lead View's Team: Customer Service books; outlet staff who may reply, for their own showrooms. The hours are an Admin's.
SELECT pg_temp.swap_n('public.lead_team_boxes(uuid)'::regprocedure, $q$b.tab_id <> 'lead.settings' AND ($q$, $q$b.tab_id <> 'lead.settings' AND (b.tab_id, b.action) <> ('lead.calendar', 'edit') AND ($q$);
SELECT pg_temp.swap_n('public.lead_team_boxes(uuid)'::regprocedure, $q$(b.tab_id IN ('lead.inbox', 'lead.leads') AND ($q$, $q$(b.tab_id IN ('lead.inbox', 'lead.leads', 'lead.calendar') AND (b.tab_id, b.action) <> ('lead.calendar', 'edit') AND ($q$);

-- A write whose page has a box that another page's box does not stand for asks its pages (as 20261027120100 puts it). A third page now books a visit
-- with Lead View · Edit, so the hand-over asks its two again (it did until 20261102100100, when there were no more than those).
CREATE OR REPLACE FUNCTION pg_temp.guard_put(p_sig text, p_new text)
RETURNS void LANGUAGE plpgsql AS $g$
DECLARE
  v_oid oid := p_sig::regprocedure;
  v_src text := (SELECT prosrc FROM pg_proc WHERE oid = p_sig::regprocedure);
  v_need text[] := ARRAY(SELECT m[1] FROM regexp_matches(v_src, '(PERFORM public\.lead_need\([^;]*\);)', 'g') m);
BEGIN
  IF strpos(v_src, p_new) > 0 THEN RETURN; END IF;
  IF v_src ~ 'tab_write_guard' OR cardinality(v_need) <> 1 THEN RAISE EXCEPTION '%: it asks a page already, or not once what it needs', p_sig; END IF;
  EXECUTE replace(pg_get_functiondef(v_oid), v_need[1], v_need[1] || E'\n  ' || p_new);
END
$g$;
CREATE OR REPLACE FUNCTION pg_temp.tab_guard(p_sig text, p_pages text, p_wants text[])
RETURNS void LANGUAGE plpgsql AS $g$
BEGIN
  PERFORM pg_temp.guard_put(p_sig, format('PERFORM public.tab_write_guard(%s, ARRAY[%s]);', p_pages, array_to_string(ARRAY(SELECT quote_literal(w) FROM unnest(p_wants) w), ', ')));
END
$g$;
SELECT pg_temp.tab_guard('public.lead_booking_say(uuid, text)', $$ARRAY['/leads', '/leads/calendar']$$, ARRAY['leads.edit']);
SELECT pg_temp.tab_guard('public.lead_save_calendar(text, jsonb)', $$ARRAY['/leads/calendar']$$, ARRAY['leads.manage']);
SELECT pg_temp.tab_guard('public.lead_handoff_group(uuid)', $$ARRAY['/leads', '/leads/list']$$, ARRAY['leads.edit']);

COMMIT;

NOTIFY pgrst, 'reload schema';
