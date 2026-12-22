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

-- A knock-off moves no bank, like a netting settle.
ALTER TABLE public.payment_vouchers DROP CONSTRAINT IF EXISTS voucher_requires_bank;
ALTER TABLE public.payment_vouchers ADD CONSTRAINT voucher_requires_bank CHECK (
  status <> ALL (ARRAY['paid'::payment_voucher_status, 'pending_approval'::payment_voucher_status])
  OR COALESCE(payment_method, '') = ANY (ARRAY['netting', 'advance'])
  OR bank_account_id IS NOT NULL
);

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

CREATE OR REPLACE FUNCTION public.knock_off_advance(p_invoice_id uuid, p_advance_id uuid, p_amount numeric, p_date date)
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

  RETURN v_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.customer_advance_left(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.knock_off_advance(uuid, uuid, numeric, date) TO authenticated;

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
