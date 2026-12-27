# Claim, edited (round 2) — PR #1378, paused 27 Dec 2026, ~19:05 KL

- Repo wenwei4046/Venture-Portal, branch `feat/marketing-v3-claim`, PR **#1378** (open, not merged, MERGEABLE), last commit **234400bae**, pushed, tree clean. Merged with main at c37b789d2 (#1376, #1379).
- Migration `supabase/migrations/20261227213000_payment_requests_edited.sql`: **NOT applied to production.** Only the integrator applies it, BEFORE the merge. DESIGN.md number: v4.362.
- The rules: `.claude/rules/marketing/marketing-view.md` › V2 — CLAIM, EDITED; `.claude/rules/finance/finance-view.md` › A REQUEST EDITED BEFORE ITS VOUCHER; spec `docs/module-spec-payment-requests.md` §4f, §5. The PR's text is current.

## The review's eleven findings: all FIXED on the branch, none half fixed, none untouched. NOT yet looked at again by the reviewer.

Each was given a test that failed before, except where said.

1. **Create PV reopened kept the old amount on the new version** — fixed. Window keyed by version (`versionKey`, `use-request-pvs.tsx`), filled in from one reading (`from` in `CreatePaymentDialog.tsx`; `CreatePaymentsDialog.tsx`, `bulk-pv.ts`); the server compares sum and payee (`createPaymentForRequests`), the database again under its lock (`payment_requests_pv_otherwise`, called by `payment_requests_attach_pv(…, p_seen, p_instead)`). Tests: `CreatePaymentDialog.test.tsx`, `RequestsHub.test.tsx`, `PaymentRequestsApp.test.tsx`, `actions.requests.test.ts`, `instead.test.ts` (words; written after), PGlite.
2. **Finance never saw Edited** — fixed. `EditedRequests.tsx` in both windows; `onStale` reads the page again.
3. **A change after a send-back was in no history** — fixed. `payment_request_before()` keeps what it was the first time it is written on; the open row (`became` NULL) becomes the edit when it goes again, or is deleted if nothing changed.
4. **A lost answer told as "nothing happened"** — fixed. `papers.ts` (`LOST`, `settle`), `ClaimPage.tsx` (`act`, `unsure`, `ask`), `kept-words.ts` (`NO_ANSWER`) in the other views.
5. **A ticked batch stuck in the other departments** — fixed. `ClaimHub.tsx`, `SendBackSheet.tsx` (`onRefused`): any refusal reads the page again.
6. **Finance's Reject and ticks by id** — fixed. `payment_request_reject(…, p_seen)`; ticks are Map key → version in `RequestsHub.tsx` and `PaymentRequestsApp.tsx`.
7. **A tick did not hold a new version of the portal** — fixed. `click-trail.ts` › `handsOver` asks `data-half-done` first; `app-update.ts` › `ticksStand` holds while one is ticked. Also: `fin-app/parts.tsx` › `Row` now carries the mark, so ticks in the phone's Approvals, Invoice and Recon hold too.
8. **An edit of only the task or campaign said nothing** — fixed. `attachedChanged`, "Something else".
9. **A typed reason lost on a refusal** — fixed.
10. **More than 50** — fixed: the first fifty of the list, "50 at once is the most".
11. **Salary accounts** — fixed, as the integrator DECIDED: an account somebody TYPED (a supplier's, another account on a claim) is whole for whoever approves; a SALARY account (HR's records, nobody typed it) is its last four for whoever has no Bank tick, the approver of any department too, and in the history's old values. The integrator said he tells the user himself. In the database: `payment_requests_json`, `payment_request_snap_read`.

## What was run

- PGlite: `validate-payment-requests-edited` 159, `validate-marketing-claim` 84, `validate-payment-requests` 77, `validate-payment-request-approval` 105. Migration run twice: same bodies.
- Vitest, in parts: `ClaimPage.test.tsx` 98 of 98; connector + Finance + claims 780; guards 329; pwa and the phone 137. ESLint 0 on the changed files. After the last two small commits only their own folders were run again (162 and 30 passed).
- CI on fdb39d0ec (two small commits before the last): **build check (the type check) green**, worker green, Unit 2/2 green, **Unit 1/2 RED on ONE test**: `src/components/mkt/space/Space.test.tsx › dragged › let go before it left its own place, it was a press` (line 335: router.push not called). This branch does not change `src/components/mkt/space`, but it does change `src/components/mkt/frame` (`Say.tsx`, `Many.tsx`, `frame.module.css`), and main's CI is green at c37b789d2 and before. So: a flake, or this branch — NOT established. SQL jobs were still running when I stopped.
- CI on 234400bae (the last commit): was running when I stopped; result not seen.
- Seen by eye on made-up data, no login, no database: both Create PV windows at 1100 and 390 wide.
- Not covered: two live sessions pressing in the same instant (PGlite has one connection).

