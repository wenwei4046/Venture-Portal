-- 20270101230000_me_snapshot.sql
-- Who is calling, in ONE question. Every page, Server Action and AI question asked six things about its caller in the same
-- moment (their users row, current_permissions(), current_actions(), current_sensitive_fields(), current_tabs(),
-- my_sub_department_reach()): six requests on six connections, 35-50% of everything the database was asked on
-- 28-31 Dec 2026. (Loo, 1 Jan 2027, lightening the database: step 2, after "一批读取只认一次人".)
--
-- Nothing is decided here. The five functions are called as they stand and none of them changes, so the answer is theirs:
--   * INVOKER: the users row is read under the caller's own row policies, as the app read it;
--   * no argument: it answers for auth.uid() and for nobody else;
--   * plpgsql: its plan is kept for the connection (20261009070000);
--   * one of them failing fails it whole: a person is read whole or not at all.
-- The app asks the six questions as before while this function is not there, so it may be applied first and left behind.
CREATE OR REPLACE FUNCTION public.me_snapshot()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  RETURN jsonb_build_object(
    'user',        (SELECT to_jsonb(u) FROM public.users u WHERE u.id = (SELECT auth.uid())),
    'permissions', to_jsonb(public.current_permissions()),
    'actions',     public.current_actions(),
    'sensitive',   to_jsonb(public.current_sensitive_fields()),
    'tabs',        public.current_tabs(),
    'reach',       public.my_sub_department_reach());
END
$$;

-- A signed-in person's alone: without a session there is nobody to answer for.
REVOKE ALL ON FUNCTION public.me_snapshot() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.me_snapshot() TO authenticated;
COMMENT ON FUNCTION public.me_snapshot() IS 'The signed-in account itself: its users row, keys, actions, sensitive fields, tabs and sub-department reach.';
