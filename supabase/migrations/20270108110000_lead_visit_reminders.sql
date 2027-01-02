-- ═══ Lead View › Calendar: a visit reminded of by itself (the owner, 2 Jan 2027: "前一天傍晚 6 点：提醒一次，按钮「会到」「改时间」。当天早上 10 点：只发给前一天没有
-- 答的人。没有来：第二天中午问一次要不要改时间，只问一次"; "每个 brand、每间店可以在 UI 设"; "全部先关着，我自己开") ═══
--
--   lead_reminders             a showroom's and a brand's: the three, each on or off, its hour and its words in English and Chinese; how many a visit.
--                              No row: nothing goes.
--   lead_booking_reminders     what went of which visit, once (its key), and what they answered.
--   lead_reminder_calls        what it is time for now, and why one cannot go by itself: every rule is here, a line each. '' goes; the others stand
--                              in the Calendar for somebody to do by hand.
--   lead_reminder_start/_done  the clock's (every five minutes, the follow-ups' own): asked again under the customer's lock, sent, kept. Meta has it
--                              or it is in no chat.
--   lead_reminder_answered     what they write back: a button's answer, or a person's to read. Before any template, rule or AI sees it.
--   lead_calendar_todo, lead_reminded · lead_reminder_settings, lead_save_reminders
--
-- All begin off: with no row here the clock reads one empty table. Nobody is written to by this migration.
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

CREATE TABLE IF NOT EXISTS public.lead_reminders (
  shop text NOT NULL REFERENCES public.showroom_log_shops (id) ON DELETE CASCADE,
  brand_id uuid NOT NULL REFERENCES public.lead_brands (id),
  most smallint NOT NULL DEFAULT 3 CHECK (most BETWEEN 1 AND 3),
  -- before · day · missed: {on, days (before), time, en, zh}.
  steps jsonb NOT NULL CHECK (jsonb_typeof(steps) = 'object'),
  -- What is said back to coming · change · no: {en, zh}; '' says nothing.
  answers jsonb NOT NULL CHECK (jsonb_typeof(answers) = 'object'),
  updated_by_name text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (shop, brand_id)
);
ALTER TABLE public.lead_reminders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lead_reminders FROM PUBLIC, anon, authenticated;
SELECT public.audit_register('lead_reminders', 'Lead View calendar: reminders', 'Member services', '{leads}', 'all', p_keys => '{shop,brand_id}', p_labels => '{shop}', p_ignore => '{updated_at}');

CREATE TABLE IF NOT EXISTS public.lead_booking_reminders (
  booking_id uuid NOT NULL REFERENCES public.lead_bookings (id) ON DELETE CASCADE,
  -- closed: nothing went; a colleague has seen to a visit of an hour the showroom is closed.
  kind text NOT NULL CHECK (kind IN ('before', 'day', 'missed', 'closed')),
  -- The time and the showroom it was of. Moved, a visit is reminded of anew, and of the old time nobody is.
  starts_at timestamptz NOT NULL,
  shop text NOT NULL,
  at timestamptz NOT NULL DEFAULT now(),
  state text NOT NULL CHECK (state IN ('sending', 'sent', 'failed', 'by_hand')),
  said text NOT NULL DEFAULT '',
  zh boolean NOT NULL DEFAULT false,
  why text NOT NULL DEFAULT '',
  -- In the chat: the reminder, and our word back to its answer.
  message_id bigint,
  reply_id bigint,
  answer text CHECK (answer IN ('coming', 'change', 'no')),
  answered_at timestamptz,
  -- Who did it by hand, or saw to the other time they asked for.
  by_name text NOT NULL DEFAULT '',
  PRIMARY KEY (booking_id, kind, starts_at, shop)
);
ALTER TABLE public.lead_booking_reminders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lead_booking_reminders FROM PUBLIC, anon, authenticated;
SELECT public.audit_register('lead_booking_reminders', 'Lead View calendar: reminders sent', 'Member services', '{}', 'none',
  p_reason => 'A record itself: what went of which visit, when, what was answered and by whom it was done by hand. The message is in the chat.');

-- ── 2. What the rules ask ──

-- What a customer's few words are: a button's own ('coming', 'change', 'no'); a plain 'yes' or 'nope'; 'ok' and 'thanks', which ask for nothing; '' is words of
-- their own. "Yes, coming!" and "会到 👍" are the button's.
CREATE OR REPLACE FUNCTION public.lead_visit_word(p_body text)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE
  v text := btrim(regexp_replace(translate(lower(coalesce(p_body, '')), '’''', ''), '[^a-z0-9\u3400-\u9fff]+', ' ', 'g'));
BEGIN
  RETURN CASE
    WHEN v IN ('会到', '會到', 'yes coming') THEN 'coming'
    WHEN v IN ('改时间', '改時間', 'change time', 'another time', 'change', 'reschedule', '改', '想改时间', '要改时间') THEN 'change'
    WHEN v IN ('不用了', 'no thanks') THEN 'no'
    WHEN v ~ '^((ok|okay+|好的?|好啊|see you( tomorrow| then| there| soon)?|明天见|到时候?见) ?)+$' THEN 'ok'
    WHEN v IN ('yes', 'yes i will', 'yes please', 'ya', 'coming', 'im coming', 'i am coming', 'yes im coming', 'will come', 'i will come', 'yes will come', 'will be there', 'i will be there', 'ill be there', 'boleh', '会', '会的', '会来', '來', '来', '要', '可以') THEN 'yes'
    WHEN v IN ('no', 'no need', 'no thank you', 'no tq', 'not now', 'tak', 'tak perlu', '不用', '不要', '不了', '算了', '不需要') THEN 'nope'
    WHEN v IN ('', 'sticker') OR v ~ '^((ok|okay+|k|noted|with|thanks?|thank you|so much|very much|tq|ty|thx|alright|great|no problem|see you( tomorrow| then| there| soon)?|明天见|到时候?见|baik|terima kasih|好的?|好啊|谢谢[你您]?|感谢|收到|知道了|明白|了解|没问题) ?)+$' THEN 'thanks'
    ELSE '' END;
END $$;

