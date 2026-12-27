// Local PostgreSQL regression for 20261227100000, 20261227160000 and 20261227224500 (2026-12-27 — Marketing View v2, Billing and Builder › Product): a company buys a
// product as a line of its own; what falls in a month is worked out in numeric; a line's month is submitted, taken back, imported by
// Finance as a project's is, and its invoice says how it stands; a product is a name, workflows and one price; New Task knows a line's
// workflows. Marketing's migrations run in production's order (marketing-db.mjs), Finance's invoices beside them. No live I/O.
import { id, MAKER, MANAGER, marketingDb, S, STAFF, U, VIEW } from './marketing-db.mjs'

const MIG = '20261227100000_marketing_sold_lines.sql'
/** What the review found once that one was live. */
const AFTER = '20261227160000_marketing_sold_lines_after_the_month.sql'
/** Builder › Product › Sold: a line cancelled with what was submitted of it; one that ended sold again. */
const TAB = '20261227224500_marketing_sold_tab.sql'
// Minutes (20261227060000) ran between the two.
const m = await marketingDb({ until: '20261227090000', skip: ['20261227060000_marketing_minutes_v3.sql'] })
const { q, one, peek, peek1, as, asSystem, check, refuses } = m
const FINANCE = ['billing.view', 'billing.create', 'billing.edit']

// ── It starts from production's bodies (md5(prosrc) without \r, read 2026-12-27) ────────────────────────────────────
const PRODUCTION = {
  'mkt_billing(date)': '0672d7dd55612c8d913f241acedd96e0', 'mkt_bill_confirm(date,uuid[])': 'b88a91da600813644e9e7e2d8ae024e0',
  'mkt_bill_withdraw(uuid)': 'e85c5a47d85cdf0a93c4c45c09e27120', 'mkt_bill_due(date,date)': 'b830f1a45c23f9b52d311e1b13ba4498',
  'mkt_bill_import_preview(date)': '19310e6632630089f165d0545fce4d01', 'mkt_bill_import(date)': '2c3b06e9e17dd28bdc43f6ce7058d47a',
  'mkt_quote_book()': '657b1443f360737d5e8fb8e23504f330', 'mkt_products()': '83dc6f5db8dac6d5f6a937b367874e4d',
  'mkt_product_save(uuid,integer,jsonb)': 'e32a505879e4e9e13d411eced8ba8c57', 'mkt_product_groups(jsonb,boolean)': 'b18040b5710e3efa1d92e26903f0dae6',
  'mkt_product_in_effect(uuid)': 'b1aeec2ee9c6adf45db8a246eb9f7111', 'mkt_new_task(jsonb)': 'b79ee17ee55f29a377666e62548fa087',
  'mkt_workflows()': '5921ebe728f4b52596dcdaaf4264af1c', 'mkt_workflow_delete(uuid,integer)': '97813041222215fbce18d2054a85f0cd',
  'mkt_wf_category_delete(uuid)': '25afedb2f490e42540e95947c70a4d5c',
}
// Production's copies of these three carry none of their migration's comments; nothing else differs.
const BARE = ['mkt_quote_book()', 'mkt_products()', 'mkt_product_save(uuid,integer,jsonb)']
const body = fn => peek1(`SELECT md5(CASE WHEN $2 THEN regexp_replace(s, '^[ \t]*--[^\n]*\n', '', 'gn') ELSE s END)
                            FROM (SELECT replace(prosrc, chr(13), '') AS s FROM pg_proc WHERE oid = $1::regprocedure) x`, [`public.${fn}`, BARE.includes(fn)])
for (const [fn, md5] of Object.entries(PRODUCTION)) check(await body(fn), md5, `${fn}: production's own`)

// ── What was billed before the lines ────────────────────────────────────────────────────────────────────────────────
const TODAY = await peek1(`SELECT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date::text`)
const MONTH = `${TODAY.slice(0, 7)}-01`
const at = n => { const [y, mo] = MONTH.split('-').map(Number); const k = y * 12 + mo - 1 + n; return `${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, '0')}-01` }
const mon = day => `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(day.slice(5, 7)) - 1]}'${day.slice(2, 4)}`
const LAST = at(-1), NEXT = at(1)
await asSystem()
await q(`INSERT INTO public.companies (id, name, short_code) VALUES ($1, 'Houzs Century', 'HC')`, [id(102)])
await q(`INSERT INTO public.mkt_subsidiaries (id, company_id, code, name, dot, sort_order) VALUES ($1, $2, 'HC', 'Houzs Century', 'oklch(.6 .1 20)', 30)`, [id(702), id(102)])
await q(`INSERT INTO public.mkt_subsidiaries (id, code, name, dot, sort_order) VALUES ($1, 'GYM', 'Iron Gym', 'oklch(.6 .1 20)', 900)`, [id(703)])
const CAR = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`), HC = id(702), GYM = id(703)

await as(U.josiah, MANAGER)
const minutes = await one(`SELECT public.mkt_minutes_save(NULL, NULL, $1::jsonb)`, [JSON.stringify({ name: 'Kickoff', fields: [{ id: 'f1', name: 'Kickoff', type: 'Title' },
  { id: 'f2', name: 'Project', type: 'Project link', lock: true }, { id: 'f3', name: 'Attendees', type: 'People', lock: true }], rules: { sign: false, pic: false, project: true, file: false, lock: false } })])
await one(`SELECT public.mkt_minutes_publish($1, $2)`, [minutes.id, minutes.rev])
/** A product as the Product Builder sold them until today: an intake, a price, a version. */
async function package_(name, kind, price) {
  await as(U.josiah, MANAGER)
  const p = await one(`SELECT public.mkt_product_save(NULL, NULL, $1::jsonb)`, [JSON.stringify({ name, kind, intake: minutes.id, price, effectiveFrom: LAST,
    groups: [{ name: 'Work', items: [{ name: 'Poster', qty: 1 }] }] })])
  await one(`SELECT public.mkt_product_publish($1, $2)`, [p.id, p.rev])
  return p.id
}
const OLD = await package_('Old retainer', 'recurring', 900)
const started = await one(`SELECT public.mkt_product_start($1, $2, 900)`, [CAR, OLD])
await asSystem()
await q(`UPDATE public.mkt_projects SET status = 'active', bill_from = $2 WHERE id = $1`, [started.id, LAST])
await as(U.josiah, MANAGER)
await one(`SELECT public.mkt_bill_confirm($1, $2)`, [LAST, [started.id]])
const before = await one(`SELECT public.mkt_billing($1)`, [LAST])

await asSystem()
// A new function's grants as production makes them: none to PUBLIC or anon; signed in and the service role may call it.
await m.db.exec(`ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO authenticated, service_role;`)
await m.run(MIG)
await as(U.josiah, MANAGER)
check(await one(`SELECT public.mkt_billing($1)`, [LAST]), before, 'the month submitted before reads as it did, to the letter')
await asSystem()
await m.run(MIG)
for (const fn of ['mkt_bill_due(date,date)', 'mkt_products()', 'mkt_product_save(uuid,integer,jsonb)', 'mkt_product_groups(jsonb,boolean)', 'mkt_product_in_effect(uuid)']) {
  check(await body(fn), PRODUCTION[fn], `${fn}: untouched`)
}
// The second one starts from the first's as production runs them (read 2026-12-27).
const LIVE = { 'mkt_sold_add(uuid,uuid,uuid,date)': 'a46e20c4aa16fea367eccf7d7849fa2e', 'mkt_sold_save(uuid,integer,jsonb)': 'b02fea7a573a4038d5b1e2cd938017bd',
  'mkt_sold_cut(uuid,integer,date)': '10d01508ec99ffbc6dd8e53473890109', 'mkt_bill_confirm(date,uuid[],jsonb)': '523d4b31da60cb8f2bc5762f782e382b' }
for (const [fn, md5] of Object.entries(LIVE)) check(await body(fn), md5, `${fn}: production's own`)
await m.run(AFTER)
const swapped = await Promise.all(Object.keys(LIVE).map(body))
await m.run(AFTER)
check([await Promise.all(Object.keys(LIVE).map(body)), swapped.some(x => Object.values(LIVE).includes(x))], [swapped, false], 'run twice, it changes nothing more')
// The third puts two functions beside them, and touches none.
const NEW = ['mkt_sold_cancel(uuid,integer,date,uuid[])', 'mkt_sold_again(uuid,uuid,integer,date)']
const others = () => peek(`SELECT p.oid::regprocedure::text AS fn, md5(prosrc) AS md5, proacl::text AS acl FROM pg_proc p
                             WHERE pronamespace = 'public'::regnamespace AND proname NOT IN ('mkt_sold_cancel', 'mkt_sold_again') ORDER BY 1`)
const beside = await others()
await m.run(TAB)
const added = await Promise.all(NEW.map(body))
await m.run(TAB)
check([await others(), await Promise.all(NEW.map(body))], [beside, added], 'two functions more, run once or twice; no other touched')
// The fourth (validate-marketing-bill-ties.mjs): all that follows holds with it too.
await m.run('20261227234000_marketing_bills_and_their_tasks.sql')

// ── Who may call what; nobody reads the tables ──────────────────────────────────────────────────────────────────────
const may = (role, fn) => peek1(`SELECT has_function_privilege($1, $2, 'EXECUTE')`, [role, `public.${fn}`])
const OPEN = ['mkt_bill_book()', 'mkt_bill_confirm(date,uuid[],jsonb)', 'mkt_bills_withdraw(uuid[])', 'mkt_sold_add(uuid,uuid,uuid,date)',
  'mkt_sold_save(uuid,integer,jsonb)', 'mkt_sold_cut(uuid,integer,date)', ...NEW, 'mkt_sold_restore(uuid)', 'mkt_sold_task(uuid,uuid)',
  'mkt_pack_save(uuid,integer,jsonb,boolean,uuid)', 'mkt_pack_copy(uuid,uuid)', 'mkt_pack_undo(uuid,integer)']
const HELPERS = ['mkt_sold_due(date,date,uuid)', 'mkt_sold_hold(uuid,integer)', 'mkt_sold_flows()', 'mkt_pack_groups(jsonb,boolean)', 'mkt_pack_free(text,uuid)', 'mkt_task_pack(jsonb)']
for (const fn of OPEN) check([await may('anon', fn), await may('authenticated', fn)], [false, true], `${fn}: signed in only`)
for (const fn of HELPERS) check([await may('anon', fn), await may('authenticated', fn), await may('service_role', fn)], [false, false, true], `${fn}: the functions' own`)
check(await peek1(`SELECT bool_and(p.prosecdef AND p.proconfig @> ARRAY['search_path=public']) FROM pg_proc p WHERE p.oid = ANY ($1::regprocedure[])`,
  [[...OPEN, ...HELPERS].map(f => `public.${f}`)]), true, 'each runs as its owner, in public alone')
