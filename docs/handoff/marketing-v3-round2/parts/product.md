# Handoff: round 2, Product (2990's products written in Marketing View, read by its POS)

Two halves, two repos, two PRs. Written 27 Dec 2026, 19:05 KL.

| | Portal's half | POS's half |
|---|---|---|
| Repo | wenwei4046/Venture-Portal | wenwei4046/2990s |
| Branch | `feat/marketing-v3-product` | `feat/products-from-marketing` |
| PR | **#1380, open, not merged** | none yet |
| Last commit | `1f5ad3b07` (main merged in; clean, pushed) | `6bac65b5` = its origin/main (pushed; **nothing of mine in it yet**) |
| Migration | `supabase/migrations/20261227223000_marketing_products_to_the_pos.sql`: **applied nowhere** (edit it in place) | `0240_products_from_marketing_view.sql`, kept in the portal at `docs/pos-sync/2990s-side/`: **run nowhere** |
| DESIGN.md | v4.365 | its own CLAUDE.md is the rule |

Files beside this note, in `handoff/product-files/`: `swap.mjs` (exact-once text swaps that keep CRLF: `node swap.mjs <file> <job.mjs>`, job = `export default [[old, new], ...]`), `run.mjs` (suites three side by side; its `dir` is this PC's path: change it), the reviewer's probes `probe.mjs` (modes home, spec, series, gone), `probe2.mjs` (kept), `kept.test.ts`, and `pr.md` (the PR's text). The probes also have this PC's paths in them.

## 1. State of the review of #1380: ALL EIGHT FINDINGS UNTOUCHED

I read everything, ran the reviewer's probes (all five faults reproduce on `1f5ad3b07`) and settled the design. **No line of code was changed for any of them.** The reviewer looks again at 1, 2, 3 and 5.

What holds already (before the review): suites `validate-marketing-products-to-the-pos` 227 checks, `validate-marketing-product-stories` 240, `validate-marketing-bill-import-now` 65, plus `validate-conflicts-pt409`; Vitest and ESLint of the branch clean. The reviewer found sound: the key, the route, "no price leaves", the load, the notice.

### The findings and the design I chose for each

Function names below are in the migration unless said otherwise. Production's bodies that it swaps are in `20261227110000_marketing_product_stories.sql` (`mkt_product_rows` line 406, `mkt_product_shots` 547, `mkt_product_save` 775).

**1 (untouched). A home whose yes was taken back goes public at the switch.** `mkt_product_rows` stops computing the withdrawal once `mkt_pos_reads()`, but the stored row keeps `ok: true` (`mkt_product_take_over` passes over such a row with CONTINUE).
**3 (untouched). Going back to an earlier story brings back a withdrawn yes** (`mkt_product_save`, the `telling` branch).
One design for both, one memory of withdrawn yeses:
- new column `mkt_product_stories.withdrawn text[] NOT NULL DEFAULT '{}'` (ids, `lib` or `path` of homes whose yes was taken back here or in the POS, or that were removed); add it to that table's `audit_register` p_ignore / p_omit
- helper `mkt_product_unsay(p_homes jsonb, p_no text[])`: `ok: false` on every home whose id, lib or path is in the list. Revoke/grant it with the others and add it to the suite's "no browser may call it" list
- `mkt_product_save`: `telling` branch, `v_r.homes := unsay(v_out -> 'homes', withdrawn)`; first-word branch, `unsay(v_pos.homes, withdrawn)`; in the `homes` patch, before `v_r.homes := v_out -> 'now'`: withdrawn = (withdrawn + identifiers of homes that had a yes and now have none or are gone) minus identifiers of homes that have a yes in the result; initialise it for a new row; add it to the INSERT and UPDATE swaps
- `mkt_product_take_over`: loop over keys = the POS's stories UNION rows whose homes or `kept[].homes` hold a `pos` home. Per key take `pg_advisory_xact_lock(hashtext('mkt_product:2990:' || key))` FIRST, then the row FOR UPDATE (never the other way round: `mkt_product_save` takes them in that order). `pos` homes that `mkt_product_pos` no longer has: into `withdrawn`, stored `ok: false`, in `homes` and in every `kept[].homes`, `rev + 1` (so a page that stood open cannot send the old yes back). Only then `CONTINUE` for keys without a POS story. Homes taken over go through `unsay(p.homes, withdrawn)`

**2 (untouched). The switch publishes a draft** (`published = true` in the take-over's ON CONFLICT). New column `held boolean NOT NULL DEFAULT false`: the spec was a draft when the POS's story became ours, and waits for Publish. The take-over sets it where `s.published IS DISTINCT FROM true` and `spec.rows` has text; `mkt_product_tablet` tells no rows while held; `shown` carries it; `pub: true` clears it and counts as news. In TypeScript (`src/lib/marketing/stories.ts`, `story-edit.ts`): `Shown` gets it, `waits()` is true, `tabletWords` says the spec waits.

**4 (untouched). A product whose series was deleted cannot be published.** In the `pub` swap of `mkt_product_save`: `v_ser uuid` = the row's series only where `deleted_at IS NULL`, used for the comparison with `out`, for `out_series` and for the news. Leave `series_id` alone (a series can be put back within the hour).

**5 (untouched). A product taken back can stay on the tablets for good** (`pos_products_read`, `v_gone`). New column on `mkt_product_tablets`, e.g. `told boolean`: a word of it was given once. `?not=` must no longer clear `has` (it stays what the POS last had). `v_gone` = every `told` row that is not told now. `leaving` on the page = `told AND has IS DISTINCT FROM ''`; `has` becomes `''` when a `gone` is confirmed. My choice, to be said to the integrator: the flag is never cleared, so `gone` stays idempotent and even a POS put back from a backup drops it. (The integrator's wording: "a flag 'ever given' that only a confirmed `gone` clears".)

**6 (untouched). Photos become public before any tablet reads them, and stay public when held off.** Decided by the integrator: nothing copied until the POS has asked for the first time; with `reads_since = 'infinity'` every copy is planned `off`. New column `pos_feed_state.first_read_at`, set by `pos_products_read` when not held off. `mkt_product_copy_plan`: `want` empty until it is set; infinity: `want` empty, every copy `off`. In `pos_products_read` a `bare` product waits while `greatest(s.updated_at, first_read_at) > now() - 10 minutes`. It returns an internal `copy: true` when something wants copying that nobody tried in the last ten minutes; the route `src/app/api/pos/v1/products/route.ts` then runs `syncProductPhotos(sb, null)` (`src/lib/marketing/story-copies.ts`) in `after()` and never sends that flag on. The way-back SQL also sets `first_read_at = NULL`.
Answer to his question (how does the POS handle photos that come a moment later): a product whose photos are still being copied is in neither list of the answer, so it stays as it is on the tablets and comes with the next answer once the copies are there; the POS confirms the first answer without it and the switch turns normally. Say it in the contract.

**7 (untouched). Publishing a product in no series never says "is published".** `src/lib/marketing/story-edit.ts` `saidOf` reads `d.shown?.by === 'here' ? d.shown : null`, so `flush()` stays false for ever: return the answer's `shown` whatever `by` is. Check that *Back to draft* and its Undo still go through (`productPatch`, `src/components/mkt/product/OneProduct.tsx` `publish`). Tests: the fake server in `src/components/mkt/product/ProductPage.test.tsx` must answer `by: 'pos'` where nobody picked a series; `story-edit.test.ts` too. `kept.test.ts` (beside this note) shows it.

**8 (untouched). Words typed on a series go at the switch with no Publish** (`pos_products_read`, `v_series`, `updated_by IS NOT NULL`). At least a step in `docs/pos-sync/contract.md` before the switch: list the series somebody wrote on and hold their words against the POS's (the integrator does that on production). Better, if it stays small: column `out_at` on `mkt_product_series`, a `pub` key in `mkt_product_series_save`, `v_series` asking `out_at IS NOT NULL`, a Publish button in `src/components/mkt/product/SeriesBand.tsx` (then `mkt_product_series_row` must give it; its md5 is in the suite's STAYS list and has to move; DESIGN.md v4.365 gets the button).

**9, found by me, not by the reviewer (untouched), in 0240, the same text in both repos.** A price typed in the POS's story editor between "0240 applied" and the switch would not reach `product_own_prices`. Add trigger `story_price_kept` (AFTER INSERT OR UPDATE OF content, archived_at ON product_stories): while `since IS NULL` and `vp_feed.putting` is not on, upsert/delete `product_own_prices` from `content.price` / archived. The contract's way back must run with `set_config('vp_feed.putting', 'on', ...)` round it, so prices typed since the switch are not lost.

### Next steps, portal, in order
1. Edit the migration in place for 1, 2, 3, 5, then 4, 6, 8, then 9 in `docs/pos-sync/2990s-side/0240_products_from_marketing_view.sql`.
2. The page: `story-edit.ts`, `stories.ts`, `OneProduct.tsx` (7, 2, and 8 if the button is built), the route (6).
3. Checks that fail before, in `tests/member-sql/validate-marketing-products-to-the-pos.mjs` (851 lines). Its helper `later()` must also shift `first_read_at`; section 3 needs a check before the first `ask()` (nothing is copied yet). For 1 and 2: after the way back at the very end, set `reads_since = NULL` and run a second switch over a row with a withdrawn home and a row with a draft spec. Scenarios word for word are in the probes.
4. Run the suites products-to-the-pos, product-stories, bill-import-now, `validate-conflicts-pt409`; Vitest for stories, story-edit, story-actions, ProductPage, pos-sync, api/pos, story-copies, member-queue and the guards; ESLint of the changed files; the probes again.
5. Docs: `docs/pos-sync/contract.md` (first question's photos, the series step, `gone`, way back), the migration's head comment, `.claude/rules/marketing/marketing-view.md` (entry "V2, PRODUCT, ROUND 2"), `portal-wide/permissions.md` (the route now also makes copies).
6. Merge origin/main, push, tell the integrator per finding. Do not merge the PR.

## 2. The POS's half: NOTHING WRITTEN, planned in full

Read its CLAUDE.md first. pnpm 10 + turbo; `pnpm install` once in a new worktree; `pnpm --filter @2990s/pos ...`, `pnpm --filter @2990s/api ...`, `pnpm lint`. **Start it after 0240 is settled in the portal (finding 9), because the file must be byte-identical (LF) in both.**

- **Database**: `packages/db/migrations/0240_products_from_marketing_view.sql` = the portal's copy. Add `products_from_marketing`, `product_specs`, `product_own_prices` to `packages/db/src/schema.ts` (the source of truth there).
- **Shared** `packages/shared/src/pos/story-model.ts`: `SpecLine { name, text }`, `StoryView.spec: SpecLine[]`, `WRITTEN_ELSEWHERE = 'Written in Marketing View now.'` (the database's own sentence); `priceOf` unchanged.
- **API** `apps/api/src/routes/product-stories.ts`: use the shared `priceOf`; GET `/` adds `specs`, `prices`, `fromMarketing`; on the wire `content.price` = once switched `product_own_prices`, else `content.price` (so old bundles and every screen stay as they are); `publicStory` gets `spec`. Once switched, 409 `{ error: 'written_elsewhere', reason }` for PUT /lists, PUT /models/:id/series, PUT /series/:n, POST /, PUT and DELETE /:id and the four media uploads; shares, public, open and reading media stay. Fix: hidden sections, `c.sections?.filter((x) => (x.own ? !x.hide : ids.has(x.id))) ?? null` (an existing test expects `['x']`, it becomes `['a','x']`). New `PUT /models/:modelId/price` for whoever `opensMaintain` (`lib/ai/kit.ts`): Atelier only, at least 4,990, refused before the switch. `GET /media/:file` not in its own bucket: pass through from `https://cdn.houzsventure.com/product-stories/<file>` (range, `redirect: 'manual'`, type by extension, the same CORS headers, `max-age=300`; else 404 no-store).
- **Connector** `apps/api/src/lib/ai/stories.ts`: the ten writing tools refuse with the one sentence once switched (set_series, edit_series, write_story, arrange_story_items, set_story_photos, edit_customer_homes, arrange_long_page, publish_story, edit_story_item_names, delete_story). Reading tools stay and gain the specifications; share_story and close_story_links stay. New `set_story_price`. At most 128 tools (`ai-tools.test.ts`).
- **Screens** (`apps/pos/src`): one small new component `components/story/SpecList.tsx`, used in the sales view (SalesScreen: row "Specifications" after the items, before "In real homes"), the long page + its PDF (`story-pdf.ts`) + customers' links, and a small window on Catalog cards for a product with a spec and no story (phone `components/phone/Window`, tablet a `<dialog>`). Once switched: StoryListTab and SeriesCards read-only with one line saying where it is written now, `/marketing/story/:id` one note (decided when opened, so nobody's unsaved words vanish), no "Edit info" on Catalog cards and SalesScreen, no missing-stories badge in the sidebar. New `components/products/AtelierPrices.tsx`: the one place an Atelier design's own price is typed ("by the prices": tablet a button in SKU Master, `pages/Products.tsx` about line 2154, opening `DrawerShell`; phone a row in the menu of `components/products/phone/SkuMaster.tsx`), only once switched. The client tolerates missing new fields.
- **Practice version** `simulation/product-stories.ts`: specs, prices, fromMarketing, the price route, the refusals.
- **Tests**: the same answer before and after the switch; the refusals; the price; media pass-through; the hidden section; a product as the portal gives it through `contentSchema`; 0240's 2990 / 3990 / 4990 and its sentence against the shared model; the connector; the screens. Its CLAUDE.md sections "POS Product story" and "AI Connector" updated.
- Its rules: a rule lives once in `packages/shared/src/pos/`; phone changes only under 768px, 44px targets, 16px fields; no screen asks `staff.role`; **do not redesign the sofa configurator**; an AI tool never writes a table.

Then push, open the PR (not merged). Nothing is deployed and no SQL is run there by the builder.

## 3. Decisions given to me (binding)
- The user (15): stories are written here from now on; (17:12) spec, story and category go too, the POS follows Marketing View; prices, combos, sizes, compartments stay the POS's and are never touched here. **No price leaves the portal.** We write nothing to the POS: it fetches.
- (13) anybody with Edit publishes; Marketing's managers get a notice.
- Three places for the spec in the POS agreed (sales view, long page with PDF and links, a Catalog window). SKU Master's facts are not listed on tablets, only Marketing's rows.
- The POS's database refuses an edit with one plain sentence, also for the connector's old tools. It keeps one place to type an Atelier design's own price, by the prices.
- At the switch nothing may change on the tablets except what was published here: held by a test on both halves.
- A series of a product with nothing published is sent at once only where somebody here chose one; untouched products are not mentioned.
- The "no price" test looks at keys, not texts.
- `briefs/pace.md`: light hands on production, no command over about two minutes, no whole-repo type check on this PC (GitHub's Next.js build is the type check), a few suites side by side, no third polish.
- Two other sessions work in the POS repo: Bed Frame / sofa prices P1 to P6 (draft PR #951, touches `Products.tsx`) and `perf/pos-loads-fast` (and PR #950). Do not touch their worktrees; merge its main often.

## 4. Order of going live (for the final report)
1. Portal migration `20261227223000`, then the portal's deploy.
2. 0240 on the POS's database, BEFORE the POS PR is merged (its deploy only runs migrations when `SUPABASE_DB_URL` is set, and it goes on when they fail, so in practice they go in by hand).
3. The POS PR merged and deployed: still switched off, nothing changes.
4. The step of finding 8 (series words held against the POS's).
5. `UPDATE vp_feed.portal_products_state SET enabled = true;` on the POS's database. The switch then turns by itself when the POS confirms its first answer.
Way back: the two SQL blocks in `docs/pos-sync/contract.md` (`back, the POS`, then `back, the portal`), run by the suite.

## 5. Learned, not in the code or the brief
- CRLF checkout: edit with Edit/Write or `swap.mjs`, never PowerShell Get/Set-Content. A migration is applied from an LF copy.
- The migration's `pg_temp.swap_check` refuses unless the old statement is in production's body exactly once; the suite has a STAYS list of md5s of functions that must not move.
- PGlite's `now()` is in milliseconds: `later()` in the suite moves time by shifting the stamps, never by sleeping.
- `validate-marketing-bill-import-now` has a stand-in for `pos_feed_state`; a new column read there needs it too.
- As the two systems stood on 27 December (read earlier that day): the POS has ONE story, the 2392's, in Beyond; its other products stand in no series; nobody had written a word of 2990's in Marketing View. The POS's words of its series equal ours but for the look of an apostrophe. Read this again before the switch.
- Vitest's guard tests need `--testTimeout=40000` while the PC is busy.
- Open points to tell the user at the end: a long page arranged by hand in the POS is not carried over (sections start fresh here); a series made here that the POS does not know is Non-series there.

## 6. Left outside git
Only `handoff/product-files/` (above). Nothing of mine is running: no dev server, no browser, no test.
