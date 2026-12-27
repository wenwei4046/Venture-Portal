# Pace and production, for everybody (27 Dec, 18:05 KL)

**Production's database is back** since 17:59 (it was down 17:33–17:59; the machine itself, not us). Light hands: one page at a time against it, the browser closed and the dev server stopped as soon as you have looked, no loops, no walks over many pages, no measuring on it.

**The user, 18:02: "for those long hours task, make sure they are not hanging lag in there stuck, so that use so long time."** So:
- No command of yours longer than about two minutes. Every one with a timeout. A long one is split into parts that do not need each other, run side by side in one go (at most three suites, or two halves of Vitest, at a time).
- `kit/heavy.mjs` gives TWO turns now while the PC has 7 GB free. A suite in PGlite or a few test files need no turn at all. A measurement that mostly waits must not hold one: make its clock run fast instead.
- Waiting for a turn, a build or a server: go on with something else meanwhile; every wait has an end.
- What is good enough to be read by the reviewer is done: open the PR, do not polish it a third time. Random runs in the hundreds, not the thousands; pictures of what changed, not of every page.
- Stuck on one thing for ten minutes: write me what it is, and go on with the rest.
- **No type check of the whole repo on this PC** (18:15: one took 5 GB and more than five minutes while twelve of you work here; the disk stood at 180%). Push instead: GitHub's *Next.js build check* is the type check, about four minutes there. ESLint and Vitest for the files you changed and the guards; the whole suite is CI's. Dev servers and browsers closed as soon as you have looked.
