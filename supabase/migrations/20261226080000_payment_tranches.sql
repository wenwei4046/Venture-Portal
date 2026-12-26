-- Payment tranches (2026-12-26 — the user, asked how much of IR's and DC's commission the first and the last payment let out:
-- "不用跟着 The Conts erp 一样比，就由我们这边来选 … 在 scheme rules 上边加多一个 payment channel，我可以分为 1、2、3、4 这样子，然后我设多少
-- percent，多少 percent 就开始 payout").
--
-- Rules › Scheme rules sets, tranche by tranche, how much of an order its customer must have paid and how much of its commission is
-- paid out then. While a sub-department has none, an order waits for its own ERP's first batch as it did (20261226030100).
--
--   comm_schemes.payout_steps               [{"paid": 0.15, "pays": 0.5}, {"paid": 1, "pays": 0.5}]
--   sales_orders.standing                   where an order stands in its ERP now, kept after its month is closed
--   comm_salesperson_closes.payout_parts    what a close paid its person on each order: a later month pays what is open now less this
--
-- The figures are worked out in src/lib/commission/payout-steps.ts, here only whether an order's first tranche is in. comm_payout_share
-- and openShare must open the same share of the same order.

-- ── The tranches a scheme may hold ──────────────────────────────────────────
-- 1 to 12, each asking for more than the one before, their payouts coming to exactly 100%.
create or replace function public.comm_payout_steps_ok(p_steps jsonb)
returns boolean language plpgsql immutable set search_path to 'public'
as $function$
declare v_step jsonb; v_last numeric := -1; v_sum numeric := 0; v_paid numeric; v_pays numeric;
begin
  if p_steps is null then return true; end if;
  if jsonb_typeof(p_steps) <> 'array' or jsonb_array_length(p_steps) not between 1 and 12 then return false; end if;
  for v_step in select x from jsonb_array_elements(p_steps) x loop
    if jsonb_typeof(v_step -> 'paid') is distinct from 'number' or jsonb_typeof(v_step -> 'pays') is distinct from 'number' then return false; end if;
    v_paid := (v_step ->> 'paid')::numeric; v_pays := (v_step ->> 'pays')::numeric;
    if v_paid not between 0 and 1 or v_pays not between 0 and 1 or v_paid <= v_last then return false; end if;
    v_last := v_paid; v_sum := v_sum + v_pays;
  end loop;
  return v_sum = 1;
end $function$;
-- A CHECK runs as whoever saves the row.
revoke all on function public.comm_payout_steps_ok(jsonb) from public, anon;
grant execute on function public.comm_payout_steps_ok(jsonb) to authenticated, service_role;

alter table public.comm_schemes add column if not exists payout_steps jsonb;
comment on column public.comm_schemes.payout_steps is 'Payment tranches: [{paid, pays}], both 0-1 — once the customer has paid that share of an order, that share of its commission is paid out. Null: an order pays whole, once its deposit is in.';
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.comm_schemes'::regclass and conname = 'comm_schemes_payout_steps_ok') then
    alter table public.comm_schemes add constraint comm_schemes_payout_steps_ok check (public.comm_payout_steps_ok(payout_steps));
  end if;
end $$;

-- The share of an order's commission its customer's payments have opened. Short by under a ringgit is in, as the ERP reads a payment;
-- an order of nothing, or a credit, waits for nothing.
create or replace function public.comm_payout_share(p_steps jsonb, p_total numeric, p_collected numeric)
returns numeric language sql immutable set search_path to 'public'
as $function$
  select case when p_total <= 0 then 1 else coalesce((
    select sum((s ->> 'pays')::numeric) from jsonb_array_elements(p_steps) s cross join lateral (select round(p_total * (s ->> 'paid')::numeric, 2) as needed) n
     where n.needed <= 0 or (p_collected > 0 and p_collected > n.needed - 1)), 0) end
$function$;
-- What must be in before any of it is paid: the first tranche that pays something.
create or replace function public.comm_payout_needs(p_steps jsonb, p_total numeric)
returns numeric language sql immutable set search_path to 'public'
as $function$
  select round(p_total * (s ->> 'paid')::numeric, 2) from jsonb_array_elements(p_steps) s where (s ->> 'pays')::numeric > 0 order by (s ->> 'paid')::numeric limit 1
$function$;

-- ── Where an order stands in The Conts ERP ──────────────────────────────────
-- What its finance has confirmed: of an order with payment terms, what fills them; of one with none, what the ERP counts as paid.
create or replace function public.conts_collected(p_paid numeric, p_plan jsonb)
returns numeric language sql immutable set search_path to 'public'
as $function$ select coalesce((select sum((p ->> 'paid')::numeric) from jsonb_array_elements(p_plan) p), p_paid) $function$;
create or replace function public.conts_order_standing(o conts_orders, p_why text)
returns jsonb language sql stable set search_path to 'public'
as $function$ select jsonb_build_object('total', o.total, 'collected', conts_collected(o.paid, o.plan), 'stopped', p_why) $function$;
do $$ declare f text; begin
  foreach f in array array['comm_payout_share(jsonb, numeric, numeric)', 'comm_payout_needs(jsonb, numeric)', 'conts_collected(numeric, jsonb)', 'conts_order_standing(conts_orders, text)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

alter table public.sales_orders add column if not exists standing jsonb;
comment on column public.sales_orders.standing is '{total, collected, stopped}: where the order stands in its own ERP now, followed after its commission has begun and the bill stays as it was counted. Null: the ERP it came from says none.';
alter table public.comm_salesperson_closes add column if not exists payout_parts jsonb not null default '[]';
comment on column public.comm_salesperson_closes.payout_parts is 'What this close paid its person on each order paid in tranches, and at what terms (PayoutPart, src/lib/commission/payout-steps.ts).';
do $$ begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.comm_salesperson_closes'::regclass and conname = 'comm_salesperson_closes_parts_are_a_list') then
    alter table public.comm_salesperson_closes add constraint comm_salesperson_closes_parts_are_a_list check (jsonb_typeof(payout_parts) = 'array');
  end if;
end $$;

-- Production's bodies, the statements named swapped and nothing else (as in 20261226060000: whitespace-blind, each there exactly once,
-- one already swapped left alone, all of a function's at once). Their md5 on 2026-12-26:
--   conts_order_bill 3a6c95bf00cc5f3656f717f06e309356 · conts_orders_finish a3e77dd38f441bbf9c2a1c06657484fb · member_conts_orders fb02631aebbdc11990ee54d880ac5454
--   comm_close_salespeople a312e65fe1572b15d237ae774d0fefe7 · comm_salesperson_closes_guard 9b0f05da0c15c35721570013439babe0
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

-- ── Its bill waits for our first tranche, and says where the order stands ───
-- A bill whose commission has begun stays as it was counted. Paid in tranches, a total that changed since is no reason to hold it: the
-- next tranche follows the order as it stands now.
select pg_temp.swap_all('public.conts_order_bill(text)', array[
  [$q$v_month date; v_try date;$q$, $q$v_steps jsonb; v_needed numeric; v_reached boolean; v_stands jsonb; v_begun boolean; v_month date; v_try date;$q$],
  [$q$v_ours := conts_order_not_ours(o, f, v_staff) is null;$q$,
   $q$v_ours := conts_order_not_ours(o, f, v_staff) is null;
  -- What its commission waits for: the sub-department's payment tranches, else the first batch of the ERP's own terms.
  select s.payout_steps into v_steps from comm_schemes s where s.sub_department_id = f.sub_department_id and s.is_active and s.effective_to is null limit 1;
  v_stands := conts_order_standing(o, v_why);
  v_needed := case when v_steps is null then o.first_due else comm_payout_needs(v_steps, o.total) end;
  v_reached := o.total <= 0 or case when v_steps is null then o.first_in else comm_payout_share(v_steps, o.total, (v_stands ->> 'collected')::numeric) > 0 end;$q$],
  [$q$if b.order_total = o.total and b.order_date = o.so_date and v_old_sub is not distinct from f.sub_department_id$q$,
   $q$v_begun := exists (select 1 from comm_salesperson_closes c where c.sub_department_id = v_old_sub and c.reopened_at is null and c.payout_parts @> jsonb_build_array(jsonb_build_object('order_no', p_doc)));
    if b.standing is distinct from v_stands and not commission_order_period_locked(v_old_sub, b.period_month) then
      update sales_orders set standing = v_stands where id = b.id;
    end if;
    if (b.order_total = o.total or v_begun) and b.order_date = o.so_date and v_old_sub is not distinct from f.sub_department_id$q$],
  [$q$v_state := case when v_why is null then 'written' else 'out' end; v_note := v_why;$q$,
   $q$v_state := case when v_why is null then 'written' else 'out' end;
      v_note := coalesce(v_why, case when b.order_total <> o.total then 'Its total changed after its commission began: the next tranche follows it' end);$q$],
  [$q$if not b.cancelled and (b.balance is distinct from o.balance or$q$, $q$if not b.cancelled and (b.balance is distinct from b.order_total - o.total + o.balance or$q$],
  [$q$update sales_orders set balance = o.balance, erp_status = upper(o.status),$q$, $q$update sales_orders set balance = b.order_total - o.total + o.balance, erp_status = upper(o.status),$q$],
  [$q$erp_on_hold = o.on_hold, synced_at = now()$q$, $q$erp_on_hold = o.on_hold, standing = v_stands, synced_at = now()$q$],
  [$q$deposit_needed = o.first_due, deposit_reached = o.first_in or o.total <= 0, cancelled = false,$q$, $q$deposit_needed = v_needed, deposit_reached = v_reached, standing = v_stands, cancelled = false,$q$],
  [$q$order_total, balance, deposit_needed, deposit_reached, source, erp_status, synced_at, raw)$q$, $q$order_total, balance, deposit_needed, deposit_reached, standing, source, erp_status, synced_at, raw)$q$],
  [$q$o.total, o.balance, o.first_due, o.first_in or o.total <= 0, 'conts_erp',$q$, $q$o.total, o.balance, v_needed, v_reached, v_stands, 'conts_erp',$q$]]);

-- ── The tranches change: what each order not begun waits for changes with them ──
create or replace function public.comm_payout_steps_guard()
returns trigger language plpgsql set search_path to 'public'
as $function$
begin
  if new.payout_steps is not null and not conts_feeds(new.sub_department_id) then
    raise exception 'Payment tranches are for a sub-department whose orders come from The Conts ERP.' using errcode = '22023';
  end if;
  return new;
end $function$;
create or replace function public.comm_payout_steps_follow()
returns trigger language plpgsql security definer set search_path to 'public'
as $function$
begin
  perform conts_orders_alone();
  update sales_orders b set deposit_needed = g.needed, deposit_reached = g.reached
    from sales_import_batches i, conts_orders o
         cross join lateral (select case when new.payout_steps is null then o.first_due else comm_payout_needs(new.payout_steps, o.total) end as needed,
                                    o.total <= 0 or case when new.payout_steps is null then o.first_in else comm_payout_share(new.payout_steps, o.total, conts_collected(o.paid, o.plan)) > 0 end as reached) g
   where i.id = b.batch_id and i.sub_department_id = new.sub_department_id and b.source = 'conts_erp' and o.doc_no = b.order_no and not b.cancelled
     and not exists (select 1 from comm_order_releases c where c.sub_department_id = new.sub_department_id and c.order_no = b.order_no)
     and not commission_order_period_locked(new.sub_department_id, b.period_month)
     and (b.deposit_needed, b.deposit_reached) is distinct from (g.needed, g.reached);
  return null;
end $function$;
revoke all on function public.comm_payout_steps_guard() from public, anon, authenticated;
revoke all on function public.comm_payout_steps_follow() from public, anon, authenticated;
drop trigger if exists comm_schemes_payout_steps_guard on public.comm_schemes;
create trigger comm_schemes_payout_steps_guard before insert or update of payout_steps, sub_department_id on public.comm_schemes
  for each row when (new.payout_steps is not null) execute function public.comm_payout_steps_guard();
drop trigger if exists comm_schemes_payout_steps_follow on public.comm_schemes;
create trigger comm_schemes_payout_steps_follow after update of payout_steps on public.comm_schemes
  for each row when (old.payout_steps is distinct from new.payout_steps) execute function public.comm_payout_steps_follow();

-- ── A close keeps what it paid on each order ────────────────────────────────
-- Refused when what earlier closes paid on it is no longer what the page read: the balance would be paid on a wrong footing.
select pg_temp.swap_all('public.comm_close_salespeople(uuid, date, jsonb, uuid)', array[
  [$q$SELECT u.name INTO v_name FROM users u WHERE u.id = auth.uid();$q$,
   $q$-- An order paid in tranches: what was paid on it before must still be what the page read (20261226080000).
    SELECT p->>'order_no' INTO v_taken
      FROM JSONB_ARRAY_ELEMENTS(p_closes) e, JSONB_ARRAY_ELEMENTS(COALESCE(e->'payout_parts', '[]'::JSONB)) p
     WHERE COALESCE((p->>'paid_before')::NUMERIC, 0) <> COALESCE((
             SELECT SUM((q->>'amount')::NUMERIC) FROM comm_salesperson_closes c, JSONB_ARRAY_ELEMENTS(c.payout_parts) q
              WHERE c.sub_department_id = p_sub_department_id AND c.staff_id = (e->>'staff_id')::UUID AND c.reopened_at IS NULL
                AND q->>'order_no' = p->>'order_no' AND q->>'component' = p->>'component' AND q->>'seller_id' = p->>'seller_id'), 0)
     LIMIT 1;
    IF v_taken IS NOT NULL THEN
        RAISE EXCEPTION 'What was paid on % has changed — refresh the page', v_taken USING ERRCODE = '23CLS';
    END IF;

    SELECT u.name INTO v_name FROM users u WHERE u.id = auth.uid();$q$],
  [$q$summary, statement, released_orders, deferred_orders, penalised_orders, order_ids, run_id, closed_by, closed_by_name)$q$,
   $q$summary, statement, released_orders, deferred_orders, penalised_orders, order_ids,
        payout_parts, run_id, closed_by, closed_by_name)$q$],
  [$q$'[]'::JSONB))::UUID), '{}'), p_run_id, auth.uid(), v_name$q$,
   $q$'[]'::JSONB))::UUID), '{}'),
           COALESCE(e->'payout_parts', '[]'::JSONB), p_run_id, auth.uid(), v_name$q$]]);

