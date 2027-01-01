'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { LeadIcon } from '@/components/layout/lead-icons'
import { tryAgent } from '@/lib/leads/actions'
import type { AgentOverride } from '@/lib/leads/agent-read'
import type { AgentSettings, FixedAnswer, PlaySituation } from '@/lib/leads/agent'
import type { FileQuestion, MemoryLine } from '@/lib/leads/agent-memory'
import type { Persona } from '@/lib/leads/ai'
import { tryTurn, type Tried } from '@/lib/leads/turn-actions'
import { usd, type Spend } from '@/lib/leads/turn/lists'
import { whyHanded } from '@/lib/leads/turn/why'
import { Shot } from './ToolsTab'
import WhyReply, { seconds } from './WhyReply'
import a from './agent.module.css'
import t from './test-chat.module.css'

/**
 * Lead View › AI Agent › Test (2026-10-16; its own file since 2027-01-02): a pretend customer asks, the page's rules answer as they stand, saved or
 * not, and nothing reaches anybody. With Tools › Replies on, the AI looks things up and every reply is checked (lib/leads/turn): under each is what
 * it cost and “Why this reply”. Off, it answers as it did before, from the files.
 */
export interface TestDraft { settings: AgentSettings; answers: FixedAnswer[]; playbook: PlaySituation[]; knowledge: AgentOverride['knowledge']; memory: MemoryLine[]; fileQs: FileQuestion[] }
type Line = { who: 'customer' | 'us'; text: string; meta?: string; turn?: Tried }

export const SAMPLES: Record<string, string[]> = {
  carress: ['Which mattress is good for back pain?', 'What is the 100-night trial?', 'Too expensive', 'Can I try it in the showroom?'],
  default: ['L 型沙发多少钱?', 'Can I pay by instalments?', 'Too expensive lah', 'Where is your showroom?'],
}

