# Speed: what a Marketing page asks for that nobody looks at (the user's point 17, "492 `_rsc` in 20 minutes")

- Repo `wenwei4046/Venture-Portal`, branch **`feat/marketing-v3-speed`**, pushed at **3d4e507c6**. **No PR yet.** Base: origin/main af9a96428; main has since gained #1376 and #1379 (not merged in).
- No migration. Nothing of this was ever run against production: every figure below is from a production build over a stand-in database.
- The brief: `briefs/round2.md`, `briefs/pace.md`, and the coordinator's task: measure → take off what nobody looks at, a click still answers at once → nothing refreshes while hidden or twice → a guard test → one dated entry in speed.md → numbers for the portal's own menu, HR's and Finance's views and the Revenue app, NOT changed yet. The PR is not merged by the builder.

## 1. The measurements

One Marketing manager, ten minutes of ordinary work (26 steps, 5 of them writes), the page's clock wound on. Per 20 minutes = twice these.

| ten minutes | `_rsc` before → after | database reads before → after | sets of the 7 permission reads |
|---|---|---|---|
| computer | **171 → 30** | 427 → 372 (server 333 → 312, browser 94 → 60) | 30 → 28 |
| phone | **98 → 16** | 810 → 335 (server 734 → 276) | 84 → 26 |

**Per person per 20 minutes: computer 342 → 60, phone 196 → 32.** Ten more minutes of nothing: 0 `_rsc`, 2 reads.
The computer's "after" is of the first changed build, before `useNews` and `MenuLink`: it has NOT been measured again on the last commit. The phone's too is older than `MenuLink` (a phone has no menu rows).

**What caused them, computer, before:** 146 of the 171 are the menu's rows. Next 16.4.6 asks twice for every `<Link>` in view (its tree, then up to `loading.tsx`), again for each after a `router.refresh()` (1 each), after a Server Action that revalidates or sets a cookie (2 each), and after five minutes. One open of the Work List: 18 requests = 9 rows × 2. After: 12 trees, 12 hovers, 5 clicks, 1 read again.

**To be told to the user as it is:** on a COMPUTER those requests cost **no database read at all**; they cost the app's server. So the 492 did not load the database, and taking them off barely lightens it (427 → 372). On a PHONE each one did: `generateViewport` → `getUser()`, 6 reads each, my own #1370; the app also drew three tabs whole at opening and after every write. That is mended here (theme colour from the cookie `vp-mkt-app`).

A page left alone, ten minutes, before: 8–10 `_rsc`; 2 reads (`att_me_today` every 5 min, hidden too); a task page 12 (`mkt_talk` once a minute); hidden 2. Home's chat, reckoned from its constants and not measured: about 60 while seen (thread each 15 s, list each 30 s).

**The feel** (first sign / page, ms; a read 45 ms, the way 40 ms)
- Computer before: menu rested on 0.26 s 30/82 · pressed at once 30/513 · list row 101/507 · back after a write 28/400. After: 13/373 · 14/427 · 13/405 · 14/422 · rested 0.17 s 11/356.
- Phone before: warmed tab 57 · list row 101/429 · tab after a write 31/354. After: 13/404 · 14/397 · 32/184 · More 18/85.
- The price: a row the hand rested on, and a phone's tab, have their page about 0.3 s later than before. The skeleton stands at once.

**The other views, unchanged, measured on the build of before**
- Principal, computer: 71 links in view, 49 ahead at opening + 20 within 8 s. Finance: 67 links, 37 + 20. HR: 23 links, 30.
- After one refresh, 15 ahead and up to 3 "usual pages" warmed WHOLE: 25 permission reads for that refresh (HR 24), and 3 again at the next page. This is where `prefetch={false}` + no warming would save the database.
- Principal's phone (`/fin-app`): 34 ahead at opening, 18 permission reads; 8 ahead on a refresh, none warmed.
- Revenue app: no links, no `_rsc`; one opening costs 47 permission reads (about 8 sets, 2 actions).
- In Finance's and the Principal's shell **one Server Action fires by itself on every navigation** (6 permission reads a page, against speed.md). Which component: NOT found. Look at `FinSidebar.tsx` and the shell.

**An idea to propose, not built:** one function answering the six permission reads in one call (a migration). Reckoned: about 150 of a computer's 427 reads, about 84,000 calls a day at the coordinator's 16,850.

## 2. What is changed (59 files, in two WIP commits)

- `components/layout/useOnItsWay.ts` + `components/mkt/shell/Coming.tsx`: a press on another page shows that page's own skeleton at once, whether or not anything was fetched ahead. Wired in `MktShell.tsx` and `MktPage.tsx`.
- `components/mkt/shell/MenuLink.tsx` (used by `MktMenu.tsx`): a row asks for its page only once the hand rests on it 60 ms; called off on leaving; on a click the page is marked as come, so it is not read twice (coded and unit-tested, NOT yet seen in a browser).
- 44 links in 23 files say `prefetch={false}`. The guard is `components/mkt/frame/ahead.test.ts`.
- `lib/fresh.ts` + `shell/useNews.ts`: menu counts, buddies and comments are read again once per event; on coming back only when what is there is a minute old. `useAgain.ts`, `BuddyHost.tsx`, `talk/store.ts`, `RouteFreshener.tsx`, `route-freshen.ts` follow it.
- Phone: `mkt-app/useAppFrame.ts` warms no tab; `app/(portal)/layout.tsx` `generateViewport` reads the cookie, not the account; `marketing/more/loading.tsx` counts itself.

