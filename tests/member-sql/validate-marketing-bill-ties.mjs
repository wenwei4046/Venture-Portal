// Local PostgreSQL regression for 20261227234000 (2026-12-27 — Marketing View v2, Billing after the user's own live test of it): what Finance billed by hand stands in the book, and is
// counted nowhere; a task that exists is tied to a line of its own company's, on every way there is; the tasks of a product are called in few words; and a line that was sold again
// is not set going as well — the review's gap, shown first as production has it. Marketing's migrations run in production's order (marketing-db.mjs). No live I/O.
import { id, MAKER, MANAGER, marketingDb, S, STAFF, U, VIEW } from './marketing-db.mjs'

const MIG = '20261227234000_marketing_bills_and_their_tasks.sql'
const m = await marketingDb({ until: '20261227224500' })
const { q, one, peek, peek1, as, asSystem, check, refuses } = m
const codeOf = async (sql, params) => { try { await q(sql, params); return null } catch (e) { return e.code } }

// ── It starts from production's bodies (md5(prosrc) without \r, read 2026-12-27) ────────────────────────────────────
const PRODUCTION = {
  'mkt_bill_book()': '27f95b208f6aaecf5e2adfb00a29fd0f',
  'mkt_sold_again(uuid,uuid,integer,date)': 'bd0d84ec3416a308ea5ee8bf79efd34a', 'mkt_sold_task(uuid,uuid)': '0c6a37714654056ae3d2f245f7ab493f', 'mkt_task_pack(jsonb)': '9f435589ddb868d03655a27b3b516b37',
}
/** The table hears these: they stay as they are. */
const KEPT = { 'mkt_sold_save(uuid,integer,jsonb)': 'a161f3580fd5bb37178e699aac25fd53', 'mkt_sold_restore(uuid)': 'b675a09aeb3a26cbfd0cbd72df9fb15d', 'mkt_sold_cut(uuid,integer,date)': '92d91d5d770856e5cd423207ec54d3fd' }
const body = fn => peek1(`SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc WHERE oid = $1::regprocedure`, [`public.${fn}`])
for (const [fn, md5] of Object.entries({ ...PRODUCTION, ...KEPT })) check(await body(fn), md5, `${fn}: production's own`)

