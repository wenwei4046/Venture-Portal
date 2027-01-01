// Local PostgreSQL regression for 20270102233000 (2027-01-02 — Marketing › Product: a home's colour goes to the 2990 POS by the name on its card in the showroom, found by its name
// and not by its code). Marketing's migrations run in production's order (marketing-db.mjs), then this one, twice. Every home here is made up. No live I/O.
import { id, marketingDb, STAFF, U, VIEW } from './marketing-db.mjs'

const MIG = '20270102233000_marketing_home_colour.sql'
const m = await marketingDb({ before: MIG })
const { db, q, one, peek1, as, asSystem, check, refuses } = m
const J = JSON.stringify

const sum = () => peek1(`SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc WHERE oid = 'public.mkt_product_tablet(jsonb)'::regprocedure`)
check(await sum(), '4025ee56be1018b3008af3b04669eeda', 'as production runs it before this')
await m.run(MIG)
const once = await sum()
await m.run(MIG)
check([await sum(), once === '4025ee56be1018b3008af3b04669eeda'], [once, false], 'changed, and the same however often it runs')

// ── The portal round it: the ERP's lists and the POS's feed stand in, with the columns production has ───────────────
await db.exec(`
  CREATE TABLE public.erp_product_models (erp_id uuid PRIMARY KEY, erp_company_id bigint NOT NULL DEFAULT 2, model_code text NOT NULL, name text, category text,
    active boolean NOT NULL DEFAULT true, allowed_options jsonb NOT NULL DEFAULT '{}', removed_at timestamptz);
  CREATE TABLE public.erp_products (item_code text NOT NULL, erp_company_id bigint NOT NULL DEFAULT 2, model_erp_id uuid, removed_at timestamptz);
  CREATE TABLE public.erp_fabrics (erp_company_id bigint NOT NULL DEFAULT 2, erp_id text, fabric_code text NOT NULL, description text, series text, active boolean NOT NULL DEFAULT true, removed_at timestamptz);
  CREATE TABLE public.erp_retail_prices (company_id integer NOT NULL DEFAULT 2, item_code text NOT NULL, model_erp_id text, on_sale boolean NOT NULL, price numeric);
  CREATE TABLE public.pos_product_stories (story_id text PRIMARY KEY, model_erp_id text NOT NULL, model_name text NOT NULL DEFAULT '', category text NOT NULL DEFAULT '', series smallint,
    price numeric, content jsonb NOT NULL DEFAULT '{}', media_base text, story_updated_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE IF NOT EXISTS public.user_permission_cells (user_id uuid NOT NULL, function_key text NOT NULL, action text NOT NULL, scope text);
  CREATE TABLE IF NOT EXISTS public.erp_sync_events (id bigserial PRIMARY KEY, doc_no text, status text, message text, snapshot_at timestamptz);
  INSERT INTO public.mkt_subsidiaries (code, name, sort_order) VALUES ('2990', '2990', 20) ON CONFLICT DO NOTHING;
  INSERT INTO public.erp_fabrics (fabric_code, description, series) VALUES ('BROWNIE-01', 'HOME-01 Cream', 'HOMELY'), ('BROWNIE-02', 'HOME-02 empty', 'HOMELY'), ('BROWNIE-03', 'HOME-02 Sand', 'HOMELY'),
    ('BROWNIE-06', 'HOME-05 Caramel', 'HOMELY'), ('BROWNIE-07', 'HOME-06 Forest', 'HOMELY'), ('HG1313-04', 'BE-04 Sand', 'BELONG'), ('EZ-002', 'EZ-002 Sand', NULL), ('EZ-003', 'EZ-003 Light Brown', NULL),
    ('KN09', NULL, NULL), ('ZL-01', 'Linen', NULL);
  INSERT INTO public.erp_fabrics (erp_company_id, fabric_code, description, removed_at) VALUES (1, 'BROWNIE-09', 'HZ-09 Plum', NULL), (2, 'BROWNIE-12', 'HOME-11 Ash', now());
`)

