-- LEAD VIEW'S 5-MINUTE CHECK READS WHAT IT NEEDS (2027-01-02, PR 3 of the database's lightening — Loo: "no need wait for
-- wednesday, can do directly"). No answer changes: two indexes, and one word in one function.
--
-- Every 5 minutes each Page's newest 300 chats are held against Messenger's. On 2027-01-01 `lead_sync_check` alone took 11% of
-- the database's time: 550 ms and 74,000 pages a call. It was not the messages. Nothing finds a chat by its Page and the
-- customer's number there: the one index that holds the number starts with the brand, so the whole of it was read for each of
-- the 300. Two more of the same rounds read far more than they use.
--
-- 1. lead_contacts_page_external: a chat by its Page and the number. For lead_sync_check, lead_sync_unread, lead_sync_comments,
--    lead_ingest_receipts and lead_comment_to_chat; none of them changes.
-- 2. lead_messages_to_keep: the files still without a copy of ours. There are next to none at any time (none that night), and
--    every message was read to learn it (lead_media_to_keep, 80 ms).
-- 3. lead_follow_up_due worked every customer out again for each reply template, ten of them that night: the planner takes the
--    templates first. Who is due (its `s`) is MATERIALIZED now, which is once; the templates are looked at after it.
--
-- PRODUCTION's lead_follow_up_due: md5 c7fe3a7d1cf096837796e36633d286a2, = mig 20261223040000's. To undo: DROP INDEX for 1 and
-- 2, the word taken out again for 3.

CREATE INDEX IF NOT EXISTS lead_contacts_page_external ON public.lead_contacts (page_id, external_id);

CREATE INDEX IF NOT EXISTS lead_messages_to_keep ON public.lead_messages (created_at)
  WHERE media_path IS NULL AND (media_url IS NOT NULL OR media_id IS NOT NULL);

DO $do$
DECLARE
  v_def text := replace(pg_get_functiondef('public.lead_follow_up_due(timestamptz, uuid)'::regprocedure), E'\r\n', E'\n');
  v_old text := E'\n  ), s as (\n';
  v_new text := E'\n  ), s as materialized (\n';
BEGIN
  IF position(v_new IN v_def) > 0 THEN RETURN; END IF;
  IF (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 THEN
    RAISE EXCEPTION 'lead_follow_up_due is not the body this migration was written for — compare it with production first';
  END IF;
  EXECUTE replace(v_def, v_old, v_new);
END
$do$;
