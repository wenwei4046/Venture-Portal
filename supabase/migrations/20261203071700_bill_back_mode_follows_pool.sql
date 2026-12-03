-- A bill back invoice takes the billing mode of the pool that paid (2026-12-03 — the user, on HV-INV-202612-0002 / 0003:
-- "像这个billing mode 其实是根据account？" → "好，改"). It took the requester's department: a Director Office person's claim
-- paid from HR's pool was drafted as director_office_attribution and had to be changed to HR by hand. Now the voucher line
-- booked to the split's category names the pool: a department's pool → its billing_mode_key, Venture's pool →
-- venture_attribution, else the requester's department as before. Everything else in the function is unchanged
-- (mig 20261112210000).
CREATE OR REPLACE FUNCTION public.payment_requests_attach_pv(p_ids uuid[], p_pv uuid, p_bill jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_n      integer;
  v_pv     record;
  s        record;
  v_cat    text;
  v_pool   text;
  v_mode   text;
  v_today  date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  v_period date;
  v_no     text;
  v_inv    uuid;
  v_out    jsonb := '[]'::jsonb;
  v_bill   jsonb := CASE WHEN jsonb_typeof(p_bill) = 'array' THEN p_bill ELSE '[]'::jsonb END;
  v_open   uuid[];
  v_todo   uuid[];
BEGIN
  PERFORM public.tab_write_guard(ARRAY['/payments/requests'], ARRAY['treasury.create']);
  IF auth.uid() IS NULL OR NOT public.has_any_action(ARRAY['treasury.create']) THEN
    RAISE EXCEPTION 'payment_requests_attach_pv: needs Treasury · Create' USING ERRCODE = '42501';
  END IF;
  v_period := date_trunc('month', v_today)::date;
  SELECT v.id, v.status, v.direction, v.voucher_no INTO v_pv FROM public.payment_vouchers v WHERE v.id = p_pv;
  IF NOT FOUND OR v_pv.direction <> 'debit' OR v_pv.status NOT IN ('draft', 'pending_approval') THEN
    RAISE EXCEPTION 'That voucher cannot take requests.';
  END IF;
  PERFORM 1 FROM public.payment_requests r WHERE r.id = ANY (p_ids) FOR UPDATE;
  SELECT count(*) INTO v_n FROM public.payment_requests r WHERE r.id = ANY (p_ids) AND r.status = 'with_finance' AND r.pv_id IS NULL;
  IF p_ids IS NULL OR v_n = 0 OR v_n <> cardinality(ARRAY(SELECT DISTINCT unnest(p_ids))) THEN
    RAISE EXCEPTION 'A request is no longer waiting for Finance — reload and try again.';
  END IF;
  -- A department's share (Venture's too) is borne by its pool on the voucher's own lines — nothing to bill back.
  -- Each company split's Bill back?, answered in the Create PV window — every split but one whose invoice is drafted already (a
  -- voided one counts as none) — and the invoices the Yes ones draft, asked whole before anything is written.
  v_open := ARRAY(SELECT x.id FROM public.payment_request_shares x LEFT JOIN public.invoices i ON i.id = x.invoice_id
                   WHERE x.request_id = ANY (p_ids) AND x.party = 'company' AND (x.invoice_id IS NULL OR i.status = 'voided'));
  IF EXISTS (SELECT 1 FROM unnest(v_open) o(id)
              WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_bill) b
                                 WHERE b.value ->> 'share' = o.id::text AND jsonb_typeof(b.value -> 'billBack') = 'boolean')) THEN
    RAISE EXCEPTION 'Answer Bill back? for each split.';
  END IF;
  v_todo := ARRAY(SELECT o.id FROM unnest(v_open) o(id)
                   WHERE EXISTS (SELECT 1 FROM jsonb_array_elements(v_bill) b
                                  WHERE b.value ->> 'share' = o.id::text AND (b.value ->> 'billBack')::boolean));
  IF cardinality(v_todo) > 0 THEN
    IF NOT coalesce(public.has_any_action(ARRAY['billing.create']), false) THEN
      RAISE EXCEPTION 'Billing back needs Invoice · Create — answer No, or ask for it.' USING ERRCODE = '42501';
    END IF;
    IF EXISTS (SELECT 1 FROM public.period_locks l WHERE l.period_month = v_period AND l.is_locked) THEN
      RAISE EXCEPTION 'Period % is closed — its invoices cannot be drafted. Contact Principal to reopen.', to_char(v_period, 'Mon YYYY');
    END IF;
    FOR s IN SELECT x.id FROM public.payment_request_shares x WHERE x.id = ANY (v_todo) LOOP
      v_cat := (SELECT nullif(btrim(b.value ->> 'category'), '') FROM jsonb_array_elements(v_bill) b WHERE b.value ->> 'share' = s.id::text LIMIT 1);
      IF v_cat IS NULL OR NOT EXISTS (SELECT 1 FROM public.payment_voucher_sources pvs WHERE pvs.voucher_id = p_pv AND pvs.account_code = v_cat) THEN
        RAISE EXCEPTION 'A bill back has no category from the voucher''s lines — pick each line''s category.';
      END IF;
    END LOOP;
  END IF;

  -- The answers, kept on the splits.
  UPDATE public.payment_request_shares x
     SET bill_back = (SELECT (b.value ->> 'billBack')::boolean FROM jsonb_array_elements(v_bill) b WHERE b.value ->> 'share' = x.id::text LIMIT 1),
         decided_by = auth.uid(), decided_at = now(), invoice_id = NULL
   WHERE x.id = ANY (v_open);
  UPDATE public.payment_requests SET status = 'in_pv', pv_id = p_pv, updated_at = now() WHERE id = ANY (p_ids);

  FOR s IN SELECT x.id, x.party, x.company_id, x.department_id, x.amount, r.request_no, r.requester_name, r.description,
                  d.billing_mode_key
             FROM public.payment_request_shares x
             JOIN public.payment_requests r ON r.id = x.request_id
             JOIN public.departments d ON d.id = r.department_id
            WHERE x.id = ANY (v_todo)
            ORDER BY r.submitted_at, r.id, x.sort, x.id LOOP
    v_cat := (SELECT nullif(btrim(b.value ->> 'category'), '') FROM jsonb_array_elements(v_bill) b WHERE b.value ->> 'share' = s.id::text LIMIT 1);
    -- Whose money it was: the voucher line booked to this category — its pool (2026-12-03, the user: "好，改", after
    -- Director Office's claim, paid from HR's pool, drafted in Director Office's mode). A department's pool → that
    -- department's mode; Venture's → venture_attribution; a pool with no department's mode → the requester's, as before.
    v_pool := (SELECT pvs.pool FROM public.payment_voucher_sources pvs
                WHERE pvs.voucher_id = p_pv AND pvs.account_code = v_cat
                ORDER BY pvs.amount DESC NULLS LAST, pvs.id LIMIT 1);
    v_mode := CASE
      WHEN v_pool IN ('venture_pool', 'dept_pool_venture_office') THEN 'venture_attribution'
      ELSE (SELECT d.billing_mode_key FROM public.departments d
             WHERE d.segment_key IS NOT NULL AND d.billing_mode_key IS NOT NULL AND 'dept_pool_' || d.segment_key = v_pool LIMIT 1)
    END;
    v_mode := coalesce(v_mode, s.billing_mode_key);
    v_no := public.mint_invoice_no(v_period);
    INSERT INTO public.invoices (invoice_no, period_month, billing_mode, category_code, base_amount, total_amount, status,
                                 invoice_date, due_date, description, reference_no, created_by, billable_to_type, company_id,
                                 billable_to_department_id)
    VALUES (v_no, v_period, v_mode::public.billing_mode, NULL, s.amount, s.amount, 'draft',
            v_today, NULL, left('Bill back · ' || s.request_no || ' · ' || s.requester_name, 500), s.request_no, auth.uid(),
            (CASE WHEN s.party = 'company' THEN 'subsidiary' ELSE 'dept_pool' END)::public.billable_to_kind,
            CASE WHEN s.party = 'company' THEN s.company_id END, CASE WHEN s.party = 'department' THEN s.department_id END)
    RETURNING id INTO v_inv;
    INSERT INTO public.invoice_lines (invoice_id, line_no, description, amount, category_code)
    VALUES (v_inv, 1, left(coalesce(nullif(s.description, ''), 'Share of ' || s.request_no), 500), s.amount, v_cat);
    UPDATE public.payment_request_shares SET invoice_id = v_inv WHERE id = s.id;
    v_out := v_out || jsonb_build_object('share', s.id, 'invoiceId', v_inv, 'invoiceNo', v_no);
  END LOOP;

  INSERT INTO public.access_log (user_id, resource_type, resource_id, action, metadata)
  SELECT auth.uid(), 'payment_request', r.id::text, 'in_pv', jsonb_build_object('request', r.request_no, 'voucher', p_pv, 'voucher_no', v_pv.voucher_no)
    FROM public.payment_requests r WHERE r.id = ANY (p_ids);
  RETURN jsonb_build_object('invoices', v_out);
END
$fn$;
