-- 20261227210500_marketing_buddies_bring_tags.sql
-- 2026-12-27 — Marketing View v3: whoever names a colleague, their own buddy says so (the user's 14); a manager may delete a
-- comment (his 4); what only the old My Space kept is gone.
--
--   1. WHOSE BUDDY COMES. He: "所有 tag 到谁的话，tag 的人跟被 tag 的人，他们的宠物都要能够跳出来讲 … 或者在他的 notification 那边会累积
--      下来". What a buddy brings is what stands unread in one's bell, so read on one computer it is read on all of them:
--        a line of the bell says whose hands it came from (data.by, their People record, and data.who, their name): a comment,
--        one's name in the team's chat, one's turn, an approval, changes, a sub-task, a nudge — never what the clock says. A manager
--        pressed for a colleague (mig 20261228001000, before this one): it is that colleague's — unless it comes to themselves
--        mkt_buddy_calls()        the caller's own: the thirty newest unread of the last fourteen days, each with whose it is and that
--                                 person's own buddy. A comment while its conversation is open and its page is there; work while it
--                                 waits — a turn not accepted, an approval not given —, and of one piece of work the newest line
--                                 alone, with the ids of the older ones it stands for
--        mkt_waits_for(staff, ref)  what of a task or a sub-task waits for somebody now (nobody's to call)
--      The first person of a new task is told it is their turn (type `open`), as every later one is: of a recurring one the run that
--      opens today. One that begins later waits for nobody yet.
--   2. A NAME IN THE TEAM'S CHAT. mkt_chat_send takes `p_more {names: [People records]}`, keeps them with the message (mkt_chat.data)
--      and puts one line in the bell of each, never the writer's: ref mkt_project / `chat`, data {type chat, say <message>, by, who}.
--      Reading the chat, or writing in it, reads them. `once`: the message's own id from the page, unique among its writer's — sent again
--      because its answer was lost on the way, it is the one that is there, and nobody is told twice.
--        mkt_chat_ping()          whoever has the chat open is told that somebody wrote, on their own channel (`bell:<login>`, mig
--                                 20261014223000): the event `chat` and whose chat it is, never a word of it — whoever wrote too, for
--                                 their other windows. Until now every open Home asked six times a minute; what is new in the bell is
--                                 told there already.
--   3. A MANAGER DELETES A COMMENT (Marketing · Manage), as its writer does; it is put back by whoever deleted it. What was deleted
--      whole says by whom: mkt_thread_says.deleted_by, deleted_name; mkt_talk_whole gives `cut` and whether the caller is one.
--   4. THE OLD MY SPACE. He: "旧的 MySpace 的 cover status 和照片那边，资料全部都可以删除掉，因为没有用到了". Ten columns of mkt_spaces that no page
--      reads on either floor, and the three functions that wrote and showed them. On production (27 Dec, 16:20) three rows: no
--      status, no notes, no photo, no cover photo, no animal of one's own. KEPT: room, buddy, fed (the Home and the buddies), and
--      avatar_path — one colleague's picture is there and he has not said a word about it.
--
-- Every function that was there starts from PRODUCTION's body (read 2026-12-27, md5(prosrc)):
--   a statement or two swapped (pg_temp.swap_check — production's own, whitespace-blind, exactly once):
--     mkt_notify             481c94a509904e8fbcb197ecb0a270ac
--     mkt_subtask_tell       3d04e791c23145e9cd3ee1c7294857ee
--     mkt_subtask_nudge      6ed5faad71fb3edd2b62bd5ad015f45d
--     mkt_task_create        3b52bdb0dcc6e462e6d0a38b1af3d250
--     mkt_chat_read          54ad10ac9cb9533197a430c21736e50d
--     mkt_talk_tell          fdb859b6565beb5401f702adef86644d
--     mkt_talk_whole         afedec71630387ae2776705cbcb06a2f
--     mkt_talk_cut           c87a3240cc4eaf453e75156d9f3f5d77
--     mkt_talk_counts        8ca4ff64360257db89be9862cf8dc0f2   (its unread ones were the buddies': they read the bell now)
--     mkt_lib_unfiled        aeece775ba298c312eab72beedc22959
--   written again, from the copy production runs:
--     mkt_chat_send          1862abbbfbab4fb794ed0fed02ee7b9b   (one parameter more; a call without it still answers)
--     mkt_space              12f556eee9c41a843b09eec4d5771373   (what is left; only the app that still runs while this lands asks it)
--   dropped, nothing calls them: mkt_space_save, mkt_space_of (the board and its visit), mkt_pet_care (the pet the buddies replaced).
-- Safe to run twice. PGlite: tests/member-sql/validate-marketing-tags.mjs.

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

-- ── 1. Whose buddy comes ────────────────────────────────────────────────────────────────────────────────────────────

-- Work that came from somebody's hands says whose; what is overdue, due or done says nobody's.
SELECT pg_temp.swap_check('public.mkt_notify(uuid,uuid,text,text,text)',
  $old$'track', (SELECT p.track_id FROM public.mkt_projects p WHERE p.id = p_project))$old$,
  $new$'track', (SELECT p.track_id FROM public.mkt_projects p WHERE p.id = p_project))
         -- Whose hands it came from: their buddy brings it (mkt_buddy_calls). Pressed for the very colleague it comes to, whoever pressed.
         || CASE WHEN p_type IN ('open', 'review', 'changes', 'nudge') AND auth.uid() IS NOT NULL
                 THEN jsonb_build_object('by', CASE WHEN public.mkt_me_staff() = p_staff THEN public.mkt_me_own() ELSE public.mkt_me_staff() END, 'who', public.mkt_actor())
                 ELSE '{}'::jsonb END$new$);
SELECT pg_temp.swap_check('public.mkt_subtask_tell(uuid,text,text,text)',
  $old$jsonb_build_object('type', 'subtask', 'track', p_code)$old$,
  $new$jsonb_build_object('type', 'subtask', 'track', p_code, 'by', CASE WHEN public.mkt_me_staff() = p_staff THEN public.mkt_me_own() ELSE public.mkt_me_staff() END,
         'who', public.mkt_actor())$new$);
SELECT pg_temp.swap_check('public.mkt_subtask_nudge(uuid)',
  $old$jsonb_build_object('type', 'nudge', 'track', v_t.code)$old$,
  $new$jsonb_build_object('type', 'nudge', 'track', v_t.code, 'by', v_me, 'who', public.mkt_actor())$new$);
-- A new task's first person: it is their turn — on the task, or on the run of it that opens today; the series itself waits for nobody.
SELECT pg_temp.swap_check('public.mkt_task_create(uuid,text,text,text,text,jsonb,jsonb,uuid,jsonb,jsonb)',
  $old$PERFORM public.mkt_notify(o.who, v_id,$old$,
  $new$PERFORM public.mkt_notify(o.who, CASE WHEN o.n = 1 AND public.mkt_waits_for(o.who, v_open::text) = 'todo' THEN v_open ELSE v_id END,$new$);
SELECT pg_temp.swap_check('public.mkt_task_create(uuid,text,text,text,text,jsonb,jsonb,uuid,jsonb,jsonb)',
  $old$' · starts once the PIC approves the minutes' ELSE '' END, 'task')$old$,
  $new$' · starts once the PIC approves the minutes' ELSE '' END,
            CASE WHEN o.n = 1 AND public.mkt_waits_for(o.who, v_open::text) = 'todo' THEN 'open' ELSE 'task' END)$new$);

-- What of a task (its database id) or a sub-task (its own ID) waits for somebody now: where it stands, NULL when nothing does.
CREATE OR REPLACE FUNCTION public.mkt_waits_for(p_staff uuid, p_ref text)
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
BEGIN
  IF p_ref ~ '-S[0-9]+$' THEN
    RETURN (SELECT t.status
              FROM public.mkt_subtasks t
              JOIN public.mkt_projects p ON p.id = t.project_id AND p.status = 'active' AND p.deleted_at IS NULL
              JOIN public.mkt_stages s ON s.project_id = t.project_id AND s.idx = t.stage_idx AND s.idx = p.cur AND s.status IN ('todo', 'accepted', 'changes')
             WHERE t.code = p_ref AND coalesce(p.starts_on, v_today) <= v_today
               AND CASE WHEN t.status = 'ready' THEN s.owner_staff = p_staff ELSE t.assignee = p_staff AND t.status <> 'approved' END);
  END IF;
  IF p_ref ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN (SELECT s.status
              FROM public.mkt_projects p
              JOIN public.mkt_stages s ON s.project_id = p.id AND s.idx = p.cur
             WHERE p.id = p_ref::uuid AND p.status = 'active' AND p.deleted_at IS NULL AND coalesce(p.starts_on, v_today) <= v_today
               AND CASE WHEN s.status = 'review' THEN p_staff::text = ANY (public.mkt_stage_waits(s.appr, s.appr_idx, s.appr_ok))
                        ELSE s.owner_staff = p_staff AND s.status IN ('todo', 'accepted', 'changes') END);
  END IF;
  RETURN NULL;
END
$fn$;

-- What colleagues' buddies come over with: the caller's unread lines that somebody stands behind, the newest first — as the bell
-- has them (mkt_notices), with the first name and the buddies of whose they are; a login nobody's record names (the shared one)
-- has a name and no buddy. Of one piece of work the newest alone, `ids` naming all it stands for. Marketing · View.
CREATE OR REPLACE FUNCTION public.mkt_buddy_calls()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_me uuid := public.mkt_me_staff();
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object('id', c.id, 'ids', to_jsonb(c.ids), 'title', c.title, 'body', c.body, 'ref', c.ref_id, 'refKind', c.ref_kind, 'at', c.created_at,
                                        'read', false, 'data', c.data, 'first', coalesce(public.mkt_staff_first(c.by), c.data ->> 'who'),
                                        'buddy', CASE WHEN c.by IS NOT NULL THEN public.mkt_buddies_shown(sp.buddy) END)
                     ORDER BY c.created_at DESC, c.id)
      FROM (SELECT w.*
              FROM (SELECT n.id, n.title, n.body, n.ref_id, n.ref_kind, n.created_at, n.data, (n.data ->> 'by')::uuid AS by,
                           row_number() OVER about AS nth, array_agg(n.id) OVER about AS ids
                      FROM public.app_notifications n
                     WHERE n.user_id = auth.uid() AND n.kind = 'marketing' AND n.read_at IS NULL AND n.created_at > now() - interval '14 days'
                       AND n.data ->> 'who' IS NOT NULL
                       AND CASE n.data ->> 'type'
                             WHEN 'comment' THEN EXISTS (SELECT 1 FROM public.mkt_threads t WHERE t.id = (n.data ->> 'thread')::uuid AND t.done_at IS NULL
                                                                                              AND public.mkt_talk_page(t.doc_id, t.sub_id) IS NOT NULL)
                             WHEN 'chat' THEN true
                             WHEN 'open' THEN public.mkt_waits_for(v_me, n.ref_id) = 'todo'
                             WHEN 'changes' THEN public.mkt_waits_for(v_me, n.ref_id) = 'changes'
                             WHEN 'review' THEN public.mkt_waits_for(v_me, n.ref_id) = 'review'
                             WHEN 'subtask' THEN public.mkt_waits_for(v_me, n.ref_id) IN ('todo', 'revising', 'ready')
                             WHEN 'nudge' THEN public.mkt_waits_for(v_me, n.ref_id) IS NOT NULL
                             ELSE false END
                    WINDOW about AS (PARTITION BY CASE WHEN n.data ->> 'type' IN ('comment', 'chat') THEN n.id::text ELSE n.ref_id END
                                     ORDER BY n.created_at DESC, n.id ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING)) w
             WHERE w.nth = 1
             ORDER BY w.created_at DESC, w.id LIMIT 30) c
      LEFT JOIN public.hr_staff_costs h ON h.id = c.by
      LEFT JOIN public.mkt_spaces sp ON sp.user_id = h.user_id), '[]'::jsonb);
