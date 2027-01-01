-- Four of production's permission readers as they ran on 1 Jan 2027 (pg_get_functiondef, verbatim); the others
-- me_snapshot() reaches stand in the migrations as production runs them. validate-me-snapshot.mjs checks each one's md5.

CREATE OR REPLACE FUNCTION public.current_actions()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN (
  WITH me AS (
    SELECT id, role FROM public.users WHERE id = auth.uid() AND is_active
  ), my_title AS (
    SELECT t.template_id FROM public.hr_staff_costs s JOIN public.titles t ON t.id = s.title_id
     WHERE s.user_id = (SELECT id FROM me) LIMIT 1
  ), my_template AS (
    SELECT pt.id FROM public.permission_templates pt WHERE pt.id = (SELECT template_id FROM my_title)
  ), cells AS (
    SELECT g.function_key, g.action, g.scope
      FROM public.permission_template_grants g
     WHERE g.template_id = (SELECT id FROM my_template)
       AND NOT EXISTS (SELECT 1 FROM public.user_permission_cells u
                        WHERE u.user_id = (SELECT id FROM me) AND u.function_key = g.function_key AND u.action = g.action)
    UNION ALL
    SELECT u.function_key, u.action, u.scope
      FROM public.user_permission_cells u
     WHERE u.user_id = (SELECT id FROM me) AND u.scope IS NOT NULL AND EXISTS (SELECT 1 FROM my_template)
    UNION ALL
    SELECT k.function_key, k.action,
           'all' /* every key at All: the Dept Manager's department reach went with the kind (2026-10-17) */
      FROM unnest(public.current_permissions()) AS p(key)
      JOIN public.permission_key_actions k ON k.legacy_key = p.key
     WHERE NOT EXISTS (SELECT 1 FROM my_template)
  )
  SELECT coalesce(jsonb_object_agg(fa, scope), '{}'::jsonb)
    FROM (
      SELECT c.function_key || '.' || c.action AS fa,
             (array_agg(c.scope ORDER BY array_position(ARRAY['own', 'dept', 'all'], c.scope) DESC))[1] AS scope
        FROM (  -- Lead View's Team decides Lead View for its people (mig 20261110220100)
              SELECT y.function_key, y.action, y.scope FROM cells y
               WHERE NOT (y.function_key = 'leads' AND public.lead_team_has((SELECT id FROM me)))
              UNION ALL
              SELECT z.function_key, z.action, 'all' FROM public.lead_team_cells((SELECT id FROM me)) z
             ) c
       WHERE EXISTS (SELECT 1 FROM me)
       GROUP BY 1
    ) x
  );
END
$function$;

CREATE OR REPLACE FUNCTION public.current_permissions()
 RETURNS text[]
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN (
 WITH me AS (
  SELECT id,role FROM public.users WHERE id=auth.uid() AND is_active
 ), my_title AS (
  SELECT s.title_id,t.template_id FROM public.hr_staff_costs s JOIN public.titles t ON t.id=s.title_id
  WHERE s.user_id=(SELECT id FROM me) LIMIT 1
 ), my_template AS (
  SELECT pt.id,pt.base_role FROM public.permission_templates pt WHERE pt.id=(SELECT template_id FROM my_title)
 ), cells AS (
  SELECT g.function_key,g.action,g.scope FROM public.permission_template_grants g
  WHERE g.template_id=(SELECT id FROM my_template)
   AND NOT EXISTS(SELECT 1 FROM public.user_permission_cells u
    WHERE u.user_id=(SELECT id FROM me) AND u.function_key=g.function_key AND u.action=g.action)
  UNION ALL
  SELECT u.function_key,u.action,u.scope FROM public.user_permission_cells u
  WHERE u.user_id=(SELECT id FROM me) AND u.scope IS NOT NULL AND EXISTS(SELECT 1 FROM my_template)
 ), sees_salary AS (
  SELECT coalesce((SELECT p.granted FROM public.user_permission_sensitive p WHERE p.user_id=(SELECT id FROM me) AND p.field='salary' AND EXISTS(SELECT 1 FROM my_template)),
   EXISTS(SELECT 1 FROM public.permission_template_sensitive s WHERE s.template_id=(SELECT id FROM my_template) AND s.field='salary')) AS yes
 ), template_keys AS (
  SELECT k.legacy_key AS key FROM cells c
  JOIN public.permission_cell_keys k ON k.function_key=c.function_key AND k.action=c.action
  WHERE array_position(ARRAY['own','dept','all'],c.scope)>=array_position(ARRAY['own','dept','all'],k.min_scope)
   AND (k.gate IS NULL
    OR (k.gate='salary' AND (SELECT yes FROM sees_salary))
    OR (k.gate='treasury' AND EXISTS(SELECT 1 FROM cells t WHERE t.function_key='treasury' AND t.action='view'))
    OR (k.gate='principal' AND (SELECT base_role FROM my_template)='principal'))
  UNION
  SELECT unnest(ARRAY['salary_individual','payroll_payouts']) WHERE (SELECT yes FROM sees_salary)
 ), title_is_configured AS (
  SELECT EXISTS(SELECT 1 FROM public.title_permissions tp WHERE tp.title_id=(SELECT title_id FROM my_title)) AS yes
 ), inherited AS (
  SELECT key FROM template_keys WHERE EXISTS(SELECT 1 FROM my_template)
  UNION
  SELECT tp.permission_key FROM public.title_permissions tp
  WHERE tp.title_id=(SELECT title_id FROM my_title) AND (SELECT yes FROM title_is_configured)
   AND NOT EXISTS(SELECT 1 FROM my_template) AND (SELECT role FROM me)<>'revenue_member'
  UNION
  SELECT rdp.permission_key FROM public.role_default_permissions rdp
  WHERE rdp.role=(SELECT role FROM me) AND NOT EXISTS(SELECT 1 FROM my_template)
   AND (NOT(SELECT yes FROM title_is_configured) OR (SELECT role FROM me)='revenue_member')
 ), overrides AS (
  SELECT permission_key AS key,granted FROM public.user_permissions WHERE user_id=(SELECT id FROM me)
 ), resolved AS (
  SELECT i.key FROM inherited i WHERE NOT EXISTS(SELECT 1 FROM overrides o WHERE o.key=i.key AND NOT o.granted)
  UNION SELECT o.key FROM overrides o WHERE o.granted
 )
 SELECT coalesce(array_agg(key),'{}'::text[]) FROM (  -- Lead View's Team (mig 20261110220100)
  SELECT r.key FROM resolved r WHERE NOT (r.key='leads' AND public.lead_team_has((SELECT id FROM me)))
  UNION SELECT 'leads' WHERE EXISTS(SELECT 1 FROM public.lead_team_cells((SELECT id FROM me)))
 ) resolved
 WHERE (SELECT role FROM me)<>'revenue_member'
  OR key=ANY(ARRAY['member_portal','member_quote','member_requests','member_memos','member_insight','member_crm','crm_manage','product_list','it_requests','rev_training','comm_ratio'])
  );
