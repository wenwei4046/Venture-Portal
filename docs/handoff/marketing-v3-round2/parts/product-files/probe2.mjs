// Local PostgreSQL regression for 20261227223000 (2026-12-27 — Marketing View v2, Product, the second round): published, the managers
// are told; what is said of 2990's products is written here and its POS reads it. First our half: what an answer holds and what
// it never holds — a price above all —, the public copies of its photos, the switch that turns when the POS says it has one, what of
// the POS's push is read after that. Then both halves together: the POS's own SQL (docs/pos-sync/2990s-side) runs in a database of
// its own, as the POS's is today, and reads from ours as ours is today: the switch changes nothing on a tablet; then whole rounds,
// there and back. Marketing's migrations run in production's order (marketing-db.mjs), then this one, twice. No live I/O.
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { id, MANAGER, marketingDb, S, sql, STAFF, U, VIEW } from 'file:///C:/Users/wenwe/Venture%20Portal/.claude/worktrees/mv3-product/tests/member-sql/marketing-db.mjs'

const MIG = '20261227223000_marketing_products_to_the_pos.sql'
const STORIES = '20261227110000_marketing_product_stories.sql'
const m = await marketingDb({ skip: [STORIES, MIG] })
const { db, q, one, peek, peek1, as, asSystem, check, refuses } = m
const md5 = v => createHash('md5').update(v).digest('hex')

// ── The portal round it ─────────────────────────────────────────────────────────────────────────────────────────────
// The feed's own migration as production has it; the ERP's catalogue and its log stand in, with the columns production has.
await db.exec(await sql('20261224120000_retail_2990_and_stories.sql'))
await db.exec(`
  CREATE TABLE public.erp_product_models (erp_id uuid PRIMARY KEY, erp_company_id bigint NOT NULL DEFAULT 2, model_code text NOT NULL, name text, category text,
    active boolean NOT NULL DEFAULT true, allowed_options jsonb NOT NULL DEFAULT '{}', removed_at timestamptz);
  CREATE TABLE public.erp_products (item_code text NOT NULL, erp_company_id bigint NOT NULL DEFAULT 2, model_erp_id uuid, removed_at timestamptz);
  CREATE TABLE public.erp_fabrics (erp_company_id bigint NOT NULL DEFAULT 2, erp_id text, fabric_code text NOT NULL, active boolean NOT NULL DEFAULT true, removed_at timestamptz);
  CREATE TABLE public.user_permission_cells (user_id uuid NOT NULL, function_key text NOT NULL, action text NOT NULL, scope text, PRIMARY KEY (user_id, function_key, action));
  CREATE TABLE public.erp_sync_events (id bigserial PRIMARY KEY, doc_no text, period_month date, status text NOT NULL CHECK (status IN ('applied', 'duplicate', 'stale', 'held', 'skipped', 'rejected', 'error')),
    message text, warnings text[], snapshot_at timestamptz, payload jsonb, received_at timestamptz NOT NULL DEFAULT now());
  ALTER TABLE public.app_notifications ADD CONSTRAINT app_notifications_ref_kind_check CHECK (ref_kind = ANY (ARRAY['mkt_project'::text, 'mkt_quote'::text, 'memo'::text]));
  INSERT INTO public.mkt_subsidiaries (code, name, sort_order) VALUES ('2990', '2990', 20) ON CONFLICT DO NOTHING;
`)
await m.run(STORIES)
const HASH = createHash('sha256').update('a key only the POS has, as long as its own is').digest('hex')
await q(`INSERT INTO public.pos_feed_state (feed, key_sha256) VALUES ('product-stories', $1)`, [HASH])

