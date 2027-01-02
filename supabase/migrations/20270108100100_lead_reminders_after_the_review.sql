-- ═══ Lead View › Calendar: the reminders after their review (2 Jan 2027) ═══
--
-- 20270108100000 was attacked before it was anywhere: how could it write to a customer wrongly? Twenty ways were shown; what follows closes them. The
-- functions here stand in place of that file's of the same name, which stays as it was committed. Nothing goes to anybody by this file either.
--
--   An answer is what is said TO the reminder    after it, nothing else of ours said since, no other message quoted. A button's words said to a
--                                                colleague's question are words.
--   A reminder is the last word in its chat      a template that waited on them stops and the AI lets go: "I cannot make it" was taken for a phone number.
--   Nobody is asked in vain why they did not     who said no, who asked for another time, who has been since (the showroom's own log), who found it closed.
--   A showroom closed that day since             reminds nobody of it; the visit waits in the Calendar for another time.
--   Moved to another showroom, the hour the      is moved: reminded of anew, and an answer about the first is none about the second.
--     same
--   2990s mini                                   goes by 2990s' words at a showroom it shares, not by Carress's.
--   Who waits for an answer, as the Inbox        is a person's, however long they have waited.
--     counts it
--   By hand                                      stays until somebody's words went out; is done once, and of the time in front of whoever presses.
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

-- ── 1. A reminder is of a visit's hour AND its showroom ──

ALTER TABLE public.lead_booking_reminders ADD COLUMN IF NOT EXISTS shop text NOT NULL;
DO $$ BEGIN
  IF (SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = 'public.lead_booking_reminders'::regclass AND contype = 'p') !~ 'shop' THEN
    ALTER TABLE public.lead_booking_reminders DROP CONSTRAINT lead_booking_reminders_pkey, ADD CONSTRAINT lead_booking_reminders_pkey PRIMARY KEY (booking_id, kind, starts_at, shop);
  END IF;
END $$;

-- ── 2. What the rules ask ──

-- Messenger's own note in a chat ("… replied to an ad."), kept as the Page's: nobody wrote it (twin: NOTES, lib/leads/inbox.ts).
CREATE OR REPLACE FUNCTION public.lead_page_note(p_body text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT p_body ~ '^(Auto-label (added|removed): |Facebook created this chat because |Facebook 创建这个聊天是因为|You are responding to a user comment |你正在回复你的公共主页帖)'
      OR p_body ~ '^[^\n]{1,120} (replied to (an ad|a post|your automated welcome message)|((un|re)?assigned|marked|moved) this conversation)'
$$;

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

-- What it is time for now: the one reminder each visit is due, and why it cannot go by itself ('' it can). Every rule of theirs, in the order asked.
CREATE OR REPLACE FUNCTION public.lead_reminder_calls(p_now timestamptz DEFAULT now(), p_booking uuid DEFAULT NULL)
RETURNS TABLE (booking_id uuid, kind text, why text) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  tz constant text := 'Asia/Kuala_Lumpur';
  b lead_bookings; r lead_reminders; c lead_contacts; x lead_booking_reminders;
  v_kind text; v_day date; v_due timestamptz; v_agreed timestamptz; v_asked timestamptz; v_said text; v_wrote timestamptz; v_talked timestamptz; v_who text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM lead_reminders) THEN RETURN; END IF;
  FOR b IN SELECT k.* FROM lead_bookings k WHERE (p_booking IS NULL OR k.id = p_booking) AND k.state IN ('booked', 'moved', 'no_show') AND k.starts_at BETWEEN p_now - interval '4 days' AND p_now + interval '9 days' ORDER BY k.starts_at LOOP
    r := lead_reminder_set(b);
    CONTINUE WHEN r.shop IS NULL;
    v_kind := NULL; v_wrote := NULL; v_talked := NULL; c := NULL;
    v_day := (b.starts_at AT TIME ZONE tz)::date;
    IF b.state = 'no_show' THEN
      -- Did not come: the day after, and for two days more by hand.
      v_due := (v_day + 1 + (r.steps #>> '{missed,time}')::time) AT TIME ZONE tz;
      IF (r.steps #>> '{missed,on}')::boolean AND p_now >= v_due AND p_now < v_due + interval '2 days' THEN v_kind := 'missed'; END IF;
    ELSIF p_now < b.starts_at THEN
      -- Agreed on the day itself, what they were told then is enough; and nobody is reminded in the evening of what was agreed that afternoon. A slip
      -- taken back ("Booked again") is nothing agreed anew.
      v_agreed := coalesce((SELECT max((l ->> 'at')::timestamptz) FROM jsonb_array_elements(b.log) l WHERE l ->> 'what' ~ '^(Booked (?!again)|Moved )'), b.created_at);
      CONTINUE WHEN (v_agreed AT TIME ZONE tz)::date >= v_day;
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
    CONTINUE WHEN (SELECT count(*) FROM lead_booking_reminders y WHERE y.booking_id = b.id AND y.state <> 'failed') >= r.most;
    IF b.contact_id IS NOT NULL THEN
      SELECT * INTO c FROM lead_contacts q WHERE q.id = b.contact_id;
      -- Lost, blocked, or wants no messages; who has bought, has been since by the showroom's log, or is booked anew, is not asked why they did not come.
      CONTINUE WHEN c.lost_at IS NOT NULL OR c.blocked_at IS NOT NULL OR c.opt_in = 'out'
        OR (v_kind = 'missed' AND (c.closed_at IS NOT NULL OR EXISTS (SELECT 1 FROM lead_bookings n WHERE n.contact_id = c.id AND n.starts_at > b.starts_at AND n.state <> 'cancelled')
          OR EXISTS (SELECT 1 FROM lead_visits v WHERE v.contact_id = c.id AND v.visit_on >= v_day AND v.deleted_at IS NULL AND NOT v.practice)));
      -- They asked for another time, said no, or wrote back words of their own; or wrote since the visit they missed: whoever answers them has the rest.
      SELECT max(m.created_at) INTO v_wrote FROM lead_messages m WHERE m.contact_id = c.id AND m.direction = 'in';
      SELECT max(y.at) FILTER (WHERE y.state IN ('sent', 'by_hand')), (array_agg(y.answer ORDER BY y.answered_at DESC) FILTER (WHERE y.answer IS NOT NULL))[1] INTO v_asked, v_said
        FROM lead_booking_reminders y WHERE y.booking_id = b.id AND y.starts_at = b.starts_at AND y.shop = b.shop;
      CONTINUE WHEN v_said IN ('change', 'no') OR (v_said IS NULL AND v_wrote > v_asked) OR (v_kind = 'missed' AND v_wrote > b.starts_at);
      -- A colleague whose words went out after its hour has seen to it (what a Page answers by itself, within half a minute of theirs, has not), and so has
      -- a reminder that Meta took without our hearing of it, come back from Messenger; one who wrote in the six hours before goes on with it.
      CONTINUE WHEN EXISTS (SELECT 1 FROM lead_messages m WHERE m.contact_id = c.id AND m.created_at > v_due AND m.sender IN ('cs', 'page') AND m.delivery <> 'failed' AND NOT lead_page_note(m.body)
        AND NOT (m.sender = 'page' AND EXISTS (SELECT 1 FROM lead_messages n WHERE n.contact_id = c.id AND n.direction = 'in' AND n.created_at BETWEEN m.created_at - interval '30 seconds' AND m.created_at)));
      SELECT m.created_at, CASE WHEN m.sender = 'cs' THEN m.by_name ELSE 'Business Suite' END INTO v_talked, v_who FROM lead_messages m
       WHERE m.contact_id = c.id AND m.sender IN ('cs', 'page') AND m.delivery <> 'failed' AND NOT lead_page_note(m.body) ORDER BY m.created_at DESC LIMIT 1;
    END IF;
    booking_id := b.id; kind := v_kind;
    why := CASE
      WHEN x.state = 'failed' THEN x.why
      WHEN x.state = 'sending' THEN 'It may not have gone out.'
      WHEN b.contact_id IS NULL THEN 'No chat with them.'
      WHEN c.channel NOT IN ('messenger', 'instagram') OR c.page_id IS NULL OR c.external_id IS NULL THEN 'Nothing goes by itself in that chat.'
      WHEN v_talked > p_now - interval '6 hours' THEN v_who || ' wrote to them at ' || to_char(v_talked AT TIME ZONE tz, 'FMHH12:MI am') || '.'
      -- Nor to somebody who waits for an answer: as the Inbox counts it; within six hours, read or not.
      WHEN (lead_unread_json(c) ->> 'unread')::int > 0
        OR (v_wrote > p_now - interval '6 hours' AND NOT EXISTS (SELECT 1 FROM lead_messages m WHERE m.contact_id = c.id AND m.direction = 'out' AND m.created_at >= v_wrote AND m.delivery <> 'failed' AND NOT lead_page_note(m.body))) THEN
        'They wrote' || coalesce(CASE WHEN (v_wrote AT TIME ZONE tz)::date = (p_now AT TIME ZONE tz)::date THEN ' at ' || to_char(v_wrote AT TIME ZONE tz, 'FMHH12:MI am') ELSE ' on ' || lead_when(v_wrote) END, '') || ' and nobody has answered.'
      WHEN coalesce(p_now >= lead_auto_until(c.id), true) THEN 'Messenger allows none by itself: they wrote too long ago.'
      WHEN p_now >= v_due + interval '3 hours' OR (p_now AT TIME ZONE tz)::time NOT BETWEEN '09:00' AND '20:59:59' THEN 'It did not go out in time.'
      ELSE '' END;
    RETURN NEXT;
  END LOOP;
END $$;

-- {name}, {when}, {where} filled in (twin: fillWords, lib/bookings/remind.ts). {name} as the chat has it, as every template's: what somebody typed on the
-- booking is for the showroom's eyes.
SELECT pg_temp.swap_n('public.lead_reminder_words(public.lead_bookings, text, boolean)'::regprocedure, $q$'{name}', b.name)$q$,
  $q$'{name}', coalesce((SELECT nullif(btrim(c.name), '') FROM lead_contacts c WHERE c.id = b.contact_id), b.name))$q$);

-- ── 3. The clock's two steps ──

SELECT pg_temp.swap_n('public.lead_reminder_start(uuid, text, timestamptz)'::regprocedure, $q$(booking_id, kind, starts_at, at, state, said, zh) VALUES (b.id, p_kind, b.starts_at, p_now$q$,
  $q$(booking_id, kind, starts_at, shop, at, state, said, zh) VALUES (b.id, p_kind, b.starts_at, b.shop, p_now$q$);

-- Meta's answer. Taken, it is in the chat and the last word there; refused, the chat has nothing of it and the Calendar says why.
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
  UPDATE lead_booking_reminders y SET message_id = v_message WHERE y.booking_id = p_booking AND y.kind = p_kind AND y.starts_at = p_starts AND y.shop = x.shop;
  -- What they write back answers this, and is a person's: no template goes on waiting for its own answer, no AI takes it, and the reply rules do not
  -- welcome them again (lead_flow_on_message reads the last Flow event).
  UPDATE lead_contacts SET last_at = now(), last_dir = 'out', last_text = left(x.said, 200), updated_at = now(), ai_on = false, ai_busy_at = NULL,
         flow_step = CASE WHEN flow_state = 'running' THEN NULL ELSE flow_step END, flow_state = CASE WHEN flow_state = 'running' THEN 'stopped' ELSE flow_state END WHERE id = v_contact;
  INSERT INTO lead_events (contact_id, what, actor_name) VALUES (v_contact, 'Reminder of ' || lead_when(p_starts) || ' · handed the customer to Customer Service', 'Flow');
END $$;

-- ── 4. What they answer ──

-- True: it was the answer to a reminder, and is seen to. An answer is what is said to the reminder: after it, with nothing else of ours said since but our
-- own word back, and quoting no other message. The two buttons' words count, and a plain yes or no (Instagram on a computer shows no buttons); anything
-- else is a person's to read. Its caller holds the customer, as every writer of a visit does.
DROP FUNCTION IF EXISTS public.lead_reminder_answered(uuid, text);
CREATE OR REPLACE FUNCTION public.lead_reminder_answered(p public.lead_messages)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  x lead_booking_reminders; b lead_bookings; v_answer text;
  -- "Yes, coming!" and "会到 👍" are those words.
  v text := btrim(regexp_replace(translate(lower(coalesce(p.body, '')), '’''', ''), '[^a-z0-9\u3400-\u9fff]+', ' ', 'g'));
  v_yes constant text[] := ARRAY['会到', '會到', 'yes coming', 'yes', 'yes i will', 'yes please', 'ya', 'ok', 'okay', 'coming', 'im coming', 'i am coming', 'will come', 'will be there', 'see you', 'boleh', '会', '会的', '会来', '來', '来', '要', '好', '好的', '好啊', '可以', '到时见'];
BEGIN
  SELECT y.* INTO x FROM lead_booking_reminders y JOIN lead_bookings k ON k.id = y.booking_id AND k.starts_at = y.starts_at AND k.shop = y.shop
   WHERE k.contact_id = p.contact_id AND y.state IN ('sending', 'sent') AND y.at > now() - interval '8 days' AND y.at < p.created_at
     AND CASE WHEN y.kind = 'missed' THEN k.state = 'no_show' AND NOT EXISTS (SELECT 1 FROM lead_bookings n WHERE n.contact_id = k.contact_id AND n.starts_at > k.starts_at AND n.state <> 'cancelled')
              ELSE k.state IN ('booked', 'moved', 'confirmed') AND k.starts_at + make_interval(mins => k.minutes) > now() END
   ORDER BY y.at DESC LIMIT 1;
  v_answer := CASE
    WHEN v IN ('改时间', '改時間', 'change time', 'another time', '改', '想改时间', '要改时间', 'change', 'reschedule') THEN 'change'
    WHEN x.kind = 'missed' THEN CASE WHEN v = ANY (v_yes) THEN 'change' WHEN v IN ('不用了', 'no thanks', 'no', 'no need', 'not now', 'tak', 'tak perlu', '不用', '不要', '不了', '算了', '不需要') THEN 'no' END
    WHEN v = ANY (v_yes) THEN 'coming' END;
  IF x.booking_id IS NULL OR v_answer IS NULL
     OR p.reply_to_mid <> coalesce((SELECT m.external_id FROM lead_messages m WHERE m.id = x.message_id), '')
     OR EXISTS (SELECT 1 FROM lead_messages m WHERE m.contact_id = p.contact_id AND m.direction = 'out' AND m.created_at > x.at AND m.created_at < p.created_at AND m.id IS DISTINCT FROM x.message_id
       AND m.body <> x.said AND NOT (m.sender = 'flow' AND m.by_name = 'Reminder') AND m.delivery <> 'failed' AND NOT lead_page_note(m.body)) THEN
    RETURN false;
  END IF;
  -- Said again: once is enough, but for another time asked anew after somebody had seen to the first.
  IF x.answer = v_answer AND (v_answer <> 'change' OR x.by_name = '') THEN RETURN true; END IF;
  SELECT * INTO b FROM lead_bookings WHERE id = x.booking_id FOR UPDATE;
  UPDATE lead_booking_reminders y SET answer = v_answer, answered_at = now(), by_name = '' WHERE y.booking_id = x.booking_id AND y.kind = x.kind AND y.starts_at = x.starts_at AND y.shop = x.shop;
  IF v_answer = 'coming' THEN PERFORM lead_booking_became(b.id, 'confirmed', 'Customer');
  ELSIF v_answer = 'change' THEN
    UPDATE lead_bookings SET state = CASE WHEN state = 'confirmed' THEN 'booked' ELSE state END, updated_at = now(), log = log || jsonb_build_object('at', now(), 'by', 'Customer', 'what', 'Asks for another time') WHERE id = b.id;
    -- No template and no AI goes on from here: a person does.
    UPDATE lead_contacts SET ai_on = false, ai_busy_at = NULL, flow_step = CASE WHEN flow_state = 'running' THEN NULL ELSE flow_step END, flow_state = CASE WHEN flow_state = 'running' THEN 'stopped' ELSE flow_state END WHERE id = p.contact_id;
    INSERT INTO lead_events (contact_id, what, actor_name) VALUES (p.contact_id, 'Asks for another time than ' || lead_when(b.starts_at) || ' · handed the customer to Customer Service', 'Flow');
  END IF;
  PERFORM lead_flow_say(p.contact_id, 'Reminder', lead_reminder_words(b, (lead_reminder_set(b)).answers #>> ARRAY[v_answer, CASE WHEN x.zh THEN 'zh' ELSE 'en' END], x.zh), NULL);
  -- It waits for somebody, whatever was said last.
  IF v_answer = 'change' THEN UPDATE lead_contacts SET last_dir = 'in' WHERE id = p.contact_id; END IF;
  RETURN true;
END $$;
SELECT pg_temp.swap_n('public.lead_flow_on_message()'::regprocedure, $q$public.lead_reminder_answered(c.id, NEW.body)$q$, $q$public.lead_reminder_answered(NEW)$q$);

-- A reminder, and our word back to its answer, answers nobody: whoever wrote is under Waiting until somebody has looked, on Instagram as on Messenger.
SELECT pg_temp.swap_n('public.lead_unread_json(public.lead_contacts)'::regprocedure, $q$FILTER (WHERE NOT (c.page_unread_at IS NOT NULL AND m.sender IN ('flow', 'campaign', 'ai'))$q$,
  $q$FILTER (WHERE NOT (c.page_unread_at IS NOT NULL AND m.sender IN ('flow', 'campaign', 'ai')) AND NOT (m.sender = 'flow' AND m.by_name = 'Reminder')$q$);

-- 会到 moves nothing of the lead's own: a Came set by hand, of a visit before, stays.
SELECT pg_temp.swap_n('public.lead_booking_became(uuid,text,text)'::regprocedure, $q$WHERE c.id = v_contact;$q$, $q$WHERE c.id = v_contact AND p_state <> 'confirmed';$q$);
SELECT pg_temp.swap_n('public.lead_booking_json(public.lead_bookings)'::regprocedure, $q$WHERE y.booking_id = b.id AND y.starts_at = b.starts_at)$q$, $q$WHERE y.booking_id = b.id AND y.starts_at = b.starts_at AND y.shop = b.shop)$q$);

-- ── 5. Lead View's doors ──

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

-- Done by hand: reminded, or the other time seen to. Of the time and the showroom whoever pressed had in front of them, and once: the screen may be old.
DROP FUNCTION IF EXISTS public.lead_reminded(uuid, text);
CREATE OR REPLACE FUNCTION public.lead_reminded(p_id uuid, p_kind text, p_start timestamptz, p_shop text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  b lead_bookings; x lead_booking_reminders; v_who text := coalesce(nullif(lead_actor_name(), ''), 'Customer Service');
BEGIN
  PERFORM public.lead_need(ARRAY['leads.edit'], 'Changing a visit needs Lead View · Edit.');
  PERFORM 1 FROM lead_contacts WHERE id = (SELECT k.contact_id FROM lead_bookings k WHERE k.id = p_id) FOR UPDATE;
  SELECT * INTO b FROM lead_bookings WHERE id = p_id FOR UPDATE;
  IF b.id IS NULL OR NOT lead_shop_mine(b.shop) THEN RAISE EXCEPTION 'That booking is gone.' USING ERRCODE = 'P0002'; END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('before', 'day', 'missed', 'change') THEN RAISE EXCEPTION 'No such reminder.' USING ERRCODE = '22023'; END IF;
  IF (b.starts_at, b.shop) IS DISTINCT FROM (p_start, p_shop) THEN RAISE EXCEPTION 'Moved since to %. Look again first.', lead_when(b.starts_at) USING ERRCODE = 'PT409'; END IF;
  IF p_kind = 'change' THEN
    UPDATE lead_booking_reminders y SET by_name = v_who WHERE y.booking_id = b.id AND y.starts_at = b.starts_at AND y.shop = b.shop AND y.answer = 'change' AND y.by_name = '';
  ELSE
    IF NOT (CASE WHEN p_kind = 'missed' THEN b.state = 'no_show' ELSE b.state IN ('booked', 'moved') END) THEN
      RAISE EXCEPTION 'No need now: %.', CASE b.state WHEN 'confirmed' THEN 'they will come' WHEN 'cancelled' THEN 'it was cancelled' WHEN 'came' THEN 'they came' WHEN 'no_show' THEN 'the day is over' ELSE 'the visit stands again' END USING ERRCODE = 'PT409';
    END IF;
    SELECT * INTO x FROM lead_booking_reminders y WHERE y.booking_id = b.id AND y.kind = p_kind AND y.starts_at = b.starts_at AND y.shop = b.shop;
    IF x.state IN ('sent', 'by_hand') THEN RAISE EXCEPTION 'Reminded already%.', CASE WHEN x.state = 'by_hand' THEN ', by ' || x.by_name ELSE '' END USING ERRCODE = 'PT409'; END IF;
    INSERT INTO lead_booking_reminders AS y (booking_id, kind, starts_at, shop, state, by_name) VALUES (b.id, p_kind, b.starts_at, b.shop, 'by_hand', v_who)
    ON CONFLICT (booking_id, kind, starts_at, shop) DO UPDATE SET state = 'by_hand', at = now(), by_name = excluded.by_name;
  END IF;
  RETURN lead_booking_json(b);
END $$;

REVOKE ALL ON FUNCTION public.lead_page_note(text), public.lead_open_then(public.lead_bookings), public.lead_reminder_answered(public.lead_messages) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.lead_reminded(uuid, text, timestamptz, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lead_reminded(uuid, text, timestamptz, text) TO authenticated;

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

COMMIT;

NOTIFY pgrst, 'reload schema';
