-- 20261231034000_marketing_library_folder_in_folder.sql
-- 2026-12-31 — Marketing › Library (the user, of Google Drive: "this need to do like file in file, like google drive can create a same. make sure ai still can read";
-- "set in library can right click to have option to open new folder"). Folders have stood in one another since 27 December, made one at a time and eight deep. Now a
-- folder of somebody's computer goes in as it stands there, with all the folders in it:
--   mkt_lib_folders_make(uuid,uuid,jsonb)   NEW   up to 500 folders in one go, each by the names down to it; one that is there by that name already is that one
-- and folders go as deep as a computer's do — 20, as deep as mkt_lib_way() follows them (was 8). By one statement swapped (pg_temp.swap_check — whitespace-blind, exactly
-- once) in production's bodies (md5(prosrc) without \r, read 2026-12-31):
--   mkt_lib_folder_new(uuid,uuid,text)   792dd9a6239b9e13b75f62a9f2300de7
--   mkt_lib_put_in(jsonb)                0eed4ccc06aad16dbe83c3cb6da0ccf1
-- What an AI reads does not ask how deep a file lies (mkt_lib_live follows every folder): nothing of it changes.
-- Safe to run twice. PGlite: tests/member-sql/validate-marketing-folder-in-folder.mjs.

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

SELECT pg_temp.swap_check('public.mkt_lib_folder_new(uuid,uuid,text)',
  $old$IF cardinality(v_way) >= 8 THEN
      RAISE EXCEPTION 'Folders go 8 deep at most.' USING ERRCODE = '22023';$old$,
  $new$IF cardinality(v_way) >= 20 THEN
      RAISE EXCEPTION 'Folders go 20 deep at most.' USING ERRCODE = '22023';$new$);
SELECT pg_temp.swap_check('public.mkt_lib_put_in(jsonb)',
  $old$IF cardinality(v_way) + v_deep > 8 THEN
      RAISE EXCEPTION 'Folders go 8 deep at most.' USING ERRCODE = '22023';$old$,
  $new$IF cardinality(v_way) + v_deep > 20 THEN
      RAISE EXCEPTION 'Folders go 20 deep at most.' USING ERRCODE = '22023';$new$);

-- `p_ways`: the names down to each folder — [["Sofa"], ["Sofa","2026"], …] —, one after the one it stands in. It answers each in that order. Asked once more, because the
-- answer was lost: the same folders.
CREATE OR REPLACE FUNCTION public.mkt_lib_folders_make(p_sub uuid, p_parent uuid, p_ways jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sub  uuid := p_sub;
  v_way  uuid[] := '{}';
  v_x    jsonb;
  v_name text;
  v_up   uuid;
  v_n    integer;
  v_made integer := 0;
  v_ids  jsonb := '{}'::jsonb;
  v_out  jsonb := '[]'::jsonb;
  v_d    public.mkt_lib_folders;
BEGIN
  PERFORM public.mkt_need(ARRAY['marketing.edit'], 'Adding to the Library is not open to your account.');
  IF jsonb_typeof(p_ways) IS DISTINCT FROM 'array' OR jsonb_array_length(p_ways) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'Up to 500 folders at a time.' USING ERRCODE = '22023';
  END IF;
  -- As one is made alone (mkt_lib_folder_new).
  PERFORM pg_advisory_xact_lock(hashtext('mkt_lib_folders'));
  PERFORM public.mkt_lib_purge();
  IF p_parent IS NOT NULL THEN
    v_way := public.mkt_lib_way(p_parent);
    IF v_way IS NULL THEN
      RAISE EXCEPTION 'That folder is not there any more.' USING ERRCODE = 'P0002';
    END IF;
    SELECT d.subsidiary_id INTO v_sub FROM public.mkt_lib_folders d WHERE d.id = p_parent;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.mkt_subsidiaries s WHERE s.id = v_sub AND s.active) THEN
    RAISE EXCEPTION 'That company is not there any more.' USING ERRCODE = 'P0002';
  END IF;
  FOR v_x IN SELECT x.v FROM jsonb_array_elements(p_ways) WITH ORDINALITY AS x(v, n) ORDER BY x.n LOOP
    IF jsonb_typeof(v_x) IS DISTINCT FROM 'array' OR jsonb_array_length(v_x) = 0 THEN
      RAISE EXCEPTION 'A folder has a name.' USING ERRCODE = '22023';
    END IF;
    v_n := jsonb_array_length(v_x);
    IF cardinality(v_way) + v_n > 20 THEN
      RAISE EXCEPTION 'Folders go 20 deep at most.' USING ERRCODE = '22023';
    END IF;
    v_up := p_parent;
    IF v_n > 1 THEN
      v_up := (v_ids ->> (v_x - (v_n - 1))::text)::uuid;
      IF v_up IS NULL THEN
        RAISE EXCEPTION 'A folder comes after the one it stands in.' USING ERRCODE = '22023';
      END IF;
    END IF;
    v_name := btrim(regexp_replace(coalesce(v_x ->> (v_n - 1), ''), '\s+', ' ', 'g'));
    IF length(v_name) NOT BETWEEN 1 AND 60 THEN
      RAISE EXCEPTION 'A folder''s name has at most 60 characters.' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO v_d FROM public.mkt_lib_folders d
     WHERE d.subsidiary_id = v_sub AND d.parent_id IS NOT DISTINCT FROM v_up AND d.trashed_at IS NULL AND lower(btrim(d.name)) = lower(v_name)
     ORDER BY d.created_at, d.id LIMIT 1;
    IF NOT FOUND THEN
      SELECT count(*)::integer INTO v_n FROM public.mkt_lib_folders d WHERE d.subsidiary_id = v_sub AND d.parent_id IS NOT DISTINCT FROM v_up;
      INSERT INTO public.mkt_lib_folders (subsidiary_id, parent_id, name, color, created_by, created_at)
      VALUES (v_sub, v_up, v_name,
              coalesce((SELECT u.hue FROM public.mkt_lib_usual_set() u WHERE lower(u.called) = lower(v_name)),
                       format('oklch(0.62 0.13 %s)', (ARRAY[85, 175, 320, 215, 110, 285, 40, 250])[1 + v_n % 8])),
              -- Made in one breath, they stand in the order they were given.
              auth.uid(), now() + v_made * interval '1 microsecond')
      RETURNING * INTO v_d;
      v_made := v_made + 1;
    END IF;
    v_ids := v_ids || jsonb_build_object(v_x::text, v_d.id);
    v_out := v_out || jsonb_build_object('id', v_d.id, 'name', v_d.name, 'color', v_d.color, 'sub', v_d.subsidiary_id, 'parent', v_d.parent_id);
  END LOOP;
  RETURN jsonb_build_object('folders', v_out);
END
$$;
COMMENT ON FUNCTION public.mkt_lib_folders_make(uuid, uuid, jsonb) IS 'Marketing Library: a folder of a computer with the folders in it, made in one go — Marketing · Edit.';

REVOKE ALL ON FUNCTION public.mkt_lib_folders_make(uuid, uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_lib_folders_make(uuid, uuid, jsonb) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
