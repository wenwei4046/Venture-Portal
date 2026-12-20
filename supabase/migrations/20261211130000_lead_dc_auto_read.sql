-- Lead View › Data Center: the AI reads every file, as text, by outlet (2026-12-11 — the user: "AI 能读更多吗？…
-- 在Data center 是不是可以让他们自行加branch？但只限制在已有的branch … AI agent 自动读knowledge可以吗？就是只要我的
-- data center 上传了文件AI agent 就自动读", "因为data center到时会上传价格表，产品catalogue", then "开始做，直接上线").
--
-- 1. A file's words, read once. The server reads each uploaded file into text (a PDF's words page by page, a
--    spreadsheet's sheets, a Word file, a note) and keeps it on the file: `content` (the column web links already use),
--    `pages_read`, `check_error`, `checked_at`, and `text_ver` — the version it was read from, so a replaced file is read
--    again. `lead_file_text` keeps it (Lead View · Manage on the Data Center or AI Agent, or the service role answering a
--    webhook); `lead_file_texts` hands it to the agent (Lead View · View).
-- 2. Outlets. A folder or a file may be for some of its brand's outlets (`outlet_ids`, empty = every outlet); a file
--    takes its own, else its nearest folder's. The agent answering a chat of an outlet reads the files for every outlet
--    and that outlet's. `lead_set_data_outlets` sets them (Lead View · Manage, the Data Center's page) — only outlets
--    of the item's brand; Shared has no outlets.
-- 3. Read without picking: no schema change — the agent reads every file of its brand's folder and Shared, and
--    AI Agent › Knowledge switches one off with a paused pick (lib/leads/data-center.ts `autoReads`).
--
-- lead_data_file_json (md5 201582f1…) and lead_data_folders (md5 a74ed658…) are PRODUCTION's bodies with keys added,
-- each swap found exactly once.

ALTER TABLE public.lead_data_files ADD COLUMN IF NOT EXISTS outlet_ids uuid[] NOT NULL DEFAULT '{}';
ALTER TABLE public.lead_data_files ADD COLUMN IF NOT EXISTS text_ver integer;
ALTER TABLE public.lead_data_folders ADD COLUMN IF NOT EXISTS outlet_ids uuid[] NOT NULL DEFAULT '{}';

CREATE OR REPLACE FUNCTION pg_temp.swap(p_sig text, p_md5 text, p_mark text, p_old text, p_new text)
RETURNS void
LANGUAGE plpgsql
AS $s$
DECLARE
  v_oid oid := p_sig::regprocedure;
  v_src text;
  v_def text;
BEGIN
  SELECT prosrc INTO v_src FROM pg_proc WHERE oid = v_oid;
  IF position(p_mark IN v_src) > 0 THEN
    RETURN;
  END IF;
  IF md5(v_src) IS DISTINCT FROM p_md5 THEN
    RAISE EXCEPTION '%: not the body this migration was written against (md5 %) — compare it with production first', p_sig, md5(v_src);
  END IF;
  v_def := pg_get_functiondef(v_oid);
  IF (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old) <> 1 THEN
    RAISE EXCEPTION '%: the text to swap is not there exactly once', p_sig;
  END IF;
  EXECUTE replace(v_def, p_old, p_new);
END
$s$;

SELECT pg_temp.swap('public.lead_data_file_json(public.lead_data_files)', '201582f1728d71b292d273d2ea51eb46', '''textVer''',
  $$'hasContent', f.content <> '', 'checkError', f.check_error,$$,
  $$'hasContent', f.content <> '', 'checkError', f.check_error, 'textVer', f.text_ver, 'outletIds', to_jsonb(f.outlet_ids),$$);

SELECT pg_temp.swap('public.lead_data_folders()', 'a74ed658f71494c1c9f18c84fd69254d', '''outletIds''',
  $$'color', d.color, 'updatedAt', d.updated_at)$$,
  $$'color', d.color, 'updatedAt', d.updated_at, 'outletIds', to_jsonb(d.outlet_ids))$$);

-- ── A file's words, kept ──

