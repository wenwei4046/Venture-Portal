# Second look at PR #1381 (feat/marketing-v3-chat at b38b8df55)

Nothing blocks going live. Findings 1, 2 and 3 hold. Five small new findings, none serious.

## 1. A missed read of the bell: HOLDS
Simulated on the real `usePulse` + `useChannel` (probe 1), one asker with the bell's own pace (`live: BELL, deaf: 2 min`):

| situation | questions |
|---|---|
| quiet hour, heard | 8-9 |
| an hour in which every answer is a refusal | 9 |
| an hour in which no answer ever comes (request hangs) | 6; a notice after it is asked for within 0.5 s |
| database back after an hour of refusals | asked again within 10 min (2 times) |
| tab hidden 6 h with 50 notices | 0; looked at again: 1 |
| channel lost, half an hour | 2 (counted while the hung request still stood open, so the 10-minute limit applied; every 2 min otherwise) |

- Silent for good: not found. A hung request keeps `owed` above 0 for the life of the page, but that only slows the clock to 10 min; words from the channel still go through at once (`pulse.ts:240`).
- Laptop asleep, network gone and back: `lost` is set, the clock takes over, and the first join after it tells `notice` and `chat` again within 20 s. A renewed session does not rejoin the channel in this code (read, not run).
- Ten tabs: only the one in sight asks (`seen()` in `settle`, `back`, the clock).
- List / task / Home a minute: I did not count these again; `asks.test.tsx` does, and passes.
- One hole in "left in peace": new finding 2.

## 2. A chat message sent twice: HOLDS
- Two presses: the box is emptied by the first, so the second has nothing to send (read, not run). *Send again* goes under the same id.
- Lost answer, then *Send again*: `mkt_chat_send` takes the lock, then looks (a new snapshot in a volatile function), finds the row and returns it; the notices stand inside `IF v_new`. Nobody told twice. The unique index is the second guard. A true race of two connections was not run: PGlite has one.
- Read in the thread before the answer: removed from the unsent, `add` drops the double by id.
- Same words from two tabs: two ids, two messages. That is two messages on purpose.
- Old app: no `p_more`, `v_once` is NULL, no lock, `data` stays NULL. Behaves as today.
- After a reload the unsent one is gone, so it cannot be sent twice, but it is lost: new finding 1.

## 3. The card where nothing is covered: HOLDS
- Stays for ever: no, a timer of 9-15 s ends it. Leak: `shut` aborts all listeners and clears both timers; `destroy`, `send`, `sync` all call `fold`.
- Focus and keys: it takes no focus and hears no key.
- List or window opening: `empty` looks for `OPEN`, on every press and every 700 ms. Resize: gone, comes again. Under 700 px: none. Reduced motion: no animation.
- Hidden at its end: not read. (The walking buddy does not have that rule: new finding 3.)
- Comes back: yes, every time it is sent off before its time, at the next look (5 s), without a limit and without counting among the three. That is the design as written in the rules; somebody who opens lists all day sees it often until it once stands 9 s.
- Covers something: only what is narrower than its measuring steps: new finding 4.

