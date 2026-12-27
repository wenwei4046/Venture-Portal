-- IR SKU Master: the name and description of every SKU can be changed, the ERP's too (the user, 2026-12-27, of two ERP SKUs:
-- "全部都能改description"). Words typed here are kept with IR's other choices: they go before the ERP's on the list, in Modular and
-- on quotations, no sync touches them, the ERP is never told, and a blank goes back to the ERP's. One of IR's own items
-- keeps its words where it did (conts_sku_own_save).
--
-- The ERP's description of a SKU still never reaches a customer (it names suppliers): `said` marks the one IR typed, which
-- does. A SKU with a name of IR's own is sold under the ERP's (`erp`), with IR's as the order line's remark.
-- The view and the functions are the ones in force with those additions alone; grants stay as they are.

alter table public.conts_sku_choices add column if not exists name text check (length(btrim(name)) between 1 and 200);
alter table public.conts_sku_choices add column if not exists description text check (length(btrim(description)) between 1 and 500);

create or replace view public.conts_sku_list_v with (security_invoker = true) as
select r.*, (r.is_on and r.group_on and r.category_on and r.model_on and r.active and not r.gone and r.price is not null) as offered
from (
  select s.code, coalesce(c.name, s.name) as name, coalesce(c.description, s.description) as description, s.erp_group, s.sub_category, s.group_sort, s.sub_sort, s.model, s.model_name, s.uom, s.active, s.gone, coalesce(c.photo, s.photo_url, t.photo_url) as photo_url, s.first_seen_at,
    s.erp_price, c.price as own_price, coalesce(c.price, s.erp_price) as price,
    coalesce(c.is_on, false) as is_on,
    k.category, c.category as own_category,
    coalesce(sg.is_on, true) as group_on, coalesce(sc.is_on, true) as category_on, coalesce(sm.is_on, true) as model_on
  from public.conts_skus s
  left join public.conts_sku_choices c on c.code = s.code
  left join public.conts_skus t on s.own and s.erp_sku <> '' and t.code = s.erp_sku and not t.own
  cross join lateral (select coalesce(c.category, nullif(s.sub_category, ''), nullif(s.erp_group, ''), 'Uncategorised') as category) k
  left join public.conts_sku_switches sg on sg.scope = 'group' and sg.key = s.erp_group
  left join public.conts_sku_switches sc on sc.scope = 'category' and sc.key = k.category
  left join public.conts_sku_switches sm on sm.scope = 'model' and sm.key = s.model
) r;

create or replace function public.conts_sku_set(p_codes text[], p_filter jsonb, p_patch jsonb)
returns integer language plpgsql security definer set search_path to 'public'
as $function$
declare v_n integer; v_price numeric; v_category text; v_photo text; v_name text; v_words text;
begin
  perform conts_sku_guard();
  if jsonb_typeof(p_patch) is distinct from 'object' or not (p_patch ? 'on' or p_patch ? 'category' or p_patch ? 'price' or p_patch ? 'photo' or p_patch ? 'name' or p_patch ? 'description') then
    raise exception 'Nothing to change.' using errcode = '22023';
  end if;
  if p_codes is null and (p_filter is null or p_patch ? 'price' or p_patch ? 'photo') then raise exception 'Pick the SKUs first.' using errcode = '22023'; end if;
  if p_patch ? 'name' or p_patch ? 'description' then
    if coalesce(cardinality(p_codes), 0) <> 1 then raise exception 'Change the words of one SKU at a time.' using errcode = '22023'; end if;
    if exists (select 1 from conts_skus where code = p_codes[1] and own) then raise exception '% is an item of the CRM''s own. Press Edit on it.', p_codes[1] using errcode = '22023'; end if;
    v_name := nullif(btrim(p_patch ->> 'name'), ''); v_words := nullif(btrim(p_patch ->> 'description'), '');
    if length(v_name) > 200 then raise exception 'A name is at most 200 characters.' using errcode = '22023'; end if;
    if length(v_words) > 500 then raise exception 'The description is at most 500 characters.' using errcode = '22023'; end if;
  end if;
  v_price := (p_patch ->> 'price')::numeric;
  if v_price is not null and (v_price <= 0 or v_price >= 100000000) then raise exception 'A price is above 0.' using errcode = '22023'; end if;
  v_category := nullif(btrim(p_patch ->> 'category'), '');
  if length(v_category) > 60 then raise exception 'A category name is at most 60 characters.' using errcode = '22023'; end if;
  v_photo := nullif(p_patch ->> 'photo', '');
  if v_photo is not null and v_photo !~ '^/files/ir-quote/config/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}$' then raise exception 'That picture could not be used. Upload it again.' using errcode = '22023'; end if;
  insert into conts_sku_choices as c (code, is_on, category, price, photo, name, description, updated_by, updated_at)
  select s.code, coalesce((p_patch ->> 'on')::boolean, false), v_category, v_price, v_photo, nullif(v_name, s.name), v_words, auth.uid(), now()
  from conts_skus s
  where case when p_codes is null then s.code in (select code from conts_sku_matching(p_filter)) else s.code = any(p_codes) end
  on conflict (code) do update set
    is_on = case when p_patch ? 'on' then excluded.is_on else c.is_on end,
    category = case when p_patch ? 'category' then excluded.category else c.category end,
    price = case when p_patch ? 'price' then excluded.price else c.price end,
    photo = case when p_patch ? 'photo' then excluded.photo else c.photo end,
    name = case when p_patch ? 'name' then excluded.name else c.name end,
    description = case when p_patch ? 'description' then excluded.description else c.description end,
    updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  get diagnostics v_n = row_count;
  update conts_sku_sync set changed_at = clock_timestamp() where id;
  return v_n;
