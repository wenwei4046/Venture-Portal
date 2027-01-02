-- OF TWO TABLES THE AUDIT LOG KEEPS WHAT A PERSON CHANGED (2027-01-02, PR 9 of the database's lightening — Loo: "2. ok").
--
-- A customer of Lead View's and a branch of Sales and Marketing's report are written by machines all day: Meta's webhooks, the
-- 5-minute check, the sheets. 113,145 of the two tables' 113,979 lines are theirs, some 200 MB of a log of 318: that a message came, was
-- delivered, was read; that a sheet was looked at. Each is a whole copy of the customer, twice. What a message said is in the chat.
--
-- They are now recorded as the CRM's customers always were (mode 'people', 20261008190000): a signed-in person's change, whole, who and
-- when, before and after; a machine's not at all, so a message that comes in writes its row and nothing beside it. What columns are
-- kept, and who may read them, is as it was. The lines already there stay: what becomes of them is its own step.
--
-- To undo: the same with 'all'.

DO $do$
DECLARE
  t text;
BEGIN
  IF to_regclass('public.audit_tables') IS NULL THEN RETURN; END IF; -- the SQL tests' database
  FOREACH t IN ARRAY ARRAY['lead_contacts', 'report_branches'] LOOP
    UPDATE public.audit_tables SET mode = 'people' WHERE table_name = t AND mode = 'all';
    IF FOUND THEN PERFORM public.audit_attach(t); END IF;
  END LOOP;
END
$do$;
