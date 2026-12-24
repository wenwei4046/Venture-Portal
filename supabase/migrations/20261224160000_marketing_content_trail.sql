-- A content on its tasks' trails (2026-12-24 — phase 4 of InHub into Marketing's view; the user: "开一个 task，它就有一个 task
-- code，那 task code 本身就 linkage with 这个 task 里面的 progressive audit trail").
--
-- mkt_content_save writes each linked task's trail: linked, unlinked, and every step of its stage or status (production's
-- body, md5 18374975e674ff6ca8d46fb273e9b7ff, additions only). mkt_contents_list gives each linked task's stage — "3 of 7 ·
-- Edit" (production's, a814643ae54e3b4b2c9b2b79b619742c). mkt_task_contents(project): the contents made for a task, for its
-- page. /marketing/performance on the Projects tab. Safe to run twice. PGlite: tests/member-sql/validate-marketing-contents.mjs.

BEGIN;

CREATE OR REPLACE FUNCTION public.mkt_contents_list()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_all boolean;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  v_all := coalesce(public.has_any_action(ARRAY['marketing.manage']), false);
  RETURN jsonb_build_object(
    'contents', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', c.id, 'no', c.no, 'kind', c.kind, 'title', c.title, 'sub', c.subsidiary_id,
               'campaign', c.campaign, 'owner', c.owner_staff, 'ownerName', h.employee_name, 'brief', c.brief, 'refs', c.refs, 'script', c.script,
               'stage', c.stage, 'status', c.status, 'files', c.files, 'day', c.day, 'postLink', c.post_link, 'liveAt', c.live_at,
               'made', (c.created_at AT TIME ZONE 'Asia/Kuala_Lumpur')::date, 'rev', c.rev, 'mine', v_all OR c.created_by = auth.uid(),
               'tasks', coalesce(k.tasks, '[]'::jsonb)) ORDER BY c.created_at DESC, c.no DESC)
        FROM public.mkt_contents c
        LEFT JOIN public.hr_staff_costs h ON h.id = c.owner_staff
        LEFT JOIN (SELECT t.content_id, jsonb_agg(jsonb_build_object('id', p.id, 'track', p.track_id, 'title', p.title, 'status', p.status,
                              'cur', p.cur, 'stages', g.n, 'stage', g.name)
                            ORDER BY p.created_at, p.track_id) AS tasks
                     FROM public.mkt_content_tasks t JOIN public.mkt_projects p ON p.id = t.project_id
                     LEFT JOIN LATERAL (SELECT count(*) AS n, max(s.name) FILTER (WHERE s.idx = p.cur) AS name
                                          FROM public.mkt_stages s WHERE s.project_id = p.id) g ON true
                    WHERE p.deleted_at IS NULL GROUP BY t.content_id) k ON k.content_id = c.id
       WHERE c.deleted_at IS NULL), '[]'::jsonb),
    'subs', coalesce((SELECT jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'emoji', s.emoji) ORDER BY s.sort_order, s.name)
                        FROM public.mkt_subsidiaries s WHERE s.active), '[]'::jsonb),
    'people', coalesce((SELECT jsonb_agg(jsonb_build_object('id', r.staff_id, 'name', r.first_name) ORDER BY r.first_name, r.staff_id)
                          FROM public.mkt_roster() r), '[]'::jsonb),
    'tasks', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', p.id, 'track', p.track_id, 'title', p.title, 'status', p.status, 'sub', p.subsidiary_id)
                       ORDER BY p.created_at DESC, p.track_id)
        FROM (SELECT * FROM public.mkt_projects x
               WHERE x.deleted_at IS NULL AND x.status <> 'cancelled' AND NOT (x.kind = 'recurring' AND x.series_id IS NULL)
               ORDER BY x.created_at DESC LIMIT 500) p), '[]'::jsonb));
END
$fn$;

