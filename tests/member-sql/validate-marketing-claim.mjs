// Local PostgreSQL regression for 20261227070000 (2026-12-27 — Marketing View v2, Claim): what a payment request was for — a
// task, a campaign, or None — on the same requests, the same approvals and the same way through Finance. Marketing's
// migrations run in production's order (marketing-db.mjs), then every migration of the payment requests, verbatim, then this
// one, twice; the three functions it changes are held to production's md5 first. One claim and one payment go the whole way —
// sent, approved, Finance's voucher, paid — on their own numbers. No live I/O.
import { claimDb, FINANCE, HEAD, HR_DEPT, PIC, PRINT, VENTURE } from './claim-db.mjs'
import { id, S, U } from './marketing-db.mjs'

const m = await claimDb()
const { q, one, peek, peek1, as, asSystem, check, refuses, upload, claim, payment, save, saveNo } = m

// ── It starts from production's bodies (md5(prosrc), read 2026-12-27) ───────────────────────────────────────────────
const md5 = sig => peek1(`SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc WHERE oid = $1::regprocedure`, [sig])
const [SAVE, JSON_OF, YES, YES_READ] = ['public.payment_request_save(uuid, jsonb, boolean)', 'public.payment_requests_json(uuid[])', 'public.payment_request_approve(uuid[])', 'public.payment_request_approve(uuid[], jsonb)']
check([await md5(SAVE), await md5(JSON_OF), await md5(YES)], ['af9853dea5b8149cf3063311b9af620a', '5d8eb0d1d697ab271f1e5f2af9e3c1ca', 'ee072040e90c0d340c15b5379a30b9ca'], 'the three functions are production’s own')
const untouched = ['public.payment_request_send_back(uuid[], text)', 'public.payment_request_cancel(uuid)',
  'public.payment_requests_attach_pv(uuid[], uuid, jsonb)', 'public.payment_requests_for_approval()', 'public.my_payment_requests()', 'public.payment_request_context()']
const before = await Promise.all(untouched.map(md5))

// ── Before it: the running app's way ────────────────────────────────────────────────────────────────────────────────
const old = await save(U.mei, PIC, null, claim('Taxi', '12.50', { files: [await upload(U.mei)] }), true)
check([old.status, 'attached' in old], ['pending_approval', false], 'a claim sent before this migration')

