-- 20261231070000_marketing_default_warranty.sql
-- 2026-12-31 — Marketing › Product (the user: "need a place for default set warranty info. cause all warranty are same depends on catogory … so a place to save it is more easier, no need
-- save one by one").
--
-- What a kind of product is covered for is written ONCE, for the kind — `mkt_product_names.warranty`, by company and kind —, and every product of it says so: on its pages here, to an AI,
-- and in the spec the POS reads, in the place of its own row called Warranty. A product with words of its own there keeps them; one whose row was taken off stays without. Nothing is
-- copied into a product, and none is written of or published by it: what says nothing else goes on saying nothing.
--
--   mkt_product_names.warranty, _rev, _by, _at     NEW columns; every one of them empty: nothing anybody reads is changed by this migration
--   mkt_product_rows_seen(jsonb,text)              NEW   a spec's rows as a customer reads them (= `rowsSeen`, lib/marketing/stories.ts; one list of cases: tests/member-sql/marketing-warranty.json)
--   mkt_product_warranties(uuid)                   NEW   a company's, all of them, with the count they are saved on
--   mkt_product_warranty(text,integer,jsonb)       NEW   the page's: Marketing · Edit, only the kinds that changed, on the count they were read at (PT409)
--
-- By one statement swapped (whitespace-blind, exactly once) in production's bodies (md5(prosrc) without \r, read 2026-12-31):
--   mkt_product_list(text,boolean)            6d5e87fd70e3e6bb39c9af7ee917bcf3   + 'warranty'
--   mkt_product_rows(uuid,text,text[],boolean) 3d22d53f737bd7f0b39265148d4d3491  + 'warranty' of a product read whole
--   mkt_product_tablet(jsonb)                 4d7e0e426b54474be9b2c84fe9d03ea8   the spec of what is published says it
--   pos_products_read(text,text[])            aa4f7e4e8d47ff9137ce6b055677d19c   it is news to the POS, once nobody has typed on it for twenty seconds
-- Safe to run twice. PGlite: tests/member-sql/validate-marketing-default-warranty.mjs.

BEGIN;

CREATE OR REPLACE FUNCTION pg_temp.swap_check(p_sig regprocedure, p_old text, p_new text)
RETURNS void
LANGUAGE plpgsql AS $fn$
DECLARE
  v_src   text := (SELECT prosrc FROM pg_proc WHERE oid = p_sig);
  v_pat   text;
  v_found text;
  v_n     integer;
BEGIN
  IF strpos(v_src, p_new) > 0 THEN
    RETURN;  -- already swapped
  END IF;
  v_pat := regexp_replace(regexp_replace(p_old, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g'), '\s+', '\\s+', 'g');
  SELECT count(*) INTO v_n FROM regexp_matches(v_src, v_pat, 'g');
  IF v_n <> 1 THEN
    RAISE EXCEPTION '%: its statement is there % times, not once — production changed since this migration was written', p_sig, v_n;
  END IF;
  v_found := (regexp_match(v_src, '(' || v_pat || ')'))[1];
  EXECUTE replace(pg_get_functiondef(p_sig), v_found, p_new);
END
$fn$;

-- ── Where it is written ──

ALTER TABLE public.mkt_product_names ADD COLUMN IF NOT EXISTS warranty text NOT NULL DEFAULT '';
ALTER TABLE public.mkt_product_names ADD COLUMN IF NOT EXISTS warranty_rev integer NOT NULL DEFAULT 0;
ALTER TABLE public.mkt_product_names ADD COLUMN IF NOT EXISTS warranty_by text;
ALTER TABLE public.mkt_product_names ADD COLUMN IF NOT EXISTS warranty_at timestamptz;
COMMENT ON TABLE public.mkt_product_names IS 'What a kind of product has in common, by company: the names a story''s item is offered — [{ name, items: [text] }] (2026-12-27) — and what it is covered for (2026-12-31).';
COMMENT ON COLUMN public.mkt_product_names.warranty IS 'The warranty of every product of the kind that has none of its own; '''' for none. Its count, who wrote it last and when stand beside it: a name put on the list is none of its.';

-- The words of it in the history, never its count.
SELECT public.audit_register('mkt_product_names', 'Marketing product names and warranty', 'Marketing', '{marketing}', 'all', p_keys => '{subsidiary_id,kind}', p_labels => '{kind}',
  p_ignore => '{updated_at,updated_by,warranty_rev,warranty_by,warranty_at}', p_diff => true);

-- ── What a customer reads ──

-- The first row called Warranty, where nobody wrote it, says its kind's. A spec nobody began (no list at all) has its kind's rows, all of them empty: that one alone says something.
CREATE OR REPLACE FUNCTION public.mkt_product_rows_seen(p_rows jsonb, p_warranty text)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  v_at integer;
BEGIN
  IF jsonb_typeof(p_rows) IS DISTINCT FROM 'array' THEN
    RETURN CASE WHEN p_warranty ~ '\S' THEN jsonb_build_array(jsonb_build_object('id', 'warranty', 'name', 'Warranty', 'v', p_warranty)) ELSE '[]'::jsonb END;
  END IF;
  IF p_warranty ~ '\S' THEN
    SELECT (e.o - 1)::integer INTO v_at FROM jsonb_array_elements(p_rows) WITH ORDINALITY e(v, o) WHERE lower(btrim(e.v ->> 'name', E' \t\r\n')) = 'warranty' ORDER BY e.o LIMIT 1;
    IF v_at IS NOT NULL AND coalesce(p_rows -> v_at ->> 'v', '') !~ '\S' THEN
      RETURN jsonb_set(p_rows, ARRAY[v_at::text, 'v'], to_jsonb(p_warranty));
    END IF;
  END IF;
  RETURN p_rows;
END
$$;
COMMENT ON FUNCTION public.mkt_product_rows_seen(jsonb, text) IS 'Marketing: a product''s spec as a customer reads it — a Warranty nobody wrote is its kind''s. The page''s own: rowsSeen (lib/marketing/stories.ts).';

CREATE OR REPLACE FUNCTION public.mkt_product_warranties(p_sub uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN (SELECT jsonb_build_object('rev', coalesce(sum(n.warranty_rev), 0), 'of', coalesce(jsonb_object_agg(n.kind, n.warranty) FILTER (WHERE n.warranty <> ''), '{}'::jsonb),
                   'by', (array_agg(n.warranty_by ORDER BY n.warranty_at DESC) FILTER (WHERE n.warranty_at IS NOT NULL))[1], 'at', max(n.warranty_at))
            FROM public.mkt_product_names n WHERE n.subsidiary_id = p_sub);
END
$$;
COMMENT ON FUNCTION public.mkt_product_warranties(uuid) IS 'Marketing: what each kind of a company''s products is covered for, who wrote it last, and the count it is saved on. Asked by mkt_product_list and mkt_product_warranty.';

CREATE OR REPLACE FUNCTION public.mkt_product_warranty(p_brand text, p_rev integer, p_set jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sub public.mkt_subsidiaries;
  x     record;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Changing the warranty is not open to your account.');
  v_sub := public.mkt_product_brand(p_brand);
  IF jsonb_typeof(p_set) IS DISTINCT FROM 'object' OR p_set = '{}'::jsonb OR (SELECT count(*) FROM jsonb_object_keys(p_set)) > 40 THEN
    RAISE EXCEPTION 'Nothing to save.' USING ERRCODE = '22023';
  END IF;
  -- One save after another: all of a company's stand on one count.
  PERFORM pg_advisory_xact_lock(hashtext('mkt_product_warranty:' || v_sub.code));
  IF (public.mkt_product_warranties(v_sub.id) ->> 'rev')::integer IS DISTINCT FROM p_rev THEN
    RAISE EXCEPTION 'Somebody changed the warranty meanwhile. Look at it again.' USING ERRCODE = 'PT409';
  END IF;
  FOR x IN SELECT e.key AS kind, e.value AS said FROM jsonb_each(p_set) e ORDER BY e.key LOOP
    IF x.kind !~ '^[A-Z_]{2,40}$' OR jsonb_typeof(x.said) IS DISTINCT FROM 'string' OR length(x.said #>> '{}') > 5000 THEN
      RAISE EXCEPTION 'A warranty of at most 5,000 characters.' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.mkt_product_names AS n (subsidiary_id, kind, groups, warranty, warranty_rev, warranty_by, warranty_at, updated_by)
    VALUES (v_sub.id, x.kind, '[{"name": "Introduction", "items": ["About", "Featured", "Background"]}, {"name": "Material", "items": ["Material"]}]'::jsonb, x.said #>> '{}', 1, public.mkt_actor(), now(), auth.uid())
    ON CONFLICT (subsidiary_id, kind) DO UPDATE
       SET warranty = EXCLUDED.warranty, warranty_rev = n.warranty_rev + 1, warranty_by = EXCLUDED.warranty_by, warranty_at = now(), updated_by = EXCLUDED.updated_by
     WHERE n.warranty IS DISTINCT FROM EXCLUDED.warranty;
  END LOOP;
  RETURN public.mkt_product_warranties(v_sub.id);
END
$$;
COMMENT ON FUNCTION public.mkt_product_warranty(text, integer, jsonb) IS 'Marketing · Edit: what each kind of a company''s products is covered for — only the kinds that changed ({ SOFA: "10 years …" }, '''' for none), on the count they were read at.';

-- ── Where it is read ──

SELECT pg_temp.swap_check('public.mkt_product_list(text,boolean)',
  $old$'names', coalesce((SELECT jsonb_object_agg(n.kind, n.groups) FROM public.mkt_product_names n WHERE n.subsidiary_id = v_sub.id), '{}'::jsonb),$old$,
  $new$'names', coalesce((SELECT jsonb_object_agg(n.kind, n.groups) FROM public.mkt_product_names n WHERE n.subsidiary_id = v_sub.id), '{}'::jsonb),
    'warranty', public.mkt_product_warranties(v_sub.id),$new$);

SELECT pg_temp.swap_check('public.mkt_product_rows(uuid,text,text[],boolean)',
  $old$'items', x.items, 'secs', x.secs, 'rows', x.spec -> 'rows',$old$,
  $new$'items', x.items, 'secs', x.secs, 'rows', x.spec -> 'rows',
                  -- What its kind is covered for, where nobody wrote it of this one.
                  'warranty', coalesce((SELECT n.warranty FROM public.mkt_product_names n WHERE n.subsidiary_id = p_sub AND n.kind = x.kind), ''),$new$);

-- With what is said of it, never by itself: no press of Publish was for that. A spec that waits for one waits with it.
SELECT pg_temp.swap_check('public.mkt_product_tablet(jsonb)',
  $old$v_says := v_rows IS NOT NULL OR v_items IS NOT NULL;$old$,
  $new$v_says := v_rows IS NOT NULL OR v_items IS NOT NULL;
  IF v_says AND p_doc ->> 'warranty' ~ '\S' AND NOT p_doc @> '{"shown": {"held": true}}'::jsonb THEN
    v_rows := (SELECT jsonb_agg(jsonb_build_object('name', public.mkt_product_fit(e.v ->> 'name', 100), 'text', public.mkt_product_fit(e.v ->> 'v', 5000)) ORDER BY e.o)
                 FROM jsonb_array_elements(public.mkt_product_rows_seen(p_doc -> 'rows', p_doc ->> 'warranty')) WITH ORDINALITY e(v, o)
                WHERE e.v ->> 'name' ~ '\S' AND e.v ->> 'v' ~ '\S');
  END IF;$new$);

SELECT pg_temp.swap_check('public.pos_products_read(text,text[])',
  $old$AND NOT EXISTS (SELECT 1 FROM public.mkt_product_copies c WHERE greatest(c.ready_at, c.off_at) > v_st.looked_at - interval '1 minute') THEN$old$,
  $new$AND NOT EXISTS (SELECT 1 FROM public.mkt_product_names n WHERE n.subsidiary_id = v_sub AND n.warranty_at > v_st.looked_at - interval '1 minute')
       AND NOT EXISTS (SELECT 1 FROM public.mkt_product_copies c WHERE greatest(c.ready_at, c.off_at) > v_st.looked_at - interval '1 minute') THEN$new$);
SELECT pg_temp.swap_check('public.pos_products_read(text,text[])',
  $old$-- A yes taken back waits for neither, where a tablet may have it.
    IF EXISTS$old$,
  $new$-- What its kind is covered for is being written: every one that says so waits, as for its own words — but one of whose homes a yes was taken back.
    IF v_t @> '{"says": true}'::jsonb AND public.mkt_product_rows_seen(d -> 'rows', '.') IS DISTINCT FROM public.mkt_product_rows_seen(d -> 'rows', '')
       AND EXISTS (SELECT 1 FROM public.mkt_product_names n WHERE n.subsidiary_id = v_sub AND n.kind = d ->> 'kind' AND n.warranty_at > now() - interval '20 seconds')
       AND NOT EXISTS (SELECT 1 FROM public.mkt_product_stories s WHERE s.subsidiary_id = v_sub AND s.model_key = d ->> 'key' AND s.typed_at = 'infinity') THEN
      v_waits := true;
      CONTINUE;
    END IF;
    -- A yes taken back waits for neither, where a tablet may have it.
    IF EXISTS$new$);

-- ── Who may ask ──

REVOKE ALL ON FUNCTION public.mkt_product_rows_seen(jsonb, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_warranties(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_warranty(text, integer, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_product_rows_seen(jsonb, text), public.mkt_product_warranties(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_product_warranty(text, integer, jsonb) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
