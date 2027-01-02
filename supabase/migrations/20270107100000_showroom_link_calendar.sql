-- ═══ The showrooms' link: its Calendar (the owner, 2 Jan 2027: "门市 link … 多加一个 Calendar。选了名字的 sales 才看得到，看到整间店的预约，不只是自己的"; "let
-- them add"; "这个 link 没有密码，地址猜得到，所以整个电话和聊天内容都不可以出现，也不可以只藏在画面后面"; "连的是预约，不是电话") ═══
-- The same bookings as Lead View › Calendar (20270106100000), read and said by whoever stands in the showroom. Every function here asks the
-- link's code and the token of the name picked (showroom_log_me), answers of that showroom alone, and hands out no number: its last four, and
-- one typed into a name, a product or a note is taken out before it leaves the database.
--
--   showroom_log_calendar       today and two weeks on, and what was before and nobody has said anything of. Asked each minute: the same as
--                               the page has, it says so and nothing else.
--   showroom_log_came           they came: the visit is saved as it always was (showroom_log_save, untouched), and tied to its booking in the
--                               same step. From then on the visit's chat is the booking's, whoever's number was written down.
--   showroom_log_booking_say    did not come, or that taken back; one the showroom added, cancelled.
--   showroom_log_book           one the showroom adds: ten an hour, thirty a day.
--   showroom_log_calendar_set   on and off, a showroom at a time. Both begin off.
--
-- Before a link's first day (practice) there is no Calendar on it. Nothing is sent to anybody from here.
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

ALTER TABLE public.showroom_log_shops ADD COLUMN IF NOT EXISTS calendar boolean NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS calendar_adds boolean NOT NULL DEFAULT false;
-- The visit the showroom logged of it. One booking, one visit.
ALTER TABLE public.lead_bookings ADD COLUMN IF NOT EXISTS visit_id uuid REFERENCES public.lead_visits (id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS lead_bookings_visit ON public.lead_bookings (visit_id) WHERE visit_id IS NOT NULL;

-- A visit that came of a booking is of the booking's chat, whatever number is on it: the wife came, the husband's phone is on the order. Said here,
-- so that it holds whoever saves the visit next (the link, Lead View, the sheet), each of whom looks a chat up by its number.
CREATE OR REPLACE FUNCTION public.lead_visit_keeps_chat()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  -- A chat that is being deleted takes nobody's visit with it.
  v uuid := (SELECT c.id FROM lead_bookings k JOIN lead_contacts c ON c.id = k.contact_id WHERE k.visit_id = NEW.id);
BEGIN
  IF v IS NOT NULL THEN NEW.contact_id := v; END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER lead_visit_keeps_chat BEFORE UPDATE OF contact_id ON public.lead_visits FOR EACH ROW EXECUTE FUNCTION public.lead_visit_keeps_chat();

-- Logged by mistake and deleted in Lead View: nobody has said anything of that booking again. Its locks as everywhere: the visit, the chat, the booking.
CREATE OR REPLACE FUNCTION public.lead_visit_leaves_booking()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  k lead_bookings;
BEGIN
  SELECT * INTO k FROM lead_bookings WHERE visit_id = NEW.id;
  IF k.id IS NULL THEN RETURN NULL; END IF;
  PERFORM 1 FROM lead_contacts WHERE id = k.contact_id FOR UPDATE;
  UPDATE lead_bookings SET visit_id = NULL WHERE id = k.id;
  PERFORM lead_booking_became(k.id, 'booked', NEW.updated_by_name);
  RETURN NULL;
END $$;
CREATE OR REPLACE TRIGGER lead_visit_leaves_booking AFTER UPDATE OF deleted_at ON public.lead_visits FOR EACH ROW
  WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL) EXECUTE FUNCTION public.lead_visit_leaves_booking();
REVOKE ALL ON FUNCTION public.lead_visit_keeps_chat(), public.lead_visit_leaves_booking() FROM PUBLIC, anon, authenticated;

-- While its visit is there, a booking came and nothing else.
SELECT pg_temp.swap_n('public.lead_booking_became(uuid,text,text)'::regprocedure,
  $q$  IF p_state = 'cancelled' AND b.state IN ('came', 'no_show') THEN$q$,
  $q$  IF b.visit_id IS NOT NULL THEN RAISE EXCEPTION 'The showroom logged this visit. Delete it first, in Leads › Showroom visits.' USING ERRCODE = '22023'; END IF;
  IF p_state = 'cancelled' AND b.state IN ('came', 'no_show') THEN$q$);
