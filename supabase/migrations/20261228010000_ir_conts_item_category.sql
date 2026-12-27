-- IR's own items are filed under The Conts ERP's categories, never a "Price list" of their own (the user, 2026-12-27:
-- "IR catagory 里面的品项都分到erp 一样", "如果pricelist已经统整到erp 的category, 那pricelist可以删掉"). An item that names its SKU
-- takes that SKU's category; one that names none takes the ERP category typed, and any other is refused. The items there
-- were moved the same day; a group with nothing in it is not listed, so "Price list" is gone.
-- conts_sku_own_save is the one in force with that change alone; its grants stay as they are.

create or replace function public.conts_sku_own_save(p jsonb, p_new boolean)
returns text language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_code text := btrim(coalesce(p ->> 'code', '')); v_name text := btrim(coalesce(p ->> 'name', '')); v_words text := btrim(coalesce(p ->> 'description', ''));
  v_category text := btrim(coalesce(p ->> 'category', '')); v_uom text := btrim(coalesce(p ->> 'uom', '')); v_price numeric;
  v_typed text := btrim(coalesce(p ->> 'erpSku', '')); v_had text := ''; v_sku text := '';
  v_was text; v_group text; v_group_sort integer; v_sub_sort integer;
begin
  perform conts_sku_guard();
  if length(v_name) not between 1 and 200 then raise exception 'Give the item a name of at most 200 characters.' using errcode = '22023'; end if;
  if length(v_words) > 500 then raise exception 'The description is at most 500 characters.' using errcode = '22023'; end if;
  if length(v_uom) > 20 then raise exception 'The unit is at most 20 characters.' using errcode = '22023'; end if;
  if not p_new then select erp_sku, sub_category into v_had, v_was from conts_skus where code = v_code and own; end if;
  if not p ? 'erpSku' or v_typed = v_had then v_sku := coalesce(v_had, '');
  elsif v_typed <> '' then
    select code into v_sku from conts_skus where upper(code) = upper(v_typed) and not own and not gone and active order by code = v_typed desc, code limit 1;
    if v_sku is null then raise exception 'The Conts ERP has no active SKU %. Check the code.', v_typed using errcode = '22023'; end if;
  end if;
  -- Where it is filed: with the SKU it is sold as, else under the ERP's category of that name.
  if v_sku <> '' then select erp_group, sub_category, group_sort, sub_sort into v_group, v_category, v_group_sort, v_sub_sort from conts_skus where code = v_sku and not own; end if;
  if v_group is null then
    if v_category = '' then raise exception 'Give the item a category, or its The Conts SKU.' using errcode = '22023'; end if;
    select erp_group, sub_category, group_sort, sub_sort into v_group, v_category, v_group_sort, v_sub_sort from conts_skus
      where not own and not gone and lower(sub_category) = lower(v_category) order by group_sort, sub_sort, code limit 1;
    -- One left as it was stays, should the ERP have dropped that category since.
    if v_group is null and (p_new or btrim(coalesce(p ->> 'category', '')) is distinct from v_was) then
      raise exception 'The Conts ERP has no category %. Pick one from the list.', btrim(p ->> 'category') using errcode = '22023';
    end if;
    v_category := coalesce(v_category, v_was);
  end if;
  if not p_new then
    update conts_skus set name = v_name, description = v_words, uom = v_uom, sub_category = v_category, erp_sku = v_sku,
      erp_group = coalesce(v_group, erp_group), group_sort = coalesce(v_group_sort, group_sort), sub_sort = coalesce(v_sub_sort, sub_sort)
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
    insert into conts_skus (code, name, description, erp_group, sub_category, group_sort, sub_sort, uom, active, run_id, own, erp_sku)
    values (v_code, v_name, v_words, v_group, v_category, v_group_sort, v_sub_sort, v_uom, true, gen_random_uuid(), true, v_sku);
    insert into conts_sku_choices (code, is_on, price, updated_by, updated_at) values (v_code, coalesce((p ->> 'on')::boolean, false), v_price, auth.uid(), now());
  end if;
  update conts_sku_sync set changed_at = clock_timestamp() where id;
  return v_code;
end $function$;

revoke all on function public.conts_sku_own_save(jsonb, boolean) from public, anon;
grant execute on function public.conts_sku_own_save(jsonb, boolean) to authenticated;
