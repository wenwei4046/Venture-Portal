-- 20270102150000_lead_ai_turns.sql
-- 2027-01-02 — Lead View's AI Agent answers with its look-ups, in the Test chat alone (PR 4 of its plan; the owner's yes of 2027-01-01 covers these three tables and two functions).
-- Each message it answers leaves a record: what it looked up, what the check stopped, what it cost, which version of the rules it followed. Nothing here sends a message to anybody.
--
--   lead_ai_turns      one message answered: who tried it, how it ended, its look-ups and checks, tokens, US$, milliseconds. No phone number and no address: the app takes them out first.
--   lead_ai_versions   each state of a brand's rules, lessons, look-ups and model that has answered, numbered; what it said, to go back to
--   lead_ai_gaps       what customers asked and the system does not have: which product, what, how often; ticked once somebody filled it in
--
--   lead_ai_open(p_brand, p_known, p_lists, p_version)   READS, in one call: the brand's rules, its products where they changed (lead_ai_catalogue), what was spent today and this month against its limits
--                                                        — the limits are the saved settings', so the page cannot lift one without Save — and, for the Tools tab, the lists or one version whole
--   lead_ai_keep(p_brand, p_data)                        WRITES what is sent of: a turn, its versions, the gaps it met, the gaps somebody ticked
--
-- Who: reading, Lead View · View (the products in it need Create or Manage, as before); writing, Lead View · Manage with the AI Agent page's box. The three tables are the functions' alone.
-- Safe to run twice. PGlite: tests/member-sql/validate-lead-ai-turns.mjs.

BEGIN;

CREATE TABLE IF NOT EXISTS public.lead_ai_versions (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  brand_id     uuid NOT NULL REFERENCES public.lead_brands(id),
  part         text NOT NULL CHECK (part IN ('rules', 'lessons', 'tools', 'model')),
  no           integer NOT NULL CHECK (no > 0),
  hash         text NOT NULL CHECK (hash ~ '^[0-9a-f]{16}$'),
  body         jsonb NOT NULL,
  made_at      timestamptz NOT NULL DEFAULT now(),
  made_by_name text NOT NULL DEFAULT '',
  UNIQUE (brand_id, part, hash),
  UNIQUE (brand_id, part, no)
);

CREATE TABLE IF NOT EXISTS public.lead_ai_turns (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  brand_id   uuid NOT NULL REFERENCES public.lead_brands(id),
  -- test: the Test chat. reply: a customer's message, drafted or sent. learn, exam: the plan's later steps.
  kind       text NOT NULL DEFAULT 'test' CHECK (kind IN ('test', 'reply', 'learn', 'exam')),
  at         timestamptz NOT NULL DEFAULT now(),
  by_id      uuid,
  by_name    text NOT NULL DEFAULT '',
  -- Why a person took over; '' where nobody had to.
  handed     text NOT NULL DEFAULT '' CHECK (handed ~ '^[a-z_]{0,30}$'),
  cost       numeric(10, 6) NOT NULL DEFAULT 0 CHECK (cost >= 0 AND cost < 100),
  ms         integer NOT NULL DEFAULT 0 CHECK (ms >= 0),
  reads      smallint NOT NULL DEFAULT 0 CHECK (reads >= 0),
  -- reply, looks [{tool, asked, is, words}], stopped [{reply, checks}], prices, used, tokens, asked, model, words.
  told       jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(told) = 'object'),
  rules_id   bigint REFERENCES public.lead_ai_versions(id),
  lessons_id bigint REFERENCES public.lead_ai_versions(id),
  tools_id   bigint REFERENCES public.lead_ai_versions(id),
  model_id   bigint REFERENCES public.lead_ai_versions(id)
);
CREATE INDEX IF NOT EXISTS lead_ai_turns_brand_at ON public.lead_ai_turns (brand_id, at DESC) INCLUDE (kind, cost);

