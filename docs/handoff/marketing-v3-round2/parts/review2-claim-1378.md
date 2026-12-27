# PR #1378, second look (branch head 2a9f34dab; differs from 234400bae only in Space.test.tsx)

Nothing serious is left. Two small new findings; neither blocks going live.
`MIG` = `supabase/migrations/20261227213000_payment_requests_edited.sql`.

## A. The first review's findings

- **1 holds.** The window sends the versions it was filled in from; the server compares versions, sum and payee before a voucher number is taken (`src/app/(portal)/payments/actions.ts`, createPaymentForRequests); the database compares again after `FOR UPDATE` (payment_requests_attach_pv). A window from before the edit, a second window and bulk-pv all take this path. Direct call: an old `p_seen` is refused; a missing one is refused if the request was edited; the current version with the old sum or payee is refused unless `p_instead` names what is asked now. The old app's call (three named arguments) resolves to the new function (probe 6): unedited goes through as before; edited gets PT409 and the half-made voucher is voided. The account is copied from the request when it is tied (trigger payment_requests_give_voucher_payee), so never the old one.
- **2 holds.** Both Create PV windows, the list, the drawer and the phone say what was edited.
- **3 holds for losing an edit; not quite for inventing one** (new finding 1). Also: a salary claim sent back AND saved before the migration has its account nulled, so sending it again unchanged shows an invented "account" change (probe 4). Production has no rejected request now, so nothing is affected. Check again just before applying: `select count(*) from payment_requests where status = 'rejected' and updated_at > rejected_at`.
- **4 holds.** A lost answer is told as such; pressing again reuses the same edit id. (By reading, and papers.test.ts.)
- **5 holds.** Any refusal in ClaimHub or SendBackSheet reads the page again; the reason is kept.
- **6 holds.** Reject (one, several) and the ticks carry the version on desktop and phone; the database refuses an old one.
- **11 holds.** Without the Bank tick an approver gets a salary account's last four in the list, the window and both sides of the history. A typed account is whole only for its sender, for an approver of that department where a yes was asked, and for Bank holders. The connector's tools never give the number in an edit; raw reports mask `payeeAccount`, nested too.

## B. The migration: nothing blocking

- The eight "before" md5 match production as read during this review. In PGlite every swap applies, and running it twice gives the same bodies.
- Callers of the three re-made functions: the Claim pages, Finance's desktop, fin-app. mkt-app uses the same pages; the connector calls none of the three.
- Until the new app is live, the old /claims page cannot approve or send back an EDITED request (it sends no version): refused, never wrong.
- `payment_request_edits`: row security on, no policy, no grants to PUBLIC / anon / authenticated, audit_register mode `none`. It is not in permission_table_reads / _writes or the TypeScript twins; neither are its sister payment_request* tables.
- New helpers closed to PUBLIC, anon, authenticated. No money column in the new table (sums sit in jsonb, taken from numeric(15,2)). No 40001, no CURRENT_DATE.

## C. Other departments' claims, Finance's pages

Nothing found broken.

## New findings

### 1. A rename is written down as the sender's edit — certain (probes 1-3), small
- Where: MIG:404-405 (sent back, sent again). The same comparison stands at MIG:396 (edit of one that waits), where both snapshots are taken in one transaction, so a rename does not reach it.
- What: the snapshots are compared with names inside them.
- How: a request is sent back and saved without sending; then its campaign, its department or a department bearing a share is renamed; it is sent again unchanged. It is marked Edited for good under the sender's name ("Attached to: CNY sofa → Renamed", with attachedChanged false), and the approver is told "edited". The existing rename test passes because its rename comes before the first save.
- Fix: compare the snapshots without `departmentName`, `attached.name`, `attached.code`, `shares[].who` (the ids are there); let `changesOf` (src/lib/payment-requests/edits.ts) go by ids too, or a real edit beside a rename still lists the rename.

