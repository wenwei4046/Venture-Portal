-- ═══ Lead View: a voice note in words (the user, 2 Jan 2027: "Lead View 的语音自动转成文字，用 ElevenLabs Scribe v3"; "照用 lead_media_words 这张表，kind
-- 是 voice，不要另外开表"; the plan and its one-row table of settings: "plan ok") ═══
-- Customer Service and the AI Agent could only play a voice note, or not know what was in it. Now ElevenLabs writes down what is said, the customer's
-- and our own; the app does that (src/lib/leads/voice/), the database keeps the queue, the words, what they cost and the limit.
--
--   lead_media_words       one row a message (each file is a message of its own, so each voice has its own row). Of a voice: `label` says how it stands
--                          (wait, busy, ok, unclear, empty, failed), `words` what was heard, a word not heard for sure between ⟦ and ⟧.
--   lead_voice_settings    one row: on or off, RM a day and a month, our own words, whether the older ones are wanted. No voice's words are in it.
--   lead_voice_queue       a voice that is stored joins the queue: by trigger, whichever way it came.
--   lead_voice_next        the next ones to listen to, the limit asked first. The app's server alone.
--   lead_voice_done        what was heard, what it cost, what is still to be deleted at ElevenLabs. The app's server alone.
--   lead_voice             Settings › Voice notes, as it stands (Manage)
--   lead_save_voice        … and changed (Manage)
--   lead_thread, lead_ai_context, lead_ai_earlier   hand the words over with the message. Production's bodies, one statement more each.
--
-- Nothing is fed to the phone finder or the customer's card: a number that was only heard is asked back.
-- Safe to run twice. PGlite: tests/member-sql/validate-lead-voice.mjs.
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

ALTER TABLE public.lead_media_words
  ADD COLUMN IF NOT EXISTS seconds numeric(9, 2),
  -- What ElevenLabs charged for it, every try together.
  ADD COLUMN IF NOT EXISTS usd numeric(10, 6) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tries smallint NOT NULL DEFAULT 0,
  -- ElevenLabs' id of it while it is still there. Empty once it is deleted, which is at once.
  ADD COLUMN IF NOT EXISTS remote_id text;
ALTER TABLE public.lead_media_words DROP CONSTRAINT IF EXISTS lead_media_words_voice_label;
ALTER TABLE public.lead_media_words ADD CONSTRAINT lead_media_words_voice_label
  CHECK (kind <> 'voice' OR label IN ('wait', 'busy', 'ok', 'unclear', 'empty', 'failed'));
COMMENT ON TABLE public.lead_media_words IS 'What a message''s photo shows, and what its voice note says (2027-01-02, 2027-01-09). A voice note''s: `made_at` is when it was heard, or from when on it may be tried again. Words between ⟦ and ⟧ were not heard for sure.';
CREATE INDEX IF NOT EXISTS lead_media_words_voice_at ON public.lead_media_words (made_at) WHERE kind = 'voice';
CREATE INDEX IF NOT EXISTS lead_media_words_voice_due ON public.lead_media_words (made_at) WHERE kind = 'voice' AND label IN ('wait', 'busy');
CREATE INDEX IF NOT EXISTS lead_media_words_remote ON public.lead_media_words (made_at) WHERE remote_id IS NOT NULL;
-- Every voice there is, newest first: for the older ones and for the latest to be read over.
CREATE INDEX IF NOT EXISTS lead_messages_voices ON public.lead_messages (created_at)
  WHERE media_path IS NOT NULL AND (body LIKE '[Voice message]%' OR media_mime LIKE 'audio/%');
SELECT public.audit_register('lead_media_words', 'Lead View photos and voices in words', 'Member services', '{}', 'none',
  p_reason => 'A record already: one note a photo or a voice, made by the AI and never changed by anybody.');

CREATE TABLE IF NOT EXISTS public.lead_voice_settings (
  id           boolean PRIMARY KEY DEFAULT true CHECK (id),
  is_on        boolean NOT NULL DEFAULT true,
  day_rm       numeric(8, 2) NOT NULL DEFAULT 10 CHECK (day_rm BETWEEN 0 AND 1000),
  month_rm     numeric(8, 2) NOT NULL DEFAULT 50 CHECK (month_rm BETWEEN 0 AND 10000),
  rm_per_usd   numeric(6, 3) NOT NULL DEFAULT 4.5 CHECK (rm_per_usd BETWEEN 1 AND 20),
  -- What an hour comes to, for the limit before a voice is sent; what it came to is ElevenLabs' own figure.
  usd_per_hour numeric(6, 3) NOT NULL DEFAULT 0.25 CHECK (usd_per_hour > 0),
  own_words    text NOT NULL DEFAULT '' CHECK (length(own_words) <= 2000),
  -- A voice from then on is listened to by itself; one from before only once the older ones are asked for.
  started_at   timestamptz NOT NULL DEFAULT now(),
  older_on     boolean NOT NULL DEFAULT false,
  -- Why ElevenLabs takes none at the moment: key, credits, down. Empty: it does.
  trouble      text NOT NULL DEFAULT '' CHECK (trouble IN ('', 'key', 'credits', 'down')),
  updated_by_name text NOT NULL DEFAULT '',
  updated_at   timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.lead_voice_settings IS 'Lead View › Settings › Voice notes: one row. Limits, our own words, on or off. No customer''s words.';
INSERT INTO public.lead_voice_settings DEFAULT VALUES ON CONFLICT DO NOTHING;
ALTER TABLE public.lead_voice_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lead_voice_settings FROM PUBLIC, anon, authenticated;
-- What a person changes; `trouble` is the machine's.
SELECT public.audit_register('lead_voice_settings', 'Lead View voice notes', 'Member services', '{leads}', 'people', p_keys => '{id}', p_ignore => '{updated_at,trouble}');

-- ── 2. The queue ──

CREATE OR REPLACE FUNCTION public.lead_voice_queue()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
BEGIN
  INSERT INTO public.lead_media_words (message_id, kind, label)
  SELECT NEW.id, 'voice', 'wait' FROM public.lead_voice_settings s WHERE s.older_on OR NEW.created_at >= s.started_at
  ON CONFLICT (message_id) DO NOTHING;
  RETURN NULL;
EXCEPTION WHEN others THEN
  -- A message is never lost for its words.
  RAISE WARNING 'lead_voice_queue: %', SQLERRM;
  RETURN NULL;
END
$$;
CREATE OR REPLACE TRIGGER lead_messages_voice AFTER INSERT OR UPDATE OF media_path ON public.lead_messages FOR EACH ROW
  WHEN (NEW.media_path IS NOT NULL AND (NEW.body LIKE '[Voice message]%' OR NEW.media_mime LIKE 'audio/%'))
  EXECUTE FUNCTION public.lead_voice_queue();

-- What a voice may come to at most, US$: by its file's size, as the slowest recording there is would have it (12 kbit/s).
CREATE OR REPLACE FUNCTION public.lead_voice_most(p_path text, p_hour numeric)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
  SELECT coalesce((SELECT ceil((f.metadata ->> 'size')::numeric / 1500) FROM public.file_objects f WHERE f.bucket_id = 'lead-media' AND f.name = p_path), 1) / 3600 * p_hour
$$;

-- What voices cost since a moment, RM, those being listened to right now at their most.
CREATE OR REPLACE FUNCTION public.lead_voice_spent(p_since timestamptz, s public.lead_voice_settings)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
  SELECT (coalesce((SELECT sum(w.usd) FROM public.lead_media_words w WHERE w.kind = 'voice' AND w.made_at >= p_since), 0)
        + coalesce((SELECT sum(public.lead_voice_most(m.media_path, s.usd_per_hour)) FROM public.lead_media_words w JOIN public.lead_messages m ON m.id = w.message_id
                     WHERE w.kind = 'voice' AND w.label = 'busy'), 0)) * s.rm_per_usd
$$;

CREATE OR REPLACE FUNCTION public.lead_voice_next(p_max integer DEFAULT 4)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  s       public.lead_voice_settings;
  -- The office's day and month.
  v_day   timestamptz := date_trunc('day', now() AT TIME ZONE 'Asia/Kuala_Lumpur') AT TIME ZONE 'Asia/Kuala_Lumpur';
  v_month timestamptz := date_trunc('month', now() AT TIME ZONE 'Asia/Kuala_Lumpur') AT TIME ZONE 'Asia/Kuala_Lumpur';
  v_left  jsonb := coalesce((SELECT jsonb_agg(x.remote_id) FROM (SELECT w.remote_id FROM public.lead_media_words w WHERE w.remote_id IS NOT NULL ORDER BY w.made_at LIMIT 20) x), '[]'::jsonb);
  v_room  numeric;
  v_rows  jsonb;
BEGIN
  -- After most deliveries nothing waits: one look into a small index, and nothing is locked.
  IF NOT EXISTS (SELECT 1 FROM public.lead_media_words w WHERE w.kind = 'voice' AND w.label IN ('wait', 'busy') AND w.made_at <= now()) THEN
    RETURN jsonb_build_object('rows', '[]'::jsonb, 'left', v_left);
  END IF;
  -- One asks at a time: two deliveries in the same moment neither take one voice twice nor spend the same last ringgit.
  SELECT * INTO s FROM public.lead_voice_settings FOR UPDATE;
  -- Taken three times and never handed back: given up.
  UPDATE public.lead_media_words SET label = 'failed' WHERE kind = 'voice' AND label = 'busy' AND tries >= 3 AND made_at < now() - interval '5 minutes';
  IF NOT coalesce(s.is_on, false) THEN
    RETURN jsonb_build_object('rows', '[]'::jsonb, 'left', v_left);
  END IF;
  v_room := least(s.day_rm - public.lead_voice_spent(v_day, s), s.month_rm - public.lead_voice_spent(v_month, s));
  WITH due AS (
    SELECT w.message_id, m.created_at, m.media_path, m.media_mime, c.brand_id, public.lead_voice_most(m.media_path, s.usd_per_hour) * s.rm_per_usd AS rm
      FROM public.lead_media_words w JOIN public.lead_messages m ON m.id = w.message_id JOIN public.lead_contacts c ON c.id = m.contact_id
     WHERE w.kind = 'voice' AND w.label IN ('wait', 'busy') AND w.tries < 3 AND w.remote_id IS NULL
       AND w.made_at <= CASE w.label WHEN 'busy' THEN now() - interval '5 minutes' ELSE now() END
     -- The newest first, so that whoever writes today never waits behind last year's.
     ORDER BY m.created_at DESC, m.id DESC LIMIT greatest(1, least(coalesce(p_max, 4), 8))
  ), priced AS (
    SELECT d.*, sum(d.rm) OVER (ORDER BY d.created_at DESC, d.message_id DESC) AS upto FROM due d
  ), took AS (
    UPDATE public.lead_media_words w SET label = 'busy', tries = w.tries + 1, made_at = now()
      FROM priced p WHERE w.message_id = p.message_id AND p.upto <= v_room
    RETURNING p.message_id, p.created_at, p.media_path, p.media_mime, p.brand_id
  )
  SELECT jsonb_agg(jsonb_build_object('id', t.message_id, 'path', t.media_path, 'mime', t.media_mime, 'brandId', t.brand_id) ORDER BY t.created_at DESC, t.message_id DESC) INTO v_rows FROM took t;
  RETURN jsonb_build_object('rows', coalesce(v_rows, '[]'::jsonb), 'left', v_left, 'own', s.own_words,
    'places', coalesce((SELECT jsonb_agg(o.name ORDER BY o.name) FROM public.lead_outlets o WHERE o.deleted_at IS NULL), '[]'::jsonb));
END
$$;
COMMENT ON FUNCTION public.lead_voice_next(integer) IS 'The next voices to listen to, newest first, each handed out once; none past the day''s or the month''s limit. `left`: what ElevenLabs still has to delete.';

-- p_rows: [{id, label: ok | unclear | empty | failed | later, words, seconds, usd, by, remoteId}]. `later`: refused for a reason that is not the voice's.
CREATE OR REPLACE FUNCTION public.lead_voice_done(p_rows jsonb, p_gone text[] DEFAULT '{}', p_trouble text DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  v_n     integer;
  v_chats jsonb;
BEGIN
  UPDATE public.lead_media_words SET remote_id = NULL WHERE remote_id = ANY (coalesce(p_gone, '{}'));
  WITH r AS (
    SELECT (x.v ->> 'id')::bigint AS id, x.v ->> 'label' AS label, coalesce(x.v ->> 'words', '') AS words, (x.v ->> 'seconds')::numeric AS seconds,
           coalesce((x.v ->> 'usd')::numeric, 0) AS usd, left(coalesce(x.v ->> 'by', ''), 60) AS made_by, nullif(x.v ->> 'remoteId', '') AS remote_id
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_rows) = 'array' THEN p_rows ELSE '[]'::jsonb END) x(v)
  ), kept AS (
    UPDATE public.lead_media_words w SET
        label = CASE WHEN r.label = 'later' OR (r.label = 'failed' AND w.tries < 3) THEN 'wait' ELSE r.label END,
        tries = CASE WHEN r.label = 'later' THEN w.tries - 1 ELSE w.tries END,
        -- Again after five minutes, then after three hours, then given up.
        made_at = now() + CASE WHEN r.label = 'later' OR (r.label = 'failed' AND w.tries = 1) THEN interval '5 minutes' WHEN r.label = 'failed' AND w.tries = 2 THEN interval '3 hours' ELSE interval '0' END,
        words = r.words, seconds = coalesce(r.seconds, w.seconds), usd = w.usd + r.usd, made_by = r.made_by, remote_id = r.remote_id
      FROM r WHERE w.message_id = r.id AND w.kind = 'voice' AND w.label = 'busy'
    RETURNING w.message_id, w.label
  )
  SELECT count(*), jsonb_agg(DISTINCT m.contact_id) FILTER (WHERE k.label <> 'wait' AND m.created_at > now() - interval '1 day')
    INTO v_n, v_chats FROM kept k JOIN public.lead_messages m ON m.id = k.message_id;
  IF p_trouble IS NOT NULL THEN
    UPDATE public.lead_voice_settings SET trouble = p_trouble WHERE trouble IS DISTINCT FROM p_trouble;
  END IF;
  -- The screens that have one of these chats open read it again: told which chat, never what was said. An older voice's tells nobody.
  IF v_chats IS NOT NULL THEN
    BEGIN
      PERFORM realtime.send(jsonb_build_object('chats', v_chats), 'words', 'leads:inbox', true);
    EXCEPTION WHEN others THEN
      RAISE WARNING 'lead_voice_done: %', SQLERRM;
    END;
  END IF;
  RETURN v_n;
END
$$;
COMMENT ON FUNCTION public.lead_voice_done(jsonb, text[], text) IS 'What the voices taken by lead_voice_next say. One that failed is tried again twice; p_gone: those ElevenLabs has deleted since.';

-- ── 3. Settings › Voice notes ──

CREATE OR REPLACE FUNCTION public.lead_voice()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  s public.lead_voice_settings;
  -- Somebody who handles some brands alone reads those (lead_thread); whoever has Manage has every outlet.
  v_brands uuid[] := public.lead_my_brands();
BEGIN
  PERFORM public.lead_need(ARRAY['leads.manage'], 'Voice notes need Lead View · Manage.');
  SELECT * INTO s FROM public.lead_voice_settings;
  RETURN jsonb_build_object(
    'on', s.is_on, 'dayRm', s.day_rm, 'monthRm', s.month_rm, 'rmPerUsd', s.rm_per_usd, 'ownWords', s.own_words, 'olderOn', s.older_on, 'trouble', s.trouble,
    'spentDay', round(public.lead_voice_spent(date_trunc('day', now() AT TIME ZONE 'Asia/Kuala_Lumpur') AT TIME ZONE 'Asia/Kuala_Lumpur', s), 2),
    'spentMonth', round(public.lead_voice_spent(date_trunc('month', now() AT TIME ZONE 'Asia/Kuala_Lumpur') AT TIME ZONE 'Asia/Kuala_Lumpur', s), 2),
    'waiting', (SELECT count(*) FROM public.lead_media_words w WHERE w.kind = 'voice' AND w.label IN ('wait', 'busy')),
    'undeleted', (SELECT count(*) FROM public.lead_media_words w WHERE w.remote_id IS NOT NULL),
    'older', (SELECT count(*) FROM public.lead_messages m WHERE m.media_path IS NOT NULL AND (m.body LIKE '[Voice message]%' OR m.media_mime LIKE 'audio/%')
                AND NOT EXISTS (SELECT 1 FROM public.lead_media_words w WHERE w.message_id = m.id)),
    -- The latest of each side, a few a chat, to be listened to and read over: 20 of the customers', 10 of ours.
    'latest', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', l.id, 'contactId', l.contact_id, 'name', l.name, 'brand', l.brand, 'out', l.direction = 'out', 'at', l.created_at,
               'path', l.media_path, 'label', l.label, 'words', l.words, 'seconds', l.seconds) ORDER BY l.created_at DESC, l.id DESC)
        FROM (
          SELECT n.*, row_number() OVER (PARTITION BY n.direction ORDER BY n.created_at DESC, n.id DESC) AS of_side FROM (
            SELECT m.id, m.contact_id, m.direction, m.created_at, m.media_path, c.name, b.name AS brand, w.label, w.words, w.seconds,
                   row_number() OVER (PARTITION BY m.contact_id, m.direction ORDER BY m.created_at DESC, m.id DESC) AS of_chat
              FROM public.lead_media_words w JOIN public.lead_messages m ON m.id = w.message_id JOIN public.lead_contacts c ON c.id = m.contact_id JOIN public.lead_brands b ON b.id = c.brand_id
             WHERE w.kind = 'voice' AND w.label IN ('ok', 'unclear', 'empty', 'failed')
               AND (v_brands IS NULL OR c.brand_id = ANY (v_brands))) n
           WHERE n.of_chat <= CASE n.direction WHEN 'in' THEN 3 ELSE 2 END) l
       WHERE l.of_side <= CASE l.direction WHEN 'in' THEN 20 ELSE 10 END), '[]'::jsonb));
