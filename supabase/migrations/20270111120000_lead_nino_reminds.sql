-- ═══ Lead View › Calendar: the AI Agent reminds whoever is booked (the owner, 2 Jan 2027: "我要的是 AI agent（Nino）自己去提醒顾客 … 看回跟那个顾客聊过什么（想看哪一款、几时来、
-- 哪间店），自己写那一条，不是每个人都收到同一段字"; "几天前、几点、最多几条、开或关，还是在 UI 设，不可以烦人"; "nino can send auto") ═══
--
--   lead_reminders             a showroom's and a brand's: the three, each on or off and its hour; how many a visit. No row: nothing goes.
--   lead_booking_reminders     what became of each reminder of a visit, once (its key): being written, on its way, sent, a person's to do, done by one.
--   lead_reminder_calls        what it is time for now, and whether it may go by itself: every rule of when and to whom is here, a line each. WHETHER IT
--                              FITS WHAT WAS SAID is the agent's to read (lib/bookings/nino.ts): a rule cannot tell that Sunday was agreed in the chat.
--   lead_reminder_start        the clock's (every five minutes, the follow-ups' own): one claimed, and what the agent reads of it.
--   lead_reminder_wrote        what it wrote: the rules asked again, and nothing said meanwhile; then it is on its way, or a person's.
--   lead_reminder_done         Meta's answer. Meta has it or it is in no chat.
--   lead_reminder_answered     what they write back: a button's answer, or words of their own, a person's to read. Before any template, rule or AI sees it. Nothing is said back.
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
  -- before · day · missed: {on, days (before), time}.
  steps jsonb NOT NULL CHECK (jsonb_typeof(steps) = 'object'),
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
  -- writing: the agent reads the chat · sending: Meta was asked · sent · open: a person's, `why` says why · by_hand: done by one · not_needed: they have
  -- said again that they come, or (by_name) a colleague read the chat the agent would not write to, and found the visit right.
  state text NOT NULL CHECK (state IN ('writing', 'sending', 'sent', 'open', 'by_hand', 'not_needed')),
  tries smallint NOT NULL DEFAULT 0,
  said text NOT NULL DEFAULT '',
  buttons jsonb NOT NULL DEFAULT '[]'::jsonb,
  -- The agent read the chat and would not send: another time was spoken of, they wait for an answer, or it cannot tell.
  hold text NOT NULL DEFAULT '' CHECK (hold IN ('', 'another_time', 'waiting', 'unsure')),
  why text NOT NULL DEFAULT '',
  message_id bigint,
  -- words: they wrote back in their own.
  answer text CHECK (answer IN ('coming', 'change', 'no', 'words')),
  answered_at timestamptz,
  -- Who did it by hand.
  by_name text NOT NULL DEFAULT '',
  -- Who saw to what they wrote back.
  seen_by text NOT NULL DEFAULT '',
  PRIMARY KEY (booking_id, kind, starts_at, shop)
);
ALTER TABLE public.lead_booking_reminders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lead_booking_reminders FROM PUBLIC, anon, authenticated;
SELECT public.audit_register('lead_booking_reminders', 'Lead View calendar: reminders sent', 'Member services', '{}', 'none',
  p_reason => 'A record itself: what went of which visit, when, what was answered and by whom it was done by hand. The message is in the chat.');

-- ── 2. What the rules ask ──

-- What a customer's few words to a reminder are: a button's own ('coming', 'change', 'no'); a plain 'yes' or 'nope'; 'ok'; 'thanks', which asks for nothing;
-- '' is words of their own. A question, a cross or a thumb down, and a script read nowhere here (Tamil, Thai, Korean) are never a polite word.
CREATE OR REPLACE FUNCTION public.lead_visit_word(p_body text)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE
  v text := translate(lower(coalesce(p_body, '')), '’''🙏😊🙂😄😁😃😀😉😅😂🤣😆😇😌😎🤩🥰😍😘🤗🤝🙌👏💪🎉✨⭐🌟🌹🌸☀☺❤♥💕💖💗💛💚💙💜🧡🏻🏼🏽🏾🏿' || chr(65039) || chr(8205), '');
  v_ok constant text := 'ok(ay+|ie|ey|i)?|can|sure|yes|ya+|yup|yeah|boleh|好的?|好啊|会的?|會的?|可以的?|嗯+|行|没问题|沒問題';
BEGIN
  IF v ~ '^[\s👍👌✅]*[👍👌✅][\s👍👌✅]*$' THEN RETURN 'ok'; END IF;
  v := translate(v, '👍👌✅', '');
  IF v ~ '[?？]' OR v ~ '[^a-z0-9\u3400-\u9fff\s!-/:-@\[-`{-~\u2010-\u203f\u3000-\u303f\uff00-\uff0f\uff1a-\uff20\uff5e]' THEN RETURN ''; END IF;
  v := btrim(regexp_replace(v, '[^a-z0-9\u3400-\u9fff]+', ' ', 'g'));
  RETURN CASE
    WHEN v IN ('会到', '會到', 'yes coming', 'ya datang') THEN 'coming'
    WHEN v IN ('改时间', '改時間', 'change time', 'another time', 'change', 'reschedule', '改', '想改时间', '要改时间', 'tukar masa') THEN 'change'
    WHEN v IN ('不用了', 'no thanks', 'tak apa') THEN 'no'
    WHEN v ~ ('^((' || v_ok || '|la+h?|see you( tomorrow| then| there| soon)?|明天见|到时候?见|哦|喔|啦|呀|滴) ?)+$') AND v ~ ('(^| )(' || v_ok || '|see you|明天见|到时)') THEN 'ok'
    WHEN v IN ('yes i will', 'yes please', 'coming', 'im coming', 'i am coming', 'yes im coming', 'will come', 'i will come', 'yes will come', 'will be there', 'i will be there', 'ill be there', '会来', '來', '来', '要') THEN 'yes'
    WHEN v IN ('no', 'no need', 'no thank you', 'no tq', 'not now', 'tak', 'tak perlu', '不用', '不要', '不了', '算了', '不需要') THEN 'nope'
    WHEN v IN ('', 'sticker') OR v ~ '^((ok|okay+|k|noted|with|thanks?|thank you|so much|very much|tq|ty|thx|alright|great|no problem|see you( tomorrow| then| there| soon)?|明天见|到时候?见|baik|terima kasih|好的?|好啊|谢谢[你您]?|感谢|收到|知道了|明白|了解|没问题) ?)+$' THEN 'thanks'
    ELSE '' END;
