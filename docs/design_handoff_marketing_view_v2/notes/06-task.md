# 06 · A task

**Pictures** 06a in hand · 06b to approve · 06c a sub-task · 18e phone
**Design** `Task.dc.html`; what a button does: `press()`, `change()`, `pass()`, `addSub()` in `TotalTask` · **Portal today** `/marketing/projects/[id]`, `lib/marketing/project.ts`, `task-flow-page.ts`

One task is **one page, one line from the first stage to the last**. No tabs. One date on top: when all of it is due.

## The page
- Company, ID, name, a line of brief; its campaign and its minutes as small capsules, with + to link one.
- The way it goes: a dot for every stage; pressing one goes there.
- **Each stage in turn**: what was handed in, who did it, who said yes, when, all to be read without a click. The stage in hand stands on pale blue and is the only one that can be filled in. Records are one line each: accepted · submitted v2 · asked for changes, with the reason · approved v2 · reassigned · moved the due date · nudged.

## From one state to the next
| State | Is | Button |
|---|---|---|
| Assigned | with somebody who has not accepted it | Accept · Start |
| **Pending** (new) | accepted, not begun | Start |
| On the way | begun | *Pass to Aina* · *Send to Rachel* · *Finish* |
| Approval | waits for the first name in `appr` that has not said yes | Approve · Ask for changes (a reason is required) |
| Changes | sent back, with the reason on top | as On the way |
| Done | the last stage is finished | |

- The button stays grey until **everything asked for is filled in**.
- Several approvers say yes one after another, in their order: one level each in `appr`. The portal's *any one is enough*, *the next stage's person* and *send back to an earlier stage* stay as they are; show them where a workflow uses them. A stage without approvers goes straight on.
- The next stage of the same person begins at once; another person's starts at *Assigned*. Who makes a task for himself has accepted it.
- **Changing a day**: the stage's date is a button. The stages after it move along by working days, and the change is a record. The prototype only pushes later; **keep the portal's `mkt_stage_move`**, which moves them both ways, refuses a day that has passed, says who may move, and can be undone.
- **Passing on**: the name is a button, with everybody and how many tasks each has in hand.

## What a stage asks for
Text · Table · File · Link · Photo · Video · Yes / No · Date · Location. A **table** has typed columns (or rows, after *Swap*), and the person can add rows. A photo or a file comes from the Library or the computer (note 14); from the computer it is also filed in the company's folder.

## A part for somebody else
*+ Sub-task*, or right click on one field → *Create sub-task*: what, who, by when, in one small window. It is a small task of its own (`…-S1`): **Delivery**, then **Review** by whoever gave it. For a field it asks for that same thing, what was typed goes along, and the answer **comes back into the field**.

## Data
- Keep the functions: `mkt_stage_accept`, `_save`, `_submit`, `_decide`, `_reassign`, `_move` (and its undo), `mkt_subtask_add`, `_deliver`, `_review`, `mkt_nudge`, `mkt_approver_reassign`. They hold the rules, the notices and the log.
- **Accept comes back.** Since 13 November the trigger `mkt_stages_engine_v2` turns every `todo` into `accepted` (*No Accept*). Loo brought it back on 26 December (accept, then start). So: those lines leave the trigger; `todo` is *Assigned* again; `mkt_stage_accept` works as it stands; new are `mkt_stages.started_at` and one function that sets it. `accepted` without `started_at` is *Pending*. Stages open on that day count as started.
- A sub-task needs the field it is for, that field's kind, and to be accepted and started as well; today it has a title and begins at `working`.
- The page's records are `mkt_events` in plain words. The formal log and its PDF stay behind the page's menu (note 20).

## Done when
- One task taken from New Task to Done by three people, with one sent back, one day moved and one sub-task: each sees the right button, and the records tell the story.
- Old tasks open without an error.
