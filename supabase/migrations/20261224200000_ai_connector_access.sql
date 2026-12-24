-- The AI connector per person (2026-12-24; the owner: "我需要一个 AI Connector，能够调每个人接过来 MCP 后能看到东西的权限（比如能
-- read 哪一个 page 本身）… 我不要每个人接了之后可以乱读，所以要跟着他自己的 access，来定制化他自己的 MCP access … 我可以看到有
-- 一个 link，同时我能够按 block 去移除他们的 access"). The page: Principal's view › AI Connector (/ai-connector).
--
-- ai_connector_access — one row a person somebody decided about: allowed or blocked, and the tabs (lib/permission-tabs.ts)
-- their AI does not read. What is stored is only what was TAKEN OFF, so an AI follows its person's own access: a tab they
-- lose is lost to it at once, and it never reads one they do not open. No row: Ultimate full access is allowed (as since
-- the morning's 20261224090000), anybody else is not until the Principal allows them.
-- RLS on, no policy and no client grants: every read and write is one of the functions below.
--
--   ai_connector_mine()               the caller's: allowed, what is off, whether this key was disconnected
--   ai_connector_people()             everybody active, with their connections and last question   (Settings · View)
--   ai_connector_person(user)         what one person opens, answered AS them, for their window   (Settings · View)
--   ai_connector_set(user, allowed, close, open)    allow / block, tabs off / on again            (Settings · Edit)
--   ai_connector_disconnect(user)     every AI app of theirs signed out                           (Settings · Edit)
--
-- Blocking signs their AI apps out too. The endpoint asks ai_connector_mine() on every message, so both count at once.

CREATE TABLE IF NOT EXISTS public.ai_connector_access (
  user_id    uuid PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  allowed    boolean NOT NULL,
  off        text[] NOT NULL DEFAULT '{}',
  updated_by uuid REFERENCES public.users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.ai_connector_access ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_connector_access FROM anon, authenticated;
SELECT public.audit_register('ai_connector_access', 'AI Connector access', 'Settings', '{settings}', p_keys => '{user_id}');

-- The page's own question of a log of every page view.
CREATE INDEX IF NOT EXISTS access_log_ai_connector ON public.access_log (user_id, created_at DESC) WHERE resource_type = 'ai_connector';

CREATE OR REPLACE FUNCTION public.ai_connector_mine()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  v_uid     uuid := auth.uid();
  v_row     public.ai_connector_access%ROWTYPE;
  v_active  boolean;
  v_session text := nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'session_id';
  v_reach   jsonb;
  v_subs    integer;
BEGIN
  SELECT u.is_active INTO v_active FROM public.users u WHERE u.id = v_uid;
  IF v_active IS DISTINCT FROM true THEN
    RETURN jsonb_build_object('allowed', false, 'connected', false, 'off', '[]'::jsonb, 'whole', '[]'::jsonb);
  END IF;
  SELECT * INTO v_row FROM public.ai_connector_access a WHERE a.user_id = v_uid;
  v_reach := public.my_sub_department_reach();
  SELECT count(*) INTO v_subs FROM public.comm_sub_departments s WHERE s.is_active;
  RETURN jsonb_build_object(
    'allowed', coalesce(v_row.allowed, public.has_perm('view_switch'), false),
    -- A key outlives its session by up to an hour, and is checked without asking: this is what asks.
    'connected', v_session IS NULL OR EXISTS (SELECT 1 FROM auth.sessions x WHERE x.id::text = v_session),
    'off', to_jsonb(coalesce(v_row.off, '{}'::text[])),
    -- The Revenue areas they reach every sub-department of: the pages narrow the rest, the tables do not.
    'whole', (SELECT coalesce(jsonb_agg(e.key), '[]'::jsonb) FROM jsonb_each(coalesce(v_reach, '{}'::jsonb)) e
               WHERE jsonb_typeof(e.value) = 'array' AND jsonb_array_length(e.value) >= v_subs));
END
$fn$;

-- Somebody nobody decided about: Ultimate full access (view_switch) is let in, asked AS them. Only the two below call it.
CREATE OR REPLACE FUNCTION public.ai_connector_default(p_user uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  v_sub text := current_setting('request.jwt.claim.sub', true);
  v_out boolean;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', p_user::text, true);
  v_out := coalesce(public.has_perm('view_switch'), false);
  PERFORM set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  RETURN v_out;
EXCEPTION WHEN OTHERS THEN
  PERFORM set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  RAISE;
END
$fn$;

CREATE OR REPLACE FUNCTION public.ai_connector_people()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
BEGIN
  IF public.has_any_action(ARRAY['settings.view']) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Not open to your account' USING ERRCODE = '42501';
  END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
             'id', u.id, 'name', coalesce(s.employee_name, u.name), 'email', u.email,
             'title', t.name, 'department', d.name,
             'allowed', coalesce(a.allowed, public.ai_connector_default(u.id)),
             'decided', a.user_id IS NOT NULL,
             'off', to_jsonb(coalesce(a.off, '{}'::text[])),
             'apps', coalesce(c.apps, '[]'::jsonb),
             'last_asked', l.last_asked, 'asked_week', coalesce(l.asked_week, 0))
           ORDER BY coalesce(s.employee_name, u.name), u.id)
      FROM public.users u
      LEFT JOIN LATERAL (SELECT x.employee_name, x.title_id, x.department_id FROM public.hr_staff_costs x WHERE x.user_id = u.id LIMIT 1) s ON true
      LEFT JOIN public.titles t ON t.id = s.title_id
      LEFT JOIN public.departments d ON d.id = coalesce(s.department_id, u.department_id)
      LEFT JOIN public.ai_connector_access a ON a.user_id = u.id
      LEFT JOIN LATERAL (
        SELECT jsonb_agg(jsonb_build_object('name', coalesce(k.client_name, 'AI app'), 'since', g.granted_at) ORDER BY g.granted_at) AS apps
          FROM auth.oauth_consents g JOIN auth.oauth_clients k ON k.id = g.client_id
         WHERE g.user_id = u.id AND g.revoked_at IS NULL AND k.deleted_at IS NULL) c ON true
      LEFT JOIN LATERAL (
        SELECT max(g.created_at) AS last_asked, count(*) FILTER (WHERE g.created_at > now() - interval '7 days') AS asked_week
          FROM public.access_log g WHERE g.user_id = u.id AND g.resource_type = 'ai_connector') l ON true
     WHERE u.is_active), '[]'::jsonb);
