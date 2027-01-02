-- A sales order keyed straight into The Conts ERP finds its chat by the customer's phone (2027-01-02 — the user, of an order
-- standing under the name on it beside its own customer, known in the chat by another: "ERP 和 CRM 两边都改，号码一样就提示，由 sales 确认才连").
--
--   conts_order_phones    the phone on each order the portal follows, digits alone (lead_phone_digits). Read by nobody: a screen is
--                         told which customers have it, never the number.
--   conts_orders_phones   the sync hands them in, apart from the orders: an order's bill has nothing to do with them.
--   crm_sales_orders      an order nobody has names those customers (samePhone), of the ones its reader may work.
--
-- Nothing links itself: conts_order_chat_set is still the one way, pressed by a person.

create table if not exists public.conts_order_phones (
  doc_no text primary key references public.conts_orders(doc_no) on delete cascade,
  phone text not null check (phone ~ '^[0-9]{9,15}$'),
  at timestamptz not null default now()
);
alter table public.conts_order_phones enable row level security;
revoke all on public.conts_order_phones from anon, authenticated;
create index if not exists crm_contacts_phone_digits_idx on public.crm_contacts (public.lead_phone_digits(phone));

-- p_rows: [{ doc, phone }]. Answers how many changed. A phone taken off the order is forgotten, and so is one that is no number
-- (too short, too long, or one digit over and over): it would match whoever else was keyed in that way.
create or replace function public.conts_orders_phones(p_run uuid, p_rows jsonb, p_key text)
returns integer language plpgsql security definer set search_path to 'public'
as $function$
declare v_gone integer; v_set integer;
begin
  perform conts_orders_may(p_key);
  perform conts_orders_running(p_run);
  perform conts_orders_alone();
  delete from conts_order_phones k using (select distinct on (x.doc) x.doc, case when x.d ~ '^[0-9]{9,15}$' and x.d !~ '^0?([0-9])\1+$' then x.d end as phone
            from (select btrim(e ->> 'doc') as doc, lead_phone_digits(e ->> 'phone') as d from jsonb_array_elements(p_rows) e) x order by x.doc) i where k.doc_no = i.doc and i.phone is null;
  get diagnostics v_gone = row_count;
  insert into conts_order_phones as k (doc_no, phone) select i.doc, i.phone from (select distinct on (x.doc) x.doc, case when x.d ~ '^[0-9]{9,15}$' and x.d !~ '^0?([0-9])\1+$' then x.d end as phone
            from (select btrim(e ->> 'doc') as doc, lead_phone_digits(e ->> 'phone') as d from jsonb_array_elements(p_rows) e) x order by x.doc) i
   where i.phone is not null and exists (select 1 from conts_orders o where o.doc_no = i.doc)
  on conflict (doc_no) do update set phone = excluded.phone, at = now() where k.phone <> excluded.phone;
  get diagnostics v_set = row_count;
  return v_gone + v_set;
end $function$;
revoke all on function public.conts_orders_phones(uuid, jsonb, text) from public, authenticated;
grant execute on function public.conts_orders_phones(uuid, jsonb, text) to anon;

-- 20261226060000's own, and samePhone.
create or replace function public.crm_sales_orders()
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $function$
declare v_all boolean := coalesce(crm_sees_all(), false); v_brands text[];
begin
  if crm_my_role() is null then return '[]'::jsonb; end if;
  v_brands := crm_my_brands();
  return coalesce((
    with mine as materialized (select l.brand, l.staff from crm_my_lines() l where not v_all)
    select jsonb_agg(jsonb_build_object('doc', r.doc_no, 'brand', r.brand, 'date', r.so_date, 'customer', r.customer, 'project', r.project, 'total', r.total, 'paid', r.paid, 'firstIn', r.first_in, 'paidUp', r.paid_up,
                                        'stopped', r.stopped, 'seller', r.seller_id, 'sellerName', r.seller_name, 'holders', h.held, 'contact', l.contact_id, 'samePhone', s.same) order by r.so_date desc, r.doc_no desc)
      from conts_sales_rows(null, null) r left join conts_order_chats l on l.doc_no = r.doc_no
      -- A shared order: only the parts of one's own line, so its figures are the line's.
      cross join lateral (select case when v_all then r.holders else (select jsonb_agg(x.held order by x.n) from jsonb_array_elements(r.holders) with ordinality x(held, n)
                                                                        join mine on mine.brand = r.brand and mine.staff = (x.held ->> 'id')::uuid) end as held) h
      -- Nobody's yet: the customers this person works, of the order's own company, whose phone it is. Which ones, never the number.
      cross join lateral (select case when l.contact_id is null and r.stopped is null then coalesce((
          select jsonb_agg(c.id order by c.created_at, c.id) from conts_order_phones p join crm_contacts c on lead_phone_digits(c.phone) = p.phone
           where p.doc_no = r.doc_no and coalesce(crm_brand_of(c.account_id), r.brand) = r.brand and crm_can_reply(c.id)), '[]'::jsonb) else '[]'::jsonb end as same) s
     where r.brand = any (v_brands) and h.held is not null), '[]'::jsonb);
end $function$;

-- The screens are told when a phone comes in (crm_pulse: production's body, one statement swapped, as 20261226060000).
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
select pg_temp.swap_all('public.crm_pulse()', array[[
  $q$(SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.conts_order_chats),$q$,
  $q$(SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.conts_order_chats),
      (SELECT concat_ws('.', count(*), sum(xmin::text::bigint)) FROM public.conts_order_phones),$q$]]);

select public.audit_register('conts_order_phones', 'Phones on The Conts'' sales orders', 'Revenue', '{}', 'none', p_reason => 'The ERP''s own, read again at each sync; who linked an order is in conts_order_chats');

notify pgrst, 'reload schema';
