-- An advance knocked off a department's invoice takes its cash off Venture (Office) too (2026-12-23 — the user, on the
-- Daily Bank: "所以daily bank 这里也是对了？": Hong Leong's Balance B/F read 184,376.54, its GL 181,789.08).
--
-- The Daily Bank and the Dept Pool page read Venture's cash as the GL's corporate + treasury slice plus the internal
-- 'Venture Office' department's dept_pools rows — never the venture_pool ledger. A netting settle between a department
-- and Venture therefore writes a 'Venture Office' row beside the department's (payments/actions.ts); knock_off_advance
-- (mig 20261222030000) wrote only the venture_pool one, so the department went up, Venture did not come down, and both
-- pages counted the amount twice. advance_pool_row now writes the offset with every venture_pool row. It is described
-- 'PV <no>: …' like the rest, so Void on the knock-off (reverse_voucher_pool_rows) takes it back as well.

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
    -- Venture (Office)'s cash, which no bank entry moves here.
    SELECT id INTO v_dept FROM departments WHERE is_internal AND name = 'Venture Office';
    IF v_dept IS NULL THEN
      RAISE EXCEPTION 'The internal Venture Office department was not found' USING ERRCODE = '22023';
    END IF;
    INSERT INTO dept_pools (department_id, transaction_type, amount, description, created_by)
    VALUES (v_dept, CASE WHEN p_in THEN 'np_in' ELSE 'inter_billing_out' END::dept_pool_txn_type, p_amount,
      replace(p_desc, ': Knock off advance', ': Venture (Office) cash offset — knock off advance'), p_actor);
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

-- The knock-offs already standing get the offset they missed. One voided before this had its rows reversed: it nets to
-- nothing and is left alone. Run again, it finds each offset there and adds none.
INSERT INTO dept_pools (department_id, transaction_type, amount, description, created_by)
SELECT d.id,
       CASE WHEN vp.transaction_type::text = 'profit_in' THEN 'np_in' ELSE 'inter_billing_out' END::dept_pool_txn_type,
       vp.amount,
       replace(vp.description, ': Knock off advance', ': Venture (Office) cash offset — knock off advance'),
       vp.created_by
  FROM payment_vouchers k
  JOIN venture_pool vp ON vp.description LIKE 'PV ' || k.voucher_no || ': Knock off advance %'
                      AND vp.transaction_type::text IN ('profit_in', 'expense_out')
  JOIN departments d ON d.is_internal AND d.name = 'Venture Office'
 WHERE k.reference_type = 'advance_knock_off'
   AND k.status <> 'voided'
   AND NOT EXISTS (
     SELECT 1 FROM dept_pools x
      WHERE x.department_id = d.id
        AND x.description LIKE 'PV ' || k.voucher_no || ': Venture (Office) cash offset%');
