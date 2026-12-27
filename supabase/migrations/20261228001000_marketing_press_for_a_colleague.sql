-- Marketing View v2, second round — A MANAGER PRESSES FOR A COLLEAGUE (Loo, 27 Dec 2026): "manager 和 assistant manager 可以帮同事按 …
-- 在那里可以帮同事 Accept task，也可以帮他们按其他的 action（Start、交上去等等）… 帮按也要对没有 login 的人有效 … 每次帮按都记在 task 的
-- trail：谁按的、帮谁按的 … Productivity 和 on time 还是算 stage 本人的." And, asked whether for an approver too: "开放".
--
-- ONE DOOR, mkt_press_for(p_for, p_step, p_args), for whoever holds Marketing · Manage — the shared Principal login, which is nobody's on
-- People, too. It asks that p_for is on Marketing's team, locks the task, holds what is pressed against whose it is at that moment (passed on a
-- second ago: PT409, "It is Siti's now"), notes for whom it presses, and calls the very function that person's own press calls. Those stay as
-- they are, and so does every press for oneself.
--
--   THE NOTE is a setting of this one transaction (mkt.press_for), set and cleared by the door alone and read by mkt_for_whom() alone — which
--   counts it for nobody but a manager. A browser reaches functions, never a setting, and no function sets one it is handed the name of. What
--   fails takes the note with it; nothing but the step runs while it stands: the runs that come due with every press are made after it.
--   While it stands:
--     mkt_me_staff()     the colleague: hers to accept, to fill in, to hand in; her sub-task to give, her yes to say
--     mkt_actor()        "Rachel for Aina", "Principal for Aina" — the trail, its PDF, a file's card and the notices say it with it
--     mkt_log()          the login that pressed, as ever (actor_user) — and for whom, in a column of its own (mkt_events.for_staff)
--     mkt_me_login()     whose a sub-task given is: her login's, nobody's where she has none
--     mkt_notify(), mkt_subtask_tell()   everybody hears as if she had pressed — she too, of what comes to her with it: the next stage, a yes, a
--                        stage sent back. Of what was done for her she has a line of her own instead (mkt_helped: one a task, in the bell, no push).
--                        Where whoever presses is next in line, it stands in their bell too, and their phone stays still.
--   auth.uid() is the login that pressed, everywhere: the portal's audit names it, and a file sent up is that login's own.
--
-- APPROVING FOR SOMEBODY is one word in one function, mkt_approve_for(): 'all' (his answer) · 'others', never whoever handed that round in · 'none' — a
-- stage's yes and a sub-task's review alike. What one approves in one's own name is one's own, whoever handed it in.
--
-- THE FIGURES stay the person's: what is read off a stage never knew who pressed; the two that go by the trail's author read for whom it was
-- (My Space's "a part in it", and Tracking's answers — who said yes, and how fast). Left as it is on purpose: Tracking's reading of who handed a stage in where
-- the trail does not say whose it was — lines from before that was kept, none of them pressed for anybody.
--
-- SUB-TASKS GO TO ANYBODY ON THE TEAM: they were refused to whoever has no login (ten of twelve), who could not press Accept. A manager can now.
--
-- TWO PEOPLE IN ONE FORM, or one in two windows: the last save won, without a word. A save now says what stood there when it was typed (`was`:
-- everything that window knows to have stood there, so that its own saves never refuse each other). Changed by somebody else since, a field is
-- refused (PT409, with what stands there now); one that says what it said before changes nothing; links and files are put together one by one.
-- Without `was` — the app as it runs until the deployment — a save is what it was.
--
-- Every function changed starts from production's body (read 28 Dec 2026, 01:20 KL, after Tracking, Names and Billing; md5(prosrc) without \r), its
-- statements swapped exactly once (pg_temp.swap_check); mkt_me_staff and mkt_actor are written whole:
--   mkt_me_staff        f50ce1dd8fae3d2b0a576a32cac44495   mkt_actor           5a20928cd9747ebf06dddbb4c5976c40
--   mkt_log             dbaa827145d484f4c381547a136e75b8   mkt_notify          b6792ded651d2e2192ee26973cebe783
--   mkt_subtask_tell    89bd391af4b334cc0f7aee1851f97f8b   mkt_top_up_due      2b097f0bcbad0c61fee4ea054308c1a5
--   mkt_subtask_add     ac059bee3da3c0e17c8337dde09faaff   mkt_subtask_change  58d876b7e388570b8b6e77140a862b74
--   mkt_post_mark       9c3522af96da6b48dc4dc611c75cc5df   mkt_stage_save      d250e3dfe3abfa38d2ed089b92aa0a85
--   mkt_subtask_save    05ba741ab1b42a52a4e939f123c7e03e   mkt_space_work      9b27127d7f4f51ed6b2ec41e804b4923
--   mkt_project         65d5450f1b89a6fcd1a6597ca3f1fe8f   mkt_tracking        4523696a3c79dfd6246c3e3097ed6ab5
-- The statements swapped are none that 20261227210500 (the chat) swaps: either order works.
-- Every answer only grows; no signature changes. Safe to run twice. PGlite: tests/member-sql/validate-marketing-help.mjs.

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
  v_pat := regexp_replace(regexp_replace(p_old, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g'), '\s+', '\\s+', 'g');
  -- Already swapped: the new statement is there, and the old one only inside it.
  IF strpos(v_src, p_new) > 0 AND (p_new ~ v_pat OR v_src !~ v_pat) THEN
    RETURN;
  END IF;
  SELECT count(*) INTO v_n FROM regexp_matches(v_src, v_pat, 'g');
  IF v_n <> 1 THEN
    RAISE EXCEPTION '%: its statement is there % times, not once — it changed since this migration was written', p_sig, v_n;
  END IF;
  v_found := (regexp_match(v_src, '(' || v_pat || ')'))[1];
  EXECUTE replace(pg_get_functiondef(p_sig), v_found, p_new);
END
$fn$;

-- ── 1. For whom ───────────────────────────────────────────────────────────────────────────────────────────────────────

ALTER TABLE public.mkt_events ADD COLUMN IF NOT EXISTS for_staff uuid REFERENCES public.hr_staff_costs(id) ON DELETE SET NULL;
COMMENT ON COLUMN public.mkt_events.for_staff IS 'Whose step it was, where somebody else pressed it for them (mkt_press_for); actor_user is the login that pressed.';
CREATE INDEX IF NOT EXISTS mkt_events_for_staff ON public.mkt_events (for_staff, project_id) WHERE for_staff IS NOT NULL;

-- Whom this step is pressed for; NULL: for oneself. The one reader of the door's note.
CREATE OR REPLACE FUNCTION public.mkt_for_whom()
RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_for text := nullif(current_setting('mkt.press_for', true), '');
BEGIN
  IF v_for IS NULL OR auth.uid() IS NULL OR NOT coalesce(public.has_any_action(ARRAY['marketing.manage']), false) THEN
    RETURN NULL;
  END IF;
  RETURN v_for::uuid;
END
$fn$;

-- The login's own record on People, whomever it presses for: mkt_me_staff() as it was.
CREATE OR REPLACE FUNCTION public.mkt_me_own()
RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NULL;
  END IF;
  RETURN (SELECT s.id FROM public.hr_staff_costs s
           WHERE s.user_id = auth.uid() AND s.status = 'active'
           ORDER BY s.created_at, s.id LIMIT 1);
END
$fn$;

CREATE OR REPLACE FUNCTION public.mkt_me_staff()
RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN coalesce(public.mkt_for_whom(), public.mkt_me_own());
END
$fn$;

-- The login a step is of: the colleague's own, NULL where they have none.
CREATE OR REPLACE FUNCTION public.mkt_me_login()
RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_for uuid := public.mkt_for_whom();
BEGIN
  RETURN CASE WHEN v_for IS NULL THEN auth.uid() ELSE (SELECT s.user_id FROM public.hr_staff_costs s WHERE s.id = v_for) END;
END
$fn$;

-- What whoever is signed in is called: by People, else by the login ("Principal").
CREATE OR REPLACE FUNCTION public.mkt_own_name()
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN left(coalesce(public.mkt_staff_name(public.mkt_me_own()),
                       (SELECT nullif(btrim(u.name), '') FROM public.users u WHERE u.id = auth.uid()),
                       'Someone'), 120);
END
$fn$;

CREATE OR REPLACE FUNCTION public.mkt_actor()
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_for uuid := public.mkt_for_whom();
BEGIN
  IF v_for IS NULL THEN
    RETURN public.mkt_own_name();
  END IF;
  RETURN left(public.mkt_own_name(), 58) || ' for ' || left(coalesce(public.mkt_staff_name(v_for), 'somebody'), 57);
END
$fn$;

-- ── 2. What is written down ───────────────────────────────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_log(uuid, text, integer, text, text, text, text, jsonb)',
$q$INSERT INTO public.mkt_events (project_id, actor_user, actor_name, action, stage_idx, stage_name, from_to, reason,
                                 version, data)
  VALUES (p_project, auth.uid(),$q$,
$q$INSERT INTO public.mkt_events (for_staff, project_id, actor_user, actor_name, action, stage_idx, stage_name, from_to, reason,
                                 version, data)
  VALUES (public.mkt_for_whom(), p_project, auth.uid(),$q$);

-- Marked posted: by whom, as the trail says it.
SELECT pg_temp.swap_check('public.mkt_post_mark(uuid, integer, text, text)',
$q$'name', coalesce(public.mkt_staff_name(v_me), (SELECT u.name FROM public.users u WHERE u.id = auth.uid()), 'Somebody')$q$,
$q$'name', public.mkt_actor()$q$);

-- A sub-task is of whoever gave it, not of whoever pressed; and it goes to anybody on the team, with a login or without.
SELECT pg_temp.swap_check('public.mkt_subtask_add(uuid, text, uuid, date, text)',
$q$VALUES (v_p.id, v_s.idx, v_title, p_assignee, p_due, auth.uid(), v_code,$q$,
$q$VALUES (v_p.id, v_s.idx, v_title, p_assignee, p_due, public.mkt_me_login(), v_code,$q$);
SELECT pg_temp.swap_check('public.mkt_subtask_add(uuid, text, uuid, date, text)',
$q$WHERE r.staff_id = p_assignee AND r.user_id IS NOT NULL) THEN$q$, $q$WHERE r.staff_id = p_assignee) THEN$q$);
SELECT pg_temp.swap_check('public.mkt_subtask_change(uuid, uuid, date, date)',
$q$WHERE r.staff_id = p_staff AND r.user_id IS NOT NULL) THEN$q$, $q$WHERE r.staff_id = p_staff) THEN$q$);

-- What its day brings — a recurring task's next run, a product's month — is nobody's press for somebody: the door makes it after the step.
SELECT pg_temp.swap_check('public.mkt_top_up_due()',
$q$BEGIN
  FOR v_id IN$q$,
$q$BEGIN
  IF public.mkt_for_whom() IS NOT NULL THEN
    RETURN;
  END IF;
  FOR v_id IN$q$);

-- ── 3. Who hears ──────────────────────────────────────────────────────────────────────────────────────────────────────

-- Whoever presses for somebody is often the next in line (a manager hands in what she approves): it stands in her own bell as it would had the
-- colleague pressed — and her phone does not ring for what she has just done.
CREATE OR REPLACE FUNCTION public.mkt_tell_presser(p_staff uuid, p_ref text, p_title text, p_body text, p_type text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF p_staff IS NULL OR public.mkt_for_whom() IS NULL OR p_staff IS DISTINCT FROM public.mkt_me_own() THEN
    RETURN;
  END IF;
  INSERT INTO public.app_notifications (user_id, kind, title, body, ref_kind, ref_id, data, pushed_at)
  SELECT u.id, 'marketing', left(p_title, 200), left(coalesce(p_body, ''), 400), 'mkt_project', p_ref,
         jsonb_build_object('type', p_type, 'track', coalesce((SELECT p.track_id FROM public.mkt_projects p WHERE p.id::text = p_ref), p_ref)), now()
    FROM public.users u WHERE u.id = auth.uid() AND u.is_active;
END
$fn$;

-- Everybody else as ever. Whoever it was pressed for has a line of her own (mkt_helped) of what was done for her, and hears as ever of what comes to her
-- with it: her turn, a yes she is asked for, a stage sent back to her — but for the stage that went straight on from her own, and is begun already.
SELECT pg_temp.swap_check('public.mkt_notify(uuid, uuid, text, text, text)',
$q$BEGIN
  INSERT INTO public.app_notifications (user_id, kind,$q$,
$q$BEGIN
  PERFORM public.mkt_tell_presser(p_staff, p_project::text, p_title, p_body, p_type);
  INSERT INTO public.app_notifications (user_id, kind,$q$);
SELECT pg_temp.swap_check('public.mkt_notify(uuid, uuid, text, text, text)',
$q$JOIN public.users u ON u.id = s.user_id
$q$,
$q$JOIN public.users u ON u.id = s.user_id
     AND (s.id IS DISTINCT FROM public.mkt_for_whom()
          OR (p_type IN ('open', 'changes', 'review')
              AND EXISTS (SELECT 1 FROM public.mkt_projects y JOIN public.mkt_stages x ON x.project_id = y.id AND x.idx = y.cur WHERE y.id = p_project AND x.status <> 'accepted')))
$q$);
SELECT pg_temp.swap_check('public.mkt_subtask_tell(uuid, text, text, text)',
$q$BEGIN
  INSERT INTO public.app_notifications (user_id, kind,$q$,
$q$BEGIN
  PERFORM public.mkt_tell_presser(p_staff, p_code, p_title, p_body, 'subtask');
  INSERT INTO public.app_notifications (user_id, kind,$q$);
SELECT pg_temp.swap_check('public.mkt_subtask_tell(uuid, text, text, text)',
$q$JOIN public.users u ON u.id = s.user_id
$q$,
$q$JOIN public.users u ON u.id = s.user_id
     AND (s.id IS DISTINCT FROM public.mkt_for_whom() OR EXISTS (SELECT 1 FROM public.mkt_subtasks y WHERE y.code = p_code AND y.status <> 'approved'))
$q$);

-- What was done for somebody, in her own bell: one line a task however many steps, the last one standing for them, and no push. What is only typed
-- (`p_quiet`) says so once a round, and nothing where the round has a line already — read or not.
CREATE OR REPLACE FUNCTION public.mkt_helped(p_staff uuid, p_ref text, p_did text, p_body text, p_track text, p_round text, p_quiet boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_user  uuid := (SELECT u.id FROM public.hr_staff_costs s JOIN public.users u ON u.id = s.user_id
                    WHERE s.id = p_staff AND u.is_active AND u.id IS DISTINCT FROM auth.uid());
  v_title text := left(public.mkt_own_name() || ' ' || p_did || ' for you', 200);
  v_data  jsonb := jsonb_build_object('type', 'helped', 'track', p_track, 'round', p_round);
  v_line  public.app_notifications;
BEGIN
  IF v_user IS NULL THEN
    RETURN;
  END IF;
  SELECT * INTO v_line FROM public.app_notifications n
   WHERE n.user_id = v_user AND n.kind = 'marketing' AND n.ref_id = p_ref AND n.data ->> 'type' = 'helped'
   ORDER BY n.created_at DESC, n.id LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN
    INSERT INTO public.app_notifications (user_id, kind, title, body, ref_kind, ref_id, data, pushed_at)
    VALUES (v_user, 'marketing', v_title, left(coalesce(p_body, ''), 400), 'mkt_project', p_ref, v_data, now());
  ELSIF NOT (p_quiet AND v_line.data ->> 'round' = p_round) THEN
    UPDATE public.app_notifications SET title = v_title, body = left(coalesce(p_body, ''), 400), data = v_data, created_at = now(), read_at = NULL, pushed_at = now()
     WHERE id = v_line.id;
  END IF;
END
$fn$;

-- ── 4. The door ───────────────────────────────────────────────────────────────────────────────────────────────────────

-- May a manager say yes — or ask for changes — for whoever's it is, on a stage or a sub-task? 'all' (Loo, 27 Dec 2026: "开放") · 'others': everybody but
-- whoever handed that round in · 'none'. This one word is the whole of it: the door and the pages ask the same. It is about a yes given FOR somebody: one's
-- own is one's own.
CREATE OR REPLACE FUNCTION public.mkt_approve_for()
RETURNS text
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
BEGIN
  RETURN 'all';
END
$fn$;

CREATE OR REPLACE FUNCTION public.mkt_may_approve_for(p_project uuid, p_part uuid DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_rule text := public.mkt_approve_for();
BEGIN
  IF v_rule = 'none' OR auth.uid() IS NULL OR NOT coalesce(public.has_any_action(ARRAY['marketing.manage']), false) THEN
    RETURN false;
  END IF;
  IF p_part IS NOT NULL THEN
    RETURN v_rule = 'all' OR NOT EXISTS (
      SELECT 1 FROM public.mkt_subtasks t
        JOIN public.mkt_events e ON e.project_id = t.project_id AND e.action = 'delivered' AND e.data ->> 'subtask' = t.id::text AND e.version = 'v' || (t.delivery ->> 'v')
       WHERE t.id = p_part AND e.actor_user = auth.uid());
  END IF;
  RETURN v_rule = 'all' OR NOT EXISTS (
    SELECT 1 FROM public.mkt_projects p
      JOIN public.mkt_stages s ON s.project_id = p.id AND s.idx = p.cur
      JOIN public.mkt_events e ON e.project_id = p.id AND e.action = 'submitted' AND e.stage_idx = s.idx AND e.version = 'v' || s.ver
     WHERE p.id = p_project AND e.actor_user = auth.uid());
END
$fn$;

CREATE OR REPLACE FUNCTION public.mkt_press_for(p_for uuid, p_step text, p_args jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  -- Every step there is, with what it cannot do without and what it may be given besides: these, and nothing else.
  v_steps  constant jsonb := '{
    "accept":      [["project", "stage", "ver", "level"], []],
    "start":       [["project", "stage", "ver", "level"], []],
    "save":        [["project", "stage", "work"], []],
    "submit":      [["project", "stage", "ver", "level"], ["pick"]],
    "approve":     [["project", "stage", "ver", "level"], []],
    "changes":     [["project", "stage", "ver", "level", "reason"], []],
    "option":      [["project", "stage", "field", "option"], []],
    "post":        [["project", "stage", "field", "link"], []],
    "unpost":      [["project", "stage", "field"], []],
    "sub_add":     [["project", "stage", "title", "staff", "due"], ["field"]],
    "sub_accept":  [["subtask"], []],
    "sub_start":   [["subtask"], []],
    "sub_save":    [["subtask", "work"], []],
    "sub_send":    [["subtask"], []],
    "sub_approve": [["subtask", "v"], []],
    "sub_changes": [["subtask", "v", "reason"], []]
  }';
  v_takes  jsonb := v_steps -> p_step;
  v_name   text;
  v_p      public.mkt_projects;
  v_s      public.mkt_stages;
  v_t      public.mkt_subtasks;
  v_waits  text[];
  v_has    uuid;       -- whose it is now, where it is not theirs
  v_theirs boolean;
  v_own    boolean := p_for IS NOT DISTINCT FROM public.mkt_me_own();
  v_gave   jsonb;
  v_typed  boolean := p_step IN ('save', 'sub_save', 'option');
  v_ref    text;
  v_round  text;
  v_what   text;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.manage'], 'Working for a colleague is Marketing''s managers''.');
  IF v_takes IS NULL THEN
    RAISE EXCEPTION 'There is no such step.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p_args) IS DISTINCT FROM 'object'
     OR EXISTS (SELECT 1 FROM jsonb_object_keys(p_args) k WHERE NOT (v_takes -> 0 ? k OR v_takes -> 1 ? k))
     OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(v_takes -> 0) k WHERE coalesce(jsonb_typeof(p_args -> k), 'null') = 'null') THEN
    RAISE EXCEPTION 'That is not what this step takes.' USING ERRCODE = '22023';
  END IF;
  SELECT coalesce(public.mkt_staff_name(r.staff_id), 'They') INTO v_name FROM public.mkt_roster() r WHERE r.staff_id = p_for;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pick a person on Marketing''s team.' USING ERRCODE = '22023';
  END IF;

  -- Whose it is, the task locked: whoever passes it on waits for this press, and this press for them.
  IF p_step LIKE 'sub\_%' AND p_step <> 'sub_add' THEN
    SELECT * INTO v_t FROM public.mkt_subtasks WHERE id = (p_args ->> 'subtask')::uuid;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'That sub-task is not there.' USING ERRCODE = 'P0002';
    END IF;
    v_p := public.mkt_open_project(v_t.project_id);
    SELECT * INTO v_t FROM public.mkt_subtasks WHERE id = v_t.id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'That sub-task is not there.' USING ERRCODE = 'P0002';
    END IF;
    SELECT * INTO v_s FROM public.mkt_stages WHERE project_id = v_p.id AND idx = v_t.stage_idx;
    -- Its review is of whoever gave it.
    v_has := CASE WHEN p_step IN ('sub_approve', 'sub_changes') THEN v_s.owner_staff ELSE v_t.assignee END;
    v_theirs := v_has = p_for;
    v_ref := v_t.code;
    v_round := coalesce(v_t.delivery ->> 'v', '0');
    v_what := v_t.title;
  ELSIF p_step IN ('post', 'unpost') THEN
    -- A post is marked once its task is over: by whoever holds its day, or has the task.
    SELECT * INTO v_p FROM public.mkt_projects WHERE id = (p_args ->> 'project')::uuid FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'That task is not there.' USING ERRCODE = 'P0002';
    END IF;
    SELECT * INTO v_s FROM public.mkt_stages WHERE project_id = v_p.id AND idx = (p_args ->> 'stage')::integer;
    v_has := coalesce(v_s.owner_staff, v_p.owner_staff);
    v_theirs := coalesce(p_for = v_s.owner_staff, false) OR coalesce(p_for = v_p.owner_staff, false);
    v_what := p_args ->> 'field';
  ELSE
    v_p := public.mkt_open_project((p_args ->> 'project')::uuid);
    SELECT * INTO v_s FROM public.mkt_stages WHERE project_id = v_p.id AND idx = (p_args ->> 'stage')::integer;
    IF NOT FOUND OR (p_step <> 'option' AND v_s.idx <> v_p.cur) THEN
      RAISE EXCEPTION 'That stage was handed on. Look at it again.' USING ERRCODE = 'PT409';
    END IF;
    v_has := v_s.owner_staff;
    IF p_step IN ('approve', 'changes') THEN
      v_waits := CASE WHEN v_s.status = 'review' THEN public.mkt_stage_waits(v_s.appr, v_s.appr_idx, v_s.appr_ok) ELSE '{}'::text[] END;
      v_theirs := p_for::text = ANY (v_waits);
      IF cardinality(v_waits) > 0 THEN
        v_has := (SELECT w::uuid FROM unnest(v_waits) w WHERE w ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' LIMIT 1);
      END IF;
    ELSE
      v_theirs := v_has = p_for;
    END IF;
    v_what := v_s.name;
  END IF;
  IF NOT coalesce(v_theirs, false) THEN
    RAISE EXCEPTION '%', CASE WHEN v_has IS NULL THEN 'It is not ' || v_name || '''s now. Look at it again.'
                              ELSE 'It is ' || public.mkt_staff_name(v_has) || '''s now. Look at it again.' END USING ERRCODE = 'PT409';
  END IF;
  IF p_step IN ('approve', 'changes', 'sub_approve', 'sub_changes') AND NOT v_own AND NOT public.mkt_may_approve_for(v_p.id, v_t.id) THEN
    RAISE EXCEPTION 'This approval is %''s own.', v_name USING ERRCODE = '42501';
  END IF;
  -- A stage says which version of it was looked at (mkt_stage_step); so does a sub-task's review: one sent again since is not approved unseen.
  IF p_step IN ('sub_approve', 'sub_changes') AND p_args ->> 'v' IS DISTINCT FROM v_t.delivery ->> 'v' THEN
    RAISE EXCEPTION 'It was sent again meanwhile. Look at it again.' USING ERRCODE = 'PT409';
  END IF;
  v_ref := coalesce(v_ref, v_p.id::text);
  v_round := coalesce(v_round, v_s.idx || ':' || v_s.ver);

  -- The step itself, and nothing beside it, with the note of whom it is for. What fails here takes the note with it.
  IF NOT v_own THEN
    PERFORM set_config('mkt.press_for', p_for::text, true);
  END IF;
  CASE p_step
    WHEN 'accept', 'start', 'submit', 'approve', 'changes' THEN
      v_gave := public.mkt_stage_step(v_p.id, p_step, v_s.idx, (p_args ->> 'ver')::integer, (p_args ->> 'level')::integer, (p_args ->> 'pick')::uuid, p_args ->> 'reason');
    WHEN 'save' THEN
      v_gave := public.mkt_stage_save(v_p.id, (p_args -> 'work') || jsonb_build_object('stage', v_s.idx));
    WHEN 'option' THEN
      v_gave := to_jsonb(public.mkt_stage_option_add(v_p.id, v_s.idx, p_args ->> 'field', p_args ->> 'option'));
    WHEN 'post' THEN
      v_gave := public.mkt_post_mark(v_p.id, (p_args ->> 'stage')::integer, p_args ->> 'field', p_args ->> 'link');
    WHEN 'unpost' THEN
      v_gave := public.mkt_post_unmark(v_p.id, (p_args ->> 'stage')::integer, p_args ->> 'field');
    WHEN 'sub_add' THEN
      v_gave := public.mkt_subtask_add(v_p.id, p_args ->> 'title', (p_args ->> 'staff')::uuid, (p_args ->> 'due')::date, p_args ->> 'field');
    WHEN 'sub_accept' THEN
      v_gave := public.mkt_subtask_take(v_t.id, false);
    WHEN 'sub_start' THEN
      v_gave := public.mkt_subtask_take(v_t.id, true);
    WHEN 'sub_save' THEN
      v_gave := public.mkt_subtask_save(v_t.id, p_args -> 'work');
    WHEN 'sub_send' THEN
      v_gave := public.mkt_subtask_deliver(v_t.id);
    WHEN 'sub_approve' THEN
      v_gave := public.mkt_subtask_review(v_t.id, true, NULL);
    WHEN 'sub_changes' THEN
      v_gave := public.mkt_subtask_review(v_t.id, false, p_args ->> 'reason');
  END CASE;
  -- What one types oneself leaves no line of its own. Typed for somebody it does, once a round: the words are not hers.
  IF NOT v_own AND p_step IN ('save', 'sub_save') AND NOT EXISTS (
       SELECT 1 FROM public.mkt_events e
        WHERE e.project_id = v_p.id AND e.action = 'filled in' AND e.actor_user = auth.uid() AND e.for_staff = p_for
          AND e.stage_idx = v_s.idx AND e.data ->> 'round' = v_round AND e.data ->> 'subtask' IS NOT DISTINCT FROM v_t.id::text) THEN
    PERFORM public.mkt_log(v_p.id, 'filled in', v_s.idx, v_s.name,
              p_data => jsonb_build_object('round', v_round)
                        || CASE WHEN v_t.id IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('subtask', v_t.id, 'code', v_t.code, 'title', v_t.title) END);
  END IF;
  PERFORM set_config('mkt.press_for', '', true);

  IF NOT v_own THEN
    PERFORM public.mkt_helped(p_for, v_ref,
              CASE p_step
                WHEN 'accept' THEN 'accepted ' || v_what WHEN 'sub_accept' THEN 'accepted ' || v_what
                WHEN 'start' THEN 'started ' || v_what WHEN 'sub_start' THEN 'started ' || v_what
                WHEN 'submit' THEN 'handed in ' || v_what WHEN 'sub_send' THEN 'handed in ' || v_what
                WHEN 'approve' THEN 'approved ' || v_what WHEN 'sub_approve' THEN 'approved ' || v_what
                WHEN 'changes' THEN 'asked for changes on ' || v_what WHEN 'sub_changes' THEN 'asked for changes on ' || v_what
                WHEN 'post' THEN 'marked ' || v_what || ' posted' WHEN 'unpost' THEN 'took back ' || v_what || '''s posted mark'
                WHEN 'sub_add' THEN 'gave out ' || (p_args ->> 'title')
                ELSE 'filled in ' || v_what END,
              coalesce(v_t.code, v_p.track_id) || ' · ' || v_p.title, coalesce(v_t.code, v_p.track_id), v_round, v_typed);
  END IF;
  IF p_step IN ('accept', 'start', 'submit', 'approve', 'changes') THEN
    PERFORM public.mkt_top_up_due();
  END IF;
  RETURN jsonb_build_object('id', v_p.id, 'track', v_p.track_id, 'gave', v_gave);
END
$fn$;
COMMENT ON FUNCTION public.mkt_press_for(uuid, text, jsonb) IS
  'A manager presses a step for a colleague on Marketing''s team: the one way there is (2026-12-27). p_step: accept, start, save, submit, approve, changes, option, post, unpost, sub_add, sub_accept, sub_start, sub_save, sub_send, sub_approve, sub_changes.';

-- ── 5. Two people in one form ─────────────────────────────────────────────────────────────────────────────────────────

-- One answer as it would be kept, for holding against another: both sides tidied by the same hand. A space at its end is no other answer, and an
-- empty one is none.
CREATE OR REPLACE FUNCTION public.mkt_work_plain(p_spec jsonb, p_extra jsonb, p_label text, p_answer jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_kept jsonb := public.mkt_work_keep(p_spec, p_extra, '{}'::jsonb, jsonb_build_object('vals', jsonb_build_object(p_label, p_answer)), 'stage', NULL, NULL, NULL) -> 'vals' -> p_label;
BEGIN
  RETURN CASE WHEN jsonb_typeof(v_kept) = 'string' THEN to_jsonb(nullif(btrim(v_kept #>> '{}'), '')) ELSE v_kept END;
END
$fn$;

-- Two lists put together one by one: what a window sends, without what somebody took off since it looked, and with what somebody put on. A link
-- is itself by its address, a file by its path and the field it answers.
CREATE OR REPLACE FUNCTION public.mkt_list_meet(p_now jsonb, p_was jsonb, p_sent jsonb)
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
BEGIN
  RETURN (
    WITH x AS (
      SELECT 'now' AS side, v, o FROM jsonb_array_elements(CASE WHEN jsonb_typeof(p_now) = 'array' THEN p_now ELSE '[]'::jsonb END) WITH ORDINALITY AS a(v, o)
      UNION ALL SELECT 'was', v, o FROM jsonb_array_elements(p_was) WITH ORDINALITY AS a(v, o)
      UNION ALL SELECT 'sent', v, o FROM jsonb_array_elements(p_sent) WITH ORDINALITY AS a(v, o)
    ), k AS (
      SELECT x.side, x.v, x.o, coalesce(x.v ->> 'path', x.v ->> 'url', '') || chr(10) || coalesce(x.v ->> 'field', '') AS key FROM x
    )
    SELECT coalesce(jsonb_agg(z.v ORDER BY z.part, z.o), '[]'::jsonb)
      FROM (SELECT 1 AS part, s.o, s.v FROM k s
             WHERE s.side = 'sent' AND (NOT EXISTS (SELECT 1 FROM k w WHERE w.side = 'was' AND w.key = s.key) OR EXISTS (SELECT 1 FROM k n WHERE n.side = 'now' AND n.key = s.key))
            UNION ALL
            SELECT 2, n.o, n.v FROM k n
             WHERE n.side = 'now' AND NOT EXISTS (SELECT 1 FROM k w WHERE w.side IN ('was', 'sent') AND w.key = n.key)) z);
END
$fn$;

-- What a save changes of what stands there now. `was` — { vals: { a field: [everything this window knows to have stood in it, what the page was
-- read with first] }, notes: [ … ], links: [ … ], files: [ … ] } — and without it the save as it is sent.
CREATE OR REPLACE FUNCTION public.mkt_work_meet(p_spec jsonb, p_extra jsonb, p_now jsonb, p_work jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_was   jsonb := p_work -> 'was';
  v_work  jsonb := p_work - 'was';
  v_now   jsonb := CASE WHEN jsonb_typeof(p_now -> 'vals') = 'object' THEN p_now -> 'vals' ELSE '{}'::jsonb END;
  v_notes text := btrim(coalesce(p_now ->> 'notes', ''));
  v_clash jsonb := '{}'::jsonb;
  v_k     text;
  v_new   jsonb;
  v_there jsonb;
  v_known boolean;
  v_same  boolean;
BEGIN
  IF jsonb_typeof(v_was) IS DISTINCT FROM 'object' THEN
    RETURN v_work;
  END IF;
  IF jsonb_typeof(v_was -> 'vals') = 'object' AND jsonb_typeof(v_work -> 'vals') = 'object' THEN
    FOR v_k IN SELECT k FROM jsonb_object_keys(v_work -> 'vals') k WHERE jsonb_typeof(v_was -> 'vals' -> k) = 'array' LOOP
      v_new := public.mkt_work_plain(p_spec, p_extra, v_k, v_work -> 'vals' -> v_k);
      v_there := public.mkt_work_plain(p_spec, p_extra, v_k, v_now -> v_k);
      CONTINUE WHEN v_there IS NOT DISTINCT FROM v_new;
      -- Somebody else's words stand there. Put back to what it was before it was touched, this one changes nothing: theirs stay.
      SELECT coalesce(bool_or(a.v IS NOT DISTINCT FROM v_there), false), coalesce(bool_or(a.o = 1 AND a.v IS NOT DISTINCT FROM v_new), false) INTO v_known, v_same
        FROM (SELECT public.mkt_work_plain(p_spec, p_extra, v_k, x.v) AS v, x.o FROM jsonb_array_elements(v_was -> 'vals' -> v_k) WITH ORDINALITY AS x(v, o)) a;
      CONTINUE WHEN v_known;
      IF v_same THEN
        v_work := v_work #- ARRAY['vals', v_k];
      ELSE
        v_clash := v_clash || jsonb_build_object(v_k, v_now -> v_k);
      END IF;
    END LOOP;
  END IF;
  IF jsonb_typeof(v_was -> 'notes') = 'array' AND v_work ? 'notes' AND v_notes <> btrim(coalesce(v_work ->> 'notes', ''))
     AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements_text(v_was -> 'notes') x WHERE btrim(coalesce(x, '')) = v_notes) THEN
    IF jsonb_array_length(v_was -> 'notes') > 0 AND btrim(coalesce(v_was -> 'notes' ->> 0, '')) = btrim(coalesce(v_work ->> 'notes', '')) THEN
      v_work := v_work - 'notes';
    ELSE
      v_clash := v_clash || jsonb_build_object('', v_notes);
    END IF;
  END IF;
  IF v_clash <> '{}'::jsonb THEN
    RAISE EXCEPTION '%: changed meanwhile.', coalesce((SELECT string_agg(coalesce(nullif(k, ''), 'Notes'), ', ') FROM jsonb_object_keys(v_clash) k), 'It')
      USING ERRCODE = 'PT409', DETAIL = v_clash::text;
  END IF;
  IF jsonb_typeof(v_was -> 'links') = 'array' AND jsonb_typeof(v_work -> 'links') = 'array' THEN
    v_work := jsonb_set(v_work, '{links}', public.mkt_list_meet(p_now -> 'links', v_was -> 'links', v_work -> 'links'));
  END IF;
  IF jsonb_typeof(v_was -> 'files') = 'array' AND jsonb_typeof(v_work -> 'files') = 'array' THEN
    v_work := jsonb_set(v_work, '{files}', public.mkt_list_meet(p_now -> 'files', v_was -> 'files', v_work -> 'files'));
  END IF;
  RETURN v_work;
END
$fn$;

-- What was typed and taken back, where somebody else's words stand by now: said, with those words, so that the page shows what is kept.
CREATE OR REPLACE FUNCTION public.mkt_work_theirs(p_sent jsonb, p_met jsonb, p_kept jsonb)
RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE
SET search_path = public
AS $fn$
DECLARE
  v_theirs jsonb := '{}'::jsonb;
BEGIN
  IF jsonb_typeof(p_sent -> 'vals') = 'object' THEN
    SELECT coalesce(jsonb_object_agg(k, p_kept -> 'vals' -> k), '{}'::jsonb) INTO v_theirs FROM jsonb_object_keys(p_sent -> 'vals') k WHERE NOT coalesce(p_met -> 'vals' ? k, false);
  END IF;
  IF p_sent ? 'notes' AND NOT p_met ? 'notes' THEN
    v_theirs := v_theirs || jsonb_build_object('', coalesce(p_kept ->> 'notes', ''));
  END IF;
  RETURN CASE WHEN v_theirs = '{}'::jsonb THEN '{}'::jsonb ELSE jsonb_build_object('theirs', v_theirs) END;
END
$fn$;

SELECT pg_temp.swap_check('public.mkt_stage_save(uuid, jsonb)', $q$v_work jsonb;$q$, $q$v_work jsonb;
  v_met  jsonb;$q$);
SELECT pg_temp.swap_check('public.mkt_stage_save(uuid, jsonb)',
$q$v_work := public.mkt_work_keep(v_s.spec, v_p.extra_cols, v_s.work, p_work, 'stage',$q$,
$q$v_met := public.mkt_work_meet(v_s.spec, v_p.extra_cols, v_s.work, p_work);
  v_work := public.mkt_work_keep(v_s.spec, v_p.extra_cols, v_s.work, v_met, 'stage',$q$);
SELECT pg_temp.swap_check('public.mkt_stage_save(uuid, jsonb)',
$q$'missing', to_jsonb(public.mkt_stage_missing(v_s.spec, v_work)));$q$, $q$'missing', to_jsonb(public.mkt_stage_missing(v_s.spec, v_work))) || public.mkt_work_theirs(p_work, v_met, v_work);$q$);
SELECT pg_temp.swap_check('public.mkt_subtask_save(uuid, jsonb)', $q$v_work jsonb;$q$, $q$v_work jsonb;
  v_met  jsonb;$q$);
SELECT pg_temp.swap_check('public.mkt_subtask_save(uuid, jsonb)',
$q$v_work := public.mkt_work_keep(v_spec, NULL, v_t.work, p_work, 'subtask',$q$,
$q$v_met := public.mkt_work_meet(v_spec, NULL, v_t.work, p_work);
  v_work := public.mkt_work_keep(v_spec, NULL, v_t.work, v_met, 'subtask',$q$);
SELECT pg_temp.swap_check('public.mkt_subtask_save(uuid, jsonb)',
$q$'missing', to_jsonb(public.mkt_stage_missing(v_spec, v_work)));$q$, $q$'missing', to_jsonb(public.mkt_stage_missing(v_spec, v_work))) || public.mkt_work_theirs(p_work, v_met, v_work);$q$);

-- ── 6. What the pages are told, and the figures ───────────────────────────────────────────────────────────────────────

-- A manager's page: whether an approval may be pressed for whoever has it. Nobody else is asked, and nothing else is read.
SELECT pg_temp.swap_check('public.mkt_project(text)',
$q$WHERE p.id = (v -> 'project' ->> 'id')::uuid), '[]'::jsonb));$q$,
$q$WHERE p.id = (v -> 'project' ->> 'id')::uuid), '[]'::jsonb))
    || CASE WHEN v -> 'manages' = 'true'::jsonb THEN jsonb_build_object('approveFor', public.mkt_may_approve_for((v -> 'project' ->> 'id')::uuid)) ELSE '{}'::jsonb END;$q$);

SELECT pg_temp.swap_check('public.mkt_space_work(uuid, date)',
$q$RETURN jsonb_build_object(
    'staff', v_who,$q$,
$q$RETURN CASE WHEN v_manage THEN jsonb_build_object('approveFor', public.mkt_approve_for() <> 'none') ELSE '{}'::jsonb END || jsonb_build_object(
    'staff', v_who,$q$);
-- A part in it is of whoever it was pressed for.
SELECT pg_temp.swap_check('public.mkt_space_work(uuid, date)',
$q$WHERE e.actor_user = v_login AND p.deleted_at IS NULL$q$,
$q$WHERE (e.for_staff = v_who OR (e.actor_user = v_login AND e.for_staff IS NULL)) AND p.deleted_at IS NULL$q$);

-- Who answered, and how fast: whoever's yes it was. By their record where they have no login.
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$'stage' AS kind, e.actor_user, e.actor_name, e.at,$q$,
$q$'stage' AS kind, coalesce(e.for_staff, e.actor_user) AS actor_user, coalesce(public.mkt_staff_name(e.for_staff), e.actor_name) AS actor_name, e.at,$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$e.stage_idx, 'part', e.actor_user, e.actor_name, e.at,$q$,
$q$e.stage_idx, 'part', coalesce(e.for_staff, e.actor_user), coalesce(public.mkt_staff_name(e.for_staff), e.actor_name), e.at,$q$);
SELECT pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
$q$FROM said s LEFT JOIN team t ON t.user_id = s.actor_user$q$,
$q$FROM said s LEFT JOIN team t ON s.actor_user IN (t.user_id, t.staff_id)$q$);
-- …and of those who have left (20261227200200), where that is in already.
DO $do$
BEGIN
  IF (SELECT prosrc FROM pg_proc WHERE oid = 'public.mkt_tracking(date, date, text, jsonb)'::regprocedure) LIKE '%FROM said a WHERE a.actor_user = t.user_id%' THEN
    PERFORM pg_temp.swap_check('public.mkt_tracking(date, date, text, jsonb)',
      'FROM said a WHERE a.actor_user = t.user_id', 'FROM said a WHERE a.actor_user IN (t.user_id, t.staff_id)');
  END IF;
END
$do$;

-- ── 7. Who may call what ──────────────────────────────────────────────────────────────────────────────────────────────

REVOKE ALL ON FUNCTION public.mkt_press_for(uuid, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_press_for(uuid, text, jsonb) TO authenticated;
DO $do$
DECLARE
  v_fn text;
BEGIN
  -- The parts of it are the functions' own.
  FOREACH v_fn IN ARRAY ARRAY['mkt_for_whom()', 'mkt_me_own()', 'mkt_me_staff()', 'mkt_me_login()', 'mkt_own_name()', 'mkt_actor()',
      'mkt_tell_presser(uuid, text, text, text, text)', 'mkt_helped(uuid, text, text, text, text, text, boolean)', 'mkt_approve_for()', 'mkt_may_approve_for(uuid, uuid)',
      'mkt_work_plain(jsonb, jsonb, text, jsonb)', 'mkt_list_meet(jsonb, jsonb, jsonb)', 'mkt_work_meet(jsonb, jsonb, jsonb, jsonb)', 'mkt_work_theirs(jsonb, jsonb, jsonb)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', v_fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO service_role', v_fn);
  END LOOP;
END
$do$;

NOTIFY pgrst, 'reload schema';

COMMIT;