// ── What is sold, and to whom ───────────────────────────────────────────────────────────────────────────────────────
const TODAY = await peek1(`SELECT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date::text`)
const MONTH = `${TODAY.slice(0, 7)}-01`
const at = n => { const [y, mo] = MONTH.split('-').map(Number); const k = y * 12 + mo - 1 + n; return `${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, '0')}-01` }
const nameOf = day => `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`
const LAST = at(-1), NEXT = at(1), NIL = id(999)
await asSystem()
await q(`INSERT INTO public.companies (id, name, short_code) VALUES ($1, 'Houzs Century', 'HC')`, [id(102)])
await q(`INSERT INTO public.mkt_subsidiaries (id, company_id, code, name, dot, sort_order) VALUES ($1, $2, 'HC', 'Houzs Century', 'oklch(.6 .1 20)', 30)`, [id(702), id(102)])
const CAR = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`), HC = id(702)
await as(U.josiah, MANAGER)
const stage = { sid: 'visitstage', name: 'Visit', dept: '', who: { mode: 'assign', cands: [S.mei] }, sla: 1, appr: [], split: false, back: null, picText: '' }
const flow = name => one(`SELECT public.mkt_flow_save(NULL, NULL, $1::jsonb, true)`, [JSON.stringify({ name, stages: [stage] })])
const [REEL, POSTER] = [(await flow('Shop reel')).id, (await flow('Shop poster')).id]
const product = async (name, kind, price, ...rows) => (await one(`SELECT public.mkt_pack_save(NULL, NULL, $1::jsonb, true)`,
  [JSON.stringify({ name, kind, price, groups: [{ name: '', items: rows.map(([workflow, qty]) => ({ name: '', qty, workflow })) }] })])).id
const ADS = await product('Shop ads', 'recurring', 1900, [REEL, 1], [POSTER, 2])
const SET = await product('Shop set', 'one', 900, [REEL, 2], [POSTER, 1])
let n = 500
const add = async (sub, of, month = MONTH) => { const lid = id(++n); await one(`SELECT public.mkt_sold_add($1, $2, $3, $4)`, [lid, sub, of, month]); return lid }
const book = () => one(`SELECT public.mkt_bill_book()`)
const line = async lid => (await book()).lines.find(l => l.id === lid)
const saving = async (lid, patch, rev) => [`SELECT public.mkt_sold_save($1, $2, $3::jsonb)`, [lid, rev ?? (await line(lid)).rev, JSON.stringify(patch)]]
const save = async (lid, patch, rev) => one(...await saving(lid, patch, rev))
const cut = async (lid, month) => one(`SELECT public.mkt_sold_cut($1, $2, $3)`, [lid, (await line(lid)).rev, month])
const again = async (of, month) => { const by = id(++n); await one(`SELECT public.mkt_sold_again($1, $2, $3, $4)`, [by, of, (await line(of)).rev, month]); return by }
/** A line as if it had been sold since that month. */
const since = async (lid, month) => {
  await asSystem()
  await q(`UPDATE public.mkt_sold_prices SET month = $2 WHERE sold_id = $1`, [lid, month])
  await q(`UPDATE public.mkt_sold SET first_month = $2 WHERE id = $1`, [lid, month])
  await as(U.josiah, MANAGER)
}
/** What a company is billed in a month, line by line. */
const billed = async (sub, month) => (await book()).lines.filter(l => l.co === sub).flatMap(l => l.months.filter(c => c.month === month).map(c => c.amount))

// ── The review's gap, as production has it: the old line set going again, and both are billed ───────────────────────
const old = await add(HC, ADS)
await save(old, { note: 'Dealers' })
await since(old, LAST)
await cut(old, MONTH)
const newer = await again(old, MONTH)
check(await billed(HC, MONTH), [1900], 'sold again after it ended: one bill a month')
await save(old, { last: null })
check(await billed(HC, MONTH), [1900, 1900], 'before: “Until stopped” on the old one, and RM 1,900 twice')
await save(old, { last: LAST })

// ── Run once, run twice: these functions and no other ───────────────────────────────────────────────────────────────
await asSystem()
await m.db.exec(`ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO authenticated, service_role;`)
const MINE = [...Object.keys(PRODUCTION), 'mkt_task_bill(uuid)', 'mkt_sold_tasks(uuid)', 'mkt_sold_end(mkt_sold)', 'mkt_sold_turn(uuid,uuid)', 'mkt_sold_instead()', 'mkt_sold_twice()']
const others = () => peek(`SELECT p.oid::regprocedure::text AS fn, md5(prosrc) AS md5, proacl::text AS acl FROM pg_proc p
                            WHERE pronamespace = 'public'::regnamespace AND p.oid::regprocedure::text <> ALL ($1) ORDER BY 1`, [MINE])
const beside = await others()
await m.run(MIG)
const made = await Promise.all(MINE.map(body))
await m.run(MIG)
check([await others(), await Promise.all(MINE.map(body))], [beside, made], 'six functions more and four changed, run once or twice; no other touched')
const may = (role, fn) => peek1(`SELECT has_function_privilege($1, $2, 'EXECUTE')`, [role, `public.${fn}`])
for (const fn of ['mkt_bill_book()', 'mkt_sold_save(uuid,integer,jsonb)', 'mkt_sold_restore(uuid)', 'mkt_sold_again(uuid,uuid,integer,date)', 'mkt_sold_task(uuid,uuid)', 'mkt_task_bill(uuid)', 'mkt_sold_tasks(uuid)']) {
  check([await may('anon', fn), await may('authenticated', fn)], [false, true], `${fn}: signed in only`)
}
for (const fn of ['mkt_task_pack(jsonb)', 'mkt_sold_end(mkt_sold)', 'mkt_sold_turn(uuid,uuid)', 'mkt_sold_instead()', 'mkt_sold_twice()']) {
  check([await may('anon', fn), await may('authenticated', fn), await may('service_role', fn)], [false, false, true], `${fn}: the functions' own`)
}

