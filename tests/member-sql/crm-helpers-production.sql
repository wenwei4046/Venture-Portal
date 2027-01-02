-- Who somebody is in the CRM, as production ran it on 2027-01-02 (pg_get_functiondef), before 20270103100000.
-- md5(prosrc): crm_scope f882938d…, crm_me 17733161…, crm_my_role e42b6509…, crm_sees_all ccacc179… (held by validate-crm-helpers-keep-their-plan.mjs).
CREATE OR REPLACE FUNCTION public.crm_scope()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select sub_department_id from crm_settings where id
$function$;
CREATE OR REPLACE FUNCTION public.crm_me()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case when public.crm_can('view', 'own') then coalesce(
    (select s.id from users u join hr_staff_costs s on s.user_id = u.id
      where u.id = auth.uid() and u.is_active and s.status = 'active'
      limit 1),
    (select s.id from hr_staff_costs s join crm_role_map m on m.title_id = s.title_id
      where m.crm_role = 'boss' and s.status = 'active'
        and exists (select 1 from users u where u.id = auth.uid() and u.is_active and u.role = 'principal')
      order by s.id
      limit 1)
  ) end
$function$;
CREATE OR REPLACE FUNCTION public.crm_my_role()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case when me.id is not null and (crm_scope() is null or exists (select 1 from unnest(array[crm_brand_sub('conts'), crm_brand_sub('dc')]) b(s) where b.s = any (my_sub_departments('crm'))))
              then coalesce(crm_role_of(me.id), crm_role_in(me.id, crm_brand_line('conts')), crm_role_in(me.id, crm_brand_line('dc')), 'boss') end
  from (select crm_me() as id) me
$function$;
CREATE OR REPLACE FUNCTION public.crm_sees_all()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(crm_my_role() is not null and public.crm_can('view', 'all'), false)
$function$;
