-- 20261227234000_marketing_bills_and_their_tasks.sql
-- 2026-12-27 — Marketing View v2, Billing, after Loo's own live test of it (16:45–17:17: his points 2, 6, 12 and 13), and what the review of 20261227224500 found.
--
--   1. WHAT FINANCE BILLED BY HAND. "Billing 12 月显示 RM 0，但 Finance 已手动开了 … Marketing Service invoice … 同公司同月已有 invoice 就显示，Submit 前提醒". The book says
--      them, as `own`, by company and month: a month's invoices billed as Marketing's (invoices.billing_mode = 'marketing_project': what Finance's import makes, and what they pick for
--      one they type) that are not voided and that no line of Marketing's is on — `typed` of their import's own preview (mkt_bill_import_preview). They are read, no more: nothing
--      counts them, nets them or ties them to a line ("leave it first").
--   2. A TASK AND THE LINE OF THE BILLING IT IS FOR: "Task page 要有 bill 的 link，已有的 task 也能连去 bill line". mkt_sold_task ties one that exists, takes it to another line or off its line;
--      mkt_task_bill is what a task's page asks, mkt_sold_tasks what a line asks: each its own company's alone. A recurring task is tied whole, by its series.
--   3. …OF ONE COMPANY, ON EVERY WAY THERE IS ("从 Billing 开 task 可以换公司，要锁住"): mkt_projects (sold_id, subsidiary_id) → mkt_sold (id, subsidiary_id).
--   4. THE TASKS OF A PRODUCT ARE CALLED IN FEW WORDS ("开出来的 task 名太长"): mkt_task_pack says what the line is for, and which one of how many each is.
--   5. A LINE SOLD AGAIN IS NOT SET GOING AS WELL. "Until stopped" picked on the old one from a page read before, or Undo of its cancel, and both were billed: mkt_sold_save, mkt_sold_restore
--      and mkt_sold_again refuse it by one rule (mkt_sold_once, PT409), and say which is the newer one (DETAIL: its id). A line knows since when it is stopped (mkt_sold.stopped_at): the same put
--      on the bill after that is this one sold again; one that was there before stood beside it, and holds nothing back.
--
-- Each function that was there starts from PRODUCTION's body (read 2026-12-27, md5(prosrc) without its CRs):
--   mkt_bill_book     27f95b20  1 and 5, two statements swapped
--   mkt_sold_save     a161f358  5, two swapped
--   mkt_sold_again    20261227224500's, as it was applied   5, one swapped
--   mkt_sold_restore  b675a09a  5
--   mkt_sold_task     0c6a3771  2
--   mkt_task_pack     9f435589  4
-- New: mkt_task_bill, mkt_sold_tasks — Marketing · Manage; mkt_sold_end, mkt_sold_same, mkt_sold_once, nobody's but these functions'; the trigger mkt_sold_stopped. No right given to
-- anybody new.
-- The app that runs until then asks what it asked, and is answered as it was. Safe to run twice. PGlite: tests/member-sql/validate-marketing-bill-ties.mjs.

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

-- ── 1. What Finance billed by hand ──────────────────────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_bill_book()',
$q$'lines', coalesce((SELECT jsonb_agg(l.line ORDER BY l.created_at, l.id) FROM lines l), '[]'::jsonb)));$q$,
$q$'lines', coalesce((SELECT jsonb_agg(l.line ORDER BY l.created_at, l.id) FROM lines l), '[]'::jsonb),
      -- Marketing's invoices that Finance made by hand, on no line of these (2026-12-27): whose, of which month, how much, how it stands. Read, and counted nowhere.
      'own', coalesce((SELECT jsonb_agg(jsonb_build_object('id', i.id, 'co', x.id, 'month', i.period_month, 'no', i.invoice_no, 'total', i.total_amount,
                                                           'is', CASE WHEN i.status::text = 'draft' THEN 'draft' WHEN i.status::text IN ('paid', 'paid_via_netting') THEN 'paid' ELSE 'sent' END)
                                        ORDER BY i.period_month, i.invoice_no, i.id)
                         FROM public.invoices i
                         JOIN public.mkt_subsidiaries x ON x.company_id = i.company_id
                        WHERE i.billing_mode::text = 'marketing_project' AND i.status::text <> 'voided' AND i.period_month BETWEEN v_from AND v_to
                          AND NOT EXISTS (SELECT 1 FROM public.mkt_bills b WHERE b.invoice_id = i.id)), '[]'::jsonb)));$q$);

