-- report_sheet_save: rows with no phone are no longer refused as "the same row twice" (2026-12-11).
-- Two walk-ins on one day, both written "N/A" (or "Na", "n/a") with no phone, had the same key — outlet, day, phone,
-- name, order no. — so the second was refused and the showroom's visits read short of its sheet. A row with no phone is
-- now told apart by its place among that day's rows of the same key: the first is the row kept before, the second the
-- next, and so on. A row with a phone keeps the refusal. Rewritten from PRODUCTION's body (md5 9280db58…, the same as
-- 20261210200000's), two statements changed; grants carry over (CREATE OR REPLACE).

CREATE OR REPLACE FUNCTION public.report_sheet_save(p_secret text, p_branch text, p_rows jsonb, p_error text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_cron boolean := p_secret IS NOT NULL;
  v_b report_branches;
  v_who text;
  v_r jsonb;
  p jsonb;
  v_line int;
  v_why text;
  v_outlet uuid;
  v_phone text;
  v_status text;
  v_key text;
  v_max int;
  v_txt text;
  v_num numeric;
  v_seen text[] := '{}';
  v_k text;
  v_n int;
  v_old lead_visits;
  v_id uuid;
  v_contact uuid;
  v_added int := 0;
  v_updated int := 0;
  v_same int := 0;
  v_failed jsonb := '[]'::jsonb;
  v_contacts jsonb;
BEGIN
  IF v_cron THEN
    IF NOT public.push_outbox_ok(p_secret) THEN
      RAISE EXCEPTION 'Not this caller.' USING ERRCODE = '42501';
    END IF;
    v_who := 'Google Sheet sync';
  ELSE
    IF auth.uid() IS NULL THEN
      RAISE EXCEPTION 'Sign in, please.' USING ERRCODE = '42501';
    END IF;
    PERFORM public.lead_need(ARRAY['leads.edit'], 'Syncing a sales sheet needs Lead View · Edit (Showroom visits).');
    PERFORM public.tab_write_guard(ARRAY['/leads/list'], ARRAY['leads.edit']);
    v_who := left(public.lead_actor_name(), 80);
  END IF;
  SELECT * INTO v_b FROM report_branches WHERE id = p_branch AND portal = 'Google Sheet' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No Google Sheet branch %.', p_branch USING ERRCODE = 'P0002';
  END IF;

  -- The sheet could not be read: say why on the branch, keep every row as it was.
  IF p_error IS NOT NULL THEN
    UPDATE report_branches SET sheet_tried_at = now(), sheet_sync_error = left(p_error, 300) WHERE id = p_branch;
    RETURN jsonb_build_object('added', 0, 'updated', 0, 'unchanged', 0, 'failed', '[]'::jsonb);
  END IF;
  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' OR jsonb_array_length(p_rows) > 20000 THEN
    RAISE EXCEPTION 'The sheet''s rows, please (20,000 at most).' USING ERRCODE = '22023';
  END IF;

  -- Each phone's Lead View customer, once (not a search per row).
  SELECT coalesce(jsonb_object_agg(x.phone, x.id), '{}'::jsonb) INTO v_contacts
    FROM (SELECT DISTINCT ON (c.phone) c.phone, c.id FROM lead_contacts c
           WHERE NOT c.is_test AND length(coalesce(c.phone, '')) >= 9
           ORDER BY c.phone, c.last_at DESC NULLS LAST) x;

  FOR v_r IN SELECT * FROM jsonb_array_elements(p_rows) LOOP
    v_line := coalesce((v_r ->> 'line')::int, 0);
    p := v_r -> 'p';
    v_why := NULL;
    IF p IS NULL OR jsonb_typeof(p) <> 'object' THEN
      v_why := 'Not a row';
    END IF;
    v_outlet := CASE WHEN coalesce(p ->> 'outletId', '') ~ '^[0-9a-f-]{36}$' THEN (p ->> 'outletId')::uuid END;
    IF v_why IS NULL AND (v_outlet IS NULL OR NOT v_outlet = ANY (v_b.outlet_ids)) THEN
      v_why := 'Not one of this branch''s outlets';
    ELSIF v_why IS NULL AND NOT v_cron AND NOT public.lead_outlet_mine(v_outlet) THEN
      v_why := 'That outlet is not one of yours';
    END IF;
    IF v_why IS NULL AND coalesce(p ->> 'visitOn', '') !~ '^\d{4}-\d{2}-\d{2}$' THEN v_why := 'No date'; END IF;
    v_phone := public.lead_phone_digits(p ->> 'phone');
    IF v_why IS NULL AND length(v_phone) > 20 THEN v_why := 'A phone of 20 digits at most'; END IF;
    IF v_why IS NULL AND btrim(coalesce(p ->> 'name', '')) = '' AND v_phone = '' THEN v_why := 'No name or phone'; END IF;
    IF v_why IS NULL AND coalesce(p ->> 'source', '') NOT IN ('facebook', 'xhs', 'google', 'referral', 'organic', 'whatsapp') THEN
      v_why := 'Unknown source';
    END IF;
    v_status := coalesce(p ->> 'status', 'follow_up');
    IF v_why IS NULL AND v_status NOT IN ('follow_up', 'close_sales', 'not_buying') THEN v_why := 'Unknown status'; END IF;
    IF v_why IS NULL AND v_status = 'close_sales' AND coalesce(p ->> 'purchaseOn', '') !~ '^\d{4}-\d{2}-\d{2}$' THEN
      v_why := 'Closed sale without a purchase day';
    END IF;
    IF v_why IS NULL THEN
      FOR v_key, v_max IN SELECT * FROM (VALUES ('name', 120), ('salesPerson', 80), ('brand', 80), ('products', 500), ('remarks', 500),
                                                 ('orderNo', 40), ('items', 500), ('purchaseReason', 500), ('purchaseRemarks', 500)) k(a, b) LOOP
        v_txt := btrim(coalesce(p ->> v_key, ''));
        IF length(v_txt) > v_max THEN v_why := v_key || ' is too long (' || v_max || ' characters at most)'; EXIT; END IF;
      END LOOP;
    END IF;
    IF v_why IS NULL THEN
      FOREACH v_key IN ARRAY ARRAY['priceOffered', 'sales'] LOOP
        IF coalesce(p ->> v_key, '') <> '' THEN
          IF (p ->> v_key) !~ '^\d{1,10}(\.\d+)?$' THEN v_why := 'An amount in ringgit, please'; EXIT; END IF;
        END IF;
      END LOOP;
    END IF;
    IF v_why IS NULL AND v_status = 'close_sales' AND coalesce(nullif(p ->> 'sales', '')::numeric, 0) <= 0 THEN
      v_why := 'Closed sale without an amount';
    END IF;
    IF v_why IS NULL THEN
      v_k := v_outlet::text || '|' || (p ->> 'visitOn') || '|' || v_phone || '|'
          || regexp_replace(lower(coalesce(p ->> 'name', '')), '[^a-z0-9]', '', 'g') || '|'
          || regexp_replace(lower(coalesce(p ->> 'orderNo', '')), '[^a-z0-9]', '', 'g');
      -- A row with no phone is told apart by its place among that day's rows of the same name (2026-12-11: two walk-ins
      -- both written "N/A", no phone, were one row and the second refused): the n-th such row is the n-th kept.
      IF v_phone = '' THEN
        SELECT count(*) INTO v_n FROM unnest(v_seen) x WHERE x = v_k OR x LIKE v_k || '#%';
        IF v_n > 0 THEN v_k := v_k || '#' || v_n; END IF;
      ELSIF v_k = ANY (v_seen) THEN
        v_why := 'The same row is in the sheet twice';
      END IF;
    END IF;
    IF v_why IS NOT NULL THEN
      v_failed := v_failed || jsonb_build_object('line', v_line, 'why', v_why);
      CONTINUE;
    END IF;
    v_seen := v_seen || v_k;

    SELECT * INTO v_old FROM lead_visits v
     WHERE v.outlet_id = v_outlet AND v.visit_on = (p ->> 'visitOn')::date AND v.deleted_at IS NULL
       AND coalesce(v.phone, '') = v_phone
       AND regexp_replace(lower(coalesce(v.name, '')), '[^a-z0-9]', '', 'g') = regexp_replace(lower(coalesce(p ->> 'name', '')), '[^a-z0-9]', '', 'g')
       AND regexp_replace(lower(coalesce(v.order_no, '')), '[^a-z0-9]', '', 'g') = regexp_replace(lower(coalesce(p ->> 'orderNo', '')), '[^a-z0-9]', '', 'g')
     ORDER BY v.created_at, v.id OFFSET (CASE WHEN v_phone = '' AND v_k LIKE '%#%' THEN split_part(v_k, '#', 2)::int ELSE 0 END)
     LIMIT 1 FOR UPDATE;
    v_id := CASE WHEN FOUND THEN v_old.id END;

    -- The Lead View customer with that phone, the latest to write (none for a walk-in) — as lead_save_visit.
    v_contact := CASE WHEN length(v_phone) >= 9 THEN (v_contacts ->> v_phone)::uuid END;

    -- Unchanged since the last read: nothing to write.
    IF v_id IS NOT NULL
       AND v_old.name IS NOT DISTINCT FROM btrim(coalesce(p ->> 'name', ''))
       AND v_old.sales_person IS NOT DISTINCT FROM btrim(coalesce(p ->> 'salesPerson', ''))
       AND v_old.brand IS NOT DISTINCT FROM btrim(coalesce(p ->> 'brand', ''))
       AND v_old.source IS NOT DISTINCT FROM (p ->> 'source')
       AND v_old.products IS NOT DISTINCT FROM btrim(coalesce(p ->> 'products', ''))
       AND v_old.remarks IS NOT DISTINCT FROM btrim(coalesce(p ->> 'remarks', ''))
       AND v_old.price_offered IS NOT DISTINCT FROM round(nullif(p ->> 'priceOffered', '')::numeric, 2)
       AND v_old.status IS NOT DISTINCT FROM v_status
       AND v_old.purchase_on IS NOT DISTINCT FROM (CASE WHEN v_status = 'close_sales' THEN (p ->> 'purchaseOn')::date END)
       AND v_old.order_no IS NOT DISTINCT FROM btrim(coalesce(p ->> 'orderNo', ''))
       AND v_old.items IS NOT DISTINCT FROM btrim(coalesce(p ->> 'items', ''))
       AND v_old.sales IS NOT DISTINCT FROM (CASE WHEN v_status = 'close_sales' THEN round(nullif(p ->> 'sales', '')::numeric, 2) END)
       AND v_old.repeat_purchase IS NOT DISTINCT FROM coalesce((p ->> 'repeat')::boolean, false)
       AND v_old.purchase_reason IS NOT DISTINCT FROM btrim(coalesce(p ->> 'purchaseReason', ''))
       AND v_old.purchase_remarks IS NOT DISTINCT FROM btrim(coalesce(p ->> 'purchaseRemarks', ''))
       AND v_old.contact_id IS NOT DISTINCT FROM v_contact THEN
      v_same := v_same + 1;
      CONTINUE;
    END IF;

    IF v_id IS NULL THEN
      INSERT INTO lead_visits (outlet_id, visit_on, created_by_name, updated_by_name)
      VALUES (v_outlet, (p ->> 'visitOn')::date, v_who, v_who) RETURNING id INTO v_id;
      v_added := v_added + 1;
    ELSE
      v_updated := v_updated + 1;
    END IF;
    UPDATE lead_visits SET
      outlet_id = v_outlet, visit_on = (p ->> 'visitOn')::date, name = btrim(coalesce(p ->> 'name', '')), phone = v_phone,
      sales_person = btrim(coalesce(p ->> 'salesPerson', '')), brand = btrim(coalesce(p ->> 'brand', '')), source = p ->> 'source',
      products = btrim(coalesce(p ->> 'products', '')), remarks = btrim(coalesce(p ->> 'remarks', '')),
      price_offered = round(nullif(p ->> 'priceOffered', '')::numeric, 2), status = v_status,
      purchase_on = CASE WHEN v_status = 'close_sales' THEN (p ->> 'purchaseOn')::date END,
      order_no = btrim(coalesce(p ->> 'orderNo', '')), items = btrim(coalesce(p ->> 'items', '')),
      sales = CASE WHEN v_status = 'close_sales' THEN round(nullif(p ->> 'sales', '')::numeric, 2) END,
      repeat_purchase = coalesce((p ->> 'repeat')::boolean, false),
      purchase_reason = btrim(coalesce(p ->> 'purchaseReason', '')), purchase_remarks = btrim(coalesce(p ->> 'purchaseRemarks', '')),
      contact_id = v_contact, updated_by_name = v_who, updated_at = now()
     WHERE id = v_id;
  END LOOP;

  UPDATE report_branches SET sheet_synced_at = now(), sheet_tried_at = now(), sheet_sync_error = '',
         sheet_rows = jsonb_array_length(p_rows) WHERE id = p_branch;
  RETURN jsonb_build_object('added', v_added, 'updated', v_updated, 'unchanged', v_same, 'failed', v_failed);
END
$fn$;
