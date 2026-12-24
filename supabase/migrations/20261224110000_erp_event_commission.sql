-- What Houzs Century REALLY paid Houzs Venture, order by order (2026-12-24).
--
-- The user, of Comm Cal › Tally: "我现在只知道 total figure … 我不知道哪一张 sales order 是已经给了，哪一张 sales
-- order 是没有给的". The Tally's Houzs side is worked out from dates (the deposit, the SO date); this is the ERP's own
-- record — its Event Commission, "by SO date", as Finance closed each month — pushed whole to
-- POST /api/erp/v1/commission (docs/erp-sync/contract.md §14), a fifth endpoint of the existing ERP feed.
--
--   erp_commission_months      a month Houzs has closed
--   erp_commission_orders      what that close paid each sales order, in sen (minus = taken back)
--   erp_commission_marks       Finance's marks on an order: exclude · defer · exclude_change · keep_paid
--   erp_commission_invoices    the invoices Houzs Venture bills it on, by the month they pay for
--   erp_commission_deliveries  the last snapshot taken in, per ERP company
--   ingest_erp_commission      the receiver's ONE write
--   revenue_houzs_commission   the Tally's read
--
-- A mirror: nothing here pays anybody or moves a bill. No session reads the tables; the read below asks first.

CREATE TABLE IF NOT EXISTS public.erp_commission_months (
  company_id bigint NOT NULL,
  month      date NOT NULL CHECK (extract(day FROM month) = 1),
  closed_at  timestamptz,
  PRIMARY KEY (company_id, month)
);

