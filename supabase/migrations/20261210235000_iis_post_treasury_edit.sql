-- ============================================================================
-- 20261210235000_iis_post_treasury_edit.sql
-- Month-end interest is Finance's to run (2026-12-10 — the user, on BI#30's 2,605.89 left in 4707 because only the
-- Principal could post the month: "为什么这个动作是principal做而不是finance？" → "2": only this button changes, every
-- approval stays as it was).
-- ============================================================================
--
-- iis_post asked Treasury · Approve. It now asks Treasury · Edit or Approve — the app's Month-end interest asks the
-- same (fund-out/iis-actions). Nothing else in the function changes; it posts only what the run hands it, one entry a
-- deal, and iis_postings keeps a month from posting twice.

CREATE OR REPLACE FUNCTION public.iis_post(p_rows jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  r      jsonb;
  v_je   uuid;
  v_out  jsonb := '[]'::jsonb;
  v_ref  text;
  v_mon  date;
BEGIN
  PERFORM public.tab_write_guard(ARRAY['/fund-out', '/fund-in'], ARRAY['treasury.edit', 'treasury.approve']);
  IF auth.uid() IS NOT NULL AND NOT coalesce(public.has_any_action(ARRAY['treasury.edit', 'treasury.approve']), false) THEN
    RAISE EXCEPTION 'iis_post: needs Treasury · Edit' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_rows) <> 'array' THEN RAISE EXCEPTION 'Nothing to post'; END IF;
  FOR r IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
    v_ref := coalesce(r ->> 'reference_type', 'iis_month');
    IF v_ref NOT IN ('iis_month', 'iis_catchup') THEN RAISE EXCEPTION 'Unknown reference type %', v_ref; END IF;
    IF r ->> 'kind' NOT IN ('loan', 'fund_source') THEN RAISE EXCEPTION 'Unknown deal kind'; END IF;
    v_mon := ((r ->> 'month') || '-01')::date;
    v_je := NULL;
    IF jsonb_array_length(coalesce(r -> 'lines', '[]'::jsonb)) > 0 THEN
      v_je := post_journal_entry((r ->> 'date')::date, left(coalesce(r ->> 'description', 'Interest in suspense'), 240), v_ref,
                                 (r ->> 'id')::uuid, coalesce(auth.uid(), nullif(r ->> 'created_by', '')::uuid), r -> 'lines');
    END IF;
    IF coalesce((r ->> 'accrual')::numeric, 0) <> 0 THEN
      INSERT INTO iis_postings (deal_kind, deal_id, month, kind, amount, journal_entry_id, created_by)
      VALUES (r ->> 'kind', (r ->> 'id')::uuid, v_mon, 'accrual', round((r ->> 'accrual')::numeric, 2), v_je, coalesce(auth.uid(), nullif(r ->> 'created_by', '')::uuid));
    END IF;
    IF coalesce((r ->> 'recognition')::numeric, 0) <> 0 THEN
      INSERT INTO iis_postings (deal_kind, deal_id, month, kind, amount, journal_entry_id, created_by)
      VALUES (r ->> 'kind', (r ->> 'id')::uuid, coalesce(((r ->> 'recognition_month') || '-01')::date, v_mon), 'recognition',
              round((r ->> 'recognition')::numeric, 2), v_je, coalesce(auth.uid(), nullif(r ->> 'created_by', '')::uuid));
    END IF;
    v_out := v_out || jsonb_build_object('id', r ->> 'id', 'journal_entry_id', v_je);
  END LOOP;
  RETURN v_out;
END
$fn$;

CREATE OR REPLACE FUNCTION pg_temp.tab_guard(p_sig text, p_pages text, p_wants text[])
RETURNS void
LANGUAGE plpgsql AS $g$
DECLARE
  v_line text := format('PERFORM public.tab_write_guard(%s, ARRAY[%s]);', p_pages,
    array_to_string(ARRAY(SELECT quote_literal(w) FROM unnest(p_wants) w), ', '));
BEGIN
  IF position(v_line IN (SELECT prosrc FROM pg_proc WHERE oid = p_sig::regprocedure)) = 0 THEN
    RAISE EXCEPTION '% does not ask its page: % is not in its body', p_sig, v_line;
  END IF;
END
$g$;

SELECT pg_temp.tab_guard('public.iis_post(jsonb)', $$ARRAY['/fund-out', '/fund-in']$$, ARRAY['treasury.edit', 'treasury.approve']);

REVOKE ALL ON FUNCTION public.iis_post(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.iis_post(jsonb) TO authenticated, service_role;