check(await peek(`SELECT count(*)::int AS n FROM pg_proc WHERE proname = 'mkt_bill_confirm'`), [{ n: 1 }], 'one mkt_bill_confirm: a call with two arguments has one to go to')
for (const t of ['mkt_sold', 'mkt_sold_prices']) {
  check(await peek(`SELECT relrowsecurity AS rls, (SELECT count(*)::int FROM pg_policies WHERE tablename = $1) AS policies FROM pg_class WHERE oid = $2::regclass`, [t, `public.${t}`]),
    [{ rls: true, policies: 0 }], `${t}: row security on, no policy`)
  await as(U.josiah, MANAGER)
  await refuses(`SELECT * FROM public.${t}`, [], /permission denied/, `${t}: nobody's to read`)
  check((await peek(`SELECT area, reads, mode FROM public.audit_registered WHERE t = $1`, [t]))[0], { area: 'Billing', reads: ['billing', 'treasury'], mode: 'all' }, `${t}: on the audit trail`)
}
const NIL = id(999)
await as(U.mei, MAKER)
for (const [sql, params] of [['mkt_bill_book()', []], ['mkt_sold_add($1, $2, $3, $4)', [id(800), CAR, NIL, MONTH]], [`mkt_sold_save($1, 1, '{"note":"x"}')`, [NIL]],
  ['mkt_sold_cut($1, 1, $2)', [NIL, MONTH]], ['mkt_sold_cancel($1, 1, $2, ARRAY[$1::uuid])', [NIL, MONTH]], ['mkt_sold_again($1, $1, 1, $2)', [NIL, MONTH]], ['mkt_sold_restore($1)', [NIL]], ['mkt_sold_task($1, $1)', [NIL]], ['mkt_bill_confirm($1, $2)', [MONTH, [NIL]]],
  ['mkt_bills_withdraw($1)', [[NIL]]], [`mkt_pack_save(NULL, NULL, '{}')`, []], ['mkt_pack_copy($1, $1)', [NIL]], ['mkt_pack_undo($1, 1)', [NIL]]]) {
  await refuses(`SELECT public.${sql}`, params, /manager/, `${sql.split('(')[0]}: the manager's`)
}

// ── Builder › Product ───────────────────────────────────────────────────────────────────────────────────────────────
await as(U.josiah, MANAGER)
const products = () => one(`SELECT public.mkt_products()`).then(r => r.products)
const named = async name => (await products()).find(p => p.name === name)
const flows = Object.fromEntries((await peek(`SELECT id, version, public.mkt_flow_called(action, tname) AS name FROM public.mkt_workflows`)).map(w => [w.name, w]))
const SEEDS = { '2 posts': ['one', [['Reels video', 2]]], 'Social media package': ['recurring', [['Reels video', 2], ['Social media poster', 4]]],
  'Fair package': ['one', [['Fair booth', 1], ['Banner', 2], ['Media buying', 1]]], 'Product launch': ['one', [['Product photos', 1], ['Landing page', 1], ['Reels video', 1]]],
  'Monthly ads': ['recurring', [['Media buying', 1], ['Social media poster', 2]]], 'Outlet opening': ['one', [['Banner', 2], ['Reels video', 1], ['Social media poster', 3]]] }
const flowName = wf => Object.values(flows).find(f => f.id === wf)?.name
const inIt = groups => groups.flatMap(g => g.items.map(i => [flowName(i.workflow), i.qty]))
check((await products()).filter(p => p.name in SEEDS).map(p => [p.name, p.status, p.kind, p.price, inIt(p.groups)]).sort(),
  Object.entries(SEEDS).map(([name, [kind, lines]]) => [name, 'draft', kind, null, lines]).sort(), "the handoff's six: drafts, their workflows, no price")
check((await one(`SELECT public.mkt_bill_book()`)).goods.map(g => g.name), ['Old retainer'], 'a draft is not sold')

const reels = flows['Reels video'].id, poster = flows['Social media poster'].id
const lines = (...rows) => [{ name: '', items: rows.map(([workflow, qty]) => ({ name: '', qty, workflow })) }]
const packSave = (pid, rev, patch, publish = false) => one(`SELECT public.mkt_pack_save($1, $2, $3::jsonb, $4)`, [pid, rev, JSON.stringify(patch), publish])
let pack = await packSave(null, null, { name: '  Weekly   posts ', kind: 'recurring', groups: lines([reels, 2], [poster, 1]) })
check([pack.rev, pack.version, pack.name, pack.saved], [1, 0, 'Weekly posts', false], 'a new product: a draft, its name tidied')
check((await named('Weekly posts')).groups, [{ name: '', items: [{ qty: 2, name: '', workflow: reels }, { qty: 1, name: '', workflow: poster }] }],
  "a workflow in a draft keeps no name of its own: it is called what the workflow is called")
await refuses(`SELECT public.mkt_pack_save($1, 7, '{"price": 5}')`, [pack.id], /changed this product since you opened it/, 'a draft changed since is not written over')
check((await peek(`SELECT count(*)::int AS n FROM public.mkt_product_versions WHERE product_id = $1`, [pack.id]))[0].n, 0, '…nothing kept of it')
const second = await packSave(null, null, { name: 'weekly posts' })
check(second.name, 'weekly posts 2', 'two never share a name, whatever the case')
const nameless = await packSave(null, null, {})
check([nameless.name, nameless.rev], ['', 1], 'one just added: no name yet')
await refuses(`SELECT public.mkt_pack_save($1, 1, '{}', true)`, [nameless.id], /Name the product first/, 'Save asks for its name')
check((await packSave(null, null, {})).name, '', 'two without a name are not two of a name')
pack = await packSave(pack.id, pack.rev, {}, true)
check([pack.version, pack.saved, pack.rev], [1, true, 1], 'Save: kept, and on the list at once — no price asked, none invented')
const version = (pid, v) => peek(`SELECT name, kind, groups, intake_id, price, effective_from::text AS from, note FROM public.mkt_product_versions WHERE product_id = $1 AND version = $2`, [pid, v]).then(r => r[0])
const saved = Object.fromEntries(Object.entries(flows).map(([n, f]) => [n, f.version > 0]))
check(await version(pack.id, 1), { name: 'Weekly posts', kind: 'recurring', intake_id: null, price: null, from: TODAY, note: '2 reels video + 1 social media poster / month',
  groups: [{ name: 'Workflows', items: [{ qty: 2, name: 'Reels video', workflow: reels, ...(saved['Reels video'] ? { workflowVersion: flows['Reels video'].version } : {}) },
    { qty: 1, name: 'Social media poster', workflow: poster, ...(saved['Social media poster'] ? { workflowVersion: flows['Social media poster'].version } : {}) }] }] },
  'the version: named by its workflows, no intake, no price')
check((await packSave(pack.id, pack.rev, {}, true)).version, 1, 'saved again unchanged: no version more')
pack = await packSave(pack.id, pack.rev, { price: 1900.5 })
check([pack.rev, pack.version, pack.saved], [2, 1, false], 'a price typed: a draft over what is on the list')
const good = async name => (await one(`SELECT public.mkt_bill_book()`)).goods.find(g => g.name === name)
check((await good('Weekly posts')).price, null, '…which still has none')
pack = await packSave(pack.id, pack.rev, { price: 1900 }, true)
check([(await good('Weekly posts')).price, pack.version, pack.saved], [1900, 2, true], 'saved: on the list at RM 1,900, one more version')
check((await good('Weekly posts')).items, [{ n: 2, flow: reels, icon: 'video', name: 'Reels video', saved: saved['Reels video'] },
  { n: 1, flow: poster, icon: 'share', name: 'Social media poster', saved: saved['Social media poster'] }], 'what is in it, by the workflow as it is now')
pack = await packSave(pack.id, pack.rev, { name: 'Posts weekly', price: 2500, groups: lines([poster, 9]) })
pack = await one(`SELECT public.mkt_pack_undo($1, $2)`, [pack.id, pack.rev])
check([pack.saved, pack.version], [true, 2], 'undone: nothing to save')
const back = await named('Weekly posts')
check([back.price, back.changed, inIt(back.groups)], [1900, false, [['Reels video', 2], ['Social media poster', 1]]], '…the draft is what is on the list again')
await refuses(`SELECT public.mkt_pack_undo($1, 1)`, [second.id], /never saved/, 'one never saved has nothing to go back to')
await refuses(`SELECT public.mkt_pack_save($1, $2, '{"price": -1}')`, [pack.id, pack.rev], /ringgit and sen/, 'a price below zero refused')
await refuses(`SELECT public.mkt_pack_save($1, $2, $3::jsonb)`, [pack.id, pack.rev, JSON.stringify({ groups: lines([NIL, 1]) })], /not there/, 'a workflow that is not there refused')
check((await packSave(pack.id, pack.rev, { price: 0 })).rev, pack.rev + 1, 'a price of nothing is no price')
check((await named('Weekly posts')).price, null, '…kept as none')
pack = await one(`SELECT public.mkt_pack_undo($1, $2)`, [pack.id, pack.rev + 1])
// As the Builder asks: under the id its page calls it by, each save with a key of its own — asked again for want of an answer, it is done once.
{
  const [K1, K2, K3] = [701, 702, 703].map(id)
  const keyed = (pid, rev, patch, publish, key) => one(`SELECT public.mkt_pack_save($1, $2, $3::jsonb, $4, $5)`, [pid, rev, JSON.stringify(patch), publish, key])
  const MINE = id(700)
  const count = () => peek1(`SELECT count(*)::int FROM public.mkt_products`)
  const made = [await keyed(MINE, null, { name: 'Keyed', groups: lines([poster, 2]) }, false, K1), await count(), await keyed(MINE, null, { name: 'Keyed', groups: lines([poster, 2]) }, false, K1), await count()]
  check([made[0].id, made[0].name, made[2], made[3]], [MINE, 'Keyed', made[0], made[1]], 'made under the id the page gave; asked again: the same answer, no second one')
  const twice = [await keyed(MINE, 1, { price: 700 }, true, K2), await keyed(MINE, 1, { price: 700 }, true, K2)]
  check([twice[1], twice[0].version, twice[0].rev], [twice[0], 1, 2], 'a Save asked again: one version')
  await keyed(MINE, 2, { price: 800 }, false, K3)
  await refuses(`SELECT public.mkt_pack_save($1, 1, '{"price": 700}', true, $2)`, [MINE, K2], /changed this product since you opened it/, '…unless it was changed since')
  await refuses(`SELECT public.mkt_pack_save($1, 1, '{}', false, $2)`, [NIL, K1], /not there any more/, 'one that is not there is not made again by a change of it')
  // A copy: all of it, also what the page does not show.
  await one(`SELECT public.mkt_product_save($1, 3, '{"cost": 300, "description": "For the shops"}')`, [MINE])
  await one(`SELECT public.mkt_product_account($1, $2)`, [MINE, (await one(`SELECT public.mkt_products()`)).accounts[0].code])
  const [COPY, AGAIN] = [704, 705].map(id)
  const copies = [await one(`SELECT public.mkt_pack_copy($1, $2)`, [MINE, COPY]), await one(`SELECT public.mkt_pack_copy($1, $2)`, [MINE, COPY]), await one(`SELECT public.mkt_pack_copy($1, $2)`, [MINE, AGAIN])]
  check([copies.map(c => c.name), copies[1]], [['Keyed copy', 'Keyed copy', 'Keyed copy 2'], copies[0]], 'a copy under its own id and name; asked twice, one copy')
  const [src, dup] = [await named('Keyed'), await named('Keyed copy')]
  check([dup.id, dup.status, dup.version, dup.price, dup.cost, dup.description, dup.account, dup.groups], [COPY, 'draft', 0, 800, 300, 'For the shops', src.account, src.groups], '…a draft with everything its original holds')
  check(!!src.account, true, '…the account its money is posted to among them')
  await refuses(`SELECT public.mkt_pack_copy($1, $2)`, [NIL, id(706)], /not there any more/, 'nothing to copy: said')
  for (const p of [MINE, COPY, AGAIN]) await one(`SELECT public.mkt_product_delete($1, $2)`, [p, (await products()).find(x => x.id === p).rev])
  await refuses(`SELECT public.mkt_pack_save($1, NULL, '{"name": "Keyed"}', false, $2)`, [MINE, K3], /not there any more/, 'one deleted does not come back under its id')
}
// A price typed in the Product List is there for quotations; one without is not.
const quoteBook = async () => (await one(`SELECT public.mkt_quote_book()`)).packages.map(p => p.name).sort()
check(await quoteBook(), ['Old retainer', 'Weekly posts'], 'quoted: what has a price')
let free = await packSave(null, null, { name: 'Free advice', groups: lines([poster, 1]) }, true)
check([await quoteBook(), (await good('Free advice'))?.price], [['Old retainer', 'Weekly posts'], null], 'one without: on the billing list, in no quotation')
await one(`SELECT public.mkt_product_set_status($1, 'retired')`, [free.id])
check(await good('Free advice'), undefined, 'retired: off the list')
free = await packSave(free.id, free.rev, { name: 'Free advice' })
check((await named('Free advice')).status, 'draft', '…changed: a draft again')
await one(`SELECT public.mkt_product_delete($1, $2)`, [free.id, free.rev])
check(await named('Free advice'), undefined, 'deleted as before')

