-- IR's SKU Master from The Conts ERP (2026-12-23 — the user: "IR quote setting 的 master list 很乱；因此需要串接2个平台，让IR CRM的
-- quote 功能直接抓取这些SKU … 需要再手动分类；在 product list 里像 Fair view 一样会有 SKU Master … 品项的分类, modular 让我开关"; asked
-- about prices: "价钱也同步，但是可以手动调整").
--
--   conts_skus          the mirror: what the ERP says exists, and its SELLING price. Written only by a sync. Never a cost or a
--                       supplier: the ERP does not send one and there is no column for it.
--   conts_sku_choices   IR's own decisions on a SKU: sold or not (off until somebody turns it on), its category, its price.
--                       A sync never touches them. No row = off, the ERP's category, the ERP's price.
--   conts_sku_switches  a whole ERP category (group: Works, Built-in …), a sub-category (category) or a model switched off (no row = on).
--   conts_sku_sync      one row: the sync running or last finished.
--
-- A SKU is offered on a quote when it is on, its category and model are not off, the ERP still sells it, and it has a price
-- above 0. The ERP is read by the app's server and handed to conts_sku_ingest under the editor's own session: no service
-- role, no push. Who: reading and changing the list is Product List · View / Edit; the quote reads the offered ones by
-- Quote · Create. RLS on, no policy: every read and write goes through the functions below.

create table if not exists public.conts_skus (
  code text primary key check (length(code) between 1 and 120),
  name text not null,
  description text not null default '',
  erp_group text not null default '',
  sub_category text not null default '',
  -- Their places on the ERP's Products page.
  group_sort integer not null default 9999,
  sub_sort integer not null default 9999,
  model text not null default '',
  model_name text not null default '',
  uom text not null default '',
  active boolean not null default true,
  erp_price decimal(15,2) check (erp_price > 0),
  photo_url text,
  run_id uuid not null,
  gone boolean not null default false,
  first_seen_at timestamptz not null default now(),
  synced_at timestamptz not null default now(),
  -- When the ERP last told of a change by itself (conts_sku_push).
  pushed_at timestamptz
);
create index if not exists conts_skus_model_idx on public.conts_skus (model);

create table if not exists public.conts_sku_choices (
  code text primary key references public.conts_skus(code) on delete cascade,
  is_on boolean not null default false,
  category text check (length(btrim(category)) between 1 and 60),
  price decimal(15,2) check (price > 0),
  updated_by uuid,
  updated_at timestamptz not null default now()
);

create table if not exists public.conts_sku_switches (
  scope text not null check (scope in ('group', 'category', 'model')),
  key text not null check (length(key) between 1 and 200),
  is_on boolean not null,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  primary key (scope, key)
);

create table if not exists public.conts_sku_sync (
  id boolean primary key default true check (id),
  run_id uuid,
  started_at timestamptz,
  started_by uuid,
  finished_at timestamptz,
  total integer,
  -- sha256 of the key the ERP calls with, kept by the hourly cron; a change of it takes hold with the next run.
  key_hash text,
  -- Moves with every change to what a quote may show: an open screen asks this, not the list.
  changed_at timestamptz not null default now()
);

alter table public.conts_skus enable row level security;
alter table public.conts_sku_choices enable row level security;
alter table public.conts_sku_switches enable row level security;
alter table public.conts_sku_sync enable row level security;
revoke all on public.conts_skus, public.conts_sku_choices, public.conts_sku_switches, public.conts_sku_sync from anon, authenticated;

-- Every SKU as IR has it: its category, its price and whether a quote may offer it. The one place that rule is written.
create or replace view public.conts_sku_list_v with (security_invoker = true) as
select r.*, (r.is_on and r.group_on and r.category_on and r.model_on and r.active and not r.gone and r.price is not null) as offered
from (
  select s.code, s.name, s.description, s.erp_group, s.sub_category, s.group_sort, s.sub_sort, s.model, s.model_name, s.uom, s.active, s.gone, s.photo_url, s.first_seen_at,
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
revoke all on public.conts_sku_list_v from public, anon, authenticated;

create or replace function public.conts_sku_guard()
returns void language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  if auth.uid() is null or not has_any_action(array['product_list.edit']) then
    raise exception 'Only somebody who may edit the Product List may change the SKU list.' using errcode = '42501';
  end if;
end $function$;
revoke all on function public.conts_sku_guard() from public, anon, authenticated;

-- A sync is an editor's, or the hourly cron's (the service role: app/api/member-queue).
create or replace function public.conts_sku_sync_guard()
returns void language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  if auth.role() is distinct from 'service_role' then perform conts_sku_guard(); end if;
end $function$;
revoke all on function public.conts_sku_sync_guard() from public, anon, authenticated;

-- What the list's filters keep. p: q (words, all of them), group, category, model, state (on | off | offered | attention | new | gone).
create or replace function public.conts_sku_matching(p jsonb)
returns setof public.conts_sku_list_v language sql stable security definer set search_path to 'public'
as $function$
  select v.* from conts_sku_list_v v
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
      where w <> '' and strpos(lower(concat_ws(' ', v.code, v.name, v.description, v.erp_group, v.category, v.model, v.model_name)), w) = 0)