const K = { sofa: id(9001), aria: id(9002), akka: id(9003), off: id(9004), makoto: id(9008), pillow: id(9009), table: id(9010), gone: id(9006) }
const OPTIONS = JSON.stringify({ sizes: ['24', '28'], compartments: ['1A', '2A'], leg_heights: ['4"'], fabrics: ['CG-01'] })
await q(`INSERT INTO public.erp_product_models (erp_id, model_code, name, category, active, allowed_options, removed_at) VALUES
  ('${K.sofa}', '2392', '2392', 'SOFA', true, $1, NULL), ('${K.aria}', 'aria', 'ARIA', 'BEDFRAME', true, '{}', NULL), ('${K.akka}', 'AKKA-FIRM', 'AKKA-FIRM', 'MATTRESS', true, '{}', NULL),
  ('${K.off}', 'VICTORIA', 'Victoria', 'BEDFRAME', false, '{}', NULL), ('${K.makoto}', 'Makoto', 'Makoto', 'SOFA', true, $1, NULL), ('${K.pillow}', 'PILLOW', 'Pillow', 'FABRIC_ACCESSORY', true, '{}', NULL),
  ('${K.table}', 'OAK', 'Oak', 'DINING', true, '{}', NULL), ('${K.gone}', 'OLDIE', 'Oldie', 'SOFA', true, '{}', now())`, [OPTIONS])
await q(`INSERT INTO public.erp_retail_prices (company_id, item_code, model_erp_id, on_sale, price)
  SELECT 2, m.model_code || '-1', m.erp_id::text, true, 990 FROM public.erp_product_models m WHERE m.active`)

// The managers hold it by their title's template, or by a cell of their own.
await q(`INSERT INTO public.permission_templates (id, name) VALUES ('${id(401)}', 'Marketing · Manager'), ('${id(402)}', 'Marketing · Staff')`)
await q(`INSERT INTO public.permission_template_grants (template_id, function_key, action) VALUES ('${id(401)}', 'marketing', 'manage'), ('${id(401)}', 'marketing', 'edit'), ('${id(402)}', 'marketing', 'edit')`)
await q(`UPDATE public.titles SET template_id = CASE WHEN id IN ('${id(301)}', '${id(304)}') THEN '${id(401)}'::uuid ELSE '${id(402)}'::uuid END`)

/** A photo's name at the POS, and a story as its feed brings one. */
const PIC = (n, ext = 'jpg') => `product-stories/${id(n)}.${ext}`
const img = (n, ext) => ({ key: PIC(n, ext), kind: ext === 'mp4' ? 'video' : 'image' })
const TOLD = {
  hero: null, homes: [{ area: 'Johor Bahru', lay: 'Condo', say: 'We love it', photo: img(8003) }],
  items: [{ name: 'Featured', h: 'Lean back', t: 'It reclines', f: 'All the way', b1: 'Upright', b2: 'Reclined', m: img(8002, 'mp4'), p1: img(8001) }, { name: 'Background', h: '', t: 'From Selat, the narrow water', f: '', b1: '', b2: '', m: null, p1: null }],
}
let clock = Date.parse('2026-12-24T06:34:00Z')
/** What the POS pushes: every live story of its, whole, through the receiver's one function; from its new version on also what else it
 * says (`more`: prices, series, seriesOf). */
const push = async (stories, more = {}, fn = 'pos_feed_heard') => {
  clock += 60_000
  await as(null, [], 'service_role')
  return one(`SELECT public.${fn}($1::jsonb)`, [JSON.stringify({ snapshotAt: new Date(clock).toISOString(), mediaBase: 'https://pos.example/media',
    ...(stories ? { stories: stories.map(s => ({ modelName: '', category: 'Sofa', series: 2, price: 3990, updatedAt: '2026-12-22T03:00:00Z', ...s })) } : {}), ...more })])
}
const P1 = { id: 'st-1', modelId: K.sofa, modelName: '2392', content: TOLD }
await push([P1], {}, 'ingest_pos_product_stories')
// A price typed on a product and on a series before this: none was on production; the POS's stands from here on.
await as(U.mei, STAFF)
await one(`SELECT public.mkt_product_save('2990', $1, 0, '{"price": "8888"}'::jsonb)`, [K.akka])
await asSystem()
await q(`UPDATE public.mkt_product_series SET price = 3100 WHERE pos_no = 1`)

