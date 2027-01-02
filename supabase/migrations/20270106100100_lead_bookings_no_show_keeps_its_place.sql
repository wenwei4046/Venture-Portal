-- Lead View › Calendar: somebody said not to have come keeps their place in the hour (2 Jan 2027, found in the review of the showrooms' link).
-- Until now a no-show gave it away, and taking that back (Undo) asked nobody whether it was still free: five in an hour, one of them a no-show,
-- a sixth booked, the no-show undone, and the hour had six. "满了就不可以再约，由 database 检查": so the place goes with the booking until it is
-- cancelled or moved. Whoever comes late, or was marked wrongly, has it still. Goes with 20270106100000, before anybody books.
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

-- Who decides, and what the pages draw by.
SELECT pg_temp.swap_n('public.lead_slot_check(text,timestamptz,uuid)'::regprocedure, $q$b.state NOT IN ('cancelled', 'no_show')$q$, $q$b.state <> 'cancelled'$q$);
SELECT pg_temp.swap_n('public.lead_booking_places()'::regprocedure, $q$b.state NOT IN ('cancelled', 'no_show')$q$, $q$b.state <> 'cancelled'$q$);

COMMIT;

NOTIFY pgrst, 'reload schema';
