# Library: a folder just made opens — PR #1382

- **Repo / branch / PR**: `wenwei4046/Venture-Portal`, `feat/marketing-v3-library`, PR **#1382** (open, NOT merged).
- **Last commit**: the one named "WIP: paused, the review of #1382: all six findings written, each with its test" (on top of `d60cf07c6`). main was merged in at `c37b789d2` (#1376); main may have moved since.
- **Migration**: none. Nothing to apply to production.
- **The user's words** (round 2, his fifth message, point 4): "Library 新 folder 点不开，要 reload". The PR's body explains the cause and what it does.

## The review's six findings (it was read at `d60cf07c6`)

All six are WRITTEN, each with a test that was seen to fail before and passes now. None has been looked at again by the reviewer. The coordinator said he looks at 1 to 3 again and lands it.

| # | Finding | State | Where | Test |
|---|---|---|---|---|
| 1 | *Usual folders*: pressed never opens, a half-typed name thrown away | fixed | `useLibrary.ts`: `usual`, `shown`, `trees` | `Library.test.tsx` "the usual folders, %s: the one pressed opens" (2), "…and a name half written over one of them stays in its box, and is theirs" |
| 2 | Rename does nothing from a menu opened before the answer | fixed | `useLibrary.ts`: `itself`, `name` (now a wrapper; `setNaming` is the raw setter), `again` in `keepName` | "its menu open as the answer comes, Rename opens its box; refused, what was typed stands there again" |
| 3 | Files dropped on a folder being made: no guard, no card if it is refused | fixed | `sending.ts`: `sendTo(…, making)`, `Going.near`; `useLibrary.ts`: `into`, `send` (sync again); `again` and the `going` filter in `Library.tsx` and `Pick.tsx`; `GoingCard` hands over the pressed button | "files dropped on it go into it…" (asks before leaving), "…and its files stand where it was to stand: sent again, they ask where", `Pick.test.tsx` "that folder not made: its file stands where it was to stand…" |
| 4 | Browser Back while it waits pulls the page in | fixed | `setWaits(null)` in the "Another place" block | "left with the browser's Back while it is made, nobody is pulled into it" |
| 5 | Brand book while *Brand* is being made | fixed | `dress` sends through `into` | "a brand book, uploaded while Brand is being made, arrives in it" |
| 6 | Link back to the address Next still holds | fixed in the test, NOT seen in a real browser | `useAddress`: `useLayoutEffect(hear)` without a list | `useAddress.test.tsx` "follows a link back to the address Next still holds" |

How 1 works: the answer of `usualMktFolders` has ids without names, in no promised order. So the passing folders stay drawn, and hide their real twins, until a tree shows them: the page's own, the next redraw, or one `readTree()`, whichever is first. Only then `named` and `l.done()`. A failed `readTree` is covered by the redraw.

## What holds
- `npx vitest run src/components/mkt/library`: 81 of 81 (5 files) on the committed code. ESLint: no errors.
- CI on `d60cf07c6` (before the review's fixes): build with type check, worker, unit 2/2 passed; unit 1/2 and the six SQL jobs were still running when last looked at. CI on the WIP commit: not read.
- The first version (before the review) was walked in a real browser against the real Next, with an in-memory store. The six fixes were NOT walked in a browser.

## Left, in order
1. `useLibrary.ts`, `newFolder`: its dependency list is `[go]`; ESLint warns that `name` is missing. Make it `[go, name]` (`name` is stable, so nothing changes in behaviour).
2. `.claude/rules/marketing/marketing-view.md`, entry *V2 — THE LIBRARY: COMPANY, FOLDER, FILE*, bullet "A folder just made is a folder at once": add in one or two sentences what the review brought. The usual folders are told apart by the first tree that shows them; files dropped on one still being made are on the list at once (leaving asks), and stand where it was to stand if it is not made, asking where they go. The bullet above the tests (the address) stays true. DESIGN.md needs nothing.
3. Merge origin/main if it moved, run `npx vitest run src/components/mkt/library` and ESLint on that folder, push, read *Next.js build check* on the PR: that is the type check. A check of the Library's own files here printed no type error, but I did not record whether it ran to its end, so do not count on it.
4. Tell the coordinator; he looks at 1 to 3 again and lands it. Do not merge.
5. If there is time, one browser walk of 1 and 6 (see the lab below). It was about to be done when the pause came.

## Learned, not in the code
- Next runs Server Actions one after another. A place change (`pushState`) while one is out runs at once and discards that one's page; the page's redraw after a save holds back every move read through `useSearchParams`. Measured with the page 25 s in the drawing: the address changed at the press, the page 24 s later.
- The action's answer arrives before its redraw, so `done()` normally comes first. A redraw asked by something else (`RouteFreshener`) can come before the answer.
- After a refused creation the name box is open again, and it tries once more when it loses the focus (on purpose, an older test holds it). A test that presses something else then needs `newMktFolder` to answer, or Esc first.
- For a company with no files, *Brand book* opens the file chooser directly, without a list.
- `mkt_lib_folder_new` has no unique name: asked twice it makes two. That is why a lost answer is looked for (`askOnce` in `twice.ts`), never repeated.
- **His point 10 (the freezes), a guess and not proved**: other Marketing pages move the same way (`useSearchParams` and their own `pushState`), so after a save they may wait for the redraw as the Library did: `flow/BuilderTab.tsx` (Builder › Workflow), `useTrackAt`, `useBillAt`, `useProductAt`, `useSoldAt`, `useClaimAt`, `home/Home.tsx`, `perf/Ads.tsx`, `perf/Products.tsx`. `useAddress` is the pattern that cured it. His test also had production's database standing still 17:02:45 to 17:04:26.
- No production facts were read for this part, and nothing of it touched production.

## Outside git
- `scratchpad/a/rv-library3/` (the reviewer's probes): their content is covered by the tests above. They did not start from there for me: `vitest` is not found from the scratch folder.
- `scratchpad/a/r2-library/` (my lab: the real components over a store in memory, on the real Next, no `.env`): `lab.sh` puts it into the worktree as `.lab` (never commit it, delete it after), `lab-over/` its own files, `w3.mjs` the last walk. Its shell has no side-menu link, so finding 6 would need one added. Worth keeping only if a browser walk is wanted; the tests do not need it.
- Nothing of mine is running: the lab's server is stopped, `.lab` is deleted from the worktree.
