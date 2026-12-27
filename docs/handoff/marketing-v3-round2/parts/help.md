# Part H — a manager presses for a colleague (+ 1b why there is no button, + 16 Claim row and "+" for the Principal)

Paused 27 Dec 2026, 18:50 KL.

- Repo `wenwei4046/Venture-Portal`, branch `feat/marketing-v3-help`, last commit **`212ef4f8a`** (pushed; the tree was clean). Three WIP commits on top of the database commit `f8970a9d5`; main merged up to #1379. **No PR yet.** main has since #1376 (Sold, `c37b789d2`), not merged in.
- Migration `supabase/migrations/20261227233000_marketing_press_for_a_colleague.sql`. **Not applied to production.** Only the integrator applies.
- DESIGN.md version kept for it: **v4.369**.

## His words (the brief, short)
"manager 和 assistant manager 可以帮同事按": they go to a colleague's My Space and press Accept, Start, hand in … for them; the shared Principal login (no staff record) too; for people WITHOUT a login too (10 of 12 had none). "每次帮按都记在 task 的 trail：谁按的、帮谁按的" · "画面上清楚写着现在是在帮谁按，避免按错人" · "Productivity 和 on time 还是算 stage 本人的" · not in it: signing minutes, claims, Submit bill (and, the coordinator: comments, chat, buddies, notes). Asked about Approve for an approver he answered **"开放"**: whoever may press for a colleague may approve and send back for an approver too, also what they handed in themselves; the trail says it each time; the switch stays so it can be narrowed by one word.
- **1b** "Task 没有按钮时写原因": where whoever looks has no button, say why in a few words, one helper for the task's page, My Space and the phone: *Waiting for Aina to accept*, *With Rachel to approve*, *Aina has no login* (with the way in), *Starts after Design*, *Paused*, *Viewing as …*.
- **16** "Principal 看 Marketing view 时 menu 没有 Claim；Work List 没有「+」": find why, give both; list what else that login misses only because nobody of the team stands behind it, and open what "one login walks the whole flow" needs.

## The design agreed with the coordinator
- **One door**, `mkt_press_for(p_for uuid, p_step text, p_args jsonb)`, asks Marketing · Manage; locks the task; holds the step against whose it is at that moment (else PT409 "It is Siti's now. Look at it again."); sets a transaction-local note (`mkt.press_for`), calls the person's own function, clears it. The note is set by that one function and read by `mkt_for_whom()` alone. Steps are a closed list, each with exactly its arguments.
- While the note stands: `mkt_me_staff()` = the colleague, `mkt_actor()` = "Rachel for Aina" / "Principal for Aina", `mkt_events.actor_user` = the login that pressed, new column `mkt_events.for_staff` = for whom, everybody hears as if she had pressed, she has one bell line a task (`type: helped`, no push), the presser next in line gets their bell without a push. `auth.uid()` is never changed: the portal's audit names the login that pressed.
- **Approve** = one word in `mkt_approve_for()`: `'all'` (his answer) · `'others'` (never whoever handed that round in) · `'none'`. The pages ask it (`approveFor` in `mkt_project` and `mkt_space_work`, managers only).
- Sub-tasks go to anybody on the team, with a login or without (was refused in `mkt_subtask_add` / `_change` and greyed in four pickers).
- Two people in one form: a save says what stood there (`work.was`); written in by somebody else since → PT409 `"Copy: changed meanwhile."` with DETAIL `{label: value there now}` ('' = the note); links and files are merged one by one; without `was` as before.
- A new trail action `filled in` (once a round and presser), because typed words are not its person's.
- The AI connector presses only for its own person (nothing added there).

## DONE and holding
**Database** — `tests/member-sql/validate-marketing-help.mjs`: **117 checks passed** at the pushed state (whole flow with the shared login alone to done, refusals, bells, figures, the scan for the note, who-asks-who-is-there, clashes). It is in CHAIN (`tests/member-sql/marketing-db.mjs`) and `tests/member-sql/package.json`. Twelve neighbour suites passed with it in the chain (my-space 96, subtasks 72, accept-start 128, tracking 166, stage-files 38, task-dates 26, project-log 10, comments 111, minutes-v3 240, new-task 159, calendar-v2 16, pic-stages 32) — run before the last small change below.
- Last change (in `212ef4f8a`): in `mkt_work_meet` a save "that changes nothing" is one equal to the FIRST value in `was` (what the typing began from), not to any of them.

