'use client'

import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import { CORE, FIXED, hasChoices, moved, placesOf, type FieldDraft, type SetupField } from '@/lib/showroom-log/admin'
import { KINDS, SOLD, SOURCES, isWhy, type LogKind, type LogSection } from '@/lib/showroom-log/model'
import { Icon, type IconName } from '../frame/icons'
import f from '../frame/frame.module.css'
import { Do, Switch, type Part } from './parts'
import s from './showroom.module.css'

// One branch's form: its fields as the salespeople meet them, and beside them the one that is opened.

// What stands open: a field by its id, a part of the form as part:<v>; a new field of a part as new:<v>, a new part as NEW_PART.
const NEW_PART = 'part'
/** What a field is, by its sign. */
const SIGN: Record<LogKind, IconName> = { text: 'text', long: 'note', number: 'hash', date: 'date', one: 'done', many: 'tick' }

export default function FormSetup(p: Part) {
  const { shop, acts, busy, run, say, keep } = p
  const [at, setAt] = useState<string | null>(null)
  const open = shop.fields.find(x => x.id === at && !x.gone), part = shop.sections.find(x => at === `part:${x.v}`), into = at?.startsWith('new:') ? at.slice(4) : null
  // What is asked of a sale is asked where the status is, whatever stands around it.
  const parts = [...shop.sections.filter(x => x.v !== SOLD), ...shop.sections.filter(x => x.v === SOLD)]
  const last = parts.length - 2
  const box = useRef<HTMLDivElement>(null)
  // On a phone it stands in the list's place, and the list was scrolled.
  useEffect(() => { if (at && window.innerWidth < 900) box.current?.scrollIntoView?.() }, [at])
  const go = (id: string | null) => { if (id !== at && keep.leave()) setAt(id) }
  const move = (x: SetupField, by: -1 | 1) => {
    const group = shop.fields.filter(y => y.section === x.section && !y.gone && !isWhy(y.key)), to = group[group.indexOf(x) + by]
    if (to) run(() => acts.orderLogFields(shop.id, moved(shop.fields, shop.fields.indexOf(x), shop.fields.indexOf(to)).map(y => y.id)))
  }
  const order = (l: LogSection[]) => run(() => acts.saveLogSections(shop.id, l))
  const line = (x: SetupField, places?: ReactNode) => (
    <li key={x.id} data-off={x.active ? undefined : ''} data-under={places ? undefined : ''} aria-current={x.id === at || undefined}>
      <button type="button" className={s.name} aria-label={x.active ? undefined : `${x.label}, hidden`} onClick={() => go(x.id)}><Icon name={x.active ? SIGN[x.kind] : 'eyeoff'} /><b data-must={x.must && x.active ? '' : undefined}>{x.label}</b></button>
      {places}
    </li>
  )
  return (
    <div ref={box} className={s.form} data-open={at ? '' : undefined}>
      <section className={`${f.sheet} ${s.box}`} aria-label="Form">
        <header><h2>Form</h2><Do dark icon="plus" label="Add a section" onClick={() => go(NEW_PART)} /></header>
        {parts.map((g, n) => {
          const l = shop.fields.filter(x => x.section === g.v && !x.gone && !isWhy(x.key))
          return (
            <div key={g.v} role="group" aria-label={g.label}>
              <div className={s.part} aria-current={part === g || undefined}>
                <button type="button" className={s.name} onClick={() => go(`part:${g.v}`)}><b>{g.label}</b></button>
                {g.v === SOLD ? null : (
                  <span className={s.order}>
                    <Do icon="up" label={`Move ${g.label} up`} disabled={busy || !n} onClick={() => order(moved(parts, n, n - 1))} />
                    <Do icon="down" label={`Move ${g.label} down`} disabled={busy || n === last} onClick={() => order(moved(parts, n, n + 1))} />
                  </span>
                )}
                <Do icon="plus" label={`Add a field to ${g.label}`} onClick={() => go(`new:${g.v}`)} />
              </div>
              <ul className={s.rows}>
                {l.map((x, i) => (
                  <Fragment key={x.id}>
                    {line(x, (
                      <span className={s.order}>
                        <Do icon="up" label={`Move ${x.label} up`} disabled={busy || !i} onClick={() => move(x, -1)} />
                        <Do icon="down" label={`Move ${x.label} down`} disabled={busy || i === l.length - 1} onClick={() => move(x, 1)} />
                      </span>
                    ))}
                    {/* Why is asked right under the status, each of its own. */}
                    {x.key === 'status' ? shop.fields.filter(w => isWhy(w.key) && !w.gone).map(w => line(w)) : null}
                    {x.key === 'status' && shop.fields.some(w => isWhy(w.key) && !w.gone && w.active) ? (
                      <li data-under=""><span className={s.name}><Icon name="mic" /><b>Voice, up to 1 minute</b></span><Switch on={shop.voice} busy={busy} label="Voice" onFlip={() => run(() => acts.setLogVoice(shop.id, !shop.voice), () => say(shop.voice ? 'No recordings from now on' : 'Why can be said aloud now'))} /></li>
                    ) : null}
                  </Fragment>
                ))}
              </ul>
            </div>
          )
        })}
      </section>
      {open || into !== null
        ? <FieldEditor key={open ? JSON.stringify(open) : at} {...p} field={open ?? null} into={into ?? undefined} onShut={() => go(null)} onSaved={id => setAt(id)} />
        : part || at === NEW_PART
        ? <PartEditor key={at} {...p} part={part ?? null} parts={parts} onShut={() => go(null)} onSaved={() => setAt(null)} />
        : null}
    </div>
  )
}

