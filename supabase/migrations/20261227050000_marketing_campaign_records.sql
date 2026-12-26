-- 20261227050000_marketing_campaign_records.sql
-- 2026-12-27 — Marketing View v2, Campaign (docs/design_handoff_marketing_view_v2/notes/10, 19).
--
-- A promotion, a launch, a fair is a record with an ID of its own: whose, what kind, its theme, on which products, what the
-- customer gets, from which day to which, its photos. It stands alone or is linked to tasks and to minutes. Every fact is a
-- field of its own, never one large text, so an AI reads it as it stands (Loo, 26 Dec 2026: "这个 Campaign 是要能够让 AI
-- 认读到的").
--
--   mkt_campaigns        CMP-<CO>-<YYMM>-<NNN>, numbered in the office's month it was made; its company stays.
--   mkt_campaign_files   its photos, films and files: its own, sent under campaign/ in the bucket `marketing`, each with a
--                        small picture beside it, or one of the Library's (the Library keeps the one copy)
--   mkt_campaign_links   the tasks and the minutes it is linked to, each once
--
-- It never changes a price: vouchers and gifts that work at the till are made in the POS. Here is what was planned.
-- mkt_projects.campaign_from / campaign_until (24 Oct) is another thing — a product project's run period — and stays.
--
-- For everybody in Marketing: mkt_campaign_list, mkt_campaign, mkt_campaign_kit (View); mkt_campaign_save (Create for a
-- new one, Edit for a change — only what is sent, on the version it was read: PT409; a new one brings the id its window gave
-- it, so that Create pressed again finds the campaign it made), mkt_campaign_link (Create or Edit), mkt_campaign_delete /
-- _restore (as a task's: whoever made it, or a manager; Undo within the hour).
--
-- One live function changes, by one statement swapped in PRODUCTION's body (read 2026-12-27, md5(prosrc) without its CRs):
--   mkt_lib_unfiled(text)   3b6d3f9a7d70a357cfc380109f16f8c0   a campaign's file is filed: its sender cannot take it back
-- Safe to run twice. PGlite: tests/member-sql/validate-marketing-campaign-records.mjs.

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

-- ── The tables ──────────────────────────────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.mkt_campaigns (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code          text NOT NULL UNIQUE CHECK (code ~ '^CMP-[A-Z0-9]{2,6}-[0-9]{4}-[0-9]{3,}$'),
  subsidiary_id uuid NOT NULL REFERENCES public.mkt_subsidiaries(id),
  kind          text NOT NULL CHECK (kind IN ('promotion', 'launch', 'fair', 'festive', 'branding')),
  name          text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
  theme         text NOT NULL DEFAULT '' CHECK (length(theme) <= 120),
  products      jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(products) = 'array'),
  offers        jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(offers) = 'array'),
  starts_on     date NOT NULL,
  ends_on       date NOT NULL,
  rev           integer NOT NULL DEFAULT 1,
  created_by    uuid REFERENCES public.users(id),
  by_name       text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_by    uuid REFERENCES public.users(id),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz,
  deleted_by    uuid REFERENCES public.users(id),
  CHECK (ends_on >= starts_on)
);
CREATE INDEX IF NOT EXISTS mkt_campaigns_days ON public.mkt_campaigns (ends_on, starts_on) WHERE deleted_at IS NULL;
COMMENT ON TABLE public.mkt_campaigns IS 'Marketing''s campaigns: a promotion, a launch, a fair of one company, with its days, products and offers (2026-12-27).';
COMMENT ON COLUMN public.mkt_campaigns.products IS '[{ id, name, cat }]: id = model:<ERP product model>, all, all:<kind>, or none for one typed by name; name = as it was then.';
COMMENT ON COLUMN public.mkt_campaigns.offers IS '[{ id, kind, text, value, stock, min }]: id = its own, kept for good (a comment stands on it); value in RM, stock and min for a voucher.';