### 2. Two accounts on one voucher by a direct call — certain (probe 5), not reachable from the app
- Where: MIG:285, payment_requests_pv_otherwise. It says "one payee into one account" but compares names only.
- How: a login with Treasury · Create calls payment_requests_attach_pv itself for two requests to "Same Co" with different accounts, correct p_seen, and a PV for their sum. It goes through; the voucher carries one account (the first's) for both.
- The app is safe: payment_requests_for_pv refuses two accounts first, and the versions hold after that. The gap was there before this PR.
- Fix: also refuse when `count(DISTINCT coalesce(r.payee_account_no, '')) > 1`.

Both change function bodies: do them before the migration is applied, and update the md5 table.

## What ran

- validate-payment-requests-edited: 159 passed.
- Vitest: 624 passed (payments, claims, phone, payment-requests, papers, ClaimRead); 314 passed, 1 skipped (connector, guards, PWA).
- NOT run: ClaimPage.test.tsx; the other three payment-request / claim SQL suites; two live sessions at the same instant (reasoned from the locks only). CI's build, SQL and unit jobs were pending when I looked.
- Probe files deleted, tree clean.

## The probes

They stood on the head of validate-payment-requests-edited.mjs, up to and including the check "one from before: never edited", and use its helpers.

```js
const back = async (rid) => { await later(rid); const t = await team(rid); await as(U.josiah, HEAD); await one(BACK, [[rid], 'x', seenOf(t)]); await later(rid) }
const rename = async (t, i, name) => { await asSystem(); await q(`UPDATE public.${t} SET name = $2 WHERE id = $1`, [i, name]) }

// 1. Campaign renamed between a kept draft and sending again. Got one edit, attachedChanged false, 'CNY sofa' → 'Renamed',
//    and the notice 'A payment to approve, edited — ALI HASSAN'. Wanted: no edit.
await asSystem()
await q(`INSERT INTO public.mkt_campaigns (id, code, subsidiary_id, kind, name, starts_on, ends_on) SELECT $1, 'CMP-CAR-2612-001', s.id, 'festive', 'CNY sofa', '2026-12-29', '2027-02-05' FROM public.mkt_subsidiaries s WHERE s.code = 'CAR'`, [id(811)])
{
  const r = await sent('A', '9', { attach: { kind: 'campaign', id: id(811) } }); await back(r.id)
  await save(U.ali, PIC, r.id, again(await mine(r.id, U.ali), {}), false); await later(r.id)
  await rename('mkt_campaigns', id(811), 'Renamed')
  const x = await save(U.ali, PIC, r.id, again(await mine(r.id, U.ali), {}), true)
  console.log(x.edits.map(e => [e.attachedChanged, e.was.attached, e.now.attached]), await lastTold(U.josiah))
}

// 2. Its department renamed between. Got one edit, 'Marketing' → 'Marketing X'. Wanted: none.
{
  const r = await sent('B', '9'); await back(r.id)
  await save(U.ali, PIC, r.id, again(await mine(r.id, U.ali), {}), false); await later(r.id)
  await rename('departments', MKT, 'Marketing X')
  console.log((await save(U.ali, PIC, r.id, again(await mine(r.id, U.ali), {}), true)).edits)
  await rename('departments', MKT, 'Marketing')
}

// 3. A department bearing a share renamed between. Got one edit, who 'HR' → 'HR X'. Wanted: none.
{
  const r = await sent('C', '9', { shares: [{ party: 'department', departmentId: HR_DEPT, amount: '3' }] }); await back(r.id)
  await save(U.ali, PIC, r.id, again(await mine(r.id, U.ali), {}), false); await later(r.id)
  await rename('departments', HR_DEPT, 'HR X')
  console.log((await save(U.ali, PIC, r.id, again(await mine(r.id, U.ali), {}), true)).edits)
}

// 4. Salary claim as one sent back and saved BEFORE the migration (account nulled). Got one edit, account null → 514012340009.
//    The same without the UPDATE, saved and then sent: no edit, as it should be.
{
  const r = await spent('D', '9'); await back(r.id)
  await asSystem(); await q(`UPDATE public.payment_requests SET payee_bank = NULL, payee_account_no = NULL WHERE id = $1`, [r.id])
  console.log((await save(U.mei, PIC, r.id, again(await mine(r.id, U.mei), {}), true)).edits)
}

// 5. Direct attach: same payee, two accounts, right versions. Got 'went through', the voucher into 111122223333. Wanted: PT409.
{
  const a = await save(U.josiah, HEAD, null, payment('F', '10', ['Same Co', 'Maybank', '111122223333'], { files: [await upload(U.josiah)] }), true)
  const b = await save(U.josiah, HEAD, null, payment('G', '20', ['Same Co', 'CIMB', '999988887777'], { files: [await upload(U.josiah)] }), true)
  await asSystem(); const v = id(990)
  await q(`INSERT INTO public.payment_vouchers (id, status, voucher_no, amount, payee_name) VALUES ($1, 'draft', 'X', 30, 'Same Co')`, [v])
  const s = seenOf(await desk(a.id), await desk(b.id))
  console.log(await no(U.lee, FINANCE, 'SELECT public.payment_requests_attach_pv($1, $2, $3::jsonb, $4::jsonb)', [[a.id, b.id], v, '[]', s]))
  await asSystem(); console.log(await peek('SELECT bank, account_no FROM public.payment_voucher_payees WHERE voucher_id = $1', [v]))
}

// 6. The old app's call, three named arguments, a request never edited: 'went through', as wanted.
{
  const a = await save(U.josiah, HEAD, null, payment('H', '10', ['Old Co', 'Maybank', '111122223333'], { files: [await upload(U.josiah)] }), true)
  await asSystem(); const v = id(991)
  await q(`INSERT INTO public.payment_vouchers (id, status, voucher_no, amount, payee_name) VALUES ($1, 'draft', 'Y', 10, 'Old Co')`, [v])
  console.log(await no(U.lee, FINANCE, 'SELECT public.payment_requests_attach_pv(p_ids => $1, p_pv => $2, p_bill => $3::jsonb)', [[a.id], v, '[]']))
}
```