$function$;
revoke all on function public.conts_sku_matching(jsonb) from public, anon, authenticated;

-- ── reads ──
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
      'rows', coalesce((select jsonb_agg(to_jsonb(pg) order by pg.category, pg.code) from pg), '[]'::jsonb)));
end $function$;
revoke all on function public.conts_sku_page(jsonb, integer, integer) from public, anon;
grant execute on function public.conts_sku_page(jsonb, integer, integer) to authenticated;

-- The categories and models with their counts and switches, and the last sync.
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
      'sync', (select jsonb_build_object('startedAt', started_at, 'finishedAt', finished_at, 'total', total,
        'late', coalesce(finished_at, started_at) < now() - interval '3 hours') from conts_sku_sync)));
end $function$;
revoke all on function public.conts_sku_overview() from public, anon;
grant execute on function public.conts_sku_overview() to authenticated;

-- What a quote may pick: offered SKUs alone.
create or replace function public.conts_sku_for_quote()
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  if auth.uid() is null or not has_any_action(array['revenue_app.create:own', 'product_list.edit']) then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('code', code, 'name', name, 'description', description, 'category', category,
    'model', coalesce(nullif(model_name, ''), model), 'uom', uom, 'price', price, 'photo', photo_url) order by category, name, code)
    from conts_sku_list_v where offered), '[]'::jsonb);
end $function$;
revoke all on function public.conts_sku_for_quote() from public, anon;
grant execute on function public.conts_sku_for_quote() to authenticated;

-- ── writes ──
-- One sync: start, the pages, finish. A second one started meanwhile takes over; the first is then refused.
create or replace function public.conts_sku_sync_start()
returns uuid language plpgsql security definer set search_path to 'public'
as $function$
declare v_run uuid := gen_random_uuid();
begin
  perform conts_sku_sync_guard();
  -- The cron leaves a sync somebody started in the last 10 minutes to finish: null, nothing to do.
  if auth.role() = 'service_role' and exists (select 1 from conts_sku_sync where started_at > now() - interval '10 minutes' and (finished_at is null or finished_at < started_at)) then
    return null;
  end if;
  insert into conts_sku_sync (id, run_id, started_at, started_by) values (true, v_run, now(), auth.uid())
  on conflict (id) do update set run_id = excluded.run_id, started_at = excluded.started_at, started_by = excluded.started_by;
  return v_run;
end $function$;
revoke all on function public.conts_sku_sync_start() from public, anon;
grant execute on function public.conts_sku_sync_start() to authenticated, service_role;

-- Writes ERP rows into the mirror. A row the ERP told of by itself since the run started is newer than the run's page: kept.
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
  insert into conts_skus as s (code, name, description, erp_group, sub_category, model, model_name, uom, active, erp_price, photo_url, group_sort, sub_sort, run_id, pushed_at)
  select distinct on (btrim(r ->> 'code')) btrim(r ->> 'code'), coalesce(nullif(btrim(r ->> 'name'), ''), btrim(r ->> 'code')), coalesce(r ->> 'description', ''),
    btrim(coalesce(r ->> 'group', '')), btrim(coalesce(r ->> 'subCategory', '')), btrim(coalesce(r ->> 'model', '')), btrim(coalesce(r ->> 'modelName', '')),
    coalesce(r ->> 'uom', ''), coalesce((r ->> 'active')::boolean, false),
    case when (r ->> 'price')::numeric > 0 then (r ->> 'price')::numeric end, nullif(r ->> 'photo', ''), coalesce((r ->> 'groupSort')::integer, 9999), coalesce((r ->> 'subSort')::integer, 9999), p_run, case when p_pushed then clock_timestamp() end
  from jsonb_array_elements(p_rows) r
  where btrim(coalesce(r ->> 'code', '')) <> ''
  on conflict (code) do update set name = excluded.name, description = excluded.description, erp_group = excluded.erp_group, sub_category = excluded.sub_category, group_sort = excluded.group_sort, sub_sort = excluded.sub_sort,
    model = excluded.model, model_name = excluded.model_name, uom = excluded.uom, active = excluded.active, erp_price = excluded.erp_price,
    photo_url = excluded.photo_url, run_id = excluded.run_id, gone = false, synced_at = now(), pushed_at = coalesce(excluded.pushed_at, s.pushed_at)
  where p_pushed or s.pushed_at is null or s.pushed_at < v_started;
  get diagnostics v_n = row_count;
  return v_n;
