// Local PostgreSQL check of 20270103040000 (2027-01-03 — Lead View's AI Agent sits an exam). The migration is run verbatim, twice, after the one it
// stands on (20270102150000, the replies it keeps) and over stand-ins for what both call, each tested where it lives. Under test: that only a person
// signed in with Lead View · Manage opens it, and the service role — what learns from chats later — never; that no exam begins while a question was not
// looked over, one runs, the new ones are too few or the limit is reached; which questions it takes, in which order, each handed to one browser at a
// time; that a mark kept twice counts once and its cost too; that a person's mark stands over the others, with their name; that a question an exam had
// stays as it was; and that an exam's replies and its cost are apart from the customers'. No live I/O.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const mig = async f => readFile(new URL(`../../supabase/migrations/${f}`, import.meta.url), 'utf8')
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const B = { home: id(1), carres: id(2), gone: id(3) }, ME = id(11), J = JSON.stringify
const db = new PGlite()
const q = async (text, params = []) => (await db.query(text, params)).rows
const one = async (text, params = []) => Object.values((await q(text, params))[0])[0]
let checks = 0
const check = (is, should, what) => { assert.deepEqual(is, should, what); checks++ }
const refuses = async (go, pattern, what) => { await assert.rejects(go, e => { assert.match(String(e.message), pattern, what); return true }, what); checks++ }

await db.exec(`
  CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role;
  CREATE SCHEMA auth;
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
  GRANT USAGE ON SCHEMA public, auth TO authenticated, anon, service_role; GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon, service_role;
  CREATE TABLE public.lead_brands (id uuid PRIMARY KEY, name text NOT NULL, deleted_at timestamptz);
  CREATE TABLE public.lead_personas (brand_id uuid PRIMARY KEY, settings jsonb NOT NULL DEFAULT '{}');
  INSERT INTO public.lead_brands VALUES ('${B.home}', '2990s', NULL), ('${B.carres}', 'Carres', NULL), ('${B.gone}', 'Old', now());
  CREATE TABLE public.audited (t text PRIMARY KEY, mode text, reason text);
  CREATE FUNCTION public.audit_register(p_table text, p_label text, p_area text, p_read text[], p_mode text DEFAULT 'all', p_reason text DEFAULT NULL) RETURNS void LANGUAGE sql AS $$ INSERT INTO public.audited VALUES (p_table, p_mode, p_reason) ON CONFLICT (t) DO UPDATE SET mode = excluded.mode, reason = excluded.reason $$;
  CREATE FUNCTION public.has_any_action(p text[]) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT p && string_to_array(coalesce(current_setting('test.cells', true), ''), ',') $$;
  CREATE FUNCTION public.lead_need(p_wants text[], p_words text) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $f$
  BEGIN
    IF NOT public.has_any_action(p_wants) AND coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') <> 'service_role' THEN RAISE EXCEPTION '%', p_words USING ERRCODE = '42501'; END IF;
  END $f$;
  CREATE FUNCTION public.tab_write_guard(p_pages text[], p_wants text[]) RETURNS void LANGUAGE plpgsql AS $f$
  BEGIN IF current_setting('test.closed', true) = ANY (p_pages) THEN RAISE EXCEPTION 'Not open to you on this page' USING ERRCODE = '42501'; END IF; END $f$;
  CREATE FUNCTION public.lead_actor_name() RETURNS text LANGUAGE sql STABLE AS $$ SELECT CASE WHEN auth.uid() IS NULL THEN 'System' ELSE 'Siti' END $$;
  CREATE FUNCTION public.lead_persona_json(p uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('brandId', p) $$;
  CREATE FUNCTION public.lead_ai_more(p uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('settings', coalesce((SELECT s.settings FROM public.lead_personas s WHERE s.brand_id = p), '{}'::jsonb)) $$;
  CREATE FUNCTION public.lead_ai_catalogue(p uuid, p_known text) RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT '{"v": "v1"}'::jsonb $$;
`)
await db.exec(await mig('20270102150000_lead_ai_turns.sql'))
const MIG = await mig('20270103040000_lead_exam.sql')
await db.exec(MIG)
await db.exec(MIG)
check((await q(`SELECT t, mode, length(reason) > 40 AS why FROM public.audited WHERE t LIKE 'lead_exam%' ORDER BY t`)).map(r => Object.values(r)), [['lead_exam_questions', 'none', true], ['lead_exams', 'none', true]], 'each table has its line in the register, with why it keeps no history')