// ── A product put on a company's bill ───────────────────────────────────────────────────────────────────────────────
const ADS = (await packSave((await named('Monthly ads')).id, 1, { price: 1900 }, true)).id
const FAIR = (await packSave((await named('Fair package')).id, 1, { price: 1000 }, true)).id
const book = async () => one(`SELECT public.mkt_bill_book()`)
const line = async lid => (await book()).lines.find(l => l.id === lid)
const cells = async lid => Object.fromEntries((await line(lid)).months.map(c => [c.month, [c.is, c.amount, c.part]]))
let n = 500
const add = async (sub, product, month = MONTH) => { const lid = id(++n); await one(`SELECT public.mkt_sold_add($1, $2, $3, $4)`, [lid, sub, product, month]); return lid }
const save = async (lid, patch) => one(`SELECT public.mkt_sold_save($1, $2, $3::jsonb)`, [lid, (await line(lid)).rev, JSON.stringify(patch)])

const A = await add(CAR, ADS)
let a = await line(A)
check([a.co, a.product, a.name, a.note, a.kind, a.first, a.last, a.over, a.rev, a.project], [CAR, ADS, 'Monthly ads', '', 'recurring', MONTH, null, 1, 1, null], 'on the bill, as the product is sold')
check(a.prices, [{ month: MONTH, amount: 1900, given: TODAY }], '…at its list price')
check([a.months.length, a.months[0], a.months.at(-1)], [13, { month: MONTH, part: 1, amount: 1900, is: 'open', bill: null }, { month: at(12), part: 1, amount: 1900, is: 'soon', bill: null }],
  'due this month; every month to come after it, a year ahead')
check(a.items.map(i => [i.name, i.n]), [['Media buying', 1], ['Social media poster', 2]], 'what is in it')
check(await one(`SELECT public.mkt_sold_add($1, $2, $3, $4)`, [A, CAR, ADS, MONTH]), { id: A, rev: 1 }, 'pressed again: the same line')
await refuses(`SELECT public.mkt_sold_add($1, $2, $3, $4)`, [A, HC, ADS, MONTH], /somebody else/, '…never another company’s')
check((await book()).lines.filter(l => l.co === CAR && !l.project).length, 1, '…there once')
await refuses(`SELECT public.mkt_sold_add($1, $2, $3, $4)`, [id(801), CAR, ADS, LAST], /gone by/, 'a month gone by takes no line')
await refuses(`SELECT public.mkt_sold_add($1, $2, $3, $4)`, [id(801), CAR, ADS, at(13)], /year ahead/, 'nor one over a year ahead')
await refuses(`SELECT public.mkt_sold_add($1, $2, $3, $4)`, [id(801), NIL, ADS, MONTH], /Pick the company/, 'nor no company')
await refuses(`SELECT public.mkt_sold_add($1, $2, $3, $4)`, [id(801), CAR, second.id, MONTH], /not on the list/, 'nor a product still a draft')
await refuses(`SELECT public.mkt_sold_add($1, $2, $3, NULL)`, [id(801), CAR, ADS], /Pick the month/, 'nor no month')
const NOPRICE = await add(CAR, (await packSave(null, null, { name: 'Unpriced', groups: lines([poster, 1]) }, true)).id)
check((await line(NOPRICE)).prices, [{ month: MONTH, amount: null, given: TODAY }], 'a product without a price: none on the line either')
check((await line(NOPRICE)).months, [{ month: MONTH, part: 1, amount: null, is: 'open', bill: null }], '…its month says so')

// The product changed since: the line stays as it was sold.
await packSave(ADS, (await named('Monthly ads')).rev, { name: 'Ads by the month', price: 2100, groups: lines([poster, 5]) }, true)
a = await line(A)
check([a.name, a.months[0].amount, a.items.map(i => i.n)], ['Monthly ads', 1900, [1, 2]], 'its name, its price and what is in it: as it was sold')

// ── A line changed: only what was sent, on the count it was read at ────────────────────────────────────────────────
check(await save(A, { note: '  Dealers   north ' }), { id: A, rev: 2 }, 'what for')
check((await line(A)).note, 'Dealers north', '…tidied')
await refuses(`SELECT public.mkt_sold_save($1, 1, '{"note": "Others"}')`, [A], /Sia Josiah changed Monthly ads since you opened it/, 'read before somebody changed it: refused')
check(await peek1(`SELECT note FROM public.mkt_sold WHERE id = $1`, [A]), 'Dealers north', '…and nothing written')
await refuses(`SELECT public.mkt_sold_save($1, 2, $2::jsonb)`, [A, JSON.stringify({ note: 'x'.repeat(41) })], /40 characters/, 'what for: 40 characters')
await refuses(`SELECT public.mkt_sold_save($1, 2, '{}')`, [A], /Nothing to save/, 'nothing sent')
await refuses(`SELECT public.mkt_sold_save($1, 1, '{"note": "x"}')`, [NIL], /not on the bill any more/, 'a line that is not there')
await refuses(`SELECT public.mkt_sold_save($1, 2, '{"over": 3}')`, [A], /1 to 12/, 'a recurring line is not spread')
await save(A, { price: { month: at(2), amount: 2500 } })
check(Object.values(await cells(A)).slice(0, 5).map(c => c[1]), [1900, 1900, 2500, 2500, 2500], 'a price changed in a month counts from that month on')
await save(A, { price: { month: at(1), amount: 2000.05 } })
check(Object.values(await cells(A)).slice(0, 5).map(c => c[1]), [1900, 2000.05, 2500, 2500, 2500], '…a step between two others is a step')
await save(A, { price: { month: at(1), amount: 1900 } })
check((await line(A)).prices, [{ month: MONTH, amount: 1900, given: TODAY }, { month: at(2), amount: 2500, given: TODAY }], 'put back to what it was: no step there')
for (const [price, what] of [[{ month: MONTH, amount: 0 }, 'nothing'], [{ month: MONTH, amount: 10.005 }, 'a tenth of a sen'], [{ month: MONTH, amount: -5 }, 'less than nothing'],
  [{ month: MONTH, amount: 1e13 }, 'more than the invoice holds'], [{ month: MONTH, amount: '12' }, 'words'], [{ month: '2026-13-01', amount: 5 }, 'no month']]) {
  await refuses(`SELECT public.mkt_sold_save($1, $2, $3::jsonb)`, [A, (await line(A)).rev, JSON.stringify({ price })], /ringgit and sen|Pick the month/, `a price of ${what} refused`)
}

// ── Once, over some months: the last takes the rounding ─────────────────────────────────────────────────────────────
const F = await add(CAR, FAIR)
check(await cells(F), { [MONTH]: ['open', 1000, 1] }, 'a one-time line: its month alone')
await save(F, { over: 3 })
check(await cells(F), { [MONTH]: ['open', 333.33, 1], [at(1)]: ['soon', 333.33, 2], [at(2)]: ['soon', 333.34, 3] }, 'RM 1,000 over three: 333.33 · 333.33 · 333.34')
const twin = [[1000, 3], [100, 7], [99.99, 12], [2600, 12], [12, 12], [0.05, 1], [1234.56, 4], [200, 3], [9999999.99, 6]]
for (const [price, over] of twin) {
  await save(F, { price: { month: MONTH, amount: price }, over })
  const parts = Object.values(await cells(F)).map(c => Math.round(c[1] * 100))
  const part = Math.round(price * 100 / over)
  check([parts.reduce((x, y) => x + y, 0), parts.slice(0, -1), parts.length], [Math.round(price * 100), Array(over - 1).fill(part), over], `RM ${price} over ${over}: not a sen lost`)
}
await refuses(`SELECT public.mkt_sold_save($1, $2, '{"over": 12, "price": {"month": "${MONTH}", "amount": 11.99}}')`, [F, (await line(F)).rev], /RM 1 a month/, 'less than RM 1 a month is not spread')
for (const over of [0, 13, 2.5, 'x']) await refuses(`SELECT public.mkt_sold_save($1, $2, $3::jsonb)`, [F, (await line(F)).rev, JSON.stringify({ over })], /1 to 12/, `over ${over} refused`)
await save(F, { price: { month: at(1), amount: 1000 }, over: 1 })
check((await line(F)).prices, [{ month: MONTH, amount: 1000, given: TODAY }], 'a one-time line has one price, whatever month it is typed in')
await save(F, { kind: 'recurring' })
check([(await line(F)).over, Object.keys(await cells(F)).length], [1, 13], 'recurring instead: every month')
await save(F, { price: { month: at(3), amount: 1200 }, last: at(5) })
await save(F, { kind: 'one', over: 2 })
check([(await line(F)).prices, (await line(F)).last, Object.values(await cells(F)).map(c => c[1])], [[{ month: MONTH, amount: 1000, given: TODAY }], null, [500, 500]], 'one-time again: one price, no end of its own')
await refuses(`SELECT public.mkt_sold_save($1, $2, '{"kind": "weekly"}')`, [F, (await line(F)).rev], /Recurring or one-time/, 'nothing else')

// ── Until when ──────────────────────────────────────────────────────────────────────────────────────────────────────
await save(A, { last: at(3) })
check(Object.keys(await cells(A)), [MONTH, at(1), at(2), at(3)], 'until a month: that one still billed')
await refuses(`SELECT public.mkt_sold_save($1, $2, $3::jsonb)`, [A, (await line(A)).rev, JSON.stringify({ last: LAST })], /on its bills already/, 'never before its first')
await refuses(`SELECT public.mkt_sold_save($1, $2, '{"last": "soon"}')`, [A, (await line(A)).rev], /last month/, 'nor no month')
await save(F, { last: at(1) })
check((await line(F)).last, null, 'a one-time line ends by itself: its own last month is no stop')
await save(A, { last: null })
check(Object.keys(await cells(A)).length, 13, 'until it is stopped')

