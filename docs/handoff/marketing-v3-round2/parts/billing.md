# Handoff — Billing, the second PR (Marketing View v2, round 2), paused 27 Dec 2026 ~18:55 KL

**Part**: "BL": the user's points 2, 6 (database side only), 12, 13 of his live test (his fifth message, in `briefs/round2.md`), and one gap the review of #1376 found (below, E).
**Repo / branch**: wenwei4046/Venture-Portal, `feat/marketing-v3-billing`, worktree `mv3-billing`. It has main as of c37b789d2 (#1376 is in main, so nothing is stacked any more: the PR's base is `main`).
**Last commit**: `a16e49975` "WIP: paused, …" (before it `b12b65b32`, the database half). Pushed. Worktree clean. **No PR opened yet.**
**Migration**: `supabase/migrations/20261227234000_marketing_bills_and_their_tasks.sql`. **NOT applied to production.** To be applied BEFORE the merge (the running app is answered as before by the new bodies). DESIGN.md version of this PR: **v4.370**.

## DONE and holding (database half, committed b12b65b32)
- `tests/member-sql/validate-marketing-bill-ties.mjs`: 93 checks passed. It starts from production's md5s, shows the gap first (RM 1,900 twice), then runs the migration twice.
- `tests/member-sql/validate-marketing-sold-lines.mjs`: 341 checks passed with the new migration run in it too (random moves included), nothing that was allowed is refused.
- Both are registered (`marketing-db.mjs` CHAIN and ON_FINANCE, `package.json` "test" line and script).
What the migration does:
1. `mkt_bill_book` + `own`: Marketing's invoices Finance made by hand, by company and month (`invoices.billing_mode = 'marketing_project'`, not voided, on no `mkt_bills` row: the same rule as `typed` in `mkt_bill_import_preview`). Read only, counted nowhere. Also `made` and `stopped` (ms) on every line.
2. `mkt_sold_task(p_sold, p_project)`: ties an existing task, moves it to another line, `p_sold` NULL takes it off; a run is tied by its series; product projects and deliverables refused; logs `bill linked` / `bill unlinked` on the task's trail. New readers `mkt_task_bill(p_project)` (task page) and `mkt_sold_tasks(p_sold)` (a line's list), both Marketing · Manage.
3. Point 6: foreign key `mkt_projects (sold_id, subsidiary_id)` → `mkt_sold (id, subsidiary_id)` (`mkt_projects_sold_own`).
4. `mkt_task_pack` + `note` and `parts` [{flow, n, of}] (keys `name`, `every`, `jobs` as before for the running app).
5. Gap E: `mkt_sold_save`, `mkt_sold_restore`, `mkt_sold_again` refuse by one rule `mkt_sold_once` → PT409 "X was sold again already, from Dec 2026.", DETAIL = id of the newer line. New column `mkt_sold.stopped_at` (trigger `mkt_sold_stopped`): only what was put on the bill after the line was stopped is "sold again"; an identical line that was there before stands beside it and holds nothing back (otherwise the plain Undo of a cancel would be refused, and a month gone by can never be put back). A one-time line that was never stopped may still be spread over more months.

