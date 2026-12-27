// Local PostgreSQL regression for 20261228001000 (2026-12-27 — Marketing View v2, second round): a manager presses for a
// colleague. The shared Principal login — on nobody's record — walks a whole task alone, for people with a login and without,
// approvals and a sub-task on the way; the trail says who pressed and for whom, the figures stay the person's; every refusal;
// who hears; the note of whom it is for, which nothing but the door sets; and two people in one form. Marketing's migrations
// run in production's order (marketing-db.mjs), then this one, twice. No live I/O.
import { id, MAKER, MANAGER, marketingDb, S, STAFF, U, VIEW } from './marketing-db.mjs'

const MIG = '20261228001000_marketing_press_for_a_colleague.sql'
const m = await marketingDb({ before: MIG })
const { db, q, one, peek, peek1, as, asSystem, check, refuses } = m

// ── It starts from production's bodies (md5(prosrc) without \r, read 28 Dec 2026, 01:20) ───────────────────────────────
const PRODUCTION = {
  'mkt_me_staff()': 'f50ce1dd8fae3d2b0a576a32cac44495', 'mkt_actor()': '5a20928cd9747ebf06dddbb4c5976c40',
  'mkt_log(uuid,text,integer,text,text,text,text,jsonb)': 'dbaa827145d484f4c381547a136e75b8', 'mkt_notify(uuid,uuid,text,text,text)': 'b6792ded651d2e2192ee26973cebe783',
  'mkt_subtask_tell(uuid,text,text,text)': '89bd391af4b334cc0f7aee1851f97f8b', 'mkt_top_up_due()': '2b097f0bcbad0c61fee4ea054308c1a5',
  'mkt_subtask_add(uuid,text,uuid,date,text)': 'ac059bee3da3c0e17c8337dde09faaff', 'mkt_subtask_change(uuid,uuid,date,date)': '58d876b7e388570b8b6e77140a862b74',
  'mkt_post_mark(uuid,integer,text,text)': '9c3522af96da6b48dc4dc611c75cc5df', 'mkt_stage_save(uuid,jsonb)': 'd250e3dfe3abfa38d2ed089b92aa0a85',
  'mkt_subtask_save(uuid,jsonb)': '05ba741ab1b42a52a4e939f123c7e03e', 'mkt_space_work(uuid,date)': '9b27127d7f4f51ed6b2ec41e804b4923',
  'mkt_project(text)': '65d5450f1b89a6fcd1a6597ca3f1fe8f', 'mkt_tracking(date,date,text,jsonb)': '4523696a3c79dfd6246c3e3097ed6ab5',
}
for (const [fn, md5] of Object.entries(PRODUCTION)) {
  check(await peek1(`SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc WHERE oid = $1::regprocedure`, [`public.${fn}`]), md5, `${fn}: production's own`)
}
await asSystem()
await db.exec(`ALTER TABLE public.app_notifications ADD COLUMN push_taken_at timestamptz, ADD COLUMN pushed_at timestamptz;
  ALTER TABLE public.hr_staff_costs ADD COLUMN IF NOT EXISTS hire_date date;
  CREATE TABLE public.att_day_marks (staff_id uuid, day date, code text, note text, by_name text);
  CREATE TABLE public.att_day_overrides (day date PRIMARY KEY, code text, name text, by_name text);
  CREATE TABLE public.att_requests (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ref text, staff_id uuid, kind text, leave_code text, date_from date, date_to date,
    days numeric(6,2), reason text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'pending')`)
const bodies = () => peek(`SELECT p.oid::regprocedure::text AS fn, md5(p.prosrc) AS md5 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' ORDER BY 1`)
const before = await bodies()
await m.run(MIG)
const once = await bodies()
await m.run(MIG)
const bare = fn => fn.split('(')[0]
const was = new Map(before.map(f => [f.fn, f.md5]))
check(once.filter(f => was.has(f.fn) && was.get(f.fn) !== f.md5).map(f => bare(f.fn)).sort(), Object.keys(PRODUCTION).map(bare).sort(), 'fourteen functions changed, and no other')
check(once.length - before.length, 13, 'thirteen new ones, none another shape of one there was')
const twice = await bodies()
check(twice.filter((f, i) => f.md5 !== once[i]?.md5).map(f => f.fn), [], 'run again: nothing')

