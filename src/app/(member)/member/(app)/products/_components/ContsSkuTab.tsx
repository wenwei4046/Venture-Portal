'use client'

import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { heldBack, typedPrice, type ContsFilter, type ContsOverview, type ContsOwnItem, type ContsPage, type ContsPatch, type ContsSku, type ContsState, type ContsSwitch } from '@/lib/conts/sku'
import { formatIntlDate } from '@/lib/utils'
import * as server from '../conts-actions'
import { uploadSkuPhoto } from '@/lib/conts/photo'
import { watchConts } from '@/lib/conts/watch'
import FloatingWindow from './FloatingWindow'
import OwnItemWindow from './OwnItemWindow'
import SkuWordsWindow from './SkuWordsWindow'
import PageScrolledTable from './PageScrolledTable'
import { useProductDraftGuard } from './ProductWorkspace'
import { ActionRow, CellChip, Chip, ChipRow, Controls, EditingButtons, FilterPanel, money, Notice, plural, SearchField, SelectField, TableFoot } from './ui'
import c from './products.module.css'

type Api = Pick<typeof server, 'contsOverview' | 'contsSkuPage' | 'setContsSkus' | 'setContsPrices' | 'contsVersion' | 'switchConts' | 'saveContsOwn' | 'removeContsOwn' | 'startContsSync' | 'syncContsPage' | 'finishContsSync'>
type View = 'skus' | 'category' | 'model'

const STATES: ReadonlyArray<readonly [ContsState, string]> = [
  ['', 'All SKUs'], ['offered', 'On the quote'], ['on', 'Switched on'], ['off', 'Switched off'], ['attention', 'On, but held back'], ['new', 'New in the last 14 days'], ['gone', 'Gone from the ERP'],
]

/**
 * IR SKU Master (2026-12-23 — the user: "在 IR CRM 的 product list 里像 Fair view 一样会有 SKU Master：资料的细分 … 及品项的分类, modular
 * 让我开关"). The Conts ERP's SKUs, a page at a time from the database (there are about 18,000): each is switched on for the
 * IR quote, filed under a category of IR's own and given its selling price here (the user, 2026-12-24: "售价我在crm 后续手动增加"); a SKU with none typed follows the ERP's selling price once the ERP has one ("未来统一的话，crm 是要跟erp 的价格的"). The list updates by itself every hour; Update now is for a change that cannot wait. Whole categories (the ERP's
 * own, and the sub-categories under them) and whole models have a switch of their own over their SKUs'. A press saves by itself, but a price does not (the user, 2026-12-23:
 * "价格要confirm and save才行"): typed prices wait in a bar until they are looked over and confirmed together.
 */
