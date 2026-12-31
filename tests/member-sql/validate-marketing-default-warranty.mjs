// Local PostgreSQL regression for 20261231070000 (2026-12-31 — Marketing › Product): what a kind of product is covered for is
// written once, and every product of it says so where it says nothing else — on its page, to an AI, and to the POS. Which rows
// a customer reads is held to one list of cases (marketing-warranty.json), the page's own `rowsSeen` to the same. Marketing's
// migrations run in production's order (marketing-db.mjs), then this one, twice. No live I/O.
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { id, MANAGER, marketingDb, sql, STAFF, U, VIEW } from './marketing-db.mjs'

const MIG = '20261231070000_marketing_default_warranty.sql'
const STORIES = '20261227110000_marketing_product_stories.sql'
const TO_THE_POS = '20261227223000_marketing_products_to_the_pos.sql'
const m = await marketingDb({ skip: [STORIES, TO_THE_POS, MIG] })
const { db, q, one, peek, peek1, as, asSystem, check, refuses } = m
const J = JSON.stringify

// ── The portal round it ─────────────────────────────────────────────────────────────────────────────────────────────
// The feed's own migration as production has it; the ERP's catalogue and its log stand in, with the columns production has.
await db.exec(await sql('20261224120000_retail_2990_and_stories.sql'))
await db.exec(`
  CREATE TABLE public.erp_product_models (erp_id uuid PRIMARY KEY, erp_company_id bigint NOT NULL DEFAULT 2, model_code text NOT NULL, name text, category text,
    active boolean NOT NULL DEFAULT true, allowed_options jsonb NOT NULL DEFAULT '{}', removed_at timestamptz);
  CREATE TABLE public.erp_products (item_code text NOT NULL, erp_company_id bigint NOT NULL DEFAULT 2, model_erp_id uuid, removed_at timestamptz);
  CREATE TABLE public.erp_fabrics (erp_company_id bigint NOT NULL DEFAULT 2, erp_id text, fabric_code text NOT NULL, active boolean NOT NULL DEFAULT true, removed_at timestamptz);
  CREATE TABLE public.user_permission_cells (user_id uuid NOT NULL, function_key text NOT NULL, action text NOT NULL, scope text, PRIMARY KEY (user_id, function_key, action));
  CREATE TABLE public.erp_sync_events (id bigserial PRIMARY KEY, doc_no text, period_month date, status text NOT NULL, message text, warnings text[], snapshot_at timestamptz, payload jsonb, received_at timestamptz NOT NULL DEFAULT now());
  ALTER TABLE public.app_notifications ADD CONSTRAINT app_notifications_ref_kind_check CHECK (ref_kind = ANY (ARRAY['mkt_project'::text, 'mkt_quote'::text, 'memo'::text]));
  INSERT INTO public.mkt_subsidiaries (code, name, sort_order) VALUES ('2990', '2990', 20) ON CONFLICT DO NOTHING;
`)
await m.run(STORIES)
await q(`INSERT INTO public.pos_feed_state (feed, key_sha256) VALUES ('product-stories', $1)`, [createHash('sha256').update('a key only the POS has, as long as its own is').digest('hex')])
await m.run(TO_THE_POS)
const K = { sofa: id(9001), makoto: id(9008), nook: id(9011), aria: id(9002), akka: id(9003), pillow: id(9009) }
await q(`INSERT INTO public.erp_product_models (erp_id, model_code, name, category) VALUES ('${K.sofa}', '2392', '2392', 'SOFA'), ('${K.makoto}', 'Makoto', 'Makoto', 'SOFA'), ('${K.nook}', 'Nook', 'Nook', 'SOFA'),
  ('${K.aria}', 'aria', 'ARIA', 'BEDFRAME'), ('${K.akka}', 'AKKA-FIRM', 'AKKA-FIRM', 'MATTRESS'), ('${K.pillow}', 'PILLOW', 'Pillow', 'FABRIC_ACCESSORY')`)
await q(`INSERT INTO public.erp_retail_prices (company_id, item_code, model_erp_id, on_sale, price) SELECT 2, m.model_code || '-1', m.erp_id::text, true, 990 FROM public.erp_product_models m`)