END $$;

-- Messenger's own note in a chat ("… replied to an ad."), kept as the Page's: nobody wrote it (twin: NOTES, lib/leads/inbox.ts).
CREATE OR REPLACE FUNCTION public.lead_page_note(p_body text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT p_body ~ '^[^\n]{1,120} replied to (an ad|a post|your automated welcome message)\.?( To change or remove this greeting, visit Messaging settings\.)?$'
      OR p_body ~ '^[^\n]{1,80} (un|re)?assigned this conversation( to [^\n]{1,80})?\.?$'
      OR p_body ~ '^[^\n]{1,80} marked this conversation as (done|unread|read|spam)\.?$'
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

-- Is its showroom open when they come? A day that differs stands over the week, as of a new visit (lead_slot_check).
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
  RETURN coalesce(s ->> 'mode' = 'custom' AND v_at::time >= (s ->> 'open')::time AND (s ->> 'close' = '00:00' OR v_at::time < (s ->> 'close')::time), false);
END $$;

-- When a visit was agreed: booked, or last moved. Taken back within half an hour, a cancel or a no show was a slip; later than that it is agreed anew.
CREATE OR REPLACE FUNCTION public.lead_booking_agreed(b public.lead_bookings)
RETURNS timestamptz LANGUAGE plpgsql STABLE SET search_path = public AS $$
BEGIN
  RETURN coalesce((SELECT max(l.at) FROM (SELECT (e ->> 'at')::timestamptz AS at, e ->> 'what' AS what, lag((e ->> 'at')::timestamptz) OVER (ORDER BY i) AS was FROM jsonb_array_elements(b.log) WITH ORDINALITY z (e, i)) l
    WHERE l.what LIKE 'Moved %' OR (l.what LIKE 'Booked %' AND (l.what <> 'Booked again' OR l.at > l.was + interval '30 minutes'))), b.created_at);
END $$;

-- What they wrote back to a reminder waits for somebody: until one of ours says that it is seen to, or that they will come; words of their own, until Customer
-- Service has answered them too.
CREATE OR REPLACE FUNCTION public.lead_reminder_waits(y public.lead_booking_reminders)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b lead_bookings;
BEGIN
  IF y.answer IS NULL OR y.answer NOT IN ('change', 'words') OR y.seen_by <> '' THEN RETURN false; END IF;
  SELECT * INTO b FROM lead_bookings WHERE id = y.booking_id;
  RETURN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(b.log) e WHERE e ->> 'what' = 'Will come' AND (e ->> 'at')::timestamptz > y.answered_at)
    AND (y.answer = 'change' OR NOT EXISTS (SELECT 1 FROM lead_messages m WHERE m.contact_id = b.contact_id AND m.sender = 'cs' AND m.delivery <> 'failed' AND m.created_at > y.answered_at));
END $$;

-- Whose customer a visit is at its showroom: its brand, where it has an outlet there; of one with none, the brand whose Page it rides on (2990s mini:
-- 2990s, as lead_ingest_messenger pairs them), else the showroom's own. Its setting and its agent are that brand's.
CREATE OR REPLACE FUNCTION public.lead_reminder_brand(b public.lead_bookings)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  s showroom_log_shops; v_here uuid[];
BEGIN
  SELECT * INTO s FROM showroom_log_shops WHERE id = b.shop;
  v_here := ARRAY(SELECT o.brand_id FROM lead_outlets o WHERE o.id = ANY (s.outlet_ids) AND o.deleted_at IS NULL);
  RETURN CASE WHEN b.brand_id = ANY (v_here) THEN b.brand_id ELSE coalesce(
    (SELECT p.id FROM lead_brands m JOIN lead_brands p ON lower(m.name) = lower(p.name) || ' mini' WHERE m.id = b.brand_id AND p.deleted_at IS NULL AND p.id = ANY (v_here)), s.brand) END;
END $$;

