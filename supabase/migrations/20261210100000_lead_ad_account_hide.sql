-- Lead View › Insight › Overview › Ad accounts (2026-12-10 — the user: "删掉DC - Revenue Team ； Dream Crafter；IR@The Conts").
-- The system user (RevTeam CRM) is the CRM's too, so Meta keeps listing those accounts; Lead View hides them instead.
-- A hidden account stays in the table (its outlet and name kept, Show brings it back) but its spend counts nowhere and
-- is not kept again. `hidden_at` null = shown.
--
--   - lead_set_ad_account_hidden(account, hidden) — Lead View · Manage, as its outlet is (no page guard: Insight has
--     no write box, the cell decides — mig 20261117200100).
--   - lead_overview: spend leaves hidden accounts out; each account says `hidden`.
--   - lead_save_ad_spend: a hidden account's days are not kept.
-- Both made from PRODUCTION's bodies (pg_get_functiondef, 2026-12-10): lead_overview md5 9c96f369…, lead_save_ad_spend
-- md5 320a66c7… — one condition added in each, and the `hidden` key.

ALTER TABLE public.lead_ad_accounts ADD COLUMN IF NOT EXISTS hidden_at timestamptz;

CREATE OR REPLACE FUNCTION public.lead_set_ad_account_hidden(p_account text, p_hidden boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  PERFORM public.lead_need(ARRAY['leads.manage'], 'Hiding an ad account needs Lead View · Manage.');
  IF NOT EXISTS (SELECT 1 FROM public.lead_ad_accounts WHERE account_id = p_account) THEN
    RAISE EXCEPTION 'That ad account is not one Lead View can read.' USING ERRCODE = 'P0002';
  END IF;
  UPDATE public.lead_ad_accounts
     SET hidden_at = CASE WHEN p_hidden THEN now() END, updated_by_name = left(public.lead_actor_name(), 80), updated_at = now()
   WHERE account_id = p_account AND (hidden_at IS NOT NULL) IS DISTINCT FROM coalesce(p_hidden, false);
END
$function$;
REVOKE ALL ON FUNCTION public.lead_set_ad_account_hidden(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lead_set_ad_account_hidden(text, boolean) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.lead_overview(p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_scope uuid[];
BEGIN
  PERFORM public.lead_need(ARRAY['leads.view'], 'Lead View needs Lead View · View.');
  IF p_from IS NULL OR p_to IS NULL OR p_to < p_from OR p_to - p_from > 400 THEN
    RAISE EXCEPTION 'A range of days, 400 at most.' USING ERRCODE = '22023';
  END IF;
  v_scope := public.lead_my_outlets();
  RETURN jsonb_build_object(
    'inquiries', coalesce((
      SELECT jsonb_agg(jsonb_build_object('outletId', x.o, 'n', x.n))
        FROM (SELECT CASE WHEN c.outlet_by = 'cs' THEN c.outlet_id ELSE ao.outlet_id END o, count(*)::int n
                FROM public.lead_contacts c
                LEFT JOIN public.lead_ad_outlets ao ON ao.ad_id = c.ad_id
               WHERE NOT c.is_test
                 AND (c.created_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date BETWEEN p_from AND p_to
                 AND public.lead_outlet_ok(v_scope, c.outlet_by, c.outlet_id, c.ad_id)
               GROUP BY 1) x), '[]'::jsonb),
    'visits', coalesce((
      SELECT jsonb_agg(jsonb_build_object('outletId', x.outlet_id, 'source', x.source, 'n', x.n))
        FROM (SELECT v.outlet_id, v.source, count(*)::int n FROM public.lead_visits v
               WHERE v.deleted_at IS NULL AND v.visit_on BETWEEN p_from AND p_to
                 AND (v_scope IS NULL OR v.outlet_id = ANY (v_scope))
               GROUP BY 1, 2) x), '[]'::jsonb),
    'sales', coalesce((
      SELECT jsonb_agg(jsonb_build_object('outletId', x.outlet_id, 'source', x.source, 'orders', x.n, 'amount', x.amount))
        FROM (SELECT v.outlet_id, v.source, count(*)::int n, coalesce(sum(v.sales), 0) amount FROM public.lead_visits v
               WHERE v.deleted_at IS NULL AND v.status = 'close_sales' AND v.purchase_on BETWEEN p_from AND p_to
                 AND (v_scope IS NULL OR v.outlet_id = ANY (v_scope))
               GROUP BY 1, 2) x), '[]'::jsonb),
    'spend', coalesce((
      SELECT jsonb_agg(jsonb_build_object('outletId', x.outlet_id, 'funnel', x.funnel, 'branding', x.branding))
        FROM (SELECT a.outlet_id, sum(s.funnel) funnel, sum(s.branding) branding
                FROM public.lead_ad_spend s JOIN public.lead_ad_accounts a ON a.account_id = s.account_id
               WHERE s.day BETWEEN p_from AND p_to
                 AND a.hidden_at IS NULL
                 AND (v_scope IS NULL OR a.outlet_id = ANY (v_scope))
               GROUP BY 1) x), '[]'::jsonb),
    'accounts', CASE WHEN v_scope IS NULL THEN coalesce((
      SELECT jsonb_agg(jsonb_build_object('accountId', a.account_id, 'name', a.name, 'outletId', a.outlet_id,
                                          'hidden', a.hidden_at IS NOT NULL,
                                          'fetchedAt', (SELECT max(s.fetched_at) FROM public.lead_ad_spend s
                                                         WHERE s.account_id = a.account_id AND s.day BETWEEN p_from AND p_to),
                                          'days', (SELECT count(*)::int FROM public.lead_ad_spend s
                                                    WHERE s.account_id = a.account_id AND s.day BETWEEN p_from AND p_to))
                       ORDER BY a.name)
        FROM public.lead_ad_accounts a), '[]'::jsonb) ELSE '[]'::jsonb END);
END
$function$;

CREATE OR REPLACE FUNCTION public.lead_save_ad_spend(p_accounts jsonb, p_rows jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_who text;
BEGIN
  PERFORM public.lead_need(ARRAY['leads.manage'], 'Ad spend needs Lead View · Manage.');
  p_accounts := coalesce(p_accounts, '[]'::jsonb);
  p_rows := coalesce(p_rows, '[]'::jsonb);
  IF jsonb_typeof(p_accounts) <> 'array' OR jsonb_typeof(p_rows) <> 'array'
     OR jsonb_array_length(p_accounts) > 200 OR jsonb_array_length(p_rows) > 20000 THEN
    RAISE EXCEPTION 'Ad accounts and their days, please.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_accounts) e WHERE coalesce(e->>'accountId', '') !~ '^[0-9]{1,24}$')
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_rows) e
                 WHERE coalesce(e->>'accountId', '') !~ '^[0-9]{1,24}$' OR coalesce(e->>'day', '') !~ '^\d{4}-\d{2}-\d{2}$'
                    OR jsonb_typeof(e->'funnel') <> 'number' OR jsonb_typeof(e->'branding') <> 'number'
                    OR (e->>'funnel')::numeric < 0 OR (e->>'branding')::numeric < 0) THEN
    RAISE EXCEPTION 'Ad accounts and their days, please.' USING ERRCODE = '22023';
  END IF;
  v_who := left(public.lead_actor_name(), 80);
  INSERT INTO public.lead_ad_accounts (account_id, name, seen_at, updated_by_name)
  SELECT DISTINCT ON (e->>'accountId') e->>'accountId', left(coalesce(e->>'name', ''), 200), now(), v_who
    FROM jsonb_array_elements(p_accounts) e
  ON CONFLICT (account_id) DO UPDATE SET name = EXCLUDED.name, seen_at = now();
  INSERT INTO public.lead_ad_spend (account_id, day, funnel, branding, fetched_at)
  SELECT DISTINCT ON (e->>'accountId', e->>'day') e->>'accountId', (e->>'day')::date,
         round((e->>'funnel')::numeric, 2), round((e->>'branding')::numeric, 2), now()
    FROM jsonb_array_elements(p_rows) e
   WHERE EXISTS (SELECT 1 FROM public.lead_ad_accounts a WHERE a.account_id = e->>'accountId' AND a.hidden_at IS NULL)
  ON CONFLICT (account_id, day) DO UPDATE SET funnel = EXCLUDED.funnel, branding = EXCLUDED.branding, fetched_at = now();
END
$function$;
