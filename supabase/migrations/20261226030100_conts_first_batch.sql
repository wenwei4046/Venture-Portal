-- The first payment is the ERP's own (2026-12-26 — the user: "the frist follow by erp batch payment only consider", and "only when
-- pay the first bacth payment set in erp , then only payout").
--
-- 20261226010000 read "first payment" as any money in. The Conts ERP bills an order in batches, by its payment terms (30% · 30% ·
-- 35% · 5%, set order by order), and says of each what it comes to, what finance has confirmed on it, what still waits for finance,
-- and whether it is received. Now:
--   the first half of the 10% is claimed once the FIRST batch is received, the rest once every batch is and nothing is owed;
--   our salespeople's commission on the order waits for the same first batch (sales_orders.deposit_needed / deposit_reached).
-- An order with no terms in the ERP has no first batch to go by: it waits until its terms are set, or until it is paid in full.

alter table public.conts_orders add column if not exists first_due numeric(15,2);
alter table public.conts_orders add column if not exists first_in boolean not null default false;
alter table public.conts_orders add column if not exists paid_up boolean not null default false;
comment on column public.conts_orders.first_due is 'What the first batch of its payment terms comes to. Null: the ERP has no terms for it.';
comment on column public.conts_orders.first_in is 'The ERP says that batch is received (or all of it is paid).';
comment on column public.conts_orders.paid_up is 'Every batch is received and nothing is owed.';

-- Where an order's money stands, by its terms. The two days are read off its payments: the day they came to the first batch, and
-- the day they came to the total. Null when that money is older than the ERP's payments, which name no day for it.
-- Short by under a ringgit counts as in: the ERP's own allowance.
create or replace function public.conts_order_money(p_total numeric, p_paid numeric, p_balance numeric, p_plan jsonb, p_payments jsonb)
returns table (first_due numeric, first_in boolean, paid_up boolean, first_paid_on date, fully_paid_on date)
language plpgsql stable set search_path to 'public'
as $function$
declare v_first boolean; v_all boolean; v_undated numeric := greatest(p_paid - coalesce((select sum((p ->> 'amount')::numeric) from jsonb_array_elements(p_payments) p), 0), 0);
begin
  select (array_agg(b.amount order by b.seq))[1], (array_agg(b.received order by b.seq))[1], bool_and(b.received) into first_due, v_first, v_all
    from (select (p ->> 'seq')::integer as seq, (p ->> 'amount')::numeric as amount, coalesce((p ->> 'received')::boolean, false) as received from jsonb_array_elements(p_plan) p) b
   where b.amount > 0;
  paid_up := p_total > 0 and case when v_all is null then p_balance < 0.005 else v_all and p_balance < 1 end;
  first_in := paid_up or coalesce(v_first, false);
  select min(c.day) filter (where first_in and v_undated <= coalesce(first_due, p_total) - 1 and c.so_far > coalesce(first_due, p_total) - 1),
         min(c.day) filter (where paid_up and v_undated <= p_total - 1 and c.so_far > p_total - 1) into first_paid_on, fully_paid_on
    from (select (p ->> 'on')::date as day, v_undated + sum((p ->> 'amount')::numeric) over (order by (p ->> 'on')::date) as so_far from jsonb_array_elements(p_payments) p) c;
  return next;
end $function$;
revoke all on function public.conts_order_money(numeric, numeric, numeric, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.conts_order_money(numeric, numeric, numeric, jsonb, jsonb) to service_role;

-- The functions of 20261226010000: production's bodies, the statements named swapped and nothing else (as in 20261226030000:
-- whitespace-blind, each there exactly once, one already swapped left alone; here all of a function's at once, because half of them
-- alone would not compile). Their md5 on 2026-12-26:
--   conts_orders_ingest c3d5ad6ee3937084961f2e4d54b19eb8 · conts_order_bill 6dd5d971f1bbf79de5775afeb363562e
--   conts_claim_rows 01e67f9077cacc6012bfde88920fd4cd · conts_orders_overview a99adae421e938dfac5ef7c3483cee87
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

