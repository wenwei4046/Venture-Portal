-- THE MONTH'S COMMISSION IS WORKED OUT WHEN SOMETHING CHANGED, NOT AT EVERY OPENING (2027-01-02, PR 7c of the database's
-- lightening). No figure changes.
--
-- Whoever opened Today or My income had Comm Cal's engine work out the whole sub-department's month again, out of 37 reads,
-- for one person's line of it: 466 times on Tue 29 Dec and 748 times on Sat 26 Dec. By those two days' own bills, two or
-- three in every four of them asked when nothing had changed since somebody before them.
--
-- The engine stays where it is, in the portal (lib/commission). What it made of a month, everybody's, is kept in kept_answers
-- (mig 20270103040000) under a stamp: how every table it reads stood BEFORE it read them, which build of the portal worked it
-- out, and the office's day. commission_month_kept() hands over one person's part while that stamp still holds, and else says
-- under which stamp a new one may be kept; commission_month_keep() keeps it. A bill, a rate, a rank, a name that changed, a
-- new version of the portal or a new day: worked out again.
--
-- Everybody's commission is in it, so both are the server's alone, which asks first whose month the caller may read
-- (member_income_context, as before). To undo: revert the app's commit; the functions may stay, and nothing asks them.

-- {} : not to be kept. {stamp, tables} : to be worked out, and kept under that. {kept} : {one: that person's part, null when
-- they have none}, or null for a month with nothing imported.
-- `p_tables` are the ones the engine reads itself, `p_functions` the functions it asks: what those read is taken out of their
-- bodies each time a month is worked out (tables_read_by), so one that starts to read another table is followed.
CREATE OR REPLACE FUNCTION public.commission_month_kept(p_sub_department uuid, p_month date, p_build text, p_tables text[], p_functions text[], p_staff uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
DECLARE
  v_today    text := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date::text;
  v_kept     public.kept_answers;
  v_tables   text[] := p_tables;
  v_function name COLLATE "C";
  v_reads    text[];
  v_stamp    text;
BEGIN
  IF coalesce(p_build, '') = '' THEN RETURN '{}'::jsonb; END IF;
  SELECT * INTO v_kept FROM public.kept_answers k WHERE k.name = 'commission_month' AND k.key = concat_ws('|', p_sub_department, p_month);
  IF v_kept.stamp = concat_ws(' ', p_build, v_today, public.tables_stamp(v_kept.sources)) THEN
    RETURN jsonb_build_object('kept', CASE WHEN jsonb_typeof(v_kept.answer) = 'object' THEN jsonb_build_object('one', v_kept.answer -> p_staff::text) END);
  END IF;
  FOREACH v_function IN ARRAY p_functions LOOP
    v_reads := public.tables_read_by(v_function);
    -- One that asks who is calling, or cannot be read: nothing made with it may be kept.
    IF v_reads IS NULL THEN RETURN '{}'::jsonb; END IF;
    v_tables := v_tables || v_reads;
  END LOOP;
  SELECT array_agg(DISTINCT t ORDER BY t) INTO v_tables FROM unnest(v_tables) AS t;
  v_stamp := public.tables_stamp(v_tables);
  IF v_stamp IS NULL THEN RETURN '{}'::jsonb; END IF;
  RETURN jsonb_build_object('stamp', concat_ws(' ', p_build, v_today, v_stamp), 'tables', v_tables);
END
$function$;

-- `p_people`: each person's part under their id, or null for a month with nothing imported.
CREATE OR REPLACE FUNCTION public.commission_month_keep(p_sub_department uuid, p_month date, p_stamp text, p_tables text[], p_people jsonb)
 RETURNS void
 LANGUAGE sql
 SET search_path TO 'public'
AS $function$
  INSERT INTO public.kept_answers (name, key, stamp, sources, answer)
  VALUES ('commission_month', concat_ws('|', p_sub_department, p_month), p_stamp, p_tables, coalesce(p_people, 'null'::jsonb))
  ON CONFLICT (name, key) DO UPDATE SET stamp = EXCLUDED.stamp, sources = EXCLUDED.sources, answer = EXCLUDED.answer, kept_at = now();
$function$;

REVOKE ALL ON FUNCTION public.commission_month_kept(uuid, date, text, text[], text[], uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.commission_month_keep(uuid, date, text, text[], jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.commission_month_kept(uuid, date, text, text[], text[], uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.commission_month_keep(uuid, date, text, text[], jsonb) TO service_role;
