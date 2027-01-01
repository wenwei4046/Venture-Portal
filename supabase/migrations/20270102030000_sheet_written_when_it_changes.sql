-- A SHOWROOM'S SHEET IS GONE THROUGH WHEN SOMETHING CHANGED (2027-01-02, PR 4 of the database's lightening — Loo: "do pr 4").
--
-- Every 5 minutes each Google Sheet branch's whole sheet is held against its visits, row by row: on the night of 2027-01-01 7% of
-- the database's time, 810 ms a sheet and each of its rows locked. In the week before, 36 of some 4,000 reads had anything to write.
--
-- 1. report_sheet_save, for the server's own read: one mark over everything the rows are decided by — the sheet's rows, the
--    branch's outlets, the showroom link's first day, whose phone in Lead View each is, and the branch's visits as they stand. It is
--    kept only when a read had nothing to write; the same mark again has nothing to write either, and gets the same answer. So a
--    visit corrected or deleted by hand, a customer who gives their phone later and a showroom that changes to its link are seen at
--    the next read, as before — the sheet's words alone would have left them until the sheet changed. Whole once a day all the same.
--    Sync now, which a person presses, is always whole.
-- 2. The audit keeps no line of when a sheet was last looked at: 12,829 of the table's 12,833 lines said nothing else. What a person
--    changes on a branch, and a sheet that cannot be read, are kept as before. The old lines stay.
--
-- PRODUCTION's report_sheet_save: md5 f5dbd8ad1ab9560215eaa51e6909c194, = mig 20270101100000's; three places swapped, each found
-- once. To undo: the three taken out again; the column may stay.

ALTER TABLE public.report_branches ADD COLUMN IF NOT EXISTS sheet_seen jsonb;
COMMENT ON COLUMN public.report_branches.sheet_seen IS
  'The server''s last whole read of the sheet that had nothing to write (report_sheet_save): {mark, at, answer}. Null after one that wrote, or a person''s.';

DO $do$
DECLARE
  v_def text := replace(pg_get_functiondef('public.report_sheet_save(text, text, jsonb, text)'::regprocedure), E'\r\n', E'\n');
  s record;
BEGIN
  IF position('sheet_seen' IN v_def) > 0 THEN RETURN; END IF;
  FOR s IN SELECT * FROM (VALUES
($a$  v_link date;
BEGIN
$a$,
$b$  v_link date;
  v_mark text;
BEGIN
$b$),
($a$           WHERE NOT c.is_test AND length(coalesce(c.phone, '')) >= 9
           ORDER BY c.phone, c.last_at DESC NULLS LAST) x;
$a$,
$b$           WHERE NOT c.is_test AND length(coalesce(c.phone, '')) >= 9
             AND c.phone IN (SELECT public.lead_phone_digits(r -> 'p' ->> 'phone') FROM jsonb_array_elements(p_rows) r)
           ORDER BY c.phone, c.last_at DESC NULLS LAST) x;

  -- Everything the rows below are decided by, as one mark (20270102030000). What it was when the server's read last had nothing to write: nothing to write now
  -- either, and the same answer. Something new the loop looks at goes into the mark too. Whole once a day all the same.
  IF v_cron THEN
    v_mark := md5(concat_ws('|', md5(p_rows::text), v_b.outlet_ids::text, coalesce(v_link::text, '-'), md5(v_contacts::text),
      (SELECT md5(string_agg(v::text, '|' ORDER BY v.id)) FROM lead_visits v WHERE v.outlet_id = ANY (v_b.outlet_ids))));
    IF v_b.sheet_seen ->> 'mark' = v_mark AND (v_b.sheet_seen ->> 'at')::timestamptz > now() - interval '1 day' THEN
      UPDATE report_branches SET sheet_synced_at = now(), sheet_tried_at = now(), sheet_sync_error = '' WHERE id = p_branch;
      RETURN v_b.sheet_seen -> 'answer';
    END IF;
  END IF;
$b$),
($a$         sheet_rows = jsonb_array_length(p_rows) WHERE id = p_branch;
$a$,
$b$         sheet_rows = jsonb_array_length(p_rows),
         sheet_seen = CASE WHEN v_cron AND v_added + v_updated = 0 THEN jsonb_build_object('mark', v_mark, 'at', now(),
           'answer', jsonb_build_object('added', v_added, 'updated', v_updated, 'unchanged', v_same, 'failed', v_failed)) END
   WHERE id = p_branch;
$b$)) AS x(old, new) LOOP
    IF (length(v_def) - length(replace(v_def, s.old, ''))) / length(s.old) <> 1 THEN
      RAISE EXCEPTION 'report_sheet_save is not the body this migration was written for — compare it with production first';
    END IF;
    v_def := replace(v_def, s.old, s.new);
  END LOOP;
  EXECUTE v_def;
END
$do$;

DO $do$
BEGIN
  IF to_regclass('public.audit_tables') IS NULL THEN RETURN; END IF; -- the SQL tests' database
  UPDATE public.audit_tables SET ignore_columns = ARRAY(SELECT DISTINCT x FROM unnest(ignore_columns || ARRAY['sheet_synced_at', 'sheet_tried_at', 'sheet_rows', 'sheet_seen']) x)
   WHERE table_name = 'report_branches' AND NOT (ARRAY['sheet_synced_at', 'sheet_tried_at', 'sheet_rows', 'sheet_seen'] <@ ignore_columns);
END
$do$;