-- ── A sync keeps where each order's money stands ────────────────────────────
select pg_temp.swap_all('public.conts_orders_ingest(uuid, jsonb, text)', array[
  [$q$declare r record; v_n integer := 0; v_undated numeric; v_first date; v_full date;$q$,
   $q$declare r record; v_n integer := 0; v_due numeric; v_in boolean; v_up boolean; v_first date; v_full date;$q$],
  [$q$-- Money the ERP counts but dates no day for was paid before it kept payments: it comes first.
    v_undated := greatest(r.paid - coalesce((select sum((p ->> 'amount')::numeric) from jsonb_array_elements(r.payments) p), 0), 0);
    v_first := case when r.paid > 0 and v_undated < 0.005 then (select min((p ->> 'on')::date) from jsonb_array_elements(r.payments) p) end;
    v_full := case when r.total > 0 and r.balance < 0.005 and v_undated < r.total - 0.005 then (
      select min(c.day) from (select (p ->> 'on')::date as day, v_undated + sum((p ->> 'amount')::numeric) over (order by (p ->> 'on')::date) as so_far
                                from jsonb_array_elements(r.payments) p) c where c.so_far >= r.total - 0.005) end;$q$,
   $q$select * into v_due, v_in, v_up, v_first, v_full from conts_order_money(r.total, r.paid, r.balance, r.plan, r.payments);$q$],
  [$q$first_paid_on, fully_paid_on, payments, variations, plan, erp_updated_at)$q$,
   $q$first_due, first_in, paid_up, first_paid_on, fully_paid_on, payments, variations, plan, erp_updated_at)$q$],
  [$q$v_first, v_full, r.payments,$q$, $q$v_due, v_in, v_up, v_first, v_full, r.payments,$q$],
  [$q$balance = excluded.balance, first_paid_on = excluded.first_paid_on,$q$,
   $q$balance = excluded.balance, first_due = excluded.first_due, first_in = excluded.first_in, paid_up = excluded.paid_up, first_paid_on = excluded.first_paid_on,$q$]]);

-- ── Its bill waits for the first batch ──────────────────────────────────────
-- An order of nothing, or a credit, waits for nothing. One already paid out keeps the answer it was paid on.
select pg_temp.swap_all('public.conts_order_bill(text)', array[
  [$q$order_total = o.total, balance = o.balance, cancelled = false,$q$,
   $q$order_total = o.total, balance = o.balance, deposit_needed = o.first_due, deposit_reached = o.first_in or o.total <= 0, cancelled = false,$q$],
  [$q$order_total, balance, source, erp_status, synced_at, raw)$q$, $q$order_total, balance, deposit_needed, deposit_reached, source, erp_status, synced_at, raw)$q$],
  [$q$o.total, o.balance, 'conts_erp',$q$, $q$o.total, o.balance, o.first_due, o.first_in or o.total <= 0, 'conts_erp',$q$]]);

-- ── What may be claimed ─────────────────────────────────────────────────────
-- Of each order: the first part once its first batch is in, the rest once all of it is paid. Everything else as it was.
select pg_temp.swap_all('public.conts_claim_rows(uuid)', array[
  [$q$select o.doc_no, o.total, o.paid, o.balance, t.pct as bill_pct,$q$, $q$select o.doc_no, o.total, o.first_in, o.paid_up, t.pct as bill_pct,$q$],
  [$q$when o.total > 0 and o.balance < 0.005 then o.whole$q$, $q$when o.paid_up then o.whole$q$],
  [$q$when o.paid > 0.005 and o.total > 0 then o.first_part$q$, $q$when o.first_in and o.total > 0 then o.first_part$q$]]);

-- ── What the page reads: the first batch, and how many are in ───────────────
select pg_temp.swap_all('public.conts_orders_overview(uuid)', array[[$q$'firstPaidOn', o.first_paid_on,$q$,
  $q$'batches', (select jsonb_build_object('count', count(*), 'received', count(*) filter (where (p ->> 'received')::boolean), 'first', (array_agg(
                                              jsonb_build_object('label', p ->> 'label', 'amount', (p ->> 'amount')::numeric, 'paid', (p ->> 'paid')::numeric, 'waiting', (p ->> 'waiting')::numeric)
                                              order by (p ->> 'seq')::integer))[1])
                                            from jsonb_array_elements(o.plan) p where (p ->> 'amount')::numeric > 0 having count(*) > 0),
                              'firstPaidOn', o.first_paid_on,$q$]]);

-- ── The orders already here ─────────────────────────────────────────────────
-- By what the last sync brought. One whose terms came without their amounts has none until the next sync, minutes away.
update public.conts_orders o set first_due = m.first_due, first_in = m.first_in, paid_up = m.paid_up, first_paid_on = m.first_paid_on, fully_paid_on = m.fully_paid_on
  from public.conts_orders x cross join lateral public.conts_order_money(x.total, x.paid, x.balance, x.plan, x.payments) m
 where o.doc_no = x.doc_no;
update public.sales_orders b set deposit_needed = o.first_due, deposit_reached = o.first_in or o.total <= 0
  from public.conts_orders o
 where b.source = 'conts_erp' and b.order_no = o.doc_no
   and not exists (select 1 from public.comm_order_releases c where c.order_no = b.order_no);

notify pgrst, 'reload schema';
