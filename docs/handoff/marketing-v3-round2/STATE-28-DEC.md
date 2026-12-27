# Marketing View v2, round 2 — state, 28 Dec 2026, 02:55 KL: ALL THIRTEEN PARTS ARE LIVE, CI GREEN

Landed by one session, alone and inline. The user (00:46): "may skip all the ci"; (about 02:20): "1 yes, 2 , yes , 3 yes" to the three that drop columns or
bring row policies.

| Part | PR | On main | Migration |
|---|---|---|---|
| Sold | #1376 | c37b789d2 | 20261227224500 |
| Claim | #1378 | 8f08af393 | 20261227213000 |
| Library | #1382 | e7bdd0a47 | – |
| Campaign | #1383 | a088941dd | 20261227235000 |
| Tracking, late, who has left | #1384 | 2ba40dd74 | 20261227200100, 20261227200200 |
| Performance for everybody | #1375 | 132bf918d | 20261227203000 |
| Names, no login, companies | #1385 | f518318ba | 20261227234500 |
| Billing | #1387 | 9dbb96791 | 20261227234000 |
| A manager works for a colleague | #1386 | f57ec6b64 | 20261228001000 |
| A page opens while something is saved | #1390 | 23485ead9 | – |
| Nothing fetched that nobody looks at | #1389 | 387ccb774 | – |
| Minutes signed by everybody who was there | #1377 | 7a1cd6adb | 20261227220000 |
| Chat: whoever writes sends their own buddy | #1381 | 488a3ef97 | 20261227210500 |
| Product: read by the 2990 POS | #1380 | 1cb781c16 | 20261227223000 |
| # and the paperclip | #1397 | a9ef1b236 | 20261228014500 |

After it, on production: 14 "TEST Claude" tasks as they were, 2 minutes, 3 homes, 1 avatar; 0 photos in the public bucket, the POS has not asked yet.

CI on main @ 160b36406: all ten jobs green. #1381, #1380 and #1397 had been red for one reason: the list of SQL checks named two that were deleted with the old
My Space (a merge put them back); #1398 mends it and holds the list to the files (`src/lib/sql-checks-list.test.ts`).

## Left, with the user
1. **His full-stack test** (build a template → a task → ongoing → done) in the Claude Code desktop app with localhost beside it. localhost writes to
   PRODUCTION. Nobody has clicked through round 2 on the live site: this PC has no login that works, and none may be tried again.
2. **The POS's half**: `docs/pos-sync/2990s-side/0240_products_from_marketing_view.sql` and the switch, by `docs/pos-sync/contract.md`. Only with his word: it is
   the POS's repository and database, where another session works too. Until then nothing on a tablet changes.

## Small things seen and left
- `mkt_product_save(uuid,integer,jsonb)` on production lacks one comment line the repository's copy has. No difference in what it does.
- The review checkouts `rv-*` under `.claude/worktrees` still hold the reviewers' probe files; every finding they were for is fixed and has a test.
