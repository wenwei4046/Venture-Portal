-- Production's own copies of the functions 20261226060000 changes or leans on, as pg_get_functiondef gave them on 2026-12-26
-- (validate-conts-order-chats.mjs checks each by its md5). Never edited by hand.

CREATE OR REPLACE FUNCTION public.crm_brand_of(p_account text)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
BEGIN
  RETURN CASE p_account
    WHEN '1438056256053876' THEN 'conts'  -- WhatsApp 018-358 0219
    WHEN '102351059576534'  THEN 'conts'  -- Page: The Conts Property Management
    WHEN '1422533724269131' THEN 'dc'     -- WhatsApp 018-907 9042
    WHEN '478652958664343'  THEN 'dc'     -- Page: Dream Crafter Design
  END;
END
$function$
;

CREATE OR REPLACE FUNCTION public.crm_deny(p_what text)
 RETURNS void
 LANGUAGE plpgsql
 IMMUTABLE
AS $function$
begin
  raise exception 'You may not %.', p_what using errcode = '42501';
end $function$
;

CREATE OR REPLACE FUNCTION public.crm_can_reply(p_contact uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (
    select 1 from crm_contacts c
     where c.id = p_contact
       and (public.crm_brand_of(c.account_id) is null or public.crm_brand_of(c.account_id) = any (public.crm_my_brands()))
       and (
         (crm_my_role() is not null and public.crm_can('edit', 'all'))
         or (crm_my_role_in(crm_brand_line(public.crm_brand_of(c.account_id))) in ('hod', 'stl', 'tl', 'ta', 'rs') and public.crm_can('edit', 'own')
             and (coalesce(public.crm_brand_of(c.account_id), 'conts'), coalesce(c.assigned_to, c.team_id)) in (select l.brand, l.staff from crm_my_lines() l))
         or (crm_my_role() is not null and public.crm_can('edit', 'own')
             and exists (select 1 from crm_contact_shares s where s.contact_id = c.id and s.staff_id = crm_me()))
       )
  )
$function$
;

CREATE OR REPLACE FUNCTION public.crm_contacts_status_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.status in ('won', 'lost') and new.status is distinct from old.status then
    insert into crm_events (kind, contact_id, actor, owner, data)
    values (new.status, new.id, crm_me(), new.assigned_to,
            case when new.status = 'won'
              then jsonb_build_object('amount', new.won_amount)
              else jsonb_build_object('reason', new.lost_reason, 'note', new.lost_note) end);
  end if;
  return new;
end $function$
;

CREATE OR REPLACE FUNCTION public.crm_visit_outcome(p_appointment uuid, p_came boolean, p_outcome text, p_amount numeric DEFAULT NULL::numeric, p_reason text DEFAULT NULL::text, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  a crm_appointments;
  c crm_contacts;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_keys boolean;
begin
  select * into a from crm_appointments where id = p_appointment;
  if a.id is null or not crm_can_reply(a.contact_id) then perform crm_deny('mark this visit'); end if;
  if a.state <> 'booked' and not (coalesce(p_outcome, '') in ('follow_up', 'won', 'lost') and a.state in ('attended', 'no_show') and a.outcome is distinct from 'won' and not exists (select 1 from crm_contacts w where w.id = a.contact_id and w.status = 'won')) then raise exception 'This visit is already marked.' using errcode = '22023'; end if;
  if p_came is null or p_outcome not in ('follow_up', 'won', 'lost', 'rebooked') then
    raise exception 'Choose what happened.' using errcode = '22023';
  end if;
  select coalesce(bool_or(s.key_handover), false) into v_keys from crm_showrooms s where s.id = a.showroom;
  if v_keys and p_came and a.state <> 'attended' and a.key_back_path is null then
    raise exception 'Take a photo of the key returned first.' using errcode = '22023';
  end if;
  if v_keys and not p_came and a.key_out_path is not null and a.key_back_path is null then
    raise exception 'The key was collected: take a photo of it returned first.' using errcode = '22023';
  end if;
  if p_outcome = 'rebooked' and p_came then raise exception 'Rebook is for a No show.' using errcode = '22023'; end if;
  if p_outcome = 'won' and not p_came then raise exception 'A customer who did not come cannot be Won here.' using errcode = '22023'; end if;
  if p_outcome = 'won' and coalesce(p_amount, 0) <= 0 then raise exception 'Enter the amount of the sale.' using errcode = '22023'; end if;
  if p_outcome = 'won' and (a.won_quote_path is null or a.won_slip_path is null) then raise exception 'Attach the quotation and the bank slip first.' using errcode = '22023'; end if;
  if p_outcome = 'lost' and (p_reason is null or p_reason not in ('too_expensive', 'bought_elsewhere', 'no_response', 'not_suitable', 'not_ready', 'other')) then
    raise exception 'A Lost customer needs a reason.' using errcode = '22023';
  end if;
  if p_outcome = 'lost' and p_reason = 'other' and v_note is null then
    raise exception 'Say what happened when the reason is Other.' using errcode = '22023';
  end if;
  if p_outcome = 'lost' and p_reason = 'no_response' and p_came then
    raise exception 'Unreachable is for a No show.' using errcode = '22023';
  end if;

  update crm_appointments
     set state = case when p_came then 'attended' else 'no_show' end, outcome = p_outcome,
         marked_by = crm_me(), marked_at = now()
   where id = p_appointment returning * into a;

  update crm_contacts set
    status = case p_outcome when 'won' then 'won' when 'lost' then 'lost' when 'rebooked' then status else 'follow_up' end,
    won_amount = case when p_outcome = 'won' then round(p_amount, 2) else won_amount end,
    lost_reason = case when p_outcome = 'lost' then p_reason when p_outcome = 'won' or p_outcome = 'follow_up' then null else lost_reason end,
    lost_note = case when p_outcome = 'lost' and p_reason = 'other' then v_note when p_outcome = 'lost' then null else lost_note end,
    previous_status = null
   where id = a.contact_id returning * into c;
  return to_jsonb(a) || jsonb_build_object('contact_status', c.status, 'won_amount', c.won_amount);
end $function$
;

CREATE OR REPLACE FUNCTION public.crm_set_won_files(p_appointment uuid, p_quote_path text, p_quote_name text, p_slip_path text, p_slip_name text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare a crm_appointments;
begin
  select * into a from crm_appointments where id = p_appointment;
  if a.id is null or not crm_can_reply(a.contact_id) then perform crm_deny('attach files to this visit'); end if;
  if a.state <> 'booked' and not (a.state in ('attended', 'no_show') and a.outcome is distinct from 'won' and not exists (select 1 from crm_contacts w where w.id = a.contact_id and w.status = 'won')) then raise exception 'This visit is already marked.' using errcode = '22023'; end if;
  if p_quote_path is null or p_slip_path is null then
    raise exception 'Attach the quotation and the bank slip.' using errcode = '22023';
  end if;
  if p_quote_path !~ ('^' || a.contact_id::text || '/[A-Za-z0-9._-]{1,120}$')
     or p_slip_path !~ ('^' || a.contact_id::text || '/[A-Za-z0-9._-]{1,120}$') then
    raise exception 'That file is not in this customer''s folder.' using errcode = '22023';
  end if;
  if not exists (select 1 from file_objects f where f.bucket_id = 'crm-media' and f.name = p_quote_path)
     or not exists (select 1 from file_objects f where f.bucket_id = 'crm-media' and f.name = p_slip_path) then
    raise exception 'A file did not arrive. Try again.' using errcode = '22023';
  end if;
  update crm_appointments
     set won_quote_path = p_quote_path, won_quote_name = left(nullif(trim(coalesce(p_quote_name, '')), ''), 200),
         won_slip_path = p_slip_path, won_slip_name = left(nullif(trim(coalesce(p_slip_name, '')), ''), 200)
   where id = p_appointment returning * into a;
  return to_jsonb(a);
end $function$
;

CREATE OR REPLACE FUNCTION public.crm_pulse()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_me uuid;
BEGIN
  IF NOT coalesce(public.crm_can('view', 'own'), false) THEN
    RAISE EXCEPTION 'The CRM is not part of your title''s permissions. Ask your administrator.' USING ERRCODE = '42501';
  END IF;
  v_me := public.crm_me();
  RETURN (SELECT jsonb_build_object(
    'me', auth.uid(),
    -- Every transaction below this one has ended: the next look asks for what was written from here on.
    'tx', pg_snapshot_xmin(pg_current_snapshot())::text::bigint,
    'at', now(),
    'contacts', (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_contacts),
    'messages', (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_messages),
    'events',   (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_events),
    -- Everything else a screen shows, table by table; one's own marks and lists by one's own rows alone.
    'rest', concat_ws('|',
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_appointments),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_showrooms),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_showroom_drafts),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_templates),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_forms),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_notes),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_invites),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_contact_shares),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_contact_labels),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_auto_replies),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_ad_assign),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_ad_names),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_fulltime_rules),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_partner_links),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_partner_bookings),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_staff_leave),
      (SELECT count(*) FROM public.crm_events WHERE kind = 'up_next'),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_contact_prefs WHERE staff_id = v_me),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_message_hides WHERE staff_id = v_me),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_message_stars WHERE staff_id = v_me),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_labels WHERE staff_id = v_me),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_quick_replies WHERE staff_id = v_me),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_staff_prefs WHERE staff_id = v_me)),
    -- Who is who and who may see what: the charts, the titles, the permission cells. A move here may change which customers
    -- one sees though no customer changed. A login only stamps its users row (last seen), so of users what decides counts.
    'access', concat_ws('|',
      (SELECT concat_ws('.', count(*), sum(hashtextextended(concat_ws(',', id, role, is_active), 0))) FROM public.users),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.hr_staff_costs),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.titles),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_role_map),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_staff),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_settings),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_sub_settings),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.comm_hierarchy),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.comm_schemes),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.comm_sub_departments),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.comm_sub_department_directors),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.permission_templates),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.permission_template_grants),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.permission_key_actions),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.permission_cell_keys),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.role_default_permissions),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.title_permissions),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.user_permissions),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.user_permission_cells),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.user_crm_brands),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.user_sub_department_reach))));
END
$function$
;

CREATE OR REPLACE FUNCTION public.sales_order_parts(p_orders uuid[])
 RETURNS TABLE(order_id uuid, staff_id uuid, part numeric, owner_staff_id uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 WITH o AS (
  SELECT so.id,so.staff_id FROM public.sales_orders so WHERE so.id=ANY(p_orders)
 ), held AS (
  SELECT sh.order_id,sh.staff_id,sh.share_pct FROM public.sales_order_shares sh JOIN o ON o.id=sh.order_id
  WHERE sh.staff_id IS DISTINCT FROM o.staff_id AND sh.share_pct>0 AND sh.share_pct<1
 ), given AS (
  SELECT h.order_id,sum(h.share_pct) AS pct FROM held h GROUP BY h.order_id HAVING sum(h.share_pct)<1
 )
 SELECT o.id,o.staff_id,1-coalesce(g.pct,0),o.staff_id FROM o LEFT JOIN given g ON g.order_id=o.id
 UNION ALL
 SELECT h.order_id,h.staff_id,h.share_pct,o.staff_id FROM held h JOIN given g ON g.order_id=h.order_id JOIN o ON o.id=h.order_id
$function$
;
