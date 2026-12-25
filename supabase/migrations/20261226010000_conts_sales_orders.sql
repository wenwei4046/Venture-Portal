-- The Conts ERP's sales orders on Commission Calculation (2026-12-25 — the user, circling DC and IR: "在 commission calculation 这边，
-- 我要你 link 一个 API for the conts ERP。那边开的 sales order 可以直接 link 过来这里，但要基于 revenue team：只针对我们 revenue team 的人；
-- 不是我们 revenue team 里面的人，就不需要把 sales order link 过来。这样我才能 track 到 total sales order 的 amount"; then: "The Conts 的 sales
-- 属于 IR 的 Revenue Sub-Department · Dreamcrafter 属于 DC"; and of what the two companies pay Venture: "是 10% of the total sales …
-- First payment 收到后，我们就会 claim 他 total revenue 50% 的 10% · 最后一个 payment 从 customer 那边收完之后，我们就会 claim 他 balance 50%").
--
--   conts_order_feeds   which company's orders are which sub-department's, what is billed to it and in what parts, from when.
--   conts_salespeople   who sells in The Conts ERP, by name, and who they are here. Their orders come only once they are somebody of ours.
--   conts_orders        the mirror: our people's orders as the ERP has them now. Written by a sync alone.
--   conts_order_sync    one row: the sync running or last finished.
--   conts_claims, conts_claim_lines   what was billed to The Conts / Dream Crafter, order by order.
--
-- From the mirror each order becomes a bill of its month (sales_orders, source conts_erp), so Comm Cal, the engine and the closes
-- read IR and DC as they read Fair. The mirror stays when a month is paid and its bills are locked: a customer's last payment
-- comes months later, and the second claim waits on it.
--
-- The portal reads the ERP (it is never pushed to) with the key the SKU link already holds. A sync is written by the portal's
-- server alone, which proves itself with that key (its sha256 is conts_sku_sync.key_hash): no browser can hand in an order.
-- RLS on, no policy: every read and write goes through the functions below. Nothing here touches Fair: its feed is source
-- erp_sync and its own.

-- ── A source of its own ─────────────────────────────────────────────────────
alter table public.sales_import_batches drop constraint if exists sales_import_batches_source_check;
alter table public.sales_import_batches add constraint sales_import_batches_source_check check (source in ('file', 'erp_sync', 'conts_erp'));
alter table public.sales_orders drop constraint if exists sales_orders_source_check;
alter table public.sales_orders add constraint sales_orders_source_check check (source in ('file', 'erp_sync', 'conts_erp'));
create unique index if not exists uq_sales_orders_conts_doc_no on public.sales_orders (order_no) where source = 'conts_erp';

-- ── Tables ──────────────────────────────────────────────────────────────────
create table if not exists public.conts_order_feeds (
  sub_department_id uuid primary key references public.comm_sub_departments(id) on delete restrict,
  side text not null unique check (side in ('conts', 'dream_crafter')),
  -- Who Venture bills.
  company_id uuid references public.companies(id) on delete set null,
  -- The brand its bills carry on the sub-department's scheme: one on its own scheme, so they wait for no cost and stand in no margin.
  brand_code text not null,
  -- What is billed of an order's total, and the part of that billed at its first payment (the rest once it is paid in full).
  bill_pct numeric(6,4) not null check (bill_pct between 0 and 1),
  first_part numeric(6,4) not null check (first_part between 0 and 1),
  -- Orders dated before it are not kept.
  from_date date not null,
  updated_by uuid, updated_by_name text,
  updated_at timestamptz not null default now()
);

create table if not exists public.conts_salespeople (
  erp_id text primary key check (length(erp_id) between 1 and 80),
  name text not null,
  active boolean not null default true,
  -- How many orders name them in the ERP: drafts and cancelled ones apart.
  orders integer not null default 0,
  -- Set when it is one of our own people's.
  email text,
  staff_id uuid references public.hr_staff_costs(id) on delete set null,
  matched_by text check (matched_by in ('email', 'hand')),
  not_ours boolean not null default false,
  decided_by uuid, decided_by_name text, decided_at timestamptz,
  seen_at timestamptz not null default now(),
  check (not (not_ours and staff_id is not null))
);
create index if not exists conts_salespeople_staff_idx on public.conts_salespeople (staff_id);

create table if not exists public.conts_orders (
  doc_no text primary key check (length(doc_no) between 1 and 60),
  so_date date not null,
  status text not null,
  on_hold boolean not null default false,
  side text not null check (side in ('conts', 'dream_crafter')),
  -- Where the ERP read the company: contract, order, project, or default (nothing names one: The Conts, as its own list shows).
  side_from text not null default 'default',
  brand text not null default '',
  erp_salesperson_id text not null references public.conts_salespeople(erp_id) on delete restrict,
  customer text not null default '',
  project_code text not null default '',
  project_name text not null default '',
  total decimal(15,2) not null,
  paid decimal(15,2) not null,
  balance decimal(15,2) not null,
  -- The day of the first payment, and the day the payments reached the total. Null when that money came before the ERP kept payments.
  first_paid_on date,
  fully_paid_on date,
  payments jsonb not null default '[]'::jsonb,
  variations jsonb not null default '[]'::jsonb,
  plan jsonb not null default '[]'::jsonb,
  erp_updated_at timestamptz,
  gone boolean not null default false,
  -- What became of it on Comm Cal: a bill of its month, out (with why), or held (its month is paid or was imported).
  bill_state text not null default 'out' check (bill_state in ('written', 'held', 'out')),
  bill_note text,
  first_seen_at timestamptz not null default now(),
  changed_at timestamptz not null default now()
);
create index if not exists conts_orders_salesperson_idx on public.conts_orders (erp_salesperson_id);

create table if not exists public.conts_order_sync (
  id boolean primary key default true check (id),
  run_id uuid,
  running boolean not null default false,
  started_at timestamptz,
  -- The last one that went through, and since then the last that did not, with why.
  finished_at timestamptz,
  failed_at timestamptz,
  error text,
  -- What a read that saw too little of what is here answered: the same again is believed (conts_orders_finish).
  short_read text,
  orders integer,
  -- Orders in the ERP that name no salesperson: nobody can say whose they are.
  unnamed integer
);
insert into public.conts_order_sync (id) values (true) on conflict (id) do nothing;

create table if not exists public.conts_claims (
  id uuid primary key default gen_random_uuid(),
  sub_department_id uuid not null references public.comm_sub_departments(id) on delete restrict,
  claimed_on date not null,
  invoice_no text check (length(invoice_no) between 1 and 60),
  note text check (length(note) <= 300),
  total decimal(15,2) not null,
  created_by uuid, created_by_name text,
  created_at timestamptz not null default now(),
  cancelled_by uuid, cancelled_by_name text, cancelled_at timestamptz
);
create index if not exists conts_claims_sub_idx on public.conts_claims (sub_department_id, claimed_on desc);
create table if not exists public.conts_claim_lines (
  claim_id uuid not null references public.conts_claims(id) on delete cascade,
  doc_no text not null references public.conts_orders(doc_no) on delete restrict,
  part text not null check (part in ('first', 'balance', 'full', 'back')),
  -- The order's total and the rate as they stood.
  sales decimal(15,2) not null,
  bill_pct numeric(6,4) not null,
  amount decimal(15,2) not null,
  primary key (claim_id, doc_no)
);
create index if not exists conts_claim_lines_doc_idx on public.conts_claim_lines (doc_no);

