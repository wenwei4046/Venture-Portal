-- 20270103110000_lead_homes_in_use.sql
-- 2027-01-02 — Lead View opens every home Marketing put in use, its product published or not (Loo, asked "没有 publish 的产品，按了 Use 的送货实拍也给 Customer Service 看吗？": "yes").
--
-- Since mig 20270102230000 lead_product_file asked a published product of both, of its own photos and of its customers' homes. One of 28 products is published, and the
-- AI's look-up names the homes of the others as well, so Customer Service could open none of them. Of a home it now asks Marketing's *Use* alone, as the look-up does:
-- homes shown, put in use, the product not deleted. Taken out of use, it closes at once. A product's OWN photos still wait until it is published.
--
-- One function's body. No table, no rule and no grant is made or changed. Safe to run twice. PGlite: tests/member-sql/validate-lead-photos.mjs.

BEGIN;

CREATE OR REPLACE FUNCTION public.lead_product_file(p_name text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.mkt_product_stories s
     CROSS JOIN LATERAL jsonb_array_elements(public.mkt_product_lib(CASE WHEN s.published AND s.written THEN coalesce(s.photos, '[]'::jsonb) ELSE '[]'::jsonb END
       || CASE WHEN s.homes_on THEN jsonb_path_query_array(coalesce(s.homes, '[]'::jsonb), '$[*] ? (@.ok == true)') ELSE '[]'::jsonb END)) f(v)
     WHERE s.deleted_at IS NULL AND p_name IN (f.v ->> 'path', f.v ->> 'preview'));
END
$$;
COMMENT ON FUNCTION public.lead_product_file(text) IS 'Is this file of the bucket marketing a photo or a video of a product that is published, or of a home that Marketing put in use, its product published or not? Asked by the rule lead_product_photos_read.';

COMMIT;
