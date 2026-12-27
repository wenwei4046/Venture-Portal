# Report — part H: a manager works for a colleague (PR #1386)

## 1. State
Branch `feat/marketing-v3-help`, last commit `b488a4d34`, PR #1386, not merged. Main `8f08af393` (#1378 Claim, #1376 Sold) is merged in. CI state: in the last message.

## 2. The note's steps
1. Red gate `write-pages.test.ts`: it was `prepareMktFiles`. `Fields.tsx` took the constant `NOTE` from `useWork`, which pulled uploads into the Builder's page. The constant now lives in `lib/marketing/tasks.ts`; no gate was widened.
2. `mkt_press_for` is in `DEFINER_RPCS`, not in `READS_WHILE_VIEWING_AS`; `read-only.test.ts` holds that *View as a person* refuses it.
3. New `lib/marketing/press-for-sql.test.ts`: the note `mkt.press_for` is set only in `mkt_press_for`, read only in `mkt_for_whom`, and no migration from this one on calls `set_config` with a name that is not a literal.
4. `npm run ai:pages`: nothing changed. The guards named in the note pass.
5. Main merged twice. My suite passes after both.
6. Looked at with sample data at 1440, 1000 and 390: a colleague's space looked at and worked in, a task worked on, an approval for somebody, a clash, the login with no People record. No request left localhost. Two faults found and fixed:
   - at mid widths *Work for Aina* cut the person's name to "M."; from 900px of page down it stands under the bar;
   - on a phone *Approve* and *Ask for changes* stood at opposite sides.
7. 16's list: see 4.
8. Rules entry *V2 — A MANAGER WORKS FOR A COLLEAGUE*, two older lines marked as replaced; DESIGN.md v4.369.
9. One type error (`useWork.ts`), fixed.

After the first report:
- Migration renamed to `20261228001000_…` everywhere (the old number is on production as `ir_conts_item_photo`, seen again at about 19:57 KL). Still last in `CHAIN`. Content unchanged.
- From the names part: a run before its day no longer gives "Opens …" as a reason; the page says that itself once #1385 is on main. Until #1385 lands, such a run shows no reason.

## 3. The migration `20261228001000_marketing_press_for_a_colleague.sql` — NOT applied
- Exact-once swaps in 12 live functions: `mkt_log`, `mkt_notify`, `mkt_subtask_tell`, `mkt_top_up_due`, `mkt_subtask_add`, `mkt_subtask_change`, `mkt_post_mark`, `mkt_stage_save`, `mkt_subtask_save`, `mkt_space_work`, `mkt_project`, `mkt_tracking`.
- Written whole: `mkt_me_staff`, `mkt_actor`.
- New for `authenticated`: `mkt_press_for(uuid, text, jsonb)`.
- New, closed to sessions: `mkt_for_whom`, `mkt_me_own`, `mkt_me_login`, `mkt_own_name`, `mkt_tell_presser`, `mkt_helped`, `mkt_approve_for`, `mkt_may_approve_for`, `mkt_work_plain`, `mkt_list_meet`, `mkt_work_meet`.
- New column `mkt_events.for_staff` and its index. Nothing dropped, nothing deleted, no row policy, no signature changed. Safe to run twice.
- Before applying: compare the 14 md5s in its head with production. All were equal at about 19:20 KL on 27 Dec; not compared since. If Tracking (#1384), Chat (#1381) or another part lands first, the functions they change differ by then: merge main, rerun the suite, correct the list.
- After applying: `select proname from pg_proc where prosrc like '%mkt.press_for%'` must give exactly `mkt_for_whom` and `mkt_press_for`.

## Who may press what
- The door opens on Marketing · Manage alone, asked by the Server Action and again by the database.
- New for a manager, for anybody on the team with a login or without: accept, start, fill in, files, own options, posted marks, hand in, sub-tasks from start to end, approve, ask for changes — approving included for what they handed in themselves for its person.
- Nobody else gains a step. One side effect: whoever gives out a sub-task may now give it to a person without a login.
- *View as a person* stays read-only: nothing of it is drawn, and the read-only client refuses the call.
- Taken: `mkt_stage_accept`, `_start`, `_save`, `_submit`, `_decide`, `mkt_stage_option_add`, `mkt_post_mark`, `_unmark`, `mkt_subtask_add`, `_take`, `_save`, `_deliver`, `_review`.
- Left on purpose: `mkt_subtask_change`, `_remove`, nudge, reassign, moving a day, delete (a manager's own rights already); `mkt_task_column` (no page calls it); `mkt_minutes_sign`, claims, Submit bill; comments, chat, buddies, homes.

## 4. Decided here, and for the user
- Decided: where *Work for Aina* stands at mid widths; no "Opens …" reason.
- For the user: approving one's own hand-in is open, as he answered. One word in `mkt_approve_for()` narrows it (`others`, `none`).
- 16's list, what the shared login still cannot do: write in the team chat, sign minutes, send its own claim, be an assignee or an approver. It has no buddy, no punch, no memos; *Only mine* on the Calendar is empty. It can comment, as *Principal*. On production the template Ultimate has the Projects tab's Create box, which + needs.

## 5. Tests
- `validate-marketing-help.mjs`: 117 checks, again after the rename and the last merge.
- 15 neighbour suites before the last merge: sold-lines 341, library-folders 252, minutes 240, tracking 166, new-task 159, home 141, accept-start 128, comments 111, my-space 96, subtasks 72, stage-files 38, pic-stages 32, task-dates 26, calendar-v2 16, project-log 10. After it: claim 84.
- Vitest: 2,810 tests over Marketing and the layout before the last small edits; 345 over task, space, claim and the guards after the last merge.
- Not run: anything against production; a real press going from the browser to a database (the database side is tested in PGlite, the page side with the actions mocked).

## 6. Left
- Merge main again once Tracking, Chat and Names are in. With Names take `mateNote` / `loginNote`; the four `!m.login` conditions are gone here.
- Pictures: `C:\Users\User\AppData\Local\Temp\claude\s\924060610869\scratchpad\a\r2-help\` — `space-look.png`, `space-on.png`, `space-on-390.png`, `task-ali.png`, `task-ali-390.png`, `task-yes.png`, `clash.png`, `clash-390.png`.
- Dev server stopped, sample page deleted.
