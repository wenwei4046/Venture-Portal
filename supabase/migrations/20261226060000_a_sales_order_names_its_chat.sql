-- A sales order of The Conts ERP names the chat that brought it (2026-12-26 — the user, of IR and DC: "Sales Person 可以选择已经开了
-- 单的 Sales Order，去 linkage with 其中一个 chat 或者 contact。这样我就知道这个 contact 是来自于哪一个 lead 的，也就知道是哪一个广告带来的顾客成功开完单了";
-- of what they track: "1. Sales order 2. Sales amount 3. Payment status", no margin; and of the CRM's Won: its figure "改成从 The
-- Conts ERP 那边拉过来", "不需要去 upload payment slip … Quotation 可以保留").
--
--   conts_order_chats        which order is which CRM customer's. One order, one customer; a customer may have several.
--   conts_order_chat_set     says it, or takes it back. The customer is Won with it, at the ERP's own figure.
--   member_conts_orders      IR's and DC's Insight: the orders, what each has received by its payment terms, and its chat.
--   crm_sales_orders         the CRM's sales figures: every order of the people one sees there, linked to a chat or not.
--
-- crm_contacts.won_amount is the ERP's from now on: the linked orders' total, kept as the ERP changes it, null while none is
-- linked. What salespeople typed until today stays in the log of each Won (crm_events, kind won).

-- ── Which order is whose ────────────────────────────────────────────────────
create table if not exists public.conts_order_chats (
  -- Not a reference to conts_orders: an order that leaves the portal and comes back is still its customer's.
  doc_no text primary key check (length(doc_no) between 1 and 60),
  contact_id uuid not null references public.crm_contacts(id) on delete cascade,
  -- What the customer was until this order made them Won, given back when it is taken off. Null: they were Won already.
  was jsonb,
  linked_by uuid references public.hr_staff_costs(id) on delete set null,
  linked_by_name text,
  linked_at timestamptz not null default now()
);
create index if not exists conts_order_chats_contact_idx on public.conts_order_chats (contact_id);
alter table public.conts_order_chats enable row level security;
revoke all on public.conts_order_chats from anon, authenticated;

-- The CRM's word for the company an order is of (crm_brand_of's).
create or replace function public.conts_side_brand(p_side text)
returns text language sql immutable set search_path to 'public'
as $function$ select case p_side when 'conts' then 'conts' when 'dream_crafter' then 'dc' end $function$;

-- ── The orders, as a salesperson's sales ────────────────────────────────────
-- Every signed order of our people (of one sub-department, or of these numbers): who sold it, what each holder's part of it is, and
-- where its money stands. One the ERP cancelled or put on hold is listed and says so; it is no sale. A draft, one no longer ours,
-- and one HR took out by hand (Not counted) are not listed.
create or replace function public.conts_sales_rows(p_sub_department uuid, p_docs text[])
returns table (doc_no text, sub_department_id uuid, brand text, order_id uuid, so_date date, month date, customer text, project text, total numeric, paid numeric, balance numeric,
               plan jsonb, payments jsonb, first_due numeric, first_in boolean, paid_up boolean, first_paid_on date, fully_paid_on date, stopped text, seller_id uuid, seller_name text, holders jsonb)