-- What the team calls a brand's agent (How it replies › Name): Nino. Said to colleagues alone; the agent is never told.
CREATE OR REPLACE FUNCTION public.lead_agent_called(p_brand uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN coalesce((SELECT nullif(btrim(p.settings ->> 'internalName'), '') FROM lead_personas p WHERE p.brand_id = p_brand), 'The AI Agent');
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

-- What it is time for now: the one reminder each visit is due, how far it has got, and why it cannot go by itself ('' it may). In the order asked.
CREATE OR REPLACE FUNCTION public.lead_reminder_calls(p_now timestamptz DEFAULT now(), p_booking uuid DEFAULT NULL)
RETURNS TABLE (booking_id uuid, kind text, due_at timestamptz, state text, why text) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  tz constant text := 'Asia/Kuala_Lumpur';
  b lead_bookings; r lead_reminders; c lead_contacts; x lead_booking_reminders;
  v_brand uuid; v_kind text; v_day date; v_due timestamptz; v_agreed timestamptz; v_other timestamptz; v_phone text;
  v_asked timestamptz; v_hand text; v_said text; v_waits boolean; v_wrote timestamptz; v_talked timestamptz; v_who text; v_came date;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM lead_reminders) THEN RETURN; END IF;
  FOR b IN SELECT k.* FROM lead_bookings k WHERE (p_booking IS NULL OR k.id = p_booking) AND k.state IN ('booked', 'moved', 'no_show') AND k.starts_at BETWEEN p_now - interval '4 days' AND p_now + interval '9 days' ORDER BY k.starts_at LOOP
    v_brand := lead_reminder_brand(b);
    SELECT * INTO r FROM lead_reminders z WHERE z.shop = b.shop AND z.brand_id = v_brand;
    CONTINUE WHEN r.shop IS NULL;
    v_kind := NULL; c := NULL; v_wrote := NULL; v_talked := NULL; v_came := NULL;
    v_day := (b.starts_at AT TIME ZONE tz)::date; v_agreed := lead_booking_agreed(b);
    IF b.state = 'no_show' THEN
      -- Did not come: the day after, and for two days more by hand. Said by a slip it is taken back within half an hour, and nothing goes before that.
      v_due := (v_day + 1 + (r.steps #>> '{missed,time}')::time) AT TIME ZONE tz;
      IF (r.steps #>> '{missed,on}')::boolean AND p_now < v_due + interval '2 days' THEN
        v_due := greatest(v_due, (SELECT max((e ->> 'at')::timestamptz) FROM jsonb_array_elements(b.log) e WHERE e ->> 'what' LIKE 'Did not come%') + interval '30 minutes');
        IF p_now >= v_due THEN v_kind := 'missed'; END IF;
      END IF;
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
    CONTINUE WHEN x.state IN ('sent', 'by_hand', 'not_needed') OR (x.state = 'sending' AND x.at > p_now - interval '10 minutes');
    CONTINUE WHEN (SELECT count(*) FROM lead_booking_reminders y WHERE y.booking_id = b.id AND y.kind <> 'closed' AND y.state IN ('sending', 'sent', 'by_hand')
      AND (y.kind, y.starts_at, y.shop) IS DISTINCT FROM (v_kind, b.starts_at, b.shop)) >= r.most;
    -- When one of this time last went, who reminded them by hand, what they said to it, and whether that still waits for somebody.
    SELECT max(y.at) FILTER (WHERE y.state IN ('sent', 'by_hand')), max(y.by_name) FILTER (WHERE y.state = 'by_hand'), (array_agg(y.answer ORDER BY y.answered_at DESC) FILTER (WHERE y.answer IS NOT NULL))[1], bool_or(lead_reminder_waits(y))
      INTO v_asked, v_hand, v_said, v_waits FROM lead_booking_reminders y WHERE y.booking_id = b.id AND y.kind <> 'closed' AND y.starts_at = b.starts_at AND y.shop = b.shop;
    -- Reminded by hand, on WhatsApp: their answer is there, and whoever reminded them has it.
    CONTINUE WHEN v_kind <> 'missed' AND v_hand IS NOT NULL;
    IF b.contact_id IS NOT NULL THEN SELECT * INTO c FROM lead_contacts q WHERE q.id = b.contact_id; END IF;
    -- Booked again, in the chat or by ringing the showroom, whose link can add a visit and not move this one. Of one missed, a later one: they are not asked why.
    v_phone := lead_phone_digits(coalesce(c.phone, b.phone));
    SELECT n.starts_at INTO v_other FROM lead_bookings n LEFT JOIN lead_contacts q ON q.id = n.contact_id
     WHERE n.id <> b.id AND CASE WHEN v_kind = 'missed' THEN n.state <> 'cancelled' AND n.starts_at > b.starts_at ELSE n.state IN ('booked', 'moved', 'confirmed') AND n.starts_at > p_now AND n.created_at > v_agreed END
       AND (n.contact_id = b.contact_id OR (length(v_phone) > 7 AND lead_phone_digits(coalesce(q.phone, n.phone)) = v_phone)) ORDER BY n.created_at DESC LIMIT 1;
    CONTINUE WHEN v_kind = 'missed' AND v_other IS NOT NULL;
    IF b.contact_id IS NOT NULL THEN
      -- Lost, blocked, or wants no messages.
      CONTINUE WHEN c.lost_at IS NOT NULL OR c.blocked_at IS NOT NULL OR c.opt_in = 'out';
      SELECT max(m.created_at) INTO v_wrote FROM lead_messages m WHERE m.contact_id = c.id AND m.direction = 'in';
      -- Logged by the showroom since it was agreed; one the showroom booked itself was agreed while they stood there.
      SELECT max(v.visit_on) INTO v_came FROM lead_visits v WHERE v.contact_id = c.id AND v.created_at > v_agreed AND v.deleted_at IS NULL AND NOT v.practice
         AND v.visit_on >= (v_agreed AT TIME ZONE tz)::date + CASE WHEN b.by_kind = 'showroom' THEN 1 ELSE 0 END;
      IF v_kind = 'missed' THEN
        -- Nor who bought, came after all, said no or asked for another time, has written since, or wrote back what nobody has read yet.
        CONTINUE WHEN c.closed_at IS NOT NULL OR v_came >= v_day OR v_said IN ('change', 'no') OR v_waits OR v_wrote > b.starts_at;
      ELSE
        -- One answer, or any word back, ends it.
        CONTINUE WHEN v_said IS NOT NULL OR v_wrote > v_asked;
      END IF;
      -- Customer Service, writing to them after its hour, has seen to it: what comes from the Page may be a broadcast, or an answer it gives by itself. Where the
      -- reminder's own words came back from Messenger it did go, whatever we were told. Whoever of ours wrote to them in the last six hours goes on with it.
      CONTINUE WHEN EXISTS (SELECT 1 FROM lead_messages m WHERE m.contact_id = c.id AND m.direction = 'out' AND m.created_at > v_due AND m.delivery <> 'failed' AND (m.sender = 'cs' OR m.body = nullif(x.said, '')));
      SELECT m.created_at, CASE m.sender WHEN 'cs' THEN m.by_name WHEN 'ai' THEN 'The AI Agent' ELSE 'Business Suite' END INTO v_talked, v_who FROM lead_messages m
       WHERE m.contact_id = c.id AND m.created_at > p_now - interval '6 hours' AND lead_said(m) AND NOT EXISTS (SELECT 1 FROM lead_booking_reminders y WHERE y.booking_id = b.id AND y.message_id = m.id) ORDER BY m.created_at DESC LIMIT 1;
    END IF;
    booking_id := b.id; kind := v_kind; due_at := v_due; state := coalesce(x.state, '');
    why := CASE
      WHEN x.state = 'open' THEN x.why
      WHEN x.state = 'sending' THEN 'It may not have gone out.'
      WHEN v_other IS NOT NULL THEN 'Booked for ' || lead_when(v_other) || ' too.'
      WHEN b.contact_id IS NULL THEN 'No chat with them.'
      WHEN c.channel NOT IN ('messenger', 'instagram') OR c.page_id IS NULL OR c.external_id IS NULL THEN 'Nothing goes by itself in that chat.'
      -- Paused in Settings, a Page brings us no answer (lead_page_sync takes its id off the brand); and no brand writes on another's.
      WHEN NOT EXISTS (SELECT 1 FROM lead_brands z WHERE z.id = v_brand AND z.fb_page_id = c.page_id AND (c.channel = 'messenger' OR z.ig_account_id IS NOT NULL)) THEN 'Their Page is paused, or another brand’s.'
      WHEN v_hand IS NOT NULL THEN v_hand || ' reminded them by hand. Ask them there.'
      WHEN v_talked IS NOT NULL THEN v_who || ' wrote to them at ' || to_char(v_talked AT TIME ZONE tz, 'FMHH12:MI am') || '.'
      WHEN v_came IS NOT NULL THEN 'The showroom logged them on ' || to_char(v_came, 'Dy FMDD Mon') || ' already.'
      WHEN c.closed_at > v_agreed THEN 'They have bought since.'
      WHEN coalesce(p_now >= lead_auto_until(c.id), true) THEN 'Messenger allows none by itself: they wrote too long ago.'
      WHEN p_now >= v_due + interval '3 hours' OR (v_kind = 'missed' AND (p_now AT TIME ZONE tz)::date > v_day + 1) OR (p_now AT TIME ZONE tz)::time NOT BETWEEN '09:00' AND '20:59:59' THEN 'It did not go out in time.'
      ELSE '' END;
    RETURN NEXT;
  END LOOP;
END $$;

-- ── 4. The clock's three steps ──

-- What the agent reads: the visit, and the chat: its last sixty messages and all since the day before it was agreed, however many photos lie between; a voice
-- note by its words (as lead_ai_context hands it). Nothing anybody typed for the showroom's eyes (the booking's own line, the card's note). `others`: the
-- showrooms it is not at. `checked`: when a colleague last read the chat and found the visit right. `seen`: the last message there was.
CREATE OR REPLACE FUNCTION public.lead_reminder_read(b public.lead_bookings, p_kind text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_brand uuid := lead_reminder_brand(b); v_agreed timestamptz := lead_booking_agreed(b); c lead_contacts;
BEGIN
  SELECT * INTO c FROM lead_contacts WHERE id = b.contact_id;
  RETURN jsonb_build_object('id', b.id, 'kind', p_kind, 'brandId', v_brand, 'brand', (SELECT z.name FROM lead_brands z WHERE z.id = v_brand), 'name', btrim(c.name), 'start', b.starts_at,
    'agreed', v_agreed, 'checked', (SELECT max(y.at) FROM lead_booking_reminders y WHERE y.booking_id = b.id AND y.starts_at = b.starts_at AND y.shop = b.shop AND y.state = 'not_needed' AND y.by_name <> ''),
    'shop', (SELECT jsonb_build_object('name', s.name, 'address', coalesce(z.address, ''), 'mapUrl', coalesce(z.map_url, '')) FROM showroom_log_shops s LEFT JOIN lead_calendar_shops z ON z.shop = s.id WHERE s.id = b.shop),
    'others', (SELECT coalesce(jsonb_agg(s.name ORDER BY s.name), '[]'::jsonb) FROM showroom_log_shops s WHERE s.id <> b.shop),
    'kinds', to_jsonb(b.kinds), 'products', b.products, 'people', b.people,
    'chat', (SELECT coalesce(jsonb_agg(jsonb_build_object('at', m.created_at, 'direction', m.direction, 'sender', m.sender, 'body', left(m.body, 600),
        'voice', (SELECT jsonb_build_object('label', w.label, 'words', left(w.words, 1500)) FROM lead_media_words w WHERE w.message_id = m.id AND w.kind = 'voice')) ORDER BY m.created_at, m.id), '[]'::jsonb)
      FROM (SELECT z.*, row_number() OVER (ORDER BY z.created_at DESC, z.id DESC) AS n FROM lead_messages z WHERE z.contact_id = c.id AND z.delivery <> 'failed' AND NOT (z.sender = 'page' AND lead_page_note(z.body))) m
     WHERE m.n <= 60 OR (m.n <= 300 AND m.created_at > v_agreed - interval '1 day')),
    'seen', (SELECT coalesce(max(z.id), 0) FROM lead_messages z WHERE z.contact_id = c.id));
END $$;

-- One claimed, with the customer and the visit held: whoever comes second finds its line. Whoever claimed it and was not heard of for four minutes died,
-- or the model did not answer: tried again, three times, and then it is a person's. Of this visit, one still on its way died there.
CREATE OR REPLACE FUNCTION public.lead_reminder_start(p_booking uuid, p_kind text, p_now timestamptz DEFAULT now())
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b lead_bookings; x lead_booking_reminders; v_state text;
BEGIN
  PERFORM 1 FROM lead_contacts WHERE id = (SELECT k.contact_id FROM lead_bookings k WHERE k.id = p_booking) FOR UPDATE;
  SELECT * INTO b FROM lead_bookings WHERE id = p_booking FOR UPDATE;
  v_state := (SELECT z.state FROM lead_reminder_calls(p_now, p_booking) z WHERE z.kind = p_kind);
  IF b.contact_id IS NULL OR v_state IS NULL OR v_state NOT IN ('', 'writing') THEN RETURN NULL; END IF;
  SELECT * INTO x FROM lead_booking_reminders y WHERE y.booking_id = b.id AND y.kind = p_kind AND y.starts_at = b.starts_at AND y.shop = b.shop;
  IF x.at > p_now - interval '4 minutes' THEN RETURN NULL; END IF;
  IF x.tries >= 3 THEN
    UPDATE lead_booking_reminders y SET state = 'open', at = p_now, why = lead_agent_called(lead_reminder_brand(b)) || ' could not write it.'
     WHERE y.booking_id = b.id AND y.kind = p_kind AND y.starts_at = b.starts_at AND y.shop = b.shop;
    RETURN NULL;
  END IF;
  UPDATE lead_booking_reminders y SET state = 'open', why = 'It may not have gone out.' WHERE y.booking_id = b.id AND y.state = 'sending';
  INSERT INTO lead_booking_reminders AS y (booking_id, kind, starts_at, shop, at, state, tries) VALUES (b.id, p_kind, b.starts_at, b.shop, p_now, 'writing', 1)
  ON CONFLICT (booking_id, kind, starts_at, shop) DO UPDATE SET at = excluded.at, tries = y.tries + 1;
  RETURN lead_reminder_read(b, p_kind);
END $$;

-- What the agent wrote: {said, buttons}, or why it did not: {hold, why}, {notNeeded, why}, or {cannot}. Asked again with both held, for it took its time: no longer wanted, or something was
-- said meanwhile, and it is as if it had never begun (the next run reads the chat anew). Answers what to send now, and where; nothing: nobody sends it.
CREATE OR REPLACE FUNCTION public.lead_reminder_wrote(p_booking uuid, p_kind text, p_starts timestamptz, p_seen bigint, p jsonb, p_now timestamptz DEFAULT now())
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b lead_bookings; c lead_contacts; x lead_booking_reminders; v_rule text; v_why text; v_said text := btrim(coalesce(p ->> 'said', ''));
BEGIN
  SELECT * INTO c FROM lead_contacts WHERE id = (SELECT k.contact_id FROM lead_bookings k WHERE k.id = p_booking) FOR UPDATE;
  SELECT * INTO b FROM lead_bookings WHERE id = p_booking FOR UPDATE;
  v_rule := (SELECT z.why FROM lead_reminder_calls(p_now, p_booking) z WHERE z.kind = p_kind);
  IF v_rule IS NULL OR b.starts_at <> p_starts OR EXISTS (SELECT 1 FROM lead_messages m WHERE m.contact_id = c.id AND m.id > p_seen AND NOT (m.sender = 'page' AND lead_page_note(m.body))) THEN
    DELETE FROM lead_booking_reminders y WHERE y.booking_id = p_booking AND y.kind = p_kind AND y.starts_at = p_starts AND y.state = 'writing';
    RETURN NULL;
  END IF;
  v_why := left(coalesce(nullif(btrim(p ->> 'why'), ''), CASE WHEN (p ->> 'cannot')::boolean THEN lead_agent_called(lead_reminder_brand(b)) || ' could not write it.' END, v_rule), 300);
  IF v_why = '' AND v_said = '' THEN RAISE EXCEPTION 'Nothing was written, and not why.' USING ERRCODE = '22023'; END IF;
  UPDATE lead_booking_reminders y SET state = CASE WHEN (p ->> 'notNeeded')::boolean THEN 'not_needed' WHEN v_why = '' THEN 'sending' ELSE 'open' END, at = p_now, said = left(v_said, 1900), buttons = coalesce(p -> 'buttons', '[]'::jsonb), hold = coalesce(p ->> 'hold', ''), why = v_why
   WHERE y.booking_id = b.id AND y.kind = p_kind AND y.starts_at = b.starts_at AND y.shop = b.shop AND y.state = 'writing' RETURNING * INTO x;
  RETURN CASE WHEN x.state = 'sending' THEN jsonb_build_object('pageId', c.page_id, 'psid', c.external_id, 'body', x.said, 'buttons', x.buttons, 'lastInAt', NULL) END;
END $$;

-- Meta's answer. Taken, it is in the chat; refused, the chat has nothing of it and it is a person's, with its words.
CREATE OR REPLACE FUNCTION public.lead_reminder_done(p_booking uuid, p_kind text, p_starts timestamptz, p_mid text, p_error text)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b lead_bookings; x lead_booking_reminders; v_contact uuid := (SELECT k.contact_id FROM lead_bookings k WHERE k.id = p_booking); v_message bigint; v_name text;
BEGIN
  PERFORM 1 FROM lead_contacts WHERE id = v_contact FOR UPDATE;
  SELECT * INTO b FROM lead_bookings WHERE id = p_booking;
  UPDATE lead_booking_reminders y SET state = CASE WHEN coalesce(p_mid, '') <> '' THEN 'sent' ELSE 'open' END, why = CASE WHEN coalesce(p_mid, '') <> '' THEN '' ELSE left(coalesce(nullif(p_error, ''), 'It was not sent.'), 300) END
   WHERE y.booking_id = p_booking AND y.kind = p_kind AND y.starts_at = p_starts AND y.state = 'sending' RETURNING * INTO x;
  IF x.state IS DISTINCT FROM 'sent' OR v_contact IS NULL THEN RETURN; END IF;
  v_name := lead_agent_called(lead_reminder_brand(b));
  INSERT INTO lead_messages (contact_id, direction, sender, by_name, body, buttons, delivery, external_id)
  VALUES (v_contact, 'out', 'ai', v_name || ' · Reminder', x.said, x.buttons, 'sent', left(p_mid, 200)) RETURNING id INTO v_message;
  UPDATE lead_booking_reminders y SET message_id = v_message WHERE y.booking_id = x.booking_id AND y.kind = x.kind AND y.starts_at = x.starts_at AND y.shop = x.shop;
  UPDATE lead_contacts SET last_at = now(), last_dir = 'out', last_text = left(x.said, 200), updated_at = now() WHERE id = v_contact;
  INSERT INTO lead_events (contact_id, what, actor_name) VALUES (v_contact, 'Reminded of ' || lead_when(p_starts), v_name);
END $$;

-- ── 5. What they write back ──

-- True: it was written to a reminder, and is seen to: no template, no reply rule and no AI takes it. To a reminder, ours or one by hand, is what comes after it,
-- with nothing else of ours said since, and quoting no other message: any word while the visit is to come; once it is over, a button's own words for fourteen days
-- and whatever follows the question after a missed one for three, unless they are booked anew.
--   an answer      a button's words; a plain yes, ok or no only as the FIRST thing they write back (Instagram on a computer shows no buttons), for
--                  "ok" after "Sunday instead?" is no yes, and only where we know that the reminder arrived.
--   a polite word  asks for nothing, and so does the same answer given again.
--   all else       is words of their own, for a person to read. A yes before them stands till then: "Do you have parking?" follows it as often as "but at 4pm".
-- Nothing is said back. Its caller holds the customer, as every writer of a visit does.
CREATE OR REPLACE FUNCTION public.lead_reminder_answered(p public.lead_messages)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  x lead_booking_reminders; b lead_bookings; v_word text := lead_visit_word(p.body); v_over boolean; v_first boolean; v_unsaid boolean; v_answer text;
BEGIN
  SELECT y.* INTO x FROM lead_booking_reminders y JOIN lead_bookings k ON k.id = y.booking_id AND k.starts_at = y.starts_at AND k.shop = y.shop
   WHERE k.contact_id = p.contact_id AND y.kind <> 'closed' AND y.state IN ('sending', 'sent', 'by_hand') AND y.at < p.created_at AND y.at > now() - interval '14 days' AND k.state IN ('booked', 'moved', 'confirmed', 'no_show')
     AND ((k.state <> 'no_show' AND k.starts_at + make_interval(mins => k.minutes) > now())
       OR ((v_word IN ('coming', 'change', 'no') OR (y.kind = 'missed' AND y.at > now() - interval '3 days'))
         AND NOT EXISTS (SELECT 1 FROM lead_bookings n WHERE n.contact_id = k.contact_id AND n.starts_at > k.starts_at AND n.state <> 'cancelled')))
   ORDER BY y.at DESC LIMIT 1;
  IF x.booking_id IS NULL
     OR (p.reply_to_mid IS NOT NULL AND NOT EXISTS (SELECT 1 FROM lead_messages m JOIN lead_booking_reminders y ON y.booking_id = x.booking_id AND m.id = y.message_id WHERE m.external_id = p.reply_to_mid))
     OR EXISTS (SELECT 1 FROM lead_messages m WHERE m.contact_id = p.contact_id AND m.direction = 'out' AND m.created_at > x.at AND m.created_at < p.created_at AND m.body <> x.said
          AND NOT EXISTS (SELECT 1 FROM lead_booking_reminders y WHERE y.booking_id = x.booking_id AND m.id = y.message_id)
          AND (lead_said(m) OR (m.sender IN ('flow', 'campaign') AND m.delivery <> 'failed'))) THEN
    RETURN false;
  END IF;
  SELECT * INTO b FROM lead_bookings WHERE id = x.booking_id FOR UPDATE;
  v_over := b.state = 'no_show' OR b.starts_at + make_interval(mins => b.minutes) <= now();
  v_first := x.state = 'sent' AND NOT EXISTS (SELECT 1 FROM lead_messages m WHERE m.contact_id = p.contact_id AND m.direction = 'in' AND m.id <> p.id AND m.created_at > x.at AND m.created_at <= p.created_at);
  v_unsaid := coalesce(x.answer, 'words') = 'words';
  v_answer := CASE
    WHEN v_word = 'change' THEN 'change'
    WHEN v_unsaid AND x.kind = 'missed' AND v_first AND v_word IN ('yes', 'ok') THEN 'change'
    WHEN v_unsaid AND x.kind = 'missed' AND v_first AND v_word IN ('no', 'nope') THEN 'no'
    WHEN v_unsaid AND x.kind <> 'missed' AND NOT v_over AND (v_word = 'coming' OR (v_first AND v_word IN ('yes', 'ok'))) THEN 'coming'
    WHEN v_word IN ('ok', 'thanks') OR (x.answer = 'coming' AND v_word IN ('coming', 'yes')) OR (x.answer = 'no' AND v_word IN ('no', 'nope')) THEN NULL
    -- Another time, asked for and not seen to yet, goes on being asked for.
    WHEN x.answer = 'change' AND x.seen_by = '' THEN NULL
    ELSE 'words' END;
  IF v_answer IS NULL OR (v_answer = x.answer AND x.seen_by = '') THEN RETURN true; END IF;
  IF v_answer = 'coming' THEN PERFORM lead_booking_became(b.id, 'confirmed', 'Customer');
  ELSIF v_answer <> 'no' THEN
    UPDATE lead_bookings SET state = CASE WHEN v_answer = 'change' AND state = 'confirmed' THEN 'booked' ELSE state END, updated_at = now(),
      log = log || jsonb_build_object('at', now(), 'by', 'Customer', 'what', CASE v_answer WHEN 'change' THEN 'Asks for another time' ELSE 'Wrote back' END) WHERE id = b.id;
  END IF;
  UPDATE lead_booking_reminders y SET answer = v_answer, answered_at = now(), seen_by = '', state = CASE WHEN y.state = 'sending' THEN 'sent' ELSE y.state END
   WHERE y.booking_id = x.booking_id AND y.kind = x.kind AND y.starts_at = x.starts_at AND y.shop = x.shop;
  -- From here it is a person's: no template goes on waiting for its own answer, no AI goes on, and the chat waits whatever was said last. Told once.
  IF v_answer IN ('change', 'words') THEN
    UPDATE lead_contacts SET last_dir = 'in', ai_on = false, ai_busy_at = NULL, flow_step = CASE WHEN flow_state = 'running' THEN NULL ELSE flow_step END, flow_state = CASE WHEN flow_state = 'running' THEN 'stopped' ELSE flow_state END WHERE id = p.contact_id;
    IF v_answer = 'change' OR NOT EXISTS (SELECT 1 FROM lead_events e WHERE e.contact_id = p.contact_id AND e.actor_name = 'Flow' AND e.at > x.at AND e.what LIKE '%handed the customer to%') THEN
      INSERT INTO lead_events (contact_id, what, actor_name) VALUES (p.contact_id, CASE v_answer WHEN 'change' THEN 'Asks for another time than ' ELSE 'Wrote back to the reminder of ' END || lead_when(b.starts_at) || ' · handed the customer to Customer Service', 'Flow');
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

  -- Written back to the reminder of their visit: 会到, 改时间, or a person's to read (mig 20270111120000).
  IF c.appt_at IS NOT NULL AND public.lead_reminder_answered(NEW) THEN
    RETURN NULL;
  END IF;
$q$);
-- …and one the webhook lost, which the five-minute check brought (lead_sync_chat): no automation starts of it, and it is an answer all the same.
SELECT pg_temp.swap_n('public.lead_flow_on_message()'::regprocedure,
  $q$  IF current_setting('lead.history', true) = 'on' THEN
    RETURN NULL;
  END IF;$q$,
  $q$  IF current_setting('lead.history', true) = 'on' THEN
    IF NEW.direction = 'in' THEN PERFORM public.lead_reminder_answered(NEW); END IF;
    RETURN NULL;
  END IF;$q$);
-- What a customer quotes on Instagram is kept as Messenger's is: an "ok" under another message of ours is no answer to the reminder.
SELECT pg_temp.swap_n('public.lead_ingest_instagram(jsonb)'::regprocedure, $q$phone_found, external_id, media_url, created_at)$q$, $q$phone_found, external_id, media_url, created_at, reply_to_mid)$q$);
SELECT pg_temp.swap_n('public.lead_ingest_instagram(jsonb)'::regprocedure, $q$coalesce(public.lead_meta_time(m->>'sentAt'), now()));$q$, $q$coalesce(public.lead_meta_time(m->>'sentAt'), now()), left(nullif(m->>'replyToMid', ''), 300));$q$);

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
  $q$'log', b.log, 'reminders', (SELECT coalesce(jsonb_agg(jsonb_build_object('kind', y.kind, 'at', y.at, 'state', y.state, 'hold', y.hold, 'why', y.why, 'by', y.by_name, 'seenBy', y.seen_by, 'answer', y.answer, 'answeredAt', y.answered_at) ORDER BY y.at), '[]'::jsonb)
      FROM lead_booking_reminders y WHERE y.booking_id = b.id AND y.starts_at = b.starts_at AND y.shop = b.shop),$q$);

