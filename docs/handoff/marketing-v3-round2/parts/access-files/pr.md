Marketing View v2, the second round — the user's 17: "全部人都可以看，不需要只有 manager 可以看。因为到时候其实我在 permission 那边也可以关掉一些人，控制谁可以看、谁不可以看。所以现在其实是变成，只要是 marketing 的人都可以看到完，除非我关掉." And point 5 of his live test: "Meta busy 时 Social Media 从 55,892 掉到 15,246，还显示红色 ↓47%。缺 platform 就写明，不显示升跌 %."

## What changes for people

- **People › Permissions › Marketing view** has four new rows: *Performance · Overview*, *Performance · Ads*, *Performance · Products*, *Performance · Social Media*. All four are ticked for both of Marketing's titles, and for Ultimate full access, which had the pages. Until now the money stood on *Manager tools*, so opening it would have opened Tracking, Builder and Billing too: those and Pool stay the managers'.
- **A box off** — for a title, or for one person in their own window — takes that page out of the menu and the phone's More, closes its address, takes its card off Overview (which then does not read it), its answers from their AI, and its figures from the database. *View as a person* shows the pages come and go with it.
- **`/report`** (the Sales & Marketing Report) stays everybody's in Marketing, as since 10 December — while Overview, Ads and Products are all open to that person: it is made of the three, so one of them off closes it too, and its tool.
- **When Meta is busy**, the last figures it gave whole stand, with their hour (*Instagram as of 4:50 pm*). Where there are none, the platform, the brand or the outlet is named beside every sum it is missing from (*without Instagram* · *without 27 Dec*) and in a chip (*Instagram is missing*), and nothing is said to rise or fall.
- The time in the bar of Products says when its rows were read, and pressing it reads them again without loading the whole page.

## What a Marketing · Staff login can now read that it could not

(On 27 December no login of that title exists; two managers have one.)

- **Overview**: what was spent on ads, the inquiries, the visits, the orders and the sales of every outlet — the 2990 and Carres showrooms, DC, IR — by the day, a year back, and the rates between them; and **every showroom salesperson by name, with their visits, orders and sales**.
- **Ads**: every campaign, ad set and ad of the outlets' ad accounts, by name: what it may spend, what it spent, what it brought, whether it runs.
- **Products**: what 2990 and Carres sold — product, size, fabric, modules, the showroom or the fair, the buyer's state — and for how much, with Carres' salespeople.
- *Read again* on the three of them.
- In the database, and so through their AI: `mkt_perf_outlets()` (new) and `mkt_perf_goods()` (it asked for a manager). `report_erp_read()`, `report_products_read()` and `/report`'s own `report_read()` — with every customer's name, number and remarks — answered them already and still do, while the pages they belong to are open.

## What Meta did not give

- **Why it happened**: *Read again* lets go of what is kept; Meta was busy for part of it; the part that came was shown as all there is, kept so for a quarter of an hour, and held against a month that had both platforms.
- **Busy is told from refused** (`pages()` › `passing`). What Meta was too busy to give makes an answer that is not whole: **nobody keeps it**. A permission Meta wants is kept and named, as before.
- **The last whole answer** stands under a key of its own that *Read again* does not let go of (`lib/report/meta-kept.ts`): the posts, the list of the Pages, the ads, what runs, the outlets' ad spend. A busy morning has yesterday's, and today is what is missing. Refused, nothing is asked again within the minute.
- **A rise or a fall is said only between sums made of the same** (`lib/marketing/gaps.ts`): one day of one account missing from either side is enough to say nothing. A figure Meta never gives of an account is in neither, and the rest is still compared.
- The same on Social Media (tiles, chart, platform table), Overview (tiles, costs, both cards), Ads (the steps, the table and its *Compare*), the phone, and `marketing_performance` for an AI (`without`, `as_meta_last_gave_them`; of the days before only what can be compared).
- Behind Meta's last answer the outlets' spend has Lead View's copy, which now comes with the hour it was taken. `/report` reads by the same function and has the last answers too; it says nothing of them.

## What it costs the database

`report_read` was the danger. On production since the morning's restart: 38 calls of 1.4 s on average, 5.4 s at most; `report_erp_read` 30 of 0.9 s. With production's bodies, indexes and numbers of rows in PGlite (the rows made up): 2.2–2.5 s for 400 days whatever days were asked, an answer of 6.5 MB, +137 MB of memory at its peak, three quarters of it to work out how fast every message was answered, which Performance never showed. Overview and Ads asked for it at every opening, so **two or three opened at once were 300–400 MB and 2–5 s of the processor each on a machine of 1.8 GB** (that it was the cause of the restart is not proven).