alter table public.conts_order_feeds enable row level security;
alter table public.conts_salespeople enable row level security;
alter table public.conts_orders enable row level security;
alter table public.conts_order_sync enable row level security;
alter table public.conts_claims enable row level security;
alter table public.conts_claim_lines enable row level security;
revoke all on public.conts_order_feeds, public.conts_salespeople, public.conts_orders, public.conts_order_sync, public.conts_claims, public.conts_claim_lines from anon, authenticated;

-- ── Who may ─────────────────────────────────────────────────────────────────
-- The portal's server, by The Conts ERP's key.
create or replace function public.conts_orders_may(p_key text)
returns void language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  if p_key is null or not exists (select 1 from conts_sku_sync where key_hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex')) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
end $function$;

-- The run being answered is still the one running: one that was given up must not finish the next.
create or replace function public.conts_orders_running(p_run uuid)
returns void language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  if p_run is null or not exists (select 1 from conts_order_sync where run_id = p_run and running) then
    raise exception 'Another update took over. Try again.' using errcode = 'PT409';
  end if;
end $function$;

-- One writer of these orders at a time: a sync, an answer and a claim never cross.
create or replace function public.conts_orders_alone()
returns void language sql volatile security definer set search_path to 'public'
as $function$ select pg_advisory_xact_lock(hashtext('conts_orders')) $function$;

create or replace function public.conts_actor_name()
returns text language sql stable security definer set search_path to 'public'
as $function$ select coalesce(nullif(btrim(u.name), ''), u.email) from users u where u.id = auth.uid() $function$;

-- Was somebody on the Revenue team on a day: in the department (until their last day, once they leave), or holding a position in
-- it then, for somebody who has moved to another department since. This and the two after it are asked of every order at every
-- sync: plpgsql, which keeps its plan (a sql one is planned again at each call).
create or replace function public.conts_ours_on(p_staff_id uuid, p_day date)
returns boolean language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  return exists (select 1 from hr_staff_costs h join departments d on d.id = h.department_id
                  where h.id = p_staff_id and (h.status = 'active' or h.resignation_date is not null) and p_day <= coalesce(h.resignation_date, p_day)
                    and (d.payroll_source = 'commission' or exists (select 1 from comm_hierarchy p where p.staff_id = h.id and p_day between p.effective_from and coalesce(p.effective_to, p_day))));
end $function$;

-- Why an order is not ours to keep; null when it is. One something is claimed on stays, whatever first day is set later.
create or replace function public.conts_order_not_ours(o public.conts_orders, f public.conts_order_feeds, p_staff_id uuid)
returns text language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  if f.sub_department_id is null then return 'No sub-department takes this company’s orders'; end if;
  if p_staff_id is null then return 'Its salesperson is not on the Revenue team'; end if;
  if not conts_ours_on(p_staff_id, o.so_date) then return 'Its salesperson was not on the Revenue team that day'; end if;
  if o.so_date < f.from_date and not exists (select 1 from conts_claim_lines l join conts_claims k on k.id = l.claim_id and k.cancelled_at is null where l.doc_no = o.doc_no) then
    return 'Dated before ' || to_char(f.from_date, 'FMDD Mon YYYY');
  end if;
  return null;
end $function$;

-- Why an order does not count; null when it does. The ERP's side of it is the Houzs feed's own rule: a cancelled order, a draft and
-- a hold earn nothing. The bill and the claim ask the same.
create or replace function public.conts_order_why_out(o public.conts_orders, f public.conts_order_feeds, p_staff_id uuid)
returns text language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  return coalesce(conts_order_not_ours(o, f, p_staff_id),
    case when o.gone then 'No longer one of our people’s in the ERP'
         when upper(o.status) = 'CANCELLED' then 'Cancelled in the ERP'
         when o.on_hold or upper(o.status) = 'ON_HOLD' then 'On hold in the ERP'
         when upper(o.status) = 'DRAFT' then 'A draft in the ERP' end);
end $function$;

-- ── One order's bill ────────────────────────────────────────────────────────
-- Makes the order a bill of its month (its SO date's), or takes it out. Every rule of when a bill may be written is the
-- portal's own: a month whose run has paid is never touched (held, and tried again at each sync), nor one imported from a file.
-- Cancelled, on hold or gone from the ERP: the bill stays, not counted, as the Houzs feed keeps one. Not ours to keep (nobody of
-- ours sold it, dated before the feed starts): it leaves the portal, bill and mirror both, unless something was claimed on it.
create or replace function public.conts_order_bill(p_doc text)
returns text language plpgsql security definer set search_path to 'public'
as $function$
declare
  o conts_orders%rowtype; f conts_order_feeds%rowtype; b sales_orders%rowtype;
  v_found boolean; v_old_sub uuid; v_old_batch uuid; v_staff uuid; v_name text; v_why text; v_ours boolean; v_state text := 'written'; v_note text;
  v_month date; v_try date; v_today date := (now() at time zone 'Asia/Kuala_Lumpur')::date; v_batch uuid; v_source text; v_id uuid; v_table text; v_rows jsonb; v_answers jsonb := '{}'::jsonb;
  -- What people said of a bill, whose it is first: a share is never its owner's.
  v_said constant text[] := array['sales_order_reassignments', 'sales_order_shares', 'sales_order_comm_ratios', 'sales_order_half_comm', 'sales_order_no_comm', 'sales_order_exclusions'];
begin
  select * into o from conts_orders where doc_no = p_doc for update;
  if not found then return null; end if;
  select * into f from conts_order_feeds where side = o.side;
  select s.staff_id, s.name into v_staff, v_name from conts_salespeople s where s.erp_id = o.erp_salesperson_id;
  select so.* into b from sales_orders so where so.order_no = p_doc and so.source = 'conts_erp';
  v_found := found;
  if v_found then
    v_old_batch := b.batch_id;
    select sub_department_id into v_old_sub from sales_import_batches where id = b.batch_id;
  end if;

  v_why := conts_order_why_out(o, f, v_staff);
  v_ours := conts_order_not_ours(o, f, v_staff) is null;
  if not v_found and v_why is not null then
    if not v_ours and not exists (select 1 from conts_claim_lines l where l.doc_no = p_doc) then
      delete from conts_orders where doc_no = p_doc;
      return null;
    end if;
    update conts_orders set bill_state = 'out', bill_note = v_why where doc_no = p_doc and (bill_state, bill_note) is distinct from ('out', v_why);
    return 'out';
  end if;

  -- Each month's lock in calendar order, as every writer takes them.
  v_month := date_trunc('month', o.so_date)::date;
  if v_found then perform lock_commission_order_periods(v_old_sub, array[b.period_month, case when v_old_sub = f.sub_department_id then v_month end]); end if;
  if f.sub_department_id is not null and v_old_sub is distinct from f.sub_department_id then perform lock_commission_order_periods(f.sub_department_id, array[v_month]); end if;

  if v_found and (commission_order_period_locked(v_old_sub, b.period_month)
                  or exists (select 1 from comm_order_releases c where c.sub_department_id = v_old_sub and c.order_no = p_doc)) then
    -- Its commission is given: the bill stands as it was paid. What the ERP says now, if it is not what was paid, waits for a
    -- person to reopen the month (or the salesperson); the next sync then brings it in.
    if b.order_total = o.total and b.order_date = o.so_date and v_old_sub is not distinct from f.sub_department_id
       and (b.cancelled or v_why is null) and (not b.cancelled or v_why is not null or b.excluded_reason is not null)
       and (b.staff_id is not distinct from v_staff or v_why is not null or exists (select 1 from sales_order_reassignments a where a.order_id = b.id)) then
      v_state := case when v_why is null then 'written' else 'out' end; v_note := v_why;
      -- What was paid on it since moves no commission: followed, while no run has paid the month.
      if not b.cancelled and (b.balance is distinct from o.balance or b.raw is distinct from conts_order_raw(o)) and not commission_order_period_locked(v_old_sub, b.period_month) then
        update sales_orders set balance = o.balance, erp_status = upper(o.status), raw = conts_order_raw(o), synced_at = now() where id = b.id;
      end if;
    else
      v_state := 'held';
      v_note := 'Changed in the ERP after its commission was given in ' || to_char(b.period_month, 'FMMonth YYYY') || coalesce(': ' || lower(left(v_why, 1)) || substr(v_why, 2), '');
    end if;
  elsif v_found and not v_ours then
    delete from sales_orders where id = b.id;
    perform erp_sync_refresh_batch(v_old_batch);
    if not exists (select 1 from conts_claim_lines l where l.doc_no = p_doc) then
      delete from conts_orders where doc_no = p_doc;
      return null;
    end if;
    v_state := 'out'; v_note := v_why;
  elsif v_found and v_why is not null then
    update sales_orders set cancelled = true, erp_status = case when o.gone then 'DELETED' else upper(o.status) end, erp_on_hold = o.on_hold, synced_at = now()
     where id = b.id;
    perform erp_sync_refresh_batch(b.batch_id);
    v_state := 'out'; v_note := v_why;
  else
    -- Another company now: a bill never changes sub-department, so it leaves one and is written new in the other. What people said
    -- of it goes with it: whose it is, who shares it, what part of its commission it pays, not counted.
    if v_found and v_old_sub <> f.sub_department_id then
      foreach v_table in array v_said loop
        execute format('select jsonb_agg(to_jsonb(x)) from public.%I x where x.order_id = $1', v_table) into v_rows using b.id;
        if v_rows is not null then v_answers := v_answers || jsonb_build_object(v_table, v_rows); end if;
      end loop;
      delete from sales_orders where id = b.id;
      perform erp_sync_refresh_batch(v_old_batch);
      v_found := false;
    end if;
    -- Its date's month is paid: a bill already here stays where it is; a new one goes to the first month still open.
    if commission_order_period_locked(f.sub_department_id, v_month) then
      if v_found then v_month := b.period_month;
      else
        v_try := (v_month + interval '1 month')::date;
        while v_try <= date_trunc('month', v_today)::date and commission_order_period_locked(f.sub_department_id, v_try) loop
          v_try := (v_try + interval '1 month')::date;
        end loop;
        if v_try <= date_trunc('month', v_today)::date then
          perform lock_commission_order_periods(f.sub_department_id, array[v_try]);
          v_note := 'Opened after ' || to_char(v_month, 'FMMonth YYYY') || ' was paid, so it counts in ' || to_char(v_try, 'FMMonth YYYY');
          v_month := v_try;
        else
          v_state := 'held'; v_note := to_char(v_month, 'FMMonth YYYY') || ' is paid and no later month is open';
        end if;
      end if;
    end if;

    -- Its month was settled by hand before it came (Pays from): it stands there, no run pays it, and somebody must know.
    if not v_found and v_state = 'written' and erp_feed_month_closed(f.sub_department_id, v_month)
       and exists (select 1 from comm_cutovers k where k.sub_department_id = f.sub_department_id and k.set_at < o.first_seen_at) and o.first_seen_at < o.so_date + interval '62 days' then
      v_note := to_char(v_month, 'FMMonth YYYY') || ' was settled by hand: its commission is not paid here';
    end if;

    if v_state = 'written' then
      select id, source into v_batch, v_source from sales_import_batches where sub_department_id = f.sub_department_id and period_month = v_month and status = 'committed';
      if v_batch is null then
        insert into sales_import_batches (sub_department_id, period_month, file_name, source, status, notes)
        values (f.sub_department_id, v_month, 'The Conts ERP', 'conts_erp', 'committed', 'Read from The Conts ERP. Orders follow the ERP as they change.')
        returning id, source into v_batch, v_source;
      end if;
      if v_source <> 'conts_erp' then
        v_state := 'held'; v_note := to_char(v_month, 'FMMonth YYYY') || ' was imported from a file';
      else
        if v_found then
          -- Said when it came, and still so.
          if v_note is null and o.bill_note like '% was settled by hand: %' and v_month = b.period_month then v_note := o.bill_note; end if;
          update sales_orders set batch_id = v_batch, period_month = v_month, order_date = o.so_date, event_date = o.so_date, customer_name = nullif(o.customer, ''),
                 agent_name = v_name, agent_key = 'CONTS ' || upper(v_name), staff_id = v_staff, location = nullif(o.project_name, ''), brand_code = f.brand_code,
                 order_total = o.total, balance = o.balance, cancelled = false, erp_status = upper(o.status), erp_on_hold = false, synced_at = now(),
                 raw = conts_order_raw(o)
           where id = b.id returning id into v_id;
        else
          insert into sales_orders (batch_id, period_month, order_no, order_date, event_date, customer_name, agent_name, agent_key, staff_id, location, brand_code,
                                    order_total, balance, source, erp_status, synced_at, raw)
          values (v_batch, v_month, o.doc_no, o.so_date, o.so_date, nullif(o.customer, ''), v_name, 'CONTS ' || upper(v_name), v_staff, nullif(o.project_name, ''), f.brand_code,
                  o.total, o.balance, 'conts_erp', upper(o.status), now(), conts_order_raw(o))
          returning id into v_id;
        end if;
        -- What it sold: the order as signed, then each approved variation. Every line is sales (item group RENOVATION).
        -- cost_source manual with no cost: the Houzs catalogue is never asked to price it, and no list waits for a cost.
        delete from sales_order_lines where order_id = v_id;
        insert into sales_order_lines (order_id, line_no, item_group, product_code, product_name, qty, unit_price, line_amount, brand_code, cost_source)
        select v_id, 1, 'RENOVATION', 'ORDER', 'Sales order', 1, a.amount, a.amount, f.brand_code, 'manual'
          from (select o.total - coalesce(sum((v ->> 'amount')::numeric), 0) as amount from jsonb_array_elements(o.variations) v) a
        union all
        select v_id, 1 + v.n::integer, 'RENOVATION', coalesce(nullif(v.x ->> 'no', ''), 'VARIATION'), 'Variation order', 1, (v.x ->> 'amount')::numeric, (v.x ->> 'amount')::numeric, f.brand_code, 'manual'
          from jsonb_array_elements(o.variations) with ordinality as v(x, n);
        foreach v_table in array v_said loop
          if v_answers ? v_table then
            execute format('insert into public.%1$I select (jsonb_populate_record(null::public.%1$I, r || jsonb_build_object(''order_id'', $2))).* from jsonb_array_elements($1) r
              where not (r ? ''share_pct'' and (r ->> ''staff_id'')::uuid = (select o.staff_id from public.sales_orders o where o.id = $2))', v_table) using v_answers -> v_table, v_id;
          end if;
        end loop;
        perform erp_sync_refresh_batch(v_batch);
        if v_found and v_old_batch <> v_batch then perform erp_sync_refresh_batch(v_old_batch); end if;
      end if;
    end if;
  end if;
  update conts_orders set bill_state = v_state, bill_note = v_note where doc_no = p_doc and (bill_state, bill_note) is distinct from (v_state, v_note);
  return v_state;
end $function$;

-- "Count this bill again" (sales_order_exclusions_apply) gives a bill back as if the ERP had said nothing against it, and a move
-- taken back (sales_order_reassignments_apply) gives it to whoever had it then. For one of these the ERP may have changed its
-- mind meanwhile: asked again.
create or replace function public.conts_bill_counted_again()
returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare v_doc text;
begin
  select order_no into v_doc from sales_orders where id = old.order_id and source = 'conts_erp';
  if found then perform conts_order_bill(v_doc); end if;
  return null;
end $function$;
create or replace trigger sales_order_exclusions_conts after delete on public.sales_order_exclusions for each row execute function public.conts_bill_counted_again();
create or replace trigger sales_order_reassignments_conts after delete on public.sales_order_reassignments for each row execute function public.conts_bill_counted_again();

-- A month read from this ERP is this ERP's: no file replaces it, and only a sub-department it feeds has one.
create or replace function public.guard_conts_batch()
returns trigger language plpgsql set search_path to 'public'
as $function$
begin
  if tg_op = 'UPDATE' then
    if old.status = 'committed' and new.status <> old.status then
      raise exception '% is read from The Conts ERP. A file cannot take its place.', to_char(old.period_month, 'FMMonth YYYY') using errcode = '23514';
    end if;
  elsif not conts_feeds(new.sub_department_id) then
    raise exception 'The Conts ERP does not feed this sub-department.' using errcode = '23514';
  end if;
  return new;
end $function$;
create or replace function public.conts_feeds(p_sub_department_id uuid)
returns boolean language sql stable security definer set search_path to 'public'
as $function$ select exists (select 1 from conts_order_feeds where sub_department_id = p_sub_department_id) $function$;
create or replace trigger sales_import_batches_conts before insert or update of status on public.sales_import_batches for each row when (new.source = 'conts_erp') execute function public.guard_conts_batch();

-- What a bill's own page reads of it: the payments, in the shape the Houzs feed keeps them, and its project.
create or replace function public.conts_order_raw(o public.conts_orders)
returns jsonb language sql stable set search_path to 'public'
as $function$
  select jsonb_build_object('conts', jsonb_build_object('project', o.project_name, 'projectCode', o.project_code, 'brand', o.brand, 'variations', o.variations, 'plan', o.plan),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('paid_at', p ->> 'on', 'amount_sen', round((p ->> 'amount')::numeric * 100)::bigint) order by p ->> 'on')
                            from jsonb_array_elements(o.payments) p), '[]'::jsonb))
