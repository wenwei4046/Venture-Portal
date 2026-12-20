-- Lead View: the photo queue never stands still (2026-12-15 — the user: "修图片存档，测试后直接上线").
-- lead_media_to_keep listed the newest 30 without a copy; once those 30 were past Meta's own expiry (the hex time in
-- the address's "oe") nothing behind them was ever reached. An expired address is left out, the last hour's files come
-- first, then those about to expire — with two days of chance in the order, so files Meta refuses cannot hold the queue.
CREATE OR REPLACE FUNCTION public.lead_media_to_keep()
RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'contactId', x.contact_id, 'url', x.media_url, 'mediaId', x.media_id, 'body', x.body)), '[]'::jsonb)
    FROM (SELECT m.id, m.contact_id, m.media_url, m.media_id, m.body
            FROM public.lead_messages m
            CROSS JOIN LATERAL (SELECT ('x' || substring(m.media_url from '[?&]oe=([0-9A-Fa-f]{8})(?:&|$)'))::bit(32)::bigint AS ex) e
           -- mig 20261214200000: WhatsApp's files too, while Meta still has them (7 days).
           WHERE (m.media_url IS NOT NULL OR (m.media_id IS NOT NULL AND m.created_at > now() - interval '7 days')) AND m.media_path IS NULL
             AND (m.media_id IS NOT NULL OR e.ex IS NULL OR e.ex > extract(epoch FROM now()))
           ORDER BY (m.created_at > now() - interval '1 hour') DESC,
                    coalesce(e.ex, extract(epoch FROM now())::bigint) + random() * 172800
           LIMIT 30) x;
$fn$;

REVOKE ALL ON FUNCTION public.lead_media_to_keep() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lead_media_to_keep() TO service_role;

NOTIFY pgrst, 'reload schema';
