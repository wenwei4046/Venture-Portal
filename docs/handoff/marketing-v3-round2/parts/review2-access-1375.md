# Review of PR #1375 (feat/marketing-v3-access), second half - at c68ca815c

Finishes `review-access-1375.md` (its findings 1-7, suspicion 8, its six open items). Nothing in the PR was changed, nothing on production was written; probes were deleted from the worktree and stand at the end of this file.

No finding gives cost, margin or customers' names to somebody who had no way to them before. Findings 9 and 10 need action around landing.

## New findings, most serious first

### 9. An old Permissions editor deletes the four new ticks
- Where: `src/app/(portal)/team/people/_components/PermissionTemplates.tsx:86` (`templateTicks`, `src/lib/permission-tabs.ts:456`) and `permission_template_tabs_save` (its DELETE of every tick not sent).
- Wrong: the OLD app's `templateTicks` drops tabs it does not know (`parseGrant` gives null), so its draft has no `mkt.perf_*`; the save then deletes those rows. The migration's version bump stops only an editor opened BEFORE the migration; one opened after it has the new version.
- Make it happen: migration applied, old app still running. Open Marketing - Staff, tick any box, Save. All staff lose Performance, and `/report` with it.
- Reach: a tab opened in those minutes and saved after the deploy probably does the same (the page does not renew itself while it holds an edit). `permission_page_tabs` is not touched by a save. Only `mkt_manager`, `mkt_staff` and `ultimate` are concerned.
- Fix: nobody saves a template between migration and deploy. After the deploy, check that the 12 rows are there (3 templates x 4; insert them again by name if not) and raise `version` on the three once more, so tabs from those minutes are refused.
- Certain for what the old editor sends (probe A); the DELETE by reading; the tab saved after the deploy: likely.

### 10. A box off does not close the report for either Marketing manager with a login
- Where: `public.report_scope()` (`v_all` is answered before `v_mkt`).
- Wrong: production has two `mkt_manager` logins and both hold CRM - View at All (read 27 Dec). `v_all` wins before the boxes are asked.
- Make it happen: untick Products for one of them. The page and `mkt_perf_goods` close; `/report`, `report_read`, `report_erp_read` (with salespeople) and `report_products_read` stay open.
- It was so before this PR, and the rules file says it in general ("For the CRM's View at All ... it stands as it was"). The owner will expect otherwise from "除非我关掉".
- Fix: tell the owner, or say it beside the boxes. Closing it means taking CRM - View at All off them: his decision, not the builder's.
- Certain (the function's body, and production's rows).

### 11. What did not come is shown as nought on Overview's cards
- Where: `src/components/mkt/perf/Overview.tsx`, `SocialCard` (the "posts" `Fig`, the line `gone.length && posts.length`, the last `None`) and `AdsCard` (`told.length || !mine.length`); `src/components/mkt/perf/SocialMedia.tsx`, the "No posts" line under the list.
- Make it happen: Meta gives nothing for Carres, nothing is kept, 2990's came; pick Carres. Social Media says "0 posts" and "No posts", with no word of the gap; Ads says "0 ads running" (it does say "without Kelana Jaya"). With every brand missing the card still says "0 posts".
- The chip at the top does name what is missing. The `AdsCard` expression was there before this PR.
- Fix: as `Look` in `SocialMedia.tsx` does (`none`): a dash for the posts and the "without ..." line whenever `gone.length`; "Meta gave no posts" when `gone.length`. For ads, a dash when nothing is told and one of the brand's outlets is in `feed.unlisted`.
- Certain (probe B).

### 12. A partial figure has no mark in the table outlet by outlet
- Where: `src/components/mkt/perf/Overview.tsx`, `OutletTable` › `cells`.
- Make it happen: one outlet's ad spend is missing for some of the days. Its Ad spend, ROAS and CPL, and those of the "All" row, stand as if whole. Only the tile and the chip say what is missing.
- Fix: `notWhole` / `lessOf` for each cell, at least in its title.
- Certain by reading, not run.

