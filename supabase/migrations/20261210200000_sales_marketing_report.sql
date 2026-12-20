-- The Sales & Marketing Report (2026-12-10 — the owner's Claude Design handoff "分行销售绩效报告系统",
-- `.design/sales-marketing-report/`: "帮我串接好所有的portal … 跟 prototype 的东西是长得一模一样的"; the showrooms'
-- Google Sheets read straight from their links, every 15 minutes — "B 开放链接", "要，加自动同步").
--
-- A standalone page at /report (its own sign-in, same accounts) that reads what the portal already keeps:
--   IR / DC        the CRM (crm_contacts by brand: The Conts = IR, DC = Dream Crafter), its first reply, the
--                  customer's answer, appointments, won amount
--   Lead View      lead_contacts (chats, first reply, phone, appointment, came, closed) and the outlet each belongs to
--   Showrooms      lead_visits — Lead View's "Showroom visits", the outlets' sheet in the sheet's own columns; the
--                  sheet sync (report_sheet_save, below) writes the sheet's rows there, so Lead View and the report
--                  read one record
--   Ad spend       lead_ad_spend — every Meta account's spend per day (IR@The Conts and DC's included)
--   New branches   erp_staff's branches no report branch claims yet
--
-- report_branches is the report's own: which branch reads which CRM brand / Lead View outlets / ad accounts, its
-- colour and its sheet link (Branch settings). Closed to every client role; read and written through the functions
-- below only.

CREATE TABLE IF NOT EXISTS public.report_branches (
  id          text PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9_-]{1,24}$'),
  name        text NOT NULL CHECK (btrim(name) <> '' AND length(name) <= 60),
  kind        text NOT NULL DEFAULT '' CHECK (length(kind) <= 80),
  type        text NOT NULL CHECK (type IN ('Showroom', 'Revenue Team', 'Lead generation')),
  color       text NOT NULL CHECK (color ~ '^#[0-9a-fA-F]{6}$'),
  portal      text NOT NULL CHECK (portal IN ('IR CRM', 'DC CRM', 'Google Sheet', 'Lead View')),
  -- The CRM brand an IR / DC branch reads (crm_brand_of: 'conts' | 'dc').
  crm_brand   text CHECK (crm_brand IN ('conts', 'dc')),
  -- The Lead View outlets a showroom's visits and chats come from.
  outlet_ids  uuid[] NOT NULL DEFAULT '{}',
  -- Lead generation: the report branches it books visits for.
  hands_to    text[] NOT NULL DEFAULT '{}',
  ad_accounts text[] NOT NULL DEFAULT '{}',
  brands      text[] NOT NULL DEFAULT '{}',
  erp_branch  text NOT NULL DEFAULT '',
  sheet_url   text NOT NULL DEFAULT '' CHECK (sheet_url = '' OR sheet_url ~ '^https://docs\.google\.com/spreadsheets/d/[A-Za-z0-9_-]+'),
  -- The sheet's last read (every 15 minutes, or Sync now): when, how many rows it gave, and why it last failed.
  sheet_synced_at  timestamptz,
  sheet_rows       int,
  sheet_tried_at   timestamptz,
  sheet_sync_error text NOT NULL DEFAULT '' CHECK (length(sheet_sync_error) <= 300),
  is_new      boolean NOT NULL DEFAULT false,
  added_on    date,
  sort_order  int NOT NULL DEFAULT 0,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.report_branches ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.report_branches FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.report_branches TO service_role;
SELECT public.audit_register('report_branches', 'Report branches', 'Member services', '{revenue}', p_labels => '{name,type}');

