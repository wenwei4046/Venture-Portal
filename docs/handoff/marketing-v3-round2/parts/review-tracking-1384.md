# Review of #1384 (Tracking: late by one's own days, 30 days, who has left, "–") — finished 27 Dec 18:47 KL, NOT yet sent to its builder

Nothing loses data or opens access. Seven certain findings, three smaller. 1 to 3 go against the owner's own words. Run in PGlite on the branch's own migrations or in Vitest, except where "read". Probes: `scratchpad/a/rv-tracking3` (`probe1.mjs`, `probe2.mjs`, `check.test.ts`) — on the old PC only; the findings below are enough to write them again.

## Certain
1. **The lateness of anyone who has never finished a stage disappears, also from the team's figure.** `src/lib/marketing/tracking.ts:356-367`: `figOf` drops everybody not in `began`, together with their `timed` count. Ali's first stage passes its day, the manager passes it to Mei: `mkt_tracking` gives Ali `timed 1, good 0`; with Mei on 1 of 1 the team's *On time* reads 100%, not 50%; Ali reads "–" while his side list still shows "Copy, 2 days late". Fix: "nothing yet" only when they also have no `timed` and no `asked` in those days; or drop only their productivity (`plan`, `days`) and keep On time and First-time OK.
2. **A recurring task keeps making tasks for somebody who has left, and nobody is told.** `mkt_run_make`, called by `mkt_top_up_due` (the PR does not touch it; it never asks the roster). A weekly series is Siti's, her last day 14 Dec: the top-up on 1 Feb made R10 to R16, all hers, no notice. Fix: when a run is made or opens for somebody who has left, tell the managers once per series; or leave the run without a person.
3. **A stage or a yes that comes to somebody who has left rings nobody until it is late.** `20261227200200`, the `mkt_notify` swap: the notice is dropped, only `mkt_overdue_sweep` speaks up later (Mei hands in 15 Dec, next stage Siti's with 10 working days: managers first hear on 30 Dec; an approver who left: the same). Fix: in `mkt_notify`, for types `open` and `review`, send it to the managers when the person has left ("… has left. Pass it on").
4. **The shortlist ("the stage before picks") still accepts somebody who has left, and can block the person handing in.** `mkt_stage_submit` (unchanged) checks only `p_pick = ANY (cands)`. (a) `mkt_stage_submit(task, siti)` the day after her last day goes through (a page left open). (b) If she is the only candidate the page offers an empty list (`TaskPage.tsx:235`, `Space.tsx:336`, read) and submitting without a pick answers "Pick who takes Design next.": Mei cannot hand in, nobody is told. Fix: refuse a pick not on the roster; with no candidate left, say so and let a manager choose.
5. **Somebody who left and came back is missing from Marketing.** `mkt_roster()` and `mkt_has_left()` in `20261227200200`, with `reactivateStaff` in `src/app/(portal)/team/people/actions.ts:462`: *Reactivate* sets only `status`, leaves `resignation_date`. On production today only Jonas is active with a past last day. Fix: *Reactivate* clears a last day that is already past.
6. **Bringing a day nearer pushes every later stage further away.** `20261227200100`, the `mkt_stage_move` swaps: the page and the check use the person's own day, but the working days later stages move by are still counted from the plan's day. Design planned 23 Dec, came late, own day 29 Dec; dragged 29 → 28: Print goes 25 → 30 Dec, Post 28 → 31 Dec, their people are told so, and Design's plan day becomes the 28th, so "behind the plan" vanishes. Fix: when the new day is on or before the person's own day, change only that person's day (`day_on` / `held`), leave the plan and later stages alone.
7. **The buddy speaks of a postponement when somebody hands in.** `20261227200100`, the `mkt_buddy` swaps, with `eventOf` in `src/lib/marketing/buddy/rules.ts:177`: while a stage waits for a yes, `day_on` is the approver's day; Mei hands in on her due day 16 Dec → her stage reads due the 17th → `later` ("A beautiful delay."). Fix: give the buddy `held ->> 'own'` for one's own stages, not `day_on`.

## Smaller, also certain
8. **The next stage can be set before the one in hand is due.** `src/lib/marketing/move.ts:20-24` and `v_prev` in `mkt_stage_move` still use the plan's day. Fix: `heldTo(s)` in the first, `coalesce(day_on, due_on)` in the second.
9. **The Home's trophies and Tracking disagree on a stage passed on while it waits for its yes.** `20261227200100`, the `mkt_home_cups` swap credits `owner_staff` with the `sent` day of whoever handed it in. Fix: count only where `held ->> 'who'` is the owner.

## Likely (read)
10. **The connector cannot be asked about somebody who has left.** `personOf(board, …)` in `src/lib/mcp/toolkit/marketing.ts` looks in `board.team` only. Fix: `everyone(board)`.

## Checked, nothing wrong
- Bodies on production: 27 functions read 27 Dec ~18:45, `mkt_tracking` among them, match the md5 each header names.
- Other PRs: by comparing text, no swap touches a statement that #1377, #1378 or #1381 also changes, nor the pushed "help" and "names" branches. Not run in different orders.
- Backfill: 24 stages are not `planned`; only one was ever done (its task is deleted); none came late.
- The old app during the switch: the old Tracking parser has defaults for the keys taken away (`given`, `idle`, `loose`).
- New functions closed to PUBLIC, anon, authenticated; no 40001, no CURRENT_DATE; no new call per row on the board, the shell, the buddy.
- Suites `validate-marketing-late` (317) and `validate-marketing-left` (40) pass; `validate-marketing-tracking` not run by the reviewer.

## Next
Send 1–10 to whoever builds on `feat/marketing-v3-tracking`; then a second look at 1–6; then land (two migrations, 200100 then 200200, BEFORE the merge; re-check the md5s on production that day).
