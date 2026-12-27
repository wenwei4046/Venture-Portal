# Report: part P, Product, the portal's half (PR #1380)

## 1. Branch
`feat/marketing-v3-product`, PR #1380, not merged. The review's fixes end at `4f4b47391`; after it one merge of origin/main (`8f08af393`, Claim).
- CI on `4f4b47391`: all green, but *Unit tests (1/2)* failed once, on a drag test in `components/mkt/space/Space.test.tsx`. This PR does not touch that file; the test passed three times here and on CI's second run.
- CI on the merge commit: see the last message.
- Merge: one conflict (`tests/member-sql/package.json`, both sides kept). v4.365 was moved under v4.366 in DESIGN.md's index.

## 2. The nine findings
Faults 1 to 5 were reproduced with the reviewer's probes before the change; the probes are clean after it.

1. **Fixed.** A home whose yes was taken back in the POS stays without it at the switch: noted in `mkt_product_stories.withdrawn`, stored as no in the story and in every kept one, version + 1 so that an open page cannot send it back. `mkt_product_take_over` also goes through products the POS tells no story of any more.
2. **Fixed.** A draft spec stays a draft at the switch (`held`), until Publish. The page: "Its spec / waits for Publish"; the list: "Waits for Publish".
3. **Fixed.** Same memory as 1: an earlier story brings no yes back; only a new tick does.
4. **Fixed.** A product whose series was deleted publishes, in no series. Series put back: it waits for a press.
5. **Fixed.** `?not=` no longer clears `has`; `told` says that a word was given once, and such a product is in `gone` in every answer once it is told no more. The flag is never cleared, unlike the integrator's wording ("only a confirmed gone clears"): `gone` stays idempotent, also for a POS put back from a backup.
6. **Fixed.** No public copy before the POS asks for the first time (`first_read_at`); that question has them made in `after()`; held off, every copy goes. The products with a photo come with a later answer. In the contract.
7. **Fixed.** Published in no series, "is published" is said, and it is sent once. The new and changed page tests (4) were red on the old `story-edit.ts`.
8. **No code, by choice: the contract's step before the switch.** The button needed a column, two functions, the band and DESIGN. Nobody has written on a series yet (read on production today).
9. **Fixed, in 0240.** Trigger `story_price_kept`: a price typed in the POS's story editor until the switch reaches `product_own_prices`. The way back keeps the prices typed since and puts them into the stories.

## 3. The migration `20261227223000_marketing_products_to_the_pos.sql` (applied nowhere)
### Needs the user's yes
- **Row-level policies, three, all on `file_objects`, TO authenticated, all for the bucket `product-stories` alone:**
  - `mkt_product_copies_make`: INSERT, Marketing · Edit, only a file the database asked for (`mkt_product_copy_may(name, true)`)
  - `mkt_product_copies_read`: SELECT, Marketing · View
  - `mkt_product_copies_drop`: DELETE, Marketing · Edit, only a copy that is over or never arrived
- **Bucket:** `product-stories`, a row in `file_buckets`, R2, **PUBLIC** (`https://cdn.houzsventure.com/product-stories`): JPG, PNG, WebP, MP4, MOV, WebM, 2 GB a file.
- **Tables, two** (RLS on, no policy, no grants):
  - `mkt_product_tablets`: `model_key, first_at, sent, has, has_at, other, told`
  - `mkt_product_copies`: `name, model_key, photo, source, home, asked_at, ready_at, off_at`; unique index `mkt_product_copies_one`
- **Columns:**
  - `pos_feed_state`: `reads_since, read_at, given, looked_at, prices, first_read_at`
  - `mkt_product_stories`: `out_series, out_story, out_by, typed_at, pos_series, withdrawn, held`
- **When it is applied it deletes no row.** It does:
  - set `price` to NULL on 2990's rows of `mkt_product_stories` and `mkt_product_series` (production has none today)
  - drop and re-add the check `app_notifications_ref_kind_check`, with all it allowed plus `mkt_product`
  - drop its own three policies if they are there (for a second run)
- **What its functions delete later, in use:** rows of `mkt_product_copies` and, through the app, their public files; rows of `pos_product_stories` for stories taken back once the POS reads from here.

### Functions
- **Live ones changed by swaps, six:** `mkt_product_save`, `mkt_product_rows`, `mkt_product`, `mkt_product_put`, `mkt_product_series_price`, `mkt_product_series_save`. Their md5s on production equalled the file's head today.
- **New, 17:** `mkt_product_copy_may, mkt_product_pos_price, mkt_product_price_words, mkt_product_news, mkt_product_tell, mkt_product_fit, mkt_product_unsay, mkt_product_tablet, mkt_product_plain, mkt_product_copy_plan, mkt_product_seen, mkt_product_copies, mkt_product_take_over, mkt_pos_reads, pos_products_mirror, pos_products_read, pos_feed_heard`. (My message before this file said "15, take 17": 17 is right.) A browser may call two: `mkt_product_copy_may` and `mkt_product_copies`.
- **Before applying:** the six md5s once more; apply from an LF copy.

## 4. Decided here
- *Back to draft* offers no Undo while something waits for Publish: Undo would publish it.
- A story no tablet has had yet waits for its photos (ten minutes at most) even if a yes was taken back meanwhile.
- A yes taken back here also takes it off the POS's own story on Marketing's page, before the switch.
- 0240 run again after the switch does not bring old prices back.
- For the user: nothing beyond the approvals in section 3.

## 5. Tests
After the merge of main:
- SQL: products-to-the-pos 264 (227 before), product-stories 240, bill-import-now 65, conflicts-pt409 18.
- Vitest: 511 passed, 1 skipped (the product page, its models, the POS routes, the connector, the guards).

Before the merge: ESLint on the changed files, clean; `story-actions`, `story-copies`, `member-queue`, storage and permission tests, passed.

Not run: the new words were not looked at in a browser, only in the page's tests. 0240 ran in PGlite with stand-ins for pg_net, pg_cron and the Vault, never on the POS's database.

## 6. Left
- The reviewer's second look at 1, 2, 3 and 5.
- The POS's half. Its 0240 must be the same bytes (LF) as `docs/pos-sync/2990s-side/0240_products_from_marketing_view.sql` on this branch.
- Before the switch: the series step in `docs/pos-sync/contract.md` (step 3).
