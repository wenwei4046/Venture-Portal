-- The showrooms' own link for the visit log (2026-12-30 — the owner: "我想要做一个guest link, 主要是让在店的业务（他们没有venture app的account)
-- 记录到店的客户（无论他有没有购买）… 这些数据会接入到marketing view的performance overview 的 visit & visite rate里 … 也需要更多分析product
-- inquiry"; then "做手机版和电脑板"; one link for all at first, a link a showroom since "每间店一条链接 … 不能换店").
--
--   showroom_log_link       a showroom's own link (/v/<code>), open while the showroom logs by it: nothing of another showroom.
--   showroom_log_staff      who serves at a showroom. No PIN (the owner, 2026-12-30: "这个link 默认可以进来，不需要密码"): whoever
--                           has the link picks a name and sees that name's customers, so the link itself is what is kept private.
--   showroom_log_sessions   who a browser is, 90 days, kept as the SHA-256 of its token.
--   showroom_log_products   what a showroom sells that Marketing › Product does not have, typed by its managers (showroom_log_goods: what it has).
--   showroom_log_shops      a showroom that logs: its name, brand and form's parts, the outlets its visits are kept under, and branch — the
--                           showroom of Performance (report_branches) they are counted in, chosen by hand ("要可以有一个功能是选择连接到
--                           performance里面的哪个分店或品牌"). That showroom's outlet_ids carry it, so every report counts by what it did.
--   showroom_log_shops.log  'sheet' (as until now) or 'link', from link_from on (Carres Kelana Jaya: 1 January 2027, the owner: "carres
--                           业绩从1/1 号起帮我抓link 的"): the showroom's sheet then writes no visit and no sale of a day from that one on
--                           (report_sheet_save) — kept from both, it would count twice. The days before stay the sheet's, late rows too. Its ad spend and inquiries are
--                           still read from the sheet, by the server.
--   showroom_log_fields     the form, a showroom's own ("因为2990卖的东西是不同的，catagory 也不同，所以要分别设定"): its fields in their order, what each is
--                           called, whether it must be answered, and what may be chosen. The fields the reports read are built in: renamed, and most
--                           taken off, never turned into something else. The others are Marketing's own, their answers in lead_visits.extra by key.
--   lead_visits             + staff_id, whose customer it is; + source_detail, 'instagram' where they said so: its source stays
--                           'facebook', as the sheets' reader keeps it, so that every report counts Meta as before.
--   showroom_log_page / _sign_in / _home / _ads / _save   the public page's, granted to anon BY NAME, each asking the
--                           link's code; all but the first two a sign-in's token as well. A salesperson reads and changes the
--                           visits of their own name at their own showroom, nobody else's.
--   showroom_log_admin / _customers / _link_new / _shop_add / _shop_name / _shop_connect / _shop_drop / _shop_set / _sections_save / _staff_drop / _product_drop / _staff_save / _product_save / _field_save / _fields_order / _field_drop   Marketing · Manage's.
BEGIN;

CREATE OR REPLACE FUNCTION pg_temp.swap_check(p_sig regprocedure, p_old text, p_new text)
RETURNS void LANGUAGE plpgsql AS $fn$
DECLARE
  v_src text := (SELECT prosrc FROM pg_proc WHERE oid = p_sig);
  v_n   integer;
BEGIN
  IF strpos(v_src, p_new) > 0 THEN RETURN; END IF;
  v_n := (length(v_src) - length(replace(v_src, p_old, ''))) / length(p_old);
  IF v_n <> 1 THEN
    RAISE EXCEPTION '%: its statement is there % times, not once — production changed since this migration was written', p_sig, v_n;
  END IF;
  EXECUTE replace(pg_get_functiondef(p_sig), p_old, p_new);
END
$fn$;

-- ── 1. What is kept ─────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.showroom_log_shops (
  id text PRIMARY KEY,
  name text NOT NULL CHECK (btrim(name) <> '' AND length(name) <= 60),
  -- Lead View's brand it stands under in the set-up.
  brand uuid REFERENCES public.lead_brands(id),
  -- Where Performance counts its visits; none: nowhere.
  branch text REFERENCES public.report_branches(id) ON DELETE SET NULL,
  outlet_ids uuid[] NOT NULL DEFAULT '{}',
  brands text[] NOT NULL DEFAULT '{}',
  log text NOT NULL DEFAULT 'sheet' CHECK (log IN ('sheet', 'link')),
  -- The first day that is the link's, its Google Sheet's the days before; none: it has no sheet.
  link_from date,
  -- Of Marketing › Product, by their key: what this showroom does not offer.
  goods_off text[] NOT NULL DEFAULT '{}',
  -- The parts of its form, in order, named by its managers. 'sold' is asked of a sale alone.
  sections jsonb NOT NULL CHECK (jsonb_typeof(sections) = 'array') DEFAULT '[{"v":"visit","label":"Visit"},{"v":"customer","label":"Customer"},{"v":"looking","label":"Looking for"},{"v":"result","label":"Result"},{"v":"sold","label":"When they buy"}]',
  sort_order integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.showroom_log_shops (id, name, brand, branch, outlet_ids, brands, sort_order, log, link_from)
SELECT b.id, b.name, (SELECT o.brand_id FROM public.lead_outlets o WHERE o.id = ANY (b.outlet_ids) ORDER BY lower(o.name) = lower(b.name) DESC, array_position(b.outlet_ids, o.id) LIMIT 1),
    b.id, b.outlet_ids, b.brands, b.sort_order,
    -- Carres Kelana Jaya goes over by itself; its link opens that day.
    CASE WHEN b.id = 'CKJ' THEN 'link' ELSE 'sheet' END, CASE WHEN b.id = 'CKJ' THEN greatest('2027-01-01'::date, (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date) END
  FROM public.report_branches b WHERE b.type = 'Showroom' ON CONFLICT (id) DO NOTHING;
CREATE TABLE IF NOT EXISTS public.showroom_log_link (
  branch text PRIMARY KEY REFERENCES public.showroom_log_shops(id),
  code text NOT NULL UNIQUE,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.showroom_log_staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch text NOT NULL REFERENCES public.showroom_log_shops(id),
  name text NOT NULL CHECK (btrim(name) <> '' AND length(name) <= 80),
  active boolean NOT NULL DEFAULT true,
  -- Deleted, but their visits still say whose they are.
  gone boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS showroom_log_staff_name ON public.showroom_log_staff (branch, lower(name)) WHERE NOT gone;
CREATE TABLE IF NOT EXISTS public.showroom_log_sessions (
  token_hash text PRIMARY KEY,
  staff_id uuid NOT NULL REFERENCES public.showroom_log_staff(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS showroom_log_sessions_staff ON public.showroom_log_sessions (staff_id);
CREATE TABLE IF NOT EXISTS public.showroom_log_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch text NOT NULL REFERENCES public.showroom_log_shops(id),
  name text NOT NULL CHECK (btrim(name) <> '' AND length(name) <= 80 AND name !~ ','),
  category text NOT NULL DEFAULT '' CHECK (length(category) <= 80),
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS showroom_log_products_name ON public.showroom_log_products (branch, lower(name));
-- section: one of its shop's sections. gone: deleted, and brought back whole when it is wanted again; its answers stay.
-- options: [{"v": what is kept, "label": what is read, "as": the source the reports count one of their own with, "off": hidden}]
CREATE TABLE IF NOT EXISTS public.showroom_log_fields (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch text NOT NULL REFERENCES public.showroom_log_shops(id),
  key text NOT NULL,
  built boolean NOT NULL DEFAULT false,
  label text NOT NULL CHECK (btrim(label) <> '' AND length(label) <= 60),
  kind text NOT NULL CHECK (kind IN ('text', 'long', 'number', 'date', 'one', 'many')),
  section text NOT NULL,
  options jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(options) = 'array'),
  must boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  gone boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  UNIQUE (branch, key)
);

-- RLS on and no policy: read and written through the functions below alone.
ALTER TABLE public.showroom_log_shops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.showroom_log_link ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.showroom_log_staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.showroom_log_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.showroom_log_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.showroom_log_fields ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.showroom_log_shops, public.showroom_log_link, public.showroom_log_staff, public.showroom_log_sessions, public.showroom_log_products, public.showroom_log_fields FROM PUBLIC, anon, authenticated;
SELECT public.audit_register('showroom_log_shops', 'Showroom visit link: showrooms', 'Marketing', '{marketing}', 'all', p_labels => '{name}', p_ignore => '{updated_at}');
SELECT public.audit_register('showroom_log_link', 'Showroom visit link', 'Marketing', '{marketing}', 'all', p_omit => '{code}');
SELECT public.audit_register('showroom_log_staff', 'Showroom visit link: salespeople', 'Marketing', '{marketing}', 'all', p_ignore => '{updated_at}');
SELECT public.audit_register('showroom_log_sessions', 'Showroom visit link: sign-ins', 'Marketing', '{}', 'none',
  p_reason => 'Who is signed in on the link just now: a row a sign-in, gone when it ends. What they log is kept with the visits.');
SELECT public.audit_register('showroom_log_products', 'Showroom visit link: products', 'Marketing', '{marketing}', 'all');
SELECT public.audit_register('showroom_log_fields', 'Showroom visit link: form', 'Marketing', '{marketing}', 'all', p_ignore => '{sort_order}');

ALTER TABLE public.lead_visits
  ADD COLUMN IF NOT EXISTS staff_id uuid REFERENCES public.showroom_log_staff(id),
  ADD COLUMN IF NOT EXISTS source_detail text NOT NULL DEFAULT '' CHECK (length(source_detail) <= 80),
  ADD COLUMN IF NOT EXISTS add_ons text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS extra jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(extra) = 'object');
CREATE INDEX IF NOT EXISTS lead_visits_staff ON public.lead_visits (staff_id, visit_on) WHERE staff_id IS NOT NULL AND deleted_at IS NULL;

-- Letters and digits nobody misreads (no 0 / 1 / I / O), from the database's strong random.
CREATE OR REPLACE FUNCTION public.showroom_log_code()
RETURNS text LANGUAGE sql VOLATILE SET search_path = public AS $$
  SELECT 'v-' || string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + get_byte(b, i) % 32, 1), '')
    FROM (SELECT extensions.gen_random_bytes(10) b) x, generate_series(0, 9) i
$$;
REVOKE ALL ON FUNCTION public.showroom_log_code() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.showroom_log_code() TO service_role;
INSERT INTO public.showroom_log_link (branch, code) SELECT id, public.showroom_log_code() FROM public.showroom_log_shops ON CONFLICT (branch) DO NOTHING;

-- The salespeople and products of the two sheets' own drop-down lists (read 2026-12-30). "Other" is somebody not on the list: the form asks their name (the owner, 2026-12-30). At Kelana Jaya the owner named three (2026-12-30); the sheet's others are there, taken off.
INSERT INTO public.showroom_log_staff (branch, name, active)
SELECT x.b, n, x.b <> 'CKJ' OR n IN ('Mayson', 'Dexon', 'Hugo', 'Other') FROM (VALUES
  ('CKJ', ARRAY['Mayson', 'Carmen', 'Hugo', 'Dexon', 'Edwin', 'Juno', 'Other']),
  ('PJ', ARRAY['Bernard', 'Scarlett', 'Ltrey', 'Kah Wai', 'Frankie', 'Peng Chuen', 'Kris', 'Adrian', 'Elvis', 'James', 'Gibson', 'Chi Hong', 'Other'])) x(b, l), unnest(x.l) n
 WHERE EXISTS (SELECT 1 FROM public.showroom_log_shops r WHERE r.id = x.b)
ON CONFLICT DO NOTHING;
-- What a showroom sells of Marketing › Product (the owner, 2026-12-30: "Product 抓 venture marketing 的 product", "只抓 ON 的"): 2990's
-- showrooms 2990's, Carres's Carres's, as they stand there now. Akemi and The Couch Factory are not there: theirs are typed, into
-- showroom_log_products. On as mkt_product_rows has it (change the two together). name: what a visit keeps, in the words the sheets
-- wrote, so that the reports count old and new as one; label: as Marketing names it; off: hidden in this showroom.
CREATE OR REPLACE FUNCTION public.showroom_log_goods(p_branch text)
RETURNS TABLE (key text, name text, label text, category text, off boolean) LANGUAGE sql STABLE SET search_path = public AS $$
  WITH b AS (
    SELECT s.goods_off, CASE WHEN l.name ~* '^2990' THEN '2990' WHEN l.name ~* '^carres' THEN 'CAR' END AS code
      FROM showroom_log_shops s JOIN lead_brands l ON l.id = s.brand WHERE s.id = p_branch
  ), m AS (
    SELECT e.erp_id::text AS key, coalesce(nullif(btrim(e.name), ''), e.model_code) AS said, e.category AS kind, b.code, b.goods_off
      FROM b JOIN erp_product_models e ON b.code = '2990' AND e.erp_company_id = 2 AND e.category IS DISTINCT FROM 'SERVICE' AND e.removed_at IS NULL AND e.active
     WHERE EXISTS (SELECT 1 FROM erp_retail_prices r WHERE r.company_id = 2 AND r.model_erp_id = e.erp_id::text AND r.on_sale)
    UNION ALL
    SELECT p.model_key, p.name, p.kind, b.code, b.goods_off
      FROM b JOIN mkt_subsidiaries c ON c.code = b.code JOIN mkt_product_stories p ON p.subsidiary_id = c.id AND p.typed AND p.on_sale AND p.deleted_at IS NULL
  ), n AS (
    SELECT m.*, regexp_replace(btrim(translate(m.said, ',[]', '   ')), '\s+', ' ', 'g') AS plain FROM m
  ), w AS (
    -- "ARRUS-FIRM" is the sheets' "Arrus F", "KABBIN" their "Kabbin".
    SELECT n.*, CASE WHEN n.code = '2990' AND n.kind IN ('SOFA', 'MATTRESS', 'BEDFRAME') AND n.plain = upper(n.plain) AND n.plain ~ '[A-Z]{3}'
        THEN regexp_replace(regexp_replace(initcap(n.plain), '-Firm$', ' F'), '-Soft$', ' S') ELSE n.plain END AS word FROM n
  )
  SELECT DISTINCT ON (x.name) x.key, x.name, x.label, x.category, x.off FROM (
    SELECT w.key, w.plain AS label, w.key = ANY (w.goods_off) AS off,
      CASE w.kind WHEN 'SOFA' THEN 'Sofa' WHEN 'MATTRESS' THEN 'Mattress' WHEN 'BEDFRAME' THEN 'Bed frame' WHEN 'DINING' THEN 'Dining' WHEN 'ACCESSORY' THEN 'Accessory' WHEN 'FABRIC_ACCESSORY' THEN 'Accessory' ELSE '' END AS category,
      left(CASE WHEN w.code = '2990' AND w.kind = 'MATTRESS' AND w.word ~ '^[A-Z][a-z]+cool$' THEN '[Happi Sleep] Mattress - ' || regexp_replace(w.word, 'cool$', 'Cool')
        WHEN w.code = '2990' AND w.kind IN ('SOFA', 'MATTRESS', 'BEDFRAME', 'DINING') THEN '[2990''s] ' || initcap(w.kind) || ' - ' || w.word
        WHEN w.kind IN ('SOFA', 'MATTRESS', 'BEDFRAME', 'DINING') THEN '[' || initcap(w.kind) || '] ' || w.word
        ELSE '[Accessory] ' || w.word END, 80) AS name
      FROM w WHERE w.plain <> '') x
   ORDER BY x.name, x.off, x.key
$$;
REVOKE ALL ON FUNCTION public.showroom_log_goods(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.showroom_log_goods(text) TO service_role;

-- The form as the owner listed it (2026-12-30), for a showroom that has none: from there each showroom's is its managers' to change.
CREATE OR REPLACE FUNCTION public.showroom_log_fields_seed(p_branch text)
RETURNS void LANGUAGE sql VOLATILE SET search_path = public AS $$
  INSERT INTO showroom_log_fields (branch, key, built, label, kind, section, must, sort_order, options)
  SELECT b.id, f.key, true, f.label, f.kind, f.section, f.must, f.i, CASE f.key
      WHEN 'brand' THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('v', x.n, 'label', CASE x.n WHEN 'Carress' THEN 'Carres' ELSE x.n END) ORDER BY x.i), '[]'::jsonb)
        -- Kelana Jaya's without 2990's Mini, as the owner listed them.
        FROM unnest(CASE WHEN b.id = 'CKJ' THEN ARRAY['Carress', 'The Couch Factory', 'Akemi Sleep Studio'] ELSE b.brands END) WITH ORDINALITY x(n, i))
      ELSE f.options::jsonb END
    FROM showroom_log_shops b, (VALUES
      (1, 'staff', 'Salesperson', 'one', 'visit', true, '[]'),
      (2, 'visitOn', 'Date', 'date', 'visit', true, '[]'),
      (3, 'name', 'Name', 'text', 'customer', false, '[]'),
      (4, 'phone', 'Phone', 'text', 'customer', false, '[]'),
      (5, 'repeat', 'New or repeat', 'one', 'customer', true, '[{"v":"new","label":"New customer"},{"v":"repeat","label":"Repeat customer"}]'),
      (6, 'source', 'Source', 'one', 'customer', true, '[{"v":"facebook","label":"Facebook"},{"v":"instagram","label":"Instagram"},{"v":"xhs","label":"XHS 小红书"},{"v":"google","label":"Google"},{"v":"organic","label":"Organic"},{"v":"whatsapp","label":"WhatsApp"},{"v":"referral","label":"Referral"}]'),
      (7, 'brand', 'Brand', 'one', 'looking', true, '[]'),
      (8, 'products', 'Products', 'many', 'looking', true, '[{"v":"Sofa","label":"Sofa"},{"v":"Mattress","label":"Mattress"},{"v":"Bed frame","label":"Bed frame"},{"v":"Dining","label":"Dining"},{"v":"Accessory","label":"Accessory"}]'),
      (9, 'status', 'Status', 'one', 'result', true, '[{"v":"follow_up","label":"Follow Up"},{"v":"close_sales","label":"Close Sales"},{"v":"not_buying","label":"Failed"}]'),
      (10, 'purchaseOn', 'Purchase Date', 'date', 'sold', true, '[]'),
      (11, 'orderNo', 'Order No.', 'text', 'sold', true, '[]'),
      (12, 'items', 'Item Purchase', 'many', 'sold', true, '[]'),
      (13, 'addOns', 'Item Add On', 'text', 'sold', false, '[]'),
      (14, 'sales', 'Purchase Amount (RM)', 'number', 'sold', true, '[]'),
      (15, 'remarks', 'Remarks', 'long', 'result', false, '[]')) f(i, key, label, kind, section, must, options)
   WHERE b.id = p_branch AND NOT EXISTS (SELECT 1 FROM showroom_log_fields x WHERE x.branch = p_branch)
$$;
REVOKE ALL ON FUNCTION public.showroom_log_fields_seed(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.showroom_log_fields_seed(text) TO service_role;
SELECT public.showroom_log_fields_seed(id) FROM public.showroom_log_shops;

-- ── 2. A showroom that logs by the link takes no visit from its sheet ───────

SELECT pg_temp.swap_check('public.report_sheet_save(text,text,jsonb,text)'::regprocedure,
  $q$  v_contacts jsonb;$q$,
  $q$  v_contacts jsonb;
  v_link date;$q$);
SELECT pg_temp.swap_check('public.report_sheet_save(text,text,jsonb,text)'::regprocedure,
  $q$  -- Each phone's Lead View customer, once (not a search per row).$q$,
  $q$  -- Its salespeople log by the showroom link from this day on (20261231090000): from both, a visit would count twice.
  SELECT x.link_from INTO v_link FROM showroom_log_shops x WHERE x.id = v_b.id AND x.log = 'link';

  -- Each phone's Lead View customer, once (not a search per row).$q$);
SELECT pg_temp.swap_check('public.report_sheet_save(text,text,jsonb,text)'::regprocedure,
  $q$    v_seen := v_seen || v_k;
$q$,
  $q$    v_seen := v_seen || v_k;
    -- The link's: a visit or a sale of its days, and a customer of the days before whom a salesperson has changed there since.
    IF v_link IS NOT NULL AND ((p ->> 'visitOn')::date >= v_link OR (v_status = 'close_sales' AND (p ->> 'purchaseOn')::date >= v_link)
       OR (SELECT count(*) FILTER (WHERE v.staff_id IS NOT NULL) > 0 AND count(*) >= (SELECT count(*) FROM unnest(v_seen) x WHERE left(x, length(v_k) - position('|' IN reverse(v_k)) + 1) = left(v_k, length(v_k) - position('|' IN reverse(v_k)) + 1))
             FROM lead_visits v WHERE v.outlet_id = ANY (v_b.outlet_ids) AND v.visit_on = (p ->> 'visitOn')::date AND v.deleted_at IS NULL AND coalesce(v.phone, '') = v_phone
              AND regexp_replace(lower(coalesce(v.name, '')), '[^a-z0-9]', '', 'g') = regexp_replace(lower(coalesce(p ->> 'name', '')), '[^a-z0-9]', '', 'g'))) THEN
      v_same := v_same + 1;
      CONTINUE;
    END IF;
$q$);

-- ── 3. The public page ──────────────────────────────────────────────────────

-- Whose link it is; null: nobody's, or its showroom is on its sheet, today still.
CREATE OR REPLACE FUNCTION public.showroom_log_open(p_code text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT b.id FROM showroom_log_link l JOIN showroom_log_shops b ON b.id = l.branch AND b.log = 'link' WHERE l.code = p_code
   AND coalesce(b.link_from <= (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date, true)
$$;
REVOKE ALL ON FUNCTION public.showroom_log_open(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.showroom_log_open(text) TO service_role;

-- Whose token it is: somebody still on the list of the link's own showroom.
CREATE OR REPLACE FUNCTION public.showroom_log_me(p_code text, p_token text)
RETURNS public.showroom_log_staff LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE r showroom_log_staff; v_branch text := showroom_log_open(p_code);
BEGIN
  IF v_branch IS NULL THEN
    RAISE EXCEPTION 'This link is closed.' USING ERRCODE = '42501';
  END IF;
  SELECT s.* INTO r FROM showroom_log_sessions x
    JOIN showroom_log_staff s ON s.id = x.staff_id AND s.active AND s.branch = v_branch
   WHERE x.token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex') AND x.expires_at > now();
  IF r.id IS NULL THEN
    RAISE EXCEPTION 'Please choose your name again.' USING ERRCODE = '28000';
  END IF;
  RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.showroom_log_me(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.showroom_log_me(text, text) TO service_role;

-- What /v/<code> opens with: its showroom, and who serves there.
CREATE OR REPLACE FUNCTION public.showroom_log_page(p_code text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((
    SELECT jsonb_build_object('on', true, 'shop', jsonb_build_object('id', b.id, 'name', b.name, 'house', (SELECT x.name FROM lead_brands x WHERE x.id = b.brand), 'staff', coalesce((
             SELECT jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name) ORDER BY lower(s.name) = 'other', s.name)
               FROM showroom_log_staff s WHERE s.branch = b.id AND s.active), '[]'::jsonb)))
      FROM showroom_log_shops b WHERE b.id = showroom_log_open(p_code)), jsonb_strip_nulls(jsonb_build_object('on', false,
    -- Not open yet: from which day.
    'from', (SELECT b.link_from FROM showroom_log_link l JOIN showroom_log_shops b ON b.id = l.branch AND b.log = 'link' WHERE l.code = p_code))))
$$;

-- Who it is: a name of the link's own showroom, picked and not proved.
CREATE OR REPLACE FUNCTION public.showroom_log_sign_in(p_code text, p_staff uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_branch text := showroom_log_open(p_code); v_id uuid; v_token text;
BEGIN
  IF v_branch IS NULL THEN RETURN jsonb_build_object('ok', false, 'reason', 'This link is closed.'); END IF;
  SELECT id INTO v_id FROM showroom_log_staff WHERE id = p_staff AND active AND branch = v_branch;
  IF v_id IS NULL THEN RETURN jsonb_build_object('ok', false, 'reason', 'That name is not on the list any more. Ask Marketing.'); END IF;
  DELETE FROM showroom_log_sessions WHERE expires_at < now();
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  INSERT INTO showroom_log_sessions VALUES (encode(extensions.digest(v_token, 'sha256'), 'hex'), v_id, now() + interval '90 days');
  RETURN jsonb_build_object('ok', true, 'token', v_token);
END $$;

-- A visit as the salesperson's page shows it.
CREATE OR REPLACE FUNCTION public.showroom_log_visit_json(v public.lead_visits)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT jsonb_build_object('id', v.id, 'visitOn', v.visit_on, 'name', v.name, 'phone', v.phone, 'brand', v.brand,
    'source', coalesce(nullif(v.source_detail, ''), v.source), 'repeat', v.repeat_purchase,
    'products', v.products, 'remarks', v.remarks, 'priceOffered', v.price_offered, 'status', v.status,
    'purchaseOn', v.purchase_on, 'orderNo', v.order_no, 'items', v.items, 'addOns', v.add_ons, 'sales', v.sales, 'by', v.sales_person, 'extra', v.extra)
$$;
REVOKE ALL ON FUNCTION public.showroom_log_visit_json(public.lead_visits) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.showroom_log_visit_json(public.lead_visits) TO service_role;

-- Theirs: logged by them here, or in the sheet under their name.
CREATE OR REPLACE FUNCTION public.showroom_log_mine(v public.lead_visits, s public.showroom_log_staff, p_rooms uuid[])
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT v.deleted_at IS NULL AND v.outlet_id = ANY (p_rooms) AND (v.staff_id = s.id OR (v.staff_id IS NULL AND lower(btrim(v.sales_person)) = lower(btrim(s.name))))
$$;
REVOKE ALL ON FUNCTION public.showroom_log_mine(public.lead_visits, public.showroom_log_staff, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.showroom_log_mine(public.lead_visits, public.showroom_log_staff, uuid[]) TO service_role;

-- What was bought: theirs today and this month, and their showroom's as one figure — no other salesperson's, no other showroom's (the owner,
-- 2026-12-30: "他们最多能看到个人sales, 跟店的sales"), each brand apart ("需要分开不同brand 的销售额"). With the month's orders and visits, theirs and the showroom's, for
-- "order counts, aov, conversion rate": as Performance › Overview, orders by the day bought ÷ visits by the day they came. `days` and
-- `came` are the same a day, the 90 days their customers go back to, for the calendar ("销售会因此改变").
CREATE OR REPLACE FUNCTION public.showroom_log_sales(s public.showroom_log_staff, p_rooms uuid[], p_today date)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = public AS $$
  WITH sold AS (
    SELECT btrim(v.brand) brand, coalesce(sum(v.sales) FILTER (WHERE v.purchase_on = p_today AND showroom_log_mine(v, s, p_rooms)), 0) today,
           coalesce(sum(v.sales) FILTER (WHERE showroom_log_mine(v, s, p_rooms)), 0) mine, coalesce(sum(v.sales), 0) shop,
           count(*) FILTER (WHERE showroom_log_mine(v, s, p_rooms)) mine_n, count(*) shop_n
      FROM lead_visits v
     WHERE v.deleted_at IS NULL AND v.outlet_id = ANY (p_rooms) AND v.status = 'close_sales' AND v.purchase_on BETWEEN date_trunc('month', p_today)::date AND p_today
     GROUP BY 1), came AS (
    SELECT count(*) FILTER (WHERE showroom_log_mine(v, s, p_rooms)) mine, count(*) shop FROM lead_visits v
     WHERE v.deleted_at IS NULL AND v.outlet_id = ANY (p_rooms) AND v.visit_on BETWEEN date_trunc('month', p_today)::date AND p_today)
  SELECT jsonb_build_object('today', coalesce(sum(today), 0), 'mine', coalesce(sum(mine), 0), 'shop', coalesce(sum(shop), 0),
    'orders', jsonb_build_object('mine', coalesce(sum(mine_n), 0), 'shop', coalesce(sum(shop_n), 0)),
    'visits', (SELECT jsonb_build_object('mine', mine, 'shop', shop) FROM came),
    'brands', coalesce(jsonb_agg(jsonb_build_object('brand', brand, 'today', today, 'mine', mine, 'shop', shop) ORDER BY brand), '[]'::jsonb),
    'days', (SELECT coalesce(jsonb_agg(to_jsonb(d) ORDER BY d."on", d.brand), '[]'::jsonb) FROM (
      SELECT v.purchase_on "on", btrim(v.brand) brand, coalesce(sum(v.sales) FILTER (WHERE showroom_log_mine(v, s, p_rooms)), 0) mine, coalesce(sum(v.sales), 0) shop,
             count(*) FILTER (WHERE showroom_log_mine(v, s, p_rooms)) "mineOrders", count(*) "shopOrders"
        FROM lead_visits v WHERE v.deleted_at IS NULL AND v.outlet_id = ANY (p_rooms) AND v.status = 'close_sales' AND v.purchase_on BETWEEN p_today - 90 AND p_today GROUP BY 1, 2) d),
    'came', (SELECT coalesce(jsonb_agg(to_jsonb(d) ORDER BY d."on"), '[]'::jsonb) FROM (
      SELECT v.visit_on "on", count(*) FILTER (WHERE showroom_log_mine(v, s, p_rooms)) mine, count(*) shop
        FROM lead_visits v WHERE v.deleted_at IS NULL AND v.outlet_id = ANY (p_rooms) AND v.visit_on BETWEEN p_today - 90 AND p_today GROUP BY 1) d)) FROM sold
$$;
REVOKE ALL ON FUNCTION public.showroom_log_sales(public.showroom_log_staff, uuid[], date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.showroom_log_sales(public.showroom_log_staff, uuid[], date) TO service_role;

-- Everybody's of the link's showroom, each by name: "All" among the names (the owner, 2026-12-30: "加All, 能看到全部人的绩效", "分别绩效"). A
-- day at a time, 90 back, counted as each one's own page counts it: orders by the day bought, visits by the day they came. No customer.
CREATE OR REPLACE FUNCTION public.showroom_log_team(p_code text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_branch text := showroom_log_open(p_code); b showroom_log_shops; v_today date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
BEGIN
  IF v_branch IS NULL THEN RAISE EXCEPTION 'This link is closed.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO b FROM showroom_log_shops WHERE id = v_branch;
  RETURN jsonb_build_object('today', v_today,
    'people', coalesce((SELECT jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name) ORDER BY x.name) FROM showroom_log_staff x WHERE x.branch = b.id AND x.active), '[]'::jsonb),
    'days', coalesce((SELECT jsonb_agg(to_jsonb(d) ORDER BY d."on", d.name) FROM (
      WITH v AS (
        SELECT x.visit_on, x.purchase_on, x.status, x.sales, s.id, coalesce(s.name, nullif(btrim(x.sales_person), ''), 'No name') name
          FROM lead_visits x LEFT JOIN LATERAL (SELECT p.id, p.name FROM showroom_log_staff p WHERE p.branch = b.id AND showroom_log_mine(x, p, b.outlet_ids) ORDER BY p.active DESC, p.gone LIMIT 1) s ON true
         WHERE x.deleted_at IS NULL AND x.outlet_id = ANY (b.outlet_ids) AND (x.visit_on >= v_today - 90 OR x.purchase_on >= v_today - 90))
      SELECT t."on", t.id, t.name, sum(t.sales) sales, sum(t.orders) orders, sum(t.visits) visits FROM (
        SELECT purchase_on "on", id, name, coalesce(sales, 0) sales, 1 orders, 0 visits FROM v WHERE status = 'close_sales' AND purchase_on BETWEEN v_today - 90 AND v_today
        UNION ALL SELECT visit_on, id, name, 0, 0, 1 FROM v WHERE visit_on BETWEEN v_today - 90 AND v_today) t GROUP BY 1, 2, 3) d), '[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.showroom_log_team(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.showroom_log_team(text) TO anon, authenticated;

-- Whose ads their showroom's are: the server asks Meta for them, and hands on what runs and how many asked, never the money.
CREATE OR REPLACE FUNCTION public.showroom_log_ads(p_code text, p_token text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE s showroom_log_staff := showroom_log_me(p_code, p_token);
BEGIN
  RETURN (SELECT jsonb_build_object('today', (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date, 'shop', coalesce(r.id, b.id), 'accounts', to_jsonb(coalesce(r.ad_accounts, '{}'))) FROM showroom_log_shops b LEFT JOIN report_branches r ON r.id = b.branch WHERE b.id = s.branch);
END $$;
REVOKE ALL ON FUNCTION public.showroom_log_ads(text, text) FROM PUBLIC;

-- Signed in: who they are, what the form offers, and their own customers of the last 90 days (200 at most, the newest first).
CREATE OR REPLACE FUNCTION public.showroom_log_home(p_code text, p_token text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  s showroom_log_staff := showroom_log_me(p_code, p_token);
  b showroom_log_shops;
  v_today date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
BEGIN
  SELECT * INTO b FROM showroom_log_shops WHERE id = s.branch;
  RETURN jsonb_build_object('today', v_today, 'from', greatest(b.link_from, v_today - 14), 'me', s.name, 'meId', s.id, 'shop', b.name, 'sections', b.sections,
    'fields', (SELECT jsonb_agg(jsonb_build_object('key', x.key, 'label', x.label, 'kind', x.kind, 'section', x.section, 'must', x.must, 'options', x.options) ORDER BY x.sort_order, x.label) FROM showroom_log_fields x WHERE x.branch = b.id AND x.active),
    'staff', (SELECT jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name) ORDER BY lower(x.name) = 'other', x.name) FROM showroom_log_staff x WHERE x.branch = b.id AND x.active),
    'sales', showroom_log_sales(s, b.outlet_ids, v_today),
    'products', coalesce((SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('name', p.name, 'label', p.label, 'category', p.category)) ORDER BY lower(coalesce(p.label, p.name)))
      FROM (SELECT g.name, g.label, g.category FROM showroom_log_goods(b.id) g WHERE NOT g.off UNION ALL SELECT o.name, NULL, o.category FROM showroom_log_products o WHERE o.branch = b.id AND o.active) p
        -- A category hidden hides what is in it.
       WHERE NOT EXISTS (SELECT 1 FROM showroom_log_fields x, jsonb_array_elements(x.options) o WHERE x.branch = b.id AND x.key = 'products' AND o ->> 'v' = p.category AND o ? 'off')), '[]'::jsonb),
    'visits', coalesce((SELECT jsonb_agg(showroom_log_visit_json(x) ORDER BY x.visit_on DESC, x.created_at DESC)
      FROM (SELECT v.* FROM lead_visits v WHERE v.outlet_id = ANY (b.outlet_ids) AND v.visit_on >= v_today - 90 AND showroom_log_mine(v, s, b.outlet_ids)
             ORDER BY v.visit_on DESC, v.created_at DESC LIMIT 200) x), '[]'::jsonb));
END $$;

-- One visit, new or changed. A new one brings its own id, so that a tap sent twice is one visit. It is of the salesperson it names,
-- theirs or a colleague's of the same showroom: a colleague's is on the colleague's list from then on.
CREATE OR REPLACE FUNCTION public.showroom_log_save(p_code text, p_token text, p_id uuid, p jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  s showroom_log_staff := showroom_log_me(p_code, p_token);
  b showroom_log_shops;
  v_who showroom_log_staff;
  v_brands text[];
  v_source text := coalesce(p ->> 'source', '');
  v_old lead_visits;
  v_row lead_visits;
  v_today date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  v_phone text := lead_phone_digits(p ->> 'phone');
  v_status text := coalesce(p ->> 'status', '');
  v_day date;
  v_bought date;
  v_sales numeric;
  v_offer numeric;
  v_brand text := btrim(coalesce(p ->> 'brand', ''));
  v_products text;
  v_items text;
  v_person text;
  v_outlet uuid;
  v_by text;
  k text;
  v_max int;
  v_on jsonb;
  v_pick jsonb;
  v_detail text := '';
  v_extra jsonb;
  v_said jsonb;
  fl showroom_log_fields;
BEGIN
  IF p_id IS NULL OR p IS NULL OR jsonb_typeof(p) <> 'object' THEN RAISE EXCEPTION 'Nothing to save.' USING ERRCODE = '22023'; END IF;
  SELECT * INTO b FROM showroom_log_shops WHERE id = s.branch;
  -- One at a time a showroom: two phones logging the same customer meet here.
  PERFORM pg_advisory_xact_lock(hashtext('showroom_log ' || b.id));
  SELECT * INTO v_old FROM lead_visits WHERE id = p_id FOR UPDATE;
  -- The same tap again, of one they logged for a colleague a moment ago: it is kept already.
  IF v_old.id IS NOT NULL AND v_old.deleted_at IS NULL AND v_old.outlet_id = ANY (b.outlet_ids) AND v_old.staff_id IS DISTINCT FROM s.id
     AND v_old.created_by_name = left(s.name || ' (showroom link)', 80) AND v_old.updated_at = v_old.created_at AND v_old.created_at > now() - interval '10 minutes' THEN
    RETURN showroom_log_visit_json(v_old) || jsonb_build_object('for', v_old.sales_person);
  END IF;
  IF v_old.id IS NOT NULL AND NOT showroom_log_mine(v_old, s, b.outlet_ids) THEN
    RAISE EXCEPTION 'That customer is not on your list.' USING ERRCODE = '42501';
  END IF;
  IF v_old.id IS NULL AND (SELECT count(*) FROM lead_visits WHERE outlet_id = ANY (b.outlet_ids) AND created_by_name = left(s.name || ' (showroom link)', 80) AND created_at > now() - interval '1 hour') >= 60 THEN
    RAISE EXCEPTION 'Too many in one hour. Try again later.' USING ERRCODE = '22023';
  END IF;

  -- The showroom's own form: what is on it, and whether it must be answered. What was taken off keeps what the visit had.
  SELECT jsonb_object_agg(x.key, x.must) INTO v_on FROM showroom_log_fields x WHERE x.branch = b.id AND x.active;
  IF coalesce(p ->> 'visitOn', '') !~ '^\d{4}-\d{2}-\d{2}$' THEN RAISE EXCEPTION 'Which day did they come?' USING ERRCODE = '22023'; END IF;
  v_day := (p ->> 'visitOn')::date;
  IF v_day > v_today OR (v_day < v_today - 14 AND v_day IS DISTINCT FROM v_old.visit_on) THEN
    RAISE EXCEPTION 'The visit is of today or the last 14 days.' USING ERRCODE = '22023';
  END IF;
  IF v_day < b.link_from AND v_day IS DISTINCT FROM v_old.visit_on THEN
    RAISE EXCEPTION 'A visit before % is written in the Google Sheet.', to_char(b.link_from, 'FMDD Mon YYYY') USING ERRCODE = '22023';
  END IF;
  FOR k, v_max IN SELECT * FROM (VALUES ('name', 120), ('remarks', 500), ('orderNo', 40), ('addOns', 200)) x(a, c) LOOP
    IF length(btrim(coalesce(p ->> k, ''))) > v_max THEN RAISE EXCEPTION 'That is too long (% characters at most).', v_max USING ERRCODE = '22023'; END IF;
  END LOOP;
  -- Nobody's name was taken: "N/A", as the sheets write it. A number has somebody's.
  IF NOT v_on ? 'phone' THEN v_phone := coalesce(v_old.phone, '');
  ELSIF v_phone = '' AND (v_on ->> 'phone')::boolean THEN RAISE EXCEPTION 'The phone number, please.' USING ERRCODE = '22023'; END IF;
  IF v_on ? 'name' AND btrim(coalesce(p ->> 'name', '')) = '' AND (v_phone <> '' OR (v_on ->> 'name')::boolean) THEN RAISE EXCEPTION 'The customer''s name, please.' USING ERRCODE = '22023'; END IF;
  IF v_phone <> '' AND length(v_phone) NOT BETWEEN 8 AND 15 THEN
    RAISE EXCEPTION 'That phone number is not complete.' USING ERRCODE = '22023';
  END IF;
  IF v_on ? 'repeat' AND coalesce(p ->> 'repeat', '') NOT IN ('new', 'repeat') AND ((v_on ->> 'repeat')::boolean OR coalesce(p ->> 'repeat', '') <> '') THEN RAISE EXCEPTION 'New or repeat?' USING ERRCODE = '22023'; END IF;
  -- One of the showroom's own sources is counted with the one it names; one taken off since stays with the visit that has it.
  SELECT o INTO v_pick FROM showroom_log_fields x, jsonb_array_elements(x.options) o WHERE x.branch = b.id AND x.key = 'source' AND o ->> 'v' = v_source;
  IF v_pick IS NOT NULL THEN
    v_detail := CASE WHEN v_source = 'instagram' OR v_pick ? 'as' THEN v_source ELSE '' END;
    v_source := coalesce(v_pick ->> 'as', v_source);
    IF v_source = 'instagram' THEN v_source := 'facebook'; END IF;
  ELSIF v_old.id IS NOT NULL AND v_source = coalesce(nullif(v_old.source_detail, ''), v_old.source) THEN
    v_source := v_old.source; v_detail := v_old.source_detail;
  ELSE RAISE EXCEPTION 'Which source?' USING ERRCODE = '22023'; END IF;
  SELECT x.* INTO v_who FROM showroom_log_staff x WHERE x.id::text = coalesce(nullif(p ->> 'staff', ''), s.id::text) AND x.branch = s.branch AND x.active;
  IF v_who.id IS NULL THEN RAISE EXCEPTION 'Which salesperson?' USING ERRCODE = '22023'; END IF;
  -- Somebody not on the list: by name all the same.
  v_person := CASE WHEN lower(v_who.name) = 'other' THEN regexp_replace(btrim(coalesce(p ->> 'staffOther', '')), '\s+', ' ', 'g') ELSE v_who.name END;
  IF v_person = '' OR length(v_person) > 80 THEN RAISE EXCEPTION 'The salesperson''s name, please.' USING ERRCODE = '22023'; END IF;
  SELECT array_agg(o ->> 'v') INTO v_brands FROM showroom_log_fields x, jsonb_array_elements(x.options) o WHERE x.branch = b.id AND x.key = 'brand' AND NOT o ? 'off';
  IF NOT v_on ? 'brand' THEN v_brand := coalesce(v_old.brand, '');
  ELSIF cardinality(v_brands) > 0 THEN
    IF cardinality(v_brands) = 1 AND v_brand = '' THEN v_brand := v_brands[1]; END IF;
    IF NOT v_brand = ANY (v_brands) AND v_brand IS DISTINCT FROM v_old.brand AND (v_brand <> '' OR (v_on ->> 'brand')::boolean) THEN RAISE EXCEPTION 'Which brand?' USING ERRCODE = '22023'; END IF;
  END IF;
  IF v_status NOT IN ('follow_up', 'close_sales', 'not_buying') THEN RAISE EXCEPTION 'Which status?' USING ERRCODE = '22023'; END IF;

  v_products := CASE WHEN v_on ? 'products' THEN showroom_log_names(p -> 'products') ELSE coalesce(v_old.products, '') END;
  v_items := CASE WHEN v_on ? 'items' THEN showroom_log_names(p -> 'items') ELSE coalesce(v_old.items, '') END;
  IF v_products = '' AND (v_on ->> 'products')::boolean THEN RAISE EXCEPTION 'Which products?' USING ERRCODE = '22023'; END IF;
  IF length(v_products) > 500 OR length(v_items) > 500 THEN RAISE EXCEPTION 'Too many products.' USING ERRCODE = '22023'; END IF;
  IF coalesce(p ->> 'priceOffered', '') <> '' THEN
    IF (p ->> 'priceOffered') !~ '^\d{1,8}(\.\d{1,2})?$' THEN RAISE EXCEPTION 'Price offered: an amount in ringgit.' USING ERRCODE = '22023'; END IF;
    v_offer := (p ->> 'priceOffered')::numeric;
  END IF;
  IF v_status = 'close_sales' THEN
    IF coalesce(p ->> 'purchaseOn', '') !~ '^\d{4}-\d{2}-\d{2}$' THEN RAISE EXCEPTION 'Which day did they buy?' USING ERRCODE = '22023'; END IF;
    v_bought := (p ->> 'purchaseOn')::date;
    IF v_bought > v_today OR v_bought < v_day THEN RAISE EXCEPTION 'They bought on the day of the visit or after it, not later than today.' USING ERRCODE = '22023'; END IF;
    IF v_items = '' AND (v_on ->> 'items')::boolean THEN RAISE EXCEPTION 'What did they buy?' USING ERRCODE = '22023'; END IF;
    IF coalesce(p ->> 'sales', '') !~ '^\d{1,8}(\.\d{1,2})?$' OR (p ->> 'sales')::numeric <= 0 THEN RAISE EXCEPTION 'The amount they paid, in ringgit.' USING ERRCODE = '22023'; END IF;
    v_sales := (p ->> 'sales')::numeric;
    IF btrim(coalesce(p ->> 'orderNo', '')) = '' AND (v_on ->> 'orderNo')::boolean THEN RAISE EXCEPTION 'The order number, please.' USING ERRCODE = '22023'; END IF;
  END IF;

  IF v_status = 'close_sales' AND btrim(coalesce(p ->> 'addOns', '')) = '' AND (v_on ->> 'addOns')::boolean THEN RAISE EXCEPTION 'The add-on, please.' USING ERRCODE = '22023'; END IF;
  IF btrim(coalesce(p ->> 'remarks', '')) = '' AND (v_on ->> 'remarks')::boolean THEN RAISE EXCEPTION 'Remarks, please.' USING ERRCODE = '22023'; END IF;

  -- Marketing's own fields. A page opened before one was added does not send it: nobody is refused for what they were not asked.
  v_extra := coalesce(v_old.extra, '{}'::jsonb);
  FOR fl IN SELECT x.* FROM showroom_log_fields x WHERE x.branch = b.id AND x.active AND NOT x.built LOOP
    IF fl.section = 'sold' AND v_status <> 'close_sales' THEN v_extra := v_extra - fl.key; CONTINUE; END IF;
    v_said := p -> 'extra' -> fl.key;
    CONTINUE WHEN v_said IS NULL;
    IF fl.kind = 'many' THEN
      SELECT coalesce(jsonb_agg(DISTINCT btrim(e.x)), '[]'::jsonb) INTO v_said FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(v_said) = 'array' THEN v_said ELSE '[]'::jsonb END) e(x) WHERE btrim(e.x) <> '';
      IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(v_said) e(x) WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(fl.options) o WHERE o ->> 'v' = e.x) AND NOT coalesce(v_old.extra -> fl.key @> to_jsonb(e.x), false)) THEN
        RAISE EXCEPTION '%: choose from the list.', fl.label USING ERRCODE = '22023';
      END IF;
    ELSE
      v_said := to_jsonb(CASE WHEN jsonb_typeof(v_said) = 'string' THEN btrim(v_said #>> '{}') ELSE '' END);
      IF length(v_said #>> '{}') > (CASE fl.kind WHEN 'long' THEN 500 ELSE 200 END) THEN RAISE EXCEPTION '%: that is too long.', fl.label USING ERRCODE = '22023'; END IF;
      IF v_said <> '""' AND v_said IS DISTINCT FROM v_old.extra -> fl.key AND NOT (CASE fl.kind
           WHEN 'number' THEN v_said #>> '{}' ~ '^-?\d{1,9}(\.\d{1,4})?$' WHEN 'date' THEN v_said #>> '{}' ~ '^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$'
           WHEN 'one' THEN EXISTS (SELECT 1 FROM jsonb_array_elements(fl.options) o WHERE o -> 'v' = v_said) ELSE true END) THEN
        RAISE EXCEPTION '%: %', fl.label, CASE fl.kind WHEN 'number' THEN 'a number, please.' WHEN 'date' THEN 'a date, please.' ELSE 'choose from the list.' END USING ERRCODE = '22023';
      END IF;
    END IF;
    IF v_said IN ('[]'::jsonb, '""'::jsonb) THEN
      IF fl.must THEN RAISE EXCEPTION '%, please.', fl.label USING ERRCODE = '22023'; END IF;
      v_extra := v_extra - fl.key;
    ELSE v_extra := v_extra || jsonb_build_object(fl.key, v_said); END IF;
  END LOOP;

  -- The same customer, the same day, at the same showroom: one visit, whoever served.
  IF v_phone <> '' THEN
    SELECT v.sales_person INTO v_by FROM lead_visits v
     WHERE v.outlet_id = ANY (b.outlet_ids) AND v.visit_on = v_day AND v.phone = v_phone AND v.id <> p_id AND v.deleted_at IS NULL LIMIT 1;
    -- A row kept twice before the link stays as it is, and may still be changed.
    IF FOUND AND (v_old.id IS NULL OR v_old.phone IS DISTINCT FROM v_phone OR v_old.visit_on IS DISTINCT FROM v_day) THEN
      RAISE EXCEPTION 'This number is already logged that day, by %.', coalesce(nullif(v_by, ''), 'somebody else') USING ERRCODE = '22023';
    END IF;
  END IF;

  -- The outlet as the sheet's reader picks it: the one the brand names, else the showroom's first.
  v_outlet := coalesce((SELECT o.id FROM lead_outlets o WHERE o.id = ANY (b.outlet_ids) AND o.deleted_at IS NULL AND v_brand <> ''
      AND regexp_replace(lower(o.name), '[^a-z0-9]', '', 'g') LIKE left(regexp_replace(lower(v_brand), '[^a-z0-9]', '', 'g'), 5) || '%' ORDER BY o.name LIMIT 1),
    v_old.outlet_id, b.outlet_ids[1]);
  IF v_outlet IS NULL THEN RAISE EXCEPTION 'This showroom is not set up yet.' USING ERRCODE = '22023'; END IF;

  IF v_old.id IS NULL THEN
    INSERT INTO lead_visits (id, outlet_id, visit_on, staff_id, created_by_name) VALUES (p_id, v_outlet, v_day, v_who.id, left(s.name || ' (showroom link)', 80));
  END IF;
  UPDATE lead_visits SET
    outlet_id = v_outlet, visit_on = v_day, staff_id = v_who.id, name = CASE WHEN v_on ? 'name' THEN coalesce(nullif(btrim(p ->> 'name'), ''), 'N/A') ELSE coalesce(v_old.name, 'N/A') END, phone = v_phone,
    sales_person = v_person, brand = v_brand, source = v_source,
    source_detail = v_detail, repeat_purchase = CASE WHEN v_on ? 'repeat' THEN coalesce(p ->> 'repeat', '') = 'repeat' ELSE coalesce(v_old.repeat_purchase, false) END, products = v_products, remarks = CASE WHEN v_on ? 'remarks' THEN btrim(coalesce(p ->> 'remarks', '')) ELSE coalesce(v_old.remarks, '') END, extra = v_extra, price_offered = v_offer,
    status = v_status, purchase_on = v_bought,
    order_no = CASE WHEN v_status <> 'close_sales' THEN '' WHEN v_on ? 'orderNo' THEN btrim(coalesce(p ->> 'orderNo', '')) ELSE coalesce(v_old.order_no, '') END, items = CASE WHEN v_status = 'close_sales' THEN v_items ELSE '' END, add_ons = CASE WHEN v_status <> 'close_sales' THEN '' WHEN v_on ? 'addOns' THEN btrim(coalesce(p ->> 'addOns', '')) ELSE coalesce(v_old.add_ons, '') END, sales = v_sales,
    -- The Lead View customer of that number, the latest to write — as the sheet's reader does.
    contact_id = CASE WHEN length(v_phone) >= 9 THEN (SELECT c.id FROM lead_contacts c WHERE NOT c.is_test AND c.phone = v_phone ORDER BY c.last_at DESC NULLS LAST LIMIT 1) END,
    updated_by_name = left(s.name || ' (showroom link)', 80), updated_at = now()
   WHERE id = p_id RETURNING * INTO v_row;
  RETURN showroom_log_visit_json(v_row) || CASE WHEN v_who.id = s.id THEN '{}'::jsonb ELSE jsonb_build_object('for', v_who.name) END;
END $$;

-- ["A", " B ", "A"] → "A, B": a name once, no comma inside one.
CREATE OR REPLACE FUNCTION public.showroom_log_names(p jsonb)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT coalesce(string_agg(n, ', ' ORDER BY i), '') FROM (
    SELECT n, min(i) i FROM (SELECT left(btrim(replace(x, ',', ' ')), 80) n, i FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(p) = 'array' THEN p ELSE '[]'::jsonb END) WITH ORDINALITY e(x, i)) y
     WHERE n <> '' GROUP BY n) z
$$;
REVOKE ALL ON FUNCTION public.showroom_log_names(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.showroom_log_names(jsonb) TO service_role;

REVOKE ALL ON FUNCTION public.showroom_log_page(text), public.showroom_log_sign_in(text, uuid),
  public.showroom_log_home(text, text), public.showroom_log_save(text, text, uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.showroom_log_page(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.showroom_log_sign_in(text, uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.showroom_log_home(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.showroom_log_ads(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.showroom_log_save(text, text, uuid, jsonb) TO anon, authenticated;

-- ── 4. Its set-up, Marketing · Manage's ─────────────────────────────────────

INSERT INTO public.permission_page_tabs (page, tab_id) VALUES
  ('/marketing/showroom', 'mkt.tracking') ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.showroom_log_admin()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM mkt_need(ARRAY['marketing.manage'], 'The showroom link is set up by Marketing''s managers.');
  RETURN jsonb_build_object(
    -- An outlet Lead View has and no showroom here logs for: offered as a new branch's name.
    'brands', coalesce((SELECT jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'outlets', coalesce((SELECT jsonb_agg(o.name ORDER BY o.sort_order, o.name) FROM lead_outlets o
         WHERE o.brand_id = x.id AND o.deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM showroom_log_shops b WHERE o.id = ANY (b.outlet_ids))), '[]'::jsonb)) ORDER BY x.sort_order, x.name) FROM lead_brands x WHERE x.deleted_at IS NULL), '[]'::jsonb),
    -- The showrooms Performance has.
    'branches', coalesce((SELECT jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'place', r.erp_branch) ORDER BY r.sort_order, r.name) FROM report_branches r WHERE r.type = 'Showroom'), '[]'::jsonb),
    'shops', coalesce((SELECT jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'brand', b.brand, 'branch', b.branch, 'sheet', EXISTS (SELECT 1 FROM report_branches r WHERE r.id = b.id AND r.sheet_url <> ''),
        'mayDrop', b.id LIKE 'S-%' AND NOT EXISTS (SELECT 1 FROM lead_visits v WHERE v.outlet_id = ANY (b.outlet_ids)), 'log', b.log, 'from', b.link_from, 'sections', b.sections, 'code', (SELECT l.code FROM showroom_log_link l WHERE l.branch = b.id),
        'staff', coalesce((SELECT jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'active', s.active,
             'last', (SELECT max(v.created_at) FROM lead_visits v WHERE v.staff_id = s.id AND v.deleted_at IS NULL)) ORDER BY s.active DESC, lower(s.name) = 'other', s.name) FROM showroom_log_staff s WHERE s.branch = b.id AND NOT s.gone), '[]'::jsonb),
        'products', coalesce((SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', p.id, 'name', p.name, 'label', p.label, 'category', p.category, 'active', p.active)) ORDER BY lower(coalesce(p.label, p.name)))
          FROM (SELECT g.key AS id, g.name, g.label, g.category, NOT g.off AS active FROM showroom_log_goods(b.id) g UNION ALL SELECT o.id::text, o.name, NULL, o.category, o.active FROM showroom_log_products o WHERE o.branch = b.id) p), '[]'::jsonb),
        'fields', coalesce((SELECT jsonb_agg(jsonb_build_object('id', x.id, 'key', x.key, 'built', x.built, 'label', x.label, 'kind', x.kind, 'section', x.section, 'must', x.must, 'active', x.active, 'gone', x.gone, 'options', x.options,
             'answered', NOT x.built AND EXISTS (SELECT 1 FROM lead_visits v WHERE v.outlet_id = ANY (b.outlet_ids) AND v.extra ? x.key)) ORDER BY x.sort_order, x.label) FROM showroom_log_fields x WHERE x.branch = b.id), '[]'::jsonb))
        ORDER BY b.sort_order, b.name) FROM showroom_log_shops b), '[]'::jsonb));
END $$;

-- A new address for one showroom: its old one is closed, and whoever was in by it is out. The other showrooms' stay.
CREATE OR REPLACE FUNCTION public.showroom_log_link_new(p_branch text)
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_code text;
BEGIN
  PERFORM mkt_need(ARRAY['marketing.manage'], 'The showroom link is set up by Marketing''s managers.');
  PERFORM tab_write_guard(ARRAY['/marketing/showroom'], ARRAY['marketing.manage']);
  UPDATE showroom_log_link SET code = showroom_log_code(), updated_at = now() WHERE branch = p_branch RETURNING code INTO v_code;
  IF v_code IS NULL THEN RAISE EXCEPTION 'No such showroom.' USING ERRCODE = 'P0002'; END IF;
  DELETE FROM showroom_log_sessions x USING showroom_log_staff s WHERE s.id = x.staff_id AND s.branch = p_branch;
  RETURN v_code;
END $$;

CREATE OR REPLACE FUNCTION public.showroom_log_shop_set(p_branch text, p_log text)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM mkt_need(ARRAY['marketing.manage'], 'The showroom link is set up by Marketing''s managers.');
  PERFORM tab_write_guard(ARRAY['/marketing/showroom'], ARRAY['marketing.manage']);
  IF p_log NOT IN ('sheet', 'link') THEN RAISE EXCEPTION 'The sheet or the link.' USING ERRCODE = '22023'; END IF;
  -- Its sheet writes to the showroom it was made for.
  IF p_log = 'sheet' AND EXISTS (SELECT 1 FROM showroom_log_shops b JOIN report_branches r ON r.id = b.id AND r.sheet_url <> '' WHERE b.id = p_branch AND b.branch IS DISTINCT FROM b.id) THEN
    RAISE EXCEPTION 'Connect it back to its own branch in Performance first: its Google Sheet writes there.' USING ERRCODE = '22023';
  END IF;
  -- One with a sheet goes over today; one that was on its link before keeps the day it did.
  UPDATE showroom_log_shops b SET log = p_log, link_from = CASE WHEN p_log = 'link' AND EXISTS (SELECT 1 FROM report_branches r WHERE r.id = b.id AND r.portal = 'Google Sheet')
      THEN coalesce(b.link_from, (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date) ELSE b.link_from END, updated_at = now() WHERE b.id = p_branch;
  IF NOT FOUND THEN RAISE EXCEPTION 'No such showroom.' USING ERRCODE = 'P0002'; END IF;
  INSERT INTO showroom_log_link (branch, code) VALUES (p_branch, showroom_log_code()) ON CONFLICT (branch) DO NOTHING;
  PERFORM showroom_log_fields_seed(p_branch);
END $$;

-- How a showroom is named in Performance, which knows its brand by how the name begins (lib/marketing/outlets-of.ts, brandOf).
CREATE OR REPLACE FUNCTION public.showroom_log_perf_name(p_brand text, p_name text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT left(CASE WHEN w.w IS NULL OR regexp_replace(lower(p_name), '[^a-z0-9]', '', 'g') LIKE w.k || '%' THEN p_name ELSE w.w || ' ' || p_name END, 60)
    FROM (SELECT CASE p_brand WHEN '2990' THEN '2990s' WHEN 'CAR' THEN 'Carress' WHEN 'DC' THEN 'Dreamcrafter' WHEN 'CONTS' THEN 'The Conts' END w,
                 CASE p_brand WHEN '2990' THEN '2990' WHEN 'CAR' THEN 'carres' WHEN 'DC' THEN 'dreamcraft' WHEN 'CONTS' THEN 'theconts' END k) w
$$;
-- Its visits — and whatever else its outlets keep — are counted in p_to from now on, those of before too; NULL: nowhere.
CREATE OR REPLACE FUNCTION public.showroom_log_shop_move(p_shop text, p_to text)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE b showroom_log_shops;
BEGIN
  SELECT * INTO b FROM showroom_log_shops WHERE id = p_shop FOR UPDATE;
  IF b.branch IS NOT DISTINCT FROM p_to THEN RETURN; END IF;
  UPDATE showroom_log_shops SET branch = p_to, updated_at = now() WHERE id = p_shop;
  UPDATE report_branches r SET outlet_ids = ARRAY(SELECT o.x FROM unnest(r.outlet_ids) WITH ORDINALITY o(x, i) WHERE NOT o.x = ANY (b.outlet_ids) ORDER BY o.i), updated_at = now() WHERE r.id = b.branch;
  UPDATE report_branches SET outlet_ids = outlet_ids || b.outlet_ids, updated_at = now() WHERE id = p_to;
  -- One made for a showroom here goes when nothing is counted in it any more.
  DELETE FROM report_branches r WHERE r.id = b.branch AND r.id LIKE 'S-%' AND r.outlet_ids = '{}' AND r.ad_accounts = '{}' AND NOT EXISTS (SELECT 1 FROM showroom_log_shops x WHERE x.branch = r.id);
END $$;
REVOKE ALL ON FUNCTION public.showroom_log_perf_name(text, text), public.showroom_log_shop_move(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.showroom_log_perf_name(text, text), public.showroom_log_shop_move(text, text) TO service_role;

-- Where Performance counts it: p_to a showroom Performance has; 'own': a line of its own there, under p_brand (2990, CAR, DC, CONTS); '': nowhere.
CREATE OR REPLACE FUNCTION public.showroom_log_shop_connect(p_branch text, p_to text, p_brand text)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE b showroom_log_shops; v_to text := nullif(p_to, ''); v_name text;
BEGIN
  PERFORM mkt_need(ARRAY['marketing.manage'], 'The showroom link is set up by Marketing''s managers.');
  PERFORM tab_write_guard(ARRAY['/marketing/showroom'], ARRAY['marketing.manage']);
  PERFORM pg_advisory_xact_lock(hashtext('showroom_log shops'));
  SELECT * INTO b FROM showroom_log_shops WHERE id = p_branch FOR UPDATE;
  IF b.id IS NULL THEN RAISE EXCEPTION 'No such showroom.' USING ERRCODE = 'P0002'; END IF;
  IF b.log = 'sheet' AND EXISTS (SELECT 1 FROM report_branches WHERE id = b.id AND sheet_url <> '') THEN
    RAISE EXCEPTION 'Switch its link on first: its visits still come from its Google Sheet.' USING ERRCODE = '22023';
  END IF;
  IF v_to = 'own' THEN
    v_to := b.id;
    IF b.id LIKE 'S-%' THEN
      v_name := showroom_log_perf_name(p_brand, b.name);
      IF EXISTS (SELECT 1 FROM report_branches WHERE lower(name) = lower(v_name) AND id <> b.id) THEN RAISE EXCEPTION 'Performance has % already. Choose it instead.', v_name USING ERRCODE = '22023'; END IF;
      INSERT INTO report_branches (id, name, kind, type, color, portal, brands, erp_branch, is_new, added_on, sort_order)
      VALUES (b.id, v_name, 'Showroom', 'Showroom', (ARRAY['#3f7f8c', '#8c5a9e', '#c2703d', '#4c7a4f', '#b04a5a', '#5b6fa8'])[1 + (SELECT count(*) FROM report_branches)::int % 6],
        'Lead View', b.brands, b.name, true, (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date, (SELECT coalesce(max(sort_order), 0) + 10 FROM report_branches))
      ON CONFLICT (id) DO UPDATE SET name = excluded.name, erp_branch = excluded.erp_branch, updated_at = now();
    END IF;
  ELSIF v_to IS NOT NULL AND NOT EXISTS (SELECT 1 FROM report_branches WHERE id = v_to AND type = 'Showroom') THEN
    RAISE EXCEPTION 'Performance has no such branch any more.' USING ERRCODE = 'P0002';
  END IF;
  PERFORM showroom_log_shop_move(b.id, v_to);
END $$;

-- A new branch of a brand (the owner, 2026-12-30: a brand has several branches; name one, and its link is made): a showroom of the reports
-- from its first day, its link open. It starts with the form, categories and products of the brand's first showroom, where there is one.
CREATE OR REPLACE FUNCTION public.showroom_log_shop_add(p_brand uuid, p_name text, p_staff text[], p_to text, p_perf text)
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_brand text;
  v_word text;
  v_outlet uuid;
  v_id text;
  v_like showroom_log_shops;
  v_who text;
BEGIN
  PERFORM mkt_need(ARRAY['marketing.manage'], 'The showroom link is set up by Marketing''s managers.');
  PERFORM tab_write_guard(ARRAY['/marketing/showroom'], ARRAY['marketing.manage']);
  PERFORM pg_advisory_xact_lock(hashtext('showroom_log shops'));
  SELECT name INTO v_brand FROM lead_brands WHERE id = p_brand AND deleted_at IS NULL;
  IF v_brand IS NULL THEN RAISE EXCEPTION 'Which brand?' USING ERRCODE = '22023'; END IF;
  IF v_name = '' OR length(v_name) > 60 THEN RAISE EXCEPTION 'A name for the branch, please.' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM showroom_log_shops WHERE lower(name) = lower(v_name)) THEN RAISE EXCEPTION '% is there already.', v_name USING ERRCODE = '22023'; END IF;
  -- The outlet of that name in Lead View, else a new one: a visit is always an outlet's.
  SELECT id INTO v_outlet FROM lead_outlets WHERE brand_id = p_brand AND deleted_at IS NULL AND lower(btrim(name)) = lower(v_name);
  IF v_outlet IS NULL THEN
    INSERT INTO lead_outlets (brand_id, name, sort_order, updated_by_name)
    VALUES (p_brand, v_name, (SELECT coalesce(max(sort_order), 0) + 1 FROM lead_outlets WHERE brand_id = p_brand), 'Showroom Link') RETURNING id INTO v_outlet;
  ELSIF EXISTS (SELECT 1 FROM showroom_log_shops WHERE v_outlet = ANY (outlet_ids)) THEN
    RAISE EXCEPTION '% belongs to another showroom here.', v_name USING ERRCODE = '22023';
  END IF;
  -- The brand as the reports write it.
  v_word := CASE lower(v_brand) WHEN 'carres' THEN 'Carress' WHEN '2990s' THEN '2990''s' WHEN '2990s mini' THEN '2990''s Mini' ELSE v_brand END;
  SELECT * INTO v_like FROM showroom_log_shops WHERE brand = p_brand ORDER BY sort_order, name LIMIT 1;
  v_id := 'S-' || substr(showroom_log_code(), 3, 8);
  INSERT INTO showroom_log_shops (id, name, brand, outlet_ids, brands, goods_off, log, sections, sort_order)
  VALUES (v_id, v_name, p_brand, ARRAY[v_outlet], coalesce(nullif(v_like.brands, '{}'), ARRAY[v_word]), coalesce(v_like.goods_off, '{}'), 'link', coalesce(v_like.sections, '[{"v":"visit","label":"Visit"},{"v":"customer","label":"Customer"},{"v":"looking","label":"Looking for"},{"v":"result","label":"Result"},{"v":"sold","label":"When they buy"}]'), (SELECT coalesce(max(sort_order), 0) + 10 FROM showroom_log_shops));
  PERFORM showroom_log_shop_connect(v_id, p_to, p_perf);
  INSERT INTO showroom_log_link (branch, code) VALUES (v_id, showroom_log_code());
  INSERT INTO showroom_log_fields (id, branch, key, built, label, kind, section, options, must, active, gone, sort_order)
    SELECT x.new_id, v_id, CASE WHEN x.built THEN x.key ELSE x.new_id::text END, x.built, x.label, x.kind, x.section, x.options, x.must, x.active, x.gone, x.sort_order
      FROM (SELECT f.*, gen_random_uuid() new_id FROM showroom_log_fields f WHERE f.branch = v_like.id AND (f.built OR NOT f.gone)) x;
  PERFORM showroom_log_fields_seed(v_id);
  INSERT INTO showroom_log_products (branch, name, category, sort_order) SELECT v_id, name, category, sort_order FROM showroom_log_products WHERE branch = v_like.id AND active;
  FOREACH v_who IN ARRAY coalesce(p_staff, '{}') || ARRAY['Other'] LOOP
    v_who := regexp_replace(btrim(coalesce(v_who, '')), '\s+', ' ', 'g');
    CONTINUE WHEN v_who = '' OR EXISTS (SELECT 1 FROM showroom_log_staff WHERE branch = v_id AND lower(name) = lower(v_who));
    IF length(v_who) > 80 THEN RAISE EXCEPTION 'That name is too long.' USING ERRCODE = '22023'; END IF;
    INSERT INTO showroom_log_staff (branch, name) VALUES (v_id, v_who);
  END LOOP;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.showroom_log_shop_name(p_branch text, p_name text)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
BEGIN
  PERFORM mkt_need(ARRAY['marketing.manage'], 'The showroom link is set up by Marketing''s managers.');
  PERFORM tab_write_guard(ARRAY['/marketing/showroom'], ARRAY['marketing.manage']);
  IF v_name = '' OR length(v_name) > 60 THEN RAISE EXCEPTION 'A name for the branch, please.' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM showroom_log_shops WHERE lower(name) = lower(v_name) AND id <> p_branch) THEN RAISE EXCEPTION '% is there already.', v_name USING ERRCODE = '22023'; END IF;
  UPDATE showroom_log_shops SET name = v_name, updated_at = now() WHERE id = p_branch;
  IF NOT FOUND THEN RAISE EXCEPTION 'No such showroom.' USING ERRCODE = 'P0002'; END IF;
  -- Its own line in Performance goes by the new name. One Performance had before keeps its own: 2990's orders are matched by it.
  UPDATE report_branches r SET erp_branch = v_name, updated_at = now(), name = showroom_log_perf_name(CASE WHEN r.name ~* '^2990' THEN '2990' WHEN r.name ~* '^carres' THEN 'CAR' WHEN r.name ~* '^dreamcraft' THEN 'DC' WHEN r.name ~* '^the conts' THEN 'CONTS' END, v_name)
   WHERE r.id = p_branch AND r.id LIKE 'S-%';
END $$;

-- One made here by mistake, while nobody came. One with visits is switched off instead.
CREATE OR REPLACE FUNCTION public.showroom_log_shop_drop(p_branch text)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE b showroom_log_shops;
BEGIN
  PERFORM mkt_need(ARRAY['marketing.manage'], 'The showroom link is set up by Marketing''s managers.');
  PERFORM tab_write_guard(ARRAY['/marketing/showroom'], ARRAY['marketing.manage']);
  SELECT * INTO b FROM showroom_log_shops WHERE id = p_branch FOR UPDATE;
  IF b.id IS NULL THEN RETURN; END IF;
  IF b.id NOT LIKE 'S-%' OR EXISTS (SELECT 1 FROM lead_visits v WHERE v.outlet_id = ANY (b.outlet_ids)) THEN RAISE EXCEPTION '% has visits. Switch its link off instead.', b.name USING ERRCODE = '22023'; END IF;
  DELETE FROM showroom_log_sessions x USING showroom_log_staff s WHERE s.id = x.staff_id AND s.branch = b.id;
  DELETE FROM showroom_log_staff WHERE branch = b.id;
  DELETE FROM showroom_log_products WHERE branch = b.id;
  DELETE FROM showroom_log_fields WHERE branch = b.id;
  DELETE FROM showroom_log_link WHERE branch = b.id;
  PERFORM showroom_log_shop_move(b.id, NULL);
  DELETE FROM showroom_log_shops WHERE id = b.id;
  -- Its outlet too, where it was made with it and no chat is there.
  UPDATE lead_outlets o SET deleted_at = now() WHERE o.id = ANY (b.outlet_ids) AND o.updated_by_name = 'Showroom Link' AND NOT EXISTS (SELECT 1 FROM lead_contacts c WHERE c.outlet_id = o.id);
END $$;

-- What the salespeople and the sheet wrote down, as a table: the last 90 days of one showroom, 500 at most, the newest first.
CREATE OR REPLACE FUNCTION public.showroom_log_customers(p_branch text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM mkt_need(ARRAY['marketing.manage'], 'The showroom link is set up by Marketing''s managers.');
  RETURN coalesce((SELECT jsonb_agg(showroom_log_visit_json(x) ORDER BY x.visit_on DESC, x.created_at DESC)
    FROM (SELECT v.* FROM lead_visits v JOIN showroom_log_shops b ON b.id = p_branch AND v.outlet_id = ANY (b.outlet_ids)
           WHERE v.deleted_at IS NULL AND v.visit_on >= (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date - 90 ORDER BY v.visit_on DESC, v.created_at DESC LIMIT 500) x), '[]'::jsonb);
END $$;

-- A field of one showroom's form: added, or changed. What the reports count by stays on the form and must be answered; what a built-in
-- one is stays what it is.
CREATE OR REPLACE FUNCTION public.showroom_log_field_save(p_id uuid, p_branch text, p jsonb)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  f showroom_log_fields;
  v_label text := regexp_replace(btrim(coalesce(p ->> 'label', '')), '\s+', ' ', 'g');
  v_list jsonb := '[]';
  v_was jsonb;
  o jsonb;
  v_text text;
  v_v text;
  v_as text;
  v_core constant text[] := ARRAY['facebook', 'instagram', 'xhs', 'google', 'organic', 'whatsapp', 'referral'];
BEGIN
  PERFORM mkt_need(ARRAY['marketing.manage'], 'The showroom link is set up by Marketing''s managers.');
  PERFORM tab_write_guard(ARRAY['/marketing/showroom'], ARRAY['marketing.manage']);
  PERFORM pg_advisory_xact_lock(hashtext('showroom_log ' || p_branch));
  IF p_id IS NOT NULL THEN
    SELECT * INTO f FROM showroom_log_fields WHERE id = p_id AND branch = p_branch FOR UPDATE;
    IF f.id IS NULL THEN RAISE EXCEPTION 'That field is not there any more.' USING ERRCODE = 'P0002'; END IF;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM showroom_log_shops WHERE id = p_branch) THEN RAISE EXCEPTION 'No such showroom.' USING ERRCODE = 'P0002'; END IF;
    IF (SELECT count(*) FROM showroom_log_fields WHERE branch = p_branch AND NOT built AND NOT gone) >= 40 THEN RAISE EXCEPTION '40 fields of your own at most.' USING ERRCODE = '22023'; END IF;
    f.id := gen_random_uuid(); f.key := f.id::text; f.built := false; f.branch := p_branch; f.options := '[]';
  END IF;
  IF v_label = '' OR length(v_label) > 60 THEN RAISE EXCEPTION 'A name for the field, please.' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM showroom_log_fields WHERE branch = p_branch AND lower(label) = lower(v_label) AND id <> f.id AND active) THEN
    RAISE EXCEPTION '% is on this form already.', v_label USING ERRCODE = '22023';
  END IF;
  f.label := v_label;
  f.must := coalesce((p ->> 'must')::boolean, false);
  f.active := coalesce((p ->> 'active')::boolean, true);
  IF f.key IN ('staff', 'visitOn', 'source', 'status', 'purchaseOn', 'sales') THEN f.must := true; f.active := true; END IF;
  f.gone := false;
  IF NOT f.built THEN
    IF coalesce(p ->> 'kind', '') NOT IN ('text', 'long', 'number', 'date', 'one', 'many') THEN RAISE EXCEPTION 'Which type?' USING ERRCODE = '22023'; END IF;
    f.kind := p ->> 'kind';
  END IF;
  -- What is asked of a sale stays with a sale; the reports' other fields are asked of every visit.
  IF NOT EXISTS (SELECT 1 FROM showroom_log_shops b, jsonb_array_elements(b.sections) x WHERE b.id = p_branch AND x ->> 'v' = p ->> 'section')
     OR (f.built AND (f.key IN ('purchaseOn', 'orderNo', 'items', 'addOns', 'sales')) <> (p ->> 'section' = 'sold')) THEN RAISE EXCEPTION 'Where on the form?' USING ERRCODE = '22023'; END IF;
  f.section := p ->> 'section';

  -- What may be chosen. One keeps what it is kept as (v) through every new name, so what was logged is read by the new one.
  IF f.key IN ('source', 'status', 'repeat', 'brand', 'products') OR (NOT f.built AND f.kind IN ('one', 'many')) THEN
    IF jsonb_array_length(CASE WHEN jsonb_typeof(p -> 'options') = 'array' THEN p -> 'options' ELSE '[]'::jsonb END) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'From 1 to 100 choices, please.' USING ERRCODE = '22023'; END IF;
    FOR o IN SELECT * FROM jsonb_array_elements(p -> 'options') LOOP
      v_text := regexp_replace(btrim(coalesce(o ->> 'label', '')), '\s+', ' ', 'g');
      IF v_text = '' OR length(v_text) > 70 THEN RAISE EXCEPTION 'Each choice needs a name.' USING ERRCODE = '22023'; END IF;
      IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_list) x WHERE lower(x ->> 'label') = lower(v_text)) THEN RAISE EXCEPTION '% is there twice.', v_text USING ERRCODE = '22023'; END IF;
      SELECT x INTO v_was FROM jsonb_array_elements(f.options) x WHERE x ->> 'v' = o ->> 'v';
      v_v := v_was ->> 'v';
      -- One of the reports' own sources, put back: it is itself again.
      IF v_v IS NULL AND f.key = 'source' THEN v_v := CASE WHEN lower(v_text) = ANY (v_core) THEN lower(v_text) WHEN v_text ~* '^xhs|小红书' THEN 'xhs' END; END IF;
      IF v_v IS NULL OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_list) x WHERE x ->> 'v' = v_v) THEN
        v_v := v_text;
        WHILE EXISTS (SELECT 1 FROM jsonb_array_elements(v_list || f.options) x WHERE x ->> 'v' = v_v) LOOP v_v := v_v || '*'; END LOOP;
      END IF;
      IF f.key = 'source' AND NOT v_v = ANY (v_core) THEN
        v_as := coalesce(o ->> 'as', '');
        IF NOT v_as = ANY (v_core) THEN RAISE EXCEPTION '%: which source do the reports count it with?', v_text USING ERRCODE = '22023'; END IF;
        v_was := jsonb_build_object('v', v_v, 'label', v_text, 'as', v_as);
      ELSE v_was := jsonb_build_object('v', v_v, 'label', v_text); END IF;
      v_list := v_list || (v_was || CASE WHEN o -> 'off' = 'true' THEN '{"off":true}'::jsonb ELSE '{}'::jsonb END);
    END LOOP;
    IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_list) x WHERE NOT x ? 'off') THEN RAISE EXCEPTION 'Leave one choice showing.' USING ERRCODE = '22023'; END IF;
    IF f.key IN ('status', 'repeat') AND (SELECT array_agg(x ->> 'v' ORDER BY x ->> 'v') FROM jsonb_array_elements(v_list) x) IS DISTINCT FROM (SELECT array_agg(x ->> 'v' ORDER BY x ->> 'v') FROM jsonb_array_elements(f.options) x) THEN
      RAISE EXCEPTION 'These choices can be renamed or hidden, not added or deleted: the reports count by them.' USING ERRCODE = '22023';
    END IF;
    IF f.key = 'products' THEN
      SELECT x ->> 'label' INTO v_text FROM jsonb_array_elements(f.options) x WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_list) y WHERE y ->> 'v' = x ->> 'v')
         AND (EXISTS (SELECT 1 FROM showroom_log_products g WHERE g.branch = p_branch AND g.active AND g.category = x ->> 'v') OR EXISTS (SELECT 1 FROM showroom_log_goods(p_branch) g WHERE NOT g.off AND g.category = x ->> 'v')) LIMIT 1;
      IF FOUND THEN RAISE EXCEPTION '% still has products. Hide it, or move or delete them first.', v_text USING ERRCODE = '22023'; END IF;
    END IF;
    f.options := v_list;
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO showroom_log_fields (id, branch, key, built, label, kind, section, options, must, active, sort_order)
    VALUES (f.id, f.branch, f.key, false, f.label, f.kind, f.section, f.options, f.must, f.active, (SELECT coalesce(max(sort_order), 0) + 1 FROM showroom_log_fields WHERE branch = p_branch));
  ELSE
    UPDATE showroom_log_fields SET label = f.label, kind = f.kind, section = f.section, options = f.options, must = f.must, active = f.active, gone = f.gone WHERE id = f.id;
  END IF;
  RETURN f.id;
