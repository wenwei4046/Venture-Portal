-- LEAD VIEW › FOLLOW UP BY ITSELF (2026-12-23; the owner, of the CRM's day 3 / day 5 templates: "要在lead 这里有这个
-- template … 那边的删除，移到这边"; "我可以手动调整天数；并且可以发图片及影片", "还有文件"; then "客户从1/1进来 … 1月3日时，系统就会
-- 自动再发", "连发送时间都可以设定，比方说统一在第3天的12pm发送"). A customer who has not replied is sent a Reply template by
-- itself, on the days and at the times each brand picks; the template's files, buttons and languages go as they always
-- do (lead_flow_send), and a tapped button is answered by the template.
--
-- 1. lead_follow_up — a brand's setting: on / off, steps [{ day 2–7, time 'HH:MM', flowId }] (5 at most).
-- 2. lead_follow_ups — what went to whom; the chat as it was, put back if Meta took nothing.
-- 3. lead_follow_up_settings() (View) / lead_save_follow_up() (Manage, the Reply rules page).
-- 4. The scheduler's service role alone: lead_follow_up_due(now), lead_follow_up_start(contact, day), then the app sends
--    the outbox, then lead_follow_up_done(contact, day).
--    DAY 1 is the Malaysian day the customer came in: their first message after tapping an ad while Meta's 7 days from it
--    last (Messenger Platform policy, read 2026-12-23: "up to 7 days"), else their last message, with its 24 hours.
--    DUE: at the step's time, up to 3 hours late; Messenger or Instagram, not a test; no phone, hand-over, visit, sale,
--    Lost or Block; we wrote last; the customer quiet for 12 hours and we for 6; that day's step not sent in 8 days.

create table if not exists public.lead_follow_up (
  brand_id uuid primary key references public.lead_brands(id),
  active boolean not null default false,
  steps jsonb not null default '[]'::jsonb check (jsonb_typeof(steps) = 'array'),
  updated_by_name text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.lead_follow_up enable row level security;
revoke all on public.lead_follow_up from public, anon, authenticated;
drop trigger if exists audit_lead_follow_up on public.lead_follow_up;
create trigger audit_lead_follow_up after insert or update or delete on public.lead_follow_up for each row execute function public.audit_row_change();

create table if not exists public.lead_follow_ups (
  contact_id uuid not null references public.lead_contacts(id) on delete cascade,
  day smallint not null,
  flow_id uuid not null,
  flow_name text not null,
  at timestamptz not null default now(),
  state text not null default 'sending' check (state in ('sending', 'sent', 'failed')),
  error text,
  before jsonb not null,
  primary key (contact_id, day, at)
);
create index if not exists lead_follow_ups_at on public.lead_follow_ups (at);
alter table public.lead_follow_ups enable row level security;
revoke all on public.lead_follow_ups from public, anon, authenticated;

create or replace function public.lead_follow_up_settings()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public.lead_need(array['leads.view'], 'Lead View needs Lead View · View.');
  return coalesce((
    select jsonb_agg(jsonb_build_object('brandId', b.id, 'on', coalesce(f.active, false), 'steps', coalesce(f.steps, '[]'::jsonb),
             'sent', n.sent, 'replied', n.replied, 'failed', n.failed, 'lastError', n.err) order by b.sort_order, b.name)
      from public.lead_brands b
      left join public.lead_follow_up f on f.brand_id = b.id
      cross join lateral (
        select count(*) filter (where u.state = 'sent') sent, count(*) filter (where u.state = 'failed') failed,
               count(distinct u.contact_id) filter (where u.state = 'sent' and exists (
                 select 1 from public.lead_messages m where m.contact_id = u.contact_id and m.direction = 'in' and m.created_at > u.at)) replied,
               (array_agg(u.error order by u.at desc) filter (where u.state = 'failed'))[1] err
          from public.lead_follow_ups u join public.lead_contacts c on c.id = u.contact_id
         where c.brand_id = b.id and u.at > now() - interval '30 days') n
     where b.deleted_at is null), '[]'::jsonb);
end $$;

CREATE OR REPLACE FUNCTION public.lead_save_follow_up(p_brand uuid, p_on boolean, p_steps jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_steps jsonb;
begin
  PERFORM public.lead_need(array['leads.manage'], 'Reply rules need Lead View · Manage.');
  if not exists (select 1 from public.lead_brands where id = p_brand and deleted_at is null) then
    raise exception 'That brand is gone.' using errcode = 'P0002';
  end if;
  if p_on is null or jsonb_typeof(p_steps) is distinct from 'array' or jsonb_array_length(p_steps) > 5 then
    raise exception 'Follow-up takes 5 steps at most.' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_steps) x where jsonb_typeof(x) <> 'object' or coalesce(x->>'day', '') !~ '^[2-7]$') then
    raise exception 'A follow-up goes on day 2 to day 7; day 1 is the day the customer came in.' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_steps) x where coalesce(x->>'time', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') then
    raise exception 'Pick a time for every step.' using errcode = '22023';
  end if;
  if (select count(*) <> count(distinct x->>'day') from jsonb_array_elements(p_steps) x) then
    raise exception 'Two steps are on the same day.' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_steps) x
              where not exists (select 1 from public.lead_flows f where f.id::text = x->>'flowId' and f.deleted_at is null and jsonb_array_length(f.steps) > 0)) then
    raise exception 'Pick a reply template for every step.' using errcode = '22023';
  end if;
  if p_on and jsonb_array_length(p_steps) = 0 then
    raise exception 'Add a step before switching it on.' using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('day', (x->>'day')::int, 'time', x->>'time', 'flowId', x->>'flowId') order by (x->>'day')::int), '[]'::jsonb)
    into v_steps from jsonb_array_elements(p_steps) x;
  insert into public.lead_follow_up as f (brand_id, active, steps, updated_by_name)
  values (p_brand, p_on, v_steps, public.lead_actor_name())
  on conflict (brand_id) do update set active = excluded.active, steps = excluded.steps, updated_by_name = excluded.updated_by_name, updated_at = now()
  where (f.active, f.steps) is distinct from (excluded.active, excluded.steps);
