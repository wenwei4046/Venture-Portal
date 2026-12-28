// Local PostgreSQL regression for 20261228040000 (2026-12-28 — Loo's live test, the end of his A1): the two tasks moved before there was one due day say their last stage's day, and nothing
// else is touched. What production keeps is made first: a copy of the day left behind. Marketing's migrations run in production's order (marketing-db.mjs), then this one, twice. No live I/O.
import { MANAGER, marketingDb, S, U } from './marketing-db.mjs'

const MIG = '20261228040000_marketing_two_old_due_days.sql'
const m = await marketingDb({ before: MIG })
const { q, one, peek, peek1, as, asSystem, check } = m

const CAR = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`)
/** A task as production has it: its number, the day its last stage is due, and the day it says itself. */
async function kept(track, stage, says) {
  await as(U.josiah, MANAGER)
  const { id } = await one(`SELECT public.mkt_task_make($1, 'quick', $2, 'other', '', $3::jsonb)`, [CAR, track, JSON.stringify([{ name: 'Script', who: S.mei, sla: 1, appr: [], form: [] }, { name: 'Edit', who: S.ali, sla: 1, appr: [], form: [] }])])
  await asSystem()
  await q(`UPDATE public.mkt_projects SET track_id = $2 WHERE id = $1`, [id, track])
  await q(`UPDATE public.mkt_stages SET due_on = $2::date - 1 + idx WHERE project_id = $1`, [id, stage])
  await q(`UPDATE public.mkt_projects SET due_on = $2 WHERE id = $1`, [id, says])
  return id
}
const says = () => peek(`SELECT p.track_id AS task, p.due_on::text AS due, (SELECT max(s.due_on)::text FROM public.mkt_stages s WHERE s.project_id = p.id) AS stage FROM public.mkt_projects p ORDER BY 1`)
/** Everything the two keep but the day itself: who, when, the history and what was told. */
const rest = () => peek(`SELECT (to_jsonb(p) - 'due_on')::text AS p, (SELECT count(*)::int FROM public.mkt_events e WHERE e.project_id = p.id) AS events, (SELECT count(*)::int FROM public.app_notifications n WHERE n.ref_id = p.id::text) AS told
                            FROM public.mkt_projects p ORDER BY p.track_id`)

await kept('TSK-CAR-2612-004', '2027-01-04', '2027-01-01')
const five = await kept('TSK-CAR-2612-005', '2026-12-30', '2026-12-29')
await kept('TSK-CAR-2612-006', '2026-12-31', '2026-12-29')
await kept('TSK-CAR-2612-007', '2027-01-04', '2027-01-04')
const was = await rest()
check(await says(), [
  { task: 'TSK-CAR-2612-004', due: '2027-01-01', stage: '2027-01-04' }, { task: 'TSK-CAR-2612-005', due: '2026-12-29', stage: '2026-12-30' },
  { task: 'TSK-CAR-2612-006', due: '2026-12-29', stage: '2026-12-31' }, { task: 'TSK-CAR-2612-007', due: '2027-01-04', stage: '2027-01-04' },
], 'before: what he was shown, one that was not on his list, one that was right')

await m.run(MIG)
const RIGHT = [
  { task: 'TSK-CAR-2612-004', due: '2027-01-04', stage: '2027-01-04' }, { task: 'TSK-CAR-2612-005', due: '2026-12-30', stage: '2026-12-30' },
  { task: 'TSK-CAR-2612-006', due: '2026-12-29', stage: '2026-12-31' }, { task: 'TSK-CAR-2612-007', due: '2027-01-04', stage: '2027-01-04' },
]
check(await says(), RIGHT, 'the two he said yes to, and no other')
check(await rest(), was, 'nothing else of them: no line in the history, nobody told')
await m.run(MIG)
check(await says(), RIGHT, 'run again: nothing')

// Moved since he was shown: it follows its stage by itself, and this leaves it alone — also back on the very day it said before.
await asSystem()
await q(`UPDATE public.mkt_stages SET due_on = due_on - 1 WHERE project_id = $1`, [five])
await m.run(MIG)
check((await says()).find(t => t.task === 'TSK-CAR-2612-005'), { task: 'TSK-CAR-2612-005', due: '2026-12-29', stage: '2026-12-29' }, 'moved since: its own day stays')

m.done('Marketing: the two tasks moved before there was one due day')
