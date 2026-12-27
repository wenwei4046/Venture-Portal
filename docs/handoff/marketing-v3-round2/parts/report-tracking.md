# T, tracking: report (27 Dec 2026)

## 1. State
Branch `feat/marketing-v3-tracking`, PR #1384. The review's fixes are in `70043344f` (CI all green on it). After that main got claim (#1378): merged into the branch, see the last message for the tip and its CI.

## 2. Per finding
Proof: each SQL fix was undone on a copy of the migration and the suite went red on its own line; the app tests were run on the old sources and went red. Finding 7's undo covered open stages only, not the finished ones.

- **A, the red suite**: chance, not a leak. `validate-payment-request-approval` never runs our migrations. It looked for `5140` in a list that also holds random staff ids; forcing such an id gave CI's exact error. It now checks the list's keys and searches it without the ids.
- **1** fixed: `figOf` drops only the productivity of whoever has finished nothing; *On time* and *First-time OK* keep what is held against them, also in the team's figure.
- **2** fixed: `mkt_run_make` (a run is made) and `mkt_overdue_sweep` (its day comes) tell the managers once a series and person: "Siti has left. Replace them in Weekly reel", on the series.
- **3** fixed: `mkt_notify` for `open` and also `changes` (sent back to somebody who left): "Siti has left. Pass on Design". `mkt_level_tell` for a yes that cannot be given without them (all must say it, or nobody else is asked): "Siti has left. Pick who approves Design".
- **4** fixed: a pick who has left is refused by name. Nobody of the list left: the button says *Pass to a manager*, the work is handed in, the stage stands with nobody, the managers are asked for somebody.
- **5** fixed, on HR's People page: *Reactivate* clears a last day already past; one still to come stays.
- **6** fixed: what came late, brought nearer than its person's own day, changes that day alone; plan and later stages stay; undo works; only that person is told.
- **7** fixed: `mkt_buddy` gives `held.own`. **8** fixed in `move.ts` and `mkt_stage_move`. **9** fixed: the two on-time trophies count only for whoever did it. **10** fixed in tasks, calendar, projects and team.
- **-more 1** was real, fixed: stages passed on before the migration get a mark (`held.since`), so old turns are not merged. **-more 2** not real: the link's pages print the task's day only.
- **-more 3, 4** left as they were before this PR: a late sub-task rings nobody; days run on while a task is paused.
- The diff `b06711e85..97c2b866e`: read, nothing wrong.

## 3. Migrations (neither applied)
No new table, no row policy, no data deleted. The only DROPs are migration 1's own two triggers, re-created at once.

**`20261227200100_marketing_late_by_own_days` swaps 19**: `mkt_stage_move`, `mkt_stage_move_undo`, `mkt_stage_move_tell` (new since the review), `mkt_advance`, `mkt_stage_reassign`, `mkt_subtask_add`, `mkt_subtask_change`, `mkt_overdue_sweep`, `mkt_shell`, `mkt_buddy`, `mkt_home_cups`, `mkt_replace_scan`, `mkt_board_rows`, `mkt_project_rows`, `mkt_campaign_whole`, `mkt_product_project_rows`, `mkt_pic_calendar`, `payment_requests_json`, `mkt_tracking`.
Adds columns `day_on`, `held` on `mkt_stages` and `mkt_subtasks` (filled for existing rows); functions `mkt_own_day`, `mkt_held_next`, `mkt_stages_held`, `mkt_subtasks_held`; two triggers.

**`20261227200200_marketing_who_has_left` swaps 16**: `mkt_roster`, `mkt_days_off`, `mkt_notify`, `mkt_subtask_tell`, `mkt_minutes_tell`, `mkt_talk_say`, `mkt_nudge`, `mkt_subtask_nudge`, `mkt_overdue_sweep`, `mkt_board_rows`, `mkt_project`, `mkt_product_project`, `mkt_tracking`, and new since the review `mkt_stage_submit`, `mkt_run_make`, `mkt_level_tell`.
Adds `mkt_has_left`, `mkt_left_since`, `mkt_gone`, `mkt_with_gone`, `mkt_level_left`, `mkt_left_tell` (all closed to browsers).

**Before applying**
- Compare the md5s in both headers with production again. Tonight all 32 matched; `payment_requests_json` has changed since, for claim's migration is on production: its md5 in the header is now `61d4461f9c4671940af10473422f10f9`. Our swap was run on exactly that body in PGlite: it applies and gives the right day.
- **Apply both BEFORE the minutes PR's `20261227220000`**: it drops `mkt_minutes_tell`, and `200200` then refuses (loudly, nothing half done). Tried in PGlite: ours, then chat, minutes, help, names: all apply. In the reverse order only `200200` is refused, for that reason.
- 200100, then 200200, then the merge.

## 4. Decided here, and what is the user's
- **Finding 6 is narrower than the brief's note**: a stage that came in time and is brought nearer still takes the later ones along, as the rules file has it (24 December, answer 68: "earlier as well as later"). To have it for every stage, change `v_near` in `mkt_stage_move`.
- "Managers" are whoever on Marketing's team holds Marketing · Manage, by a cell of their own or their title's template. Whoever pressed is told too. The older overdue notice still goes by the title *Marketing Manager*.
- **For the user**: work already in somebody's hands on their last day rings the managers only once it is late (recurring runs excepted). One notice that day?

## 5. Tests
- Before the merge: 26 SQL suites, among them late 351, left 55, tracking 195, bill-import and -now 65 each, claim 85, payment requests 77, approval 105; Marketing, connector, People and guard Vitest; ESLint; `part.mjs`.
- After the merge: late, left, tracking, claim (85), payment requests, approval, edited (169); Vitest of claim, My Space, permissions, connector and tokens (384); `part.mjs`. The merge had broken `validate-marketing-claim` (claim moved its setup to `claim-db.mjs`): one line mended.
- Not run: no page was opened in a browser (new to see: the button's words); speed was not measured.

## 6. Left
The second look at 1 to 6, then landing. Rules file, `people.md`, DESIGN.md and the PR text are up to date.
