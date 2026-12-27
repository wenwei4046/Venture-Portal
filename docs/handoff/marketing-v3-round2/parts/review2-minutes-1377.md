# Second look at PR #1377 (Minutes)

**Nothing blocks #1377: 1, 2, 5 and B hold.** There is one real bug left to fix (new finding 1, small) and one minor hole. I tested against aea1ff2e2 plus the builder's uncommitted edits to `useMinutes.ts` and its test. Those edits (a save nobody answered, then the page opened again) are still moving and I have not reviewed them.

**1. A change after a signature: holds.**
- `mkt_minutes_note` runs while the row is locked. Any signature, ten quiet minutes or an hour ends the sitting.
- My own PGlite probe ran 25 minutes with two writers, three signers and time jumps of up to 29 minutes. All 54 signatures matched what the record says stood there, and no change chain broke.
- A save sent again at the old count gets `PT409`; at the new count it adds no row.
- Midnight cannot matter: sittings compare instants, never office days.

**2. "Nothing changed": holds.**
- 133,882 changed texts (Chinese, blanks, line breaks): none silent, no wrong words.
- 31,744 changed lists (moved, added, removed, blank rows, with and without keys): none silent, line counts right.
- Harmless leftover: in about 1.3% of the texts, a blank removed next to a changed word is not marked. The word itself is.

**5. Finished minutes emptied: holds for everything the page can send.**
- Refused: a required text blank or null, the title, and People where the template requires it.
- Allowed: a non-required list left with only blank rows.
- The suite also covers a field that was already empty and required lists. By reading, a section the template lacks is refused and a missing template version gives no gaps.
- The one hole is new finding 2.

**B. `mergeLines` / `rebase`: holds.**
- I tried nine cases by hand: a line made here, emptied here, removed by either side, or shortened, with the answer lost and the other person writing on it. Nobody's words were lost.
- Worst result: if the other person replaced a line whose save was never answered, both texts stand ("qux foo").
- The only other change is that blank base lines are now compared too. I found nothing it breaks.
- I did not repeat the builder's random page runs. They are still owed, all the more since `useMinutes.ts` is changing.

**C. The migration against production: safe to apply before the merge.**
- **Production, read today:** two rows (one completed and deleted, one draft), all five columns NULL. Five of the six bodies have the md5s in the migration's head. `mkt_pic_may_read` reads f3c75aec, the carriage-return difference already in the note.
- **Callers:** the only live functions that call a dropped one are `mkt_minutes_write`, `mkt_minutes_finish`, `mkt_pic_stage_file` (all three replaced here) and `mkt_pic_minutes_answer` (dropped here).
- **Old app:**
  - `/t/<code>` turns the missing function's error into null, so a task's link still draws.
  - *Stop link* and the PIC's answer could only fail for a link that was sent, and there are none.
  - Its Edit and Done are accepted; `open` and `pic` are ignored.
  - The connector reads missing fields as empty.
- **Phone app, crons, notices:** I found no use of anything dropped.
- **Rights:** anon and PUBLIC can call none of the new functions, and the six helpers are closed to signed-in people too. `mkt_minutes_finish` asks Create or Edit. `mkt_minutes_sign_own` and `mkt_minutes_changed` ask View, as their screens do. The edits table has row security on and no client grants.

**New findings (2)**

1. `src/components/mkt/minutes/useMinutes.ts:389` (line at aea1ff2e2), `sign: () => press(signMktMinutes, …)` · **Certain** (two page probes) · Sign does not wait for this person's own unsaved words, though the page shows them.
   - **How:** on finished minutes, type in Objective while saves fail, leave, open them again and press *Sign* at once. The screen says "Mei words", but the database is signed with the old text, and "Mei words" is written after it. It also happens when Siti presses Done while Mei's last word is unsaved or still being sent, and Mei then presses Sign.
   - **Effect:** nothing is lost, but the record says she signed a text she did not see, and that she changed it afterwards.
   - **Fix:** do as `finish` does: `sign: async () => (await ready()) && press(…)`. Test that the write comes before the signature, and that a refused save stops the signature and says why.
2. `supabase/migrations/20261227220000_marketing_minutes_signed_by_all.sql:345` and `mkt_minutes_missing` · **Certain, low** · The database's `btrim` strips only ordinary spaces.
   - **How:** call `mkt_minutes_write` directly on finished minutes with a required text of `"\n"`, a non-breaking space or a full-width space (U+3000), or a title of a non-breaking space. It is taken, and they stand empty. The page trims these itself and never sends them.
   - **Fix:** in `mkt_minutes_gaps` and the title check, count a value as empty when nothing but white space is left, those two characters included. It can wait.

**Ran:** PGlite `minutes-signed`, 224 checks passed; nine Vitest files, 216 tests passed (minutes, connector, table reads and writes, audit registry). **Not run:** the other Marketing suites, types, a drawn page. My probe files are deleted and nothing else in the worktree was touched.

---

# The probes

## New finding 1: two page probes

They only logged; they assert nothing. The file was the head of `MinutesPage.test.tsx` (everything before its first `describe(`) followed by this. `log` is what to turn into `expect`s.

