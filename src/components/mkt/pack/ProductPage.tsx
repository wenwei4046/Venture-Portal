'use client'

import { memo, useMemo, useState } from 'react'
import type { FlowPerson } from '@/lib/marketing/flows'
import { flowStands } from '@/lib/marketing/flows'
import { everySays, holdsBack, jobsOf, jobsSay, NEW_PACK, priceSays, type Pack, type PackFlow, type PackJob } from '@/lib/marketing/packs'
import BuilderTab, { type Words } from '../flow/BuilderTab'
import fl from '../flow/flow.module.css'
import { isChanged } from '../flow/useDrafts'
import { OptionLook, useDrop, type DropItem } from '../frame/Drop'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { rove } from '../frame/Layer'
import { useNewTask } from '../newtask/open'
import t from '../task/page.module.css'
import PackEditor from './PackEditor'
import { PACKS, type OpenPack } from './usePacks'
import p from './pack.module.css'

// Builder › Product (Marketing View v2, 2026-12-27 — note 17): what Marketing sells. A product belongs to no company; it is provided to
// one, and Start turns its workflows into tasks in New Task. Only what is saved is on Billing's list. The older product list with its cost
// and margin, and the quotations, stand behind the dots of the bar.

const WORDS: Words = { fresh: NEW_PACK, one: 'Product', many: 'products', dots: 'Provide, edit, duplicate, delete' }
const PAGE = '/marketing/products'
/** So many signs a card has room for. */
const SIGNS = 4

/** A company it can be provided to. */
export interface PackCo { code: string; name: string }

export default function ProductPage({ packs, flows, people, cos, edit }: {
  packs: readonly Pack[]
  flows: readonly PackFlow[]
  people: readonly FlowPerson[]
  cos: readonly PackCo[]
  /** Viewing as somebody, they are only read. */
  edit: boolean
}) {
  const { choose } = useDrop()
  const newTask = useNewTask()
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
  const older = edit ? (
    <button
      type="button" className={f.round} title="Price list, quotations" aria-label="Price list, quotations" aria-haspopup="menu"
      onClick={e => choose(e, { label: 'Product', end: true, items: [{ name: 'Price list', icon: 'tag', href: `${PAGE}?tab=catalog` }, { name: 'Quotations', icon: 'note', href: `${PAGE}?tab=quotes` }] })}
    >
      <Icon name="more" />
    </button>
  ) : null
  return (
    <BuilderTab
      kind={PACKS} sent={packs} edit={edit} page={PAGE} param="p" words={WORDS} longest={40} look={p.card} beside={older} asRead
      sign={() => 'pack'} note={x => (x.price === null ? '' : priceSays(x))} finds={x => [x.name, ...jobsOf(x, byId).map(j => j.name)].join(' ')}
      card={(x, edited) => <Card pack={x} edited={edited} flows={byId} />}
      onCard={(x, { edit: opens, copy, cut }) => [provide(x), { ...opens, gap: true }, copy, cut]}
      onOpen={(x, { rename, copy, undo, cut }) => [provide(x), { ...rename, gap: true }, copy, undo, cut]}
    >
      {(x, { head, put, more }) => <PackEditor key={x.id} pack={x} jobs={jobsOf(x, byId)} flows={flows} people={named} head={head} put={put} more={more} />}
    </BuilderTab>
  )
}

const Card = memo(function Card({ pack: x, edited, flows }: { pack: OpenPack; edited: boolean; flows: ReadonlyMap<string, PackFlow> }) {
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
      <p className={p.cost}>{priceSays(x)}{everySays(x) ? <small>{everySays(x)}</small> : null}</p>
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