### 13. Twenty seconds is shorter than Meta's longest wait
- Where: `src/components/mkt/perf/useDays.ts:30-32` (`AGAIN_MS`), `src/lib/marketing/social-server.ts` (`listPages`, 8 s), `src/lib/marketing/performance-server.ts` (`WAIT_MS`, 15 s; `readOne` may ask a second time).
- Wrong: the comment says Meta's longest wait is 15 s. Social Media first waits for the list of Pages, then for the posts: 8 + 15 = 23 s. A closed month with a refused figure older than six hours can ask once more: another 15 s.
- Make it happen: the list answers after 7 s, the posts hang: whole after 22 s (probe C). *Read again* then says "Could not be read again" at 20 s, and the page changes by itself soon after.
- Fix: an end of about 40 s, or one limit over list and posts together.
- The sum is certain; what the screen does is likely (not seen in a browser).

### 14. Old links end on the dashboard when only Overview is off
- Where: `src/app/(portal)/marketing/performance/page.tsx:25-28`: `requirePage` comes before `oldAddress`.
- Make it happen: Overview off, Social Media on; open `/marketing/performance?m=2026-11`. Sent to `/dashboard`, never to the posts, which are open to them. The bare address led staff to the posts until now.
- Fix: ask `oldAddress` first (the page it leads to has its own gate), and lead whoever has Overview off to the first of the four pages that is open.
- Certain by reading, not run.

### 15. Salespeople still come with Overview off
- Where: `public.mkt_perf_goods(date)`, `'by', v.sales_person`; shown by Products (`goods-of.ts:141`, `goods.ts:243`).
- Wrong: the migration calls whoever served "Overview's to show" and holds it back in `mkt_perf_outlets`; this reader hands it over with Products alone.
- Make it happen: Overview off, Products on; `SELECT mkt_perf_goods(...)`: every sale of the visit logs with `by`, day and RM (probe D).
- Fix: `by` only when Overview is open too, or say in the Products box's hint that it shows salespeople.
- Certain (PGlite). Which of the two is wanted is a decision.

### 16. The sharing of kept rows does not reach today's two managers
- Where: `src/lib/marketing/performance-kept.ts`, `alike`.
- Both hold `crm.*`, so each has a key of their own: the rows are asked for once per manager, not once for both. *View as a person* (never kept) asks `mkt_perf_outlets` twice for one opening of Ads or Overview: `readBranches` and `accountsOf`.
- Fix: accept and write it down; for viewing-as, share the read within one request.
- Certain by reading. Low.

## Suspicion 8: unfounded
`mkt_board` (`mkt_board_rows`, `mkt_hide_deleted`), `mkt_contents_list` and `mkt_product_list` ask Marketing - View alone. By viewer they differ only in `me` (the board) and `mine` (the contents); `knownPosts` and `readShop` use neither.

## Findings 1-7
None found wrong. 6 confirmed in PGlite (probe D): a showroom's leader with Products off gets all 2990 orders with their lines. The others were not tested again.

## Tried or read, nothing wrong
- Boxes one at a time (PGlite): a reader closes with its page. A showroom's leader with a money box off falls back to their own showroom in the report.
- `/report/ad/[adId]` follows `report_read`. `report_products_read` has selling prices only, no cost, no margin.
- Connector: each `show` of `marketing_performance` asks its own page; `sales_marketing_report` follows `hasReport`. Raw `run_report` follows the PERSON's boxes, not the AI's own off-list, as the rules say. On production nothing is on any off-list.
- A template made later: with the Marketing view picked, all four boxes are ticked; without it, none (probe A).
- A person with cells of their own and no boxes is not closed by their title's box, in the app and the database alike, as before (probe D). Nobody in Marketing stands so on production.
- Old readers on the new database: `report_scope`, `report_erp_read`, `report_products_read` (staff and manager) and `mkt_perf_goods` (manager) answer to the letter as before (the PR's own suite). `report_read` is not in that suite.
- *Read again*: a double press, leaving the page, an answer after the end. Other days picked meanwhile discard the answer in Next's router, which then refreshes by itself (read in Next's `app-router-instance.js` and `server-action-reducer.js`).
- Questions to the database, first opening: Overview 5, Ads 3, Products 4, Social Media 2 (`asked.test.ts`). In `mkt_perf_outlets`, `crm_brand_of` and the won-date lookup run once per CRM customer of 400 days, as in the report.

## Not done
No browser, no phone widths (the phone draws the same components). `mkt_perf_outlets` has not run on production. Not measured: time or memory. Ran: `validate-marketing-performance-for-all.mjs` 88 checks; 159 Vitest tests (`components/mkt/perf`, `performance/`, `performance-kept`, `toolkit/marketing`), all passing.

