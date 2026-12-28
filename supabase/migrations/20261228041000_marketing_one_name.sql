-- 20261228041000_marketing_one_name.sql
-- 2026-12-28 — Marketing View v2, after Loo's live test (his B10): "我的名字有三种写法：Loo、Wen Wei、Loo Wen Wei。请统一，用哪一个先问我。" Asked, he said:
-- Loo.
--
-- What he is called is neither his first name (WEN WEI) nor the whole of it, and nothing could say so. Now People can, for anybody:
--   hr_staff_costs.preferred_name   Preferred Name, beside First Name and Last Name on the person's page. HR's to write, and empty for most.
--   mkt_called(preferred, first, full)   THE name Marketing writes for somebody: the preferred one, else the first name, else the first word of
--                                   the full one. A plain expression (the planner writes it out in place), so a list asks nothing per row.
--   mkt_me_called()                 one's own, for the menu and the pages one is on: `called`, as everybody reads it, and `preferred`.
-- Every function of Marketing that put a name together by itself asks that rule from now on: from People (first name, else first word), and
-- from the login ("LOO WEN WEI changed these minutes since you opened them") — a login nobody's record names keeps its own.
-- Payslips, claims, invoices and People itself go on writing the full name.
--
-- And his own: Loo in People, and on the lines already written down as WEN WEI, whose they are is not touched.
--
-- By patterns swapped (pg_temp.name_by_rule — as many as counted, or nothing) in production's bodies (md5(prosrc) without \r, read 2026-12-28):
--   mkt_bill_confirm(date,uuid[],jsonb)                     f9a25071eda869166eb26ea1cd799554
--   mkt_board_rows(date,date)                               6271e1abfd1858edd220bcd53deec63d
--   mkt_chat_list()                                         28146524321776d0e055e2008ba05dad
--   mkt_chat_review_log()                                   60b90b7d4fee6ead01e2866a0afd6329
--   mkt_chat_review_page(text,bigint)                       b8bd214f3356edd48f38b4d16ddba1d1
--   mkt_chat_send(text,text,uuid,jsonb)                     70e2536b962d88a80b4573a61ed9bd51
--   mkt_chat_thread(text,bigint)                            84154823cf66c47d3b08d5e90d0bc47f
--   mkt_flow_save(uuid,integer,jsonb,boolean,uuid)          9e9416086c2a4737412990a3af817cd4
--   mkt_gone(uuid[])                                        f7057abcdaaf231ef310a7cd958ed981
--   mkt_left_since(date)                                    707cbbe1c962bee4abf670237e2644f0
--   mkt_minutes_delete(uuid,integer)                        9d964ddaf619fed45d0fdece3fe38dae
--   mkt_minutes_discard(uuid,integer)                       0ad3aaf5efc13ea9fb504c477c187793
--   mkt_minutes_fill(uuid,integer,jsonb)                    5f6ddfa1f21a646320da838d0369ad81
--   mkt_minutes_finish(uuid,integer,jsonb)                  0164dd8e8cab55963f409ed383503ac2
--   mkt_minutes_form_save(uuid,integer,jsonb,boolean,uuid)  c9547f37fb0e596ea5dd3478540e0b57
--   mkt_minutes_list()                                      cebff2b636174e72e8ae9419630caf7d
--   mkt_minutes_publish(uuid,integer)                       a42c05fc50b531cc8cd3513f7a221785
--   mkt_minutes_save(uuid,integer,jsonb)                    f66575a6e668b06b6815fa9e19122f5e
--   mkt_minutes_send(uuid,integer)                          b0fd4f6816979ee5eeadeee55831c1a4
--   mkt_minutes_sign_own(uuid,integer)                      d7a2e897df6a455585183afc2f16fe30
--   mkt_minutes_templates()                                 f162ffee06bc43adc134a54d3472421c
--   mkt_minutes_write(uuid,integer,jsonb)                   767b11da28c801cbfdfd21c58e833795
--   mkt_pack_save(uuid,integer,jsonb,boolean,uuid)          70c2a74c75ffeb45017ce7a7f42ff8c2
--   mkt_product_delete(uuid,integer)                        2d1335a3e9060096f19270e04b43cc7c
--   mkt_product_project_rows(text)                          5fec92defd339370839c63083d8fa01b
--   mkt_product_publish(uuid,integer)                       3425922c25da97fc1b327b447026b71f
--   mkt_product_save(uuid,integer,jsonb)                    e32a505879e4e9e13d411eced8ba8c57
--   mkt_products()                                          83dc6f5db8dac6d5f6a937b367874e4d
--   mkt_project_rows(text)                                  7f308d38ea01af19c1e47664ddca6446
--   mkt_quote_accept(uuid,integer)                          556b07e2864dfca6f1518a663f278d8d
--   mkt_quote_delete(uuid,integer)                          7cfbadf0d5d2aca7d90269981e87da46
--   mkt_quote_save(uuid,integer,jsonb)                      ed46736b7aa2b66f956ba60f9dccdd75
--   mkt_quote_send(uuid,integer)                            7b7ba4478689ae8461ba570772bb03be
--   mkt_replace_people()                                    d819e6bba3cb6aceab5781907c838138
--   mkt_replace_places(uuid)                                463ae545cd9701599b496bd2733ac2e6
--   mkt_roster()                                            e464d070975beff098e2e841b4068073
--   mkt_sold_hold(uuid,integer)                             d3a221f7ebb7fc9449e71731540866a2
--   mkt_staff_first(uuid)                                   ce937a396ab410107c246d0a97c0ab1e
--   mkt_staff_name(uuid)                                    8d5a8d77862f0a9672ae9f03885ca049
--   mkt_workflow_delete(uuid,integer)                       ceffd1255d107dae5130a19d99be7d6b
--   mkt_workflow_publish(uuid,integer)                      dfe1d5839021ceb46f98e5ce42ed7c51
--   mkt_workflow_save(uuid,integer,jsonb)                   0e8d49862097c5124b41686edf95084a
--   mkt_workflows()                                         5237730193be4097a75bee6fdaab871b
-- Safe to run twice.
-- PGlite: tests/member-sql/validate-marketing-one-name.mjs.

