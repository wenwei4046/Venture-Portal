# Round 2, part H — a manager presses for a colleague (27 Dec 2026, 17:45 KL)

Read `round2.md` beside this first (the rules of this round, COMMON.md). Then this.

## His words (verbatim)
> Marketing View 要多做一个功能：manager 和 assistant manager 可以帮同事按。
>
> 要做的：
> 1. Manager 和 assistant manager 可以跳去同事的 workspace（My Space）看。
> 2. 在那里可以帮同事 Accept task，也可以帮他们按其他的 action（Start、交上去等等）。两个 title 的权限一样。
> 3. 目的：测试整个流程和平时帮忙的时候，不用 login / logout 每个户口。测试户口不开了。
>
> 为什么现在走不到（live 测试发现的）：
> - task 分出去就停在 Assigned。mkt_stage_accept / _start / _save / _submit / _decide 和 mkt_subtask_add 只让 stage 本人的 login 按，别人按会得到 "This stage is not yours."。
> - My Space 现在给 manager 用 ?who= 看同事的，可是那里只有 nudge、pass on、link、delete。
> - Marketing 名单上 12 个人，10 个没有 login，所以帮按也要对没有 login 的人有效。
>
> 以下是我的建议，不是已经决定的，有问题请先问：
> - 每次帮按都记在 task 的 trail：谁按的、帮谁按的，例如 "Accepted by A for B"。
> - 画面上清楚写着现在是在帮谁按，避免按错人。
> - 共用的 Principal login 没有 staff record，也要能帮按，因为下一轮测试会用它。
> - Productivity 和 on time 还是算 stage 本人的。
> - 帮 approver 按 Approve 要不要也开放，请先问清楚，因为这样同一个人可以自己交、自己批。
> - Minutes 签名、claim 和 Submit bill 不包括在这个功能里。
>
> 资料库恢复之前先写 code，不要连正式资料库。恢复后照你平时的步骤测试和上线。

(Production's database is DOWN since 17:33. No localhost page against it, no prod-fn, no prod-rows, until I write that it is back. Work in PGlite, with the sample, and from the migrations.)

## What it has to be
**Who may.** Whoever holds Marketing · Manage (the manager and the assistant manager alike, the shared Principal login with no staff record too) — the cell, never a title. Nobody else, on both floors. *View as a person* stays read-only.

**For whom.** Anybody on Marketing's roster, with or without a login, for the stage or sub-task that is THEIRS at that moment. The page always says for whom it presses (`p_for`), and the database checks it: passed on to C a second ago, a press "for B" is refused with whose it is now — never done for C by silence. No `p_for`: exactly as today.

**Every step of the work, one after the other, so that one login can walk a whole flow**: Accept, Start, what is typed and uploaded in a stage's form (and an own option added to a list, a post marked), Hand in (with its picked approver), a sub-task asked for, and a sub-task's own Accept, Start, its form, its delivery, the review of it. A Quick Task's and a recurring one's steps are the same functions. Look for every function that says "is not yours" and take each on purpose or leave it on purpose; list both in your report.
**Not in it** (his word): signing minutes, claims, Submit bill. And, mine: comments, chat, buddies, notes — words are always one's own.

**Approve for an approver: HE IS BEING ASKED.** Build it like the others, the whole way, behind ONE switch in the database (one line in one helper), CLOSED until I tell you his answer; the page asks the same helper, so nothing offers what is refused. Three answers are possible: open to all; open, but never by whoever handed that round in for its person; closed.

**What is written down.** The trail says "Accepted by Rachel for Aina" — each step, with who pressed (a login without a staff record: its own name, "Principal") and for whom, in the page, in the PDF of the trail and in what the AI connector reads. The columns of the stage stay its person's: on time, late, productivity, trophies and Tracking count for Aina; nothing counts for Rachel. Is anything today taken from "who pressed" (an event's author) for those figures? Then it must read the person it was pressed for.

**Who hears.** The next in line hears as if Aina had pressed (the approver of a hand-in …), and the words stay true ("Aina's Brief is handed in", by Rachel). Aina, if she has a login, finds in her bell what was done for her — the bell, no push, one line a task however many steps; never for what one does for oneself.

**The page.** My Space of a colleague (`?who=`) gets the same steps Aina would see there, each button saying for whom ("Accept for Aina"), and while one works for somebody a band that cannot be missed says so (her face, *You are working for Aina*, and out of it with one press). It goes along to the task's page and back (in the address, so a refresh, Back, a second window and the phone keep it), and there the form is open as it would be for her. From a task opened elsewhere (Work List, a notice, the Calendar) a manager gets into it from the stage itself. Never on by itself: a manager who only looks presses nothing by mistake; a task where the stage is another person's says so and offers that one instead. Their own work is pressed as always. A colleague without a login is no different. Few words on the page (his rule).

**Two people at once.** Aina types in the same form on her own login: as two windows of one person today — nothing typed is lost, nobody's words overwritten.

**Speed.** Nothing new is read for people who are not managers; for them no more than one small read.

## Your worktree
`C:\Users\wenwe\Venture Portal\.claude\worktrees\mv3-help`, branch `feat/marketing-v3-help`, from origin/main (af9a96428); packages are being installed (wait for `node_modules`), `.env.local` there; scratch `C:\Users\wenwe\AppData\Local\Temp\claude\s\588346841296\scratchpad\a\r2-help`. Migration `20261227233000_marketing_press_for_a_colleague.sql` (exact-once swaps on the bodies production runs — take them from the last migrations while it is down, I compare the md5s before applying). DESIGN.md **v4.369**.

Beside you and not merged yet: **Tracking** (`mv3-tracking`, mig 20261227200100: late by one's own days; it may touch the same stage functions — read its migration and keep your swaps clear of its lines, or on both), **Minutes** (#1377), **Chat** (`mv3-chat`: buddies bring tags; My Space's old data out), Claim (#1378), Sold (#1376), Performance (#1375), Product. Merge main as they land.

The app now running calls these functions without `p_for` for the five minutes between the migration and the deployment: a default, and the old signature gone (two of one name are ambiguous to PostgREST).

Tests: a suite of its own in PGlite that walks a whole flow with the shared login alone (assigned → accept → start → fill → hand in → [approve] → next stage → done; a sub-task on the way; people without a login), every refusal, every figure that must stay the person's; the pages' tests; the guards (`GATED_ACTIONS`, DEFINER_RPCS, audit, `npm run ai:pages`). Then the PR (not merged), a picture of a colleague's My Space and of a task worked on for her at 1440 and 390, a short report. A fresh reviewer reads it, I land it.