// ── A line sold again is not set going as well ──────────────────────────────────────────────────────────────────────
await as(U.ali, MANAGER)
const SINCE = new RegExp(`Shop ads was sold again already, from ${nameOf(MONTH)}`)
/** Which line the refusal names, for the page to lead to. */
const names = async (sql, params) => { try { await q(sql, params); return null } catch (e) { return [e.code, e.detail] } }
await refuses(...await saving(old, { last: null }), SINCE, '“Until stopped” on the old one: refused')
check(await names(...await saving(old, { last: null })), ['PT409', newer], '…a conflict, and it says which one is billed now')
await refuses(...await saving(old, { last: NEXT }), SINCE, '…nor until a later month')
check([await billed(HC, MONTH), (await line(old)).last], [[1900], LAST], 'nothing of it was done: one bill a month')
await save(old, { price: { month: LAST, amount: 1700 } })
check((await line(old)).months.map(c => c.amount), [1700], 'what it was in its own months is still put right')
await refuses(`SELECT public.mkt_sold_again($1, $2, $3, $4)`, [id(++n), old, (await line(old)).rev, NEXT], SINCE, 'sold a third time: refused as before')
check(await names(`SELECT public.mkt_sold_again($1, $2, $3, $4)`, [id(++n), old, (await line(old)).rev, NEXT]), ['PT409', newer], '…and which one it is, too')
await save(old, { note: 'Dealers south' })
await save(old, { note: ' DEALERS ' })
await refuses(...await saving(old, { last: null }), SINCE, 'its words the same, whatever their case: refused')
await save(old, { note: 'Dealers south', last: NEXT })
check(await billed(HC, MONTH), [1700, 1900], 'for something else it may go on: that is another thing sold')
await save(old, { last: LAST })
await as(U.josiah, MANAGER)
// Up to the month before the newer one it may go on: no month is billed twice.
const early = await add(HC, ADS)
await save(early, { note: 'Fairs' })
await since(early, at(-3))
await cut(early, at(-1))
const late = await again(early, MONTH)
await save(early, { last: LAST })
check([(await line(early)).last, (await line(early)).months.length, (await line(late)).first], [LAST, 3, MONTH], 'on until the month before the newer one: allowed')
await refuses(...await saving(early, { last: MONTH }), SINCE, '…not into it')
// The newer one taken off again, the old one goes on as it could before.
await cut(late, MONTH)
await save(early, { last: null })
check((await line(early)).last, null, 'the newer one taken off: the old one may go on')
await cut(early, MONTH)
// One that was on the bill before it was stopped stood beside it, whenever it began, and holds nothing back; the same put there after that is this one sold again.
const [twin, beside_] = [await add(HC, ADS), await add(HC, ADS)]
for (const t of [twin, beside_]) await save(t, { note: 'Twins' })
await since(twin, at(-2))
await cut(twin, MONTH)
await save(twin, { last: null })
check((await line(twin)).last, null, 'beside one that is the same, begun after it: stopped by mistake, Undo sets it going again')
await cut(twin, MONTH)
const byHand = await add(HC, ADS)
await save(byHand, { note: 'Twins' })
check([(await line(byHand)).instead.includes(twin), (await line(byHand)).instead.includes(beside_), (await line(beside_)).instead.includes(twin)], [true, false, false], 'a line says in whose place it was put on: not in that of one that goes on, nor one put on before the other ended')
await refuses(...await saving(twin, { last: null }), SINCE, 'the same put on by hand after that: sold again')
// Whatever is done with its months then, it was sold again before.
await save(twin, { last: at(-2) })
await refuses(...await saving(twin, { last: null }), SINCE, '…its last month moved since: as before')
await cut(byHand, MONTH)
await save(twin, { last: null })
for (const t of [twin, beside_]) await cut(t, MONTH)
// Once, over some months: stopped after a part and sold again, the rest of it is not billed as well; nor is it made to come every month.
const parts = await add(HC, SET)
await save(parts, { note: 'Puchong', over: 3 })
await cut(parts, NEXT)
const whole = await again(parts, NEXT)
const SETS = new RegExp(`Shop set was sold again already, from ${nameOf(NEXT)}`)
await refuses(...await saving(parts, { last: null }), SETS, 'a price in parts, stopped and sold again: the rest of the old one is refused')
await refuses(...await saving(parts, { over: 6 }), SETS, '…over more months too')
await save(parts, { over: 1 })
check((await line(parts)).months.map(c => [c.month, c.amount]), [[MONTH, 900]], '…all of it in its one month: nothing after it')
await cut(whole, NEXT)
await cut(parts, MONTH)
// Bought once, and once more the month after, for the same: the first one's price over two months is no more than it was.
const [once, more] = [await add(HC, SET), await add(HC, SET, NEXT)]
await save(once, { over: 2 })
check((await line(once)).months.map(c => c.amount), [450, 450], 'one-time things bought one after another: each over as many months as one likes')
await cut(once, NEXT)
await save(once, { last: null })
check((await line(once)).months.map(c => c.amount), [450, 450], '…stopped after a part by mistake, and going on: the other was bought before')
await save(once, { over: 1 })
await refuses(...await saving(more, { note: 'x'.repeat(41) }), /at most 40/, 'whatever else is refused is refused as before')
await save(more, { kind: 'recurring' })
await save(once, { kind: 'recurring' })
check((await billed(HC, NEXT)).filter(a => a === 900).length, 2, 'made to come every month beside one that was there all along: that is two of them')
for (const [x, month] of [[more, NEXT], [once, MONTH]]) await cut(x, month)