// ── Helpers ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Aina, a photographer: no login, as ten of Marketing's twelve. */
S.aina = id(17)
await q(`INSERT INTO public.hr_staff_costs (id, employee_name, first_name, user_id, title_id, department_id) VALUES ($1, 'NUR AINA', 'Aina', NULL, $2, $3)`, [S.aina, id(302), id(201)])
const CAR = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`)
const today = await peek1(`SELECT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date::text`)
const create = async (title, stages, who = U.josiah, kind = 'quick', rule = null) => {
  await as(who, MANAGER)
  return one(`SELECT public.mkt_task_create($1, $2, $3, 'social', 'A brief', $4::jsonb, $5::jsonb)`, [CAR, kind, title, JSON.stringify(stages), rule && JSON.stringify(rule)])
}
const call = (fn, user, params, actions = STAFF) => as(user, actions).then(() => one(`SELECT public.${fn}(${params.map((_, i) => `$${i + 1}`).join(', ')})`, params))
const TEXT = [{ label: 'Copy', type: 'Text' }]
/** The stage a screen shows: which, which version of it, which approval. */
const seen = async p => (await peek(`SELECT s.idx AS stage, s.ver, s.appr_idx AS level FROM public.mkt_projects p JOIN public.mkt_stages s ON s.project_id = p.id AND s.idx = p.cur WHERE p.id = $1`, [p]))[0]
const PRESS = `SELECT public.mkt_press_for($1, $2, $3::jsonb)`
const press = async (who, whom, step, args, actions = MANAGER) => { await as(who, actions); return one(PRESS, [whom, step, JSON.stringify(args)]) }
/** A step on the stage in hand of a task. */
const step = async (who, whom, what, p, more = {}) => press(who, whom, what, { project: p, ...await seen(p), ...more })
const fill = async (who, whom, p, vals, more = {}) => press(who, whom, 'save', { project: p, stage: (await seen(p)).stage, work: { vals, ...more } })
/** Refused, with this code. */
const no = async (who, whom, what, args, pattern, says, { code = null, actions = MANAGER } = {}) => {
  await as(who, actions)
  const e = await one(PRESS, [whom, what, JSON.stringify(args)]).then(() => null, x => x)
  check([!!e && pattern.test(e.message), code ? e?.code : null], [true, code], `${says}${e ? ` — ${e.message}` : ' — it went through'}`)
}
const row = async p => (await peek(`SELECT status, cur FROM public.mkt_projects WHERE id = $1`, [p]))[0]
const stage = async (p, idx = 0) => (await peek(`SELECT * FROM public.mkt_stages WHERE project_id = $1 AND idx = $2`, [p, idx]))[0]
const trail = p => peek(`SELECT e.action, e.stage_idx AS i, e.actor_name AS who, e.actor_user AS login, e.for_staff AS whom, e.version AS v, e.reason, e.data FROM public.mkt_events e WHERE e.project_id = $1 ORDER BY e.id`, [p])
const bell = user => peek(`SELECT title, body, ref_id AS ref, data ->> 'type' AS type, pushed_at IS NOT NULL AS quiet, read_at IS NOT NULL AS read FROM public.app_notifications WHERE user_id = $1 ORDER BY created_at, id`, [user])
const BOSS = U.boss

// ── The door is a manager's, and takes what it says ─────────────────────────────────────────────────────────────────────
const t0 = await create('Raya banner', [{ name: 'Design', who: S.kai, sla: 1, form: TEXT }])
const on0 = { project: t0.id, ...await seen(t0.id) }
await no(U.mei, S.kai, 'accept', on0, /Working for a colleague is Marketing's managers'/, 'staff', { code: '42501', actions: STAFF })
await no(U.mei, S.kai, 'accept', on0, /Working for a colleague is Marketing's managers'/, 'somebody who opens tasks', { code: '42501', actions: MAKER })
check(await peek(`SELECT x.r, has_function_privilege(x.r, 'public.mkt_press_for(uuid,text,jsonb)', 'EXECUTE') AS may FROM (VALUES ('anon'), ('authenticated'), ('service_role')) x(r)`),
  [{ r: 'anon', may: false }, { r: 'authenticated', may: true }, { r: 'service_role', may: false }], 'a browser that signed in may ask it; the publishable key and a machine may not')
check(await peek1(`SELECT string_agg(p.proname, ' ' ORDER BY p.proname) FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.oid::regprocedure::text = ANY ($1) AND (has_function_privilege('authenticated', p.oid, 'EXECUTE') OR has_function_privilege('anon', p.oid, 'EXECUTE'))`,
  [once.filter(f => !was.has(f.fn)).map(f => f.fn)]), 'mkt_press_for', 'and none of its parts')
await no(BOSS, S.kai, 'comment', on0, /There is no such step/, 'nothing but the steps', { code: '22023' })
await no(BOSS, S.kai, null, on0, /There is no such step/, '…nor none', { code: '22023' })
await no(BOSS, S.kai, 'accept', { ...on0, pick: S.ali }, /not what this step takes/, 'nothing a step does not take', { code: '22023' })
await no(BOSS, S.kai, 'accept', { project: t0.id, stage: 0, ver: 0 }, /not what this step takes/, 'and everything it does', { code: '22023' })
await no(BOSS, S.kai, 'accept', { ...on0, ver: null }, /not what this step takes/, '…said, not left empty', { code: '22023' })
await no(BOSS, S.kai, 'accept', [on0], /not what this step takes/, 'by name', { code: '22023' })
await no(BOSS, S.lee, 'accept', on0, /Pick a person on Marketing's team/, 'for somebody on the team', { code: '22023' })
await no(BOSS, null, 'accept', on0, /Pick a person on Marketing's team/, '…somebody at all', { code: '22023' })
check([(await stage(t0.id)).status, (await trail(t0.id)).map(e => e.action)], ['todo', ['created', 'opened']], 'nothing of all that touched the task')

// ── One login walks the whole of a task: nobody signs in, two of the four have no login ─────────────────────────────────
const reels = await create('CNY reels', [
  { name: 'Script', who: S.kai, sla: 2, appr: [S.siti], form: [{ label: 'Hook', type: 'Text' }, { label: 'Tone', type: 'Select', opts: ['Warm', 'Bold'] }, { label: 'Cover', type: 'Text' }] },
  { name: 'Shoot', who: S.ali, sla: 1, form: [{ label: 'Footage', type: 'Text' }] },
  { name: 'Post', who: S.kai, sla: 1, form: [{ label: 'Post link', type: 'Text' }] },
], BOSS)
const P = reels.id
check((await step(BOSS, S.kai, 'accept', P)).track, reels.track, 'accepted for Kai, who has no login')
check([(await stage(P)).status, !!(await stage(P)).accepted_at, (await stage(P)).started_at], ['accepted', true, null], 'as had he accepted it')
await step(BOSS, S.kai, 'start', P)
await fill(BOSS, S.kai, P, { Hook: 'Old sofa out' })
check((await press(BOSS, S.kai, 'option', { project: P, stage: 0, field: 'Tone', option: 'Calm' })).gave, 'Calm', 'an option of its own')
check((await fill(BOSS, S.kai, P, { Tone: 'Calm' })).gave.missing, ['Cover'], 'what is still asked for')
// …a part of it given to Aina, who has no login either.
const cut = (await press(BOSS, S.kai, 'sub_add', { project: P, stage: 0, title: 'Cover art', staff: S.aina, due: today, field: 'Cover' })).gave
check([cut.code, await peek1(`SELECT created_by FROM public.mkt_subtasks WHERE id = $1`, [cut.subtask])], [`${reels.track}-S1`, null], 'a sub-task: given by Kai, whom no login stands for')
await no(BOSS, S.kai, 'submit', { project: P, ...await seen(P) }, /Fill in Cover|not all approved/, 'not handed in while a part of it is out')
await press(BOSS, S.aina, 'sub_accept', { subtask: cut.subtask })
await press(BOSS, S.aina, 'sub_start', { subtask: cut.subtask })
await press(BOSS, S.aina, 'sub_save', { subtask: cut.subtask, work: { vals: { Cover: 'Grey sofa' } } })
await press(BOSS, S.aina, 'sub_send', { subtask: cut.subtask })
await press(BOSS, S.kai, 'sub_changes', { subtask: cut.subtask, v: 1, reason: 'Red, please' })
await press(BOSS, S.aina, 'sub_save', { subtask: cut.subtask, work: { vals: { Cover: 'Red sofa' } } })
await press(BOSS, S.aina, 'sub_send', { subtask: cut.subtask })
await press(BOSS, S.kai, 'sub_approve', { subtask: cut.subtask, v: 2 })
check((await stage(P)).work.vals, { Hook: 'Old sofa out', Tone: 'Calm', Cover: 'Red sofa' }, 'what Aina made is in Kai’s field')
await step(BOSS, S.kai, 'submit', P)
check([(await stage(P)).status, (await stage(P)).ver], ['review', 1], 'handed in: Siti’s to approve')
await step(BOSS, S.siti, 'changes', P, { reason: 'Shorter' })
check((await stage(P)).changes, { by: 'Principal for Siti', staff: S.siti, reason: 'Shorter', at: (await stage(P)).changes.at, ver: 1 }, 'sent back for Siti, in her name and the presser’s')
await fill(BOSS, S.kai, P, { Hook: 'Sofa out' })
await step(BOSS, S.kai, 'submit', P)
await step(BOSS, S.siti, 'approve', P)
check([await row(P), (await stage(P, 1)).status], [{ status: 'active', cur: 1 }, 'todo'], 'approved: Ali’s next')
for (const what of ['accept', 'start']) await step(BOSS, S.ali, what, P)
await fill(BOSS, S.ali, P, { Footage: 'https://drive.example/1' })
await step(BOSS, S.ali, 'submit', P)
await step(BOSS, S.kai, 'start', P)
await fill(BOSS, S.kai, P, { 'Post link': 'https://instagram.com/p/1' })
await step(BOSS, S.kai, 'submit', P)
check(await row(P), { status: 'done', cur: 2 }, 'done, and nobody else signed in')

const lines = await trail(P)
check(lines.map(e => `${e.action} · ${e.who}`), [
  'created · Principal', 'opened · Principal', 'accepted · Principal for Kai', 'started · Principal for Kai', 'filled in · Principal for Kai', 'option added · Principal for Kai',
  'subtask · Principal for Kai', 'subtask accepted · Principal for Aina', 'filled in · Principal for Aina', 'delivered · Principal for Aina', 'delivery returned · Principal for Kai',
  'filled in · Principal for Aina', 'delivered · Principal for Aina', 'delivery approved · Principal for Kai', 'submitted · Principal for Kai', 'changes · Principal for Siti',
  'filled in · Principal for Kai', 'submitted · Principal for Kai', 'approved · Principal for Siti', 'opened · Principal for Siti', 'accepted · Principal for Ali', 'started · Principal for Ali',
  'filled in · Principal for Ali', 'completed · Principal for Ali', 'opened · Principal for Ali', 'accepted · Principal for Kai', 'started · Principal for Kai',
  'filled in · Principal for Kai', 'completed · Principal for Kai', 'closed · Principal for Kai',
], 'the trail: who pressed and for whom, at every step; handed in and approved by the same hand, both lines say so')
check([[...new Set(lines.map(e => e.login))], lines.filter(e => !e.whom).map(e => e.action)], [[BOSS], ['created', 'opened']], 'the login that pressed is on every line, and whose it was beside it')
check(await peek(`SELECT staff, count(*)::int AS n FROM public.mkt_pet_log WHERE project_id = $1 AND kind = 'stage' GROUP BY staff ORDER BY 1`, [P]), [{ staff: S.ali, n: 1 }, { staff: S.kai, n: 2 }], 'the stages are theirs who had them')

// ── Who hears ───────────────────────────────────────────────────────────────────────────────────────────────────────────
check((await bell(U.siti)).filter(n => n.ref === P).map(n => [n.type, n.title, n.quiet]), [
  ['review', 'Principal for Kai submitted Script v1 for your approval', false], ['review', 'Principal for Kai submitted Script v2 for your approval', false],
  ['helped', 'Principal approved Script for you', true],
], 'Siti: asked as had Kai pressed; and one line, no push, for all that was done for her')
check((await bell(U.ali)).filter(n => n.ref === P).map(n => [n.type, n.title, n.body, n.quiet]), [
  ['task', `You're on quick task "CNY reels"`, (await bell(U.ali)).find(n => n.ref === P).body, false], ['open', (await bell(U.ali)).find(n => n.type === 'open').title, `${reels.track} · CNY reels`, false],
  ['helped', 'Principal handed in Shoot for you', `${reels.track} · CNY reels`, true],
], 'Ali: his turn, then one line for four steps')
check((await bell(BOSS)).length, 0, 'the shared login is nobody’s: it is told nothing')