**One opening now**, the first in five minutes:

| Page | Questions | Time in the database | Rows | Answer |
|---|---|---|---|---|
| Overview | 5 | 0.25 s | 3,050 of the outlets, 370 orders | 0.4 + 0.3 MB, the board and the contents |
| Ads | 3 (0 after Overview) | 0.17 s | the same | 0.7 MB |
| Products | 4 | 0.2 s | 540 orders, 1,250 sold visits — a year: a brand opens on everything it sold | 0.4 + 0.2 MB, the two product lists |
| Social Media | 2 | 0.08 s | | the board and the contents |

**Every other opening within five minutes, by the same person or another: nothing.** The rows are kept in the server's memory (`performance-kept.ts`) and asked for once — a page warmed under the pointer, read anew behind itself, the next page over the same days, twelve people at once — and handed only to those the database answers alike (the same pages of money open, nothing of the CRM's or Lead View's; an AI's question and *View as a person* are asked each time). *Read again* lets go of what is older than half a minute. Other days than a page opens on are read when they are picked. `performance/asked.test.ts` counts the questions, as it counts Meta's.

Also in: an order's lines find their product by the index that was already there (1,492 → 104 ms for 400 days), for `/report` too. **Only written down**: `/report` itself still reads its 400 days with every reply each time it is opened, and is in the reach of everybody in Marketing.

## The database

`20261227203000_marketing_performance_for_all.sql`

- Rows by name, no reseed: five in `permission_page_tabs` (their six old ones go), four in `permission_tab_cells`, the ticks of `mkt_manager`, `mkt_staff` and of any other template that keeps ticks for these pages; those templates' `version` + 1.
- New: `mkt_perf_pages()` (which of the four are open to whoever asks: Marketing · View and the page's own box; the readers' alone) and `mkt_perf_outlets(p_from date)` (`authenticated`; no customer's name, number, remark or order, no sheet's link).
- Changed from production's own bodies: `mkt_perf_goods` and `report_scope` (one statement each), `report_products_read` (its gate, its index), `report_erp_read` (its gate, its lines, its index).
- **It goes before the merge.** The app that runs now keeps answering everybody in between — held to the letter in the suite. Run again, it changes nothing.

## Social Media back to Overview stood still (his point 10)

The page did it by itself. While a Server Action that is awaited inside `useTransition` has not answered, React holds every other transition back, and a click on a link is one: no address, no skeleton, nothing. Tried in a tiny app of the same Next 16.4.6 with the portal's settings: a click 0.3 s after an action of 6 s showed nothing for 5.7 s; the same action outside a transition, after `router.refresh()`, or while the page pointed at was still being warmed, 11–15 ms. On Performance that action was *Read again*. It answers in a moment as a rule; while the database stood still, 17:02:45–17:04:26, it could not. (No chart is measured in a loop, and every wait for Meta has an end.)

*Read again* now runs outside the transition (`useReadAgain`, on all four pages): a link pressed meanwhile moves at once. It is under way until the page with the new numbers is in, 20 seconds at most; then, or refused, the bar says *Could not be read again* and what was there stands — a late answer still takes its place.

## Checked

- `validate-marketing-performance-for-all.mjs`: 88 checks — who may and may not, for a title and for one person, the refusals, what is handed over and what never is, the other readers of the report, production's md5s, run twice. Each of 31 lines of the migration taken out in turn is noticed.
- The new reader against the old one through the pages' own reckoning: 360 spans of made-up days, 24,547 outlet days, none different.
- Meta busy: his own numbers in a test (55,892 stays; 15,246 when there is nothing to stand in, named, no per cent); the last whole answer tried on Next's real cache too, not only on the tests' model of it.
- *Read again*: a link pressed while it waits changes the address, on Social Media and on Products; its end, a late answer, a refusal. All five of these tests fail on the pages as they were.
- What is kept: who it is and is not handed to, for how long, twelve at once, a refusal; the same outlets come out of the same frozen rows twice.
- Vitest: the registry's guards, permissions, the connector, `lib/marketing`, `lib/report`, `lib/mkt-app`, `components/mkt`, the Marketing and People pages. ESLint clean; `npm run ai:pages` run.
- Looked at, with made-up figures: Social Media, Overview and the ads' table with something missing and with the last known, at 1440, 1024 and 390 px; Overview with three, two, one and no card; People › Permissions' new rows.
- `Space.test.tsx` (of #1374) waited 340 ms for a press that is quiet for 350 and failed on a fast run of CI: it waits 400 now.

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01Gi6ixbgJnubLrSgcLMJwsx
