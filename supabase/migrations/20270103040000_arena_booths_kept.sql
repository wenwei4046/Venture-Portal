-- THE ARENA'S BOOTHS ARE WORKED OUT WHEN SOMETHING CHANGED, NOT FOR EVERY READER (2027-01-02, PR 7b of the database's
-- lightening — Loo's plan: one copy a sub-department, a stamp of what it is made of, made again when that changes; who may
-- read is asked at every read and never kept). No answer changes.
--
-- Whoever opened the Arena, or Today over it, had every booth of every fair since June worked out again: 1.1 s of the
-- database for Fair, 254 times on Tue 29 Dec and 405 times on Sat 26 Dec, and the same answer for everybody. By those two
-- days' own requests, 84 and 88 in 100 of them asked when nothing had changed since somebody before them.
--
-- 1. member_erp_brand_weeks counted the bills each person wrote at each booth each weekend. The count only chooses between two
--    booths of one weekend, 80 of 499 that night, and is made only there now: 395 ms → 104 ms, for every sub-department, and
--    for the order book, Member services and the claim form, which read the same.
-- 2. kept_answers holds an answer worked out from other tables, with the stamp of how those tables stood. Nobody lists them by
--    hand: tables_read_by() reads them out of the functions' own bodies each time the answer is made, so a function that
--    starts to read another table is followed from that moment.
-- 3. member_arena_booths() is what the app asks. It asks who may read first, as the three functions it stands for do, then
--    hands over the copy, or makes it. Those three stay as they were: an AI reads them (it is offered no function that can
--    write), and so does a page still open on the build before.
--
-- PRODUCTION's member_erp_brand_weeks: md5 1e03815e94580339bbcea0ce43aa01ff, = mig 20261114060000's. To undo: revert the app's
-- commit, and nothing asks for the copy; the table and the functions may stay. For 1, take the two pieces out again.

-- ── 1. The bills are counted where there are two booths to choose between ───────────────────────────────────────────────
DO $do$
DECLARE
  v_def  text := replace(pg_get_functiondef('public.member_erp_brand_weeks(uuid, uuid)'::regprocedure), E'\r\n', E'\n');
  v_swap text[][] := ARRAY[
    [E'      (SELECT count(DISTINCT so.order_no)\n',
     E'      -- (20270103040000) … and counted only there: with one booth there is nothing to choose.\n'
     || E'      CASE WHEN count(*) OVER (PARTITION BY l.staff_id, l.monday) > 1 THEN\n'
     || E'      (SELECT count(DISTINCT so.order_no)\n'],
    [E'to_char(l.next_monday, ''YYYY-MM-DD''))) AS bills\n',
     E'to_char(l.next_monday, ''YYYY-MM-DD''))) END AS bills\n']];
  i integer;
BEGIN
  IF position(v_swap[1][2] IN v_def) > 0 THEN RETURN; END IF;
  FOR i IN 1..2 LOOP
    IF (length(v_def) - length(replace(v_def, v_swap[i][1], ''))) / length(v_swap[i][1]) <> 1 THEN
      RAISE EXCEPTION 'member_erp_brand_weeks is not the body this migration was written for — compare it with production first';
    END IF;
    v_def := replace(v_def, v_swap[i][1], v_swap[i][2]);
  END LOOP;
  EXECUTE v_def;
END
$do$;