end $function$;
revoke all on function public.conts_sku_put(uuid, jsonb, boolean) from public, anon, authenticated;

create or replace function public.conts_sku_ingest(p_run uuid, p_rows jsonb)
returns integer language plpgsql security definer set search_path to 'public'
as $function$
begin
  perform conts_sku_sync_guard();
  if not exists (select 1 from conts_sku_sync where run_id = p_run) then
    raise exception 'Another update has started. Wait for it to finish.' using errcode = 'PT409';
  end if;
  perform conts_sku_put(p_run, p_rows, false);
  return jsonb_array_length(p_rows);
end $function$;
revoke all on function public.conts_sku_ingest(uuid, jsonb) from public, anon;
grant execute on function public.conts_sku_ingest(uuid, jsonb) to authenticated, service_role;

-- What the finished sync did not see is gone from the ERP. A list under half of what was there is refused: the ERP answering
-- short must not empty every quote.
create or replace function public.conts_sku_sync_finish(p_run uuid)
returns jsonb language plpgsql security definer set search_path to 'public'
as $function$
declare v_seen integer; v_live integer; v_gone integer;
begin
  perform conts_sku_sync_guard();
  if not exists (select 1 from conts_sku_sync where run_id = p_run) then
    raise exception 'Another update has started. Wait for it to finish.' using errcode = 'PT409';
  end if;
  select count(*) filter (where run_id = p_run), count(*) filter (where not gone) into v_seen, v_live from conts_skus;
  if v_seen = 0 or v_seen * 2 < v_live then
    raise exception 'The Conts sent only % of % SKUs, so nothing was marked as gone. Update again.', v_seen, v_live using errcode = '22023';
  end if;
  update conts_skus set gone = true where run_id <> p_run and not gone;
  get diagnostics v_gone = row_count;
  update conts_sku_sync set finished_at = now(), total = v_seen, changed_at = clock_timestamp() where run_id = p_run;
  return jsonb_build_object('total', v_seen, 'gone', v_gone);
end $function$;
revoke all on function public.conts_sku_sync_finish(uuid) from public, anon;
grant execute on function public.conts_sku_sync_finish(uuid) to authenticated, service_role;

-- IR's decisions on SKUs: those named (p_codes), or every one the filters keep (p_filter, p_codes null).
-- p_patch: on (boolean), category (text; null = the ERP's), price (number; null = the ERP's; named SKUs only).
create or replace function public.conts_sku_set(p_codes text[], p_filter jsonb, p_patch jsonb)
returns integer language plpgsql security definer set search_path to 'public'
as $function$
declare v_n integer; v_price numeric; v_category text;
begin
  perform conts_sku_guard();
  if jsonb_typeof(p_patch) is distinct from 'object' or not (p_patch ? 'on' or p_patch ? 'category' or p_patch ? 'price') then
    raise exception 'Nothing to change.' using errcode = '22023';
  end if;
  if p_codes is null and (p_filter is null or p_patch ? 'price') then raise exception 'Pick the SKUs first.' using errcode = '22023'; end if;
  v_price := (p_patch ->> 'price')::numeric;
  if v_price is not null and (v_price <= 0 or v_price >= 100000000) then raise exception 'A price is above 0.' using errcode = '22023'; end if;
  v_category := nullif(btrim(p_patch ->> 'category'), '');
  if length(v_category) > 60 then raise exception 'A category name is at most 60 characters.' using errcode = '22023'; end if;
  insert into conts_sku_choices as c (code, is_on, category, price, updated_by, updated_at)
  select s.code, coalesce((p_patch ->> 'on')::boolean, false), v_category, v_price, auth.uid(), now()
  from conts_skus s
  where case when p_codes is null then s.code in (select code from conts_sku_matching(p_filter)) else s.code = any(p_codes) end
  on conflict (code) do update set
    is_on = case when p_patch ? 'on' then excluded.is_on else c.is_on end,
    category = case when p_patch ? 'category' then excluded.category else c.category end,
    price = case when p_patch ? 'price' then excluded.price else c.price end,
    updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  get diagnostics v_n = row_count;
  update conts_sku_sync set changed_at = clock_timestamp();
  return v_n;
