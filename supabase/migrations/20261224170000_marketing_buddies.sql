-- 20261224170000_marketing_buddies.sql
-- 2026-12-23 — Marketing: the Working Buddies, InHub's, in place of My Space's pet (the user: "它的那个宠物的那个 setting 本身，
-- 喂食物啊等等", "一模一样"; "Portal 的 My Space 原本那只宠物全部换掉", level and XP not kept).
--   mkt_spaces.buddy      what one chose: {on, who (at most 3 of the twelve), talk, care, skip, names, bday} — `bday` one's
--                         own birthday as MM-DD, typed by themselves and read back by nobody else
--   mkt_spaces.fed        the snacks already eaten (`<project>:<stage>`), the latest 300
--   mkt_buddy()           one's own choice, and the work as the buddies see it: every stage the team finished in the last
--                         seven days (each brings a snack) and one's own open ones (what they react to)
--   mkt_buddy_save(patch) what was sent of it: `set` (whole) or `eat` (one snack) — Marketing · Edit, one's own row
-- Replaced from production's body (md5 equal — 20261025038000's): mkt_lobby — everybody on the roster with a login whose
-- buddies are on; mkt_space_of — their buddies (never their birthday or reminders).
-- The old pet (mkt_spaces.pet, pet_path, mkt_pet_log and their functions) is no longer shown and nothing of it is deleted;
-- the trophies still come from mkt_pet().
-- PGlite: tests/member-sql/validate-marketing-buddies.mjs.

ALTER TABLE public.mkt_spaces ADD COLUMN IF NOT EXISTS buddy jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.mkt_spaces ADD COLUMN IF NOT EXISTS fed jsonb NOT NULL DEFAULT '[]'::jsonb;

-- ── What anybody may see of somebody's buddies: which, and their names ─────────────────
CREATE OR REPLACE FUNCTION public.mkt_buddies_shown(p_buddy jsonb)
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
BEGIN
  RETURN jsonb_build_object('on', coalesce(p_buddy -> 'on', 'true'::jsonb), 'who', coalesce(p_buddy -> 'who', '["tiger"]'::jsonb),
                            'names', coalesce(p_buddy -> 'names', '{}'::jsonb));
END
$fn$;

-- ── One's own ─────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.mkt_buddy()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_me    uuid;
  v_first text;
  v_s     public.mkt_spaces;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  v_me := public.mkt_me_staff();
  SELECT r.first_name INTO v_first FROM public.mkt_roster() r WHERE r.staff_id = v_me;
  SELECT * INTO v_s FROM public.mkt_spaces WHERE user_id = auth.uid();
  RETURN jsonb_build_object(
    'set', coalesce(v_s.buddy, '{}'::jsonb), 'fed', coalesce(v_s.fed, '[]'::jsonb), 'first', v_first,
    'tasks', coalesce((
      SELECT jsonb_agg(jsonb_build_object('p', t.project_id, 'i', t.idx, 'title', t.title, 'stage', t.name, 'due', t.due_on,
                                          'days', t.sla, 'doneAt', t.done_at, 'mine', t.mine) ORDER BY t.done_at NULLS LAST, t.due_on, t.project_id, t.idx)
        FROM (
          SELECT d.* FROM (
            SELECT s.project_id, s.idx, p.title, s.name, s.due_on, s.sla, s.done_at, (s.owner_staff IS NOT DISTINCT FROM v_me AND v_me IS NOT NULL) AS mine
              FROM public.mkt_stages s JOIN public.mkt_projects p ON p.id = s.project_id
             WHERE s.status = 'done' AND s.done_at >= now() - interval '7 days' AND p.status <> 'cancelled'
             ORDER BY s.done_at DESC LIMIT 300) d
          UNION ALL
          SELECT o.* FROM (
            SELECT s.project_id, s.idx, p.title, s.name, s.due_on, s.sla, NULL::timestamptz, true
              FROM public.mkt_stages s JOIN public.mkt_projects p ON p.id = s.project_id
             WHERE s.owner_staff = v_me AND s.status <> 'done' AND p.status NOT IN ('done', 'cancelled')
             ORDER BY s.due_on NULLS LAST LIMIT 300) o) t), '[]'::jsonb));
END
$fn$;

