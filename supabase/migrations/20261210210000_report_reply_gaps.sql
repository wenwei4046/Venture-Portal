-- The report's Avg reply, counted as the CRM's Insight counts it (2026-12-10 — the owner, comparing the report's 2 h 18 m
-- with the CRM Insight's 3 h 31 m for IR: "B 改成和 CRM 一样"). It was each new lead's wait for our FIRST reply; it is now
-- every customer message → our next reply (an automatic message is not a reply), averaged over the replies made in the
-- period — old customers' too (insight-overview.ts avgReplyOf). report_read gains `replies`: those waits summed by day, branch key, platform
-- and who replied, so the report narrows them as it narrows leads and averages sum ÷ count.
--   CRM        crm_messages: in = the customer; out and not auto = our reply.
--   Lead View  lead_messages: in = the customer; out from CS, the AI or the Page = our reply (the welcome flow is not).
-- Everything else in report_read is as 20261210200000 left it.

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
    -- Every reply made from the period's first day on, summed by office day, branch key, platform and who replied (the
    -- report narrows and averages them: sum ÷ count). A reply's wait runs from the customer's first message after our
    -- reply before it (a reply that answers nothing new is not one). 'n' = replies, 'm' = their waits in minutes, summed.
    'replies', jsonb_build_object(
      'crm', coalesce((SELECT jsonb_agg(jsonb_build_object('day', s.day, 'brand', s.brand, 'p', s.p, 'by', s.by, 'n', s.n, 'm', s.m))
        FROM (SELECT (g.sent_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date AS day, g.brand, g.p, coalesce(hs.employee_name, '') AS by,
                     count(*) AS n, round(sum(extract(epoch FROM g.sent_at - g.wait) / 60)::numeric, 1) AS m
                FROM (SELECT o.sent_at, o.sent_by, k.brand, k.p,
                             (SELECT min(i.sent_at) FROM crm_messages i
                               WHERE i.contact_id = o.contact_id AND i.direction = 'in' AND i.sent_at <= o.sent_at
                                 AND (o.prev IS NULL OR i.sent_at > o.prev)) AS wait
                        FROM (SELECT m.contact_id, m.sent_at, m.sent_by,
                                     lag(m.sent_at) OVER (PARTITION BY m.contact_id ORDER BY m.sent_at, m.id) AS prev
                                FROM crm_messages m
                               WHERE m.direction = 'out' AND NOT coalesce(m.auto, false)
                                 AND m.contact_id IN (SELECT r.contact_id FROM crm_messages r
                                                       WHERE r.direction = 'out' AND NOT coalesce(r.auto, false) AND r.sent_at >= v_from)) o
                        -- The platform as the report's crmPlatform: Messenger, an ad or an Instant Form = Facebook; else WhatsApp.
                        JOIN LATERAL (SELECT public.crm_brand_of(c.account_id) AS brand,
                                             CASE WHEN c.channel = 'messenger' OR coalesce(c.ad_source_id, '') <> '' OR coalesce(c.lead_form ->> 'kind', '') <> ''
                                                  THEN 'fb' ELSE 'wa' END AS p
                                        FROM crm_contacts c WHERE c.id = o.contact_id) k ON true
                       WHERE o.sent_at >= v_from AND k.brand = ANY (v_brands)) g
                LEFT JOIN hr_staff_costs hs ON hs.id = g.sent_by
               WHERE g.wait IS NOT NULL
               GROUP BY 1, 2, 3, 4) s), '[]'::jsonb),
      'lv', coalesce((SELECT jsonb_agg(jsonb_build_object('day', s.day, 'outletId', s.outlet, 'p', s.p, 'by', s.by, 'n', s.n, 'm', s.m))
        FROM (SELECT (g.created_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date AS day, g.outlet, g.p, coalesce(g.by_name, '') AS by,
                     count(*) AS n, round(sum(extract(epoch FROM g.created_at - g.wait) / 60)::numeric, 1) AS m
                FROM (SELECT o.created_at, o.by_name, x.p, x.outlet,
                             (SELECT min(i.created_at) FROM lead_messages i
                               WHERE i.contact_id = o.contact_id AND i.direction = 'in' AND i.created_at <= o.created_at
                                 AND (o.prev IS NULL OR i.created_at > o.prev)) AS wait
                        FROM (SELECT m.contact_id, m.created_at, m.by_name,
                                     lag(m.created_at) OVER (PARTITION BY m.contact_id ORDER BY m.created_at, m.id) AS prev
                                FROM lead_messages m
                               WHERE m.direction = 'out' AND m.sender IN ('cs', 'ai', 'page')
                                 AND m.contact_id IN (SELECT r.contact_id FROM lead_messages r
                                                       WHERE r.direction = 'out' AND r.sender IN ('cs', 'ai', 'page') AND r.created_at >= v_from)) o
                        JOIN LATERAL (SELECT CASE WHEN c.channel = 'instagram' THEN 'ig' ELSE 'fb' END AS p,
                                             CASE WHEN c.outlet_by = 'cs' THEN c.outlet_id ELSE ao.outlet_id END AS outlet
                                        FROM lead_contacts c LEFT JOIN lead_ad_outlets ao ON ao.ad_id = c.ad_id
                                       WHERE c.id = o.contact_id AND NOT c.is_test) x ON true
                       WHERE o.created_at >= v_from AND (x.outlet = ANY (v_outlets) OR v_lv)) g
               WHERE g.wait IS NOT NULL
               GROUP BY 1, 2, 3, 4) s), '[]'::jsonb)),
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

REVOKE ALL ON FUNCTION public.report_read(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_read(date) TO authenticated, service_role;