/** A part of the form: its name, or gone — what stands in it goes to the part before. */
function PartEditor({ shop, acts, busy, run, say, keep, part, parts, onShut, onSaved }: Part & { part: LogSection | null; parts: LogSection[]; onShut: () => void; onSaved: () => void }) {
  const [name, setName] = useState(part?.label ?? '')
  const send = (l: { v?: string; label: string }[], done: string) => run(() => acts.saveLogSections(shop.id, l), () => { keep.set(false); say(done); onSaved() })
  const others = parts.filter(x => x !== part), sold = parts.filter(x => x.v === SOLD), free = parts.filter(x => x.v !== SOLD)
  const n = part ? shop.fields.filter(x => x.section === part.v && !x.gone && !isWhy(x.key)).length : 0
  const heir = part ? free[Math.max(free.indexOf(part) - 1, 0)] === part ? free[1] : free[free.indexOf(part) - 1] : undefined
  const label = name.trim()
  return (
    <form className={`${f.sheet} ${s.box} ${s.edit}`} aria-label={part?.label ?? 'New section'} onSubmit={e => { e.preventDefault(); if (label && !busy) send(part ? parts.map(x => (x === part ? { ...x, label } : x)) : [...free, { label }, ...sold], `${label} is saved`) }}>
      <header><input className={`${s.input} ${s.head}`} aria-label="Name" placeholder="New section" value={name} maxLength={60} autoFocus={!part} onChange={e => { setName(e.target.value); keep.set(true) }} /><Do icon="x" label="Close" onClick={onShut} /></header>
      <footer>
        <button type="submit" className={`${f.btn} ${f.dark}`} disabled={busy || !label || label === part?.label}>Save</button>
        {part && part.v !== SOLD && heir ? <Do icon="trash" label="Delete" disabled={busy} onClick={() => { if (window.confirm(n ? `Delete ${part.label}? Its ${n === 1 ? 'field goes' : `${n} fields go`} to ${heir.label}.` : `Delete ${part.label}?`)) send(others, `${part.label} is deleted`) }} /> : null}
      </footer>
    </form>
  )
}

type Row = { k: number; v?: string; label: string; as?: string; off?: boolean }

