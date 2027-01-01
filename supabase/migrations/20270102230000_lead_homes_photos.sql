-- 20270102230000_lead_homes_photos.sql
-- 2027-01-02 — Lead View opens the photos of customers' homes too (Loo, asked whether Customer Service may open them, "只限 Marketing 按了 Use、产品也已经 publish 的": "can").
--
-- The AI's look-up names the homes Marketing pinned before any other photo of a product, and Customer Service could not open one: lead_product_photos_read
-- (mig 20270102200000) asks lead_product_file, which knew a published product's own photos alone. It now knows its homes as well — those with Marketing's
-- *Use*, while the product shows its homes. Taken out of use, or the product taken back, the photo closes at once. A home of a product that is not
-- published stays closed, though the AI may name it: Loo's word was for both.
--
-- One function's body. No table, no rule and no grant is made or changed. Safe to run twice. PGlite: tests/member-sql/validate-lead-photos.mjs.

BEGIN;

CREATE OR REPLACE FUNCTION public.lead_product_file(p_name text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'pg_temp' AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.mkt_product_stories s
     CROSS JOIN LATERAL jsonb_array_elements(public.mkt_product_lib(coalesce(s.photos, '[]'::jsonb)
       || CASE WHEN s.homes_on THEN jsonb_path_query_array(coalesce(s.homes, '[]'::jsonb), '$[*] ? (@.ok == true)') ELSE '[]'::jsonb END)) f(v)
     WHERE s.published AND s.written AND s.deleted_at IS NULL AND p_name IN (f.v ->> 'path', f.v ->> 'preview'));
END
$$;
COMMENT ON FUNCTION public.lead_product_file(text) IS 'Is this file of the bucket marketing a photo or a video of a product that is published, or of a home it stands in that Marketing put in use? Asked by the rule lead_product_photos_read.';

COMMIT;
