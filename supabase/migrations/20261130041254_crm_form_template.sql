-- FORM LEADS GET THEIR TEMPLATE AT ONCE (2026-11-30; the owner: a salesperson pressed "Send template message" by hand
-- for every Instant Form lead, and the replies fell from 64% (template within 5 min) to 8% (after 6 h) — the CRM sends
-- it itself, by the customer's answer to "Preferred language", and the owner sets which template goes for each).
--
-- 1. crm_sub_settings.form_template jsonb — each sub-department's own (null = off):
--      { "on": bool, "zh": <crm_templates.id | null>, "en": <id | null>, "other": <id | null> }
--    "Preferred language" answered chinese / 中文 / 华语 / mandarin → zh, english / 英文 → en, anything else (malay,
--    blank, no such question) → other (crm_form_language; its twin is formLanguage, lib/member/crm-form-template.ts).
--    A slot left null sends nothing for that language. Not copied by crm_sub_settings_ensure: a template is one list's.
-- 2. crm_sub_settings_json() reads it as formTemplate — ONE statement swapped into PRODUCTION's body (md5(prosrc)
--    2e24cbf6e2822c8aea5e732f034e8825 when written); refused if production's body is anything else.
-- 3. crm_save_form_template(p_value) / crm_save_form_template_in(p_sub, p_value) — CRM · Manage (crm_manages(), the
--    sub-department's reach through crm_set_sub, as crm_save_settings_in); each template picked must be an Approved
--    WhatsApp template of THAT sub-department's list. Answers crm_settings_read(), as crm_save_settings does.
-- 4. The webhook's service role alone (as the auto-replies, mig 20261019120000):
--      crm_form_template_due(lead ids) — the Instant Form customers just taken in who are due their template;
--      crm_form_template_claim(contact, template, body) — keeps it as ours (kind template, auto, sent by nobody) under a
--                                                          per-customer lock, once;
--      then production's crm_auto_reply_done(id, wamid, error), unchanged (md5 3f2acc4812b6e0616fb1fd49412aee26 checked).
--    An auto template is no answer of ours to the screens (New, Attention, first reply), and it IS the template the reply
--    colours count from (shared/reply-groups.ts › replyAnchor).

do $$
declare v text;
begin
  select md5(prosrc) into v from pg_proc where oid = to_regprocedure('public.crm_auto_reply_done(uuid,text,text)');
  if v is distinct from '3f2acc4812b6e0616fb1fd49412aee26' then
    raise exception 'crm_auto_reply_done is not the body this migration was written against (md5 %) — read production''s again.', v;
  end if;
end $$;

alter table public.crm_sub_settings add column if not exists form_template jsonb;

-- 2. crm_sub_settings_json: formTemplate beside apptTypes, in production's body.
do $$
declare
  v_def text;
  v_md5 text;
  v_old constant text := $q$'apptTypes', s.appt_types))$q$;
  v_new constant text := $q$'apptTypes', s.appt_types, 'formTemplate', s.form_template))$q$;
begin
  select pg_get_functiondef(p.oid), md5(p.prosrc) into v_def, v_md5 from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = 'crm_sub_settings_json' and p.pronargs = 0;
  if v_def is null then raise exception 'crm_sub_settings_json() is missing.'; end if;
  if strpos(v_def, v_new) > 0 then return; end if; -- already swapped (this file run again)
  if v_md5 is distinct from '2e24cbf6e2822c8aea5e732f034e8825' then
    raise exception 'crm_sub_settings_json changed on production (md5 %) — rewrite this from its current body.', v_md5;
  end if;
  if strpos(v_def, v_old) = 0 then raise exception 'crm_sub_settings_json: the apptTypes line is gone.'; end if;
  execute replace(v_def, v_old, v_new);
end $$;

-- 1. Which language a form's answers ask for.
create or replace function public.crm_form_language(p_answers jsonb)
returns text language sql immutable set search_path = public as $$
  select case
    when a ~* '(chin|中|华|華|mandarin)' then 'zh'
    when a ~* '(eng|英)' then 'en'
    else 'other' end
    from (select coalesce((select x->>'a' from jsonb_array_elements(case when jsonb_typeof(p_answers) = 'array' then p_answers else '[]'::jsonb end) x
                            where coalesce(x->>'q', '') ~* '(language|语言|語言|bahasa)' limit 1), '') as a) t
$$;