## Findings 4, 5, 6
- 4 (own second window): holds. `mkt_chat_ping` tells every roster login of the thread, the writer included, with the other person's record for a direct message.
- 5 (recurring task's first person): holds, by reading and by the suite.
- 6 (`wrote`): holds. The layout only reads one request header; session, account and gates are untouched. A plain refresh carries no `next-action`, so false; an action that draws the page again carries it, so true. Next deletes that header when an action redirects (`action-handler.js:307`), but no Server Action file in `lib/marketing` redirects.

## D. The migration against production as it is
Read on production today (functions, policies, views, triggers, constraints, grants; read only).
- **Old app in the five minutes: nothing breaks for anybody.**
  - Functions that name `mkt_spaces`: 13. Four name a dropped column: `mkt_lib_unfiled` (swapped), `mkt_space` (written again), `mkt_space_save`, `mkt_space_of` (dropped). `mkt_buddy` and `mkt_buddy_save` read the whole row (`SELECT * INTO`); the suite calls `mkt_buddy_save` before and after the drop in one session and it answers.
  - No row policy, view or trigger names a dropped column. The CHECKs on them go with them.
  - The old app calls none of the three dropped functions (only its lists of names have them). The phone app neither.
  - The old connector's `my_marketing_space` still calls `mkt_space()`: answered; `my_status` comes empty.
  - The old buddies read `news` of `mkt_talk_counts()`: absent, read as none. For those minutes they bring no comment; no error.
  - `cron.job` does not exist on production, so no database cron.
- **`mkt_chat_send`, 3 to 4 parameters**: the old call by name (`p_with, p_body, p_project`) resolves to the new one. The old one is dropped, so there is no ambiguity.
- **Managers deleting**: `has_any_action(ARRAY['marketing.manage'])`, no title. The words go from the page (`mkt_talk_whole`), the counts, the connector (same function) and the bell (the lines are deleted). A push already on a phone cannot be called back.
- **Closed**: `mkt_waits_for`, `mkt_chat_ping` to everybody signed in; `mkt_buddy_calls`, `mkt_chat_send` to anon and PUBLIC. The channel's policy lets a login hear only `bell:<its own id>`.
- **Deleted for good**: the drop takes one saved board and two old pets' names. The user's words name cover, status and photos, then "资料全部都可以删除掉". The integrator needs his yes for the board and the pets if he reads that narrowly.

## New findings
1. **`home/useTalk.ts:47` · an unsent message is lost without a word when one leaves the Home** · certain (probe 2).
   It lives in the component's state only. Make it: go offline, send, *Send again* appears, press any row of the menu, come back: gone. No `beforeunload` guard either (`guardHolds()` is false). On main the words went back to the box and were lost the same way on leaving, so it is not worse than today, but the rules now say it "stands in its chat".
   Fix: keep the held ones, with their ids, in `sessionStorage` per login (as `talk/drafts.ts` keeps comments).
2. **`shell/pulse.ts:240` · a channel that comes and goes passes by the back-off** · mechanism certain (probe 1), how often it happens on production unknown.
   Each join tells `notice` and `chat`, and the ear asks at once whatever `missed` or `owed` say. With a join every 10 s and every answer refused: 30 questions in 10 min from one asker, where the back-off alone would give about 4. A page has three to five askers.
   Fix: for words that carry `joined`, ask only if `ripe(AGAIN)` when `missed || owed`.
3. **`lib/marketing/buddy/engine.ts:1569` · a walking buddy's words count as told though the tab was hidden** · certain (probe 3).
   Make it: a colleague's buddy starts to speak, switch to another tab for 16 s: `told` has the line, and on this device it never comes again. The bell still has it. The card of finding 3 does this right.
   Fix: in `then()`, if `document.hidden`: `walked.pop(); part(true)` without `toldOf`.
4. **`buddy/corner.ts:218` · `nook` / `empty` miss what is narrower than 22 px inside a part taller than 120 px** · the miss is certain (probe 4: a button 20 px wide, one 16 px wide and a word 18 px wide were covered; 21 and 24 px, at the one place tried, were found). I found no such thing on a page of today: likely harmless now.
   Fix: for `whole`, step 10 px across.
5. **`buddy/apart.ts` · the card cannot be put away** · certain, by reading.
   A press anywhere on it opens the place and marks the line as told; there is no way to say "not now" but to wait 9-15 s.
   Fix: a small × that ends it as `read`, or leave it.

## What ran
- Vitest shell, buddy, home, lib/marketing/buddy: 291 passed. `validate-marketing-tags.mjs`: 122 passed.
- Not run: the other SQL suites, a browser, two real connections at once.
- The probes were moved out of the worktree; `git status` there is clean.

## Probes
Each ran in the worktree as `zz-probe-*`.

### Probe 1 (src/components/mkt/shell/)
```ts
import { act, renderHook } from '@testing-library/react'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
const line = vi.hoisted(() => ({ status: (_: string) => {}, hears: {} as Record<string, (m: unknown) => void> }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ realtime: { setAuth: async () => {} }, getChannels: () => [], removeChannel: async () => 'ok',
  channel: () => { const c = { on: (_: string, f: { event: string }, h: (m: unknown) => void) => { line.hears[f.event] = h; return c }, subscribe: (s: (x: string) => void) => { line.status = s; return c } }; return c } }) }))
import { BELL, MINUTE, useChannel, usePulse } from './pulse'
let sight = 'visible'
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })
const see = (s: string) => { sight = s; act(() => { document.dispatchEvent(new Event('visibilitychange')) }) }
let mode: 'ok' | 'fail' | 'hang' = 'ok', n = 0
const ask = () => { n++; return mode === 'hang' ? new Promise<boolean>(() => {}) : Promise.resolve(mode === 'ok') }
const took = () => { const x = n; n = 0; return x }
beforeEach(() => { vi.useFakeTimers({ now: Date.parse('2026-12-27T02:00:00Z') }); vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => sight as 'visible') ; n = 0; mode = 'ok'; sight = 'visible' })
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers() })
const begin = async (join = true) => {
  const h = renderHook(() => { useChannel('u'); const p = usePulse(ask, { on: ['notice', 'wrote', 'read'], live: BELL, deaf: 2 * MINUTE }); return p })
  await act(async () => h.result.current.now())
  if (join) act(() => line.status('SUBSCRIBED'))
  await wait(500)
  return h
}
it('silence and storms', async () => {
  const log: Record<string, unknown> = {}
  const h = await begin(); log.start = took()
  await wait(3600_000); log.quietHour = took()
  mode = 'fail'; line.hears.notice({}); await wait(3600_000); log.failHour = took()
  mode = 'ok'; await wait(601_000); log.recoveredWithin10m = took()
  await wait(3600_000); log.quietHourAfter = took()
  mode = 'hang'; line.hears.notice({}); await wait(3600_000); log.hangHour = took()
  mode = 'ok'; line.hears.notice({}); await wait(500); log.noticeAfterHang = took()
  await wait(3600_000); log.hourAfterHang = took()
  see('hidden'); for (let i = 0; i < 50; i++) line.hears.notice({}); await wait(6 * 3600_000); log.hidden6h = took()
  see('visible'); await wait(500); log.back = took()
  act(() => line.status('CHANNEL_ERROR')); await wait(1800_000); log.deafHalfHour = took()
  // flapping every 10 s, database refusing
  mode = 'fail'
  for (let i = 0; i < 60; i++) { act(() => line.status('SUBSCRIBED')); await wait(5000); act(() => line.status('CHANNEL_ERROR')); await wait(5000) }
  log.flap10s_10min_failing = took()
  for (let i = 0; i < 20; i++) { act(() => line.status('SUBSCRIBED')); await wait(25_000); act(() => line.status('TIMED_OUT')); await wait(5000) }
  log.flap30s_10min_failing = took()
  mode = 'ok'
  for (let i = 0; i < 60; i++) { act(() => line.status('SUBSCRIBED')); await wait(5000); act(() => line.status('CHANNEL_ERROR')); await wait(5000) }
  log.flap10s_10min_ok = took()
  console.log(JSON.stringify(log, null, 1)); h.unmount(); expect(1).toBe(1)
})
```

### Probe 2 (src/components/mkt/home/)
```ts
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
const actions = vi.hoisted(() => ({ sendMktChat: vi.fn(), readMktChat: vi.fn() }))
vi.mock('@/lib/marketing/actions', () => actions)
vi.mock('@/lib/marketing/chat-read', () => ({ readChatThread: async () => null, readChatListNow: async () => null }))
vi.mock('@/components/hrv/toast', () => ({ flash: vi.fn() }))
import { chatListFromRow, chatThreadFromRow } from '@/lib/marketing/chat'
import { homesOf } from '@/lib/marketing/home/room'
import { sampleChats, sampleHomes, sampleTalk } from '@/test/mkt-sample-home'
import { EditedFields, guardHolds } from '@/lib/app-update'
import { DropHost } from '../frame/Drop'
import TeamChat from './TeamChat'
import { useTalk } from './useTalk'
function Chat() { const talk = useTalk({ list: chatListFromRow(sampleChats()), talk: chatThreadFromRow(sampleTalk()), canSpeak: true, openWith: null })
  return <TeamChat talk={talk} who={{ first: 'R', people: homesOf(sampleHomes()).people, nameOf: k => k, own: 'rabbit' }} phone={false} onHide={vi.fn()} onSay={vi.fn()} onStick={vi.fn()} onPhoto={vi.fn()} /> }
afterEach(cleanup)
it('held: guarded? there after leaving the page?', async () => {
  actions.sendMktChat.mockRejectedValue(new Error('gone'))
  const one = render(<DropHost><Chat /></DropHost>)
  const box = screen.getByRole('textbox') as HTMLInputElement
  const e = new EditedFields(); void e
  fireEvent.change(box, { target: { value: 'Long message' } }); fireEvent.keyDown(box, { key: 'Enter' })
  await act(async () => { await new Promise(r => setTimeout(r, 20)) })
  console.log('held shown', !!screen.queryByText('Send again'), 'box', JSON.stringify(box.value), 'guardHolds', guardHolds(), 'dialog', document.querySelectorAll('[role=dialog]').length)
  one.unmount(); render(<DropHost><Chat /></DropHost>)
  console.log('after leaving and coming back', !!screen.queryByText('Send again'), !!screen.queryByText('Long message'), 'storage', sessionStorage.length + localStorage.length)
  expect(1).toBe(1)
})
```

### Probe 3 (src/lib/marketing/buddy/): the head of engine.test.ts up to its first describe, then
```ts
it('hidden while it speaks', async () => {
  await start()
  calls = [call('a')]
  await news()
  console.log('speaks', bubble())
  const h = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  await wait(16_000)
  console.log('told while hidden', told())
  h.mockReturnValue(false); touch(); await news()
  console.log('looked at again', bubble(), guest())
  expect(many).toBeTruthy(); expect(x).toBeTruthy(); expect(describe).toBeTruthy()
})
```

### Probe 4 (src/components/mkt/buddy/): the head of corner.test.ts up to its first describe, then
```ts
it('narrow things in a tall card', async () => {
  await start()
  const card = put('div', 0, 200, 400, 640, CARD)
  const size = { w: 344, h: 100 }
  console.log('free', corner?.nook('edge', size))
  for (const [w, right] of [[20, 23], [21, 23], [16, 45], [24, 23]] as const) {
    boxes = boxes.filter(b => b.el === card)
    put('button', right, 780, w, 28, {}, card)
    console.log('button', w, 'at right', right, '->', JSON.stringify(corner?.nook('edge', size)))
  }
  boxes = boxes.filter(b => b.el === card)
  const b = put('b', 24, 780, 18, 16, {}, card); write(b, '7', 24, 780, 18, 16)
  console.log('word 18 wide ->', JSON.stringify(corner?.nook('edge', size)))
  let hits = 0; const was = document.elementsFromPoint
  document.elementsFromPoint = (x, y) => { hits++; return was(x, y) }
  boxes = []; put('div', 0, 0, 1440, 900, { ...CARD, cursor: 'pointer' })
  corner?.nook('edge', size); console.log('hits, all pressable', hits)
  expect([busy, says, HEADS]).toBeTruthy(); expect(describe).toBeTruthy()
})
```