-- The five branches the design names, on the outlets and accounts production holds today (by name, so a copy of the
-- database without them simply starts with fewer). Changed afterwards in Branch settings. The showrooms' sheet links are
-- not written here: a link opens the customers' names and phones to whoever holds it, so it lives only in the database
-- (set on production when this was applied, 2026-12-10; Branch settings › Change link).
INSERT INTO public.report_branches (id, name, kind, type, color, portal, crm_brand, outlet_ids, hands_to, ad_accounts, brands, erp_branch, sheet_url, sort_order) VALUES
  ('IR', 'Revenue Team (IR)', 'Revenue Team · IR', 'Revenue Team', '#2f6b3f', 'IR CRM', 'conts', '{}', '{}',
   ARRAY(SELECT account_id FROM public.lead_ad_accounts WHERE name = 'IR@The Conts'), '{}', 'HQ · Revenue Team', '', 10),
  ('DC', 'Dream Crafter (DC)', 'Dream Crafter · DC', 'Revenue Team', '#8bb04a', 'DC CRM', 'dc', '{}', '{}',
   ARRAY(SELECT account_id FROM public.lead_ad_accounts WHERE name IN ('DC - Revenue Team', 'Dream Crafter')), '{}', 'HQ · Dream Crafter', '', 20),
  ('CKJ', 'Carress Kelana Jaya', 'Showroom · Carress', 'Showroom', '#ffc23d', 'Google Sheet', NULL,
   ARRAY(SELECT id FROM public.lead_outlets WHERE name IN ('Carress Kelana Jaya', '2990s Kelana Jaya') AND deleted_at IS NULL), '{}',
   ARRAY(SELECT account_id FROM public.lead_ad_accounts WHERE name IN ('Carres Flagship@KJ - Account I', 'Carres Flagship@KJ - Account II', '2990''s Mini@Kelana Jaya')),
   ARRAY['Carress', '2990''s Mini', 'The Couch Factory', 'Akemi Sleep Studio'], 'Kelana Jaya',
   '', 30),
  ('PJ', '2990s PJ', 'Showroom · 2990s', 'Showroom', '#e07a3f', 'Google Sheet', NULL,
   ARRAY(SELECT id FROM public.lead_outlets WHERE name = '2990s Petaling Jaya' AND deleted_at IS NULL), '{}',
   ARRAY(SELECT account_id FROM public.lead_ad_accounts WHERE name IN ('2990''s@PJ - Account I', '2990''s@PJ - Account II')),
   ARRAY['2990''s'], 'Petaling Jaya',
   '', 40),
  ('LV', 'Lead View', 'Lead generation · books showroom visits', 'Lead generation', '#7a5230', 'Lead View', NULL, '{}',
   ARRAY['CKJ', 'PJ'], '{}', '{}', 'HQ · Customer service', '', 50)
ON CONFLICT (id) DO NOTHING;

-- ── Who reads what ──────────────────────────────────────────────────────────
-- Every branch: the CRM's View at All (the Principal, the Revenue Director), or Marketing · View (Marketing — every
-- branch, no Sales team: the app hides that screen). Otherwise a branch manager: the showrooms whose Lead View outlets
-- are ticked for them, and the IR / DC branch of a CRM brand they lead (head of department, senior team leader, team
-- leader). Nobody else.
CREATE OR REPLACE FUNCTION public.report_scope()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  -- The CRM's View at All as a cell too: the shared Principal login has no CRM record, so crm_sees_all() alone leaves it out.
  v_all boolean := coalesce(public.crm_sees_all(), false) OR coalesce(public.current_actions() ->> 'crm.view', '') = 'all';
  v_mkt boolean := coalesce(public.has_any_action(ARRAY['marketing.view']), false);
  v_outlets uuid[];
  v_brands text[];
  v_ids text[];
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN jsonb_build_object('all', false, 'marketing', false, 'branches', '[]'::jsonb);
  END IF;
  IF v_all OR v_mkt THEN
    RETURN jsonb_build_object('all', v_all, 'marketing', NOT v_all AND v_mkt,
      'branches', coalesce((SELECT jsonb_agg(id ORDER BY sort_order) FROM report_branches), '[]'::jsonb));
  END IF;
  IF coalesce(public.has_any_action(ARRAY['leads.view']), false) THEN
    v_outlets := public.lead_my_outlets();  -- NULL = every outlet: not a branch manager's narrowing
  END IF;
  IF public.crm_my_role() IN ('hod', 'stl', 'tl') THEN
    v_brands := public.crm_my_brands();
  END IF;
  v_ids := ARRAY(SELECT b.id FROM report_branches b
                  WHERE (b.type = 'Showroom' AND v_outlets IS NOT NULL AND b.outlet_ids && v_outlets)
                     OR (b.crm_brand IS NOT NULL AND b.crm_brand = ANY (coalesce(v_brands, '{}')))
                  ORDER BY b.sort_order);
  RETURN jsonb_build_object('all', false, 'marketing', false, 'branches', to_jsonb(v_ids));
