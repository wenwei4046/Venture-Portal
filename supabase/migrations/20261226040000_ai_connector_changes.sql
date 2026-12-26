-- What a person's AI may CHANGE (2026-12-26; the owner, with the Houzs ERP's AI permissions — Off / Normal / + High-risk a
-- module — "i want the ui for ai permission is something like", then "画面 + AI 可以改资料"). Until now it only read.
--
-- A page is Off, Read, Normal or + High-risk for one person's AI. Off and Read stay what they were (`off`); the two that
-- change something are ai_connector_access.changes (tab → 'normal' | 'high'), and count only while the main switch is on.
--
-- NOTHING IS CHANGED BY ASKING. An AI app's key files a change, which waits. A normal one is taken by the same key once the
-- person said yes in the chat, within 15 minutes, or by the person on the portal; a high-risk one by THE PERSON ALONE,
-- signed in to the portal, within three days — an AI app's key is refused here, whatever the server says. What then runs is
-- the page's own action under the person's session: every permission, row policy and audit line is theirs.
--
--   ai_connector_main()/(on)              the main switch, off until the Principal turns it          (Settings · View / Edit)
--   ai_connector_level(user, {tab: …})    only the pages that moved                                  (Settings · Edit)
--   ai_connector_mine() / _people()       + the levels; _mine() whether the main switch is on
--   ai_connector_change_file(…)           an AI app's key only: a change waits, thirty at a time
--   ai_connector_change_read(id), ai_connector_changes_mine()     one's own
--   ai_connector_change_take(id)          once: waiting → running; thirty a day a person (the office's day)
--   ai_connector_change_end(id, ok, said), ai_connector_change_drop(id)
--   ai_connector_activity(…)              + where the change a question filed stands
--   ai_connector_may_set()                this connector's own settings are set at a browser, never by an AI app's key
-- The table: RLS on, no policy and no client grants — every read and write is one of these.

ALTER TABLE public.ai_connector_access ADD COLUMN IF NOT EXISTS changes jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.ai_connector_switch ADD COLUMN IF NOT EXISTS changes_on boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.ai_connector_changes (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  client_id  text NOT NULL,
  -- The question that filed it (access_log).
  asked_id   uuid,
  tool       text NOT NULL,
  tab        text NOT NULL,
  risk       text NOT NULL CHECK (risk IN ('normal', 'high')),
  -- What runs, its names settled to records; and what the person was shown.
  settled    jsonb NOT NULL,
  card       jsonb NOT NULL,
  status     text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'running', 'done', 'failed', 'dropped')),
  said       text,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  decided_at timestamptz,
  -- Taken by the AI app after a yes in the chat; false: by the person, on the portal.
  by_app     boolean
);
CREATE INDEX IF NOT EXISTS ai_connector_changes_theirs ON public.ai_connector_changes (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ai_connector_changes_asked ON public.ai_connector_changes (asked_id);
ALTER TABLE public.ai_connector_changes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_connector_changes FROM anon, authenticated;
SELECT public.audit_register('ai_connector_changes', 'AI changes', 'Settings', '{}', 'none',
  p_reason => 'A log itself: what an AI asked to change and how it came out. What it changed is audited on its own table.');

-- The app a key was given to; none on a browser session's.
CREATE OR REPLACE FUNCTION public.ai_connector_client()
RETURNS text LANGUAGE sql STABLE SET search_path TO 'public'
AS $fn$ SELECT nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'client_id' $fn$;

-- May the caller set what AIs may do? Never an AI app's key, the Principal's own included: it would open itself.
CREATE OR REPLACE FUNCTION public.ai_connector_may_set()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
BEGIN
  RETURN public.ai_connector_client() IS NULL AND coalesce(public.has_any_action(ARRAY['settings.manage']), false);
END
$fn$;

-- May the caller's AI change something of this kind on this page, now? No row: nobody gave it a level.
CREATE OR REPLACE FUNCTION public.ai_connector_may_change(p_tab text, p_risk text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  v_row public.ai_connector_access%ROWTYPE;
BEGIN
  IF (SELECT w.changes_on FROM public.ai_connector_switch w) IS DISTINCT FROM true
     OR NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.is_active) THEN
    RETURN false;
  END IF;
  SELECT * INTO v_row FROM public.ai_connector_access a WHERE a.user_id = auth.uid();
  RETURN coalesce(v_row.allowed AND p_tab <> ALL (v_row.off)
    AND (v_row.changes ->> p_tab = 'high' OR (v_row.changes ->> p_tab = 'normal' AND p_risk = 'normal')), false);
END
$fn$;

CREATE OR REPLACE FUNCTION public.ai_connector_change_file(p_tool text, p_tab text, p_risk text, p_settled jsonb, p_card jsonb, p_asked uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  v_client text := public.ai_connector_client();
  v_row    public.ai_connector_changes%ROWTYPE;
BEGIN
  IF v_client IS NULL OR p_risk IS NULL OR p_risk NOT IN ('normal', 'high') OR public.ai_connector_may_change(p_tab, p_risk) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'That change is not open to this AI. The Principal opens it on AI Connector.' USING ERRCODE = '42501';
  END IF;
  IF p_tool IS NULL OR p_tool !~ '^[a-z][a-z0-9_]{2,59}$' OR jsonb_typeof(p_settled) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_card -> 'title') IS DISTINCT FROM 'string' OR jsonb_typeof(p_card -> 'lines') IS DISTINCT FROM 'array'
     OR length(p_settled::text) > 60000 OR length(p_card::text) > 60000 THEN
    RAISE EXCEPTION 'That change cannot be filed.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.ai_connector_switch w WHERE p_tool = ANY (w.tools_off)) THEN
    RAISE EXCEPTION 'The Principal turned that off.' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('ai_connector_change:' || auth.uid()::text, 0));
  IF (SELECT count(*) FROM public.ai_connector_changes c WHERE c.user_id = auth.uid() AND c.status = 'waiting' AND c.expires_at > now()) >= 30 THEN
    RAISE EXCEPTION 'Thirty changes are waiting already. Decide some first.' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.ai_connector_changes (user_id, client_id, asked_id, tool, tab, risk, settled, card, expires_at)
  VALUES (auth.uid(), v_client, (SELECT g.id FROM public.access_log g WHERE g.id = p_asked AND g.user_id = auth.uid() AND g.resource_type = 'ai_connector'),
          p_tool, p_tab, p_risk, p_settled, p_card, now() + CASE p_risk WHEN 'high' THEN interval '3 days' ELSE interval '15 minutes' END)
  RETURNING * INTO v_row;
  RETURN jsonb_build_object('id', v_row.id, 'expires_at', v_row.expires_at);
