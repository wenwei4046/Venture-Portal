# 05 · Work List

**Pictures** 05a list · 05b cards · 05c audit trail beside the pointer · 01e with the menu folded · 18d phone
**Design** `TotalTask.dc.html` (it also holds the logic of My Space and the Calendar) · **Portal today** `/marketing/projects`, `/marketing/tasks`, `/marketing/meeting-minutes`: three lists, one each

Everything Marketing is doing, of everybody, in one list. No filters: a search field, and the head of a column sorts.

## What stands in it
- **All · Task · Minutes · Campaign** in the bar. Minutes have *Marketing* as their company; they are *Done* once they are written. A campaign is *Planned* (In 5 days), *Running* (Day 6 of 23) or *Ended*.
- **Columns**: company (logo) · ID · name, with small signs for a linked campaign, linked minutes and open comments · assignee (who has it now) · status · date. Done ones go last.
- **Status**, in this order of importance: late in days (red) · not accepted (red, after 4 working hours) · Approval · Changes · Assigned · Pending · On the way · Done.
- **Search** finds a name, an ID, a person, a company or a status; a campaign also by its theme, products and offers.
- **List or cards** at the right of the bar; the choice comes back.

## The audit trail beside the pointer
Point at a row: a window with its stages, who, when, what was sent back and why. It stands at the **upper right of the pointer** and glides along, turns to the left near the edge, and **never covers that row**; the pointer goes through it. A campaign shows its days, theme, products, offers and tasks; minutes show decisions and who does what. On a touch screen and under 640 px there is none.

## Right click (or hold)
Comment · Pass to… · Link minutes · Link campaign · Delete (asked once more). For minutes also *New Task* and *Link a task*. Who may delete, and the 6 seconds of Undo, are the portal's (`mkt_may_delete`): a line is not there for whoever may not.

## IDs
| | |
|---|---|
| Task | `TSK-2990-2612-009` · one of a series `RCR-CONTS-2612-002-R04` · one of a product `MKT-CAR-2612-003-D02` |
| Part of a task | its task's ID with `-S1` |
| Minutes · Campaign | `MIN-2612-005` · `CMP-CAR-2612-002` |

The first three are the portal's own (`mkt_next_track`); minutes and campaigns get theirs the same way.

## Data
`mkt_board()` and `mkt_minutes_list()` as they are, plus campaigns (new). One row type for all three, made on the server.

## Done when
- A task changed on its page, in My Space or in the Calendar reads the same here at once.
- 500 rows scroll without a stutter; going back from a page returns to the same place in the list.
