// Local PostgreSQL regression for 20261228031000 (2026-12-28 — Loo's live test, his A3 and A4): what still has to be filled in before a stage is handed on. A link is a link — with
// "TEST not a link" as its Post link a task was Done —, a sub-task is asked for what its stage asks for — with three empty cells his Shot list was approved, and its stage stood still —,
// and what is missing is said by its row and its cell. Both are shown first as production has them. The page is held to the same cases (marketing-missing.json, src/lib/marketing/
// tasks.test.ts). Marketing's migrations run in production's order (marketing-db.mjs), then this one, twice. No live I/O.
import { readFileSync } from 'node:fs'
import { MANAGER, marketingDb, S, STAFF, U } from './marketing-db.mjs'

const MIG = '20261228031000_marketing_what_is_missing.sql'
const m = await marketingDb({ before: MIG })
const { q, one, peek, peek1, as, asSystem, check, refuses } = m

// ── It starts from production's bodies (md5(prosrc) without \r, read 2026-12-28) ────────────────────────────────────
const PRODUCTION = {
  'mkt_stage_missing(jsonb,jsonb)': '7a353607d7e2492f402627fc076ecb6b', 'mkt_subtask_deliver(uuid)': '7d2dce4d7452d2df4d6639478641e6de', 'mkt_subtask_save(uuid,jsonb)': 'f64653cbc66b50bea0b0660880e4a152',
  'mkt_space_work(uuid,date)': '22a179bb64c54df8d12750b3ca937943', 'mkt_post_mark(uuid,integer,text,text)': '29fe70383c772d8e42e3a037d9ad2e02',
  'mkt_work_keep(jsonb,jsonb,jsonb,jsonb,text,uuid,integer,uuid)': '07247007416224bd2e9b797977ac5828',
}
for (const [fn, md5] of Object.entries(PRODUCTION)) check(await peek1(`SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc WHERE oid = $1::regprocedure`, [`public.${fn}`]), md5, `${fn}: production's own`)

