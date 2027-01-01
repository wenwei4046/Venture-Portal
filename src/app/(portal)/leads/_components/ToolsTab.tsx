'use client'

import { useState, useTransition } from 'react'
import { LeadIcon, type LeadIconName } from '@/components/layout/lead-icons'
import { fileRoute } from '@/lib/storage/browser'
import { tryTool } from '@/lib/leads/tool-actions'
import { TOOLS, type Answer, type Field, type Media, type Source, type Table, type ToolId } from '@/lib/leads/lookups/list'
import type { AgentSettings } from '@/lib/leads/agent'
import type { Part } from '@/lib/leads/turn/versions'
import { ChecksPane, GapsPane, PaneHead, PhotosPane, SpendPane, VersionsPane, when, type Book } from './RepliesPanes'
import a from './agent.module.css'
import s from './tools.module.css'

/**
 * Lead View › AI Agent › Tools (2027-01-02, PR 3 of the agent's plan): the six things the AI looks up for this brand — where each reads
 * and when that last changed, a switch each (saved with the rest of the page), and the same look-up by hand: what it answers here is,
 * word for word, what the AI reads. None of them can change anything. Under them, how a reply is made of it (RepliesPanes, PR 4).
 */

const ICON: Record<ToolId, LeadIconName> = { search_products: 'search', get_product: 'sofa', get_product_media: 'image', get_promotions: 'gift', get_campaigns: 'megaphone', get_store_info: 'store' }
type Given = Record<string, string>
const PANES = [{ id: 'checks', name: 'Checks', icon: 'shield-check' }, { id: 'photos', name: 'Customers’ photos', icon: 'camera' }, { id: 'spend', name: 'Spending', icon: 'wallet' }, { id: 'gaps', name: 'Missing info', icon: 'list-checks' }, { id: 'versions', name: 'Versions', icon: 'history' }] as const
type Pane = (typeof PANES)[number]['id']

export default function ToolsTab({ brandId, brandName, reads, book, settings, canManage, onSettings, onBring, onOpen }: {
  brandId: string
  brandName: string
  /** null: it could not be read, or not by this person. */
  reads: Record<ToolId, Source[]> | null
  /** What the AI's replies left behind: null as above. */
  book: Book | null
  settings: AgentSettings
  canManage: boolean
  onSettings: (o: Partial<AgentSettings>) => void
  onBring: (part: Part, body: unknown) => void
  /** One of the second half is opened: what the Test chat added since is read. */
  onOpen: () => void
}) {
  const [at, setAt] = useState<ToolId | Pane>('search_products')
  const { toolsOff } = settings, over = book?.spend.stop
  return (
    <div className={a.split}>
      <div className={`${a.nav} ${s.nav}`}>
        <span className={s.group}>Look-ups</span>
        {TOOLS.map(x => (
          <button key={x.id} type="button" className={a.navBtn} aria-current={x.id === at} onClick={() => setAt(x.id)}>
            <LeadIcon name={ICON[x.id]} size={15} /><span className={a.navL}>{x.name}</span>{toolsOff.includes(x.id) ? <span className={a.navN}>Off</span> : null}
          </button>
        ))}
        <span className={s.group}>Replies</span>
        {PANES.map(x => (
          <button key={x.id} type="button" className={a.navBtn} aria-current={x.id === at} onClick={() => { setAt(x.id); onOpen() }}>
            <LeadIcon name={x.icon} size={15} /><span className={a.navL}>{x.name}</span>
            {(x.id === 'checks' && !settings.lookUp) || (x.id === 'photos' && !settings.photos) ? <span className={a.navN}>Off</span> : x.id === 'spend' && over ? <span className={a.navN} data-rust="">Stopped</span> : x.id === 'gaps' && book?.lists.gaps.length ? <span className={a.navN}>{book.lists.gaps.length}</span> : null}
          </button>
        ))}
      </div>
      <div className={`${a.col} ${s.col}`}>
        {at === 'checks' ? <ChecksPane on={settings.lookUp} disabled={!canManage} book={book} onSwitch={lookUp => onSettings({ lookUp })} />
          : at === 'photos' ? <PhotosPane on={settings.photos} disabled={!canManage} onSwitch={photos => onSettings({ photos })} />
            : at === 'spend' ? <SpendPane max={settings.spend} disabled={!canManage} book={book} onMax={spend => onSettings({ spend })} />
              : at === 'gaps' ? <GapsPane key={brandId} brandId={brandId} brandName={brandName} disabled={!canManage} book={book} />
                : at === 'versions' ? <VersionsPane key={brandId} brandId={brandId} disabled={!canManage} book={book} onBring={onBring} />
                  : <LookUp key={at} id={at} brandId={brandId} brandName={brandName} reads={reads} on={!toolsOff.includes(at)} infoOff={settings.infoOff} canManage={canManage} onSwitch={on => onSettings({ toolsOff: on ? toolsOff.filter(x => x !== at) : [...toolsOff, at] })} />}
      </div>
    </div>
  )
}