end $$;

create or replace function public.lead_follow_up_due(p_now timestamptz default now(), p_contact uuid default null)
returns table (contact_id uuid, day integer, flow_id uuid)
language sql stable security definer set search_path = public as $$
  with c as (
    select c.id, f.steps, i.last_in, w.ad_in, w.ad_in + interval '7 days' > p_now as by_ad
      from public.lead_follow_up f
      join public.lead_contacts c on c.brand_id = f.brand_id
      cross join lateral (select max(m.created_at) as last_in from public.lead_messages m where m.contact_id = c.id and m.direction = 'in') i
      left join lateral (
        select min(m.created_at) as ad_in from public.lead_messages m
         where c.ad_id is not null and m.contact_id = c.id and m.direction = 'in'
           and m.created_at >= coalesce((select max(e.at) from public.lead_events e where e.contact_id = c.id and e.what like 'Came back from the ad %'), '-infinity')) w on true
     where f.active and (p_contact is null or c.id = p_contact)
       and c.last_at > p_now - interval '9 days'
       and c.channel in ('messenger', 'instagram') and c.page_id is not null and not c.is_test
       and c.phone is null and c.handed_sales_id is null and c.handed_at is null and c.appt_at is null and c.came_at is null
       and c.closed_at is null and c.lost_at is null and c.blocked_at is null and c.opt_in <> 'out'
       and i.last_in < p_now - interval '12 hours'
       and exists (select 1 from public.lead_messages m where m.contact_id = c.id and m.direction = 'out' and m.delivery <> 'failed' and m.created_at > i.last_in)
       and not exists (select 1 from public.lead_messages m where m.contact_id = c.id and m.direction = 'out' and m.delivery <> 'failed' and m.created_at > p_now - interval '6 hours')
  ), s as (
    select c.id, (x->>'day')::int as day, x->>'flowId' as flow,
           ((case when c.by_ad then c.ad_in else c.last_in end at time zone 'Asia/Kuala_Lumpur')::date + (x->>'day')::int - 1 + (x->>'time')::time) at time zone 'Asia/Kuala_Lumpur' as at,
           greatest(c.last_in + interval '24 hours', case when c.by_ad then c.ad_in + interval '7 days' end) - interval '10 minutes' as shuts
      from c cross join lateral jsonb_array_elements(c.steps) x
  )
  select distinct on (s.id) s.id, s.day, fl.id
    from s
    join public.lead_flows fl on fl.id::text = s.flow and fl.deleted_at is null and jsonb_array_length(fl.steps) > 0
   where p_now >= s.at and p_now < s.at + interval '3 hours' and p_now < s.shuts
     and not exists (select 1 from public.lead_follow_ups u where u.contact_id = s.id and u.day = s.day and u.at > p_now - interval '8 days')
   order by s.id, s.day desc
