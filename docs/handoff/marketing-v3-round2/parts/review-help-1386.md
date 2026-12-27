# Review of PR #1386 — a manager presses for a colleague (tip ab7d36c66)

6 findings. None lets somebody act as another person beside the door, and none writes a wrong name into the trail. 1 and 2 should be fixed before it goes live (both small); the rest can follow.

MIG = `supabase/migrations/20261227233000_marketing_press_for_a_colleague.sql`.

## Findings

### 1. Whoever a yes is given for never hears that the next stage is theirs — certain (probe 1)
- **Where**: MIG:222-226 (`mkt_notify`: `s.id IS DISTINCT FROM mkt_for_whom()`), reached from `mkt_advance` ("Your turn: …").
- **What**: the person pressed for is left out of EVERY notice of the step, also those that are news to her. A manager approves Design for Siti, and the next stage, Print, is Siti's. Print stands at `todo`, waiting for her to accept. Her bell gets only the silent line "Principal approved Design for you"; no "Your turn: Print", no push. Had she pressed herself she would have seen it on her screen; here she was not there.
- **How often**: on production 2 of the 39 stages have the next stage's person among their approvers. The same exclusion applies where she approves on two levels one after the other (by reading), and to the "Done" notice (`mkt_advance` skips `mkt_me_staff()`, by reading; there her `helped` line at least exists).
- **Make it happen**: task [Design: Kai, approver Siti] → [Print: Siti]. As the Principal: accept/start/save/submit for Kai, then `mkt_press_for(Siti, 'approve', …)`. Read Siti's `app_notifications` for that task: `task`, `review`, `helped`; no `open`.
- **Fix**: in `mkt_notify`, leave her out only where the notice is no work for her: let the types `open`, `changes` and `review` through for `mkt_for_whom()`. The suite's expectation for "same person goes straight on" is not affected if `open` is let through only when the new stage is `todo`; otherwise she gets "Your turn" for a stage that began by itself.

### 2. Stop (or Back) while a file is on its way up for a colleague: the file is thrown away — certain (probe, happy-dom)
- **Where**: `src/components/mkt/task/useWork.ts:250` (`keepFiles` takes `live.current.hands` when the upload has ENDED, not when it began); `src/components/mkt/task/TaskPage.tsx:273-278` (`stop` waits for `work.flush()`, which does not wait for an upload) and `:614` (Stop is off only while `busy`).
- **What**: the save then goes out in the manager's own hands (`saveMktStageFiles`), is refused with "This stage is not yours.", and `takeBack` deletes the uploaded file. It is said, but a film of several minutes is lost, and the words do not explain why. Typed words do not have this problem (`by.current`).
- **Make it happen**: `?for=<Ali>`, upload a clip into a File field, press *Stop* before it has arrived. Probe result: Stop is not disabled; after arrival the door was called 0 times, `saveMktStageFiles` once, `bucket.remove` once, toast "This stage is not yours.". The browser's Back out of `?for=` takes the same path (by reading).
- **Fix**: take the hands at the start of `send` and hand them to `keepFiles`. Optionally also keep *Stop* off while `work.sending` is not empty.

### 3. "Narrowed by one word" is not the whole of it — certain (probes 2, 3), latent while the word is `'all'`
- **Where**: MIG:269-300 and 406; 594.
- **What**: with `'none'` or `'others'`,
  - a sub-task's review is still open: `sub_approve` / `sub_changes` never ask `mkt_may_approve_for()`. A manager can send a sub-task for Kai and approve it for Mei with the switch at `'none'`.
  - `'others'` does not stop the approver herself: Josiah hands in for Mei, then approves in his own name (`NOT v_own` skips the check, and his ordinary button never asks it). "Never whoever handed that round in" is therefore not true of the commonest case.
  - My Space's `approveFor` is `mkt_approve_for() <> 'none'`, so under `'others'` a card offers *Review* where the task's page refuses.
