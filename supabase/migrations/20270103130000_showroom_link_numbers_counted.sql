-- ═══ The showrooms' link: a number tried is a number counted (2 Jan 2027) ═══
-- The link has no password, shows a customer's phone by its last four alone, and logs the same number once a day ("This number is already logged
-- that day"). That refusal is an answer. Whoever wrote one number after another on a visit, with those four at the end, was told when it was
-- somebody's: the whole of it, from a page that never shows it. Found in the review of the link's Calendar; it has been so since 31 December.
-- Now every new number written by the link counts, a showroom at a time: forty in an hour, two hundred in a day (the busiest day a showroom has
-- had is nineteen visits). Beyond that nobody is told anything of a number, whether it is there or not; a visit without one is logged as ever.
-- Four known digits leave some nineteen thousand numbers: three months of trying, two hundred changed visits a day for everybody to see.
--
-- And a visit that is not theirs is refused, whoever wrote it. Of one with no salesperson's id, a sheet's or Lead View's, "is it mine?" came back
-- neither yes nor no, and the refusal never fired: whoever had such a visit's id could have written over it. The page hands nobody such an id.
BEGIN;

CREATE OR REPLACE FUNCTION pg_temp.swap_n(p_sig regprocedure, p_old text, p_new text, p_times integer DEFAULT 1)
RETURNS void LANGUAGE plpgsql AS $fn$
DECLARE
  v_src text := (SELECT prosrc FROM pg_proc WHERE oid = p_sig);
  v_n   integer;
BEGIN
  IF strpos(v_src, p_new) > 0 THEN RETURN; END IF;
  v_n := (length(v_src) - length(replace(v_src, p_old, ''))) / length(p_old);
  IF v_n <> p_times THEN
    RAISE EXCEPTION '%: its statement is there % times, not % — production changed since this migration was written', p_sig, v_n, p_times;
  END IF;
  EXECUTE replace(pg_get_functiondef(p_sig), p_old, p_new);
END
$fn$;

CREATE TABLE IF NOT EXISTS public.showroom_log_numbers (
  branch text NOT NULL REFERENCES public.showroom_log_shops (id) ON DELETE CASCADE,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS showroom_log_numbers_when ON public.showroom_log_numbers (branch, at);
ALTER TABLE public.showroom_log_numbers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.showroom_log_numbers FROM PUBLIC, anon, authenticated;
SELECT public.audit_register('showroom_log_numbers', 'Showroom visit link: numbers written', 'Marketing', '{}', 'none',
  p_reason => 'When a number was written on a showroom''s link, never which: counted for a day, then gone. The visit it was written on is kept with its changes.');

-- One more, or too many. Its caller holds the showroom's lock.
CREATE OR REPLACE FUNCTION public.showroom_log_number_counted(p_branch text)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM showroom_log_numbers WHERE branch = p_branch AND at < now() - interval '1 day';
  IF (SELECT count(*) >= 200 OR count(*) FILTER (WHERE at > now() - interval '1 hour') >= 40 FROM showroom_log_numbers WHERE branch = p_branch) THEN
    RAISE EXCEPTION 'Too many phone numbers just now. Log the visit without one, and add it later.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO showroom_log_numbers (branch) VALUES (p_branch);
END $$;
REVOKE ALL ON FUNCTION public.showroom_log_number_counted(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.showroom_log_number_counted(text) TO service_role;

-- Before the number is looked for, and after everything else the form is asked: a form that is not finished is told so whatever the number is.
SELECT pg_temp.swap_n('public.showroom_log_save(text,text,uuid,jsonb)'::regprocedure,
  $q$  -- The same customer, the same day, at the same showroom: one visit, whoever served.
  IF v_phone <> '' THEN
$q$,
  $q$  -- The same customer, the same day, at the same showroom: one visit, whoever served.
  IF v_phone <> '' THEN
    IF v_phone IS DISTINCT FROM v_old.phone THEN PERFORM showroom_log_number_counted(b.id); END IF;
$q$);

SELECT pg_temp.swap_n('public.showroom_log_mine(public.lead_visits,public.showroom_log_staff,uuid[])'::regprocedure,
  $q$(v.staff_id = s.id OR (v.staff_id IS NULL$q$, $q$(coalesce(v.staff_id = s.id, false) OR (v.staff_id IS NULL$q$);

COMMIT;