const read = (key, brand = '2990') => as(U.siti, VIEW).then(() => one(`SELECT public.mkt_product($1, $2)`, [brand, key]))
const list = (brand = '2990', whole = false) => as(U.siti, VIEW).then(() => one(`SELECT public.mkt_product_list($1, $2)`, [brand, whole]))
const now = async (key, patch, brand = '2990') => { const { rev } = await read(key, brand); await as(U.mei, STAFF); return one(`SELECT public.mkt_product_save($1, $2, $3, $4::jsonb)`, [brand, key, rev, J(patch)]) }
const publish = async key => { const d = await read(key); return now(key, { pub: true, ...(d.typed ? {} : { out: d.series ?? '' }) }) }
const ask = async (have = null) => { await as(null, [], 'service_role'); return one(`SELECT public.pos_products_read($1, '{}')`, [have]) }
const of = (a, key) => a.products?.find(p => p.modelId === key)
/** The warranties of a brand, as its page sends them: only the kinds that changed, on the count they were read at. */
const cover = async (set, { rev, brand = '2990', user = U.mei, actions = STAFF } = {}) => {
  const at = rev ?? (await list(brand)).warranty.rev
  await as(user, actions)
  return one(`SELECT public.mkt_product_warranty($1, $2, $3::jsonb)`, [brand, at, J(set)])
}
const coverNo = async (set, pattern, what, { rev, brand = '2990', user = U.mei, actions = STAFF } = {}) => {
  const at = rev ?? (await list(brand)).warranty.rev
  await as(user, actions)
  await refuses(`SELECT public.mkt_product_warranty($1, $2, $3::jsonb)`, [brand, at, J(set)], pattern, what)
}
const codeOf = async (text, params) => { try { await q(text, params); return 'done' } catch (e) { return e.code } }
/** Time goes by: what was typed rests, what was asked is a while ago. */
const later = async (what = '1 minute') => {
  await asSystem()
  await q(`UPDATE public.mkt_product_stories SET typed_at = CASE WHEN typed_at = 'infinity' THEN typed_at ELSE typed_at - $1::interval END, updated_at = updated_at - $1::interval`, [what])
  await q(`UPDATE public.mkt_product_series SET updated_at = updated_at - $1::interval`, [what])
  await q(`UPDATE public.pos_feed_state SET read_at = read_at - $1::interval, looked_at = looked_at - $1::interval, first_read_at = first_read_at - $1::interval`, [what])
  if (await peek1(`SELECT count(*)::int FROM information_schema.columns WHERE table_name = 'mkt_product_names' AND column_name = 'warranty_at'`)) await q(`UPDATE public.mkt_product_names SET warranty_at = warranty_at - $1::interval`, [what])
}

// ── As it is before it ──────────────────────────────────────────────────────────────────────────────────────────────
// Published: a sofa with a story and no spec, one whose Warranty says something else, one whose row was taken off; a bed with a
// story; a mattress that is a draft; a pillow that only stands in a series.
const SAYS = t => ({ items: [{ id: 'n1', name: 'About', t, h: '', f: '' }] })
await now(K.sofa, SAYS('It reclines'))
await publish(K.sofa)
await now(K.makoto, { ...SAYS('Low'), rows: [{ id: 'size', name: 'Size', v: '220 cm' }, { id: 'warranty', name: 'Warranty', v: '2 years, ex-display' }] })
await publish(K.makoto)
await now(K.nook, { ...SAYS('Small'), rows: [{ id: 'size', name: 'Size', v: '140 cm' }] })
await publish(K.nook)
await now(K.aria, SAYS('Oak'))
await publish(K.aria)
await now(K.akka, SAYS('Firm'))
await now(K.pillow, { series: (await list()).series[0].id })
const forte = (await list('CAR')).rows.find(r => r.kind === 'SOFA').key
await later()