END
$fn$;
COMMENT ON FUNCTION public.mkt_buddy_calls() IS 'What a colleague wrote to the caller or handed to them and nobody has read yet, with whose buddy brings it (2026-12-27).';

-- ── 2. A name in the team's chat ────────────────────────────────────────────────────────────────────────────────────

DO $do$
BEGIN
  IF to_regprocedure('public.mkt_chat_send(text,text,uuid)') IS NOT NULL THEN
    IF (SELECT md5(prosrc) FROM pg_proc WHERE oid = 'public.mkt_chat_send(text,text,uuid)'::regprocedure) <> '1862abbbfbab4fb794ed0fed02ee7b9b' THEN
      RAISE EXCEPTION 'mkt_chat_send changed on production since this migration was written';
    END IF;
    DROP FUNCTION public.mkt_chat_send(text, text, uuid);
  END IF;
END
$do$;
CREATE UNIQUE INDEX IF NOT EXISTS mkt_chat_once ON public.mkt_chat (sender, (data ->> 'once')) WHERE data ? 'once';
CREATE OR REPLACE FUNCTION public.mkt_chat_send(p_with text, p_body text, p_project uuid DEFAULT NULL, p_more jsonb DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_me    uuid;
  v_key   text;
  v_body  text;
  v_names uuid[] := '{}';
  v_once  text := CASE WHEN p_more ->> 'once' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN p_more ->> 'once' END;
  v_new   boolean;
  v_id    bigint;
  v_out   jsonb;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Chatting is not open to your account.');
  v_me := public.mkt_chat_me();
  IF v_me IS NULL THEN
    RAISE EXCEPTION 'Only Marketing''s team chats here.' USING ERRCODE = '42501';
  END IF;
  v_key := public.mkt_chat_key(v_me, p_with);
  IF v_key IS NULL OR (v_key <> 'lobby' AND NOT EXISTS (
       SELECT 1 FROM public.mkt_roster() r WHERE r.staff_id::text = p_with AND r.user_id IS NOT NULL)) THEN
    RAISE EXCEPTION 'A message goes to the lobby or to somebody on Marketing''s roster.' USING ERRCODE = '22023';
  END IF;
  v_body := nullif(btrim(regexp_replace(coalesce(p_body, ''), '\s+', ' ', 'g')), '');
  IF v_body IS NULL AND p_project IS NULL THEN
    RAISE EXCEPTION 'Write something, or attach a task.' USING ERRCODE = '22023';
  END IF;
  IF length(v_body) > 1000 THEN
    RAISE EXCEPTION 'A message is at most 1,000 characters.' USING ERRCODE = '22023';
  END IF;
  IF p_project IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.mkt_projects p WHERE p.id = p_project) THEN
    RAISE EXCEPTION 'That task is not there.' USING ERRCODE = 'P0002';
  END IF;
  -- Those it names with @: Marketing's people, in the team's chat alone — in a chat of two nobody else reads along.
  IF v_key = 'lobby' AND jsonb_typeof(p_more -> 'names') = 'array' THEN
    v_names := ARRAY(SELECT r.staff_id FROM public.mkt_roster() r
                      WHERE r.staff_id <> v_me AND r.staff_id::text IN (SELECT jsonb_array_elements_text(p_more -> 'names')) ORDER BY r.first_name, r.staff_id);
  END IF;
  -- There already: its answer was lost on the way. Two presses at once: the second waits for the first, and finds it.
  IF v_once IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('mkt_chat:' || v_once));
    SELECT c.id INTO v_id FROM public.mkt_chat c WHERE c.sender = v_me AND c.data ->> 'once' = v_once AND c.data ? 'once';
  END IF;
  v_new := v_id IS NULL;
  IF v_new THEN
    INSERT INTO public.mkt_chat (thread, sender, body, project, data)
    VALUES (v_key, v_me, v_body, p_project,
            nullif(jsonb_strip_nulls(jsonb_build_object('names', CASE WHEN v_names <> '{}' THEN to_jsonb(v_names) END, 'once', v_once)), '{}'::jsonb))
    RETURNING id INTO v_id;
  END IF;
  INSERT INTO public.mkt_chat_reads (staff, thread, last) VALUES (v_me, v_key, v_id)
  ON CONFLICT (staff, thread) DO UPDATE SET last = greatest(public.mkt_chat_reads.last, excluded.last);
  IF v_new AND v_key = 'lobby' THEN
    -- Whoever speaks has read what stands there, and the bell with it.
    UPDATE public.app_notifications n SET read_at = now()
     WHERE n.user_id = auth.uid() AND n.kind = 'marketing' AND n.read_at IS NULL AND n.data ->> 'type' = 'chat';
    INSERT INTO public.app_notifications (user_id, kind, title, body, ref_kind, ref_id, data)
    SELECT u.id, 'marketing', left(public.mkt_actor() || ' named you in the team chat', 200), left(v_body, 400), 'mkt_project', 'chat',
           jsonb_build_object('type', 'chat', 'say', v_id, 'by', v_me, 'who', public.mkt_actor())
      FROM public.mkt_roster() r JOIN public.users u ON u.id = r.user_id AND u.is_active
     WHERE r.staff_id = ANY (v_names) AND u.id IS DISTINCT FROM auth.uid();
  END IF;
  SELECT jsonb_build_object('id', c.id, 'from', c.sender,
           'first', coalesce(nullif(btrim(s.first_name), ''), split_part(btrim(s.employee_name), ' ', 1)), 'body', c.body,
           'project', CASE WHEN p.id IS NULL THEN NULL ELSE jsonb_build_object('id', p.id, 'track', p.track_id, 'title', p.title) END,
           'data', c.data, 'at', c.at)
    INTO v_out
    FROM public.mkt_chat c
    LEFT JOIN public.hr_staff_costs s ON s.id = c.sender
    LEFT JOIN public.mkt_projects p ON p.id = c.project
   WHERE c.id = v_id;
  RETURN v_out;
