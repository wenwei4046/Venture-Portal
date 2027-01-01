-- ═══ A recording is heard where the visit is read: Lead View › Leads › Showroom visits (the owner, 2 Jan 2027: "why this show in showrrom link .
-- it should just show together on here with one more collum. is access to ai agent read , and cs read. some more marketing read") ═══
-- Until now only Marketing's managers could listen, on Showroom Link › Customers (mig 20270102180000). They still do; and whoever is shown a visit in
-- Lead View hears what was said of it — an outlet's staff their own outlets' alone. One policy of the file store is changed for it,
-- `showroom_voice_hear` (the owner, the same night: "RLS 可以"); every other is as it was.
BEGIN;

CREATE OR REPLACE FUNCTION pg_temp.swap_n(p_sig regprocedure, p_old text, p_new text, p_times integer DEFAULT 1)
RETURNS void LANGUAGE plpgsql AS $fn$
DECLARE
  v_src text := (SELECT prosrc FROM pg_proc WHERE oid = p_sig);
  v_n   integer;
BEGIN
  IF strpos(v_src, p_new) > 0 THEN RETURN; END IF;
  v_n := (length(v_src) - length(replace(v_src, p_old, ''))) / length(p_old);
  IF v_n <> p_times THEN
    RAISE EXCEPTION '%: its statement is there % times, not % — production changed since this migration was written', p_sig, v_n, p_times;
  END IF;
  EXECUTE replace(pg_get_functiondef(p_sig), p_old, p_new);
END
$fn$;

CREATE OR REPLACE FUNCTION public.showroom_voice_may_hear(p_path text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_tabs jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RETURN false; END IF;
  v_tabs := current_tabs();
  -- Whoever opens Showroom Link, where the customers are: Marketing · Manage, and the page's own box.
  IF coalesce(has_any_action(ARRAY['marketing.manage']), false) AND NOT tab_box_closed_in(v_tabs, 'mkt.tracking', 'view') THEN RETURN true; END IF;
  -- Whoever is shown the visit on Lead View's Leads, as lead_visits() shows it.
  RETURN coalesce(has_any_action(ARRAY['leads.view']), false) AND NOT tab_box_closed_in(v_tabs, 'lead.leads', 'view')
     AND EXISTS (SELECT 1 FROM lead_visit_voices z JOIN lead_visits v ON v.id = z.visit_id
                  WHERE z.path = p_path AND z.kept_at IS NOT NULL AND v.deleted_at IS NULL AND lead_outlet_mine(v.outlet_id));
END $$;
REVOKE ALL ON FUNCTION public.showroom_voice_may_hear(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.showroom_voice_may_hear(text) TO authenticated, service_role;
ALTER POLICY showroom_voice_hear ON public.file_objects
  USING (bucket_id = 'showroom-voice' AND (SELECT public.showroom_voice_may_hear(file_objects.name)));
DROP FUNCTION IF EXISTS public.showroom_voice_may_hear();

-- Where it lies, for that table to play it. The name opens nothing: the policy above is asked at every press.
SELECT pg_temp.swap_n('public.lead_visit_json(public.lead_visits)'::regprocedure,
  $q$'voice', z.seconds, 'heard'$q$,
  $q$'voice', z.seconds, 'path', z.path, 'heard'$q$);

COMMIT;
