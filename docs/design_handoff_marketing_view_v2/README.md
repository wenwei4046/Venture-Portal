# Handoff: Marketing View v2 (26 December 2026)

Marketing's whole desktop view in `wenwei4046/Venture-Portal` (`src/app/(portal)/marketing/`), drawn again: one calm, Apple-like look, fewer tabs, and a few new things (campaigns, comments, billing by product, product stories, the buddies' home). It was drawn with Loo between 24 and 26 December in three chats; this folder is everything they decided, in one place.

The live canvas (his account only): https://claude.ai/artifact/3ZsHJ6Q4my2H8p1tfHaScB. `design/` is that canvas as it stood on 26 December (version `1798292959-2a73`), with its pictures beside it.

## Read in this order
1. `CLAUDE.md`: how to work with this folder.
2. This file.
3. `notes/19-data.md` and `notes/20-questions.md` before any migration; `notes/21-in-his-words.md` for the why.
4. The note of the page you build, with its pictures in `screenshots/`, then its file in `design/`.

## About the design files
Everything in `design/` is a **working prototype in HTML**: it shows the look and the behaviour, it is not code to copy. Each `*.dc.html` is markup with `{{ holes }}`, `<sc-if>` and `<sc-for>`, then a class with React-like semantics (`state`, `setState`, `renderVals()`). **The class is the functional spec**: comments in it say why. `support.js` is the prototype's runtime and never ships.

To open it: `cd design && python3 -m http.server 8080`, then `http://localhost:8080/Main.dc.html` (everything, clickable) or any other file on its own. It needs a server because pages load each other; opened by double click it stays empty. Everything is in the folder but the font, which comes from Google.

**Fidelity: high.** Colours, sizes, spacing, words and motion are final. Its "now" is Thursday 24 December 2026, 5:05 pm, and the person signed in is Rachel, a manager.

