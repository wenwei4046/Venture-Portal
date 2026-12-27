# Tracking, second round — late is one's own; last 30 days; who has left; "–" until something is finished

**Repo** wenwei4046/Venture-Portal · **branch** `feat/marketing-v3-tracking` · **PR** #1384 (open, NOT merged, main merged in, nothing newer on main at 18:56) · **last commit** `97c2b866e`, pushed, worktree clean (`.claude/worktrees/mv3-tracking`).

**Migrations, neither applied to production** — in this order, both BEFORE the app:
1. `supabase/migrations/20261227200100_marketing_late_by_own_days.sql`
2. `supabase/migrations/20261227200200_marketing_who_has_left.sql` (built on 1, and on `20261227060000_marketing_minutes_v3` for `mkt_minutes_tell`)

The old app reads on over the new database; the new app over the old one draws as before (no plan's day, no names of who left).

## CI state (19:02)

- First run (`b06711e85`): all green — build check (the whole type check), Cloudflare, both unit halves, SQL 1, 3, 4, 5, 6 — but **SQL 2/6 red**: `validate-marketing-bill-import-now.mjs`, whose own stand-in `hr_staff_costs` had no `resignation_date`.
- Fixed in `97c2b866e` (one column in `validate-marketing-bill-import.mjs`; that suite and its `-now` pass locally, 65 each). The same commit renames one local variable in `work-list.ts`. **The run of `97c2b866e` was still pending.** run-share stops at its first failure, so what stands after that suite in share 2/6 has not been seen by CI yet on this branch.

## Done, and what proves it

- **The rule, on both floors, one table of cases** `tests/member-sql/own-days.json` (39 stages, 8 sub-tasks): TS `heldNext` / `ownDay` / `heldTo` in `src/lib/marketing/stand.ts` (`stand.test.ts`), SQL `mkt_held_next` / `mkt_own_day`, triggers `mkt_stages_held` / `mkt_subtasks_held`, columns `day_on`, `held` on `mkt_stages` and `mkt_subtasks`. `validate-marketing-late.mjs` 317 checks: the rule asked, then every line lived through by the real functions on a clock that is set (`clockOf` in `marketing-db.mjs`).
- **Tracking** read from what the stage keeps: `validate-marketing-tracking.mjs` rewritten, 195 checks; opens on the last 30 days (`trackDays`).
- **The plan's day beside one's own** (`PlanDay`, `frame/State.tsx`): My Space's card, the task page's stage, under the day in the Work List, *2 days behind* on the task page's head. Looked at at 1440 and 390 on the sample.
- **Who has left**: `mkt_roster()` asks `hr_staff_costs.resignation_date` too (the last day itself still in). `validate-marketing-left.mjs`, 40 checks. App: `gone` on the board and both pages, `everybody()` for names, `stillWith()` / `heldBy()` → "Hafiz (left)", `goneMates()` for faces, Tracking's rows and reasons, the connector.
- **"–"**: `mkt_tracking` answers `began`; `figOf().none` in `tracking.ts`; the team's average leaves them out.
- Marketing's vitest (118 files), the other pages it touches (20 files), the guards and all of `src/lib/mcp` (40 files), eslint on every changed file: green locally. `ai:pages` changes nothing.
- Rules file: new entry *V2 — LATE IS ONE'S OWN; WHO HAS LEFT …* above the Tracking entry, what it replaces marked. DESIGN.md in place, version row **v4.361**.

## Left, in order

1. Read the checks of `97c2b866e` (`gh pr checks 1384`). A red SQL share: most likely another suite with its own `hr_staff_costs` and no `resignation_date` — add the column to its stand-in.
2. A fresh reviewer reads the PR (none has yet).
3. Merge main again if it moved: conflicts so far only in the `CHAIN` of `tests/member-sql/marketing-db.mjs` (keep all, by number) and DESIGN.md's version index (keep all).
4. Before applying: compare the md5s in the two headers with production once more, for a sibling's migration may have been applied meanwhile. If migration 1 is changed, the three md5s of migration 2 that come after it (`mkt_overdue_sweep`, `mkt_board_rows`, `mkt_tracking`) must be filled in again; `validate-marketing-left.mjs` fails until they are.
5. The integrator applies 1, then 2, then merges. After it, look once: Tracking opens on 30 days, Jonas is in no list of people.

## The 28 functions, and who else may touch them

Compared with production at 18:05 on 27 Dec, all as the headers say. Changed by exact-once swaps (`pg_temp.swap_check`): another builder's statements in the same function stay, a statement that is gone refuses loudly.

- By migration 1 (18): `mkt_stage_move`, `mkt_stage_move_undo`, `mkt_advance`, `mkt_stage_reassign`, `mkt_subtask_add`, `mkt_subtask_change`, `mkt_overdue_sweep`, `mkt_shell`, `mkt_buddy`, `mkt_home_cups`, `mkt_replace_scan`, `mkt_board_rows`, `mkt_project_rows`, `mkt_campaign_whole`, `mkt_product_project_rows`, `mkt_pic_calendar`, `payment_requests_json`, `mkt_tracking`
- By migration 2 (13, three of them again): `mkt_roster`, `mkt_days_off`, `mkt_notify`, `mkt_subtask_tell`, `mkt_minutes_tell`, `mkt_talk_say`, `mkt_nudge`, `mkt_subtask_nudge`, `mkt_overdue_sweep`, `mkt_board_rows`, `mkt_project`, `mkt_product_project`, `mkt_tracking`
- **Known to be shared**: `payment_requests_json` with claim (`20261227213000_payment_requests_edited.sql`, other statements of it). The rest I did NOT check function by function against the siblings' migrations: likely ones are help (stage functions, `mkt_nudge`, `mkt_roster`), chat (`mkt_talk_say`), minutes (`mkt_minutes_tell`, `mkt_board_rows`). `20261227224500_marketing_sold_tab` (merged) touches none.
- In the app, names (`feat/marketing-v3-names`) changes `personFromRow`, `calledName` and adds `mateNote` in `work-list.ts`, next to my lines: a small conflict at most. minutes changes `work-list.ts` too.

## Decisions, and whose

- The integrator's, not the user's words (written so in the rules file): sent back with its day still to come, the day stays, else the stage's own days again from then (back Mon 21 with 3 days: Thu 24), *On time* stays with the first hand-in; whoever says yes is held to the stage's day or one working day after it was sent, whichever is later (sent Mon 21: late from Tue 22, 18:00).
- Mine, for the reviewer to weigh: back the same office day to whoever it was taken from = as if it had never left; a sub-task passed on or sent back on its day or after it has one working day; sent back on its very day counts as over; a day set the very day it comes wins; 0% stays for somebody who finished stages before, but none in the days chosen.

## Learned, and not in the code

- Production, one read at 18:44: of Marketing's active people only Jonas has a last day (2026-11-30), and nothing open is his.
- "left_on" in the user's words is People's `resignation_date`; `erp_staff.left_on` is another thing.
- The workflow's working days are Monday to Friday and do not look at holidays; Tracking's own do. Do not unite them.
- `mkt_stages_held` works `day_on` out again on every write: a test that wants to set it by hand needs `session_replication_role = replica`.
- The older `swap_check` helper took a swap that only cuts something for already done; both migrations carry the mended one.
- A recurring task's next runs, and a workflow, still name whoever left until Replace Person. Said in the PR as known.
- `Space.test.tsx` "let go before it left its own place" (#1374) failed once under load, passes alone.
- Pictures without production: `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:9 npx next dev -p <port>` and a local `src/app/zz-sample/page.tsx` (ignored through `.git/info/exclude`, so to be ignored again on the new PC) that draws `Space`, `TaskPage`, `WorkList`, `TrackingPage` in `MktBare` with the samples of `src/test/mkt-sample*.ts`. Delete the `AGENTS.md` that `next dev` writes.

## Outside git

Nothing that is needed. The pictures and scripts in `scratchpad/a/r2-tracking` can go.
