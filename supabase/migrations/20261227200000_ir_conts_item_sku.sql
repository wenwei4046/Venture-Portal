-- IR's own items name the SKU they are in The Conts ERP (the user, 2026-12-27: "能不能有很多的RN-PAINTING sku, 价格有500/700/1000，
-- 转进erp 时，Painting- Living Sofa出现在remarks"). Many items may name one SKU: each keeps its own code, name and price here, and
-- Convert to Sales Order sends the SKU with the item's name as the line's remark. The ERP is never told.
-- conts_sku_own_save takes `erpSku` (absent = left as it is, blank = none); the list, its search and the quote read it.

alter table public.conts_skus add column if not exists erp_sku text not null default '';

create or replace function public.conts_sku_own_save(p jsonb, p_new boolean)
returns text language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_code text := btrim(coalesce(p ->> 'code', '')); v_name text := btrim(coalesce(p ->> 'name', '')); v_words text := btrim(coalesce(p ->> 'description', ''));
  v_category text := btrim(coalesce(p ->> 'category', '')); v_uom text := btrim(coalesce(p ->> 'uom', '')); v_price numeric;
  v_typed text := btrim(coalesce(p ->> 'erpSku', '')); v_had text := ''; v_sku text := '';
begin
  perform conts_sku_guard();
  if length(v_name) not between 1 and 200 then raise exception 'Give the item a name of at most 200 characters.' using errcode = '22023'; end if;
  if length(v_words) > 500 then raise exception 'The description is at most 500 characters.' using errcode = '22023'; end if;
  if length(v_category) not between 1 and 60 then raise exception 'Give the item a category of at most 60 characters.' using errcode = '22023'; end if;
  if length(v_uom) > 20 then raise exception 'The unit is at most 20 characters.' using errcode = '22023'; end if;
  if not p_new then select erp_sku into v_had from conts_skus where code = v_code and own; end if;
  if not p ? 'erpSku' or v_typed = v_had then v_sku := coalesce(v_had, '');
  elsif v_typed <> '' then
    select code into v_sku from conts_skus where upper(code) = upper(v_typed) and not own and not gone and active order by code = v_typed desc, code limit 1;
    if v_sku is null then raise exception 'The Conts ERP has no active SKU %. Check the code.', v_typed using errcode = '22023'; end if;
  end if;
  if not p_new then
    update conts_skus set name = v_name, description = v_words, uom = v_uom, sub_category = v_category, erp_sku = v_sku,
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
    insert into conts_skus (code, name, description, erp_group, sub_category, group_sort, sub_sort, uom, active, run_id, own, erp_sku)
    values (v_code, v_name, v_words, 'Price list', v_category, 9998, coalesce((select min(s.sub_sort) from conts_skus s where s.own and s.sub_category = v_category), 9999), v_uom, true, gen_random_uuid(), true, v_sku);
    insert into conts_sku_choices (code, is_on, price, updated_by, updated_at) values (v_code, coalesce((p ->> 'on')::boolean, false), v_price, auth.uid(), now());
  end if;
  update conts_sku_sync set changed_at = clock_timestamp() where id;
  return v_code;
end $function$;

-- erp_sku_ok: the SKU can still be sold in the ERP. One that cannot is not sent, and the item is matched by hand as before.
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
      where w <> '' and strpos(lower(concat_ws(' ', v.code, v.name, v.description, v.erp_group, v.category, v.model, v.model_name, m.main_supplier, case when m.own then m.erp_sku end)), w) = 0)
$function$;

-- `erp`: the SKU one of IR's own items is sold as in the ERP, with the ERP's name for it.
create or replace function public.conts_sku_for_quote()
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  if auth.uid() is null or not has_any_action(array['revenue_app.create:own', 'product_list.edit']) then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('code', v.code, 'name', v.name, 'description', v.description, 'category', v.category,
    'model', coalesce(nullif(v.model_name, ''), v.model), 'uom', v.uom, 'price', v.price, 'photo', v.photo_url, 'own', m.own)
      || case when t.code is null then '{}'::jsonb else jsonb_build_object('erp', jsonb_build_object('code', t.code, 'name', t.name)) end order by v.category, v.name, v.code)
    from conts_sku_list_v v join conts_skus m on m.code = v.code
    left join conts_skus t on m.own and m.erp_sku <> '' and t.code = m.erp_sku and not t.own and not t.gone and t.active
    where v.offered or (m.own and v.price is null and v.is_on and v.group_on and v.category_on and v.model_on and v.active and not v.gone)), '[]'::jsonb);
end $function$;

revoke all on function public.conts_sku_own_save(jsonb, boolean), public.conts_sku_page(jsonb, integer, integer), public.conts_sku_for_quote() from public, anon;
revoke all on function public.conts_sku_matching(jsonb) from public, anon, authenticated;
grant execute on function public.conts_sku_own_save(jsonb, boolean), public.conts_sku_page(jsonb, integer, integer), public.conts_sku_for_quote() to authenticated;