$$;

-- One follow-up written into the chat, asked again under the customer's lock; true when there is something to send.
create or replace function public.lead_follow_up_start(p_contact uuid, p_day integer, p_now timestamptz default now())
returns boolean language plpgsql security definer set search_path = public as $$
declare
  c public.lead_contacts;
  f public.lead_flows;
  v_msg bigint;
  v_event bigint;
begin
  select * into c from public.lead_contacts where id = p_contact for update;
  if not found then return false; end if;
  select fl.* into f from public.lead_follow_up_due(p_now, p_contact) x join public.lead_flows fl on fl.id = x.flow_id where x.day = p_day;
  if not found then return false; end if;
  select coalesce(max(id), 0) into v_msg from public.lead_messages where contact_id = p_contact;
  select coalesce(max(id), 0) into v_event from public.lead_events where contact_id = p_contact;
  insert into public.lead_follow_ups (contact_id, day, flow_id, flow_name, at, before)
  values (p_contact, p_day, f.id, f.name, p_now, jsonb_build_object('msg', v_msg, 'event', v_event, 'row', to_jsonb(c)));
  insert into public.lead_events (contact_id, what, actor_name) values (p_contact, left('Follow-up · day ' || p_day || ' — template ' || f.name, 200), 'Flow');
  perform public.lead_flow_send(p_contact, f, f.steps->0->>'id');
  -- Nobody has written back: the chat does not ask for an answer. A template that asks nothing leaves the reply to CS,
  -- not to the reply rules' welcome again (lead_flow_on_message reads the last Flow event).
  if (select flow_state from public.lead_contacts where id = p_contact) <> 'running'
     and not exists (select 1 from public.lead_events e where e.contact_id = p_contact and e.id > v_event and e.what like '%handed the customer to%') then
    insert into public.lead_events (contact_id, what, actor_name) values (p_contact, 'Follow-up handed the customer to Customer Service', 'Flow');
  end if;
  update public.lead_contacts set last_dir = 'out' where id = p_contact;
  if not exists (select 1 from public.lead_messages where contact_id = p_contact and id > v_msg and direction = 'out') then
    perform public.lead_follow_up_done(p_contact, p_day);
    return false;
  end if;
  return true;
end $$;