CREATE OR REPLACE FUNCTION public.mkt_content_save(p_id uuid, p_rev integer, p_c jsonb)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_c      public.mkt_contents;
  v_kind   text := p_c ->> 'kind';
  v_title  text := btrim(regexp_replace(coalesce(p_c ->> 'title', ''), '\s+', ' ', 'g'));
  v_camp   text := btrim(regexp_replace(coalesce(p_c ->> 'campaign', ''), '\s+', ' ', 'g'));
  v_link   text := nullif(btrim(coalesce(p_c ->> 'postLink', '')), '');
  v_sub    uuid := nullif(p_c ->> 'sub', '')::uuid;
  v_owner  uuid := nullif(p_c ->> 'owner', '')::uuid;
  v_day    date := nullif(p_c ->> 'day', '')::date;
  v_stage  text;
  v_status text;
  v_tasks  uuid[];
  v_id     uuid;
  v_live   boolean;
  v_code   text;
  v_was    uuid[];
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.create', 'marketing.edit'], 'Your account cannot change contents.');
  IF p_id IS NOT NULL THEN
    SELECT * INTO v_c FROM public.mkt_contents WHERE id = p_id FOR UPDATE;
    IF NOT FOUND OR v_c.deleted_at IS NOT NULL THEN
      RAISE EXCEPTION 'That content is not there any more.' USING ERRCODE = 'P0002';
    END IF;
    IF v_c.rev IS DISTINCT FROM p_rev THEN
      RAISE EXCEPTION 'Somebody changed this content since you opened it — reload to see it.' USING ERRCODE = 'PT409';
    END IF;
    v_kind := v_c.kind;
  END IF;
  IF v_kind IS NULL OR v_kind NOT IN ('image', 'video', 'social') THEN
    RAISE EXCEPTION 'A content is an Image Ad, a Video Ad or Social Media.' USING ERRCODE = '22023';
  END IF;
  v_stage := coalesce(p_c ->> 'stage', (public.mkt_content_words(v_kind, 'stage'))[1]);
  v_status := coalesce(p_c ->> 'status', (public.mkt_content_words(v_kind, 'status'))[1]);
  IF v_stage <> ALL (public.mkt_content_words(v_kind, 'stage')) OR v_status <> ALL (public.mkt_content_words(v_kind, 'status')) THEN
    RAISE EXCEPTION 'That stage or status is not one of this content''s.' USING ERRCODE = '22023';
  END IF;
  IF length(v_title) NOT BETWEEN 1 AND 140 THEN
    RAISE EXCEPTION 'Give the content a name of at most 140 characters.' USING ERRCODE = '22023';
  END IF;
  IF length(v_camp) > 80 OR length(coalesce(p_c ->> 'brief', '')) > 4000 OR length(coalesce(p_c ->> 'refs', '')) > 2000
     OR length(coalesce(p_c ->> 'script', '')) > 8000 OR length(coalesce(p_c ->> 'files', '')) > 2000 THEN
    RAISE EXCEPTION 'One of the boxes is too long.' USING ERRCODE = '22023';
  END IF;
  IF v_link IS NOT NULL AND (length(v_link) > 500 OR v_link !~* '^https?://\S+$') THEN
    RAISE EXCEPTION 'The link starts with https:// and has no spaces.' USING ERRCODE = '22023';
  END IF;
  IF v_sub IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.mkt_subsidiaries s WHERE s.id = v_sub) THEN
    RAISE EXCEPTION 'That brand is not there.' USING ERRCODE = '22023';
  END IF;
  IF v_owner IS NOT NULL AND v_owner IS DISTINCT FROM v_c.owner_staff
     AND NOT EXISTS (SELECT 1 FROM public.mkt_roster() r WHERE r.staff_id = v_owner) THEN
    RAISE EXCEPTION 'The owner is not on Marketing''s team.' USING ERRCODE = '22023';
  END IF;
  v_tasks := ARRAY(SELECT DISTINCT x::uuid FROM jsonb_array_elements_text(coalesce(p_c -> 'tasks', '[]'::jsonb)) x);
  IF cardinality(v_tasks) > 50 THEN
    RAISE EXCEPTION 'At most 50 tasks on a content.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(v_tasks) x WHERE NOT EXISTS (SELECT 1 FROM public.mkt_projects p WHERE p.id = x AND p.deleted_at IS NULL)) THEN
    RAISE EXCEPTION 'One of the tasks is not there any more.' USING ERRCODE = '22023';
  END IF;
  -- Launched or published: the moment is kept the first time, and given up when it is put back.
  v_live := CASE WHEN v_kind = 'social' THEN v_status = 'Published' ELSE v_status <> 'Not Launched' END;
  v_was := ARRAY(SELECT t.project_id FROM public.mkt_content_tasks t JOIN public.mkt_projects p ON p.id = t.project_id
                  WHERE t.content_id = p_id AND p.deleted_at IS NULL);
  IF p_id IS NULL THEN
    INSERT INTO public.mkt_contents (kind, title, subsidiary_id, campaign, owner_staff, brief, refs, script, stage, status, files, day, post_link, live_at, created_by)
    VALUES (v_kind, v_title, v_sub, v_camp, v_owner, btrim(coalesce(p_c ->> 'brief', '')), btrim(coalesce(p_c ->> 'refs', '')),
            btrim(coalesce(p_c ->> 'script', '')), v_stage, v_status, btrim(coalesce(p_c ->> 'files', '')), v_day, v_link,
            CASE WHEN v_live THEN now() END, auth.uid())
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.mkt_contents
       SET title = v_title, subsidiary_id = v_sub, campaign = v_camp, owner_staff = v_owner, brief = btrim(coalesce(p_c ->> 'brief', '')),
           refs = btrim(coalesce(p_c ->> 'refs', '')), script = btrim(coalesce(p_c ->> 'script', '')), stage = v_stage, status = v_status,
           files = btrim(coalesce(p_c ->> 'files', '')), day = v_day, post_link = v_link,
           live_at = CASE WHEN v_live THEN coalesce(live_at, now()) END, rev = rev + 1, updated_at = now()
     WHERE id = p_id;
    v_id := p_id;
    -- A task deleted since is off the list the page read: its link waits for the task to be restored.
    DELETE FROM public.mkt_content_tasks t USING public.mkt_projects p
     WHERE t.content_id = v_id AND p.id = t.project_id AND p.deleted_at IS NULL AND t.project_id <> ALL (v_tasks);
  END IF;
  INSERT INTO public.mkt_content_tasks (content_id, project_id) SELECT v_id, x FROM unnest(v_tasks) x ON CONFLICT DO NOTHING;
  -- On each task's own trail: the content made for it, taken off it, and each step it takes.
  SELECT CASE v_kind WHEN 'image' THEN 'IMG' WHEN 'video' THEN 'VID' ELSE 'SOC' END || '-' || lpad(c.no::text, 4, '0') INTO v_code
    FROM public.mkt_contents c WHERE c.id = v_id;
  PERFORM public.mkt_log(x, 'content linked', p_data => jsonb_build_object('code', v_code, 'title', v_title))
     FROM unnest(v_tasks) x WHERE x <> ALL (v_was);
  PERFORM public.mkt_log(x, 'content unlinked', p_data => jsonb_build_object('code', v_code, 'title', v_title))
     FROM unnest(v_was) x WHERE x <> ALL (v_tasks);
  IF p_id IS NOT NULL AND v_c.stage <> v_stage THEN
    PERFORM public.mkt_log(x, 'content moved', p_from_to => v_c.stage || ' → ' || v_stage, p_data => jsonb_build_object('code', v_code, 'title', v_title))
       FROM unnest(v_tasks) x WHERE x = ANY (v_was);
  END IF;
  IF p_id IS NOT NULL AND v_c.status <> v_status THEN
    PERFORM public.mkt_log(x, 'content moved', p_from_to => v_c.status || ' → ' || v_status, p_data => jsonb_build_object('code', v_code, 'title', v_title))
       FROM unnest(v_tasks) x WHERE x = ANY (v_was);
  END IF;
  RETURN v_id;
END
$fn$;

CREATE OR REPLACE FUNCTION public.mkt_task_contents(p_project uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object('id', c.id, 'no', c.no, 'kind', c.kind, 'title', c.title, 'stage', c.stage, 'status', c.status,
             'day', c.day, 'postLink', c.post_link) ORDER BY c.created_at, c.no)
      FROM public.mkt_content_tasks t JOIN public.mkt_contents c ON c.id = t.content_id
     WHERE t.project_id = p_project AND c.deleted_at IS NULL), '[]'::jsonb);
END
$fn$;
REVOKE ALL ON FUNCTION public.mkt_task_contents(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_task_contents(uuid) TO authenticated;

INSERT INTO public.permission_page_tabs (page, tab_id) VALUES ('/marketing/performance', 'mkt.projects') ON CONFLICT DO NOTHING;

NOTIFY pgrst, 'reload schema';

COMMIT;