$function$;

-- One order the portal cannot place must not stop the others.
create or replace function public.conts_order_try(p_doc text)
returns void language plpgsql security definer set search_path to 'public'
as $function$
begin
  perform conts_order_bill(p_doc);
exception when others then
  update conts_orders set bill_state = 'held', bill_note = left(sqlerrm, 200) where doc_no = p_doc;
end $function$;

-- ── A sync: start → people → ingest (a page at a time) → finish, or stop ────
-- Null when one is already running. Answers whose orders to ask for by email: the Revenue department's own people.
create or replace function public.conts_orders_start(p_key text)
returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare v_run uuid := gen_random_uuid();
begin
  perform conts_orders_may(p_key);
  update conts_order_sync set run_id = v_run, running = true, started_at = clock_timestamp()
   where id and (not running or started_at < clock_timestamp() - interval '4 minutes');
  if not found then return null; end if;
  return jsonb_build_object('run', v_run, 'emails', coalesce((
    select jsonb_agg(distinct e.email) from hr_staff_costs s join departments d on d.id = s.department_id and d.payroll_source = 'commission'
      left join users u on u.id = s.user_id
      cross join lateral (values (lower(btrim(s.email))), (lower(btrim(u.email)))) as e(email)
     where e.email like '%_@_%'), '[]'::jsonb));
