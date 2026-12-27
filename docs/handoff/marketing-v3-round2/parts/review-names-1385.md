# Review — PR #1385, names / repeats / companies (tip f842e0d0f)

**8 findings. None blocks going live.** The migration is sound on production as it is now. 1 and 2 are worth mending before landing (small). 3 and 7 cannot happen with today's data (CMI and Ohana have no task, bill, campaign or draft on production), but will as soon as a company with work is stopped.

## Findings

### 1. Malay names with an apostrophe or "Al-" come out worse than before — CERTAIN (probe)
`src/lib/marketing/called.ts:9-11`. The new writer starts a word after every non-letter and leaves unknown two-letter pieces in capitals. The old one took the whole word between spaces.

| People / ERP has | before | now |
|---|---|---|
| MAS'UD | Mas'ud | **Mas'UD** |
| MU'AZ | Mu'az | **Mu'AZ** |
| SA'ADIAH | Sa'adiah | **Sa'Adiah** |
| AL-AMIN | Al-amin | **AL-Amin** |
| NUR AL-HUDA | Nur Al-huda | **Nur AL-Huda** |

How: any such name in capitals. It is the very fault he reported (point 8), for other people. On the roster nobody has one today by the builder's reading; the showrooms' salespeople (`outlets-of.ts:90`, `goods-of.ts`) and claims' payees go through the same writer, and those I did not read.
Also `personName` gave "Ly", "Ue", "Az", "St." through `tidyName`; now "JOEY LY" → "Joey LY", "TZE UE" → "Tze UE" among salespeople.
Fix: after an apostrophe, capital only where one letter stands before it (O'Neil, D'Cruz), else lower case; a piece of two letters joined by a hyphen or an apostrophe to a longer one is never initials; add AL (and UE, LY) to `WORD`. Tests with the five names above.

### 2. "No login" is not said where minutes hand work to somebody — CERTAIN (read)
`src/components/mkt/minutes/Parts.tsx:62-65` `facesOf()` builds the items without a `note`. It feeds `MinutesPage.tsx:263` (*Who*, when an action item is made a task in one press), `Parts.tsx:266` (who does an action item) and `MinutesPage.tsx:455` (*Assignee* of the minutes).
How: minutes → an action item with nobody → *New Task* on the line → the list *Who*: somebody without a login has no word beside them; press, and the task is theirs. This is his point 1 on a list that gives out work. The rules entry says "A list one picks a person from says it in one way".
The test meant to stop this (`work-list.test.ts`) only looks for `loadWords(`; a list with no note at all passes it.
Fix: `note: loginNote(m)` in `facesOf` for the `mates` (not for the ones no longer on the team). The Person field of a task (`task/Fields.tsx:198`) and of a table (`task/Grid.tsx:41`) say nothing either; those only write a name, so it matters less.

### 3. New Task from a task, from minutes or from a draft of a company no longer offered: its company is gone and cannot be picked — CERTAIN (probe); no such data today
Migration lines of `mkt_new_task`: only `campaign` and `sold` keep the company. `from`, `minutes` and `draft` do not.
- **From a task**: a CMI task → More → *New Task from this*. `mkt_new_task({from})` answers `from.sub` = CMI, but `subs` without CMI, so `withLinks` (`new-task.ts:155`) finds nothing. Before: CMI was chosen. Now: nothing is chosen, and only another company can be.
- **From minutes**: *New Task* on minutes linked to CMI's task is the same. The action item on the same minutes does make a CMI task (`whose()` keeps the minutes' own company), so two ways on one page disagree.
- **A draft**: a task being written for a campaign or a bill line of such a company, reopened after a reload. The sheet is asked without its links (`keep.ts` `askOf` leaves `draft` out), so `formOfDraft` empties the company and keeps `to`. Create waits for "Company", and only the wrong ones are there. Made so, `mkt_sold_task` refuses the tie after the task exists.
Fix: in the swap, also `x.id = (the task p_links.from names).subsidiary_id` and the companies of the minutes' links. For the draft, send the draft's `to` when it is read. #1383 changes `heldCo`/`formOfDraft`: agree with it who does the draft.