end $function$;
revoke all on function public.conts_sku_set(text[], jsonb, jsonb) from public, anon;
grant execute on function public.conts_sku_set(text[], jsonb, jsonb) to authenticated;

create or replace function public.conts_sku_switch(p_scope text, p_key text, p_on boolean)
returns void language plpgsql security definer set search_path to 'public'
as $function$
begin
  perform conts_sku_guard();
  insert into conts_sku_switches (scope, key, is_on, updated_by, updated_at) values (p_scope, p_key, p_on, auth.uid(), now())
  on conflict (scope, key) do update set is_on = excluded.is_on, updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  update conts_sku_sync set changed_at = clock_timestamp();
end $function$;
revoke all on function public.conts_sku_switch(text, text, boolean) from public, anon;
grant execute on function public.conts_sku_switch(text, text, boolean) to authenticated;

-- IR's own prices, confirmed together: [{code, price}], a null price = the ERP's again. All of them or none.
create or replace function public.conts_sku_prices(p_rows jsonb)
returns integer language plpgsql security definer set search_path to 'public'
as $function$
declare r jsonb; v_n integer := 0;
begin
  perform conts_sku_guard();
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 500 then raise exception 'Change 1 to 500 prices at a time.' using errcode = '22023'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    if conts_sku_set(array[r ->> 'code'], null, jsonb_build_object('price', r -> 'price')) <> 1 then
      raise exception '% is not on the SKU list any more. Nothing was saved.', r ->> 'code' using errcode = '22023';
    end if;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $function$;
revoke all on function public.conts_sku_prices(jsonb) from public, anon;
grant execute on function public.conts_sku_prices(jsonb) to authenticated;

-- The key the ERP calls with: the hourly cron keeps its sha256, so there is one key to set and none in the database.
create or replace function public.conts_sku_key(p_hash text)
returns void language sql security definer set search_path to 'public'
as $function$ update conts_sku_sync set key_hash = p_hash where key_hash is distinct from p_hash $function$;
revoke all on function public.conts_sku_key(text) from public, anon, authenticated;
grant execute on function public.conts_sku_key(text) to service_role;

-- SKUs the ERP says changed, as api/conts/skus read them back from it. A code asked for and not answered is gone.
-- Callable without a session: the key is asked for here.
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
  where code = any(p_codes) and not gone and code not in (select btrim(r ->> 'code') from jsonb_array_elements(p_rows) r);
  get diagnostics v_gone = row_count;
  update conts_sku_sync set changed_at = clock_timestamp();
  return v_n + v_gone;
end $function$;
revoke all on function public.conts_sku_push(text, text[], jsonb) from public, authenticated;
grant execute on function public.conts_sku_push(text, text[], jsonb) to anon;

-- When what a quote may show last changed: an open quote or list asks this every few seconds.
create or replace function public.conts_sku_version()
returns timestamptz language sql stable security definer set search_path to 'public'
as $function$ select changed_at from conts_sku_sync where auth.uid() is not null and has_any_action(array['revenue_app.create:own', 'product_list.view', 'product_list.edit']) $function$;
revoke all on function public.conts_sku_version() from public, anon;
grant execute on function public.conts_sku_version() to authenticated;

select public.audit_register('conts_skus', 'The Conts SKUs', 'Revenue', '{}', 'none',
  p_reason => 'A mirror of the ERP, rewritten by every sync.');
select public.audit_register('conts_sku_choices', 'IR SKU Master', 'Revenue', '{}', 'none',
  p_reason => 'Thousands of SKUs are switched in one press; when and by whom is on the row (updated_by, updated_at).');
select public.audit_register('conts_sku_switches', 'IR SKU Master switches', 'Revenue', '{}', 'none',
  p_reason => 'When and by whom is on the row (updated_by, updated_at).');
select public.audit_register('conts_sku_sync', 'The Conts SKU sync', 'Revenue', '{}', 'none',
  p_reason => 'One row: the last sync.');
