# Second look at #1383 (feat/marketing-v3-campaign at 00a8e5a85), 27 Dec

Nothing blocks going live: no data is lost that is not on the screen, and the migration is sound. But 1 and 2 are only half
closed, and the new *Enter* hint teaches the very key that still takes products off. One small change closes most of it (below).
Everything marked *certain* was run in happy-dom through the real NewCampaign window. Nothing was seen in a browser.

## The three findings

### 1. Typing a product that is on takes it off: DOES NOT HOLD
The case as first reported is fixed (`am9015`, `AM9015`, `am-9015` typed again: it stays on, also a deleted product under its stored name). Enter still takes a
product off in these ways, each run:
- **Enter pressed twice on a name of one's own**: Carres campaign, +, `Lamp`, Enter (on), Enter → Lamp is off. The field is emptied after the first (`frame/Drop.tsx:333`), and Enter in an empty field clicks the first line (`:374`), which is the one just ticked, as ticked ones stand on top.
- **Enter in the empty field** of a list opened again with AM 9015 on: AM 9015 goes off.
- **The beginning of another's name**: AM 9015 on, type `AM 90` (no such product), Enter → AM 9015 off. Same line, `:374`.
- **By its code**: 2990, `7218` Enter → TAMMAN on; `7218` Enter again → off. `campaign-goods.ts:16` compares names only; the list finds by code (`Products.tsx:62`, `brand` = series and code).
- **With 100 products on**: `add` is undefined, so `means` is not asked (`Drop.tsx:330-331`): `n1005`, Enter → 99 left.
On a campaign's own page the same component is used and each change is saved at once (by reading).
Not new in this PR's fix: main does the same on Enter in an empty field.
Fix, all five: in a list that takes what is typed, Enter never unticks. At `Drop.tsx:374`, where `add || list.means`: nothing typed → do nothing; else click the first line that is neither off nor on; none such → only empty the field. Unticking stays a press on the line. And ask `means` whether or not `add` is there (for `same` only).

### 2. Typed and gone on from without Enter, it is lost, no hint: DOES NOT HOLD for two kinds of name
Holds for a product's name however it is written (`am9015`, then Create: on it); a part (`am`) takes nothing. Still lost, no *Enter* shown:
- **A code.** `7218` then Create → nothing added. Production: 7 of 2990's sofas go by a code that is not their name (TAMMAN 7218, KELLAPA 5159, PAAU 5157, TANNAH 8210, BADDAK 2385, LOBBI 7256, BOONTAL 2378), and 16 accessories. The Product page takes a code for the product (`meantBy` in `stories.ts:275`); this list does not.
- **A name typed on an earlier campaign**, written as one word: `cornershelf` for *Corner shelf* → no hint, nothing added. `meantBy` looks in `goods` and what is on, not in `kit.typed` (`Products.tsx:49`), while the search finds it by its fold.
Fix: carry the product's code by itself on `Good` (now it is glued into `brand`, in the migration's `concat_ws(' ', e.name, code)`; without touching the migration, take the end of `brand`), let `meantBy` try the name first, then the code; and give it `typed` as well as `goods`.

### 5. With no company chosen, a typed name picks one silently: HOLDS for a name two companies have
`fenrir`, Enter → a plain name; HOUZS Century pressed → its Fenrir; 2990 pressed → 2990's; Carres → gone, as it has none. Also when typed and the company is pressed at once.
**Not for a name one company alone has** (certain): no company, type `Tamman`, press HOUZS Century without Enter → 2990 is chosen on the way, its TAMMAN added, then the press on HC removes it: no product, no word said. It was typed, not picked. Fix: going on without Enter by pressing a company should leave the name plain; simplest is for `forCompany` (`campaign-goods.ts:25`) to keep a dropped `model:` product as its bare name when it came by typing, or for `choose` in `NewCampaign.tsx:79` to say *TAMMAN is not one of HOUZS Century's* with Undo.

## New findings (beside the above)

