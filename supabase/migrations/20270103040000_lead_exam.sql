-- 20270103040000_lead_exam.sql
-- 2027-01-03 — Lead View's AI Agent sits an exam (PR 6 of its plan, its second half; Loo, asked whether to start it with its three new tables: "1 do it"). A question is a made-up
-- customer's message and what a right answer is; an exam puts ninety of them to the AI three times each, and says whether it may go on. No real customer is in any of it, and
-- nothing here sends a message to anybody.
--
--   lead_exam_questions   NEW TABLE. One question: what the customer writes (with photos of our own), what a right answer is, who looked it over. In one of three books: practice;
--                         new each time (an exam takes those no exam had before); locked (never the learning's to read)
--   lead_exams            NEW TABLE. One exam: the model, what was changed since the last one, its questions as they were, each reply's marks, what it cost. One at a time a brand.
--                         The replies themselves are lines of lead_ai_turns, kind exam, which the customers' spending does not count
--
--   lead_exam(p_brand, p_what)            READS: the questions and the past exams; one question whole, one exam whole, or one reply whole
--   lead_exam_question(p_brand, p_data)   WRITES one question: made, changed (one that an exam had stays as it was there, and the changed one is new), looked over, taken out
--   lead_exam_run(p_brand, p_data)        WRITES an exam: begun, its next questions handed out, marks kept, a mark changed by a person, stopped
--   lead_ai_open(…)                       AS IT WAS, and: what exams cost in all against their own limit; an exam's replies are not among a version's, nor among the last 30 days'
--
-- Who: Lead View · Manage, a person signed in, with the AI Agent page's box to write. NOT the service role: what learns from chats later runs as that, and must not read the locked
-- book. No exam begins while one of its questions was not looked over by a person. The two tables are the functions' alone: row security on, no policy, no grant.
-- Safe to run twice. PGlite: tests/member-sql/validate-lead-exam.mjs.

BEGIN;

CREATE TABLE IF NOT EXISTS public.lead_exam_questions (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id       uuid NOT NULL REFERENCES public.lead_brands(id),
  no             integer NOT NULL CHECK (no > 0),
  book           text NOT NULL CHECK (book IN ('practice', 'fresh', 'locked')),
  topic          text NOT NULL CHECK (length(btrim(topic)) BETWEEN 1 AND 40),
  lang           text NOT NULL CHECK (lang IN ('en', 'zh', 'ms')),
  -- [{who, text}], the customer's last message last.
  asked          jsonb NOT NULL CHECK (jsonb_typeof(asked) = 'array' AND jsonb_array_length(asked) BETWEEN 1 AND 12),
  -- {ad: {kind, products}, campaigns: […]}: what this customer came from, and what runs while they ask.
  came_from      jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(came_from) = 'object'),
  -- [{mime, data}], in base64: our own pictures, small, so that they need no folder and no rule of their own.
  photos         jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(photos) = 'array' AND jsonb_array_length(photos) <= 5 AND octet_length(photos::text) <= 4000000),
  -- {right, hand, prices, files}
  want           jsonb NOT NULL CHECK (jsonb_typeof(want) = 'object' AND length(btrim(coalesce(want ->> 'right', ''))) BETWEEN 1 AND 1200),
  looked_at      timestamptz,
  looked_by_name text NOT NULL DEFAULT '',
  -- The exam that took a new one; it is new no more.
  used_in        bigint,
  made_at        timestamptz NOT NULL DEFAULT now(),
  made_by_name   text NOT NULL DEFAULT '',
  deleted_at     timestamptz,
  UNIQUE (brand_id, no)
);

