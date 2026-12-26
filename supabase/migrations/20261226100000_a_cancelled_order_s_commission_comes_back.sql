-- A cancelled order's commission comes back by itself (2026-12-26 — the user, asked whether what was paid on an order of IR's or DC's
-- should be deducted by itself once The Conts ERP cancels it, as Fair's is: "need auto deduct").
--
-- Where an order stands (sales_orders.standing, 20261226080000) now says the day it was found cancelled there, or gone: cancelled_on.
-- From it src/lib/commission/payout-steps.ts takes back what each close paid on the order, in that month or the first one after it
-- still open for the person. On hold and a draft are no cancellation: nothing more is paid, and nothing comes back.
--
-- An order paid whole, where no tranches are set, is followed the same way now, a total that moved included — so standing says too
-- whether the first batch of the ERP's own terms is in (first_due, first_in): what a variation adds waits for it, as the order did.
--
-- To undo: put conts_order_bill and conts_orders_finish back from their md5 below; the key in standing may stay, nothing else reads it.

-- ── The day it was cancelled ────────────────────────────────────────────────
-- p_was: what was kept before, so the day stays the first one it was seen.
create or replace function public.conts_order_standing(o conts_orders, p_why text, p_was jsonb)
returns jsonb language sql stable set search_path to 'public'
as $function$
  select jsonb_build_object('total', o.total, 'collected', conts_collected(o.paid, o.plan), 'first_due', o.first_due, 'first_in', o.first_in or o.total <= 0, 'stopped', p_why,
    'cancelled_on', case when o.gone or upper(o.status) = 'CANCELLED' then coalesce(p_was ->> 'cancelled_on', to_char(now() at time zone 'Asia/Kuala_Lumpur', 'YYYY-MM-DD')) end)
$function$;
revoke all on function public.conts_order_standing(conts_orders, text, jsonb) from public, anon, authenticated;
grant execute on function public.conts_order_standing(conts_orders, text, jsonb) to service_role;
comment on column public.sales_orders.standing is '{total, collected, first_due, first_in, stopped, cancelled_on}: where the order stands in its own ERP now, followed after its commission has begun and the bill stays as it was counted. first_due, first_in: the first batch of its payment terms. cancelled_on: the day it was found cancelled there, or gone — what was paid on it is taken back. Null: the ERP it came from says none.';

-- Production's bodies, the statements named swapped and nothing else (as in 20261226080000: whitespace-blind, each there exactly once,
-- one already swapped left alone, all of a function's at once). Their md5 on 2026-12-26:
--   conts_order_bill 217ea6255d6089c9b1782884741301fe · conts_orders_finish 4355797d8a95ab357bc748cd9f3fcdab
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

-- One whose commission a close has given is not held for a person once it is cancelled: what was paid on it comes back by itself.
select pg_temp.swap_all('public.conts_order_bill(text)', array[
  [$q$v_stands := conts_order_standing(o, v_why);$q$, $q$v_stands := conts_order_standing(o, v_why, b.standing);$q$],
  [$q$if (b.order_total = o.total or v_begun) and b.order_date = o.so_date and v_old_sub is not distinct from f.sub_department_id$q$,
   $q$if (v_begun and not b.cancelled and (v_stands ->> 'cancelled_on') is not null)
       or (b.order_total = o.total or v_begun) and b.order_date = o.so_date and v_old_sub is not distinct from f.sub_department_id$q$],
  [$q$v_note := coalesce(v_why, case when b.order_total <> o.total then 'Its total changed after its commission began: the next tranche follows it' end);$q$,
   $q$v_note := case when v_why is not null and not b.cancelled then v_why || ': what was paid of its commission is taken back'
                     else coalesce(v_why, case when b.order_total <> o.total then 'Its total changed after its commission was given: a later month settles it' end) end;$q$]]);
drop function if exists public.conts_order_standing(conts_orders, text);

-- A month reopened brings the truth in for these too, as for one held: asked again at the end of every sync while the bill says
-- something else than the ERP.
select pg_temp.swap_all('public.conts_orders_finish(uuid, text[], text)', array[
  [$q$where o.bill_state = 'held' or (o.bill_state = 'written' and s.staff_id is not null and not conts_ours_on(s.staff_id, o.so_date)) order by o.doc_no loop$q$,
   $q$where o.bill_state = 'held' or (o.bill_state = 'written' and s.staff_id is not null and not conts_ours_on(s.staff_id, o.so_date))
               or exists (select 1 from sales_orders b where b.order_no = o.doc_no and b.source = 'conts_erp' and not b.cancelled and (o.bill_state = 'out' or b.order_total <> o.total)) order by o.doc_no loop$q$]]);

-- ── The orders already here ─────────────────────────────────────────────────
update public.sales_orders b set standing = n.standing
  from public.conts_orders o join public.conts_order_feeds f on f.side = o.side join public.conts_salespeople s on s.erp_id = o.erp_salesperson_id
       cross join lateral (select x.standing as was from public.sales_orders x where x.source = 'conts_erp' and x.order_no = o.doc_no) w
       cross join lateral (select public.conts_order_standing(o, public.conts_order_why_out(o, f, s.staff_id), w.was) as standing) n
 where b.source = 'conts_erp' and b.order_no = o.doc_no and b.standing is distinct from n.standing;

notify pgrst, 'reload schema';