## WRITTEN, in the WIP commit (page half)
All type-clean by a partial check (`part.mjs`, below) and eslint-clean before the last step (new-task):
- `src/lib/marketing/bill-book.ts`: `BookLine.made/stopped`, `Book.own`, `BookOwn`, `ownOn`, `ownTotal`, `soldSince` (exported, returns the newer line, same rule as the database).
- `src/lib/marketing/bill-ties.ts` (new, pure): `TaskBill`, `TieLine`, `TieTask`, parsers, `lineCalled`, `lineWhen`, `lineMonth`, `billHref`, `linesFor`, `tasksFor`.
- `src/lib/marketing/bill-actions.ts`: `tieMktTask(line|null, task, lines[])` for Billing, `linkMktBill(task, line|null)` for the task page (not used yet), refusals carry `newer`. `server.ts`: `readTaskBill(project)` (not used yet). `read-only.ts` and `src/test/read-paths.ts`: the two new readers listed.
- `components/mkt/billing/`: `Own.tsx` (Finance's own invoices: a sheet, on "All" by company, on a company by invoice), `Already.tsx` (question before Submit: "Finance already billed 2990 RM … for Dec" / Not now / Submit), `Tasks.tsx` (words on the button: *Start the tasks*, *Link a task*, *2 tasks*, *Save X first*), and changes in `BillingPage`, `Bill`, `Groups` (Submit all: a company Finance billed is NOT ticked and says why), `Month` (row "Finance's own invoices", hollow mark), `Line`, `useBook` (`tie`, and "Show it" to the newer line), `useBillAt` (`&line=<id>` opens a line, then leaves the address), css.
- `frame/Drop.tsx`: `DropList.read` (a list that is read as it opens). `campaign/useTell.ts`: passes the button's word. `Sold.tsx` / `ProductPage.tsx`: links open the line on Billing.
- Point 13, names: `src/lib/marketing/new-task.ts` (`packFromRow`: "Reels video 2, Dealers"; `TaskForm.names`; `OneTask.name`; `waitsFor`, `taskInput`) and `NewTaskWindow.tsx` (the name field is the picked task's own; the product stands as a chip under it). `withLinks` and `heldCo` were left alone on purpose (they are `mv3-campaign`'s).
Last full run before the new-task step: billing + sold + frame + pack + mkt-app + bill tests: 278 of 279 passed; the one failure was a wrong line number in my own test, corrected since (sampleLine(20)), not run again. **The run after the new-task change was stopped before it answered: nothing is known of it.**

## LEFT, in order
1. `npx vitest run src/components/mkt/newtask src/lib/marketing/new-task.test.ts src/components/mkt/billing src/components/mkt/sold src/components/mkt/pack src/components/mkt/frame`. Expect to change in `NewTask.test.tsx` (~l. 679–710) and `new-task.test.ts` (~l. 154–166): titles are now "Reels video", "Design photo 1", not "Launch pack · Reels video"; tile names "Design photo 1" (was "1/2"). Add tests: `parts` counts what was started already ("Reels video 2" alone), the note in the name, the name field per task, the product chip.
2. **Point 12 on the task's page** (nothing of it is wired yet): in `src/app/(portal)/marketing/projects/[id]/page.tsx` read `can.manage && !part ? readTaskBill(p.id) : null` in the existing `Promise.all`, pass it to `TaskPage` as `bill`. In `TaskPage.tsx` (keep it small: `mv3-help` changes this file a lot): a capsule with icon `bill` named `lineCalled(line)` → `billHref(page.sub.code, line.id, lineMonth(line, bill.now), bill.now)`; where there is none and the company has lines, a "+ Bill" button like "+ Campaign"; in the dots "Link to a bill". List: `linesFor(bill)`, ticks the one it is for, note `lineWhen`. Write a hook `components/mkt/billing/useBillLink.ts` like `minutes/useMinLinks.ts` (drawn at once, Undo gives the line before back) that calls `linkMktBill`. Managers only. Then `src/lib/write-pages.test.ts` says whether the pages named in `linkMktBill` are right.
3. The trail's words for `bill linked` / `bill unlinked` (`data.title`): `src/lib/marketing/audit.ts` (labels l. ~79 and the reason regex l. ~145), `task.ts` (`eventText`, beside `campLinkText`), `subsidiary.ts` FEED_EMOJI ('💰'), `project.ts` only if it falls through; tests beside the campaign ones.
4. Tests still to write: `bill-ties.test.ts`; `bill-book.test.ts` (own, `soldSince` beside / after, `stopped`); `bill-actions.test.ts` (`tieMktTask`, `linkMktBill`, `newer`); `Drop.test.tsx` (`read`: replaced, closed meanwhile → nothing opens); `lib/mkt-app/tabs.test.ts` (`line` on billing).
5. Connector `src/lib/mcp/toolkit/marketing.ts` › `marketing_billing`: say Finance's own invoices from `book.own` for every manager (number, company, sum, state) in place of `typedByFinance` and its note (l. ~1329, ~1515; test `marketing.test.ts` l. ~279); then `npm run ai:pages`.
6. Docs: `.claude/rules/marketing/marketing-view.md`, a dated entry with his words, and mark what it replaces (names "· 1/2", *Start the tasks* as an icon; in "V2 — SOLD" the sentence "An identical one that ran beside it all along is not it" → by when it was put on); DESIGN.md in place (Billing, New Task, task page, the one list) and v4.370 in Part IV.
7. Look at it with the sample (never production writes): 1440 and 390, Billing "All" with own invoices, a company with own + open line (buttons may wrap: `.acts` css), the Submit question, Submit all, the task page. Guards: page-tabs, write-pages, tab-write-guards, read-paths/permission-table-reads, design-system-tokens, claude-md, view-as, `src/lib/mcp`.
8. PR to `main` (not merged), short report with three names before → after: "Social media package, Dealers · Reels video 1/2" → "Reels video 1, Dealers"; "Fair package, Johor fair · Banner 2/2" → "Banner 2, Johor fair"; "Monthly ads · Media buying" → "Media buying".

## Decisions I was given
- "leave it first": Finance's old invoices are shown and Submit warns; nothing counts, nets or ties them, nothing asks anybody to decide. Ohana/CMI are not offered for anything new (`mv3-names`); Billing goes on showing what was sold to them.
- The company locked in New Task's window is `mv3-campaign`'s (`heldCo`, the companies' row): do not touch it.
- No whole type check on this PC: push and read the PR's "Next.js build check". Numbers: v4.370, migration 20261227234000.

## Learned
- Production, read 27 Dec ~18:20: December's Marketing invoices by Finance: 2990 RM 35,833.33 issued + 1,588.32 paid, CAR 14,166.05, CONTS 4,500, DC 7,728.22 (two), none from the import. So `billing_mode = 'marketing_project'` finds exactly his four companies. No product project and no deliverable exists; one task is tied to a line (a TEST Claude one; its line is deleted): never touch TEST Claude rows.
- Production md5(prosrc without CR) the migration starts from: mkt_bill_book 27f95b20, mkt_sold_save a161f358, mkt_sold_restore b675a09a, mkt_sold_again bd0d84ec, mkt_sold_task 0c6a3771, mkt_task_pack 9f435589. Read them again before applying.
- In tests `patched()` / `lineFrom()` give `made`/`stopped` = Infinity until the database answers: the stand-ins turn it into a moment (`given()`).
- `draw()` in BillingPage.test keeps the last address unless `at` is given.
- Files are CRLF; edit with Edit or node, never PowerShell.

## Scratch worth keeping: a type check of a few files in ~5 s (run from the worktree: `node part.mjs <file> …`)
```js
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
const root = process.cwd().replace(/\\/g, '/'), at = new URL('./tsconfig.part.json', import.meta.url)
fs.writeFileSync(at, JSON.stringify({ extends: `${root}/tsconfig.json`, compilerOptions: { noEmit: true, incremental: false, skipLibCheck: true, baseUrl: root, paths: { '@/*': ['./src/*'] }, typeRoots: [`${root}/node_modules/@types`], types: ['node', 'react', 'react-dom'] }, include: [], exclude: [], files: [`${root}/node_modules/next/types/global.d.ts`, `${root}/node_modules/next/image-types/global.d.ts`, ...process.argv.slice(2).map(f => `${root}/${f}`)].filter(f => fs.existsSync(f)) }))
const r = spawnSync(process.execPath, ['--max-old-space-size=3000', `${root}/node_modules/typescript/bin/tsc`, '-p', at.pathname.replace(/^\/([A-Z]:)/, '$1').replace(/%20/g, ' ')], { encoding: 'utf8', timeout: 110_000 })
console.log((r.stdout ?? '').split('\n').filter(l => l.includes('error TS')).slice(0, 40).join('\n') || 'no type errors', r.status)
```
