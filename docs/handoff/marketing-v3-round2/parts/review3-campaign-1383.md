# Third look at #1383: 556180318, run on the merge above it (47763178b), 27 Dec

Nothing blocks applying the migration or merging.

## The findings
- **1 holds.** All five ways run again: `Lamp` Enter Enter, Enter in the empty field, `AM 90` with AM 9015 on, `7218` typed twice, 100 on. Nothing goes off. Enter on a ticked line reached with the arrows does nothing either (by reading); Space and a press still untick it.
- **2 holds.** `7218` and `cornershelf` show the hint and are kept when one goes on to Create.
- **5 holds.** `Tamman`, HOUZS Century pressed without Enter: the plain name stays, HOUZS Century is chosen. Taken by Enter first and the company switched: *TAMMAN is not one of Houzs Century's*, Undo brings back both the product and 2990.
- The three small ones hold: one *Bench*; the reason in the companies' place and *OK* on a refused link by reading and by the builder's tests.

## Every other list, against main
Main's `Drop.tsx` and this one side by side, the same random keys to both: 10 kinds of list (several ticked with a search and staying open, with a search and closing, without a search; one picked, with and without a search, and with a longer list to search; *Link a task*; an empty one with *New Task* at its foot; a list leading to another and back; a window of its own), 150 runs each of 14 keys (arrows, Home, End, Enter, Space, Esc, Tab, letters, typing, a press elsewhere, opened again). After every key: what was done, where the focus is, which list is open, its lines and ticks. **1,500 runs, no difference.** Enter on a ticked line of a several-tick list that takes no typed names unticks it, as on main.
The new branch needs `has` together with `add` or `means` (`Drop.tsx`, `putsOn`): Products alone has both. Bank was not in the comparison: it takes typed words, and differs from main on purpose (the hint, kept on leaving).
A real browser was not used: the click a browser makes of Enter or Space on a button was made by the probe.

## The migration
- The old app reads the kit key by key (`campKitFromRow` on main): `code` is ignored, as `known`, `face` and `off` are.
- Its SQL suite: 35 passed, which also holds the header's md5s. Production's two bodies read just now: `eb48e93f…` and `a379fef9…`, both as the header says.

## New, small, none blocks
1. **`frame/Drop.tsx`, the `putsOn` branch: part of a name, where all it finds is on already, becomes a product of its own.** 2990, TAMMAN on, `tam`, Enter: a chip *tam* is added, with no *Enter* hint shown. The first line that is not on is then the *Add "tam"* line at the foot. Fix: leave `own` out of that search (`o !== own`); then it only empties the field. Certain (run).
2. **`campaign/NewCampaign.tsx`, the Undo in `choose`: pressed after the campaign is made, it brings the made one back as a draft.** From the Calendar (`onMade` says nothing over it): switch the company so that a product goes, Create within six seconds, then Undo. The draft is there again under the id of the campaign just made, so the next New Campaign opens filled in, and its Create would find the old campaign, not make a new one (that last step by reading: "Create pressed again … finds the campaign it made"). From other pages the *CMP-…* line takes the Undo's place. Fix: the Undo does nothing once `live.current.id` is no longer the kept draft's (`keptDraft(who)?.id`). Certain (run) up to the draft; very rare.

## What ran
14 probes in the real window, the comparison above, the Vitest files of `frame`, `campaign`, `newtask` and `campaign-goods` on the merge, the SQL suite. Probes are out of the worktree, kept in `scratchpad/a/rv-campaign/` (`zz-probe3.test.tsx`, `zz-probe-diff.test.tsx`; what they wrote: `out3.txt`, `diff.txt`).
