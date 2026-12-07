-- ============================================================================
-- 20261207110000_marketing_minutes_delete_unused.sql
-- The Minutes Builder: a template nothing uses may be deleted, published or not (the user, 2026-12-07: "规则改成，
-- 没被使用都可以删" — answer 8's "只限从没发布、没被用过的" loosened for minutes templates). Used = any minutes
-- written on it (any version, any project, done or cancelled), or a product naming it as its intake (its draft or any
-- version it published, retired too).
--   mkt_minutes_delete     the "once published stays" check becomes that usage check; the versions go with the template.
--   mkt_minutes_templates  each template says whether it is in use ('inUse'), so the builder offers Delete only then.
-- Both swapped in place in production's body, refused if it moved; safe to run twice.
-- ============================================================================

CREATE OR REPLACE FUNCTION pg_temp.swap(p_fn regprocedure, p_pairs text[][])
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  v_def text := pg_get_functiondef(p_fn);
  i     integer;
BEGIN
  FOR i IN 1 .. array_length(p_pairs, 1) LOOP
    IF (length(v_def) - length(replace(v_def, p_pairs[i][1], ''))) <> length(p_pairs[i][1]) THEN
      RAISE EXCEPTION '%: not the body this migration was written against (%).', p_fn, p_pairs[i][1];
    END IF;
    v_def := replace(v_def, p_pairs[i][1], p_pairs[i][2]);
  END LOOP;
  EXECUTE v_def;
END
$$;

DO $do$
BEGIN
  IF pg_get_functiondef('public.mkt_minutes_delete(uuid,integer)'::regprocedure) LIKE '%A template once published stays%' THEN
    PERFORM pg_temp.swap('public.mkt_minutes_delete(uuid,integer)'::regprocedure, ARRAY[
      [$o$  IF v_t.version > 0 THEN
    RAISE EXCEPTION 'A template once published stays — its versions are kept.' USING ERRCODE = '22023';
  END IF;$o$,
       $n$  IF EXISTS (SELECT 1 FROM public.mkt_minutes mm WHERE mm.template_id = p_id) THEN
    RAISE EXCEPTION 'Minutes were written on this template — it stays.' USING ERRCODE = '22023';
  END IF;
  SELECT coalesce(nullif(p.name, ''), p.code) INTO v_product
    FROM public.mkt_product_versions pv JOIN public.mkt_products p ON p.id = pv.product_id
   WHERE pv.intake_id = p_id ORDER BY p.code LIMIT 1;
  IF v_product IS NOT NULL THEN
    RAISE EXCEPTION 'The product "%" published this template as its intake — it stays.', v_product USING ERRCODE = '22023';
  END IF;$n$],
      [$o$  DELETE FROM public.mkt_minutes_templates WHERE id = p_id;$o$,
       $n$  DELETE FROM public.mkt_minutes_versions WHERE template_id = p_id;
  DELETE FROM public.mkt_minutes_templates WHERE id = p_id;$n$]]);
  END IF;
  IF pg_get_functiondef('public.mkt_minutes_templates()'::regprocedure) NOT LIKE '%''inUse''%' THEN
    PERFORM pg_temp.swap('public.mkt_minutes_templates()'::regprocedure, ARRAY[
      [$o$'usedBy', coalesce($o$,
       $n$'inUse', EXISTS (SELECT 1 FROM public.mkt_minutes mm WHERE mm.template_id = t.id)
                        OR EXISTS (SELECT 1 FROM public.mkt_products p WHERE p.intake_id = t.id)
                        OR EXISTS (SELECT 1 FROM public.mkt_product_versions pv WHERE pv.intake_id = t.id),
               'usedBy', coalesce($n$]]);
  END IF;
END $do$;

NOTIFY pgrst, 'reload schema';