const MIG = '20261227070000_payment_requests_attached.sql'
await asSystem()
await m.run(MIG)
await m.run(MIG)
check(await Promise.all(untouched.map(md5)), before, 'nothing else of the payment requests changed')
const may = x => [x.acl.includes('authenticated=X'), x.acl.includes('service_role=X'), /anon=X|[{,]=X/.test(x.acl)]
check((await peek(`SELECT proacl::text AS acl FROM pg_proc WHERE oid = ANY (ARRAY['${SAVE}'::regprocedure, '${JSON_OF}'::regprocedure, '${YES_READ}'::regprocedure]) ORDER BY proname`)).map(may),
  [[true, true, false], [true, true, false], [false, true, false]], 'who may call them is as it was: a yes and a save are the signed-in’s, the JSON nobody’s')
check(await peek(`SELECT pronargs::int AS args, pronargdefaults::int AS defaults, prosecdef AS definer FROM pg_proc WHERE proname = 'payment_request_approve' AND pronamespace = 'public'::regnamespace`),
  [{ args: 2, defaults: 1, definer: true }], 'there is one approve, and what it asks more has a default')

// ── What there is to attach to ──────────────────────────────────────────────────────────────────────────────────────
await asSystem()
await q(`INSERT INTO public.mkt_subsidiaries (code, name, sort_order) SELECT x.code, x.name, 90 FROM (VALUES ('2990', '2990'), ('HC', 'HOUZS Century')) x(code, name)
          WHERE NOT EXISTS (SELECT 1 FROM public.mkt_subsidiaries s WHERE s.code = x.code)`)
const co = code => peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = $1`, [code])
const [CAR, HC] = [await co('CAR'), await co('HC')]
await q(`UPDATE public.mkt_subsidiaries SET dot = 'oklch(0.7 0.12 235)' WHERE code = 'CAR'`)
const T = { reels: id(801), run: id(802), series: id(803), part: id(804), product: id(805), done: id(806), gone: id(807) }
const C = { cny: id(811), fair: id(812), gone: id(813) }
await q(`INSERT INTO public.mkt_projects (id, track_id, kind, subsidiary_id, title, status, cur, due_on, series_id, parent_id, deleted_at, run_no) VALUES
  ($1, 'TSK-CAR-2612-014', 'quick', $8, 'CNY sofa reels', 'active', 1, '2026-12-29', NULL, NULL, NULL, NULL),
  ($3, 'RCR-HC-2612-002', 'recurring', $9, 'Weekly post', 'active', 0, NULL, NULL, NULL, NULL, NULL),
  ($2, 'RCR-HC-2612-002-R04', 'recurring', $9, 'Weekly post', 'active', 0, '2026-12-24', $3, NULL, NULL, 4),
  ($5, 'MKT-HC-2612-003', 'product', $9, 'Fair pack', 'active', 0, NULL, NULL, NULL, NULL, NULL),
  ($4, 'MKT-HC-2612-003-D02', 'deliverable', $9, 'Image post 2/4', 'active', 0, '2026-12-28', NULL, $5, NULL, NULL),
  ($6, 'TSK-HC-2612-006', 'quick', $9, 'Window sticker', 'done', 0, '2026-12-11', NULL, NULL, NULL, NULL),
  ($7, 'TSK-HC-2612-007', 'quick', $9, 'Old banner', 'cancelled', 0, NULL, NULL, NULL, now(), NULL)`,
  [T.reels, T.run, T.series, T.part, T.product, T.done, T.gone, CAR, HC])
await q(`INSERT INTO public.mkt_stages (project_id, idx, name, owner_staff, status, due_on) VALUES
  ($1, 0, 'Script', $2, 'done', '2026-12-16'), ($1, 1, 'Edit', $2, 'todo', '2026-12-24'), ($3, 0, 'Numbers', $2, 'todo', NULL), ($4, 0, 'Design', $2, 'todo', '2026-12-21')`,
  [T.reels, S.ali, T.run, T.part])
await q(`INSERT INTO public.mkt_campaigns (id, code, subsidiary_id, kind, name, starts_on, ends_on, deleted_at) VALUES
  ($1, 'CMP-CAR-2612-001', $4, 'festive', 'CNY sofa subscription', '2026-12-29', '2027-02-05', NULL), ($2, 'CMP-HC-2612-001', $5, 'fair', 'Mid Valley fair', '2027-01-07', '2027-01-11', NULL),
  ($3, 'CMP-HC-2612-009', $5, 'fair', 'Called off', '2027-01-07', '2027-01-11', now())`, [C.cny, C.fair, C.gone, CAR, HC])
await q(`INSERT INTO public.mkt_campaign_links (campaign_id, project_id) VALUES ($1, $2), ($3, $4), ($3, $5), ($6, $7)`, [C.cny, T.reels, C.fair, T.series, T.product, C.gone, T.done])

// ── A page that does not ask: everything as before ──────────────────────────────────────────────────────────────────
const mine = async (user = U.mei, actions = PIC) => { await as(user, actions); return one('SELECT public.my_payment_requests()') }
const byId = async (request, user, actions) => (await mine(user, actions)).find(r => r.id === request)
const was = await byId(old.id)
check([was.attached, was.unattached, was.accountMoved, was.paidOn, was.requesterStaffId, was.status], [null, false, null, null, S.mei, 'pending_approval'],
  'what was sent before: not asked, so nothing said')
const phone = await save(U.mei, PIC, null, claim('Parking', '8', { files: [await upload(U.mei)] }), true)
check([phone.status, phone.attached, phone.unattached, phone.requestNo.slice(0, 4)], ['pending_approval', null, false, 'PRQ-'], 'a claim from the phone, or another view: sent as ever')

// ── Attached: a task, a campaign or none, never two ─────────────────────────────────────────────────────────────────
const props = await save(U.mei, PIC, null, claim('Props for the reels', '268.90', { attach: { kind: 'task', id: T.reels } }))
check([props.status, props.requestNo, props.unattached], ['draft', null, false], 'a draft')
check(props.attached, { kind: 'task', id: T.reels, code: 'TSK-CAR-2612-014', name: 'CNY sofa reels', gone: false, co: { code: 'CAR', name: 'Carres', dot: 'oklch(0.7 0.12 235)' }, status: 'active', step: 'Edit', due: '2026-12-24',
  campaign: { id: C.cny, code: 'CMP-CAR-2612-001', name: 'CNY sofa subscription', co: { code: 'CAR', name: 'Carres', dot: 'oklch(0.7 0.12 235)' } } }, 'the task as it stands, and the campaign it is part of')
let d = await save(U.mei, PIC, props.id, claim('Props for the reels', '268.90', { attach: { kind: 'campaign', id: C.fair } }))
check([d.attached.kind, d.attached.code, d.attached.from, d.attached.until, d.attached.co.code], ['campaign', 'CMP-HC-2612-001', '2027-01-07', '2027-01-11', 'HC'], 'a campaign instead: its days')
check((await peek(`SELECT mkt_project_id, mkt_campaign_id, mkt_unattached FROM public.payment_requests WHERE id = $1`, [props.id]))[0], { mkt_project_id: null, mkt_campaign_id: C.fair, mkt_unattached: false }, 'the task is let go')
d = await save(U.mei, PIC, props.id, claim('Props for the reels', '268.90', { attach: { kind: 'none' } }))
check([d.attached, d.unattached], [null, true], 'None, chosen')
d = await save(U.mei, PIC, props.id, claim('Props for the reels', '268.90', { attach: null }))
check([d.attached, d.unattached], [null, false], 'not chosen again')
d = await save(U.mei, PIC, props.id, claim('Props for the reels', '268.90', { attach: { kind: 'task', id: T.reels } }))
d = await save(U.mei, PIC, props.id, claim('Props for the reels, again', '268.90'))
check([d.description, d.attached.id], ['Props for the reels, again', T.reels], 'changed from a page that does not ask: what it is for stays')
const forOf = async task => (await save(U.mei, PIC, props.id, claim('Props', '1', { attach: { kind: 'task', id: task } }))).attached
const run = await forOf(T.run)
check([run.step, run.due, run.campaign.name], ['Numbers', '2026-12-24', 'Mid Valley fair'], 'a run: its series’ campaign; a step with no day of its own takes the task’s')
check((await forOf(T.part)).campaign.name, 'Mid Valley fair', 'a part of a project: the project’s campaign')
const done = await forOf(T.done)
check([done.status, done.step, done.due, done.campaign], ['done', null, '2026-12-11', null], 'one that is done has no step; a campaign that was deleted is nobody’s')
// Late is one’s own (20261227200100, its one statement about a claim): due on the day whoever has the stage is held to.
await asSystem()
await q((await (await import('./marketing-db.mjs')).sql('20261227200100_marketing_late_by_own_days.sql')).match(/SELECT pg_temp\.swap_check\('public\.payment_requests_json[^;]+;/)[0])
await m.db.exec(`SET session_replication_role = replica; UPDATE public.mkt_stages SET day_on = '2026-12-30' WHERE project_id = '${T.reels}' AND idx = 1; RESET session_replication_role`)
check([(await forOf(T.reels)).due, (await forOf(T.run)).due], ['2026-12-30', '2026-12-24'], 'its task came late to whoever has it: by their own day')
await asSystem()
await q(`INSERT INTO public.mkt_campaign_links (campaign_id, project_id) VALUES ($1, $2)`, [C.cny, T.part])
check((await forOf(T.part)).campaign.name, 'CNY sofa subscription', 'its own campaign before its project’s')

await asSystem()
await refuses(`UPDATE public.payment_requests SET mkt_project_id = $2, mkt_campaign_id = $3 WHERE id = $1`, [props.id, T.reels, C.cny], /attached_once/, 'the table never takes both')
await refuses(`UPDATE public.payment_requests SET mkt_unattached = true WHERE id = $1`, [props.id], /attached_once/, '…nor None with one of them')
const attachNo = (attach, pattern, what, actions = PIC) => saveNo(U.mei, actions, props.id, claim('Props', '1', { attach }), false, pattern, what)
await attachNo({ kind: 'task', id: T.gone }, /task is not there any more/, 'a task that was deleted')
await attachNo({ kind: 'task', id: id(999) }, /task is not there any more/, 'a task that never was')
await attachNo({ kind: 'task' }, /task is not there any more/, 'a task nobody named')
await attachNo({ kind: 'campaign', id: C.gone }, /campaign is not there any more/, 'a campaign that was deleted')
await attachNo({ kind: 'campaign', id: T.reels }, /campaign is not there any more/, 'a task is no campaign')
await attachNo({ kind: 'minutes', id: T.reels }, /a task, a campaign or none/, 'nothing else')
await attachNo({ kind: 'task', id: T.reels }, /Marketing is not open to your account/, 'Marketing’s tasks are for whoever reads Marketing', ['claims.view:own', 'claims.create:own'])
check((await byId(props.id)).attached.id, T.part, 'a refusal changes nothing')
check((await save(U.lee, ['claims.view:own', 'claims.create:own'], null, claim('Stapler', '5', { attach: { kind: 'none' } }))).unattached, true, 'None asks nothing of Marketing')

// Deleted since: it keeps its name, and stays on the request it is on.
await asSystem()
await q(`UPDATE public.mkt_projects SET deleted_at = now() WHERE id = $1`, [T.part])
check([(await byId(props.id)).attached.name, (await byId(props.id)).attached.gone], ['Image post 2/4', true], 'a task deleted since keeps the name it had')
check((await save(U.mei, PIC, props.id, claim('Props', '1', { attach: { kind: 'task', id: T.part } }))).attached.gone, true, '…and may stay where it is')
await asSystem()
await q(`UPDATE public.mkt_projects SET deleted_at = NULL WHERE id = $1`, [T.part])

// ── Pressed again after its answer was lost ─────────────────────────────────────────────────────────────────────────
const key = id(900)
const receipt = await upload(U.mei, 'Hardware.pdf')
const paint = claim('Paint, tape and brushes', '186.40', { id: key, attach: { kind: 'task', id: T.reels }, files: [receipt] })
const count = () => peek1(`SELECT count(*)::int FROM public.payment_requests`)
const n = await count()
let p = await save(U.mei, PIC, null, paint)
check([p.id, p.status, p.files.length], [key, 'draft', 1], 'a new one has the id its window gave it')
p = await save(U.mei, PIC, null, { ...paint, items: [{ description: 'Paint and tape', amount: '130.40' }] })
check([p.id, p.total, p.files.length, await count()], [key, 130.4, 1, n + 1], 'kept again: the same one, with what stands there now — its receipt filed once')
p = await save(U.mei, PIC, null, paint, true)
check([p.id, p.status, p.total, p.files.map(f => f.path)], [key, 'pending_approval', 186.4, [receipt.path]], 'sent')
const again = await save(U.mei, PIC, null, { ...paint, items: [{ description: 'Something else', amount: '999' }] }, true)
check([again.id, again.requestNo, again.total, again.submittedAt, await count()], [key, p.requestNo, 186.4, p.submittedAt, n + 1], 'Submit pressed again: answered as it was sent, once — never a second one, never another amount')
check([again.already, 'already' in p], [true, false], '…and said to be there already, so that nobody takes what they changed since for sent')
await saveNo(U.ali, PIC, null, claim('Mine', '1', { id: key }), false, /Request not found/, 'somebody else’s id opens nothing')
{
  // The first press went through and its answer did not come back; then another account, another invoice, another split.
  const lost = id(903)
  const [wrong, right] = [await upload(U.mei, 'Wrong.pdf'), await upload(U.mei, 'Right.pdf')]
  const first = await save(U.mei, PIC, null, payment('Standee', '75', PRINT, { id: lost, attach: { kind: 'none' }, files: [wrong], filesAll: true }), true)
  const next = payment('Standee', '75', ['Bright Print', 'Maybank', '111122223333'], { id: lost, attach: { kind: 'campaign', id: C.cny }, files: [right], filesAll: true, shares: [{ party: 'department', departmentId: HR_DEPT, amount: '10' }] })
  for (const submit of [true, false]) {
    const now = await save(U.mei, PIC, null, next, submit)
    check([now.already, now.status, now.payeeBank, now.payeeAccount, now.files.map(f => f.name), now.shares.length, now.attached, now.updatedAt], [true, 'pending_approval', 'CIMB Bank', '8001234567', ['Wrong.pdf'], 0, null, first.updatedAt],
      submit ? 'sent again with another account, invoice and split: nothing of it goes in, and what stands there is said' : 'closed as a draft while it is with Finance: the same')
  }
  // Its window had it open as a draft it knew: the same answer, where a page that brings no id is refused as before.
  const known = await save(U.mei, PIC, lost, { ...next, seen: first.updatedAt }, true)
  check([known.already, known.payeeAccount], [true, '8001234567'], 'sent from another window: answered as it stands')
  const { id: _, filesAll: __, attach: ___, ...plain } = next
  await saveNo(U.mei, PIC, lost, { ...plain, files: [] }, true, /can no longer be changed/, 'a page that gives no id: refused in the words it had')
  await as(U.mei, PIC)
  await one('SELECT public.payment_request_cancel($1)', [lost])
  const off = await save(U.mei, PIC, null, next, true)
  check([off.already, off.status], [true, 'cancelled'], 'cancelled meanwhile: said, never taken for sent')
  await saveNo(U.mei, PIC, null, claim('Mine', '1', { files: [wrong] }), false, /on a request already/, 'its invoice stays its own')
}
await as(U.ali, PIC)
check((await one('SELECT public.my_payment_requests()')).length, 0, '…and makes nothing')

// ── On the version its window read ──────────────────────────────────────────────────────────────────────────────────
const [first] = [await save(U.mei, PIC, null, claim('Tape', '10', { attach: { kind: 'none' } }))]
await asSystem()
await q(`UPDATE public.payment_requests SET updated_at = updated_at - interval '1 minute' WHERE id = $1`, [first.id])
const read = await byId(first.id)
const other = await save(U.mei, PIC, first.id, claim('Tape, two rolls', '20', { seen: read.updatedAt }))
check([other.total, other.unattached], [20, true], 'changed on the version it was read')
await as(U.mei, PIC)
let code = null
try {
  await one('SELECT public.payment_request_save($1, $2::jsonb, true)', [first.id, JSON.stringify(claim('Tape', '15', { seen: read.updatedAt }))])
} catch (e) {
  code = [e.code, /changed somewhere else/.test(e.message)]
}
check([code, (await byId(first.id)).total], [['PT409', true], 20], 'changed somewhere else since: refused as HTTP 409, and what stands there stays')
check((await save(U.mei, PIC, first.id, claim('Tape', '15', { seen: (await byId(first.id)).updatedAt }))).total, 15, 'pressed again on what is there now: it goes over it')
check((await save(U.mei, PIC, first.id, claim('Tape', '16'))).total, 16, 'a page that says no version saves as before')

// ── Its files are the ones its window has ───────────────────────────────────────────────────────────────────────────
{
  const names = r => r.files.map(f => f.name)
  const [one1, two, three, own1] = [await upload(U.mei, 'One.pdf'), await upload(U.mei, 'Two.pdf'), await upload(U.mei, 'Three.pdf'), await upload(U.mei, 'Own.pdf')]
  const made = await save(U.mei, PIC, null, claim('Boards', '40', { id: id(905), attach: { kind: 'none' }, files: [one1], filesAll: true }))
  // Two computers have it open. One puts another invoice on it, and another amount…
  const there = await save(U.mei, PIC, made.id, claim('Boards', '55', { id: made.id, seen: made.updatedAt, files: [two], filesAll: true }))
  check([names(there), there.total], [['Two.pdf'], 55], 'an invoice taken off and another put on: the one it names')
  // …the other is told, presses again, and what stands there goes over it: its amount with its own invoice.
  const over = await save(U.mei, PIC, null, claim('Boards', '40', { id: made.id, files: [one1], filesAll: true }))
  check([names(over), over.total], [['One.pdf'], 40], 'pressed again on the other computer: its own amount with its own invoice, never with the other one’s')
  // An answer lost: the window does not know that its first invoice was filed, and takes it off.
  await save(U.mei, PIC, null, claim('Boards', '40', { id: id(906), files: [three], filesAll: true }))
  const swapped = await save(U.mei, PIC, null, claim('Boards', '40', { id: id(906), attach: { kind: 'none' }, files: [own1], filesAll: true }), true)
  check([names(swapped), swapped.status], [['Own.pdf'], 'pending_approval'], 'a wrong invoice taken off after a lost answer is not sent')
  check(names(await save(U.mei, PIC, made.id, claim('Boards', '41'))), ['One.pdf'], 'a page that does not say it names them all takes nothing off')
  check(names(await save(U.mei, PIC, made.id, claim('Boards', '41', { id: made.id, files: [], filesAll: true }))), [], 'none named: none left')
}

// ── The shares of a claim, exactly as they were (#1176: a split by percent keeps its percents) ─────────────────────
const split = await save(U.mei, PIC, null, claim('Team dinner', '100', { attach: { kind: 'none' }, shares: [{ party: 'department', departmentId: HR_DEPT, amount: '', percent: '33.33' }, { party: 'department', departmentId: VENTURE, amount: '', percent: '10' }] }))
check(split.shares.map(s => [s.departmentName, s.amount, s.percent, s.pool]), [['HR', 33.33, 33.33, 'dept_pool_hr'], ['Venture Office', 10, 10, 'venture_pool']], 'percents, and their ringgit')

// ── The whole way, a claim and a payment: sent → approved → Finance's voucher → paid, on the same numbers ───────────
const waiting = async () => { await as(U.josiah, HEAD); return [await one('SELECT public.payment_requests_waiting_count()'), (await one('SELECT public.mkt_shell()')).counts.claims] }
const w0 = (await waiting())[0]
const booth = await save(U.ali, PIC, null, payment('Backdrop print, 50% deposit', '1425', PRINT, { id: id(901), attach: { kind: 'campaign', id: C.fair }, files: [await upload(U.ali, 'BP-1182.pdf')] }), true)
check([booth.status, booth.requestNo, booth.attached.name, booth.payeeAccount, booth.accountMoved], ['pending_approval', booth.requestNo, 'Mid Valley fair', '8001234567', false], 'a payment waits for Marketing’s yes, its account whole for whoever typed it')
check(await waiting(), [w0 + 1, w0 + 1], 'the menu counts it for the manager')
await as(U.siti, PIC)
await refuses('SELECT public.payment_request_approve($1)', [[booth.id]], /needs Claim & approve/, 'a colleague does not say yes')

await as(U.josiah, HEAD)
const dept = await one('SELECT public.payment_requests_for_approval()')
const seen = dept.requests.find(r => r.id === booth.id)
check([seen.payeeBank, seen.payeeAccount, seen.requesterStaffId, seen.attached.code, seen.files[0].path], ['CIMB Bank', '•••• 4567', S.ali, 'CMP-HC-2612-001', booth.files[0].path],
  'the manager reads what it is for, whose it is and where its invoice lies — the account as its last four')
check(await one(`SELECT count(*)::int FROM public.file_objects WHERE name = $1`, [seen.files[0].path]), 1, '…and may open the invoice')
{
  // A yes on the version that was read (2026-12-27).
  const yesNo = async (ids, read, pattern, what) => {
    await as(U.josiah, HEAD)
    let got = null
    try { await one('SELECT public.payment_request_approve($1, $2::jsonb)', [ids, JSON.stringify(read)]) } catch (e) { got = [e.code, pattern.test(e.message)] }
    check(got, ['PT409', true], what)
  }
  const was = seen.updatedAt
  await one('SELECT public.payment_request_send_back($1, $2)', [[booth.id], 'Which size?'])
  await asSystem()
  await q(`UPDATE public.payment_requests SET updated_at = updated_at + interval '1 minute' WHERE id = $1`, [booth.id])
  const dearer = await save(U.ali, PIC, booth.id, payment('Backdrop print, 50% deposit', '9425', PRINT), true)
  await yesNo([booth.id], { [booth.id]: was }, /changed since you opened it/, 'sent back, changed and sent again meanwhile: the old page’s yes is not taken for the new amount')
  await yesNo([booth.id], {}, /changed since you opened it/, 'a page that says versions and not this one’s has not read it')
  check((await byId(booth.id, U.ali)).status, 'pending_approval', '…and it waits still')
  await as(U.josiah, HEAD)
  await one('SELECT public.payment_request_send_back($1, $2)', [[booth.id], 'As before, please'])
  const cheaper = await save(U.ali, PIC, booth.id, payment('Backdrop print, 50% deposit', '1425', PRINT), true)
  check([dearer.total, cheaper.total, cheaper.requestNo, cheaper.attached.name], [9425, 1425, booth.requestNo, 'Mid Valley fair'], 'the amount as it was, on its own number')
  await as(U.josiah, HEAD)
  const now = (await one('SELECT public.payment_requests_for_approval()')).requests.filter(r => [booth.id, key].includes(r.id))
  check(await one('SELECT public.payment_request_approve($1, $2::jsonb)', [[booth.id], JSON.stringify(Object.fromEntries(now.map(r => [r.id, r.updatedAt])))]), 1, 'approved on the version that was read')
  await as(U.josiah, HEAD)
  let twice = ''
  try { await one('SELECT public.payment_request_approve($1, $2::jsonb)', [[booth.id], JSON.stringify({ [booth.id]: now[0].updatedAt })]) } catch (e) { twice = e.message }
  check(/no longer waiting/.test(twice), true, 'approved already: said in the words it had')
}
await as(U.josiah, HEAD)
check(await one('SELECT public.payment_request_approve($1)', [[key]]), 1, 'a page that says no version approves as before')
check(await waiting(), [w0 - 1, w0 - 1], '…and nothing of the two waits any more')

await as(U.lee, FINANCE)
const inbox = await one('SELECT public.payment_requests_for_finance()')
check(inbox.filter(r => [booth.id, key].includes(r.id)).map(r => [r.requestNo, r.status, r.attached]).sort(), [[p.requestNo, 'with_finance', null], [booth.requestNo, 'with_finance', null]].sort(),
  'Finance has both; what each was for is Marketing’s, and is not said to whoever does not read Marketing')
const voucher = async (n, no) => { await asSystem(); await q(`INSERT INTO public.payment_vouchers (id, status, voucher_no, payment_date) VALUES ($1, 'draft', $2, '2026-12-26')`, [id(n), no]); return id(n) }
const [PV1, PV2] = [await voucher(951, 'HV-PV-202612-0101'), await voucher(952, 'HV-PV-202612-0102')]
await as(U.lee, FINANCE)
const pv = await one('SELECT public.payment_requests_for_pv($1)', [[booth.id]])
check([pv.requests[0].payeeName, pv.files.length], ['Bright Print', 1], 'Create PV starts from it, its invoice with it')
await one('SELECT public.payment_requests_attach_pv($1, $2, $3::jsonb)', [[booth.id], PV1, '[]'])
await one('SELECT public.payment_requests_attach_pv($1, $2, $3::jsonb)', [[key], PV2, '[]'])
let [ali, mei] = [await byId(booth.id, U.ali), await byId(key)]
check([ali.status, ali.pvNo, ali.paidOn, mei.status, mei.pvNo], ['in_pv', 'HV-PV-202612-0101', null, 'in_pv', 'HV-PV-202612-0102'], 'each on its voucher, not paid yet')
check((await peek(`SELECT bank, account_no FROM public.payment_voucher_payees WHERE voucher_id = $1`, [PV1]))[0], { bank: 'CIMB Bank', account_no: '8001234567' }, 'the voucher pays into the account that was typed')
await saveNo(U.ali, PIC, booth.id, payment('Backdrop print', '2425', PRINT), true, /can no longer be changed/, 'on its way it is changed by nobody')
await asSystem()
await q(`UPDATE public.payment_vouchers SET status = 'approved' WHERE id = ANY ($1)`, [[PV1, PV2]])
await q(`UPDATE public.payment_vouchers SET status = 'paid', executed_at = '2026-12-27T17:30:00Z' WHERE id = ANY ($1)`, [[PV1, PV2]])
;[ali, mei] = [await byId(booth.id, U.ali), await byId(key)]
check([ali.status, ali.requestNo, ali.paidOn, ali.attached.name, mei.status, mei.requestNo, mei.paidOn, mei.attached.name],
  ['paid', booth.requestNo, '2026-12-26', 'Mid Valley fair', 'paid', p.requestNo, '2026-12-26', 'CNY sofa reels'], 'both paid, on the numbers they were sent with, on the day of the voucher, still for what they were for')
await asSystem()
await q(`UPDATE public.payment_vouchers SET payment_date = NULL WHERE id = $1`, [PV1])
check((await byId(booth.id, U.ali)).paidOn, '2026-12-28', 'a voucher without a date: the office’s day it was marked paid')

// The manager's own goes straight to Finance.
const own = await save(U.josiah, HEAD, null, claim('Fuel and toll, hall visit', '124.60', { attach: { kind: 'campaign', id: C.fair }, files: [await upload(U.josiah)] }), true)
check([own.status, own.needsApproval, own.payeeBank], ['with_finance', false, 'CIMB Bank'], 'the manager’s own claim goes straight to Finance: nobody approves their own')

// Sent back, fixed, sent again: the same number, still for the same thing.
const flyer = await save(U.ali, PIC, null, payment('Flyer print', '320', PRINT, { attach: { kind: 'task', id: T.reels }, files: [await upload(U.ali)] }), true)
await as(U.josiah, HEAD)
await one('SELECT public.payment_request_send_back($1, $2)', [[flyer.id], 'The invoice is for November'])
const back = await byId(flyer.id, U.ali)
check([back.status, back.rejectReason, back.rejectedByName, back.attached.id], ['rejected', 'The invoice is for November', 'Sia Josiah', T.reels], 'sent back, with the reason')
const fixed = await save(U.ali, PIC, flyer.id, payment('Flyer print, December', '320', PRINT, { seen: back.updatedAt, attach: { kind: 'task', id: T.reels } }), true)
check([fixed.requestNo, fixed.status, fixed.rejectReason, fixed.attached.id], [flyer.requestNo, 'pending_approval', null, T.reels], 'fixed and sent again under its number')

// ── Another account than this payee had ─────────────────────────────────────────────────────────────────────────────
const later = async (who, account, name = 'Bright Print') => {
  const r = await save(who, PIC, null, payment('Banner', '560', [name, 'CIMB Bank', account], { attach: { kind: 'none' }, files: [await upload(who)] }), true)
  return r.accountMoved
}
check(await later(U.mei, '8001 2345-67', ' bright print '), false, 'the same account, written another way')
check(await later(U.mei, '8001284567'), true, 'one digit in the middle: said, though its last four are the same')
check(await later(U.siti, '8001284567'), false, '…and once it is the account of the last one, it is not another any more')
check(await later(U.mei, '5142009877', 'Kapas Props'), false, 'a payee nobody paid before')
await as(U.josiah, HEAD)
check((await one('SELECT public.payment_requests_for_approval()')).requests.filter(r => r.accountMoved).length, 1, 'the manager sees which one')
await asSystem()
await q(`UPDATE public.payment_requests SET status = 'cancelled' WHERE payee_account_no = '8001284567'`)
check(await later(U.siti, '8001234567'), false, 'one that was cancelled never was its account')

// ── Taken out of the database, it lets its requests go ──────────────────────────────────────────────────────────────
await asSystem()
await q(`DELETE FROM public.mkt_campaign_links WHERE campaign_id = $1`, [C.fair])
await q(`DELETE FROM public.mkt_campaigns WHERE id = $1`, [C.fair])
check([(await byId(own.id, U.josiah, HEAD)).attached, (await byId(own.id, U.josiah, HEAD)).status], [null, 'with_finance'], 'the request stays, for nothing')

m.done('Marketing claims')
