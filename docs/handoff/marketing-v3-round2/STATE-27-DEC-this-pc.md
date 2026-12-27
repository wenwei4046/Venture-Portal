# Round 2 on the NEW PC (C:\Users\User\Venture-Portal) — the integrator's running state. Read first after a compaction.
Session started 27 Dec 2026 ~21:20 KL. The user's word here: "continue this" (the handoff). Handoff folder: scratchpad/handoff/docs/handoff/marketing-v3-round2 (git: origin/handoff/marketing-v3-round2).
Scratchpad S = C:/Users/User/AppData/Local/Temp/claude/s/924060610869/scratchpad — briefs/ (HERE.md = this PC's rules, wins), parts/, kit/, land/.
Worktrees: .claude/worktrees/mv3-<x> (library campaign minutes claim tracking chat access product names billing help speed), mv3-land (integration, detached main), rv-access (review checkout, junction node_modules).
My cwd: mv3-land. Never cd to the repo root. CLI from a worktree: supabase 2.121.0 (`--linked --project-ref gixpptmfuryskbwkmiwz`).
No .env.local in worktrees (on purpose). Main checkout's .env.local is from April (3 keys only): the user has NOT copied the new one.
Agents: model opus, general-purpose, named b-<x> (builder) / r-<x> (reviewer). SendMessage to continue one.

## Red lines — need the user's YES in THIS conversation before applying (asked 21:50, not answered yet)
1. M #1377: drops 5 PIC columns of mkt_minutes (all NULL on production, 2 rows — read 21:40) + 7 functions.
2. B1 #1381: drops 10 columns of mkt_spaces + their file_objects rows, for good.
3. P #1380: 3 new policies on file_objects + PUBLIC bucket product-stories. POS half: nothing without his word.
4. B2 (later): file policies for chat attachments.
Everything else: land by the handoff's flow (review + CI green → dry run → apply → merge → look).

## CI at takeover (21:30)
green: #1382 L, #1383 K, #1377 M, #1375 A, #1380 P. red: #1378 C (Space.test flake, mended in M and A), #1381 B1 (one-app.test guard), #1384 T (validate-payment-request-approval: list carries an account number).
Production: last migration 20261227224500 (Sold). main = c37b789d2.

## Parts
| part | PR | state |
|---|---|---|
| L library | #1382 | b-library (leftovers) + r-library (2nd look 1–3) running since 21:45 |
| K campaign | #1383 | b-campaign fixing 1–7 since 21:45; then 2nd look 1,2,5 |
| M minutes | #1377 | b-minutes (leftovers) + r-minutes (2nd look 1,2,5) since 21:45 — NEEDS YES 1 |
| C claim | #1378 | b-claim (flake) + r-claim (2nd look 1–6,11) since 21:45 |
| T tracking | #1384 | b-tracking fixing 1–10 + red suite since 21:45; then 2nd look 1–6 |
| B1 chat | #1381 | b-chat: guard + finding 3 since 21:45; then 2nd look 1,2 — NEEDS YES 2 |
| A access | #1375 | b-access fixing 1–7 + r-access finishing the review (in rv-access) since 21:55 |
| P product | #1380 | b-product building the nine findings since 21:55; then 2nd look 1,2,3,5 — NEEDS YES 3; POS half not started |
| N names | none | b-names → PR since 21:55; then a fresh review |
| BL billing | none | NOT STARTED here (note parts/billing.md, steps 1–8) |
| H help | none | NOT STARTED here (parts/help.md steps 1–10; after T) |
| V speed | none | NOT STARTED here (parts/speed.md steps 1–8) |
| B2 attach | none | after B1 is live |

Landing order: L → K → M → C → T → B1 → A → P → N → BL → H → V → B2. Before each: merge main, suites, md5s vs production, dry run. After each merge: npm run ai:pages, look at production one page at a time, a real try where it writes (ZZ TRY …, deleted again). Never touch "TEST Claude …" rows.

## Log
- 22:05 all 16 agents out (b-library r-library b-campaign b-minutes r-minutes b-claim r-claim b-tracking b-chat r-access b-access b-product b-names b-billing b-help b-speed). Reports: whole into parts/report-<x>.md or parts/review2-<x>-<pr>.md, last message ≤ 12 lines (longer ones arrive cut off).
- 22:20 r-library: finding 1 fails in one narrow case + 5 new (new 1 = a company being made takes drops: file lost, regression vs main) → parts/review2-library-1382.md → sent to b-library.
- 22:20 r-minutes: 1, 2, 5, merge fix HOLD; migration safe before the merge; new 1 (Sign does not wait for own unsaved words) + new 2 (white space) → parts/review2-minutes-1377.md → sent to b-minutes.
- 22:20 r-claim: all hold, "nothing serious left"; new 1 small (a rename of campaign/department marks a request Edited); BEFORE APPLYING C: `select count(*) from payment_requests where status = 'rejected' and updated_at > rejected_at` must be 0. b-claim's Space.test mend = head 2a9f34dab.
- mkt_spaces on production (22:00): 3 rows; layout, theme, cover, tiles_known, pet set in 3; cover_path, status, notes, photo_path, pet_path in 0. mkt_minutes: 2 rows, the five PIC columns all NULL.
- 22:35 K: b-campaign fixed 1–7 (00a8e5a85, CI green); dry run clean 22:38 (changed: mkt_campaign_kit, mkt_campaign_link; nothing else). r-campaign second look running. Then: go.sh 1383 feat/marketing-v3-campaign supabase/migrations/20261227235000_marketing_campaign_picks.sql
- 22:30 b-claim: Space.test mended (2a9f34dab, CI all green), now fixing review2's two small findings. b-library: leftovers done (9c8fdc7a0, CI green), now fixing review2's six. r-access done → findings 9–16 sent to b-access.

## To tell / ask the user at the end (not blocking)
- A #1375: a box taken off does not close /report for the two Marketing managers (both hold CRM · View at All) — closing it = taking that CRM cell off: his decision. At landing A: nobody saves a permission template between migration and deploy; after the deploy check the 12 ticks (3 templates × 4 mkt.perf_*) and raise their version.
- K #1383: a campaign can still be made for an existing task of a company no longer offered (CMI, Ohana) — close that too? (now: allowed)
- Decided here: mkt_perf_goods names who served only with Overview's box (A, finding 15). Lead A of the freezes (Server Action inside a transition) = a PR of its own after V (feat/marketing-v3-still).
- From the old PC, still open: Supabase ticket to paste; Compute Small → Medium; nine workflow templates / six product prices / five minutes templates to save; HR's holidays and leave; logins for 10 Marketing people; tell Kaiyee #1320 can be closed; the 23 Carres models; a real claim by a Marketing colleague; a look on a real iPhone. NOT yet told (old PC): nothing copied to the public photo bucket before the POS asked once; Sold's "Stopped" list shows a line only from the month after its last.
- .env.local on this PC is April's (3 keys): he has not copied the new one (R2 keys etc. missing) — needed only for his localhost full-stack test.
- CLOCK: my earlier times in this log were guessed ~3 h ahead. Real: the session began ~18:55 KL; "22:20" above = 19:20.
- 19:55 ANOTHER SESSION is landing too: production got `20261227233000_ir_conts_item_photo` (not ours). H's migration had the same number → b-help told to rename to 20261228001000. Check production's records before every landing.
- **20:00 C LIVE: #1378 merged (8f08af393), migration 20261227213000 applied 19:59 (rows: audit_tables +1), all 16 function md5s on production = the builder's table.** ai:pages on main: no change. Looking at production: prod/claim (task bk6ac5k5k). main = 8f08af393: every other branch merges it before landing; T shares payment_requests_json (now md5 61d4461f…).
- r-campaign 19:38: 1 and 2 do NOT hold yet (Enter unticks in five ways; codes / earlier names) → b-campaign fixing round 2. r-chat 19:44: all hold, 5 small → b-chat. r-names 19:46: 8 small → b-names (+ the manager's own way to stop/offer a company = closed loop; Space.test byte-identical to minutes'). BL = PR #1387 (8f92fb1f7, CI green) → r-billing reading. N = PR #1385.
- 20:05 T: b-tracking fixed 1–10 + suspicion 1 + the red suite (chance: the suite looked for "5140" among random ids) — 70043344f, CI green; told to merge main (Claim changed payment_requests_json). r-tracking second look running in rv-tracking. **ORDER: T's two migrations BEFORE M's (M drops mkt_minutes_tell, which T's 200200 swaps).** For the user: work in the hands of somebody on their last day rings the managers only once it is late — one notice that day?
- 20:05 H: b-help done = **PR #1386** (ab7d36c66, CI green); migration being renamed to 20261228001000 (number taken by the other session). r-help first review running in rv-help. Lands after T, B1, N. For the user (16's list): the shared Principal login still cannot write in the team chat, sign minutes, send its own claim, be an assignee or approver; no buddy / punch / memos; it can comment as "Principal".
- Review checkouts (junction node_modules): rv-access, rv-names, rv-tracking, rv-help. Remove at the end (`git worktree remove --force` after deleting the junctions with `cmd //c rmdir`).
- **20:12 NO BROWSER LOGIN ON PRODUCTION FROM THIS PC:** the repo's test-credentials.md holds the SEED password; production answers "email or password is incorrect" for principal@ (2 tries made at 20:08–20:10, NO MORE — do not lock the shared account). Asked the user for the password (or to look himself). Until then a landing is checked by: the record + md5s, `gh api …/commits/<sha>/status` (Vercel=success), curl (login 200, pages 307 → /login), and the user's own READ-ONLY connector (mcp Venture Erp: reads production as LOO WEN WEI, principal) — e.g. payment_requests, department_claims, marketing_* tools. The Vercel connector has no team (no runtime logs). Production's own domain: https://erp.houzsventure.com (alias venture-portal-chi.vercel.app). No real tries (ZZ TRY …) without a login.
- 20:12 C checked that way: deployment success; /claims and /payments/requests 307 → /login for nobody; connector `payment_requests` reads 2 rows whole (a staff claim with items, shares, files; payroll funding) on the new payment_requests_json; `department_claims` answers. NOT seen: the pages in a browser.
- r-billing 19:57: 7 findings on #1387, 1 serious (double billing still possible: sell again → cancel the new → old to Until stopped → Undo; RM 1,900 twice) → b-billing fixing. #1389 = the speed PR (b-speed).
- b-minutes 19:57: steps 2–5 done + one more lost-answer fault found by the random runs and fixed (257608fae, CI green); now on the second look's two findings. M's migration ALSO: standalone minutes with status `sent` → `completed`, `pic` out of `signed`, rules pic / picAll off in 4 draft templates. Pre-apply: five columns empty, no standalone minutes `sent`.
- 20:15 V: b-speed opened **#1389** (speed; 729e04d88) and **#1390** (lead A, `frame/useBusy.ts` in 17 components; 36c0324e0); main merged into both. r-speed (rv-speed) and r-still (rv-still) reading. #1389 meets #1381 (chat) in 13 files; billing adds links without prefetch={false} (guard goes red). DESIGN v4.374 taken by speed. Numbers: computer _rsc 171→33 /10 min, reads 427→360; phone 98→16, 810→333. FOUND (not changed): `src/components/layout/FinSidebar.tsx:24-41` `useWaitingRequests` fires `waitingRequestCount()` on every path = the whole Payment Requests list for one number → tell the user. REST_MS stays 60.
- 20:15 P: b-product closed all nine (4f4b47391 → merged main 67ea7eda5, CI green); finding 8 closed by a contract step, no code; `told` never cleared (differs from the old integrator's wording). r-product second look in rv-product. Needs YES #3: 3 policies on file_objects (make / read / drop, bucket product-stories only), the PUBLIC bucket product-stories (cdn.houzsventure.com/product-stories), 2 tables, columns; sets typed 2990 prices to NULL (none on production — check before applying). Then the POS half (C:/Users/User/2990s) as a task of its own.
- 20:15 K: b-campaign round 2 = 556180318 (CI green; kit md5 after = 93446f4a…; merge of main coming). r-campaign last look → parts/review3-campaign-1383.md. Then dry run again (the migration changed) and go.sh.
- Review checkouts now: rv-access rv-names rv-tracking rv-help rv-speed rv-still rv-product.