## LEFT, in order

1. Read CI of 234400bae: `gh pr checks 1378`. If `Space.test.tsx` is red again it is not a flake: run `npx vitest run src/components/mkt/space/Space.test.tsx` on this branch and on main, and look at what `frame/` changed here. Green there: rerun it a few times on the branch before calling it a flake.
2. The same reviewer looks again at findings 1 to 6 and 11 (the integrator arranges it). Fix what comes back.
3. `git fetch`, merge origin/main if it moved (DESIGN.md's version index conflicts easily: keep both lines, higher number on top).
4. Integrator: check the "before" md5 below, dry run, apply the migration, then merge, then verify live.

## The migration, md5(prosrc) before → after

Read from production 27 Dec about 18:40 KL: all eight "before" matched.

| function | before | after |
|---|---|---|
| payment_request_save(uuid,jsonb,boolean) | 416e0e6f80987ca72920c6005d257a58 | a961fa9016aef1a60bedb5a853f28553 |
| payment_requests_json(uuid[]) | b6f9710b867fc9712dfc07f34e23de1d | 61d4461f9c4671940af10473422f10f9 |
| payment_request_approve(uuid[],jsonb) | 4a40fdcce6c55717d2a1b759387f0cff | beef6c99ced7616670b549e26d519b45 |
| payment_request_send_back → (uuid[],text,jsonb) | 416676c90d576dd65400f92f4b8243d3 | 29d39f8bb6d39642850a74f2d6144ade |
| payment_requests_attach_pv → (uuid[],uuid,jsonb,jsonb,jsonb) | d2e74bcb542d9d15f9d91aa38d2c4d46 | be5075b33253b1e574a6b6ea2e6fd03a |
| payment_request_reject → (uuid,text,jsonb) | 39ef072a1aa3465178b6f3ee372b2531 | fc113b6459ea3775ad9f9444352d65b2 |
| payment_request_object_readable(text) | c9ec8ae3fd40767d4e84327d456abf76 | 6b9de7b51f48084e38a5f3bf4b1326fc |
| payment_request_object_removable(text) | 9ca24ab193cc6f9d843d540fa131f729 | 32ce427d01989673d3e7936c67a84e1c |

New, nobody's to call: payment_request_snap 77c9d1f101a741c08903a91fd91dada7, _asks 6b22de08663ccbc8f28fbf7ee26ada93, _snap_read dbce10d32846c9e8ccb36ad86650865e, _edit_may b947136797e714727749a0c5063e82f3, _before 19031f8397cfd852e37006e0fbac715f, _unread 525fabbfdfbd711368add0bf678f270c, _not_waiting d29b630d6fbf8cd939150be2442361d3, payment_requests_pv_otherwise 9acb39d7321bed6269983fafd13035cb. New table: payment_request_edits (function-only).

The "after" values come from PGlite with LF bodies. Apply the file with LF line ends, or the md5 will not match.

## Learned, not in the code

- Decided by me, worth a word to the reviewer: a PV for another sum or payee than its requests is allowed with a tick that names both; a page that says no version (opened before the deploy) is refused only for requests that were EDITED, else answered as before; one sent back and changed before the migration is measured from its next save.
- `ClaimPage.test.tsx` whole can pass two minutes on a loaded PC and then reads "Worker exited unexpectedly": run it by `-t` in parts.
- plpgsql: a `CASE … THEN` inside `IF … THEN` needs parentheses.
- To look at the two Create PV windows without a login or the database: a throwaway route `src/app/zz-sample/` outside `(portal)` that draws `CreatePaymentDialog` / `CreatePaymentsDialog` with `initial` given and `voucherStart([parseRequest({...})])`; stop every POST; delete it with `AGENTS.md` and `.next/dev/types` before committing.
- Production's database went down twice that day (17:02 and 17:33–17:59): one page at a time, no loops.

Nothing worth keeping lies outside git; no server, browser or job of mine runs.