end $function$;

-- Who sells in the ERP. Somebody whose email is one of our people's is matched to them by itself, unless a person decided
-- otherwise; two people here with one email: the one who signs in with it. Answers whose orders to read.
create or replace function public.conts_orders_people(p_run uuid, p_people jsonb, p_unnamed integer, p_key text)
returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
begin
  perform conts_orders_may(p_key);
  perform conts_orders_running(p_run);
  insert into conts_salespeople as s (erp_id, name, active, orders, email)
  select btrim(p ->> 'id'), coalesce(nullif(btrim(p ->> 'name'), ''), 'No name'), coalesce((p ->> 'active')::boolean, true), greatest(coalesce((p ->> 'orders')::integer, 0), 0), nullif(lower(btrim(p ->> 'email')), '')
    from jsonb_array_elements(p_people) p where nullif(btrim(p ->> 'id'), '') is not null
  on conflict (erp_id) do update set name = excluded.name, active = excluded.active, orders = excluded.orders, email = excluded.email, seen_at = now()
   where (s.name, s.active, s.orders, s.email) is distinct from (excluded.name, excluded.active, excluded.orders, excluded.email);
  -- Somebody the ERP no longer lists has no order there now: nobody to match.
  update conts_salespeople s set orders = 0 where s.orders <> 0 and s.erp_id not in (select btrim(p ->> 'id') from jsonb_array_elements(p_people) p where p ->> 'id' is not null);
  update conts_salespeople s set staff_id = m.staff_id, matched_by = 'email'
    from (select distinct on (c.erp_id) c.erp_id, h.id as staff_id
            from conts_salespeople c
            join hr_staff_costs h on true
            join departments d on d.id = h.department_id and d.payroll_source = 'commission'
            left join users u on u.id = h.user_id
           where c.staff_id is null and not c.not_ours and c.decided_at is null and c.email is not null and (h.status = 'active' or h.resignation_date is not null)
             and c.email in (lower(btrim(h.email)), lower(btrim(u.email)))
           order by c.erp_id, (lower(btrim(u.email)) = c.email) desc nulls last, (h.status = 'active') desc, h.created_at, h.id) m
   where s.erp_id = m.erp_id;
  update conts_order_sync set unnamed = greatest(coalesce(p_unnamed, 0), 0) where id and unnamed is distinct from greatest(coalesce(p_unnamed, 0), 0);
  return coalesce((select jsonb_agg(erp_id order by erp_id) from conts_salespeople where staff_id is not null), '[]'::jsonb);
