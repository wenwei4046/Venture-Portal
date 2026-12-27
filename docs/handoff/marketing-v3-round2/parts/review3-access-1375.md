# Third look at PR #1375 (feat/marketing-v3-access): the fixes, bac454281

Read `c68ca815c..bac454281`. The builder's worktree was NOT idle (a merge of origin/main was under way in it), so everything ran in `rv-access`, first at bac454281, then at the merge f06726258. Nothing committed, nothing written to production; probes deleted.

**Nothing blocks applying the migration or merging, once CI of f06726258 is green** (all jobs were pending when last read) and the landing steps of finding 9 are kept.

## Each fix

| # | | |
|---|---|---|
| 1 | holds | Rendered with one outlet's inquiries and another's spend missing on 5 Dec: Inquiries, CPL, Visit rate, Ad spend, ROAS say "without 5 Dec" and no rise or fall; the rest keep theirs. Ads: "40.0%, without 5 Dec". The connector's `days_before` asks the same `notWhole` (read). |
| 2 | holds | Below. |
| 3, 4 | hold | By reading. `letGoOfRows(0)` in both receivers and in `report/actions.ts`; the root-layout revalidate is gone and a test refuses a new one. |
| 5 | holds | Figure by figure, days as a set (read, its tests pass). |
| 6 | holds | PGlite, below. |
| 7 | holds, but for *View as a person* and an AI | Below, under 13. |
| 9, 10 | written down | The landing steps stand in the report. |
| 11 | holds | Same case as before: "–ads running", "Meta gave no ads"; "–posts, without Facebook and Instagram, Meta gave no posts". One small leftover: finding 17. |
| 12 | holds | Rows and the "All" row carry "without 5 Dec" in the title, and amber. |
| 13 | holds for Meta | Below. |
| 14 | holds | Below. |
| 15 | holds | PGlite, below. |
| 16 | left | Agreed: low. |

### 2. Can a narrower question still take a month's place? No.
- Every caller of `spendRanges` (`live-spend.ts` twice, `ads-server.ts`) now asks a month from its 1st and the last three days whole; `metaDays` is reached through these alone. Whatever `from` is, a month's answer of today is the same one, under the same key. `to` only drops whole stretches.
- `liveSpend` and `liveAds` leave out the days before `from`; the ads feed cuts to its span.
- The posts were never cut: `readPostRows` asks by whole months.
- Calls to Meta for a question about 20-26 Dec, asked on 27 Dec (the days before begin 13 Dec), nothing kept, eight ad accounts: **16 for the spend** (8 x two stretches, 1-24 and 25-27 Dec) **and 4 for the ads of DC and IR: 20.** As many as before the fix; only the first stretch is longer. (One call each while the answer fits one page.)
- Asked again, or from 15 Dec, or from 1 Dec, while that is kept: **0**. Before the fix each other beginning was a new question, so it costs less now.

### 13. "Could not be read again", then a change by itself
- Meta slow or hanging: no longer. Social Media: 15 s in all, 16 at the very worst. Ads: database 20 + 12. Overview: database 20 + sheet 15 = 35. All under 40.
- The DATABASE standing still: still possible. `kept()` ends after 20 s, but who the person is (`requireAuth`, `requireActionOn`: the questions every page asks) has no end; on 27 Dec it stood for 80 to 100 seconds. And whoever views as a person, and an AI, are not kept: `if (who === null) return { got: await read() }` has no end at all (`performance-kept.ts`).
- Harmless: the words are true when they are said, the old numbers stand, the late ones are right. The comment in `useDays.ts` promises a little more than that. No change needed for landing; `inTime` around the `who === null` read would be one line.