1. **`Products.tsx:49` · With no company chosen, a name typed before on campaigns of two companies stands twice with one React key.** `Bench` typed for Carres and for HC: `ben` shows three *Bench* rows, and React warns of two children with one key (rows can stay behind after a search). Fix: one line a folded name in `typed`. Certain; production has one campaign today, so not yet seen there. Not from the fixes.
2. **`NewCampaign.tsx:93-97` · Made for a task whose company the kit does not know, the window stands with no company and a grey *Create*, and nothing says why.** Only where `mkt_subsidiaries.active` is false, or when `known` is missing because the app went out before the migration and CMI / Ohana are already left out. Fix: say it once the kit is read. Likely, rare. Order that avoids it: this migration before this app.
3. **`NewTaskWindow.tsx:229` with `frame/Say.tsx` · The refusal of a link stands 3.2 s**, while the page changes to the Work List under it. The one message that says a task is NOT on its campaign is easily missed. Fix: keep it until the next press, or as long as an Undo (6 s). Certain by reading.

## B. The shared list
No other list changes. `add` is passed by two lists only: Products and Claim's *Bank* (`claim/Write.tsx:198`); `means` and `names` by Products alone. Without `add`, `same` and `own` are empty, `meant` is null and Enter clicks the first line that can be pressed, as on main; no hint, nothing taken on leaving. Bank has no `means`, so it compares letters as before; its own bank typed again closes the list. The `unshift` of `same` cannot happen there. Esc and a phone's Back clear what would be taken (`:235`); the Enter that ends a Chinese word is ignored (`:369`); Chinese names are kept as typed and known again with or without the space.