CREATE TABLE IF NOT EXISTS public.lead_exams (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  brand_id        uuid NOT NULL REFERENCES public.lead_brands(id),
  no              integer NOT NULL CHECK (no > 0),
  -- true: all three books, three times each. false: the practice book once, which passes nobody.
  whole           boolean NOT NULL,
  state           text NOT NULL DEFAULT 'running' CHECK (state IN ('running', 'done', 'stopped')),
  model           text NOT NULL CHECK (model ~ '^[a-z0-9.-]{3,60}$'),
  effort          text NOT NULL CHECK (effort IN ('low', 'medium', 'high')),
  changed         text NOT NULL DEFAULT '' CHECK (length(changed) <= 600),
  times           smallint NOT NULL CHECK (times BETWEEN 1 AND 3),
  -- The questions' ids, in the order they are asked.
  asked           jsonb NOT NULL CHECK (jsonb_typeof(asked) = 'array' AND jsonb_array_length(asked) BETWEEN 1 AND 300),
  -- "question:1" → {turn, handed, cost, ms, code, judge, person}
  results         jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(results) = 'object'),
  -- "question:1" → until when somebody is on it
  taken           jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(taken) = 'object'),
  -- {rules: {no, hash}, …}: the same all through, or the exam stops
  versions        jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(versions) = 'object'),
  score           jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(score) = 'object'),
  cost            numeric(10, 6) NOT NULL DEFAULT 0 CHECK (cost >= 0),
  why             text NOT NULL DEFAULT '' CHECK (length(why) <= 300),
  started_at      timestamptz NOT NULL DEFAULT now(),
  started_by_name text NOT NULL DEFAULT '',
  ended_at        timestamptz,
  UNIQUE (brand_id, no)
);
CREATE UNIQUE INDEX IF NOT EXISTS lead_exams_one_at_a_time ON public.lead_exams (brand_id) WHERE state = 'running';

ALTER TABLE public.lead_exam_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_exams ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lead_exam_questions, public.lead_exams FROM PUBLIC, anon, authenticated, service_role;
SELECT public.audit_register('lead_exam_questions', 'Lead View AI exam questions', 'Member services', '{}', 'none',
  p_reason => 'Who made a question and who looked it over stand on it; one an exam had is never changed, the changed one is new. Its photos are too large for a history.');
SELECT public.audit_register('lead_exams', 'Lead View AI exams', 'Member services', '{}', 'none',
  p_reason => 'A record already: one line an exam, with who began it, what was changed before it and every mark, a person''s with their name.');

-- ── Who ──────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.lead_exam_need(p_brand uuid)
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
BEGIN
  -- A person signed in: the service role is nobody here, and the locked book stays locked to what learns.
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'The exam is opened by a person who is signed in.' USING ERRCODE = '42501';
  END IF;
  PERFORM public.lead_need(ARRAY['leads.manage'], 'The exam needs Lead View · Manage.');
  IF NOT EXISTS (SELECT 1 FROM public.lead_brands b WHERE b.id = p_brand AND b.deleted_at IS NULL) THEN
    RAISE EXCEPTION 'That brand is gone.' USING ERRCODE = 'P0002';
  END IF;
END
$$;

-- One question; its photos only where it is opened or asked, for they are large.
CREATE OR REPLACE FUNCTION public.lead_exam_question_json(q public.lead_exam_questions, p_photos boolean)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public', 'pg_temp' AS $$
  SELECT jsonb_build_object('id', q.id, 'no', q.no, 'book', q.book, 'topic', q.topic, 'lang', q.lang, 'asked', q.asked, 'cameFrom', q.came_from, 'want', q.want,
    'photos', CASE WHEN p_photos THEN q.photos ELSE '[]'::jsonb END, 'pictures', jsonb_array_length(q.photos), 'lookedAt', q.looked_at, 'lookedBy', q.looked_by_name,
    'usedIn', q.used_in, 'madeBy', q.made_by_name, 'out', q.deleted_at IS NOT NULL)
$$;
CREATE OR REPLACE FUNCTION public.lead_exam_json(e public.lead_exams, p_whole boolean)
RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public', 'pg_temp' AS $$
  SELECT jsonb_build_object('id', e.id, 'no', e.no, 'whole', e.whole, 'state', e.state, 'model', e.model, 'effort', e.effort, 'changed', e.changed, 'times', e.times, 'versions', e.versions,
    'score', e.score, 'cost', round(e.cost, 4), 'why', e.why, 'startedAt', e.started_at, 'startedBy', e.started_by_name, 'endedAt', e.ended_at, 'replies', jsonb_array_length(e.asked) * e.times,
    'done', (SELECT count(*) FROM jsonb_each(e.results) r WHERE r.value ? 'judge'))
    || CASE WHEN p_whole THEN jsonb_build_object('asked', e.asked, 'results', e.results) ELSE '{}'::jsonb END
