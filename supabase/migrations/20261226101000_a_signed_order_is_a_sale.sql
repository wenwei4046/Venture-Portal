-- A signed order is a sale (2026-12-26 — the user, asked whether the Arena should count an order of The Conts ERP once it is signed,
-- as Insight does, or from its first payment: "once got sales order, then consider sales").
--
-- The Revenue app's sales of IR and DC — the Arena, the Championship, everybody's sales figure — count an order from the day it is
-- signed, at the total The Conts ERP has for it now; one that ERP cancelled or put on hold counts nowhere, though the bill of a month
-- already closed stays on Comm Cal as it was counted. What is paid of an order says when its commission may be, and nothing here does:
-- Comm Cal's ledgers and its ranks are not touched. Fair's bills count as before, once their 30% is in.
--
-- To undo: put member_order_facts_with_old_bills back from its md5 below.

-- Production's body, the statements named swapped and nothing else (as in 20261226080000: whitespace-blind, each there exactly once,
-- one already swapped left alone, all at once). Its md5 on 2026-12-26: 0ae8b32e6872580aaf47c309856d7fd6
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

select pg_temp.swap_all('public.member_order_facts_with_old_bills(uuid, date, date)', array[
  [$q$-- (20261226030000) An order of The Conts ERP is cleared by its first payment, as that ERP says it.
    OR coalesce(so.deposit_reached,$q$,
   $q$-- (20261226101000) An order of The Conts ERP is a sale from the day it is signed, whatever is paid of it.
    OR so.source='conts_erp'
    OR coalesce(so.deposit_reached,$q$],
  [$q$WHERE NOT so.cancelled AND so.order_date<=c.today$q$,
   $q$-- (20261226101000) One its ERP stopped after its month was closed is no sale, though its bill stands (standing: The Conts ERP's alone).
  WHERE NOT so.cancelled AND (so.standing->>'stopped') IS NULL AND so.order_date<=c.today$q$],
  [$q$o.brand_code,o.is_cleared,o.old_bill,o.manual_margin_pct,l.line_amount,l.cost_amount,l.option_charge_amount,$q$,
   $q$o.brand_code,o.is_cleared,o.old_bill,o.manual_margin_pct,l.line_amount,l.cost_amount,l.option_charge_amount,
   -- (20261226101000) What its total moved by since its bill was counted: a variation signed after its month was closed.
   coalesce((o.standing->>'total')::numeric-o.order_total,0) AS since,$q$],
  [$q$coalesce(sum(l.line_amount) FILTER(WHERE l.is_goods),0) AS goods,$q$,
   $q$coalesce(sum(l.line_amount) FILTER(WHERE l.is_goods),0)+coalesce(max(l.since),0) AS goods,$q$]]);

notify pgrst, 'reload schema';
