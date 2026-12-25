-- The AI connector's activity (2026-12-25; the owner: "我要能够知道是谁有 connected，同时他的 activity 是怎样，这个是在 AI
-- Connector 那边要 list 清楚的"). Every question an AI asks is one line of access_log, written before anything is read, as
-- since 20261224090000; now the line also says how it came out. Never the answer itself: only that it was answered, with
-- how many rows and how fast, that nothing was found, that it was not open to them (with the words the AI was told), or
-- that the portal failed.
--
--   ai_connector_asked(tool, subject, args)              an AI app's key only: the question written down, its id answered;
--                                                        PT429 (HTTP 429) while too many others are being answered
--   ai_connector_answered(id, outcome, rows, ms, note)   the same person: how that one came out, once, within 15 minutes
--   ai_connector_people()                                + the apps really signed in, each one's last question, today's,
--                                                        all-time's and the unanswered                 (Settings · View)
--   ai_connector_activity(…)                             the questions, newest first                   (Settings · View)
--   ai_connector_usage(from)                             how often each person asked each tool         (Settings · View)
--   ai_connector_person(user)                            + the sensitive fields and the sub-departments they reach,
--                                                        which some pages' own gates ask               (Settings · View)
--   ai_connector_persons()                               the same of everybody let in, at once: who has which tool

CREATE INDEX IF NOT EXISTS access_log_ai_connector_newest ON public.access_log (created_at DESC, id DESC) WHERE resource_type = 'ai_connector';

CREATE OR REPLACE FUNCTION public.ai_connector_asked(p_tool text, p_subject text, p_args text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  v_uid    uuid := auth.uid();
  v_client text := nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'client_id';
  v_user   public.users%ROWTYPE;
  v_id     uuid;
  v_mine   integer;
  v_all    integer;
BEGIN
  SELECT * INTO v_user FROM public.users u WHERE u.id = v_uid;
  -- The app is the key's own, never the caller's word: a browser session's key names none.
  IF v_client IS NULL OR v_user.is_active IS DISTINCT FROM true
     OR coalesce((SELECT a.allowed FROM public.ai_connector_access a WHERE a.user_id = v_uid), public.has_perm('view_switch'), false) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'The AI connector is not open to this account.' USING ERRCODE = '42501';
  END IF;
  -- One AI asks up to twenty things in the same moment, and this is a small machine the whole company works on: four of one
  -- person's are answered at a time, eight of everybody's; the rest wait their turn (lib/mcp/turns.ts). A question that
  -- never said how it came out counts for forty seconds.
  SELECT count(*) FILTER (WHERE g.user_id = v_uid), count(*) INTO v_mine, v_all
    FROM public.access_log g
   WHERE g.resource_type = 'ai_connector' AND g.created_at > now() - interval '40 seconds' AND NOT (g.metadata ? 'outcome');
  IF v_mine >= 4 OR v_all >= 8 THEN
    RAISE EXCEPTION 'Others are being answered.' USING ERRCODE = 'PT429';
  END IF;
  INSERT INTO public.access_log (user_id, user_email, user_role, resource_type, resource_id, action, metadata)
  VALUES (v_uid, v_user.email, v_user.role, 'ai_connector', left(coalesce(p_subject, ''), 300), left(p_tool, 60),
          jsonb_build_object('client_id', v_client, 'args', left(coalesce(p_args, '{}'), 1000)))
  RETURNING id INTO v_id;
  RETURN v_id;
END
$fn$;

CREATE OR REPLACE FUNCTION public.ai_connector_answered(p_id uuid, p_outcome text, p_rows integer DEFAULT NULL, p_ms integer DEFAULT NULL, p_note text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
BEGIN
  IF p_outcome IS NULL OR p_outcome NOT IN ('ok', 'empty', 'refused', 'failed') THEN
    RAISE EXCEPTION 'No such outcome' USING ERRCODE = '22023';
  END IF;
  UPDATE public.access_log g
     SET metadata = g.metadata || jsonb_strip_nulls(jsonb_build_object('outcome', p_outcome, 'rows', p_rows, 'ms', p_ms, 'note', left(p_note, 300)))
   WHERE g.id = p_id AND g.user_id = auth.uid() AND g.resource_type = 'ai_connector'
     AND NOT (g.metadata ? 'outcome') AND g.created_at > now() - interval '15 minutes';
END
$fn$;

-- Production's body (20261224200000), with the apps read off the sessions they hold — a consent whose app never came for
-- its key is no connection — and more said of the questions.
CREATE OR REPLACE FUNCTION public.ai_connector_people()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  v_today timestamptz := ((now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur';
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
             'first_asked', l.first_asked, 'last_asked', l.last_asked,
             'asked_today', coalesce(l.asked_today, 0), 'asked_week', coalesce(l.asked_week, 0), 'asked_total', coalesce(l.asked_total, 0),
             'unanswered_week', coalesce(l.unanswered_week, 0))
           ORDER BY coalesce(s.employee_name, u.name), u.id)
      FROM public.users u
      LEFT JOIN LATERAL (SELECT x.employee_name, x.title_id, x.department_id FROM public.hr_staff_costs x WHERE x.user_id = u.id LIMIT 1) s ON true
      LEFT JOIN public.titles t ON t.id = s.title_id
      LEFT JOIN public.departments d ON d.id = coalesce(s.department_id, u.department_id)
      LEFT JOIN public.ai_connector_access a ON a.user_id = u.id
      LEFT JOIN LATERAL (
        SELECT jsonb_agg(jsonb_build_object(
                 'name', coalesce(k.client_name, 'AI app'), 'since', x.created_at,
                 'last_asked', (SELECT max(g.created_at) FROM public.access_log g
                                 WHERE g.user_id = u.id AND g.resource_type = 'ai_connector' AND g.metadata ->> 'client_id' = k.id::text))
               ORDER BY x.created_at) AS apps
          FROM auth.sessions x JOIN auth.oauth_clients k ON k.id = x.oauth_client_id
         WHERE x.user_id = u.id AND k.deleted_at IS NULL) c ON true
      LEFT JOIN LATERAL (
        SELECT min(g.created_at) AS first_asked, max(g.created_at) AS last_asked, count(*) AS asked_total,
               count(*) FILTER (WHERE g.created_at >= v_today) AS asked_today,
               count(*) FILTER (WHERE g.created_at > now() - interval '7 days') AS asked_week,
               count(*) FILTER (WHERE g.created_at > now() - interval '7 days' AND g.metadata ->> 'outcome' IN ('empty', 'refused', 'failed')) AS unanswered_week
          FROM public.access_log g WHERE g.user_id = u.id AND g.resource_type = 'ai_connector') l ON true
     WHERE u.is_active), '[]'::jsonb);