END
$fn$;

SELECT pg_temp.swap_check('public.mkt_chat_read(text,bigint)',
  $old$ON CONFLICT (staff, thread) DO UPDATE SET last = greatest(public.mkt_chat_reads.last, excluded.last);$old$,
  $new$ON CONFLICT (staff, thread) DO UPDATE SET last = greatest(public.mkt_chat_reads.last, excluded.last);
  -- One's name in it was read with it: its line in the bell too.
  IF v_key = 'lobby' THEN
    UPDATE public.app_notifications n SET read_at = now()
     WHERE n.user_id = auth.uid() AND n.kind = 'marketing' AND n.read_at IS NULL
       AND CASE WHEN n.data ->> 'type' = 'chat' THEN (n.data ->> 'say')::bigint <= p_last ELSE false END;
  END IF;$new$);

-- Marketing's people are told that somebody wrote: the page that has that chat open reads it then, and asks no more by the clock. Whoever
-- wrote is told too — they may have it open in another window —, of a direct message by the other one's name, as their page has it. A
-- database without Realtime only warns, and a message never waits for it.
CREATE OR REPLACE FUNCTION public.mkt_chat_ping()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT DISTINCT t.user_id,
           CASE WHEN f.thread = 'lobby' THEN 'lobby'
                WHEN t.staff_id::text = split_part(f.thread, ':', 2) THEN split_part(f.thread, ':', 3)
                ELSE split_part(f.thread, ':', 2) END AS whose
      FROM fresh f
      JOIN public.mkt_roster() t ON t.user_id IS NOT NULL
                                AND (f.thread = 'lobby' OR t.staff_id::text IN (split_part(f.thread, ':', 2), split_part(f.thread, ':', 3)))
  LOOP
    BEGIN
      PERFORM realtime.send(jsonb_build_object('at', now(), 'with', r.whose), 'chat', 'bell:' || r.user_id::text, true);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'mkt_chat_ping: %', SQLERRM;
    END;
  END LOOP;
  RETURN NULL;
