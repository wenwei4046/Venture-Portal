# The 2990 POS and the Venture Portal: products (2026-12-24, 2026-12-27; real homes, 2027-01-01)

What is said of 2990's products is written in Marketing View › Product, and the POS shows it. What they cost, and which sizes, modules,
legs, fabrics and combos are sold, is the POS's (Modular). The user, 27 December: *"Marketing View 送去 2990 POS 的不只是 story，spec 等产品资料（spec、
story、category）也要送过去，POS 以 Marketing View 这边为准，不要两边各写一份。价钱、combo、哪个尺寸和 compartment 有卖，还是由 POS（Modular）决定，
Marketing View 不要改这些。"*

The portal never writes to the POS: the POS's own database asks it, twice a minute, and tells it its prices.

| | The POS reads | The POS tells |
|---|---|---|
| Address | `GET https://<portal-host>/api/pos/v1/products` | `POST https://<portal-host>/api/pos/v1/product-stories` |
| POS's side | `vp_feed.pull_portal_products()` under pg_cron, every 30 seconds | `vp_feed.push_product_stories()` under pg_cron, once a minute, only when something changed |
| Portal's side | `src/lib/pos-sync/read.ts` → `pos_products_asked` | `src/lib/pos-sync/stories.ts` → `pos_feed_heard` |
| Key | `x-sync-secret`, for both the same: made inside the POS database's Vault (`vp_product_stories_key`) and never shown; the portal keeps its SHA-256 in `pos_feed_state` | |

The POS's SQL is its migrations `0241_products_from_marketing_view.sql` and, after it, `0242_the_pos_says_what_it_has.sql`; the same files stand in `2990s-side/`, where the portal's suite runs both halves
together (`tests/member-sql/validate-marketing-products-to-the-pos.mjs`). `2990s-side/01_product_stories_push.sql` is the first push, of 24 December, as it was applied.

## What the POS reads

| | |
|---|---|
| `?have=<version>` | **"I have put this version in."** Sent only once that answer is in the POS's tables: the portal says *On the tablets* by it, and the first one turns the switch |
| `If-None-Match: "<version>"` | The same, for the door alone. Vercel answers 304 there by itself where the answer has that tag, and **the portal's program never sees the header**: nothing may hang on it (found 2 January 2027, when the switch turned on the POS's side and not on the portal's) |
| `?not=<modelId,modelId>` | the products of it that could not be put in |
| `?homes=1` | "I can show a product by its homes alone." The POS's own switch (`vp_feed.portal_products_state.homes`); the portal has no second one. Without it such products are not told, and those that were are `gone` |
| 200 | `{ version, mediaBase, series, products, gone }` |
| 304 | nothing newer |
| 401 / 503 / 500 | wrong key / no key set, or held off by the portal / a fault: keep everything as it is, ask again later |