END
$fn$;

-- ── The report's data, for the days from p_from on, narrowed to the caller's branches ──
CREATE OR REPLACE FUNCTION public.report_read(p_from date)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_scope jsonb := public.report_scope();
  v_ids text[] := ARRAY(SELECT jsonb_array_elements_text(v_scope -> 'branches'));
  v_from timestamptz;
  v_brands text[];
  v_outlets uuid[];
  v_accounts text[];
  v_lv boolean;
BEGIN
  IF auth.uid() IS NULL OR cardinality(v_ids) = 0 THEN
    RAISE EXCEPTION 'The report needs a branch to read.' USING ERRCODE = '42501';
  END IF;
  IF p_from IS NULL OR p_from < (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date - 400 THEN
    RAISE EXCEPTION 'A start day within 400 days, please.' USING ERRCODE = '22023';
  END IF;
  v_from := (p_from::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur');
  v_brands := ARRAY(SELECT crm_brand FROM report_branches WHERE id = ANY (v_ids) AND crm_brand IS NOT NULL);
  -- A lead-generation branch reads the chats of the showrooms it books for; a showroom its own outlets.
  v_lv := EXISTS (SELECT 1 FROM report_branches WHERE id = ANY (v_ids) AND type = 'Lead generation');
  v_outlets := ARRAY(SELECT DISTINCT unnest(outlet_ids) FROM report_branches
                      WHERE id = ANY (v_ids) OR (v_lv AND id IN (SELECT unnest(hands_to) FROM report_branches WHERE id = ANY (v_ids))));
  v_accounts := ARRAY(SELECT DISTINCT unnest(ad_accounts) FROM report_branches
                       WHERE id = ANY (v_ids) OR (v_lv AND id IN (SELECT unnest(hands_to) FROM report_branches WHERE id = ANY (v_ids))));

  RETURN jsonb_build_object(
    -- The header's "name · title" (the prototype's top row): the person's job title, as People shows it.
    'myTitle', (SELECT t.name FROM hr_staff_costs s JOIN titles t ON t.id = s.title_id WHERE s.user_id = auth.uid() ORDER BY (s.status = 'active') DESC NULLS LAST LIMIT 1),
    'scope', v_scope,
    'branches', coalesce((SELECT jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'kind', b.kind, 'type', b.type,
        'color', b.color, 'portal', b.portal, 'crmBrand', b.crm_brand, 'outletIds', b.outlet_ids, 'handsTo', b.hands_to,
        'adAccounts', b.ad_accounts, 'brands', b.brands, 'erpBranch', b.erp_branch, 'sheetUrl', b.sheet_url,
        'syncedAt', b.sheet_synced_at, 'sheetRows', b.sheet_rows, 'triedAt', b.sheet_tried_at, 'syncError', b.sheet_sync_error,
        'isNew', b.is_new, 'addedOn', b.added_on) ORDER BY b.sort_order, b.name)
      FROM report_branches b WHERE b.id = ANY (v_ids)), '[]'::jsonb),
    'outlets', coalesce((SELECT jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name)) FROM lead_outlets o WHERE o.deleted_at IS NULL), '[]'::jsonb),
    'lvBrands', coalesce((SELECT jsonb_agg(jsonb_build_object('id', lb.id, 'name', lb.name)) FROM lead_brands lb), '[]'::jsonb),
    'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('id', a.account_id, 'name', a.name) ORDER BY a.name) FROM lead_ad_accounts a), '[]'::jsonb),
    'spend', coalesce((SELECT jsonb_agg(jsonb_build_object('a', s.account_id, 'day', s.day, 'amt', coalesce(s.funnel, 0) + coalesce(s.branding, 0)))
      FROM lead_ad_spend s WHERE s.account_id = ANY (v_accounts) AND s.day >= p_from
        AND coalesce(s.funnel, 0) + coalesce(s.branding, 0) > 0), '[]'::jsonb),
    -- IR / DC: the CRM's customers. First reply = the first message we sent that was not automatic; the customer
    -- replied = a message in after it.
    'crm', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', c.id, 'brand', public.crm_brand_of(c.account_id), 'channel', c.channel, 'ad', coalesce(c.ad_source_id, ''),
        'form', coalesce(c.lead_form ->> 'kind', ''), 'name', c.name, 'phone', c.phone, 'status', c.status,
        'amount', c.won_amount, 'agent', coalesce(st.employee_name, ''), 'createdAt', c.created_at,
        'repAt', fr.sent_at, 'repBy', coalesce(fs.employee_name, ''), 'crAt', cr.sent_at,
        'wonAt', (SELECT max(e.at) FROM crm_events e WHERE e.contact_id = c.id AND e.kind = 'won'),
        'apAt', ap.start_at, 'apState', ap.state))
      FROM crm_contacts c
      LEFT JOIN hr_staff_costs st ON st.id = c.assigned_to
      LEFT JOIN LATERAL (SELECT m.sent_at, m.sent_by FROM crm_messages m
                          WHERE m.contact_id = c.id AND m.direction = 'out' AND NOT coalesce(m.auto, false)
                          ORDER BY m.sent_at LIMIT 1) fr ON true
      LEFT JOIN hr_staff_costs fs ON fs.id = fr.sent_by
      LEFT JOIN LATERAL (SELECT m.sent_at FROM crm_messages m
                          WHERE m.contact_id = c.id AND m.direction = 'in' AND fr.sent_at IS NOT NULL AND m.sent_at > fr.sent_at
                          ORDER BY m.sent_at LIMIT 1) cr ON true
      LEFT JOIN LATERAL (SELECT a.start_at, a.state FROM crm_appointments a
                          WHERE a.contact_id = c.id AND a.state <> 'cancelled'
                          ORDER BY (a.state = 'attended') DESC, a.start_at DESC LIMIT 1) ap ON true
      WHERE c.created_at >= v_from AND public.crm_brand_of(c.account_id) = ANY (v_brands)), '[]'::jsonb),
    -- Lead View's chats: those of the outlets read (a lead-generation branch: every chat, its outlet saying which
    -- showroom it was booked for). First reply = the first message out from CS, the AI or the Page itself (Business Suite —
    -- most replies are sent there); the welcome flow is automatic and never counts.
    'lv', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'id', x.id, 'channel', x.channel, 'brandId', x.brand_id, 'ad', coalesce(x.ad_id, x.source_ad, ''), 'name', x.name, 'phone', x.phone,
        'phoneState', x.phone_state, 'createdAt', x.created_at, 'outletId', x.outlet,
        'agent', coalesce(nullif(x.assigned_name, ''), fr.by_name, ''), 'repAt', fr.created_at, 'repBy', coalesce(fr.by_name, ''),
        'crAt', cr.created_at, 'appt', x.appt, 'apptAt', x.appt_at, 'shown', x.shown, 'cameAt', x.came_at,
        'closedAt', x.closed_at, 'sale', x.sale_value, 'lostAt', x.lost_at))
      FROM (SELECT c.*, CASE WHEN c.outlet_by = 'cs' THEN c.outlet_id ELSE ao.outlet_id END AS outlet
              FROM lead_contacts c LEFT JOIN lead_ad_outlets ao ON ao.ad_id = c.ad_id
             WHERE NOT c.is_test AND c.created_at >= v_from) x
      LEFT JOIN LATERAL (SELECT m.created_at, m.by_name FROM lead_messages m
                          WHERE m.contact_id = x.id AND m.direction = 'out' AND m.sender IN ('cs', 'ai', 'page')
                          ORDER BY m.id LIMIT 1) fr ON true
      LEFT JOIN LATERAL (SELECT m.created_at FROM lead_messages m
                          WHERE m.contact_id = x.id AND m.direction = 'in' AND fr.created_at IS NOT NULL AND m.created_at > fr.created_at
                          ORDER BY m.id LIMIT 1) cr ON true
      WHERE x.outlet = ANY (v_outlets) OR v_lv), '[]'::jsonb),
    -- The showrooms' sheet rows.
    'visits', coalesce((SELECT jsonb_agg(public.lead_visit_json(v))
      FROM lead_visits v WHERE v.deleted_at IS NULL AND v.outlet_id = ANY (v_outlets)
        AND (v.visit_on >= p_from OR v.purchase_on >= p_from)), '[]'::jsonb),
    -- Branches the ERP's staff feed names that no report branch takes yet (Branch settings' pending card).
    'pending', CASE WHEN (v_scope ->> 'all')::boolean THEN coalesce((SELECT jsonb_agg(jsonb_build_object('erp', p.branch,
        'staff', p.staff, 'detected', p.first_seen) ORDER BY p.first_seen)
      FROM (SELECT s.branch, jsonb_agg(s.name ORDER BY s.name) AS staff, min(s.snapshot_at) AS first_seen
              FROM erp_staff s
             WHERE s.active AND btrim(coalesce(s.branch, '')) <> ''
               AND NOT EXISTS (SELECT 1 FROM report_branches b WHERE lower(b.erp_branch) = lower(s.branch))
             GROUP BY s.branch) p), '[]'::jsonb) ELSE '[]'::jsonb END,
    'earliest', least(
      (SELECT min(day) FROM lead_ad_spend WHERE account_id = ANY (v_accounts)),
      (SELECT (min(created_at) AT TIME ZONE 'Asia/Kuala_Lumpur')::date FROM crm_contacts WHERE public.crm_brand_of(account_id) = ANY (v_brands)),
      (SELECT min(visit_on) FROM lead_visits WHERE deleted_at IS NULL AND outlet_id = ANY (v_outlets)),
      (SELECT (min(created_at) AT TIME ZONE 'Asia/Kuala_Lumpur')::date FROM lead_contacts WHERE NOT is_test AND (v_lv OR outlet_id = ANY (v_outlets))))
  );
