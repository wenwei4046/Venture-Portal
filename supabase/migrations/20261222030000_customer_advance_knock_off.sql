-- A company's advance, knocked off against its invoices later (2026-12-22 — the user: "如果别的公司多还钱了呢？我想先
-- 记录先，到时开单了knock off"; "我到时开的单看你会多会少过advance的钱哦"; "可以，帮我做").
--
--   · The advance is an ordinary receipt (Receipts › Create receipt, "Advance" ticked): reference_type
--     'customer_advance', Dr the bank / Cr the company's own AR — so its AR runs negative, what it paid ahead.
--   · Its invoice, issued later, posts Dr AR / Cr revenue as always, which brings the AR back.
--   · Knock off (this function) only says which invoice the money went to: a receipt row on the invoice
--     (payment_method 'advance', reference_type 'advance_knock_off', reference_id = the advance) with no bank and no
--     journal entry — the cash and the AR were booked when the advance came in. Every page that adds up an invoice's
--     receipts counts it, and the invoice is marked paid once covered (trg_pv_mark_invoice_paid_on_insert).
--   · Either side may be the bigger: a knock-off takes no more than the advance has left and no more than the invoice
--     still owes; the rest of the invoice is received as usual, the rest of the advance waits for the next invoice.
--   · Voiding a knock-off (Void on its receipt) gives the amount back to the advance; an advance with knock-offs
--     standing cannot be voided, nor cut below what was knocked off.
--   · Pools (the user: "它的receipt会记录去哪里一个什么pool 吗？因为我开单的时候可能还不一样的pool" → "可以，帮我加"):
--     the advance's money went into the pool chosen when it came in. The knock-off moves its amount from that pool to
--     the pool(s) the invoice's receipt would have credited (p_pools — the app reads them as a receipt on the invoice
--     does: its department's pool, or each department's share). Rows are written as any receipt's are, described
--     'PV <knock-off no>: …', so Void on the knock-off (reverse_voucher_pool_rows) moves them back. A pool the same
--     as the advance's moves nothing.

-- A knock-off moves no bank, like a netting settle.
ALTER TABLE public.payment_vouchers DROP CONSTRAINT IF EXISTS voucher_requires_bank;
ALTER TABLE public.payment_vouchers ADD CONSTRAINT voucher_requires_bank CHECK (
  status <> ALL (ARRAY['paid'::payment_voucher_status, 'pending_approval'::payment_voucher_status])
  OR COALESCE(payment_method, '') = ANY (ARRAY['netting', 'advance'])
  OR bank_account_id IS NOT NULL
);