/** One field: what it is called, what it is, whether it must be answered, what may be chosen. `only`: its choices alone. */
export function FieldEditor({ shop, acts, busy, run, say, keep, field, into, only, onShut, onSaved }: Part & { field: SetupField | null; /** The part a new one is made in. */ into?: string; only?: string; onShut?: () => void; onSaved?: (id: string | null) => void }) {
  const [d, setD] = useState<Omit<FieldDraft, 'options'>>(field ? { id: field.id, label: field.label, kind: field.kind, section: field.section, must: field.must, active: field.active } : { id: null, label: '', kind: 'text', section: into ?? shop.sections[0].v, must: false, active: true })
  const count = useRef(field?.options.length ?? 0)
  const [rows, setRows] = useState<Row[]>(() => (field?.options ?? []).map((o, k) => ({ ...o, k })))
  const [dirty, setDirty] = useState(false)
  const touch = () => { setDirty(true); keep.set(true) }
  const set = (p: Partial<FieldDraft>) => { setD(x => ({ ...x, ...p })); touch() }
  const put = (l: Row[]) => { setRows(l); touch() }
  const built = field?.built ?? false, key = field?.key ?? ''
  const core = CORE.has(key), fixed = FIXED.has(key)
  const choices = hasChoices({ key, built, kind: d.kind })
  const one = key === 'products' ? 'category' : 'choice'
  const add = () => put([...rows, { k: count.current++, label: '', ...(key === 'source' ? { as: 'organic' } : {}) }])
  const places = isWhy(key) ? [] : placesOf(field, shop.sections)
  // Deleted ones with answers, or the reports' own: back as they were.
  const gone = field || only ? [] : shop.fields.filter(x => x.gone)
  const back = (x: SetupField) => run(() => acts.saveLogField(shop.id, { id: x.id, label: x.label, kind: x.kind, section: placesOf(x, shop.sections).some(p => p.v === d.section) ? d.section : x.section, must: x.must, active: true, options: x.options }), () => { keep.set(false); say(`${x.label} is back`); onSaved?.(x.id) })
  const save = () => run<{ id: string }>(
    () => acts.saveLogField(shop.id, { ...d, options: choices ? rows.filter(r => r.label.trim()).map(({ v, label, as, off }) => ({ ...(v ? { v } : {}), label, ...(as ? { as } : {}), ...(off ? { off } : {}) })) : [] }),
    r => { keep.set(false); setDirty(false); say(`${d.label} is saved`); onSaved?.(r.id) },
  )
  return (
    <form className={`${f.sheet} ${s.box} ${s.edit}`} aria-label={only ?? field?.label ?? 'New field'} onSubmit={e => { e.preventDefault(); if (!busy) save() }}>
      <header>
        {only ? <h2>{only}</h2> : <input className={`${s.input} ${s.head}`} aria-label="Name" placeholder="New field" value={d.label} maxLength={60} autoFocus={!field} onChange={e => set({ label: e.target.value })} />}
        {onShut ? <Do icon="x" label="Close" onClick={onShut} /> : null}
      </header>
      {gone.length ? <div className={s.back} role="group" aria-label="Bring back a deleted one">{gone.map(x => <button key={x.id} type="button" className={f.btn} disabled={busy} title={`Bring back ${x.label}`} onClick={() => back(x)}><Icon name="back" />{x.label}</button>)}</div> : null}
      {only ? null : (
        <>
          <div className={s.pair}>
            {built ? null : <label className={s.mark} title="Type"><Icon name={SIGN[d.kind]} /><select className={s.input} aria-label="Type" value={d.kind} disabled={field?.answered} onChange={e => { const kind = e.target.value as LogKind; set({ kind }); if (hasChoices({ key: '', built: false, kind }) && !rows.length) setRows([{ k: count.current++, label: '' }, { k: count.current++, label: '' }]) }}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>}
            {places.length > 1 ? <label className={s.mark} title="Section"><Icon name="rows" /><select className={s.input} aria-label="Section" value={d.section} onChange={e => set({ section: e.target.value })}>{places.map(x => <option key={x.v} value={x.v}>{x.label}</option>)}</select></label> : null}
          </div>
          {core ? null : <div className={s.flips}><Switch on={d.must} busy={busy} label="Required" words="Required" onFlip={() => set({ must: !d.must })} /></div>}
        </>
      )}
      {choices ? (
        <fieldset className={s.choices} aria-label={key === 'products' ? 'Categories' : 'Choices'}>
          <ul>
            {rows.map((r, i) => (
              <li key={r.k} data-off={r.off ? '' : undefined}>
                <input className={s.input} aria-label={`${one} ${i + 1}`} value={r.label} maxLength={70} onChange={e => put(rows.map(x => (x === r ? { ...r, label: e.target.value } : x)))} onKeyDown={e => { if (e.key === 'Enter' && !fixed) { e.preventDefault(); add() } }} autoFocus={!r.v && !r.label && i === rows.length - 1 && !!field} />
                {/* One of their own: the reports know the seven. */}
                {key === 'source' && r.as ? <select className={s.input} aria-label={`${r.label || one} counts as`} value={r.as} onChange={e => put(rows.map(x => (x === r ? { ...r, as: e.target.value } : x)))}>{SOURCES.map(([v, l]) => <option key={v} value={v}>Counts as {l}</option>)}</select> : null}
                <span className={s.order}><Do icon="up" label={`Move ${r.label || one} up`} disabled={!i} onClick={() => put(moved(rows, i, i - 1))} />
                <Do icon="down" label={`Move ${r.label || one} down`} disabled={i === rows.length - 1} onClick={() => put(moved(rows, i, i + 1))} /></span>
                {r.v ? <Do icon={r.off ? 'eyeoff' : 'eye'} label={`${r.off ? 'Show' : 'Hide'} ${r.label || one}`} onClick={() => put(rows.map(x => (x === r ? { ...r, off: !r.off } : x)))} /> : null}
                {fixed ? null : <Do icon="trash" label={`Delete ${r.label || one}`} onClick={() => put(rows.filter(x => x !== r))} />}
              </li>
            ))}
          </ul>
          {fixed ? null : <Do icon="plus" label={`Add a ${one}`} onClick={add} />}
        </fieldset>
      ) : null}
      <footer>
        <button type="submit" className={`${f.btn} ${f.dark}`} disabled={busy || !dirty || !d.label.trim()}>Save</button>
        {field && !core && !only ? <Do icon={d.active ? 'eye' : 'eyeoff'} label={d.active ? 'Hide' : 'Show'} disabled={busy} onClick={() => set({ active: !d.active })} /> : null}
        {field && !core && key !== 'products' && !only ? <Do icon="trash" label="Delete" disabled={busy} onClick={() => { if (window.confirm(built || field.answered ? `Delete ${field.label}? What was answered stays with its visits, and it can be brought back.` : `Delete ${field.label}?`)) run(() => acts.dropLogField(shop.id, field.id), () => { keep.set(false); say(`${field.label} is deleted`); onSaved?.(null) }) }} /> : null}
      </footer>
    </form>
  )
}
