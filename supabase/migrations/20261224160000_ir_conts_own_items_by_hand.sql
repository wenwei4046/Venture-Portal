-- IR SKU Master › Add item (the user, 2026-12-24: "SKU Master 能不能手动加？", "加按钮并上线"): IR adds an item of its own that The
-- Conts ERP has no SKU for, changes its words and takes it off again. Only conts_skus.own rows: an ERP SKU is refused by both.
-- Its price, switch, category and photo are IR's choices, set as on any SKU (conts_sku_set). The ERP is never told.

-- p: code (blank on a new one = the next IR-0001), name, description, category, uom; on a new one also price (number or null) and on.
create or replace function public.conts_sku_own_save(p jsonb, p_new boolean)
returns text language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_code text := btrim(coalesce(p ->> 'code', '')); v_name text := btrim(coalesce(p ->> 'name', '')); v_words text := btrim(coalesce(p ->> 'description', ''));
  v_category text := btrim(coalesce(p ->> 'category', '')); v_uom text := btrim(coalesce(p ->> 'uom', '')); v_price numeric;
begin
  perform conts_sku_guard();
  if length(v_name) not between 1 and 200 then raise exception 'Give the item a name of at most 200 characters.' using errcode = '22023'; end if;
  if length(v_words) > 500 then raise exception 'The description is at most 500 characters.' using errcode = '22023'; end if;
  if length(v_category) not between 1 and 60 then raise exception 'Give the item a category of at most 60 characters.' using errcode = '22023'; end if;
  if length(v_uom) > 20 then raise exception 'The unit is at most 20 characters.' using errcode = '22023'; end if;
  if not p_new then
    update conts_skus set name = v_name, description = v_words, uom = v_uom, sub_category = v_category,
      sub_sort = coalesce((select min(s.sub_sort) from conts_skus s where s.own and s.sub_category = v_category), 9999)
    where code = v_code and own;
    if not found then raise exception '% is an ERP SKU, or is not on the list any more. Change it in The Conts.', v_code using errcode = '22023'; end if;
    -- The category typed on the list goes before this one, so it is let go of: the one just chosen is the one shown.
    update conts_sku_choices set category = null where code = v_code and category is not null;
  else
    v_code := upper(v_code);
    if v_code = '' then
      perform pg_advisory_xact_lock(hashtext('conts_sku_own_code'));
      select 'IR-' || lpad((coalesce(max(substring(code from '^IR-(\d{1,6})$')::integer), 0) + 1)::text, 4, '0') into v_code from conts_skus where code ~ '^IR-\d{1,6}$';
    end if;
    if v_code !~ '^[A-Z0-9][A-Z0-9 ._()/-]{0,59}$' then raise exception 'A code has letters, numbers and - . _ / ( ) only, at most 60.' using errcode = '22023'; end if;
    if exists (select 1 from conts_skus where upper(code) = v_code) then raise exception '% is already on the list. Use another code.', v_code using errcode = '22023'; end if;
    v_price := (p ->> 'price')::numeric;
    if v_price is not null and (v_price <= 0 or v_price >= 100000000) then raise exception 'A price is above 0.' using errcode = '22023'; end if;
    insert into conts_skus (code, name, description, erp_group, sub_category, group_sort, sub_sort, uom, active, run_id, own)
    values (v_code, v_name, v_words, 'Price list', v_category, 9998, coalesce((select min(s.sub_sort) from conts_skus s where s.own and s.sub_category = v_category), 9999), v_uom, true, gen_random_uuid(), true);
    insert into conts_sku_choices (code, is_on, price, updated_by, updated_at) values (v_code, coalesce((p ->> 'on')::boolean, false), v_price, auth.uid(), now());
  end if;
  update conts_sku_sync set changed_at = clock_timestamp() where id;
  return v_code;
end $function$;
revoke all on function public.conts_sku_own_save(jsonb, boolean) from public, anon;
grant execute on function public.conts_sku_own_save(jsonb, boolean) to authenticated;

create or replace function public.conts_sku_own_remove(p_code text)
returns void language plpgsql security definer set search_path to 'public'
as $function$
begin
  perform conts_sku_guard();
  delete from conts_skus where code = p_code and own;
  if not found then raise exception '% is an ERP SKU, or is not on the list any more. Only items added here can be deleted.', p_code using errcode = '22023'; end if;
  update conts_sku_sync set changed_at = clock_timestamp() where id;
end $function$;
revoke all on function public.conts_sku_own_remove(text) from public, anon;
grant execute on function public.conts_sku_own_remove(text) to authenticated;
