'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { addMktSold, cutMktSold, readMktBills, restoreMktSold, saveMktSold, submitMktBills, takeBackMktBills, type BillAnswer } from '@/lib/marketing/bill-actions'
import {
  clashes, cutFrom, lineFrom, patched, submittedOn, takenBack, type Book, type BookGood, type BookLine, type LinePatch, type OnMonth,
} from '@/lib/marketing/bill-book'

// Billing's book as this window has it: what the database last answered, and over it what was done here and is not answered yet —
// one after another, in the order it was done, so that a bill is submitted at the price typed a moment before. Words and a price
// are kept a moment after the typing stops, a pick at once. Somebody else was faster: theirs is drawn, and what was changed
// here is sent again on top of it — unless both changed the same thing: then theirs stands, that is said, and Undo puts this one's there.

const WAIT = 700
const TRIES = 3
const UNSAVED = 'It could not be saved. Please try again.'

interface Op {
  key: number
  /** The page with it done. */
  see: (lines: BookLine[], book: Book) => BookLine[]
  send: (book: Book) => Promise<BillAnswer | null>
  /** A line's change, still being typed: the next one goes into it. */
  typed?: { id: string; patch: LinePatch; quiet: boolean; tries: number }
  ready: boolean
  then?: (r: Extract<BillAnswer, { ok: true }>) => void
}
interface State { book: Book; ops: readonly Op[] }

/** The newest this window knows: the router shows a page opened again within five minutes as it was read then. */
let newest: Book | null = null
const known = (read: Book) => (newest && newest.read > read.read ? newest : read)
/** What the answer says of the lines it touched, in the book. */
function take(book: Book, r: Extract<BillAnswer, { ok: true }>): Book {
  const got = new Map(r.lines.map(l => [l.id, l]))
  const kept = book.lines.filter(l => !r.gone.includes(l.id)).map(l => got.get(l.id) ?? l)
  return { ...book, read: Math.max(book.read, r.read), lines: [...kept, ...r.lines.filter(l => !book.lines.some(x => x.id === l.id))] }
}
const swap = (lines: BookLine[], id: string, change: (l: BookLine) => BookLine | null) => lines.flatMap(l => { const next = l.id === id ? change(l) : l; return next ? [next] : [] })

export interface BillBook {
  book: Book
  /** The lines as they stand on the page. */
  lines: BookLine[]
  /** Something is not kept yet. */
  waits: boolean
  /** `typed`: words, or a price: kept once the typing stops. */
  change: (id: string, patch: LinePatch, typed?: boolean) => void
  /** What was typed is kept now. */
  settle: () => void
  add: (good: BookGood, co: string, month: string) => string
  cut: (line: BookLine, month: string) => void
  submit: (list: readonly OnMonth[], month: string, says: string) => void
  back: (line: BookLine, month: string) => void
  /** Read again; null: it could not be. */
  reread: () => Promise<Book | null>
}

