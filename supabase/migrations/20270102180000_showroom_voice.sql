-- The showrooms' visit link takes why in their own voice (2027-01-01 — the owner: "可以按、可以打字、可以讲语音 … 最多 60 秒"; "录音放私人的 bucket。Save 之前
-- 可以自己听一次，Save 之后 link 上只显示「有录音」，不可以播，也不给地址"; "只有登入 Venture、看得到 Showroom Link › Customers 的人，才可以听"; "先存 visit，再存
-- 录音"; "Practice 的录音不可以混进真的资料"; "Visit 删了，录音也要删").
--   showroom-voice             a private bucket of its own, in R2 from the start: sound alone, 3 MB at most.
--   lead_visit_voices          one recording a reason. Asked for first (a name nobody can guess, good for a quarter of an hour), kept once its file
--                              is there. `heard` is the place of what an AI makes of it one day, apart from what a salesperson typed: nothing writes
--                              it yet, and no recording leaves.
--   showroom_log_shops.voice   the mic, a showroom each: off until Marketing switches it on.
-- Two policies are added on file_objects, both of this bucket alone, and none is changed: the link's stranger may put one file at the name it was just
-- given, and reads nothing back; whoever opens Showroom Link › Customers may listen. Saving a visit is what it was: a recording goes after it.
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

-- ── What is kept ──
INSERT INTO public.file_buckets (id, public, file_size_limit, allowed_mime_types, backend)
VALUES ('showroom-voice', false, 3145728, ARRAY['audio/mp4', 'audio/aac', 'audio/ogg', 'audio/webm'], 'r2') ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.showroom_log_shops ADD COLUMN IF NOT EXISTS voice boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS public.lead_visit_voices (
  id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  visit_id uuid NOT NULL REFERENCES public.lead_visits (id) ON DELETE CASCADE,
  status   text NOT NULL CHECK (status IN ('follow_up', 'close_sales', 'not_buying')),
  branch   text NOT NULL REFERENCES public.showroom_log_shops (id),
  path     text NOT NULL UNIQUE CHECK (path ~ '^[0-9a-f-]{36}\.(m4a|aac|ogg|webm)$'),
  seconds  smallint NOT NULL CHECK (seconds BETWEEN 1 AND 60),
  heard    text NOT NULL DEFAULT '' CHECK (length(heard) <= 4000),
  asked_at timestamptz NOT NULL DEFAULT now(),
  kept_at  timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS lead_visit_voices_one ON public.lead_visit_voices (visit_id, status) WHERE kept_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS lead_visit_voices_asked ON public.lead_visit_voices (branch, asked_at);
ALTER TABLE public.lead_visit_voices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lead_visit_voices FROM PUBLIC, anon, authenticated;
SELECT public.audit_register('lead_visit_voices', 'Lead View showroom visits: recordings of why', 'Member services', '{}', 'none',
  p_reason => 'A row a recording, made with it and gone with its visit, whose own line on the trail says who saved and who deleted it.');

-- ── A visit deleted: its recordings are nobody's to hear from that moment, the bytes go with the hourly sweep of the file store ──
CREATE OR REPLACE FUNCTION public.lead_visit_voice_gone()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM file_objects WHERE bucket_id = 'showroom-voice' AND name = OLD.path;
  RETURN NULL;
END $$;
CREATE OR REPLACE FUNCTION public.lead_visit_drops_voices()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  DELETE FROM lead_visit_voices WHERE visit_id = NEW.id;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.lead_visit_voice_gone(), public.lead_visit_drops_voices() FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE TRIGGER lead_visit_voice_gone AFTER DELETE ON public.lead_visit_voices
  FOR EACH ROW EXECUTE FUNCTION public.lead_visit_voice_gone();
CREATE OR REPLACE TRIGGER lead_visit_drops_voices AFTER UPDATE OF deleted_at ON public.lead_visits
  FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL) EXECUTE FUNCTION public.lead_visit_drops_voices();

-- ── Who may put a file there, and who may listen ──
-- A name the link was just given, and has not used.
CREATE OR REPLACE FUNCTION public.showroom_voice_awaited(p_path text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN EXISTS (SELECT 1 FROM lead_visit_voices WHERE path = p_path AND kept_at IS NULL AND asked_at > now() - interval '15 minutes');
END $$;
-- Whoever opens Showroom Link, where the customers are: Marketing · Manage, and the page's own box.
CREATE OR REPLACE FUNCTION public.showroom_voice_may_hear()
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN auth.uid() IS NOT NULL AND coalesce(has_any_action(ARRAY['marketing.manage']), false) AND NOT tab_box_closed_in(current_tabs(), 'mkt.tracking', 'view');
END $$;
REVOKE ALL ON FUNCTION public.showroom_voice_awaited(text), public.showroom_voice_may_hear() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.showroom_voice_awaited(text) TO anon, service_role;
GRANT EXECUTE ON FUNCTION public.showroom_voice_may_hear() TO authenticated, service_role;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'file_objects' AND policyname = 'showroom_voice_put') THEN
    CREATE POLICY showroom_voice_put ON public.file_objects FOR INSERT TO anon
      WITH CHECK (bucket_id = 'showroom-voice' AND (SELECT public.showroom_voice_awaited(file_objects.name)));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'file_objects' AND policyname = 'showroom_voice_hear') THEN
    CREATE POLICY showroom_voice_hear ON public.file_objects FOR SELECT TO authenticated
      USING (bucket_id = 'showroom-voice' AND (SELECT public.showroom_voice_may_hear()));
  END IF;
