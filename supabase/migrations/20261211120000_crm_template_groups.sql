-- COLD LEAD TEMPLATES IN CATEGORIES (2026-12-11; the owner: "cold lead template, 我能不能做筛选和整理分类，比方说A的广告，
-- 我用这一类的template?"; asked, chose: "我要自行选择这个template 可以放进哪个category", a template in more than one
-- category, and the salesperson filters by category when sending — no tie to ads).
--
-- 1. crm_sub_settings.template_groups jsonb — each sub-department's own list of categories, in order:
--      [ { "id": "<uuid>", "name": "Video ad A" }, … ]   (null = none yet)
--    Not copied by crm_sub_settings_ensure: a category is one list's, as a template is.
-- 2. crm_templates.group_ids text[] — the categories a template is in (ids of its own sub-department's list; none = in
--    no category). Read with the template under its row policy (SELECT is granted on the whole table).
-- 3. crm_sub_settings_json() reads the list as templateGroups — ONE statement swapped into PRODUCTION's body (md5(prosrc)
--    52a59fad083f74a52b58cb35407b4f25 when written); refused if production's body is anything else.
-- 4. crm_save_template_groups(p_groups) / crm_save_template_groups_in(p_sub, p_groups) — CRM · Manage (crm_manages(), the
--    sub-department's reach through crm_set_sub, as crm_save_form_template_in). The whole list, as typed: an entry with
--    an id keeps it (renamed), one without gets a new id; an id the list no longer holds is taken off that
--    sub-department's templates. Answers crm_settings_read().
-- 5. crm_set_template_groups(p_template, p_groups) — CRM · Manage, in the TEMPLATE's sub-department's reach: the
--    categories it is in, each one of that sub-department's list. Saves one template's ticks, never the others'.

alter table public.crm_sub_settings add column if not exists template_groups jsonb;
alter table public.crm_templates add column if not exists group_ids text[] not null default '{}';

-- 3. crm_sub_settings_json: templateGroups beside formTemplate, in production's body.
do $$
declare
  v_def text;
  v_md5 text;
  v_old constant text := $q$'formTemplate', s.form_template))$q$;
  v_new constant text := $q$'formTemplate', s.form_template, 'templateGroups', s.template_groups))$q$;
begin
  select pg_get_functiondef(p.oid), md5(p.prosrc) into v_def, v_md5 from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'crm_sub_settings_json' and p.pronargs = 0;
  if v_def is null then raise exception 'crm_sub_settings_json() is missing.'; end if;
  if strpos(v_def, v_new) > 0 then return; end if; -- already swapped (this file run again)
  if v_md5 is distinct from '52a59fad083f74a52b58cb35407b4f25' then
    raise exception 'crm_sub_settings_json changed on production (md5 %) — rewrite this from its current body.', v_md5;
  end if;
  if strpos(v_def, v_old) = 0 then raise exception 'crm_sub_settings_json: the formTemplate line is gone.'; end if;
  execute replace(v_def, v_old, v_new);
end $$;

-- 4. The list.
create or replace function public.crm_save_template_groups(p_groups jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_sub   uuid := public.crm_cur_sub();
  v_out   jsonb := '[]'::jsonb;
  v_ids   text[] := '{}';
  v_names text[] := '{}';
  x       jsonb;
  v_id    text;
  v_name  text;
begin
  if not crm_manages() then perform crm_deny('change the CRM''s settings'); end if;
  if p_groups is null or jsonb_typeof(p_groups) <> 'array' then
    raise exception 'Send the categories as a list.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_groups) > 40 then
    raise exception 'A list holds 40 categories at most.' using errcode = '22023';
  end if;
  for x in select e from jsonb_array_elements(p_groups) e loop
    if jsonb_typeof(x) <> 'object' then raise exception 'That category is not readable.' using errcode = '22023'; end if;
    v_name := btrim(coalesce(x->>'name', ''));
    if v_name = '' then raise exception 'Give every category a name.' using errcode = '22023'; end if;
    if char_length(v_name) > 40 then raise exception 'A category''s name is 40 characters at most.' using errcode = '22023'; end if;
    if lower(v_name) = any (v_names) then
      raise exception 'There is already a category named %.', v_name using errcode = '22023';
    end if;
    v_id := nullif(btrim(coalesce(x->>'id', '')), '');
    if v_id is null then
      v_id := gen_random_uuid()::text;
    elsif v_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or v_id = any (v_ids) then
      raise exception 'That category is not known.' using errcode = '22023';
    end if;
    v_ids := v_ids || v_id;
    v_names := v_names || lower(v_name);
    v_out := v_out || jsonb_build_array(jsonb_build_object('id', v_id, 'name', v_name));
  end loop;
  perform public.crm_sub_settings_ensure(v_sub);
  update crm_sub_settings set template_groups = v_out, updated_by = crm_me(), updated_at = now() where sub_department_id = v_sub;
  -- A category taken off the list is taken off this list's templates.
  update crm_templates t
     set group_ids = coalesce(array(select g from unnest(t.group_ids) g where g = any (v_ids)), '{}')
   where coalesce(t.sub_department_id, crm_scope()) = v_sub
     and exists (select 1 from unnest(t.group_ids) g where not g = any (v_ids));
  return crm_settings_read();
end $$;

create or replace function public.crm_save_template_groups_in(p_sub uuid, p_groups jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform crm_set_sub(p_sub);
  return crm_save_template_groups(p_groups);
end $$;

-- 5. One template's categories.
create or replace function public.crm_set_template_groups(p_template uuid, p_groups text[])
returns text[] language plpgsql security definer set search_path = public as $$
declare
  v_sub   uuid;
  v_known text[];
  v_pick  text[];
  g       text;
begin
  select coalesce(t.sub_department_id, crm_scope()) into v_sub from crm_templates t where t.id = p_template;
  if not found then raise exception 'That template is gone. Reload.' using errcode = '22023'; end if;
  if v_sub is not null then perform crm_set_sub(v_sub); end if;
  if not crm_manages() then perform crm_deny('change the CRM''s settings'); end if;
  select coalesce(array(select e->>'id' from jsonb_array_elements(coalesce(s.template_groups, '[]'::jsonb)) e), '{}')
    into v_known from crm_sub_settings s where s.sub_department_id = v_sub;
  v_known := coalesce(v_known, '{}');
  v_pick := '{}';
  foreach g in array coalesce(p_groups, '{}') loop
    if not g = any (v_known) then raise exception 'That category is not on this list. Reload.' using errcode = '22023'; end if;
    if not g = any (v_pick) then v_pick := v_pick || g; end if;
  end loop;
  update crm_templates set group_ids = v_pick where id = p_template;
  return v_pick;
end $$;

revoke execute on function public.crm_save_template_groups(jsonb) from public, anon;
revoke execute on function public.crm_save_template_groups_in(uuid, jsonb) from public, anon;
revoke execute on function public.crm_set_template_groups(uuid, text[]) from public, anon;
grant execute on function public.crm_save_template_groups(jsonb) to authenticated;
grant execute on function public.crm_save_template_groups_in(uuid, jsonb) to authenticated;
grant execute on function public.crm_set_template_groups(uuid, text[]) to authenticated;
