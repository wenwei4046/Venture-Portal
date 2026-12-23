-- Won after a visit was marked Follow up (2026-12-23; the owner, on Martin Choo's chat: "AFTER APPT MEET CUSTOMER APP CANT
-- PICK WON"). A visit marked Show up → Follow up was closed for good: crm_set_won_files and crm_visit_outcome both refused
-- it ("This visit is already marked."), so a customer who came, thought about it and then bought could not be made Won.
--
-- Now such a visit — attended, outcome follow_up, its customer not Won already — may still become Won, with the same amount,
-- quotation and bank slip. The visit stays the one visit (no second appointment in the figures). Nothing else may be marked
-- twice: a No show, Lost, Won or cancelled visit is refused as before, and so is any outcome but Won.
--
-- One statement swapped in each of PRODUCTION's bodies (md5(prosrc) when written: crm_visit_outcome
-- 5782993e599854cdf219d72f86ec8890, crm_set_won_files 3998be358000d4523e94c0160d362e18); everything else is as it was,
-- crm_can_reply first. Running it again does nothing.
do $$
declare
  v_def text;
  v_old constant text := $q$if a.state <> 'booked' then raise exception 'This visit is already marked.' using errcode = '22023'; end if;$q$;
  v_open constant text := $q$a.state = 'attended' and a.outcome is not distinct from 'follow_up'
          and not exists (select 1 from crm_contacts w where w.id = a.contact_id and w.status = 'won')$q$;
  v_new text;
  f record;
begin
  for f in
    select * from (values
      ('crm_set_won_files', 'p_appointment uuid, p_quote_path text, p_quote_name text, p_slip_path text, p_slip_name text', ''),
      ('crm_visit_outcome', 'p_appointment uuid, p_came boolean, p_outcome text, p_amount numeric, p_reason text, p_note text',
       $q$p_came is true and p_outcome is not distinct from 'won' and $q$)
    ) as t(fn, args, extra)
  loop
    v_def := null;
    select pg_get_functiondef(p.oid) into v_def from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.proname = f.fn and pg_get_function_identity_arguments(p.oid) = f.args;
    if v_def is null then raise exception '% is missing', f.fn; end if;
    v_new := $q$if a.state <> 'booked' and not ($q$ || f.extra || v_open || $q$) then raise exception 'This visit is already marked.' using errcode = '22023'; end if;$q$;
    if position(v_new in v_def) > 0 then continue; end if;  -- already there
    if (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 then
      raise exception '%: the check this migration changes is not there exactly once', f.fn;
    end if;
    execute replace(v_def, v_old, v_new);
  end loop;
end $$;