end $function$;

-- A page of their orders. Only what changed is written. Answers how many moved.
create or replace function public.conts_orders_ingest(p_run uuid, p_rows jsonb, p_key text)
returns integer language plpgsql security definer set search_path to 'public'
as $function$
declare r record; v_n integer := 0; v_undated numeric; v_first date; v_full date;
begin
  perform conts_orders_may(p_key);
  perform conts_orders_running(p_run);
  perform conts_orders_alone();
  for r in
    select btrim(x ->> 'docNo') as doc_no, (x ->> 'date')::date as so_date, coalesce(nullif(btrim(x ->> 'status'), ''), 'CONFIRMED') as status, coalesce((x ->> 'onHold')::boolean, false) as on_hold,
           x ->> 'side' as side, coalesce(x ->> 'sideFrom', 'default') as side_from, coalesce(x ->> 'brand', '') as brand, btrim(x ->> 'salespersonId') as sp,
           coalesce(x ->> 'customer', '') as customer, coalesce(x ->> 'projectCode', '') as project_code, coalesce(x ->> 'projectName', '') as project_name,
           (x ->> 'total')::numeric(15,2) as total, (x ->> 'paid')::numeric(15,2) as paid, (x ->> 'balance')::numeric(15,2) as balance,
           coalesce(x -> 'payments', '[]'::jsonb) as payments, coalesce(x -> 'variations', '[]'::jsonb) as variations, coalesce(x -> 'plan', '[]'::jsonb) as plan,
           nullif(x ->> 'updatedAt', '')::timestamptz as erp_updated_at
      from jsonb_array_elements(p_rows) x
     order by 1
  loop
    -- Not ours to keep (conts_order_not_ours' rule), and never kept: not kept now.
    if not exists (select 1 from conts_orders where doc_no = r.doc_no)
       and not exists (select 1 from conts_order_feeds f join conts_salespeople s on s.erp_id = r.sp where f.side = r.side and r.so_date >= f.from_date and conts_ours_on(s.staff_id, r.so_date)) then continue; end if;
    -- Money the ERP counts but dates no day for was paid before it kept payments: it comes first.
    v_undated := greatest(r.paid - coalesce((select sum((p ->> 'amount')::numeric) from jsonb_array_elements(r.payments) p), 0), 0);
    v_first := case when r.paid > 0 and v_undated < 0.005 then (select min((p ->> 'on')::date) from jsonb_array_elements(r.payments) p) end;
    v_full := case when r.total > 0 and r.balance < 0.005 and v_undated < r.total - 0.005 then (
      select min(c.day) from (select (p ->> 'on')::date as day, v_undated + sum((p ->> 'amount')::numeric) over (order by (p ->> 'on')::date) as so_far
                                from jsonb_array_elements(r.payments) p) c where c.so_far >= r.total - 0.005) end;
    insert into conts_orders as o (doc_no, so_date, status, on_hold, side, side_from, brand, erp_salesperson_id, customer, project_code, project_name, total, paid, balance,
                                   first_paid_on, fully_paid_on, payments, variations, plan, erp_updated_at)
    values (r.doc_no, r.so_date, r.status, r.on_hold, r.side, r.side_from, r.brand, r.sp, r.customer, r.project_code, r.project_name, r.total, r.paid, r.balance,
            v_first, v_full, r.payments, r.variations, r.plan, r.erp_updated_at)
    on conflict (doc_no) do update set so_date = excluded.so_date, status = excluded.status, on_hold = excluded.on_hold, side = excluded.side, side_from = excluded.side_from,
      brand = excluded.brand, erp_salesperson_id = excluded.erp_salesperson_id, customer = excluded.customer, project_code = excluded.project_code, project_name = excluded.project_name,
      total = excluded.total, paid = excluded.paid, balance = excluded.balance, first_paid_on = excluded.first_paid_on, fully_paid_on = excluded.fully_paid_on,
      payments = excluded.payments, variations = excluded.variations, plan = excluded.plan, erp_updated_at = excluded.erp_updated_at, gone = false, changed_at = clock_timestamp()
     where (o.so_date, o.status, o.on_hold, o.side, o.side_from, o.brand, o.erp_salesperson_id, o.customer, o.project_code, o.project_name, o.total, o.paid, o.balance, o.payments, o.variations, o.plan, o.gone)
           is distinct from (excluded.so_date, excluded.status, excluded.on_hold, excluded.side, excluded.side_from, excluded.brand, excluded.erp_salesperson_id, excluded.customer,
                             excluded.project_code, excluded.project_name, excluded.total, excluded.paid, excluded.balance, excluded.payments, excluded.variations, excluded.plan, false);
    if found then
      perform conts_order_try(r.doc_no);
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end $function$;

-- p_docs: every order this run read. One of the same people's that it did not is gone from the ERP, or somebody else's now. A run
-- that saw under half of what is here takes nothing out and says so ('short'); the same answer a second time is believed. Then
-- every order that is held is tried again (its month may be open now), and one whose salesperson has left since is looked at.
create or replace function public.conts_orders_finish(p_run uuid, p_docs text[], p_key text)
returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare v_had integer; v_seen integer; v_gone integer := 0; r record; v_read text := md5(coalesce((select string_agg(d, ',' order by d) from unnest(p_docs) d), '')); v_said text;
begin
  perform conts_orders_may(p_key);
  perform conts_orders_running(p_run);
  perform conts_orders_alone();
  select count(*), count(*) filter (where o.doc_no = any (p_docs)) into v_had, v_seen
    from conts_orders o join conts_salespeople s on s.erp_id = o.erp_salesperson_id and s.staff_id is not null where not o.gone;
  if v_had >= 6 and v_seen < v_had / 2.0 and v_read is distinct from (select y.short_read from conts_order_sync y) then
    v_said := format('The Conts ERP answered only %s of %s orders. Nothing was taken out.', v_seen, v_had);
    update conts_order_sync set running = false, failed_at = clock_timestamp(), error = v_said, short_read = v_read where id and run_id = p_run;
    return jsonb_build_object('short', v_said);
  end if;
  for r in select o.doc_no from conts_orders o join conts_salespeople s on s.erp_id = o.erp_salesperson_id and s.staff_id is not null
            where not o.gone and o.doc_no <> all (coalesce(p_docs, '{}')) order by o.doc_no loop
    update conts_orders set gone = true, changed_at = clock_timestamp() where doc_no = r.doc_no;
    perform conts_order_try(r.doc_no);
    v_gone := v_gone + 1;
  end loop;
  for r in select o.doc_no from conts_orders o join conts_salespeople s on s.erp_id = o.erp_salesperson_id
            where o.bill_state = 'held' or (o.bill_state = 'written' and s.staff_id is not null and not conts_ours_on(s.staff_id, o.so_date)) order by o.doc_no loop
    perform conts_order_try(r.doc_no);
  end loop;
  update conts_order_sync set running = false, finished_at = clock_timestamp(), failed_at = null, error = null, short_read = null, orders = coalesce(array_length(p_docs, 1), 0) where id and run_id = p_run;
  return jsonb_build_object('orders', coalesce(array_length(p_docs, 1), 0), 'gone', v_gone, 'held', (select count(*) from conts_orders where bill_state = 'held' and not gone));
end $function$;

-- A run that could not go on, and why: the next may start at once.
create or replace function public.conts_orders_stop(p_run uuid, p_error text, p_key text)
returns void language plpgsql security definer set search_path to 'public'
as $function$
begin
  perform conts_orders_may(p_key);
  update conts_order_sync set running = false, failed_at = clock_timestamp(), error = left(coalesce(nullif(btrim(p_error), ''), 'It did not finish'), 200) where id and run_id = p_run and running;
end $function$;

-- ── What may be claimed ─────────────────────────────────────────────────────
-- Of each order: the first part once anything is paid on it, the rest once it is paid in full (both at once when it is paid at
-- once). Between the two nothing more is due, so an order is claimed twice at most; the last claim is the whole less what was
-- claimed, whatever variations came between. The share is the one it was first claimed at: a change of the terms is for orders not
-- claimed yet. A hold stops an order's claims where they are. An order that no longer counts — cancelled, gone, another company's,
-- or taken out by hand (Don't count this bill · Not counted) — gives back what was claimed (a minus).
create or replace function public.conts_claim_rows(p_sub_department_id uuid)
returns table (doc_no text, counts boolean, sales numeric, bill_pct numeric, claimed numeric, whole numeric, first_part numeric, due numeric, open_amount numeric, part text)
language sql stable security definer set search_path to 'public'
as $function$
  with c as (
    select l.doc_no, sum(l.amount) as claimed, (array_agg(l.bill_pct order by k.created_at, k.id))[1] as pct from conts_claim_lines l join conts_claims k on k.id = l.claim_id and k.cancelled_at is null
     where k.sub_department_id = p_sub_department_id group by l.doc_no
  ), o as (
    select o.doc_no, o.total, o.paid, o.balance, t.pct as bill_pct, coalesce(c.claimed, 0) as claimed,
           round(o.total * t.pct, 2) as whole, round(o.total * t.pct * f.first_part, 2) as first_part,
           -- What the ERP says now: a bill held as it was paid is claimed, or given back, on that.
           (o.side = f.side and conts_order_why_out(o, f, s.staff_id) is null and b.excluded_reason is null) as counts,
           (o.side = f.side and conts_order_not_ours(o, f, s.staff_id) is null and b.excluded_reason is null and not o.gone and upper(o.status) <> 'CANCELLED') as stands
      from conts_order_feeds f join conts_orders o on o.side = f.side or exists (select 1 from c where c.doc_no = o.doc_no)
      join conts_salespeople s on s.erp_id = o.erp_salesperson_id
      left join c on c.doc_no = o.doc_no
      cross join lateral (select case when coalesce(c.claimed, 0) <> 0 then c.pct else f.bill_pct end as pct) t
      left join sales_orders b on b.order_no = o.doc_no and b.source = 'conts_erp'
     where f.sub_department_id = p_sub_department_id
  ), d as (
    select o.*, case when not o.stands then 0
                     when not o.counts then o.claimed
                     when o.total > 0 and o.balance < 0.005 then o.whole
                     when o.claimed > 0 then o.claimed
                     when o.paid > 0.005 and o.total > 0 then o.first_part
                     else 0 end as due
      from o
  )
  select d.doc_no, d.counts, d.total, d.bill_pct, d.claimed, d.whole, d.first_part, d.due, d.due - d.claimed,
         case when d.due = d.claimed then null when d.due < d.claimed then 'back' when d.claimed <> 0 then 'balance' when d.due = d.whole then 'full' else 'first' end
    from d
$function$;

-- ── What the page reads ─────────────────────────────────────────────────────
-- Asks what comm_salesperson_closes' policies ask; null to anybody else, and for a sub-department The Conts ERP does not feed.
create or replace function public.conts_orders_overview(p_sub_department_id uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  if not coalesce(has_scope(array['hr', 'admin']) and may_read('comm_salesperson_closes'), false) then return null; end if;
  return (
    select jsonb_build_object(
      'feed', jsonb_build_object('side', f.side, 'company', c.name, 'billPct', f.bill_pct, 'firstPart', f.first_part, 'fromDate', f.from_date,
                                 'updatedAt', f.updated_at, 'updatedByName', f.updated_by_name),
      'sync', (select jsonb_build_object('running', y.running and y.started_at > now() - interval '4 minutes', 'finishedAt', y.finished_at, 'failedAt', y.failed_at, 'error', y.error, 'orders', y.orders, 'unnamed', coalesce(y.unnamed, 0)) from conts_order_sync y),
      'people', coalesce((select jsonb_agg(jsonb_build_object('erpId', s.erp_id, 'name', s.name, 'active', s.active, 'orders', s.orders, 'staffId', s.staff_id,
                                                              'staffName', h.employee_name, 'matchedBy', s.matched_by, 'notOurs', s.not_ours, 'decidedByName', s.decided_by_name)
                                          order by s.orders desc, s.name, s.erp_id)
                            from conts_salespeople s left join hr_staff_costs h on h.id = s.staff_id where s.orders > 0 or s.staff_id is not null), '[]'::jsonb),
      'orders', coalesce((select jsonb_agg(jsonb_build_object('docNo', o.doc_no, 'date', o.so_date, 'status', o.status, 'customer', o.customer, 'project', o.project_name,
                                                              'salesperson', coalesce(h.employee_name, s.name), 'total', o.total, 'paid', o.paid, 'balance', o.balance,
                                                              'firstPaidOn', o.first_paid_on, 'fullyPaidOn', o.fully_paid_on, 'state', o.bill_state, 'note', case when o.side = f.side then o.bill_note else 'Another company’s now' end,
                                                              'companyGuessed', o.side_from = 'default', 'orderId', case when o.side = f.side then b.id end, 'month', coalesce(b.period_month, date_trunc('month', o.so_date)::date), 'counts', r.counts, 'takenOut', coalesce(b.cancelled and b.excluded_reason is not null, false),
                                                              'claimed', r.claimed, 'whole', r.whole, 'first', r.first_part, 'open', r.open_amount, 'part', r.part)
                                          order by o.so_date desc, o.doc_no desc)
                            from conts_claim_rows(p_sub_department_id) r join conts_orders o on o.doc_no = r.doc_no
                            join conts_salespeople s on s.erp_id = o.erp_salesperson_id
                            left join sales_orders b on b.order_no = o.doc_no and b.source = 'conts_erp'
                            left join hr_staff_costs h on h.id = coalesce(b.staff_id, s.staff_id)), '[]'::jsonb),
      'claims', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'on', k.claimed_on, 'invoiceNo', k.invoice_no, 'note', k.note, 'total', k.total, 'byName', k.created_by_name,
                                                              'cancelledAt', k.cancelled_at, 'cancelledByName', k.cancelled_by_name,
                                                              'lines', (select jsonb_agg(jsonb_build_object('docNo', l.doc_no, 'part', l.part, 'sales', l.sales, 'billPct', l.bill_pct, 'amount', l.amount) order by l.doc_no)
                                                                          from conts_claim_lines l where l.claim_id = k.id))
                                          order by k.claimed_on desc, k.created_at desc)
                            from conts_claims k where k.sub_department_id = p_sub_department_id), '[]'::jsonb))
      from conts_order_feeds f left join companies c on c.id = f.company_id
     where f.sub_department_id = p_sub_department_id);