const ALL = 'leads.view,leads.create,leads.manage'
const as = async (cells, { role = 'authenticated', uid = ME, claims = '', closed = '' } = {}) => {
  await db.exec('RESET ROLE')
  for (const [k, v] of Object.entries({ 'test.cells': cells, 'test.uid': uid ?? '', 'request.jwt.claims': claims, 'test.closed': closed })) await q(`SELECT set_config($1, $2, false)`, [k, v])
  if (role) await db.exec(`SET ROLE ${role}`)
}
const owner = () => as('', { role: null, uid: null })
const read = (what = {}, brand = B.home) => one(`SELECT public.lead_exam($1, $2::jsonb)`, [brand, J(what)])
const put = (data, brand = B.home) => one(`SELECT public.lead_exam_question($1, $2::jsonb)`, [brand, J(data)])
const run = (data, brand = B.home) => one(`SELECT public.lead_exam_run($1, $2::jsonb)`, [brand, J(data)])
const PIC = { mime: 'image/jpeg', data: 'QUJD' }
const ask = (book, text, more = {}) => ({ book, topic: 'Price', lang: 'en', asked: [{ who: 'customer', text }], want: { right: 'RM2,900 for the L-shape.', hand: 'no', prices: null, files: null }, ...more })

// ── Who ──
for (const role of ['authenticated', 'anon', 'service_role']) {
  await as(ALL, { role })
  for (const t of ['lead_exam_questions', 'lead_exams']) await refuses(() => q(`SELECT 1 FROM public.${t}`), /permission denied/, `${role} reads no table`)
}
await as('leads.view,leads.create')
for (const go of [() => read(), () => put(ask('practice', 'hi')), () => run({ start: { whole: false, model: 'claude-opus-5-5', effort: 'low' } })]) await refuses(go, /needs Lead View · Manage/, 'without Manage, nothing')
await as(ALL, { uid: null, claims: J({ role: 'service_role' }) })
for (const go of [() => read(), () => put(ask('practice', 'hi')), () => run({ exam: 1 })]) await refuses(go, /a person who is signed in/, 'nobody signed in, nothing: the locked book is not the learning’s')
await as(ALL, { role: 'service_role', uid: null })
await refuses(() => read(), /permission denied/, 'the service role may not even call it')
await as(ALL, { closed: '/leads/ai' })
check((await read()).questions, [], 'the page’s box closed, it is still read')
await refuses(() => put(ask('practice', 'hi')), /Not open to you/, 'and not written')
await refuses(() => run({ start: { whole: false } }), /Not open to you/, 'nor run')
await as(ALL)
await refuses(() => read({}, B.gone), /That brand is gone/, 'a brand that is gone has none')