// ── …in whichever order (the review of #1387: Undo of the newer one's cancel, once the old one was going again) ─────
const restore = lid => one(`SELECT public.mkt_sold_restore($1)`, [lid])
const oldOne = await add(HC, ADS)
await save(oldOne, { note: 'Order' })
await since(oldOne, LAST)
await cut(oldOne, MONTH)
const newOne = await again(oldOne, MONTH)
await cut(newOne, MONTH)
await save(oldOne, { last: null })
const GOES = new RegExp(`Shop ads goes on again already, from ${nameOf(MONTH)}`)
await refuses(`SELECT public.mkt_sold_restore($1)`, [newOne], GOES, 'sold again, that one cancelled, the old one set going: Undo of the cancel is refused')
check([await names(`SELECT public.mkt_sold_restore($1)`, [newOne]), (await billed(HC, MONTH)).filter(a => a === 1900).length], [['PT409', oldOne], 2], '…it says which one goes on, and nothing is billed twice (the other RM 1,900 is the Dealers’)')
await save(oldOne, { last: LAST })
await restore(newOne)
await refuses(...await saving(oldOne, { last: null }), SINCE, 'the old one ended again, Undo works; and then the old one is refused')
// By way of other words, or once instead of every month, it is the same.
await save(oldOne, { note: 'Order, too', last: null })
await refuses(...await saving(oldOne, { note: 'Order' }), SINCE, 'set going under other words, and called as before: refused')
await save(oldOne, { kind: 'one' })
await save(oldOne, { note: 'Order' })
await refuses(...await saving(oldOne, { kind: 'recurring' }), SINCE, 'made one-time and every month again: refused')
await refuses(...await saving(newOne, { kind: 'one' , note: 'x'.repeat(41) }), /at most 40/, 'whatever else is refused is refused as before')
for (const [x, month] of [[newOne, MONTH], [oldOne, LAST]]) await cut(x, month)
// One made one-time by a slip, beside the same from a later month on: every month again (the review's 4).
const jan = await add(HC, ADS, NEXT)
await save(jan, { note: 'Slip' })
const slip = await add(HC, ADS)
await save(slip, { note: 'Slip' })
await save(slip, { kind: 'one' })
await save(slip, { kind: 'recurring' })
check([(await line(slip)).kind, (await line(slip)).last], ['recurring', null], 'one-time and back, beside one that was there before: allowed')
for (const [x, month] of [[jan, NEXT], [slip, MONTH]]) await cut(x, month)
// Two that stand side by side, both stopped by mistake: both go on again, in either order, by Undo of a cancel too.
const [left, right] = [await add(HC, ADS), await add(HC, ADS)]
for (const t of [left, right]) { await save(t, { note: 'Pair' }); await since(t, LAST) }
for (const t of [left, right]) await cut(t, MONTH)
for (const t of [left, right]) await save(t, { last: null })
for (const t of [left, right]) await cut(t, LAST)
for (const t of [right, left]) await restore(t)
check((await book()).lines.filter(l => l.note === 'Pair').map(l => l.last), [null, null], 'two side by side, stopped or taken off, each put back')
for (const t of [left, right]) await cut(t, LAST)