// ── Submit bill: the month's lines, each kept with its amount and its words ─────────────────────────────────────────
const submit = (ids, month = MONTH, seen = null) => one(`SELECT public.mkt_bill_confirm($1, $2, $3::jsonb)`, [month, ids, seen && JSON.stringify(seen)])
await refuses(`SELECT public.mkt_bill_confirm($1, $2)`, [NEXT, [A]], /still to come/, 'a month to come is not submitted')
await refuses(`SELECT public.mkt_bill_confirm($1, $2)`, [LAST, [A]], /Monthly ads is not billed in/, 'nor one before its first')
await refuses(`SELECT public.mkt_bill_confirm($1, $2)`, [MONTH, [A, NOPRICE]], /Unpriced: give it its amount first/, 'nor a line without a price')
check((await line(A)).months[0].is, 'open', '…and nothing of what was sent beside it')
await refuses(`SELECT public.mkt_bill_confirm($1, $2, $3::jsonb)`, [MONTH, [A], JSON.stringify({ [A]: 1800 })], /Monthly ads is RM 1,900\.00 now: nothing was submitted/, 'another amount than the page showed: nothing submitted')
let r = await submit([A, F, started.id, A], MONTH, { [A]: 1900, [F]: 500, [started.id]: 900 })
check([r.confirmed, r.bills.map(b => [b.line, b.amount]).sort(), r.month], [3, [[A, 1900], [F, 500], [started.id, 900]].sort(), MONTH], 'three submitted: two sold, one a product project’s')
const words = lid => peek1(`SELECT words FROM public.mkt_bills WHERE coalesce(sold_id, project_id) = $1 AND month = $2 AND status = 'confirmed'`, [lid, MONTH])
check([await words(A), await words(F), await words(started.id)], [`Monthly ads, Dealers north - ${mon(MONTH)}`, `Fair package (1 of 2) - ${mon(MONTH)}`, `Old retainer - ${mon(MONTH)}`], 'their words: what it is, what for, which part')
check((await submit([A, F])).confirmed, 0, 'submitted twice: once')
check(await peek1(`SELECT count(*)::int FROM public.mkt_bills WHERE sold_id = $1 AND status = 'confirmed'`, [A]), 1, '…one live bill for a line and a month')
const cell = async (lid, month = MONTH) => (await line(lid)).months.find(c => c.month === month)
const onBill = await cell(A)
check([onBill.is, onBill.amount, onBill.bill.on, onBill.bill.by, onBill.bill.no, onBill.bill.billed, onBill.bill.paid], ['sub', 1900, TODAY, 'SIA', null, null, null], 'Submitted: who and when, no invoice yet')
check((await cell(A, NEXT)).is, 'soon', '…next month still to come')
check([r.lines.filter(l => l.sold).map(l => [l.title, l.note, l.project, l.track, l.kind, l.part, l.over, l.amount, l.bill?.words]).sort(), r.lines.some(l => l.project === started.id)],
  [[['Fair package', '', null, '', 'one', 1, 2, 500, `Fair package (1 of 2) - ${mon(MONTH)}`], ['Monthly ads', 'Dealers north', null, '', 'recurring', 1, 1, 1900, `Monthly ads, Dealers north - ${mon(MONTH)}`],
    ['Unpriced', '', null, '', 'one', 1, 1, null, undefined]].sort(), true], 'the month by line: what is sold beside the projects')

// What is submitted stays as it was.
await refuses(`SELECT public.mkt_sold_save($1, $2, $3::jsonb)`, [A, (await line(A)).rev, JSON.stringify({ price: { month: MONTH, amount: 5 } })], /submitted already: take it back first/, 'a submitted month keeps its price')
await save(A, { price: { month: NEXT, amount: 2222 } })
check([(await cell(A)).amount, (await cell(A, NEXT)).amount, (await cell(A, at(2))).amount], [1900, 2222, 2500], 'the next one takes a new price: what is submitted untouched')
await refuses(`SELECT public.mkt_sold_save($1, $2, '{"kind": "one"}')`, [A, (await line(A)).rev], /submitted already/, 'nor what kind it is')
await refuses(`SELECT public.mkt_sold_save($1, $2, '{"over": 4}')`, [F, (await line(F)).rev], /submitted already/, 'a price part of which is submitted: its months stay')
await refuses(`SELECT public.mkt_sold_save($1, $2, $3::jsonb)`, [F, (await line(F)).rev, JSON.stringify({ price: { month: NEXT, amount: 9 } })], /its price stays/, '…and its price')
check((await save(F, { note: 'Penang' })).rev > 0, true, '…its words are still free')
check(await words(F), `Fair package (1 of 2) - ${mon(MONTH)}`, '…the bill keeps the ones it was submitted with')

// ── Taken back, one or several ──────────────────────────────────────────────────────────────────────────────────────
const bill = async lid => (await cell(lid)).bill.id
check((await one(`SELECT public.mkt_bill_withdraw($1)`, [await bill(started.id)])).lines.find(l => l.project === started.id).bill, null, 'a project’s, as before')
check((await peek(`SELECT action FROM public.mkt_events WHERE project_id = $1 ORDER BY id DESC LIMIT 2`, [started.id])).map(e => e.action), ['billing withdrawn', 'billing confirmed'], '…its trail says so')
check(await one(`SELECT public.mkt_bills_withdraw($1)`, [[await bill(A), await bill(F)]]), 2, 'two lines at once')
check([(await cell(A)).is, (await cell(F)).is], ['open', 'open'], '…to submit again')
await refuses(`SELECT public.mkt_bills_withdraw($1)`, [[]], /what to take back/, 'nothing picked')
r = await submit([A, F])
await asSystem()
await q(`UPDATE public.mkt_bills SET status = 'withdrawn', withdrawn_by = $2, withdrawn_name = 'Mei', withdrawn_at = now() WHERE id = $1`, [r.bills.find(b => b.line === F).id, U.mei])
await as(U.josiah, MANAGER)
await refuses(`SELECT public.mkt_bills_withdraw($1)`, [r.bills.map(b => b.id)], /withdrawn already|not there|already/, 'one of them taken back by somebody meanwhile: refused')
check((await cell(A)).is, 'sub', '…and none of the others touched')
await submit([F])

// ── Stopped, removed, put back ──────────────────────────────────────────────────────────────────────────────────────
const cut = async (lid, month) => one(`SELECT public.mkt_sold_cut($1, $2, $3)`, [lid, (await line(lid)).rev, month])
check(Object.fromEntries(Object.entries(await cut(A, at(2))).filter(([k]) => k !== 'rev' && k !== 'id')), { did: 'stopped', last: at(1), was: null }, 'stopped in a month: the month before is its last')
check(Object.keys(await cells(A)), [MONTH, at(1)], '…every month until then stays')
await save(A, { last: null })
check(Object.keys(await cells(A)).length, 13, 'and going again')
check((await cut(F, NEXT)).did, 'stopped', 'a one-time line stopped before its last part')
check(await cells(F), { [MONTH]: ['sub', 500, 1] }, '…the part submitted stays')
await save(F, { last: null })
check(Object.keys(await cells(F)).length, 2, '…and put back')
const T = await add(HC, FAIR)
await refuses(`SELECT public.mkt_sold_cut($1, 9, $2)`, [T, MONTH], /changed Fair package since/, 'on the count it was read at')
await refuses(`SELECT public.mkt_sold_cut($1, $2, $3)`, [T, (await line(T)).rev, NEXT], /Fair package is not billed in/, 'nor from a month it is not billed in')
check((await cut(T, MONTH)).did, 'removed', 'nothing submitted of it, in its first month: gone')
check([await line(T), (await book()).lines.some(l => l.co === HC)], [undefined, false], '…off every month')
await refuses(`SELECT public.mkt_bill_confirm($1, $2)`, [MONTH, [T]], /not billed/, '…nor submitted by a page left open')
check((await one(`SELECT public.mkt_sold_restore($1)`, [T])).id, T, 'put back')
check((await cell(T)).amount, 1000, '…as it was')
await cut(T, MONTH)
await asSystem()
await q(`UPDATE public.mkt_sold SET deleted_at = now() - interval '61 minutes' WHERE id = $1`, [T])
await as(U.josiah, MANAGER)
await refuses(`SELECT public.mkt_sold_restore($1)`, [T], /no longer/, '…within the hour')
await refuses(`SELECT public.mkt_sold_restore($1)`, [A], /no longer/, 'one that is there has nothing to be put back')

// ── Finance's import reads a line sold as it reads a project's ──────────────────────────────────────────────────────
await submit([started.id])
const H = await add(HC, ADS)
const G = await add(GYM, FAIR)
await submit([H, G])
await one(`SELECT public.mkt_product_account($1, '5012')`, [ADS])
await as(U.josiah, MANAGER)
await refuses(`SELECT public.mkt_bill_import_preview($1)`, [MONTH], /Billing is not open/, 'the import stays Finance’s')
const NO = k => `HV-INV-${MONTH.slice(0, 4)}${MONTH.slice(5, 7)}-${String(k).padStart(4, '0')}`
await as(U.lee, FINANCE)
const preview = await one(`SELECT public.mkt_bill_import_preview($1)`, [MONTH])
const oldTrack = await peek1(`SELECT track_id FROM public.mkt_projects WHERE id = $1`, [started.id])
check(preview.lines.map(l => [l.party.kind, l.party.name, l.track, l.title, l.words, l.amount, l.account?.code ?? null, l.invoice]), [
  ['subsidiary', 'Carres', oldTrack, await peek1(`SELECT title FROM public.mkt_projects WHERE id = $1`, [started.id]), `Old retainer - ${mon(MONTH)}`, 900, null, null],
  ['subsidiary', 'Carres', 'Recurring', 'Monthly ads', `Monthly ads, Dealers north - ${mon(MONTH)}`, 1900, '5012', null],
  ['subsidiary', 'Carres', 'One-time', 'Fair package', `Fair package, Penang (1 of 2) - ${mon(MONTH)}`, 500, null, null],
  ['client', 'Iron Gym', 'One-time', 'Fair package', `Fair package - ${mon(MONTH)}`, 1000, null, null],
  ['subsidiary', 'Houzs Century', 'Recurring', 'Ads by the month', `Ads by the month - ${mon(MONTH)}`, 2100, '5012', null]].sort((x, y) => {
  const by = v => (v[1] === 'Carres' ? 'CAR' : v[1] === 'Houzs Century' ? 'HC' : v[1]); return by(x) < by(y) ? -1 : by(x) > by(y) ? 1 : 0 }), 'what Finance reads before it imports: each line by its party, its words, its account')
check(preview.lines.every(l => l.track && l.title), true, '…every one says what it is')
let imported = await one(`SELECT public.mkt_bill_import($1)`, [MONTH])
check([imported.made, imported.lines, imported.invoices.map(i => i.lines)], [3, 5, [3, 1, 1]], 'imported: a draft a party')
const invoiceLines = no => peek(`SELECT l.line_no AS n, l.description AS words, l.amount::float8 AS amount, l.category_code AS account FROM public.invoice_lines l
                                    JOIN public.invoices i ON i.id = l.invoice_id WHERE i.invoice_no = $1 ORDER BY l.line_no`, [no])
check(await invoiceLines(NO(1)), [{ n: 1, words: `Old retainer - ${mon(MONTH)}`, amount: 900, account: null }, { n: 2, words: `Monthly ads, Dealers north - ${mon(MONTH)}`, amount: 1900, account: '5012' },
  { n: 3, words: `Fair package, Penang (1 of 2) - ${mon(MONTH)}`, amount: 500, account: null }], 'Carres: the project’s line first, then recurring, then one-time')
