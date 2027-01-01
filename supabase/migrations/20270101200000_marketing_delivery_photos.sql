-- 20270101200000_marketing_delivery_photos.sql
-- 2027-01-01 — Marketing › Product: the photos drivers take where a 2990 sofa is delivered (Loo: "driver 送货拍的沙发照片自动进 Marketing View › Product 的 Homes，
-- Marketing 按 Use 或 Don’t use，按了 Use 的才给 iPad、顾客的链接和 AI agent"). FIRST OF THREE: they arrive (docs/erp-sync/contract.md §16). Nobody sees anything of it
-- yet, and the Houzs ERP sends nothing until its own switch is on.
--
--   mkt_deliveries                         NEW   what the ERP says of a delivery: its number, its day, the town, the kind of home, its sofas. No column here can hold a
--                                                customer's name, number, address or price
--   mkt_delivery_photos                    NEW   each photo of it: where its file is once it has arrived (bucket marketing, delivery/), and what Marketing said of it — the
--                                                next one of the three presses, nothing does yet
--   ingest_erp_delivery_photos(jsonb)      NEW   deliveries, each whole; answers which of their photos are still wanted          the service role's alone
--   ingest_erp_delivery_photo(text,text)   NEW   is this photo wanted — and, with its file's name: here it is                     the service role's alone
--   mkt_delivery_sweep()                   NEW   the files nobody needs any more go, every hour, with mkt_product_sweep           nobody's to call
--   mkt_delivery_tell(text,integer)        NEW   a photo in use whose delivery was taken back: Marketing's managers are told      nobody's to call
--
-- WHAT THE TWO SIDES AGREED (the contract has all of it): `photos` is a delivery's whole list — one that is not in it any more is taken off; a delivery that is not named is
-- left alone; of two the one read last stands (`snapshotAt`); withdrawn comes with nothing, and what was known of it stays. Taken off, a photo nobody used goes, its file with
-- it. ONE IN USE STAYS until somebody takes it down: Marketing is told.
-- A photo is asked for while its file is not here, it is not off, nobody pressed, and it is no larger than 4 MB. A raw photo never leaves delivery/: what customers see is
-- another file, made of it as Use is pressed.
-- Not used for ninety days, its file goes for good; the line stays: who pressed, and when (Loo: agreed 1 Jan 2027).
--
-- No row policy is made or changed: both tables are functions' alone, and the bucket's own policies hold as they are — Marketing · View reads its files, no session may put one
-- under delivery/. Two live functions change, by one statement each swapped in PRODUCTION's body (md5(prosrc) without its CRs, read 2027-01-01):
--   mkt_lib_unfiled(text)   0c0a140b6bc5f5de585ac485057f8037   a delivery's photo is filed: nobody takes its file away from under it
--   mkt_product_sweep()     4dcee7b2ea94de41e7bd9282341850cb   the hourly job alone looks after these files too: no save waits for it
-- Safe to run twice. PGlite: tests/member-sql/validate-marketing-delivery-photos.mjs.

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

CREATE TABLE IF NOT EXISTS public.mkt_deliveries (
  -- The ERP's own id of its delivery order.
  delivery_id  text PRIMARY KEY CHECK (delivery_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  -- For the team's eyes alone: on no iPad, no link, no AI's card.
  do_no        text NOT NULL CHECK (length(do_no) BETWEEN 1 AND 60),
  state        text NOT NULL CHECK (state IN ('delivered', 'withdrawn')),
  -- The office's day.
  delivered_on date,
  town         text NOT NULL DEFAULT '' CHECK (length(town) <= 80),
  home_type    text NOT NULL DEFAULT '' CHECK (length(home_type) <= 40),
  sofas        jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(sofas) = 'array'),
  -- When the ERP read it: what was read before that is news no more.
  snapshot_at  timestamptz NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.mkt_deliveries IS 'The deliveries of 2990''s sofas whose photos the Houzs ERP sends (2027-01-01): no customer''s name, number or address.';
COMMENT ON COLUMN public.mkt_deliveries.sofas IS '[{ modelId, modelCode, layout, parts: [text], seatSize, fabricCode, colour, leg, specials: [text] }], left to right as the order has them; the same model may be there twice. modelId = erp_product_models.erp_id.';

CREATE TABLE IF NOT EXISTS public.mkt_delivery_photos (
  -- The ERP's, the same for the same file for good; it says nothing of where it lies there.
  photo_id    text PRIMARY KEY CHECK (photo_id ~ '^[A-Za-z0-9_-]{8,64}$'),
  delivery_id text NOT NULL REFERENCES public.mkt_deliveries(delivery_id),
  -- Its place on the delivery: from 1, with gaps.
  n           integer NOT NULL DEFAULT 0,
  mime        text NOT NULL DEFAULT '' CHECK (length(mime) <= 60),
  -- As the ERP says; what arrives may be a little smaller.
  bytes       bigint CHECK (bytes >= 0),
  -- Its file in the bucket marketing, as the driver took it. None: not here yet, or gone again.
  path        text UNIQUE CHECK (path ~ '^delivery/[A-Za-z0-9_-]{8,64}/photo\.(jpg|png|webp)$'),
  came_at     timestamptz,
  -- The ERP took it off: its delivery is withdrawn, or has it no more.
  off_at      timestamptz,
  -- What Marketing said of it: none yet, in use, or not used. In use = it stands among the homes of this product (mkt_product_stories.homes), with its Use.
  stands      text CHECK (stands IN ('use', 'no')),
  model_key   text CHECK (length(model_key) <= 64),
  pressed_by  uuid REFERENCES public.users(id),
  by_name     text,
  pressed_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK ((stands IS NULL) = (pressed_at IS NULL)),
  CHECK (stands IS DISTINCT FROM 'use' OR model_key IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS mkt_delivery_photos_delivery ON public.mkt_delivery_photos (delivery_id, n);
-- The new ones: what waits for somebody to press, and how many.
CREATE INDEX IF NOT EXISTS mkt_delivery_photos_new ON public.mkt_delivery_photos (came_at, photo_id) WHERE stands IS NULL AND off_at IS NULL AND path IS NOT NULL;
CREATE INDEX IF NOT EXISTS mkt_delivery_photos_pressed ON public.mkt_delivery_photos (stands, pressed_at DESC) WHERE stands IS NOT NULL;
COMMENT ON TABLE public.mkt_delivery_photos IS 'The photos drivers took of those deliveries, and what Marketing said of each: Use, Don''t use, or nothing yet (2027-01-01).';

ALTER TABLE public.mkt_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mkt_delivery_photos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mkt_deliveries, public.mkt_delivery_photos FROM PUBLIC, anon, authenticated;
SELECT public.audit_register('mkt_deliveries', 'Deliveries with photos', 'Marketing', '{}', 'none',
  p_reason => 'What the Houzs ERP says of a delivery: written by its feed alone, which erp_sync_events logs');
-- Who pressed what, and when; not each time the ERP sends its list again.
SELECT public.audit_register('mkt_delivery_photos', 'Photos from deliveries', 'Marketing', '{marketing}', 'people', p_keys => '{photo_id}', p_labels => '{delivery_id,n}', p_ignore => '{by_name}', p_diff => true);

-- ── Helpers (nobody's to call) ──────────────────────────────────────────────────────────────────────────────────────

-- "The ERP took back a delivery of KABBIN", to Marketing's managers — its own people who hold Marketing · Manage, as mkt_product_tell finds them. `p_n`: how many of its
-- photos are in use still.
CREATE OR REPLACE FUNCTION public.mkt_delivery_tell(p_key text, p_n integer)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_name text := coalesce((SELECT coalesce(nullif(btrim(e.name), ''), e.model_code) FROM public.erp_product_models e WHERE e.erp_id::text = p_key AND e.erp_company_id = 2), 'a product');
BEGIN
  INSERT INTO public.app_notifications (user_id, kind, title, body, ref_kind, ref_id, data)
  SELECT DISTINCT u.id, 'marketing', left('The ERP took back a delivery of ' || v_name, 200),
         CASE WHEN p_n = 1 THEN 'Its photo is in use still' ELSE p_n || ' photos of it are in use still' END, 'mkt_product', '2990:' || p_key, jsonb_build_object('type', 'delivery', 'name', v_name)
    FROM public.mkt_roster() r
    JOIN public.users u ON u.id = r.user_id AND u.is_active
    JOIN public.hr_staff_costs h ON h.id = r.staff_id
    LEFT JOIN public.titles k ON k.id = h.title_id
   WHERE coalesce((SELECT c.scope IS NOT NULL FROM public.user_permission_cells c WHERE c.user_id = u.id AND c.function_key = 'marketing' AND c.action = 'manage' LIMIT 1),
                  EXISTS (SELECT 1 FROM public.permission_template_grants g WHERE g.template_id = k.template_id AND g.function_key = 'marketing' AND g.action = 'manage'));
END
$fn$;

-- What nobody needs any more: the file of a photo the ERP took off a day ago and nobody uses — put right the same day, nothing has to be sent again —, of one not used for
-- ninety days, and one that arrived and that no photo names — its receiver stopped half way. R2's own sweep takes the bytes of a row that is gone, once they are a day old: until
-- then nothing could be put there under that name.
CREATE OR REPLACE FUNCTION public.mkt_delivery_sweep()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  WITH over AS MATERIALIZED (
    SELECT p.photo_id, p.path FROM public.mkt_delivery_photos p
     WHERE p.path IS NOT NULL AND ((p.off_at < now() - interval '1 day' AND p.stands IS DISTINCT FROM 'use') OR (p.stands = 'no' AND p.pressed_at < now() - interval '90 days'))
     LIMIT 500 FOR UPDATE SKIP LOCKED
  ), cut AS (
    UPDATE public.mkt_delivery_photos p SET path = NULL FROM over WHERE p.photo_id = over.photo_id
  )
  DELETE FROM public.file_objects o USING over WHERE o.bucket_id = 'marketing' AND o.name = over.path;
  DELETE FROM public.file_objects o
   WHERE o.bucket_id = 'marketing' AND o.name LIKE 'delivery/%' AND o.created_at < now() - interval '1 day'
     AND NOT EXISTS (SELECT 1 FROM public.mkt_delivery_photos p WHERE p.path = o.name);
END
$fn$;

-- ── The ERP's two questions ─────────────────────────────────────────────────────────────────────────────────────────

-- { companyId: 2, snapshotAt, deliveries: [{ deliveryId, doNo, state, deliveredOn, town, homeType, photos: [{ photoId, n, mime, bytes }], sofas }] }, as its receiver read it
-- (src/lib/erp-sync/delivery-photos.ts: only these names). The same twice is the same once. Answers { want: [photo id], stale }: what is not here yet of the deliveries it
-- names, whoever asked last; `stale`: how many of them were read before what is kept.
CREATE OR REPLACE FUNCTION public.ingest_erp_delivery_photos(p_batch jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_at    timestamptz := (p_batch ->> 'snapshotAt')::timestamptz;
  v_id    text;
  v_ids   text[] := '{}';
  v_last  timestamptz;
  v_on    boolean;
  v_here  jsonb;
  v_stale integer := 0;
  d       jsonb;
  r       record;
BEGIN
  IF p_batch ->> 'companyId' IS DISTINCT FROM '2' THEN
    RAISE EXCEPTION 'Photos of deliveries are taken for 2990''s Home (company 2) only.' USING ERRCODE = '22023';
  END IF;
  IF v_at IS NULL OR jsonb_typeof(p_batch -> 'deliveries') IS DISTINCT FROM 'array' OR jsonb_array_length(p_batch -> 'deliveries') NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'A snapshotAt, and 1 to 50 deliveries.' USING ERRCODE = '22023';
  END IF;
  -- In one order, whoever sends: two at once wait for each other, never both.
  FOR d IN SELECT e FROM jsonb_array_elements(p_batch -> 'deliveries') e ORDER BY e ->> 'deliveryId' LOOP
    v_id := d ->> 'deliveryId';
    v_ids := v_ids || v_id;
    PERFORM pg_advisory_xact_lock(hashtext('mkt_delivery:' || v_id));
    v_last := (SELECT x.snapshot_at FROM public.mkt_deliveries x WHERE x.delivery_id = v_id);
    IF v_last > v_at THEN
      v_stale := v_stale + 1;
      CONTINUE;
    END IF;
    v_on := d ->> 'state' = 'delivered';
    v_here := CASE WHEN v_on THEN d -> 'photos' ELSE '[]'::jsonb END;
    INSERT INTO public.mkt_deliveries AS x (delivery_id, do_no, state, delivered_on, town, home_type, sofas, snapshot_at)
    VALUES (v_id, d ->> 'doNo', d ->> 'state', (d ->> 'deliveredOn')::date, coalesce(d ->> 'town', ''), coalesce(d ->> 'homeType', ''), coalesce(d -> 'sofas', '[]'::jsonb), v_at)
    ON CONFLICT (delivery_id) DO UPDATE
       -- Withdrawn, it comes with nothing: what was known of it stays, for a photo that is in use.
       SET state = EXCLUDED.state, snapshot_at = EXCLUDED.snapshot_at, updated_at = now(), do_no = EXCLUDED.do_no,
           delivered_on = CASE WHEN v_on THEN EXCLUDED.delivered_on ELSE x.delivered_on END, town = CASE WHEN v_on THEN EXCLUDED.town ELSE x.town END,
           home_type = CASE WHEN v_on THEN EXCLUDED.home_type ELSE x.home_type END, sofas = CASE WHEN v_on THEN EXCLUDED.sofas ELSE x.sofas END;
    INSERT INTO public.mkt_delivery_photos AS p (photo_id, delivery_id, n, mime, bytes)
    SELECT DISTINCT ON (e ->> 'photoId') e ->> 'photoId', v_id, coalesce((e ->> 'n')::integer, 0), coalesce(e ->> 'mime', ''), (e ->> 'bytes')::bigint
      FROM jsonb_array_elements(v_here) e ORDER BY e ->> 'photoId'
    ON CONFLICT (photo_id) DO UPDATE SET delivery_id = EXCLUDED.delivery_id, n = EXCLUDED.n, mime = EXCLUDED.mime, bytes = EXCLUDED.bytes, off_at = NULL
     WHERE (p.delivery_id, p.n, p.mime, p.bytes, p.off_at) IS DISTINCT FROM (EXCLUDED.delivery_id, EXCLUDED.n, EXCLUDED.mime, EXCLUDED.bytes, NULL::timestamptz);
    -- Not on the list any more. One in use stays in use, and Marketing hears of it.
    FOR r IN
      WITH off AS (
        UPDATE public.mkt_delivery_photos p SET off_at = now()
         WHERE p.delivery_id = v_id AND p.off_at IS NULL AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_here) e WHERE e ->> 'photoId' = p.photo_id)
        RETURNING p.stands, p.model_key
      )
      SELECT off.model_key, count(*)::integer AS n FROM off WHERE off.stands = 'use' GROUP BY off.model_key ORDER BY off.model_key
    LOOP
      PERFORM public.mkt_delivery_tell(r.model_key, r.n);
    END LOOP;
  END LOOP;
  RETURN jsonb_build_object('stale', v_stale, 'want', coalesce((
    SELECT jsonb_agg(p.photo_id ORDER BY p.delivery_id, p.n, p.photo_id) FROM public.mkt_delivery_photos p
     WHERE p.delivery_id = ANY (v_ids) AND p.path IS NULL AND p.off_at IS NULL AND p.stands IS NULL AND coalesce(p.bytes, 0) <= 4194304), '[]'::jsonb));
END
$fn$;

-- One photo. Without a file: what is it — `unknown`, `off`, `here` (or Marketing pressed already: it is not asked for again), `want`. With its file's name, just put into the
-- bucket: `kept`; anything else, and the file is its receiver's to take away again — but for `here`: that is this very file.
CREATE OR REPLACE FUNCTION public.ingest_erp_delivery_photo(p_photo text, p_path text DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_p public.mkt_delivery_photos;
BEGIN
  SELECT * INTO v_p FROM public.mkt_delivery_photos p WHERE p.photo_id = p_photo FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 'unknown';
  ELSIF v_p.off_at IS NOT NULL THEN
    RETURN 'off';
  ELSIF v_p.path IS NOT NULL OR v_p.stands IS NOT NULL THEN
    RETURN 'here';
  ELSIF p_path IS NULL THEN
    RETURN 'want';
  END IF;
  IF split_part(p_path, '/', 2) <> p_photo OR NOT EXISTS (SELECT 1 FROM public.file_objects o WHERE o.bucket_id = 'marketing' AND o.name = p_path) THEN
    RAISE EXCEPTION 'That file is not there.' USING ERRCODE = 'P0002';
  END IF;
  UPDATE public.mkt_delivery_photos p SET path = p_path, came_at = now() WHERE p.photo_id = p_photo;
  RETURN 'kept';
END
$fn$;

-- ── The two functions that were there ───────────────────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_lib_unfiled(text)',
  $q$RETURN NOT public.mkt_minutes_hold(p_name)$q$,
  $q$RETURN NOT public.mkt_minutes_hold(p_name)
     AND NOT EXISTS (SELECT 1 FROM public.mkt_delivery_photos dp WHERE dp.path = p_name)$q$);

SELECT pg_temp.swap_check('public.mkt_product_sweep()',
  $q$FOR r IN SELECT s.id, s.gone FROM public.mkt_product_stories s$q$,
  $q$-- The photos from deliveries: the hourly job's alone, no save waits for them.
  IF auth.uid() IS NULL THEN
    PERFORM public.mkt_delivery_sweep();
  END IF;
  FOR r IN
    SELECT s.id, s.gone FROM public.mkt_product_stories s$q$);

-- ── Who may call what ───────────────────────────────────────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.mkt_delivery_tell(text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_delivery_sweep() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ingest_erp_delivery_photos(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.ingest_erp_delivery_photo(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_delivery_tell(text, integer), public.mkt_delivery_sweep(), public.ingest_erp_delivery_photos(jsonb),
  public.ingest_erp_delivery_photo(text, text) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