**App** (all with tests that pass)
- `src/lib/marketing/help.ts` (`?for=<staff>` in the address: `helpIn`, `withHelp`, `backIn`), `why.ts` (`whyNot`), tests beside them.
- `src/lib/marketing/actions.ts`: `pressMktFor(who, press: MktPress)` (gate `['/marketing','/marketing/projects/[id]']`, marketing · manage), `notKept` → `{ok:false, reason, clash?}`, `was` in the saves.
- `src/components/mkt/task/hands.ts` (`handsOf(who | null)`: one's own actions or the door), `useWork.ts` (was, clash, `settle`, words go in the hands they were typed in), `Fields.tsx` (*Changed meanwhile* · *Use this* / *Keep mine*), `GiveSub.tsx` (`says`), `TaskPage.tsx` (band, "Work for Aina", every button "… for Aina", "Work as myself", Stop keeps what was typed first; inside a campaign or minutes page it opens the task's own page).
- `src/components/mkt/help/` (`useHelp.ts`, `HelpBand.tsx`, `help.module.css`), `frame/Page.tsx` prop `band` (`.page[data-band]` in `frame.module.css`).
- My Space: `Space.tsx`, `Lanes.tsx`, `space.module.css`, `(portal)/marketing/page.tsx` (`approveFor`, `as`), `space-lanes.ts` (`whyOf`, `inHandsOf`, `every`), `space-tasks.ts` (`approveFor`).
- 1b: `task-doc.ts` (`DocStage.why`, `TaskDoc.has`, viewer `as`), drawn at a stage's foot and in the button's place on a card.
- 16: `shell/useCame.ts` + `shell/make.ts` (shared by `MktShell` and `MktPage`), `MktPage` gives a frame with + and the way back, `PortalFrame` passes `makes = mayNewTask(user)`; `nav.ts` `mktNavRows(tabs, all)` and `mkt-app/tabs.ts` `moreRows(tabs, all)`: the Claim row asks every tab of the account.
- Words: `task.ts`, `audit.ts` (`filled in`; the log's person filter finds "Rachel for Aina" under both), `shell.ts` (`helped`, more verbs).
- Tests green when run: `components/mkt/{task,space,shell,work}`, `components/layout`, `lib/marketing/{help,why,task-doc,space-lanes,shell,subtasks,audit}`, `lib/mkt-app`. ESLint: no errors.

## LEFT, in order
1. **`src/lib/write-pages.test.ts` fails, one gate** ("names exactly the pages whose screens use its action"; run it to see which). Most likely `pressMktFor` or an action whose pages moved because `hands.ts` now imports the task's actions. Name in the gate exactly the pages it lists; the task's page must stay the only importer of `hands.ts`.
2. `src/test/read-paths.ts`: add `'mkt_press_for'` to `DEFINER_RPCS` (beside `mkt_stage_step`, line ~532). NOT in `READS_WHILE_VIEWING_AS`: *View as a person* must refuse the door — add a line saying so to `lib/supabase/read-only.test.ts`.
3. A Vitest scan over `supabase/migrations`: `mkt.press_for` is set (`set_config`) only inside `mkt_press_for` and read only in `mkt_for_whom`; no later migration names it elsewhere.
4. `npm run ai:pages`, then the MCP tests (`src/lib/mcp/*.test.ts`), `permission-table-reads`, `conflict-errcode`, `office-clock-sql`, `claude-md`, `view-as`, `src/components/mkt/campaign`, `src/components/mkt/minutes`.
5. Merge main (Sold #1376, then Tracking, Chat, Minutes, names … as they land). My swaps avoid the statements of 20261227200100 / 200200 / 210500. After a merge that brings a migration on one of my 14 functions: rerun my suite and correct the md5 list in its head. Names builder (`feat/marketing-v3-names`): use his `mateNote(m)` / `loginNote` in place of `loadWords(m.load)` where he did; he leaves the four `!m.login` checks to this branch (gone here).
6. **Look at it** (nothing has been seen by eye yet): sample pages at 1440 and 390 — a colleague's My Space looked at, then worked in; a task worked on for her; a clash. Check: the band under the phone's status bar, the bar at 760–1040 px with "Work for Aina" in it, long buttons ("Send to Rachel or Siti for Aina") on a card and on a phone, the grey reasons, `.theirs`. No POST may leave localhost.
7. **16's list** for him: what else the shared login misses only because it is on nobody's record. Known so far: it reads the team's chat but writes nothing there; no buddy of its own (Home opens on the Park); cannot sign minutes; cannot send a claim of its own (the Claim page says so); no punch and no memos; cannot be named an approver or an assignee; `Only mine` on the Calendar is empty. Still to check: comments on a task (`mkt_talk_say`) for a login without a record. Grep the functions for a NULL `mkt_me_staff()`.
8. Rules entry in `.claude/rules/marketing/marketing-view.md` (dated, his words incl. "开放"; mark as replaced: the steps being the person's alone, `mkt_subtask_add` "with a login", Pass to greyed without a login), DESIGN.md v4.369.
9. ESLint on what changed, push, open the PR (not merged). The type check is GitHub's *Next.js build check* — **no type check has been run on this branch yet**, so expect a few errors there first. PR body: what is taken and left on purpose (below), tests, how to apply.
10. Report: functions taken — the sixteen steps above; left on purpose — `mkt_subtask_change` / `_remove`, nudges, reassign, moving a day, Delete (a manager's own rights already), `mkt_task_column` (no page calls it), `mkt_minutes_sign`, claims, bills, comments, chat, buddies, spaces (excluded).

## For the integrator when applying
- The md5(prosrc) of the 14 functions it changes stand in the migration's head; I compared them with production on 27 Dec, 18:20 KL: all equal. Compare again just before.
- Order free with Tracking's and Chat's migrations; safe to run twice; no signature changes, so the running app goes on working until the deployment.
- After it: `select proname from pg_proc where prosrc like '%mkt.press_for%'` must give exactly `mkt_for_whom` and `mkt_press_for`. On 27 Dec the only function on production that sets a setting by a variable name was `sales_order_lines_apply_combos` (a trigger with a fixed prefix).
- The coordinator meant to look whether the Principal's cells carry `mkt.projects` · create; not answered to me.

## Traps
- `useSearchParams` in TaskPage and Space: a test that mocks `next/navigation` needs it (`vi.mock('next/navigation', async () => (await import('@/test/mkt-address')).navigation(router))`).
- `useWork.ts` remembers, for as long as the window lives, what it sent of each field by `doc.key`: a test that asserts `was` needs a `ver` of its own.
- The band has `role="status"` as the toast has: read the last status.
- `helpIn` takes any id-like word, the pages look it up on the team; the server's page checks the UUID.
- Files are CRLF here; I edited with the kit's `edit.mjs` (each old text found exactly once, line endings kept). Vitest needs no turn; no type check of the whole repo on that PC (5 GB).
- Nothing of value is left outside git: the scratch folder `a/r2-help` holds only dumps of function bodies and the edit scripts.