language plpgsql stable security definer set search_path to 'public'
as $function$
#variable_conflict use_column
begin
  return query
  select o.doc_no, f.sub_department_id, conts_side_brand(o.side), b.id, o.so_date, coalesce(b.period_month, date_trunc('month', o.so_date)::date), o.customer, o.project_name, o.total::numeric, o.paid::numeric, o.balance::numeric,
         o.plan, o.payments, o.first_due::numeric, o.first_in, o.paid_up, o.first_paid_on, o.fully_paid_on, w.why, coalesce(b.staff_id, s.staff_id), coalesce(h.employee_name, s.name),
         coalesce(case when exists (select 1 from sales_order_shares x where x.order_id = b.id) then (
                    select jsonb_agg(jsonb_build_object('id', p.staff_id, 'name', coalesce(ph.employee_name, ''), 'part', p.part) order by (p.staff_id = p.owner_staff_id) desc, ph.employee_name, p.staff_id)
                      from sales_order_parts(array[b.id]) p left join hr_staff_costs ph on ph.id = p.staff_id) end,
                  jsonb_build_array(jsonb_build_object('id', coalesce(b.staff_id, s.staff_id), 'name', coalesce(h.employee_name, s.name), 'part', 1)))
    from conts_orders o
    join conts_order_feeds f on f.side = o.side
    join conts_salespeople s on s.erp_id = o.erp_salesperson_id
    left join sales_orders b on b.order_no = o.doc_no and b.source = 'conts_erp'
    left join hr_staff_costs h on h.id = coalesce(b.staff_id, s.staff_id)
    cross join lateral (select conts_order_why_out(o, f, s.staff_id) as why) w
   where (p_sub_department is null or f.sub_department_id = p_sub_department) and (p_docs is null or o.doc_no = any (p_docs)) and b.excluded_reason is null
     and (w.why is null or (not o.gone and (o.on_hold or upper(o.status) in ('CANCELLED', 'ON_HOLD')) and conts_order_not_ours(o, f, s.staff_id) is null));
end $function$;

-- ── A customer's sale is what the ERP says of their orders ──────────────────
-- Volatile on purpose: asked again after waiting for another write, it answers what that one left.
create or replace function public.conts_won_amount(p_contact uuid)
returns numeric language plpgsql volatile security definer set search_path to 'public'
as $function$
begin
  return (select nullif(greatest(sum(r.total), 0), 0) from conts_sales_rows(null, array(select l.doc_no from conts_order_chats l where l.contact_id = p_contact)) r where r.stopped is null);
end $function$;

-- An order changed: its customer's figure follows.
create or replace function public.conts_won_follow(p_doc text)
returns void language plpgsql security definer set search_path to 'public'
as $function$
declare v_contact uuid := (select l.contact_id from conts_order_chats l where l.doc_no = p_doc); v_amount numeric;
begin
  if v_contact is null then return; end if;
  v_amount := conts_won_amount(v_contact);
  update crm_contacts c set won_amount = v_amount where c.id = v_contact and c.won_amount is distinct from v_amount;
end $function$;
create or replace function public.conts_orders_won()
returns trigger language plpgsql security definer set search_path to 'public'
as $function$
begin
  perform conts_won_follow(coalesce(new.doc_no, old.doc_no));
  return null;
end $function$;
create or replace trigger conts_orders_won after insert or update or delete on public.conts_orders for each row execute function public.conts_orders_won();
-- HR's Not counted, and counted again: after sales_order_exclusions_apply has written it on the bill (triggers run by name).
create or replace function public.sales_order_exclusions_won()
returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare v_doc text;
begin
  select b.order_no into v_doc from sales_orders b where b.id = coalesce(new.order_id, old.order_id) and b.source = 'conts_erp';
  if found then perform conts_won_follow(v_doc); end if;
  return null;
end $function$;
create or replace trigger sales_order_exclusions_won after insert or delete on public.sales_order_exclusions for each row execute function public.sales_order_exclusions_won();

-- ── Who may link an order ───────────────────────────────────────────────────
-- As a customer is worked (crm_can_reply): anybody's with CRM · Edit at All, one's own line's with Edit at Own.
create or replace function public.conts_link_reach(p_brand text, out everybody boolean, out staff uuid[])
language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  everybody := false; staff := '{}';
  if crm_my_role() is null or not coalesce(p_brand = any (crm_my_brands()), false) then return; end if;
  everybody := coalesce(crm_can('edit', 'all'), false);
  if not everybody and coalesce(crm_can('edit', 'own'), false) then staff := array(select l.staff from crm_my_lines() l where l.brand = p_brand); end if;
