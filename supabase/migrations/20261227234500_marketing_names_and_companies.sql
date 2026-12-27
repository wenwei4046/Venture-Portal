-- 20261227234500_marketing_names_and_companies.sql
-- 2026-12-27 — Marketing View v2, round 2: the companies one chooses from. The user, of his live test (point 9): "选公司：CMI 已停还在；The Cont
-- 改 The Conts；Ohana 要不要出现先问" — and of Ohana, asked: "no need".
--
--   mkt_subsidiaries.offered   false: nothing new is for it. CMI and Ohana to begin with.
--   mkt_sub_offer(sub, on)     a manager stops offering a company, or offers it again: in the Library, behind a company's dots.
--   mkt_offered()              the companies something new may be for, and the one place that says so: not set aside here, not dropped by
--                              Marketing, and not stopped by its own record (companies.is_active — CMI's still says it is active).
--   Lists one only picks from hold nothing else: New Task (and, offered or not, whose campaign, bill, task or minutes it is opened from), New
--   Campaign, a new bill. Those that hold what exists as well — the board, the Library, the quotations, the contents, the ideas, Tracking — say
--   `closed` of the others, and their pages leave those out where one picks. Nothing is refused: what exists of a company keeps its name, its page and its bills.
--
--   "The Conts": Marketing's list had copied Finance's name of it, "The Cont", as it was made (20261023214100). Finance's own
--   (companies.name), which its statements and invoices print, is Finance's to change.
--
-- Nine live functions change, one statement swapped in each of PRODUCTION's bodies (read 28 Dec 2026, 00:50 KL, after 20261227235000 and 20261227200200; md5(prosrc) without its CRs):
--   mkt_new_task(jsonb)          2746ebcbc013d3f416d33f8fb14aa708
--   mkt_campaign_kit(uuid)       93446f4a6c0bb15dfddfdde388f3b4c3   (as 20261227235000 left it)
--   mkt_bill_book()              27f95b208f6aaecf5e2adfb00a29fd0f
--   mkt_board_rows(date, date)   805fd5ada98b93f1d5d61bdbf34056d1   (as 20261227200200 left it, and the next)
--   mkt_tracking(date, date, text, jsonb) a09d17f1f9833cac6efc9ad2043614e1
--   mkt_lib_companies(uuid)      863c0639486655c08142ab340bfecad2
--   mkt_quote_book()             c0a40e0ae0f095076d5f7454e2574428   (production's copy has none of its migration's comments)
--   mkt_contents_list()          dff1dbb55cade456242fc9a13529a802
--   mkt_ideas_list()             48bb1634b74f856e2dfa08a10092619e
-- The app that runs now reads every one of them as before. Safe to run twice: a company offered again since stays so.
-- PGlite: tests/member-sql/validate-marketing-names-and-companies.mjs.

BEGIN;

CREATE OR REPLACE FUNCTION pg_temp.swap_check(p_sig regprocedure, p_old text, p_new text)
RETURNS void
LANGUAGE plpgsql AS $fn$
DECLARE
  v_src   text := (SELECT prosrc FROM pg_proc WHERE oid = p_sig);
  v_pat   text;
  v_found text;
  v_n     integer;
BEGIN
  IF strpos(v_src, p_new) > 0 THEN
    RETURN;  -- already swapped
  END IF;
  v_pat := regexp_replace(regexp_replace(p_old, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g'), '\s+', '\\s+', 'g');
  SELECT count(*) INTO v_n FROM regexp_matches(v_src, v_pat, 'g');
  IF v_n <> 1 THEN
    RAISE EXCEPTION '%: its statement is there % times, not once — production changed since this migration was written', p_sig, v_n;
  END IF;
  v_found := (regexp_match(v_src, '(' || v_pat || ')'))[1];
  EXECUTE replace(pg_get_functiondef(p_sig), v_found, p_new);
END
$fn$;

-- ── Which companies something new may be for ────────────────────────────────────────────────────────────────────────

DO $do$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'mkt_subsidiaries' AND column_name = 'offered') THEN
    ALTER TABLE public.mkt_subsidiaries ADD COLUMN offered boolean NOT NULL DEFAULT true;
    COMMENT ON COLUMN public.mkt_subsidiaries.offered IS 'False: nothing new is for it (mkt_offered). What exists of it stands.';
    -- CMI has stopped; Ohana, the user: "no need".
    UPDATE public.mkt_subsidiaries SET offered = false WHERE code IN ('CMI', 'OHN');
  END IF;
END
$do$;

CREATE OR REPLACE FUNCTION public.mkt_offered()
RETURNS SETOF uuid
LANGUAGE sql STABLE
SET search_path = public AS $fn$
  SELECT s.id FROM public.mkt_subsidiaries s LEFT JOIN public.companies c ON c.id = s.company_id
   WHERE s.active AND s.offered AND coalesce(c.is_active, true)
$fn$;
COMMENT ON FUNCTION public.mkt_offered() IS 'The companies something new may be for: not set aside (mkt_subsidiaries.offered), not dropped, not stopped by their own record. Marketing''s own functions ask it.';
REVOKE ALL ON FUNCTION public.mkt_offered() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_offered() TO service_role;

/* A manager's word on it. Kept in the company's history, as its name and its colour are (audit_changes over mkt_subsidiaries). */
CREATE OR REPLACE FUNCTION public.mkt_sub_offer(p_sub uuid, p_on boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_s public.mkt_subsidiaries;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'Which companies are offered is a manager''s to say.');
  IF p_on IS NULL THEN
    RAISE EXCEPTION 'Offer it, or not.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_s FROM public.mkt_subsidiaries WHERE id = p_sub AND active FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That company is not there any more.' USING ERRCODE = 'P0002';
  END IF;
  -- One stopped by its own record is in no list whatever is said here.
  IF p_on AND EXISTS (SELECT 1 FROM public.companies c WHERE c.id = v_s.company_id AND NOT c.is_active) THEN
    RAISE EXCEPTION '% has stopped by its own record in the portal.', v_s.name USING ERRCODE = '22023';
  END IF;
  UPDATE public.mkt_subsidiaries SET offered = p_on, updated_at = now() WHERE id = p_sub AND offered IS DISTINCT FROM p_on;
END
$fn$;
REVOKE ALL ON FUNCTION public.mkt_sub_offer(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_sub_offer(uuid, boolean) TO authenticated;

-- ── Its name ────────────────────────────────────────────────────────────────────────────────────────────────────────

UPDATE public.mkt_subsidiaries SET name = 'The Conts' WHERE code = 'CONTS' AND name = 'The Cont';

-- ── The lists one only picks from ───────────────────────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_new_task(jsonb)',
$q$FROM public.mkt_subsidiaries x WHERE x.active), '[]'::jsonb),$q$,
$q$FROM public.mkt_subsidiaries x
       WHERE x.id IN (SELECT public.mkt_offered())
          -- …and whose campaign or bill it is opened for: that task can be nobody else's. Whose task, or minutes, it is opened from as well: what
          -- was made for a company stays that company's.
          OR (x.active AND x.id IN (SELECT c.subsidiary_id FROM public.mkt_campaigns c WHERE c.id::text = lower(btrim(p_links ->> 'campaign')) AND c.deleted_at IS NULL
                                    UNION ALL
                                    SELECT d.subsidiary_id FROM public.mkt_sold d WHERE d.id::text = lower(btrim(p_links ->> 'sold')) AND d.deleted_at IS NULL
                                    UNION ALL
                                    SELECT p.subsidiary_id FROM public.mkt_projects p WHERE v_from <> '' AND (p.track_id = upper(v_from) OR p.id::text = lower(v_from)) AND p.deleted_at IS NULL
                                    UNION ALL
                                    SELECT p.subsidiary_id FROM public.mkt_minutes_links l JOIN public.mkt_projects p ON p.id = l.project_id AND p.deleted_at IS NULL
                                     WHERE l.minutes_id::text = lower(btrim(p_links ->> 'minutes'))
                                    UNION ALL
                                    SELECT c.subsidiary_id FROM public.mkt_campaign_links l JOIN public.mkt_campaigns c ON c.id = l.campaign_id AND c.deleted_at IS NULL
                                     WHERE l.minutes_id::text = lower(btrim(p_links ->> 'minutes'))))), '[]'::jsonb),$q$);

