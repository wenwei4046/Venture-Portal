-- 20270102233000_marketing_home_colour.sql
-- 2027-01-02 — Marketing › Product: a home's colour goes to the 2990 POS by the name on its card in the showroom. HOMELY's Cream stands on an order as BROWNIE-01, Cream: the
-- supplier's code, which no customer knows. The card says HOME-01 Cream, and so does the POS where a sofa's fabric is chosen (Loo, 2026-12-03). BELONG is HG1313 there, its cards
-- are BE-01 and on; of every other series the two are the same.
--
-- BY ITS NAME, NOT BY ITS CODE. HOMELY was numbered anew: BROWNIE-06 stands on orders as Forest, and is Caramel today. So: the colour of that name in the code's series.
-- A name with a number in it is told as it is — the card's own, or what somebody at Marketing wrote. Without a name, or with one the series does not have, nothing is made up.
--
--   mkt_home_card(jsonb)        NEW   nobody's to call: what is known of a home, with that name
--   mkt_product_tablet(jsonb)   4025ee56be1018b3008af3b04669eeda   tells it so (md5(prosrc) without its CRs, read from production 2027-01-02)
-- What stands on the home itself stays as the order has it. The tablets have it at most ten minutes after this: everything told is looked through as often.
-- No row policy is made or changed. Safe to run twice. PGlite: tests/member-sql/validate-marketing-home-colour.mjs.

BEGIN;

CREATE OR REPLACE FUNCTION public.mkt_home_card(p_facts jsonb)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_name text := lower(btrim(coalesce(p_facts ->> 'colour', '')));
  v_code text := lower(btrim(coalesce(p_facts ->> 'fabricCode', '')));
  v_card text;
BEGIN
  IF v_name = '' OR v_name ~ '\d' OR v_code = '' THEN
    RETURN p_facts;
  END IF;
  SELECT btrim(f.description) INTO v_card
    FROM public.erp_fabrics f
   WHERE f.erp_company_id = 2 AND f.removed_at IS NULL
     -- "brownie" of BROWNIE-06, and "forest" of HOME-06 Forest.
     AND regexp_replace(lower(f.fabric_code), '[\s-]*\d+[a-z]?$', '') = regexp_replace(v_code, '[\s-]*\d+[a-z]?$', '')
     AND btrim(f.description) ~ '^\S*\d\S*\s' AND lower(regexp_replace(btrim(f.description), '^\S+\s+', '')) = v_name
   ORDER BY lower(f.fabric_code) = v_code DESC, f.active DESC, f.fabric_code
   LIMIT 1;
  RETURN p_facts || CASE WHEN v_card IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('colour', v_card) END;
END
$fn$;
REVOKE ALL ON FUNCTION public.mkt_home_card(jsonb) FROM PUBLIC, anon, authenticated;

DO $do$
DECLARE
  v_src text := (SELECT prosrc FROM pg_proc WHERE oid = 'public.mkt_product_tablet(jsonb)'::regprocedure);
  v_old text := $q$FROM jsonb_each(h.v -> 'facts') f)$q$;
  v_new text := $q$FROM jsonb_each(public.mkt_home_card(h.v -> 'facts')) f)$q$;
BEGIN
  IF strpos(v_src, v_new) > 0 THEN
    RETURN;  -- already swapped
  END IF;
  IF array_length(string_to_array(v_src, v_old), 1) IS DISTINCT FROM 2 THEN
    RAISE EXCEPTION 'mkt_product_tablet: its statement is not there once — production changed since this migration was written';
  END IF;
  EXECUTE replace(pg_get_functiondef('public.mkt_product_tablet(jsonb)'::regprocedure), v_old, v_new);
END
$do$;

NOTIFY pgrst, 'reload schema';

COMMIT;
