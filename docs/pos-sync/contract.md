# 2990 POS → Venture Portal: product stories (2026-12-24)

Loo asked for the 2990 POS's product stories beside each product's retail price and sales. Prices and sales come from the
Houzs ERP, where the POS has read and written them since 2026-07-21 (`docs/erp-sync/contract.md` § 15); the stories live only
in the POS's own database, so they have their own feed and their own key.

**There is no brand story.** Neither the POS nor its database has a field for one (checked 2026-12-24); nothing here stands in for it.

| | |
|---|---|
| Sender | the POS's Supabase database, `vp_feed.push_product_stories()` under pg_cron, once a minute, only when a story changed — `2990s-side/01_product_stories_push.sql` |
| Receiver | `POST https://<portal-host>/api/pos/v1/product-stories` (`src/lib/pos-sync/stories.ts`) |
| Key | `x-sync-secret`. Made inside the POS database's Vault and never shown; the portal keeps its SHA-256 in `pos_feed_state` |
| Body | `{ snapshotAt, mediaBase, stories: [{ id, modelId, modelName, category, series, price, updatedAt, content }] }` — every live story, each time |
| `modelId` | the Houzs ERP's product model id, which is how a story finds its product |
| Stored | `pos_product_stories`, replaced whole (`ingest_pos_product_stories`, mig `20261224120000`) |
| Read | `report_products_read()` → the report's 2990 Sales screen; `mkt_perf_goods()` → Marketing's Performance › Products, for each product's photo (2026-12-27); `mkt_product_pos()` → Marketing › Product, where a story nobody wrote on yet is shown as it came, and a product's series, price and homes' yes follow the feed until somebody says otherwise there (2026-12-27 — read, never changed; what is written there goes nowhere) |

**What a customer sees, and no more.** A story travels as the POS's own `publicStory` shows it: no draft, no staff name, no
consent record, no customer's home without consent. The sender leaves them out and the receiver rebuilds each story from
named fields. Photos are not copied: the page shows the POS's public address (`mediaBase` + file).

Answers: 200 `{ ok, outcome: applied | stale, stories, retired }` · 401 wrong key · 422 unreadable, with the reason · 500 a
database fault · 503 no key set. Each delivery is logged in `erp_sync_events` (`doc_no = 'product-stories'`). A refusal is tried
again every ten minutes. **A new key:** make one in the POS's Vault, then update the hash here — never through a chat or a file.
