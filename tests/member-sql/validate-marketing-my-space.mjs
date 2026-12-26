// Local PostgreSQL regression for 20261227020000 (2026-12-27 — Marketing View v2, PR 3: My Space by status and by week):
// what the board does not say about one person's work, and whose may be opened; Nudge for whoever waits, a sub-task's too;
// the menu's count is the Assigned lane's; a sub-task passed on is new to its person. Marketing's migrations run in
// production's order (marketing-db.mjs), then this one, twice. No live I/O.
import { id, MAKER, MANAGER, marketingDb, S, STAFF, U, VIEW } from './marketing-db.mjs'

const m = await marketingDb({ until: '20261227010000' })
const { q, one, peek, peek1, as, asSystem, check, refuses } = m

// ── It starts from production's bodies (md5(prosrc) without \r, read 2026-12-27) ────────────────────────────────────
const PRODUCTION = {
  'mkt_nudge(uuid)': 'e09e853007c9a41002d50c96b478ad6d', 'mkt_shell()': 'e0054e5b97c13a4773594cb5d2e7b843',
  'mkt_board_rows(date,date)': '769e101f225a57ef948293bb230302b7', 'mkt_project_rows(text)': '73fff4df2d2d41e249a8f0ae8c0eb695',
}
for (const [fn, md5] of Object.entries(PRODUCTION)) {
  check(await peek1(`SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc WHERE oid = $1::regprocedure`, [`public.${fn}`]), md5, `${fn}: production's own`)
}

const MIG = '20261227020000_marketing_my_space.sql'
await asSystem()
await m.run(MIG)
await m.run(MIG)

