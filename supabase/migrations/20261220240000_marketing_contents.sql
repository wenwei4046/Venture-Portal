-- Content Tracker (2026-12-20 — the user: "有三种 Task 是需要长期追踪的（在 Planning, Execution, After Production 之后）
-- 1. Image Ads 2. Video Ads 3. Social Media Production"): a record for each piece of content, kept after its tasks are done.
--
-- A content holds its production stage and its advertising (or publishing) status, each moved on its own; the tasks made
-- for it are linked, never changed by it — Fatigue or Failed reopens no task. The overall stage is worked out from the
-- two in the app (src/lib/marketing/contents.ts).
--
-- mkt_contents, mkt_content_tasks (function-only), mkt_contents_list(), mkt_content_save(), mkt_content_delete() —
-- /marketing/content. Safe to run twice. PGlite: tests/member-sql/validate-marketing-contents.mjs.

BEGIN;

CREATE TABLE IF NOT EXISTS public.mkt_contents (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  no            integer GENERATED ALWAYS AS IDENTITY UNIQUE,
  kind          text NOT NULL CHECK (kind IN ('image', 'video', 'social')),
  title         text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 140),
  subsidiary_id uuid REFERENCES public.mkt_subsidiaries(id),
  campaign      text NOT NULL DEFAULT '' CHECK (length(campaign) <= 80),
  owner_staff   uuid REFERENCES public.hr_staff_costs(id),
  brief         text NOT NULL DEFAULT '' CHECK (length(brief) <= 4000),
  refs          text NOT NULL DEFAULT '' CHECK (length(refs) <= 2000),
  script        text NOT NULL DEFAULT '' CHECK (length(script) <= 8000),
  stage         text NOT NULL,
  status        text NOT NULL,
  files         text NOT NULL DEFAULT '' CHECK (length(files) <= 2000),
  day           date,
  post_link     text CHECK (length(post_link) <= 500),
  live_at       timestamptz,
  rev           integer NOT NULL DEFAULT 1,
  created_by    uuid NOT NULL REFERENCES public.users(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz,
  deleted_by    uuid REFERENCES public.users(id)
);
CREATE INDEX IF NOT EXISTS mkt_contents_live ON public.mkt_contents (kind, created_at DESC) WHERE deleted_at IS NULL;
ALTER TABLE public.mkt_contents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mkt_contents FROM PUBLIC, anon, authenticated;
SELECT public.audit_register('mkt_contents', 'Marketing contents', 'Marketing', '{marketing}', 'all', p_keys => '{id}', p_labels => '{title}');

CREATE TABLE IF NOT EXISTS public.mkt_content_tasks (
  content_id uuid NOT NULL REFERENCES public.mkt_contents(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.mkt_projects(id) ON DELETE CASCADE,
  PRIMARY KEY (content_id, project_id)
);
CREATE INDEX IF NOT EXISTS mkt_content_tasks_project ON public.mkt_content_tasks (project_id);
ALTER TABLE public.mkt_content_tasks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mkt_content_tasks FROM PUBLIC, anon, authenticated;
SELECT public.audit_register('mkt_content_tasks', 'Marketing content tasks', 'Marketing', '{marketing}', 'all', p_keys => '{content_id,project_id}');

-- The production stages and the statuses a kind takes, in order; the last stage is Ready.
CREATE OR REPLACE FUNCTION public.mkt_content_words(p_kind text, p_what text)
RETURNS text[]
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
BEGIN
  RETURN CASE
    WHEN p_what = 'status' AND p_kind = 'social' THEN ARRAY['Not Scheduled', 'Ready to Publish', 'Scheduled', 'Published']
    WHEN p_what = 'status' THEN ARRAY['Not Launched', 'Creative Testing', 'Winning', 'Scaling', 'Fatigue', 'Failed']
    WHEN p_kind = 'image' THEN ARRAY['Preparing', 'Assigned', 'Designing', 'Pending Review', 'Revision', 'Ready to Launch']
    WHEN p_kind = 'video' THEN ARRAY['Briefing', 'Script Brief Writing', 'Pending Brief Approval', 'Scriptwriting', 'Pending Script Approval',
                                     'Pre-production', 'Ready to Shoot', 'Shooting', 'Pending Editing Assignment', 'Editing',
                                     'Pending Review', 'Revision', 'Ready to Launch']
    WHEN p_kind = 'social' THEN ARRAY['Planning', 'Preparing', 'Ready for Production', 'In Production', 'Pending Review', 'Ready to Publish']
    ELSE '{}'::text[] END;
END
$fn$;
REVOKE ALL ON FUNCTION public.mkt_content_words(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_content_words(text, text) TO service_role;

-- Every content, the newest first, with its tasks; what its form offers: subsidiaries, the team, the tasks to link.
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
        LEFT JOIN (SELECT t.content_id, jsonb_agg(jsonb_build_object('id', p.id, 'track', p.track_id, 'title', p.title, 'status', p.status)
                            ORDER BY p.created_at, p.track_id) AS tasks
                     FROM public.mkt_content_tasks t JOIN public.mkt_projects p ON p.id = t.project_id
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

-- A content written down (p_id null), or changed on the count it was read at. Its kind never changes.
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
  RETURN v_id;
END
$fn$;

CREATE OR REPLACE FUNCTION public.mkt_content_delete(p_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_c public.mkt_contents;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.create', 'marketing.edit'], 'Your account cannot delete contents.');
  SELECT * INTO v_c FROM public.mkt_contents WHERE id = p_id FOR UPDATE;
  IF NOT FOUND OR v_c.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'That content is not there any more.' USING ERRCODE = 'P0002';
  END IF;
  IF v_c.created_by IS DISTINCT FROM auth.uid() THEN
    PERFORM public.mkt_need(ARRAY['marketing.manage'], 'Only whoever added a content, or Marketing''s managers, may delete it.');
  END IF;
  UPDATE public.mkt_contents SET deleted_at = now(), deleted_by = auth.uid() WHERE id = p_id;
END
$fn$;

REVOKE ALL ON FUNCTION public.mkt_contents_list() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_content_save(uuid, integer, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_content_delete(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_contents_list() TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_content_save(uuid, integer, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_content_delete(uuid) TO authenticated;

INSERT INTO public.permission_page_tabs (page, tab_id) VALUES ('/marketing/content', 'mkt.projects') ON CONFLICT DO NOTHING;

NOTIFY pgrst, 'reload schema';

COMMIT;
