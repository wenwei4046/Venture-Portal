-- A KPI ITEM'S CHARGE IS THE KPI (2026-12-13, Mr Loo) — the Revenue app's facts and Comm Cal's month read it.
--
-- Mr Loo: HB Straight's RM 200 earns no commission; it pays the KPI item's RM 50 alone. A RM 5,000 bill with a TRION
-- (HB STR) frame was paid the rate on 5,000 − 50 and judged on 5,000 − 50 − 200; now the rate on 5,000 − 200 and the
-- margin on 5,000 − 200 (the 200 once). What a bill's KPI items take off becomes, hit by hit, the larger of the
-- charge it carries and qty × its amount (comm_kpi_hits_charged, 20261213160000); the margin takes off the option
-- charges less those already inside the KPI. What the KPI PAYS is untouched (qty × the item's amount, read
-- elsewhere). Twins: `orderKpiHits`' `charge`, `marginBase`' `kpiChargeOf` (src/lib/commission).
--
-- Production's bodies, statements swapped and nothing else, md5-guarded (CLAUDE.md › Do NOT: never re-apply an old
-- copy). CREATE OR REPLACE keeps each function's owner, security and grants.

DO $mig$
DECLARE
  v_fn   regprocedure;
  v_md5  TEXT;
  v_src  TEXT;
  v_def  TEXT;
  v_swap TEXT[];
  v_jobs CONSTANT JSONB := jsonb_build_array(
    jsonb_build_object(
      'fn', 'public.member_order_facts_with_old_bills(uuid,date,date)',
      'md5', '4560a415e2b9a8cc142173c62887e967',
      'swaps', jsonb_build_array(
        jsonb_build_array(
          E'  SELECT h.order_id,sum(h.qty*h.unit_amount) AS amount,sum(h.qty) AS qty\n',
          E'  -- (20261213160100) A KPI item\'s Maintenance charge is the KPI: off the sales whole, out of the margin once.\n'
          || E'  SELECT h.order_id,sum(CASE WHEN abs(h.charge)>abs(h.qty*h.unit_amount) THEN h.charge ELSE h.qty*h.unit_amount END) AS amount,\n'
          || E'   sum(h.qty) AS qty,sum(h.charge) AS charge\n',
          '1'),
        jsonb_build_array(
          E'  CROSS JOIN LATERAL public.comm_kpi_hits(p_scheme,\n',
          E'  CROSS JOIN LATERAL public.comm_kpi_hits_charged(p_scheme,\n',
          '1'),
        jsonb_build_array(
          'b.goods-coalesce(k.amount,0)-b.charges',
          'b.goods-coalesce(k.amount,0)-(b.charges-coalesce(k.charge,0))',
          '2'))),
    jsonb_build_object(
      'fn', 'public.revenue_month_orders(uuid,date)',
      'md5', '2f22ddc8226a705f2c211cae21563ef1',
      'swaps', jsonb_build_array(
        jsonb_build_array(
          E'        SELECT h.order_id, SUM(h.qty * h.unit_amount) AS amount\n',
          E'        -- (20261213160100) A KPI item\'s Maintenance charge is the KPI: off the sales whole, out of the margin once.\n'
          || E'        SELECT h.order_id,\n'
          || E'               SUM(CASE WHEN ABS(h.charge) > ABS(h.qty * h.unit_amount) THEN h.charge ELSE h.qty * h.unit_amount END) AS amount,\n'
          || E'               SUM(h.charge) AS charge\n',
          '1'),
        jsonb_build_array(
          E'          CROSS JOIN LATERAL comm_kpi_hits(\n',
          E'          CROSS JOIN LATERAL comm_kpi_hits_charged(\n',
          '1'),
        jsonb_build_array(
          'COALESCE(g.goods, 0) - COALESCE(k.amount, 0) - COALESCE(g.charges, 0) AS margin_base',
          'COALESCE(g.goods, 0) - COALESCE(k.amount, 0) - (COALESCE(g.charges, 0) - COALESCE(k.charge, 0)) AS margin_base',
          '1'))));
  v_job  JSONB;
  v_s    JSONB;
BEGIN
  FOR v_job IN SELECT * FROM jsonb_array_elements(v_jobs) LOOP
    v_fn := (v_job->>'fn')::regprocedure;
    SELECT prosrc INTO v_src FROM pg_proc WHERE oid = v_fn;
    IF md5(v_src) <> v_job->>'md5' THEN
      RAISE EXCEPTION '% is not the body this migration was written against (md5 %)', v_fn, md5(v_src);
    END IF;
    v_def := pg_get_functiondef(v_fn);
    FOR v_s IN SELECT * FROM jsonb_array_elements(v_job->'swaps') LOOP
      IF (length(v_src) - length(replace(v_src, v_s->>0, ''))) / length(v_s->>0) <> (v_s->>2)::int THEN
        RAISE EXCEPTION '%: % is not there exactly % time(s)', v_fn, v_s->>0, v_s->>2;
      END IF;
      v_def := replace(v_def, v_s->>0, v_s->>1);
    END LOOP;
    EXECUTE v_def;
    SELECT prosrc INTO v_src FROM pg_proc WHERE oid = v_fn;
    FOR v_s IN SELECT * FROM jsonb_array_elements(v_job->'swaps') LOOP
      IF position(v_s->>1 IN v_src) = 0 THEN
        RAISE EXCEPTION '%: the swap did not land', v_fn;
      END IF;
    END LOOP;
    RAISE NOTICE '% md5 now %', v_fn, md5(v_src);
  END LOOP;
END
$mig$;
