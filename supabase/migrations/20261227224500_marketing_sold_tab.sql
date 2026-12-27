-- 20261227224500_marketing_sold_tab.sql
-- 2026-12-27 — Marketing View v2, Builder › Product › Sold. Loo: "product 本身要多一个 tab，显示它已经卖了什么 product … 还可以选择 stop 掉那个 product，
-- 或者 cancel 掉正在卖着的 product。到时如果要加回去，再卖，再按加多一次罢了".
--
-- What the tab shows is Billing's book (mkt_bill_book), and what is done there is done by Billing's functions. Two things took two of them, each a
-- request of its own, with a moment between:
--   a line cancelled in a month that is submitted already, and is on no invoice yet — its bill taken back (mkt_bills_withdraw), then the line cut
--   (mkt_sold_cut): refused between the two, its bill would be with nobody, the line still running, and nobody told → mkt_sold_cancel, both or neither;
--   one that ended, sold again — a product put on (mkt_sold_add), at the price and as often as the list says by now, then made what the old one was
--   (mkt_sold_save): a phone put away between the two, and the company is billed another price than was said; two people at once, and it is billed
--   twice → mkt_sold_again, whole and once.
--
-- New: mkt_sold_cancel(id, rev, month, bills) and mkt_sold_again(id, of, rev, month) — Marketing · Manage. No table, no function changed, no right given to
-- anybody new; the app that runs until then asks nothing else of the database than it did. Safe to run twice.
-- PGlite: tests/member-sql/validate-marketing-sold-lines.mjs.

BEGIN;

-- A line cancelled from a month on (mkt_sold_cut: removed, or stopped with the month before), and with it p_bills: what was submitted of those months, as it
-- stood on the page. One that somebody took back meanwhile is taken back. One submitted since, which the page did not show, is not taken back unseen; nor one
-- that Finance has on an invoice by now, or of a month they have closed — it could never be submitted again: refused, and nothing is done. `back`: the bills
-- that went back with it, not before it.
CREATE OR REPLACE FUNCTION public.mkt_sold_cancel(p_id uuid, p_rev integer, p_month date, p_bills uuid[])
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_bills uuid[];
  v_shut  date;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'Billing is the manager''s.');
  -- The line first, then its bills: the order in which it is submitted.
  PERFORM public.mkt_sold_hold(p_id, p_rev);
  IF p_month IS NULL OR EXISTS (SELECT 1 FROM unnest(p_bills) x LEFT JOIN public.mkt_bills b ON b.id = x
                                 WHERE b.sold_id IS DISTINCT FROM p_id OR b.month < p_month) THEN
    RAISE EXCEPTION 'Pick what to take back.' USING ERRCODE = '22023';
  END IF;
  v_bills := ARRAY(SELECT b.id FROM public.mkt_bills b WHERE b.id = ANY (p_bills) AND b.status = 'confirmed' ORDER BY b.month);
  v_shut := (SELECT max(b.month) FROM public.mkt_bills b JOIN public.period_locks l ON l.period_month = b.month AND l.is_locked WHERE b.id = ANY (v_bills));
  IF v_shut IS NOT NULL THEN
    RAISE EXCEPTION 'Finance has closed %: its bill stays.', to_char(v_shut, 'Mon YYYY') USING ERRCODE = 'PT409';
  END IF;
  IF cardinality(v_bills) > 0 THEN
    PERFORM public.mkt_bills_withdraw(v_bills);
  END IF;
  RETURN public.mkt_sold_cut(p_id, p_rev, p_month) || jsonb_build_object('back', to_jsonb(v_bills));
END
$fn$;

-- What p_of was, on the same company's bill once more from a month on: its words, every month or once, over how many months, at the price it had last —
-- whatever the list says by now; the product itself is today's. p_id is the page's: asked twice, it is there once. Never twice for one that ended: one after
-- another on that line, as it was read, from the month after its last — and not where the same (company, product, words, kind) began after it already.
CREATE OR REPLACE FUNCTION public.mkt_sold_again(p_id uuid, p_of uuid, p_rev integer, p_month date)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_d     public.mkt_sold;
  v_new   public.mkt_sold;
  v_month date := p_month - (extract(day FROM p_month)::integer - 1);
  v_end   date;
  v_since date;
  v_price numeric;
  v_r     jsonb;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'Billing is the manager''s.');
  IF p_id IS NULL OR v_month IS NULL THEN
    RAISE EXCEPTION 'Pick the month.' USING ERRCODE = '22023';
  END IF;
  -- Two at once: the second waits here for the first, and finds what it did.
  SELECT * INTO v_d FROM public.mkt_sold WHERE id = p_of FOR UPDATE;
  SELECT * INTO v_new FROM public.mkt_sold WHERE id = p_id;
  IF FOUND THEN
    IF v_new.subsidiary_id IS DISTINCT FROM v_d.subsidiary_id OR v_new.product_id IS DISTINCT FROM v_d.product_id THEN
      RAISE EXCEPTION 'That line is somebody else''s.' USING ERRCODE = '22023';
    END IF;
    RETURN jsonb_build_object('id', v_new.id, 'rev', v_new.rev);
  END IF;
  v_end := CASE WHEN v_d.kind = 'one' THEN least(v_d.last_month, (v_d.first_month + make_interval(months => v_d.over_months - 1))::date) ELSE v_d.last_month END;
  SELECT min(x.first_month) INTO v_since FROM public.mkt_sold x
   WHERE x.subsidiary_id = v_d.subsidiary_id AND x.product_id = v_d.product_id AND x.kind = v_d.kind AND lower(x.note) = lower(v_d.note)
     AND x.first_month > v_end AND x.deleted_at IS NULL;
  IF v_since IS NOT NULL THEN
    RAISE EXCEPTION '% was sold again already, from %.', v_d.name, to_char(v_since, 'Mon YYYY') USING ERRCODE = 'PT409';
  END IF;
  v_d := public.mkt_sold_hold(p_of, p_rev);
  IF v_end IS NULL THEN
    RAISE EXCEPTION '% goes on already.', v_d.name USING ERRCODE = 'PT409';
  ELSIF v_month <= v_end THEN
    RAISE EXCEPTION '% is billed until %.', v_d.name, to_char(v_end, 'Mon YYYY') USING ERRCODE = 'PT409';
  END IF;
  v_price := (SELECT pr.amount FROM public.mkt_sold_prices pr WHERE pr.sold_id = v_d.id AND pr.month <= v_end ORDER BY pr.month DESC LIMIT 1);
  v_r := public.mkt_sold_add(p_id, v_d.subsidiary_id, v_d.product_id, v_month);
  v_r := public.mkt_sold_save(p_id, (v_r ->> 'rev')::integer, jsonb_build_object('note', v_d.note, 'kind', v_d.kind, 'price', jsonb_build_object('month', v_month, 'amount', v_price))
           || CASE WHEN v_d.kind = 'one' THEN jsonb_build_object('over', v_d.over_months) ELSE '{}'::jsonb END);
  -- Whoever read it before this knows no better than to sell it again: on that count nothing more is done with it.
  UPDATE public.mkt_sold SET rev = rev + 1, updated_by = auth.uid(), updated_at = now() WHERE id = v_d.id;
  RETURN v_r;
END
$fn$;

REVOKE ALL ON FUNCTION public.mkt_sold_cancel(uuid, integer, date, uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_sold_again(uuid, uuid, integer, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_sold_cancel(uuid, integer, date, uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_sold_again(uuid, uuid, integer, date) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