END
$fn$;
REVOKE ALL ON FUNCTION public.mkt_chat_ping() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS mkt_chat_ping ON public.mkt_chat;
CREATE TRIGGER mkt_chat_ping AFTER INSERT ON public.mkt_chat
  REFERENCING NEW TABLE AS fresh FOR EACH STATEMENT EXECUTE FUNCTION public.mkt_chat_ping();

-- ── 3. A comment, deleted by its writer or by a manager ─────────────────────────────────────────────────────────────

ALTER TABLE public.mkt_thread_says ADD COLUMN IF NOT EXISTS deleted_by uuid REFERENCES public.users(id);
ALTER TABLE public.mkt_thread_says ADD COLUMN IF NOT EXISTS deleted_name text;
COMMENT ON COLUMN public.mkt_thread_says.deleted_by IS 'Whoever deleted it — its writer, or a manager; they alone put it back.';
SELECT public.audit_register('mkt_thread_says', 'Marketing comments written', 'Marketing', '{}', 'none',
  p_reason => 'What was said, by whom and when; never changed. One deleted stays with the time it was and whoever did it.');

SELECT pg_temp.swap_check('public.mkt_talk_cut(uuid,boolean)',
  $old$IF v_s.created_by IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Only whoever wrote a comment may delete it.' USING ERRCODE = '42501';
  END IF;$old$,
  $new$IF v_s.deleted_at IS NOT NULL THEN
    IF NOT coalesce(p_on, false) AND coalesce(v_s.deleted_by, v_s.created_by) IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'Only whoever deleted it may put it back.' USING ERRCODE = '42501';
    END IF;
  ELSIF v_s.created_by IS DISTINCT FROM auth.uid() AND NOT coalesce(public.has_any_action(ARRAY['marketing.manage']), false) THEN
    RAISE EXCEPTION 'Only whoever wrote a comment, or a manager, may delete it.' USING ERRCODE = '42501';
  END IF;$new$);
