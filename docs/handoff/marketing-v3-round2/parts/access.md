# Access: "Performance for everybody in Marketing" (his 17), his live test's points 5 and 10

- Repo wenwei4046/Venture-Portal · branch `feat/marketing-v3-access` · **PR #1375**, open, NOT merged, mergeable · last commit **c68ca815c** (pushed; worktree clean) · on top of main as of c37b789d2 (#1376).
- Migration **`supabase/migrations/20261227203000_marketing_performance_for_all.sql` — NOT applied to production.** It goes BEFORE the merge.
- CI, last look at c68ca815c (about 18:50 KL by this PC's clock): Cloudflare worker build passed; Next.js build check, Vercel, both unit halves and SQL 1–6 still pending. On 40bc4b1b8 Vercel's build passed. On ee5a60e44 the build check, both unit halves and SQL 2, 3, 4 passed; SQL 1, 5, 6 were not finished when I last looked. **So the full SQL set has not been seen green since the merge of main: look before landing.**

## Done, and what proves it

1. **Four boxes** in People › Permissions › Marketing view: `mkt.perf_overview`, `_ads`, `_products`, `_social`, each View on Marketing · View, ticked for both Marketing templates and any other that had the pages. The readers ask the boxes in the database (`mkt_perf_pages()`).
2. **`/report` stays everybody's in Marketing**, while Overview, Ads AND Products are open to that person (`report_scope()`). I had closed it to the staff; the coordinator corrected that, on the owner's words of 10 Dec ("Marketing — every branch, no Sales team"). The connector's `sales_marketing_report` follows (`hasReport`, `src/lib/mcp/toolkit/revenue/report.ts`).
3. **A reader of its own** for Overview and Ads, `mkt_perf_outlets(p_from)`; rows kept five minutes in the server's memory (`performance-kept.ts`).
4. **Point 5, Meta busy**: a partial answer is kept by nobody; the last whole one stands with its hour (`src/lib/report/meta-kept.ts`); what is missing is named beside each sum and nothing rises or falls against it (`src/lib/marketing/gaps.ts`, `outlets.ts` `notWhole` / `lessOf`). Social Media, Overview, Ads and its table, the connector. The phone uses the same pages.
5. **Point 10, the freeze**: a Server Action awaited inside `useTransition` holds back every link until it answers. *Read again* runs outside it now (`useReadAgain`, `src/components/mkt/perf/useDays.ts`), 20 s at most, then *Could not be read again*.

Proof: `tests/member-sql/validate-marketing-performance-for-all.mjs` 88 checks; `validate-marketing-performance.mjs` 11; `validate-marketing-sold-lines.mjs` 341 (after merging main). Vitest: `components/mkt/perf` 97, `lib/report/meta-kept`, `lib/marketing/{gaps,performance-server,outlets,ads-server,social-server}`, `lib/report/{spend-merge,live-spend}`, `performance/asked.test.ts` (counts the questions to Meta and the database). The five *Read again* tests fail on the code before c68ca815c. The last-whole-answer logic was also tried on Next's real cache on localhost, not only on the tests' model (`src/test/next-cache.ts`).
NOT proven: `mkt_perf_outlets()` has never run on production (it needs the migration). c68ca815c was not looked at in a browser, only in tests.

## Left, in order

1. **The review is unfinished: `handoff/review-access-1375.md`. Every finding in it is UNTOUCHED** — it reached me with the order to pause and not to start. I only saw its first two, both marked certain, and did not check them myself: (1) visit rate and CPL still rise and fall when inquiries are missing (`outlets.ts` `notWhole`, `lessOf`); (2) `meta-kept.ts` `metaDays`: a question about part of a month overwrites that month's last whole answer (the `last` key has no start day). It was read at 40bc4b1b8; of c68ca815c only `useDays.ts`. Finish the review, then fix.
2. Merge origin/main, `npm run ai:pages`, the SQL suites (`access-files/suites.sh`), the perf and report tests. CI green.
3. Apply the migration (integrator only), then check, then merge the PR.

## Before applying the migration

- Compare production's `md5(prosrc)` first; the swaps are written against these (read on production 27 Dec): `report_scope` 8933a297f1e3d7a4d942334dabb134f7 · `report_erp_read` c110f86883c16c6e9f2e2733532c1c7c · `report_products_read` 88b6861c713558fa17587205e5907e23 · `mkt_perf_goods` 0441d120bccc099d7e3a575884610d6f · `tab_box_closed_in` d25faba123335527e2aeabe37c029d30. A body that changed stops the migration by itself (`pg_temp.swap_check`).
- Apply it from an LF copy (this checkout is CRLF), dry run in BEGIN … ROLLBACK first. It is safe to run twice, and the app that runs now keeps working in between.
- After it: `permission_template_tabs` has four `mkt.perf_*` rows for `mkt_manager`, `mkt_staff` and Ultimate; those templates' `version` is up by one; six old rows of `permission_page_tabs` are gone and five new are there. Never reseed those tables: production has `/leads` rows main does not.
- Then one opening of Overview as a manager, one of Ads. One page at a time.

## Not in the code

- `report_read` on production: 1.4 s on average, 5.4 s at most, about 6.5 MB and +137 MB of memory a call (the memory measured in PGlite on made-up rows). `/report` still asks for it at each opening and everybody in Marketing can open it. Nothing done about that.
- The same freeze pattern (`start(async () => …)`) is in about fifteen other Marketing components; the coordinator gives it to the builder who measures the pages. Builder › Workflow does not use it: his freeze there has another cause, not looked for.
- The coordinator tells the user himself that customers' names and numbers stand in `/report`.
- No Marketing · Staff login existed on 27 Dec; two managers had one.
- `kit/heavy.mjs` refuses `tsc`: types are checked by CI's build check, or read Vercel's build log.
- Files are CRLF here; `access-files/f1.mjs` `swap()` replaces text exactly once and keeps the line ends (its ROOT is this PC's path: change it).

## Outside git: `handoff/access-files/`

`pr.md` (the PR's text as it stands) · `mutate-sql.mjs <from> <to>` (31 lines of the migration taken out in turn; run it with nothing else writing the file) · `suites.sh` (the sixteen Marketing SQL suites) · `before.mjs` (the new *Read again* tests against the old code) · `freeze-app.mjs`, `freeze-look.mjs` (the tiny Next app that showed the freeze) · `gapspics.mjs`, `zz/` (pictures of the pages with made-up figures; needs a sample page put under `src/app/zz-sample`, git-excluded) · `bench.mjs`. All of them have this PC's paths in them. No keys.
Nothing else of mine is left: no server, no browser, no stash, no login.
