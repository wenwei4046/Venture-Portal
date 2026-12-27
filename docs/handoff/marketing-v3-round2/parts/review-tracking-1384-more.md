# Review of #1384: what the first report lacks

Commit read: `b06711e85` (against origin/main `c37b789d2`). NOT reviewed: `97c2b866e`, which landed at the end (`src/lib/marketing/work-list.ts`, 4 lines; `tests/member-sql/validate-marketing-bill-import.mjs`, 2 lines).
M1 = `supabase/migrations/20261227200100_marketing_late_by_own_days.sql`, M2 = `20261227200200_marketing_who_has_left.sql`. Line numbers of SQL are left out where I did not note them; search the words given.

## Only suspected, not checked

1. **M1, section 6, the `mkt_tracking` swap with `s.held ? 'gone' AND NOT EXISTS (…) AS again`.** A stage passed A to B to A BEFORE the migration has no `gone` in `held`. Passed on once more after it, `gone` holds only the new entry, so A's two old turns may be merged into one and an old figure change. Check: PGlite with `until` before M1, pass A-B-A with the first day over, apply M1, compare `mkt_tracking` before and after a further pass.
2. **M1, section 5, the `mkt_pic_calendar` swaps, beside `mkt_pic_page` (its `'stage'` object still gives `'dueOn', s.due_on`; parsed at `src/lib/marketing/pic.ts:222`).** May a client see two days for one yes? `pic-flow.ts:53` prints the task's day only, and I found no page that prints the stage's. Check the link's pages for a stage that came late and waits for the PIC.
3. **`mkt_overdue_sweep` (M1 section 4, M2 section 2).** It walks stages only: a late sub-task rings nobody, neither its person nor, if they left, a manager. It was so before the PR. Check whether that is wanted.
4. **Pause and resume.** No function that writes `due_on` / `day_on` is a resume, by the list of writers on production; so days stand still in the calendar but not for the person, who may be late for the days it was paused. It was so before the PR. Check by running pause and resume over somebody's own day.

## Where the next reviewer should start

1. The diff `b06711e85..97c2b866e`.
2. `tests/member-sql/validate-marketing-tracking.mjs` (I did not run it) and CI on #1384 (not finished when I looked).
3. The rule by hand through `mkt_tracking`: `over` with holidays and leave, a year's end, two approval levels, a sub-task's delivery then its review. I only read these in `own-days.json`.
4. The OLD app against the new answers, in the phone app and the connector: I read only the Tracking parser.
5. Names of whoever has left in comments and minutes: not opened. #1377's `mkt_minutes_invite` asks `status = 'active'` and not the last day, though also the roster or a cell of their own: look again once both are in.
6. What used to work: `?from&to`, a notice's link into Tracking, the person card's nudge: not tried. Replace Person: only read.
7. "–", PlanDay and "(left)" on a real page, narrow widths too: no page was opened.
8. Speed and locks: read only, nothing measured.
9. The swaps against #1377, #1378, #1381 and the help and names branches: no statement in common by reading; never applied in different orders. `mkt_campaign_whole`'s md5 on production was not asked for.
