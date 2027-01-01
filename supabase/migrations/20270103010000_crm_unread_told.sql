-- THE CRM'S NUMBER IS TOLD, NOT ASKED FOR (2027-01-02, PR 5 of the database's lightening — Loo: "CRM 未读数字，改成有新的才通知").
--
-- The Revenue app's CRM button carries the unread messages of one's own chats (crm_my_unread()) and moves as a customer writes. It
-- listened to crm_contacts itself, and for that Supabase asks the database nine times a second whether anything changed, for as long as
-- ONE phone or computer has the app open: 12% of the database's work, the largest single piece, on a quiet evening too.
--
-- Now the database says it, once, on the login's own private channel `bell:<login>` (mig 20261014223000, its policy as it is): the event
-- `crm`, and nothing else — no name, no number, no word of the message. The app then reads its number, as before.
--
-- To whom: whoever's number moved, and nobody else. A customer's row whose unread messages or whose salesperson changed tells the person
-- it is given to, the one it was taken from, and those it is shared with, unless they hid the chat; each asked first, AS THEM, whether the
-- CRM still knows them as that person (crm_me(), which wants CRM · View) and whether the customer's brand is still theirs
-- (crm_my_brands()) — the rules crm_my_unread() itself goes by. So a CRM taken away is silent from the very next message. Until now
-- whoever may read every customer (the Principal, a Revenue Director, a leader) heard of every customer's, and read a number that had not
-- moved.
--
-- One ping a person a statement. A failure only warns: a notice never stops the message it tells of.
-- crm_contacts stays in the supabase_realtime publication for the pages that were open before this; a later migration takes it out.
-- To undo: drop the two triggers (the app of before never needed them).

create or replace function public.crm_unread_ping()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sub   text := current_setting('request.jwt.claim.sub', true);
  v_moved jsonb;
  v_told  uuid[] := '{}';
  r       record;
begin
  -- The customers whose unread messages count differently now, or for somebody else: whose they are, and whose they were.
  if tg_op = 'INSERT' then
    select jsonb_agg(jsonb_build_object('id', n.id, 'account', n.account_id, 'staff', n.assigned_to)) into v_moved
      from fresh n where n.unread > 0;
  else
    select jsonb_agg(jsonb_build_object('id', n.id, 'account', n.account_id, 'staff', w.staff)) into v_moved
      from fresh n join before_rows b on b.id = n.id cross join lateral (values (n.assigned_to), (b.assigned_to)) w(staff)
     where (n.unread, n.assigned_to) is distinct from (b.unread, b.assigned_to) and (n.unread > 0 or b.unread > 0);
  end if;
  if v_moved is null then return null; end if;

  for r in
    with moved as (select * from jsonb_to_recordset(v_moved) as m(id uuid, account text, staff uuid)),
    whose as (select id, account, staff from moved
              union select m.id, m.account, sh.staff_id from moved m join crm_contact_shares sh on sh.contact_id = m.id)
    select distinct u.id as login, w.staff, crm_brand_of(w.account) as brand
      from whose w
      join hr_staff_costs s on s.id = w.staff and s.status = 'active'
      -- Their login; for the Boss's customers the Principal's shared one too, which crm_me() takes for the Boss.
      join users u on u.is_active and (u.id = s.user_id or (u.role = 'principal'
        and exists (select 1 from crm_role_map t where t.title_id = s.title_id and t.crm_role = 'boss')))
     where not exists (select 1 from crm_contact_prefs p where p.staff_id = w.staff and p.contact_id = w.id and p.hidden)
  loop
    continue when r.login = any (v_told);
    perform set_config('request.jwt.claim.sub', r.login::text, true);
    if crm_me() = r.staff and (r.brand is null or r.brand = any (crm_my_brands())) then
      perform realtime.send(jsonb_build_object('at', now()), 'crm', 'bell:' || r.login::text, true);
      v_told := v_told || r.login;
    end if;
  end loop;
  perform set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  return null;
exception when others then
  -- What was set in here, the claim too, is as it was before.
  raise warning 'crm_unread_ping: %', sqlerrm;
  return null;
end $$;

comment on function public.crm_unread_ping() is
  'The Revenue app''s CRM number, told (2027-01-02): a customer''s unread messages or salesperson changing pings whoever''s own number moved, on their own private channel bell:<user id> — no content.';

revoke all on function public.crm_unread_ping() from public, anon, authenticated;

create or replace trigger crm_contacts_unread_in after insert on public.crm_contacts
  referencing new table as fresh for each statement execute function public.crm_unread_ping();
create or replace trigger crm_contacts_unread_moved after update on public.crm_contacts
  referencing old table as before_rows new table as fresh for each statement execute function public.crm_unread_ping();
