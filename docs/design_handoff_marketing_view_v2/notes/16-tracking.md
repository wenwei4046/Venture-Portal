# 16 · Tracking Dashboard

**Pictures** 16a now · 16b next 4 weeks · 16c one person · 18l phone
**Design** `Tracking.dc.html`, `tracking.css` · **Portal today** `/marketing/tracking`, `/marketing/team` (Team Workload, taken out)

Loo, 26 Dec: what everybody is doing, overdue, at risk, on track, and "**这个最主要是要看每个人的 productivity**". Managers only.

## The page
- Three tiles: **Overdue · At risk · On track**. Pressing one lists those jobs instead of the people.
- The people, the most productive first: a ring with the figure, what they work on, its state, when it is due, small dots for the rest of what they have. Another figure can be shown in the ring: *On time* or *First-time OK*.
- At the right the team, or the person chosen: the figure by week, their open jobs, *To approve*, *On time*, *First-time OK*, *Next free*. One level deeper: the jobs behind each figure.
- **Next 4 weeks**: a cell for each person and working day: Free · Full day · Too much · Away.
- One company, any days. A bell nudges, and the nudge is written on the task.

## How each figure is made
| Figure | Is |
|---|---|
| **Productivity** | planned days of the stages finished ÷ working days in those days. **100% = as fast as the workflow plans.** Leave and holidays do not count against anybody |
| … under 10 working days | the days of work finished, not a percentage: one job more or less would decide it |
| … with one company chosen | the *share of time* for it |
| On time | stages handed in by their due date ÷ all handed in |
| First-time OK | approved without changes ÷ all that needed a yes; from 3 on |
| **Overdue** | its day has passed |
| **At risk** | not accepted for 4 working hours · due today · waits for a yes for over 8 working hours · fewer working days left than the stage is planned for · sent back with less than 2 days left. The reason is in the tooltip |
| Load | a stage's planned days spread over the days it has; over one day's work a day is too much |

It measures **against the plan, not the number of tasks**: a two-day film is not one point like a five-minute post. So it is only as fair as the days written in the workflows. Show the tooltips, and look at the figure together with *First-time OK*.

## Data
- Planned days: `mkt_stages.sla`. Finished: `done_at`. Handed in and sent back: `submitted_at`, `ver`, `changes`, `mkt_events`. Who approved, and how long it took: `mkt_events`.
- Leave and holidays from HR (`att_holidays`, the leave tables) through one DEFINER function that returns days only, never a reason.
- Work it out in the database, one function for a range of days.

## Done when
- One person's month, counted by hand from the tasks, gives the same percentage.
- Two weeks of leave change nobody's figure.
