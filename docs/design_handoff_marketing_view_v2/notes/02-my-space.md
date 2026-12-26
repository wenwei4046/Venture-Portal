# 02 · My Space: by status, by week

**Pictures** 02a by status · 02b by week · 02c right click · 18a phone
**Design** `MySpace.dc.html` draws it; `TotalTask.dc.html` fills it: `lanes()`, `next()`, `sent()`, `monthOf()`, `turns()`, `weekBoard()`, `movesOf()` · **Portal today** `/marketing` (tiles and task table), `lib/marketing/my-space.ts`, `task-table.ts`

Only what one person has a part in. The Work List is everybody's.

## By status: seven lanes
| Lane | A task is here when |
|---|---|
| **Assigned** | it was given to me and I have not accepted it |
| **Pending** | accepted, not begun |
| **On the way** | begun, or sent back to me (*Changes*) |
| **Approval** | it waits for my yes |
| **Waiting** | somebody else has it and it comes back to me: a later stage of mine, a later yes of mine, or what I handed in waits for a yes |
| **Following** | my part is over, the task is not |
| **Done** | finished, and I had a part in it |

- Four columns on a computer: Assigned over Pending · On the way over Approval · Waiting · Following over Done. A lane with nothing in it is not drawn; when Assigned is empty, the person's own buddy sits there. Waiting and Done fold on a phone.
- Order in a lane: what was just handed on, then late, then not accepted, then the soonest date. Done: the newest first.
- **A card**: company logo, how long ago it came and from whom (a face), name, stage, due day, the way it goes as small bars (green done, blue now, brown waits, grey to come; in Waiting with the faces of who has it and where it is mine again), one button.
- **The button** is the next step itself: Accept · Start · Continue (something still has to be filled in: opens the page) · Pass to Aina · Send to Rachel · Finish · Review. Waiting has a bell: Nudge, at most once an hour (`mkt_nudge`; today a manager's only, here for whoever waits).
- **Drag** a card (a finger holds it first) to its next lane: the same as its button. From *Assigned* it may go straight to *On the way*. A lane it cannot go to does not light up; while something is still to be filled in or looked at, the card stays.
- **Right click**: Comment · Accept / Start · Nudge · Pass to… · Link minutes · Link campaign · Delete (asked once more).
- Where it goes after a step it glides; out of sight, a note says where it went.

## By month
- ‹ December › in the bar. A month is its weeks, Monday to Sunday; a week belongs to the month its Monday is in (as `plan-weeks.ts`).
- A month shows what is due in it. **This month also shows what is late from before and everything going on now.** Only what is accepted and not begun waits in its own month; the small number at › says how many are ahead.

## By week
- What I finished each week, and what is still to do. Four or five weeks side by side, this week on black, each a list going down: **To do**, then **Done**, one line a stage I took: logo, name, stage, day. All done: a green tick.

## Whose space
The face in the bar. Managers may look at anybody's; staff at their own.

## Data
`mkt_board()` has most of it. Two things are missing, *Assigned* and *Pending*: since 13 November a trigger accepts every stage by itself. Note 06 says what changes. *Not accepted* turns red after 4 working hours, as it did before that.

## Done when
- One task is in one lane only, and the counts add up to the tasks the person has a part in.
- The menu's count is the Assigned lane's.
