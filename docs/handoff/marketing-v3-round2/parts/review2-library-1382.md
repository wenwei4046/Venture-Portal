# Second look at PR #1382

I ran the current tests against the code as first reviewed (`d60cf07c6`). 11 fail there, covering all six findings, 10 of them on the reviewed fault itself; "not made: what waited…" fails only on the file's name (`Lobby.png`). On the branch, 81 of 81 pass. "Probe" means I made it happen in a throwaway test, now deleted (its text is at the end). I used no real browser.

## The three serious ones

**Finding 1 (Usual folders): does not hold in one narrow case.**
- `useLibrary.ts:454`: `shown(t => more.some(…))` accepts a tree that shows any one of the folders.
- How to make it fail (probe P1):
  1. Press *Usual folders*, then drop a file on "Character".
  2. A colleague's own "Brand" reaches the page in a redraw before the answer comes.
  3. The answer comes, and the page's tree (Brand only) is taken as proof. Every other folder counts as "not made".
- Result: "Lobby did not arrive" is said although the folder exists. By the code, a folder pressed there never opens; its sign turns until the next redraw.
- Fix: wait for a tree that holds all of `r.ids`, and every name when `ids` is empty.
- Otherwise it holds: a redraw before the answer, a failed `readTree`, a half-typed name. The button is gone after the first press.

**Finding 2 (Rename from an open menu): holds.** The card keeps its key, and the box follows the folder's new id. See new finding 3 for a refusal.

**Finding 3 (files dropped on a folder being made): holds for folders**, apart from the finding 1 case. Leaving asks first, a refusal leaves a card, and *Send again* asks where, in Pick too. It does not hold for a company being made: new finding 1.

## New findings, most serious first

1. **`Library.tsx:209` and `:257` · a company still being made now takes drops and right clicks, but its passing id goes to the server.** Certain (probes P2, P3). `origin/main` blocked both with `isNew`.
   - Lost file: New company → Enter → drop a file on its card before the answer → *New folder* → a name. `newMktFolder('new-…')` is sent, which the server refuses with "That folder is not there any more." The file is gone, with no card. It fails even if the company was made while the list stood open.
   - Refused changes: right click → *Colour* sends `saveMktCompany('new-…')`. By the code, logo, background and brand book do the same (`keepCo` `useLibrary.ts:629`, `makeFolder` `:391`).
   - Fix: send `makeFolder`, `keepCo`, `say` and `dropCo` through `own([id], …)`. Or, smaller: refuse passing companies again in `under` and in the right-click menu, leaving the plain press.

2. **`useLibrary.ts:278-285` · Back to another page does not cancel the wait.** `setWaits(null)` runs only when the place inside the Library changes, and `hear` ignores other pages' addresses.
   - How: Calendar → Library at a company → make a folder → press it → browser Back. If the answer comes before Next has taken the Library off the screen, `go` pushes `/marketing/library?folder=…`.
   - The push is certain (probe P4). How often it happens is only likely, as the window is short.
   - Fix: clear `waits` on any `popstate`, or do nothing in that effect unless the path is `/marketing/library`. Pick has its own place and must be left out of the path check.

3. **`useLibrary.ts:411` · a new name typed on a folder that is then refused is lost.** Certain (probe P5), small.
   - How: make "Cut-outs", rename it "Clay" before the answer, answer refused. The box comes back with "Cut-outs".
   - Fix: in `again` for a new folder, use the last name drawn for it.

4. **`useLibrary.ts:484` · a link added to a folder that is then refused is lost.** Certain from the code (no probe), small. Only the folder's refusal is said; files get a card, a link gets nothing.
   - Fix: name the link in the message, or open the paste box again with it.

5. **`useAddress.test.tsx`, "follows a link back…" · it calls `rerender()` itself**, so it does not prove that Next draws the Library again after such a link. I expect it does, because the redraw being waited for brings new props. Likely, not checked. Worth one browser walk.

## The user's complaint