CREATE TABLE IF NOT EXISTS public.erp_commission_orders (
  company_id bigint NOT NULL,
  month      date NOT NULL,
  order_no   text NOT NULL CHECK (length(order_no) BETWEEN 1 AND 64),
  paid_sen   bigint NOT NULL,
  PRIMARY KEY (company_id, month, order_no),
  FOREIGN KEY (company_id, month) REFERENCES public.erp_commission_months (company_id, month) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.erp_commission_marks (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  company_id bigint NOT NULL,
  order_no   text NOT NULL CHECK (length(order_no) BETWEEN 1 AND 64),
  kind       text NOT NULL CHECK (kind IN ('exclude', 'defer', 'exclude_change', 'keep_paid')),
  month      date,
  reason     text
);
CREATE INDEX IF NOT EXISTS erp_commission_marks_company ON public.erp_commission_marks (company_id);

CREATE TABLE IF NOT EXISTS public.erp_commission_invoices (
  company_id bigint NOT NULL,
  invoice_no text NOT NULL CHECK (length(invoice_no) BETWEEN 1 AND 64),
  month      date NOT NULL CHECK (extract(day FROM month) = 1),
  amount_sen bigint NOT NULL,
  -- The ERP's word for the invoice: POSTED · PARTIALLY_PAID · PAID … NULL when it could not say.
  status     text,
  PRIMARY KEY (company_id, invoice_no, month)
);

CREATE TABLE IF NOT EXISTS public.erp_commission_deliveries (
  company_id  bigint PRIMARY KEY,
  snapshot_at timestamptz NOT NULL,
  months      integer NOT NULL,
  orders      integer NOT NULL,
  applied_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.erp_commission_months ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_commission_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_commission_marks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_commission_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_commission_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.erp_commission_months, public.erp_commission_orders, public.erp_commission_marks,
  public.erp_commission_invoices, public.erp_commission_deliveries FROM PUBLIC, anon, authenticated;

SELECT public.audit_register('erp_commission_months', 'ERP commission months', 'Revenue', '{}', 'none',
  p_reason => 'The months the ERP''s Event Commission has closed, mirrored: replaced whole by each delivery (erp_sync_events logs them).');
SELECT public.audit_register('erp_commission_orders', 'ERP commission by order', 'Revenue', '{}', 'none',
  p_reason => 'What each closed month paid an order, mirrored: replaced whole by each delivery (erp_sync_events logs them).');
SELECT public.audit_register('erp_commission_marks', 'ERP commission marks', 'Revenue', '{}', 'none',
  p_reason => 'Houzs Finance''s marks on an order, mirrored: replaced whole by each delivery (erp_sync_events logs them).');
SELECT public.audit_register('erp_commission_invoices', 'ERP commission invoices', 'Revenue', '{}', 'none',
  p_reason => 'The commission invoices as the ERP holds them, mirrored: replaced whole by each delivery (erp_sync_events logs them).');
SELECT public.audit_register('erp_commission_deliveries', 'ERP commission deliveries', 'Revenue', '{}', 'none',
  p_reason => 'One row a company: the last commission snapshot taken in.');

-- ── The receiver's one write ─────────────────────────────────────────────────
-- One company's WHOLE record: what it does not list is gone. Older than the one held → 'stale', nothing changes.
-- Money is never half read: a row that cannot be read refuses the delivery (22023) instead of being skipped.
CREATE OR REPLACE FUNCTION public.ingest_erp_commission(p_batch jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_company  bigint;
  v_snapshot timestamptz;
  v_last     timestamptz;
  v_months   integer;
  v_orders   integer;
  v_marks    integer;
  v_invoices integer;
BEGIN
  IF jsonb_typeof(p_batch) IS DISTINCT FROM 'object'
     OR jsonb_typeof(p_batch->'months') IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_batch->'marks') IS DISTINCT FROM 'array'
     OR jsonb_typeof(p_batch->'invoices') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'A commission delivery is a companyId with its months, marks and invoices' USING ERRCODE = '22023';
  END IF;
  BEGIN
    v_company  := (p_batch->>'companyId')::bigint;
    v_snapshot := (p_batch->>'snapshotAt')::timestamptz;
  EXCEPTION WHEN data_exception THEN
    RAISE EXCEPTION 'companyId and snapshotAt must be a number and a time' USING ERRCODE = '22023';
  END;
  IF v_company IS NULL OR v_company <= 0 OR v_snapshot IS NULL THEN
    RAISE EXCEPTION 'A delivery names its companyId and snapshotAt' USING ERRCODE = '22023';
  END IF;

  -- One company at a time, the newest kept: two pushes can overlap.
  PERFORM pg_advisory_xact_lock(hashtext('ingest_erp_commission:' || v_company::text));
  SELECT d.snapshot_at INTO v_last FROM erp_commission_deliveries d WHERE d.company_id = v_company;
  IF v_last IS NOT NULL AND v_snapshot < v_last THEN
    RETURN jsonb_build_object('outcome', 'stale', 'snapshotAt', v_snapshot, 'kept', v_last);
  END IF;
  -- A company that had closed months and now sends none is a read that failed over there, not a year reopened.
  IF jsonb_array_length(p_batch->'months') = 0
     AND EXISTS (SELECT 1 FROM erp_commission_months m WHERE m.company_id = v_company) THEN
    RAISE EXCEPTION 'The delivery lists no closed month, and the portal holds some — nothing changed' USING ERRCODE = '22023';
  END IF;

  DELETE FROM erp_commission_months WHERE company_id = v_company;   -- its orders go with it
  DELETE FROM erp_commission_marks WHERE company_id = v_company;
  DELETE FROM erp_commission_invoices WHERE company_id = v_company;

  BEGIN
    INSERT INTO erp_commission_months (company_id, month, closed_at)
    SELECT v_company, (m->>'month' || '-01')::date, nullif(m->>'closedAt', '')::timestamptz
      FROM jsonb_array_elements(p_batch->'months') m;
    GET DIAGNOSTICS v_months = ROW_COUNT;

    INSERT INTO erp_commission_orders (company_id, month, order_no, paid_sen)
    SELECT v_company, (m->>'month' || '-01')::date, upper(btrim(o->>'orderNo')), sum((o->>'paidSen')::bigint)
      FROM jsonb_array_elements(p_batch->'months') m
     CROSS JOIN LATERAL jsonb_array_elements(m->'orders') o
     GROUP BY 2, 3
    HAVING sum((o->>'paidSen')::bigint) <> 0;
    GET DIAGNOSTICS v_orders = ROW_COUNT;

    INSERT INTO erp_commission_marks (company_id, order_no, kind, month, reason)
    SELECT v_company, upper(btrim(k->>'orderNo')), k->>'kind',
           CASE WHEN nullif(k->>'month', '') IS NOT NULL THEN (k->>'month' || '-01')::date END,
           left(nullif(btrim(coalesce(k->>'reason', '')), ''), 500)
      FROM jsonb_array_elements(p_batch->'marks') k;
    GET DIAGNOSTICS v_marks = ROW_COUNT;

    INSERT INTO erp_commission_invoices (company_id, invoice_no, month, amount_sen, status)
    SELECT v_company, btrim(i->>'invoiceNo'), (i->>'month' || '-01')::date, sum((i->>'amountSen')::bigint),
           max(nullif(upper(btrim(coalesce(i->>'status', ''))), ''))
      FROM jsonb_array_elements(p_batch->'invoices') i
     GROUP BY 2, 3;
    GET DIAGNOSTICS v_invoices = ROW_COUNT;
  EXCEPTION WHEN data_exception OR integrity_constraint_violation THEN
    RAISE EXCEPTION 'The delivery could not be read: %', SQLERRM USING ERRCODE = '22023';
  END;

  INSERT INTO erp_commission_deliveries AS d (company_id, snapshot_at, months, orders, applied_at)
  VALUES (v_company, v_snapshot, v_months, v_orders, now())
  ON CONFLICT (company_id) DO UPDATE SET snapshot_at = excluded.snapshot_at, months = excluded.months,
    orders = excluded.orders, applied_at = now();

  RETURN jsonb_build_object('outcome', 'applied', 'months', v_months, 'orders', v_orders, 'marks', v_marks, 'invoices', v_invoices);
END
$fn$;

COMMENT ON FUNCTION public.ingest_erp_commission(jsonb) IS
  'The ERP commission receiver''s one write (POST /api/erp/v1/commission): the whole of a company''s closed Event Commission months, order by order, with Finance''s marks and the invoices. Service role only.';
REVOKE ALL ON FUNCTION public.ingest_erp_commission(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ingest_erp_commission(jsonb) TO service_role;

-- ── The Tally's read ─────────────────────────────────────────────────────────
-- Whoever may read the months' closes (comm_salesperson_closes' own two policies) reads what Houzs paid; anybody else
-- gets nothing. One jsonb, so PostgREST's 1,000-row cap never cuts it. NULL = no delivery taken in yet, not theirs to
-- read, or not the sub-department the ERP feed belongs to.
CREATE OR REPLACE FUNCTION public.revenue_houzs_commission(p_sub_department_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
BEGIN
  IF NOT coalesce(public.has_scope(ARRAY['hr', 'admin']) AND public.may_read('comm_salesperson_closes'), false) THEN
    RETURN NULL;
  END IF;
  IF p_sub_department_id IS DISTINCT FROM public.erp_sync_sub_department()
     OR NOT EXISTS (SELECT 1 FROM erp_commission_months) THEN
    RETURN NULL;
  END IF;
  RETURN jsonb_build_object(
    'snapshotAt', (SELECT max(d.snapshot_at) FROM erp_commission_deliveries d),
    'months', (SELECT jsonb_agg(DISTINCT m.month ORDER BY m.month) FROM erp_commission_months m),
    'orders', coalesce((SELECT jsonb_agg(jsonb_build_object('orderNo', o.order_no, 'month', o.month, 'paidSen', o.paid_sen)
                                         ORDER BY o.month, o.order_no) FROM erp_commission_orders o), '[]'::jsonb),
    'marks', coalesce((SELECT jsonb_agg(jsonb_build_object('orderNo', k.order_no, 'kind', k.kind, 'month', k.month, 'reason', k.reason)
                                        ORDER BY k.order_no, k.id) FROM erp_commission_marks k), '[]'::jsonb),
    'invoices', coalesce((SELECT jsonb_agg(jsonb_build_object('invoiceNo', i.invoice_no, 'month', i.month, 'amountSen', i.amount_sen, 'status', i.status)
                                           ORDER BY i.month, i.invoice_no) FROM erp_commission_invoices i), '[]'::jsonb));
END
$fn$;

COMMENT ON FUNCTION public.revenue_houzs_commission(uuid) IS
  'Comm Cal › Tally › By sales order: what Houzs''s closed months paid each order, Finance''s marks and the invoices (erp_commission_*). Asks what comm_salesperson_closes'' policies ask; NULL when there is nothing to show the caller.';
REVOKE ALL ON FUNCTION public.revenue_houzs_commission(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revenue_houzs_commission(uuid) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
