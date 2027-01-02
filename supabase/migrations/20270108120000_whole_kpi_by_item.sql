-- ============================================================================
-- 20270108120000_whole_kpi_by_item.sql
-- The whole sub-department's KPI items, by the item's own name (2027-01-02).
-- ============================================================================
--
-- The Principal viewing nobody reads Insight for all of Fair. A person's KPI card and page name their items out of the
-- KPI summary; the whole's had only the bills to go by, and a bill's line names the goods. A fabric series' units sit on
-- the sofas made in it: December's WEAVE, 28 of the 52 sold, was on no list — it was five of one sofa, three of another —
-- and the card read "TRION (A) (HB STR) BEDFRAME (6FT) (183X190CM) 12" as the most sold.
--
-- member_principal_department_insight's `kpi` now carries `items` [{label, quantity}] for a month, named as
-- member_kpi_for_staff names a person's. Null for a window of several months, whose items are each month's rules', and
-- where nothing was sold. Additive: an app from before does not read it.
--
-- One statement swapped into PRODUCTION's body (md5 d183435d…), refused if production changed since.
-- Rollback, in words: the same swap the other way.
--
-- PGlite: tests/member-sql/validate-whole-kpi-by-item.mjs (production's body, this migration verbatim, twice).

BEGIN;

DO $$
DECLARE
  v_fn   constant regprocedure := 'public.member_principal_department_insight(uuid, text, text)'::regprocedure;
  v_from constant text := $q$       AND (k.effective_to IS NULL OR k.effective_to>=(upper(v_range)-1))) END)
    FROM public.comm_schemes c WHERE c.id=v_scheme)$q$;
  v_to   constant text := $q$       AND (k.effective_to IS NULL OR k.effective_to>=(upper(v_range)-1))) END,
    -- (20270108120000) A month's KPI items by their own names, the most sold first: a fabric's units sit on the lines
    -- of the sofas made in it, so the bills name the sofas. Null for several months, whose items are each month's.
    'items',CASE WHEN upper(v_range)=(lower(v_range)+interval '1 month')::date AND EXISTS(SELECT 1 FROM board b WHERE b.kpi_qty>0) THEN
     (SELECT jsonb_agg(jsonb_build_object('label',x.label,'quantity',x.quantity) ORDER BY x.quantity DESC,x.label)
      FROM (SELECT coalesce(nullif(btrim(k.product_name),''),
         CASE WHEN k.source='option' THEN btrim(k.option_value) ELSE btrim(k.product_code) END) AS label,sum(h.qty) AS quantity
       FROM public.comm_kpi_hits(v_scheme,ARRAY(SELECT DISTINCT f.order_id
         FROM public.member_order_facts(v_scheme,lower(v_range),upper(v_range)) f WHERE f.cleared),(upper(v_range)-1)) h
       JOIN public.comm_kpi_items k ON k.id=h.item_id GROUP BY 1) x) END)
    FROM public.comm_schemes c WHERE c.id=v_scheme)$q$;
  v_def  text := replace(pg_get_functiondef(v_fn), E'\r', '');
  v_md5  text;
BEGIN
  SELECT md5(replace(prosrc, E'\r', '')) INTO v_md5 FROM pg_proc WHERE oid = v_fn;
  IF v_md5 = '51aff6a8b5f094d3ee8be203f2a50196' THEN RETURN; END IF;
  IF v_md5 IS DISTINCT FROM 'd183435dcd706a9ff8cb6148aae02237' THEN
    RAISE EXCEPTION '% is md5 %, not the body this migration was written from', v_fn, v_md5;
  END IF;
  -- A migration file read with CRLF line ends still swaps the body's own LF.
  EXECUTE replace(v_def, replace(v_from, E'\r', ''), replace(v_to, E'\r', ''));
  SELECT md5(replace(prosrc, E'\r', '')) INTO v_md5 FROM pg_proc WHERE oid = v_fn;
  IF v_md5 IS DISTINCT FROM '51aff6a8b5f094d3ee8be203f2a50196' THEN
    RAISE EXCEPTION 'Not the body this migration makes: % is md5 %', v_fn, v_md5;
  END IF;
END $$;

COMMIT;
