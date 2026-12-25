-- Each tool On or Off for everybody's AI (2026-12-26; the owner, with the 2990 POS's own Tools page: "do like this also can").
-- Off, nobody's AI has it — not in its list, not by its name. What each person's AI reads stays ai_connector_access's.
--
--   ai_connector_tools()          the names that are off                    (Settings · View)
--   ai_connector_tools(off, on)   only the tools that moved                 (Settings · Edit)
--   ai_connector_mine()           + tools_off, asked on every message
--
-- One row. The names are the app's own (lib/mcp/toolkit): the database keeps them and nothing more.
-- RLS on, no policy and no client grants.

CREATE TABLE IF NOT EXISTS public.ai_connector_switch (
  one        boolean PRIMARY KEY DEFAULT true CHECK (one),
  tools_off  text[] NOT NULL DEFAULT '{}',
  updated_by uuid REFERENCES public.users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.ai_connector_switch (one) VALUES (true) ON CONFLICT (one) DO NOTHING;
ALTER TABLE public.ai_connector_switch ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_connector_switch FROM anon, authenticated;
SELECT public.audit_register('ai_connector_switch', 'AI Connector tools', 'Settings', '{settings}', p_keys => '{one}');

CREATE OR REPLACE FUNCTION public.ai_connector_tools(p_off text[] DEFAULT NULL, p_on text[] DEFAULT NULL)
RETURNS text[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $fn$
DECLARE
  v_off text[] := coalesce(p_off, '{}');
  v_on  text[] := coalesce(p_on, '{}');
BEGIN
  IF p_off IS NULL AND p_on IS NULL THEN
    IF public.has_any_action(ARRAY['settings.view']) IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Not open to your account' USING ERRCODE = '42501';
    END IF;
  ELSE
    IF public.has_any_action(ARRAY['settings.manage']) IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Not open to your account' USING ERRCODE = '42501';
    END IF;
    IF cardinality(v_off) + cardinality(v_on) > 1000 OR EXISTS (SELECT 1 FROM unnest(v_off || v_on) n WHERE n IS NULL OR n !~ '^[a-z][a-z0-9_]{2,59}$') THEN
      RAISE EXCEPTION 'Reload the page and try again.' USING ERRCODE = '22023';
    END IF;
    UPDATE public.ai_connector_switch w
       SET tools_off = ARRAY(SELECT DISTINCT n FROM unnest(w.tools_off || v_off) n WHERE n <> ALL (v_on) ORDER BY n),
           updated_by = auth.uid(), updated_at = now()
     WHERE w.one;
  END IF;
  RETURN (SELECT w.tools_off FROM public.ai_connector_switch w);
END
$fn$;

-- Production's body (20261224200000), one key more.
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
    -- Off for everybody's AI.
    'tools_off', coalesce((SELECT to_jsonb(w.tools_off) FROM public.ai_connector_switch w), '[]'::jsonb),
    -- The Revenue areas they reach every sub-department of: the pages narrow the rest, the tables do not.
    'whole', (SELECT coalesce(jsonb_agg(e.key), '[]'::jsonb) FROM jsonb_each(coalesce(v_reach, '{}'::jsonb)) e
               WHERE jsonb_typeof(e.value) = 'array' AND jsonb_array_length(e.value) >= v_subs));
END
$fn$;

REVOKE ALL ON FUNCTION public.ai_connector_tools(text[], text[]), public.ai_connector_mine() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ai_connector_tools(text[], text[]), public.ai_connector_mine() TO authenticated;