end $function$;

-- ── What a person decides ───────────────────────────────────────────────────
-- Who a salesperson of the ERP is here: somebody of the Revenue department, nobody of ours, or (both blank) not answered.
create or replace function public.conts_salesperson_decide(p_erp_id text, p_staff_id uuid, p_not_ours boolean)
returns integer language plpgsql security definer set search_path to 'public'
as $function$
declare v_n integer := 0; r record;
begin
  PERFORM public.tab_write_guard(ARRAY['/revenue/[sub]'], ARRAY['revenue.edit']);
  if not coalesce(has_any_action(array['revenue.edit']), false) then raise exception 'Matching a salesperson needs Revenue · Edit.' using errcode = '42501'; end if;
  if p_staff_id is not null and (coalesce(p_not_ours, false) or not exists (
      select 1 from hr_staff_costs h join departments d on d.id = h.department_id and d.payroll_source = 'commission' where h.id = p_staff_id)) then
    raise exception 'Pick somebody of the Revenue department.' using errcode = '22023';
  end if;
  perform conts_orders_alone();
  update conts_salespeople set staff_id = p_staff_id, not_ours = coalesce(p_not_ours, false), matched_by = case when p_staff_id is not null then 'hand' end,
         decided_by = auth.uid(), decided_by_name = conts_actor_name(), decided_at = now()
   where erp_id = p_erp_id;
  if not found then raise exception 'That salesperson is not in The Conts ERP’s list.' using errcode = '22023'; end if;
  -- Their orders already here follow the answer; the rest arrive with the next update.
  for r in select doc_no from conts_orders where erp_salesperson_id = p_erp_id order by doc_no loop
    perform conts_order_bill(r.doc_no);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $function$;