// ── Questions ──
const Q = {}
for (const [k, d] of Object.entries({ p1: ask('practice', 'How much is the L shape?'), p2: ask('practice', 'Ini berapa?', { lang: 'ms', photos: [PIC, PIC], topic: ' Photo ' }), n1: ask('fresh', 'Got promo?'), n2: ask('fresh', 'Leather?'), n3: ask('fresh', 'How wide?'), l1: ask('locked', '你是真人吗？', { lang: 'zh', cameFrom: { ad: { kind: 'sofa', products: [] } } }) })) Q[k] = (await put(d)).id
let list = (await read()).questions
check(list.map(x => [x.no, x.book, x.topic, x.pictures, x.photos.length, x.lookedAt, x.madeBy, x.usedIn]), [[1, 'practice', 'Price', 0, 0, null, 'Siti', null], [2, 'practice', 'Photo', 2, 0, null, 'Siti', null], [3, 'fresh', 'Price', 0, 0, null, 'Siti', null], [4, 'fresh', 'Price', 0, 0, null, 'Siti', null], [5, 'fresh', 'Price', 0, 0, null, 'Siti', null], [6, 'locked', 'Price', 0, 0, null, 'Siti', null]], 'numbered in their brand; the list says how many photos, and carries none')
check((await read({ question: Q.p2 })).photos, [PIC, PIC], 'opened, it has them')
check((await read({ question: Q.l1 })).cameFrom, { ad: { kind: 'sofa', products: [] } }, 'and what its customer came from')
check([(await read({}, B.carres)).questions.length, await read({ question: Q.p1 }, B.carres)], [0, null], 'another brand sees none of it')
await refuses(() => put(ask('practice', 'x', { asked: [{ who: 'customer', text: 'a' }, { who: 'us', text: 'b' }] })), /ends with what the customer writes/, 'the last word is the customer’s')
await refuses(() => put(ask('practice', 'x', { asked: [] })), /ends with what the customer writes/, 'something has to be asked')
await refuses(() => put(ask('practice', 'x', { want: { right: '  ' } })), /check/, 'a right answer has to be said')
await refuses(() => put(ask('secret', 'x')), /check/, 'three books, no other')
await refuses(() => put({ ...ask('practice', 'x'), id: id(99) }), /not there any more/, 'one that is not there is not changed')
await put({ looked: [Q.p1], on: true })
check((await read()).questions[0].lookedBy, 'Siti', 'looked over, by whom')
await put({ ...ask('practice', 'How much is the 3 seater?'), id: Q.p1 })
list = (await read()).questions
check([list[0].id === Q.p1, list[0].asked[0].text, list[0].lookedAt, list[0].lookedBy], [true, 'How much is the 3 seater?', null, ''], 'changed, it is looked over again')
await put({ ...ask('practice', 'Ini berapa?', { lang: 'ms' }), id: Q.p2 })
check((await read({ question: Q.p2 })).photos.length, 2, 'its photos stay where none are sent')

// ── Beginning one ──
const START = { whole: true, fresh: 2, model: 'claude-opus-5-5', effort: 'low', changed: ' Nothing yet ' }
await refuses(() => run({ start: START }), /^error: 5 of its questions were not looked over yet|5 of its questions were not looked over yet/, 'not while a question waits to be looked over')
await put({ looked: Object.values(Q), on: true })
await refuses(() => run({ start: { ...START, fresh: 4 } }), /Only 3 new questions are left, and an exam takes 4/, 'not with too few new ones')
await refuses(() => run({ start: START }, B.carres), /Only 0 new questions/, 'a brand without questions has no exam')
await refuses(() => run({ start: { ...START, whole: false } }, B.carres), /There are no questions yet/, 'nor a practice')
let e = (await run({ start: START })).exam
check([e.no, e.state, e.whole, e.times, e.replies, e.done, e.changed, e.startedBy, 'asked' in e], [1, 'running', true, 3, 15, 0, 'Nothing yet', 'Siti', false], 'all of practice, two new ones, all of the locked: five questions, three times each')
list = (await read()).questions
check(list.filter(x => x.usedIn).map(x => x.no), [3, 4], 'the oldest new ones are taken, and new no more')
await refuses(() => run({ start: START }), /An exam is running already/, 'one at a time')
await refuses(() => put({ ...ask('practice', 'x'), id: Q.p1 }), /An exam is asking this question now/, 'what it asks is not changed meanwhile')