-- What became of it. Meta took none of it: the chat is put back as it was, and Reply rules counts it as not sent.
create or replace function public.lead_follow_up_done(p_contact uuid, p_day integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  u public.lead_follow_ups;
  b public.lead_contacts;
  v_err text;
begin
  perform 1 from public.lead_contacts where id = p_contact for update;
  select * into u from public.lead_follow_ups where contact_id = p_contact and day = p_day and state = 'sending';
  if not found then return false; end if;
  if exists (select 1 from public.lead_messages where contact_id = p_contact and id > (u.before->>'msg')::bigint and sender = 'flow' and external_id is not null) then
    update public.lead_follow_ups set state = 'sent', before = '{}'::jsonb where contact_id = p_contact and day = p_day and at = u.at;
    return true;
  end if;
  select delivery_error into v_err from public.lead_messages
   where contact_id = p_contact and id > (u.before->>'msg')::bigint and sender = 'flow' and delivery_error is not null order by id limit 1;
  update public.lead_follow_ups set state = 'failed', error = coalesce(v_err, 'Nothing to send.'), before = '{}'::jsonb where contact_id = p_contact and day = p_day and at = u.at;
  if not exists (select 1 from public.lead_messages where contact_id = p_contact and id > (u.before->>'msg')::bigint and sender <> 'flow') then
    delete from public.lead_messages where contact_id = p_contact and id > (u.before->>'msg')::bigint and sender = 'flow' and external_id is null;
    delete from public.lead_events where contact_id = p_contact and id > (u.before->>'event')::bigint and actor_name = 'Flow';
    b := jsonb_populate_record(null::public.lead_contacts, u.before->'row');
    update public.lead_contacts set flow_id = b.flow_id, flow_step = b.flow_step, flow_state = b.flow_state, flow_tries = b.flow_tries, flow_picked = b.flow_picked,
           flow_trail = b.flow_trail, ai_on = b.ai_on, ai_turns = b.ai_turns, last_at = b.last_at, last_dir = b.last_dir, last_text = b.last_text
     where id = p_contact;
  end if;
  return false;
end $$;

revoke execute on function public.lead_follow_up_settings(), public.lead_save_follow_up(uuid, boolean, jsonb) from public, anon;
grant execute on function public.lead_follow_up_settings(), public.lead_save_follow_up(uuid, boolean, jsonb) to authenticated;
revoke execute on function public.lead_follow_up_due(timestamptz, uuid), public.lead_follow_up_start(uuid, integer, timestamptz), public.lead_follow_up_done(uuid, integer) from public, anon, authenticated;
grant execute on function public.lead_follow_up_due(timestamptz, uuid), public.lead_follow_up_start(uuid, integer, timestamptz), public.lead_follow_up_done(uuid, integer) to service_role;

-- Saving asks its page, as the app's gate in lib/leads/actions.ts names it — Reply rules (Lead View · Manage).
CREATE OR REPLACE FUNCTION pg_temp.guard_put(p_sig text, p_new text)
RETURNS void
LANGUAGE plpgsql
AS $g$
DECLARE
  v_oid oid := p_sig::regprocedure;
  v_src text;
  v_def text;
  v_need text;
  v_n   integer;
BEGIN
  SELECT prosrc INTO v_src FROM pg_proc WHERE oid = v_oid;
  IF position(p_new IN v_src) > 0 THEN
    RETURN;
  END IF;
  SELECT count(*) INTO v_n FROM regexp_matches(v_src, 'PERFORM public\.tab_write_guard', 'g');
  IF v_n <> 0 THEN
    RAISE EXCEPTION '% already asks % page guards', p_sig, v_n;
  END IF;
  SELECT count(*) INTO v_n FROM regexp_matches(v_src, 'PERFORM public\.lead_need\([^;]*\);', 'g');
  IF v_n <> 1 THEN
    RAISE EXCEPTION '% asks lead_need % times, not once', p_sig, v_n;
  END IF;
  v_need := (regexp_match(v_src, '(PERFORM public\.lead_need\([^;]*\);)'))[1];
  v_def := pg_get_functiondef(v_oid);
  IF length(v_def) - length(replace(v_def, v_src, '')) <> length(v_src) THEN
    RAISE EXCEPTION '% — its body is not in its definition exactly once', p_sig;
  END IF;
  EXECUTE replace(v_def, v_src, replace(v_src, v_need, v_need || E'\n  ' || p_new));
  IF position(p_new IN (SELECT prosrc FROM pg_proc WHERE oid = v_oid)) = 0 THEN
    RAISE EXCEPTION '% — the new guard is not in place', p_sig;
  END IF;
END
$g$;

CREATE OR REPLACE FUNCTION pg_temp.tab_guard(p_sig text, p_pages text, p_wants text[])
RETURNS void
LANGUAGE plpgsql
AS $g$
BEGIN
  PERFORM pg_temp.guard_put(p_sig, format('PERFORM public.tab_write_guard(%s, ARRAY[%s]);', p_pages,
    array_to_string(ARRAY(SELECT quote_literal(w) FROM unnest(p_wants) w), ', ')));
END
$g$;
SELECT pg_temp.tab_guard('public.lead_save_follow_up(uuid, boolean, jsonb)',
  $$ARRAY['/leads/rules']$$, ARRAY['leads.manage']);

notify pgrst, 'reload schema';