END
$fn$;

-- What one person opens, as the database answers THEM (view_as_person's way, mig 20261011050000) — a Revenue member too.
CREATE OR REPLACE FUNCTION public.ai_connector_person(p_user uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  v_sub    text := current_setting('request.jwt.claim.sub', true);
  v_claims text := current_setting('request.jwt.claims', true);
  v_out    jsonb;
BEGIN
  IF public.has_any_action(ARRAY['settings.view']) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Not open to your account' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_user AND u.is_active) THEN
    RAISE EXCEPTION 'That account is gone or switched off' USING ERRCODE = 'P0002';
  END IF;
  BEGIN
    PERFORM set_config('request.jwt.claim.sub', p_user::text, true);
    PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
    v_out := public.ai_connector_mine() || jsonb_build_object(
      'permissions', to_jsonb(public.current_permissions()),
      'actions', public.current_actions(),
      'tabs', public.current_tabs());
    PERFORM set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
    PERFORM set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
    PERFORM set_config('request.jwt.claims', coalesce(v_claims, ''), true);
    RAISE;
  END;
  RETURN v_out;
END
$fn$;

CREATE OR REPLACE FUNCTION public.ai_connector_disconnect(p_user uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  v_n integer;
BEGIN
  IF public.has_any_action(ARRAY['settings.manage']) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Not open to your account' USING ERRCODE = '42501';
  END IF;
  UPDATE auth.oauth_consents SET revoked_at = now() WHERE user_id = p_user AND revoked_at IS NULL;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  DELETE FROM auth.oauth_authorizations WHERE user_id = p_user;
  -- The apps' sessions alone: the person stays signed in on their own phone and computer.
  DELETE FROM auth.sessions WHERE user_id = p_user AND oauth_client_id IS NOT NULL;
  RETURN v_n;
END
$fn$;

-- p_allowed NULL leaves it; p_close / p_open are only the tabs that moved, so two people saving do not undo each other.
CREATE OR REPLACE FUNCTION public.ai_connector_set(p_user uuid, p_allowed boolean DEFAULT NULL, p_close text[] DEFAULT '{}', p_open text[] DEFAULT '{}')
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  v_default boolean;
BEGIN
  IF public.has_any_action(ARRAY['settings.manage']) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Not open to your account' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_user AND u.is_active) THEN
    RAISE EXCEPTION 'That account is gone or switched off' USING ERRCODE = 'P0002';
  END IF;
  IF cardinality(coalesce(p_close, '{}')) > 300 OR EXISTS (SELECT 1 FROM unnest(p_close) x WHERE x IS NULL OR x !~ '^[a-z]+\.[a-z0-9_]+$') THEN
    RAISE EXCEPTION 'Reload the page and try again.' USING ERRCODE = '22023';
  END IF;
  -- Closing a page for somebody nobody decided about yet keeps what they had.
  v_default := coalesce(p_allowed, public.ai_connector_default(p_user));
  INSERT INTO public.ai_connector_access AS a (user_id, allowed, off, updated_by, updated_at)
  VALUES (p_user, v_default, ARRAY(SELECT DISTINCT x FROM unnest(p_close) x ORDER BY x), auth.uid(), now())
  ON CONFLICT (user_id) DO UPDATE
     SET allowed = coalesce(p_allowed, a.allowed),
         off = ARRAY(SELECT DISTINCT x FROM unnest(a.off || coalesce(p_close, '{}')) x WHERE x <> ALL (coalesce(p_open, '{}')) ORDER BY x),
         updated_by = auth.uid(), updated_at = now();
  IF p_allowed IS FALSE THEN
    PERFORM public.ai_connector_disconnect(p_user);
  END IF;
END
$fn$;

REVOKE ALL ON FUNCTION public.ai_connector_default(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ai_connector_default(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.ai_connector_mine(), public.ai_connector_people(), public.ai_connector_person(uuid),
  public.ai_connector_disconnect(uuid), public.ai_connector_set(uuid, boolean, text[], text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ai_connector_mine(), public.ai_connector_people(), public.ai_connector_person(uuid),
  public.ai_connector_disconnect(uuid), public.ai_connector_set(uuid, boolean, text[], text[]) TO authenticated;

-- The catalogue (names, never a row) answers whoever is allowed: its body as 20261224090000 wrote it, the gate alone changed.
DO $do$
DECLARE
  v_def text := pg_get_functiondef('public.ai_connector_catalogue()'::regprocedure);
  v_old text := $o$if public.has_perm('view_switch') is distinct from true then
    raise exception 'The AI connector is for Ultimate full access.' using errcode = '42501';$o$;
  v_new text := $n$if (public.ai_connector_mine()->>'allowed')::boolean is distinct from true then
    raise exception 'The AI connector is not open to this account.' using errcode = '42501';$n$;
BEGIN
  v_def := replace(v_def, E'\r', '');
  IF strpos(v_def, v_new) > 0 THEN RETURN; END IF;
  IF strpos(v_def, v_old) = 0 THEN RAISE EXCEPTION 'ai_connector_catalogue changed since this migration was written'; END IF;
  EXECUTE replace(v_def, v_old, v_new);
END
$do$;

-- The page opens with Settings' own box (PAGE_TABS): by name, never a reseed.
INSERT INTO public.permission_page_tabs (page, tab_id) VALUES ('/ai-connector', 'pri.settings') ON CONFLICT DO NOTHING;