check((await peek(`SELECT status::text, company_id, total_amount::float8 AS total, description, invoice_date FROM public.invoices WHERE invoice_no = $1`, [NO(1)]))[0],
  { status: 'draft', company_id: id(101), total: 3300, description: `Marketing Service - ${mon(MONTH)}`, invoice_date: null }, '…a draft as every one before it')
check((await one(`SELECT public.mkt_bill_import($1)`, [MONTH])).lines, 0, 'imported again: nothing twice')

// ── What the line says then: the invoice's word, never one typed here ───────────────────────────────────────────────
await as(U.josiah, MANAGER)
const drafted = await cell(A)
check([drafted.is, drafted.bill.no, drafted.bill.billed], ['sub', NO(1), null], 'on a draft of Finance’s: still submitted, its number there')
await refuses(`SELECT public.mkt_bill_withdraw($1)`, [drafted.bill.id], new RegExp(`Finance has it on ${NO(1)} \\(Draft\\)`), '…and theirs to give back')
await asSystem()
await q(`UPDATE public.invoices SET status = 'issued', invoice_date = $2 WHERE invoice_no = $1`, [NO(1), TODAY])
await as(U.josiah, MANAGER)
check([(await cell(A)).is, (await cell(A)).bill.billed, (await cell(F)).is, (await cell(started.id)).is], ['sent', TODAY, 'sent', 'sent'], 'issued: billed, on that day')
await asSystem()
const voucher = id(900), receipt = id(901)
await q(`INSERT INTO public.payment_vouchers (id, status, invoice_id, payment_date, direction) VALUES ($1, 'paid', (SELECT id FROM public.invoices WHERE invoice_no = $2), $3, 'credit')`, [receipt, NO(1), TODAY])
await q(`UPDATE public.invoices SET status = 'paid' WHERE invoice_no = $1`, [NO(1)])
await as(U.josiah, MANAGER)
check([(await cell(A)).is, (await cell(A)).bill.paid], ['paid', TODAY], 'paid: on the receipt’s day')
await asSystem()
await q(`INSERT INTO public.payment_vouchers (id, status, payment_date, direction) VALUES ($1, 'paid', $2, 'credit')`, [voucher, MONTH])
await q(`UPDATE public.invoices SET status = 'paid_via_netting', settlement_voucher_id = $2 WHERE invoice_no = $1`, [NO(1), voucher])
await as(U.josiah, MANAGER)
check([(await cell(A)).is, (await cell(A)).bill.paid], ['paid', MONTH], 'settled in the monthly netting: on that voucher’s day')
await asSystem()
const hcNo = await peek1(`SELECT i.invoice_no FROM public.mkt_bills b JOIN public.invoices i ON i.id = b.invoice_id WHERE b.sold_id = $1`, [H])
await q(`UPDATE public.invoices SET status = 'voided' WHERE invoice_no = $1`, [hcNo])
await as(U.josiah, MANAGER)
check([(await cell(H)).is, (await cell(H)).bill.no], ['sub', null], 'its invoice voided: submitted again, on no invoice')
await as(U.lee, FINANCE)
imported = await one(`SELECT public.mkt_bill_import($1)`, [MONTH])
check([imported.made, imported.lines], [1, 1], '…for Finance to import again')
await q(`DELETE FROM public.invoices WHERE invoice_no = $1`, [imported.invoices[0].no])
await as(U.josiah, MANAGER)
check([(await cell(H)).is, (await one(`SELECT public.mkt_bills_withdraw($1)`, [[await bill(H)]])), (await cell(H)).is], ['sub', 1, 'open'], 'their draft deleted: taken back')
check((await book()).lines.find(l => l.id === started.id).months.filter(c => c.month <= MONTH).map(c => [c.month, c.is]), [[LAST, 'sub'], [MONTH, 'paid']], 'a product project’s months read the same way')
const project = await line(started.id)
check([project.project, project.name, project.kind, project.rev, project.tasks, project.first], [oldTrack, 'Old retainer', 'recurring', 0, [], LAST], '…and it says which project it is')

// ── The companies, the list, the months read ────────────────────────────────────────────────────────────────────────
const b = await book()
check([b.today, b.now, b.from, b.to], [TODAY, MONTH, LAST, at(12)], 'from the first month there is anything of, to a year ahead')
check([typeof b.read, Math.abs(b.read - Date.now()) < 60_000, (await book()).read >= b.read], ['number', true, true], 'and when it was read')
check(b.cos.map(c => [c.code, c.group]), [['CAR', true], ['HC', true], ['GYM', false]], 'the group’s companies, and an outside client that has a line')
check(b.goods.map(g => [g.name, g.kind, g.price]), [['Old retainer', 'recurring', 900], ['Fair package', 'one', 1000], ['Ads by the month', 'recurring', 2100], ['Weekly posts', 'recurring', 1900],
  ['Unpriced', 'one', null]], 'what is on the list, as it was added')
await asSystem()
await q(`UPDATE public.mkt_sold SET first_month = $2 WHERE id = $1`, [T, at(-40)])
await q(`UPDATE public.mkt_sold SET deleted_at = NULL WHERE id = $1`, [T])
await q(`UPDATE public.mkt_sold_prices SET month = $2 WHERE sold_id = $1`, [T, at(-40)])
await q(`UPDATE public.mkt_sold SET kind = 'recurring' WHERE id = $1`, [T])
await as(U.josiah, MANAGER)
check([(await book()).from, (await line(T)).months[0].month], [at(-36), at(-36)], 'three years back at most')
await asSystem()
await q(`UPDATE public.mkt_sold SET deleted_at = now() WHERE id = $1`, [T])

// ── Start the tasks: New Task knows the line's workflows ────────────────────────────────────────────────────────────
await as(U.josiah, MANAGER)
const task = async links => {
  const p = (await one(`SELECT public.mkt_new_task($1::jsonb)`, [JSON.stringify(links)])).pack
  return p && { name: p.name, every: p.every, jobs: p.jobs }
}
check(await task({}), null, 'New Task by itself: no pack')
check(await task({ sold: A }), null, 'a line whose workflows nobody saved yet: none')
await asSystem()
const ads = flows['Media buying'].id
for (const wf of [ads, poster]) {
  await q(`INSERT INTO public.mkt_workflow_versions (workflow_id, version, locked, promise, stages, published_by, icon, name)
           SELECT id, 1, false, NULL, draft, NULL, icon, public.mkt_flow_called(action, tname) FROM public.mkt_workflows WHERE id = $1`, [wf])
  await q(`UPDATE public.mkt_workflows SET version = 1, published_rev = draft_rev WHERE id = $1`, [wf])
}
await as(U.josiah, MANAGER)
check(await task({ sold: A }), { name: 'Monthly ads, Dealers north', every: 'month', jobs: [ads, poster, poster] }, 'a line’s: each workflow as often as it is in it, as it was sold, every month')
check(await task({ sold: F }), { name: 'Fair package, Penang', every: '', jobs: [ads] }, 'only those saved; a one-time line once')
check(await task({ product: ADS }), { name: 'Ads by the month', every: 'month', jobs: Array(5).fill(poster) }, 'a product’s, by itself (Provide to a brand)')
check([await task({ sold: 'x' }), await task({ sold: NIL }), await task({ product: second.id })], [null, null, null], 'none for no line, nor a product not on the list')
await as(U.mei, MAKER)
check(await task({ sold: A }), null, 'nobody but the manager reads what was sold')
await as(U.josiah, MANAGER)
const made = await one(`SELECT public.mkt_task_create($1, 'quick', 'Ads for March', 'social', 'A brief', $2::jsonb, NULL)`, [CAR, JSON.stringify([{ name: 'Copy', who: S.mei, sla: 1 }])])
await one(`SELECT public.mkt_sold_task($1, $2)`, [A, made.id])
check((await line(A)).tasks, [{ id: made.id, code: made.track, name: 'Ads for March', done: false, flow: null, covers: true }], 'the line knows the task started for it')
await refuses(`SELECT public.mkt_sold_task($1, $2)`, [H, made.id], /this company/, 'never another company’s')

// ── What tasks of the line cover is not offered again (the review's 13) ─────────────────────────────────────────────
const stage = { sid: 'visitstage', name: 'Visit', dept: '', who: { mode: 'assign', cands: [S.mei] }, sla: 1, appr: [], split: false, back: null, picText: '' }
const flow = name => one(`SELECT public.mkt_flow_save(NULL, NULL, $1::jsonb, true)`, [JSON.stringify({ name, stages: [stage] })])
const [photos, posters] = [await flow('Shop photos'), await flow('Shop posters')]
const SET = (await packSave(null, null, { name: 'Shop set', kind: 'one', price: 900, groups: lines([photos.id, 2], [posters.id, 1]) }, true)).id
const X = await add(CAR, SET)
const jobs = async lid => (await task({ sold: lid }))?.jobs ?? null
/** As the page reckons it (bill-book.ts › leftOf): how many of its workflows no task covers. */
const left = async lid => {
  const l = await line(lid), has = {}
  for (const t of l.tasks) if (t.covers && t.flow) has[t.flow] = (has[t.flow] ?? 0) + 1
  return l.items.filter(i => i.saved).reduce((n, i) => n + i.n - Math.min(i.n, has[i.flow] ?? 0), 0)
}
const start = async (lid, wf) => {
  const t = await one(`SELECT public.mkt_task_make($1, 'quick', 'Of the line', 'social', '', $2::jsonb, p_workflow => $3, p_version => 1)`,
    [CAR, JSON.stringify([{ name: 'Visit', who: S.mei, sla: 1, sid: stage.sid }]), wf])
  await one(`SELECT public.mkt_sold_task($1, $2)`, [lid, t.id])
  return t.id
}
const stands = async (tid, status) => { await asSystem(); await q(`UPDATE public.mkt_projects SET status = $2 WHERE id = $1`, [tid, status]); await as(U.josiah, MANAGER) }
check([await jobs(X), await left(X)], [[photos.id, photos.id, posters.id], 3], 'nothing started: every one of its workflows, as often as it is in it')
const first = await start(X, photos.id)
check([await jobs(X), await left(X)], [[photos.id, posters.id], 2], 'one of them made, the next one refused: begun again, it offers the rest')
await start(X, posters.id)
check([await jobs(X), await left(X)], [[photos.id], 1], '…each as often as it is still missing')
await start(X, photos.id)
check([await jobs(X), await left(X)], [null, 0], 'all of them made: nothing left to start')
await stands(first, 'done')
check([await jobs(X), await left(X)], [null, 0], 'a one-time line: work that is done stays done')
await stands(first, 'cancelled')
check([await jobs(X), await left(X)], [[photos.id], 1], '…one cancelled is to do again')
const Y = await add(CAR, (await packSave(null, null, { name: 'Shop photos monthly', kind: 'recurring', price: 300, groups: lines([photos.id, 1]) }, true)).id)
const monthly = await start(Y, photos.id)
check([await jobs(Y), await left(Y)], [null, 0], 'a recurring line: its task runs')
await stands(monthly, 'done')
check([await jobs(Y), await left(Y)], [[photos.id], 1], '…done, the months after want another')
check(await jobs(A), [ads, poster, poster], 'a task that is of no workflow of it covers none')

