-- An order made from one of the portal's quotations links itself to its customer's chat (2026-12-26 — the user, of a customer whose
-- sale is keyed into The Conts ERP: "我要知道它是从哪一个 chat 那边来的，这个能怎样做到 linkage 吗？").
--
-- Convert to Sales Order hands the ERP a quotation under the portal's own reference, `<login>:<quotation>`. The ERP answers that
-- reference with the order it became (Conts-ERP, conts/ir-crm/orders.ts, quoteRef), and the quotation kept in its owner's Done
-- names the CRM customer picked in step 1. The sync puts the two together, as the owner would by hand: conts_order_chat_set is
-- asked as them, so both the order and the customer must be theirs to work.
--
-- Once an order. One the person took off or moved to another customer stays as they left it. One whose quotation names no CRM
-- customer, or that was keyed straight into the ERP, is linked by hand.

create table if not exists public.conts_order_quotes (
  doc_no text primary key check (length(doc_no) between 1 and 60),
  quote_ref text not null check (length(quote_ref) between 1 and 140),
  linked boolean not null,
  -- Why it did not link itself.
  note text,
  at timestamptz not null default now()
);
alter table public.conts_order_quotes enable row level security;
revoke all on public.conts_order_quotes from anon, authenticated;

-- p_rows: [{ doc, quote }], the orders of a page that name a quotation. Answers how many linked themselves. An order on hold, or not
-- on the portal yet, is looked at again at the next sync.
create or replace function public.conts_orders_quotes(p_run uuid, p_rows jsonb, p_key text)
returns integer language plpgsql security definer set search_path to 'public'
as $function$
declare
  r record; v_owner text; v_contact text; v_note text; v_n integer := 0; v_caller text := coalesce(current_setting('request.jwt.claim.sub', true), '');
begin
  perform conts_orders_may(p_key);
  perform conts_orders_running(p_run);
  perform conts_orders_alone();
  for r in
    select x.doc, x.ref from (select btrim(e ->> 'doc') as doc, btrim(e ->> 'quote') as ref from jsonb_array_elements(p_rows) e) x
     where x.ref ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}:[A-Za-z0-9_-]{1,64}$' and not exists (select 1 from conts_order_quotes k where k.doc_no = x.doc)
     order by x.doc
  loop
    if not exists (select 1 from conts_sales_rows(null, array[r.doc]) s where s.stopped is null) then continue; end if;
    v_note := null;
    v_owner := split_part(r.ref, ':', 1);
    select nullif(d.draft #>> '{s,crmId}', '') into v_contact from ir_quote_drafts d where d.owner = v_owner::uuid and d.id = split_part(r.ref, ':', 2);
    if exists (select 1 from conts_order_chats l where l.doc_no = r.doc) then v_note := 'Linked by hand first';
    elsif v_contact is null then v_note := 'Its quotation names no CRM customer';
    else
      begin
        perform set_config('request.jwt.claim.sub', v_owner, true);
        perform conts_order_chat_set(r.doc, v_contact::uuid);
        -- Their log says the quotation did it, not a press of theirs.
        update crm_events e set data = e.data || '{"quote": true}' where e.id = (select max(x.id) from crm_events x where x.contact_id = v_contact::uuid and x.kind = 'order');
        v_n := v_n + 1;
      -- Refused in words: not theirs to link, or the customer is another company's or gone.
      exception when insufficient_privilege or invalid_parameter_value or invalid_text_representation then v_note := left(sqlerrm, 200);
      end;
      perform set_config('request.jwt.claim.sub', v_caller, true);
    end if;
    insert into conts_order_quotes (doc_no, quote_ref, linked, note) values (r.doc, r.ref, v_note is null, v_note) on conflict (doc_no) do nothing;
  end loop;
  return v_n;
end $function$;
revoke all on function public.conts_orders_quotes(uuid, jsonb, text) from public, authenticated;
grant execute on function public.conts_orders_quotes(uuid, jsonb, text) to anon;

select public.audit_register('conts_order_quotes', 'Sales orders made from a quotation', 'Revenue', '{}', 'none', p_reason => 'What the ERP''s sync looked at; the link itself is in conts_order_chats');

notify pgrst, 'reload schema';