// Any order at all, by a fixed throw of the dice: stopped, set going, for longer, sold again, cancelled, put back, put on by hand once all there was had ended, called something else and back, once
// and every month. Whatever is refused is refused as a conflict that names the other line; no month is ever billed twice for the same thing.
{
  let seed = 1387
  const dice = list => { seed = (seed * 1103515245 + 12345) % 2147483648; return list[Math.floor(seed / 2147483648 * list.length)] }
  const [twice, odd, did] = [[], [], {}]
  for (let s = 0; s < 40 && !twice.length && !odd.length; s++) {
    const mineOnly = new Set(), off = new Set(), trail = []
    const start = await add(HC, ADS)
    await save(start, { note: `Order ${s}` })
    await since(start, at(-2))
    mineOnly.add(start)
    for (let k = 0; k < 16 && !twice.length && !odd.length; k++) {
      const there = (await book()).lines.filter(l => mineOnly.has(l.id)), l = there.length ? dice(there) : null
      const ends = x => (x.kind === 'one' ? [x.last, x.months.at(-1)?.month].filter(Boolean).sort()[0] : x.last)
      const can = [...(off.size ? ['back'] : []), ...(there.every(x => x.last && ends(x) < MONTH) ? ['hand'] : []), ...(l ? ['stop', 'going', 'longer', 'again', 'again', 'cancel', 'cancel', 'words', 'kind'] : [])]
      const what = dice(can), month = dice([LAST, MONTH, NEXT, at(2)])
      const fresh = id(++n)
      const [sql, params] = what === 'back' ? [`SELECT public.mkt_sold_restore($1)`, [dice([...off])]]
        : what === 'hand' ? [`SELECT public.mkt_sold_add($1, $2, $3, $4)`, [fresh, HC, ADS, dice([MONTH, NEXT])]]
          : what === 'again' ? [`SELECT public.mkt_sold_again($1, $2, $3, $4)`, [fresh, l.id, l.rev, dice([MONTH, NEXT, at(2)])]]
            : what === 'cancel' ? [`SELECT public.mkt_sold_cut($1, $2, $3)`, [l.id, l.rev, month]]
              : [`SELECT public.mkt_sold_save($1, $2, $3::jsonb)`, [l.id, l.rev, JSON.stringify(what === 'going' ? { last: null } : what === 'words' ? { note: l.note === `Order ${s}` ? `Other ${s}` : `Order ${s}` }
                : what === 'kind' ? { kind: l.kind === 'one' ? 'recurring' : 'one' } : what === 'longer' && l.kind === 'one' ? { over: dice([1, 2, 3, 4]) } : { last: month })]]
      try {
        const r = await one(sql, params)
        did[what] = (did[what] ?? 0) + 1
        trail.push([what, l?.note, params])
        if (what === 'back') off.delete(params[0])
        if (what === 'hand') { mineOnly.add(fresh); await save(fresh, { note: `Order ${s}` }) }
        if (what === 'again') mineOnly.add(fresh)
        if (r?.did === 'removed') off.add(l.id)
      } catch (e) {
        if (/already, from/.test(e.message)) { did.refused = (did.refused ?? 0) + 1; if (e.code !== 'PT409' || !mineOnly.has(e.detail)) odd.push([trail, what, e.message]) }
      }
      const seen = new Set()
      for (const x of (await book()).lines.filter(y => mineOnly.has(y.id))) for (const c of x.months) {
        const key = [x.kind, x.note.toLowerCase(), c.month].join('|')
        if (seen.has(key)) twice.push({ trail, key })
        seen.add(key)
      }
    }
    for (const x of (await book()).lines.filter(y => mineOnly.has(y.id))) await cut(x.id, x.first)
  }
  check([twice.slice(0, 1), odd.slice(0, 1)], [[], []], 'in no order is the same thing billed twice in a month')
  check(Object.keys(did).sort(), ['again', 'back', 'cancel', 'going', 'hand', 'kind', 'longer', 'refused', 'stop', 'words'], 'every kind of move was among them, and some were refused')
}

// ── Taken off, and put back: not where the same was put on since ────────────────────────────────────────────────────
const off = await add(HC, SET)
await cut(off, MONTH)
check((await one(`SELECT public.mkt_sold_restore($1)`, [off])).id, off, 'taken off by mistake: put back')
await cut(off, MONTH)
const instead = await add(HC, SET)
await refuses(`SELECT public.mkt_sold_restore($1)`, [off], new RegExp(`Shop set was sold again already, from ${nameOf(MONTH)}`), 'the same was put on the bill since: that one stands in its place')
check([await names(`SELECT public.mkt_sold_restore($1)`, [off]), (await billed(HC, MONTH)).filter(a => a === 900)], [['PT409', instead], [900]], '…and which one it is; one bill')
await save(instead, { note: 'Another job' })
check((await one(`SELECT public.mkt_sold_restore($1)`, [off])).id, off, '…for something else: both')
for (const x of [off, instead]) await cut(x, MONTH)
await refuses(`SELECT public.mkt_sold_restore($1)`, [old], /can no longer be put back/, 'one that is there has nothing to be put back')

// ── What Finance billed by hand ─────────────────────────────────────────────────────────────────────────────────────
await asSystem()
const invoice = (k, company, month, total, status = 'issued', mode = 'marketing_project', free = null) => q(
  `INSERT INTO public.invoices (id, invoice_no, company_id, period_month, billing_mode, total_amount, status, created_by, billable_to_type, billable_to_freetext_name)
   VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`, [id(9000 + k), `INV-${k}`, company, month, mode, total, status, U.lee, free ? 'freetext' : 'subsidiary', free])