-- ── 2. An answer, kept with how what it is made of stood ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.kept_answers (
  name     text NOT NULL,
  key      text NOT NULL,
  -- tables_stamp() of `sources`, and whatever else the answer turns on (the office's day).
  stamp    text NOT NULL,
  sources  text[] NOT NULL,
  answer   jsonb NOT NULL,
  kept_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (name, key)
);
ALTER TABLE public.kept_answers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.kept_answers FROM PUBLIC, anon, authenticated;
SELECT public.audit_register('kept_answers', 'Kept answers', 'Settings', '{}', 'none',
  p_reason => 'Worked out from other tables and made again whenever one of them changes; the changes are in those tables'' own history.');

-- The tables a function reads: the ones its body names, and the bodies of the functions it names, and so on. A word too many (a
-- comment's) only makes the copy again too soon. NULL is an answer that may not be kept: somewhere in there it asks who is
-- calling, puts its SQL together as it runs, or reads what carries no stamp here (a view, another schema).
CREATE OR REPLACE FUNCTION public.tables_read_by(p_function name)
 RETURNS text[]
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  WITH RECURSIVE reached(name) AS (
    SELECT p_function
    UNION
    SELECT q.proname
      FROM reached r
      JOIN pg_proc p ON p.pronamespace = 'public'::regnamespace AND p.proname = r.name
     CROSS JOIN LATERAL regexp_split_to_table(lower(p.prosrc), '[^a-z0-9_]+') AS w(word)
      JOIN pg_proc q ON q.pronamespace = 'public'::regnamespace AND q.proname = w.word::name
  ), bodies AS (
    SELECT lower(p.prosrc) AS body
      FROM reached r
      JOIN pg_proc p ON p.pronamespace = 'public'::regnamespace AND p.proname = r.name
  ), named AS (
    SELECT DISTINCT c.relname::text AS name, c.relkind IN ('r', 'p') AS stamped
      FROM bodies b
     CROSS JOIN LATERAL regexp_split_to_table(b.body, '[^a-z0-9_]+') AS w(word)
      JOIN pg_class c ON c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm', 'f') AND c.relname = w.word::name
  )
  SELECT array_agg(n.name ORDER BY n.name)
    FROM named n
   WHERE NOT EXISTS (SELECT 1 FROM bodies b
                      WHERE b.body ~ '\m(auth|storage|vault|realtime|cron|net)\.|current_setting|current_user|session_user|\mexecute\M')
  HAVING bool_and(n.stamped);
$function$;

-- How those tables stand, and every function of ours: of each, its rows and the numbers of the transactions that wrote them. A
-- number never comes back once it is gone, so the same stamp is the same rows. NULL when a table is there no more.
CREATE OR REPLACE FUNCTION public.tables_stamp(p_tables text[])
 RETURNS text
 LANGUAGE plpgsql
 STABLE STRICT
 SET search_path TO 'public'
AS $function$
DECLARE
  v_table text;
  v_one   text;
  v_stamp text;
BEGIN
  SELECT concat_ws('.', count(*), sum(hashint8extended(p.xmin::text::bigint, 0))) INTO v_stamp
    FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace;
  FOREACH v_table IN ARRAY p_tables LOOP
    IF to_regclass(format('public.%I', v_table)) IS NULL THEN RETURN NULL; END IF;
    EXECUTE format('SELECT concat_ws(''.'', count(*), sum(hashint8extended(xmin::text::bigint, 0))) FROM public.%I', v_table) INTO v_one;
    v_stamp := concat_ws('|', v_stamp, v_one);
  END LOOP;
  RETURN md5(v_stamp);
END
$function$;

-- ── 3. The Arena's booths ───────────────────────────────────────────────────────────────────────────────────────────────
-- member_arena_booth_history_for_staff's answer: the copy while its stamp stands, else worked out and kept. Everybody's brand
-- weeks are in it, so only a function that has asked who is reading, and cuts them to that person, may call this.
CREATE OR REPLACE FUNCTION public.arena_booths_kept(p_sub_department uuid, p_scheme uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_key     text := concat_ws('|', p_sub_department, p_scheme);
  -- The answer turns on the office's day too: a weekend is ranked once it is over.
  v_today   text := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date::text;
  v_sources text[];
  v_stamp   text;
  v_answer  jsonb;
  v_waited  boolean := false;
BEGIN
  LOOP
    SELECT k.sources, k.stamp INTO v_sources, v_stamp FROM public.kept_answers k WHERE k.name = 'arena_booths' AND k.key = v_key;
    IF v_stamp = concat(v_today, ' ', public.tables_stamp(v_sources)) THEN
      SELECT k.answer INTO v_answer FROM public.kept_answers k WHERE k.name = 'arena_booths' AND k.key = v_key AND k.stamp = v_stamp;
      IF FOUND THEN RETURN v_answer || jsonb_build_object('asOf', now()); END IF;
    END IF;
    EXIT WHEN v_waited;
    -- One makes it; whoever asks meanwhile waits for that one and looks again.
    PERFORM pg_advisory_xact_lock(hashtextextended('arena_booths|' || v_key, 0));
    v_waited := true;
  END LOOP;

  v_sources := public.tables_read_by('member_arena_booth_history_for_staff');
  -- The stamp BEFORE the answer: what changes in between makes the copy old at once, never one that looks new.
  v_stamp := v_today || ' ' || public.tables_stamp(v_sources);
  v_answer := public.member_arena_booth_history_for_staff(p_sub_department, p_scheme);
  -- A reader who may write nothing (an AI's key) is answered and keeps nothing.
  IF v_stamp IS NOT NULL AND NOT current_setting('transaction_read_only')::boolean THEN
    INSERT INTO public.kept_answers (name, key, stamp, sources, answer) VALUES ('arena_booths', v_key, v_stamp, v_sources, v_answer)
    ON CONFLICT (name, key) DO UPDATE SET stamp = excluded.stamp, sources = excluded.sources, answer = excluded.answer, kept_at = now();
  END IF;
  RETURN v_answer;
END
$function$;

-- What the app asks: one's own booths; a person's, for the Principal viewing them (p_staff); the whole sub-department's, for the
-- Principal (p_whole). Who may is asked first, at every read, by the functions member_arena_booth_history,
-- member_principal_arena_booth_history and member_principal_department_booth_history ask.
CREATE OR REPLACE FUNCTION public.member_arena_booths(p_sub_department uuid, p_staff uuid DEFAULT NULL, p_whole boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_scheme uuid;
  v_whose  uuid;
  v_booths jsonb;
BEGIN
  IF p_whole THEN
    v_scheme := public.member_principal_department_scheme(p_sub_department);
  ELSIF p_staff IS NOT NULL THEN
    v_scheme := public.member_principal_context(p_staff, p_sub_department);
    v_whose := p_staff;
  ELSE
    v_scheme := public.member_arena_scheme(p_sub_department);
    v_whose := public.member_staff_id();
  END IF;
  v_booths := public.arena_booths_kept(p_sub_department, v_scheme);
  -- The brand weeks of the person read, and of nobody else; of a whole sub-department, nobody's.
  RETURN v_booths || jsonb_build_object('weeks', coalesce((SELECT jsonb_agg(x.w ORDER BY x.ord)
    FROM jsonb_array_elements(coalesce(v_booths->'weeks', '[]'::jsonb)) WITH ORDINALITY x(w, ord)
   WHERE x.w->>'staffId' = v_whose::text), '[]'::jsonb));
END
$function$;

REVOKE ALL ON FUNCTION public.tables_read_by(name) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.tables_stamp(text[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.arena_booths_kept(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.member_arena_booths(uuid, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tables_read_by(name) TO service_role;
GRANT EXECUTE ON FUNCTION public.tables_stamp(text[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.arena_booths_kept(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.member_arena_booths(uuid, uuid, boolean) TO authenticated, service_role;