END
$function$;

CREATE OR REPLACE FUNCTION public.current_sensitive_fields()
 RETURNS text[]
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN (
  WITH me AS (
    SELECT id, role FROM public.users WHERE id = auth.uid() AND is_active
  ), my_title AS (
    SELECT t.template_id FROM public.hr_staff_costs s JOIN public.titles t ON t.id = s.title_id
     WHERE s.user_id = (SELECT id FROM me) LIMIT 1
  ), fields AS (
    SELECT s.field AS f FROM public.permission_template_sensitive s
     WHERE s.template_id = (SELECT template_id FROM my_title)
       AND NOT EXISTS (SELECT 1 FROM public.user_permission_sensitive p
                        WHERE p.user_id = (SELECT id FROM me) AND p.field = s.field AND NOT p.granted)
    UNION
    SELECT p.field FROM public.user_permission_sensitive p
     WHERE p.user_id = (SELECT id FROM me) AND p.granted AND (SELECT template_id FROM my_title) IS NOT NULL
    UNION
    SELECT k.f FROM me, unnest(CASE me.role::text
        WHEN 'principal' THEN ARRAY['bank', 'nric']
        WHEN 'hr' THEN ARRAY['bank', 'nric']
        WHEN 'finance' THEN ARRAY['bank']
        ELSE '{}'::text[] END) AS k(f)
     WHERE (SELECT template_id FROM my_title) IS NULL
  )
  SELECT coalesce(array_agg(f ORDER BY f), '{}'::text[]) FROM (
    SELECT f FROM fields WHERE f IN ('bank', 'nric')
    UNION
    SELECT 'salary' WHERE 'salary_individual' = ANY (public.current_permissions())
  ) x
  );
END
$function$;

CREATE OR REPLACE FUNCTION public.current_tabs()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_me uuid;
  v_template uuid;
BEGIN
  SELECT id INTO v_me FROM public.users WHERE id = auth.uid() AND is_active;
  IF v_me IS NULL THEN RETURN NULL; END IF;
  SELECT t.template_id INTO v_template
    FROM public.hr_staff_costs s JOIN public.titles t ON t.id = s.title_id
   WHERE s.user_id = v_me LIMIT 1;
  IF v_template IS NULL OR NOT EXISTS (SELECT 1 FROM public.permission_templates WHERE id = v_template) THEN
    -- Lead View's Team (mig 20261110220100): its boxes over the tabs their cells give.
    IF public.lead_team_has(v_me) THEN
      RETURN jsonb_build_object('ticks', NULL, 'boxes', public.lead_team_boxes(v_me), 'cells', false);
    END IF;
    RETURN NULL;
  END IF;
  RETURN jsonb_build_object(
    'ticks', (SELECT array_agg(g.tab_id || '.' || g.action ORDER BY g.tab_id, g.action)
                FROM public.permission_template_tabs g WHERE g.template_id = v_template),
    'boxes', coalesce((SELECT jsonb_agg(jsonb_build_object('tab', b.tab_id, 'action', b.action, 'granted', b.granted)
                                        ORDER BY b.tab_id, b.action)
                         FROM public.user_permission_tabs b WHERE b.user_id = v_me
                          AND NOT (b.tab_id LIKE 'lead.%' AND public.lead_team_has(v_me))), '[]'::jsonb)
             || CASE WHEN public.lead_team_has(v_me) THEN public.lead_team_boxes(v_me) ELSE '[]'::jsonb END,  -- the Team's
    'cells', EXISTS (SELECT 1 FROM public.user_permission_cells c WHERE c.user_id = v_me));
END
$function$;