$$;

-- ── Reading ──────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.lead_exam(p_brand uuid, p_what jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  v_exam public.lead_exams;
BEGIN
  PERFORM public.lead_exam_need(p_brand);
  IF p_what ? 'question' THEN
    RETURN (SELECT public.lead_exam_question_json(q, true) FROM public.lead_exam_questions q WHERE q.brand_id = p_brand AND q.id = (p_what ->> 'question')::uuid);
  END IF;
  IF p_what ? 'turn' THEN
    RETURN (SELECT t.told || jsonb_build_object('handed', t.handed, 'cost', t.cost, 'ms', t.ms) FROM public.lead_ai_turns t WHERE t.brand_id = p_brand AND t.kind = 'exam' AND t.id = (p_what ->> 'turn')::bigint);
  END IF;
  IF p_what ? 'exam' THEN
    SELECT * INTO v_exam FROM public.lead_exams e WHERE e.brand_id = p_brand AND e.id = (p_what ->> 'exam')::bigint;
    IF v_exam.id IS NULL THEN RETURN NULL; END IF;
    -- Its own questions, those taken out since among them.
    RETURN public.lead_exam_json(v_exam, true) || jsonb_build_object('questions', coalesce((
      SELECT jsonb_agg(public.lead_exam_question_json(q, false) ORDER BY q.no) FROM public.lead_exam_questions q
       WHERE q.brand_id = p_brand AND q.id IN (SELECT x::uuid FROM jsonb_array_elements_text(v_exam.asked) x)), '[]'::jsonb));
  END IF;
  RETURN jsonb_build_object(
    'questions', coalesce((SELECT jsonb_agg(public.lead_exam_question_json(q, false) ORDER BY q.no) FROM public.lead_exam_questions q WHERE q.brand_id = p_brand AND q.deleted_at IS NULL), '[]'::jsonb),
    'exams', coalesce((SELECT jsonb_agg(public.lead_exam_json(e, false) ORDER BY e.no DESC) FROM (SELECT * FROM public.lead_exams e WHERE e.brand_id = p_brand ORDER BY e.no DESC LIMIT 50) e), '[]'::jsonb));
END
$$;
COMMENT ON FUNCTION public.lead_exam(uuid, jsonb) IS 'A brand''s exam questions and its past exams, for AI Agent › Exam; or one question, one exam, one reply whole. A person with Lead View · Manage; never the service role.';

-- ── A question ───────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.lead_exam_question(p_brand uuid, p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  v_who  text;
  v_old  public.lead_exam_questions;
  v_id   uuid;
  v_sat  boolean := false;
BEGIN
  PERFORM public.lead_exam_need(p_brand);
  PERFORM public.tab_write_guard(ARRAY['/leads/ai'], ARRAY['leads.manage']);
  v_who := public.lead_actor_name();
  -- One brand's questions and exams are numbered and begun one after another.
  PERFORM pg_advisory_xact_lock(hashtextextended('lead_exam ' || p_brand, 0));

  IF p_data ? 'looked' THEN
    UPDATE public.lead_exam_questions q SET looked_at = CASE WHEN (p_data ->> 'on')::boolean THEN now() END, looked_by_name = CASE WHEN (p_data ->> 'on')::boolean THEN v_who ELSE '' END
     WHERE q.brand_id = p_brand AND q.deleted_at IS NULL AND q.id IN (SELECT x::uuid FROM jsonb_array_elements_text(p_data -> 'looked') x);
    RETURN '{}'::jsonb;
  END IF;

  IF p_data ? 'id' AND p_data ->> 'id' IS NOT NULL THEN
    SELECT * INTO v_old FROM public.lead_exam_questions q WHERE q.brand_id = p_brand AND q.id = (p_data ->> 'id')::uuid AND q.deleted_at IS NULL FOR UPDATE;
    IF v_old.id IS NULL THEN RAISE EXCEPTION 'That question is not there any more.' USING ERRCODE = 'P0002'; END IF;
    v_sat := EXISTS (SELECT 1 FROM public.lead_exams e WHERE e.brand_id = p_brand AND e.asked ? v_old.id::text);
    IF EXISTS (SELECT 1 FROM public.lead_exams e WHERE e.brand_id = p_brand AND e.state = 'running' AND e.asked ? v_old.id::text) THEN
      RAISE EXCEPTION 'An exam is asking this question now. Wait until it is over, or stop it.' USING ERRCODE = '22023';
    END IF;
  END IF;
  IF (p_data ->> 'out')::boolean THEN
    UPDATE public.lead_exam_questions q SET deleted_at = now() WHERE q.id = v_old.id;
    RETURN '{}'::jsonb;
  END IF;

  IF jsonb_typeof(p_data -> 'asked') IS DISTINCT FROM 'array' OR jsonb_array_length(p_data -> 'asked') = 0 OR p_data -> 'asked' -> -1 ->> 'who' IS DISTINCT FROM 'customer' THEN
    RAISE EXCEPTION 'A question ends with what the customer writes.' USING ERRCODE = '22023';
  END IF;
  -- Changed after an exam had it: that exam keeps the question it asked, and this is a new one. Either way somebody looks it over again.
  IF v_old.id IS NOT NULL AND v_sat THEN UPDATE public.lead_exam_questions q SET deleted_at = now() WHERE q.id = v_old.id; END IF;
  IF v_old.id IS NULL OR v_sat THEN
    INSERT INTO public.lead_exam_questions (brand_id, no, book, topic, lang, asked, came_from, photos, want, made_by_name)
    SELECT p_brand, 1 + coalesce(max(q.no), 0), p_data ->> 'book', btrim(p_data ->> 'topic'), p_data ->> 'lang', p_data -> 'asked', coalesce(p_data -> 'cameFrom', '{}'::jsonb),
           coalesce(p_data -> 'photos', v_old.photos, '[]'::jsonb), p_data -> 'want', v_who FROM public.lead_exam_questions q WHERE q.brand_id = p_brand
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.lead_exam_questions q SET book = p_data ->> 'book', topic = btrim(p_data ->> 'topic'), lang = p_data ->> 'lang', asked = p_data -> 'asked', came_from = coalesce(p_data -> 'cameFrom', '{}'::jsonb),
           photos = coalesce(p_data -> 'photos', q.photos), want = p_data -> 'want', looked_at = NULL, looked_by_name = '' WHERE q.id = v_old.id
    RETURNING id INTO v_id;
  END IF;
  RETURN jsonb_build_object('id', v_id);
END
$$;
COMMENT ON FUNCTION public.lead_exam_question(uuid, jsonb) IS 'One exam question made, changed, looked over or taken out. One that an exam had stays as it was there; the changed one is new.';

-- ── An exam ──────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.lead_exam_run(p_brand uuid, p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
DECLARE
  v_who   text;
  v_e     public.lead_exams;
  v_ids   jsonb;
  v_new   uuid[];
  v_max   numeric;
  v_n     integer;
  v_now   numeric := extract(epoch FROM clock_timestamp());
  v_todo  jsonb;
  s       jsonb := p_data -> 'start';
BEGIN
  PERFORM public.lead_exam_need(p_brand);
  PERFORM public.tab_write_guard(ARRAY['/leads/ai'], ARRAY['leads.manage']);
  v_who := public.lead_actor_name();
  IF jsonb_typeof(p_data) IS DISTINCT FROM 'object' OR length(p_data::text) > 400000 THEN
    RAISE EXCEPTION 'What the exam did is not in the right shape.' USING ERRCODE = '22023';
  END IF;
  SELECT CASE WHEN p.settings -> 'spend' ->> 'exam' ~ '^[0-9]{1,4}$' THEN (p.settings -> 'spend' ->> 'exam')::numeric ELSE 100 END INTO v_max FROM public.lead_personas p WHERE p.brand_id = p_brand;
  v_max := coalesce(v_max, 100);

  IF p_data ? 'start' THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('lead_exam ' || p_brand, 0));
    IF EXISTS (SELECT 1 FROM public.lead_exams e WHERE e.brand_id = p_brand AND e.state = 'running') THEN
      RAISE EXCEPTION 'An exam is running already.' USING ERRCODE = '22023';
    END IF;
    IF (SELECT coalesce(sum(e.cost), 0) FROM public.lead_exams e) >= v_max THEN
      RAISE EXCEPTION 'The limit for exams is reached. It is set on Tools › Spending.' USING ERRCODE = '22023';
    END IF;
    IF (s ->> 'whole')::boolean THEN
      v_n := least(50, greatest(1, coalesce((s ->> 'fresh')::integer, 20)));
      SELECT array_agg(x.id) INTO v_new FROM (SELECT q.id FROM public.lead_exam_questions q WHERE q.brand_id = p_brand AND q.deleted_at IS NULL AND q.book = 'fresh' AND q.used_in IS NULL ORDER BY q.no LIMIT v_n) x;
      IF coalesce(array_length(v_new, 1), 0) < v_n THEN
        RAISE EXCEPTION 'Only % new questions are left, and an exam takes %. Add some first.', coalesce(array_length(v_new, 1), 0), v_n USING ERRCODE = '22023';
      END IF;
    END IF;
    SELECT jsonb_agg(q.id ORDER BY q.no) INTO v_ids FROM public.lead_exam_questions q
     WHERE q.brand_id = p_brand AND q.deleted_at IS NULL AND (q.book = 'practice' OR ((s ->> 'whole')::boolean AND (q.book = 'locked' OR q.id = ANY (v_new))));
    IF v_ids IS NULL THEN RAISE EXCEPTION 'There are no questions yet.' USING ERRCODE = '22023'; END IF;
    SELECT count(*) INTO v_n FROM public.lead_exam_questions q WHERE q.id IN (SELECT x::uuid FROM jsonb_array_elements_text(v_ids) x) AND q.looked_at IS NULL;
    IF v_n > 0 THEN RAISE EXCEPTION '% of its questions were not looked over yet.', v_n USING ERRCODE = '22023'; END IF;
    INSERT INTO public.lead_exams (brand_id, no, whole, model, effort, changed, times, asked, started_by_name)
    SELECT p_brand, 1 + coalesce(max(e.no), 0), (s ->> 'whole')::boolean, s ->> 'model', s ->> 'effort', btrim(coalesce(s ->> 'changed', '')), CASE WHEN (s ->> 'whole')::boolean THEN 3 ELSE 1 END, v_ids, v_who
      FROM public.lead_exams e WHERE e.brand_id = p_brand
    RETURNING * INTO v_e;
    UPDATE public.lead_exam_questions q SET used_in = v_e.id WHERE q.id = ANY (v_new);
    RETURN jsonb_build_object('exam', public.lead_exam_json(v_e, false));
  END IF;

  SELECT * INTO v_e FROM public.lead_exams e WHERE e.brand_id = p_brand AND e.id = (p_data ->> 'exam')::bigint FOR UPDATE;
  IF v_e.id IS NULL THEN RAISE EXCEPTION 'That exam is not there any more.' USING ERRCODE = 'P0002'; END IF;

  -- A person's own mark, over the code's and the judge's; null takes it back. Of an exam that is over, too.
  IF p_data ? 'person' THEN
    IF NOT v_e.results ? (p_data ->> 'key') THEN RAISE EXCEPTION 'That reply is not there.' USING ERRCODE = 'P0002'; END IF;
    v_e.results := jsonb_set(v_e.results, ARRAY[p_data ->> 'key'], CASE WHEN jsonb_typeof(p_data -> 'person') = 'object'
      THEN (v_e.results -> (p_data ->> 'key')) || jsonb_build_object('person', (p_data -> 'person') || jsonb_build_object('by', v_who, 'at', now()))
      ELSE (v_e.results -> (p_data ->> 'key')) - 'person' END);
  END IF;

  IF v_e.state = 'running' THEN
    -- Marks, a reply's first or the judge's after it. The same one sent twice changes nothing that stands.
    IF p_data ? 'keep' THEN
      SELECT v_e.results || coalesce(jsonb_object_agg(k.key, coalesce(v_e.results -> k.key, '{}'::jsonb) || k.value), '{}'::jsonb), v_e.taken - coalesce(array_agg(k.key), '{}'), v_e.cost + coalesce(sum(coalesce((k.value ->> 'took')::numeric, 0)), 0)
        INTO v_e.results, v_e.taken, v_e.cost
        FROM jsonb_each(p_data -> 'keep') k WHERE v_e.asked ? split_part(k.key, ':', 1) AND NOT coalesce(v_e.results -> k.key ? 'judge', false);
    END IF;
    v_e.versions := coalesce(p_data -> 'versions', v_e.versions);
    IF p_data ? 'free' THEN v_e.taken := v_e.taken - ARRAY(SELECT jsonb_array_elements_text(p_data -> 'free')); END IF;
    IF (p_data ->> 'state') IN ('done', 'stopped') THEN
      v_e.state := p_data ->> 'state'; v_e.ended_at := now(); v_e.why := left(coalesce(p_data ->> 'why', ''), 300); v_e.taken := '{}'::jsonb;
    END IF;
  END IF;
  v_e.score := coalesce(p_data -> 'score', v_e.score);

  -- The next ones: what has no reply yet, in the questions' order, all of them once before any twice; or a reply nobody judged. Each is somebody's for 90 seconds.
  IF v_e.state = 'running' AND p_data ? 'take' THEN
    IF (SELECT coalesce(sum(e.cost), 0) FROM public.lead_exams e WHERE e.id <> v_e.id) + v_e.cost >= v_max THEN
      v_e.state := 'stopped'; v_e.ended_at := now(); v_e.why := 'The limit for exams was reached.'; v_e.taken := '{}'::jsonb;
    ELSE
      SELECT jsonb_agg(jsonb_build_object('key', w.key, 'n', w.n, 'question', w.id, 'turn', v_e.results -> w.key -> 'turn') ORDER BY w.judged DESC, w.n, w.at) INTO v_todo
        FROM (SELECT x.id || ':' || g.n AS key, x.id, x.at, g.n, v_e.results ? (x.id || ':' || g.n) AS judged
                FROM jsonb_array_elements_text(v_e.asked) WITH ORDINALITY x(id, at) CROSS JOIN generate_series(1, v_e.times) g(n)
               WHERE NOT coalesce(v_e.results -> (x.id || ':' || g.n) ? 'judge', false) AND coalesce((v_e.taken ->> (x.id || ':' || g.n))::numeric, 0) < v_now
               ORDER BY 5 DESC, g.n, x.at LIMIT least((p_data ->> 'take')::integer, 20)) w;
      SELECT v_e.taken || coalesce(jsonb_object_agg(t ->> 'key', round(v_now + 90)), '{}'::jsonb) INTO v_e.taken FROM jsonb_array_elements(coalesce(v_todo, '[]'::jsonb)) t;
    END IF;
  END IF;

  UPDATE public.lead_exams e SET results = v_e.results, taken = v_e.taken, versions = v_e.versions, score = v_e.score, cost = v_e.cost, state = v_e.state, ended_at = v_e.ended_at, why = v_e.why WHERE e.id = v_e.id;
  RETURN jsonb_build_object('exam', public.lead_exam_json(v_e, p_data ? 'whole'), 'todo', coalesce(v_todo, '[]'::jsonb),
    'questions', coalesce((SELECT jsonb_object_agg(q.id, public.lead_exam_question_json(q, true)) FROM public.lead_exam_questions q WHERE q.id IN (SELECT (t ->> 'question')::uuid FROM jsonb_array_elements(coalesce(v_todo, '[]'::jsonb)) t)), '{}'::jsonb),
    'told', coalesce((SELECT jsonb_object_agg(l.id, l.told || jsonb_build_object('handed', l.handed)) FROM public.lead_ai_turns l WHERE l.brand_id = p_brand AND l.kind = 'exam' AND l.id IN (SELECT (t ->> 'turn')::bigint FROM jsonb_array_elements(coalesce(v_todo, '[]'::jsonb)) t WHERE t ->> 'turn' IS NOT NULL)), '{}'::jsonb));
END
$$;
COMMENT ON FUNCTION public.lead_exam_run(uuid, jsonb) IS 'An exam of Lead View''s AI: begun, its next questions handed out to one browser at a time, its marks kept as they come, one changed by a person, stopped. It stops by itself at the limit for exams.';

-- ── What exams cost, beside the rest; their replies apart ────────────────────

-- A statement of production's own body changed, as 20270102234000 does it: once, or the migration stops.
CREATE OR REPLACE FUNCTION pg_temp.swap_once(p_sig regprocedure, p_old text, p_new text)
RETURNS void LANGUAGE plpgsql AS $fn$
DECLARE
  v_src text := (SELECT prosrc FROM pg_proc WHERE oid = p_sig);
  -- The old statement, every run of whitespace matching any run.
  v_pat text := regexp_replace(regexp_replace(p_old, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g'), '\s+', '\\s+', 'g');
  v_n   integer;
BEGIN
  IF strpos(regexp_replace(v_src, '\s+', ' ', 'g'), regexp_replace(p_new, '\s+', ' ', 'g')) > 0 THEN
    RETURN;  -- already swapped
  END IF;
  SELECT count(*) INTO v_n FROM regexp_matches(v_src, v_pat, 'g');
  IF v_n <> 1 THEN
    RAISE EXCEPTION '%: the statement is there % times, not once: production changed since this migration was written', p_sig, v_n;
  END IF;
  EXECUTE replace(pg_get_functiondef(p_sig), (regexp_match(v_src, '(' || v_pat || ')'))[1], p_new);
END
$fn$;

SELECT pg_temp.swap_once('public.lead_ai_open(uuid, text, boolean, bigint)', $a$FROM (VALUES ('day', 20), ('month', 600), ('learn', 150)) k(key, most);$a$, $b$FROM (VALUES ('day', 20), ('month', 600), ('learn', 150), ('exam', 100)) k(key, most);$b$);
SELECT pg_temp.swap_once('public.lead_ai_open(uuid, text, boolean, bigint)', $a$'learn', round(v_spent.learn, 4), 'max', v_max,$a$,
  $b$'learn', round(v_spent.learn, 4), 'exam', round((SELECT coalesce(sum(e.cost), 0) FROM public.lead_exams e), 4), 'max', v_max,$b$);
SELECT pg_temp.swap_once('public.lead_ai_open(uuid, text, boolean, bigint)', $a$WHERE t.brand_id = p_brand AND t.at >= now() - interval '90 days' AND i.id IS NOT NULL$a$,
  $b$WHERE t.brand_id = p_brand AND t.kind <> 'exam' AND t.at >= now() - interval '90 days' AND i.id IS NOT NULL$b$);
SELECT pg_temp.swap_once('public.lead_ai_open(uuid, text, boolean, bigint)', $a$FROM public.lead_ai_turns t WHERE t.brand_id = p_brand AND t.at >= now() - interval '30 days' GROUP BY t.handed$a$,
  $b$FROM public.lead_ai_turns t WHERE t.brand_id = p_brand AND t.kind <> 'exam' AND t.at >= now() - interval '30 days' GROUP BY t.handed$b$);

-- ── Who may call them ────────────────────────────────────────────────────────

REVOKE ALL ON FUNCTION public.lead_exam_need(uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.lead_exam_question_json(public.lead_exam_questions, boolean) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.lead_exam_json(public.lead_exams, boolean) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.lead_exam(uuid, jsonb) FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.lead_exam_question(uuid, jsonb) FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.lead_exam_run(uuid, jsonb) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.lead_exam(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.lead_exam_question(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.lead_exam_run(uuid, jsonb) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