REVOKE ALL ON FUNCTION public.lead_visit_word(text), public.lead_page_note(text), public.lead_said(public.lead_messages), public.lead_open_then(public.lead_bookings), public.lead_booking_agreed(public.lead_bookings), public.lead_reminder_brand(public.lead_bookings), public.lead_reminder_waits(public.lead_booking_reminders),
  public.lead_agent_called(uuid), public.lead_auto_until(uuid), public.lead_reminder_read(public.lead_bookings, text), public.lead_reminder_answered(public.lead_messages),
  public.lead_reminder_calls(timestamptz, uuid), public.lead_reminder_start(uuid, text, timestamptz), public.lead_reminder_wrote(uuid, text, timestamptz, bigint, jsonb, timestamptz), public.lead_reminder_done(uuid, text, timestamptz, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lead_reminder_calls(timestamptz, uuid), public.lead_reminder_start(uuid, text, timestamptz), public.lead_reminder_wrote(uuid, text, timestamptz, bigint, jsonb, timestamptz), public.lead_reminder_done(uuid, text, timestamptz, text, text) TO service_role;

-- ── 6. Lead View's doors ──

-- What waits for a person, of every showroom of the caller's, each visit once: who needs another time (they asked, it is closed then, or the chat says so);
-- who wrote back; whom to remind by hand, why, and with the words the agent wrote that day ('': the screen has plain ones, for "tomorrow" is today by the
-- morning). `seen`: the last they wrote.
CREATE OR REPLACE FUNCTION public.lead_calendar_todo()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_scope uuid[];
BEGIN
  PERFORM lead_need(ARRAY['leads.view'], 'Lead View needs Lead View · View.');
  v_scope := lead_my_outlets();
  RETURN coalesce((SELECT jsonb_agg(lead_booking_json(b) || jsonb_build_object('todo', t.kind, 'why', t.why, 'hold', coalesce(y.hold, ''), 'words', CASE WHEN (y.at AT TIME ZONE 'Asia/Kuala_Lumpur')::date = (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date THEN y.said ELSE '' END,
        'seen', (SELECT coalesce(max(m.id), 0) FROM lead_messages m WHERE m.contact_id = b.contact_id AND m.direction = 'in')) ORDER BY b.starts_at, b.created_at)
    FROM (SELECT DISTINCT ON (z.booking_id) z.* FROM (
          -- Whatever may go by itself is the clock's for half an hour.
          SELECT c.booking_id, c.kind, CASE WHEN c.why = '' THEN lead_agent_called(lead_reminder_brand(k)) || ' has not got to it.' ELSE c.why END AS why FROM lead_reminder_calls() c JOIN lead_bookings k ON k.id = c.booking_id
           WHERE c.state IN ('open', 'sending') OR k.contact_id IS NULL OR now() > c.due_at + interval '30 minutes'
          UNION ALL
          -- Of this agreement: moved away and back, what they asked before is over.
          SELECT y.booking_id, CASE y.answer WHEN 'change' THEN 'change' ELSE 'wrote' END, CASE y.answer WHEN 'change' THEN 'They asked.' ELSE 'They wrote back.' END
            FROM lead_booking_reminders y JOIN lead_bookings k ON k.id = y.booking_id AND k.starts_at = y.starts_at AND k.shop = y.shop
           WHERE lead_reminder_waits(y) AND y.answered_at > greatest(now() - interval '14 days', lead_booking_agreed(k)) AND k.state IN ('booked', 'moved', 'confirmed', 'no_show')
             AND NOT EXISTS (SELECT 1 FROM lead_bookings n WHERE n.contact_id = k.contact_id AND n.starts_at > k.starts_at AND n.state <> 'cancelled')
          UNION ALL
          SELECT k.id, 'closed', 'The showroom is closed then.' FROM lead_bookings k WHERE k.state IN ('booked', 'moved', 'confirmed') AND k.starts_at > now() AND NOT lead_open_then(k)
             AND NOT EXISTS (SELECT 1 FROM lead_booking_reminders y WHERE y.booking_id = k.id AND y.kind = 'closed' AND y.starts_at = k.starts_at AND y.shop = k.shop)) z
         ORDER BY z.booking_id, z.kind) t
    JOIN lead_bookings b ON b.id = t.booking_id JOIN showroom_log_shops s ON s.id = b.shop
    LEFT JOIN lead_booking_reminders y ON y.booking_id = b.id AND y.kind = t.kind AND y.starts_at = b.starts_at AND y.shop = b.shop
   WHERE v_scope IS NULL OR s.outlet_ids && v_scope), '[]'::jsonb);
END $$;

-- Done by hand: reminded; what they wrote back, or the closed hour, seen to; or the chat read that the agent would not write to, and the visit found right: then
-- nobody was reminded, and the next one is written anew. Of the time and the showroom whoever pressed had in front of them, with nothing written since, and only
-- what the rules still call for: the screen may be old.
CREATE OR REPLACE FUNCTION public.lead_reminded(p_id uuid, p_kind text, p_start timestamptz, p_shop text, p_seen bigint)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b lead_bookings; x lead_booking_reminders; v_who text := coalesce(nullif(lead_actor_name(), ''), 'Customer Service');
BEGIN
  PERFORM public.lead_need(ARRAY['leads.edit'], 'Changing a visit needs Lead View · Edit.');
  PERFORM 1 FROM lead_contacts WHERE id = (SELECT k.contact_id FROM lead_bookings k WHERE k.id = p_id) FOR UPDATE;
  SELECT * INTO b FROM lead_bookings WHERE id = p_id FOR UPDATE;
  IF b.id IS NULL OR NOT lead_shop_mine(b.shop) THEN RAISE EXCEPTION 'That booking is gone.' USING ERRCODE = 'P0002'; END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('before', 'day', 'missed', 'change', 'wrote', 'closed') THEN RAISE EXCEPTION 'No such reminder.' USING ERRCODE = '22023'; END IF;
  IF (b.starts_at, b.shop) IS DISTINCT FROM (p_start, p_shop) THEN RAISE EXCEPTION 'Moved since to %. Look again first.', lead_when(b.starts_at) USING ERRCODE = 'PT409'; END IF;
  IF EXISTS (SELECT 1 FROM lead_messages m WHERE m.contact_id = b.contact_id AND m.direction = 'in' AND m.id > p_seen) THEN RAISE EXCEPTION 'They have written since. Read that first.' USING ERRCODE = 'PT409'; END IF;
  IF p_kind IN ('change', 'wrote') THEN
    UPDATE lead_booking_reminders y SET seen_by = v_who WHERE y.booking_id = b.id AND y.starts_at = b.starts_at AND y.shop = b.shop AND lead_reminder_waits(y);
  ELSE
    SELECT * INTO x FROM lead_booking_reminders y WHERE y.booking_id = b.id AND y.kind = p_kind AND y.starts_at = b.starts_at AND y.shop = b.shop;
    IF x.state IN ('sent', 'by_hand', 'not_needed') THEN RAISE EXCEPTION 'Done already%.', CASE WHEN x.by_name <> '' THEN ', by ' || x.by_name ELSE '' END USING ERRCODE = 'PT409'; END IF;
    IF NOT (CASE WHEN p_kind = 'closed' THEN b.state IN ('booked', 'moved', 'confirmed') AND NOT lead_open_then(b) ELSE EXISTS (SELECT 1 FROM lead_reminder_calls(now(), b.id) t WHERE t.kind = p_kind) END) THEN
      RAISE EXCEPTION 'Not needed any more. Look again first.' USING ERRCODE = 'PT409';
    END IF;
    INSERT INTO lead_booking_reminders AS y (booking_id, kind, starts_at, shop, state, by_name) VALUES (b.id, p_kind, b.starts_at, b.shop, 'by_hand', v_who)
    ON CONFLICT (booking_id, kind, starts_at, shop) DO UPDATE SET state = CASE WHEN y.hold = '' THEN 'by_hand' ELSE 'not_needed' END, at = now(), by_name = excluded.by_name;
  END IF;
  RETURN lead_booking_json(b);
END $$;

-- Every showroom with each brand it has, its own first, and what its agent is called; `steps` null where nobody has set any.
CREATE OR REPLACE FUNCTION public.lead_reminder_settings()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM lead_need(ARRAY['leads.view'], 'Lead View needs Lead View · View.');
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('shop', s.id, 'brandId', b.id, 'brand', b.name, 'agent', lead_agent_called(b.id), 'most', r.most, 'steps', r.steps) ORDER BY s.sort_order, s.name, b.id IS DISTINCT FROM s.brand, b.name)
    FROM showroom_log_shops s JOIN lead_brands b ON b.deleted_at IS NULL AND (b.id = s.brand OR EXISTS (SELECT 1 FROM lead_outlets o WHERE o.id = ANY (s.outlet_ids) AND o.brand_id = b.id AND o.deleted_at IS NULL))
    LEFT JOIN lead_reminders r ON r.shop = s.id AND r.brand_id = b.id), '[]'::jsonb);