END
$fn$;

-- One change as its person reads it. One that never said how it came out may have gone through: 'unsure'.
CREATE OR REPLACE FUNCTION public.ai_connector_change_row(c public.ai_connector_changes)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public'
AS $fn$
  SELECT jsonb_build_object('id', c.id, 'tool', c.tool, 'tab', c.tab, 'risk', c.risk, 'settled', c.settled, 'card', c.card,
    'status', CASE WHEN c.status = 'waiting' AND c.expires_at <= now() THEN 'expired'
                   WHEN c.status = 'running' AND c.decided_at < now() - interval '10 minutes' THEN 'unsure' ELSE c.status END,
    'said', c.said, 'created_at', c.created_at, 'expires_at', c.expires_at, 'decided_at', c.decided_at)
$fn$;

CREATE OR REPLACE FUNCTION public.ai_connector_change_read(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  v_row public.ai_connector_changes%ROWTYPE;
BEGIN
  SELECT * INTO v_row FROM public.ai_connector_changes c WHERE c.id = p_id AND c.user_id = auth.uid();
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN public.ai_connector_change_row(v_row);
END
$fn$;

-- What waits for one's own yes, then the last twenty others.
CREATE OR REPLACE FUNCTION public.ai_connector_changes_mine()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
BEGIN
  RETURN jsonb_build_object(
    'waiting', coalesce((SELECT jsonb_agg(public.ai_connector_change_row(c) ORDER BY c.created_at DESC) FROM public.ai_connector_changes c
                          WHERE c.user_id = auth.uid() AND c.status = 'waiting' AND c.expires_at > now()), '[]'::jsonb),
    'decided', coalesce((SELECT jsonb_agg(public.ai_connector_change_row(c) ORDER BY c.created_at DESC) FROM (
                          SELECT * FROM public.ai_connector_changes x WHERE x.user_id = auth.uid() AND (x.status <> 'waiting' OR x.expires_at <= now())
                           ORDER BY x.created_at DESC LIMIT 20) c), '[]'::jsonb));
END
$fn$;

CREATE OR REPLACE FUNCTION public.ai_connector_change_take(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  v_app   boolean := public.ai_connector_client() IS NOT NULL;
  v_row   public.ai_connector_changes%ROWTYPE;
  v_today timestamptz := ((now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur';
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('ai_connector_change:' || auth.uid()::text, 0));
  SELECT * INTO v_row FROM public.ai_connector_changes c WHERE c.id = p_id AND c.user_id = auth.uid() FOR UPDATE;
  IF NOT FOUND OR v_row.status <> 'waiting' OR v_row.expires_at <= now() THEN
    RAISE EXCEPTION 'That change is not waiting any more.' USING ERRCODE = 'P0002';
  END IF;
  -- The person's own press, never an AI app's word for it.
  IF v_row.risk = 'high' AND v_app THEN
    RAISE EXCEPTION 'This one the person approves themselves, on the portal.' USING ERRCODE = '42501';
  END IF;
  IF public.ai_connector_may_change(v_row.tab, v_row.risk) IS DISTINCT FROM true
     OR EXISTS (SELECT 1 FROM public.ai_connector_switch w WHERE v_row.tool = ANY (w.tools_off)) THEN
    RAISE EXCEPTION 'That change is not open to this AI any more.' USING ERRCODE = '42501';
  END IF;
  IF (SELECT count(*) FROM public.ai_connector_changes c WHERE c.user_id = auth.uid() AND c.status IN ('running', 'done') AND c.decided_at >= v_today) >= 30 THEN
    RAISE EXCEPTION 'Thirty changes today already: the rest are for the portal itself, or tomorrow.' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.ai_connector_changes c SET status = 'running', decided_at = now(), by_app = v_app WHERE c.id = p_id RETURNING * INTO v_row;
  RETURN public.ai_connector_change_row(v_row);
END
$fn$;

CREATE OR REPLACE FUNCTION public.ai_connector_change_end(p_id uuid, p_ok boolean, p_said text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
BEGIN
  -- Whoever took it says how it came out: an AI app says nothing of what the person did themselves.
  UPDATE public.ai_connector_changes c SET status = CASE WHEN p_ok IS TRUE THEN 'done' ELSE 'failed' END, said = left(p_said, 500)
   WHERE c.id = p_id AND c.user_id = auth.uid() AND c.status = 'running' AND c.by_app = (public.ai_connector_client() IS NOT NULL);
END
$fn$;

CREATE OR REPLACE FUNCTION public.ai_connector_change_drop(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
BEGIN
  UPDATE public.ai_connector_changes c SET status = 'dropped', decided_at = now(), by_app = public.ai_connector_client() IS NOT NULL
   WHERE c.id = p_id AND c.user_id = auth.uid() AND c.status = 'waiting';
END
$fn$;

-- ── The Principal's page ──

CREATE OR REPLACE FUNCTION public.ai_connector_main(p_on boolean DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
BEGIN
  IF (CASE WHEN p_on IS NULL THEN public.has_any_action(ARRAY['settings.view']) ELSE public.ai_connector_may_set() END) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Not open to your account' USING ERRCODE = '42501';
  END IF;
  IF p_on IS NOT NULL THEN
    UPDATE public.ai_connector_switch w SET changes_on = p_on, updated_by = auth.uid(), updated_at = now() WHERE w.one;
  END IF;
  RETURN (SELECT w.changes_on FROM public.ai_connector_switch w);
END
$fn$;

CREATE OR REPLACE FUNCTION public.ai_connector_level(p_user uuid, p_levels jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  v_moved   text[];
  v_off     text[];
  v_changes jsonb;
BEGIN
  IF public.ai_connector_may_set() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Not open to your account' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_user AND u.is_active) THEN
    RAISE EXCEPTION 'That account is gone or switched off' USING ERRCODE = 'P0002';
  END IF;
  IF p_levels IS NULL OR jsonb_typeof(p_levels) <> 'object' OR (SELECT count(*) FROM jsonb_each(p_levels)) NOT BETWEEN 1 AND 300
     OR EXISTS (SELECT 1 FROM jsonb_each_text(p_levels) e WHERE e.key !~ '^[a-z]+\.[a-z0-9_]+$' OR e.value IS NULL OR e.value NOT IN ('off', 'read', 'normal', 'high')) THEN
    RAISE EXCEPTION 'Reload the page and try again.' USING ERRCODE = '22023';
  END IF;
  SELECT array_agg(e.key), coalesce(array_agg(e.key) FILTER (WHERE e.value = 'off'), '{}'),
         coalesce(jsonb_object_agg(e.key, e.value) FILTER (WHERE e.value IN ('normal', 'high')), '{}'::jsonb)
    INTO v_moved, v_off, v_changes FROM jsonb_each_text(p_levels) e;
  -- Somebody nobody decided about yet keeps whether they are let in.
  INSERT INTO public.ai_connector_access AS a (user_id, allowed, off, changes, updated_by, updated_at)
  VALUES (p_user, public.ai_connector_default(p_user), v_off, v_changes, auth.uid(), now())
  ON CONFLICT (user_id) DO UPDATE
     SET off = ARRAY(SELECT DISTINCT x FROM (SELECT y FROM unnest(a.off) y WHERE y <> ALL (v_moved) UNION SELECT unnest(v_off)) z(x) ORDER BY x),
         changes = (a.changes - v_moved) || v_changes,
         updated_by = auth.uid(), updated_at = now();
END
$fn$;

-- Production's bodies (20261226020000, 20261225200000, 20261224200000), one swap each: the levels, where a filed change stands,
-- and the settings set at a browser alone.
DO $do$
DECLARE
  r record; v_def text;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('public.ai_connector_mine()',
     $o$'off', '[]'::jsonb, 'whole', '[]'::jsonb);$o$,
     $n$'off', '[]'::jsonb, 'changes', '{}'::jsonb, 'changes_on', false, 'whole', '[]'::jsonb);$n$),
    ('public.ai_connector_mine()',
     $o$'off', to_jsonb(coalesce(v_row.off, '{}'::text[])),$o$,
     $n$'off', to_jsonb(coalesce(v_row.off, '{}'::text[])),
    'changes', coalesce(v_row.changes, '{}'::jsonb),
    'changes_on', coalesce((SELECT w.changes_on FROM public.ai_connector_switch w), false),$n$),
    ('public.ai_connector_people()',
     $o$'off', to_jsonb(coalesce(a.off, '{}'::text[])),$o$,
     $n$'off', to_jsonb(coalesce(a.off, '{}'::text[])), 'changes', coalesce(a.changes, '{}'::jsonb),$n$),
    ('public.ai_connector_activity(uuid, text, text, text, date, date, timestamptz, uuid, integer)',
     $o$'ms', (k.metadata ->> 'ms')::integer, 'note', k.metadata ->> 'note')$o$,
     $n$'ms', (k.metadata ->> 'ms')::integer, 'note', k.metadata ->> 'note',
                 'change', (SELECT public.ai_connector_change_row(c) ->> 'status' FROM public.ai_connector_changes c WHERE c.asked_id = k.id LIMIT 1))$n$),
    ('public.ai_connector_set(uuid, boolean, text[], text[])',
     $o$IF public.has_any_action(ARRAY['settings.manage']) IS DISTINCT FROM true THEN$o$, $n$IF public.ai_connector_may_set() IS DISTINCT FROM true THEN$n$),
    ('public.ai_connector_tools(text[], text[])',
     $o$IF public.has_any_action(ARRAY['settings.manage']) IS DISTINCT FROM true THEN$o$, $n$IF public.ai_connector_may_set() IS DISTINCT FROM true THEN$n$),
    ('public.ai_connector_disconnect(uuid)',
     $o$IF public.has_any_action(ARRAY['settings.manage']) IS DISTINCT FROM true THEN$o$, $n$IF public.ai_connector_may_set() IS DISTINCT FROM true THEN$n$)
    ) AS s(fn, was, now_is)
  LOOP
    v_def := replace(pg_get_functiondef(r.fn::regprocedure), E'\r', '');
    CONTINUE WHEN strpos(v_def, r.now_is) > 0;
    IF length(v_def) - length(replace(v_def, r.was, '')) <> length(r.was) THEN
      RAISE EXCEPTION '% changed since this migration was written', r.fn;
    END IF;
    EXECUTE replace(v_def, r.was, r.now_is);
  END LOOP;
END
$do$;

REVOKE ALL ON FUNCTION public.ai_connector_client(), public.ai_connector_may_set(), public.ai_connector_may_change(text, text), public.ai_connector_change_row(public.ai_connector_changes) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ai_connector_client(), public.ai_connector_may_set(), public.ai_connector_may_change(text, text), public.ai_connector_change_row(public.ai_connector_changes) TO service_role;
REVOKE ALL ON FUNCTION public.ai_connector_change_file(text, text, text, jsonb, jsonb, uuid), public.ai_connector_change_read(uuid), public.ai_connector_changes_mine(),
  public.ai_connector_change_take(uuid), public.ai_connector_change_end(uuid, boolean, text), public.ai_connector_change_drop(uuid),
  public.ai_connector_main(boolean), public.ai_connector_level(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ai_connector_change_file(text, text, text, jsonb, jsonb, uuid), public.ai_connector_change_read(uuid), public.ai_connector_changes_mine(),
  public.ai_connector_change_take(uuid), public.ai_connector_change_end(uuid, boolean, text), public.ai_connector_change_drop(uuid),
  public.ai_connector_main(boolean), public.ai_connector_level(uuid, jsonb) TO authenticated;
