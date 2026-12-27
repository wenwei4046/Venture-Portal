# Review of PR #1387 (Billing), at 8f92fb1f7 — 27 Dec 2026

7 findings. None loses money by itself or breaks the migration. 1 and 2 should be mended before it goes live: 1 is the very double billing this PR says it closes, 2 is a figure that used to be told and is not any more.

## Findings

### 1. The old line and the one sold again can still both be billed: Undo of the newer one's cancel — CERTAIN (probe)
`supabase/migrations/20261227234000_marketing_bills_and_their_tasks.sql`, `mkt_sold_restore`: `PERFORM mkt_sold_once(v_d, '-infinity', NULL, v_d.deleted_at)`.
It looks only for the same line *put on the bill since* the removal (`created_at >= deleted_at`). An older line that was *set going again* since is not seen.
How:
1. A (Monthly ads, RM 1,900) ends in Nov. Sell again → B, from Dec.
2. Cancel B from Dec: B is removed, *Undo* stands 6 s in the page (the database allows it for an hour).
3. A → *Until stopped*: allowed, rightly, as B is gone. That change says nothing of its own, so B's *Undo* stays on the page. Or a second manager does this step.
4. *Undo* of B's cancel: allowed.

Probe: December is then billed `[1900, 1900]`.
Fix: in `mkt_sold_restore` also refuse where a same line now covers a month of B's **and was set going (or lengthened) since B was removed**. That moment has to be known: a line set to *Until stopped* gets `stopped_at = NULL`, so nothing on the row says it today. A line that ran beside B all along must stay allowed. PT409 with that line's id as DETAIL, as the others.

### 2. The connector no longer tells Finance's invoices of a month before `book.from`, and says nothing of it — CERTAIN (code, production's rows, probe)
`src/lib/mcp/toolkit/marketing.ts`, `marketing_billing`; `own` in `mkt_bill_book()` (`i.period_month BETWEEN v_from AND v_to`).
`v_from` is the first month something was sold or submitted in, else this month. Production has 0 live lines, 0 confirmed bills and no billed project, so `from` = Dec 2026.
How: ask the connector `marketing_billing` for `2026-11`. The answer is total 0, and nothing about Finance. Production has RM 48,021.75 of Finance's own Marketing invoices to the four companies in November. Before this PR whoever reads Finance's Invoices got them (`mkt_bill_import_preview` takes any month) and everybody else got a note that some are not shown. The code refuses only a month after `book.to`.
Also gone from that answer: Marketing invoices to somebody who is no company of Marketing's (outsiders, a department's pool): RM 5,000 in Jul and Aug, 6,000 in Sep, 8,000 in Oct, 400 in Nov; none in Dec.
The page has the same edge: it cannot be turned back before `from`. If nothing is sold by 1 January, December's RM 62,119 or so is off the page that day.
Fix: let `v_from` also reach the first month of `own` (within the 36 months); or, for the connector alone, say so when `a.month < book.from`. Letting `from` reach back also lengthens the month arrows: check that with the page.

### 3. Submit goes without the question when Finance billed since the page was read — CERTAIN by the code
`src/components/mkt/billing/Bill.tsx` (`if (!own.length) return submit()`), `Groups.tsx` › `SubmitAll`, `submitMktBills`.
The question is asked from the book the page holds. The server neither checks nor answers with `own` (`answer()` brings lines alone). The page is read again only when its window comes back to the front (`useAgain`, on `visibilitychange`).
How: Billing open and in front on PC 1; Finance issues a Marketing invoice to Carres on PC 2; PC 1 presses *Submit bill*. It is submitted, with no word of the invoice. A browser window beside another one, which never becomes hidden, is the everyday case.
Fix: read the book just before the question (the page has `reread()`), or send the ids of the `own` invoices the page showed and have the action answer "Finance billed meanwhile" with the new book. It need not be a refusal in the database: the user asked for a warning.

