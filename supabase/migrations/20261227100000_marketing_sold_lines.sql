-- 20261227100000_marketing_sold_lines.sql
-- 2026-12-27 — Marketing View v2, Billing and Builder › Product (docs/design_handoff_marketing_view_v2/notes/17, 19, 20).
--
-- Loo, 26 Dec 2026: choose a company (Venture's own list), sell it Marketing's products from the list, set the price,
-- recurring or one-time; "这个 button 主要东西是 submit bill 啊，过后是 finance 那边会 bill 过去给其他 subsidiary".
--
--   1. WHAT A COMPANY BUYS IS A LINE OF ITS OWN. mkt_sold: whose, which product at which version, its name as it was sold, what
--      for, every month or once — over how many months —, its first month and, stopped, its last. mkt_sold_prices: the price that
--      counts from a month on, so a price changed in a month leaves every month before it as it was. A month gone by is read, not
--      changed: a price is given there only where the line has none.
--   2. WHAT FALLS IN A MONTH IS WORKED OUT HERE (mkt_sold_due), in numeric: a recurring line its price of that month; a one-time
--      one its price, or its part of it — each month the same, the last takes the rounding.
--   3. A BILL IS A LINE'S MONTH. mkt_bills.sold_id beside project_id: one of the two. What a product project owes
--      (mkt_projects.bill_*, mkt_bill_due) is billed as before, beside the lines sold. Submitted = `confirmed`, taken back =
--      `withdrawn`: the same words, the same invoice_id, one live bill for a line and a month. A month Finance has closed
--      (period_locks) takes no more: their import would refuse it.
--   4. FINANCE'S IMPORT DOES NOT CHANGE: mkt_bill_import(_preview) read a line sold as they read a project's — its words, its amount,
--      its product's revenue account. The import holds the month's lines while it runs, so that one taken back at that very moment is
--      either on no invoice or not taken back.
--   5. BUILDER › PRODUCT. A product is a name, workflows and how many of each, one price, once or a month: a draft until Save, which
--      saves and publishes in one step (mkt_pack_save, once however often it is asked: mkt_products.last_save); mkt_pack_undo puts the
--      draft back, mkt_pack_copy makes one of it with all that the page does not show. A version may have no price (nobody typed
--      one yet: none is invented) and no intake minutes. The Product Builder's own columns — list price, cost, groups, versions —
--      stay for the quotations.
--   6. START THE TASKS. mkt_new_task says a product's workflows as `pack` when New Task is opened with a line sold or a product; a task
--      made for a line knows it (mkt_projects.sold_id, mkt_sold_task), and what its tasks cover is not offered again. A workflow a
--      line still billed is sold with is not deleted (mkt_sold_flows), whatever became of its product.
--   7. The six products of the handoff (sample-data/packages.json) go in as DRAFTS WITHOUT A PRICE, each only where no product has its
--      name (note 20, question 5).
--
-- Every function that was there starts from PRODUCTION's body (read 2026-12-27, md5(prosrc) without its CRs), one statement swapped
-- (pg_temp.swap_check — production's own statement, whitespace-blind, exactly once):
--   mkt_billing              0672d7dd  a line sold beside a project's
--   mkt_bill_withdraw        e85c5a47  the trail is a project's; a line sold has none
--   mkt_bill_import_preview  19310e66  4
--   mkt_bill_import          2c3b06e9  4
--   mkt_quote_book           657b1443  a package without a price is not quoted
--   mkt_new_task             b79ee17e  `pack` (20261227030000's; Minutes swaps its `about`)
--   mkt_workflows            5921ebe7  in use: by a line sold too
--   mkt_workflow_delete      97813041  refused while a line sold uses it
--   mkt_wf_category_delete   25afedb2  …and its category
-- One is made again, from production's text (b88a91da), because its loop is new: mkt_bill_confirm(month, lines, seen) — the call with two
-- arguments the running app makes still answers.
-- New: mkt_bill_book (the page's one read), mkt_sold_add, mkt_sold_save, mkt_sold_cut, mkt_sold_restore, mkt_sold_task,
-- mkt_bills_withdraw, mkt_pack_save, mkt_pack_copy, mkt_pack_undo — Marketing · Manage; helpers nobody calls but these: mkt_sold_due, mkt_sold_hold,
-- mkt_sold_flows, mkt_pack_groups, mkt_pack_free, mkt_task_pack.
-- Safe to run twice. PGlite: tests/member-sql/validate-marketing-sold-lines.mjs, and validate-marketing-bill-import-now.mjs.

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

-- ── 1. What a company buys ──────────────────────────────────────────────────────────────────────────────────────────

-- A version kept without a price or without intake minutes: what Builder › Product saves (5).
ALTER TABLE public.mkt_product_versions ALTER COLUMN price DROP NOT NULL;
ALTER TABLE public.mkt_product_versions ALTER COLUMN intake_id DROP NOT NULL;
ALTER TABLE public.mkt_product_versions ALTER COLUMN intake_version DROP NOT NULL;

CREATE TABLE IF NOT EXISTS public.mkt_sold (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subsidiary_id   uuid NOT NULL REFERENCES public.mkt_subsidiaries(id),
  product_id      uuid NOT NULL,
  product_version integer NOT NULL,
  name            text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  note            text NOT NULL DEFAULT '' CHECK (length(note) <= 40),
  kind            text NOT NULL CHECK (kind IN ('one', 'recurring')),
  first_month     date NOT NULL CHECK (extract(day FROM first_month) = 1),
  last_month      date CHECK (extract(day FROM last_month) = 1),
  over_months     integer NOT NULL DEFAULT 1 CHECK (over_months BETWEEN 1 AND 12),
  rev             integer NOT NULL DEFAULT 1,
  created_by      uuid REFERENCES public.users(id),
  by_name         text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_by      uuid REFERENCES public.users(id),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  deleted_at      timestamptz,
  deleted_by      uuid REFERENCES public.users(id),
  FOREIGN KEY (product_id, product_version) REFERENCES public.mkt_product_versions(product_id, version),
  CHECK (last_month >= first_month),
  CHECK (kind = 'one' OR over_months = 1)
);
CREATE INDEX IF NOT EXISTS mkt_sold_co ON public.mkt_sold (subsidiary_id, first_month) WHERE deleted_at IS NULL;
COMMENT ON TABLE public.mkt_sold IS 'What a company buys of Marketing''s products (2026-12-27): a line of its bills.';
COMMENT ON COLUMN public.mkt_sold.name IS 'As it was sold: the product may be called something else since.';
COMMENT ON COLUMN public.mkt_sold.note IS 'What for: Dealers, Johor fair …';
COMMENT ON COLUMN public.mkt_sold.last_month IS 'The last month it is billed, once it was stopped; none: until somebody stops it — a one-time line ends by itself, after over_months.';

CREATE TABLE IF NOT EXISTS public.mkt_sold_prices (
  sold_id  uuid NOT NULL REFERENCES public.mkt_sold(id) ON DELETE CASCADE,
  month    date NOT NULL CHECK (extract(day FROM month) = 1),
  amount   numeric(15,2) CHECK (amount > 0),
  given_on date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date,
  PRIMARY KEY (sold_id, month)
);
COMMENT ON TABLE public.mkt_sold_prices IS 'The price of a line sold, from that month on (2026-12-27): a recurring one''s a month, a one-time one''s whole — it has one. None: nobody gave it a price yet.';
COMMENT ON COLUMN public.mkt_sold_prices.given_on IS 'The office''s day it was given: one given on a month gone by, where the line had none, is put right on that day alone.';

ALTER TABLE public.mkt_sold ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mkt_sold_prices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mkt_sold, public.mkt_sold_prices FROM PUBLIC, anon, authenticated;

-- Money: who sold what, at what price and who changed it is read by whoever reads the invoices it becomes.
SELECT public.audit_register('mkt_sold', 'Marketing lines sold', 'Billing', '{billing,treasury}', 'all', p_keys => '{id}', p_labels => '{name}',
  p_ignore => '{rev,updated_at,updated_by}', p_diff => true);
SELECT public.audit_register('mkt_sold_prices', 'Marketing prices sold', 'Billing', '{billing,treasury}', 'all', p_keys => '{sold_id,month}',
  p_labels => '{month}', p_ignore => '{given_on}');

-- A bill is of a project, as before, or of a line sold: one of the two, one live bill for a line and a month.
ALTER TABLE public.mkt_bills ALTER COLUMN project_id DROP NOT NULL;
ALTER TABLE public.mkt_bills ADD COLUMN IF NOT EXISTS sold_id uuid REFERENCES public.mkt_sold(id);
ALTER TABLE public.mkt_bills DROP CONSTRAINT IF EXISTS mkt_bills_of;
ALTER TABLE public.mkt_bills ADD CONSTRAINT mkt_bills_of CHECK ((project_id IS NULL) <> (sold_id IS NULL));
CREATE UNIQUE INDEX IF NOT EXISTS mkt_bills_live_sold ON public.mkt_bills (sold_id, month) WHERE status = 'confirmed';
SELECT public.audit_register('mkt_bills', 'Marketing billing', 'Marketing', '{}', 'none',
  p_reason => 'Each submission is its own record — who submitted which line''s or project''s month at what amount, and who took it back and when; written by mkt_bill_confirm, changed only by its withdrawal');

-- The line a task was started for.
ALTER TABLE public.mkt_projects ADD COLUMN IF NOT EXISTS sold_id uuid REFERENCES public.mkt_sold(id);
CREATE INDEX IF NOT EXISTS mkt_projects_sold ON public.mkt_projects (sold_id) WHERE sold_id IS NOT NULL;
COMMENT ON COLUMN public.mkt_projects.sold_id IS 'The line of the billing this task was started for (2026-12-27).';

-- ── 2. What falls in a month ────────────────────────────────────────────────────────────────────────────────────────

-- Every month from p_from to p_to (each a first of the month) a line is billed in: which part of it, and how much — none while
-- nobody gave it a price. Months to come too: whoever asks says how far.
CREATE OR REPLACE FUNCTION public.mkt_sold_due(p_from date, p_to date, p_sold uuid DEFAULT NULL)
RETURNS TABLE (sold_id uuid, month date, part integer, amount numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN QUERY
  SELECT d.id, g.m::date, 1, x.amount
    FROM public.mkt_sold d
    CROSS JOIN LATERAL generate_series(greatest(d.first_month, p_from)::timestamp, least(coalesce(d.last_month, p_to), p_to)::timestamp,
                                       interval '1 month') AS g(m)
    LEFT JOIN LATERAL (SELECT pr.amount FROM public.mkt_sold_prices pr WHERE pr.sold_id = d.id AND pr.month <= g.m::date
                        ORDER BY pr.month DESC LIMIT 1) x ON true
   WHERE d.kind = 'recurring' AND d.deleted_at IS NULL AND (p_sold IS NULL OR d.id = p_sold)
  UNION ALL
  SELECT d.id, w.m, k.n, CASE WHEN k.n < d.over_months THEN x.part ELSE x.amount - x.part * (d.over_months - 1) END
    FROM public.mkt_sold d
    CROSS JOIN LATERAL generate_series(1, d.over_months) AS k(n)
    CROSS JOIN LATERAL (SELECT (d.first_month + make_interval(months => k.n - 1))::date AS m) w
    LEFT JOIN LATERAL (SELECT pr.amount, round(pr.amount / d.over_months, 2) AS part FROM public.mkt_sold_prices pr WHERE pr.sold_id = d.id
                        ORDER BY pr.month LIMIT 1) x ON true
   WHERE d.kind = 'one' AND d.deleted_at IS NULL AND (p_sold IS NULL OR d.id = p_sold)
     AND w.m BETWEEN p_from AND p_to AND (d.last_month IS NULL OR w.m <= d.last_month);
END
$fn$;

-- A line held for a change: the manager's, there, and as it was read — changed by somebody since, it is not written over.
CREATE OR REPLACE FUNCTION public.mkt_sold_hold(p_id uuid, p_rev integer)
RETURNS public.mkt_sold
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_d public.mkt_sold;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'Billing is the manager''s.');
  SELECT * INTO v_d FROM public.mkt_sold WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR v_d.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'That line is not on the bill any more.' USING ERRCODE = 'P0002';
  END IF;
  IF p_rev IS DISTINCT FROM v_d.rev THEN
    RAISE EXCEPTION '% changed % since you opened it.', coalesce((SELECT u.name FROM public.users u WHERE u.id = v_d.updated_by), 'Somebody'), v_d.name
      USING ERRCODE = 'PT409';
  END IF;
  RETURN v_d;
END
$fn$;

-- ── The writes: Marketing · Manage ──────────────────────────────────────────────────────────────────────────────────

-- A product put on a company's bill, at its list price, from the month on the page. The page gives the line its id: pressed again
-- after its answer was lost on the way, it is there once.
CREATE OR REPLACE FUNCTION public.mkt_sold_add(p_id uuid, p_sub uuid, p_product uuid, p_month date)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  v_now   date := v_today - (extract(day FROM v_today)::integer - 1);
  v_month date := p_month - (extract(day FROM p_month)::integer - 1);
  v_ver   integer;
  v_pv    public.mkt_product_versions;
  v_d     public.mkt_sold;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'Billing is the manager''s.');
  IF p_id IS NULL OR v_month IS NULL THEN
    RAISE EXCEPTION 'Pick the month.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_d FROM public.mkt_sold WHERE id = p_id;
  IF FOUND THEN
    IF v_d.subsidiary_id IS DISTINCT FROM p_sub OR v_d.product_id IS DISTINCT FROM p_product THEN
      RAISE EXCEPTION 'That line is somebody else''s.' USING ERRCODE = '22023';
    END IF;
    RETURN jsonb_build_object('id', v_d.id, 'rev', v_d.rev);
  END IF;
  IF v_month < v_now THEN
    RAISE EXCEPTION 'A month gone by takes no new line.' USING ERRCODE = '22023';
  END IF;
  IF v_month > (v_now + interval '12 months')::date THEN
    RAISE EXCEPTION 'At most a year ahead.' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.mkt_subsidiaries x WHERE x.id = p_sub AND x.active) THEN
    RAISE EXCEPTION 'Pick the company.' USING ERRCODE = '22023';
  END IF;
  v_ver := public.mkt_product_in_effect(p_product);
  SELECT * INTO v_pv FROM public.mkt_product_versions WHERE product_id = p_product AND version = v_ver;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That product is not on the list any more.' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO public.mkt_sold (id, subsidiary_id, product_id, product_version, name, kind, first_month, created_by, by_name, updated_by)
  VALUES (p_id, p_sub, p_product, v_ver, v_pv.name, v_pv.kind, v_month, auth.uid(), public.mkt_actor(), auth.uid())
  RETURNING * INTO v_d;
  INSERT INTO public.mkt_sold_prices (sold_id, month, amount) VALUES (v_d.id, v_month, nullif(v_pv.price, 0));
  RETURN jsonb_build_object('id', v_d.id, 'rev', v_d.rev);
END
$fn$;

-- What changed of a line, on the count it was read at — p_patch, any of:
--   note                     what for
--   price {month, amount}    a recurring line's from that month on, what is submitted before it untouched; a one-time line's whole price,
--                            until part of it is submitted. No amount: no price yet. On a month gone by only where the line has none there —
--                            or that one put right, the day it was given
--   kind                     every month or once: until something of it is submitted
--   over                     a one-time line's months, all of them: one that was stopped is not any more
--   last                     the last month it is billed; null: until somebody stops it — or, a one-time line stopped, that taken back
CREATE OR REPLACE FUNCTION public.mkt_sold_save(p_id uuid, p_rev integer, p_patch jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_d      public.mkt_sold := public.mkt_sold_hold(p_id, p_rev);
  v_patch  jsonb := coalesce(p_patch, '{}'::jsonb);
  v_today  date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  v_now    date := v_today - (extract(day FROM v_today)::integer - 1);
  v_billed date := (SELECT max(b.month) FROM public.mkt_bills b WHERE b.sold_id = p_id AND b.status = 'confirmed');
  v_first  text := '^[0-9]{4}-(0[1-9]|1[0-2])-01$';
  v_at     date;
  v_month  date;
  v_amount numeric;
BEGIN
  IF jsonb_typeof(v_patch) IS DISTINCT FROM 'object' OR v_patch = '{}'::jsonb THEN
    RAISE EXCEPTION 'Nothing to save.' USING ERRCODE = '22023';
  END IF;
  IF v_patch ? 'note' THEN
    v_d.note := btrim(regexp_replace(coalesce(v_patch ->> 'note', ''), '\s+', ' ', 'g'));
    IF length(v_d.note) > 40 THEN
      RAISE EXCEPTION 'What for, in at most 40 characters.' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF v_patch ? 'kind' AND v_patch ->> 'kind' IS DISTINCT FROM v_d.kind THEN
    IF coalesce(v_patch ->> 'kind', '') NOT IN ('one', 'recurring') THEN
      RAISE EXCEPTION 'Recurring or one-time.' USING ERRCODE = '22023';
    END IF;
    IF v_billed IS NOT NULL THEN
      RAISE EXCEPTION '% is submitted already: it stays as it was sold.', to_char(v_billed, 'Mon YYYY') USING ERRCODE = '22023';
    END IF;
    v_d.kind := v_patch ->> 'kind';
    v_d.over_months := 1;
    v_d.last_month := NULL;
    -- One price again: that of its first month.
    DELETE FROM public.mkt_sold_prices WHERE sold_id = v_d.id AND month > v_d.first_month;
  END IF;

  IF v_patch ? 'over' AND (v_patch -> 'over' <> to_jsonb(v_d.over_months) OR (v_d.kind = 'one' AND v_d.last_month IS NOT NULL)) THEN
    IF v_d.kind <> 'one' OR coalesce(v_patch ->> 'over', '') !~ '^([1-9]|1[0-2])$' THEN
      RAISE EXCEPTION 'Over 1 to 12 months.' USING ERRCODE = '22023';
    END IF;
    IF v_billed IS NOT NULL THEN
      RAISE EXCEPTION '% is submitted already: it stays as it was sold.', to_char(v_billed, 'Mon YYYY') USING ERRCODE = '22023';
    END IF;
    v_d.over_months := (v_patch ->> 'over')::integer;
    -- The whole of its price, over these months: stopped before, it would bill a part of it alone.
    v_d.last_month := NULL;
  END IF;

  IF v_patch ? 'last' THEN
    IF coalesce(v_patch ->> 'last', '') = '' THEN
      v_d.last_month := NULL;
    ELSE
      IF v_patch ->> 'last' !~ v_first THEN
        RAISE EXCEPTION 'Pick its last month.' USING ERRCODE = '22023';
      END IF;
      v_month := (v_patch ->> 'last')::date;
      IF v_month < v_d.first_month OR v_month < v_billed THEN
        RAISE EXCEPTION '% is on its bills already.', to_char(greatest(v_d.first_month, v_billed), 'Mon YYYY') USING ERRCODE = '22023';
      END IF;
      -- A one-time line ends by itself: its own last month, or a later one, is no stop.
      v_d.last_month := CASE WHEN v_d.kind = 'recurring' OR v_month < (v_d.first_month + make_interval(months => v_d.over_months - 1))::date THEN v_month END;
    END IF;
  END IF;

  IF v_patch ? 'price' THEN
    IF coalesce(v_patch -> 'price' ->> 'month', '') !~ v_first THEN
      RAISE EXCEPTION 'Pick the month.' USING ERRCODE = '22023';
    END IF;
    IF coalesce(jsonb_typeof(v_patch -> 'price' -> 'amount'), 'null') NOT IN ('null', 'number') THEN
      RAISE EXCEPTION 'A price in ringgit and sen.' USING ERRCODE = '22023';
    END IF;
    v_amount := (v_patch -> 'price' ->> 'amount')::numeric;
    IF v_amount <= 0 OR v_amount >= 10000000000000 OR v_amount <> round(v_amount, 2) THEN
      RAISE EXCEPTION 'A price in ringgit and sen, above zero.' USING ERRCODE = '22023';
    END IF;
    v_at := greatest((v_patch -> 'price' ->> 'month')::date, v_d.first_month);
    IF v_d.kind = 'one' THEN
      IF v_billed IS NOT NULL THEN
        RAISE EXCEPTION '% is submitted already: its price stays.', to_char(v_billed, 'Mon YYYY') USING ERRCODE = '22023';
      END IF;
      v_month := v_d.first_month;
    ELSE
      v_month := v_at;
      IF EXISTS (SELECT 1 FROM public.mkt_bills b WHERE b.sold_id = v_d.id AND b.month = v_month AND b.status = 'confirmed') THEN
        RAISE EXCEPTION '% is submitted already: take it back first.', to_char(v_month, 'Mon YYYY') USING ERRCODE = '22023';
      END IF;
    END IF;
    -- A month gone by is read, not changed: another price there would be another price for every month after it not submitted yet.
    IF v_at < v_now AND EXISTS (SELECT 1 FROM (SELECT pr.month, pr.amount, pr.given_on FROM public.mkt_sold_prices pr
                                                WHERE pr.sold_id = v_d.id AND pr.month <= v_month ORDER BY pr.month DESC LIMIT 1) x
                                 WHERE x.amount IS NOT NULL AND NOT (x.month = v_month AND x.given_on = v_today)) THEN
      RAISE EXCEPTION '% has gone by: its price stays.', to_char(v_at, 'Mon YYYY') USING ERRCODE = '22023';
    END IF;
    IF v_month > v_d.first_month AND v_amount IS NOT DISTINCT FROM (
         SELECT pr.amount FROM public.mkt_sold_prices pr WHERE pr.sold_id = v_d.id AND pr.month < v_month ORDER BY pr.month DESC LIMIT 1) THEN
      -- What it was before: no change of its price in that month.
      DELETE FROM public.mkt_sold_prices WHERE sold_id = v_d.id AND month = v_month;
    ELSE
      INSERT INTO public.mkt_sold_prices (sold_id, month, amount, given_on) VALUES (v_d.id, v_month, v_amount, v_today)
      ON CONFLICT (sold_id, month) DO UPDATE SET amount = excluded.amount, given_on = excluded.given_on;
    END IF;
  END IF;

  IF v_d.over_months > 1 AND (SELECT min(pr.amount) FROM public.mkt_sold_prices pr WHERE pr.sold_id = v_d.id) < v_d.over_months THEN
    RAISE EXCEPTION 'At least RM 1 a month.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.mkt_sold
     SET note = v_d.note, kind = v_d.kind, over_months = v_d.over_months, last_month = v_d.last_month, rev = rev + 1, updated_by = auth.uid(),
         updated_at = now()
   WHERE id = v_d.id
  RETURNING * INTO v_d;
  RETURN jsonb_build_object('id', v_d.id, 'rev', v_d.rev);
END
$fn$;

-- Off the bill from a month on — this one, or one to come: a line nothing is submitted of, cut in its first month, goes; any other ends
-- with the month before, and every month until then stays on its bills. Submitted meanwhile, that month is taken back first: nothing is
-- cut. `did`: which of the two it was; `was`: what its last month was, for the way back (mkt_sold_save, last).
CREATE OR REPLACE FUNCTION public.mkt_sold_cut(p_id uuid, p_rev integer, p_month date)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_d      public.mkt_sold := public.mkt_sold_hold(p_id, p_rev);
  v_today  date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  v_billed date := (SELECT max(b.month) FROM public.mkt_bills b WHERE b.sold_id = p_id AND b.status = 'confirmed');
  v_month  date := p_month - (extract(day FROM p_month)::integer - 1);
  v_last   date;
BEGIN
  IF v_month IS NULL THEN
    RAISE EXCEPTION 'Pick the month.' USING ERRCODE = '22023';
  END IF;
  IF v_month < v_today - (extract(day FROM v_today)::integer - 1) THEN
    RAISE EXCEPTION '% has gone by: it stays as it is.', to_char(v_month, 'Mon YYYY') USING ERRCODE = '22023';
  END IF;
  -- To submit a line changes nothing of the line itself: its count says nothing of it.
  IF v_billed >= v_month THEN
    RAISE EXCEPTION '% is submitted already: take it back first.', to_char(v_billed, 'Mon YYYY') USING ERRCODE = 'PT409';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.mkt_sold_due(v_month, v_month, p_id)) THEN
    RAISE EXCEPTION '% is not billed in %.', v_d.name, to_char(v_month, 'Mon YYYY') USING ERRCODE = '22023';
  END IF;
  IF v_billed IS NULL AND v_month = v_d.first_month THEN
    UPDATE public.mkt_sold SET deleted_at = now(), deleted_by = auth.uid(), rev = rev + 1, updated_by = auth.uid(), updated_at = now() WHERE id = v_d.id
    RETURNING * INTO v_d;
    RETURN jsonb_build_object('id', v_d.id, 'rev', v_d.rev, 'did', 'removed');
  END IF;
  v_last := (v_month - interval '1 month')::date;
  UPDATE public.mkt_sold SET last_month = least(last_month, v_last), rev = rev + 1, updated_by = auth.uid(), updated_at = now() WHERE id = v_d.id;
  RETURN jsonb_build_object('id', v_d.id, 'rev', v_d.rev + 1, 'did', 'stopped', 'last', least(v_d.last_month, v_last), 'was', v_d.last_month);
END
$fn$;

-- A line taken off put back, within the hour.
CREATE OR REPLACE FUNCTION public.mkt_sold_restore(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_rev integer;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'Billing is the manager''s.');
  UPDATE public.mkt_sold SET deleted_at = NULL, deleted_by = NULL, rev = rev + 1, updated_by = auth.uid(), updated_at = now()
   WHERE id = p_id AND deleted_at > now() - interval '1 hour'
  RETURNING rev INTO v_rev;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'It can no longer be put back.' USING ERRCODE = 'P0002';
  END IF;
  RETURN jsonb_build_object('id', p_id, 'rev', v_rev);
END
$fn$;

-- The task just made was started for this line (New Task, opened from Billing): the line knows its tasks.
CREATE OR REPLACE FUNCTION public.mkt_sold_task(p_sold uuid, p_project uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'Billing is the manager''s.');
  UPDATE public.mkt_projects p SET sold_id = p_sold
   WHERE p.id = p_project AND p.deleted_at IS NULL
     AND EXISTS (SELECT 1 FROM public.mkt_sold d WHERE d.id = p_sold AND d.deleted_at IS NULL AND d.subsidiary_id = p.subsidiary_id);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That line is not on this company''s bill any more.' USING ERRCODE = 'P0002';
  END IF;
END
$fn$;

-- ── 3. A bill is a line's month ─────────────────────────────────────────────────────────────────────────────────────

-- Submitted: these lines — lines sold and product projects alike, by their id — for the month, each kept with its amount and its words as
-- they were (Finance's: "Monthly ads, Dealers - Dec'26"). p_seen { id: amount }: what stood on the page that sends them; another amount by
-- now, and nothing is submitted. One submitted already is left as it is. In a month Finance has closed nothing is: their import refuses it, and
-- the line would read Submitted for ever. Production's text (2026-12-27), its loop by line.
DROP FUNCTION IF EXISTS public.mkt_bill_confirm(date, uuid[]);
CREATE OR REPLACE FUNCTION public.mkt_bill_confirm(p_month date, p_projects uuid[], p_seen jsonb DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_today  date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  v_now    date := v_today - (extract(day FROM v_today)::integer - 1);
  v_month  date;
  v_id     uuid;
  v_p      public.mkt_projects;
  v_d      public.mkt_sold;
  v_sold   boolean;
  v_part   integer;
  v_amount numeric;
  v_called text;
  v_sub    uuid;
  v_name   text;
  v_bill   uuid;
  v_n      integer := 0;
  v_out    jsonb := '[]'::jsonb;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'Confirming billing is the manager''s.');
  IF p_month IS NULL THEN
    RAISE EXCEPTION 'Pick the month.' USING ERRCODE = '22023';
  END IF;
  v_month := p_month - (extract(day FROM p_month)::integer - 1);
  IF v_month > v_now THEN
    RAISE EXCEPTION 'A month still to come is not billed yet.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.period_locks l WHERE l.period_month = v_month AND l.is_locked) THEN
    RAISE EXCEPTION 'Finance has closed %: nothing more is submitted in it.', to_char(v_month, 'Mon YYYY') USING ERRCODE = '22023';
  END IF;
  IF coalesce(cardinality(p_projects), 0) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'Pick what to confirm — at most 200 at once.' USING ERRCODE = '22023';
  END IF;
  -- One after another in one order, so that two submitting at once wait for each other.
  FOR v_id IN SELECT DISTINCT x FROM unnest(p_projects) x ORDER BY x LOOP
    SELECT * INTO v_d FROM public.mkt_sold WHERE id = v_id AND deleted_at IS NULL FOR UPDATE;
    v_sold := FOUND;
    IF v_sold THEN
      SELECT s.part, s.amount INTO v_part, v_amount FROM public.mkt_sold_due(v_month, v_month, v_id) s;
      IF NOT FOUND THEN
        RAISE EXCEPTION '% is not billed in %.', v_d.name, to_char(v_month, 'Mon YYYY') USING ERRCODE = '22023';
      END IF;
      v_called := v_d.name;
      v_sub := v_d.subsidiary_id;
      v_name := v_d.name || CASE WHEN v_d.note <> '' THEN ', ' || v_d.note ELSE '' END
                         || CASE WHEN v_d.over_months > 1 THEN ' (' || v_part || ' of ' || v_d.over_months || ')' ELSE '' END;
    ELSE
      SELECT * INTO v_p FROM public.mkt_projects WHERE id = v_id FOR UPDATE;
      IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.mkt_bill_due(v_month, v_month) d WHERE d.project_id = v_id) THEN
        RAISE EXCEPTION '% is not billed in %.', coalesce(v_p.track_id, 'That line'), to_char(v_month, 'Mon YYYY')
          USING ERRCODE = '22023';
      END IF;
      v_called := v_p.track_id;
      v_amount := v_p.bill_amount;
      v_sub := v_p.subsidiary_id;
      v_name := (SELECT pv.name FROM public.mkt_product_versions pv
                  WHERE pv.product_id = v_p.product_id AND pv.version = v_p.product_version);
      v_name := coalesce(nullif(btrim(v_name), ''), v_p.title);
    END IF;
    CONTINUE WHEN EXISTS (SELECT 1 FROM public.mkt_bills b WHERE coalesce(b.sold_id, b.project_id) = v_id AND b.month = v_month AND b.status = 'confirmed');
    IF v_amount IS NULL THEN
      RAISE EXCEPTION '%: give it its amount first.', v_called USING ERRCODE = '22023';
    END IF;
    IF p_seen ? v_id::text AND (p_seen ->> v_id::text)::numeric IS DISTINCT FROM v_amount THEN
      RAISE EXCEPTION '% is RM % now: nothing was submitted.', v_called, trim(to_char(v_amount, 'FM999,999,999,999,990.00')) USING ERRCODE = 'PT409';
    END IF;
    INSERT INTO public.mkt_bills (project_id, sold_id, month, subsidiary_id, amount, words, confirmed_by, confirmed_name)
    VALUES (CASE WHEN NOT v_sold THEN v_id END, CASE WHEN v_sold THEN v_id END, v_month, v_sub, v_amount,
            left(v_name, 180) || ' - ' || to_char(v_month, 'Mon') || '''' || to_char(v_month, 'YY'),
            auth.uid(), public.mkt_actor())
    RETURNING id INTO v_bill;
    IF NOT v_sold THEN
      PERFORM public.mkt_log(v_id, 'billing confirmed', p_data => jsonb_build_object('month', to_char(v_month, 'YYYY-MM')));
    END IF;
    v_n := v_n + 1;
    v_out := v_out || jsonb_build_array(jsonb_build_object('id', v_bill, 'line', v_id, 'sub', v_sub, 'amount', v_amount));
  END LOOP;
  RETURN public.mkt_billing(v_month) || jsonb_build_object('confirmed', v_n, 'bills', v_out);
END
$fn$;

SELECT pg_temp.swap_check('public.mkt_bill_withdraw(uuid)',
$q$PERFORM public.mkt_log(v_b.project_id, 'billing withdrawn', p_data => jsonb_build_object('month', to_char(v_b.month, 'YYYY-MM')));$q$,
$q$-- A line sold has no trail (2026-12-27): the bill keeps who took it back and when.
  IF v_b.project_id IS NOT NULL THEN
    PERFORM public.mkt_log(v_b.project_id, 'billing withdrawn', p_data => jsonb_build_object('month', to_char(v_b.month, 'YYYY-MM')));
  END IF;$q$);

-- Several taken back at once — a whole submission undone — or none of them.
CREATE OR REPLACE FUNCTION public.mkt_bills_withdraw(p_bills uuid[])
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_id uuid;
  v_n  integer := 0;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'Withdrawing a confirmation is the manager''s.');
  IF coalesce(cardinality(p_bills), 0) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'Pick what to take back.' USING ERRCODE = '22023';
  END IF;
  FOR v_id IN SELECT DISTINCT x FROM unnest(p_bills) x ORDER BY x LOOP
    PERFORM public.mkt_bill_withdraw(v_id);
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END
$fn$;

-- The month's billing by line: a line sold stands beside the projects', with the same keys — no project, no Track ID — and what for, which
-- part of how many.
SELECT pg_temp.swap_check('public.mkt_billing(date)',
$q$WHERE p.id = ANY (v_ids)), '[]'::jsonb),
    'subs', coalesce(($q$,
$q$WHERE p.id = ANY (v_ids)), '[]'::jsonb) || coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'project', NULL, 'sold', d.id, 'track', '', 'title', d.name, 'note', d.note, 'sub', d.subsidiary_id, 'status', 'sold',
               'product', d.name, 'kind', d.kind, 'doneAt', NULL, 'from', d.first_month, 'until', d.last_month,
               'part', s.part, 'over', d.over_months, 'amount', s.amount,
               'bill', (SELECT jsonb_build_object('id', b.id, 'amount', b.amount, 'words', b.words, 'by', b.confirmed_name,
                                                  'at', b.confirmed_at,
                                                  'invoice', (SELECT jsonb_build_object('no', i.invoice_no, 'status', i.status)
                                                                FROM public.invoices i WHERE i.id = b.invoice_id AND i.status <> 'voided'))
                          FROM public.mkt_bills b WHERE b.sold_id = d.id AND b.month = v_month AND b.status = 'confirmed'))
             ORDER BY d.kind DESC, d.created_at, d.id)
        FROM public.mkt_sold_due(v_month, v_month) s
        JOIN public.mkt_sold d ON d.id = s.sold_id), '[]'::jsonb),
    'subs', coalesce(($q$);

SELECT pg_temp.swap_check('public.mkt_billing(date)',
$q$WHERE x.id IN (SELECT p.subsidiary_id FROM public.mkt_projects p WHERE p.id = ANY (v_ids))), '[]'::jsonb),$q$,
$q$WHERE x.id IN (SELECT p.subsidiary_id FROM public.mkt_projects p WHERE p.id = ANY (v_ids)
                      UNION SELECT d.subsidiary_id FROM public.mkt_sold_due(v_month, v_month) s JOIN public.mkt_sold d ON d.id = s.sold_id)), '[]'::jsonb),$q$);

SELECT pg_temp.swap_check('public.mkt_billing(date)',
$q$FROM public.mkt_bill_due((v_now - interval '24 months')::date, v_now) d
               WHERE d.month <> v_month
                 AND NOT EXISTS (SELECT 1 FROM public.mkt_bills b
                                  WHERE b.project_id = d.project_id AND b.month = d.month AND b.status = 'confirmed')$q$,
$q$FROM (SELECT m.project_id AS line, m.month FROM public.mkt_bill_due((v_now - interval '24 months')::date, v_now) m
                      UNION ALL
                      SELECT s.sold_id, s.month FROM public.mkt_sold_due((v_now - interval '24 months')::date, v_now) s) d
               WHERE d.month <> v_month
                 AND NOT EXISTS (SELECT 1 FROM public.mkt_bills b
                                  WHERE coalesce(b.sold_id, b.project_id) = d.line AND b.month = d.month AND b.status = 'confirmed')$q$);

-- ── 4. Finance's import, by line ────────────────────────────────────────────────────────────────────────────────────

-- What Finance reads of a line sold: where a project says its Track ID it says how often it is billed; its words and its amount are the bill's.
SELECT pg_temp.swap_check('public.mkt_bill_import_preview(date)',
$q$'project', p.id, 'track', p.track_id, 'title', p.title, 'words', b.words,$q$,
$q$'project', p.id, 'track', coalesce(p.track_id, CASE WHEN d.kind = 'recurring' THEN 'Recurring' ELSE 'One-time' END), 'title', coalesce(p.title, d.name), 'words', b.words,$q$);
SELECT pg_temp.swap_check('public.mkt_bill_import_preview(date)',
$q$ORDER BY coalesce(c.short_code, s.name), s.name, p.track_id, b.id)
        FROM public.mkt_bills b
        JOIN public.mkt_projects p ON p.id = b.project_id$q$,
$q$ORDER BY coalesce(c.short_code, s.name), s.name, p.track_id, d.kind DESC, d.created_at, b.id)
        FROM public.mkt_bills b
        LEFT JOIN public.mkt_projects p ON p.id = b.project_id
        LEFT JOIN public.mkt_sold d ON d.id = b.sold_id$q$);
SELECT pg_temp.swap_check('public.mkt_bill_import_preview(date)',
$q$LEFT JOIN public.mkt_products pr ON pr.id = p.product_id$q$,
$q$LEFT JOIN public.mkt_products pr ON pr.id = coalesce(d.product_id, p.product_id)$q$);

SELECT pg_temp.swap_check('public.mkt_bill_import(date)',
$q$PERFORM pg_advisory_xact_lock(hashtext('mkt_bill_import:' || v_month::text));$q$,
$q$PERFORM pg_advisory_xact_lock(hashtext('mkt_bill_import:' || v_month::text));
  -- The month's lines held while they are put on invoices (2026-12-27): one being taken back is waited for, one taken back after finds its invoice.
  PERFORM 1 FROM public.mkt_bills b WHERE b.month = v_month AND b.status = 'confirmed' ORDER BY b.id FOR UPDATE;$q$);
SELECT pg_temp.swap_check('public.mkt_bill_import(date)',
$q$array_agg(b.id ORDER BY p.track_id, b.id) AS bills
      FROM public.mkt_bills b
      JOIN public.mkt_projects p ON p.id = b.project_id$q$,
$q$array_agg(b.id ORDER BY p.track_id, d.kind DESC, d.created_at, b.id) AS bills
      FROM public.mkt_bills b
      LEFT JOIN public.mkt_projects p ON p.id = b.project_id
      LEFT JOIN public.mkt_sold d ON d.id = b.sold_id$q$);
SELECT pg_temp.swap_check('public.mkt_bill_import(date)',
$q$JOIN public.mkt_bills b ON b.id = u.id
      JOIN public.mkt_projects p ON p.id = b.project_id
      LEFT JOIN public.mkt_products pr ON pr.id = p.product_id;$q$,
$q$JOIN public.mkt_bills b ON b.id = u.id
      LEFT JOIN public.mkt_projects p ON p.id = b.project_id
      LEFT JOIN public.mkt_sold d ON d.id = b.sold_id
      LEFT JOIN public.mkt_products pr ON pr.id = coalesce(d.product_id, p.product_id);$q$);

-- ── The page's one read ─────────────────────────────────────────────────────────────────────────────────────────────

-- Billing whole — Marketing · Manage: the companies (the group's, and whoever else has a line); the products on the list, at the version on
-- sale today; every line — sold, or a product project's — with each of its months from the first there is anything of (three years back at
-- most) to a year ahead: how much, and how it stands — `open` to submit · `soon` its month has not begun · `sub` submitted, Finance has not
-- billed it (a draft of theirs says its number already) · `sent` billed, the invoice issued · `paid`. A voided invoice counts as none.
-- `closed`: the months Finance has closed. A line's task says which workflow it is of, and whether it still covers it: one cancelled does
-- not, nor, on a recurring line, one that is done. `read`: the moment it was read, in milliseconds — of two answers the page takes the later.
CREATE OR REPLACE FUNCTION public.mkt_bill_book()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  v_now   date := v_today - (extract(day FROM v_today)::integer - 1);
  v_old   date := (v_now - interval '36 months')::date;
  v_to    date := (v_now + interval '12 months')::date;
  v_from  date;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'Billing is the manager''s.');
  v_from := greatest(v_old, least(v_now, (SELECT min(d.first_month) FROM public.mkt_sold d WHERE d.deleted_at IS NULL),
                                  (SELECT min(b.month) FROM public.mkt_bills b WHERE b.status = 'confirmed'),
                                  (SELECT min(m.month) FROM public.mkt_bill_due(v_old, v_now) m)));
  RETURN (
    WITH due AS (
      SELECT s.sold_id AS line, s.month, s.part, s.amount FROM public.mkt_sold_due(v_from, v_to) s
      UNION ALL
      SELECT p.id, m.month, 1, p.bill_amount FROM public.mkt_bill_due(v_from, v_now) m JOIN public.mkt_projects p ON p.id = m.project_id
    ), live AS (
      SELECT coalesce(b.sold_id, b.project_id) AS line, b.month, b.id, b.amount, b.confirmed_name, (b.confirmed_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date AS on_day,
             i.id AS invoice, i.invoice_no, i.status::text AS st, i.invoice_date,
             CASE WHEN i.status::text IN ('paid', 'paid_via_netting') THEN coalesce(
               (SELECT v.payment_date FROM public.payment_vouchers v WHERE v.id = i.settlement_voucher_id),
               (SELECT max(v.payment_date) FROM public.payment_vouchers v WHERE v.invoice_id = i.id AND v.direction = 'credit' AND v.status::text <> 'voided')) END AS paid_on
        FROM public.mkt_bills b
        LEFT JOIN public.invoices i ON i.id = b.invoice_id AND i.status::text <> 'voided'
       WHERE b.status = 'confirmed' AND b.month >= v_from
    ), cells AS (
      SELECT coalesce(d.line, l.line) AS line, jsonb_agg(jsonb_build_object(
               'month', coalesce(d.month, l.month), 'part', d.part, 'amount', coalesce(l.amount, d.amount),
               'is', CASE WHEN l.id IS NULL AND d.month > v_now THEN 'soon' WHEN l.id IS NULL THEN 'open' WHEN l.st IS NULL OR l.st = 'draft' THEN 'sub'
                          WHEN l.st IN ('paid', 'paid_via_netting') THEN 'paid' ELSE 'sent' END,
               'bill', CASE WHEN l.id IS NOT NULL THEN jsonb_build_object('id', l.id, 'on', l.on_day, 'by', l.confirmed_name, 'no', l.invoice_no,
                                                                          'billed', l.invoice_date, 'paid', l.paid_on) END)
             ORDER BY coalesce(d.month, l.month)) AS months
        FROM due d FULL JOIN live l ON l.line = d.line AND l.month = d.month
       GROUP BY 1
    ), sale AS (
      -- The version of each product on the list today, as mkt_product_in_effect says.
      SELECT DISTINCT ON (p.id) p.id, v.version, v.name, v.kind, v.price, v.effective_to, p.created_at
        FROM public.mkt_products p JOIN public.mkt_product_versions v ON v.product_id = p.id
       WHERE p.status = 'active' AND p.deleted_at IS NULL AND v.effective_from <= v_today
       ORDER BY p.id, v.version DESC
    ), ver AS (
      -- What is in a version: its workflows, by the name and the sign they have now, how many of each, whether New Task offers them.
      SELECT pv.product_id, pv.version, jsonb_agg(jsonb_build_object(
               'name', coalesce(wv.name, public.mkt_flow_called(w.action, w.tname), i.it ->> 'name'), 'icon', coalesce(wv.icon, w.icon),
               'n', (i.it ->> 'qty')::integer, 'flow', w.id, 'saved', coalesce(w.version, 0) > 0) ORDER BY g.o, i.o) AS items
        FROM public.mkt_product_versions pv
        CROSS JOIN LATERAL jsonb_array_elements(pv.groups) WITH ORDINALITY AS g(v, o)
        CROSS JOIN LATERAL jsonb_array_elements(coalesce(g.v -> 'items', '[]'::jsonb)) WITH ORDINALITY AS i(it, o)
        LEFT JOIN public.mkt_workflows w ON w.id::text = i.it ->> 'workflow'
        LEFT JOIN public.mkt_workflow_versions wv ON wv.workflow_id = w.id AND wv.version = w.version
       WHERE (i.it ->> 'qty')::integer > 0
         AND ((pv.product_id, pv.version) IN (SELECT x.id, x.version FROM sale x)
              OR (pv.product_id, pv.version) IN (SELECT d.product_id, d.product_version FROM public.mkt_sold d WHERE d.deleted_at IS NULL)
              OR (pv.product_id, pv.version) IN (SELECT p.product_id, p.product_version FROM public.mkt_projects p JOIN cells c ON c.line = p.id))
       GROUP BY pv.product_id, pv.version
    ), lines AS (
      SELECT d.subsidiary_id AS co, d.created_at, d.id, jsonb_build_object(
               'id', d.id, 'project', NULL, 'co', d.subsidiary_id, 'product', d.product_id, 'name', d.name, 'note', d.note, 'kind', d.kind,
               'first', d.first_month, 'last', d.last_month, 'over', d.over_months, 'rev', d.rev, 'items', coalesce(ver.items, '[]'::jsonb),
               'prices', (SELECT jsonb_agg(jsonb_build_object('month', pr.month, 'amount', pr.amount, 'given', pr.given_on) ORDER BY pr.month)
                            FROM public.mkt_sold_prices pr WHERE pr.sold_id = d.id),
               'tasks', coalesce((SELECT jsonb_agg(jsonb_build_object('id', t.id, 'code', t.track_id, 'name', t.title, 'done', t.status = 'done', 'flow', t.workflow_id,
                                                                      'covers', t.status <> 'cancelled' AND NOT (d.kind = 'recurring' AND t.status = 'done'))
                                                   ORDER BY t.created_at, t.id)
                                    FROM public.mkt_projects t WHERE t.sold_id = d.id AND t.deleted_at IS NULL), '[]'::jsonb),
               'months', c.months) AS line
        FROM public.mkt_sold d
        JOIN cells c ON c.line = d.id
        LEFT JOIN ver ON ver.product_id = d.product_id AND ver.version = d.product_version
       WHERE d.deleted_at IS NULL
      UNION ALL
      SELECT p.subsidiary_id, p.created_at, p.id, jsonb_build_object(
               'id', p.id, 'project', p.track_id, 'co', p.subsidiary_id, 'product', p.product_id, 'name', pv.name, 'note', '', 'kind', pv.kind,
               'first', p.bill_from, 'last', p.bill_until, 'over', 1, 'rev', 0, 'items', coalesce(ver.items, '[]'::jsonb), 'prices', '[]'::jsonb,
               'tasks', '[]'::jsonb, 'months', c.months)
        FROM public.mkt_projects p
        JOIN cells c ON c.line = p.id
        JOIN public.mkt_product_versions pv ON pv.product_id = p.product_id AND pv.version = p.product_version
        LEFT JOIN ver ON ver.product_id = p.product_id AND ver.version = p.product_version
    )
    SELECT jsonb_build_object(
      'read', extract(epoch FROM now()) * 1000, 'today', v_today, 'now', v_now, 'from', v_from, 'to', v_to,
      'closed', coalesce((SELECT jsonb_agg(DISTINCT k.period_month) FROM public.period_locks k WHERE k.is_locked AND k.period_month BETWEEN v_from AND v_now), '[]'::jsonb),
      'cos', coalesce((SELECT jsonb_agg(jsonb_build_object('id', x.id, 'code', x.code, 'name', x.name, 'group', x.company_id IS NOT NULL)
                                        ORDER BY x.sort_order, lower(x.name))
                         FROM public.mkt_subsidiaries x
                        WHERE (x.active AND x.company_id IS NOT NULL) OR x.id IN (SELECT l.co FROM lines l)), '[]'::jsonb),
      'goods', coalesce((SELECT jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'kind', x.kind, 'price', nullif(x.price, 0),
                                                             'items', coalesce(ver.items, '[]'::jsonb)) ORDER BY x.created_at, x.id)
                           FROM sale x LEFT JOIN ver ON ver.product_id = x.id AND ver.version = x.version
                          WHERE x.effective_to IS NULL OR x.effective_to >= v_today), '[]'::jsonb),
      'lines', coalesce((SELECT jsonb_agg(l.line ORDER BY l.created_at, l.id) FROM lines l), '[]'::jsonb)));
END
$fn$;

-- ── 5. Builder › Product ────────────────────────────────────────────────────────────────────────────────────────────

-- What is in a product, checked as the Product Builder's is (mkt_product_groups). A workflow in it is called what the workflow is called:
-- the draft keeps no name of its own (the Product List renames and deletes by name — this is none of its items), a version kept writes the
-- name down, and the version of the workflow where one is saved.
CREATE OR REPLACE FUNCTION public.mkt_pack_groups(p_groups jsonb, p_kept boolean)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
             'name', CASE WHEN p_kept AND g.v ->> 'name' = '' THEN 'Workflows' ELSE g.v ->> 'name' END,
             'items', coalesce((
               SELECT jsonb_agg(CASE WHEN w.id IS NULL THEN i.it
                                     WHEN NOT p_kept THEN i.it || jsonb_build_object('name', '')
                                     ELSE i.it || jsonb_build_object('name', left(public.mkt_flow_called(w.action, w.tname), 60))
                                               || CASE WHEN w.version > 0 THEN jsonb_build_object('workflowVersion', w.version) ELSE '{}'::jsonb END END
                                ORDER BY i.o)
                 FROM jsonb_array_elements(g.v -> 'items') WITH ORDINALITY AS i(it, o)
                 LEFT JOIN public.mkt_workflows w ON w.id::text = i.it ->> 'workflow'
                WHERE NOT p_kept OR w.id IS NOT NULL OR i.it ->> 'name' <> ''), '[]'::jsonb)) ORDER BY g.o)
      FROM jsonb_array_elements(public.mkt_product_groups(p_groups, false)) WITH ORDINALITY AS g(v, o)), '[]'::jsonb);
END
$fn$;

-- A name no other product has — in its draft or as it was last saved: the second of two gets a number. None given stays none.
CREATE OR REPLACE FUNCTION public.mkt_pack_free(p_name text, p_id uuid)
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_name text := btrim(left(btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g')), 60));
  v_as   text := v_name;
  n      integer := 1;
BEGIN
  WHILE v_name <> '' AND EXISTS (SELECT 1 FROM public.mkt_products p
                                   LEFT JOIN public.mkt_product_versions v ON v.product_id = p.id AND v.version = p.version
                                  WHERE p.id IS DISTINCT FROM p_id AND p.deleted_at IS NULL AND lower(v_as) IN (lower(p.name), lower(v.name))) LOOP
    n := n + 1;
    v_as := btrim(left(v_name, 56)) || ' ' || n;
  END LOOP;
  RETURN v_as;
END
$fn$;

ALTER TABLE public.mkt_products ADD COLUMN IF NOT EXISTS last_save jsonb;
COMMENT ON COLUMN public.mkt_products.last_save IS 'The Builder''s last save of it (2026-12-27): {key — that save''s own, rev — the draft count it left}. The same save asked again is answered, not done again.';

-- A product saved, as a workflow is (mkt_flow_save): made (p_rev null; p_id, where given, is the id its browser calls it by), or what changed
-- of its draft — name, groups, price, kind — on the count it was read at; and with p_publish, Save: kept as a version, on Billing's list from
-- today at that price — or at none, until somebody types one. One retired is a draft again once it is changed. Nothing sent and nothing to
-- keep: nothing happens. p_key is this save's own: asked again with it, for want of an answer, it is answered as it was and done once.
CREATE OR REPLACE FUNCTION public.mkt_pack_save(p_id uuid, p_rev integer, p_patch jsonb, p_publish boolean DEFAULT false, p_key uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_today  date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  v_patch  jsonb := coalesce(p_patch, '{}'::jsonb);
  v_p      public.mkt_products;
  v_new    boolean := p_rev IS NULL;
  v_id     uuid;
  v_groups jsonb;
  v_intake integer;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'The Product Builder is the manager''s.');
  IF jsonb_typeof(v_patch) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Nothing to save.' USING ERRCODE = '22023';
  END IF;
  v_patch := coalesce((SELECT jsonb_object_agg(e.key, e.value) FROM jsonb_each(v_patch) e WHERE e.key IN ('name', 'groups', 'price', 'kind')), '{}'::jsonb);
  -- One name at a time: two people naming the same thing at once get two names.
  PERFORM pg_advisory_xact_lock(hashtext('mkt_products:name'));
  SELECT * INTO v_p FROM public.mkt_products WHERE id = p_id FOR UPDATE;
  IF (NOT FOUND AND NOT v_new) OR v_p.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'That product is not there any more.' USING ERRCODE = 'P0002';
  END IF;
  IF v_p.id IS NOT NULL THEN
    IF v_p.last_save ->> 'key' = p_key::text AND (v_p.last_save ->> 'rev')::integer = v_p.draft_rev THEN
      RETURN jsonb_build_object('id', v_p.id, 'rev', v_p.draft_rev, 'version', CASE WHEN v_p.status = 'active' THEN v_p.version ELSE 0 END, 'name', v_p.name,
                              'saved', v_p.status = 'active' AND v_p.published_rev = v_p.draft_rev);
    END IF;
    IF p_rev IS DISTINCT FROM v_p.draft_rev THEN
      RAISE EXCEPTION '% changed this product since you opened it — reload to see it.',
        coalesce((SELECT u.name FROM public.users u WHERE u.id = v_p.updated_by), 'Somebody') USING ERRCODE = 'PT409';
    END IF;
    IF v_p.status = 'retired' AND (v_patch <> '{}'::jsonb OR coalesce(p_publish, false)) THEN
      UPDATE public.mkt_products SET status = 'draft', retired_on = NULL WHERE id = p_id;
    END IF;
  END IF;
  IF v_patch ? 'name' THEN
    v_patch := v_patch || jsonb_build_object('name', public.mkt_pack_free(v_patch ->> 'name', p_id));
  END IF;
  IF v_patch ? 'groups' THEN
    v_patch := v_patch || jsonb_build_object('groups', public.mkt_pack_groups(v_patch -> 'groups', false));
  END IF;
  IF v_patch -> 'price' = '0'::jsonb THEN
    v_patch := v_patch || '{"price": null}'::jsonb;
  END IF;
  IF v_new OR v_patch <> '{}'::jsonb THEN
    v_id := (public.mkt_product_save(CASE WHEN NOT v_new THEN p_id END, p_rev, v_patch) ->> 'id')::uuid;
    UPDATE public.mkt_products SET id = coalesce(p_id, id) WHERE id = v_id RETURNING * INTO v_p;
  END IF;

  IF coalesce(p_publish, false) AND (v_p.status <> 'active' OR v_p.published_rev IS DISTINCT FROM v_p.draft_rev) THEN
    IF v_p.name = '' THEN
      RAISE EXCEPTION 'Name the product first.' USING ERRCODE = '22023';
    END IF;
    IF v_p.published_rev IS DISTINCT FROM v_p.draft_rev THEN
      v_groups := public.mkt_pack_groups(v_p.groups, true);
      -- Its intake minutes, where it has some that are published: a product project started on it asks for them.
      v_intake := (SELECT nullif(t.version, 0) FROM public.mkt_minutes_templates t WHERE t.id = v_p.intake_id);
      INSERT INTO public.mkt_product_versions (product_id, version, name, description, kind, groups, intake_id, intake_version, price, cost,
                                               effective_from, effective_to, note, published_by)
      VALUES (v_p.id, v_p.version + 1, v_p.name, v_p.description, v_p.kind, v_groups, CASE WHEN v_intake IS NOT NULL THEN v_p.intake_id END, v_intake,
              nullif(v_p.price, 0), v_p.cost, v_today, NULL,
              public.mkt_product_included(v_groups) || CASE WHEN v_p.kind = 'recurring' THEN ' / month' ELSE '' END, auth.uid());
      v_p.version := v_p.version + 1;
    END IF;
    UPDATE public.mkt_products
       SET version = v_p.version, published_rev = draft_rev, status = 'active', effective_from = v_today, effective_to = NULL,
           updated_by = auth.uid(), updated_at = now()
     WHERE id = v_p.id
    RETURNING * INTO v_p;
  END IF;
  IF p_key IS NOT NULL THEN
    UPDATE public.mkt_products SET last_save = jsonb_build_object('key', p_key, 'rev', draft_rev) WHERE id = v_p.id;
  END IF;
  RETURN jsonb_build_object('id', v_p.id, 'rev', v_p.draft_rev, 'version', CASE WHEN v_p.status = 'active' THEN v_p.version ELSE 0 END, 'name', v_p.name,
                              'saved', v_p.status = 'active' AND v_p.published_rev = v_p.draft_rev);
END
$fn$;

-- A copy of one as its draft stands, with everything the page does not show — its words, its intake minutes, its cost, the account Finance's
-- import posts it to (mkt_product_duplicate) —, a draft under the id its browser calls it by (p_new; asked twice, one copy). It is called
-- "… copy": a name of its own.
CREATE OR REPLACE FUNCTION public.mkt_pack_copy(p_id uuid, p_new uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_p  public.mkt_products;
  v_id uuid;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'The Product Builder is the manager''s.');
  IF p_new IS NULL THEN
    RAISE EXCEPTION 'Nothing to copy it to.' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('mkt_products:name'));
  IF NOT EXISTS (SELECT 1 FROM public.mkt_products WHERE id = p_new) THEN
    SELECT * INTO v_p FROM public.mkt_products WHERE id = p_id AND deleted_at IS NULL;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'That product is not there any more.' USING ERRCODE = 'P0002';
    END IF;
    v_id := (public.mkt_product_duplicate(p_id) ->> 'id')::uuid;
    UPDATE public.mkt_products SET id = p_new, name = public.mkt_pack_free(left(coalesce(nullif(v_p.name, ''), 'New product'), 55) || ' copy', v_id) WHERE id = v_id;
  END IF;
  SELECT * INTO v_p FROM public.mkt_products WHERE id = p_new;
  RETURN jsonb_build_object('id', v_p.id, 'rev', v_p.draft_rev, 'version', v_p.version, 'name', v_p.name);
END
$fn$;

-- What was changed since it was last saved, taken back: the draft is that version again.
CREATE OR REPLACE FUNCTION public.mkt_pack_undo(p_id uuid, p_rev integer)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_v public.mkt_product_versions;
  v_r jsonb;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'The Product Builder is the manager''s.');
  SELECT v.* INTO v_v FROM public.mkt_products p JOIN public.mkt_product_versions v ON v.product_id = p.id AND v.version = p.version
   WHERE p.id = p_id AND p.deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'It was never saved.' USING ERRCODE = '22023';
  END IF;
  v_r := public.mkt_pack_save(p_id, p_rev, jsonb_build_object('name', v_v.name, 'kind', v_v.kind, 'groups', v_v.groups, 'price', v_v.price));
  UPDATE public.mkt_products SET published_rev = draft_rev, status = 'active' WHERE id = p_id;
  RETURN v_r || '{"saved": true}'::jsonb;
END
$fn$;

-- A product nobody gave a price is on Billing's list, never in a quotation.
SELECT pg_temp.swap_check('public.mkt_quote_book()',
$q$WHERE p.status = 'active' AND p.deleted_at IS NULL
                             AND (v.effective_to IS NULL$q$,
$q$WHERE p.status = 'active' AND p.deleted_at IS NULL AND v.price > 0
                             AND (v.effective_to IS NULL$q$);

-- ── 6. New Task, opened with a line sold or a product ───────────────────────────────────────────────────────────────

-- Its workflows, one task each — a workflow that is in it twice, twice —, every month where it is sold so, but those a task of the line covers
-- already (as mkt_bill_book says): for whoever manages; nothing for anybody else, and nothing where none of its workflows is saved, or none
-- is left.
CREATE OR REPLACE FUNCTION public.mkt_task_pack(p_links jsonb)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_sold text := lower(btrim(coalesce(p_links ->> 'sold', '')));
  v_prod text := lower(btrim(coalesce(p_links ->> 'product', '')));
  v_line uuid;
  v_name text;
  v_kind text;
  v_id   uuid;
  v_ver  integer;
  v_jobs jsonb;
BEGIN
  IF (v_sold = '' AND v_prod = '') OR NOT coalesce(public.has_any_action(ARRAY['marketing.manage']), false) THEN
    RETURN NULL;
  END IF;
  IF v_sold <> '' THEN
    SELECT d.id, d.name || CASE WHEN d.note <> '' THEN ', ' || d.note ELSE '' END, d.kind, d.product_id, d.product_version INTO v_line, v_name, v_kind, v_id, v_ver
      FROM public.mkt_sold d WHERE d.id::text = v_sold AND d.deleted_at IS NULL;
  ELSE
    SELECT p.id, public.mkt_product_in_effect(p.id) INTO v_id, v_ver FROM public.mkt_products p WHERE p.id::text = v_prod;
    SELECT v.name, v.kind INTO v_name, v_kind FROM public.mkt_product_versions v WHERE v.product_id = v_id AND v.version = v_ver;
  END IF;
  SELECT jsonb_agg(j.flow ORDER BY j.g, j.i, j.k) INTO v_jobs
    FROM (SELECT w.id AS flow, g.o AS g, i.o AS i, k.n AS k, row_number() OVER (PARTITION BY w.id ORDER BY g.o, i.o, k.n) AS nth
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
              THEN jsonb_build_object('name', v_name, 'every', CASE WHEN v_kind = 'recurring' THEN 'month' ELSE '' END, 'jobs', v_jobs) END;
END
$fn$;

SELECT pg_temp.swap_check('public.mkt_new_task(jsonb)',
$q$'drafts', public.mkt_new_drafts(),$q$,
$q$'drafts', public.mkt_new_drafts(),
    'pack', public.mkt_task_pack(p_links),$q$);

-- The workflows the lines still billed are sold with, each with one line that says so. A product deleted takes no line with it: the line goes on by
-- the version it was sold as, and starts its tasks from that version's workflows.
CREATE OR REPLACE FUNCTION public.mkt_sold_flows()
RETURNS TABLE (flow uuid, says text)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
BEGIN
  RETURN QUERY
  SELECT DISTINCT ON (w.id) w.id, d.name || ' is sold to ' || s.name
    FROM public.mkt_sold d
    JOIN public.mkt_subsidiaries s ON s.id = d.subsidiary_id
    JOIN public.mkt_product_versions pv ON pv.product_id = d.product_id AND pv.version = d.product_version
    CROSS JOIN LATERAL jsonb_array_elements(pv.groups) AS g(v)
    CROSS JOIN LATERAL jsonb_array_elements(coalesce(g.v -> 'items', '[]'::jsonb)) AS i(it)
    JOIN public.mkt_workflows w ON w.id::text = i.it ->> 'workflow'
   WHERE d.deleted_at IS NULL
     AND coalesce(d.last_month, CASE WHEN d.kind = 'one' THEN (d.first_month + make_interval(months => d.over_months - 1))::date END, v_today)
         >= v_today - (extract(day FROM v_today)::integer - 1)
   ORDER BY w.id, d.created_at, d.id;
END
$fn$;

SELECT pg_temp.swap_check('public.mkt_workflows()',
$q$'inUse', EXISTS (SELECT 1 FROM public.mkt_projects pj WHERE pj.workflow_id = w.id)$q$,
$q$'inUse', w.id IN (SELECT x.flow FROM public.mkt_sold_flows() x)
                        OR EXISTS (SELECT 1 FROM public.mkt_projects pj WHERE pj.workflow_id = w.id)$q$);
SELECT pg_temp.swap_check('public.mkt_workflow_delete(uuid,integer)',
$q$RAISE EXCEPTION 'The product "%" published this template — it stays.', v_product USING ERRCODE = '22023';
  END IF;$q$,
$q$RAISE EXCEPTION 'The product "%" published this template — it stays.', v_product USING ERRCODE = '22023';
  END IF;
  -- Its product may be gone: a company's line sold with it still starts its tasks from it (2026-12-27).
  SELECT x.says INTO v_product FROM public.mkt_sold_flows() x WHERE x.flow = p_id;
  IF v_product IS NOT NULL THEN
    RAISE EXCEPTION '% with this workflow — it stays.', v_product USING ERRCODE = '22023';
  END IF;$q$);
SELECT pg_temp.swap_check('public.mkt_wf_category_delete(uuid)',
$q$RAISE EXCEPTION 'The product "%" published a template of this category — it stays.', v_product USING ERRCODE = '22023';
  END IF;$q$,
$q$RAISE EXCEPTION 'The product "%" published a template of this category — it stays.', v_product USING ERRCODE = '22023';
  END IF;
  -- As mkt_workflow_delete asks (2026-12-27).
  SELECT x.says INTO v_product FROM public.mkt_sold_flows() x JOIN public.mkt_workflows w ON w.id = x.flow WHERE w.category_id = p_id ORDER BY w.created_at LIMIT 1;
  IF v_product IS NOT NULL THEN
    RAISE EXCEPTION '% with a workflow of this category — it stays.', v_product USING ERRCODE = '22023';
  END IF;$q$);

-- ── 7. The six products of the handoff, as drafts without a price ───────────────────────────────────────────────────

DO $do$
DECLARE
  -- [name, once or a month, [workflow, how many] …]
  v_packs jsonb := $j$[
    ["2 posts", "one", [["Reels video", 2]]],
    ["Social media package", "recurring", [["Reels video", 2], ["Social media poster", 4]]],
    ["Fair package", "one", [["Fair booth", 1], ["Banner", 2], ["Media buying", 1]]],
    ["Product launch", "one", [["Product photos", 1], ["Landing page", 1], ["Reels video", 1]]],
    ["Monthly ads", "recurring", [["Media buying", 1], ["Social media poster", 2]]],
    ["Outlet opening", "one", [["Banner", 2], ["Reels video", 1], ["Social media poster", 3]]]
  ]$j$;
  v_yy   text := to_char((now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date, 'YY');
  v_pack jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('mkt_product_code'));
  FOR v_pack IN SELECT x FROM jsonb_array_elements(v_packs) WITH ORDINALITY AS u(x, n) ORDER BY n LOOP
    CONTINUE WHEN EXISTS (SELECT 1 FROM public.mkt_products p LEFT JOIN public.mkt_product_versions v ON v.product_id = p.id AND v.version = p.version
                           WHERE lower(v_pack ->> 0) IN (lower(p.name), lower(v.name)));
    INSERT INTO public.mkt_products (code, name, kind, groups, created_at, updated_at)
    VALUES ('PRD-' || v_yy || lpad((coalesce((SELECT max(substr(p.code, 7)::integer) FROM public.mkt_products p
                                               WHERE p.code ~ ('^PRD-' || v_yy || '[0-9]{3,4}$')), 0) + 1)::text, 3, '0'),
            v_pack ->> 0, v_pack ->> 1,
            jsonb_build_array(jsonb_build_object('name', '', 'items', coalesce((
              SELECT jsonb_agg(jsonb_build_object('name', '', 'qty', i.it -> 1, 'workflow', w.id) ORDER BY i.o)
                FROM jsonb_array_elements(v_pack -> 2) WITH ORDINALITY AS i(it, o)
                CROSS JOIN LATERAL (SELECT f.id FROM public.mkt_workflows f WHERE lower(public.mkt_flow_called(f.action, f.tname)) = lower(i.it ->> 0)
                                     ORDER BY f.created_at, f.id LIMIT 1) w), '[]'::jsonb))),
            clock_timestamp(), clock_timestamp());
  END LOOP;
END
$do$;

-- ── Who may call what ───────────────────────────────────────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.mkt_sold_due(date, date, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_sold_hold(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_sold_flows() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_pack_groups(jsonb, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_pack_free(text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_task_pack(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_sold_due(date, date, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_sold_hold(uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_sold_flows() TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_pack_groups(jsonb, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_pack_free(text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_task_pack(jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.mkt_bill_book() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_bill_confirm(date, uuid[], jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_bills_withdraw(uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_sold_add(uuid, uuid, uuid, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_sold_save(uuid, integer, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_sold_cut(uuid, integer, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_sold_restore(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_sold_task(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_pack_save(uuid, integer, jsonb, boolean, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_pack_copy(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_pack_undo(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_bill_book() TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_bill_confirm(date, uuid[], jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_bills_withdraw(uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_sold_add(uuid, uuid, uuid, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_sold_save(uuid, integer, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_sold_cut(uuid, integer, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_sold_restore(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_sold_task(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_pack_save(uuid, integer, jsonb, boolean, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_pack_copy(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_pack_undo(uuid, integer) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