SELECT pg_temp.swap_check('public.mkt_talk_cut(uuid,boolean)',
  $old$SET deleted_at = now() WHERE id = v_s.id;$old$,
  $new$SET deleted_at = now(), deleted_by = auth.uid(), deleted_name = public.mkt_actor() WHERE id = v_s.id;$new$);
SELECT pg_temp.swap_check('public.mkt_talk_cut(uuid,boolean)',
  $old$SET deleted_at = NULL WHERE id = v_s.id;$old$,
  $new$SET deleted_at = NULL, deleted_by = NULL, deleted_name = NULL WHERE id = v_s.id;$new$);

SELECT pg_temp.swap_check('public.mkt_talk_whole(jsonb)',
  $old$'me', public.mkt_me_staff(),$old$,
  $new$'me', public.mkt_me_staff(),
    -- A manager may delete anybody's.
    'manage', coalesce(public.has_any_action(ARRAY['marketing.manage']), false),
    -- Deleted whole: by whom, for whoever has it open still or comes for it from an old notice.
    'cut', coalesce((SELECT jsonb_object_agg(t.id, x.deleted_name)
                       FROM public.mkt_threads t
                       CROSS JOIN LATERAL (SELECT s.deleted_at, s.deleted_name FROM public.mkt_thread_says s WHERE s.thread_id = t.id
                                            ORDER BY s.deleted_at DESC NULLS FIRST LIMIT 1) x
                      WHERE t.doc_id = v_doc AND x.deleted_at IS NOT NULL AND x.deleted_name IS NOT NULL), '{}'::jsonb),$new$);

