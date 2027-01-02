-- 20270103150000_lead_kind_warranty.sql
-- 2027-01-03 — What a kind of product is covered for reaches Lead View's AI by itself (Loo, 2 January 2027, asked whether the AI shall read Marketing › Product › Warranty straight, for
-- of 2990's sixteen mattresses on sale not one has a published card: "need read").
--
-- Marketing writes it once for a kind (mkt_product_names.warranty, mig 20261231070000). Until now the AI had it only inside the card of a product that is published.
--
--   lead_ai_catalogue(uuid,text)   TWO STATEMENTS, from production's body (md5 43f95c47b42f1af04e80872989f98ec0 without \r, read 2027-01-02):
--     'warranty' {of, at, own}     NEW in the answer. `of`: by kind, only those written. `own`: the products that do not go by their kind's — somebody wrote one of their own there, published
--                                  or not yet, or took the row off —, by the one rule every floor has (mkt_product_rows_seen): of those the AI says nothing it was not told
--     the version                  counted from '3', so that every copy the app keeps without it is read again; it counted each kind's warranty, and each product's saves, already
--
-- It reads, and changes nothing. Who may ask is as it was; no table, policy or grant. A brand gets its own kinds' alone: 2990s 2990's, Carres Carres's, any other brand none.
-- Safe to run twice. PGlite: tests/member-sql/validate-lead-ai-catalogue.mjs.

BEGIN;

DO $do$
DECLARE
  v_sig  CONSTANT regprocedure := 'public.lead_ai_catalogue(uuid,text)'::regprocedure;
  v_body text := (SELECT replace(p.prosrc, E'\r', '') FROM pg_proc p WHERE p.oid = v_sig);
  v_was  CONSTANT text[] := ARRAY[
    $a$md5(concat_ws('|', '2', v_today,$a$,
    $a$    -- The campaigns Marketing opened to customers,$a$];
  v_is   CONSTANT text[] := ARRAY[
    $a$md5(concat_ws('|', '3', v_today,$a$,
    $a$    -- What each kind is covered for, told of what has nothing published too; `own`: what does not go by its kind's, for somebody wrote one of its own there, or took the row off.
    'warranty', public.mkt_product_warranties(v_sub) - 'rev' - 'by' || jsonb_build_object('own', coalesce((SELECT jsonb_agg(s.model_key ORDER BY s.model_key) FROM public.mkt_product_stories s
      WHERE s.subsidiary_id = v_sub AND s.deleted_at IS NULL AND public.mkt_product_rows_seen(s.spec -> 'rows', '.') IS NOT DISTINCT FROM public.mkt_product_rows_seen(s.spec -> 'rows', '')), '[]'::jsonb)),
    -- The campaigns Marketing opened to customers,$a$];
BEGIN
  IF strpos(v_body, v_is[2]) > 0 THEN
    RETURN;
  END IF;
  IF md5(v_body) <> '43f95c47b42f1af04e80872989f98ec0' THEN
    RAISE EXCEPTION 'lead_ai_catalogue changed since this migration was written (%)', md5(v_body);
  END IF;
  FOR i IN 1..2 LOOP
    IF length(v_body) - length(replace(v_body, v_was[i], '')) <> length(v_was[i]) THEN
      RAISE EXCEPTION 'lead_ai_catalogue: statement % to change is not there once', i;
    END IF;
    v_body := replace(v_body, v_was[i], v_is[i]);
  END LOOP;
  EXECUTE format('CREATE OR REPLACE FUNCTION public.lead_ai_catalogue(p_brand uuid, p_known text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO %L, %L AS %L', 'public', 'pg_temp', v_body);
END
$do$;

COMMIT;

NOTIFY pgrst, 'reload schema';
