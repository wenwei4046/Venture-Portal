-- health_load() (2027-01-02) — how hard is the database working? Loo: "4, can".
--
-- Asked every minute by the watch that stands outside Venture (watch/, .claude/rules/portal-wide/watch.md), after it has asked whether
-- the three places answer. It says six numbers and nothing else — no query, no table, no name of anybody:
--   used / most   connections held, of as many as the database takes
--   busy / api    questions of the portal and the apps being answered this moment, of the connections PostgREST has open (30 at most
--                 and one that listens; on 8 Dec 2026 all of them were held, and everything stood still)
--   slow_ms       how long the longest of those has taken already
--   stuck         transactions left open and idle for over a minute
--
-- Other sessions' activity is the owner's to see, so it runs as its owner, and asks its caller for a key of its own first: the watch's
-- WATCH_LOAD_KEY, which opens this and nothing else. Only its SHA-256 stands here. The publishable key alone is refused.
-- To take it back: a new key, its hash here (watch/scripts/load-key.mjs).

CREATE OR REPLACE FUNCTION public.health_load(p_key text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $fn$
BEGIN
  IF pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(coalesce(p_key, ''), 'UTF8')), 'hex')
     IS DISTINCT FROM '0000000000000000000000000000000000000000000000000000000000000000' THEN
    RAISE EXCEPTION 'Not open to you.' USING ERRCODE = '42501';
  END IF;
  RETURN (
    SELECT pg_catalog.jsonb_build_object(
      'used', count(*) FILTER (WHERE a.backend_type = 'client backend'),
      'most', pg_catalog.current_setting('max_connections')::integer,
      'busy', count(*) FILTER (WHERE a.usename = 'authenticator' AND a.state = 'active' AND a.pid <> pg_catalog.pg_backend_pid()),
      'api', count(*) FILTER (WHERE a.usename = 'authenticator'),
      'slow_ms', coalesce(max(extract(epoch FROM pg_catalog.clock_timestamp() - a.query_start) * 1000)
                          FILTER (WHERE a.usename = 'authenticator' AND a.state = 'active' AND a.pid <> pg_catalog.pg_backend_pid()), 0)::integer,
      'stuck', count(*) FILTER (WHERE a.state LIKE 'idle in transaction%' AND a.state_change < pg_catalog.now() - interval '1 minute'))
      FROM pg_catalog.pg_stat_activity a);
END
$fn$;

REVOKE ALL ON FUNCTION public.health_load(text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.health_load(text) TO anon;

COMMENT ON FUNCTION public.health_load(text) IS 'How hard the database works: six numbers, for the watch outside Venture (watch/), by a key of its own.';
