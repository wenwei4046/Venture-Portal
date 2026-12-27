-- IR SKU Master: one of IR's own items without a photo of its own shows the photo of The Conts SKU it is sold as (the user,
-- 2026-12-27, of items with an SO: chip and no picture: "这需要抓到图片"). A photo added here still goes first; nothing is
-- copied, so another SKU on the item, or a new photo in the ERP, is what shows next.
--
-- The view is the one in force with that join and its place in photo_url alone; its columns and grants stay as they are.

create or replace view public.conts_sku_list_v with (security_invoker = true) as
select r.*, (r.is_on and r.group_on and r.category_on and r.model_on and r.active and not r.gone and r.price is not null) as offered
from (
  select s.code, s.name, s.description, s.erp_group, s.sub_category, s.group_sort, s.sub_sort, s.model, s.model_name, s.uom, s.active, s.gone, coalesce(c.photo, s.photo_url, t.photo_url) as photo_url, s.first_seen_at,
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
