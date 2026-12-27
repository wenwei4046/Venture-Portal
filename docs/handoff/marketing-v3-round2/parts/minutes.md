# Minutes (Marketing View v3, round 2) — the review of PR #1377, paused 27 Dec 2026, ~18:52 by this PC's clock

- **Repo / branch / PR**: wenwei4046/Venture-Portal, `feat/marketing-v3-minutes`, PR **#1377** (open, not merged). Last commit **aea1ff2e2** ("WIP: paused, …"), pushed. origin/main is merged up to c37b789d2 (#1376, #1379). DESIGN.md number: **v4.363** (given by the coordinator).
- **Migration**: `supabase/migrations/20261227220000_marketing_minutes_signed_by_all.sql` — **NOT applied to production**. This review changed it (new helper `mkt_minutes_gaps`, `mkt_minutes_note` rewritten), so it may still be edited freely. Order: after `20261227060000` (live), **before** the merge (the app that runs keeps working on it). Only the integrator applies it. It sorts before `20261227224500_marketing_sold_tab.sql` (from main); the two touch nothing in common, and the suite runs mine last.
- Worktree here: `.claude/worktrees/mv3-minutes` (clean).

## The nine findings, and `.choose` — all FIXED, each with a test that was red before

1. **The record loses what somebody signed** — fixed. `mkt_minutes_note`: a sitting ends at any signature (`also` and Done's `by`), after ten quiet minutes, and **an hour after it began** (my choice for "an end of its own"). It and the signatures use `clock_timestamp()`, taken while the row is held, so their order is the true one. Suite: section *What somebody signed stays on record*, and in the random runs at its end every signature is held to what the record says stood there then.
2. **"Nothing changed"** — fixed. `src/lib/marketing/minutes-changes.ts`: raw values compared; year shown, whole names (`full`, new in `mkt_minutes_changed`), a blank taken out with the words round it, *moved up / moved down*; a row is never dropped. `minutes-changes.test.ts` (16). The reviewer's `probe3` and 200,000 random texts: nothing silent, nothing wrong; `probe5` says all four.
3. **Signatures above a later section** — fixed. `signsAt` is gone; the page draws them at the foot always, `formFields` saves the Signature field last.
4. **Wrong time** — fixed. `PartEdit.at`; `Changes.tsx` shows a part's own time where it differs from the sitting's last (the clock alone on the same day). The connector: `when` per change.
5. **Finished minutes emptied** — fixed. DB: `mkt_minutes_gaps` in `mkt_minutes_write` → `22023` *The minutes are done: Decisions cannot be left empty.* (title too; what was already empty before holds nobody back). App: `emptied` / `asKept` in `minutes-doc.ts`; never sent; *Has to be filled in* at the box (`Asks` in `Parts.tsx`), only on finished ones; Done leads there; read, they are as they were.
6. **Done in another window of the same login** — fixed (`MinutesPage.tsx`, ref `asking`): said and read as for somebody else, shared login too; only one's own press is silent.
7. **`marketing-view.md` promised a PIC link** — fixed.
8. **"Signed" without a signature** — fixed: `hasSigned` in `minutes-doc.ts`, used by `useMinutes.sign`.
9. **No login** — fixed: `noLogin` in `mkt_minutes_whole`, `signers().login`, *No login* in `SignList`; connector `was_there_and_has_no_login`.
- **`.choose` on the PIC's page of a task** — fixed as class `.wide { flex: 1 1 300px }` in `pic.module.css`, used by `PicAnswer.tsx` alone (on `.choose` itself it would have made the minutes' and the work's buttons 300 px high: they stand in columns). Test in `PicPage.test.tsx`.

**Found on the way, fixed in the last commit** (live since #1364, very rare): a line of a list emptied or made here, its save's answer lost, and written on by somebody else meanwhile — their words were written over. `mergeLines` / `rebase` in `minutes-doc.ts` (a base that lacks the line counts as blank). Two new tests in `minutes-doc.test.ts`.

## What was run

- Green: PGlite `minutes-signed` 224 checks, `minutes-v3` 240, `pic-link` 56, `task-minutes` 53 (after the merge of main); `MinutesPage.test.tsx` 69, `minutes-doc` 35, `minutes-form`, `minutes-changes` 16, `toolkit/marketing.test.ts` 33, `PicPage.test.tsx` 19. Types clean at 6fa7302e3 (before the last small change of `minutes-doc.ts`). The eleven faults put into the migration's new statements are all noticed.
- Random runs with a new act (Mei empties a box): 280 runs, two lost Siti's words (seeds 1043, 1101) → the fault above; both pass now. **The rest has not been run again since the fix.**

## LEFT, in order

1. `gh pr checks 1377` for aea1ff2e2; types and eslint on the changed files once more.
2. The random runs again, a few hundred (below: how).
3. Not run since the review's changes: Marketing's other Vitest files, the guard tests (`src/lib/*.test.ts`: write-pages, permission-table-*, page-tabs, private-columns, office-clock-sql, conflict-errcode, read-only …), the other Marketing PGlite suites (comments, calendar-v2, library-folders, campaign-records, new-task, two-pics, task-pic-stage, pic-calendar, sold-lines …), and `npm run ai:pages` (the connector's answer has two new fields).
4. One look at 1440 and 390, one page at a time: finished minutes in *Edit* with a required section and the title emptied; the *Edited by* list with a part's own time at the right; *No login* under Signatures. CSS that nobody has seen drawn yet: `.asks`, `.nameOff`, `.head .asks`, `.edits dt > time`, `.signs small` in `minutes.module.css`, `.wide` in `pic.module.css`.
5. Words: the *Tests* line of the entry V3 — MINUTES in `.claude/rules/marketing/marketing-view.md` still says 870 random runs (add: with boxes emptied, and what they found); the PR body still has the old numbers and says "ten minutes" alone — 196 → 224 checks, 22 → 33 faults in the migration, helper `mkt_minutes_gaps`, a sitting also ends at a signature and after an hour, required parts cannot be emptied, *No login*, each part its own time, two production minutes with no link and no PIC.
6. Tell the coordinator: he looks at 1, 2 and 5 again and lands it.

## Good to know

- In the six templates production has made for v3, **People is not required** (only the older *New minutes* asks it), so People of finished minutes may be emptied there; the database names it by the field (*Attendees*).
- `PicMinutes.tsx`: #1379 edits it, this PR deletes it — solved in the merge by deleting it (the coordinator's word: "whoever lands second takes yours").
- Production, told by the coordinator at 17:59 on 27 Dec: back up; the six bodies still have the md5s named in the migration's head; 2 minutes, none with a link or a PIC. `mkt_pic_may_read` reads f3c75aec there because of carriage returns; the swap is blind to them.
- PGlite's clock is in milliseconds: the suite waits `tick()` between a change and a signature.
- A sitting's hour, words at the box only on finished ones, and saying one's own name for another window are my decisions; the user has not been asked.

## The random runs (kept nowhere in git)

`awk '/^describe\(/{exit} {print}' src/components/mkt/minutes/MinutesPage.test.tsx > head.tsx`, then `cat head.tsx body.tsx > src/components/mkt/minutes/zz-fuzz.test.tsx`, `FROM=1 SEEDS=110 npx vitest run src/components/mkt/minutes/zz-fuzz.test.tsx --reporter=dot` (~95 s), and delete the file again. The body:

```tsx

// ── Mei on the page, Siti elsewhere, a line that breaks: nothing either wrote is lost or stands twice; done, they stay done and signed ──
const rnd = (seed: number) => () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff }
const SEEDS = Number(process.env.SEEDS ?? 60)
const FROM = Number(process.env.FROM ?? 1)
describe('fuzz', () => {
  it.each(Array.from({ length: SEEDS }, (_, i) => FROM + i))('seed %i', async seed => {
    const r = rnd(seed * 7919)
    const pick = <T,>(l: readonly T[]) => l[Math.floor(r() * l.length)]
    const log: string[] = []
    let mode: 'ok' | 'lost' | 'never' = 'ok'
    let readFails = 0
    /** What was written once they were done, by whom: each of them is named on the line that says who changed them last. */
    const line = async <T,>(what: string, does: () => Promise<T>): Promise<T> => {
      const m = mode
      mode = 'ok'
      if (m === 'never') { log.push(`    ${what} never came`); throw new Error('Failed to fetch') }
      const a = await does()
      log.push(`    ${what} => ${JSON.stringify(a).slice(0, 160)}${m === 'lost' ? ' (answer lost)' : ''}`)
      if (m === 'lost') throw new Error('Failed to fetch')
      return a
    }
    acts.writeMktMinutes.mockImplementation((key: string, rev: number | null, patch: MinPatch) => line(`write ${rev} ${JSON.stringify(patch.vals ?? patch).slice(0, 300)}`, () => write(key, rev, patch)))
    const [fin, sig] = [acts.finishMktMinutes.getMockImplementation(), acts.signMktMinutes.getMockImplementation()] as ((...a: unknown[]) => Promise<unknown>)[]
    /** What has to be filled in and is not, as the database counts it. */
    const empty = () => ['Objective', 'Deliverables', 'Decisions', 'Action items'].filter(f => { const v = ((rows as Row).vals as Row)[f]; return typeof v === 'string' ? !v.trim() : !(v as { rows?: string[][] } | null | undefined)?.rows?.some(x => x.some(c => c.trim())) })
    acts.finishMktMinutes.mockImplementation((...a: unknown[]) => line(`finish ${a[1]}`, async () => ((rows as Row).status === 'draft' && empty().length ? { ok: false, reason: `Still to fill in: ${empty()}.`, bad: true } : fin(...a))))
    acts.signMktMinutes.mockImplementation((...a: unknown[]) => line(`sign ${a[1]}`, () => sig(...a)))
    const rpc = db.rpc.getMockImplementation() as (...a: unknown[]) => Promise<unknown>
    db.rpc.mockImplementation(async (fn: string, ...a: unknown[]) => {
      if (fn === 'mkt_minutes_whole' && readFails > 0) { readFails--; log.push('    read failed'); return { data: null, error: { message: 'Failed to fetch' } } }
      if (fn === 'mkt_minutes_whole') log.push('    read rev ' + (rows as Row).rev)
      return rpc(fn, ...a)
    })
    let { unmount } = draw()
    let away: MinDoc | null = null
    let mine: string[] = []
    let hers: string[] = []
    let [cleared, held] = [0, 0]
    let t = 0
    const vals = () => (rows as Row).vals as Record<string, unknown>
    /** Everybody who signed, in order: nobody is ever taken off it again. */
    let signed: string[] = []
    const names = () => { const x = signedOf((rows as Row).signed); return [x.by, ...x.also].filter(Boolean).map(y => (y as { name: string }).name) }
    const check = (what: string) => {
      const now_ = names()
      if (signed.length && ((rows as Row).status !== 'completed' || signed.some((x, i) => now_[i] !== x))) throw new Error(`seed ${seed}: ${what}: a signature was undone (${signed} -> ${now_})\n${log.join('\n')}`)
      if ((rows as Row).status === 'completed' && empty().length) throw new Error(`seed ${seed}: ${what}: finished, and ${empty()} is empty\n${log.join('\n')}`)
      // Its box says it at once, and only of finished ones.
      const box = screen.queryByRole('textbox', { name: 'Objective' }) as HTMLInputElement | null
      const says = !!box && !!within(section('Objective')).queryByText('Has to be filled in')
      if (says && (box?.value.trim() || (rows as Row).status !== 'completed')) throw new Error(`seed ${seed}: ${what}: it says so of "${box?.value}" (${(rows as Row).status})\n${log.join('\n')}`)
      if (says) held++
      signed = now_
    }
    for (let i = 0; i < 44; i++) {
      const op = r()
      if (op < 0.34 && !away) {
        const f = pick(['Objective', 'Budget', 'Decision 1', 'Topic 1'])
        const el = screen.queryByRole('textbox', { name: f }) as HTMLInputElement | null
        if (!el) {
          const [s_, b] = [r(), screen.queryAllByRole('button', { name: 'Sign' })[0] as HTMLButtonElement | undefined]
          if (s_ < 0.4 && b && !b.disabled) { log.push('mei sign'); await press(b) } else if (s_ < 0.75) { await more('Edit'); log.push('mei edit') } else log.push('(read)')
        } else if (r() < 0.12) {
          // All of it taken out: what stood there may go, or stay — done, it stays.
          const had = el.value
          mine = mine.filter(w => !had.includes(w))
          hers = hers.filter(w => !had.includes(w))
          cleared++
          el.focus()
          type(el, '')
          log.push(`mei ${f} cleared`)
        } else {
          const w = `m${++t}m`
          mine.push(w)
          el.focus()
          type(el, r() < 0.5 ? `${el.value} ${w}` : `${w} ${el.value}`)
          log.push(`mei ${f} ${w}`)
        }
      } else if (op < 0.54) {
        const w = `s${++t}s`
        const f = pick(['Objective', 'Budget', 'Decisions', 'Discussion'])
        const was = vals()[f] as string | { rows: string[][]; ids: string[] } | undefined
        const next = f === 'Objective' || f === 'Budget' ? (r() < 0.5 ? `${was ?? ''} ${w}` : `${w} ${was ?? ''}`)
          : (was as { rows: string[][] } | null)?.rows.length ? { rows: (was as { rows: string[][] }).rows.map((x, n_) => (n_ ? x : [`${x[0]} ${w}`, ...x.slice(1)])), ids: (was as { ids: string[] }).ids } : { rows: [f === 'Decisions' ? [w] : [w, '']], ids: [`h${t}`] }
        lay({ vals: { [f]: next } })
        hers.push(w)
        log.push(`siti ${f} ${w}${(rows as Row).status === 'draft' ? '' : ' (done)'}`)
      } else if (op < 0.62) { mode = pick(['lost', 'never'] as const); log.push(`next write ${mode}`) }
      else if (op < 0.7) { readFails = 1 + Math.floor(r() * 2); log.push(`${readFails} reads fail`) }
      else if (op < 0.73) { if ((rows as Row).status === 'draft' && !empty().length) { siti(); log.push('siti done') } }
      else if (op < 0.77 && !away) { const b = screen.queryByRole('button', { name: 'Done' }) as HTMLButtonElement | null; if (b && !b.disabled) { log.push('mei done'); await press(b) } }
      else if (op < 0.8 && !away) { const b = screen.queryAllByRole('button', { name: 'Sign' })[0] as HTMLButtonElement | undefined; if (b && !b.disabled) { log.push('mei sign'); await press(b) } }
      else if (op < 0.84) {
        if (away) { const { unmount: u } = render(drawn(r() < 0.5 ? away : minutesFromDoc(rows) as MinDoc, ALL, r() < 0.5)); unmount = u; away = null; log.push('back') }
        else { away = minutesFromDoc(rows) as MinDoc; unmount(); log.push('left') }
      } else if (op < 0.88 && !away) { fireEvent.blur(document.activeElement ?? document.body); log.push('blur') }
      const ms = pick([0, 50, 400, 900, 900, 3000, 16000])
      await pass(ms)
      log.push(`  +${ms} rev ${(rows as Row).rev} ${(rows as Row).status} ${signed}`)
      check(log.at(-2) ?? '')
    }
    // The line is well again.
    mode = 'ok'
    readFails = 0
    if (away) { const { unmount: u } = render(drawn(minutesFromDoc(rows) as MinDoc, ALL)); unmount = u }
    await pass(60_000)
    check('end')
    const all = JSON.stringify(vals())
    const lostMine = mine.filter(w => !all.includes(w))
    const lostHers = hers.filter(w => !all.includes(w))
    const twice = [...mine, ...hers].filter(w => all.split(w).length > 2)
    if (lostMine.length || lostHers.length || twice.length) throw new Error(`seed ${seed}: lost mine ${lostMine} hers ${lostHers} twice ${twice}\n${log.join('\n')}\n${all}`)
    // What stands on the screen is what is kept.
    const shows = screen.queryByRole('textbox', { name: 'Objective' }) as HTMLInputElement | null
    const text = shows ? shows.value : within(section('Objective')).queryByText(/./, { selector: 'p' })?.textContent ?? section('Objective').textContent ?? ''
    const flat = (x: string) => x.replace(/^Objective/, '').replace(/\s+/g, ' ').trim()
    if (shows && !shows.value.trim() && signed.length) expect(within(section('Objective')).getByText('Has to be filled in')).toBeTruthy()
    else if (flat(text) !== flat(String(vals().Objective ?? ''))) throw new Error(`seed ${seed}: the screen says ${text}, kept is ${vals().Objective}\n${log.join('\n')}`)
    if (signed.length) expect(signs().filter(x => /\d/.test(x ?? '')).length).toBe(signed.length)
    const n_ = (re: RegExp) => log.filter(x => re.test(x)).length
    console.log(`STAT ${seed} signed ${signed.join('+') || '-'} | mei typed ${mine.length} siti ${hers.length} after done ${n_(/^siti .*\(done\)/)} | edit ${n_(/^mei edit/)} done ${n_(/^mei done/)} sign ${n_(/^mei sign/)} | behind ${n_(/"behind":true/)} lost ${n_(/answer lost|never came/)} reads failed ${n_(/read failed/)} | cleared ${cleared} held ${held}`)
  }, 60_000)
})
```