// ── The migration ───────────────────────────────────────────────────────────────────────────────────────────────────
const WAS = {
  'mkt_product_save(text,text,integer,jsonb)': 'b18da3f6e58029c8df4f6cb32c5f4411', 'mkt_product_rows(uuid,text,text[],boolean)': 'afe421fd2d361c084e2ac1668bfc80de', 'mkt_product(text,text)': 'a7003beb0231f2a6fb7593649c96ebe8',
  'mkt_product_put(text,jsonb)': '6a791aa9ff315379b4e4306b7277ce45', 'mkt_product_series_price(public.mkt_product_series)': 'd03a05276e657cc93b5acce7ae82258a', 'mkt_product_series_save(text,uuid,integer,jsonb)': '88aea43772559ef1a98738600c9677bf',
}
const STAYS = { 'mkt_product_list(text,boolean)': '6d5e87fd70e3e6bb39c9af7ee917bcf3', 'mkt_product_series_row(public.mkt_product_series)': 'fc8304372218ace94230b72f4ae49fe3',
  'ingest_pos_product_stories(jsonb)': '4072991052af1e5155dc3b09a8e25af6', 'pos_feed_key_hash(text)': '6a15f90e4299afbc93ed30cb68da55ea' }
const sum = f => peek1(`SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc WHERE oid = 'public.${f}'::regprocedure`)
for (const [f, was] of Object.entries({ ...WAS, ...STAYS })) check(await sum(f), was, `${f}: as production runs it before this`)
await m.run(MIG)
const once = {}
for (const f of Object.keys(WAS)) once[f] = await sum(f)
await m.run(MIG)
for (const f of Object.keys(WAS)) check(await sum(f), once[f], `${f}: the same however often it runs`)
for (const [f, was] of Object.entries(STAYS)) check(await sum(f), was, `${f}: as it was after it too`)
check([await peek1(`SELECT count(*)::int FROM public.mkt_product_series WHERE price IS NOT NULL`), await peek1(`SELECT price FROM public.mkt_product_stories WHERE model_key = $1`, [K.akka])], [0, null], 'no price of 2990’s is one typed here')
check((await peek1(`SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'app_notifications_ref_kind_check'`)).match(/'([a-z_]+)'/g).sort(), ["'memo'", "'mkt_product'", "'mkt_project'", "'mkt_quote'"], 'a notice may point at a product, and at all it could')
check((await peek(`SELECT t, mode FROM public.audit_registered WHERE t IN ('mkt_product_tablets', 'mkt_product_copies', 'mkt_product_stories') ORDER BY t`)).map(x => `${x.t} ${x.mode}`), ['mkt_product_copies none', 'mkt_product_stories all', 'mkt_product_tablets none'], 'its tables have their line')
check((await peek1(`SELECT ignore FROM public.audit_registered WHERE t = 'mkt_product_stories'`)).filter(x => ['typed_at', 'out_by', 'out_series', 'out_story', 'pos_series'].includes(x)), ['typed_at', 'out_by', 'out_story', 'pos_series'], 'the series published is in the history; that somebody types is not')
for (const t of ['mkt_product_tablets', 'mkt_product_copies', 'pos_feed_state']) {
  await as(U.josiah, MANAGER)
  await refuses(`SELECT * FROM public.${t}`, [], /permission denied/, `${t}: nobody reads the table itself`)
}
for (const f of [`pos_products_read(NULL, '{}')`, `pos_feed_heard('{}'::jsonb)`, `mkt_product_take_over()`, `pos_products_mirror('[]'::jsonb, '[]'::jsonb)`, `mkt_pos_reads()`, `mkt_product_tablet('{}'::jsonb)`, `mkt_product_seen('{}'::jsonb)`,
  `mkt_product_tell('2990', 'x', 'x', 'x')`, `mkt_product_copy_plan('x', NULL)`, `mkt_product_price_words(NULL, NULL)`, `mkt_product_news('x', false, NULL, false, NULL, false)`, `mkt_product_plain('{}'::jsonb)`]) {
  await as(U.josiah, MANAGER)
  await refuses(`SELECT public.${f}`, [], /permission denied/, `${f.split('(')[0]}: no browser may call it, a manager's neither`)
}
await as(null, [], 'anon')
await refuses(`SELECT public.mkt_product_copies(NULL, '{}')`, [], /permission denied/, 'nor a stranger what a writer may')