const CAR = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`)
const SID = 'smy5lqhzt0175h'
const col = name => ({ id: `k${name}`, name, type: 'Text', req: true, stage: SID })
/** His own template's: a table that came with three empty rows, each column to be filled in at this stage. */
const SHOTS = { id: 'fshots', label: 'Shot list', type: 'Table', req: true, rows: [['', '', ''], ['', '', ''], ['', '', '']], cols: [col('Shot'), col('Time'), col('What')] }
const POST = { id: 'fpost', label: 'Post link', type: 'Text', ask: 'link', req: true }
/** A task of Mei's whose first stage asks for that; begun. */
async function begun(title, form) {
  await as(U.josiah, MANAGER)
  const { id } = await one(`SELECT public.mkt_task_make($1, 'quick', $2, 'other', '', $3::jsonb)`, [CAR, title, JSON.stringify([{ name: 'Script', who: S.mei, sla: 5, appr: [], form: [] }, { name: 'Shoot', who: S.ali, sla: 2, appr: [], form: [] }])])
  await asSystem()
  await q(`UPDATE public.mkt_stages SET spec = spec || $2::jsonb, status = 'accepted', accepted_at = now(), started_at = now() WHERE project_id = $1 AND idx = 0`, [id, JSON.stringify({ sid: SID, form })])
  return id
}
const save = async (task, vals) => { await as(U.mei, STAFF); return one(`SELECT public.mkt_stage_save($1, $2::jsonb)`, [task, JSON.stringify({ vals })]) }
const submit = async task => { await as(U.mei, STAFF); return one(`SELECT public.mkt_stage_submit($1)`, [task]) }
const submitNo = async (task, pattern, what) => { await as(U.mei, STAFF); await refuses(`SELECT public.mkt_stage_submit($1)`, [task], pattern, what) }
/** The table given to Ali, who has begun. */
async function given(task) {
  await as(U.mei, STAFF)
  const { subtask } = await one(`SELECT public.mkt_subtask_add($1, 'Shot list', $2, (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date + 1, 'Shot list')`, [task, S.ali])
  await as(U.ali, STAFF)
  await one(`SELECT public.mkt_subtask_take($1, true)`, [subtask])
  return subtask
}
const fill = async (sub, rows) => { await as(U.ali, STAFF); return one(`SELECT public.mkt_subtask_save($1, $2::jsonb)`, [sub, JSON.stringify({ vals: { 'Shot list': { rows } } })]) }
const send = async sub => { await as(U.ali, STAFF); return one(`SELECT public.mkt_subtask_deliver($1)`, [sub]) }
const yes = async sub => { await as(U.mei, STAFF); return one(`SELECT public.mkt_subtask_review($1, true)`, [sub]) }
const at = async task => peek1(`SELECT status || ' ' || cur FROM public.mkt_projects WHERE id = $1`, [task])
/** What he handed in on 28 Dec: three empty cells. */
const HIS = [['TEST wide shot', '5s', 'Talent walks in'], ['TEST close-up', '3s', ''], ['TEST product shot', '', '']]
const FULL = [['TEST wide shot', '5s', 'Talent walks in'], ['TEST close-up', '3s', 'Fabric'], ['TEST product shot', '4s', 'Logo']]

// ── What he saw, as production has it ────────────────────────────────────────────────────────────
const linked = await begun('Post it', [POST])
await save(linked, { 'Post link': 'TEST not a link' })
await submit(linked)
check(await at(linked), 'active 1', 'any words are a link: handed on')
const shots = await begun('Reel sofa swap', [SHOTS])
const s0 = await given(shots)
check((await fill(s0, HIS)).missing, [], 'three cells of his sub-task are empty, and nothing is missing')
await send(s0)
await yes(s0)
await submitNo(shots, /^Fill in Shot list\.$/, '…approved, and now its stage stands still: which row, nobody says')

// ── The change ─────────────────────────────────────────────────────────────────────────────
// A sub-task under way as it comes, to be handed in after it.
const open = await begun('Under way', [SHOTS])
const s1 = await given(open)
await fill(s1, HIS)
await asSystem()
await m.run(MIG)
const bodies = () => peek(`SELECT p.oid::regprocedure::text AS fn, md5(p.prosrc) AS md5 FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname LIKE 'mkt%' ORDER BY 1`)
const once = await bodies()
await m.run(MIG)
check(await bodies(), once, 'run again: nothing')
for (const fn of ['mkt_is_link(text)', 'mkt_table_gaps(jsonb,jsonb,text)', 'mkt_stage_missing(jsonb,jsonb)', 'mkt_subtask_asks(mkt_subtasks)']) {
  check(await peek1(`SELECT has_function_privilege('authenticated', $1::regprocedure, 'EXECUTE') OR has_function_privilege('anon', $1::regprocedure, 'EXECUTE')`, [`public.${fn}`]), false, `${fn}: nobody’s to call`)
}
for (const fn of ['mkt_subtask_deliver(uuid)', 'mkt_subtask_save(uuid,jsonb)', 'mkt_space_work(uuid,date)', 'mkt_post_mark(uuid,integer,text,text)']) {
  check(await peek1(`SELECT has_function_privilege('authenticated', $1::regprocedure, 'EXECUTE') AND NOT has_function_privilege('anon', $1::regprocedure, 'EXECUTE')`, [`public.${fn}`]), true, `${fn}: as before`)
}

// ── One rule, one list of cases ──────────────────────────────────────────────────────────────────
await asSystem()
for (const c of JSON.parse(readFileSync(new URL('./marketing-missing.json', import.meta.url), 'utf8'))) {
  check(await one(`SELECT public.mkt_stage_missing($1::jsonb, $2::jsonb)`, [JSON.stringify({ form: c.form, ...(c.sid ? { sid: c.sid } : {}) }), JSON.stringify(c.work)]), c.says, c.it)
}
check(await one(`SELECT public.mkt_stage_missing('{}'::jsonb, '{}'::jsonb)`), ['a note, a file or a link'], 'a stage that says nothing at all')

// ── A sub-task is held to its stage's rule, when it is handed in ─────────────────────────────────────
const LACKS = 'Shot list (row 2, What and 2 more)'
const hands = async (user, key) => { await as(user, STAFF); return (await one(`SELECT public.mkt_space_work()`)).hands.find(h => h.key === key).missing }
check([(await fill(s1, HIS)).missing, await hands(U.ali, s1)], [[LACKS], [LACKS]], 'what is missing is said as it is typed, and in My Space')
await as(U.ali, STAFF)
await refuses(`SELECT public.mkt_subtask_deliver($1)`, [s1], /^Fill in Shot list \(row 2, What and 2 more\)\.$/, 'it is not taken: the first cell, and how many more')
check((await fill(s1, [...FULL, ['', '', '']])).missing, [], 'every cell, and a row added and left empty: nothing is missing')
await send(s1)
await yes(s1)
await submit(open)
check(await at(open), 'active 1', 'approved, its stage goes on: what a sub-task was let through with is enough for its stage')
// Filled in by the stage's own person, by the very same rule.
const alone = await begun('On my own', [SHOTS])
check((await save(alone, { 'Shot list': { rows: HIS } })).missing, [LACKS], 'the stage says the same')
await submitNo(alone, /^Fill in Shot list \(row 2, What and 2 more\)\.$/, '…and is not taken')
// The one he had approved before today: now its stage says what it waits for.
await submitNo(shots, /^Fill in Shot list \(row 2, What and 2 more\)\.$/, 'one approved with empty cells before: which row, which cell')

// ── A link is a link ────────────────────────────────────────────────────────────────────────────
const post = await begun('Post again', [POST])
const NOT = /^Fill in Post link \(a link, starting with https:\/\/\)\.$/
for (const words of ['TEST not a link', 'http://xhslink.com/a/b', 'https://asdf', 'www.instagram.com/p/abc']) {
  await save(post, { 'Post link': words })
  await submitNo(post, NOT, `not taken: ${words}`)
}
// Pressed by a manager for its person: the same functions, the same answer.
await as(U.josiah, MANAGER)
await refuses(`SELECT public.mkt_press_for($1, 'submit', $2::jsonb)`, [S.mei, JSON.stringify({ project: post, stage: 0, ver: 0, level: 0 })], NOT, 'nor pressed by a manager for them')
await save(post, { 'Post link': 'https://www.instagram.com/p/abc/' })
await submit(post)
check(await at(post), 'active 1', 'a link: handed on')
// A stage that asks for nothing by name keeps links of its own.
const free = await begun('No form', [])
const keep = async url => { await as(U.mei, STAFF); return one(`SELECT public.mkt_stage_save($1, $2::jsonb)`, [free, JSON.stringify({ links: [{ url, label: '' }] })]) }
await as(U.mei, STAFF)
await refuses(`SELECT public.mkt_stage_save($1, $2::jsonb)`, [free, JSON.stringify({ links: [{ url: 'http://x.my/1' }] })], /A link starts with https/, 'a link kept on a stage: https')
check((await keep('https://x.my/1')).missing, [], '…taken')
// A post marked posted.
await asSystem()
await q(`UPDATE public.mkt_projects SET status = 'done', done_at = now() WHERE id = $1`, [free])
await q(`UPDATE public.mkt_stages SET spec = spec || $2::jsonb, work = jsonb_build_object('vals', jsonb_build_object('Post date', '2027-01-04')) WHERE project_id = $1 AND idx = 0`, [free, JSON.stringify({ form: [{ label: 'Post date', type: 'Date', cal: { kind: 'post' } }] })])
await as(U.josiah, MANAGER)
await refuses(`SELECT public.mkt_post_mark($1, 0, 'Post date', 'http://x.my/1')`, [free], /starts with https/, 'marked posted: https too')
check((await one(`SELECT public.mkt_post_mark($1, 0, 'Post date', 'https://x.my/1')`, [free]))['0:Post date'].link, 'https://x.my/1', '…taken')

m.done('Marketing: what is missing')
