// Local PostgreSQL regression for 20261227213000 (2026-12-27 — Claim, as the user answered it the same day): whoever decides a
// request reads the whole account it is paid into; several are approved or sent back at once, on what was read, all or none;
// one that was sent may be edited, says so for good, waits for a yes again, and is never approved, sent back or paid on a page
// that shows what it was before. The database is claim-db.mjs with 20261227070000 on it; the migration runs twice, over the
// bodies production has (md5). Two people at once: whichever of them comes first, each order. No live I/O.
import { claimDb, FINANCE, HEAD, HR_DEPT, MKT, PIC, PRINT, VENTURE } from './claim-db.mjs'
import { id, S, U } from './marketing-db.mjs'

const m = await claimDb()
const { q, one, peek, peek1, as, asSystem, check, refuses, upload, claim, payment, save } = m
await asSystem()
await m.run('20261227070000_payment_requests_attached.sql')

// ── It starts from production's bodies (md5(prosrc), read 2026-12-27 after 20261227070000) ──────────────────────────
const md5 = sig => peek1(`SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc WHERE oid = $1::regprocedure`, [sig])
const LIVE = {
  'public.payment_request_save(uuid, jsonb, boolean)': '416e0e6f80987ca72920c6005d257a58',
  'public.payment_requests_json(uuid[])': 'b6f9710b867fc9712dfc07f34e23de1d',
  'public.payment_request_approve(uuid[], jsonb)': '4a40fdcce6c55717d2a1b759387f0cff',
  'public.payment_request_send_back(uuid[], text)': '416676c90d576dd65400f92f4b8243d3',
  'public.payment_requests_attach_pv(uuid[], uuid, jsonb)': 'd2e74bcb542d9d15f9d91aa38d2c4d46',
  'public.payment_request_reject(uuid, text)': '39ef072a1aa3465178b6f3ee372b2531',
  'public.payment_request_object_readable(text)': 'c9ec8ae3fd40767d4e84327d456abf76',
  'public.payment_request_object_removable(text)': '9ca24ab193cc6f9d843d540fa131f729',
}
for (const [sig, md] of Object.entries(LIVE)) check(await md5(sig), md, `${sig} is production’s own`)
const KEPT = ['public.payment_request_cancel(uuid)', 'public.payment_requests_for_pv(uuid[])', 'public.payment_requests_for_approval()',
  'public.payment_requests_for_finance()', 'public.my_payment_requests()', 'public.payment_request_context()', 'public.payment_request_file(uuid)', 'public.payment_requests_waiting_count()',
  'public.payment_requests_follow_their_voucher()', 'public.payment_request_account(text, boolean)', 'public.payment_request_files_check(jsonb)', 'public.payment_request_file_in(uuid, jsonb)']
const kept = await Promise.all(KEPT.map(md5))

// One on its way before it, as the running app sends them.
const old = await save(U.mei, PIC, null, payment('Taxi vouchers', '80', PRINT, { files: [await upload(U.mei)] }), true)

const MIG = '20261227213000_payment_requests_edited.sql'
await asSystem()
await m.run(MIG)
const NEW = ['payment_request_save(uuid, jsonb, boolean)', 'payment_requests_json(uuid[])', 'payment_request_approve(uuid[], jsonb)', 'payment_request_send_back(uuid[], text, jsonb)', 'payment_request_reject(uuid, text, jsonb)',
  'payment_requests_attach_pv(uuid[], uuid, jsonb, jsonb, jsonb)', 'payment_request_object_readable(text)', 'payment_request_object_removable(text)']