END $$;

-- ── The link's two: where a recording goes, and that it has arrived. Each asks the code and the token, as a save does ──
CREATE OR REPLACE FUNCTION public.showroom_log_voice_ask(p_code text, p_token text, p_visit uuid, p_status text, p_kind text, p_seconds integer)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  s showroom_log_staff := showroom_log_me(p_code, p_token);
  b showroom_log_shops;
  v lead_visits;
  v_id uuid := gen_random_uuid();
BEGIN
  SELECT * INTO b FROM showroom_log_shops WHERE id = s.branch;
  -- A visit that is kept: theirs, or one this link saved within the hour — for a colleague, or before the name on the screen was changed. One of
  -- practice is none.
  SELECT x.* INTO v FROM lead_visits x WHERE x.id = p_visit AND x.deleted_at IS NULL AND x.outlet_id = ANY (b.outlet_ids)
     AND (showroom_log_mine(x, s, b.outlet_ids) OR (x.updated_by_name LIKE '%(showroom link)' AND x.updated_at > now() - interval '1 hour'));
  IF v.id IS NULL THEN RAISE EXCEPTION 'That customer is not on your list.' USING ERRCODE = '42501'; END IF;
  -- One a reason. Sent a second time, it is there.
  IF EXISTS (SELECT 1 FROM lead_visit_voices z WHERE z.visit_id = v.id AND z.status = p_status AND z.kept_at IS NOT NULL) THEN
    RETURN jsonb_build_object('visit', showroom_log_visit_json(v));
  END IF;
  IF NOT b.voice THEN RAISE EXCEPTION 'Recordings are not taken here any more.' USING ERRCODE = '22023'; END IF;
  IF coalesce(p_kind, '') NOT IN ('m4a', 'aac', 'ogg', 'webm') OR p_seconds IS NULL OR p_seconds NOT BETWEEN 1 AND 60
     OR NOT (p_status IS NOT DISTINCT FROM v.status OR EXISTS (SELECT 1 FROM lead_visit_reasons r WHERE r.visit_id = v.id AND r.status = p_status)) THEN
    RAISE EXCEPTION 'That recording cannot be kept.' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('showroom_voice ' || b.id));
  -- Asked for and never sent.
  DELETE FROM lead_visit_voices WHERE kept_at IS NULL AND asked_at < now() - interval '1 day';
  IF (SELECT count(*) >= 150 OR count(*) FILTER (WHERE z.asked_at > now() - interval '1 hour') >= 40 FROM lead_visit_voices z WHERE z.branch = b.id AND z.asked_at > now() - interval '1 day') THEN
    RAISE EXCEPTION 'Too many recordings just now. Try again later.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO lead_visit_voices (id, visit_id, status, branch, path, seconds) VALUES (v_id, v.id, p_status, b.id, v_id || '.' || p_kind, p_seconds);
  RETURN jsonb_build_object('path', v_id || '.' || p_kind);
END $$;