### 14. The redirect before `requirePage`
- What runs before the gate: `searchParams`, `requireAuth()` (not signed in: `/login`), `leadsTo` (pure: the address, today, the person's own tabs), `redirect`. No row, no figure, nothing of Meta's.
- Which pages are open is told only to the signed-in person, about themselves, and only as "you are led to one that is open to you" — what their menu shows already. *View as a person*: the viewed person's, as everywhere.
- Somebody with none of the four: `leadsTo` is null, `requirePage` runs, `/dashboard` as before. The target page asks its own `requirePage`, so nothing opens that was closed.
- No circle: where only the Overview is open, `?show=ads` leads to the bare address, which stays. Days are encoded; the path is one of four constants, so the address cannot lead elsewhere.
- The exception: one constant, compared with the route, and the three lines before the gate compared word for word. No other page can use it, nor can this one put a fourth line there. It does not look into `leadsTo` itself: a read added inside it would pass. That function takes no client and is tested by itself; acceptable.

### 15 and 6, in the database (four kinds of people, five settings of the boxes)
- Who served: named only with Overview AND Products open; Overview off: null for everybody, the CRM's View at All too; Products off: refused. The page hides *Salespeople* when nobody is named (`staff`). The connector's named tools do not use this reader; `run_report` gets the function's own answer. Overview's own Carres goods never had it (`by: null`).
- (2990's orders still name the salesperson to the CRM's View at All: finding 10, as before.)
- Order lines: Marketing, Products off: every order, no lines. The same person leading Petaling Jaya: lines of that showroom's orders alone, none of a fair's. A leader outside Marketing: their showroom's orders with lines, as before. All three money boxes off, leading a showroom: that showroom's alone. CRM's View at All: everything, as before.

## The migration as it stands
- The five live bodies still have the md5s it was written against (read on production just now).
- `IF NOT v_every THEN` is in the old body once (`IF NOT v_every AND ...` does not match it). Where `v_lines` holds, `v_rooms` stays null and is not needed; where not, it is filled before it is asked. Whoever may read lines may read every order, so the refusal below it is not weakened.
- `mkt_perf_goods` asks `mkt_perf_pages()` for the name once per call, not once per row.
- Safe twice (its suite runs it twice). It still deletes the six named `permission_page_tabs` rows and nothing else.
- Main's two new migrations touch none of its functions or tables. At f06726258 it runs after `marketing_sold_tab`, as it will on production.

## New (one, small)

17. **`src/components/mkt/perf/Ads.tsx:476` · the count of running ads does not say whose list is missing.** Certain (rendered). Meta gives Kelana Jaya's days but not which of its ads run, and no other ad of it is there: Ads says "3 ads running" and the chip only "Not everything came from Meta" (`word` looks at the days, not at `feed.unlisted`). Overview says "without Kelana Jaya" for the same. Fix: the same words from `feed.unlisted`. Need not wait for landing.

## Ran
- At bac454281: performance-for-all 92 checks, performance 11; Vitest 422 tests in 27 files (perf, performance pages, report, page-tabs, outlets, gaps, kept, days, the connector's marketing tools): all pass.
- At f06726258: the three SQL suites and the page-tabs, meta-kept and performance page tests again (numbers in the message).
- Not done: no browser, no phone widths, `mkt_perf_outlets` has never run on production, CI not seen green.

## Probes
Overview and Ads: `review2-access-1375.md` probe B, with `unsaid: [5 Dec]` on Kelana Jaya and `unspent: [5 Dec]` on PJ, `Ads` rendered with the same feed and `gaps: []` (finding 17).

Calls to Meta (`src/lib/report/zz-probe.test.ts`, `next/cache` replaced by `@/test/next-cache`):
```ts
const b = Array.from({ length: 8 }, (_, i) => ({ id: `B${i}`, adAccounts: [`70${i}`], sheetUrl: '', brands: [] }))
await liveSpend([], b, '2026-12-13', '2026-12-27')   // 16 fetches
await liveAds(['700', '701'], '2026-12-13', '2026-12-27')   // 4
// again, or from 2026-12-15, or from 2026-12-01: 0 and 0. Fresh from 2026-11-20: 24 and 6
```
Database: `review2-access-1375.md` probe D's head, then a fair's order and every kind of person against every setting:
```js
await asSystem()
await q(`INSERT INTO public.report_erp_orders SELECT '2990-SO-9',2,now(),order_date,'CONFIRMED','X','Harbour Hall','Johor',500,0,lines FROM public.report_erp_orders WHERE doc_no='2990-SO-1'`)
for (const acts of [STAFF,[...STAFF,'leads.view'],['leads.view'],[...STAFF,'crm.view']]) for (const off of [[],['overview'],['ads'],['products'],['overview','ads','products']]) {
  await boxes(U.mei, off); await as(U.mei, acts)
  // report_erp_read: each order's id, number of lines, by; mkt_perf_goods: the distinct `by`
}
```
