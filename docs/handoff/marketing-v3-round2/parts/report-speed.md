# V, speed: report (27 Dec 2026)

## 1. Branches and PRs (neither merged)
- **#1389** `feat/marketing-v3-speed`, last commit 729e04d88: nothing is fetched ahead.
- **#1390** `feat/marketing-v3-still`, last commit 36c0324e0: lead A, cut from origin/main.
- CI was green on both before the last merge of main (heads ee6ff0793 and a94b61cb1). Both now hold main 3b2787f0e (Claim, #1378, included); CI is running again on these heads.
- After that merge I ran frame (with the link guard), claim, shell and mkt-app: 292 passed on speed, 279 on still. Claim brought no link the guard refuses.

## 2. The note's steps
1. Merge and guard: done. One new link without `prefetch={false}`, in `sold/Sold.tsx`; fixed.
2. `me/useMe.ts`: today's punch every five minutes only while the page is seen. 3 tests.
3. Lead B: measured, did NOT reproduce. Address and page after 12-26 ms in three forms: Builder › Workflow with the save under way (20), with the save just back (26), Billing being read again by itself with its read held 6 s (12-13). Nothing changed for it. **The Builder › Workflow freeze is still unexplained.**
4. The Server Action that fires on every navigation in Finance's and the Principal's shell: `src/components/layout/FinSidebar.tsx:24-41`, `useWaitingRequests`, calls `waitingRequestCount()` (`src/app/(portal)/payments/requests/waiting-count.ts`) with each new path. It reads the account and the whole Payment Requests list, for the number in the sidebar. Reported, not changed.
5. Rules: `portal-wide/speed.md` (a dated entry in each PR), `marketing-app.md`, `marketing-view.md`, DESIGN.md › Navigation feedback and v4.374 (#1389).
6. ESLint, types of the changed files, suites, `ai:pages`: done (section 5).
7. One build, of ca568ae64 (the last code commit before the merge of main), measured.
8. PRs open, checks read.

### Numbers (one manager, ten minutes, production builds over the stand-in; before = af9a96428, after = ca568ae64)
| | `_rsc` | database reads |
|---|---|---|
| computer, 40 ms to the server | 171 → 33 | 427 → 360 |
| computer, no distance (as "before" was taken) | 171 → 42 | 427 → 429 |
| phone | 98 → 16 | 810 → 333 |

- A first computer run gave 40 and 413, with the phone run and test suites going beside it; the two rows above were run alone. The phone figure is from that shared run.
- The note's 30 and 372 were of a build before `MenuLink`; these replace them.
- First sign after a press: computer 28-101 → 15-31 ms, phone 31-101 → 18-48 ms.
- The price: a menu row rested on 0.26 s has its page at about 395 ms (82 before), a phone's tab at about 450 (57).
- In the scripted phone work, "pass on" at 80 s was not pressed: the button was greyed, a file was missing. The computer's script presses the same button; 5 writes were counted in both.

### To tell the user as it is
On a computer the 492 requests cost no database read, only the app's server; taking them off barely lightens the database. On a phone each one did cost reads.

### #1390
- `components/mkt/frame/useBusy.ts`, in 17 components, with a guard against an async function in a transition under `mkt` and `mkt-app`.
- The hook's test fails on `useTransition` and passes on `useBusy`. The 17 were found by reading; this branch was NOT measured in a browser.
- Social Media's own *Read again* (`perf/useDays`) waits for #1375. The guard does not see its form (`start(() => onAgain(...))`, a promise with no `async` word).
- "Under way" now ends with the answer, not with the redraw after it. Content Tracker's rows stay greyed until the refresh lands, since a save carries the row's version.
- A save refused after one has left the page is not seen by anybody.
- Outside Marketing the same pattern stands in about 200 files (a count by pattern): Revenue 29, Leads 22, HR Costing 16, Payments 14, People 14, Hiring 13, and others.

## 3. Database
No migration, function, table or policy; nothing dropped or deleted.

## 4. Decisions
- Mine: Content Tracker's plain transition for its refresh; `useBusy` hands what is thrown to the error boundary, so a redirect still reaches the router.
- Open, for the integrator: `REST_MS` in `shell/MenuLink.tsx` is 60 ms. At 120, like the rest of the portal, fewer rows only crossed would be fetched whole, and a rested row would come a little later. Left at 60; a change needs another build to measure.
- Open, for a later round: `FinSidebar`'s action; the menus of the Principal, Finance and HR; the ~200 files.

## 5. Tests
- #1389: ESLint 0; types of the changed files clean; Marketing's suites, layout, Me, fin-app (168), permission / mcp / guard suites with `lib/marketing` (1,689 passed, 1 skipped).
- #1390: ESLint 0; types clean; 266 tests over the converted components, frame, shell, mkt-app.
- Not run here: SQL suites (no SQL changed; CI ran them green on the earlier heads).

## 6. When landing
- #1389 with #1390: only the end of `speed.md`; keep both entries.
- #1389 with #1381 (chat): 13 files, among them MktShell, BuddyHost, useAgain, useMktShell, talk/store, RouteFreshener, route-freshen.
- #1389 with help: MktShell, MktPage; names: TaskPage; billing: `billing/Line.tsx`. DESIGN.md with help, names, billing, campaign, product.
- #1390 with chat: `speed.md` only.
- These were read before main last moved.
- Billing's branch adds two links without `prefetch={false}` ("Start the tasks", and the one to `/marketing/workflows`): the guard goes red and names them.

## 7. Left
CI on the new heads; the review. My servers and browsers are stopped.