END $$;

-- The parts of one showroom's form, the whole list as it is to be: added, renamed, put in order, or left out — its fields then go to the
-- part before it. What is asked of a sale has its own, always.
CREATE OR REPLACE FUNCTION public.showroom_log_sections_save(p_branch text, p jsonb)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_was jsonb; v_list jsonb := '[]'; o jsonb; v_text text; v_v text; v_into text;
BEGIN
  PERFORM mkt_need(ARRAY['marketing.manage'], 'The showroom link is set up by Marketing''s managers.');
  PERFORM tab_write_guard(ARRAY['/marketing/showroom'], ARRAY['marketing.manage']);
  PERFORM pg_advisory_xact_lock(hashtext('showroom_log ' || p_branch));
  SELECT sections INTO v_was FROM showroom_log_shops WHERE id = p_branch FOR UPDATE;
  IF v_was IS NULL THEN RAISE EXCEPTION 'No such showroom.' USING ERRCODE = 'P0002'; END IF;
  IF jsonb_typeof(p) IS DISTINCT FROM 'array' OR jsonb_array_length(p) > 20 THEN RAISE EXCEPTION '20 sections at most.' USING ERRCODE = '22023'; END IF;
  FOR o IN SELECT * FROM jsonb_array_elements(p) LOOP
    v_text := regexp_replace(btrim(coalesce(o ->> 'label', '')), '\s+', ' ', 'g');
    IF v_text = '' OR length(v_text) > 60 THEN RAISE EXCEPTION 'A name for the section, please.' USING ERRCODE = '22023'; END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_list) x WHERE lower(x ->> 'label') = lower(v_text)) THEN RAISE EXCEPTION '% is there already.', v_text USING ERRCODE = '22023'; END IF;
    SELECT x ->> 'v' INTO v_v FROM jsonb_array_elements(v_was) x WHERE x ->> 'v' = o ->> 'v' AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_list) y WHERE y ->> 'v' = x ->> 'v');
    v_list := v_list || jsonb_build_object('v', coalesce(v_v, gen_random_uuid()::text), 'label', v_text);
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_list) x WHERE x ->> 'v' = 'sold') THEN RAISE EXCEPTION 'What is asked when they buy keeps its section.' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_list) x WHERE x ->> 'v' <> 'sold') THEN RAISE EXCEPTION 'Leave one section for the visit.' USING ERRCODE = '22023'; END IF;
  FOR o IN SELECT x.r || jsonb_build_object('i', x.i) FROM jsonb_array_elements(v_was) WITH ORDINALITY x(r, i) WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_list) y WHERE y ->> 'v' = x.r ->> 'v') LOOP
    -- The nearest one kept before it, else the first there is.
    SELECT x.r ->> 'v' INTO v_into FROM jsonb_array_elements(v_was) WITH ORDINALITY x(r, i) WHERE x.i < (o ->> 'i')::int AND x.r ->> 'v' <> 'sold' AND EXISTS (SELECT 1 FROM jsonb_array_elements(v_list) y WHERE y ->> 'v' = x.r ->> 'v') ORDER BY x.i DESC LIMIT 1;
    IF v_into IS NULL THEN SELECT x.r ->> 'v' INTO v_into FROM jsonb_array_elements(v_list) WITH ORDINALITY x(r, i) WHERE x.r ->> 'v' <> 'sold' ORDER BY x.i LIMIT 1; END IF;
    UPDATE showroom_log_fields SET section = v_into WHERE branch = p_branch AND section = o ->> 'v';
  END LOOP;
  UPDATE showroom_log_shops SET sections = v_list, updated_at = now() WHERE id = p_branch;
