-- 20270102231500_lead_data_center_gone.sql
-- 2027-01-02 — Lead View › Data Center is no page any more, nor AI Agent › Knowledge (Loo, of both: "this no more usefull, if ccurrent out ai agent got
-- tools to get info . may delete it … originally is set for ai agent to read it , now they read it direvt from marketing side").
--
-- 1. Its box goes from People › Permissions: lead.knowledge, View and Edit, which two titles had (Lead Department, Ultimate full access) and nobody of
--    their own. Lead View's other boxes are as they were, and so is every cell: nobody gains or loses anything but this page.
-- 2. The functions behind it go: twelve writes, six reads and their four helpers. Nothing else in the database calls one of them, and the app calls none
--    any more. Their text stays in the migrations that made them (the last: 20261016330000, 20261023200000, 20261023300000, 20261102140000,
--    20261211130000, with the page guards those add), which is where they come back from, should the page ever.
--
-- NOTHING KEPT THERE IS DELETED. The files stay in the bucket lead-data, and every table as it stands: lead_data_files, lead_data_folders,
-- lead_data_file_versions, lead_ai_knowledge, lead_ai_file_questions, lead_quick_replies (empty), lead_knowledge (empty). Their history stays in the
-- Audit log. What is done with the files is Loo's to say: 15 on this day, 4 of 2990s and 11 of Carres, which has no prices in the POS.
--
-- Safe to run twice. PGlite: tests/member-sql/validate-leads.mjs, at its end.

BEGIN;

-- ── 1. Its box ───────────────────────────────────────────────────────────────

DELETE FROM public.permission_template_tabs WHERE tab_id = 'lead.knowledge';
DELETE FROM public.user_permission_tabs WHERE tab_id = 'lead.knowledge';
DELETE FROM public.permission_page_tabs WHERE page IN ('/leads/knowledge');
DELETE FROM public.permission_tab_cells WHERE tab_id IN ('lead.knowledge');

-- ── 2. Its functions ─────────────────────────────────────────────────────────

DROP FUNCTION IF EXISTS public.lead_save_data_file(uuid, jsonb);
DROP FUNCTION IF EXISTS public.lead_remove_data_file(uuid);
DROP FUNCTION IF EXISTS public.lead_data_file_until(uuid, date);
DROP FUNCTION IF EXISTS public.lead_save_data_folder(uuid, jsonb);
DROP FUNCTION IF EXISTS public.lead_remove_data_folder(uuid);
DROP FUNCTION IF EXISTS public.lead_set_data_outlets(text, uuid, uuid[]);
DROP FUNCTION IF EXISTS public.lead_link_checked(uuid, text, integer, text);
DROP FUNCTION IF EXISTS public.lead_file_text(uuid, integer, text, integer, text);
DROP FUNCTION IF EXISTS public.lead_save_quick_replies(jsonb);
DROP FUNCTION IF EXISTS public.lead_quick_reply_used(uuid);
DROP FUNCTION IF EXISTS public.lead_save_knowledge(uuid, jsonb);
DROP FUNCTION IF EXISTS public.lead_remove_knowledge(uuid);

DROP FUNCTION IF EXISTS public.lead_data_files();
DROP FUNCTION IF EXISTS public.lead_data_folders();
DROP FUNCTION IF EXISTS public.lead_file_texts(uuid[]);
DROP FUNCTION IF EXISTS public.lead_link_text(uuid[]);
DROP FUNCTION IF EXISTS public.lead_quick_replies();
DROP FUNCTION IF EXISTS public.lead_knowledge();

DROP FUNCTION IF EXISTS public.lead_data_file_json(public.lead_data_files);
DROP FUNCTION IF EXISTS public.lead_data_chain(uuid);
DROP FUNCTION IF EXISTS public.lead_data_subtree(uuid);
DROP FUNCTION IF EXISTS public.lead_knowledge_tidy();

COMMIT;

NOTIFY pgrst, 'reload schema';