// A manager who approves what she hands in for somebody: it stands in her own bell, and her phone does not ring.
const poster = await create('Fair poster', [{ name: 'Design', who: S.mei, sla: 1, appr: [S.josiah], form: TEXT }, { name: 'Print', who: S.kai, sla: 1, form: TEXT }], BOSS)
await step(U.josiah, S.mei, 'start', poster.id)
await fill(U.josiah, S.mei, poster.id, { Copy: 'Fair' })
const helped = async user => (await bell(user)).filter(n => n.type === 'helped')
check(await helped(U.mei), [{ title: 'SIA started Design for you', body: `${poster.track} · Fair poster`, ref: poster.id, type: 'helped', quiet: true, read: false }], 'typing says nothing where the round has its line')
await as(null, [], null)
await q(`UPDATE public.app_notifications SET read_at = now() WHERE user_id = $1`, [U.mei])
await fill(U.josiah, S.mei, poster.id, { Copy: 'Fair, 3 Jan' })
check((await helped(U.mei)).map(n => n.read), [true], '…and a line that was read stays read')
await step(U.josiah, S.mei, 'submit', poster.id)
check((await helped(U.mei)).map(n => [n.title, n.read]), [['SIA handed in Design for you', false]], 'the next step is news again: the same line')
check((await bell(U.josiah)).filter(n => n.ref === poster.id && n.type === 'review').map(n => [n.title, n.quiet]), [['SIA for Mei submitted Design v1 for your approval', true]], 'the presser, next in line')
check((await bell(U.mei)).filter(n => n.type === 'review'), [], 'Mei is not asked for what is not hers')
await call('mkt_stage_decide', U.josiah, [poster.id, true, null], MANAGER)
check((await trail(poster.id)).slice(-3).map(e => [e.action, e.who, e.whom]), [['submitted', 'SIA for Mei', S.mei], ['approved', 'SIA', null], ['opened', 'SIA', null]], 'his own yes is his own')