END
$$;
COMMENT ON FUNCTION public.lead_voice() IS 'Settings › Voice notes: the limits and what was spent, what waits, and the latest voices with their words.';

-- p_change: only what changed: {on, dayRm, monthRm, rmPerUsd, ownWords} — and {older: true}, which asks for every voice there is.
CREATE OR REPLACE FUNCTION public.lead_save_voice(p_change jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
BEGIN
  PERFORM public.lead_need(ARRAY['leads.manage'], 'Voice notes need Lead View · Manage.');
  PERFORM public.tab_write_guard(ARRAY['/leads/settings'], ARRAY['leads.manage']);
  IF jsonb_typeof(p_change) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Nothing to change.' USING ERRCODE = '22023';
  END IF;
  IF NOT coalesce((p_change ->> 'dayRm')::numeric, 0) BETWEEN 0 AND 1000 OR NOT coalesce((p_change ->> 'monthRm')::numeric, 0) BETWEEN 0 AND 10000 THEN
    RAISE EXCEPTION 'A limit of RM 1,000 a day and RM 10,000 a month at most.' USING ERRCODE = '22023';
  END IF;
  IF NOT coalesce((p_change ->> 'rmPerUsd')::numeric, 1) BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'A US dollar is RM 1 to RM 20.' USING ERRCODE = '22023';
  END IF;
  IF length(coalesce(p_change ->> 'ownWords', '')) > 2000 THEN
    RAISE EXCEPTION 'Our own words, 2,000 letters at most.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.lead_voice_settings SET
    is_on = coalesce((p_change ->> 'on')::boolean, is_on), day_rm = coalesce((p_change ->> 'dayRm')::numeric, day_rm), month_rm = coalesce((p_change ->> 'monthRm')::numeric, month_rm),
    rm_per_usd = coalesce((p_change ->> 'rmPerUsd')::numeric, rm_per_usd), own_words = coalesce(btrim(p_change ->> 'ownWords'), own_words),
    older_on = older_on OR coalesce((p_change ->> 'older')::boolean, false), updated_by_name = left(public.lead_actor_name(), 80), updated_at = now()
   WHERE id;
  IF coalesce((p_change ->> 'older')::boolean, false) THEN
    INSERT INTO public.lead_media_words (message_id, kind, label)
    SELECT m.id, 'voice', 'wait' FROM public.lead_messages m WHERE m.media_path IS NOT NULL AND (m.body LIKE '[Voice message]%' OR m.media_mime LIKE 'audio/%')
    ON CONFLICT (message_id) DO NOTHING;
  END IF;
  RETURN public.lead_voice();
END
$$;
COMMENT ON FUNCTION public.lead_save_voice(jsonb) IS 'Settings › Voice notes, saved: what changed alone. {older: true} queues every voice that has no words yet.';

-- ── 4. The words go with the message ──

-- An opened chat.
SELECT pg_temp.swap_n('public.lead_thread(uuid)'::regprocedure,
  $q$'mediaPending', (m.media_id IS NOT NULL AND m.media_path IS NULL))$q$,
  $q$'mediaPending', (m.media_id IS NOT NULL AND m.media_path IS NULL),
        'voice', CASE WHEN m.media_path IS NOT NULL THEN (SELECT jsonb_build_object('label', w.label, 'words', w.words) FROM public.lead_media_words w WHERE w.message_id = m.id AND w.kind = 'voice') END)$q$);
