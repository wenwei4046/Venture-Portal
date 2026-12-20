-- Marketing — ⇄ Reassign an approval (2026-12-20; the user, of the task page's Reassign: "不能 Reassign Approval").
-- mkt_stage_reassign moves who DOES a stage; nothing but Replace Person (every place a person stands) moved who approves
-- it. One approver on one level of one stage of one task, changed for somebody on Marketing's roster.
--  * The manager's (Marketing · Manage), on the tasks mkt_stage_reassign takes, a stage not done.
--  * `p_level` 0-based; `p_from` the approver as the level holds them: a staff id, or 'next' (the next stage's person).
--    Never the PIC — they approve on their own link. Not somebody who has approved already, nor a level passed.
--  * The new approver is on no level of the stage yet. The level keeps its rule and its order.
--  * The new approver is told (waiting for them now, or on the plan), the one before told; the trail's `replaced` line
--    (role appr), as Replace Person writes it.
-- A new function; nothing of production's is changed.
-- PGlite: tests/member-sql/validate-marketing-approver-reassign.mjs.

CREATE OR REPLACE FUNCTION public.mkt_approver_reassign(p_project uuid, p_stage integer, p_level integer, p_from text,
                                                        p_staff uuid, p_reason text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_p      public.mkt_projects;
  v_s      public.mkt_stages;
  v_appr   jsonb;
  v_lv     jsonb;
  v_key    text := lower(btrim(coalesce(p_from, '')));
  v_was    text;   -- who `p_from` stands for now (a staff id, or NULL while nobody is on the next stage)
  v_from   text;
  v_to     text;
  v_now    boolean;
  v_reason text := nullif(btrim(regexp_replace(coalesce(p_reason, ''), '\s+', ' ', 'g')), '');
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'Reassigning an approval is the manager''s.');
  SELECT * INTO v_p FROM public.mkt_projects WHERE id = p_project FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That task is not there.' USING ERRCODE = 'P0002';
  END IF;
  IF v_p.kind = 'product' OR (v_p.kind = 'recurring' AND v_p.series_id IS NULL) THEN
    RAISE EXCEPTION 'Reassign an approval of a task, a run or a deliverable.' USING ERRCODE = '22023';
  END IF;
  IF v_p.status NOT IN ('active', 'paused', 'planning') THEN
    RAISE EXCEPTION 'That task is not open (%).', v_p.status USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_s FROM public.mkt_stages WHERE project_id = v_p.id AND idx = p_stage FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That stage is not there.' USING ERRCODE = 'P0002';
  END IF;
  IF v_s.status = 'done' THEN
    RAISE EXCEPTION '% is done — it stays as it was.', v_s.name USING ERRCODE = '22023';
  END IF;
  IF v_key = 'pic' THEN
    RAISE EXCEPTION 'The PIC approves on their own link.' USING ERRCODE = '22023';
  END IF;
  v_appr := public.mkt_levels_norm(v_s.appr);
  v_lv := public.mkt_level_at(v_appr, p_level);
  IF v_lv IS NULL OR NOT (v_lv -> 'ids' ? v_key) THEN
    RAISE EXCEPTION 'That approver is not on % any more — reload to see it.', v_s.name USING ERRCODE = 'PT409';
  END IF;
  v_was := CASE v_key WHEN 'next' THEN v_lv ->> 'nextWho' WHEN 'assign' THEN NULL ELSE v_key END;
  v_now := v_s.status = 'review' AND v_s.appr_idx = p_level;
  IF v_s.status = 'review' AND (p_level < v_s.appr_idx
       OR (v_now AND v_was IS NOT NULL AND coalesce(v_s.appr_ok, '{}'::jsonb) ? v_was)) THEN
    RAISE EXCEPTION 'That approval of % is in already.', v_s.name USING ERRCODE = '22023';
  END IF;
  IF p_staff IS NULL OR NOT EXISTS (SELECT 1 FROM public.mkt_roster() r WHERE r.staff_id = p_staff) THEN
    RAISE EXCEPTION 'Pick a person on Marketing''s team.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.mkt_appr_people(v_appr) a WHERE a.who = p_staff) THEN
    RAISE EXCEPTION '% approves % already.', public.mkt_staff_name(p_staff), v_s.name USING ERRCODE = '22023';
  END IF;
  IF length(coalesce(v_reason, '')) > 300 THEN
    RAISE EXCEPTION 'Say why in at most 300 characters.' USING ERRCODE = '22023';
  END IF;

  v_from := CASE WHEN v_key = 'assign' THEN 'Nobody yet'
                 WHEN v_was IS NULL THEN 'Next stage''s person'
                 ELSE coalesce(public.mkt_staff_name(v_was::uuid), 'Somebody') END;
  v_to := public.mkt_staff_name(p_staff);
  v_lv := v_lv || jsonb_build_object('ids', (SELECT jsonb_agg(CASE WHEN x = v_key THEN p_staff::text ELSE x END ORDER BY o)
                                               FROM jsonb_array_elements_text(v_lv -> 'ids') WITH ORDINALITY AS t(x, o)));
  IF v_key = 'next' THEN
    v_lv := v_lv - 'nextWho';
  END IF;
  UPDATE public.mkt_stages SET appr = jsonb_set(v_appr, ARRAY[p_level::text], v_lv)
   WHERE project_id = v_p.id AND idx = v_s.idx;
  UPDATE public.mkt_projects SET updated_at = now() WHERE id = v_p.id;

  PERFORM public.mkt_log(v_p.id, 'replaced', v_s.idx, v_s.name, v_from || ' → ' || v_to, v_reason,
            p_data => jsonb_build_object('role', 'appr', 'level', p_level + 1, 'swap', v_from || ' → ' || v_to));
  PERFORM public.mkt_notify(p_staff, v_p.id,
            left(CASE WHEN v_now THEN v_s.name || ' v' || v_s.ver || ' waits for your approval' ELSE 'You approve ' || v_s.name END, 200),
            v_p.track_id || ' · ' || v_p.title || coalesce(' — "' || v_reason || '"', ''),
            CASE WHEN v_now THEN 'review' ELSE 'task' END);
  IF v_was ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    PERFORM public.mkt_notify(v_was::uuid, v_p.id, left('Approving ' || v_s.name || ' of "' || v_p.title || '" moved to ' || v_to, 200),
              coalesce('"' || v_reason || '"', v_p.track_id), 'task');
  END IF;
  RETURN jsonb_build_object('id', v_p.id, 'track', v_p.track_id);
END
$fn$;

REVOKE ALL ON FUNCTION public.mkt_approver_reassign(uuid, integer, integer, text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_approver_reassign(uuid, integer, integer, text, uuid, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