CREATE OR REPLACE FUNCTION public.showroom_log_voice_kept(p_code text, p_token text, p_path text)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  s showroom_log_staff := showroom_log_me(p_code, p_token);
  z lead_visit_voices;
  v lead_visits;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('showroom_voice ' || s.branch));
  SELECT x.* INTO z FROM lead_visit_voices x WHERE x.path = p_path AND x.branch = s.branch AND EXISTS (SELECT 1 FROM file_objects f WHERE f.bucket_id = 'showroom-voice' AND f.name = x.path);
  IF z.id IS NULL THEN RAISE EXCEPTION 'The recording did not arrive.' USING ERRCODE = 'P0002'; END IF;
  -- Two phones at one customer: the first stays.
  UPDATE lead_visit_voices x SET kept_at = now() WHERE x.id = z.id AND x.kept_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM lead_visit_voices y WHERE y.visit_id = z.visit_id AND y.status = z.status AND y.kept_at IS NOT NULL);
  SELECT * INTO v FROM lead_visits WHERE id = z.visit_id;
  -- The visit went on to another status while it was on its way, and nothing else was said of this one.
  INSERT INTO lead_visit_reasons (visit_id, status, said_on) SELECT v.id, z.status, (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date WHERE z.status <> v.status ON CONFLICT DO NOTHING;
  RETURN showroom_log_visit_json(v);
END $$;
REVOKE ALL ON FUNCTION public.showroom_log_voice_ask(text, text, uuid, text, text, integer), public.showroom_log_voice_kept(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.showroom_log_voice_ask(text, text, uuid, text, text, integer), public.showroom_log_voice_kept(text, text, text) TO anon, authenticated;

-- ── The mic of one showroom, on or off. What was recorded before stays, and is heard as it was ──
CREATE OR REPLACE FUNCTION public.showroom_log_voice_set(p_branch text, p_on boolean)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM mkt_need(ARRAY['marketing.manage'], 'The showroom link is set up by Marketing''s managers.');
  PERFORM tab_write_guard(ARRAY['/marketing/showroom'], ARRAY['marketing.manage']);
  UPDATE showroom_log_shops SET voice = coalesce(p_on, false), updated_at = now() WHERE id = p_branch;
  IF NOT FOUND THEN RAISE EXCEPTION 'No such showroom.' USING ERRCODE = 'P0002'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.showroom_log_voice_set(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.showroom_log_voice_set(text, boolean) TO authenticated;
SELECT pg_temp.swap_n('public.showroom_log_admin()'::regprocedure, $q$'log', b.log, 'from', b.link_from,$q$, $q$'log', b.log, 'voice', b.voice, 'from', b.link_from,$q$);
SELECT pg_temp.swap_n('public.showroom_log_home(text,text)'::regprocedure, $q$'shop', b.name, 'sections', b.sections,$q$, $q$'shop', b.name, 'voice', b.voice AND NOT showroom_log_practice(b.id), 'sections', b.sections,$q$);

-- ── What is read of it: that there is one, and how long. Where it lies is the managers' alone ──
-- A reason that was said aloud and not written is a reason.
SELECT pg_temp.swap_n('public.lead_visit_keeps_reason()'::regprocedure,
  $q$  IF OLD.purchase_reason <> '' OR OLD.extra ? ('why_' || OLD.status) THEN$q$,
  $q$  IF OLD.purchase_reason <> '' OR OLD.extra ? ('why_' || OLD.status) OR EXISTS (SELECT 1 FROM lead_visit_voices z WHERE z.visit_id = OLD.id AND z.status = OLD.status AND z.kept_at IS NOT NULL) THEN$q$);
SELECT pg_temp.swap_n(x.sig::regprocedure,
  $q$v.purchase_reason said WHERE v.purchase_reason <> '' OR v.extra ? ('why_' || v.status)
                     UNION ALL SELECT r.status, r.said_on, r.said FROM lead_visit_reasons r WHERE r.visit_id = v.id AND r.status <> v.status) w)$q$,
  $q$v.purchase_reason said
                     UNION ALL SELECT r.status, r.said_on, r.said FROM lead_visit_reasons r WHERE r.visit_id = v.id AND r.status <> v.status) w
               LEFT JOIN lead_visit_voices z ON z.visit_id = v.id AND z.status = w.status AND z.kept_at IS NOT NULL
              WHERE w.said <> '' OR z.id IS NOT NULL OR v.extra ? ('why_' || w.status))$q$)
  FROM (VALUES ('public.showroom_log_visit_json(public.lead_visits)'), ('public.lead_visit_json(public.lead_visits)')) x(sig);
SELECT pg_temp.swap_n('public.showroom_log_visit_json(public.lead_visits)'::regprocedure,
  $q$coalesce(v.extra -> ('why_' || w.status), '[]'::jsonb))) ORDER BY$q$,
  $q$coalesce(v.extra -> ('why_' || w.status), '[]'::jsonb), 'voice', z.seconds)) ORDER BY$q$);
SELECT pg_temp.swap_n('public.lead_visit_json(public.lead_visits)'::regprocedure,
  $q$WITH ORDINALITY p(pick, i)), '[]'::jsonb))) ORDER BY$q$,
  $q$WITH ORDINALITY p(pick, i)), '[]'::jsonb), 'voice', z.seconds, 'heard', nullif(z.heard, ''))) ORDER BY$q$);
SELECT pg_temp.swap_n('public.showroom_log_customers(text)'::regprocedure,
  $q$jsonb_build_object('phone', x.phone)$q$,
  $q$jsonb_build_object('phone', x.phone, 'voices', (SELECT coalesce(jsonb_object_agg(z.status, jsonb_strip_nulls(jsonb_build_object('path', z.path, 'heard', nullif(z.heard, '')))), '{}'::jsonb) FROM lead_visit_voices z WHERE z.visit_id = x.id AND z.kept_at IS NOT NULL))$q$);

NOTIFY pgrst, 'reload schema';
COMMIT;