## Probes
They print; turn the prints into expectations. Run Vitest ones with `--silent=false --disable-console-intercept`.

### A - the old editor, a new template (finding 9)
First: `git show origin/main:src/lib/permission-tabs.ts > src/lib/zz-probe-old-tabs.ts`
```ts
// src/lib/zz-probe-editor.test.ts
import { expect, it } from 'vitest'
import * as old from './zz-probe-old-tabs'
import * as now from './permission-tabs'
it('old editor on the migrated template', () => {
  const tabs = ['mkt.overview.view','mkt.projects.view','mkt.perf_overview.view','mkt.perf_ads.view','mkt.perf_products.view','mkt.perf_social.view']
  const t = { grants: {}, sensitive: [], baseRole: 'marketing', tabs }
  const seen = old.templateTicks(t as never, [])
  const sent = old.toggleBox(seen, 'mkt.calendar', 'view')
  console.log('OLD sends', [...sent].join(' '))
  console.log('NEW template of marketing view', [...now.viewTicks(['mkt'])].filter(x => x.includes('perf')).join(' '))
  expect(1).toBe(1)
})
```
Printed: `OLD sends mkt.overview.view mkt.projects.view mkt.calendar.view` / all four `mkt.perf_*.view`.

### B - a brand whose posts and ads did not come (finding 11)
```tsx
// src/components/mkt/perf/zz-probe.test.tsx
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { slimFeed } from '@/lib/marketing/ads-feed'
import { SAMPLE_ADS } from '@/test/mkt-sample-performance'
import { DropHost } from '../frame/Drop'
import Overview from './Overview'
const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }))
vi.mock('next/navigation', async () => (await import('@/test/mkt-address')).navigation(router))
afterEach(cleanup)
const TODAY = '2026-12-10', CAR = { code: 'CAR', name: 'Carres' }, HOME = { code: '2990', name: '2990 Home' }
const DEC = { from: '2026-12-01', to: TODAY }
const o = (id: string, name: string, brand: typeof CAR) => ({ id, name, brand, also: [], days: [['2026-12-02', 300, 270, 15, 15, 6, 3, 9000, 0]], unsaid: [], unspent: [], late: null })
const on = { id: 'x', page: '', url: '', views: 600, reach: 1, likes: 25, comments: 0, shares: 0, saves: 0 }
it('a brand whose posts and ads did not come', async () => {
  const gaps = (['facebook', 'instagram'] as const).map(net => ({ net, brand: CAR, of: net, ...DEC, what: [] }))
  const social = { from: '2026-12-01', crowds: [CAR, HOME].flatMap(brand => (['facebook', 'instagram'] as const).map(net => ({ net, brand, n: 1 }))), refused: ['Carres: busy'], gaps, asked: [], tasksMissing: false, readAt: 1,
    posts: [{ id: 'b', day: '2026-12-04', title: 'P', kind: 'photo', brand: HOME, photo: null, track: null, code: null, link: null, on: { facebook: on } }] }
  const base = slimFeed(SAMPLE_ADS)
  const car = ['kj']
  const ads = { ...base, ads: base.ads.map(a => ({ ...a, outlet: 'pj' })), refused: ['Carres · figures: busy'], unlisted: car.map(outlet => ({ outlet, account: 'x' })), gaps: car.map(outlet => ({ of: 'a1', outlet, ...DEC, what: [] })) }
  await act(async () => { render(<DropHost><Overview {...({ days: DEC, today: TODAY, first: '2026-07-01', span: { from: '2026-11-01', to: TODAY }, gone: null, near: '2026-12-01', onAgain: vi.fn(),
    read: Promise.resolve({ at: 1, missing: true }), outlets: Promise.resolve({ ok: true, outlets: [o('kj', 'Kelana Jaya', CAR), o('pj', 'PJ', HOME)], sellers: [], noOrders: null, readAt: null, goods: null }), ads: Promise.resolve(ads), social: Promise.resolve(social), products: false } as never)} /></DropHost>) })
  await act(async () => { fireEvent.click(screen.getByTitle('Brand'), { detail: 1 }) })
  await act(async () => { fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: /Carres/ }), { detail: 1 }) })
  for (const n of ['Ads', 'Social Media']) console.log(n, '=>', [...screen.getByRole('region', { name: n }).querySelectorAll('p')].map(x => x.textContent).join(' | '))
  expect(1).toBe(1)
})
```
Printed: `Ads => 0ads running | without Kelana Jaya | Cheapest inquiries | Too few inquiries to compare` / `Social Media => –views | –engagement | 0posts | No posts`.