BEGIN;

-- ── What somebody wants to be called ──────────────────────────────────────────────────────────────

ALTER TABLE public.hr_staff_costs ADD COLUMN IF NOT EXISTS preferred_name text;
ALTER TABLE public.hr_staff_costs DROP CONSTRAINT IF EXISTS hr_staff_costs_preferred_name_check;
ALTER TABLE public.hr_staff_costs ADD CONSTRAINT hr_staff_costs_preferred_name_check
  CHECK (preferred_name IS NULL OR (btrim(preferred_name) <> '' AND length(preferred_name) <= 40));
GRANT SELECT (preferred_name) ON public.hr_staff_costs TO authenticated;

-- ── The one rule ──────────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.mkt_called(p_preferred text, p_first text, p_full text)
RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $fn$
  SELECT coalesce(nullif(btrim(p_preferred), ''), nullif(btrim(p_first), ''), split_part(btrim(p_full), ' ', 1))
$fn$;
REVOKE ALL ON FUNCTION public.mkt_called(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mkt_called(text, text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.mkt_me_called()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  -- The caller's own and nobody else's, so there is nothing to ask first.
  RETURN CASE WHEN auth.uid() IS NOT NULL THEN jsonb_build_object('called', public.mkt_own_name(),
    'preferred', (SELECT nullif(btrim(s.preferred_name), '') FROM public.hr_staff_costs s WHERE s.user_id = auth.uid())) END;
END
$fn$;
REVOKE ALL ON FUNCTION public.mkt_me_called() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mkt_me_called() TO authenticated, service_role;

-- ── Whoever put a name together by themselves asks it ─────────────────────────────────────────────

CREATE OR REPLACE FUNCTION pg_temp.name_by_rule(p_fn text, p_people integer, p_login integer)
RETURNS void
LANGUAGE plpgsql AS $fn$
DECLARE
  v_sig    regprocedure := p_fn::regprocedure;
  v_src    text := (SELECT prosrc FROM pg_proc WHERE oid = v_sig);
  -- People's first name, else the first word of the full one: closed there, or going on to the login's.
  v_people constant text := $re$coalesce\(nullif\(btrim\((\w+)\.first_name\), ''\), split_part\(btrim\(\1\.employee_name\), ' ', 1\)$re$;
  -- The login's own.
  v_login  constant text := $re$\(SELECT u\.name FROM public\.users u WHERE u\.id = ([a-z_.]+)\)$re$;
  v_n1     integer := (SELECT count(*) FROM regexp_matches(v_src, v_people, 'g'));
  v_n2     integer := (SELECT count(*) FROM regexp_matches(v_src, v_login, 'g'));
BEGIN
  IF v_n1 + v_n2 = 0 AND strpos(v_src, 'public.mkt_called(') > 0 THEN
    RETURN;  -- it asks already
  END IF;
  IF v_n1 <> p_people OR v_n2 <> p_login THEN
    RAISE EXCEPTION '%: % and % names of its own, not % and % — production changed since this migration was written', v_sig, v_n1, v_n2, p_people, p_login;
  END IF;
  EXECUTE regexp_replace(regexp_replace(regexp_replace(pg_get_functiondef(v_sig),
    v_people || '\)', 'public.mkt_called(\1.preferred_name, \1.first_name, \1.employee_name)', 'g'),
    v_people, 'coalesce(public.mkt_called(\1.preferred_name, \1.first_name, \1.employee_name)', 'g'),
    v_login, '(SELECT coalesce(public.mkt_called(hs.preferred_name, hs.first_name, hs.employee_name), nullif(btrim(u.name), '''')) '
             || 'FROM public.users u LEFT JOIN public.hr_staff_costs hs ON hs.user_id = u.id WHERE u.id = \1)', 'g');
END
$fn$;

-- The function, how many of People's it has, how many of the login's.
SELECT pg_temp.name_by_rule(x.fn, x.people, x.login) FROM (VALUES
  ('public.mkt_bill_confirm(date,uuid[],jsonb)', 0, 1),
  ('public.mkt_board_rows(date,date)', 1, 0),
  ('public.mkt_chat_list()', 1, 0),
  ('public.mkt_chat_review_log()', 1, 0),
  ('public.mkt_chat_review_page(text,bigint)', 1, 0),
  ('public.mkt_chat_send(text,text,uuid,jsonb)', 1, 0),
  ('public.mkt_chat_thread(text,bigint)', 1, 0),
  ('public.mkt_flow_save(uuid,integer,jsonb,boolean,uuid)', 0, 1),
  ('public.mkt_gone(uuid[])', 1, 0),
  ('public.mkt_left_since(date)', 1, 0),
  ('public.mkt_minutes_delete(uuid,integer)', 0, 1),
  ('public.mkt_minutes_discard(uuid,integer)', 0, 1),
  ('public.mkt_minutes_fill(uuid,integer,jsonb)', 0, 1),
  ('public.mkt_minutes_finish(uuid,integer,jsonb)', 0, 1),
  ('public.mkt_minutes_form_save(uuid,integer,jsonb,boolean,uuid)', 0, 1),
  ('public.mkt_minutes_list()', 3, 0),
  ('public.mkt_minutes_publish(uuid,integer)', 0, 1),
  ('public.mkt_minutes_save(uuid,integer,jsonb)', 0, 1),
  ('public.mkt_minutes_send(uuid,integer)', 0, 1),
  ('public.mkt_minutes_sign_own(uuid,integer)', 0, 1),
  ('public.mkt_minutes_templates()', 0, 2),
  ('public.mkt_minutes_write(uuid,integer,jsonb)', 0, 1),
  ('public.mkt_pack_save(uuid,integer,jsonb,boolean,uuid)', 0, 1),
  ('public.mkt_product_delete(uuid,integer)', 0, 1),
  ('public.mkt_product_project_rows(text)', 0, 1),
  ('public.mkt_product_publish(uuid,integer)', 0, 1),
  ('public.mkt_product_save(uuid,integer,jsonb)', 0, 1),
  ('public.mkt_products()', 0, 2),
  ('public.mkt_project_rows(text)', 0, 2),
  ('public.mkt_quote_accept(uuid,integer)', 0, 1),
  ('public.mkt_quote_delete(uuid,integer)', 0, 1),
  ('public.mkt_quote_save(uuid,integer,jsonb)', 0, 1),
  ('public.mkt_quote_send(uuid,integer)', 0, 1),
  ('public.mkt_replace_people()', 1, 0),
  ('public.mkt_replace_places(uuid)', 1, 0),
  ('public.mkt_roster()', 1, 0),
  ('public.mkt_sold_hold(uuid,integer)', 0, 1),
  ('public.mkt_staff_first(uuid)', 1, 0),
  ('public.mkt_staff_name(uuid)', 1, 0),
  ('public.mkt_workflow_delete(uuid,integer)', 0, 1),
  ('public.mkt_workflow_publish(uuid,integer)', 0, 1),
  ('public.mkt_workflow_save(uuid,integer,jsonb)', 0, 1),
  ('public.mkt_workflows()', 0, 2)
) x(fn, people, login);

-- ── His own ───────────────────────────────────────────────────────────────────────────────────────

DO $do$
DECLARE
  v_him uuid;  -- his login
  r     record;
BEGIN
  UPDATE public.hr_staff_costs SET preferred_name = 'Loo'
   WHERE employee_name = 'LOO WEN WEI' AND first_name = 'WEN WEI' AND status = 'active' AND preferred_name IS NULL
  RETURNING user_id INTO v_him;
  IF v_him IS NULL THEN
    RETURN;  -- not here, or done
  END IF;
  -- Where a name is written down beside whose login did it: "WEN WEI", "WEN WEI for JOEY".
  FOR r IN SELECT * FROM (VALUES ('mkt_events', 'actor_name', 'actor_user'), ('mkt_thread_says', 'by_name', 'created_by'), ('mkt_task_files', 'by_name', 'created_by'),
      ('mkt_lib_files', 'by_name', 'created_by'), ('mkt_campaigns', 'by_name', 'created_by'), ('mkt_campaign_files', 'by_name', 'created_by'),
      ('mkt_sold', 'by_name', 'created_by'), ('mkt_product_stories', 'by_name', 'updated_by')) x(t, name, who)
  LOOP
    EXECUTE format('UPDATE public.%I SET %I = regexp_replace(%I, %L, %L) WHERE %I = $1 AND %I ~ %L', r.t, r.name, r.name, '^WEN WEI\M', 'Loo', r.who, r.name, '^WEN WEI\M') USING v_him;
  END LOOP;
  -- A file handed in with a stage keeps the name alone; nobody else is called that.
  UPDATE public.mkt_stages s
     SET work = jsonb_set(s.work, '{files}', (
           SELECT jsonb_agg(CASE WHEN f.v ->> 'by' ~ '^WEN WEI\M' THEN jsonb_set(f.v, '{by}', to_jsonb(regexp_replace(f.v ->> 'by', '^WEN WEI\M', 'Loo'))) ELSE f.v END ORDER BY f.n)
             FROM jsonb_array_elements(s.work -> 'files') WITH ORDINALITY f(v, n)))
   WHERE CASE WHEN jsonb_typeof(s.work -> 'files') = 'array' THEN EXISTS (SELECT 1 FROM jsonb_array_elements(s.work -> 'files') f(v) WHERE f.v ->> 'by' ~ '^WEN WEI\M') ELSE false END;
END
$do$;

COMMIT;