END
$fn$;

-- ── Branch settings: a branch kept (the setup drawer, a sheet link changed) ─
-- Only who reads every branch through the CRM and may manage it (the Principal, the Revenue Director).
CREATE OR REPLACE FUNCTION public.report_save_branch(p jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_id text := btrim(coalesce(p ->> 'id', ''));
  v_old report_branches;
  v_type text;
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce((public.report_scope() ->> 'all')::boolean, false)
     OR NOT (coalesce(public.crm_manages(), false) OR coalesce(public.current_actions() ->> 'crm.manage', '') = 'all') THEN
    RAISE EXCEPTION 'Branch settings need the CRM''s View at All and Manage.' USING ERRCODE = '42501';
  END IF;
  IF p IS NULL OR jsonb_typeof(p) <> 'object' OR v_id !~ '^[A-Za-z0-9_-]{1,24}$' THEN
    RAISE EXCEPTION 'A branch, please.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_old FROM report_branches WHERE id = v_id FOR UPDATE;
  IF NOT FOUND THEN
    v_type := coalesce(p ->> 'type', '');
    INSERT INTO report_branches (id, name, kind, type, color, portal, erp_branch, ad_accounts, outlet_ids, is_new, added_on, sort_order)
    VALUES (v_id, btrim(coalesce(p ->> 'name', '')),
            CASE v_type WHEN 'Showroom' THEN 'Showroom' WHEN 'Revenue Team' THEN 'Revenue Team' ELSE 'Lead generation' END,
            v_type, coalesce(p ->> 'color', ''), coalesce(p ->> 'portal', ''), btrim(coalesce(p ->> 'erpBranch', '')),
            ARRAY(SELECT jsonb_array_elements_text(coalesce(p -> 'adAccounts', '[]'::jsonb))),
            ARRAY(SELECT jsonb_array_elements_text(coalesce(p -> 'outletIds', '[]'::jsonb))::uuid),
            true, (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date,
            coalesce((SELECT max(sort_order) FROM report_branches), 0) + 10);
  ELSE
    UPDATE report_branches SET
      sheet_url = CASE WHEN p ? 'sheetUrl' THEN btrim(p ->> 'sheetUrl') ELSE sheet_url END,
      ad_accounts = CASE WHEN p ? 'adAccounts' THEN ARRAY(SELECT jsonb_array_elements_text(p -> 'adAccounts')) ELSE ad_accounts END,
      updated_at = now()
    WHERE id = v_id;
  END IF;
  RETURN (SELECT to_jsonb(b) FROM report_branches b WHERE b.id = v_id);
END
$fn$;

REVOKE ALL ON FUNCTION public.report_scope() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.report_read(date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.report_save_branch(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_scope() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.report_read(date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.report_save_branch(jsonb) TO authenticated, service_role;

-- ── A showroom's Google Sheet, read into Lead View's showroom visits ────────
-- (2026-12-10 — the owner: the sheets read straight from their links ("B 开放链接"), and "要，加自动同步".) The server
-- downloads each sheet shared "Anyone with the link" as CSV and reads its rows (src/lib/report/gsheet.ts, sales-sheet.ts);
-- report_sheet_save keeps them, in ONE call per sheet (a sheet holds ~3,000 rows; a row unchanged since the last read is
-- not touched). Two callers:
--   · Sync now / Save & sync — a signed-in person: Lead View · Edit and the outlets they may write, as lead_save_visit;
--   · every 15 minutes — Vercel Cron's /api/report-sync, with no session: it proves itself with the push outbox's
--     secret (push_outbox_ok — only the server holds it; its sha256 is push_config's one row). No service role, so the
--     anon key calls these two, and they refuse anybody without the secret or a session that may.
-- A row is the same row (updated, never added twice) when its outlet, day, phone, name and order no. match — the app's
-- rowKey. The checks are lead_save_visit's own; a row that fails one is reported by its sheet line, never kept.

CREATE OR REPLACE FUNCTION public.report_sheet_due(p_secret text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
BEGIN
  IF NOT public.push_outbox_ok(p_secret) THEN
    RAISE EXCEPTION 'Not this caller.' USING ERRCODE = '42501';
  END IF;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id', b.id, 'sheetUrl', b.sheet_url,
      'outlets', coalesce((SELECT jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name)) FROM lead_outlets o
                            WHERE o.id = ANY (b.outlet_ids) AND o.deleted_at IS NULL), '[]'::jsonb)) ORDER BY b.sort_order)
    FROM report_branches b WHERE b.portal = 'Google Sheet' AND b.sheet_url <> ''), '[]'::jsonb);
END
$fn$;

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
      IF v_k = ANY (v_seen) THEN v_why := 'The same row is in the sheet twice'; END IF;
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
     ORDER BY v.created_at LIMIT 1 FOR UPDATE;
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

REVOKE ALL ON FUNCTION public.report_sheet_due(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.report_sheet_save(text, text, jsonb, text) FROM PUBLIC;
-- anon: the 15-minute sync has no session (it proves itself with the secret); authenticated: Sync now.
GRANT EXECUTE ON FUNCTION public.report_sheet_due(text) TO anon, service_role;
GRANT EXECUTE ON FUNCTION public.report_sheet_save(text, text, jsonb, text) TO anon, authenticated, service_role;