SELECT pg_temp.swap_n('public.lead_booking_json(public.lead_bookings)'::regprocedure, $q$'state', b.state,$q$, $q$'state', b.state, 'logged', b.visit_id IS NOT NULL,$q$);

-- ── 2. What the link may say ──

-- Words without the numbers of people. Eight digits and more with no letter between them are a phone, an NRIC or an account, however they are written
-- (016 - 777 8899, 太太电话012-345 6789, two in a row), and go whole; but a day, prices (3000-5000, 2990 / 3990, 12,999) and models in a list
-- (AM 9015, 9023). In doubt it goes: this page is anybody's. By digits alone, never by where a word begins: on production a Chinese letter is a
-- word's letter.
CREATE OR REPLACE FUNCTION public.showroom_log_hide(p text)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE
  -- What may stand between two digits of one number: signs and spaces, of any kind.
  k constant text := '[^0-9A-Za-z\u3400-\u9fff]';
  v_day constant text := '((0?[1-9]|[12][0-9]|3[01])[-/.](0?[1-9]|1[0-2])[-/.](20)?[0-9]{2}|20[0-9]{2}[-/.](0?[1-9]|1[0-2])[-/.](0?[1-9]|[12][0-9]|3[01]))( {1,2}[0-9]{1,2}([:.][0-9]{2})?)?';
  v_rm constant text := '([1-9][0-9]{0,2}(,[0-9]{3})+|[1-9][0-9]{0,2}(00|50|90|99))(\.[0-9]{2})?';
  -- Four digits each, a comma or a stroke between them: nobody writes a phone so (7877 1234).
  v_models constant text := '[1-9][0-9]{3}( {0,2}[,/&+;、，；] {0,2}\[?[1-9][0-9]{3})+';
  -- One of those and nothing more, but a small number before or after ("12, 09-01-2027").
  v_stays constant text := '([1-9][0-9]?' || k || '{1,4})?(' || v_day || '|' || v_rm || '(' || k || '{1,4}' || v_rm || ')*|' || v_models || ')(' || k || '{1,4}[1-9][0-9]?)?(?!' || k || '{0,6}[0-9])';
  t text := translate(coalesce(p, ''), '０１２３４５６７８９', '0123456789');
BEGIN
  -- Nearly every note has fewer.
  IF length(t) - length(translate(t, '0123456789', '')) < 8 THEN RETURN t; END IF;
  -- From its first digit on: none of it stands before.
  RETURN regexp_replace(t, '(?<![0-9]' || k || '{0,6})(?!' || v_stays || ')[0-9](' || k || '{0,6}[0-9]){7,}', '••••', 'g');
END $$;

-- A booking as the link has it.
CREATE OR REPLACE FUNCTION public.showroom_log_booking_json(b public.lead_bookings)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  c lead_contacts;
BEGIN
  IF b.contact_id IS NOT NULL THEN SELECT * INTO c FROM lead_contacts x WHERE x.id = b.contact_id; END IF;
  RETURN jsonb_build_object('id', b.id, 'start', b.starts_at, 'minutes', b.minutes, 'name', showroom_log_hide(b.name), 'phone', showroom_log_phone(coalesce(c.phone, b.phone)),
    'people', b.people, 'kinds', to_jsonb(b.kinds), 'products', showroom_log_hide(b.products), 'note', showroom_log_hide(b.note), 'by', b.by_kind, 'byName', b.by_name, 'state', b.state,
    -- How they wrote to us, by the names the form gives a source; '': they did not.
    'source', CASE WHEN c.id IS NULL THEN '' WHEN c.channel = 'instagram' OR c.comment_ig THEN 'instagram' WHEN c.channel = 'whatsapp' AND coalesce(c.ad_id, c.source_ad, '') = '' THEN 'whatsapp' ELSE 'facebook' END,
    -- Who logged the visit that came of it; '': nobody yet.
    'logged', CASE WHEN b.visit_id IS NULL THEN '' ELSE coalesce((SELECT nullif(v.sales_person, '') FROM lead_visits v WHERE v.id = b.visit_id), 'the showroom') END);
END $$;
REVOKE ALL ON FUNCTION public.showroom_log_hide(text), public.showroom_log_booking_json(public.lead_bookings) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.showroom_log_hide(text), public.showroom_log_booking_json(public.lead_bookings) TO service_role;

