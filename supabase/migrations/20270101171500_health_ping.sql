-- health_ping() (2027-01-01) — does the database answer?
--
-- Asked every minute by the watch that stands outside Venture (watch/, .claude/rules/portal-wide/watch.md), through PostgREST
-- with the publishable key. It says the time and nothing else: SECURITY INVOKER, no argument, no table read — so it is open to
-- the publishable key without a check of its own caller, and gives away nothing but a clock. STABLE, so PostgREST takes it as a
-- GET, whose transaction is READ ONLY.
--
-- A new function here is authenticated's and service_role's by default (pg_default_acl): everything is taken back first, and
-- given to the two by name.

CREATE OR REPLACE FUNCTION public.health_ping()
RETURNS timestamptz
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $fn$SELECT now()$fn$;

REVOKE ALL ON FUNCTION public.health_ping() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.health_ping() TO anon, authenticated;

COMMENT ON FUNCTION public.health_ping() IS 'Does the database answer: says the time, reads no table. Asked every minute by the watch outside Venture (watch/).';
