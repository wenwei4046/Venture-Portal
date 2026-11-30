-- Production's bodies of the functions mig 20261130041254 (form leads get their template at once) builds on or swaps a
-- statement into (pg_get_functiondef, read 2026-11-30 from production gixpptmfuryskbwkmiwz, read-only). The md5 of each
-- prosrc is checked by validate-crm-form-template.mjs against production's, so a copy that drifted from production fails.

-- crm_cur_sub()
CREATE OR REPLACE FUNCTION public.crm_cur_sub()
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  -- The sub-department this transaction's CRM writes are for: what crm_set_sub set, else the CRM's own (IR).
  return coalesce(nullif(current_setting('crm.sub', true), '')::uuid, crm_scope());
end $function$;

-- crm_set_sub(uuid)
CREATE OR REPLACE FUNCTION public.crm_set_sub(p_sub uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not crm_manages() then perform crm_deny('change the CRM''s settings'); end if;
  if p_sub is null or not exists (select 1 from comm_sub_departments where id = p_sub and is_active) then
    raise exception 'That sub-department is not known.' using errcode = '22023';
  end if;
  if not (p_sub = any (my_sub_departments('crm'))) then perform crm_deny('change another sub-department''s CRM'); end if;
  perform set_config('crm.sub', p_sub::text, true);
end $function$;

-- crm_sub_of(text)
CREATE OR REPLACE FUNCTION public.crm_sub_of(p_account text)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  -- A customer's sub-department: its number's or Page's brand's (The Conts IR, Dream Crafter DC), else the CRM's own.
  return coalesce(crm_brand_sub(crm_brand_of(p_account)), crm_scope());
end $function$;

-- crm_settings_of_sub(uuid)
CREATE OR REPLACE FUNCTION public.crm_settings_of_sub(p_sub uuid)
 RETURNS crm_sub_settings
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r crm_sub_settings;
begin
  -- A sub-department's settings, else the CRM's own (IR's) — a sub-department made after this has none until it is saved.
  select * into r from crm_sub_settings where sub_department_id = coalesce(p_sub, crm_scope());
  if r.sub_department_id is null then select * into r from crm_sub_settings where sub_department_id = crm_scope(); end if;
  return r;
end $function$;

-- crm_sub_settings_ensure(uuid)
CREATE OR REPLACE FUNCTION public.crm_sub_settings_ensure(p_sub uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare f crm_sub_settings := crm_settings_of_sub(crm_scope());
begin
  -- A sub-department's own row, made the first time it is written as a copy of the CRM's own (IR's) — so saving one part
  -- (the reply lines, the appointment types) leaves the rest as it read before.
  insert into crm_sub_settings (sub_department_id, reply_soon_h, reply_urgent_h, reply_overdue_h, suggest_template, auto_assign,
    push_messages, reminders, team_alerts, send_auto_reply, ft_even, appt_types, updated_by, updated_at)
  values (p_sub, coalesce(f.reply_soon_h, 3), coalesce(f.reply_urgent_h, 6), coalesce(f.reply_overdue_h, 9), coalesce(f.suggest_template, true),
    coalesce(f.auto_assign, true), coalesce(f.push_messages, true), coalesce(f.reminders, true), coalesce(f.team_alerts, false),
    coalesce(f.send_auto_reply, true), coalesce(f.ft_even, false), f.appt_types, crm_me(), now())
  on conflict (sub_department_id) do nothing;
end $function$;

-- crm_sub_settings_json()
CREATE OR REPLACE FUNCTION public.crm_sub_settings_json()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  return coalesce((select jsonb_object_agg(s.sub_department_id::text, jsonb_build_object(
      'replySoonH', s.reply_soon_h, 'replyUrgentH', s.reply_urgent_h, 'replyOverdueH', s.reply_overdue_h,
      'suggestTemplate', s.suggest_template, 'autoAssign', s.auto_assign, 'pushMessages', s.push_messages, 'reminders', s.reminders,
      'teamAlerts', s.team_alerts, 'sendAutoReply', s.send_auto_reply, 'ftEven', s.ft_even, 'apptTypes', s.appt_types))
    from crm_sub_settings s), '{}'::jsonb);
end $function$;

-- crm_settings_read()
CREATE OR REPLACE FUNCTION public.crm_settings_read()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s crm_sub_settings;
begin
  if crm_my_role() is null then return null; end if;
  s := public.crm_settings_of_sub(public.crm_cur_sub());
  return jsonb_build_object(
    'replySoonH', coalesce(s.reply_soon_h, 3), 'replyUrgentH', coalesce(s.reply_urgent_h, 6), 'replyOverdueH', coalesce(s.reply_overdue_h, 9),
    'suggestTemplate', coalesce(s.suggest_template, true), 'autoAssign', coalesce(s.auto_assign, true),
    'pushMessages', coalesce(s.push_messages, true), 'reminders', coalesce(s.reminders, true),
    'teamAlerts', coalesce(s.team_alerts, false), 'sendAutoReply', coalesce(s.send_auto_reply, true),
    'ftEven', coalesce(s.ft_even, false), 'scope', crm_scope(), 'bySub', public.crm_sub_settings_json());
end $function$;

-- crm_auto_reply_done(uuid,text,text)
CREATE OR REPLACE FUNCTION public.crm_auto_reply_done(p_id uuid, p_external_id text, p_error text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if nullif(btrim(coalesce(p_external_id, '')), '') is not null then
    update crm_messages set external_id = btrim(p_external_id) where id = p_id and auto and direction = 'out' and external_id is null;
  else
    update crm_messages set status = 'failed', error = left(coalesce(nullif(btrim(p_error), ''), 'Not sent'), 300)
     where id = p_id and auto and direction = 'out' and external_id is null;
  end if;
end $function$;
REVOKE EXECUTE ON FUNCTION public.crm_auto_reply_done(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.crm_auto_reply_done(uuid, text, text) TO service_role;