### 4. A line made *One-time* cannot be made *Recurring* again where the same one from a later month is there — CERTAIN (probe)
`mkt_sold_save`'s new check: `v_end < … AND (v_cut OR v_d.kind = 'recurring')`.
`v_end` is taken before the change of kind. One-time → recurring therefore reads as "goes on again", although the line was never stopped; and its `stopped_at` is NULL, so every same line counts, however old.
How: Monthly ads for *Fairs* recurring from Jan; Monthly ads for *Fairs* also from Dec (allowed: it stands beside). On the December one press *One-time*, then *Recurring*. Refused: "Zz ads was sold again already, from Jan 2027." Nothing was sold again. The only way back is to remove the line and put it on anew, which is allowed.
Likely, same cause: `mkt_sold_again` calls `mkt_sold_save` on the new line, so a product whose list kind is *One-time*, sold as recurring, may be refused there after its own check has let it pass.
Fix: ask only where the line had been stopped or was recurring before (`v_cut OR` the old kind was recurring).

### 5. Two tasks get one name when an earlier one of a pack was cancelled — CERTAIN (probe)
`mkt_task_pack` › `parts`: `WHERE j.nth > coalesce(c.n, 0)`. It counts how many are live, not which.
How: *Shop set* with two reels; start both ("Reels video 1", "Reels video 2"); cancel the first; *Start the rest*. What is offered is `{n: 2, of: 2}`, so there is a second "Reels video 2" beside the live one. The same on a recurring line once the first is done.
The rules file says "the second … is still 2", which holds only while they end from the back.
Fix: number the new ones after all ever started for that line and workflow, or keep each task's number. Low.

### 6. A draft of Finance's is said as "Finance already billed" — CERTAIN by the code
`Already.tsx` › `alreadySays` uses `ownTotal(own)`, and `own` holds drafts.
How: Finance has one draft of RM 500 for Houzs Century. *Submit bill* asks "Finance already billed Houzs Century RM 500 for Dec"; the sheet right above it says *Draft*. *Submit all* unticks that company too. Production has no such draft today.
Fix: keep the question, but say what is a draft ("Finance has a draft of RM 500 …"). Low.

### 7. A merge that will lose something quietly: #1389 (speed) — CERTAIN that they conflict
`src/components/mkt/billing/Line.tsx` conflicts. #1389 puts `prefetch={false}` on the *Start the tasks* link in the old `Tasks` of that file; this PR moved `Tasks` to `Tasks.tsx`, whose two links have none. Taking this PR's side is right for `Line.tsx`, and drops #1389's change there. I saw no test of #1389's that would notice.
Fix: whichever lands second adds `prefetch={false}` to both links in `Tasks.tsx`, and keeps it on `line.project`'s link in `Line.tsx`.

## For the integrator
- **#1385 (names)**: `new-task.ts` conflicts on the last `return` of `readTask`. Both are needed: `name: job ? f.names[key] ?? job.name : f.name` and `opens`. The two swaps in `mkt_bill_book` are on different statements, so either order works; its SQL test compares production's md5 and must follow the order in `CHAIN`. After it, a company no longer offered and without a line is not in `cos`, so an invoice of Finance's to it is not shown (`bookFromRow` drops it). None exists this year for CMI or Ohana.
- **#1383 (campaign)**: only documents and the test lists conflict. `heldCo`, `nothingLeft` and `withLinks` read `sheet.pack` in a way that agrees with the new `packFromRow`. **The user's point 6 is seen on the page only with #1383**: with this PR alone New Task still lets one pick another company; the task is then made and not tied, as today.
- **#1386 (help), #1384 (tracking), #1382 (library), #1390 (still)**: no conflict in the code of this PR (`TaskPage.tsx` merges by itself); documents and test lists only.