- `series`: `[{ series: 1–3, name, description, tone, features }]`, only the ones somebody wrote on in Marketing View.
- `products`: `[{ modelId, modelName, category, series, spec, story, stamp, rev, updatedAt }]`, every product of which a customer may read something, whole.
  - `modelId`: the Houzs ERP's product model id. `category`: its kind.
  - `series`: 0–3 where somebody picked it in Marketing View (0: none), else `null`: keep the one the POS has. Of a published product it is the one it was published in.
    A product with nothing published is there with the series somebody picked for it, `spec: []` and `story: null`; one nobody touched is not there at all.
  - `spec`: `[{ name, text }]`, in its order; `[]` for none. A *Warranty* nobody wrote of the product itself is the one written once for its kind (31 December 2026): changed there, every
    product that goes by it has another `stamp`.
  - `story`: `{ hero, items, sections, homesOn, homes }` in the POS's own shape (its `contentSchema`), or `null`: no story page.
  - `homes`, in the order customers see them, each put in use by somebody at Marketing (*Use*): `{ id, no, photo: { key, kind, small }, area, lay, say, ok: true, facts }`.
    - **The ones Marketing likes best stand first** (*Pin*, the owner, 2 January 2027: shown and sent before the others, never one at random) and say so: `pinned: true`, missing on every other.
      Keep the order as it comes; among homes that fit a layout equally well the pinned one goes first.
    - `facts`: `{ layout, shape, seatSize, fabricCode, colour, leg, homeType, town, deliveredMonth, parts }`. Each may be missing, and so may all of it. `shape` is `L-shape`, `2-seater`,
      `3-seater` or `Corner`; `seatSize` is words (*28*, *Flat*, *24/28*); `deliveredMonth` is `2026-12`; `parts` are the compartments from left to right, each with its hand
      (`["2A(LHF)", "L(RHF)"]`), as Houzs sends them. With facts, `area` is the town and `lay` the layout, for whoever knows no facts.
    - `facts.colour` is the name on the fabric's card in the showroom (*HOME-01 Cream*), found by its name in the series of `fabricCode`, which stays as the order has it (*BROWNIE-01*, the supplier's).
      **Never go by that code alone**: a series can be numbered anew (BROWNIE-06 was Forest, and is Caramel). A colour nobody finds comes as the order has it, without a number (`mkt_home_card`).
    - `photo.small`: the same photo, 640 px at the most, a copy of its own that comes and goes with the large one. Missing for a home that came from the POS.
    - **On a customer's link and the PDF neither the town nor the month**, only condo or landed: they are open to anybody, and nobody is asked any more (the owner, 1 January 2027). The iPad shows both.
  - **A product told by its homes alone** (`?homes=1`): nothing of it is published, or its spec alone, and a home of it is in use. Its story is then
    `{ hero: null, items: [], sections: null, homesOn: true, homes: [...] }`. Nothing else of it comes along: no word of a draft, no photo of its own, no warranty; `series` only where
    somebody picked one. Before the switch it is never told in the place of a story the POS has of that product.
  - `stamp` changes when anything of the product changes: put in only those.
- `gone`: every product a word of which was given once and that is told no more, in every answer from then on: taking one off that is not there is nothing to do.
- **What is in neither list stays as it is**: words being typed, a story whose photos are still being copied.
- **No price, ever**: not a series', not a design's own; nor a combo, a size, a compartment, a leg, a fabric. The portal's suite looks at every key of an answer. What a home's
  `facts` say of those is of the one sofa that stands there: it offers nothing.
- Not the photo its catalogue shows: that one the POS reads from the Houzs ERP as ever, which has it from Marketing View since 2 January 2027 (`../erp-sync/contract.md` §17).
- Nobody's name, no draft, no home nobody put in use; of a delivery neither its order's number nor the photo as the driver took it: a home's is the version made for customers,
  without what a phone hides in a photo. What can be seen on it somebody at Marketing looked at, and may have covered by hand, before its *Use*.
- Photos: `product-stories/<uuid>.<ext>`, as the POS names its own. What came from the POS stays in its bucket; the portal's are at `mediaBase` + `/<uuid>.<ext>`, and the
  POS's `GET /product-stories/media/:file` passes them through, with the `max-age=60` they say: one taken down can be fetched by its address for a minute at the most.
- **The first question has the photos copied.** Until the POS asked for the first time no photo of the portal's is public. So the first answer comes without the products that show
  one: they are in neither list, and stay on the tablets as they are. The POS puts that answer in and confirms it as any other, the switch turns by it, and they come with a later
  answer, within minutes, once their copies are there. A photo that cannot be copied holds its story back for ten minutes at most; it then comes without it.

## What the POS tells

`{ snapshotAt, mediaBase, prices, stories, series, seriesOf }`; once it reads from the portal, `{ snapshotAt, mediaBase, prices }`.

- `prices`: `{ series: { "1": 2990, "2": 3990, "3": 4990 }, products: { "<modelId>": 6990 } }`, whole RM: what a story of each series shows, and the designs with a price of
  their own. **Before and after the switch**; Marketing View shows them and never types one.
- `stories`, `series`, `seriesOf` (modelId → series): what the POS writes itself, until it reads from the portal. A story is what a customer's link shows: no draft, no
  staff name, no consent record, no home without consent. After the switch they are not read, whatever is sent.
