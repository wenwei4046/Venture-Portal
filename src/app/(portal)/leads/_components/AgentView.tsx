'use client'

import { useEffect, useRef, useState, useTransition, type ComponentProps, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { saveAgent, saveAgentPersona } from '@/lib/leads/actions'
import type { Persona } from '@/lib/leads/ai'
import {
  APPROACHES, AVOIDS, BLOCK_PRESETS, BOX_MAX, GOALS, INSTRUCTIONS, LENGTHS, PHONE_WORDS, SALES_HABITS, TONES, settingsOf, tooLong,
  type AgentMore, type AgentSettings, type FixedAnswer, type PlaySituation,
} from '@/lib/leads/agent'
import { FAQ_CATS, PLAY_CATS, faqCat, pbCat } from '@/lib/leads/agent-page'
import { DEFAULT_LEARN, memoryMeta, moveSource, rateOf, readEntries, type LearnSettings, type MemoryLine, type MemorySuggestion } from '@/lib/leads/agent-memory'
import type { Ad } from '@/lib/leads/lookups/catalogue'
import { TOOLS, type Source, type ToolId } from '@/lib/leads/lookups/list'
import { LeadIcon, type LeadIconName } from '@/components/layout/lead-icons'
import { broughtBack } from '@/lib/leads/turn/versions'
import type { Spend } from '@/lib/leads/turn/lists'
import ExamTab from './ExamTab'
import type { Book } from './RepliesPanes'
import TestChat, { SAMPLES } from './TestChat'
import ToolsTab from './ToolsTab'
import a from './agent.module.css'

/**
 * Lead View v2 › AI Agent (2026-11-02, the v2 handoff §7.12). One brand at a time (the dropdown), its tabs, Copy from
 * another brand, Discard, Save; the Test chat folds to a rail on the right. Knowledge, with the Data Center's files, went
 * on 2027-01-02: what the AI has to know it looks up (Tools).
 * - **How it replies**: How it talks (goal, tone, rules, sales habits, reply length) · What it avoids · When to hand over.
 * - **Fixed answers** and **Sales playbook**, each by the drawn three lists. **Memory**: To review · In use · Settings —
 *   learning itself is not built, so the lists stay empty; the two switches are kept. **Tools** (2027-01-02): ToolsTab. **Exam** (2027-01-03): ExamTab.
 * The Test chat is TestChat.tsx.
 * Everything saves together (lead_save_ai), and a brand whose agent is saved drafts in the Inbox (copilot). Kept from
 * before though not drawn: a figure the portal has no source for reads "—" (uses, share, replied after).
 */

type Draft = {
  settings: AgentSettings; answers: FixedAnswer[]; playbook: PlaySituation[]
  /** v3 § 5 (mig 20261110230000): Memory's lines, the suggestions decided. */
  memory: MemoryLine[]; sugg: Record<string, 'used' | 'dismissed'>
}
type Tab = 'how' | 'answers' | 'play' | 'mem' | 'tools' | 'exam'
const TAB_OF: Record<string, Tab> = { how: 'how', behaviour: 'how', answers: 'answers', ans: 'answers', playbook: 'play', play: 'play', memory: 'mem', mem: 'mem', tools: 'tools' }
const draftOf = (m: AgentMore | undefined, p: Persona | undefined): Draft => ({
  settings: settingsOf(m?.settings, p?.goal ?? ''),
  answers: m?.answers ?? [],
  playbook: m?.playbook ?? [],
  memory: m?.memory ?? [],
  sugg: {},
})
let seq = 0
const newId = () => `new-${Date.now().toString(36)}${(seq++).toString(36)}`

export default function AgentView({ personas, more, connected, ready, canManage, initialBrand, initialTab, toolReads = {}, books = {}, ads = {} }: {
  /** Tools: where each look-up reads, by brand; null where it could not be read. */
  toolReads?: Record<string, Record<ToolId, Source[]> | null>
  /** Tools › Replies: what the AI's replies left behind, by brand (mig 20270102150000); null where it could not be read. */
  books?: Record<string, Book | null>
  /** The ads that say what they are about, by brand: the Test chat's customer may come from one. */
  ads?: Record<string, Ad[]>
  personas: Persona[]
  more: Record<string, AgentMore>
  connected: boolean
  ready: boolean
  canManage: boolean
  initialBrand?: string
  initialTab?: string
}) {
  const router = useRouter()
  // Each reply of the Test chat brings what the brand has spent; the rest it left behind is read when somebody opens it.
  const [spent, setSpent] = useState<Record<string, Spend>>({})
  const added = useRef(false)
  const [brandId, setBrandId] = useState(personas.some(p => p.brandId === initialBrand) ? initialBrand! : personas[0]?.brandId ?? '')
  const persona = personas.find(p => p.brandId === brandId)
  const [saved, setSaved] = useState<Record<string, Draft>>(() => Object.fromEntries(personas.map(p => [p.brandId, draftOf(more[p.brandId], p)])))
  const [drafts, setDrafts] = useState(saved)
  const d = drafts[brandId] ?? draftOf(undefined, persona)
  const dirty = JSON.stringify(d) !== JSON.stringify(saved[brandId])
  const [tab, setTab] = useState<Tab>(TAB_OF[initialTab ?? ''] ?? 'how')
  const [brandOpen, setBrandOpen] = useState(false)
  const [copyOpen, setCopyOpen] = useState(false)
  const [copied, setCopied] = useState('')
  const [testOpen, setTestOpen] = useState(false)
  // Once opened it stays, out of sight on the other tabs: an exam goes on.
  const [examOpen, setExamOpen] = useState(false)
  const [error, setError] = useState('')
  const [busy, start] = useTransition()
  const dis = !canManage
  // v3 § 5: Memory saves once mig 20261110230000 is in (lead_ai_more carries it).
  const memoryReady = personas.length > 0 && personas.every(p => Array.isArray(more[p.brandId]?.memory))
  useEffect(() => {
    const anyDirty = Object.keys(drafts).some(k => JSON.stringify(drafts[k]) !== JSON.stringify(saved[k]))
    if (!anyDirty) return
    const ask = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [drafts, saved])

  // What the server holds, taken again after a save or a refresh — by each brand with nothing unsaved (a new memory
  // line's id is the database's, so the next save updates it instead of making it again).
  const latest = useRef({ drafts, saved })
  latest.current = { drafts, saved }
  const moreKey = JSON.stringify(more)
  useEffect(() => {
    const { drafts: dr, saved: sv } = latest.current
    const next: Record<string, Draft> = Object.fromEntries(personas.map(p => [p.brandId, draftOf(more[p.brandId], p)]))
    setSaved(next)
    setDrafts(Object.fromEntries(Object.keys(next).map(k => [k, !dr[k] || JSON.stringify(dr[k]) === JSON.stringify(sv[k]) ? next[k] : dr[k]])))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- moreKey stands for more
  }, [moreKey])
  const set = (fn: (x: Draft) => Draft) => { setDrafts(all => ({ ...all, [brandId]: fn(all[brandId] ?? d) })); setError('') }
  const setS = (o: Partial<AgentSettings>) => set(x => ({ ...x, settings: { ...x.settings, ...o } }))
  const setPhone = (o: Partial<AgentSettings['phone']>) => set(x => ({ ...x, settings: { ...x.settings, phone: { ...x.settings.phone, ...o } } }))
  const others = personas.filter(p => p.brandId !== brandId)
  const copyFrom = (p: Persona) => {
    const o = drafts[p.brandId]?.settings
    if (!o) return
    setS({ tone: o.tone, length: o.length, phone: { ...o.phone }, unsure: o.unsure, upset: o.upset, maxOn: o.maxOn, maxReplies: o.maxReplies })
    setCopyOpen(false); setCopied(p.brandName)
    setTimeout(() => setCopied(''), 2500)
  }
  const save = () => start(async () => {
    const long = tooLong(d)
    if (long) { setError(long); return }
    const r = await saveAgent(brandId, {
      settings: d.settings, answers: d.answers, playbook: d.playbook,
      // v3 § 5: only once the memory's migration is in (the brand's agent reads it back).
      ...(memoryReady ? {
        memory: d.memory,
        suggestions: Object.entries(d.sugg).map(([id, status]) => ({ id, status })),
      } : {}),
    })
    if (!r.ok) { setError(r.reason); return }
    // A brand whose agent is set up drafts in the Inbox (copilot).
    if (persona && persona.mode !== 'copilot') {
      const m = await saveAgentPersona(brandId, { agentName: persona.agentName, personality: persona.personality, tone: persona.tone, goal: d.settings.goal, dos: persona.dos, donts: persona.donts, examples: persona.examples, mode: 'copilot' })
      if (!m.ok) { setError(m.reason); return }
    }
    setSaved(x => ({ ...x, [brandId]: d }))
    // New lines get their ids from the database: the refresh brings them, and a brand with nothing unsaved takes them.
    router.refresh()
  })

  // The Test chat, opened with a message sent (How to reach the goal's and the playbook's Try it).
  const tryText = (text: string) => { setTestOpen(true); setTimeout(() => window.dispatchEvent(new CustomEvent('lead-agent-try', { detail: text })), 0) }
  const review = d.memory.filter(m => m.kind === 'collected' && m.status === 'review').length
  const b = books[brandId], book = b ? { ...b, spend: spent[brandId] ?? b.spend } : null
  const tabs: Array<{ id: Tab; label: string; count: string; rust?: boolean }> = [
    { id: 'how', label: 'How it replies', count: '' },
    { id: 'answers', label: 'Fixed answers', count: String(d.answers.length) },
    { id: 'play', label: 'Sales playbook', count: String(d.playbook.filter(p => p.active).length) },
    { id: 'mem', label: 'Memory', count: review ? `${review} new` : '', rust: review > 0 },
    { id: 'tools', label: 'Tools', count: String(TOOLS.filter(t => !d.settings.toolsOff.includes(t.id)).length) },
    { id: 'exam', label: 'Exam', count: '' },
  ]

  return (
    <div className={a.wrap}>
      <section className={a.card}>
        <div className={a.bar}>
          <div className={a.brandBox}>
            <button type="button" className={a.brandBtn} aria-haspopup="listbox" aria-expanded={brandOpen} onClick={() => setBrandOpen(o => !o)}>
              <LeadIcon name="store" size={15} /><span>{persona?.brandName ?? '—'}</span><LeadIcon name="chevron-down" size={14} />
            </button>
            {brandOpen ? (
              <>
                <div className={a.catch} onClick={() => setBrandOpen(false)} aria-hidden="true" />
                <div className={a.brandMenu} role="listbox" aria-label="Brand">
                  {personas.map(p => <button key={p.brandId} type="button" role="option" className={a.brandItem} aria-selected={p.brandId === brandId} onClick={() => { setBrandId(p.brandId); setBrandOpen(false); setError('') }}>{p.brandName}</button>)}
                </div>
              </>
            ) : null}
          </div>
          <div className={a.tabs} role="tablist" aria-label="AI Agent">
            {tabs.map(x => (
              <button key={x.id} type="button" role="tab" className={a.tab} aria-selected={tab === x.id} onClick={() => { setTab(x.id); if (x.id === 'exam') setExamOpen(true) }}>
                {x.label}{x.count ? <span className={a.tabN} data-rust={x.rust || undefined}>{x.count}</span> : null}
              </button>
            ))}
          </div>
          <div className={a.gap} />
          {canManage && others.length ? (
            <span style={{ position: 'relative' }}>
              <button type="button" className={a.ghost} data-copy="" onClick={() => (others.length === 1 ? copyFrom(others[0]) : setCopyOpen(o => !o))}
                title={copied ? `Copied from ${copied}` : others.length === 1 ? `Copy from ${others[0].brandName}` : 'Copy from another brand'}>
                <LeadIcon name="copy" size={14} />{copied ? `Copied from ${copied}` : others.length === 1 ? `Copy from ${others[0].brandName}` : 'Copy from…'}
              </button>
              {copyOpen ? (
                <>
                  <div className={a.catch} onClick={() => setCopyOpen(false)} aria-hidden="true" />
                  <div className={a.brandMenu} style={{ width: 180, right: 0, left: 'auto' }} role="menu">
                    {others.map(p => <button key={p.brandId} type="button" role="menuitem" className={a.brandItem} onClick={() => copyFrom(p)}>{p.brandName}</button>)}
                  </div>
                </>
              ) : null}
            </span>
          ) : null}
          {dirty && canManage ? <button type="button" className={a.ghost} onClick={() => set(() => saved[brandId] ?? d)}>Discard</button> : null}
          {canManage ? <button type="button" className={a.save} data-dirty={dirty || undefined} disabled={!dirty || busy || !ready} onClick={save}>{busy ? 'Saving…' : dirty ? 'Save' : 'Saved'}</button> : null}
        </div>
        <div className={a.body}>
          {error ? <div className={a.error} role="alert">{error}</div> : null}
          {!ready ? <div className={a.error} style={{ color: 'rgb(var(--lv-fg-3))' }}>Waiting for the database update — you can try the page, but nothing is saved yet.</div> : null}
          {tab === 'how' ? <HowTab d={d} dis={dis} setS={setS} setPhone={setPhone} onTry={() => tryText((SAMPLES[(persona?.brandName ?? '').toLowerCase()] ?? SAMPLES.default)[0])} /> : null}
          {tab === 'answers' ? <AnswersTab key={brandId} d={d} set={set} dis={dis} /> : null}
          {tab === 'play' ? <PlayTab key={brandId} d={d} set={set} dis={dis} onTry={tryText} /> : null}
          {tab === 'mem' ? <MemTab key={brandId} d={d} set={set} setS={setS} dis={dis} memoryReady={memoryReady} suggestions={more[brandId]?.suggestions ?? []} /> : null}
          {tab === 'tools' ? (
            <ToolsTab brandId={brandId} brandName={persona?.brandName ?? ''} reads={toolReads[brandId] ?? null} book={book} settings={d.settings} canManage={canManage}
              onSettings={setS} onBring={(part, body) => set(x => broughtBack(x, part, body, newId))} onOpen={() => { if (added.current) { added.current = false; router.refresh() } }} />
          ) : null}
          {examOpen ? <div hidden={tab !== 'exam'}><ExamTab key={brandId} brandId={brandId} brandName={persona?.brandName ?? ''} spend={book?.spend ?? null} canManage={canManage && ready} unsaved={dirty} /></div> : null}
        </div>
      </section>
      {testOpen ? (
        <TestChat key={brandId} brandId={brandId} brandName={persona?.brandName ?? ''} persona={persona} draft={d} spend={book?.spend ?? null} ads={ads[brandId]} connected={connected} canManage={canManage}
          onTurn={s => { added.current = true; setSpent(x => ({ ...x, [brandId]: s })) }} onClose={() => setTestOpen(false)} />
      ) : (
        <div className={a.rail}><button type="button" className={a.railBtn} title="Test" aria-label="Test" onClick={() => setTestOpen(true)}><LeadIcon name="message-circle" size={16} /></button></div>
      )}
    </div>
  )
}

// ── Shared pieces ──

function Nav<K extends string>({ items, cur, onPick }: { items: Array<{ k: K; l: string; icon: LeadIconName; n?: string; rust?: boolean }>; cur: K; onPick: (k: K) => void }) {
  return (
    <div className={a.nav}>
      {items.map(i => (
        <button key={i.k} type="button" className={a.navBtn} aria-current={cur === i.k} onClick={() => onPick(i.k)}>
          <LeadIcon name={i.icon} size={15} /><span className={a.navL}>{i.l}</span>{i.n !== undefined ? <span className={a.navN} data-rust={i.rust || undefined}>{i.n}</span> : null}
        </button>
      ))}
    </div>
  )
}
function Head({ icon, title, children }: { icon: LeadIconName; title: string; children?: ReactNode }) {
  return <div className={a.head}><span className={a.ico}><LeadIcon name={icon} size={14} /></span><span className={a.h}>{title}</span>{children}</div>
}
function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className={a.field}><span className={a.label}>{label}</span><div className={a.fieldBody}>{children}</div></div>
}
function Tog({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={a.tog} disabled={disabled} onClick={() => onChange(!on)} />
}
function Chips({ table, chosen, disabled, onChange }: { table: ReadonlyArray<readonly [string, string]> | ReadonlyArray<string>; chosen: string[]; disabled: boolean; onChange: (v: string[]) => void }) {
  return (
    <div className={a.chips}>
      {table.map(row => {
        const [l, text] = typeof row === 'string' ? [row, ''] : row
        const on = chosen.includes(l)
        return <button key={l} type="button" className={a.chip} title={text || undefined} aria-pressed={on} disabled={disabled} onClick={() => onChange(on ? chosen.filter(x => x !== l) : [...chosen, l])}>{on ? `✓ ${l}` : l}</button>
      })}
    </div>
  )
}
function Seg({ options, value, disabled, onChange }: { options: ReadonlyArray<readonly [string, string]>; value: string; disabled: boolean; onChange: (v: string) => void }) {
  return (
    <div className={a.seg} role="group">
      {options.map(([l, hint]) => <button key={l} type="button" className={a.segBtn} title={hint} aria-pressed={value === l} disabled={disabled} onClick={() => onChange(l)}>{l}</button>)}
    </div>
  )
}
/**
 * A box of words that says how many letters it holds — in red, and Save refuses, once that is more than it takes (BOX_MAX).
 * Nothing is cut, a long paste neither. `quiet`: a line among many says it only then.
 */
function Area({ value, max, onText, quiet, className = a.area, ...rest }: Omit<ComponentProps<'textarea'>, 'value' | 'onChange' | 'maxLength'> & { value: string; max: number; onText: (v: string) => void; quiet?: boolean }) {
  const over = value.length - max
  return (
    <div className={a.words}>
      <textarea {...rest} className={className} value={value} aria-invalid={over > 0 || undefined} onChange={e => onText(e.target.value)} />
      {over > 0 || (value && !quiet) ? <span className={a.wordN} data-over={over > 0 || undefined}>{value.length.toLocaleString('en')} / {max.toLocaleString('en')}{over > 0 ? ` · ${over.toLocaleString('en')} too many` : ''}</span> : null}
    </div>
  )
}
function Note({ value, placeholder, disabled, onChange }: { value: string; placeholder: string; disabled: boolean; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(!!value)
  if (!open && !value) return disabled ? null : <button type="button" className={a.more} onClick={() => setOpen(true)}>+ Add in your own words</button>
  return <Area rows={2} value={value} max={BOX_MAX.note} placeholder={placeholder} aria-label={placeholder} disabled={disabled} autoFocus={!value} onText={onChange} />
}
/**
 * A number box typed freely (2026-11-02 — the user: "这不能设定任意数字"): the words are the box's own while it is typed in,
 * so it can be emptied and retyped; each whole number from 1 up is kept as it is typed, and leaving the box shows the
 * number kept.
 */
function NumBox({ value, onChange, label, disabled, sm }: { value: number; onChange: (n: number) => void; label: string; disabled: boolean; sm?: boolean }) {
  const [text, setText] = useState<string | null>(null)
  return (
    <input className={`${a.input} ${a.num}`} data-sm={sm ? '' : undefined} inputMode="numeric" value={text ?? String(value)} disabled={disabled} aria-label={label}
      onFocus={e => { setText(String(value)); e.target.select() }}
      onChange={e => { const t = e.target.value.replace(/\D/g, '').slice(0, 3); setText(t); const n = Number(t); if (t && n >= 1) onChange(n) }}
      onBlur={() => setText(null)} />
  )
}

// ── How it replies ──

function HowTab({ d, dis, setS, setPhone, onTry }: { d: Draft; dis: boolean; setS: (o: Partial<AgentSettings>) => void; setPhone: (o: Partial<AgentSettings['phone']>) => void; onTry: () => void }) {
  const [sec, setSec] = useState<'voice' | 'limits' | 'hand'>('voice')
  const [topic, setTopic] = useState('')
  const [trig, setTrig] = useState('')
  const s = d.settings, ph = s.phone
  const blockAll = [...new Set([...BLOCK_PRESETS, ...s.blocked])]
  return (
    <div className={a.split} data-narrow="">
      <Nav items={[{ k: 'voice', l: 'How it talks', icon: 'message-circle' }, { k: 'limits', l: 'What it avoids', icon: 'shield-off' }, { k: 'hand', l: 'When to hand over', icon: 'hand' }]} cur={sec} onPick={setSec} />
      <div className={a.col} data-w="640">
        {sec === 'voice' ? (
          <>
            <Head icon="message-circle" title="How it talks" />
            <Field label="Name">
              <input className={`${a.input} ${a.team}`} value={s.internalName} maxLength={40} placeholder="What your team calls it" aria-label="What your team calls it" disabled={dis} onChange={e => setS({ internalName: e.target.value })} />
              <span className={a.fieldHelp}>For your team only. The AI is never told this name, so no customer ever sees it.</span>
            </Field>
            <Field label="Goal">
              <Area rows={2} value={s.goal} max={BOX_MAX.goal} disabled={dis} aria-label="Goal" onText={goal => setS({ goal })} />
              <div className={a.goals}>{GOALS.map(([l, text]) => <button key={l} type="button" className={a.goal} aria-pressed={s.goal === text} disabled={dis} onClick={() => setS({ goal: text })}>{l}</button>)}</div>
            </Field>
            {/* v3 § 5: How to reach the goal — free text the AI reads before every reply; Try it opens the Test chat. */}
            <div className={a.field}>
              <div className={a.fieldHead}>
                <div className={a.fieldTitles}><span className={a.label}>How to reach the goal</span><span className={a.fieldHelp}>Write it like you’d brief a new staff member. The AI reads this before every reply.</span></div>
                <button type="button" className={a.tryBtn} onClick={onTry}><LeadIcon name="message-square" size={14} />Try it</button>
              </div>
              <Area data-tall="" rows={7} value={s.howGoal} max={BOX_MAX.howGoal} disabled={dis} aria-label="How to reach the goal"
                placeholder="e.g. Answer their question first. Ask one question to understand what they need. Only ask for the phone after their second message, and give a reason, like sending photos or the price list on WhatsApp."
                onText={howGoal => setS({ howGoal })} />
            </div>
            <Field label="Tone">
              <Seg options={TONES} value={s.tone} disabled={dis} onChange={tone => setS({ tone })} />
              <Note value={s.toneNote} placeholder="Describe the tone in your own words" disabled={dis} onChange={toneNote => setS({ toneNote })} />
            </Field>
            <Field label="How it talks">
              <Chips table={INSTRUCTIONS} chosen={s.rules} disabled={dis} onChange={rules => setS({ rules })} />
              <Area rows={2} value={s.instr} max={BOX_MAX.note} disabled={dis} placeholder="Anything else the agent should know or do" aria-label="Anything else the agent should know or do" onText={instr => setS({ instr })} />
            </Field>
            <Field label="How it sells">
              <Chips table={SALES_HABITS} chosen={s.habits} disabled={dis} onChange={habits => setS({ habits })} />
              <Note value={s.sellNote} placeholder="Other sales habits" disabled={dis} onChange={sellNote => setS({ sellNote })} />
            </Field>
            <Field label="Reply length"><Seg options={LENGTHS} value={s.length} disabled={dis} onChange={length => setS({ length })} /></Field>
          </>
        ) : null}
        {sec === 'limits' ? (
          <>
            <Head icon="shield-off" title="What it avoids" />
            <Field label="Avoid">
              <Chips table={AVOIDS} chosen={s.avoid} disabled={dis} onChange={avoid => setS({ avoid })} />
              <Note value={s.avoidNote} placeholder="Anything else the agent must not say or do" disabled={dis} onChange={avoidNote => setS({ avoidNote })} />
            </Field>
            <Field label="Don’t answer">
              <Chips table={blockAll} chosen={s.blocked} disabled={dis} onChange={blocked => setS({ blocked })} />
              {!dis ? (
                <input className={`${a.input} ${a.topic}`} value={topic} placeholder="+ Add a topic, press Enter" aria-label="Add a topic" maxLength={80}
                  onChange={e => setTopic(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && topic.trim()) { setS({ blocked: [...new Set([...s.blocked, topic.trim()])] }); setTopic('') } }} />
              ) : null}
            </Field>
          </>
        ) : null}
        {sec === 'hand' ? (
          <>
            <Head icon="hand" title="When to hand over" />
            <Field label="Phone number">
              <div className={a.togRow}><Tog on={ph.on} disabled={dis} label="Ask for the mobile number" onChange={on => setPhone({ on })} /><span>Ask for the mobile number</span></div>
              {ph.on ? (
                <div className={a.nest}>
                  <div className={a.togLine}>
                    <Tog on={ph.afterOn} disabled={dis} label="After agent replies" onChange={afterOn => setPhone({ afterOn })} /><span>After</span>
                    <NumBox value={ph.after} disabled={dis} label="Agent replies" onChange={after => setPhone({ after })} />
                    <span>agent replies</span>
                  </div>
                  <div className={a.togLine}><Tog on={ph.wordsOn} disabled={dis} label="When the customer mentions" onChange={wordsOn => setPhone({ wordsOn })} /><span>When the customer mentions</span></div>
                  {ph.wordsOn ? (
                    <>
                      <div className={a.trigs}>
                        {ph.words.map(w => <span key={w} className={a.trig}>{w}{!dis ? <button type="button" className={a.x} title="Remove" aria-label={`Remove ${w}`} onClick={() => setPhone({ words: ph.words.filter(x => x !== w) })}>×</button> : null}</span>)}
                        {!dis ? PHONE_WORDS.filter(w => !ph.words.includes(w)).map(w => <button key={w} type="button" className={a.sug} onClick={() => setPhone({ words: [...ph.words, w] })}>+ {w}</button>) : null}
                        {!dis ? <input className={`${a.input} ${a.other}`} value={trig} placeholder="Other word…" aria-label="Other word" maxLength={80} onChange={e => setTrig(e.target.value)}
                          onKeyDown={e => { if (e.key === 'Enter' && trig.trim()) { setPhone({ words: [...new Set([...ph.words, trig.trim()])] }); setTrig('') } }} /> : null}
                      </div>
                      <Area rows={2} value={ph.wordsAsk} max={BOX_MAX.ask} disabled={dis} aria-label="How it asks then" onText={wordsAsk => setPhone({ wordsAsk })} />
                    </>
                  ) : null}
                  {/* With neither on, it asks when the customer shows interest, in these words too. */}
                  <Area rows={2} value={ph.ask} max={BOX_MAX.ask} disabled={dis} aria-label="How it asks" onText={ask => setPhone({ ask })} />
                </div>
              ) : null}
            </Field>
            <Field label="Hand to a person">
              <div className={a.togRow}><Tog on={s.unsure} disabled={dis} label="When unsure" onChange={unsure => setS({ unsure })} /><span>When unsure</span></div>
              <div className={a.togRow}><Tog on={s.upset} disabled={dis} label="When the customer is upset" onChange={upset => setS({ upset })} /><span>When the customer is upset</span></div>
              <div className={a.togRow}>
                <Tog on={s.maxOn} disabled={dis} label="After agent replies" onChange={maxOn => setS({ maxOn })} />
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>After
                  <NumBox sm value={s.maxReplies} disabled={dis} label="Agent replies before a person" onChange={maxReplies => setS({ maxReplies })} />
                  agent replies</span>
              </div>
              <div className={a.handNote}>
                <span className={a.handNoteL}>Also hand over when…</span>
                <Area rows={3} value={s.handNote} max={BOX_MAX.note} disabled={dis} aria-label="Also hand over when"
                  placeholder="e.g. They ask about an order they already paid for. They want to speak to a manager. They ask for a price we haven’t published."
                  onText={handNote => setS({ handNote })} />
              </div>
            </Field>
          </>
        ) : null}
      </div>
    </div>
  )
}

/** From goal results' numbered lines, edited in place; each with its figure. */
function Lines({ rows, dis, onText, onDel, rate }: { rows: MemoryLine[]; dis: boolean; onText: (id: string, t: string) => void; onDel: (id: string) => void; rate?: (m: MemoryLine) => { text: string; tone: string } }) {
  return (
    <>
      {rows.map((m, i) => {
        const r = rate?.(m)
        return (
          <div key={m.id} className={a.lineRow}>
            <span className={a.lineN}>{i + 1}</span>
            <Area quiet className={a.lineText} rows={1} value={m.body} max={BOX_MAX.line} disabled={dis} placeholder="Write one thing the AI should do" aria-label={`Line ${i + 1}`} onText={t => onText(m.id, t)} />
            <span className={a.lineRes} data-tone={r?.tone}>{r?.text ?? ''}</span>
            {!dis ? <button type="button" className={a.lineX} title="Remove line" aria-label="Remove line" onClick={() => onDel(m.id)}><LeadIcon name="x" size={14} /></button> : <span />}
          </div>
        )
      })}
    </>
  )
}

const blankLine = (kind: MemoryLine['kind']): MemoryLine => ({
  id: newId(), kind, body: '', status: 'on', dir: null, source: '', cases: 0, addedByName: '', createdAt: new Date().toISOString(), chats: 0, reached: 0,
})

// ── Fixed answers ──

function AnswersTab({ d, set, dis }: { d: Draft; set: (fn: (x: Draft) => Draft) => void; dis: boolean }) {
  const [cat, setCat] = useState<'pay' | 'del' | 'prod'>('pay')
  const [sel, setSel] = useState<string | null>(null)
  // A new answer stays in the list it was added to until its question says otherwise.
  const [fresh, setFresh] = useState<Record<string, 'pay' | 'del' | 'prod'>>({})
  const catOf = (q: FixedAnswer) => (!q.question.trim() && fresh[q.id] ? fresh[q.id] : faqCat(q.question))
  const list = d.answers.filter(q => catOf(q) === cat)
  const cur = list.find(q => q.id === sel) ?? list[0] ?? null
  const upd = (id: string, o: Partial<FixedAnswer>) => set(x => ({ ...x, answers: x.answers.map(q => (q.id === id ? { ...q, ...o } : q)) }))
  const title = FAQ_CATS.find(c => c[0] === cat)![1]
  return (
    <div className={a.split}>
      <Nav items={FAQ_CATS.map(([k, l, icon]) => ({ k, l, icon: icon as LeadIconName, n: String(d.answers.filter(q => catOf(q) === k).length) }))} cur={cat} onPick={k => { setCat(k); setSel(null) }} />
      <div className={a.col}>
        <div className={a.headGrid}>
          <Head icon="message-square-quote" title={title}>
            {!dis ? <button type="button" className={a.addBtn} onClick={() => { const id = newId(); set(x => ({ ...x, answers: [...x.answers, { id, question: '', answer: '', source: 'Added by you' }] })); setFresh(f => ({ ...f, [id]: cat })); setSel(id) }}><LeadIcon name="plus" size={14} />Add answer</button> : null}
          </Head>
        </div>
        <div className={a.listGrid}>
          <div className={a.listCol}>
            {list.map(q => (
              <div key={q.id} className={a.qRow} role="option" aria-selected={cur?.id === q.id} onClick={() => setSel(q.id)}>
                <span className={a.qQ}>{q.question || 'Untitled question'}</span><span className={a.qA}>{q.answer}</span>
              </div>
            ))}
            {!list.length ? <div className={a.empty}>No answers here yet</div> : null}
          </div>
          {cur ? (
            <div className={a.side}>
              <div className={a.sTop} data-tight="">
                <span className={a.kicker}>CUSTOMER ASKS</span>
                <input className={a.fInput} data-strong="" value={cur.question} maxLength={500} placeholder="Customer asks…" aria-label="Customer asks" disabled={dis} onChange={e => upd(cur.id, { question: e.target.value })} />
                <span className={a.kicker} data-pt="">EXACT REPLY</span>
                <Area className={a.fInput} rows={4} value={cur.answer} max={BOX_MAX.reply} placeholder="Exact reply" aria-label="Exact reply" disabled={dis} onText={answer => upd(cur.id, { answer })} />
              </div>
              <div className={a.stats}>
                <div className={a.stat}><span>—</span><span>times used · 7 days</span></div>
                <div className={a.stat}><span>—</span><span>customer replied after</span></div>
              </div>
              <div className={a.sBody} style={{ gap: 4, padding: '16px 18px' }}>
                <span className={a.kicker} data-pb="">DETAILS</span>
                <div className={a.kv} style={{ padding: 0 }}><span>Source</span><span>{cur.source || 'Added by you'}</span></div>
              </div>
              {!dis ? <div className={a.del}><button type="button" className={a.delBtn} onClick={() => { set(x => ({ ...x, answers: x.answers.filter(q => q.id !== cur.id) })); setSel(null) }}><LeadIcon name="trash-2" size={14} />Delete</button></div> : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}

// ── Sales playbook ──

function PlayTab({ d, set, dis, onTry }: { d: Draft; set: (fn: (x: Draft) => Draft) => void; dis: boolean; onTry: (text: string) => void }) {
  const [cat, setCat] = useState<'price' | 'hes' | 'choose'>('price')
  const [sel, setSel] = useState<string | null>(null)
  const [menu, setMenu] = useState(false)
  const [fresh, setFresh] = useState<Record<string, 'price' | 'hes' | 'choose'>>({})
  const catOf = (p: PlaySituation) => (!p.name.trim() && fresh[p.id] ? fresh[p.id] : pbCat(p.name))
  const list = d.playbook.filter(p => catOf(p) === cat)
  const cur = list.find(p => p.id === sel) ?? list[0] ?? null
  const upd = (id: string, o: Partial<PlaySituation>) => set(x => ({ ...x, playbook: x.playbook.map(p => (p.id === id ? { ...p, ...o } : p)) }))
  const title = PLAY_CATS.find(c => c[0] === cat)![1]
  return (
    <div className={a.split}>
      <Nav items={PLAY_CATS.map(([k, l, icon]) => ({ k, l, icon: icon as LeadIconName, n: String(d.playbook.filter(p => catOf(p) === k).length) }))} cur={cat} onPick={k => { setCat(k); setSel(null); setMenu(false) }} />
      <div className={a.col}>
        <div className={a.headGrid}>
          <Head icon="target" title={title}>
            {!dis ? <button type="button" className={a.addBtn} onClick={() => { const id = newId(); set(x => ({ ...x, playbook: [...x.playbook, { id, active: true, name: '', words: '', approaches: [], reply: '' }] })); setFresh(f => ({ ...f, [id]: cat })); setSel(id) }}><LeadIcon name="plus" size={14} />Add situation</button> : null}
          </Head>
        </div>
        <div className={a.listGrid}>
          <div className={a.listCol}>
            {list.map(p => (
              <div key={p.id} className={a.pRow} data-off={p.active ? undefined : ''} role="option" aria-selected={cur?.id === p.id} onClick={() => setSel(p.id)}>
                <div className={a.pText}><span className={a.qQ}>{p.name || 'Untitled situation'}</span><span>{p.words}</span></div>
                <span className={a.st} data-t={p.active ? 'on' : 'off'}>{p.active ? 'On' : 'Off'}</span>
              </div>
            ))}
            {!list.length ? <div className={a.empty}>No situations here yet</div> : null}
          </div>
          {cur ? (
            <div className={a.side} style={{ overflow: 'visible' }}>
              <div className={a.sTop} data-tight="">
                <div className={a.pbHead}>
                  <input className={a.pbName} value={cur.name} maxLength={80} placeholder="Situation" aria-label="Situation" disabled={dis} onChange={e => upd(cur.id, { name: e.target.value })} />
                  <Tog on={cur.active} disabled={dis} label="On / off" onChange={active => upd(cur.id, { active })} />
                </div>
                <span className={a.kicker} data-pt="">WHEN THE CUSTOMER SAYS</span>
                <input className={a.fInput} data-sm="" value={cur.words} maxLength={300} placeholder="Comma separated" aria-label="When the customer says" disabled={dis} onChange={e => upd(cur.id, { words: e.target.value })} />
                <span className={a.kicker} data-pt="">APPROACH</span>
                <div className={a.apBox}>
                  {cur.approaches.map(l => <span key={l} className={a.trig} data-sm="">{l}{!dis ? <button type="button" className={a.x} title="Remove" aria-label={`Remove ${l}`} onClick={() => upd(cur.id, { approaches: cur.approaches.filter(x => x !== l) })}>×</button> : null}</span>)}
                  {!dis ? <button type="button" className={a.sug} onClick={() => setMenu(m => !m)}>+ Approach</button> : null}
                  {menu ? (
                    <>
                      <div className={a.apCatch} onClick={() => setMenu(false)} aria-hidden="true" />
                      <div className={a.apMenu} role="menu">
                        {APPROACHES.map(l => {
                          const on = cur.approaches.includes(l)
                          return <button key={l} type="button" role="menuitemcheckbox" aria-checked={on} className={a.apItem} onClick={() => upd(cur.id, { approaches: on ? cur.approaches.filter(x => x !== l) : [...cur.approaches, l] })}><span className={a.apMark}>{on ? '✓' : ''}</span>{l}</button>
                        })}
                      </div>
                    </>
                  ) : null}
                </div>
                <span className={a.kicker} data-pt="">EXAMPLE REPLY</span>
                <Area className={a.fInput} rows={4} value={cur.reply} max={BOX_MAX.reply} placeholder="Example reply" aria-label="Example reply" disabled={dis} onText={reply => upd(cur.id, { reply })} />
              </div>
              <div className={a.stats}>
                <div className={a.stat}><span>—</span><span>times used · 7 days</span></div>
                <div className={a.stat}><span>—</span><span>gave a phone after</span></div>
              </div>
              <div className={a.pbFoot}>
                <button type="button" className={a.dark} disabled={!cur.words.trim()} onClick={() => onTry(cur.words.split(',')[0].trim())}><LeadIcon name="message-circle" size={14} />Try it</button>
                <button type="button" className={a.sq} title="Remove" aria-label="Remove" disabled={dis} onClick={() => { set(x => ({ ...x, playbook: x.playbook.filter(p => p.id !== cur.id) })); setSel(null) }}><LeadIcon name="trash-2" size={15} /></button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}

// ── Memory ──

/**
 * Memory (Lead View v3 § 5; mig 20261110230000) — four parts, as drawn:
 * - **Fixed memory**: rules the AI always uses and never changes; only people edit them.
 * - **Collected**: LEARNING DIRECTION (topics to learn more about / never), then To review (Edit · Dismiss · Use it) and
 *   In use (👍 More like this / 👎 Less like this, Edit, Turn off, Make fixed). Lessons come from the learning run, which
 *   is not built yet — the lists stay empty until it is.
 * - **From goal results**: the lines that reach the goal, each with how often it does ("58% reached · 212 chats"), and
 *   the learning run's suggestions (Change line N / Add a line).
 * - **How it learns**: the reading order (higher wins), each source on or off, the brand's own sources, and the
 *   learning settings.
 */
function MemTab({ d, set, setS, dis, memoryReady, suggestions }: {
  d: Draft
  /** From goal results' open suggestions (the learning run's; none until it is built). */
  suggestions: MemorySuggestion[]
  set: (fn: (x: Draft) => Draft) => void
  setS: (o: Partial<AgentSettings>) => void
  dis: boolean
  memoryReady: boolean
}) {
  const [cat, setCat] = useState<'fix' | 'col' | 'goal' | 'set'>('fix')
  const [colTab, setColTab] = useState<'rv' | 'use'>('rv')
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null)
  const [moreIn, setMoreIn] = useState('')
  const [lessIn, setLessIn] = useState('')
  const [hover, setHover] = useState<string | null>(null)
  const [readEd, setReadEd] = useState<string | null>(null)
  const off = dis || !memoryReady
  const s = d.settings, L = s.learn ?? DEFAULT_LEARN
  const setL = (o: Partial<LearnSettings>) => setS({ learn: { ...L, ...o } })
  const setMem = (fn: (m: MemoryLine[]) => MemoryLine[]) => set(x => ({ ...x, memory: fn(x.memory) }))
  const patch = (id: string, p: Partial<MemoryLine>) => setMem(ms => ms.map(m => (m.id === id ? { ...m, ...p } : m)))
  const fixed = d.memory.filter(m => m.kind === 'fixed')
  const review = d.memory.filter(m => m.kind === 'collected' && m.status === 'review')
  const inUse = d.memory.filter(m => m.kind === 'collected' && m.status === 'on')
  const goal = d.memory.filter(m => m.kind === 'goal')
  const sugg = suggestions.filter(g => !d.sugg[g.id] && (g.kind !== 'edit' || goal.some(l => l.id === g.memoryId)))
  const rate = (m: MemoryLine) => rateOf(m, L.min)
  const title = { fix: 'Fixed memory', col: 'Collected', goal: 'From goal results', set: 'How it learns' }[cat]
  const chipAdd = (key: 'dirMore' | 'dirLess', v: string, clear: () => void) => {
    const t = v.trim().slice(0, 80)
    if (t && !s[key].includes(t)) setS({ [key]: [...s[key], t] } as Partial<AgentSettings>)
    clear()
  }
  const accept = (g: MemorySuggestion) => {
    setMem(ms => g.kind === 'edit' ? ms.map(m => (m.id === g.memoryId ? { ...blankLine('goal'), body: g.body } : m))
      : [...ms, { ...blankLine('goal'), body: g.body }])
    set(x => ({ ...x, sugg: { ...x.sugg, [g.id]: 'used' } }))
  }
  const entries = readEntries(L)
  const sel = (v: string, opts: ReadonlyArray<[string, string]>, on: (v: string) => void, label: string) => (
    <select className={a.lSel} value={v} disabled={off} aria-label={label} onChange={e => on(e.target.value)}>{opts.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
  )
  const seg = (v: string, opts: ReadonlyArray<[string, string]>, on: (v: string) => void) => (
    <div className={a.lSeg} role="group">{opts.map(([k, l]) => <button key={k} type="button" className={a.lSegBtn} aria-pressed={v === k} disabled={off} onClick={() => on(k)}>{l}</button>)}</div>
  )
  const learnRows: Array<{ t: string; d: string; c: ReactNode }> = [
    { t: 'Learn from its own chats', d: 'Looks at chats the AI handled and suggests lessons.', c: <button type="button" role="switch" aria-checked={s.autoLearn} aria-label="Learn from its own chats" className={a.lTog} disabled={off} onClick={() => setS({ autoLearn: !s.autoLearn })} /> },
    { t: 'Learn from CS and templates', d: 'Also looks at chats handled by your team and by templates.', c: <button type="button" role="switch" aria-checked={s.learnOthers} aria-label="Learn from CS and templates" className={a.lTog} disabled={off} onClick={() => setS({ learnOthers: !s.learnOthers })} /> },
    { t: 'Learn from', d: 'Which chats count when it looks for lessons.', c: seg(L.from, [['goal', 'Reached the goal'], ['all', 'All chats']], v => setL({ from: v as LearnSettings['from'] })) },
    { t: 'New lessons', d: 'What happens when it finds something new.', c: sel(L.newL, [['ask', 'Ask me first'], ['off', 'Don’t collect']], v => setL({ newL: v as LearnSettings['newL'] }), 'New lessons') },
    { t: 'Minimum chats', d: 'How many chats a lesson needs before it’s suggested.', c: <span className={a.lNum}><NumBox value={L.min} disabled={off} label="Minimum chats" onChange={min => setL({ min })} />chats</span> },
    { t: 'Forget unused lessons', d: 'Turns off collected lessons that haven’t been used for a while. Fixed memory is never forgotten.', c: sel(L.forget, [['never', 'Never'], ['30', 'After 30 days'], ['90', 'After 90 days']], v => setL({ forget: v as LearnSettings['forget'] }), 'Forget unused lessons') },
    { t: 'Share lessons across outlets', d: 'A lesson learned in one outlet can be used in the others.', c: <button type="button" role="switch" aria-checked={L.share} aria-label="Share lessons across outlets" className={a.lTog} disabled={off} onClick={() => setL({ share: !L.share })} /> },
  ]
  return (
    <div className={a.split}>
      <Nav items={[
        { k: 'fix', l: 'Fixed memory', icon: 'pin', n: String(fixed.length) },
        { k: 'col', l: 'Collected', icon: 'inbox', n: review.length ? `${review.length} new` : '', rust: review.length > 0 },
        { k: 'goal', l: 'From goal results', icon: 'target', n: sugg.length ? String(sugg.length) : '', rust: sugg.length > 0 },
        { k: 'set', l: 'How it learns', icon: 'settings-2', n: '' },
      ]} cur={cat} onPick={setCat} />
      <div className={a.col} data-w="680">
        <Head icon="brain" title={title} />
        {!memoryReady ? <div className={a.memWait}>Waiting for the database update — nothing here saves yet.</div> : null}

        {cat === 'fix' ? (
          <div className={a.fix}>
            <span className={a.memHelp}>Always used, in every chat. The AI never changes or forgets these. Only people can edit them.</span>
            {fixed.map(m => (
              <div key={m.id} className={a.fixRow}>
                <span className={a.fixPin}><LeadIcon name="pin" size={14} /></span>
                <div className={a.fixBody}>
                  <Area quiet className={a.fixText} rows={1} value={m.body} max={BOX_MAX.line} disabled={off} placeholder="Something the AI must always remember" aria-label="Fixed memory" onText={body => patch(m.id, { body })} />
                  <span className={a.fixMeta}>{m.id.startsWith('new-') ? 'Just now' : memoryMeta(m)}</span>
                </div>
                {!off ? <button type="button" className={a.lineX} data-top="" title="Remove" aria-label="Remove" onClick={() => setMem(ms => ms.filter(x => x.id !== m.id))}><LeadIcon name="x" size={14} /></button> : null}
              </div>
            ))}
            {!off ? <button type="button" className={a.fixAdd} onClick={() => setMem(ms => [...ms, blankLine('fixed')])}><LeadIcon name="plus" size={14} />Add fixed memory</button> : null}
          </div>
        ) : null}

        {cat === 'col' ? (
          <div className={a.colWrap}>
            <div className={a.dirCard}>
              <span className={a.kicker}>LEARNING DIRECTION</span>
              {([['dirMore', 'Learn more about', 'It looks harder for lessons on these.', moreIn, setMoreIn], ['dirLess', 'Don’t learn about', 'Lessons on these are never suggested.', lessIn, setLessIn]] as const).map(([key, t, help, v, setV]) => (
                <div key={key} className={a.dirSect}>
                  <div className={a.dirTitles}><span className={a.dirT}>{t}</span><span className={a.dirHelp}>{help}</span></div>
                  <div className={a.dirChips}>
                    {s[key].map(c => <span key={c} className={a.dirChip} data-k={key}>{c}{!off ? <button type="button" className={a.dirX} title="Remove" aria-label={`Remove ${c}`} onClick={() => setS({ [key]: s[key].filter(x => x !== c) } as Partial<AgentSettings>)}><LeadIcon name="x" size={12} /></button> : null}</span>)}
                    {!off ? <form className={a.dirForm} onSubmit={e => { e.preventDefault(); chipAdd(key, v, () => setV('')) }}><input className={a.dirIn} value={v} maxLength={80} placeholder="Add a topic…" aria-label={`${t}: add a topic`} onChange={e => setV(e.target.value)} /></form> : null}
                  </div>
                </div>
              ))}
            </div>
            <div className={a.lSeg} role="group">
              {([['rv', 'To review', review.length], ['use', 'In use', inUse.length]] as const).map(([k, l, n]) => (
                <button key={k} type="button" className={a.lSegBtn} aria-pressed={colTab === k} onClick={() => setColTab(k)}>{l}<span className={a.colN} data-rust={k === 'rv' && n ? '' : undefined}>{n}</span></button>
              ))}
            </div>
            <div className={a.colList}>
              {(colTab === 'rv' ? review : inUse).map(m => {
                const ed = editing?.id === m.id
                return (
                  <div key={m.id} className={a.colRow}>
                    {ed ? <Area rows={3} value={editing!.text} max={BOX_MAX.line} autoFocus aria-label="Lesson" onText={text => setEditing({ id: m.id, text })} />
                      : <span className={a.colText}>{m.body}</span>}
                    <div className={a.colMetaRow}><span className={a.colMeta}>{memoryMeta(m)}</span>{m.dir ? <span className={a.colDir} data-dir={m.dir}>{m.dir === 'up' ? 'Learning more like this' : 'Learning less like this'}</span> : null}</div>
                    {ed ? (
                      <div className={a.colActs}>
                        <button type="button" className={a.colBtn} onClick={() => setEditing(null)}>Cancel</button>
                        <button type="button" className={a.colGo} onClick={() => { if (editing!.text.trim()) patch(m.id, { body: editing!.text.trim() }); setEditing(null) }}>Save</button>
                      </div>
                    ) : off ? null : m.status === 'review' ? (
                      <div className={a.colActs}>
                        <button type="button" className={a.colBtn} onClick={() => setEditing({ id: m.id, text: m.body })}>Edit</button>
                        <button type="button" className={a.colBtn} onClick={() => patch(m.id, { status: 'off' })}>Dismiss</button>
                        <button type="button" className={a.colGo} onClick={() => patch(m.id, { status: 'on' })}>Use it</button>
                      </div>
                    ) : (
                      <div className={a.colActs} data-used="">
                        <button type="button" className={a.vote} data-on={m.dir === 'up' ? 'up' : undefined} title="More like this" aria-label="More like this" aria-pressed={m.dir === 'up'} onClick={() => patch(m.id, { dir: m.dir === 'up' ? null : 'up' })}><LeadIcon name="thumbs-up" size={15} /></button>
                        <button type="button" className={a.vote} data-on={m.dir === 'down' ? 'down' : undefined} title="Less like this" aria-label="Less like this" aria-pressed={m.dir === 'down'} onClick={() => patch(m.id, { dir: m.dir === 'down' ? null : 'down' })}><LeadIcon name="thumbs-down" size={15} /></button>
                        <span className={a.gap} />
                        <button type="button" className={a.colBtn} onClick={() => setEditing({ id: m.id, text: m.body })}>Edit</button>
                        <button type="button" className={a.colBtn} onClick={() => patch(m.id, { status: 'off' })}>Turn off</button>
                        <button type="button" className={a.pinBtn} onClick={() => patch(m.id, { kind: 'fixed', status: 'on', dir: null })}><LeadIcon name="pin" size={13} />Make fixed</button>
                      </div>
                    )}
                  </div>
                )
              })}
              {!(colTab === 'rv' ? review : inUse).length ? <div className={a.colEmpty}>Nothing here</div> : null}
            </div>
          </div>
        ) : null}

        {cat === 'goal' ? (
          <div className={a.goalWrap}>
            <span className={a.memHelp}>What the AI learned from chats that reached the goal, and how often each one works. Used together with your instructions in How it replies.</span>
            <div className={a.goalLines}>
              <Lines rows={goal} dis={off} rate={rate} onText={(id, t) => patch(id, { body: t })} onDel={id => setMem(ms => ms.filter(m => m.id !== id))} />
              {!off ? <button type="button" className={a.lineAdd} onClick={() => setMem(ms => [...ms, blankLine('goal')])}><LeadIcon name="plus" size={14} />Add line</button> : null}
            </div>
            {goal.some(m => rate(m).tone === 'low') ? <span className={a.goalLow}><LeadIcon name="info" size={13} />Lines in red rarely lead to the goal. Try rewording or removing them.</span> : null}
            {sugg.length ? (
              <div className={a.suggs}>
                <span className={a.suggHead}><LeadIcon name="sparkles" size={13} />{sugg.length === 1 ? '1 suggestion' : `${sugg.length} suggestions`} from recent chats</span>
                {sugg.map(g => {
                  const li = goal.findIndex(l => l.id === g.memoryId)
                  return (
                    <div key={g.id} className={a.sugg}>
                      <span className={a.suggKind}>{g.kind === 'edit' ? `Change line ${li + 1}` : 'Add a line'}</span>
                      {g.kind === 'edit' && li >= 0 ? <span className={a.suggOld}>{goal[li].body}</span> : null}
                      <span className={a.suggText}>{g.body}</span>
                      <span className={a.suggWhy}>{g.why} Based on {g.chats} chats.</span>
                      {!off ? (
                        <div className={a.colActs}>
                          <button type="button" className={a.colBtn} onClick={() => set(x => ({ ...x, sugg: { ...x.sugg, [g.id]: 'dismissed' } }))}>Dismiss</button>
                          <button type="button" className={a.colGo} onClick={() => accept(g)}>Use it</button>
                        </div>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            ) : null}
          </div>
        ) : null}

        {cat === 'set' ? (
          <div className={a.learn}>
            <div className={a.readWrap}>
              <div className={a.readTitles}>
                <div className={a.readTop}><span className={a.readT}>How it starts reading</span><span className={a.readN}>{entries.filter(e => e.on).length} of {entries.length} sources</span></div>
                <span className={a.readHelp}>Read top to bottom before each reply. When two disagree, the higher one wins.</span>
              </div>
              <div className={a.readList}>
                {(() => {
                  let n = 0
                  return entries.map((e, i) => {
                    if (e.on) n++
                    const ed = readEd === e.id, hv = hover === e.id || ed
                    const cu = L.custom.find(c => c.id === e.id)
                    return (
                      <div key={e.id} className={a.readRow} data-hover={hv && !ed ? '' : undefined} data-editing={ed || undefined} onMouseEnter={() => setHover(e.id)} onMouseLeave={() => setHover(h => (h === e.id ? null : h))}>
                        <div className={a.readLine}>
                          <span className={a.readNum} data-off={!e.on || undefined}>{e.on ? n : ''}</span>
                          <div className={a.readText} data-off={!e.on || undefined}>
                            <span className={a.readName}>{e.title}{e.mine ? <span className={a.yours}>Yours</span> : null}</span>
                            <span className={a.readDesc}>{e.on ? e.desc : 'Not read'}</span>
                          </div>
                          <div className={a.readCtl} data-show={hv && !off ? '' : undefined}>
                            <button type="button" className={a.readBtn} title="Move up" aria-label={`Move ${e.title} up`} data-faint={i === 0 || undefined} onClick={() => setL(moveSource(L, e.id, -1))}><LeadIcon name="arrow-up" size={14} /></button>
                            <button type="button" className={a.readBtn} title="Move down" aria-label={`Move ${e.title} down`} data-faint={i === entries.length - 1 || undefined} onClick={() => setL(moveSource(L, e.id, 1))}><LeadIcon name="arrow-down" size={14} /></button>
                            {e.mine ? (
                              <>
                                <button type="button" className={a.readBtn} title="Edit" aria-label={`Edit ${e.title}`} onClick={() => setReadEd(ed ? null : e.id)}><LeadIcon name="pencil" size={14} /></button>
                                <button type="button" className={a.readBtn} title="Remove" aria-label={`Remove ${e.title}`} onClick={() => { setL({ custom: L.custom.filter(c => c.id !== e.id), order: L.order.filter(x => x !== e.id) }); setReadEd(null) }}><LeadIcon name="trash-2" size={14} /></button>
                              </>
                            ) : null}
                          </div>
                          {e.id === 'fixed'
                            ? <span className={a.readLock} title="Always read"><LeadIcon name="lock" size={13} /></span>
                            : <button type="button" role="switch" aria-checked={e.on} className={a.readTog} title={e.on ? 'Stop reading this' : 'Read this'} aria-label={e.title} disabled={off} onClick={() => setL({ off: { ...L.off, [e.id]: e.on } })} />}
                        </div>
                        {ed && cu ? (
                          <div className={a.readEdit}>
                            <input className={a.readIn} value={cu.name} maxLength={80} placeholder="Name, e.g. Today’s stock" aria-label="Name" onChange={x => setL({ custom: L.custom.map(c => (c.id === e.id ? { ...c, name: x.target.value } : c)) })} />
                            <Area className={a.readArea} rows={3} value={cu.text} max={BOX_MAX.source} placeholder="What should the AI read or keep in mind here?" aria-label="What should the AI read or keep in mind here?" onText={text => setL({ custom: L.custom.map(c => (c.id === e.id ? { ...c, text } : c)) })} />
                            <button type="button" className={a.colGo} data-end="" onClick={() => setReadEd(null)}>Done</button>
                          </div>
                        ) : null}
                      </div>
                    )
                  })
                })()}
                {!off ? <button type="button" className={a.readAdd} onClick={() => { const id = `cx${Date.now().toString(36)}`; setL({ custom: [...L.custom, { id, name: '', text: '' }], order: [...L.order, id] }); setReadEd(id) }}><LeadIcon name="plus" size={14} />Add your own</button> : null}
              </div>
            </div>
            {learnRows.map(r => (
              <div key={r.t} className={a.learnRow}>
                <div className={a.learnText}><span className={a.learnT}>{r.t}</span><span className={a.learnD}>{r.d}</span></div>
                {r.c}
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  )
}
