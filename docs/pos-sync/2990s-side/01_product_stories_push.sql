-- The 2990 POS's product stories → the Venture Portal (docs/pos-sync/contract.md). Runs on the POS's own Supabase database
-- (project 2990s-Portal), NOT on the portal's. Kept here because the POS repository could not be pushed to from the
-- session that wrote it (2026-12-24); it belongs beside the POS's own migrations.
--
-- pg_cron looks once a minute. While the stories read the same as the last list the portal accepted, nothing is sent.
-- There is no trigger on product_stories: a save in the POS cannot fail, or wait, because of the portal.
--
-- What leaves is what a customer's link shows (publicStory, apps/api/src/routes/product-stories.ts): no draft, no staff
-- name, no consent record, no home without its owner's consent.
--
-- RE-RUN: safe; the key is made once. REVERSAL: SELECT cron.unschedule('vp_product_stories_push');
--   DROP SCHEMA vp_feed CASCADE; DELETE FROM vault.secrets WHERE name = 'vp_product_stories_key';

CREATE SCHEMA IF NOT EXISTS vp_feed;
REVOKE ALL ON SCHEMA vp_feed FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS vp_feed.product_stories_state (
  id               boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled          boolean NOT NULL DEFAULT false,
  url              text NOT NULL,
  media_base       text NOT NULL,
  delivered_digest text,
  delivered_at     timestamptz,
  request_id       bigint,
  request_digest   text,
  requested_at     timestamptz,
  last_status      integer,
  last_error       text,
  last_failed_at   timestamptz
);
ALTER TABLE vp_feed.product_stories_state ENABLE ROW LEVEL SECURITY;
INSERT INTO vp_feed.product_stories_state (url, media_base)
VALUES ('https://venture-portal-chi.vercel.app/api/pos/v1/product-stories', 'https://api.2990shome.com/product-stories/media')
ON CONFLICT (id) DO NOTHING;

-- The key: made here, never shown. The portal is given its SHA-256 (02 below).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'vp_product_stories_key') THEN
    PERFORM vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'vp_product_stories_key', 'Venture Portal product stories push');
  END IF;
END $$;

CREATE OR REPLACE FUNCTION vp_feed.build_product_stories()
RETURNS jsonb LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'modelId', s.model_id, 'modelName', s.model_name, 'category', s.category, 'series', s.series,
           'price', CASE s.series WHEN 1 THEN 2990 WHEN 2 THEN 3990 WHEN 3 THEN 4990 END, 'updatedAt', to_jsonb(s.updated_at),
           'content', jsonb_build_object(
             'hero', s.content -> 'hero',
             'items', coalesce((SELECT jsonb_agg(i.e - 'pics' ORDER BY i.o)
                                  FROM jsonb_array_elements(CASE WHEN jsonb_typeof(s.content -> 'items') = 'array' THEN s.content -> 'items' ELSE '[]'::jsonb END) WITH ORDINALITY AS i(e, o)
                                 WHERE btrim(coalesce(i.e ->> 'name', '')) <> '' AND btrim(coalesce(i.e ->> 't', '')) <> ''), '[]'::jsonb),
             'homes', coalesce((SELECT jsonb_agg(h.e - 'okBy' - 'okAt' ORDER BY h.o)
                                  FROM jsonb_array_elements(CASE WHEN jsonb_typeof(s.content -> 'homes') = 'array' THEN s.content -> 'homes' ELSE '[]'::jsonb END) WITH ORDINALITY AS h(e, o)
                                 WHERE (s.content -> 'homesOn') IS DISTINCT FROM 'false'::jsonb
                                   AND h.e -> 'ok' = 'true'::jsonb AND jsonb_typeof(h.e -> 'photo') = 'object'), '[]'::jsonb))) ORDER BY s.id), '[]'::jsonb)
    FROM public.product_stories s
   WHERE s.archived_at IS NULL AND (s.content -> 'draft') IS DISTINCT FROM 'true'::jsonb
$$;

CREATE OR REPLACE FUNCTION vp_feed.push_product_stories()
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  st        vp_feed.product_stories_state;
  v_answer  record;
  v_stories jsonb;
  v_digest  text;
  v_key     text;
BEGIN
  SELECT * INTO st FROM vp_feed.product_stories_state WHERE id FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN RETURN 'busy'; END IF;

  -- The answer to the last one, before anything else is sent.
  IF st.request_id IS NOT NULL THEN
    SELECT r.status_code, r.timed_out, r.error_msg, left(r.content, 300) AS content INTO v_answer FROM net._http_response r WHERE r.id = st.request_id;
    IF NOT FOUND AND st.requested_at > now() - interval '5 minutes' THEN RETURN 'waiting'; END IF;
    IF v_answer.status_code BETWEEN 200 AND 299 THEN
      UPDATE vp_feed.product_stories_state SET delivered_digest = st.request_digest, delivered_at = now(), request_id = NULL,
        last_status = v_answer.status_code, last_error = NULL, last_failed_at = NULL WHERE id RETURNING * INTO st;
    ELSE
      UPDATE vp_feed.product_stories_state SET request_id = NULL, last_status = v_answer.status_code,
        last_error = coalesce(v_answer.error_msg, v_answer.content, 'no answer'), last_failed_at = now() WHERE id RETURNING * INTO st;
    END IF;
  END IF;

  IF NOT st.enabled THEN RETURN 'off'; END IF;
  v_stories := vp_feed.build_product_stories();
  v_digest := md5(v_stories::text);
  IF v_digest = st.delivered_digest THEN RETURN 'unchanged'; END IF;
  -- Refused or unreachable: again every ten minutes, not every minute.
  IF st.last_failed_at > now() - interval '10 minutes' THEN RETURN 'later'; END IF;
  SELECT d.decrypted_secret INTO v_key FROM vault.decrypted_secrets d WHERE d.name = 'vp_product_stories_key';
  IF v_key IS NULL THEN RETURN 'no key'; END IF;

  UPDATE vp_feed.product_stories_state SET request_digest = v_digest, requested_at = now(), request_id = net.http_post(
      url := st.url,
      body := jsonb_build_object('snapshotAt', now(), 'mediaBase', st.media_base, 'stories', v_stories),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-secret', v_key),
      timeout_milliseconds := 30000) WHERE id;
  RETURN 'sent';
END
$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA vp_feed FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA vp_feed FROM PUBLIC, anon, authenticated;

SELECT cron.schedule('vp_product_stories_push', '* * * * *', 'SELECT vp_feed.push_product_stories();');

-- 02 · What the portal needs (on the PORTAL's database: INSERT INTO pos_feed_state (feed, key_sha256) VALUES ('product-stories', …)):
--   SELECT encode(extensions.digest(decrypted_secret, 'sha256'), 'hex') FROM vault.decrypted_secrets WHERE name = 'vp_product_stories_key';
-- 03 · On: UPDATE vp_feed.product_stories_state SET enabled = true;
