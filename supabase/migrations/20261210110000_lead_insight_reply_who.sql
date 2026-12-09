-- Lead View › Insight › Who replied first (2026-12-10 — the user, on "Template 9 chats": "我也想看这个template是哪个对话在用").
-- Each reply row also says WHICH conversation it is (`contactId`) and who sent that first reply (`byName` — the template's
-- name for a template, the person's for CS), so a click on Person / Template / AI Agent lists the chats.
-- Made from PRODUCTION's body (md5 faf1935b…, 2026-12-10): two statements swapped in place, nothing else moves;
-- CREATE OR REPLACE keeps its grants (authenticated, service_role) and DEFINER.

DO $mig$
DECLARE
  v_src text;
  v_def text;
  a1 text := $a$jsonb_build_object('brandId', c.brand_id, 'test', c.is_test, 'phone', c.phone IS NOT NULL, 'by', fo.by, 'secs', fo.secs)$a$;
  b1 text := $b$jsonb_build_object('brandId', c.brand_id, 'test', c.is_test, 'phone', c.phone IS NOT NULL, 'by', fo.by, 'secs', fo.secs, 'contactId', c.id, 'byName', fo.by_name)$b$;
  a2 text := $a$extract(epoch FROM o.created_at - fi.at)::integer AS secs$a$;
  b2 text := $b$extract(epoch FROM o.created_at - fi.at)::integer AS secs, o.by_name$b$;
BEGIN
  SELECT p.prosrc, pg_get_functiondef(p.oid) INTO v_src, v_def
    FROM pg_proc p WHERE p.oid = 'public.lead_insight_more(date, date)'::regprocedure;
  IF md5(v_src) <> 'faf1935b333d7183df2d9d5f3ad70684' THEN
    RAISE EXCEPTION 'lead_insight_more is not the body this migration was written from (md5 %)', md5(v_src);
  END IF;
  IF array_length(string_to_array(v_def, a1), 1) <> 2 OR array_length(string_to_array(v_def, a2), 1) <> 2 THEN
    RAISE EXCEPTION 'lead_insight_more: an anchor is not there exactly once';
  END IF;
  EXECUTE replace(replace(v_def, a1, b1), a2, b2);
END
$mig$;
