-- The 2990 POS reads its product stories from the Venture Portal (2026-12-27, docs/pos-sync/contract.md). Runs on the POS's own
-- Supabase database (project 2990s-Portal), NOT on the portal's. Kept here because the POS repository is not the portal's to write in; it
-- belongs beside the POS's own migrations. Read README.md beside this file first: the order matters.
--
-- Twice a minute pg_cron asks the portal: "I have put version X in — is there anything newer?" Nothing newer: 304, and that is all. Else
-- the stories as they stand, and they go into public.product_stories, public.product_series_models and nowhere else: the tables the
-- tablets, the links, the PDF and the AI connector read already. Nothing that reads them changes.
--
--   · A story that says what stands there already is not written: its row, its links and its consent records stay as they are.
--   · A row keeps its id, and so do the links customers hold. A story the portal takes back is archived ("This link is no longer open"); published
--     again, the same row opens again, links and all. Nothing is ever deleted.
--   · What somebody wrote in the POS is never lost: whatever a story of the portal's replaces is copied to vp_feed.replaced_stories first, and all
--     of them as they were before the first answer stand in vp_feed.product_stories_before.
--   · Each story is put in by itself: one that fails waits and is tried again, the others are in.
--   · A story changed in the POS after it was put in is left alone until it changes in the portal; the portal is told that another one
--     stands there (?not=), and says so on its page.
--
-- It starts switched OFF. RE-RUN: safe. On, and off again:
--   UPDATE vp_feed.portal_stories_state SET enabled = true;      -- and false
-- REVERSAL (the stories stay as they stand; README.md says how to have the old ones back):
--   SELECT cron.unschedule('vp_portal_stories_pull');
--   DROP FUNCTION vp_feed.pull_portal_stories(), vp_feed.apply_portal_stories(jsonb), vp_feed.put_portal_story(jsonb), vp_feed.story_stands(jsonb), vp_feed.story_face(jsonb);
--   DROP TABLE vp_feed.portal_stories, vp_feed.portal_stories_state;      -- product_stories_before and replaced_stories: keep them

CREATE SCHEMA IF NOT EXISTS vp_feed;
REVOKE ALL ON SCHEMA vp_feed FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS vp_feed.portal_stories_state (
  id           boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled      boolean NOT NULL DEFAULT false,
  url          text NOT NULL,
  -- The last answer that was put in: sent back with the next question, which tells the portal that it is there.
  version      text,
  request_id   bigint,
  requested_at timestamptz,
  -- When the portal answered last, and what went wrong since.
  heard_at     timestamptz,
  last_status  integer,
  last_error   text,
  failed_at    timestamptz,
  -- When the POS's own stories were copied to product_stories_before.
  before_at    timestamptz
);
INSERT INTO vp_feed.portal_stories_state (url) VALUES ('https://venture-portal-chi.vercel.app/api/pos/v1/stories') ON CONFLICT (id) DO NOTHING;