// ── A workflow a line still billed is sold with stays (the review's 15) ─────────────────────────────────────────────
const visit = await flow('Shop visit')
const VISITS = await packSave(null, null, { name: 'Shop visits', kind: 'recurring', price: 400, groups: lines([visit.id, 2]) }, true)
const K = await add(HC, VISITS.id)
await one(`SELECT public.mkt_product_delete($1, $2)`, [VISITS.id, VISITS.rev])
const inUse = async () => (await one(`SELECT public.mkt_workflows()`)).workflows.find(w => w.id === visit.id).inUse
const drop = [`SELECT public.mkt_workflow_delete($1, $2)`, [visit.id, visit.rev]]
const ofIt = await peek1(`SELECT category_id FROM public.mkt_workflows WHERE id = $1`, [visit.id])
check([await jobs(K), await inUse()], [[visit.id, visit.id], true], 'its product deleted: the line still starts its tasks, and the workflow is in use')
await refuses(...drop, /Shop visits is sold to Houzs Century with this workflow — it stays/, '…never deleted from under it')
await refuses(`SELECT public.mkt_wf_category_delete($1)`, [ofIt], /Shop visits is sold to Houzs Century with a workflow of this category — it stays/, '…nor with its category')
await asSystem()
await q(`UPDATE public.mkt_sold SET first_month = $2, last_month = $2 WHERE id = $1`, [K, LAST])
await as(U.josiah, MANAGER)
check(await inUse(), false, 'billed for the last time: it holds nothing any more')
await one(...drop)
check(await peek1(`SELECT count(*)::int FROM public.mkt_workflows WHERE id = $1`, [visit.id]), 0, '…and may be deleted')

// ── Its month gone by and not submitted, a line is put right as before — until one after it is submitted ────────────
/** One sold some months ago: no clock here goes back. */
const since = async (lid, month) => {
  await asSystem()
  await q(`UPDATE public.mkt_sold SET first_month = $2 WHERE id = $1`, [lid, month])
  await q(`UPDATE public.mkt_sold_prices SET month = $2, given_on = $2 WHERE sold_id = $1`, [lid, month])
  await as(U.josiah, MANAGER)
}
const amounts = async (lid, ...months) => { const c = await cells(lid); return months.map(x => c[x]?.[1]) }
const patch = async (lid, p) => [`SELECT public.mkt_sold_save($1, $2, $3::jsonb)`, [lid, (await line(lid)).rev, JSON.stringify(p)]]
const codeOf = (sql, params) => q(sql, params).then(() => null, e => e.code)
const nameOf = month => `${mon(month).slice(0, 3)} ${month.slice(0, 4)}`
const theDayAfter = async lid => { await asSystem(); await q(`UPDATE public.mkt_sold_prices SET given_on = given_on - 1 WHERE sold_id = $1`, [lid]); await as(U.josiah, MANAGER) }
// The first of a month: what was put on in the one before and not submitted.
const mistaken = await add(HC, FAIR), agreed = await add(HC, ADS)
await since(mistaken, LAST)
await since(agreed, LAST)
check([(await cut(mistaken, LAST)).did, await line(mistaken)], ['removed', undefined], 'one put on by mistake is taken off the bill of the month gone by')
await save(agreed, { price: { month: LAST, amount: 1700 } })
check(await amounts(agreed, LAST, MONTH, NEXT), [1700, 1700, 1700], '…the price of another put right, as it was agreed')
await save(agreed, { kind: 'one' })
check(await cells(agreed), { [LAST]: ['open', 1700, 1] }, '…once instead of every month')
check((await submit([agreed], LAST, { [agreed]: 1700 })).bills.map(b => b.amount), [1700], '…and submitted so')

const P = await add(HC, ADS)
await since(P, at(-2))
await submit([P], at(-2))
await submit([P])
const stop = [`SELECT public.mkt_sold_cut($1, $2, $3)`, [P, (await line(P)).rev, LAST]]
await refuses(...stop, new RegExp(`${nameOf(MONTH)} is submitted already: take it back first`), 'between two months submitted, one that never was: no line is stopped from there')
check([await codeOf(...stop), (await line(P)).last, Object.keys(await cells(P)).length, (await cell(P, LAST)).is], ['PT409', null, 15, 'open'], '…this month, and every one to come, stay')
await refuses(...(await patch(P, { price: { month: LAST, amount: 5 } })), new RegExp(`${nameOf(MONTH)} is submitted already: the price before it stays`), 'nor is its price changed there')
await save(P, { price: { month: NEXT, amount: 2500 } })
check([(await submit([P], LAST)).bills[0].amount, await amounts(P, at(-2), LAST, MONTH, NEXT)], [2100, [2100, 2100, 2100, 2500]], '…what was never submitted in it still goes, at its price of then')
await one(`SELECT public.mkt_bills_withdraw($1)`, [[await bill(P), (await cell(P, LAST)).bill.id]])
await save(P, { price: { month: LAST, amount: 5 } })
check([await amounts(P, at(-2), LAST, MONTH, NEXT), (await cut(P, LAST)).last], [[2100, 5, 5, 2500], at(-2)], 'taken back, both of them, it is put right there again, and stopped from there')

const NONE = (await line(NOPRICE)).product
const every = async (...prices) => { const lid = await add(HC, NONE); await save(lid, { kind: 'recurring' }); await since(lid, at(-2)); for (const [month, amount] of prices) await save(lid, { price: { month, amount } }); return lid }
const Q = await every([MONTH, 300])
await submit([Q])
await save(Q, { price: { month: LAST, amount: 10 } })
check(await amounts(Q, at(-2), LAST, MONTH, NEXT), [null, 10, 300, 300], 'before a month submitted, one without a price there is given it there: the months after keep their own')
await save(Q, { price: { month: LAST, amount: 100 } })
check(await amounts(Q, at(-2), LAST, MONTH, NEXT), [null, 100, 300, 300], '…and put right that day')
await theDayAfter(Q)
await refuses(...(await patch(Q, { price: { month: LAST, amount: 120 } })), /the price before it stays/, '…not the day after')
const same = await every([LAST, 1500])
await submit([same])
await refuses(...(await patch(same, { price: { month: LAST, amount: 1400 } })), /the price before it stays/, 'given for every month after it too, and this one submitted at it: not even that day — next month would be another, unseen')
check(await amounts(same, at(-2), LAST, MONTH, NEXT), [null, 1500, 1500, 1500], '…nothing moved')

// ── Over how many months, picked on one they would not reach ────────────────────────────────────────────────────────
const O = await add(HC, NONE)
await since(O, LAST)
await save(O, { price: { month: LAST, amount: 600 } })
await save(O, { over: 3 })
await theDayAfter(O)
await save(O, { price: { month: MONTH, amount: 900 } })
check(await amounts(O, LAST, MONTH, NEXT), [300, 300, 300], 'a one-time line begun last month: its whole price is changed from this month’s page')
await save(O, { over: 2 })
check(await amounts(O, LAST, MONTH, NEXT), [450, 450, undefined], '…over two: it began when it began')
await save(O, { over: 1, first: MONTH })
check([(await line(O)).first, (await line(O)).prices, await cells(O)], [MONTH, [{ month: MONTH, amount: 900, given: TODAY }], { [MONTH]: ['open', 900, 1] }], 'all at once, picked this month: this month’s, its price with it')
await save(O, { price: { month: MONTH, amount: 1000 } })
check([(await line(O)).prices.length, await amounts(O, MONTH)], [1, [1000]], '…one price still')
await save(O, { over: 2, first: NEXT })
check(await cells(O), { [NEXT]: ['soon', 500, 1], [at(2)]: ['soon', 500, 2] }, 'on a month to come the same')
for (const first of [MONTH, at(13)]) await refuses(...(await patch(O, { over: 1, first })), /at most a year ahead/, 'never before the month it begins in, nor over a year ahead')
await refuses(...(await patch(O, { over: 1, first: 'soon' })), /Pick the month/, 'nor no month')
check([(await line(O)).first, (await line(O)).over], [NEXT, 2], '…and nothing written')
await cut(O, NEXT)

// ── Submitted by somebody while the line stood open here (the review's 4) ───────────────────────────────────────────
const R = await add(HC, FAIR)
const read = (await line(R)).rev
await submit([R])
check((await line(R)).rev, read, 'to submit a line moves no count of it')
const away = [`SELECT public.mkt_sold_cut($1, $2, $3)`, [R, read, MONTH]]
await refuses(...away, /is submitted already: take it back first/, 'so to remove it asks what is submitted: nothing is cut')
check([await codeOf(...away), (await line(R)).last, (await cell(R)).is], ['PT409', null, 'sub'], '…a conflict: the page learns how it stands')
await one(`SELECT public.mkt_bills_withdraw($1)`, [[await bill(R)]])
check((await cut(R, MONTH)).did, 'removed', 'taken back first, it goes')

// ── Cancelled with what was submitted of it: both, or neither (20261227224500) ──────────────────────────────────────
const cancel = async (lid, month, bills, rev) => one(`SELECT public.mkt_sold_cancel($1, $2, $3, $4)`, [lid, rev ?? (await line(lid)).rev, month, bills])
const cancelling = (lid, rev, month, bills) => [`SELECT public.mkt_sold_cancel($1, $2, $3, $4)`, [lid, rev, month, bills]]
const billOf = async (lid, month) => (await cell(lid, month)).bill.id
const what = ({ did, last, was, back }) => [did, last, was, back]
const C1 = await add(HC, ADS)
await submit([C1])
const gone1 = await bill(C1)
check([what(await cancel(C1, MONTH, [gone1])), await line(C1)], [['removed', undefined, undefined, [gone1]], undefined], 'submitted in its first month: its bill taken back and the line gone, with one press')
check(await peek1(`SELECT jsonb_build_array(status, withdrawn_by, withdrawn_at IS NOT NULL) FROM public.mkt_bills WHERE id = $1`, [gone1]), ['withdrawn', U.josiah, true], '…the bill keeps who took it back, and when')
await one(`SELECT public.mkt_sold_restore($1)`, [C1])
check([(await cell(C1)).is, (await submit([C1])).confirmed, (await cell(C1)).amount], ['open', 1, 2100], 'Undo: put back, to submit again')

const C2 = await add(HC, ADS)
await since(C2, at(-2))
for (const month of [at(-2), LAST, MONTH]) await submit([C2], month)
const [older, last_, now_] = [await billOf(C2, at(-2)), await billOf(C2, LAST), await billOf(C2, MONTH)]
/** Nothing of it was done: not the line, not one bill. */
const untouched = async () => [(await line(C2)).last, ...(await line(C2)).months.slice(0, 4).map(c => c.is)]
const whole = [null, 'sub', 'sub', 'sub', 'soon']
const { rev: revOf } = await line(C2)
await refuses(...cancelling(C2, revOf + 1, LAST, [last_, now_]), /changed Ads by the month since/, 'changed by somebody meanwhile: refused')
await refuses(...cancelling(C2, revOf, LAST, [last_]), new RegExp(`${nameOf(MONTH)} is submitted already: take it back first`), 'one submitted since, which the page did not show: not taken back unseen')
check([await codeOf(...cancelling(C2, revOf, LAST, [last_])), await untouched()], ['PT409', whole], '…a conflict: and the other is with Finance still')
for (const [month, bills, why] of [[LAST, [older, last_, now_], 'one of a month before'], [LAST, [last_, now_, await bill(C1)], 'another line’s'], [LAST, [last_, now_, NIL], 'one there never was'], [null, [now_], 'no month']]) {
  await refuses(...cancelling(C2, revOf, month, bills), /Pick what to take back/, `${why}: refused`)
}
check(await untouched(), whole, '…nothing of it is done')
check([what(await cancel(C2, LAST, [now_, last_])), Object.fromEntries((await line(C2)).months.map(c => [c.month, c.is]))], [['stopped', at(-2), null, [last_, now_]], { [at(-2)]: 'sub' }], 'both named: taken back, and the month before is its last')
await save(C2, { last: null })
for (const month of [LAST, MONTH]) await submit([C2], month)
check(await untouched(), whole, 'Undo: it goes on, and what was taken back is submitted again')

