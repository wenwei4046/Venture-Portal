'use client'

import { useState, useTransition, type ReactNode } from 'react'
import { LeadIcon, type LeadIconName } from '@/components/layout/lead-icons'
import type { AgentSettings } from '@/lib/leads/agent'
import { copyText } from '@/lib/leads/clipboard'
import { readVersion, tickGap } from '@/lib/leads/turn-actions'
import { usd, type GapRow, type Lists, type Spend, type VersionRow } from '@/lib/leads/turn/lists'
import { filledBy, type Part } from '@/lib/leads/turn/versions'
import { CHECKS, HANDS, SHOWS, STOPS, whyHanded, type Hand, type Stop } from '@/lib/leads/turn/why'
import Segmented from './ui/Segmented'
import { useCopied } from './ui/bits'
import a from './agent.module.css'
import s from './tools.module.css'

/**
 * Lead View › AI Agent › Tools, its second half (2027-01-02, PR 4 of the agent's plan): how a reply is made and when a person takes over, what it
 * costs and where it stops, what customers asked and the system does not have, and the versions of the rules to go back to. The switch and the
 * limits are the brand's settings, saved with the page; a version is put on the page and saved there too.
 */
export interface Book { spend: Spend; lists: Lists }

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** "1 Jan, 20:50", the office's clock. */
export function when(at: string): string {
  const d = new Date(Date.parse(at) + 8 * 3600_000)
  return Number.isNaN(d.getTime()) ? '' : `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}, ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`
}
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const times = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : more}`

export function PaneHead({ icon, title, children }: { icon: LeadIconName; title: string; children?: ReactNode }) {
  return <div className={a.head}><span className={a.ico}><LeadIcon name={icon} size={14} /></span><span className={a.h}>{title}</span>{children}</div>
}
const Shut = () => <p className={s.none}>This could not be opened. It needs Lead View · View.</p>

// ── How a reply is made ──────────────────────────────────────────────────────

export function ChecksPane({ on, disabled, book, onSwitch }: { on: boolean; disabled: boolean; book: Book | null; onSwitch: (on: boolean) => void }) {
  const ends = Object.entries(book?.lists.ends ?? {}), all = ends.reduce((n, [, x]) => n + x, 0), handed = ends.filter(([k]) => k).sort((x, y) => y[1] - x[1])
  return (
    <>
      <PaneHead icon="shield-check" title="Checks">
        <span className={s.wait} title="Replies and drafts in the Inbox work as they did. They do not use the look-ups yet.">Test chat only</span>
        <button type="button" role="switch" aria-checked={on} aria-label="Answer with the look-ups" className={a.tog} disabled={disabled} onClick={() => onSwitch(!on)} />
      </PaneHead>
      <p className={s.does}>The AI looks things up by itself, five times a message at most, and every reply is checked before it shows. One that does not pass is written again once; if it still does not, a person takes over. Switched off, the Test chat answers as it did before, from the files.</p>
      <div className={a.field}><span className={a.label}>Checked before a reply goes out</span><dl className={s.rules}>{Object.values(CHECKS).map(([name, line]) => <div key={name}><dt>{name}</dt><dd>{line}</dd></div>)}</dl></div>
      <div className={a.field}>
        <span className={a.label}>A person always takes over when</span>
        <ul className={s.hands}>{[...Object.values(HANDS), ...Object.values(STOPS)].map(x => <li key={x}>{x}</li>)}</ul>
      </div>
      {all ? (
        <div className={a.field}>
          <span className={a.label}>The last 30 days</span>
          <p className={s.line}>{times(all, 'reply', 'replies')}, {handed.reduce((n, [, x]) => n + x, 0) || 'none'} to a person.</p>
          {handed.length ? <dl className={s.count}>{handed.map(([k, n]) => <div key={k}><dt>{whyHanded(k as Hand | Stop) ?? k}</dt><dd>{n}</dd></div>)}</dl> : null}
        </div>
      ) : null}
    </>
  )
}

// ── A customer's photo ───────────────────────────────────────────────────────

export function PhotosPane({ on, disabled, onSwitch }: { on: boolean; disabled: boolean; onSwitch: (on: boolean) => void }) {
  const kinds = Object.values(SHOWS)
  return (
    <>
      <PaneHead icon="camera" title="Customers’ photos">
        <span className={s.wait} title="In the Inbox the AI does not look at photos yet: it only knows that there is one.">Test chat only</span>
        <button type="button" role="switch" aria-checked={on} aria-label="Look at customers’ photos" className={a.tog} disabled={disabled} onClick={() => onSwitch(!on)} />
      </PaneHead>
      <p className={s.does}>Claude looks at a photo once and notes what it shows; every reply after that reads the note, so a photo is paid for once, about one or two US cents. No price, no size and nothing private is taken from a photo. One put into the Test chat is not kept.</p>
      <div className={a.field}><span className={a.label}>The AI answers</span><dl className={s.rules}>{kinds.filter(k => !k.person).map(k => <div key={k.name}><dt>{k.name}</dt><dd>{k.then}</dd></div>)}</dl></div>
      <div className={a.field}><span className={a.label}>A person takes over, and only what kind of photo it was is kept</span><ul className={s.hands}>{kinds.filter(k => k.person).map(k => <li key={k.name}>{k.name}</li>)}</ul></div>
    </>
  )
}

// ── Spending ─────────────────────────────────────────────────────────────────

export function SpendPane({ max, disabled, book, onMax }: { max: AgentSettings['spend']; disabled: boolean; book: Book | null; onMax: (m: AgentSettings['spend']) => void }) {
  const rows = [['day', 'Customers’ messages, today', book?.spend.day], ['month', 'Customers’ messages, this month', book?.spend.month], ['learn', 'Learning, this month', book?.spend.learn], ['exam', 'Exams of every brand, in all', book?.spend.exam]] as const
  return (
    <>
      <PaneHead icon="wallet" title="Spending" />
      <p className={s.does}>What Claude has cost this brand, in US$. At a limit the AI stops and a person takes over, until the next day or month starts in Malaysia. The Test chat counts with customers’ messages. A new limit holds once the page is saved.</p>
      <div className={s.spend}>
        {rows.map(([k, name, used]) => (
          <div key={k} className={s.cost} data-over={(used !== undefined && used >= max[k]) || undefined}>
            <span>{name}</span><b>{used === undefined ? '—' : usd(used)}</b><span>of US$</span>
            <Limit label={`Limit: ${name}`} value={max[k]} disabled={disabled} onChange={n => onMax({ ...max, [k]: n })} />
            <div className={s.bar} aria-hidden="true"><i style={{ width: `${max[k] > 0 ? Math.min(100, ((used ?? 0) / max[k]) * 100) : 100}%` }} /></div>
          </div>
        ))}
      </div>
    </>
  )
}
/** A whole number of US$, 0 to 9,999, typed freely: emptied, it stays empty until something is typed. */
function Limit({ label, value, disabled, onChange }: { label: string; value: number; disabled: boolean; onChange: (n: number) => void }) {
  const [text, setText] = useState<string | null>(null)
  return <input className={`${a.input} ${s.limit}`} inputMode="numeric" aria-label={label} value={text ?? String(value)} disabled={disabled} onFocus={e => { setText(String(value)); e.target.select() }} onBlur={() => setText(null)}
    onChange={e => { const t = e.target.value.replace(/\D/g, '').slice(0, 4); setText(t); if (t) onChange(Number(t)) }} />
}

// ── Missing information ──────────────────────────────────────────────────────

export function GapsPane({ brandId, brandName, disabled, book }: { brandId: string; brandName: string; disabled: boolean; book: Book | null }) {
  // Ticked here: kept on the page, struck through, until one leaves it, so that a slip can be taken back.
  const [done, setDone] = useState<GapRow[]>([])
  const [why, setWhy] = useState('')
  const [busy, start] = useTransition()
  const [copied, markCopied] = useCopied()
  if (!book) return <><PaneHead icon="list-checks" title="Missing info" /><Shut /></>
  const ticked = (g: GapRow) => done.some(d => d.id === g.id), open = book.lists.gaps.filter(g => !ticked(g)), rows = [...open, ...done].sort((x, y) => y.times - x.times || y.lastAt.localeCompare(x.lastAt))
  const cells = (g: GapRow) => [cap(g.what), g.about, String(g.times), when(g.lastAt), filledBy(g.what)], HEAD = ['Missing', 'Of', 'Asked', 'Last asked', 'Who can fill it in']
  const tick = (g: GapRow, on: boolean) => start(async () => {
    const r = await tickGap(brandId, g.id, on)
    setWhy(r.ok ? '' : r.reason)
    if (r.ok) setDone(d => (on ? [...d, g] : d.filter(x => x.id !== g.id)))
  })
  const exportCsv = () => {
    const q = (x: string) => `"${x.replace(/"/g, '""')}"`, link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([`﻿${[HEAD, ...open.map(cells)].map(r => r.map(q).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' }))
    link.download = `missing-info-${brandName.toLowerCase().replace(/\W+/g, '-')}.csv`
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
  return (
    <>
      <PaneHead icon="list-checks" title="Missing info">
        {open.length ? (
          <>
            <button type="button" className={a.ghost} onClick={() => { copyText([`${brandName}: what customers asked and the system does not have`, ...open.map(g => `- ${cap(g.what)}: ${g.about || '—'} (asked ${times(g.times, 'time')}; ${filledBy(g.what)})`)].join('\n')); markCopied() }}><LeadIcon name="copy" size={14} />{copied ? 'Copied' : 'Copy'}</button>
            <button type="button" className={a.ghost} onClick={exportCsv}><LeadIcon name="download" size={14} />Export CSV</button>
          </>
        ) : null}
      </PaneHead>
      <p className={s.does}>What customers asked and the AI could not find, the most asked first. Tick a line once it is filled in; asked again after that, it comes back by itself.</p>
      {why ? <p className={s.why} role="alert">{why}</p> : null}
      {rows.length ? (
        <div className={s.scroll}>
          <table className={`${s.grid} ${s.gaps}`}>
            <thead><tr>{HEAD.map(h => <th key={h}>{h}</th>)}<th>Filled in</th></tr></thead>
            <tbody>{rows.map(g => { const on = ticked(g); return <tr key={g.id} data-done={on || undefined}>{cells(g).map((c, i) => <td key={i}>{c}</td>)}<td><input type="checkbox" aria-label={`${cap(g.what)}: ${g.about}`} checked={on} disabled={disabled || busy} onChange={() => tick(g, !on)} /></td></tr> })}</tbody>
          </table>
        </div>
      ) : <p className={s.line}>Nothing yet.</p>}
    </>
  )
}

