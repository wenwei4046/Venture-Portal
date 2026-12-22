-- DAY 3 AND DAY 5 FOLLOW-UP TEMPLATES (2026-12-22; the owner: "我要自动可以让系统发Day3 Day5 template 应该怎么做", then
-- "尽快上线"): of 364 WhatsApp customers in 30 days, 210 had not written back 3 days after our first message, and almost
-- nobody wrote to them again. The CRM sends a second template on day 3 and a last one on day 5, by itself.
--
-- 1. crm_sub_settings.follow_up jsonb — each sub-department's own (null = off):
--      { "on": bool, "since": timestamptz | null, "d3": { "zh": <crm_templates.id | null>, "en": … }, "d5": { … } }
--    `since` is stamped when it is switched on: only a customer first written to after that is followed up.
-- 2. crm_messages.follow_day smallint — 3 or 5 on a message sent by this; once a customer and day (unique index).
-- 3. crm_sub_settings_json() reads the setting as followUp — ONE statement swapped into PRODUCTION's body (md5(prosrc)
--    705cb6ee71d8d37d35bcbfa51c7ebe06 when written); refused if production's body is anything else.
-- 4. crm_save_follow_up(p_value) / crm_save_follow_up_in(p_sub, p_value) — CRM · Manage, as crm_save_form_template.
-- 5. The scheduler's service role alone: crm_follow_up_due(contact, now), crm_follow_up_claim(contact, day, template,
--    body); then production's crm_auto_reply_done(id, wamid, error), unchanged.
--    DUE: a WhatsApp customer, New or Follow up, no visit but a cancelled one; day 0 = the Malaysian day of our first
--    message that went (a template or a person's; an auto-reply does not count); the customer wrote nothing since; day 3
--    goes on day 3 or 4, day 5 on day 5 to 7; nothing of ours went in the last 20 hours; 10 am to 7 pm Malaysian time.
--    Chinese or English: the form's language answer, else Chinese characters in what the customer wrote, else English.

alter table public.crm_sub_settings add column if not exists follow_up jsonb;
alter table public.crm_messages add column if not exists follow_day smallint;
create unique index if not exists crm_messages_follow_day_key on public.crm_messages (contact_id, follow_day) where follow_day is not null;

do $$
declare
  v_def text;
  v_md5 text;
  v_old constant text := $q$'templateGroups', s.template_groups))$q$;
  v_new constant text := $q$'templateGroups', s.template_groups, 'followUp', s.follow_up))$q$;
begin
  select pg_get_functiondef(p.oid), md5(p.prosrc) into v_def, v_md5 from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'crm_sub_settings_json' and p.pronargs = 0;
  if v_def is null then raise exception 'crm_sub_settings_json() is missing.'; end if;
  if strpos(v_def, v_new) > 0 then return; end if; -- already swapped (this file run again)
  if v_md5 is distinct from '705cb6ee71d8d37d35bcbfa51c7ebe06' then
    raise exception 'crm_sub_settings_json changed on production (md5 %) — rewrite this from its current body.', v_md5;
  end if;
  if strpos(v_def, v_old) = 0 then raise exception 'crm_sub_settings_json: the templateGroups line is gone.'; end if;
  execute replace(v_def, v_old, v_new);
end $$;