/** One of the six. */
function LookUp({ id, brandId, brandName, reads, on, infoOff, canManage, onSwitch }: { id: ToolId; brandId: string; brandName: string; reads: Record<ToolId, Source[]> | null; on: boolean; infoOff: string[]; canManage: boolean; onSwitch: (on: boolean) => void }) {
  const t = TOOLS.find(x => x.id === id)!
  return (
    <>
      <PaneHead icon={ICON[id]} title={t.name}>
        <span className={s.wait} title="Replies and drafts in the Inbox do not use the look-ups yet.">Test chat only</span>
        <button type="button" role="switch" aria-checked={on} aria-label={`${t.name} for ${brandName}`} className={a.tog} disabled={!canManage} onClick={() => onSwitch(!on)} />
      </PaneHead>
      <p className={s.does}>{t.does}</p>
      {reads ? (
        <div className={s.reads}>
          {reads[id].map(r => <div key={r.from} className={s.read}><span>{r.from}</span><span>{r.has}</span><span>{r.at ? `Changed ${when(r.at)}` : ''}</span></div>)}
        </div>
      ) : <p className={s.none}>What it reads could not be opened. It needs Lead View · Create or Manage.</p>}
      <Look key={`${brandId} ${id}`} id={id} brandId={brandId} infoOff={infoOff} can={canManage && !!reads} />
    </>
  )
}

/** The same look-up by hand. */
function Look({ id, brandId, infoOff, can }: { id: ToolId; brandId: string; infoOff: string[]; can: boolean }) {
  const fields = Object.entries(TOOLS.find(t => t.id === id)!.fields)
  const [given, setGiven] = useState<Given>({})
  const [got, setGot] = useState<{ answer: Answer; ms: number } | null>(null)
  const [why, setWhy] = useState('')
  const [busy, start] = useTransition()
  const go = () => start(async () => {
    const input = Object.fromEntries(fields.map(([k, f]) => [k, f.type === 'integer' ? Number(given[k] || 0) : given[k] ?? ('enum' in f && f.enum ? f.enum[0] : '')]))
    const r = await tryTool(brandId, id, input, infoOff)
    setWhy(r.ok ? '' : r.reason)
    setGot(r.ok ? r.data : null)
  })
  return (
    <>
      <form className={s.ask} onSubmit={e => { e.preventDefault(); if (can && !busy) go() }}>
        {fields.map(([k, f]) => <Ask key={k} f={f} value={given[k] ?? ''} disabled={!can} onChange={v => setGiven(g => ({ ...g, [k]: v }))} />)}
        <button type="submit" className={`${a.dark} ${s.go}`} disabled={!can || busy}><LeadIcon name="search" size={14} />{busy ? 'Looking…' : 'Look it up'}</button>
      </form>
      {why ? <p className={s.why} role="alert">{why}</p> : null}
      {got ? <Sheet got={got} busy={busy} /> : null}
    </>
  )
}