CREATE TABLE IF NOT EXISTS public.mkt_campaign_files (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.mkt_campaigns(id) ON DELETE CASCADE,
  lib_file_id uuid REFERENCES public.mkt_lib_files(id) ON DELETE CASCADE,
  path        text UNIQUE CHECK (path ~ '^campaign/[0-9a-f-]{36}/[^/]+$'),
  preview     text UNIQUE CHECK (preview ~ '^campaign/[0-9a-f-]{36}/[^/]+$'),
  name        text CHECK (length(btrim(name)) BETWEEN 1 AND 200),
  size        bigint NOT NULL DEFAULT 0 CHECK (size >= 0),
  mime        text NOT NULL DEFAULT '',
  created_by  uuid REFERENCES public.users(id),
  by_name     text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  -- In the order they were put on: several arrive in one save.
  seq         bigint GENERATED ALWAYS AS IDENTITY,
  -- One of the two: a file of its own, or the Library's.
  CHECK ((lib_file_id IS NULL) = (path IS NOT NULL)),
  UNIQUE (campaign_id, lib_file_id)
);
CREATE INDEX IF NOT EXISTS mkt_campaign_files_lib ON public.mkt_campaign_files (lib_file_id) WHERE lib_file_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.mkt_campaign_links (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.mkt_campaigns(id) ON DELETE CASCADE,
  project_id  uuid REFERENCES public.mkt_projects(id) ON DELETE CASCADE,
  minutes_id  uuid REFERENCES public.mkt_minutes(id) ON DELETE CASCADE,
  created_by  uuid REFERENCES public.users(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  seq         bigint GENERATED ALWAYS AS IDENTITY,
  CHECK ((project_id IS NULL) <> (minutes_id IS NULL)),
  UNIQUE (campaign_id, project_id),
  UNIQUE (campaign_id, minutes_id)
);
CREATE INDEX IF NOT EXISTS mkt_campaign_links_project ON public.mkt_campaign_links (project_id) WHERE project_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS mkt_campaign_links_minutes ON public.mkt_campaign_links (minutes_id) WHERE minutes_id IS NOT NULL;

ALTER TABLE public.mkt_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mkt_campaign_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mkt_campaign_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mkt_campaigns, public.mkt_campaign_files, public.mkt_campaign_links FROM PUBLIC, anon, authenticated;

SELECT public.audit_register('mkt_campaigns', 'Marketing campaigns', 'Marketing', '{marketing}', 'all', p_keys => '{id}', p_labels => '{name}',
  p_ignore => '{rev,updated_at,updated_by}', p_diff => true);
SELECT public.audit_register('mkt_campaign_files', 'Marketing campaign files', 'Marketing', '{marketing}', 'all', p_keys => '{id}', p_labels => '{name}');
SELECT public.audit_register('mkt_campaign_links', 'Marketing campaign links', 'Marketing', '{marketing}', 'all', p_keys => '{id}', p_labels => '{campaign_id}');

-- ── Its files: sent under campaign/, read by Marketing, filed once a campaign names them ─────────────────────────────

DROP POLICY IF EXISTS mkt_campaign_files_upload ON public.file_objects;
CREATE POLICY mkt_campaign_files_upload ON public.file_objects FOR INSERT TO authenticated
  WITH CHECK ((bucket_id = 'marketing'::text) AND ((storage.foldername(name))[1] = 'campaign'::text)
    AND (SELECT public.has_any_action(ARRAY['marketing.create'::text, 'marketing.edit'::text])));

SELECT pg_temp.swap_check('public.mkt_lib_unfiled(text)',
$q$NOT EXISTS (SELECT 1 FROM public.mkt_lib_files f$q$,
$q$NOT EXISTS (SELECT 1 FROM public.mkt_campaign_files cf WHERE p_name IN (cf.path, cf.preview))
     AND NOT EXISTS (SELECT 1 FROM public.mkt_lib_files f$q$);

-- ── Helpers (nobody's to call) ──────────────────────────────────────────────────────────────────────────────────────

-- The next ID of a company in the office's month: CMP-CAR-2612-001. Deleted ones keep theirs.
CREATE OR REPLACE FUNCTION public.mkt_campaign_code(p_co text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_ym text := to_char((now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date, 'YYMM');
  v_n  integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('mkt_track:CMP-' || p_co || '-' || v_ym));
  SELECT coalesce(max(split_part(c.code, '-', 4)::integer), 0) + 1 INTO v_n
    FROM public.mkt_campaigns c
   WHERE split_part(c.code, '-', 2) = p_co AND split_part(c.code, '-', 3) = v_ym;
  RETURN 'CMP-' || p_co || '-' || v_ym || '-' || lpad(v_n::text, greatest(3, length(v_n::text)), '0');
END
$fn$;

-- On which products: one model of the ERP's, a whole kind, everything, or a name typed — each once, with its name as it is now.
CREATE OR REPLACE FUNCTION public.mkt_campaign_products(p jsonb)
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
DECLARE
  v_out  jsonb := '[]'::jsonb;
  v_seen text[] := '{}';
  x      jsonb;
  v_id   text;
  v_name text;
  v_key  text;
BEGIN
  IF jsonb_typeof(p) IS DISTINCT FROM 'array' OR jsonb_array_length(p) > 100 THEN
    RAISE EXCEPTION 'At most 100 products.' USING ERRCODE = '22023';
  END IF;
  FOR x IN SELECT e FROM jsonb_array_elements(p) e LOOP
    v_id := nullif(x ->> 'id', '');
    v_name := btrim(regexp_replace(coalesce(x ->> 'name', ''), '\s+', ' ', 'g'));
    IF v_id IS NOT NULL AND v_id !~ '^(model:[0-9a-f-]{36}|all|all:[A-Z_]{2,40})$' THEN
      RAISE EXCEPTION 'Pick the products from the list, or type their names.' USING ERRCODE = '22023';
    END IF;
    IF length(v_name) NOT BETWEEN 1 AND 120 THEN
      RAISE EXCEPTION 'A product''s name is 1 to 120 characters.' USING ERRCODE = '22023';
    END IF;
    v_key := coalesce(v_id, 'name:' || lower(v_name));
    CONTINUE WHEN v_key = ANY (v_seen);
    v_seen := v_seen || v_key;
    v_out := v_out || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('id', v_id, 'name', v_name,
               'cat', nullif(left(btrim(coalesce(x ->> 'cat', '')), 40), ''))));
  END LOOP;
  RETURN v_out;
END
$fn$;

-- What the customer gets, any number. Each keeps the id it was given for good: a comment on it stays with it.
CREATE OR REPLACE FUNCTION public.mkt_campaign_offers(p jsonb)
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
DECLARE
  v_out  jsonb := '[]'::jsonb;
  v_seen text[] := '{}';
  x      jsonb;
  v_id   text;
  v_text text;
  v_k    text;
BEGIN
  IF jsonb_typeof(p) IS DISTINCT FROM 'array' OR jsonb_array_length(p) > 30 THEN
    RAISE EXCEPTION 'At most 30 offers.' USING ERRCODE = '22023';
  END IF;
  FOR x IN SELECT e FROM jsonb_array_elements(p) e LOOP
    v_id := coalesce(x ->> 'id', '');
    IF v_id !~ '^[a-z0-9]{1,24}$' OR v_id = ANY (v_seen) THEN
      RAISE EXCEPTION 'Each offer has an id of its own.' USING ERRCODE = '22023';
    END IF;
    v_seen := v_seen || v_id;
    IF coalesce(x ->> 'kind', '') NOT IN ('discount', 'gift', 'voucher', 'other') THEN
      RAISE EXCEPTION 'An offer is a discount, a gift, a voucher or something else.' USING ERRCODE = '22023';
    END IF;
    v_text := btrim(regexp_replace(coalesce(x ->> 'text', ''), '\s+', ' ', 'g'));
    IF length(v_text) > 120 THEN
      RAISE EXCEPTION 'An offer: at most 120 characters.' USING ERRCODE = '22023';
    END IF;
    FOREACH v_k IN ARRAY ARRAY['value', 'stock', 'min'] LOOP
      IF coalesce(x ->> v_k, '') !~ (CASE v_k WHEN 'min' THEN '^[0-9]{0,3}$' ELSE '^[0-9]{0,7}$' END) THEN
        RAISE EXCEPTION 'A voucher: its value in whole RM, how many, and how many items an order needs.' USING ERRCODE = '22023';
      END IF;
    END LOOP;
    v_out := v_out || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('id', v_id, 'kind', x ->> 'kind', 'text', v_text,
               'value', nullif(x ->> 'value', '')::integer, 'stock', nullif(x ->> 'stock', '')::integer, 'min', nullif(x ->> 'min', '')::integer)));
  END LOOP;
  RETURN v_out;
END
$fn$;

-- A manager deletes any; whoever made a campaign theirs — as mkt_may_delete says of a task.
CREATE OR REPLACE FUNCTION public.mkt_campaign_mine(p_made_by uuid)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN coalesce(public.has_any_action(ARRAY['marketing.manage']), false)
      OR (auth.uid() IS NOT NULL AND p_made_by IS NOT DISTINCT FROM auth.uid()
          AND coalesce(public.has_any_action(ARRAY['marketing.create', 'marketing.edit']), false));
END
$fn$;

-- One campaign, whole: its facts, its files, the tasks and the minutes it is linked to — a task with its stages, as the
-- board says them, so a page reckons where it stands (mkt_board leaves out what was finished over 60 days ago).
CREATE OR REPLACE FUNCTION public.mkt_campaign_whole(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN (
    SELECT jsonb_build_object(
      'id', c.id, 'code', c.code, 'sub', s.id, 'co', jsonb_build_object('code', s.code, 'name', s.name), 'kind', c.kind, 'name', c.name, 'theme', c.theme,
      'products', c.products, 'offers', c.offers, 'from', c.starts_on, 'until', c.ends_on, 'rev', c.rev, 'by', c.by_name,
      'madeAt', c.created_at, 'updatedAt', c.updated_at, 'mine', public.mkt_campaign_mine(c.created_by),
      'today', (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date,
      'files', coalesce((SELECT jsonb_agg(jsonb_build_object('id', f.id, 'lib', f.lib_file_id, 'name', coalesce(l.name, f.name), 'path', coalesce(l.path, f.path),
                                            'preview', f.preview, 'size', coalesce(l.size, f.size), 'mime', coalesce(l.mime, f.mime), 'by', f.by_name, 'at', f.created_at)
                                          ORDER BY f.seq)
                           FROM public.mkt_campaign_files f
                           -- The Library's: not while it, or its folder, is in the bin (as mkt_task_library).
                           LEFT JOIN public.mkt_lib_files l ON l.id = f.lib_file_id
                           LEFT JOIN public.mkt_lib_folders d ON d.id = l.folder_id
                          WHERE f.campaign_id = c.id AND l.trashed_at IS NULL AND d.trashed_at IS NULL), '[]'::jsonb),
      'tasks', coalesce((SELECT jsonb_agg(jsonb_build_object('id', p.id, 'trackId', p.track_id, 'kind', p.kind, 'sub', p.subsidiary_id, 'title', p.title, 'status', p.status,
                                            'cur', p.cur, 'series', p.series_id, 'run', p.run_no, 'parent', p.parent_id, 'owner', p.owner_staff,
                                            'recur', CASE WHEN p.kind = 'recurring' AND p.series_id IS NULL THEN p.recur END,
                                            'startsOn', p.starts_on, 'dueOn', p.due_on, 'createdAt', p.created_at, 'updatedAt', p.updated_at, 'doneAt', p.done_at,
                                            'stages', coalesce((SELECT jsonb_agg(jsonb_build_object('project', g.project_id, 'idx', g.idx, 'name', g.name, 'owner', g.owner_staff,
                                                                                   'who', public.mkt_staff_name(g.owner_staff), 'status', g.status, 'dueOn', g.due_on,
                                                                                   'enteredAt', g.entered_at, 'acceptedAt', g.accepted_at, 'startedAt', g.started_at, 'doneAt', g.done_at)
                                                                                 ORDER BY g.idx)
                                                                  FROM public.mkt_stages g WHERE g.project_id = p.id), '[]'::jsonb))
                                          ORDER BY k.seq)
                           FROM public.mkt_campaign_links k JOIN public.mkt_projects p ON p.id = k.project_id AND p.deleted_at IS NULL
                          WHERE k.campaign_id = c.id), '[]'::jsonb),
      'minutes', coalesce((SELECT jsonb_agg(jsonb_build_object('id', m.id, 'code', m.code, 'title', m.title, 'status', m.status, 'project', p.id, 'trackId', p.track_id)
                                            ORDER BY k.seq)
                             FROM public.mkt_campaign_links k JOIN public.mkt_minutes m ON m.id = k.minutes_id
                             LEFT JOIN public.mkt_projects p ON p.id = m.project_id
                            WHERE k.campaign_id = c.id AND p.deleted_at IS NULL), '[]'::jsonb))
      FROM public.mkt_campaigns c JOIN public.mkt_subsidiaries s ON s.id = c.subsidiary_id
     WHERE c.id = p_id AND c.deleted_at IS NULL);
END
$fn$;

-- ── Read ────────────────────────────────────────────────────────────────────────────────────────────────────────────

-- The campaigns that run on any of these days — either end left out: from then on, up to then; both: every one there is.
CREATE OR REPLACE FUNCTION public.mkt_campaign_list(p_from date DEFAULT NULL, p_to date DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
  -- mkt_campaign_mine's answer for every row, asked once.
  v_all   boolean;
  v_own   boolean;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  v_all := coalesce(public.has_any_action(ARRAY['marketing.manage']), false);
  v_own := v_all OR coalesce(public.has_any_action(ARRAY['marketing.create', 'marketing.edit']), false);
  RETURN jsonb_build_object('today', v_today, 'rows', coalesce((
    SELECT jsonb_agg(jsonb_build_object(
             'id', c.id, 'code', c.code, 'sub', s.id, 'co', jsonb_build_object('code', s.code, 'name', s.name), 'kind', c.kind, 'name', c.name, 'theme', c.theme,
             'from', c.starts_on, 'until', c.ends_on, 'ended', c.ends_on < v_today, 'by', c.by_name, 'madeAt', c.created_at,
             'mine', v_all OR (v_own AND coalesce(c.created_by = auth.uid(), false)), 'products', c.products, 'offers', c.offers,
             'tasks', coalesce(k.tasks, '[]'::jsonb), 'minutes', coalesce(k.minutes, '[]'::jsonb),
             -- Up to four of its pictures, the small ones, for whoever points at it.
             'pics', coalesce((SELECT jsonb_agg(x.at ORDER BY x.seq)
                                 FROM (SELECT f.seq, coalesce(f.preview, f.path, l.path) AS at
                                         FROM public.mkt_campaign_files f LEFT JOIN public.mkt_lib_files l ON l.id = f.lib_file_id
                                         LEFT JOIN public.mkt_lib_folders d ON d.id = l.folder_id
                                        WHERE f.campaign_id = c.id AND l.trashed_at IS NULL AND d.trashed_at IS NULL
                                          AND (f.preview IS NOT NULL OR coalesce(l.mime, f.mime) LIKE 'image/%')
                                        ORDER BY f.seq LIMIT 4) x), '[]'::jsonb))
           ORDER BY c.starts_on, c.code)
      FROM public.mkt_campaigns c
      JOIN public.mkt_subsidiaries s ON s.id = c.subsidiary_id
      LEFT JOIN LATERAL (SELECT jsonb_agg(l.project_id ORDER BY l.seq) FILTER (WHERE p.id IS NOT NULL) AS tasks,
                                jsonb_agg(l.minutes_id ORDER BY l.seq) FILTER (WHERE l.minutes_id IS NOT NULL) AS minutes
                           FROM public.mkt_campaign_links l LEFT JOIN public.mkt_projects p ON p.id = l.project_id AND p.deleted_at IS NULL
                          WHERE l.campaign_id = c.id) k ON true
     WHERE c.deleted_at IS NULL AND (p_from IS NULL OR c.ends_on >= p_from) AND (p_to IS NULL OR c.starts_on <= p_to)), '[]'::jsonb));
END
$fn$;

-- One by its database id or its own (CMP-CAR-2612-001); NULL for none, and for one that was deleted.
CREATE OR REPLACE FUNCTION public.mkt_campaign(p_key text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_key text := btrim(coalesce(p_key, ''));
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  RETURN public.mkt_campaign_whole((SELECT c.id FROM public.mkt_campaigns c WHERE c.id::text = lower(v_key) OR c.code = upper(v_key) LIMIT 1));
END
$fn$;

-- What a campaign is made with: the companies, the holidays its days are picked among, and its products — the ERP's models on
-- sale (2990's and HOUZS Century's, the two the portal has a list of) and the names typed on a company's campaigns before.
-- Names and kinds, no cost and no price.
CREATE OR REPLACE FUNCTION public.mkt_campaign_kit(p_sub uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  RETURN jsonb_build_object(
    'today', v_today,
    'subs', coalesce((SELECT jsonb_agg(jsonb_build_object('id', s.id, 'code', s.code, 'name', s.name) ORDER BY s.sort_order, s.name) FROM public.mkt_subsidiaries s WHERE s.active), '[]'::jsonb),
    'holidays', coalesce((SELECT jsonb_agg(jsonb_build_object('day', h.day, 'name', h.name) ORDER BY h.day, h.name)
                            FROM (SELECT DISTINCT x.day, x.name FROM public.att_holidays x
                                   WHERE x.deleted_at IS NULL AND x.day BETWEEN v_today - 370 AND v_today + 740 AND public.mkt_holiday_ok(x.states)) h), '[]'::jsonb),
    'models', coalesce((
      SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('sub', s.id, 'id', 'model:' || m.erp_id, 'name', coalesce(nullif(btrim(m.name), ''), m.model_code),
                         'kind', m.category, 'brand', nullif(btrim(m.branding), ''), 'pic', p.at))
                       ORDER BY s.sort_order, s.name, lower(coalesce(nullif(btrim(m.name), ''), m.model_code)), m.erp_id)
        FROM public.mkt_subsidiaries s
        JOIN public.erp_product_models m ON m.erp_company_id = CASE s.code WHEN '2990' THEN 2 WHEN 'HC' THEN 1 END
        -- The first picture of its product story, at the POS's own public address.
        LEFT JOIN LATERAL (
          SELECT t.media_base || '/' || regexp_replace(i.m ->> 'key', '^.*/', '') AS at
            FROM public.pos_product_stories t
           CROSS JOIN LATERAL (SELECT t.content -> 'hero' AS m, 0 AS n
                               UNION ALL
                               SELECT e -> 'm', o::integer FROM jsonb_array_elements(CASE WHEN jsonb_typeof(t.content -> 'items') = 'array' THEN t.content -> 'items' ELSE '[]'::jsonb END)
                                                                 WITH ORDINALITY AS a(e, o)) i
           WHERE t.model_erp_id = m.erp_id::text AND t.media_base LIKE 'https://%' AND i.m ->> 'kind' = 'image' AND coalesce(i.m ->> 'key', '') <> ''
           ORDER BY i.n LIMIT 1) p ON true
       WHERE s.active AND (p_sub IS NULL OR s.id = p_sub) AND m.active AND m.removed_at IS NULL AND m.category IS DISTINCT FROM 'SERVICE'), '[]'::jsonb),
    'typed', coalesce((
      SELECT jsonb_agg(jsonb_build_object('sub', x.sub, 'name', x.name) ORDER BY x.at DESC, x.name)
        FROM (SELECT DISTINCT ON (c.subsidiary_id, lower(e ->> 'name')) c.subsidiary_id AS sub, e ->> 'name' AS name, c.created_at AS at
                FROM public.mkt_campaigns c CROSS JOIN LATERAL jsonb_array_elements(c.products) e
               WHERE c.deleted_at IS NULL AND NOT e ? 'id' AND (p_sub IS NULL OR c.subsidiary_id = p_sub)
               ORDER BY c.subsidiary_id, lower(e ->> 'name'), c.created_at DESC) x), '[]'::jsonb));
END
$fn$;

-- ── Linked, or taken off ────────────────────────────────────────────────────────────────────────────────────────────

-- To a task (`task`, a product project too) or to minutes (`minutes`); said on the task's trail. Pressed twice, it is there once.
CREATE OR REPLACE FUNCTION public.mkt_campaign_link(p_campaign uuid, p_kind text, p_id uuid, p_on boolean)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_c    public.mkt_campaigns;
  v_did  integer;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.create', 'marketing.edit'], 'Linking a campaign is not open to your account.');
  SELECT * INTO v_c FROM public.mkt_campaigns WHERE id = p_campaign FOR UPDATE;
  IF NOT FOUND OR v_c.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'That campaign is not there any more.' USING ERRCODE = 'P0002';
  END IF;
  IF p_kind = 'task' THEN
    IF NOT EXISTS (SELECT 1 FROM public.mkt_projects p WHERE p.id = p_id AND p.deleted_at IS NULL) THEN
      RAISE EXCEPTION 'That task is not there any more.' USING ERRCODE = 'P0002';
    END IF;
  ELSIF p_kind = 'minutes' THEN
    IF NOT EXISTS (SELECT 1 FROM public.mkt_minutes m WHERE m.id = p_id) THEN
      RAISE EXCEPTION 'Those minutes are not there any more.' USING ERRCODE = 'P0002';
    END IF;
  ELSE
    RAISE EXCEPTION 'A campaign is linked to a task or to minutes.' USING ERRCODE = '22023';
  END IF;
  IF coalesce(p_on, false) THEN
    IF (SELECT count(*) FROM public.mkt_campaign_links l WHERE l.campaign_id = v_c.id) >= 300 THEN
      RAISE EXCEPTION 'At most 300 links on a campaign.' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.mkt_campaign_links (campaign_id, project_id, minutes_id, created_by)
    VALUES (v_c.id, CASE WHEN p_kind = 'task' THEN p_id END, CASE WHEN p_kind = 'minutes' THEN p_id END, auth.uid())
    ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM public.mkt_campaign_links l
     WHERE l.campaign_id = v_c.id AND ((p_kind = 'task' AND l.project_id = p_id) OR (p_kind = 'minutes' AND l.minutes_id = p_id));
  END IF;
  GET DIAGNOSTICS v_did = ROW_COUNT;
  IF v_did > 0 THEN
    UPDATE public.mkt_campaigns SET updated_at = now(), updated_by = auth.uid() WHERE id = v_c.id;
    IF p_kind = 'task' THEN
      PERFORM public.mkt_log(p_id, CASE WHEN p_on THEN 'campaign linked' ELSE 'campaign unlinked' END,
                p_data => jsonb_build_object('campaign', v_c.id, 'code', v_c.code, 'title', v_c.name));
    END IF;
  END IF;
  RETURN jsonb_build_object('id', v_c.id, 'code', v_c.code, 'name', v_c.name, 'on', coalesce(p_on, false));
END
$fn$;

-- ── Written ─────────────────────────────────────────────────────────────────────────────────────────────────────────

-- A new campaign (p_id NULL), or only what was changed, on the version it was read. The patch: name, theme, kind, products,
-- offers, from, until; files { add: [{ path, preview, name } | { lib }], drop: [id] }; for a new one also sub (whose it is),
-- the task or the minutes it is made for, and `id`, its window's own: Create pressed again after its answer was lost on the way
-- finds the campaign it made — with what stands in the window by then, unless somebody changed it since —, never a second one.
-- Answers with the campaign, whole.
CREATE OR REPLACE FUNCTION public.mkt_campaign_save(p_id uuid, p_rev integer, p_patch jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_c    public.mkt_campaigns;
  v_was  public.mkt_campaigns;
  v_co   text;
  v_new  boolean := p_id IS NULL;
  -- Create was pressed: a new one, or the one made by the press before.
  v_make CONSTANT boolean := p_id IS NULL;
  v_key  uuid := gen_random_uuid();
  x      jsonb;
  v_o    public.file_objects;
  v_path text;
  v_pre  text;
  v_name text;
  v_gone text[] := '{}';
BEGIN
  IF v_new THEN
    PERFORM public.mkt_need(ARRAY['marketing.create'], 'Making a campaign is not open to your account.');
  ELSE
    PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Changing a campaign is not open to your account.');
  END IF;
  IF jsonb_typeof(p_patch) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Nothing to save.' USING ERRCODE = '22023';
  END IF;
  IF v_new THEN
    SELECT s.id, s.code INTO v_c.subsidiary_id, v_co FROM public.mkt_subsidiaries s WHERE s.id::text = p_patch ->> 'sub' AND s.active;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Pick whose campaign it is.' USING ERRCODE = '22023';
    END IF;
    v_c.kind := 'promotion';
    v_c.theme := '';
    v_c.products := '[]'::jsonb;
    v_c.offers := '[]'::jsonb;
    IF p_patch ->> 'id' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      -- Two presses at once: the second waits for the first.
      PERFORM pg_advisory_xact_lock(hashtext('mkt_campaign:' || lower(p_patch ->> 'id')));
      SELECT * INTO v_was FROM public.mkt_campaigns c WHERE c.id = (p_patch ->> 'id')::uuid FOR UPDATE;
      IF NOT FOUND THEN
        v_key := (p_patch ->> 'id')::uuid;
      -- One deleted since, or somebody else's: this is another one.
      ELSIF v_was.created_by = auth.uid() AND v_was.deleted_at IS NULL THEN
        IF v_was.subsidiary_id <> v_c.subsidiary_id THEN
          RAISE EXCEPTION '%', 'It was made already, as ' || v_was.code || '. Open it from the Work List.' USING ERRCODE = '22023';
        END IF;
        v_new := false;
        v_c := v_was;
        IF v_c.rev > 1 THEN
          p_patch := jsonb_strip_nulls(jsonb_build_object('task', p_patch -> 'task', 'minutes', p_patch -> 'minutes'));
        END IF;
      END IF;
    END IF;
  ELSE
    SELECT * INTO v_c FROM public.mkt_campaigns WHERE id = p_id FOR UPDATE;
    IF NOT FOUND OR v_c.deleted_at IS NOT NULL THEN
      RAISE EXCEPTION 'That campaign is not there any more.' USING ERRCODE = 'P0002';
    END IF;
    IF v_c.rev IS DISTINCT FROM p_rev THEN
      RAISE EXCEPTION 'Somebody changed this campaign meanwhile. Look at it again.' USING ERRCODE = 'PT409';
    END IF;
  END IF;

  IF v_new OR p_patch ? 'name' THEN
    v_c.name := btrim(regexp_replace(coalesce(p_patch ->> 'name', ''), '\s+', ' ', 'g'));
    IF length(v_c.name) NOT BETWEEN 1 AND 80 THEN
      RAISE EXCEPTION 'Give the campaign a name of at most 80 characters.' USING ERRCODE = '22023';
    END IF;
  END IF;
  IF p_patch ? 'theme' THEN
    v_c.theme := btrim(regexp_replace(coalesce(p_patch ->> 'theme', ''), '\s+', ' ', 'g'));
    IF length(v_c.theme) > 120 THEN
      RAISE EXCEPTION 'The theme is one line of at most 120 characters.' USING ERRCODE = '22023';
    END IF;
  END IF;
  IF p_patch ? 'kind' THEN
    v_c.kind := p_patch ->> 'kind';
    IF v_c.kind IS NULL OR v_c.kind NOT IN ('promotion', 'launch', 'fair', 'festive', 'branding') THEN
      RAISE EXCEPTION 'A campaign is a promotion, a launch, a fair, festive or branding.' USING ERRCODE = '22023';
    END IF;
  END IF;
  IF p_patch ? 'products' THEN
    v_c.products := public.mkt_campaign_products(p_patch -> 'products');
  END IF;
  IF p_patch ? 'offers' THEN
    v_c.offers := public.mkt_campaign_offers(p_patch -> 'offers');
  END IF;
  IF v_new OR p_patch ? 'from' OR p_patch ? 'until' THEN
    IF coalesce(p_patch ->> 'from', '') !~ '^\d{4}-\d{2}-\d{2}$' OR coalesce(p_patch ->> 'until', '') !~ '^\d{4}-\d{2}-\d{2}$' THEN
      RAISE EXCEPTION 'Pick its first and its last day.' USING ERRCODE = '22023';
    END IF;
    v_c.starts_on := (p_patch ->> 'from')::date;
    v_c.ends_on := (p_patch ->> 'until')::date;
    IF v_c.ends_on < v_c.starts_on OR v_c.ends_on - v_c.starts_on > 730 THEN
      RAISE EXCEPTION 'Its last day is on or after its first, within two years.' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF v_new THEN
    INSERT INTO public.mkt_campaigns (id, code, subsidiary_id, kind, name, theme, products, offers, starts_on, ends_on, created_by, by_name, updated_by)
    VALUES (v_key, public.mkt_campaign_code(v_co), v_c.subsidiary_id, v_c.kind, v_c.name, v_c.theme, v_c.products, v_c.offers, v_c.starts_on, v_c.ends_on,
            auth.uid(), public.mkt_actor(), auth.uid())
    RETURNING * INTO v_c;
  ELSIF p_patch - 'task' - 'minutes' <> '{}'::jsonb THEN
    UPDATE public.mkt_campaigns
       SET kind = v_c.kind, name = v_c.name, theme = v_c.theme, products = v_c.products, offers = v_c.offers, starts_on = v_c.starts_on, ends_on = v_c.ends_on,
           rev = rev + 1, updated_at = now(), updated_by = auth.uid()
     WHERE id = v_c.id;
  END IF;

  -- Its files: one taken off loses its bytes' row (R2's hourly sweep takes the bytes), the Library's own stays there. One put
  -- on is the caller's own, just arrived under campaign/, or the Library's.
  FOR x IN SELECT e FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_patch -> 'files' -> 'drop') = 'array' THEN p_patch -> 'files' -> 'drop' ELSE '[]'::jsonb END) e LOOP
    v_path := NULL;
    v_pre := NULL;
    DELETE FROM public.mkt_campaign_files f WHERE f.campaign_id = v_c.id AND f.id::text = x #>> '{}' RETURNING f.path, f.preview INTO v_path, v_pre;
    v_gone := v_gone || array_remove(ARRAY[v_path, v_pre], NULL);
  END LOOP;
  DELETE FROM public.file_objects o WHERE o.bucket_id = 'marketing' AND o.name = ANY (v_gone);
  FOR x IN SELECT e FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_patch -> 'files' -> 'add') = 'array' THEN p_patch -> 'files' -> 'add' ELSE '[]'::jsonb END) e LOOP
    IF x ? 'lib' THEN
      IF NOT EXISTS (SELECT 1 FROM public.mkt_lib_files l JOIN public.mkt_lib_folders d ON d.id = l.folder_id
                      WHERE l.id::text = x ->> 'lib' AND l.trashed_at IS NULL AND d.trashed_at IS NULL) THEN
        RAISE EXCEPTION 'That file is not in the Library.' USING ERRCODE = 'P0002';
      END IF;
      INSERT INTO public.mkt_campaign_files (campaign_id, lib_file_id, created_by, by_name)
      VALUES (v_c.id, (x ->> 'lib')::uuid, auth.uid(), public.mkt_actor()) ON CONFLICT DO NOTHING;
      CONTINUE;
    END IF;
    v_path := coalesce(x ->> 'path', '');
    v_pre := nullif(x ->> 'preview', '');
    CONTINUE WHEN EXISTS (SELECT 1 FROM public.mkt_campaign_files f WHERE f.campaign_id = v_c.id AND f.path = v_path);
    SELECT * INTO v_o FROM public.file_objects o WHERE o.bucket_id = 'marketing' AND o.name = v_path AND o.owner_id = auth.uid()::text;
    IF NOT FOUND OR v_path !~ '^campaign/[0-9a-f-]{36}/[^/]+$' OR EXISTS (SELECT 1 FROM public.mkt_campaign_files f WHERE v_path IN (f.path, f.preview)) THEN
      RAISE EXCEPTION 'That file has not arrived. Upload it again.' USING ERRCODE = 'P0002';
    END IF;
    -- Its small picture stands beside it, in the same place; one that did not arrive is done without.
    IF v_pre IS NOT NULL AND (split_part(v_pre, '/', 1) <> 'campaign' OR split_part(v_pre, '/', 2) <> split_part(v_path, '/', 2) OR v_pre = v_path
       OR NOT EXISTS (SELECT 1 FROM public.file_objects o WHERE o.bucket_id = 'marketing' AND o.name = v_pre AND o.owner_id = auth.uid()::text)) THEN
      v_pre := NULL;
    END IF;
    v_name := left(btrim(regexp_replace(coalesce(x ->> 'name', ''), '\s+', ' ', 'g')), 200);
    INSERT INTO public.mkt_campaign_files (campaign_id, path, preview, name, size, mime, created_by, by_name)
    VALUES (v_c.id, v_path, v_pre, coalesce(nullif(v_name, ''), regexp_replace(v_path, '^.*/', '')), coalesce((v_o.metadata ->> 'size')::bigint, 0),
            coalesce(v_o.metadata ->> 'mimetype', ''), auth.uid(), public.mkt_actor());
  END LOOP;
  IF (SELECT count(*) FROM public.mkt_campaign_files f WHERE f.campaign_id = v_c.id) > 60 THEN
    RAISE EXCEPTION 'At most 60 photos and files.' USING ERRCODE = '22023';
  END IF;

  IF v_make AND nullif(p_patch ->> 'task', '') IS NOT NULL THEN
    PERFORM public.mkt_campaign_link(v_c.id, 'task', (p_patch ->> 'task')::uuid, true);
  END IF;
  IF v_make AND nullif(p_patch ->> 'minutes', '') IS NOT NULL THEN
    PERFORM public.mkt_campaign_link(v_c.id, 'minutes', (p_patch ->> 'minutes')::uuid, true);
  END IF;
  RETURN public.mkt_campaign_whole(v_c.id);