-- Messenger's own note in a chat ("… replied to an ad."), kept as the Page's: nobody wrote it (twin: NOTES, lib/leads/inbox.ts).
CREATE OR REPLACE FUNCTION public.lead_page_note(p_body text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT p_body ~ '^[^\n]{1,120} replied to (an ad|a post|your automated welcome message)\.?( To change or remove this greeting, visit Messaging settings\.)?$'
      OR p_body ~ '^[^\n]{1,80} (un|re)?assigned this conversation( to [^\n]{1,80})?\.?$'
      OR p_body ~ '^(Auto-label (added|removed): |Facebook created this chat because |Facebook 创建这个聊天是因为|You are responding to a user comment |你正在回复你的公共主页)'
$$;

-- Somebody of ours said it, and it went: Customer Service, the AI, a person in Business Suite. Messenger's own note is nobody's word, nor is what a Page
-- answers by itself within half a minute of theirs (as lead_unread_json has it).
CREATE OR REPLACE FUNCTION public.lead_said(m public.lead_messages)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN m.direction = 'out' AND m.delivery <> 'failed' AND (m.sender IN ('cs', 'ai') OR (m.sender = 'page' AND NOT lead_page_note(m.body)
    AND NOT EXISTS (SELECT 1 FROM lead_messages n WHERE n.contact_id = m.contact_id AND n.direction = 'in' AND n.created_at BETWEEN m.created_at - interval '30 seconds' AND m.created_at)));
END $$;

-- Is its showroom open when they come, or has a colleague seen to it? A day that differs stands over the week, as of a new visit (lead_slot_check).
CREATE OR REPLACE FUNCTION public.lead_open_then(b public.lead_bookings)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_at timestamp := b.starts_at AT TIME ZONE 'Asia/Kuala_Lumpur'; r lead_calendar_shops; s jsonb;
BEGIN
  SELECT * INTO r FROM lead_calendar_shops WHERE shop = b.shop;
  SELECT x INTO s FROM jsonb_array_elements(r.specials) x WHERE v_at::date BETWEEN (x ->> 'from')::date AND (x ->> 'to')::date ORDER BY x ->> 'from' DESC LIMIT 1;
  IF s IS NULL THEN
    SELECT jsonb_build_object('mode', CASE WHEN (x ->> 'on')::boolean THEN 'custom' END, 'open', x ->> 'from', 'close', x ->> 'to') INTO s
      FROM jsonb_array_elements(r.week) x WHERE (x ->> 'day')::int = extract(isodow FROM v_at)::int;
  END IF;
  RETURN coalesce(s ->> 'mode' = 'custom' AND v_at::time >= (s ->> 'open')::time AND (s ->> 'close' = '00:00' OR v_at::time < (s ->> 'close')::time), false)
    OR EXISTS (SELECT 1 FROM lead_booking_reminders y WHERE y.booking_id = b.id AND y.kind = 'closed' AND y.starts_at = b.starts_at AND y.shop = b.shop);
END $$;

-- The setting a visit goes by: its brand's at that showroom; of a brand with no outlet there, the one whose Page it rides on (2990s mini: 2990s, as
-- lead_ingest_messenger pairs them), else the showroom's own.
CREATE OR REPLACE FUNCTION public.lead_reminder_set(b public.lead_bookings)
RETURNS public.lead_reminders LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  s showroom_log_shops; r lead_reminders; v_here uuid[];
BEGIN
  SELECT * INTO s FROM showroom_log_shops WHERE id = b.shop;
  v_here := ARRAY(SELECT o.brand_id FROM lead_outlets o WHERE o.id = ANY (s.outlet_ids) AND o.deleted_at IS NULL);
  SELECT * INTO r FROM lead_reminders x WHERE x.shop = b.shop AND x.brand_id = CASE WHEN b.brand_id = ANY (v_here) THEN b.brand_id ELSE coalesce(
    (SELECT p.id FROM lead_brands m JOIN lead_brands p ON lower(m.name) = lower(p.name) || ' mini' WHERE m.id = b.brand_id AND p.deleted_at IS NULL AND p.id = ANY (v_here)), s.brand) END;
  RETURN r;
END $$;

-- Until when Meta lets a message go that nobody pressed: 24 hours from the customer's last, or seven days from their first after an ad, ten minutes
-- to spare. lead_follow_up_due counts the same; the check holds the two side by side.
CREATE OR REPLACE FUNCTION public.lead_auto_until(p_contact uuid)
RETURNS timestamptz LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_last timestamptz := (SELECT max(m.created_at) FROM lead_messages m WHERE m.contact_id = p_contact AND m.direction = 'in');
  v_ad timestamptz;
BEGIN
  SELECT min(m.created_at) INTO v_ad FROM lead_contacts c JOIN lead_messages m ON m.contact_id = c.id AND m.direction = 'in'
   WHERE c.id = p_contact AND c.ad_id IS NOT NULL
     AND m.created_at >= coalesce((SELECT max(e.at) FROM lead_events e WHERE e.contact_id = p_contact AND e.what LIKE 'Came back from the ad %'), '-infinity');
  RETURN greatest(v_last + interval '24 hours', v_ad + interval '7 days') - interval '10 minutes';
END $$;

-- ── 3. When, to whom ──