-- The bell's line of a comment says its writer by name; put back, it is new again only to whoever had not read it.
SELECT pg_temp.swap_check('public.mkt_talk_tell(uuid,jsonb,boolean)',
  $old$'by', s.by_staff),$old$, $new$'by', s.by_staff, 'who', s.by_name),$new$);
SELECT pg_temp.swap_check('public.mkt_talk_tell(uuid,jsonb,boolean)',
  $old$ref_id, data, created_at, pushed_at)$old$, $new$ref_id, data, created_at, pushed_at, read_at)$new$);
SELECT pg_temp.swap_check('public.mkt_talk_tell(uuid,jsonb,boolean)',
  $old$s.at, CASE WHEN p_again THEN now() END$old$,
  $new$s.at, CASE WHEN p_again THEN now() END,
         CASE WHEN p_again AND s.seq <= (SELECT r.last FROM public.mkt_thread_reads r WHERE r.thread_id = s.thread_id AND r.user_id = u.id) THEN now() END$new$);

-- The newest one unread, and how many, were read for the buddies: they read the bell now.
SELECT pg_temp.swap_check('public.mkt_talk_counts()',
  $old$FROM standing z GROUP BY z.doc) d), '[]'::jsonb),
      'unread', (SELECT count(*) FROM standing z WHERE z.fresh),
      'news', (SELECT jsonb_build_object('thread', z.id, 'say', s.id, 'kind', z.kind, 'code', z.code, 'page', z.name, 'name', z.part_name,
                        'who', coalesce(public.mkt_staff_name(s.by_staff), s.by_name), 'words', s.body, 'at', s.at)
                 FROM standing z JOIN public.mkt_thread_says s ON s.thread_id = z.id AND s.seq = z.mine
                WHERE z.fresh ORDER BY z.mine DESC LIMIT 1)));$old$,
  $new$FROM standing z GROUP BY z.doc) d), '[]'::jsonb)));$new$);