end $function$;

alter table public.crm_events drop constraint if exists crm_events_kind_check;
alter table public.crm_events add constraint crm_events_kind_check check (kind in ('won', 'lost', 'moved', 'shared', 'share_declined', 'move_declined', 'assigned', 'first_reply', 'appt_booked', 'appt_changed',
  'appt_cancelled', 'visit', 'status', 'reminded', 'up_next', 'order'));

-- An order's customer: the one it is linked to, another one, or (null) nobody. Both sides are asked for: the order, by whose it is;
-- the customer, as for a reply. The link in place is changed by whoever made it or works the customer it names.
create or replace function public.conts_order_chat_set(p_doc text, p_contact uuid)
returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_me uuid := crm_me(); v_reach record; o record; c crm_contacts; l conts_order_chats; v_linked boolean; v_other text;
begin
  if v_me is null then perform crm_deny('link a sales order'); end if;
  perform conts_orders_alone();
  select * into o from conts_sales_rows(null, array[p_doc]);
  if not found then raise exception 'This order is no longer in your list. Refresh and look again.' using errcode = '22023'; end if;
  select * into v_reach from conts_link_reach(o.brand);
  if not v_reach.everybody and not exists (select 1 from jsonb_array_elements(o.holders) h where (h ->> 'id')::uuid = any (v_reach.staff)) then perform crm_deny('link this sales order'); end if;
  select * into l from conts_order_chats where doc_no = p_doc;
  v_linked := found;
  if v_linked and l.contact_id = p_contact then return jsonb_build_object('contact', p_contact, 'amount', (select k.won_amount from crm_contacts k where k.id = p_contact)); end if;
  if v_linked and l.linked_by is distinct from v_me and not crm_can_reply(l.contact_id) then
    raise exception '% linked this order to another customer. Ask them to change it.', coalesce(l.linked_by_name, 'Somebody') using errcode = '42501';
  end if;

  if p_contact is not null then
    if o.stopped is not null then raise exception '%: it cannot be linked.', o.stopped using errcode = '22023'; end if;
    select * into c from crm_contacts where id = p_contact for update;
    if not found or not crm_can_reply(p_contact) then perform crm_deny('link this customer'); end if;
    if coalesce(crm_brand_of(c.account_id), o.brand) <> o.brand then
      raise exception 'This order is from %. Link one of its own customers.', case o.brand when 'dc' then 'Dream Crafter' else 'The Conts' end using errcode = '22023';
    end if;
  end if;

  if v_linked then
    delete from conts_order_chats where doc_no = p_doc;
    -- Won by this order alone, they are what they were before it. Won by another one too, that one carries what they were.
    select x.doc_no into v_other from conts_order_chats x where x.contact_id = l.contact_id order by x.linked_at, x.doc_no limit 1;
    if v_other is not null then update conts_order_chats x set was = l.was where x.doc_no = v_other and x.was is null; end if;
    update crm_contacts k set won_amount = conts_won_amount(k.id) where k.id = l.contact_id;
    if l.was is not null and v_other is null and not exists (select 1 from crm_appointments a where a.contact_id = l.contact_id and a.outcome = 'won') then
      update crm_contacts k set status = l.was ->> 'status', lost_reason = l.was ->> 'lost_reason', lost_note = l.was ->> 'lost_note', previous_status = l.was ->> 'previous_status'
       where k.id = l.contact_id and k.status = 'won';
    end if;
    insert into crm_events (kind, contact_id, actor, owner, data)
    select 'order', k.id, v_me, k.assigned_to, jsonb_build_object('doc', p_doc, 'on', false) from crm_contacts k where k.id = l.contact_id;
  end if;
  if p_contact is null then return jsonb_build_object('contact', null); end if;

  insert into conts_order_chats (doc_no, contact_id, was, linked_by, linked_by_name)
  values (p_doc, p_contact, case when c.status <> 'won' then jsonb_build_object('status', c.status, 'lost_reason', c.lost_reason, 'lost_note', c.lost_note, 'previous_status', c.previous_status) end,
          v_me, (select h.employee_name from hr_staff_costs h where h.id = v_me));
  insert into crm_events (kind, contact_id, actor, owner, data) values ('order', p_contact, v_me, c.assigned_to, jsonb_build_object('doc', p_doc, 'amount', o.total, 'on', true));
  update crm_contacts k set status = 'won', won_amount = conts_won_amount(k.id), lost_reason = null, lost_note = null, previous_status = null where k.id = p_contact returning * into c;
  return jsonb_build_object('contact', p_contact, 'amount', c.won_amount);
