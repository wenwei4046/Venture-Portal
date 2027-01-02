-- THE OLD WAY THE CRM'S NUMBER MOVED IS CLOSED (2027-01-02, PR 5's second half — Loo: "6, can close").
--
-- Since 20270103010000 the database tells a login that its number moved; until then the Revenue app listened to crm_contacts itself, for
-- which Supabase asked the database nine times a second whether anything in the table had changed. The table stayed published for the
-- pages that were open then. Seen on production the same day: nobody has listened since 04:16, and the new way moved the number of
-- everybody who was told while their app was open, within 0.7 s.
--
-- The table leaves the publication, which is empty again as it was until 2026-10-14. No row, no column and no right of the table's is
-- touched. To undo: ALTER PUBLICATION supabase_realtime ADD TABLE public.crm_contacts.

DO $do$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'crm_contacts') THEN
    ALTER PUBLICATION supabase_realtime DROP TABLE public.crm_contacts;
  END IF;
END
$do$;
