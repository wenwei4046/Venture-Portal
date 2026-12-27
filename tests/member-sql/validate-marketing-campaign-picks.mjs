// Local PostgreSQL regression for 20261227235000 (2026-12-27 — Marketing View v2, round 2): what a campaign picks from. Its
// products are the Product page's own, of every company that has some there (Carres's were in no list); only a task of its own
// company is linked to it, what was linked across companies before stays, and Undo puts back what was just taken off.
// Marketing's migrations run in production's order (marketing-db.mjs), then this one, twice. No live I/O.
import { id, MAKER, MANAGER, marketingDb, S, sql, STAFF, U, VIEW } from './marketing-db.mjs'

const [PRODUCT, MIG] = ['20261227110000_marketing_product_stories.sql', '20261227235000_marketing_campaign_picks.sql']
const m = await marketingDb({ before: MIG, skip: [PRODUCT] })
const { q, one, peek, peek1, as, asSystem, check, refuses } = m

// The ERP's catalogue and the POS's stories stand in, with the columns production has.
await q(`CREATE TABLE public.erp_product_models (erp_id uuid PRIMARY KEY, erp_company_id bigint NOT NULL DEFAULT 2, model_code text NOT NULL, name text, category text, branding text,
           active boolean NOT NULL DEFAULT true, allowed_options jsonb NOT NULL DEFAULT '{}', removed_at timestamptz)`)
await q(`CREATE TABLE public.erp_products (item_code text NOT NULL, erp_company_id bigint NOT NULL DEFAULT 2, model_erp_id uuid, removed_at timestamptz)`)
await q(`CREATE TABLE public.erp_fabrics (erp_company_id bigint NOT NULL DEFAULT 2, erp_id text, fabric_code text NOT NULL, active boolean NOT NULL DEFAULT true, removed_at timestamptz)`)
await q(`CREATE TABLE public.erp_retail_prices (company_id integer NOT NULL DEFAULT 2, item_code text NOT NULL, model_erp_id text, on_sale boolean NOT NULL, price numeric)`)
await q(`CREATE TABLE public.pos_product_stories (story_id text PRIMARY KEY, model_erp_id text NOT NULL, model_name text NOT NULL DEFAULT '', category text NOT NULL DEFAULT '', series smallint,
           price numeric, content jsonb NOT NULL DEFAULT '{}', media_base text, story_updated_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now())`)
await q(`INSERT INTO public.mkt_subsidiaries (code, name, sort_order) SELECT x.code, x.name, x.n FROM (VALUES ('2990', '2990', 20), ('HC', 'HOUZS Century', 30), ('OHN', 'Ohana', 50)) x(code, name, n)
          WHERE NOT EXISTS (SELECT 1 FROM public.mkt_subsidiaries s WHERE s.code = x.code)`)
// The Product page stands once 2990 is there: its series are 2990's.
await m.run(PRODUCT)
const K = { sofa: id(9001), pillow: id(9002), off: id(9003), fee: id(9004), gone: id(9005), hc: id(9006), hcOff: id(9007) }
await q(`INSERT INTO public.erp_product_models (erp_id, erp_company_id, model_code, name, category, branding, active, removed_at) VALUES
  ('${K.sofa}', 2, '2392', '2392', 'SOFA', NULL, true, NULL), ('${K.pillow}', 2, 'NTYR MCP', 'MEMORY CONTOUR PILLOW', 'ACCESSORY', NULL, true, NULL),
  ('${K.off}', 2, 'VICTORIA', 'Victoria', 'BEDFRAME', NULL, false, NULL), ('${K.fee}', 2, 'DELIVERY', 'Delivery', 'SERVICE', NULL, true, NULL),
  ('${K.gone}', 2, 'OLDIE', 'Oldie', 'SOFA', NULL, true, now()),
  ('${K.hc}', 1, 'AKEMI-1', 'Akemi one', 'MATTRESS', 'AKEMI', true, NULL), ('${K.hcOff}', 1, 'AKEMI-0', 'Akemi nought', 'MATTRESS', 'AKEMI', false, NULL)`)
