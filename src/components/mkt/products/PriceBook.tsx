'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { archiveMktQuote, deleteMktQuote, duplicateMktQuote, saveMktQuote } from '@/lib/marketing/quote-actions'
import type { CatalogItem, ItemColumn, ListPrefs } from '@/lib/marketing/catalog'
import { BUILDER_TABS } from '@/lib/marketing/nav'
import type { ProductBook } from '@/lib/marketing/products'
import { coreOf, quoteTotals, rm, type Quote, type QuoteBook } from '@/lib/marketing/quotes'
import f from '../frame/frame.module.css'
import MvPage from '../frame/Page'
import AssignTasks from './AssignTasks'
import CatalogTab from './CatalogTab'
import QuoteEditor from './QuoteEditor'
import QuoteList from './QuoteList'
import pb from './products.module.css'
import qs from './quotes.module.css'

// Behind the dots of Builder › Product (Marketing View v2, 2026-12-27 — note 20: hidden, nothing deleted): 📋 Price list, the
// single items with their cost and margin, and 📄 Quotations (docs/design_handoff_product_builder/), as they were. A quotation
// takes its items from the price list — one typed into it is added there — and its packages from what Builder has saved with a
// price; an accepted one asks for its work to be assigned (a toast-card, the bell, a banner). The address says where (`?tab=`,
// `?q=`), replaced, never pushed.

export type BookTab = 'catalog' | 'quotes'
const PAGE = '/marketing/products'

