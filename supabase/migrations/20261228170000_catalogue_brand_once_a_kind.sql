-- The app's catalogue asks each brand once (2026-12-28, the user: "页面的速度要加快").
-- member_catalogue worked out the brand of every offered product one by one (catalogue_brand_of, ~3 ms a call, ~1,000
-- products): 3 s for every price on the Quote and every whole catalogue, while the products carry some 30 different
-- category + branding combinations. Each combination is asked once now. The answer is the same, to the byte.
-- Production's body, two statements swapped; refused when production's body is not the one this was written against.
DO $mig$
DECLARE
    v_fn  REGPROCEDURE := 'public.member_catalogue(text[],uuid[],boolean,integer)'::REGPROCEDURE;
    v_def TEXT := replace(pg_get_functiondef(v_fn), E'\r', '');
    v_md5 TEXT := (SELECT md5(replace(prosrc, E'\r', '')) FROM pg_proc WHERE oid = v_fn);
    v_new TEXT;
BEGIN
    IF v_md5 = '68d1263cbee2d96e0741ded7f93fb13c' THEN
        RETURN; -- already done
    END IF;
    IF v_md5 <> '6476f6f1fe5d51e13304562780b11d60' THEN
        RAISE EXCEPTION 'member_catalogue is not the body this migration was written against (%)', v_md5;
    END IF;

    v_new := replace(v_def, 'WITH offered AS (', $a$WITH kinds AS MATERIALIZED (
        -- One brand a category + branding, not one a product (2026-12-28).
        SELECT d.category, d.model_branding, d.sku_branding,
               catalogue_brand_of(d.category, d.model_branding, d.sku_branding) AS brand
          FROM (SELECT DISTINCT COALESCE(m.category, e.category) AS category,
                       m.branding AS model_branding, e.branding AS sku_branding
                  FROM erp_products e
                  LEFT JOIN erp_product_models m ON m.erp_id = e.model_erp_id
                 WHERE e.erp_company_id = v_company AND e.removed_at IS NULL AND e.active) d
    ), offered AS ($a$);
    v_new := replace(v_new, 'SELECT catalogue_brand_of(COALESCE(m.category, e.category), m.branding, e.branding) AS brand,',
        $a$SELECT (SELECT k.brand FROM kinds k
                       WHERE k.category IS NOT DISTINCT FROM COALESCE(m.category, e.category)
                         AND k.model_branding IS NOT DISTINCT FROM m.branding
                         AND k.sku_branding IS NOT DISTINCT FROM e.branding) AS brand,$a$);
    IF position('kinds AS MATERIALIZED' IN v_new) = 0 OR position('FROM kinds k' IN v_new) = 0 THEN
        RAISE EXCEPTION 'member_catalogue: a statement to swap was not found';
    END IF;
    EXECUTE v_new;
    IF (SELECT md5(prosrc) FROM pg_proc WHERE oid = v_fn) <> '68d1263cbee2d96e0741ded7f93fb13c' THEN
        RAISE EXCEPTION 'member_catalogue did not land as it was tested';
    END IF;
END
$mig$;
