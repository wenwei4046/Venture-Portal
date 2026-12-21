-- ============================================================================
-- 20261221060000_issued_invoice_changes_department.sql
-- An issued invoice may be billed to a department instead, or away from one (2026-12-21 — the user: "帮我改成 issue 后也可以直接换部门").
-- ============================================================================
--
-- An invoice billed to a department posts TWO entries at issue: the receiver's income (Dr the internal receivable /
-- Cr income) and the paying department's cost, in its own segment (Dr cost / Cr the internal receivable).
-- amend_issued_invoice corrected one entry only, so any edit with a department on either side was refused and the
-- invoice had to be voided and made again. Now p_journal may carry the cost entry's lines, `expense: { lines }`:
--
--   * company → department: the income entry corrected in place, the cost entry posted (post_journal_entry);
--   * department → department, or a department's invoice otherwise edited: both corrected in place, numbers kept;
--   * department → company: the income entry corrected in place, the cost entry reversed as a void reverses it
--     (its mirror posted, the two flagged) — a number is never deleted.
--
-- With a department on either side it refuses: money received (the receipt moved both departments' pools — void it
-- first), a credit note, and an invoice whose lines are each a department's own (payroll consolidated).
-- An invoice with no department on either side is corrected exactly as before.
-- (pg_temp.swap_check: production's body, md5 1384f413…, its statements swapped; a second run changes nothing.)
-- PGlite: tests/member-sql/validate-issued-invoice-department.mjs — run, not only read.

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
  -- The old statement, every run of whitespace matching any run.
  v_pat := regexp_replace(regexp_replace(p_old, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g'), '\s+', '\\s+', 'g');
  SELECT count(*) INTO v_n FROM regexp_matches(v_src, v_pat, 'g');
  IF v_n <> 1 THEN
    RAISE EXCEPTION '%: its statement is there % times, not once — production changed since this migration was written', p_sig, v_n;
  END IF;
  v_found := (regexp_match(v_src, '(' || v_pat || ')'))[1];
  EXECUTE replace(pg_get_functiondef(p_sig), v_found, p_new);
END
$fn$;

SELECT pg_temp.swap_check('public.amend_issued_invoice(uuid,jsonb,jsonb,jsonb,text)',
  $q$v_reason    text := TRIM(COALESCE(p_reason, ''));$q$,
  $q$v_reason    text := TRIM(COALESCE(p_reason, ''));
    v_was_dept  boolean;
    v_to_dept   boolean := COALESCE(p_header->>'billable_to_type', '') = 'dept_pool';
    v_cost      journal_entries%ROWTYPE;
    v_cost_id   uuid;
    v_mirror_id uuid;
    v_dept      departments%ROWTYPE;
    v_cost_sum  numeric(14,2);
    v_cost_words text;$q$);

SELECT pg_temp.swap_check('public.amend_issued_invoice(uuid,jsonb,jsonb,jsonb,text)',
  $q$IF v_entries <> 1 THEN
        RAISE EXCEPTION 'This invoice posted % journal entries — change it with 改 account, a credit note, or void and re-issue', v_entries;
    END IF;
    SELECT * INTO v_entry
      FROM journal_entries
     WHERE reference_type = 'invoice' AND reference_id = p_invoice_id AND NOT is_reversed
     FOR UPDATE;$q$,
  $q$v_was_dept := v_inv.billable_to_type = 'dept_pool';
    -- A department's invoice posted two: the income, and the paying department's cost.
    IF v_entries <> (CASE WHEN v_was_dept THEN 2 ELSE 1 END) THEN
        RAISE EXCEPTION 'This invoice posted % journal entries — change it with 改 account, a credit note, or void and re-issue', v_entries;
    END IF;
    IF v_was_dept THEN
        -- The cost entry is the one that clears the receivable (credits an asset); the income entry raises it.
        SELECT e.* INTO v_cost
          FROM journal_entries e
         WHERE e.reference_type = 'invoice' AND e.reference_id = p_invoice_id AND NOT e.is_reversed
           AND EXISTS (SELECT 1 FROM journal_lines l JOIN chart_of_accounts c ON c.code = l.account_code
                        WHERE l.entry_id = e.id AND l.credit > 0 AND c.type = 'asset')
         FOR UPDATE OF e;
        SELECT e.* INTO v_entry
          FROM journal_entries e
         WHERE e.reference_type = 'invoice' AND e.reference_id = p_invoice_id AND NOT e.is_reversed
           AND e.id IS DISTINCT FROM v_cost.id
           AND EXISTS (SELECT 1 FROM journal_lines l JOIN chart_of_accounts c ON c.code = l.account_code
                        WHERE l.entry_id = e.id AND l.debit > 0 AND c.type = 'asset')
         FOR UPDATE OF e;
        IF v_cost.id IS NULL OR v_entry.id IS NULL THEN
            RAISE EXCEPTION 'Its income and cost entries cannot be told apart — void and re-issue';
        END IF;
    ELSE
        SELECT * INTO v_entry
          FROM journal_entries
         WHERE reference_type = 'invoice' AND reference_id = p_invoice_id AND NOT is_reversed
         FOR UPDATE;
    END IF;$q$);

SELECT pg_temp.swap_check('public.amend_issued_invoice(uuid,jsonb,jsonb,jsonb,text)',
  $q$-- Approved credit notes cap how low the total may go.$q$,
  $q$-- A department on either side: what else moved with it must be undone first.
    IF v_was_dept OR v_to_dept THEN
        IF v_settled THEN
            RAISE EXCEPTION 'Money has been received against this invoice — a department''s invoice cannot change after that (void its receipt first)';
        END IF;
        IF EXISTS (SELECT 1 FROM credit_notes WHERE invoice_id = p_invoice_id AND status <> 'voided') THEN
            RAISE EXCEPTION 'This invoice has a credit note — void it before a department is billed, or billed no more';
        END IF;
        IF v_inv.billing_mode = 'payroll_consolidated'
           OR EXISTS (SELECT 1 FROM invoice_lines WHERE invoice_id = p_invoice_id AND segment IS NOT NULL) THEN
            RAISE EXCEPTION 'Its lines are each a department''s own — void and re-issue';
        END IF;
    END IF;
    IF v_to_dept THEN
        SELECT * INTO v_dept FROM departments WHERE id = NULLIF(p_header->>'billable_to_department_id', '')::uuid;
        IF v_dept.id IS NULL THEN
            RAISE EXCEPTION 'Pick the department it bills';
        END IF;
    END IF;

    -- Approved credit notes cap how low the total may go.$q$);

SELECT pg_temp.swap_check('public.amend_issued_invoice(uuid,jsonb,jsonb,jsonb,text)',
  $q$period_month IN (date_trunc('month', v_entry.transaction_date)::date,$q$,
  $q$period_month IN (date_trunc('month', v_entry.transaction_date)::date,
                                date_trunc('month', COALESCE(v_cost.transaction_date, v_entry.transaction_date))::date,$q$);

SELECT pg_temp.swap_check('public.amend_issued_invoice(uuid,jsonb,jsonb,jsonb,text)',
  $q$-- 1) The header. category_code stays NULL: the category lives per line and$q$,
  $q$-- The paying department's cost: there when a department is billed, and only then; balanced, for the total.
    IF v_to_dept THEN
        IF p_journal->'expense'->'lines' IS NULL OR jsonb_typeof(p_journal->'expense'->'lines') <> 'array' THEN
            RAISE EXCEPTION 'A department''s invoice posts its cost as well — the cost entry is missing';
        END IF;
        SELECT round(COALESCE(sum((l->>'debit')::numeric), 0), 2),
               round(COALESCE(sum((l->>'credit')::numeric), 0), 2)
          INTO v_cost_sum, v_credit
          FROM jsonb_array_elements(p_journal->'expense'->'lines') AS l;
        IF v_cost_sum <> v_total OR v_credit <> v_total THEN
            RAISE EXCEPTION 'The cost entry (debit %, credit %) does not match the invoice total (%)', v_cost_sum, v_credit, v_total;
        END IF;
    ELSIF p_journal ? 'expense' THEN
        RAISE EXCEPTION 'Only a department''s invoice posts a cost entry';
    END IF;

    -- 1) The header. category_code stays NULL: the category lives per line and$q$);

SELECT pg_temp.swap_check('public.amend_issued_invoice(uuid,jsonb,jsonb,jsonb,text)',
  $q$-- 4) The audit trail: what it was, what it is, and why.$q$,
  $q$-- 3b) The paying department's cost entry.
    IF v_to_dept THEN
        v_cost_words := 'Invoice ' || COALESCE(v_inv.invoice_no, p_invoice_id::text) || ' issued — inter-billing expense (' || v_dept.name || ')'
                        || ' · [amended ' || to_char(now() AT TIME ZONE 'Asia/Kuala_Lumpur', 'YYYY-MM-DD') || ': ' || v_reason || ']';
        IF v_was_dept THEN
            v_cost_id := v_cost.id;
            DELETE FROM journal_lines WHERE entry_id = v_cost.id;
            INSERT INTO journal_lines (entry_id, account_code, debit, credit, description)
            SELECT v_cost.id,
                   l->>'account_code',
                   NULLIF(round(COALESCE((l->>'debit')::numeric, 0), 2), 0),
                   NULLIF(round(COALESCE((l->>'credit')::numeric, 0), 2), 0),
                   NULLIF(l->>'description', '')
              FROM jsonb_array_elements(p_journal->'expense'->'lines') AS l;
            UPDATE journal_entries SET
                transaction_date = v_new_date,
                period_month     = date_trunc('month', v_new_date)::date,
                segment          = COALESCE(v_dept.segment_key, 'corporate')::gl_segment,
                total_amount     = v_total,
                description      = v_cost_words
            WHERE id = v_cost.id;
        ELSE
            v_cost_id := post_journal_entry(v_new_date, v_cost_words, 'invoice', p_invoice_id, auth.uid(),
                                            p_journal->'expense'->'lines', COALESCE(v_dept.segment_key, 'corporate')::gl_segment);
        END IF;
    ELSIF v_was_dept THEN
        -- Billed to no department any more: reversed as a void reverses it, its number kept.
        v_mirror_id := post_journal_entry(
            v_cost.transaction_date,
            'Reversal of ' || v_cost.entry_no || ' - invoice ' || COALESCE(v_inv.invoice_no, '') || ' bills no department any more: ' || v_reason,
            'invoice', p_invoice_id, auth.uid(),
            (SELECT jsonb_agg(jsonb_build_object('account_code', jl.account_code, 'debit', jl.credit, 'credit', jl.debit,
                                                 'description', 'Reversed - ' || COALESCE(jl.description, '')) ORDER BY jl.id)
               FROM journal_lines jl WHERE jl.entry_id = v_cost.id),
            v_cost.segment);
        UPDATE journal_entries SET is_reversed = true, reversed_by_id = v_mirror_id WHERE id = v_cost.id;
        UPDATE journal_entries SET is_reversed = true, reversed_by_id = v_cost.id WHERE id = v_mirror_id;
    END IF;

    -- 4) The audit trail: what it was, what it is, and why.$q$);

SELECT pg_temp.swap_check('public.amend_issued_invoice(uuid,jsonb,jsonb,jsonb,text)',
  $q$'entry_no', v_entry.entry_no,
            'reason', v_reason,$q$,
  $q$'entry_no', v_entry.entry_no,
            'cost_entry_no', (SELECT entry_no FROM journal_entries WHERE id = COALESCE(v_cost_id, v_cost.id)),
            'reason', v_reason,$q$);

COMMENT ON FUNCTION public.amend_issued_invoice(uuid, jsonb, jsonb, jsonb, text) IS
  'Edit an issued invoice in place: header, lines and its AR-accrual journal entry (same entry_no), with the guards for settled invoices, credit notes and period locks; files access_log. 2026-10-07. A department''s cost entry is posted, corrected or reversed with it (p_journal.expense, 2026-12-21).';
