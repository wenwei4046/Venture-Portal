'use client'

import type { ReactNode } from 'react'
import { TOOLS, type Answer } from '@/lib/leads/lookups/list'
import type { Tried } from '@/lib/leads/turn-actions'
import { usd } from '@/lib/leads/turn/lists'
import { seenLine } from '@/lib/leads/turn/see'
import { CHECKS, whyHanded } from '@/lib/leads/turn/why'
import { Sheet } from './ToolsTab'
import Modal from './ui/Modal'
import a from './agent.module.css'
import t from './test-chat.module.css'

/**
 * Lead View › AI Agent › Test › Why this reply (2027-01-02): what the AI looked up, word for word; the line each price stands on; what the check
 * stopped; the rules it says it followed; what nobody had an answer for; and what it took.
 */
export const seconds = (ms: number) => `${ms < 9950 ? (ms / 1000).toFixed(1) : Math.round(ms / 1000)} s`
const IS: Record<Answer['is'], string> = { found: 'Found', none: 'Nothing like it', off: 'No longer sold', unknown: 'Not in the system' }
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const PARTS = [['rules', 'Rules'], ['lessons', 'Lessons'], ['tools', 'Look-ups'], ['model', 'Model']] as const

export default function WhyReply({ turn, onClose }: { turn: Tried | null; onClose: () => void }) {
  if (!turn) return null
  const n = (x: number) => x.toLocaleString('en'), { tokens: k } = turn
  const asked = (input: Record<string, unknown>) => Object.values(input).filter(v => v !== '' && v !== 0 && v !== 'any').map(String).join(', ')
  return (
    <Modal open onClose={onClose} title="Why this reply" width={760} foot={<button type="button" className={a.light} onClick={onClose}>Close</button>}>
      <div className={t.body}>
        {turn.handed ? <p className={t.to}>A person takes over: {whyHanded(turn.handed)}.{turn.note ? ` ${turn.note}` : ''}{turn.words ? ` (${turn.words})` : ''}</p> : turn.note ? <p className={t.to}>For the colleague: {turn.note}</p> : null}

        {turn.photos.length ? <Part title="The customer’s photo">{turn.photos.map((p, i) => <p key={i}>{seenLine(p)}</p>)}</Part> : null}

        <Part title="Looked up">
          {turn.looks.length ? turn.looks.map((l, i) => (
            <details key={i} className={t.look}>
              <summary><b>{TOOLS.find(x => x.id === l.tool)?.name}</b><span>{asked(l.input)}</span><em data-is={l.answer.is}>{IS[l.answer.is]}</em></summary>
              <Sheet got={l} />
            </details>
          )) : <p>Nothing. It answered without one.</p>}
        </Part>

        {turn.traced.length ? <Part title="Where each price stands">{turn.traced.map((p, i) => <p key={i} className={t.price}><b>RM{n(p.rm)}</b><span>{p.from}</span></p>)}</Part> : null}

        <Part title="The check">
          {turn.stopped.map((x, i) => (
            <div key={i} className={t.stopped}>
              <p>Stopped before it went out{turn.stopped.length > 1 ? `, ${i ? 'again' : 'first'}` : ', then written again'}:</p>
              <blockquote>{x.reply}</blockquote>
              <ul>{x.faults.map((f, j) => <li key={j}><b>{CHECKS[f.check][0]}.</b> {cap(f.why)}</li>)}</ul>
            </div>
          ))}
          {turn.stopped.length > 1 ? null : <p>{turn.asked ? 'Passed.' : 'Not needed: these are fixed words, not the AI’s.'}</p>}
        </Part>

        {turn.used.length ? <Part title="Rules and fixed answers it followed"><ul>{turn.used.map(u => <li key={u}>{u}</li>)}</ul></Part> : null}
        {turn.missing.length ? <Part title="Asked, and not in the system"><ul>{turn.missing.map(m => <li key={`${m.what} ${m.about}`}>{cap(m.what)}{m.about ? `: ${m.about}` : ''}</li>)}</ul></Part> : null}

        <Part title="What it took">
          <p>{usd(turn.cost)} · {seconds(turn.ms)} · Claude asked {turn.asked === 1 ? 'once' : `${turn.asked} times`}{turn.model ? ` (${turn.model})` : ''} · {turn.reads} database reads</p>
          {turn.asked ? <p>{n(k.fresh + k.kept5 + k.kept60)} tokens read, {n(k.read)} read again at a twentieth of the price, {n(k.out)} written</p> : null}
          <p>{turn.saved ? PARTS.filter(([p]) => turn.versions[p]).map(([p, name]) => `${name} version ${turn.versions[p]}`).join(' · ') || 'No version was kept.' : 'With changes on the page that are not saved yet.'}{turn.kept ? '' : ' This reply could not be added to the records.'}</p>
        </Part>
      </div>
    </Modal>
  )
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return <section className={t.part}><h3>{title}</h3>{children}</section>
}
