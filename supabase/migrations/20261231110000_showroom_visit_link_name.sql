-- A showroom's visit link goes by its name: /marketing/showroom/kelanajaya, /marketing/showroom/2990pj (the owner, 2026-12-31: "不用，就名字就好").
-- The address can be guessed, and nothing else is asked for (no password, the owner's word of 2026-12-30): so the link says a customer's
-- phone by its last four alone, and the whole of it stays with Marketing › Showroom Link. The first addresses (/v/v-…) go on working.
-- And a link that counts from a day to come is open before it, to practise on (the owner: "现在就能打开，只是计算的时候 1/1 开始，我需要先让sales
-- team 学会用"). What is logged till then is kept as deleted from the start, which no report, no page of Lead View and no sheet's reader
-- takes up, and marked `practice`: the link alone shows it, and shows nothing else, no customer of the sheet's to change by mistake.
BEGIN;

CREATE OR REPLACE FUNCTION pg_temp.swap_n(p_sig regprocedure, p_old text, p_new text, p_times integer DEFAULT 1)
RETURNS void LANGUAGE plpgsql AS $fn$
DECLARE
  v_src text := (SELECT prosrc FROM pg_proc WHERE oid = p_sig);
  v_n   integer;
BEGIN
  IF strpos(v_src, p_new) > 0 THEN RETURN; END IF;
  v_n := (length(v_src) - length(replace(v_src, p_old, ''))) / length(p_old);
  IF v_n <> p_times THEN
    RAISE EXCEPTION '%: its statement is there % times, not % — production changed since this migration was written', p_sig, v_n, p_times;
  END IF;
  EXECUTE replace(pg_get_functiondef(p_sig), p_old, p_new);
END
$fn$;

-- ── Its name in the address ──
ALTER TABLE public.showroom_log_link ADD COLUMN IF NOT EXISTS slug text UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) BETWEEN 2 AND 40);

-- "Carress Kelana Jaya" is kelanajaya, "2990s PJ" 2990pj; taken, or with no letter of these in it: the next number.
CREATE OR REPLACE FUNCTION public.showroom_log_slug(p_name text)
RETURNS text LANGUAGE plpgsql STABLE SET search_path = public AS $$
DECLARE v text := left(regexp_replace(regexp_replace(regexp_replace(lower(coalesce(p_name, '')), '^\s*carress?\M', ''), '2990''?s', '2990', 'g'), '[^a-z0-9]', '', 'g'), 36); v_try text; n int := 1;
BEGIN
  IF length(v) < 2 THEN v := 'showroom' || v; END IF;
  v_try := v;
  WHILE EXISTS (SELECT 1 FROM showroom_log_link WHERE slug = v_try) LOOP n := n + 1; v_try := v || '-' || n; END LOOP;
  RETURN v_try;