export function useBook(sent: Book, say: (text: string, undo?: () => void) => void): BillBook {
  const [state, setState] = useState<State>(() => ({ book: known(sent), ops: [] }))
  const live = useRef(state)
  const set = useCallback((next: State) => {
    if (!newest || next.book.read >= newest.read) newest = next.book
    live.current = next
    setState(next)
  }, [])
  const timer = useRef(0)
  const going = useRef(false)
  const count = useRef(0)

  // The page drawn again: what it brought, unless this window knows better.
  useEffect(() => {
    if (sent.read > live.current.book.read) set({ ...live.current, book: sent })
  }, [sent, set])

  const run = useRef<() => Promise<void>>(async () => undefined)
  run.current = async () => {
    if (going.current) return
    going.current = true
    try {
      for (let op = live.current.ops[0]; op?.ready; op = live.current.ops[0]) {
        const was = live.current.book
        const r = await op.send(was).catch((): BillAnswer => ({ ok: false, reason: UNSAVED }))
        const rest = live.current.ops.filter(o => o.key !== op.key)
        if (!r) set({ ...live.current, ops: rest })
        else if (r.ok) {
          set({ book: take(live.current.book, r), ops: rest })
          op.then?.(r)
        } else {
          const t = op.typed
          const book = r.book && r.book.read > live.current.book.read ? r.book : live.current.book
          const before = t && was.lines.find(l => l.id === t.id)
          const after = t && book.lines.find(l => l.id === t.id)
          if (t && before && after && after.rev !== before.rev && t.tries < TRIES && !clashes(before, after, t.patch)) {
            // Somebody changed something else of it: this goes on top.
            t.tries += 1
            set({ ...live.current, book })
            continue
          }
          if (t && !r.book) {
            // It never got there: it stays on the page, and goes with the next thing done.
            set({ ...live.current, ops: live.current.ops.map(o => (o.key === op.key ? { ...o, ready: false } : o)) })
            say(r.reason)
            break
          }
          set({ book, ops: rest })
          const mine = t && before && after && after.rev !== before.rev ? t : null
          say(r.reason, mine ? () => push(changeOp(mine.id, mine.patch, false, true)) : undefined)
        }
      }
    } finally {
      going.current = false
    }
  }

  const push = useCallback((op: Omit<Op, 'key'>) => {
    window.clearTimeout(timer.current)
    count.current += 1
    // What waited for the typing to stop goes before what is done after it.
    set({ ...live.current, ops: [...live.current.ops.map(o => ({ ...o, ready: true })), { ...op, key: count.current }] })
    if (op.ready) void run.current()
  }, [set])
  const changeOp = useCallback((id: string, patch: LinePatch, quiet: boolean, ready: boolean): Omit<Op, 'key'> => {
    const typed = { id, patch, quiet, tries: 0 }
    return {
      typed, ready, see: (lines, book) => swap(lines, id, l => patched(l, typed.patch, book)),
      send: async book => { const l = book.lines.find(x => x.id === id); return l ? saveMktSold(id, l.rev, typed.patch, typed.quiet) : null },
    }
  }, [])

  const settle = useCallback(() => {
    window.clearTimeout(timer.current)
    if (!live.current.ops.some(o => !o.ready)) return
    set({ ...live.current, ops: live.current.ops.map(o => (o.ready ? o : { ...o, ready: true })) })
    void run.current()
  }, [set])
  const change = useCallback((id: string, patch: LinePatch, typed = false) => {
    window.clearTimeout(timer.current)
    const last = live.current.ops.at(-1)
    const into = last && !last.ready && last.typed?.id === id && (!patch.price || !last.typed.patch.price || last.typed.patch.price.month === patch.price.month) ? last : null
    if (into?.typed) {
      const op: Op = { ...into, ...changeOp(id, { ...into.typed.patch, ...patch }, into.typed.quiet && typed, !typed), key: into.key }
      set({ ...live.current, ops: [...live.current.ops.slice(0, -1), op] })
      if (!typed) return void run.current()
    } else push(changeOp(id, patch, typed, !typed))
    if (typed) timer.current = window.setTimeout(settle, WAIT)
  }, [changeOp, push, set, settle])

  const add = useCallback((good: BookGood, co: string, month: string) => {
    const id = crypto.randomUUID()
    push({ ready: true, see: (lines, book) => (lines.some(l => l.id === id) ? lines : [...lines, lineFrom(good, co, month, id, book)]), send: () => addMktSold(id, co, good.id, month) })
    return id
  }, [push])

  const cut = useCallback((line: BookLine, month: string) => {
    const removed = !cutFrom(line, month, live.current.book)
    push({
      ready: true,
      see: (lines, book) => swap(lines, line.id, l => cutFrom(l, month, book)),
      send: async book => { const l = book.lines.find(x => x.id === line.id); return l ? cutMktSold(line.id, l.rev, month) : null },
      then: r => say(`${line.name} ${removed ? 'removed' : 'stopped'}`, () => {
        if (removed) push({ ready: true, see: lines => (lines.some(l => l.id === line.id) ? lines : [...lines, line]), send: () => restoreMktSold(line.id) })
        else change(line.id, { last: r.was })
      }),
    })
  }, [change, push, say])

  const submit = useCallback((list: readonly OnMonth[], month: string, says: string) => {
    const ids = list.map(x => x.line.id)
    const seen = list.map(x => ({ id: x.line.id, amount: x.cell.amount ?? 0 }))
    push({
      ready: true,
      see: (lines, book) => lines.map(l => (ids.includes(l.id) ? submittedOn(l, month, book.today) : l)),
      send: () => submitMktBills(month, seen),
      then: r => say(says, r.bills.length ? () => push({
        ready: true, see: (lines, book) => lines.map(l => (r.bills.some(b => b.line === l.id) ? takenBack(l, month, book) : l)),
        send: () => takeBackMktBills(r.bills.map(b => b.id), r.bills.map(b => b.line)),
      }) : undefined),
    })
  }, [push, say])

  const back = useCallback((line: BookLine, month: string) => {
    const amount = line.months.find(c => c.month === month)?.amount ?? null
    const bill = () => live.current.book.lines.find(l => l.id === line.id)?.months.find(c => c.month === month)?.bill?.id
    push({
      ready: true,
      see: (lines, book) => swap(lines, line.id, l => takenBack(l, month, book)),
      send: async () => { const id = bill(); return id ? takeBackMktBills([id], [line.id]) : null },
      then: () => say(`${line.name} taken back`, amount === null ? undefined : () => submit([{ line, cell: { month, part: null, amount, is: 'open', bill: null } }], month, `${line.name} submitted`)),
    })
  }, [push, say, submit])

  const reread = useCallback(async () => {
    const r = await readMktBills().catch(() => ({ ok: false as const, reason: 'It could not be read. Please try again.' }))
    if (!r.ok) { say(r.reason); return null }
    if (r.book.read > live.current.book.read) set({ ...live.current, book: r.book })
    return r.book
  }, [say, set])

  // Leaving with something not kept yet is asked about; leaving within the view keeps it on the way.
  useEffect(() => {
    const ask = (e: BeforeUnloadEvent) => { if (live.current.ops.length) e.preventDefault() }
    window.addEventListener('beforeunload', ask)
    return () => { window.removeEventListener('beforeunload', ask); settle() }
  }, [settle])

  const lines = useMemo(() => state.ops.reduce((l, op) => op.see(l, state.book), state.book.lines), [state])
  return useMemo(() => ({ book: state.book, lines, waits: state.ops.length > 0, change, settle, add, cut, submit, back, reread }),
    [state, lines, change, settle, add, cut, submit, back, reread])
}
