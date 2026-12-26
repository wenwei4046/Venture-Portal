# 11 · Calendar

**Pictures** 11a day by day · 11b full month · 11c by company · 18f phone
**Design** `Calendar.dc.html` draws it; `TotalTask` makes the days: `plan()`, `full()`, `byCompany()` · **Portal today** `/marketing/calendar` (Year, Month, Week, Day, Agenda)

When somebody has to do what, and which campaign runs. The same tasks, minutes and campaigns as everywhere; nothing is entered here twice.

## Three views, at the right of the bar
1. **Day by day**: six weeks as small days with dots at the left, the list of days at the right, the running campaigns above. Choosing a day brings it to the top of the list.
2. **Full month**: seven days a row, as in Google Calendar; the whole month in the window, weeks of equal height. Every campaign is a bar in its company's colour, a day's tasks right under it; a day with more says *+3*. Never a grey bar with a cut-off word.
3. **By company**: a row a company, a column a week, four weeks. A campaign takes the weeks it runs in, a task stands in the week it has to be done.

## Rules
- On a day: a stage that is due, a yes that is waited for, what is still to come (pale), a meeting. **Late work stands on today**, in red.
- One person's by default; the face changes whose, a manager can see everybody. One company or all.
- **Pull over some days**: a new campaign for exactly those. The + on a day, or right click: New Task · New Minutes · New Campaign.
- HR's public holidays (`att_holidays`) in red with their name. They do not move a due day.
- **Keep the portal's drag** of 24 December: a card taken to another day moves its stage (`mkt_stage_move`), with Undo. Pulling over empty days is the new campaign.
- ‹ › goes by the view: a month, or four weeks. *Today* shows only when today is out of sight.

## Data
`mkt_board()`, minutes, campaigns, `att_holidays`. Today's calendar also has the companies' key dates (`mkt_key_dates`) and planned contents (`mkt_contents`): neither is drawn. Show key dates as a quiet line with the holidays, and ask about the contents (note 20). The calendar links for the PICs (`/cal/<code>`) keep working.

## Done when
- The same day holds the same work in all three views.
- An ordinary month fits the window at 1440×900, and still says two things on its busiest day. One with many campaigns may scroll.