END $$;
REVOKE ALL ON FUNCTION public.showroom_log_slug(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.showroom_log_slug(text) TO service_role;

-- A link made with its showroom has one at once. A showroom renamed later keeps its address: it was given out.
CREATE OR REPLACE FUNCTION public.showroom_log_link_named()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.slug IS NULL THEN NEW.slug := showroom_log_slug((SELECT name FROM showroom_log_shops WHERE id = NEW.branch)); END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.showroom_log_link_named() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS showroom_log_link_named ON public.showroom_log_link;
CREATE TRIGGER showroom_log_link_named BEFORE INSERT ON public.showroom_log_link FOR EACH ROW EXECUTE FUNCTION public.showroom_log_link_named();

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT l.branch, s.name FROM showroom_log_link l JOIN showroom_log_shops s ON s.id = l.branch WHERE l.slug IS NULL ORDER BY s.sort_order, s.id LOOP
    UPDATE showroom_log_link SET slug = CASE r.branch WHEN 'CKJ' THEN 'kelanajaya' WHEN 'PJ' THEN '2990pj' ELSE showroom_log_slug(r.name) END WHERE branch = r.branch;
  END LOOP;
END $$;
ALTER TABLE public.showroom_log_link ALTER COLUMN slug SET NOT NULL;

-- ── Before its first day: practice ──
ALTER TABLE public.lead_visits ADD COLUMN IF NOT EXISTS practice boolean NOT NULL DEFAULT false;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lead_visits_practice' AND conrelid = 'public.lead_visits'::regclass) THEN
    ALTER TABLE public.lead_visits ADD CONSTRAINT lead_visits_practice CHECK (NOT practice OR deleted_at IS NOT NULL);
  END IF;
END $$;
CREATE OR REPLACE FUNCTION public.showroom_log_practice(p_branch text)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT coalesce((SELECT log = 'link' AND link_from > (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date FROM showroom_log_shops WHERE id = p_branch), false)
$$;
REVOKE ALL ON FUNCTION public.showroom_log_practice(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.showroom_log_practice(text) TO service_role;
SELECT pg_temp.swap_n('public.showroom_log_mine(public.lead_visits,public.showroom_log_staff,uuid[])'::regprocedure, $q$v.deleted_at IS NULL AND$q$, $q$(v.deleted_at IS NULL OR v.practice) AND$q$);
SELECT pg_temp.swap_n('public.showroom_log_sales(public.showroom_log_staff,uuid[],date)'::regprocedure,
  $q$v.deleted_at IS NULL AND$q$, $q$(v.deleted_at IS NULL OR v.practice) AND v.practice = (SELECT showroom_log_practice(s.branch)) AND$q$, 4);
SELECT pg_temp.swap_n('public.showroom_log_team(text)'::regprocedure,
  $q$x.deleted_at IS NULL AND$q$, $q$(x.deleted_at IS NULL OR x.practice) AND x.practice = (SELECT showroom_log_practice(v_branch)) AND$q$);
SELECT pg_temp.swap_n('public.showroom_log_home(text,text)'::regprocedure,
  $q$WHERE v.outlet_id = ANY (b.outlet_ids) AND v.visit_on$q$, $q$WHERE v.practice = (SELECT showroom_log_practice(b.id)) AND v.outlet_id = ANY (b.outlet_ids) AND v.visit_on$q$);
SELECT pg_temp.swap_n('public.showroom_log_home(text,text)'::regprocedure,
  $q$'from', greatest(b.link_from, v_today - 14)$q$, $q$'from', greatest(CASE WHEN b.link_from <= v_today THEN b.link_from END, v_today - 14)$q$);
SELECT pg_temp.swap_n('public.showroom_log_save(text,text,uuid,jsonb)'::regprocedure, x.a, x.b) FROM (VALUES
  ($q$  v_who showroom_log_staff;$q$, $q$  v_practice boolean := showroom_log_practice(s.branch);
  v_who showroom_log_staff;$q$),
  ($q$v_old.id IS NOT NULL AND v_old.deleted_at IS NULL AND$q$, $q$v_old.id IS NOT NULL AND (v_old.deleted_at IS NULL OR v_old.practice) AND v_old.practice = v_practice AND$q$),
  ($q$AND NOT showroom_log_mine(v_old, s, b.outlet_ids) THEN$q$, $q$AND NOT (v_old.practice = v_practice AND showroom_log_mine(v_old, s, b.outlet_ids)) THEN$q$),
  ($q$  IF v_day < b.link_from AND$q$, $q$  IF NOT v_practice AND v_day < b.link_from AND$q$),
  ($q$v.id <> p_id AND v.deleted_at IS NULL LIMIT 1;$q$, $q$v.id <> p_id AND (v.deleted_at IS NULL OR v.practice) AND v.practice = v_practice LIMIT 1;$q$),
  ($q$INSERT INTO lead_visits (id, outlet_id, visit_on, staff_id, created_by_name) VALUES (p_id, v_outlet, v_day, v_who.id, left(s.name || ' (showroom link)', 80));$q$,
   $q$INSERT INTO lead_visits (id, outlet_id, visit_on, staff_id, created_by_name, practice, deleted_at) VALUES (p_id, v_outlet, v_day, v_who.id, left(s.name || ' (showroom link)', 80), v_practice, CASE WHEN v_practice THEN now() END);$q$),
  ($q$contact_id = CASE WHEN length(v_phone) >= 9 THEN$q$, $q$contact_id = CASE WHEN length(v_phone) >= 9 AND NOT v_practice THEN$q$)) x(a, b);

-- Every function of the link asks this one, so each takes either address. Open from the switch on: before its first day, to practise.
CREATE OR REPLACE FUNCTION public.showroom_log_open(p_code text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT b.id FROM showroom_log_link l JOIN showroom_log_shops b ON b.id = l.branch AND b.log = 'link' WHERE l.code = p_code OR l.slug = lower(p_code)
$$;
CREATE OR REPLACE FUNCTION public.showroom_log_page(p_code text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((
    SELECT jsonb_strip_nulls(jsonb_build_object('on', true, 'practice', CASE WHEN showroom_log_practice(b.id) THEN b.link_from END)) || jsonb_build_object('shop', jsonb_build_object('id', b.id, 'name', b.name, 'house', (SELECT x.name FROM lead_brands x WHERE x.id = b.brand), 'staff', coalesce((
             SELECT jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name) ORDER BY lower(s.name) = 'other', s.name)
               FROM showroom_log_staff s WHERE s.branch = b.id AND s.active), '[]'::jsonb)))
      FROM showroom_log_shops b WHERE b.id = showroom_log_open(p_code)), jsonb_build_object('on', false))
$$;
SELECT pg_temp.swap_n('public.showroom_log_admin()'::regprocedure,
  $q$'code', (SELECT l.code FROM showroom_log_link l WHERE l.branch = b.id),$q$,
  $q$'code', (SELECT l.code FROM showroom_log_link l WHERE l.branch = b.id), 'slug', (SELECT l.slug FROM showroom_log_link l WHERE l.branch = b.id),$q$);

-- Another address: both of the old ones stop, and whoever was in chooses their name again.
DROP FUNCTION IF EXISTS public.showroom_log_link_new(text);
CREATE OR REPLACE FUNCTION public.showroom_log_link_name(p_branch text, p_slug text)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE v text := lower(btrim(coalesce(p_slug, '')));
BEGIN
  PERFORM mkt_need(ARRAY['marketing.manage'], 'The showroom link is set up by Marketing''s managers.');
  PERFORM tab_write_guard(ARRAY['/marketing/showroom'], ARRAY['marketing.manage']);
  IF v !~ '^[a-z0-9]+(-[a-z0-9]+)*$' OR length(v) NOT BETWEEN 2 AND 40 THEN RAISE EXCEPTION 'Letters, numbers and - alone, 2 to 40 of them.' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM showroom_log_link WHERE slug = v AND branch <> p_branch) THEN RAISE EXCEPTION '% is another branch''s link.', v USING ERRCODE = '22023'; END IF;
  UPDATE showroom_log_link SET slug = v, code = showroom_log_code(), updated_at = now() WHERE branch = p_branch;
  IF NOT FOUND THEN RAISE EXCEPTION 'No such showroom.' USING ERRCODE = 'P0002'; END IF;
  DELETE FROM showroom_log_sessions x USING showroom_log_staff s WHERE s.id = x.staff_id AND s.branch = p_branch;
END $$;
REVOKE ALL ON FUNCTION public.showroom_log_link_name(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.showroom_log_link_name(text, text) TO authenticated;

-- ── A phone on the link: its last four ──
CREATE OR REPLACE FUNCTION public.showroom_log_phone(p text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$ SELECT CASE WHEN length(p) > 4 THEN '•••• ' || right(p, 4) ELSE coalesce(p, '') END $$;
REVOKE ALL ON FUNCTION public.showroom_log_phone(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.showroom_log_phone(text) TO service_role;
SELECT pg_temp.swap_n('public.showroom_log_visit_json(public.lead_visits)'::regprocedure, $q$'phone', v.phone,$q$, $q$'phone', showroom_log_phone(v.phone),$q$);
-- The managers' table says it whole.
SELECT pg_temp.swap_n('public.showroom_log_customers(text)'::regprocedure, $q$jsonb_agg(showroom_log_visit_json(x) ORDER$q$, $q$jsonb_agg(showroom_log_visit_json(x) || jsonb_build_object('phone', x.phone) ORDER$q$);
-- Sent back as it was shown: the number it has.
SELECT pg_temp.swap_n('public.showroom_log_save(text,text,uuid,jsonb)'::regprocedure,
  $q$  IF NOT v_on ? 'phone' THEN v_phone := coalesce(v_old.phone, '');$q$,
  $q$  IF NOT v_on ? 'phone' OR (length(v_old.phone) > 4 AND p ->> 'phone' = showroom_log_phone(v_old.phone)) THEN v_phone := coalesce(v_old.phone, '');$q$);

NOTIFY pgrst, 'reload schema';
COMMIT;