await q(`INSERT INTO public.erp_retail_prices (item_code, model_erp_id, on_sale, price) VALUES ('2392-A', '${K.sofa}', true, 2990), ('MCP', '${K.pillow}', true, 99), ('VIC', '${K.off}', true, 1990)`)
const PIC = `product-stories/${id(8001)}.jpg`
await q(`INSERT INTO public.pos_product_stories (story_id, model_erp_id, model_name, category, series, price, content, media_base, story_updated_at) VALUES ('st-1', $1, '2392', 'SOFA', 2, 3990, $2::jsonb, 'https://pos.example/media', '2026-12-22T03:00:00Z')`,
  [K.sofa, JSON.stringify({ hero: null, homes: [], items: [{ name: 'About', h: '', t: 'A low sofa', f: '', b1: '', b2: '', m: { key: PIC, kind: 'image' }, p1: null }] })])

const co = code => peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = $1`, [code])
const [CAR, POS, HC, OHN] = [await co('CAR'), await co('2990'), await co('HC'), await co('OHN')]
const kit = (sub = null, user = U.siti, actions = VIEW) => as(user, actions).then(() => one(`SELECT public.mkt_campaign_kit($1)`, [sub]))
const of = (k, sub) => k.models.filter(x => x.sub === sub)
const day = n => peek1(`SELECT ((now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date + $1::integer)::text`, [n])
const [D2, D9] = [await day(2), await day(9)]
const save = (patch, user = U.mei, actions = MAKER) => as(user, actions).then(() => one(`SELECT public.mkt_campaign_save(NULL, NULL, $1::jsonb)`, [JSON.stringify({ sub: CAR, name: 'New arrivals', from: D2, until: D9, ...patch })]))
const task = (sub, title) => as(U.josiah, MANAGER).then(() => one(`SELECT public.mkt_task_create($1, 'quick', $2, 'social', 'A brief', $3::jsonb, NULL)`, [sub, title, JSON.stringify([{ name: 'Edit', who: S.mei, sla: 2, form: [{ label: 'Copy', type: 'Text' }] }])]))
const link = (c, x, on = true, kind = 'task') => as(U.siti, STAFF).then(() => one(`SELECT public.mkt_campaign_link($1, $2, $3, $4)`, [c, kind, x, on]))
const linkNo = async (c, x, pattern, what) => { await as(U.siti, STAFF); await refuses(`SELECT public.mkt_campaign_link($1, 'task', $2, true)`, [c, x], pattern, what) }
const links = c => peek1(`SELECT count(*)::int FROM public.mkt_campaign_links WHERE campaign_id = $1`, [c])

// ── Before: Carres's products are in no list, and any company's task is linked ──────────────────────────────────────
const before = await kit()
check([of(before, CAR).length, of(before, POS).map(x => x.name), of(before, HC).map(x => x.name)], [0, ['2392', 'MEMORY CONTOUR PILLOW'], ['Akemi one']], 'as the user found it')
const promo = await save({ name: 'Raya lead' })
const other = await task(POS, 'Bedframe reel')
await link(promo.id, other.id)

// ── The migration, twice: one statement in each of the two, all the rest as it was ──────────────────────────────────
const SWAPPED = { 'mkt_campaign_kit(uuid)': ["public.mkt_holiday_ok(x.states)) h), '[]'::jsonb),", "'typed', coalesce(("], 'mkt_campaign_link(uuid, text, uuid, boolean)': ["'That task is not there any more.'", "ELSIF p_kind = 'minutes' THEN"] }
const body = f => peek1(`SELECT replace(prosrc, chr(13), '') FROM pg_proc WHERE oid = 'public.${f}'::regprocedure`)
const md5 = f => peek1(`SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc WHERE oid = 'public.${f}'::regprocedure`)
const HEAD = (await sql(MIG)).split('\nBEGIN;')[0]
const WAS = {}
for (const f of Object.keys(SWAPPED)) WAS[f] = [await body(f), await md5(f)]
await asSystem()
await m.run(MIG)
const once = {}
for (const f of Object.keys(SWAPPED)) once[f] = await body(f)
await m.run(MIG)
for (const [f, [head, tail]] of Object.entries(SWAPPED)) {
  const [now, [was, wasMd5]] = [await body(f), WAS[f]]
  check([now === once[f], now === was, now.startsWith(was.slice(0, was.indexOf(head) + head.length)), now.endsWith(was.slice(was.indexOf(tail)))], [true, false, true, true], `${f}: one statement, once, however often it runs; before and after it as it was`)
  check(HEAD.includes(`${wasMd5} -> ${await md5(f)}`), true, `${f}: the fingerprints its header gives`)
}

// ── Its products: the Product page's own ────────────────────────────────────────────────────────────────────────────
let all = await kit()
const page = await as(U.siti, VIEW).then(() => one(`SELECT public.mkt_product_list('car', false)`))
check([of(all, CAR).length, of(all, CAR).map(x => [x.id, x.name, x.kind, x.off ?? false])], [23, page.rows.map(r => [`model:${r.key}`, r.name, r.kind, !r.on])], 'Carres’s: every one its Product page has, by the same name and kind')
check(of(all, CAR).filter(x => x.off).map(x => x.name), ['AM 9038', 'DSL 8019'], 'one off sale is there, and says so')
check(of(all, POS).map(x => [x.name, x.off ?? false]), [['2392', false], ['MEMORY CONTOUR PILLOW', false], ['Victoria', true]], '2990’s too: no fee, none taken off the list')
const [sofa, pillow] = ['2392', 'MEMORY CONTOUR PILLOW'].map(n => of(all, POS).find(x => x.name === n))
check([sofa.pic, sofa.face ?? null, sofa.brand], [`https://pos.example/media/${id(8001)}.jpg`, null, '2990’s Beyond'], 'its picture at the POS’s address, found by its series')
check([pillow.pic ?? null, pillow.brand, pillow.code, sofa.code ?? null], [null, 'NTYR MCP', 'NTYR MCP', null], 'and by its code, where that says more than its name')
check(of(all, HC), [{ sub: HC, id: `model:${K.hc}`, name: 'Akemi one', code: 'AKEMI-1', kind: 'MATTRESS', brand: 'AKEMI' }], 'HOUZS Century has no such page: the ERP’s models on sale, as before')
check(all.models.map(x => x.sub).filter((x, i, a) => x !== a[i - 1]), [CAR, POS, HC], 'company by company, each once')
check([of(all, OHN).length, of(await kit(OHN), OHN).length], [0, 0], 'a company with none: a name is typed, as now')
check(/price|cost|margin|2990,|3990|"asks"/i.test(JSON.stringify(all.models)), false, 'no price and no cost')

check(all.known, await peek1(`SELECT jsonb_agg(jsonb_build_object('id', id, 'code', code, 'name', name) ORDER BY sort_order, name) FROM public.mkt_subsidiaries WHERE active`), 'and whose a task may be: every company there is')

// Typed on the Product page: there at once. Its photo in the bucket is a path of its own, never an address.
const F = id(7001)
await as(U.mei, STAFF)
const born = await one(`SELECT public.mkt_product_save('CAR', $1, 0, $2::jsonb)`, [id(3001), JSON.stringify({ name: 'AM 9099', kind: 'SOFA' })])
await asSystem()
await q(`INSERT INTO public.file_objects (bucket_id, name, owner_id, metadata) VALUES ('marketing', $1, $2, '{"size": 1234, "mimetype": "image/jpeg"}'), ('marketing', $3, $2, '{"size": 12, "mimetype": "image/jpeg"}')`,
  [`product/${F}/am-9099.jpg`, U.mei, `product/${F}/preview.jpg`])
await as(U.mei, STAFF)
await one(`SELECT public.mkt_product_save('CAR', $1, $2, $3::jsonb)`, [born.key, born.rev, JSON.stringify({ photos: [{ id: F, path: `product/${F}/am-9099.jpg`, preview: `product/${F}/preview.jpg` }] })])
all = await kit(CAR)
check([all.models.length, all.models.every(x => x.sub === CAR)], [24, true], 'one company’s alone when it is asked for: Carres’s 24')
check(all.models.find(x => x.name === 'AM 9099'), { sub: CAR, id: `model:${born.key}`, name: 'AM 9099', kind: 'SOFA', face: `product/${F}/preview.jpg` }, 'the new one, by the small picture of its photo')
const made = await save({ name: 'AM 9099 launch', products: [{ id: `model:${born.key}`, name: 'AM 9099' }] })
check(made.products, [{ id: `model:${born.key}`, name: 'AM 9099' }], 'and a campaign of it is made')
await as(U.mei, STAFF)
await one(`SELECT public.mkt_product_drop('CAR', $1)`, [born.key])
check((await kit(CAR)).models.length, 23, 'deleted there, it is offered no more')
await peek(`UPDATE public.mkt_subsidiaries SET active = false WHERE id = $1`, [POS])
check(of(await kit(), POS).length, 0, 'nor are those of a company that has stopped')
await peek(`UPDATE public.mkt_subsidiaries SET active = true WHERE id = $1`, [POS])
await as(U.lee, [])
await refuses(`SELECT public.mkt_campaign_kit()`, [], /not open to your account/, 'Marketing’s own, as before')

// ── Its tasks: its own company's ────────────────────────────────────────────────────────────────────────────────────
const own = await task(CAR, 'Raya reel')
const theirs = await task(POS, 'Mattress posts')
check((await link(promo.id, own.id)).on, true, 'a task of Carres’s, on Carres’s campaign')
await linkNo(promo.id, theirs.id, /Only a task of Carres goes with this campaign\./, 'one of another company is refused, by whose it may be')
try {
  await one(`SELECT public.mkt_campaign_link($1, 'task', $2, true)`, [promo.id, theirs.id])
} catch (e) {
  check(e.code, '22023', 'as a refusal — never a code PostgREST runs again')
}
check([await links(promo.id), await peek1(`SELECT count(*)::int FROM public.mkt_events WHERE project_id = $1 AND action = 'campaign linked'`, [theirs.id])], [2, 0], 'and nothing is written')
const campaigns = await peek1(`SELECT count(*)::int FROM public.mkt_campaigns`)
await as(U.mei, MAKER)
await refuses(`SELECT public.mkt_campaign_save(NULL, NULL, $1::jsonb)`, [JSON.stringify({ sub: CAR, name: 'For a task', from: D2, until: D9, task: theirs.id })], /Only a task of Carres/, 'a new campaign made for a task: the task’s own company')
check(await peek1(`SELECT count(*)::int FROM public.mkt_campaigns`), campaigns, 'refused whole')
check((await save({ sub: POS, name: 'Mattress week', task: theirs.id })).tasks.map(t => t.id), [theirs.id], 'made for its own company, it is linked')

// What was linked across companies before stays, is shown, and may be taken off; pressed by mistake, Undo puts it back.
await as(U.siti, VIEW)
check((await one(`SELECT public.mkt_campaign($1)`, [promo.code])).tasks.map(t => t.id).sort(), [other.id, own.id].sort(), 'linked before: there as before')
check((await link(promo.id, other.id)).on, true, 'said again, it is no mistake')
check([(await link(promo.id, other.id, false)).on, await links(promo.id)], [false, 1], 'taken off')
const two = await save({ name: 'Another of Carres' })
await linkNo(two.id, other.id, /Only a task of Carres/, 'it may not go on another one of Carres’s for that')
check([(await link(promo.id, other.id)).on, await links(promo.id)], [true, 2], 'Undo: back where it was')
await link(promo.id, other.id, false)
await peek(`UPDATE public.mkt_events SET at = at - interval '61 minutes' WHERE project_id = $1 AND action = 'campaign unlinked'`, [other.id])
await linkNo(promo.id, other.id, /Only a task of Carres/, 'an hour later it is a new link, and refused')

// Minutes are a meeting's, whoever it was about: a campaign's page still finds them.
await asSystem()
await q(`INSERT INTO public.mkt_minutes_templates (id, name) VALUES ($1, 'A talk of long ago')`, [id(701)])
await q(`INSERT INTO public.mkt_minutes_versions (template_id, version, fields, rules) VALUES ($1, 1, '[]', '{}')`, [id(701)])
await q(`INSERT INTO public.mkt_minutes (id, project_id, template_id, template_version, title, created_by) VALUES ($1, $2, $3, 1, 'Kickoff', $4)`, [id(710), other.id, id(701), U.mei])
check((await link(promo.id, id(710), true, 'minutes')).on, true, 'minutes of another company’s task are linked as before')

m.done('marketing campaign picks')