// Somebody took one back while it stood open here; somebody else's draft has another.
const stale = await billOf(C2, MONTH)
await one(`SELECT public.mkt_bills_withdraw($1)`, [[stale]])
const earlier = await billOf(C2, LAST)
check(what(await cancel(C2, LAST, [earlier, stale])), ['stopped', at(-2), null, [earlier]], 'one of them taken back by somebody meanwhile: that is what was wanted — and it says which went back with it, for Undo to submit that one again and no other')
await save(C2, { last: null })
for (const month of [LAST, MONTH]) await submit([C2], month)
// A month Finance has closed since the page was read: taken back, its bill could never be submitted again.
await asSystem()
await q(`INSERT INTO public.period_locks (period_month) VALUES ($1)`, [LAST])
await as(U.josiah, MANAGER)
const shutOff = [(await line(C2)).rev, LAST, [await billOf(C2, LAST), await bill(C2)]]
await refuses(...cancelling(C2, ...shutOff), new RegExp(`Finance has closed ${nameOf(LAST)}: its bill stays`), 'a bill of a month Finance has closed is not taken back')
check([await codeOf(...cancelling(C2, ...shutOff)), await untouched()], ['PT409', whole], '…a conflict: nothing of it is done, and the page learns which month is closed')
check(what(await cancel(C2, MONTH, [await bill(C2)]))[1], LAST, '…cancelled from the month after, its bill of that one stays')
await asSystem()
await q(`DELETE FROM public.period_locks`)
await as(U.josiah, MANAGER)
await save(C2, { last: null })
await submit([C2])
const C3 = await add(HC, FAIR)
await save(C3, { over: 3 })
await submit([C3])
await as(U.lee, FINANCE)
imported = await one(`SELECT public.mkt_bill_import($1)`, [MONTH])
const draft = imported.invoices.map(i => i.no)
await as(U.josiah, MANAGER)
const held = [(await line(C2)).rev, LAST, [await billOf(C2, LAST), await bill(C2)]]
await refuses(...cancelling(C2, ...held), /Finance has it on HV-INV-\d{6}-\d{4} \(Draft\)/, 'on a draft of Finance’s by now: refused')
check(await untouched(), whole, '…and the month before it, on none, is not taken back either')
check(what(await cancel(C2, NEXT, [])), ['stopped', MONTH, null, []], 'cancelled from the month after: what Finance has stays')
check([what(await cancel(C3, NEXT, [])), await cells(C3)], [['stopped', MONTH, null, []], { [MONTH]: ['sub', 333.33, 1] }], 'a price over three: the parts to come go, the one Finance has stays')
await as(U.lee, FINANCE)
check((await one(`SELECT public.mkt_bill_import($1)`, [MONTH])).lines, 0, 'and Finance’s import has nothing of it left to take')
await q(`DELETE FROM public.invoices WHERE invoice_no = ANY ($1)`, [draft])
await as(U.josiah, MANAGER)
await one(`SELECT public.mkt_bills_withdraw($1)`, [[await bill(C2), await bill(C3), await bill(C1), await billOf(C2, LAST)]])

// ── Sold again: whole, as it was sold, and once ─────────────────────────────────────────────────────────────────────
const again = async (of, month, by = id(++n), rev) => { await one(`SELECT public.mkt_sold_again($1, $2, $3, $4)`, [by, of, rev ?? (await line(of)).rev, month]); return by }
const agains = (by, of, rev, month) => [`SELECT public.mkt_sold_again($1, $2, $3, $4)`, [by, of, rev, month]]
const VISIT = await packSave(null, null, { name: 'Shop visit monthly', kind: 'recurring', price: 1900, groups: lines([poster, 1]) }, true)
const E1 = await add(HC, VISIT.id)
await save(E1, { note: 'Dealers' })
await since(E1, at(-3))
await save(E1, { price: { month: LAST, amount: 2400 } })
await save(E1, { last: LAST })
// The product costs more by now, and is sold once: what is said on the line is what is sold.
await packSave(VISIT.id, VISIT.rev, { price: 2600, kind: 'one', name: 'Shop visits by us' }, true)
const readAs = (await line(E1)).rev
const mine = await again(E1, MONTH)
const was = l => [l.name, l.note, l.kind, l.over, l.first, l.last, l.prices.map(p => [p.month, p.amount]), l.months.slice(0, 2).map(c => c.amount)]
check(was(await line(mine)), ['Shop visits by us', 'Dealers', 'recurring', 1, MONTH, null, [[MONTH, 2400]], [2400, 2400]], 'its words, how often, the price it had last — not what the list says by now; the product is today’s')
// Its answer lost on the way, it is asked again: there once. Somebody else at the same moment, or later: they learn it, and nothing more is billed.
const hc = async () => (await book()).lines.filter(l => l.co === HC && l.product === VISIT.id && (!l.last || l.last >= MONTH)).length
check([await one(...agains(mine, E1, readAs, MONTH)), await hc()], [{ id: mine, rev: 2 }, 1], 'asked twice under one id: once')
await as(U.ali, MANAGER)
await refuses(...agains(id(++n), E1, readAs, MONTH), new RegExp(`Shop visit monthly was sold again already, from ${nameOf(MONTH)}`), 'pressed by somebody else too: refused')
check([await codeOf(...agains(id(++n), E1, (await line(E1)).rev, MONTH)), await hc()], ['PT409', 1], '…a conflict, on whichever count they read it: one line, one bill')
await as(U.josiah, MANAGER)
await save(mine, { note: 'Dealers north' })
await refuses(...agains(id(++n), E1, readAs, MONTH), /changed Shop visit monthly since you opened it/, '…its words changed since: whoever read the old one before it was sold again is told so')
await refuses(...agains(E1, H, 1, MONTH), /somebody else/, 'under the id of another line: never')
await cut(mine, MONTH)
const back2 = await again(E1, NEXT)
check([(await line(back2)).first, (await line(E1)).last], [NEXT, LAST], 'that one taken off, the line may be sold again — from a month to come too')
await cut(back2, NEXT)
for (const [month, why, pattern] of [[LAST, 'in a month it is billed in', new RegExp(`Shop visit monthly is billed until ${nameOf(LAST)}`)], [null, 'from no month', /Pick the month/], [at(13), 'over a year ahead', /year ahead/]]) {
  await refuses(...agains(id(++n), E1, (await line(E1)).rev, month), pattern, `never ${why}`)
}
await refuses(...agains(id(++n), E1, 1, MONTH), /changed Shop visit monthly since you opened it/, 'nor on a count it had before somebody changed it')
await refuses(...agains(id(++n), NIL, 1, MONTH), /not on the bill any more/, 'nor one that is not there')
const goes = await add(HC, ADS)
await refuses(...agains(id(++n), goes, 1, MONTH), /Ads by the month goes on already/, 'nor one that goes on by itself')
await as(U.mei, STAFF)
await refuses(...agains(id(++n), E1, 1, MONTH), /manager/, '…and by nobody but a manager')
await as(U.josiah, MANAGER)
// Beside one that is the same and ran all along it is still one to sell again: that one did not begin after it.
const twinA = await add(HC, NONE), twinB = await add(HC, NONE)
for (const t of [twinA, twinB]) { await save(t, { kind: 'recurring' }); await since(t, at(-2)); await save(t, { price: { month: at(-2), amount: 300 } }) }
await cut(twinA, MONTH)
const third = await again(twinA, MONTH)
check((await line(third)).months[0].amount, 300, 'cancelled beside an identical one that goes on: sold again as any other')
for (const [lid, month] of [[third, MONTH], [twinB, MONTH], [goes, MONTH]]) await cut(lid, month)
// Once, over some months: from the month after its last part, over as many, its words with it.
const Y1 = await add(HC, NONE)
await save(Y1, { note: 'Puchong', over: 3, price: { month: MONTH, amount: 4800 } })
await refuses(...agains(id(++n), Y1, (await line(Y1)).rev, NEXT), new RegExp(`Unpriced is billed until ${nameOf(at(2))}`), 'a price over three months is not billed twice in one')
const Y2 = await again(Y1, at(3))
check([(await line(Y2)).note, await cells(Y2)], ['Puchong', { [at(3)]: ['soon', 1600, 1], [at(4)]: ['soon', 1600, 2], [at(5)]: ['soon', 1600, 3] }], '…after the third: over three again')
await refuses(...agains(id(++n), Y1, (await line(Y1)).rev, at(3)), new RegExp(`Unpriced was sold again already, from ${nameOf(at(3))}`), '…once')
await cut(Y2, at(3))
await cut(Y1, MONTH)
// One nobody gave a price has none again.
const P0 = await add(HC, NONE)
check((await line(await again(P0, NEXT))).prices, [{ month: NEXT, amount: null, given: TODAY }], 'without a price as it was')

// ── What this press submitted, and what somebody else had ───────────────────────────────────────────────────────────
const billsOf = lid => peek(`SELECT id, amount::float8 AS amount, confirmed_by AS by FROM public.mkt_bills WHERE sold_id = $1 AND status = 'confirmed'`, [lid])
const theirs = await add(HC, FAIR), ours = await add(HC, FAIR)
await as(U.ali, MANAGER)
await save(theirs, { price: { month: MONTH, amount: 3000 } })
await submit([theirs], MONTH, { [theirs]: { amount: 3000, bill: id(8801) } })
check(await billsOf(theirs), [{ id: id(8801), amount: 3000, by: U.ali }], 'a bill has the id the page gave it')
await as(U.josiah, MANAGER)
const seen = amount => [`SELECT public.mkt_bill_confirm($1, $2, $3::jsonb)`, [MONTH, [theirs, ours], JSON.stringify({ [theirs]: amount, [ours]: { amount: 1000, bill: id(8803) } })]]
for (const [amount, what] of [[{ amount: 1000, bill: id(8802) }, 'submitted by somebody meanwhile at another amount than stood on the page: said'], [1000, '…and to the app that says the amount alone']]) {
  await refuses(...seen(amount), /Ali submitted Fair package already, at RM 3,000\.00: nothing more was submitted/, what)
}
check([await codeOf(...seen(1000)), await billsOf(theirs), await billsOf(ours)], ['PT409', [{ id: id(8801), amount: 3000, by: U.ali }], []], '…a conflict: theirs stands, and nothing sent beside it is submitted')
r = await one(...seen({ amount: 3000, bill: id(8802) }))
check([r.confirmed, r.bills.map(b => [b.id, b.line, b.amount])], [1, [[id(8803), ours, 1000]]], 'at the amount that stood on the page it is passed over: only what this press submitted is named')
check((await billsOf(theirs)).map(b => b.id), [id(8801)], '…and theirs stays theirs')
await one(`SELECT public.mkt_bills_withdraw($1)`, [[id(8801), id(8803)]])