-- ── 2, 3. A task and the line it is for ─────────────────────────────────────────────────────────────────────────────

-- Whoever ties a task to a line, or would move a task that is tied to another company: the two are of one company, or it is not done.
DO $do$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mkt_sold_own') THEN
    ALTER TABLE public.mkt_sold ADD CONSTRAINT mkt_sold_own UNIQUE (id, subsidiary_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'mkt_projects_sold_own') THEN
    ALTER TABLE public.mkt_projects ADD CONSTRAINT mkt_projects_sold_own FOREIGN KEY (sold_id, subsidiary_id) REFERENCES public.mkt_sold (id, subsidiary_id);
  END IF;
END
$do$;
COMMENT ON CONSTRAINT mkt_projects_sold_own ON public.mkt_projects IS 'A task tied to a line of the billing is of that line''s company (2026-12-27).';

-- The last month a line is billed in; none: until somebody stops it.
CREATE OR REPLACE FUNCTION public.mkt_sold_end(p_d public.mkt_sold)
RETURNS date
LANGUAGE sql IMMUTABLE
SET search_path = public
AS $fn$
  SELECT CASE WHEN p_d.kind = 'one' THEN least(p_d.last_month, (p_d.first_month + make_interval(months => p_d.over_months - 1))::date) ELSE p_d.last_month END;
$fn$;

-- A task and the line of the billing it is for: New Task opened there, the task's own page, or the line. One line a task, of its own company's; p_sold none: for none any more.
-- A run is tied by its series, and what is in a product project is billed with that project. On its trail, by the line's name: never a figure.
CREATE OR REPLACE FUNCTION public.mkt_sold_task(p_sold uuid, p_project uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_p public.mkt_projects;
  v_d public.mkt_sold;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'Billing is the manager''s.');
  SELECT s.* INTO v_p FROM public.mkt_projects p JOIN public.mkt_projects s ON s.id = coalesce(p.series_id, p.id)
   WHERE p.id = p_project AND p.deleted_at IS NULL AND s.deleted_at IS NULL
     FOR UPDATE OF s;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That task is not there any more.' USING ERRCODE = 'P0002';
  END IF;
  IF v_p.kind NOT IN ('quick', 'recurring') THEN
    RAISE EXCEPTION '% is billed with its product project.', v_p.track_id USING ERRCODE = '22023';
  END IF;
  IF p_sold IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.mkt_sold d WHERE d.id = p_sold AND d.deleted_at IS NULL AND d.subsidiary_id = v_p.subsidiary_id) THEN
    RAISE EXCEPTION 'That line is not on this company''s bill any more.' USING ERRCODE = 'P0002';
  END IF;
  IF v_p.sold_id IS NOT DISTINCT FROM p_sold THEN
    RETURN;
  END IF;
  UPDATE public.mkt_projects SET sold_id = p_sold WHERE id = v_p.id;
  SELECT * INTO v_d FROM public.mkt_sold WHERE id = coalesce(p_sold, v_p.sold_id);
  PERFORM public.mkt_log(v_p.id, CASE WHEN p_sold IS NULL THEN 'bill unlinked' ELSE 'bill linked' END,
            p_data => jsonb_build_object('sold', v_d.id, 'title', v_d.name || CASE WHEN v_d.note <> '' THEN ', ' || v_d.note ELSE '' END));
END
$fn$;

-- What a task's page asks: the line it is for — a run, its series' —, and those it may be for: its company's, going on, to come, or ended within the year. Nothing for whoever does
-- not manage, nor of what is billed with its product project.
CREATE OR REPLACE FUNCTION public.mkt_task_bill(p_project uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  v_now   date := v_today - (extract(day FROM v_today)::integer - 1);
  v_p     public.mkt_projects;
BEGIN
  IF NOT coalesce(public.has_any_action(ARRAY['marketing.manage']), false) THEN
    RETURN NULL;
  END IF;
  SELECT s.* INTO v_p FROM public.mkt_projects p JOIN public.mkt_projects s ON s.id = coalesce(p.series_id, p.id)
   WHERE p.id = p_project AND p.deleted_at IS NULL AND s.kind IN ('quick', 'recurring');
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  RETURN jsonb_build_object(
    'now', v_now,
    'on', (SELECT d.id FROM public.mkt_sold d WHERE d.id = v_p.sold_id AND d.deleted_at IS NULL),
    'lines', coalesce((SELECT jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'note', d.note, 'kind', d.kind, 'first', d.first_month, 'last', public.mkt_sold_end(d))
                                        ORDER BY d.first_month DESC, d.created_at DESC, d.id)
                         FROM public.mkt_sold d
                        WHERE d.subsidiary_id = v_p.subsidiary_id AND d.deleted_at IS NULL
                          AND (d.id = v_p.sold_id OR coalesce(public.mkt_sold_end(d), v_now) >= (v_now - interval '12 months')::date)), '[]'::jsonb));
