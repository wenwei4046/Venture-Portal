-- Add customer keeps the customer on the WhatsApp number of the view one adds them in (2026-12-10; the owner, with
-- PETER's recording: "为什么Peter不能create contact, create 之后查不到？显示已经发template?").
--
-- crm_add_contact (mig 20261024180000) kept a customer added by hand on the number the newest WhatsApp customer wrote to,
-- across every brand. With IR (The Conts, 018-358 0219) and DC (Dream Crafter, 018-907 9042) apart, a customer added in
-- IR's view right after a DC lead came in went onto DC's number: DC's customer, out of IR's list, and every later try with
-- the same phone answered that DC customer ("added") instead of adding one in IR.
--
-- crm_add_contact_on takes the number: the WhatsApp number of the view's brand (lib/member/crm-source.ts › BRAND_WHATSAPP).
-- It must be a brand's WhatsApp number (one WhatsApp customers have come in on — a brand's Messenger Page is a number
-- id too) and a brand the caller holds (crm_my_brands). Without one (no view, or a view of
-- both brands) it keeps the old pick, the newest WhatsApp customer's number. Everything else is crm_add_contact's, as
-- production has it (the line follows the number's brand: mig 20261127170000). A new function only; crm_add_contact
-- stays as it is for anything still calling it.

create or replace function public.crm_add_contact_on(p_name text, p_phone text, p_assign uuid, p_account text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare me uuid := crm_me(); d text := regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'); acc text := nullif(trim(coalesce(p_account, '')), ''); who uuid; got uuid;
begin
  if me is null or not crm_can('edit', 'own') then perform crm_deny('add customers'); end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'Give the customer a name.' using errcode = '22023'; end if;
  if d like '0%' then d := '6' || d; end if;                -- 012-345 6789 → 60123456789 (Malaysia)
  if length(d) < 9 or length(d) > 15 then raise exception 'Type the phone with its country code, e.g. 6012 345 6789.' using errcode = '22023'; end if;
  if acc is not null then
    if acc !~ '^\d+$' or crm_brand_of(acc) is null
       or not exists (select 1 from crm_contacts where channel = 'whatsapp' and account_id = acc) then raise exception 'That is not one of the CRM''s WhatsApp numbers.' using errcode = '22023'; end if;
    if not (crm_brand_of(acc) = any (crm_my_brands())) then perform crm_deny('add customers on this brand''s number'); end if;
  else
    select account_id into acc from crm_contacts where channel = 'whatsapp' and account_id ~ '^\d+$' order by created_at desc limit 1;
    if acc is null then raise exception 'No WhatsApp number has received a customer yet, so there is no number to add them on.' using errcode = '22023'; end if;
  end if;
  perform crm_follow_account_line(acc);
  select id into got from crm_contacts where channel = 'whatsapp' and account_id = acc and external_id = d;
  if got is not null then return got; end if;
  who := coalesce(p_assign, me);
  if who is distinct from me and not crm_manages() then perform crm_deny('give a customer to somebody else'); end if;
  insert into crm_contacts (channel, account_id, external_id, name, phone, status, assigned_to, team_id, assigned_at, assigned_by)
  values ('whatsapp', acc, d, left(trim(p_name), 120), '+' || d, 'new', who, crm_team_of(who), now(), me)
  returning id into got;
  return got;
end $$;
revoke all on function public.crm_add_contact_on(text, text, uuid, text) from public, anon;
grant execute on function public.crm_add_contact_on(text, text, uuid, text) to authenticated;