// ── Asked twice at once ─────────────────────────────────────────────────────────────────────────────────────────────
// Its first request still on its way as the second looks for it: not there yet, and there by the time it is put in. One connection has no such moment;
// a trigger makes it.
await asSystem()
await m.db.exec(`CREATE FUNCTION public.first_request() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
    IF pg_trigger_depth() = 1 THEN
      INSERT INTO public.mkt_sold SELECT NEW.*;
      INSERT INTO public.mkt_sold_prices (sold_id, month, amount) VALUES (NEW.id, NEW.first_month, 2100);
    END IF;
    RETURN NEW;
  END $$;
  CREATE TRIGGER first_request BEFORE INSERT ON public.mkt_sold FOR EACH ROW EXECUTE FUNCTION public.first_request();`)
await as(U.josiah, MANAGER)
const twice = id(++n)
check(await one(`SELECT public.mkt_sold_add($1, $2, $3, $4)`, [twice, HC, ADS, MONTH]), { id: twice, rev: 1 }, 'asked again while the first request was on its way: answered with that one’s line')
check([(await book()).lines.filter(l => l.id === twice).length, (await line(twice)).prices], [1, [{ month: MONTH, amount: 2100, given: TODAY }]], '…there once, with its one price')
await asSystem()
await m.db.exec('DROP TRIGGER first_request ON public.mkt_sold; DROP FUNCTION public.first_request();')
await as(U.josiah, MANAGER)
await cut(twice, MONTH)

// ── A one-time line stopped, and going on (the review's 3 and 10) ───────────────────────────────────────────────────
const Z = await add(HC, FAIR)
await save(Z, { price: { month: MONTH, amount: 4500 } })
await save(Z, { over: 3 })
const at_ = ({ did, last, was }) => [did, last, was]
check([at_(await cut(Z, NEXT)), await amounts(Z, MONTH, NEXT, at(2))], [['stopped', MONTH, null], [1500, undefined, undefined]], 'RM 4,500 over three, stopped after the first')
await save(Z, { over: 2 })
check([(await line(Z)).last, await amounts(Z, MONTH, NEXT)], [null, [2250, 2250]], 'over two instead: the whole of it, no sen left out')
await save(Z, { over: 3 })
check([at_(await cut(Z, at(2))), at_(await cut(Z, NEXT))], [['stopped', NEXT, null], ['stopped', MONTH, NEXT]], 'stopped twice, each time earlier')
await save(Z, { last: NEXT })
check([(await line(Z)).last, await amounts(Z, MONTH, NEXT, at(2))], [NEXT, [1500, 1500, undefined]], 'the second stop undone: until where the first one put it')
await save(Z, { over: 3 })
check([(await line(Z)).last, await amounts(Z, MONTH, NEXT, at(2))], [null, [1500, 1500, 1500]], 'the same number of months picked again: all of them')
await submit([Z])
await cut(Z, NEXT)
await refuses(...(await patch(Z, { over: 3 })), /submitted already/, 'part of it submitted: its months stay as they are')
await save(Z, { last: null })
check(await amounts(Z, MONTH, NEXT, at(2)), [1500, 1500, 1500], '…but a stop is still taken back')
await refuses(...(await patch(Z, { last: LAST })), /on its bills already/, 'never before its first month')

// ── A month Finance has closed takes no more (the review's 14) ──────────────────────────────────────────────────────
await asSystem()
await q(`INSERT INTO public.period_locks (period_month) VALUES ($1), ($2)`, [LAST, at(-60)])
await as(U.josiah, MANAGER)
check((await book()).closed, [LAST], 'the page knows the months Finance has closed')
await refuses(`SELECT public.mkt_bill_confirm($1, $2)`, [LAST, [Q]], new RegExp(`Finance has closed ${mon(LAST).slice(0, 3)} ${LAST.slice(0, 4)}: nothing more is submitted in it`), 'nothing more is submitted in one')
check((await cell(Q, LAST)).is, 'open', '…so no line reads Submitted that can never be billed')
await as(U.lee, FINANCE)
await refuses(`SELECT public.mkt_bill_import($1)`, [LAST], /closed/, '…their import would have refused it')
await asSystem()
await q(`UPDATE public.period_locks SET is_locked = false`)
await as(U.josiah, MANAGER)
check([(await submit([Q], LAST)).confirmed, (await book()).closed], [1, []], 'opened again: submitted')

// ── Every move the page offers, against the page ────────────────────────────────────────────────────────────────────
// The page reckons a line before the database has answered (bill-book.ts). Move after move, picked by a fixed throw of the dice among what it
// offers there: each is taken — but a price of less than RM 1 a month —, and the line stands afterwards as the page had it. What it does not offer
// is refused. Now and then the month turns: everything of the line is a month further back.
{
  const page = await import('../../src/lib/marketing/bill-book.ts')
  let seed = 27
  const dice = list => { seed = (seed * 1103515245 + 12345) % 2147483648; return list[Math.floor(seed / 2147483648 * list.length)] }
  const read = async lid => { const b = page.bookFromRow(await book()); return [b, b.lines.find(l => l.id === lid) ?? null] }
  const shape = l => l && [l.kind, l.over, l.first, l.last, l.prices.map(p => [p.month, p.amount, p.given]), l.months.map(c => [c.month, c.part, c.amount, c.is, !!c.bill])]
  const day = month => `${month}-01`
  const turn = async lid => {
    await asSystem()
    await q(`UPDATE public.mkt_sold SET first_month = first_month - interval '1 month', last_month = last_month - interval '1 month' WHERE id = $1`, [lid])
    // By way of another century: two of them never stand on one month.
    for (const t of ['mkt_sold_prices', 'mkt_bills']) for (const by of ['1201 months', '-1200 months']) await q(`UPDATE public.${t} SET month = month - $2::interval WHERE sold_id = $1`, [lid, by])
    await q(`UPDATE public.mkt_sold_prices SET given_on = given_on - interval '1 month' WHERE sold_id = $1`, [lid])
    await as(U.josiah, MANAGER)
  }
  const moves = {}, wrong = []
  for (let s = 0; s < 60 && !wrong.length; s++) {
    const lid = await add(HC, dice([ADS, FAIR, NONE]))
    // Words of its own: the lines of the throws before are something else.
    await save(lid, { note: `Throw ${s}` })
    if (dice([true, false])) await since(lid, at(dice([-1, -2, -3])))
    const trail = []
    for (let k = 0; k < 12 && !wrong.length; k++) {
      if (k && dice([1, 0, 0, 0])) { await turn(lid); trail.push('the month turns') }
      const [b, l] = await read(lid)
      if (!l) break
      const { month } = dice(l.months.slice(0, 7)), cell = l.months.find(c => c.month === month), open = page.openOn(l, month, b), typed = page.priceOpen(l, month, b)
      const term = open ? page.termOf(l, month) : null
      // Builder › Product › Sold: on whichever month, stopped after it, cancelled from it with what was submitted of it, sold once more.
      const [end, away, from] = [page.stopOn(l, month), page.cancelOn(l, month, b), page.againOn(l, b, b.lines)]
      const good = b.goods.find(g => g.id === l.product)
      const can = [
        ...(!cell.bill && typed ? [['price', { price: { month, amount: dice([null, 100, 250.5, 1000, 4500]) } }]] : []),
        ...(open && !cell.bill && !page.lastSent(l) && month === l.first ? [['kind', { kind: l.kind === 'one' ? 'recurring' : 'one' }]] : []),
        ...(term ? [['term', dice(term.items.filter(i => i.v !== term.now)).patch]] : []),
        ...(open && !cell.bill ? [['cut']] : []), ...(end ? [['stop', { last: end }]] : []), ...(away ? [['cancel']] : []), ...(from && good ? [['again']] : []), ...(cell.is === 'open' && cell.amount !== null ? [['submit']] : []), ...(cell.is === 'sub' && !cell.bill.no ? [['back']] : []),
      ]
      const shut = [
        ...(cell.bill || typed ? [] : [['price', await patch(lid, { price: { month: day(month), amount: 77 } })]]),
        ...(!cell.bill && open ? [] : [['cut', [`SELECT public.mkt_sold_cut($1, $2, $3)`, [lid, l.rev, day(month)]]]]),
      ]
      for (const [what, call] of shut) {
        moves[`no ${what}`] = (moves[`no ${what}`] ?? 0) + 1
        if ((await codeOf(...call)) === null) wrong.push({ trail, taken: [what, month] })
      }
      if (!can.length || wrong.length) continue
      const [what, p] = dice(can)
      trail.push([what, month, p])
      if (what === 'again') {
        // A line of its own: as the page draws it before the database has answered, and never twice in a month.
        try {
          const made = await again(lid, day(from))
          const [now, should] = [(await read(made))[1], page.againFrom(l, good, from, '', b)]
          if (JSON.stringify([now.note, shape(now)]) !== JSON.stringify([should.note, shape(should)])) wrong.push({ trail, is: shape(now), should: shape(should) })
          if (now.months.some(c => l.months.some(x => x.month === c.month))) wrong.push({ trail, twice: now.months.map(c => c.month) })
          moves.again = (moves.again ?? 0) + 1
          await cut(made, day(from))
        } catch (e) {
          wrong.push({ trail, refused: e.message })
        }
        continue
      }
      const expected = what === 'cancel' ? page.cutFrom(away.back.reduce((x, c) => page.takenBack(x, c.month, b), l), away.from, b) : p ? page.patched(l, p, b) : what === 'cut' ? page.cutFrom(l, month, b) : what === 'submit' ? page.submittedOn(l, month, b.today) : page.takenBack(l, month, b)
      try {
        if (p) await save(lid, { ...p, ...(p.first ? { first: day(p.first) } : {}), ...(p.last ? { last: day(p.last) } : {}), ...(p.price ? { price: { month: day(month), amount: p.price.amount } } : {}) })
        else if (what === 'cut') await cut(lid, day(month))
        else if (what === 'cancel') await cancel(lid, day(away.from), away.back.map(c => c.bill.id))
        else if (what === 'submit') await submit([lid], day(month), { [lid]: cell.amount })
        else await one(`SELECT public.mkt_bills_withdraw($1)`, [[cell.bill.id]])
        moves[what] = (moves[what] ?? 0) + 1
        const [is, should] = [shape((await read(lid))[1]), shape(expected)]
        if (JSON.stringify(is) !== JSON.stringify(should)) wrong.push({ trail, is, should })
      } catch (e) {
        if (!/RM 1 a month/.test(e.message)) wrong.push({ trail, refused: e.message })
      }
    }
  }
  check(wrong, [], 'none of them is refused, and the line stands as the page had it')
  check(Object.keys(moves).sort(), ['again', 'back', 'cancel', 'cut', 'kind', 'no cut', 'no price', 'price', 'stop', 'submit', 'term'], 'every kind of move was among them')
}

await as(U.mei, VIEW)
await refuses(`SELECT public.mkt_bill_book()`, [], /manager/, 'to look at Marketing is not to read its billing')
await as(U.mei, STAFF)
await refuses(`SELECT public.mkt_bill_confirm($1, $2)`, [MONTH, [A]], /manager/, 'nor to work in it to submit')

m.done('marketing sold lines')