- A folder just made opens at once, without a reload, by the + button, inside another folder (probe P8), from *Usual folders* (except the case above) and from Pick.
- Pressed before the answer, it opens when the answer comes.

## Before it goes live

Fix new finding 1, since it loses a file and is new in this PR. Finding 1's `some` is a small change worth making with it. The rest can follow.

The worktree is as I found it; only the builder's own edit to `useLibrary.ts` was uncommitted then.

## The probes

They stood after the head of `Library.test.tsx` (its mocks, `draw`, `page`, `press`, `pick`, `type`, `beforeEach` / `afterEach`: everything above `describe('company, folder, file'`). They print what happened and assert nothing: the output seen is under each, the assertion is yours to write. Most helpers have a twin in `describe('a folder just made')`.

Helpers:

```tsx
const png = (n: string) => new File(['x'], n, { type: 'image/png' })
const slow = (fn = act_.newMktFolder) => {
  let done: { yes: (r: unknown) => void } | undefined
  fn.mockImplementationOnce(() => new Promise(yes => { done = { yes } }))
  return (r: unknown = MADE) => act(async () => done!.yes(r))
}
const dir = (name: string) => [...document.querySelectorAll<HTMLElement>('[data-dir]')].find(d => within(d).queryByText(name))!
const asks = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
const held = (files: File[] = []) => ({ types: ['Files'], items: [], files, setData: vi.fn(), effectAllowed: '' })
const drop = async (to: HTMLElement, files: File[]) => {
  const dataTransfer = held(files)
  await act(async () => { fireEvent.dragOver(to, { dataTransfer }) })
  await act(async () => { fireEvent.drop(to, { dataTransfer }) })
}
const goes = () => {
  sent.bring.mockImplementation(async (list: File[]) => list.map(f => ({ ok: true, file: { name: f.name, path: 'library/k/a.png' } })))
  act_.fileMktLib.mockImplementation(async (folder: string, list: { name: string }[]) => ({ ok: true, files: list.map(f => ({ ...pageFromRow(sampleLibList({ in: 'ids', ids: [MAKOTO] })).files[0], id: `up ${f.name}`, folder, name: f.name })) }))
}
const row = (t: LibTree, name: string) => ({ ...MADE.folder, id: `d-${name}`, sub: 'co-LUME', name, tasks: false, n: 0, last: '', faces: [] })
const withUsual = (t: LibTree): LibTree => ({ ...t, folders: [...t.folders, ...t.usual.map(u => row(t, u.name))] })
const withBrand = (t: LibTree): LibTree => ({ ...t, folders: [...t.folders, row(t, 'Brand')] })
```

P1, finding 1's narrow case:

```tsx
it('P1 somebody else made Brand meanwhile and the page has it', async () => {
  const usual = slow(act_.usualMktFolders)
  goes()
  const view = draw('?co=LUME')
  await press(button('Usual folders'))
  const other = dirs().find(d => d !== 'Brand')!
  await drop(dir(other), [png('Lobby.png')])
  await act(async () => view.rerender(page('?co=LUME', all, {}, withBrand)))
  read.readTree.mockImplementation(async () => withUsual(treeFromRow(sampleLibTree())))
  await usual({ ok: true, ids: ['d-x'] })
  await act(async () => { await new Promise(r => setTimeout(r, 30)) })
  console.log('P1', other, window.location.search, dir(other)?.dataset.dir, said(), act_.fileMktLib.mock.calls.length)
  await act(async () => view.rerender(page('?co=LUME', all, {}, withUsual)))
  console.log('P1 after redraw', dir(other)?.dataset.dir, act_.fileMktLib.mock.calls.length, window.location.search, screen.queryByRole('button', { name: /^Send Lobby again/ }) !== null)
})
// P1 | Character | ?co=LUME | new-3e8a0bf1-… | Lobby did not arrive | 0
// P1 after redraw | d-Character | 0 | ?co=LUME | true
```