## Checked and found right
**A. Money**
- `own` is in no sum: not `monthSum`, `standGroups`, `totalOf`, `footOf`, `stillOpen`, `openBefore`, nor the connector's totals.
- An invoice that carries a line of Marketing's (`mkt_bills.invoice_id`) is not in `own`, so nothing stands twice.
- Voided: out. Paid and netted: *Paid*. Draft: *Draft*. Another month or company: not shown there. Two for one company: summed in sen, listed one by one.
- `mkt_subsidiaries.company_id` is UNIQUE, so the join cannot double a row. Invoice states are draft, issued, paid, paid_via_netting, voided: all are covered. Production has no negative Marketing invoice since October.
- Only Marketing · Manage reads the book (`mkt_need`), and through it `own`. Nothing about salaries is in it.

**B. Submit**
- The second press of a double press does nothing (`e.detail > 1`). The amount in the question is the one that is sent. *Not now* closes the question and drops nothing typed.
- *Submit all* leaves a company Finance billed unticked and says why; with none ticked its button is off.

**C. Task and line**
- The foreign key holds on production: 1 tied task, its line of the same company; 23 tasks not tied (`MATCH SIMPLE`: not checked). A deleted line is still a row, so the TEST Claude task does no harm. Both tables are tiny: the lock is short.
- No migration's `UPDATE mkt_projects` sets `subsidiary_id`, so nobody can run into the key today. A raw 23503 would be said as "It could not be saved".
- `mkt_sold_task` asks Manage, keeps to the task's own company, refuses deliverables and product projects, and is the same asked twice. Runs do not carry `sold_id`; the series does.
- The Server Actions ask `requireActionOn(…, 'marketing', 'manage')`. The two readers are on `READS_WHILE_VIEWING_AS`; the write is not.

**D. Sold again**
- Undo of a plain cancel works, also beside an identical older line. A one-time line may be spread over more months. PT409 with DETAIL reaches the page (`newer`, *Show it*). Two at once: the second waits on the row's lock and is refused by `rev`, then by the rule.

**E. Bodies re-created**
- `mkt_sold_task`, `mkt_sold_restore`, `mkt_task_pack`: read beside production's own bodies, taken today; the md5s are the note's. Nothing of a later migration is dropped (`20261227224500` changed none of the three). `name`, `every`, `jobs` are as before, so the running app is answered as it was.
- Without `parts` (another order of landing) `packFromRow` counts by itself. A name is at most 140; Chinese and commas in the note go through as they are. Old tasks keep their names.

**Tests run here**: `validate-marketing-bill-ties.mjs` 93 passed; vitest over billing, bill-book, bill-ties, bill-actions, new-task 159 passed. CI on the PR: all green.

## Not looked at
- Nothing in a browser: no picture, no phone width, no keyboard walk, no XL or Compact.
- `validate-marketing-sold-lines.mjs` was not run by me (CI ran it). No merge was carried out: conflicts are from `git merge-tree`, the rest from reading.
- Finance's import itself, DESIGN.md's text, the css, and the tests' own quality beyond what I needed.

## Probe
It ran as `tests/member-sql/zz-probe-ties.mjs` in the worktree and is deleted there; the file as it ran is `C:\Users\User\AppData\Local\Temp\claude\s\924060610869\scratchpad\a\rv-billing\zz-probe-ties.mjs`. Its core:
```js
const m = await marketingDb({ until: '20261227224500' })
await m.run('20261227234000_marketing_bills_and_their_tasks.sql')
// 2 — an invoice of Finance's of last month and one of this month, nothing sold:
//     book.from = 2026-12-01, own = [this month's] alone
// 1 — A begun last month, cut from this month; B = mkt_sold_again(A, this month)
await cut(B, MONTH)                                     // { did: 'removed' }
await save(A, { last: null })                           // ok
await one(`SELECT public.mkt_sold_restore($1)`, [B])    // ok
// billed this month: [1900, 1900]
// 5 — two tasks of one workflow tied to a line that has it twice, the first cancelled:
//     pack.parts = [{ n: 2, of: 2 }]
// 4 — R = add(ADS, next month), note 'Fairs'; O = add(ADS, this month), note 'Fairs'
await save(O, { kind: 'one' })                          // ok
await save(O, { kind: 'recurring' })                    // PT409 "Zz ads was sold again already, from Jan 2027."
```