-- The words the server read from a file's version p_ver (p_error '' = read). Nothing is kept when the file was
-- replaced since (its version moved on): that version is read in its turn.
CREATE OR REPLACE FUNCTION public.lead_file_text(p_id uuid, p_ver integer, p_content text, p_pages integer, p_error text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.lead_need(ARRAY['leads.manage'], 'The Data Center needs Lead View · Manage.');
  -- The signed-in path asks the page; the webhook's service role (the AI answering by itself) has none to ask.
  IF coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', nullif(current_setting('request.jwt.claim.role', true), ''), '') <> 'service_role' THEN
    PERFORM public.tab_write_guard(ARRAY['/leads/knowledge'], ARRAY['leads.manage']);
  END IF;
  UPDATE public.lead_data_files
     SET content = CASE WHEN coalesce(p_error, '') = '' THEN left(coalesce(p_content, ''), 600000) ELSE '' END,
         pages_read = CASE WHEN coalesce(p_error, '') = '' THEN greatest(0, least(5000, coalesce(p_pages, 1))) ELSE 0 END,
         check_error = left(coalesce(p_error, ''), 300), checked_at = now(), text_ver = p_ver
   WHERE id = p_id AND kind = 'file' AND ver = p_ver AND deleted_at IS NULL;
END
$$;

-- The words kept for these files, with the version they were read from.
CREATE OR REPLACE FUNCTION public.lead_file_texts(p_ids uuid[])
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.lead_need(ARRAY['leads.view'], 'Lead View needs Lead View · View.');
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id', f.id, 'ver', f.ver, 'textVer', f.text_ver, 'content', f.content, 'path', f.path, 'name', f.name, 'mime', f.mime,
                     'pages', f.pages_read, 'error', f.check_error))
                     FROM public.lead_data_files f WHERE f.id = ANY (p_ids) AND f.kind = 'file' AND f.deleted_at IS NULL), '[]'::jsonb);
END
$$;

-- ── Outlets on a folder or a file ──

CREATE OR REPLACE FUNCTION public.lead_set_data_outlets(p_kind text, p_id uuid, p_outlets uuid[])
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_brand uuid;
  v_list uuid[] := ARRAY(SELECT DISTINCT x FROM unnest(coalesce(p_outlets, '{}'::uuid[])) x WHERE x IS NOT NULL ORDER BY x);
BEGIN
  PERFORM public.lead_need(ARRAY['leads.manage'], 'The Data Center needs Lead View · Manage.');
  IF p_kind = 'folder' THEN
    SELECT brand_id INTO v_brand FROM public.lead_data_folders WHERE id = p_id;
  ELSIF p_kind = 'file' THEN
    SELECT brand_id INTO v_brand FROM public.lead_data_files WHERE id = p_id AND kind = 'file' AND deleted_at IS NULL;
  ELSE
    RAISE EXCEPTION 'Outlets go on a folder or a file.' USING ERRCODE = '22023';
  END IF;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That is gone.' USING ERRCODE = 'P0002';
  END IF;
  IF cardinality(v_list) > 0 AND v_brand IS NULL THEN
    RAISE EXCEPTION 'Shared is for every brand — it has no outlets.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(v_list) x
              WHERE NOT EXISTS (SELECT 1 FROM public.lead_outlets o WHERE o.id = x AND o.brand_id = v_brand AND o.deleted_at IS NULL)) THEN
    RAISE EXCEPTION 'Pick outlets of this brand — that one is not.' USING ERRCODE = '22023';
  END IF;
  IF p_kind = 'folder' THEN
    UPDATE public.lead_data_folders SET outlet_ids = v_list, updated_by_name = public.lead_actor_name(), updated_at = now()
     WHERE id = p_id AND outlet_ids IS DISTINCT FROM v_list;
  ELSE
    UPDATE public.lead_data_files SET outlet_ids = v_list, updated_by_name = public.lead_actor_name(), updated_at = now()
     WHERE id = p_id AND outlet_ids IS DISTINCT FROM v_list;
  END IF;
END
$$;

REVOKE ALL ON FUNCTION public.lead_file_text(uuid, integer, text, integer, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.lead_file_texts(uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.lead_set_data_outlets(text, uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lead_file_text(uuid, integer, text, integer, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.lead_file_texts(uuid[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.lead_set_data_outlets(text, uuid, uuid[]) TO authenticated;

NOTIFY pgrst, 'reload schema';