For a test of the fix, let the answer carry all the real ids (`t.usual.map(u => 'd-' + u.name)`, less `d-Brand`), not the made-up `d-x` above: a fix that goes by `r.ids` would never find `d-x`.

P2 and P3, new finding 1:

```tsx
it('P2 a file dropped on a company being made', async () => {
  const firm = slow(act_.newMktCompany)
  goes()
  draw()
  await press(button('New company'))
  await type('Company name', 'Lampu Studio')
  const el = [...document.querySelectorAll<HTMLElement>('[data-co]')].find(d => d.dataset.co!.startsWith('new-'))!
  await drop(el, [png('Lobby.png')])
  console.log('P2 list', screen.queryByText('Save 1 file to') !== null)
  await firm({ ok: true, id: 'co-LAMPU', code: 'LAMPU', name: 'Lampu Studio' })
  await pick('New folder')
  // What the server says to an id that is none (isId in library-actions.ts).
  act_.newMktFolder.mockResolvedValueOnce({ ok: false, reason: 'That folder is not there any more.' })
  await type('Folder name', 'Logos')
  console.log('P2', JSON.stringify(act_.newMktFolder.mock.calls), said(), act_.fileMktLib.mock.calls.length, asks())
})
// P2 list | true
// P2 | [["new-833bf09a-…",null,"Logos"]] | That folder is not there any more. | 0 | false

it('P3 right click on a company being made', async () => {
  const firm = slow(act_.newMktCompany)
  draw()
  await press(button('New company'))
  await type('Company name', 'Lampu Studio')
  const el = [...document.querySelectorAll<HTMLElement>('[data-co]')].find(d => d.dataset.co!.startsWith('new-'))!
  await act(async () => { fireEvent.contextMenu(el.querySelector('button')!, { clientX: 5, clientY: 5 }) })
  console.log('P3 menu', screen.queryAllByRole('menuitem').map(x => x.textContent))
  await firm({ ok: true, id: 'co-LAMPU', code: 'LAMPU', name: 'Lampu Studio' })
  await pick('Colour')
  await press(screen.getAllByRole('option')[2])
  console.log('P3', JSON.stringify(act_.saveMktCompany.mock.calls))
})
// P3 menu | What AI reads,Rename,Change logo,Change background,Colour,History
// P3 | [["new-67606e69-…",{"dot":"rgb(178 142 28)"}]]
```

P4, new finding 2:

```tsx
it('P4 Back to another page while it is made', async () => {
  const made = slow()
  draw('?co=2990')
  await press(button('New folder')); await type('Folder name', 'Cut-outs')
  await press(button(/^Open Cut-outs/))
  await act(async () => { window.history.replaceState(null, '', '/marketing/calendar'); window.dispatchEvent(new PopStateEvent('popstate')) })
  await made()
  console.log('P4', window.location.pathname + window.location.search)
})
// P4 | /marketing/library?folder=d-cut      (it should stay /marketing/calendar)
```

P5, new finding 3:

```tsx
it('P5 renamed before it is refused', async () => {
  const made = slow()
  draw('?co=2990')
  await press(button('New folder')); await type('Folder name', 'Cut-outs')
  await press(button('More for Cut-outs')); await pick('Rename'); await type('Folder name', 'Clay')
  await made({ ok: false, reason: 'no' })
  console.log('P5 kept rename', written('Folder name'), said())
})
// P5 kept rename | Cut-outs | no      (it should be Clay)
```

P8, inside another folder (it works):

```tsx
it('P8 inside another folder', async () => {
  const made = slow()
  draw(`?folder=${PHOTOS}`)
  await press(button('New')); await pick('New folder'); await type('Folder name', 'Sub')
  await press(button(/^Open Sub/))
  await made({ ok: true, folder: { ...MADE.folder, id: 'd-sub', name: 'Sub', parent: PHOTOS } })
  console.log('P8', window.location.search, screen.getByRole('heading', { level: 1 }).textContent)
})
// P8 | ?folder=d-sub | Sub
```
