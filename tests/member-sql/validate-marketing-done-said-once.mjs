// Local PostgreSQL regression for 20261228032000 (2026-12-28 — Loo's live test, his B9: "通知里名字写两次"): a task that is finished is told in two lines, and its name stands in one of them.
// Both who its workflow tells and who was asked to be told on the task itself. What he saw is shown first, as production has it. Marketing's migrations run in production's order
// (marketing-db.mjs), then this one, twice. No live I/O.
import { MANAGER, marketingDb, S, STAFF, U } from './marketing-db.mjs'

const MIG = '20261228032000_marketing_done_said_once.sql'
const m = await marketingDb({ before: MIG })
const { q, one, peek, peek1, as, asSystem, check } = m
const md5 = () => peek1(`SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc WHERE oid = 'public.mkt_advance(uuid)'::regprocedure`)
check(await md5(), '9e83881805ef800b72efa6bf46d9dad9', 'mkt_advance(uuid): production’s own')

const CAR = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`)
/** A task of Mei's own, finished by her: Ali is told by its workflow, Siti because she was asked to be. */
async function finished(title) {
  await as(U.josiah, MANAGER)
  const { id, track } = await one(`SELECT public.mkt_task_make($1, 'quick', $2, 'other', '', $3::jsonb)`, [CAR, title, JSON.stringify([{ name: 'Edit', who: S.ali, sla: 1, appr: [], form: [] }, { name: 'Post', who: S.mei, sla: 1, appr: [], form: [] }])])
  await asSystem()
  await q(`UPDATE public.mkt_projects SET finish = '{"notify":["all"],"celebration":"cheers"}', notify_done = ARRAY[$2]::uuid[], owner_staff = $3, cur = 1 WHERE id = $1`, [id, S.siti, S.mei])
  await q(`UPDATE public.mkt_stages SET status = CASE WHEN idx = 0 THEN 'done' ELSE 'accepted' END, accepted_at = now(), started_at = now(), work = '{"notes":"Up"}' WHERE project_id = $1`, [id])
  await as(U.mei, STAFF)
  await one(`SELECT public.mkt_stage_submit($1)`, [id])
  check(await peek1(`SELECT status FROM public.mkt_projects WHERE id = $1`, [id]), 'done', `${title}: finished`)
  return { track, told: await peek(`SELECT u.name AS who, n.title, n.body FROM public.app_notifications n JOIN public.users u ON u.id = n.user_id WHERE n.ref_id = $1 AND n.data ->> 'type' = 'done' ORDER BY 1`, [id]) }
}
const before = await finished('Reel sofa swap')
check(before.told, ['Ali', 'Siti'].map(who => ({ who, title: '🏁 Done: Reel sofa swap', body: `${before.track} · Reel sofa swap` })), 'its name twice: what he saw')

await asSystem()
await m.run(MIG)
const once = await md5()
await m.run(MIG)
check(await md5(), once, 'run again: nothing')
const after = await finished('Poster')
check(after.told, ['Ali', 'Siti'].map(who => ({ who, title: '🏁 Done', body: `${after.track} · Poster` })), 'what happened, and under it which task')
check(await peek1(`SELECT e.data ->> 'told' FROM public.mkt_events e JOIN public.mkt_projects p ON p.id = e.project_id WHERE p.track_id = $1 AND e.action = 'closed'`, [after.track]), '2', 'the trail counts them as before')

m.done('Marketing: a finished task is named once')