-- One row on a pool's ledger, as the app's adjustPool writes it: into a department's pool np_in, out of it
-- inter_billing_out (no approval asked, no sufficiency check — money moving between pools, as a netting settle's
-- paying side); Venture Pool profit_in / expense_out. reverse_voucher_pool_rows undoes each.
CREATE OR REPLACE FUNCTION public.advance_pool_row(p_pool text, p_in boolean, p_amount numeric, p_desc text, p_actor uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_dept uuid;
  v_key  text;
BEGIN
  IF p_pool = 'venture_pool' THEN
    INSERT INTO venture_pool (transaction_type, amount, description, reference_table, created_by)
    VALUES (CASE WHEN p_in THEN 'profit_in' ELSE 'expense_out' END::hv_fund_txn_type, p_amount, p_desc, 'payment_vouchers', p_actor);
    RETURN;
  END IF;
  IF p_pool LIKE 'dept\_pool\_%' THEN
    v_key := substr(p_pool, length('dept_pool_') + 1);
    SELECT id INTO v_dept FROM departments
     WHERE segment_key = v_key OR lower(replace(name, ' ', '_')) = v_key
     ORDER BY (segment_key = v_key) DESC NULLS LAST LIMIT 1;
    IF v_dept IS NULL THEN
      RAISE EXCEPTION 'No department has the pool %', p_pool USING ERRCODE = '22023';
    END IF;
    INSERT INTO dept_pools (department_id, transaction_type, amount, description, created_by)
    VALUES (v_dept, CASE WHEN p_in THEN 'np_in' ELSE 'inter_billing_out' END::dept_pool_txn_type, p_amount, p_desc, p_actor);
    RETURN;
  END IF;
  RAISE EXCEPTION 'An advance''s money cannot be moved to or from %', p_pool USING ERRCODE = '22023';
END;
$$;

-- What an advance has left: its amount less the knock-offs standing against it.
CREATE OR REPLACE FUNCTION public.customer_advance_left(p_advance uuid)
RETURNS numeric
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT round(a.amount - COALESCE((
      SELECT sum(k.amount) FROM payment_vouchers k
       WHERE k.reference_type = 'advance_knock_off' AND k.reference_id = a.id AND k.status <> 'voided'), 0), 2)
    FROM payment_vouchers a
   WHERE a.id = p_advance AND a.reference_type = 'customer_advance' AND a.status = 'paid'
$$;

CREATE OR REPLACE FUNCTION public.knock_off_advance(p_invoice_id uuid, p_advance_id uuid, p_amount numeric, p_date date, p_pools jsonb)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_adv      payment_vouchers%ROWTYPE;
  v_inv      invoices%ROWTYPE;
  v_amount   numeric := round(COALESCE(p_amount, 0), 2);
  v_left     numeric;
  v_owed     numeric;
  v_same     boolean;
  v_actor    uuid := auth.uid();
  v_no       text;
  v_seq      bigint;
  v_id       uuid;
  v_from     text;
  v_part     jsonb;
  v_to       text;
  v_part_amt numeric;
  v_sum      numeric := 0;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Sign in to knock off an advance' USING ERRCODE = '42501'; END IF;
  IF v_amount <= 0 THEN RAISE EXCEPTION 'Enter the amount to knock off' USING ERRCODE = '22023'; END IF;
  IF p_date IS NULL THEN RAISE EXCEPTION 'Enter the knock-off date' USING ERRCODE = '22023'; END IF;
  IF p_date > (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date THEN
    RAISE EXCEPTION 'The knock-off date cannot be in the future' USING ERRCODE = '22023';
  END IF;
  IF is_period_locked(p_date) THEN
    RAISE EXCEPTION 'The period of % is locked', to_char(p_date, 'Mon YYYY') USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_adv FROM payment_vouchers WHERE id = p_advance_id FOR UPDATE;
  IF NOT FOUND OR v_adv.reference_type IS DISTINCT FROM 'customer_advance' OR v_adv.direction <> 'credit' OR v_adv.status <> 'paid' THEN
    RAISE EXCEPTION 'That receipt is not an advance received' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_inv FROM invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND OR v_inv.status <> 'issued' THEN
    RAISE EXCEPTION 'Only an issued invoice still owed can take an advance' USING ERRCODE = '22023';
  END IF;

  -- The same customer: the company, or (billed by name) the same name.
  v_same := CASE
    WHEN v_inv.billable_to_type::text = 'subsidiary' THEN v_inv.company_id IS NOT NULL AND v_inv.company_id = v_adv.payee_company_id
    WHEN v_inv.billable_to_type::text = 'freetext' THEN v_adv.payee_company_id IS NULL
      AND lower(btrim(COALESCE(v_inv.billable_to_freetext_name, ''))) = lower(btrim(v_adv.payee_name))
    ELSE false
  END;
  IF NOT v_same THEN
    RAISE EXCEPTION 'The advance % came from %, not the customer billed on %', v_adv.voucher_no, v_adv.payee_name, v_inv.invoice_no
      USING ERRCODE = '22023';
  END IF;
  IF p_date < v_adv.payment_date THEN
    RAISE EXCEPTION 'The knock-off cannot be dated before the advance came in (%)', to_char(v_adv.payment_date, 'DD Mon YYYY')
      USING ERRCODE = '22023';
  END IF;

  v_left := customer_advance_left(v_adv.id);
  IF v_amount > v_left + 0.005 THEN
    RAISE EXCEPTION 'The advance % has RM % left', v_adv.voucher_no, to_char(v_left, 'FM999,999,990.00') USING ERRCODE = '22023';
  END IF;
  v_owed := round(v_inv.total_amount
    - COALESCE((SELECT sum(cn.amount) FROM credit_notes cn WHERE cn.invoice_id = v_inv.id AND cn.status = 'approved'), 0)
    - COALESCE((SELECT sum(pv.amount) FROM payment_vouchers pv WHERE pv.invoice_id = v_inv.id AND pv.direction = 'credit' AND pv.status <> 'voided'), 0), 2);
  IF v_amount > v_owed + 0.005 THEN
    RAISE EXCEPTION '% still owes RM %', v_inv.invoice_no, to_char(GREATEST(v_owed, 0), 'FM999,999,990.00') USING ERRCODE = '22023';
  END IF;

  -- Where the money goes: the invoice's pool(s), adding up to the amount knocked off.
  IF p_pools IS NULL OR jsonb_typeof(p_pools) <> 'array' OR jsonb_array_length(p_pools) = 0 THEN
    RAISE EXCEPTION 'Say which pool the invoice''s money goes to' USING ERRCODE = '22023';
  END IF;
  FOR v_part IN SELECT * FROM jsonb_array_elements(p_pools) LOOP
    v_to := v_part->>'pool';
    v_part_amt := round(COALESCE((v_part->>'amount')::numeric, 0), 2);
    IF v_to IS NULL OR v_to !~ '^(venture_pool|dept_pool_[a-z0-9_]+)$' OR v_part_amt <= 0 THEN
      RAISE EXCEPTION 'The invoice''s pool % is not one an advance can go to', COALESCE(v_to, '(none)') USING ERRCODE = '22023';
    END IF;
    v_sum := v_sum + v_part_amt;
  END LOOP;
  IF abs(v_sum - v_amount) > 0.005 THEN
    RAISE EXCEPTION 'The pools add up to RM %, not the RM % knocked off', to_char(v_sum, 'FM999,999,990.00'), to_char(v_amount, 'FM999,999,990.00')
      USING ERRCODE = '22023';
  END IF;
  -- Where it came from: the pool the advance was received into.
  v_from := COALESCE(
    (SELECT s.pool FROM payment_voucher_sources s WHERE s.voucher_id = v_adv.id ORDER BY s.amount DESC LIMIT 1),
    v_adv.target_pool, 'venture_pool');

  -- The number the app gives a receipt: HV-OR-<office month>-<count + 1> — the next one up if that is taken.
  v_seq := (SELECT count(*) FROM payment_vouchers) + 1;
  LOOP
    v_no := 'HV-OR-' || to_char((now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date, 'YYYYMM') || '-' || lpad(v_seq::text, 4, '0');
    EXIT WHEN NOT EXISTS (SELECT 1 FROM payment_vouchers WHERE voucher_no = v_no);
    v_seq := v_seq + 1;
  END LOOP;

  INSERT INTO payment_vouchers (
    voucher_no, voucher_type, direction, status, amount, payee_name, payee_company_id, bank_account_id,
    reference_type, reference_id, invoice_id, description, notes, payment_method, payment_date,
    approved_by, approved_at, executed_by, executed_at, created_by
  ) VALUES (
    v_no, 'billing_payment', 'credit', 'paid', v_amount, v_adv.payee_name, v_adv.payee_company_id, NULL,
    'advance_knock_off', v_adv.id, v_inv.id,
    format('Knock off advance %s against %s', v_adv.voucher_no, v_inv.invoice_no), NULL, 'advance', p_date,
    v_actor, now(), v_actor, now(), v_actor
  ) RETURNING id INTO v_id;

  -- The money moves pool to pool (nothing when the invoice's pool is the advance's).
  FOR v_part IN SELECT * FROM jsonb_array_elements(p_pools) LOOP
    v_to := v_part->>'pool';
    v_part_amt := round((v_part->>'amount')::numeric, 2);
    CONTINUE WHEN v_to = v_from;
    PERFORM advance_pool_row(v_from, false, v_part_amt,
      format('PV %s: Knock off advance %s against %s — to %s', v_no, v_adv.voucher_no, v_inv.invoice_no, v_to), v_actor);
    PERFORM advance_pool_row(v_to, true, v_part_amt,
      format('PV %s: Knock off advance %s against %s — from %s', v_no, v_adv.voucher_no, v_inv.invoice_no, v_from), v_actor);
  END LOOP;

  RETURN v_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.customer_advance_left(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.knock_off_advance(uuid, uuid, numeric, date, jsonb) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.advance_pool_row(text, boolean, numeric, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.advance_pool_row(text, boolean, numeric, text, uuid) TO authenticated;

-- An advance keeps what was knocked off it: not voided while a knock-off stands, not cut below it.
CREATE OR REPLACE FUNCTION public.customer_advance_keeps_knock_offs()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_used numeric;
BEGIN
  IF OLD.reference_type IS DISTINCT FROM 'customer_advance' THEN RETURN NEW; END IF;
  SELECT COALESCE(sum(amount), 0) INTO v_used FROM payment_vouchers
   WHERE reference_type = 'advance_knock_off' AND reference_id = OLD.id AND status <> 'voided';
  IF v_used = 0 THEN RETURN NEW; END IF;
  IF NEW.status = 'voided' AND OLD.status <> 'voided' THEN
    RAISE EXCEPTION 'Advance % has RM % knocked off invoices — void those knock-offs first', OLD.voucher_no, to_char(v_used, 'FM999,999,990.00')
      USING ERRCODE = '42501';
  END IF;
  IF NEW.amount < v_used - 0.005 THEN
    RAISE EXCEPTION 'Advance % has RM % knocked off invoices — it cannot be less', OLD.voucher_no, to_char(v_used, 'FM999,999,990.00')
      USING ERRCODE = '42501';
  END IF;
  IF NEW.reference_type IS DISTINCT FROM OLD.reference_type THEN
    RAISE EXCEPTION 'Advance % has knock-offs — it stays an advance', OLD.voucher_no USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS customer_advance_keeps_knock_offs ON public.payment_vouchers;
CREATE TRIGGER customer_advance_keeps_knock_offs BEFORE UPDATE ON public.payment_vouchers
  FOR EACH ROW EXECUTE FUNCTION public.customer_advance_keeps_knock_offs();