## Every tab: what the portal has, what to do
| Tab in the design | File in `design/` | Note | In the portal today | Do |
|---|---|---|---|---|
| Menu, top bar, +, bell, account, Settings | `Main` | 01 | `components/mkt/shell`, `lib/marketing/nav.ts` | New look, new rows |
| My Space: by status, by week | `MySpace`, logic in `TotalTask` | 02 | `/marketing` (tiles, task table), `/marketing/tasks` | Replace |
| My Space: Home | `Home` | 03 | the room, lobby, visit, trophies and chat tiles | Replace with one page |
| Working Buddy | `Buddy` | 04 | `components/mkt/buddy` (InHub's 3D engine) | Keep the engine, new Settings page |
| Work List | `TotalTask` | 05 | `/marketing/projects`, `/tasks`, `/meeting-minutes` | One list for all three |
| Task | `Task` | 06 | `/marketing/projects/[id]` | Rebuild |
| Comments and the bell | `Talk`, `Main` | 07 | no comments today | New |
| New Task, Builder › Workflow | `NewTask`, `FlowEditor`, `WorkflowBuilder` | 08 | `/marketing/new`, `/marketing/workflows` | Rebuild |
| Minutes, Builder › Minutes | `Minutes`, `MinutesBuilder` | 09 | `/marketing/minutes`; a minutes belongs to one project | Rebuild |
| Campaign | `Campaign` | 10 | only a run period on a product project | New record |
| Calendar | `Calendar`, logic in `TotalTask` | 11 | `/marketing/calendar` | Rebuild, three views |
| Claim | `Claim` | 12 | `/claims` (payment requests) | New face, plus "attach to" |
| Performance: Overview, Ads, Products, Social Media | `OverviewPerformance`, `AdsPerformance`, `ProductPerformance`, `SocialPerformance` | 13 | `/marketing/performance`, `/marketing/analysis` | Rebuild |
| Library | `Library` | 14 | `/marketing/library` (13 fixed folder types) | Rebuild, free folders |
| Product | `Product` | 15 | nothing; stories are read in Analysis | New |
| Tracking Dashboard | `Tracking` | 16 | `/marketing/tracking`, `/marketing/team` | Rebuild |
| Billing, Builder › Product | `Billing`, `ProductBuilder` | 17 | `/marketing/billing`, `/marketing/products` | Rebuild |
| Pool | not drawn | 20 | `/marketing/pool` (Finance's page) | Keep as it is |
| The phone | `Phone` = `Main` at 390 px | 18 | `/mkt-app` | Last |

**Taken out of the menu, at his word:** Projects, Subsidiaries, Meeting Minutes, Content Tracker, Ideation Bank (24 and 25 Dec), Team Workload (25 Dec), Replace Person ("no need this le", 26 Dec), Meeting Rooms ("帮我 delete 掉 meeting room 这个 function", 26 Dec). The three builders became one tab, Builder. Analysis went into Products Performance. What happens to each page and its data: note 20.

## Why now is a good time to change the data
Read from production on 26 December 2026: 6 open tasks, all made on 13 December and at least five of them tests (*Testing 1*, *J to J* …; ask about *The Conts Sales Kit Design*); 3 workflows and 1 minutes template, trials too; 0 minutes, 0 files in the Library, 0 contents. Twelve people are on the roster. **There is next to nothing to migrate**, so tables may change shape now. Read the counts again before each migration.

## What he decided, by day
His own words: note 21.

| When | Decision |
|---|---|
| 24–25 Dec | Fewer tabs. "New Project" is **New Task**, "Total Work" is **Work List**. One task is one page, one line from the first stage to the last. A workflow that is saved can be picked in New Task. Pointing at a task shows its audit trail beside the pointer, never over that task |
| 25 Dec | New Task starts with **One-time / Recurring**; a workflow can be written on the spot, for that task alone |
| 25 Dec | Product: ask which brand first (2990, Carres), then its products. Spec, story and series descriptions are written here ("我要全部直接转过来这边") |
| 25 Dec | Performance is Overview, Ads (kept as it is in Lead Gen OS), Products and Social Media |
| 26 Dec | My Space has lanes: a task is **accepted, then started**; also **Waiting** (it comes back to me) and **Following** (my part is done, the task is not). This brings Accept back, which the portal took out on 13 November |
| 26 Dec | **Campaign** is a record of its own with an ID: company, type, theme, products, offers (discount, gift, voucher), photos, days. It stands alone or is attached to tasks by right click. An AI must be able to read it |
| 26 Dec | Library is **company → folder → file**, folders are free, no Minutes and no Office in it; companies are added here; every file shows what an AI reads in it |
| 26 Dec | My Space goes **by month**, so that what is done does not pile up, with a second view week by week |
| 26 Dec | Any days can be chosen on every date picker of Performance and Tracking |
| 26 Dec | Tracking: "这个最主要是要看每个人的 productivity" |
| 26 Dec | Billing: choose a company (Venture's own list), sell it products from the product list, price, recurring or one-time |
| 26 Dec | Claim: *Submit claim* (paid to me) and *Submit payment* (Finance pays somebody), each with an invoice, attached to a task, a campaign or nothing |
| 26 Dec | Right click on any part of a task, a campaign or minutes: **Comment** |
| 26 Dec | Working Buddy: InHub's settings back, made better |
| 26 Dec | My Space's third view is the **buddies' home**: snacks, trophies, visits, decorating, a small chat on the right; people can also **upload their own 3D models** into their room |

## Rules on every page
1. **Few words.** No line under a title, no hint on the page. Detail is one level deeper: a click, or the tooltip.
2. **Colour says one thing.** Red: late, or not accepted in four working hours. Blue: on the way. Brown: waits for a yes. Purple: sent back. Green: done. Always with an icon and a word.
3. **One orange button a screen** (+ or New). The next step is black, everything else grey.
4. **One list, one window.** Every choice uses the same list. A list or window opens at what was clicked and never covers it; on a phone it is a sheet at the bottom.
5. **Right click** opens the same list everywhere, *Comment* first. A finger held for 0.56 s does the same.
6. A figure nobody can know is `–` with the reason in its tooltip, never 0.
7. Office time (UTC+8). Due days count Monday to Friday, and a holiday does not move them (the portal's rule since 13 November). Only Tracking takes off holidays, and for one person leave. Office hours 9–1 and 2–6.
8. Money `RM 1,425.00`, days `24 Dec`, figures in Inter with equal widths, not in a mono face.
9. Nothing moves for somebody who asked for less motion. Escape closes the top layer only, and focus goes back to what opened it.

The portal's own rules stand above all of these: Server Actions, row security, permissions, `TABLE_READS`, `audit_register`, tests (repo `CLAUDE.md`).

## Build order
One row is one PR (or two), each shippable. Later rows need the earlier ones.

| PR | What | Notes |
|---|---|---|
| 1 | The look and the frame: tokens, menu, top bar, +, account, Settings › Appearance; today's pages stand inside it | 01 |
| 2 | Work List and the Task page, with Accept and Start, and sub-tasks for one field | 05, 06 |
| 3 | My Space by status and by week | 02 |
| 4 | New Task and Builder › Workflow | 08 |
| 5 | Comments, right click, the bell | 07 |
| 6 | Campaign and Calendar | 10, 11 |
| 7 | Minutes and Builder › Minutes | 09 |
| 8 | Claim with "attach to" | 12 |
| 9 | Tracking Dashboard | 16 |
| 10 | Library | 14 |
| 11 | Builder › Product and Billing | 17 |
| 12 | Product | 15 |
| 13 | Performance: Products and Social first, then Ads and Overview once their feed is agreed | 13 |
| 14 | Working Buddy's settings, then Home with Upload 3D | 04, 03 |
| 15 | The phone | 18 |

## Real or made up
- **Made up:** every person, task, campaign, minutes, claim, supplier, account number, bill, chat and comment; Social Media's figures.
- **Real, read on 25 December 2026:** Ads and the Performance Overview (from Lead Gen OS, except the two requests to approve), Products Performance (Houzs ERP for 2990; Kelana Jaya's visit log, its POS and AutoCount for Carres), 2990's and Carres's products and photos.
- So `design/` holds real sales, ad spend and salespeople's names. **Keep this folder in the private repo.** Replace every constant with live reads; none of them may ship.

## Files
```
README.md  CLAUDE.md  PROMPT.md
notes/         01–18 a page each · 19 the data · 20 questions, and what is not drawn · 21 in his own words
design/        the prototype: 25 pages, 11 style sheets, support.js, canvas.json, pictures/
screenshots/   one picture a state, named after its note: 02a, 02b … (18… = the phone)
sample-data/   the prototype's samples as plain JSON, for fixtures and tests
3d/            the home's furniture as three.js code, and where each piece is on its picture sheet
```
