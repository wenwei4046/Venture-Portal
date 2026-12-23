'use client'

import { useMemo, useRef, useState } from 'react'
import { longDay } from '@/lib/marketing/board'
import { ASSIGN_ID, levelText, NEXT_ID, PIC_ID } from '@/lib/marketing/flow'
import {
  asksPic as stageAsksPic, isPicLevel, MAX_APPROVALS, NEXT_LEVEL, MAX_PIC_TEXT, MAX_STAGES, moveStage, newStage, PIC_BOTH, PIC_LEVEL, picStages, removeStage, slaFor, stageDates, stageProblems,
  type DraftStage, type FormField,
} from '@/lib/marketing/tasks'
import { Select } from '@/components/hrv/select'
import type { OptionLists } from '@/lib/marketing/options'
import FieldsEditor from '../builder/FieldsEditor'
import { personBg, type BuilderPerson } from '../builder/people'
import StageList, { Fact } from '../builder/StageList'
import b from '../builder/builder.module.css'
import PlanLevels from '../plan/PlanLevels'
import QuickCanvas from './QuickCanvas'

export type { BuilderPerson }

/** A stage's settings, filled in one at a time: name, assignee, approval, due, what it fills in. */
const STEPS = 5
const NO_LISTS: OptionLists = {}

// New Project's stages — the handoff's Workflow Builder in its quick mode (`Workflow Builder.dc.html`, quick): the
// stages in order (drag to move them), each with its person, its approval levels (Marketing's managers, at most three —
// and 🔗 the PIC via link once a stage, ②a-5: either PIC or, the task naming two, both; what they read of it), its
// due day picked (its working days worked out), where changes go back to when it is approved, and the fields it fills in; the selected stage's
// settings beside them, one at a time (Next; those behind a line each, clicked to change); the total, how often the PIC approves, when it finishes and what is missing at the foot.

