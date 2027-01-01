// Local PostgreSQL check of 20270102150000 (2027-01-02 — Lead View's AI Agent answering with its look-ups, in the Test chat). The migration is
// run verbatim, twice, over stand-ins for what it calls (each tested where it lives: lead_ai_more, lead_ai_catalogue, tab_write_guard). Under test:
// who may read and who may write; that everything comes in one read, the products only to whoever may see them; what was spent today and this
// month by Malaysia's clock, and where it stops, by the saved limits alone; versions numbered once each and never twice; a gap counted each time
// it is asked, ticked, and open again when asked again; that a brand sees its own alone and nobody reaches the tables. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const MIG = new URL('../../supabase/migrations/20270102150000_lead_ai_turns.sql', import.meta.url)
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const B = { home: id(1), carres: id(2), gone: id(3) }, ME = id(11), J = JSON.stringify
const db = new PGlite()
const q = async (text, params = []) => (await db.query(text, params)).rows
const one = async (text, params = []) => Object.values((await q(text, params))[0])[0]
let checks = 0
const check = (is, should, what) => { assert.deepEqual(is, should, what); checks++ }
const refuses = async (text, params, pattern, what) => { await assert.rejects(q(text, params), e => { assert.match(String(e.message), pattern, what); return true }, what); checks++ }

await db.exec(`
  CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role;
  CREATE SCHEMA auth;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
  GRANT USAGE ON SCHEMA public, auth TO authenticated, anon, service_role; GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon, service_role;
  CREATE TABLE public.lead_brands (id uuid PRIMARY KEY, name text NOT NULL, deleted_at timestamptz);
  CREATE TABLE public.lead_personas (brand_id uuid PRIMARY KEY, settings jsonb NOT NULL DEFAULT '{}');
  INSERT INTO public.lead_brands VALUES ('${B.home}', '2990s', NULL), ('${B.carres}', 'Carres', NULL), ('${B.gone}', 'Old', now());
  CREATE TABLE public.audited (t text PRIMARY KEY, mode text, reason text);
  CREATE FUNCTION public.audit_register(p_table text, p_label text, p_area text, p_read text[], p_mode text DEFAULT 'all', p_reason text DEFAULT NULL) RETURNS void LANGUAGE sql AS $$ INSERT INTO public.audited VALUES (p_table, p_mode, p_reason) ON CONFLICT (t) DO NOTHING $$;
  CREATE FUNCTION public.has_any_action(p text[]) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT p && string_to_array(coalesce(current_setting('test.cells', true), ''), ',') $$;
  CREATE FUNCTION public.lead_need(p_wants text[], p_words text) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $f$
  BEGIN
    IF NOT public.has_any_action(p_wants) AND coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') <> 'service_role' THEN RAISE EXCEPTION '%', p_words USING ERRCODE = '42501'; END IF;
  END $f$;
  CREATE FUNCTION public.tab_write_guard(p_pages text[], p_wants text[]) RETURNS void LANGUAGE plpgsql AS $f$
  BEGIN IF current_setting('test.closed', true) = ANY (p_pages) THEN RAISE EXCEPTION 'Not open to you on this page' USING ERRCODE = '42501'; END IF; END $f$;
  CREATE FUNCTION public.lead_actor_name() RETURNS text LANGUAGE sql STABLE AS $$ SELECT CASE WHEN auth.uid() IS NULL THEN 'System' ELSE 'Siti' END $$;
  CREATE FUNCTION public.lead_persona_json(p uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('brandId', p) $$;
  CREATE FUNCTION public.lead_ai_more(p uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $f$
  BEGIN PERFORM public.lead_need(ARRAY['leads.view'], 'Lead View needs Lead View · View.'); RETURN jsonb_build_object('settings', coalesce((SELECT s.settings FROM public.lead_personas s WHERE s.brand_id = p), '{}'::jsonb)); END $f$;
  CREATE FUNCTION public.lead_ai_catalogue(p uuid, p_known text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $f$
  BEGIN PERFORM public.lead_need(ARRAY['leads.create', 'leads.manage'], 'What the AI looks up needs more.'); RETURN CASE WHEN p_known = 'v1' THEN '{"v": "v1", "same": true}'::jsonb ELSE '{"v": "v1", "whole": 1}'::jsonb END; END $f$;
`)
const mig = await readFile(MIG, 'utf8')
await db.exec(mig)
await db.exec(mig)
check((await q(`SELECT t, mode, length(reason) > 40 AS why FROM public.audited ORDER BY t`)).map(r => Object.values(r)), [['lead_ai_gaps', 'none', true], ['lead_ai_turns', 'none', true], ['lead_ai_versions', 'none', true]], 'each table has its line in the register, and why it is not copied')

