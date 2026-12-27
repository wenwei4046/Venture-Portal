'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { addMktSold, cutMktSold, readMktBills, restoreMktSold, saveMktSold, sellMktAgain, submitMktBills, takeBackMktBills, tieMktTask, type BillAnswer } from '@/lib/marketing/bill-actions'
import {
  againAs, againFrom, cancelOn, cancelSays, clashes, cutFrom, lineFrom, monthNear, patched, priceAt, rm, sending, takenBack, type Book, type BookCell, type BookGood, type BookLine,
  type LinePatch, type OnMonth,
} from '@/lib/marketing/bill-book'
import type { TieTask } from '@/lib/marketing/bill-ties'

// Billing's book as this window has it, on Billing's page and on Builder › Product's, whose Sold is the same lines: what the database last answered, and over it what was done here and is not answered yet —
// one after another, in the order it was done, so that a bill is submitted at the price typed a moment before. Words and a price
// are kept a moment after the typing stops, a pick at once, on the count the line had as that began. Somebody else was faster: theirs
// is drawn, and what was changed here is sent again on top of it — unless both changed the same thing: then theirs stands, that
// is said, and Undo puts this one's there.
// Nobody answered. A line's change, and a product put on the bill, are the same however often they are asked: they stay — each line of them says
// that it is not saved —, and are asked again until somebody does. Submitted, taken back, taken off is drawn only where it is so: the book is read,
// until it can be, and says what became of it — that it was not done only a moment later: the server may be at it still. Whatever was done after
// that was never sent: it goes off the page, and that is said — what was typed stays. The page left meanwhile: it stands there when it is opened next.

const WAIT = 700
/** So long until what nobody answered is asked again. */
const AGAIN = 5000
/** So long until the book is read once more, where it says that something was not done. */
const LATE = 2500
const TRIES = 3
const UNSAVED = 'It could not be saved'
const UNHEARD = 'No answer came back'

type Answered = Extract<BillAnswer, { ok: true }>
/** What became of it. */
type How = Pick<Answered, 'bills' | 'was' | 'did' | 'back'>
const DONE: How = { bills: [], was: null, did: null, back: [] }

interface Op {
  key: number
  ready: boolean
  /** The line it is about; a submission is about several. */
  on?: string
  /** The page with it done. */
  see: (lines: BookLine[], book: Book) => BookLine[]
  /** null: nobody answered. `none`: there is nothing left to do. */
  send: (book: Book) => Promise<BillAnswer | 'none' | null>
  /** A line's change; while it is typed, what is typed next goes into it. `was`: the line as that began. */
  typed?: { id: string; patch: LinePatch; quiet: boolean; tries: number; was: BookLine | null }
  /** Its line cut: the count it was sent on. */
  cuts?: { rev: number }
  /** A product put on the bill: `on` is its line. */
  adds?: true
  /** Said where it was not done. */
  not: string
  /** What the book says became of it; null: it was not done. */
  seen?: (book: Book) => How | null
  then?: (how: How) => void
  /** Finance billed meanwhile, and nobody was told: the same, knowing it. */
  knowing?: (book: Book) => void
  /** Nobody answered this one: the book is read for it, in its place. */
  of?: Op
}
interface State {
  book: Book
  ops: readonly Op[]
  /** Nobody answered the last that was asked: what is typed, or was put on, is not kept. */
  lost: boolean
}