-- What is billed, in what parts, and from which day orders are kept.
create or replace function public.conts_feed_save(p_sub_department_id uuid, p_bill_pct numeric, p_first_part numeric, p_from_date date)
returns void language plpgsql security definer set search_path to 'public'
as $function$
declare v_side text; v_was date; r record;
begin
  if not coalesce(has_any_action(array['revenue.manage']), false) then raise exception 'Changing what is billed needs Revenue · Manage.' using errcode = '42501'; end if;
  if p_bill_pct is null or p_first_part is null or p_from_date is null or p_bill_pct not between 0 and 1 or p_first_part not between 0 and 1 then
    raise exception 'A share is between 0%% and 100%%.' using errcode = '22023';
  end if;
  perform conts_orders_alone();
  select from_date into v_was from conts_order_feeds where sub_department_id = p_sub_department_id;
  update conts_order_feeds set bill_pct = p_bill_pct, first_part = p_first_part, from_date = p_from_date, updated_by = auth.uid(), updated_by_name = conts_actor_name(), updated_at = now()
   where sub_department_id = p_sub_department_id returning side into v_side;
  if not found then raise exception 'The Conts ERP does not feed this sub-department.' using errcode = '22023'; end if;
  -- A later first day: the orders before it leave. An earlier one: the next sync brings what it opens to.
  for r in select doc_no from conts_orders where side = v_side and so_date >= least(v_was, p_from_date) and so_date < greatest(v_was, p_from_date) order by doc_no loop
    perform conts_order_bill(r.doc_no);
  end loop;
end $function$;

-- Records what was billed for the orders named, at the figures of now. p_total is what the page showed: anything else means
-- they changed since, and nothing is recorded.
create or replace function public.conts_claim_save(p_sub_department_id uuid, p_docs text[], p_total numeric, p_claimed_on date, p_invoice_no text default null, p_note text default null)
returns uuid language plpgsql security definer set search_path to 'public'
as $function$
declare v_id uuid; v_n integer; v_sum numeric;
begin
  PERFORM public.tab_write_guard(ARRAY['/revenue/[sub]'], ARRAY['revenue.edit']);
  if not coalesce(has_any_action(array['revenue.edit']), false) then raise exception 'Recording a claim needs Revenue · Edit.' using errcode = '42501'; end if;
  if coalesce(array_length(p_docs, 1), 0) = 0 or p_claimed_on is null then raise exception 'Pick the orders and the day they were billed.' using errcode = '22023'; end if;
  -- One at a time: two people pressing together would record the same orders twice.
  perform conts_orders_alone();
  if not conts_feeds(p_sub_department_id) then raise exception 'The Conts ERP does not feed this sub-department.' using errcode = '22023'; end if;
  select count(*), coalesce(sum(r.open_amount), 0) into v_n, v_sum from conts_claim_rows(p_sub_department_id) r where r.doc_no = any (p_docs) and r.part is not null;
  if v_n <> (select count(distinct d) from unnest(p_docs) d) or v_sum is distinct from round(p_total, 2) then
    raise exception 'These orders changed since you opened the page. Check the figures and try again.' using errcode = 'PT409';
  end if;
  insert into conts_claims (sub_department_id, claimed_on, invoice_no, note, total, created_by, created_by_name)
  values (p_sub_department_id, p_claimed_on, nullif(btrim(p_invoice_no), ''), nullif(btrim(p_note), ''), v_sum, auth.uid(), conts_actor_name()) returning id into v_id;
  insert into conts_claim_lines (claim_id, doc_no, part, sales, bill_pct, amount)
  select v_id, r.doc_no, r.part, r.sales, r.bill_pct, r.open_amount from conts_claim_rows(p_sub_department_id) r where r.doc_no = any (p_docs) and r.part is not null;
  return v_id;
end $function$;

-- Takes a recorded claim back: kept, marked, and its orders may be claimed again.
create or replace function public.conts_claim_cancel(p_claim_id uuid)
returns void language plpgsql security definer set search_path to 'public'
as $function$
begin
  PERFORM public.tab_write_guard(ARRAY['/revenue/[sub]'], ARRAY['revenue.edit']);
  if not coalesce(has_any_action(array['revenue.edit']), false) then raise exception 'Taking a claim back needs Revenue · Edit.' using errcode = '42501'; end if;
  perform conts_orders_alone();
  update conts_claims set cancelled_at = now(), cancelled_by = auth.uid(), cancelled_by_name = conts_actor_name() where id = p_claim_id and cancelled_at is null;
  if not found then raise exception 'That claim is already taken back.' using errcode = '22023'; end if;
