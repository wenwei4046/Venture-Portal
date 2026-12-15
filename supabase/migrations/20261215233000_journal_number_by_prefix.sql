-- 20261215233000_journal_number_by_prefix.sql
--
-- A journal's number is the next one among the numbers of its month, not among the entries dated in it (2026-12-15).
-- post_journal_entry took MAX(number) + 1 over the entries whose period_month is the month it posts in. Amending an
-- issued invoice moves its entry's date and month and keeps its number: HV-INV-202612-0040's entry, JE-202612-1530,
-- went to 30 November, so December's highest was 1529 again and every December posting through this function asked for
-- JE-202612-1530 — "duplicate key value violates unique constraint journal_entries_entry_no_key". Three receipts
-- (HV-OR-202612-0909 / 0910 / 0911) were written with their bank and pool moved and no journal.
--
-- The number is now read from the numbers themselves (JE-YYYYMM-…), wherever their entries are dated today. The rest
-- of the body is production's, as read on 2026-12-15 (md5 a682bcdec54abfaf1fef97955fe86d53); CREATE OR REPLACE keeps
-- its grants (postgres and service_role only).

BEGIN;

CREATE OR REPLACE FUNCTION public.post_journal_entry(p_transaction_date date, p_description text, p_reference_type text, p_reference_id uuid, p_created_by uuid, p_lines jsonb, p_segment gl_segment DEFAULT 'unallocated'::gl_segment)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_period_month   DATE;
    v_period_key     TEXT;
    v_total_debit    DECIMAL(15, 2) := 0;
    v_total_credit   DECIMAL(15, 2) := 0;
    v_line           JSONB;
    v_line_debit     DECIMAL(15, 2);
    v_line_credit    DECIMAL(15, 2);
    v_line_count     INT;
    v_seq            INT;
    v_entry_no       TEXT;
    v_entry_id       UUID;
BEGIN
    IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' THEN
        RAISE EXCEPTION 'post_journal_entry: p_lines must be a JSONB array';
    END IF;

    v_line_count := jsonb_array_length(p_lines);
    IF v_line_count < 2 THEN
        RAISE EXCEPTION 'post_journal_entry: entry must have at least 2 lines (got %)', v_line_count;
    END IF;

    IF p_transaction_date IS NULL THEN
        RAISE EXCEPTION 'post_journal_entry: p_transaction_date is required';
    END IF;
    IF p_created_by IS NULL THEN
        RAISE EXCEPTION 'post_journal_entry: p_created_by is required';
    END IF;
    IF p_description IS NULL OR length(trim(p_description)) = 0 THEN
        RAISE EXCEPTION 'post_journal_entry: p_description is required';
    END IF;

    v_period_month := date_trunc('month', p_transaction_date)::DATE;
    v_period_key   := to_char(v_period_month, 'YYYYMM');

    FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines)
    LOOP
        IF NOT (v_line ? 'account_code')
           OR length(trim(v_line->>'account_code')) = 0 THEN
            RAISE EXCEPTION 'post_journal_entry: each line must have a non-empty account_code';
        END IF;

        v_line_debit  := COALESCE((v_line->>'debit')::DECIMAL(15,2),  0);
        v_line_credit := COALESCE((v_line->>'credit')::DECIMAL(15,2), 0);

        IF v_line_debit < 0 OR v_line_credit < 0 THEN
            RAISE EXCEPTION 'post_journal_entry: negative amounts not allowed on line for % (debit=%, credit=%)',
                v_line->>'account_code', v_line_debit, v_line_credit;
        END IF;

        IF (v_line_debit > 0 AND v_line_credit > 0)
           OR (v_line_debit = 0 AND v_line_credit = 0) THEN
            RAISE EXCEPTION 'post_journal_entry: line for % must have exactly one of debit or credit (got debit=%, credit=%)',
                v_line->>'account_code', v_line_debit, v_line_credit;
        END IF;

        v_total_debit  := v_total_debit  + v_line_debit;
        v_total_credit := v_total_credit + v_line_credit;
    END LOOP;

    IF v_total_debit <> v_total_credit THEN
        RAISE EXCEPTION 'post_journal_entry: unbalanced entry — total debit % <> total credit %',
            v_total_debit, v_total_credit;
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext('je-' || v_period_key));

    SELECT COALESCE(
             MAX(NULLIF(substring(entry_no FROM 'JE-[0-9]{6}-([0-9]+)$'), '')::INT),
             0
           ) + 1
      INTO v_seq
      FROM journal_entries
     WHERE entry_no LIKE 'JE-' || v_period_key || '-%';

    v_entry_no := 'JE-' || v_period_key || '-' || lpad(v_seq::TEXT, 4, '0');

    INSERT INTO journal_entries (
        entry_no, transaction_date, period_month, description,
        reference_type, reference_id, total_amount, segment, created_by
    ) VALUES (
        v_entry_no,
        p_transaction_date,
        v_period_month,
        p_description,
        NULLIF(p_reference_type, ''),
        p_reference_id,
        v_total_debit,
        p_segment,
        p_created_by
    )
    RETURNING id INTO v_entry_id;

    INSERT INTO journal_lines (entry_id, account_code, debit, credit, description)
    SELECT
        v_entry_id,
        trim(ln->>'account_code'),
        NULLIF((ln->>'debit')::DECIMAL(15,2),  0),
        NULLIF((ln->>'credit')::DECIMAL(15,2), 0),
        NULLIF(ln->>'description', '')
    FROM jsonb_array_elements(p_lines) ln;

    RETURN v_entry_id;
END;
$function$;

COMMIT;