## C. Findings 3, 4, 7, the builder's decisions, the migration
- 3 (a draft keeps its campaign's company), 4 (`known`, `held`) and 7 (`nothingLeft`): hold, by reading and by their tests. A sheet with `sold` is never the one read a moment ago (`keep.ts:146`), so `nothingLeft` cannot be said of an old answer.
- Switching company keeps the product of the same name: right. A whole kind (*All sofas*) ticked for the first company goes, unsaid, though the second has it too: a decision, worth a word to the user.
- A campaign for a task of a company no longer offered: fine; without the task, *Create* waits until one of those offered is chosen.
- `unlinked`: only the window can pass `links`; the connector's call passes none.
- Migration: the old app reads the kit key by key, so `known` and `face` / `off` are ignored. For those minutes a photo in the portal's bucket shows the sofa sign, and one off sale is not marked. Nothing breaks.
- `20261227234500` (names) swaps the `subs` line of the same function; `known` uses the alias `n`, so its pattern is still there exactly once in either order (by reading; the two were not run together).

## What ran
11 Vitest files (Drop, NewCampaign, CampaignPage, NewTask, new-task, task-for, campaigns, claim/*): 303 passed. `validate-marketing-campaign-picks.mjs`: 35 passed. Two read-only SELECTs on names and codes. Not run: a browser, a phone, the time `mkt_campaign_kit` takes on production.

## Probe
Put after the imports, helpers, `beforeEach` and `afterEach` of `NewCampaign.test.tsx`, as `campaign/zz-probe.test.tsx` (deleted from the worktree). What it wrote:
```
code typed twice + Enter [false,["TAMMAN"],[]]
code, gone on [[]]
earlier name cornershelf: hint, gone on; corner-shelf Enter [false,[],["corner-shelf"]]
Lamp Enter Enter [["Lamp"],[]]
am9015 Enter x3 [["AM 9015"],["AM 9015"],["AM 9015","Corner shelf"]]
reopened, Enter on empty field [["AM 9015"],[]]
AM 9015 on; AM 90 Enter [false,[]]
Tamman, then HC pressed [[["TAMMAN"],["2990 Home","Promotion"]],[],["Houzs Century","Promotion"]]
Bench rows without company [["Bench","Bench","Bench"],["Encountered two children with the same key, `%s`. Keys shoul","Encountered two children with the same key, `%s`. Keys shoul"]]
100 on, n1005 Enter [99]
deleted kept; chinese [["AM 9000"],["AM 9000","沙发 角"]]
```
```tsx
import { appendFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { sampleCampKit } from '@/test/mkt-sample-campaigns'

// 2026-12-27 — New Campaign (Marketing View v2, note 10, picture 10a): the window over the page, opened from anywhere in the view,
// for a company, a day or a task; made once, with everything that was typed; closed in between, what was typed is kept.

const acts = vi.hoisted(() => ({ createMktCampaign: vi.fn(), saveMktCampaign: vi.fn() }))
vi.mock('@/lib/marketing/campaign-actions', () => acts)
const db = vi.hoisted(() => ({ rpc: vi.fn(), upload: vi.fn(), remove: vi.fn() }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ rpc: db.rpc, storage: { from: () => ({ upload: db.upload, remove: db.remove }) } }) }))
const nav = vi.hoisted(() => ({ path: '/marketing/calendar', push: vi.fn(), replace: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => nav, usePathname: () => nav.path }))
const library = vi.hoisted(() => ({ asked: null as null | { co: string | null; taken?: readonly string[]; onDone: (add: unknown[], off: string[], late: string[]) => void } }))
vi.mock('../library/Pick', () => ({ default: (p: NonNullable<typeof library.asked>) => { library.asked = p; return <div role="dialog" aria-label="Library" /> } }))

import { guardHolds } from '@/lib/app-update'
import { DropHost } from '../frame/Drop'
import { useFresh } from '../work/fresh'
import { keepDraft, keptDraft } from './draft'
import NewCampaign from './NewCampaign'
import OpenNewCampaign from './OpenNewCampaign'
import { campKitFromRow } from '@/lib/marketing/campaigns'
import { closeNewCampaign, openNewCampaign, type NewCampPreset } from './open-new'

const Fresh = () => <i data-testid="fresh">{useFresh()}</i>
const draw = (who = 'rachel') => render(<DropHost><button type="button" onClick={() => openNewCampaign()}>Open</button><NewCampaign who={who} /><Fresh /></DropHost>)
const press = async (el: HTMLElement) => { await act(async () => { fireEvent.click(el, { detail: 1 }) }) }
const open = async (preset?: NewCampPreset) => { await act(async () => openNewCampaign(preset)) }
const box = () => screen.getByRole('dialog', { name: 'New Campaign' })
const field = (name: string) => within(box()).getByRole('textbox', { name }) as HTMLInputElement
const make = () => within(box()).getByRole('button', { name: 'Create' }) as HTMLButtonElement
const day = (name: string) => within(box()).getByRole('button', { name })
const whose = () => within(box()).getAllByRole('radio').filter(r => r.getAttribute('aria-checked') === 'true').map(r => r.getAttribute('aria-label') ?? r.textContent)
const DOC = { id: 'new', code: 'CMP-CAR-2612-009', name: 'CNY sofas' }
/** What it needs: a name, whose it is, its first and its last day. */
const fill = async () => {
  fireEvent.change(field('Campaign name'), { target: { value: ' CNY  sofas ' } })
  await press(within(box()).getByRole('radio', { name: 'Carres' }))
  await press(day('29 December'))
  await press(day('31 December'))
}

beforeEach(() => {
  for (const f of [...Object.values(acts), ...Object.values(db), nav.push, nav.replace]) f.mockReset()
  nav.path = '/marketing/calendar'
  acts.createMktCampaign.mockResolvedValue({ ok: true, doc: DOC })
  db.rpc.mockResolvedValue({ data: sampleCampKit(), error: null })
  db.upload.mockResolvedValue({ error: null })
  db.remove.mockResolvedValue({ error: null })
})
afterEach(async () => {
  if (screen.queryByRole('dialog', { name: 'New Campaign' })) await act(async () => closeNewCampaign())
  cleanup()
  // Nothing typed is left for the next.
  keepDraft('rachel', null)
  sessionStorage.clear()
})

const CAR = campKitFromRow(sampleCampKit()).subs.find(c => c.code === 'CAR')!.id
const [POS, HC] = ['2990', 'HC'].map(c => campKitFromRow(sampleCampKit()).subs.find(x => x.code === c)!.id)
const mine = { sub: CAR, kind: 'SOFA' }
const kit = { ...sampleCampKit(), models: [{ ...mine, id: 'model:a', name: 'AM 9015' }, { ...mine, id: 'model:c', name: 'AM 9055' },
  { sub: POS, id: 'model:t', name: 'TAMMAN', brand: 'Signature 7218', kind: 'SOFA' }, { sub: POS, id: 'model:k', name: 'KELLAPA', brand: 'Signature 5159', kind: 'SOFA' }, { sub: HC, id: 'model:h', name: 'Zed', kind: 'SOFA' }],
  typed: [{ sub: CAR, name: 'Corner shelf' }, { sub: HC, name: 'Bench' }, { sub: CAR, name: 'Bench' }] }
const chips = () => within(box()).queryAllByRole('button', { name: /^Remove / }).map(b => b.getAttribute('aria-label')?.slice(7))
const list = async () => press(within(box()).getByRole('button', { name: 'Add product' }))
const inp = () => screen.getByPlaceholderText(/^(Search or type|Product name)$/)
const find = (v: string) => fireEvent.change(inp(), { target: { value: v } })
const enter = () => fireEvent.keyDown(inp(), { key: 'Enter' })
const hint = () => !!within(screen.getByRole('menu', { name: 'Products' })).queryByRole('button', { name: 'Enter' })
const go = async (preset?: NewCampPreset, k: object = kit) => { db.rpc.mockResolvedValue({ data: k, error: null }); draw(); await open(preset); await list() }
const out = (n: string, ...x: unknown[]) => appendFileSync('C:/Users/User/AppData/Local/Temp/claude/s/924060610869/scratchpad/a/rv-campaign/out.txt', n + ' ' + JSON.stringify(x) + '\n')
describe('probe', () => {
  it('code', async () => {
    await go({ sub: '2990' }); find('7218'); const h = hint(); enter(); const a = chips(); find(''); find('7218'); enter(); out('code typed twice + Enter', h, a, chips())
  })
  it('code left', async () => {
    await go({ sub: '2990' }); find('7218'); await act(async () => { fireEvent.pointerDown(make()) }); out('code, gone on', chips())
  })
  it('typed before, one word', async () => {
    await go({ sub: 'CAR' }); find('cornershelf'); const h = hint(); await act(async () => { fireEvent.pointerDown(make()) }); const a = chips()
    await list(); find('corner-shelf'); enter(); out('earlier name cornershelf: hint, gone on; corner-shelf Enter', h, a, chips())
  })
  it('enter twice', async () => {
    await go({ sub: 'CAR' }); find('Lamp'); enter(); const a = chips(); enter(); out('Lamp Enter Enter', a, chips())
  })
  it('enter thrice', async () => {
    await go({ sub: 'CAR' }); find('am9015'); enter(); const a = chips(); enter(); const b = chips(); enter(); out('am9015 Enter x3', a, b, chips())
    fireEvent.keyDown(document, { key: 'Escape' })
  })
  it('ticked, enter on empty', async () => {
    await go({ sub: 'CAR' }); find('am9015'); enter(); fireEvent.keyDown(document, { key: 'Escape' }); await list(); const a = chips(); enter(); out('reopened, Enter on empty field', a, chips())
  })
  it('beginning', async () => {
    await go({ sub: 'CAR' }); find('am9015'); enter(); fireEvent.keyDown(document, { key: 'Escape' }); await list(); find('AM 90'); const h = hint(); enter(); out('AM 9015 on; AM 90 Enter', h, chips())
  })
  it('sole, other company', async () => {
    await go(); find('Tamman'); const hc = within(box()).getByRole('radio', { name: 'Houzs Century' }); await act(async () => { fireEvent.pointerDown(hc) }); const a = [chips(), whose()]; await press(hc); out('Tamman, then HC pressed', a, chips(), whose())
  })
  it('plain on, same in two companies typed rows', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    await go(); find('ben'); out('Bench rows without company', screen.getAllByRole('menuitemcheckbox').map(r => r.textContent), err.mock.calls.map(c => String(c[0]).slice(0, 60))); err.mockRestore()
  })
  it('hundred', async () => {
    const many = Array.from({ length: 100 }, (_, i) => ({ ...mine, id: `model:n${i}`, name: `N ${1000 + i}` }))
    keepDraft('rachel', { id: 'x', sub: CAR, files: [], fields: { name: '', theme: '', kind: 'promotion', from: '', until: '', offers: [], products: many.map(m => ({ id: m.id, name: m.name })) } } as never)
    await go({ sub: 'CAR' }, { ...kit, models: many }); find('n1005'); enter(); out('100 on, n1005 Enter', keptDraft('rachel')?.fields.products.length)
  })
  it('chinese + deleted', async () => {
    keepDraft('rachel', { id: 'x', sub: CAR, files: [], fields: { name: '', theme: '', kind: 'promotion', from: '', until: '', offers: [], products: [{ id: 'model:gone', name: 'AM 9000' }] } } as never)
    await go({ sub: 'CAR' }); find('am9000'); enter(); const a = chips(); find('沙发 角'); enter(); find('沙发角'); enter(); out('deleted kept; chinese', a, chips())
  })
})
```