/** What nobody had answered as the page was left: it stands on it again, and is asked again, when it is opened next. */
let left: readonly Op[] = []
/** The number of the last thing done, on whichever page. */
let count = 0
/** The newest this window knows: the router shows a page opened again within five minutes as it was read then. */
let newest: Book | null = null
const known = (read: Book) => (newest && newest.read > read.read ? newest : read)
/** What the answer says of the lines it touched, in the book. */
function take(book: Book, r: Answered): Book {
  const got = new Map(r.lines.map(l => [l.id, l]))
  const kept = book.lines.filter(l => !r.gone.includes(l.id)).map(l => got.get(l.id) ?? l)
  return { ...book, read: Math.max(book.read, r.read), lines: [...kept, ...r.lines.filter(l => !book.lines.some(x => x.id === l.id))] }
}
/** What this window did to a line since something of it began to be typed is nobody else's change. */
function mine(op: Op, rest: readonly Op[], book: Book) {
  const rev = op.typed?.was?.rev ?? op.cuts?.rev
  if (rev === undefined) return
  for (const { typed: y } of rest) if (y?.was && y.id === op.on) y.was = { ...(op.see([y.was], book)[0] ?? y.was), rev: y.was.rev === rev ? rev + 1 : y.was.rev }
}
const swap = (lines: BookLine[], id: string, change: (l: BookLine) => BookLine | null) => lines.flatMap(l => { const next = l.id === id ? change(l) : l; return next ? [next] : [] })
const lineIn = (book: Book, id: string) => book.lines.find(l => l.id === id)
const billAt = (book: Book, id: string, month: string) => lineIn(book, id)?.months.find(c => c.month === month)?.bill?.id
const readBook = async () => { const r = await readMktBills().catch(() => null); return r?.ok ? r.book : null }

export interface BillBook {
  book: Book
  /** The lines as they stand on the page. */
  lines: BookLine[]
  /** Something is not kept yet. */
  waits: boolean
  /** The lines something of which is not, and nobody answers. */
  unsaved: ReadonlySet<string>
  /** `typed`: words, or a price: kept once the typing stops. */
  change: (id: string, patch: LinePatch, typed?: boolean) => void
  /** What was typed is kept now. */
  settle: () => void
  add: (good: BookGood, co: string, month: string) => string
  /** The same product on the same company's bill once more, whole, as it was sold (`againFrom`). */
  resell: (line: BookLine, good: BookGood, month: string) => void
  /** That month is its last. */
  stop: (line: BookLine, last: string) => void
  /** It goes, from that month on — or from the one after what Finance has of it —, what was submitted of those months taken back with it (`cancelOn`).
   * `word`: what is said of one of which nothing is left. */
  cut: (line: BookLine, month: string, word?: string) => void
  /** `says`: those of them this press submitted, in words. `known`: Finance's own invoices that whoever pressed was told of. */
  submit: (list: readonly OnMonth[], month: string, says: (made: readonly OnMonth[]) => string, known: readonly string[]) => void
  back: (line: BookLine, month: string) => void
  /** A task that exists is for this line from now on — for that one, or none, before it —, or for none. */
  tie: (line: BookLine, task: TieTask, on: boolean) => void
  /** Read again; null: it could not be. */
  reread: () => Promise<Book | null>
}

