// Local PostgreSQL regression for 20261231060000 (2026-12-31 — the user: "yes, let everyone assign the whole stage too"): whoever has a stage passes it on themselves;
// nobody else's, and not while it waits for its yes; a manager as before. Marketing's migrations run in production's order, then this one, twice. No live I/O.
import { MANAGER, marketingDb, S, STAFF, U, VIEW } from './marketing-db.mjs'

const MIG = '20261231060000_marketing_own_stage_passed_on.sql'
const m = await marketingDb({ before: MIG })
const { q, one, peek1, as, asSystem, check, refuses } = m
await asSystem()
await q('ALTER TABLE public.app_notifications ADD COLUMN IF NOT EXISTS push_taken_at timestamptz, ADD COLUMN IF NOT EXISTS pushed_at timestamptz')
const md5 = () => peek1(`SELECT md5(replace(prosrc, chr(13), '')) FROM pg_proc WHERE proname = 'mkt_stage_reassign'`)
check(await md5(), 'ac0d3cfc116f73281a2be09d63ab4a72', 'the body it changes is production’s')
await m.run(MIG)
const once = await md5()
await m.run(MIG)
check(await md5(), once, 'run again: nothing')

const CAR = await peek1(`SELECT id FROM public.mkt_subsidiaries WHERE code = 'CAR'`)
await as(U.josiah, MANAGER)
const t = await one(`SELECT public.mkt_task_create($1, 'quick', 'Raya', 'social', '', $2::jsonb, NULL)`, [CAR, JSON.stringify([{ name: 'Draft', who: S.mei, sla: 1 }, { name: 'Check', who: S.ali, sla: 1 }, { name: 'Post', who: S.mei, sla: 1 }])])
const PASS = 'SELECT public.mkt_stage_reassign($1, $2, $3)'
const who = idx => peek1(`SELECT jsonb_build_array(owner_staff, status) FROM public.mkt_stages WHERE project_id = $1 AND idx = $2`, [t.id, idx])
await as(U.mei, STAFF)
await refuses(PASS, [t.id, 1, S.siti], /Only whoever has this stage/, 'a colleague’s is not hers to give')
await q(PASS, [t.id, 2, S.ali])
check(await who(2), [S.ali, 'planned'], 'her own to come: given, and still to come')
await refuses(PASS, [t.id, 2, S.mei], /Only whoever has this stage/, 'given, it is not hers to take back')
await q(PASS, [t.id, 0, S.siti])
check(await who(0), [S.siti, 'todo'], 'the one in hand: the new person accepts it')
check(await peek1(`SELECT count(*)::int FROM public.app_notifications WHERE user_id = $1 AND title LIKE 'Your turn: Draft%'`, [U.siti]), 1, 'and is told')
await as(U.siti, VIEW)
await refuses(PASS, [t.id, 0, S.mei], /not open to your account/, 'whoever may only look passes nothing on')
await asSystem()
await q(`UPDATE public.mkt_stages SET status = 'review' WHERE project_id = $1 AND idx = 0`, [t.id])
await as(U.siti, STAFF)
await refuses(PASS, [t.id, 0, S.mei], /waits for its approval/, 'handed in, it stays')
await as(U.josiah, MANAGER)
await q(PASS, [t.id, 1, S.mei])
check(await who(1), [S.mei, 'planned'], 'a manager passes on anybody’s')
m.done('marketing own stage')