### 4. CMI and Ohana still stand in three lists of companies — CERTAIN (read)
- Calendar's *Company*: `calendar/Calendar.tsx:366` maps every company, though `closed` is there now.
- Tracking's *Company*: `tracking/TrackingPage.tsx:199` filters by `active` only, and `mkt_tracking` hands no `closed`.
- Ideation Bank's *Subsidiary* filter: `ideas/IdeationBank.tsx:85`.
How: Marketing → Calendar → *Company*: CMI and Ohana are both offered, and neither has anything. The rules entry this PR adds says the opposite: "Where one only looks (a filter, … Tracking) it is there while there is something of it". He will most likely read it as "CMI 已停还在" again.
Fix: leave out a closed one with nothing of it in what the page read (as the Calendar's own rows already do in `coRows`), always keeping the one chosen now. Tracking: `mkt_tracking` belongs to #1384, so either agree a swap or do it from the rows. Else correct the rules entry.

### 5. A series' day in the Work List is a finished run's on the day that run opened — CERTAIN (probe), small
`recur.ts` `nextDue()` takes the first run with `opens >= today` and does not ask whether that run was made and finished already. The Calendar does ask (`opened`).
How: weekly, due Monday 4 Jan, opens Friday 1 Jan; run 1 is finished on Friday. The series' own row comes back (no run is open) and says **4 Jan**, the finished one's day; the next is 11 Jan. Right again on Saturday. Before this PR it said 1 Jan there, wrong too, but now it reads as a real deadline.
Fix: `workRows` hands `nextDue` the run numbers that are on the board already; skip those.

### 6. The connector's calendar still gives only the day a run opens — CERTAIN (read), small
`src/lib/mcp/toolkit/marketing.ts:466-468`: `marketing_calendar` puts a run to come on its opening day ("Run 2 opens · …"). `calendar.ts` hands `due` along where it differs, and the tool drops it. The page puts the same run on its due day, so a person's AI answers Friday where the page shows Monday. The connector's `rule` and the task tool do say both days.
Fix: `due: e.due` in the row.

### 7. New Campaign made from a task of a company no longer offered — CERTAIN (read), until #1383 lands; no such data today
`campaign/NewCampaign.tsx:87` looks the company up in `kit.subs`. For a CMI task → *Link campaign* → *New*, nothing is chosen and another company can be: that company's campaign is then linked to CMI's task. #1383 brings `known` for exactly this. Landing #1383 with or before this one closes it.

### 8. Places that write a name their own way — CERTAIN (read), not new
The rules entry calls `calledName()` "the one writer of a person's name". Still written as the database has it, in capitals: the task's trail page and its PDF (`audit.ts:131`, `:139`, `audit-pdf.tsx`), the sentences the connector gives (`eventText`, `task.ts:569` on), Replace Person (`replace.ts`, `ReplacePerson.tsx`), the assignment plan, the older minutes form. "NI KER" there is all capitals, not the mixed case he complained of. A record may want it so; then the entry should say so.

## Checked and found right

**Names.** NI, RU, NG, EN, LI, YU, JO, XU, BO, AH → Ni, Ru, …; KL, CK, JJ, TS stay; NG CK → Ng CK; LIM WEI EN → Lim Wei En; a/l and s/o keep their capitals; bin/binti → Bin/Binti as before; DR and MR stay "DR", "MR" as before; Chinese characters, an empty name, extra spaces are safe. "CMI" passed as a person gives "Cmi", as before. No write path in the diff stores a changed name.

**Repeats.** App and database agree on every run compared (up to 14 of each rule), over a year's end, 31 Jan / 28 Feb / 30 Apr, and 29 Feb 2028:
- weekly, first due Mon 4 Jan 2027, 1 day of work: opens Fri 1 Jan, due 4 Jan; opens 8 Jan, due 11 Jan. By hand the same.
- every 2 weeks, 3 days of work: opens Wed 30 Dec, due 4 Jan; opens 13 Jan, due 18 Jan.
- monthly on the 31st, 5 days of work: opens 25 Jan, due Sun 31 Jan; opens 22 Feb, due 28 Feb; opens 23 Apr, due 30 Apr.
- older rules (no `first`): no due day is made up; "Opens every …".

The first opening day New Task's foot says equals the database's in all six new-style rules. `today` is the database's office day everywhere, so nothing shifts between 00:00 and 08:00. Late is unchanged: a series is never late, and a run is late by its stage's own day. The Work List sorts a series by its due day, as its column now says. A run before its day is not on the board at all, so the page's *Scheduled* contradicts no list.

**Companies.** The board, Library, quotations, contents and ideas keep every company with `closed`. Billing keeps one with a bill line. A task or campaign that exists opens. Nothing is refused by the database. The connector finds "The Cont", "the conts" and "CONTS". Finance's `companies.name` is not touched. On production neither CMI nor Ohana has a hand-made Marketing invoice, so #billing's new `own` loses nothing by their leaving Billing's row of companies.

**The migration.**
- All eight functions on production have the md5s the file names, are SECURITY DEFINER and belong to postgres (read tonight), so `mkt_offered()` being closed to signed-in people breaks none of them.
- Each swap hits one statement. `mkt_offered()` is closed to PUBLIC, anon and authenticated, even with default grants open to all three. No policy calls it, so `LANGUAGE sql` is fine. The table is read through functions only, so the new column needs no grant.
- The old app ignores `closed` and `offered`, and reads `group` only for *New bill*.
- **Order of landing**: I ran the real swaps of #1384 (3), #1383 (1) and billing's branch (2) on these three functions together with this file, in six orders, one of them with everything run twice. No refusal, and the same three bodies each time. The other branches touch none of the eight.

**No login and `busy`.** One flag per workflow is safe: `useDrafts` keeps a line of saves per id, so two workflows saved at once do not mix, and a double press on one is still held.

**Tests.** 7 files, 178 tests pass; the SQL suite's 23 pass; CI on the PR is green.

## Not looked at
- No page drawn, no picture: the runs' columns on a phone, New Task's foot with "Opens …" at 390 px.
- The names of the showrooms' salespeople on production (finding 1 may already show there).
- The Workflow freeze itself: I read the notes and the `busy` change only.
- The quotation PDF and the Library's *Move to* lists were read, not tried.
- The manager's own way to stop offering a company, as told.
- Other migrations of the open branches as a whole: only their swaps of the eight functions.

## Probes (run in rv-names, taken out again; the two SQL ones are kept in scratchpad\a\rv-names)

Names, `src/lib/marketing/zz-probe.test.ts`:
```ts
const old = (n: string) => n.split(/\s+/).map(w => w.length > 2 && w === w.toUpperCase() ? w[0] + w.slice(1).toLowerCase() : w).join(' ')
for (const n of ["MAS'UD", "MU'AZ", "SA'ADIAH", 'AL-AMIN', 'NUR AL-HUDA', 'JOEY LY', 'CHUA TZE UE' /* … */]) console.log(n, old(n), calledName(n), personName(n), tidyName(n))
```

Finding 5 (prints `RCR-CONTS-2612-001 4 Jan Repeats` with run 1 done):
```ts
const rule = { freq: 'weekly', days: [1], every: 1, start: '2026-12-20', endMode: 'never', first: '2027-01-04', lead: 1 }
const b = boardFromRow({ today: '2027-01-01', me: null, team: [], subs: [{ id: 'c', code: 'CONTS', name: 'The Conts' }], stages: [], subtasks: [], holidays: [], dates: [], ads: [], projects: [
  { id: 's', trackId: 'RCR-CONTS-2612-001', kind: 'recurring', sub: 'c', title: 'Weekly', status: 'active', recur: { rule, runs: ['2027-01-01', '2027-01-08'], status: 'active' }, cur: 0 },
  { id: 'r1', trackId: 'RCR-CONTS-2612-001-R01', kind: 'recurring', series: 's', run: 1, sub: 'c', title: 'Weekly', status: 'done', doneAt: '2027-01-01T03:00:00Z', startsOn: '2027-01-01', dueOn: '2027-01-04', cur: 0 }] })
workRows(b, [], { me: null, manage: true, own: true }, new Date('2027-01-01T05:00:00Z'))
```

Finding 3, the draft (gives `sub: ''`, `to` kept, waits "Company"):
```ts
const sheet = sheetFromRow({ today: '2026-12-28', me: null, team: [], subs: [{ id: 'car', code: 'CAR', name: 'Carres' }], workflows: [], drafts: [], about: [] })!
const f = formOfDraft({ v: 2, title: 'Take the signs down', sub: 'cmi', to: { sold: { id: 'l1', name: '' } } }, sheet)
waitsFor(f, readAll(f, sheet))
```

Finding 3, from a task: `zz-probe-from.mjs` (`marketingDb({ until: '20261227234400' })`, a CMI task made, then):
```js
await one(`SELECT mkt_new_task($1::jsonb)`, [JSON.stringify({ from: t.track })])   // before: CAR CMI · after the migration: CAR, from.sub still CMI
```

Orders of landing: `zz-probe-orders.mjs` (needs t1.sql, t2.sql, c.sql, b.sql beside it, the siblings' migrations by `git show`). It takes out each file's `swap_check` calls on the three functions, puts the bodies back between orders, and compares md5(prosrc) after N,T1,T2,C,B · T1,T2,C,B,N · T1,N,T2,B,C · C,N,B,T1,T2 · B,T1,N,C,T2 · all, then all again. It also wrote the runs and due days that `runsOf` was compared with.