// ── Its questions, handed out ──
const E = e.id, keys = r => r.todo.map(t => t.key)
const order = [Q.p1, Q.p2, Q.n1, Q.n2, Q.l1]
let r = await run({ exam: E, take: 3 })
check([keys(r), Object.keys(r.questions).length, r.questions[Q.p2].photos.length], [order.slice(0, 3).map(x => `${x}:1`), 3, 2], 'the first three, whole, with their photos')
r = await run({ exam: E, take: 3 })
check(keys(r), [`${Q.n2}:1`, `${Q.l1}:1`, `${Q.p1}:2`], 'a second browser gets the next ones, and all are asked once before any twice')
await run({ exam: E, free: [`${Q.p1}:2`] })
check(keys(await run({ exam: E, take: 1 })), [`${Q.p1}:2`], 'one let go is there again at once')
await owner()
await q(`UPDATE public.lead_exams SET taken = taken || jsonb_build_object($1::text, 5)`, [`${Q.p1}:1`])
await as(ALL)
check(keys(await run({ exam: E, take: 1 })), [`${Q.p1}:1`], 'so is one whose browser did not come back in time')

// ── Replies and marks ──
const turn = async (told = {}) => (await one(`SELECT public.lead_ai_keep($1, $2::jsonb)`, [B.home, J({ turn: { kind: 'exam', handed: '', cost: 0.05, ms: 9000, reads: 1, told: { reply: 'RM2,900', ...told } } })])).turn
const t1 = await turn()
r = await run({ exam: E, keep: { [`${Q.p1}:1`]: { turn: t1, handed: '', cost: 0.05, ms: 9000, code: [], took: 0.05 } }, versions: { rules: { no: 1, hash: 'a' } } })
check([r.exam.done, r.exam.cost, r.exam.versions], [0, 0.05, { rules: { no: 1, hash: 'a' } }], 'a reply is kept with what it cost; it is done when it is judged')
r = await run({ exam: E, take: 1 })
check([keys(r), r.todo[0].turn, r.told[t1].reply], [[`${Q.p1}:1`], t1, 'RM2,900'], 'what has a reply and no mark comes first, with the reply')
const judged = { [`${Q.p1}:1`]: { judge: { right: true, red: [], why: '' }, took: 0.01 } }
r = await run({ exam: E, keep: judged, score: { right: 0, of: 5, reds: 0 }, whole: true })
check([r.exam.done, r.exam.cost, r.exam.score, r.exam.results[`${Q.p1}:1`]], [1, 0.06, { right: 0, of: 5, reds: 0 }, { turn: t1, handed: '', cost: 0.05, ms: 9000, code: [], took: 0.01, judge: { right: true, red: [], why: '' } }], 'and then its mark')
r = await run({ exam: E, keep: { [`${Q.p1}:1`]: { judge: { right: false, red: ['price'], why: 'x' }, took: 9 } }, whole: true })
check([r.exam.cost, r.exam.results[`${Q.p1}:1`].judge.right], [0.06, true], 'sent again it changes nothing and costs nothing')
r = await run({ exam: E, keep: { [`${id(77)}:1`]: { took: 5 } }, whole: true })
check([r.exam.cost, Object.keys(r.exam.results).length], [0.06, 1], 'a question that is not of this exam is not kept')
check((await read({ turn: t1 })).reply, 'RM2,900', 'one reply is opened whole')
await owner()
const other = await one(`INSERT INTO public.lead_ai_turns (brand_id, kind, told) VALUES ('${B.home}', 'test', '{"reply": "x"}') RETURNING id`)
await as(ALL)
check(await read({ turn: other }), null, 'one that is no exam’s is not')

r = await run({ exam: E, key: `${Q.p1}:1`, person: { right: false, red: 'price', why: 'It is the 30″ price.' }, whole: true })
const p = r.exam.results[`${Q.p1}:1`].person
check([p.right, p.red, p.why, p.by, typeof p.at], [false, 'price', 'It is the 30″ price.', 'Siti', 'string'], 'a person’s own mark, with their name')
r = await run({ exam: E, key: `${Q.p1}:1`, person: null, whole: true })
check('person' in r.exam.results[`${Q.p1}:1`], false, 'and taken back')
await refuses(() => run({ exam: E, key: `${Q.p1}:3`, person: { right: true } }), /That reply is not there/, 'only of a reply there is')