COMMENT ON FUNCTION public.mkt_talk_counts() IS 'How many conversations are open on each Marketing page, and whether the caller has one unread there.';

-- ── 4. The old My Space ─────────────────────────────────────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_lib_unfiled(text)',
  $old$p_name IN (sp.cover_path, sp.avatar_path, sp.photo_path, sp.pet_path, sp.room ->> 'art')$old$,
  $new$p_name IN (sp.avatar_path, sp.room ->> 'art')$new$);

CREATE OR REPLACE FUNCTION public.mkt_space()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  RETURN (SELECT jsonb_build_object('avatarPath', s.avatar_path, 'at', s.updated_at) FROM public.mkt_spaces s WHERE s.user_id = auth.uid());
END
$fn$;

DROP FUNCTION IF EXISTS public.mkt_space_save(jsonb);
DROP FUNCTION IF EXISTS public.mkt_space_of(uuid);
DROP FUNCTION IF EXISTS public.mkt_pet_care(text);

DO $do$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'mkt_spaces' AND column_name = 'cover_path') THEN
    -- A picture only the board showed goes with it; its bytes with R2's hourly sweep. None on production.
    EXECUTE $sql$
      DELETE FROM public.file_objects f USING public.mkt_spaces s
       WHERE f.bucket_id = 'marketing' AND f.name IN (s.cover_path, s.photo_path, s.pet_path) AND public.mkt_lib_unfiled(f.name)$sql$;
  END IF;
END
$do$;
ALTER TABLE public.mkt_spaces
  DROP COLUMN IF EXISTS layout, DROP COLUMN IF EXISTS theme, DROP COLUMN IF EXISTS cover, DROP COLUMN IF EXISTS cover_path, DROP COLUMN IF EXISTS status,
  DROP COLUMN IF EXISTS notes, DROP COLUMN IF EXISTS photo_path, DROP COLUMN IF EXISTS tiles_known, DROP COLUMN IF EXISTS pet, DROP COLUMN IF EXISTS pet_path;
COMMENT ON TABLE public.mkt_spaces IS 'What Marketing keeps of a login: its home (room), its Working Buddies (buddy) and the snacks they had (fed). avatar_path is a picture put on the board that was My Space until 27 Dec 2026.';
SELECT public.audit_register('mkt_spaces', 'Marketing homes and buddies', 'Marketing', '{}', 'none',
  p_keys => '{user_id}', p_reason => 'A room is saved piece by piece; nothing in it is worth a history.');

-- ── Who may call what ───────────────────────────────────────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.mkt_waits_for(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_waits_for(uuid, text) TO service_role;
REVOKE ALL ON FUNCTION public.mkt_buddy_calls() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_chat_send(text, text, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_buddy_calls() TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_chat_send(text, text, uuid, jsonb) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
