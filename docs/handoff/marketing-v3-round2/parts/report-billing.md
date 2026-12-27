# BL — Billing, report (27 Dec 2026)

## 1. Where
Branch `feat/marketing-v3-billing`, last commit `8f92fb1f7`, PR #1387 to `main` (0 behind main when pushed). Not merged. All CI checks pass: Next.js build, worker, SQL 6/6, unit 2/2.

## 2. The note's steps
1. **The stopped run**: 3 tests failed, all on the old task names; they expect the new ones now. Added: `parts` counts what was started already, the note in the name, a name per task, the product capsule.
2. **Point 12 on the task's page**: capsule, *+ Bill*, *Link to a bill* in the dots; managers only. Logic in the new `components/mkt/billing/useBillLink.ts`; a few lines in `TaskPage.tsx`; read in `projects/[id]/page.tsx`.
3. **Trail words**: `audit.ts`, `task.ts` (`billLinkText`), `subsidiary.ts`. `project.ts` unchanged: the database refuses to tie product projects.
4. **Tests**: `bill-ties.test.ts` (new); `bill-book`, `bill-actions`, `Drop`, `tabs`, `TaskPage`, `audit`, `task`, `subsidiary` extended.
5. **Connector**: `marketing_billing` says `invoices_by_finance` from the book; `ai:pages` regenerated.
6. **Docs**: rules entry "V2 — A BILL AND ITS TASKS, AND WHAT FINANCE BILLED", two older sentences marked; DESIGN.md in place and v4.370.
7. **Look**, sample data, 1440 and 390. Mended from it: the two pick lists cut off the "what for" that tells two lines apart (now `fit`); a long sheet title on a phone shortens; the amount in the Submit question does not break over two lines.
8. **PR** opened.

## 3. Migration `20261227234000_marketing_bills_and_their_tasks.sql` — NOT applied; apply BEFORE the merge
- Swaps in `mkt_bill_book` (2), `mkt_sold_save` (2), `mkt_sold_again` (1).
- Re-created whole: `mkt_sold_task`, `mkt_sold_restore`, `mkt_task_pack`.
- New: `mkt_task_bill`, `mkt_sold_tasks` (Marketing · Manage); internal `mkt_sold_end`, `mkt_sold_same`, `mkt_sold_once`; trigger function and trigger `mkt_sold_stopped`.
- On tables: column `mkt_sold.stopped_at`; unique `mkt_sold_own`; foreign key `mkt_projects_sold_own` (sold_id, subsidiary_id).
- `mkt_sold` registered for audit again, ignoring `stopped_at`.
- No new table, no row policy, no DROP, no DELETE.
- Check before applying: the six md5s again (all matched production on 27 Dec: mkt_bill_book 27f95b20, mkt_sold_save a161f358, mkt_sold_restore b675a09a, mkt_sold_again bd0d84ec, mkt_sold_task 0c6a3771, mkt_task_pack 9f435589); no tied task on another company's line, or the foreign key fails (on 27 Dec: 1 tied, 0 wrong).

## 4. Decided by me
- Pressing the ticked line again takes the task off its bill.
- **Who sees what**: the connector tells Finance's own invoices (number, company, sum, state) to every Marketing manager, as the note's step 5 asked and as the page does. Before, only to whoever reads Finance's Invoices.

## 5. Tests
- SQL here: `marketing bill ties` 93 checks, `marketing sold lines` 341.
- Vitest here, last runs green: guards, connector, billing, sold, phone 649 passed, 1 skipped; billing + task page 116. An earlier run over `lib/marketing`, frame, task, new task, `mkt-app`, connector: 1477 of 1478, the one failure a mistake in my own new test, mended and green since.
- Did NOT run: anything against production; Undo and the refusals in a real browser (component tests only); XL text, Compact, New Task's window were not looked at.

## 6. Left
- Review, applying, merge.
- Likely conflicts, not tried: `TaskPage.tsx` with the "help" part; `NewTaskWindow.tsx` / `new-task.ts` with #1383.

## Names before → after
- "Social media package, Dealers · Reels video 1/2" → "Reels video 1, Dealers"
- "Fair package, Johor fair · Banner 2/2" → "Banner 2, Johor fair"
- "Monthly ads · Media buying" → "Media buying"
