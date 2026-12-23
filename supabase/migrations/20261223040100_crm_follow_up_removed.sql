-- THE CRM'S DAY 3 / DAY 5 FOLLOW-UP REMOVED (2026-12-23; the owner: "lead 跟ir dc 不是同一家公司；那边的删除，移到这边"):
-- everything 20261222080000 added goes; it was never switched on and sent nothing. crm_sub_settings_json returns to the
-- body it had before (md5 705cb6ee…). APPLY AFTER the code that reads crm_messages.follow_day is no longer live.
do $$
declare
  v_def text;
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'crm_messages' and column_name = 'follow_day') then
    if exists (select 1 from public.crm_messages where follow_day is not null) then
      raise exception 'A follow-up was sent from the CRM — look before removing.';
    end if;
  end if;
  select pg_get_functiondef(p.oid) into v_def from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'crm_sub_settings_json' and p.pronargs = 0;
  if strpos(v_def, $q$, 'followUp', s.follow_up))$q$) > 0 then
    execute replace(v_def, $q$, 'followUp', s.follow_up))$q$, '))');
  end if;
end $$;
drop function if exists public.crm_save_follow_up_in(uuid, jsonb);
drop function if exists public.crm_save_follow_up(jsonb);
drop function if exists public.crm_follow_up_claim(uuid, integer, uuid, text, timestamptz);
drop function if exists public.crm_follow_up_due(uuid, timestamptz);
drop index if exists public.crm_messages_follow_day_key;
alter table public.crm_messages drop column if exists follow_day;
alter table public.crm_sub_settings drop column if exists follow_up;
notify pgrst, 'reload schema';