CREATE TABLE IF NOT EXISTS public.lead_ai_gaps (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  brand_id       uuid NOT NULL REFERENCES public.lead_brands(id),
  what           text NOT NULL CHECK (length(what) BETWEEN 1 AND 40),
  about          text NOT NULL DEFAULT '' CHECK (length(about) <= 80),
  times          integer NOT NULL DEFAULT 1 CHECK (times > 0),
  first_at       timestamptz NOT NULL DEFAULT now(),
  last_at        timestamptz NOT NULL DEFAULT now(),
  -- Ticked; asked again after that, it is open again.
  filled_at      timestamptz,
  filled_by_name text NOT NULL DEFAULT '',
  UNIQUE (brand_id, what, about)
);

ALTER TABLE public.lead_ai_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_ai_turns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_ai_gaps ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lead_ai_versions, public.lead_ai_turns, public.lead_ai_gaps FROM PUBLIC, anon, authenticated;
SELECT public.audit_register('lead_ai_versions', 'Lead View AI versions', 'Member services', '{}', 'none',
  p_reason => 'A record already: each state of the AI''s rules that has answered, never changed after. Who changed the rules is in the settings'' own history.');
SELECT public.audit_register('lead_ai_turns', 'Lead View AI replies', 'Member services', '{}', 'none',
  p_reason => 'A record already: one line a message the AI answered, never changed after.');
SELECT public.audit_register('lead_ai_gaps', 'Lead View AI missing information', 'Member services', '{}', 'none',
  p_reason => 'A counter of what customers asked and the system does not have; who ticked a line is kept on it.');