-- What it is time for now: the one reminder each visit is due, and why it cannot go by itself ('' it can). Every rule of theirs, in the order asked.
CREATE OR REPLACE FUNCTION public.lead_reminder_calls(p_now timestamptz DEFAULT now(), p_booking uuid DEFAULT NULL)
RETURNS TABLE (booking_id uuid, kind text, why text) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  tz constant text := 'Asia/Kuala_Lumpur';
  b lead_bookings; r lead_reminders; c lead_contacts; x lead_booking_reminders;
  v_kind text; v_day date; v_due timestamptz; v_agreed timestamptz;
  v_asked timestamptz; v_heard timestamptz; v_said text; v_wrote timestamptz; v_open timestamptz; v_talked timestamptz; v_who text; v_came date;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM lead_reminders) THEN RETURN; END IF;
  FOR b IN SELECT k.* FROM lead_bookings k WHERE (p_booking IS NULL OR k.id = p_booking) AND k.state IN ('booked', 'moved', 'no_show') AND k.starts_at BETWEEN p_now - interval '4 days' AND p_now + interval '9 days' ORDER BY k.starts_at LOOP
    r := lead_reminder_set(b);
    CONTINUE WHEN r.shop IS NULL;
    v_kind := NULL; c := NULL; v_said := NULL; v_asked := NULL; v_open := NULL; v_talked := NULL; v_came := NULL;
    v_day := (b.starts_at AT TIME ZONE tz)::date;
    -- Agreed when it was booked or last moved. Taken back within half an hour, a cancel or a no show was a slip; later than that it is agreed anew.
    v_agreed := coalesce((SELECT max(l.at) FROM (SELECT (e ->> 'at')::timestamptz AS at, e ->> 'what' AS what, lag((e ->> 'at')::timestamptz) OVER (ORDER BY i) AS was FROM jsonb_array_elements(b.log) WITH ORDINALITY z (e, i)) l
      WHERE l.what LIKE 'Moved %' OR (l.what LIKE 'Booked %' AND (l.what <> 'Booked again' OR l.at > l.was + interval '30 minutes'))), b.created_at);
    IF b.state = 'no_show' THEN
      -- Did not come: the day after, and for two days more by hand.
      v_due := (v_day + 1 + (r.steps #>> '{missed,time}')::time) AT TIME ZONE tz;
      IF (r.steps #>> '{missed,on}')::boolean AND p_now >= v_due AND p_now < v_due + interval '2 days' THEN v_kind := 'missed'; END IF;
    -- Agreed on the day itself, what they were told then is enough; and nobody is reminded in the evening of what was agreed that afternoon.
    ELSIF p_now < b.starts_at AND (v_agreed AT TIME ZONE tz)::date < v_day THEN
      v_due := (v_day + (r.steps #>> '{day,time}')::time) AT TIME ZONE tz;
      IF (r.steps #>> '{day,on}')::boolean AND p_now >= v_due THEN v_kind := 'day';
      ELSE
        v_due := (v_day - (r.steps #>> '{before,days}')::int + (r.steps #>> '{before,time}')::time) AT TIME ZONE tz;
        IF (r.steps #>> '{before,on}')::boolean AND p_now >= v_due AND v_agreed <= v_due - interval '6 hours' THEN v_kind := 'before'; END IF;
      END IF;
    END IF;
    -- Nobody is called to a closed door, nor asked why they did not come to one.
    CONTINUE WHEN v_kind IS NULL OR NOT lead_open_then(b);
    -- Once each, and so many of one visit and no more.
    SELECT * INTO x FROM lead_booking_reminders y WHERE y.booking_id = b.id AND y.kind = v_kind AND y.starts_at = b.starts_at AND y.shop = b.shop;
    CONTINUE WHEN x.state IN ('sent', 'by_hand') OR (x.state = 'sending' AND x.at > p_now - interval '10 minutes');
    CONTINUE WHEN (SELECT count(*) FROM lead_booking_reminders y WHERE y.booking_id = b.id AND y.kind <> 'closed' AND y.state <> 'failed') >= r.most;
    IF b.contact_id IS NOT NULL THEN
      SELECT * INTO c FROM lead_contacts q WHERE q.id = b.contact_id;
      -- Lost, blocked, or wants no messages.
      CONTINUE WHEN c.lost_at IS NOT NULL OR c.blocked_at IS NOT NULL OR c.opt_in = 'out';
      -- When one of this time last went, and what they said to it; when they last wrote; when the showroom logged them since it was agreed.
      SELECT max(y.at) FILTER (WHERE y.state IN ('sent', 'by_hand')), max(y.answered_at), (array_agg(y.answer ORDER BY y.answered_at DESC) FILTER (WHERE y.answer IS NOT NULL))[1] INTO v_asked, v_heard, v_said
        FROM lead_booking_reminders y WHERE y.booking_id = b.id AND y.kind <> 'closed' AND y.starts_at = b.starts_at AND y.shop = b.shop;
      SELECT max(m.created_at) INTO v_wrote FROM lead_messages m WHERE m.contact_id = c.id AND m.direction = 'in';
      SELECT max(v.visit_on) INTO v_came FROM lead_visits v WHERE v.contact_id = c.id AND v.created_at > v_agreed AND v.visit_on >= (v_agreed AT TIME ZONE tz)::date AND v.deleted_at IS NULL AND NOT v.practice;
      IF v_kind = 'missed' THEN
        -- Not asked why they did not come: who bought, came after all, is booked anew, said no or asked for another time, or has written since.
        CONTINUE WHEN c.closed_at IS NOT NULL OR v_came >= v_day OR v_said IN ('change', 'no') OR v_wrote > b.starts_at
          OR EXISTS (SELECT 1 FROM lead_bookings n WHERE n.contact_id = c.id AND n.starts_at > b.starts_at AND n.state <> 'cancelled');
      ELSE
        -- One answer, or any word back, ends it.
        CONTINUE WHEN v_said IS NOT NULL OR v_wrote > v_asked;
      END IF;
      -- A person whose words went out after its hour has seen to it; one who wrote in the six hours before, or the AI, goes on with it.
      CONTINUE WHEN EXISTS (SELECT 1 FROM lead_messages m WHERE m.contact_id = c.id AND m.created_at > v_due AND m.sender <> 'ai' AND lead_said(m));
      SELECT m.created_at, CASE m.sender WHEN 'cs' THEN m.by_name WHEN 'ai' THEN 'The AI Agent' ELSE 'Business Suite' END INTO v_talked, v_who FROM lead_messages m
       WHERE m.contact_id = c.id AND m.created_at > p_now - interval '6 hours' AND m.sender IN ('cs', 'ai', 'page') AND m.delivery <> 'failed' AND NOT (m.sender = 'page' AND lead_page_note(m.body)) ORDER BY m.created_at DESC LIMIT 1;
      -- Written since it was agreed, no polite word and no answer to a reminder: it waits until somebody of ours has answered, opened or not.
      SELECT max(m.created_at) INTO v_open FROM lead_messages m WHERE m.contact_id = c.id AND m.direction = 'in' AND m.created_at > greatest(v_agreed, v_heard) AND lead_visit_word(m.body) NOT IN ('ok', 'thanks');
    END IF;
    booking_id := b.id; kind := v_kind;
    why := CASE
      WHEN x.state = 'failed' THEN x.why
      WHEN x.state = 'sending' THEN 'It may not have gone out.'
      WHEN b.contact_id IS NULL THEN 'No chat with them.'
      WHEN c.channel NOT IN ('messenger', 'instagram') OR c.page_id IS NULL OR c.external_id IS NULL THEN 'Nothing goes by itself in that chat.'
      WHEN v_talked IS NOT NULL THEN v_who || ' wrote to them at ' || to_char(v_talked AT TIME ZONE tz, 'FMHH12:MI am') || '.'
      WHEN v_open IS NOT NULL AND NOT EXISTS (SELECT 1 FROM lead_messages m WHERE m.contact_id = c.id AND m.created_at >= v_open AND lead_said(m)) THEN
        'They wrote ' || CASE WHEN (v_open AT TIME ZONE tz)::date = (p_now AT TIME ZONE tz)::date THEN 'at ' || to_char(v_open AT TIME ZONE tz, 'FMHH12:MI am') ELSE 'on ' || lead_when(v_open) END || ' and nobody has answered.'
      -- Of a visit they missed: words of their own after the reminder may have been a no.
      WHEN v_said IS NULL AND v_open > v_asked THEN 'They wrote back to the reminder. Read that first.'
      WHEN v_came IS NOT NULL THEN 'The showroom logged them on ' || to_char(v_came, 'Dy FMDD Mon') || ' already.'
      WHEN coalesce(p_now >= lead_auto_until(c.id), true) THEN 'Messenger allows none by itself: they wrote too long ago.'
      WHEN p_now >= v_due + interval '3 hours' OR (p_now AT TIME ZONE tz)::time NOT BETWEEN '09:00' AND '20:59:59' THEN 'It did not go out in time.'
      ELSE '' END;
    RETURN NEXT;
  END LOOP;
END $$;

-- {name}, {when}, {where} filled in (twin: fillWords, lib/bookings/remind.ts). {name} as the chat has it, as in every template; what somebody typed on the
-- booking is for the showroom's eyes, and for whoever reminds somebody with no chat by hand.
CREATE OR REPLACE FUNCTION public.lead_reminder_words(b public.lead_bookings, p_words text, p_zh boolean)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_at timestamp := b.starts_at AT TIME ZONE 'Asia/Kuala_Lumpur';
  v_where text := (SELECT concat_ws(E'\n', concat_ws(' · ', s.name, nullif(r.address, '')), nullif(r.map_url, '')) FROM showroom_log_shops s LEFT JOIN lead_calendar_shops r ON r.shop = s.id WHERE s.id = b.shop);
  v_name text := CASE WHEN b.contact_id IS NULL THEN b.name ELSE coalesce((SELECT nullif(btrim(c.name), '') FROM lead_contacts c WHERE c.id = b.contact_id), CASE WHEN p_zh THEN '朋友' ELSE 'there' END) END;
BEGIN
  RETURN btrim(left(replace(replace(replace(p_words, '{when}', CASE WHEN p_zh THEN
      (ARRAY['礼拜日', '礼拜一', '礼拜二', '礼拜三', '礼拜四', '礼拜五', '礼拜六'])[extract(dow FROM v_at)::int + 1] || ' ' || to_char(v_at, 'FMDD Mon') || '，' || to_char(v_at, 'FMHH12:MI am')
      ELSE lead_when(b.starts_at) END), '{where}', v_where), '{name}', v_name), 1900), E' \n');
END $$;
CREATE OR REPLACE FUNCTION public.lead_reminder_buttons(p_kind text, p_zh boolean)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE WHEN p_kind = 'missed' THEN CASE WHEN p_zh THEN '["改时间", "不用了"]' ELSE '["Another time", "No, thanks"]' END
         ELSE CASE WHEN p_zh THEN '["会到", "改时间"]' ELSE '["Yes, coming", "Change time"]' END END::jsonb
$$;

-- ── 4. The clock's two steps ──

-- Asked again with the customer and the visit held, then its line written: whoever comes second finds the line. One of this visit still on its way died.
CREATE OR REPLACE FUNCTION public.lead_reminder_start(p_booking uuid, p_kind text, p_now timestamptz DEFAULT now())
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b lead_bookings; c lead_contacts; v_zh boolean; v_said text;
BEGIN
  SELECT * INTO c FROM lead_contacts WHERE id = (SELECT k.contact_id FROM lead_bookings k WHERE k.id = p_booking) FOR UPDATE;
  SELECT * INTO b FROM lead_bookings WHERE id = p_booking FOR UPDATE;
  IF c.id IS NULL OR NOT EXISTS (SELECT 1 FROM lead_reminder_calls(p_now, p_booking) x WHERE x.kind = p_kind AND x.why = '') THEN RETURN NULL; END IF;
  v_zh := lead_flow_lang(c.id) = 'zh';
  v_said := lead_reminder_words(b, (lead_reminder_set(b)).steps #>> ARRAY[p_kind, CASE WHEN v_zh THEN 'zh' ELSE 'en' END], v_zh);
  UPDATE lead_booking_reminders y SET state = 'failed', why = 'It may not have gone out.' WHERE y.booking_id = b.id AND y.state = 'sending';
  INSERT INTO lead_booking_reminders (booking_id, kind, starts_at, shop, at, state, said, zh) VALUES (b.id, p_kind, b.starts_at, b.shop, p_now, 'sending', v_said, v_zh);
  RETURN jsonb_build_object('pageId', c.page_id, 'psid', c.external_id, 'body', v_said, 'buttons', lead_reminder_buttons(p_kind, v_zh), 'lastInAt', NULL, 'startsAt', b.starts_at);
END $$;

-- Meta's answer. Taken, it is in the chat; refused, the chat has nothing of it and the Calendar says why.
CREATE OR REPLACE FUNCTION public.lead_reminder_done(p_booking uuid, p_kind text, p_starts timestamptz, p_mid text, p_error text)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  x lead_booking_reminders; v_contact uuid := (SELECT k.contact_id FROM lead_bookings k WHERE k.id = p_booking); v_message bigint;
BEGIN
  PERFORM 1 FROM lead_contacts WHERE id = v_contact FOR UPDATE;
  UPDATE lead_booking_reminders y SET state = CASE WHEN coalesce(p_mid, '') <> '' THEN 'sent' ELSE 'failed' END, why = CASE WHEN coalesce(p_mid, '') <> '' THEN '' ELSE left(coalesce(nullif(p_error, ''), 'It was not sent.'), 300) END
   WHERE y.booking_id = p_booking AND y.kind = p_kind AND y.starts_at = p_starts AND y.state = 'sending' RETURNING * INTO x;
  IF x.state IS DISTINCT FROM 'sent' OR v_contact IS NULL THEN RETURN; END IF;
  INSERT INTO lead_messages (contact_id, direction, sender, by_name, body, buttons, delivery, external_id)
  VALUES (v_contact, 'out', 'flow', 'Reminder', x.said, lead_reminder_buttons(p_kind, x.zh), 'sent', left(p_mid, 200)) RETURNING id INTO v_message;
  UPDATE lead_booking_reminders y SET message_id = v_message WHERE y.booking_id = x.booking_id AND y.kind = x.kind AND y.starts_at = x.starts_at AND y.shop = x.shop;
  UPDATE lead_contacts SET last_at = now(), last_dir = 'out', last_text = left(x.said, 200), updated_at = now() WHERE id = v_contact;
  INSERT INTO lead_events (contact_id, what, actor_name) VALUES (v_contact, 'Reminded of ' || lead_when(p_starts), 'Calendar');
END $$;

-- ── 5. What they write back ──

-- True: it was written to a reminder, and is seen to: no template, no reply rule and no AI takes it. To a reminder is what comes after it of a visit that
-- still stands, with nothing else of ours said since but our own word back, and quoting no other message.
--   an answer      a button's words; a plain yes, ok or no only as the FIRST thing they write back (Instagram on a computer shows no buttons), for
--                  "ok" after "Sunday instead?" is no yes. Once there is an answer, only 改时间 changes it.
--   a polite word  asks for nothing.
--   all else       is a person's.
-- Its caller holds the customer, as every writer of a visit does.
CREATE OR REPLACE FUNCTION public.lead_reminder_answered(p public.lead_messages)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  x lead_booking_reminders; b lead_bookings; v_word text := lead_visit_word(p.body); v_first boolean; v_answer text; v_back text; v_reply bigint; v_hand text;
BEGIN
  SELECT y.* INTO x FROM lead_booking_reminders y JOIN lead_bookings k ON k.id = y.booking_id AND k.starts_at = y.starts_at AND k.shop = y.shop
   WHERE k.contact_id = p.contact_id AND y.state IN ('sending', 'sent') AND y.at < p.created_at
     AND CASE WHEN y.kind = 'missed' THEN k.state = 'no_show' AND y.at > now() - interval '3 days' AND NOT EXISTS (SELECT 1 FROM lead_bookings n WHERE n.contact_id = k.contact_id AND n.starts_at > k.starts_at AND n.state <> 'cancelled')
              ELSE k.state IN ('booked', 'moved', 'confirmed') AND k.starts_at + make_interval(mins => k.minutes) > now() END
   ORDER BY y.at DESC LIMIT 1;
  IF x.booking_id IS NULL
     OR (p.reply_to_mid IS NOT NULL AND NOT EXISTS (SELECT 1 FROM lead_messages m JOIN lead_booking_reminders y ON y.booking_id = x.booking_id AND m.id IN (y.message_id, y.reply_id) WHERE m.external_id = p.reply_to_mid))
     OR EXISTS (SELECT 1 FROM lead_messages m WHERE m.contact_id = p.contact_id AND m.direction = 'out' AND m.created_at > x.at AND m.created_at < p.created_at AND m.body <> x.said
          AND NOT EXISTS (SELECT 1 FROM lead_booking_reminders y WHERE y.booking_id = x.booking_id AND m.id IN (y.message_id, y.reply_id))
          AND (lead_said(m) OR (m.sender IN ('flow', 'campaign') AND m.delivery <> 'failed'))) THEN
    RETURN false;
  END IF;
  v_first := NOT EXISTS (SELECT 1 FROM lead_messages m WHERE m.contact_id = p.contact_id AND m.direction = 'in' AND m.id <> p.id AND m.created_at > x.at AND m.created_at <= p.created_at);
  v_answer := CASE
    WHEN v_word = 'change' THEN 'change'
    WHEN x.answer IS NOT NULL THEN NULL
    WHEN x.kind = 'missed' THEN CASE WHEN v_word = 'no' OR (v_first AND v_word = 'nope') THEN 'no' WHEN v_first AND v_word IN ('yes', 'ok') THEN 'change' END
    WHEN v_word = 'coming' OR (v_first AND v_word IN ('yes', 'ok')) THEN 'coming' END;
  -- Said again, before anybody has seen to it.
  IF v_answer = x.answer AND x.by_name = '' THEN RETURN true; END IF;
  SELECT * INTO b FROM lead_bookings WHERE id = x.booking_id FOR UPDATE;
  IF v_answer IS NOT NULL THEN
    IF v_answer = 'coming' THEN PERFORM lead_booking_became(b.id, 'confirmed', 'Customer');
    ELSIF v_answer = 'change' THEN
      UPDATE lead_bookings SET state = CASE WHEN state = 'confirmed' THEN 'booked' ELSE state END, updated_at = now(), log = log || jsonb_build_object('at', now(), 'by', 'Customer', 'what', 'Asks for another time') WHERE id = b.id;
      v_hand := 'Asks for another time than ';
    END IF;
    -- On Instagram no word goes back to who asks for another time: who waits there is told by who spoke last (lead_unread_json), and they wait for a person.
    v_back := lead_reminder_words(b, (lead_reminder_set(b)).answers #>> ARRAY[v_answer, CASE WHEN x.zh THEN 'zh' ELSE 'en' END], x.zh);
    IF coalesce(v_back, '') <> '' AND NOT (v_answer = 'change' AND (SELECT c.channel FROM lead_contacts c WHERE c.id = p.contact_id) = 'instagram') THEN
      PERFORM lead_flow_say(p.contact_id, 'Reminder', v_back, NULL);
      v_reply := (SELECT max(m.id) FROM lead_messages m WHERE m.contact_id = p.contact_id AND m.direction = 'out');
    END IF;
    UPDATE lead_booking_reminders y SET answer = v_answer, answered_at = now(), by_name = '', reply_id = coalesce(v_reply, y.reply_id) WHERE y.booking_id = x.booking_id AND y.kind = x.kind AND y.starts_at = x.starts_at AND y.shop = x.shop;
  ELSIF v_word NOT IN ('ok', 'thanks') AND v_word IS DISTINCT FROM x.answer THEN v_hand := 'Wrote back to the reminder of ';
  END IF;
  -- From here it is a person's: no template goes on waiting for its own answer, no AI goes on, and the chat waits whatever was said last. Told once.
  IF v_hand IS NOT NULL THEN
    UPDATE lead_contacts SET last_dir = 'in', ai_on = false, ai_busy_at = NULL, flow_step = CASE WHEN flow_state = 'running' THEN NULL ELSE flow_step END, flow_state = CASE WHEN flow_state = 'running' THEN 'stopped' ELSE flow_state END WHERE id = p.contact_id;
    IF v_answer IS NOT NULL OR NOT EXISTS (SELECT 1 FROM lead_events e WHERE e.contact_id = p.contact_id AND e.actor_name = 'Flow' AND e.at > x.at AND e.what LIKE '%handed the customer to%') THEN
      INSERT INTO lead_events (contact_id, what, actor_name) VALUES (p.contact_id, v_hand || lead_when(b.starts_at) || ' · handed the customer to Customer Service', 'Flow');
    END IF;
  END IF;
  RETURN true;
END $$;
SELECT pg_temp.swap_n('public.lead_flow_on_message()'::regprocedure,
  $q$  IF c.blocked_at IS NOT NULL OR c.channel IN ('whatsapp', 'comment') THEN  -- mig 20261214200000
    RETURN NULL;
  END IF;
$q$,
  $q$  IF c.blocked_at IS NOT NULL OR c.channel IN ('whatsapp', 'comment') THEN  -- mig 20261214200000
    RETURN NULL;
  END IF;

  -- Written back to the reminder of their visit: 会到, 改时间, or a person's to read (mig 20270108110000).
  IF c.appt_at IS NOT NULL AND public.lead_reminder_answered(NEW) THEN
    RETURN NULL;
  END IF;
$q$);

-- 会到, said by the customer, or by whoever asked them. It moves nothing of the lead's own: a Came set by hand, of a visit before, stays.
SELECT pg_temp.swap_n('public.lead_booking_became(uuid,text,text)'::regprocedure, $q$p_state NOT IN ('cancelled', 'came', 'no_show', 'booked')$q$, $q$p_state NOT IN ('cancelled', 'came', 'no_show', 'booked', 'confirmed')$q$);
SELECT pg_temp.swap_n('public.lead_booking_became(uuid,text,text)'::regprocedure, $q$ AND b.state IN ('confirmed', 'moved')) THEN RETURN b; END IF;
$q$, $q$ AND b.state IN ('confirmed', 'moved')) THEN RETURN b; END IF;
  IF p_state = 'confirmed' AND b.state NOT IN ('booked', 'moved') THEN RAISE EXCEPTION 'That visit is over.' USING ERRCODE = '22023'; END IF;
$q$);
SELECT pg_temp.swap_n('public.lead_booking_became(uuid,text,text)'::regprocedure, $q$THEN 'Did not come' ELSE 'Booked again' END;$q$, $q$THEN 'Did not come' WHEN 'confirmed' THEN 'Will come' ELSE 'Booked again' END;$q$);
SELECT pg_temp.swap_n('public.lead_booking_became(uuid,text,text)'::regprocedure, $q$WHEN 'no_show' THEN 'Did not come · ' || lead_when(b.starts_at)$q$, $q$WHEN 'no_show' THEN 'Did not come · ' || lead_when(b.starts_at) WHEN 'confirmed' THEN 'Will come · ' || lead_when(b.starts_at)$q$);
SELECT pg_temp.swap_n('public.lead_booking_became(uuid,text,text)'::regprocedure, $q$WHERE c.id = v_contact;$q$, $q$WHERE c.id = v_contact AND p_state <> 'confirmed';$q$);
-- A visit says what it was reminded of, of the time and the showroom it stands at.
SELECT pg_temp.swap_n('public.lead_booking_json(public.lead_bookings)'::regprocedure, $q$'log', b.log,$q$,
  $q$'log', b.log, 'reminders', (SELECT coalesce(jsonb_agg(jsonb_build_object('kind', y.kind, 'at', y.at, 'state', y.state, 'why', y.why, 'by', y.by_name, 'answer', y.answer, 'answeredAt', y.answered_at) ORDER BY y.at), '[]'::jsonb)
      FROM lead_booking_reminders y WHERE y.booking_id = b.id AND y.starts_at = b.starts_at AND y.shop = b.shop),$q$);

REVOKE ALL ON FUNCTION public.lead_visit_word(text), public.lead_page_note(text), public.lead_said(public.lead_messages), public.lead_open_then(public.lead_bookings), public.lead_reminder_set(public.lead_bookings),
  public.lead_auto_until(uuid), public.lead_reminder_calls(timestamptz, uuid), public.lead_reminder_words(public.lead_bookings, text, boolean), public.lead_reminder_buttons(text, boolean),
  public.lead_reminder_start(uuid, text, timestamptz), public.lead_reminder_done(uuid, text, timestamptz, text, text), public.lead_reminder_answered(public.lead_messages) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lead_reminder_calls(timestamptz, uuid), public.lead_reminder_start(uuid, text, timestamptz), public.lead_reminder_done(uuid, text, timestamptz, text, text) TO service_role;

-- ── 6. Lead View's doors ──

-- What waits for a person, of every showroom of the caller's, each visit once: who needs another time (they asked, or it is closed then); whom to remind by
-- hand and why, with the words ready.
CREATE OR REPLACE FUNCTION public.lead_calendar_todo()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_scope uuid[];
BEGIN
  PERFORM lead_need(ARRAY['leads.view'], 'Lead View needs Lead View · View.');
  v_scope := lead_my_outlets();
  RETURN coalesce((SELECT jsonb_agg(lead_booking_json(b) || jsonb_build_object('todo', t.kind, 'why', t.why, 'words', CASE WHEN t.kind NOT IN ('change', 'closed') THEN
        lead_reminder_words(b, (lead_reminder_set(b)).steps #>> ARRAY[t.kind, CASE WHEN l.zh THEN 'zh' ELSE 'en' END], l.zh) ELSE '' END) ORDER BY b.starts_at, b.created_at)
    FROM (SELECT DISTINCT ON (z.booking_id) z.* FROM (
          SELECT c.booking_id, c.kind, c.why FROM lead_reminder_calls() c WHERE c.why <> ''
          UNION ALL
          SELECT y.booking_id, 'change', 'They asked.' FROM lead_booking_reminders y JOIN lead_bookings k ON k.id = y.booking_id AND k.starts_at = y.starts_at AND k.shop = y.shop
           WHERE y.answer = 'change' AND y.by_name = '' AND y.answered_at > now() - interval '14 days'
             AND CASE WHEN k.state = 'no_show' THEN NOT EXISTS (SELECT 1 FROM lead_bookings n WHERE n.contact_id = k.contact_id AND n.starts_at > k.starts_at AND n.state <> 'cancelled') ELSE k.state IN ('booked', 'moved') AND k.starts_at > now() END
          UNION ALL
          SELECT k.id, 'closed', 'The showroom is closed then.' FROM lead_bookings k WHERE k.state IN ('booked', 'moved', 'confirmed') AND k.starts_at > now() AND NOT lead_open_then(k)) z
         ORDER BY z.booking_id, z.kind) t
    JOIN lead_bookings b ON b.id = t.booking_id JOIN showroom_log_shops s ON s.id = b.shop
    CROSS JOIN LATERAL (SELECT CASE WHEN b.contact_id IS NULL THEN b.name ~ '[㐀-鿿]' ELSE lead_flow_lang(b.contact_id) = 'zh' END zh) l
   WHERE v_scope IS NULL OR s.outlet_ids && v_scope), '[]'::jsonb);
END $$;

-- Done by hand: reminded, the other time seen to, or the closed hour. Of the time and the showroom whoever pressed had in front of them, and only what the
-- rules still call for: the screen may be old.
CREATE OR REPLACE FUNCTION public.lead_reminded(p_id uuid, p_kind text, p_start timestamptz, p_shop text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b lead_bookings; x lead_booking_reminders; v_who text := coalesce(nullif(lead_actor_name(), ''), 'Customer Service');
BEGIN
  PERFORM public.lead_need(ARRAY['leads.edit'], 'Changing a visit needs Lead View · Edit.');
  PERFORM 1 FROM lead_contacts WHERE id = (SELECT k.contact_id FROM lead_bookings k WHERE k.id = p_id) FOR UPDATE;
  SELECT * INTO b FROM lead_bookings WHERE id = p_id FOR UPDATE;
  IF b.id IS NULL OR NOT lead_shop_mine(b.shop) THEN RAISE EXCEPTION 'That booking is gone.' USING ERRCODE = 'P0002'; END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('before', 'day', 'missed', 'change', 'closed') THEN RAISE EXCEPTION 'No such reminder.' USING ERRCODE = '22023'; END IF;
  IF (b.starts_at, b.shop) IS DISTINCT FROM (p_start, p_shop) THEN RAISE EXCEPTION 'Moved since to %. Look again first.', lead_when(b.starts_at) USING ERRCODE = 'PT409'; END IF;
  IF p_kind = 'change' THEN
    UPDATE lead_booking_reminders y SET by_name = v_who WHERE y.booking_id = b.id AND y.starts_at = b.starts_at AND y.shop = b.shop AND y.answer = 'change' AND y.by_name = '';
  ELSE
    SELECT * INTO x FROM lead_booking_reminders y WHERE y.booking_id = b.id AND y.kind = p_kind AND y.starts_at = b.starts_at AND y.shop = b.shop;
    IF x.state IN ('sent', 'by_hand') THEN RAISE EXCEPTION 'Done already%.', CASE WHEN x.state = 'by_hand' THEN ', by ' || x.by_name ELSE '' END USING ERRCODE = 'PT409'; END IF;
    IF NOT (CASE WHEN p_kind = 'closed' THEN b.state IN ('booked', 'moved', 'confirmed') AND NOT lead_open_then(b) ELSE EXISTS (SELECT 1 FROM lead_reminder_calls(now(), b.id) t WHERE t.kind = p_kind) END) THEN
      RAISE EXCEPTION 'Not needed any more. Look again first.' USING ERRCODE = 'PT409';
    END IF;
    INSERT INTO lead_booking_reminders AS y (booking_id, kind, starts_at, shop, state, by_name) VALUES (b.id, p_kind, b.starts_at, b.shop, 'by_hand', v_who)
    ON CONFLICT (booking_id, kind, starts_at, shop) DO UPDATE SET state = 'by_hand', at = now(), by_name = excluded.by_name;
  END IF;
  RETURN lead_booking_json(b);
END $$;

-- Every showroom with each brand it has, its own first; `steps` null where nobody has written any.
CREATE OR REPLACE FUNCTION public.lead_reminder_settings()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM lead_need(ARRAY['leads.view'], 'Lead View needs Lead View · View.');
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('shop', s.id, 'brandId', b.id, 'brand', b.name, 'most', r.most, 'steps', r.steps, 'answers', r.answers) ORDER BY s.sort_order, s.name, b.id IS DISTINCT FROM s.brand, b.name)
    FROM showroom_log_shops s JOIN lead_brands b ON b.deleted_at IS NULL AND (b.id = s.brand OR EXISTS (SELECT 1 FROM lead_outlets o WHERE o.id = ANY (s.outlet_ids) AND o.brand_id = b.id AND o.deleted_at IS NULL))
    LEFT JOIN lead_reminders r ON r.shop = s.id AND r.brand_id = b.id), '[]'::jsonb);
END $$;

-- One showroom's and one brand's, whole (twin: reminderProblem).
CREATE OR REPLACE FUNCTION public.lead_save_reminders(p_shop text, p_brand uuid, p jsonb)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  k text; d jsonb; v_en text; v_zh text; v_on boolean; v_steps jsonb := '{}'; v_answers jsonb := '{}';
BEGIN
  PERFORM public.lead_need(ARRAY['leads.manage'], 'A showroom’s reminders need Lead View · Manage.');
  IF NOT EXISTS (SELECT 1 FROM showroom_log_shops s WHERE s.id = p_shop AND (s.brand = p_brand OR EXISTS (SELECT 1 FROM lead_outlets o WHERE o.id = ANY (s.outlet_ids) AND o.brand_id = p_brand AND o.deleted_at IS NULL))) THEN
    RAISE EXCEPTION 'That brand is not at this showroom.' USING ERRCODE = '22023';
  END IF;
  IF coalesce(p ->> 'most', '') !~ '^[123]$' THEN RAISE EXCEPTION 'One to three messages a visit.' USING ERRCODE = '22023'; END IF;
  FOREACH k IN ARRAY ARRAY['before', 'day', 'missed'] LOOP
    d := p -> 'steps' -> k; v_en := btrim(coalesce(d ->> 'en', '')); v_zh := btrim(coalesce(d ->> 'zh', '')); v_on := d -> 'on' = 'true'::jsonb;
    IF v_on IS NULL OR coalesce(d ->> 'time', '') !~ '^(09|1[0-9]|20):(00|30)$' THEN RAISE EXCEPTION 'A reminder goes between 9 am and 8:30 pm.' USING ERRCODE = '22023'; END IF;
    IF k = 'before' AND coalesce(d ->> 'days', '') !~ '^[1-7]$' THEN RAISE EXCEPTION 'One to seven days before.' USING ERRCODE = '22023'; END IF;
    IF length(v_en) > 600 OR length(v_zh) > 600 THEN RAISE EXCEPTION 'The words are too long (600 characters at most).' USING ERRCODE = '22023'; END IF;
    IF v_on AND (v_en = '' OR v_zh = '') THEN RAISE EXCEPTION 'Write both, the English and the Chinese.' USING ERRCODE = '22023'; END IF;
    IF v_on AND (strpos(v_en, '{when}') = 0 OR strpos(v_zh, '{when}') = 0) THEN RAISE EXCEPTION 'Say when: put {when} in the words, the English and the Chinese.' USING ERRCODE = '22023'; END IF;
    v_steps := v_steps || jsonb_build_object(k, jsonb_build_object('on', v_on, 'time', d ->> 'time', 'en', v_en, 'zh', v_zh) || CASE WHEN k = 'before' THEN jsonb_build_object('days', (d ->> 'days')::int) ELSE '{}' END);
  END LOOP;
  FOREACH k IN ARRAY ARRAY['coming', 'change', 'no'] LOOP
    d := p -> 'answers' -> k; v_en := btrim(coalesce(d ->> 'en', '')); v_zh := btrim(coalesce(d ->> 'zh', ''));
    IF length(v_en) > 300 OR length(v_zh) > 300 THEN RAISE EXCEPTION 'An answer is too long (300 characters at most).' USING ERRCODE = '22023'; END IF;
    v_answers := v_answers || jsonb_build_object(k, jsonb_build_object('en', v_en, 'zh', v_zh));
  END LOOP;
  INSERT INTO lead_reminders AS r (shop, brand_id, most, steps, answers, updated_by_name) VALUES (p_shop, p_brand, (p ->> 'most')::smallint, v_steps, v_answers, lead_actor_name())
  ON CONFLICT (shop, brand_id) DO UPDATE SET most = excluded.most, steps = excluded.steps, answers = excluded.answers, updated_by_name = excluded.updated_by_name, updated_at = now()
   WHERE (r.most, r.steps, r.answers) IS DISTINCT FROM (excluded.most, excluded.steps, excluded.answers);
END $$;
REVOKE ALL ON FUNCTION public.lead_calendar_todo(), public.lead_reminded(uuid, text, timestamptz, text), public.lead_reminder_settings(), public.lead_save_reminders(text, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lead_calendar_todo(), public.lead_reminded(uuid, text, timestamptz, text), public.lead_reminder_settings(), public.lead_save_reminders(text, uuid, jsonb) TO authenticated;

-- A write whose page has a box that another page's box does not stand for asks its pages (as 20270106100000 puts it).
CREATE OR REPLACE FUNCTION pg_temp.tab_guard(p_sig text, p_pages text, p_wants text[])
RETURNS void LANGUAGE plpgsql AS $g$
DECLARE
  v_src text := (SELECT prosrc FROM pg_proc WHERE oid = p_sig::regprocedure);
  v_new text := format('PERFORM public.tab_write_guard(%s, ARRAY[%s]);', p_pages, array_to_string(ARRAY(SELECT quote_literal(w) FROM unnest(p_wants) w), ', '));
  v_need text[] := ARRAY(SELECT m[1] FROM regexp_matches(v_src, '(PERFORM public\.lead_need\([^;]*\);)', 'g') m);
BEGIN
  IF strpos(v_src, v_new) > 0 THEN RETURN; END IF;
  IF v_src ~ 'tab_write_guard' OR cardinality(v_need) <> 1 THEN RAISE EXCEPTION '%: it asks a page already, or not once what it needs', p_sig; END IF;
  EXECUTE replace(pg_get_functiondef(p_sig::regprocedure), v_need[1], v_need[1] || E'\n  ' || v_new);
END
$g$;
SELECT pg_temp.tab_guard('public.lead_reminded(uuid, text, timestamptz, text)', $$ARRAY['/leads/calendar']$$, ARRAY['leads.edit']);
SELECT pg_temp.tab_guard('public.lead_save_reminders(text, uuid, jsonb)', $$ARRAY['/leads/calendar']$$, ARRAY['leads.manage']);

COMMIT;

NOTIFY pgrst, 'reload schema';