export default function StageBuilder({
  stages,
  onChange,
  people,
  approvers,
  me,
  start,
  holidays,
  pics,
  lists = NO_LISTS,
}: {
  stages: DraftStage[]
  onChange: (next: DraftStage[]) => void
  people: BuilderPerson[]
  /** Who may be picked to approve: Marketing's managers. */
  approvers: BuilderPerson[]
  me: string | null
  /** The day the first stage starts (today, or a recurring task's first run). */
  start: string
  holidays: ReadonlySet<string>
  /** The task's PICs as typed on New Project — a PIC level names them; two offer *Both*. `minutes`: they approve its
   * meeting minutes. */
  pics: { name: string; name2: string; minutes?: boolean }
  /** The shared option lists a choice may take. */
  lists?: OptionLists
}) {
  const [sel, setSel] = useState(0)
  const [dd, setDd] = useState<string | null>(null)
  const [tab, setTab] = useState<'stages' | 'canvas'>('stages')
  // A field typed and not added yet: Done adds it.
  const typed = useRef<FormField | null>(null)
  // Where each stage's settings stand, by its key: the one open (STEPS = none) and how far it has got (STEPS = all done).
  const [steps, setSteps] = useState<Record<string, { open: number; far: number }>>({})

  const at = Math.min(sel, stages.length - 1)
  const st = stages[at]
  const dates = useMemo(() => stageDates(start, stages.map(x => x.sla), holidays), [start, stages, holidays])
  const name = (id: string | null) => {
    if (!id) return null
    const p = people.find(x => x.id === id) ?? approvers.find(x => x.id === id)
    return p ? (id === me ? `Me (${p.first})` : p.first) : '—'
  }
  const two = !!pics.name.trim() && !!pics.name2.trim()
  // The PIC level in words: whose approval it asks — either PIC's, or both.
  const picWords = (a: string) => {
    const one = pics.name.trim()
    if (!one) return 'the PIC'
    if (!two) return `${one} (PIC)`
    return `${one} ${a === PIC_BOTH ? 'and' : 'or'} ${pics.name2.trim()} (PIC)`
  }
  // A template's stage: its levels of one or more people, any one or everyone (2026-12-24).
  const levelName = (id: string) => (id === PIC_ID ? '🔗 PIC' : id === NEXT_ID ? '⏭ Next stage’s person' : id === ASSIGN_ID ? '⚠ Pick who approves' : `${name(id)}`)
  const apprText = (x: DraftStage) => x.levels ? x.levels.map(l => (l.picAll && two && l.ids.length === 1 ? '🔗 Both PICs' : levelText(l, levelName))).join(' → ') : x.appr.map(a => (isPicLevel(a) ? (a === PIC_BOTH && two ? '🔗 Both PICs' : '🔗 PIC') : a === NEXT_LEVEL ? '⏭ Next stage’s person' : `${name(a)}`)).join(' → ')
  const upd = (patch: Partial<DraftStage>) => onChange(stages.map((x, i) => (i === at ? { ...x, ...patch } : x)))
  // The first day the stage picked can be due: one working day.
  const minDue = stageDates(start, [...stages.slice(0, at).map(x => x.sla), 1])[at]?.dueOn ?? start
  const toggle = (k: string) => setDd(cur => (cur === k ? null : k))
  const problems = stageProblems(stages)
  const total = stages.reduce((n, x) => n + x.sla, 0)

  const pickWho = (id: string) => {
    const p = people.find(x => x.id === id)
    // The stage's group is its person's People title (2026-10-24 — the user: "每个 title 就是一组").
    upd({ who: id, dept: p?.group ?? '' })
    setDd(null)
  }
  const setLevel = (li: number, id: string | null) => {
    setDd(null)
    if (id === null) return upd({ appr: [] })
    const next = [...st.appr]
    next[li] = id
    upd({ appr: next })
  }
  // Another level: the next manager not on it yet — else the PIC, when they are not.
  const nextLevel = st ? approvers.find(a => !st.appr.includes(a.id))?.id ?? (st.appr.some(isPicLevel) ? undefined : PIC_LEVEL) : undefined
  const asksPic = !!st && stageAsksPic(st)
  const approved = !!st && (st.levels ? st.levels.length > 0 : st.appr.length > 0)
  // Its shortlist first.
  const offered = st?.cands?.length ? [...people].sort((x, y) => Number(st.cands?.includes(y.id)) - Number(st.cands?.includes(x.id))) : people

  const { open, far } = (st && steps[st.key]) || { open: 0, far: 0 }
  const goStep = (to: number) => {
    setDd(null)
    typed.current = null
    setSteps(m => ({ ...m, [st.key]: { open: to, far: Math.max(far, to) } }))
  }
  const finished = far === STEPS
  const stepOk = open === 0 ? !!st?.name.trim() : open === 1 ? !!st?.who : true
  const next = () => {
    if (!stepOk) return
    if (open === 4 && typed.current) upd({ form: [...st.form, typed.current] })
    goStep(finished ? STEPS : open + 1)
  }
  const hasPic = picStages(stages) > 0 || !!pics.minutes
  const pick = (i: number) => {
    typed.current = null
    setSel(i)
  }
  /** A setting reached and not open: its line, clicked to change it. */
  const line = (i: number, label: string, value: string) => (far >= i ? (
    <button type="button" className={b.stepLine} onClick={() => goStep(i)}>
      <span className={b.stepK}>{label}</span>
      <span className={b.stepV}>{value || '—'}</span>
    </button>
  ) : null)

  return (
    <div className={b.wb} onClick={() => dd && setDd(null)}>
      <div className={b.wbHead}>
        <span className={b.wbTitle}>Stages</span>
        <div className={b.wbTabs}>
          {([['stages', 'Workflow stages'], ['canvas', 'Canvas template']] as const).map(([k, label]) => (
            <button key={k} type="button" aria-pressed={tab === k} className={`${b.wbTab} ${tab === k ? b.wbTabOn : b.wbTabOff}`}
              onClick={() => { typed.current = null; setTab(k) }}>{label}</button>
          ))}
        </div>
      </div>
      {tab === 'canvas' ? (
        <QuickCanvas stages={stages} lists={lists} hasPic={hasPic} onForm={(i, form) => onChange(stages.map((x, j) => (j === i ? { ...x, form } : x)))} />
      ) : (
      <div className={b.wbGrid}>
        <div className={b.wbList}>
          <StageList
            stages={stages}
            selected={at}
            onSelect={pick}
            onMove={(from, to) => {
              onChange(moveStage(stages, from, to))
              setSel(to)
            }}
            onAdd={stages.length < MAX_STAGES ? () => {
              onChange([...stages, newStage(stages[stages.length - 1])])
              pick(stages.length)
            } : null}
            facts={(x, i) => (
              <>
                <div className={b.wbFacts}>
                  <Fact missing={!x.who}>{x.who ? name(x.who) : '⚠ Pick a person'}</Fact>
                  {(x.levels ?? x.appr).length ? <Fact k="Approval:" missing={x.levels?.some(l => l.ids.includes(ASSIGN_ID))}>{apprText(x)}</Fact> : null}
                </div>
                <div className={b.wbFacts}>
                  {dates[i]?.dueOn ? <Fact k="Due">{longDay(dates[i].dueOn)}</Fact> : null}
                  <Fact k="SLA" mono>{x.sla}d</Fact>
                </div>
              </>
            )}
          />
        </div>

        <div className={b.wbPanel}>
          {st ? (
            <div className={b.wbSettings} key={st.key}>
              <div className={b.wbSetHead}>
                <span className={b.wbSetLabel}>Setting{open < STEPS ? ` · ${open + 1}/${STEPS}` : ''}</span>
                {stages.length > 1 ? (
                  <button
                    type="button"
                    className={b.wbRemove}
                    onClick={() => {
                      onChange(removeStage(stages, at))
                      setSel(Math.max(0, at - 1))
                    }}
                  >
                    Remove stage
                  </button>
                ) : null}
              </div>

              {open === 0 ? (
                <label className={b.field}>
                  <span className={b.wbQ}>Name</span>
                  <input className={b.input} value={st.name} maxLength={80} onChange={e => upd({ name: e.target.value })}
                    onKeyDown={e => e.key === 'Enter' && !e.nativeEvent.isComposing && next()} />
                </label>
              ) : line(0, 'Name', st.name)}

              {open === 1 ? (
                <div className={b.field}>
                  <span className={b.wbQ}>Assignee</span>
                  <div className={b.wbDD}>
                    <button
                      type="button"
                      className={`${b.wbDDBtn}${dd === 'who' ? ` ${b.wbDDBtnOn}` : ''}${st.who ? '' : ` ${b.wbDDBtnMiss}`}`}
                      onClick={e => {
                        e.stopPropagation()
                        toggle('who')
                      }}
                      aria-expanded={dd === 'who'}
                    >
                      <span className={b.wbDDIcon}>👤</span>
                      <span className={b.wbDDText}>
                        <span className={b.wbDDLabel} style={{ display: 'block' }}>{st.who ? name(st.who) : 'Pick a person…'}</span>
                        {st.who ? null : <span className={b.wbDDHint} style={{ display: 'block' }}>Required</span>}
                      </span>
                      <span className={b.wbCaret}>▼</span>
                    </button>
                    {dd === 'who' ? (
                      <div className={b.wbMenu} onClick={e => e.stopPropagation()}>
                        {offered.map(p => (
                          <button key={p.id} type="button" className={`${b.wbOpt}${st.who === p.id ? ` ${b.wbOptOn}` : ''}`} onClick={() => pickWho(p.id)}>
                            <span className={b.wbTick}>{st.who === p.id ? '✓' : ''}</span>
                            <span className={b.wbAv} style={{ background: personBg(p) }}>{p.first.charAt(0).toUpperCase()}</span>
                            <span className={b.wbOptText}>
                              <span className={b.wbOptLabel} style={{ display: 'block' }}>{p.id === me ? `Me (${p.first})` : p.first}</span>
                              <span className={b.wbOptHint} style={{ display: 'block' }}>{p.hint}</span>
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : line(1, 'Assignee', name(st.who) ?? '')}

              {open === 2 ? (
                <>
                <div className={b.field} style={{ gap: 8 }}>
                  <span className={b.wbQ}>Approval</span>
                  {st.levels ? (
                    <PlanLevels levels={st.levels} editable approvers={approvers} hasNext={at < stages.length - 1} nextName={name(stages[at + 1]?.who ?? null) ?? 'Not picked yet'}
                      nameOf={id => name(id) ?? '—'} pic={two ? `${pics.name.trim()} and ${pics.name2.trim()}` : pics.name.trim()} two={two} onChange={levels => upd({ levels })} />
                  ) : (st.appr.length ? st.appr : [null]).map((a, li) => {
                    const key = `appr${li}`
                    const picA = a !== null && isPicLevel(a) ? a : null
                    const pic = picA !== null
                    const cur = a && !pic ? approvers.find(x => x.id === a) : null
                    const nx = a === NEXT_LEVEL
                    // ⏭ The next stage's person once a stage, never on the last stage (2026-11-14).
                    const nextFree = at < stages.length - 1 && !st.appr.some((x, j) => j !== li && x === NEXT_LEVEL)
                    const nextWho = name(stages[at + 1]?.who ?? null) ?? 'Not picked yet'
                    // 🔗 The PIC once a stage (②a-5): offered on this level unless another one is theirs.
                    const picFree = !st.appr.some((x, j) => j !== li && isPicLevel(x))
                    return (
                      <div key={li} className={b.wbLevel}>
                        <div className={b.wbLevelHead}>
                          <span className={b.wbLevelN}>Level {li + 1}</span>
                          <span className={b.wbLevelLock}>🔒 always locked</span>
                          {/* Two PICs: either one's approval, or both (as the Assignment Plan sets it — the user's answer 29). */}
                          {pic && two ? (
                            <button type="button" className={`${b.wbBoth}${a === PIC_BOTH ? ` ${b.wbBothOn}` : ''}`} aria-pressed={a === PIC_BOTH}
                              aria-label={a === PIC_BOTH ? 'Both PICs approve — make it either' : 'Either PIC approves — make it both'}
                              onClick={() => setLevel(li, a === PIC_BOTH ? PIC_LEVEL : PIC_BOTH)}>
                              {a === PIC_BOTH ? 'Both' : 'Either'}
                            </button>
                          ) : null}
                          {li > 0 ? (
                            <button type="button" className={b.wbLevelRemove} onClick={() => upd({ appr: st.appr.filter((_, j) => j !== li) })}>Remove</button>
                          ) : null}
                        </div>
                        <div className={b.wbDD}>
                          <button
                            type="button"
                            className={`${b.wbDDBtn}${dd === key ? ` ${b.wbDDBtnOn}` : ''}`}
                            onClick={e => {
                              e.stopPropagation()
                              toggle(key)
                            }}
                            aria-expanded={dd === key}
                          >
                            {cur ? <span className={b.wbAv} style={{ background: personBg(cur) }}>{cur.first.charAt(0).toUpperCase()}</span> : <span className={b.wbDDIcon}>{pic ? '🔗' : nx ? '⏭' : '—'}</span>}
                            {nx ? (
                              <span className={b.wbDDText}>
                                <span className={b.wbDDLabel} style={{ display: 'block' }}>Next stage’s person</span>
                                <span className={b.wbDDHint} style={{ display: 'block' }}>{at < stages.length - 1 ? nextWho : 'The last stage has no next stage'}</span>
                              </span>
                            ) : picA ? (
                              <span className={b.wbDDText}>
                                <span className={b.wbDDLabel} style={{ display: 'block' }}>PIC via link</span>
                                <span className={b.wbDDHint} style={{ display: 'block' }}>{picWords(picA)}</span>
                              </span>
                            ) : (
                              <span className={b.wbDDText}><span className={b.wbDDLabel}>{cur ? cur.first : 'No approval'}</span></span>
                            )}
                            <span className={b.wbCaret}>▼</span>
                          </button>
                          {dd === key ? (
                            <div className={b.wbMenu} onClick={e => e.stopPropagation()}>
                              {li === 0 ? (
                                <button type="button" className={`${b.wbOpt}${!a ? ` ${b.wbOptOn}` : ''}`} onClick={() => setLevel(0, null)}>
                                  <span className={b.wbDDIcon}>—</span>
                                  <span className={b.wbOptText}><span className={b.wbOptLabel}>No approval</span></span>
                                  <span className={b.wbTick}>{!a ? '✓' : ''}</span>
                                </button>
                              ) : null}
                              {approvers.filter(x => x.id === a || !st.appr.includes(x.id)).map(x => (
                                <button key={x.id} type="button" className={`${b.wbOpt}${a === x.id ? ` ${b.wbOptOn}` : ''}`} onClick={() => setLevel(li, x.id)}>
                                  <span className={b.wbAv} style={{ background: personBg(x) }}>{x.first.charAt(0).toUpperCase()}</span>
                                  <span className={b.wbOptText}><span className={b.wbOptLabel}>{x.id === me ? `Me (${x.first})` : x.first}</span></span>
                                  <span className={b.wbOptHint}>{x.hint}</span>
                                  <span className={b.wbTick}>{a === x.id ? '✓' : ''}</span>
                                </button>
                              ))}
                              {picFree ? (
                                <button type="button" className={`${b.wbOpt}${pic ? ` ${b.wbOptOn}` : ''}`} onClick={() => setLevel(li, picA ?? PIC_LEVEL)}>
                                  <span className={b.wbDDIcon}>🔗</span>
                                  <span className={b.wbOptText}><span className={b.wbOptLabel}>PIC via link</span></span>
                                  <span className={b.wbOptHint}>{picWords(picA ?? PIC_LEVEL)}</span>
                                  <span className={b.wbTick}>{pic ? '✓' : ''}</span>
                                </button>
                              ) : null}
                              {nextFree || nx ? (
                                <button type="button" className={`${b.wbOpt}${nx ? ` ${b.wbOptOn}` : ''}`} onClick={() => setLevel(li, NEXT_LEVEL)}>
                                  <span className={b.wbDDIcon}>⏭</span>
                                  <span className={b.wbOptText}><span className={b.wbOptLabel}>Next stage’s person</span></span>
                                  <span className={b.wbOptHint}>{nextWho}</span>
                                  <span className={b.wbTick}>{nx ? '✓' : ''}</span>
                                </button>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    )
                  })}
                  {!st.levels && st.appr.length > 0 && st.appr.length < MAX_APPROVALS && nextLevel ? (
                    <button type="button" className={b.wbAddLevel} onClick={() => upd({ appr: [...st.appr, nextLevel] })}>+ Add another approval level</button>
                  ) : null}
                  {approved ? (
                    <label className={b.field}>
                      <span className={b.wbLevelN}>Changes requested, task will move to</span>
                      <Select plain className={b.pickBox} value={st.back ?? ''} onChange={e => upd({ back: e.target.value === '' ? null : Number(e.target.value) })}>
                        <option value="">This stage</option>
                        {stages.slice(0, at).map((x, j) => <option key={x.key} value={j}>{j + 1}. {x.name}</option>)}
                      </Select>
                    </label>
                  ) : null}
                </div>

                {/* What the PIC reads of the stage on the link (②a-5), as a template's stage has it. */}
                {asksPic ? (
                  <label className={b.field}>
                    <span className={b.wbQ}>What does PIC see on the link?</span>
                    <input className={b.input} value={st.picText} maxLength={MAX_PIC_TEXT} placeholder="Department words only — no names, no prices"
                      onChange={e => upd({ picText: e.target.value })} />
                  </label>
                ) : null}
                </>
              ) : line(2, 'Approval', approved ? apprText(st) : 'No approval')}

              {open === 3 ? (
                <div className={b.field}>
                  <span className={b.wbQ}>Due</span>
                  <div className={b.wbSla}>
                    <input type="date" className={b.pickBox} aria-label="Due" value={dates[at]?.dueOn ?? ''} min={minDue}
                      onChange={e => e.target.value >= minDue && upd({ sla: slaFor(start, stages.map(x => x.sla), at, e.target.value) })} />
                    <span className={b.unit}>{st.sla} working day{st.sla === 1 ? '' : 's'}</span>
                  </div>
                </div>
              ) : line(3, 'Due', dates[at]?.dueOn ? `${longDay(dates[at].dueOn)} · ${st.sla} working day${st.sla === 1 ? '' : 's'}` : '')}

              {open === 4 ? (
                <div className={b.field}>
                  <span className={b.wbQ}>What does this stage fill in?</span>
                  <FieldsEditor form={st.form} onChange={form => upd({ form })} presetRows={!!st.sid} stageName={st.name} lists={lists} hasPic={hasPic}
                    onTyped={f => { typed.current = f }} />
                </div>
              ) : line(4, 'Fills in', st.form.map(f => f.label).join(', '))}

              {open < STEPS ? (
                <button type="button" className={b.stepNext} disabled={!stepOk} onClick={next}>{finished || open === STEPS - 1 ? 'Done' : 'Next'}</button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
      )}
      <div className={b.wbFoot}>
        <span className={b.wbFootItem}><span className={b.wbFootK}>Total</span> <strong className={b.wbFootV}>{total} working day{total === 1 ? '' : 's'}</strong></span>
        {picStages(stages) ? <><span className={b.wbFootRule} /><span className={b.wbFootItem}><span className={b.wbFootK}>PIC approves</span> <strong className={b.wbFootV}>{picStages(stages)}×</strong></span></> : null}
        <span className={b.wbFootRule} />
        <span className={b.wbFootItem}><span className={b.wbFootK}>Finishes</span> <strong className={b.wbFootV}>{dates.length ? longDay(dates[dates.length - 1].dueOn) : '—'}</strong></span>
        {problems.map(w => <span key={w} className={b.wbWarn}>⚠️ {w}</span>)}
      </div>
    </div>
  )
}
