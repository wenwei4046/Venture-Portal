---
paths:
  - "src/app/*/mkt-app/**"
  - "src/app/*/marketing/more/**"
  - "src/components/mkt-app/**"
  - "src/components/mkt/shell/**"
  - "src/lib/mkt-app/**"
  - ".design/marketing/design_handoff_marketing_phone_app/**"
---

# Marketing tab — the Marketing app (Marketing's view on a phone)

Marketing's pages, at their own addresses, in the app's frame: `src/components/mkt/shell/MktShell.tsx` (`phone`), `src/components/mkt-app/` (the five tabs, More, Me, the way back), `src/lib/mkt-app/` (which page is a tab, the history). The visual spec is `docs/design_handoff_marketing_view_v2/notes/18-phone.md` and pictures 18a–18o, `design/Phone.dc.html`. Everything `marketing-view.md` decided holds here — it is the same view, not a second one; how its writes are gated is `../portal-wide/permissions.md`, the installed app `../portal-wide/pwa.md`.

Read this before changing anything it covers, and again in every full scan of such a change (a review, QA, an E2E audit) — CLAUDE.md › Rules by tab. New decisions are added here, dated, never to CLAUDE.md.

**V2 — THE PHONE (2026-12-27, PR 15 of Marketing View v2 — note 18, pictures 18a–18o; note 20's question 4, gone by its suggestion: keep the app's frame, put the new pages inside; no migration).** Until then `/mkt-app` was an app of its own, with every screen written a second time (THE APP, 28 Nov — gone with its code; what of it still holds is at the foot of this file).

- **One set of pages.** A page of Marketing's is drawn once and folds by the width of its own box (700 px and less — a container query, never the screen). On a phone the same page stands at the same address in another frame: `wearsMktShell(user, phone)` (lib/one-app.ts) puts `MktShell phone` round it, on `/claims` and the portal's pages it keeps too. **A page that does not fit is mended in the page**, never drawn again for the app; a new page of Marketing's is in the app the day it lands. `/mkt-app` only leads on (`mktAppPlace`): an old notice, a bookmark, an installed copy.
- **The frame.** Five tabs float over the page — **Tasks** (`/marketing`), **Projects** (`/marketing/projects`), **＋** (New Task, New Campaign: `MAKE`), **Space** (`/marketing?home=1`, a visit, a chat there), **More** (`/marketing/more`, the one page a computer has not: the menu's rows but for those a tab is, the person with today's punch, the view's name, Settings, Working Buddy, Memos, the password, *Phone notifications*, Sign out). `lib/mkt-app/tabs.ts` says which page is a tab; a tab, a row and ＋ stand only where their page opens for the viewer. **Every other page is opened over them**: no tabs, ‹ in its bar. A window something new is made in (`/marketing/new`) stands over Projects.
- **The bar** is the page's own (`frame/Bar.tsx`, `useFrame().app`): no menu button, no ＋ on a tab, today's punch on Tasks (*Clock in* → *In 09:02*, a press opens Me on its camera), one bell. **A title gives way to wide days, whole, never half of it** (`useRoom`, `data-tight`): *Tracking* beside *13 – 27 Dec*.
- **An address a screen says where it stands** — so a link, a notice, a reload and a new release all open on it, and `useUpdatePlace` (pwa.md › THE PHONE APPS SAY WHERE THEY STAND) is not needed here: another page is another address, and `AutoUpdate`'s general rule holds.
- Its size of text is the person's own (`vp-mkt-look`) but never under *M* (`phoneLook`): what is pressed keeps its 44 px and what is typed in its 16.

**THE WAY BACK — ONE STEP A LAYER (2026-12-27 — `lib/mkt-app/way.ts`, pure, tied to the browser by `components/mkt-app/useWay.ts`).** The browser's history is the way back through the pages; two things are ours.
- **A layer is what calls `useEscape`** (`components/hrv/overlay.tsx`): a list, a sheet, a window, a photo, Me, a page's second side. Each has one step; the phone's Back closes the top one, as Esc does. So whatever opens over a page **calls `useEscape` and nothing else** — no history of its own.
- **A page that keeps its place in its address** (Tracking, the Library, Product, a claim's window) pushes its own steps; its layer says so (`useEscape(…, …, true)`; `FormWindow stepped`) or Back would go one too far.
- **A step whose layer was closed on the screen stays, empty.** It is never taken back by itself — a Back sent a moment after a button's press undid the page that button was on its way to (THE PHONE'S BACK, 28 Nov, lived with that). The next layer takes it over, the next page takes its place, Back goes past it.
- **‹ is the phone's own Back** where something of the app's lies under the page; opened by its address, ‹ leads to the page it names (`back`, else More). **Tasks lies under every tab**: from it a tab is a step, from one to another it is not, and Back from any of them is Tasks.
- `history.back()` and `go()` called by a page are watched and go past our empty steps; nothing else of the browser's is changed. **In a test the phone's Back is Playwright's `page.goBack()`**, never `history.back()` in the page.
- **A page's second side with the screen to itself is a layer**: what customers see (Product), what a person sees (Builder), the chat on Home; a series opened in Product's list too, in the app alone.

**WHAT A THUMB NEEDS (2026-12-27, note 18).**
- **Everything pressed is 44 px, by one rule** (`globals.css`, `@media (pointer: coarse)`): what is drawn smaller is pressed as far as that round it, unseen, and nothing drawn moves. It weighs nothing (`:where`), but what a control's own `::after` leaves unsaid it gives: one that draws a mark names all its sides and its z-index (else a tick at the right stands at the left, on a touch screen alone), a link that lies over its whole row is `position: static; isolation: auto` (`frame/finger.test.ts` refuses both). What scrolls sideways clips it: there the thing itself is 44 px. Drawn as the pictures have them: a view toggle is 40 × 44; a campaign or a task in the Calendar's *Full month* is pressed through its day; a day of Tracking's *Next 4 weeks* is as wide as it is drawn and 44 high — side by side, 44 across would have given a tap to the day after it.
- **What a mouse brings up is seen without one, or is not pressed** (`@media (hover: none)`): a control at `opacity: 0` still takes the finger — the × of a line in the Builder stood unseen at the end of its name and took the line away. In a table there the × comes with its name being written in; the Library's tick comes with *Select*.
- **A finger held is the right click** (`useMenu`, 0.56 s), with the list it would open; in the app nothing of the phone's own comes up on a button or a link that stays inside.
- **Lists, small windows and panels are sheets from below** (`frame/onSheet.ts`, 700 px): their scrim closes them only by a press begun on it, their foot stands on the phone's bar and on its keys (`--keys`, `useKeyboard`). A form is the whole screen.
- **What a page keeps at its foot stands on `--mv-foot`** — the room the tabs and the phone's own bar take; 0 on a computer —, never on a bare `--safe-bottom`: a bar, a message (`Say`, its height kept free under the page), the buddies' tab. The tabs tuck away as one reads on (`useTuckOnScroll`).
- **Nothing scrolls sideways** but Ads' own table, the days, and a line of chips drawn so (Product's kinds). Nothing typed in is under 16 px.
- **The phone's status bar** takes the page's ground, and a sheet's white under a window over the whole screen (`useStatusBar`, `useStatusBarHold`).
- **The Working Buddies come out on Tasks**, standing on the tabs: those are no part of the page they ask about (`ground()`, `buddy/corner.ts`); they make way behind them, and come down to the foot of the page when the tabs do. On Space they are in their house.