CREATE OR REPLACE FUNCTION public.lead_ai_open(p_brand uuid, p_known text DEFAULT NULL, p_lists boolean DEFAULT false, p_version bigint DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  v_day   timestamptz := v_today::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur';
  v_month timestamptz := date_trunc('month', v_today::timestamp) AT TIME ZONE 'Asia/Kuala_Lumpur';
  v_more  jsonb;
  v_cat   jsonb;
  v_max   jsonb;
  v_spent record;
BEGIN
  v_more := public.lead_ai_more(p_brand);  -- asks Lead View · View
  IF NOT EXISTS (SELECT 1 FROM public.lead_brands b WHERE b.id = p_brand AND b.deleted_at IS NULL) THEN
    RAISE EXCEPTION 'That brand is gone.' USING ERRCODE = 'P0002';
  END IF;
  -- What it may look things up in asks for more than View; without it the page still has the rest.
  BEGIN
    v_cat := public.lead_ai_catalogue(p_brand, p_known);
  EXCEPTION WHEN insufficient_privilege THEN
    v_cat := NULL;
  END;
  SELECT jsonb_object_agg(k.key, CASE WHEN v_more -> 'settings' -> 'spend' ->> k.key ~ '^[0-9]{1,4}$' THEN (v_more -> 'settings' -> 'spend' ->> k.key)::integer ELSE k.most END) INTO v_max
    FROM (VALUES ('day', 20), ('month', 600), ('learn', 150)) k(key, most);
  SELECT coalesce(sum(t.cost) FILTER (WHERE t.kind IN ('test', 'reply') AND t.at >= v_day), 0) AS day,
         coalesce(sum(t.cost) FILTER (WHERE t.kind IN ('test', 'reply')), 0) AS month,
         coalesce(sum(t.cost) FILTER (WHERE t.kind = 'learn'), 0) AS learn INTO v_spent
    FROM public.lead_ai_turns t WHERE t.brand_id = p_brand AND t.at >= v_month;

  RETURN jsonb_build_object(
    'persona', public.lead_persona_json(p_brand), 'more', v_more, 'catalogue', v_cat, 'today', v_today,
    'spend', jsonb_build_object('day', round(v_spent.day, 4), 'month', round(v_spent.month, 4), 'learn', round(v_spent.learn, 4), 'max', v_max,
      'stop', CASE WHEN v_spent.day >= (v_max ->> 'day')::numeric THEN 'day' WHEN v_spent.month >= (v_max ->> 'month')::numeric THEN 'month' END),
    -- The newest of each part: the app sends a new one's words only when its hash is not among these.
    'known', coalesce((SELECT jsonb_object_agg(x.hash, x.no) FROM (SELECT v.hash, v.no, row_number() OVER (PARTITION BY v.part ORDER BY v.no DESC) AS n FROM public.lead_ai_versions v WHERE v.brand_id = p_brand) x WHERE x.n <= 20), '{}'::jsonb),
    'lists', CASE WHEN p_lists THEN jsonb_build_object(
      'gaps', coalesce((SELECT jsonb_agg(jsonb_build_object('id', g.id, 'what', g.what, 'about', g.about, 'times', g.times, 'firstAt', g.first_at, 'lastAt', g.last_at) ORDER BY g.times DESC, g.last_at DESC)
                          FROM (SELECT * FROM public.lead_ai_gaps g WHERE g.brand_id = p_brand AND g.filled_at IS NULL ORDER BY g.times DESC, g.last_at DESC LIMIT 200) g), '[]'::jsonb),
      'versions', coalesce((SELECT jsonb_agg(jsonb_build_object('id', v.id, 'part', v.part, 'no', v.no, 'at', v.made_at, 'by', v.made_by_name, 'turns', coalesce(u.turns, 0), 'handed', coalesce(u.handed, 0), 'stopped', coalesce(u.stopped, 0)) ORDER BY v.part, v.no DESC)
                              FROM (SELECT v.*, row_number() OVER (PARTITION BY v.part ORDER BY v.no DESC) AS n FROM public.lead_ai_versions v WHERE v.brand_id = p_brand) v
                              LEFT JOIN (SELECT i.id, count(*) AS turns, count(*) FILTER (WHERE t.handed <> '') AS handed, count(*) FILTER (WHERE jsonb_array_length(coalesce(t.told -> 'stopped', '[]'::jsonb)) > 0) AS stopped
                                           FROM public.lead_ai_turns t CROSS JOIN LATERAL (VALUES (t.rules_id), (t.lessons_id), (t.tools_id), (t.model_id)) i(id)
                                          WHERE t.brand_id = p_brand AND t.at >= now() - interval '90 days' AND i.id IS NOT NULL GROUP BY i.id) u ON u.id = v.id
                             WHERE v.n <= 20), '[]'::jsonb),
      'ends', coalesce((SELECT jsonb_object_agg(e.handed, e.n) FROM (SELECT t.handed, count(*) AS n FROM public.lead_ai_turns t WHERE t.brand_id = p_brand AND t.at >= now() - interval '30 days' GROUP BY t.handed) e), '{}'::jsonb)) END,
    'version', (SELECT jsonb_build_object('id', v.id, 'part', v.part, 'no', v.no, 'body', v.body) FROM public.lead_ai_versions v WHERE v.id = p_version AND v.brand_id = p_brand));
END
$$;
COMMENT ON FUNCTION public.lead_ai_open(uuid, text, boolean, bigint) IS 'All that Lead View''s AI needs before it answers, in one read: a brand''s rules, its products where they changed, what it spent. p_lists: the Tools tab''s lists too. p_version: one version whole.';

CREATE OR REPLACE FUNCTION public.lead_ai_keep(p_brand uuid, p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  v_who  text;
  v_turn jsonb := p_data -> 'turn';
  v_ids  jsonb := '{}'::jsonb;
  v_nos  jsonb := '{}'::jsonb;
  v_id   bigint;
  v_no   integer;
  r      jsonb;
BEGIN
  PERFORM public.lead_need(ARRAY['leads.manage'], 'The AI agent needs Lead View · Manage.');
  PERFORM public.tab_write_guard(ARRAY['/leads/ai'], ARRAY['leads.manage']);
  v_who := public.lead_actor_name();
  IF NOT EXISTS (SELECT 1 FROM public.lead_brands b WHERE b.id = p_brand AND b.deleted_at IS NULL) THEN
    RAISE EXCEPTION 'That brand is gone.' USING ERRCODE = 'P0002';
  END IF;
  IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR length(p_data::text) > 200000
     OR EXISTS (SELECT 1 FROM unnest(ARRAY['versions', 'gaps', 'ticked']) k WHERE p_data ? k AND jsonb_typeof(p_data -> k) <> 'array')
     OR (p_data ? 'turn' AND jsonb_typeof(v_turn) <> 'object') THEN
    RAISE EXCEPTION 'What the AI did is not in the right shape.' USING ERRCODE = '22023';
  END IF;

  -- The versions it followed: one already there is found by its hash, a new one is numbered after the last. Two replies at once wait for each other here.
  IF p_data ? 'versions' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('lead_ai_versions ' || p_brand, 0));
    FOR r IN SELECT * FROM jsonb_array_elements(p_data -> 'versions') LOOP
      SELECT v.id, v.no INTO v_id, v_no FROM public.lead_ai_versions v WHERE v.brand_id = p_brand AND v.part = r ->> 'part' AND v.hash = r ->> 'hash';
      IF v_id IS NULL AND jsonb_typeof(r -> 'body') = 'object' THEN
        INSERT INTO public.lead_ai_versions (brand_id, part, no, hash, body, made_by_name)
        SELECT p_brand, r ->> 'part', 1 + coalesce(max(v.no), 0), r ->> 'hash', r -> 'body', v_who FROM public.lead_ai_versions v WHERE v.brand_id = p_brand AND v.part = r ->> 'part'
        RETURNING id, no INTO v_id, v_no;
      END IF;
      v_ids := v_ids || jsonb_build_object(r ->> 'part', v_id);
      v_nos := v_nos || jsonb_build_object(r ->> 'part', v_no);
    END LOOP;
  END IF;

  IF p_data ? 'turn' THEN
    INSERT INTO public.lead_ai_turns (brand_id, kind, by_id, by_name, handed, cost, ms, reads, told, rules_id, lessons_id, tools_id, model_id)
    VALUES (p_brand, coalesce(v_turn ->> 'kind', 'test'), auth.uid(), v_who, coalesce(v_turn ->> 'handed', ''), coalesce((v_turn ->> 'cost')::numeric, 0), coalesce((v_turn ->> 'ms')::numeric, 0)::integer, coalesce((v_turn ->> 'reads')::smallint, 0::smallint),
            coalesce(v_turn -> 'told', '{}'::jsonb), (v_ids ->> 'rules')::bigint, (v_ids ->> 'lessons')::bigint, (v_ids ->> 'tools')::bigint, (v_ids ->> 'model')::bigint)
    RETURNING id INTO v_id;
  END IF;

  INSERT INTO public.lead_ai_gaps AS g (brand_id, what, about)
  SELECT DISTINCT p_brand, left(btrim(x ->> 'what'), 40), left(btrim(coalesce(x ->> 'about', '')), 80) FROM jsonb_array_elements(coalesce(p_data -> 'gaps', '[]'::jsonb)) x WHERE btrim(coalesce(x ->> 'what', '')) <> ''
  ON CONFLICT (brand_id, what, about) DO UPDATE SET times = g.times + 1, last_at = now(), filled_at = NULL, filled_by_name = '';

  UPDATE public.lead_ai_gaps g SET filled_at = CASE WHEN (x ->> 'on')::boolean THEN now() END, filled_by_name = CASE WHEN (x ->> 'on')::boolean THEN v_who ELSE '' END
    FROM jsonb_array_elements(coalesce(p_data -> 'ticked', '[]'::jsonb)) x WHERE g.brand_id = p_brand AND g.id = (x ->> 'id')::bigint;

  RETURN jsonb_build_object('turn', CASE WHEN p_data ? 'turn' THEN v_id END, 'versions', v_nos);
END
$$;
COMMENT ON FUNCTION public.lead_ai_keep(uuid, jsonb) IS 'What Lead View''s AI did, kept: a turn, the versions it followed, what it could not find, and the lines somebody ticked as filled in. Only what is sent.';

REVOKE ALL ON FUNCTION public.lead_ai_open(uuid, text, boolean, bigint) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.lead_ai_keep(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lead_ai_open(uuid, text, boolean, bigint) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.lead_ai_keep(uuid, jsonb) TO authenticated, service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';
