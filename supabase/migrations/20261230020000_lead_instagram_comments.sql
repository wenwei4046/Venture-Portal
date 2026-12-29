-- Instagram comments beside Facebook's, each with the post it is on, and every channel told apart (2026-12-30 — the
-- user: "FB IG留言帖子都需要进来，要让我分辨ig,fb,留言"). An Instagram comment is channel `comment` too, with
-- `comment_ig`: every rule about comments (no template, no AI, not a lead before it has a phone) holds for both.

ALTER TABLE public.lead_contacts ADD COLUMN IF NOT EXISTS comment_ig boolean NOT NULL DEFAULT false;
ALTER TABLE public.lead_contacts ADD COLUMN IF NOT EXISTS comment_post text CHECK (length(comment_post) <= 300);
COMMENT ON COLUMN public.lead_contacts.comment_ig IS 'A comment on Instagram (channel comment), not on Facebook.';
COMMENT ON COLUMN public.lead_contacts.comment_post IS 'The first words of the post the comment is on.';

DO $do$
BEGIN
  IF to_regclass('public.audit_tables') IS NULL THEN RETURN; END IF; -- the SQL tests' database
  UPDATE public.audit_tables SET ignore_columns = ignore_columns || ARRAY['comment_post']
   WHERE table_name = 'lead_contacts' AND NOT ('comment_post' = ANY (ignore_columns));
END
$do$;

-- The channel as the screens name it.
CREATE OR REPLACE FUNCTION public.lead_channel_key(c public.lead_contacts)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE WHEN c.comment_ig AND c.channel = 'comment' THEN 'ig_comment' ELSE c.channel END;
$function$;
REVOKE ALL ON FUNCTION public.lead_channel_key(public.lead_contacts) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lead_channel_key(public.lead_contacts) TO service_role;

-- The bodies as they are live, one condition or key each.
DO $do$
DECLARE
  r record;
  def text;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('public.lead_contact_json(public.lead_contacts)', $a$'commentUrl', c.comment_url)$a$, $b$'commentUrl', c.comment_url, 'commentIg', c.comment_ig, 'commentPost', c.comment_post)$b$),
    ('public.lead_reply_target(bigint)', $a$'commentId', CASE WHEN c.channel = 'comment'$a$, $b$'commentIg', c.comment_ig, 'commentId', CASE WHEN c.channel = 'comment'$b$),
    ('public.lead_ingest_history(uuid,jsonb)', $a$WHEN 'comment' THEN 'Facebook comments'$a$, $b$WHEN 'comment' THEN CASE WHEN c.comment_ig THEN 'Instagram comments' ELSE 'Facebook comments' END$b$),
    ('public.lead_inbox_totals()', $a$AS stage, count(*) AS n$a$, $b$AS stage, public.lead_channel_key(x) AS channel, count(*) AS n$b$),
    ('public.lead_inbox_totals()', $a$GROUP BY 1, 2, 3, 5, 6, 7, 8)$a$, $b$GROUP BY 1, 2, 3, 5, 6, 7, 8, 9)$b$),
    ('public.lead_inbox_totals()', $a$'stage', g.stage,$a$, $b$'stage', g.stage, 'channel', g.channel,$b$),
    ('public.lead_inbox_more(text,timestamptz,jsonb)', $a$AND (v_stage IS NULL OR public.lead_stage_of(x) = v_stage)$a$, $b$AND (v_stage IS NULL OR public.lead_stage_of(x) = v_stage)
               AND (p_filter->>'channel' IS NULL OR public.lead_channel_key(x) = p_filter->>'channel')$b$),
    -- The post, on a chat kept before posts were; Instagram's own; and where it was written.
    ('public.lead_sync_comments(text,jsonb)', $a$  FOR t IN SELECT * FROM jsonb_array_elements(p_threads) LOOP$a$, $b$  UPDATE public.lead_contacts c SET comment_post = left(btrim(x.post), 300)
    FROM jsonb_to_recordset(p_threads) AS x(id text, post text)
   WHERE c.channel = 'comment' AND c.page_id = p_page AND c.external_id = x.id AND c.comment_post IS NULL AND btrim(coalesce(x.post, '')) <> '';
  FOR t IN SELECT * FROM jsonb_array_elements(p_threads) LOOP$b$),
    ('public.lead_sync_comments(text,jsonb)', $a$source_ad, comment_url, created_at$a$, $b$source_ad, comment_ig, comment_post, comment_url, created_at$b$),
    ('public.lead_sync_comments(text,jsonb)', $a$coalesce(v_headline, ''),$a$, $b$coalesce(v_headline, ''),
             coalesce((t->>'ig')::boolean, false), nullif(left(btrim(coalesce(t->>'post', '')), 300), ''),$b$),
    ('public.lead_sync_comments(text,jsonb)', $a$'Commented on Facebook'$a$, $b$CASE WHEN (t->>'ig')::boolean THEN 'Commented on Instagram' ELSE 'Commented on Facebook' END$b$)
  ) AS x(fn, old, new) LOOP
    def := replace(pg_get_functiondef(r.fn::regprocedure), E'\r\n', E'\n');
    CONTINUE WHEN position(r.new IN def) > 0;
    IF (length(def) - length(replace(def, r.old, ''))) / length(r.old) <> 1 THEN
      RAISE EXCEPTION '% is not the one this migration was written for', r.fn;
    END IF;
    EXECUTE replace(def, r.old, r.new);
  END LOOP;
END
$do$;

NOTIFY pgrst, 'reload schema';