const plain = await (async () => { await as(U.josiah, MANAGER); const b = await book(); delete b.read; delete b.own; return b })()
await asSystem()
await invoice(1, id(102), MONTH, 35833.33)
await invoice(2, id(102), MONTH, 1588.32, 'paid')
await invoice(3, id(102), LAST, 20833.33, 'paid_via_netting')
await invoice(4, id(101), MONTH, 14166.05, 'draft')
await invoice(5, id(101), MONTH, 500, 'voided')
await invoice(6, id(101), MONTH, 700, 'issued', 'hr_attribution')
await invoice(7, null, MONTH, 300, 'issued', 'marketing_project', 'Somebody outside')
await as(U.josiah, MANAGER)
const now = await book()
check(now.own, [
  { id: id(9003), co: HC, month: LAST, no: 'INV-3', total: 20833.33, is: 'paid' }, { id: id(9001), co: HC, month: MONTH, no: 'INV-1', total: 35833.33, is: 'sent' },
  { id: id(9002), co: HC, month: MONTH, no: 'INV-2', total: 1588.32, is: 'paid' }, { id: id(9004), co: CAR, month: MONTH, no: 'INV-4', total: 14166.05, is: 'draft' },
], 'a company’s Marketing invoices Finance made themselves: not a voided one, nor another department’s, nor an outsider’s')
delete now.read
delete now.own
check(now, plain, '…read, and counted nowhere: everything else in the book is as it was, to the letter')
// The one Finance's import makes of what was submitted here is on its line, and not theirs.
const billOf = async lid => (await line(lid)).months.find(c => c.month === MONTH).bill
await one(`SELECT public.mkt_bill_confirm($1, $2)`, [MONTH, [newer]])
await as(U.lee, ['billing.view', 'billing.create', 'billing.edit'])
const imported = await one(`SELECT public.mkt_bill_import($1)`, [MONTH])
const typed = (await one(`SELECT public.mkt_bill_import_preview($1)`, [MONTH])).typed.map(t => t.no)
await as(U.josiah, MANAGER)
check([(await billOf(newer)).no, (await book()).own.filter(o => o.month === MONTH).map(o => o.no)], [imported.invoices[0].no, ['INV-1', 'INV-2', 'INV-4']], 'what their import made of a line stands on the line alone')
check(typed.sort(), ['INV-1', 'INV-2', 'INV-4', 'INV-7'], 'the same ones their own import says were typed by hand — with the outsiders’, whom Billing does not sell to')

// A month they billed is in the book, whether or not anything was sold by then (the review's 2) — three years back at most.
await asSystem()
await invoice(8, id(102), at(-7), 48021.75)
await as(U.josiah, MANAGER)
check([(await book()).from, (await book()).own[0].no], [at(-7), 'INV-8'], 'the book reaches back to the first month they billed')
await asSystem()
await invoice(9, id(102), at(-40), 5)
await q(`UPDATE public.invoices SET status = 'voided' WHERE invoice_no = 'INV-8'`)
await as(U.josiah, MANAGER)
check([(await book()).from, (await book()).own.some(o => o.no === 'INV-9')], [at(-36), false], '…never further than three years')
await asSystem()
await q(`UPDATE public.invoices SET status = 'voided' WHERE invoice_no = 'INV-9'`)
await as(U.josiah, MANAGER)

// ── A task that exists, tied to a line: its own company's, from either side ─────────────────────────────────────────
const task = async (sub, name, kind = 'quick', wf = null) => (await one(`SELECT public.mkt_task_make($1, $2, $3, 'social', '', $4::jsonb, p_recur => $5::jsonb${wf ? ', p_workflow => $6, p_version => 1' : ''})`,
  [sub, kind, name, JSON.stringify([{ name: 'Visit', who: S.mei, sla: 1, sid: stage.sid }]), kind === 'recurring' ? JSON.stringify({ freq: 'weekly', every: 1, days: [1, 2, 3, 4, 5, 6, 7], start: TODAY, endMode: 'count', count: 3 }) : null, ...(wf ? [wf] : [])])).id