-- Every story the portal gave, as it gave it. error: it could not be put in, and is tried again. gone: the portal took it back.
CREATE TABLE IF NOT EXISTS vp_feed.portal_stories (
  model_id text PRIMARY KEY,
  stamp    text NOT NULL,
  story    jsonb NOT NULL,
  error    text,
  gone     boolean NOT NULL DEFAULT false,
  put_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS vp_feed.product_stories_before (
  story_id uuid PRIMARY KEY,
  story    jsonb NOT NULL,
  series   smallint
);

CREATE TABLE IF NOT EXISTS vp_feed.replaced_stories (
  id          bigserial PRIMARY KEY,
  model_id    text NOT NULL,
  story       jsonb NOT NULL,
  series      smallint,
  replaced_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE vp_feed.portal_stories_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE vp_feed.portal_stories ENABLE ROW LEVEL SECURITY;
ALTER TABLE vp_feed.product_stories_before ENABLE ROW LEVEL SECURITY;
ALTER TABLE vp_feed.replaced_stories ENABLE ROW LEVEL SECURITY;

-- What a customer sees of a story, in one form, whoever wrote it: this says whether the story that stands there is the one that was given.
-- Without its ids, which each side gives its own, and without who said yes and when.
CREATE OR REPLACE FUNCTION vp_feed.story_face(p_content jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$
  WITH i AS (
    SELECT row_number() OVER (ORDER BY a.o) AS n, a.e ->> 'id' AS id, a.e, coalesce(a.e -> 'two' = 'true'::jsonb, false) AS two
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_content -> 'items') = 'array' THEN p_content -> 'items' ELSE '[]'::jsonb END) WITH ORDINALITY AS a(e, o)
     WHERE btrim(coalesce(a.e ->> 'name', ''), E' \t\r\n') <> '' AND btrim(coalesce(a.e ->> 't', ''), E' \t\r\n') <> ''
  )
  SELECT jsonb_build_object(
    'hero', p_content #> '{hero,key}',
    'items', coalesce((SELECT jsonb_agg(jsonb_build_array(btrim(i.e ->> 'name', E' \t\r\n'), btrim(coalesce(i.e ->> 'h', ''), E' \t\r\n'), btrim(i.e ->> 't', E' \t\r\n'), btrim(coalesce(i.e ->> 'f', ''), E' \t\r\n'),
                                i.e #> '{m,key}', i.two, CASE WHEN i.two THEN jsonb_build_array(btrim(coalesce(i.e ->> 'b1', '')), btrim(coalesce(i.e ->> 'b2', '')), i.e #> '{p1,key}') END) ORDER BY i.n)
                         FROM i), '[]'::jsonb),
    'sections', CASE WHEN jsonb_typeof(p_content -> 'sections') = 'array' THEN coalesce((
        SELECT jsonb_agg(jsonb_build_array(i.n, s.e -> 'own', btrim(coalesce(s.e ->> 'h', ''), E' \t\r\n'), btrim(coalesce(s.e ->> 't', ''), E' \t\r\n'), s.e #> '{m,key}', s.e -> 'lay',
                           coalesce(s.e -> 'tint' = 'true'::jsonb, false), coalesce(s.e -> 'hide' = 'true'::jsonb, false)) ORDER BY s.o)
          FROM jsonb_array_elements(p_content -> 'sections') WITH ORDINALITY AS s(e, o)
          LEFT JOIN i ON i.id = s.e ->> 'id' AND s.e -> 'own' IS NULL
         WHERE CASE WHEN s.e -> 'own' IS NULL THEN i.n IS NOT NULL ELSE (s.e -> 'hide') IS DISTINCT FROM 'true'::jsonb END), '[]'::jsonb) END,
    'homes', CASE WHEN (p_content -> 'homesOn') = 'false'::jsonb THEN '[]'::jsonb ELSE coalesce((
        SELECT jsonb_agg(jsonb_build_array(h.e #> '{photo,key}', btrim(coalesce(h.e ->> 'area', ''), E' \t\r\n'), btrim(coalesce(h.e ->> 'lay', ''), E' \t\r\n'), btrim(coalesce(h.e ->> 'say', ''), E' \t\r\n')) ORDER BY h.o)
          FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_content -> 'homes') = 'array' THEN p_content -> 'homes' ELSE '[]'::jsonb END) WITH ORDINALITY AS h(e, o)
         WHERE h.e -> 'ok' = 'true'::jsonb AND jsonb_typeof(h.e -> 'photo') = 'object'), '[]'::jsonb) END)
$$;

-- Does this story stand in the POS as it was given? series null: the portal does not say, and the POS keeps the series, the price and the
-- long page's arrangement it has.
CREATE OR REPLACE FUNCTION vp_feed.story_stands(p_story jsonb)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.product_stories s
     WHERE s.model_id = p_story ->> 'modelId' AND s.archived_at IS NULL AND (s.content -> 'draft') IS DISTINCT FROM 'true'::jsonb
       AND CASE WHEN p_story ->> 'series' IS NULL AND jsonb_typeof(p_story #> '{content,sections}') IS DISTINCT FROM 'array'
                THEN vp_feed.story_face(s.content) - 'sections' = vp_feed.story_face(p_story -> 'content') - 'sections'
                ELSE vp_feed.story_face(s.content) = vp_feed.story_face(p_story -> 'content') END
       AND (p_story ->> 'series' IS NULL
            OR (coalesce((SELECT m.series FROM public.product_series_models m WHERE m.model_id = s.model_id), 0) = (p_story ->> 'series')::integer
                AND (p_story ->> 'series' <> '3' OR nullif(s.content -> 'price', 'null'::jsonb) IS NOT DISTINCT FROM nullif(p_story #> '{content,price}', 'null'::jsonb)))))
$$;

-- One story, put in. What somebody wrote in the POS is copied before it gives way.
CREATE OR REPLACE FUNCTION vp_feed.put_portal_story(p_story jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_model text := p_story ->> 'modelId';
  v_no    smallint := (p_story ->> 'series')::smallint;
  v_row   public.product_stories;
BEGIN
  IF coalesce(v_model, '') = '' OR jsonb_typeof(p_story -> 'content') IS DISTINCT FROM 'object' OR coalesce(v_no, 0) NOT BETWEEN 0 AND 3 THEN
    RAISE EXCEPTION 'this story cannot be read';
  END IF;
  IF vp_feed.story_stands(p_story) THEN
    RETURN;
  END IF;
  SELECT * INTO v_row FROM public.product_stories s WHERE s.model_id = v_model AND s.archived_at IS NULL FOR UPDATE;
  IF FOUND THEN
    IF NOT coalesce((SELECT vp_feed.story_stands(g.story) FROM vp_feed.portal_stories g WHERE g.model_id = v_model AND NOT g.gone), false) THEN
      INSERT INTO vp_feed.replaced_stories (model_id, story, series)
      VALUES (v_model, to_jsonb(v_row), (SELECT m.series FROM public.product_series_models m WHERE m.model_id = v_model));
    END IF;
  ELSE
    -- The row the portal took back before: its links open again.
    SELECT * INTO v_row FROM public.product_stories s WHERE s.model_id = v_model AND s.archived_by = 'venture-portal' ORDER BY s.archived_at DESC LIMIT 1 FOR UPDATE;
  END IF;
  IF v_row.id IS NULL THEN
    INSERT INTO public.product_stories (model_id, model_name, category, series, content, created_by, created_by_name, updated_by, updated_by_name)
    VALUES (v_model, p_story ->> 'modelName', p_story ->> 'category', CASE WHEN v_no > 0 THEN v_no ELSE 1 END, p_story -> 'content', 'venture-portal', 'Venture Portal', 'venture-portal', 'Venture Portal');
  ELSE
    UPDATE public.product_stories
       SET model_name = p_story ->> 'modelName', category = p_story ->> 'category', series = CASE WHEN v_no > 0 THEN v_no ELSE series END,
           content = (p_story -> 'content') || CASE WHEN v_no IS NULL THEN jsonb_build_object('price', coalesce(v_row.content -> 'price', 'null'::jsonb)) ELSE '{}'::jsonb END,
           updated_by = 'venture-portal', updated_by_name = 'Venture Portal', updated_at = now(), archived_at = NULL, archived_by = NULL, archived_by_name = NULL
     WHERE id = v_row.id;
  END IF;
  IF v_no IS NOT NULL THEN
    INSERT INTO public.product_series_models AS m (model_id, model_name, series, updated_by, updated_by_name)
    VALUES (v_model, p_story ->> 'modelName', v_no, 'venture-portal', 'Venture Portal')
    ON CONFLICT (model_id) DO UPDATE SET model_name = excluded.model_name, series = excluded.series, updated_by = excluded.updated_by, updated_by_name = excluded.updated_by_name, updated_at = now()
     WHERE m.series IS DISTINCT FROM excluded.series;
  END IF;
END
$$;

-- An answer, put in: { stories: [{ modelId, modelName, category, series, content, stamp, … }], gone: [modelId] }. What it does not name stays.
CREATE OR REPLACE FUNCTION vp_feed.apply_portal_stories(p_answer jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  s jsonb;
  g vp_feed.portal_stories;
BEGIN
  -- As the POS had them, once.
  IF EXISTS (SELECT 1 FROM vp_feed.portal_stories_state t WHERE t.before_at IS NULL) THEN
    INSERT INTO vp_feed.product_stories_before (story_id, story, series)
    SELECT p.id, to_jsonb(p), m.series FROM public.product_stories p LEFT JOIN public.product_series_models m ON m.model_id = p.model_id
    ON CONFLICT DO NOTHING;
    UPDATE vp_feed.portal_stories_state SET before_at = now() WHERE id;
  END IF;
  FOR s IN SELECT e FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_answer -> 'stories') = 'array' THEN p_answer -> 'stories' ELSE '[]'::jsonb END) e LOOP
    CONTINUE WHEN coalesce(s ->> 'modelId', '') = '';
    SELECT * INTO g FROM vp_feed.portal_stories x WHERE x.model_id = s ->> 'modelId';
    -- As it was given before: whatever became of it in the POS since, it is left alone.
    CONTINUE WHEN g.stamp = s ->> 'stamp' AND g.error IS NULL AND NOT g.gone;
    BEGIN
      PERFORM vp_feed.put_portal_story(s);
      INSERT INTO vp_feed.portal_stories AS x (model_id, stamp, story) VALUES (s ->> 'modelId', coalesce(s ->> 'stamp', ''), s)
      ON CONFLICT (model_id) DO UPDATE SET stamp = excluded.stamp, story = excluded.story, error = NULL, gone = false, put_at = now();
    EXCEPTION WHEN OTHERS THEN
      INSERT INTO vp_feed.portal_stories AS x (model_id, stamp, story, error) VALUES (s ->> 'modelId', coalesce(s ->> 'stamp', ''), s, left(SQLERRM, 300))
      ON CONFLICT (model_id) DO UPDATE SET stamp = excluded.stamp, story = excluded.story, error = excluded.error, gone = false;
    END;
  END LOOP;
  FOR g IN SELECT * FROM vp_feed.portal_stories x WHERE NOT x.gone AND jsonb_typeof(p_answer -> 'gone') = 'array' AND p_answer -> 'gone' ? x.model_id LOOP
    INSERT INTO vp_feed.replaced_stories (model_id, story, series)
    SELECT p.model_id, to_jsonb(p), (SELECT m.series FROM public.product_series_models m WHERE m.model_id = p.model_id)
      FROM public.product_stories p WHERE p.model_id = g.model_id AND p.archived_at IS NULL AND NOT vp_feed.story_stands(g.story);
    UPDATE public.product_stories SET archived_at = now(), archived_by = 'venture-portal', archived_by_name = 'Venture Portal' WHERE model_id = g.model_id AND archived_at IS NULL;
    UPDATE vp_feed.portal_stories SET gone = true, error = NULL, put_at = now() WHERE model_id = g.model_id;
  END LOOP;
END
$$;

-- One round: the answer to the last question first, then the next question.
CREATE OR REPLACE FUNCTION vp_feed.pull_portal_stories()
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  st       vp_feed.portal_stories_state;
  v_answer record;
  v_body   jsonb;
  v_not    text;
  v_key    text;
BEGIN
  SELECT * INTO st FROM vp_feed.portal_stories_state WHERE id FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN 'busy'; END IF;
  IF NOT st.enabled THEN
    UPDATE vp_feed.portal_stories_state SET request_id = NULL WHERE id AND request_id IS NOT NULL;
    RETURN 'off';
  END IF;

  IF st.request_id IS NOT NULL THEN
    SELECT r.status_code, r.error_msg, r.content INTO v_answer FROM net._http_response r WHERE r.id = st.request_id;
    IF NOT FOUND AND st.requested_at > now() - interval '2 minutes' THEN RETURN 'waiting'; END IF;
    IF v_answer.status_code = 200 THEN
      BEGIN
        v_body := v_answer.content::jsonb;
        IF coalesce(v_body ->> 'version', '') = '' OR jsonb_typeof(v_body -> 'stories') IS DISTINCT FROM 'array' THEN
          RAISE EXCEPTION 'the answer has no version, or no stories';
        END IF;
        PERFORM vp_feed.apply_portal_stories(v_body);
        UPDATE vp_feed.portal_stories_state SET version = v_body ->> 'version', request_id = NULL, heard_at = now(), last_status = 200, last_error = NULL, failed_at = NULL WHERE id RETURNING * INTO st;
      EXCEPTION WHEN OTHERS THEN
        UPDATE vp_feed.portal_stories_state SET request_id = NULL, last_status = 200, last_error = left(SQLERRM, 300), failed_at = now() WHERE id RETURNING * INTO st;
      END;
    ELSIF v_answer.status_code = 304 THEN
      UPDATE vp_feed.portal_stories_state SET request_id = NULL, heard_at = now(), last_status = 304, last_error = NULL, failed_at = NULL WHERE id RETURNING * INTO st;
    ELSE
      UPDATE vp_feed.portal_stories_state SET request_id = NULL, last_status = v_answer.status_code, failed_at = now(),
        last_error = coalesce(v_answer.error_msg, left(v_answer.content, 300), 'no answer') WHERE id RETURNING * INTO st;
    END IF;
  END IF;

  -- Refused or unreachable: again after two minutes. The stories stay as they stand meanwhile.
  IF st.failed_at > now() - interval '2 minutes' THEN RETURN 'later'; END IF;
  -- One that could not be put in is tried again.
  IF EXISTS (SELECT 1 FROM vp_feed.portal_stories x WHERE x.error IS NOT NULL AND NOT x.gone) THEN
    PERFORM vp_feed.apply_portal_stories(jsonb_build_object('stories', (SELECT jsonb_agg(x.story) FROM vp_feed.portal_stories x WHERE x.error IS NOT NULL AND NOT x.gone)));
  END IF;
  SELECT d.decrypted_secret INTO v_key FROM vault.decrypted_secrets d WHERE d.name = 'vp_product_stories_key';
  IF v_key IS NULL THEN RETURN 'no key'; END IF;
  SELECT string_agg(x.model_id, ',' ORDER BY x.model_id) INTO v_not FROM vp_feed.portal_stories x WHERE NOT x.gone AND NOT vp_feed.story_stands(x.story);
  UPDATE vp_feed.portal_stories_state SET requested_at = now(), request_id = net.http_get(
      url := st.url || coalesce('?not=' || v_not, ''),
      headers := jsonb_build_object('x-sync-secret', v_key) || CASE WHEN st.version IS NOT NULL THEN jsonb_build_object('If-None-Match', '"' || st.version || '"') ELSE '{}'::jsonb END,
      timeout_milliseconds := 20000) WHERE id;
  RETURN 'asked';
END
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA vp_feed FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA vp_feed FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA vp_feed FROM PUBLIC, anon, authenticated;

-- pg_cron 1.5 and later take seconds. An older one: '* * * * *' — a change is then on the tablets within two minutes, not one.
SELECT cron.schedule('vp_portal_stories_pull', '30 seconds', 'SELECT vp_feed.pull_portal_stories();');