**Tests that passed on this PC:** 53 files / 498 (layout, frame, shell, buddy, mkt-app, fresh, portal layout, route-boundaries); after MenuLink: shell + guard + mkt-app 7 files / 64, MenuLink + MktMenu 9.
**Not run:** ESLint on the changed files, the types (CI's), the other Marketing suites (Space, WorkList, Task, Claim, Billing, Library …), fin-app, COMMON's guards, `npm run ai:pages`.

## 3. The two leads on the freezes

**A. A Server Action awaited inside a transition: PROVEN.** `start(async () => await action())` holds back every navigation until it ends. Measured, Social Media › Read again held 6 s, then a press on Calendar in the menu:
- before: address, first sign and page all at **5,955–6,020 ms**: nothing moves.
- this branch: skeleton at **147 ms**, but address 5,868 and page 5,995 ms. My change shows the press was heard; it does not mend the wait. `useOnItsWay` takes the skeleton off after `STALL_MS` 15 s: a longer action not tried.
- The same pattern, found by reading, not each measured (under `components/mkt/`): `ads/AdsPublish`, `ads/AdsSetup`, `audit/AuditLog`, `content/ContentTracker`, `ideas/IdeationBank`, `plan/AssignmentPlan`, `project/BillCard`, `project/ProductProject`, `project/RunDay`, `replace/ReplacePerson`, `review/ChatReview`, `shell/MktViewName`, `subsidiary/CalendarLink`, `subsidiary/ClientEdit`, `subsidiary/KeyDatesWindow`, `task/TaskMinutes`; also `mkt-app/More`, and outside Marketing `pwa/PortalPushRow`, `PushAsk`, `layout/AccountMenu`, `ViewAsPersonPicker`. `perf/useDays` is being mended in #1375.
- Proposal, NOT made (the coordinator wants it with numbers first): one shared hook shaped like `useTransition` but built on state (busy true/false round the awaited action), one import a file; guard: no `start(async` / `startTransition(async` in Marketing.

**B. The address waiting for the redraw: NOT PROVEN.**
- Builder › Workflow, a person chosen, its autosave under way (1 action in flight, checked) and the redraw held 6 s: ‹ answered in 14–19 ms, the menu in 28 ms (page 389). **So the autosave in flight is not the freeze.** Next drops a pending action when a navigation comes.
- Still to measure, and what #1382's builder described: the press AFTER the save has come back, when the router's memory is empty and the page's own read is slow. Only then would `useSearchParams` wait for the redraw.
- Pages that keep their place by `pushState` + `useSearchParams`: `flow/BuilderTab`, `billing/useBillAt`, `calendar/Calendar`, `claim/ClaimPage` + `useClaimAt`, `home/Home`, `perf/Ads`, `perf/Products`, `product/useProductAt`, `tracking/useTrackAt`.
- Proposal if it proves true: one shared `useSearch()` in `frame/`, following the browser's address itself, shaped like `useAddress` in #1382.

**Do not use from `still.mjs`:** the line for Ideation Bank (0 actions were in flight: the Save had not gone out, so its quick answer says nothing); My Space's (whether its action was in flight was not checked); Billing's never ran (the button "Add Fair package" was not found).

## 4. What is left, in order

1. `git fetch && git merge origin/main`; then `npx vitest run src/components/mkt/frame/ahead.test.ts`: it names any new link without `prefetch={false}`. Clashes are likeliest in one-line link changes and in `MktMenu`, `MktShell`, `BuddyHost`, `useAgain`, `talk/store`.
2. `src/components/me/useMe.ts` line 103: today's punch is read every five minutes while hidden too. Only when `document.visibilityState === 'visible'`; a test.
3. Lead B's missing measurement (`still.mjs`: after the pick wait until nothing is in flight, then hold `mkt_workflows`, then press ‹). Put A and B to the coordinator before changing them.
4. The Server Action that fires on every navigation in Finance's / the Principal's shell: find it, report it.
5. Rules: a dated entry in `.claude/rules/portal-wide/speed.md`; `.claude/rules/marketing/marketing-app.md` (warmed tabs and the theme colour: mark what is replaced); `marketing-view.md`; `docs/DESIGN.md` › Navigation feedback.
6. ESLint on the changed files, the suites not run (section 2), `npm run ai:pages`.
7. If the tools are at hand, measure computer, phone and feel once more on the final build. If not, the PR must say which build its numbers are from.
8. Push, open the PR with the numbers, do not merge.

## 5. Traps

- `next dev` fetches nothing ahead: measure only on `next build` + `next start`.
- Git Bash turns `/marketing…` arguments into Windows paths: `export MSYS_NO_PATHCONV=1`.
- A hover warm (`router.prefetch`) pressed before its tree has come reads the page twice; that is why `MenuLink` uses `<Link prefetch={state}>`.
- Hold `current_permissions` to slow any action, a page's own read (`mkt_workflows`, `mkt_bill_book`, `mkt_board`) to slow a redraw.

## 6. Outside git

`handoff/speed-tools/` (copies, about 210 KB, no real key in them): `px/stand.mjs` the stand-in on port 8165, `px/samples.mjs` its data bundled from `src/test/mkt-sample*` by `px/entry.ts`, `px/app.mjs` build/start over it, `px/guard.cjs` which refuses every host but this one, `work.mjs`, `feel.mjs`, `views.mjs`, `idle.mjs`, `still.mjs`, `lib.mjs`. They hold this PC's absolute paths (`app.mjs`, `lib.mjs`) and need them changed. `app.mjs build` writes `ignoreBuildErrors` into `next.config.ts` and puts it back: if a build is killed, check that file before committing.
The builds themselves are not kept. Everything of mine is stopped (3287, 3288, 8165).
