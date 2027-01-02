-- ============================================================================
-- 20270108140000_bills_by_the_week_sold.sql
-- Insight puts a bill of a fair longer than seven days in the week it was sold in (2027-01-02).
-- ============================================================================
--
-- The user: "它是跟着 fair 的嘛，就是哪一个 fair 落在哪一个星期，就跟着 fair 来算 week 1、week 2、week 3、week 4 … 只要那个跨度超过
-- 7 天 … 它就会变成算是这个 solo fair week 1 … 第二个星期 … 就是 week 2".
--
-- Insight's weeks (My sales orders, KPI items › By week) and My income's *Week N* read a bill's `week`, and that was the
-- week its fair OPENED in, however long the fair was open. 2990s' booth at Penang Waterfront ran 29 Oct – 31 Dec, so 76 of
-- December's bills, RM 285,675, stood under *30 Oct*, and weeks 1 to 4 were without them.
--
-- Now a bill of a fair of more than seven days is in the Monday–Sunday week it was sold in, as the Arena's boards read it
-- (20270108110000): the day of the fair the ERP names, else its order date; a bill keyed after the fair closed is in its last
-- week. A fair of seven days or fewer is the week it opens in, as before, and so is a bill with no fair the week it was
-- written in. The week only: no bill, amount, margin, KPI unit or month moves, and claims and brand weeks do not read it.
--
-- One statement swapped into each of the two books, PRODUCTION's bodies (md5 in the table below), refused if either changed.
-- Rollback, in words: the same swap the other way; comm_bill_week is then asked by nobody.
--
-- PGlite: tests/member-sql/validate-a-bill-says-its-own-deposit.mjs (the chain that makes production's two books, then this
-- migration verbatim, twice).

BEGIN;

-- The Friday that names a bill's week. TS reads what it answers; nothing else works one out.
CREATE OR REPLACE FUNCTION public.comm_bill_week(p_fair_start date, p_fair_end date, p_fair_day text, p_order_date date)
RETURNS date
LANGUAGE sql
STABLE
PARALLEL SAFE
AS $fn$
  SELECT date_trunc('week', (CASE WHEN p_fair_end - p_fair_start >= 7
    THEN LEAST(GREATEST(COALESCE(
           -- As text, and only once it reads as a day: one that does not is no day, and no error.
           CASE WHEN pg_input_is_valid(left(p_fair_day, 10), 'date') THEN
             CASE WHEN left(p_fair_day, 10)::date BETWEEN p_fair_start AND p_fair_end THEN left(p_fair_day, 10)::date END END,
           p_order_date), p_fair_start), p_fair_end)
    ELSE COALESCE(p_fair_start, p_order_date) END)::timestamp)::date + 4
$fn$;

COMMENT ON FUNCTION public.comm_bill_week(date, date, text, date) IS
  'The week a bill is in, named by its Friday (2027-01-02): the week its fair opens in; of a fair of more than seven days, the Monday–Sunday week it was sold in — the day of the fair the ERP names, else its order date. The Arena''s boards split a fair the same way (member_arena_booth_history_for_staff). Read by the two order books (20270108140000).';
REVOKE ALL ON FUNCTION public.comm_bill_week(date, date, text, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.comm_bill_week(date, date, text, date) TO service_role;

CREATE TEMP TABLE bill_week_fns (proc text PRIMARY KEY, written_from text NOT NULL, makes text NOT NULL) ON COMMIT DROP;
INSERT INTO bill_week_fns VALUES
  ('public.member_order_book_for_staff(uuid, uuid, date, date)', 'c2d9e0b33f2c3d18da6fb4475fb06ffc', '2dd3d3a1812e776ec83e1d2154c4e6a3'),
  ('public.member_principal_department_order_book(uuid, text, text)', 'fe3fd81c31b0292dba0b3c3ced7e1eb9', '7106781c54ec12d9a18e72212149d10f');

DO $$
DECLARE
  v_from constant text := $q$'week',(date_trunc('week',coalesce(ev.start_date,f.order_date))::date+4),$q$;
  v_to   constant text := $q$'week',public.comm_bill_week(ev.start_date,ev.end_date,so.raw->'fair'->>'fairDate',f.order_date),$q$;
  v_fn   record;
  v_def  text;
  v_md5  text;
BEGIN
  FOR v_fn IN SELECT * FROM bill_week_fns ORDER BY proc LOOP
    SELECT md5(replace(prosrc, E'\r', '')) INTO v_md5 FROM pg_proc WHERE oid = to_regprocedure(v_fn.proc);
    CONTINUE WHEN v_md5 = v_fn.makes;
    IF v_md5 IS DISTINCT FROM v_fn.written_from THEN
      RAISE EXCEPTION '% is md5 %, not the body this migration was written from', v_fn.proc, coalesce(v_md5, '(not there)');
    END IF;
    v_def := replace(pg_get_functiondef(to_regprocedure(v_fn.proc)), E'\r', '');
    EXECUTE replace(v_def, v_from, v_to);
    SELECT md5(replace(prosrc, E'\r', '')) INTO v_md5 FROM pg_proc WHERE oid = to_regprocedure(v_fn.proc);
    IF v_md5 IS DISTINCT FROM v_fn.makes THEN
      RAISE EXCEPTION 'Not the body this migration makes: % is md5 %', v_fn.proc, v_md5;
    END IF;
  END LOOP;
END $$;

COMMIT;