- **Fix**: either say in the comment and in the rules entry what the word covers (a stage's yes given FOR somebody, nothing else), or ask the helper for the two sub-task steps too and put the "own hand-in" rule into `mkt_stage_decide`.

### 4. A sub-task's review does not say which delivery it is for — certain (probe 3)
- **Where**: MIG:324-325 (`sub_approve`, `sub_changes` take `subtask` alone); `hands.ts` `answer`.
- **What**: a stage's yes carries `ver` and `level`; a sub-task's carries nothing. The page shows v1; meanwhile Mei sends it back and Kai delivers v2; *Approve for Mei* on the old page approves v2, which nobody looked at, and its answer goes into the field. `mkt_subtask_review` has always been like this for one's own press, but two people working the same review is what this PR brings.
- **Make it happen**: deliver v1, `sub_changes`, deliver v2, then `sub_approve` from the page read at v1: it goes through; there is no argument it could be refused by.
- **Fix**: add a required `v` to the two steps, compared in the door with `v_t.delivery ->> 'v'` under the lock (PT409). The old function can stay as it is.

### 5. Typed and taken back: the page goes on showing the old words as kept, while the colleague's stand in the database — certain in the database (probe 7), the page by reading
- **Where**: MIG:543-549 and 554-557 (`v_same` drops the field, answer unchanged); `useWork.ts:210-218` (`draw` keeps `now` as saved).
- **What**: field reads "A" on Mei's page; the manager has written "B". Mei types a letter and deletes it. The save answers ok, "B" stays (as intended), but Mei's window records "A" as saved. *Hand in* then sends "B", which she has never seen, with no *Changed meanwhile*.
- **Fix**: have the save answer with the fields it dropped and what stands there (say `theirs: {label: value}`), and let `draw` put those into `base` instead of `now`'s.

### 6. An unresolved *Changed meanwhile* is lost without a word when the page is left inside the app — likely (by reading, not run)
- **Where**: `useWork.ts:179-183, 239-246`.
- **What**: a clashing field is held back from every save (`free()`), and on unmount `flush` runs only if a timer is standing. `beforeunload` asks on a reload or a closed tab, but ‹, a menu row or a link inside the portal does not fire it. What was typed is gone; coming back shows the other person's words.
- **Make it happen**: get *Changed meanwhile* on a field, press ‹ in the bar, open the task again.
- **Fix**: keep the clashing words per `doc.key` in module memory, as `saved` and `sentOf` are, and lay them over again with their clash on the next mount.

## Checked and found right
**A. The door**
- Only Marketing · Manage opens it, asked inside by `mkt_need` first; staff and makers get 42501 (suite). EXECUTE is `authenticated` alone; every helper is closed to PUBLIC / anon / authenticated.
- *View as a person*: `mkt_press_for` is not on `READS_WHILE_VIEWING_AS`; `can.*` is false while viewing, so `?for=` draws nothing. The AI connector has no tool for it.
- No page box is walked round: Work List is the only tab standing for `marketing.edit` / `.approve`, so unticking it takes the cell itself and the inner functions refuse. `write-pages` and `tab-write-guards` pass.
- The note: of production's functions that call `set_config` (read today) none sets `mkt.*`; the one with a variable name, `sales_order_lines_apply_combos`, the builder found to have a fixed prefix (I did not re-read it). `set_config` itself is not reachable over PostgREST. Set by hand in a session it counts for a manager only.
- It is cleared before the bell line and the due runs. After a press, in the same transaction, `mkt_stage_start` as oneself is refused (probe 5). A failed press takes it along (suite, savepoint).
- `mkt_me_staff()` without a note gives production's answer: same query in `mkt_me_own()`. I listed production's callers of `mkt_me_staff` / `mkt_actor`; comments, chat, buddies, minutes, claims and bills are not reachable from the sixteen steps, so with the note always cleared they never see it.
- Steps: unknown, missing, extra, null and non-object arguments refused; `p_for` off the roster or null refused; passed on, other version or level PT409, never 40001; paused refused (probe 4); deleted refused (suite). `p_for` = oneself presses as oneself, no "for".

**B. What is written**
- `actor_user` = the login, `for_staff` = for whom, `actor_name` = both, on every step's line; the page's records, eventText, the PDF, CSV and the log's filter all print `actor_name` whole (`calledName` keeps every word). `mkt_events` on the PIC's page is read for the PIC's own answers only, so "for Aina" does not go out to a client.
- Figures: stage columns for on time, late, trophies, pet XP. The readers of an event's author are `mkt_space_work` (parts), `mkt_tracking` (`said`, `steps.by`) and `mkt_stage_move_undo`. The first two read `for_staff`, except `steps.by`, used only where a pass-on says not from whom; the builder says production has none. Undo of a moved day is the mover's own, rightly. A person with both own and helped answers is one row (grouped by `staff_id`).

**C.** Without `was` a save is unchanged. Links and files merge both ways; an answer lost and asked again does not double. A clash holds the hand-in back. Words typed before *Stop* go out in the hands they were typed in.

**D.** `?for=` with a forged id, somebody off the team or oneself gives no band; nothing is on by itself; a manager's own stage uses the ordinary actions. The Claim row only draws a link the account's own tab opens, and + asks Marketing · Create of the same account: no gate is widened, the pages' own gates stand. Dropping `!m.login`: nudging somebody without a login is still refused by the database and not offered on the task's page.

**E. The migration**
- `mkt_me_staff` and `mkt_actor` on production today have the md5s in the header; so do the other changed functions I read (`mkt_log`, `mkt_notify`, `mkt_subtask_tell`, `mkt_top_up_due`, `mkt_subtask_add`, `mkt_post_mark`, `mkt_stage_save`, `mkt_subtask_save`, `mkt_space_work`). I did not compare `mkt_subtask_change`, `mkt_project`, `mkt_tracking` with production: compare just before applying.
- `mkt_events` has 121 rows, 112 kB: column and index are instant. The foreign key takes a short lock on `hr_staff_costs` until COMMIT.
- No signature changes; the running app goes on.
- **Order**: I ran origin's Tracking migrations (200100, without its one `payment_requests_json` line, whose function the test database lacks; 200200) and Chat's (210500), then this one, then the whole suite: every swap found its statement, 103 checks passed (117 less the 14 md5 comparisons, which cannot hold then). The `mkt_tracking` DO block for those who left depends on Tracking being in FIRST: land it after, as planned. Applied before Tracking, a helped answer of somebody who has left and has no login would not show their row.

**Ran**: `validate-marketing-help.mjs` 117 passed; `write-pages`, `tab-write-guards`, `press-for-sql`, `read-only` tests: 21 passed. CI when I looked: build and worker passed, unit and SQL jobs still pending.

## Not looked at
- Nothing by eye: the band, long buttons, 390 px, keyboard and focus.
- The names, billing, product, minutes, campaign and access branches: only their lists of swapped functions; none is among this PR's fourteen.
- Whether the shared Principal login's cells on production carry Marketing · Create / Edit / Manage.
- Speed of `has_any_action` being asked by each `mkt_for_whom()` on production's real function.
- Real concurrency (PGlite has one connection): the locks were judged by reading.

## Probes
Deleted from the checkout. The SQL one is the suite with its last two lines (`m.done`, `db.close`) replaced by this (also at `…\scratchpad\a\rv-help\zz-probe-tail.txt`):
```js
const out = (k, v) => console.log('PROBE', k, JSON.stringify(v))
await asSystem(); await db.exec(`DROP TRIGGER IF EXISTS probe_uid ON public.mkt_stages`)
// 1
const a1 = await create('Next is hers', [{ name: 'Design', who: S.kai, sla: 1, appr: [S.siti], form: TEXT }, { name: 'Print', who: S.siti, sla: 1, form: TEXT }], BOSS)
await step(BOSS, S.kai, 'start', a1.id); await fill(BOSS, S.kai, a1.id, { Copy: 'x' }); await step(BOSS, S.kai, 'submit', a1.id)
await step(BOSS, S.siti, 'approve', a1.id)
out('1', [await row(a1.id), (await stage(a1.id, 1)).status, (await bell(U.siti)).filter(n => n.ref === a1.id).map(n => [n.type, n.title, n.quiet])])
// -> cur 1, "todo", [task, review, helped "Principal approved Design for you"]
// 2
await rule('others')
const a2 = await create('Own approval', [{ name: 'Design', who: S.mei, sla: 1, appr: [S.josiah], form: TEXT }], BOSS)
await step(U.josiah, S.mei, 'start', a2.id); await fill(U.josiah, S.mei, a2.id, { Copy: 'x' }); await step(U.josiah, S.mei, 'submit', a2.id)
out('2', await step(U.josiah, S.josiah, 'approve', a2.id).then(() => 'went through', e => e.message)) // -> went through
// 3
await rule('none')
const a3 = await create('Sub review', [{ name: 'Design', who: S.mei, sla: 1, form: TEXT }], BOSS)
await step(BOSS, S.mei, 'start', a3.id)
const sb = (await press(BOSS, S.mei, 'sub_add', { project: a3.id, stage: 0, title: 'Part', staff: S.kai, due: today })).gave
await press(BOSS, S.kai, 'sub_accept', { subtask: sb.subtask }); await press(BOSS, S.kai, 'sub_save', { subtask: sb.subtask, work: { notes: 'v1' } }); await press(BOSS, S.kai, 'sub_send', { subtask: sb.subtask })
await press(BOSS, S.mei, 'sub_changes', { subtask: sb.subtask, reason: 'no' }); await press(BOSS, S.kai, 'sub_save', { subtask: sb.subtask, work: { notes: 'v2' } }); await press(BOSS, S.kai, 'sub_send', { subtask: sb.subtask })
out('3', await press(BOSS, S.mei, 'sub_approve', { subtask: sb.subtask }).then(() => 'went through', e => e.message)) // -> went through
await rule('all')
// 5
await as(BOSS, MANAGER); await db.exec('BEGIN')
const a5 = await create('Leak', [{ name: 'Design', who: S.kai, sla: 1, form: TEXT }], BOSS)
await press(BOSS, S.kai, 'accept', { project: a5.id, ...await seen(a5.id) })
out('5', await one(`SELECT public.mkt_stage_start($1)`, [a5.id]).then(() => 'went through', e => e.message)) // -> This stage is not yours.
await db.exec('ROLLBACK')
// 7
const a7 = await create('Put back', [{ name: 'Design', who: S.mei, sla: 1, form: TEXT }], BOSS)
await call('mkt_stage_start', U.mei, [a7.id]); await call('mkt_stage_save', U.mei, [a7.id, JSON.stringify({ vals: { Copy: 'A' } })])
await fill(U.josiah, S.mei, a7.id, { Copy: 'B' })
const kept = await call('mkt_stage_save', U.mei, [a7.id, JSON.stringify({ vals: { Copy: 'A' }, was: { vals: { Copy: ['A'] } } })])
out('7', [kept, (await stage(a7.id)).work.vals]) // -> { id, missing: [] }, { Copy: 'B' }
await db.close()
```
Finding 2, appended to a copy of `TaskPage.test.tsx`:
```tsx
it('stop while a file is on its way up', async () => {
  let arrive = () => {}
  bucket.upload.mockImplementation(() => new Promise(r => { arrive = () => r({ data: { path: 'x' }, error: null }) }))
  window.history.replaceState(null, '', '?for=s-ali')
  draw({ ...page(RACHEL, { ver: 9, spec: { form: [{ label: 'Clip', type: 'File' }] } }), approveFor: true }, MANAGER)
  await act(async () => { fireEvent.change(screen.getByLabelText('Upload Clip'), { target: { files: [new File(['x'], 'cut.mp4', { type: 'video/mp4' })] } }) })
  await press(button('Stop')) // not disabled
  actions.saveMktStageFiles.mockResolvedValue({ ok: false, reason: 'This stage is not yours.' })
  await act(async () => arrive())
  await new Promise(r => setTimeout(r, 300))
  // pressMktFor: 0 calls; saveMktStageFiles: 1; bucket.remove: the file; said(): "This stage is not yours."
})
```
Order probe: the suite without its md5 loop, with `hr_staff_costs.resignation_date` and an empty `user_permission_cells` added, running 200100, 200200, 210500 before `const before = await bodies()`.
