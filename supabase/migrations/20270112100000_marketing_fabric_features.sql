-- 20270112100000_marketing_fabric_features.sql
-- 2027-01-02 — Marketing › Product › Fabrics (Loo: "加一个这个布料的特性，可以让 AI 更容易读，比方说 pet friendly 防水的"; "改写法，也做布料保存").
--
-- What a fabric can do is written ONCE, of a fabric series, and is so said of every sofa and bed frame that comes in it, of that fabric alone. Yes, no, or not written: what is
-- not written is not known, and Lead View's AI says a colleague will check.
--
--   mkt_product_fabrics                        NEW TABLE   by company and series: { proof: 'yes', repel: 'no', … } and a note; its own count. Read and written through the two below alone
--   mkt_product_fabric_book(uuid)              NEW   all of a company's, the count they are saved on, and the series the POS sells (2990 alone has such a list)
--   mkt_product_cloths(jsonb)                  NEW   the series among the fabrics Modular ticks for a product, and how many colours of each: matched by code, as the AI matches them
--   mkt_product_sets(text)                     NEW   the sofas a model is sold as at one price (the POS's combos), each by its pieces
--   mkt_product_fabric(text,integer,jsonb)     NEW   the page's: Marketing · Edit, only the series that changed, on the count they were read at (PT409)
--
-- By one statement swapped (whitespace-blind, exactly once; each counted once in production's bodies, read 2027-01-02; md5(prosrc) without \r):
--   mkt_product_list(text,boolean)             5f69946d9464e49c61b7885f3fef3325   + 'fabrics'
--   mkt_product_rows(uuid,text,text[],boolean) b8e6ea789c82af1a1560bb632aae592a   + options.pieces, a sofa's pieces by their codes, so that the page says "1-seater, 2-seater …" for "20"; + options.sets, the sofas it is sold as; + options.cloths, its fabric series
--   lead_ai_catalogue(uuid,text)               ee0a8495ba4d47aa4cc4e5f0a16111c2   + 'fabricFeatures', counted in its version
-- Nothing anybody reads is changed until somebody writes one; the app of before goes on working over it. Safe to run twice. PGlite: tests/member-sql/validate-marketing-fabric-features.mjs.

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

CREATE TABLE IF NOT EXISTS public.mkt_product_fabrics (
  subsidiary_id uuid NOT NULL REFERENCES public.mkt_subsidiaries(id),
  series        text NOT NULL CHECK (length(series) BETWEEN 1 AND 80),
  can           jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(can) = 'object'),
  note          text NOT NULL DEFAULT '' CHECK (length(note) <= 300),
  rev           integer NOT NULL DEFAULT 1,
  updated_by    uuid,
  by_name       text,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (subsidiary_id, series)
);
COMMENT ON TABLE public.mkt_product_fabrics IS 'Marketing: what a fabric series can do, by company — can: { proof | repel | stain | scratch | pet | clean: yes | no }, one that is not there is not known. `series` is its name as the page folds it (fabricKey, lib/marketing/fabrics.ts). No policy: read by mkt_product_list and lead_ai_catalogue, written by mkt_product_fabric.';
ALTER TABLE public.mkt_product_fabrics ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mkt_product_fabrics FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.mkt_product_fabrics TO service_role;
SELECT public.audit_register('mkt_product_fabrics', 'Marketing fabric features', 'Marketing', '{marketing}', 'all', p_keys => '{subsidiary_id,series}', p_labels => '{series}',
  p_ignore => '{updated_at,updated_by,by_name,rev}', p_diff => true);

CREATE OR REPLACE FUNCTION public.mkt_product_fabric_book(p_sub uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_series jsonb := '[]'::jsonb;
BEGIN
  IF (SELECT s.code FROM public.mkt_subsidiaries s WHERE s.id = p_sub) = '2990' AND to_regclass('public.erp_retail_deliveries') IS NOT NULL THEN
    -- As the POS has them today; one without a series goes by its own name, as the AI says it.
    SELECT coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'colours', x.n) ORDER BY lower(x.name)), '[]'::jsonb) INTO v_series
      FROM (SELECT coalesce(nullif(btrim(f.v ->> 'series'), ''), btrim(f.v ->> 'name')) AS name, count(*)::integer AS n
              FROM public.erp_retail_deliveries d CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(d.fabrics) = 'array' THEN d.fabrics ELSE '[]'::jsonb END) f(v)
             WHERE d.company_id = 2 AND f.v -> 'active' = 'true'::jsonb GROUP BY 1) x
     WHERE x.name ~ '\S';
  END IF;
  RETURN (SELECT jsonb_build_object('rev', coalesce(sum(b.rev), 0), 'of', coalesce(jsonb_object_agg(b.series, jsonb_build_object('can', b.can, 'note', b.note)) FILTER (WHERE b.can <> '{}'::jsonb OR b.note <> ''), '{}'::jsonb),
                   'by', (array_agg(b.by_name ORDER BY b.updated_at DESC))[1], 'at', max(b.updated_at), 'series', v_series)
            FROM public.mkt_product_fabrics b WHERE b.subsidiary_id = p_sub);
