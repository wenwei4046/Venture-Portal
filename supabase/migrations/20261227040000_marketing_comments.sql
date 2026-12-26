-- 20261227040000_marketing_comments.sql
-- 2026-12-27 — Marketing View v2, Comments (docs/design_handoff_marketing_view_v2/notes/07).
--
-- Loo, 26 Dec 2026, of a task or a campaign: "我要能够 like right click 然后给 comment". A conversation stands on one part of a
-- page — a stage, a field, an answer, a photo (on the very spot), an offer, a section of minutes — or on the whole of it.
--
--   mkt_threads        a conversation: its page (a task, a campaign, minutes; a sub-task's page is its task's `sub_id`), the part
--                      by a key that outlives an edit, the part's name as it was, the spot on a photo (0 to 1 of the photo as it was
--                      shot, never of the tile it was cropped to), the words that were selected
--   mkt_thread_says    what was said in it, one after another; one taken back keeps its row and is read by nobody
--   mkt_thread_reads   how far each login has read each conversation, as mkt_chat_reads
--
-- Whoever may open the page may read and write there: every function asks Marketing · View. One line in app_notifications, as
-- mkt_notify writes it, goes to those named with @, the person the part or the page waits for, and everybody already in the
-- conversation — never to the writer. A say keeps whom it told: it is unread to them until they have read that far.
--
--   mkt_talk(key)               a page's conversations, by the page's ID or database id
--   mkt_talk_counts()           how many are open on each page (the lists' small bubble), and the newest one unread (the buddies)
--   mkt_talk_say(…)             a new conversation, or a reply — a reply opens a closed one again. The browser gives both their ids,
--                               so that Send pressed again after its answer was lost on the way finds what it sent — and says so
--                               (`first`) when the words were changed meanwhile
--   mkt_talk_done(thread, on)   closed, or open again
--   mkt_talk_cut(say, on)       one's own words taken back, and put back within the hour
--   mkt_talk_read(says)         read as far as each of these goes — the last one that was shown —, with the lines in the bell
--
-- No live function is changed. Safe to run twice. PGlite: tests/member-sql/validate-marketing-comments.mjs.

BEGIN;

-- ── The tables ──────────────────────────────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.mkt_threads (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind       text NOT NULL CHECK (kind IN ('task', 'campaign', 'minutes')),
  -- mkt_projects, mkt_campaigns or mkt_minutes, by its kind: a conversation outlives nothing and holds nothing back.
  doc_id     uuid NOT NULL,
  -- A sub-task has a page of its own. Taken back, its row is gone: its conversations stand on its task's page then.
  sub_id     uuid,
  sub_name   text CHECK (length(sub_name) <= 200),
  part       text NOT NULL DEFAULT 'top' CHECK (length(part) BETWEEN 1 AND 300),
  part_name  text NOT NULL DEFAULT '' CHECK (length(part_name) <= 120),
  x          numeric(5,4) CHECK (x BETWEEN 0 AND 1),
  y          numeric(5,4) CHECK (y BETWEEN 0 AND 1),
  quote      text NOT NULL DEFAULT '' CHECK (length(quote) <= 160),
  created_by uuid REFERENCES public.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  done_at    timestamptz,
  done_by    uuid REFERENCES public.users(id),
  done_name  text,
  CHECK ((x IS NULL) = (y IS NULL)),
  CHECK (sub_id IS NULL OR kind = 'task')
);
CREATE INDEX IF NOT EXISTS mkt_threads_doc ON public.mkt_threads (doc_id);
CREATE INDEX IF NOT EXISTS mkt_threads_open ON public.mkt_threads (doc_id) WHERE done_at IS NULL;
COMMENT ON TABLE public.mkt_threads IS 'Marketing''s comments: a conversation on one part of a task, a campaign or minutes (2026-12-27).';
COMMENT ON COLUMN public.mkt_threads.part IS 'What outlives an edit: top, s:<stage index>, f:<stage index>:<field index>:<field name>, that plus |<file> for a photo, offer:<its id>, product:<its key>, photo:<its id>, p:<section key>.';
COMMENT ON COLUMN public.mkt_threads.x IS 'Of the photo as it was shot, 0 (left) to 1 (right); y from its top.';

CREATE TABLE IF NOT EXISTS public.mkt_thread_says (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- The order they were said in: written under the conversation's lock, so none ever comes in before one that was read.
  seq        bigint GENERATED ALWAYS AS IDENTITY,
  thread_id  uuid NOT NULL REFERENCES public.mkt_threads(id) ON DELETE CASCADE,
  created_by uuid REFERENCES public.users(id),
  by_staff   uuid,
  by_name    text NOT NULL CHECK (length(by_name) BETWEEN 1 AND 120),
  body       text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 600),
  mentions   uuid[] NOT NULL DEFAULT '{}',
  told       uuid[] NOT NULL DEFAULT '{}',
  at         timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS mkt_thread_says_thread ON public.mkt_thread_says (thread_id, seq);
COMMENT ON COLUMN public.mkt_thread_says.mentions IS 'Those named with @, by their People record.';
COMMENT ON COLUMN public.mkt_thread_says.told IS 'The logins one line went to: it is unread to them until they have read that far.';

CREATE TABLE IF NOT EXISTS public.mkt_thread_reads (
  thread_id uuid NOT NULL REFERENCES public.mkt_threads(id) ON DELETE CASCADE,
  user_id   uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  last      bigint NOT NULL DEFAULT 0,
  at        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (thread_id, user_id)
);

ALTER TABLE public.mkt_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mkt_thread_says ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mkt_thread_reads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mkt_threads, public.mkt_thread_says, public.mkt_thread_reads FROM PUBLIC, anon, authenticated;

SELECT public.audit_register('mkt_threads', 'Marketing comments', 'Marketing', '{marketing}', 'all', p_keys => '{id}', p_labels => '{part_name}', p_diff => true);
SELECT public.audit_register('mkt_thread_says', 'Marketing comments written', 'Marketing', '{}', 'none',
  p_reason => 'What was said, by whom and when; never changed. One taken back stays with the time it was.');
SELECT public.audit_register('mkt_thread_reads', 'Marketing comments read', 'Marketing', '{}', 'none', p_reason => 'How far each person has read each conversation.');

-- ── Helpers (nobody's to call) ──────────────────────────────────────────────────────────────────────────────────────

-- A page by its ID or its database id: what it is, what it is called, and whom it waits for now — the stage in hand's person,
-- or whose yes it needs (the PIC's alone: the stage's person, for a PIC has no login); else whoever has the task, or made the
-- page. A sub-task that was taken back is its task's. NULL: none, or deleted.
CREATE OR REPLACE FUNCTION public.mkt_talk_doc(p_key text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_key text := upper(btrim(coalesce(p_key, '')));
  v_id  uuid := CASE WHEN v_key ~ '^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$' THEN v_key::uuid END;
  v_out jsonb;
BEGIN
  IF v_id IS NOT NULL OR v_key ~ '-S[0-9]+$' THEN
    SELECT jsonb_build_object('kind', 'task', 'id', p.id, 'sub', t.id, 'code', t.code, 'name', t.title,
             'staff', jsonb_build_array(CASE WHEN t.status = 'ready' THEN s.owner_staff ELSE t.assignee END), 'login', NULL)
      INTO v_out
      FROM public.mkt_subtasks t
      JOIN public.mkt_projects p ON p.id = t.project_id AND p.deleted_at IS NULL
      LEFT JOIN public.mkt_stages s ON s.project_id = t.project_id AND s.idx = t.stage_idx
     WHERE t.id = v_id OR (v_id IS NULL AND t.code = v_key);
    IF FOUND THEN
      RETURN v_out;
    END IF;
    v_key := regexp_replace(v_key, '-S[0-9]+$', '');
  END IF;
  SELECT jsonb_build_object('kind', 'task', 'id', p.id, 'sub', NULL, 'code', p.track_id, 'name', p.title,
           'staff', coalesce(nullif(CASE WHEN s.status = 'review' THEN
                                      to_jsonb(ARRAY(SELECT w FROM unnest(public.mkt_stage_waits(s.appr, s.appr_idx, s.appr_ok)) w
                                                      WHERE w ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')) END, '[]'::jsonb),
                             jsonb_build_array(coalesce(s.owner_staff, p.owner_staff))),
           'login', CASE WHEN coalesce(s.owner_staff, p.owner_staff) IS NULL THEN p.created_by END)
    INTO v_out
    FROM public.mkt_projects p
    -- Only a task under way waits for a stage's person; a recurring task's own page is nobody's turn.
    LEFT JOIN public.mkt_stages s ON s.project_id = p.id AND s.idx = p.cur AND p.status = 'active' AND s.status <> 'done'
                                 AND NOT (p.kind = 'recurring' AND p.series_id IS NULL)
   WHERE p.deleted_at IS NULL AND (p.id = v_id OR (v_id IS NULL AND p.track_id = v_key));
  IF FOUND THEN
    RETURN v_out;
  END IF;
  SELECT jsonb_build_object('kind', 'campaign', 'id', c.id, 'sub', NULL, 'code', c.code, 'name', c.name, 'staff', '[]'::jsonb, 'login', c.created_by)
    INTO v_out
    FROM public.mkt_campaigns c
   WHERE c.deleted_at IS NULL AND (c.id = v_id OR (v_id IS NULL AND c.code = v_key));
  IF FOUND THEN
    RETURN v_out;
  END IF;
  SELECT jsonb_build_object('kind', 'minutes', 'id', m.id, 'sub', NULL, 'code', m.code, 'name', m.title, 'staff', '[]'::jsonb, 'login', m.created_by)
    INTO v_out
    FROM public.mkt_minutes m
    LEFT JOIN public.mkt_projects p ON p.id = m.project_id
   WHERE p.deleted_at IS NULL AND (m.id = v_id OR (v_id IS NULL AND m.code = v_key));
  RETURN v_out;
END
$fn$;

-- The page of a conversation, as mkt_talk_doc says it: its sub-task's while that is there, else its task's.
CREATE OR REPLACE FUNCTION public.mkt_talk_page(p_doc uuid, p_sub uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN coalesce(CASE WHEN p_sub IS NOT NULL THEN public.mkt_talk_doc(p_sub::text) END, public.mkt_talk_doc(p_doc::text));
END
$fn$;

-- A page's conversations, as the caller has read them: open and closed, each with what was said in it.
CREATE OR REPLACE FUNCTION public.mkt_talk_whole(p_doc jsonb)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_me  uuid := auth.uid();
  v_doc uuid := (p_doc ->> 'id')::uuid;
  v_sub uuid := (p_doc ->> 'sub')::uuid;
  v_who jsonb;
BEGIN
  IF v_doc IS NULL THEN
    RETURN NULL;
  END IF;
  -- What each of them is called now: asked once a person, not once a say.
  v_who := (SELECT jsonb_object_agg(w.id, public.mkt_staff_name(w.id))
              FROM (SELECT DISTINCT s.by_staff AS id FROM public.mkt_threads t JOIN public.mkt_thread_says s ON s.thread_id = t.id
                     WHERE t.doc_id = v_doc AND s.by_staff IS NOT NULL) w);
  RETURN jsonb_build_object(
    'doc', jsonb_build_object('kind', p_doc -> 'kind', 'id', coalesce(v_sub, v_doc), 'code', p_doc -> 'code', 'name', p_doc -> 'name'),
    'user', v_me,
    'me', public.mkt_me_staff(),
    -- Who may be named: Marketing's people. One without a login can be named, and hears nothing.
    'people', coalesce((SELECT jsonb_agg(jsonb_build_object('id', r.staff_id, 'first', r.first_name, 'full', r.full_name,
                                           'login', EXISTS (SELECT 1 FROM public.users u WHERE u.id = r.user_id AND u.is_active)) ORDER BY r.first_name, r.staff_id)
                          FROM public.mkt_roster() r), '[]'::jsonb),
    'threads', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
               'id', t.id, 'part', t.part, 'name', t.part_name, 'x', t.x, 'y', t.y, 'quote', nullif(t.quote, ''),
               -- Written on a sub-task that was taken back: what it was called.
               'gone', CASE WHEN v_sub IS NULL THEN t.sub_name END,
               'doneAt', t.done_at, 'doneBy', CASE WHEN t.done_at IS NOT NULL THEN t.done_name END,
               'fresh', coalesce(q.mine > coalesce(r.last, 0), false), 'says', q.says) ORDER BY q.last DESC)
        FROM public.mkt_threads t
        CROSS JOIN LATERAL (
          SELECT jsonb_agg(jsonb_build_object('id', s.id, 'by', s.by_staff, 'who', coalesce(v_who ->> s.by_staff::text, s.by_name),
                                              'mine', coalesce(s.created_by = v_me, false), 'body', s.body, 'names', to_jsonb(s.mentions), 'at', s.at) ORDER BY s.seq) AS says,
                 max(s.seq) AS last, max(s.seq) FILTER (WHERE v_me = ANY (s.told)) AS mine
            FROM public.mkt_thread_says s WHERE s.thread_id = t.id AND s.deleted_at IS NULL) q
        LEFT JOIN public.mkt_thread_reads r ON r.thread_id = t.id AND r.user_id = v_me
       WHERE t.doc_id = v_doc AND q.last IS NOT NULL
         AND CASE WHEN v_sub IS NOT NULL THEN t.sub_id = v_sub
                  ELSE t.sub_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.mkt_subtasks u WHERE u.id = t.sub_id) END), '[]'::jsonb));
END
$fn$;

-- One line to everybody a say is for, as mkt_notify writes it; its address is the page's own ID, its data say where on it.
-- Put back after it was taken back (p_again), nobody's phone rings a second time.
CREATE OR REPLACE FUNCTION public.mkt_talk_tell(p_say uuid, p_page jsonb, p_again boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  INSERT INTO public.app_notifications (user_id, kind, title, body, ref_kind, ref_id, data, created_at, pushed_at)
  SELECT u.id, 'marketing',
         left(s.by_name || CASE WHEN EXISTS (SELECT 1 FROM public.mkt_thread_says b WHERE b.thread_id = s.thread_id AND b.seq < s.seq) THEN ' replied' ELSE ' commented' END
              || ' on ' || coalesce(nullif(t.part_name, ''), p_page ->> 'name'), 200),
         left(regexp_replace(s.body, '\s+', ' ', 'g'), 400), 'mkt_project', p_page ->> 'code',
         jsonb_build_object('type', 'comment', 'track', p_page ->> 'code', 'on', p_page ->> 'kind', 'thread', t.id, 'say', s.id, 'name', p_page ->> 'name', 'by', s.by_staff),
         s.at, CASE WHEN p_again THEN now() END
    FROM public.mkt_thread_says s
    JOIN public.mkt_threads t ON t.id = s.thread_id
    JOIN public.users u ON u.id = ANY (s.told) AND u.is_active
   WHERE s.id = p_say;
END
$fn$;

-- ── Read ────────────────────────────────────────────────────────────────────────────────────────────────────────────

-- Every conversation of one page — a task, a sub-task, a campaign or minutes — by its ID (TSK-CAR-2612-014, …-S1, CMP-…, MIN-…)
-- or its database id. NULL: no such page.
CREATE OR REPLACE FUNCTION public.mkt_talk(p_key text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  RETURN public.mkt_talk_whole(public.mkt_talk_doc(p_key));
END
$fn$;

-- For the lists and the working buddies: each page with an open conversation (by the database id its row goes by) — how many,
-- whether one is unread to the caller, which one it is when it is the only one — and the newest one unread.
CREATE OR REPLACE FUNCTION public.mkt_talk_counts()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_me uuid := auth.uid();
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  RETURN (
    WITH standing AS (
      SELECT t.id, t.kind, t.part_name, coalesce(u.id, t.doc_id) AS doc, coalesce(u.code, p.track_id, c.code, m.code) AS code,
             coalesce(u.title, p.title, c.name, m.title) AS name, q.last, q.mine, coalesce(q.mine > coalesce(r.last, 0), false) AS fresh
        FROM public.mkt_threads t
        LEFT JOIN public.mkt_projects p ON t.kind = 'task' AND p.id = t.doc_id AND p.deleted_at IS NULL
        LEFT JOIN public.mkt_subtasks u ON u.id = t.sub_id
        LEFT JOIN public.mkt_campaigns c ON t.kind = 'campaign' AND c.id = t.doc_id AND c.deleted_at IS NULL
        LEFT JOIN public.mkt_minutes m ON t.kind = 'minutes' AND m.id = t.doc_id
        LEFT JOIN public.mkt_projects mp ON mp.id = m.project_id
        CROSS JOIN LATERAL (SELECT max(s.seq) AS last, max(s.seq) FILTER (WHERE v_me = ANY (s.told)) AS mine
                              FROM public.mkt_thread_says s WHERE s.thread_id = t.id AND s.deleted_at IS NULL) q
        LEFT JOIN public.mkt_thread_reads r ON r.thread_id = t.id AND r.user_id = v_me
       WHERE t.done_at IS NULL AND q.last IS NOT NULL
         AND coalesce(p.id, c.id, m.id) IS NOT NULL AND mp.deleted_at IS NULL
    )
    SELECT jsonb_build_object(
      'rows', coalesce((SELECT jsonb_agg(jsonb_build_object('doc', d.doc, 'n', d.n, 'fresh', d.fresh, 'one', CASE WHEN d.n = 1 THEN d.one END))
                          FROM (SELECT z.doc, count(*) AS n, bool_or(z.fresh) AS fresh, (array_agg(z.id))[1] AS one FROM standing z GROUP BY z.doc) d), '[]'::jsonb),
      'unread', (SELECT count(*) FROM standing z WHERE z.fresh),
      'news', (SELECT jsonb_build_object('thread', z.id, 'say', s.id, 'kind', z.kind, 'code', z.code, 'page', z.name, 'name', z.part_name,
                        'who', coalesce(public.mkt_staff_name(s.by_staff), s.by_name), 'words', s.body, 'at', s.at)
                 FROM standing z JOIN public.mkt_thread_says s ON s.thread_id = z.id AND s.seq = z.mine
                WHERE z.fresh ORDER BY z.mine DESC LIMIT 1)));
END
$fn$;

-- ── Written ─────────────────────────────────────────────────────────────────────────────────────────────────────────

-- A reply to p_thread, or — p_new { part, name, x, y, quote } — a new conversation under that id on the page p_key names. Answers
-- with the page's conversations as they stand.
CREATE OR REPLACE FUNCTION public.mkt_talk_say(p_key text, p_thread uuid, p_say uuid, p_body text, p_names uuid[] DEFAULT '{}', p_new jsonb DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_me     uuid := auth.uid();
  v_t      public.mkt_threads;
  v_page   jsonb;
  v_was    text;
  v_body   text := btrim(regexp_replace(replace(coalesce(p_body, ''), chr(13), ''), '\n{3,}', E'\n\n', 'g'), E' \n\t');
  v_names  uuid[];
  v_staff  uuid[];
  v_logins uuid[];
  v_told   uuid[];
  v_seq    bigint;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  IF p_thread IS NULL OR p_say IS NULL THEN
    RAISE EXCEPTION 'Nothing to send.' USING ERRCODE = '22023';
  END IF;
  IF length(v_body) NOT BETWEEN 1 AND 600 THEN
    RAISE EXCEPTION 'A comment is 1 to 600 characters.' USING ERRCODE = '22023';
  END IF;
  -- Two presses at once: the second waits for the first, and finds what it sent.
  PERFORM pg_advisory_xact_lock(hashtext('mkt_talk:' || p_thread));
  SELECT * INTO v_t FROM public.mkt_threads WHERE id = p_thread FOR UPDATE;
  IF FOUND THEN
    v_page := public.mkt_talk_page(v_t.doc_id, v_t.sub_id);
  ELSIF jsonb_typeof(p_new) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'That conversation is not there any more.' USING ERRCODE = 'P0002';
  ELSE
    v_page := public.mkt_talk_doc(p_key);
  END IF;
  IF v_page IS NULL THEN
    RAISE EXCEPTION 'That page is not there any more.' USING ERRCODE = 'P0002';
  END IF;
  -- There already: its answer was lost on the way. Other words by now were not sent, and it says so.
  SELECT s.body INTO v_was FROM public.mkt_thread_says s WHERE s.id = p_say;
  IF FOUND THEN
    RETURN public.mkt_talk_whole(v_page) || jsonb_build_object('first', v_was IS DISTINCT FROM v_body);
  END IF;

  IF v_t.id IS NULL THEN
    IF coalesce(p_new ->> 'x', '0') !~ '^(0|1|0?\.[0-9]+|1\.0+)$' OR coalesce(p_new ->> 'y', '0') !~ '^(0|1|0?\.[0-9]+|1\.0+)$'
       OR (p_new ->> 'x' IS NULL) <> (p_new ->> 'y' IS NULL) THEN
      RAISE EXCEPTION 'A spot on a photo is between 0 and 1.' USING ERRCODE = '22023';
    END IF;
    IF (SELECT count(*) FROM public.mkt_threads t WHERE t.doc_id = (v_page ->> 'id')::uuid AND t.done_at IS NULL) >= 300 THEN
      RAISE EXCEPTION 'At most 300 open conversations on a page. Close some first.' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.mkt_threads (id, kind, doc_id, sub_id, sub_name, part, part_name, x, y, quote, created_by)
    VALUES (p_thread, v_page ->> 'kind', (v_page ->> 'id')::uuid, (v_page ->> 'sub')::uuid, CASE WHEN v_page ->> 'sub' IS NOT NULL THEN left(v_page ->> 'name', 200) END,
            coalesce(nullif(left(btrim(coalesce(p_new ->> 'part', '')), 300), ''), 'top'), left(btrim(regexp_replace(coalesce(p_new ->> 'name', ''), '\s+', ' ', 'g')), 120),
            (p_new ->> 'x')::numeric, (p_new ->> 'y')::numeric, left(btrim(regexp_replace(coalesce(p_new ->> 'quote', ''), '\s+', ' ', 'g')), 160), v_me)
    RETURNING * INTO v_t;
  ELSE
    IF (SELECT count(*) FROM public.mkt_thread_says s WHERE s.thread_id = v_t.id AND s.deleted_at IS NULL) >= 300 THEN
      RAISE EXCEPTION 'At most 300 comments in a conversation. Start another one.' USING ERRCODE = '22023';
    END IF;
    -- Said again, it is open again.
    UPDATE public.mkt_threads SET done_at = NULL, done_by = NULL, done_name = NULL WHERE id = v_t.id AND done_at IS NOT NULL;
  END IF;

  v_names := ARRAY(SELECT DISTINCT r.staff_id FROM public.mkt_roster() r WHERE r.staff_id = ANY (coalesce(p_names, '{}'::uuid[])));
  -- Those named now or before, whom the page waits for, and the person of the stage it stands on.
  v_staff := v_names
    || ARRAY(SELECT x::uuid FROM jsonb_array_elements_text(v_page -> 'staff') x WHERE x IS NOT NULL)
    || ARRAY(SELECT n FROM public.mkt_thread_says s CROSS JOIN LATERAL unnest(s.mentions) n WHERE s.thread_id = v_t.id AND s.deleted_at IS NULL)
    || ARRAY(SELECT g.owner_staff FROM public.mkt_stages g
              WHERE v_page ->> 'kind' = 'task' AND v_page ->> 'sub' IS NULL AND g.project_id = v_t.doc_id AND g.owner_staff IS NOT NULL
                AND g.idx = CASE WHEN v_t.part ~ '^[sf]:[0-9]{1,4}(:|$)' THEN split_part(v_t.part, ':', 2)::integer END);
  -- Whoever made the page, when nobody has it; and everybody who wrote here.
  v_logins := ARRAY(SELECT DISTINCT s.created_by FROM public.mkt_thread_says s WHERE s.thread_id = v_t.id AND s.deleted_at IS NULL AND s.created_by IS NOT NULL)
    || array_remove(ARRAY[(v_page ->> 'login')::uuid], NULL);
  -- Of all of them, whoever may open the page now: Marketing's people; somebody else by a cell of their own or their title's
  -- template (a director), as payment_request_approvers reads them; the shared login, which is nobody's record. Whoever left
  -- Marketing hears no more of what is said there.
  v_told := ARRAY(SELECT DISTINCT u.id
                    FROM public.users u
                    LEFT JOIN public.hr_staff_costs h ON h.user_id = u.id
                    LEFT JOIN public.titles k ON k.id = h.title_id
                   WHERE u.is_active AND u.id IS DISTINCT FROM v_me AND (u.id = ANY (v_logins) OR h.id = ANY (v_staff))
                     AND (h.id IS NULL OR h.id IN (SELECT r.staff_id FROM public.mkt_roster() r)
                          OR (h.status = 'active' AND coalesce(
                                (SELECT c.scope IS NOT NULL FROM public.user_permission_cells c WHERE c.user_id = u.id AND c.function_key = 'marketing' AND c.action = 'view' LIMIT 1),
                                EXISTS (SELECT 1 FROM public.permission_template_grants g WHERE g.template_id = k.template_id AND g.function_key = 'marketing' AND g.action = 'view')))));

  INSERT INTO public.mkt_thread_says (id, thread_id, created_by, by_staff, by_name, body, mentions, told)
  VALUES (p_say, v_t.id, v_me, public.mkt_me_staff(), public.mkt_actor(), v_body, v_names, v_told)
  RETURNING seq INTO v_seq;
  -- Whoever answers has read what stands there, and the bell with it.
  INSERT INTO public.mkt_thread_reads (thread_id, user_id, last) VALUES (v_t.id, v_me, v_seq)
  ON CONFLICT (thread_id, user_id) DO UPDATE SET last = greatest(public.mkt_thread_reads.last, excluded.last), at = now();
  UPDATE public.app_notifications n SET read_at = now()
   WHERE n.user_id = v_me AND n.kind = 'marketing' AND n.read_at IS NULL AND n.data ->> 'thread' = v_t.id::text;
  PERFORM public.mkt_talk_tell(p_say, v_page, false);
  RETURN public.mkt_talk_whole(v_page);
END
$fn$;

-- Done with: it goes from its page into the list of all of them; and open again.
CREATE OR REPLACE FUNCTION public.mkt_talk_done(p_thread uuid, p_on boolean)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_t public.mkt_threads;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  SELECT * INTO v_t FROM public.mkt_threads WHERE id = p_thread FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That conversation is not there any more.' USING ERRCODE = 'P0002';
  END IF;
  IF (v_t.done_at IS NOT NULL) IS DISTINCT FROM coalesce(p_on, false) THEN
    UPDATE public.mkt_threads
       SET done_at = CASE WHEN p_on THEN now() END, done_by = CASE WHEN p_on THEN auth.uid() END, done_name = CASE WHEN p_on THEN public.mkt_actor() END
     WHERE id = v_t.id;
  END IF;
  RETURN public.mkt_talk_whole(public.mkt_talk_page(v_t.doc_id, v_t.sub_id));
END
$fn$;

-- One's own words taken back (p_on), with their lines in everybody's bell; put back again within the hour. A conversation with
-- nothing left in it stands nowhere.
CREATE OR REPLACE FUNCTION public.mkt_talk_cut(p_say uuid, p_on boolean)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_s    public.mkt_thread_says;
  v_t    public.mkt_threads;
  v_page jsonb;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  SELECT * INTO v_s FROM public.mkt_thread_says WHERE id = p_say;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That comment is not there any more.' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO v_t FROM public.mkt_threads WHERE id = v_s.thread_id FOR UPDATE;
  SELECT * INTO v_s FROM public.mkt_thread_says WHERE id = p_say FOR UPDATE;
  IF v_s.created_by IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Only whoever wrote a comment may delete it.' USING ERRCODE = '42501';
  END IF;
  v_page := public.mkt_talk_page(v_t.doc_id, v_t.sub_id);
  IF coalesce(p_on, false) THEN
    IF v_s.deleted_at IS NULL THEN
      UPDATE public.mkt_thread_says SET deleted_at = now() WHERE id = v_s.id;
      DELETE FROM public.app_notifications n WHERE n.kind = 'marketing' AND n.user_id = ANY (v_s.told) AND n.data ->> 'say' = v_s.id::text;
    END IF;
  ELSIF v_s.deleted_at IS NOT NULL THEN
    IF v_s.deleted_at < now() - interval '1 hour' THEN
      RAISE EXCEPTION 'It can no longer be put back.' USING ERRCODE = 'P0002';
    END IF;
    UPDATE public.mkt_thread_says SET deleted_at = NULL WHERE id = v_s.id;
    IF v_page IS NOT NULL THEN
      PERFORM public.mkt_talk_tell(v_s.id, v_page, true);
    END IF;
  END IF;
  RETURN public.mkt_talk_whole(v_page);
END
$fn$;

-- Read as far as each of these goes — the last thing that was shown of a conversation: what was said since is still unread —, and
-- the lines in the bell with them.
CREATE OR REPLACE FUNCTION public.mkt_talk_read(p_says uuid[])
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_me uuid := auth.uid();
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  INSERT INTO public.mkt_thread_reads (thread_id, user_id, last)
  SELECT s.thread_id, v_me, max(s.seq)
    FROM public.mkt_thread_says s
   WHERE s.id = ANY (p_says)
   GROUP BY s.thread_id
  ON CONFLICT (thread_id, user_id) DO UPDATE SET last = greatest(public.mkt_thread_reads.last, excluded.last), at = now();
  UPDATE public.app_notifications n SET read_at = now()
   WHERE n.user_id = v_me AND n.kind = 'marketing' AND n.read_at IS NULL AND n.data ->> 'type' = 'comment'
     AND EXISTS (SELECT 1 FROM public.mkt_thread_reads r JOIN public.mkt_thread_says s ON s.thread_id = r.thread_id AND s.seq <= r.last
                  WHERE r.user_id = v_me AND r.thread_id::text = n.data ->> 'thread' AND s.id::text = n.data ->> 'say');
END
$fn$;

COMMENT ON FUNCTION public.mkt_talk(text) IS 'The comments of one Marketing page — a task, a sub-task, a campaign, minutes — by its ID or database id: each conversation, on which part, what was said, by whom, open or closed.';
COMMENT ON FUNCTION public.mkt_talk_counts() IS 'How many conversations are open on each Marketing page, and the newest one the caller has not read.';

-- ── Who may call what ───────────────────────────────────────────────────────────────────────────────────────────────
REVOKE ALL ON FUNCTION public.mkt_talk_doc(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_talk_page(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_talk_whole(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_talk_tell(uuid, jsonb, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_talk_doc(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_talk_page(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_talk_whole(jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_talk_tell(uuid, jsonb, boolean) TO service_role;

REVOKE ALL ON FUNCTION public.mkt_talk(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_talk_counts() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_talk_say(text, uuid, uuid, text, uuid[], jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_talk_done(uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_talk_cut(uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mkt_talk_read(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_talk(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_talk_counts() TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_talk_say(text, uuid, uuid, text, uuid[], jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_talk_done(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_talk_cut(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_talk_read(uuid[]) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
