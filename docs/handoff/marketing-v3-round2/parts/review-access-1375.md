# Review of PR #1375 (feat/marketing-v3-access) - handed over unfinished

Read: 40bc4b1b8 whole for the migration and the server files. c68ca815c ("Read again holds no link back") arrived while I read: only `useDays.ts` was looked at. Nothing in the worktree or on production was changed. Probes: `scratchpad/a/rv-access3` (`probe.test.ts`, `vitest.config.mts`; run with `--reporter=verbose`, `NARROW=1` for finding 2).

## Findings, most serious first

### Certain

1. **`src/lib/marketing/outlets.ts` `notWhole` / `movedOf` - Visit rate and CPL still rise and fall when a showroom's inquiries are missing.** `notWhole` covers `inq` for `unsaid`, and the figures of the spend for `unspent`; `vr` is in neither, `cpl` only in the second. `pathOf` leaves the outlet's unsaid days out of `came`, `inq`, `lead`, `asked`, so the rate is then of the other outlets alone and is held against one of all.
   - Make it happen (run in a probe): IR and PJ, the same money and visits in both periods, PJ's inquiries unsaid in the newer one. Inquiries: no change shown (right). CPL: 18.18 -> 100, "450%", bad. Visit rate: 9.1% -> 50%, "40.9 pts", good.
   - Visit rate: whenever inquiries are unsaid on either side. CPL: when the spend of those days is known (the database's copy, which on production ends 10 Dec 2026) and the inquiries are not.
   - Same on Overview's tiles, on Ads (`moved`), and in the connector's `days_before` (`toolkit/marketing.ts` asks the same `notWhole`).
   - Fix: `vr` and `cpl` are not whole when `unsaid > 0`; `lessOf` must then name the unsaid days for them (today it takes `unspentIn` for every key but `inq`).

2. **`src/lib/report/meta-kept.ts:114` - a question about part of a month overwrites the month's last whole answer.** The `last` key of an old stretch is `[name, account, YYYY-MM]`, without the day it begins; `recent` likewise. `readReport(who, since)` (connector, `toolkit/revenue/report.ts:96`, `before.from`, any day) goes through `liveSpend` -> `metaDays('report-spend-v6')`, the same name Overview and Ads use.
   - Make it happen (run in a probe): read 1-27 Dec whole; read from 13 Dec; next day Meta is busy: 1-12 Dec "did not come". Without the middle read all of 1-27 Dec stands.
   - In life: somebody asks the AI for the branch report of 20-26 Dec, and Meta is busy the next morning.
   - Fix: keep a new last answer only if it begins no later than the one there, or read whole months in `liveSpend`, or put `since` in the key and look at both.

3. **`src/lib/marketing/performance-kept.ts` - rows kept in memory are not let go by the writes that used to redraw the page.** `api/erp/v1/retail-prices/route.ts:62` and `api/pos/v1/product-stories/route.ts:64` call `revalidatePath('/marketing/performance/products')`; the story photos (`soldRows`), the product list (`products <code>`) and the known posts (`posts <from> <to>`) stay up to five minutes. *Read again* clears only the server instance it lands on; the next click may land on another with older rows. Low. Fix: accept and write it down, or call `letGoOfRows` there (one instance only).

### Certain by reading, not run

4. **`src/lib/report/meta-kept.ts` `lastOf` - "nothing lets go of it" is not so.** `unstable_cache` reads with the route's implicit tags as soft tags (`next/dist/server/web/spec-extension/unstable-cache.js`, `file-system-cache.js:296-306`). `revalidatePath('/', 'layout')` (`(portal)/revenue/config-actions.ts:147`, a new sub-department) expires `_N_T_/layout`, so the current and the last answers go together; Meta busy then, and nothing stands in. It is the only such caller found. `revalidatePath('/marketing','layout')` should not match, the route's tag being `/(portal)/marketing/layout` (by reading). `src/test/next-cache.ts` does not model soft tags. Low. Fix: narrower paths in that action, or keep the last answer outside Next's cache.

5. **`src/lib/marketing/gaps.ts` `alike` - two gaps of one account over the same days are counted twice, and different figures count as the same.** For engagement: now without comments, before without likes, both of Facebook -> "made of the same", so a change is shown. Low. Fix: compare per figure, and count days as a set.

6. **Migration, `report_erp_read` `v_lines`** - true when `v_scope.branches` holds anything. Somebody in Marketing with Products off, Overview or Ads on, who also leads a CRM brand or a showroom, gets the lines of every 2990 order by calling the function directly. Nobody stands so today that I saw. Low. Fix: all lines only for `v_all`, `marketing` or Products.

### Likely

7. **`performance-kept.ts` `kept` - a database read that hangs is shared.** Whoever comes in the next five minutes on that instance waits for the same promise; a reload no longer asks anew, only *Read again* after 30 seconds. `lib/supabase/server.ts` sets no timeout. Make it happen: the database stands still (as twice today) while one person opens Overview. Fix: an end of about 20 s on the shared read, then `forget()`.

### Only suspected, not checked

8. `kept('posts ...')` and `kept('products ...')` are shared by the three money boxes alone, while `mkt_board`, `mkt_contents_list` and `mkt_product_list` may answer people with the same boxes differently (Projects off, manager or staff). Their bodies were not read.

## Looked at, nothing wrong found

- **Tab registry: the migration does NOT reach wider than its own rows.** No TRUNCATE, no reseed, no DO UPDATE. The one DELETE names six (page, tab) pairs, all `/marketing/performance*` and `/marketing/analysis`; inserts are DO NOTHING. Production's `/leads` and `lead.*` page rows are not touched. (`permission_tab_cells` on production was not listed, only the migration's inserts into it read.)
- **Ticks**: on production they come out for `mkt_manager`, `mkt_staff` and `ultimate` only (no other template has `mkt.projects` / `mkt.tracking`). `full` keeps no ticks and has the tabs from its cells. A person's own box wins, in SQL and in TS alike; somebody with cells of their own and no boxes is not closed by the title's box (as before this PR). No active `mkt_staff` person has a login today.
- **Swaps**: the old statements of `mkt_perf_goods`, `report_scope`, `report_erp_read` and `report_products_read` are in production's bodies as read today. The index of section 6 exists. No 40001, no CURRENT_DATE. `mkt_perf_pages` is service_role's alone, `mkt_perf_outlets` authenticated's.
- **Who shares kept rows**: view as a person and the connector are not shared; the HR / Finance / Marketing lenses keep the account's own actions, so whoever has CRM or Lead View has a key of their own. Ads' payload carries neither goods nor salespeople.
- `report_sheet_due` gives both showrooms' sheets (CKJ, PJ).
- `Space.test.tsx` (400 ms against `useCarry.ts`'s 350) and `shell.test.ts`: the changes are right.
- `validate-marketing-performance-for-all.mjs`: 88 checks passed. The PR's Vitest files were not run.

## Not looked at yet - start here

1. The rest of c68ca815c (Overview, Ads, Products, SocialMedia, `parts.tsx`, their tests).
2. Point 2: the connector's `tab-reads.generated.ts` and what `run_report` / `read_table` open with a box off; `/report/ad/[adId]`; the product fields of `report_products_read` for cost or margin; a branch manager's narrower reach, tried in PGlite.
3. Point 4: `AdsCard`, `SocialCard` and the phone's drawing of a partial answer; a first day with nothing kept, on each page.
4. Point 5: the old app on the new database, tried rather than reasoned; the old permission editor saving a template in those minutes.
5. Point 6: no measuring and no count of the database's calls per page.
6. A template made later (are the four boxes offered and off by default).