end $function$;

-- The page each write asks, for the scan that holds them to the app's gates (tab-write-guards.test.ts): the bodies above carry it.
create or replace function pg_temp.tab_guard(p_sig text, p_pages text, p_wants text[]) returns void language plpgsql as $g$
declare v_line text := format('PERFORM public.tab_write_guard(%s, ARRAY[%s]);', p_pages, array_to_string(array(select quote_literal(w) from unnest(p_wants) w), ', '));
begin
  if position(v_line in (select prosrc from pg_proc where oid = p_sig::regprocedure)) = 0 then
    raise exception '% does not ask its page: % is not in its body', p_sig, v_line;
  end if;
end $g$;
SELECT pg_temp.tab_guard('public.conts_salesperson_decide(text, uuid, boolean)', $$ARRAY['/revenue/[sub]']$$, ARRAY['revenue.edit']);
SELECT pg_temp.tab_guard('public.conts_claim_save(uuid, text[], numeric, date, text, text)', $$ARRAY['/revenue/[sub]']$$, ARRAY['revenue.edit']);
SELECT pg_temp.tab_guard('public.conts_claim_cancel(uuid)', $$ARRAY['/revenue/[sub]']$$, ARRAY['revenue.edit']);

-- ── Who may call what ───────────────────────────────────────────────────────
revoke all on function public.conts_orders_may(text), public.conts_orders_running(uuid), public.conts_actor_name(), public.conts_orders_alone(), public.conts_bill_counted_again(), public.conts_order_bill(text), public.conts_order_raw(public.conts_orders), public.conts_order_why_out(public.conts_orders, public.conts_order_feeds, uuid), public.conts_order_not_ours(public.conts_orders, public.conts_order_feeds, uuid), public.conts_ours_on(uuid, date), public.conts_order_try(text),
  public.conts_claim_rows(uuid) from public, anon, authenticated;
grant execute on function public.conts_orders_may(text), public.conts_orders_running(uuid), public.conts_actor_name(), public.conts_orders_alone(), public.conts_bill_counted_again(), public.conts_order_bill(text), public.conts_order_raw(public.conts_orders), public.conts_order_why_out(public.conts_orders, public.conts_order_feeds, uuid), public.conts_order_not_ours(public.conts_orders, public.conts_order_feeds, uuid), public.conts_ours_on(uuid, date), public.conts_order_try(text),
  public.conts_claim_rows(uuid) to service_role;
-- The batch guard runs as whoever writes the batch, and asks this one question.
revoke all on function public.conts_feeds(uuid), public.guard_conts_batch() from public, anon;
grant execute on function public.conts_feeds(uuid), public.guard_conts_batch() to authenticated, service_role;
-- The sync: the portal's server, with the ERP's key and no session (as conts_sku_push).
revoke all on function public.conts_orders_start(text), public.conts_orders_people(uuid, jsonb, integer, text), public.conts_orders_ingest(uuid, jsonb, text), public.conts_orders_finish(uuid, text[], text), public.conts_orders_stop(uuid, text, text) from public, authenticated;
grant execute on function public.conts_orders_start(text), public.conts_orders_people(uuid, jsonb, integer, text), public.conts_orders_ingest(uuid, jsonb, text), public.conts_orders_finish(uuid, text[], text), public.conts_orders_stop(uuid, text, text) to anon;
revoke all on function public.conts_orders_overview(uuid), public.conts_salesperson_decide(text, uuid, boolean), public.conts_feed_save(uuid, numeric, numeric, date),
  public.conts_claim_save(uuid, text[], numeric, date, text, text), public.conts_claim_cancel(uuid) from public, anon;
grant execute on function public.conts_orders_overview(uuid), public.conts_salesperson_decide(text, uuid, boolean), public.conts_feed_save(uuid, numeric, numeric, date),
  public.conts_claim_save(uuid, text[], numeric, date, text, text), public.conts_claim_cancel(uuid) to authenticated;

-- ── IR and DC ───────────────────────────────────────────────────────────────
-- The user's: The Conts → IR, Dream Crafter → DC, 10% of the total, half at the first payment. From September 2026, the month
-- IR's scheme starts. Their brand and the one group their lines carry, so the engine counts every ringgit of an order.
do $seed$
declare r record; v_sub uuid; v_scheme uuid;
begin
  for r in select * from (values ('IR', 'conts', 'THE CONTS', 'The Conts', 'The Cont%'), ('DC', 'dream_crafter', 'DREAM CRAFTER', 'Dream Crafter', 'Dream Crafter%')) as x(sub, side, code, name, company) loop
    select s.id into v_sub from comm_sub_departments s join departments d on d.id = s.department_id and d.payroll_source = 'commission' where upper(btrim(s.name)) = r.sub;
    if v_sub is null then continue; end if;
    insert into conts_order_feeds (sub_department_id, side, company_id, brand_code, bill_pct, first_part, from_date)
    values (v_sub, r.side, (select c.id from companies c where c.name ilike r.company order by c.name limit 1), r.code, 0.10, 0.50, date '2026-09-01')
    on conflict (sub_department_id) do nothing;
    select s.id into v_scheme from comm_schemes s where s.sub_department_id = v_sub and s.is_active and s.effective_to is null order by s.effective_from desc limit 1;
    if v_scheme is null then continue; end if;
    insert into comm_brands (scheme_id, code, name, own_scheme, note) values (v_scheme, r.code, r.name, true, 'Its orders come from The Conts ERP. No margin: they carry no cost.')
    on conflict (scheme_id, code) do nothing;
    insert into comm_item_groups (scheme_id, item_group, commissionable, note) values (v_scheme, 'RENOVATION', true, 'Every order of The Conts ERP, and its variations.')
    on conflict (scheme_id, item_group) do nothing;
  end loop;
end $seed$;

-- ── The audit trail ─────────────────────────────────────────────────────────
select public.audit_register('conts_order_feeds', 'The Conts orders: what is billed', 'Revenue', '{revenue}', p_keys => '{sub_department_id}', p_labels => '{sub_department_id}');
select public.audit_register('conts_salespeople', 'The Conts salespeople', 'Revenue', '{revenue}', 'people', p_keys => '{erp_id}', p_labels => '{name,staff_id}', p_diff => true);
select public.audit_register('conts_claims', 'Claims on The Conts and Dream Crafter', 'Revenue', '{revenue}', p_labels => '{invoice_no,claimed_on}');
select public.audit_register('conts_claim_lines', 'Claim lines', 'Revenue', '{}', 'none', p_reason => 'Written once with their claim, which is audited.');
select public.audit_register('conts_orders', 'The Conts sales orders', 'Revenue', '{}', 'none', p_reason => 'A mirror of the ERP, rewritten by every sync.');
select public.audit_register('conts_order_sync', 'The Conts order sync', 'Revenue', '{}', 'none', p_reason => 'One row: the last sync.');

notify pgrst, 'reload schema';