-- What the AI reads of a chat, and of the same customer's earlier ones.
SELECT pg_temp.swap_n('public.lead_ai_context(uuid)'::regprocedure,
  $q$'body', m.body, 'at', m.created_at) ORDER BY m.id)$q$,
  $q$'body', m.body, 'at', m.created_at,
        'voice', CASE WHEN m.media_path IS NOT NULL THEN (SELECT jsonb_build_object('label', w.label, 'words', w.words) FROM public.lead_media_words w WHERE w.message_id = m.id AND w.kind = 'voice') END) ORDER BY m.id)$q$);
SELECT pg_temp.swap_n('public.lead_ai_earlier(uuid)'::regprocedure,
  $q$'body', left(m.body, 500)) ORDER BY m.created_at)$q$,
  $q$'body', left(m.body, 500),
               'voice', CASE WHEN m.media_path IS NOT NULL THEN (SELECT jsonb_build_object('label', w.label, 'words', left(w.words, 500)) FROM public.lead_media_words w WHERE w.message_id = m.id AND w.kind = 'voice') END) ORDER BY m.created_at)$q$);

-- ── 5. Who may call what ──

REVOKE ALL ON FUNCTION public.lead_voice_queue() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.lead_voice_most(text, numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.lead_voice_spent(timestamptz, public.lead_voice_settings) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.lead_voice_next(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.lead_voice_done(jsonb, text[], text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.lead_voice() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.lead_save_voice(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lead_voice_next(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.lead_voice_done(jsonb, text[], text) TO service_role;
GRANT EXECUTE ON FUNCTION public.lead_voice() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.lead_save_voice(jsonb) TO authenticated, service_role;

-- ── 6. The first ones, to be read over before the older are asked for ("上线后先转最近 20 段给我看，没问题才转旧的"; three a customer at most; and ten of ours) ──

INSERT INTO public.lead_media_words (message_id, kind, label)
SELECT y.id, 'voice', 'wait' FROM (
  SELECT x.id, x.direction, row_number() OVER (PARTITION BY x.direction ORDER BY x.created_at DESC, x.id DESC) AS of_side FROM (
    SELECT m.id, m.direction, m.created_at, row_number() OVER (PARTITION BY m.contact_id, m.direction ORDER BY m.created_at DESC, m.id DESC) AS of_chat
      FROM public.lead_messages m WHERE m.media_path IS NOT NULL AND (m.body LIKE '[Voice message]%' OR m.media_mime LIKE 'audio/%')) x
   WHERE x.of_chat <= CASE x.direction WHEN 'in' THEN 3 ELSE 2 END) y
 WHERE y.of_side <= CASE y.direction WHEN 'in' THEN 20 ELSE 10 END
ON CONFLICT (message_id) DO NOTHING;

COMMIT;

NOTIFY pgrst, 'reload schema';
