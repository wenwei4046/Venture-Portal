-- A repaid loan still takes the interest it owes (2026-12-22 — the user, on The Cont's 10,000 [LO#… 2026-07-08]: its
-- principal came back by contra on 13 Nov, its RM 1,600.04 interest not; "这个我收到利息了应该怎样做？" → "可以，帮我改").
-- The guard let a repayment in only while the loan was active, so a fully repaid loan's interest, once received, had
-- nowhere to go. Now a fully repaid loan takes interest and penalty — never principal, and not once its leftover
-- interest was waived (interest_waived: the schedule says none is owed). The app caps the interest at what is still
-- owed. Pending, cancelled and anything else are refused as before.
CREATE OR REPLACE FUNCTION public.block_repayment_on_inactive_loan()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    v_status loan_status;
    v_waived boolean;
BEGIN
    SELECT status, coalesce(interest_waived, false) INTO v_status, v_waived FROM loans WHERE id = NEW.loan_id;

    IF v_status = 'active' THEN
        RETURN NEW;
    END IF;

    IF v_status = 'fully_repaid' THEN
        IF NEW.payment_type NOT IN ('interest', 'penalty') THEN
            RAISE EXCEPTION 'This loan is fully repaid — only the interest or penalty still owed can be recorded on it'
                USING ERRCODE = 'check_violation';
        END IF;
        IF v_waived THEN
            RAISE EXCEPTION 'This loan''s leftover interest was waived — Undo waive before recording interest on it'
                USING ERRCODE = 'check_violation';
        END IF;
        RETURN NEW;
    END IF;

    RAISE EXCEPTION 'Cannot record repayment on loan with status %. Loan must be active.', v_status
        USING ERRCODE = 'check_violation';
END;
$$;

COMMENT ON FUNCTION public.block_repayment_on_inactive_loan() IS
    'Blocks repayments on cancelled or pending_approval loans; a fully_repaid loan takes interest/penalty only, unless its leftover interest was waived.';