SELECT pg_temp.swap_check('public.mkt_campaign_kit(uuid)',
$q$ORDER BY s.sort_order, s.name) FROM public.mkt_subsidiaries s WHERE s.active), '[]'::jsonb),$q$,
$q$ORDER BY s.sort_order, s.name) FROM public.mkt_subsidiaries s WHERE s.id IN (SELECT public.mkt_offered())), '[]'::jsonb),$q$);

-- A bill of one that is not offered any more keeps it in the book; `group` says a new one may be made for it.
SELECT pg_temp.swap_check('public.mkt_bill_book()',
$q$'group', x.company_id IS NOT NULL)
                                        ORDER BY x.sort_order, lower(x.name))
                         FROM public.mkt_subsidiaries x
                        WHERE (x.active AND x.company_id IS NOT NULL) OR x.id IN (SELECT l.co FROM lines l)), '[]'::jsonb),$q$,
$q$'group', x.company_id IS NOT NULL AND o.id IS NOT NULL)
                                        ORDER BY x.sort_order, lower(x.name))
                         FROM public.mkt_subsidiaries x LEFT JOIN public.mkt_offered() AS o(id) ON o.id = x.id
                        WHERE (o.id IS NOT NULL AND x.company_id IS NOT NULL) OR x.id IN (SELECT l.co FROM lines l)), '[]'::jsonb),$q$);

