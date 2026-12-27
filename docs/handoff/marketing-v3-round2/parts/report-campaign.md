# Part K, campaign: report after the second look (#1383)

## 1. State
Branch `feat/marketing-v3-campaign`, PR #1383, not merged. origin/main (8f08af393, Claim) merged in; CI of the merge commit: @@CI@@ (`556180318`, before the merge, was all green).

## 2. What the second look found: all fixed, each with a test that was red first
- **1, Enter takes a product off.** `frame/Drop.tsx`, `putsOn`: in a list that ticks several AND takes typed names, Enter only puts on.
  - Empty field: nothing. Words answered already: the field is emptied. Else the first line that is neither on nor off; none: the field is emptied (with 100 on it keeps the words).
  - Enter on a ticked line reached with the arrows does nothing either; Space and a press on the line still take it off.
  - `means` is asked with 100 products on too.
  - **Scope**: `list.has && (list.add || list.means)`. Products alone is such a list. Bank has `add` but no `has`; every other list has neither `add` nor `means`: their Enter runs the same line as before. Held by a test in `Drop.test.tsx` (Products-like, *Link a task*-like, Bank-like).
- **2, lost without Enter.** `meantBy` (`campaign-goods.ts`) goes by name, then code, then a name of an earlier campaign (written as it was there): `7218` is TAMMAN, `cornershelf` is Corner shelf, with the hint. The code comes from the kit as a key of its own (`code`).
- **5, leftover.** No company chosen and gone on without Enter: the name stays a plain name (`DropList.late`) and becomes the product of whichever company is chosen that has it. `Tamman` then HOUZS Century: *Tamman* stays; then 2990: TAMMAN.
  - Taken by Enter or picked, then another company: what that one does not have goes, and that is said with Undo ("TAMMAN is not one of Houzs Century's"). The same for a whole kind (*All sofas*).
- **Small 1**: a name typed before for two companies is one line.
- **Small 2**: a task whose company the kit does not know: "No campaign can be made for this task's company" in the place of the companies.
- **Small 3**: a refused link stands until *OK* is pressed (`useSay`'s new `stay`), or New Task says something else.

From the first round, holding by the review: findings 3, 4, 6, 7 and `unlinked`.

## 3. Migration `20261227235000_marketing_campaign_picks.sql` (edited in place again, NOT applied)
One statement swapped in each of two live functions:

| function | before | after |
|---|---|---|
| `mkt_campaign_kit(uuid)` | `eb48e93fda0e78ba62bdfa5532ffedb9` | `93446f4a6c0bb15dfddfdde388f3b4c3` (NEW since the last report) |
| `mkt_campaign_link(uuid, text, uuid, boolean)` | `a379fef9e1028534b6124576462c115c` | `ca037ab018d0d76377ba75d42ab9e54e` |

- New in the kit since the second look: `code` of a product, where it says more than its name. No cost, no price.
- No table, new function, grant, row policy, DROP or DELETE.
- Before applying: compare the live md5s with "before". Run it BEFORE the merge: without it the app has no `known` and no `code`.
- Run together with names' `20261227234500` in both orders in PGlite: the same final kit body, `0dde3890e792c20c7d5ed1f02afa7e1b`, a CMI campaign for a CMI task is made. If names is applied first, the kit's "before" differs, as expected; if second, the md5 in names' header no longer matches, its swap still lands.

## 4. Decided by me
- `AM 90` + Enter with AM 9015 on picks the next product found that is not on (AM 9055); if there is none, it adds "AM 90" as a name.
- Enter pressed again on the same words does nothing more, so a double press never adds a second product.
- A company changed keeps the product of the same name; what goes is said, with Undo.
- **For the user, as before:** a campaign may still be made for an existing task of a company no longer offered (CMI, Ohana).

## 5. Tests
- Vitest here, in three pieces: `lib/marketing` + `frame` + guards 1,348 passed; campaign, newtask, product, claim, space, work, task, calendar 494; billing, sold, pack, flow, minutes, library, perf, tracking, talk, shell, home, mkt-app, mcp 803 (1 skipped).
- SQL here: campaign picks 35, campaign records 120. ESLint and `part.mjs` clean on the changed files.
- NOT run: a real browser, a phone's width, how long the kit takes on production, `npm run ai:pages` (no connector change).

## 6. Left
The reviewer's last look at 1, 2 and 5. The rules entry and the PR's text are updated.