END
$fn$;
COMMENT ON FUNCTION public.mkt_product_fabric_book(uuid) IS 'Marketing: what each fabric series of a company can do, who wrote it last, the count it is saved on, and the series its POS sells. Asked by mkt_product_list, mkt_product_fabric and lead_ai_catalogue.';

CREATE OR REPLACE FUNCTION public.mkt_product_cloths(p_codes jsonb)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF jsonb_typeof(p_codes) IS DISTINCT FROM 'array' OR p_codes = '[]'::jsonb OR to_regclass('public.erp_retail_deliveries') IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'colours', x.n) ORDER BY lower(x.name)), '[]'::jsonb)
            FROM (SELECT coalesce(nullif(btrim(f.v ->> 'series'), ''), btrim(f.v ->> 'name')) AS name, count(*)::integer AS n
                    FROM public.erp_retail_deliveries d CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(d.fabrics) = 'array' THEN d.fabrics ELSE '[]'::jsonb END) f(v)
                   WHERE d.company_id = 2 AND f.v -> 'active' = 'true'::jsonb AND p_codes ? (f.v ->> 'code') GROUP BY 1) x
           WHERE x.name ~ '\S');
END
$fn$;
COMMENT ON FUNCTION public.mkt_product_cloths(jsonb) IS 'Marketing: the fabric series a product comes in — those of the codes Modular ticks for it that are still sold — and how many colours of each. Asked by mkt_product_rows.';

