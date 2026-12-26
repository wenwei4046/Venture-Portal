'use client'

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { heldBack, type ContsBoard, type ContsBoardFilter, type ContsCard, type ContsOverview } from '@/lib/conts/sku'
import { watchConts } from '@/lib/conts/watch'
import * as server from '../conts-actions'
import { Switch } from './ContsSkuTab'
import FloatingWindow from './FloatingWindow'
import { ActionRow, Chip, ChipRow, Controls, FilterPanel, money, Notice, plural, SearchField, SelectField, TableFoot, TickIcon } from './ui'
import c from './products.module.css'

type Api = Pick<typeof server, 'contsBoard' | 'contsOverview' | 'contsVersion' | 'setContsSkus' | 'switchConts'>
type Answer = { ok: true; data: unknown } | { ok: false; error: string }

const SHOW = [['', 'All items'], ['on', 'Switched on'], ['off', 'Switched off'], ['new', 'New in the last 14 days']] as const

const idOf = (x: ContsCard) => `${x.group}|${x.category}|${x.key}|${x.solo}`
/** The ERP names some items "-": their model's name says what they are. */
const nameOf = (x: ContsCard) => {
  const s = x.skus[0]
  const name = x.skus.length > 1 || s.name === '-' ? s.model_name || s.name : s.name
  return name === x.key ? '' : name
}
const isOn = (x: ContsCard) => x.model_on && x.skus.some(s => s.is_on)

/**
 * Modular in IR's view (2026-12-26 — the user: "每一个 erp 的 categories + 品项都做进 modular 里（像 Fair 一样的呈现方式），可以 turn on / off"):
 * The Conts ERP's items drawn as Fair's board — a section an ERP category, a heading a sub-category, a card a model — each with
 * its switch, saved as it is pressed. The switches are SKU Master's own, so the two pages always say the same. A page of cards
 * at a time from the database: there are about 18,000.
 *
 * A card with several SKUs is switched off by its model, so its ticks are kept for when it is on again; switched on with none
 * ticked, it ticks every SKU still active in the ERP.
 */