### C - how long Social Media may wait for Meta (finding 13)
```ts
// src/lib/marketing/zz-probe-slow.test.ts
import { expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ unstable_cache: (f: () => unknown) => f }))
vi.mock('next/server', () => ({ after: () => undefined }))
vi.mock('@/lib/auth', () => ({ getUser: async () => ({ id: 'mei', actions: { 'marketing.view': 'all' }, tabs: ['mkt.perf_social.view'] }) }))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: async () => ({ data: null, error: { message: 'x' } }) }) }))
for (const postsHang of [true, false]) it(`meta slow, posts hang ${postsHang}`, async () => {
  vi.resetModules()
  vi.stubEnv('META_SYSTEM_USER_TOKEN', 's')
  vi.useFakeTimers()
  const later = (ms: number, v: unknown) => new Promise(r => setTimeout(() => r({ ok: true, json: async () => v }), ms))
  vi.stubGlobal('fetch', vi.fn(async (u: string) => String(u).includes('/me/accounts') ? later(7000, { data: [{ id: '11111', name: 'Carres', followers_count: 1 }] }) : String(u).includes('access_token') ? later(100, { access_token: 't' }) : postsHang ? new Promise(() => {}) : later(9000, { data: [] })))
  const { readSocial } = await import('./social-server')
  const t0 = Date.now(); let end = -1
  void readSocial('2026-12-01', '2026-12-27', '2026-12-27').then(() => { end = Date.now() - t0 })
  for (let i = 0; i < 60 && end < 0; i++) await vi.advanceTimersByTimeAsync(1000)
  console.log('posts hang', postsHang, 'page whole after ms', end)
  vi.useRealTimers(); expect(1).toBe(1)
})
```
Printed: hang 22000; posts after 9 s: 16100.

### D - a showroom's leader, one box off at a time; salespeople; cells of one's own (findings 6 and 15)
`tests/member-sql/zz-probe.mjs` = `validate-marketing-performance-for-all.mjs` from its top to `// ── Whose it is` (the migration applied), then its `opens` helper (from `/** What each of its readers answers` to before `const none =`), then its `boxes` and `withOff` helpers (from `const boxes = async` to before `check(await withOff('overview')`), then:
```js
const names = async f => { try { const r = await one(f, f.includes('$1') ? [from] : []); return JSON.stringify(r) } catch (e) { return e.code + ' ' + e.message } }
await asSystem()
await q(`INSERT INTO public.lead_visits (id, outlet_id, visit_on, sales_person, brand, products, status, purchase_on, sales) VALUES ($1,$2,$3,'ANA','Carress','X','close_sales',$3,900)`, [id(990), HILL, ago(2)])
for (const off of [['overview'],['ads'],['products'],['social'],['overview','ads','products']]) {
  await boxes(U.mei, off); await as(U.mei, [...STAFF, 'leads.view'])
  console.log('LEADER OF PJ, off', off.join('+'), JSON.stringify(await opens()), await names('SELECT public.report_scope()'))
  const e = await names('SELECT public.report_erp_read($1)'); console.log('   orders', e.slice(0,170))
  const g = await names('SELECT public.mkt_perf_goods($1)'); console.log('   goods', g.slice(0,330))
}
// a person with cells of their own and no boxes, the title's boxes off
await asSystem(); await q('DELETE FROM public.user_permission_tabs')
await q(`DELETE FROM public.permission_template_tabs WHERE template_id=$1 AND tab_id LIKE 'mkt.perf%'`,[STAFF_T])
await as(U.mei, STAFF); console.log('title off, no cells', JSON.stringify(await opens()))
await asSystem(); await q(`INSERT INTO public.user_permission_cells VALUES ($1,'rooms','edit','all')`,[U.mei])
await as(U.mei, STAFF); console.log('title off, cells of own', JSON.stringify(await opens()))
process.exit(0)
```
Printed: off products: scope `["PJ"]`, `goods` refused 42501, `orders` with their lines; off overview: `goods` with `"by":"ANA"` for each sale; title off without cells: everything false; with a cell of one's own: everything true.
