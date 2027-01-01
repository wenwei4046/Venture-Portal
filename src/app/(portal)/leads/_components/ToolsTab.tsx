'use client'

import { useState, useTransition } from 'react'
import { LeadIcon, type LeadIconName } from '@/components/layout/lead-icons'
import { fileRoute } from '@/lib/storage/browser'
import { tryTool } from '@/lib/leads/tool-actions'
import { TOOLS, type Answer, type Field, type Media, type Source, type Table, type ToolId } from '@/lib/leads/lookups/list'
import a from './agent.module.css'
import s from './tools.module.css'

/**
 * Lead View › AI Agent › Tools (2027-01-02, PR 3 of the agent's plan): the six things the AI looks up for this brand — where each reads
 * and when that last changed, a switch each (saved with the rest of the page), and the same look-up by hand: what it answers here is,
 * word for word, what the AI will read. None of them can change anything.
 */

const ICON: Record<ToolId, LeadIconName> = { search_products: 'search', get_product: 'sofa', get_product_media: 'image', get_promotions: 'gift', get_campaigns: 'megaphone', get_store_info: 'store' }
type Given = Record<string, string>
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** "1 Jan, 20:50", the office's clock. */
function when(at: string): string {
  const d = new Date(Date.parse(at) + 8 * 3600_000)
  return Number.isNaN(d.getTime()) ? '' : `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}, ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`
}

export default function ToolsTab({ brandId, brandName, reads, toolsOff, infoOff, canManage, onSwitch }: {
  brandId: string
  brandName: string
  /** null: it could not be read, or not by this person. */
  reads: Record<ToolId, Source[]> | null
  toolsOff: string[]
  infoOff: string[]
  canManage: boolean
  onSwitch: (id: ToolId, on: boolean) => void
}) {
  const [id, setId] = useState<ToolId>('search_products')
  const t = TOOLS.find(x => x.id === id)!, on = !toolsOff.includes(id)
  return (
    <div className={a.split}>
      <div className={`${a.nav} ${s.nav}`}>
        {TOOLS.map(x => (
          <button key={x.id} type="button" className={a.navBtn} aria-current={x.id === id} onClick={() => setId(x.id)}>
            <LeadIcon name={ICON[x.id]} size={15} /><span className={a.navL}>{x.name}</span>{toolsOff.includes(x.id) ? <span className={a.navN}>Off</span> : null}
          </button>
        ))}
      </div>
      <div className={`${a.col} ${s.col}`}>
        <div className={a.head}>
          <span className={a.ico}><LeadIcon name={ICON[id]} size={14} /></span><span className={a.h}>{t.name}</span>
          <span className={s.wait} title="The Test chat answers with these in the next step. Until then, look things up here.">Not in replies yet</span>
          <button type="button" role="switch" aria-checked={on} aria-label={`${t.name} for ${brandName}`} className={a.tog} disabled={!canManage} onClick={() => onSwitch(id, !on)} />
        </div>
        <p className={s.does}>{t.does}</p>
        {reads ? (
          <div className={s.reads}>
            {reads[id].map(r => <div key={r.from} className={s.read}><span>{r.from}</span><span>{r.has}</span><span>{r.at ? `Changed ${when(r.at)}` : ''}</span></div>)}
          </div>
        ) : <p className={s.none}>What it reads could not be opened. It needs Lead View · Create or Manage.</p>}
        <Look key={`${brandId} ${id}`} id={id} brandId={brandId} infoOff={infoOff} can={canManage && !!reads} />
      </div>
    </div>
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
      {answer.missing.length ? <div className={s.part} data-gap=""><h4>Missing</h4><ul>{answer.missing.map(m => <li key={m}>{m}</li>)}</ul></div> : null}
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
function Shot({ m }: { m: Media }) {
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