const read = (key, brand = '2990', user = U.siti, actions = VIEW) => as(user, actions).then(() => one(`SELECT public.mkt_product($1, $2)`, [brand, key]))
const list = (brand = '2990', whole = false) => as(U.siti, VIEW).then(() => one(`SELECT public.mkt_product_list($1, $2)`, [brand, whole]))
const save = (key, rev, patch, { user = U.mei, actions = STAFF, brand = '2990' } = {}) => as(user, actions).then(() => one(`SELECT public.mkt_product_save($1, $2, $3, $4::jsonb)`, [brand, key, rev, JSON.stringify(patch)]))
const saveNo = async (key, rev, patch, pattern, what, { user = U.mei, actions = STAFF, brand = '2990' } = {}) => { await as(user, actions); await refuses(`SELECT public.mkt_product_save($1, $2, $3, $4::jsonb)`, [brand, key, rev, JSON.stringify(patch)], pattern, what) }
/** As the page sends one part of a product: on the version it stands at. */
const now = async (key, patch, how) => save(key, (await read(key, how?.brand)).rev, patch, how)
/** Publish, as it is pressed: in the series the presser reads. */
const publish = async (key, how) => { const d = await read(key, how?.brand); return save(key, d.rev, { pub: true, ...(d.typed ? {} : { out: d.series ?? '' }) }, how) }
/** The words of a series. */
const about = async (no, patch, how = {}) => {
  const x = (await list()).series.find(s => s.no === no)
  await as(how.user ?? U.mei, how.actions ?? STAFF)
  return one(`SELECT public.mkt_product_series_save('2990', $1, $2, $3::jsonb)`, [x.id, x.rev, JSON.stringify(patch)])
}
/** The POS asks. */
const ask = async (have = null, not = []) => { await as(null, [], 'service_role'); return one(`SELECT public.pos_products_read($1, $2::text[])`, [have, not]) }
const of = (a, key) => a.products?.find(p => p.modelId === key)
const storyOf = (a, key) => of(a, key)?.story
const feed = () => peek(`SELECT * FROM public.pos_feed_state`).then(r => r[0])
/** Time goes by: what was typed rests, what was asked is a while ago. */
const later = async (what = '1 minute') => {
  await asSystem()
  await q(`UPDATE public.mkt_product_stories SET typed_at = typed_at - $1::interval, updated_at = updated_at - $1::interval WHERE typed_at IS NULL OR typed_at <> 'infinity'`, [what])
  await q(`UPDATE public.mkt_product_stories SET updated_at = updated_at - $1::interval WHERE typed_at = 'infinity'`, [what])
  await q(`UPDATE public.mkt_product_series SET updated_at = updated_at - $1::interval`, [what])
  await q(`UPDATE public.app_notifications SET created_at = created_at - $1::interval`, [what])
  await q(`UPDATE public.mkt_product_copies SET asked_at = asked_at - $1::interval, ready_at = ready_at - $1::interval, off_at = off_at - $1::interval`, [what])
  await q(`UPDATE public.pos_feed_state SET read_at = read_at - $1::interval, looked_at = looked_at - $1::interval`, [what])
}
/** No figure of the POS's in what it is given: not a key that could hold one, whatever a story's own words say. */
const figures = v => (Array.isArray(v) ? v.flatMap(figures) : v && typeof v === 'object'
  ? Object.entries(v).flatMap(([k, x]) => [...(/price|amount|cost|^rm$|ringgit|combo|size|compartment|module|leg|fabric/i.test(k) ? [k] : []), ...figures(x)]) : [])
const series = (await list()).series
const [SIG, BEY, ATE] = series.map(s => s.id)
check(series.map(s => [s.name, Number(s.price)]), [['2990’s Signature', 2990], ['2990’s Beyond', 3990], ['2990’s Atelier', 4990]], 'a series costs what the POS asks for it')

