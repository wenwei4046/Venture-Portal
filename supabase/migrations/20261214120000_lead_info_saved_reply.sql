-- GENERAL INFO IS A SAVED REPLY (2026-12-14 — the user: "不要写note 字眼出来", "做成跟截图1 一样，容易自定义",
-- "link 要呈现出来", Meta Business Suite's "Create saved reply" beside it).
--
-- A card becomes a shortcut (its code), one message (its note) and pictures. Only the pictures are new: `files`, the
-- shape a reply template's step keeps ([{path, name, mime, size}], under chat/tpl/ in lead-media), ten at most. The
-- Inbox copies one into the conversation's own folder before it sends it, as Forward does.
--
-- lead_info and lead_save_info are production's, changed in place and md5-guarded. A page opened before this deploy
-- sends no `files`: the card keeps the ones it has.

ALTER TABLE public.lead_info_cards ADD COLUMN IF NOT EXISTS files jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.lead_info_cards DROP CONSTRAINT IF EXISTS lead_info_cards_files_check;
ALTER TABLE public.lead_info_cards ADD CONSTRAINT lead_info_cards_files_check
  CHECK (jsonb_typeof(files) = 'array' AND jsonb_array_length(files) <= 10);

DO $mig$
DECLARE
  v_read CONSTANT regprocedure := 'public.lead_info()'::regprocedure;
  v_save CONSTANT regprocedure := 'public.lead_save_info(jsonb)'::regprocedure;
  v_def text;
  v_pair text[];
  v_swaps CONSTANT text[] := ARRAY[
    -- What is declared.
    $a$  v_fields jsonb;
$a$, $b$  v_fields jsonb;
  v_files jsonb;
$b$,
    -- Read and checked after the fields, once the card's id is known.
    $a$    v_keep_cards := v_keep_cards || coalesce(v_id, '00000000-0000-0000-0000-000000000000'::uuid);
$a$, $b$    v_keep_cards := v_keep_cards || coalesce(v_id, '00000000-0000-0000-0000-000000000000'::uuid);
    -- Its pictures (mig 20261214120000); an older page sends none of them, and what is there stays.
    IF jsonb_typeof(r->'files') = 'array' THEN
      IF jsonb_array_length(r->'files') > 10 OR EXISTS (SELECT 1 FROM jsonb_array_elements(r->'files') x
           WHERE coalesce(x->>'path', '') !~ '^chat/tpl/[0-9a-f-]{36}/[^/]{1,200}$') THEN
        RAISE EXCEPTION 'A card takes ten pictures at most, added on this page.' USING ERRCODE = '22023';
      END IF;
      v_files := coalesce((SELECT jsonb_agg(jsonb_build_object('path', x->>'path', 'name', left(coalesce(x->>'name', ''), 200),
                   'mime', left(coalesce(x->>'mime', ''), 120), 'size', CASE WHEN jsonb_typeof(x->'size') = 'number' THEN x->'size' ELSE '0'::jsonb END) ORDER BY n)
                   FROM jsonb_array_elements(r->'files') WITH ORDINALITY t(x, n)), '[]'::jsonb);
    ELSE
      v_files := coalesce((SELECT c.files FROM public.lead_info_cards c WHERE c.id = v_id), '[]'::jsonb);
    END IF;
$b$,
    $a$'note', left(coalesce(r->>'note', ''), 2000), 'fields', v_fields,
$a$, $b$'note', left(coalesce(r->>'note', ''), 2000), 'fields', v_fields, 'files', v_files,
$b$,
    $a$valid_from, valid_until, note, fields, uses, sort_order, updated_by_name)$a$,
    $b$valid_from, valid_until, note, fields, files, uses, sort_order, updated_by_name)$b$,
    $a$r->>'note', r->'fields', ARRAY(SELECT jsonb_array_elements_text(r->'uses')), (r->>'ord')::integer, v_actor);$a$,
    $b$r->>'note', r->'fields', r->'files', ARRAY(SELECT jsonb_array_elements_text(r->'uses')), (r->>'ord')::integer, v_actor);$b$,
    $a$             fields = r->'fields', uses =$a$, $b$             fields = r->'fields', files = r->'files', uses =$b$,
    $a$x.note, x.fields, x.uses, x.sort_order)$a$, $b$x.note, x.fields, x.files, x.uses, x.sort_order)$b$,
    $a$r->>'note', r->'fields', ARRAY(SELECT jsonb_array_elements_text(r->'uses')), (r->>'ord')::integer);$a$,
    $b$r->>'note', r->'fields', r->'files', ARRAY(SELECT jsonb_array_elements_text(r->'uses')), (r->>'ord')::integer);$b$
  ];
BEGIN
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid = v_read) <> 'd07881fbafa30963f2787cfcf7e33ceb'
     OR (SELECT md5(prosrc) FROM pg_proc WHERE oid = v_save) <> 'd958259d9da149a68233beebfb30605e' THEN
    RAISE EXCEPTION 'lead_info / lead_save_info are not the bodies this migration was written against';
  END IF;
  v_def := pg_get_functiondef(v_read);
  IF (length(v_def) - length(replace(v_def, $a$'fields', x.fields,$a$, ''))) <> length($a$'fields', x.fields,$a$) THEN
    RAISE EXCEPTION 'lead_info: the text to change is not there exactly once';
  END IF;
  EXECUTE replace(v_def, $a$'fields', x.fields,$a$, $b$'fields', x.fields, 'files', x.files,$b$);

  v_def := pg_get_functiondef(v_save);
  FOR i IN 1 .. cardinality(v_swaps) / 2 LOOP
    v_pair := v_swaps[i * 2 - 1 : i * 2];
    IF (length(v_def) - length(replace(v_def, v_pair[1], ''))) <> length(v_pair[1]) THEN
      RAISE EXCEPTION 'lead_save_info: change % is not there exactly once', i;
    END IF;
    v_def := replace(v_def, v_pair[1], v_pair[2]);
  END LOOP;
  EXECUTE v_def;
END
$mig$;