export default function TestChat({ brandId, brandName, persona, draft, spend, connected, canManage, onTurn, onClose }: {
  brandId: string
  brandName: string
  persona: Persona | undefined
  draft: TestDraft
  spend: Spend | null
  connected: boolean
  canManage: boolean
  /** A reply was made and kept: what the brand has spent since. */
  onTurn: (s: Spend) => void
  onClose: () => void
}) {
  const [chat, setChat] = useState<Line[]>([])
  const [typed, setTyped] = useState('')
  const [why, setWhy] = useState<Tried | null>(null)
  const [thinking, start] = useTransition()
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [chat.length, thinking])
  const can = connected && canManage && !!persona, looksUp = draft.settings.lookUp

  /** One message, as the page's switch has it: with the look-ups, or from the files as before. */
  const answer = async (turns: Array<{ who: 'customer' | 'us'; text: string }>, p: Persona): Promise<Line> => {
    if (looksUp) {
      const r = await tryTurn(brandId, turns, { settings: draft.settings, answers: draft.answers, playbook: draft.playbook, memory: draft.memory })
      if (r.ok) onTurn(r.data.spend)
      return r.ok ? { who: 'us', text: r.data.reply, turn: r.data } : { who: 'us', text: r.reason, meta: 'Not an answer' }
    }
    const r = await tryAgent(brandId, { agentName: p.agentName, personality: p.personality, tone: p.tone, goal: draft.settings.goal, dos: p.dos, donts: p.donts, examples: p.examples, mode: p.mode }, turns,
      { settings: draft.settings, answers: draft.answers, playbook: draft.playbook, knowledge: draft.knowledge, memory: draft.memory, fileQs: draft.fileQs })
    if (!r.ok) return { who: 'us', text: r.reason, meta: 'Not an answer' }
    return { who: 'us', text: r.data.reply, meta: [r.data.handoff ? `Hands to a person${r.data.note ? ` · ${r.data.note}` : ''}` : '', r.data.used.length ? `Used: ${r.data.used.map(u => u.title).join(', ')}` : ''].filter(Boolean).join(' · ') || undefined }
  }
  const ask = (text: string) => {
    const tx = text.trim()
    if (!tx || !persona || thinking || !can) return
    const next: Line[] = [...chat, { who: 'customer', text: tx }]
    setChat(next)
    setTyped('')
    start(async () => {
      const line = await answer(next.map(l => ({ who: l.who, text: l.text })), persona).catch((): Line => ({ who: 'us', text: 'The Test chat could not answer. Please try again.', meta: 'Not an answer' }))
      setChat(c => [...c, line])
    })
  }
  useEffect(() => {
    const onTry = (e: Event) => ask(String((e as CustomEvent).detail ?? ''))
    window.addEventListener('lead-agent-try', onTry)
    return () => window.removeEventListener('lead-agent-try', onTry)
  })
  const samples = SAMPLES[brandName.toLowerCase().includes('carres') ? 'carress' : 'default']

  return (
    <section className={a.test} aria-label="Test">
      <div className={a.testHead}>
        <span>Test{draft.settings.internalName.trim() ? ` · ${draft.settings.internalName.trim()}` : ''}</span>
        <button type="button" className={a.clear} onClick={() => setChat([])}>Clear</button>
        <button type="button" className={a.fold} title="Collapse" aria-label="Collapse" onClick={onClose}><LeadIcon name="chevrons-right" size={16} /></button>
      </div>
      <div className={a.chat}>
        <div className={a.chatGap} />
        {chat.length === 0 ? (
          <div className={a.samples}>
            <span>{can ? 'Try asking' : !connected ? 'The AI is not connected yet (no API key).' : 'Testing needs Lead View · Manage.'}</span>
            {can ? samples.map(x => <button key={x} type="button" className={a.sample} onClick={() => ask(x)}>{x}</button>) : null}
          </div>
        ) : null}
        {chat.map((l, i) => (
          <div key={i} className={a.msg} data-ai={l.who === 'us' || undefined}>
            <div className={a.bubble}>{l.text}</div>
            {l.meta ? <span className={a.meta}>{l.meta}</span> : null}
            {l.turn ? <After turn={l.turn} last={i === chat.length - 1 && !thinking} onPick={ask} onWhy={() => setWhy(l.turn!)} /> : null}
          </div>
        ))}
        {thinking ? <span className={a.typing}>{looksUp ? 'Looking things up…' : 'Typing…'}</span> : null}
        <div ref={end} />
      </div>
      <div className={a.chatFoot}>
        <form className={a.pill} onSubmit={e => { e.preventDefault(); ask(typed) }}>
          <input value={typed} onChange={e => setTyped(e.target.value)} placeholder="Ask as a customer…" aria-label="Ask as a customer" disabled={!can} />
          <button type="submit" className={a.send} title="Send" aria-label="Send" disabled={!can || !typed.trim() || thinking}><LeadIcon name="arrow-up" size={16} /></button>
        </form>
        {looksUp && spend ? <p className={t.used}>{usd(spend.day)} of {usd(spend.max.day)} used today</p> : null}
      </div>
      <WhyReply turn={why} onClose={() => setWhy(null)} />
    </section>
  )
}

/** What goes with a reply: its files, the buttons a customer would tap, who takes over, and what it took. */
function After({ turn, last, onPick, onWhy }: { turn: Tried; last: boolean; onPick: (text: string) => void; onWhy: () => void }) {
  return (
    <>
      {turn.media.length ? <div className={t.files} data-one={turn.media.length === 1 || undefined}>{turn.media.map(m => <Shot key={m.id} m={m} />)}</div> : null}
      {turn.buttons.length ? <div className={t.buttons}>{turn.buttons.map(b => <button key={b} type="button" className={t.button} disabled={!last} onClick={() => onPick(b)}>{b}</button>)}</div> : null}
      {turn.handed ? <span className={t.handed}><LeadIcon name="hand" size={12} />To a person. {whyHanded(turn.handed)}.</span> : null}
      <span className={a.meta}><button type="button" className={t.why} onClick={onWhy}>Why this reply</button> · {usd(turn.cost)} · {seconds(turn.ms)}</span>
    </>
  )
}
