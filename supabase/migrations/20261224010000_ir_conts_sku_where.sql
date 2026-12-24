-- IR SKU Master: turning a SKU on, typing a price and a change told by the ERP were all refused by the live database
-- ("UPDATE requires a WHERE clause": the API roles run with safeupdate). The three functions as 20261223110500 wrote them,
-- each now naming the one row of conts_sku_sync. Nothing else changes; grants stay as they are.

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
  update conts_sku_sync set changed_at = clock_timestamp() where id;
  return v_n;
end $function$;

create or replace function public.conts_sku_switch(p_scope text, p_key text, p_on boolean)
returns void language plpgsql security definer set search_path to 'public'
as $function$
begin
  perform conts_sku_guard();
  insert into conts_sku_switches (scope, key, is_on, updated_by, updated_at) values (p_scope, p_key, p_on, auth.uid(), now())
  on conflict (scope, key) do update set is_on = excluded.is_on, updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  update conts_sku_sync set changed_at = clock_timestamp() where id;
end $function$;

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
  update conts_sku_sync set changed_at = clock_timestamp() where id;
  return v_n + v_gone;
end $function$;
