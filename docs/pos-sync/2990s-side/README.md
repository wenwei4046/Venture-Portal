# The 2990 POS reads its product stories from the Venture Portal

For the POS's own repository and database (2990s-Portal). Nothing in this folder runs on the portal. `01` is live since 24 December 2026;
`02` is new. The contract between the two systems is `docs/pos-sync/contract.md`; the part the POS needs is below, whole.

Paste everything under the line into the POS's Claude session, together with `02_read_stories_from_the_portal.sql`.

---

**Task: the POS stops writing product stories and reads them from the Venture Portal.**

Marketing now writes every product story in the Venture Portal (Marketing › Product). The POS keeps showing them exactly as today: the
sales view, the full story, the PDF, the links customers hold, the AI connector. Only where they are written changes. The portal never
writes to the POS: the POS's own database asks the portal twice a minute and puts the answer into the tables it has.

Do the steps in this order. Each one is safe on its own, and nothing breaks if the next one comes a week later.

### Step 1 · Photos (code, deploy it first)

A story written in the portal names its photos in the POS's own form, `product-stories/<uuid>.<jpg|png|webp|mp4|mov|webm>`, but their files
are in the portal's public storage, not in `SO_ITEM_PHOTOS`. In `apps/api/src/routes/product-stories.ts`, `GET /media/:file`: when the bucket
has no such object, **pass the portal's copy through** instead of answering 404.

- Fetch `https://cdn.houzsventure.com/product-stories/<file>`, handing on the caller's `Range` header, only for a name that matches `KEY_RE`
  (it does already) and from that one address.
- Answer with its status (200 or 206), its `Content-Type`, `Content-Length` and `Content-Range`, and the headers this route sends today
  (`Accept-Ranges`, `Access-Control-Allow-Origin: *`, `Cross-Origin-Resource-Policy: cross-origin`, `nosniff`), but with
  `Cache-Control: public, max-age=300`: a photo the portal takes back must be gone within minutes. Anything else is a 404 as now.
- Do not redirect: the PDF draws the photos on a canvas and needs the CORS header on the answer itself.
- Tests: a file the bucket has is served from it and the portal is not asked; one it has not is passed through, whole and in a range; an
  unknown one is 404.

Every reader of a story's photo (tablets, `/open/:token`, the PDF, the connector's `see_photo` and links) goes through this route, so
this is the only place.

### Step 2 · Read the stories (database)

1. Look at `02_read_stories_from_the_portal.sql` against the live tables `product_stories` and `product_series_models`, add it to the POS's
   migrations and run it. It is additive, safe to run twice, and starts **switched off**.
2. Try it by hand. This changes nothing, here or there, because the question does not say "I have version X":

   ```sql
   SELECT net.http_get(url := 'https://venture-portal-chi.vercel.app/api/pos/v1/stories',
     headers := jsonb_build_object('x-sync-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'vp_product_stories_key')),
     timeout_milliseconds := 20000);
   -- a few seconds later: 200, and the stories
   SELECT status_code, left(content, 1000) FROM net._http_response ORDER BY id DESC LIMIT 1;
   ```

3. Finish or give up any **draft** in the POS's story editor first: a draft is never sent to the portal, and stays behind when the editor closes.
4. Switch it on: `UPDATE vp_feed.portal_stories_state SET enabled = true;`
5. A minute later: `SELECT version, heard_at, last_status, last_error FROM vp_feed.portal_stories_state;` (304 and no error) and
   `SELECT model_id, put_at, gone, error FROM vp_feed.portal_stories;` (one line a story, no error). The portal's product page now says
   *On the tablets* with the time. Change one word there: it is on a tablet within a minute.

What the POS already told stays as it is, row, links and all. If somebody still changes a story in the POS after this step, nothing is lost:
the portal shows it on that product and asks Marketing whether to take it over.

### Step 3 · Stop pushing (database, once step 2 has run for a day)

```sql
UPDATE vp_feed.product_stories_state SET enabled = false;
```

### Step 4 · Close the editor (code)

- In the POS: the story editor, *Edit series* and the lists of item names under Marketing. Where a story was edited, show it, with one line:
  *Written in the Venture Portal › Marketing › Product*.
- In the API: `POST /product-stories`, `PUT /product-stories/:id`, `DELETE /product-stories/:id`, `PUT /lists`, `PUT /series/:series`, `PUT /models/:modelId/series`, and
  the uploads (`POST /media`, `/media/model`, `/media/part`, `/media/done`).
