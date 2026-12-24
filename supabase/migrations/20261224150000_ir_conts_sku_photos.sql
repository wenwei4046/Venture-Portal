-- IR SKU Master: a photo of IR's own for a SKU (the user, 2026-12-24: "我要在crm能加，不影响erp, 只在quotation能让客服看到"). It is kept with
-- IR's other choices, goes before the ERP's photo on the list and on quotations, and no sync touches it. The ERP is never told.
-- The file is in the ir-quote bucket under config/ (its policies: Product List · Edit writes, whoever quotes reads).
--
-- The view and the two functions are the ones in force with that addition alone; grants stay as they are.

alter table public.conts_sku_choices add column if not exists photo text;

create or replace view public.conts_sku_list_v with (security_invoker = true) as
select r.*, (r.is_on and r.group_on and r.category_on and r.model_on and r.active and not r.gone and r.price is not null) as offered
from (
  select s.code, s.name, s.description, s.erp_group, s.sub_category, s.group_sort, s.sub_sort, s.model, s.model_name, s.uom, s.active, s.gone, coalesce(c.photo, s.photo_url) as photo_url, s.first_seen_at,
    s.erp_price, c.price as own_price, coalesce(c.price, s.erp_price) as price,
    coalesce(c.is_on, false) as is_on,
    k.category, c.category as own_category,
    coalesce(sg.is_on, true) as group_on, coalesce(sc.is_on, true) as category_on, coalesce(sm.is_on, true) as model_on
  from public.conts_skus s
  left join public.conts_sku_choices c on c.code = s.code
  cross join lateral (select coalesce(c.category, nullif(s.sub_category, ''), nullif(s.erp_group, ''), 'Uncategorised') as category) k
  left join public.conts_sku_switches sg on sg.scope = 'group' and sg.key = s.erp_group
  left join public.conts_sku_switches sc on sc.scope = 'category' and sc.key = k.category
  left join public.conts_sku_switches sm on sm.scope = 'model' and sm.key = s.model
) r;

create or replace function public.conts_sku_set(p_codes text[], p_filter jsonb, p_patch jsonb)
returns integer language plpgsql security definer set search_path to 'public'
as $function$
declare v_n integer; v_price numeric; v_category text; v_photo text;
begin
  perform conts_sku_guard();
  if jsonb_typeof(p_patch) is distinct from 'object' or not (p_patch ? 'on' or p_patch ? 'category' or p_patch ? 'price' or p_patch ? 'photo') then
    raise exception 'Nothing to change.' using errcode = '22023';
  end if;
  if p_codes is null and (p_filter is null or p_patch ? 'price' or p_patch ? 'photo') then raise exception 'Pick the SKUs first.' using errcode = '22023'; end if;
  v_price := (p_patch ->> 'price')::numeric;
  if v_price is not null and (v_price <= 0 or v_price >= 100000000) then raise exception 'A price is above 0.' using errcode = '22023'; end if;
  v_category := nullif(btrim(p_patch ->> 'category'), '');
  if length(v_category) > 60 then raise exception 'A category name is at most 60 characters.' using errcode = '22023'; end if;
  v_photo := nullif(p_patch ->> 'photo', '');
  if v_photo is not null and v_photo !~ '^/files/ir-quote/config/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}$' then raise exception 'That picture could not be used. Upload it again.' using errcode = '22023'; end if;
  insert into conts_sku_choices as c (code, is_on, category, price, photo, updated_by, updated_at)
  select s.code, coalesce((p_patch ->> 'on')::boolean, false), v_category, v_price, v_photo, auth.uid(), now()
  from conts_skus s
  where case when p_codes is null then s.code in (select code from conts_sku_matching(p_filter)) else s.code = any(p_codes) end
  on conflict (code) do update set
    is_on = case when p_patch ? 'on' then excluded.is_on else c.is_on end,
    category = case when p_patch ? 'category' then excluded.category else c.category end,
    price = case when p_patch ? 'price' then excluded.price else c.price end,
    photo = case when p_patch ? 'photo' then excluded.photo else c.photo end,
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
      'rows', coalesce((select jsonb_agg(to_jsonb(pg) || jsonb_build_object('main_supplier', m.main_supplier, 'own', m.own, 'own_photo', ch.photo) order by pg.category, pg.code) from pg join conts_skus m on m.code = pg.code left join conts_sku_choices ch on ch.code = pg.code), '[]'::jsonb)));
end $function$;
