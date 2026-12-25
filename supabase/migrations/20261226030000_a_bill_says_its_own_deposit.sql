-- A bill may say itself whether what it waits for is in (2026-12-26 — the user, of what is sold for The Conts and Dream Crafter:
-- "only when pay the first bacth payment set in erp , then only payout").
--
-- Comm Cal holds a bill until the customer has paid the scheme's share of its total (comm_schemes.deposit_threshold_pct: Fair's
-- 30%; IR and DC ask none). An order of The Conts ERP has payment terms of its own, set order by order, and that ERP says when
-- the first payment is in. Its bill keeps the answer and the amount (written by conts_order_bill, 20261226030100), and where a
-- bill has one it is asked in the scheme's place: on Comm Cal's list of bills, and in the Revenue app, where a bill that pays
-- nothing yet waits for its deposit. The engine reads the same two columns (isDepositMet, src/lib/commission/engine.ts).
-- Every other bill has neither, and nothing moves for it.

alter table public.sales_orders add column if not exists deposit_needed numeric(15,2);
alter table public.sales_orders add column if not exists deposit_reached boolean;
comment on column public.sales_orders.deposit_reached is 'Its own ERP''s answer: what must come in before the bill pays is in. Null: paid_amount against the scheme''s share decides.';
comment on column public.sales_orders.deposit_needed is 'What must come in, where deposit_reached answers. Null there: its ERP has set no payment terms yet.';

-- Production's bodies, one statement swapped each (as in 20261221100000: whitespace-blind, exactly once; a body already swapped is
-- left alone). Their md5 on 2026-12-26:
--   revenue_month_orders                   e0eed935cedfa92e6bf5436fad2f49a5
--   member_order_facts_with_old_bills      f24cb787bcd0dcb51c1fb8fb8d2a3bb0
--   member_order_book_for_staff            619d829993d8b85c69c62a256ccb6597
--   member_principal_department_order_book e4c1d75c323fafe0376733774e7c0249
create or replace function pg_temp.swap_check(p_sig regprocedure, p_old text, p_new text)
returns void language plpgsql as $fn$
declare
  v_src text := (select prosrc from pg_proc where oid = p_sig);
  v_pat text; v_found text; v_n integer;
begin
  if strpos(v_src, p_new) > 0 then return; end if;
  v_pat := regexp_replace(regexp_replace(p_old, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g'), '\s+', '\\s+', 'g');
  select count(*) into v_n from regexp_matches(v_src, v_pat, 'g');
  if v_n <> 1 then
    raise exception '%: its statement is there % times, not once — production changed since this migration was written', p_sig, v_n;
  end if;
  v_found := (regexp_match(v_src, '(' || v_pat || ')'))[1];
  execute replace(pg_get_functiondef(p_sig), v_found, p_new);
end $fn$;

select pg_temp.swap_check('public.revenue_month_orders(uuid, date)',
  $q$CASE WHEN sc.pct IS NULL THEN NULL ELSE ROUND(o.order_total * sc.pct, 2) END,$q$,
  $q$CASE WHEN o.deposit_reached IS NOT NULL THEN o.deposit_needed WHEN sc.pct IS NULL THEN NULL ELSE ROUND(o.order_total * sc.pct, 2) END,$q$);
select pg_temp.swap_check('public.revenue_month_orders(uuid, date)',
  $q$CASE WHEN sc.pct IS NULL THEN TRUE
             ELSE COALESCE(o.paid_amount, 0) + 0.005 >= o.order_total * sc.pct END,$q$,
  $q$CASE WHEN o.deposit_reached IS NOT NULL THEN o.deposit_reached WHEN sc.pct IS NULL THEN TRUE
             ELSE COALESCE(o.paid_amount, 0) + 0.005 >= o.order_total * sc.pct END,$q$);

select pg_temp.swap_check('public.member_order_facts_with_old_bills(uuid, date, date)',
  $q$OR c.deposit_threshold_pct IS NULL OR so.order_total<=0
    OR so.paid_amount+0.005>=round(so.order_total*c.deposit_threshold_pct,2) AS is_cleared,$q$,
  $q$OR so.order_total<=0
    -- (20261226030000) An order of The Conts ERP is cleared by its first payment, as that ERP says it.
    OR coalesce(so.deposit_reached,c.deposit_threshold_pct IS NULL OR so.paid_amount+0.005>=round(so.order_total*c.deposit_threshold_pct,2)) AS is_cleared,$q$);

select pg_temp.swap_check(f::regprocedure,
  $q$'depositNeeded',CASE WHEN c.deposit_threshold_pct IS NULL THEN NULL ELSE round(so.order_total*c.deposit_threshold_pct,2) END,$q$,
  $q$'depositNeeded',CASE WHEN so.deposit_reached IS NOT NULL THEN so.deposit_needed WHEN c.deposit_threshold_pct IS NULL THEN NULL ELSE round(so.order_total*c.deposit_threshold_pct,2) END,$q$)
  from unnest(array['public.member_order_book_for_staff(uuid, uuid, date, date)', 'public.member_principal_department_order_book(uuid, text, text)']) f;

notify pgrst, 'reload schema';