/** `named`: how a line is called in what is said. `show`: leads to a line, the one billed now in the place of one that was sold again. */
export function useBook(sent: Book, say: (text: string, undo?: () => void, word?: string) => void, named: (l: BookLine, book: Book) => string = l => l.name, show?: (l: BookLine) => void): BillBook {
  const [state, setState] = useState<State>(() => ({ book: known(sent), ops: left, lost: left.length > 0 }))
  const live = useRef(state)
  const calls = useRef({ named, show })
  calls.current = { named, show }
  const called = useCallback((l: BookLine) => calls.current.named(l, live.current.book), [])
  const set = useCallback((next: State) => {
    if (!newest || next.book.read >= newest.read) newest = next.book
    live.current = next
    setState(next)
  }, [])
  const timer = useRef(0)
  const again = useRef(0)
  const going = useRef(false)
  const here = useRef(true)

  // The page drawn again: what it brought, unless this window knows better.
  useEffect(() => {
    if (sent.read > live.current.book.read) set({ ...live.current, book: sent })
  }, [sent, set])

  const run = useRef<() => Promise<void>>(async () => undefined)
  /** Nobody answered this one: it stays, to be asked again in a while. What was done after it was never sent. */
  const unheard = (op: Op) => {
    const behind = live.current.ops.filter(o => o.key !== op.key)
    const off = behind.filter(o => !o.typed)
    const told = live.current.lost
    // Whether it was done nobody knows: until somebody does, the page stands as the book has it.
    const still: Op = op.of ? { ...op, see: lines => lines } : op
    set({ ...live.current, ops: [still, ...behind.filter(o => o.typed && !off.some(x => x.adds && x.on === o.on))], lost: true })
    const says = op.of ? UNHEARD : UNSAVED
    if (off.length) say(`${says}: ${[...new Set(off.map(o => o.not))].join(', ')}.`)
    // Once — and once more where the page was left: its lines are out of sight then.
    else if (!told || !here.current) say(`${says}. Please try again.`)
    if (here.current) again.current = window.setTimeout(() => void run.current(), AGAIN)
    else left = live.current.ops.filter(o => o.typed || o.adds)
  }

  run.current = async () => {
    if (going.current) return
    going.current = true
    window.clearTimeout(again.current)
    try {
      for (let op = live.current.ops[0]; op?.ready; op = live.current.ops[0]) {
        const { key, on, of, typed: t, adds } = op
        const rest = () => live.current.ops.filter(o => o.key !== key)
        if (of) {
          const look = async () => { const now = (await readBook()) ?? (await readBook()); return now && { now, how: of.seen?.(now) ?? null } }
          let r = await look()
          if (r && !r.how) {
            await new Promise<void>(next => { window.setTimeout(next, LATE) })
            r = await look()
          }
          if (!r) { unheard(op); break }
          if (r.how) mine(of, rest(), live.current.book)
          set({ book: r.now.read > live.current.book.read ? r.now : live.current.book, ops: rest(), lost: false })
          if (r.how) of.then?.(r.how)
          else say(`${UNHEARD}: ${of.not}.`)
          continue
        }
        const go = () => op.send(live.current.book).catch(() => null)
        const r = (await go()) ?? (t || adds ? await go() : null)
        if (!r) {
          if (t || adds) { unheard(op); break }
          set({ ...live.current, ops: [{ key, ready: true, see: op.see, send: async () => null, not: op.not, of: op }, ...rest()] })
          continue
        }
        if (live.current.lost) set({ ...live.current, lost: false })
        if (r === 'none') set({ ...live.current, ops: rest() })
        else if (r.ok) {
          mine(op, rest(), live.current.book)
          set({ ...live.current, book: take(live.current.book, r), ops: rest() })
          op.then?.(r)
        } else {
          const book = r.book && r.book.read > live.current.book.read ? r.book : live.current.book
          const now = t && lineIn(book, t.id)
          const moved = !!t?.was && !!now && now.rev !== t.was.rev
          if (t?.was && now && moved && t.tries < TRIES && !clashes(t.was, now, t.patch)) {
            // Somebody changed something else of it: this goes on top.
            t.tries += 1
            t.was = now
            set({ ...live.current, book })
            continue
          }
          // One that was not put on the bill takes what was typed on it with it.
          set({ ...live.current, book, ops: adds ? rest().filter(o => o.on !== on) : rest() })
          const newer = r.newer ? lineIn(book, r.newer) : undefined
          const { show: lead } = calls.current
          const { knowing } = op
          if (r.asks && knowing) say(r.reason, () => knowing(book), 'Submit anyway')
          else if (newer && lead) say(r.reason, () => lead(newer), 'Show it')
          else say(r.reason, t && moved ? () => push(changeOp(t.id, t.patch, false, true)) : undefined)
        }
      }
    } finally {
      going.current = false
    }
  }

  const push = useCallback((op: Omit<Op, 'key'>) => {
    window.clearTimeout(timer.current)
    count += 1
    // What waited for the typing to stop goes before what is done after it.
    set({ ...live.current, ops: [...live.current.ops.map(o => ({ ...o, ready: true })), { ...op, key: count }] })
    if (op.ready) void run.current()
  }, [set])
  const changeOp = useCallback((id: string, patch: LinePatch, quiet: boolean, ready: boolean, was = lineIn(live.current.book, id) ?? null): Omit<Op, 'key'> => {
    const typed = { id, patch, quiet, tries: 0, was }
    return {
      typed, ready, on: id, not: '', see: (lines, book) => swap(lines, id, l => patched(l, typed.patch, book)),
      send: async book => {
        const now = lineIn(book, id)
        if (!now) return { ok: false, reason: `${typed.was?.name ?? 'That line'} is not on the bill any more.` }
        // One just added has no count until it is answered.
        typed.was ??= now
        return saveMktSold(id, typed.was.rev, typed.patch, typed.quiet)
      },
    }
  }, [])

  const settle = useCallback(() => {
    window.clearTimeout(timer.current)
    if (!live.current.ops.length) return
    if (live.current.ops.some(o => !o.ready)) set({ ...live.current, ops: live.current.ops.map(o => (o.ready ? o : { ...o, ready: true })) })
    void run.current()
  }, [set])
  const change = useCallback((id: string, patch: LinePatch, typed = false) => {
    window.clearTimeout(timer.current)
    const last = live.current.ops.at(-1)
    const into = last && !last.ready && last.typed?.id === id && (!patch.price || !last.typed.patch.price || last.typed.patch.price.month === patch.price.month) ? last : null
    if (into?.typed) {
      const op: Op = { ...changeOp(id, { ...into.typed.patch, ...patch }, into.typed.quiet && typed, !typed, into.typed.was), key: into.key }
      set({ ...live.current, ops: [...live.current.ops.slice(0, -1), op] })
      if (!typed) return void run.current()
    } else push(changeOp(id, patch, typed, !typed))
    if (typed) timer.current = window.setTimeout(settle, WAIT)
  }, [changeOp, push, set, settle])

  const add = useCallback((good: BookGood, co: string, month: string) => {
    // Its id is this page's: asked twice, it is there once.
    const id = crypto.randomUUID()
    push({
      ready: true, adds: true, on: id, not: `${good.name} was not added`,
      see: (lines, book) => (lines.some(l => l.id === id) ? lines : [...lines, lineFrom(good, co, month, id, book)]), send: () => addMktSold(id, co, good.id, month),
    })
    return id
  }, [push])

  const stop = useCallback((line: BookLine, last: string) => push({
    ...changeOp(line.id, { last }, false, true),
    then: () => say(`${called(line)} stopped after ${monthNear(last, live.current.book.now)}`, () => change(line.id, { last: line.last })),
  }), [called, change, changeOp, push, say])

  const submit = useCallback(function submit(list: readonly OnMonth[], month: string, says: (made: readonly OnMonth[]) => string, known: readonly string[]) {
    // Each bill has its id from here: where the answer is lost, the page knows its own from somebody else's.
    const asked = list.map(x => ({ id: x.line.id, amount: x.cell.amount ?? 0, bill: crypto.randomUUID() }))
    const all = (book: Book) => asked.every(x => billAt(book, x.id, month))
    push({
      ready: true, not: 'nothing was submitted',
      see: (lines, book) => lines.map(l => (asked.some(x => x.id === l.id) ? sending(l, month, book.today) : l)),
      // Pressed again before the first was answered: it is done already.
      send: async book => (all(book) ? 'none' : submitMktBills(month, asked, known)),
      knowing: book => submit(list, month, says, book.own.map(o => o.id)),
      seen: book => {
        const bills = asked.flatMap(x => (billAt(book, x.id, month) === x.bill ? [{ id: x.bill, line: x.id }] : []))
        return bills.length || all(book) ? { ...DONE, bills } : null
      },
      then: how => {
        const made = list.filter(x => how.bills.some(b => b.line === x.line.id))
        // Every one of them somebody else's: there is nothing here to take back.
        if (!made.length) return say('Submitted already')
        say(says(made), () => push({
          ready: true, not: 'nothing was taken back', see: (lines, book) => lines.map(l => (how.bills.some(b => b.line === l.id) ? takenBack(l, month, book) : l)),
          // One of them went back with its line meanwhile, cancelled: the others.
          send: async book => { const out = how.bills.filter(b => billAt(book, b.line, month) === b.id); return out.length ? takeBackMktBills(out.map(b => b.id), out.map(b => b.line)) : 'none' },
          seen: book => (how.bills.some(b => billAt(book, b.line, month) === b.id) ? null : DONE),
        }))
      },
    })
  }, [push, say])

  const back = useCallback((line: BookLine, month: string) => {
    const amount = line.months.find(c => c.month === month)?.amount ?? null
    push({
      ready: true, on: line.id, not: `${called(line)} was not taken back`,
      see: (lines, book) => swap(lines, line.id, l => takenBack(l, month, book)),
      send: async book => { const id = billAt(book, line.id, month); return id ? takeBackMktBills([id], [line.id]) : 'none' },
      seen: book => (billAt(book, line.id, month) ? null : DONE),
      then: () => say(`${called(line)} taken back`, amount === null ? undefined : () => submit([{ line, cell: { month, part: null, amount, is: 'open', bill: null } }], month, () => `${called(line)} submitted`, live.current.book.own.map(o => o.id))),
    })
  }, [called, push, say, submit])

  const cut = useCallback((line: BookLine, month: string, word = 'removed') => {
    const plan = cancelOn(line, month, live.current.book)
    if (!plan) return
    const { from, gone, back: bills } = plan
    const opened = (l: BookLine, book: Book) => bills.reduce((x, c) => takenBack(x, c.month, book), l)
    const cuts = { rev: line.rev }
    /** The bills that stood on it as it was pressed: one submitted since is not taken back unseen — the database says so. */
    let named: { id: string; cell: BookCell }[] = []
    push({
      ready: true, on: line.id, cuts, not: `${called(line)} was not ${gone ? word : 'cancelled'}`,
      see: (lines, book) => swap(lines, line.id, l => cutFrom(opened(l, book), from, book)),
      send: async book => {
        const l = lineIn(book, line.id)
        if (!l) return 'none'
        cuts.rev = l.rev
        named = bills.flatMap(cell => { const id = cell.bill?.id || billAt(book, line.id, cell.month); return id ? [{ id, cell }] : [] })
        return cutMktSold(line.id, l.rev, from, named.map(x => x.id))
      },
      seen: book => {
        const l = lineIn(book, line.id)
        return !l ? { ...DONE, did: 'removed' } : l.last && l.last < from ? { ...DONE, did: 'stopped', was: line.last } : null
      },
      // Whether something of it is left, and which bills went back with it, the database says: the page may not know what somebody did before. Where the
      // answer was lost nobody can say whose they were: they are not submitted again.
      then: how => {
        const went = named.filter(x => how.back.includes(x.id)).map(x => x.cell)
        say(`${called(line)} ${cancelSays({ ...plan, back: went, gone: how.did === 'removed' }, live.current.book.now, word)}`, () => {
          if (how.did === 'removed') push({
            ready: true, on: line.id, not: `${called(line)} was not put back`, see: (lines, book) => (lines.some(l => l.id === line.id) ? lines : [...lines, opened(line, book)]),
            send: () => restoreMktSold(line.id), seen: book => (lineIn(book, line.id) ? DONE : null),
          })
          else change(line.id, { last: how.was })
          // …and what went back is submitted again, at the amount it had.
          for (const c of went) submit([{ line, cell: { ...c, is: 'open', bill: null } }], c.month, () => `${called(line)} submitted`, live.current.book.own.map(o => o.id))
        })
      },
    })
  }, [called, change, push, say, submit])

  const resell = useCallback((line: BookLine, good: BookGood, month: string) => {
    // Its id is this page's: asked twice, it is there once.
    const id = crypto.randomUUID()
    push({
      ready: true, adds: true, on: id, not: `${good.name} was not sold again`,
      see: (lines, book) => (lines.some(l => l.id === id) ? lines : [...lines, againFrom(line, good, month, id, book)]),
      // On the count it has by now, where it is still what was pressed; else on the one it had: somebody changed it, and the database says who.
      send: async book => { const now = lineIn(book, line.id); return sellMktAgain(id, line.id, now && againAs(now) === againAs(line) ? now.rev : line.rev, month) },
      then: () => {
        const now = lineIn(live.current.book, id)
        if (!now) return
        const [every, much] = [now.kind === 'recurring', priceAt(now, month)]
        say(`${called(now)} sold again ${every ? 'from' : 'in'} ${monthNear(month, live.current.book.now)}${much === null ? '' : `, ${rm(much)}${every ? ' a month' : ''}`}`, () => cut(now, month, 'cancelled'))
      },
    })
  }, [called, cut, push, say])

  const tie = useCallback((line: BookLine, task: TieTask, on: boolean) => {
    /** The line it is for until then, as the page has it. */
    const from = live.current.ops.reduce((l, op) => op.see(l, live.current.book), live.current.book.lines).find(l => l.tasks.some(x => x.id === task.id))?.id ?? null
    const to = on ? line.id : null
    if (from === to) return
    const go = (now: string | null, was: string | null, says: () => void) => push({
      ready: true, not: `${task.name} was not linked`, on: line.id,
      see: lines => lines.map(l => {
        const rest = l.tasks.filter(x => x.id !== task.id)
        // Of a recurring line, one that is done covers nothing of the months to come.
        return l.id === now ? { ...l, tasks: [...rest, { id: task.id, code: task.code, name: task.name, done: task.done, flow: task.flow, covers: !(task.done && l.kind === 'recurring') }] }
          : rest.length < l.tasks.length ? { ...l, tasks: rest } : l
      }),
      send: () => tieMktTask(now, task.id, [now, was].filter((x): x is string => !!x)),
      seen: book => ((book.lines.find(l => l.tasks.some(x => x.id === task.id))?.id ?? null) === now ? DONE : null),
      then: says,
    })
    go(to, from, () => say(on ? `${task.name} linked to ${called(line)}` : `${task.name} taken off ${called(line)}`, () => go(from, to, () => undefined)))
  }, [called, push, say])

  const reread = useCallback(async () => {
    const now = await readBook()
    if (!now) say('It could not be read. Please try again.')
    else if (now.read > live.current.book.read) set({ ...live.current, book: now })
    return now
  }, [say, set])

  // Leaving the portal with something not kept yet is asked about; within the view it goes on its way, and waits here where nobody answers.
  useEffect(() => {
    here.current = true
    left = []
    if (live.current.ops.length) void run.current()
    const ask = (e: BeforeUnloadEvent) => { if (live.current.ops.length) e.preventDefault() }
    window.addEventListener('beforeunload', ask)
    return () => {
      here.current = false
      window.clearTimeout(again.current)
      window.removeEventListener('beforeunload', ask)
      settle()
    }
  }, [settle])

  const lines = useMemo(() => state.ops.reduce((l, op) => op.see(l, state.book), state.book.lines), [state])
  const unsaved = useMemo(() => new Set(state.lost ? state.ops.flatMap(o => ((o.typed || o.adds) && o.on) || []) : []), [state])
  return useMemo(() => ({ book: state.book, lines, waits: state.ops.length > 0, unsaved, change, settle, add, resell, stop, cut, submit, back, tie, reread }),
    [state, lines, unsaved, change, settle, add, resell, stop, cut, submit, back, tie, reread])
}