// Only typed for: a line of its own then, once a round.
const typed = await create('Price tags', [{ name: 'Design', who: S.mei, sla: 1, form: TEXT }])
await call('mkt_stage_start', U.mei, [typed.id])
for (const w of ['a', 'ab', 'abc']) await fill(U.josiah, S.mei, typed.id, { Copy: w })
check([(await helped(U.mei)).filter(n => n.ref === typed.id).map(n => n.title), (await trail(typed.id)).filter(e => e.action === 'filled in').map(e => e.who)], [['SIA filled in Design for you'], ['SIA for Mei']], 'typed for her: one line in her bell, one on the trail')

// ── For oneself it is one's own press ───────────────────────────────────────────────────────────────────────────────────
const own = await create('Team lunch', [{ name: 'Book', who: S.josiah, sla: 1, form: TEXT }, { name: 'Pay', who: S.mei, sla: 1 }], BOSS)
await step(U.josiah, S.josiah, 'start', own.id)
await fill(U.josiah, S.josiah, own.id, { Copy: 'Friday' })
check((await trail(own.id)).slice(2).map(e => [e.action, e.who, e.whom]), [['accepted', 'SIA', null], ['started', 'SIA', null]], 'nobody works for themselves: no "for", and what one types leaves no line')
check((await bell(U.josiah)).filter(n => n.type === 'helped' || n.ref === own.id && n.type === 'review'), [], 'and no line in one’s own bell')

