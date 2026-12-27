# Claim, edited: PR #1378, report after the second look

## 1. Where it stands
Branch `feat/marketing-v3-claim`, last commit `188feee0e`, pushed. CI on that commit: see the last message.
origin/main had not moved past c37b789d2 when this was pushed. The PR's text is updated.

## 2. The findings
**The red test (Space.test.tsx): fixed**, commit `2a9f34dab`. The test paused 340 ms where useCarry ignores a click for 350 ms. The file is the same as on feat/marketing-v3-minutes. feat/marketing-v3-access changes the same lines in other words: whichever lands second conflicts there; keep either.

**New finding 1, a rename written down as the sender's edit: fixed.**
- Database: new `payment_request_asks(jsonb)` gives a snapshot without the names that are read from elsewhere. `payment_request_save` compares two snapshots through it, in both places (sent back and sent again; an edit of one that waits).
- Added by me, same cause: a person on HR's list who is renamed. Only the name is left out. Another salary account is still an edit.
- Page: `changesOf` goes by ids, so a real edit beside a rename does not list the rename. `payment_requests_json` says `samePerson` on each edit for the payee.
- Added by me: another department or company of the same name bearing the same share is now said ("another one").
- Red before, on the old migration: campaign, department, department bearing a share, and payee renamed after the first save. Also three tests in `edits.test.ts` on the old code.

**New finding 2, two accounts on one voucher by a direct call: fixed.**
- `payment_requests_attach_pv` refuses two payees or two accounts itself (PT409), with the same comparison and words as `payment_requests_for_pv`.
- It is asked of EVERY call, also one that says no version. The reviewer's suggested place (`payment_requests_pv_otherwise`) is only asked when versions are given.
- Red before: the call went through, with one account on the voucher for both.
- The app that runs now asks `payment_requests_for_pv` first, so nothing changes for it.

## 3. The migration
`supabase/migrations/20261227213000_payment_requests_edited.sql`, edited in place, NOT applied. Apply it with LF line ends, before the merge.

All eight "before" values were read from production again after this change, and all match.

| function | before | after |
|---|---|---|
| payment_request_save(uuid,jsonb,boolean) | 416e0e6f80987ca72920c6005d257a58 | **a961fa9016aef1a60bedb5a853f28553** (new) |
| payment_requests_json(uuid[]) | b6f9710b867fc9712dfc07f34e23de1d | **61d4461f9c4671940af10473422f10f9** (new) |
| payment_requests_attach_pv → (uuid[],uuid,jsonb,jsonb,jsonb) | d2e74bcb542d9d15f9d91aa38d2c4d46 | **be5075b33253b1e574a6b6ea2e6fd03a** (new) |
| payment_request_approve(uuid[],jsonb) | 4a40fdcce6c55717d2a1b759387f0cff | beef6c99ced7616670b549e26d519b45 |
| payment_request_send_back → (uuid[],text,jsonb) | 416676c90d576dd65400f92f4b8243d3 | 29d39f8bb6d39642850a74f2d6144ade |
| payment_request_reject → (uuid,text,jsonb) | 39ef072a1aa3465178b6f3ee372b2531 | fc113b6459ea3775ad9f9444352d65b2 |
| payment_request_object_readable(text) | c9ec8ae3fd40767d4e84327d456abf76 | 6b9de7b51f48084e38a5f3bf4b1326fc |
| payment_request_object_removable(text) | 9ca24ab193cc6f9d843d540fa131f729 | 32ce427d01989673d3e7936c67a84e1c |

New functions, nobody's to call:

| function | md5 |
|---|---|
| payment_request_asks (new in this round) | 6b22de08663ccbc8f28fbf7ee26ada93 |
| payment_request_snap | 77c9d1f101a741c08903a91fd91dada7 |
| payment_request_snap_read | dbce10d32846c9e8ccb36ad86650865e |
| payment_request_edit_may | b947136797e714727749a0c5063e82f3 |
| payment_request_before | 19031f8397cfd852e37006e0fbac715f |
| payment_request_unread | 525fabbfdfbd711368add0bf678f270c |
| payment_request_not_waiting | d29b630d6fbf8cd939150be2442361d3 |
| payment_requests_pv_otherwise | 9acb39d7321bed6269983fafd13035cb |

- New table: `payment_request_edits` (row security on, no policy, no grants).
- DROPS: three old signatures, each re-created at once with more arguments that have defaults: `payment_request_send_back(uuid[],text)`, `payment_requests_attach_pv(uuid[],uuid,jsonb)`, `payment_request_reject(uuid,text)`. No data is dropped.
- The swapped `payment_request_save` DELETES one kind of row when it runs: the open history row of a request that is sent again unchanged.
- No row-level policy changes. The two `payment_request_object_*` functions, which decide who opens and removes files, are swapped.
- Check just before applying: `select count(*) from payment_requests where status = 'rejected' and updated_at > rejected_at`. It was 0 when I read it. A salary claim counted there would show an invented account change when it is sent again.

## 4. For the user
Nothing new to decide. What he should already have been told: a salary account stays its last four for an approver without the Bank tick.

## 5. What ran
- PGlite: payment-requests-edited 169 (was 159; the migration runs twice in it, same bodies), marketing-claim 84, payment-requests 77, payment-request-approval 105.
- Vitest: ClaimPage.test.tsx in four parts that cover all its 98 tests; Finance, claims, phone and payment-requests 701; ClaimRead, papers, useClaimAt, payment-requests, connector, me and marketing claims 1575 (1 skipped); guards 254.
- ESLint: 0 on the changed files.
- part.mjs: no error in the changed files. In ClaimPage.test.tsx it reports only the jest-dom matchers (`toBeInTheDocument`, `toBeDisabled`), whose types its small config does not load.
- NOT run: two live sessions at the same instant (PGlite has one connection); nothing was looked at in a browser this round.

## 6. Left
Yours: dry run, apply, merge, verify live. `parts/claim.md` has the new md5 values too.