**HOW IT IS CHECKED (2026-12-27).** At 390 × 844 and 360 × 740 with touch, on Chromium and WebKit: every page beside its picture; what is pressed under 44 px, typed in under 16, or runs off sideways; Back through every layer and page; accept → start → fill in → pass on with one thumb (every press lay between y 510 and 793 of 844). Tests: `mkt-app/MktPhone.test.tsx` (the shell with its tabs), `lib/mkt-app/{way,tabs}.test.ts`, `frame/Phone.test.tsx` (sheets, the bar's room), `frame/finger.test.ts`, `buddy/corner.test.ts` › *on the Marketing app*, `lib/one-app.test.ts`, `lib/safe-area.test.ts`.

**ON PURPOSE NOT AS THE PICTURES (2026-12-27).** The menu does not come in from the left and My Space, the Work List and Home carry no ＋ in their bar: the five tabs are both. *Tasks* and *Projects* keep the words the app had (their bars say *My Space* and *Work List*). *Phone notifications* and Memos stand under More: a computer has its own places for them.

## What holds from before (THE APP, 2026-11-28 — the user, sending the handoff "Marketing View 电话版设计": "open a worktree do this")

- **It is Marketing's face of the ONE app** (pwa.md › ONE APP), never an install of its own. **Who opens it** (`opensMktApp`): an account in Marketing's view (`isMarketingView`) holding Marketing's cell — asked before HR's. Signed out, the sign-in comes back to it (the login page's `RETURNS`). Anybody else gets the portal's phone shell.
- **The switchers** say *This app* in it and *The Marketing app* everywhere else (`phoneWhere`, lib/view-switch.ts).
- **A push** of a Marketing task, a comment or a claim opens through the start (`pushUrl` → `/?open=mkt:` / `claim:` → `mktOpenPlace`): the same page on a phone and on a computer, in whichever frame that is.
- **Each write is the module's own Server Action**, and its button shows only where the action would let it through.
- **The punch and one's profile are Me's** (`components/me`, as in every phone app of the portal): the fence, the photo, a reason. A login of one's own with a People record only (`loginIsPersonal`), never while viewing as somebody.
- **Viewing as a person** is their screen, read only: the banner, no ＋, no Me, nothing told or read again.
- **The first open asks for notifications** (`PortalPushAsk`), never while viewing as somebody.

**EVERYBODY IN MARKETING OPENS A TASK (2026-11-28 — asked whether a staff member's ＋ should show, the user: "yes everyone can open task").** Marketing · Staff ticks Marketing view › Projects · Create (the cell `marketing.create`) beside its View and Edit — saved on People › Permissions as the Principal at 22:20 (template version 2 → 3; a template's ticks are data, so no migration). Its holders get ＋ on the phone and **+** on the computer, where a task's stages may name anybody on Marketing's roster and their approvers (each stage's person accepts it; Tracking shows it all). That day none of the template's nine people had a login yet: nobody's screen changed until HR invites them.

**A TILE AND A ROW ARE THEIR NAME (2026-11-28 — shown More's tiles with and without the line under each name, the user: "b, do the same things to finance and hr app as well"; DESIGN.md v4.303 › No descriptions on the page › The phone apps).** No line under a row says what it is; a row carries at most a live value (Claim's number waiting, *Clock in*, the notifications' state). The HR app, the Finance app, Me and the Lead View app went the same way the same day (`../hr/hr-app.md`, `../finance/finance-view.md`, `../hr/attendance.md` › ME, `../leads/lead-view.md` — the user: "yes, do lead view app as well"). Test: `src/lib/no-page-descriptions.test.ts` › *no descriptions in the phone apps*.

**Gone on 27 December with the screens they described** (the git history has them whole): what the app read and how each screen was drawn (`loadMktAppData`, `MktAppLive`, the model), Claim's own form and cards, the Space tab with its cover, avatar, status, wall, lobby and visit, the Quick and Recurring task sheets, Back as `BackStep` nested (*no layer hangs on another being shut*), the placeholders *isn't drawn for the phone yet*.