-- Locked with the rest of the close; and a month whose orders a later one has paid more of is reopened after that one.
select pg_temp.swap_all('public.comm_salesperson_closes_guard()', array[
  [$q$IF NEW.reopened_at IS NULL OR ROW(NEW.sub_department_id,$q$, $q$IF NEW.reopened_at IS NULL OR NEW.payout_parts IS DISTINCT FROM OLD.payout_parts
       OR ROW(NEW.sub_department_id,$q$],
  [$q$RAISE EXCEPTION 'A closed month is locked — reopen it to change anything' USING ERRCODE = '23CLS'; END IF; RETURN NEW;$q$,
   $q$RAISE EXCEPTION 'A closed month is locked — reopen it to change anything'
            USING ERRCODE = '23CLS';
    END IF;
    -- (20261226080000) The rest of an order is worked out from what this month paid on it.
    DECLARE v_later RECORD;
    BEGIN
        SELECT c.period_month, q->>'order_no' AS order_no INTO v_later
          FROM comm_salesperson_closes c, JSONB_ARRAY_ELEMENTS(c.payout_parts) q
         WHERE c.sub_department_id = OLD.sub_department_id AND c.staff_id = OLD.staff_id AND c.reopened_at IS NULL AND c.period_month > OLD.period_month
           AND EXISTS (SELECT 1 FROM JSONB_ARRAY_ELEMENTS(OLD.payout_parts) p
                        WHERE p->>'order_no' = q->>'order_no' AND p->>'component' = q->>'component' AND p->>'seller_id' = q->>'seller_id')
         ORDER BY c.period_month DESC LIMIT 1;
        IF FOUND THEN
            RAISE EXCEPTION '% was paid the rest of % in % — reopen that month first',
                COALESCE((SELECT s.employee_name FROM hr_staff_costs s WHERE s.id = OLD.staff_id), 'This salesperson'), v_later.order_no, TO_CHAR(v_later.period_month, 'FMMonth YYYY')
                USING ERRCODE = '23CLS';
        END IF;
    END;
    RETURN NEW;$q$]]);

-- ── A month to pay it in ────────────────────────────────────────────────────
-- What an earlier order still owes is paid in a month still open, and a month was made only by an order signed in it. The current one is
-- there now while a sub-department has any order standing.
select pg_temp.swap_all('public.conts_orders_finish(uuid, text[], text)', array[
  [$q$update conts_order_sync set running = false, finished_at = clock_timestamp(),$q$,
   $q$insert into sales_import_batches (sub_department_id, period_month, file_name, source, status, notes)
  select f.sub_department_id, m.this_month, 'The Conts ERP', 'conts_erp', 'committed', 'Read from The Conts ERP. Orders follow the ERP as they change.'
    from conts_order_feeds f cross join (select date_trunc('month', now() at time zone 'Asia/Kuala_Lumpur')::date as this_month) m
   where f.sub_department_id is not null and exists (select 1 from conts_orders o where o.side = f.side and o.bill_state = 'written')
     and not exists (select 1 from sales_import_batches i where i.sub_department_id = f.sub_department_id and i.period_month = m.this_month and i.status = 'committed');
  update conts_order_sync set running = false, finished_at = clock_timestamp(),$q$]]);

-- ── What the Revenue app reads: the tranches, and what of each order counts toward them ──
select pg_temp.swap_all('public.member_conts_orders(uuid, uuid, boolean)', array[
  [$q$'syncedAt', (select y.finished_at from conts_order_sync y where y.id),$q$,
   $q$'syncedAt', (select y.finished_at from conts_order_sync y where y.id),
      'tranches', (select s.payout_steps from comm_schemes s where s.sub_department_id = p_sub_department and s.is_active and s.effective_to is null limit 1),$q$],
  [$q$'balance', r.balance, 'steps',$q$, $q$'balance', r.balance, 'collected', conts_collected(r.paid, r.plan),
          'steps',$q$]]);

-- ── The orders already here ─────────────────────────────────────────────────
update public.sales_orders b set standing = public.conts_order_standing(o, public.conts_order_why_out(o, f, s.staff_id))
  from public.conts_orders o join public.conts_order_feeds f on f.side = o.side join public.conts_salespeople s on s.erp_id = o.erp_salesperson_id
 where b.source = 'conts_erp' and b.order_no = o.doc_no and b.standing is null;

notify pgrst, 'reload schema';
