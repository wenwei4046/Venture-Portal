-- THE AUDIT LOG'S OLD LINES THAT NO PERSON WROTE LEAVE THE DATABASE: THEY ARE IN R2 (2027-01-02, PR 9 of the database's lightening —
-- Loo: "3. can": moved, not deleted).
--
-- 113,166 lines of Lead View's customers and the report's branches, written by machines before 20270103090000 stopped recording them:
-- some 200 MB of a log of 318. Copied by scripts/audit-to-r2.mjs into 13 files of the private bucket (`audit-archive/2027-01-02/`), then
-- held against the database line by line, letter by letter (--check). Each call below is one of those files: it takes out what the file
-- holds, and stops if that is not the number of lines it finds. A line of a person's is never touched, nor another table's.
--
-- To read one again: node --env-file=.env.local scripts/audit-to-r2.mjs --row <row key>. To put them back: each line of a file is a row's
-- own text, ('(' || line || ')')::<a row of those columns>, INSERT … OVERRIDING SYSTEM VALUE.
--
-- On production it ran file by file, each in a transaction of its own with a breath between them, so that nobody waited.

CREATE OR REPLACE FUNCTION pg_temp.leave(p_table text, p_first bigint, p_last bigint, p_lines integer) RETURNS integer LANGUAGE plpgsql AS $fn$
DECLARE
  v_left integer;
BEGIN
  IF to_regclass('public.audit_events') IS NULL THEN RETURN 0; END IF; -- the SQL tests' database
  DELETE FROM public.audit_events WHERE table_name = p_table AND actor_id IS NULL AND id BETWEEN p_first AND p_last;
  GET DIAGNOSTICS v_left = ROW_COUNT;
  -- None: another database, or they have left already.
  IF v_left NOT IN (0, p_lines) THEN
    RAISE EXCEPTION '% lines of % from % to %, and its file in R2 holds %: nothing is taken out', v_left, p_table, p_first, p_last, p_lines;
  END IF;
  RETURN v_left;
END
$fn$;

SELECT pg_temp.leave('lead_contacts', 7661, 47715, 10000); -- lead_contacts/001.csv.gz
SELECT pg_temp.leave('lead_contacts', 47716, 61980, 10000); -- lead_contacts/002.csv.gz
SELECT pg_temp.leave('lead_contacts', 61981, 96935, 10000); -- lead_contacts/003.csv.gz
SELECT pg_temp.leave('lead_contacts', 96942, 111660, 10000); -- lead_contacts/004.csv.gz
SELECT pg_temp.leave('lead_contacts', 111661, 132297, 10000); -- lead_contacts/005.csv.gz
SELECT pg_temp.leave('lead_contacts', 132298, 147296, 10000); -- lead_contacts/006.csv.gz
SELECT pg_temp.leave('lead_contacts', 147297, 157296, 10000); -- lead_contacts/007.csv.gz
SELECT pg_temp.leave('lead_contacts', 157297, 167296, 10000); -- lead_contacts/008.csv.gz
SELECT pg_temp.leave('lead_contacts', 167297, 177862, 10000); -- lead_contacts/009.csv.gz
SELECT pg_temp.leave('lead_contacts', 177863, 190943, 10000); -- lead_contacts/010.csv.gz
SELECT pg_temp.leave('lead_contacts', 190944, 191317, 327); -- lead_contacts/011.csv.gz
SELECT pg_temp.leave('report_branches', 84683, 135300, 10000); -- report_branches/001.csv.gz
SELECT pg_temp.leave('report_branches', 135301, 190343, 2839); -- report_branches/002.csv.gz
