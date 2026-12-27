-- 20261227224500_marketing_sold_tab.sql
-- 2026-12-27 — Marketing View v2, Builder › Product › Sold. Loo: "product 本身要多一个 tab，显示它已经卖了什么 product … 还可以选择 stop 掉那个 product，
-- 或者 cancel 掉正在卖着的 product".
--
-- What the tab shows is Billing's book (mkt_bill_book), and what is done there is done by Billing's functions. One thing took two of them: a line
-- cancelled in a month that is submitted already, and is on no invoice yet — its bill taken back (mkt_bills_withdraw), then the line cut
-- (mkt_sold_cut). Refused between the two — somebody changed the line meanwhile — its bill would be with nobody, the line still running, and
-- nobody told. mkt_sold_cancel does both or neither.
--
-- New: mkt_sold_cancel(id, rev, month, bills) — Marketing · Manage. No table, no function changed, no right given to anybody new; the app that runs until
-- then asks nothing else of the database than it did. Safe to run twice. PGlite: tests/member-sql/validate-marketing-sold-lines.mjs.

BEGIN;

-- A line cancelled from a month on (mkt_sold_cut: removed, or stopped with the month before), and with it p_bills: what was submitted of those months, as it
-- stood on the page. One that somebody took back meanwhile is taken back. One submitted since, which the page did not show, is not taken back unseen, nor one
-- that Finance has on an invoice by now: refused, and nothing is done. `back`: how many went.
CREATE OR REPLACE FUNCTION public.mkt_sold_cancel(p_id uuid, p_rev integer, p_month date, p_bills uuid[])
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_bills uuid[];
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'Billing is the manager''s.');
  -- The line first, then its bills: the order in which it is submitted.
  PERFORM public.mkt_sold_hold(p_id, p_rev);
  IF p_month IS NULL OR EXISTS (SELECT 1 FROM unnest(p_bills) x LEFT JOIN public.mkt_bills b ON b.id = x
                                 WHERE b.sold_id IS DISTINCT FROM p_id OR b.month < p_month) THEN
    RAISE EXCEPTION 'Pick what to take back.' USING ERRCODE = '22023';
  END IF;
  v_bills := ARRAY(SELECT b.id FROM public.mkt_bills b WHERE b.id = ANY (p_bills) AND b.status = 'confirmed');
  IF cardinality(v_bills) > 0 THEN
    PERFORM public.mkt_bills_withdraw(v_bills);
  END IF;
  RETURN public.mkt_sold_cut(p_id, p_rev, p_month) || jsonb_build_object('back', cardinality(v_bills));
END
$fn$;

REVOKE ALL ON FUNCTION public.mkt_sold_cancel(uuid, integer, date, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_sold_cancel(uuid, integer, date, uuid[]) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
