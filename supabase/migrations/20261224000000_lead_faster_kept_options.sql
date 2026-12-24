-- LEAD VIEW LOADS FASTER, AND A CHANGED TEMPLATE STILL ANSWERS ITS OLD BUTTONS (2026-12-23).
--
-- 1. The user: "Lead 的加载速度有点慢". Two readers read whole tables on every visit: lead_ad_posts turned all of
--    crm_channel_events (74,000 deliveries) into text to find the 7,000 that name an ad (~0.6 s, Reply rules), and
--    lead_flows read all of lead_messages once per template (~0.3 s, Reply templates, Reply rules, Insight). An index for
--    each; neither function changes.
-- 2. The three Christmas templates' buttons were changed while customers still held the old ones: "Christmas Promo" and
--    "Option 1" then matched nothing and went to Customer Service; the user: "帮我改成中午你讲的". A message's `options`
--    (null = the template's own, as always) says what its answers lead to, in the order "Option 1" counts them.
--
-- PRODUCTION's lead_flow_question (md5 c7f1056c…, = mig 20261223100000's), two places swapped, each found once.

CREATE INDEX IF NOT EXISTS crm_channel_events_ads ON public.crm_channel_events (received_at DESC)
  WHERE payload::text LIKE '%ads_context_data%';
CREATE INDEX IF NOT EXISTS lead_messages_flow_name ON public.lead_messages (by_name, created_at) INCLUDE (contact_id)
  WHERE sender = 'flow';

ALTER TABLE public.lead_messages ADD COLUMN IF NOT EXISTS options jsonb;
COMMENT ON COLUMN public.lead_messages.options IS
  'What this question''s answers lead to, [{label, labelZh, next}], when its template was changed after it was sent; null = the template''s own buttons.';

DO $do$
DECLARE
  v_sig regprocedure := 'public.lead_flow_question(uuid, public.lead_flows, jsonb, text)'::regprocedure;
  v_old text[] := ARRAY[
$a$  v_done := CASE WHEN v_zh THEN v_done_zh ELSE v_done_en END;
$a$,
$b$      IF v_shown IS NULL THEN
$b$];
  v_new text[] := ARRAY[
$a$  v_done := CASE WHEN v_zh THEN v_done_zh ELSE v_done_en END;
  -- The question as it was sent, when its template was changed since (mig 20261224000000).
  SELECT m.options INTO v_kept FROM public.lead_messages m
   WHERE m.contact_id = p_contact AND m.sender = 'flow' AND jsonb_typeof(m.buttons) = 'array'
   ORDER BY m.created_at DESC, m.id DESC LIMIT 1;
  IF jsonb_typeof(v_kept) = 'array' THEN
    v_opts := v_kept;
  END IF;
$a$,
$b$      IF v_shown IS NULL OR jsonb_typeof(v_kept) = 'array' THEN
$b$];
  v_src text;
  v_def text;
  i integer;
BEGIN
  SELECT prosrc INTO v_src FROM pg_proc WHERE oid = v_sig;
  IF position('mig 20261224000000' IN v_src) > 0 THEN
    RETURN;
  END IF;
  IF md5(v_src) IS DISTINCT FROM 'c7f1056c5905cb2e866b53bfb09cf7f7' THEN
    RAISE EXCEPTION '%: not the body this migration was written against (md5 %) — compare it with production first', v_sig, md5(v_src);
  END IF;
  v_def := replace(pg_get_functiondef(v_sig), E'\n  v_done text;\n', E'\n  v_done text;\n  v_kept jsonb;\n');
  FOR i IN 1..2 LOOP
    IF (length(v_def) - length(replace(v_def, v_old[i], ''))) / length(v_old[i]) <> 1 THEN
      RAISE EXCEPTION '%: the text to swap (%) is not there exactly once', v_sig, i;
    END IF;
    v_def := replace(v_def, v_old[i], v_new[i]);
  END LOOP;
  EXECUTE v_def;
END
$do$;