END
$fn$;

-- What a line of the billing asks: its company's tasks — a recurring one once, by its series —, open, or done within ninety days; and whatever is tied to it already. `on`: it is
-- this line's; `of`: the other line it is for.
CREATE OR REPLACE FUNCTION public.mkt_sold_tasks(p_sold uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_d public.mkt_sold;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'Billing is the manager''s.');
  SELECT * INTO v_d FROM public.mkt_sold WHERE id = p_sold AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That line is not on the bill any more.' USING ERRCODE = 'P0002';
  END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object('id', t.id, 'code', t.track_id, 'name', t.title, 'due', t.due_on, 'done', t.status = 'done', 'flow', t.workflow_id,
                                        'on', t.sold_id IS NOT DISTINCT FROM v_d.id, 'of', o.name || CASE WHEN o.note <> '' THEN ', ' || o.note ELSE '' END)
                     ORDER BY t.created_at DESC, t.id)
      FROM (SELECT p.* FROM public.mkt_projects p
             WHERE p.subsidiary_id = v_d.subsidiary_id AND p.kind IN ('quick', 'recurring') AND p.series_id IS NULL AND p.deleted_at IS NULL
               AND (p.sold_id = v_d.id OR p.status NOT IN ('done', 'cancelled') OR (p.status = 'done' AND p.done_at > now() - interval '90 days'))
             ORDER BY p.sold_id = v_d.id DESC NULLS LAST, p.created_at DESC LIMIT 300) t
      LEFT JOIN public.mkt_sold o ON o.id = t.sold_id AND o.id <> v_d.id AND o.deleted_at IS NULL), '[]'::jsonb);
END
$fn$;

-- ── 4. What a product's tasks are called ────────────────────────────────────────────────────────────────────────────

-- As it was (20261227100000), and beside `jobs`: `note`, what the line is for, and `parts`, each task's workflow, which one of them it is and how many are in the product — so that
-- the second reel, started after the first, is still the second. Their names are the page's (new-task.ts): "Reels video 2, Dealers".
CREATE OR REPLACE FUNCTION public.mkt_task_pack(p_links jsonb)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_sold  text := lower(btrim(coalesce(p_links ->> 'sold', '')));
  v_prod  text := lower(btrim(coalesce(p_links ->> 'product', '')));
  v_line  uuid;
  v_name  text;
  v_note  text := '';
  v_kind  text;
  v_id    uuid;
  v_ver   integer;
  v_jobs  jsonb;
  v_parts jsonb;