END $$;

CREATE OR REPLACE FUNCTION public.showroom_log_fields_order(p_branch text, p_ids uuid[])
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM mkt_need(ARRAY['marketing.manage'], 'The showroom link is set up by Marketing''s managers.');
  PERFORM tab_write_guard(ARRAY['/marketing/showroom'], ARRAY['marketing.manage']);
  UPDATE showroom_log_fields x SET sort_order = coalesce(array_position(p_ids, x.id), 1000 + x.sort_order) WHERE x.branch = p_branch;
END $$;

-- Off the form and out of the list. One of the reports', or one somebody answered, can be brought back whole: its answers stay.
CREATE OR REPLACE FUNCTION public.showroom_log_field_drop(p_branch text, p_id uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE f showroom_log_fields;
BEGIN
  PERFORM mkt_need(ARRAY['marketing.manage'], 'The showroom link is set up by Marketing''s managers.');
  PERFORM tab_write_guard(ARRAY['/marketing/showroom'], ARRAY['marketing.manage']);
  PERFORM pg_advisory_xact_lock(hashtext('showroom_log ' || p_branch));
  SELECT * INTO f FROM showroom_log_fields WHERE id = p_id AND branch = p_branch FOR UPDATE;
  IF f.id IS NULL THEN RETURN; END IF;
  IF f.key IN ('staff', 'visitOn', 'source', 'status', 'purchaseOn', 'sales') THEN RAISE EXCEPTION 'The reports count by %: it can be renamed and moved, not deleted.', f.label USING ERRCODE = '22023'; END IF;
  IF f.key = 'products' THEN RAISE EXCEPTION '% keeps the categories: hide it instead.', f.label USING ERRCODE = '22023'; END IF;
  IF f.built OR EXISTS (SELECT 1 FROM lead_visits v WHERE v.extra ? f.key) THEN UPDATE showroom_log_fields SET active = false, gone = true WHERE id = f.id;
  ELSE DELETE FROM showroom_log_fields WHERE id = f.id; END IF;
END $$;

-- Added, renamed, hidden or shown.
CREATE OR REPLACE FUNCTION public.showroom_log_staff_save(p_id uuid, p_branch text, p_name text, p_active boolean)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid := p_id; v_was text; v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
BEGIN
  PERFORM mkt_need(ARRAY['marketing.manage'], 'The showroom link is set up by Marketing''s managers.');
  PERFORM tab_write_guard(ARRAY['/marketing/showroom'], ARRAY['marketing.manage']);
  IF v_name = '' OR length(v_name) > 80 THEN RAISE EXCEPTION 'A name, please.' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM showroom_log_staff WHERE branch = p_branch AND lower(name) = lower(v_name) AND id IS DISTINCT FROM p_id AND NOT gone) THEN
    RAISE EXCEPTION '% is on this showroom''s list already.', v_name USING ERRCODE = '22023';
  END IF;
  IF p_id IS NULL THEN
    IF NOT EXISTS (SELECT 1 FROM showroom_log_shops WHERE id = p_branch) THEN RAISE EXCEPTION 'No such showroom.' USING ERRCODE = 'P0002'; END IF;
    -- Deleted once, and back: the same person, with their visits.
    UPDATE showroom_log_staff SET name = v_name, active = true, gone = false, updated_at = now()
     WHERE id = (SELECT id FROM showroom_log_staff WHERE branch = p_branch AND lower(name) = lower(v_name) AND gone ORDER BY updated_at DESC LIMIT 1) RETURNING id INTO v_id;
    IF v_id IS NULL THEN INSERT INTO showroom_log_staff (branch, name) VALUES (p_branch, v_name) RETURNING id INTO v_id; END IF;
  ELSE
    SELECT name INTO v_was FROM showroom_log_staff WHERE id = p_id AND branch = p_branch AND NOT gone FOR UPDATE;
    IF v_was IS NULL THEN RAISE EXCEPTION 'That person is not on the list any more.' USING ERRCODE = 'P0002'; END IF;
    UPDATE showroom_log_staff SET name = v_name, active = coalesce(p_active, active), updated_at = now() WHERE id = p_id;
    -- "Other" keeps many people's visits, each by its own name.
    IF lower(v_was) = 'other' AND v_was <> v_name THEN RAISE EXCEPTION 'Other keeps its name. Add the salesperson instead.' USING ERRCODE = '22023'; END IF;
    -- Their visits go with the new name, those of the sheet too: they are found by it.
    IF v_was <> v_name THEN
      UPDATE lead_visits v SET sales_person = v_name FROM showroom_log_shops b
       WHERE b.id = p_branch AND v.outlet_id = ANY (b.outlet_ids) AND (v.staff_id = p_id OR (v.staff_id IS NULL AND lower(btrim(v.sales_person)) = lower(v_was)));
    END IF;
  END IF;
  IF p_active IS FALSE THEN DELETE FROM showroom_log_sessions WHERE staff_id = v_id; END IF;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.showroom_log_staff_drop(p_branch text, p_id uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM mkt_need(ARRAY['marketing.manage'], 'The showroom link is set up by Marketing''s managers.');
  PERFORM tab_write_guard(ARRAY['/marketing/showroom'], ARRAY['marketing.manage']);
  DELETE FROM showroom_log_sessions WHERE staff_id = (SELECT id FROM showroom_log_staff WHERE id = p_id AND branch = p_branch);
  IF EXISTS (SELECT 1 FROM lead_visits WHERE staff_id = p_id) THEN UPDATE showroom_log_staff SET active = false, gone = true, updated_at = now() WHERE id = p_id AND branch = p_branch;
  ELSE DELETE FROM showroom_log_staff WHERE id = p_id AND branch = p_branch; END IF;
END $$;

-- What was logged under it keeps its name.
CREATE OR REPLACE FUNCTION public.showroom_log_product_drop(p_branch text, p_id uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM mkt_need(ARRAY['marketing.manage'], 'The showroom link is set up by Marketing''s managers.');
  PERFORM tab_write_guard(ARRAY['/marketing/showroom'], ARRAY['marketing.manage']);
  DELETE FROM showroom_log_products WHERE id = p_id AND branch = p_branch;
END $$;

-- One of Marketing › Product, offered in this showroom or not. Its name and whether it is on at all are said there.
CREATE OR REPLACE FUNCTION public.showroom_log_good_set(p_branch text, p_key text, p_on boolean)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM mkt_need(ARRAY['marketing.manage'], 'The showroom link is set up by Marketing''s managers.');
  PERFORM tab_write_guard(ARRAY['/marketing/showroom'], ARRAY['marketing.manage']);
  IF NOT EXISTS (SELECT 1 FROM showroom_log_goods(p_branch) g WHERE g.key = p_key) THEN RAISE EXCEPTION 'That product is not on in Marketing''s Product any more.' USING ERRCODE = 'P0002'; END IF;
  UPDATE showroom_log_shops SET goods_off = array_remove(goods_off, p_key) || CASE WHEN p_on THEN '{}'::text[] ELSE ARRAY[p_key] END, updated_at = now() WHERE id = p_branch;
END $$;

CREATE OR REPLACE FUNCTION public.showroom_log_product_save(p_id uuid, p_branch text, p_name text, p_active boolean, p_category text)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid := p_id; v_name text := regexp_replace(btrim(replace(coalesce(p_name, ''), ',', ' ')), '\s+', ' ', 'g');
BEGIN
  PERFORM mkt_need(ARRAY['marketing.manage'], 'The showroom link is set up by Marketing''s managers.');
  PERFORM tab_write_guard(ARRAY['/marketing/showroom'], ARRAY['marketing.manage']);
  IF v_name = '' OR length(v_name) > 80 THEN RAISE EXCEPTION 'A name, please.' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM showroom_log_fields x, jsonb_array_elements(x.options) o WHERE x.branch = p_branch AND x.key = 'products' AND o ->> 'v' = p_category)
     AND NOT EXISTS (SELECT 1 FROM showroom_log_products WHERE id = p_id AND category = p_category AND (NOT active OR NOT p_active)) THEN RAISE EXCEPTION 'Which category?' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM showroom_log_products WHERE branch = p_branch AND lower(name) = lower(v_name) AND id IS DISTINCT FROM p_id)
     OR EXISTS (SELECT 1 FROM showroom_log_goods(p_branch) g WHERE lower(g.name) = lower(v_name)) THEN
    RAISE EXCEPTION '% is on this showroom''s list already.', v_name USING ERRCODE = '22023';
  END IF;
  IF p_id IS NULL THEN
    IF NOT EXISTS (SELECT 1 FROM showroom_log_shops WHERE id = p_branch) THEN RAISE EXCEPTION 'No such showroom.' USING ERRCODE = 'P0002'; END IF;
    INSERT INTO showroom_log_products (branch, name, category, sort_order)
    VALUES (p_branch, v_name, p_category, (SELECT coalesce(max(sort_order), 0) + 1 FROM showroom_log_products WHERE branch = p_branch)) RETURNING id INTO v_id;
  ELSE
    -- What was asked for keeps the name it was logged under.
    UPDATE showroom_log_products SET name = v_name, category = p_category, active = coalesce(p_active, active) WHERE id = p_id AND branch = p_branch;
    IF NOT FOUND THEN RAISE EXCEPTION 'That product is not on the list any more.' USING ERRCODE = 'P0002'; END IF;
  END IF;
  RETURN v_id;