-- The sofas one is sold as at one price (the POS's combos): of a piece that may be either way round, the first.
CREATE OR REPLACE FUNCTION public.mkt_product_sets(p_code text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF p_code IS NULL OR to_regclass('public.erp_retail_combos') IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;
  RETURN (SELECT coalesce(jsonb_agg(DISTINCT x.pieces), '[]'::jsonb)
            FROM (SELECT (SELECT jsonb_agg(s.v -> 0 ORDER BY s.o) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(c.modules) = 'array' THEN c.modules ELSE '[]'::jsonb END) WITH ORDINALITY s(v, o) WHERE jsonb_typeof(s.v -> 0) = 'string') AS pieces
                    FROM public.erp_retail_combos c
                   WHERE c.company_id = 2 AND lower(btrim(c.base_model)) = lower(btrim(p_code)) AND (c.effective_from IS NULL OR c.effective_from <= (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date)) x
           WHERE x.pieces IS NOT NULL);
END
$fn$;
COMMENT ON FUNCTION public.mkt_product_sets(text) IS 'Marketing: the sofas a model is sold as at one price, each by its pieces — what Product offers as its layouts. Asked by mkt_product_rows.';

CREATE OR REPLACE FUNCTION public.mkt_product_fabric(p_brand text, p_rev integer, p_set jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_sub  public.mkt_subsidiaries;
  v_can  jsonb;
  v_note text;
  x      record;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Changing what a fabric can do is not open to your account.');
  v_sub := public.mkt_product_brand(p_brand);
  IF jsonb_typeof(p_set) IS DISTINCT FROM 'object' OR p_set = '{}'::jsonb OR (SELECT count(*) FROM jsonb_object_keys(p_set)) > 200 THEN
    RAISE EXCEPTION 'Nothing to save.' USING ERRCODE = '22023';
  END IF;
  -- One save after another: all of a company's stand on one count.
  PERFORM pg_advisory_xact_lock(hashtext('mkt_product_fabric:' || v_sub.code));
  IF (public.mkt_product_fabric_book(v_sub.id) ->> 'rev')::integer IS DISTINCT FROM p_rev THEN
    RAISE EXCEPTION 'Somebody changed the fabrics meanwhile. Look at them again.' USING ERRCODE = 'PT409';
  END IF;
  FOR x IN SELECT e.key AS series, e.value AS said FROM jsonb_each(p_set) e ORDER BY e.key LOOP
    v_can := coalesce(x.said -> 'can', '{}'::jsonb);
    v_note := coalesce(x.said ->> 'note', '');
    IF length(x.series) NOT BETWEEN 1 AND 80 OR x.series !~ '\S' OR jsonb_typeof(x.said) IS DISTINCT FROM 'object' OR jsonb_typeof(v_can) IS DISTINCT FROM 'object' OR length(v_note) > 300 THEN
      RAISE EXCEPTION 'A note of at most 300 characters.' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_each(v_can) c WHERE c.key NOT IN ('proof', 'repel', 'stain', 'scratch', 'pet', 'clean') OR c.value NOT IN ('"yes"'::jsonb, '"no"'::jsonb)) THEN
      RAISE EXCEPTION 'A fabric can do it, or it cannot.' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.mkt_product_fabrics AS b (subsidiary_id, series, can, note, updated_by, by_name) VALUES (v_sub.id, x.series, v_can, v_note, auth.uid(), public.mkt_actor())
    ON CONFLICT (subsidiary_id, series) DO UPDATE SET can = EXCLUDED.can, note = EXCLUDED.note, rev = b.rev + 1, updated_by = EXCLUDED.updated_by, by_name = EXCLUDED.by_name, updated_at = now()
     WHERE (b.can, b.note) IS DISTINCT FROM (EXCLUDED.can, EXCLUDED.note);
  END LOOP;
  RETURN public.mkt_product_fabric_book(v_sub.id);
END
$fn$;
COMMENT ON FUNCTION public.mkt_product_fabric(text, integer, jsonb) IS 'Marketing · Edit: what fabric series can do — only the series that changed ({ weave: { can: { repel: "yes" }, note: "" } }), on the count they were read at.';

-- ── Where it is read ──

SELECT pg_temp.swap_check('public.mkt_product_list(text, boolean)',
  $q$'warranty', public.mkt_product_warranties(v_sub.id),$q$,
  $q$'warranty', public.mkt_product_warranties(v_sub.id), 'fabrics', public.mkt_product_fabric_book(v_sub.id),$q$);
SELECT pg_temp.swap_check('public.mkt_product_rows(uuid, text, text[], boolean)',
  $q$'options', jsonb_build_object('sizes', x.o -> 'sizes',$q$,
  $q$'options', jsonb_build_object('pieces', CASE WHEN jsonb_typeof(x.o -> 'compartments') = 'array' THEN x.o -> 'compartments' END, 'sets', CASE WHEN x.kind = 'SOFA' THEN public.mkt_product_sets(x.code) END, 'cloths', public.mkt_product_cloths(x.o -> 'fabrics'), 'sizes', x.o -> 'sizes',$q$);
DO $$
BEGIN
  -- None: Marketing's own tables stand alone (the PGlite suites).
  IF to_regprocedure('public.lead_ai_catalogue(uuid, text)') IS NOT NULL THEN
    PERFORM pg_temp.swap_check('public.lead_ai_catalogue(uuid, text)', $q$md5(concat_ws('|', '3', v_today,$q$,
      $q$md5(concat_ws('|', '4', (SELECT sum(b.rev) FROM public.mkt_product_fabrics b WHERE b.subsidiary_id = v_sub), v_today,$q$);
    PERFORM pg_temp.swap_check('public.lead_ai_catalogue(uuid, text)', $q$'warranty', public.mkt_product_warranties(v_sub) - 'rev' - 'by'$q$,
      $q$'fabricFeatures', public.mkt_product_fabric_book(v_sub) -> 'of', 'warranty', public.mkt_product_warranties(v_sub) - 'rev' - 'by'$q$);
  END IF;
END
$$;

REVOKE ALL ON FUNCTION public.mkt_product_sets(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_product_sets(text) TO service_role;
REVOKE ALL ON FUNCTION public.mkt_product_cloths(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_product_cloths(jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.mkt_product_fabric_book(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_product_fabric(text, integer, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_product_fabric_book(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_product_fabric(text, integer, jsonb) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