const show=(l,v)=>console.log('>>',l,JSON.stringify(v))
const tryit=async(l,f)=>{try{show(l,await f())}catch(e){show(l,'ERR '+e.message)}}
const PR={ prices:{ series:{1:2990,2:3990,3:4990}, products:{} } }
const turn=async()=>{ const a=await ask(); const b=await ask(a.version); return [a,b,(await feed()).reads_since!==null] }
const mode=process.argv[2]
if(mode==='home'){
  // written here from the POS's story, published by itself; then the POS's owner takes the yes back there
  let d=await read(K.sofa)
  d=await save(K.sofa,d.rev,{items:d.items.map((x,i)=>i?x:{...x,t:'It reclines, ours'}),pos:d.pos.seen})
  show('homes stored', d.homes.map(h=>[h.id,h.ok,h.lost])); show('live',d.live)
  await push([{...P1,content:{...TOLD,homes:[]}}],PR); await later()
  show('page before switch',(await read(K.sofa)).homes.map(h=>[h.ok,h.lost]))
  const [a,b,on]=await turn()
  show('told before',storyOf(a,K.sofa)?.homes); show('turned',on); show('told by the turning answer',storyOf(b,K.sofa)?.homes)
}
if(mode==='spec'){
  // 2392 taken back to draft here with a spec being drafted
  let d=await read(K.sofa)
  d=await save(K.sofa,d.rev,{rows:[{id:'r1',name:'Foam',v:'DRAFT not decided'}],pos:d.pos.seen}); show('live',d.live)
  d=await save(K.sofa,d.rev,{pub:false}); show('live after back to draft',d.live)
  await push([P1],PR); await later()
  const [a,b,on]=await turn()
  show('told before',of(a,K.sofa)); show('turned',on); show('spec told by the turning answer',of(b,K.sofa)?.spec); show('live now',(await read(K.sofa)).live)
}
if(mode==='series'){
  await as(U.mei,STAFF)
  const nid=id(7777)
  await one(`SELECT public.mkt_product_series_save('2990',$1,0,'{"name":"Winter"}'::jsonb)`,[nid])
  let d=await now(K.aria,{items:[{id:'n1',name:'About',t:'Oak'}],series:nid})
  await as(U.mei,STAFF); await one(`SELECT public.mkt_product_series_drop($1)`,[nid])
  d=await read(K.aria); show('page series',d.series)
  await tryit('publish',()=>publish(K.aria).then(x=>x.live))
  await tryit('series none, then publish',async()=>{await now(K.aria,{series:null});return (await publish(K.aria)).live})
  await tryit('spec product no series: shown after publish',async()=>{await now(K.table,{items:[{id:'n1',name:'About',t:'Oak'}]});return (await publish(K.table)).shown})
}
if(mode==='gone'){
  await push([P1],PR)
  await now(K.aria,{items:[{id:'n1',name:'About',t:'Oak'}]}); await publish(K.aria); await later()
  let v; let [a,b]=await turn(); v=b.version
  const st=async()=>peek(`SELECT sent,has,other FROM public.mkt_product_tablets WHERE model_key=$1`,[K.aria])
  let c=await ask(v); v=c.version; show('on',await st())
  await now(K.aria,{items:[{id:'n1',name:'About',t:'Oak two'}]}); await later()
  c=await ask(v); v=c.version; show('given new', of(c,K.aria)?.story.items[0].t)
  c=await ask(v,[K.aria]); show('POS could not put it in',await st())
  await now(K.aria,{items:[{id:'n1',name:'About',t:'Oak three'}]})
  c=await ask(v,[K.aria]); v=c.version; show('typing', [of(c,K.aria)??null, await st()])
  await now(K.aria,{pub:false}); await later()
  c=await ask(v); show('draft: gone names it?',[c.same,c.gone, await st()]); show('page',(await read(K.aria)).tablet)
}
if(mode==='kept'){
  await push([P1],PR); let [a,b]=await turn(); let v=b.version
  let d=await read(K.sofa)
  
  show("homes",d.homes.map(h=>h.ok)); const A=d.telling
  // set aside another by hand: B, with no homes
  await asSystem(); await q("UPDATE public.mkt_product_stories SET kept = jsonb_build_array(jsonb_build_object('id','00000000-0000-4000-8000-000000004242','at',now(),'by','Mei','story',story,'photos',photos,'hero',hero,'homes',homes,'homesOn',true)) WHERE model_key='"+K.sofa+"'")
  d=await now(K.sofa,{homes:d.homes.map(h=>({id:h.id,area:h.area,lay:h.lay,say:h.say,ok:false}))}); show("yes taken back",d.homes.map(h=>h.ok))
  let c=await ask(v); show("told",storyOf(c,K.sofa).homes.length); c=await ask(c.version)
  d=await now(K.sofa,{telling:id(4242)}); await later(); c=await ask((await feed()).given); show("earlier story back, live",d.live); show("told homes",storyOf(c,K.sofa)?.homes)
}
process.exit(0)