BEGIN
  IF (v_sold = '' AND v_prod = '') OR NOT coalesce(public.has_any_action(ARRAY['marketing.manage']), false) THEN
    RETURN NULL;
  END IF;
  IF v_sold <> '' THEN
    SELECT d.id, d.name || CASE WHEN d.note <> '' THEN ', ' || d.note ELSE '' END, d.note, d.kind, d.product_id, d.product_version
      INTO v_line, v_name, v_note, v_kind, v_id, v_ver
      FROM public.mkt_sold d WHERE d.id::text = v_sold AND d.deleted_at IS NULL;
  ELSE
    SELECT p.id, public.mkt_product_in_effect(p.id) INTO v_id, v_ver FROM public.mkt_products p WHERE p.id::text = v_prod;
    SELECT v.name, v.kind INTO v_name, v_kind FROM public.mkt_product_versions v WHERE v.product_id = v_id AND v.version = v_ver;
  END IF;
  SELECT jsonb_agg(j.flow ORDER BY j.g, j.i, j.k), jsonb_agg(jsonb_build_object('flow', j.flow, 'n', j.nth, 'of', j.many) ORDER BY j.g, j.i, j.k) INTO v_jobs, v_parts
    FROM (SELECT w.id AS flow, g.o AS g, i.o AS i, k.n AS k, row_number() OVER (PARTITION BY w.id ORDER BY g.o, i.o, k.n) AS nth, count(*) OVER (PARTITION BY w.id) AS many
            FROM public.mkt_product_versions pv
            CROSS JOIN LATERAL jsonb_array_elements(pv.groups) WITH ORDINALITY AS g(v, o)
            CROSS JOIN LATERAL jsonb_array_elements(coalesce(g.v -> 'items', '[]'::jsonb)) WITH ORDINALITY AS i(it, o)
            JOIN public.mkt_workflows w ON w.id::text = i.it ->> 'workflow' AND w.version > 0
            CROSS JOIN LATERAL generate_series(1, (i.it ->> 'qty')::integer) AS k(n)
           WHERE pv.product_id = v_id AND pv.version = v_ver) j
    LEFT JOIN (SELECT t.workflow_id AS flow, count(*) AS n FROM public.mkt_projects t
                WHERE t.sold_id = v_line AND t.deleted_at IS NULL AND t.status <> 'cancelled' AND NOT (v_kind = 'recurring' AND t.status = 'done')
                GROUP BY t.workflow_id) c ON c.flow = j.flow
   WHERE j.nth > coalesce(c.n, 0);
  RETURN CASE WHEN v_jobs IS NOT NULL
              THEN jsonb_build_object('name', v_name, 'note', coalesce(v_note, ''), 'every', CASE WHEN v_kind = 'recurring' THEN 'month' ELSE '' END, 'jobs', v_jobs, 'parts', v_parts) END;
END
$fn$;

-- ── 5. Sold again, and the old one with it ──────────────────────────────────────────────────────────────────────────

-- The same as p_d — its company, its product, its words, every month or once as it is — on the bill once more: begun after p_after, by p_to (none: ever), and put there since p_since.
CREATE OR REPLACE FUNCTION public.mkt_sold_same(p_d public.mkt_sold, p_after date, p_to date, p_since timestamptz)
RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN (SELECT x.id FROM public.mkt_sold x
           WHERE x.subsidiary_id = p_d.subsidiary_id AND x.product_id = p_d.product_id AND x.kind = p_d.kind AND lower(x.note) = lower(p_d.note)
             AND x.id <> p_d.id AND x.deleted_at IS NULL AND x.first_month > p_after AND x.first_month <= coalesce(p_to, 'infinity') AND x.created_at >= coalesce(p_since, '-infinity')
           ORDER BY x.first_month, x.created_at, x.id LIMIT 1);
END
$fn$;

-- …refused: both would be billed. DETAIL: the newer one, for the page to lead to.
CREATE OR REPLACE FUNCTION public.mkt_sold_once(p_d public.mkt_sold, p_after date, p_to date, p_since timestamptz)
RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_id uuid := public.mkt_sold_same(p_d, p_after, p_to, p_since);
BEGIN
  IF v_id IS NOT NULL THEN
    RAISE EXCEPTION '% was sold again already, from %.', p_d.name, to_char((SELECT x.first_month FROM public.mkt_sold x WHERE x.id = v_id), 'Mon YYYY') USING ERRCODE = 'PT409', DETAIL = v_id::text;
  END IF;
END
$fn$;

ALTER TABLE public.mkt_sold ADD COLUMN IF NOT EXISTS stopped_at timestamptz;
COMMENT ON COLUMN public.mkt_sold.stopped_at IS 'Since when it has its last month (2026-12-27): the same put on the bill after that is this one sold again; before, it stood beside it.';
SELECT public.audit_register('mkt_sold', 'Marketing lines sold', 'Billing', '{billing,treasury}', 'all', p_keys => '{id}', p_labels => '{name}',
  p_ignore => '{rev,updated_at,updated_by,stopped_at}', p_diff => true);

-- Stopped, or stopped elsewhere: since now — but one that was sold again keeps the day it was, whatever is done with its months after that.
CREATE OR REPLACE FUNCTION public.mkt_sold_stopped()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF NEW.last_month IS NULL THEN
    NEW.stopped_at := NULL;
  ELSIF NEW.last_month IS DISTINCT FROM OLD.last_month AND public.mkt_sold_same(OLD, public.mkt_sold_end(OLD), NULL, OLD.stopped_at) IS NULL THEN
    NEW.stopped_at := now();
  END IF;
  RETURN NEW;