// ── What a colour is called ─────────────────────────────────────────────────────────────────────────────────────────
const called = async (fabricCode, colour) => { await asSystem(); return (await one(`SELECT public.mkt_home_card($1::jsonb)`, [J({ layout: '2A + L', parts: ['2A(LHF)', 'L(RHF)'], ...(fabricCode ? { fabricCode } : {}), ...(colour ? { colour } : {}) })])).colour ?? null }
const all = (...of) => Promise.all(of.map(([c, n]) => called(c, n)))
check(await all(['BROWNIE-01', 'Cream'], ['HG1313-04', 'Sand'], ['EZ-002', 'Sand'], ['ez-003', ' light brown ']), ['HOME-01 Cream', 'BE-04 Sand', 'EZ-002 Sand', 'EZ-003 Light Brown'], 'as its card says')
check(await all(['BROWNIE-06', 'Forest'], ['BROWNIE-02', 'Sand'], ['BROWNIE-06', 'Caramel']), ['HOME-06 Forest', 'HOME-02 Sand', 'HOME-05 Caramel'], 'by its name, where the series was numbered anew since')
check(await all(['BROWNIE-01', 'HOME-01 Cream'], ['BROWNIE-06', 'HOME-06 Forest'], ['BROWNIE-06', null], [null, 'Cream'], ['BROWNIE-06', 'Ash'], ['BROWNIE-06', 'Plum'], ['KN09', 'Moss'], ['ZL-01', 'Linen']),
  ['HOME-01 Cream', 'HOME-06 Forest', null, 'Cream', 'Ash', 'Plum', 'Moss', 'Linen'], 'with a number in it, without a name or a code, gone from the series, another company’s, or a card that has no number: left as it is')
check([await one(`SELECT public.mkt_home_card($1::jsonb)`, [J({ colour: 'Cream', fabricCode: 'BROWNIE-01', layout: '2S' })]), await one(`SELECT public.mkt_home_card('{}')`), await one(`SELECT public.mkt_home_card(NULL)`)],
  [{ colour: 'HOME-01 Cream', fabricCode: 'BROWNIE-01', layout: '2S' }, {}, null], 'nothing else of it is another')

// ── What the POS is told ────────────────────────────────────────────────────────────────────────────────────────────
await q(`INSERT INTO public.pos_feed_state (feed, key_sha256, prices) VALUES ('product-stories', repeat('0', 64), '{"series": {"1": 2990, "2": 3990, "3": 4990}, "products": {}}') ON CONFLICT (feed) DO UPDATE SET prices = EXCLUDED.prices`)
const KEY = id(9101), F = n => id(7000 + n)
await q(`INSERT INTO public.erp_product_models (erp_id, model_code, name, category) VALUES ($1, 'KABBIN', 'KABBIN', 'SOFA')`, [KEY])
await q(`INSERT INTO public.erp_retail_prices (item_code, model_erp_id, on_sale, price) VALUES ('KABBIN-1', $1, true, 2990)`, [KEY])
const home = async (n, facts) => {
  for (const f of ['home.jpg', 'small.jpg']) await q(`INSERT INTO public.file_objects (bucket_id, name, owner_id, metadata) VALUES ('marketing', $1, $2, '{"size": 1234, "mimetype": "image/jpeg"}')`, [`product/${F(n)}/${f}`, U.mei])
  return { id: F(n), path: `product/${F(n)}/home.jpg`, preview: `product/${F(n)}/small.jpg`, area: '', lay: '', say: '', ok: true, ...(facts ? { facts } : {}) }
}
const homes = [await home(1, { layout: '2A + L', fabricCode: 'BROWNIE-06', colour: 'Forest' }), await home(2, { layout: '2S', fabricCode: 'EZ-002', colour: 'Sand' }), await home(3)]
const doc = async () => { await as(U.siti, VIEW); return one(`SELECT public.mkt_product('2990', $1)`, [KEY]) }
const { rev } = await doc()
await as(U.mei, STAFF)
await one(`SELECT public.mkt_product_save('2990', $1, $2, $3::jsonb)`, [KEY, rev, J({ homes })])
const ask = async () => { await as(null, [], 'service_role'); return one(`SELECT public.pos_products_asked(NULL, '{}', true)`) }
await ask()
await asSystem()
for (const h of homes) for (const [photo, source] of [[h.id, h.path], [`${h.id}/small`, h.preview]])
  await q(`INSERT INTO public.mkt_product_copies (name, model_key, photo, source, home, ready_at) VALUES (gen_random_uuid() || '.jpg', $1, $2, $3, true, now())`, [KEY, photo, source])
await q(`UPDATE public.mkt_product_stories SET typed_at = NULL, updated_at = now() - interval '1 hour'`)
const told = (await ask()).products.find(p => p.modelId === KEY).story.homes
check(told.map(h => h.facts ?? null), [{ layout: '2A + L', fabricCode: 'BROWNIE-06', colour: 'HOME-06 Forest' }, { layout: '2S', fabricCode: 'EZ-002', colour: 'EZ-002 Sand' }, null], 'told by its card’s name, with the code of its order')
check((await doc()).homes.map(h => h.facts?.colour ?? null), ['Forest', 'Sand', null], 'at Marketing it stands as the order has it')
for (const who of ['anon', 'authenticated']) { await as(who === 'anon' ? null : U.mei, who === 'anon' ? [] : STAFF, who); await refuses(`SELECT public.mkt_home_card('{}')`, [], /permission denied/, `nobody’s to call: ${who}`) }
m.done('marketing home colour')