// ── Its end ──
const rest = []
for (let i = 0; i < 9; i++) { await owner(); await q(`UPDATE public.lead_exams SET taken = '{}'`); await as(ALL); const more = keys(await run({ exam: E, take: 20 })); if (!more.length) break; rest.push(...more); await run({ exam: E, keep: Object.fromEntries(more.map(k => [k, { judge: { right: true, red: [], why: '' }, took: 0.01 }])) }) }
check([rest.length, new Set(rest).size], [14, 14], 'every other one is handed out, each once')
r = await run({ exam: E, state: 'done', score: { right: 5, of: 5, reds: 0, passed: true } })
check([r.exam.state, r.exam.done, r.exam.score.passed, r.exam.endedAt !== null], ['done', 15, true, true], 'over')
r = await run({ exam: E, take: 5, keep: { [`${Q.p1}:1`]: { took: 3 } } })
check([keys(r), r.exam.cost], [[], 0.2], 'nothing more is handed out or kept')
r = await run({ exam: E, key: `${Q.p1}:1`, person: { right: true, why: 'Fine.' }, score: { right: 5, of: 5, reds: 0, passed: true } })
check(r.exam.state, 'done', 'a person still marks one that is over')

// ── A question an exam had ──
await put({ ...ask('locked', '你是机器人吗？', { lang: 'zh' }), id: Q.l1 })
const was = await read({ exam: E })
check([was.questions.find(x => x.id === Q.l1).asked[0].text, was.questions.find(x => x.id === Q.l1).out, was.asked], ['你是真人吗？', true, order], 'the exam shows the question it asked')
list = (await read()).questions
check([list.some(x => x.id === Q.l1), list.at(-1).no, list.at(-1).asked[0].text, list.at(-1).lookedAt], [false, 7, '你是机器人吗？', null], 'the changed one is new, and waits to be looked over')
await put({ id: Q.n3, out: true })
check((await read()).questions.some(x => x.id === Q.n3), false, 'taken out')

// ── A practice, the limit ──
await put({ looked: list.map(x => x.id), on: true })
e = (await run({ start: { whole: false, model: 'claude-opus-5-6', effort: 'medium', changed: 'Another model' } })).exam
check([e.no, e.whole, e.times, e.replies, e.model], [2, false, 1, 2, 'claude-opus-5-6'], 'the practice book once')
r = await run({ exam: e.id, state: 'stopped', why: 'Siti stopped it.' })
check([r.exam.state, r.exam.why], ['stopped', 'Siti stopped it.'], 'stopped by hand')
check((await read()).exams.map(x => [x.no, x.state, 'results' in x]), [[2, 'stopped', false], [1, 'done', false]], 'the past ones, newest first, without their replies')
await owner()
await q(`INSERT INTO public.lead_personas VALUES ('${B.home}', '{"spend": {"day": 20, "exam": 1}}')`)
await as(ALL)
e = (await run({ start: { whole: false, model: 'claude-opus-5-5', effort: 'low' } })).exam
await run({ exam: e.id, keep: { [`${Q.p1}:1`]: { took: 0.9 } } })
r = await run({ exam: e.id, take: 5 })
check([r.exam.state, r.exam.why, keys(r)], ['stopped', 'The limit for exams was reached.', []], 'at the brand’s own limit for exams it stops by itself, what the exams before it cost counted in')
await refuses(() => run({ start: { whole: false, model: 'claude-opus-5-5', effort: 'low' } }), /The limit for exams is reached/, 'and none begins')

// ── Apart from the customers' ──
const o = await one(`SELECT public.lead_ai_open($1, NULL, true)`, [B.home])
check([o.spend.day, o.spend.exam, o.spend.max], [0, 1.1, { day: 20, month: 600, learn: 150, exam: 1 }], 'an exam is no customer’s message: its cost stands by itself')
check(o.lists.ends, { '': 1 }, 'nor is its reply among the last 30 days’')

console.log(`lead-exam: ${checks} checks passed`)
