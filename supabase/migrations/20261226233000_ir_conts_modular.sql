-- Product List > Modular in IR's view (2026-12-26, the user: "每一个erp 的categories + 品项 都做进modular里（像Fair 一样的呈现方式），
-- 可以turn on /off"). A read only: The Conts ERP's items as cards, a page at a time (there are about 18,000), under their
-- ERP category and sub-category in the ERP's order. A card is a model with its SKUs, or a SKU that has no model. The
-- switches pressed there are the ones of 20261223110500 (conts_sku_set, conts_sku_switch); nothing new is stored.
-- p: q, group, category as conts_sku_matching reads them; show '' | 'on' | 'off' | 'new'. A card is on when its model is
-- on and one of its SKUs is. A search that finds one size shows the whole model.
create or replace function public.conts_sku_board(p jsonb, p_offset integer default 0, p_limit integer default 60)
returns jsonb language plpgsql stable security definer set search_path to 'public'
as $function$
declare v_show text := coalesce(p ->> 'show', '');
begin
  if auth.uid() is null or not has_any_action(array['product_list.view', 'product_list.edit']) then
    raise exception 'The Product List is not open to this account.' using errcode = '42501';
  end if;
  return (
    with hit as materialized (
      select distinct erp_group, category, coalesce(nullif(model, ''), code) k, model = '' solo
      from conts_sku_matching((coalesce(p, '{}'::jsonb) - 'show' - 'state' - 'model') || jsonb_build_object('state', case when v_show = 'new' then 'new' else '' end))
    ), v as materialized (
      select *, coalesce(nullif(model, ''), code) k, model = '' solo from conts_sku_list_v where not gone
    ), sub as (
      select erp_group, category, min(group_sort) gs, coalesce(min(sub_sort) filter (where category = sub_category), 9999) ss from v group by 1, 2
    ), card as materialized (
      select v.erp_group, v.category, v.k, v.solo, bool_and(v.model_on) model_on, count(*) filter (where v.is_on) picked, count(*) filter (where v.offered) offered
      from v join hit using (erp_group, category, k, solo) group by 1, 2, 3, 4
    ), kept as materialized (
      select card.*, card.model_on and card.picked > 0 is_on, row_number() over (order by sub.gs, card.erp_group = '', card.erp_group, sub.ss, card.category, card.k, card.solo) n
      from card join sub using (erp_group, category)
      where case v_show when 'on' then card.model_on and card.picked > 0 when 'off' then not (card.model_on and card.picked > 0) else true end
    ), pg as (
      select * from kept where n > greatest(p_offset, 0) and n <= greatest(p_offset, 0) + least(greatest(p_limit, 1), 300)
    ), rows as (
      select pg.n, jsonb_agg(jsonb_build_object('code', v.code, 'name', v.name, 'description', v.description, 'model_name', v.model_name, 'uom', v.uom, 'active', v.active, 'gone', v.gone, 'price', v.price,
        'is_on', v.is_on, 'offered', v.offered, 'group_on', v.group_on, 'category_on', v.category_on, 'model_on', v.model_on) order by v.code) skus
      from pg join v using (erp_group, category, k, solo) group by pg.n
    )
    select jsonb_build_object(
      'total', (select count(*) from kept),
      'sections', coalesce((select jsonb_agg(jsonb_build_object('group', erp_group, 'category', category, 'cards', cards, 'on', ons) order by n)
        from (select erp_group, category, min(n) n, count(*) cards, count(*) filter (where is_on) ons from kept group by 1, 2) s), '[]'::jsonb),
      'cards', coalesce((select jsonb_agg(jsonb_build_object('key', pg.k, 'solo', pg.solo, 'group', pg.erp_group, 'category', pg.category, 'model_on', pg.model_on, 'offered', pg.offered, 'skus', rows.skus) order by pg.n)
        from pg join rows using (n)), '[]'::jsonb)));
end $function$;

revoke all on function public.conts_sku_board(jsonb, integer, integer) from public, anon;
grant execute on function public.conts_sku_board(jsonb, integer, integer) to authenticated;