const tie = (lid, tid) => one(`SELECT public.mkt_sold_task($1, $2)`, [lid, tid])
const bill = tid => one(`SELECT public.mkt_task_bill($1)`, [tid])
const soldOf = tid => peek1(`SELECT sold_id FROM public.mkt_projects WHERE id = $1`, [tid])
const shopReel = await task(HC, 'Shop reel, Dealers', 'quick', REEL)
const carTask = await task(CAR, 'Carres banner')
const carLine = await add(CAR, SET)
const first = await bill(shopReel)
check([first.now, first.on, first.lines.map(l => [l.name, l.note, l.kind, l.first, l.last])], [MONTH, null, [
  ['Shop ads', 'Dealers', 'recurring', MONTH, null], ['Shop ads', 'Dealers south', 'recurring', LAST, LAST], ['Shop ads', 'Twins', 'recurring', at(-2), LAST], ['Shop ads', 'Fairs', 'recurring', at(-3), LAST],
]], 'a task’s page: no bill yet, and its own company’s lines, the latest begun first')
await tie(newer, shopReel)
check([(await bill(shopReel)).on, (await line(newer)).tasks.map(t => [t.id, t.name, t.flow, t.covers])], [newer, [[shopReel, 'Shop reel, Dealers', REEL, true]]], 'tied: the task says which, and the line knows it, with the workflow it covers')
const jobs = async lid => (await one(`SELECT public.mkt_new_task($1::jsonb)`, [JSON.stringify({ sold: lid })])).pack?.jobs ?? null
check(await jobs(newer), [POSTER, POSTER], '…and starts only the rest')
await refuses(`SELECT public.mkt_sold_task($1, $2)`, [carLine, shopReel], /this company/, 'never to another company’s line')
await refuses(`SELECT public.mkt_sold_task($1, $2)`, [newer, carTask], /this company/, '…from either side')
check(await soldOf(shopReel), newer, '…and it stays where it was')
await asSystem()
await refuses(`UPDATE public.mkt_projects SET sold_id = $1 WHERE id = $2`, [newer, carTask], /mkt_projects_sold_own/, 'on no other way either: the two are of one company')
await refuses(`UPDATE public.mkt_projects SET subsidiary_id = $1 WHERE id = $2`, [CAR, shopReel], /mkt_projects_sold_own/, '…nor is a task that is tied given to another company')
await refuses(`UPDATE public.mkt_sold SET subsidiary_id = $1 WHERE id = $2`, [CAR, newer], /mkt_projects_sold_own/, '…nor its line')
await as(U.josiah, MANAGER)
// One line a task: taken to another, taken off.
const other = await add(HC, SET)
await save(other, { note: 'Johor fair' })
await tie(other, shopReel)
check([(await bill(shopReel)).on, (await line(newer)).tasks, (await line(other)).tasks.length], [other, [], 1], 'to another line: off the one before')
await tie(null, shopReel)
check([(await bill(shopReel)).on, (await line(other)).tasks], [null, []], 'and off it')
await tie(null, shopReel)
const trail = async tid => (await peek(`SELECT actor_name AS actor, action, data ->> 'title' AS title FROM public.mkt_events WHERE project_id = $1 AND action LIKE 'bill %' ORDER BY id`, [tid]))
check(await trail(shopReel), [{ actor: 'SIA', action: 'bill linked', title: 'Shop ads, Dealers' }, { actor: 'SIA', action: 'bill linked', title: 'Shop set, Johor fair' }, { actor: 'SIA', action: 'bill unlinked', title: 'Shop set, Johor fair' }],
  'on its trail: who, and which line — nothing where nothing changed')
// A recurring task is tied whole: any run of it stands for its series.
const weekly = await task(HC, 'Reel again and again', 'recurring', REEL)
const run = await peek1(`SELECT id FROM public.mkt_projects WHERE series_id = $1 ORDER BY run_no LIMIT 1`, [weekly])
check(!!run, true, 'it has a run')
await tie(newer, run)
check([await soldOf(weekly), await soldOf(run), (await bill(run)).on, (await bill(weekly)).on, (await line(newer)).tasks.map(t => t.id)], [newer, null, newer, newer, [weekly]], 'tied from one of its runs: its series is')
// What is billed with a product project, and what is gone, is tied to nothing.
await asSystem()
await q(`INSERT INTO public.mkt_projects (id, track_id, kind, subsidiary_id, title) VALUES ($1, 'MKT-HC-2601-001', 'product', $2, 'A product project')`, [id(7001), HC])
const gone = await (async () => { await as(U.josiah, MANAGER); const t = await task(HC, 'Thrown away'); await asSystem(); await q(`UPDATE public.mkt_projects SET deleted_at = now() WHERE id = $1`, [t]); return t })()
await as(U.josiah, MANAGER)
await refuses(`SELECT public.mkt_sold_task($1, $2)`, [newer, id(7001)], /MKT-HC-2601-001 is billed with its product project/, 'a product project is billed by itself')
check(await bill(id(7001)), null, '…its page asks nothing of this')
await refuses(`SELECT public.mkt_sold_task($1, $2)`, [newer, gone], /not there any more/, 'nor a task that is deleted')
await refuses(`SELECT public.mkt_sold_task($1, $2)`, [NIL, shopReel], /not on this company/, 'nor a line that is not there')
await tie(other, shopReel)
await cut(other, MONTH)
check((await bill(shopReel)).on, null, 'its line taken off the bill: it is for none')
await one(`SELECT public.mkt_sold_restore($1)`, [other])
check((await bill(shopReel)).on, other, '…put back, it is for that one as before')