const once = await Promise.all(NEW.map(f => md5(`public.${f}`)))
await m.run(MIG)
check(await Promise.all(NEW.map(f => md5(`public.${f}`))), once, 'run twice: the same')
check(await Promise.all(KEPT.map(md5)), kept, 'nothing else of the payment requests changed')
const may = x => [x.name, x.acl.includes('authenticated=X'), x.acl.includes('service_role=X'), /anon=X|[{,]=X/.test(x.acl)]
check((await peek(`SELECT proname AS name, proacl::text AS acl FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname IN
  ('payment_request_save', 'payment_request_approve', 'payment_request_send_back', 'payment_request_reject', 'payment_requests_attach_pv', 'payment_request_object_readable', 'payment_request_object_removable') ORDER BY 1`)).map(may),
  ['payment_request_approve', 'payment_request_object_readable', 'payment_request_object_removable', 'payment_request_reject', 'payment_request_save', 'payment_request_send_back', 'payment_requests_attach_pv'].map(n => [n, true, true, false]),
  'one of each, the signed-in’s as before')
check((await peek(`SELECT proname AS name, proacl::text AS acl FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname IN
  ('payment_requests_json', 'payment_request_snap', 'payment_request_asks', 'payment_request_snap_read', 'payment_request_edit_may', 'payment_request_unread', 'payment_request_not_waiting', 'payment_request_before', 'payment_requests_pv_otherwise') ORDER BY 1`)).map(may),
  ['payment_request_asks', 'payment_request_before', 'payment_request_edit_may', 'payment_request_not_waiting', 'payment_request_snap', 'payment_request_snap_read', 'payment_request_unread', 'payment_requests_json', 'payment_requests_pv_otherwise'].map(n => [n, false, true, false]),
  'what the others stand on is nobody’s to call')
check(await peek(`SELECT relrowsecurity AS rls, (SELECT count(*)::int FROM pg_policies WHERE tablename = 'payment_request_edits') AS policies FROM pg_class WHERE oid = 'public.payment_request_edits'::regclass`), [{ rls: true, policies: 0 }], 'the history is behind its functions')
check(await peek(`SELECT mode, area, reason IS NOT NULL AS why FROM public.audit_registered WHERE t = 'payment_request_edits'`), [{ mode: 'none', area: 'Payments', why: true }], '…and is its own record')
for (const role of ['authenticated', 'anon']) {
  await as(U.josiah, HEAD, role)
  await refuses('SELECT 1 FROM public.payment_request_edits', [], /permission denied/, `${role} reads none of it`)
}

// ── Reading one ─────────────────────────────────────────────────────────────────────────────────────────────────────
const LIST = 'SELECT public.my_payment_requests()'
const TEAM = 'SELECT public.payment_requests_for_approval()'
const mine = async (rid, user, actions = PIC) => { await as(user, actions); return (await one(LIST)).find(r => r.id === rid) }
const team = async (rid, user = U.josiah, actions = HEAD) => { await as(user, actions); return (await one(TEAM)).requests.find(r => r.id === rid) }
const desk = async (rid, actions = FINANCE) => { await as(U.lee, actions); return (await one('SELECT public.payment_requests_for_finance()')).find(r => r.id === rid) }
/** A minute goes by: this database's clock counts in thousandths, and two changes in one of them would be one version. */
const later = async (...ids) => {
  await asSystem()
  await q(`UPDATE public.payment_requests SET updated_at = updated_at - interval '1 minute', approved_at = approved_at - interval '1 minute' WHERE id = ANY ($1)`, [ids])
  await q(`UPDATE public.payment_request_edits SET edited_at = edited_at - interval '1 minute' WHERE request_id = ANY ($1)`, [ids])
}
let keys = 5000
const newKey = () => id(keys++)
/** What a window sends of a request: all of it, as it was read, with what is typed over it. */
const again = (r, over = {}) => ({
  kind: r.kind, ...(r.kind === 'claim' ? { payTo: { salary: true } } : { supplier: { name: r.payeeName, bank: r.payeeBank, accountNo: r.payeeAccount } }),
  items: r.items.map(i => ({ description: i.description, amount: String(i.amount) })),
  shares: r.shares.map(s => ({ party: s.party, ...(s.party === 'company' ? { companyId: s.companyId } : { departmentId: s.departmentId }), amount: s.percent == null ? String(s.amount) : '', ...(s.percent == null ? {} : { percent: String(s.percent) }) })),
  files: r.files.map(f => ({ path: f.path, name: f.name, contentType: f.contentType, size: f.size })), filesAll: true, removeFiles: [],
  attach: r.attached ? { kind: r.attached.kind, id: r.attached.id } : r.unattached ? { kind: 'none' } : null, id: r.id, seen: r.updatedAt, ...over,
})
const line = (description, amount) => ({ items: [{ description, amount: String(amount) }] })
/** Edited by whoever sent it, on the version `r` is. */
const edit = (r, user, over, actions = PIC) => save(user, actions, r.id, again(r, { edit: newKey(), ...over }), true)
/** Refused: its SQLSTATE and its words. */
const no = async (user, actions, text, params) => {
  await as(user, actions)
  try { await q(text, params) } catch (e) { return [e.code, e.message] }
  return ['went through', '']
}
const editNo = (r, user, over, actions = PIC) => no(user, actions, 'SELECT public.payment_request_save($1, $2::jsonb, true)', [r.id, JSON.stringify(again(r, { edit: newKey(), ...over }))])
const YES = 'SELECT public.payment_request_approve($1, $2::jsonb)'
const BACK = 'SELECT public.payment_request_send_back($1, $2, $3::jsonb)'
const seenOf = (...rs) => JSON.stringify(Object.fromEntries(rs.map(r => [r.id, r.updatedAt])))
const yes = async (...rs) => { await as(U.josiah, HEAD); return one(YES, [rs.map(r => r.id), seenOf(...rs)]) }
const told = (user, title) => peek1(`SELECT count(*)::int FROM public.app_notifications WHERE user_id = $1 AND title = $2`, [user, title])
const lastTold = async user => (await peek(`SELECT title, body FROM public.app_notifications WHERE user_id = $1 ORDER BY created_at DESC, id LIMIT 1`, [user]))[0]
const sent = async (what, amount, more = {}, who = U.ali, to = PRINT) => save(who, PIC, null, payment(what, amount, to, { files: [await upload(who, `${what}.pdf`)], attach: { kind: 'none' }, ...more }), true)
const spent = async (what, amount, more = {}, who = U.mei) => save(who, PIC, null, claim(what, amount, { files: [await upload(who, `${what}.pdf`)], attach: { kind: 'none' }, ...more }), true)

check([(await team(old.id)).edits, (await mine(old.id, U.mei)).edits], [[], []], 'one from before: never edited')

// ── 7 · "看到整个号码比较好": whoever decides it, and whoever sent it ───────────────────────────────────────────────
{
  const r = await sent('Backdrop print', '1425')
  const no4 = '8001234567'
  check([(await mine(r.id, U.ali)).payeeAccount, (await team(r.id)).payeeAccount], [no4, no4], 'whoever sent it, and whoever is asked for the yes: whole')
  const LOOKS = ['claims.view:own', 'claims.view:dept', 'claims.create:own']
  check((await team(r.id, U.siti, LOOKS)).payeeAccount, '•••• 4567', 'a colleague who reads the department’s and decides nothing: its last four')
  await yes(await team(r.id))
  check([(await team(r.id)).payeeAccount, (await desk(r.id)).payeeAccount, (await desk(r.id, [...FINANCE, 'see.bank'])).payeeAccount], [no4, '•••• 4567', no4],
    'approved, they read what they approved; Finance reads it as ever: whole with the Bank tick, else its last four')
  // Another manager's own went straight to Finance: nobody was asked, nobody decides it.
  await asSystem()
  await q(`UPDATE public.hr_staff_costs SET title_id = $2, bank_name = 'RHB Bank', bank_account_no = '2 1234 5678901' WHERE id = $1`, [S.siti, id(301)])
  const other = await save(U.siti, HEAD, null, payment('Hall deposit', '900', ['Hall Sdn Bhd', 'Maybank', '514099887766'], { files: [await upload(U.siti)] }), true)
  check([other.status, other.needsApproval, (await team(other.id)).payeeAccount, (await mine(other.id, U.siti, HEAD)).payeeAccount], ['with_finance', false, '•••• 7766', '514099887766'], 'what nobody was asked for shows its last four to a fellow manager')
  await asSystem()
  await q(`UPDATE public.hr_staff_costs SET title_id = $2, bank_name = NULL, bank_account_no = NULL WHERE id = $1`, [S.siti, id(303)])
  // Into another account, typed on the claim: as a supplier's. Into a salary account: nobody typed it, it comes from HR's records —
  // whose it is reads it, whoever decides its last four, and whoever picked a colleague none of it.
  const own = await spent('Parking', '12')
  const forJosiah = await spent('Dinner Josiah paid', '60', { payTo: { salary: true, staffId: S.josiah } })
  const typed = await spent('Parking, hall 4', '14', { payTo: { salary: false, bank: 'RHB Bank', accountNo: '2140 0098 7766' } })
  check([(await mine(typed.id, U.mei)).payeeAccount, (await team(typed.id)).payeeAccount], ['214000987766', '214000987766'], 'a claim into an account that was typed: whole, for whoever typed it and whoever decides it')
  check([(await mine(own.id, U.mei)).payeeAccount, (await team(own.id)).payeeAccount, (await team(own.id)).payeeBank], ['514012340009', '•••• 0009', 'Maybank'], 'a claim into one’s salary account: whole for whose it is, its last four for whoever decides it')
  check([(await mine(forJosiah.id, U.mei)).payeeAccount, (await mine(forJosiah.id, U.mei)).payeeBank, (await team(forJosiah.id)).payeeAccount], [null, null, '•••• 1187'], 'a colleague’s salary account: nothing for whoever picked them, the last four for whoever decides it')
  check([(await team(own.id, U.josiah, [...HEAD, 'see.bank'])).payeeAccount, (await team(forJosiah.id, U.josiah, [...HEAD, 'see.bank'])).payeeAccount], ['514012340009', '80091187'], '…and whole for whoever holds the Bank tick')
  // …in what it was before, too.
  await later(own.id)
  const moved = await edit(await mine(own.id, U.mei), U.mei, { payTo: { salary: true, staffId: S.josiah } })
  check([moved.edits[0].was.payeeAccount, moved.edits[0].now.payeeAccount, moved.edits[0].now.payeeBank, moved.edits[0].accountChanged], ['514012340009', null, null, true], 'whoever edited it: their own number, not the colleague’s — but that it is another one')
  const seen = (await team(own.id)).edits[0]
  check([seen.was.payeeAccount, seen.now.payeeAccount, 'payeeStaffId' in seen.was], ['•••• 0009', '•••• 1187', false], 'whoever decides it: the last four of both, in what it was before too')
  const banked = (await team(own.id, U.josiah, [...HEAD, 'see.bank'])).edits[0]
  check([banked.was.payeeAccount, banked.now.payeeAccount], ['514012340009', '80091187'], '…whole with the Bank tick')
  await later(typed.id)
  await edit(await mine(typed.id, U.mei), U.mei, { payTo: { salary: true } })
  const from = (await team(typed.id)).edits[0]
  check([from.was.payeeAccount, from.now.payeeAccount], ['214000987766', '•••• 0009'], 'from an account that was typed to the salary account: each by its own rule')
  check((await team(own.id, U.siti, LOOKS)).edits[0].was.payeeAccount, '•••• 0009', 'whoever only looks: the last four of what it was')
  await yes(await team(own.id), await team(forJosiah.id), await team(typed.id), await team(old.id))
}

// ── 8 · "可以加回来": several at once, on what was read, all or none, and what is refused by its name ────────────────
{
  const [a, b, c] = [await sent('Banner', '560'), await sent('Flyer print', '320'), await spent('Taxi to the hall', '18.50')]
  await later(a.id, b.id, c.id)
  const read = [await team(a.id), await team(b.id), await team(c.id)]
  const stand = async () => (await peek(`SELECT status FROM public.payment_requests WHERE id = ANY ($1) ORDER BY total DESC`, [[a.id, b.id, c.id]])).map(x => x.status)
  // One of them is edited between the reading and the yes.
  const flyer = await edit(await mine(b.id, U.ali), U.ali, line('Flyer print', '420'))
  check(await no(U.josiah, HEAD, YES, [read.map(r => r.id), seenOf(...read)]), ['PT409', `Flyer print (${b.requestNo}) was changed since you opened it. Please read it again.`], 'edited since the page was read: named')
  check(await stand(), ['pending_approval', 'pending_approval', 'pending_approval'], '…and none of the three is approved')
  check(await no(U.josiah, HEAD, BACK, [read.map(r => r.id), 'Which fair?', seenOf(...read)]), ['PT409', `Flyer print (${b.requestNo}) was changed since you opened it. Please read it again.`], 'the same for sending them back')
  await edit(await mine(c.id, U.mei), U.mei, line('Taxi to the hall', '19.50'))
  check((await no(U.josiah, HEAD, YES, [read.map(r => r.id), seenOf(...read)]))[1], `Flyer print (${b.requestNo}), Taxi to the hall (${c.requestNo}) were changed since you opened them. Please read them again.`, 'two of them: both named')
  check((await no(U.josiah, HEAD, YES, [[b.id], seenOf(read[1])]))[1], 'It was changed since you opened it. Please read it again.', 'one alone, its window open: it')
  // Read again: all three.
  const now = [await team(a.id), await team(b.id), await team(c.id)]
  check([now[1].total, now[1].edits.length, now[1].updatedAt === flyer.updatedAt], [420, 1, true], 'read again: what it is now')
  // One was cancelled, one was sent back meanwhile, one is another department's.
  await as(U.ali, PIC)
  await one('SELECT public.payment_request_cancel($1)', [a.id])
  check(await no(U.josiah, HEAD, YES, [now.map(r => r.id), seenOf(...now)]), ['P0001', `Banner (${a.requestNo}) is no longer waiting for your approval.`], 'cancelled meanwhile: named')
  await as(U.josiah, HEAD)
  check(await one(BACK, [[b.id, c.id], '  Which fair is it for? ', seenOf(now[1], now[2])]), 2, 'two sent back with one reason')
  check([(await mine(b.id, U.ali)).rejectReason, (await mine(c.id, U.mei)).rejectReason], ['Which fair is it for?', 'Which fair is it for?'], '…each has it')
  check([await told(U.ali, 'Sent back by SIA JOSIAH — fix it and send it again'), await told(U.mei, 'Sent back by SIA JOSIAH — fix it and send it again')], [1, 1], '…and whoever sent each is told')
  check((await no(U.josiah, HEAD, YES, [now.map(r => r.id), seenOf(...now)]))[1], `Banner (${a.requestNo}), Flyer print (${b.requestNo}), Taxi to the hall (${c.requestNo}) are no longer waiting for your approval.`, 'three gone: named')
  await asSystem()
  const hers = await save(U.lee, ['claims.view:own', 'claims.create:own'], null, claim('Stapler', '5'))
  check((await no(U.josiah, HEAD, YES, [[hers.id], '{}']))[1], 'A request is no longer waiting for your approval — reload and try again.', 'another department’s is told nothing of')
  // One's own is nobody's to approve oneself; it takes the others down with it.
  const [x, y] = [await sent('Standee', '75'), await sent('Tape', '9')]
  await asSystem()
  await q(`UPDATE public.payment_requests SET requester_id = $2 WHERE id = $1`, [y.id, U.josiah])
  const two = [await team(x.id), await team(y.id)]
  check((await no(U.josiah, HEAD, YES, [two.map(r => r.id), seenOf(...two)]))[1], `Tape (${y.requestNo}) is no longer waiting for your approval.`, 'one’s own among them: not one’s to approve')
  await asSystem()
  await q(`UPDATE public.payment_requests SET requester_id = $2 WHERE id = $1`, [y.id, U.ali])
  check([await yes(await team(x.id), await team(y.id)), (await team(x.id)).status, (await team(y.id)).status], [2, 'with_finance', 'with_finance'], 'several, all as they were read: approved at once')
  check(await told(U.ali, 'Approved by SIA JOSIAH — with Finance now') >= 2, true, '…each sender told')
  // The running app, and the pages that say no version.
  const plain = await sent('Glue', '3')
  await as(U.josiah, HEAD)
  check(await one('SELECT public.payment_request_send_back($1, $2)', [[plain.id], 'Which?']), 1, 'a page that says no version sends back as before')
  const g = await save(U.ali, PIC, plain.id, again(await mine(plain.id, U.ali)), true)
  await as(U.josiah, HEAD)
  check([g.edits, await one('SELECT public.payment_request_approve($1)', [[plain.id]])], [[], 1], '…and approves as before what was sent back and sent again as it was: that is no edit')
}

// ── 9 · Edited while it waits ───────────────────────────────────────────────────────────────────────────────────────
const booth = await sent('Backdrop print, 50% deposit', '1425')
{
  await later(booth.id)
  const [before, his] = [await mine(booth.id, U.ali), await team(booth.id)]
  const e = newKey()
  const now = await edit(before, U.ali, { edit: e, ...line('Backdrop print, 60% deposit', '1710') })
  check([now.status, now.requestNo, now.submittedAt, now.total, now.needsApproval], ['pending_approval', booth.requestNo, booth.submittedAt, 1710, true], 'it goes on waiting, under its number, from the day it was sent')
  check(now.edits.map(x => [x.id, x.byName, x.approvedAt, x.was.total, x.now.total, x.was.items[0].description, x.now.items[0].description, x.accountChanged]),
    [[e, 'ALI HASSAN', null, 1425, 1710, 'Backdrop print, 50% deposit', 'Backdrop print, 60% deposit', false]], 'and says who, what it was and what it is')
  check((await team(booth.id)).edits.length, 1, '…to whoever is asked for the yes')
  check(await lastTold(U.josiah), { title: 'A payment was edited — ALI HASSAN', body: 'RM 1,425.00 → RM 1,710.00 · Backdrop print, 60% deposit' }, 'who is told, for they were waiting on it')
  check(await peek(`SELECT edited_by, from_status, approved_by FROM public.payment_request_edits WHERE id = $1`, [e]), [{ edited_by: U.ali, from_status: 'pending_approval', approved_by: null }], 'kept with the login that did it')
  // The page that was open: its yes, its no.
  check(await no(U.josiah, HEAD, YES, [[booth.id], seenOf(his)]), ['PT409', 'It was changed since you opened it. Please read it again.'], 'the yes to what it was is not taken for what it is')
  check((await no(U.josiah, HEAD, 'SELECT public.payment_request_approve($1)', [[booth.id]]))[0], 'PT409', '…nor one that does not say which it read: every other view’s page, an old tab')
  check((await no(U.josiah, HEAD, 'SELECT public.payment_request_send_back($1, $2)', [[booth.id], 'Which size?']))[0], 'PT409', '…nor is it sent back unread')
  check((await team(booth.id)).status, 'pending_approval', 'it waits still')
}

// ── A yes and an edit in the same second: the yes stands ────────────────────────────────────────────────────────────
{
  await later(booth.id)
  const open = await mine(booth.id, U.ali)
  await yes(await team(booth.id))
  check((await desk(booth.id)).edits.length, 1, 'Finance has it, and sees that it was edited')
  check(await editNo(open, U.ali, line('Backdrop print, 60% deposit', '9999')), ['PT409', 'Sia Josiah approved it meanwhile.'], 'an edit of what it was before the yes: it loses, and says to whom')
  const still = await mine(booth.id, U.ali)
  check([still.status, still.total, still.edits.length, still.approvedByName], ['with_finance', 1710, 1, 'Sia Josiah'], 'nothing of it went in')

  // Read as approved, edited on purpose: the money approved is not that money any more.
  await later(booth.id)
  const his = await team(booth.id)
  const back = await edit(await mine(booth.id, U.ali), U.ali, { supplier: { name: 'Bright Print', bank: 'Maybank', accountNo: '1111 2222-3333' } })
  check([back.status, back.approvedAt, back.approvedByName, back.payeeAccount, back.submittedAt], ['pending_approval', null, null, '111122223333', booth.submittedAt], 'it needs a yes again: the one it had was for another account')
  check(back.edits.map(x => [x.approvedByName, !!x.approvedAt, x.was.payeeAccount, x.now.payeeAccount, x.accountChanged]), [[null, false, '8001234567', '8001234567', false], ['Sia Josiah', true, '8001234567', '111122223333', true]], '…whose it was is kept')
  check(await lastTold(U.josiah), { title: 'A payment to approve again, edited — ALI HASSAN', body: 'RM 1,710.00 · Backdrop print, 60% deposit' }, 'whoever approved it is asked again')
  check(await desk(booth.id), undefined, 'Finance sees it leave')
  check((await no(U.josiah, HEAD, YES, [[booth.id], seenOf(his)]))[0], 'PT409', 'the page it was approved on says yes to nothing now')
  await yes(await team(booth.id))
  check([(await desk(booth.id)).status, (await desk(booth.id)).edits.length], ['with_finance', 2], '…and come back, edited')
}

// ── What a window sends when it is not alone, or when its answer was lost ───────────────────────────────────────────
{
  const r = await sent('Props', '200')
  await later(r.id)
  const [desktop, laptop] = [await mine(r.id, U.ali), await mine(r.id, U.ali)]
  const e = newKey()
  await edit(desktop, U.ali, { edit: e, ...line('Props', '250') })
  check(await editNo(laptop, U.ali, line('Props', '300')), ['PT409', 'It was changed somewhere else since you opened it.'], 'edited on another computer: refused, and what stands there stays')
  // The answer to the first was lost: the same press again, and once more with something else typed since.
  const same = await save(U.ali, PIC, r.id, again(desktop, { edit: e, ...line('Props', '250') }), true)
  const other = await save(U.ali, PIC, r.id, again(desktop, { edit: e, ...line('Props', '999') }), true)
  check([same.already, same.total, same.edits.length, other.already, other.total, other.edits.length], [true, 250, 1, true, 250, 1], 'pressed again after its answer was lost: it went in once, and nothing typed since is taken for sent')
  check(await peek1(`SELECT count(*)::int FROM public.payment_request_edits WHERE request_id = $1`, [r.id]), 1, 'one edit')
  // Not said to be an edit, or not whole: nothing goes in.
  const now = await mine(r.id, U.ali)
  for (const [what, over, submit] of [['one that does not say it is an edit', { edit: undefined }, true], ['one that does not say on which version', { seen: undefined }, true], ['one that is only kept', {}, false], ['an edit with no id of its own', { edit: 'yes' }, true]]) {
    const got = await save(U.ali, PIC, r.id, again(now, { edit: newKey(), ...line('Props', '1'), ...over }), submit)
    check([got.already, got.total, got.updatedAt], [true, 250, now.updatedAt], `${what}: answered as it stands`)
  }
  check(await editNo(now, U.mei, line('Props', '1')), ['42501', 'Request not found.'], 'somebody else’s')
  check(await no(U.ali, PIC, 'SELECT public.payment_request_save(NULL, $1::jsonb, true)', [JSON.stringify(again(now, { id: newKey(), edit: newKey() }))]), ['42501', 'Request not found.'], 'an edit of nothing makes nothing')
  // Sent back while it was being edited: what is typed is the fix, once it is read.
  await as(U.josiah, HEAD)
  await one(BACK, [[r.id], 'Whose props?', seenOf(await team(r.id))])
  check(await editNo(now, U.ali, line('Props', '260')), ['PT409', 'Sia Josiah sent it back meanwhile.'], 'sent back meanwhile: said, by whom')
  const back = await mine(r.id, U.ali)
  const fixed = await save(U.ali, PIC, r.id, again(back, line('Props for the fair', '260')), true)
  check([fixed.status, fixed.total, fixed.edits.map(x => [x.was.total, x.now.total])], ['pending_approval', 260, [[200, 250], [250, 260]]], 'fixed and sent again, as ever: what it was changed to since it came back is its second edit')
  // Cancelled meanwhile.
  await as(U.ali, PIC)
  await one('SELECT public.payment_request_cancel($1)', [r.id])
  const off = await save(U.ali, PIC, r.id, again(fixed, { edit: newKey(), ...line('Props', '1') }), true)
  check([off.already, off.status, off.total], [true, 'cancelled', 260], 'cancelled meanwhile: answered as it stands')
}

// ── Edited to nothing, a file short, a split that no longer adds up: refused whole ──────────────────────────────────
{
  const r = await sent('Stage', '100', { shares: [{ party: 'department', departmentId: HR_DEPT, amount: '60' }, { party: 'department', departmentId: VENTURE, amount: '10' }] })
  await later(r.id)
  const was = await mine(r.id, U.ali)
  const bad = async (over, pattern, what) => {
    const got = await editNo(was, U.ali, over)
    check([pattern.test(got[1]), got[0]], [true, '22023'], `${what} (${got[1]})`)
  }
  await bad({ items: [] }, /at least one item/, 'to nothing')
  await bad(line('Stage', '0'), /its words and an amount/, 'to no amount')
  await bad({ files: [] }, /Add the receipts/, 'its only invoice taken off')
  await bad({ supplier: { name: '', bank: 'CIMB Bank', accountNo: '8001234567' } }, /supplier.s name/, 'paid to nobody')
  await bad({ supplier: { name: 'Bright Print', bank: 'CIMB Bank', accountNo: '' } }, /account number to pay into/, 'into no account')
  await bad(line('Stage', '50'), /The shares come to RM 70\.00 — more than the RM 50\.00 total/, 'a split over the new total')
  await bad({ shares: [{ party: 'department', departmentId: HR_DEPT, amount: '', percent: '80' }, { party: 'department', departmentId: VENTURE, amount: '', percent: '30' }] }, /110 percent/, 'percents over a hundred')
  await bad({}, /^Nothing was changed\.$/, 'to itself')
  check(await mine(r.id, U.ali), was, 'after all of them it is what it was, its version too')
  check(await peek1(`SELECT count(*)::int FROM public.payment_request_edits WHERE request_id = $1`, [r.id]), 0, '…and was never edited')
  // A split that does: in percent it follows the new total; what stays with the department is worked out again.
  const split = await edit(was, U.ali, { ...line('Stage and lights', '80'), shares: [{ party: 'department', departmentId: HR_DEPT, amount: '', percent: '33.33' }] })
  check(split.shares.map(s => [s.departmentName, s.amount, s.percent]), [['HR', 26.66, 33.33]], 'a split by percent, on the new total')
  check([split.edits[0].was.shares.map(s => [s.who, s.amount, s.percent]), split.edits[0].now.shares.map(s => [s.who, s.amount, s.percent])], [[['HR', 60, null], ['Venture', 10, null]], [['HR', 26.66, 33.33]]], 'who bore it, and who does')
  await later(r.id)
  const heads = await edit(await mine(r.id, U.ali), U.ali, { shares: [], byHeadcount: true })
  check([heads.byHeadcount, heads.edits[1].was.byHeadcount, heads.edits[1].now.byHeadcount, heads.edits[1].now.shares], [true, false, true, []], 'by headcount: Finance splits it')
}

// ── A file taken off can still be opened, and only by whoever reads the request ─────────────────────────────────────
{
  const r = await sent('Standee print', '75')
  await later(r.id)
  const [first] = r.files
  const right = await upload(U.ali, 'BP-1190.pdf')
  const now = await edit(await mine(r.id, U.ali), U.ali, { files: [right] })
  check([now.files.map(f => f.name), now.edits[0].was.files.map(f => f.name), now.edits[0].now.files.map(f => f.name)], [['BP-1190.pdf'], ['Standee print.pdf'], ['BP-1190.pdf']], 'another invoice, and which it was')
  const reads = async (user, actions, path) => { await as(user, actions); return [await one('SELECT public.payment_request_object_readable($1)', [path]), await one(`SELECT count(*)::int FROM public.file_objects WHERE name = $1`, [path])] }
  check([await reads(U.josiah, HEAD, first.path), await reads(U.lee, FINANCE, first.path)], [[true, 1], [true, 1]], 'whoever decides it, and Finance, open the one it was')
  check([await reads(U.siti, PIC, first.path), await reads(U.siti, ['claims.view:own', 'claims.create:own'], right.path)], [[false, 0], [false, 0]], 'a colleague who does not read the request opens neither')
  await as(U.ali, PIC)
  check([await one('SELECT public.payment_request_object_removable($1)', [first.path]), await one('SELECT public.payment_request_object_readable($1)', [first.path])], [false, true], 'whoever put it there may not take it out of the bucket: it is part of what was edited')
  const loose = await upload(U.ali, 'Loose.pdf')
  await as(U.ali, PIC)
  check(await one('SELECT public.payment_request_object_removable($1)', [loose.path]), true, 'one that is on nothing goes as before')
  // Fixed later, the ordinary way: what the edit names stays.
  await as(U.josiah, HEAD)
  await one(BACK, [[r.id], 'The December one', seenOf(await team(r.id))])
  await save(U.ali, PIC, r.id, again(await mine(r.id, U.ali), { files: [await upload(U.ali, 'December.pdf')] }), true)
  check([await reads(U.josiah, HEAD, right.path), await reads(U.josiah, HEAD, first.path)], [[true, 1], [true, 1]], 'and so does the one it was edited to')
  await as(U.ali, PIC)
  await one('SELECT public.payment_request_cancel($1)', [r.id])
  check(await reads(U.josiah, HEAD, first.path), [false, 0], 'cancelled, it is its sender’s alone')
}

// ── Finance pays what it read ───────────────────────────────────────────────────────────────────────────────────────
{
  const PV = 'SELECT public.payment_requests_attach_pv($1, $2, $3::jsonb, $4::jsonb)'
  let n = 960
  const voucher = async (amount, payee = 'Van Man') => { await asSystem(); const v = id(n++); await q(`INSERT INTO public.payment_vouchers (id, status, voucher_no, amount, payee_name) VALUES ($1, 'draft', $2, $3, $4)`, [v, `HV-PV-${n}`, amount, payee]); return v }
  // The manager's own needs no yes: edited, it stays with Finance — and says so.
  const own = await save(U.josiah, HEAD, null, payment('Hall visit, van', '124.60', ['Van Man', 'Maybank', '514000001111'], { files: [await upload(U.josiah)] }), true)
  await later(own.id)
  const opened = await desk(own.id)
  const now = await edit(await mine(own.id, U.josiah, HEAD), U.josiah, line('Hall visit, van and toll', '144.60'), HEAD)
  check([now.status, now.needsApproval, (await desk(own.id)).total, (await desk(own.id)).edits.length, (await desk(own.id)).edits[0].now.payeeAccount], ['with_finance', false, 144.6, 1, '•••• 1111'], 'it stays with Finance, edited, the accounts in it as Finance reads them')
  const pv = await voucher(244.6)
  check(await no(U.lee, FINANCE, PV, [[own.id], pv, '[]', seenOf(opened)]), ['PT409', 'It was changed since you opened it. Please read it again.'], 'a voucher filled in from what it was does not take it')
  check((await no(U.lee, FINANCE, 'SELECT public.payment_requests_attach_pv($1, $2, $3::jsonb)', [[own.id], pv, '[]']))[0], 'PT409', '…nor one that does not say what it was filled in from')
  check([(await desk(own.id)).status, (await desk(own.id)).pvId], ['with_finance', null], 'it is on no voucher')
  // Two on one voucher, one of them edited since: neither.
  const more = await save(U.josiah, HEAD, null, payment('Van, second day', '100', ['Van Man', 'Maybank', '514000001111'], { files: [await upload(U.josiah)] }), true)
  check((await no(U.lee, FINANCE, PV, [[own.id, more.id], pv, '[]', seenOf(opened, await desk(more.id))]))[1], `Hall visit, van and toll (${own.requestNo}) was changed since you opened it. Please read it again.`, 'two for one voucher: which of them, by its name')
  check((await desk(more.id)).pvId, null, '…and the other waits too')
  await as(U.lee, FINANCE)
  await one(PV, [[own.id, more.id], pv, '[]', seenOf(await desk(own.id), await desk(more.id))])
  const on = await mine(own.id, U.josiah, HEAD)
  check([on.status, on.pvId, on.edits.length], ['in_pv', pv, 1], 'as it was read: on its voucher')
  check(await editNo(on, U.josiah, line('Van', '1'), HEAD), ['22023', 'Finance has made its payment voucher — it can no longer be changed.'], 'in a voucher: no edit')
  await asSystem()
  await q(`UPDATE public.payment_vouchers SET status = 'paid' WHERE id = $1`, [pv])
  check((await editNo(await mine(own.id, U.josiah, HEAD), U.josiah, line('Van', '1'), HEAD))[0], '22023', 'paid: none either')
  await as(U.lee, FINANCE)
  const plain = await save(U.josiah, HEAD, null, payment('Tolls', '20', ['Van Man', 'Maybank', '514000001111'], { files: [await upload(U.josiah)] }), true)
  await as(U.lee, FINANCE)
  await one('SELECT public.payment_requests_attach_pv($1, $2, $3::jsonb)', [[plain.id], await voucher(21.5, 'Van Man Sdn Bhd').then(async v => { await as(U.lee, FINANCE); return v }), '[]'])
  check((await mine(plain.id, U.josiah, HEAD)).status, 'in_pv', 'one that was never edited goes on a voucher from the running app as before')

  // A voucher voided: it waits again, and may be edited — unless a share of it is billed back already.
  const CAR = id(101)
  const billed = await save(U.josiah, HEAD, null, payment('Lights', '300', ['Van Man', 'Maybank', '514000001111'], { files: [await upload(U.josiah)], shares: [{ party: 'company', companyId: CAR, amount: '120' }] }), true)
  const pv2 = await voucher(300)
  await q(`INSERT INTO public.payment_voucher_sources (voucher_id, pool, account_code, amount) VALUES ($1, 'dept_pool_marketing', '6010', 300)`, [pv2])
  await as(U.lee, FINANCE)
  await one(PV, [[billed.id], pv2, JSON.stringify([{ share: billed.shares[0].id, billBack: true, category: '6010' }]), seenOf(await desk(billed.id))])
  await asSystem()
  await q(`UPDATE public.payment_vouchers SET status = 'voided' WHERE id = $1`, [pv2])
  await later(billed.id)
  const waits = await mine(billed.id, U.josiah, HEAD)
  check([waits.status, waits.pvId, waits.shares[0].invoiceStatus], ['with_finance', null, 'draft'], 'its voucher voided, its invoice not')
  check((await editNo(waits, U.josiah, line('Lights', '280'), HEAD)), ['22023', 'A share of it is billed back already (HV-INV-X) — ask Finance to void that first.'], 'a share billed back already would lose its invoice')
  await asSystem()
  await q(`UPDATE public.invoices SET status = 'voided' WHERE id = $1`, [waits.shares[0].invoiceId])
  const lit = await edit(waits, U.josiah, line('Lights', '280'), HEAD)
  check([lit.status, lit.total, lit.shares.map(s => [s.companyName, s.amount, s.invoiceId, s.billBack])], ['with_finance', 280, [['Carres', 120, null, null]]], 'once that is void it may: its share is asked afresh')
}

// ── What it was for, and an account nobody paid before ──────────────────────────────────────────────────────────────
{
  await asSystem()
  await q(`INSERT INTO public.mkt_campaigns (id, code, subsidiary_id, kind, name, starts_on, ends_on) SELECT $1, 'CMP-CAR-2612-001', s.id, 'festive', 'CNY sofa', '2026-12-29', '2027-02-05' FROM public.mkt_subsidiaries s WHERE s.code = 'CAR'`, [id(811)])
  const r = await sent('Banner, hall 3', '88', {}, U.ali, ['Kapas Props', 'CIMB Bank', '5142009877'])
  await later(r.id)
  await edit(await mine(r.id, U.ali), U.ali, { attach: { kind: 'campaign', id: id(811) } })
  const [his, fin] = [(await team(r.id)).edits[0], null]
  check([his.was.attached, his.was.unattached, his.now.attached], [null, true, { kind: 'campaign', id: id(811), code: 'CMP-CAR-2612-001', name: 'CNY sofa' }], 'from None to a campaign')
  await yes(await team(r.id))
  const theirs = (await desk(r.id)).edits[0]
  check([fin, theirs.now.attached, theirs.was.unattached, theirs.attachedChanged, his.attachedChanged], [null, null, false, true, true], 'what it is attached to is Marketing’s: Finance is told that it is another, not which')
  // Another request paid the same payee since; edited to an account that was not it, it says so — though it was sent first.
  const next = await sent('Banner, hall 4', '90', {}, U.mei, ['Kapas Props', 'CIMB Bank', '5142009877'])
  check((await team(r.id)).accountMoved, false, 'the account it was paid into last')
  await later(r.id)
  await edit(await mine(r.id, U.ali), U.ali, { supplier: { name: 'Kapas Props', bank: 'CIMB Bank', accountNo: '5142009888' } })
  check([(await team(r.id)).accountMoved, (await team(next.id)).accountMoved], [true, true], 'edited to another one: said, for it and for the one after it')
  // Sent back after that and sent again with the account it had: it is measured from then.
  await as(U.josiah, HEAD)
  await one(BACK, [[r.id], 'Into which account?', seenOf(await team(r.id))])
  await save(U.ali, PIC, r.id, again(await mine(r.id, U.ali), { supplier: { name: 'Kapas Props', bank: 'CIMB Bank', accountNo: '5142009877' } }), true)
  check((await team(r.id)).accountMoved, false, 'put right: not any more')
  // One digit in the middle: to whoever sees the last four alone it reads the same, and is said to be another.
  await later(r.id)
  await edit(await mine(r.id, U.ali), U.ali, { supplier: { name: 'Kapas Props', bank: 'CIMB Bank', accountNo: '5143009877' } })
  const near = (await team(r.id, U.siti, ['claims.view:own', 'claims.view:dept'])).edits.at(-1)
  check([near.was.payeeAccount, near.now.payeeAccount, near.accountChanged], ['•••• 9877', '•••• 9877', true], 'two accounts with the same last four are two')
}

// ── A claim that should have been a payment, and nobody left to ask ─────────────────────────────────────────────────
{
  const r = await spent('Printer ink', '45')
  await later(r.id)
  const now = await edit(await mine(r.id, U.mei), U.mei, { kind: 'direct_pay', payTo: undefined, supplier: { name: 'Ink Shop', bank: 'Maybank', accountNo: '514055556666' } })
  check([now.kind, now.payeeName, now.payeeAccount, now.edits[0].was.kind, now.edits[0].was.payToSalary, now.edits[0].now.kind], ['direct_pay', 'Ink Shop', '514055556666', 'claim', true, 'direct_pay'], 'from a claim to a payment')
  // Its only approver has left: as one sent now, it goes to Finance — and Finance sees what it was.
  await asSystem()
  await q(`UPDATE public.hr_staff_costs SET status = 'resigned' WHERE id = $1`, [S.josiah])
  await later(r.id)
  const on = await edit(await mine(r.id, U.mei), U.mei, line('Printer ink, black', '40'))
  check([on.status, on.needsApproval, (await desk(r.id)).edits.length], ['with_finance', false, 2], 'nobody left to ask: straight to Finance, edited')
  await asSystem()
  await q(`UPDATE public.hr_staff_costs SET status = 'active' WHERE id = $1`, [S.josiah])
  await later(r.id)
  const asked = await edit(await mine(r.id, U.mei), U.mei, line('Printer ink, black', '41'))
  check([asked.status, asked.needsApproval, asked.edits.at(-1).approvedAt], ['pending_approval', true, null], 'somebody to ask again: asked, though it never had a yes')
  check(await lastTold(U.josiah), { title: 'A payment to approve, edited — MEI LING TAN', body: 'RM 40.00 → RM 41.00 · Printer ink, black' }, '…and not told that they said one')
}

// ── Sent back, and changed before it goes again: an edit as any other ───────────────────────────────────────────────
{
  const INTO = { supplier: { name: 'Bright Print', bank: 'Maybank', accountNo: '999988887777' } }
  const shows = r => r.edits.map(e => [e.was.total, e.was.payeeAccount, e.now.total, e.now.payeeAccount, e.approvedByName])
  // Never edited: approved, sent back by Finance, the fix kept first and sent later — with another amount, into another account.
  const r = await sent('Backdrop, hall 5', '1425')
  await later(r.id)
  await yes(await team(r.id))
  await later(r.id)
  await as(U.lee, FINANCE)
  await one('SELECT public.payment_request_reject($1, $2)', [r.id, 'The receipt is blurred'])
  await later(r.id)
  const right = await upload(U.ali, 'Clear.pdf')
  const fix = { ...line('Backdrop, hall 5', '9900'), ...INTO, files: [right] }
  const kept = await save(U.ali, PIC, r.id, again(await mine(r.id, U.ali), fix), false)
  check([kept.status, kept.total, kept.edits, (await team(r.id)).edits], ['rejected', 9900, [], []], 'kept while it is put right: sent back still, and no edit yet')
  await as(U.ali, PIC)
  check(await one('SELECT public.payment_request_object_removable($1)', [r.files[0].path]), false, '…and the invoice it had is not whoever sent it to throw away any more')
  await later(r.id)
  // Kept twice: what it is measured against is still what was sent back.
  await save(U.ali, PIC, r.id, again(await mine(r.id, U.ali), { ...fix, ...line('Backdrop, hall 5', '9800') }), false)
  await later(r.id)
  const gone = await save(U.ali, PIC, r.id, again(await mine(r.id, U.ali), fix), true)
  check([gone.status, shows(gone)], ['pending_approval', [[1425, '8001234567', 9900, '999988887777', 'Sia Josiah']]], 'sent again: what was sent back → what it is, and whose yes it had')
  check([gone.edits[0].was.files.map(f => f.name), gone.edits[0].now.files.map(f => f.name)], [['Backdrop, hall 5.pdf'], ['Clear.pdf']], '…its files with it')
  const his = await team(r.id)
  check([shows(his), await lastTold(U.josiah)], [shows(gone), { title: 'A payment to approve again, edited — ALI HASSAN', body: 'RM 1,425.00 → RM 9,900.00 · Backdrop, hall 5' }], 'whoever is asked for the yes reads it, and is told')
  check((await no(U.josiah, HEAD, 'SELECT public.payment_request_approve($1)', [[r.id]]))[0], 'PT409', 'a page that does not say what it read approves none of it')
  await yes(his)
  check([shows(await desk(r.id, [...FINANCE, 'see.bank'])), (await desk(r.id)).edits[0].was.payeeAccount], [shows(gone), '•••• 4567'], 'Finance reads it, the accounts by its own rule')
  await as(U.josiah, HEAD)
  check(await one('SELECT public.payment_request_object_readable($1)', [r.files[0].path]), true, 'the invoice it had still opens')

  // Sent back by the approver: twice, each fix its own edit. Nobody had said yes.
  const two = await sent('Bunting', '50')
  await later(two.id)
  for (const [n, amount] of [['Which hall?', '60'], ['And the tax?', '66']]) {
    await as(U.josiah, HEAD)
    await one(BACK, [[two.id], n, seenOf(await team(two.id))])
    await later(two.id)
    await save(U.ali, PIC, two.id, again(await mine(two.id, U.ali), line('Bunting', amount)), true)
    await later(two.id)
  }
  check((await team(two.id)).edits.map(e => [e.was.total, e.now.total, e.approvedByName]), [[50, 60, null], [60, 66, null]], 'sent back twice, changed twice: both')
  check(await lastTold(U.josiah), { title: 'A payment to approve, edited — ALI HASSAN', body: 'RM 60.00 → RM 66.00 · Bunting' }, '…and whoever is asked is told')

  // Changed and changed back before it goes: it is what it was, and was never edited.
  const same = await sent('Ribbon', '7')
  await later(same.id)
  await as(U.josiah, HEAD)
  await one(BACK, [[same.id], 'Is it for the fair?', seenOf(await team(same.id))])
  await later(same.id)
  const its = await mine(same.id, U.ali)
  await save(U.ali, PIC, same.id, again(its, line('Ribbon', '70')), false)
  await later(same.id)
  const asIt = await save(U.ali, PIC, same.id, again(await mine(same.id, U.ali), line('Ribbon', '7')), true)
  check([asIt.edits, await peek1(`SELECT count(*)::int FROM public.payment_request_edits WHERE request_id = $1`, [same.id]), await lastTold(U.josiah)],
    [[], 0, { title: 'A payment to approve — ALI HASSAN', body: 'RM 7.00 · Ribbon' }], 'sent again as it was: no edit, and nothing of it is kept')
  // …though what it is attached to was given another name meanwhile: it is the same one still.
  const named = async (table, col, key, name) => { await asSystem(); await q(`UPDATE public.${table} SET ${col} = $2 WHERE id = $1`, [key, name]) }
  const rename = name => named('mkt_campaigns', 'name', id(811), name)
  const fair = await sent('Balloons', '9', { attach: { kind: 'campaign', id: id(811) } })
  await later(fair.id)
  await as(U.josiah, HEAD)
  await one(BACK, [[fair.id], 'How many?', seenOf(await team(fair.id))])
  await later(fair.id)
  await rename('CNY sofa, hall 3')
  const renamed = await save(U.ali, PIC, fair.id, again(await mine(fair.id, U.ali), {}), true)
  check([renamed.edits, renamed.attached.name], [[], 'CNY sofa, hall 3'], 'its campaign was renamed: sent again as it was, it was never edited')
  // …and renamed after the fix was kept, when what it was is written down already: its campaign, its department, a department that
  // bears a share, whoever is paid on HR's list. Sent as it was, it was never edited, and whoever is asked is not told that it was.
  await rename('CNY sofa')
  const between = async (r, who, change, back) => {
    await later(r.id)
    await as(U.josiah, HEAD)
    await one(BACK, [[r.id], 'Which hall?', seenOf(await team(r.id))])
    await later(r.id)
    await save(who, PIC, r.id, again(await mine(r.id, who), {}), false)
    await later(r.id)
    await change()
    const x = await save(who, PIC, r.id, again(await mine(r.id, who), {}), true)
    const told = (await lastTold(U.josiah)).title
    await back()
    return [x.status, x.edits, told]
  }
  const plainly = (kind, who) => ['pending_approval', [], `A ${kind} to approve — ${who}`]
  const bySofa = await sent('Balloons, hall 3', '9', { attach: { kind: 'campaign', id: id(811) } })
  check(await between(bySofa, U.ali, () => rename('Renamed'), () => rename('CNY sofa')), plainly('payment', 'ALI HASSAN'), 'kept, its campaign renamed, sent as it was: never edited')
  check(await between(await sent('Balloons, hall 4', '9'), U.ali, () => named('departments', 'name', MKT, 'Marketing X'), () => named('departments', 'name', MKT, 'Marketing')), plainly('payment', 'ALI HASSAN'), '…its department renamed')
  const shared = await sent('Balloons, hall 5', '9', { shares: [{ party: 'department', departmentId: HR_DEPT, amount: '3' }] })
  check(await between(shared, U.ali, () => named('departments', 'name', HR_DEPT, 'HR X'), () => named('departments', 'name', HR_DEPT, 'HR')), plainly('payment', 'ALI HASSAN'), '…a department that bears a share renamed')
  const legal = await peek1('SELECT employee_name FROM public.hr_staff_costs WHERE id = $1', [S.josiah])
  const paidTo = await spent('Lunch Josiah paid', '9', { payTo: { salary: true, staffId: S.josiah } })
  const theirs = r => again(r, { payTo: { salary: true, staffId: S.josiah } })
  await later(paidTo.id)
  await as(U.josiah, HEAD)
  await one(BACK, [[paidTo.id], 'Which day?', seenOf(await team(paidTo.id))])
  await later(paidTo.id)
  await save(U.mei, PIC, paidTo.id, theirs(await mine(paidTo.id, U.mei)), false)
  await later(paidTo.id)
  await named('hr_staff_costs', 'employee_name', S.josiah, 'SIA JOSIAH X')
  const paid = await save(U.mei, PIC, paidTo.id, theirs(await mine(paidTo.id, U.mei)), true)
  check([paid.payeeName, paid.edits], ['SIA JOSIAH X', []], '…whoever is paid has another name on HR’s list')
  await later(paidTo.id)
  await named('hr_staff_costs', 'employee_name', S.josiah, legal)
  const more9 = await save(U.mei, PIC, paidTo.id, { ...theirs(await mine(paidTo.id, U.mei)), ...line('Lunch Josiah paid', '10'), edit: newKey() }, true)
  check(more9.edits.map(e => [e.was.total, e.now.total, e.samePerson]), [[9, 10, true]], '…and of an edit that is one it is said that they are the same person')
  // Another department for the share, the same amount: that is an edit.
  await later(shared.id)
  const other = await edit(await mine(shared.id, U.ali), U.ali, { shares: [{ party: 'company', companyId: id(101), amount: '3' }] })
  check(other.edits.map(e => [e.was.shares[0].who, e.now.shares[0].who]), [['HR', 'Carres']], 'borne by another one: an edit')
  await later(fair.id)
  check((await editNo(await mine(fair.id, U.ali), U.ali, {}))[1], 'Nothing was changed.', '…nor is that an edit of one that waits')
  const more = await edit(await mine(fair.id, U.ali), U.ali, line('Balloons', '10'))
  check(more.edits.map(e => [e.now.total, e.attachedChanged]), [[10, false]], '…and of one whose amount was changed it is not said')
  await later(fair.id)
  await edit(await mine(fair.id, U.ali), U.ali, { attach: { kind: 'none' } })
  check((await mine(fair.id, U.ali)).edits.at(-1).attachedChanged, true, 'attached to nothing any more: that is said')

  // Whoever may send back as Finance, and sends back one of their own: it is written down all the same.
  const both = [...HEAD, ...FINANCE]
  const own = await save(U.josiah, both, null, payment('Van, third day', '100', ['Van Man', 'Maybank', '514000001111'], { files: [await upload(U.josiah)] }), true)
  await later(own.id)
  await as(U.josiah, both)
  await one('SELECT public.payment_request_reject($1, $2)', [own.id, 'x'])
  await later(own.id)
  const n = await save(U.josiah, both, own.id, again(await mine(own.id, U.josiah, both), { ...line('Van, third day', '900'), supplier: { name: 'Van Man', bank: 'CIMB Bank', accountNo: '777766665555' } }), true)
  check([n.status, n.edits.map(e => [e.was.total, e.now.total, e.accountChanged]), (await desk(own.id)).edits.length], ['with_finance', [[100, 900, true]], 1], 'one’s own, sent back by oneself and changed: Finance sees that it was')

  // From another view's page, which gives it no id of its own: the same.
  const plain = await sent('Rope', '12')
  await later(plain.id)
  await as(U.josiah, HEAD)
  await one(BACK, [[plain.id], 'How long?', seenOf(await team(plain.id))])
  const old = { ...again(await mine(plain.id, U.ali), line('Rope, 20 m', '18')), id: undefined, seen: undefined, filesAll: undefined, files: [] }
  check((await save(U.ali, PIC, plain.id, old, true)).edits.map(e => [e.was.total, e.now.total]), [[12, 18]], 'fixed on another view’s page: the same')
}

// ── A voucher made for requests pays what they say ──────────────────────────────────────────────────────────────────
{
  const PV = 'SELECT public.payment_requests_attach_pv($1, $2, $3::jsonb, $4::jsonb, $5::jsonb)'
  let n = 980
  const voucher = async (amount, payee) => { await asSystem(); const v = id(n++); await q(`INSERT INTO public.payment_vouchers (id, status, voucher_no, amount, payee_name) VALUES ($1, 'draft', $2, $3, $4)`, [v, `HV-PV-${n}`, amount, payee]); return v }
  const says = (total, payee) => JSON.stringify({ total, payee })
  const mk = (what, amount, who) => save(U.josiah, HEAD, null, payment(what, amount, who, { files: [awaited.pop()] }), true)
  const awaited = []
  for (let i = 0; i < 8; i++) awaited.push(await upload(U.josiah))
  const [BRIGHT, KAPAS] = [['Bright Print', 'CIMB Bank', '8001234567'], ['Kapas Props', 'Maybank', '514298779877']]
  // Filled in from RM 9,000 to Bright Print; edited to RM 900 to Kapas Props; its window says the version of now all the same.
  const r = await mk('Backdrop, hall 6', '9000', BRIGHT)
  await later(r.id)
  await edit(await mine(r.id, U.josiah, HEAD), U.josiah, { ...line('Small backdrop', '900'), supplier: { name: KAPAS[0], bank: KAPAS[1], accountNo: KAPAS[2] } }, HEAD)
  const now = seenOf(await desk(r.id))
  const stale = await voucher(9000, 'Bright Print')
  check(await no(U.lee, FINANCE, PV, [[r.id], stale, '[]', now, null]), ['PT409', 'The PV pays RM 9,000.00 to Bright Print. RM 900.00 to Kapas Props is asked for.'], 'the old sum and the old payee, on the version of now: refused')
  check((await no(U.lee, FINANCE, PV, [[r.id], stale, '[]', now, says(9000, 'Bright Print')]))[0], 'PT409', '…though it says that Finance wants it so, over what was asked for before')
  for (const [amount, payee, what] of [[9000, 'Kapas Props', 'the old sum alone'], [900, 'Bright Print', 'the old payee alone']]) check((await no(U.lee, FINANCE, PV, [[r.id], await voucher(amount, payee), '[]', now, null]))[0], 'PT409', `${what}: refused`)
  check([(await desk(r.id)).status, (await desk(r.id)).pvId, await peek1('SELECT count(*)::int FROM public.payment_requests WHERE pv_id = $1', [stale])], ['with_finance', null, 0], 'it is on none of them')
  for (const bad of ['{}', '{"total":"x","payee":"Kapas Props"}', '{"total":900}', '"yes"', '[900]']) check((await no(U.lee, FINANCE, PV, [[r.id], stale, '[]', now, bad]))[0], 'PT409', `not whole (${bad}): refused`)
  // Finance may pay another sum, or another name — over what is asked for now.
  await as(U.lee, FINANCE)
  const other = await voucher(905.5, 'Kapas Props Sdn Bhd')
  await as(U.lee, FINANCE)
  await one(PV, [[r.id], other, '[]', now, says(900, ' kapas props ')])
  check((await desk(r.id)).pvId, other, 'typed over what it says now: it goes')
  // As they say it, in other letters: two of them, their sum.
  const [a, b] = [await mk('Rack', '40.10', KAPAS), await mk('Rack, two', '59.95', KAPAS)]
  const pair = seenOf(await desk(a.id), await desk(b.id))
  check((await no(U.lee, FINANCE, PV, [[a.id, b.id], await voucher(40.1, 'Kapas Props'), '[]', pair, null]))[1], 'The PV pays RM 40.10 to Kapas Props. RM 100.05 to Kapas Props is asked for.', 'two of them: their sum')
  const sum = await voucher(100.05, 'KAPAS PROPS ')
  await as(U.lee, FINANCE)
  await one(PV, [[a.id, b.id], sum, '[]', pair, null])
  check([(await desk(a.id)).pvId, (await desk(b.id)).pvId], [sum, sum], 'what they say, however it is written: it goes')
  // One for each of two payees is nobody's sum.
  const [c, d] = [await mk('Tape', '5', KAPAS), await mk('Tape, two', '5', BRIGHT)]
  check((await no(U.lee, FINANCE, PV, [[c.id, d.id], await voucher(10, 'Kapas Props'), '[]', seenOf(await desk(c.id), await desk(d.id)), says(10, 'Kapas Props')]))[0], 'PT409', 'two payees on one voucher: refused, whatever is said')
  // One payee, two accounts: the voucher would carry the first one's alone — refused, whichever way it is asked for.
  const [e, f] = [await mk('Glue', '5', KAPAS), await mk('Glue, two', '5', [KAPAS[0], 'CIMB Bank', '999988887777'])]
  const [both, two] = [await voucher(10, 'Kapas Props'), seenOf(await desk(e.id), await desk(f.id))]
  const ONE = ['PT409', 'One voucher pays one payee into one account — these requests pay different ones.']
  check(await no(U.lee, FINANCE, PV, [[e.id, f.id], both, '[]', two, null]), ONE, 'one payee, two accounts: refused')
  check(await no(U.lee, FINANCE, PV, [[e.id, f.id], both, '[]', two, says(10, 'Kapas Props')]), ONE, '…whatever is said')
  check(await no(U.lee, FINANCE, 'SELECT public.payment_requests_attach_pv($1, $2, $3::jsonb)', [[e.id, f.id], both, '[]']), ONE, '…and with no version said')
  check([(await desk(e.id)).pvId, (await desk(f.id)).pvId, await peek1('SELECT count(*)::int FROM public.payment_voucher_payees WHERE voucher_id = $1', [both])], [null, null, 0], 'both wait still, and the voucher has no account')
  // The window of before says no version, and nothing was edited: as it was, whatever Finance typed in it.
  const v = await voucher(6.2, 'Kapas')
  await as(U.lee, FINANCE)
  await one('SELECT public.payment_requests_attach_pv($1, $2, $3::jsonb)', [[c.id], v, '[]'])
  check((await desk(c.id)).pvId, v, 'the running app’s window: as before')
}

// ── Finance's no, on what Finance read ──────────────────────────────────────────────────────────────────────────────
{
  const NO = 'SELECT public.payment_request_reject($1, $2, $3::jsonb)'
  const own = await save(U.josiah, HEAD, null, payment('Hall visit, van', '124.60', ['Van Man', 'Maybank', '514000001111'], { files: [await upload(U.josiah)] }), true)
  await later(own.id)
  const opened = await desk(own.id)
  await edit(await mine(own.id, U.josiah, HEAD), U.josiah, line('Hall visit, van and toll', '144.60'), HEAD)
  check(await no(U.lee, FINANCE, NO, [own.id, 'The toll is missing', seenOf(opened)]), ['PT409', 'It was changed since you opened it. Please read it again.'], 'edited since it was read: not sent back for what may be put right already')
  check((await no(U.lee, FINANCE, 'SELECT public.payment_request_reject($1, $2)', [own.id, 'The toll is missing']))[0], 'PT409', '…nor by a page that does not say what it read')
  check([(await desk(own.id)).status, await told(U.josiah, 'Rejected by Finance — fix it and send it again')], ['with_finance', await told(U.josiah, 'Rejected by Finance — fix it and send it again')], 'it waits still')
  const before = await told(U.josiah, 'Rejected by Finance — fix it and send it again')
  await as(U.lee, FINANCE)
  await one(NO, [own.id, 'Which hall?', seenOf(await desk(own.id))])
  check([(await mine(own.id, U.josiah, HEAD)).status, (await mine(own.id, U.josiah, HEAD)).rejectReason, await told(U.josiah, 'Rejected by Finance — fix it and send it again')], ['rejected', 'Which hall?', before + 1], 'as it was read: sent back, and told')
  const plain = await save(U.josiah, HEAD, null, payment('Van, fourth day', '10', ['Van Man', 'Maybank', '514000001111'], { files: [await upload(U.josiah)] }), true)
  await as(U.lee, FINANCE)
  await one('SELECT public.payment_request_reject($1, $2)', [plain.id, 'Which day?'])
  check((await mine(plain.id, U.josiah, HEAD)).status, 'rejected', 'never edited, and no version said: as before')
}

// ── How many ────────────────────────────────────────────────────────────────────────────────────────────────────────
{
  await asSystem()
  await q(`UPDATE public.payment_requests SET submitted_at = submitted_at - interval '2 days' WHERE requester_id = $1`, [U.siti])
  const r = await sent('Mug', '5', {}, U.siti)
  await asSystem()
  await q(`INSERT INTO public.payment_requests (requester_id, requester_name, department_id, kind, status, submitted_at) SELECT $1, 'SITI AMINAH', $2, 'claim', 'cancelled', now() FROM generate_series(1, 29)`, [U.siti, MKT])
  await later(r.id)
  check((await edit(await mine(r.id, U.siti), U.siti, line('Mugs', '6'))).total, 6, 'thirty sent today: an edit is none of them')
  await asSystem()
  await q(`INSERT INTO public.payment_request_edits (id, request_id, edited_by, edited_name, from_status, was, became) SELECT gen_random_uuid(), $1, $2, 'SITI AMINAH', 'pending_approval', '{}', '{}' FROM generate_series(1, 49)`, [r.id, U.siti])
  await later(r.id)
  check(await editNo(await mine(r.id, U.siti), U.siti, line('Mugs', '7')), ['54000', 'That is 50 edits in a day — send the rest tomorrow.'], 'fifty edits a day')
}

m.done('Payment requests, edited')