create or replace function public.crm_save_follow_up(p_value jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_sub uuid := public.crm_cur_sub();
  v_was jsonb;
  v     jsonb;
  v_day jsonb;
  d     text;
  k     text;
  x     jsonb;
begin
  if not crm_manages() then perform crm_deny('change the CRM''s settings'); end if;
  if p_value is null or jsonb_typeof(p_value) <> 'object' or jsonb_typeof(p_value->'on') is distinct from 'boolean' then
    raise exception 'Say whether it is on or off.' using errcode = '22023';
  end if;
  perform public.crm_sub_settings_ensure(v_sub);
  select follow_up into v_was from crm_sub_settings where sub_department_id = v_sub for update;
  v := jsonb_build_object('on', p_value->'on', 'since', case
    when not (p_value->>'on')::boolean then null
    when v_was->'on' = 'true'::jsonb and v_was->>'since' is not null then v_was->'since'
    else to_jsonb(now()) end);
  foreach d in array array['d3', 'd5'] loop
    v_day := '{}'::jsonb;
    foreach k in array array['zh', 'en'] loop
      x := p_value->d->k;
      if coalesce(jsonb_typeof(x), 'null') = 'null' then
        v_day := v_day || jsonb_build_object(k, null);
        continue;
      end if;
      if jsonb_typeof(x) <> 'string' or x#>>'{}' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        raise exception 'That template is not known.' using errcode = '22023';
      end if;
      if not exists (select 1 from crm_templates t where t.id = (x#>>'{}')::uuid and t.sub_department_id = v_sub
                       and t.channel = 'whatsapp' and t.status = 'approved') then
        raise exception 'Only an Approved WhatsApp template of this list can be sent.' using errcode = '22023';
      end if;
      v_day := v_day || jsonb_build_object(k, x);
    end loop;
    v := v || jsonb_build_object(d, v_day);
  end loop;
  update crm_sub_settings set follow_up = v, updated_by = crm_me(), updated_at = now() where sub_department_id = v_sub;
  return crm_settings_read();
end $$;

create or replace function public.crm_save_follow_up_in(p_sub uuid, p_value jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform crm_set_sub(p_sub);
  return crm_save_follow_up(p_value);
end $$;

create or replace function public.crm_follow_up_due(p_contact uuid default null, p_now timestamptz default now())
returns table (contact_id uuid, account_id text, customer text, first_name text, day integer, template_id uuid,
               meta_name text, language text, body text, parts jsonb)
language sql stable security definer set search_path = public as $$
  with s as (
    select sub_department_id as sub, follow_up as f, (follow_up->>'since')::timestamptz as since
      from crm_sub_settings
     where follow_up->'on' = 'true'::jsonb and follow_up->>'since' is not null
       and extract(hour from p_now at time zone 'Asia/Kuala_Lumpur') between 10 and 18
  ), c as (
    select c.id, c.account_id, c.external_id, c.name, c.lead_form, s.f, s.sub, o.first_at,
           (p_now at time zone 'Asia/Kuala_Lumpur')::date - (o.first_at at time zone 'Asia/Kuala_Lumpur')::date as days
      from crm_contacts c
      join s on s.sub = public.crm_sub_of(c.account_id)
      cross join lateral (select min(m.sent_at) as first_at, max(m.sent_at) as last_at from crm_messages m
                           where m.contact_id = c.id and m.direction = 'out' and m.status is distinct from 'failed'
                             and (m.kind = 'template' or not m.auto)) o
     where (p_contact is null or c.id = p_contact) and c.channel = 'whatsapp' and c.status in ('new', 'follow_up')
       and exists (select 1 from crm_messages r where r.contact_id = c.id and r.sent_at > p_now - interval '9 days')
       and o.first_at >= s.since and o.last_at < p_now - interval '20 hours'
       and not exists (select 1 from crm_messages i where i.contact_id = c.id and i.direction = 'in' and i.sent_at > o.first_at)
       and not exists (select 1 from crm_appointments a where a.contact_id = c.id and a.state <> 'cancelled')
  ), d as (
    select c.*, case when days in (3, 4) then 3 when days between 5 and 7 then 5 end as day,
           case when public.crm_form_language(lead_form->'answers') = 'zh' then 'zh'
                when public.crm_form_language(lead_form->'answers') = 'en' then 'en'
                when exists (select 1 from crm_messages i where i.contact_id = c.id and i.direction = 'in' and i.body ~ '[一-鿿]') then 'zh'
                else 'en' end as lang
      from c
  )
  select d.id, d.account_id, d.external_id, nullif(split_part(btrim(coalesce(d.name, '')), ' ', 1), ''), d.day,
         t.id, t.meta_name, t.language, t.body, coalesce(t.parts, '{}'::jsonb)
    from d
    join crm_templates t on t.id::text = d.f->('d' || d.day)->>d.lang
   where d.day is not null and t.sub_department_id = d.sub and t.channel = 'whatsapp' and t.status = 'approved' and t.meta_name is not null
     and not exists (select 1 from crm_messages m where m.contact_id = d.id and m.follow_day = d.day)
   order by d.first_at
   limit 60
$$;

-- Kept as ours before it goes, once: everything the due list asks is asked again under a per-customer lock.
create or replace function public.crm_follow_up_claim(p_contact uuid, p_day integer, p_template uuid, p_body text, p_now timestamptz default now())
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_body text := btrim(coalesce(p_body, ''));
  v_id   uuid;
begin
  if v_body = '' or char_length(v_body) > 4096 then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended('crm_form_template:' || p_contact::text, 0));
  if not exists (select 1 from public.crm_follow_up_due(p_contact, p_now) x where x.day = p_day and x.template_id = p_template) then
    return null;
  end if;
  insert into crm_messages (contact_id, direction, kind, body, status, auto, sent_by, sent_at, follow_day)
  values (p_contact, 'out', 'template', v_body, 'sent', true, null, p_now, p_day)
  on conflict do nothing
  returning id into v_id;
  return v_id;
end $$;

revoke execute on function public.crm_save_follow_up(jsonb) from public, anon;
revoke execute on function public.crm_save_follow_up_in(uuid, jsonb) from public, anon;
revoke execute on function public.crm_follow_up_due(uuid, timestamptz) from public, anon, authenticated;
revoke execute on function public.crm_follow_up_claim(uuid, integer, uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.crm_save_follow_up(jsonb) to authenticated;
grant execute on function public.crm_save_follow_up_in(uuid, jsonb) to authenticated;
grant execute on function public.crm_follow_up_due(uuid, timestamptz) to service_role;
grant execute on function public.crm_follow_up_claim(uuid, integer, uuid, text, timestamptz) to service_role;

notify pgrst, 'reload schema';