export default function ContsModularTab({ overview: startOverview, first, initialQuery = '', canEdit, api = server }: {
  overview: ContsOverview
  first: ContsBoard
  initialQuery?: string
  canEdit: boolean
  api?: Api
}) {
  const [overview, setOverview] = useState(startOverview)
  const [board, setBoard] = useState(first)
  const [filter, setFilter] = useState<ContsBoardFilter>({ q: initialQuery, group: '', category: '', show: '' })
  const [query, setQuery] = useState(initialQuery)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  /** Kept whole, so a card the filters drop once it is switched stays in its open window. */
  const [open, setOpen] = useState<ContsCard | null>(null)
  const asked = useRef(0)
  const titleId = useId()

  /** The cards from the first up to `upTo`, read again. */
  const read = useCallback(async (f: ContsBoardFilter, upTo = 60) => {
    const mine = ++asked.current
    let cards: ContsCard[] = [], last: ContsBoard, asking: number
    do {
      asking = Math.min(300, upTo - cards.length)
      const r = await api.contsBoard(f, cards.length, asking)
      if (mine !== asked.current) return null
      if (!r.ok) { setNotice({ tone: 'error', text: r.error }); return null }
      last = r.data
      cards = [...cards, ...last.cards]
    } while (last.cards.length === asking && cards.length < upTo)
    setBoard({ ...last, cards })
    return cards
  }, [api])
  const refresh = useCallback(async () => {
    const [o, cards] = await Promise.all([api.contsOverview(), read(filter, Math.max(60, board.cards.length))])
    if (o.ok) setOverview(o.data)
    if (!open || !cards) return
    // The open card as it is now, wherever the filters have put it.
    let now = cards.find(x => idOf(x) === idOf(open))
    if (!now) {
      const r = await api.contsBoard({ q: open.skus[0].code, group: open.group, category: open.category, show: '' }, 0)
      now = r.ok ? r.data.cards.find(x => idOf(x) === idOf(open)) : undefined
    }
    if (now) setOpen(was => was && idOf(was) === idOf(now) ? now : was)
  }, [api, read, filter, board.cards.length, open])

  function show(next: ContsBoardFilter) {
    setFilter(next)
    void read(next)
  }
  // The search waits for the typing to pause.
  useEffect(() => {
    if (query === (filter.q ?? '')) return
    const t = setTimeout(() => show({ ...filter, q: query }), 300)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only what is typed starts the wait
  }, [query])
  // A change told by the ERP, or made on another computer, reaches an open board within seconds.
  const latest = useRef({ refresh, busy })
  useEffect(() => { latest.current = { refresh, busy } })
  useEffect(() => watchConts(async seen => {
    if (latest.current.busy) return seen
    const r = await api.contsVersion()
    if (!r.ok || r.data === seen) return seen
    if (seen !== null) await latest.current.refresh()
    return r.data
  }, null, true), [api])

  async function save(steps: (() => Promise<Answer>)[], said: string) {
    if (busy) return
    setBusy(true)
    setNotice(null)
    try {
      let refused = ''
      for (const step of steps) {
        const r = await step()
        if (!r.ok) { refused = r.error; break }
      }
      await refresh()
      setNotice(refused ? { tone: 'error', text: refused } : { tone: 'ok', text: said })
    } catch {
      setNotice({ tone: 'error', text: 'Not saved. Check the connection and try again.' })
    } finally {
      setBusy(false)
    }
  }
  const set = (codes: string[], on: boolean) => () => api.setContsSkus(codes, null, { on })
  function switchCard(x: ContsCard, on: boolean) {
    const live = x.skus.filter(s => s.active).map(s => s.code)
    void save(on
      ? [...(x.model_on ? [] : [() => api.switchConts('model', x.key, true)]), ...(x.skus.some(s => s.is_on) ? [] : [set(live, true)])]
      : [x.skus.length > 1 ? () => api.switchConts('model', x.key, false) : set([x.skus[0].code], false)],
    `${x.key} is ${on ? 'on' : 'off'}.`)
  }
  function tick(x: ContsCard, codes: string[], on: boolean, said: string) {
    if (codes.length) void save([set(codes, on)], said)
  }
  const switchAll = (scope: 'group' | 'category', key: string, on: boolean) => void save([() => api.switchConts(scope, key, on)], `${key} is ${on ? 'on' : 'off'}.`)

  const locked = !canEdit || busy
  const groupOf = (key: string) => overview.groups.find(g => g.key === key)
  const categoryOf = (key: string) => overview.categories.find(x => x.key === key)
  const subs = overview.categories.filter(x => x.groups?.includes(filter.group ?? ''))
  const ons = board.sections.reduce((n, s) => n + s.on, 0)

  // The cards read so far, under their headings; a heading counts its whole sub-category.
  const drawn: { group: string; subs: { category: string; cards: ContsCard[] }[] }[] = []
  for (const x of board.cards) {
    let g = drawn.at(-1)
    if (g?.group !== x.group) drawn.push((g = { group: x.group, subs: [] }))
    let s = g!.subs.at(-1)
    if (s?.category !== x.category) g!.subs.push((s = { category: x.category, cards: [] }))
    s!.cards.push(x)
  }
  const at = open ? board.cards.findIndex(x => idOf(x) === idOf(open)) : -1
  const step = (dir: -1 | 1) => { const next = board.cards[at + dir]; if (at !== -1 && next) setOpen(next) }

  return (
    <>
      <FilterPanel>
        <ChipRow ariaLabel="ERP categories">
          <Chip on={!filter.group} onClick={() => show({ ...filter, group: '', category: '' })}>All</Chip>
          {overview.groups.map(g => <Chip key={g.key} on={filter.group === g.key} onClick={() => show({ ...filter, group: g.key, category: '' })}>{g.key}</Chip>)}
        </ChipRow>
        {filter.group && subs.length ? (
          <div className={c.subChips}>
            <ChipRow ariaLabel={`${filter.group} sub-categories`}>
              <Chip on={!filter.category} onClick={() => show({ ...filter, category: '' })}>All {filter.group.toLowerCase()}</Chip>
              {subs.map(x => <Chip key={x.key} on={filter.category === x.key} onClick={() => show({ ...filter, category: x.key })}>{x.key}</Chip>)}
            </ChipRow>
          </div>
        ) : null}
        <Controls ruled>
          <SearchField value={query} onChange={setQuery} placeholder="Search code, name, category, model or supplier…" label="Search items" />
          <SelectField label="Show" value={filter.show ?? ''} onChange={v => show({ ...filter, show: v as ContsBoardFilter['show'] })} options={SHOW} />
        </Controls>
      </FilterPanel>

      <ActionRow count={board.total.toLocaleString()} rest={`items · ${ons.toLocaleString()} switched on`}>
        <span className={c.hint}>A switch saves as you press it. Open a card for its SKUs.</span>
      </ActionRow>
      {notice && !open ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}

      <div className={c.board} role="region" aria-label="Items">
        {drawn.map(g => {
          const sections = board.sections.filter(s => s.group === g.group)
          const erp = groupOf(g.group), name = g.group || 'Uncategorised'
          return (
            <section key={g.group} className={c.boardSection} aria-label={name}>
              <h3 className={c.boardHead}>
                <span className={c.boardChip}>{name}</span>
                <span className={c.boardCount}>{plural(sections.reduce((n, s) => n + s.cards, 0), 'item')} · {sections.reduce((n, s) => n + s.on, 0).toLocaleString()} on</span>
                <span className={c.spacer} />
                {erp ? <Switch on={erp.on} label={`The whole of ${name} on the quote`} disabled={locked} onChange={on => switchAll('group', g.group, on)} /> : null}
              </h3>
              {erp && !erp.on ? <p className={c.winSmall}>This category is off: nothing in it is on the quote. Each item keeps its own switch.</p> : null}
              {g.subs.map(s => {
                const all = sections.find(x => x.category === s.category), sub = categoryOf(s.category)
                return (
                  <div key={s.category} className={c.brandGroup} role="group" aria-label={`${name} · ${s.category}`}>
                    <h4 className={c.brandHead}>
                      <span className={c.brandDash} aria-hidden="true" />
                      <span className={c.brandLabel}>{s.category.toUpperCase()}</span>
                      <span className={c.brandCount}>{plural(all?.cards ?? s.cards.length, 'item')} · {(all?.on ?? 0).toLocaleString()} on{sub && !sub.on ? ' · sub-category off' : ''}</span>
                      <span className={c.brandRule} aria-hidden="true" />
                      {sub ? <Switch on={sub.on} label={`All of ${s.category} on the quote`} disabled={locked} onChange={on => switchAll('category', s.category, on)} /> : null}
                    </h4>
                    <div className={c.cards}>
                      {s.cards.map(x => <Card key={idOf(x)} card={x} open={!!open && idOf(open) === idOf(x)} locked={locked} onOpen={() => { setNotice(null); setOpen(x) }} onSwitch={on => switchCard(x, on)} />)}
                    </div>
                  </div>
                )
              })}
            </section>
          )
        })}
        {board.cards.length === 0 ? <p className={c.boardEmpty}>{overview.total === 0 ? 'No items yet. They come in from The Conts ERP every hour.' : 'No items match these filters.'}</p> : null}
      </div>
      {board.cards.length ? (
        <TableFoot shown={`${board.cards.length.toLocaleString()} of ${board.total.toLocaleString()} items shown`}
          more={board.cards.length < board.total ? 'Show 60 more' : undefined} onMore={() => void read(filter, board.cards.length + 60)} />
      ) : null}

      <FloatingWindow open={open !== null} layer="model" labelledBy={titleId} onDismiss={() => setOpen(null)}>
        {open ? (
          <>
            <header className={c.winHead}>
              <div className={c.winHeadText}>
                <span className={c.eyebrow}><span className={c.eyebrowDash} />MODULAR{at === -1 ? '' : ` · ${(at + 1).toLocaleString()} OF ${board.total.toLocaleString()}`}</span>
                <h2 id={titleId} className={c.winTitle}>{open.key}{nameOf(open) ? <span className={c.winTitleName}> · {nameOf(open)}</span> : null}</h2>
                <div className={c.metaChips}>
                  {[open.group, open.category, plural(open.skus.length, 'SKU')].filter(Boolean).map(x => <span key={x} className={c.metaChip}>{x}</span>)}
                </div>
              </div>
              <div className={c.winNav}>
                <Arrow label="Previous item" d="m15 6-6 6 6 6" disabled={busy || at < 1} onClick={() => step(-1)} />
                <Arrow label="Next item" d="m9 6 6 6-6 6" disabled={busy || at === -1 || at >= board.cards.length - 1} onClick={() => step(1)} />
                <Arrow label="Close" d="M6 6l12 12M18 6 6 18" onClick={() => setOpen(null)} />
              </div>
            </header>
            <div className={c.winBody}>
              {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}
              <div className={c.winListing}>
                <div className={c.calc} role="group" aria-label="IR quote">
                  <div className={c.field}>
                    <span className={c.fieldLabel}>IR QUOTE</span>
                    <button type="button" role="switch" aria-checked={isOn(open)} aria-label={`${open.key} on the quote`} className={c.toggle} disabled={locked || cannot(open)} onClick={() => switchCard(open, !isOn(open))}>
                      <span className={c.track} aria-hidden="true"><span className={c.knob} /></span>{isOn(open) ? 'On' : 'Off'}
                    </button>
                  </div>
                </div>
                <p className={c.summary} data-tone={!isOn(open) ? 'off' : open.offered ? 'ok' : 'bad'}>{!isOn(open) ? 'Off. Sales cannot pick this item on a quote.'
                  : open.offered ? `Sales can pick ${open.offered} of ${plural(open.skus.length, 'SKU')} on a quote.` : `On, but sales cannot pick it yet: ${why(open).toLowerCase()}.`}</p>
              </div>
              <section className={c.section} aria-label="SKUs">
                <div className={c.sectionHead}>
                  <h3 className={c.sectionTitle}>SKUs</h3>
                  <span className={c.sectionCount}>{open.skus.filter(s => s.is_on).length} / {open.skus.length}</span>
                  <span className={c.spacer} />
                  {open.skus.length > 1 ? <>
                    <button type="button" className={c.small} disabled={locked} onClick={() => tick(open, open.skus.filter(s => s.active && !s.is_on).map(s => s.code), true, 'Every SKU is ticked.')}>Select all</button>
                    <button type="button" className={c.small} disabled={locked} onClick={() => tick(open, open.skus.filter(s => s.is_on).map(s => s.code), false, 'No SKU is ticked.')}>Clear all</button>
                  </> : null}
                </div>
                <div className={c.tileGrid} data-width="long">
                  {open.skus.map(s => {
                    const stuck = locked || (!s.active && !s.is_on)
                    return (
                      <label key={s.code} className={c.pick} data-on={s.is_on || undefined} aria-disabled={stuck || undefined}>
                        <input type="checkbox" className={c.pickInput} aria-label={`Offer SKU ${s.code}`} checked={s.is_on} disabled={stuck} onChange={e => tick(open, [s.code], e.target.checked, `${s.code} is ${e.target.checked ? 'on' : 'off'}.`)} />
                        <span className={c.box} aria-hidden="true"><TickIcon size={11} /></span>
                        <span className={c.pickText}>
                          <span className={c.pickMain}>{s.code}</span>
                          {s.name !== '-' && s.name !== s.code ? <span className={c.pickSub}>{s.name}</span> : null}
                          <span className={c.pickSub}>{s.price === null ? 'No price' : `RM ${money(s.price)}`}{s.uom ? ` / ${s.uom}` : ''}</span>
                          {!s.active ? <span className={c.pickTag}>Inactive in ERP</span> : null}
                        </span>
                      </label>
                    )
                  })}
                </div>
                <p className={c.winSmall}>Prices are typed on SKU Master. An item with no price is not offered on a quote.</p>
              </section>
            </div>
          </>
        ) : null}
      </FloatingWindow>
    </>
  )
}

