# Report — part N (names, repeats, companies, the Workflow freeze)

## 1. State
- Branch `feat/marketing-v3-names`, last commit `99f956dc6`, PR #1385 (https://github.com/wenwei4046/Venture-Portal/pull/1385). Not merged; migration not applied.
- CI on `99f956dc6`: all checks pass (type check, worker, unit tests, six SQL shards).

## 2. The note's steps
1. origin/main (c37b789d2) merged. Conflicts were `products/page.tsx` (kept `!s.client && !s.closed`) and `marketing-db.mjs` (CHAIN and ON_FINANCE: Sold's migration, then this one). The per-workflow `busy` is kept.
2. #1376's migration makes only `mkt_sold_cancel` and `mkt_sold_again`: none of the eight functions. The eight md5s were read on production again at about 19:15 KL and equal the migration's head. Sold has no list where one picks a company; its strip only filters.
3. ESLint clean on the 57 changed ts/tsx/mjs files. `npm run ai:pages`: no change.
4. Rules entry in `marketing-view.md` ("V2 — NO LOGIN, BOTH DAYS OF A REPEAT, NAMES, COMPANIES NO LONGER OFFERED"), older lines marked; DESIGN.md in place, v4.371.
5. PR opened. The first CI run had one red unit test: `Space.test.tsx`, "let go before it left its own place…", a test that came with main (#1374). It waited 340 ms, but `useCarry.ts` takes no click for 350 ms after a card is let go. Mended; since the second round that file is the one on `origin/feat/marketing-v3-minutes`, byte for byte. My own *No login* test, which stood in it, is now `space/SpaceNoLogin.test.tsx`.
6. (second round) The loop is closed: a manager says which companies are offered. See 2b.

## 2b. Where a company is offered, or not
- **Where**: the Library, behind a company's dots (its card, its row in the list, its page): *Stop offering* | *Offer for new work*, Marketing · Manage, the group's own companies too. Why there: it is the one place where a company's logo, colour, name and history are already kept, and it lists every company, the stopped ones too. A company's old page under `components/mkt/subsidiary` is out of the menu.
- What it means is in the item's tooltip only (`tip`, a new optional field of a list's line in `frame/Drop.tsx`). Undo beside what is said.
- The sign: a crossed eye beside the name on the card, in the list and in the *Companies* window; *Not offered for new work* in words on the company's page. Everybody sees it, not managers alone: it says why a company is in no list. The two choices are the managers' alone.
- `offerMktCompany` (requireActionOn('/marketing/library', 'marketing', 'manage'), revalidates the whole of /marketing) -> `mkt_sub_offer(sub, on)`. The company's *History* says who and when (`mkt_subsidiaries` is audited).
- A company stopped by its own record (`companies.is_active` false) is not offered over it: refused in words.
- *View as a person*: the page draws no writes, and `mkt_sub_offer` is not on `READS_WHILE_VIEWING_AS` (tested).
- The connector says `not_offered_for_new_work` in `marketing_library` (companies) and `marketing_subsidiary` (all of them). It cannot change it.
- Found on the way and mended before the commit: the *Companies* window would have crashed with a stopped company in it (a missing import; ESLint and part.mjs caught it, and a test opens it now).

## 3. The migration: `20261227234500_marketing_names_and_companies.sql`
One statement swapped in each of eight live functions (md5(prosrc) without CRs, before):
- `mkt_new_task(jsonb)` 2746ebcbc013d3f416d33f8fb14aa708
- `mkt_campaign_kit(uuid)` eb48e93fda0e78ba62bdfa5532ffedb9
- `mkt_bill_book()` 27f95b208f6aaecf5e2adfb00a29fd0f
- `mkt_board_rows(date, date)` c66f6ba5bdd4912c0608d27f07c2b2d9
- `mkt_lib_companies(uuid)` 863c0639486655c08142ab340bfecad2
- `mkt_quote_book()` c0a40e0ae0f095076d5f7454e2574428
- `mkt_contents_list()` dff1dbb55cade456242fc9a13529a802
- `mkt_ideas_list()` 48bb1634b74f856e2dfa08a10092619e

New: column `mkt_subsidiaries.offered` (false for CMI and OHN); function `mkt_offered()` (service role and the DEFINER functions; not signed-in users); function `mkt_sub_offer(uuid, boolean)` (DEFINER, asks Marketing · Manage; PUBLIC and anon revoked, authenticated granted).
Data: `mkt_subsidiaries.name` "The Cont" becomes "The Conts". Nothing dropped or deleted, no row policy. Safe to run twice; the running app reads all of it as before.

Before applying: compare the md5s. Three open parts swap other statements of the same functions: tracking #1384 (`mkt_board_rows`), campaign #1383 (`mkt_campaign_kit`), billing (`mkt_bill_book`). By reading the swaps, any order works; they were NOT run together. Whichever lands first changes the md5 the others name.

No SQL is needed to offer a company again: 2b.

Names that change on production's roster (the earlier builder's reading, about 18:00 KL; I did not read it again): NI KER -> Ni Ker, WEI EN -> Wei En, YEE RU -> Yee Ru. The other nine of twelve stay.

