-- IR's Modular: a category has no switch any more (the user, 2026-12-28: "其中一个modular有开，这个catogory 就会开"). A category or a
-- sub-category left switched off would hold its items back with nothing on screen to turn it on again, so those rows go:
-- no row = on (conts_sku_list_v). A model's switch stays; the items' own switches and prices are not touched.
delete from public.conts_sku_switches where scope in ('group', 'category');
-- Open pages read the list again.
update public.conts_sku_sync set changed_at = clock_timestamp() where id;