function Ask({ f, value, disabled, onChange }: { f: Field; value: string; disabled: boolean; onChange: (v: string) => void }) {
  const all = 'enum' in f && f.enum ? f.enum : null, word = (v: string) => v.charAt(0).toUpperCase() + v.slice(1)
  return (
    <label className={s.field}>
      <span>{f.label}</span>
      {all
        ? <select className={`${a.input} ${s.pick}`} value={value || all[0]} disabled={disabled} onChange={e => onChange(e.target.value)}>{all.map(v => <option key={v} value={v}>{word(v)}</option>)}</select>
        : <input className={a.input} value={value} disabled={disabled} placeholder={f.eg} maxLength={120} inputMode={f.type === 'integer' ? 'numeric' : undefined} onChange={e => onChange(f.type === 'integer' ? e.target.value.replace(/\D/g, '').slice(0, 6) : e.target.value)} />}
    </label>
  )
}

const IS: Record<Answer['is'], string> = { found: 'Found', none: 'Nothing like it', off: 'No longer sold', unknown: 'Not in the system' }
/** An answer, as the AI reads it. */
export function Sheet({ got: { answer, ms }, busy }: { got: { answer: Answer; ms: number }; busy?: boolean }) {
  return (
    <section className={s.sheet} aria-label="What it answers" aria-busy={busy || undefined}>
      <header className={s.top}><span className={s.is} data-is={answer.is}>{IS[answer.is]}</span><span>The AI reads exactly this</span><span>{ms < 1 ? 'under 1 ms' : `${ms} ms`}</span></header>
      {answer.parts.map((p, i) => (
        <div key={i} className={s.part}>
          <h4>{p.title}</h4>
          {p.lines?.length ? <ul>{p.lines.map((l, n) => <li key={n}>{l}</li>)}</ul> : null}
          {p.table ? <Grid t={p.table} /> : null}
          {p.media?.length ? <div className={s.shots}>{p.media.map(m => <Shot key={m.id} m={m} />)}</div> : null}
        </div>
      ))}
      {answer.rules.length ? <div className={s.part} data-soft=""><h4>What the AI must keep to</h4><ul>{answer.rules.map((r, n) => <li key={n}>{r}</li>)}</ul></div> : null}
      {answer.missing.length ? <div className={s.part} data-gap=""><h4>Missing</h4><ul>{answer.missing.map(m => <li key={`${m.what} ${m.about}`}>{m.what[0].toUpperCase()}{m.what.slice(1)}: {m.about}</li>)}</ul></div> : null}
    </section>
  )
}
function Grid({ t }: { t: Table }) {
  const money = (i: number) => (t.rm !== undefined && i >= t.rm) || undefined
  return (
    <div className={s.scroll}>
      <table className={s.grid}>
        <thead><tr>{t.head.map((h, i) => <th key={i} data-rm={money(i)}>{h}</th>)}</tr></thead>
        <tbody>{t.rows.map((r, n) => <tr key={n}>{r.map((c, i) => <td key={i} data-rm={money(i)}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  )
}
/** A file the AI may send, as it is. */
export function Shot({ m }: { m: Media }) {
  const [shut, setShut] = useState(false)
  const src = m.path ? fileRoute('marketing', m.path) : m.url
  return (
    <figure className={s.shot}>
      {!src || shut ? <div className={s.shut}>Your account cannot open this file</div>
        : m.kind === 'video' ? <video src={src} controls preload="metadata" onError={() => setShut(true)} />
          // eslint-disable-next-line @next/next/no-img-element -- a signed file, drawn as it is sent
          : <img src={src} alt={m.shows} loading="lazy" onError={() => setShut(true)} />}
      <figcaption><b>{m.id}</b>{m.shows}</figcaption>
    </figure>
  )
}
