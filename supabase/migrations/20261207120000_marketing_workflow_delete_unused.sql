-- ============================================================================
-- 20261207120000_marketing_workflow_delete_unused.sql
-- The Workflow Builder: a template nothing uses may be deleted, published or not (the user, 2026-12-07: "workflow 和
-- product builder 也改成没被使用都可以删" — as the Minutes Builder's, 20261207110000; the Product Builder deletes every
-- package already, a published one soft-deleted). Used = a project on it (any version, any status — a run, a deliverable),
-- or a product not deleted linking it (its draft, or any version it published).
--   mkt_workflow_delete  the "once published stays" check becomes that usage check; a deleted product's draft no longer
--                        holds it; the versions go with the template (mkt_items' link is SET NULL by its key).
--   mkt_wf_category_delete  the same for a category: its templates go unless one is in use, their versions too.
--   mkt_workflows        each template says whether it is in use ('inUse'), so the builder offers ✕ only then.
-- Swapped in place in production's body, refused if it moved; safe to run twice.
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
  IF pg_get_functiondef('public.mkt_workflow_delete(uuid,integer)'::regprocedure) LIKE '%A template once published stays%' THEN
    PERFORM pg_temp.swap('public.mkt_workflow_delete(uuid,integer)'::regprocedure, ARRAY[
      [$o$   WHERE i ->> 'workflow' = p_id::text$o$,
       $n$   WHERE i ->> 'workflow' = p_id::text AND p.deleted_at IS NULL$n$],
      [$o$  IF v_w.version > 0 THEN
    RAISE EXCEPTION 'A template once published stays — its versions are kept.' USING ERRCODE = '22023';
  END IF;$o$,
       $n$  IF EXISTS (SELECT 1 FROM public.mkt_projects pj WHERE pj.workflow_id = p_id) THEN
    RAISE EXCEPTION 'Projects run on this template — it stays.' USING ERRCODE = '22023';
  END IF;
  SELECT coalesce(nullif(p.name, ''), p.code) INTO v_product
    FROM public.mkt_product_versions pv
    JOIN public.mkt_products p ON p.id = pv.product_id AND p.deleted_at IS NULL
   CROSS JOIN LATERAL jsonb_array_elements(coalesce(pv.groups, '[]'::jsonb)) g
   CROSS JOIN LATERAL jsonb_array_elements(coalesce(g -> 'items', '[]'::jsonb)) i
   WHERE i ->> 'workflow' = p_id::text
   ORDER BY p.code
   LIMIT 1;
  IF v_product IS NOT NULL THEN
    RAISE EXCEPTION 'The product "%" published this template — it stays.', v_product USING ERRCODE = '22023';
  END IF;$n$],
      [$o$  DELETE FROM public.mkt_workflows WHERE id = p_id;$o$,
       $n$  DELETE FROM public.mkt_workflow_versions WHERE workflow_id = p_id;
  DELETE FROM public.mkt_workflows WHERE id = p_id;$n$]]);
  END IF;
  IF pg_get_functiondef('public.mkt_wf_category_delete(uuid)'::regprocedure) LIKE '%a published template stays%' THEN
    PERFORM pg_temp.swap('public.mkt_wf_category_delete(uuid)'::regprocedure, ARRAY[
      [$o$  SELECT w.tname INTO v_tpl FROM public.mkt_workflows w WHERE w.category_id = p_id AND w.version > 0 ORDER BY w.created_at LIMIT 1;
  IF v_tpl IS NOT NULL THEN
    RAISE EXCEPTION '"%" was published — a published template stays, its versions are kept.', v_tpl USING ERRCODE = '22023';
  END IF;$o$,
       $n$  SELECT w.tname INTO v_tpl FROM public.mkt_workflows w
   WHERE w.category_id = p_id AND EXISTS (SELECT 1 FROM public.mkt_projects pj WHERE pj.workflow_id = w.id)
   ORDER BY w.created_at LIMIT 1;
  IF v_tpl IS NOT NULL THEN
    RAISE EXCEPTION 'Projects run on "%" — it stays, and its category.', v_tpl USING ERRCODE = '22023';
  END IF;
  SELECT coalesce(nullif(p.name, ''), p.code) INTO v_product
    FROM public.mkt_product_versions pv
    JOIN public.mkt_products p ON p.id = pv.product_id AND p.deleted_at IS NULL
   CROSS JOIN LATERAL jsonb_array_elements(coalesce(pv.groups, '[]'::jsonb)) g
   CROSS JOIN LATERAL jsonb_array_elements(coalesce(g -> 'items', '[]'::jsonb)) i
   WHERE i ->> 'workflow' IN (SELECT w.id::text FROM public.mkt_workflows w WHERE w.category_id = p_id)
   ORDER BY p.code
   LIMIT 1;
  IF v_product IS NOT NULL THEN
    RAISE EXCEPTION 'The product "%" published a template of this category — it stays.', v_product USING ERRCODE = '22023';
  END IF;$n$],
      [$o$   WHERE i ->> 'workflow' IN (SELECT w.id::text FROM public.mkt_workflows w WHERE w.category_id = p_id)
   ORDER BY p.code
   LIMIT 1;
  IF v_product IS NOT NULL THEN
    RAISE EXCEPTION 'The product "%" links$o$,
       $n$   WHERE i ->> 'workflow' IN (SELECT w.id::text FROM public.mkt_workflows w WHERE w.category_id = p_id) AND p.deleted_at IS NULL
   ORDER BY p.code
   LIMIT 1;
  IF v_product IS NOT NULL THEN
    RAISE EXCEPTION 'The product "%" links$n$],
      [$o$  DELETE FROM public.mkt_workflows WHERE category_id = p_id;$o$,
       $n$  DELETE FROM public.mkt_workflow_versions WHERE workflow_id IN (SELECT w.id FROM public.mkt_workflows w WHERE w.category_id = p_id);
  DELETE FROM public.mkt_workflows WHERE category_id = p_id;$n$]]);
  END IF;
  IF pg_get_functiondef('public.mkt_workflows()'::regprocedure) NOT LIKE '%''inUse''%' THEN
    PERFORM pg_temp.swap('public.mkt_workflows()'::regprocedure, ARRAY[
      [$o$'live', (SELECT count(*) FROM public.mkt_projects p$o$,
       $n$'inUse', EXISTS (SELECT 1 FROM public.mkt_projects pj WHERE pj.workflow_id = w.id)
                        OR EXISTS (SELECT 1 FROM public.mkt_products pr
                                    CROSS JOIN LATERAL jsonb_array_elements(coalesce(pr.groups, '[]'::jsonb)) g
                                    CROSS JOIN LATERAL jsonb_array_elements(coalesce(g -> 'items', '[]'::jsonb)) i
                                    WHERE pr.deleted_at IS NULL AND i ->> 'workflow' = w.id::text)
                        OR EXISTS (SELECT 1 FROM public.mkt_product_versions pv
                                    JOIN public.mkt_products pr ON pr.id = pv.product_id AND pr.deleted_at IS NULL
                                    CROSS JOIN LATERAL jsonb_array_elements(coalesce(pv.groups, '[]'::jsonb)) g
                                    CROSS JOIN LATERAL jsonb_array_elements(coalesce(g -> 'items', '[]'::jsonb)) i
                                    WHERE i ->> 'workflow' = w.id::text),
             'live', (SELECT count(*) FROM public.mkt_projects p$n$]]);
  END IF;
END $do$;

NOTIFY pgrst, 'reload schema';
