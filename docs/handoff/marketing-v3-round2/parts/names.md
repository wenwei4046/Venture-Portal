# Names, repeats, companies, the Workflow freeze (round 2, PR letter N) — paused 27 Dec 2026, 19:05 KL

- **Repo** wenwei4046/Venture-Portal · **branch** `feat/marketing-v3-names` (pushed) · **last commit** `1d78a5f51` · **PR: none yet**.
- Cut from `af9a96428`. origin/main has moved since (#1376 Sold, #1379 Venture Marketing …): NOT merged in yet.
- **Migration** `supabase/migrations/20261227234500_marketing_names_and_companies.sql` — **not applied to production**.
- DESIGN.md version reserved for this part: **v4.371** (not written yet).
- The user's points, from his own live test of 27 Dec (briefs/round2.md): 1a, 7, 8, 9 (Ohana: "no need", so not offered), 10a ("原因不明，先查不要乱改").

## DONE and holding

**8 — names.** `src/lib/marketing/called.ts` `calledName()` is the one writer of people's names (it replaced `spoken` in buddy/data.ts and `personName` in outlets-of.ts, which took every word of two letters or fewer for initials). A pattern of two-letter name words (Ni, Ru, Ng, En …) is written Ni; KL, CK, JJ stay. On production's roster three of twelve change: NI KER → Ni Ker, WEI EN → Wei En, YEE RU → Yee Ru (read once, ~18:00). `board.ts` `first` is left as the database gives it on purpose: written there it mixed "Sia" and "SIA" in the older task map. Test: `called.test.ts`.

**1a — No login.** `work-list.ts` `mateNote()` ("Free" · "3 tasks" · "No login" · "3 tasks · No login") and `loginNote()` for approvers; used in Calendar, flow/lists.ts, Space, GiveSub, TaskPage, useWorkMenu. A scan in `work-list.test.ts` refuses a list that writes its own.

**7 — a repeat says both days.** `recur.ts` `runsOf()` (opens, due), `nextDue()`, `ruleSays()` ("Due every week on Monday"; an older rule "Opens every …"), `periodText()` from the first due day. Series page: each run "Opens Fri 1 Jan · Due Mon 4 Jan" and its state; skipped or held runs do not say Opened. A run before its day: "Opens … · Due …" under its name, state Scheduled (`task-doc.ts` `opens`), instead of a line in Done. New Task's foot: "First due … Opens …". Work List's Date is the day the next run is due; Calendar "Run 2, opens 6 Jan"; the connector's `rule` follows.

**9 — companies.** Column `mkt_subsidiaries.offered` (false for CMI and OHN) and one function `mkt_offered()`: not set aside, not dropped, `companies.is_active`. One line changes a company: `UPDATE public.mkt_subsidiaries SET offered = true WHERE code = 'OHN';`. New Task, New Campaign and a new bill list only those (New Task also the one whose campaign or bill it is opened for). Board, Library, quotations, contents, ideas hand over `closed`, and the pages leave those out where one picks; connector `create_marketing_task` refuses in words. Nothing is refused by the database. "The Cont" → "The Conts" in Marketing's list only.

**10a — the freeze.** The page does not freeze by itself. Measured in a local browser on sample data, a person chosen while the save (a) never answers, (b) fails, (c) answers at once: list gone in ~70 ms, no long task over 55 ms, no missed frame, no change after 14 s untouched, more people can be chosen, back to the cards in ~60 ms. No loop of effects, no ResizeObserver error. What does stand still is Save: greyed without a word for as long as its answer is out (`saveMktFlow` has no time limit). Production's database stood still 17:02:45–17:04:26 inside his test (16:45–17:17), so that fits, but it is NOT proven; Vercel's logs for POST /marketing/workflows in that window would settle it. My first idea, that a new build reloaded the page after the choice, does not hold by the code: `AutoUpdate` waits while a Save is open (`saveWaits`). Not measured: the real answer with its whole page drawn again.
One thing shown wrong and mended: `busy` in `BuilderTab.tsx` was one flag for the tab, so one workflow's unanswered Save greyed every other's (test failed first: "while a save has no answer…" in WorkflowPage.test.tsx). Not done, only an idea: say "Still saving" after some seconds.

**Tests on `1d78a5f51`, all green on this PC:** guards 16 files / 198; lib/marketing + mkt-app + mcp 1,495 (1 skipped); components/mkt + mkt-app 1,181; the 16 PGlite suites that use marketing-db.mjs, `validate-marketing-names-and-companies.mjs` (23 checks, run twice, production's md5s) among them. Pictures looked at in 1440 and 390: Builder's list of people, New Task recurring, series page, a scheduled run.

**Not run:** type check (none on that PC by pace.md; GitHub's build check is it), ESLint on the changed files (it ended without checking any: I had escaped `(portal)` and `[id]` wrongly; run `npm run lint -- --quiet`, or pass the paths unescaped), `npm run ai:pages`.

## LEFT, in order

1. `git merge origin/main`. Likely conflicts: `tests/member-sql/marketing-db.mjs` (CHAIN and ON_FINANCE), `tests/member-sql/package.json`, `products/page.tsx` and `BuilderTab.tsx` (#1376). Keep `!s.client && !s.closed` in products/page.tsx and the per-workflow `busy`.
2. #1376 brings `20261227224500_marketing_sold_tab.sql`: check whether it changes `mkt_bill_book` or `mkt_new_task`. If so the md5s in my suite and in the migration's head change, and the swap must still find its statement once. Look too for new lists of companies in Sold (`mkt_sold_at`, "sold again").
3. ESLint on `git diff --name-only origin/main`, then `npm run ai:pages` and commit what it writes.
4. Rules: a dated entry in `.claude/rules/marketing/marketing-view.md` (his words for 1a, 7, 8, 9, 10a; mark what it replaces). `docs/DESIGN.md` in place + version line v4.371.
5. Re-run the suite, the touched tests and the guards; push; `gh pr create --base main` (not merged). The body ends with the attribution lines.
6. Report to the integrator: names that change, the one place for companies, Finance's "The Cont", 10a's findings, the eight functions swapped.

## Not in the code

- Production facts, read 27 Dec ~18:20 KL: the eight functions' md5s equal those in the migration's head; CMI's own `companies` record still says active; CMI has one bill line and no task, Ohana nothing, The Conts two tasks; one series, of the new kind.
- `companies.name` is also "The Cont" and is printed on Finance's statements and invoices: Finance's to change, left alone.
- The coordinator's words: `mv3-campaign` owns the companies' row of `NewTaskWindow.tsx` and `heldCo` in `new-task.ts` — change the list at its source only. Its migration 20261227235000 swaps another statement of `mkt_campaign_kit`: any order.
- Agreed with the builder of "a manager presses for a colleague" (`mv3-help`, migration 20261227233000): the four `!m.login` conditions (GiveSub, TaskPage people(), Space, useWorkMenu) are theirs to drop; I left them. They also say why a task has no buttons: a run before its day already says "Opens … · Due …", so not twice. I have not told them this yet.
- Traps: the older contents, ideas and quotation pages also pick a company (done). In MinutesPage tests two minutes under one id share kept words. A local sample page must live under `/marketing/…` or the shell draws the wrong ground; mine are deleted.
- The coordinator's limits, as given: production is never written by a builder (no migration, no dry run); rows named "TEST Claude…" are the user's own; PRs are opened, not merged.

## Outside git
Nothing needed. Pictures and small scripts are in `scratchpad/a/r2-names/` (shots/, open.mjs, freeze2.mjs, pics.mjs) and can go.