- Answers: 200 `{ ok, outcome: applied | stale, … }` · 401 wrong key · 422 unreadable, with the reason · 500 a database fault · 503 no key set. Each delivery is logged in
  `erp_sync_events` (`doc_no = 'product-stories'`; an answer that gives something new or takes something back: `'products-to-pos'`). A refusal is tried again every ten minutes.

Who reads what it told: `report_products_read()` → the report's 2990 Sales screen; `mkt_perf_goods()` → Marketing's Performance › Products; Marketing › Product. Once the POS
reads from the portal, `pos_product_stories` holds what its tablets were given, at the prices it asks.

**There is no brand story.** Neither the POS nor its database has a field for one (checked 2026-12-24).
**A new key:** make one in the POS's Vault, then update the hash in `pos_feed_state`, never through a chat or a file.

## The switch, in order

Each step is safe if the next one comes a week later.

1. **The portal's half is live.** Nothing changes: the POS's feed is read as before, and a product nobody wrote on in Marketing View shows the POS's story.
2. **The POS's half is live, still off.** It now tells its prices, what its series say and which products stand in them, and Marketing View shows that where nobody there
   wrote otherwise. Its editor is open.
3. **It is switched on**: `UPDATE vp_feed.portal_products_state SET enabled = true;` on the POS's database. It tells what is not told yet, asks, and puts the first answer in while
   nobody can save a story; then it says so, and the portal's side turns (`pos_feed_state.reads_since`). The POS's stories become Marketing's, word for word: **nothing on a tablet
   changes by it but what was published in Marketing View.** From that moment the POS's database takes no story, series or suggested name of its own ("Written in
   Marketing View now."), and its pages show where it is written.
   Look a minute or two later: `SELECT version, heard_at, last_status, last_error FROM vp_feed.portal_products_state;` (304, no error) and
   `SELECT model_id, put_at, gone, error FROM vp_feed.portal_products;` (no error).
   Then the portal's side, on its database: `SELECT reads_since FROM public.pos_feed_state WHERE feed = 'product-stories';` (a time). Done on 2 January 2027, at 01:32.

**Before step 3:**

- Finish any draft in the POS's story editor: a draft is never told, and stays behind. (None on 27 December.)
- **Read what was written on a series in Marketing View.** Its words go with the first answer, with no *Publish* of their own. On the portal's database, what differs from the
  POS's (none on 27 December: nobody had written on one):
  `SELECT pos_no, name, description, tone, features, by_name, updated_at FROM public.mkt_product_series WHERE pos_no BETWEEN 1 AND 3 AND updated_by IS NOT NULL AND deleted_at IS NULL ORDER BY pos_no;`
  held against the POS's `SELECT series, name, description, tone, features FROM public.product_series WHERE series > 0 ORDER BY series;`. What is not meant for customers yet is put
  right on the series' page first.

- **See whether a long page was arranged by hand in the POS.** The switch leaves it as it is, and the first change of that story in Marketing View puts it in order by itself
  again: its own texts and photos go, and a part hidden there shows. Arrange it in Marketing View first. (None on 1 January 2027.) On the POS's database:
  `SELECT model_name FROM public.product_stories WHERE archived_at IS NULL AND jsonb_typeof(content -> 'sections') = 'array';`

What waits all the same: a spec that is a draft in Marketing View while the POS tells a story of that product. The story becomes Marketing's, published as it stands; the spec
waits for *Publish* there. A home whose yes was taken back, in the POS or in Marketing View, comes over without it.

## What a customer sees when

| In Marketing View | On the tablets | A link already sent |
|---|---|---|
| Changed, once published | within two minutes | shows the change |
| Published with a spec alone | its specifications; no story page | – |
| Back to draft, or the product is off the ERP's list | gone within two minutes; the series stays. Homes in use stay by themselves | "This link is no longer open" |
| *Use* on a home | there within two minutes, in its place among the others; of a product with no story, its homes alone | there, without town and month |
| *Take down*, or *Show to customers* turned off | gone within two minutes, its photo too; a product that had nothing else goes with its last home | gone as well |
| Published again | back, the same row | the same links open again |
| Put in another series, published | with the next Publish, with the price the POS has for it | the same |
| The product is turned off in Modular | as the POS treats it | still opens |

