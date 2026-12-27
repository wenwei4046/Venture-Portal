-- 20261228014500_marketing_chat_things.sql
-- 2026-12-28 — Marketing View v2, round 2: what is attached to a word. Loo, of the chat (his 6): "可以加回来。它可以 hashtag 那个 task 或
-- hashtag 那个 campaign 跟 minutes。当然，它也可以不是 hashtag，可以 attach 出来，包括 library 里面的东西都可以，还有 product，所有一切的 folder 都可以。"
--
-- A message, or a comment, says WHICH ONE it means and nothing else of it: `#[task:<id>]` in its words — so too campaign, minutes, file,
-- folder, company, and `#[product:<company's id>/<its key>]`. Its name is read as it is shown: renamed, it goes by its new name; deleted,
-- it says so. No column, no table, no policy: the words stay the words.
--
--   mkt_thing(kind, id)       one of them as it is now: { k, id, name, code, co, … }, or { k, id, gone: true }        (nobody's to call)
--   mkt_things_in(text)       all that a text names, each once                                                      (nobody's to call)
--   mkt_said(text)            the text with their names in it, for the bell and a phone's notice                    (nobody's to call)
--   mkt_find(q, kind)         what is offered while one types: every word of `q` in its name, its ID or its company; what begins with
--                             it first, what is under way before what is over, the newest first; nothing typed, a few of each kind
--                             (Marketing · View, as the chat and the comments ask)
--
-- They come along with what is read (`things`): mkt_chat_thread, mkt_chat_review_page, mkt_talk_whole, and what mkt_chat_send answers.
-- The bell says names: mkt_chat_send, mkt_talk_tell.
--
-- By statements swapped (pg_temp.swap_check — whitespace-blind, exactly once) in the bodies 20261227210500 leaves, which goes before:
--   mkt_chat_thread, mkt_chat_send, mkt_chat_review_page, mkt_talk_whole, mkt_talk_tell.
-- Safe to run twice. PGlite: tests/member-sql/validate-marketing-chat-things.mjs.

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

CREATE OR REPLACE FUNCTION public.mkt_thing(p_kind text, p_id text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_id uuid := split_part(p_id, '/', 1)::uuid;
  v    jsonb;
BEGIN
  CASE p_kind
    WHEN 'task' THEN
      SELECT jsonb_build_object('name', p.title, 'code', p.track_id, 'co', s.name, 'is', p.status) INTO v
        FROM public.mkt_projects p LEFT JOIN public.mkt_subsidiaries s ON s.id = p.subsidiary_id WHERE p.id = v_id AND p.deleted_at IS NULL;
    WHEN 'campaign' THEN
      SELECT jsonb_build_object('name', c.name, 'code', c.code, 'co', s.name, 'from', c.starts_on, 'until', c.ends_on) INTO v
        FROM public.mkt_campaigns c LEFT JOIN public.mkt_subsidiaries s ON s.id = c.subsidiary_id WHERE c.id = v_id AND c.deleted_at IS NULL;
    WHEN 'minutes' THEN
      SELECT jsonb_build_object('name', coalesce(nullif(btrim(m.title), ''), 'Minutes'), 'code', m.code, 'from', m.held_on) INTO v
        FROM public.mkt_minutes m WHERE m.id = v_id AND m.deleted_at IS NULL AND NOT m.intake;
    WHEN 'product' THEN
      -- 2990's are the ERP's, by their id there; another company's are written here.
      SELECT jsonb_build_object('name', coalesce(e.name, r.name), 'co', s.name, 'code', s.code) INTO v
        FROM public.mkt_subsidiaries s
        LEFT JOIN public.mkt_product_stories r ON r.subsidiary_id = s.id AND r.typed AND r.deleted_at IS NULL AND r.model_key = split_part(p_id, '/', 2)
        LEFT JOIN LATERAL (SELECT coalesce(nullif(btrim(x.name), ''), x.model_code) AS name FROM public.erp_product_models x
                            WHERE s.code = '2990' AND x.erp_company_id = 2 AND x.erp_id::text = split_part(p_id, '/', 2)) e ON true
       WHERE s.id = v_id AND coalesce(e.name, r.name) IS NOT NULL;
    WHEN 'file' THEN
      SELECT jsonb_strip_nulls(jsonb_build_object('name', f.name, 'co', s.name, 'mime', f.mime,
                                                  'pic', coalesce(f.preview, CASE WHEN f.mime LIKE 'image/%' AND f.size < 2000000 THEN f.path END))) INTO v
        FROM public.mkt_lib_files f JOIN public.mkt_lib_folders d ON d.id = f.folder_id LEFT JOIN public.mkt_subsidiaries s ON s.id = d.subsidiary_id
       WHERE f.id = v_id AND f.trashed_at IS NULL AND public.mkt_lib_way(f.folder_id) IS NOT NULL;
    WHEN 'folder' THEN
      SELECT jsonb_build_object('name', d.name, 'co', s.name) INTO v
        FROM public.mkt_lib_folders d LEFT JOIN public.mkt_subsidiaries s ON s.id = d.subsidiary_id WHERE d.id = v_id AND public.mkt_lib_way(d.id) IS NOT NULL;
    WHEN 'company' THEN
      SELECT jsonb_build_object('name', s.name, 'code', s.code) INTO v FROM public.mkt_subsidiaries s WHERE s.id = v_id AND s.active;
  END CASE;
  RETURN jsonb_build_object('k', p_kind, 'id', p_id) || coalesce(v, '{"gone": true}'::jsonb);
END
$fn$;

CREATE OR REPLACE FUNCTION public.mkt_things_in(p_text text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  RETURN coalesce((
    SELECT jsonb_agg(public.mkt_thing(x.m[1], x.m[2]))
      FROM (SELECT DISTINCT m FROM regexp_matches(coalesce(p_text, ''),
              '#\[(task|campaign|minutes|product|file|folder|company):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:/[^\]\s]{1,80})?)\]', 'g') m LIMIT 300) x), '[]'::jsonb);
END
$fn$;

CREATE OR REPLACE FUNCTION public.mkt_said(p_text text)
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_out text := p_text;
  t     jsonb;
BEGIN
  FOR t IN SELECT e FROM jsonb_array_elements(public.mkt_things_in(p_text)) e LOOP
    v_out := replace(v_out, format('#[%s:%s]', t ->> 'k', t ->> 'id'), '#' || coalesce(t ->> 'name', 'deleted'));
  END LOOP;
  RETURN v_out;
END
$fn$;

CREATE OR REPLACE FUNCTION public.mkt_find(p_q text DEFAULT '', p_kind text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_q     text := lower(btrim(regexp_replace(coalesce(p_q, ''), '\s+', ' ', 'g')));
  v_words text[] := string_to_array(nullif(v_q, ''), ' ');
  v_today date := (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.view'], 'Marketing is not open to your account.');
  RETURN coalesce((
    SELECT jsonb_agg(public.mkt_thing(o.k, o.id) ORDER BY o.first, o.over, o.turn, o.at DESC NULLS LAST, o.id)
      FROM (
        SELECT h.*, NOT starts_with(lower(h.name), v_q) AS first,
               -- Nothing typed, or every kind asked: a few of each, or the newest files would be all there is.
               row_number() OVER (PARTITION BY h.k ORDER BY NOT starts_with(lower(h.name), v_q), h.over, h.at DESC NULLS LAST, h.id) AS n
          FROM (
            SELECT 'task' AS k, 1 AS turn, p.id::text AS id, p.title AS name, p.track_id AS code, p.subsidiary_id AS sub, p.status IN ('done', 'cancelled') AS over, p.created_at AS at
              FROM public.mkt_projects p WHERE p.deleted_at IS NULL
            UNION ALL
            SELECT 'campaign', 2, c.id::text, c.name, c.code, c.subsidiary_id, c.ends_on < v_today, c.created_at FROM public.mkt_campaigns c WHERE c.deleted_at IS NULL
            UNION ALL
            SELECT 'minutes', 3, m.id::text, coalesce(nullif(btrim(m.title), ''), 'Minutes'), m.code, NULL, false, m.created_at FROM public.mkt_minutes m WHERE m.deleted_at IS NULL AND NOT m.intake
            UNION ALL
            SELECT 'product', 4, s.id::text || '/' || e.erp_id::text, coalesce(nullif(btrim(e.name), ''), e.model_code), e.model_code, s.id, NOT e.active, NULL
              FROM public.erp_product_models e JOIN public.mkt_subsidiaries s ON s.code = '2990' AND s.active
             WHERE e.erp_company_id = 2 AND e.removed_at IS NULL AND e.category IS DISTINCT FROM 'SERVICE'
            UNION ALL
            SELECT 'product', 4, r.subsidiary_id::text || '/' || r.model_key, r.name, NULL, r.subsidiary_id, NOT r.on_sale, r.created_at
              FROM public.mkt_product_stories r JOIN public.mkt_subsidiaries s ON s.id = r.subsidiary_id AND s.active WHERE r.typed AND r.deleted_at IS NULL
            UNION ALL
            SELECT 'folder', 5, d.id::text, d.name, NULL, l.sub, false, d.created_at FROM public.mkt_lib_live() l JOIN public.mkt_lib_folders d ON d.id = l.dir
            UNION ALL
            SELECT 'file', 6, f.id::text, f.name, NULL, l.sub, false, f.created_at FROM public.mkt_lib_live() l JOIN public.mkt_lib_files f ON f.folder_id = l.dir AND f.trashed_at IS NULL
            UNION ALL
            SELECT 'company', 7, s.id::text, s.name, s.code, NULL, NOT s.offered, NULL FROM public.mkt_subsidiaries s WHERE s.active) h
          LEFT JOIN public.mkt_subsidiaries co ON co.id = h.sub
         WHERE (p_kind IS NULL OR h.k = p_kind)
           AND (v_words IS NULL OR NOT EXISTS (SELECT 1 FROM unnest(v_words) w WHERE strpos(lower(concat_ws(' ', h.name, h.code, co.name, co.code)), w) = 0))) o
     WHERE o.n <= CASE WHEN p_kind IS NOT NULL THEN 30 WHEN v_words IS NULL THEN 2 ELSE 4 END), '[]'::jsonb);
END
$fn$;
COMMENT ON FUNCTION public.mkt_find(text, text) IS 'What may be attached to a message or a comment, by its name, ID or company (2026-12-28).';

-- ── They come along with what is read ───────────────────────────────────────────────────────────────

SELECT pg_temp.swap_check('public.mkt_chat_thread(text,bigint)',
  $q$RETURN jsonb_build_object('with', p_with, 'messages', v_msgs,$q$,
  $q$RETURN jsonb_build_object('with', p_with, 'messages', v_msgs, 'things', public.mkt_things_in((SELECT string_agg(e ->> 'body', ' ') FROM jsonb_array_elements(v_msgs) e)),$q$);
SELECT pg_temp.swap_check('public.mkt_chat_review_page(text,bigint)',
  $q$RETURN jsonb_build_object('messages', v_msgs,$q$,
  $q$RETURN jsonb_build_object('messages', v_msgs, 'things', public.mkt_things_in((SELECT string_agg(e ->> 'body', ' ') FROM jsonb_array_elements(v_msgs) e)),$q$);
SELECT pg_temp.swap_check('public.mkt_chat_send(text,text,uuid,jsonb)',
  $q$WHERE c.id = v_id;
  RETURN v_out;$q$,
  $q$WHERE c.id = v_id;
  RETURN v_out || jsonb_build_object('things', public.mkt_things_in(v_out ->> 'body'));$q$);
SELECT pg_temp.swap_check('public.mkt_talk_whole(jsonb)',
  $q$'user', v_me,$q$,
  $q$'user', v_me,
    'things', public.mkt_things_in((SELECT string_agg(s.body, ' ') FROM public.mkt_threads t JOIN public.mkt_thread_says s ON s.thread_id = t.id
                                     WHERE t.doc_id = v_doc AND s.deleted_at IS NULL AND strpos(s.body, '#[') > 0)),$q$);

-- ── The bell says their names ──────────────────────────────────────────────────────────────────�

SELECT pg_temp.swap_check('public.mkt_chat_send(text,text,uuid,jsonb)', $q$left(v_body, 400)$q$, $q$left(public.mkt_said(v_body), 400)$q$);
SELECT pg_temp.swap_check('public.mkt_talk_tell(uuid,jsonb,boolean)',
  $q$left(regexp_replace(s.body, '\s+', ' ', 'g'), 400)$q$, $q$left(regexp_replace(public.mkt_said(s.body), '\s+', ' ', 'g'), 400)$q$);

REVOKE ALL ON FUNCTION public.mkt_thing(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_things_in(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_said(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkt_find(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_thing(text, text), public.mkt_things_in(text), public.mkt_said(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.mkt_find(text, text) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
