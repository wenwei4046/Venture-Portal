'use client'

import { memo, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { runsOf, type Book, type BookLine } from '@/lib/marketing/bill-book'
import { billHref, lineMonth } from '@/lib/marketing/bill-ties'
import type { FlowPerson } from '@/lib/marketing/flows'
import { flowStands } from '@/lib/marketing/flows'
import { everySays, holdsBack, jobsOf, jobsSay, NEW_PACK, priceSays, type Pack, type PackFlow, type PackJob } from '@/lib/marketing/packs'
import { useBook } from '../billing/useBook'
import { useLeaving } from '../billing/useLeaving'
import { useTell } from '../campaign/useTell'
import BuilderTab, { type Words } from '../flow/BuilderTab'
import fl from '../flow/flow.module.css'
import { isChanged } from '../flow/useDrafts'
import { OptionLook, useDrop, type DropItem } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { rove } from '../frame/Layer'
import { useSay } from '../frame/Say'
import { useAgain } from '../frame/useAgain'
import { useNewTask } from '../newtask/open'
import Sold from '../sold/Sold'
import { useSoldAt } from '../sold/useSoldAt'
import t from '../task/page.module.css'
import PackEditor from './PackEditor'
import { PACKS, type OpenPack } from './usePacks'
import p from './pack.module.css'

// Builder › Product (Marketing View v2, 2026-12-27 — note 17): what Marketing sells. A product belongs to no company; it is provided to
// one, and Start turns its workflows into tasks in New Task. Only what is saved is on Billing's list. The older product list with its cost
// and margin, and the quotations, stand behind the dots of the bar. Beside the products, what was sold of them (sold/Sold.tsx).

const WORDS: Words = { fresh: NEW_PACK, one: 'Product', many: 'products', dots: 'Provide, edit, duplicate, delete' }
const PAGE = '/marketing/products'
/** What was sold is opened on a book read so long ago at most. */
const FRESH = 60_000
/** So many signs a card has room for. */
const SIGNS = 4

/** A company it can be provided to. */
export interface PackCo { code: string; name: string }
/** Over every company, a line is said with whose it is. */
const calledFor = (l: BookLine, book: Book) => `${l.name} for ${book.cos.find(c => c.id === l.co)?.name ?? 'a company'}`

export default function ProductPage({ packs, flows, people, cos, book, edit }: {
  packs: readonly Pack[]
  flows: readonly PackFlow[]
  people: readonly FlowPerson[]
  cos: readonly PackCo[]
  /** What was sold of them, as Billing has it. */
  book: Book
  /** Viewing as somebody, they are only read. */
  edit: boolean
}) {
  const { choose, shut, isOpen } = useDrop()
  const router = useRouter()
  const newTask = useNewTask()
  const { say, said } = useSay()
  // Billing's own queue, in both views of the tab. Left with something on its way, what became of it is said wherever one is by then.
  const bill = useBook(book, useTell(say, 'Sold'), calledFor, l => router.push(billHref(book.cos.find(c => c.id === l.co)?.code ?? '', l.id, lineMonth({ first: l.first, end: l.last }, book.now), book.now)))
  const { lines, unsaved, waits } = bill
  useLeaving([...new Set(lines.flatMap(l => (unsaved.has(l.id) ? [l.name] : [])))].join(', '))
  const at = useSoldAt(bill.book)
  // What Finance did with a bill meanwhile, or somebody else on Billing, shows once the window comes back — and as Sold is opened, from a page that has
  // stood there for a while.
  const again = useAgain(() => waits || isOpen())
  const { read } = bill.book
  useEffect(() => {
    if (at.on && Date.now() - read > FRESH) again()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as it is opened, never as it is read
  }, [at.on, again])
  const runs = useMemo(() => runsOf(lines, bill.book.now), [lines, bill.book.now])
  const called = useMemo(() => new Map(packs.map(x => [x.id, x.name])), [packs])
  const byId = useMemo(() => new Map(flows.map(w => [w.id, w])), [flows])
  const named = useMemo(() => new Map(people.map(x => [x.id, x])), [people])
  const provide = (x: OpenPack): DropItem => {
    const why = holdsBack(isChanged(PACKS, x), jobsOf(x, byId))
    const label = `Provide ${x.name} to`
    return {
      name: 'Provide to a brand', icon: 'store', off: !!why, note: why || undefined,
      do: next => next({ label, look: p.give, body: ({ close }) => <Provide says={label} cos={cos} go={co => { close(); newTask({ sub: co, product: x.id }) }} /> }),
    }
  }
  const sold = (x: OpenPack): DropItem => {
    const n = runs.get(x.id)
    return { name: 'Sold', icon: 'bill', note: n ? `${n} running` : undefined, do: () => at.open(x.id) }
  }
  const views = (
    <div className={`${f.seg} ${f.words}`} role="group" aria-label="Show">
      <button type="button" aria-pressed={!at.on} onClick={() => { if (at.on) at.close() }}>List</button>
      <button type="button" aria-pressed={at.on} onClick={() => { if (!at.on) at.open() }}>Sold</button>
    </div>
  )
  const older = edit ? (
    <button
      type="button" className={f.round} title="Price list, quotations" aria-label="Price list, quotations" aria-haspopup="menu"
      onClick={e => choose(e, { label: 'Product', end: true, items: [{ name: 'Price list', icon: 'tag', href: `${PAGE}?tab=catalog` }, { name: 'Quotations', icon: 'note', href: `${PAGE}?tab=quotes` }] })}
    >
      <Icon name="more" />
    </button>
  ) : null
  return (
    <>
      <BuilderTab
        views={views} instead={at.on ? <Sold bill={bill} at={at} may={edit} page={PAGE} views={views} names={called} /> : null}
        kind={PACKS} sent={packs} edit={edit} page={PAGE} param="p" words={WORDS} longest={40} look={p.card} beside={older} asRead
        sign={() => 'pack'} note={x => (x.price === null ? '' : priceSays(x))} finds={x => [x.name, ...jobsOf(x, byId).map(j => j.name)].join(' ')}
        card={(x, edited) => <Card pack={x} edited={edited} flows={byId} runs={runs.get(x.id) ?? 0} see={() => { if (!shut()) at.open(x.id) }} />}
        onCard={(x, { edit: opens, copy, cut }) => [provide(x), sold(x), { ...opens, gap: true }, copy, cut]}
        onOpen={(x, { rename, copy, undo, cut }) => [provide(x), sold(x), { ...rename, gap: true }, copy, undo, cut]}
      >
        {(x, { head, put, more }) => <PackEditor key={x.id} pack={x} jobs={jobsOf(x, byId)} flows={flows} people={named} head={head} put={put} more={more} />}
      </BuilderTab>
      {said}
    </>
  )
}

const Card = memo(function Card({ pack: x, edited, flows, runs, see }: {
  pack: OpenPack
  edited: boolean
  flows: ReadonlyMap<string, PackFlow>
  /** How many of it run this month, and the way to them. */
  runs: number
  see: () => void
}) {
  const jobs = jobsOf(x, flows)
  const [some, rest] = jobs.length > SIGNS ? [jobs.slice(0, SIGNS - 1), jobs.slice(SIGNS - 1)] : [jobs, []]
  const name = x.name || NEW_PACK
  const sign = (j: Pick<PackJob, 'icon' | 'name'>, i: number) => <b key={i} className={fl.icon} title={j.name || undefined}><Icon name={j.icon} /></b>
  return (
    <>
      <div className={p.signs} aria-hidden="true">
        {some.length ? some.map(sign) : sign({ icon: 'pack', name: '' }, 0)}
        {rest.length ? sign({ icon: 'more', name: rest.map(j => j.name).join(', ') }, SIGNS) : null}
      </div>
      <button type="button" className={fl.called} title={name}>{name}</button>
      <small>{flowStands({ version: x.version, edited })}{jobsSay(jobs)}</small>
      <p className={p.cost}>
        {priceSays(x)}{everySays(x) ? <small>{everySays(x)}</small> : null}
        {runs ? <button type="button" className={p.runs} title={`${name}: sold`} onClick={e => { e.stopPropagation(); see() }}><Icon name="repeat" />{runs} running</button> : null}
      </p>
    </>
  )
})

/** Which company: Start opens New Task for it, a task for each workflow of the product. */
function Provide({ says, cos, go }: { says: string; cos: readonly PackCo[]; go: (co: string) => void }) {
  const [to, setTo] = useState('')
  return (
    <div className={p.to} onKeyDown={rove}>
      <div className={t.giveHead}><Icon name="store" /><b title={says}>{says}</b></div>
      <div className={f.opts} role="listbox" aria-label="Company">
        {cos.map(c => (
          <button key={c.code} type="button" role="option" data-opt="" className={`${f.opt}${c.code === to ? ` ${f.optOn} ${t.giveOn}` : ''}`} aria-selected={c.code === to} onClick={() => setTo(c.code)}><OptionLook name={c.name} tick /></button>
        ))}
      </div>
      <div className={t.giveFoot}><button type="button" data-opt="" className={`${f.btn} ${f.dark} ${p.start}`} disabled={!to} onClick={() => go(to)}>Start</button></div>
    </div>
  )
}