// ── Whose it is, at that moment ─────────────────────────────────────────────────────────────────────────────────────────
const moved = await create('Showroom reel', [{ name: 'Shoot', who: S.mei, sla: 1, appr: [S.siti], form: TEXT }, { name: 'Edit', who: S.kai, sla: 1, form: TEXT }])
const M = moved.id
const m0 = { project: M, ...await seen(M) }
await call('mkt_stage_reassign', U.josiah, [M, 0, S.ali], MANAGER)
await no(BOSS, S.mei, 'accept', m0, /^It is Ali's now\. Look at it again\.$/, 'passed on a second ago: never done for Ali by silence', { code: 'PT409' })
await no(BOSS, S.mei, 'save', { project: M, stage: 0, work: { vals: { Copy: 'x' } } }, /^It is Ali's now/, '…nor typed', { code: 'PT409' })
await no(BOSS, S.siti, 'approve', m0, /^It is Ali's now/, 'nothing to approve while it is worked on', { code: 'PT409' })
await no(BOSS, S.ali, 'submit', { ...m0, stage: 1 }, /handed on\. Look at it again/, 'a stage that is not the one in hand', { code: 'PT409' })
await no(BOSS, S.ali, 'start', { ...m0, ver: 4 }, /handed on\. Look at it again/, 'another version of it', { code: 'PT409' })
await step(BOSS, S.ali, 'start', M)
await fill(BOSS, S.ali, M, { Copy: 'x' })
await no(BOSS, S.ali, 'sub_add', { project: M, stage: 0, title: 'Props', staff: S.ali, due: today }, /somebody else on Marketing's roster/, 'nobody splits a part off for themselves')
const props = (await press(BOSS, S.ali, 'sub_add', { project: M, stage: 0, title: 'Props', staff: S.mei, due: today })).gave
check(await peek1(`SELECT created_by FROM public.mkt_subtasks WHERE id = $1`, [props.subtask]), U.ali, 'given by Ali: his login’s, not the presser’s')
await call('mkt_subtask_change', U.josiah, [props.subtask, S.aina, null, null], MANAGER)
check(await peek1(`SELECT assignee FROM public.mkt_subtasks WHERE id = $1`, [props.subtask]), S.aina, 'a sub-task passed on to somebody without a login')
await no(BOSS, S.mei, 'sub_start', { subtask: props.subtask }, /^It is Aina's now/, 'the same of a sub-task', { code: 'PT409' })
await no(BOSS, S.mei, 'sub_approve', { subtask: props.subtask, v: 1 }, /^It is Ali's now/, 'its review is of whoever gave it', { code: 'PT409' })
await no(BOSS, S.mei, 'sub_start', { subtask: id(999) }, /not there/, 'one that is gone')
await press(BOSS, S.aina, 'sub_start', { subtask: props.subtask })
await press(BOSS, S.aina, 'sub_save', { subtask: props.subtask, work: { notes: 'Two cushions' } })
await press(BOSS, S.aina, 'sub_send', { subtask: props.subtask })
await press(BOSS, S.ali, 'sub_approve', { subtask: props.subtask, v: 1 })
check((await helped(U.ali)).filter(n => n.ref.startsWith(moved.track)).map(n => [n.ref, n.title]), [[props.code, 'Principal approved Props for you']], 'a sub-task has its own page, and its own line')
check((await helped(U.ali)).filter(n => n.ref === M).map(n => n.title), ['Principal gave out Props for you'], '…its task’s stands as the last step left it')
await step(BOSS, S.ali, 'submit', M)
await no(BOSS, S.mei, 'approve', { project: M, ...await seen(M) }, /^It is Siti's now/, 'whoever was not asked', { code: 'PT409' })
await no(BOSS, S.ali, 'approve', { project: M, ...await seen(M) }, /^It is Siti's now/, '…nor whoever handed it in', { code: 'PT409' })
await as(U.josiah, MANAGER)
await one(`SELECT public.mkt_project_delete($1)`, [t0.id])
await no(BOSS, S.kai, 'accept', on0, /not there|not open|deleted/i, 'a task that was deleted')

// ── Approving for somebody: one word decides ────────────────────────────────────────────────────────────────────────────
const said = async who => { await as(who, MANAGER); return (await one(`SELECT public.mkt_project($1)`, [moved.track])).approveFor }
const rule = word => asSystem().then(() => db.exec(`CREATE OR REPLACE FUNCTION public.mkt_approve_for() RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$ BEGIN RETURN '${word}'; END $$`))
check([await said(BOSS), await said(U.josiah)], [true, true], 'open to every manager, whoever handed it in ("开放")')
await rule('others')
check([await said(BOSS), await said(U.josiah)], [false, true], 'narrowed to anybody but whoever handed that round in')
await no(BOSS, S.siti, 'approve', { project: M, ...await seen(M) }, /This approval is Siti's own/, 'the door says what the page is told', { code: '42501' })
await no(BOSS, S.siti, 'changes', { project: M, ...await seen(M), reason: 'x' }, /This approval is Siti's own/, '…of sending back too', { code: '42501' })
await rule('none')
check([await said(BOSS), await said(U.josiah)], [false, false], 'or closed')
await as(BOSS, MANAGER)
check((await one(`SELECT public.mkt_space_work($1)`, [S.siti])).approveFor, false, 'My Space is told the same')
await rule('all')
await as(BOSS, MANAGER)
check((await one(`SELECT public.mkt_space_work($1)`, [S.siti])).approveFor, true, '…open')
await as(U.mei, STAFF)
check([(await one(`SELECT public.mkt_project($1)`, [moved.track])).approveFor, (await one(`SELECT public.mkt_space_work()`)).approveFor], [undefined, undefined], 'nobody else is told anything of it')
await step(BOSS, S.siti, 'approve', M)
check((await row(M)).cur, 1, 'approved')

// ── A post marked, once its task is over ────────────────────────────────────────────────────────────────────────────────
const post = await create('Story post', [{ name: 'Post', who: S.kai, sla: 1, form: [{ label: 'Post day', type: 'Date', cal: { kind: 'post', pic: false } }] }])
await asSystem()
await q(`UPDATE public.mkt_stages SET spec = jsonb_set(spec, '{form,0,cal}', '{"kind":"post","label":"Post day","pic":false}') WHERE project_id = $1`, [post.id])
await step(BOSS, S.kai, 'start', post.id)
await fill(BOSS, S.kai, post.id, { 'Post day': today })
await step(BOSS, S.kai, 'submit', post.id)
await no(BOSS, S.mei, 'post', { project: post.id, stage: 0, field: 'Post day', link: 'https://x.co/1' }, /^It is Kai's now/, 'somebody else’s post', { code: 'PT409' })
await press(BOSS, S.kai, 'post', { project: post.id, stage: 0, field: 'Post day', link: 'https://x.co/1' })
check((await peek1(`SELECT posted FROM public.mkt_projects WHERE id = $1`, [post.id]))['0:Post day'].name, 'Principal for Kai', 'marked posted, by whom')
await press(BOSS, S.kai, 'unpost', { project: post.id, stage: 0, field: 'Post day' })
check((await trail(post.id)).slice(-2).map(e => [e.action, e.who]), [['posted', 'Principal for Kai'], ['unposted', 'Principal for Kai']], 'and taken back')

// ── The figures are the person's ────────────────────────────────────────────────────────────────────────────────────────
const parts = async (staff, who = BOSS, actions = MANAGER) => { await as(who, actions); return (await one(`SELECT public.mkt_space_work($1)`, [staff])).parts.sort() }
check([(await parts(S.kai)).includes(P), (await parts(S.aina)).includes(cut.subtask), (await parts(S.siti)).includes(P)], [true, true, true], 'a part in it: theirs')
check(await parts(null, BOSS, VIEW), [P, poster.id, own.id].sort(), 'the login that pressed: only in what it opened itself')
check((await parts(S.josiah, U.josiah)).includes(poster.id), true, 'the manager: in what he approved in his own name')
check((await parts(S.josiah, U.josiah)).includes(cut.subtask), false, '…and in none of what he pressed for others')
const answers = async () => { await as(U.josiah, MANAGER); return (await one(`SELECT public.mkt_tracking($1, $1, NULL, '[]'::jsonb)`, [today])).answers.map(a => [a.who, a.name, a.n]) }
check(await answers(), [[S.ali, 'Ali', 1], [S.kai, 'Kai', 2], [S.siti, 'Siti', 3], [S.josiah, 'SIA', 1]].sort((a, b) => a[1].localeCompare(b[1])), 'who answered, on Tracking: whoever’s yes it was, without a login too — not the Principal')

// ── The note ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const having = what => peek1(`SELECT coalesce(string_agg(p.proname, ' ' ORDER BY p.proname), '') FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.prosrc ~* $1`, [what])
check([await having(`mkt\\.press_for`), await having(`set_config\\s*\\(\\s*'mkt\\.press_for'`), await having(`set_config\\s*\\(\\s*[^'[:space:]]`)], ['mkt_for_whom mkt_press_for', 'mkt_press_for', ''],
  'one function sets it, one reads it, and none sets a setting it is handed the name of')
const note = () => peek1(`SELECT coalesce(current_setting('mkt.press_for', true), '')`)
const next = await create('Two by two', [{ name: 'A', who: S.kai, sla: 1, form: TEXT }, { name: 'B', who: S.ali, sla: 1 }])
const args = JSON.stringify({ project: next.id, ...await seen(next.id) })
await as(BOSS, MANAGER)
await db.exec('BEGIN')
await one(PRESS, [S.kai, 'accept', args])
const after = await note()
await db.exec('SAVEPOINT a')
const broke = await one(PRESS, [S.kai, 'submit', args]).then(() => 'went through', e => e.message)
await db.exec('ROLLBACK TO a')
const left = await note()
await db.exec('COMMIT')
check([after, /Fill in Copy/.test(broke), left, await note()], ['', true, '', ''], 'cleared by the press itself, and by one that failed half way')
// Set by hand, in a session no browser has: it makes nobody more than they are.
await as(U.mei, STAFF)
await q(`SELECT set_config('mkt.press_for', $1, false)`, [S.kai])
await refuses(`SELECT public.mkt_stage_start($1)`, [next.id], /This stage is not yours/, 'a note counts for a manager alone')
await q(`SELECT set_config('mkt.press_for', '', false)`)
// What comes due with a press is nobody's press for somebody.
await asSystem()
await db.exec(`CREATE TABLE public.probe (whom uuid, who text); CREATE OR REPLACE FUNCTION public.mkt_product_runs_due() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$ BEGIN INSERT INTO probe VALUES (public.mkt_for_whom(), public.mkt_actor()); RETURN 0; END $$`)
await step(BOSS, S.kai, 'start', next.id)
check(await peek(`SELECT * FROM public.probe`), [{ whom: null, who: 'Principal' }], 'the runs that are due are made once, after the step, and by the login itself')
// auth.uid() is the login that pressed, whatever is on the note: what the portal's audit and a file's owner go by.
await asSystem()
await db.exec(`CREATE FUNCTION public.probe_uid() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN INSERT INTO probe VALUES (auth.uid(), 'audit'); RETURN NULL; END $$; CREATE TRIGGER probe_uid AFTER UPDATE ON public.mkt_stages FOR EACH ROW EXECUTE FUNCTION public.probe_uid(); GRANT ALL ON public.probe TO authenticated; DELETE FROM probe`)
await fill(BOSS, S.kai, next.id, { Copy: 'x' })
check(await peek(`SELECT whom, who FROM public.probe`), [{ whom: BOSS, who: 'audit' }], 'a trigger on the row sees who really pressed')

// Every function a step reaches that asks who is there, gone through once (27 Dec 2026): what each does while somebody presses for Aina stands beside it.
// One more in this list is a decision: say what it does for "Rachel for Aina".
const ASKS = {
  mkt_actor: '"Rachel for Aina"', mkt_advance: 'Aina is not told that it is done (she has her line); Rachel is, where she is to be', mkt_for_whom: 'Aina', mkt_lib_for_work: 'the folder and the file are the login’s that sent it up, filed "Rachel for Aina"',
  mkt_lib_put: 'the same', mkt_log: 'the login, the words, and for whom', mkt_me_login: 'Aina’s login, or none', mkt_me_own: 'Rachel', mkt_me_staff: 'Aina', mkt_need: 'may the login press at all',
  mkt_notify: 'everybody but Aina, and Rachel without a ring', mkt_own_name: 'Rachel', mkt_post_mark: 'the login, and "Rachel for Aina"', mkt_post_unmark: 'Aina’s to take back', mkt_stage_accept: 'Aina’s', mkt_stage_decide: 'her yes, in her name',
  mkt_stage_option_add: 'Aina’s', mkt_stage_save: 'Aina’s', mkt_stage_start: 'Aina’s', mkt_stage_submit: 'Aina’s', mkt_subtask_add: 'given by Aina, never to herself', mkt_subtask_deliver: '"Rachel for Aina sent …"', mkt_subtask_mine: 'Aina’s', mkt_subtask_review: 'Aina gave it',
  mkt_subtask_tell: 'as mkt_notify', mkt_tell_presser: 'Rachel’s own bell', mkt_top_up_due: 'nothing while it is pressed for somebody', mkt_work_keep: 'a file sent up is the login’s own that sent it',
}
const src = new Map()
for (const f of await peek(`SELECT proname, prosrc FROM pg_proc WHERE pronamespace = 'public'::regnamespace`)) src.set(f.proname, (src.get(f.proname) ?? '') + f.prosrc)
const door = src.get('mkt_press_for')
const during = door.slice(door.indexOf(`CASE p_step\n    WHEN 'accept', 'start'`), door.indexOf(`PERFORM set_config('mkt.press_for', '', true)`))
const reach = new Set(), queue = [...during.matchAll(/public\.(mkt_\w+)\(/g)].map(x => x[1])
while (queue.length) { const fn = queue.pop(); if (reach.has(fn) || !src.has(fn)) continue; reach.add(fn); queue.push(...[...src.get(fn).matchAll(/\b(mkt_\w+)\(/g)].map(x => x[1])) }
// What stands aside while the note does is not entered.
const past = new Set(['mkt_series_top_up', 'mkt_run_make', 'mkt_product_runs_due', 'mkt_product_runs_made', 'mkt_product_run_next'])
check([...reach].filter(fn => !past.has(fn) && /mkt_(me_staff|me_own|me_login|for_whom|own_name|actor)\(\)|auth\.uid\(\)/.test(src.get(fn))).sort(), Object.keys(ASKS).sort(), 'who asks who is there, while somebody presses for somebody')
check(['mkt_talk_say', 'mkt_minutes_sign', 'mkt_chat_send', 'mkt_space_save', 'mkt_buddy_save', 'mkt_bill_confirm', 'payment_request_save'].filter(fn => reach.has(fn)), [], 'no comment, no signature, no chat, no note of hers, no bill, no claim')

// ── Two people in one form ──────────────────────────────────────────────────────────────────────────────────────────────
const both = await create('Shared form', [{ name: 'Write', who: S.mei, sla: 1, form: [
  { label: 'Copy', type: 'Text' }, { label: 'Tags', type: 'Multi-select', opts: ['A', 'B', 'C'] }, { label: 'Ready', type: 'Checkbox' }, { label: 'Shots', type: 'Table', cols: [{ name: 'Shot', type: 'Text' }] }, { label: 'Art', type: 'File' },
] }, { name: 'Next', who: S.ali, sla: 1 }])
await call('mkt_stage_start', U.mei, [both.id])
const save = (work, user = U.mei) => call('mkt_stage_save', user, [both.id, JSON.stringify(work)])
const clash = async (work, what) => { await as(U.mei, STAFF); const e = await one(`SELECT public.mkt_stage_save($1, $2::jsonb)`, [both.id, JSON.stringify(work)]).then(() => null, x => x); return [e?.code, e?.message, JSON.parse(e?.detail ?? 'null'), what].slice(0, 3) }
const work = async () => (await stage(both.id)).work
await save({ vals: { Copy: 'one' } })
await save({ vals: { Copy: 'two' } })
check((await work()).vals.Copy, 'two', 'the app as it runs, which says nothing of what stood there: the last one stands, as before')
await save({ vals: { Copy: 'three' }, was: { vals: { Copy: ['two'] } } })
check((await work()).vals.Copy, 'three', 'typed over what one saw')
await fill(U.josiah, S.mei, both.id, { Copy: 'his' }, { was: { vals: { Copy: ['three'] } } })
check(await clash({ vals: { Copy: 'hers' }, was: { vals: { Copy: ['three'] } } }), ['PT409', 'Copy: changed meanwhile.', { Copy: 'his' }], 'typed over what one did not see: refused, with what stands there')
check((await work()).vals.Copy, 'his', 'and nothing written')
await save({ vals: { Copy: 'hers' }, was: { vals: { Copy: ['his'] } } })
check((await work()).vals.Copy, 'hers', '…seen now, it is hers to say')
await save({ vals: { Copy: 'hers  ' }, was: { vals: { Copy: ['nothing like it'] } } })
check((await work()).vals.Copy.trim(), 'hers', 'the same words are no clash, whatever was there')
// One window's own saves: an answer that was lost had been kept; what it sent is what it knows.
await save({ vals: { Copy: 'hers a' }, was: { vals: { Copy: ['hers', 'hers  '] } } })
await save({ vals: { Copy: 'hers ab' }, was: { vals: { Copy: ['hers', 'hers a'] } } })
check((await work()).vals.Copy, 'hers ab', 'a window never refuses itself')
// A save that changes nothing.
await fill(U.josiah, S.mei, both.id, { Copy: 'his again' })
await save({ vals: { Copy: 'hers ab', Ready: true }, was: { vals: { Copy: ['hers ab'], Ready: [null] } } })
check((await work()).vals, { Copy: 'his again', Ready: true }, 'typed and taken back: his words stay, and the rest is kept')
// …but what one sent before, sent again over somebody else's words, is something: it is said, never dropped without a word.
check(await clash({ vals: { Copy: 'hers a' }, was: { vals: { Copy: ['hers', 'hers a', 'hers ab'] } } }), ['PT409', 'Copy: changed meanwhile.', { Copy: 'his again' }], 'typed once more after an answer that was lost')
await fill(U.josiah, S.mei, both.id, { Tags: ['A'], Shots: { rows: [['Wide']] } })
check(await clash({ vals: { Tags: ['B'], Shots: { rows: [['Close']] }, Ready: false }, was: { vals: { Tags: [null], Shots: [null], Ready: [true] } } }), ['PT409', 'Tags, Shots: changed meanwhile.', { Tags: ['A'], Shots: { rows: [['Wide']] } }], 'picks and tables too; nothing of the save is written')
check((await work()).vals.Ready, true, '…not even what did not clash')
await save({ vals: { Tags: ['A', 'B'], Shots: { rows: [['Wide'], ['Close']] } }, was: { vals: { Tags: [['A']], Shots: [{ rows: [['Wide']] }] } } })
check([(await work()).vals.Tags, (await work()).vals.Shots.rows], [['A', 'B'], [['Wide'], ['Close']]], 'put together by whoever sees both')
await save({ vals: { Copy: null }, was: { vals: { Copy: ['his again'] } } })
check('Copy' in (await work()).vals, false, 'an answer taken back')
// The notes; links and files, one by one.
await save({ notes: 'mine' })
await fill(U.josiah, S.mei, both.id, {}, { notes: 'his note' })
check(await clash({ notes: 'mine too', was: { notes: ['mine'] } }), ['PT409', 'Notes: changed meanwhile.', { '': 'his note' }], 'notes')
check(await clash({ notes: 'mine too', was: { notes: ['mine', 'mine too'] } }), ['PT409', 'Notes: changed meanwhile.', { '': 'his note' }], '…sent once more too')
await save({ notes: 'mine', was: { notes: ['mine'] } })
check((await work()).notes, 'his note', '…and put back to what it was, his stays')
await save({ links: [{ url: 'https://a.co', label: '' }], was: { links: [] } })
await press(U.josiah, S.mei, 'save', { project: both.id, stage: 0, work: { links: [{ url: 'https://a.co' }, { url: 'https://his.co' }], was: { links: [{ url: 'https://a.co' }] } } })
await save({ links: [{ url: 'https://a.co' }, { url: 'https://b.co' }], was: { links: [{ url: 'https://a.co' }] } })
check((await work()).links.map(l => l.url), ['https://a.co', 'https://b.co', 'https://his.co'], 'a link each, neither taken off')
await save({ links: [{ url: 'https://b.co' }], was: { links: [{ url: 'https://a.co' }, { url: 'https://b.co' }] } })
await save({ links: [{ url: 'https://a.co' }, { url: 'https://c.co' }], was: { links: [{ url: 'https://a.co' }] } })
check((await work()).links.map(l => l.url), ['https://c.co', 'https://b.co', 'https://his.co'], 'one taken off stays off, though another window still shows it')
const file = n => `stage/00000000-0000-4000-8000-0000000000${n}/art${n}.png`
const arrive = async (user, n) => { await asSystem(); await q(`INSERT INTO public.file_objects (bucket_id, name, owner_id, metadata) VALUES ('marketing', $1, $2, '{"size": 9, "mimetype": "image/png"}')`, [file(n), user]) }
await arrive(U.mei, 11)
await arrive(U.josiah, 12)
await arrive(U.mei, 13)
const art = n => ({ path: file(n), name: `art${n}.png`, field: 'Art' })
await save({ files: [art(11)], was: { files: [] } })
await press(U.josiah, S.mei, 'save', { project: both.id, stage: 0, work: { files: [art(11), art(12)], was: { files: [art(11)] } } })
await save({ files: [art(11), art(13)], was: { files: [art(11)] } })
check([(await work()).files.map(f => [f.name, f.by]), await peek1(`SELECT count(*)::int FROM public.file_objects WHERE name LIKE 'stage/%'`)], [[['art11.png', 'Mei'], ['art13.png', 'Mei'], ['art12.png', 'SIA for Mei']], 3],
  'three files from two windows, all there: his is his login’s own, sent up for her')
await as(U.mei, STAFF)
await refuses(PRESS, [S.kai, 'save', '{}'], /managers'/, 'and none of it opens the door to staff')
// A sub-task's form the same.
const bit = (await call('mkt_subtask_add', U.mei, [both.id, 'Caption', S.siti, today, null]))
await call('mkt_subtask_take', U.siti, [bit.subtask, true])
await call('mkt_subtask_save', U.siti, [bit.subtask, JSON.stringify({ notes: 'a' })])
await press(U.josiah, S.siti, 'sub_save', { subtask: bit.subtask, work: { notes: 'b', was: { notes: ['a'] } } })
await as(U.siti, STAFF)
await refuses(`SELECT public.mkt_subtask_save($1, $2::jsonb)`, [bit.subtask, JSON.stringify({ notes: 'c', was: { notes: ['a'] } })], /Notes: changed meanwhile/, 'a sub-task’s form too')


// ── The review of #1386 ───────────────────────────────────────────────────────────────────────────────────────────────────
{
// 1: what comes to whoever it was pressed for is news to them. A yes given for Siti, and the next stage is hers: she was told of neither.
/** By kind: what one press writes has one moment, and no order. */
const rang = async (user, p) => (await bell(user)).filter(n => n.ref === p).map(n => [n.type, n.quiet]).sort(([a], [b]) => a.localeCompare(b))
const hers = await create('Next is hers', [{ name: 'Design', who: S.kai, sla: 1, appr: [S.siti], form: TEXT }, { name: 'Print', who: S.siti, sla: 1, form: TEXT }, { name: 'Fold', who: S.siti, sla: 1, form: TEXT }], BOSS)
const walk = async (whom, p) => { await step(BOSS, whom, 'start', p); await fill(BOSS, whom, p, { Copy: 'x' }); await step(BOSS, whom, 'submit', p) }
await walk(S.kai, hers.id)
await step(BOSS, S.siti, 'approve', hers.id)
check([(await stage(hers.id, 1)).status, await rang(U.siti, hers.id)], ['todo', [['helped', true], ['open', false], ['review', false], ['task', false]]], 'approved for Siti, and Print is hers: her turn, on her phone too, beside the line of what was done for her')
await walk(S.siti, hers.id)
check([(await stage(hers.id, 2)).status, (await rang(U.siti, hers.id)).filter(([t]) => t === 'open').length], ['accepted', 1], 'handed in for her, her own next one is begun already: nothing to tell')
// …a sub-task of hers, on a stage that became hers: sent in for her, it waits for her own look.
const both = await create('Hers both ways', [{ name: 'Design', who: S.ali, sla: 1, form: TEXT }])
await step(BOSS, S.ali, 'start', both.id)
const mine2 = (await press(BOSS, S.ali, 'sub_add', { project: both.id, stage: 0, title: 'Crop', staff: S.siti, due: today })).gave
await call('mkt_stage_reassign', U.josiah, [both.id, 0, S.siti], MANAGER)
await press(BOSS, S.siti, 'sub_start', { subtask: mine2.subtask })
await press(BOSS, S.siti, 'sub_save', { subtask: mine2.subtask, work: { notes: 'v1' } })
await asSystem()
await q('DELETE FROM public.app_notifications')
await press(BOSS, S.siti, 'sub_send', { subtask: mine2.subtask })
check((await bell(U.siti)).map(n => `${n.type}: ${n.title}`).sort(), ['helped: Principal handed in Crop for you', 'subtask: Principal for Siti sent Crop for your review'], 'sent in for her: hers to look at')
await press(BOSS, S.siti, 'sub_approve', { subtask: mine2.subtask, v: 1 })
check((await bell(U.siti)).map(n => n.title).sort(), ['Principal approved Crop for you', 'Principal for Siti sent Crop for your review'], '…approved for her, it wants nothing of her: one line')

// 3, 4: a sub-task's review asks the same word, and says which one of it was looked at.
const split = await create('Sub review', [{ name: 'Design', who: S.mei, sla: 1, form: TEXT }], BOSS)
await step(BOSS, S.mei, 'start', split.id)
const bit = (await press(BOSS, S.mei, 'sub_add', { project: split.id, stage: 0, title: 'Part', staff: S.kai, due: today })).gave.subtask
const sent = async notes => { await press(BOSS, S.kai, 'sub_save', { subtask: bit, work: { notes } }); await press(BOSS, S.kai, 'sub_send', { subtask: bit }) }
await press(BOSS, S.kai, 'sub_start', { subtask: bit })
await sent('v1')
await no(BOSS, S.mei, 'sub_approve', { subtask: bit }, /not what this step takes/, 'which one of it: said', { code: '22023' })
await press(U.josiah, S.mei, 'sub_changes', { subtask: bit, v: 1, reason: 'no' })
await sent('v2')
for (const what of ['sub_approve', 'sub_changes']) await no(U.josiah, S.mei, what, { subtask: bit, v: 1, ...(what === 'sub_changes' ? { reason: 'no' } : {}) }, /^It was sent again meanwhile\. Look at it again\.$/, `${what} from the page of the first, once the second is in`, { code: 'PT409' })
await rule('none')
for (const who of [BOSS, U.josiah]) await no(who, S.mei, 'sub_approve', { subtask: bit, v: 2 }, /This approval is Mei's own/, 'closed: a sub-task’s review too', { code: '42501' })
await rule('others')
await no(BOSS, S.mei, 'sub_approve', { subtask: bit, v: 2 }, /This approval is Mei's own/, 'narrowed: never whoever sent that one in', { code: '42501' })
await press(U.josiah, S.mei, 'sub_changes', { subtask: bit, v: 2, reason: 'no' })
await rule('all')
await sent('v3')
await press(BOSS, S.mei, 'sub_approve', { subtask: bit, v: 3 })
check(await peek1(`SELECT status FROM public.mkt_subtasks WHERE id = $1`, [bit]), 'approved', 'open: whoever sent it in too')

// 5: typed and taken back, where somebody else's words stand by now: the save says whose stand, and what they are.
const back = await create('Put back', [{ name: 'Design', who: S.mei, sla: 1, form: TEXT }], BOSS)
await call('mkt_stage_start', U.mei, [back.id])
await call('mkt_stage_save', U.mei, [back.id, JSON.stringify({ vals: { Copy: 'A' }, notes: 'n' })])
await fill(U.josiah, S.mei, back.id, { Copy: 'B' }, { notes: 'm' })
const put = work => call('mkt_stage_save', U.mei, [back.id, JSON.stringify(work)])
const kept = await put({ vals: { Copy: 'A' }, notes: 'n', was: { vals: { Copy: ['A'] }, notes: ['n'] } })
check([kept.theirs, (await stage(back.id)).work.vals, (await stage(back.id)).work.notes], [{ Copy: 'B', '': 'm' }, { Copy: 'B' }, 'm'], 'put back to what it said before: theirs stand, and are said')
check((await put({ vals: { Copy: 'C' }, was: { vals: { Copy: ['B'] } } })).theirs, undefined, 'what is kept as it was sent has nothing to say')
}

m.done('marketing-help')
await db.close()
