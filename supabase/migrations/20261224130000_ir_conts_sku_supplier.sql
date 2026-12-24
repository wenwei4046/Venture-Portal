-- IR SKU Master shows each SKU's main supplier (the user, 2026-12-24: "需要把main supplier 也加上"), by name, as The Conts ERP's
-- Products page has it. For the Product List alone: conts_sku_page adds it to its rows and the search finds it. It is kept
-- out of conts_sku_list_v on purpose, so what a quote reads (conts_sku_for_quote) cannot carry it. Never a cost.
--
-- The three functions are 20261223110500's with that one addition each; grants stay as they are.

alter table public.conts_skus add column if not exists main_supplier text not null default '';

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
      where w <> '' and strpos(lower(concat_ws(' ', v.code, v.name, v.description, v.erp_group, v.category, v.model, v.model_name, m.main_supplier)), w) = 0)
$function$;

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
      'rows', coalesce((select jsonb_agg(to_jsonb(pg) || jsonb_build_object('main_supplier', m.main_supplier) order by pg.category, pg.code) from pg join conts_skus m on m.code = pg.code), '[]'::jsonb)));
end $function$;

create or replace function public.conts_sku_put(p_run uuid, p_rows jsonb, p_pushed boolean)
returns integer language plpgsql security definer set search_path to 'public'
as $function$
declare v_n integer; v_started timestamptz;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 1000 then raise exception 'Those SKUs could not be read.' using errcode = '22023'; end if;
  select started_at into v_started from conts_sku_sync;
  if not p_pushed then
    update conts_skus set run_id = p_run where pushed_at >= v_started and run_id <> p_run and code in (select btrim(r ->> 'code') from jsonb_array_elements(p_rows) r);
  end if;
  insert into conts_skus as s (code, name, description, erp_group, sub_category, model, model_name, uom, active, erp_price, photo_url, group_sort, sub_sort, main_supplier, run_id, pushed_at)
  select distinct on (btrim(r ->> 'code')) btrim(r ->> 'code'), coalesce(nullif(btrim(r ->> 'name'), ''), btrim(r ->> 'code')), coalesce(r ->> 'description', ''),
    btrim(coalesce(r ->> 'group', '')), btrim(coalesce(r ->> 'subCategory', '')), btrim(coalesce(r ->> 'model', '')), btrim(coalesce(r ->> 'modelName', '')),
    coalesce(r ->> 'uom', ''), coalesce((r ->> 'active')::boolean, false),
    case when (r ->> 'price')::numeric > 0 then (r ->> 'price')::numeric end, nullif(r ->> 'photo', ''), coalesce((r ->> 'groupSort')::integer, 9999), coalesce((r ->> 'subSort')::integer, 9999), btrim(coalesce(r ->> 'mainSupplier', '')), p_run, case when p_pushed then clock_timestamp() end
  from jsonb_array_elements(p_rows) r
  where btrim(coalesce(r ->> 'code', '')) <> ''
  on conflict (code) do update set name = excluded.name, description = excluded.description, erp_group = excluded.erp_group, sub_category = excluded.sub_category, group_sort = excluded.group_sort, sub_sort = excluded.sub_sort,
    model = excluded.model, model_name = excluded.model_name, uom = excluded.uom, active = excluded.active, erp_price = excluded.erp_price,
    photo_url = excluded.photo_url, main_supplier = excluded.main_supplier, run_id = excluded.run_id, gone = false, synced_at = now(), pushed_at = coalesce(excluded.pushed_at, s.pushed_at)
  where p_pushed or s.pushed_at is null or s.pushed_at < v_started;
  get diagnostics v_n = row_count;
  return v_n;
end $function$;