const VIEW = 'leads.view', ALL = 'leads.view,leads.create,leads.manage'
const as = async (cells, { role = 'authenticated', uid = ME, claims = '', closed = '' } = {}) => {
  await db.exec('RESET ROLE')
  for (const [k, v] of Object.entries({ 'test.cells': cells, 'test.uid': uid ?? '', 'request.jwt.claims': claims, 'test.closed': closed })) await q(`SELECT set_config($1, $2, false)`, [k, v])
  if (role) await db.exec(`SET ROLE ${role}`)
}
const open = (brand = B.home, ...more) => one(`SELECT public.lead_ai_open($1${more.map((_, i) => `, $${i + 2}`).join('')})`, [brand, ...more])
const keep = (data, brand = B.home) => one(`SELECT public.lead_ai_keep($1, $2::jsonb)`, [brand, J(data)])
const owner = () => as('', { role: null, uid: null })

// ── Who ──
for (const role of ['authenticated', 'anon']) {
  await as(ALL, { role })
  for (const t of ['lead_ai_turns', 'lead_ai_versions', 'lead_ai_gaps']) await refuses(`SELECT * FROM public.${t}`, [], /permission denied/, `${role} reaches ${t} through the functions alone`)
}
for (const fn of [`public.lead_ai_open('${B.home}')`, `public.lead_ai_keep('${B.home}', '{}')`]) await refuses(`SELECT ${fn}`, [], /permission denied/, 'the publishable key calls neither')
await as('treasury.view')
await refuses(`SELECT public.lead_ai_open($1)`, [B.home], /Lead View · View/, 'no Lead View, nothing read')
await as(VIEW)
check([(await open()).catalogue, (await open()).persona, (await open()).spend.day], [null, { brandId: B.home }, 0], 'View reads the rules and the spending, and not the products')
await refuses(`SELECT public.lead_ai_keep($1, '{}')`, [B.home], /Lead View · Manage/, 'View writes nothing')
await as('leads.view,leads.create')
check((await open()).catalogue, { v: 'v1', whole: 1 }, 'Create reads the products too')
await refuses(`SELECT public.lead_ai_keep($1, '{}')`, [B.home], /Lead View · Manage/, 'Create writes nothing')
await as(ALL, { closed: '/leads/ai' })
await refuses(`SELECT public.lead_ai_keep($1, '{}')`, [B.home], /Not open to you on this page/, 'Manage with the page’s box unticked writes nothing')
await as(ALL)
for (const b of [B.gone, id(99)]) { await refuses(`SELECT public.lead_ai_open($1)`, [b], /brand is gone/, 'a brand that is not there'); await refuses(`SELECT public.lead_ai_keep($1, '{}')`, [b], /brand is gone/, 'nor written to') }
for (const bad of ['[]', '{"gaps": {}}', '{"turn": []}', '{"versions": "x"}', '"x"']) await refuses(`SELECT public.lead_ai_keep($1, $2::jsonb)`, [B.home, bad], /right shape/, `refused whole: ${bad}`)
await as('', { role: 'service_role', uid: null, claims: '{"role": "service_role"}' })
check([(await open()).catalogue.v, (await keep({ turn: { cost: 0 } })).turn > 0], ['v1', true], 'the app’s own server does both')

// ── One read ──
await as(ALL)
check(Object.keys(await open()).sort(), ['catalogue', 'known', 'lists', 'more', 'persona', 'spend', 'today', 'version'], 'all of it in one')
check([(await open(B.home, 'v1')).catalogue, (await open()).lists, (await open(B.home, null, true)).lists.gaps], [{ v: 'v1', same: true }, null, []], 'products only where they changed, the lists only when asked')

// ── A turn, and the versions it followed ──
const V = (rules, tools = 'b') => [{ part: 'rules', hash: rules.repeat(16), body: { tone: rules } }, { part: 'tools', hash: tools.repeat(16), body: { on: 6 } }]
const told = { reply: 'Hi', stopped: [{ reply: 'x' }] }
const first = await keep({ turn: { handed: 'check', cost: 0.0412, ms: 8123.4, reads: 2, told }, versions: V('a') })
check([first.versions, typeof first.turn], [{ rules: 1, tools: 1 }, 'number'], 'the first of each part is 1')
check((await keep({ turn: { cost: 0.01 }, versions: V('a') })).versions, { rules: 1, tools: 1 }, 'the same rules are the same version')
check((await keep({ turn: {}, versions: V('c') })).versions, { rules: 2, tools: 1 }, 'changed rules are the next; what did not change keeps its number')
check((await keep({ turn: {}, versions: [{ part: 'rules', hash: 'a'.repeat(16) }] })).versions, { rules: 1 }, 'gone back to, it is the old one again')
check((await keep({ versions: [{ part: 'rules', hash: 'd'.repeat(16) }] })).versions, { rules: null }, 'one nobody described is not made up')
check((await keep({ versions: V('a') }, B.carres)).versions, { rules: 1, tools: 1 }, 'each brand counts its own')
await refuses(`SELECT public.lead_ai_keep($1, $2::jsonb)`, [B.home, J({ versions: [{ part: 'mood', hash: 'a'.repeat(16), body: {} }] })], /check constraint/, 'a part there is none of')
const known = (await open()).known
check(known, { ['a'.repeat(16)]: 1, ['b'.repeat(16)]: 1, ['c'.repeat(16)]: 2 }, 'which are known, so their words are not sent again')
await owner()
check((await q(`SELECT by_name, by_id::text, kind, handed, cost::text, ms, reads, told FROM public.lead_ai_turns WHERE id = $1`, [first.turn]))[0], { by_name: 'Siti', by_id: ME, kind: 'test', handed: 'check', cost: '0.041200', ms: 8123, reads: 2, told }, 'who, how it ended, what it cost')
await as(ALL)
const lists = (await open(B.home, null, true)).lists
check(lists.versions.map(v => [v.part, v.no, v.turns, v.handed, v.stopped, v.by]), [['rules', 2, 1, 0, 0, 'Siti'], ['rules', 1, 3, 1, 1, 'Siti'], ['tools', 1, 3, 1, 1, 'Siti']], 'each with how often it answered, handed over and was stopped')
check(lists.ends, { '': 4, check: 1 }, 'how the last thirty days ended')
const two = lists.versions.find(v => v.part === 'rules' && v.no === 2).id
check([(await open(B.home, null, false, two)).version, (await open(B.carres, null, false, two)).version], [{ id: two, part: 'rules', no: 2, body: { tone: 'c' } }, null], 'one version whole, to its own brand alone')