end $function$;

-- ── IR's and DC's Insight ───────────────────────────────────────────────────
-- One's own orders and those of the people under one; somebody the Principal views; or (p_whole) the sub-department's, for the
-- Principal viewing nobody. Each asks what the order books ask. Null: this sub-department's orders are not The Conts ERP's.
-- Every month at once: an order's last payment comes months after it was signed.
create or replace function public.member_conts_orders(p_sub_department uuid, p_staff uuid default null, p_whole boolean default false)
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $function$
declare v_scheme uuid; v_who uuid; v_brand text; v_reach record;
begin
  if p_whole then v_scheme := member_principal_department_scheme(p_sub_department);
  elsif p_staff is not null then v_scheme := member_principal_context(p_staff, p_sub_department); v_who := p_staff;
  else v_scheme := member_insight_scheme(p_sub_department); v_who := member_staff_id();
  end if;
  select conts_side_brand(f.side) into v_brand from conts_order_feeds f where f.sub_department_id = p_sub_department;
  if not found then return null; end if;
  select * into v_reach from conts_link_reach(v_brand);
  return (
    with held as materialized (
      select r.*, array(select (h ->> 'id')::uuid from jsonb_array_elements(r.holders) h) as who from conts_sales_rows(p_sub_department, null) r
    ), seen as (
      select array_agg(x.id) as ids from (select distinct unnest(held.who) as id from held) x where p_whole or x.id = v_who or member_team_has(v_scheme, v_who, x.id)
    )
    select jsonb_build_object(
      'syncedAt', (select y.finished_at from conts_order_sync y where y.id),
      'orders', coalesce((select jsonb_agg(jsonb_build_object(
          'doc', r.doc_no, 'id', r.order_id, 'date', r.so_date, 'month', to_char(r.month, 'YYYY-MM'), 'customer', r.customer, 'project', r.project, 'total', r.total, 'paid', r.paid, 'balance', r.balance,
          'steps', coalesce((select jsonb_agg(jsonb_build_object('label', p ->> 'label', 'bp', (p ->> 'bp')::numeric, 'amount', (p ->> 'amount')::numeric, 'paid', (p ->> 'paid')::numeric,
                                                                'waiting', (p ->> 'waiting')::numeric, 'received', coalesce((p ->> 'received')::boolean, false)) order by (p ->> 'seq')::integer)
                               from jsonb_array_elements(r.plan) p where (p ->> 'amount')::numeric > 0), '[]'::jsonb),
          'payments', coalesce((select jsonb_agg(jsonb_build_object('on', p ->> 'on', 'amount', (p ->> 'amount')::numeric) order by p ->> 'on') from jsonb_array_elements(r.payments) p), '[]'::jsonb),
          'firstIn', r.first_in, 'firstOn', r.first_paid_on, 'paidUp', r.paid_up, 'fullOn', r.fully_paid_on, 'stopped', r.stopped,
          'seller', jsonb_build_object('id', r.seller_id, 'name', r.seller_name), 'holders', r.holders,
          'chat', case when l.contact_id is not null then jsonb_build_object('contact', l.contact_id, 'by', l.linked_by_name, 'at', l.linked_at) end,
          'canLink', v_reach.everybody or r.who && v_reach.staff) order by r.so_date desc, r.doc_no desc)
        from held r cross join seen left join conts_order_chats l on l.doc_no = r.doc_no where r.who && seen.ids), '[]'::jsonb)));