- In the AI connector: `write_story`, `arrange_story_items`, `set_story_photos`, `edit_customer_homes`, `arrange_long_page`, `publish_story`,
  `edit_story_item_names`, `delete_story`, `set_series`, `edit_series`.
- **Keep**: `GET /product-stories`, the links (`/shares`, `/public/:token`, `/open/:token`), `GET /media/:file`, and the connector's `list_products`, `get_series`,
  `get_story`, `see_photo`, `share_story`, `close_story_links`. Sales go on sharing links as today.

### What the POS receives

`GET https://venture-portal-chi.vercel.app/api/pos/v1/stories`, header `x-sync-secret` = the Vault's `vp_product_stories_key` (the same key the push uses).

| | |
|---|---|
| `If-None-Match: "<version>"` | **"I have put this version in."** Send it only after that answer is in the tables: the portal says *On the tablets* by it, and the first one hands the stories over to the portal |
| `?not=<modelId,modelId>` | the products for which another story than the portal's stands in the POS |
| 200 | `{ version, mediaBase, stories: [{ modelId, modelName, category, series, stamp, rev, updatedAt, content }], gone: [modelId] }` |
| 304 | nothing newer |
| 401 / 503 / 500 | wrong key / no key, or held off by the portal / a fault: keep everything as it is and ask again later |

- `stories` is every published story, whole; `content` fits the POS's own `contentSchema`. No drafts, no staff names, no customer's home without their
  consent (`okBy` and `okAt` are always null). `gone`: stories the portal took back. **A product in neither list stays as it is.**
- `series` 0–3: the series the product is in, and for Atelier its own price in `content.price`; `null`: the portal does not say, keep what the POS has.
  They are only what a story shows. No order, quote or price list reads them, and the portal sends no other price.
- `stamp` changes when that story changes: apply only those.

### What a customer sees when

| In the portal | On the tablets | A link already sent |
|---|---|---|
| Changed | within a minute | shows the change |
| Back to draft, or the product is taken off the ERP's list | the story is gone within a minute | "This link is no longer open" |
| Published again | back, the same row | the same links open again |
| The product is only turned off in the POS | as the POS treats it today | still opens |

### Going back

On the POS's side first. This stops reading; the stories stay as they stand:

```sql
UPDATE vp_feed.portal_stories_state SET enabled = false;
UPDATE vp_feed.product_stories_state SET enabled = true;   -- the push, if step 3 was done
```

To have the POS's own stories back as they were before the first answer, instead:

<!-- back -->
```sql
UPDATE vp_feed.portal_stories_state SET enabled = false;
UPDATE vp_feed.product_stories_state SET enabled = true;
UPDATE public.product_stories SET archived_at = now(), archived_by = 'venture-portal', archived_by_name = 'Venture Portal' WHERE archived_at IS NULL;
UPDATE public.product_stories s
   SET model_name = b.story ->> 'model_name', category = b.story ->> 'category', series = (b.story ->> 'series')::smallint, content = b.story -> 'content',
       archived_at = (b.story ->> 'archived_at')::timestamptz, archived_by = b.story ->> 'archived_by', archived_by_name = b.story ->> 'archived_by_name', updated_at = now()
  FROM vp_feed.product_stories_before b WHERE b.story_id = s.id;
UPDATE public.product_series_models m SET series = b.series FROM vp_feed.product_stories_before b WHERE b.story ->> 'model_id' = m.model_id AND b.series IS NOT NULL;
```

Then on the **portal's** database (its owner does this; nothing it wrote is lost), so that its page follows the POS's feed again:

<!-- back, the portal's half -->
```sql
UPDATE public.pos_feed_state SET reads_since = 'infinity', given = NULL WHERE feed = 'product-stories';
```

From then on the portal answers 503 to whatever the POS asks. To start over: `reads_since = NULL` there, `enabled = true` and `version = NULL` here.

### Two things to know

- **A hidden part comes back on a customer's link** (there today, not from this change): `publicStory` drops the hidden sections, and `arrange` then adds each of
  their items again at the end of the page. Keep an item's section with `hide: true` in `publicStory`: it says nothing but which item is hidden.
- The names, descriptions, tone and features of the series are not sent: `product_series` stays the POS's. Tell the portal's side if they should be.
