# Report: access (PR #1375, feat/marketing-v3-access)

## 1. State
Two commits on top of c68ca815c: 56dad12b3 (findings 1-7; CI all green) and the one after it, "Performance: what did not come is never nought..." (findings 11-15, Space.test.tsx). origin/main had not moved (c37b789d2). Not merged; migration not applied. CI of the last commit: see the last message.

## 2. Findings (each fix had a test that was red first)
1. Visit rate and CPL are not whole while inquiries are missing; `lessOf` names the days or outlet. Overview, Ads, the connector's `days_before`. On Ads a whole amount with a partial rate reads "40.0%, without 5 Dec"; the Cost bars no longer measure against figures that are not whole.
2. `spendRanges` asks a month from its 1st and the last three days whole, so no narrower answer exists to take the month's place. Covers the Ads feed on the 1st-2nd of a month too. Days before `from` are left out afterwards.
3. `letGoOfRows(0)` in both receivers and in `lib/report/actions.ts` (it redraws the same page). Limit written in the rules: another server may show rows up to five minutes old.
4. The root-layout revalidate is gone from the new sub-department action; its own `/revenue` call has the same effect in the browser (read in Next's source). A test refuses a new one. Limit written down: `/report`, revalidated by price lists, stories and sheets, may briefly have no last answer; it then has Lead View's copy.
5. `alike` compares figure by figure, days as a set.
6. `report_erp_read`: all lines for `v_all`, `marketing` or Products; an outlet's manager keeps those of their own showroom.
7. The shared read ends after 20 s and is forgotten; the page says it could not be read.
8. Unfounded (second reviewer). Nothing done.
9. Not mine. The sentence for landing is in the PR body under "When applying" and in section 3 below.
10. No code. One sentence in the rules entry and in the PR body.
11. Overview's SocialCard and AdsCard: a dash, the "without ..." line, "Meta gave no posts / no ads", for one brand, for all, and on a first day. Running ads counted without an outlet say "1 ad running, without Kelana Jaya". Same in Social Media's list, and on Ads (cards, count, table), which had the same fault.
12. Outlets table: partial cells amber, the title says what they are without, "All" row too. Same in the outlets table on Ads.
13. Numbers: Meta 15 s in all over the list of the Pages, the posts and what is asked twice (`waitsUntil`; at least 1 s for a kept answer, so 16 s at worst); *Read again* gives up after 40 s. The longest wait behind it is 35 s: 20 s for the database, then 15 s for a showroom's sheet (Ads: 20 + 12). By reading; not measured on production.
14. `leadsTo` replaces `oldAddress`: an old address goes to the page that has it now; where that, or the Overview, is closed, to the first open one of Overview, Ads, Products, Social Media, with its days. Nothing open: `/dashboard`.
   - This page now does that BEFORE `requirePage`, so the guard "every page asks requirePage first" (`src/lib/page-tabs.test.ts`) has one named exception. It pins the three lines that may stand before it; they read no data of the page.
15. `mkt_perf_goods` gives `by` only with Overview open. Products then has no Salespeople box (it already hides an empty one). The connector's named tools do not use this reader; `run_report` gets the function's own answer.
16. Left. Sharing between people with CRM rights would need to know that `report_scope` answers them alike (memberships, brands, outlets): not a small change. The double read while viewing as a person is left too.
- `Space.test.tsx` is the file of `origin/feat/marketing-v3-minutes`; my earlier `wait(400)` is replaced by its own 400 ms; it passes.

## 3. Migration `20261227203000_marketing_performance_for_all.sql`
- Swaps in live functions: `mkt_perf_goods` (gate; now also `by`), `report_scope`, `report_erp_read` (scope, `IF NOT v_every THEN` -> `IF NOT v_lines THEN`, lines, index), `report_products_read` (gate, index). New: `mkt_perf_pages()`, `mkt_perf_outlets(date)`. No new table or column, no row policy. The "before" md5s are unchanged.
- DELETES six rows of `permission_page_tabs`: `/marketing/performance` + `mkt.projects`; `/marketing/performance` + `mkt.tracking`; `/marketing/performance/ads` + `mkt.tracking`; `/marketing/performance/products` + `mkt.tracking`; `/marketing/performance/social` + `mkt.projects`; `/marketing/analysis` + `mkt.tracking`.
- Adds five there (each page on its own `mkt.perf_*`, `/marketing/analysis` on `mkt.perf_products`) and four in `permission_tab_cells` (view, `marketing.view`).
- Ticks: `mkt_manager`, `mkt_staff`, `ultimate` get all four (`mkt.perf_overview`, `_ads`, `_products`, `_social`), view. Nobody else on production. Versions 2->3, 3->4, 11->12. `mkt_staff` newly sees the money pages and the showroom salespeople by name.
- Before: compare the five md5s of the note, LF copy, dry run, then apply before the merge.
- When applying: nobody saves a template in People > Permissions between the migration and the deploy (the old editor's save deletes the four new ticks). After the deploy check that the 12 rows are there and raise the three templates' `version` once more.

## 4. Decided by me
The wording on Ads (1); `lib/report/actions.ts` (3); the same fixes on Ads for 11 and 12; the order of pages in 14 (the menu's) and the named exception in the guard. For the user: finding 10 (the integrator tells him).

## 5. Tests
- SQL, after the last change to the migration: performance-for-all 92 checks, performance 11, sold-lines 341, product-stories 243, tracking 166. The other eleven Marketing suites passed on 56dad12b3, before the `by` swap; CI runs them again.
- Vitest: last run 667 passed, 1 skipped (page-tabs, mcp, perf, performance pages, report, Space). `lib/marketing` and the guards just before it: 1,496 passed, 1 failed (the page-tabs guard of 14, since mended and passing).
- `erp-sync/catalogue.test.ts` fails here only (CRLF), passes in CI.
- ESLint clean; `part.mjs` clean on the changed code (it cannot check `.test.tsx`); `npm run ai:pages` changed nothing but line ends.
- NOT run: no browser, no phone widths; `mkt_perf_outlets()` has never run on production.

## 6. Left
Nothing of mine but 16. Landing: section 3.

## 7. After the merge of main (af8adb8da: Claim #1378, #1373, #1388)
Conflicts in permissions.md, DESIGN.md (version index) and the test line of package.json: both sides kept. In CHAIN my migration now stands after `20261227224500_marketing_sold_tab`, as production will get it. After it: performance-for-all 92, sold-lines 341, claim 84, payment-requests-edited 169; Vitest 685 passed, 1 skipped; `ai:pages` no change.