END
$fn$;

-- Deleted softly, as a task is: its links and its files wait with it, and Undo brings all of it back.
CREATE OR REPLACE FUNCTION public.mkt_campaign_delete(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_c public.mkt_campaigns;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.create', 'marketing.edit', 'marketing.manage'], 'Deleting a campaign is not open to your account.');
  SELECT * INTO v_c FROM public.mkt_campaigns WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR v_c.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'That campaign is not there any more.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT public.mkt_campaign_mine(v_c.created_by) THEN
    RAISE EXCEPTION 'Only whoever made a campaign, or Marketing''s managers, may delete it.' USING ERRCODE = '42501';
  END IF;
  UPDATE public.mkt_campaigns SET deleted_at = now(), deleted_by = auth.uid() WHERE id = v_c.id;
  RETURN jsonb_build_object('id', v_c.id, 'code', v_c.code, 'name', v_c.name);
END
$fn$;

CREATE OR REPLACE FUNCTION public.mkt_campaign_restore(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_c public.mkt_campaigns;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.create', 'marketing.edit', 'marketing.manage'], 'Deleting a campaign is not open to your account.');
  SELECT * INTO v_c FROM public.mkt_campaigns WHERE id = p_id FOR UPDATE;
  IF v_c.deleted_by IS DISTINCT FROM auth.uid() AND NOT coalesce(public.has_any_action(ARRAY['marketing.manage']), false) THEN
    RAISE EXCEPTION 'Only whoever deleted it, or Marketing''s managers, may put it back.' USING ERRCODE = '42501';
  END IF;
  IF v_c.id IS NULL OR v_c.deleted_at IS NULL OR v_c.deleted_at < now() - interval '1 hour' THEN
    RAISE EXCEPTION 'It can no longer be put back.' USING ERRCODE = 'P0002';
  END IF;
  UPDATE public.mkt_campaigns SET deleted_at = NULL, deleted_by = NULL WHERE id = v_c.id;
  RETURN jsonb_build_object('id', v_c.id, 'code', v_c.code, 'name', v_c.name);
END
$fn$;

COMMENT ON FUNCTION public.mkt_campaign_list(date, date) IS 'Marketing''s campaigns that run on any of these days (left out: every one): whose, what kind, theme, products, offers, first and last day, the tasks and minutes linked.';
COMMENT ON FUNCTION public.mkt_campaign(text) IS 'One Marketing campaign by its ID (CMP-CAR-2612-001) or database id: its facts, photos, linked tasks with their stages, linked minutes.';
COMMENT ON FUNCTION public.mkt_campaign_kit(uuid) IS 'What a campaign is made with: the companies, the holidays, 2990''s and HOUZS Century''s product models on sale, and product names typed before. No cost, no price.';

-- ── Who may call what ───────────────────────────────────────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.mkt_campaign_code(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_campaign_products(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_campaign_offers(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_campaign_mine(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_campaign_whole(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_campaign_code(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_campaign_products(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_campaign_offers(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_campaign_mine(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_campaign_whole(uuid) TO service_role;

REVOKE ALL ON FUNCTION public.mkt_campaign_list(date, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_campaign(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_campaign_kit(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_campaign_save(uuid, integer, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_campaign_link(uuid, text, uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_campaign_delete(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_campaign_restore(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_campaign_list(date, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_campaign(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_campaign_kit(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_campaign_save(uuid, integer, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_campaign_link(uuid, text, uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_campaign_delete(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_campaign_restore(uuid) TO authenticated;

-- ── Its pages ───────────────────────────────────────────────────────────────────────────────────────────────────────
INSERT INTO public.permission_page_tabs (page, tab_id) VALUES ('/marketing/campaigns/[id]', 'mkt.projects'), ('/marketing/campaigns/new', 'mkt.projects')
ON CONFLICT DO NOTHING;

NOTIFY pgrst, 'reload schema';

COMMIT;