/** Nothing of it can be switched on: every SKU is inactive in the ERP. */
const cannot = (x: ContsCard) => !isOn(x) && !x.skus.some(s => s.active || s.is_on)
/** Why an item that is on is not offered; empty when it is, or is off. */
const why = (x: ContsCard) => !isOn(x) || x.offered ? '' : x.skus.map(heldBack).find(Boolean) ?? ''

function Card({ card: x, open, locked, onOpen, onSwitch }: { card: ContsCard; open: boolean; locked: boolean; onOpen: () => void; onSwitch: (on: boolean) => void }) {
  const on = isOn(x), prices = x.skus.flatMap(s => s.price === null ? [] : [Number(s.price)])
  const flag = x.skus.every(s => !s.active) ? 'Inactive' : why(x)
  return (
    <div className={c.cardBox}>
      <button type="button" className={c.card} data-offered={on} data-open={open} aria-label={`Open ${x.key}`} onClick={onOpen}>
        <span className={c.cardTop}><strong className={c.cardCode}>{x.key}</strong></span>
        {nameOf(x) ? <span className={c.cardName}>{nameOf(x)}</span> : null}
        <span className={c.cardMeta}>
          {x.skus.length > 1 ? <span>{x.skus.filter(s => s.is_on).length} / {plural(x.skus.length, 'SKU')}</span> : null}
          {prices.length ? <span>{x.skus.length > 1 && Math.min(...prices) !== Math.max(...prices) ? 'From ' : ''}RM {money(Math.min(...prices))}</span> : null}
          {flag ? <span className={c.cardFlag}>{flag}</span> : null}
        </span>
      </button>
      <Switch on={on} label={`${x.key} on the quote`} disabled={locked || cannot(x)} onChange={onSwitch} />
    </div>
  )
}

function Arrow({ label, d, disabled, onClick }: { label: string; d: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={c.iconButton} aria-label={label} data-faded={disabled || undefined} disabled={disabled} onClick={onClick}>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
    </button>
  )
}
