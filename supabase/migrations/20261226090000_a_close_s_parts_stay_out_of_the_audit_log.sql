-- What a close paid its person on each order (comm_salesperson_closes.payout_parts, 20261226080000) stays out of the Audit Log's copy of
-- the row, as its other snapshots do: the log blanks a close's four totals for whoever is not shown salaries, and these are the same money.

do $$ begin
  if to_regclass('public.audit_tables') is not null then
    update public.audit_tables set omit_columns = array_append(omit_columns, 'payout_parts')
     where table_name = 'comm_salesperson_closes' and not ('payout_parts' = any (omit_columns));
  end if;
end $$;