export default function PriceBook({ initialProducts, initialQuotes, tab: firstTab, quote, assign }: {
  initialProducts: ProductBook
  initialQuotes: QuoteBook
  tab: BookTab
  quote: string | null
  assign: boolean
}) {
  const router = useRouter()
  const [tab, setTab] = useState<BookTab>(firstTab)
  const [products, setProducts] = useState<ProductBook>(initialProducts)
  const [qbook, setQbook] = useState<QuoteBook>(initialQuotes)
  const [quoteId, setQuoteId] = useState<string | null>(quote && initialQuotes.quotes.some(q => q.id === quote) ? quote : null)
  const [assignFor, setAssignFor] = useState<string | null>(assign && quote ? quote : null)
  const [popup, setPopup] = useState<{ quote: string; title: string; meta: string } | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const popTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const scroller = useRef<HTMLDivElement>(null)

  const flash = useCallback((words: string) => {
    setToast(words)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 2600)
  }, [])
  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current)
    if (popTimer.current) clearTimeout(popTimer.current)
  }, [])

  // The address follows: the tab, the quotation open — written in place (`history.replaceState`), never through the router: a
  // router navigation renders the page again on the server, which cuts off a save still on its way and leaves the router a
  // five-minute copy of the page with the lists as they were (2026-11-13, the user: "product list 加了东西后没得储存").
  useEffect(() => {
    const next = `${PAGE}?${new URLSearchParams({ tab, ...(tab === 'quotes' && quoteId ? { q: quoteId } : {}) })}`
    if (`${window.location.pathname}${window.location.search}` !== next) window.history.replaceState(window.history.state, '', next)
  }, [tab, quoteId])

  const scrollTop = () => scroller.current?.scrollTo?.({ top: 0 })
  const go = (t: BookTab) => {
    setTab(t)
    scrollTop()
  }

  const setItems = useCallback((fn: (items: CatalogItem[]) => CatalogItem[]) => setQbook(b => ({ ...b, items: fn(b.items) })), [])
  const setColumns = useCallback((fn: (columns: ItemColumn[]) => ItemColumn[]) => setQbook(b => ({ ...b, columns: fn(b.columns) })), [])
  const setPrefs = useCallback((fn: (prefs: ListPrefs) => ListPrefs) => setQbook(b => ({ ...b, prefs: fn(b.prefs) })), [])
  // A quotation as the editor has it — its tasks, once assigned (here, in the window), are never taken back by it.
  const setQuote = useCallback((q: Quote) => setQbook(b => ({
    ...b, quotes: b.quotes.map(x => (x.id === q.id ? { ...q, tasks: q.tasks ?? x.tasks, assignedOn: q.assignedOn ?? x.assignedOn } : x)),
  })), [])

  const newQuote = async () => {
    if (busy) return
    setBusy(true)
    try {
      const r = await saveMktQuote(null, null, {})
      if (!r.ok) return flash(r.reason)
      setQbook(b => ({ ...b, quotes: [r.quote, ...b.quotes.filter(x => x.id !== r.quote.id)] }))
      setQuoteId(r.quote.id)
      scrollTop()
    } finally {
      setBusy(false)
    }
  }

  const duplicateQuote = async (q: Quote) => {
    const r = await duplicateMktQuote(q.id)
    if (!r.ok) return flash(r.reason)
    setQbook(b => ({ ...b, quotes: [r.quote, ...b.quotes] }))
    setQuoteId(r.quote.id)
    scrollTop()
    flash(`Duplicated ${q.no}`)
  }

  /** A draft deleted (2026-11-14 — "只有 Draft 能删"): off the list, back to the list when it was open. */
  const deleteQuote = async (q: Quote, rev: number) => {
    if (busy) return
    setBusy(true)
    try {
      const r = await deleteMktQuote(q.id, rev)
      if (!r.ok) return flash(r.reason)
      setQbook(b => ({ ...b, quotes: b.quotes.filter(x => x.id !== q.id) }))
      setQuoteId(cur => (cur === q.id ? null : cur))
      flash(`Deleted ${q.no}`)
    } finally {
      setBusy(false)
    }
  }

  /** Archived (v2 §6, any status): off the list — nothing else changes; or back on it. */
  const archiveQuote = async (q: Quote, on: boolean) => {
    const r = await archiveMktQuote(q.id, on)
    if (!r.ok) return flash(r.reason)
    setQbook(b => ({ ...b, quotes: b.quotes.map(x => (x.id === q.id ? { ...x, archivedAt: r.quote.archivedAt } : x)) }))
    flash(on ? `Archived ${q.no}` : `${q.no} is back on the list`)
  }

  const clientName = (q: Quote) => (q.other ? q.client.trim() : qbook.clients.find(c => c.id === q.sub)?.name ?? '')
  const taskCount = (q: Quote) => q.lines.reduce((n, l) => n + (l.kind === 'item' ? 1 : l.items.filter(it => it.qty > 0).length), 0)

  const accepted = (q: Quote) => {
    setQuote(q)
    const name = clientName(q) || 'The client'
    const n = taskCount(q)
    setPopup({
      quote: q.id,
      title: `${name} confirmed ${q.no}`,
      meta: `${rm(quoteTotals(coreOf(q, name)).total)} · ${n} task${n === 1 ? '' : 's'} ready to assign. Due dates come from each item’s est. days.`,
    })
    if (popTimer.current) clearTimeout(popTimer.current)
    popTimer.current = setTimeout(() => setPopup(p => (p?.quote === q.id ? null : p)), 9000)
    // The bell's count is the shell's: it reads it again.
    window.dispatchEvent(new Event('mkt:shell-reload'))
  }

  const openQuote = quoteId ? qbook.quotes.find(q => q.id === quoteId) ?? null : null
  const assignQuote = assignFor ? qbook.quotes.find(q => q.id === assignFor) ?? null : null
  const tabs: [BookTab, string, string, number][] = [
    ['catalog', '📋', 'Price list', qbook.items.length],
    ['quotes', '📄', 'Quotations', qbook.quotes.filter(q => !q.archivedAt).length],
  ]

  return (
    <MvPage title="Builder" tabs={BUILDER_TABS.map(t => ({ ...t, on: t.href === PAGE }))} back={{ href: PAGE, label: 'all products' }} plus={null} scroller={scroller}>
      {/* The older look's own tokens, wherever the page is drawn (2026-11-13: outside MktShell every rgb(var(--mk-…)) was empty). */}
      <div className={`mkt-shell ${f.sheet} ${pb.page} ${qs.behind}`}>
        <div className={qs.appTabs} role="tablist" aria-label="Price list and quotations">
          {tabs.map(([k, emoji, label, n]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={`${qs.appTab}${tab === k ? ` ${qs.appTabOn}` : ''}`} onClick={() => go(k)}>
              <span aria-hidden="true">{emoji}</span>
              <span className={qs.lbl} data-t={label}>{label}</span>
              <span className={qs.n}>{n}</span>
            </button>
          ))}
        </div>

        <div className={qs.body}>
          {tab === 'catalog' ? (
            <CatalogTab
              items={qbook.items}
              setItems={setItems}
              columns={qbook.columns}
              setColumns={setColumns}
              prefs={qbook.prefs}
              setPrefs={setPrefs}
              products={products.products}
              quotes={qbook.quotes}
              workflows={products.workflows}
              onRenamed={(p, b) => {
                if (p) setProducts(p)
                if (b) setQbook(cur => ({ ...b, items: cur.items, columns: cur.columns }))
              }}
              flash={flash}
            />
          ) : openQuote ? (
            <QuoteEditor
              key={openQuote.id}
              quote={openQuote}
              setQuote={setQuote}
              book={qbook}
              setItems={setItems}
              people={qbook.people}
              unpublished={products.products.filter(p => !qbook.packages.some(k => k.id === p.id)).map(p => ({ id: p.id, code: p.code, name: p.name }))}
              onOpenProduct={id => router.push(`${PAGE}?p=${id}`)}
              onBack={() => { setQuoteId(null); scrollTop() }}
              onDuplicate={q => void duplicateQuote(q)}
              onDelete={(q, rev) => void deleteQuote(q, rev)}
              onAccepted={accepted}
              onAssign={() => setAssignFor(openQuote.id)}
              flash={flash}
            />
          ) : (
            <QuoteList book={qbook} busy={busy} onOpen={id => { setQuoteId(id); scrollTop() }} onNew={() => void newQuote()}
              onDelete={q => void deleteQuote(q, q.rev)} onDuplicate={q => void duplicateQuote(q)} onArchive={(q, on) => void archiveQuote(q, on)}
              onAssign={q => setAssignFor(q.id)} />
          )}
        </div>

        {popup ? (
          <div className={qs.popup} role="status">
            <span className={qs.okTile} aria-hidden="true">✅</span>
            <div className={qs.popBody}>
              <span className={qs.popTitle}>{popup.title}</span>
              <span className={qs.popMeta}>{popup.meta}</span>
              <div className={qs.popBtns}>
                <button type="button" className={qs.popGo} onClick={() => { setAssignFor(popup.quote); setQuoteId(popup.quote); setTab('quotes'); setPopup(null) }}>Assign tasks</button>
                <button type="button" className={qs.popLater} onClick={() => setPopup(null)}>Later</button>
              </div>
            </div>
          </div>
        ) : null}

        {assignQuote ? (
          <AssignTasks
            quote={assignQuote}
            book={qbook}
            clientName={clientName(assignQuote)}
            today={qbook.today}
            onClose={() => setAssignFor(null)}
            onDone={q => {
              setQuote(q)
              setAssignFor(null)
              window.dispatchEvent(new Event('mkt:shell-reload'))
            }}
            flash={flash}
          />
        ) : null}

        {toast ? <div className={pb.toast} role="status">{toast}</div> : null}
      </div>
    </MvPage>
  )
}