END $$;

REVOKE ALL ON FUNCTION public.showroom_log_admin(), public.showroom_log_link_new(text), public.showroom_log_shop_set(text, text),
  public.showroom_log_staff_save(uuid, text, text, boolean), public.showroom_log_product_save(uuid, text, text, boolean, text),
  public.showroom_log_customers(text), public.showroom_log_shop_add(uuid, text, text[], text, text), public.showroom_log_shop_connect(text, text, text), public.showroom_log_shop_name(text, text), public.showroom_log_shop_drop(text), public.showroom_log_field_save(uuid, text, jsonb), public.showroom_log_fields_order(text, uuid[]), public.showroom_log_field_drop(text, uuid),
  public.showroom_log_sections_save(text, jsonb), public.showroom_log_staff_drop(text, uuid), public.showroom_log_product_drop(text, uuid), public.showroom_log_good_set(text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.showroom_log_admin(), public.showroom_log_link_new(text), public.showroom_log_shop_set(text, text),
  public.showroom_log_staff_save(uuid, text, text, boolean), public.showroom_log_product_save(uuid, text, text, boolean, text),
  public.showroom_log_customers(text), public.showroom_log_shop_add(uuid, text, text[], text, text), public.showroom_log_shop_connect(text, text, text), public.showroom_log_shop_name(text, text), public.showroom_log_shop_drop(text), public.showroom_log_field_save(uuid, text, jsonb), public.showroom_log_fields_order(text, uuid[]), public.showroom_log_field_drop(text, uuid),
  public.showroom_log_sections_save(text, jsonb), public.showroom_log_staff_drop(text, uuid), public.showroom_log_product_drop(text, uuid), public.showroom_log_good_set(text, text, boolean) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