END $$;

-- One showroom's and one brand's, whole (twin: reminderProblem).
CREATE OR REPLACE FUNCTION public.lead_save_reminders(p_shop text, p_brand uuid, p jsonb)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  k text; d jsonb; v_steps jsonb := '{}';
BEGIN
  PERFORM public.lead_need(ARRAY['leads.manage'], 'A showroom’s reminders need Lead View · Manage.');
  IF NOT EXISTS (SELECT 1 FROM showroom_log_shops s WHERE s.id = p_shop AND (s.brand = p_brand OR EXISTS (SELECT 1 FROM lead_outlets o WHERE o.id = ANY (s.outlet_ids) AND o.brand_id = p_brand AND o.deleted_at IS NULL))) THEN
    RAISE EXCEPTION 'That brand is not at this showroom.' USING ERRCODE = '22023';
  END IF;
  IF coalesce(p ->> 'most', '') !~ '^[123]$' THEN RAISE EXCEPTION 'One to three messages a visit.' USING ERRCODE = '22023'; END IF;
  FOREACH k IN ARRAY ARRAY['before', 'day', 'missed'] LOOP
    d := p -> 'steps' -> k;
    IF jsonb_typeof(d -> 'on') IS DISTINCT FROM 'boolean' OR coalesce(d ->> 'time', '') !~ '^(09|1[0-9]|20):(00|30)$' THEN RAISE EXCEPTION 'A reminder goes between 9 am and 8:30 pm.' USING ERRCODE = '22023'; END IF;
    IF k = 'before' AND coalesce(d ->> 'days', '') !~ '^[1-7]$' THEN RAISE EXCEPTION 'One to seven days before.' USING ERRCODE = '22023'; END IF;
    v_steps := v_steps || jsonb_build_object(k, jsonb_build_object('on', d -> 'on', 'time', d ->> 'time') || CASE WHEN k = 'before' THEN jsonb_build_object('days', (d ->> 'days')::int) ELSE '{}' END);
  END LOOP;
  INSERT INTO lead_reminders AS r (shop, brand_id, most, steps, updated_by_name) VALUES (p_shop, p_brand, (p ->> 'most')::smallint, v_steps, lead_actor_name())
  ON CONFLICT (shop, brand_id) DO UPDATE SET most = excluded.most, steps = excluded.steps, updated_by_name = excluded.updated_by_name, updated_at = now()
   WHERE (r.most, r.steps) IS DISTINCT FROM (excluded.most, excluded.steps);
END $$;

REVOKE ALL ON FUNCTION public.lead_calendar_todo(), public.lead_reminded(uuid, text, timestamptz, text, bigint), public.lead_reminder_settings(), public.lead_save_reminders(text, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lead_calendar_todo(), public.lead_reminded(uuid, text, timestamptz, text, bigint), public.lead_reminder_settings(), public.lead_save_reminders(text, uuid, jsonb) TO authenticated;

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
SELECT pg_temp.tab_guard('public.lead_reminded(uuid, text, timestamptz, text, bigint)', $$ARRAY['/leads/calendar']$$, ARRAY['leads.edit']);
SELECT pg_temp.tab_guard('public.lead_save_reminders(text, uuid, jsonb)', $$ARRAY['/leads/calendar']$$, ARRAY['leads.manage']);

COMMIT;

NOTIFY pgrst, 'reload schema';
