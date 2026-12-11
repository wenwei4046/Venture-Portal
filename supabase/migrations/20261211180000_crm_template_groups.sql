-- COLD LEAD TEMPLATES IN GROUPS; AN AD OFFERS ITS GROUPS FIRST (2026-12-11; the owner: "crm 手机版和电脑版的cold lead
-- template, 我能不能做筛选和整理分类，比方说A的广告，我用这一类的template?" — shown the design, "A，开始做").
--
-- 1. crm_templates.grp — a template's group, the owner's own word ("Opening", "Follow up", "Video" …), or none. Each
--    template is on one sub-department's list already (mig 20261124210000), so a group is that list's.
-- 2. crm_ad_template_groups — per sub-department, an ad → the groups its customers are offered FIRST in the cold chat's
--    "Send template message" (the rest stay below). An ad with no row, or a customer with no ad, is offered every
--    template as before. Read by anybody placed in the CRM (crm_my_role(), which authenticated may run — the same test
--    crm_templates_read asks); written only through the saves below.
-- 3. crm_template_group(p_id, p_group) / crm_template_group_in(p_sub, p_id, p_group) and
--    crm_save_ad_groups(p_ad, p_groups) / crm_save_ad_groups_in(p_sub, p_ad, p_groups) — CRM · Manage (crm_manages()),
--    the sub-department through crm_set_sub as every other _in save. An empty group / an empty list takes it off.
-- No live function is rewritten. An imported template's group may change (crm_templates_meta_words guards its words only).

alter table public.crm_templates add column if not exists grp text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'crm_templates_grp_check' and conrelid = 'public.crm_templates'::regclass) then
    alter table public.crm_templates add constraint crm_templates_grp_check check (grp is null or length(btrim(grp)) between 1 and 40);
  end if;
end $$;

create table if not exists public.crm_ad_template_groups (
  sub_department_id uuid not null references public.comm_sub_departments(id) on delete cascade,
  ad_source_id      text not null check (length(ad_source_id) between 1 and 64),
  groups            text[] not null default '{}' check (cardinality(groups) <= 20),
  updated_by        uuid references public.hr_staff_costs(id) on delete set null,
  updated_at        timestamptz not null default now(),
  primary key (sub_department_id, ad_source_id)
);

alter table public.crm_ad_template_groups enable row level security;
revoke all on public.crm_ad_template_groups from anon, authenticated;
grant select on public.crm_ad_template_groups to authenticated;

drop policy if exists crm_ad_template_groups_read on public.crm_ad_template_groups;
create policy crm_ad_template_groups_read on public.crm_ad_template_groups for select to authenticated
  using ((select crm_my_role()) is not null);

-- A template's group (CRM · Manage). Empty takes it off. Answers the group kept.
create or replace function public.crm_template_group(p_id uuid, p_group text)
returns text language plpgsql security definer set search_path = public as $$
declare v_grp text := nullif(btrim(coalesce(p_group, '')), '');
begin
  if not crm_manages() then perform crm_deny('change templates'); end if;
  if v_grp is not null and length(v_grp) > 40 then raise exception 'A group''s name can be up to 40 characters.' using errcode = '22023'; end if;
  update crm_templates set grp = v_grp, updated_by = crm_me(), updated_at = now() where id = p_id;
  if not found then raise exception 'That template is gone. Reload.' using errcode = 'P0002'; end if;
  return v_grp;
end $$;

create or replace function public.crm_template_group_in(p_sub uuid, p_id uuid, p_group text)
returns text language plpgsql security definer set search_path = public as $$
begin
  perform crm_set_sub(p_sub);
  if not exists (select 1 from crm_templates where id = p_id and coalesce(sub_department_id, crm_scope()) = p_sub) then
    raise exception 'That template is not on this list.' using errcode = '22023';
  end if;
  return crm_template_group(p_id, p_group);
end $$;

-- An ad's groups, offered first (CRM · Manage), for the sub-department being written (crm_cur_sub()). Trimmed, each once,
-- in the order given; an empty list takes the ad's row off. Answers the groups kept.
create or replace function public.crm_save_ad_groups(p_ad text, p_groups text[])
returns text[] language plpgsql security definer set search_path = public as $$
declare
  v_sub uuid := crm_cur_sub();
  v     text[];
begin
  if not crm_manages() then perform crm_deny('change templates'); end if;
  if coalesce(btrim(p_ad), '') = '' or length(p_ad) > 64 then raise exception 'Which ad?' using errcode = '22023'; end if;
  if v_sub is null then raise exception 'Which sub-department?' using errcode = '22023'; end if;
  select coalesce(array_agg(g order by k), '{}') into v from (
    select g, min(k) as k from (select btrim(x) as g, k from unnest(coalesce(p_groups, '{}')) with ordinality as u(x, k)) s
     where g is not null and g <> '' group by g) d;
  if exists (select 1 from unnest(v) g where length(g) > 40) then raise exception 'A group''s name can be up to 40 characters.' using errcode = '22023'; end if;
  if cardinality(v) > 20 then raise exception 'An ad can have up to 20 groups.' using errcode = '22023'; end if;
  if cardinality(v) = 0 then
    delete from crm_ad_template_groups where sub_department_id = v_sub and ad_source_id = p_ad;
  else
    insert into crm_ad_template_groups (sub_department_id, ad_source_id, groups, updated_by, updated_at)
    values (v_sub, p_ad, v, crm_me(), now())
    on conflict (sub_department_id, ad_source_id) do update set groups = excluded.groups, updated_by = excluded.updated_by, updated_at = now();
  end if;
  return v;
end $$;

create or replace function public.crm_save_ad_groups_in(p_sub uuid, p_ad text, p_groups text[])
returns text[] language plpgsql security definer set search_path = public as $$
begin
  perform crm_set_sub(p_sub);
  return crm_save_ad_groups(p_ad, p_groups);
end $$;

revoke all on function public.crm_template_group(uuid, text) from public, anon;
revoke all on function public.crm_template_group_in(uuid, uuid, text) from public, anon;
revoke all on function public.crm_save_ad_groups(text, text[]) from public, anon;
revoke all on function public.crm_save_ad_groups_in(uuid, text, text[]) from public, anon;
grant execute on function public.crm_template_group(uuid, text) to authenticated, service_role;
grant execute on function public.crm_template_group_in(uuid, uuid, text) to authenticated, service_role;
grant execute on function public.crm_save_ad_groups(text, text[]) to authenticated, service_role;
grant execute on function public.crm_save_ad_groups_in(uuid, text, text[]) to authenticated, service_role;

SELECT public.audit_register('crm_ad_template_groups', 'CRM ad template groups', 'Member services', '{revenue}', 'people',
  p_keys => '{sub_department_id,ad_source_id}', p_labels => '{groups}');
do $$ begin
  if to_regclass('public.audit_tables') is null then return; end if;
  update public.audit_tables set read_keys = array(select distinct k from unnest(read_keys || '{crm_manage}'::text[]) k order by k)
   where table_name = 'crm_ad_template_groups' and not ('crm_manage' = any (read_keys));
end $$;