END
$fn$;

-- p_outcome: one of the four, or 'unanswered' = the three that are not ok. A question from before this migration says none.
-- p_before / p_before_id: the last line of the page before — several questions of one AI share a moment.
CREATE OR REPLACE FUNCTION public.ai_connector_activity(
  p_user uuid DEFAULT NULL, p_tool text DEFAULT NULL, p_outcome text DEFAULT NULL, p_search text DEFAULT NULL,
  p_from date DEFAULT NULL, p_to date DEFAULT NULL, p_before timestamptz DEFAULT NULL, p_before_id uuid DEFAULT NULL, p_limit integer DEFAULT 100)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  v_limit  integer := least(greatest(coalesce(p_limit, 100), 1), 2000);
  v_search text := nullif(btrim(p_search), '');
BEGIN
  IF public.has_any_action(ARRAY['settings.view']) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Not open to your account' USING ERRCODE = '42501';
  END IF;
  RETURN (
    WITH hits AS (
      SELECT g.id, g.created_at, g.user_id, g.action, g.resource_id, g.metadata
        FROM public.access_log g
       WHERE g.resource_type = 'ai_connector'
         AND (p_user IS NULL OR g.user_id = p_user)
         AND (p_tool IS NULL OR g.action = p_tool)
         AND (p_outcome IS NULL OR g.metadata ->> 'outcome' = p_outcome
              OR (p_outcome = 'unanswered' AND g.metadata ->> 'outcome' IN ('empty', 'refused', 'failed')))
         AND (p_from IS NULL OR g.created_at >= p_from::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')
         AND (p_to IS NULL OR g.created_at < (p_to + 1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')
         -- "Cash flow" is cash_flow too: a tool is asked for by its title.
         AND (v_search IS NULL OR EXISTS (
               SELECT 1 FROM unnest(ARRAY[lower(v_search), replace(lower(v_search), ' ', '_')]) w
                WHERE strpos(lower(concat_ws(' ', g.action, g.resource_id, g.metadata ->> 'args', g.metadata ->> 'note')), w) > 0))
         AND (p_before IS NULL OR (g.created_at, g.id) < (p_before, coalesce(p_before_id, '00000000-0000-0000-0000-000000000000'::uuid)))
       ORDER BY g.created_at DESC, g.id DESC
       LIMIT v_limit + 1),
    kept AS (SELECT * FROM hits ORDER BY created_at DESC, id DESC LIMIT v_limit)
    SELECT jsonb_build_object(
      'more', (SELECT count(*) FROM hits) > v_limit,
      'rows', coalesce((
        SELECT jsonb_agg(jsonb_build_object(
                 'id', k.id, 'at', k.created_at, 'user_id', k.user_id,
                 -- Named here: somebody who has left is not among ai_connector_people().
                 'person', (SELECT coalesce(s.employee_name, u.name) FROM public.users u LEFT JOIN public.hr_staff_costs s ON s.user_id = u.id WHERE u.id = k.user_id LIMIT 1),
                 'tool', k.action, 'subject', nullif(k.resource_id, ''),
                 'args', k.metadata ->> 'args', 'outcome', k.metadata ->> 'outcome', 'rows', (k.metadata ->> 'rows')::integer,
                 'ms', (k.metadata ->> 'ms')::integer, 'note', k.metadata ->> 'note')
               ORDER BY k.created_at DESC, k.id DESC)
          FROM kept k), '[]'::jsonb)));
END
$fn$;

CREATE OR REPLACE FUNCTION public.ai_connector_usage(p_from timestamptz)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
BEGIN
  IF public.has_any_action(ARRAY['settings.view']) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Not open to your account' USING ERRCODE = '42501';
  END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object('user_id', x.user_id, 'tool', x.tool, 'subject', x.subject, 'asked', x.asked, 'last', x.last) ORDER BY x.asked DESC, x.tool, x.subject)
      FROM (SELECT g.user_id, g.action AS tool,
                   -- What the general ones were asked for; a search's words are the activity's to show.
                   CASE WHEN g.action IN ('run_report', 'read_table') THEN nullif(g.resource_id, '') END AS subject,
                   count(*) AS asked, max(g.created_at) AS last
              FROM public.access_log g
             WHERE g.resource_type = 'ai_connector' AND g.created_at >= p_from
             GROUP BY 1, 2, 3) x), '[]'::jsonb);
