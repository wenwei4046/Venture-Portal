# Second look at #1384 (Tracking) — tip 70043344f

Verdict: 1 to 6 hold. Nothing blocks going live. Seven new findings, none of which loses data, opens access or stops anybody's work. The first two are holes left beside findings 2–4; the third belongs to the minutes PR (#1377).

M1 = `supabase/migrations/20261227200100_marketing_late_by_own_days.sql`, M2 = `20261227200200_marketing_who_has_left.sql`.
Ran: `validate-marketing-left` 55, `-late` 351, `-tracking` 195 checks, all pass; 10 vitest files (tracking, stand, move, task-doc, the tracking components, TaskPage, the connector's marketing tools, Reactivate, office clock, conflict errcode), 234 tests, pass; three probes (at the end). NOT run: the whole vitest, `next build`, any page in a browser, the PR's migrations in another order with the siblings'.

## A. Findings 1 to 6

1. **Holds.** Counted by hand through `mkt_tracking` and `figOf`/`heroOf` (probe P1). Ali's first stage is due 15 Dec, passed to Mei on the 17th; Mei's own day becomes the 18th and it is handed in that day. The database: Ali `[plan 0, days 5, …, good 0, timed 1]`, Mei `[1, 5, …, good 1, timed 1]`, `began` names Mei alone. The page: team On time 50 % (1 of 2 jobs), Ali 0 % (0 of 1 job), Mei 100 %; Ali's productivity "–", and not in the team's working days (5, not 10). Whoever has nothing at all (Siti, Kai): "–" on all three. Asked once to change something and never finished: First-time OK "–", with "0 of 1 job" beside it.
2. **Holds.** Once a series and person (the notice itself is the memory, `p_once`), when a run is made and when one opens; no second one over later sweeps and top-ups; nothing on the last day itself.
3. **Holds for what the review named**: a stage that opens, a stage sent back, a yes only they can give. Told: whoever is on Marketing's roster, has an active login and holds Marketing · Manage — their own cell first (a removed one counts as none), else their title's template; no title is asked. So a manager who has left is not told, nor is the person who left; somebody whose last day is still to come is told as before, and nobody else. An "any" approval with somebody still here tells nobody extra. Whoever pressed is told too, on purpose. On production two people qualify today (manager and assistant manager, both with a login). Nobody holding Manage: silence (P5) — new finding 6. What it does not reach: new findings 1 and 2.
4. **Holds.** A hand-in can no longer be blocked by the list: with nobody left of it the stage opens with nobody on it, and the managers are told. A stale pick is refused by name (22023); a manager who picked first wins (the project's row is locked, `v_next.owner_staff` is no longer NULL, the stale pick is ignored — P10). A stage handed on meanwhile is PT409 (`mkt_stage_step`). No 40001 anywhere. My Space and the task page send no pick when none is offered, so the button works. Two edges: new findings 4 and 5.
5. **Holds.** Same gate, asked first (`requireActionOn('/team/people/[id]', 'team', 'edit')`); only `resignation_date`, only where it is before the office's today; today's or a coming one stays; Deactivate does not touch it. A failure of the second write is said. Payroll reads that date too: new finding 7. Jonas is *active* already, so *Reactivate* is not what would bring them back: HR empties the date on the person's page.
6. **Holds, and the narrower rule is consistent** with 24 December (answer 68): what came in time has one day, the plan's, so moving it moves the plan; what came late has two, and nearer than one's own moves only that. After an undo both days, the plan and every later stage are as before (the suite, and P7); undone twice, or after another move, it is PT409. Dragging it back by hand instead of *Undo* re-plans the task (P7: 29 → 28 → 29 Dec makes the plan 29 Dec, Print 25 → 31 Dec, Post 28 Dec → 1 Jan). That is the written rule for "further away"; worth knowing, not a bug.

## B. Findings 7 to 10, and suspicion 1

- 7 holds: `mkt_buddy` reads `held.own`; handing in on the day moves nothing.
- 8 holds: `movableOf` and `mkt_stage_move` both ask the day the one before is held to.
- 9 holds: passed on while it waits for its yes, a trophy for nobody, as Tracking.
- 10 holds: `everyone(board)` in the four tools that take a person.
- Suspicion 1 holds: A → B → A before the migration, passed on once more after it: the old turn keeps its figure, the new one stands beside it (`since`).
- Backfill against production's rows (39 stages, 24 not planned, read tonight): every one of the 24 comes out with its own day = the plan's day: all but one are first stages that came on or before the day they start, and the one second stage came on 13 Dec for a start on the 15th. The one stage ever done is on a deleted task. So nothing finished changes its figure. The backfill's UPDATE passes through `mkt_stages_engine_v2`, which would stamp `started_at` on a done / review / changes stage without one; there is none (0 rows).

## C. The migrations on production

- **Locks**: `ADD COLUMN … DEFAULT '{}'` rewrites nothing, but takes ACCESS EXCLUSIVE on `mkt_stages`, then `mkt_subtasks`, held to the COMMIT. With 39 stages that is the length of the script; Marketing's pages wait meanwhile, nothing else does. No `lock_timeout` is set: behind a long reader, everybody after it queues too. Apply it at a quiet moment, or with `SET LOCAL lock_timeout = '5s'` first and again on a refusal.
- **The old app for five minutes**: every signature is unchanged; its writes go through the triggers, which work the day out themselves; it sends the plan's day as `p_was`, which is still taken; every answer only grows. Its page may offer somebody who left as a pick until it is read again: refused by name.
- **The four functions swapped for the first time this round** (`mkt_stage_move_tell`, `mkt_stage_submit`, `mkt_run_make`, `mkt_level_tell`): production's md5s equal the headers' tonight. So do `mkt_notify`, `mkt_tracking`, `mkt_stage_move`, `mkt_minutes_tell`.
- **Closed**: the four functions of M1 and the six of M2 are revoked from PUBLIC, anon and authenticated; no page calls one. No CURRENT_DATE, no 40001. `mkt_gone` runs once a board; `mkt_has_left` only for people who are named and not on the team, or once a late row of the sweep.
- **Order with the minutes PR: confirmed. M2 first, then `20261227220000`.** M2 casts `'public.mkt_minutes_tell(uuid, text, text, text)'::regprocedure`; `20261227220000` drops that function (line 459). The other way round M2 stops at that line and rolls back whole: nothing half done, but it cannot go in without an edit. In the right order the swap goes with the function; its only callers were the PIC's answers on minutes, dropped in the same migration. No other function is in both. **But the rule it carried is not in what replaces it**: new finding 3.
- The siblings that touch the same functions (chat: `mkt_notify`, `mkt_subtask_tell`, `mkt_subtask_nudge`; help: `mkt_notify`, `mkt_project`, `mkt_subtask_change`, `mkt_subtask_tell`, `mkt_tracking`; names: `mkt_board_rows`): I read their swaps beside these, no statement in common.

## D. What used to work

Phone app: no file of `mkt-app` changed, it draws these pages. Connector: a person who left is found by name, the nudge says to pass it on. Tracking's address: the page still reads `days` and `co`, as on main (`from` and `to` were not read there before either); only the default is now 30 days, and the page leaves `days` out of the address when it is that. A notice's link: `mkt_left_tell` writes the task's (or the series') id, as every notice. The person card's nudge: offered to nobody who left. Replace Person: finds the places of whoever left, by their own day. Nothing found broken.

## New findings, most serious first

1. **Work already in somebody's hands on their last day rings nobody until it is late** — M2, end of `mkt_overdue_sweep` (lines 278–292) and `mkt_notify` (174–180). The managers are told when a stage *comes* to somebody who has left, not when somebody leaves with stages in hand, or with a yes only they can give. How (P8): Siti has a stage of ten working days, and Mei's stage waits for Siti's yes; Siti's last day is 15 Dec. The sweeps of 16, 17, 21, 24 and 28 Dec say nothing; the first word is on 29 Dec, "1d overdue". Tracking does show it (at risk, *Siti left 15 Dec*), if somebody looks. It is the usual way of leaving, and the review's finding 3 in its other half. Fix: widen the sweep's last statement from runs of a series to the current stage of every active task (owner, or `mkt_level_left` of its level), each once per task and person (`p_once` is there). Certain. Not a blocker: nobody has left with open work on production today.
2. **A sub-task sent back to, or delivered to, somebody who has left rings nobody, ever** — M2:224–226 (`mkt_subtask_tell`). The notice is dropped and no manager is told, unlike a stage's; and the overdue sweep walks stages only. How (P2): Siti delivers, leaves, Ali asks for changes; or Ali delivers to Siti, whose stage it is, after Siti has left: no notice, and none from the sweeps after the sub-task's day. The second waits until the stage itself is late. Fix: in `mkt_subtask_tell`, where the person has left, `mkt_left_tell(p_staff, <its task>, 'Pass on ' || <its title>)`. Certain.
3. **Once the minutes PR is in, somebody who has left is asked to sign minutes** — `origin/feat/marketing-v3-minutes`, `20261227220000`, lines 189–212 (`mkt_minutes_invite`). It asks `s.status = 'active'` and the roster OR the title's template; past their last day but still active in People (as Jonas is), the roster says no and the template *Marketing · Staff* says yes. How: put Siti under People, let their last day pass, press Done: "… finished the minutes · you can sign them" goes to Siti, if they have a login. Fix, in that PR: `AND NOT public.mkt_has_left(s.id)`; it needs M2 before it, which is the order anyway. Certain by reading; not run together.
4. **A stage left with nobody on it is never reminded of where its workflow tells only the doer** — M2:260–270. `v_left` looks for a person who has left; with no owner there is none, so the managers are not added. How (P4): the list's only person has left, the hand-in opens the stage with nobody, and the workflow's overdue rule is `notify: ["doer"]`: one notice at the hand-in, then the sweeps of 24 and 28 Dec tell nobody though it is late. The usual rule (doer and managers) does tell them, and no task on production has another. Fix: add the managers when `r.owner_staff IS NULL AND r.status <> 'review'`. Certain, rare.
5. **With nobody left on the list, an approval by "the next stage's person" is skipped** — M2:213–215, before `mkt_next_sync` and the loop over the levels in `mkt_stage_submit`. How (P3): Copy's only approval is `next`, Design's list is Siti alone, and Siti has left. Mei hands in: Copy is *done* at once, approved by nobody. Before this PR the hand-in was refused. Fix: where a level asks for `next` and nobody is on the next stage, put it to the managers or refuse with "a manager picks who takes Design first". Certain; no stage on production is picked by the one before.
6. **Nobody on the roster holding Manage: nobody is told, and nothing says so** — M2:144–164. How (P5): the one manager's cell is taken off, a stage opens for somebody who left: no notice at all. The shared Principal login and a director outside Marketing are not asked either. Fix, if wanted: fall back to any active login holding Marketing · Manage. Certain; two managers today, so for the user to know rather than to mend now.
7. **Reactivate takes the last day out of a month's pay that is worked out again** — `src/app/(portal)/team/people/actions.ts:443-448`, with `hr_monthly_payroll`'s trigger (`20261015150000`, line 119: `v_effective_end = LEAST(resignation_date, month end)`). How: somebody leaves on 10 Dec, comes back on 20 Dec, HR presses *Reactivate*; December's row is worked out again and counts 31 days, where it counted 10 (neither is right). The other way round it mends something: active with last month's date still there, the days worked were 0. The audit log keeps the old date. Fix: say it on the button (*Clears their last day, 10 Dec*). Likely: read, not run.

## Probes

Setup of all three: `marketingDb()` whole, the block `await db.exec(…)` to `const leaves = …` of `validate-marketing-left.mjs`, and these helpers. Kept in `scratchpad/a/rv-tracking/` (`zz-probe.mjs` = P1, P3–P7; `zz-probe2.mjs` = P2; `zz-probe3.mjs` = P8–P10; `zz-probe.test.ts` = P1 through `figOf`); taken out of the checkout.

```js
const rang = async () => { const r = await peek(`SELECT u.name AS who, n.title, n.data->>'type' t FROM public.app_notifications n JOIN public.users u ON u.id = n.user_id ORDER BY n.created_at, n.title, u.name`); await peek('DELETE FROM public.app_notifications'); return r.map(n => `${n.who}: ${n.title} [${n.t}]`) }
const show = (k, v) => console.log(k, JSON.stringify(v))
const st = t => peek(`SELECT idx, name, status, owner_staff IS NULL AS nobody, due_on::text due, day_on::text AS day FROM public.mkt_stages WHERE project_id=$1 ORDER BY idx`, [t.id])
const sweep = async when => { await at(when); await peek(`SELECT public.mkt_overdue_sweep($1::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')`, [when]); return rang() }
const attempt = async f => { try { return await f() } catch (e) { return `REFUSED ${e.code}: ${e.message}` } }
const trk = async (k, from, to, ids) => { const r = await track(from, to); show(k, { spans: Object.fromEntries(Object.entries(r.spans[0]).filter(([x]) => ids[x]).map(([x, v]) => [ids[x], v.map(Number)])), began: Object.fromEntries(Object.entries(r.began).map(([x, v]) => [ids[x] ?? x, v])) }); return r }
const N = { [S.ali]: 'Ali', [S.mei]: 'Mei', [S.siti]: 'Siti', [S.josiah]: 'Josiah' }

// P1: Ali has never finished; his stage passes its day; passed to Mei, in time by her own days.
await at('2026-12-14 09:00')
const a = await quick('P1', [['Copy', S.ali, 1]])
show('P1 made', await st(a))
await at('2026-12-17 10:00'); await pass(a, S.mei); show('P1 passed', await st(a))
await at('2026-12-18 10:00'); await hand(a)
const r1 = await trk('P1 tracking', '2026-12-01', '2026-12-31', N)
await writeFile(process.argv[2], JSON.stringify(r1))
await rang()

// P2: a sub-task sent back to, and delivered to, somebody who has left.
const sub = async (title, owner, who) => { const t = await quick(title, [['Design', owner, 6]]); await peek(`UPDATE public.mkt_stages SET split=true WHERE project_id=$1`, [t.id]); await act(LOGIN[owner], `SELECT public.mkt_stage_accept($1)`, [t.id], STAFF); const c = await act(LOGIN[owner], `SELECT public.mkt_subtask_add($1,'Crop',$2,$3)`, [t.id, who, '2026-12-22'], STAFF); return { t, c } }
const x = await sub('P2 back', S.ali, S.siti), y = await sub('P2 deliver', S.siti, S.ali)
const deliver = async (u, c) => { await act(u, `SELECT public.mkt_subtask_take($1)`, [c.subtask], STAFF); show('  sub', (await peek(`SELECT status, ask, spec FROM (SELECT status, ask, public.mkt_subtask_spec(ask) spec FROM public.mkt_subtasks WHERE id=$1) q`, [c.subtask]))[0]); return act(u, `SELECT public.mkt_subtask_deliver($1)`, [c.subtask], STAFF) }
show('P2 siti delivers', await attempt(() => deliver(U.siti, x.c)))
await leaves(S.siti, '2026-12-18')
await at('2026-12-21 10:00'); await rang()
show('P2 returned to her', await attempt(() => act(U.ali, `SELECT public.mkt_subtask_review($1,false,'Bigger')`, [x.c.subtask], STAFF))); show('P2 rang', await rang())
show('P2 ali delivers to her', await attempt(() => deliver(U.ali, y.c))); show('P2 rang', await rang())
show('P2 sweep', [await sweep('2026-12-24 09:30'), await sweep('2026-12-28 09:30')])
await peek(`UPDATE public.mkt_projects SET status='paused'`)

// P3: nobody left on the list, and the stage's one approval is the next person's.
await leaves(S.siti, null); await at('2026-12-14 09:00')
const prev = async (title, appr, over) => { const t = await quick(title, [['Copy', S.mei, 1, appr], ['Design', S.ali, 2], ['Post', S.ali, 1]]); await peek(`UPDATE public.mkt_stages SET mode='prev', owner_staff=NULL, cands=$2 WHERE project_id=$1 AND idx=1`, [t.id, [S.siti]]); await peek(`SELECT public.mkt_next_sync($1)`, [t.id]); if (over) await peek(`UPDATE public.mkt_projects SET overdue=$2 WHERE id=$1`, [t.id, over]); return t }
const nx = await prev('P3 next says yes', [{ ids: ['next'], rule: 'any' }])
const only = await prev('P4 doer only', [], '{"days":1,"notify":["doer"],"action":"remind","repeat":true}')
const p5 = await quick('P5 no managers', [['Copy', S.mei, 1], ['Design', S.siti, 1]])
const p6 = await quick('P6 last day', [['Copy', S.mei, 1], ['Design', S.siti, 5]])
show('P3 appr', (await peek(`SELECT appr FROM public.mkt_stages WHERE project_id=$1 AND idx=0`, [nx.id]))[0].appr)
await leaves(S.siti, '2026-12-15'); await at('2026-12-15 10:00'); await rang()
await hand(p6); show('P6 on her last day', await rang())
await at('2026-12-16 09:00'); await peek(`SELECT public.mkt_overdue_sweep('2026-12-16 09:30'::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')`); show('P6 next day', (await rang()).filter(n => !/Copy/.test(n)))
await hand(nx); show('P3 after', [await st(nx), await rang()])
await hand(only); show('P4 after', [await st(only), await rang()])
await peek(`UPDATE public.mkt_projects SET status='paused' WHERE id <> $1`, [only.id])
show('P4 sweep', [await sweep('2026-12-24 09:30'), await sweep('2026-12-28 09:30')])
await peek(`UPDATE public.mkt_projects SET status='active' WHERE id=$1`, [p5.id])
await peek(`INSERT INTO public.user_permission_cells VALUES ($1,'marketing','manage',NULL)`, [U.josiah])
await hand(p5); show('P5 nobody holds Manage', await rang()); await peek(`DELETE FROM public.user_permission_cells`)

// P7: brought nearer, then dragged back by hand; and nearer than the plan, then back.
await leaves(S.siti, null); await at('2026-12-17 08:00')
const mv = await quick('P7', [['Brief', S.josiah, 1], ['Design', S.mei, 3], ['Print', S.ali, 2], ['Post', S.siti, 1]])
await at('2026-12-24 09:00'); await hand(mv); show('P7 came late', await st(mv)); await rang()
const move = (idx, to, from) => act(U.josiah, `SELECT public.mkt_stage_move($1,$2,$3::date,$4::date)`, [mv.id, idx, to, from])
await move(1, '2026-12-28', '2026-12-29'); show('P7 nearer', await st(mv)); await rang()
const back = await move(1, '2026-12-29', '2026-12-28'); show('P7 dragged back', [back, await st(mv), await rang()])
await act(U.josiah, `SELECT public.mkt_stage_move_undo($1,$2)`, [mv.id, back.event]); show('P7 that undone', await st(mv))
process.exit(0)
```

P2 again, with something written on the sub-task so that it can be delivered: in `deliver`, after `mkt_subtask_take`:

```js
await peek(`UPDATE public.mkt_subtasks SET work = '{"notes":"done"}' WHERE id=$1`, [c.subtask])
// → both go through; "P2 rang []" twice, "P2 sweep [[],[]]"
```

```js
// P8: in somebody's hands, or waiting for a yes only they can give, as their last day passes; ten working days to go
await at('2026-12-14 09:00')
const h = await quick('P8 in hand', [['Design', S.siti, 10]])
const w = await quick('P8 waits for her yes', [['Design', S.mei, 10, [S.siti]]])
await hand(w); await leaves(S.siti, '2026-12-15'); await rang()
for (const d of ['16', '17', '21', '24', '28', '29', '30']) show('P8 sweep ' + d, await sweep(`2026-12-${d} 09:30`))
// P9: minutes' own notice after migration 2; who the invite of the minutes PR would still take
show('P9 left, active record, template opens Marketing', (await peek(`SELECT s.status, s.resignation_date::text, public.mkt_has_left(s.id) AS left, s.id IN (SELECT staff_id FROM public.mkt_roster()) AS roster FROM public.hr_staff_costs s WHERE s.id=$1`, [S.siti]))[0])
// P10: two managers at once is one lock; a stale pick by name is 22023, a stale stage PT409
await leaves(S.siti, null); await at('2026-12-14 09:00')
const t = await quick('P10', [['Copy', S.mei, 1], ['Design', S.ali, 2]])
await peek(`UPDATE public.mkt_stages SET mode='prev', owner_staff=NULL, cands=$2 WHERE project_id=$1 AND idx=1`, [t.id, [S.siti]])
await act(U.mei, `SELECT public.mkt_stage_accept($1)`, [t.id], STAFF); await act(U.mei, `SELECT public.mkt_stage_save($1,'{"vals":{"Copy":"x"}}')`, [t.id], STAFF)
await leaves(S.siti, '2026-12-10')
await pass(t, S.ali, 1); await rang()
show('P10 a manager picked first, her stale pick after', [await attempt(() => act(U.mei, `SELECT public.mkt_stage_step($1,'submit',0,(SELECT ver FROM public.mkt_stages WHERE project_id=$1 AND idx=0),NULL,$2)`, [t.id, S.siti], STAFF)), await st(t), await rang()])
show('P10 pressed again', await attempt(() => act(U.mei, `SELECT public.mkt_stage_step($1,'submit',0,0,NULL,$2)`, [t.id, S.siti], STAFF)))
process.exit(0)
```

```ts
import { appendFileSync, readFileSync } from 'node:fs'
import { it } from 'vitest'
import { trackingFromRow, trackOf, trackRuns, runsAsked, heroOf, peopleRows, figOf, TEAM, chartOf } from './tracking'
it('p1', () => {
  const row = JSON.parse(readFileSync('C:/Users/User/AppData/Local/Temp/claude/s/924060610869/scratchpad/a/rv-tracking/p1.json', 'utf8'))
  const runs = trackRuns('2026-12-01~2026-12-31', row.today ?? '2026-12-18', row.first ?? '2026-12-14')
  const asked = runsAsked(runs)
  row.spans = asked.map(() => row.spans[0])
  const now = new Date('2026-12-18T02:00:00Z')
  const go = (r: typeof row) => {
    const t = trackOf(trackingFromRow(r, asked), runs, null, now)
    const p = Object.fromEntries(t.data.people.map(x => [x.name, x.id]))
    appendFileSync("C:/Users/User/AppData/Local/Temp/claude/s/924060610869/scratchpad/a/rv-tracking/p1.out", JSON.stringify({ team: ['p', 't', 'f'].map(k => { const h = heroOf(t, k as 'p', TEAM); return [h.v, h.line] }), ali: ['p', 't', 'f'].map(k => { const h = heroOf(t, k as 'p', p.Ali); return [h.v, h.line, h.tip] }), mei: ['p', 't', 'f'].map(k => heroOf(t, k as 'p', p.Mei).v), siti: ['p', 't', 'f'].map(k => heroOf(t, k as 'p', p.Siti).v), rows: peopleRows(t, 't', 'mark', true).map(x => [x.person.name, x.hero.v]), fig: figOf(t, TEAM, t.days), chart: chartOf(t, 't', p.Ali).cols.map(c => c.v) }, null, 0) + "\n")
  }
  go(row)
  // asked once, not approved at once, never finished
  const ali = row.people.find((x: { first: string }) => x.first === 'Ali').id
  go({ ...row, spans: row.spans.map((s: Record<string, number[]>) => ({ ...s, [ali]: [0, 5, 0, 0, 0, 1, 0, 1] })) })
})
```