END
$fn$;
CREATE OR REPLACE TRIGGER mkt_sold_stopped BEFORE UPDATE ON public.mkt_sold FOR EACH ROW EXECUTE FUNCTION public.mkt_sold_stopped();

-- The page reckons by the same rule what stands under Stopped, and what may be sold again (bill-book.ts).
SELECT pg_temp.swap_check('public.mkt_bill_book()',
$q$'first', d.first_month, 'last', d.last_month, 'over', d.over_months, 'rev', d.rev,$q$,
$q$'first', d.first_month, 'last', d.last_month, 'over', d.over_months, 'rev', d.rev,
               'made', extract(epoch FROM d.created_at) * 1000, 'stopped', extract(epoch FROM d.stopped_at) * 1000,$q$);

SELECT pg_temp.swap_check('public.mkt_sold_again(uuid,uuid,integer,date)',
$q$SELECT min(x.first_month) INTO v_since FROM public.mkt_sold x
   WHERE x.subsidiary_id = v_d.subsidiary_id AND x.product_id = v_d.product_id AND x.kind = v_d.kind AND lower(x.note) = lower(v_d.note)
     AND x.first_month > v_end AND x.deleted_at IS NULL;
  IF v_since IS NOT NULL THEN
    RAISE EXCEPTION '% was sold again already, from %.', v_d.name, to_char(v_since, 'Mon YYYY') USING ERRCODE = 'PT409';
  END IF;$q$,
$q$PERFORM public.mkt_sold_once(v_d, v_end, NULL, v_d.stopped_at);$q$);

SELECT pg_temp.swap_check('public.mkt_sold_save(uuid,integer,jsonb)',
$q$v_billed date := (SELECT max(b.month) FROM public.mkt_bills b WHERE b.sold_id = p_id AND b.status = 'confirmed');$q$,
$q$v_billed date := (SELECT max(b.month) FROM public.mkt_bills b WHERE b.sold_id = p_id AND b.status = 'confirmed');
  v_end    date := public.mkt_sold_end(v_d);
  v_cut    boolean := v_d.last_month IS NOT NULL;$q$);
SELECT pg_temp.swap_check('public.mkt_sold_save(uuid,integer,jsonb)',
$q$UPDATE public.mkt_sold
     SET note = v_d.note, kind = v_d.kind,$q$,
$q$-- Going on again, or for longer, where the same was sold again once this one had ended (2026-12-27): in those months both would be billed. A one-time line that was not stopped is the
  -- same money over more months: nothing more is billed of it.
  IF v_end < coalesce(public.mkt_sold_end(v_d), 'infinity') AND (v_cut OR v_d.kind = 'recurring') THEN
    PERFORM public.mkt_sold_once(v_d, v_end, public.mkt_sold_end(v_d), v_d.stopped_at);
  END IF;
  UPDATE public.mkt_sold
     SET note = v_d.note, kind = v_d.kind,$q$);

-- A line taken off put back, within the hour — not where the same was put on the bill since: that one stands in its place.
CREATE OR REPLACE FUNCTION public.mkt_sold_restore(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_d public.mkt_sold;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'Billing is the manager''s.');
  SELECT * INTO v_d FROM public.mkt_sold WHERE id = p_id AND deleted_at > now() - interval '1 hour' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'It can no longer be put back.' USING ERRCODE = 'P0002';
  END IF;
  PERFORM public.mkt_sold_once(v_d, '-infinity', NULL, v_d.deleted_at);
  UPDATE public.mkt_sold SET deleted_at = NULL, deleted_by = NULL, rev = rev + 1, updated_by = auth.uid(), updated_at = now() WHERE id = p_id
  RETURNING * INTO v_d;
  RETURN jsonb_build_object('id', p_id, 'rev', v_d.rev);
END
$fn$;

-- ── Who may call what ───────────────────────────────────────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.mkt_sold_end(public.mkt_sold) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_sold_same(public.mkt_sold, date, date, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_sold_once(public.mkt_sold, date, date, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_sold_stopped() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_task_pack(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_sold_end(public.mkt_sold) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_sold_same(public.mkt_sold, date, date, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_sold_once(public.mkt_sold, date, date, timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_sold_stopped() TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_task_pack(jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.mkt_task_bill(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_sold_tasks(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_sold_task(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_sold_restore(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_task_bill(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_sold_tasks(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_sold_task(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_sold_restore(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
