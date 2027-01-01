-- A customer a salesperson corrects stays one visit (2027-01-01 — found while planning the visit link's "为什么"; the owner, shown it: "all folow your
-- recommeded"). A showroom's Google Sheet still sends the days before its link's first, and report_sheet_save knows a visit by its day, phone and
-- name: one of them whose phone, name or day was corrected by the link was a stranger to the sheet, which added it again five minutes later —
-- the same customer counted twice. lead_visits.sheet_key keeps what the sheet calls it, from the first time a salesperson saves it.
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

ALTER TABLE public.lead_visits ADD COLUMN IF NOT EXISTS sheet_key text;
CREATE INDEX IF NOT EXISTS lead_visits_sheet_key ON public.lead_visits (sheet_key) WHERE sheet_key IS NOT NULL;

-- The day, phone and name, as report_sheet_save holds two rows against each other.
CREATE OR REPLACE FUNCTION public.showroom_log_sheet_key(p_day date, p_phone text, p_name text)
RETURNS text LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT to_char(p_day, 'YYYY-MM-DD') || '|' || coalesce(p_phone, '') || '|' || regexp_replace(lower(coalesce(p_name, '')), '[^a-z0-9]', '', 'g')
$$;
REVOKE ALL ON FUNCTION public.showroom_log_sheet_key(date, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.showroom_log_sheet_key(date, text, text) TO service_role;

SELECT pg_temp.swap_n('public.showroom_log_save(text,text,uuid,jsonb)'::regprocedure,
  $q$    outlet_id = v_outlet, visit_on = v_day, staff_id = v_who.id,$q$,
  $q$    sheet_key = CASE WHEN v_old.id IS NOT NULL AND v_old.staff_id IS NULL THEN showroom_log_sheet_key(v_old.visit_on, v_old.phone, v_old.name) ELSE sheet_key END,
    outlet_id = v_outlet, visit_on = v_day, staff_id = v_who.id,$q$);

-- Two lookups, each by its own index: this runs for every row of every sheet, every five minutes (one OR of the two took ten times as long).
SELECT pg_temp.swap_n('public.report_sheet_save(text,text,jsonb,text)'::regprocedure,
  $q$             FROM lead_visits v WHERE v.outlet_id = ANY (v_b.outlet_ids) AND v.visit_on = (p ->> 'visitOn')::date AND v.deleted_at IS NULL AND coalesce(v.phone, '') = v_phone
              AND regexp_replace(lower(coalesce(v.name, '')), '[^a-z0-9]', '', 'g') = regexp_replace(lower(coalesce(p ->> 'name', '')), '[^a-z0-9]', '', 'g'))) THEN$q$,
  $q$             FROM (SELECT v.id, v.staff_id FROM lead_visits v WHERE v.outlet_id = ANY (v_b.outlet_ids) AND v.visit_on = (p ->> 'visitOn')::date AND v.deleted_at IS NULL AND coalesce(v.phone, '') = v_phone
              AND regexp_replace(lower(coalesce(v.name, '')), '[^a-z0-9]', '', 'g') = regexp_replace(lower(coalesce(p ->> 'name', '')), '[^a-z0-9]', '', 'g')
              UNION SELECT v.id, v.staff_id FROM lead_visits v WHERE v.sheet_key = showroom_log_sheet_key((p ->> 'visitOn')::date, v_phone, p ->> 'name') AND v.outlet_id = ANY (v_b.outlet_ids) AND v.deleted_at IS NULL) v)) THEN$q$);

NOTIFY pgrst, 'reload schema';
COMMIT;
