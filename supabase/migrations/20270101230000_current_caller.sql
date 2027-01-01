-- 20270101230000_current_caller.sql
-- Who is calling, in ONE question. Every page, Server Action and AI question asked six things about its caller in the same
-- moment (their users row, current_permissions(), current_actions(), current_sensitive_fields(), current_tabs(),
-- my_sub_department_reach()): six requests on six connections, 35-50% of everything the database was asked on
-- 28-31 Dec 2026. (Loo, 1 Jan 2027, lightening the database: step 2, after "一批读取只认一次人".)
--
-- Nothing is decided here. The five functions are called as they stand and none of them changes, so the answer is theirs:
--   * INVOKER: the users row is read under the caller's own row policies, as the app read it;
--   * no argument: it answers for auth.uid() and for nobody else;
--   * plpgsql: its plan is kept for the connection (20261009070000);
--   * a reader that raises closes its own part and no other, as when each was asked apart: the answer says it is not
--     "whole", and the log which. A statement timeout is no reader's: it fails the whole question.
-- The app asks the six as before while this function is not there, so it may be applied first and left behind.
CREATE OR REPLACE FUNCTION public.current_caller()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  -- Every part stands closed until its reader has answered. NULL tabs mean "no template", which closes nothing, so unread
  -- tabs are a template that ticks nothing: no page opens, every box is closed (src/lib/current-caller.ts says the same).
  v jsonb := '{"permissions": [], "actions": {}, "sensitive": [], "tabs": {"ticks": ["nothing.view"], "boxes": [], "cells": false}, "reach": null, "whole": true}';
BEGIN
  v := v || jsonb_build_object('user', (SELECT to_jsonb(u) FROM public.users u WHERE u.id = (SELECT auth.uid())));
  BEGIN
    v := v || jsonb_build_object('permissions', to_jsonb(public.current_permissions()));
  EXCEPTION WHEN OTHERS THEN
    v := v || '{"whole": false}';
    RAISE WARNING 'current_caller: current_permissions() raised %', SQLSTATE;
  END;
  BEGIN
    v := v || jsonb_build_object('actions', public.current_actions());
  EXCEPTION WHEN OTHERS THEN
    v := v || '{"whole": false}';
    RAISE WARNING 'current_caller: current_actions() raised %', SQLSTATE;
  END;
  BEGIN
    v := v || jsonb_build_object('sensitive', to_jsonb(public.current_sensitive_fields()));
  EXCEPTION WHEN OTHERS THEN
    v := v || '{"whole": false}';
    RAISE WARNING 'current_caller: current_sensitive_fields() raised %', SQLSTATE;
  END;
  BEGIN
    v := v || jsonb_build_object('tabs', public.current_tabs());
  EXCEPTION WHEN OTHERS THEN
    v := v || '{"whole": false}';
    RAISE WARNING 'current_caller: current_tabs() raised %', SQLSTATE;
  END;
  BEGIN
    v := v || jsonb_build_object('reach', public.my_sub_department_reach());
  EXCEPTION WHEN OTHERS THEN
    v := v || '{"whole": false}';
    RAISE WARNING 'current_caller: my_sub_department_reach() raised %', SQLSTATE;
  END;
  RETURN v;
END
$$;

-- A signed-in person's alone: without a session there is nobody to answer for.
REVOKE ALL ON FUNCTION public.current_caller() FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.current_caller() TO authenticated;
COMMENT ON FUNCTION public.current_caller() IS 'The signed-in account itself: its users row, keys, actions, sensitive fields, tabs and sub-department reach.';