END
$fn$;

-- Production's body (20261224200000) with two answers more: some pages' gates ask them, and a tool opens as its page does.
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
      'tabs', public.current_tabs(),
      'sensitive', to_jsonb(public.current_sensitive_fields()),
      'reach', public.my_sub_department_reach());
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

CREATE OR REPLACE FUNCTION public.ai_connector_persons()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  v_user public.users%ROWTYPE;
  v_out  jsonb := '[]'::jsonb;
BEGIN
  IF public.has_any_action(ARRAY['settings.view']) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Not open to your account' USING ERRCODE = '42501';
  END IF;
  FOR v_user IN
    SELECT u.* FROM public.users u LEFT JOIN public.ai_connector_access a ON a.user_id = u.id
     WHERE u.is_active AND coalesce(a.allowed, public.ai_connector_default(u.id)) ORDER BY u.id
  LOOP
    v_out := v_out || jsonb_build_array(public.ai_connector_person(v_user.id) || jsonb_build_object('id', v_user.id, 'kind', v_user.role));
  END LOOP;
  RETURN v_out;
END
$fn$;

REVOKE ALL ON FUNCTION public.ai_connector_asked(text, text, text), public.ai_connector_answered(uuid, text, integer, integer, text),
  public.ai_connector_people(), public.ai_connector_person(uuid), public.ai_connector_persons(), public.ai_connector_usage(timestamptz),
  public.ai_connector_activity(uuid, text, text, text, date, date, timestamptz, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ai_connector_asked(text, text, text), public.ai_connector_answered(uuid, text, integer, integer, text),
  public.ai_connector_people(), public.ai_connector_person(uuid), public.ai_connector_persons(), public.ai_connector_usage(timestamptz),
  public.ai_connector_activity(uuid, text, text, text, date, date, timestamptz, uuid, integer) TO authenticated;