// ── Spending, by Malaysia's clock ──
await owner()
await db.exec(`DELETE FROM public.lead_ai_turns`)
const spent = (kind, cost, when, brand = B.home) => q(`INSERT INTO public.lead_ai_turns (brand_id, kind, cost, at) VALUES ($1, $2, $3, ${when})`, [brand, kind, cost])
const TODAY = `(((now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')`, MONTH = `(date_trunc('month', now() AT TIME ZONE 'Asia/Kuala_Lumpur') AT TIME ZONE 'Asia/Kuala_Lumpur')`
await spent('test', 1.5, TODAY)
await spent('reply', 2, 'now()')
await spent('learn', 7, 'now()')
await spent('exam', 50, 'now()')
await spent('test', 99, `${MONTH} - interval '1 second'`)
await spent('test', 11, 'now()', B.carres)
await as(ALL)
const max = { day: 20, month: 600, learn: 150 }
check((await open()).spend, { day: 3.5, month: 3.5, learn: 7, max, stop: null }, 'today from midnight, the month from its first; learning, exams, last month and another brand apart')
await owner()
await spent('test', 1, `${TODAY} - interval '1 second'`)
const late = Number(await one(`SELECT extract(day FROM now() AT TIME ZONE 'Asia/Kuala_Lumpur')`)) > 1
await as(ALL)
check([(await open()).spend.day, (await open()).spend.month], [3.5, late ? 4.5 : 3.5], 'a second before midnight is yesterday')
const limit = async spend => { await owner(); await q(`INSERT INTO public.lead_personas VALUES ($1, $2) ON CONFLICT (brand_id) DO UPDATE SET settings = EXCLUDED.settings`, [B.home, J({ spend })]); await as(ALL); return (await open()).spend }
check([(await limit({ day: 3 })).stop, (await limit({ day: 50, month: 3 })).stop, (await limit({ day: 50, month: 60 })).stop, (await limit({ day: 0 })).stop], ['day', 'month', null, 'day'], 'stopped at the day’s limit, then the month’s; nothing allowed is stopped at once')
check((await limit({ day: 'lots', month: -1, learn: 99999 })).max, max, 'a limit that is none is the usual one')

// ── What is missing ──
const gap = (what, about) => ({ what, about })
await keep({ gaps: [gap('price', 'BOONG'), gap('price', 'BOONG'), gap('width and length', 'MERANTI'), gap(' ', 'x')] })
await keep({ gaps: [gap('price', 'BOONG')] })
await keep({ gaps: [gap('price', 'BOONG')] }, B.carres)
const gaps = async (brand = B.home) => (await open(brand, null, true)).lists.gaps
check((await gaps()).map(g => [g.what, g.about, g.times]), [['price', 'BOONG', 2], ['width and length', 'MERANTI', 1]], 'once a message, the most asked first')
const [top] = await gaps()
await keep({ ticked: [{ id: top.id, on: true }] }, B.carres)
check((await gaps()).length, 2, 'another brand’s line is not theirs to tick')
await keep({ ticked: [{ id: top.id, on: true }] })
check((await gaps()).map(g => g.about), ['MERANTI'], 'ticked, it is off the list')
await keep({ ticked: [{ id: top.id, on: false }] })
check((await gaps()).length, 2, 'and back when unticked')
await keep({ ticked: [{ id: top.id, on: true }] })
await keep({ gaps: [gap('price', 'BOONG')] })
check((await gaps())[0], { ...top, times: 3, lastAt: (await gaps())[0].lastAt }, 'asked again after that, it is open again, still counted')
await owner()
check(await one(`SELECT string_agg(DISTINCT grantee, ',' ORDER BY grantee) FROM information_schema.routine_privileges WHERE routine_name IN ('lead_ai_open', 'lead_ai_keep') AND grantee <> 'postgres'`), 'authenticated,service_role', 'who may call the two')
console.log(`lead-ai-turns: ${checks} checks passed`)