// ── Versions ─────────────────────────────────────────────────────────────────

const PARTS: ReadonlyArray<{ k: Part; l: string; does: string }> = [
  { k: 'rules', l: 'Rules', does: 'How it replies, its fixed answers, the playbook and the memory lines that never change.' }, { k: 'lessons', l: 'Lessons', does: 'The lessons in use and the lines that reached the goal.' },
  { k: 'tools', l: 'Look-ups', does: 'Which look-ups are on, and what the AI is told of them and of the house’s rules.' }, { k: 'model', l: 'Model', does: 'Which Claude answers, and how hard it thinks.' },
]
export function VersionsPane({ brandId, disabled, book, onBring }: { brandId: string; disabled: boolean; book: Book | null; onBring: (part: Part, body: unknown) => void }) {
  const [part, setPart] = useState<Part>('rules')
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, start] = useTransition()
  if (!book) return <><PaneHead icon="history" title="Versions" /><Shut /></>
  const rows = book.lists.versions.filter(v => v.part === part), p = PARTS.find(x => x.k === part)!
  const bring = (v: VersionRow) => start(async () => {
    const r = await readVersion(brandId, v.id)
    if (r.ok) onBring(r.data.part, r.data.body)
    setSaid(r.ok ? { ok: true, text: `${p.l} version ${v.no} is on the page now. Read it over and press Save to use it, or Discard to leave things as they were.` } : { ok: false, text: r.reason })
  })
  return (
    <>
      <PaneHead icon="history" title="Versions" />
      <p className={s.does}>Each state that has answered a message gets a number, and every reply keeps the numbers it was made with. The counts are of the last 90 days.</p>
      <Segmented label="Part" value={part} options={PARTS.map(x => ({ value: x.k, label: x.l }))} onChange={v => { setPart(v); setSaid(null) }} />
      <p className={s.line}>{p.does}</p>
      {said ? <p className={said.ok ? s.ok : s.why} role={said.ok ? 'status' : 'alert'}>{said.text}</p> : null}
      {rows.length ? (
        <div className={s.versions}>
          {rows.map((v, i) => (
            <div key={v.id} className={s.version}>
              <b>Version {v.no}</b><span>{when(v.at)}{v.by ? ` · ${v.by}` : ''}{i === 0 ? ' · the newest' : ''}</span>
              <span>{times(v.turns, 'reply', 'replies')}{v.handed ? ` · ${v.handed} to a person` : ''}{v.stopped ? ` · ${v.stopped} stopped by the check` : ''}</span>
              {part === 'rules' || part === 'tools' ? <button type="button" className={a.light} disabled={disabled || busy} onClick={() => bring(v)}>Bring back</button> : null}
            </div>
          ))}
        </div>
      ) : <p className={s.line}>None yet: the first is made when the Test chat answers with what is saved.</p>}
    </>
  )
}