const TOUCHED = { 'mkt_product_list(text,boolean)': '6d5e87fd70e3e6bb39c9af7ee917bcf3', 'mkt_product_rows(uuid,text,text[],boolean)': '3d22d53f737bd7f0b39265148d4d3491', 'mkt_product_tablet(jsonb)': '4d7e0e426b54474be9b2c84fe9d03ea8',
  'pos_products_read(text,text[])': 'aa4f7e4e8d47ff9137ce6b055677d19c' }
const STAYS = { 'mkt_product_name(text,text,text,boolean)': '38d57f5f2f3a1a095d50f5bd9355d649', 'mkt_product_fit(text,integer)': '7ea554e75289f178378a57b061cb711b', 'mkt_product_brand(text)': '6ae2ca59af0f494651cb9afad362bad0' }
const body = f => peek1(`SELECT replace(prosrc, chr(13), '') FROM pg_proc WHERE oid = 'public.${f}'::regprocedure`)
const md5 = v => createHash('md5').update(v).digest('hex')
const was = {}
for (const [f, sum] of Object.entries({ ...TOUCHED, ...STAYS })) { was[f] = await body(f); check(md5(was[f]), sum, `${f}: as production runs it before this`) }
const before = { list: await list(), whole: await list('2990', true), car: await list('CAR', true), names: (await list()).names, doc: await read(K.sofa), pos: await ask() }
check(before.pos.products.map(p => [p.modelName, p.spec.map(r => r.name)]), [['2392', []], ['ARIA', []], ['Pillow', []], ['Makoto', ['Size', 'Warranty']], ['Nook', ['Size']]].sort((a, b) => before.pos.products.findIndex(p => p.modelName === a[0]) - before.pos.products.findIndex(p => p.modelName === b[0])),
  'what the POS is told before it: the draft is not in it')

await asSystem()
await m.run(MIG)
const once = {}
for (const f of Object.keys(TOUCHED)) once[f] = await body(f)
await m.run(MIG)
for (const f of Object.keys(TOUCHED)) {
  check([await body(f), once[f] === was[f]], [once[f], false], `${f}: changed, and the same however often it runs`)
  const lines = once[f].split('\n')
  check(was[f].split('\n').filter(l => !lines.includes(l)).map(l => l.trim().slice(0, 46)), f.startsWith('mkt_product_rows') ? ["'items', x.items, 'secs', x.secs, 'rows', x.sp"] : [], `${f}: every line of it still there`)
}
for (const [f, sum] of Object.entries(STAYS)) check(md5(await body(f)), sum, `${f}: untouched`)

// ── Until somebody writes one ───────────────────────────────────────────────────────────────────────────────────────
const NONE = { rev: 0, of: {}, by: null, at: null }
const { warranty: w0, ...listNow } = await list()
check([w0, listNow], [NONE, before.list], 'the list is as it was, and says that there is none')
const bare = l => ({ ...l, rows: l.rows.map(({ warranty, ...r }) => { check(warranty, '', 'a product read whole says that its kind has none'); return r }) })
const { warranty: w1, ...wholeNow } = await list('2990', true)
const { warranty: w2, ...carNow } = await list('CAR', true)
check([w1, bare(wholeNow), w2, bare(carNow)], [NONE, before.whole, NONE, before.car], 'and so is every product')
const { warranty: wd, ...docNow } = await read(K.sofa)
check([wd, docNow], ['', before.doc], 'one alone, too')
const same = await ask()
check([same.version, same.products], [before.pos.version, before.pos.products], 'the POS is told the very same: nothing changed for a tablet')

// ── Which rows a customer reads ─────────────────────────────────────────────────────────────────────────────────────
const CASES = JSON.parse(await readFile(new URL('./marketing-warranty.json', import.meta.url), 'utf8'))
const seen = (rows, words) => peek1('SELECT public.mkt_product_rows_seen($1::jsonb, $2)', [rows === null ? null : J(rows), words])
for (const c of CASES) check((await seen(c.rows, c.warranty)).filter(r => r.name.trim() && r.v.trim()).map(r => [r.name.trim(), r.v]), c.says, c.it)
check([await seen('null', 'x').then(r => r.length), await seen({ a: 1 }, ''), await seen(null, null), await seen([{ id: 'a', name: 'Warranty' }], 'x')], [1, [], [], [{ id: 'a', name: 'Warranty', v: 'x' }]], 'whatever else stands there is no list; a row without words says its kind’s')