export default function ContsSkuTab({ overview: startOverview, first, initialQuery = '', canEdit, connected, api = server, upload = uploadSkuPhoto }: {
  overview: ContsOverview
  first: ContsPage
  initialQuery?: string
  canEdit: boolean
  /** The ERP's address and key are set on this server. */
  connected: boolean
  api?: Api
  upload?: (file: File) => Promise<string>
}) {
  const [view, setView] = useState<View>('skus')
  const [overview, setOverview] = useState(startOverview)
  const [page, setPage] = useState(first)
  const [filter, setFilter] = useState<ContsFilter>({ q: initialQuery, group: '', category: '', model: '', state: '' })
  const [query, setQuery] = useState(initialQuery)
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set())
  /** Every SKU the filters keep, those not shown yet too. */
  const [allMatching, setAllMatching] = useState(false)
  const [busy, setBusy] = useState(false)
  const [syncing, setSyncing] = useState<number | null>(null)
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [category, setCategory] = useState('')
  const asked = useRef(0)
  /** Prices typed and not saved yet, by code; a blank takes the typed price away. */
  const [typed, setTyped] = useState<ReadonlyMap<string, { sku: ContsSku; text: string }>>(new Map())
  const [confirming, setConfirming] = useState(false)
  const titleId = useId(), deleteId = useId()
  /** Add item is open (new), or Edit on one added here. */
  const [item, setItem] = useState<ContsSku | 'new' | null>(null)
  const [itemError, setItemError] = useState('')
  /** Edit on an ERP SKU: its words alone. */
  const [wording, setWording] = useState<ContsSku | null>(null)
  const [deleting, setDeleting] = useState<ContsSku | null>(null)

  const read = useCallback(async (f: ContsFilter, upTo = 0) => {
    const mine = ++asked.current
    // Read again as far as the reader had opened, so a saved row stays where it is.
    let rows: ContsSku[] = [], total = 0
    do {
      const r = await api.contsSkuPage(f, rows.length)
      if (mine !== asked.current) return
      if (!r.ok) { setNotice({ tone: 'error', text: r.error }); return }
      rows = [...rows, ...r.data.rows]
      total = r.data.total
      if (!r.data.rows.length) break
    } while (rows.length < Math.min(upTo, total))
    setPage({ rows, total })
  }, [api])
  const refresh = useCallback(async () => {
    const [o] = await Promise.all([api.contsOverview(), read(filter, page.rows.length)])
    if (o.ok) setOverview(o.data)
  }, [api, read, filter, page.rows.length])

  function show(next: ContsFilter) {
    setFilter(next)
    setPicked(new Set())
    setAllMatching(false)
    void read(next)
  }
  // The search waits for the typing to pause.
  useEffect(() => {
    if (query === (filter.q ?? '')) return
    const t = setTimeout(() => show({ ...filter, q: query }), 300)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only what is typed starts the wait
  }, [query])

  async function save(run: () => Promise<{ ok: true; data: unknown } | { ok: false; error: string }>, said: string | ((data: unknown) => string)) {
    if (busy) return false
    setBusy(true)
    setNotice(null)
    try {
      const r = await run()
      if (!r.ok) { setNotice({ tone: 'error', text: r.error }); return false }
      await refresh()
      setNotice({ tone: 'ok', text: typeof said === 'string' ? said : said(r.data) })
      return true
    } catch {
      setNotice({ tone: 'error', text: 'Not saved. Check the connection and try again.' })
      return false
    } finally {
      setBusy(false)
    }
  }
  // The ERP tells the CRM of a change at once; an open page follows within seconds.
  const latest = useRef({ refresh, busy })
  useEffect(() => { latest.current = { refresh, busy } })
  useEffect(() => watchConts(async seen => {
    if (latest.current.busy) return seen
    const r = await api.contsVersion()
    if (!r.ok || r.data === seen) return seen
    if (seen !== null) await latest.current.refresh()
    return r.data
  }, null, true), [api])

  function typePrice(s: ContsSku, text: string | null) {
    setTyped(was => {
      const next = new Map(was)
      if (text === null) next.delete(s.code)
      else next.set(s.code, { sku: s, text })
      return next
    })
  }
  // What each SKU costs now is the row's on screen when it is there: the ERP may have changed it since the typing.
  const changes = [...typed.values()].map(({ sku, text }) => {
    const now = page.rows.find(s => s.code === sku.code) ?? sku
    return { sku: now, price: typedPrice(text) }
  }).filter(({ sku, price }) => price === undefined || price !== (price === null ? sku.own_price : sku.price))
  const wrong = changes.find(x => x.price === undefined)
  useProductDraftGuard(changes.length, busy)
  function review() {
    setNotice(wrong ? { tone: 'error', text: `Type a price above 0 for ${wrong.sku.code}, such as 1,250.00.` } : null)
    if (!wrong) setConfirming(true)
  }
  async function savePrices() {
    const rows = changes.map(({ sku, price }) => ({ code: sku.code, price: price ?? null }))
    const ok = await save(() => api.setContsPrices(rows), n => `${plural(Number(n), 'price')} saved.`)
    setConfirming(false)
    if (ok) setTyped(new Map())
  }
  const one = (s: ContsSku, patch: ContsPatch, said: string) => save(() => api.setContsSkus([s.code], null, patch), said)

  /** IR's own photo of a SKU: on the quotation, never sent to the ERP. */
  const photo = (s: ContsSku, file: File | null) => save(async () => {
    let at: string | null = null
    try { at = file && await upload(file) } catch (e) { return { ok: false as const, error: e instanceof Error ? e.message : 'The picture could not be uploaded. Try again.' } }
    return api.setContsSkus([s.code], null, { photo: at })
  }, file ? `${s.code} has a new photo.` : `The photo you added to ${s.code} is removed.`)

  async function saveItem(x: ContsOwnItem) {
    if (busy) return
    setBusy(true); setItemError('')
    try {
      const r = await api.saveContsOwn(x, item === 'new')
      if (!r.ok) { setItemError(r.error); return }
      setItem(null)
      // A new one is shown at once, whatever was being looked at.
      if (item === 'new') { setView('skus'); setQuery(r.data); show({ q: r.data, group: '', category: '', model: '', state: '' }); const o = await api.contsOverview(); if (o.ok) setOverview(o.data) }
      else await refresh()
      setNotice({ tone: 'ok', text: item === 'new' ? `${r.data} is added. Press Add under PHOTO to give it a picture.` : `${r.data} is saved.` })
    } catch {
      setItemError('Not saved. Check the connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  async function saveWords(s: ContsSku, words: { name: string | null; description: string | null }) {
    if (busy) return
    setBusy(true); setItemError('')
    try {
      const r = await api.setContsSkus([s.code], null, words)
      if (!r.ok) { setItemError(r.error); return }
      setWording(null)
      await refresh()
      setNotice({ tone: 'ok', text: `${s.code} is saved.` })
    } catch {
      setItemError('Not saved. Check the connection and try again.')
    } finally {
      setBusy(false)
    }
  }

  const pickedCount = allMatching ? page.total : picked.size
  async function bulk(patch: ContsPatch, what: string) {
    const ok = await save(() => api.setContsSkus(allMatching ? null : [...picked], allMatching ? filter : null, patch), n => `${plural(Number(n), 'SKU')} ${what}.`)
    if (ok) { setPicked(new Set()); setAllMatching(false); setCategory('') }
  }

  async function sync() {
    if (syncing !== null) return
    setSyncing(0)
    setNotice(null)
    try {
      const run = await api.startContsSync()
      if (!run.ok) throw new Error(run.error)
      let after: string | null = null, n = 0
      do {
        const r: Awaited<ReturnType<Api['syncContsPage']>> = await api.syncContsPage(run.data, after)
        if (!r.ok) throw new Error(r.error)
        n += r.data.count
        setSyncing(n)
        after = r.data.next
      } while (after)
      const done = await api.finishContsSync(run.data)
      if (!done.ok) throw new Error(done.error)
      await refresh()
      setNotice({ tone: 'ok', text: `${plural(done.data.total, 'SKU')} updated${done.data.gone ? `, ${done.data.gone.toLocaleString()} gone from the ERP` : ''}. Your switches, categories and prices were kept.` })
    } catch (e) {
      setNotice({ tone: 'error', text: e instanceof Error ? e.message : 'The update stopped. Press Update now.' })
    } finally {
      setSyncing(null)
    }
  }

  const locked = !canEdit || busy || syncing !== null
  const allShown = page.rows.length > 0 && page.rows.every(s => picked.has(s.code))
  const synced = overview.sync?.finishedAt
  const groups = overview.groups, under = (x: ContsSwitch, group = filter.group) => !group || !!x.groups?.includes(group)
  const categories = overview.categories.filter(x => under(x))
  const models = overview.models.filter(m => under(m) && (!filter.category || m.categories?.includes(filter.category)))
  // Categories: each ERP category, its sub-categories under it. A category IR made for SKUs with no ERP category stands at the end.
  const switches: SwitchRow[] = view === 'model' ? overview.models.filter(m => under(m)).map(m => ({ ...m, scope: 'model' })) : [
    ...groups.filter(g => !filter.group || g.key === filter.group).flatMap((g): SwitchRow[] => [{ ...g, scope: 'group' }, ...overview.categories.filter(x => under(x, g.key)).map(x => ({ ...x, scope: 'category' as const, group: g.key }))]),
    ...(filter.group ? [] : overview.categories.filter(x => !x.groups?.some(Boolean)).map(x => ({ ...x, scope: 'category' as const, group: '' }))),
  ]

  return (
    <>
      <FilterPanel>
        <ChipRow ariaLabel="IR SKU Master views">
          <Chip on={view === 'skus'} onClick={() => setView('skus')}>SKUs</Chip>
          <Chip on={view === 'category'} onClick={() => setView('category')}>Categories</Chip>
          <Chip on={view === 'model'} onClick={() => setView('model')}>Modular</Chip>
        </ChipRow>
        <ChipRow ariaLabel="ERP categories">
          <Chip on={!filter.group} onClick={() => show({ ...filter, group: '', category: '', model: '' })}>All</Chip>
          {groups.map(g => <Chip key={g.key} on={filter.group === g.key} onClick={() => show({ ...filter, group: g.key, category: '', model: '' })}>{g.key}</Chip>)}
        </ChipRow>
        {filter.group && view === 'skus' && categories.length ? (
          <div className={c.subChips}>
            <ChipRow ariaLabel={`${filter.group} sub-categories`}>
              <Chip on={!filter.category} onClick={() => show({ ...filter, category: '', model: '' })}>All {filter.group.toLowerCase()}</Chip>
              {categories.map(x => <Chip key={x.key} on={filter.category === x.key} onClick={() => show({ ...filter, category: x.key, model: '' })}>{x.key}</Chip>)}
            </ChipRow>
          </div>
        ) : null}
        {view === 'skus' ? (
          <Controls ruled>
            <SearchField value={query} onChange={setQuery} placeholder="Search code, name, category, model or supplier…" label="Search IR SKUs" />
            <SelectField label="Model" value={filter.model ?? ''} onChange={v => show({ ...filter, model: v })}
              options={[['', 'All models'], ...models.map(x => [x.key, x.name && x.name !== x.key ? `${x.key} · ${x.name}` : x.key] as const)]} />
            <SelectField label="Show" value={filter.state ?? ''} onChange={v => show({ ...filter, state: v as ContsState })} options={STATES} />
          </Controls>
        ) : null}
      </FilterPanel>

      <ActionRow count={overview.offered.toLocaleString()} rest={`on the quote · ${overview.total.toLocaleString()} SKUs from The Conts ERP${synced ? ` · updates every hour, last ${formatIntlDate(new Date(synced), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Kuala_Lumpur' })}` : ''}`}>
        {canEdit ? <button type="button" className={c.secondary} onClick={() => { setItemError(''); setItem('new') }} disabled={syncing !== null || busy}>Add item</button> : null}
        {canEdit ? (
          <button type="button" className={c.secondary} onClick={() => void sync()} disabled={syncing !== null || busy || !connected}>
            {syncing === null ? 'Update now' : `Updating… ${syncing.toLocaleString()}`}
          </button>
        ) : null}
      </ActionRow>
      {connected && overview.sync?.late ? <Notice tone="error">The hourly update has not come through for over 3 hours. New and changed SKUs may be missing. Press Update now.</Notice> : null}
      {!connected ? <Notice tone="error">The Conts ERP is not connected yet, so the list cannot update.</Notice> : null}
      {overview.unpriced?.length ? <Notice tone="error">{plural(overview.unpriced.length, 'item')} on the quote still {overview.unpriced.length === 1 ? 'needs' : 'need'} a selling price: {overview.unpriced.slice(0, 8).join(', ')}{overview.unpriced.length > 8 ? '…' : ''}.</Notice> : null}
      {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}

      {view !== 'skus' ? (
        <SwitchTable key={view} scope={view} rows={switches} locked={locked}
          onSwitch={(r, on) => void save(() => api.switchConts(r.scope, r.key, on), `${r.key} is ${on ? 'on' : 'off'}.`)}
          onOpen={r => { setView('skus'); setQuery(''); show({ q: '', state: '', group: r.scope === 'group' ? r.key : r.scope === 'category' ? r.group : filter.group, category: r.scope === 'category' ? r.key : '', model: r.scope === 'model' ? r.key : '' }) }} />
      ) : (
        <>
          {canEdit && pickedCount > 0 ? (
            <div className={c.bulk} role="group" aria-label="Change the picked SKUs">
              <strong>{plural(pickedCount, 'SKU')} picked</strong>
              {!allMatching && allShown && page.total > page.rows.length ? (
                <button type="button" className={c.cellLink} onClick={() => setAllMatching(true)}>Pick all {page.total.toLocaleString()} found</button>
              ) : null}
              <span className={c.footSpacer} />
              <button type="button" className={c.secondary} disabled={locked} onClick={() => void bulk({ on: true }, 'switched on')}>Turn on</button>
              <button type="button" className={c.secondary} disabled={locked} onClick={() => void bulk({ on: false }, 'switched off')}>Turn off</button>
              <input className={c.bulkInput} list="ir-sku-categories" value={category} maxLength={60} placeholder="Category…" aria-label="Category for the picked SKUs" onChange={e => setCategory(e.target.value)} />
              <button type="button" className={c.secondary} disabled={locked || !category.trim()} onClick={() => void bulk({ category: category.trim() }, `moved to ${category.trim()}`)}>Move</button>
              <button type="button" className={c.secondary} disabled={locked} onClick={() => void bulk({ category: null }, 'back in the ERP’s category')}>ERP category</button>
              <button type="button" className={c.cellLink} onClick={() => { setPicked(new Set()); setAllMatching(false) }}>Clear</button>
            </div>
          ) : null}
          <datalist id="ir-sku-categories">{overview.categories.map(x => <option key={x.key} value={x.key} />)}</datalist>

          <div className={c.tableCard} data-page="">
            <PageScrolledTable label="IR SKU Master table">
              <table className={c.table}>
                <thead>
                  <tr>
                    <th className={c.th} data-first=""><input type="checkbox" aria-label="Pick every SKU shown" disabled={!canEdit || !page.rows.length} checked={allMatching || allShown}
                      onChange={e => { setAllMatching(false); setPicked(e.target.checked ? new Set(page.rows.map(s => s.code)) : new Set()) }} /></th>
                    {['PHOTO', 'PRODUCT CODE', 'DESCRIPTION'].map(h => <th key={h} className={c.th}>{h}</th>)}
                    <th className={c.th} data-num="">SELLING PRICE (RM)</th>
                    {['IR CATEGORY', 'GROUP', 'SUB-CATEGORY', 'MAIN SUPPLIER', 'MODEL', 'UNIT'].map(h => <th key={h} className={c.th}>{h}</th>)}
                    <th className={c.th} data-last="">ON QUOTE</th>
                  </tr>
                </thead>
                <tbody>
                  {page.rows.map((s, i) => (
                    <tr key={s.code} className={c.row} data-stripe={i % 2 === 1 || undefined} data-dim={s.gone || !s.active || undefined}>
                      <td className={c.td} data-first=""><input type="checkbox" aria-label={`Pick ${s.code}`} disabled={!canEdit} checked={allMatching || picked.has(s.code)}
                        onChange={e => { const next = new Set(allMatching ? page.rows.map(x => x.code) : picked); if (e.target.checked) next.add(s.code); else next.delete(s.code); setAllMatching(false); setPicked(next) }} /></td>
                      <td className={c.td}>
                        <Photo sku={s} canEdit={canEdit} disabled={locked} onPick={file => void photo(s, file)} />
                      </td>
                      <td className={`${c.td} ${c.bold}`}>{s.code}{!s.own ? null : !s.erp_sku ? <CellChip tone="removing">NO ERP SKU</CellChip> : s.erp_sku_ok ? <CellChip>SO: {s.erp_sku}</CellChip> : <CellChip tone="removing">{s.erp_sku} NOT ACTIVE</CellChip>}{s.gone ? <CellChip tone="removing">GONE FROM ERP</CellChip> : !s.active ? <CellChip>INACTIVE</CellChip> : null}
                        {!s.own && canEdit ? <div className={c.ownRow}><button type="button" className={c.cellLink} aria-label={`Edit ${s.code}`} disabled={locked} onClick={() => { setItemError(''); setWording(s) }}>Edit</button></div> : null}
                        {s.own && canEdit ? <div className={c.ownRow}><button type="button" className={c.cellLink} aria-label={`Edit ${s.code}`} disabled={locked} onClick={() => { setItemError(''); setItem(s) }}>Edit</button><button type="button" className={c.cellLink} aria-label={`Delete ${s.code}`} disabled={locked} onClick={() => setDeleting(s)}>Delete</button></div> : null}</td>
                      <td className={`${c.td} ${c.wrap} ${c.skuName}`} data-wrap="">{s.name}{s.description && s.description !== s.name ? <div className={c.sub}>{s.description}</div> : null}{!s.own && s.own_name ? <div className={c.sub}>ERP name: {s.erp_name}</div> : null}</td>
                      <td className={c.td} data-num=""><Price sku={s} text={typed.get(s.code)?.text} disabled={locked} onType={text => typePrice(s, text)} /></td>
                      <td className={c.td}><Typed key={`${s.code}:${s.category}`} value={s.category} own={s.own_category !== null} list="ir-sku-categories" label={`IR category of ${s.code}`} disabled={locked}
                        reset="ERP category" onSave={v => one(s, { category: v || null }, v ? `${s.code} moved to ${v}.` : `${s.code} is back in the ERP’s category.`)} /></td>
                      <td className={c.td}>{s.erp_group || '—'}</td>
                      <td className={c.td}>{s.sub_category || '—'}</td>
                      <td className={`${c.td} ${c.wrap}`} data-wrap="">{s.main_supplier || '—'}</td>
                      <td className={c.td}>{s.model ? <span title={s.model_name || undefined}>{s.model}</span> : '—'}</td>
                      <td className={c.td}>{s.uom || '—'}</td>
                      <td className={c.td} data-last="">
                        <Switch on={s.is_on} label={`${s.code} on the quote`} disabled={locked} onChange={on => void one(s, { on }, `${s.code} is ${on ? 'on' : 'off'}.`)} />
                        {heldBack(s) ? <div className={c.sub}>{heldBack(s)}</div> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </PageScrolledTable>
            {page.rows.length === 0 ? <p className={c.empty}>{overview.total === 0 ? 'No SKUs yet. They come in with the next hourly update, or press Update now.' : 'No SKUs match these filters.'}</p> : null}
            <TableFoot shown={`${page.rows.length.toLocaleString()} of ${page.total.toLocaleString()} SKUs shown`}
              more={page.rows.length < page.total ? 'Show 50 more' : undefined} onMore={() => void read(filter, page.rows.length + 50)}
              note="Type the selling price here. A SKU with none typed follows the ERP's selling price; with neither it is not offered on the quote." />
          </div>
        </>
      )}
      {changes.length ? (
        <div className={`${c.bulk} ${c.priceBar}`} role="group" aria-label="Prices not saved yet">
          <strong>{plural(changes.length, 'price')} not saved yet</strong>
          <span className={c.footSpacer} />
          <EditingButtons cancelLabel="Discard" onCancel={() => { setTyped(new Map()); setNotice(null) }} saveLabel="Check and save" onSave={review} changes={changes.length} saving={locked} pending={false} />
        </div>
      ) : null}
      {item ? <OwnItemWindow key={item === 'new' ? 'new' : item.code} sku={item === 'new' ? null : item} categories={overview.categories.filter(x => x.groups?.includes('Price list')).map(x => x.key)}
        busy={busy} error={itemError} onClose={() => setItem(null)} onSave={x => void saveItem(x)} /> : null}
      {wording ? <SkuWordsWindow key={wording.code} sku={wording} busy={busy} error={itemError} onClose={() => setWording(null)} onSave={words => void saveWords(wording, words)} /> : null}
      <FloatingWindow open={deleting !== null} layer="combo" labelledBy={deleteId} onDismiss={() => { if (!busy) setDeleting(null) }}>
        {deleting ? (
          <>
            <div className={c.winHead}><h2 id={deleteId} className={c.confirmTitle}>Delete {deleting.code}?</h2></div>
            <div className={c.winBody}><p className={c.note}>{deleting.name}, its price and photo go for good. Quotations already saved keep the item.</p></div>
            <div className={c.winFoot}><div className={c.winFootRow}><span className={c.footSpacer} />
              <EditingButtons cancelLabel="Keep it" onCancel={() => setDeleting(null)} saveLabel="Delete" changes={1} saving={busy}
                onSave={() => { const { code } = deleting; void save(() => api.removeContsOwn(code), `${code} is deleted.`).then(() => setDeleting(null)) }} />
            </div></div>
          </>
        ) : null}
      </FloatingWindow>
      <FloatingWindow open={confirming} layer="combo" labelledBy={titleId} onDismiss={() => { if (!busy) setConfirming(false) }}>
        {confirming ? (
          <>
            <div className={c.winHead}><h2 id={titleId} className={c.confirmTitle}>Save {plural(changes.length, 'price')}?</h2></div>
            <div className={c.winBody}>
              <p className={c.note}>Prices in RM. IR quotes use them as soon as they are saved.</p>
              <table className={c.table}>
                <thead><tr><th className={c.th}>PRODUCT CODE</th><th className={c.th}>DESCRIPTION</th><th className={c.th} data-num="">NOW</th><th className={c.th} data-num="">NEW</th></tr></thead>
                <tbody>{changes.map(({ sku, price }) => (
                  <tr key={sku.code} className={c.row}>
                    <td className={`${c.td} ${c.bold}`}>{sku.code}</td><td className={`${c.td} ${c.wrap}`} data-wrap="">{sku.name}</td>
                    <td className={c.td} data-num="">{money(sku.price)}</td>
                    <td className={`${c.td} ${c.bold}`} data-num="">{money(price ?? sku.erp_price)}{price === null ? <div className={c.sub}>{sku.erp_price === null ? 'No price, so not on the quote' : 'Follows the ERP'}</div> : null}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <div className={c.winFoot}><div className={c.winFootRow}><span className={c.footSpacer} />
              <EditingButtons cancelLabel="Go back" onCancel={() => setConfirming(false)} saveLabel="Confirm and save" onSave={() => void savePrices()} changes={changes.length} saving={busy} />
            </div></div>
          </>
        ) : null}
      </FloatingWindow>
    </>
  )
}

export function Switch({ on, label, disabled, onChange }: { on: boolean; label: string; disabled: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className={c.switchOnly} disabled={disabled} onClick={() => onChange(!on)}>
      <span className={c.track} aria-hidden="true"><span className={c.knob} /></span>
    </button>
  )
}

/** The photo a quotation prints. Pressing it picks another from the computer or phone; Remove goes back to the ERP's. */
function Photo({ sku, canEdit, disabled, onPick }: { sku: ContsSku; canEdit: boolean; disabled: boolean; onPick: (file: File | null) => void }) {
  // eslint-disable-next-line @next/next/no-img-element -- the ERP's own thumbnail or one already shrunk
  const shown = sku.photo_url ? <img src={sku.photo_url} alt="" loading="lazy" className={c.skuPhoto} /> : <span className={c.skuPhoto} aria-hidden="true" />
  if (!canEdit) return shown
  return (
    <span className={c.typed}>
      <label className={c.photoPick} data-disabled={disabled || undefined}>
        {shown}
        <span className={c.cellLink}>{sku.photo_url ? 'Change' : 'Add'}</span>
        <input type="file" accept="image/jpeg,image/png,image/webp" className={c.photoInput} disabled={disabled} aria-label={`Photo of ${sku.code}`}
          onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) onPick(file) }} />
      </label>
      {sku.own_photo && !disabled ? <button type="button" className={c.cellLink} aria-label={`Remove the photo of ${sku.code}`} onClick={() => onPick(null)}>Remove</button> : null}
    </span>
  )
}

/** The selling price: what is typed waits for Check and save. Escape or Undo puts it back. */
function Price({ sku, text, disabled, onType }: { sku: ContsSku; text: string | undefined; disabled: boolean; onType: (text: string | null) => void }) {
  const now = sku.price === null ? '' : money(sku.price), label = `Selling price of ${sku.code}`
  const price = text === undefined ? undefined : typedPrice(text), reset = sku.erp_price === null ? 'Remove' : 'Use ERP price'
  return (
    <span className={c.typed}>
      <input className={c.cellInput} value={text ?? now} inputMode="decimal" maxLength={14} aria-label={label} disabled={disabled} data-edited={sku.own_price !== null || text !== undefined || undefined}
        aria-invalid={(text !== undefined && price === undefined) || undefined} placeholder="No price"
        onChange={e => onType(e.target.value)} onBlur={() => { if (text !== undefined && price !== undefined && price === (price === null ? sku.own_price : sku.price)) onType(null) }}
        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') onType(null) }} />
      {disabled ? null : text !== undefined ? <button type="button" className={c.cellLink} aria-label={`${label}: undo`} onClick={() => onType(null)}>Undo</button>
        : sku.own_price !== null ? <button type="button" className={c.cellLink} aria-label={`${label}: ${reset.toLowerCase()}`} onClick={() => onType('')}>{reset}</button>
        : sku.erp_price !== null ? <span className={c.sub}>From the ERP</span> : null}
    </span>
  )
}

/** A cell typed in place: Enter or leaving it saves, Escape puts it back. `own` = IR's, not the ERP's: it can be given back. */
function Typed({ value, own, list, label, disabled, reset, onSave }: {
  value: string; own: boolean; list?: string; label: string; disabled: boolean; reset: string
  onSave: (v: string) => Promise<boolean>
}) {
  const [text, setText] = useState(value)
  const escaped = useRef(false)
  async function commit() {
    if (escaped.current) { escaped.current = false; return }
    if (text.trim() === value) return
    if (!(await onSave(text.trim()))) setText(value)
  }
  return (
    <span className={c.typed}>
      <input className={`${c.cellInput} ${c.textInput}`} value={text} list={list} maxLength={60} aria-label={label} disabled={disabled}
        data-edited={own || undefined} onChange={e => setText(e.target.value)} onBlur={() => void commit()}
        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { escaped.current = true; setText(value); e.currentTarget.blur() } }} />
      {own && !disabled ? <button type="button" className={c.cellLink} aria-label={`${label}: ${reset}`} onClick={() => void onSave('')}>{reset}</button> : null}
    </span>
  )
}

type SwitchRow = ContsSwitch & { scope: 'group' | 'category' | 'model'; /** The ERP category a sub-category is listed under. */ group?: string }

function SwitchTable({ scope, rows, locked, onSwitch, onOpen }: {
  scope: 'category' | 'model'; rows: SwitchRow[]; locked: boolean; onSwitch: (row: SwitchRow, on: boolean) => void; onOpen: (row: SwitchRow) => void
}) {
  const [q, setQ] = useState('')
  const [limit, setLimit] = useState(100)
  const found = rows.filter(r => `${r.key} ${r.name ?? ''} ${r.group ?? ''} ${(r.categories ?? []).join(' ')}`.toLowerCase().includes(q.trim().toLowerCase()))
  const word = scope === 'category' ? 'category' : 'model'
  return (
    <>
      <FilterPanel><Controls ruled={false}><SearchField value={q} onChange={v => { setQ(v); setLimit(100) }} placeholder={`Search a ${word}…`} label={`Search a ${word}`} /></Controls></FilterPanel>
      <div className={c.tableCard} data-page="">
        <PageScrolledTable label={scope === 'category' ? 'Categories' : 'Models'}>
          <table className={c.table}>
            <thead><tr>
              <th className={c.th} data-first="">{word.toUpperCase()}</th>
              {scope === 'model' ? <th className={c.th}>CATEGORY</th> : null}
              <th className={c.th} data-num="">SKUS ON QUOTE</th><th className={c.th} data-last="">ON / OFF</th>
            </tr></thead>
            <tbody>
              {found.slice(0, limit).map((r, i) => (
                <tr key={`${r.scope}:${r.group ?? ''}:${r.key}`} className={c.row} data-stripe={(scope === 'category' ? r.scope === 'group' : i % 2 === 1) || undefined} data-dim={!r.on || undefined}>
                  <td className={r.scope === 'category' ? `${c.td} ${c.under}` : `${c.td} ${c.bold}`} data-first=""><button type="button" className={c.cellLink} onClick={() => onOpen(r)}>{r.key}</button>{r.name && r.name !== r.key ? <div className={c.sub}>{r.name}</div> : null}</td>
                  {scope === 'model' ? <td className={c.td}>{(r.categories ?? []).join(', ')}</td> : null}
                  <td className={c.td} data-num="">{`${r.offered.toLocaleString()} of ${r.skus.toLocaleString()} on quote`}</td>
                  <td className={c.td} data-last=""><Switch on={r.on} label={`${r.key} on the quote`} disabled={locked} onChange={on => onSwitch(r, on)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </PageScrolledTable>
        {found.length === 0 ? <p className={c.empty}>{rows.length ? `No ${word} matches.` : 'Nothing synced yet.'}</p> : null}
        <TableFoot shown={`${Math.min(limit, found.length).toLocaleString()} of ${found.length.toLocaleString()} shown`} more={limit < found.length ? 'Show 100 more' : undefined} onMore={() => setLimit(n => n + 100)}
          note={`Off hides every SKU in the ${word}. Each SKU keeps its own switch for when it is on again.`} />
      </div>
    </>
  )
}