end $function$;

create or replace function public.conts_sku_page(p jsonb, p_offset integer default 0, p_limit integer default 50)
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  if auth.uid() is null or not has_any_action(array['product_list.view', 'product_list.edit']) then
    raise exception 'The Product List is not open to this account.' using errcode = '42501';
  end if;
  return (
    with m as materialized (select * from conts_sku_matching(coalesce(p, '{}'::jsonb))),
    pg as (select * from m order by category, code offset greatest(p_offset, 0) limit least(greatest(p_limit, 1), 200))
    select jsonb_build_object(
      'total', (select count(*) from m),
      'rows', coalesce((select jsonb_agg(to_jsonb(pg) || jsonb_build_object('main_supplier', m.main_supplier, 'own', m.own, 'own_photo', ch.photo,
          'own_name', ch.name, 'own_description', ch.description, 'erp_name', m.name, 'erp_description', m.description,
          'erp_sku', case when m.own then m.erp_sku else '' end, 'erp_sku_ok', m.own and t.code is not null) order by pg.category, pg.code)
        from pg join conts_skus m on m.code = pg.code left join conts_sku_choices ch on ch.code = pg.code
        left join conts_skus t on m.erp_sku <> '' and t.code = m.erp_sku and not t.own and not t.gone and t.active), '[]'::jsonb)));
end $function$;

create or replace function public.conts_sku_matching(p jsonb)
returns setof public.conts_sku_list_v language sql stable security definer set search_path to 'public'
as $function$
  select v.* from conts_sku_list_v v join conts_skus m on m.code = v.code
  where (coalesce(p ->> 'group', '') = '' or v.erp_group = p ->> 'group')
    and (coalesce(p ->> 'category', '') = '' or v.category = p ->> 'category')
    and (coalesce(p ->> 'model', '') = '' or v.model = p ->> 'model')
    and case coalesce(p ->> 'state', '')
      when '' then not v.gone
      when 'on' then v.is_on and not v.gone
      when 'off' then not v.is_on and not v.gone
      when 'offered' then v.offered
      when 'attention' then v.is_on and not v.offered
      when 'new' then not v.gone and v.first_seen_at > now() - interval '14 days' and v.first_seen_at > (select min(first_seen_at) + interval '1 day' from conts_skus)
      when 'gone' then v.gone
      else false end
    and not exists (
      select 1 from regexp_split_to_table(lower(btrim(coalesce(p ->> 'q', ''))), '\s+') w
      where w <> '' and strpos(lower(concat_ws(' ', v.code, v.name, v.description, v.erp_group, v.category, v.model, v.model_name, m.main_supplier, m.name, m.description, case when m.own then m.erp_sku end)), w) = 0)
$function$;

create or replace function public.conts_sku_for_quote()
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  if auth.uid() is null or not has_any_action(array['revenue_app.create:own', 'product_list.edit']) then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('code', v.code, 'name', v.name, 'description', v.description, 'category', v.category,
    'model', coalesce(nullif(v.model_name, ''), v.model), 'uom', v.uom, 'price', v.price, 'photo', v.photo_url, 'own', m.own)
      || case when not m.own and ch.description is not null then jsonb_build_object('said', true) else '{}'::jsonb end
      || case when not m.own and ch.name is not null then jsonb_build_object('erp', jsonb_build_object('code', m.code, 'name', m.name)) else '{}'::jsonb end
      || case when t.code is null then '{}'::jsonb else jsonb_build_object('erp', jsonb_build_object('code', t.code, 'name', t.name)) end order by v.category, v.name, v.code)
    from conts_sku_list_v v join conts_skus m on m.code = v.code
    left join conts_sku_choices ch on ch.code = v.code
    left join conts_skus t on m.own and m.erp_sku <> '' and t.code = m.erp_sku and not t.own and not t.gone and t.active
    where v.offered or (m.own and v.price is null and v.is_on and v.group_on and v.category_on and v.model_on and v.active and not v.gone)), '[]'::jsonb);
end $function$;

revoke all on function public.conts_sku_set(text[], jsonb, jsonb), public.conts_sku_page(jsonb, integer, integer), public.conts_sku_for_quote() from public, anon;
revoke all on function public.conts_sku_matching(jsonb) from public, anon, authenticated;
grant execute on function public.conts_sku_set(text[], jsonb, jsonb), public.conts_sku_page(jsonb, integer, integer), public.conts_sku_for_quote() to authenticated;
