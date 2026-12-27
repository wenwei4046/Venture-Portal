# Where round 2 stands — 28 Dec 2026, 01:05 KL (read this before README.md: it wins)

The PC shut down on the evening of 27 Dec, after every agent had hit the weekly limit. One session goes on alone, no agents: each part in turn, in its own
worktree under `.claude/worktrees/mv3-<x>` of `C:\Users\User\Venture-Portal`.

**The user, 28 Dec 00:46: "btw , may skip all the ci"**: a part lands on this PC's own checks (its tests, its SQL suites, a type check of the whole repo:
`node --max-old-space-size=7000 node_modules/typescript/bin/tsc --noEmit …`, about 2 minutes, only errors outside `*.test.*` count), not on GitHub's.

| Part | PR | State |
|---|---|---|
| S Sold, C Claim | #1376, #1378 | live since 27 Dec |
| L Library | #1382 | **LIVE** e7bdd0a47 |
| K Campaign | #1383 | **LIVE** a088941dd, mig 20261227235000 |
| T Tracking | #1384 | **LIVE** 2ba40dd74, migs 20261227200100, 20261227200200 |
| A Performance | #1375 | **LIVE** 132bf918d, mig 20261227203000 |
| N Names, companies | #1385 | **LIVE** f518318ba, mig 20261227234500 |
| BL Billing | #1387 | **LIVE** 9dbb96791, mig 20261227234000 |
| H a manager works for a colleague | #1386 | next: the six findings of `parts/review-help-1386.md`, then main, then land (mig 20261228001000) |
| V speed, still | #1389, #1390 | reviews were cut off half way (probes in the old scratchpad); then land |
| M Minutes | #1377 | the fixes are on the branch (f565bd52b); left: `mkt_minutes_invite` must not ask who has left (`mkt_has_left`, live now), main. **NEEDS THE USER'S YES (1)**: drops five PIC columns of mkt_minutes, empty on production |
| B1 Chat | #1381 | done, reviewed. **NEEDS THE USER'S YES (2)**: drops ten columns of mkt_spaces: one old board, two old pets, three cover numbers, no photo |
| P Product to the POS | #1380 | nine findings fixed, the second look cut off half way. **NEEDS THE USER'S YES (3)**: three policies on file_objects, a PUBLIC bucket product-stories |
| B2 attachments and # in chat | none | not started; after B1 is live |

- DESIGN.md numbers: IR's session took v4.369–v4.374; ours are now K 375, H 376, BL 377, N 378, speed 379 (A 360, T 361, M 363, B1 364, P 365, B2 367 as given).
- One question to production at a time: two CLI calls at once hung a dry run for two minutes.
- `tests/member-sql/marketing-db.mjs` › `marketingDb({ before: MIG })` runs what production gets before a migration, in CHAIN's order (its numbers are not).
- No browser login on production from this PC (the seed password is refused; asked the user for it).
