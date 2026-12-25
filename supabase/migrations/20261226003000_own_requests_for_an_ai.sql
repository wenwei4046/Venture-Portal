-- A salesperson's AI reads their own share and Not my order requests (2026-12-26, .claude/rules/portal-wide/ai-connector.md).
-- An AI's question goes out as a GET, which cannot say NULL: what the Revenue app sends as NULL ("my own") is left out, and
-- a function with no default there is not found. Both get one. Their bodies stay as production runs them.

DO $do$
DECLARE
  v_name text;
  v_sig  regprocedure;
  v_def  text;
BEGIN
  FOREACH v_name IN ARRAY ARRAY['member_share_requests', 'member_not_mine_requests'] LOOP
    v_sig := to_regprocedure(format('public.%I(uuid, uuid)', v_name));
    CONTINUE WHEN v_sig IS NULL OR (SELECT p.pronargdefaults FROM pg_proc p WHERE p.oid = v_sig) = 2;
    v_def := replace(pg_get_functiondef(v_sig), '(p_staff uuid, p_sub_department uuid)',
      '(p_staff uuid DEFAULT NULL::uuid, p_sub_department uuid DEFAULT NULL::uuid)');
    IF position('DEFAULT NULL::uuid' IN v_def) = 0 THEN
      RAISE EXCEPTION '% is not written as expected', v_sig;
    END IF;
    EXECUTE v_def;
  END LOOP;
END
$do$;