end $function$;

-- ── The CRM's sales figures ─────────────────────────────────────────────────
-- Everybody's for whoever sees everybody's CRM, else one's own line's; of the companies one's CRM shows.
create or replace function public.crm_sales_orders()
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $function$
declare v_all boolean := coalesce(crm_sees_all(), false); v_brands text[];
begin
  if crm_my_role() is null then return '[]'::jsonb; end if;
  v_brands := crm_my_brands();
  return coalesce((
    with mine as materialized (select l.brand, l.staff from crm_my_lines() l where not v_all)
    select jsonb_agg(jsonb_build_object('doc', r.doc_no, 'brand', r.brand, 'date', r.so_date, 'customer', r.customer, 'project', r.project, 'total', r.total, 'paid', r.paid, 'firstIn', r.first_in, 'paidUp', r.paid_up,
                                        'stopped', r.stopped, 'seller', r.seller_id, 'sellerName', r.seller_name, 'holders', h.held, 'contact', l.contact_id) order by r.so_date desc, r.doc_no desc)
      from conts_sales_rows(null, null) r left join conts_order_chats l on l.doc_no = r.doc_no
      -- A shared order: only the parts of one's own line, so its figures are the line's.
      cross join lateral (select case when v_all then r.holders else (select jsonb_agg(x.held order by x.n) from jsonb_array_elements(r.holders) with ordinality x(held, n)
                                                                        join mine on mine.brand = r.brand and mine.staff = (x.held ->> 'id')::uuid) end as held) h
     where r.brand = any (v_brands) and h.held is not null), '[]'::jsonb);
end $function$;

-- ── The CRM's own functions: production's bodies, the statements named swapped and nothing else ──
-- (as 20261226030100: whitespace-blind, each there exactly once, one already swapped left alone). Their md5 on 2026-12-26:
--   crm_visit_outcome f092cb003094ada2adc6855298c25955 · crm_set_won_files 84dbf4f0bd71f02b39df6586a944ce39
--   crm_pulse 72b7bf21e75ed69688e6f094cc4e3ff3
create or replace function pg_temp.swap_all(p_sig regprocedure, p_swaps text[])
returns void language plpgsql as $fn$
declare
  v_def text := pg_get_functiondef(p_sig); v_was text := v_def;
  v_old text; v_new text; v_pat text; v_n integer;