const CAR = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`)
const today = await peek1(`SELECT (now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date::text`)
const create = async (title, stages, who = U.josiah, actions = MANAGER) => {
  await as(who, actions)
  return one(`SELECT public.mkt_task_create($1, 'quick', $2, 'social', 'A brief', $3::jsonb, NULL)`, [CAR, title, JSON.stringify(stages)])
}
const no = async (user, text, params, pattern, what, actions = STAFF) => { await as(user, actions); await refuses(text, params, pattern, what) }
const call = (fn, user, params, actions = STAFF) => as(user, actions).then(() => one(`SELECT public.${fn}(${params.map((_, i) => `$${i + 1}`).join(', ')})`, params))
const accept = (user, p) => call('mkt_stage_accept', user, [p])
const start = (user, p) => call('mkt_stage_start', user, [p])
const save = (user, p, work) => call('mkt_stage_save', user, [p, JSON.stringify(work)])
const send = (user, p) => call('mkt_stage_submit', user, [p])
const decide = (user, p, yes, why = null) => call('mkt_stage_decide', user, [p, yes, why])
const pass = (p, idx, staff) => call('mkt_stage_reassign', U.josiah, [p, idx, staff], MANAGER)
const space = (user, staff = null, from = null, actions = STAFF) => call('mkt_space_work', user, [staff, from], actions)
const count = async (user, actions = STAFF) => { await as(user, actions); return (await one(`SELECT public.mkt_shell()`)).counts.myspace }
const trail = p => peek(`SELECT action, stage_idx AS i, actor_name AS who, from_to, data FROM public.mkt_events WHERE project_id = $1 ORDER BY id`, [p])
const bells = user => peek(`SELECT title, body, ref_id, data ->> 'type' AS type FROM public.app_notifications WHERE user_id = $1 AND data ->> 'type' = 'nudge' ORDER BY created_at, id`, [user])

// ── Whose space ─────────────────────────────────────────────────────────────────────────────────────────────────────
await no(U.mei, `SELECT public.mkt_space_work()`, [], /not open to your account/, 'Marketing · View', [])
check((await space(U.mei, null, null, VIEW)).staff, S.mei, 'one’s own')
check((await space(U.mei, S.mei)).staff, S.mei, '…named or not')
await no(U.mei, `SELECT public.mkt_space_work($1)`, [S.ali], /Somebody else's space is the managers' to open/, 'staff: their own alone')
check((await space(U.josiah, S.ali, null, MANAGER)).staff, S.ali, 'a manager: anybody’s on the team')
check([await space(U.josiah, S.lee, null, MANAGER), await space(U.josiah, id(999), null, MANAGER)], [null, null], 'nobody who is not on it')
check((await space(U.boss, null, null, MANAGER)).staff, S.ali, 'the shared login opens on the first of the team')
check((await space(U.boss, null, null, VIEW)).staff, null, '…unless it manages nothing: it is nobody')
check((await space(U.lee, null, null, VIEW)).staff, S.lee, 'somebody who only reads, off the team: their own')

// ── What they had a hand in; what they have now ─────────────────────────────────────────────────────────────────────
const t1 = await create('CNY reels', [
  { name: 'Script', who: S.mei, sla: 2, appr: [S.josiah], form: [{ label: 'Hook', type: 'Text' }, { label: 'Script doc', type: 'File' }] },
  { name: 'Shoot', who: S.ali, sla: 1, form: [{ label: 'Footage', type: 'Text' }] },
  { name: 'Post', who: S.mei, sla: 1, form: [{ label: 'Post link', type: 'Text' }] },
], U.siti, MAKER)
const partsOf = async (user, staff = null, from = null, actions = STAFF) => (await space(user, staff, from, actions)).parts
const handOf = async (user, key, staff = null, actions = STAFF) => (await space(user, staff, null, actions)).hands.find(h => h.key === key)
check([await partsOf(U.siti), await partsOf(U.mei), await partsOf(U.josiah)], [[t1.id], [], []], 'whoever opened it; nobody who has only been given it')
check(await handOf(U.mei, t1.id), { key: t1.id, missing: ['Hook', 'Script doc'], open: 0, from: null }, 'in her hands: what is asked for')
check(await handOf(U.ali, t1.id), undefined, 'not in Ali’s: his stage has not come')
await accept(U.mei, t1.id)
check(await partsOf(U.mei), [t1.id], 'accepted: a part of hers')
await start(U.mei, t1.id)
await save(U.mei, t1.id, { vals: { Hook: 'Old sofa out' } })
const sub = await call('mkt_subtask_add', U.mei, [t1.id, 'Script doc', S.ali, today, 'Script doc'])
check([(await handOf(U.mei, t1.id)).missing, (await handOf(U.mei, t1.id)).open], [['Script doc'], 1], 'what is with somebody else still has to come back')
check(await handOf(U.ali, sub.subtask), { key: sub.subtask, missing: ['Script doc'], open: 0, from: null }, 'a sub-task is in its person’s hands by itself')
check([await partsOf(U.ali), (await partsOf(U.mei)).sort()], [[], [t1.id, sub.subtask].sort()], 'its line is the sub-task’s: whoever gave it has a part in that too')
await call('mkt_subtask_take', U.ali, [sub.subtask, true])
check(await partsOf(U.ali), [sub.subtask], 'taken: Ali’s part is the sub-task, not its task')

// ── The menu's count: the Assigned lane ─────────────────────────────────────────────────────────────────────────────
// Counted off the board as the page does (lib/marketing/space-lanes.ts): a stage or a sub-task given and not accepted.
const assigned = async (user, me) => {
  await as(user, STAFF)
  const b = await one(`SELECT public.mkt_board()`)
  const on = new Map(b.projects.filter(p => p.status === 'active' && !(p.kind === 'recurring' && !p.series) && !(p.startsOn && p.startsOn > b.today)).map(p => [p.id, p]))
  const now = new Map(b.stages.filter(s => on.get(s.project)?.cur === s.idx).map(s => [s.project, s]))
  return [...now.values()].filter(s => s.owner === me && s.status === 'todo').length
    + b.subtasks.filter(t => t.assignee === me && t.status === 'todo' && now.get(t.project)?.idx === t.stage && ['todo', 'accepted', 'changes'].includes(now.get(t.project).status)).length
}
const t2 = await create('Raya banner', [{ name: 'Design', who: S.mei, sla: 1 }, { name: 'Print', who: S.ali, sla: 1 }])
check([await count(U.mei), await assigned(U.mei, S.mei)], [1, 1], 'Mei: the banner; the reels she began is not in it')
await accept(U.mei, t2.id)
check([await count(U.mei), await assigned(U.mei, S.mei)], [0, 0], 'accepted: out of it')
const extra = await call('mkt_subtask_add', U.mei, [t2.id, 'Cut-outs', S.siti, today, null])
check([await count(U.siti), await assigned(U.siti, S.siti)], [1, 1], 'a sub-task given to Siti')
await as(U.siti, STAFF)
const mine = (await one(`SELECT public.mkt_shell()`)).subs.find(x => x.code === 'CAR').count
check(mine, 1, 'her companies count what is on her plate, as before')
await call('mkt_subtask_take', U.siti, [extra.subtask, false])
await as(U.siti, STAFF)
const shell = await one(`SELECT public.mkt_shell()`)
check([shell.counts.myspace, shell.subs.find(x => x.code === 'CAR').count, shell.counts.calendar], [0, 1, 1], '…accepted: no longer new, still on her plate and due today')
await call('mkt_subtask_deliver', U.ali, [sub.subtask]).then(() => { throw new Error('nothing to send yet') }, () => undefined)

// …whoever has its stage by now: the lane shows both.
const own = await create('Handed over', [{ name: 'Edit', who: S.mei, sla: 1 }])
await accept(U.mei, own.id)
await call('mkt_subtask_add', U.mei, [own.id, 'Captions', S.siti, today, null])
const before = await count(U.siti)
await pass(own.id, 0, S.siti)
check([await count(U.siti), await assigned(U.siti, S.siti)], [before + 1, before + 1], 'the stage too, now')
await accept(U.siti, own.id)
check([await count(U.siti), await assigned(U.siti, S.siti)], [before, before], 'accepted: her sub-task on her own stage still waits')
await as(U.josiah, MANAGER)
await one(`SELECT public.mkt_project_delete($1)`, [own.id])
check([await count(U.siti), await assigned(U.siti, S.siti)], [before - 1, before - 1], 'deleted: neither')

// ── A sub-task passed on is new to its person ───────────────────────────────────────────────────────────────────────
const given = async () => { await as(U.mei, VIEW); return (await one(`SELECT public.mkt_board()`)).subtasks.find(x => x.id === extra.subtask) }
check((await given()).givenAt, null, 'given once: the day it was made')
await asSystem()
await q(`UPDATE public.mkt_subtasks SET created_at = now() - interval '3 days' WHERE id = $1`, [extra.subtask])
await call('mkt_subtask_change', U.mei, [extra.subtask, S.ali, null, null])
const moved = await given()
check([moved.assignee, moved.status, Date.now() - Date.parse(moved.givenAt) < 6e4, Date.now() - Date.parse(moved.createdAt) > 2 * 864e5], [S.ali, 'todo', true, true], 'passed on: when it came to Ali')
await as(U.mei, VIEW)
check((await one(`SELECT public.mkt_project($1)`, [t2.track])).subtasks[0].givenAt, moved.givenAt, 'the page says the same')
check((await handOf(U.ali, extra.subtask)).from, { staff: S.mei, name: 'Mei' }, 'and from whom')
await call('mkt_replace_person', U.josiah, [S.ali, S.siti, [`sub:${extra.subtask}`], 'On leave'], MANAGER)
check([(await given()).assignee, (await given()).givenAt >= moved.givenAt], [S.siti, true], 'a person replaced: when it came to Siti')

// ── Nudge: whoever waits ────────────────────────────────────────────────────────────────────────────────────────────
const nudge = (user, p, actions = STAFF) => call('mkt_nudge', user, [p], actions)
const nudgeNo = (user, p, pattern, what, actions = STAFF) => no(user, `SELECT public.mkt_nudge($1)`, [p], pattern, what, actions)
const t3 = await create('Fair booth', [
  { name: 'Brief', who: S.ali, sla: 1 }, { name: 'Design', who: S.mei, sla: 1, appr: [S.josiah] }, { name: 'Print', who: S.siti, sla: 1 },
], U.josiah, MANAGER)
await nudgeNo(U.ali, t3.id, /It waits for you/, 'nobody nudges themselves')
await nudgeNo(U.siti, t3.id, /not open to your account/, 'Marketing · Edit', VIEW)
check(await nudge(U.siti, t3.id), { id: t3.id, who: 'Ali', already: false }, 'whoever does a later stage')
check(await bells(U.ali), [{ title: 'Siti nudged you: Brief', body: `${t3.track} · Fair booth`, ref_id: t3.id, type: 'nudge' }], 'Ali is told by whom')
check([await nudge(U.mei, t3.id), (await bells(U.ali)).length, (await trail(t3.id)).filter(e => e.action === 'nudged').length], [{ id: t3.id, who: 'Ali', already: true }, 1, 1],
  'once an hour, whoever rings: one notice, one line on the trail')
await asSystem()
await q(`UPDATE public.app_notifications SET created_at = created_at - interval '61 minutes' WHERE data ->> 'type' = 'nudge'`)
check((await nudge(U.mei, t3.id)).already, false, 'an hour later it rings again')
check((await space(U.siti)).nudges.map(n => [n.key, n.by, n.to]), [[t3.id, 'Mei', 'Ali']], 'the last of them, on the task')
await start(U.ali, t3.id)
await save(U.ali, t3.id, { notes: 'done' })
await send(U.ali, t3.id)
check((await space(U.siti)).nudges, [], 'none once it moved on')
await nudgeNo(U.ali, t3.id, /Only whoever waits for it, or Marketing's managers/, 'his part is over: he waits for nothing')
check((await nudge(U.josiah, t3.id)).who, 'Mei', 'whoever opened it, and says yes later')
await start(U.mei, t3.id)
await save(U.mei, t3.id, { notes: 'v1' })
await send(U.mei, t3.id)
check((await nudge(U.mei, t3.id)).who, 'SIA', 'what she handed in waits for his yes: she nudges him')
await nudgeNo(U.josiah, t3.id, /It waits for you/, 'it waits for his own yes', MANAGER)
check((await trail(t3.id)).at(-1), { action: 'nudged', i: 1, who: 'Mei', from_to: 'SIA', data: null }, 'the stage, by whom, whom')
const quiet = await create('Not theirs', [{ name: 'Edit', who: S.mei, sla: 1 }])
await nudgeNo(U.siti, quiet.id, /Only whoever waits for it/, 'nobody who has no part in it')
check((await nudge(U.boss, quiet.id, MANAGER)).who, 'Mei', 'a manager: any')
// Two on one level: the one who has said yes waits for the other only with something else of theirs to come.
const both = await create('Two yeses', [{ name: 'Edit', who: S.mei, sla: 1, appr: [{ ids: [S.josiah, S.siti], rule: 'all' }] }])
await start(U.mei, both.id)
await save(U.mei, both.id, { notes: 'x' })
await send(U.mei, both.id)
await decide(U.siti, both.id, true)
await nudgeNo(U.siti, both.id, /Only whoever waits/, 'she said yes: nothing of hers is to come')
check((await nudge(U.mei, both.id)).who, 'SIA', 'Mei waits for the other')

// A nudge is whoever's it was: answered, or somebody else's by now, the bell rings again.
const bellOf = async key => (await space(U.mei)).nudges.filter(n => n.key === key).map(n => n.to)
const swap = (p, level, from, to) => call('mkt_approver_reassign', U.josiah, [p, 0, level, from, to, 'On leave'], MANAGER)
const two = await create('Two levels', [{ name: 'Edit', who: S.mei, sla: 1, appr: [S.siti, S.josiah] }])
await start(U.mei, two.id)
await save(U.mei, two.id, { notes: 'x' })
await send(U.mei, two.id)
check([(await nudge(U.mei, two.id)).who, await bellOf(two.id)], ['Siti', ['Siti']], 'the first of two')
await decide(U.siti, two.id, true)
check(await bellOf(two.id), [], 'she said yes: whoever is next was never nudged')
check([(await nudge(U.mei, two.id)).who, await bellOf(two.id)], ['SIA', ['SIA']], '…so he is')
await swap(two.id, 1, S.josiah, S.ali)
check([await bellOf(two.id), (await nudge(U.mei, two.id)).who], [[], 'Ali'], 'another says yes in his place: nor was he')
await decide(U.ali, two.id, false, 'Bigger')
check([await bellOf(two.id), (await handOf(U.mei, two.id)).from], [[], null], 'sent back: hers again, and nobody passed it on')
const swapped = await create('Who says yes', [{ name: 'Edit', who: S.mei, sla: 1, appr: [S.josiah] }])
await swap(swapped.id, 0, S.josiah, S.siti)
check((await handOf(U.mei, swapped.id)).from, null, 'another approver on it: it came from nobody new')
await pass(swapped.id, 0, S.ali)
check((await handOf(U.ali, swapped.id)).from, { staff: S.josiah, name: 'SIA' }, 'passed on: from whoever did')

// ── …and a sub-task's ───────────────────────────────────────────────────────────────────────────────────────────────
const nudgeSub = (user, s, actions = STAFF) => call('mkt_subtask_nudge', user, [s], actions)
const nudgeSubNo = (user, s, pattern, what, actions = STAFF) => no(user, `SELECT public.mkt_subtask_nudge($1)`, [s], pattern, what, actions)
await nudgeSubNo(U.mei, id(998), /not there/, 'one that is there')
await nudgeSubNo(U.mei, sub.subtask, /not open to your account/, 'Marketing · Edit', VIEW)
await nudgeSubNo(U.ali, sub.subtask, /It waits for you/, 'Ali has it')
await nudgeSubNo(U.siti, sub.subtask, /Only whoever waits for it/, 'nobody but whoever gave it, or a manager')
check(await nudgeSub(U.mei, sub.subtask), { id: t1.id, who: 'Ali', already: false }, 'whoever gave it')
check((await bells(U.ali)).at(-1), { title: 'Mei nudged you: Script doc', body: `${t1.track}-S1 · CNY reels`, ref_id: `${t1.track}-S1`, type: 'nudge' }, 'its notice opens the sub-task')
check([(await nudgeSub(U.josiah, sub.subtask, MANAGER)).already, (await nudge(U.siti, t1.id)).who], [true, 'Mei'], 'once an hour; its task is nudged by itself')
check((await trail(t1.id)).filter(e => e.action === 'nudged').map(e => [e.who, e.from_to, e.data?.code ?? null]), [['Mei', 'Ali', `${t1.track}-S1`], ['Siti', 'Mei', null]], 'each on the trail, the sub-task’s with its ID')
check((await space(U.mei)).nudges.filter(n => [t1.id, sub.subtask].includes(n.key)).map(n => [n.key, n.by]).sort(), [[t1.id, 'Siti'], [sub.subtask, 'Mei']].sort(), 'each its own bell')
await as(U.ali, STAFF)
await q(`INSERT INTO public.file_objects (bucket_id, name, metadata) VALUES ('marketing', $1, '{"size":2048,"mimetype":"application/pdf"}')`, [`subtask/${id(5001)}/Script.pdf`])
await call('mkt_subtask_save', U.ali, [sub.subtask, JSON.stringify({ files: [{ path: `subtask/${id(5001)}/Script.pdf`, name: 'Script.pdf', field: 'Script doc' }] })])
check((await handOf(U.ali, sub.subtask)).missing, [], 'filled in: it may be handed on')
await call('mkt_subtask_deliver', U.ali, [sub.subtask])
check([await handOf(U.ali, sub.subtask), (await handOf(U.mei, t1.id)).open], [undefined, 1], 'sent: out of his hands, still open for Mei')
await nudgeSubNo(U.mei, sub.subtask, /It waits for you/, 'it waits for her yes')
check((await nudgeSub(U.ali, sub.subtask)).who, 'Mei', 'and its person nudges whoever says yes')
await call('mkt_subtask_review', U.mei, [sub.subtask, true, null])
await nudgeSubNo(U.ali, sub.subtask, /not in anybody's hands/, 'approved: nobody to nudge')
check([(await handOf(U.mei, t1.id)).missing, (await handOf(U.mei, t1.id)).open], [[], 0], 'its answer is in the field: Mei hands her stage on')

// ── Passed on; done; what is left out ───────────────────────────────────────────────────────────────────────────────
await pass(t1.id, 0, S.siti)
check([(await handOf(U.siti, t1.id)).from, await count(U.siti)], [{ staff: S.josiah, name: 'SIA' }, await assigned(U.siti, S.siti)], 'who passed it to her; she has to accept it')
check((await partsOf(U.josiah)).includes(t1.id), true, 'passing it on is a part of his')
await accept(U.siti, t2.id).then(() => { throw new Error('not hers') }, () => undefined)
await call('mkt_subtask_remove', U.mei, [extra.subtask])
await start(U.mei, t2.id)
await save(U.mei, t2.id, { notes: 'v1' })
await send(U.mei, t2.id)
check((await handOf(U.ali, t2.id)).from, null, 'come from the stage before: nobody passed it on')
await start(U.ali, t2.id)
await save(U.ali, t2.id, { notes: 'printed' })
await send(U.ali, t2.id)
const day = n => peek1(`SELECT ((now() AT TIME ZONE 'Asia/Kuala_Lumpur')::date + $1::int)::text`, [n])
check([(await partsOf(U.mei, null, today)).includes(t2.id), (await partsOf(U.mei, null, await day(1))).includes(t2.id)], [true, false], 'finished: from the day asked')
await as(U.josiah, MANAGER)
await one(`SELECT public.mkt_project_delete($1)`, [quiet.id])
check([(await partsOf(U.josiah)).includes(quiet.id), (await space(U.mei)).hands.some(h => h.key === quiet.id)], [false, false], 'deleted: nobody’s')
check((await space(U.josiah, S.kai, null, MANAGER)).parts, [], 'somebody without a login did nothing here')

// ── A step is for the stage that was seen ───────────────────────────────────────────────────────────────────────────
const step = (user, p, ...at) => call('mkt_stage_step', user, [p, ...at])
const stepNo = (user, p, at, pattern, what, actions = STAFF) => no(user, `SELECT public.mkt_stage_step($1, ${at.map((_, i) => `$${i + 2}`).join(', ')})`, [p, ...at], pattern, what, actions)
const GONE = /That stage was handed on\. Look at it again\./
const steps = await create('Steps', [{ name: 'Draft', who: S.mei, sla: 1, appr: [S.siti, S.josiah] }, { name: 'Post', who: S.mei, sla: 1 }])
await stepNo(U.mei, steps.id, ['accept', 1, 0], GONE, 'the next stage is not in hand yet')
await stepNo(U.ali, steps.id, ['accept', 0, 0], /This stage is not yours/, 'who may is the step’s own to say')
await stepNo(U.mei, steps.id, ['accept', 0, 0], /not open to your account/, 'Marketing · Edit, or Approve', VIEW)
await stepNo(U.mei, steps.id, ['fly', 0, 0], /There is no such step/, 'one of the five')
await step(U.mei, steps.id, 'accept', 0, 0)
await step(U.mei, steps.id, 'start', 0, 0)
await save(U.mei, steps.id, { notes: 'v1' })
await step(U.mei, steps.id, 'submit', 0, 0)
await stepNo(U.mei, steps.id, ['submit', 0, 0], GONE, 'sent already: the card from before sends nothing')
await stepNo(U.siti, steps.id, ['approve', 0, 0, 0], GONE, 'a yes is for the version that was seen')
await step(U.siti, steps.id, 'approve', 0, 1, 0)
await stepNo(U.josiah, steps.id, ['approve', 0, 1, 0], GONE, '…and for the approval it waited for')
await step(U.josiah, steps.id, 'changes', 0, 1, 1, null, 'Bigger')
await save(U.mei, steps.id, { notes: 'v2' })
await step(U.mei, steps.id, 'submit', 0, 1)
await step(U.siti, steps.id, 'approve', 0, 2, 0)
await step(U.josiah, steps.id, 'approve', 0, 2, 1)
await stepNo(U.mei, steps.id, ['submit', 0, 2], GONE, 'the task went on: nothing of the next stage is handed in by an old card')
await save(U.mei, steps.id, { notes: 'posted' })
await step(U.mei, steps.id, 'submit', 1, 0)
check((await trail(steps.id)).map(e => e.action).filter(a => !['opened', 'started', 'closed'].includes(a)), ['created', 'accepted', 'submitted', 'approved', 'changes', 'submitted', 'approved', 'approved', 'completed'], 'each step once')
await refuses(`DO $$ BEGIN PERFORM public.mkt_stage_step('${t1.id}', 'accept', 7, 0); EXCEPTION WHEN SQLSTATE 'PT409' THEN RAISE EXCEPTION 'said as PT409'; END $$`, [], /said as PT409/, 'a conflict is never one PostgREST tries again')

// ── Who may call what ───────────────────────────────────────────────────────────────────────────────────────────────
for (const fn of ['mkt_space_work(uuid,date)', 'mkt_subtask_nudge(uuid)', 'mkt_nudge(uuid)', 'mkt_shell()', 'mkt_stage_step(uuid,text,integer,integer,integer,uuid,text)']) {
  check([await peek1(`SELECT has_function_privilege('anon', 'public.${fn}', 'EXECUTE')`), await peek1(`SELECT has_function_privilege('authenticated', 'public.${fn}', 'EXECUTE')`)], [false, true], `${fn}: signed in only`)
}
check([await peek1(`SELECT has_function_privilege('anon', 'public.mkt_waits_on(uuid,uuid)', 'EXECUTE')`), await peek1(`SELECT has_function_privilege('authenticated', 'public.mkt_waits_on(uuid,uuid)', 'EXECUTE')`)],
  [false, false], 'mkt_waits_on: only the functions call it')
check(await peek1(`SELECT count(*)::int FROM pg_proc WHERE proname IN ('mkt_space_work', 'mkt_subtask_nudge', 'mkt_waits_on', 'mkt_stage_step') AND prosecdef AND proconfig @> ARRAY['search_path=public']`), 4, 'as their owner, on their own path')

m.done('validate-marketing-my-space')