// ── Written once ────────────────────────────────────────────────────────────────────────────────────────────────────
const TEN = 'Frame 10 years\nFoam 5 years'
let w = await cover({ SOFA: TEN })
check([w.rev, w.of, w.by, !!w.at], [1, { SOFA: TEN }, 'Mei', true], 'one kind: who wrote it, and when')
check([(await list()).warranty, (await list('CAR')).warranty], [w, NONE], 'on its list; Carres’s sofas are Carres’s')
check([(await read(K.sofa)).warranty, (await read(K.makoto)).warranty, (await read(K.aria)).warranty, (await read(forte, 'CAR')).warranty], [TEN, TEN, '', ''], 'every sofa of 2990’s has it beside its own rows')
const after = (await list('2990', true)).rows
check(after.map(({ warranty: _w, ...r }) => r), before.whole.rows, 'and nothing of it stands in any product: none was written of, none is told, nor published by it')
check((await peek(`SELECT count(*)::int AS n FROM public.mkt_product_stories WHERE spec::text LIKE '%10 years%'`))[0].n, 0, 'not copied anywhere')
w = await cover({ MATTRESS: 'Springs 10 years', BEDFRAME: 'Frame 5 years' })
check([w.rev, Object.keys(w.of).sort(), w.of.SOFA], [3, ['BEDFRAME', 'MATTRESS', 'SOFA'], TEN], 'two at once; what was not sent stays')
check([(await cover({ SOFA: TEN })).rev, (await cover({ SOFA: `${TEN} ` })).rev, (await cover({ SOFA: TEN })).rev], [3, 4, 5], 'the same words again are no change; a blank more is, as it is typed')
check((await cover({ BEDFRAME: '' })).of, { SOFA: TEN, MATTRESS: 'Springs 10 years' }, 'taken out again')
// The two halves of a kind's line leave each other alone.
await as(U.mei, STAFF)
await one(`SELECT public.mkt_product_name('2990', 'SOFA', 'Legs of its own', true)`)
const l2 = await list()
check([l2.names.SOFA.at(-1).items.at(-1), l2.warranty.of.SOFA, l2.warranty.rev, l2.names.MATTRESS], ['Legs of its own', TEN, 6, before.names.MATTRESS], 'a name put on the list moves no warranty, nor a warranty the names')
await asSystem()
await q(`DELETE FROM public.mkt_product_names n USING public.mkt_subsidiaries s WHERE s.id = n.subsidiary_id AND s.code = 'CAR' AND n.kind = 'SOFA'`)
check([(await cover({ SOFA: 'Carres 3 years' }, { brand: 'CAR' })).of, (await list('CAR')).names.SOFA.map(g => [g.name, g.items]), (await read(forte, 'CAR')).warranty],
  [{ SOFA: 'Carres 3 years' }, [['Introduction', ['About', 'Featured', 'Background']], ['Material', ['Material']]], 'Carres 3 years'], 'a kind nobody has named an item of yet: its line is made, with the names every kind has')