## The way back

First on the POS's database, the whole block in one go. It has its own stories, series and places again, as they stood before the first answer, and its database takes them
again. **The screens that wrote them are gone from the POS** since 2 January 2027 (Houzs-IT/2990s #981): to write them there too, take that pull request back. The prices typed since the switch stay (`vp_feed.putting` keeps the block's own writing from touching them), and stand in the stories again. A customer's home whose
yes was taken back since is there without it: every home whose photo the portal's last word of its product does not show waits for a new tick.

<!-- back, the POS -->
```sql
SELECT set_config('vp_feed.putting', 'on', false);
UPDATE vp_feed.portal_products_state SET enabled = false, version = NULL, request_id = NULL;
UPDATE public.products_from_marketing SET since = NULL;
UPDATE public.product_stories SET archived_at = now(), archived_by = 'venture-portal', archived_by_name = 'Marketing View' WHERE archived_at IS NULL;
UPDATE public.product_stories s
   SET model_name = b.was ->> 'model_name', category = b.was ->> 'category', series = (b.was ->> 'series')::smallint, content = b.was -> 'content',
       archived_at = (b.was ->> 'archived_at')::timestamptz, archived_by = b.was ->> 'archived_by', archived_by_name = b.was ->> 'archived_by_name', updated_at = now()
  FROM vp_feed.before_marketing b WHERE b.what = 'product_stories' AND b.key = s.id::text;
UPDATE public.product_stories s
   SET content = jsonb_set(s.content, '{homes}', (SELECT jsonb_agg(CASE WHEN h.e -> 'ok' = 'true'::jsonb AND NOT EXISTS (
         SELECT 1 FROM vp_feed.portal_products p, jsonb_path_query(p.product, '$.story.homes[*].photo.key') g WHERE p.model_id = s.model_id AND NOT p.gone AND g = h.e #> '{photo,key}')
       THEN h.e || '{"ok": false}'::jsonb ELSE h.e END ORDER BY h.o) FROM jsonb_array_elements(s.content -> 'homes') WITH ORDINALITY AS h(e, o)))
 WHERE s.content @? '$.homes[*] ? (@.ok == true)';
UPDATE public.product_series s
   SET name = b.was ->> 'name', description = b.was ->> 'description', tone = b.was ->> 'tone', features = b.was ->> 'features', updated_at = now()
  FROM vp_feed.before_marketing b WHERE b.what = 'product_series' AND b.key = s.series::text;
UPDATE public.product_series_models m
   SET series = coalesce((SELECT (b.was ->> 'series')::smallint FROM vp_feed.before_marketing b WHERE b.what = 'product_series_models' AND b.key = m.model_id), 0);
UPDATE public.product_stories s SET content = s.content || jsonb_build_object('price', (SELECT p.price FROM public.product_own_prices p WHERE p.model_id = s.model_id))
 WHERE s.archived_at IS NULL AND s.content ->> 'price' IS DISTINCT FROM (SELECT p.price::text FROM public.product_own_prices p WHERE p.model_id = s.model_id);
DELETE FROM public.product_specs;
SELECT set_config('vp_feed.putting', '', false);
```

To stop reading and keep everything as it stands instead, leave out the five statements between `products_from_marketing` and the one with `product_own_prices`, and the `DELETE`.

Then on the portal's, so that its page follows the POS's feed again. Nothing written there is lost:

<!-- back, the portal -->
```sql
UPDATE public.pos_feed_state SET reads_since = 'infinity', given = NULL, first_read_at = NULL WHERE feed = 'product-stories';
```

From then on the portal answers 503 to whatever the POS asks, and the public copies of its photos go within the hour. To start over: `reads_since = NULL` there, and step 3 again.