-- 3. The save.
create or replace function public.crm_save_form_template(p_value jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_sub uuid := public.crm_cur_sub();
  v     jsonb;
  k     text;
  v_id  uuid;
begin
  if not crm_manages() then perform crm_deny('change the CRM''s settings'); end if;
  if p_value is null or jsonb_typeof(p_value) <> 'object' then
    raise exception 'Choose the templates first.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_value->'on') is distinct from 'boolean' then
    raise exception 'Say whether it is on or off.' using errcode = '22023';
  end if;
  v := jsonb_build_object('on', (p_value->>'on')::boolean);
  foreach k in array array['zh', 'en', 'other'] loop
    if coalesce(jsonb_typeof(p_value->k), 'null') = 'null' then
      v := v || jsonb_build_object(k, null);
      continue;
    end if;
    if jsonb_typeof(p_value->k) <> 'string' or p_value->>k !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'That template is not known.' using errcode = '22023';
    end if;
    v_id := (p_value->>k)::uuid;
    if not exists (select 1 from crm_templates t where t.id = v_id and t.sub_department_id = v_sub
                     and t.channel = 'whatsapp' and t.status = 'approved') then
      raise exception 'Only an Approved WhatsApp template of this list can be sent.' using errcode = '22023';
    end if;
    v := v || jsonb_build_object(k, v_id);
  end loop;
  perform public.crm_sub_settings_ensure(v_sub);
  update crm_sub_settings set form_template = v, updated_by = crm_me(), updated_at = now() where sub_department_id = v_sub;
  return crm_settings_read();
end $$;

create or replace function public.crm_save_form_template_in(p_sub uuid, p_value jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform crm_set_sub(p_sub);
  return crm_save_form_template(p_value);
end $$;

-- 4. Who is due a template: an Instant Form customer on WhatsApp whose form came within the hour (never an old lead on a
--    Meta retry or a backfill), to whom nothing of ours went yet but auto-replies (no template, no person's message that
--    was not refused), whose sub-department's own row (never IR's in its place) has it on and a template for the language.
create or replace function public.crm_form_template_due(p_lead_ids text[])
returns table (contact_id uuid, account_id text, customer text, first_name text, lang text, template_id uuid,
               meta_name text, language text, body text, parts jsonb)
language sql stable security definer set search_path = public as $$
  with c as (
    select c.id, c.account_id, c.external_id, c.name, public.crm_sub_of(c.account_id) as sub,
           public.crm_form_language(c.lead_form->'answers') as lang
      from crm_contacts c
     where c.lead_form->>'leadId' = any (coalesce(p_lead_ids, '{}'))
       and c.channel = 'whatsapp' and c.lead_form->>'kind' = 'instant'
       and (case when c.lead_form->>'at' ~ '^\d{4}-\d{2}-\d{2}' then (c.lead_form->>'at')::timestamptz end) > now() - interval '60 minutes'
       and not exists (select 1 from crm_messages m where m.contact_id = c.id and m.direction = 'out'
                         and (m.kind = 'template' or (not m.auto and m.status is distinct from 'failed')))
  ), pick as (
    select c.*, case c.lang when 'zh' then s.form_template->>'zh' when 'en' then s.form_template->>'en' else s.form_template->>'other' end as tid
      from c join crm_sub_settings s on s.sub_department_id = c.sub
     where s.form_template->'on' = 'true'::jsonb
  )
  select p.id, p.account_id, p.external_id, nullif(split_part(btrim(coalesce(p.name, '')), ' ', 1), ''), p.lang,
         t.id, t.meta_name, t.language, t.body, coalesce(t.parts, '{}'::jsonb)
    from pick p
    join crm_templates t on t.id = (case when p.tid ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then p.tid::uuid end)
   where t.sub_department_id = p.sub and t.channel = 'whatsapp' and t.status = 'approved' and t.meta_name is not null
$$;

-- …kept as ours before it goes, once: nothing if a template (or a person's message) went to the customer already.
create or replace function public.crm_form_template_claim(p_contact uuid, p_template uuid, p_body text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_body text := btrim(coalesce(p_body, ''));
  v_id   uuid;
begin
  if v_body = '' or char_length(v_body) > 4096 then return null; end if;
  if not exists (select 1 from crm_contacts c join crm_templates t on t.id = p_template
                  where c.id = p_contact and c.channel = 'whatsapp' and t.channel = 'whatsapp' and t.status = 'approved'
                    and t.sub_department_id = public.crm_sub_of(c.account_id)) then
    return null;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('crm_form_template:' || p_contact::text, 0));
  if exists (select 1 from crm_messages o where o.contact_id = p_contact and o.direction = 'out'
               and (o.kind = 'template' or (not o.auto and o.status is distinct from 'failed'))) then
    return null;
  end if;
  insert into crm_messages (contact_id, direction, kind, body, status, auto, sent_by, sent_at)
  values (p_contact, 'out', 'template', v_body, 'sent', true, null, now())
  returning id into v_id;
  return v_id;
end $$;

revoke execute on function public.crm_form_language(jsonb) from public, anon, authenticated;
revoke execute on function public.crm_save_form_template(jsonb) from public, anon;
revoke execute on function public.crm_save_form_template_in(uuid, jsonb) from public, anon;
revoke execute on function public.crm_form_template_due(text[]) from public, anon, authenticated;
revoke execute on function public.crm_form_template_claim(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.crm_form_language(jsonb) to service_role;
grant execute on function public.crm_save_form_template(jsonb) to authenticated;
grant execute on function public.crm_save_form_template_in(uuid, jsonb) to authenticated;
grant execute on function public.crm_form_template_due(text[]) to service_role;
grant execute on function public.crm_form_template_claim(uuid, uuid, text) to service_role;