// ── Two at once, and what is not taken ──────────────────────────────────────────────────────────────────────────────
const at = (await list()).warranty.rev
await as(U.mei, STAFF)
check([await codeOf(`SELECT public.mkt_product_warranty('2990', $1, '{"SOFA": "Mine"}'::jsonb)`, [at - 1]), await codeOf(`SELECT public.mkt_product_warranty('2990', NULL, '{"SOFA": "Mine"}'::jsonb)`, [])], ['PT409', 'PT409'], 'on the count they were read at, never on another')
check([(await list()).warranty.of.SOFA, (await list()).warranty.rev], [TEN, at], 'and nothing of it is kept')
await coverNo({ SOFA: 'x' }, /Changing the warranty is not open to your account/, 'it asks Edit', { user: U.siti, actions: VIEW })
await coverNo({ sofa: 'x' }, /at most 5,000 characters/, 'a kind as the ERP writes it')
await coverNo({ SOFA: 5 }, /at most 5,000 characters/, 'words')
await coverNo({ SOFA: null }, /at most 5,000 characters/, 'never nothing at all')
await coverNo({ SOFA: 'x'.repeat(5001) }, /at most 5,000 characters/, 'as long as a row of a spec may be')
await coverNo({ MATTRESS: 'Changed', SOFA: 'x'.repeat(5001) }, /at most 5,000 characters/, 'one that is not taken')
check((await list()).warranty.of.MATTRESS, 'Springs 10 years', '…takes the others back with it')
await coverNo({}, /Nothing to save/, 'nothing')
await as(U.mei, STAFF)
await refuses(`SELECT public.mkt_product_warranty('2990', $1, '["SOFA"]'::jsonb)`, [at], /Nothing to save/, 'nor a list')
await refuses(`SELECT public.mkt_product_warranty('HC', 0, '{"SOFA": "x"}'::jsonb)`, [], /Pick 2990 or Carres/, 'of a company that has such a page')
check((await cover({ DINING: 'x'.repeat(5000) }, { user: U.josiah, actions: MANAGER })).by, 'SIA', 'the last who wrote is named')
await cover({ DINING: '' })
for (const f of [`mkt_product_rows_seen('[]'::jsonb, '')`, `mkt_product_warranties('${id(1)}')`]) {
  await as(U.josiah, MANAGER)
  await refuses(`SELECT public.${f}`, [], /permission denied/, `${f.split('(')[0]}: no browser may call it`)
}
await as(null, [], 'anon')
await refuses(`SELECT public.mkt_product_warranty('2990', 0, '{"SOFA": "x"}'::jsonb)`, [], /permission denied/, 'nor a stranger what a writer may')
await as(U.josiah, MANAGER)
await refuses(`SELECT * FROM public.mkt_product_names`, [], /permission denied/, 'the table itself is nobody’s to read')
const line = (await peek(`SELECT mode, ignore FROM public.audit_registered WHERE t = 'mkt_product_names'`))[0]
check([line.mode, line.ignore.includes('warranty'), line.ignore.includes('warranty_rev')], ['all', false, true], 'who changed what it says is in the history; its count is not')

// ── What the POS reads ──────────────────────────────────────────────────────────────────────────────────────────────
await later()
const told = await ask()
const spec = (a, key) => of(a, key)?.spec.map(r => [r.name, r.text])
check([spec(told, K.sofa), spec(told, K.makoto), spec(told, K.nook), spec(told, K.aria), of(told, K.akka)], [[['Warranty', TEN]], [['Size', '220 cm'], ['Warranty', '2 years, ex-display']], [['Size', '140 cm']], [], undefined],
  'a sofa that is published says it; its own words stand; a row taken off is not put back; a bed has none; a draft goes nowhere')
check([spec(told, K.pillow), of(told, K.pillow).story, told.version === before.pos.version, of(told, K.makoto).stamp === of(before.pos, K.makoto).stamp, of(told, K.sofa).stamp === of(before.pos, K.sofa).stamp], [[], null, false, true, false],
  'one that only stands in a series says nothing by it; it is news of those that go by it, and of no other')