// ── The list a line picks from ──────────────────────────────────────────────────────────────────────────────────────
await asSystem()
const doneAt = async (name, status, days) => { await as(U.josiah, MANAGER); const t = await task(HC, name); await asSystem(); await q(`UPDATE public.mkt_projects SET status = $2, done_at = now() - make_interval(days => $3) WHERE id = $1`, [t, status, days]); return t }
await doneAt('Done last week', 'done', 7)
await doneAt('Done long ago', 'done', 120)
await doneAt('Called off', 'cancelled', 3)
await as(U.josiah, MANAGER)
const list = async lid => (await one(`SELECT public.mkt_sold_tasks($1)`, [lid]))
const seen = await list(newer)
check(seen.map(t => [t.name, t.on, t.of, t.done]).sort(), [['Done last week', false, null, true], ['Reel again and again', true, null, false], ['Shop reel, Dealers', false, 'Shop set, Johor fair', false]].sort(),
  'its company’s tasks, open or just done, a recurring one once; which are its own, and which are another line’s — never another company’s')
check(Object.keys(seen[0]).sort(), ['code', 'done', 'due', 'flow', 'id', 'name', 'of', 'on'], '…and no more of them than that')
await refuses(`SELECT public.mkt_sold_tasks($1)`, [NIL], /not on the bill any more/, 'of a line that is not there: said')

// ── What a product's tasks are called: which one of them, and what for ──────────────────────────────────────────────
const pack = async links => (await one(`SELECT public.mkt_new_task($1::jsonb)`, [JSON.stringify(links)])).pack
const Z = await add(HC, SET)
await save(Z, { note: 'Raya' })
check(await pack({ sold: Z }), { name: 'Shop set, Raya', note: 'Raya', every: '', jobs: [REEL, REEL, POSTER], parts: [{ flow: REEL, n: 1, of: 2 }, { flow: REEL, n: 2, of: 2 }, { flow: POSTER, n: 1, of: 1 }] },
  'each task: its workflow, which one of how many; what the line is for; the page that runs now reads what it read')
await tie(Z, await task(HC, 'Shop reel 1, Raya', 'quick', REEL))
check((await pack({ sold: Z })).parts, [{ flow: REEL, n: 2, of: 2 }, { flow: POSTER, n: 1, of: 1 }], 'the first one made: the second is still the second')
// Both made, the first called off: the next is neither of them (the review's 5).
const second = await task(HC, 'Shop reel 2, Raya', 'quick', REEL)
await tie(Z, second)
await asSystem()
await q(`UPDATE public.mkt_projects SET status = 'cancelled' WHERE title = 'Shop reel 1, Raya'`)
await as(U.josiah, MANAGER)
check((await pack({ sold: Z })).parts, [{ flow: REEL, n: 3, of: 2 }, { flow: POSTER, n: 1, of: 1 }], 'the first of two called off: the one in its place is the third there was, never a second “2”')
await asSystem()
await q(`UPDATE public.mkt_projects SET deleted_at = now() WHERE title = 'Shop reel 1, Raya'`)
await as(U.josiah, MANAGER)
check((await pack({ sold: Z })).parts[0], { flow: REEL, n: 3, of: 2 }, '…nor where it was deleted')
check(await pack({ product: ADS }), { name: 'Shop ads', note: '', every: 'month', jobs: [REEL, POSTER, POSTER], parts: [{ flow: REEL, n: 1, of: 1 }, { flow: POSTER, n: 1, of: 2 }, { flow: POSTER, n: 2, of: 2 }] }, 'a product by itself: for nothing yet')

// ── Who: as Billing ─────────────────────────────────────────────────────────────────────────────────────────────────
for (const [who, actions, what] of [[U.mei, MAKER, 'whoever makes tasks'], [U.mei, STAFF, 'whoever works on them'], [U.mei, VIEW, 'whoever reads them']]) {
  await as(who, actions)
  check(await bill(shopReel), null, `${what}: nothing of a task’s bill`)
  await refuses(`SELECT public.mkt_sold_tasks($1)`, [newer], /manager/, '…no list')
  await refuses(`SELECT public.mkt_sold_task($1, $2)`, [newer, shopReel], /manager/, '…and ties nothing')
  await refuses(`SELECT public.mkt_sold_task(NULL, $1)`, [shopReel], /manager/, '…nor takes it off')
}
await as(U.mei, MAKER)
check(await pack({ sold: Z }), null, 'nor what was sold, in New Task')
check(await codeOf(`SELECT public.mkt_sold_turn(NULL, NULL)`), '42501', 'the rule itself is nobody’s to call')

m.done('marketing bill ties')