CREATE OR REPLACE FUNCTION public.mkt_buddy_save(p_patch jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_kinds text[] := ARRAY['rat', 'ox', 'tiger', 'rabbit', 'dragon', 'snake', 'horse', 'goat', 'monkey', 'rooster', 'dog', 'pig'];
  v_cares text[] := ARRAY['water', 'walk', 'far', 'eyes', 'stretch', 'wrist', 'lunch', 'breath', 'home'];
  v_b     jsonb;
  v_key   text;
  v_row   public.mkt_spaces;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Changing your buddies is not open to your account.');
  IF p_patch IS NULL OR jsonb_typeof(p_patch) IS DISTINCT FROM 'object' OR NOT (p_patch ?| ARRAY['set', 'eat']) THEN
    RAISE EXCEPTION 'Nothing to save.' USING ERRCODE = '22023';
  END IF;

  IF p_patch ? 'set' THEN
    v_b := p_patch -> 'set';
    IF jsonb_typeof(v_b) IS DISTINCT FROM 'object'
       OR jsonb_typeof(v_b -> 'on') IS DISTINCT FROM 'boolean'
       OR jsonb_typeof(v_b -> 'who') IS DISTINCT FROM 'array'
       OR jsonb_typeof(v_b -> 'skip') IS DISTINCT FROM 'array'
       OR jsonb_typeof(v_b -> 'names') IS DISTINCT FROM 'object'
       OR coalesce(v_b ->> 'talk', '') NOT IN ('all', 'big')
       OR coalesce(v_b ->> 'care', '') NOT IN ('hour', 'half', 'off') THEN
      RAISE EXCEPTION 'Pick your buddies from the list.' USING ERRCODE = '22023';
    END IF;
    IF jsonb_array_length(v_b -> 'who') > 3
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(v_b -> 'who') k WHERE jsonb_typeof(k) <> 'string' OR NOT ((k #>> '{}') = ANY (v_kinds)))
       OR (SELECT count(*) <> count(DISTINCT k) FROM jsonb_array_elements_text(v_b -> 'who') k) THEN
      RAISE EXCEPTION 'Choose up to three of the twelve.' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_b -> 'skip') k WHERE jsonb_typeof(k) <> 'string' OR NOT ((k #>> '{}') = ANY (v_cares)))
       OR jsonb_array_length(v_b -> 'skip') > 9 THEN
      RAISE EXCEPTION 'Pick what they remind you of from the list.' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_each(v_b -> 'names') n
                WHERE NOT (n.key = ANY (v_kinds)) OR jsonb_typeof(n.value) <> 'string' OR length(n.value #>> '{}') NOT BETWEEN 1 AND 12) THEN
      RAISE EXCEPTION 'A buddy''s name is at most 12 characters.' USING ERRCODE = '22023';
    END IF;
    IF coalesce(v_b ->> 'bday', '') !~ '^((0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01]))?$' THEN
      RAISE EXCEPTION 'Pick a day and a month.' USING ERRCODE = '22023';
    END IF;
    v_b := jsonb_strip_nulls(jsonb_build_object('on', v_b -> 'on', 'who', v_b -> 'who', 'talk', v_b -> 'talk', 'care', v_b -> 'care',
      'skip', v_b -> 'skip', 'names', v_b -> 'names', 'bday', nullif(v_b ->> 'bday', '')));
  END IF;
  IF p_patch ? 'eat' THEN
    v_key := p_patch ->> 'eat';
    IF coalesce(v_key, '') !~ '^[0-9a-f-]{36}:[0-9]{1,2}(:a)?$' THEN
      RAISE EXCEPTION 'That snack is not on the plate.' USING ERRCODE = '22023';
    END IF;
  END IF;

  INSERT INTO public.mkt_spaces (user_id) VALUES (auth.uid()) ON CONFLICT (user_id) DO NOTHING;
  SELECT * INTO v_row FROM public.mkt_spaces WHERE user_id = auth.uid() FOR UPDATE;
  UPDATE public.mkt_spaces
     SET buddy = coalesce(v_b, v_row.buddy),
         fed = CASE WHEN v_key IS NULL OR v_row.fed ? v_key THEN v_row.fed
                    WHEN jsonb_array_length(v_row.fed) >= 300 THEN (v_row.fed - 0) || to_jsonb(v_key)
                    ELSE v_row.fed || to_jsonb(v_key) END
   WHERE user_id = auth.uid()
  RETURNING * INTO v_row;
  RETURN jsonb_build_object('set', v_row.buddy, 'fed', v_row.fed);
END
$fn$;

-- ── The lobby: the roster's buddies ───────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.mkt_lobby()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object('staff', r.staff_id, 'first', r.first_name, 'title', r.title,
                                        'buddy', public.mkt_buddies_shown(sp.buddy))
           ORDER BY r.first_name, r.staff_id)
      FROM public.mkt_roster() r
      LEFT JOIN public.mkt_spaces sp ON sp.user_id = r.user_id
     WHERE r.user_id IS NOT NULL AND coalesce(sp.buddy ->> 'on', 'true') = 'true'
       AND coalesce(sp.buddy -> 'who', '["tiger"]'::jsonb) <> '[]'::jsonb), '[]'::jsonb);
END
$fn$;

-- ── A visit: their buddies ────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.mkt_space_of(p_staff uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_r record;
  v_s public.mkt_spaces;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  SELECT * INTO v_r FROM public.mkt_roster() r WHERE r.staff_id = p_staff;
  IF NOT FOUND OR v_r.user_id IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT * INTO v_s FROM public.mkt_spaces WHERE user_id = v_r.user_id;
  RETURN jsonb_build_object(
    'staff', v_r.staff_id, 'first', v_r.first_name, 'full', v_r.full_name, 'title', v_r.title, 'role', v_r.role_label,
    'space', CASE WHEN v_s.user_id IS NULL THEN NULL ELSE jsonb_build_object(
               'theme', v_s.theme, 'cover', v_s.cover, 'coverPath', v_s.cover_path, 'avatarPath', v_s.avatar_path,
               'status', v_s.status, 'notes', v_s.notes,
               'photoPath', CASE WHEN v_s.photo_path LIKE 'space/%' THEN v_s.photo_path END,
               'room', v_s.room, 'pet', v_s.pet, 'petPath', v_s.pet_path) END,
    'buddy', public.mkt_buddies_shown(v_s.buddy),
    'stats', public.mkt_pet_of(v_r.staff_id));
END
$fn$;

-- ── Who may call what ──────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.mkt_buddies_shown(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_buddies_shown(jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.mkt_buddy() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_buddy_save(jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_lobby() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_space_of(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_buddy() TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_buddy_save(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_lobby() TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_space_of(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