## 4. Decided, and for the user
Decided:
- On a stopped company's own bill a product can still be added, or sold again. Only the lists for something new leave the company out; the database refuses nothing.
- Untouched, as told: the four `!m.login` conditions (help), the companies' row of `NewTaskWindow.tsx` and `heldCo` (campaign).

For the user:
- Finance's `companies.name` still says "The Cont" on statements and invoices.
- Point 10, the freeze: not reproduced on sample data (measured by the earlier builder). Production's database standing still 17:02:45–17:04:26 fits and is not proven; Vercel's logs for POST /marketing/workflows in that window would settle it. One fault mended: one workflow's unanswered Save greyed every other's.

## 5. Tests
- `validate-marketing-names-and-companies.mjs`: 31 checks pass (who may, who may not, both directions, every list at once). `library-folders` (252) and `new-task` (159) run again. The other suites on the chain: exit 0 before the second round; CI runs them.
- Guards, `lib/marketing`, `lib/mcp`: with `lib/supabase`, `lib/audit` and the permission tests, 1,678 pass, 1 skipped.
- Touched components' tests with frame, library, space, sold, pack: 453 pass; the Library's again after its last change, 61 pass.
- `part.mjs` on the changed source files: no type errors.
- Pictures: the Library with two stopped companies at 1440 and 390, on sample data (`scratchpad/a/r2-names/lib-*.png`); on the phone the words stand over the logo, the name keeps its room.
- NOT run: new pictures of the other pages after the merge; nothing tried against the real app; the sibling migrations together with this one.

## 6. Left
- Merging beside the other parts (git merge-tree against each, 99f956dc6; nothing merged):
  - library #1382: `Rows.tsx` (import both `NotOffered` and `Waits`) and `useLibrary.ts` (keep `offer` before `dropCo`; `dress`'s list of dependencies takes `into`; the value and its list take `waits, idOf, keyOf` and `offer`).
  - tracking #1384: `calendar/page.tsx`, `Calendar.tsx`, `TaskPage.tsx`, `cal-days.ts`, `task-doc.ts`, `work-list.ts` and its test: the largest, both sides are wanted.
  - help: `TaskPage.tsx`, `useWorkMenu.ts`. minutes #1377: its page and `MinutesPage.test.tsx`. attach and chat #1381: `TeamChat.tsx`. billing: `new-task.ts`.
  - CHAIN, the long `test` line, the rules and DESIGN.md's index: additive, as ever.
- The reviewer's findings.
- For the help part (sent to the integrator, to pass on): a run before its day already says "Opens … · Due …", so its "why there are no buttons" should not say it twice.