check(JSON.stringify(of(told, K.sofa).story), JSON.stringify(of(before.pos, K.sofa).story), 'its story is untouched')
await cover({ FABRIC_ACCESSORY: 'None' })
await later()
check(spec(await ask(), K.pillow), [], 'a warranty by itself is nothing published')
await cover({ FABRIC_ACCESSORY: '' })
await later()
// The switch: the POS has told its prices apart, and says that it has the last answer. From then on, nothing written is answered at once.
clock: {
  await as(null, [], 'service_role')
  await one(`SELECT public.pos_feed_heard($1::jsonb)`, [J({ snapshotAt: '2026-12-31T03:00:00Z', mediaBase: 'https://pos.example/media', stories: [], prices: { series: { 1: 2990, 2: 3990, 3: 4990 }, products: {} }, seriesOf: {}, series: [] })])
  const last = await ask()
  await ask(last.version)
  check(await peek1(`SELECT reads_since IS NOT NULL FROM public.pos_feed_state`), true, 'it reads from here')
  const steady = await ask(last.version)
  await later('2 minutes')
  const quiet = await ask(steady.version ?? last.version)
  check([quiet.same, Object.keys(quiet).sort()], [true, ['same', 'version']], 'nothing written since: the same')
  // Being typed: those that go by it wait — they are neither told, nor taken back —, the rest go on.
  await cover({ SOFA: 'Frame 12 ye' })
  const typing = await ask(quiet.version)
  check([of(typing, K.sofa), typing.gone, !!of(typing, K.makoto), !!of(typing, K.nook), !!of(typing, K.aria)], [undefined, [], true, true, true], 'half a word goes to no tablet: the sofa that would say it waits, and is not taken back')
  await cover({ SOFA: 'Frame 12 years' })
  await later('30 seconds')
  const rested = await ask(typing.version)
  check([spec(rested, K.sofa), rested.gone, rested.same], [[['Warranty', 'Frame 12 years']], [], undefined], 'once nobody has typed for a while it is told, though nothing of the product was touched')
  check((await ask(rested.version)).same, true, 'and that is that')
  await later('2 minutes')
  check((await ask(rested.version)).same, true, 'asked again, the same')
  // Its own words, and back.
  const doc = await read(K.sofa)
  await now(K.sofa, { rows: [{ id: 'warranty', name: 'Warranty', v: 'Ours alone' }] })
  await later()
  const own = await ask(rested.version)
  check([doc.rows, spec(own, K.sofa)], [null, [['Warranty', 'Ours alone']]], 'a word of its own takes its place')
  await cover({ SOFA: 'Frame 15 years' })
  check([spec(await ask(own.version), K.sofa) ?? 'the same', (await ask(own.version)).same], ['the same', true], 'what is written for the kind then is no news of it, and holds it back from nothing')
  await now(K.sofa, { rows: [{ id: 'warranty', name: 'Warranty', v: '' }] })
  await later()
  check(spec(await ask(own.version), K.sofa), [['Warranty', 'Frame 15 years']], 'emptied, it goes by its kind again')
  // Back to a draft: gone, whatever its kind is covered for.
  await now(K.sofa, { pub: false })
  await cover({ SOFA: 'Frame 20 years' })
  await later()
  const off = await ask(own.version)
  check([of(off, K.sofa), off.gone.includes(K.sofa)], [undefined, true], 'back to a draft: nothing of it is told any more')
}
// A home whose owner took the yes back goes at once, though a warranty is being typed that minute.
{
  await asSystem()
  await q(`INSERT INTO public.file_objects (bucket_id, name, owner_id, metadata) VALUES ('marketing', $1, $2, '{"size": 1000, "mimetype": "image/jpeg"}')`, [`product/${id(6)}/home.jpg`, U.mei])
  const home = ok => ({ homesOn: true, homes: [{ id: id(6), path: `product/${id(6)}/home.jpg`, area: 'Klang', lay: 'Terrace', say: 'So bright', ok }] })
  await publish(K.sofa)
  await now(K.sofa, home(true))
  // Its public copy, as the page has it made.
  const copies = async done => { await as(U.mei, STAFF); return one(`SELECT public.mkt_product_copies($1, $2::text[])`, [K.sofa, done]) }
  const { make } = await copies([])
  for (const f of make) await q(`INSERT INTO public.file_objects (bucket_id, name, metadata) VALUES ('product-stories', $1, '{"size": 1000, "mimetype": "image/jpeg"}')`, [f.name])
  await copies(make.map(f => f.name))
  await later('11 minutes')
  const there = await ask()
  await ask(there.version)
  await now(K.sofa, home(false))
  await cover({ SOFA: 'Frame 25 ye' })
  const taken = await peek1(`SELECT typed_at = 'infinity' FROM public.mkt_product_stories WHERE model_key = $1`, [K.sofa])
  const gone = await ask(there.version)
  check([of(there, K.sofa).story.homes.map(h => h.area), taken, of(gone, K.sofa)?.story.homes], [['Klang'], true, []], 'a yes taken back waits for nothing')
}
m.done('marketing default warranty')