```tsx
describe('probe', () => {
  it('sign with own words not kept', async () => {
    const log: unknown[] = []
    const { unmount } = draw(KICK, { signed: { by: { name: 'Siti', staff: id('Siti'), at: '2026-12-24T17:10:00+08:00' } }, status: 'completed' })
    await more('Edit')
    acts.writeMktMinutes.mockImplementation(async () => { throw new Error('Failed to fetch') })
    type(field('Objective'), 'Mei words'); await pass(900); unmount(); await pass(0)
    acts.writeMktMinutes.mockImplementation(async (...a: Parameters<typeof write>) => { log.push(['write', a[1], a[2]]); return write(...a) })
    const s0 = acts.signMktMinutes.getMockImplementation()!
    acts.signMktMinutes.mockImplementation(async (...a: unknown[]) => { log.push(['sign', a[1], 'db says', ((rows as Row).vals as Row).Objective]); return s0(...a) })
    drawAgain()
    log.push(['screen', section('Objective').textContent])
    await press(screen.getAllByRole('button', { name: 'Sign' })[0]); await pass(7000)
    log.push(['end', ((rows as Row).vals as Row).Objective, signs()])
  })
  it('siti finishes while mei types, focus gone', async () => {
    const log: unknown[] = []
    draw()
    type(field('Objective'), 'Mei words')
    siti()
    const s0 = acts.signMktMinutes.getMockImplementation()!
    acts.signMktMinutes.mockImplementation(async (...a: unknown[]) => { log.push(['sign', a[1], 'db says', ((rows as Row).vals as Row).Objective]); return s0(...a) })
    acts.writeMktMinutes.mockImplementation(async (...a: Parameters<typeof write>) => { log.push(['write', a[1]]); await new Promise(z => setTimeout(z, 2000)); return write(...a) })
    window.dispatchEvent(new Event('focus')); await pass(50)
    const b = screen.queryAllByRole('button', { name: 'Sign' })[0]
    log.push(['screen', section('Objective').textContent, !!b])
    if (b) { await press(b); await pass(9000) }
    log.push(['end', ((rows as Row).vals as Row).Objective, signs(), said()])
  })
})
```

What they logged:

```
first:
["screen","ObjectiveMei words"]
["sign",4,"db says","Sell 120 sofa subscriptions before Chinese New Year."]
["write",4,{"vals":{"Objective":"Mei words"}}]
["end","Mei words",["SSiti24 Dec, 5:10 pm","AAli","JJason","MMei24 Dec, 6:10 pm","RRachel"]]

second:
["screen","ObjectiveMei words",true]
["sign",5,"db says","Sell 120 sofa subscriptions before Chinese New Year."]
["write",5]
["end","Mei words",["SSiti24 Dec, 5:15 pm","AAli","JJason","MMei24 Dec, 6:10 pm","RRachel"],null]
```

## New finding 2: PGlite probe

The part of `tests/member-sql/zz-probe.mjs` that shows it (the two-writer random runs left out).

```js
import { id, MAKER, MANAGER, marketingDb, S, U } from './marketing-db.mjs'
const m = await marketingDb(); const { one, q, as, asSystem } = m
await asSystem(); await q('CREATE TABLE IF NOT EXISTS public.user_permission_cells (user_id uuid NOT NULL, function_key text NOT NULL, action text NOT NULL, scope text)')
const L = (rows, ids) => ({ rows, ids })
const long = 'N'.repeat(60)
const T = await as(U.josiah, MANAGER).then(() => one(`SELECT public.mkt_minutes_form_save($1,NULL,$2::jsonb,true,$3)`, [id(9100), JSON.stringify({ name: 'Long', fields: [
 { id: 't', name: 'Long', type: 'Title' }, { id: 'p', name: 'Project (from Projects)', type: 'Project link', lock: true }, { id: 'a', name: 'Attendees', type: 'People', lock: true, req: true },
 { id: 'x', name: long, type: 'Long text' }, { id: 'o', name: 'Objective', type: 'Long text', req: true }, { id: 'n', name: 'Number', type: 'Number', req: true },{ id: 'd', name: 'Decisions', type: 'Table', ask: 'decide', columns: [{ name: 'Decision', type: 'Text' }], cols: [{ name: 'Decision', type: 'Text' }] }, { id: 'e', name: 'Meeting date', type: 'Date', req: true }] }), id(9200)]).catch(e => ({ err: e.message })))
const w = (mid, rev, p, u = U.mei) => as(u, MAKER).then(() => one(`SELECT public.mkt_minutes_write($1,$2,$3::jsonb)`, [mid, rev, JSON.stringify(p)])).catch(e => ({ err: e.code + ' ' + e.message }))
const fin = (mid, rev) => as(U.mei, MAKER).then(() => one(`SELECT public.mkt_minutes_finish($1,$2)`, [mid, rev])).catch(e => ({ err: e.code + ' ' + e.message }))
let a = await w(id(1), null, { template: T.id, version: T.version, title: 'A', people: [S.mei, S.ali], vals: { Objective: 'o', Number: '0', [long]: 'one', Decisions: L([['床垫 a']], ['d']) } })
a = await fin(id(1), a.rev)
const steps = [['blank obj', { vals: { Objective: '  ' } }], ['null obj', { vals: { Objective: null } }], ['newline obj', { vals: { Objective: '\n\t' } }], ['nbsp', { vals: { Objective: '\u00a0' } }], ['ideographic', { vals: { Objective: '\u3000' } }], ['title', { title: ' ' }], ['title nbsp', { title: '\u00a0' }], ['people', { people: [] }], ['non-req list blank', { vals: { Decisions: L([['']], ['d']) } }]]
for (const [n, p] of steps) { const x = await w(id(1), a.rev, p); console.log(n, x); if (x.rev) a = x }
process.exit(0)
```

What it said: `blank obj`, `null obj`, `title` and `people` were refused with 22023. **`newline obj`, `nbsp`, `ideographic` and `title nbsp` were taken**, status still `completed`. `non-req list blank` was taken, rightly.