-- ── Those that hold what exists as well ─────────────────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_board_rows(date, date)',
$q$'emoji', x.emoji, 'client', x.company_id IS NULL, 'pic', x.pic_name,$q$,
$q$'emoji', x.emoji, 'client', x.company_id IS NULL, 'closed', x.id NOT IN (SELECT public.mkt_offered()), 'pic', x.pic_name,$q$);

SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$'name', x.name, 'active', x.active) ORDER BY x.sort_order, x.name)$q$,
$q$'name', x.name, 'active', x.active, 'closed', x.id NOT IN (SELECT public.mkt_offered())) ORDER BY x.sort_order, x.name)$q$);

SELECT pg_temp.swap_check('public.mkt_lib_companies(uuid)',
$q$'dot', s.dot, 'client', s.company_id IS NULL,$q$,
$q$'dot', s.dot, 'client', s.company_id IS NULL, 'closed', s.id NOT IN (SELECT public.mkt_offered()),$q$);

SELECT pg_temp.swap_check('public.mkt_quote_book()',
$q$'group', s.company_id IS NOT NULL, 'ar',$q$,
$q$'group', s.company_id IS NOT NULL, 'closed', s.id NOT IN (SELECT public.mkt_offered()), 'ar',$q$);

SELECT pg_temp.swap_check('public.mkt_contents_list()',
$q$jsonb_build_object('id', s.id, 'name', s.name, 'emoji', s.emoji) ORDER BY s.sort_order, s.name)$q$,
$q$jsonb_build_object('id', s.id, 'name', s.name, 'emoji', s.emoji, 'closed', s.id NOT IN (SELECT public.mkt_offered())) ORDER BY s.sort_order, s.name)$q$);

SELECT pg_temp.swap_check('public.mkt_ideas_list()',
$q$jsonb_build_object('id', s.id, 'name', s.name, 'emoji', s.emoji) ORDER BY s.sort_order, s.name)$q$,
$q$jsonb_build_object('id', s.id, 'name', s.name, 'emoji', s.emoji, 'closed', s.id NOT IN (SELECT public.mkt_offered())) ORDER BY s.sort_order, s.name)$q$);

NOTIFY pgrst, 'reload schema';

COMMIT;