begin
  for i in 1 .. array_length(p_swaps, 1) loop
    v_old := p_swaps[i][1]; v_new := p_swaps[i][2];
    if strpos(v_def, v_new) > 0 then continue; end if;
    v_pat := regexp_replace(regexp_replace(v_old, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g'), '\s+', '\\s+', 'g');
    select count(*) into v_n from regexp_matches(v_def, v_pat, 'g');
    if v_n <> 1 then
      raise exception '%: statement % is there % times, not once — production changed since this migration was written', p_sig, i, v_n;
    end if;
    v_def := replace(v_def, (regexp_match(v_def, '(' || v_pat || ')'))[1], v_new);
  end loop;
  if v_def <> v_was then execute v_def; end if;
end $fn$;

-- Won asks for no amount and no bank slip: the quotation, as before. Its figure is the ERP's, now or once an order is linked.
select pg_temp.swap_all('public.crm_visit_outcome(uuid, boolean, text, numeric, text, text)', array[
  [$q$if p_outcome = 'won' and coalesce(p_amount, 0) <= 0 then raise exception 'Enter the amount of the sale.' using errcode = '22023'; end if;$q$,
   $q$-- (20261226060000) No amount is typed: a sale is what The Conts ERP says of the orders linked to the customer.$q$],
  [$q$if p_outcome = 'won' and (a.won_quote_path is null or a.won_slip_path is null) then raise exception 'Attach the quotation and the bank slip first.' using errcode = '22023'; end if;$q$,
   $q$if p_outcome = 'won' and a.won_quote_path is null then raise exception 'Attach the quotation first.' using errcode = '22023'; end if;$q$],
  [$q$won_amount = case when p_outcome = 'won' then round(p_amount, 2) else won_amount end,$q$,
   $q$won_amount = case when p_outcome = 'won' then conts_won_amount(a.contact_id) else won_amount end,$q$]]);
select pg_temp.swap_all('public.crm_set_won_files(uuid, text, text, text, text)', array[
  [$q$if p_quote_path is null or p_slip_path is null then
    raise exception 'Attach the quotation and the bank slip.' using errcode = '22023';$q$,
   $q$if p_quote_path is null then
    raise exception 'Attach the quotation.' using errcode = '22023';$q$],
  -- A page opened before today still sends a slip: kept as it always was.
  [$q$won_slip_path = p_slip_path, won_slip_name = left(nullif(trim(coalesce(p_slip_name, '')), ''), 200)$q$,
   $q$won_slip_path = coalesce(p_slip_path, won_slip_path), won_slip_name = case when p_slip_path is null then won_slip_name else left(nullif(trim(coalesce(p_slip_name, '')), ''), 200) end$q$],
  [$q$or not exists (select 1 from file_objects f where f.bucket_id = 'crm-media' and f.name = p_slip_path) then$q$,
   $q$or (p_slip_path is not null and not exists (select 1 from file_objects f where f.bucket_id = 'crm-media' and f.name = p_slip_path)) then$q$]]);

-- The screens are told when an order, its link or a share of it moves (crm_sales_orders is read with the rest of the CRM).
select pg_temp.swap_all('public.crm_pulse()', array[[
  $q$(SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_staff_leave),$q$,
  $q$(SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.crm_staff_leave),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.conts_orders),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.conts_salespeople),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.conts_order_chats),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.sales_orders WHERE source = 'conts_erp'),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.sales_order_shares),$q$]]);

-- ── The customers Won until today ───────────────────────────────────────────
-- Their typed amounts are in their Won's own log line; the figure waits for the order.
update public.crm_contacts c set won_amount = null
 where c.won_amount is not null and not exists (select 1 from public.conts_order_chats l where l.contact_id = c.id)
   and exists (select 1 from public.crm_events e where e.contact_id = c.id and e.kind = 'won' and (e.data ->> 'amount')::numeric is not null);

-- ── Who may call what ───────────────────────────────────────────────────────
revoke all on function public.conts_side_brand(text), public.conts_sales_rows(uuid, text[]), public.conts_won_amount(uuid), public.conts_won_follow(text), public.conts_orders_won(), public.sales_order_exclusions_won(),
  public.conts_link_reach(text) from public, anon, authenticated;
grant execute on function public.conts_side_brand(text), public.conts_sales_rows(uuid, text[]), public.conts_won_amount(uuid), public.conts_won_follow(text), public.conts_orders_won(), public.sales_order_exclusions_won(),
  public.conts_link_reach(text) to service_role;
revoke all on function public.conts_order_chat_set(text, uuid), public.member_conts_orders(uuid, uuid, boolean), public.crm_sales_orders() from public, anon;
grant execute on function public.conts_order_chat_set(text, uuid), public.member_conts_orders(uuid, uuid, boolean), public.crm_sales_orders() to authenticated, service_role;

select public.audit_register('conts_order_chats', 'Sales orders linked to CRM chats', 'Revenue', '{revenue,crm_manage}', p_keys => '{doc_no}', p_labels => '{doc_no,contact_id}');

notify pgrst, 'reload schema';
