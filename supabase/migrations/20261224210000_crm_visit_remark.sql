-- A visit's result may be marked again, however long ago it was (2026-12-24; the owner: "当我点回appointment 我可以再次去remark ，
-- 即使过了很久，因为这个需要时间去f/up"). 20261223150000 let a visit marked Follow up become Won, and nothing else.
--
-- Now a visit marked Show up or No show takes a new result — Follow up, Won or Lost, come or not — until its customer is Won
-- (and never a visit that was itself Won). Rebooked stays the Calendar's, for a booked visit. Each result keeps its rules: Won
-- its amount and both files, Lost its reason. The key's photo is asked as before, except of a visit already marked Show up:
-- that one gave it then, or its showroom handed no key over at the time. A key's photo may be added to a marked visit too, so
-- a No show that turns out to have come can still be marked.
--
-- One check swapped in each of PRODUCTION's bodies (md5(prosrc) when written: crm_visit_outcome
-- 7fa6ac94271beea8d69021ee2f59bd99, crm_set_won_files 30ee459e5f031c9925be0e466e667352, crm_set_key_photo
-- 2bba054d37f82f7dc953b6abb07b6b19), and the key's in crm_visit_outcome; everything else is as it was, crm_can_reply first.
-- Running it again does nothing.
do $$
declare
  c_not_won constant text := $q$not exists (select 1 from crm_contacts w where w.id = a.contact_id and w.status = 'won')$q$;
  c_said constant text := $q$ then raise exception 'This visit is already marked.' using errcode = '22023'; end if;$q$;
  c_came constant text := $q$a.state = 'attended' and a.outcome is not distinct from 'follow_up'
          and $q$ || c_not_won;
  c_open constant text := $q$a.state in ('attended', 'no_show') and a.outcome is distinct from 'won' and $q$ || c_not_won;
  v_def text;
  v_old text;
  v_new text;
  f record;
begin
  for f in
    select * from (values
      ('crm_set_won_files', 'p_appointment uuid, p_quote_path text, p_quote_name text, p_slip_path text, p_slip_name text',
        $q$if a.state <> 'booked' and not ($q$ || c_came || ')' || c_said,
        $q$if a.state <> 'booked' and not ($q$ || c_open || ')' || c_said),
      ('crm_set_key_photo', 'p_appointment uuid, p_kind text, p_path text',
        $q$if a.state <> 'booked'$q$ || c_said,
        $q$if a.state <> 'booked' and not ($q$ || c_open || ')' || c_said),
      ('crm_visit_outcome', 'p_appointment uuid, p_came boolean, p_outcome text, p_amount numeric, p_reason text, p_note text',
        $q$if a.state <> 'booked' and not (p_came is true and p_outcome is not distinct from 'won' and $q$ || c_came || ')' || c_said,
        $q$if a.state <> 'booked' and not (coalesce(p_outcome, '') in ('follow_up', 'won', 'lost') and $q$ || c_open || ')' || c_said),
      ('crm_visit_outcome', 'p_appointment uuid, p_came boolean, p_outcome text, p_amount numeric, p_reason text, p_note text',
        'if v_keys and p_came and a.key_back_path is null then',
        $q$if v_keys and p_came and a.state <> 'attended' and a.key_back_path is null then$q$)
    ) as t(fn, args, was, becomes)
  loop
    v_def := null;
    select pg_get_functiondef(p.oid) into v_def from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.proname = f.fn and pg_get_function_identity_arguments(p.oid) = f.args;
    if v_def is null then raise exception '% is missing', f.fn; end if;
    -- A line may end CR LF where a checkout wrote it so.
    v_old := replace(f.was, chr(13), ''); v_new := replace(f.becomes, chr(13), ''); v_def := replace(v_def, chr(13), '');
    if position(v_new in v_def) > 0 then continue; end if;  -- already there
    if (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 then
      raise exception '%: the check this migration changes is not there exactly once', f.fn;
    end if;
    execute replace(v_def, v_old, v_new);
  end loop;
end $$;