-- The showroom whose Calendar a name is on, or a refusal.
CREATE OR REPLACE FUNCTION public.showroom_log_calendar_of(s public.showroom_log_staff)
RETURNS public.showroom_log_shops LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b showroom_log_shops;
BEGIN
  SELECT * INTO b FROM showroom_log_shops WHERE id = s.branch;
  IF NOT b.calendar OR showroom_log_practice(b.id) THEN RAISE EXCEPTION 'The calendar is not on this link.' USING ERRCODE = '22023'; END IF;
  RETURN b;
END $$;
REVOKE ALL ON FUNCTION public.showroom_log_calendar_of(public.showroom_log_staff) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.showroom_log_calendar_of(public.showroom_log_staff) TO service_role;

-- ── 3. The link's doors ──

-- `p_seen`: the mark of what the page has. The same still: `same`, and no list.
CREATE OR REPLACE FUNCTION public.showroom_log_calendar(p_code text, p_token text, p_seen text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  s showroom_log_staff := showroom_log_me(p_code, p_token);
  b showroom_log_shops := showroom_log_calendar_of(s);
  r lead_calendar_shops;
  v_today date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  v_from timestamptz := v_today::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur';
  v jsonb;
BEGIN
  SELECT * INTO r FROM lead_calendar_shops WHERE shop = b.id;
  v := jsonb_build_object('today', v_today, 'days', 14, 'ahead', least(r.days, 14), 'adds', b.calendar_adds AND r.taking, 'week', r.week, 'minutes', r.minutes, 'places', r.places,
    'specials', (SELECT coalesce(jsonb_agg(jsonb_build_object('from', x ->> 'from', 'to', x ->> 'to', 'mode', x ->> 'mode', 'open', x ->> 'open', 'close', x ->> 'close')), '[]'::jsonb) FROM jsonb_array_elements(r.specials) x WHERE (x ->> 'to')::date >= v_today),
    -- From today on; of a cancelled one the showroom is told on its day. Of the two weeks before, what nobody has said anything of.
    'list', (SELECT coalesce(jsonb_agg(showroom_log_booking_json(k) ORDER BY k.starts_at, k.created_at), '[]'::jsonb) FROM lead_bookings k
              WHERE k.shop = b.id AND k.starts_at >= v_from - interval '14 days' AND k.starts_at < v_from + interval '15 days'
                AND CASE WHEN k.starts_at < v_from THEN k.state IN ('booked', 'confirmed', 'moved') ELSE k.state <> 'cancelled' OR k.starts_at < v_from + interval '1 day' END));
  RETURN CASE WHEN md5(v::text) = p_seen THEN '{"same": true}'::jsonb ELSE v || jsonb_build_object('key', md5(v::text)) END;
END $$;

-- They came. `p`: the visit's form, as showroom_log_save takes it. Logged already with that number that day: `there`, and who did, to be asked
-- whether it is the same visit; sent again with `same`, it is, and that one is tied.
-- Whatever can stop it is asked before the form is saved, and nothing may after: a save that is taken back again leaves no count of the number that
-- was tried in it (20270103130000), and whether that number is somebody's could be asked for ever.
CREATE OR REPLACE FUNCTION public.showroom_log_came(p_code text, p_token text, p_booking uuid, p_id uuid, p jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  s showroom_log_staff := showroom_log_me(p_code, p_token);
  b showroom_log_shops := showroom_log_calendar_of(s);
  k lead_bookings;
  x lead_visits;
  v jsonb;
  v_id uuid := p_id;
  v_phone text;
BEGIN
  -- The save's own lock, before the booking is looked at: two pressing at one second come one after the other, and the second is told so here.
  PERFORM pg_advisory_xact_lock(hashtext('showroom_log ' || b.id));
  SELECT * INTO k FROM lead_bookings WHERE id = p_booking AND shop = b.id;
  IF k.id IS NULL OR p_id IS NULL THEN RAISE EXCEPTION 'That booking is gone.' USING ERRCODE = 'P0002'; END IF;
  IF k.visit_id <> p_id THEN RAISE EXCEPTION 'That visit is logged already, by %.', coalesce((SELECT nullif(y.sales_person, '') FROM lead_visits y WHERE y.id = k.visit_id), 'somebody else') USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM lead_bookings z WHERE z.visit_id = p_id AND z.id <> k.id) THEN RAISE EXCEPTION 'That visit came of another booking.' USING ERRCODE = '22023'; END IF;
  IF k.state = 'cancelled' THEN RAISE EXCEPTION 'That visit was cancelled.' USING ERRCODE = '22023'; END IF;
  IF (k.starts_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date > (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date THEN
    RAISE EXCEPTION 'They come on %. That day has not begun.', lead_when(k.starts_at) USING ERRCODE = '22023';
  END IF;
  -- The number as the link shows it, sent back: the whole of it.
  v_phone := coalesce((SELECT c.phone FROM lead_contacts c WHERE c.id = k.contact_id), k.phone);
  IF length(v_phone) > 4 AND p ->> 'phone' = showroom_log_phone(v_phone) THEN p := p || jsonb_build_object('phone', v_phone); END IF;
  BEGIN
    v := showroom_log_save(p_code, p_token, p_id, p);
  EXCEPTION WHEN SQLSTATE '22023' THEN
    -- Logged before anybody thought of the booking. The same words for one that came of another booking: no second visit of it.
    IF SQLERRM NOT LIKE 'This number is already logged that day, by %' THEN RAISE; END IF;
    SELECT y.* INTO x FROM lead_visits y WHERE y.outlet_id = ANY (b.outlet_ids) AND y.visit_on = (p ->> 'visitOn')::date AND y.phone = lead_phone_digits(p ->> 'phone') AND y.id <> p_id AND y.deleted_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM lead_bookings z WHERE z.visit_id = y.id) ORDER BY y.created_at LIMIT 1 FOR UPDATE;
    IF x.id IS NULL THEN RAISE; END IF;
    IF p ->> 'same' IS DISTINCT FROM 'true' THEN RETURN jsonb_build_object('there', true, 'by', x.sales_person); END IF;
    v := showroom_log_visit_json(x);
    v_id := x.id;
  END;
  PERFORM lead_booking_became(k.id, 'came', s.name || ' (showroom)');
  UPDATE lead_bookings SET visit_id = v_id, updated_at = now() WHERE id = k.id AND (visit_id IS NULL OR visit_id = v_id);
  IF NOT FOUND THEN RAISE EXCEPTION 'That visit is logged already, by somebody else.' USING ERRCODE = '22023'; END IF;
  UPDATE lead_visits SET contact_id = k.contact_id WHERE id = v_id AND k.contact_id IS NOT NULL;
  RETURN v;
END $$;

-- Did not come; that taken back; and one the showroom added itself, cancelled.
CREATE OR REPLACE FUNCTION public.showroom_log_booking_say(p_code text, p_token text, p_id uuid, p_state text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  s showroom_log_staff := showroom_log_me(p_code, p_token);
  b showroom_log_shops := showroom_log_calendar_of(s);
  k lead_bookings;
BEGIN
  -- After a 来了 that is being saved, never in the middle of it.
  PERFORM pg_advisory_xact_lock(hashtext('showroom_log ' || b.id));
  SELECT * INTO k FROM lead_bookings WHERE id = p_id AND shop = b.id;
  IF k.id IS NULL THEN RAISE EXCEPTION 'That booking is gone.' USING ERRCODE = 'P0002'; END IF;
  IF p_state = 'no_show' AND k.state = 'came' THEN RAISE EXCEPTION 'Somebody has said that they came.' USING ERRCODE = '22023'; END IF;
  IF p_state = 'no_show' AND k.starts_at > now() THEN RAISE EXCEPTION 'It is not their time yet.' USING ERRCODE = '22023'; END IF;
  IF p_state = 'cancelled' AND k.by_kind <> 'showroom' THEN RAISE EXCEPTION 'Only a booking the showroom added is cancelled here.' USING ERRCODE = '22023'; END IF;
  IF p_state IS NULL OR NOT (p_state IN ('no_show', 'cancelled') OR (p_state = 'booked' AND k.state IN ('booked', 'confirmed', 'moved', 'no_show'))) THEN RAISE EXCEPTION 'That cannot be said here.' USING ERRCODE = '22023'; END IF;
  RETURN showroom_log_booking_json(lead_booking_became(k.id, p_state, s.name || ' (showroom)'));
END $$;

CREATE OR REPLACE FUNCTION public.showroom_log_book(p_code text, p_token text, p_id uuid, p jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  s showroom_log_staff := showroom_log_me(p_code, p_token);
  b showroom_log_shops := showroom_log_calendar_of(s);
  k lead_bookings;
  v_phone text := lead_phone_digits(p ->> 'phone');
BEGIN
  IF NOT b.calendar_adds THEN RAISE EXCEPTION 'Bookings are not added on this link.' USING ERRCODE = '22023'; END IF;
  -- The same press sent again: the booking it made.
  SELECT * INTO k FROM lead_bookings WHERE id = p_id;
  IF k.id IS NOT NULL THEN
    IF k.shop <> b.id OR k.by_kind <> 'showroom' THEN RAISE EXCEPTION 'That booking is gone.' USING ERRCODE = 'P0002'; END IF;
    RETURN showroom_log_booking_json(k);
  END IF;
  IF v_phone <> '' AND length(v_phone) NOT BETWEEN 8 AND 15 THEN RAISE EXCEPTION 'That phone number is not complete.' USING ERRCODE = '22023'; END IF;
  -- As far as the link shows.
  IF p ->> 'start' ~ '^\d{4}-\d{2}-\d{2}T' AND left(p ->> 'start', 10)::date > (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date + 14 THEN RAISE EXCEPTION 'Book within the next 14 days.' USING ERRCODE = '22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('showroom_log ' || b.id));
  IF (SELECT count(*) >= 30 OR count(*) FILTER (WHERE z.created_at > now() - interval '1 hour') >= 10 FROM lead_bookings z WHERE z.shop = b.id AND z.by_kind = 'showroom' AND z.created_at > now() - interval '1 day') THEN
    RAISE EXCEPTION 'Too many bookings added just now. Try again later.' USING ERRCODE = '22023';
  END IF;
  -- Nobody's chat is named from here, and no showroom but this one.
  RETURN showroom_log_booking_json(lead_booking_write(p_id, (p - 'contactId' - 'brandId') || jsonb_build_object('shop', b.id), 'showroom', s.name));
END $$;
REVOKE ALL ON FUNCTION public.showroom_log_calendar(text, text, text), public.showroom_log_came(text, text, uuid, uuid, jsonb), public.showroom_log_booking_say(text, text, uuid, text),
  public.showroom_log_book(text, text, uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.showroom_log_calendar(text, text, text), public.showroom_log_came(text, text, uuid, uuid, jsonb), public.showroom_log_booking_say(text, text, uuid, text),
  public.showroom_log_book(text, text, uuid, jsonb) TO anon, authenticated;

-- ── 4. On and off: Marketing › Showroom Link ──

CREATE OR REPLACE FUNCTION public.showroom_log_calendar_set(p_branch text, p_on boolean, p_adds boolean)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM mkt_need(ARRAY['marketing.manage'], 'The showroom link is set up by Marketing''s managers.');
  PERFORM tab_write_guard(ARRAY['/marketing/showroom'], ARRAY['marketing.manage']);
  UPDATE showroom_log_shops SET calendar = coalesce(p_on, false), calendar_adds = coalesce(p_adds, false), updated_at = now() WHERE id = p_branch;
  IF NOT FOUND THEN RAISE EXCEPTION 'No such showroom.' USING ERRCODE = 'P0002'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.showroom_log_calendar_set(text, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.showroom_log_calendar_set(text, boolean, boolean) TO authenticated;

-- The page is told that it has one; a page opened before does not look for it.
SELECT pg_temp.swap_n('public.showroom_log_home(text,text)'::regprocedure, $q$'voice', b.voice AND NOT showroom_log_practice(b.id),$q$,
  $q$'voice', b.voice AND NOT showroom_log_practice(b.id), 'calendar', b.calendar AND NOT showroom_log_practice(b.id),$q$);
SELECT pg_temp.swap_n('public.showroom_log_admin()'::regprocedure, $q$'log', b.log, 'voice', b.voice,$q$,
  $q$'log', b.log, 'voice', b.voice, 'calendar', b.calendar, 'adds', b.calendar_adds, 'taking', coalesce((SELECT r.taking FROM lead_calendar_shops r WHERE r.shop = b.id), false),$q$);
-- A branch somebody is booked to is not deleted, as one with visits is not.
SELECT pg_temp.swap_n('public.showroom_log_admin()'::regprocedure, $q$'mayDrop', b.id LIKE 'S-%' AND NOT EXISTS$q$,
  $q$'mayDrop', b.id LIKE 'S-%' AND NOT EXISTS (SELECT 1 FROM lead_bookings k WHERE k.shop = b.id) AND NOT EXISTS$q$);
SELECT pg_temp.swap_n('public.showroom_log_shop_drop(text)'::regprocedure, $q$IF b.id NOT LIKE 'S-%' OR EXISTS$q$,
  $q$IF b.id NOT LIKE 'S-%' OR EXISTS (SELECT 1 FROM lead_bookings k WHERE k.shop = b.id) OR EXISTS$q$);

COMMIT;

NOTIFY pgrst, 'reload schema';
