-- WHO SOMEBODY IS IN THE CRM IS PLANNED ONCE, NOT AT EVERY QUESTION (2027-01-02, PR 9 of the database's lightening — Loo: "5, can").
--
-- crm_me, crm_my_role, crm_sees_all and crm_scope are asked by 31 row policies and some 140 functions: who is asking, in which role, whether
-- they read every customer, which sub-department the CRM is. They were LANGUAGE sql, whose body PostgreSQL plans again at every call
-- (CLAUDE.md › Do NOT: a helper a policy calls is plpgsql). Opening the CRM asks them dozens of times: a third of its work.
--
-- NO ANSWER CHANGES, and no policy is touched: each body is production's statement, word for word, inside RETURN ( … ). Who may call them,
-- STABLE, SECURITY DEFINER and search_path are as they were.
--
-- PRODUCTION's bodies (2027-01-02), which this file replaces and no others: crm_me 17733161…, crm_my_role e42b6509…, crm_sees_all
-- ccacc179…, crm_scope f882938d…. To undo: the same four statements as LANGUAGE sql, without BEGIN RETURN ( … ); END.

DO $do$
DECLARE
  r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES ('crm_me', '17733161ca9b4f7435deb398993dcdb5'), ('crm_my_role', 'e42b6509ad2f4f4eadcfa2f654e28ac2'),
                                 ('crm_sees_all', 'ccacc179806d24b666b2f38b92d77ed7'), ('crm_scope', 'f882938dbf2def990cd9c8aa2c2737bf')) x(name, md5) LOOP
    IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang
                WHERE p.pronamespace = 'public'::regnamespace AND p.proname = r.name AND l.lanname = 'sql' AND md5(p.prosrc) <> r.md5) THEN
      RAISE EXCEPTION '% is not the body this migration was written for — compare it with production first', r.name;
    END IF;
  END LOOP;
END
$do$;

CREATE OR REPLACE FUNCTION public.crm_scope()
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN (
  select sub_department_id from crm_settings where id
  );
END
$function$;

CREATE OR REPLACE FUNCTION public.crm_me()
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN (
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
  );
END
$function$;

CREATE OR REPLACE FUNCTION public.crm_my_role()
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN (
  select case when me.id is not null and (crm_scope() is null or exists (select 1 from unnest(array[crm_brand_sub('conts'), crm_brand_sub('dc')]) b(s) where b.s = any (my_sub_departments('crm'))))
              then coalesce(crm_role_of(me.id), crm_role_in(me.id, crm_brand_line('conts')), crm_role_in(me.id, crm_brand_line('dc')), 'boss') end
  from (select crm_me() as id) me
  );
END
$function$;

CREATE OR REPLACE FUNCTION public.crm_sees_all()
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN (
  select coalesce(crm_my_role() is not null and public.crm_can('view', 'all'), false)
  );
END
$function$;
