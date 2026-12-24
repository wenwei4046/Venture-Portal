-- IR SKU Master also holds IR's own items: those on its price list that The Conts ERP has no SKU for yet (the user, 2026-12-24:
-- "没有的就照excel 价格；转去SO就有红色remarks", "因为过后我不想在quote setting 读excel了"). conts_skus.own marks one.
--
--   They are listed, priced and switched as any SKU; no sync marks one as gone. When the ERP opens a SKU under the same code,
--   the next sync takes the row over (own = false) and IR's price, switch and category stay.
--   One switched on with no price is on the quote's list all the same, shown as having none ("Partiton door 放上quote,提醒我补价格"),
--   and the Product List names it until it is priced. It is not "offered": nothing can be added at RM 0.
--
-- Each function is the one in force with that addition alone; grants stay as they are.

alter table public.conts_skus add column if not exists own boolean not null default false;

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
    photo_url = excluded.photo_url, main_supplier = excluded.main_supplier, run_id = excluded.run_id, gone = false, own = false, synced_at = now(), pushed_at = coalesce(excluded.pushed_at, s.pushed_at)
  where p_pushed or s.pushed_at is null or s.pushed_at < v_started;
  get diagnostics v_n = row_count;
  return v_n;
end $function$;

create or replace function public.conts_sku_sync_finish(p_run uuid)
returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare v_seen integer; v_live integer; v_gone integer;
begin
  perform conts_sku_sync_guard();
  if not exists (select 1 from conts_sku_sync where run_id = p_run) then
    raise exception 'Another update has started. Wait for it to finish.' using errcode = 'PT409';
  end if;
  select count(*) filter (where run_id = p_run), count(*) filter (where not gone) into v_seen, v_live from conts_skus where not own;
  if v_seen = 0 or v_seen * 2 < v_live then
    raise exception 'The Conts sent only % of % SKUs, so nothing was marked as gone. Update again.', v_seen, v_live using errcode = '22023';
  end if;
  update conts_skus set gone = true where run_id <> p_run and not gone and not own;
  get diagnostics v_gone = row_count;
  update conts_sku_sync set finished_at = now(), total = v_seen, changed_at = clock_timestamp() where run_id = p_run;
  return jsonb_build_object('total', v_seen, 'gone', v_gone);
end $function$;

create or replace function public.conts_sku_push(p_key text, p_codes text[], p_rows jsonb)
returns integer language plpgsql security definer set search_path to 'public'
as $function$
declare v_run uuid; v_n integer; v_gone integer;
begin
  select run_id into v_run from conts_sku_sync where key_hash = encode(sha256(convert_to(p_key, 'UTF8')), 'hex');
  if v_run is null then raise exception 'Not allowed.' using errcode = '42501'; end if;
  if coalesce(array_length(p_codes, 1), 0) not between 1 and 100 then raise exception 'Name 1 to 100 codes.' using errcode = '22023'; end if;
  v_n := conts_sku_put(v_run, p_rows, true);
  update conts_skus set gone = true, pushed_at = clock_timestamp()
  where code = any(p_codes) and not gone and not own and code not in (select btrim(r ->> 'code') from jsonb_array_elements(p_rows) r);
  get diagnostics v_gone = row_count;
  update conts_sku_sync set changed_at = clock_timestamp() where id;
  return v_n + v_gone;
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
      'rows', coalesce((select jsonb_agg(to_jsonb(pg) || jsonb_build_object('main_supplier', m.main_supplier, 'own', m.own) order by pg.category, pg.code) from pg join conts_skus m on m.code = pg.code), '[]'::jsonb)));
end $function$;

create or replace function public.conts_sku_overview()
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  if auth.uid() is null or not has_any_action(array['product_list.view', 'product_list.edit']) then
    raise exception 'The Product List is not open to this account.' using errcode = '42501';
  end if;
  return (
    with v as materialized (select * from conts_sku_list_v where not gone)
    select jsonb_build_object(
      'total', (select count(*) from v), 'on', (select count(*) from v where is_on), 'offered', (select count(*) from v where offered),
      'groups', coalesce((select jsonb_agg(x order by s, x ->> 'key') from (
        select min(group_sort) s, jsonb_build_object('key', erp_group, 'on', bool_and(group_on), 'skus', count(*), 'offered', count(*) filter (where offered)) x
        from v where erp_group <> '' group by erp_group) g), '[]'::jsonb),
      'categories', coalesce((select jsonb_agg(x order by s, x ->> 'key') from (
        select coalesce(min(sub_sort) filter (where category = sub_category), 9999) s, jsonb_build_object('key', category, 'on', bool_and(category_on), 'skus', count(*), 'offered', count(*) filter (where offered), 'groups', jsonb_agg(distinct erp_group)) x
        from v group by category) a), '[]'::jsonb),
      'models', coalesce((select jsonb_agg(x order by x ->> 'key') from (
        select jsonb_build_object('key', model, 'name', max(model_name), 'on', bool_and(model_on), 'skus', count(*), 'offered', count(*) filter (where offered),
          'groups', jsonb_agg(distinct erp_group), 'categories', jsonb_agg(distinct category)) x
        from v where model <> '' group by model) b), '[]'::jsonb),
      'unpriced', coalesce((select jsonb_agg(v.name order by v.name) from v join conts_skus m on m.code = v.code where m.own and v.is_on and v.price is null), '[]'::jsonb),
      'sync', (select jsonb_build_object('startedAt', started_at, 'finishedAt', finished_at, 'total', total,
        'late', coalesce(finished_at, started_at) < now() - interval '3 hours') from conts_sku_sync)));
end $function$;

create or replace function public.conts_sku_for_quote()
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  if auth.uid() is null or not has_any_action(array['revenue_app.create:own', 'product_list.edit']) then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('code', v.code, 'name', v.name, 'description', v.description, 'category', v.category,
    'model', coalesce(nullif(v.model_name, ''), v.model), 'uom', v.uom, 'price', v.price, 'photo', v.photo_url, 'own', m.own) order by v.category, v.name, v.code)
    from conts_sku_list_v v join conts_skus m on m.code = v.code
    where v.offered or (m.own and v.price is null and v.is_on and v.group_on and v.category_on and v.model_on and v.active and not v.gone)), '[]'::jsonb);
end $function$;
